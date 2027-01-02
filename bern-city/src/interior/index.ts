// Package "interior": flat, stairwell, lift, underground garage and ramp of Waldmannstrasse 25 (system id 'interior').
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { splitThin } from './thin';
import { dress } from './outfit';
import { Duvet } from './duvet';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { GROUP, type GameContext, type ICharacterRig, type ISystem, type Surface } from '../core/types';
import { groups, type Physics } from '../physics/physics';
import type { Environment } from '../render/environment';
import type { CameraSystem } from '../render/camera';
import { InteriorMaterials, ROOMS, U, probeSet, type Room } from './materials';
import { Probes, type ProbeDef } from './probes';
import { Door, evenLight, type DoorInfo } from './doors';
import { Lift } from './lift';
import type { Openings } from '../core/zones';
import { has } from '../core/packs';

const BASE = 'models/interior/';
interface ColliderDef { c?: number[]; h?: number[]; s: Surface; f?: number; rot?: number; r?: number[]; r2?: number[]; tag?: string }
interface Data { colliders: ColliderDef[]; rooms: Record<string, number[]>; light?: Record<string, { sky: number[]; sun: number[]; lamp: number[] }> }
interface Site { origin: [number, number]; rotationY: number; flatFloorY: number; openings: { id: string; y0: number; y1: number; p0: [number, number]; p1: [number, number] }[] }
export interface Anchor { pos: [number, number, number]; heading: number; stand?: [number, number, number]; standHeading?: number; sitEdge?: [number, number, number]; sitHeading?: number; cup?: [number, number, number]; [k: string]: unknown }
/** Structural view of the player system; the character package may be missing in tests. */
interface PlayerLike extends ISystem { position: THREE.Vector3; rig: ICharacterRig; body: { translation(): { x: number; y: number; z: number }; setTranslation(p: { x: number; y: number; z: number }, w: boolean): void }; enabled: boolean; heading: number; teleport(p: THREE.Vector3, h?: number, snap?: boolean): void; setEnabled(on: boolean): void; walkTo(p: THREE.Vector3, o?: { heading?: number; speed?: number; stop?: number }): Promise<boolean>; smoothY: number }

export interface Outfit { id: string; label: string; detail: string; colours: { top: string; bottom: string; shoes: string; plain?: boolean } }
/** Rooms that can be seen from a room through open doors and passages. */
const SEE: Record<string, number[]> = { bed: [0, 2, 4, 5], living: [1, 2, 5], kitchen: [0, 1, 2, 3, 5], bath: [1, 2, 3, 5], office: [0, 1, 4, 5], balcony: [0, 1, 2, 5] };

export const OUTFITS: Outfit[] = [
  { id: 'alltag', label: 'Dunkelblau', detail: 'Blaue Zipjacke, Jeans, weisse Sneaker', colours: { top: '#3a4a63', bottom: '#34405a', shoes: '#ecebe8' } },
  { id: 'buero', label: 'Hellblau', detail: 'Hellblaue Zipjacke, graue Hose, braune Schuhe', colours: { top: '#9db4d2', bottom: '#55575c', shoes: '#4a3226' } },
  { id: 'sommer', label: 'Naturweiss', detail: 'Helle Zipjacke, beige Hose, weisse Sneaker', colours: { top: '#eae4d6', bottom: '#bcac92', shoes: '#ecebe8' } },
  { id: 'regen', label: 'Senfgelb', detail: 'Gelbe Zipjacke, dunkle Hose, braune Schuhe', colours: { top: '#c4a43a', bottom: '#3c3c40', shoes: '#4a3226' } },
  { id: 'winter', label: 'Sandbeige', detail: 'Beige Zipjacke, Jeans, braune Schuhe', colours: { top: '#a88c6e', bottom: '#343e52', shoes: '#4a3226' } },
];
/** Worn in bed until an outfit is chosen. */
const NIGHT: Outfit = { id: 'nacht', label: 'Schlafanzug', detail: 'Graublauer Schlafanzug, Hausschuhe', colours: { top: '#aebccb', bottom: '#a3b2c3', shoes: '#8a7f74', plain: true } };
export type InteriorEvent = { type: 'outfit'; outfit: Outfit } | { type: 'woke' } | { type: 'bathroom' } | { type: 'coffee' } | { type: 'phone' } | { type: 'door'; id: string; open: boolean } | { type: 'lift'; level: string } | { type: 'garageDoor'; open: boolean } | { type: 'zone'; zone: string };

// irradiance of the baked lamp layer -> engine units
const LAMP_ON: Record<Room, number> = { bed: 0.15, living: 0.4, kitchen: 0.6, bath: 0.25, office: 0.5, hall: 1, core: 0.5, garage: 0.8, lift: 0.3, ext: 0.6 };
const EMIT: Partial<Record<Room, [number, number]>> = { living: [8, 1.1], bed: [9, 1], kitchen: [12, 2.4], bath: [13, 2], office: [14, 1.1], hall: [16, 2.4] };
const SWITCH: [string, Room, number[]][] = [['bed', 'bed', [6.8, 1.1, 58.12]], ['living', 'living', [6.3, 1.1, 61.05]], ['kitchen', 'kitchen', [4.4, 1.1, 61.45]], ['bath', 'bath', [4.78, 1.1, 58.1]], ['office', 'office', [3.88, 1.1, 58.12]], ['hall', 'hall', [6.05, 1.1, 64.9]]];
const GY = 3.85, clamp = THREE.MathUtils.clamp;

export class Interior implements ISystem {
  readonly id = 'interior'; readonly group = new THREE.Group(); anchors: Record<string, Anchor> = {}; readonly doors = new Map<string, Door>(); lift!: Lift;
  /** Zone of the player's position: room name, 'balcony', 'core', 'lift', 'garage', 'ramp' or null outside. */
  zone: string | null = null; readonly lamps: Record<Room, boolean> = { bed: false, living: false, kitchen: true, bath: false, office: false, hall: false, core: true, garage: true, lift: true, ext: true };
  private fine: [THREE.Mesh, number][] = [];
  outfit = OUTFITS[0].id; garageOpen = 0; /** False while nobody can look into the garage. */ garageShown = true; private garageWant = 0; private garageHold = 0;
  private ctx!: GameContext; private phys!: Physics; private mats!: InteriorMaterials; private data!: Data; private nodes = new Map<string, THREE.Object3D>(); private rooms: { id: string; min: THREE.Vector3; max: THREE.Vector3 }[] = [];
  private sets = { flat: probeSet(), core: probeSet(), garage: probeSet(), lift: probeSet(), base: probeSet(), ext: probeSet() }; private probes!: Probes; private probeRoom: Record<string, string> = {}; private parts: Record<'shell' | 'flat' | 'core' | 'garage' | 'ext' | 'porch', THREE.Object3D[]> = { shell: [], flat: [], core: [], garage: [], ext: [], porch: [] };
  private floors: { o: THREE.Object3D; y: number }[] = []; private listeners = new Set<(e: InteriorEvent) => void>(); private vols: { id: number; room: Room; lift?: boolean }[] = []; private panels: THREE.Object3D[] = []; private gcol!: ReturnType<Physics['world']['createCollider']>; private mirrors: { m: Reflector; flat: THREE.Object3D; c: THREE.Vector3; n: THREE.Vector3; lift?: boolean }[] = [];
  private castIn: boolean | null = null; private wardrobe = 0; private wardrobeWant = 0; private coffee = -1; private coffeeDone = false; private stream: THREE.Mesh | null = null; private brew: THREE.Mesh | null = null; private loops = new Map<string, { set(g: number, r?: number, p?: THREE.Vector3): void; stop(): void }>(); private busy = false; private alarm = false; private prevMode: string | null = null; private grey = new THREE.Color(); private v = new THREE.Vector3(); private v2 = new THREE.Vector3();

  on(f: (e: InteriorEvent) => void) { this.listeners.add(f); return () => this.listeners.delete(f); }
  private emit(e: InteriorEvent) { for (const f of this.listeners) f(e); window.dispatchEvent(new CustomEvent('interior', { detail: e })); }
  private rest: Promise<void> | null = null;
  /** Textures and baked light of the rooms; they are not needed on the street and follow later. */
  loadRooms(): Promise<void> { if (!this.rest) { this.rest = this.partial ? this.mats.load('rest').then(() => { this.partial = false; for (const id of [...Object.keys(this.probeRoom)]) this.probes.forget(this.probeRoom[id]); }) : Promise.resolve(); this.rest.catch(() => { this.rest = null; }); } return this.rest; }
  private partial = false; /** False while the textures and the baked light of the rooms are missing. */ get roomsReady() { return !this.partial; }
  /** Building frame (x = east, z = south along the building, y = game height) to world. */
  world(x: number, y: number, z: number, out = new THREE.Vector3()) { return this.group.localToWorld(out.set(x, y, z)); }
  private get player() { return this.ctx.systems.get('player') as PlayerLike | undefined; }
  private get cam() { return this.ctx.systems.get('camera') as CameraSystem | undefined; }
  private node(n: string) { const o = this.nodes.get(n); if (!o) throw new Error(`Innenraum: Knoten fehlt: ${n}`); return o; }

