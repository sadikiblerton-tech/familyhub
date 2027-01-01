// Vehicles: procedural car models, driving physics, AI traffic, parked cars, car sharing and trams.
import * as THREE from 'three';
import { Geo, GEdge, GNode, clamp, lerp, angDiff, hash, mulberry } from './data';
import { plateTexture, labelTexture } from './textures';
import { Environment } from './sky';

export interface CarSpec {
  id: string; name: string; cls: string; len: number; wid: number; hgt: number; wb: number; wheelR: number;
  power: number; top: number; brake: number; grip: number; steer: number; roll: number; rwd: boolean; price: number;
  hood: number; belt: number; aBase: number; roofF: number; roofR: number; cBase: number; pitch: number;
}
// Fictional models; each drives noticeably differently.
export const CARS: Record<string, CarSpec> = {
  flitzer: { id: 'flitzer', name: 'Aare Piccolo', cls: 'Kleinwagen', len: 3.7, wid: 1.68, hgt: 1.48, wb: 2.35, wheelR: 0.29, power: 3.1, top: 41, brake: 9.5, grip: 0.92, steer: 0.62, roll: 0.07, rwd: false, price: 0, hood: 0.86, belt: 0.98, aBase: 0.95, roofF: 0.35, roofR: -1.25, cBase: -1.75, pitch: 1.25 },
  limo: { id: 'limo', name: 'Gurten GT Limousine', cls: 'Limousine', len: 4.75, wid: 1.84, hgt: 1.43, wb: 2.85, wheelR: 0.33, power: 4.3, top: 58, brake: 10.5, grip: 1.0, steer: 0.55, roll: 0.05, rwd: true, price: 14500, hood: 0.84, belt: 0.96, aBase: 0.75, roofF: 0.05, roofR: -1.05, cBase: -1.85, pitch: 0.95 },
  kombi: { id: 'kombi', name: 'Emme Kombi', cls: 'Kombi', len: 4.6, wid: 1.8, hgt: 1.5, wb: 2.75, wheelR: 0.32, power: 3.5, top: 50, brake: 9.8, grip: 0.95, steer: 0.56, roll: 0.06, rwd: false, price: 7800, hood: 0.86, belt: 0.99, aBase: 0.85, roofF: 0.15, roofR: -2.0, cBase: -2.25, pitch: 1.05 },
  sport: { id: 'sport', name: 'Eiger S', cls: 'Sportwagen', len: 4.4, wid: 1.9, hgt: 1.24, wb: 2.6, wheelR: 0.34, power: 7.2, top: 78, brake: 13, grip: 1.22, steer: 0.5, roll: 0.025, rwd: true, price: 48000, hood: 0.72, belt: 0.84, aBase: 0.45, roofF: -0.25, roofR: -1.0, cBase: -1.85, pitch: 0.72 },
  van: { id: 'van', name: 'Saane Transporter', cls: 'Lieferwagen', len: 5.2, wid: 1.98, hgt: 2.25, wb: 3.2, wheelR: 0.35, power: 2.5, top: 40, brake: 8, grip: 0.8, steer: 0.5, roll: 0.1, rwd: true, price: 11000, hood: 1.15, belt: 1.25, aBase: 1.9, roofF: 1.35, roofR: -2.5, cBase: -2.55, pitch: 1.4 },
  suv: { id: 'suv', name: 'Jura Cross', cls: 'SUV', len: 4.65, wid: 1.92, hgt: 1.7, wb: 2.75, wheelR: 0.37, power: 3.9, top: 52, brake: 9.5, grip: 0.9, steer: 0.55, roll: 0.085, rwd: false, price: 21000, hood: 1.02, belt: 1.15, aBase: 0.85, roofF: 0.2, roofR: -1.9, cBase: -2.2, pitch: 1.0 },
  bus: { id: 'bus', name: 'Linienbus', cls: 'Bus', len: 11.5, wid: 2.5, hgt: 3.0, wb: 6.0, wheelR: 0.48, power: 1.8, top: 22, brake: 7, grip: 0.8, steer: 0.5, roll: 0.05, rwd: true, price: 0, hood: 2.55, belt: 1.2, aBase: 5.6, roofF: 5.55, roofR: -5.6, cBase: -5.65, pitch: 1.6 },
};
const PAINTS = [0x1b1d21, 0xd8dadc, 0x8b8f94, 0x2c3a52, 0x7a1f23, 0x34463a, 0xbfb8a5, 0x3d6e9c, 0x0f0f10, 0xa8451f, 0xe8e4da];
const sharedMat = {
  glass: new THREE.MeshPhysicalMaterial({ color: 0x0c1116, roughness: 0.06, metalness: 0.4, clearcoat: 1 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.3, metalness: 0.9 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.6 }),
  head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 0.4 }),
  interior: new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.8 }),
};
const wheelGeo = (() => { const g = new THREE.CylinderGeometry(1, 1, 1, 18); g.rotateZ(Math.PI / 2); return g; })();
const rimGeo = (() => { const g = new THREE.CylinderGeometry(0.62, 0.62, 1.04, 10); g.rotateZ(Math.PI / 2); return g; })();

function extrudeProfile(pts: number[][], width: number, bevel: number): THREE.BufferGeometry {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(-Math.PI / 2);
  return g;
}

let plateCounter = 100000 + Math.floor(Math.random() * 500000);

