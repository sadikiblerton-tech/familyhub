// Offline synthesis of all sounds into mono buffers. Pure functions, no samples, deterministic per variant.
export type Gen = (sr: number, variant: number) => Float32Array;

class Rng { constructor(private s: number) {} n() { this.s = (Math.imul(this.s, 1664525) + 1013904223) >>> 0; return this.s / 4294967296; } w() { return this.n() * 2 - 1; } r(a: number, b: number) { return a + (b - a) * this.n(); } }

/** RBJ biquad over a buffer, optional per-sample cutoff. */
function filt(x: Float32Array, sr: number, type: 'lp' | 'hp' | 'bp', f: number | ((i: number) => number), q = 0.707): Float32Array {
  const y = new Float32Array(x.length); let a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const set = (fc: number) => { const w = 2 * Math.PI * Math.min(fc, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al; if (type === 'lp') { b1 = (1 - c) / a0; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + c) / a0; b0 = b2 = -b1 / 2; } else { b0 = al / a0; b1 = 0; b2 = -b0; } a1 = -2 * c / a0; a2 = (1 - al) / a0; };
  const fn = typeof f === 'function' ? f : null; if (!fn) set(f as number);
  for (let i = 0; i < x.length; i++) { if (fn && i % 16 === 0) set(fn(i)); const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
const noise = (n: number, r: Rng) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = r.w(); return a; };
const mix = (n: number, ...p: [Float32Array, number, number?][]) => { const o = new Float32Array(n); for (const [b, g, at = 0] of p) for (let i = 0; i < b.length && i + at < n; i++) if (i + at >= 0) o[i + at] += b[i] * g; return o; };
const env = (b: Float32Array, sr: number, a: number, d: number, hold = 0) => { const A = a * sr, H = hold * sr; for (let i = 0; i < b.length; i++) b[i] *= i < A ? i / A : i < A + H ? 1 : Math.exp(-(i - A - H) / (d * sr)); return b; };
const norm = (b: Float32Array, p = 0.9) => { let m = 1e-6; for (const v of b) m = Math.max(m, Math.abs(v)); const g = p / m; for (let i = 0; i < b.length; i++) b[i] *= g; const f = Math.min(400, b.length >> 2); for (let i = 0; i < f; i++) b[b.length - 1 - i] *= i / f; return b; };
/** Makes a seamless loop by cross-fading the tail into the head. */
const loop = (b: Float32Array, sr: number, x = 0.4, p = 0.8) => { const f = Math.min(b.length >> 2, x * sr | 0), n = b.length - f, o = b.slice(0, n); for (let i = 0; i < f; i++) { const k = i / f; o[i] = b[i] * Math.sqrt(k) + b[n + i] * Math.sqrt(1 - k); } let m = 1e-6; for (const v of o) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) o[i] *= p / m; return o; };
/** Decaying sine modes: struck metal, plastic, wood. */
const modes = (n: number, sr: number, list: [number, number, number][], r: Rng) => { const o = new Float32Array(n); for (const [f, g, d] of list) { const ph = r.n() * 6, ff = f * r.r(0.985, 1.015); for (let i = 0; i < n; i++) o[i] += Math.sin(6.28318 * ff * i / sr + ph) * g * Math.exp(-i / sr / d); } return o; };
const burst = (sr: number, r: Rng, len: number, a: number, d: number, t: 'lp' | 'hp' | 'bp', f: number, q = 0.7) => env(filt(noise(len * sr | 0, r), sr, t, f, q), sr, a, d);
const thump = (sr: number, r: Rng, f0: number, f1: number, d: number) => { const n = d * 6 * sr | 0, o = new Float32Array(n); let p = r.n(); for (let i = 0; i < n; i++) { const t = i / sr; p += (f1 + (f0 - f1) * Math.exp(-t * 40)) / sr; o[i] = Math.sin(6.28318 * p) * Math.exp(-t / d) * Math.min(1, t * 900); } return o; };

