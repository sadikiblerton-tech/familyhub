// Road, rail and foot network prepared for the simulation: resampled lanes, conflict zones, crossings, obstacle raster.
import { clamp, Grid, hash, inRing, obbHit, Path, smooth, wrap, type P3 } from './util';

/* ---- raw files from public/world ---- */
export interface RawLane { id: string; road: string; width: number; speed: number; next: string[]; left?: string; right?: string; signal?: string; signalS?: number; yield?: string; entry?: boolean; exit?: boolean; junction?: string; turn?: string; narrow?: boolean; pts: P3[] }
export interface RawRoads {
  roads: { id: string; name?: string; class: string; width: number; maxspeed: number }[]; lanes: RawLane[]; tram: { id: string; line?: string; dir: string; pts: P3[] }[];
  stops: { id: string; name: string; mode: string; x: number; y: number; z: number; heading: number; tram?: string; lane?: string; s: number; platform?: [number, number][] }[];
  crossings: { id: string; width: number; marked: boolean; pts: P3[] }[]; signals: { id: string; x: number; y: number; z: number; heading: number; type: string; lanes: string[]; group: string; controller: string }[];
  foot: { nodes: P3[]; edges: [number, number, string][] }; parking: { x: number; y: number; z: number; heading: number; len: number; wid: number; kind: string; occupied: boolean }[];
}
export interface RawBuilding { id: string; use: string; kind: string; name?: string; core: boolean; y0: number; yg?: number; top: number; ring: [number, number][]; holes?: [number, number][][]; open?: boolean; levels?: number }
export interface RawEntrance { id: string; building: string; x: number; y: number; z: number; heading: number; kind: string; node?: number | null; addr?: string }
export interface RawFurniture { points: { kind: string; x: number; y: number; z: number; heading?: number }[]; lines: { kind: string; h: number; pts: P3[] }[] }
export interface BusRoute { line: string; dest: string; lanes: string[]; stops: { id: string; lane: string; s: number; name: string }[] }
export interface WorldData { roads: RawRoads; buildings: RawBuilding[]; entrances: RawEntrance[]; furniture: RawFurniture; buses: BusRoute[]; /** Ground without parked cars and pedestrians (garage ramp and apron of models/interior/site.json). */ exclude?: [number, number][][] }

/* ---- prepared network ---- */
export type LaneKind = 'road' | 'junction' | 'mid' | 'change';
/** While a holder is on lane `o` before b1, nobody may enter [a0,a1] of this lane. */
export interface Zone { o: number; a0: number; a1: number; b0: number; b1: number; /** Only matters when a bus is involved. */ big?: boolean }
export interface RailZone { track: number; a0: number; a1: number; t0: number; t1: number }
export interface Lane {
  i: number; id: string; base: string; kind: LaneKind; path: Path; len: number; width: number; speed: number; cls: string; next: number[]; prev: number[]; turn: string; yieldK: string;
  entry: boolean; exit: boolean; narrow: boolean; noCars: boolean; signal: number; signalS: number; /** Stop point before the next junction. */ stopS: number; zones: Zone[]; rails: RailZone[]; cross: { x: number; s: number; t: number }[];
  /** Needs a grant before entering. */ ctl: boolean; rank: number; h0: number; offset: number; /** Connector that jumps sideways within a few metres (number of lanes changes at a node). */ kink: boolean;
}
export interface Crossing { i: number; edge: number; len: number; marked: boolean; signal: string | null; lanes: { lane: number; s: number; t: number; w: number }[]; rails: { track: number; s: number; t: number }[]; users: CrossUser[] }
export interface CrossUser { id: number; t: number; dir: 1 | -1; on: boolean }
export interface Track { i: number; id: string; dir: string; line: string; path: Path; stops: { id: string; name: string; s: number; platform: [number, number][] | null }[] }
export interface FootEdge { i: number; a: number; b: number; kind: string; len: number; /** Free width to both sides, seen from a to b. */ left: number; right: number; cross: number; road: boolean }
export interface Bay { i: number; x: number; y: number; z: number; h: number; len: number; wid: number; kind: string; photo: boolean; man: Maneuver | null; /** Not usable: lies on an excluded area. */ off: boolean }
/** Drive-in path of a parking bay. Lane `lane`, centre of the car at `s` where the arc starts. */
export interface Maneuver { lane: number; s: number; path: Path; sweeps: { lane: number; s0: number; s1: number }[] }

export const MASK = { BUILDING: 1, ROAD: 2, BLOCK: 4, TALL: 8, BAY: 16, RAIL: 32 } as const;
const CELL = 0.5, X0 = -545, Z0 = -525, NX = 2220, NZ = 2020;

