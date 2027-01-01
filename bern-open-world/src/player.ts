// Player character controller (walk, run, sprint, crouch, jump, swim) and the third/first person cameras.
import * as THREE from 'three';
import { Geo, clamp, lerp, angDiff } from './data';
import { Rig, Pose } from './rig';
import { Vehicle } from './vehicle';

export interface Input {
  keys: Set<string>; mdx: number; mdy: number; wheel: number;
  ax: number; ay: number; steer: number;   // analog touch axes: move right / forward, steering
  pressed(code: string): boolean;     // true once per key press
}

export class Player {
  rig: Rig;
  pos = new THREE.Vector3(); vel = new THREE.Vector3(); heading = 0;
  camYaw = 0; camPitch = 0.22; camDist = 4.4; firstPerson = false;
  /** Higher, more distant camera used with the photogrammetry city, which looks best from some distance. */
  far = false;
  onGround = true; crouch = false; swimming = false; walkMode = false;
  vehicle: Vehicle | null = null;
  speed = 0; pose: Pose = 'idle'; stepAcc = 0; stepEvent = false; splash = false;
  private camPos = new THREE.Vector3(); private camInit = false; private lookTarget = new THREE.Vector3();

  constructor(private geo: Geo, shadows: boolean) {
    this.rig = new Rig({ height: 1.78, build: 1.0, skin: 0xe0ac83, top: 0x9c2b2b, bottom: 0x1f2a3a, hair: 0x2a1d14, shoes: 0xe8e4da, bag: 0x2b2b2e }, shadows);
  }

  teleport(x: number, z: number, heading = 0) {
    this.pos.set(x, this.geo.surface(x, z, 1e9), z); this.vel.set(0, 0, 0); this.heading = heading; this.camYaw = heading; this.camInit = false; this.swimming = false;
  }

  enter(v: Vehicle) { this.vehicle = v; this.rig.root.visible = false; v.engineOn = true; v.setCockpit(this.firstPerson); this.camDist = this.far ? 12 : 7.2; if (this.far) this.camPitch = Math.max(this.camPitch, 0.42); }
  exit(): boolean {
    const v = this.vehicle; if (!v) return false;
    if (v.speed > 2.5) return false;
    // step out on the driver's side (left), fall back to the right if blocked
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    // candidates: left door, right door, further out, then behind and in front of the car
    const w = v.spec.wid / 2 + 0.7, l = v.spec.len / 2 + 0.8;
    for (const [sx, sf] of [[w, 0], [-w, 0], [w * 1.8, 0], [-w * 1.8, 0], [0, -l], [w, -l], [-w, -l], [0, l]]) {
      const x = v.x + fz * sx + fx * sf, z = v.z - fx * sx + fz * sf;
      if (!this.geo.collide(x, z, 0.35, v.y + 1)) {
        this.pos.set(x, this.geo.surface(x, z, v.y + 1.5), z); this.vehicle = null; this.rig.root.visible = true; v.setCockpit(false);
        v.throttle = 0; v.brake = 1; v.steerIn = 0; v.engineOn = false; this.heading = v.heading; this.camDist = this.far ? 7 : 4.4; this.vel.set(0, 0, 0);
        return true;
      }
    }
    return false;
  }

