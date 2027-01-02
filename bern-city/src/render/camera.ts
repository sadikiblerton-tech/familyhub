// Camera rig: on foot (third, shoulder, first), in vehicles (chase, cockpit, hood), photo/drone flight and cutscene shots.
// Every change of mode or subject decays an offset between the old and the new pose, so the view never jumps.
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { GROUP, type GameContext, type ISystem } from '../core/types';
import { settings } from '../core/settings';
import type { Physics } from '../physics/physics';
import type { Input } from '../input/input';

export type CameraMode = 'third' | 'shoulder' | 'first' | 'chase' | 'cockpit' | 'hood';
/** What the camera follows. All getters return interpolated render poses. */
export interface CameraSubject {
  kind: 'foot' | 'vehicle';
  /** Ground point (foot) or vehicle origin. */
  position(out: THREE.Vector3): THREE.Vector3;
  heading(): number;
  velocity(out: THREE.Vector3): THREE.Vector3;
  height?: number; length?: number;
  /** Eye point; `quat` orientation with +Z forward (vehicle body), only used by cockpit and hood. */
  eye?(pos: THREE.Vector3, quat: THREE.Quaternion): void;
  hood?(pos: THREE.Vector3, quat: THREE.Quaternion): void;
  /** Body ignored by collision tests. */
  body?: RAPIER.RigidBody;
}
export interface Pose { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number }
export interface Shot {
  /** Writes the pose for the shot time t (seconds). */
  update(t: number, dt: number, pose: Pose): void;
  /** Blend-in seconds; 0 = cut. */
  blend?: number;
}

const FOOT: CameraMode[] = ['third', 'shoulder', 'first'], CAR: CameraMode[] = ['chase', 'cockpit', 'hood'];
const damp = (a: number, b: number, l: number, dt: number) => b + (a - b) * Math.exp(-l * dt);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const V = () => new THREE.Vector3();
const FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

/** Orientation of a camera looking along heading/pitch (pitch > 0 looks down). */
export function lookQuat(yaw: number, pitch: number, out: THREE.Quaternion, roll = 0) { return out.setFromEuler(new THREE.Euler(-pitch, yaw + Math.PI, roll, 'YXZ')); }

export class CameraSystem implements ISystem {
  readonly id = 'camera';
  /** View direction as game heading (forward = sin,0,cos); pitch positive looks down. */
  yaw = 0; pitch = 0.12; mode: CameraMode = 'third'; subject: CameraSubject | null = null;
  /** True while photo mode or a shot owns the camera. */
  free = false; shotActive = false;
  /** Set by the interior system in rooms: shoulder framing, and the eyes of the figure where even that has no space. */
  rooms = false; private auto = false; private tightT = 0; private roomK = 0;
  private ctx!: GameContext; private phys!: Physics; private inp!: Input;
  private footMode: CameraMode = 'third'; private carMode: CameraMode = 'chase';
  private dist = 3; private clear = 1; private pivotY = NaN; private fov = 55; private zoom = 1; private idle = 9; private rel = { yaw: 0, pitch: 0 };
  private pose: Pose = { pos: V(), quat: new THREE.Quaternion(), fov: 55 }; private out: Pose = { pos: V(), quat: new THREE.Quaternion(), fov: 55 };
  private off = { pos: V(), quat: new THREE.Quaternion(), fov: 0, t: 1, T: 1 }; private has = false;
  private shotCur: Shot | null = null; private shotT = 0; private vel = V(); private flyV = V(); private flyO = V(); private bob = 0; private acc = V(); private lastV = V(); private kickV = 0; private kickT = 9;
  onCut?: () => void; onMode?: (m: CameraMode) => void;

  async init(ctx: GameContext) { this.ctx = ctx; this.phys = ctx.physics as Physics; this.inp = ctx.input as Input; }