/** Where two road pieces with different lane counts meet, opposing lanes of roads.json can touch at the node. Moves such ends apart (to the right, tapered over at most 14 m). Idempotent. */
export function tidyLanes(R: RawRoads & { tidied?: { lanes: number; max: number } }): { lanes: number; max: number } {
  if (R.tidied) return R.tidied; type End = { l: RawLane; at: 0 | 1; x: number; y: number; z: number; h: number; d: number }; const ends: End[] = [], g = new Grid<End>(6);
  const len = (l: RawLane) => { let s = 0; for (let i = 1; i < l.pts.length; i++) s += Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][2] - l.pts[i - 1][2]); return s; };
  for (const l of R.lanes) { if (l.junction || l.narrow) continue; const n = l.pts.length - 1; for (const at of [0, 1] as const) { const p = at ? l.pts[n] : l.pts[0], a = at ? l.pts[n - 1] : l.pts[0], b = at ? l.pts[n] : l.pts[1]; const e = { l, at, x: p[0], y: p[1], z: p[2], h: Math.atan2(b[0] - a[0], b[2] - a[2]), d: 0 }; ends.push(e); g.add(e.x, e.z, e); } }
  for (let it = 0; it < 6; it++) for (const a of ends) g.near(a.x, a.z, 4, (b) => { if (a.l.road === b.l.road || Math.abs(wrap(a.h - b.h)) < 2.5 || Math.abs(a.y - b.y) > 1.5) return; const rx = -Math.cos(a.h), rz = Math.sin(a.h), dx = a.x + rx * a.d - (b.x - Math.cos(b.h) * b.d), dz = a.z + rz * a.d - (b.z + Math.sin(b.h) * b.d), along = dx * Math.sin(a.h) + dz * Math.cos(a.h), side = dx * rx + dz * rz; if (Math.abs(along) > 2.5 || side > 2.6 || side < -1.2) return; a.d = Math.min(1.4, a.d + (2.65 - side) * .5); });
  // lanes side by side move together
  for (const a of ends) for (const n of [a.l.left, a.l.right]) { const b = n && ends.find((e) => e.l.id === n && e.at === a.at); if (b) b.d = Math.max(b.d, a.d); }
  const sh = new Map<string, [number, number]>(); for (const e of ends) if (e.d > .02) { const s = sh.get(e.l.id) ?? [0, 0]; s[e.at] = e.d; sh.set(e.l.id, s); }
  for (const l of R.lanes) if (l.junction) { const p = R.lanes.find((q) => q.next.includes(l.id)), a = p ? sh.get(p.id)?.[1] ?? 0 : 0, b = sh.get(l.next[0])?.[0] ?? 0; if (a || b) sh.set(l.id, [a, b]); }
  const tid = { lanes: sh.size, max: 0 }; for (const l of R.lanes) { const s = sh.get(l.id); if (!s) continue; const P = new Path(l.pts, .5), T = l.junction ? P.len : Math.min(14, P.len * .6), o: P3[] = []; for (let i = 0; i < P.n; i++) { const u = i * P.ds, w = s[0] * (1 - smooth(u / T)) + s[1] * (1 - smooth((P.len - u) / T)), h = P.h[i]; o.push([P.x[i] - Math.cos(h) * w, P.y[i], P.z[i] + Math.sin(h) * w]); } l.pts = o; tid.max = Math.max(tid.max, s[0], s[1]); }
  return R.tidied = tid;
}

export class Network {
  closedEdges = 0; tidied: { lanes: number; max: number }; lanes: Lane[] = []; byId = new Map<string, Lane>(); tracks: Track[] = []; crossings: Crossing[] = []; nodes: P3[]; edges: FootEdge[] = []; adj: number[][] = []; bays: Bay[] = []; signals: RawRoads['signals']; sigIndex = new Map<string, number>();
  readonly mask = new Uint8Array(NX * NZ); entrances: RawEntrance[]; buildings: RawBuilding[]; benches: { x: number; y: number; z: number; h: number }[]; stops: RawRoads['stops'];
  private bgrid = new Grid<RawBuilding>(24); private laneGrid = new Grid<{ l: Lane; s: number; x: number; z: number; y: number; h: number }>(3); private pieces = new Map<string, { lane: Lane; from: number; to: number }[]>();

  constructor(readonly data: WorldData) {
    const r = data.roads; this.tidied = tidyLanes(r); this.nodes = r.foot.nodes; this.signals = r.signals; r.signals.forEach((s, i) => this.sigIndex.set(s.id, i)); this.entrances = data.entrances; this.buildings = data.buildings; this.stops = r.stops;
    this.benches = data.furniture.points.filter((p) => p.kind === 'bench').map((p) => ({ x: p.x, y: p.y, z: p.z, h: p.heading ?? 0 }));
    for (const b of data.buildings) { const seen = new Set<string>(); for (const q of b.ring) { const k = `${Math.floor(q[0] / 24)},${Math.floor(q[1] / 24)}`; if (!seen.has(k)) { seen.add(k); this.bgrid.add(q[0], q[1], b); } } const xs = b.ring.map((q) => q[0]), zs = b.ring.map((q) => q[1]); for (let x = Math.min(...xs); x < Math.max(...xs); x += 20) for (let z = Math.min(...zs); z < Math.max(...zs); z += 20) { const k = `${Math.floor(x / 24)},${Math.floor(z / 24)}`; if (!seen.has(k)) { seen.add(k); this.bgrid.add(x, z, b); } } }
    this.raster(); this.buildLanes(); this.buildTracks(); this.buildZones(); this.buildBays(); this.buildFoot();
  }

