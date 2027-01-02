// Moves solid street furniture, masts and trees out of the car lanes (run after pack.mjs and after trees.py place, repeatable): node tools/city/clear_lanes.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const P = new URL('../../public/', import.meta.url), J = (f) => JSON.parse(readFileSync(new URL(f, P))), lanes = J('world/roads.json').lanes.filter((l) => !l.rail && !l.narrow), N = 13, cell = new Map();
for (const l of lanes) for (let i = 0; i + 1 < l.pts.length; i++) { const a = l.pts[i], b = l.pts[i + 1]; for (let x = Math.floor((Math.min(a[0], b[0]) - 4) / 8); x <= Math.floor((Math.max(a[0], b[0]) + 4) / 8); x++) for (let z = Math.floor((Math.min(a[2], b[2]) - 4) / 8); z <= Math.floor((Math.max(a[2], b[2]) + 4) / 8); z++) { const k = x + ',' + z; if (!cell.has(k)) cell.set(k, []); cell.get(k).push([a, b, l.width / 2]); } }
/** Distance to the nearest lane edge (negative inside) and the direction away from that lane. */
function worst(x, z) { let m = 9, nx = 0, nz = 0; for (const [a, b, w] of cell.get(Math.floor(x / 8) + ',' + Math.floor(z / 8)) ?? []) { const dx = b[0] - a[0], dz = b[2] - a[2], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1e-9))), ex = x - a[0] - dx * t, ez = z - a[2] - dz * t, d = Math.hypot(ex, ez); if (d - w < m) { m = d - w; nx = ex / (d || 1); nz = ez / (d || 1); } } return [m, nx, nz]; }
const R = { mast: .2, lamp: .25, lampp: .25, hydrant: .3, barrier: .15, stop27: .2, sign: .2, signal: .25, bollard: .15, cabinet: .5, dumpster: .9, bike0: .4, bench: .6, bin: .3, shrub: .5, hedge: .4 }, TREE = .5;
for (const [f, trees] of [['instances', false], ['veg', true]]) {
  const h = J(`models/props/${f}.json`), u = new URL(`models/props/${f}.bin`, P), b = readFileSync(u), D = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), out = {};
  for (const [name, off, n] of h.sets) { const r = R[name] ?? (trees ? undefined : R[name.replace(/\d+$/, '')]) ?? (trees ? TREE : 0); if (!r) continue; for (let i = off; i < off + n; i++) { const o = i * N; let [d, nx, nz] = worst(D[o], D[o + 2]); if (d >= r - .02 || D[o + 1] < -80) continue; const x0 = D[o], z0 = D[o + 2]; let x = x0, z = z0, ok = false;
    if (name === 'mast') { for (let k = .1; k <= 1 && !ok; k += .1) { x = x0 + Math.sin(D[o + 3]) * k; z = z0 + Math.cos(D[o + 3]) * k; ok = worst(x, z)[0] >= r; } } // towards the track only, at least 1.75 m from its centre
    else for (let k = 0; k < 12 && !ok; k++) { [d, nx, nz] = worst(x, z); ok = d >= r - .01; if (!ok) { x += nx * (r - d); z += nz * (r - d); } }
    if (ok && Math.hypot(x - x0, z - z0) < 2.2) { D[o] = x; D[o + 2] = z; (out[name] ??= [0, 0])[0]++; } else { D[o + 1] = -90; D[o + 4] = D[o + 5] = .001; (out[name] ??= [0, 0])[1]++; } } }
  writeFileSync(u, Buffer.from(D.buffer)); console.log(f, 'moved/removed', JSON.stringify(out));
}
