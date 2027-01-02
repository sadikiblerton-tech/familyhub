// Character rig: speed-driven gait with world-locked footprints, leg/arm IK, action layers, gaze, blinking and breathing.
// All work happens on flat arrays in the local space of `object` (origin on the ground, +Z forward); bones are written once per update.
import * as THREE from 'three';
import type { ICharacterRig, IPhysics } from '../core/types';
import { AnimSet, CH, Clip, normalise } from './anims';
import { clamp, damp, fract, qaim, qaxis, qcols, qfromto, qinvmul, qmul, qnlerp, qrot, sstep, wrap, type Arr } from './mathx';

type Side = 'l' | 'r'; const SIDES: Side[] = ['l', 'r'];
type Target = { pos: THREE.Vector3; quat?: THREE.Quaternion; pole?: THREE.Vector3 };
interface Action { clip: Clip; t: number; w: number; fade: number; speed: number; loop: boolean; out: boolean; done: () => void; finished: boolean }
/** Clip that continues after a one-shot action ends in a new posture. */
/** Relaxed face: the neutral scan of the base mesh looks slightly surprised. */
const REST_FACE: Record<string, number> = { squint: 0.22, smile: 0.08 };
const NEXT: Record<string, string> = { sit_down: 'sit_idle', lie_down: 'lie_idle', phone_out: 'phone_use' };
/** One-shot actions whose last frame is held until stop() or the next action. */
const HOLD = new Set(['get_up', 'pickup']);

/** One footprint: point on the ground under the ankle, world space. */
class Foot {
  /** Where the print lay beside the recorded foot when it left the ground. */ ex = 0; ez = 0;
  x = 0; y = 0; z = 0; yaw = 0; nx = 0; ny = 1; nz = 0;
  swing = false; p0 = 0; w = 0; wy = 0; timer = 0; dur = 0; pitch = 0; lift = 0; toe = 0; y0 = 0; clear = 0;
  /** Landing point, refreshed during the swing. */
  tx = 0; ty = 0; tz = 0; tyaw = 0; tnx = 0; tny = 1; tnz = 0; contact = true;
}

export interface RigOptions { physics?: IPhysics | null; /** FK only: no ground queries, no footprints. */ cheap?: boolean; seed?: number; /** Walks and stands with the recordings of a woman. */ female?: boolean }

export class CharacterRig implements ICharacterRig {
  readonly object: THREE.Object3D; height: number; /** Measures of this body in metres: thigh plus calf, ankle above the sole, hip joint beside the middle, hips above the ground when standing. */ legLength = 0; ankleHeight = 0; hipX = 0; standing = 0;
  /** Cheap mode for distant people. */
  cheap = false;
  /** Gait state for sounds and tests. */
  readonly feet: Record<Side, Foot> = { l: new Foot(), r: new Foot() };
  phase = 0; stride = 1.4; duty = 0.62; speed = 0; running = 0; moving = false; grounded = true;
  /** Called when a foot takes the weight: world point, side and speed. */
  onStep: ((x: number, y: number, z: number, side: Side, speed: number) => void) | null = null;
  /** Extra breathing rate after running, 0..1. */
  exertion = 0;
  private bones: THREE.Bone[] = []; private byName = new Map<string, THREE.Bone>();
  private nb: number; private L: Float64Array; private Q: Float64Array; private G: Float64Array; private X: Float64Array; private C = new Float64Array(CH); private T: Float64Array; private TC = new Float64Array(CH);
  private id: (n: string) => number; private par: Int16Array;
  private l1: number; private l2: number; private a1: number; private a2: number; private ank: number; private ballZ: number; private ballY: number; private heel: number; private k: number; private pel: [number, number, number];
  private teeth?: THREE.Object3D;
  private morphs: { m: THREE.Mesh; i: Record<string, number> }[] = [];
  private vx = 0; private vz = 0; private ax = 0; private az = 0; private heading = 0; private yawRate = 0; private gw = 0; private rw = 0; private air = 0; private crouch = 0; private slope = 0;
  private full: Action[] = []; private upper: Action[] = [];
  private hand: Record<Side, { t: Target | null; w: number; want: number; grip: number; last: Target }> = { l: { t: null, w: 0, want: 0, grip: 0, last: { pos: new THREE.Vector3() } }, r: { t: null, w: 0, want: 0, grip: 0, last: { pos: new THREE.Vector3() } } };
  private footT: Record<Side, { t: Target | null; w: number }> = { l: { t: null, w: 0 }, r: { t: null, w: 0 } };
  private pelvisT: { pos: THREE.Vector3; quat: THREE.Quaternion } | null = null; private pelvisW = 0;
  private spine = [0, 0, 0]; private look: THREE.Vector3 | null = null; private lookW = 0; private lookWant = 0; private lookP = new THREE.Vector3(); private gaze = { ey: 0, ep: 0, hy: 0, hp: 0, ty: 0 };
  private ik = true; private phys: IPhysics | null; private rnd: () => number; private time = 0; private blinkT = 2; private blinkP = -1; private sacT = 0; private sac = [0, 0];
  private px = NaN; private pz = NaN; private py = NaN; private dip = 0; private dipV = 0; private drop = 0; private lean = [0, 0]; private idleAlt: { clip: Clip; t: number; w: number } | null = null; private idleT: number; private idleClock: number;
  private expr: Record<string, number> = {};
  private handRest: Record<Side, { q: Float64Array; grip: number[] }>;
  private t3 = new Float64Array(64); private invRoot = new THREE.Matrix4(); private rootQ = new THREE.Quaternion(); private tmpV = new THREE.Vector3(); private tmpQ = new THREE.Quaternion();

  constructor(object: THREE.Object3D, readonly anims: AnimSet, opt: RigOptions = {}) {
    this.object = object; this.female = !!opt.female; this.phys = opt.physics ?? null; this.cheap = !!opt.cheap; let s = ((opt.seed ?? 1) * 2654435761) >>> 0; this.rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const A = anims; this.nb = A.nb; this.par = A.parent; const n = A.nb; this.id = (x) => { const i = A.id.get(x); if (i === undefined) throw new Error(`Knochen fehlt: ${x}`); return i; };
    this.L = new Float64Array(n * 3); this.Q = new Float64Array(n * 4); this.G = new Float64Array(n * 4); this.X = new Float64Array(n * 3); this.T = new Float64Array(n * 4);
    object.traverse((o) => { if (o.name === 'teeth') this.teeth = o; if ((o as THREE.Bone).isBone) this.byName.set(o.name, o as THREE.Bone); const m = o as THREE.Mesh; if (m.isMesh && m.morphTargetDictionary) this.morphs.push({ m, i: m.morphTargetDictionary }); });
    A.meta.bones.forEach((nm, i) => { const b = this.byName.get(nm); if (!b) throw new Error(`Knochen fehlt: ${nm}`); this.bones[i] = b; this.L[i * 3] = b.position.x; this.L[i * 3 + 1] = b.position.y; this.L[i * 3 + 2] = b.position.z; });
    this.bones.forEach((b, i) => { const p = b.parent ? this.bones.indexOf(b.parent as THREE.Bone) : -1; this.par[i] = p; });
    const len = (b: string) => { const o = this.id(b) * 3; return Math.hypot(this.L[o], this.L[o + 1], this.L[o + 2]); };
    for (let i = 0; i < n; i++) this.Q[i * 4 + 3] = 1; this.fk(0, n);
    const X = this.X, at = (b: string) => this.id(b) * 3, r = A.meta.rest; this.l1 = len('calf_l'); this.l2 = len('foot_l'); this.a1 = len('lowerarm_l'); this.a2 = len('hand_l');
    this.ank = X[at('foot_l') + 1]; this.ballY = this.L[at('ball_l') + 1]; this.ballZ = this.L[at('ball_l') + 2]; this.k = X[at('thigh_l') + 1] / r.leg; this.heel = r.heel * this.k; this.pel = [X[at('pelvis')], X[at('pelvis') + 1], X[at('pelvis') + 2]];
    this.height = X[at('head') + 1] * 1.095; this.legLength = this.l1 + this.l2; this.ankleHeight = this.ank; this.hipX = Math.abs(X[at('thigh_l')]); this.standing = this.pel[1] - 0.01;
    // Hand frame: canonical +Z along the fingers, +Y out of the back of the hand.
    const hr = (s: Side) => {
      const h = at(`hand_${s}`), m = at(`middle_01_${s}`), ix = at(`index_01_${s}`), pk = at(`pinky_01_${s}`), f = new THREE.Vector3(X[m] - X[h], X[m + 1] - X[h + 1], X[m + 2] - X[h + 2]), len = f.length(); f.normalize();
      const ac = new THREE.Vector3(X[ix] - X[pk], X[ix + 1] - X[pk + 1], X[ix + 2] - X[pk + 2]), up = new THREE.Vector3().crossVectors(ac, f).multiplyScalar(s === 'l' ? 1 : -1).normalize(), x = new THREE.Vector3().crossVectors(up, f).normalize(), q = new Float64Array(4);
      qcols(q, 0, x.x, x.y, x.z, up.x, up.y, up.z, f.x, f.y, f.z); return { q, grip: [0, -0.026 * this.k, len * 0.88] };
    };
    this.handRest = { l: hr('l'), r: hr('r') }; this.idleT = 3 + this.rnd() * 4; this.idleClock = this.rnd() * 8; this.heading = object.rotation.y; this.time = this.rnd() * 20;
  }

