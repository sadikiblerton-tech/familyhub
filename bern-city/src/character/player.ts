// The player's body: capsule movement with acceleration, turning inertia, steps, slopes and jumping; drives the rig and the camera.
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { GROUP, type GameContext, type ISystem, type Surface } from '../core/types';
import { groups, type Physics } from '../physics/physics';
import type { CameraSubject, CameraSystem } from '../render/camera';
import type { CharacterRig } from './rig';
import type { CharacterLibrary } from './library';
import { clamp, damp, wrap } from './mathx';

export const SPEED = { walk: 1.45, brisk: 1.95, run: 4.6, sprint: 6.2, crouch: 0.9 };
const R = 0.27, H = 0.60, CENTER = R + H;

export class PlayerController implements ISystem {
  readonly id = 'player'; rig!: CharacterRig; body!: RAPIER.RigidBody; collider!: RAPIER.Collider;
  /** Ground point, last fixed step. Read `rig.object.position` for the smooth render position. */
  readonly position = new THREE.Vector3(0, 0, 0); readonly velocity = new THREE.Vector3(); heading = 0; grounded = true; surface: Surface = 'asphalt';
  /** False while seated, in a cutscene or in a vehicle: no input, no collision, the owner places `rig.object` itself. */
  enabled = true;
  /** Reduces the maximum speed (carrying, interiors). */
  speedLimit = Infinity; subject!: CameraSubject;
  /** Scripted walking: world target; resolves through `walkTo`. */
  /** Called every frame before the rig is solved while an interaction owns the body (vehicle entry, driving); cars have already been moved for this frame. */
  puppet: ((dt: number) => void) | null = null;
  /** First-person head hiding for other owners of the camera (cockpit view). */
  hideHead = false;
  private goal: { p: THREE.Vector3; speed: number; heading?: number; stop: number; done: (ok: boolean) => void; t: number; /** Closest distance so far and the time since it last shrank. */ best: number; idle: number } | null = null;
  private ctx!: GameContext; private phys!: Physics; private ctl!: RAPIER.KinematicCharacterController; private prev = new THREE.Vector3(); private prevH = 0; private vy = 0; private air = 0; private coyote = 0; private jumpT = -1; private smoothY = NaN; private slope = 0; private stamina = 1; private want = new THREE.Vector3(); private v = new THREE.Vector3(); private lastInput = 9;
  constructor(private lib: () => CharacterLibrary) {}

  async init(ctx: GameContext, progress?: (f: number, label: string) => void) {
    this.ctx = ctx; this.phys = ctx.physics as Physics; progress?.(0.3, 'Spielfigur'); this.rig = await this.lib().create('player', { seed: 7 }); ctx.scene.add(this.rig.object);
    const P = this.phys, K = P.R; this.body = P.world.createRigidBody(K.RigidBodyDesc.kinematicPositionBased().setTranslation(0, CENTER, 0)); this.collider = P.world.createCollider(K.ColliderDesc.capsule(H, R).setCollisionGroups(groups(GROUP.PLAYER)), this.body);
    const c = this.ctl = P.world.createCharacterController(0.02); c.enableAutostep(0.34, 0.14, false); c.enableSnapToGround(0.32); c.setMaxSlopeClimbAngle(0.87); c.setMinSlopeSlideAngle(0.95); c.setApplyImpulsesToDynamicBodies(true); c.setCharacterMass(75);
    this.rig.onStep = (x, y, z, _s, v) => { const g = P.groundAt(x, z, y + 0.3, 1); this.surface = g?.surface ?? this.surface; ctx.audio.play('footstep_' + this.surface, new THREE.Vector3(x, y, z), clamp(0.25 + v * 0.14, 0.2, 1), 0.94 + 0.12 * Math.random()); };
    this.subject = { kind: 'foot', height: this.rig.height, body: this.body, position: (o) => { o.copy(this.rig.object.position); if (this.hidden) { o.x += Math.sin(this.heading) * 0.13; o.z += Math.cos(this.heading) * 0.13; } return o; }, // the eyes sit in front of the neck
      heading: () => this.heading, velocity: (o) => o.copy(this.velocity) };
    const g = P.groundAt(0, 0, 400, 900); this.teleport(new THREE.Vector3(0, g?.y ?? 0, 0), 0); this.camera?.setSubject(this.subject, 0); progress?.(1, 'Spielfigur');
  }
  private get camera() { return this.ctx.systems.get('camera') as CameraSystem | undefined; }

