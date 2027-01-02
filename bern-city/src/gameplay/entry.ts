// Getting into, sitting in and getting out of a car. Every contact comes from the anchors of the car: body, feet and hands follow
// curves in the frame of the car (motion warping), the rig solves the limbs. The figure is never hidden and never jumps.
import * as THREE from 'three';
import { GROUP, type GameContext } from '../core/types';
import { groups, type Physics } from '../physics/physics';
import type { CameraSystem } from '../render/camera';
import type { PlayerController } from '../character/index';
import type { Vehicle, VehicleSystem } from '../vehicle/index';
import { Belt } from './belt';
import { walkPath } from './path';
import { clamp01, jerk, smooth, Track, wrapA } from './track';

type V3 = THREE.Vector3; type Side = 'l' | 'r'; const SIDES: Side[] = ['l', 'r'];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), lerp = THREE.MathUtils.lerp;
export type EntryState = 'foot' | 'approach' | 'enter' | 'abort' | 'shift' | 'drive' | 'exit';
type AnchorId = 'HANDLE' | 'PULL' | 'GRIP_L' | 'GRIP_R' | 'BELT' | 'BUCKLE' | 'START' | 'EDGE';
/** One contact of a hand; `link` moves directly from the previous contact instead of letting the arm hang in between. */
interface Contact { a: AnchorId; t0: number; t1: number; link?: boolean; reach?: number; grip?: number }
interface Foot { pos: Track; rot: Track; /** 0 outside (gravity frame) … 1 inside (frame of the car). */ k: Track }
interface Plan {
  end: number; m: 1 | -1; pelvis: Track; head: Track; spine: Track; k: Track; sit: Track; door: Track | null; foot: Record<Side, Foot>; hand: Record<Side, Contact[]>;
  weight: Track; look: [number, AnchorId | 'AHEAD' | null][]; events: [number, () => void][]; gy: number; done: () => void;
}
/** Measured contact quality, read by the regression test. */
export interface EntryProbe { state: EntryState; t: number; hand: Partial<Record<Side, { anchor: AnchorId; err: number }>>; pelvis: V3; seat: number; foot: Record<Side, number> }

/** Finger direction and back of the hand for each anchor, driver side of a left-hand drive car, axes of the car. */
const HOLD: Record<AnchorId, [V3, V3]> = {
  HANDLE: [V(-.78, .02, .60), V(.25, -.92, .28)], EDGE: [V(-.10, .50, .86), V(.97, .10, .05)], PULL: [V(.45, -.55, .70), V(-.25, .78, .55)], GRIP_L: [V(0, 0, 1), V(1, 0, 0)], GRIP_R: [V(0, 0, 1), V(-1, 0, 0)],
  BELT: [V(.75, .25, -.60), V(.35, .55, .75)], BUCKLE: [V(.10, -.80, -.45), V(-.75, .10, .45)], START: [V(-.10, .12, .98), V(0, .98, -.15)],
};
const quatOf = (f: V3, b: V3) => { const z = f.clone().normalize(), y = b.clone().addScaledVector(z, -b.dot(z)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z)); };
const yawQ = (a: number, o = new THREE.Quaternion()) => o.setFromAxisAngle(UP, a);

export class CarEntry {
  state: EntryState = 'foot'; car: Vehicle | null = null; t = 0; probe: EntryProbe | null = null;
  /** Seat the player uses right now: 1 driver side, -1 passenger side. */
  private m: 1 | -1 = 1; private plan: Plan | null = null; private next = 0; private rate = 1; private seated = new THREE.Quaternion(); private seatPitch = 0; private belt: Belt; private token = 0; private from: { pos: V3; q: THREE.Quaternion; feet: Record<Side, { p: V3; yaw: number }> } | null = null; private abortT = 0; private stuck = 0;
  private rim: Record<Side, { phi: number; t: number; from: number; /** Angle on the clock face where a hand that lets go takes hold again. */ goal: number }> = { l: { phi: 0, t: 1, from: 0, goal: 0 }, r: { phi: 0, t: 1, from: 0, goal: 0 } };
  private pedal = 0; private q1 = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private v1 = V(); private v2 = V(); private tH: Record<Side, { pos: V3; quat: THREE.Quaternion }> = { l: { pos: V(), quat: new THREE.Quaternion() }, r: { pos: V(), quat: new THREE.Quaternion() } }; private tF: Record<Side, { pos: V3; quat: THREE.Quaternion }> = { l: { pos: V(), quat: new THREE.Quaternion() }, r: { pos: V(), quat: new THREE.Quaternion() } }; private tP = { pos: V(), quat: new THREE.Quaternion() }; private look = V(); private eyeW = 0; private lean = [0, 0];
  onState: (s: EntryState) => void = () => undefined;

  constructor(private ctx: GameContext, private P: PlayerController, private V: VehicleSystem) {
    const A = P.rig.anims, Q = new Float64Array(A.nb * 4), C = new Float64Array(17); A.get('drive').add(0, 1, Q, C); const i = A.id.get('pelvis')! * 4; this.seated.set(Q[i], Q[i + 1], Q[i + 2], Q[i + 3]).normalize(); this.belt = new Belt(); ctx.scene.add(this.belt.mesh);
    // first-person view follows the real head while an interaction moves the body
    const S = P.subject, self = this; S.eye = function (p: V3) { S.position(p); const c = self.cam; p.y += (S.height ?? 1.75) - .12; if (self.eyeW > 0) { P.rig.joint('head', self.v2); const h = P.rig.object.rotation.y; self.v2.y += .085; self.v2.x += Math.sin(h) * .11; self.v2.z += Math.cos(h) * .11; p.lerp(self.v2, self.eyeW); } void c; };
  }
  private get phys() { return this.ctx.physics as Physics; } private get cam() { return this.ctx.systems.get('camera') as CameraSystem | undefined; }
  get busy() { return this.state !== 'foot' && this.state !== 'drive'; } get driving() { return this.state === 'drive'; }
  private set(s: EntryState) { this.state = s; this.t = 0; this.next = 0; this.onState(s); }