  async init(ctx: GameContext, progress?: (f: number, label: string) => void) {
    this.ctx = ctx; this.phys = ctx.physics as Physics; this.mats = new InteriorMaterials(ctx.assets, BASE); this.mats.flatMirrors = ctx.quality.key === 'performance'; const L = 'Wohnung'; this.partial = !has('flat');
    const [site, data, anchors] = await Promise.all([ctx.assets.json<Site>(BASE + 'site.json'), ctx.assets.json<Data>(BASE + 'colliders.json'), ctx.assets.json<{ anchors: Record<string, Anchor> }>(BASE + 'anchors.json')]); progress?.(0.1, L); this.data = data; this.anchors = anchors.anchors;
    const [g] = await Promise.all([ctx.assets.gltf(BASE + 'interior.glb'), this.mats.load(this.partial ? 'outside' : 'all', (f) => progress?.(0.1 + f * 0.6, L))]); progress?.(0.8, L);
    const G = this.group; G.name = 'interior'; G.position.set(site.origin[0], 0, site.origin[1]); G.rotation.y = site.rotationY; G.updateMatrixWorld(true); ctx.scene.add(G);
    U.uOrg.value.copy(G.position); U.uRot.value.setFromMatrix4(new THREE.Matrix4().makeRotationY(-site.rotationY)); this.sets.ext.uHasProbe.value = 0;
    this.build(g.scene); this.colliders(); this.makeRooms(site.flatFloorY); this.makeHoles(site.openings);
    const leafLight = evenLight(this.node('D_BED'), (this.node('D_BED').userData as DoorInfo).wall);
    for (const [k, o] of this.nodes) if (o.userData.kind === 'door') { if (k !== 'D_BED') evenLight(o, (o.userData as DoorInfo).wall, k === 'D_BATH' || k === 'D_OFFICE' ? leafLight : null); const d = new Door(k, o, o.userData as DoorInfo, ctx, G, k === 'D_ENTRY' || k === 'D_FLAT' ? 1.55 : 1.48); this.doors.set(k, d); d.onState = (open) => this.emit({ type: 'door', id: k, open }); }
    for (const k of ['D_LOBBY', 'D_GARAGE', 'D_ENTRY']) this.doors.get(k)!.autoClose = 3.5; this.doors.get('D_FLAT')!.autoClose = 6; for (const k of ['D_BED', 'D_BATH', 'D_OFFICE']) this.doors.get(k)!.place(true);
    this.lift = new Lift(ctx, G, (n) => this.node(n), 7); this.lift.onArrive = (l) => this.emit({ type: 'lift', level: this.lift.names[l] });
    for (const o of this.lift.copies) { if (!this.parts.core.includes(o)) this.parts.core.push(o); } for (const o of this.lift.copies) this.floors.push({ o, y: this.lift.stops[o.userData.level as number] });
    this.probes = new Probes(ctx); this.makeMirrors(); this.interactions(); this.volumes(); this.setGarage(0); this.light(); this.visibility(true); progress?.(1, L);
  }