export class Vehicle {
  group = new THREE.Group(); body = new THREE.Group();
  wheels: THREE.Group[] = []; private interior = new THREE.Group(); private cabin: THREE.Object3D[] = [];
  paint: THREE.MeshPhysicalMaterial; tailMat: THREE.MeshStandardMaterial; headMat: THREE.MeshStandardMaterial;
  headlight: THREE.SpotLight | null = null;
  x = 0; y = 0; z = 0; heading = 0; vx = 0; vz = 0; vy = 0; steer = 0; yawRate = 0;
  throttle = 0; brake = 0; handbrake = false; steerIn = 0;
  health = 100; slip = 0; rpm = 0.1; gear = 1; airborne = false; wheelSpin = 0;
  kind: 'ai' | 'parked' | 'player' | 'share' | 'mission' = 'ai';
  owned = false; label = ''; engineOn = false; lastImpact = 0; sunk = false;
  // AI
  edge: GEdge | null = null; s = 0; next: GEdge | null = null; wait = 0; aiSpeed = 0; stuck = 0;
  private bodyPitch = 0; private bodyRoll = 0; private prevVf = 0;

  /** Soft contact shadow under each car, used when the ground (photogrammetry) cannot receive real shadows. */
  static blob = false;
  constructor(public spec: CarSpec, color?: number, shadows = true) {
    const s = spec, L = s.len, H = L / 2, gc = 0.2;
    this.paint = new THREE.MeshPhysicalMaterial({ color: color ?? PAINTS[Math.floor(Math.random() * PAINTS.length)], roughness: 0.38, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.08 });
    this.tailMat = new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff1a10, emissiveIntensity: 0.25 });
    this.headMat = sharedMat.head.clone();
    const lower = extrudeProfile([[-H, gc + 0.12], [-H + 0.02, s.belt - 0.12], [s.cBase - 0.15, s.belt], [s.aBase + 0.1, s.belt], [H - 0.3, s.hood], [H - 0.02, s.hood - 0.22], [H, gc + 0.12], [H - 0.25, gc], [-H + 0.25, gc]], s.wid, 0.09);
    const bodyMesh = new THREE.Mesh(lower, this.paint);
    const roofY = s.hgt - 0.06;
    const glass = extrudeProfile([[s.cBase, s.belt - 0.02], [s.roofR, roofY], [s.roofF, roofY], [s.aBase, s.belt - 0.02]], s.wid - 0.22, 0.06);
    const glassMesh = new THREE.Mesh(glass, sharedMat.glass);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(s.wid - 0.34, 0.07, Math.max(0.3, s.roofF - s.roofR + 0.12)), this.paint); roof.position.set(0, roofY + 0.025, (s.roofF + s.roofR) / 2);
    this.body.add(bodyMesh, glassMesh, roof);
    if (Vehicle.blob) { const sh = new THREE.Mesh(new THREE.PlaneGeometry(s.wid + 0.5, L + 0.6), blobMat()); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.06; sh.renderOrder = 2; this.body.add(sh); } this.cabin.push(glassMesh, roof);
    if (s.id === 'bus' || s.id === 'van') { // solid sides for van cargo area / window band for bus
      const side = new THREE.Mesh(new THREE.BoxGeometry(s.wid - 0.02, s.id === 'bus' ? 0.5 : s.hgt - s.belt - 0.1, s.id === 'bus' ? L - 0.6 : (s.roofR + 0.9) - s.cBase + 1.6), this.paint);
      side.position.set(0, s.id === 'bus' ? s.hgt - 0.3 : (s.belt + s.hgt) / 2 - 0.02, s.id === 'bus' ? 0 : -H + (((s.roofR + 0.9) - s.cBase + 1.6) / 2) + 0.12);
      this.body.add(side); this.cabin.push(side);
    }
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); this.body.add(o); return o; };
    const lightG = new THREE.BoxGeometry(0.34, 0.13, 0.08);
    for (const sx of [-1, 1]) {
      add(lightG, this.headMat, sx * (s.wid / 2 - 0.3), s.hood - 0.16, H - 0.03);
      add(lightG, this.tailMat, sx * (s.wid / 2 - 0.3), s.belt - 0.2, -H + 0.02);
      add(new THREE.BoxGeometry(0.1, 0.09, 0.18), this.paint, sx * (s.wid / 2 + 0.04), s.belt + 0.06, s.aBase - 0.1);
    }
    add(new THREE.BoxGeometry(s.wid * 0.5, 0.16, 0.05), sharedMat.trim, 0, s.hood - 0.32, H);
    add(new THREE.BoxGeometry(s.wid - 0.1, 0.16, 0.12), sharedMat.trim, 0, gc + 0.1, H - 0.02); add(new THREE.BoxGeometry(s.wid - 0.1, 0.16, 0.12), sharedMat.trim, 0, gc + 0.1, -H + 0.02);
    const pt = plateTexture(plateCounter += 37 + Math.floor(Math.random() * 900));
    const pm = new THREE.MeshBasicMaterial({ map: pt });
    const pf = add(new THREE.PlaneGeometry(0.46, 0.11), pm, 0, gc + 0.22, H + 0.045); void pf;
    const pr = add(new THREE.PlaneGeometry(0.5, 0.11), pm, 0, s.belt - 0.38, -H - 0.03); pr.rotation.y = Math.PI;
    // wheels
    const wz = s.wb / 2, wx = s.wid / 2 - 0.1;
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const w = new THREE.Group(), tyre = new THREE.Mesh(wheelGeo, sharedMat.tyre), rim = new THREE.Mesh(rimGeo, sharedMat.rim);
      tyre.scale.set(0.22, s.wheelR, s.wheelR); rim.scale.set(0.22, s.wheelR, s.wheelR);
      const spin = new THREE.Group(); spin.add(tyre, rim); w.add(spin); w.position.set(sx * wx, s.wheelR, sz * wz); this.group.add(w); this.wheels.push(w);
    }
    // cockpit (only shown in first person)
    const dash = new THREE.Mesh(new THREE.BoxGeometry(s.wid - 0.3, 0.22, 0.4), sharedMat.interior); dash.position.set(0, s.belt - 0.08, s.aBase - 0.25);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 8, 20), sharedMat.trim); wheel.position.set(0.36, s.belt + 0.02, s.aBase - 0.55); wheel.rotation.x = -0.35; wheel.name = 'steer';
    const hoodIn = new THREE.Mesh(new THREE.BoxGeometry(s.wid - 0.12, 0.04, Math.max(0.2, H - s.aBase)), this.paint); hoodIn.position.set(0, s.hood - 0.02, (H + s.aBase) / 2);
    const pl = new THREE.Mesh(new THREE.BoxGeometry(0.07, s.hgt - s.belt, 0.07), sharedMat.interior); pl.position.set(s.wid / 2 - 0.16, (s.hgt + s.belt) / 2, (s.aBase + s.roofF) / 2); pl.rotation.x = Math.atan2(s.aBase - s.roofF, s.hgt - s.belt);
    const prr = pl.clone(); prr.position.x = -pl.position.x;
    const liner = new THREE.Mesh(new THREE.BoxGeometry(s.wid - 0.3, 0.04, 1.6), sharedMat.interior); liner.position.set(0, roofY - 0.03, s.roofF - 0.8);
    this.interior.add(dash, wheel, hoodIn, pl, prr, liner); this.interior.visible = false; this.body.add(this.interior);
    this.group.add(this.body);
    if (shadows) this.group.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  }

  addHeadlight() {
    if (this.headlight) return;
    const l = new THREE.SpotLight(0xfff0d0, 0, 70, 0.55, 0.5, 1.2); l.position.set(0, 0.8, this.spec.len / 2); l.target.position.set(0, 0, this.spec.len / 2 + 12);
    this.body.add(l, l.target); this.headlight = l;
  }

  setCockpit(on: boolean) { this.interior.visible = on; for (const c of this.cabin) c.visible = !on; }

  place(x: number, z: number, heading: number, geo: Geo, y?: number) {
    this.x = x; this.z = z; this.heading = heading; this.vx = this.vz = this.vy = 0;
    this.y = y ?? geo.surface(x, z, 1e9); this.sync(geo, 0);
  }

  get speed() { return Math.hypot(this.vx, this.vz); }
  get forwardSpeed() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }

  /** Dynamic single-track model with tyre grip limit; used for every car the player can drive. */
  physics(dt: number, geo: Geo, env: Environment): number {
    const s = this.spec, h0 = this.heading;
    let fx = Math.sin(h0), fz = Math.cos(h0);
    let vf = this.vx * fx + this.vz * fz;
    const vl0 = this.vx * -fz + this.vz * fx;
    const healthF = 0.45 + 0.55 * this.health / 100;
    const mu = s.grip * lerp(1, 0.68, env.wet) * lerp(1, 0.55, env.snowCover);
    // slope under the wheelbase
    const yF = geo.surface(this.x + fx * s.wb / 2, this.z + fz * s.wb / 2, this.y + 1), yB = geo.surface(this.x - fx * s.wb / 2, this.z - fz * s.wb / 2, this.y + 1);
    const slope = clamp((yF - yB) / s.wb, -1, 1);
    let acc = 0;
    if (!this.airborne) {
      if (this.throttle > 0) acc += Math.min(s.power * healthF * this.throttle * clamp(1.15 - Math.abs(vf) / (s.top * healthF), 0, 1) * (vf < -0.5 ? 2.2 : 1), mu * 9.81 * 0.8);
      else if (this.throttle < 0) { if (vf > 0.6) acc -= s.brake * -this.throttle * Math.min(1, mu / 0.9); else acc += s.power * 0.7 * this.throttle * clamp(1 - Math.abs(vf) / 9, 0, 1); }
      if (this.brake > 0 && Math.abs(vf) > 0.05) acc -= Math.sign(vf) * s.brake * this.brake * Math.min(1, mu / 0.9);
      acc -= 9.81 * slope / Math.sqrt(1 + slope * slope);
      acc -= Math.sign(vf) * (0.18 + 0.0011 * vf * vf) + (this.engineOn ? 0 : Math.sign(vf) * 0.5);
      const nv = vf + acc * dt;
      vf = (Math.sign(nv) !== Math.sign(vf) && this.throttle === 0 && Math.abs(slope) < 0.06) ? 0 : nv;
      // steering (speed sensitive)
      const st = this.steerIn * s.steer / (1 + (Math.abs(vf) / 17) ** 2);
      this.steer = lerp(this.steer, st, Math.min(1, dt * 7));
      const want = vf * Math.tan(this.steer) / s.wb;
      const maxYaw = mu * 9.81 / Math.max(3, Math.abs(vf)) * (this.handbrake ? 1.9 : 1.15);
      this.yawRate = lerp(this.yawRate, clamp(want, -maxYaw, maxYaw), Math.min(1, dt * 9));
      this.heading -= this.yawRate * dt;
    } else { this.heading -= this.yawRate * dt * 0.5; }
    // lateral grip
    fx = Math.sin(this.heading); fz = Math.cos(this.heading);
    const rx = -fz, rz = fx;
    let vfn = this.airborne ? this.vx * fx + this.vz * fz : vf, vl: number;
    {
      // keep speed magnitude along the old direction, then project
      const ovx = this.airborne ? this.vx : Math.sin(h0) * vf + (-Math.cos(h0)) * vl0, ovz = this.airborne ? this.vz : Math.cos(h0) * vf + Math.sin(h0) * vl0;
      vfn = ovx * fx + ovz * fz; vl = ovx * rx + ovz * rz;
    }
    if (!this.airborne) {
      const rearLoose = this.handbrake || (s.rwd && this.throttle > 0.9 && Math.abs(vfn) < 14 && Math.abs(this.steer) > 0.2);
      const maxLat = mu * 9.81 * dt * (rearLoose ? 0.32 : 1);
      const dl = clamp(vl, -maxLat, maxLat); vl -= dl;
      if (this.handbrake) vfn -= Math.sign(vfn) * Math.min(Math.abs(vfn), s.brake * 0.55 * dt);
    }
    this.slip = Math.abs(vl) + (this.brake > 0.8 && Math.abs(vfn) > 6 && mu < 0.8 ? 1.5 : 0);
    this.latV = vl;
    this.vx = fx * vfn + rx * vl; this.vz = fz * vfn + rz * vl;
    this.x += this.vx * dt; this.z += this.vz * dt;
    // collisions with the static world
    let impact = 0;
    const r = s.wid / 2 + 0.05, off = s.len / 2 - r;
    for (const o of [off, 0, -off]) {
      const cx = this.x + fx * o, cz = this.z + fz * o, hit = geo.collide(cx, cz, r, this.y + 0.6);
      if (hit) {
        this.x += hit[0] - cx; this.z += hit[1] - cz;
        const vn = this.vx * hit[2] + this.vz * hit[3];
        if (vn < 0) { impact = Math.max(impact, -vn); this.vx -= 1.25 * vn * hit[2]; this.vz -= 1.25 * vn * hit[3]; this.yawRate += (hit[2] * rx + hit[3] * rz) * o * 0.25 * vn; }
      }
    }
    if (!geo.inBounds(this.x, this.z, 8)) { this.x = clamp(this.x, geo.xMin + 8, geo.xMax - 8); this.z = clamp(this.z, geo.zMin + 8, geo.zMax - 8); this.vx *= 0.3; this.vz *= 0.3; }
    if (impact > 1.5) this.damage(impact * impact * 0.16);
    // vertical
    const ys = geo.surface(this.x, this.z, this.y + 0.8);
    if (this.y > ys + 0.35) { this.airborne = true; this.vy -= 9.81 * dt; this.y += this.vy * dt; if (this.y <= ys) { this.y = ys; if (this.vy < -5) { this.damage(this.vy * this.vy * 0.5); impact = Math.max(impact, -this.vy); } this.vy = 0; this.airborne = false; } }
    else { this.y = lerp(this.y, ys, Math.min(1, dt * 18)); this.vy = 0; this.airborne = false; }
    // water: anything driven into the Aare is lost
    const wl = geo.water(this.x, this.z);
    if (wl && ys < wl - 0.7 && this.y < wl - 0.3) this.sunk = true;
    // drivetrain feel
    const spd = Math.abs(vfn), topG = s.top / 5;
    this.gear = vfn < -0.3 ? 0 : clamp(Math.floor(spd / topG) + 1, 1, 5);
    const gLo = (this.gear - 1) * topG, frac = this.gear === 0 ? spd / 9 : clamp((spd - gLo) / topG, 0, 1);
    this.rpm = lerp(this.rpm, this.engineOn ? 0.14 + (this.gear <= 1 ? frac * 0.8 : 0.3 + frac * 0.6) + (Math.abs(this.throttle) > 0 ? 0.06 : 0) : 0, Math.min(1, dt * 6));
    const ax = (vfn - this.prevVf) / Math.max(dt, 1e-3); this.prevVf = vfn;
    this.bodyPitch = lerp(this.bodyPitch, clamp(-ax * 0.006, -0.05, 0.05), Math.min(1, dt * 5));
    this.bodyRoll = lerp(this.bodyRoll, clamp(this.yawRate * vfn * s.roll * 0.02, -0.12, 0.12), Math.min(1, dt * 5));
    this.sync(geo, dt);
    if (impact > 1.5) this.lastImpact = impact;
    return impact;
  }
  private latV = 0;

  damage(d: number) { this.health = clamp(this.health - d, 0, 100); }

  /** Updates the visual transform from the physical state. */
  sync(geo: Geo, dt: number) {
    const s = this.spec, fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const g = this.group;
    let pitch = 0, roll = 0;
    if (!this.airborne) {
      const yF = geo.surface(this.x + fx * s.wb / 2, this.z + fz * s.wb / 2, this.y + 1), yB = geo.surface(this.x - fx * s.wb / 2, this.z - fz * s.wb / 2, this.y + 1);
      const yL = geo.surface(this.x + fz * 0.8, this.z - fx * 0.8, this.y + 1), yR = geo.surface(this.x - fz * 0.8, this.z + fx * 0.8, this.y + 1);
      pitch = Math.atan2(yF - yB, s.wb); roll = Math.atan2(yL - yR, 1.6);
    }
    g.position.set(this.x, this.y, this.z);
    g.rotation.order = 'YXZ';
    const k = dt > 0 ? Math.min(1, dt * 10) : 1;
    g.rotation.y = this.heading; g.rotation.x = lerp(g.rotation.x, -pitch, k); g.rotation.z = lerp(g.rotation.z, roll, k);
    this.body.rotation.x = this.bodyPitch; this.body.rotation.z = this.bodyRoll;
    this.body.position.y = -Math.abs(this.bodyRoll) * 0.1;
    const vf = this.forwardSpeed; this.wheelSpin += vf * dt / s.wheelR;
    for (let i = 0; i < 4; i++) { const w = this.wheels[i]; w.children[0].rotation.x = this.wheelSpin; if (i < 2) w.rotation.y = -this.steer; }
    const sw = this.interior.getObjectByName('steer'); if (sw) sw.rotation.z = this.steer * 2.5;
    this.tailMat.emissiveIntensity = (this.brake > 0.05 || (this.throttle < 0 && vf > 0.5)) ? 2.5 : (this.lightsOn ? 0.8 : 0.15);
  }
  lightsOn = false;
  setLights(on: boolean) { this.lightsOn = on; this.headMat.emissiveIntensity = on ? 3 : 0.3; if (this.headlight) this.headlight.intensity = on ? 260 : 0; }
}

