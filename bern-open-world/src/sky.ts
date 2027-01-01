// Day/night cycle, seasons, weather, sky, precipitation and night lighting.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { City } from './city';
import { ENV } from './shaders';
import { TexLib } from './textures';
import { clamp, lerp } from './data';

export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'fog' | 'snow';
export const WEATHER_LABEL: Record<WeatherType, string> = { clear: 'Sonnig', cloudy: 'Bewölkt', rain: 'Regen', fog: 'Nebel', snow: 'Schnee' };
export const SEASONS = ['Frühling', 'Sommer', 'Herbst', 'Winter'];
const WPARAM: Record<WeatherType, { cloud: number; rain: number; snow: number; fog: number; wind: number }> = {
  clear: { cloud: 0.12, rain: 0, snow: 0, fog: 0, wind: 0.15 },
  cloudy: { cloud: 0.8, rain: 0, snow: 0, fog: 0.05, wind: 0.3 },
  rain: { cloud: 1, rain: 0.9, snow: 0, fog: 0.2, wind: 0.6 },
  fog: { cloud: 0.7, rain: 0, snow: 0, fog: 1, wind: 0.05 },
  snow: { cloud: 0.95, rain: 0, snow: 0.9, fog: 0.25, wind: 0.3 },
};
const DECL = [0, 23.4, 0, -23.4], TEMP = [11, 23, 10, -1];
const FOLIAGE = [0x6a9a3c, 0x4c7633, 0xa8752a, 0x5d5346];