  // ------------------------------------------------------------------------------------------------ anchors
  /** Point of the undeformed model in the frame of BODY, mirrored for the passenger side. */
  private local(car: Vehicle, name: string, m = 1): V3 { const o = car.node(name), p = V(); let q: THREE.Object3D | null = o; p.set(0, 0, 0); while (q && q.name !== 'BODY') { p.applyMatrix4(q.matrix); q = q.parent; } p.x *= m; return p; }
  /** Hips of the driver: whoever has shorter legs than the seat is set up for slides it forward, as in a real car. */
  private sitAt(car: Vehicle): V3 { const p = this.local(car, 'A_SEAT'); p.z += THREE.MathUtils.clamp((.873 - this.P.rig.legLength) * .8, 0, .07); return p; }
  /** World pose of an anchor right now: doors and steering wheel carry their anchors. */
  private anchor(car: Vehicle, a: AnchorId, side: Side, m: 1 | -1, pos: V3, quat: THREE.Quaternion) {
    const body = car.node('BODY'); if (a === 'GRIP_L' || a === 'GRIP_R') { this.rimPose(car, side, pos, quat); return; }
    if (a === 'HANDLE' || a === 'PULL' || a === 'EDGE') { const src = car.node(a === 'PULL' ? 'A_PULL_IN' : 'A_HANDLE_OUT'), door = car.node(m > 0 ? 'DOOR_FL' : 'DOOR_FR'); pos.copy(src.position); if (a === 'EDGE') { pos.x += .012; pos.y += .10; pos.z -= .09; } pos.x *= m; door.localToWorld(pos); door.getWorldQuaternion(quat); }
    else { if (a === 'START') { const s = this.local(car, 'STEER'); pos.set(s.x - .225 * Math.sign(s.x), s.y + .03, s.z + .125); } else pos.copy(this.local(car, a === 'BELT' ? 'A_BELT' : 'A_BUCKLE')); body.localToWorld(pos); body.getWorldQuaternion(quat); m = 1; }
    const [f, b] = HOLD[a], mirror = m < 0; quat.multiply(quatOf(mirror ? V(-f.x, f.y, f.z) : f, mirror ? V(-b.x, b.y, b.z) : b));
  }
  /** Hand on the rim of the steering wheel; the hands let go in turn when the wheel is turned far. */
  private rimPose(car: Vehicle, side: Side, pos: V3, quat: THREE.Quaternion) {
    const st = car.node('STEER'), ax = (st.userData.axis as number[] | undefined) ?? [0, .4067, -.9135], a = V(ax[0], ax[1], ax[2]).normalize(), g = car.node(side === 'l' ? 'A_GRIP_L' : 'A_GRIP_R').position, R = this.rim[side], along = g.dot(a), rad = g.clone().addScaledVector(a, -along), ang = this.wheel(car) + R.phi;
    rad.applyAxisAngle(a, ang); const lift = R.t < 1 ? Math.sin(Math.PI * R.t) * .035 : 0, out = rad.clone().normalize(); pos.copy(st.position).addScaledVector(a, along + lift).add(rad).addScaledVector(out, lift * .5); const body = car.node('BODY'); body.localToWorld(pos);
    const tan = a.clone().cross(out).multiplyScalar(side === 'l' ? -1 : 1), up = V(0, 1, 0).addScaledVector(a, -a.y).normalize(), f = a.clone().multiplyScalar(-.88).addScaledVector(up, .26).addScaledVector(tan.y < 0 ? tan.negate() : tan, .12), b = out.clone().addScaledVector(a, .35).addScaledVector(V(side === 'l' ? 1 : -1, 0, 0), .5); body.getWorldQuaternion(quat).multiply(quatOf(f, b));
  }
  private wheel(car: Vehicle) { const st = car.node('STEER'), ax = (st.userData.axis as number[] | undefined) ?? [0, .4067, -.9135], q = st.quaternion; return 2 * Math.atan2(q.x * ax[0] + q.y * ax[1] + q.z * ax[2], q.w) + this.turns(car); }
  /** The quaternion forgets full turns, the road wheel angle does not. */
  private turns(car: Vehicle) { const st = car.node('STEER'), ax = (st.userData.axis as number[] | undefined) ?? [0, .4067, -.9135], q = st.quaternion, a = 2 * Math.atan2(q.x * ax[0] + q.y * ax[1] + q.z * ax[2], q.w), real = this.steerVis; return Math.round((real - a) / (2 * Math.PI)) * 2 * Math.PI; }
  private steerVis = 0;
  private regrip(car: Vehicle, dt: number) {
    this.steerVis += THREE.MathUtils.clamp((car.phys.steerAngle * 14.5 - this.steerVis) * Math.min(1, dt * 18), -9 * dt, 9 * dt); const w = this.wheel(car), lim = .66, other = (s: Side) => this.rim[s === 'l' ? 'r' : 'l'];
    for (const s of SIDES) { const R = this.rim[s]; if (R.t < 1) { R.t = Math.min(1, R.t + dt / .24); R.phi = lerp(R.from, R.goal - w, jerk(0, 1, R.t)); continue; } let a = w + R.phi; if (Math.abs(a) > lim + .08) { a = Math.sign(a) * (lim + .08); R.phi = a - w; } /* the rim slides through a hand that has to wait for the other */ if (Math.abs(a) > lim && other(s).t >= 1 || Math.abs(w) < .05 && Math.abs(a) > .12 && other(s).t >= 1) { R.t = 0; R.from = R.phi; R.goal = Math.abs(w) < .05 ? 0 : -Math.sign(a) * .5; } }
  }

  // ------------------------------------------------------------------------------------------------ checks
  /** Widest free opening 0..1 of a front door, and whether a person can stand beside it. */
  clearance(car: Vehicle, m: 1 | -1): { open: number; stand: boolean } {
    const P = this.phys, R = P.R, W = P.world, f = R.QueryFilterFlags.EXCLUDE_SENSORS, g = groups(0xffff, GROUP.STATIC | GROUP.VEHICLE), h = this.local(car, 'DOOR_FL', m), q = car.object.quaternion, hit = (p: V3, r: THREE.Quaternion, s: InstanceType<typeof R.Shape>) => !!W.intersectionWithShape(p, r, s, f, g, undefined, car.body);
    const leaf = new R.Cuboid(.05, .34, .46); let open = 0; for (let i = 1; i <= 8; i++) { const a = 1.18 * i / 8 * .8, r = q.clone().multiply(yawQ(-a * m)), c = V(0, 0, -.58).applyQuaternion(yawQ(-a * m)).add(h); c.y = h.y + .18; if (hit(c.applyQuaternion(q).add(car.object.position), r, leaf)) break; open = i / 8 * .8; }
    const body = new R.Capsule(.42, .2), at = (p: V3) => { const w = p.applyQuaternion(yawQ(car.heading)).add(car.object.position), gr = P.groundAt(w.x, w.z, w.y + 1, 2.2); return !!gr && Math.abs(gr.y - car.object.position.y) < .45 && !hit(w.setY(gr.y + .95), new THREE.Quaternion(), body); };
    return { open, stand: at(this.standAt(car, m)) && at(this.standAt(car, m).lerp(V(h.x + .25 * m, 0, h.z - .7), .8)) };
  }
  /** Place where the door is opened from, car frame (ground plane). */
  private standAt(car: Vehicle, m: 1 | -1) { const h = this.local(car, 'DOOR_FL'), s = this.local(car, 'A_SEAT'); return V((h.x + .36) * m, 0, s.z - .34); }
  private stance(c: V3, h: number, side: Side) { const s = side === 'l' ? 1 : -1, y = h + s * .12, k = this.P.rig.height / 1.78; return { p: V(c.x + Math.cos(h) * s * .095 * k + Math.sin(h) * .01 + Math.sin(y) * .128, 0, c.z - Math.sin(h) * s * .095 * k + Math.cos(h) * .01 + Math.cos(y) * .128), yaw: y }; }