// ---------------------------------------------------------------------------------------------------------- traffic
export function signalState(node: GNode, heading: number, t: number): 'g' | 'y' | 'r' {
  const off = hash(Math.round(node.x / 70) * 31 + Math.round(node.z / 70) * 17) * 44;
  const grp = Math.abs(Math.cos(heading)) > 0.707 ? 0 : 1;
  const p = (t + off + grp * 22) % 44;
  return p < 17 ? 'g' : p < 20 ? 'y' : 'r';
}

interface Tram { group: THREE.Group; cars: THREE.Object3D[]; edge: GEdge; s: number; trail: number[][]; dist: number; stop: number; speed: number; x: number; z: number; y: number; heading: number; bell: boolean }
export interface Obstacle { x: number; z: number; r: number; vx: number; vz: number; ref: any }

export class Traffic {
  cars: Vehicle[] = [];          // AI
  parked: Vehicle[] = [];
  shared: Vehicle[] = [];
  trams: Tram[] = [];
  density = 1;
  private parkSpots: number[][] = []; private parkTimer = 0; private spawnTimer = 0; private simT = 0;
  private stopNodes = new Set<number>();
  events: { type: string; x: number; z: number }[] = [];

  constructor(private scene: THREE.Scene, private geo: Geo, private env: Environment, private shadows: boolean, private maxCars: number) {
    const rnd = mulberry(321);
    for (const w of geo.w.ways) {
      if (!['residential', 'living_street', 'unclassified'].includes(w.k) || w.br || w.pa || w.w < 5 || w.cb) continue;
      let acc = 8 + rnd() * 20;
      for (let i = 0; i + 5 < w.p.length; i += 3) {
        const ax = w.p[i], az = w.p[i + 1], bx = w.p[i + 3], bz = w.p[i + 4], len = Math.hypot(bx - ax, bz - az); if (len < 0.1) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        while (acc < len - 4) {
          const side = rnd() < 0.5 ? 1 : -1, off = (w.w / 2 + 1.0) * side, x = ax + dx * acc - dz * off, z = az + dz * acc + dx * off;
          if (rnd() < 0.6 && geo.inBounds(x, z, 10) && !geo.collide(x, z, 1.6, geo.ground(x, z) + 1) && !geo.water(x, z)) this.parkSpots.push([x, z, Math.atan2(dx * side, dz * side), Math.floor(rnd() * 1000)]);
          acc += 7 + rnd() * 26;
        }
        acc -= len;
      }
    }
    for (const p of geo.w.points.tramstop || []) if (p[3] >= 0) this.stopNodes.add(p[3]);
  }