/** Shoe on ground: heel strike, roll, toe. */
function step(o: { body: number; bodyF: number; click: number; clickF: number; grit: number; gritF: number; gritQ?: number; len?: number; modes?: [number, number, number][]; crunch?: number }): Gen {
  return (sr, v) => {
    const r = new Rng(1000 + v * 77), n = (o.len ?? 0.34) * sr | 0, toe = r.r(0.085, 0.12) * sr | 0, a: [Float32Array, number, number?][] = [];
    a.push([thump(sr, r, o.bodyF * 1.5, o.bodyF, 0.022), o.body]); a.push([burst(sr, r, 0.03, 0.0006, 0.005, 'bp', o.clickF * r.r(0.9, 1.1), 1.1), o.click]); a.push([burst(sr, r, 0.05, 0.002, 0.012, 'bp', o.clickF * 0.7, 0.9), o.click * 0.4, toe]);
    const g = filt(noise(n, r), sr, 'bp', o.gritF * r.r(0.85, 1.15), o.gritQ ?? 0.6);
    for (let i = 0; i < n; i++) { const t = i / sr; g[i] *= Math.exp(-(((t - 0.06) / 0.055) ** 2)) * 0.7 + Math.exp(-(((t - 0.13) / 0.035) ** 2)) * 0.45; } a.push([g, o.grit]);
    if (o.crunch) for (let k = 0; k < 26; k++) a.push([burst(sr, r, 0.012, 0.0004, r.r(0.001, 0.004), 'bp', r.r(0.6, 1.7) * o.gritF, 2.5), o.crunch * r.r(0.2, 1), r.r(0.0, 0.17) * sr | 0]);
    if (o.modes) a.push([modes(n, sr, o.modes, r), 1]);
    return norm(mix(n, ...a), 0.7);
  };
}