  /** Moves the player at once; y is the ground height. */
  teleport(p: THREE.Vector3, heading = this.heading, snapCamera = true) {
    this.position.copy(p); this.prev.copy(p); this.heading = this.prevH = heading; this.velocity.set(0, 0, 0); this.vy = 0; this.smoothY = p.y; this.grounded = true; this.slope = 0; this.cancelWalk();
    this.body.setTranslation({ x: p.x, y: p.y + CENTER, z: p.z }, true); this.body.setNextKinematicTranslation({ x: p.x, y: p.y + CENTER, z: p.z }); this.phys.resetInterpolation(this.body);
    const o = this.rig.object; o.position.copy(p); o.rotation.y = heading; this.rig.locomotion({ velocity: this.velocity, heading, grounded: true, crouch: 0 }, 1); this.rig.resetFeet(); if (snapCamera && this.camera?.subject === this.subject) this.camera.snap(heading);
  }
  /** Hands the body over to an interaction (sitting, driving) or takes it back at the rig's present place. */
  setEnabled(on: boolean) {
    if (on === this.enabled) return; this.enabled = on; this.collider.setEnabled(on); this.velocity.set(0, 0, 0); this.cancelWalk();
    if (on) { const o = this.rig.object, g = this.phys.groundAt(o.position.x, o.position.z, o.position.y + 0.6, 3); this.teleport(new THREE.Vector3(o.position.x, g?.y ?? o.position.y, o.position.z), o.rotation.y, false); }
  }
  /** Walks to a point and turns to `heading`; resolves true on arrival, false when blocked or cancelled. */
  walkTo(p: THREE.Vector3, opts: { heading?: number; speed?: number; stop?: number } = {}): Promise<boolean> { this.cancelWalk(); return new Promise((done) => { this.goal = { p: p.clone(), speed: opts.speed ?? 1.25, heading: opts.heading, stop: opts.stop ?? 0.05, done, t: 0, best: Infinity, idle: 0 }; }); }
  cancelWalk() { const g = this.goal; this.goal = null; g?.done(false); }