  addShared(x: number, z: number, heading: number): Vehicle {
    const v = new Vehicle(CARS.flitzer, 0xb3121c, this.shadows); v.kind = 'share'; v.label = 'TeilAuto';
    const lt = labelTexture('TeilAuto', { bg: '#ffffff', fg: '#b3121c', font: 'bold 40px Arial, sans-serif', pad: 10, radius: 2 });
    for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9 / lt.aspect), new THREE.MeshBasicMaterial({ map: lt.tex })); m.position.set(sx * (v.spec.wid / 2 + 0.012), 0.62, -0.1); m.rotation.y = sx * Math.PI / 2; v.body.add(m); }
    v.place(x, z, heading, this.geo); this.scene.add(v.group); this.shared.push(v); return v;
  }

  spawnTrams(n: number) {
    const nodes = this.geo.tram.list.filter(nd => nd.e.length > 0);
    if (!nodes.length) return;
    const rnd = mulberry(55);
    for (let i = 0; i < n; i++) {
      const nd = nodes[Math.floor(rnd() * nodes.length)], e = nd.e[Math.floor(rnd() * nd.e.length)];
      const group = new THREE.Group(), cars: THREE.Object3D[] = [];
      const red = new THREE.MeshPhysicalMaterial({ color: 0xc1121f, roughness: 0.35, metalness: 0.3, clearcoat: 0.8 });
      for (let k = 0; k < 3; k++) {
        const c = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.5, 9.2), red); b.position.y = 1.85;
        const w = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.95, 8.6), sharedMat.glass); w.position.y = 2.2;
        const sk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.4, 8.8), sharedMat.trim); sk.position.y = 0.45;
        const rf = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.25, 8.0), new THREE.MeshStandardMaterial({ color: 0xd8d8d6, roughness: 0.6 })); rf.position.y = 3.2;
        c.add(b, w, sk, rf);
        if (k === 0) { const panto = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 0.08), sharedMat.trim); panto.position.set(0, 3.9, -2); c.add(panto); }
        if (this.shadows) c.traverse(o => { o.castShadow = true; });
        group.add(c); cars.push(c);
      }
      this.scene.add(group);
      this.trams.push({ group, cars, edge: e, s: 0, trail: [], dist: 0, stop: 0, speed: 0, x: nd.x, z: nd.z, y: nd.y, heading: 0, bell: false });
    }
  }

  obstacles(except?: any): Obstacle[] {
    const out: Obstacle[] = [];
    const car = (v: Vehicle) => { if (v === except || !v.group.visible) return; const fx = Math.sin(v.heading), fz = Math.cos(v.heading), o = v.spec.len / 2 - v.spec.wid / 2; for (const k of [o, -o]) out.push({ x: v.x + fx * k, z: v.z + fz * k, r: v.spec.wid / 2 + 0.05, vx: v.vx, vz: v.vz, ref: v }); };
    this.cars.forEach(car); this.parked.forEach(car); this.shared.forEach(car);
    for (const t of this.trams) for (const c of t.cars) out.push({ x: c.position.x, z: c.position.z, r: 2.6, vx: Math.sin(t.heading) * t.speed, vz: Math.cos(t.heading) * t.speed, ref: t });
    return out;
  }

  private laneOffset(e: GEdge) { return e.way.ow || e.way.w < 5.2 ? 0 : Math.min(e.way.w / 4, 2.6); }
  private pointOn(e: GEdge, s: number): [number, number, number] {
    const t = clamp(s / e.len, 0, 1), o = this.laneOffset(e), dx = (e.b.x - e.a.x) / e.len, dz = (e.b.z - e.a.z) / e.len;
    return [e.a.x + (e.b.x - e.a.x) * t - dz * o, e.a.z + (e.b.z - e.a.z) * t + dx * o, e.a.y + (e.b.y - e.a.y) * t];
  }
  private pickNext(e: GEdge): GEdge | null {
    const opts = e.b.e.filter(n => n.b !== e.a);
    if (!opts.length) return e.b.e.find(n => n.b === e.a) || null;
    // prefer going straight on bigger roads
    const dx = (e.b.x - e.a.x) / e.len, dz = (e.b.z - e.a.z) / e.len;
    let best = opts[0], bw = -1;
    for (const o of opts) { const c = ((o.b.x - o.a.x) * dx + (o.b.z - o.a.z) * dz) / o.len; const w = (c + 1.3) * (o.way.k === e.way.k ? 1.6 : 1) * (0.4 + Math.random()); if (w > bw) { bw = w; best = o; } }
    return best;
  }

  private spawnCar(px: number, pz: number) {
    const g = this.geo.car;
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * 6.283, d = 110 + Math.random() * 150;
      const n = this.geo.nearest(g, px + Math.cos(a) * d, pz + Math.sin(a) * d, 60);
      if (!n || !n.e.length) continue;
      if (Math.hypot(n.x - px, n.z - pz) < 80) continue;
      const e = n.e[Math.floor(Math.random() * n.e.length)];
      if (e.way.br && e.len < 8) continue;
      const [x, z] = this.pointOn(e, 0);
      if (this.cars.some(c => Math.hypot(c.x - x, c.z - z) < 14)) continue;
      const r = Math.random(), spec = r < 0.3 ? CARS.flitzer : r < 0.5 ? CARS.kombi : r < 0.68 ? CARS.limo : r < 0.84 ? CARS.suv : r < 0.93 ? CARS.van : r < 0.97 ? CARS.sport : CARS.bus;
      const v = new Vehicle(spec, spec.id === 'bus' ? 0xc1121f : undefined, this.shadows); v.kind = 'ai'; v.engineOn = true;
      v.edge = e; v.s = 0; v.next = this.pickNext(e);
      v.place(x, z, Math.atan2(e.b.x - e.a.x, e.b.z - e.a.z), this.geo, e.a.y);
      this.scene.add(v.group); this.cars.push(v);
      return;
    }
  }

  private remove(v: Vehicle, list: Vehicle[]) {
    this.scene.remove(v.group); const i = list.indexOf(v); if (i >= 0) list.splice(i, 1);
    v.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry && !(m.geometry === wheelGeo || m.geometry === rimGeo)) m.geometry.dispose(); });
    v.paint.dispose(); v.tailMat.dispose(); v.headMat.dispose();
  }

  update(dt: number, px: number, pz: number, extra: Obstacle[], peds: { x: number; z: number }[]) {
    this.simT += dt;
    const night = this.env.night > 0.4, hour = this.env.time;
    const timeF = hour < 5 ? 0.15 : hour < 7 ? 0.6 : hour < 9.5 ? 1.25 : hour < 16 ? 0.9 : hour < 19 ? 1.3 : hour < 22 ? 0.6 : 0.3;
    const want = Math.round(this.maxCars * this.density * timeF);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) { this.spawnTimer = 0.35; if (this.cars.length < want) this.spawnCar(px, pz); }
    // parked cars pool
    this.parkTimer -= dt;
    if (this.parkTimer <= 0) {
      this.parkTimer = 1.2;
      for (const v of [...this.parked]) if (Math.hypot(v.x - px, v.z - pz) > 230) this.remove(v, this.parked);
      if (this.parked.length < 26) for (const sp of this.parkSpots) {
        const d = Math.hypot(sp[0] - px, sp[1] - pz);
        if (d > 200 || d < 25 || this.parked.some(v => Math.abs(v.x - sp[0]) < 0.1 && Math.abs(v.z - sp[1]) < 0.1)) continue;
        const keys = ['flitzer', 'kombi', 'limo', 'suv', 'van', 'flitzer', 'kombi'];
        const v = new Vehicle(CARS[keys[sp[3] % keys.length]], PAINTS[sp[3] % PAINTS.length], this.shadows); v.kind = 'parked';
        v.place(sp[0], sp[1], sp[2], this.geo); this.scene.add(v.group); this.parked.push(v);
        if (this.parked.length >= 26) break;
      }
    }
    const obs = this.obstacles().concat(extra);
    for (const v of [...this.cars]) {
      const d = Math.hypot(v.x - px, v.z - pz);
      if (d > 330 || !v.edge) { this.remove(v, this.cars); continue; }
      this.driveAI(v, dt, obs, peds);
      v.setLights(night || this.env.cur.rain > 0.4 || this.env.cur.fog > 0.5);
    }
    for (const t of this.trams) this.updateTram(t, dt, obs);
  }

  private driveAI(v: Vehicle, dt: number, obs: Obstacle[], peds: { x: number; z: number }[]) {
    let e = v.edge!;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading), rx = -fz, rz = fx;
    const lim = (e.way.ms ? e.way.ms / 3.6 : e.way.k.startsWith('primary') || e.way.k.startsWith('secondary') ? 13.2 : e.way.k.startsWith('tertiary') ? 11 : e.way.k === 'living_street' ? 5 : 8) * (v.spec.id === 'bus' ? 0.8 : 1) * lerp(1, 0.75, Math.max(this.env.wet, this.env.snowCover));
    let target = Math.min(lim, v.spec.top);
    const remain = e.len - v.s;
    // upcoming corner
    if (v.next && remain < 16) {
      const c = ((v.next.b.x - v.next.a.x) * (e.b.x - e.a.x) + (v.next.b.z - v.next.a.z) * (e.b.z - e.a.z)) / (v.next.len * e.len);
      target = Math.min(target, lerp(3.2, lim, clamp((c - 0.2) / 0.75, 0, 1)) + remain * 0.25);
    }
    // traffic lights
    if (e.b.signal && remain < 20) {
      const st = signalState(e.b, Math.atan2(e.b.x - e.a.x, e.b.z - e.a.z), this.simT);
      if (st === 'r' || (st === 'y' && remain > 7)) target = Math.min(target, Math.max(0, (remain - 4.5) * 0.9));
    }
    // priority to the right at unsignalled junctions (Rechtsvortritt)
    if (!e.b.signal && e.b.e.length >= 3 && remain < 15 && remain > 3 && v.wait < 4) {
      for (const o of this.cars) {
        if (o === v || !o.edge || o.edge.b !== e.b || o.edge.a === e.a) continue;
        const or = o.edge.len - o.s; if (or > 18) continue;
        const rel = (o.x - v.x) * rx + (o.z - v.z) * rz;
        if (rel > 2.5 && o.aiSpeed > 0.5) { target = Math.min(target, Math.max(0, (remain - 4.5) * 0.8)); break; }
      }
    }
    // obstacles ahead
    const reach = 7 + v.aiSpeed * 1.7;
    for (const o of obs) {
      if (o.ref === v) continue;
      const dx = o.x - v.x, dz = o.z - v.z, ahead = dx * fx + dz * fz;
      if (ahead < 0.5 || ahead > reach + o.r) continue;
      const lat = Math.abs(dx * rx + dz * rz);
      if (lat > v.spec.wid / 2 + o.r + 0.25) continue;
      const ov = o.vx * fx + o.vz * fz;
      target = Math.min(target, Math.max(0, ov * 0.9 + (ahead - v.spec.len / 2 - o.r - 2.2) * 0.8));
    }
    for (const p of peds) {
      const dx = p.x - v.x, dz = p.z - v.z, ahead = dx * fx + dz * fz;
      if (ahead < 0 || ahead > 6 + v.aiSpeed * 1.4) continue;
      if (Math.abs(dx * rx + dz * rz) < v.spec.wid / 2 + 1.1) target = Math.min(target, Math.max(0, (ahead - v.spec.len / 2 - 2) * 0.8));
    }
    if (target < 0.3 && v.aiSpeed < 0.3) { v.wait += dt; v.stuck += dt; } else { v.wait = Math.max(0, v.wait - dt * 2); v.stuck = 0; }
    if (v.stuck > 9 && Math.random() < dt * 0.3) this.events.push({ type: 'horn', x: v.x, z: v.z });
    const a = target > v.aiSpeed ? v.spec.power * 0.55 : -v.spec.brake * 0.6;
    v.aiSpeed = clamp(v.aiSpeed + a * dt, 0, Math.max(target, 0)); if (a < 0 && v.aiSpeed < target) v.aiSpeed = target;
    v.brake = a < 0 && v.aiSpeed > 0.2 ? 0.5 : 0;
    v.s += v.aiSpeed * dt;
    while (v.s >= e.len) {
      v.s -= e.len;
      const n = v.next || this.pickNext(e);
      if (!n) { v.edge = null; return; }
      e = v.edge = n; v.next = this.pickNext(e);
    }
    // follow a point a little ahead on the lane
    const la = Math.min(e.len, v.s + 3.5);
    const tp = this.pointOn(e, la), cp = this.pointOn(e, v.s);
    const k = Math.min(1, dt * (2.2 + v.aiSpeed * 0.5));
    v.x = lerp(v.x, cp[0], k); v.z = lerp(v.z, cp[1], k);
    const dh = Math.atan2(tp[0] - v.x, tp[1] - v.z);
    if (Math.hypot(tp[0] - v.x, tp[1] - v.z) > 0.8) { const d = angDiff(v.heading, dh); v.heading += clamp(d, -dt * 2.2, dt * 2.2); v.steer = clamp(-d * 1.5, -0.5, 0.5); }
    v.y = e.way.br ? cp[2] : this.geo.ground(v.x, v.z);
    v.vx = Math.sin(v.heading) * v.aiSpeed; v.vz = Math.cos(v.heading) * v.aiSpeed;
    v.sync(this.geo, dt);
  }

  private updateTram(t: Tram, dt: number, obs: Obstacle[]) {
    let e = t.edge; const remain = e.len - t.s;
    let target = 8.5;
    if (t.stop > 0) { t.stop -= dt; target = 0; if (t.stop <= 0) { t.bell = true; this.events.push({ type: 'trambell', x: t.x, z: t.z }); } }
    else if (this.stopNodes.has(e.b.id) && remain < 26) target = Math.max(0.6, remain * 0.35);
    const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
    for (const o of obs) {
      if (o.ref === t) continue;
      const dx = o.x - t.x, dz = o.z - t.z, ahead = dx * fx + dz * fz;
      if (ahead > 2 && ahead < 14 + t.speed && Math.abs(-dx * fz + dz * fx) < 1.6 + o.r) target = Math.min(target, Math.max(0, (ahead - 8) * 0.6));
    }
    t.speed = clamp(t.speed + (target > t.speed ? 0.9 : -1.6) * dt, 0, 9);
    t.s += t.speed * dt;
    while (t.s >= e.len) {
      t.s -= e.len;
      if (this.stopNodes.has(e.b.id) && t.stop <= 0 && t.speed < 3) { t.stop = 9; }
      const opts = e.b.e.filter(n => n.b !== e.a);
      const inb = opts.filter(n => this.geo.inBounds(n.b.x, n.b.z, 14));
      const dx = (e.b.x - e.a.x) / e.len, dz = (e.b.z - e.a.z) / e.len;
      // trams cannot turn sharply: keep to the smoothest continuation
      const ok = inb.filter(n => ((n.b.x - n.a.x) * dx + (n.b.z - n.a.z) * dz) / n.len > 0.5);
      const n = ok.length ? ok[Math.floor(Math.random() * ok.length)] : e.b.e.find(nn => nn.b === e.a);
      if (!n) { t.s = 0; break; }
      if (!ok.length) { t.trail.length = 0; }
      e = t.edge = n;
    }
    const f = clamp(t.s / e.len, 0, 1);
    t.x = e.a.x + (e.b.x - e.a.x) * f; t.z = e.a.z + (e.b.z - e.a.z) * f; t.y = e.a.y + (e.b.y - e.a.y) * f;
    if (!e.way.br) t.y = this.geo.ground(t.x, t.z);
    t.heading = Math.atan2(e.b.x - e.a.x, e.b.z - e.a.z);
    const last = t.trail[t.trail.length - 1];
    if (!last || Math.hypot(last[0] - t.x, last[1] - t.z) > 0.6) { t.dist += last ? Math.hypot(last[0] - t.x, last[1] - t.z) : 0; t.trail.push([t.x, t.z, t.y, t.dist]); if (t.trail.length > 90) t.trail.shift(); }
    const at = (back: number): number[] => {
      const want = t.dist - back;
      for (let i = t.trail.length - 1; i > 0; i--) if (t.trail[i - 1][3] <= want) { const a = t.trail[i - 1], b = t.trail[i], u = (want - a[3]) / Math.max(1e-3, b[3] - a[3]); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; }
      return [t.x - Math.sin(t.heading) * back, t.z - Math.cos(t.heading) * back, t.y];
    };
    t.cars.forEach((c, k) => {
      const p0 = at(k * 9.7), p1 = at(k * 9.7 + 9.2);
      c.position.set((p0[0] + p1[0]) / 2, (p0[2] + p1[2]) / 2, (p0[1] + p1[1]) / 2);
      c.rotation.y = Math.atan2(p0[0] - p1[0], p0[1] - p1[1]);
    });
  }
}

let _blob: THREE.MeshBasicMaterial | null = null;
/** Shared soft dark material for contact shadows. */
export function blobMat(): THREE.MeshBasicMaterial {
  if (_blob) return _blob;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 6, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(0.7, 'rgba(0,0,0,.38)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return _blob = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
}
