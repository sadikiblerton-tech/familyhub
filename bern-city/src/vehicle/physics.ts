// Raycast vehicle on a Rapier rigid body. No three.js or DOM dependency, so it runs in node tests.
// Model: 4 rays with spring/damper/anti-roll bars, combined-slip tyre curve, wheel spin integrated in
// implicit sub-steps, hybrid drivetrain with automatic gearbox, ABS, traction control and ESC.
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Surface } from '../core/types';
import { GRIP, type CarSpec } from './specs.ts';

export interface GroundHit { distance: number; nx: number; ny: number; nz: number; surface: Surface }
export type GroundQuery = (x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, self: RAPIER.RigidBody) => GroundHit | null;
export interface Wheel {
  x: number; z: number; steer: number; omega: number; angle: number; compression: number; lastComp: number; load: number; contact: boolean; surface: Surface;
  slipRatio: number; slipAngle: number; slip: number; abs: number; brake: number; bx: number; by: number; fx: number; fy: number;
  /** Contact point in world space and suspension offset of the hub in model space (up positive). */
  cx: number; cy: number; cz: number; lift: number;
}
type V = { x: number; y: number; z: number };
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const rotate = (q: { x: number; y: number; z: number; w: number }, v: V): V => {
  const t = { x: 2 * (q.y * v.z - q.z * v.y), y: 2 * (q.z * v.x - q.x * v.z), z: 2 * (q.x * v.y - q.y * v.x) };
  return { x: v.x + q.w * t.x + q.y * t.z - q.z * t.y, y: v.y + q.w * t.y + q.z * t.x - q.x * t.z, z: v.z + q.w * t.z + q.x * t.y - q.y * t.x };
};
/** Normalised tyre curve: 1 at s=1, falling to about 0.8 when sliding. */
const curve = (s: number) => Math.sin(1.55 * Math.atan(1.55 * s - .25 * (1.55 * s - Math.atan(1.55 * s)))) * 1.004;
const KP = .095, AP = .135;              // slip ratio / slip angle (rad) at peak grip
const SUB = 12;
const G = 9.81;