  // ------------------------------------------------------------------------------------------------ approach
  /** Walks to the door and gets in. Resolves with an explanation when it is not possible. */
  async enter(car: Vehicle): Promise<string | null> {
    if (this.state !== 'foot' || !this.P.enabled) return 'beschäftigt'; if (Math.abs(car.speed) > .5) return 'Das Auto fährt noch';
    const d = this.clearance(car, 1), e = this.clearance(car, -1); let m: 1 | -1 = 1; const ok = (c: { open: number; stand: boolean }) => c.stand && c.open >= .45; if (!ok(d)) { if (!ok(e)) return 'Zu eng. Keine Tür geht weit genug auf.'; m = -1; }
    const P = this.P, id = ++this.token; this.car = car; this.m = m; this.doorMax = Math.min(.5, (m > 0 ? d : e).open); this.set('approach'); if (m < 0) this.ctx.ui.toast('Die Fahrertür ist blockiert. Du steigst rechts ein.');
    const toW = (p: V3) => p.clone().applyQuaternion(yawQ(car.heading)).add(car.object.position), goal = toW(this.standAt(car, m)), gg = this.phys.groundAt(goal.x, goal.z, goal.y + .8, 2); goal.y = gg?.y ?? goal.y; const pts = P.position.distanceTo(goal) < .5 ? [] : walkPath(this.phys, P.position.clone(), goal, .27) ?? walkPath(this.phys, P.position.clone(), goal, .21); if (!pts) return this.cancel(id, 'Von hier führt kein Weg zur Autotür.'); pts.pop();
    const unlock = () => { if (car.locked && this.state === 'approach') { car.setLocked(false); this.ctx.audio.play('key', P.position.clone(), .5); } }; if (P.position.distanceTo(car.object.position) < 6) unlock();
    for (const p of pts) { if (!await P.walkTo(p, { speed: 1.45, stop: .2 }) || id !== this.token) return this.cancel(id); } unlock();
    const face = car.heading - (m > 0 ? 1.28 : -1.28), at = goal; let arrived = await P.walkTo(at, { speed: 1.3 }); if (id !== this.token) return null; if (arrived) arrived = await P.walkTo(at, { heading: face, speed: .8, stop: .1 }); if (id !== this.token) return null;
    if (!arrived || P.position.distanceTo(at.setY(P.position.y)) > .25) return this.cancel(id, !arrived ? null : 'Der Weg zur Tür ist versperrt'); this.beginEnter(); return null;
  }
  private cancel(id: number, why: string | null = null) { if (id === this.token && this.state === 'approach') { this.car = null; this.set('foot'); } return why; }
  /** Stops whatever can still be stopped; seated or half seated people finish the movement first. */
  interrupt() { if (this.state === 'approach') { this.token++; this.P.cancelWalk(); this.car = null; this.set('foot'); } else if (this.state === 'enter' && this.t < 1.1 && this.plan) { this.abortT = 0; this.state = 'abort'; this.leaveSide(.9); } }
  private doorMax = .5;
  /** Pose of the body as it is now, in the yaw frame of the car. */
  private capture(car: Vehicle) {
    const r = this.P.rig, inv = yawQ(-car.heading), loc = (p: V3) => p.sub(car.object.position).applyQuaternion(inv), yaw = (n: string) => { const f = V(0, 0, 1).applyQuaternion(r.turn(n, this.q1)).applyQuaternion(inv); return Math.atan2(f.x, f.z); }; r.object.updateMatrixWorld(true);
    return { pos: loc(r.joint('pelvis')), q: r.turn('pelvis', new THREE.Quaternion()).premultiply(inv), feet: { l: { p: loc(r.solePoint('l')), yaw: yaw('foot_l') }, r: { p: loc(r.solePoint('r')), yaw: yaw('foot_r') } } };
  }
  private groundY(car: Vehicle, x: number, z: number) { const w = V(x, 0, z).applyQuaternion(yawQ(car.heading)).add(car.object.position), g = this.phys.groundAt(w.x, w.z, w.y + .6, 1.4); return g ? g.y - car.object.position.y : 0; }