  /* ---- raster ---- */
  cell(x: number, z: number): number { const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL); return i < 0 || j < 0 || i >= NX || j >= NZ ? 0 : this.mask[j * NX + i]; }
  private stamp(x: number, z: number, r: number, bit: number): void { const a = Math.floor((x - r - X0) / CELL), b = Math.floor((x + r - X0) / CELL), c = Math.floor((z - r - Z0) / CELL), d = Math.floor((z + r - Z0) / CELL); for (let j = Math.max(0, c); j <= Math.min(NZ - 1, d); j++) for (let i = Math.max(0, a); i <= Math.min(NX - 1, b); i++) { const dx = X0 + (i + 0.5) * CELL - x, dz = Z0 + (j + 0.5) * CELL - z; if (dx * dx + dz * dz <= (r + 0.25) ** 2) this.mask[j * NX + i] |= bit; } }
  private fill(ring: readonly (readonly number[])[], holes: readonly (readonly (readonly number[])[])[], bit: number): void {
    let z0 = Infinity, z1 = -Infinity; for (const p of ring) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let j = Math.max(0, Math.floor((z0 - Z0) / CELL)); j <= Math.min(NZ - 1, Math.floor((z1 - Z0) / CELL)); j++) { const z = Z0 + (j + 0.5) * CELL, xs: number[] = []; for (const r of [ring, ...holes]) for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const a = r[i], b = r[k]; if ((a[1] > z) !== (b[1] > z)) xs.push((b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]); } xs.sort((a, b) => a - b); for (let q = 0; q + 1 < xs.length; q += 2) for (let i = Math.max(0, Math.ceil((xs[q] - X0) / CELL - 0.5)); i <= Math.min(NX - 1, Math.floor((xs[q + 1] - X0) / CELL - 0.5)); i++) this.mask[j * NX + i] |= bit; }
  }
  private raster(): void {
    for (const b of this.data.buildings) { if (b.open) continue; const bit = MASK.BUILDING | (b.top - (b.yg ?? b.y0) > 5.5 ? MASK.TALL : 0); this.fill(b.ring, b.holes ?? [], bit); for (let i = 0; i < b.ring.length; i++) { const p = b.ring[i], q = b.ring[(i + 1) % b.ring.length], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.4) || 1; for (let k = 0; k < n; k++) this.stamp(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n, 0.1, MASK.BUILDING); } }
    for (const l of this.data.furniture.lines) for (let i = 1; i < l.pts.length; i++) { const a = l.pts[i - 1], b = l.pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.4) || 1; for (let k = 0; k <= n; k++) this.stamp(a[0] + (b[0] - a[0]) * k / n, a[2] + (b[2] - a[2]) * k / n, 0.1, MASK.BLOCK); }
    for (const p of this.data.furniture.points) if (!/playground|shelter|bicycle|barrier/.test(p.kind)) this.stamp(p.x, p.z, p.kind === 'bench' || p.kind === 'table' || p.kind === 'recycling' ? 0.45 : 0.12, MASK.BLOCK);
  }
  /** Exact test against the building outlines (used by the tests and for spawning). */
  insideBuilding(x: number, z: number): RawBuilding | null { let hit: RawBuilding | null = null; this.bgrid.near(x, z, 12, (b) => { if (hit || b.open || !inRing(x, z, b.ring) || b.holes?.some((h) => inRing(x, z, h))) return; hit = b; }); return hit; }
  /** True when a straight line at eye height is not blocked by a building taller than one storey. */
  clearSight(ax: number, az: number, bx: number, bz: number): boolean { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.9); for (let i = 1; i < n; i++) if (this.cell(ax + (bx - ax) * i / n, az + (bz - az) * i / n) & MASK.TALL) return false; return true; }
  /** Straight walk without buildings, walls or furniture in the way. */
  clearWalk(ax: number, az: number, bx: number, bz: number, bits: number = MASK.BUILDING | MASK.BLOCK): boolean { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.3) || 1; for (let i = 0; i <= n; i++) if (this.cell(ax + (bx - ax) * i / n, az + (bz - az) * i / n) & bits) return false; return true; }

  /* ---- lanes ---- */
  private add(l: Partial<Lane> & { id: string; kind: LaneKind; path: Path }, src: RawLane, cls: string, base = src.id, offset = 0): Lane {
    const o: Lane = { i: this.lanes.length, base, len: l.path.len, width: src.width, speed: src.speed, cls, next: [], prev: [], turn: src.turn ?? '', yieldK: '', entry: false, exit: false, narrow: !!src.narrow, noCars: false, signal: -1, signalS: 0, stopS: 0, zones: [], rails: [], cross: [], ctl: false, rank: 1, h0: l.path.h[0], offset, kink: false, ...l }; this.lanes.push(o); this.byId.set(o.id, o); return o;
  }
  /** Finds the piece of an original lane after splitting. */
  locate(id: string, s: number): { lane: Lane; s: number } | null { const p = this.pieces.get(id); if (!p) return null; for (const q of p) if (s <= q.to + 1e-6) return { lane: q.lane, s: clamp(s - q.from, 0, q.lane.len) }; const q = p[p.length - 1]; return { lane: q.lane, s: q.lane.len }; }
  private buildLanes(): void {
    const R = this.data.roads, cls = new Map(R.roads.map((r) => [r.id, r.class])), raw = new Map(R.lanes.map((l) => [l.id, l])), done = new Set<string>();
    const paths = new Map(R.lanes.map((l) => [l.id, new Path(l.pts, 0.5, l.junction ? 3 : 4)]));
    // multi-lane roads are cut in three so that a lane change becomes an ordinary connector with conflict zones
    for (const l of R.lanes) {
      if (done.has(l.id) || l.junction || (!l.left && !l.right)) continue; let a = l; while (a.left) a = raw.get(a.left)!; const g: RawLane[] = [a]; while (g[g.length - 1].right) g.push(raw.get(g[g.length - 1].right!)!); g.forEach((q) => done.add(q.id)); const lens = g.map((q) => paths.get(q.id)!.len), m = Math.min(...lens); const L = l.speed >= 80 ? 45 : 26; if (m < L + 40) { g.forEach((q) => done.delete(q.id)); continue; }
      const cut = m * 0.35, mids: Lane[] = [], ends: Lane[] = [], first: Lane[] = [], p: P3 = [0, 0, 0], c0 = paths.get(a.id)!.at(cut, [0, 0, 0]), c1 = paths.get(a.id)!.at(cut + L, [0, 0, 0]);
      for (const q of g) { const P = paths.get(q.id)!, s0 = P.project(c0[0], c0[2]).s, s1 = P.project(c1[0], c1[2]).s, k = cls.get(q.road) ?? ''; const A = this.add({ id: q.id, kind: 'road', path: new Path(P.slice(0, s0)) }, q, k), M = this.add({ id: q.id + '~m', kind: 'mid', path: new Path(P.slice(s0, s1)), ctl: true }, q, k, q.id, s0), E = this.add({ id: q.id + '~e', kind: 'road', path: new Path(P.slice(s1, P.len)) }, q, k, q.id, s1); A.next.push(M.i); M.next.push(E.i); A.entry = !!q.entry; E.exit = !!q.exit; first.push(A); mids.push(M); ends.push(E); this.pieces.set(q.id, [{ lane: A, from: 0, to: s0 }, { lane: M, from: s0, to: s1 }, { lane: E, from: s1, to: P.len }]); }
      for (let i = 0; i + 1 < g.length; i++) for (const [u, v] of [[i, i + 1], [i + 1, i]]) { const U = mids[u].path, V = mids[v].path, pts: P3[] = [], n = Math.round(L / 0.5), w: P3 = [0, 0, 0]; for (let j = 0; j <= n; j++) { const t = j / n, f = t * t * t * (t * (t * 6 - 15) + 10); U.at(U.len * t, p); V.at(V.len * t, w); pts.push([p[0] + (w[0] - p[0]) * f, p[1] + (w[1] - p[1]) * f, p[2] + (w[2] - p[2]) * f]); } const X = this.add({ id: `${g[u].id}>${g[v].id}`, kind: 'change', path: new Path(pts), ctl: true, turn: u < v ? 'changeR' : 'changeL' }, g[u], first[u].cls); X.rank = 0; first[u].next.push(X.i); X.next.push(ends[v].i); }
    }
    for (const l of R.lanes) if (!this.pieces.has(l.id)) { const P = paths.get(l.id)!; const o = this.add({ id: l.id, kind: l.junction ? 'junction' : 'road', path: P, ctl: !!l.junction || !!l.narrow, entry: !!l.entry, exit: !!l.exit }, l, cls.get(l.road) ?? ''); this.pieces.set(l.id, [{ lane: o, from: 0, to: P.len }]); }
    for (const l of R.lanes) { const ps = this.pieces.get(l.id)!, last = ps[ps.length - 1].lane; for (const n of l.next) last.next.push(this.pieces.get(n)![0].lane.i); last.yieldK = l.yield ?? ''; if (l.signal) { const q = this.locate(l.id, l.signalS ?? last.len)!; q.lane.signal = this.sigIndex.get(l.signal)!; q.lane.signalS = q.s; } }
    for (const l of this.lanes) for (const n of l.next) this.lanes[n].prev.push(l.i);
    // merges and forks that the file joins without a connector get one: the last metres of the incoming lane
    for (const l of [...this.lanes]) { if (l.kind !== 'road' || !l.next.length || l.signal >= 0 || !l.next.some((n) => this.lanes[n].kind === 'road' && (this.lanes[n].prev.length > 1 || l.next.length > 1))) continue; const cut = Math.max(l.len * .5, l.len - 7), id = l.base, ps = this.pieces.get(id)!, src = raw.get(id)!; const J = this.add({ id: l.id + '~j', kind: 'junction', path: new Path(l.path.slice(cut, l.len)), ctl: true, turn: 'straight' }, { ...src, next: [] }, l.cls, id, l.offset + cut); J.next = l.next; J.prev = [l.i]; J.exit = l.exit; l.exit = false; for (const n of J.next) { const q = this.lanes[n].prev; q[q.indexOf(l.i)] = J.i; } const pc = ps.find((q) => q.lane === l)!; ps.splice(ps.indexOf(pc) + 1, 0, { lane: J, from: pc.from + cut, to: pc.to }); pc.to = pc.from + cut; l.path = new Path(l.path.slice(0, cut)); l.len = l.path.len; l.next = [J.i]; }
    for (const l of this.lanes) if (l.kind === 'junction' && l.len < 7 && l.turn === 'straight' && l.prev.length && l.next.length) { const a = this.lanes[l.prev[0]].path, c = Math.atan2(l.path.x[l.path.n - 1] - l.path.x[0], l.path.z[l.path.n - 1] - l.path.z[0]); if (Math.abs(Math.sin(wrap(c - a.h[a.n - 1]))) * l.len > .7) l.kink = true; }
    for (const l of this.lanes) {
      l.stopS = l.len; if (l.kind === 'junction') { const y = this.lanes[l.prev[0]]?.yieldK; l.rank = y === 'giveway' ? 0 : 1; }
      // r409 and r415 are the tram and bus reservations at Holenacker and Bethlehem Kirche
      l.noCars = /^r(409|415)/.test(l.id);
      for (let s = 0; s <= l.len; s += 1) { const p = l.path.at(s, [0, 0, 0]); this.laneGrid.add(p[0], p[2], { l, s, x: p[0], z: p[2], y: p[1], h: l.path.heading(s) }); if (l.cls !== 'motorway') this.stamp(p[0], p[2], l.width / 2 - 0.1, MASK.ROAD); }
    }
  }
  nearLanes(x: number, z: number, r: number, f: (l: Lane, s: number, d: number, h: number, y: number) => void): void { this.laneGrid.near(x, z, r, (q) => { const d = Math.hypot(q.x - x, q.z - z); if (d <= r) f(q.l, q.s, d, q.h, q.y); }); }
  private buildTracks(): void {
    const R = this.data.roads; for (const t of R.tram) if (t.line === '8') { const path = new Path(t.pts, 1, 2), i = this.tracks.length; const stops = R.stops.filter((s) => s.tram === t.id).map((s) => ({ id: s.id, name: s.name, s: path.project(s.x, s.z).s, platform: s.platform ?? null })).sort((a, b) => a.s - b.s); this.tracks.push({ i, id: t.id, dir: t.dir, line: '8', path, stops }); for (let s = 0; s < path.len; s += 0.8) { const p = path.at(s, [0, 0, 0]); this.stamp(p[0], p[2], 1.35, MASK.RAIL); } }
  }
  private buildZones(): void {
    const busBase = new Set(this.data.buses.flatMap((b) => b.lanes)); const two = (a: Lane, b: Lane) => a.next.some((k) => this.lanes[k].len < 7 && this.lanes[k].next.includes(b.i)) && Math.cos(b.path.h[0] - a.path.h[a.path.n - 1]) > .2; const seq = (a: Lane, b: Lane) => a.next.includes(b.i) || b.next.includes(a.i) || two(a, b) || two(b, a);
    for (const a of this.lanes) {
      const m = new Map<number, Zone>(), big = new Map<number, Zone>();
      for (let s = 0; s <= a.len + 0.5; s += 0.5) {
        const q = Math.min(s, a.len), p = a.path.at(q, [0, 0, 0]), h = a.path.heading(q);
        this.laneGrid.near(p[0], p[2], 3.7, (e) => { const b = e.l, dx = e.x - p[0], dz = e.z - p[2]; if (b === a || dx * dx + dz * dz > 13.7 || Math.abs(e.y - p[1]) > 2.6) return; if (!seq(a, b) && (busBase.has(a.base) || busBase.has(b.base)) && !(a.kind === 'road' && b.kind === 'road' && Math.cos(e.h - h) > 0) && Math.hypot(e.x - p[0], e.z - p[2]) < (a.kind === 'road' && b.kind === 'road' ? 2.78 : a.kind === 'road' || b.kind === 'road' ? 2.72 : 3.7)) { const z = big.get(b.i); if (!z) big.set(b.i, { o: b.i, a0: q, a1: q, b0: e.s, b1: e.s, big: true }); else { z.a0 = Math.min(z.a0, q); z.a1 = Math.max(z.a1, q); z.b0 = Math.min(z.b0, e.s); z.b1 = Math.max(z.b1, e.s); } } const plain = a.kind === 'road' && b.kind === 'road' && !(a.narrow && b.narrow); if (plain && q > 9 && q < a.len - 9) return; if (Math.hypot(e.x - p[0], e.z - p[2]) > (plain ? 1.9 : 2.08) || seq(a, b)) return; const z = m.get(b.i); if (!z) m.set(b.i, { o: b.i, a0: q, a1: q, b0: e.s, b1: e.s }); else { z.a0 = Math.min(z.a0, q); z.a1 = Math.max(z.a1, q); z.b0 = Math.min(z.b0, e.s); z.b1 = Math.max(z.b1, e.s); } });
      }
      a.zones = [...m.values(), ...big.values()].map((z) => ({ o: z.o, ...(z.big ? { big: true } : {}), a0: Math.max(0, z.a0 - 0.6), a1: z.a1 + 0.6, b0: Math.max(0, z.b0 - 0.6), b1: z.b1 + 0.6 }));
    }
    for (const a of this.lanes) for (const z of a.zones) if (z.big && a.kind === 'road' && this.lanes[z.o].kind === 'road') { a.ctl = true; this.lanes[z.o].ctl = true; }
    // make the relation symmetric
    for (const a of this.lanes) for (const z of a.zones) { const b = this.lanes[z.o]; if (!b.zones.some((y) => y.o === a.i && y.big === z.big)) b.zones.push({ o: a.i, ...(z.big ? { big: true } : {}), a0: z.b0, a1: z.b1, b0: z.a0, b1: z.a1 }); }
    for (const a of this.lanes) if (a.kind === 'road') for (const z of a.zones) { const b = this.lanes[z.o]; if (!z.big && b.ctl && b.kind !== 'road' && z.a0 > a.len * 0.5 && z.a0 > a.len - 5 && a.len > 9) a.stopS = Math.min(a.stopS, z.a0 - 0.3); }
    const busLanes = new Set(this.data.buses.flatMap((b) => b.lanes)); for (const t of this.tracks) for (let s = 0; s <= t.path.len; s += 1) { const p = t.path.at(s, [0, 0, 0]); this.laneGrid.near(p[0], p[2], 3.6, (e) => { if (Math.abs(e.y - p[1]) > 2.5 || Math.hypot(e.x - p[0], e.z - p[2]) > (busLanes.has(e.l.base) ? 3.5 : 2.9)) return; let z = e.l.rails.find((q) => q.track === t.i); if (!z) e.l.rails.push(z = { track: t.i, a0: e.s, a1: e.s, t0: s, t1: s }); z.a0 = Math.min(z.a0, e.s); z.a1 = Math.max(z.a1, e.s); z.t0 = Math.min(z.t0, s); z.t1 = Math.max(z.t1, s); }); }
  }

  excluded(x: number, z: number): boolean { const e = this.data.exclude; return !!e && e.some((r) => inRing(x, z, r)); }

  /* ---- parking ---- */
  private buildBays(): void {
    const P = this.data.roads.parking, g = new Grid<number>(8); P.forEach((p, i) => g.add(p.x, p.z, i));
    P.forEach((p, i) => { const b: Bay = { i, x: p.x, y: p.y, z: p.z, h: p.heading, len: p.len, wid: p.wid, kind: p.kind, photo: p.occupied, man: null, off: false }; for (let u = -2; u <= 2 && !b.off; u++) for (let w = -1; w <= 1 && !b.off; w++) b.off = this.excluded(p.x + Math.sin(p.heading) * u * p.len / 4 + Math.cos(p.heading) * w * p.wid / 2, p.z + Math.cos(p.heading) * u * p.len / 4 - Math.sin(p.heading) * w * p.wid / 2); this.bays.push(b); for (let u = -p.len / 2; u <= p.len / 2; u += 0.5) for (let w = -p.wid / 2; w <= p.wid / 2; w += 0.5) this.stamp(p.x + Math.sin(p.heading) * u + Math.cos(p.heading) * w, p.z + Math.cos(p.heading) * u - Math.sin(p.heading) * w, 0.05, MASK.BAY); });
    for (const b of this.bays) { if (b.kind !== 'perpendicular' || b.off) continue; const seen = new Set<number>(); const cand: { l: Lane; s: number; d: number }[] = []; this.nearLanes(b.x, b.z, 11, (l, s, d) => { if (l.kind !== 'road' || l.narrow || l.noCars || l.speed > 30 || l.entry || l.exit || l.len < 14) return; const c = cand.find((q) => q.l === l); if (!c) cand.push({ l, s, d }); else if (d < c.d) { c.s = s; c.d = d; } }); cand.sort((x, y) => x.d - y.d);
      for (const c of cand) { if (b.man || seen.has(c.l.i)) break; seen.add(c.l.i); const m = this.maneuver(b, c.l, c.s, g); if (m) b.man = m; } }
  }
  private maneuver(b: Bay, l: Lane, sNear: number, g: Grid<number>): Maneuver | null {
    const lh = l.path.heading(sNear); let bh = b.h; if (Math.cos(0) && Math.abs(wrap(bh - lh)) > Math.PI / 2) bh = wrap(bh + Math.PI);
    for (const h of [bh, wrap(bh + Math.PI)]) { // nose-in direction whose turn from the lane is between 50 and 130 degrees
      const th = wrap(h - lh), at = Math.abs(th); if (at < 0.85 || at > 2.3) continue; const q = l.path.at(sNear, [0, 0, 0]), f = [Math.sin(lh), Math.cos(lh)], v = [Math.sin(h), Math.cos(h)], det = f[0] * -v[1] + v[0] * f[1]; if (Math.abs(det) < 0.2) continue;
      const rx = b.x - q[0], rz = b.z - q[2], u = (rx * -v[1] + v[0] * rz) / det, w = -(f[0] * rz - f[1] * rx) / det; /* q + f u = b − v w */ const dist = (b.x - (q[0] + f[0] * u)) * v[0] + (b.z - (q[2] + f[1] * u)) * v[1]; void w; if (dist < 2) continue;
      for (const R of [7, 6, 5.2, 4.7]) { const t = R * Math.tan(at / 2); if (t > dist + 0.2) continue; const s0 = sNear + u - t; if (s0 < 5 || s0 > l.len - 5) continue; const start = l.path.at(s0, [0, 0, 0]), hs = l.path.heading(s0); if (Math.abs(wrap(hs - lh)) > 0.12) continue;
        const pts: P3[] = [[start[0], start[1], start[2]]], cx = q[0] + f[0] * (u - t), cz = q[2] + f[1] * (u - t), sg = Math.sign(th), n = 14, L = R * at + dist - t; let x = cx, z = cz, hh = lh; for (let k = 1; k <= n; k++) { const dh = at / n, c = 2 * R * Math.sin(dh / 2); x += Math.sin(hh + sg * dh / 2) * c; z += Math.cos(hh + sg * dh / 2) * c; hh += sg * dh; pts.push([x, lerpY(start[1], b.y, R * dh * k / L), z]); } if (dist - t > 0.1) pts.push([b.x, b.y, b.z]);
        const path = new Path(pts, 0.25, 2), sweeps: Maneuver['sweeps'] = []; let ok = true;
        for (let s = 0; s <= path.len && ok; s += 0.4) { const p = path.at(s, [0, 0, 0]), ph = path.heading(s); g.near(p[0], p[2], 6, (j) => { const o = this.bays[j] ?? null, r = this.data.roads.parking[j]; if (!ok || j === b.i || (o && o === b)) return; if (obbHit(p[0], p[2], ph, 2.36, 0.94, r.x, r.z, r.heading, 2.3, 0.9)) ok = false; }); for (const [a, c] of [[2.3, 0.9], [2.3, -0.9], [-2.3, 0.9], [-2.3, -0.9]]) if (this.cell(p[0] + Math.sin(ph) * a + Math.cos(ph) * c, p[2] + Math.cos(ph) * a - Math.sin(ph) * c) & (MASK.BUILDING | MASK.BLOCK)) ok = false;
          for (const a of [-2.2, 0, 2.2]) this.nearLanes(p[0] + Math.sin(ph) * a, p[2] + Math.cos(ph) * a, 2.0, (o, so) => { const e = sweeps.find((k) => k.lane === o.i); if (!e) sweeps.push({ lane: o.i, s0: so, s1: so }); else { e.s0 = Math.min(e.s0, so); e.s1 = Math.max(e.s1, so); } }); }
        if (!ok || sweeps.some((e) => this.lanes[e.lane].ctl)) continue; return { lane: l.i, s: s0, path, sweeps };
      }
    }
    return null;
  }

  /* ---- foot network ---- */
  private buildFoot(): void {
    const R = this.data.roads, N = this.nodes; this.adj = N.map(() => []);
    const zebra = R.crossings.filter((c) => c.marked).map((c) => ({ x: (c.pts[0][0] + c.pts[c.pts.length - 1][0]) / 2, z: (c.pts[0][2] + c.pts[c.pts.length - 1][2]) / 2, a: c.pts[0], b: c.pts[c.pts.length - 1] }));
    R.foot.edges.forEach(([a, b, kind], i) => {
      const A = N[a], B = N[b], len = Math.max(0.05, Math.hypot(B[0] - A[0], B[2] - A[2])), e: FootEdge = { i, a, b, kind, len, left: 0, right: 0, cross: -1, road: false }; this.edges.push(e); let ex = false; if (this.data.exclude) for (let q = 0; q <= len && !ex; q += .4) ex = this.excluded(A[0] + (B[0] - A[0]) * q / len, A[2] + (B[2] - A[2]) * q / len); if (ex) { this.closedEdges++; return; } this.adj[a].push(i); this.adj[b].push(i);
      const dx = (B[0] - A[0]) / len, dz = (B[2] - A[2]) / len, lx = dz, lz = -dx; /* left of travel */ const bits = MASK.BUILDING | MASK.BLOCK | MASK.BAY | (kind === 'shared' || kind === 'crossing' ? 0 : MASK.ROAD) | MASK.RAIL;
      const free = (sx: number, sz: number): number => { let w = kind === 'steps' || kind === 'entrance' ? 0.35 : kind === 'sidewalk' ? 1.1 : 1.7; for (let s = 0; s <= len; s += 0.5) { const x = A[0] + dx * s, z = A[2] + dz * s; for (let o = 0.2; o <= w + 0.3; o += 0.2) if (this.cell(x + sx * o, z + sz * o) & bits) { w = Math.max(0, o - 0.45); break; } } return w; };
      e.left = free(lx, lz); e.right = free(-lx, -lz);
      // lanes and rails cut by this edge
      const lanes = new Map<number, { s: number; t: number; d: number }>(), rails = new Map<number, { s: number; t: number }>(); const mh = Math.atan2(dx, dz);
      for (let s = 0; s <= len; s += 0.4) { const x = A[0] + dx * s, z = A[2] + dz * s, y = A[1] + (B[1] - A[1]) * s / len; if (this.cell(x, z) & MASK.ROAD) { if (kind === 'shared') e.road = true; this.nearLanes(x, z, 0.75, (l, ls, d, h, ly) => { if (Math.abs(Math.sin(h - mh)) < 0.45 || Math.abs(ly - y) > 2.2 || l.cls === 'motorway') return; const o = lanes.get(l.i); if (!o || d < o.d) lanes.set(l.i, { s: ls, t: s, d }); }); } if (this.cell(x, z) & MASK.RAIL) for (const t of this.tracks) { const q = t.path.project(x, z); const o = rails.get(t.i); if (q.d < 0.6 && !o && Math.abs(t.path.at(q.s, [0, 0, 0])[1] - y) < 2.2) rails.set(t.i, { s: q.s, t: s }); } }
      if (kind === 'bridge' || kind === 'entrance') return; if (!lanes.size && !rails.size) { if (kind === 'crossing') e.road = true; return; }
      const mx = (A[0] + B[0]) / 2, mz = (A[2] + B[2]) / 2, marked = kind === 'crossing' && zebra.some((c) => { const vx = c.b[0] - c.a[0], vz = c.b[2] - c.a[2], L2 = vx * vx + vz * vz || 1, t = clamp(((mx - c.a[0]) * vx + (mz - c.a[2]) * vz) / L2, 0, 1); return Math.hypot(mx - c.a[0] - vx * t, mz - c.a[2] - vz * t) < 2.2; });
      const c: Crossing = { i: this.crossings.length, edge: i, len, marked, signal: null, lanes: [], rails: [], users: [] }; this.crossings.push(c); e.cross = c.i; for (const [li, o] of lanes) { c.lanes.push({ lane: li, s: o.s, t: o.t, w: this.lanes[li].width }); this.lanes[li].cross.push({ x: c.i, s: o.s, t: o.t }); } for (const [t, o] of rails) c.rails.push({ track: t, s: o.s, t: o.t });
    });
    // a crossing just behind a stop line belongs to that signal
    for (const l of this.lanes) { l.cross.sort((a, b) => a.s - b.s); if (l.signal >= 0) for (const k of l.cross) { const c = this.crossings[k.x]; if (c.marked && k.s > l.signalS - 9 && k.s < l.signalS + 9) c.signal = this.signals[l.signal].group; } }
    for (const a of this.crossings) if (!a.signal && a.marked) for (const b of this.crossings) if (b.signal && b !== a) { const ea = this.edges[a.edge], eb = this.edges[b.edge]; if (ea.a === eb.a || ea.a === eb.b || ea.b === eb.a || ea.b === eb.b) a.signal = b.signal; }
  }
}
const lerpY = (a: number, b: number, t: number) => a + (b - a) * smooth(t);
export { hash };