export class CarPhysics {
  readonly body: RAPIER.RigidBody; readonly collider: RAPIER.Collider;
  wheels: Wheel[] = [];
  controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, reverse: false as boolean | undefined };
  /** Forward speed (m/s, signed), lateral speed, yaw rate, accelerations in car axes (m/s2). */
  speed = 0; lateral = 0; yawRate = 0; ax = 0; ay = 0;
  rpm = 0; gear = 1; engineOn = false; shifting = 0; engineLoad = 0; evMode = true; regen = 0; battery = .6;
  steerAngle = 0; absActive = false; tcsActive = false; escActive = false; assists = true;
  /** Environment, written by the vehicle system. */
  wetness = 0; snow = 0;
  private throttleF = 0; private tcs = 1; private shiftTimer = 0; private escBrake = [0, 0, 0, 0]; private lastV = { f: 0, l: 0 }; private kSpring: number[] = []; private cDamp: number[] = []; private fStatic: number[] = []; private noise = 0; private sleepT = 0;

  constructor(R: typeof RAPIER, world: RAPIER.World, readonly spec: CarSpec, private ground: GroundQuery, groups?: number) {
    const s = spec, I = s.inertia;
    this.body = world.createRigidBody(R.RigidBodyDesc.dynamic().setAdditionalMassProperties(s.mass, { x: 0, y: s.cg.y, z: s.cg.z }, { x: I[0], y: I[1], z: I[2] }, { x: 0, y: 0, z: 0, w: 1 }).setLinearDamping(0).setAngularDamping(.05).setCcdEnabled(true));
    const pts = new Float32Array(s.hull.flat()); const desc = (R.ColliderDesc.convexHull(pts) ?? R.ColliderDesc.cuboid(s.width / 2, s.height / 2, s.length / 2)).setDensity(0).setFriction(.35).setRestitution(.12);
    if (groups !== undefined) desc.setCollisionGroups(groups);
    this.collider = world.createCollider(desc, this.body);
    const wb = s.zf - s.zr, mf = s.mass * (s.cg.z - s.zr) / wb / 2, mr = s.mass * (s.zf - s.cg.z) / wb / 2;
    for (const [x, z, m, f] of [[1, s.zf, mf, s.susp.fFront], [-1, s.zf, mf, s.susp.fFront], [1, s.zr, mr, s.susp.fRear], [-1, s.zr, mr, s.susp.fRear]] as const) {
      const w = 2 * Math.PI * f; this.kSpring.push(m * w * w); this.cDamp.push(2 * s.susp.zeta * m * w); this.fStatic.push(m * G);
      this.wheels.push({ x: x * s.track, z, steer: 0, omega: 0, angle: 0, compression: 0, lastComp: 0, load: m * G, contact: false, surface: 'asphalt', slipRatio: 0, slipAngle: 0, slip: 0, abs: 1, brake: 0, bx: 0, by: 0, fx: 0, fy: 0, cx: 0, cy: 0, cz: 0, lift: 0 });
    }
  }
  place(x: number, y: number, z: number, h: number): void {
    const b = this.body; b.setTranslation({ x, y, z }, true); b.setRotation({ x: 0, y: Math.sin(h / 2), z: 0, w: Math.cos(h / 2) }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of this.wheels) { w.omega = 0; w.bx = w.by = 0; w.compression = w.lastComp = 0; w.lift = 0; }
    this.lastV = { f: 0, l: 0 }; this.speed = 0;
  }
  private torqueAt(rpm: number): number { const c = this.spec.engine.curve; if (rpm <= c[0][0]) return c[0][1]; for (let i = 1; i < c.length; i++) if (rpm <= c[i][0]) { const t = (rpm - c[i - 1][0]) / (c[i][0] - c[i - 1][0]); return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t; } return 0; }
  ratio(): number { const s = this.spec; return this.gear === 0 ? 0 : (this.gear < 0 ? -s.reverse : s.gears[this.gear - 1]) * s.final; }

  /** Drive torque at the axle for the current speed; also updates gear, rpm and hybrid state. */
  private drivetrain(dt: number, wheelOmega: number): number {
    const s = this.spec, e = s.engine, c = this.controls, v = this.speed;
    this.throttleF += clamp(c.throttle - this.throttleF, -dt * 8, dt * 4.5);
    const want = c.reverse ? -1 : 1;
    if (want < 0 && this.gear > 0 && v < 1) this.gear = -1; else if (want > 0 && this.gear < 0 && v > -1) this.gear = 1;
    if (!this.engineOn) { this.rpm *= Math.exp(-dt * 6); if (this.rpm < 20) this.rpm = 0; this.engineLoad = 0; return 0; }
    const toRpm = 60 / (2 * Math.PI), rw = Math.abs(wheelOmega);
    this.shiftTimer = Math.max(0, this.shiftTimer - dt); this.shifting = Math.max(0, this.shifting - dt);
    if (this.gear > 0 && this.shiftTimer === 0) {
      const thr = this.throttleF, r = rw * this.ratio() * toRpm, up = e.idle + (s.shiftUp - e.idle) * (.26 + .74 * thr * thr), top = s.gears.length;
      if (r > up && this.gear < top && !this.tcsActive) { this.gear++; this.shiftTimer = .55; this.shifting = .16; }
      else if (this.gear > 1) { const rd = r * s.gears[this.gear - 2] / s.gears[this.gear - 1]; if (rd < up * (thr > .75 ? .86 : .62) && rd < s.shiftUp * .93) { this.gear--; this.shiftTimer = .45; this.shifting = .12; } }
    }
    const rpmWheel = rw * Math.abs(this.ratio()) * toRpm, hybrid = e.emTorque > 0;
    if (hybrid) { const wantIce = this.throttleF > .34 || Math.abs(v) > 15 || this.battery < .25; if (wantIce) this.evMode = false; else if (this.throttleF < .22 && Math.abs(v) < 12.5) this.evMode = true; } else this.evMode = false;
    const target = this.evMode ? 0 : clamp(Math.max(rpmWheel, e.idle + this.throttleF * (Math.abs(v) < 4 ? 1500 : 250)), e.idle, e.max); this.rpm += (target - this.rpm) * (1 - Math.exp(-dt * (this.shifting > 0 ? 14 : 11)));
    let T = 0; const thr = this.throttleF * this.tcs, gr = this.ratio();
    if (!this.evMode && this.shifting <= 0 && rpmWheel < e.max) T += this.torqueAt(Math.max(this.rpm, e.idle)) * gr * .93;
    if (hybrid) { const wr = Math.max(rw, .5), em = Math.min(e.emTorque * 8.2, e.emPower / wr) * Math.sign(gr); T += em; }
    const cap = e.cap / Math.max(rw, .5); T = clamp(T, -cap, cap) * thr; this.engineLoad = thr;
    if (!this.evMode && Math.abs(v) < 2.2 && c.brake < .05 && thr < .05 && !c.handbrake) T += (gr > 0 ? 1 : -1) * s.mass * .32 * s.radius;   // creep
    else if (this.evMode && Math.abs(v) < 1.9 && c.brake < .05 && thr < .05 && !c.handbrake) T += (gr > 0 ? 1 : -1) * s.mass * .30 * s.radius;
    // engine braking / recuperation when coasting, blended recuperation under braking
    this.regen = 0;
    if (thr < .04 && Math.abs(v) > 1.5) { const dec = (hybrid ? .55 : .35) + (hybrid ? Math.min(c.brake * 2, 1) * .9 : 0); T -= Math.sign(v) * s.mass * dec * s.radius; if (hybrid) { this.regen = dec; this.battery = Math.min(.8, this.battery + dt * .0006 * dec); } } else if (hybrid) this.battery = Math.max(.2, this.battery - dt * thr * (this.evMode ? .0016 : .0005));
    return T;
  }

  step(dt: number): void {
    const s = this.spec, b = this.body, c = this.controls; if (!b.isDynamic()) return;
    const q = b.rotation(), p = b.translation(), v = b.linvel(), w = b.angvel(), right = rotate(q, { x: -1, y: 0, z: 0 }), up = rotate(q, { x: 0, y: 1, z: 0 }), fwd = rotate(q, { x: 0, y: 0, z: 1 }), com = b.worldCom();
    const idle = c.throttle < .01 && (c.handbrake || c.brake > .02 || !this.engineOn) && dot(v, v) < 1e-4 && dot(w, w) < 1e-4;
    this.sleepT = idle ? this.sleepT + dt : 0; if (this.sleepT > 1.5) { b.resetForces(false); b.resetTorques(false); if (!b.isSleeping()) b.sleep(); this.shutdown(dt); return; }
    if (b.isSleeping()) b.wakeUp(); b.resetForces(false); b.resetTorques(false);
    const vf = dot(v, fwd), vl = -dot(v, right); this.yawRate = dot(w, up);
    this.ax += ((vf - this.lastV.f) / dt - this.ax) * .2; this.ay += ((vl - this.lastV.l) / dt + this.yawRate * vf - this.ay) * .2; this.lastV = { f: vf, l: vl }; this.speed = vf; this.lateral = vl;
    const av = Math.abs(vf), wb = s.zf - s.zr, gripNow = this.wheels.reduce((a, k) => a + this.mu(k.surface, av), 0) / 4;
    // ---- steering: reach limited by available lateral grip, rate limited like human hands on the wheel
    const lim = Math.min(s.steerMax, Math.atan(wb * gripNow * G * .92 / Math.max(av * av, 1)) + .055), target = -clamp(c.steer, -1, 1) * lim, rate = (1.5 - Math.min(av / 50, .8)) * dt;     // steer>0 = right = negative yaw
    this.steerAngle += clamp(target - this.steerAngle, -rate, rate);
    const t = Math.tan(this.steerAngle), ack = (x: number) => Math.abs(t) < 1e-5 ? 0 : Math.atan(wb / (wb / t - x));
    // ---- ESC: compare yaw rate with a linear single-track reference
    this.escActive = false; this.escBrake.fill(0); let cut = 1;
    if (this.assists && av > 6 && vf > 0) {
      const ref = clamp(vf * this.steerAngle / (wb + .0026 * wb * vf * vf), -gripNow * G * .95 / av, gripNow * G * .95 / av), err = this.yawRate - ref, beta = Math.atan2(vl, av);
      if (Math.abs(err) > .09 + .6 / av || Math.abs(beta) > .12) {
        const over = Math.sign(this.yawRate) * err > 0 || Math.abs(beta) > .12, k = clamp((Math.abs(err) - .05) * 4 + Math.max(0, Math.abs(beta) - .1) * 6, 0, 1); this.escActive = true; cut = 1 - .8 * k;
        const turn = Math.sign(this.yawRate) || 1; if (over) this.escBrake[turn > 0 ? 1 : 0] = k * .55; else this.escBrake[turn > 0 ? 2 : 3] = k * .30;
      }
    }
    // ---- suspension
    const H = .42, hit: (GroundHit | null)[] = []; this.noise += av * dt;
    for (let i = 0; i < 4; i++) {
      const k = this.wheels[i], o = rotate(q, { x: k.x, y: s.radius + H, z: k.z }), g = this.ground(p.x + o.x, p.y + o.y, p.z + o.z, -up.x, -up.y, -up.z, H + s.radius + s.susp.travel + .03, b); hit.push(g && g.nx * up.x + g.ny * up.y + g.nz * up.z > .35 ? g : null);
      k.lastComp = k.compression; const h = hit[i];
      if (h) { const rg = GRIP[h.surface].rough; k.compression = Math.min(H + s.radius - h.distance + (rg > .001 ? rg * (Math.sin(this.noise * 9.1 + i * 2.1 + k.z) + .6 * Math.sin(this.noise * 23.7 + i * 1.3)) * Math.min(1, av / 3) : 0), s.susp.travel + .05); k.surface = h.surface; k.cx = p.x + o.x - up.x * h.distance; k.cy = p.y + o.y - up.y * h.distance; k.cz = p.z + o.z - up.z * h.distance; }
      else k.compression += (-s.susp.travel - k.compression) * Math.min(1, dt * 12);
      k.contact = !!h && k.compression > -s.susp.travel; k.lift = clamp(k.compression, -s.susp.travel, s.susp.travel + .03);
    }
    for (let i = 0; i < 4; i++) {
      const k = this.wheels[i], o = this.wheels[i ^ 1]; if (!k.contact) { k.load = 0; continue; }
      const vel = clamp((k.compression - k.lastComp) / dt, -2.5, 2.5); let F = this.fStatic[i] + this.kSpring[i] * k.compression + this.cDamp[i] * (vel > 0 ? .8 : 1.25) * vel + (i < 2 ? s.susp.arbF : s.susp.arbR) * (k.compression - o.compression);
      if (k.compression > s.susp.travel * .75) F += this.kSpring[i] * 9 * (k.compression - s.susp.travel * .75); k.load = clamp(F, 0, this.fStatic[i] * 4);
    }
    // ---- wheels: velocities, drive, brake, tyre forces
    const driven = s.drive === 'fwd' ? [0, 1] : s.drive === 'rwd' ? [2, 3] : [0, 1, 2, 3], om = driven.reduce((a, i) => a + this.wheels[i].omega, 0) / driven.length, T = this.drivetrain(dt, om) * cut / driven.length;
    let braking = clamp(c.brake, 0, 1), slipMax = 0; this.absActive = false; const hb = c.handbrake || !this.engineOn && av < .3;
    const Iw = (s.radius * s.radius) * (s.mass > 5000 ? 70 : 11), Id = Iw + (driven.length ? .12 * Math.min(this.ratio() ** 2, 120) / driven.length : 0), h = dt / SUB, mw = s.mass / 4;
    for (let i = 0; i < 4; i++) {
      const k = this.wheels[i], hh = hit[i]; k.steer = i < 2 ? ack(k.x) : 0;
      const isD = driven.includes(i), I = isD ? Id : Iw, Tb0 = (i < 2 ? s.brakeFront : 1 - s.brakeFront) * s.brakeMax / 2 * s.radius * braking + this.escBrake[i] * s.brakeMax * .5 * s.radius + (hb && i > 1 ? s.mass * 3.4 * s.radius : 0);
      let vx = 0, vy = 0, f = fwd, l: V = { x: -right.x, y: -right.y, z: -right.z }, n = up, mu = 0;
      if (k.contact && hh) {
        n = { x: hh.nx, y: hh.ny, z: hh.nz }; const fs = rotate(q, { x: Math.sin(k.steer), y: 0, z: Math.cos(k.steer) }), d = dot(fs, n); f = { x: fs.x - n.x * d, y: fs.y - n.y * d, z: fs.z - n.z * d }; const m = Math.hypot(f.x, f.y, f.z) || 1; f = { x: f.x / m, y: f.y / m, z: f.z / m }; l = cross(n, f);
        const r = { x: k.cx - com.x, y: k.cy - com.y, z: k.cz - com.z }, wr = cross(w, r), vc = { x: v.x + wr.x, y: v.y + wr.y, z: v.z + wr.z }; vx = dot(vc, f); vy = dot(vc, l);
        const lr = k.load / this.fStatic[i]; mu = this.mu(k.surface, av) * s.mu * (1 - .055 * (lr - 1));          // degressive load sensitivity
      }
      const avx = Math.abs(vx), low = clamp(1 - avx / 1.2, 0, 1), v0 = Math.max(avx, 2.2); let Fx = 0, Fy = 0, sumX = 0, sumY = 0;
      const sy = Math.atan2(vy, v0) / AP, cap = mu * k.load;
      for (let j = 0; j < SUB; j++) {
        const sx = (k.omega * s.radius - vx) / v0 / KP, S = Math.hypot(sx, sy) + 1e-6, m = cap * curve(S) / S; Fx = m * sx; Fy = -m * sy;
        const dF = cap * (S < 1 ? 1.9 : 1 / S) / (v0 * KP) * s.radius;                                  // dFx/domega for the implicit solve
        if (this.assists && Tb0 > 0 && av > 1.6) { if (sx < -1.15) k.abs = Math.max(.04, k.abs - h * 24); else k.abs = Math.min(1, k.abs + h * (sx > -.75 ? 14 : 5)); } else k.abs = 1;
        const lock = hb && i > 1, Tb = lock ? Tb0 : Tb0 * k.abs; let o = (k.omega * I + h * (((isD ? T : 0)) - Fx * s.radius + dF * s.radius * k.omega)) / (I + h * dF * s.radius); const db = h * Tb / (I + h * dF * s.radius); o = Math.abs(o) <= db ? 0 : o - Math.sign(o) * db; k.omega = o; sumX += Fx; sumY += Fy;
      }
      if (k.abs < .97 && Tb0 > 0) this.absActive = true;
      Fx = sumX / SUB; Fy = sumY / SUB;
      // never more lateral force than needed to stop the sideways motion within a step (keeps 60 Hz stable)
      const need = Math.abs(vy) * mw / dt * .55; Fy = clamp(Fy, -need, need);
      if (low > 0 && k.contact) {                                                                   // stiction: bristle spring for standstill on slopes
        const Kb = mw * 90, Cb = mw * 14, held = Tb0 > 0 && Math.abs(k.omega) < 1e-3; k.by = clamp(k.by + vy * dt, -.06, .06); let y = -Kb * k.by - Cb * vy; const lc = cap * .95; if (Math.abs(y) > lc) { y = Math.sign(y) * lc; k.by = clamp(-(y + Cb * vy) / Kb, -.06, .06); } Fy = Fy * (1 - low) + y * low;
        if (held) { k.bx = clamp(k.bx + vx * dt, -.09, .09); let x = -Kb * k.bx - Cb * vx; const bc = Math.min(lc, Tb0 / s.radius); if (Math.abs(x) > bc) { x = Math.sign(x) * bc; k.bx = clamp(-(x + Cb * vx) / Kb, -.09, .09); } Fx = Fx * (1 - low) + x * low; } else k.bx = 0;
      } else { k.bx = 0; k.by = 0; }
      if (k.contact) Fx -= clamp(vx * 4, -1, 1) * k.load * s.roll * GRIP[k.surface].roll * (1 + this.snow);
      k.fx = Fx; k.fy = Fy; k.slipRatio = (k.omega * s.radius - vx) / v0; k.slipAngle = sy * AP; k.slip = avx > .8 || Math.abs(k.omega) > 4 ? Math.hypot(k.slipRatio / KP, sy) : 0; k.brake = Tb0; if (isD) slipMax = Math.max(slipMax, k.slipRatio * Math.sign(this.ratio() || 1));
      k.angle = (k.angle + k.omega * dt) % (Math.PI * 200);
      if (!k.contact) continue;
      const P = { x: k.cx, y: k.cy, z: k.cz }; b.addForceAtPoint({ x: n.x * k.load + f.x * Fx, y: n.y * k.load + f.y * Fx, z: n.z * k.load + f.z * Fx }, P, true);
      const rc = s.cg.y * .10; b.addForceAtPoint({ x: l.x * Fy, y: l.y * Fy, z: l.z * Fy }, { x: P.x + up.x * rc, y: P.y + up.y * rc, z: P.z + up.z * rc }, true);   // roll centre above ground
    }
    this.tcsActive = this.assists && slipMax > KP * 1.05 && this.controls.throttle > .05; this.tcs = this.tcsActive ? Math.max(.12, this.tcs - dt * 9 * Math.min(1, slipMax / KP - 1 + .3)) : Math.min(1, this.tcs + dt * 1.9);
    // ---- aerodynamics
    const sp = Math.hypot(v.x, v.y, v.z), D = .5 * 1.2 * s.cda * sp; b.addForce({ x: -v.x * D, y: -v.y * D, z: -v.z * D }, true);
  }
  private shutdown(dt: number): void { this.ax *= .9; this.ay *= .9; this.speed = 0; for (const k of this.wheels) { k.omega = 0; k.slip = 0; } this.drivetrain(dt, 0); }
  /** Surface friction including water film (aquaplaning above ~85 km/h on soaked roads) and snow. */
  mu(sf: Surface, v: number): number { const g = GRIP[sf]; let m = g.dry + (g.wet - g.dry) * Math.min(1, this.wetness * 1.3); if (this.wetness > .6) m *= 1 - .45 * clamp((v - 23) / 16, 0, 1) * (this.wetness - .6) / .4; return m + (g.snow - m) * Math.min(1, this.snow * 1.2); }
  /** Speedometer value in km/h. */
  get kmh(): number { return Math.abs(this.speed) * 3.6; }
}