  /** Camera beside the door while the body gets in or out: from above the roof nothing of the movement could be seen. */
  private sideView(car: Vehicle, m: 1 | -1, blend: number) {
    const cam = this.cam; if (!cam || cam.mode === 'first' || cam.shotActive) return; const h = this.local(car, 'DOOR_FL'), at = (x: number, y: number, z: number) => V(x * m, y, z).applyQuaternion(yawQ(car.heading)).add(car.object.position);
    this.filmed = cam.side(at(h.x - .1, 1.0, h.z - .55), [at(h.x + 2.3, 1.62, h.z + 2.1), at(h.x + 2.2, 1.62, h.z - 2.9), at(h.x + 1.5, 1.7, h.z + 2.9), at(h.x + 1.3, 1.75, h.z - 3.3), at(h.x + 2.9, 1.5, h.z - .4), at(h.x + .6, 1.8, h.z + 3.4), at(h.x + .5, 1.85, h.z - 3.6)], { blend, body: car.body }); if (this.filmed) cam.around(car.object.position);
  }
  private filmed = false;
  private leaveSide(blend: number) { if (this.filmed) { this.filmed = false; this.cam?.release(blend); } }
  private beginEnter() {
    this.sideView(this.car!, this.m, 1.2);
    const car = this.car!, P = this.P, m = this.m, c = this.from = this.capture(car), N: Side = m > 0 ? 'l' : 'r', F: Side = m > 0 ? 'r' : 'l', hx = this.local(car, 'DOOR_FL').x, S = this.sitAt(car), fl = this.local(car, 'A_FOOT_L'), fr = this.local(car, 'A_FOOT_R'), floor = fl.y - .045, over = floor + .16, zs = this.local(car, 'A_SEAT').z, D = this.doorMax; P.setEnabled(false); P.puppet = (dt) => this.update(dt);
    const H = c.pos.y, M = (x: number) => x * m, gy = (x: number, z: number) => this.groundY(car, M(x), z), h0 = wrapA(P.rig.object.rotation.y - car.heading) * m, n0 = c.feet[N], f0 = c.feet[F], sx = M(c.pos.x), A = V(hx + .25, 0, zs + .22), ga = gy(A.x, A.z), gc = (ga + gy(M(c.pos.x), c.pos.z)) / 2, hip = H - gy(M(c.pos.x), c.pos.z), nEnd = m > 0 ? fl : V(.25, fr.y, fr.z - .02), fEnd = m > 0 ? fr : V(.48, fr.y, fr.z - .02);
    // a car that leans towards the figure on a slope turns the grip of its door handle downwards: bend the knees to reach it
    const hv = V(); this.anchor(car, 'HANDLE', N, m, hv, new THREE.Quaternion()); hv.sub(car.object.position).applyQuaternion(yawQ(-car.heading)); const low = THREE.MathUtils.clamp((M(hv.x) - this.local(car, 'A_HANDLE_OUT').x - .04) * .7, 0, .09), pz = THREE.MathUtils.clamp(-.385, c.pos.z + .05, c.pos.z + .14); // the walk ends a few centimetres early or late; the hips even that out
    const neck = this.ctx, X = (k: number[][]) => new Track(k.map(([t, x, y, z]) => [t, x * m, y, z])), Y = (k: number[][]) => new Track(k.map(([t, yaw, pitch]) => [t, yaw * m, pitch])), end = m > 0 ? 6.15 : 4.7; void neck;
    const grip = (s: Side): AnchorId => (s === 'l' ? 'GRIP_L' : 'GRIP_R');
    this.plan = { end, m, gy: gc, done: () => (m > 0 ? this.seatDriver() : this.beginShift(1)),
      pelvis: X([[0, sx, H, c.pos.z], [.42, sx - .04, H - .065 - low, pz], [.9, sx + .03, H - .07 - low, pz], [1.5, hx + .27, ga + hip - .03, zs + .04], [1.95, hx + .15, ga + hip - .09, zs + .06], [2.35, hx - .06, lerp(ga + hip, S.y, .52), zs + .02], [2.75, S.x + .13, S.y + .075, zs + .005], [3.05, S.x + .03, S.y + .006, zs], [3.4, S.x, S.y, S.z]]),
      head: new Track([[0, h0 * m], [.9, (h0 + .08) * m], [1.5, -.72 * m], [1.95, -.28 * m], [2.35, .12 * m], [2.8, .32 * m], [3.2, .14 * m], [3.65, 0]]),
      // pitch forward, roll towards the car, yaw towards the outside
      spine: new Track([[0, 0, 0, 0], [.4, .36, .0, -.25], [.86, .32, -.08, -.32], [1.4, .08, 0, 0], [1.75, .16, 0, 0], [2.35, .62, -.34, .08], [2.72, .50, -.40, .10], [3.0, .26, .12, .10], [3.3, .30, .55, .14], [3.55, .22, .36, .14], [3.95, .08, .14, .06], [4.3, .10, 0, 0], [4.55, .17, 0, .22], [5.05, .12, -.04, -.04], [5.48, .44, -.10, .12], [5.62, .44, -.10, .12], [6.1, .11, 0, 0]].map((k) => [k[0], k[1], k[2] * m, k[3] * m])),
      k: new Track([[0, 0], [1.9, 0], [3, 1]]), sit: new Track([[0, 0], [2.25, 0], [3.3, 1]]), door: new Track([[0, 0], [.50, 0], [.84, D * .36], [1.4, D], [3.28, D], [3.68, D * .5], [4.02, 0]]), weight: new Track([[0, 0], [.3, 1]]),
      foot: { [N]: {
        pos: X([[0, M(n0.p.x), n0.p.y, n0.p.z], [1.08, M(n0.p.x), n0.p.y, n0.p.z], [1.28, (M(n0.p.x) + A.x) / 2, Math.max(n0.p.y, ga) + .07, (n0.p.z + A.z) / 2], [1.5, A.x, ga, A.z], [2.82, A.x, ga, A.z], [3.02, hx + .13, over - .06, zs + .32], [3.2, hx - .05, over + .04, zs + .5], [3.4, lerp(nEnd.x, hx, .3), over, zs + .68], [3.62, nEnd.x, nEnd.y, nEnd.z]]),
        rot: Y([[0, M(n0.yaw), 0], [1.08, M(n0.yaw), 0], [1.28, M(n0.yaw) * .6 - .1, .3], [1.5, -.12, 0], [2.7, -.12, 0], [2.95, 0, .35], [3.25, .02, .05], [3.62, 0, -.27]]), k: new Track([[0, 0], [2.82, 0], [3.3, 1]]) },
      [F]: {
        pos: X([[0, M(f0.p.x), f0.p.y, f0.p.z], [1.33, M(f0.p.x), f0.p.y, f0.p.z], [1.64, hx + .24, ga + .2, zs - .02], [1.84, hx + .03, over + .03, zs + .30], [2.05, lerp(S.x, hx, .5), over + .03, zs + .50], [2.3, fEnd.x + .06, floor, zs + .64], [3.0, fEnd.x + .06, floor, zs + .64], [3.18, fEnd.x + .03, floor + .05, lerp(zs + .64, fEnd.z, .5)], [3.38, fEnd.x, fEnd.y, fEnd.z]]),
        rot: Y([[0, M(f0.yaw), 0], [1.33, M(f0.yaw), 0], [1.62, -.9, .45], [1.95, -.25, .1], [2.3, 0, 0], [3.0, 0, 0], [3.38, 0, -.27]]), k: new Track([[0, 0], [1.42, 0], [2.1, 1]]) } } as Record<Side, Foot>,
      hand: { [N]: [{ a: 'HANDLE', t0: .40, t1: .82, reach: .38, grip: .8 }, { a: 'PULL', t0: 3.28, t1: 4.06, reach: .5, grip: .75 }, ...(m > 0 ? [{ a: grip(N), t0: 4.52, t1: 99, link: true, grip: .9 }] : [])],
        [F]: m > 0 ? [{ a: grip(F), t0: 2.72, t1: 3.9, reach: .5, grip: .8 }, { a: 'BELT', t0: 4.45, t1: 4.55, link: true, grip: .75 }, { a: 'BUCKLE', t0: 5.06, t1: 5.14, link: true, grip: .75 }, { a: 'START', t0: 5.5, t1: 5.6, link: true, grip: .45 }, { a: grip(F), t0: 5.95, t1: 99, link: true, grip: .9 }] : [] } as Record<Side, Contact[]>,
      look: [[0, 'HANDLE'], [1.0, 'GRIP_R'], [3.1, 'PULL'], [4.0, m > 0 ? 'BELT' : null], [4.55, m > 0 ? 'BUCKLE' : null], [5.15, 'START'], [5.6, 'AHEAD']],
      events: [[.32, () => { this.ctx.input.mode = 'foot'; }], [1.1, () => { this.ctx.input.mode = 'cutscene'; }], [2.2, () => void P.rig.play('drive', { layer: 'full', fade: .95, loop: true })], [2.5, () => this.ctx.audio.play('cloth', P.rig.object.position.clone(), .7)], ...(m > 0 ? this.startUp(car, 4.5, 4.1) : [])] };
    this.rate = 1; this.fix = [0, 0]; for (const s of SIDES) this.rim[s] = { phi: 0, t: 1, from: 0, goal: 0 }; this.steerVis = car.phys.steerAngle * 14.5; this.set('enter');
  }
  /** Belt, ignition and camera; `b` is the time the hand takes the belt, `c` the start of the camera move. */
  private startUp(car: Vehicle, b: number, c: number): [number, () => void][] { return [[c, () => { this.leaveSide(0.001); this.cam?.setSubject(this.V.subject(car), 1.9); if (this.cam && this.cam.mode === 'chase') { this.cam.yaw = car.heading; this.cam.pitch = .13; this.cam.around(car.object.position); } /* behind the car, ready to drive off */ }], [b, () => { this.belt.grab(); this.ctx.audio.play('belt_pull', car.object.position.clone(), .5); }], [b + .6, () => { this.belt.lock(); car.belt = true; this.ctx.audio.play('belt', car.object.position.clone(), .7); }], [b + 1.06, () => { car.engineOn = true; if (this.ctx.env.night > .25 || this.ctx.env.interior > .4 || this.ctx.env.weather === 'fog') car.lights.head = Math.max(1, car.lights.head) as 1; }]]; }

