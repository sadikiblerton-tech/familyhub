// Live performance state: the quality ladder writes it, every system may read it each frame (no events, no allocations).
import { settings } from './settings';

export type PerfMode = 'auto' | 'smooth' | 'balanced' | 'beautiful';
/** Everything the ladder may change while playing. None of it needs a new shader program. */
export interface Knobs {
  /** Share of the full render resolution. */ scale: number;
  /** Edge of the cached sun shadow map. */ shadowMap: number;
  /** The shadow of moving things is drawn every n-th frame. */ shadowEvery: number; /** Radius of that shadow in metres. */ shadowRadius: number;
  /** Lawn blades on or off. */ grass: boolean; bloom: boolean;
  /** Share of moving cars, people on screen, view distance. */ traffic: number; people: number; view: number;
}
const DETAIL: Omit<Knobs, 'scale'>[] = [
  { shadowMap: 2048, shadowEvery: 1, shadowRadius: 30, grass: true, bloom: true, traffic: 1, people: 1, view: 1 },
  { shadowMap: 1536, shadowEvery: 2, shadowRadius: 22, grass: true, bloom: true, traffic: 1, people: 1, view: 1 },
  { shadowMap: 1536, shadowEvery: 2, shadowRadius: 22, grass: false, bloom: true, traffic: 1, people: 1, view: 1 },
  { shadowMap: 1536, shadowEvery: 2, shadowRadius: 22, grass: false, bloom: false, traffic: 1, people: 1, view: 1 },
  { shadowMap: 1024, shadowEvery: 3, shadowRadius: 18, grass: false, bloom: false, traffic: 0.5, people: 0.6, view: 1 },
  { shadowMap: 1024, shadowEvery: 3, shadowRadius: 18, grass: false, bloom: false, traffic: 0.5, people: 0.5, view: 0.6 },
];
const SCALES = [1, 0.9, 0.8, 0.7, 0.6], SCALES_DESK = [1, 0.93, 0.87, 0.8];
const FIXED: Record<Exclude<PerfMode, 'auto'>, [number, number]> = { smooth: [3, 3], balanced: [1, 1], beautiful: [0, 0] };
export const MODE_NAME: Record<PerfMode, string> = { auto: 'Automatisch', smooth: 'Flüssig', balanced: 'Ausgewogen', beautiful: 'Schön' };

export const PERF: Knobs & { /** Increases with every change. */ version: number; /** Steps below the best picture, 0 to 9. */ level: number;
  /** What the camera can see of the outdoor world: all of it, a part through windows, nothing. */ world: 'full' | 'window' | 'none' } = { scale: 1, ...DETAIL[0], version: 0, level: 0, world: 'full' };

const KEY = 'bern-city.leistung', VERSION = 3;
interface Stored { v: number; dev: string; s: number; d: number; cap: number; fails: number }

/** Steps resolution first, then shadows, grass, post effects, traffic and view distance; climbs back slowly and remembers the result per device. */
export class Ladder {
  /** Frames per second the pacer aims at: 60 when the device holds it, otherwise an even 30. */ cap = 60;
  private s = 1; private d = 0; private scales: number[]; private maxD: number; private dev: string;
  private n = 0; private sum = 0; private late = 0; private cpu = 0; private grace = 1.2; private age = 0; private goodFor = 0; private wait = 12; private lastUp = -1e9; private clock = 0; private capFails = 0; private saveT = 0;

