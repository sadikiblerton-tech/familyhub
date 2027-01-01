// Clip library (public/models/character/anims.json + .bin): local bone rotations, pelvis offset and foot channels.
import { type Arr, fract } from './mathx';

export interface ClipInfo {
  frames: number; off: number; foff: number; loop: boolean; gait?: boolean; run?: boolean; upper?: boolean; back?: boolean;
  stride: number; duty: number; land: number; speed: number; dir: [number, number]; dur: number;
}
export interface AnimMeta {
  bones: string[]; fps: number; rest: { pelvis: number[]; ankle: number; ball: number[]; heel: number; l1: number; l2: number; leg: number }; clips: Record<string, ClipInfo>;
}
/** Foot channel indices: print x, print z, print yaw, pitch, lift, toe bend, contact; seven per foot after the pelvis offset. */
export const CH = 17;

export class Clip {
  readonly dur: number; readonly q: Int16Array; readonly c: Float32Array; readonly n: number;
  /** Arms that actually move in an upper-body clip. */
  armL = true; armR = true;
  constructor(readonly name: string, readonly info: ClipInfo, private nb: number, buf: ArrayBuffer, fps: number) {
    this.n = info.frames; this.q = new Int16Array(buf, info.off, this.n * nb * 4); this.c = new Float32Array(buf, info.foff, this.n * CH);
    this.dur = info.gait ? 1 : info.loop ? this.n / fps : (this.n - 1) / fps;
  }
  /** Adds the clip at time t (phase 0..1 for gaits) with weight w: rotations as a hemisphere-aligned sum, channels linearly. */
  add(t: number, w: number, Q: Arr, C: Arr) {
    const nb = this.nb, n = this.n; let f: number;
    if (this.info.loop) f = fract(t / this.dur) * n; else f = Math.max(0, Math.min(n - 1, (t / this.dur) * (n - 1)));
    const i = Math.min(n - 1, Math.floor(f)), j = this.info.loop ? (i + 1) % n : Math.min(n - 1, i + 1), k = f - i, q = this.q, a = i * nb * 4, b = j * nb * 4, u = (1 - k) / 32767, v = k / 32767;
    for (let o = 0; o < nb * 4; o += 4) {
      const ax = q[a + o], ay = q[a + o + 1], az = q[a + o + 2], aw = q[a + o + 3], bx = q[b + o], by = q[b + o + 1], bz = q[b + o + 2], bw = q[b + o + 3];
      const s = ax * bx + ay * by + az * bz + aw * bw < 0 ? -v : v, x = ax * u + bx * s, y = ay * u + by * s, z = az * u + bz * s, r = aw * u + bw * s;
      const h = x * Q[o] + y * Q[o + 1] + z * Q[o + 2] + r * Q[o + 3] < 0 ? -w : w;
      Q[o] += x * h; Q[o + 1] += y * h; Q[o + 2] += z * h; Q[o + 3] += r * h;
    }
    const c = this.c, ca = i * CH, cb = j * CH; for (let o = 0; o < CH; o++) C[o] += (c[ca + o] * (1 - k) + c[cb + o] * k) * w;
  }
  /** Foot channels only (gait clips, phase 0..1). */
  chan(t: number, w: number, C: Arr) { const n = this.n, f = fract(t) * n, i = Math.min(n - 1, Math.floor(f)), j = (i + 1) % n, k = f - i, c = this.c; for (let o = 0; o < CH; o++) C[o] += (c[i * CH + o] * (1 - k) + c[j * CH + o] * k) * w; }
}
export function normalise(Q: Arr, nb: number) { for (let o = 0; o < nb * 4; o += 4) { const l = 1 / (Math.hypot(Q[o], Q[o + 1], Q[o + 2], Q[o + 3]) || 1); Q[o] *= l; Q[o + 1] *= l; Q[o + 2] *= l; Q[o + 3] *= l; } }

export class AnimSet {
  readonly clips = new Map<string, Clip>(); readonly id = new Map<string, number>(); readonly nb: number; readonly parent: Int16Array;
  constructor(readonly meta: AnimMeta, buf: ArrayBuffer) {
    this.nb = meta.bones.length; meta.bones.forEach((n, i) => this.id.set(n, i)); this.parent = new Int16Array(this.nb).fill(-1);
    for (const [n, c] of Object.entries(meta.clips)) this.clips.set(n, new Clip(n, c, this.nb, buf, meta.fps));
    const idle = this.clips.get('idle')!;
    for (const c of this.clips.values()) if (c.info.upper) for (const s of ['l', 'r'] as const) {
      let d = 0; for (const b of ['upperarm', 'lowerarm', 'hand']) { const o = this.id.get(`${b}_${s}`)! * 4; for (let f = 0; f < c.n; f += 4) { let dot = 0; for (let k = 0; k < 4; k++) dot += c.q[f * this.nb * 4 + o + k] * idle.q[o + k]; d = Math.max(d, 1 - Math.abs(dot) / 32767 / 32767); } }
      if (d < 0.002) { if (s === 'l') c.armL = false; else c.armR = false; }
    }
  }
  get(n: string): Clip { const c = this.clips.get(n); if (!c) throw new Error(`Animation fehlt: ${n}`); return c; }
}
