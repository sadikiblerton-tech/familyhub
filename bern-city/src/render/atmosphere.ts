// Physically based clear sky on the CPU (Hillaire 2020: Rayleigh, Mie, ozone, multiple scattering).
// The result is a small sky-view table for the GPU plus sun colour, sky irradiance and horizon colours for the lighting rig.
import * as THREE from 'three';

const RG = 6360, RT = 6460, H_CAM = 0.56;
const BR = [5.802e-3, 13.558e-3, 33.1e-3], OZ = [0.65e-3, 1.881e-3, 0.085e-3];
const MS = 3.996e-3, MA = 0.44e-3, HR = 8, HM = 1.2, G = 0.8;
export const LUT_W = 48, LUT_H = 64;
type RGB = [number, number, number];

const exitDist = (r: number, mu: number, R: number) => { const d = r * r * (mu * mu - 1) + R * R; return d < 0 ? -1 : -r * mu + Math.sqrt(d); };
const groundDist = (r: number, mu: number) => { const d = r * r * (mu * mu - 1) + RG * RG; if (d < 0 || mu >= 0) return -1; return -r * mu - Math.sqrt(d); };

export class Atmosphere {
  readonly data = new Uint16Array(LUT_W * LUT_H * 4);
  readonly lut = new Float32Array(LUT_W * LUT_H * 3);
  readonly texture = new THREE.DataTexture(this.data, LUT_W, LUT_H, THREE.RGBAFormat, THREE.HalfFloatType);
  /** Sun transmittance at the camera and cosine weighted sky irradiance, both for unit extraterrestrial sun. */
  sunT: RGB = [1, 1, 1]; skyE: RGB = [0, 0, 0];
  horizonSun: RGB = [0, 0, 0]; horizonAway: RGB = [0, 0, 0]; zenith: RGB = [0, 0, 0];
  private turb = -1;
  private tH = 24; private tM = 128; private trans = new Float32Array(24 * 128 * 3);
  private mH = 8; private mS = 32; private multi = new Float32Array(8 * 32 * 3);

  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
  }

  private ext(h: number, out: number[]) {
    const r = Math.exp(-h / HR), m = Math.exp(-h / HM) * this.turb * (MS + MA), o = Math.max(0, 1 - Math.abs(h - 25) / 15);
    for (let c = 0; c < 3; c++) out[c] = BR[c] * r + m + OZ[c] * o;
  }

  private build(turb: number) {
    this.turb = turb;
    const e = [0, 0, 0];
    for (let i = 0; i < this.tH; i++) for (let j = 0; j < this.tM; j++) {
      const r = RG + 100 * (i / (this.tH - 1)) ** 2 + 0.001, mu = muFrom(j / (this.tM - 1));
      const o = (i * this.tM + j) * 3;
      if (groundDist(r, mu) > 0) { this.trans[o] = this.trans[o + 1] = this.trans[o + 2] = 0; continue; }
      const d = exitDist(r, mu, RT), n = 40; let a = 0, b = 0, c = 0;
      for (let k = 0; k < n; k++) {
        const t = d * ((k + 0.5) / n) ** 2, w = 2 * d * ((k + 0.5) / n) / n;
        this.ext(Math.sqrt(r * r + t * t + 2 * r * mu * t) - RG, e);
        a += e[0] * w; b += e[1] * w; c += e[2] * w;
      }
      this.trans[o] = Math.exp(-a); this.trans[o + 1] = Math.exp(-b); this.trans[o + 2] = Math.exp(-c);
    }
    // Isotropic multiple scattering (equation 5-10 of the paper), 40 directions.
    const T = [0, 0, 0];
    for (let i = 0; i < this.mH; i++) for (let j = 0; j < this.mS; j++) {
      const h = 50 * (i / (this.mH - 1)) ** 2 + 0.01, r = RG + h, mus = (j / (this.mS - 1)) * 1.3 - 0.3;
      const L = [0, 0, 0], F = [0, 0, 0], N = 40;
      for (let s = 0; s < N; s++) {
        const y = 1 - (2 * s + 1) / N, ph = s * 2.39996, sx = Math.sqrt(1 - y * y) * Math.cos(ph);
        const gd = groundDist(r, y), d = gd > 0 ? gd : exitDist(r, y, RT), tr = [1, 1, 1], n = 16;
        const cosS = sx * Math.sqrt(Math.max(0, 1 - mus * mus)) + y * mus;
        for (let k = 0; k < n; k++) {
          const t = d * (k + 0.5) / n, dt = d / n, rr = Math.sqrt(r * r + t * t + 2 * r * y * t), hh = rr - RG;
          this.ext(hh, e);
          this.T(hh, (r * mus + t * cosS) / rr, T);
          const sR = Math.exp(-hh / HR), sM = Math.exp(-hh / HM) * turb * MS;
          for (let c = 0; c < 3; c++) {
            const sc = BR[c] * sR + sM, st = Math.exp(-e[c] * dt), I = (1 - st) / Math.max(e[c], 1e-9);
            L[c] += tr[c] * sc * I * T[c] / (4 * Math.PI); F[c] += tr[c] * sc * I; tr[c] *= st;
          }
        }
        if (gd > 0) { this.T(0.001, mus, T); for (let c = 0; c < 3; c++) L[c] += tr[c] * T[c] * Math.max(0, mus) * 0.25 / Math.PI; }
      }
      for (let c = 0; c < 3; c++) this.multi[(i * this.mS + j) * 3 + c] = L[c] / N / (1 - Math.min(0.97, F[c] / N));
    }
  }
  private bil(a: Float32Array, H: number, W: number, y: number, x: number, out: number[]) {
    y = Math.max(0, Math.min(H - 1.001, y)); x = Math.max(0, Math.min(W - 1.001, x));
    const i = y | 0, j = x | 0, v = y - i, u = x - j, p = (i * W + j) * 3, q = p + W * 3;
    for (let c = 0; c < 3; c++) out[c] = (a[p + c] * (1 - u) + a[p + 3 + c] * u) * (1 - v) + (a[q + c] * (1 - u) + a[q + 3 + c] * u) * v;
  }
  private T(h: number, mu: number, out: number[]) { this.bil(this.trans, this.tH, this.tM, Math.sqrt(Math.max(0, h) / 100) * (this.tH - 1), muTo(mu) * (this.tM - 1), out); }

  /** Radiance for a unit sun towards elevation angle `el` and azimuth difference `az`. */
  private radiance(el: number, az: number, sunEl: number, out: number[]) {
    const r0 = RG + H_CAM, mu = Math.sin(el), d = exitDist(r0, mu, RT);
    const cosS = Math.cos(el) * Math.cos(sunEl) * Math.cos(az) + mu * Math.sin(sunEl), mus = Math.sin(sunEl);
    const pR = 3 / (16 * Math.PI) * (1 + cosS * cosS);
    const pM = 3 / (8 * Math.PI) * ((1 - G * G) * (1 + cosS * cosS)) / ((2 + G * G) * Math.pow(1 + G * G - 2 * G * cosS, 1.5));
    const T = this.v1, M = this.v2, e = this.v3; let a = 1, b = 1, c = 1;
    out[0] = out[1] = out[2] = 0;
    const n = 26, tr = this.v4; tr[0] = a; tr[1] = b; tr[2] = c;
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n, t = d * u * u, dt = 2 * d * u / n;
      const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * mu * t), h = r - RG, ms = (r0 * mus + t * cosS) / r;
      this.ext(h, e); this.T(h, ms, T);
      this.bil(this.multi, this.mH, this.mS, Math.sqrt(h / 50) * (this.mH - 1), (ms + 0.3) / 1.3 * (this.mS - 1), M);
      const sR = Math.exp(-h / HR), sM = Math.exp(-h / HM) * this.turb * MS;
      for (let q = 0; q < 3; q++) {
        const S = T[q] * (BR[q] * sR * pR + sM * pM) + M[q] * (BR[q] * sR + sM), st = Math.exp(-e[q] * dt);
        out[q] += tr[q] * S * (1 - st) / Math.max(e[q], 1e-9); tr[q] *= st;
      }
    }
  }
  private v1 = [0, 0, 0]; private v2 = [0, 0, 0]; private v3 = [0, 0, 0]; private v4 = [0, 0, 0];

  /** Rebuilds the table for a sun elevation (radians). */
  update(sunEl: number, turbidity: number) { this.start(sunEl, turbidity); this.work(LUT_H); }
  private job = -1; private jobEl = 0; private E: RGB = [0, 0, 0]; private o: number[] = [0, 0, 0]; private nextLut = new Float32Array(LUT_W * LUT_H * 3); private nextData = new Uint16Array(LUT_W * LUT_H * 4);
  get busy() { return this.job >= 0; }
  /** Begins a new table; `work` fills it, the old one stays in use until it is complete. */
  start(sunEl: number, turbidity: number) { if (Math.abs(turbidity - this.turb) > 0.15) this.build(turbidity); this.jobEl = sunEl; this.job = 0; this.E = [0, 0, 0]; }
  /** Computes `rows` rows; true when the new table has been taken over. */
  work(rows: number): boolean {
    if (this.job < 0) return false;
    const o = this.o, E = this.E, sunEl = this.jobEl, lut = this.nextLut, data = this.nextData, tw = 0.85 * THREE.MathUtils.smoothstep(-sunEl, -0.12, 0.06), to = Math.min(LUT_H, this.job + rows);
    for (let j = this.job; j < to; j++) {
      const v = j / (LUT_H - 1), el = Math.max(0.0008, v * v * Math.PI / 2);
      const dEl = Math.PI * v / (LUT_H - 1), w = Math.sin(el) * Math.cos(el) * dEl * 2 * Math.PI / (LUT_W - 1);
      for (let i = 0; i < LUT_W; i++) {
        this.radiance(el, i / (LUT_W - 1) * Math.PI, sunEl, o);
        if (tw > 0) {
          // Few-step integration keeps too much red light after sunset; away from the afterglow the sky is blue.
          const Y = 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2], g = tw * (1 - 0.8 * Math.exp(-el * 5) * Math.max(0, Math.cos(i / (LUT_W - 1) * Math.PI)));
          o[0] += (Y * 0.66 - o[0]) * g; o[1] += (Y * 0.98 - o[1]) * g; o[2] += (Y * 2.05 - o[2]) * g;
        }
        const p = (j * LUT_W + i) * 3, q = (j * LUT_W + i) * 4, ww = i === 0 || i === LUT_W - 1 ? w / 2 : w;
        for (let c = 0; c < 3; c++) { lut[p + c] = o[c]; data[q + c] = THREE.DataUtils.toHalfFloat(Math.min(6e4, o[c] * 256)); E[c] += o[c] * ww; }
        data[q + 3] = 15360;
      }
    }
    this.job = to; if (to < LUT_H) return false; this.job = -1; this.lut.set(lut); this.data.set(data);
    this.texture.needsUpdate = true;
    this.skyE = E;
    this.T(H_CAM, Math.sin(sunEl), o); this.sunT = [o[0], o[1], o[2]];
    // Horizon colours: mean of 1 to 6 degrees elevation, towards and away from the sun.
    const mean = (i0: number, i1: number, j0: number, j1: number): RGB => {
      const s: RGB = [0, 0, 0]; let n = 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++, n++) for (let c = 0; c < 3; c++) s[c] += this.lut[(j * LUT_W + i) * 3 + c];
      return [s[0] / n, s[1] / n, s[2] / n];
    };
    this.horizonSun = mean(0, 9, 5, 15); this.horizonAway = mean(16, LUT_W - 1, 5, 15); this.zenith = mean(0, LUT_W - 1, 52, LUT_H - 1); return true;
  }
}
// Denser sampling around the horizon where transmittance changes fastest.
const muFrom = (u: number) => { const s = u * 2 - 1; return Math.sign(s) * s * s; };
const muTo = (mu: number) => (Math.sign(mu) * Math.sqrt(Math.abs(mu)) + 1) / 2;
