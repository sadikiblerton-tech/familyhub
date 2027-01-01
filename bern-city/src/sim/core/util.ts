// Small helpers without any dependency on three.js or the browser, so that the simulation runs in node as well.
export type P2 = [number, number];
export type P3 = [number, number, number];

/** Seeded generator (mulberry32). Every random decision of the simulation goes through one of these. */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number { let t = (this.s += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  int(n: number): number { return Math.floor(this.next() * n); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(a: readonly T[]): T { return a[this.int(a.length)]; }
  /** Index drawn with the given weights; −1 when all are zero. */
  weighted(w: readonly number[]): number { let t = 0; for (const x of w) t += x; if (t <= 0) return -1; let r = this.next() * t; for (let i = 0; i < w.length; i++) { r -= w[i]; if (r < 0) return i; } return w.length - 1; }
  /** Approximately normal, clamped to ±2.5 sigma. */
  normal(m: number, sd: number): number { let s = 0; for (let i = 0; i < 6; i++) s += this.next(); return m + sd * Math.max(-2.5, Math.min(2.5, (s - 3) * 1.414)); }
}
export const hash = (a: number, b = 0, c = 0): number => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x3c6ef372, 0xc2b2ae35) ^ Math.imul(c + 0x1b873593, 0x27d4eb2f); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
export const clamp = (x: number, a: number, b: number): number => x < a ? a : x > b ? b : x;
export const wrap = (a: number): number => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** Arc-length parametrised 3D line, resampled to about `step` metres and lightly smoothed with fixed ends. */
export class Path {
  readonly n: number; readonly len: number; readonly ds: number;
  readonly x: Float64Array; readonly y: Float64Array; readonly z: Float64Array; readonly h: Float64Array; readonly k: Float64Array;
  constructor(pts: readonly (readonly number[])[], step = 0.5, smoothing = 0) {
    let p = Path.resample(pts, step);
    for (let it = 0; it < smoothing; it++) { const q = p.map((v) => v.slice()); for (let i = 1; i < p.length - 1; i++) for (let c = 0; c < 3; c++) q[i][c] = p[i][c] * 0.5 + (p[i - 1][c] + p[i + 1][c]) * 0.25; p = q; }
    if (smoothing) p = Path.resample(p, step);
    const n = this.n = p.length; this.x = new Float64Array(n); this.y = new Float64Array(n); this.z = new Float64Array(n); this.h = new Float64Array(n); this.k = new Float64Array(n); let L = 0;
    for (let i = 0; i < n; i++) { this.x[i] = p[i][0]; this.y[i] = p[i][1]; this.z[i] = p[i][2]; if (i) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]); }
    this.len = L; this.ds = L / (n - 1);
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); this.h[i] = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]); }
    const w = Math.max(1, Math.round(1.5 / this.ds)); for (let i = 0; i < n; i++) { const a = Math.max(0, i - w), b = Math.min(n - 1, i + w); this.k[i] = b > a ? wrap(this.h[b] - this.h[a]) / ((b - a) * this.ds) : 0; }
  }
  private static resample(pts: readonly (readonly number[])[], step: number): number[][] {
    const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2])); const L = Math.max(1e-3, acc[acc.length - 1]), n = Math.max(2, Math.round(L / step) + 1), out: number[][] = []; let j = 1;
    for (let i = 0; i < n; i++) { const s = L * i / (n - 1); while (j < pts.length - 1 && acc[j] < s) j++; const d = acc[j] - acc[j - 1], t = d > 1e-9 ? clamp((s - acc[j - 1]) / d, 0, 1) : 0, a = pts[j - 1], b = pts[j]; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); } return out;
  }
  /** Position at s; continues straight beyond both ends. */
  at(s: number, o: P3): P3 {
    const u = s / this.ds, e = this.n - 1;
    if (u <= 0) { const h = this.h[0]; o[0] = this.x[0] + Math.sin(h) * s; o[1] = this.y[0]; o[2] = this.z[0] + Math.cos(h) * s; return o; }
    if (u >= e) { const h = this.h[e], r = s - this.len; o[0] = this.x[e] + Math.sin(h) * r; o[1] = this.y[e]; o[2] = this.z[e] + Math.cos(h) * r; return o; }
    const i = Math.floor(u), t = u - i; o[0] = this.x[i] + (this.x[i + 1] - this.x[i]) * t; o[1] = this.y[i] + (this.y[i + 1] - this.y[i]) * t; o[2] = this.z[i] + (this.z[i + 1] - this.z[i]) * t; return o;
  }
  heading(s: number): number { const u = clamp(s / this.ds, 0, this.n - 1), i = Math.min(this.n - 2, Math.floor(u)); return this.h[i] + wrap(this.h[i + 1] - this.h[i]) * (u - i); }
  curv(s: number): number { return this.k[clamp(Math.round(s / this.ds), 0, this.n - 1)]; }
  /** Closest parameter to (x,z), optionally limited to a window. */
  project(x: number, z: number, s0 = 0, s1 = Infinity): { s: number; d: number } {
    const a = clamp(Math.floor(s0 / this.ds), 0, this.n - 2), b = clamp(Math.ceil(s1 / this.ds), a + 1, this.n - 1); let bd = Infinity, bs = 0;
    for (let i = a; i < b; i++) { const ex = this.x[i + 1] - this.x[i], ez = this.z[i + 1] - this.z[i], l2 = ex * ex + ez * ez || 1e-9, t = clamp(((x - this.x[i]) * ex + (z - this.z[i]) * ez) / l2, 0, 1), dx = x - this.x[i] - ex * t, dz = z - this.z[i] - ez * t, d = dx * dx + dz * dz; if (d < bd) { bd = d; bs = (i + t) * this.ds; } }
    return { s: bs, d: Math.sqrt(bd) };
  }
  slice(a: number, b: number): number[][] { const o: number[][] = [], n = Math.max(1, Math.round((b - a) / 0.5)), p: P3 = [0, 0, 0]; for (let i = 0; i <= n; i++) { this.at(a + (b - a) * i / n, p); o.push([p[0], p[1], p[2]]); } return o; }
}