  /** Slides between the two front seats (only when one door is blocked). dir 1: to the driver seat, -1: to the passenger seat. */
  private beginShift(dir: 1 | -1) {
    const car = this.car!, S = this.sitAt(car), fl = this.local(car, 'A_FOOT_L'), fr = this.local(car, 'A_FOOT_R'), fy = fr.y, fz = fr.z - .02, floor = fl.y - .045, hop = floor + .30, to = dir > 0, a = to ? -S.x : S.x, b = -a, P0 = to ? [V(-.25, fy, fz), V(-.48, fy, fz)] : [fl, fr], P1 = to ? [fl, fr] : [V(-.25, fy, fz), V(-.48, fy, fz)]; // [left foot, right foot]
    const ft = (p: V3, q: V3, t0: number): Foot => ({ pos: new Track([[0, p.x, p.y, p.z], [t0, p.x, p.y, p.z], [t0 + .22, lerp(p.x, q.x, .25), hop, fz - .14], [t0 + .42, lerp(p.x, q.x, .75), hop, fz - .14], [t0 + .68, q.x, q.y, q.z]]), rot: new Track([[0, 0, -.27], [t0, 0, -.27], [t0 + .3, 0, .1], [t0 + .68, 0, -.27]]), k: new Track([[0, 1]]) }), first: Side = to ? 'l' : 'r', order = { [first]: .25, [first === 'l' ? 'r' : 'l']: 1.45 } as Record<Side, number>;
    const gripF: Side = to ? 'l' : 'r'; this.m = dir; this.plan = { end: to ? 4.5 : 2.5, m: 1, gy: 0, door: null, k: new Track([[0, 1]]), sit: new Track([[0, 1]]), weight: new Track([[0, 1]]), head: new Track([[0, 0], [.9, .25 * dir], [1.7, .12 * dir], [2.3, 0]]), pelvis: new Track([[0, a, S.y, S.z], [.55, a + .04 * dir, S.y + .05, S.z + .03], [1.05, a + .30 * dir, S.y + .17, S.z + .05], [1.5, b - .16 * dir, S.y + .13, S.z + .03], [2.05, b, S.y, S.z]]), spine: new Track([[0, 0, 0, 0], [.6, .35, -.05 * dir, 0], [1.1, .48, -.12 * dir, 0], [1.6, .38, .06 * dir, 0], [2.2, .05, 0, 0], ...(to ? [[3.5, .08, 0, 0], [3.9, .44, -.10, .12], [4.02, .44, -.10, .12], [4.45, .11, 0, 0]] : [])]),
      foot: { l: ft(P0[0], P1[0], order.l), r: ft(P0[1], P1[1], order.r) }, hand: to ? { l: [{ a: 'GRIP_L', t0: 1.5, t1: 99, reach: .6, grip: .9 }], r: [{ a: 'GRIP_R', t0: 1.9, t1: 2.5, reach: .5, grip: .8 }, { a: 'BELT', t0: 2.85, t1: 2.95, link: true, grip: .75 }, { a: 'BUCKLE', t0: 3.46, t1: 3.54, link: true, grip: .75 }, { a: 'START', t0: 3.9, t1: 4.0, link: true, grip: .45 }, { a: 'GRIP_R', t0: 4.35, t1: 99, link: true, grip: .9 }] } : { [gripF]: [{ a: gripF === 'l' ? 'GRIP_L' : 'GRIP_R', t0: 0, t1: .9, link: true, grip: .8 }], [gripF === 'l' ? 'r' : 'l']: [{ a: gripF === 'l' ? 'GRIP_R' : 'GRIP_L', t0: 0, t1: .25, link: true, grip: .8 }] } as unknown as Record<Side, Contact[]>,
      look: to ? [[0, 'GRIP_R'], [2.4, 'BELT'], [2.95, 'BUCKLE'], [3.6, 'START'], [4, 'AHEAD']] : [[0, 'AHEAD']], events: to ? this.startUp(car, 2.9, 1.6) : [], done: () => (to ? this.seatDriver() : this.beginExit(-1)) }; this.set('shift');
  }
  private seatDriver() { const c = this.car!; this.plan = null; this.lean[0] = .11; this.lean[1] = 0; this.P.rig.setSpine(.11, 0, 0); this.set('drive'); this.V.setDriver(c, false); this.cam?.setSubject(this.V.subject(c), 0.001); this.ctx.input.mode = 'drive'; }
  /** Seats the player at once (loading a saved game). */
  place(car: Vehicle) { this.token++; if (this.P.enabled) this.P.setEnabled(false); this.P.puppet = (dt) => this.update(dt); this.car = car; this.m = 1; car.locked = false; car.engineOn = true; car.belt = true; this.belt.lock(true); for (const d of ['DOOR_FL', 'DOOR_FR'] as const) car.door(d, 0); this.steerVis = 0; void this.P.rig.play('drive', { layer: 'full', fade: .001, loop: true }); this.eyeW = 1; this.seatDriver(); this.cam?.snap(car.heading); this.update(1 / 60); }

  /** Drops every interaction at once (before a saved game is loaded). */
  reset() { this.token++; this.leaveSide(0); const r = this.P.rig; this.P.cancelWalk(); if (this.state === 'foot') return; if (this.car) { this.V.setDriver(null); this.car.belt = false; for (const d of ['DOOR_FL', 'DOOR_FR'] as const) this.car.door(d, 0); } this.free(); r.stop('full', .001); this.P.puppet = null; this.plan = null; this.car = null; this.belt.hide(); this.eyeW = 0; r.object.quaternion.identity(); this.P.setEnabled(true); this.ctx.input.mode = 'foot'; this.set('foot'); }

