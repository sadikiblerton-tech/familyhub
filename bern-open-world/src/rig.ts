// Procedural articulated human figure with blended pose animation (used for the player and all pedestrians).
import * as THREE from 'three';
import { lerp } from './data';

export interface Look {
  height: number; build: number; skin: number; top: number; bottom: number; hair: number; shoes: number;
  skirt?: boolean; hat?: number; bag?: number; coat?: boolean; umbrella?: boolean;
}
export type Pose = 'idle' | 'walk' | 'run' | 'crouch' | 'sit' | 'swim' | 'phone' | 'talk' | 'fall' | 'photo' | 'wave';

const G = {
  capsule: new THREE.CapsuleGeometry(1, 1, 4, 10), sphere: new THREE.SphereGeometry(1, 14, 10),
  box: new THREE.BoxGeometry(1, 1, 1), cone: new THREE.ConeGeometry(1, 1, 12, 1, true),
};
const matCache = new Map<number, THREE.MeshStandardMaterial>();
function mat(c: number, rough = 0.85) { const k = c * 4 + Math.round(rough * 3); let m = matCache.get(k); if (!m) matCache.set(k, m = new THREE.MeshStandardMaterial({ color: c, roughness: rough })); return m; }

const SKIN = [0xf1c9a5, 0xe0ac83, 0xc68a5e, 0x9c6a44, 0x6b4630, 0xf6d6bd];
const TOPS = [0x2c3e50, 0x8e2f2f, 0x2f5d8a, 0x3f6b4a, 0xd9d4c6, 0x1f1f22, 0xc9a23f, 0x6d4c7d, 0xb5532a, 0x7a8b99, 0xe7e2d5, 0x274060];
const BOTTOMS = [0x23303f, 0x1c1c1f, 0x4a4f57, 0x6b5a45, 0x2e3b2f, 0x37475a, 0x8a8172];
const HAIR = [0x2a1d14, 0x14110f, 0x6b4a2b, 0xb08a4f, 0x8a8a88, 0x5a2d1a, 0xd8c79a];

export function randomLook(r: () => number): Look {
  const pick = (a: number[]) => a[Math.floor(r() * a.length)];
  return {
    height: 1.58 + r() * 0.32, build: 0.88 + r() * 0.3, skin: pick(SKIN), top: pick(TOPS), bottom: pick(BOTTOMS), hair: pick(HAIR),
    shoes: r() < 0.5 ? 0x1b1b1b : 0x6a4a35, skirt: r() < 0.18, hat: r() < 0.16 ? pick(TOPS) : undefined, bag: r() < 0.4 ? pick(BOTTOMS) : undefined,
    coat: r() < 0.3, umbrella: r() < 0.55,
  };
}

export class Rig {
  root = new THREE.Group();        // origin at the feet, facing +z
  body = new THREE.Group();
  private hips = new THREE.Group(); private torso = new THREE.Group(); head = new THREE.Group();
  private armL = new THREE.Group(); private armR = new THREE.Group(); private foreL = new THREE.Group(); private foreR = new THREE.Group();
  private legL = new THREE.Group(); private legR = new THREE.Group(); private shinL = new THREE.Group(); private shinR = new THREE.Group();
  umbrella: THREE.Group | null = null;
  phase = Math.random() * 6;
  private cur = new Float32Array(16); private tgt = new Float32Array(16);