  // ---------------------------------------------------------------- scene
  private zoneOf(n: string): keyof Interior['parts'] { if (/^(EXT|BALC|D_BALCONY|GDOOR)/.test(n)) return 'ext'; if (/^(PORCH|D_ENTRY)/.test(n)) return 'porch'; if (/^(GARAGE|D_GARAGE)/.test(n)) return 'garage'; if (/^(CORE|CDOOR|LIFT|LDOOR|D_LOBBY|D_FLAT)/.test(n)) return 'core'; return 'flat'; }
  private build(src: THREE.Object3D) {
    const all: THREE.Object3D[] = []; src.traverse((o) => { if (o.name) { const key = o.name; if (!(o as THREE.Mesh).isMesh || !this.nodes.has(key)) { if (!this.nodes.has(key)) this.nodes.set(key, o); } } });
    for (const o of [...(src.getObjectByName('interior') ?? src).children]) all.push(o); for (const o of all) this.group.add(o);
    this.splitRooms(this.node('FLAT')); const walk = (o: THREE.Object3D, top: string) => { const zone = this.zoneOf(top), set = top === 'LIFT' || top.startsWith('LIFT_DOOR') ? 'lift' : top === 'CORE_BASE' ? 'base' : zone === 'porch' || zone === 'shell' ? 'ext' : zone; o.traverse((q) => { const m = q as THREE.Mesh; if (!m.isMesh) return; const name = (m.material as THREE.Material).name, kind = name.replace(/^lm\d_/, ''); m.material = this.mats.get(name, set, this.sets[set]); const thin = /^(glass|emit|print|decal|sheer|mirror|frost)$/.test(kind); m.castShadow = !thin && zone !== 'garage' && !/^(CORE_BASE|LIFT|LDOOR|CDOOR)/.test(top); m.receiveShadow = kind !== 'glass'; m.userData.noHeight = zone !== 'ext' && zone !== 'porch' && zone !== 'shell'; if (kind === 'glass') m.renderOrder = 5; if (kind === 'sheer') m.renderOrder = 4; m.userData.lm = /^lm/.test(name); }); };
    for (const o of all) { walk(o, o.name); const z = this.zoneOf(o.name); if (o.name === 'FLAT') { const shell = new THREE.Group(); shell.name = 'FLAT_SHELL'; for (const c of [...o.children]) if (c.userData.lm) shell.add(c); this.group.add(shell); this.parts.shell.push(shell); } this.parts[z].push(o); }
    for (const o of this.parts.ext) o.traverse((q) => { const m = q as THREE.Mesh; if (m.isMesh && m.geometry.index && m.geometry.index.count > 3000) { m.geometry = m.geometry.clone(); this.fine.push([m, splitThin(m.geometry)]); } });
    // invisible masonry: the modelled shell has no thickness, without it the sun leaks in along every edge of the room
    const hull: THREE.BufferGeometry[] = [], hb = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => hull.push(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), f0 = 22.47, c0 = 24.89;
    hb(0.1, 11.45, c0 - 0.006, c0 + 0.22, 55.1, 65.15); hb(0.1, 11.45, f0 - 0.25, f0 - 0.006, 55.1, 65.15); hb(0.1, 11.45, f0 - 0.2, c0 + 0.2, 55.08, 55.335); hb(0.1, 4.6, f0 - 0.2, c0 + 0.2, 65, 65.2); hb(6.25, 11.45, f0 - 0.2, c0 + 0.2, 65, 65.2); hb(11.19, 11.45, f0 - 0.25, f0 + 0.6, 55.1, 59.3); hb(0.1, 0.34, f0 - 0.25, f0 + 0.6, 55.1, 65.15); // below the window sills
    const hm = new THREE.Mesh(mergeGeometries(hull), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); hm.name = 'HULL'; hm.castShadow = true; hm.userData.noHeight = true; this.group.add(hm); this.parts.flat.push(hm);
    // the same for the stairwell: walls, landings and half landings of all storeys
    const h2 = hull.length; for (let k = -2; k < 8; k++) { const y = 9.17 + k * 2.66, y1 = y + 2.66; if (k >= -1) hb(3.78, 7.62, y - 0.2, y - 0.006, 65.02, 68.2); else hb(3.6, 11.45, 3.6, 3.84, 65, 69.4); if (k < 0) { hb(3.6, 11.45, y, y1, 68.02, 69.4); hb(3.6, 11.45, y, y1, 64.2, 65.19); } if (k >= 0) { hb(3.6, 4.62, y, y1, 65.0, 65.19); hb(6.2, 11.45, y, y1, 65.0, 65.19); hb(4.6, 6.3, y + 2.14, y1, 65.0, 65.19); hb(3.72, 3.89, y, y1, 65.02, 66.12); hb(3.72, 3.89, y, y1, 67.08, 68.2); hb(3.72, 3.89, y + 2.14, y1, 66.1, 67.1); hb(3.7, 11.45, y, y1, 68.02, 68.22); } } hb(3.6, 11.45, 30.47, 30.7, 65, 68.2); hb(7.55, 11.6, 6.3, 6.5, 64.9, 68.3); /* the flight down to the cellar: below the ground no sun */
    const hc = new THREE.Mesh(mergeGeometries(hull.splice(h2)), hm.material); hc.name = 'HULL_KERN'; hc.castShadow = true; hc.userData.noHeight = true; this.group.add(hc); this.parts.core.push(hc);
    // inside of the lift shaft and the darkness behind the closed flat door (the flat itself is not drawn then)
    const dark = new THREE.MeshBasicMaterial({ color: 0x050505, side: THREE.DoubleSide }), sh: THREE.BufferGeometry[] = [], wall = (x: number, y0: number, y1: number, z0: number, z1: number) => sh.push(new THREE.PlaneGeometry(z1 - z0, y1 - y0).rotateY(-Math.PI / 2).translate(x, (y0 + y1) / 2, (z0 + z1) / 2)), stops = this.node('LIFT').userData.stops as number[];
    wall(2.05, 2.8, 31, 65.6, 67.6); wall(3.885, 2.8, 31, 65.6, 66.14); wall(3.885, 2.8, 31, 67.06, 67.6); stops.forEach((y, i) => wall(3.885, y + 2.11, i + 1 < stops.length ? stops[i + 1] - 0.005 : 31, 66.1, 67.1)); for (const z of [65.6, 67.6]) sh.push(new THREE.PlaneGeometry(1.84, 28.2).translate(2.965, 16.9, z));
    const shaft = new THREE.Mesh(mergeGeometries(sh), dark); shaft.name = 'SCHACHT'; shaft.userData.noHeight = true; this.group.add(shaft); this.parts.core.push(shaft); this.behind = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.3).translate(5.42, 23.6, 64.93), dark); this.behind.userData.noHeight = true; this.group.add(this.behind);
    // repeated storeys
    const st = 2.66, typ = this.node('CORE_TYP'), cd = this.node('CDOOR'); this.floors.push({ o: typ, y: 22.47 }); for (let k = 0; k < 8; k++) { if (k === 5) continue; if (k < 7) { const c = typ.clone(); c.position.y += (k - 5) * st; this.group.add(c); this.parts.core.push(c); this.floors.push({ o: c, y: 9.17 + k * st }); } const d = cd.clone(); d.position.y += (k - 5) * st; this.group.add(d); this.parts.core.push(d); this.floors.push({ o: d, y: 9.17 + k * st }); }
    cd.visible = false; this.parts.core = this.parts.core.filter((o) => o !== cd); for (let i = 0; i < 5; i++) this.panels.push(this.node('GDOOR_' + i));
    this.group.updateMatrixWorld(true); this.group.traverse((o) => { if (!/^(D_|W_|LIFT|LDOOR|GDOOR|MUG|PHONE)/.test(o.name) && !/^(D_|W_|LIFT|LDOOR|GDOOR|MUG|PHONE)/.test(o.parent?.name ?? '')) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  }
  /** Splits the furniture meshes by room (room id in `_pbr.w`), so that rooms outside the view are culled. */
  private splitRooms(root: THREE.Object3D) {
    const ms: THREE.Mesh[] = []; root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.index && m.geometry.index.count > 900) ms.push(m); });
    for (const m of ms) {
      const g = m.geometry, ix = g.index!, pb = g.getAttribute('_pbr'), pos = g.getAttribute('position'), lists = new Map<number, number[]>(); for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), r = Math.round(pb.getW(a) * 255 / 16); let l = lists.get(r); if (!l) lists.set(r, l = []); l.push(a, ix.getX(i + 1), ix.getX(i + 2)); } if (lists.size < 2) continue;
      for (const [room, l] of lists) { const q = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) q.setAttribute(k, g.attributes[k]); q.setIndex(l); const b = new THREE.Box3(), v = this.v; for (const i of l) b.expandByPoint(v.fromBufferAttribute(pos, i)); q.boundingBox = b; q.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); const c = new THREE.Mesh(q, m.material); c.name = m.name; c.userData.room = room; this.pieces.push(c); c.position.copy(m.position); c.quaternion.copy(m.quaternion); c.scale.copy(m.scale); m.parent!.add(c); } m.removeFromParent();
    }
  }
  private colliders() {
    const P = this.phys, R = P.R, q = this.group.quaternion; for (const d of this.data.colliders) {
      let c;
      if (d.c && d.h) { const w = this.world(d.c[0], d.c[1], d.c[2]), r = d.rot ? q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.rot)) : q; c = P.world.createCollider(R.ColliderDesc.cuboid(Math.max(0.004, d.h[0]), Math.max(0.004, d.h[1]), Math.max(0.004, d.h[2])).setTranslation(w.x, w.y, w.z).setRotation(r).setFriction(0.9).setCollisionGroups(groups(d.f ? GROUP.STATIC : GROUP.STATIC | GROUP.CAMERA_BLOCK))); }
      else { // slope: tilted box whose top face passes through the two end lines
        const a = d.r, b = d.r2; let p0: THREE.Vector3, p1: THREE.Vector3, w: number; if (a) { p0 = new THREE.Vector3(a[0], a[1], (a[4] + a[5]) / 2); p1 = new THREE.Vector3(a[2], a[3], (a[4] + a[5]) / 2); w = (a[5] - a[4]) / 2; } else { const e = b!; p0 = new THREE.Vector3((e[0] + e[1]) / 2, e[3], e[2]); p1 = new THREE.Vector3((e[0] + e[1]) / 2, e[5], e[4]); w = (e[1] - e[0]) / 2; }
        const f = p1.clone().sub(p0), L = f.length(); f.normalize(); const side = new THREE.Vector3(0, 1, 0).cross(f).normalize(), up = f.clone().cross(side), m = new THREE.Matrix4().makeBasis(side, up, f), r = q.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(m)), cc = p0.add(p1).multiplyScalar(0.5).addScaledVector(up, -0.1), wc = this.world(cc.x, cc.y, cc.z);
        c = P.world.createCollider(R.ColliderDesc.cuboid(w, 0.1, L / 2).setTranslation(wc.x, wc.y, wc.z).setRotation(r).setFriction(0.95).setCollisionGroups(groups(GROUP.STATIC | GROUP.CAMERA_BLOCK)));
      }
      P.setSurface(c, d.s);
    }
    const w = this.world(19.2, GY + 1.12, 53.88); this.gcol = P.world.createCollider(R.ColliderDesc.cuboid(2.0, 1.12, 0.05).setTranslation(w.x, w.y, w.z).setRotation(q).setCollisionGroups(groups(GROUP.STATIC | GROUP.CAMERA_BLOCK))); P.setSurface(this.gcol, 'metal');
  }
  private makeRooms(fy: number) {
    const a = (id: string, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) => this.rooms.push({ id, min: new THREE.Vector3(x0, y0, z0), max: new THREE.Vector3(x1, y1, z1) }), R = this.data.rooms;
    a('lift', 2.3, 3.86, 66.0, 67.2, 0, 2.16); for (const k of ['bed', 'living', 'kitchen', 'bath', 'office', 'hall']) a(k, R[k][0], R[k][1], R[k][2], R[k][3], fy, fy + 2.42); a('hall', R.hall2[0], R.hall2[1], R.hall2[2], R.hall2[3], fy, fy + 2.42);
    a('core', 3.9, 11.18, 65.1, 68.05, GY - 0.05, 30.4); a('core', 4.2, 10.9, 68.05, 69.9, GY - 0.05, GY + 2.6); a('core', 11.18, 19.5, 65.2, 68.1, 7.7, 10.4); a('garage', 10.9, 27.4, 53.8, 82, GY - 0.05, GY + 2.5); a('balcony', 11.2, 13, 59.4, 65.1, fy - 0.1, fy + 2.5);
  }
  /** Room that contains a world point. */
  roomAt(p: THREE.Vector3): string | null { const q = this.group.worldToLocal(this.v2.copy(p)); for (const r of this.rooms) { const dy = r.id === 'lift' ? this.lift?.y ?? 0 : 0; if (q.x >= r.min.x && q.x <= r.max.x && q.z >= r.min.z && q.z <= r.max.z && q.y >= r.min.y + dy - 0.05 && q.y <= r.max.y + dy) return r.id; } return null; }

  // ---------------------------------------------------------------- light
  private volumes() {
    const env = this.ctx.env as Environment; if (!env.addIndoorVolume) return; const h = this.group.rotation.y;
    const add = (room: Room, b: { min: THREE.Vector3; max: THREE.Vector3 }, lift = false) => { const c = b.min.clone().add(b.max).multiplyScalar(0.5), s = b.max.clone().sub(b.min).multiplyScalar(0.5).addScalar(0.18), w = this.world(c.x, c.y + (lift ? this.lift.y : 0), c.z); this.vols.push({ room, lift, id: env.addIndoorVolume({ center: [w.x, w.y, w.z], half: [s.x, s.y, s.z], heading: h, sky: room === 'garage' || room === 'core' || room === 'lift' ? 0.002 : 0.02, ambient: [0.1, 0.1, 0.1] }) }); };
    for (const r of this.rooms) if (r.id !== 'balcony' && r.id !== 'lift') add(r.id as Room, r); add('lift', this.rooms[0], true);
    // The garage lies in the ground, which casts no shadow: a box seen by the sun only keeps the cars dark up to the gate.
    const shade = new THREE.Mesh(new THREE.BoxGeometry(17.4, 3.1, 28.3), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide })); shade.position.set(19.2, 5.3, 68.1); shade.castShadow = true; shade.name = 'GARAGE_SHADE'; this.group.add(shade);
  }
  /** Converts the light of the hour into the factors of the baked layers. */
  private light() {
    const env = this.ctx.env as Environment, l = env.light; if (!l) return; { const g = l.sky.r * 0.2126 + l.sky.g * 0.7152 + l.sky.b * 0.0722; U.uSkyE.value.copy(l.sky).lerp(this.grey.setScalar(g), 0.78).multiplyScalar(l.isMoon ? 1 : 1.7); } // windows see the bright horizon, not the mean of the sky
    // the bounce layer was baked for 73° azimuth and 17° height; windows face east, so it fades when the sun leaves them
    const q = this.v.copy(env.sunDir).applyQuaternion(this.group.quaternion.clone().invert()), east = Math.max(0, q.x), up = THREE.MathUtils.smoothstep(q.y, -0.02, 0.06) * (1 - THREE.MathUtils.smoothstep(q.y, 0.55, 0.95)); U.uSunE.value.copy(l.sun).multiplyScalar(l.isMoon ? 0 : Math.min(1, east / 0.953) * up);
    { const s = U.uSunE.value, g = s.r * 0.2126 + s.g * 0.7152 + s.b * 0.0722; s.lerp(this.grey.setScalar(g), 0.55); } // the eye adapts to the room: wood and a low sun would tint everything orange, shaded rooms violet
    ROOMS.forEach((r, i) => { U.uLamp.value[i] = this.lamps[r] ? 4 * LAMP_ON[r] * (r === 'ext' ? clamp(env.night * 1.5, 0.15, 1) : 1) : 0; });
    const E = U.uEmit.value; E[2] = 1.3; E[3] = 1.8; E[4] = 1.1; E[5] = 1.5; E[6] = 1; E[7] = 1.5 * clamp(env.night * 1.5, 0.05, 1); E[10] = 0.5; E[11] = 0; E[15] = 1; for (const [r, e] of Object.entries(EMIT)) E[e![0]] = this.lamps[r as Room] ? e![1] : 0.0;
    { const t = this.data.light?.[this.zone as Room]; if (t) { const S = U.uSkyE.value, N = U.uSunE.value, k = U.uLamp.value[ROOMS.indexOf(this.zone as Room)] / 4; U.uFill.value.setRGB(t.sky[0] * S.r + t.sun[0] * N.r + t.lamp[0] * k, t.sky[1] * S.g + t.sun[1] * N.g + t.lamp[1] * k, t.sky[2] * S.b + t.sun[2] * N.b + t.lamp[2] * k).multiplyScalar(0.35); } }
    const T = this.data.light; if (T && env.updateIndoorVolume) for (const v of this.vols) { const t = T[v.room]; if (!t) continue; const S = U.uSkyE.value, N = U.uSunE.value, k = U.uLamp.value[ROOMS.indexOf(v.room)] / 4; env.updateIndoorVolume(v.id, { ambient: [t.sky[0] * S.r + t.sun[0] * N.r + t.lamp[0] * k, t.sky[1] * S.g + t.sun[1] * N.g + t.lamp[1] * k, t.sky[2] * S.b + t.sun[2] * N.b + t.lamp[2] * k] }); if (v.lift) { const w = this.world(3.03, this.lift.y + 1.08, 66.6); env.updateIndoorVolume(v.id, { center: [w.x, w.y, w.z] }); } }
  }
  /** Lamps of one room on or off. */
  setLamp(room: Room, on: boolean) { this.lamps[room] = on; this.light(); }

  private makeMirrors() {
    const size = this.ctx.quality.key === 'performance' ? 0 : this.ctx.quality.mobile ? 384 : 768; if (!size) return;
    const add = (o: THREE.Object3D) => o.traverse((q) => { const m = q as THREE.Mesh; if (!m.isMesh || (m.material as THREE.Material).name !== 'mirror') return; const pos = m.geometry.getAttribute('position'), nor = m.geometry.getAttribute('normal'), idx = m.geometry.index!; const islands = this.split(pos, idx);
      for (const tri of islands) { const p = tri.map((i) => new THREE.Vector3().fromBufferAttribute(pos as THREE.BufferAttribute, i)), n = new THREE.Vector3().fromBufferAttribute(nor as THREE.BufferAttribute, tri[0]).normalize(), c = new THREE.Box3().setFromPoints(p).getCenter(new THREE.Vector3()); const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n), inv = rot.clone().invert(); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap((v) => v.clone().sub(c).applyQuaternion(inv).toArray()), 3)); const e = new THREE.Box3().setFromPoints(p).getSize(new THREE.Vector3()), W = Math.max(e.x, e.z), H = e.y;
        const r = new Reflector(geo, { textureWidth: Math.round(size * Math.min(1, W / H)), textureHeight: size, clipBias: 0.001, multisample: 0, color: 0xdfe3e2 }); (r.getRenderTarget().texture as THREE.Texture).type = THREE.HalfFloatType; (r.material as THREE.ShaderMaterial).fragmentShader = 'uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv;\nvoid main() { gl_FragColor = vec4( texture2DProj( tDiffuse, vUv ).rgb * color, 1.0 ); }';
        const draw = r.onBeforeRender.bind(r); r.onBeforeRender = (...a: Parameters<typeof draw>) => this.withHead(() => draw(...a));
        r.position.copy(c).addScaledVector(n, 0.0012); r.quaternion.copy(rot); r.visible = false; r.name = 'SPIEGEL'; m.parent!.add(r); this.mirrors.push({ m: r, flat: m, c, n, lift: o.name === 'LIFT' }); } });
    for (const o of [this.node('FLAT'), this.node('W_DOOR_0'), this.node('LIFT')]) add(o);
  }
  /** The first-person view shrinks the head; the mirror image needs it back. */
  private withHead(f: () => void) {
    const b = this.player, rig = b?.rig; let neck: THREE.Object3D | null = null; try { neck = rig ? rig.bone('neck_01') : null; } catch { /* other skeleton */ } if (!rig || !neck || neck.scale.x > 0.5) return f();
    const old = neck.scale.x, hair = rig.object.getObjectByName('hair'), hv = hair?.visible, skel = new Set<THREE.Skeleton>(); rig.object.traverse((o) => { const k = (o as THREE.SkinnedMesh).skeleton; if (k) skel.add(k); });
    const put = (s: number, v: boolean) => { neck!.scale.setScalar(s); neck!.updateMatrix(); neck!.updateMatrixWorld(true); if (hair) hair.visible = v; for (const k of skel) k.update(); };
    put(1, true); try { f(); } finally { put(old, hv ?? true); }
  }
  private split(pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, idx: THREE.BufferAttribute): number[][] { const key = (i: number) => `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`, par = new Map<string, string>(), f = (a: string): string => { let p = a; while ((par.get(p) ?? p) !== p) p = par.get(p)!; return p; }; for (let i = 0; i < idx.count; i += 3) { const k = [0, 1, 2].map((j) => key(idx.getX(i + j))); par.set(f(k[1]), f(k[0])); par.set(f(k[2]), f(k[0])); } const out = new Map<string, number[]>(); for (let i = 0; i < idx.count; i++) { const r = f(key(idx.getX(i))); (out.get(r) ?? out.set(r, []).get(r)!).push(idx.getX(i)); } return [...out.values()]; }

  // ---------------------------------------------------------------- visibility
  /** What the camera can see of the outdoor world from here, read by src/core/zones.ts. */
  readonly openings: Openings = { outside: true, sealed: false, garage: true, holes: [], key: 0 };
  private holes: Record<'flat' | 'stair' | 'lobby' | 'gate', THREE.Box3[]> = { flat: [], stair: [], lobby: [], gate: [] }; private seen = new Float32Array(20); private q = new THREE.Vector3();
  private makeHoles(list: Site['openings']) {
    for (const o of list) { const b = new THREE.Box3(new THREE.Vector3(Math.min(o.p0[0], o.p1[0]), o.y0, Math.min(o.p0[1], o.p1[1])), new THREE.Vector3(Math.max(o.p0[0], o.p1[0]), o.y1, Math.max(o.p0[1], o.p1[1]))).expandByScalar(0.15); this.holes[o.id.startsWith('W_STAIR') ? 'stair' : o.id === 'D_LOBBY' ? 'lobby' : 'flat'].push(b); }
    const g = new THREE.Box3(); for (const x of [16.9, 21.5]) for (const y of [GY, GY + 2.5]) g.expandByPoint(this.world(x, y, 53.9)); this.holes.gate.push(g.expandByScalar(0.3));
  }
  /** True when nothing has changed since the last call that matters for what is drawn. */
  private same(q: THREE.Vector3) {
    const s = this.seen; let i = 0, eq = true; const put = (v: number, step: number) => { v = Math.round(v / step); if (s[i] !== v) { s[i] = v; eq = false; } i++; };
    put(q.x, 0.06); put(q.y, 0.06); put(q.z, 0.06); put(this.garageOpen, 0.01); put(this.lift.y, 0.05); put(this.lift.door, 0.02); for (const d of this.doors.values()) put(d.open, 0.02); return eq;
  }
  private visibility(force = false) {
    const c = this.ctx.camera.position, q = this.group.worldToLocal(this.q.copy(c)); if (this.same(q) && !force && !this.mirrors.length) return; const D = this.doors, room = this.roomAt(c), pr = this.zone; const near = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: number) => q.x > x0 - m && q.x < x1 + m && q.y > y0 - m && q.y < y1 + m && q.z > z0 - m && q.z < z1 + m;
    const inFlat = near(0, 13, 22.3, 25, 55.2, 65.05, 0), flatOpen = D.get('D_FLAT')!.open > 0.01, inCore = room === 'core' || room === 'lift', level = Math.abs(q.y - 24) < 3.2; const flat = inFlat || (room === 'core' && level) || (flatOpen && inCore && level) || near(0, 13, 21, 27, 54, 66, 14) && !inCore && room !== 'garage';
    const garDoor = D.get('D_GARAGE')!.open > 0.01 || D.get('D_LOBBY')!.open > 0.01, core = inCore || (inFlat && flatOpen) || (room === 'garage' && garDoor) || (D.get('D_ENTRY')!.open > 0.01 || near(11, 20, 7.5, 10.5, 65, 68.3, 9)) && !inFlat && room !== 'garage';
    const gar = room === 'garage' || (room === 'core' && q.y < 7.5 && garDoor) || (this.garageOpen > 0.01 && near(16, 22.5, 3, 11, 20, 54, 12)) ; const far = q.length() > 260;
    const set = (k: keyof Interior['parts'], on: boolean) => { for (const o of this.parts[k]) o.visible = on && !o.userData.taken; }; const outside = room === null || room === 'balcony' || (c.y > 5.5 && room !== 'core') || inFlat || (room === 'garage' && this.garageOpen > 0.01) || (room === 'core');
    set('flat', flat); set('shell', !far && (flat || (outside && room !== 'garage'))); set('core', core); set('garage', gar); this.garageShown = gar; set('ext', !far && outside); { const close = room === 'balcony' || (room === null && q.length() < 40 && this.parts.ext.length > 0 && Math.abs(q.x - 11.4) < 9 && Math.abs(q.y - 23) < 9); for (const [m, n] of this.fine) m.geometry.setDrawRange(0, close ? Infinity : n); } this.node('D_FLAT').visible = core || flat; this.behind.visible = core && !flat; this.node('D_GARAGE').visible = core || gar; set('porch', !far && (near(11, 20, 7.5, 10.5, 65, 68.3, 70) && !(inFlat && !room?.startsWith('balc') && q.y > 20) || (room === 'core' && q.y < 11)));
    if (core) for (const f of this.floors) f.o.visible = Math.abs(f.y + 1.2 - q.y) < (room === 'lift' && this.lift.door < 0.02 ? 1.6 : 4.1); if (this.garageOpen > 0.01 || room === 'garage' || !far) for (const p of this.panels) p.visible = true;
    // furniture of rooms that cannot be seen from here is skipped (numbers are indices into ROOMS); phones also cast shadows only from the nearest rooms
    const see = inCore ? (flatOpen ? [1, 2, 3, 5] : [5]) : flat && inFlat && room ? SEE[room] : undefined, shut = room === 'bed' || room === 'office' || room === 'bath' ? D.get(`D_${room.toUpperCase()}`) : undefined, own = room ? ROOMS.indexOf(room as Room) : -1, mob = this.ctx.quality.mobile || this.ctx.quality.key === 'performance';
    for (const m of this.pieces) { const r = m.userData.room as number, on = !see || r === own || r > 5 || (see.includes(r) && !(shut && shut.open < 0.01)); m.visible = on; if (mob) { m.userData.cast ??= m.castShadow; m.castShadow = m.userData.cast && !/linen$/.test((m.material as THREE.Material).name) /* bedding lies on the bed, whose body already casts */ && (r === own || r > 5 || (own >= 5 && (r === 1 || r === 5))); /* hall and stairs: only the two rooms behind the flat door */ } }
    let storey = 0; if (mob && core) for (const [i, f] of this.floors.entries()) { const d = f.y + 1.2 - q.y, on = d > -1.7 && d < 4.1; if (on) storey = storey * 31 + i + 1; if (f.o.userData.on !== on) { f.o.userData.on = on; f.o.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.userData.cast ??= m.castShadow; m.castShadow = m.userData.cast && on; } }); } } // the stairs below cast no sun shadow into this floor
    if (mob && inFlat !== this.castIn) { this.castIn = inFlat; for (const p of this.parts.flat) p.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || m.name === 'HULL' || this.pieces.includes(m)) return; m.userData.cast ??= m.castShadow; m.castShadow = m.userData.cast && inFlat; }); } // from outside the hull alone shades the rooms
    void pr; void force; const O = this.openings, W = O.holes, H = this.holes, bathShut = room === 'bath' && D.get('D_BATH')!.open < 0.01, liftShut = room === 'lift' && this.lift.door < 0.02; O.outside = room === null || room === 'balcony'; W.length = 0;
    O.garage = gar; O.sealed = (room === 'garage' && !garDoor && this.garageOpen <= 0.01) || bathShut || liftShut; { const w = this.ctx.systems.get('world') as unknown as { covered?: boolean } | undefined; if (w) w.covered = O.sealed; }
    if (inFlat || flatOpen) W.push(...H.flat); if (!inFlat || flatOpen) { for (const b of H.stair) if (Math.abs(b.min.y + 0.6 - c.y) < 7) W.push(b); W.push(...H.lobby); } if (this.garageOpen > 0.01) W.push(...H.gate);
    let key = (own + 2) * 2 + +flat; for (const d of D.values()) key = key * 3 + Math.round(d.open * 2); O.key = (key + Math.round(this.garageOpen * 8) * 7919 + (core ? 104729 : 0) + (gar ? 224737 : 0) + storey * 350377) | 0;
    // one planar mirror at a time
    let best: (typeof this.mirrors)[number] | null = null, bd = 5.5; for (const m of this.mirrors) { const w = m.m.parent!.localToWorld(m.c.clone()), d = w.distanceTo(c), n = m.n.clone().transformDirection(m.m.parent!.matrixWorld); const front = n.x * (c.x - w.x) + n.y * (c.y - w.y) + n.z * (c.z - w.z) > 0.02; const ok = m.lift ? room === 'lift' || (room === 'core' && this.lift.door > 0.05 && Math.abs(this.lift.y + 1.5 - q.y) < 1.5) : inFlat && this.roomAt(this.v.copy(w).addScaledVector(m.n.clone().transformDirection(m.m.parent!.matrixWorld), 0.2)) === room; if (front && ok && d < bd) { const dir = this.ctx.camera.getWorldDirection(new THREE.Vector3()); if (dir.dot(this.v.copy(w).sub(c).normalize()) > 0.15 || d < 1.2) { bd = d; best = m; } } } for (const m of this.mirrors) m.m.visible = m === best && !this.probes.busy;
  }
  private probeDef(room: string): ProbeDef | null { const r = this.rooms.find((x) => x.id === room); if (!r) return null; const min = r.min.clone(), max = r.max.clone(); if (room === 'lift') { min.y += this.lift.y; max.y += this.lift.y; } if (room === 'core') { const y = Math.round((this.group.worldToLocal(this.v.copy(this.ctx.camera.position)).y - 1.3 - 9.17) / 2.66) * 2.66 + 9.17; min.y = y; max.y = y + 2.5; } const pos = min.clone().add(max).multiplyScalar(0.5); pos.y = min.y + 1.45; if (room === 'core') pos.set(5.6, min.y + 1.5, 66.6); if (room === 'garage') pos.set(19.2, GY + 1.5, 67); return { id: room, min, max, pos, world: this.world(pos.x, pos.y, pos.z) }; }
  private reflect() {
    const c = this.ctx.camera.position, room = this.roomAt(c); const zone = !room || room === 'balcony' ? null : room === 'core' || room === 'garage' || room === 'lift' ? room : 'flat'; if (zone && room) {
      const def = this.probeDef(room); if (def) { const s = this.sets[zone as 'flat']; const t = this.probes.texture(room), sets = zone === 'core' ? [s, this.sets.base] : [s], mats = zone === 'core' ? [...this.mats.of('core'), ...this.mats.of('base')] : this.mats.of(zone); if (t && (this.probeRoom[zone] !== room || mats[0]?.envMap !== t)) { this.probeRoom[zone] = room; for (const m of mats) { const fresh = !m.envMap; m.envMap = t; if (fresh) m.needsUpdate = true; } for (const q of sets) q.uHasProbe.value = 1; }
        if (this.probeRoom[zone] === room) for (const q of sets) { q.uBoxMin.value.copy(def.min); q.uBoxMax.value.copy(def.max); q.uProbe.value.copy(def.pos); }
        const w = this.ctx.systems.get('world') as unknown as { instances?: { group: THREE.Object3D }; vegetation?: { group: THREE.Object3D } } | undefined, hide = () => [...this.parts.ext, w?.instances?.group, w?.vegetation?.group].filter((o) => !!o);
        if (!this.probes.busy && this.probes.age(room) > 45) this.probes.request(def, () => { const own = ROOMS.indexOf(room as Room); for (const m of this.pieces) { m.userData.pv = m.visible; m.visible &&= m.userData.room === own; } /* furniture of other rooms, trees and street furniture are not recognisable in a reflection */ for (const o of hide()) { o.userData.pv = o.visible; o.visible = false; } for (const m of this.mirrors) m.m.visible = false; const p = this.player?.rig?.object; if (p) { p.userData.pv = p.visible; p.visible = false; } }, () => { const p = this.player?.rig?.object; if (p) p.visible = p.userData.pv as boolean; for (const m of this.pieces) m.visible = m.userData.pv as boolean; for (const o of hide()) o.visible = o.userData.pv as boolean; }); }
    }
    const env = this.ctx.env as Environment, sun = env.csm; if (!('pending' in sun && sun.pending(this.ctx.camera, env))) this.probes.step(1); // never in the same frame as the large shadow map
  }
  /** Draws all missing reflections of the current room at once (after teleports, for stills). */
  settle() { this.light(); this.visibility(true); for (let i = 0; i < 8; i++) { this.reflect(); this.probes.step(6); } }

  // ---------------------------------------------------------------- garage door
  setGarage(open: number) { this.garageWant = open; }
  private garagePanels() {
    const s0 = this.garageOpen * 2.27, V = 2.32, r = 0.22, arc = r * Math.PI / 2; const at = (s: number): [number, number] => s < V ? [s, 0] : s < V + arc ? [V + r * Math.sin((s - V) / r), r * (1 - Math.cos((s - V) / r))] : [V + r, r + s - V - arc];
    this.panels.forEach((p, i) => { const a = at(s0 + i * 0.45), b = at(s0 + (i + 1) * 0.45); p.position.y = GY + Math.min(a[0], 2.36); p.position.z = 53.88 + a[1]; p.rotation.x = Math.atan2(b[1] - a[1], b[0] - a[0]); }); this.gcol.setEnabled(this.garageOpen < 0.86);
  }
  private loopSet(id: string, name: string, gain: number, pos?: THREE.Vector3, rate = 1) { let l = this.loops.get(id); if (gain <= 0.001) { if (l) { l.stop(); this.loops.delete(id); } return; } if (!l) { l = this.ctx.audio.loop(id, name); this.loops.set(id, l); } l.set(gain, rate, pos); }

  // ---------------------------------------------------------------- interactions
  private interactions() {
    const ui = this.ctx.ui, A = this.anchors, vec = (p: number[]) => new THREE.Vector3(p[0], p[1], p[2]), free = () => !this.busy && !!this.player?.enabled; const add = (id: string, label: string, p: THREE.Vector3, radius: number, act: () => void, enabled: () => boolean = () => true, priority = 0) => ui.addInteraction({ id: 'int_' + id, label, position: p, radius, priority, enabled: () => free() && enabled(), act });
    for (const [k, d] of this.doors) { const p = d.centreW.clone(); p.y += 1; const l = d.info.label; add(k + '_o', `${l} öffnen`, p, 1.35, () => d.toggle(this.player), () => d.want === 0 && !d.moving, 2); add(k + '_c', `${l} schliessen`, p, 1.35, () => d.toggle(this.player), () => d.want === 1 && !d.moving && d.autoClose === 0, 0); }
    for (const [k, room, q] of SWITCH) { const p = this.world(q[0], 22.47 + q[1], q[2]); add('sw_' + k + '1', 'Licht einschalten', p, 0.95, () => this.pressSwitch(room, p), () => !this.lamps[room], 1); add('sw_' + k + '0', 'Licht ausschalten', p, 0.95, () => this.pressSwitch(room, p), () => this.lamps[room], 1); }
    add('wardrobe', 'Kleiderschrank', this.world(7.5, 23.5, 56.7), 1.2, () => void this.openWardrobe(), undefined, 1); add('bath', 'Frisch machen', vec(A.basin.pos), 1.25, () => void this.freshen(), undefined, 1);
    add('coffee', 'Kaffee machen', vec(A.coffee.pos), 1.3, () => void this.makeCoffee(), () => this.coffee < 0 && !this.coffeeDone, 1); add('drink', 'Kaffee trinken', vec(A.coffee.pos), 1.3, () => void this.drink(), () => this.coffeeDone, 1);
    add('phone', 'Handy prüfen', vec(A.phone.pos), 1.15, () => void this.checkPhone(), () => this.nodes.get('PHONE')!.userData.taken !== true, 2); add('sleep', 'Hinlegen', vec(A.bed.sitEdge!), 1.0, () => void this.lieDown(), undefined, -1); add('sofa', 'Hinsetzen', vec(A.sofa.pos), 1.15, () => void this.sit(), undefined, -1); add('tv', 'Fernseher', vec(A.tv.pos), 1.5, () => { const e = U.uEmit.value; this.tv = !this.tv; e[11] = this.tv ? 1 : 0; this.ctx.audio.play('switch', vec(A.tv.pos), 0.3); });
    const P = this.ctx.ui; this.lift.stops.forEach((y, i) => { const p = this.world(4.0, y + 1.1, 67.25); /* the landings lie exactly above each other; the prompt only offers what is on the own storey */ add('call' + i, 'Lift rufen', p, 1.25, () => { this.touch(p); this.lift.call(i); }, () => this.zone !== 'lift' && !(this.lift.level === i && this.lift.state !== 'move' && this.lift.door > 0.2), 3); });
    const inside = new THREE.Vector3(); this.panelPos = inside; add('liftpanel', 'Stockwerk wählen', inside, 1.2, () => P.menu('Lift', this.lift.names.map((n, i) => ({ n, i })).reverse().map(({ n, i }) => ({ label: ({ T: 'Tiefgarage', K: 'Keller', E: 'Eingang' } as Record<string, string>)[n] ?? `${n}. Stock`, detail: i === 7 ? 'Deine Wohnung' : undefined, act: () => { P.closeMenu(); this.touch(inside); this.lift.call(i); } }))), () => this.zone === 'lift' && this.lift.state !== 'move', 5);
    const gd = this.world(21.55, GY + 1.2, 54.5), go = this.world(21.6, GY + 1.3, 53.2); for (const [k, p] of [['in', gd], ['out', go]] as const) { add('gate_o' + k, 'Garagentor öffnen', p, 1.8, () => { this.touch(p); this.setGarage(1); this.garageHold = 0; }, () => this.garageWant === 0, 1); add('gate_c' + k, 'Garagentor schliessen', p, 1.8, () => { this.touch(p); this.setGarage(0); }, () => this.garageWant === 1, 1); }
  }
  private panelPos!: THREE.Vector3; private tv = false; private behind!: THREE.Mesh; private touchT = -1; private touchP = new THREE.Vector3();
  /** Right hand taps a button. */
  private touch(p: THREE.Vector3) { this.touchP.copy(p); this.touchT = 0; this.ctx.audio.play('switch', p, 0.35); }
  private pressSwitch(room: Room, p: THREE.Vector3) { this.touch(p); setTimeout(() => this.setLamp(room, !this.lamps[room]), 0); }
  private async seq<T>(f: () => Promise<T>) { if (this.busy) return; const g = this.gen; this.busy = true; try { await f(); } finally { if (g === this.gen) this.busy = false; } }
  /** Counts up when a saved game is loaded: a running scene then never gets past its next wait. */ private gen = 0;
  private live<T>(p: Promise<T>): Promise<T> { const g = this.gen, never = () => new Promise<never>(() => undefined); return p.then((v) => g === this.gen ? v : never(), (e) => { if (g !== this.gen) return never(); throw e; }); }
  private act(name: string, o?: Parameters<ICharacterRig['play']>[1]) { return this.live(this.player!.rig.play(name, o)); } private dim(to: number, ms: number) { return this.live(this.ctx.ui.fade(to, ms)); }
  /** Ends every scene at once and gives the figure back in a neutral state. */
  abort() {
    const was = this.busy; this.gen++; this.timers.length = 0; this.busy = false; this.alarm = false; this.wardrobeWant = 0; this.touchT = -1; this.loopSet('tap', 'rain', 0); this.loopSet('alarm', 'alarm', 0); this.doors.get('D_BATH')!.ghost = false; if (!was) return; void this.ctx.ui.fade(0, 0);
    const b = this.player; if (this.mugInHand) { this.mugInHand = false; const m = this.node('MUG'); m.position.copy(this.mugHome); m.rotation.set(0, 0, 0); m.scale.setScalar(1); } if (!b) return;
    this.tuck(false); this.cut = 3; this.cam?.release(0); b.rig.setHand('r', null, 0); b.rig.lookAt(null); b.rig.stop('full', 0.001); b.rig.stop('upper', 0.001); b.rig.footIk?.(true); b.setEnabled(true);
  }
  private mugHome = new THREE.Vector3();
  private wait(s: number) { return this.live(new Promise<void>((r) => this.timers.push({ t: s, r }))); } private timers: { t: number; r: () => void }[] = [];
  private async walk(p: number[], h: number, speed = 1.2) { const b = this.player; if (!b) return; const to = new THREE.Vector3(p[0], p[1], p[2]); let ok = await this.live(b.walkTo(to, { speed })); if (ok) ok = await this.live(b.walkTo(to, { heading: h, speed, stop: 0.12 })); // first arrive, then turn: turning during the last steps can circle the target
     if (!ok && b.position.distanceTo(this.v.set(p[0], p[1], p[2])) > 0.6) throw new Error('unterwegs abgebrochen'); }

  /** Places the player asleep in bed; call `wakeUp()` afterwards. */
  asleep() { const b = this.player; if (!b) return; const a = this.anchors.bed; this.bedRoot(b, a); b.setEnabled(false); this.bedRoot(b, a); void b.rig.play('lie_idle', { fade: 0, loop: true }); this.outfit = NIGHT.id; this.tuck(true); this.cut = 3; }
  private duvet: Duvet | null | undefined; private tucked = 0; /** Pictures until the duvet lies on the figure without a transition. */ private cut = 0;
  private tuck(on: boolean) { if (this.duvet === undefined) this.duvet = Duvet.find(this.pieces); if (this.duvet) this.duvet.cover = on ? 1 : 0; this.tucked = on ? 1e9 : 6; }
  private bed(dt: number) { const d = this.duvet, b = this.player; if (!d || !b || this.tucked <= 0) return; this.tucked -= dt; if (this.cut > 0) { this.cut--; d.settle(b.rig as never); } else d.update(b.rig as never, dt); }
  private bedRoot(b: PlayerLike, a: Anchor) { const h = a.sitHeading!, o = b.rig.object, e = a.sitEdge!; o.position.set(e[0] + Math.sin(h) * 0.30, 22.47, e[2] + Math.cos(h) * 0.30); o.rotation.y = h; b.rig.footIk?.(false); }
  /** Morning scene: phone alarm, sitting up, standing beside the bed. Resolves when the player has control. */
  async wakeUp() { await this.seq(async () => {
    const b = this.player; if (!b) return; if (b.enabled) this.asleep(); const A = this.anchors, cam = this.cam; this.alarm = true; cam?.shot({ pos: this.world(8.2, 24.1, 58.3), look: this.world(8.98, 23.0, 56.3), fov: 46, blend: 0, drift: 0.02 }); await this.wait(2.2); this.alarm = false; this.ctx.audio.play('switch', new THREE.Vector3(...A.phone.pos), 0.4); await this.wait(0.6); this.ctx.audio.play('cloth', new THREE.Vector3(...A.bed.pos), 0.8); this.tuck(false); await this.act('get_up', { fade: 0.3 }); await this.act('stand_up', { fade: 0.25 }); const o = b.rig.object; b.rig.stop('full', 0.25); b.rig.footIk?.(true); b.teleport(o.position.clone().setY(22.47), o.rotation.y, false); b.setEnabled(true); cam?.release(1.4); if (cam) cam.yaw = o.rotation.y; this.emit({ type: 'woke' });
  }); }
  private async lieDown() { await this.seq(async () => { const b = this.player!, a = this.anchors.bed, h = a.sitHeading!, e = a.sitEdge!; await this.walk([e[0] + Math.sin(h) * 0.34, 22.47, e[2] + Math.cos(h) * 0.34], h); b.setEnabled(false); this.bedRoot(b, a); await this.act('sit_down'); await this.act('lie_down'); this.tuck(true); await this.dim(1, 900); this.ctx.env.date = new Date(this.ctx.env.date.getTime() + 20 * 60000); await this.dim(0, 900); this.tuck(false); await this.act('get_up'); await this.act('stand_up'); b.rig.stop('full', 0.25); b.rig.footIk?.(true); b.setEnabled(true); }).catch(() => undefined); }
  private async sit() { await this.seq(async () => { const b = this.player!, a = this.anchors.sofa; const h = a.heading; await this.walk([a.pos[0] + Math.sin(h) * 0.42, 22.47, a.pos[2] + Math.cos(h) * 0.42], h); b.setEnabled(false); b.rig.footIk?.(false); await this.act('sit_down'); this.ctx.ui.toast('Bewegen zum Aufstehen'); while (Math.hypot(this.ctx.input.move.x, this.ctx.input.move.y) < 0.3) await this.wait(0.1); await this.act('stand_up'); b.rig.stop('full', 0.25); b.rig.footIk?.(true); b.setEnabled(true); }).catch(() => undefined); }
  private async freshen() { const door = this.doors.get('D_BATH')!; await this.seq(async () => { const A = this.anchors.basin, open = door.want === 1; /* the open leaf reaches to the basin: it gives way and is closed behind the back */ door.ghost = true; await this.walk(A.stand!, A.heading); door.ghost = false; if (open) door.set(false); if (!this.lamps.bath) { this.setLamp('bath', true); this.ctx.audio.play('switch', new THREE.Vector3(...A.pos), 0.4); } this.loopSet('tap', 'rain', 0.35, new THREE.Vector3(...A.pos), 1.6); const b = this.player!; b.rig.lookAt(new THREE.Vector3(...A.pos), 0.7); await this.act('reach', { layer: 'upper' }); await this.act('reach', { layer: 'upper' }); this.loopSet('tap', 'rain', 0); b.rig.lookAt(null); this.emit({ type: 'bathroom' }); this.ctx.ui.toast('Erfrischt'); if (open) door.set(true); }).catch(() => { door.ghost = false; this.loopSet('tap', 'rain', 0); }); }
  /** Opens the doors and offers the outfits; the choice is sent as event `outfit`. */
  async openWardrobe() { await this.seq(async () => { const A = this.anchors.wardrobe; await this.walk(A.pos, A.heading); this.wardrobeWant = 1; this.ctx.audio.play('door_open', new THREE.Vector3(...A.pos), 0.4); await this.wait(0.8); }).catch(() => undefined); if (!this.wardrobeWant) return; this.ctx.ui.menu('Kleiderschrank', OUTFITS.map((o) => ({ label: o.label + (o.id === this.outfit ? ' (angezogen)' : ''), detail: o.detail, act: () => { this.ctx.ui.closeMenu(); void this.wear(o.id); } }))); }
  async wear(id: string) { const o = OUTFITS.find((x) => x.id === id); if (!o) return; await this.seq(async () => { this.ctx.audio.play('cloth', this.player?.position, 0.8); await this.dim(1, 350); this.outfit = id; this.emit({ type: 'outfit', outfit: o }); await this.dim(0, 450); void this.player?.rig.play('jacket', { layer: 'upper' }); this.wardrobeWant = 0; }); }
  async makeCoffee() { await this.seq(async () => { const A = this.anchors.coffee; await this.walk(A.stand!, A.heading); this.touch(new THREE.Vector3(...A.pos)); this.coffee = 0; }).catch(() => undefined); }
  private async drink() { await this.seq(async () => { const A = this.anchors.coffee, b = this.player!; await this.walk(A.stand!, A.heading); const mug = this.node('MUG'), home = this.mugHome.copy(mug.position); const cup = new THREE.Vector3(...A.cup!); this.touchP.copy(cup); this.touchT = 0; await this.wait(0.45); void b.rig.play('coffee_hold', { layer: 'upper', loop: true }); this.mugInHand = true; await this.wait(0.8); await this.act('drink', { layer: 'upper' }); await this.act('drink', { layer: 'upper' }); this.mugInHand = false; b.rig.stop('upper'); mug.position.copy(home); mug.rotation.set(0, 0, 0); mug.scale.setScalar(1); this.coffeeDone = false; if (this.brew) this.brew.visible = false; this.emit({ type: 'coffee' }); this.ctx.ui.toast('Der Kaffee weckt die Lebensgeister'); }).catch(() => undefined); }
  /** Keeps the mug in the right hand: round body in the palm, open end towards the thumb. */
  private holdMug() {
    const b = this.player, mug = this.nodes.get('MUG'); if (!b || !mug) return; const w = (n: string) => b.rig.bone(n).getWorldPosition(new THREE.Vector3()); let h, m, i, k; try { h = w('hand_r'); m = w('middle_01_r'); i = w('index_01_r'); k = w('pinky_01_r'); } catch { return; }
    const f = m.clone().sub(h).normalize(), up = i.sub(k); up.addScaledVector(f, -up.dot(f)).normalize(); const back = f.clone().cross(up), pos = m.addScaledVector(f, 0.012).addScaledVector(back, -0.058).addScaledVector(up, -0.048), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.clone().negate(), up, back.clone().negate()));
    mug.parent!.updateWorldMatrix(true, false); mug.position.copy(mug.parent!.worldToLocal(pos)); mug.quaternion.copy(mug.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q)); mug.matrixAutoUpdate = true;
  }
  private pieces: THREE.Mesh[] = []; private mugInHand = false; private worn = 'alltag';
  /** The phone is in the pocket once it has been picked up. */
  get phoneTaken() { return this.nodes.get('PHONE')?.userData.taken === true; } get phoneNode(): THREE.Object3D | null { return this.nodes.get('PHONE') ?? null; }
  takePhone() { const o = this.node('PHONE'); o.visible = false; o.userData.taken = true; }
  private async checkPhone() { await this.seq(async () => { const o = this.node('PHONE'), b = this.player!; this.touchP.copy(this.anchors.phone.pos as unknown as THREE.Vector3); this.touchP.set(...this.anchors.phone.pos); this.touchT = 0; await this.wait(0.45); o.visible = false; o.userData.taken = true; if (this.ctx.systems.has('gameplay')) { this.emit({ type: 'phone' }); return; } void b.rig.play('phone_out', { layer: 'upper' }); await this.wait(0.8); const e = this.ctx.env, hh = Math.floor(e.hour), mm = Math.floor((e.hour % 1) * 60); this.ctx.ui.menu(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, [{ label: 'Wetter', detail: ({ clear: 'Klar', cloudy: 'Bewölkt', rain: 'Regen', storm: 'Gewitter', fog: 'Nebel', snow: 'Schnee' } as Record<string, string>)[e.weather], act: () => undefined }, { label: 'Auto', detail: 'Tiefgarage, Platz 5. Lift auf «T».', act: () => undefined }, { label: 'Weglegen', act: () => { this.ctx.ui.closeMenu(); b.rig.stop('upper'); } }]); this.emit({ type: 'phone' }); }); }

  // ---------------------------------------------------------------- loop
  fixedUpdate(dt: number) {
    const b = this.player, p = b?.position ?? null; if (b && p) { const was = this.zone; this.zone = this.roomAt(this.v.copy(p).setY(p.y + 0.3)); if (this.zone === 'bath' && was !== 'bath' && was && !this.lamps.bath) { this.setLamp('bath', true); this.ctx.audio.play('switch', p, 0.3); } /* windowless room: the light comes on by motion sensor */ }
    for (const d of this.doors.values()) d.fixed(b?.enabled ? p : null, dt);
    let rider = null; if (b && p) { const l = this.group.worldToLocal(new THREE.Vector3().copy(p)); rider = { local: l, inside: b.enabled && l.x > 2.28 && l.x < 3.80 && l.z > 66.0 && l.z < 67.2 && Math.abs(l.y - this.lift.y) < 0.6, move: () => { const dy = this.lift.y + 0.021 - b.position.y, t = b.body.translation(); b.body.setTranslation({ x: t.x, y: t.y + dy, z: t.z }, true); b.position.y += dy; if (Number.isFinite(b.smoothY)) b.smoothY += dy; } }; this.lift.blocked = l.x > 3.45 && l.x < 4.2 && l.z > 66.0 && l.z < 67.2 && Math.abs(l.y - this.lift.y) < 1; }
    this.lift.fixed(dt, rider, true);
    // garage door: opens for a car or a walker in the drive, closes after a while
    if (b) { const q = this.group.worldToLocal(this.v.copy(b.rig.object.position)), car = !b.enabled, lane = q.x > 16.5 && q.x < 22 && q.y > 3 && q.y < 9.5; if (car && lane && q.z > 42 && q.z < 62 && this.garageWant === 0 && !this.busy) this.garageWant = 1; if (this.garageWant === 1) { const d = lane && q.z > 46 && q.z < 61; this.garageHold = d ? 0 : this.garageHold + dt; if (this.garageHold > 14) { this.garageWant = 0; this.garageHold = 0; } } }
    if (this.garageOpen !== this.garageWant) this.garageOpen = clamp(this.garageOpen + Math.sign(this.garageWant - this.garageOpen) * dt / 7, 0, 1), (this.garageOpen === this.garageWant) && this.emit({ type: 'garageDoor', open: this.garageWant === 1 });
  }
  update(dt: number) {
    for (const t of [...this.timers]) { t.t -= dt; if (t.t <= 0) { this.timers.splice(this.timers.indexOf(t), 1); t.r(); } }
    for (const d of this.doors.values()) d.update(dt);
    const inCore = this.zone === 'core' || this.zone === 'lift'; this.lift.update(inCore, () => undefined); this.world(3.42, this.lift.y + 1.25, 67.05, this.panelPos); this.garagePanels(); this.loopSet('gate', 'garage_door', this.garageOpen !== this.garageWant ? 0.55 : 0, this.world(19.2, GY + 2, 54));
    // wardrobe doors
    if (this.wardrobe !== this.wardrobeWant) this.wardrobe = clamp(this.wardrobe + Math.sign(this.wardrobeWant - this.wardrobe) * dt / 0.8, 0, 1); const e = this.wardrobe * this.wardrobe * (3 - 2 * this.wardrobe); for (const i of [1, 2]) { const o = this.nodes.get('W_DOOR_' + i); if (o) o.rotation.y = (o.userData.sign as number) * e * 1.75 * (i === 1 ? 1 : 1); } if (this.wardrobeWant && !this.busy && this.player && !this.ctx.ui.menuOpen && this.player.position.distanceTo(this.v.set(...this.anchors.wardrobe.pos)) > 1.4) this.wardrobeWant = 0;
    // tapping hand
    if (this.player && this.worn !== this.outfit) { this.worn = this.outfit; const o = this.outfit === NIGHT.id ? NIGHT : OUTFITS.find((x) => x.id === this.outfit); dress(this.player.rig.object, o && o.id !== 'alltag' ? o.colours : null); }
    if (this.mugInHand) this.holdMug(); this.bed(dt);
    if (this.touchT >= 0) { const b = this.player; this.touchT += dt; const t = this.touchT, w = t < 0.35 ? t / 0.35 : 1 - clamp((t - 0.5) / 0.4, 0, 1); b?.rig.setHand('r', { pos: this.touchP }, w * w * (3 - 2 * w), 0.15); if (t > 0.9) { b?.rig.setHand('r', null, 0); this.touchT = -1; } }
    if (this.coffee >= 0) this.brewing(dt); if (this.alarm) this.loopSet('alarm', 'alarm', 0.5, this.v.set(...this.anchors.phone.pos).clone()); else this.loopSet('alarm', 'alarm', 0);
    const env = this.ctx.env as Environment, room = this.roomAt(this.ctx.camera.position), ins = room && room !== 'balcony' ? 1 : 0; if (ins || this.wasIn) { env.interior += (ins - env.interior) * Math.min(1, dt * 5); if (!ins && env.interior < 0.01) { env.interior = 0; this.wasIn = false; } else this.wasIn = true; }
    this.loopSet('room', room === 'garage' ? 'garage_room' : 'room', ins ? 0.25 : 0);
    // third person does not fit into the cabin
    const cam = this.cam; if (cam) cam.rooms = !!this.zone && !['garage', 'ramp', 'balcony'].includes(this.zone); if (cam && this.player?.enabled) { if (this.zone === 'lift' && !this.prevMode && cam.mode !== 'first' && !cam.shotActive) { this.prevMode = cam.mode; cam.setMode('first', 0.5); } else if (this.zone !== 'lift' && this.prevMode) { if (cam.mode === 'first') cam.setMode(this.prevMode as 'third', 0.7); this.prevMode = null; } }
    const z = this.zone ?? ''; if (z !== this.lastZone) { this.lastZone = z; this.emit({ type: 'zone', zone: z }); } this.light(); this.visibility(); this.reflect();
  }
  private wasIn = false; private lastZone = '';
  private brewing(dt: number) {
    const A = this.anchors.coffee.cup!, l = this.group.worldToLocal(new THREE.Vector3(...A)); if (!this.stream) { const m = new THREE.MeshStandardMaterial({ color: 0x2a1408, roughness: 0.15 }); this.stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0011, 1, 8), m); this.stream.add(new THREE.Mesh(this.stream.geometry, m)); this.stream.children[0].position.x = 0.011; this.brew = new THREE.Mesh(new THREE.CircleGeometry(0.0368, 28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6a3f1e, roughness: 0.25 })); this.group.add(this.stream); this.node('MUG').add(this.brew); }
    this.coffee += dt; const t = this.coffee, pour = clamp((t - 1.6) / 6, 0, 1), on = t > 1.6 && t < 7.6, lev = 0.012 + 0.060 * pour, top = 0.088; this.loopSet('coffee', 'coffee', t < 8 ? 0.5 : 0, new THREE.Vector3(...A)); this.stream.visible = on; const y0 = l.y + lev, y1 = l.y + top; this.stream.scale.y = Math.max(0.01, y1 - y0 + 0.01); this.stream.position.set(l.x - 0.0055, (y0 + y1) / 2, l.z); this.brew!.visible = t > 1.7; this.brew!.position.set(0, lev, 0); this.brew!.scale.setScalar(0.86 + 0.14 * pour);
    if (t > 8) { this.coffee = -1; this.coffeeDone = true; this.stream.visible = false; this.ctx.ui.toast('Kaffee ist fertig'); }
  }
  /** Landing in front of the lift at the storey it stands at or travels to; used when play is saved inside the cabin. */
  landing() { return this.world(5.0, this.lift.stops[this.lift.state === 'move' ? this.lift.target : this.lift.level] + 0.02, 66.75); }
  serialize() { return { lamps: this.lamps, outfit: this.outfit, lift: this.lift.serialize(), doors: [...this.doors].filter(([, d]) => d.want).map(([k]) => k), phone: !!this.nodes.get('PHONE')?.userData.taken }; }
  deserialize(d: unknown) { const s = d as { lamps?: Record<Room, boolean>; outfit?: string; lift?: { level: number }; doors?: string[]; phone?: boolean }; if (!s) return; this.abort(); if (s.lamps) Object.assign(this.lamps, s.lamps); if (s.outfit && s.outfit !== this.outfit) { this.outfit = s.outfit; const o = OUTFITS.find((x) => x.id === s.outfit); if (o) this.emit({ type: 'outfit', outfit: o }); } if (s.lift && Number.isInteger(s.lift.level)) this.lift.place(clamp(s.lift.level, 0, 9)); if (s.doors) for (const [k, q] of this.doors) q.place(s.doors.includes(k)); { const o = this.node('PHONE'); o.userData.taken = !!s.phone; o.visible = !s.phone; } }
  dispose() { this.ctx.scene.remove(this.group); this.mats.dispose(); this.probes.dispose(); for (const l of this.loops.values()) l.stop(); }
}
export function createSystems(): ISystem[] { return [new Interior()]; }
