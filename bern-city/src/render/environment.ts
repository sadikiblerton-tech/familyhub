// Time of day, weather, sun/moon light, sky, image based lighting, fog, wetness and snow.
// Units: 1 = 5 klx of illuminance. Sun outside the atmosphere = SUN_E. Night levels are compressed (see NIGHT) to stay readable.
import * as THREE from 'three';
import type { GameContext, IEnvironment, Weather } from '../core/types';
import type { EngineQuality } from '../core/quality';
import { Atmosphere } from './atmosphere';
import { bernNow, ephemeris } from './astro';
import { B, VOL, MAX_VOL, installShading, makeNoise } from './shading';
import { CloudMap } from './clouds';
import { Sky } from './sky';
import { SunCached, SunCascades } from './csm';
import { HeightMap, Precipitation } from './precip';

export const SUN_E = 25;
interface W { cover: number; dens: number; base: number; thick: number; sun: number; oc: number; ocL: number; fog: number; fogH: number; rain: number; snowfall: number; wind: number; turb: number }
// fog = extinction per metre near the ground (3.9 / visibility), fogH = scale height in metres.
const WEATHER: Record<Weather, W> = {
  clear: { cover: 0.24, dens: 1, base: 1.7, thick: 1.0, sun: 1, oc: 0, ocL: 1, fog: 8e-5, fogH: 900, rain: 0, snowfall: 0, wind: 2, turb: 1.6 },
  cloudy: { cover: 0.70, dens: 1, base: 1.5, thick: 1.5, sun: 0.28, oc: 0.45, ocL: 1, fog: 1.8e-4, fogH: 900, rain: 0, snowfall: 0, wind: 4, turb: 2 },
  rain: { cover: 0.95, dens: 1, base: 1.0, thick: 1.6, sun: 0, oc: 1, ocL: 0.6, fog: 9e-4, fogH: 500, rain: 0.6, snowfall: 0, wind: 4, turb: 2 },
  storm: { cover: 1, dens: 1, base: 0.8, thick: 2, sun: 0, oc: 1, ocL: 0.3, fog: 1.9e-3, fogH: 500, rain: 1, snowfall: 0, wind: 9, turb: 2 },
  fog: { cover: 0.9, dens: 1, base: 0.8, thick: 1, sun: 0, oc: 1, ocL: 0.72, fog: 0.022, fogH: 90, rain: 0, snowfall: 0, wind: 0.6, turb: 2 },
  snow: { cover: 0.95, dens: 1, base: 0.9, thick: 1.4, sun: 0, oc: 1, ocL: 0.8, fog: 4e-3, fogH: 300, rain: 0, snowfall: 0.8, wind: 1.6, turb: 2 },
};
/** Moonless residual light: airglow plus the glow of the city. */
const NIGHT = { zenith: [0.0022, 0.0030, 0.0050], horizon: [0.0078, 0.0079, 0.0088], moon: 0.036 };

export interface IndoorVolume { center: [number, number, number]; half: [number, number, number]; heading?: number; /** Remaining share of sky light. */ sky: number; /** Irradiance added inside (linear RGB). */ ambient: [number, number, number] }

const byDist = (a: { d?: number }, b: { d?: number }) => a.d! - b.d!;