  bone(name: string): THREE.Bone { const b = this.byName.get(name); if (!b) throw new Error(`Knochen fehlt: ${name}`); return b; }

  // ------------------------------------------------------------------------------------------------ control
  locomotion(p: { velocity: THREE.Vector3; heading: number; grounded: boolean; crouch: number; swim?: boolean; slope?: number }, dt: number) {
    const o = Math.max(dt, 1e-4), nx = p.velocity.x, nz = p.velocity.z; this.ax = damp(this.ax, (nx - this.vx) / o, 0.12, dt); this.az = damp(this.az, (nz - this.vz) / o, 0.12, dt); this.vx = nx; this.vz = nz;
    this.yawRate = damp(this.yawRate, wrap(p.heading - this.heading) / o, 0.08, dt); this.heading = p.heading; this.object.rotation.y = p.heading;
    if (p.grounded && !this.grounded) { this.dipV -= Math.min(1.6, Math.abs(Math.min(0, this.lastVy)) * 0.28); this.resetFeet(true); }
    this.lastVy = p.velocity.y; this.grounded = p.grounded; this.crouch = damp(this.crouch, p.crouch, 0.12, dt); this.slope = damp(this.slope, p.slope ?? 0, 0.10, dt);
  }
  private female = false; private own = new Map<string, string>();
  /** The clip of the same name recorded for women, where there is one. */
  private cl(n: string): Clip { if (!this.female) return this.anims.get(n); let k = this.own.get(n); if (!k) this.own.set(n, k = this.anims.clips.has('f_' + n) ? 'f_' + n : n); return this.anims.get(k); }
  private lastVy = 0;
  play(name: string, opts: { layer?: 'full' | 'upper'; fade?: number; speed?: number; loop?: boolean } = {}): Promise<void> {
    const clip = this.anims.get(name), list = (opts.layer ?? (clip.info.upper ? 'upper' : 'full')) === 'upper' ? this.upper : this.full;
    for (const a of list) this.end(a);
    return new Promise((res) => list.push({ clip, t: 0, w: 0, fade: opts.fade ?? (clip.info.loop ? 0.45 : 0.25), speed: opts.speed ?? 1, loop: opts.loop ?? clip.info.loop, out: false, finished: false, done: res }));
  }
  private end(a: Action) { if (!a.finished) { a.finished = true; a.done(); } }
  stop(layer?: 'full' | 'upper', fade = 0.4) { for (const l of layer ? [layer === 'full' ? this.full : this.upper] : [this.full, this.upper]) for (const a of l) { a.out = true; a.fade = fade; this.end(a); } }
  /** Name of the action that currently dominates a layer. */
  playing(layer: 'full' | 'upper' = 'full'): string | null { const l = layer === 'full' ? this.full : this.upper, a = l[l.length - 1]; return a && !a.out ? a.clip.name : null; }
  setHand(side: Side, t: Target | null, weight: number, grip = 0) {
    const h = this.hand[side]; h.t = t; h.want = t ? clamp(weight, 0, 1) : 0; h.grip = grip;
    if (t) { h.last.pos.copy(t.pos); h.last.quat = t.quat ? (h.last.quat ?? new THREE.Quaternion()).copy(t.quat) : undefined; h.last.pole = t.pole ? (h.last.pole ?? new THREE.Vector3()).copy(t.pole) : undefined; h.w = h.want; }
  }
  setFoot(side: Side, t: Target | null, weight: number) { const f = this.footT[side]; f.t = t; f.w = t ? clamp(weight, 0, 1) : 0; }
  setPelvis(t: { pos: THREE.Vector3; quat: THREE.Quaternion } | null, weight: number) { this.pelvisT = t; this.pelvisW = t ? clamp(weight, 0, 1) : 0; }
  setSpine(pitch: number, roll: number, yaw: number) { this.spine[0] = pitch; this.spine[1] = roll; this.spine[2] = yaw; }
  lookAt(p: THREE.Vector3 | null, weight = 1) { this.look = p; this.lookWant = p ? weight : 0; }
  footIk(on: boolean) { if (on && !this.ik) this.resetFeet(true); this.ik = on; }
  setPhysics(p: IPhysics | null) { this.phys = p; }
  /** Facial expression weights: smile, browUp, browDown, mouthOpen, squint, blink. */
  face(name: string, v: number) { this.expr[name] = v; }
  /** Snaps both footprints under the body (spawn, teleport, leaving a seat). */
  resetFeet(keep = false) {
    const o = this.object.position, s = Math.sin(this.heading), c = Math.cos(this.heading);
    for (const sd of SIDES) {
      const f = this.feet[sd], m = sd === 'l' ? 1 : -1, x = m * 0.095 * this.k, z = 0.01;
      if (!keep || this.cheap || Math.hypot(f.x - o.x, f.z - o.z) > 0.6) { f.x = o.x + c * x + s * z; f.z = o.z - s * x + c * z; f.yaw = this.heading + m * 0.12; f.pitch = f.lift = f.toe = 0; }
      f.swing = false; this.ground(f.x, f.z, f.yaw, o.y); f.y = this.gy; f.nx = this.gn[0]; f.ny = this.gn[1]; f.nz = this.gn[2];
    }
  }
  private gy = 0; private gn = [0, 1, 0];
  /** Height and normal carrying a foot at a print: the higher one of heel and ball, so that it never sinks into a step. */
  private ground(x: number, z: number, yaw: number, y: number): number {
    this.gy = y; this.gn[0] = this.gn[2] = 0; this.gn[1] = 1; if (!this.phys || !this.ik) return y;
    const s = Math.sin(yaw), c = Math.cos(yaw), b = this.ballZ, h = this.heel * 0.6, a = this.phys.groundAt(x + s * b, z + c * b, y + 0.55, 1.25), d = this.phys.groundAt(x + s * h, z + c * h, y + 0.55, 1.25);
    if (!a && !d) return y; const A = a ?? d!, D = d ?? a!, diff = A.y - D.y;
    if (Math.abs(diff) < 0.5 * (b - h) && A.normal.y > 0.8) { const t = -h / (b - h); this.gy = D.y + diff * t; this.gn[0] = (A.normal.x + D.normal.x) / 2; this.gn[1] = (A.normal.y + D.normal.y) / 2; this.gn[2] = (A.normal.z + D.normal.z) / 2; if (Math.abs(diff) > 0.03 && A.normal.y > 0.995) { this.gy = Math.max(A.y, D.y); this.gn[0] = this.gn[2] = 0; this.gn[1] = 1; } }
    else this.gy = Math.max(A.y, D.y);
    return diff;
  }