  /** Follow a new subject; blends unless the distance is a real cut. */
  setSubject(s: CameraSubject | null, blend = 0.9) {
    this.subject = s; this.pivotY = NaN; if (!s) return;
    this.setMode(s.kind === 'foot' ? this.footMode : this.carMode, blend);
    if (s.kind === 'vehicle') { this.rel.yaw = this.rel.pitch = 0; if (this.mode === 'chase' && this.behind(s) < 4.1) this.inside(blend); }
  }
  /** Free distance behind a vehicle for the chase view. */
  private behind(s: CameraSubject) { const b = s.position(V()), h = s.heading(); b.y += (s.height ?? 1.5) * 0.92; return this.phys.sweep(b, V().set(-Math.sin(h), 0.13, -Math.cos(h)).normalize(), 5.6, 0.2, GROUP.STATIC | GROUP.CAMERA_BLOCK, s.body); }
  /** In a parking bay the view from behind would show nothing but the roof: the seat of the driver until there is room. The chosen view is kept. */
  private inside(blend: number) { const keep = this.carMode; this.setMode('cockpit', blend); this.carMode = keep; this.auto = true; this.tightT = 0; }
  setMode(m: CameraMode, blend = 0.55) {
    this.auto = false; this.tightT = 0; const was = this.mode; this.mode = m; if (FOOT.includes(m)) this.footMode = m; else this.carMode = m;
    if (CAR.includes(m) && m !== was) { this.rel.yaw = this.rel.pitch = 0; }
    this.begin(blend); this.onMode?.(m);
  }
  /** Places the view behind the subject immediately (spawn, teleport). */
  snap(heading?: number) {
    if (heading !== undefined) this.yaw = heading; this.pitch = 0.12; this.pivotY = NaN; this.clear = 1; this.off.t = this.off.T; this.has = false; this.onCut?.();
  }
  /** Small impulse for landings and impacts, 0..1. */
  kick(strength: number) { this.kickV = Math.min(1, strength); this.kickT = 0; }

