// Route search on the real lane graph (one-way streets, turn bans and lane directions come from the lane successors) and on the footpath graph.
type P3 = [number, number, number] | number[];
export interface LaneDef { id: string; road?: string; pts: number[][]; width: number; speed: number; next: string[]; left?: string; right?: string; junction?: string; turn?: string; entry?: boolean; exit?: boolean; narrow?: number | boolean; rail?: boolean }
export interface RoadData { roads: { id: string; name?: string; class: string; pts: number[][]; oneway?: boolean }[]; lanes: LaneDef[]; stops: { id: string; name: string; mode: string; x: number; z: number; platform?: number[][] }[]; foot: { nodes: number[][]; edges: [number, number, string][] } }
/** Instruction at `at` metres from the start of the route. */
export interface Step { at: number; turn: 'left' | 'right' | 'straight' | 'uturn' | 'arrive'; name: string }
export interface Route { kind: 'car' | 'foot'; pts: number[][]; cum: number[]; length: number; seconds: number; steps: Step[]; lanes: string[] }

interface Lane { d: LaneDef; i: number; len: number; cum: number[]; name: string }
const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
class Heap { k: number[] = []; v: number[] = [];
  push(key: number, val: number) { const { k, v } = this; let i = k.length; k.push(key); v.push(val); while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; }
  pop(): number { const { k, v } = this, out = v[0], key = k.pop()!, val = v.pop()!; const n = k.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = key; v[i] = val; } return out; }
  get size() { return this.k.length; } }

/** Position on a polyline closest to (x, z): [distance, arc length, segment]. */
export function project(pts: number[][], cum: number[], x: number, z: number, from = 0, to = pts.length - 1): [number, number, number] {
  let b = Infinity, bs = 0, bi = from; for (let i = from; i < to; i++) { const a = pts[i], c = pts[i + 1], dx = c[0] - a[0], dz = c[2] - a[2], l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l2)), d = Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z); if (d < b) { b = d; bs = cum[i] + t * (cum[i + 1] - cum[i]); bi = i; } } return [b, bs, bi];
}
const cumOf = (pts: number[][]) => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + dist(pts[i - 1], pts[i])); return c; };

