// Tram line 8 on the real tracks: timetable, driving, stops, doors, waiting for obstacles.
import { tramHeadway, type Clock } from './demand';
import type { Network, Track } from './network';
import { clamp, Grid, Rng, type P3 } from './util';
import type { Signals } from './signals';
import type { Thing, TramInfo } from './traffic';

export const TRAM_LEN = 31.5;
/** Door centres in metres behind the front of the tram (boarding side right). Overwritten by the vehicle model when it names its doors. */
export const DOORS = { at: [4.3, 8.2, 13.9, 17.6, 23.3, 27.2], width: 1.3 };
export class TramCar {
  s = 0; ps = 0; v = 0; a = 0; next = 0; state: 'run' | 'dwell' = 'run'; dwell = 0; doors = 0; atStop: string | null = null; load: number; bell = 0; held = 0;
  /** Number of passengers still to get off at the current stop. */ off = 0; since = 0; block = 0; end: string;
  constructor(readonly id: number, readonly track: Track, rng: Rng) { this.load = 20 + rng.int(50); this.end = track.dir; }
  get rear(): number { return this.s - TRAM_LEN; }
}
export class Trams implements TramInfo {
  list: TramCar[] = []; private rng: Rng; private nextT: number[]; private nid = 1; events: { type: 'bell'; x: number; z: number; tram: TramCar }[] = []; private guards: { ctl: string; track: number; t0: number; t1: number }[] = []; things: Grid<Thing> | null = null; hidden: (x: number, z: number) => boolean = () => true; max = 4;
  /** Players who ride keep the tram from being removed. */ riding: TramCar | null = null;
  constructor(readonly net: Network, readonly sig: Signals, seed: number, private clock: Clock) {
    this.rng = new Rng(seed ^ 0x7a11); this.nextT = net.tracks.map((_, i) => 12 + i * 95);
    for (const s of net.signals) if (s.type === 'tram_priority') for (const t of net.tracks) { let a = Infinity, b = -Infinity; for (const l of net.lanes) if (/^r204/.test(l.id)) for (const r of l.rails) if (r.track === t.i) { a = Math.min(a, r.t0); b = Math.max(b, r.t1); } if (b > a && !this.guards.some((g) => g.ctl === s.controller && g.track === t.i)) this.guards.push({ ctl: s.controller, track: t.i, t0: a, t1: b }); }
  }
  /** Seconds the tram needs to s, including waiting time at stops in between. */
  private etaOf(t: TramCar, s: number): number { const d = s - t.s; let w = d / Math.max(11, t.v); if (t.state === 'dwell') w += Math.max(0, t.dwell); for (let i = t.next; i < t.track.stops.length; i++) { const q = this.stopS(t.track, i); if (q > t.s + 1 && q < s - 2) w += 14; else if (t.state === 'dwell') break; } return w; }
  eta(track: number, t0: number, t1: number): number { let m = 999; for (const t of this.list) { if (t.track.i !== track || t.rear > t1 + 1) continue; if (t.s > t0 - 3) return 0; m = Math.min(m, this.etaOf(t, t0)); } return m; }
  stopS(t: Track, i: number): number { return t.stops[i].s + 3; }
  /** Set every tick by the world: lane holders standing on the rails. */ blocked: (track: number, s0: number, s1: number) => number = () => Infinity;
  /** Set by the world: nobody is on or about to cross the first metres of a track, where a tram enters the map. */ entryFree: (track: number) => boolean = () => true;
  private vmax(t: Track, s: number): number { const k = Math.abs(t.path.curv(s)); return Math.min(13.3, k > .002 ? Math.sqrt(.75 / k) : 99); }
  step(dt: number): void {
    this.events.length = 0; const hw = tramHeadway(this.clock);
    this.net.tracks.forEach((tr, i) => { this.nextT[i] -= dt; if (this.nextT[i] > 0) return; if (!hw) { this.nextT[i] = 60; return; } const p: P3 = [0, 0, 0]; tr.path.at(0, p); if (this.list.length >= this.max || !this.hidden(p[0], p[2]) || this.list.some((t) => t.track === tr && t.rear < 25) || !this.entryFree(i)) { this.nextT[i] = 6; return; } const t = new TramCar(this.nid++, tr, this.rng); t.s = t.ps = -2; t.v = 8; this.list.push(t); this.nextT[i] = hw * 60 * this.rng.range(.93, 1.07); });
    for (const t of this.list) {
      t.ps = t.s; t.since += dt; t.bell = Math.max(0, t.bell - dt); const tr = t.track;
      if (t.state === 'dwell') {
        t.v = 0; t.a = 0; t.dwell -= dt; const closing = t.dwell < 2.2 && !t.block; t.doors = clamp(t.doors + (closing ? -dt / 1.6 : dt / 1.6), 0, 1); if (t.dwell < 2.2 && t.block) t.dwell = 2.2; if (t.dwell <= 0 && t.doors === 0) { t.state = 'run'; t.atStop = null; t.next++; t.since = 0; } continue;
      }
      let vt = Infinity; for (let u = 0; u < t.v * t.v / 1.6 + 6; u += 3) { const m = Math.min(this.vmax(tr, t.s + u), this.vmax(tr, t.s + u - 15)); vt = Math.min(vt, Math.sqrt(m * m + 2 * .9 * u)); }
      const target = t.next < tr.stops.length ? this.stopS(tr, t.next) : Infinity; let gap = target - t.s, emerg = false; if (Number.isFinite(target)) vt = Math.min(vt, Math.sqrt(Math.max(0, 2 * .95 * (gap - .05))) + .02);
      for (const o of this.list) if (o !== t && o.track === tr && o.s > t.s) { const g = o.rear - t.s - 8; vt = Math.min(vt, Math.sqrt(Math.max(0, 2 * 1 * g))); gap = Math.min(gap, g); }
      const br = t.v * t.v / 2.4 + 9, b = this.blocked(tr.i, t.s, t.s + br + 25) - t.s - 2; if (b < br + 25) { vt = Math.min(vt, Math.sqrt(Math.max(0, 2 * 1.3 * b))); if (b < br - 4) emerg = true; gap = Math.min(gap, b); }
      const p: P3 = [0, 0, 0]; let seen = false; if (this.things) for (let u = .5; u < br && !seen; u += 1.2) { tr.path.at(t.s + u, p); this.things.near(p[0], p[2], 2.4, (o) => { if (seen) return; const ox = o.x + o.vx * Math.min(1, u / Math.max(4, t.v)) - p[0], oz = o.z + o.vz * Math.min(1, u / Math.max(4, t.v)) - p[2]; if (Math.hypot(ox, oz) < 1.35 + o.r) { seen = true; const g = u - 2.5 - o.r; vt = Math.min(vt, Math.sqrt(Math.max(0, 2 * 1.8 * g))); emerg = g < t.v * t.v / 3; } }); } if (seen && t.bell === 0) { t.bell = 3.5; tr.path.at(t.s, p); this.events.push({ type: 'bell', x: p[0], z: p[2], tram: t }); }
      const want = clamp((vt - t.v) * 2, emerg ? -2.8 : -1.25, 1.05); t.a += clamp(want - t.a, -(emerg ? 6 : 1.6) * dt, 1.1 * dt); if (t.v > vt + .4) t.a = Math.min(t.a, want); t.v = Math.max(0, t.v + t.a * dt); if (t.v * dt > Math.max(0, gap)) { t.v = Math.max(0, gap) / dt; }
      t.s += t.v * dt; t.held = t.v < .1 ? t.held + dt : 0;
      if (Number.isFinite(target) && target - t.s < .4 && t.v < .35) { t.v = 0; t.a = 0; t.state = 'dwell'; t.dwell = this.rng.range(17, 27); t.atStop = tr.stops[t.next].id; t.since = 0; t.off = -1; }
    }
    this.list = this.list.filter((t) => { if (t.rear < t.track.path.len + 2) return true; const p: P3 = [0, 0, 0]; t.track.path.at(t.track.path.len, p); return t === this.riding || (!this.hidden(p[0], p[2]) && t.rear < t.track.path.len + 60); });
    for (const g of this.guards) { const e = this.eta(g.track, g.t0, g.t1), o = this.guards.some((q) => q.ctl === g.ctl && q.track < g.track) ? this.sig.tramEta.get(g.ctl) ?? 999 : 999; this.sig.tramEta.set(g.ctl, Math.min(e, o)); }
  }
  /** World position of a door, `out` metres outside the car body. */
  door(t: TramCar, i: number, out: number): { x: number; y: number; z: number; h: number } { const p: P3 = [0, 0, 0], s = t.s - DOORS.at[i]; t.track.path.at(s, p); const h = t.track.path.heading(s); return { x: p[0] - Math.cos(h) * (1.2 + out), y: p[1], z: p[2] + Math.sin(h) * (1.2 + out), h }; }
  /** Next departures for a stop: minutes until arrival. */
  departures(stopId: string): { line: string; dest: string; min: number }[] {
    const o: { line: string; dest: string; min: number }[] = []; for (const tr of this.net.tracks) { const i = tr.stops.findIndex((s) => s.id === stopId); if (i < 0) continue; const s = this.stopS(tr, i); for (const t of this.list) if (t.track === tr && t.s <= s + .5) o.push({ line: '8', dest: tr.dir, min: this.etaOf(t, s) / 60 }); const hw = tramHeadway(this.clock); if (hw) for (let k = 0; k < 2; k++) o.push({ line: '8', dest: tr.dir, min: (this.nextT[tr.i] + s / 11 + 14 * i) / 60 + k * hw }); } return o.sort((a, b) => a.min - b.min).slice(0, 4);
  }
}