  /** Cutscene camera: runs until release() or the next shot. */
  play(shot: Shot) { this.shotCur = shot; this.shotT = 0; this.shotActive = true; if (shot.blend === 0) { this.off.t = this.off.T; this.has = false; this.onCut?.(); } else this.begin(shot.blend ?? 1.2); }
  /** Simple shot from a point to a target, both may move; `drift` adds calm handheld motion in metres. */
  shot(o: { pos: THREE.Vector3 | ((t: number) => THREE.Vector3); look: THREE.Vector3 | ((t: number) => THREE.Vector3); fov?: number; blend?: number; drift?: number; roll?: number }) {
    const get = (v: THREE.Vector3 | ((t: number) => THREE.Vector3), t: number) => (typeof v === 'function' ? v(t) : v), m = new THREE.Matrix4(), d = o.drift ?? 0.012;
    this.play({ blend: o.blend, update: (t, _dt, p) => {
      p.pos.copy(get(o.pos, t)); const l = get(o.look, t);
      p.pos.x += d * (Math.sin(t * 0.83) + 0.5 * Math.sin(t * 2.1 + 1)); p.pos.y += d * (Math.sin(t * 1.07 + 2) + 0.4 * Math.sin(t * 2.7));
      p.quat.setFromRotationMatrix(m.lookAt(p.pos, l, THREE.Object3D.DEFAULT_UP)); if (o.roll) p.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), o.roll)); p.fov = o.fov ?? 40;
    } });
  }
  release(blend = 1.2) { if (!this.shotCur) return; this.shotCur = null; this.shotActive = false; this.begin(blend); }

  /** Photo mode: free flight from the current pose with collision. */
  setFree(on: boolean) {
    if (on === this.free) return; this.free = on;
    if (on) { this.flyO.copy(this.out.pos); this.pose.pos.copy(this.out.pos); this.flyV.set(0, 0, 0); const d = V().set(0, 0, -1).applyQuaternion(this.out.quat); this.flyYaw = Math.atan2(d.x, d.z); this.flyPitch = -Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)); this.flyFov = this.out.fov; this.off.t = this.off.T; }
    else this.begin(0.8);
  }
  flyYaw = 0; flyPitch = 0; flyFov = 50; flyRoll = 0;

  private begin(T: number) {
    if (!this.has) return;
    this.pivot = null; this.off.T = Math.max(0.001, T); this.off.t = 0; this.pending = true;
  }
  private pending = false;
  /** The running blend goes round this point instead of straight through what stands there (the roof of a car, the figure). */
  private pivot: THREE.Vector3 | null = null; private arc = { a: 0, r: 0, y: 0, q: new THREE.Quaternion() };
  /** Call right after the change of view that should go round `p`. */
  around(p: THREE.Vector3) { if (this.off.t < this.off.T) this.pivot = p.clone(); }
  private polar(pos: THREE.Vector3, quat: THREE.Quaternion, o: { a: number; r: number; y: number; q: THREE.Quaternion }) { const d = this.pivot!, x = pos.x - d.x, z = pos.z - d.z; o.a = Math.atan2(x, z); o.r = Math.hypot(x, z); o.y = pos.y; o.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -o.a).multiply(quat); }

  /** World move direction for an input axis pair, relative to the view. */
  moveDir(x: number, y: number, out: THREE.Vector3) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return out.set(s * y - c * x, 0, c * y + s * x); }

  /** Before the fixed steps: applies look input so that movement uses the current view. */
  look(dt: number) {
    const l = this.inp.look, s = this.subject, moved = Math.abs(l.dx) + Math.abs(l.dy) > 1e-5; this.idle = moved ? 0 : this.idle + dt;
    if (this.free) { this.flyYaw -= l.dx * (this.flyFov / 55); this.flyPitch = THREE.MathUtils.clamp(this.flyPitch + l.dy * (this.flyFov / 55), -1.5, 1.5); return; }
    if (this.shotActive) return;
    if (this.inp.pressed('camera') && s) { const set = s.kind === 'foot' ? FOOT : CAR; this.setMode(set[(set.indexOf(this.mode) + 1) % set.length]); }
    if (this.inp.zoom) this.zoom = THREE.MathUtils.clamp(this.zoom * 1.1 ** this.inp.zoom, 0.6, 2.4);
    const inCar = this.mode === 'cockpit' || this.mode === 'hood';
    if (inCar) {
      this.rel.yaw = THREE.MathUtils.clamp(this.rel.yaw - l.dx, -2.4, 2.4); this.rel.pitch = THREE.MathUtils.clamp(this.rel.pitch + l.dy, -0.7, 0.8);
      const sp = s ? s.velocity(this.vel).length() : 0;
      if (this.idle > 1.2 && sp > 2) { this.rel.yaw = damp(this.rel.yaw, 0, 2.5, dt); this.rel.pitch = damp(this.rel.pitch, 0, 2.5, dt); }
      if (s) { this.yaw = s.heading() + this.rel.yaw; this.pitch = 0.1; }
      return;
    }
    this.yaw = wrap(this.yaw - l.dx); this.pitch = THREE.MathUtils.clamp(this.pitch + l.dy, this.mode === 'first' ? -1.45 : -0.95, this.mode === 'first' ? 1.45 : 1.25);
    if (!s) return;
    const v = s.velocity(this.vel), sp = Math.hypot(v.x, v.z);
    if (this.mode === 'chase' && sp > 1 && this.idle > 1) {
      // Follow the direction of travel, reversing keeps the view forward.
      const h = s.heading(), fwd = v.x * Math.sin(h) + v.z * Math.cos(h), want = fwd > -0.5 ? (sp > 6 ? h + wrap(Math.atan2(v.x, v.z) - h) * 0.35 : h) : h + Math.PI * +(sp > 2.5);
      this.yaw = wrap(this.yaw + wrap(want - this.yaw) * (1 - Math.exp(-dt * Math.min(3.2, 0.8 + sp * 0.14)))); this.pitch = damp(this.pitch, 0.13, 1.5, dt);
    } else if (this.mode !== 'first' && this.inp.lastDevice !== 'key' && sp > 0.7 && this.idle > 1.4) {
      // Thumb controls: gentle re-centring while walking.
      const d = wrap(Math.atan2(v.x, v.z) - this.yaw); if (Math.abs(d) < 2.3) this.yaw = wrap(this.yaw + d * (1 - Math.exp(-dt * 0.9))); this.pitch = damp(this.pitch, 0.12, 0.6, dt);
    }
  }

  /** After physics and animation: computes the final pose. */
  update(dt: number) {
    const p = this.pose, s = this.subject; let near = 0.2;
    if (this.free) { this.fly(dt); near = 0.1; }
    else if (this.shotCur) { this.shotT += dt; this.shotCur.update(this.shotT, dt, p); near = 0.1; }
    else if (s) near = this.follow(s, dt);
    else { p.pos.copy(this.has ? this.out.pos : V().set(0, 2, 0)); lookQuat(this.yaw, this.pitch, p.quat); p.fov = settings.value.fov; }

    // Offset blending towards moving targets.
    const o = this.off, q = this.out;
    if (this.pending) {
      this.pending = false; o.pos.copy(q.pos).sub(p.pos); o.quat.copy(q.quat).multiply(p.quat.clone().invert()); o.fov = q.fov - p.fov;
      if (this.pivot) this.polar(q.pos, q.quat, this.arc);
      if (o.pos.length() > 35) { o.t = o.T; this.onCut?.(); }
    }
    if (o.t < o.T) {
      o.t += dt; const x = Math.min(1, o.t / o.T), k = 1 - x * x * x * (x * (x * 6 - 15) + 10);
      if (this.pivot) {
        const n = { a: 0, r: 0, y: 0, q: new THREE.Quaternion() }, f = this.arc; this.polar(p.pos, p.quat, n); const a = n.a + wrap(f.a - n.a) * k, r = n.r + (f.r - n.r) * k;
        q.pos.set(this.pivot.x + Math.sin(a) * r, n.y + (f.y - n.y) * k, this.pivot.z + Math.cos(a) * r); q.quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, a).multiply(n.q.slerp(f.q, k));
      } else { q.pos.copy(p.pos).addScaledVector(o.pos, k); q.quat.identity().slerp(o.quat, k).multiply(p.quat); } q.fov = p.fov + o.fov * k;
    } else { q.pos.copy(p.pos); q.quat.copy(p.quat); q.fov = p.fov; }
    this.kickT += dt;
    if (this.kickT < 0.5) { const a = this.kickV * Math.exp(-this.kickT * 9) * Math.sin(this.kickT * 34); q.pos.y -= a * 0.05; }
    this.has = true;
    const c = this.ctx.camera; c.position.copy(q.pos); c.quaternion.copy(q.quat);
    if (Math.abs(c.fov - q.fov) > 0.01 || c.near !== near) { c.fov = q.fov; c.near = near; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }

  private follow(s: CameraSubject, dt: number): number {
    const p = this.pose, base = s.position(V()), v = s.velocity(this.vel), sp = v.length(), st = settings.value, m = this.mode;
    const a = this.lastV.clone().sub(v).multiplyScalar(dt > 0 ? -1 / dt : 0); this.lastV.copy(v); if (a.length() < 40) this.acc.lerp(a, 1 - Math.exp(-dt * 5));
    if (this.auto && m === 'cockpit' && s.kind === 'vehicle') { this.tightT = this.behind(s) > 5.3 ? this.tightT + dt : 0; if (this.tightT > 0.8) { this.setMode('chase', 1.4); this.yaw = s.heading(); this.pitch = 0.13; return this.follow(s, 0); } }
    if (m === 'cockpit' || m === 'hood') {
      const q = new THREE.Quaternion(); const f = m === 'hood' ? s.hood : s.eye;
      if (f) f.call(s, p.pos, q); else { q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, s.heading()); p.pos.copy(base).add(V().set(0.36, m === 'hood' ? 1.05 : 1.2, m === 'hood' ? 0.9 : 0.1).applyQuaternion(q)); }
      // The head yields a little to acceleration.
      const loc = this.acc.clone().applyQuaternion(q.clone().invert()); if (m === 'cockpit') p.pos.add(V().set(THREE.MathUtils.clamp(-loc.x * 0.004, -0.04, 0.04), 0, THREE.MathUtils.clamp(-loc.z * 0.005, -0.05, 0.05)).applyQuaternion(q));
      const back = this.inp.held('lookBack') ? Math.PI : 0;
      p.quat.copy(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.rel.pitch, this.rel.yaw + back, 0, 'YXZ'))).multiply(FLIP);
      p.fov = this.fov = damp(this.fov, st.fov + 5, 4, dt); return m === 'cockpit' ? 0.04 : 0.08;
    }
    const H = s.height ?? 1.75;
    if (this.auto && m === 'first' && !this.roomy(s, dt)) { /* stays with the eyes */ } else if (this.auto) { this.setMode(this.footMode, 0.7); return this.follow(s, 0); }
    if (m === 'first') {
      if (s.eye) s.eye(p.pos, new THREE.Quaternion()); else {
        p.pos.copy(base); p.pos.y += H - 0.12; this.bob += Math.hypot(v.x, v.z) * dt * 4.1; const k = Math.min(1, sp / 2) * 0.018 * st.headBob; p.pos.y += Math.sin(this.bob) * k;
      }
      lookQuat(this.yaw, this.pitch, p.quat); p.fov = this.fov = damp(this.fov, st.fov + 6, 6, dt); return 0.05;
    }
    const car = m === 'chase', sh = m === 'shoulder';
    // Vertical motion is damped on its own: kerbs and stairs do not shake the image.
    this.pivotY = Number.isNaN(this.pivotY) || Math.abs(base.y - this.pivotY) > 2.5 ? base.y : damp(this.pivotY, base.y, car ? 10 : 9, dt);
    const head = V().set(base.x, this.pivotY + (car ? (s.height ?? 1.5) * 0.92 : H * 0.86), base.z);
    const yaw = this.yaw + (this.inp.held('lookBack') ? Math.PI : 0), cp = Math.cos(this.pitch), fwd = V().set(Math.sin(yaw) * cp, -Math.sin(this.pitch), Math.cos(yaw) * cp), right = V().set(-Math.cos(yaw), 0, Math.sin(yaw));
    this.roomK = damp(this.roomK, this.rooms && !car ? 1 : 0, 3, dt); const rk = this.roomK, mix = THREE.MathUtils.lerp;
    const mask = GROUP.STATIC | GROUP.CAMERA_BLOCK, side = car ? 0 : sh ? 0.48 : mix(0.2, 0.42, rk), r = 0.2;
    // First leave the body sideways, then pull back, both against the world.
    const pv = head.clone(); if (side) { const d = this.phys.sweep(head, right, side, r, mask, s.body); pv.addScaledVector(right, Math.max(0, d - 0.02)); }
    const want = (car ? (s.length ?? 4.5) * 0.5 + 3.1 + Math.min(1.1, sp * 0.03) : sh ? 1.35 : mix(2.75, 1.75, rk) + Math.min(0.5, sp * 0.08)) * st.cameraDistance * (car || !sh ? this.zoom : 1);
    this.dist = damp(this.dist, want, 3.5, dt);
    const back = fwd.clone().negate(), free = this.phys.sweep(pv, back, this.dist, r, mask, s.body) / this.dist;
    // Shorten at once, recover slowly: no clipping and no pumping behind posts.
    this.clear = free < this.clear ? Math.max(free, damp(this.clear, free, 30, dt)) : damp(this.clear, free, 2.2, dt); if (this.clear > free + 0.02) this.clear = free + 0.02;
    // No space behind the figure: after a moment the view moves to its eyes instead of into its neck.
    if (!car && this.rooms && dt > 0) { this.tightT = this.dist * free < 0.95 ? this.tightT + dt : Math.max(0, this.tightT - dt * 2); if (this.tightT > 0.3) { const keep = this.footMode; this.setMode('first', 0.6); this.footMode = keep; this.auto = true; this.tightT = 0; } }
    p.pos.copy(pv).addScaledVector(back, Math.max(0.25, this.dist * this.clear));
    // Inertia: the camera trails acceleration by a few centimetres.
    if (dt > 0) { const g = V().set(this.acc.x, 0, this.acc.z).multiplyScalar(car ? -0.018 : -0.012).clampLength(0, car ? 0.28 : 0.1); if (this.clear > 0.95) p.pos.add(g); }
    lookQuat(yaw, this.pitch, p.quat);
    this.fov = damp(this.fov, st.fov + (car ? Math.min(11, sp * 0.26) : sh ? -6 : 7 * rk + THREE.MathUtils.clamp((sp - 2.5) * 1.1, 0, 4)), 3, dt); p.fov = this.fov;
    return car ? 0.25 : 0.15;
  }

  /** True when an automatic first-person view can return to the chosen one: outside rooms at once, in rooms after steady free space. */
  private roomy(s: CameraSubject, dt: number) {
    if (!this.rooms) return true; const b = s.position(V()); b.y += (s.height ?? 1.75) * 0.86; const back = V().set(-Math.sin(this.yaw), 0.1, -Math.cos(this.yaw)).normalize();
    this.tightT = this.phys.sweep(b, back, 2.1, 0.25, GROUP.STATIC | GROUP.CAMERA_BLOCK, s.body) > 1.95 ? this.tightT + dt : 0; if (this.tightT < 1.6) return false; this.tightT = 0; return true;
  }
  /**
   * Shot from the side for movements of the body at a fixed place (getting into a car): takes the candidate with the clearest sight.
   * Returns false when none has room; the running view stays then.
   */
  side(look: THREE.Vector3, places: THREE.Vector3[], o: { fov?: number; blend?: number; body?: RAPIER.RigidBody; min?: number } = {}): boolean {
    let best: THREE.Vector3 | null = null, bs = o.min ?? 1.7; const mask = GROUP.STATIC | GROUP.CAMERA_BLOCK | GROUP.VEHICLE;
    places.forEach((q, i) => { const d = V().copy(q).sub(look), l = d.length(); d.divideScalar(l); const c = Math.min(l, this.phys.sweep(look, d, l, 0.22, mask, o.body)) - 0.05, score = c - i * 0.12 + (c > l - 0.1 ? 0.5 : 0); if (score > bs) { bs = score; best = V().copy(look).addScaledVector(d, c); } });
    if (!best) return false; this.shot({ pos: best, look: look.clone(), fov: o.fov ?? 52, blend: o.blend ?? 1.1, drift: 0.008 }); return true;
  }
  private fly(dt: number) {
    const m = this.inp.rawMove(), p = this.pose; lookQuat(this.flyYaw, this.flyPitch, p.quat, this.flyRoll);
    const f = V().set(0, 0, -1).applyQuaternion(p.quat), r = V().set(1, 0, 0).applyQuaternion(p.quat), sp = this.inp.raw('ShiftLeft') ? 14 : 3.5;
    const want = V().addScaledVector(f, m.y).addScaledVector(r, m.x); want.y += m.up; want.clampLength(0, 1).multiplyScalar(sp);
    this.flyV.lerp(want, 1 - Math.exp(-dt * 4)); const d = this.flyV.length() * dt;
    if (d > 1e-5) { const n = this.flyV.clone().normalize(), fr = this.phys.sweep(p.pos, n, d + 0.05, 0.18, GROUP.STATIC | GROUP.CAMERA_BLOCK); p.pos.addScaledVector(n, Math.max(0, Math.min(d, fr - 0.05))); }
    // Drone range.
    const o = p.pos.clone().sub(this.flyO); if (o.length() > 120) p.pos.copy(this.flyO).add(o.setLength(120));
    p.fov = this.flyFov;
  }
}
