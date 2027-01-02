// The duvet lies over the sleeper: it is lifted by the body below it and is pushed aside when the figure gets up.
import * as THREE from 'three';

interface Rig { joint(name: string, out?: THREE.Vector3): THREE.Vector3 }
/** Limbs as tapered capsules: joint, joint, radius at either end. */
const LIMBS: [string, string, number, number][] = [['pelvis', 'spine_03', 0.125, 0.135], ['thigh_l', 'calf_l', 0.10, 0.07], ['thigh_r', 'calf_r', 0.10, 0.07], ['calf_l', 'foot_l', 0.07, 0.055], ['calf_r', 'foot_r', 0.07, 0.055], ['foot_l', 'ball_l', 0.065, 0.05], ['foot_r', 'ball_r', 0.065, 0.05], ['upperarm_l', 'lowerarm_l', 0.06, 0.05], ['upperarm_r', 'lowerarm_r', 0.06, 0.05], ['lowerarm_l', 'hand_l', 0.05, 0.045], ['lowerarm_r', 'hand_r', 0.05, 0.045]];
const N = LIMBS.length, smooth = THREE.MathUtils.smoothstep, CELL = 0.04;

export class Duvet {
  readonly mesh: THREE.Mesh; private rest: Float32Array; private lift: Float32Array; private low: Float32Array; private work: Float32Array; private soft: Float32Array; private tmp: Float32Array; private x0 = 1e9; private z0 = 1e9; private nx = 0; private top = -1e9; /** Height of the mattress. */ private low0 = 0;
  private limb = new Float32Array(N * 8); private last = new Float32Array(N * 8); private inv = new THREE.Matrix4(); private v = new THREE.Vector3(); private slide = 0; private still = 0;
  /** 1 covers the sleeper, 0 is thrown back. */ cover = 0;