const TAU = 6.28318;
/** One-shot sounds: [generator, number of variants, reference gain]. */
export const SHOTS: Record<string, [Gen, number, number]> = {
  footstep_asphalt: [step({ body: 0.5, bodyF: 95, click: 0.9, clickF: 1500, grit: 0.55, gritF: 3600 }), 5, 0.3],
  footstep_sidewalk: [step({ body: 0.45, bodyF: 105, click: 1, clickF: 1850, grit: 0.42, gritF: 4200 }), 5, 0.3],
  footstep_concrete: [step({ body: 0.5, bodyF: 110, click: 1, clickF: 1700, grit: 0.35, gritF: 3900 }), 5, 0.3],
  footstep_cobble: [step({ body: 0.6, bodyF: 120, click: 1.1, clickF: 1350, grit: 0.4, gritF: 3000, modes: [[690, 0.06, 0.02]] }), 5, 0.32],
  footstep_grass: [step({ body: 0.5, bodyF: 70, click: 0.06, clickF: 700, grit: 1, gritF: 2300, gritQ: 0.45 }), 5, 0.2],
  footstep_gravel: [step({ body: 0.35, bodyF: 85, click: 0.2, clickF: 1200, grit: 0.5, gritF: 2600, crunch: 1.1 }), 5, 0.34],
  footstep_snow: [step({ body: 0.3, bodyF: 75, click: 0.03, clickF: 600, grit: 0.7, gritF: 1500, gritQ: 1.2, crunch: 0.5 }), 5, 0.28],
  footstep_wood: [step({ body: 0.9, bodyF: 130, click: 0.7, clickF: 1100, grit: 0.12, gritF: 2600, modes: [[178, 0.3, 0.04], [342, 0.14, 0.028]] }), 5, 0.3],
  footstep_tile: [step({ body: 0.35, bodyF: 120, click: 1.2, clickF: 2500, grit: 0.14, gritF: 4800, modes: [[1180, 0.05, 0.015]] }), 5, 0.28],
  footstep_carpet: [step({ body: 0.7, bodyF: 80, click: 0.04, clickF: 500, grit: 0.3, gritF: 900 }), 5, 0.16],
  footstep_metal: [step({ body: 0.4, bodyF: 140, click: 0.9, clickF: 2100, grit: 0.2, gritF: 3500, len: 0.6, modes: [[410, 0.22, 0.12], [873, 0.14, 0.09], [1490, 0.09, 0.06]] }), 5, 0.32],
  footstep_water: [step({ body: 0.3, bodyF: 90, click: 0.1, clickF: 900, grit: 1, gritF: 1400, gritQ: 1.1, crunch: 0.25, len: 0.45 }), 5, 0.3],
  // House door: latch, leaf, frame.
  door_open: [(sr, v) => { const r = new Rng(31 + v), n = 0.75 * sr | 0; const cr = filt(noise(n, r), sr, 'bp', (i) => 520 + 160 * Math.sin(i / sr * 9), 9); for (let i = 0; i < n; i++) { const t = i / sr; cr[i] *= Math.max(0, Math.sin((t - 0.16) / 0.55 * Math.PI)) * 0.35; } return norm(mix(n, [modes(n, sr, [[1900, 0.5, 0.012], [3100, 0.3, 0.008], [760, 0.35, 0.02]], r), 1], [modes(n, sr, [[2300, 0.5, 0.01], [930, 0.4, 0.02]], r), 0.9, 0.085 * sr | 0], [cr, 0.5])); }, 2, 0.4],
  door_close: [(sr, v) => { const r = new Rng(41 + v), n = 0.7 * sr | 0; return norm(mix(n, [thump(sr, r, 150, 82, 0.055), 1], [burst(sr, r, 0.12, 0.001, 0.025, 'lp', 900), 0.9], [modes(n, sr, [[240, 0.3, 0.05], [390, 0.2, 0.04], [2100, 0.25, 0.012]], r), 0.9], [modes(n, sr, [[1700, 0.4, 0.012], [2900, 0.2, 0.008]], r), 0.7, 0.04 * sr | 0])); }, 2, 0.55],
  car_door_open: [(sr, v) => { const r = new Rng(51 + v), n = 0.4 * sr | 0; return norm(mix(n, [modes(n, sr, [[1250, 0.5, 0.014], [2450, 0.35, 0.008], [620, 0.4, 0.02]], r), 0.8], [thump(sr, r, 210, 130, 0.018), 0.7, 0.012 * sr | 0], [burst(sr, r, 0.2, 0.03, 0.06, 'bp', 700), 0.18, 0.05 * sr | 0])); }, 2, 0.4],
  // Heavy, damped thud plus latch and seal: the sound of a well built car.
  car_door_close: [(sr, v) => { const r = new Rng(61 + v), n = 0.6 * sr | 0; return norm(mix(n, [thump(sr, r, 125, 58, 0.07), 1.2], [burst(sr, r, 0.16, 0.001, 0.03, 'lp', 520), 1.1], [modes(n, sr, [[1050, 0.16, 0.014], [1830, 0.1, 0.01]], r), 0.9, 0.008 * sr | 0], [burst(sr, r, 0.1, 0.004, 0.03, 'bp', 260, 2), 0.6, 0.014 * sr | 0])); }, 2, 0.75],
  belt_pull: [(sr) => { const r = new Rng(71), n = 0.7 * sr | 0, b = filt(noise(n, r), sr, 'bp', (i) => 1700 + 900 * Math.sin(i / n * 3.14), 1.4); for (let i = 0; i < n; i++) b[i] *= Math.sin(i / n * 3.14) ** 1.5 * (0.6 + 0.4 * Math.sin(TAU * 62 * i / sr)); return norm(b, 0.5); }, 1, 0.22],
  belt: [(sr) => { const r = new Rng(72), n = 0.28 * sr | 0; return norm(mix(n, [modes(n, sr, [[2700, 0.5, 0.006], [1400, 0.5, 0.01], [4100, 0.2, 0.004]], r), 0.7], [modes(n, sr, [[1900, 0.7, 0.01], [880, 0.5, 0.016], [3300, 0.3, 0.006]], r), 1, 0.035 * sr | 0])); }, 1, 0.3],
  belt_release: [(sr) => { const r = new Rng(73), n = 0.3 * sr | 0; return norm(mix(n, [modes(n, sr, [[1500, 0.7, 0.012], [760, 0.4, 0.02], [3000, 0.3, 0.006]], r), 1], [burst(sr, r, 0.2, 0.02, 0.05, 'bp', 1900, 1), 0.3, 0.05 * sr | 0])); }, 1, 0.28],
  // Relay: alternating tick and tock via two variants.
  blinker: [(sr, v) => { const r = new Rng(81), n = 0.06 * sr | 0, k = v % 2 ? 0.8 : 1; return norm(modes(n, sr, [[2050 * k, 0.6, 0.0045], [3600 * k, 0.35, 0.0025], [720 * k, 0.35, 0.007]], r), v % 2 ? 0.55 : 0.75); }, 2, 0.16],
  lock: [(sr) => { const r = new Rng(91), n = 0.32 * sr | 0, b = modes(n, sr, [[900, 0.5, 0.012], [1700, 0.3, 0.01]], r), c = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr, e = Math.min(1, t * 300) * (t < 0.07 ? 1 : Math.exp(-(t - 0.07) * 70)); c[i] = Math.sin(TAU * 2350 * t) * e; } return norm(mix(n, [b, 0.6], [thump(sr, r, 180, 120, 0.02), 0.5], [c, 0.35, 0.03 * sr | 0]), 0.6); }, 1, 0.4],
  unlock: [(sr) => { const r = new Rng(92), n = 0.42 * sr | 0, c = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; for (const a of [0.02, 0.14]) { const u = t - a; if (u > 0) c[i] += Math.sin(TAU * 2350 * u) * Math.min(1, u * 300) * (u < 0.05 ? 1 : Math.exp(-(u - 0.05) * 80)); } } return norm(mix(n, [modes(n, sr, [[1000, 0.5, 0.012], [1900, 0.3, 0.01]], r), 0.6], [thump(sr, r, 200, 130, 0.02), 0.5], [c, 0.35]), 0.6); }, 1, 0.4],
  starter: [(sr) => { const r = new Rng(95), n = 1.05 * sr | 0, b = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { const t = i / sr, f = 13.5 + 2 * Math.sin(t * 30); p += f / sr; const c = Math.max(0, Math.sin(TAU * p)) ** 2; b[i] = (Math.sin(TAU * 215 * t + 2.5 * c) * 0.35 + Math.sin(TAU * 430 * t) * 0.15 + r.w() * 0.25) * (0.45 + 0.55 * c) * Math.min(1, t * 50) * Math.min(1, (1.05 - t) * 12); } return norm(filt(b, sr, 'lp', 2200)); }, 1, 0.4],
  horn: [(sr) => { const n = 0.55 * sr | 0, b = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr, e = Math.min(1, t * 90) * Math.min(1, (0.55 - t) * 30); for (const f of [415, 498]) for (let h = 1; h < 9; h++) b[i] += Math.sin(TAU * f * h * t + h) * e / h ** 0.75 * (h === 1 ? 0.5 : 1); } return norm(filt(b, sr, 'bp', 1500, 0.5)); }, 1, 0.7],
  thunder: [(sr, v) => { const r = new Rng(101 + v), n = 7 * sr | 0, b = filt(filt(noise(n, r), sr, 'lp', (i) => 90 + 620 * Math.exp(-i / sr * 1.3), 0.6), sr, 'hp', 22); let k = 0, g = 0; for (let i = 0; i < n; i++) { const t = i / sr; if (i % 2600 === 0) g = r.r(0.25, 1); k += (g - k) * 0.00035; b[i] *= k * Math.exp(-t * 0.55) * Math.min(1, t * 9); } return norm(b); }, 2, 1],
  lift_bell: [(sr) => { const r = new Rng(111), n = 1.5 * sr | 0; return norm(modes(n, sr, [[1318, 0.6, 0.35], [2637, 0.15, 0.2], [3960, 0.05, 0.1]], r), 0.5); }, 1, 0.25],
  lift_door: [(sr) => { const r = new Rng(112), n = 1.7 * sr | 0, b = filt(noise(n, r), sr, 'bp', 480, 0.8); for (let i = 0; i < n; i++) { const t = i / sr; b[i] = (b[i] * 0.7 + Math.sin(TAU * 96 * t) * 0.07) * Math.min(1, t * 6) * Math.min(1, (1.7 - t) * 5); } return norm(mix(n, [b, 1], [thump(sr, r, 130, 75, 0.05), 0.35, 1.5 * sr | 0]), 0.6); }, 1, 0.3],
  switch: [(sr) => { const r = new Rng(121), n = 0.07 * sr | 0; return norm(modes(n, sr, [[1600, 0.6, 0.005], [3400, 0.3, 0.003], [520, 0.4, 0.008]], r), 0.6); }, 1, 0.2],
  key: [(sr) => { const r = new Rng(122), n = 0.9 * sr | 0, p: [Float32Array, number, number][] = []; for (let k = 0; k < 9; k++) p.push([modes(0.12 * sr | 0, sr, [[r.r(3800, 7000), 0.5, 0.02], [r.r(2500, 4200), 0.4, 0.014]], r), r.r(0.2, 1), r.r(0, 0.45) * sr | 0]); p.push([modes(0.2 * sr | 0, sr, [[1300, 0.9, 0.014], [640, 0.6, 0.02]], r), 1.1, 0.6 * sr | 0]); return norm(mix(n, ...p), 0.6); }, 1, 0.25],
  cloth: [(sr, v) => { const r = new Rng(131 + v), n = 0.3 * sr | 0, b = filt(noise(n, r), sr, 'bp', 2400 * r.r(0.8, 1.2), 0.7); for (let i = 0; i < n; i++) b[i] *= Math.sin(i / n * 3.14) ** 2; return norm(b, 0.4); }, 3, 0.08],
  impact: [(sr, v) => { const r = new Rng(141 + v), n = 0.9 * sr | 0; return norm(mix(n, [thump(sr, r, 140, 48, 0.09), 1.1], [burst(sr, r, 0.3, 0.0008, 0.06, 'bp', 900, 0.5), 1], [modes(n, sr, [[310, 0.4, 0.12], [587, 0.3, 0.1], [1130, 0.24, 0.07], [2290, 0.15, 0.05]], r), 0.8])); }, 3, 0.9],
  splash: [(sr, v) => { const r = new Rng(151 + v), n = 0.8 * sr | 0, b = filt(noise(n, r), sr, 'bp', (i) => 1000 + 2200 * Math.exp(-i / sr * 7), 0.6); return norm(env(b, sr, 0.02, 0.16)); }, 2, 0.4],
  shutter: [(sr) => { const r = new Rng(161), n = 0.16 * sr | 0; return norm(mix(n, [burst(sr, r, 0.03, 0.0005, 0.005, 'bp', 2600, 1), 1], [burst(sr, r, 0.04, 0.0005, 0.007, 'bp', 1800, 1), 0.9, 0.055 * sr | 0]), 0.6); }, 1, 0.25],
};