  constructor(private lite: boolean, private onChange: () => void) {
    this.scales = lite ? SCALES : SCALES_DESK; this.maxD = lite ? DETAIL.length - 1 : 2; if (!lite) this.s = 0;
    this.dev = `${screen.width}x${screen.height}@${devicePixelRatio}|${navigator.hardwareConcurrency ?? 0}|${/OS (\d+)|Chrome\/(\d+)/.exec(navigator.userAgent)?.[0] ?? ''}`;
    try { const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null; if (o && o.v === VERSION && o.dev === this.dev) { this.s = Math.min(o.s, this.scales.length - 1); this.d = Math.min(o.d, this.maxD); this.cap = o.cap === 30 ? 30 : 60; this.capFails = o.fails; this.wait = 40; } } catch { /* private mode */ }
    settings.on((_, k) => { if (k === 'perfMode') { this.reset(); this.apply(); } }); this.apply();
  }
  get mode(): PerfMode { return settings.value.perfMode; }
  /** Current steps, for the corner display. */
  get steps() { const [s, d] = this.now(); return { s, d, cap: this.cap }; }
  private now(): [number, number] { const m = this.mode; if (m === 'auto') return [this.s, this.d]; const f = FIXED[m] ?? [1, 1]; return [Math.min(f[0], this.scales.length - 1), Math.min(f[1], this.maxD)]; }
  private reset() { this.n = this.sum = this.late = this.cpu = this.goodFor = 0; this.grace = 0.6; }
  private apply() { const [s, d] = this.now(); Object.assign(PERF, DETAIL[d], { scale: this.scales[s], level: s + d }); PERF.version++; this.onChange(); }
  /** A pause in the measurement: loading, menus, cuts. */
  hold(t = 0.8) { this.grace = Math.max(this.grace, t); this.n = this.sum = this.late = this.cpu = 0; }

  /** Short of memory: lowest shadow size, no lawn, half the traffic. */
  emergency() { this.d = Math.max(this.d, this.maxD); this.s = Math.max(this.s, 2); this.wait = 300; settings.value.perfMode = 'auto'; this.apply(); this.saveSoon(); }
  /** One drawn frame: `interval` since the last drawn one, `cpu` script time, `slot` the wanted interval (all ms). */
  frame(interval: number, cpu: number, slot: number) {
    const dt = interval / 1000; this.clock += dt; this.age += dt;
    if (interval > 400) return this.hold(0.5);
    if ((this.grace -= dt) > 0) return;
    this.n++; this.sum += interval; this.cpu += cpu; if (interval > slot * 1.35) this.late++;
    const quick = this.age < 9, tried = this.clock - this.lastUp < 3; if (this.sum < (tried ? 300 : quick ? 600 : 1600) || this.n < 8) return;
    const mean = this.sum / this.n, late = this.late / this.n, load = this.cpu / this.n / slot, span = this.sum / 1000; this.n = this.sum = this.late = this.cpu = 0;
    const bad = mean > slot * 1.12 || late > 0.15, good = mean < slot * 1.04 && late < 0.03;
    // The even pace is found in every mode, the picture only changes in the automatic one.
    if (this.mode !== 'auto') { if (this.cap === 60 && mean > slot * 1.3 && ++this.capFails >= 3) this.setCap(30); return; }
    if (bad) {
      this.goodFor = 0; if (this.clock - this.lastUp < 25) { this.wait = Math.min(300, Math.max(45, this.wait * 2.5)); this.lastUp = -1e9; }
      // With 60 Hz and vsync everything between 17 and 33 ms looks the same, so first find out how far lower resolution helps.
      // When even that does not reach 60, 30 even pictures with a better image are the smoother choice.
      if (this.cap === 60 && this.lite && (mean > slot * 2.6 || this.s + this.d >= 5)) { this.capFails++; this.s = Math.min(this.s, mean > 30 ? 2 : 1); this.d = Math.min(this.d, 1); this.setCap(30); this.apply(); return; }
      if (this.down(load)) { if (mean > slot * 1.6) this.down(load); this.apply(); this.saveSoon(); this.grace = 0.35; }
    } else if (good) {
      if ((this.goodFor += span) > this.wait) {
        this.goodFor = 0;
        if (this.s + this.d > 0 && load < 0.7) { if (this.d > 0) this.d--; else this.s--; this.lastUp = this.clock; this.apply(); this.saveSoon(); this.grace = 0.2; }
        else if (this.cap === 30 && this.capFails < 3 && load < 0.3) { this.lastUp = this.clock; this.setCap(60); }
      }
    } else this.goodFor = Math.max(0, this.goodFor - span);
    if (this.saveT && this.clock > this.saveT) this.save();
  }
  /** Script time cannot be won back with resolution, so a busy processor lowers detail first. */
  private down(load: number) { const canS = this.s < this.scales.length - 1, canD = this.d < this.maxD; if (!canS && !canD) return false; if (canS && !(load > 0.7 && canD)) this.s++; else if (canD) this.d++; else this.s++; return true; }
  private setCap(c: 30 | 60) { this.cap = c; this.reset(); this.saveSoon(); }
  private saveSoon() { this.saveT = this.clock + 4; }
  private save() { this.saveT = 0; if (this.mode !== 'auto') return; try { localStorage.setItem(KEY, JSON.stringify({ v: VERSION, dev: this.dev, s: this.s, d: this.d, cap: this.cap, fails: Math.min(2, this.capFails) } satisfies Stored)); } catch { /* storage unavailable */ } }
}