export function inRing(x: number, z: number, r: readonly (readonly number[])[]): boolean { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }

/** Separating axis test for two rectangles given by centre, heading and half sizes. */
export function obbHit(ax: number, az: number, ah: number, al: number, aw: number, bx: number, bz: number, bh: number, bl: number, bw: number): boolean {
  const dx = bx - ax, dz = bz - az; if (dx * dx + dz * dz > (al + aw + bl + bw) ** 2) return false;
  const fa = [Math.sin(ah), Math.cos(ah)], fb = [Math.sin(bh), Math.cos(bh)];
  for (const [ux, uz] of [fa, [fa[1], -fa[0]], fb, [fb[1], -fb[0]]]) {
    const ra = al * Math.abs(fa[0] * ux + fa[1] * uz) + aw * Math.abs(fa[1] * ux - fa[0] * uz), rb = bl * Math.abs(fb[0] * ux + fb[1] * uz) + bw * Math.abs(fb[1] * ux - fb[0] * uz);
    if (Math.abs(dx * ux + dz * uz) > ra + rb) return false;
  }
  return true;
}
/** Bucket grid for points. */
export class Grid<T> {
  private m = new Map<number, T[]>();
  constructor(readonly cell: number) {}
  private key(i: number, j: number): number { return (i + 4096) * 8192 + (j + 4096); }
  clear(): void { this.m.clear(); }
  add(x: number, z: number, v: T): void { const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)); const a = this.m.get(k); if (a) a.push(v); else this.m.set(k, [v]); }
  near(x: number, z: number, r: number, f: (v: T) => void): void { const c = this.cell, i0 = Math.floor((x - r) / c), i1 = Math.floor((x + r) / c), j0 = Math.floor((z - r) / c), j1 = Math.floor((z + r) / c); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = this.m.get(this.key(i, j)); if (a) for (const v of a) f(v); } }
}