  fixedUpdate(dt: number) {
    if (!this.enabled) return; const i = this.ctx.input, cam = this.camera, w = this.want.set(0, 0, 0), foot = i.mode === 'foot'; let face = NaN, max = SPEED.walk, crouch = false;
    const mx = foot ? i.move.x : 0, my = foot ? i.move.y : 0, mag = Math.min(1, Math.hypot(mx, my)); this.lastInput = mag > 0.05 ? 0 : this.lastInput + dt;
    if (this.goal && mag > 0.4) this.cancelWalk();
    if (this.goal) {
      const g = this.goal, dx = g.p.x - this.position.x, dz = g.p.z - this.position.z, d = Math.hypot(dx, dz); g.t += dt;
      if (d > g.stop) { const s = Math.min(g.speed, Math.max(0.28, Math.sqrt(2 * 1.6 * d))); w.set(dx / d * s, 0, dz / d * s); max = g.speed; if (d < 0.35 && g.heading !== undefined) face = g.heading; }
      else { face = g.heading ?? this.heading; if (Math.abs(wrap(face - this.heading)) < 0.05 && this.velocity.length() < 0.12) { this.goal = null; g.done(true); } }
      // something stands in the way: better an answer after two seconds than steps on the spot
      if (d < g.best - 0.03 || d <= g.stop) { g.best = d; g.idle = 0; } else g.idle += dt;
      if (this.goal && (g.idle > 2 || g.t > 12 + d * 3)) { this.goal = null; g.done(false); }
    } else if (mag > 0.05 && cam) {
      const run = i.held('sprint') && this.stamina > 0.02, lim = Math.min(this.speedLimit, 99); crouch = i.held('crouch'); max = crouch ? SPEED.crouch : run ? (this.runT > 1.2 ? SPEED.sprint : SPEED.run) : mag > 0.97 && i.isTouch ? SPEED.brisk : SPEED.walk; max = Math.min(max, lim); this.runT = run ? this.runT + dt : 0;
      cam.moveDir(mx / mag, my / mag, w); w.multiplyScalar(max * (run ? 1 : 0.35 + 0.65 * mag)); if (cam.mode === 'first') face = cam.yaw;
      // sideways and backwards steps are slower
      if (!Number.isNaN(face)) { const f = (Math.sin(face) * w.x + Math.cos(face) * w.z) / (w.length() || 1); if (f < 0.5) { const cap = f < -0.5 ? 1.15 : 1.05; if (w.length() > cap) w.setLength(cap); } }
    } else if (cam?.mode === 'first' && foot) { face = cam.yaw; this.runT = 0; } else this.runT = 0;
    const sprinting = this.velocity.length() > 5; this.stamina = clamp(this.stamina + (sprinting ? -dt / 22 : dt / 14), 0, 1);
    // ---- turning: fast at a standstill, wide curves at speed
    const sp = Math.hypot(this.velocity.x, this.velocity.z), ws = Math.hypot(w.x, w.z); if (Number.isNaN(face) && ws > 0.05) face = Math.atan2(w.x, w.z); let err = 0;
    if (!Number.isNaN(face)) { err = wrap(face - this.heading); const rate = sp < 0.3 ? 5.2 : sp < 2.2 ? 6.0 : 7.5 / Math.sqrt(sp), t = clamp(err * 7.5, -rate, rate); this.turn = damp(this.turn, t, 0.055, dt); this.heading = wrap(this.heading + this.turn * dt); } else { this.turn = damp(this.turn, 0, 0.05, dt); this.heading = wrap(this.heading + this.turn * dt); }
    // turning on the spot first when the direction is far off, then accelerating along the facing direction
    const strafing = cam?.mode === 'first' || (this.goal && ws < 0.8), v = this.v.copy(w); if (!strafing && ws > 0.05) { const al = Math.max(0, Math.cos(err)), h = this.heading; const k = sp < 0.4 ? al ** 2 : 0.25 + 0.75 * al; v.set(Math.sin(h) * ws * k, 0, Math.cos(h) * ws * k); }
    const dx = v.x - this.velocity.x, dz = v.z - this.velocity.z, dl = Math.hypot(dx, dz), up = Math.hypot(v.x, v.z) > sp, acc = !this.grounded ? 1.2 : up ? (ws > 2.3 ? 5.2 : 3.6) : ws > 0.1 ? 5.5 : sp > 2.5 ? 6.5 : 4.4, a = Math.min(dl, acc * dt); if (dl > 1e-6) { this.velocity.x += dx / dl * a; this.velocity.z += dz / dl * a; }
    // ---- jump with a short wind-up
    if (foot && i.pressed('jump') && this.grounded && this.jumpT < 0 && !this.goal) this.jumpT = 0;
    if (this.jumpT >= 0) { this.jumpT += dt; if (this.jumpT > 0.11) { this.jumpT = -1; if (this.coyote < 0.1) { this.vy = 3.05; this.grounded = false; this.air = 0.05; } } }
    this.vy = Math.max(-38, this.vy - 9.81 * dt); this.crouching = damp(this.crouching, crouch ? 1 : this.jumpT >= 0 ? 0.55 : 0, this.jumpT >= 0 ? 0.05 : 0.12, dt);
    const jumping = this.vy > 0.4; if (jumping) this.ctl.disableSnapToGround(); else this.ctl.enableSnapToGround(0.32);
    const { move: m, grounded } = this.phys.moveCharacter(this.ctl, this.collider, { x: this.velocity.x * dt, y: this.vy * dt, z: this.velocity.z * dt }, groups(0xffff, GROUP.STATIC | GROUP.VEHICLE | GROUP.DOOR | GROUP.NPC)); const t = this.body.translation(); this.prev.copy(this.position); this.prevH = this.heading;
    this.position.set(t.x + m.x, t.y + m.y - CENTER, t.z + m.z); this.body.setNextKinematicTranslation({ x: this.position.x, y: this.position.y + CENTER, z: this.position.z });
    // blocked by a wall: the animation must not walk on the spot
    const rx = m.x / dt, rz = m.z / dt, got = Math.hypot(rx, rz), now = Math.hypot(this.velocity.x, this.velocity.z); if (now > 0.3 && got < now * 0.85) { const k = Math.max(0.0, got / now); this.velocity.x += (rx - this.velocity.x) * 0.5; this.velocity.z += (rz - this.velocity.z) * 0.5; void k; }
    if (grounded && !jumping) { if (!this.grounded) this.land(-this.vy); this.air = 0; this.coyote = 0; this.grounded = true; this.vy = Math.max(this.vy, -1.5); } else { this.air += dt; this.coyote += dt; if (this.air > 0.14 || jumping) this.grounded = false; if (m.y > -1e-4 && this.vy < -3 && this.air > 0.3) this.vy = -1; }
    const hs = Math.hypot(m.x, m.z); if (this.grounded && hs > 0.002) this.slope = damp(this.slope, clamp(m.y / hs, -1.2, 1.2), 0.30, dt); else this.slope = damp(this.slope, 0, 0.3, dt);
    if (this.position.y < -200) { const g = this.phys.groundAt(this.position.x, this.position.z, 500, 1000); if (g) this.teleport(new THREE.Vector3(this.position.x, g.y, this.position.z)); }
  }
  private turn = 0; private runT = 0; private crouching = 0;
  private land(v: number) { if (v > 2.2) this.camera?.kick(clamp((v - 2) / 8, 0, 1)); if (v > 5.5) void this.rig.play('land', { fade: 0.06 }); }