  static blob = false; static blobMaterial: THREE.Material | null = null;
  constructor(public look: Look, shadows = true) {
    const s = look.height / 1.75, b = look.build;
    const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(g, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.castShadow = shadows; parent.add(o); return o;
    };
    const skin = mat(look.skin, 0.7), top = mat(look.top), bottom = mat(look.bottom), shoes = mat(look.shoes, 0.6), hair = mat(look.hair, 0.95);
    this.root.add(this.body); this.body.scale.setScalar(s);
    if (Rig.blob) { const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), Rig.blobMaterial!); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.05; sh.renderOrder = 2; this.root.add(sh); }
    this.body.add(this.hips); this.hips.position.y = 0.92;
    add(this.hips, G.capsule, bottom, 0.15 * b, 0.1, 0.11 * b, 0, 0, 0);
    this.hips.add(this.torso); this.torso.position.y = 0.06;
    add(this.torso, G.capsule, top, 0.17 * b, 0.27, 0.115 * b, 0, 0.3, 0);
    add(this.torso, G.capsule, top, 0.2 * b, 0.05, 0.12 * b, 0, 0.5, 0).rotation.z = Math.PI / 2;
    if (look.coat) add(this.torso, G.cone, top, 0.24 * b, 0.55, 0.17 * b, 0, -0.1, 0);
    add(this.torso, G.capsule, skin, 0.045, 0.04, 0.045, 0, 0.62, 0);
    this.torso.add(this.head); this.head.position.y = 0.74;
    add(this.head, G.sphere, skin, 0.1, 0.12, 0.105, 0, 0, 0);
    add(this.head, G.sphere, hair, 0.106, 0.1, 0.112, 0, 0.035, -0.015);
    if (look.hat !== undefined) { add(this.head, G.sphere, mat(look.hat), 0.112, 0.07, 0.116, 0, 0.075, 0); add(this.head, G.box, mat(look.hat), 0.16, 0.012, 0.1, 0, 0.055, 0.1); }
    if (look.bag !== undefined) add(this.torso, G.box, mat(look.bag), 0.26 * b, 0.34, 0.12, 0, 0.32, -0.17);
    const arm = (side: number, a: THREE.Group, f: THREE.Group) => {
      this.torso.add(a); a.position.set(side * 0.215 * b, 0.5, 0);
      add(a, G.capsule, top, 0.048 * b, 0.2, 0.048 * b, 0, -0.14, 0);
      a.add(f); f.position.y = -0.29;
      add(f, G.capsule, look.coat ? top : skin, 0.04 * b, 0.19, 0.04 * b, 0, -0.13, 0);
      add(f, G.sphere, skin, 0.045, 0.055, 0.035, 0, -0.29, 0);
    };
    arm(1, this.armL, this.foreL); arm(-1, this.armR, this.foreR);
    const leg = (side: number, l: THREE.Group, sh: THREE.Group) => {
      this.hips.add(l); l.position.set(side * 0.085 * b, -0.04, 0);
      add(l, G.capsule, bottom, 0.072 * b, 0.28, 0.072 * b, 0, -0.21, 0);
      l.add(sh); sh.position.y = -0.44;
      add(sh, G.capsule, look.skirt ? skin : bottom, 0.055 * b, 0.3, 0.055 * b, 0, -0.2, 0);
      add(sh, G.box, shoes, 0.09, 0.07, 0.24, 0, -0.41, 0.05);
    };
    leg(1, this.legL, this.shinL); leg(-1, this.legR, this.shinR);
    if (look.skirt) add(this.hips, G.cone, bottom, 0.22 * b, 0.5, 0.2 * b, 0, -0.18, 0);
    if (look.umbrella) {
      const u = new THREE.Group();
      add(u, G.cone, mat([0x1f1f22, 0x8e2f2f, 0x2f5d8a, 0xd9a520][Math.floor(look.height * 100) % 4]), 0.62, 0.22, 0.62, 0, 0.78, 0);
      add(u, G.capsule, mat(0x222222), 0.008, 0.38, 0.008, 0, 0.38, 0);
      u.position.set(0, -0.3, 0.02); u.visible = false; this.foreR.add(u); this.umbrella = u;
    }
  }

  /** Blend towards a pose. speed is the ground speed (m/s) and drives the gait frequency. */
  animate(pose: Pose, dt: number, speed = 0, umbrellaOpen = false) {
    const t = this.tgt; t.fill(0);
    // indices: 0 legL 1 shinL 2 legR 3 shinR 4 armL.x 5 foreL 6 armR.x 7 foreR 8 torso.x 9 bodyY 10 body.x 11 armL.z 12 armR.z 13 head.x 14 head.y 15 torso.y
    const p = this.phase;
    if (pose === 'walk' || pose === 'run') {
      const run = pose === 'run', A = run ? 0.9 : 0.5;
      this.phase += dt * (run ? 2.1 + speed * 1.1 : 2.4 + speed * 2.6);
      const s = Math.sin(p), c = Math.cos(p);
      t[0] = -s * A; t[2] = s * A;
      t[1] = Math.max(0, -Math.sin(p - 1.1)) * (run ? 1.6 : 0.9); t[3] = Math.max(0, Math.sin(p - 1.1)) * (run ? 1.6 : 0.9);
      t[4] = s * A * 0.75; t[6] = -s * A * 0.75; t[5] = run ? -1.35 : -0.25; t[7] = run ? -1.35 : -0.25;
      t[8] = run ? 0.2 : 0.04; t[9] = Math.abs(c) * (run ? 0.05 : 0.025); t[15] = s * 0.08;
      t[11] = 0.06; t[12] = -0.06;
    } else if (pose === 'crouch') {
      this.phase += dt * (1 + speed * 4);
      const s = speed > 0.2 ? Math.sin(p) * 0.35 : 0;
      t[0] = -1.0 - s; t[2] = -1.0 + s; t[1] = 1.7; t[3] = 1.7; t[8] = 0.55; t[9] = -0.32; t[4] = -0.3; t[6] = -0.3; t[5] = -0.9; t[7] = -0.9;
    } else if (pose === 'sit') {
      t[0] = -1.5; t[2] = -1.5; t[1] = 1.5; t[3] = 1.5; t[9] = -0.42; t[4] = -0.5; t[6] = -0.5; t[5] = -0.7; t[7] = -0.7;
      this.phase += dt; t[13] = Math.sin(p * 0.4) * 0.08; t[14] = Math.sin(p * 0.23) * 0.3;
    } else if (pose === 'swim') {
      this.phase += dt * 3.2; const s = Math.sin(p);
      t[10] = 1.25; t[9] = -0.55; t[4] = -2.6 + s * 0.8; t[6] = -2.6 - s * 0.8; t[0] = s * 0.35; t[2] = -s * 0.35; t[13] = -1.0; t[11] = 0.4; t[12] = -0.4;
    } else if (pose === 'phone') {
      this.phase += dt; t[6] = -0.5; t[7] = -2.3; t[12] = -0.25; t[14] = 0.2; t[15] = Math.sin(p * 0.5) * 0.1; t[5] = -0.1;
    } else if (pose === 'talk') {
      this.phase += dt * 2.2; const s = Math.sin(p);
      t[4] = -0.35 + s * 0.2; t[5] = -1.1 + Math.sin(p * 1.7) * 0.35; t[7] = -0.5 + Math.cos(p * 1.3) * 0.3; t[6] = -0.15; t[14] = Math.sin(p * 0.6) * 0.18; t[13] = Math.sin(p * 0.9) * 0.06;
    } else if (pose === 'photo') {
      this.phase += dt; t[4] = -1.45; t[6] = -1.45; t[5] = -0.75; t[7] = -0.75; t[11] = -0.3; t[12] = 0.3; t[13] = -0.12;
    } else if (pose === 'wave') {
      this.phase += dt * 6; t[6] = -2.7; t[12] = -0.4; t[7] = -0.4 + Math.sin(p) * 0.4;
    } else if (pose === 'fall') {
      t[10] = -1.5; t[9] = -0.78; t[4] = -2.4; t[6] = -2.0; t[0] = 0.2; t[2] = -0.25; t[11] = 0.8; t[12] = -0.8;
    } else {
      this.phase += dt; t[8] = Math.sin(p * 0.9) * 0.015; t[11] = 0.05; t[12] = -0.05; t[5] = -0.08; t[7] = -0.08; t[14] = Math.sin(p * 0.31) * 0.15;
    }
    if (umbrellaOpen && this.umbrella && pose !== 'swim' && pose !== 'fall') { t[6] = -0.35; t[7] = -1.75; t[12] = -0.1; }
    if (this.umbrella) this.umbrella.visible = umbrellaOpen && pose !== 'swim' && pose !== 'fall';
    const k = Math.min(1, dt * 12), c = this.cur;
    for (let i = 0; i < 16; i++) c[i] = lerp(c[i], t[i], k);
    this.legL.rotation.x = c[0]; this.shinL.rotation.x = c[1]; this.legR.rotation.x = c[2]; this.shinR.rotation.x = c[3];
    this.armL.rotation.x = c[4]; this.foreL.rotation.x = c[5]; this.armR.rotation.x = c[6]; this.foreR.rotation.x = c[7];
    this.torso.rotation.x = c[8]; this.hips.position.y = 0.92 + c[9]; this.body.rotation.x = c[10];
    this.armL.rotation.z = c[11]; this.armR.rotation.z = c[12]; this.head.rotation.x = c[13]; this.head.rotation.y = c[14]; this.torso.rotation.y = c[15];
  }
}
