// One car: physics, LOD visuals, lamps, doors, dashboard and sound. Implements IVehicle.
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type RAPIER from '@dimforge/rapier3d-compat';
import { GROUP, type GameContext, type IVehicle } from '../core/types';
import { CarPhysics, type GroundQuery } from './physics';
import { SPECS, type CarKind, type CarSpec } from './specs';
import { beamTexture, carUniforms, CH, detailMaterial, glassMaterial, paintMaterial, sharedFrom, type CarUniforms } from './materials';
import { DashScreens, DestSign } from './screens';
import { LAYER, markMoving } from '../render/csm';
import { hiddenAt } from '../core/perf';
import { MergedLod, shadowProxy } from './merge';

export type DoorName = 'DOOR_FL' | 'DOOR_FR' | 'DOOR_RL' | 'DOOR_RR' | 'TRUNK';
/** Opening angle (rad) about the hinge axis; sign already considers the side. */
const DOORS: Record<DoorName, [axis: 'x' | 'y', angle: number]> = { DOOR_FL: ['y', -1.18], DOOR_FR: ['y', 1.18], DOOR_RL: ['y', -1.16], DOOR_RR: ['y', 1.16], TRUNK: ['x', 1.42] };
const WHEELS = ['WHEEL_FL', 'WHEEL_FR', 'WHEEL_RL', 'WHEEL_RR'] as const, HUBS = ['HUB_FL', 'HUB_FR', 'HUB_RL', 'HUB_RR'] as const;
const BASE = 'models/vehicles/'; const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
/** STEER ratio hand wheel : road wheel. */
const STEER_RATIO = 14.5;
let nextId = 1;
interface Interp { interpolated?(b: RAPIER.RigidBody, p: THREE.Vector3, q?: THREE.Quaternion): void; resetInterpolation?(b: RAPIER.RigidBody): void }