export class Environment implements IEnvironment {
  date = new Date(2026, 5, 18); hour = 10.5; timeScale = 12; weather: Weather = 'clear';
  wetness = 0; snow = 0; night = 0; interior = 0;
  sunDir = new THREE.Vector3(0.4, 0.7, 0.3); moonDir = new THREE.Vector3(); moonPhase = 0;
  /** Current light levels for other systems and the exposure control. */
  readonly light = { sun: new THREE.Color(), sky: new THREE.Color(), ground: 0, sunE: 0, skyE: 0, isMoon: false };
  /** Wind vector in m/s (x east, y = world z). */
  readonly wind = new THREE.Vector2(2, 0.6);
  rain = 0; snowfall = 0; visibility = 30000;
  readonly atmo = new Atmosphere(); sky!: Sky; clouds!: CloudMap; csm!: SunCascades | SunCached; height!: HeightMap; precip!: Precipitation;
  private p: W = { ...WEATHER.clear }; private ctx!: GameContext; private t = 0; private atmoSun = 9; private atmoTurb = 0;
  private pmrem!: THREE.PMREMGenerator; private envRt: THREE.WebGLRenderTarget | null = null; private envSize = 256; private lite = false; private cloudN = 0; private cloudDt = 0; private atmoNext = [0, 0]; private iblAge = 0; private iblKey = [9, 9, 9, 9, 9];
  private lastSun = new THREE.Vector3(); private flash = 0; private nextFlash = 6; private volumes = new Map<number, IndoorVolume & { d?: number }>(); private volId = 1; private noise!: THREE.DataTexture;
  private lightDir = new THREE.Vector3(0, 1, 0); private sunBreak = 1;
  /** 0 in rooms without any opening to the sky (closed garage, lift): nothing there is lit by the sun. Written by src/core/zones.ts. */ sunGain = 1;
  onThunder?: (distance: number) => void;

  async init(ctx: GameContext, q: EngineQuality, cloudNoise: ArrayBuffer) {
    this.ctx = ctx;
    this.noise = makeNoise();
    this.height = new HeightMap(ctx.renderer, q.mobile ? 384 : 512);
    // The sky samples its own copy because the shared one is hidden from uniform cloning.
    const skyNoise = this.noise.clone();
    installShading(this.noise, this.height.rt.texture, q.lite);
    this.clouds = new CloudMap(ctx.renderer, q.cloudRes, q.cloudSteps, cloudNoise);
    this.sky = new Sky(this.atmo.texture, this.clouds.uniforms, skyNoise);
    this.csm = q.lite ? new SunCached(ctx.scene, q) : new SunCascades(ctx.scene, q);
    this.precip = new Precipitation(q.precip, this.height.rt.texture);
    this.pmrem = new THREE.PMREMGenerator(ctx.renderer); this.envSize = q.envSize; this.lite = q.lite;
    // The same target is filled again each time: no allocation and no new texture for every material.
    const G = this.pmrem as unknown as { _allocateTarget(): THREE.WebGLRenderTarget }, make = G._allocateTarget.bind(G); G._allocateTarget = () => this.envRt ?? make();
    ctx.scene.add(this.sky.mesh, this.sky.stars, this.precip.group);
    ctx.scene.fog = new THREE.FogExp2(0xffffff, 1e-4); // Only switches USE_FOG on, see shading.ts.
    this.settle();
  }

  syncRealTime() { const n = bernNow(); this.date = n.date; this.hour = n.hour; this.timeScale = 1; }
  setWeather(w: Weather, instant = false) {
    this.weather = w;
    if (!instant) return;
    this.p = { ...WEATHER[w] };
    this.wetness = w === 'rain' ? 0.85 : w === 'storm' ? 1 : w === 'fog' ? 0.15 : 0; this.snow = w === 'snow' ? 0.85 : 0;
    this.settle();
  }
  registerWet(m: THREE.MeshStandardMaterial, opts: { puddles?: boolean } = {}) {
    if (!m?.isMeshStandardMaterial) return;
    m.defines = { ...(m.defines ?? { STANDARD: '' }), BERN_WET: 1, ...(opts.puddles ? { BERN_PUDDLES: 1 } : {}) };
    m.needsUpdate = true;
  }
  addIndoorVolume(v: IndoorVolume): number { this.volumes.set(this.volId, v); return this.volId++; }
  updateIndoorVolume(id: number, v: Partial<IndoorVolume>) { const o = this.volumes.get(id); if (o) Object.assign(o, v); }
  removeIndoorVolume(id: number) { this.volumes.delete(id); }
  /** Larger of the value set by game code and the share of indoor volumes at the camera. */
  get indoor() { return Math.max(this.interior, this.camIndoor); }
  private camIndoor = 0;