  // ------------------------------------------------------------------------------------------------ leaving
  /** Stops the engine and gets out; returns an explanation when there is no room. */
  exit(): string | null {
    const car = this.car; if (this.state !== 'drive' || !car) return null; if (Math.abs(car.speed) > .6) return 'Zuerst anhalten'; const ok = (c: { open: number; stand: boolean }) => c.stand && c.open >= .45, d = this.clearance(car, 1); let m: 1 | -1 = 1; if (!ok(d)) { const e = this.clearance(car, -1); if (!ok(e)) return 'Zu eng zum Aussteigen. Bitte etwas weiterfahren.'; m = -1; this.doorMax = Math.min(.5, e.open); this.ctx.ui.toast('Links ist kein Platz. Du steigst rechts aus.'); } else this.doorMax = Math.min(.5, d.open);
    this.V.setDriver(null); car.controls.handbrake = true; this.ctx.input.mode = 'cutscene'; if (m < 0) { const first = this.release(car, .35); this.beginShift(-1); const p = this.plan!; const shift = 1.25; this.delay(p, shift); p.events = first; p.hand = { l: [{ a: 'GRIP_L', t0: -1, t1: 1.4, link: true, grip: .9 }], r: [{ a: 'START', t0: .3, t1: .4, link: true, grip: .45 }, { a: 'BUCKLE', t0: .8, t1: .95, link: true, grip: .7 }] }; p.hand.r.unshift({ a: 'GRIP_R', t0: -1, t1: 0, link: true, grip: .9 }); } else this.beginExit(1); return null;
  }
  private delay(p: Plan, s: number) { const d = (t: Track) => new Track(t.k.length > 1 || t.k[0][0] !== 0 ? [[0, ...t.k[0].slice(1)], ...t.k.map((k) => [k[0] + s, ...k.slice(1)]).filter((k) => k[0] > 0)] : t.k); p.pelvis = d(p.pelvis); p.head = d(p.head); p.spine = d(p.spine); for (const q of SIDES) { p.foot[q].pos = d(p.foot[q].pos); p.foot[q].rot = d(p.foot[q].rot); } p.end += s; }
  private release(car: Vehicle, t: number): [number, () => void][] { return [[t, () => { car.engineOn = false; car.lights.blinkL = car.lights.blinkR = false; }], [t + .55, () => { car.belt = false; this.belt.open(); this.ctx.audio.play('belt_release', car.object.position.clone(), .7); }]]; }
  private beginExit(m: 1 | -1) {
    const car = this.car!, P = this.P, N: Side = m > 0 ? 'l' : 'r', F: Side = m > 0 ? 'r' : 'l', hx = this.local(car, 'DOOR_FL').x, S = this.sitAt(car), fl = this.local(car, 'A_FOOT_L'), fr = this.local(car, 'A_FOOT_R'), floor = fl.y - .045, over = floor + .16, zs = this.local(car, 'A_SEAT').z, D = this.doorMax, M = (x: number) => x * m, o = m > 0 ? 0 : -1.0; this.m = m;
    const n0 = m > 0 ? fl : V(.25, fr.y, fr.z - .02), f0 = m > 0 ? fr : V(.48, fr.y, fr.z - .02), gy = (x: number, z: number) => this.groundY(car, M(x), z), A = V(hx + .22, 0, zs + .30), ga = gy(A.x, A.z), E = this.standAt(car, 1), hE = -1.15, ge = gy(E.x, E.z), B = V(hx + .20, 0, zs - .06), gb = gy(B.x, B.z), hip = this.P.rig.standing, stL = this.stance(V(E.x, 0, E.z), hE, 'l'), stR = this.stance(V(E.x, 0, E.z), hE, 'r'), nE = stL, fE = stR;
    const X = (k: number[][]) => new Track(k.map(([t, x, y, z]) => [Math.max(0, t + o), x * m, y, z]).filter((q, i, a) => i === a.length - 1 || a[i + 1][0] > q[0])), Y = (k: number[][]) => new Track(k.map(([t, yaw, p]) => [Math.max(0, t + o), yaw * m, p]).filter((q, i, a) => i === a.length - 1 || a[i + 1][0] > q[0])), T = (k: number[][], sg: number[] = []) => new Track(k.map((q) => [Math.max(0, q[0] + o), ...q.slice(1).map((v, i) => v * (sg[i] ?? 1))]).filter((q, i, a) => i === a.length - 1 || a[i + 1][0] > q[0]));
    const H = (c: Contact): Contact => ({ ...c, t0: c.t0 + o, t1: c.t1 + o }), wE = V(M(E.x), 0, E.z), hW = hE * m;
    this.plan = { end: 6.05 + o, m, gy: (ga + ge) / 2, done: () => this.leave(wE, hW),
      pelvis: X([[0, S.x, S.y, S.z], [1.45, S.x, S.y, S.z], [1.95, S.x + .05, S.y + .012, zs + .01], [2.4, S.x + .17, S.y + .06, zs + .04], [2.75, hx - .10, lerp(S.y, ga + hip, .38), zs + .07], [3.15, hx + .12, ga + hip - .10, zs + .09], [3.5, hx + .21, ga + hip - .035, zs + .08], [3.95, hx + .27, (gb + ge) / 2 + hip - .03, zs - .06], [4.45, E.x + .02, ge + hip - .05, E.z + .07], [5.05, E.x - .05, ge + hip - .06, E.z + .05], [5.6, E.x, ge + hip, E.z]]),
      head: T([[0, 0], [1.3, 0], [1.95, .42], [2.5, .62], [3.1, .48], [3.6, .05], [4.1, -.7], [4.6, hE], [5.5, hE]], [m]),
      spine: T([[0, .11, 0, 0], [.3, .44, -.10, .12], [.42, .44, -.10, .12], [.85, .05, -.08, -.08], [1.25, .06, .12, .12], [1.62, .14, .42, .18], [2.05, .34, .20, .14], [2.5, .66, -.10, .08], [2.95, .46, -.06, .02], [3.4, .10, 0, 0], [4.1, .10, 0, 0], [4.62, .50, -.04, .38], [5.12, .42, 0, .10], [5.55, 0, 0, 0]], [1, m, m]),
      k: T([[0, 1], [2.2, 1], [3.2, 0]]), sit: T([[0, 1], [1.9, 1], [3.0, 0]]), weight: T([[0, 1], [5.6, 1], [6.0, 0]]), door: T([[0, 0], [1.22, 0], [1.62, D * .45], [2.15, D], [4.66, D], [5.0, D * .5], [5.3, 0]]),
      foot: { [N]: { pos: X([[0, n0.x, n0.y, n0.z], [1.5, n0.x, n0.y, n0.z], [1.72, lerp(n0.x, hx, .35), over, zs + .66], [1.92, hx - .03, over + .04, zs + .50], [2.1, hx + .14, over - .08, zs + .38], [2.32, A.x, ga, A.z], [3.62, A.x, ga, A.z], [3.85, hx + .36, Math.max(ga, ge) + .07, (A.z + nE.p.z) / 2], [4.1, nE.p.x, gy(nE.p.x, nE.p.z), nE.p.z]]), rot: Y([[0, 0, -.27], [1.5, 0, -.27], [1.8, .1, .1], [2.1, .25, -.1], [2.32, .30, 0], [3.55, .30, 0], [3.8, -.3, .35], [4.1, nE.yaw, 0]]), k: T([[0, 1], [1.5, 1], [2.1, 0]]) },
        [F]: { pos: X([[0, f0.x, f0.y, f0.z], [1.55, f0.x, f0.y, f0.z], [1.75, f0.x + .05, floor + .04, zs + .72], [1.95, f0.x + .09, floor, zs + .60], [2.72, f0.x + .09, floor, zs + .60], [2.92, lerp(f0.x, hx, .55), over + .03, zs + .46], [3.12, hx - .02, over + .04, zs + .26], [3.3, hx + .12, over - .1, zs + .06], [3.5, B.x, gb, B.z], [4.12, B.x, gb, B.z], [4.32, (B.x + fE.p.x) / 2 + .03, Math.max(gb, ge) + .06, (B.z + fE.p.z) / 2], [4.55, fE.p.x, gy(fE.p.x, fE.p.z), fE.p.z]]), rot: Y([[0, 0, -.27], [1.55, 0, -.27], [1.95, 0, 0], [2.65, .05, 0], [2.9, .1, .4], [3.2, .2, .15], [3.5, .1, 0], [4.05, .1, 0], [4.3, -.6, .35], [4.55, fE.yaw, 0]]), k: T([[0, 1], [2.72, 1], [3.3, 0]]) } } as Record<Side, Foot>,
      hand: { [N]: [...(m > 0 ? [{ a: 'GRIP_L' as AnchorId, t0: -1, t1: .75, link: true, grip: .9 }] : []), { a: 'PULL' as AnchorId, t0: 1.16, t1: 1.56, link: m > 0, reach: .2, grip: .6 }, { a: 'EDGE' as AnchorId, t0: 4.66, t1: 5.14, reach: .5, grip: .12 }].map((c) => H(c as Contact)),
        [F]: (m > 0 ? [{ a: 'GRIP_R', t0: -1, t1: 0, link: true, grip: .9 }, { a: 'START', t0: .3, t1: .4, link: true, grip: .45 }, { a: 'BUCKLE', t0: .8, t1: .95, link: true, grip: .7 }, { a: 'GRIP_R', t0: 1.9, t1: 2.5, link: true, grip: .85 }] as Contact[] : []).map(H) } as Record<Side, Contact[]>,
      look: [[0, 'START'], [.45 + o, 'BUCKLE'], [1 + o, 'PULL'], [2.1 + o, null], [4.2 + o, 'HANDLE'], [5.3 + o, null]] as Plan['look'],
      events: [...(m > 0 ? this.release(car, .35) : []), [Math.max(.01, .2 + o), () => { this.cam?.setSubject(P.subject, 1.9); this.sideView(car, m, 1.7); }], [Math.max(.02, 4.6 + o), () => { this.leaveSide(1.4); if (this.cam && this.cam.mode !== 'first') { this.cam.yaw = P.rig.object.rotation.y; this.cam.around(car.object.position); } }], [2.05 + o, () => P.rig.stop('full', 1.0)], [2.5 + o, () => this.ctx.audio.play('cloth', P.rig.object.position.clone(), .6)], [5.5 + o, () => { car.setLocked(true); }]] };
    this.plan.look = this.plan.look.filter((q, i, a) => i === a.length - 1 || a[i + 1][0] > 0).map((q) => [Math.max(0, q[0]), q[1]]); this.set('exit');
  }
  private leave(E: V3, h: number) {
    const car = this.car!, P = this.P, r = P.rig, w = E.clone().applyQuaternion(yawQ(car.heading)).add(car.object.position), g = this.phys.groundAt(w.x, w.z, w.y + .6, 2); this.free(); this.plan = null; r.object.position.set(w.x, g?.y ?? w.y, w.z); P.puppet = null; P.heading = car.heading + h; r.object.rotation.set(0, P.heading, 0); P.setEnabled(true); this.eyeW = 0; this.car = null; this.belt.hide(); this.ctx.input.mode = 'foot'; this.set('foot');
  }
  private free() { const r = this.P.rig; for (const s of SIDES) { r.setHand(s, null, 0); r.setFoot(s, null, 0); } r.setPelvis(null, 0); r.setSpine(0, 0, 0); r.lookAt(null); }