export class Environment {
  time = 9.5;            // hours
  day = 1;               // day counter, weekday = day % 7
  season = 1;
  timeScale = 60;        // game seconds per real second
  weather: WeatherType = 'clear';
  autoWeather = true;
  cur = { ...WPARAM.clear };
  wet = 0; snowCover = 0; night = 0; sunElev = 0;
  sunDir = new THREE.Vector3(0, 1, 0);
  sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight;
  private sky: Sky; private envSky: Sky; private envScene = new THREE.Scene(); private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null; private envTimer = 0; private envKey = '';
  private stars: THREE.Points; private clouds: THREE.Mesh; private rain: THREE.LineSegments; private snow: THREE.Points;
  private lampLights: THREE.PointLight[] = []; private lampTimer = 0; private nextWeather = 3;
  private fogCol = new THREE.Color();
  shadowRange = 110;

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer, private city: City, lib: TexLib, private q: { particles: number; lampLights: number; shadowMap: number }) {
    this.sky = new Sky(); this.sky.scale.setScalar(20000); this.sky.material.fog = false; scene.add(this.sky);
    this.envSky = new Sky(); this.envSky.scale.setScalar(1000); this.envSky.material = this.sky.material; this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = q.shadowMap > 0;
    if (q.shadowMap > 0) {
      this.sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
      const c = this.sun.shadow.camera; c.near = 10; c.far = 900; c.left = c.bottom = -this.shadowRange; c.right = c.top = this.shadowRange;
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.35;
    }
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd3ff, 0x6b6558, 0.8); scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xc8d4e4, 0.0004);
    // stars
    const sp: number[] = [];
    for (let i = 0; i < 1800; i++) { const a = Math.random() * 6.283, e = Math.acos(Math.random()); sp.push(Math.sin(e) * Math.cos(a) * 9000, Math.cos(e) * 9000 + 50, Math.sin(e) * Math.sin(a) * 9000); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false; scene.add(this.stars);
    // cloud layer
    const ct = lib.cloud; ct.repeat.set(3, 3);
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), new THREE.MeshBasicMaterial({ map: ct, transparent: true, opacity: 0.5, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    this.clouds.rotation.x = -Math.PI / 2; this.clouds.position.y = 900; this.clouds.renderOrder = -1; scene.add(this.clouds);
    // rain
    const n = q.particles, rp = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 50, y = Math.random() * 30, z = (Math.random() - 0.5) * 50; rp.set([x, y, z, x, y - 0.9, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xb8c6d6, transparent: true, opacity: 0, depthWrite: false }));
    this.rain.frustumCulled = false; this.rain.visible = false; scene.add(this.rain);
    const sn = new Float32Array(n * 3); for (let i = 0; i < n; i++) sn.set([(Math.random() - 0.5) * 50, Math.random() * 30, (Math.random() - 0.5) * 50], i * 3);
    const sng = new THREE.BufferGeometry(); sng.setAttribute('position', new THREE.BufferAttribute(sn, 3));
    this.snow = new THREE.Points(sng, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0, depthWrite: false }));
    this.snow.frustumCulled = false; this.snow.visible = false; scene.add(this.snow);
    for (let i = 0; i < q.lampLights; i++) { const l = new THREE.PointLight(0xffc98a, 0, 26, 1.6); scene.add(l); this.lampLights.push(l); }
  }

  get hour() { return Math.floor(this.time); }
  get minute() { return Math.floor((this.time % 1) * 60); }
  get weekday() { return ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][this.day % 7]; }
  get temperature() { return Math.round(TEMP[this.season] + Math.sin((this.time - 9) / 24 * Math.PI * 2) * 5 - this.cur.cloud * 2 - this.cur.rain * 2); }
  clockText() { return `${String(this.hour).padStart(2, '0')}:${String(this.minute).padStart(2, '0')}`; }

  setWeather(w: WeatherType, instant = false) {
    if (w === 'snow' && this.season !== 3) w = 'rain';
    this.weather = w;
    if (instant) { this.cur = { ...WPARAM[w] }; this.wet = w === 'rain' ? 1 : 0; this.snowCover = w === 'snow' ? 0.8 : 0; }
  }
  setSeason(s: number) { this.season = s; this.city.foliage.color.setHex(FOLIAGE[s]); if (s !== 3 && this.weather === 'snow') this.setWeather('rain'); }

  update(dt: number, camera: THREE.Camera, focus: THREE.Vector3) {
    this.time += dt * this.timeScale / 3600;
    if (this.time >= 24) { this.time -= 24; this.day++; }
    // weather automation
    if (this.autoWeather) {
      this.nextWeather -= dt * this.timeScale / 3600;
      if (this.nextWeather <= 0) {
        this.nextWeather = 2.5 + Math.random() * 5;
        const r = Math.random(), s = this.season;
        const w: WeatherType = s === 3 ? (r < 0.3 ? 'clear' : r < 0.55 ? 'cloudy' : r < 0.8 ? 'snow' : 'fog')
          : s === 1 ? (r < 0.6 ? 'clear' : r < 0.82 ? 'cloudy' : 'rain')
            : (r < 0.38 ? 'clear' : r < 0.65 ? 'cloudy' : r < 0.88 ? 'rain' : 'fog');
        this.setWeather(w);
      }
    }
    const tgt = WPARAM[this.weather], k = Math.min(1, dt / 12);
    for (const key of ['cloud', 'rain', 'snow', 'fog', 'wind'] as const) this.cur[key] = lerp(this.cur[key], tgt[key], k);
    this.wet = clamp(this.wet + (this.cur.rain > 0.15 ? this.cur.rain * dt / 14 : -dt / (this.sunElev > 0.2 ? 70 : 160)), 0, 1);
    this.snowCover = clamp(this.snowCover + (this.cur.snow > 0.15 ? this.cur.snow * dt / 45 : -dt / 150), 0, 1);
    ENV.uWet.value = Math.max(this.wet, this.snowCover * 0.3); ENV.uSnow.value = this.snowCover; ENV.uTime.value += dt;

    // sun
    const lat = 46.95 * Math.PI / 180, dec = DECL[this.season] * Math.PI / 180, H = (this.time - 12.9) * 15 * Math.PI / 180;
    const sinEl = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
    const el = Math.asin(sinEl), az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
    this.sunElev = el;
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const dayF = clamp((el + 0.08) / 0.32, 0, 1);               // 0 night .. 1 day
    this.night = 1 - clamp((el + 0.12) / 0.2, 0, 1);
    const cloud = this.cur.cloud, over = clamp(cloud * 1.1 - 0.15 + this.cur.fog * 0.6, 0, 1);
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir); u.turbidity.value = lerp(2.2, 14, over); u.rayleigh.value = lerp(1.1, 0.25, over) * (1 + (1 - dayF) * 0.8);
    u.mieCoefficient.value = lerp(0.004, 0.02, over); u.mieDirectionalG.value = 0.82;

    const lowSun = clamp(1 - el / 0.45, 0, 1);
    const moon = el < -0.03;
    const ldir = moon ? new THREE.Vector3(-this.sunDir.x * 0.6, 0.75, -this.sunDir.z * 0.6).normalize() : this.sunDir;
    this.sun.color.setRGB(1, lerp(0.96, 0.62, lowSun * lowSun), lerp(0.9, 0.36, lowSun * lowSun));
    if (moon) this.sun.color.setRGB(0.55, 0.65, 1);
    this.sun.intensity = moon ? 0.18 * (1 - over * 0.7) : 2.7 * clamp(el / 0.12, 0, 1) * (1 - over * 0.88);
    // snap shadow focus to reduce shimmering
    const snap = this.shadowRange * 2 / Math.max(1, this.q.shadowMap) * 4;
    const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    this.sun.position.set(fx + ldir.x * 400, focus.y + ldir.y * 400, fz + ldir.z * 400); this.sun.target.position.set(fx, focus.y, fz);
    this.sun.target.updateMatrixWorld();
    const skyI = lerp(0.1, 1.0, dayF) * lerp(1, 0.75, over);
    this.hemi.intensity = skyI * 0.62;
    this.hemi.color.setRGB(lerp(0.25, 0.72, dayF), lerp(0.32, 0.82, dayF), lerp(0.55, 1.0, dayF)).lerp(new THREE.Color(0.8, 0.82, 0.85), over * 0.8);
    this.hemi.groundColor.setRGB(0.42, 0.4, 0.36);
    // fog
    const dayCol = new THREE.Color(0.66, 0.76, 0.9).lerp(new THREE.Color(0.72, 0.74, 0.77), over);
    const duskCol = new THREE.Color(0.85, 0.55, 0.38).lerp(new THREE.Color(0.45, 0.42, 0.42), over);
    this.fogCol.copy(dayCol).lerp(duskCol, lowSun * dayF * (1 - over * 0.5)).multiplyScalar(lerp(0.035, 1, dayF));
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(this.fogCol);
    fog.density = 0.00032 + this.cur.fog * 0.011 + this.cur.rain * 0.0016 + this.cur.snow * 0.003 + cloud * 0.0002;
    this.renderer.toneMappingExposure = lerp(0.9, 0.4, dayF) * lerp(1, 1.12, over);
    this.scene.environmentIntensity = lerp(0.35, 1.0, dayF);

    // sky decorations
    (this.stars.material as THREE.PointsMaterial).opacity = this.night * (1 - over);
    this.stars.position.set(camera.position.x, 0, camera.position.z);
    const cm = this.clouds.material as THREE.MeshBasicMaterial;
    cm.opacity = clamp(0.25 + cloud * 0.75, 0, 0.97);
    const cb = lerp(0.06, 1, dayF) * lerp(1, 0.62, over); cm.color.setRGB(cb, cb * lerp(1, 0.86, lowSun * dayF), cb * lerp(1, 0.75, lowSun * dayF));
    this.clouds.position.set(camera.position.x, 900, camera.position.z);
    cm.map!.offset.x += dt * 0.0012 * (0.3 + this.cur.wind); cm.map!.offset.y += dt * 0.0005;

    // precipitation
    this.updateParticles(this.rain, this.cur.rain, 26, 6, camera, dt, true);
    this.updateParticles(this.snow, this.cur.snow, 1.6, 1.2, camera, dt, false);

    // night lights
    const lit = this.night;
    this.city.lampHeadMat.emissiveIntensity = lit * 3;
    (this.city.lampGlow.material as THREE.PointsMaterial).opacity = lit * 0.9;
    for (const m of this.city.facadeMats) m.emissiveIntensity = lit * 1.15;
    this.lampTimer -= dt;
    if (this.lampTimer <= 0 && this.lampLights.length) {
      this.lampTimer = 0.4;
      const near = this.city.lamps.map(l => ({ l, d: (l.x - focus.x) ** 2 + (l.z - focus.z) ** 2 })).filter(o => o.d < 70 * 70).sort((a, b) => a.d - b.d);
      this.lampLights.forEach((pl, i) => { const o = near[i]; if (o && lit > 0.05) { pl.position.set(o.l.x, o.l.y - 0.3, o.l.z); pl.intensity = lit * 60; } else pl.intensity = 0; });
    }
    const wm = this.city.water.material as THREE.MeshStandardMaterial;
    wm.normalMap!.offset.x += dt * 0.03; wm.normalMap!.offset.y += dt * 0.055;
    wm.color.setHex(0x2f8a80).lerp(new THREE.Color(0x56706c), over * 0.6);
    this.city.updateClock(this.hour, this.minute);

    // environment map refresh
    this.envTimer -= dt;
    const key = `${Math.round(el * 40)}_${Math.round(az * 12)}_${Math.round(over * 12)}`;
    if (this.envTimer <= 0 && key !== this.envKey) {
      this.envKey = key; this.envTimer = 2.5;
      const rt = this.pmrem.fromScene(this.envScene, 0, 1, 2000);
      if (this.envRT) this.envRT.dispose();
      this.envRT = rt; this.scene.environment = rt.texture;
    }
  }

  private updateParticles(obj: THREE.LineSegments | THREE.Points, amount: number, speed: number, drift: number, camera: THREE.Camera, dt: number, lines: boolean) {
    const mat = obj.material as THREE.Material & { opacity: number };
    obj.visible = amount > 0.03; if (!obj.visible) return;
    mat.opacity = lines ? amount * 0.42 : amount * 0.9;
    const a = obj.geometry.getAttribute('position') as THREE.BufferAttribute, arr = a.array as Float32Array, stride = lines ? 6 : 3;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z, wx = this.cur.wind * drift, t = ENV.uTime.value;
    const count = Math.floor(arr.length / stride * clamp(amount * 1.2, 0.1, 1));
    obj.geometry.setDrawRange(0, count * (lines ? 2 : 1));
    for (let i = 0; i < count; i++) {
      const o = i * stride;
      let x = arr[o] + wx * dt + (lines ? 0 : Math.sin(t * 1.3 + i) * dt * 0.5), y = arr[o + 1] - speed * dt, z = arr[o + 2];
      if (y < cy - 6) { y = cy + 14 + Math.random() * 10; x = cx + (Math.random() - 0.5) * 50; z = cz + (Math.random() - 0.5) * 50; }
      if (x - cx > 25) x -= 50; else if (x - cx < -25) x += 50;
      if (z - cz > 25) z -= 50; else if (z - cz < -25) z += 50;
      if (y > cy + 26) y = cy + 24;
      arr[o] = x; arr[o + 1] = y; arr[o + 2] = z;
      if (lines) { arr[o + 3] = x + wx * 0.03; arr[o + 4] = y - 0.85; arr[o + 5] = z; }
    }
    a.needsUpdate = true;
  }
}
