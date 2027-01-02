// Short walking paths around cars, pillars and walls: A* on a 25 cm grid that is tested against the physics world only where it is needed.
import * as THREE from 'three';
import { GROUP } from '../core/types';
import { groups, type Physics } from '../physics/physics';

const C = .25, N = 72;
export function walkPath(phys: Physics, from: THREE.Vector3, to: THREE.Vector3, radius = .30): THREE.Vector3[] | null {
  const R = phys.R, W = phys.world, g = groups(0xffff, GROUP.STATIC | GROUP.VEHICLE | GROUP.DOOR), cap = new R.Capsule(.45, radius), slim = new R.Capsule(.45, .2), cx = (from.x + to.x) / 2, cz = (from.z + to.z) / 2, H = new Map<number, number | null>(), half = N / 2; if (from.distanceTo(to) > N * C * .8) return null;
  const px = (i: number) => cx + (i - half) * C, key = (i: number, j: number) => i * N + j, id = { x: 0, y: 0, z: 0, w: 1 };
  const free = (x: number, y: number, z: number, s = cap) => !W.intersectionWithShape({ x, y: y + .42 + .45 + s.radius, z }, id, s, R.QueryFilterFlags.EXCLUDE_SENSORS, g);
  const cell = (i: number, j: number, y: number): number | null => { const k = key(i, j), h = H.get(k); if (h !== undefined) return h; const q = phys.groundAt(px(i), cz + (j - half) * C, y + .5, 1.2), v = q && Math.abs(q.y - y) < .3 && free(px(i), q.y, cz + (j - half) * C) ? q.y : null; H.set(k, v); return v; };
  const ix = (x: number) => Math.round((x - cx) / C + half), iz = (z: number) => Math.round((z - cz) / C + half), si = ix(from.x), sj = iz(from.z), ti = ix(to.x), tj = iz(to.z), open: [number, number, number, number][] = [[0, si, sj, from.y]], G = new Map<number, number>([[key(si, sj), 0]]), prev = new Map<number, number>(), closed = new Set<number>(); let end = -1;
  while (open.length) { let b = 0; for (let q = 1; q < open.length; q++) if (open[q][0] < open[b][0]) b = q; const [, i, j, y] = open.splice(b, 1)[0], k = key(i, j); if (closed.has(k)) continue; closed.add(k); if (Math.hypot(i - ti, j - tj) <= 1) { end = k; break; } if (closed.size > 2600) break;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { if (!a && !c) continue; const m = i + a, n = j + c, kk = key(m, n); if (m < 1 || n < 1 || m >= N - 1 || n >= N - 1 || closed.has(kk)) continue; const v = cell(m, n, y); if (v === null) continue; if (a && c && (cell(i + a, j, y) === null || cell(i, j + c, y) === null)) continue; const cost = G.get(k)! + Math.hypot(a, c); if (cost < (G.get(kk) ?? Infinity)) { G.set(kk, cost); prev.set(kk, k); open.push([cost + Math.hypot(m - ti, n - tj), m, n, v]); } } }
  if (end < 0) return null; const pts: THREE.Vector3[] = []; for (let k: number | undefined = end; k !== undefined; k = prev.get(k)) pts.unshift(new THREE.Vector3(px(Math.floor(k / N)), H.get(k) ?? from.y, cz + (k % N - half) * C)); pts[0].copy(from); pts.push(to.clone());
  // pull the string: drop every corner that can be cut in a straight line
  const clear = (a: THREE.Vector3, b: THREE.Vector3) => { const n = Math.ceil(a.distanceTo(b) / .12); for (let i = 1; i < n; i++) { const t = i / n; if (!free(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, i < 4 ? slim : cap)) return false; } return true; };
  const out: THREE.Vector3[] = []; let a = 0; while (a < pts.length - 1) { let b = pts.length - 1; while (b > a + 1 && !clear(pts[a], pts[b])) b--; out.push(pts[b]); a = b; } return out;
}