/** Draws on a steady divisor of the display rate and measures what really arrives on screen. */
export class Pacer {
  /** Display interval in ms, found from the callback times. */ refresh = 1000 / 60;
  private raf = 0; private drawn = 0; private gaps = new Float32Array(40); private gi = 0; private sorted = new Float32Array(40); private drift = 0;
  /** Interval between drawn frames in ms, real and smoothed for the simulation. */ interval = 16.7; dt = 1 / 60;
  /** Display rate measured on the idle title screen (30 Hz in the power saving mode of some phones). */
  probe(): Promise<void> {
    return new Promise((done) => { const g: number[] = []; let last = 0; const f = (t: number) => { if (last) g.push(t - last); last = t; if (g.length < 24) return void requestAnimationFrame(f); g.sort((a, b) => a - b); const m = g[8]; let b = 1000 / 60; for (const k of [1000 / 144, 1000 / 120, 1000 / 90, 1000 / 60, 1000 / 30]) if (Math.abs(k - m) < Math.abs(b - m)) b = k; this.refresh = b; done(); }; requestAnimationFrame(f); });
  }
  reset(now: number) { this.raf = this.drawn = now; this.drift = 0; }
  slot(cap: number) { return Math.max(1, Math.floor(1000 / this.refresh / cap + 0.35)) * this.refresh; }
  /** True when this callback should draw. */
  tick(now: number, cap: number): boolean {
    const gap = now - this.raf; this.raf = now; if (gap > 2 && gap < 60) { this.gaps[this.gi++ % 40] = gap; if (this.gi >= 40 && this.gi % 40 === 0) { this.sorted.set(this.gaps); this.sorted.sort(); const g = this.sorted[6]; const known = [1000 / 144, 1000 / 120, 1000 / 90, 1000 / 60, 1000 / 30]; let b = 1000 / 60; for (const k of known) if (Math.abs(k - g) < Math.abs(b - g)) b = k;
      // A busy graphics chip also makes the callbacks rare; only a faster display is believed while playing.
      if (b < this.refresh) this.refresh = b; } }
    const slot = this.slot(cap), since = now - this.drawn; if (since < slot - this.refresh * 0.5) return false;
    this.interval = since; this.drawn = now;
    // Times are quantised to whole display intervals; the remainder is paid back slowly, so that motion stays even.
    const k = Math.max(1, Math.round(since / this.refresh)), q = k * this.refresh; this.drift += since - q; if (Math.abs(this.drift) > this.refresh * 1.5) { this.drift = 0; this.dt = since / 1000; } else { const pay = this.drift * 0.1; this.drift -= pay; this.dt = (q + pay) / 1000; }
    return true;
  }
}

/** Cars, people and trams behind closed walls are not drawn. The garage lies under the houses, everything else above it. */
export const VIEW = { /** The garage can be seen from the camera. */ garage: true };
export function hiddenAt(x: number, y: number, z: number): boolean { return y < 6.5 && x > 182 && x < 205 && z > -42.5 && z < -10 ? !VIEW.garage : PERF.world === 'none'; }

/** Long set-up work while the game runs: ends its turn whenever more than `ms` have been used, so that pictures keep coming. */
export class Slices {
  private t = performance.now(); constructor(private ms = 5) {}
  get due() { return performance.now() - this.t > this.ms; }
  async rest(): Promise<void> { await new Promise<void>((r) => setTimeout(r, 0)); await new Promise<void>((r) => setTimeout(r, 4)); this.t = performance.now(); }
}