/** Tyre and seat fabric are the same picture in every car file except the player's; one copy in graphics memory is enough. */
const SHARED = new Map<string, THREE.Texture>(), COMMON = new Set(['fabric_n', 'tire_c', 'tire_n']);
function share(g: THREE.Group, file: string) {
  g.traverse((o) => { const m = (o as THREE.Mesh).material as unknown as Record<string, unknown> | undefined; if (!m) return; for (const k of ['map', 'normalMap']) { const t = m[k] as THREE.Texture | null; if (!t || !COMMON.has(t.name)) continue; const im = t.image as { width: number; height: number }, id = `${file === 'kombi' ? file : ''}${t.name}:${im.width}x${im.height}:${t.repeat.x}:${t.channel}`, s = SHARED.get(id); if (!s) SHARED.set(id, t); else if (s !== t) { m[k] = s; t.dispose(); } } });
}
/** Loads the three detail levels of a model once. */
export async function loadModel(ctx: GameContext, file: string): Promise<THREE.Group[]> { return (await Promise.all(['', '_lod1', '_lod2'].map(s => ctx.assets.gltf(`${BASE}${file}${s}.glb`)))).map((g, i) => { share(g.scene, file); if (i < 2 && !/bus|tram/.test(file) && (file === 'van' || i)) crease(g.scene); return g.scene; }); }
/** The packer evens out the normals, but on the thinned out panels (the van from close by, all cars from the middle distance) single triangles still catch the light as bright wedges; flat panels get their own normals back. */
function crease(g: THREE.Group) { g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === 'paint') { const q = mergeVertices(toCreasedNormals(m.geometry, 0.42)); q.computeBoundingSphere(); m.geometry = q; } }); }
/** Clones a GLB scene and replaces its materials by the runtime materials of this car. */
export function dress(ctx: GameContext, src: THREE.Group, u: CarUniforms, mats: Map<string, THREE.Material>, color: THREE.ColorRepresentation, lod: number, metallic?: number): THREE.Group {
  const g = src.clone(true); const get = (k: string, f: () => THREE.Material) => { let m = mats.get(k); if (!m) { m = f(); m.name = k; mats.set(k, m); } return m; };
  g.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return; const s = m.material as THREE.MeshStandardMaterial, n = s.name; m.castShadow = lod < 2 || n === 'paint'; m.receiveShadow = lod === 0;
    switch (n) {
      case 'paint': m.material = get('paint', () => { const p = paintMaterial(color, u, { metallic, hq: !ctx.quality.mobile || ctx.quality.key === 'high' }); ctx.env.registerWet(p); return p; }); break;
      case 'jamb': m.castShadow = false; m.material = get('jamb', () => { const p = new THREE.MeshStandardMaterial({ name: 'jamb', color, roughness: .55, metalness: 0 }); p.userData.base = p.color.clone(); return p; }); break;
      case 'detail': m.material = get('detail', () => { const p = detailMaterial(u); ctx.env.registerWet(p); return p; }); break;
      case 'glass': m.material = get('glass', () => glassMaterial('#16211d', .30, u)); m.castShadow = false; m.renderOrder = 3; break;
      case 'glass_dark': m.material = get('glass_dark', () => glassMaterial('#070a0b', .80, u)); m.castShadow = false; m.renderOrder = 3; break;
      case 'lens': m.material = get('lens', () => glassMaterial('#dfe8ee', .07, u)); m.castShadow = false; m.renderOrder = 2; break;
      case 'lens_red': m.material = get('lens_red', () => glassMaterial('#8a0407', .62, u, true)); m.castShadow = false; m.renderOrder = 2; break;
      case 'mirror': m.material = get('mirror', () => new THREE.MeshStandardMaterial({ name: 'mirror', color: '#dfe3e8', metalness: 1, roughness: .02 })); break;
      case 'screen': m.castShadow = false; m.material = get('screen', () => new THREE.MeshStandardMaterial({ name: 'screen', color: '#020304', roughness: .12 })); break;
      case 'display_dest': m.castShadow = false; break;
      default: m.material = sharedFrom(s, ctx);
    }
  });
  return g;
}

/** Plug doors of bus and tram: move out 55 mm, then slide apart. */
export function slideDoors(nodes: Map<string, THREE.Object3D>, k: number): void { for (const [n, o] of nodes) if (n.startsWith('TDOOR_')) { o.userData.z0 ??= o.position.z; o.userData.x0 ??= o.position.x; const e = k * k * (3 - 2 * k); o.position.x = o.userData.x0 + Math.sign(o.userData.x0) * .055 * Math.min(1, k * 5); o.position.z = o.userData.z0 + (n.endsWith('F') ? 1 : -1) * Math.max(0, e - .1) / .9 * .6; } }

export class Vehicle implements IVehicle {
  readonly id: string; readonly spec: IVehicle['spec']; readonly car: CarSpec; readonly object = new THREE.Group(); readonly body: RAPIER.RigidBody; readonly phys: CarPhysics;
  controls: IVehicle['controls']; lights: IVehicle['lights'] = { head: 0, blinkL: false, blinkR: false, interior: false }; locked = true; engineOn = false;
  /** Seat belt worn by the driver (warning lamp), wiper stage 0..2, dirt 0..1, cruise control target km/h. */
  belt = false; wipers = 0; dirt = .12; cruise: number | null = null; limit: number | null = null; odo = 18240 + Math.random() * 4e4; player: boolean;
  /** Called once when a kinematic car is hit hard enough to become dynamic. */
  onHit: ((impulse: number) => void) | null = null;
  readonly u = carUniforms(); readonly mats = new Map<string, THREE.Material>(); screens: DashScreens | null = null; /** Destination display of the bus. */ sign: DestSign | null = null;
  private lods: THREE.Group[] = []; private nodes: Map<string, THREE.Object3D>[] = []; private doors: Partial<Record<DoorName, number>> = {}; private shown = -1; private beam: THREE.Mesh | null = null;
  private kin = false; private kPos = new THREE.Vector3(); private kH = 0; private kSpeed = 0; private kAcc = 0; private kRoll = 0; private kPitch = 0; private kAngle = 0; private kSteer = 0; private blinkT = 0; private blinkOn = false; private wipeT = 0; private loops = new Map<string, { set(g: number, r?: number, p?: THREE.Vector3): void; stop(): void }>(); private wasOn = false; private skid = 0; private flash = 0; private steerVis = 0; private base = new Map<THREE.Object3D, { p: THREE.Vector3; q: THREE.Quaternion }>();
  /** Passenger doors of the bus, 0 closed .. 1 open (sliding plug doors on the right side). */
  busDoors = 0;
  /** In use by the player: drawn and animated whatever the camera can see. */ keep = false;
  private heave = 0; private pedal = [0, 0]; private lite: boolean; private merged: MergedLod[] = []; private cockpit: THREE.Mesh[] = []; private hubs: THREE.Mesh[] = []; private near = true; private close = true; private screensOf: THREE.MeshStandardMaterial[] = [];

