// Keyframed curves with monotone cubic interpolation: no overshoot, velocity zero where a value is held (planted feet stay planted).
export class Track {
  private m: number[][] = [];
  /** Keys: [time, ...values], times strictly increasing. */
  constructor(readonly k: number[][]) {
    const n = k.length, d = k[0].length - 1; for (let i = 0; i < n; i++) this.m.push(new Array<number>(d).fill(0));
    for (let c = 0; c < d; c++) for (let i = 1; i < n - 1; i++) {
      const h0 = k[i][0] - k[i - 1][0], h1 = k[i + 1][0] - k[i][0], s0 = (k[i][c + 1] - k[i - 1][c + 1]) / h0, s1 = (k[i + 1][c + 1] - k[i][c + 1]) / h1;
      if (s0 * s1 > 0) { const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0; this.m[i][c] = (w0 + w1) / (w0 / s0 + w1 / s1); }
    }
  }
  get end() { return this.k[this.k.length - 1][0]; }
  at(t: number, c = 0): number {
    const k = this.k, n = k.length; if (t <= k[0][0]) return k[0][c + 1]; if (t >= k[n - 1][0]) return k[n - 1][c + 1];
    let i = 0; while (k[i + 1][0] < t) i++; const h = k[i + 1][0] - k[i][0], u = (t - k[i][0]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * k[i][c + 1] + (u3 - 2 * u2 + u) * h * this.m[i][c] + (3 * u2 - 2 * u3) * k[i + 1][c + 1] + (u3 - u2) * h * this.m[i + 1][c];
  }
}
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a: number, b: number, t: number) => { const x = clamp01((t - a) / (b - a)); return x * x * (3 - 2 * x); };
/** Minimum jerk, the velocity profile of a human reach. */
export const jerk = (a: number, b: number, t: number) => { const x = clamp01((t - a) / (b - a)); return x * x * x * (x * (x * 6 - 15) + 10); };
export const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