  update(dt: number) {
    const o = this.rig.object, a = this.phys.alpha; if (this.enabled) {
      o.position.lerpVectors(this.prev, this.position, a); const y = o.position.y; // the capsule climbs steps abruptly, the body does not
      if (!(Math.abs(y - this.smoothY) < 1)) this.smoothY = y; this.smoothY = this.grounded ? damp(this.smoothY, y, 0.075, dt) : y + (this.smoothY - y) * Math.exp(-dt / 0.05); o.position.y = this.smoothY;
      this.v.copy(this.velocity); this.v.y = this.vy; this.rig.locomotion({ velocity: this.v, heading: this.prevH + wrap(this.heading - this.prevH) * a, grounded: this.grounded, crouch: this.crouching, slope: Math.abs(this.slope) > 0.22 ? this.slope : 0 }, dt);
    }
    if (!this.enabled) this.puppet?.(dt); this.rig.update(dt); const first = this.hideHead || this.camera?.mode === 'first' && this.camera.subject === this.subject && !this.camera.shotActive && !this.camera.free; if (first !== this.hidden) { this.hidden = first; this.rig.bone('neck_01').scale.setScalar(first ? 0.001 : 1); o.getObjectByName('hair')!.visible = !first; /* the head shrinks into the collar; hands and clothes stay visible */ }
  }
  private hidden = false;
  serialize() { return { p: this.rig.object.position.toArray(), h: this.heading }; }
  deserialize(d: unknown) { const q = d as { p?: number[]; h?: number }; if (!q?.p || q.p.some((x) => !Number.isFinite(x))) return; const g = this.phys.groundAt(q.p[0], q.p[2], q.p[1] + 1, 50); this.teleport(new THREE.Vector3(q.p[0], g?.y ?? q.p[1], q.p[2]), q.h ?? 0); }
  dispose() { this.ctx.scene.remove(this.rig.object); this.rig.dispose(); this.phys.world.removeRigidBody(this.body); }
}
