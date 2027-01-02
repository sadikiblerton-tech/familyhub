// Vehicle manager (system id 'vehicles'): spawning, player driving, head lamp light, mirrors, collisions of kinematic traffic.
import * as THREE from 'three';
import type { GameContext, ISystem, IVehicle } from '../core/types';
import type { CarKind } from './specs';
import { loadModel, Vehicle } from './vehicle';
import { Tram } from './tram';
import { MirrorRig } from './mirror';

export { Vehicle } from './vehicle'; export { Tram, TRAM } from './tram'; export { SPECS, type CarKind, type CarSpec } from './specs';
/** Real-world colour mix: mostly white, grey, black, some blue and red. [hex, metallic share] */
export const COLORS: [string, number][] = [['#e9ebec', .0], ['#b9bdc1', .7], ['#8a8f94', .75], ['#55595e', .7], ['#1a1c1f', .6], ['#0d0e10', .3], ['#24486e', .6], ['#1b2f4a', .6], ['#7c1a1e', .5], ['#a9a294', .6], ['#35503f', .5], ['#c9cdd0', .7]];
type HudUi = { setVehicle?(v: { kmh: number; gear: string; blinkL: boolean; blinkR: boolean; lights: 0 | 1 | 2 } | null): void };
type Cam = ISystem & { setSubject?(s: unknown): void };

export class VehicleSystem implements ISystem {
  readonly id = 'vehicles'; readonly list: Vehicle[] = []; readonly trams: Tram[] = []; player: Vehicle | null = null;
  /** Car currently driven by the player; controls are read from ctx.input. */
  driver: Vehicle | null = null;
  private ctx!: GameContext; private models = new Map<string, Promise<THREE.Group[]>>(); private lamps: THREE.SpotLight[] = []; private mirror: MirrorRig | null = null; private t = 0; private lastSteer = 0; private prevV = new Map<number, number>(); private prevL = new Map<number, THREE.Vector3>(); private revHold = 0; private hold = true;

  async init(ctx: GameContext, progress?: (f: number, label: string) => void): Promise<void> {
    this.ctx = ctx; progress?.(0, 'Fahrzeuge'); await this.model('kombi'); progress?.(.5, 'Verkehr'); await Promise.all((['hatch', 'sedan', 'suv', 'van', 'bus', 'tram'] as const).map(k => this.model(k).catch(e => { console.warn('[vehicles]', k, e); })));
    // two real lamps belong to the player car; they stay in the scene with intensity 0 so that no shader has to be rebuilt
    for (const sx of [1, -1]) { const l = new THREE.SpotLight('#fff3e0', 0, 90, .52, .9, 1.15); l.position.set(sx * .62, .68, 2.2); l.target.position.set(sx * .35, -.35, 14); this.lamps.push(l); ctx.scene.add(l, l.target); }
    // Phones show polished metal: a second view of the city costs more than the whole picture may.
    if (!ctx.quality.lite) this.mirror = new MirrorRig(ctx); progress?.(1, 'Fahrzeuge');
  }
  private model(k: string): Promise<THREE.Group[]> { let m = this.models.get(k); if (!m) this.models.set(k, m = loadModel(this.ctx, k)); return m; }

