// Lane-bound road traffic: routes, intelligent driver model, right of way by reservation, parking, buses, recovery from jams.
import { bayFill, busHeadway, carDensity, type Clock } from './demand';
import { MASK, type Bay, type BusRoute, type Lane, type Maneuver, type Network, type Zone } from './network';
import type { Signals } from './signals';
import { clamp, Grid, hash, obbHit, Rng, smooth, wrap, type P3 } from './util';

export type Kind = 'kombi' | 'hatch' | 'sedan' | 'suv' | 'van' | 'bus';
/** Length, width, front overhang, wheelbase; the model origin lies midway between the axles. */
export const DIMS: Record<Kind, { len: number; wid: number; ov: number; wb: number }> = {
  kombi: { len: 4.65, wid: 1.79, ov: 0.93, wb: 2.64 }, hatch: { len: 4.06, wid: 1.75, ov: 0.76, wb: 2.54 }, sedan: { len: 4.78, wid: 1.84, ov: 0.98, wb: 2.84 }, suv: { len: 4.7, wid: 1.89, ov: 1.0, wb: 2.74 }, van: { len: 5.3, wid: 2.02, ov: 0.9, wb: 3.44 }, bus: { len: 12, wid: 2.55, ov: 3.0, wb: 5.9 },
};
export interface Driver { type: 'careful' | 'normal' | 'hasty' | 'delivery' | 'stranger'; /** share of the limit */ v: number; T: number; a: number; b: number; s0: number; gap: number; lat: number }
const DRIVERS: Record<Driver['type'], Driver> = {
  careful: { type: 'careful', v: .9, T: 1.9, a: 1.1, b: 1.5, s0: 2.4, gap: 2.4, lat: 1.7 }, normal: { type: 'normal', v: .98, T: 1.4, a: 1.5, b: 1.8, s0: 2, gap: 1.6, lat: 2.1 }, hasty: { type: 'hasty', v: 1.06, T: 1.0, a: 2.2, b: 2.4, s0: 1.6, gap: 1.0, lat: 2.7 },
  delivery: { type: 'delivery', v: 1, T: 1.2, a: 1.6, b: 2, s0: 1.8, gap: 1.3, lat: 2.2 }, stranger: { type: 'stranger', v: .82, T: 1.9, a: 1.1, b: 1.6, s0: 2.4, gap: 2.6, lat: 1.7 },
};
interface Seg { lane: Lane; d0: number }
interface Block { s0: number; e: number; items: { lane: Lane; d0: number; a1: number }[]; rails: { track: number; t0: number; t1: number; d1: number; d0: number }[]; sig: { d: number; i: number }[]; granted: boolean; entered: boolean }
export interface Look { kind: Kind; color: number }
export interface BusStop { d: number; id: string; name: string; done: boolean }
/** Point obstacle on the road that is not a simulated car: pedestrians, the player, cars with physics. */
export interface Thing { x: number; z: number; r: number; vx: number; vz: number; id: number; /** may be waited for at most this long by a passing manoeuvre */ still: boolean; ped: boolean }
export interface Observer { x: number; z: number; /** view direction */ dx: number; dz: number; /** cosine of half the view angle */ cos: number }

export class Car {
  route: Seg[] = []; end = 0; d = 0; v = 0; a = 0; i = 0; j = 0; built = 0; blocks: Block[] = []; wait = 0; still = 0; commit = -1; lat = 0; latT = 0; blink = 0; reason = ''; slot = -1; bus: { r: BusRoute; stops: BusStop[]; dwell: number; doors: number } | null = null;
  state: 'drive' | 'wait' | 'parkin' | 'parked' | 'parkout' = 'drive'; bay: Bay | null = null; mp = 0; timer = 0; brake = false; horn = 0; rerouted = 0; /** Pose of the model origin for the last two ticks. */ x = 0; y = 0; z = 0; h = 0; px = 0; py = 0; pz = 0; ph = 0; pv = 0; pitch = 0; curve = 0; slow = 1; kinks: number[] = []; lead: Car | null = null; dims: (typeof DIMS)[Kind]; hurry = 0;
  constructor(readonly id: number, readonly look: Look, readonly driver: Driver) { this.dims = DIMS[look.kind]; }
  get tail(): number { return this.d - this.dims.len; }
}
interface Occ { car: Car; f: number; r: number; side: boolean; /** lane it came from, −1 when unknown */ from: number }
export interface TramInfo { /** Seconds until a tram front reaches t0; 0 while one is between t0 and t1. */ eta(track: number, t0: number, t1: number): number }
export interface TrafficEvent { type: 'horn' | 'brake'; x: number; z: number; car: Car }
export interface TrafficStats { spawned: number; removed: number; seenSpawn: number; recovered: number; guard: number; parkedIn: number; parkedOut: number; laneChanges: number }

const WEIGHT: Record<string, number> = { motorway: 1.6, primary: 3.2, tertiary: 3, residential: .9, living_street: .15, service: .12 }, COST: Record<string, number> = { motorway: 1, primary: 1, tertiary: 1, residential: 1.35, living_street: 2.4, service: 3.2 };
const p3 = (): P3 => [0, 0, 0];

export class Traffic {
  cars: Car[] = []; events: TrafficEvent[] = []; stats: TrafficStats = { spawned: 0, removed: 0, seenSpawn: 0, recovered: 0, guard: 0, parkedIn: 0, parkedOut: 0, laneChanges: 0 };
  /** Parked car per bay, null when free. */ readonly bays: (Look | null)[]; baysVersion = 0; observer: Observer | null = null; things = new Grid<Thing>(4); thingList: Thing[] = []; /** People who have been standing in the way of a car for long: agent id and heading of the car. */ shoo = new Map<number, { h: number; x: number; z: number }>(); target = 0; max: number;
  private occ: Occ[][]; private holders: { car: Car; d0: number }[][]; private intent: { car: Car; dist: number }[][]; private rng: Rng; private nid = 1; private t = 0; private spawnT = 0; private bayT = 20; private busT: number[]; private entries: Lane[]; private exits: Lane[]; private freeSlots: number[]; private lastPass = new Float64Array(0);

  constructor(readonly net: Network, readonly sig: Signals, readonly trams: TramInfo, seed: number, /** Looks available for moving cars; a car keeps its slot while it exists. */ readonly slots: Look[], private clock: Clock) {
    this.rng = new Rng(seed ^ 0x51ed); this.max = Math.max(1, Math.round(slots.filter((s) => s.kind !== 'bus').length * .84)); this.freeSlots = slots.map((_, i) => i); this.occ = net.lanes.map(() => []); this.holders = net.lanes.map(() => []); this.intent = net.lanes.map(() => []); this.lastPass = new Float64Array(net.lanes.length).fill(-99);
    this.entries = net.lanes.filter((l) => l.entry && !l.noCars && l.cls !== 'service'); this.exits = net.lanes.filter((l) => l.exit && !l.noCars && l.cls !== 'service'); this.busT = net.data.buses.map((_, i) => 40 + i * 130);
    const fill = bayFill(clock); this.bays = net.bays.map((b, i) => !b.off && hash(seed, i, 7) < (b.photo ? fill + .1 : fill * .62) ? this.parkedLook(i, seed) : null);
  }
  /** Parked cars use the looks of the moving ones, so that any of them can drive away. */
  private parkedLook(i: number, seed: number): Look { const n = this.slots.filter((s) => s.kind !== 'bus'); return n[Math.floor(hash(seed, i, 3) * n.length)]; }