  update(dt: number, input: Input, locked: boolean) {
    // camera look
    const sens = 0.0023;
    this.camYaw -= input.mdx * sens; this.camPitch = clamp(this.camPitch + input.mdy * sens, -1.2, 1.35);
    const kr = (input.keys.has('ArrowLeft') ? 1 : 0) - (input.keys.has('ArrowRight') ? 1 : 0);
    const kp = (input.keys.has('ArrowDown') ? 1 : 0) - (input.keys.has('ArrowUp') ? 1 : 0);
    if (!this.vehicle || !locked) { this.camYaw += kr * dt * 1.8; this.camPitch = clamp(this.camPitch + kp * dt * 1.2, -1.2, 1.35); }
    if (input.pressed('KeyV')) { this.firstPerson = !this.firstPerson; if (this.vehicle) this.vehicle.setCockpit(this.firstPerson); }
    this.stepEvent = false; this.splash = false;
    if (this.vehicle) { this.pos.set(this.vehicle.x, this.vehicle.y, this.vehicle.z); this.speed = this.vehicle.speed; return; }

    const geo = this.geo, k = input.keys;
    let mf = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + input.ay, mr = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + input.ax;
    const ml = Math.hypot(mf, mr); if (ml > 1) { mf /= ml; mr /= ml; }
    const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw), rx = -fz, rz = fx;
    let wx = fx * mf + rx * mr, wz = fz * mf + rz * mr;
    if (input.pressed('KeyC') || input.pressed('ControlLeft')) this.crouch = !this.crouch;
    if (input.pressed('CapsLock')) this.walkMode = !this.walkMode;
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight');
    if (sprint && ml > 0) { this.crouch = false; const f = 1 / Math.max(ml, 0.01); if (ml < 1) { wx *= f; wz *= f; } }
    // water
    const wl = geo.water(this.pos.x, this.pos.z), bed = geo.ground(this.pos.x, this.pos.z);
    const wasSwim = this.swimming;
    this.swimming = wl > 0 && bed < wl - 1.0 && this.pos.y < wl - 0.9 && geo.deck(this.pos.x, this.pos.z, this.pos.y) < 0;
    if (this.swimming && !wasSwim) this.splash = true;
    let max = this.swimming ? (sprint ? 2.2 : 1.4) : this.crouch ? 1.3 : sprint ? 6.6 : this.walkMode ? 1.6 : 3.7;
    // slope slows you down when going uphill
    if (!this.swimming && ml > 0) {
      const ahead = geo.surface(this.pos.x + wx * 0.6, this.pos.z + wz * 0.6, this.pos.y + 0.6), sl = (ahead - this.pos.y) / 0.6;
      if (sl > 0.25) max *= clamp(1.25 - sl * 0.7, 0.3, 1);
    }
    const acc = this.onGround || this.swimming ? 22 : 5;
    const tvx = wx * max, tvz = wz * max;
    this.vel.x += clamp(tvx - this.vel.x, -acc * dt, acc * dt); this.vel.z += clamp(tvz - this.vel.z, -acc * dt, acc * dt);
    let cx = 0, cz = 0;
    if (this.swimming) { const f = geo.flow(this.pos.x, this.pos.z); if (f) { cx = f[0] * 1.55; cz = f[1] * 1.55; } }
    if (this.onGround && !this.swimming && input.pressed('Space')) { this.vel.y = this.crouch ? 3.2 : 4.9; this.onGround = false; this.crouch = false; }
    let nx = this.pos.x + (this.vel.x + cx) * dt, nz = this.pos.z + (this.vel.z + cz) * dt;
    const hit = geo.collide(nx, nz, 0.34, this.pos.y + 1.0);
    if (hit) { nx = hit[0]; nz = hit[1]; const vn = this.vel.x * hit[2] + this.vel.z * hit[3]; if (vn < 0) { this.vel.x -= vn * hit[2]; this.vel.z -= vn * hit[3]; } }
    nx = clamp(nx, geo.xMin + 6, geo.xMax - 6); nz = clamp(nz, geo.zMin + 6, geo.zMax - 6);
    this.pos.x = nx; this.pos.z = nz;
    const ys = geo.surface(nx, nz, this.pos.y + 0.55);
    if (this.swimming) {
      const ty = Math.max(ys, wl - 1.32); this.pos.y = lerp(this.pos.y, ty, Math.min(1, dt * 4)); this.vel.y = 0; this.onGround = false;
    } else {
      this.vel.y -= 13 * dt; this.pos.y += this.vel.y * dt;
      if (this.pos.y <= ys || (this.onGround && this.pos.y - ys < 0.45 && this.vel.y <= 0)) { this.pos.y = ys; this.vel.y = 0; this.onGround = true; }
      else this.onGround = false;
    }
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.speed > 0.3) this.heading += clamp(angDiff(this.heading, Math.atan2(this.vel.x, this.vel.z)), -dt * 12, dt * 12);
    else if (this.firstPerson) this.heading = this.camYaw;
    if (this.firstPerson) this.heading = this.camYaw;
    this.pose = this.swimming ? 'swim' : !this.onGround ? 'run' : this.crouch ? 'crouch' : this.speed > 4.6 ? 'run' : this.speed > 0.3 ? (this.speed > 2.4 ? 'run' : 'walk') : 'idle';
    this.rig.animate(this.pose, dt, this.speed);
    this.rig.root.position.copy(this.pos); this.rig.root.rotation.y = this.heading;
    if (this.onGround && this.speed > 0.5) { this.stepAcc += this.speed * dt; if (this.stepAcc > (this.speed > 4.6 ? 1.5 : 0.8)) { this.stepAcc = 0; this.stepEvent = true; } }
  }

  updateCamera(cam: THREE.PerspectiveCamera, dt: number) {
    const geo = this.geo, v = this.vehicle;
    if (this.firstPerson) {
      this.rig.body.visible = false;
      if (v) {
        const fx = Math.sin(v.heading), fz = Math.cos(v.heading), s = v.spec;
        const lx = 0.36, ly = s.hgt - 0.28, lz = (s.aBase + s.roofF) / 2 - 0.55;
        cam.position.set(v.x + fz * lx + fx * lz, v.y + ly, v.z - fx * lx + fz * lz);
        const yaw = v.heading + clamp(angDiff(v.heading, this.camYaw), -1.7, 1.7) * 0.0 + this.lookOff;
        this.lookOff = lerp(this.lookOff, 0, Math.min(1, dt * 2));
        cam.rotation.order = 'YXZ'; cam.rotation.y = yaw + Math.PI; cam.rotation.x = -clamp(this.camPitch - 0.22, -0.5, 0.5) + v.group.rotation.x * -1; cam.rotation.z = 0;
        this.camYaw = v.heading;
      } else {
        const eye = this.crouch ? 1.0 : this.swimming ? 1.45 : 1.66;
        cam.position.set(this.pos.x + Math.sin(this.heading) * 0.08, this.pos.y + eye, this.pos.z + Math.cos(this.heading) * 0.08);
        cam.rotation.order = 'YXZ'; cam.rotation.y = this.camYaw + Math.PI; cam.rotation.x = -this.camPitch; cam.rotation.z = 0;
      }
      cam.fov = lerp(cam.fov, 72, 0.1); cam.updateProjectionMatrix();
      this.camInit = false; return;
    }
    this.rig.body.visible = true;
    if (v) {
      // chase camera settles behind the car
      const sp = v.forwardSpeed, behind = v.heading + (sp < -1.5 ? Math.PI : 0);
      this.camYaw += angDiff(this.camYaw, behind) * Math.min(1, dt * (1.2 + Math.abs(sp) * 0.12));
    }
    const tgt = this.lookTarget.set(this.pos.x, this.pos.y + (v ? v.spec.hgt * 0.75 + 0.5 : this.crouch ? 1.05 : 1.55), this.pos.z);
    const dist = v ? this.camDist + Math.min(3, v.speed * 0.06) : this.camDist;
    const pitch = v ? clamp(this.camPitch, 0.05, 1.2) : this.camPitch;
    const dx = -Math.sin(this.camYaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = -Math.cos(this.camYaw) * Math.cos(pitch);
    // keep the camera out of buildings and above ground
    let d = dist;
    for (let i = 1; i <= 10; i++) {
      const t = dist * i / 10, x = tgt.x + dx * t, y = tgt.y + dy * t, z = tgt.z + dz * t;
      if (geo.blocked(x, z, y) || y < geo.surface(x, z, y + 2) + 0.25) { d = Math.max(0.6, dist * (i - 1) / 10); break; }
    }
    const want = new THREE.Vector3(tgt.x + dx * d, tgt.y + dy * d, tgt.z + dz * d);
    if (!this.camInit) { this.camPos.copy(want); this.camInit = true; }
    else this.camPos.lerp(want, Math.min(1, dt * 14));
    cam.position.copy(this.camPos); cam.rotation.order = 'YXZ'; cam.lookAt(tgt);
    const fov = v ? 62 + Math.min(16, v.speed * 0.35) : 60;
    cam.fov = lerp(cam.fov, fov, Math.min(1, dt * 3)); cam.updateProjectionMatrix();
  }
  private lookOff = 0;
}