  constructor(private ctx: GameContext, kind: CarKind, models: THREE.Group[], opts: { player?: boolean; color?: string; metallic?: number } = {}) {
    const s = this.car = SPECS[kind]; this.id = `${kind}-${nextId++}`; this.player = !!opts.player; this.spec = { name: s.name, kind, length: s.length, width: s.width, height: s.height, mass: s.mass }; this.object.name = this.id;
    const ph = ctx.physics, from = new THREE.Vector3(), dir = new THREE.Vector3(), mask = GROUP.STATIC; const ground: GroundQuery = (x, y, z, dx, dy, dz, max, self) => { const h = ph.raycast(from.set(x, y, z), dir.set(dx, dy, dz), max, mask, self); return h && { distance: h.distance, nx: h.normal.x, ny: h.normal.y, nz: h.normal.z, surface: h.surface }; };
    this.phys = new CarPhysics(ph.R, ph.world, s, ground, (GROUP.VEHICLE << 16) | (GROUP.STATIC | GROUP.PLAYER | GROUP.VEHICLE | GROUP.NPC | GROUP.DOOR)); this.body = this.phys.body; this.phys.collider.setActiveEvents?.(0); ph.setSurface(this.phys.collider, 'metal'); this.controls = this.phys.controls;
    models.forEach((m, i) => { const g = dress(ctx, m, this.u, this.mats, opts.color ?? '#2f6a92', i, opts.metallic); g.visible = false; this.object.add(g); this.lods.push(g); const map = new Map<string, THREE.Object3D>(); g.traverse(o => { if (o.name && !map.has(o.name)) map.set(o.name, o); }); this.nodes.push(map); map.forEach(o => this.base.set(o, { p: o.position.clone(), q: o.quaternion.clone() })); });
    if (this.player) { this.screens = new DashScreens(); for (const [n, t] of [['SCREEN_CLUSTER', this.screens.cluster], ['SCREEN_CENTER', this.screens.center]] as const) this.nodes[0].get(n)?.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.material = new THREE.MeshStandardMaterial({ name: 'screen', color: '#020304', roughness: .16, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 1 }); }); }
    else { const b = this.beam = new THREE.Mesh(new THREE.PlaneGeometry(9, 22).rotateX(-Math.PI / 2).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: beamTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: false })); b.position.set(0, .05, s.zf + .9 + 11); b.visible = false; b.renderOrder = 1; this.object.add(b); }
    if (kind === 'bus') { this.sign = new DestSign('12', 'Zentrum Paul Klee'); this.lods.forEach(g => this.sign!.apply(g)); const g = this.mats.get('glass') as THREE.MeshPhysicalMaterial | undefined; if (g) g.opacity = .5; }
    this.lite = ctx.quality.lite; markMoving(this.object);
    if (this.lite) {
      for (const g of this.lods) g.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
      this.lods.forEach((g, i) => { g.visible = true; this.merged.push(new MergedLod(g, this.nodes[i].get('BODY') ?? g, `${kind}${i}${this.player ? 'p' : ''}`, i > 0)); g.visible = false; }); this.object.add(shadowProxy(this.lods[2], kind));
      const pick = (re: RegExp, l: THREE.Mesh[]) => this.nodes[0].forEach((n, k) => { if (re.test(k)) n.traverse(o => { if ((o as THREE.Mesh).isMesh) l.push(o as THREE.Mesh); }); }); pick(/^(PEDAL_|SCREEN_)/, this.cockpit); pick(/^HUB_/, this.hubs);
    }
    for (const n of ['SCREEN_CLUSTER', 'SCREEN_CENTER']) this.nodes[0].get(n)?.traverse(q => { const m = (q as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.emissiveMap) this.screensOf.push(m); });
    this.setLod(0);
  }
  /** Small parts that only show from close by. */
  private detail(list: THREE.Mesh[], on: boolean): void { for (const m of list) m.layers.mask = on ? 1 << LAYER.MOVING : 0; }
  /** Node of the full-detail model (anchors, doors, wheels). Throws for unknown names. */
  node(name: string): THREE.Object3D { const n = this.nodes[0].get(name); if (!n) throw new Error(`${this.id}: Knoten ${name} fehlt`); return n; }
  has(name: string): boolean { return this.nodes[0].has(name); }
  get speed(): number { return this.kin ? this.kSpeed : this.phys.speed; } get rpm(): number { return this.phys.rpm; } get gear(): number { return this.phys.gear; }
  get heading(): number { const f = v1.set(0, 0, 1).applyQuaternion(this.object.quaternion); return Math.atan2(f.x, f.z); }
  get kinematic(): boolean { return this.kin; }

  door(name: DoorName, open: number): void {
    const o = THREE.MathUtils.clamp(open, 0, 1), old = this.doors[name] ?? 0; if (o === old) return; this.doors[name] = o; const [ax, a] = DOORS[name];
    for (const m of this.nodes) { const n = m.get(name); if (n) n.rotation[ax] = a * o; }
    const p = this.has(name) ? this.node(name).getWorldPosition(v1) : undefined; if (old === 0) this.ctx.audio.play('car_door_open', p?.clone(), .8); if (o === 0) this.ctx.audio.play('car_door_close', p?.clone(), name === 'TRUNK' ? 1 : .9, name === 'TRUNK' ? .8 : 1);
  }
  doorOpen(name: DoorName): number { return this.doors[name] ?? 0; }
  anyDoor(): boolean { for (const k in this.doors) if (this.doors[k as DoorName]! > .01) return true; return false; }
  /** Central locking with indicator flash, mirror folding and sound. */
  setLocked(on: boolean): void { if (on === this.locked) return; this.locked = on; this.flash = on ? .45 : 1.1; this.ctx.audio.play(on ? 'lock' : 'unlock', this.object.position.clone(), .8); }
  place(x: number, y: number, z: number, heading: number): void {
    if (this.kin) { this.pose(x, y, z, heading, 0, 0, 1 / 60); this.body.setTranslation({ x, y, z }, true); }
    else this.phys.place(x, y, z, heading); (this.ctx.physics as unknown as Interp).resetInterpolation?.(this.body); this.object.position.set(x, y, z); this.object.quaternion.setFromAxisAngle(UP, heading); this.object.updateMatrixWorld(true);
  }
  setKinematic(on: boolean): void {
    if (on === this.kin) return; const R = this.ctx.physics.R, p = this.body.translation(); this.kin = on;
    if (on) { const r = this.body.rotation(); this.kPos.set(p.x, p.y, p.z); this.kH = Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.x * r.x + r.y * r.y)); this.kSpeed = this.phys.speed; this.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true); }
    else { this.body.setBodyType(R.RigidBodyType.Dynamic, true); const f = v1.set(Math.sin(this.kH), 0, Math.cos(this.kH)).multiplyScalar(this.kSpeed); this.body.setLinvel({ x: f.x, y: 0, z: f.z }, true); for (const w of this.phys.wheels) { w.omega = this.kSpeed / this.car.radius; w.angle = this.kAngle; } this.phys.steerAngle = this.kSteer; this.phys.gear = 2; }
  }
  /** Kinematic traffic: call once per fixed step with the new ground pose. `pitch` follows the road (nose up positive), `steer` in rad (left positive). */
  pose(x: number, y: number, z: number, heading: number, speed: number, steer: number, dt: number, pitch = 0, roll = 0): void {
    const a = THREE.MathUtils.clamp((speed - this.kSpeed) / dt, -9, 6), dh = Math.atan2(Math.sin(heading - this.kH), Math.cos(heading - this.kH)) / dt; this.kAcc += (a - this.kAcc) * .09; const lat = THREE.MathUtils.clamp(speed * dh, -8, 8);
    const soft = this.car.mass > 5000 ? .6 : 1; this.kPitch += (-this.kAcc * .0052 * soft - this.kPitch) * .12; this.kRoll += (lat * .0062 * soft - this.kRoll) * .1; this.kPos.set(x, y, z); this.kH = heading; this.kSpeed = speed; this.kSteer += (steer - this.kSteer) * .25; this.kAngle += speed * dt / this.car.radius; this.heave = Math.sin(this.kAngle * .21) * .0012 * Math.min(1, speed / 8);
    q1.setFromEuler(new THREE.Euler(-pitch, heading, roll, 'YXZ')); this.body.setNextKinematicTranslation({ x, y, z }); this.body.setNextKinematicRotation(q1);
  }
  fixedUpdate(dt: number): void {
    const p = this.phys; if (this.kin) return; p.engineOn = this.engineOn; p.wetness = this.ctx.env.wetness; p.snow = this.ctx.env.snow;
    if (this.cruise !== null) { if (p.controls.brake > .05 || p.kmh < 25) this.cruise = null; else if (p.controls.throttle < .05) { const e = this.cruise - p.kmh; p.controls.throttle = THREE.MathUtils.clamp(.18 + e * .09, 0, .8); if (e < -5) p.controls.brake = Math.min(.25, -(e + 5) * .03); } }
    p.step(dt); this.odo += Math.abs(p.speed) * dt / 1000; this.dirt = THREE.MathUtils.clamp(this.dirt + Math.abs(p.speed) * dt * (this.ctx.env.wetness > .3 ? 2.2e-6 : 4e-7), 0, 1);
  }
  private setLod(i: number): void { if (i === this.shown) return; this.shown = i; this.lods.forEach((g, k) => g.visible = k === i); }
  /** Visual update; `t` seconds since start. */
  update(dt: number, t: number): void {
    const ctx = this.ctx, o = this.object, ph = ctx.physics as unknown as Interp, env = ctx.env, s = this.car;
    if (ph.interpolated) ph.interpolated(this.body, o.position, o.quaternion); else { const p = this.body.translation(), r = this.body.rotation(); o.position.set(p.x, p.y, p.z); o.quaternion.set(r.x, r.y, r.z, r.w); }
    const d = ctx.camera.position.distanceTo(o.position), k = (this.player ? 1.7 : 1) * (ctx.quality.mobile ? .75 : 1) * Math.max(1, s.length / 7), wide = this.anyDoor() || this.busDoors > 0;
    if (this.lite) {
      const grow = Math.max(1, s.length / 5), h = this.shown === 0 ? 1 : 0, lod = d < 9 * grow + h || wide && d < (this.player ? 60 : 16) ? 0 : d < 24 * grow + (this.shown === 1 ? 2 : 0) ? 1 : 2; this.setLod(lod); this.merged[lod].show(!wide && (lod === 0 || d > 13 * grow));
      if ((d < 4) !== this.near) { this.near = d < 4; this.detail(this.cockpit, this.near); } if ((d < 6.5) !== this.close) { this.close = d < 6.5; this.detail(this.hubs, this.close); }
    } else this.setLod(d < 17 * k || wide && d < 60 ? 0 : d < 48 * k ? 1 : 2);
    o.visible = this.keep || d < ctx.quality.drawDistance && !hiddenAt(o.position.x, o.position.y, o.position.z);
    if (!o.visible) { this.sound(0, d, t); return; }
    const N = this.nodes[this.shown], lod0 = this.shown === 0; const body = N.get('BODY');
    // kinematic cars lean and dive visually, dynamic cars do so through physics
    if (body && this.kin) { body.rotation.set(this.kPitch * -1, 0, this.kRoll); body.position.y = this.heave; } else if (body) { body.rotation.set(0, 0, 0); body.position.y = 0; }
    for (let i = 0; i < 4; i++) { const w = this.phys.wheels[i], lift = this.kin ? 0 : w.lift, st = this.kin ? (i < 2 ? this.kSteer : 0) : w.steer, a = this.kin ? this.kAngle : w.angle; for (const [nm, spin] of [[WHEELS[i], 1], [HUBS[i], 0]] as const) { const n = N.get(nm); if (!n) continue; n.position.y = this.base.get(n)!.p.y + lift; n.rotation.order = 'YXZ'; n.rotation.set(spin ? a : 0, st, 0); } }
    // ---- lamps. Luminance scale follows the engine: LED about 3-10
    this.flash = Math.max(0, this.flash - dt); const want = this.lights.blinkL || this.lights.blinkR || this.flash > 0; this.blinkT = want ? this.blinkT + dt : 0; const on = want && (this.flash > 0 ? Math.sin(this.flash * 15) > -.2 : this.blinkT % .72 < .38); if (on !== this.blinkOn && this.player && (this.lights.blinkL || this.lights.blinkR)) ctx.audio.play('blinker', undefined, .35, on ? 1 : .86); this.blinkOn = on;
    const c = this.controls, L = this.u.uLamp.value, brake = this.kin ? this.kAcc < -.7 || this.kSpeed < .15 && this.engineOn : c.brake > .04 || (this.phys.regen > 1.2), run = this.engineOn || this.lights.head > 0, day = 1 - env.night * .55; const set = (ch: number, r: number, g: number, b: number, i: number) => L[ch].set(r * i, g * i, b * i);
    set(CH.head, 1, .97, .9, this.lights.head ? (this.lights.head === 2 ? 26 : 15) * day : 0); set(CH.drl, .93, .97, 1, run ? 8 * day * (this.lights.head ? .6 : 1) : 0); set(CH.tail, 1, .03, .02, this.lights.head || run && env.night > .2 ? 2.6 * day : run ? .8 : 0); set(CH.brake, 1, .035, .02, brake && (this.engineOn || this.kin) ? 11 * day : this.lights.head ? .9 * day : 0);
    const bl = (x: boolean) => on && (x || this.flash > 0) ? 11 * day : 0; set(CH.blinkL, 1, .36, .02, bl(this.lights.blinkL)); set(CH.blinkR, 1, .36, .02, bl(this.lights.blinkR)); set(CH.reverse, 1, .97, .92, this.engineOn && (c.reverse || this.phys.gear < 0) && !this.kin ? 6 * day : 0); set(CH.ambient, .15, .62, .85, run ? .35 + env.night * .25 : 0); set(CH.dome, 1, .86, .68, this.lights.interior || this.anyDoor() ? 1.6 : 0);
    this.u.uCarInv.value.copy(o.matrixWorld.compose(o.position, o.quaternion, o.scale)).invert(); this.u.uCar.value.set(this.dirt, env.wetness, env.weather === 'rain' || env.weather === 'storm' ? 1 : 0, ctx.quality.mobile && d > 6 ? 0 : 1); this.u.uCarT.value = t;
    if (this.beam) { const q = this.lights.head ? env.night * .32 : 0; this.beam.visible = q > .02 && d < 130; (this.beam.material as THREE.MeshBasicMaterial).color.setScalar(q); }
    const jb = this.mats.get('jamb') as THREE.MeshStandardMaterial | undefined; if (jb) { const q = this.anyDoor() ? .8 : .05; jb.color.copy(jb.userData.base as THREE.Color).multiplyScalar(q); jb.envMapIntensity = q; }
    if (this.car.kind === 'bus') slideDoors(N, this.busDoors);
    // ---- cockpit
    if (lod0) {
      const st = this.kin ? this.kSteer : this.phys.steerAngle; { const k = 9 / 14.5 * dt; this.steerVis += Math.max(-k, Math.min(k, (st - this.steerVis) * Math.min(1, dt * 18))); } /* no faster than two hands can turn it */ const sw = N.get('STEER'); if (sw) { const a = (sw.userData.axis as number[] | undefined) ?? [0, .4067, -.9135]; sw.quaternion.setFromAxisAngle(v2.set(a[0], a[1], a[2]), this.steerVis * STEER_RATIO); }
      this.pedal[0] += (c.throttle - this.pedal[0]) * Math.min(1, dt * 16); this.pedal[1] += (c.brake - this.pedal[1]) * Math.min(1, dt * 16); const g = N.get('PEDAL_GAS'), b = N.get('PEDAL_BRAKE'); if (g) g.rotation.x = this.pedal[0] * .26; if (b) b.rotation.x = -this.pedal[1] * .18;
      const stage = this.wipers || (this.player && this.engineOn && (env.weather === 'rain' || env.weather === 'storm') ? env.weather === 'storm' ? 2 : 1 : 0); this.wipeT = stage || this.wipeT % (Math.PI * 2) > .15 ? this.wipeT + dt * (stage === 2 ? 6.6 : 4.2) : 0; const sweep = (1 - Math.cos(this.wipeT)) / 2; for (const [n, a] of [['WIPER_L', 1.42], ['WIPER_R', 1.55]] as const) { const w = N.get(n); if (w) w.quaternion.setFromAxisAngle(v2.set(0, .84, .5426), -a * sweep); }
      const fold = this.locked && this.player ? 1 : 0; for (const [n, sg] of [['MIRROR_L', 1], ['MIRROR_R', -1]] as const) { const m = N.get(n); if (m) m.rotation.y += (sg * fold * 1.05 - m.rotation.y) * Math.min(1, dt * 3.2); }
      if (this.screens && d < (this.lite ? 3.5 : 7)) { const p = this.phys; this.screens.update({ kmh: p.kmh, rpm: p.rpm, gear: p.gear, power: p.regen > 0 ? -p.regen * .5 : p.engineLoad * Math.min(1, .25 + p.kmh / 90), battery: p.battery, ev: p.evMode, on: this.engineOn, blinkL: on && this.lights.blinkL, blinkR: on && this.lights.blinkR, head: this.lights.head, handbrake: c.handbrake, belt: this.belt, door: this.anyDoor(), hour: env.hour, temp: 14, odo: this.odo, range: 612 - (this.odo % 300), esc: p.escActive || p.tcsActive, abs: p.absActive, cruise: this.cruise, reverse: p.gear < 0, x: o.position.x, z: o.position.z, heading: this.heading, steer: p.steerAngle, limit: this.limit }, t, this.lite ? 8 : 15); const e = 5 - env.night * 4.45; for (const m of this.screensOf) m.emissiveIntensity = e; }
    }
    this.sound(dt, d, t);
  }
  private loop(name: string, g: number, rate: number, p: THREE.Vector3): void { let l = this.loops.get(name); if (!l) { if (g < .004) return; l = this.ctx.audio.loop(`${this.id}:${name}`, name); this.loops.set(name, l); } l.set(g, rate, p); if (g < .004) { l.stop(); this.loops.delete(name); } }
  private sound(_dt: number, d: number, _t: number): void {
    if (d > 70 || this.kin && d > 55) { if (this.loops.size) { this.loops.forEach(l => l.stop()); this.loops.clear(); } this.wasOn = this.engineOn; return; }
    const p = this.object.position, ph = this.phys, v = Math.abs(this.speed), wet = this.ctx.env.wetness, big = this.car.mass > 5000, hybrid = this.car.engine.emTorque > 0; if (this.engineOn && !this.wasOn && !hybrid) this.ctx.audio.play('starter', p.clone(), .7); this.wasOn = this.engineOn;
    const rpm = this.kin ? 900 + (v * 3.6 % 34) * 48 + (v > .5 ? 250 : 0) : ph.rpm, load = this.kin ? THREE.MathUtils.clamp(this.kAcc * .35 + .2, 0, 1) : ph.engineLoad, ice = this.engineOn && (this.kin ? !(hybrid && v < 11) : !ph.evMode), e = ice ? .22 + .25 * Math.min(1, rpm / 5500) : 0, r = Math.max(.45, rpm / (big ? 900 : 1900));
    this.loop('engine', e * (1 - load * .6), r, p); this.loop('engine_load', e * load * 1.25, r, p); this.loop('engine_electric', hybrid && this.engineOn ? .10 * Math.min(1, v / 3) * (.4 + load) * Math.exp(-v / 30) : 0, .6 + v / 14, p);
    const sf = ph.wheels[0].surface, soft = sf === 'gravel' || sf === 'grass', roll = Math.min(1, v / 26); this.loop('tyre', soft ? 0 : roll * .42 * (1 - wet * .5) * (sf === 'cobble' ? 1.7 : 1), .6 + v / 32, p); this.loop('tyre_wet', soft ? 0 : roll * .5 * wet, .7 + v / 34, p); this.loop('tyre_gravel', soft && v > .4 ? .2 + roll * .6 : 0, .6 + v / 18, p); this.loop('airflow', this.player ? Math.min(.5, (v / 42) ** 2) : 0, .7 + v / 60, p);
    const sl = this.kin ? 0 : Math.max(...ph.wheels.map(w => w.contact ? w.slip : 0)); this.skid += ((sl > 1.25 && v > 2 && wet < .5 && !soft ? Math.min(1, (sl - 1.1) * .8) : 0) - this.skid) * .25; this.loop('skid', this.skid * .6, .9 + Math.min(.3, v / 80), p);
  }
  horn(): void { this.ctx.audio.play('horn', this.object.position.clone(), 1); }
  /** Material handles for garage/customisation. */
  setColor(c: THREE.ColorRepresentation): void { (this.mats.get('paint') as THREE.MeshPhysicalMaterial).color.set(c); ((this.mats.get('jamb')?.userData.base as THREE.Color | undefined))?.set(c); }
  wash(): void { this.dirt = 0; }
  dispose(): void { this.loops.forEach(l => l.stop()); this.loops.clear(); this.object.removeFromParent(); (this.ctx.physics as unknown as Interp).resetInterpolation?.(this.body); this.ctx.physics.world.removeRigidBody(this.body); this.mats.forEach(m => m.dispose()); this.screens?.dispose(); this.sign?.dispose(); (this.beam?.material as THREE.Material | undefined)?.dispose(); this.beam?.geometry.dispose(); }
  serialize(): unknown { const p = this.object.position; return { kind: this.spec.kind, x: p.x, y: p.y, z: p.z, h: this.heading, locked: this.locked, odo: this.odo, dirt: this.dirt, battery: this.phys.battery, lights: this.lights.head }; }
}