  // ------------------------------------------------------------------------------------------------ per frame
  /** Called by the player controller after the cars have moved and before the rig is solved. */
  private update(dt: number) {
    const car = this.car; if (!car) return; this.lastDt = dt; car.object.updateMatrixWorld(true); this.regrip(car, dt); const P = this.P;
    if (this.state === 'abort') { this.abortT += dt; const a = 1 - smooth(0, .4, this.abortT), p = this.plan!; car.door(p.m > 0 ? 'DOOR_FL' : 'DOOR_FR', car.doorOpen(p.m > 0 ? 'DOOR_FL' : 'DOOR_FR') * (1 - Math.min(1, dt * 6)) - dt * .05); this.pose(p, this.t, dt, a); if (this.abortT > .9) { car.door(p.m > 0 ? 'DOOR_FL' : 'DOOR_FR', 0); this.free(); P.puppet = null; this.plan = null; this.car = null; P.setEnabled(true); this.ctx.input.mode = 'foot'; this.set('foot'); } return; }
    if (this.state === 'drive') { this.drive(car, dt); this.seat(dt); this.belt.update(P.rig, (n) => car.node('BODY').localToWorld(this.local(car, n)), null, dt); this.measure(car); return; }
    const p = this.plan; if (!p) return; this.t += dt * this.rate; const t = Math.min(this.t, p.end); while (this.next < p.events.length) { const e = p.events.filter((q) => !(q as unknown as { d?: boolean }).d && q[0] <= t).sort((a, b) => a[0] - b[0])[0]; if (!e) break; (e as unknown as { d?: boolean }).d = true; this.next++; e[1](); }
    if (p.door) { const n = p.m > 0 ? 'DOOR_FL' : 'DOOR_FR'; const o = p.door.at(t); car.door(n, o < .002 ? 0 : o); car.object.updateMatrixWorld(true); }
    // leaving before the door is open: step back instead of fighting the player
    if (this.state === 'enter' && t > .35 && t < 1.1 && Math.hypot(this.ctx.input.move.x, this.ctx.input.move.y) > .6) { this.interrupt(); return; }
    this.pose(p, t, dt, p.weight.at(t)); this.eyeW = this.state === 'enter' ? smooth(0, .6, t) : this.state === 'exit' ? 1 - smooth(p.end - .6, p.end, t) : 1; this.belt.update(P.rig, (n) => car.node('BODY').localToWorld(this.local(car, n)), this.belt.held ? P.rig.grip('r', V()) : null, dt); this.measure(car); if (this.t >= p.end) p.done();
  }
  /** Frame between gravity (outside) and the tilted car (inside). */
  private frame(car: Vehicle, k: number, out: THREE.Quaternion) { return out.copy(yawQ(car.heading, this.q2)).slerp(car.object.quaternion, k); }
  private pose(p: Plan, t: number, dt: number, w: number) {
    const car = this.car!, r = this.P.rig, C = car.object.position, k = p.k.at(t), q = this.frame(car, k, this.q1), sit = p.sit.at(t), h = p.head.at(t); const pel = this.tP; pel.pos.set(p.pelvis.at(t, 0), p.pelvis.at(t, 1), p.pelvis.at(t, 2)).applyQuaternion(q).add(C);
    const base = new THREE.Quaternion().slerp(this.seated, sit); pel.quat.copy(q).multiply(yawQ(h, this.q2)).multiply(base);
    this.sink(p, t, q, pel); this.root(car, q, pel.pos, h, k, p.gy, dt); r.setPelvis(pel, w); r.setSpine(p.spine.at(t, 0) + this.fix[0], p.spine.at(t, 1) + this.fix[1], p.spine.at(t, 2));
    for (const s of SIDES) { const f = p.foot[s], T = this.tF[s], fq = this.frame(car, f.k.at(t), new THREE.Quaternion()); T.pos.set(f.pos.at(t, 0), f.pos.at(t, 1), f.pos.at(t, 2)).applyQuaternion(fq).add(C); T.quat.copy(fq).multiply(yawQ(f.rot.at(t, 0), this.q2)).multiply(this.q2.setFromAxisAngle(V(1, 0, 0), f.rot.at(t, 1))); r.setFoot(s, T, this.state === 'enter' ? 1 : w); this.hand(car, p, s, t, w); }
    let L: Plan['look'][number][1] = null; for (const [t0, a] of p.look) if (t >= t0) L = a; if (!L) r.lookAt(null); else if (L === 'AHEAD') r.lookAt(this.look.set(0, 1, 12).applyQuaternion(car.object.quaternion).add(C), .6); else { this.anchor(car, L, 'r', p.m, this.v1, this.q2); this.look.copy(this.v1); r.lookAt(this.look, .8); }
  }
  /** Bends the knees when a foot on the ground would be out of reach of the leg. */
  private sink(p: Plan, t: number, q: THREE.Quaternion, pel: { pos: V3; quat: THREE.Quaternion }) {
    const r = this.P.rig, up = V(0, 1, 0).applyQuaternion(q), hip = V(), ank = V(), fq = new THREE.Quaternion(); let drop = 0;
    for (const s of SIDES) { const f = p.foot[s]; fq.copy(this.frame(this.car!, f.k.at(t), fq)); ank.set(f.pos.at(t, 0), f.pos.at(t, 1) + r.ankleHeight, f.pos.at(t, 2)).applyQuaternion(fq).add(this.car!.object.position); hip.set(s === 'l' ? r.hipX : -r.hipX, 0, 0).applyQuaternion(pel.quat).add(pel.pos); const d = hip.sub(ank), v = d.dot(up), h2 = Math.max(0, d.lengthSq() - v * v), R = r.legLength * .992; drop = Math.max(drop, v - Math.sqrt(Math.max(.04, R * R - h2))); }
    if (drop > 0) pel.pos.addScaledVector(up, -Math.min(drop, .14));
  }
  /** Reference object of the rig and of the camera: on the ground below the hips. */
  private root(car: Vehicle, q: THREE.Quaternion, pel: V3, h: number, k: number, gy: number, dt: number) {
    const r = this.P.rig, o = r.object, H = car.heading + h; r.locomotion({ velocity: V(), heading: H, grounded: true, crouch: 0 }, dt); const up = V(0, 1, 0).applyQuaternion(q), base = car.object.position, y = (1 - k) * gy; o.position.copy(pel).addScaledVector(up, -pel.clone().sub(base).dot(up) + y); o.quaternion.copy(q).multiply(yawQ(h, new THREE.Quaternion())); this.P.position.copy(o.position); this.P.heading = H; this.P.velocity.set(0, 0, 0);
  }
  private hand(car: Vehicle, p: Plan, s: Side, t: number, w: number) {
    const L = p.hand[s] ?? [], r = this.P.rig, T = this.tH[s]; let i = -1; for (let j = 0; j < L.length; j++) if (t >= L[j].t0 - (L[j].link && j ? L[j].t0 - L[j - 1].t1 : L[j].reach ?? .4)) i = j; if (i < 0) { r.setHand(s, null, 0); return; }
    const c = L[i], prev = c.link && i ? L[i - 1] : null; this.anchor(car, c.a, s, p.m, T.pos, T.quat); let ww = 1, g = c.grip ?? .8;
    if (t < c.t0) { const t0 = prev ? prev.t1 : c.t0 - (c.reach ?? .4), u = jerk(t0, c.t0, t); if (prev) { const a = V(), b = new THREE.Quaternion(); this.anchor(car, prev.a, s, p.m, a, b); const d = a.distanceTo(T.pos); T.pos.lerpVectors(a, T.pos, u); T.quat.slerpQuaternions(b, T.quat, u); const bow = Math.sin(Math.PI * u) * d * .16; T.pos.add(V(0, bow * .6, 0)).add(V(0, 0, bow).applyQuaternion(car.object.quaternion)); g = lerp(.25, g, smooth(c.t0 - .1, c.t0 + .05, t)); if (this.belt.held) g = .75; } else { ww = clamp01((t - t0) / (c.t0 - t0)); g *= smooth(c.t0 - .12, c.t0 + .06, t); g = Math.max(.12, g); } }
    else if (t > c.t1) { const n = L[i + 1]; if (n?.link) { /* handled by the next contact */ } ww = 1 - clamp01((t - c.t1) / .38); g *= 1 - smooth(c.t1 - .02, c.t1 + .12, t) * .8; if (ww <= 0) { r.setHand(s, null, 0); return; } }
    r.setHand(s, T, ww * (this.state === 'abort' ? w : 1), g);
  }