  /** Takes the two sides of the duvet out of the bed linen: the only connected parts with more than 8000 points. */
  static find(pieces: THREE.Mesh[]): Duvet | null {
    for (const m of pieces) {
      const g = m.geometry, ix = g.index, pos = g.getAttribute('position'); if (!/linen/.test((m.material as THREE.Material).name) || !ix || m.userData.room !== 0) continue;
      const par = new Int32Array(pos.count).map((_, i) => i), f = (a: number) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
      for (let i = 0; i < ix.count; i += 3) { const a = f(ix.getX(i)); par[f(ix.getX(i + 1))] = a; par[f(ix.getX(i + 2))] = a; }
      const size = new Map<number, number>(); for (let i = 0; i < pos.count; i++) { const r = f(i); size.set(r, (size.get(r) ?? 0) + 1); }
      const keep: number[] = [], own: number[] = [], id = new Map<number, number>(); let wide = 0;
      for (let i = 0; i < ix.count; i += 3) { const big = size.get(f(ix.getX(i)))! > 8000; for (let k = 0; k < 3; k++) { const a = ix.getX(i + k); if (!big) { keep.push(a); continue; } let b = id.get(a); if (b === undefined) { id.set(a, b = id.size); wide = Math.max(wide, pos.getZ(a)); } own.push(b); } }
      if (!own.length || wide > 58.5) continue;
      const q = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) { const T = a.array.constructor as new (n: number) => Float32Array, o = new T(id.size * a.itemSize); for (const [from, to] of id) for (let c = 0; c < a.itemSize; c++) o[to * a.itemSize + c] = k === 'normal' || k === 'position' ? a.getComponent(from, c) : readRaw(a, from, c); q.setAttribute(k, new THREE.BufferAttribute(o, a.itemSize, k === 'position' || k === 'normal' ? false : a.normalized)); }
      const n = q.getAttribute('normal'); if (!(n.array instanceof Float32Array)) q.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from({ length: id.size * 3 }, () => 0), 3));
      q.setIndex(own); const rest = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) rest.setAttribute(k, g.attributes[k]); rest.setIndex(keep); rest.boundingBox = g.boundingBox; rest.boundingSphere = g.boundingSphere; m.geometry = rest;
      const d = new THREE.Mesh(q, m.material); d.name = 'DUVET'; d.castShadow = m.castShadow; d.receiveShadow = m.receiveShadow; d.layers.mask = m.layers.mask; Object.assign(d.userData, m.userData); d.position.copy(m.position); d.quaternion.copy(m.quaternion); d.scale.copy(m.scale); m.parent!.add(d); return new Duvet(d);
    }
    return null;
  }
  private constructor(mesh: THREE.Mesh) {
    this.mesh = mesh; const p = mesh.geometry.getAttribute('position') as THREE.BufferAttribute; p.setUsage(THREE.DynamicDrawUsage); (mesh.geometry.getAttribute('normal') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.rest = Float32Array.from(p.array as Float32Array); const P = this.rest, n = p.count; let x1 = -1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) { this.x0 = Math.min(this.x0, P[i * 3]); x1 = Math.max(x1, P[i * 3]); this.z0 = Math.min(this.z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]); this.top = Math.max(this.top, P[i * 3 + 1]); }
    this.nx = Math.ceil((x1 - this.x0) / CELL) + 1; this.low = new Float32Array(this.nx * (Math.ceil((z1 - this.z0) / CELL) + 1)).fill(1e9);
    // lowest layer above every spot of the mattress; the folded part keeps its layers when it is lifted
    for (let i = 0; i < n; i++) { const c = this.cell(P[i * 3], P[i * 3 + 2]); if (P[i * 3 + 1] > this.top - 0.22) this.low[c] = Math.min(this.low[c], P[i * 3 + 1]); }
    const M = this.low.length, nx = this.nx; this.lift = new Float32Array(M); this.work = new Float32Array(M); this.soft = new Float32Array(M); this.tmp = new Float32Array(M);
    for (let c = 0; c < M; c++) { let l = 1e9; for (let dz = -1; dz < 2; dz++) for (let dx = -1; dx < 2; dx++) { const X = c % nx + dx, k = c + dz * nx + dx; if (X >= 0 && X < nx && k >= 0 && k < M) l = Math.min(l, this.low[k]); } this.soft[c] = l < 1e8 ? l : this.top - 0.1; } blur(this.soft, this.tmp, nx, M / nx); this.low.set(this.tmp);
    this.low0 = this.top - 0.22; mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3((this.x0 + x1) / 2, this.top - 0.2, (this.z0 + z1) / 2), 2); mesh.geometry.boundingBox = null; this.shape(); this.normals();
  }
  private cell(x: number, z: number) { return Math.max(0, Math.min(this.low.length - 1, Math.floor((z - this.z0) / CELL) * this.nx + Math.floor((x - this.x0) / CELL))); }

  /** Call once per picture while the figure lies or gets up. */
  update(rig: Rig, dt: number) {
    const L = this.limb, want = this.cover ? 0.02 : 0.3; this.mesh.updateWorldMatrix(true, false); this.inv.copy(this.mesh.matrixWorld).invert();
    LIMBS.forEach(([a, b, r0, r1], i) => { const v = rig.joint(a, this.v).applyMatrix4(this.inv); L[i * 8] = v.x; L[i * 8 + 1] = v.y; L[i * 8 + 2] = v.z; L[i * 8 + 3] = r0; rig.joint(b, v).applyMatrix4(this.inv); L[i * 8 + 4] = v.x; L[i * 8 + 5] = v.y; L[i * 8 + 6] = v.z; L[i * 8 + 7] = r1; });
    let move = Math.abs(want - this.slide); for (let i = 0; i < L.length; i++) move = Math.max(move, Math.abs(L[i] - this.last[i])); this.still = move > 0.003 ? 0 : this.still + 1; if (this.still > 12) return;
    this.last.set(L); this.slide += (want - this.slide) * (1 - Math.exp(-dt * 3.2)); this.shape(dt); this.normals();
  }
  /** At once in the final position, for a cut. */
  settle(rig: Rig) { this.slide = this.cover ? 0.02 : 0.3; this.still = 0; for (let i = 0; i < 2; i++) this.update(rig, 1); this.still = 0; }

  /** The lift is worked out on a grid, widened and smoothed there, and read from it for every point: the cloth gets no steps and no spikes. */
  private shape(dt = 1) {
    const P = this.rest, a = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, O = a.array as Float32Array, L = this.limb, T = this.top, up = 1 - Math.exp(-dt * 20), down = 1 - Math.exp(-dt * 6), on = 1 - smooth(L[1], this.low0 + 0.34, this.low0 + 0.52);
    const nx = this.nx, W = this.lift, H = this.work, B = this.soft, low = this.low, nz = low.length / nx;
    for (let c = 0; c < low.length; c++) {
      const x = this.x0 + (c % nx + 0.5) * CELL, z = this.z0 + (Math.floor(c / nx) + 0.5) * CELL; let h = -1e9;
      if (on > 0) for (let k = 0; k < N; k++) {
        if (k > 6 && !this.cover) continue;
        const o = k * 8, steep = k ? 0.3 : 0.09, ax = L[o], az = L[o + 2], ex = L[o + 4] - ax, ez = L[o + 6] - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez + 1e-6))), d = Math.hypot(x - ax - ex * t, z - az - ez * t), r = L[o + 3] + (L[o + 7] - L[o + 3]) * t;
        // limbs that stand up no longer carry the cloth
        const m = L[o + 1] + (L[o + 5] - L[o + 1]) * t - 0.6 * smooth(Math.abs(L[o + 5] - L[o + 1]), steep, steep + 0.12);
        // the cloth follows the round top and then hangs down in a straight line
        const s = r * 0.8, q = d < s ? m + Math.sqrt(r * r - d * d) : m + r * 0.6 - (d - s) * 0.8; if (q > h) h = q;
      }
      const w = h > -1e8 && low[c] < 1e8 ? h + 0.03 - low[c] : 0; H[c] = on * (w > 0.05 ? w : w > -0.05 ? (w + 0.05) * (w + 0.05) * 5 : 0);
    }
    blur(H, B, nx, nz); blur(B, this.tmp, nx, nz); for (let c = 0; c < W.length; c++) { const w = Math.max(H[c], this.tmp[c]); W[c] += (w - W[c]) * (w > W[c] ? up : down); }
    for (let i = 0; i < a.count; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z0 = P[i * 3 + 2], z = z0 + this.slide * (1 - smooth(x, 8.95, 9.5)) * (1 - smooth(z0, 56.05, 57.15));
      const gx = Math.max(0, Math.min(nx - 1.001, (x - this.x0) / CELL - 0.5)), gz = Math.max(0, Math.min(nz - 1.001, (z - this.z0) / CELL - 0.5)), ix = Math.floor(gx), c = Math.floor(gz) * nx + ix, u = gx - ix, v = gz - Math.floor(gz);
      // the seam at the chest stays low
      O[i * 3] = x; O[i * 3 + 1] = y + ((W[c] * (1 - u) + W[c + 1] * u) * (1 - v) + (W[c + nx] * (1 - u) + W[c + nx + 1] * u) * v) * smooth(y, T - 0.42, T - 0.2) * smooth(z, 55.93, 56.16); O[i * 3 + 2] = z;
    }
    a.needsUpdate = true;
  }
  private normals() {
    const g = this.mesh.geometry, p = g.getAttribute('position').array as Float32Array, a = g.getAttribute('normal') as THREE.BufferAttribute, n = a.array as Float32Array, ix = g.index!.array; n.fill(0);
    for (let i = 0; i < ix.length; i += 3) {
      const a0 = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ux = p[b] - p[a0], uy = p[b + 1] - p[a0 + 1], uz = p[b + 2] - p[a0 + 2], vx = p[c] - p[a0], vy = p[c + 1] - p[a0 + 1], vz = p[c + 2] - p[a0 + 2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx;
      n[a0] += X; n[a0 + 1] += Y; n[a0 + 2] += Z; n[b] += X; n[b + 1] += Y; n[b + 2] += Z; n[c] += X; n[c + 1] += Y; n[c + 2] += Z;
    }
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } a.needsUpdate = true;
  }
}
/** Mean over 3 x 3 cells with the middle counted more. */
function blur(a: Float32Array, out: Float32Array, nx: number, nz: number) {
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) { const l = x ? -1 : 0, r = x < nx - 1 ? 1 : 0, c = z * nx + x, n = z ? c - nx : c, s = z < nz - 1 ? c + nx : c; out[c] = (a[n + l] + a[n + r] + a[s + l] + a[s + r] + 2 * (a[n] + a[s] + a[c + l] + a[c + r]) + 4 * a[c]) / 16; }
}
/** Stored number without the scaling of normalised attributes; also right for interleaved data. */
function readRaw(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, c: number): number { return 'data' in a ? a.data.array[i * a.data.stride + a.offset + c] : a.array[i * a.itemSize + c]; }