/** Loops. Engines are recorded at a reference speed and pitched by the playback rate. */
export const LOOPS: Record<string, [Gen, number]> = {
  // Four cylinder, 2000 rpm reference (rate = rpm / 2000): firing order 2, half order roughness, intake noise.
  engine: [(sr) => { const r = new Rng(201), base = 2000 / 60, cyc = Math.round(sr * 2 / base) , C = 16, n = cyc * C, b = new Float32Array(n); const amp = Array.from({ length: C * 4 }, () => r.r(0.86, 1.1)), cylF = [1, 0.93, 1.04, 0.97];
    for (let k = 0; k < C * 4; k++) { const at = k * cyc / 4 | 0, g = amp[k] * cylF[k % 4]; for (let i = 0; i < cyc; i++) { const t = i / sr, j = (at + i) % n; b[j] += g * (Math.sin(TAU * 88 * t) * Math.exp(-t * 75) + 0.5 * Math.sin(TAU * 176 * t + 0.7) * Math.exp(-t * 105) + 0.26 * Math.sin(TAU * 395 * t) * Math.exp(-t * 170) + 0.12 * r.w() * Math.exp(-t * 210)); } }
    const y = filt(filt(b, sr, 'lp', 1500), sr, 'hp', 32); return norm2(y, 0.8); }, 0.5],
  // Combustion edge under load, same reference speed.
  engine_load: [(sr) => { const r = new Rng(202), base = 2000 / 60, cyc = Math.round(sr * 2 / base), C = 16, n = cyc * C, b = new Float32Array(n); for (let k = 0; k < C * 4; k++) { const at = k * cyc / 4 | 0, g = r.r(0.85, 1.15); for (let i = 0; i < cyc / 2; i++) { const t = i / sr, j = (at + i) % n; b[j] += g * (Math.sign(Math.sin(TAU * 132 * t)) * 0.4 + r.w() * 0.5) * Math.exp(-t * 130); } } return norm2(filt(filt(b, sr, 'lp', 2600), sr, 'hp', 90), 0.7); }, 0.35],
  // Electric drive whine of the hybrid, 50 km/h reference.
  engine_electric: [(sr) => { const n = sr, b = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; b[i] = Math.sin(TAU * 620 * t) * 0.5 + Math.sin(TAU * 1240 * t) * 0.16 + Math.sin(TAU * 1860 * t + 0.5 * Math.sin(TAU * 22 * t)) * 0.1 + Math.sin(TAU * 78 * t) * 0.3; } return norm2(b, 0.5); }, 0.1],
  // Rolling noise, 50 km/h reference.
  tyre: [(sr) => { const r = new Rng(211), n = 3 * sr | 0, a = filt(filt(noise(n, r), sr, 'bp', 820, 0.5), sr, 'lp', 2600), c = filt(noise(n, r), sr, 'lp', 150); return loop(mix(n, [a, 1], [c, 1.6]), sr); }, 0.3],
  tyre_wet: [(sr) => { const r = new Rng(212), n = 3 * sr | 0; return loop(filt(filt(noise(n, r), sr, 'hp', 1400), sr, 'lp', 7500), sr); }, 0.25],
  tyre_gravel: [(sr) => { const r = new Rng(213), n = 2.5 * sr | 0, b = filt(noise(n, r), sr, 'bp', 1400, 0.5); for (let i = 0; i < n; i++) b[i] *= 0.3 + (r.n() < 0.004 ? 5 : 0); return loop(filt(b, sr, 'lp', 4200), sr); }, 0.4],
  skid: [(sr) => { const r = new Rng(214), n = 1.6 * sr | 0, b = new Float32Array(n); let p = 0, f = 0; for (let i = 0; i < n; i++) { f += (r.w() * 90 - f) * 0.002; p += (790 + f * 6) / sr; b[i] = Math.sin(TAU * p) * 0.5 + Math.sin(TAU * p * 2.02) * 0.25 + r.w() * 0.35; } return loop(filt(b, sr, 'bp', 1000, 0.7), sr, 0.25); }, 0.35],
  wind: [(sr) => { const r = new Rng(221), n = 9 * sr | 0, a = noise(n, r), b = filt(a, sr, 'bp', (i) => 260 + 130 * Math.sin(i / n * TAU * 2) + 70 * Math.sin(i / n * TAU * 5), 0.7), c = filt(a, sr, 'hp', 2400); for (let i = 0; i < n; i++) { const g = 0.62 + 0.25 * Math.sin(i / n * TAU * 3 + 1) + 0.13 * Math.sin(i / n * TAU * 7); b[i] = b[i] * g + c[i] * 0.05 * g * g; } return loop(b, sr, 1.5); }, 0.3],
  // Air stream around a moving car.
  airflow: [(sr) => { const r = new Rng(222), n = 3 * sr | 0; return loop(filt(filt(noise(n, r), sr, 'lp', 900), sr, 'hp', 110), sr); }, 0.3],
  rain: [(sr) => { const r = new Rng(231), n = 6 * sr | 0, b = filt(filt(noise(n, r), sr, 'hp', 900), sr, 'lp', 9000); for (let i = 0; i < n; i++) b[i] *= 0.32; for (let k = 0; k < 900; k++) { const at = r.n() * n | 0, f = r.r(1500, 5200), g = r.n() ** 3 * 0.9; for (let i = 0; i < 260 && at + i < n; i++) b[at + i] += Math.sin(TAU * f * i / sr) * g * Math.exp(-i / 50); } return loop(b, sr, 0.8); }, 0.32],
  rain_roof: [(sr) => { const r = new Rng(232), n = 5 * sr | 0, b = filt(noise(n, r), sr, 'bp', 700, 0.5); for (let i = 0; i < n; i++) b[i] *= 0.25; for (let k = 0; k < 1100; k++) { const at = r.n() * n | 0, f = r.r(240, 900), g = r.n() ** 2.5; for (let i = 0; i < 900 && at + i < n; i++) b[at + i] += Math.sin(TAU * f * i / sr) * g * Math.exp(-i / 160) * 0.5; } return loop(b, sr, 0.8); }, 0.35],
  // Blackbird, great tit and sparrows with pauses; 20 s before it repeats.
  birds: [(sr) => { const r = new Rng(241), n = 20 * sr | 0, b = new Float32Array(n); const chirp = (at: number, d: number, f0: number, f1: number, g: number, vib = 0) => { const s = at * sr | 0, m = d * sr | 0; let p = 0; for (let i = 0; i < m && s + i < n; i++) { const u = i / m, f = f0 + (f1 - f0) * u + vib * Math.sin(u * 40); p += f / sr; b[s + i] += (Math.sin(TAU * p) + 0.08 * Math.sin(TAU * p * 2)) * g * Math.sin(u * 3.1416) ** 0.7; } };
    for (let t = 0.6; t < 18;) { const k = r.n(); if (k < 0.3) { const g = r.r(0.3, 0.8); let u = t; const c = 5 + r.n() * 5 | 0; for (let i = 0; i < c; i++) { const d = r.r(0.09, 0.24), f = r.r(1800, 2900); chirp(u, d, f, f * r.r(0.8, 1.25), g, r.r(0, 90)); u += d + r.r(0.01, 0.07); } t = u + r.r(0.8, 2.4); } else if (k < 0.55) { const g = r.r(0.15, 0.5), c = 3 + r.n() * 4 | 0; for (let i = 0; i < c; i++) { chirp(t + i * 0.34, 0.12, 4700, 4500, g); chirp(t + i * 0.34 + 0.15, 0.13, 3600, 3500, g); } t += c * 0.34 + r.r(0.6, 2); } else { const g = r.r(0.06, 0.3), c = 3 + r.n() * 7 | 0; for (let i = 0; i < c; i++) chirp(t + i * r.r(0.16, 0.2), 0.05, r.r(3800, 5200), r.r(2800, 3800), g); t += c * 0.18 + r.r(0.4, 1.6); } } return norm(b, 0.6); }, 0.3],
  crickets: [(sr) => { const r = new Rng(242), n = 8 * sr | 0, b = new Float32Array(n); for (let k = 0; k < 4; k++) { const f = r.r(3900, 4700), g = r.r(0.2, 0.7), per = r.r(0.5, 0.9), o = r.n(); for (let i = 0; i < n; i++) { const t = i / sr, u = ((t / per + o) % 1) * per; if (u < 0.2) b[i] += Math.sin(TAU * f * t) * g * Math.max(0, Math.sin(TAU * 31 * u)) ** 2 * Math.sin(u / 0.2 * 3.14); } } return loop(b, sr, 0.3, 0.4); }, 0.1],
  // Distant traffic and the hum of a housing estate.
  city: [(sr) => { const r = new Rng(251), n = 12 * sr | 0, a = filt(noise(n, r), sr, 'lp', 210, 0.6), c = filt(noise(n, r), sr, 'bp', 620, 0.5); for (let i = 0; i < n; i++) { const u = i / n * TAU; a[i] = a[i] * (0.75 + 0.25 * Math.sin(u * 2 + 1)) + c[i] * (0.1 + 0.16 * Math.max(0, Math.sin(u * 3)) ** 3 + 0.12 * Math.max(0, Math.sin(u * 2 + 2)) ** 4); } return loop(a, sr, 2); }, 0.28],
  // Modern low floor tram: traction, rail joints, flange noise.
  tram: [(sr) => { const r = new Rng(261), n = 4 * sr | 0, a = filt(noise(n, r), sr, 'bp', 330, 0.6), c = filt(noise(n, r), sr, 'bp', 2300, 3); const b = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; b[i] = a[i] * 1.2 + c[i] * 0.06 + Math.sin(TAU * 196 * t) * 0.05 + Math.sin(TAU * 392 * t) * 0.03; } for (const at of [0.5, 0.72, 2.4, 2.62]) { const q = thump(sr, r, 130, 62, 0.05); for (let i = 0; i < q.length; i++) { const j = (at * sr | 0) + i; if (j < n) b[j] += q[i] * 0.4; } } return loop(b, sr, 0.35); }, 0.5],
  lift: [(sr) => { const r = new Rng(271), n = 3 * sr | 0, a = filt(noise(n, r), sr, 'lp', 260), b = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; b[i] = a[i] * 0.9 + Math.sin(TAU * 50 * t) * 0.2 + Math.sin(TAU * 100 * t) * 0.14 + Math.sin(TAU * 292 * t + Math.sin(TAU * 4 * t)) * 0.05; } return loop(b, sr); }, 0.25],
  garage_door: [(sr) => { const r = new Rng(281), n = 3 * sr | 0, a = filt(noise(n, r), sr, 'bp', 780, 0.7), b = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; b[i] = a[i] * 0.35 + Math.sin(TAU * 100 * t) * 0.25 + Math.sin(TAU * 200 * t) * 0.12 + Math.sin(TAU * 148 * t) * 0.1; } for (let t = 0.1; t < 2.9; t += 0.235) { const m = modes(0.16 * sr | 0, sr, [[430, 0.5, 0.03], [1120, 0.35, 0.022], [2050, 0.2, 0.014]], r); for (let i = 0; i < m.length; i++) { const j = (t * sr | 0) + i; if (j < n) b[j] += m[i] * 0.5; } } return loop(b, sr, 0.3); }, 0.45],
  coffee: [(sr) => { const r = new Rng(291), n = 3 * sr | 0, a = filt(noise(n, r), sr, 'hp', 2600), b = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; const p = Math.max(0, Math.sin(TAU * 50 * t)) ** 3; b[i] = p * 0.5 + Math.sin(TAU * 100 * t) * 0.2 + a[i] * (0.1 + 0.07 * Math.sin(TAU * 1.3 * t)) + a[i] * p * 0.12; } return loop(filt(filt(b, sr, 'lp', 6500), sr, 'hp', 45), sr); }, 0.3],
  alarm: [(sr) => { const n = sr, b = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; for (const a of [0, 0.14, 0.28, 0.42]) { const u = t - a; if (u > 0 && u < 0.085) b[i] += (Math.sin(TAU * 2048 * u) + 0.3 * Math.sin(TAU * 4096 * u)) * Math.min(1, u * 800, (0.085 - u) * 400); } } return norm2(b, 0.5); }, 0.3],
  room: [(sr) => { const r = new Rng(301), n = 5 * sr | 0, a = filt(noise(n, r), sr, 'lp', 170, 0.6), b = new Float32Array(n); for (let i = 0; i < n; i++) b[i] = a[i] + Math.sin(TAU * 50 * i / sr) * 0.03; return loop(b, sr, 1); }, 0.07],
  garage_room: [(sr) => { const r = new Rng(302), n = 5 * sr | 0, a = filt(noise(n, r), sr, 'bp', 190, 0.8), b = new Float32Array(n); for (let i = 0; i < n; i++) b[i] = a[i] + Math.sin(TAU * 100 * i / sr) * 0.05 + Math.sin(TAU * 50 * i / sr) * 0.05; return loop(b, sr, 1); }, 0.14],
};
function norm2(b: Float32Array, p: number) { let m = 1e-6; for (const v of b) m = Math.max(m, Math.abs(v)); for (let i = 0; i < b.length; i++) b[i] *= p / m; return b; }

/** Old short names stay valid. */
export const ALIAS: Record<string, string> = { door: 'door_close', car_door: 'car_door_close', lock_chirp: 'lock', chirp: 'lock', blink: 'blinker', bird: 'birds', ambience: 'city', city_ambience: 'city', garage: 'garage_door', coffee_machine: 'coffee', coffeemachine: 'coffee', footstep: 'footstep_asphalt', step: 'footstep_asphalt', elevator: 'lift', tire: 'tyre', horn_short: 'horn', crash: 'impact' };