  /** Seated driving: hands on the turning rim, right foot between the pedals, body leaning against the acceleration. */
  private drive(car: Vehicle, dt: number) {
    const r = this.P.rig, B = car.node('BODY'), q = B.getWorldQuaternion(this.q1), S = this.sitAt(car), pel = this.tP, phy = car.phys; B.localToWorld(pel.pos.copy(S)); pel.quat.copy(q).multiply(this.seated); this.root(car, q, pel.pos, 0, 1, 0, dt); r.setPelvis(pel, 1);
    const f = (x: number, tau: number, i: number) => (this.lean[i] += (x - this.lean[i]) * Math.min(1, dt / tau)); r.setSpine(f(.11 + THREE.MathUtils.clamp(-phy.ax * .010, -.08, .09), .18, 0) + this.fix[0], f(THREE.MathUtils.clamp(phy.ay * .012, -.10, .10), .18, 1) + this.fix[1], 0);
    const c = car.controls, want = c.brake > .03 ? 1 : 0; this.pedal += (want - this.pedal) * Math.min(1, dt * 11); const fl = this.local(car, 'A_FOOT_L'), fr = this.local(car, 'A_FOOT_R'), push = lerp(c.throttle, c.brake, this.pedal), hop = Math.sin(Math.PI * clamp01(this.pedal)) * .03; this.pushV += (push - this.pushV) * Math.min(1, dt * 14);
    for (const s of SIDES) { const T = this.tF[s]; if (s === 'l') T.pos.copy(fl); else T.pos.set(lerp(fr.x, fr.x + .085, this.pedal), fr.y + hop + this.pedal * .025 - this.pushV * .012, fr.z + this.pushV * .022 - this.pedal * .01); B.localToWorld(T.pos); T.quat.copy(q).multiply(this.q2.setFromAxisAngle(V(1, 0, 0), s === 'l' ? -.27 : -.30 + this.pushV * .14)); r.setFoot(s, T, 1); const H = this.tH[s], R = this.rim[s]; this.rimPose(car, s, H.pos, H.quat); r.setHand(s, H, 1, R.t < 1 ? .3 + .6 * Math.abs(1 - 2 * R.t) : .9); }
    const st = THREE.MathUtils.clamp(phy.steerAngle * 1.1, -.6, .6); r.lookAt(this.look.set(Math.sin(st) * 14, 1, Math.cos(st) * 14).applyQuaternion(q).add(car.object.position), .75);
  }
  private pushV = 0;
  /** Extra lean (pitch, roll) that brings a shoulder close enough when a contact lies just outside the reach of the arm. */
  private fix = [0, 0];
  private assist(car: Vehicle, dt: number) {
    const r = this.P.rig, p = this.plan, e = V(), h = V(), q = new THREE.Quaternion(), a = V(), b = V(), c = V(); let worst = 0;
    for (const s of SIDES) { let id: AnchorId | null = null; if (this.state === 'drive') id = s === 'l' ? 'GRIP_L' : 'GRIP_R'; else if (p && this.state !== 'abort') for (const k of p.hand[s] ?? []) if (this.t >= k.t0 - .6 && this.t <= k.t1) { id = k.a; break; } if (!id) continue;
      this.anchor(car, id, s, p?.m ?? 1, h, q); r.joint(`upperarm_${s}`, a); r.joint(`lowerarm_${s}`, b); r.joint(`hand_${s}`, c); const len = a.distanceTo(b) + b.distanceTo(c), off = c.distanceTo(r.grip(s, V())); h.addScaledVector(V(0, 0, 1).applyQuaternion(q), -off); const d = h.sub(a), x = d.length() - len * .985; if (x > worst) { worst = x; e.copy(d).multiplyScalar(x / d.length()); } }
    const K = 1 - Math.exp(-dt * (worst > 0 ? (this.state === 'drive' ? 30 : 26) : 2.2)); if (worst > 0) { const H = car.heading + (p ? p.head.at(this.t) : 0), f = e.x * Math.sin(H) + e.z * Math.cos(H), l = e.x * Math.cos(H) - e.z * Math.sin(H); this.fix[0] = THREE.MathUtils.clamp(this.fix[0] + (f - e.y * .8) / .45 * K, -.1, .55); this.fix[1] = THREE.MathUtils.clamp(this.fix[1] + l / .45 * K, -.4, .4); } else { this.fix[0] -= this.fix[0] * K * .3; this.fix[1] -= this.fix[1] * K * .3; }
    if (this.state !== 'drive' && worst <= 0) { this.fix[0] *= Math.exp(-dt * 2.5); this.fix[1] *= Math.exp(-dt * 2.5); }
  }
  private lastDt = 1 / 60;
  private seat(dt: number) { this.eyeW = 1; void dt; }
  /** Distance of palms, hips and soles from their targets, measured on the solved skeleton of the previous frame at most one frame old. */
  private measure(car: Vehicle) { void car; this.pending = true; }
  private pending = false;
  /** Runs after the rig has been solved in this frame. */
  after() {
    const car = this.car, r = this.P.rig; if (!car || !this.pending) { if (!car) this.probe = null; return; } this.pending = false; this.assist(car, this.lastDt); const s = V(), hand: EntryProbe['hand'] = {}; car.node('BODY').localToWorld(s.copy(this.sitAt(car))); const pel = r.joint('pelvis', V());
    const p = this.plan; for (const k of SIDES) { let a: AnchorId | null = null; if (this.state === 'drive') a = this.rim[k].t >= 1 ? (k === 'l' ? 'GRIP_L' : 'GRIP_R') : null; else if (p) for (const c of p.hand[k] ?? []) if (this.t >= c.t0 && this.t <= c.t1) a = c.a; if (a) { const w = V(); this.anchor(car, a, k, p?.m ?? 1, w, new THREE.Quaternion()); hand[k] = { anchor: a, err: r.grip(k, V()).distanceTo(w) }; } }
    this.probe = { state: this.state, t: this.t, hand, pelvis: pel, seat: pel.distanceTo(s), foot: { l: r.solePoint('l', V()).distanceTo(this.tF.l.pos), r: r.solePoint('r', V()).distanceTo(this.tF.r.pos) } };
  }
  dispose() { this.belt.dispose(); }
}
