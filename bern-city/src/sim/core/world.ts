// The complete simulation without rendering. Same seed, same inputs, same result.
import { Network, type WorldData } from './network';
import { People, type PlayerInfo } from './people';
import { Signals } from './signals';
import { Traffic, type Kind, type Look, type Observer, type Thing } from './traffic';
import { Trams } from './trams';
import { clamp, Grid, hash, type P3 } from './util';
import type { Clock } from './demand';

export const TICK = 0.05;
export interface WorldOptions { seed: number; cars: number; people: number; clock: Clock; buses?: number; /** Looks of the moving cars; generated when omitted. */ looks?: Look[] }
export class SimWorld {
  readonly net: Network; readonly signals: Signals; readonly traffic: Traffic; readonly trams: Trams; readonly people: People; readonly clock: Clock; time = 0; /** Extra obstacles for this tick: player, cars with physics. */ extra: Thing[] = []; private things = new Grid<Thing>(4);
  constructor(data: WorldData | Network, o: WorldOptions) {
    const net = this.net = data instanceof Network ? data : new Network(data); for (const c of net.crossings) c.users.length = 0; this.clock = o.clock; this.signals = new Signals(net); this.trams = new Trams(net, this.signals, o.seed, this.clock);
    const looks = o.looks ?? makeLooks(o.cars, o.buses ?? 2, o.seed); this.traffic = new Traffic(net, this.signals, this.trams, o.seed, looks, this.clock); this.people = new People(net, this.traffic, this.trams, this.signals, o.seed, o.people, this.clock); this.trams.hidden = (x, z) => this.traffic.hidden(x, z);
    this.trams.blocked = (track, s0, s1) => this.railBlock(track, s0, s1); this.trams.entryFree = (t) => this.entryFree(t); this.traffic.populate();
    // trams that are already under way
    for (let i = 0; i < 3200; i++) this.trams.step(TICK * 2); this.people.populate(); this.feed();
  }
  /** Nearest position on a track where a car stands on the rails. */
  private entryFree(track: number): boolean { for (const c of this.traffic.cars) { if (c.state === 'parked') continue; const far = c.bus ? 160 : 35; for (let k = c.j; k < c.route.length; k++) { const q = c.route[k]; if (q.d0 - c.d > far) break; for (const r of q.lane.rails) if (r.track === track && r.t0 < 100 && q.d0 + r.a1 > c.tail - 1 && q.d0 + r.a0 < c.d + far) return false; } } return true; }
  private railBlock(track: number, s0: number, s1: number): number { const T = this.net.tracks[track]; let m = Infinity; for (const c of this.traffic.cars) { if (c.state === 'parked') continue; for (let k = c.j; k <= c.i; k++) { const l = c.route[k].lane; for (const r of l.rails) { if (r.track !== track || r.t1 < s0 - 2 || r.t0 > s1) continue; const a = c.tail - c.route[k].d0, b = c.d - c.route[k].d0; if (b < r.a0 - .3 || a > r.a1 + .3) continue; for (const u of c.bus ? [0, .2, .4, .6, .8, 1] : [0, .5, 1]) { const D = c.dims, x = c.x + Math.sin(c.h) * (D.ov + D.wb / 2 - D.len * u), z = c.z + Math.cos(c.h) * (D.ov + D.wb / 2 - D.len * u), q = T.path.project(x, z, r.t0 - 6, r.t1 + 6); if (q.d < D.wid / 2 + 1.75 && q.s > s0 - 1) m = Math.min(m, q.s - 1); } } } } return m; }
  private feed(): void { const g = this.things, a = this.traffic.thingList; g.clear(); a.length = 0; for (const q of [this.people.things, this.extra]) for (const t of q) { g.add(t.x, t.z, t); a.push(t); } this.traffic.things = g; this.trams.things = g; }
  observe(o: Observer | null, player: PlayerInfo | null): void { this.traffic.observer = o; this.people.observer = o; this.people.player = player; }
  step(): void { this.time += TICK; this.feed(); this.signals.step(TICK); this.trams.step(TICK); this.traffic.step(TICK); for (const e of this.traffic.events) if (e.type === 'horn') this.people.noise(e.x, e.z); this.people.rain = this.clock.rain; this.people.step(TICK); }
  /** Interpolated ground height of the road or foot network is not needed here; renderers ask the physics. */
  static pos(p: P3): P3 { return p; }
}
export function makeLooks(cars: number, buses: number, seed: number): Look[] { const o: Look[] = [], mix: [Kind, number][] = [['kombi', .28], ['hatch', .58], ['suv', .8], ['sedan', .9], ['van', 1]]; for (let i = 0; i < cars; i++) o.push({ kind: mix.find((m) => (i * .618034 + hash(seed, 1)) % 1 < m[1])![0], color: Math.floor(hash(seed, i, 11) * 12) }); for (let i = 0; i < buses; i++) o.push({ kind: 'bus', color: 0 }); return o; }
export { clamp };