  // ------------------------------------------------------------------------------------------------ pose assembly
  private W: [string, number][] = [];
  /** Gait clips and weights for the current local velocity. */
  private gaits(v: number, fx: number, fz: number) {
    const W = this.W; W.length = 0; const c = Math.max(0, fz) ** 2, b = Math.max(0, -fz) ** 2, sl = Math.max(0, fx) ** 2, sr = Math.max(0, -fx) ** 2, sp = (n: string) => this.cl(n).info.speed * Math.sqrt(this.k);
    const ladder = (names: string[], w: number) => { if (w < 0.004) return; let i = 0; while (i < names.length - 2 && v > sp(names[i + 1])) i++; const a = sp(names[i]), q = sp(names[i + 1]), t = clamp((v - a) / (q - a), 0, 1); if (t < 1) W.push([names[i], w * (1 - t)]); if (t > 0) W.push([names[i + 1], w * t]); };
    const st = clamp(Math.abs(this.slope) / 0.45, 0, 1) * (1 - this.rw), up = this.slope > 0 ? 'stairs_up' : 'stairs_down';
    ladder(['walk_slow', 'walk', 'walk_fast'], c * (1 - this.rw) * (1 - st)); if (st > 0.004 && c > 0) W.push([up, c * (1 - this.rw) * st]); ladder(['jog', 'run', 'sprint'], c * this.rw); if (b > 0.004) W.push(['walk_back', b]); if (sl > 0.004) W.push(['strafe_l', sl]); if (sr > 0.004) W.push(['strafe_r', sr]);
    let s = 0, d = 0, ref = 0, t = 0; for (const [n, w] of W) { const i = this.cl(n).info; s += w * i.stride; d += w * i.duty; ref += w * i.speed; t += w; } t = t || 1;
    s = s / t * this.k; ref = ref / t * Math.sqrt(this.k); this.duty = d / t;
    // Outside the clip range the stride follows speed with a power law like human walking.
    this.stride = s * clamp(v / ref, 0.05, 1.35) ** (v < ref ? 0.55 : 0.5); if (W.length === 1 || v < ref) this.stride = Math.max(0.30, this.stride); this.sclip = s;
  }
  private sclip = 1.4; private hovers = new Map<Clip, number>();
  /** How far the standing foot of a recorded gait floats above the ground on this body (legs of other proportions), in units of the clip: the hips come down by it. */
  private hover(c: Clip): number {
    let h = this.hovers.get(c); if (h !== undefined) return h; h = 0; const { X, L, G, nb } = this, Q = this.T, C = this.TC, at = this.id('pelvis') * 3, ft = [this.id('foot_l') * 3 + 1, this.id('foot_r') * 3 + 1], keep = [L[at], L[at + 1], L[at + 2]], q0 = this.Q;
    for (const s of [0, 1]) for (const u of [0.35, 0.5]) { Q.fill(0); C.fill(0); c.add(c.info.duty * u + s / 2, 1, Q, C); normalise(Q, nb); this.Q = Q; L[at] = this.pel[0] - X[0]; L[at + 1] = this.pel[1] + C[1] * this.k - X[1]; L[at + 2] = this.pel[2] - X[2]; this.fk(0, nb); h += (X[ft[s]] - this.ank) / 4; }
    this.Q = q0; L[at] = keep[0]; L[at + 1] = keep[1]; L[at + 2] = keep[2]; void G; h = clamp(h / this.k, -0.06, 0.06); this.hovers.set(c, h); return h;
  }