  /* ---- visibility ---- */
  /** True when the player cannot notice something appearing or vanishing at this point. */
  hidden(x: number, z: number): boolean { const o = this.observer; if (!o) return true; const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz); if (d > 430) return true; if (d < 35) return false; if (d > 70 && (dx * o.dx + dz * o.dz) / d < o.cos - .08) return true; return !this.net.clearSight(o.x, o.z, x, z); }

  /* ---- routes ---- */
  /** Cheapest lane sequence; `noise` makes individual choices, `uturn` is the price of turning round in seconds. */
  findRoute(from: Lane, to: Lane, who: number, noise: number, speed = 1): Lane[] | null {
    const L = this.net.lanes, D = new Float64Array(L.length).fill(Infinity), P = new Int32Array(L.length).fill(-1), heap: [number, number][] = [[0, from.i]]; D[from.i] = 0; let first = from === to;
    const push = (e: [number, number]) => { let i = heap.push(e) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const r = heap[0], e = heap.pop()!; if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
    while (heap.length) {
      const [d, k] = pop(); if (k === to.i && !first) break; if (d > D[k] && !first) continue;
      for (const n of L[k].next) { const l = L[n]; if (l.noCars) continue; const e = d + l.len / (l.speed / 3.6 * speed) * (COST[l.cls] ?? 1.5) * (1 + noise * hash(who, n)) + (l.turn === 'uturn' ? 150 : l.turn === 'left' ? 4 : l.kind === 'change' ? 3 : l.narrow ? 25 : 0); if (e < D[n]) { D[n] = e; P[n] = k; push([e, n]); } }
      if (first) { D[from.i] = Infinity; first = false; }
    }
    if (D[to.i] === Infinity) return null; const o = [to]; let k = P[to.i]; for (let g = 0; k >= 0 && g < 2000; g++) { o.push(L[k]); if (k === from.i) break; k = P[k]; } return o.reverse();
  }
  private setRoute(c: Car, lanes: Lane[], keep = 0): void {
    c.route.length = keep; let d = keep ? c.route[keep - 1].d0 + c.route[keep - 1].lane.len : 0; for (const l of lanes) { c.route.push({ lane: l, d0: d }); d += l.len; } c.end = d; c.kinks = c.route.filter((q) => q.lane.kink).map((q) => q.d0 + q.lane.len / 2);
  }
  private routePasses(r: Lane[]): number { const o = this.observer; if (!o) return 1; let m = 1e9; const q = p3(); for (let i = 0; i < r.length; i += 2) { r[i].path.at(r[i].len / 2, q); m = Math.min(m, Math.hypot(q[0] - o.x, q[2] - o.z)); } return 1 / (60 + m); }

  /* ---- path of a car ---- */
  private segAt(c: Car, d: number): Seg { let k = c.i; while (k > 0 && c.route[k].d0 > d) k--; while (k < c.route.length - 1 && d >= c.route[k + 1].d0) k++; return c.route[k]; }
  private point(c: Car, d: number, o: P3): P3 { const s = this.segAt(c, d); return s.lane.path.at(d - s.d0, o); }
  /** Mean over ±2 m: takes the kinks out of short connectors and eases into bends like a real steering input. Wider where a connector jumps sideways. */
  private soft(c: Car, d: number, o: P3): P3 { let x = 0, y = 0, z = 0, w = 1; for (const k of c.kinks) { const q = Math.abs(d - k); if (q < 12) w = Math.max(w, 1 + 2 * (1 - smooth((q - 2) / 10))); } for (let k = -2; k <= 2; k++) { this.point(c, d + k * w, pc); x += pc[0]; y += pc[1]; z += pc[2]; } o[0] = x / 5; o[1] = y / 5; o[2] = z / 5; return o; }
  private place(c: Car): void {
    const D = c.dims, f = this.soft(c, c.d - D.ov, pa), r = this.soft(c, c.d - D.ov - D.wb, pb); c.h = Math.atan2(f[0] - r[0], f[2] - r[2]); c.x = (f[0] + r[0]) / 2 + Math.cos(c.h) * c.lat; c.z = (f[2] + r[2]) / 2 - Math.sin(c.h) * c.lat; c.y = (f[1] + r[1]) / 2; c.pitch = Math.atan2(f[1] - r[1], D.wb); const s = this.segAt(c, c.d - D.ov - D.wb * .5); c.curve = s.lane.path.curv(c.d - D.ov - D.wb * .5 - s.d0);
  }
  private placeMan(c: Car): void { const m = c.bay!.man!, p = m.path.at(c.mp, pa); c.x = p[0]; c.y = p[1]; c.z = p[2]; c.h = m.path.heading(c.mp); c.curve = m.path.curv(c.mp); c.pitch = 0; }

  /* ---- bookkeeping per tick ---- */
  /** Entries are valid for one tick only and are used again in the next. */
  private occPool: Occ[] = []; private occN = 0; private intPool: { car: Car; dist: number }[] = []; private intN = 0;
  private put(lane: number, car: Car, f: number, r: number, side: boolean, from: number): void { const o = this.occPool[this.occN] ??= { car, f, r, side, from }; this.occN++; o.car = car; o.f = f; o.r = r; o.side = side; o.from = from; this.occ[lane].push(o); }
  private index(): void {
    /* pop keeps the storage of the list, length = 0 would give it away */ for (const a of this.occ) while (a.length) a.pop(); this.occN = this.intN = 0; for (const a of this.intent) while (a.length) a.pop();
    for (const c of this.cars) {
      if (c.state === 'parked') continue;
      if (c.state === 'parkout' && c.timer > 0) continue; if (c.state === 'parkin' || c.state === 'parkout') { for (const w of c.bay!.man!.sweeps) this.put(w.lane, c, w.s1, w.s0, true, -1); continue; }
      const t = c.tail - .2; while (c.j < c.route.length - 1 && t > c.route[c.j].d0 + c.route[c.j].lane.len) c.j++; while (c.i < c.route.length - 1 && c.d > c.route[c.i + 1].d0) { c.i++; this.lastPass[c.route[c.i].lane.i] = this.t; if (c.route[c.i].lane.kind === 'change') this.stats.laneChanges++; }
      for (let k = c.j; k <= c.i; k++) { const s = c.route[k]; this.put(s.lane.i, c, Math.min(s.lane.len, c.d - s.d0), t - s.d0, false, k ? c.route[k - 1].lane.i : -1); }
      if (Math.abs(c.lat) > .5) this.net.nearLanes(c.x, c.z, 1.6, (l, s) => { if (!c.route.slice(c.j, c.i + 1).some((q) => q.lane === l) && !this.occ[l.i].some((q) => q.car === c)) this.put(l.i, c, s + 3, s - 3, true, -1); });
      for (let k = c.i + 1; k < c.route.length && c.route[k].d0 - c.d < 85; k++) { const l = c.route[k].lane; if (l.ctl) { const o = this.intPool[this.intN] ??= { car: c, dist: 0 }; this.intN++; o.car = c; o.dist = c.route[k].d0 - c.d; this.intent[l.i].push(o); } }
    }
  }
  private release(c: Car, all = false): void {
    for (const b of c.blocks) if (b.granted) { b.items = b.items.filter((q) => { if (!all && c.tail <= q.d0 + q.a1 + .3) return true; const h = this.holders[q.lane.i], k = h.findIndex((x) => x.car === c && x.d0 === q.d0); if (k >= 0) h.splice(k, 1); return false; }); }
    while (c.blocks.length && (all || c.tail > c.blocks[0].e)) c.blocks.shift();
  }
  private revoke(c: Car, b: Block): void { for (const q of b.items) { const h = this.holders[q.lane.i], k = h.findIndex((x) => x.car === c && x.d0 === q.d0); if (k >= 0) h.splice(k, 1); } b.granted = false; }
  /** Groups the controlled stretches ahead. Stretches too close together to stand between them are one block. */
  private build(c: Car, upto: number): void {
    while (c.built < c.route.length && (c.route[c.built].d0 < upto || (c.blocks.length > 0 && c.route[c.built].d0 - c.blocks[c.blocks.length - 1].e < c.dims.len + 2.5))) {
      const k = c.built++, s = c.route[k], l = s.lane, regs: [number, number, number][] = []; // [from, to, rail index or -1]
      if (l.ctl) { const p = c.route[k - 1]; regs.push([p && !p.lane.ctl ? p.d0 + p.lane.stopS : s.d0, s.d0 + l.len, -1]); } l.rails.forEach((r, i) => regs.push([s.d0 + Math.max(0, r.a0 - .8), s.d0 + Math.min(l.len, r.a1 + .8), i])); regs.sort((a, b) => a[0] - b[0]);
      for (const [a, e, ri] of regs) { let b = c.blocks[c.blocks.length - 1]; if (!b || a - b.e > c.dims.len + 2.5 || b.granted && b.entered) c.blocks.push(b = { s0: a, e, items: [], rails: [], sig: [], granted: false, entered: false }); else if (b.granted) this.revoke(c, b); b.e = Math.max(b.e, e); if (ri < 0) { const before = b.items.find((q) => q.lane === l && q.d0 === s.d0); if (!before) b.items.push({ lane: l, d0: s.d0, a1: l.len }); else before.a1 = l.len; const nx = c.route[k + 1]; if (nx && !nx.lane.ctl) b.items.push({ lane: nx.lane, d0: nx.d0, a1: Math.min(nx.lane.len, 7) }); } else { const r = l.rails[ri]; b.rails.push({ track: r.track, t0: r.t0, t1: r.t1, d1: e, d0: a }); } }
    }
    for (const b of c.blocks) if (!b.granted) { b.sig.length = 0; for (const s of c.route) if (s.lane.signal >= 0) { const q = s.d0 + s.lane.signalS; if (q >= b.s0 - .5 && q <= b.e + .5) b.sig.push({ d: q, i: s.lane.signal }); } }
  }
  private red(i: number): boolean { const a = this.sig.aspect(this.net.signals[i].group); return a === 'red' || a === 'amber' || a === 'redamber'; }

  /** Time until a car that starts now has cleared `dist` metres. */
  private clearTime(c: Car, dist: number, vt: number): number { const a = c.driver.a * .8, v = Math.min(c.v, vt), da = (vt * vt - v * v) / (2 * a); return dist < da ? (Math.sqrt(v * v + 2 * a * dist) - v) / a : (vt - v) / a + (dist - da) / vt; }
  /** Does `o` on lane C have right of way over a car on lane L? */
  private prior(L: Lane, C: Lane, o: Car, me: Car, od: number, md: number): boolean {
    if (L.turn === 'uturn' && C.turn !== 'uturn') return true; if (C.turn === 'uturn' && L.turn !== 'uturn') return false; if (L.rank !== C.rank) return C.rank > L.rank; if (L.kind !== 'junction' || C.kind !== 'junction') return od < md - .5 || (Math.abs(od - md) <= .5 && o.id < me.id);
    const dh = wrap(C.h0 - L.h0); if (Math.abs(dh) > 2.25) { const r = (t: string) => t === 'left' ? 0 : 1; if (r(L.turn) !== r(C.turn)) return r(C.turn) > r(L.turn); if (L.turn === 'right' && C.turn === 'left') return false; return od < md; }
    if (Math.abs(dh) < .6) return od < md; return dh > 0; // dh > 0: the other one comes from the right
  }
  private canGrant(c: Car, b: Block): string {
    const patient = c.wait < 7, toBlock = b.s0 - c.d; for (const s of b.sig) if (this.red(s.i) && c.commit < s.d - .01) return 'signal';
    for (const q of b.items) for (const z of q.lane.zones) {
      if (z.a0 > q.a1) continue; const big = z.big && !c.bus; const C = this.net.lanes[z.o], mine = b.items.some((k) => k.lane === C);
      for (const h of this.holders[z.o]) if (h.car !== c && !(big && !h.car.bus) && h.car.tail - h.d0 < z.b1 + .3) { if (C.kind === 'road' && C.stopS <= z.b0 + .1 && h.car.d - h.d0 < z.b0 - .2 && !h.car.blocks.some((k) => k.granted && k.s0 > h.d0 + C.stopS - .6)) continue; return 'holder'; }
      for (const o of this.occ[z.o]) if (o.car !== c && !(big && !o.car.bus) && o.r < z.b1 + .2 && o.f > z.b0 - .2) { const own = c.route[c.i].lane; if (!(mine && o.car.route[o.car.i]?.lane === own)) return 'occupied'; }
      if (q.a1 < q.lane.len && !q.lane.ctl) continue; // on the exit lane only bodies count
      const t = this.clearTime(c, Math.max(0, toBlock) + (q.d0 - b.s0) + Math.min(z.a1, q.a1) + c.dims.len, 6.5) + c.driver.gap * (c.wait > 18 ? .5 : 1);
      if (!C.ctl) { for (const o of this.occ[z.o]) if (o.car !== c && !(big && !o.car.bus) && o.f < z.b0 && !o.side) { const sp = Math.max(o.car.v, 2); if (o.car.v > .4 && (z.b0 - o.f) / sp < t && C.stopS > z.b0) return 'approach'; } continue; }
      for (const o of this.intent[z.o]) {
        if (o.car === c || (big && !o.car.bus) || c.route[c.i].lane === o.car.route[o.car.i].lane || this.holders[z.o].some((h) => h.car === o.car)) continue; const od = o.dist, late = o.car.wait > 25 && c.wait < o.car.wait - 5 && toBlock > 3; if (!this.prior(q.lane, C, o.car, c, od, q.d0 - c.d) && !late) continue;
        if (o.car.reason === 'signal' || o.car.reason === 'stop') continue; if (o.car.v < .5) { if (!patient && !late && c.wait > o.car.wait - 2) continue; if (od > 14) continue; if (o.car.reason === 'room' || o.car.reason === 'ped') continue; return 'priority'; }
        if ((od + z.b0) / Math.max(o.car.v, 3.5) < t) return 'priority';
      }
    }
    for (const r of b.rails) { const tm = this.clearTime(c, Math.max(0, r.d1 - c.d) + c.dims.len, 6), dwell = c.bus?.stops.some((s) => !s.done && s.d > r.d0 - 2 && s.d < r.d1 + 14) ? 24 : 0; if (this.trams.eta(r.track, r.t0, r.t1) < tm + dwell + 5) return 'tram'; }
    // do not enter a junction that cannot be left again
    const need = c.dims.len + 1.2; if (c.hurry < 2 && b.e < c.end - .1) { let best = Infinity, who: Car | null = null; for (let k = 0; k < c.route.length; k++) { const s = c.route[k]; if (s.d0 + s.lane.len < b.s0 || s.d0 > b.e + need) continue; for (const o of this.occ[s.lane.i]) if (o.car !== c && !(o.side && s.lane.ctl)) { const r = s.d0 + (o.r < 0 && k > 0 && o.from !== c.route[k - 1].lane.i ? 0 : o.r); if (s.d0 + o.f > c.d + .1 && r < best) { best = r; who = o.car; } } } if (who && best - b.e < need && (who.v < 2.2 || who.a < -1.5)) return 'room'; for (const s of b.sig) void s; const sg = c.route.find((s) => s.lane.signal >= 0 && s.d0 + s.lane.signalS > b.e + .5); if (sg && sg.d0 + sg.lane.signalS - b.e < need - 1 && this.red(sg.lane.signal)) return 'room'; }
    return '';
  }

  /* ---- car following ---- */
  private idm(c: Car, gap: number, dv: number, s0: number): number { const q = c.driver, ss = s0 + Math.max(0, c.v * q.T + c.v * dv / (2 * Math.sqrt(q.a * q.b))); return -q.a * (ss / Math.max(gap, .15)) ** 2; }
  private drive(c: Car, dt: number): void {
    const q = c.driver, v = c.v, brakeD = v * v / (2 * q.b) + v * 1.2 + 8; this.build(c, c.d + Math.max(45, brakeD + 15));
    let free = Infinity, hard = Infinity, acc = Infinity, why = ''; const limit = (a: number, r: string) => { if (a < acc) { acc = a; why = r; } };
    const stopAt = (d: number, r: string) => { const g = d - c.d; hard = Math.min(hard, Math.max(0, g)); const b0 = q.b * .8, vt = Math.sqrt(2 * b0 * Math.max(0, g - .03)), need = v * v / (2 * Math.max(.05, g)); limit(need > b0 * 1.15 ? -need * 1.05 : v > vt - b0 * .5 ? clamp((vt - v) / .35 - (v > .3 ? b0 * .8 : 0), -need * 1.2 - .6, q.a * .7) : Infinity, r); };
    // desired speed from limits, bends, and a little look ahead
    let idx = c.i; const la = v * v / 3 + 7; for (let s = 0; s < la; s += 2) { const d = c.d + s; while (idx < c.route.length - 1 && d > c.route[idx + 1].d0) idx++; const g = c.route[idx], l = g.lane, k = l.turn === 'straight' ? 0 : Math.abs(l.path.curv(d - g.d0)); let vi = l.speed / 3.6 * q.v * (c.bus ? Math.min(1, 50 / l.speed) : 1); if (k > .004) vi = Math.min(vi, Math.sqrt((c.bus ? 1.3 : q.lat) / k)); if (l.narrow) vi = Math.min(vi, 5.5); vi = Math.max(vi, 2); free = Math.min(free, Math.sqrt(vi * vi + 2 * 1.5 * s)); if (d > c.end) break; }
    free *= c.slow; const fa = v < free ? q.a * (1 - (v / free) ** 4) : -Math.min(2.4, 1.1 * (v - free) + .2); acc = fa; why = '';
    // leader
    let lead: Car | null = null, gap = Infinity; for (let k = c.i; k < c.route.length && c.route[k].d0 - c.d < Math.min(brakeD + 12, gap); k++) { const g = c.route[k], my = c.d - g.d0; for (const o of this.occ[g.lane.i]) { if (o.car === c) continue; if (k === c.i && (o.f < my - .01 || (Math.abs(o.f - my) <= .01 && o.car.id > c.id)) && !(o.side && o.f > my - 1)) continue; const e = g.d0 + (o.r < 0 && k > 0 && o.from !== c.route[k - 1].lane.i ? 0 : o.r) - c.d; if (e < gap) { gap = e; lead = o.car; } } }
    c.lead = lead; if (lead) { const lv = lead.state === 'drive' ? Math.max(0, lead.v) : 0; limit(fa + this.idm(c, gap, v - lv, q.s0), lv < .3 ? 'queue' : 'lead'); hard = Math.min(hard, Math.max(0, gap - .5)); }
    // signals
    for (let k = c.i; k < c.route.length && c.route[k].d0 - c.d < brakeD + 10; k++) { const s = c.route[k]; if (s.lane.signal < 0) continue; const d = s.d0 + s.lane.signalS; if (c.commit >= d - .01 && c.d < d - .02 && this.red(s.lane.signal) && v * v / (this.sig.aspect(this.net.signals[s.lane.signal].group) === 'red' ? 13 : 6) < d - .05 - c.d) c.commit = -1; if (d < c.d - .05 || c.commit >= d - .01) continue; if (!this.red(s.lane.signal)) { const g = d - c.d; if (g < .3) c.commit = d; continue; } const a = this.sig.aspect(this.net.signals[s.lane.signal].group); if (a === 'amber' && (c.d > d - .9 && v > .8 || v * v / (2 * 3.2) > d - .6 - c.d)) { c.commit = d; continue; } stopAt(d - .6, 'signal'); for (const b of c.blocks) if (b.granted && !b.entered && b.e > d) this.revoke(c, b); break; }
    // right of way
    for (const b of c.blocks) { if (b.s0 - c.d > brakeD + 6) break; if (c.d >= b.s0 - .05 && b.granted) b.entered = true; if (b.granted) { if (!b.entered && c.still > 3 && b.s0 - c.d > 1.5) { this.revoke(c, b); } else continue; } const r = this.canGrant(c, b); if (!r) { b.granted = true; for (const k of b.items) this.holders[k.lane.i].push({ car: c, d0: k.d0 }); continue; } if (c.d > b.s0 + .6) { /* placed inside by the initial fill */ b.granted = b.entered = true; for (const k of b.items) this.holders[k.lane.i].push({ car: c, d0: k.d0 }); continue; } stopAt(b.s0 - .25, r); break; }
    // pedestrian crossings
    for (let k = c.i; k < c.route.length && c.route[k].d0 - c.d < brakeD; k++) for (const x of c.route[k].lane.cross) { const X = this.net.crossings[x.x]; if (!X.users.length) continue; const line = c.route[k].d0 + x.s - (X.marked ? 2.9 : 2.1) - c.d; if (line < -1.2) continue; const g = Math.max(line, .0), dec = v * v / (2 * Math.max(g, .2)); let stop = false; for (const u of X.users) { const rem = (x.t - u.t) * u.dir; if (u.on ? rem > -1.5 && (X.marked || rem < 9) && dec < 6.5 : X.marked && !X.signal && rem > 0 && dec < (c.driver.type === 'hasty' ? 1.6 : 2.6)) stop = true; } if (stop) { stopAt(c.d + line, 'ped'); } }
    // loose obstacles on the lane
    { const reach = brakeD + 3, p = pa; let hit = -1, hv = 0, some = false; for (const o of this.thingList) { const dx = o.x - c.x, dz = o.z - c.z, r = reach + 8; if (dx * dx + dz * dz < r * r) { some = true; break; } } if (some) for (let s = .2; s < reach && hit < 0; s += 1) { this.point(c, c.d + s, p); const sg = this.segAt(c, c.d + s), h = sg.lane.path.heading(c.d + s - sg.d0), nx = Math.cos(h), nz = -Math.sin(h), lat = c.lat + (c.latT - c.lat) * clamp(s / 7, 0, 1); this.things.near(p[0], p[2], 2.6, (o) => { if (hit >= 0) return; const ox = o.x + o.vx * Math.min(1, s / Math.max(v, 3)) - p[0], oz = o.z + o.vz * Math.min(1, s / Math.max(v, 3)) - p[2], along = ox * Math.sin(h) + oz * Math.cos(h), side = ox * nx + oz * nz - lat; if (Math.abs(along) < .9 + o.r * .5 && Math.abs(side) < c.dims.wid / 2 + o.r + (c.still > 3 && !o.still ? .05 : .22)) { hit = s - o.r; hv = Math.max(0, o.vx * Math.sin(h) + o.vz * Math.cos(h)); if (o.ped && c.still > 9 && Math.abs(o.vx) + Math.abs(o.vz) < .3) this.shoo.set(o.id, { h, x: p[0], z: p[2] }); if (o.still) c.timer += dt; } else if (o.ped && Math.abs(along) < 1 && Math.abs(side) < 2.4) free = Math.min(free, 5.6); }); } if (hit >= 0) { limit(fa + this.idm(c, Math.max(.2, hit - .3), v - hv, 1.4), 'thing'); if (hit < .6 && v < 1) hard = 0; if (v > 4 && v * v / (2 * Math.max(.3, hit)) > 5) this.events.push({ type: 'brake', x: c.x, z: c.z, car: c }); } else if (c.timer && c.latT === 0) c.timer = 0; if (v > free) limit(-Math.min(2.4, v - free + .2), 'thing'); this.swerve(c, hit >= 0); }
    // bus stops and parking
    if (c.bus) { const s = c.bus.stops.find((x) => !x.done); if (s && s.d - c.d < brakeD + 5) { if (s.d - c.d < .6 && v < .15) { c.state = 'wait'; c.bus.dwell = this.rng.range(11, 19); } else stopAt(s.d, 'stop'); } }
    if (c.bay && c.state === 'drive') { const s = c.end - c.d; if (s < brakeD + 5) { if (s < .5 && v < .15) c.state = 'wait'; else stopAt(c.end, 'park'); } }
    // integration with limited jerk; emergencies may brake at once
    acc = clamp(acc, -8, q.a * 1.2); c.a = acc < -3.8 ? acc : c.a + clamp(acc - c.a, -9 * dt, 3.2 * dt); let nv = Math.max(0, v + c.a * dt), step = (v + nv) / 2 * dt; if (nv * nv / 2 / 7.5 > hard + .02) { nv = Math.min(nv, Math.sqrt(15 * hard)); step = Math.min(step, nv * dt); } if (step > hard) { step = hard; nv = Math.min(nv, hard / dt); } if (nv < .02 && acc <= 0) nv = 0; if (nv === 0) c.a = Math.min(0, c.a);
    c.v = nv; c.d += step; c.reason = why; c.brake = c.a < -.6 || nv < .1; c.still = nv < .1 ? c.still + dt : 0; if (nv > 1.5 || why === 'signal' || why === '') c.wait = 0; else if (nv < .6) c.wait += dt; c.hurry = c.still > 42 && why !== 'signal' ? 2 : 0;
    // impatient horn when somebody blocks the lane
    c.horn = Math.max(0, c.horn - dt); if (c.still > (q.type === 'hasty' ? 5 : 11) && why === 'thing' && c.horn === 0) { c.horn = 9 + this.rng.next() * 8; this.events.push({ type: 'horn', x: c.x, z: c.z, car: c }); }
    // indicators: 30 m before the turn until it is done
    c.blink = 0; for (let k = c.i; k < c.route.length && c.route[k].d0 - c.d < Math.max(22, v * 3); k++) { const t = c.route[k].lane.turn; if (t === 'left' || t === 'changeL' || t === 'uturn') { c.blink = 1; break; } if (t === 'right' || t === 'changeR') { c.blink = -1; break; } } if (c.bay && c.end - c.d < 28) { const m = c.bay.man!; c.blink = wrap(m.path.heading(m.path.len) - m.path.heading(0)) > 0 ? 1 : -1; } if (c.latT > .5) c.blink = 1;
  }
  /** Goes round something that stands in the lane when the other side is free. */
  private swerve(c: Car, blocked: boolean): void {
    if (c.latT === 0 && blocked && c.still > 4 && c.timer > 3) { const l = c.route[c.i].lane, s = c.d - c.route[c.i].d0; if (l.kind === 'road' && !l.ctl && s > 2 && l.len - s > 26) { let ok = true, p = pb; for (let u = -4; u <= 24 && ok; u += 2) { l.path.at(s + u, p); const h = l.path.heading(s + u), x = p[0] + Math.cos(h) * 2.9, z = p[2] - Math.sin(h) * 2.9; if (this.net.cell(x, z) & (MASK.BUILDING | MASK.BLOCK) || !(this.net.cell(x, z) & MASK.ROAD)) ok = false; this.things.near(x, z, 1.6, () => { ok = false; }); this.net.nearLanes(x, z, 1.5, (o) => { if (o !== l && this.occ[o.i].some((q) => q.car !== c)) ok = false; }); } if (ok) { c.latT = 2.9; c.still = 0; } } }
    else if (c.latT > 0) { let near = false; for (let s = -7; s <= 7; s += 1.5) { this.point(c, c.d + s, pb); this.things.near(pb[0], pb[2], 2.2, (o) => { if (o.still) near = true; }); } if (!near && c.v > .5) { c.timer = 0; c.latT = 0; } }
    c.lat += clamp(c.latT - c.lat, -Math.max(.02, c.v * .012), Math.max(.0, c.v * .014));
  }

  /* ---- standing phases ---- */
  private sweepFree(m: Maneuver, c: Car): boolean { for (const w of m.sweeps) { const l = this.net.lanes[w.lane]; for (const o of this.occ[w.lane]) if (o.car !== c && o.r < w.s1 + 1.5 && (o.f > w.s0 - 1.5 || (w.s0 - o.f) / Math.max(1, o.car.v) < 7 && o.car.v > .3)) return false; for (const k of l.prev) if (w.s0 < 30 && this.holders[k].some((h) => h.car !== c)) return false; } for (let s = 0; s <= m.path.len; s += 1.2) { const p = m.path.at(s, pa); let hit = false; this.things.near(p[0], p[2], 2, (o) => { if (Math.hypot(o.x - p[0], o.z - p[2]) < 1.6 + o.r) hit = true; }); if (hit) return false; } return true; }
  private standing(c: Car, dt: number): void {
    c.a = 0; c.brake = true;
    if (c.bus && c.state === 'wait') { const b = c.bus; b.dwell -= dt; b.doors = clamp(b.doors + (b.dwell > 2 ? dt / 1.3 : -dt / 1.3), 0, 1); c.v = 0; if (b.dwell <= 0 && b.doors === 0) { b.stops.find((s) => !s.done)!.done = true; c.state = 'drive'; c.still = 0; } return; }
    const m = c.bay?.man; if (!m) { c.state = 'drive'; return; }
    if (c.state === 'wait') { c.v = 0; c.still += dt; if (this.sweepFree(m, c)) { c.state = 'parkin'; c.mp = 0; c.still = 0; } else if (c.still > 30) { c.bay = null; this.leave(c); } return; }
    if (c.state === 'parkin') { const r = m.path.len - c.mp, vt = Math.min(1.9, Math.sqrt(2 * .7 * r) + .05); c.v += clamp(vt - c.v, -2.5 * dt, 1 * dt); if (this.manBlocked(c, 1)) c.v = 0; c.mp += c.v * dt; c.blink = c.blink || -1; if (r < .04) { c.v = 0; c.mp = m.path.len; c.state = 'parked'; c.blink = 0; c.timer = this.rng.range(40, 400); this.stats.parkedIn++; this.release(c, true); } return; }
    if (c.state === 'parkout') { if (c.timer > 0) { c.timer -= dt; c.v = 0; if (c.timer <= 0 && !this.sweepFree(m, c)) c.timer = .8; return; } const r = c.mp, vt = -Math.min(1.5, Math.sqrt(2 * .6 * r) + .05); c.v += clamp(vt - c.v, -.9 * dt, 2.5 * dt); if (this.manBlocked(c, -1)) c.v = 0; c.mp = Math.max(0, c.mp + c.v * dt); if (c.mp < .03) { c.v = 0; c.bay = null; c.state = 'drive'; c.still = 0; } return; }
    if (c.state === 'parked') { c.v = 0; c.brake = false; c.timer -= dt; }
  }
  /** Everybody on foot, also on the pavement: the ends of a parking car reach over it. */
  walkers: { x: number; y: number; z: number }[] = [];
  /** Somebody in the strip that the moving end of a manoeuvring car is about to cover. */
  private manBlocked(c: Car, dir: number): boolean { const D = c.dims, off = D.ov + D.wb / 2 - D.len / 2, S = Math.sin(c.h), K = Math.cos(c.h), x = c.x + S * (off + dir * D.len / 2), z = c.z + K * (off + dir * D.len / 2), reach = 1 + Math.abs(c.v) * .9; let hit = false; this.things.near(x, z, 4, (o) => { const dx = o.x - x, dz = o.z - z, al = (dx * S + dz * K) * dir, la = Math.abs(dx * K - dz * S); if (al > -.5 && al < reach + o.r && la < D.wid / 2 + .25 + o.r) hit = true; }); if (!hit) for (const o of this.walkers) { const dx = o.x - x, dz = o.z - z; if (Math.abs(dx) + Math.abs(dz) > 6 || Math.abs(o.y - c.y) > 2.5) continue; const al = (dx * S + dz * K) * dir, la = Math.abs(dx * K - dz * S); if (al > -.5 && al < reach + .3 && la < D.wid / 2 + .55) return true; } return hit; }
  /** New destination from where the car stands. */
  private leave(c: Car): boolean { const l = c.route[c.i].lane; for (let k = 0; k < 6; k++) { const to = this.exits[this.rng.weighted(this.exits.map((e) => WEIGHT[e.cls] ?? .1))], r = this.findRoute(l, to, c.id + k * 977, .3); if (r && r.length > 1) { const b = c.blocks.length ? c.route.length : c.i + 1; if (b > c.i + 1) { for (const q of c.blocks) if (!q.entered && q.granted) this.revoke(c, q); c.blocks = c.blocks.filter((q) => q.entered); } c.built = Math.min(c.built, c.i + 1); this.setRoute(c, r.slice(1), c.i + 1); return true; } } return false; }

  /* ---- coming and going ---- */
  private create(slot: number, r: Lane[], d: number, v: number): Car {
    const look = this.slots[slot], van = look.kind === 'van', roll = this.rng.next(), dr = look.kind === 'bus' ? DRIVERS.careful : van && roll < .7 ? DRIVERS.delivery : roll < .18 ? DRIVERS.careful : roll < .32 ? DRIVERS.hasty : roll < .4 ? DRIVERS.stranger : DRIVERS.normal;
    const c = new Car(this.nid++, look, { ...dr, v: dr.v * this.rng.range(.96, 1.04), T: dr.T * this.rng.range(.9, 1.15) }); if (look.kind === 'bus') c.driver.v = .95; c.slot = slot; this.freeSlots.splice(this.freeSlots.indexOf(slot), 1); this.setRoute(c, r); c.d = d; c.v = v; while (c.i < c.route.length - 1 && c.d > c.route[c.i + 1].d0) c.i++; c.j = 0; this.place(c); c.px = c.x; c.py = c.y; c.pz = c.z; c.ph = c.h; this.cars.push(c); this.stats.spawned++; if (!this.hidden(c.x, c.z)) this.stats.seenSpawn++; return c;
  }
  private slotFor(bus: boolean): number { const f = this.freeSlots.filter((s) => (this.slots[s].kind === 'bus') === bus); return f.length ? this.rng.pick(f) : -1; }
  private remove(c: Car): void { this.release(c, true); this.cars.splice(this.cars.indexOf(c), 1); this.freeSlots.push(c.slot); this.stats.removed++; if (!this.hidden(c.x, c.z)) this.stats.seenSpawn++; }
  /** Takes a car out of the simulation, e.g. after a crash: the renderer keeps the wreck and reports it as an obstacle. Its slot stays taken until `restore`. */
  detach(c: Car): number { this.release(c, true); const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); return c.slot; }
  restore(slot: number): void { if (!this.freeSlots.includes(slot)) this.freeSlots.push(slot); }
  /** Empties a bay, e.g. because the player's car stands there. */
  clearBay(i: number): void { if (this.bays[i]) { this.bays[i] = null; this.baysVersion++; } }
  private entryFree(l: Lane, len: number): boolean { return !this.occ[l.i].some((o) => o.r < len + 9) && !this.cars.some((c) => c.route[c.i].lane === l && c.d - c.dims.len < len + 9); }
  private newTrip(): { r: Lane[]; bay: Bay | null } | null {
    let best: { r: Lane[]; bay: Bay | null } | null = null, bw = -1; for (let k = 0; k < 4; k++) {
      const from = this.entries[this.rng.weighted(this.entries.map((e) => WEIGHT[e.cls] ?? .1))]; let bay: Bay | null = null, to: Lane; if (this.rng.chance(.16)) { bay = this.freeBay(); if (!bay) continue; to = this.net.lanes[bay.man!.lane]; } else { to = this.exits[this.rng.weighted(this.exits.map((e) => WEIGHT[e.cls] ?? .1))]; if (to.base.slice(0, 4) === from.base.slice(0, 4)) continue; }
      const r = this.findRoute(from, to, this.nid * 31 + k, .35); if (!r || r.some((l) => l.turn === 'uturn')) continue; const w = this.routePasses(r) * (.5 + this.rng.next()); if (w > bw) { bw = w; best = { r, bay }; }
    } return best;
  }
  private freeBay(): Bay | null { for (let k = 0; k < 30; k++) { const i = this.rng.int(this.bays.length), b = this.net.bays[i]; if (b.man && !this.bays[i] && !this.cars.some((c) => c.bay === b) && Math.hypot(b.x, b.z) < 420) return b; } return null; }
  private aimAt(c: Car, b: Bay): void { c.bay = b; c.end = c.route[c.route.length - 1].d0 + b.man!.s + c.dims.wb / 2 + c.dims.ov; }
  /** Fills the network at the start so that the first picture is not empty. */
  populate(): void { this.updateTarget(); for (let g = 0; g < this.target * 12 && this.cars.length < this.target; g++) { this.index(); const s = this.slotFor(false), t = this.newTrip(); if (s < 0 || !t) continue; const D = DIMS[this.slots[s].kind]; let L = 0; for (const l of t.r) L += l.len; const d = this.rng.range(D.len + 2, L * .9); let a = 0, k = 0; while (k < t.r.length - 1 && a + t.r[k].len < d) a += t.r[k++].len; const l = t.r[k], q = d - a; if (l.ctl || q < D.len + 3 || q > l.stopS - 16 || l.rails.length || this.occ[l.i].some((o) => o.r < q + 8 && o.f > q - D.len - 8) || l.cross.some((x) => Math.abs(x.s - q) < 7)) continue; const c = this.create(s, t.r, d, l.speed / 3.6 * .6); c.j = k; if (t.bay) this.aimAt(c, t.bay); c.built = k; } this.index(); }
  private updateTarget(): void { this.target = Math.round(this.max * clamp(carDensity(this.clock), .04, 1)); }
  private flow(dt: number): void {
    this.spawnT -= dt; this.bayT -= dt; if (this.spawnT <= 0) { this.spawnT = this.rng.range(.8, 2.2); this.updateTarget(); const n = this.cars.filter((c) => !c.bus && c.state !== 'parked').length; if (n < this.target) { const s = this.slotFor(false), t = s < 0 ? null : this.newTrip(); if (t) { const D = DIMS[this.slots[s].kind], q = t.r[0].path.at(0, pa); if (this.entryFree(t.r[0], D.len) && this.hidden(q[0], q[2])) { let gap = 60, a = 0; for (const l of t.r.slice(0, 4)) { for (const o of this.occ[l.i]) gap = Math.min(gap, a + o.r - D.len * .3); a += l.len; } const c = this.create(s, t.r, D.len * .3, Math.min(t.r[0].speed / 3.6 * .75, Math.sqrt(2 * Math.max(.5, gap - 4)))); if (t.bay) this.aimAt(c, t.bay); } } } }
    // somebody drives away from a parking bay now and then
    if (this.bayT <= 0) { this.bayT = this.rng.range(14, 40) / clamp(carDensity(this.clock), .15, 1); const s = this.freeSlots.length, n = this.cars.filter((c) => c.state !== 'parked').length; if (s && n < this.target + 3) for (let k = 0; k < 40; k++) { const i = this.rng.int(this.bays.length), b = this.net.bays[i], lk = this.bays[i]; if (!lk || !b.man || Math.hypot(b.x, b.z) > 420) continue; const sl = this.freeSlots.find((q) => this.slots[q].kind === lk.kind && this.slots[q].color === lk.color); const near = this.observer && Math.hypot(b.x - this.observer.x, b.z - this.observer.z) < 45; if (sl === undefined || (near && !this.hidden(b.x, b.z))) continue; const l = this.net.lanes[b.man.lane], to = this.exits[this.rng.weighted(this.exits.map((e) => WEIGHT[e.cls] ?? .1))], r = this.findRoute(l, to, this.nid, .3); if (!r || r.length < 2) continue; this.bays[i] = null; this.baysVersion++; const seen = this.stats.seenSpawn, c = this.create(sl, r, b.man.s + DIMS[lk.kind].wb / 2 + DIMS[lk.kind].ov, 0); this.stats.seenSpawn = seen; c.bay = b; c.state = 'parkout'; c.mp = b.man.path.len; c.timer = this.rng.range(4, 9); this.placeMan(c); c.px = c.x; c.py = c.y; c.pz = c.z; c.ph = c.h; this.stats.parkedOut++; break; } }
    this.net.data.buses.forEach((b, i) => { this.busT[i] -= dt; if (this.busT[i] > 0) return; const hw = busHeadway(b.line, this.clock); if (!hw) { this.busT[i] = 60; return; } const s = this.slotFor(true), l = b.lanes.map((id) => this.net.locate(id, 0)!.lane); if (s < 0 || !this.entryFree(l[0], 12)) { this.busT[i] = 15; return; } const q = l[0].path.at(0, pa); if (!this.hidden(q[0], q[2])) { this.busT[i] = 10; return; } const c = this.startBus(b, s); if (c) this.busT[i] = hw * 60 * this.rng.range(.95, 1.05); else this.busT[i] = 1e9; });
  }
  private startBus(b: BusRoute, slot: number): Car | null {
    // lanes that were cut for lane changes consist of three pieces
    const r: Lane[] = [], at: number[] = []; for (const id of b.lanes) { at.push(r.length); let l = this.net.locate(id, 0)!.lane; r.push(l); while (l.next.length && this.net.lanes[l.next[0]].base === l.base) { l = this.net.lanes[l.next[0]]; r.push(l); } }
    for (let k = 1; k < r.length; k++) if (!r[k - 1].next.includes(r[k].i)) return null; for (const q of r[0].rails) if (this.trams.eta(q.track, q.t0 - 12, q.t1 + 12) < 25) return null; const c = this.create(slot, r, 4, 6), stops: BusStop[] = [];
    for (const s of b.stops as (BusRoute['stops'][number] & { i: number })[]) { const q = this.net.locate(s.lane, s.s)!, k = r.indexOf(q.lane, at[s.i]); if (k < 0) continue; let d = c.route[k].d0 + clamp(q.s + 4, 13, Math.max(13, q.lane.stopS - .5)); if (q.lane.len < 13) d = c.route[k].d0 + q.lane.stopS - .5; stops.push({ d, id: s.id, name: s.name, done: false }); } c.bus = { r: b, stops, dwell: 0, doors: 0 }; return c;
  }

  /* ---- step ---- */
  step(dt: number): void {
    this.t += dt; this.events.length = 0; this.index(); for (const c of this.cars) { c.px = c.x; c.py = c.y; c.pz = c.z; c.ph = c.h; c.pv = c.v; }
    for (const c of this.cars) {
      const d = c.d, mp = c.mp, v = c.v; if (c.state === 'drive') this.drive(c, dt); else this.standing(c, dt);
      if (c.state === 'parkin' || c.state === 'parkout' || c.state === 'parked') this.placeMan(c); else this.place(c);
      // last line of defence: no body may enter another one
      if (c.v !== 0 && c.state !== 'parked') { const D = c.dims, cx = c.x + Math.sin(c.h) * (D.ov + D.wb / 2 - D.len / 2), cz = c.z + Math.cos(c.h) * (D.ov + D.wb / 2 - D.len / 2); for (const o of this.cars) { if (o === c || Math.abs(o.x - c.x) + Math.abs(o.z - c.z) > 22) continue; const O = o.dims, ox = o.x + Math.sin(o.h) * (O.ov + O.wb / 2 - O.len / 2), oz = o.z + Math.cos(o.h) * (O.ov + O.wb / 2 - O.len / 2); if (Math.abs(o.y - c.y) < 3 && obbHit(cx, cz, c.h, D.len / 2 + .05, D.wid / 2 + .03, ox, oz, o.h, O.len / 2 + .05, O.wid / 2 + .03)) { const ahead = (ox - cx) * Math.sin(c.h) + (oz - cz) * Math.cos(c.h); if (ahead * Math.sign(c.v || 1) > 0) { c.d = d; c.mp = mp; c.v = 0; c.a = 0; void v; c.still += dt; c.reason = 'guard'; this.stats.guard++; if (c.state === 'parkin' || c.state === 'parkout') this.placeMan(c); else this.place(c); break; } } } }
      this.release(c);
    }
    for (const c of [...this.cars]) {
      if (c.state === 'drive' && !c.bay && c.d > c.end) { if (c.tail > c.end - 1 && (this.hidden(c.x, c.z) || c.d > c.end + 70)) this.remove(c); continue; }
      if (c.state === 'parked' && (this.hidden(c.x, c.z) || (this.observer && Math.hypot(c.x - this.observer.x, c.z - this.observer.z) > 60))) { this.bays[c.bay!.i] = c.look; this.baysVersion++; const n = this.stats.seenSpawn; this.remove(c); this.stats.seenSpawn = n; continue; }
      // recovery: first another way, then vanish where nobody sees it
      if (c.state === 'drive' && c.still > 30 && c.reason !== 'signal' && this.t - c.rerouted > 25 && !c.bus && c.route[c.i].lane.next.length > 1 && c.blocks.every((b) => !b.entered)) { c.rerouted = this.t; if (this.leave(c)) c.bay = null; }
      if (c.still > 65 && c.state !== 'parked' && this.hidden(c.x, c.z)) { this.stats.recovered++; this.remove(c); }
    }
    this.flow(dt);
  }
  /** Cars near a crossing leave a pedestrian enough time? Used by the people simulation. `need` = seconds on the road. */
  gapFor(lane: number, s: number, need: number, marked: boolean): boolean {
    const look = (l: Lane, at: number, depth: number): boolean => {
      for (const o of this.occ[l.i]) { if (o.r > at + 2.7) continue; if (o.f > at - 1.8) return false; const d = at - 2.4 - o.f, v = o.car.v; if (marked ? v * v / 4.4 > d && d / Math.max(v, 1) < need + 1 : v > .3 ? d / Math.max(v, 3) < need + 1.5 : d < 1 && o.car.still < 1.5) return false; }
      if (at < 95 && depth < 6) for (const k of l.prev) { { if (!look2(this.net.lanes[k], this.net.lanes[k].len + at, l, depth + 1)) return false; } } return true;
    };
    const look2 = (l: Lane, at: number, to: Lane, depth: number): boolean => { for (const o of this.occ[l.i]) { const k = o.car.i + 1, r = o.car.route; if (!o.side && !r.slice(o.car.j, k + 5).some((q) => q.lane === to)) continue; if (o.side) continue; const d = at - 2.4 - o.f, v = o.car.v; if (o.r > at + 2.7) continue; if (o.f > at - 1.8) return false; if (marked ? v * v / 4.4 > d && d / Math.max(v, 1) < need + 1 : v > .3 && d / Math.max(v, 3) < need + 1.5) return false; } if (at < 95 && depth < 6) for (const k of l.prev) if (!look2(this.net.lanes[k], this.net.lanes[k].len + at, to, depth + 1)) return false; return true; };
    return look(this.net.lanes[lane], s, 0);
  }
}
const pa = p3(), pb = p3(), pc = p3();
export type { Zone };
