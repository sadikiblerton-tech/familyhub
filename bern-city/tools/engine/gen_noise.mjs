// Generates public/engine/noise64.bin: tileable 64^3 RG8 volume.
// R = Perlin-Worley (cloud shape), G = high frequency Worley fbm (erosion).
import { writeFileSync, mkdirSync } from 'node:fs';
const N = 64;
let seed = 1337;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
function worley(cells) {
  const pts = Array.from({ length: cells ** 3 }, () => [rnd(), rnd(), rnd()]);
  return (x, y, z) => {
    const fx = x * cells, fy = y * cells, fz = z * cells, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    let m = 9;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const a = (ix + i + cells) % cells, b = (iy + j + cells) % cells, c = (iz + k + cells) % cells;
      const p = pts[(c * cells + b) * cells + a];
      const dx = ix + i + p[0] - fx, dy = iy + j + p[1] - fy, dz = iz + k + p[2] - fz;
      m = Math.min(m, dx * dx + dy * dy + dz * dz);
    }
    return 1 - Math.min(1, Math.sqrt(m));
  };
}
function perlin(cells) {
  const g = Array.from({ length: cells ** 3 }, () => { const t = rnd() * 6.2832, c = rnd() * 2 - 1, s = Math.sqrt(1 - c * c); return [s * Math.cos(t), s * Math.sin(t), c]; });
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10), mix = (a, b, t) => a + (b - a) * t;
  return (x, y, z) => {
    const fx = x * cells, fy = y * cells, fz = z * cells, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    const dx = fx - ix, dy = fy - iy, dz = fz - iz, v = [];
    for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const q = g[(((iz + k) % cells) * cells + ((iy + j) % cells)) * cells + ((ix + i) % cells)];
      v.push(q[0] * (dx - i) + q[1] * (dy - j) + q[2] * (dz - k));
    }
    const u = f(dx), w = f(dy), t = f(dz);
    return mix(mix(mix(v[0], v[1], u), mix(v[2], v[3], u), w), mix(mix(v[4], v[5], u), mix(v[6], v[7], u), w), t);
  };
}
const p = [3, 6, 12, 24].map(perlin), w = [4, 8, 16].map(worley), h = [10, 20, 32].map(worley);
const R = new Float32Array(N ** 3), G = new Float32Array(N ** 3);
for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
  const a = (x + .5) / N, b = (y + .5) / N, c = (z + .5) / N;
  const per = p[0](a, b, c) + p[1](a, b, c) * .5 + p[2](a, b, c) * .25 + p[3](a, b, c) * .12;
  const wor = w[0](a, b, c) * .625 + w[1](a, b, c) * .25 + w[2](a, b, c) * .125;
  R[o] = (per * .55 + .5) * .6 + wor * .6;
  G[o] = h[0](a, b, c) * .625 + h[1](a, b, c) * .25 + h[2](a, b, c) * .125;
}
// Rank-free normalisation to 0..1 using 0.5/99.5 percentiles.
const norm = (A) => { const s = Float32Array.from(A).sort(), lo = s[(s.length * .005) | 0], hi = s[(s.length * .995) | 0]; return A.map((v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)))); };
const r = norm(R), g = norm(G), out = new Uint8Array(N ** 3 * 2);
for (let i = 0; i < r.length; i++) { out[i * 2] = r[i] * 255; out[i * 2 + 1] = g[i] * 255; }
mkdirSync('public/engine', { recursive: true });
writeFileSync('public/engine/noise64.bin', out);
console.log('noise64.bin', out.length);