  update(dt: number) {
    dt = Math.min(dt, 0.1); this.time += dt; const o = this.object.position, nb = this.nb, Q = this.Q, C = this.C;
    if (!(Math.hypot(o.x - this.px, o.z - this.pz) < 1.2 && Math.abs(o.y - this.py) < 1.5)) this.resetFeet(); this.px = o.x; this.pz = o.z; this.py = o.y;
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading), v = Math.hypot(this.vx, this.vz); this.speed = v;
    const lx = ch * this.vx - sh * this.vz, lz = sh * this.vx + ch * this.vz, fx = v > 0.05 ? lx / v : 0, fz = v > 0.05 ? lz / v : 1;
    const fullW = this.full.reduce((a, b) => Math.max(a, b.w), 0);
    // walk <-> run with hysteresis, blended over a quarter of a second
    const wantRun = this.rw > 0.5 ? v > 1.95 : v > 2.25; this.rw = clamp(this.rw + (wantRun ? dt : -dt) / 0.28, 0, 1); this.running = this.rw * this.rw * (3 - 2 * this.rw);
    const was = this.moving; this.moving = this.grounded && (was ? v > 0.10 : v > 0.16) && fullW < 0.6;
    this.gaits(v, fx, fz); const d = this.duty;
    if (this.moving && !was) { const L = this.feet.l, R = this.feet.r, prog = (f: Foot) => (f.x - o.x) * this.vx + (f.z - o.z) * this.vz; const left = L.swing ? true : R.swing ? false : Math.abs(fx) > 0.6 ? fx > 0 : prog(L) <= prog(R) + 1e-3; this.phase = left ? d : fract(d + 0.5); }
    this.gw = clamp(this.gw + (this.moving ? dt / 0.24 : -dt / 0.38), 0, 1); const gw = this.gw * this.gw * (3 - 2 * this.gw);
    if (this.moving) { let rate = v / this.stride; if (!this.cheap) for (const s of SIDES) { const f = this.feet[s]; if (!f.swing) { const b = -((f.x - o.x) * this.vx + (f.z - o.z) * this.vz) / v - this.stride * d * 0.70; rate *= 1 + 0.9 * clamp(b / 0.18, 0, 1); } } this.phase = fract(this.phase + rate * dt); }
    // ---- base pose
    Q.fill(0); C.fill(0); this.idleClock += dt; const idle = this.cl('idle');
    if (gw < 1) { idle.add(this.idleClock, 1 - gw, Q, C); this.variation(dt, gw); }
    if (gw > 0) { let t = 0; for (const [, w] of this.W) t += w; for (const [n, w] of this.W) { const c = this.cl(n); c.add(this.phase, w / t * gw, Q, C); C[1] -= this.hover(c) * w / t * gw; } }
    normalise(Q, nb);
    // ---- airborne and full body actions
    this.air = clamp(this.air + (this.grounded ? -dt / 0.16 : dt / 0.18), 0, 1); let ground = 1 - this.air; if (this.air > 0) this.layer(this.anims.get('air'), this.time, this.air, 0);
    for (const a of this.full) ground *= 1 - this.step(a, dt) * 1; for (const a of this.full) this.layer(a.clip, a.t, this.ease(a.w), 0); this.prune(this.full);
    for (const a of this.upper) this.step(a, dt); for (const a of this.upper) this.layer(a.clip, a.t, this.ease(a.w), 1); this.prune(this.upper);
    // ---- feet
    if (!this.cheap && this.ik) this.footprints(dt, v, d, fx, fz, ground); else if (this.moving && this.onStep) for (const s of SIDES) { const p = fract(this.phase - (s === 'l' ? 0 : 0.5)), f = this.feet[s]; if (p < f.p0) this.onStep(o.x, o.y, o.z, s, v); f.p0 = p; }
    this.body(dt, v, gw, fx, fz, ground); this.write(dt);
  }
  private ease(w: number) { return w * w * (3 - 2 * w); }
  private step(a: Action, dt: number): number {
    a.w = clamp(a.w + (a.out ? -dt : dt) / Math.max(0.02, a.fade), 0, 1); a.t += dt * a.speed; const last = a.clip.dur;
    if (!a.loop && a.t >= last && !a.out) {
      a.t = last; const list = this.full.includes(a) ? this.full : this.upper;
      if (!a.finished) { this.end(a); const nx = NEXT[a.clip.name]; if (list[list.length - 1] === a) { if (nx) void this.play(nx, { layer: list === this.full ? 'full' : 'upper', fade: 0.4 }); else if (!HOLD.has(a.clip.name)) { a.out = true; a.fade = 0.38; } } }
    }
    return this.ease(a.w);
  }
  private prune(l: Action[]) {
    for (let i = l.length - 1; i >= 0; i--) if (l[i].out && l[i].w <= 0) l.splice(i, 1);
    // everything below a fully faded-in action is invisible
    for (let i = l.length - 1; i > 0; i--) if (l[i].w >= 1 && !l[i].out) { l.splice(0, i); break; }
  }
  /** Blends a clip over the current pose; layer 1 keeps legs, pelvis and the arm the clip does not use. */
  private layer(c: Clip, t: number, w: number, upper: number) {
    if (w <= 0) return; const T = this.T, TC = this.TC, Q = this.Q, nb = this.nb; T.fill(0); TC.fill(0); c.add(t, 1, T, TC); normalise(T, nb);
    for (let i = 0; i < nb; i++) { const u = upper ? w * this.mask(i, c) : w; if (u > 0) qnlerp(Q, i * 4, Q, i * 4, T, i * 4, u); }
    if (!upper) for (let i = 0; i < CH; i++) this.C[i] += (TC[i] - this.C[i]) * w;
  }
  private masks = new Map<Clip, Float32Array>();
  private mask(i: number, c: Clip): number {
    let m = this.masks.get(c);
    if (!m) { m = new Float32Array(this.nb); this.anims.meta.bones.forEach((n, j) => { const s = n.slice(-2); m![j] = /^(clav|upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)/.test(n) ? +(s === '_l' ? c.armL : c.armR) : n === 'neck_01' || n === 'head' ? 0.8 : n.startsWith('spine') ? 0.4 : 0; }); this.masks.set(c, m); }
    return m[i];
  }
  /** Weight shift and looking around after a few seconds of standing. */
  private variation(dt: number, gw: number) {
    if (this.moving || this.full.length) { this.idleT = Math.max(this.idleT, 3); if (!this.idleAlt) return; }
    const a = this.idleAlt;
    if (!a) { this.idleT -= dt; if (this.idleT < 0) { const n = this.rnd() < 0.62 ? 'idle_shift' : 'idle_look'; this.idleAlt = { clip: this.anims.get(n), t: n === 'idle_shift' && this.rnd() < 0.5 ? 4.6 : 0, w: 0 }; this.idleT = 4 + this.rnd() * 9; } return; }
    a.t += dt; const end = a.clip.dur - 0.6; a.w = clamp(a.w + (a.t > end || this.moving ? -dt : dt) / 0.7, 0, 1); if (a.w <= 0 && a.t > 0.1) { this.idleAlt = null; return; }
    // both are weighted sums at this point; adding with the matching share keeps the total at 1 - gw
    const w = this.ease(a.w) * (1 - gw), Q = this.Q, C = this.C; for (let i = 0; i < Q.length; i++) Q[i] *= 1 - this.ease(a.w); for (let i = 0; i < CH; i++) C[i] *= 1 - this.ease(a.w); a.clip.add(a.t, w, Q, C);
  }

  // ------------------------------------------------------------------------------------------------ footprints
  private FC = new Float64Array(CH); private FD = new Float64Array(CH); private FQ: Float64Array | null = null;
  private footprints(dt: number, v: number, d: number, fx: number, fz: number, ground: number) {
    const o = this.object.position, k = this.k; if (ground < 0.05) { for (const s of SIDES) this.feet[s].swing = false; return; }
    const other = (s: Side) => this.feet[s === 'l' ? 'r' : 'l']; let tw = 0; for (const [, w] of this.W) tw += w;
    for (const s of SIDES) {
      const f = this.feet[s], m = s === 'l' ? 1 : -1, oi = s === 'l' ? 3 : 10; let pitch = 0, lift = 0, toe = 0;
      if (this.gw > 0 && tw > 0) {
        const ph = fract(this.phase - (s === 'l' ? 0 : 0.5)), FC = this.FC, FD = this.FD; FC.fill(0); FD.fill(0);
        for (const [n, w] of this.W) { const c = this.cl(n), dc = c.info.duty, q = ph < d ? ph * dc / d : dc + (ph - d) * (1 - dc) / (1 - d); c.chan(q + (s === 'l' ? 0 : 0.5), w / tw, FC); c.chan(s === 'l' ? 0.004 : 0.504, w / tw, FD); }
        const rs = this.stride / this.sclip, soft = clamp(0.25 + 0.75 * rs, 0, 1); pitch = FC[oi + 3] * soft; lift = FC[oi + 4] * k * soft; toe = FC[oi + 5] * soft;
        if (this.moving) {
          if (ph < d) {
            // braking hard raises the duty factor past a foot that has only just left the ground: it simply stays where it is
            if (f.swing && ph > d * 0.5) { f.swing = false; f.w = f.wy = 0; }
            else if (f.swing) { f.swing = false; f.x = f.tx; f.z = f.tz; f.y = f.ty; f.yaw = f.tyaw; f.nx = f.tnx; f.ny = f.tny; f.nz = f.tnz; if (ground > 0.9) this.onStep?.(f.x, f.y, f.z, s, v); }
          } else {
            const side = fx * fx > 0.3 ? rs * k : k, cx = FC[oi] * side, cz = FC[oi + 1] * rs * k, rx = o.x + Math.cos(this.heading) * cx + Math.sin(this.heading) * cz, rz = o.z - Math.sin(this.heading) * cx + Math.cos(this.heading) * cz; // where the recorded foot is now
            if (!f.swing) { f.swing = true; f.p0 = ph; f.w = f.wy = 0; f.y0 = f.y; f.timer = 0; f.ex = f.x - rx; f.ez = f.z - rz; }
            const t = clamp((ph - f.p0) / Math.max(1e-3, 1 - f.p0), 0, 1), T = (1 - ph) * this.stride / v, h = this.heading + clamp(this.yawRate * Math.min(T, 0.35), -0.7, 0.7), hs = Math.sin(h), hc = Math.cos(h), w0 = h - this.heading;
            // the path curves with the heading during the rest of the swing
            const cs = Math.cos(w0 / 2), sn = Math.sin(w0 / 2), vx = cs * this.vx + sn * this.vz, vz = cs * this.vz - sn * this.vx, ax = FD[oi] , az = FD[oi + 1], along = (ax - m * Math.abs(ax) * Math.abs(fz)) * fx, gx = ax * k, gz = az * rs * k, _ = along;
            const X = o.x + vx * T + hc * (fx * fx > 0.3 ? gx * rs : gx) + hs * gz, Z = o.z + vz * T - hs * (fx * fx > 0.3 ? gx * rs : gx) + hc * gz; this.aim(f, X, Z, h + FD[oi + 2], o.y, v, t); void _;
            this.advance(f, t);
            // the foot flies as recorded; what the real prints differ by fades out from the last one and in towards the next one
            const b = sstep(0, 1, t); f.x = rx + f.ex * (1 - b) + (f.tx - X) * b; f.z = rz + f.ez * (1 - b) + (f.tz - Z) * b;
          }
        }
      }
      if (!this.moving) {
        // standing: finish the running swing, then correct prints that are too far off (also turns in place)
        const g = this.stand(s, m); let sp = 0, sl = 0;
        if (f.swing && f.dur <= 0) { f.dur = 0.30; f.timer = 0; f.w = f.wy = 0; f.y0 = f.y; }
        if (!f.swing && !other(s).swing && ground > 0.95) {
          const e = Math.hypot(g[0] - f.x, g[1] - f.z), y = Math.abs(wrap(g[2] - f.yaw)), q = other(s), g2 = this.stand(s === 'l' ? 'r' : 'l', -m), e2 = Math.hypot(g2[0] - q.x, g2[1] - q.z) / 0.11 + Math.abs(wrap(g2[2] - q.yaw)) / 0.42, mine = e / 0.11 + y / 0.42;
          if (mine > 1 && mine >= e2 && Math.abs(f.pitch) < 0.5) { f.swing = true; f.dur = clamp(0.46 - 0.05 * Math.abs(this.yawRate), 0.30, 0.46); f.timer = 0; f.w = f.wy = 0; f.y0 = f.y; }
        }
        if (f.swing) {
          f.timer += dt; const t = clamp(f.timer / f.dur, 0, 1), lead = clamp(this.yawRate * (f.dur - f.timer) * 0.9, -0.9, 0.9), q = this.stand(s, m, lead); this.aim(f, q[0], q[1], q[2], o.y, 0, t); this.advance(f, t); sp = 0.40 * Math.sin(Math.PI * Math.min(1, t * 1.25)) * (t < 0.8 ? 1 : 0); sl = 0.045 * k * Math.sin(Math.PI * t) ** 1.2;
          if (t >= 1) { f.swing = false; f.dur = 0; f.x = f.tx; f.y = f.ty; f.z = f.tz; f.yaw = f.tyaw; f.nx = f.tnx; f.ny = f.tny; f.nz = f.tnz; this.onStep?.(f.x, f.y, f.z, s, 0.5); }
        }
        const w = this.gw * this.gw * (3 - 2 * this.gw); pitch = pitch * w + sp * (1 - w); lift = lift * w * (f.swing ? 1 : 0.0) + sl; toe = toe * w + 0.5 * sp * (1 - w);
      } else { f.dur = 0; if (!f.swing) lift = 0; const w = this.ease(this.gw); pitch *= w; toe *= w; }
      // limited rates hide the seams between gait, standing and steps
      const lim = (a: number, b: number, r: number) => a + clamp(b - a, -r * dt, r * dt); f.pitch = lim(f.pitch, pitch, 16 + 6 * v); f.lift = lim(f.lift, lift, 1.6 + 1.2 * v); f.toe = lim(f.toe, toe, 14 + 5 * v); f.contact = !f.swing;
    }
  }
  private sg = [0, 0, 0];
  private stand(s: Side, m: number, lead = 0) { const o = this.object.position, h = this.heading + lead, x = m * 0.095 * this.k, z = m * 0.012 + 0.008, c = Math.cos(h), n = Math.sin(h); this.sg[0] = o.x + c * x + n * z; this.sg[1] = o.z - n * x + c * z; this.sg[2] = h + m * 0.12; return this.sg.slice() as [number, number, number]; }
  /** Landing point with ground height; on stairs the print slides a little so that the sole rests on one tread. */
  private aim(f: Foot, x: number, z: number, yaw: number, y: number, v: number, t: number) {
    if (t > 0.8 && f.w > 0) return; // the last moment of a step no longer picks another tread
    const s = Math.sin(yaw), c = Math.cos(yaw); let best = 0; const first = this.ground(x, z, yaw, y);
    if (this.phys && this.gn[1] > 0.99) {
      // candidates along the foot: same height under heel and ball, no riser in front of the toes
      const cost = (e: number, diff: number) => { const g = this.phys!.groundAt(x + s * (e + this.ballZ + 0.085), z + c * (e + this.ballZ + 0.085), y + 0.55, 1.25), r = this.phys!.groundAt(x + s * (e + this.heel * 1.1 - 0.018), z + c * (e + this.heel * 1.1 - 0.018), y + 0.55, 1.25); return Math.abs(e) + (Math.abs(diff) > 0.03 ? 0.5 : 0) + (g && g.y > this.gy + 0.04 ? 0.3 : 0) + (r && r.y > this.gy + 0.04 ? 0.3 : 0); };
      let low = cost(0, first); if (low > 0.1) for (const e of [0.025, -0.025, 0.05, -0.05, 0.08, -0.08, 0.11, -0.11, 0.15, -0.15]) { const q = cost(e, this.ground(x + s * e, z + c * e, yaw, y)); if (q < low - 0.02) { low = q; best = e; } }
    }
    if (best) { x += s * best; z += c * best; } this.ground(x, z, yaw, y); const j = t < 0.05 ? 1 : 0.35;
    const q = f.p0 === 0 && f.w === 0 ? 1 : j; f.tx = f.w === 0 ? x : f.tx + (x - f.tx) * q; f.tz = f.w === 0 ? z : f.tz + (z - f.tz) * q; f.tyaw = f.w === 0 ? yaw : f.tyaw + wrap(yaw - f.tyaw) * q; f.ty = f.w === 0 ? this.gy : f.ty + (this.gy - f.ty) * 0.5; f.tnx = this.gn[0]; f.tny = this.gn[1]; f.tnz = this.gn[2]; void v;
  }
  /** Moves the print towards the landing point so that it arrives exactly at t = 1, whatever the target did meanwhile. */
  private advance(f: Foot, t: number) {
    const w = t >= 1 ? 1 : t - 0.86 * Math.sin(2 * Math.PI * t) / (2 * Math.PI), a = f.w >= 1 ? 1 : clamp((w - f.w) / (1 - f.w), 0, 1); f.w = w; f.x += (f.tx - f.x) * a; f.z += (f.tz - f.z) * a; f.yaw += wrap(f.tyaw - f.yaw) * a; f.nx += (f.tnx - f.nx) * a; f.ny += (f.tny - f.ny) * a; f.nz += (f.tnz - f.nz) * a;
    const up = f.ty > f.y0, wy = up ? sstep(0, 0.50, t) : sstep(0.50, 1, t), b = f.wy >= 1 ? 1 : clamp((wy - f.wy) / (1 - f.wy), 0, 1); f.wy = wy; f.y += (f.ty - f.y) * b;
  }

  // ------------------------------------------------------------------------------------------------ body, IK, output
  private fk(from: number, to: number) {
    const { Q, G, X, L, par } = this;
    for (let i = from; i < to; i++) { const p = par[i]; if (p < 0) { for (let k = 0; k < 4; k++) G[i * 4 + k] = Q[i * 4 + k]; for (let k = 0; k < 3; k++) X[i * 3 + k] = L[i * 3 + k]; continue; } qmul(G, i * 4, G, p * 4, Q, i * 4); qrot(X, i * 3, G, p * 4, L[i * 3], L[i * 3 + 1], L[i * 3 + 2]); X[i * 3] += X[p * 3]; X[i * 3 + 1] += X[p * 3 + 1]; X[i * 3 + 2] += X[p * 3 + 2]; }
  }
  /** Multiplies a small rotation (pitch forward, roll to the right, yaw left) in parent space onto a bone. */
  private add(i: number, pitch: number, roll: number, yaw: number) { const t = this.t3, Q = this.Q, a = Math.hypot(pitch, yaw, roll); if (a < 1e-6) return; qaxis(t, 0, pitch, yaw, -roll, a); qmul(t, 4, t, 0, Q, i * 4); for (let k = 0; k < 4; k++) Q[i * 4 + k] = t[4 + k]; }
  private pelvisY = 0;
  private body(dt: number, v: number, gw: number, fx: number, fz: number, ground: number) {
    const { Q, X, G, L, C, t3: t, id, k } = this, o = this.object, pi = id('pelvis'), s1 = id('spine_01'), s2 = id('spine_02'), s3 = id('spine_03'), nk = id('neck_01'), hd = id('head'), sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    // ---- inertia: lean into acceleration and curves
    const acc = clamp(sh * this.ax + ch * this.az, -9, 9), lat = clamp(v * this.yawRate, -9, 9); { const h = Math.min(dt, 0.034), w = 8.5; this.leanV += ((acc * 0.019 * ground - this.lean[0]) * w * w - 2 * 0.52 * w * this.leanV) * h; this.lean[0] = clamp(this.lean[0] + this.leanV * h, -0.16, 0.16); } this.lean[1] = damp(this.lean[1], -lat * 0.030 * ground, 0.16, dt);
    this.add(pi, this.lean[0] * 0.5, this.lean[1] * 0.45, 0); this.add(s2, this.lean[0] * 0.6, this.lean[1] * 0.35, 0); this.add(nk, -this.lean[0] * 0.5, -this.lean[1] * 0.4, 0);
    // loose arms stay behind when the body starts and swing on when it stops
    for (const s of SIDES) { this.add(id(`upperarm_${s}`), this.lean[0] * 1.5, 0, 0); this.add(id(`lowerarm_${s}`), -Math.max(0, -this.lean[0]) * 1.4, 0, 0); }
    // ---- breathing
    this.exertion = clamp(this.exertion + (v > 3 ? dt / 14 : -dt / 22), 0, 1); this.breath += dt * (0.25 + 0.45 * this.exertion) * 2 * Math.PI; const b = Math.sin(this.breath) * (0.010 + 0.014 * this.exertion) * (1 - 0.6 * gw); this.add(s2, -b, 0, 0); this.add(s3, -b * 0.7, 0, 0); this.add(nk, b * 1.3, 0, 0); this.add(id('clavicle_l'), 0, -b * 0.8, 0); this.add(id('clavicle_r'), 0, b * 0.8, 0);
    // ---- external lean and crouch
    const [sp, sr, sy] = this.spine; for (const [i, w] of [[s1, 0.3], [s2, 0.35], [s3, 0.35]] as const) this.add(i, sp * w + this.crouch * 0.12, sr * w, sy * w); if (this.crouch > 0.01) { this.add(pi, this.crouch * 0.25, 0, 0); this.add(nk, -this.crouch * 0.3, 0, 0); this.add(hd, -this.crouch * 0.2, 0, 0); }
    // ---- spring for landings
    this.dipV += (-this.dip * 160 - this.dipV * 19) * dt; this.dip = clamp(this.dip + this.dipV * dt, -0.22, 0.05);
    // ---- pelvis
    const P = pi * 3, hipDy = (this.cheap || !this.ik) ? 0 : clamp(((this.feet.l.y + this.feet.r.y) / 2 - o.position.y), -0.28, 0.12) * ground; this.pelvisY = damp(this.pelvisY, hipDy, 0.10, dt);
    X[P] = this.pel[0] + C[0] * k; X[P + 1] = this.pel[1] + C[1] * k + this.dip + this.pelvisY - this.crouch * 0.30 * k * ground; X[P + 2] = this.pel[2] + C[2] * k;
    o.updateMatrixWorld(); this.invRoot.copy(o.matrixWorld).invert(); this.rootQ.setFromRotationMatrix(o.matrixWorld);
    const feetOn = !this.cheap && this.ik, rot = (this.feet.l.yaw + wrap(this.feet.r.yaw - this.feet.l.yaw) / 2);
    if (feetOn && gw < 1 && ground > 0) { // the pelvis turns with the feet, the chest follows the heading
      const e = clamp(wrap(rot - this.heading), -0.8, 0.8) * (1 - gw) * ground; this.add(pi, 0, 0, e * 0.55); this.add(s2, 0, 0, -e * 0.3); this.add(s3, 0, 0, -e * 0.25);
    }
    const pq = pi * 4; for (let i = 0; i < 4; i++) G[pq + i] = Q[pq + i];
    if (this.pelvisT && this.pelvisW > 0) { const w = this.pelvisW, p = this.tmpV.copy(this.pelvisT.pos).applyMatrix4(this.invRoot), q = this.tmpQ.copy(this.rootQ).invert().multiply(this.pelvisT.quat); X[P] += (p.x - X[P]) * w; X[P + 1] += (p.y - X[P + 1]) * w; X[P + 2] += (p.z - X[P + 2]) * w; t[0] = q.x; t[1] = q.y; t[2] = q.z; t[3] = q.w; qnlerp(G, pq, G, pq, t, 0, w); }
    // ---- foot targets in root space, then lower the pelvis where a leg would be too short
    const A = this.ankles; if (feetOn) { for (let i = 0; i < 2; i++) this.ankle(SIDES[i], i * 8, ground); const max = (this.l1 + this.l2) * 0.9985; let need = 0;
      for (let i = 0; i < 2; i++) { const th = id(`thigh_${SIDES[i]}`) * 3; qrot(t, 8, G, pq, L[th], L[th + 1], L[th + 2]); const hx = X[P] + t[8], hy = X[P + 1] + t[9], hz = X[P + 2] + t[10], h2 = (A[i * 8] - hx) ** 2 + (A[i * 8 + 2] - hz) ** 2, top = A[i * 8 + 1] + Math.sqrt(Math.max(0, max * max - h2)); need = Math.max(need, hy - top); }
      this.drop = need > this.drop ? need : damp(this.drop, need, 0.05, dt); X[P + 1] -= Math.min(this.drop, 0.32) * (1 - this.pelvisW); }
    const px = X[P], py = X[P + 1], pz = X[P + 2], ox = L[P], oy = L[P + 1], oz = L[P + 2]; L[P] = px - X[0]; L[P + 1] = py - X[1]; L[P + 2] = pz - X[2]; for (let i = 0; i < 4; i++) Q[pq + i] = G[pq + i];
    this.fk(0, this.nb); this.out[0] = px; this.out[1] = py; this.out[2] = pz; L[P] = ox; L[P + 1] = oy; L[P + 2] = oz;
    this.gazeUpdate(dt, nk, hd, s3);
    if (feetOn || this.footT.l.w || this.footT.r.w) for (let i = 0; i < 2; i++) this.leg(SIDES[i], i * 8, fx, fz);
    for (const s of SIDES) this.arm(s, dt);
  }
  private breath = 0; private leanV = 0; private out = [0, 0, 0]; private ankles = new Float64Array(16);
  /** Ankle position and foot rotation (root space) from the print, its roll-over pitch and lift. */
  private ankle(s: Side, o: number, ground: number) {
    const f = this.feet[s], A = this.ankles, t = this.t3, C = this.C, ci = s === 'l' ? 3 : 10, root = this.object.position, sh = Math.sin(this.heading), ch = Math.cos(this.heading), k = this.k;
    let th = f.pitch, lift = f.lift, yaw = wrap(f.yaw - this.heading), dx = f.x - root.x, dz = f.z - root.z, x = ch * dx - sh * dz, z = sh * dx + ch * dz, y = f.y - root.y, toe = f.toe, n = 1;
    if (ground < 1) { const a = 1 - ground; x += (C[ci] * k - x) * a; z += (C[ci + 1] * k - z) * a; y += (0 - y) * a; yaw += wrap(C[ci + 2] - yaw) * a; th += (C[ci + 3] - th) * a; lift += (C[ci + 4] * k - lift) * a; toe += (C[ci + 5] - toe) * a; n = ground; }
    const q = this.sole(th), H = this.H; // H: ankle above the print after rocking on heel, ball or toe
    // never let heel or toe dip below the print while the foot is lifted
    void q; qaxis(t, 0, 0, 1, 0, yaw); qaxis(t, 4, 1, 0, 0, th); qmul(t, 8, t, 0, t, 4); qrot(t, 12, t, 0, 0, H[0], H[1]);
    // the toe tip stays above the print; over steps the sole clears the real ground below it
    { const a = th - toe, tipY = H[0] + Math.cos(th) * this.ballY - Math.sin(th) * this.ballZ - Math.cos(a) * (this.ank + this.ballY) - Math.sin(a) * 0.075 * k; lift += Math.max(0, -tipY - lift); }
    if (f.swing && ground > 0.9 && this.phys) {
      let need = 0; const yw = f.yaw, s = Math.sin(yw), c = Math.cos(yw), e = Math.min(0.14, this.speed * 0.12); for (const b of [this.ballZ + 0.07 + e, this.heel]) { const g = this.phys.groundAt(f.x + s * b, f.z + c * b, f.y + 0.6, 0.9); if (g) need = Math.max(need, g.y + 0.012 - (f.y + lift + (b < 0 ? Math.max(0, th) * 0.1 : 0))); }
      f.clear = need > f.clear ? f.clear + (need - f.clear) * 0.62 : f.clear * 0.86; } else f.clear *= 0.8;
    lift += f.clear;
    const nx = ch * f.nx - sh * f.nz, nz = sh * f.nx + ch * f.nz; qfromto(t, 16, 0, 1, 0, ...this.unit3(nx * n, f.ny * n + (1 - n), nz * n)); qrot(t, 20, t, 16, t[12], t[13], t[14]); qmul(A, o + 3, t, 16, t, 8);
    A[o] = x + t[20]; A[o + 1] = y + lift + t[21]; A[o + 2] = z + t[22]; A[o + 7] = toe;
  }
  private H = [0, 0]; private u3: [number, number, number] = [0, 1, 0];
  private unit3(x: number, y: number, z: number) { const l = Math.hypot(x, y, z) || 1; this.u3[0] = x / l; this.u3[1] = y / l; this.u3[2] = z / l; return this.u3; }
  private sole(th: number) {
    const H = this.H, B = this.ank + this.ballY, c = Math.cos(th), s = Math.sin(th);
    if (th >= 0) { const tip = Math.max(0, th - 0.733), by = -this.ballY, bz = -this.ballZ; H[0] = B + c * by - s * bz + Math.sin(tip) * 0.085 * this.k; H[1] = this.ballZ + s * by + c * bz + (1 - Math.cos(tip)) * 0.02; }
    else { const y = this.ank, z = -this.heel; H[0] = c * y - s * z; H[1] = this.heel + s * y + c * z; }
    return H;
  }
  private zAxis = [0, 0, 1];
  private leg(s: Side, o: number, fx: number, fz: number) {
    const { X, G, Q, L, t3: t, id } = this, A = this.ankles, th = id(`thigh_${s}`), ca = id(`calf_${s}`), ft = id(`foot_${s}`), ba = id(`ball_${s}`), pi = id('pelvis') * 4, E = this.footT[s]; let tx: number, ty: number, tz: number; void fx; void fz;
    if (this.cheap || !this.ik) { for (let i = 0; i < 3; i++) A[o + i] = X[ft * 3 + i]; for (let i = 0; i < 4; i++) A[o + 3 + i] = G[ft * 4 + i]; A[o + 7] = 0; }
    if (E.t && E.w > 0) { const p = this.tmpV.copy(E.t.pos).applyMatrix4(this.invRoot), w = E.w; if (E.t.quat) { const q = this.tmpQ.copy(this.rootQ).invert().multiply(E.t.quat); t[40] = q.x; t[41] = q.y; t[42] = q.z; t[43] = q.w; } else for (let i = 0; i < 4; i++) t[40 + i] = A[o + 3 + i]; qrot(t, 44, t, 40, 0, this.ank, -this.ballZ); A[o] += (p.x + t[44] - A[o]) * w; A[o + 1] += (p.y + t[45] - A[o + 1]) * w; A[o + 2] += (p.z + t[46] - A[o + 2]) * w; qnlerp(A, o + 3, A, o + 3, t, 40, w); }
    tx = A[o]; ty = A[o + 1]; tz = A[o + 2]; const hx = X[th * 3], hy = X[th * 3 + 1], hz = X[th * 3 + 2]; let dx = tx - hx, dy = ty - hy, dz = tz - hz; const n = Math.hypot(dx, dy, dz) || 1, l1 = this.l1, l2 = this.l2, r = clamp(n, 0.15, (l1 + l2) * 0.9992); dx /= n; dy /= n; dz /= n;
    // the knee is a hinge: its axis lies between those of foot and pelvis
    qrot(t, 0, A, o + 3, 1, 0, 0); qrot(t, 3, G, pi, 1, 0, 0); const xx = t[0] * 0.7 + t[3] * 0.3, xy = t[1] * 0.7 + t[4] * 0.3, xz = t[2] * 0.7 + t[5] * 0.3; let yl: number;
    let a = dy * xz - dz * xy, b = dz * xx - dx * xz, c = dx * xy - dy * xx; if (E.t?.pole && E.w > 0) { const q = this.tmpV.copy(E.t.pole).applyMatrix4(this.invRoot); a += (q.x - hx - a) * E.w; b += (q.y - hy - b) * E.w; c += (q.z - hz - c) * E.w; }
    yl = a * dx + b * dy + c * dz; a -= dx * yl; b -= dy * yl; c -= dz * yl; yl = Math.hypot(a, b, c) || 1; a /= yl; b /= yl; c /= yl; const ca1 = clamp((l1 * l1 + r * r - l2 * l2) / (2 * l1 * r), -1, 1), sa = Math.sqrt(1 - ca1 * ca1);
    const kx = l1 * (dx * ca1 + a * sa), ky = l1 * (dy * ca1 + b * sa), kz = l1 * (dz * ca1 + c * sa); t[6] = kx; t[7] = ky; t[8] = kz; t[9] = a; t[10] = b; t[11] = c; t[12] = dx * r - kx; t[13] = dy * r - ky; t[14] = dz * r - kz;
    qaim(G, th * 4, L, ca * 3, this.zAxis, 0, t, 6, t, 9); qaim(G, ca * 4, L, ft * 3, this.zAxis, 0, t, 12, t, 9); X[ca * 3] = hx + kx; X[ca * 3 + 1] = hy + ky; X[ca * 3 + 2] = hz + kz; X[ft * 3] = hx + dx * r; X[ft * 3 + 1] = hy + dy * r; X[ft * 3 + 2] = hz + dz * r;
    for (let i = 0; i < 4; i++) G[ft * 4 + i] = A[o + 3 + i]; qaxis(t, 16, 1, 0, 0, -clamp(A[o + 7], 0, 0.87)); qmul(G, ba * 4, G, ft * 4, t, 16); qrot(X, ba * 3, G, ft * 4, L[ba * 3], L[ba * 3 + 1], L[ba * 3 + 2]); for (let i = 0; i < 3; i++) X[ba * 3 + i] += X[ft * 3 + i];
    qinvmul(Q, th * 4, G, pi, G, th * 4); qinvmul(Q, ca * 4, G, th * 4, G, ca * 4); qinvmul(Q, ft * 4, G, ca * 4, G, ft * 4); qinvmul(Q, ba * 4, G, ft * 4, G, ba * 4);
  }
  private kids = new Map<number, number[]>();
  private refk(i: number) { let l = this.kids.get(i); if (!l) { l = []; for (let j = i + 1; j < this.nb; j++) { let p = this.par[j]; while (p > i) p = this.par[p]; if (p === i) l.push(j); } this.kids.set(i, l); } for (const j of l) this.fk(j, j + 1); }
  private arm(s: Side, dt: number) {
    const h = this.hand[s], { X, G, Q, L, t3: t, id } = this; if (!h.t) h.w = Math.max(0, h.w - dt / 0.28); const ua = id(`upperarm_${s}`), la = id(`lowerarm_${s}`), ha = id(`hand_${s}`), tw = id(`lowerarm_twist_01_${s}`), w = this.ease(h.w), m = s === 'l' ? 1 : -1;
    if (w > 0) {
      const T = h.last, p = this.tmpV.copy(T.pos).applyMatrix4(this.invRoot), R = this.handRest[s], sx = X[ua * 3], sy = X[ua * 3 + 1], sz = X[ua * 3 + 2]; let wx = p.x, wy = p.y, wz = p.z; const hasQ = !!T.quat;
      if (T.quat) { const q = this.tmpQ.copy(this.rootQ).invert().multiply(T.quat); t[0] = q.x; t[1] = q.y; t[2] = q.z; t[3] = q.w; qrot(t, 4, t, 0, 0, R.grip[1], R.grip[2]); wx -= t[4]; wy -= t[5]; wz -= t[6]; t[8] = -R.q[0]; t[9] = -R.q[1]; t[10] = -R.q[2]; t[11] = R.q[3]; qmul(t, 12, t, 0, t, 8); }
      else { const dx = wx - sx, dy = wy - sy, dz = wz - sz, l = Math.hypot(dx, dy, dz) || 1, g = R.grip[2]; wx -= dx / l * g; wy -= dy / l * g; wz -= dz / l * g; }
      for (let i = 0; i < 1; i++) { wx = X[ha * 3] + (wx - X[ha * 3]) * w; wy = X[ha * 3 + 1] + (wy - X[ha * 3 + 1]) * w; wz = X[ha * 3 + 2] + (wz - X[ha * 3 + 2]) * w; }
      let dx = wx - sx, dy = wy - sy, dz = wz - sz; const n = Math.hypot(dx, dy, dz) || 1, r = clamp(n, 0.12, (this.a1 + this.a2) * 0.998); dx /= n; dy /= n; dz /= n; let a = 0.45 * m, b = -0.8, c = -0.35; if (T.pole) { const q = this.tmpV.copy(T.pole).applyMatrix4(this.invRoot); a = q.x - sx; b = q.y - sy; c = q.z - sz; }
      // start from the current elbow side, so that fading in does not flip the arm
      const ex = X[la * 3] - sx, ey = X[la * 3 + 1] - sy, ez = X[la * 3 + 2] - sz, el = Math.hypot(a, b, c) || 1; a = a / el * w + ex * (1 - w) * 2; b = b / el * w + ey * (1 - w) * 2; c = c / el * w + ez * (1 - w) * 2; let q = a * dx + b * dy + c * dz; a -= dx * q; b -= dy * q; c -= dz * q; q = Math.hypot(a, b, c) || 1; a /= q; b /= q; c /= q;
      const l1 = this.a1, l2 = this.a2, ca = clamp((l1 * l1 + r * r - l2 * l2) / (2 * l1 * r), -1, 1), sa = Math.sqrt(1 - ca * ca), kx = l1 * (dx * ca + a * sa), ky = l1 * (dy * ca + b * sa), kz = l1 * (dz * ca + c * sa);
      const Ho = G.slice(ha * 4, ha * 4 + 4); const lo = la * 3, ho = ha * 3, rf = [L[ho], L[ho + 1], L[ho + 2]], ru = [L[lo], L[lo + 1], L[lo + 2]], d1 = rf[0] * ru[0] + rf[1] * ru[1] + rf[2] * ru[2], uu = ru[0] ** 2 + ru[1] ** 2 + ru[2] ** 2, rp = [ru[0] * d1 / uu - rf[0], ru[1] * d1 / uu - rf[1], ru[2] * d1 / uu - rf[2]];
      t[20] = kx; t[21] = ky; t[22] = kz; t[23] = a; t[24] = b; t[25] = c; if (sa < 0.05) { /* nearly straight: pole stays valid, it is orthogonal */ } qaim(G, ua * 4, L, lo, rp, 0, t, 20, t, 23); X[lo] = sx + kx; X[lo + 1] = sy + ky; X[lo + 2] = sz + kz;
      qrot(t, 28, G, ua * 4, rf[0], rf[1], rf[2]); const fl = Math.hypot(t[28], t[29], t[30]), gx = dx * r - kx, gy = dy * r - ky, gz = dz * r - kz, gl = Math.hypot(gx, gy, gz) || 1; qfromto(t, 32, t[28] / fl, t[29] / fl, t[30] / fl, gx / gl, gy / gl, gz / gl); qmul(G, la * 4, t, 32, G, ua * 4);
      const cl = this.par[ua]; qinvmul(Q, ua * 4, G, cl * 4, G, ua * 4); qinvmul(Q, la * 4, G, ua * 4, G, la * 4); this.refk(ua);
      if (hasQ) { qnlerp(t, 36, Ho, 0, t, 12, w); } else for (let i = 0; i < 4; i++) t[36 + i] = G[ha * 4 + i]; qinvmul(Q, ha * 4, G, this.par[ha] * 4, t, 36);
      this.curl(s, h.grip, w); this.refk(la);
    }
    // the fore-arm twist bone carries part of the hand rotation about the fore-arm axis
    const hp = this.par[ha]; if (hp === la) { const o = ha * 3, l = Math.hypot(L[o], L[o + 1], L[o + 2]), x = L[o] / l, y = L[o + 1] / l, z = L[o + 2] / l; let a = 2 * Math.atan2(Q[ha * 4] * x + Q[ha * 4 + 1] * y + Q[ha * 4 + 2] * z, Q[ha * 4 + 3]); a = wrap(a); qaxis(Q, tw * 4, x, y, z, a * 0.55); }
  }
  /** Fingers from relaxed-open (0) to a closed fist around a thin handle (1). */
  private curl(s: Side, g: number, w: number) {
    const { L, Q, t3: t, id, handRest } = this, R = handRest[s], m = s === 'l' ? 1 : -1; qrot(t, 48, R.q, 0, 1, 0, 0);
    for (const [f, k] of [['index', 1], ['middle', 1.04], ['ring', 1.06], ['pinky', 1.08]] as const) for (let j = 1; j <= 3; j++) { const i = id(`${f}_0${j}_${s}`), a = (0.10 + g * [1.12, 1.35, 0.85][j - 1]) * k; qaxis(t, 52, t[48], t[49], t[50], a); qnlerp(Q, i * 4, Q, i * 4, t, 52, w); }
    const o = id(`thumb_02_${s}`) * 3; t[56] = L[o]; t[57] = L[o + 1]; t[58] = L[o + 2]; const ln = Math.hypot(t[56], t[57], t[58]); const c = [-m * 0.8, -0.5, -0.2], x = (t[57] * c[2] - t[58] * c[1]) / ln, y = (t[58] * c[0] - t[56] * c[2]) / ln, z = (t[56] * c[1] - t[57] * c[0]) / ln;
    for (let j = 1; j <= 3; j++) { const i = id(`thumb_0${j}_${s}`); qaxis(t, 52, x, y, z, (0.1 + g * [0.35, 0.55, 0.75][j - 1])); qnlerp(Q, i * 4, Q, i * 4, t, 52, w); }
    const wrap = sstep(.82, .9, g) * w; if (wrap > 0) this.thumbOnRim(s, wrap);
  }
  /** Thumb laid along the near side of a round bar in the palm (steering wheel): two-bone solution in the frame of the hand. */
  private thumbOnRim(s: Side, w: number) {
    const { L, Q, id } = this, R = this.handRest[s], rq = new THREE.Quaternion(R.q[0], R.q[1], R.q[2], R.q[3]), inv = rq.clone().invert(), at = (n: string) => new THREE.Vector3().fromArray(L as unknown as number[], id(`${n}_${s}`) * 3).applyQuaternion(inv);
    const p1 = at('thumb_01'), v1 = at('thumb_02'), v2 = at('thumb_03'), side = Math.sign(p1.x) || 1, k = this.k, l1 = v1.length(), l2 = v2.length();
    const goal = new THREE.Vector3(side * 0.034 * k, -0.021 * k, -0.013 * k).add(new THREE.Vector3(R.grip[0], R.grip[1], R.grip[2])), d = goal.clone().sub(p1), r = Math.min(d.length(), (l1 + l2) * 0.995); d.normalize();
    const pole = new THREE.Vector3(side, -0.5, -0.6), ca = clamp((l1 * l1 + r * r - l2 * l2) / (2 * l1 * r), -1, 1); pole.addScaledVector(d, -pole.dot(d)).normalize();
    const knee = d.clone().multiplyScalar(l1 * ca).addScaledVector(pole, l1 * Math.sqrt(1 - ca * ca)), d2 = d.clone().multiplyScalar(r).sub(knee).normalize(), d3 = new THREE.Vector3(side * 0.95, -0.02, 0.22).normalize(), turn = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Quaternion().setFromUnitVectors(a.applyQuaternion(rq).normalize(), b.applyQuaternion(rq).normalize());
    const q1 = turn(v1, knee.clone()), q2 = turn(v2.clone(), d2.clone()), q3 = turn(v2, d3), loc = [q1, q1.clone().invert().multiply(q2), q2.clone().invert().multiply(q3)], c = new THREE.Quaternion();
    for (let j = 0; j < 3; j++) { const i = id(`thumb_0${j + 1}_${s}`) * 4; c.set(Q[i], Q[i + 1], Q[i + 2], Q[i + 3]).slerp(loc[j], w); Q[i] = c.x; Q[i + 1] = c.y; Q[i + 2] = c.z; Q[i + 3] = c.w; }
  }
  /** Eyes lead, the head follows, the chest turns a little for large angles. */
  private gazeUpdate(dt: number, nk: number, hd: number, s3: number) {
    const { X, G, Q, t3: t } = this, g = this.gaze; this.lookW = damp(this.lookW, this.lookWant, 0.25, dt); if (this.look) this.lookP.copy(this.look); this.sacT -= dt; if (this.sacT < 0) { this.sacT = 0.5 + this.rnd() * 2.6; this.sac[0] = (this.rnd() - 0.5) * 0.14; this.sac[1] = (this.rnd() - 0.5) * 0.07; }
    let y = 0, p = 0; const e = this.id('eye_l') * 3, e2 = this.id('eye_r') * 3;
    if (this.lookW > 0.01) { const q = this.tmpV.copy(this.lookP).applyMatrix4(this.invRoot); t[0] = q.x - (X[e] + X[e2]) / 2; t[1] = q.y - X[e + 1]; t[2] = q.z - X[e + 2]; t[4] = t[0]; t[5] = t[1]; t[6] = t[2]; qaxis(t, 8, 0, 0, 1, 0); for (let i = 0; i < 4; i++) t[8 + i] = G[hd * 4 + i]; t[8] *= -1; t[9] *= -1; t[10] *= -1; qrot(t, 12, t, 8, t[4], t[5], t[6]); y = Math.atan2(t[12], t[14]); p = -Math.atan2(t[13], Math.hypot(t[12], t[14])); const f = 1 - sstep(1.9, 2.6, Math.abs(y)); y = clamp(y, -1.6, 1.6) * this.lookW * f; p = clamp(p, -0.8, 0.8) * this.lookW * f; }
    g.ty = damp(g.ty, clamp(y * 0.22, -0.35, 0.35) * (Math.abs(y) > 0.35 ? 1 : 0.3), 0.55, dt); g.hy = damp(g.hy, clamp(y * 0.72, -1.05, 1.05) - g.ty, 0.20, dt); g.hp = damp(g.hp, clamp(p * 0.65, -0.45, 0.5), 0.22, dt);
    g.ey = damp(g.ey, clamp(y + this.sac[0] - g.hy - g.ty, -0.55, 0.55), 0.035, dt); g.ep = damp(g.ep, clamp(p + this.sac[1] - g.hp, -0.35, 0.35), 0.035, dt);
    this.add(s3, 0, 0, g.ty); this.add(nk, g.hp * 0.4, 0, g.hy * 0.42); this.add(hd, g.hp * 0.6, 0, g.hy * 0.58); for (const n of ['eye_l', 'eye_r']) { const i = this.id(n); qaxis(t, 16, 0, 1, 0, g.ey); qaxis(t, 20, 1, 0, 0, g.ep); qmul(Q, i * 4, t, 16, t, 20); }
    if (this.hand.l.w > 0 || this.hand.r.w > 0) this.refk(s3);
  }
  private write(dt: number) {
    const Q = this.Q; for (let i = 0; i < this.nb; i++) this.bones[i].quaternion.set(Q[i * 4], Q[i * 4 + 1], Q[i * 4 + 2], Q[i * 4 + 3]);
    const p = this.bones[this.id('pelvis')]; p.position.set(this.out[0] - this.L[0], this.out[1] - this.L[1], this.out[2] - this.L[2]);
    // blinking: every two to six seconds, sometimes twice
    this.blinkT -= dt; if (this.blinkT < 0 && this.blinkP < 0) { this.blinkP = 0; this.blinkT = this.rnd() < 0.15 ? 0.3 : 2 + this.rnd() * 4.5; } let b = 0; if (this.blinkP >= 0) { this.blinkP += dt; const x = this.blinkP; b = x < 0.07 ? x / 0.07 : x < 0.10 ? 1 : 1 - (x - 0.10) / 0.15; if (x > 0.25) { this.blinkP = -1; b = 0; } }
    b = Math.max(b, this.expr.blink ?? 0, clamp(0.05 + this.gaze.ep * 0.7, 0.0, 0.34)); // relaxed lids cover the top of the iris
    if (this.teeth) this.teeth.visible = (this.expr.mouthOpen ?? 0) > 0.06 || (this.expr.smile ?? 0) > 0.35; // closed lips: nothing may shine through
    for (const { m, i } of this.morphs) { const w = m.morphTargetInfluences!; for (const n in i) w[i[n]] = n === 'blink' ? b : n === 'mouthOpen' ? (this.expr[n] ?? 0) - 0.10 * (1 - Math.min(1, (this.expr[n] ?? 0) * 4)) : (this.expr[n] ?? 0) + (REST_FACE[n] ?? 0); }
  }
  /** World position of the grip point in the palm after the last update, the point that `setHand` brings onto its target. */
  grip(side: Side, out = new THREE.Vector3()): THREE.Vector3 { const R = this.handRest[side], t = this.t3, h = this.id(`hand_${side}`); qmul(t, 60, this.G, h * 4, R.q, 0); qrot(t, 56, t, 60, 0, R.grip[1], R.grip[2]); return out.set(this.X[h * 3] + t[56], this.X[h * 3 + 1] + t[57], this.X[h * 3 + 2] + t[58]).applyMatrix4(this.object.matrixWorld); }
  /** World position of the sole under the ball of the foot, the point that `setFoot` brings onto its target. */
  solePoint(side: Side, out = new THREE.Vector3()): THREE.Vector3 { const t = this.t3, f = this.id(`foot_${side}`); qrot(t, 56, this.G, f * 4, 0, -this.ank, this.ballZ); return out.set(this.X[f * 3] + t[56], this.X[f * 3 + 1] + t[57], this.X[f * 3 + 2] + t[58]).applyMatrix4(this.object.matrixWorld); }
  /** World orientation of a bone relative to its rest pose. */
  turn(name: string, out = new THREE.Quaternion()): THREE.Quaternion { const i = this.id(name) * 4, G = this.G; return out.set(G[i], G[i + 1], G[i + 2], G[i + 3]).premultiply(this.rootQ); }
  /** World position of a joint after the last update (tests, effects). */
  joint(name: string, out = new THREE.Vector3()): THREE.Vector3 { const i = this.id(name) * 3; return out.set(this.X[i], this.X[i + 1], this.X[i + 2]).applyMatrix4(this.object.matrixWorld); }
  dispose() { for (const l of [this.full, this.upper]) { for (const a of l) this.end(a); l.length = 0; } }
}
export type { Arr };