  /** Recomputes sky, clouds and image based lighting immediately (start, loading, tests, jumps in time). */
  settle() {
    if (!this.sky) return;
    this.compute(true); this.clouds.params = this.cloudParams(); this.clouds.refresh(this.sunDir); this.updateIbl(); this.csm.invalidate(); this.height.invalidate();
  }
  /** After WebGL context loss. */
  restore() { this.envRt = null; this.clouds.reset(); if (this.csm instanceof SunCached) this.csm.reset(); this.settle(); }

  private cloudParams() { return { coverage: this.p.cover, density: this.p.dens, height: this.p.base, thickness: this.p.thick, seed: (this.date.getDate() * 0.137) % 1 }; }

  private compute(force = false) {
    const e = ephemeris(this.date, this.hour, this.sunDir, this.moonDir);
    this.moonPhase = e.phase; this.sky.setSidereal(e.lst);
    const p = this.p, el = Math.asin(this.sunDir.y);
    if (force || Math.abs(el - this.atmoSun) > (Math.abs(el) < 0.2 ? 0.0025 : 0.008) || Math.abs(p.turb - this.atmoTurb) > 0.15) {
      // The table takes 13 ms on a desktop processor: while playing on a phone it is filled two rows per picture.
      if (this.lite && !force && Math.abs(el - this.atmoSun) < 0.05) { if (!this.atmo.busy) { this.atmo.start(el, p.turb); this.atmoNext[0] = el; this.atmoNext[1] = p.turb; } } else { this.atmo.update(el, p.turb); this.atmoSun = el; this.atmoTurb = p.turb; }
    }
    if (this.atmo.busy && this.atmo.work(2)) { this.atmoSun = this.atmoNext[0]; this.atmoTurb = this.atmoNext[1]; }
    // The disc sinks gradually and forward scattered light joins the beam, which softens the extreme red of a point source.
    const red = (k: number) => { const Y = 0.2126 * this.atmo.sunT[0] + 0.7152 * this.atmo.sunT[1] + 0.0722 * this.atmo.sunT[2], m = k * (1 - THREE.MathUtils.smoothstep(el, 0.02, 0.35)); return this.atmo.sunT.map((v) => v + (Y - v) * m); };
    const beam = red(0.38), high = red(0.62);
    this.night = THREE.MathUtils.smoothstep(-el, 0.03, 0.17);
    const A = this.atmo, L = this.light, up = Math.max(0, this.sunDir.y);
    const moonUp = THREE.MathUtils.smoothstep(this.moonDir.y, 0.02, 0.2) * this.moonPhase;
    // Direct light: sun until it has set, then the moon.
    L.isMoon = el < -0.03;
    const ocCut = (1 - p.oc) ** 1.5;
    if (!L.isMoon) { const s = SUN_E * p.sun * this.sunBreak; L.sun.setRGB(beam[0] * s, beam[1] * s, beam[2] * s); this.lightDir.copy(this.sunDir); if (this.lightDir.y < 0.03) this.lightDir.setY(0.03).normalize(); }
    else { const m = NIGHT.moon * moonUp * p.sun * THREE.MathUtils.smoothstep(-el, 0.05, 0.12); L.sun.setRGB(m * 0.9, m * 0.96, m); this.lightDir.copy(this.moonDir); if (this.lightDir.y < 0.1) this.lightDir.setY(0.1).normalize(); }
    const lum = (c: THREE.Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
    L.sunE = lum(L.sun);
    const clearE = A.skyE.map((v, i) => v * SUN_E + A.sunT[i] * SUN_E * up);
    const clearL = 0.2126 * clearE[0] + 0.7152 * clearE[1] + 0.0722 * clearE[2];
    // Overcast transmits roughly a third of the global illuminance, close to neutral with a slight blue cast.
    const nz = NIGHT.zenith, nh = NIGHT.horizon, glow = 1 + 1.4 * p.oc;
    const ocE = clearL * 0.33 * p.ocL, ocZ = ocE / Math.PI * 9 / 7;
    const U = this.sky.uniforms, col = (k: string, r: number, g: number, b: number) => (U[k].value as THREE.Color).setRGB(r, g, b);
    col('uOcZenith', ocZ * 0.97, ocZ, ocZ * 1.05);
    const skyE = A.skyE.map((v, i) => (v * SUN_E) * (1 - p.oc) + ocE * [0.97, 1, 1.05][i] * p.oc + Math.PI * (nz[i] * 0.5 + nh[i] * 0.5) * glow);
    L.sky.setRGB(skyE[0], skyE[1], skyE[2]); L.skyE = lum(L.sky);
    L.ground = L.sunE * Math.max(0, this.lightDir.y) + L.skyE;
    (U.uSun.value as THREE.Vector3).copy(this.sunDir); (U.uMoon.value as THREE.Vector3).copy(this.moonDir);
    col('uSunE', SUN_E, SUN_E, SUN_E); U.uDisc.value = 90; U.uPhase.value = this.moonPhase; U.uOvercast.value = p.oc; U.uFlash.value = this.flash;
    col('uNightZ', nz[0] * glow, nz[1] * glow, nz[2] * glow); col('uNightH', nh[0] * glow, nh[1] * glow, nh[2] * glow);
    // Clouds stand higher than the observer and keep the last sun a little longer.
    col('uCloudSun', high[0] * SUN_E + L.sun.r * 0.35 * +L.isMoon, high[1] * SUN_E + L.sun.g * 0.35 * +L.isMoon, high[2] * SUN_E + L.sun.b * 0.35 * +L.isMoon);
    const amb = clearE.map((v, i) => (A.skyE[i] * SUN_E * 0.95 + v * 0.10) / Math.PI + (nz[i] + nh[i] * 1.1) * 0.42);
    col('uCloudAmb', amb[0], amb[1], amb[2]);
    const md = 0.55 * (1 - Math.min(1, clearL * 0.5) * 0.45); col('uMoonCol', md, md * 0.97, md * 0.9);
    U.uStarFade.value = this.night * 0.5 * ocCut;
    const g = (i: number) => (L.sun.getHex(), [L.sun.r, L.sun.g, L.sun.b][i] * Math.max(0, this.lightDir.y) * 0.7 + skyE[i]) * [0.17, 0.165, 0.15][i] / Math.PI;
    col('uGround', g(0), g(1), g(2));
    // Fog takes the colour of the horizon; thick fog is lit from all sides and turns neutral.
    const thick = THREE.MathUtils.smoothstep(p.fog, 5e-4, 4e-3), ocH = ocZ * 0.62;
    const fogC = (h: number[], i: number) => THREE.MathUtils.lerp(THREE.MathUtils.lerp(h[i] * SUN_E, ocH * [0.98, 1, 1.03][i], p.oc), skyE[i] / Math.PI * 0.92, thick) + nh[i] * glow * 0.8;
    const fa = [0, 1, 2].map((i) => fogC(A.horizonAway, i)), fs = [0, 1, 2].map((i) => fogC(A.horizonSun, i));
    // Autumn and winter mornings start with shallow mist over the grass.
    const month = this.date.getMonth(), mist = (month >= 8 || month <= 2 ? 1 : 0.3) * THREE.MathUtils.smoothstep(el, -0.15, 0.02) * (1 - THREE.MathUtils.smoothstep(el, 0.1, 0.3)) * (this.hour < 12 ? 1 : 0) * (1 - p.oc);
    const fog = (p.fog + mist * 7e-4) * (1 - 0.85 * this.indoor), fh = THREE.MathUtils.lerp(p.fogH, 120, mist);
    this.visibility = 3.9 / fog;
    B[0] = fog; B[1] = 1 / fh; B[2] = 0; B[3] = this.snowfall;
    B.set(fa, 4); B.set(fs, 8); this.sunDir.toArray(B, 12);
    B[16] = this.wetness; B[17] = this.snow; B[18] = this.rain; B[19] = this.t % 1000;
    B[22] = 0.9;
    col('uFogA', fa[0], fa[1], fa[2]); col('uFogB', fs[0], fs[1], fs[2]);
    const cy = this.ctx.camera.position.y;
    // Optical depth of a ray to infinity is density * H / sin(elevation). Clear air is already part of the sky table.
    (U.uFog.value as THREE.Vector2).set(Math.max(0, fog - 7e-5) * fh * Math.exp(-Math.max(-50, cy) / fh), 1);
    this.fogColor.setRGB(fa[0], fa[1], fa[2]);
    this.csm.setColor(L.sun, 1);
  }
  /** Direction of the light that casts shadows. */ get shadowDir() { return this.lightDir; }
  private fogColor = new THREE.Color();

  private updateIbl() {
    const gl = this.ctx.renderer;
    this.envRt = this.pmrem.fromScene(this.sky.iblScene, 0, 0.1, 100, { size: this.envSize });
    this.ctx.scene.environment = this.envRt.texture;
    gl.setRenderTarget(null);
    this.iblAge = 0; this.iblKey = this.key();
  }
  private key() { const L = this.light; return [Math.log2(L.skyE + 0.01), Math.log2(L.sunE + 0.01) * 0.5, this.p.oc * 4, this.p.cover * 4, this.sunDir.y * 6 + this.sunDir.x * 3]; }

  /** Per frame, before rendering. */
  update(dt: number) {
    this.t += dt;
    this.hour += dt * this.timeScale / 3600;
    while (this.hour >= 24) { this.hour -= 24; this.date = new Date(this.date.getFullYear(), this.date.getMonth(), this.date.getDate() + 1); }
    while (this.hour < 0) { this.hour += 24; this.date = new Date(this.date.getFullYear(), this.date.getMonth(), this.date.getDate() - 1); }
    // Weather fronts need about half a minute.
    const T = WEATHER[this.weather], k = 1 - Math.exp(-dt / 11), q = this.p as unknown as Record<string, number>;
    for (const n of Object.keys(T)) q[n] += ((T as unknown as Record<string, number>)[n] - q[n]) * k;
    this.rain = this.p.rain < 0.02 ? 0 : this.p.rain; this.snowfall = this.p.snowfall < 0.02 ? 0 : this.p.snowfall;
    const dry = (0.25 + Math.min(1, this.light.sunE / 15)) / 260;
    this.wetness = THREE.MathUtils.clamp(this.wetness + dt * (this.rain ? this.rain / 16 : this.weather === 'fog' ? (this.wetness < 0.15 ? 0.002 : 0) : -dry), 0, 1);
    this.snow = THREE.MathUtils.clamp(this.snow + dt * (this.snowfall ? this.snowfall / 35 : this.rain ? -1 / 90 : -dry * 0.4), 0, 1);
    const gust = 0.75 + 0.25 * Math.sin(this.t * 0.31) + 0.15 * Math.sin(this.t * 1.7 + 2);
    this.wind.set(0.94, 0.34).multiplyScalar(this.p.wind * gust);
    // Passing clouds cover the sun for a while in changeable weather.
    const br = this.weather === 'clear' ? 1 : THREE.MathUtils.smoothstep(Math.sin(this.t * 0.021) + Math.sin(this.t * 0.0137 + 1), -0.9, 0.4) * 1.25 + 0.1;
    this.sunBreak += (br - this.sunBreak) * (1 - Math.exp(-dt / 2.5));
    this.flash *= Math.exp(-dt * 9);
    if (this.weather === 'storm' && this.p.oc > 0.9) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) { this.nextFlash = 5 + Math.random() * 16; const s = this.light.skyE / Math.PI; this.flash = 0.5 + 1.2 * s; this.onThunder?.(300 + Math.random() * 3000); }
      else if (this.flash > 0.05 && Math.random() < dt * 8) this.flash *= 1.8;
    }
    const jump = this.lastSun.dot(this.sunDir);
    this.compute();
    if (this.lastSun.lengthSq() && Math.min(jump, this.lastSun.dot(this.sunDir)) < 0.9975) { this.lastSun.copy(this.sunDir); this.settle(); return; }
    this.lastSun.copy(this.sunDir);
    this.clouds.params = this.cloudParams();
    // Phones draw a part of the cloud map in every third picture only.
    if (this.lite) { this.cloudDt += dt; if (++this.cloudN % 3 === 0) { this.clouds.update(this.cloudDt, this.wind, this.light.isMoon ? this.moonDir : this.sunDir); this.cloudDt = 0; } } else this.clouds.update(dt, this.wind, this.light.isMoon ? this.moonDir : this.sunDir);
    this.iblAge += dt;
    if (this.iblAge > 1.5) { const a = this.key(); if (a.some((v, i) => Math.abs(v - this.iblKey[i]) > 0.09)) this.updateIbl(); }
    this.ctx.scene.environmentIntensity = 1 + this.flash * 0.8 / Math.max(0.05, this.light.skyE / Math.PI);
  }
  /** After the camera has its final pose. */
  preRender(dt: number, cam: THREE.PerspectiveCamera) {
    cam.position.toArray(B, 24);
    this.writeVolumes(cam.position);
    if (this.wetness > 0.002 || this.snow > 0.002 || this.rain > 0 || this.snowfall > 0) this.height.update(this.ctx.scene, cam.position, dt);
    // Closed rooms under ground hide the buildings above them, and with those the shadow that keeps the sun out.
    const shut = this.sunGain === 0;
    if (shut !== this.shut) { this.shut = shut; for (const l of this.csm.lights) l.intensity = shut ? 0 : 1; if (!shut) this.csm.invalidate(); }
    if (shut) for (const l of this.csm.lights) l.intensity = 0;
    this.csm.update(cam, this.lightDir, shut ? 0 : this.light.sunE);
    const c = this.tmp.copy(this.fogColor).lerp(this.light.sky, 0.0).multiplyScalar(1.15);
    this.precip.update(dt, cam.position, this.rain, this.snowfall, this.wind, c);
  }
  private tmp = new THREE.Color(); private pick: (IndoorVolume & { d?: number })[] = [];

  private shut = false;
  private writeVolumes(p: THREE.Vector3) {
    // The nearest volumes win when more exist than the shader supports.
    const d = (v: IndoorVolume) => Math.hypot(Math.max(0, Math.abs(p.x - v.center[0]) - v.half[0]), Math.max(0, Math.abs(p.y - v.center[1]) - v.half[1]), Math.max(0, Math.abs(p.z - v.center[2]) - v.half[2]));
    const pick = this.pick; pick.length = 0; for (const v of this.volumes.values()) { v.d = d(v); if (this.volumes.size <= MAX_VOL || v.d < 120) pick.push(v); }
    if (pick.length > MAX_VOL) { pick.sort(byDist); pick.length = MAX_VOL; }
    let inside = 0;
    pick.forEach((v, i) => {
      const h = v.heading ?? 0, c = Math.cos(h), s = Math.sin(h), o = i * 12;
      VOL.set(v.center, o); VOL[o + 3] = c; VOL.set(v.half, o + 4); VOL[o + 7] = s; VOL.set(v.ambient, o + 8); VOL[o + 11] = v.sky;
      const dx = p.x - v.center[0], dy = p.y - v.center[1], dz = p.z - v.center[2];
      const m = Math.min(v.half[0] - Math.abs(dx * c - dz * s), v.half[1] - Math.abs(dy), v.half[2] - Math.abs(dx * s + dz * c));
      inside = Math.max(inside, THREE.MathUtils.smoothstep(m, -0.3, 0.9) * (1 - v.sky));
    });
    B[20] = pick.length; this.camIndoor = inside;
  }
}