  /** Creates a car; the ground below (x,z) should exist. Resolves when it is in the scene. */
  async spawn(kind: CarKind, x: number, y: number, z: number, heading: number, opts: { player?: boolean; color?: string; metallic?: number; kinematic?: boolean } = {}): Promise<Vehicle> {
    const m = await this.model(kind), c = opts.color ? [opts.color, opts.metallic ?? .55] as const : kind === 'bus' ? ['#b3141c', 0] as const : opts.player ? ['#174a70', .6] as const : COLORS[Math.floor(Math.random() * COLORS.length)];
    const v = new Vehicle(this.ctx, kind, m, { player: opts.player, color: c[0], metallic: c[1] }); v.place(x, y, z, heading); if (opts.kinematic) { v.setKinematic(true); v.engineOn = true; v.place(x, y, z, heading); } v.controls.handbrake = !opts.kinematic; if (kind === 'bus') v.lights.interior = true; this.ctx.scene.add(v.object); this.list.push(v); if (opts.player) this.player = v; return v;
  }
  async spawnTram(): Promise<Tram> { const t = new Tram(this.ctx, await this.model('tram')); this.ctx.scene.add(t.object); this.trams.push(t); return t; }
  remove(v: IVehicle): void { const i = this.list.indexOf(v as Vehicle); if (i < 0) return; if (this.driver === v) this.setDriver(null); if (this.player === v) this.player = null; this.list[i].dispose(); this.list.splice(i, 1); }
  /** Closest car whose body (not only its centre) is within `max` metres. */
  nearest(pos: THREE.Vector3, max = 4, filter?: (v: Vehicle) => boolean): Vehicle | null {
    let best: Vehicle | null = null, bd = max; const p = new THREE.Vector3(), q = new THREE.Quaternion();
    for (const v of this.list) { if (filter && !filter(v)) continue; p.copy(pos).sub(v.object.position).applyQuaternion(q.copy(v.object.quaternion).invert()); const d = Math.hypot(Math.max(0, Math.abs(p.x) - v.spec.width / 2), Math.max(0, Math.abs(p.z) - v.spec.length / 2), Math.max(0, Math.abs(p.y) - 2)); if (d < bd) { bd = d; best = v; } } return best;
  }
  /** Hands the car to the player (after the entering animation) or releases it. Sets camera subject and HUD. */
  setDriver(v: Vehicle | null, camera = true): void {
    const old = this.driver; this.driver = v; const ui = this.ctx.ui as unknown as HudUi; if (old && old !== v) { old.controls.throttle = old.controls.brake = old.controls.steer = 0; old.controls.handbrake = true; old.cruise = null; } if (!v) { ui.setVehicle?.(null); return; }
    v.controls.reverse = false; this.hold = true; v.controls.handbrake = true; if (camera) (this.ctx.systems.get('camera') as Cam | undefined)?.setSubject?.(this.subject(v));
  }
  /** Camera subject for src/render/camera.ts. */
  subject(v: Vehicle) {
    const eye = (n: string) => (p: THREE.Vector3, q: THREE.Quaternion) => { v.node(n).getWorldPosition(p); v.object.getWorldQuaternion(q); };
    return { kind: 'vehicle' as const, position: (o: THREE.Vector3) => o.copy(v.object.position), heading: () => v.heading, velocity: (o: THREE.Vector3) => { const l = v.body.linvel(); return o.set(l.x, l.y, l.z); }, height: v.spec.height, length: v.spec.length, eye: eye('A_EYE'), hood: eye('A_CAM_HOOD'), body: v.body };
  }
  private drive(v: Vehicle, dt: number): void {
    const i = this.ctx.input, c = v.controls, d = i.drive; c.steer = d.steer;
    // automatic selector: braking at standstill engages reverse, throttle returns to D
    const sp = v.phys.speed; if (!c.reverse) { this.revHold = d.brake > .3 && sp < .4 ? this.revHold + dt : 0; if (this.revHold > .35) { c.reverse = true; this.revHold = 0; } } else { this.revHold = d.throttle > .3 && sp > -.4 ? this.revHold + dt : 0; if (this.revHold > .25) { c.reverse = false; this.revHold = 0; } }
    c.throttle = c.reverse ? d.brake * .7 : d.throttle; c.brake = c.reverse ? d.throttle : d.brake;
    // auto hold: a standing car stays where it is until the driver gives power, also on a slope
    if (c.throttle > .04) this.hold = false; else if (Math.abs(sp) < .3) this.hold = true; c.handbrake = i.held('handbrake') || !v.engineOn || this.hold;
    if (i.pressed('lights')) v.lights.head = ((v.lights.head + 1) % 3) as 0 | 1 | 2; if (i.pressed('horn')) v.horn(); if (i.pressed('blinkL')) { v.lights.blinkL = !v.lights.blinkL; v.lights.blinkR = false; } if (i.pressed('blinkR')) { v.lights.blinkR = !v.lights.blinkR; v.lights.blinkL = false; }
    // self-cancelling indicators after the turn
    const a = v.phys.steerAngle; if (v.lights.blinkL && this.lastSteer > .12 && a < .05 || v.lights.blinkR && this.lastSteer < -.12 && a > -.05) v.lights.blinkL = v.lights.blinkR = false; if (Math.abs(a) > .12) this.lastSteer = a; else if (Math.abs(a) < .05) this.lastSteer = 0;
  }
  /** A hit is felt as well as heard: short camera jolt and vibration for the driver. */
  private crash(v: Vehicle, dv: number) { if (v !== this.driver) return; (this.ctx.systems.get('camera') as unknown as { kick?(s: number): void } | undefined)?.kick?.(Math.min(1, dv / 5)); try { if (this.ctx.quality.mobile) navigator.vibrate?.(Math.min(180, 30 + dv * 20)); } catch { /* not supported */ } }
  fixedUpdate(dt: number): void {
    if (this.driver && this.ctx.input.mode === 'drive') this.drive(this.driver, dt);
    for (const v of this.list) v.fixedUpdate(dt);
    // kinematic traffic becomes dynamic when a moving car hits it; strong impacts are heard
    const W = this.ctx.physics.world; for (const v of this.list) { if (v.kinematic || v.body.isSleeping()) continue; const l = v.body.linvel(), s = Math.hypot(l.x, l.y, l.z), old = this.prevV.get(v.body.handle) ?? s; this.prevV.set(v.body.handle, s); const before = this.prevL.get(v.body.handle) ?? new THREE.Vector3(l.x, l.y, l.z), was = before.clone(); this.prevL.set(v.body.handle, before.set(l.x, l.y, l.z)); if (Math.abs(s - old) > 1.1 && old > 1.5) this.crash(v, Math.abs(s - old)); if (Math.abs(s - old) > 1.1 && old > 1.5) this.ctx.audio.play('impact', v.object.position.clone(), Math.min(1, Math.abs(s - old) / 6)); if (s < .4 && old < .4) continue; W.contactPairsWith(v.phys.collider, c => { const o = this.list.find(k => k.kinematic && k.phys.collider.handle === c.handle); if (o) {
      // the kinematic car acted like a wall for one step: redo the impact as an inelastic one with both masses
      const ov = new THREE.Vector3(Math.sin(o.heading), 0, Math.cos(o.heading)).multiplyScalar(o.speed), m1 = v.spec.mass, m2 = o.spec.mass, dv = was.distanceTo(ov), vc = was.clone().multiplyScalar(m1).addScaledVector(ov, m2).multiplyScalar(1 / (m1 + m2)); o.setKinematic(false); o.controls.brake = .8;
      if (dv > .8) { const r1 = was.clone().sub(vc).multiplyScalar(-.12), r2 = ov.clone().sub(vc).multiplyScalar(-.12); v.body.setLinvel({ x: vc.x + r1.x, y: l.y, z: vc.z + r1.z }, true); o.body.setLinvel({ x: vc.x + r2.x, y: 0, z: vc.z + r2.z }, true); this.prevL.get(v.body.handle)!.copy(vc); this.prevV.set(v.body.handle, vc.length()); this.ctx.audio.play('impact', o.object.position.clone(), Math.min(1, dv / 6)); } o.onHit?.(dv * m1 * m2 / (m1 + m2)); } }); }
  }
  update(dt: number): void {
    this.t += dt; for (const v of this.list) v.update(dt, this.t); for (const t of this.trams) t.update(dt); const p = this.driver ?? this.player, env = this.ctx.env;
    const on = p && p.lights.head ? p.lights.head === 2 ? 55 : 25 : 0; this.lamps.forEach((l, i) => { l.intensity = on * (.12 + .88 * env.night) * (env.night > .03 || env.interior > .5 ? 1 : 0); if (p && on) { const sx = i ? -1 : 1; l.position.set(sx * .62, .70, 2.12).applyMatrix4(p.object.matrixWorld); l.target.position.set(sx * .45, p.lights.head === 2 ? .45 : -.25, 20).applyMatrix4(p.object.matrixWorld); l.target.updateMatrixWorld(); } });
    if (this.driver) { const v = this.driver, g = v.phys.gear; (this.ctx.ui as unknown as HudUi).setVehicle?.({ kmh: v.phys.kmh, gear: g < 0 ? 'R' : v.controls.handbrake && v.phys.kmh < 1 ? 'P' : `D${g}`, blinkL: v.lights.blinkL, blinkR: v.lights.blinkR, lights: v.lights.head }); }
  }
  /** Mirrors look at the scene from their own place; the city is culled for them separately. */
  lateUpdate(dt: number): void { this.mirror?.update(this.driver, dt); }
  serialize(): unknown { return { player: this.player?.serialize() ?? null }; }
  deserialize(d: unknown): void { const p = (d as { player?: { x: number; y: number; z: number; h: number; locked: boolean; odo: number; dirt: number; battery: number } | null })?.player; if (!p || !this.player) return; const v = this.player; v.place(p.x, p.y + .05, p.z, p.h); v.locked = p.locked; v.odo = p.odo; v.dirt = p.dirt; v.phys.battery = p.battery ?? .6; }
  dispose(): void { [...this.list].forEach(v => this.remove(v)); this.trams.forEach(t => t.dispose()); this.lamps.forEach(l => l.removeFromParent()); this.mirror?.dispose(); }
}
export function createSystems(): ISystem[] { return [new VehicleSystem()]; }