export class Router {
  readonly lanes: Lane[]; private byId = new Map<string, Lane>(); private adj: [number, number][][]; private deg: number[][];
  constructor(readonly data: RoadData) {
    const name = new Map(data.roads.map((r) => [r.id, r.name ?? ''])); this.lanes = data.lanes.map((d, i) => { const cum = cumOf(d.pts); return { d, i, cum, len: cum[cum.length - 1], name: d.road ? name.get(d.road) ?? '' : '' }; }); for (const l of this.lanes) this.byId.set(l.d.id, l);
    const N = data.foot.nodes; this.adj = N.map(() => []); for (const [a, b, kind] of data.foot.edges) { const w = dist(N[a], N[b]) * (kind === 'shared' ? 1.15 : 1); this.adj[a].push([b, w]); this.adj[b].push([a, w]); } this.deg = N;
  }
  lane(id: string) { return this.byId.get(id); }
  /** Lanes near a point; with a heading, lanes in the opposite direction are ranked behind. */
  near(x: number, z: number, heading?: number, y?: number, max = 40, n = 4): { lane: Lane; s: number; d: number }[] {
    const o: { lane: Lane; s: number; d: number; r: number }[] = []; for (const lane of this.lanes) { const a = lane.d.pts[0]; if (Math.hypot(a[0] - x, a[2] - z) > lane.len + max) continue; const [d, s, i] = project(lane.d.pts, lane.cum, x, z); if (d > max || y !== undefined && Math.abs(lane.d.pts[i][1] - y) > 4) continue; let r = d + (lane.d.junction ? 3 : 0) + (lane.d.narrow ? 2 : 0); if (heading !== undefined) { const p = lane.d.pts[i], q = lane.d.pts[i + 1], h = Math.atan2(q[0] - p[0], q[2] - p[2]); r += (1 - Math.cos(h - heading)) * 7; } o.push({ lane, s, d, r }); }
    return o.sort((a, b) => a.r - b.r).slice(0, n);
  }
  /** Fastest drivable route. Lane changes are allowed only between neighbouring lanes of the same direction. */
  car(from: { x: number; z: number; y?: number; heading?: number }, to: { x: number; z: number }, prefix: number[][] = []): Route | null {
    const A = this.near(from.x, from.z, from.heading, from.y, 60, 4), B = this.near(to.x, to.z, undefined, undefined, 70, 5); if (!A.length || !B.length) return null; const n = this.lanes.length, C = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), change = new Uint8Array(n), done = new Uint8Array(n), H = new Heap(); const sp = (l: Lane) => Math.max(3.5, l.d.speed / 3.6 * (l.d.junction ? .55 : .85));
    const start = new Map(A.map((a) => [a.lane.i, a])), goal = new Map(B.map((b) => [b.lane.i, b]));
    // cost = time at the beginning of a lane; start lanes get a negative offset for the part already behind the car
    for (const a of A) { const c = -a.s / sp(a.lane) + a.d * .6 + (a === A[0] ? 0 : 6); C[a.lane.i] = Math.min(C[a.lane.i], c); H.push(c + 1e4, a.lane.i); } let best = Infinity, end = -1;
    while (H.size) { const i = H.pop(); if (done[i]) continue; done[i] = 1; const l = this.lanes[i]; if (C[i] > best) break; const g = goal.get(i), st = prev[i] < 0 ? start.get(i) : undefined; if (g && (!st || g.s >= st.s - 1)) { const t = C[i] + g.s / sp(l) + g.d * .5; if (t < best) { best = t; end = i; } }
      const relax = (id: string | undefined, c: number, ch: number) => { const q = id ? this.byId.get(id) : undefined; if (!q || done[q.i] || q.d.rail) return; if (c < C[q.i]) { C[q.i] = c; prev[q.i] = i; change[q.i] = ch; H.push(c + 1e4, q.i); } };
      for (const nx of l.d.next) relax(nx, C[i] + l.len / sp(l), 0); relax(l.d.left, C[i] + 2.5, 1); relax(l.d.right, C[i] + 2.5, 1); }
    if (end < 0) return null; const seq: number[] = []; for (let i = end; i >= 0; i = prev[i]) { seq.unshift(i); if (seq.length > n) return null; }
    const pts: number[][] = prefix.map((p) => [...p]), steps: Step[] = []; const first = start.get(seq[0])!, last = goal.get(end)!; let len = 0; const add = (p: number[]) => { const q = pts[pts.length - 1]; if (q) { const d = dist(q, p); if (d < .05) return; len += d; } pts.push(p); }; for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
    let skip = first.s, cur = this.lanes[seq[0]].name; for (let k = 0; k < seq.length; k++) { const l = this.lanes[seq[k]], changes = k + 1 < seq.length && change[seq[k + 1]] === 1; let a = skip, b = k === seq.length - 1 ? Math.max(a, last.s) : l.len; skip = 0;
      if (changes) { b = Math.min(l.len, a + Math.max(8, l.len * .4)); const m = this.lanes[seq[k + 1]], e = at(l, b); skip = Math.min(m.len, project(m.d.pts, m.cum, e[0], e[2])[1] + 12); }
      if (l.d.junction && l.d.turn) { let nx = ''; for (let j = k + 1; j < seq.length && !nx; j++) if (!this.lanes[seq[j]].d.junction) nx = this.lanes[seq[j]].name || ' '; const ang = turnOf(l); const turn = Math.abs(ang) > 2.7 ? 'uturn' : ang > .5 ? 'left' : ang < -.5 ? 'right' : 'straight'; if (turn !== 'straight' || (nx.trim() && cur && nx !== cur)) { const p = steps[steps.length - 1]; if (!p || len - p.at > 4 || p.turn !== turn) steps.push({ at: len, turn, name: nx.trim() }); } } if (!l.d.junction && l.name) cur = l.name;
      add(at(l, a)); for (let i = 0; i < l.cum.length; i++) if (l.cum[i] > a + .01 && l.cum[i] < b - .01) add(l.d.pts[i]); add(at(l, b)); a = b; }
    steps.push({ at: len, turn: 'arrive', name: this.lanes[end].name }); return { kind: 'car', pts, cum: cumOf(pts), length: len, seconds: best + (first.s / sp(first.lane)), steps, lanes: seq.map((i) => this.lanes[i].d.id) };
  }
  foot(from: { x: number; z: number; y?: number }, to: { x: number; z: number }): Route | null {
    const N = this.deg, pick = (x: number, z: number, y?: number) => { let b = -1, d = Infinity; for (let i = 0; i < N.length; i++) { if (!this.adj[i].length) continue; const e = Math.hypot(N[i][0] - x, N[i][2] - z) + (y === undefined ? 0 : Math.max(0, Math.abs(N[i][1] - y) - 2) * 3); if (e < d) { d = e; b = i; } } return d < 120 ? b : -1; };
    const a = pick(from.x, from.z, from.y), e = pick(to.x, to.z); if (a < 0 || e < 0) return null; const C = new Float64Array(N.length).fill(Infinity), prev = new Int32Array(N.length).fill(-1), H = new Heap(); C[a] = 0; H.push(0, a);
    while (H.size) { const i = H.pop(); if (i === e) break; for (const [j, w] of this.adj[i]) { const c = C[i] + w; if (c < C[j] - 1e-9) { C[j] = c; prev[j] = i; H.push(c + dist(N[j], N[e]), j); } } }
    if (!Number.isFinite(C[e])) return null; const pts: number[][] = []; for (let i = e; i >= 0; i = prev[i]) pts.unshift(N[i]); pts.unshift([from.x, from.y ?? pts[0][1], from.z]); pts.push([to.x, pts[pts.length - 1][1], to.z]); const cum = cumOf(pts), length = cum[cum.length - 1]; return { kind: 'foot', pts, cum, length, seconds: length / 1.35, steps: [{ at: length, turn: 'arrive', name: '' }], lanes: [] };
  }
}
function at(l: Lane, s: number): number[] { const c = l.cum, p = l.d.pts; if (s <= 0) return p[0]; for (let i = 1; i < c.length; i++) if (s <= c[i]) { const t = (s - c[i - 1]) / (c[i] - c[i - 1] || 1); return [0, 1, 2].map((k) => p[i - 1][k] + (p[i][k] - p[i - 1][k]) * t); } return p[p.length - 1]; }
/** Signed change of direction along a junction lane, positive to the left. */
function turnOf(l: Lane) { const p = l.d.pts, n = p.length; if (n < 2) return 0; const a = Math.atan2(p[1][0] - p[0][0], p[1][2] - p[0][2]), b = Math.atan2(p[n - 1][0] - p[n - 2][0], p[n - 1][2] - p[n - 2][2]); return Math.atan2(Math.sin(b - a), Math.cos(b - a)); }
