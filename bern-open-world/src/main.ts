// BERN – OPEN WORLD · application entry: boots all systems and runs the game loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Geo, GNode, clamp } from './data';
import { buildTextures } from './textures';
import { City } from './city';
import { Environment, WEATHER_LABEL, SEASONS, WeatherType } from './sky';
import { Player, Input } from './player';
import { Traffic, Vehicle, Obstacle, signalState } from './vehicle';
import { Crowd } from './peds';
import { GameAudio } from './audio';
import { Hud } from './hud';
import { Game, Ctx } from './game';
import { TouchControls, isTouchDevice } from './touch';
import { GoogleBern, getGoogleKey, setGoogleKey } from './gtiles';
import { Rig } from './rig';
import { blobMat } from './vehicle';

type Q = { name: string; terrainStep: number; shadowMap: number; peds: number; cars: number; particles: number; lampLights: number; pixelRatio: number; post: boolean; trams: number; tileError: number; cacheMB: number };
// Four presets. "pixelRatio" is the upper limit; dynamic resolution lowers it when the frame rate drops.
const QUALITY: Record<string, Q> = {
  performance: { name: 'Performance', terrainStep: 2, shadowMap: 0, peds: 14, cars: 8, particles: 1200, lampLights: 0, pixelRatio: 1, post: false, trams: 2, tileError: 28, cacheMB: 180 },
  balanced: { name: 'Balanced', terrainStep: 2, shadowMap: 1024, peds: 24, cars: 12, particles: 2500, lampLights: 2, pixelRatio: 1.5, post: false, trams: 3, tileError: 18, cacheMB: 260 },
  high: { name: 'High', terrainStep: 1, shadowMap: 2048, peds: 38, cars: 16, particles: 4000, lampLights: 4, pixelRatio: 2, post: true, trams: 4, tileError: 12, cacheMB: 380 },
  ultra: { name: 'Ultra', terrainStep: 1, shadowMap: 4096, peds: 56, cars: 24, particles: 7000, lampLights: 6, pixelRatio: 3, post: true, trams: 5, tileError: 8, cacheMB: 520 },
};
const Q_ALIAS: Record<string, string> = { low: 'performance', medium: 'balanced' };
/** Picks a preset from what the device reports (memory, cores, touch). The player can override it in the menu. */
function autoQuality(touch: boolean): string {
  const mem = (navigator as any).deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
  if (!touch) return cores >= 8 ? 'high' : 'balanced';
  if (mem <= 3 || cores <= 4) return 'performance';
  return cores >= 6 && mem >= 6 ? 'high' : 'balanced';
}

class App implements Ctx {
  geo = new Geo(); city!: City; env!: Environment; player!: Player; traffic!: Traffic; crowd!: Crowd; hud!: Hud; game!: Game;
  audio = new GameAudio(); scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(60, 1, 0.25, 14000);
  renderer!: THREE.WebGLRenderer; composer: EffectComposer | null = null; q!: Q; qKey = 'high';
  keys = new Set<string>(); private once = new Set<string>(); mdx = 0; mdy = 0; locked = false;
  paused = true; started = false; frames = 0; fps = 60; private last = 0; private route: GNode[] | null = null; private waypoint: { x: number; z: number } | null = null;
  private routeT = 0; private lastHour = -1; private lastQuarter = -1; private sigT = 0; private hudT = 0; private smoke: THREE.Points | null = null; private userWay: { x: number; z: number } | null = null;
  touch: TouchControls | null = null; google: GoogleBern | null = null; private prBase = 1; private prScale = 1; private slowT = 0; private fastT = 0; private dynRes = true;
  private input: Input = { keys: this.keys, mdx: 0, mdy: 0, wheel: 0, ax: 0, ay: 0, steer: 0, pressed: (c: string) => { if (this.once.has(c)) { this.once.delete(c); return true; } return false; } };

  async boot() {
    const qs = new URLSearchParams(location.search);
    const isTouch = isTouchDevice();
    this.qKey = qs.get('q') || (() => { try { return localStorage.getItem('bern-ow-quality'); } catch { return null; } })() || autoQuality(isTouch);
    this.qKey = Q_ALIAS[this.qKey] || this.qKey; if (!QUALITY[this.qKey]) this.qKey = autoQuality(isTouch);
    const gKey = getGoogleKey(), tilesUrl = qs.get('tiles') || '', gmode = !!(gKey || tilesUrl);
    this.dynRes = qs.get('dr') !== '0';
    this.q = { ...QUALITY[this.qKey] };
    if (gmode) { this.q.post = false; this.q.shadowMap = 0; Vehicle.blob = true; Rig.blob = true; Rig.blobMaterial = blobMat(); }
    const load = document.createElement('div'); load.id = 'load'; load.innerHTML = '<div class="logo">BERN<b>.</b></div><div class="msg">Lade …</div>'; document.body.appendChild(load);
    const msg = async (t: string) => { load.querySelector('.msg')!.textContent = t; await new Promise(r => setTimeout(r, 30)); };
    const canvas = document.getElementById('game') as HTMLCanvasElement;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.q.post, powerPreference: 'high-performance' });
    this.prBase = Math.min(devicePixelRatio, this.q.pixelRatio); r.setPixelRatio(this.prBase); r.setSize(innerWidth, innerHeight);
    r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = this.q.shadowMap > 0; r.shadowMap.type = THREE.PCFSoftShadowMap;
    await msg('Lade Geodaten (OpenStreetMap, swisstopo) …');
    await this.geo.load(() => {});
    await msg('Erzeuge Materialien …');
    const lib = buildTextures();
    await msg(gmode ? 'Bereite Google-3D-Bern vor …' : 'Baue Bern: Gelände, Aare, 2 500 Gebäude …');
    this.city = new City(this.geo, lib, { terrainStep: this.q.terrainStep, shadows: this.q.shadowMap > 0, light: gmode }); this.city.build(); if (!gmode) this.scene.add(this.city.group);
    await msg('Richte Himmel, Wetter und Verkehr ein …');
    this.env = new Environment(this.scene, r, this.city, lib, { particles: this.q.particles, lampLights: this.q.lampLights, shadowMap: this.q.shadowMap });
    this.player = new Player(this.geo, this.q.shadowMap > 0); this.scene.add(this.player.rig.root);
    if (gmode) {
      this.player.far = true; this.player.camDist = 7; this.player.camPitch = 0.42;
      this.google = new GoogleBern(this.scene, this.camera, r, { key: gKey, url: tilesUrl || undefined, errorTarget: this.q.tileError, cacheMB: this.q.cacheMB, originE: 2600600, originN: 1199500, originAlt: 480 });
    }
    this.traffic = new Traffic(this.scene, this.geo, this.env, this.q.shadowMap > 0, this.q.cars);
    this.traffic.spawnTrams(this.q.trams);
    this.crowd = new Crowd(this.scene, this.geo, this.city, this.env, this.q.peds, this.q.shadowMap > 0);
    this.hud = new Hud(this.geo, this.city);
    this.game = new Game(this);
    this.crowd.onHit = () => this.game.onPedHit();
    this.hud.onPromptTap = () => { if (this.touch) { this.once.add('KeyE'); } };
    this.hud.onModal = (open) => { this.paused = open || !this.started; if (open && document.pointerLockElement) document.exitPointerLock(); };
    if (this.q.post) {
      const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { samples: 4, type: THREE.HalfFloatType });
      this.composer = new EffectComposer(r, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.16, 0.7, 0.92));
      this.composer.addPass(new OutputPass());
    }
    this.bindInput(canvas);
    if (isTouch) this.touch = new TouchControls({
      keys: this.keys, press: (c) => { this.once.add(c); this.hotkey(c); this.audio.start(); }, look: (dx, dy) => { this.mdx += dx; this.mdy += dy; },
      inVehicle: () => !!this.player.vehicle, hidden: () => !this.started || this.paused, mapOpen: () => !!this.hud.bigMap,
    });
    addEventListener('resize', () => this.resize()); this.resize();
    // attract view over the old town behind the title screen
    const z = this.game.L('zytglogge');
    this.player.teleport(z.x, z.z, 2.2); this.hud.visible(false);
    this.hud.title((cont) => this.startGame(cont), Game.hasSave(), this.geo.w.meta.attribution, !!this.touch);
    this.googlePanel(gKey, !!tilesUrl);
    load.style.opacity = '0'; setTimeout(() => load.remove(), 700);
    r.setAnimationLoop((t) => this.frame(t));
  }

  startGame(cont: boolean) {
    this.audio.start();
    if (cont && this.game.load()) { const s = this.game.save; this.env.time = s.time; this.env.day = s.day; this.env.setSeason(s.season); }
    else { this.game.reset(); this.env.setSeason(1); this.env.time = 9.4; }
    const s = this.game.save, start = s.pos ? { x: s.pos[0], z: s.pos[1] } : this.game.L('bahnhof', 'bahnhofplatz');
    let px = start.x, pz = start.z;
    if (this.geo.blocked(px, pz)) { const n = this.geo.nearest(this.geo.foot, px, pz, 80); if (n) { px = n.x; pz = n.z; } }
    const zt = this.game.L('zytglogge');
    this.player.teleport(px, pz, Math.atan2(zt.x - px, zt.z - pz));
    if (s.active && s.owned.length) this.game.summonOwned(this.game.L('matte'));
    this.started = true; this.paused = false; this.hud.visible(true); document.body.classList.add('playing');
    if (!this.game.has('heimkehr')) this.game.start((this.game as any).missions[0]);
    else this.hud.toast('Willkommen zurück in Bern.');
    this.lockPointer();
  }

  // ------------------------------------------------------------------ Ctx
  setWaypoint(p: { x: number; z: number } | null) { this.waypoint = p; this.routeT = 0; if (!p) this.route = null; }
  roadSpot(x: number, z: number, onRoad = false) {
    const g = this.geo, n = g.nearest(g.drive, x, z, 120, nn => nn.e.length > 0 && !nn.e[0].way.br);
    if (!n) return { x, z, h: 0 };
    const e = n.e[0], dx = (e.b.x - n.x) / e.len, dz = (e.b.z - n.z) / e.len, h = Math.atan2(dx, dz);
    const t = Math.min(e.len * 0.5, 4);
    for (const off of onRoad ? [0] : [e.way.w / 2 + 1.3, -(e.way.w / 2 + 1.3), e.way.w / 2 - 1.1, 0]) {
      const sx = n.x + dx * t - dz * off, sz = n.z + dz * t + dx * off;
      if (!g.collide(sx, sz, 1.5, g.ground(sx, sz) + 1) && !g.water(sx, sz)) return { x: sx, z: sz, h };
    }
    return { x: n.x, z: n.z, h };
  }
  fadeTo(fn: () => void) { this.hud.fade(true); setTimeout(() => { fn(); this.hud.fade(false); }, 650); }

  // ------------------------------------------------------------------ input
  private lockPointer() { const c = this.renderer.domElement; try { const p: any = c.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* not available */ } }
  private bindInput(canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) { this.once.add(e.code); this.hotkey(e.code); }
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('click', () => { if (this.started && !this.paused) { this.lockPointer(); this.audio.start(); } });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
    let drag = false;
    canvas.addEventListener('mousedown', () => { drag = true; }); addEventListener('mouseup', () => { drag = false; });
    addEventListener('mousemove', (e) => { if (this.locked || drag) { this.mdx += e.movementX; this.mdy += e.movementY; } });
    addEventListener('wheel', (e) => { if (!this.paused) this.player.camDist = clamp(this.player.camDist + Math.sign(e.deltaY) * 0.6, 2.2, 14); }, { passive: true });
  }

  private hotkey(code: string) {
    if (!this.started) return;
    if (code === 'Escape' || code === 'KeyP') { if (this.hud.bigMap) this.hud.hideBigMap(); else if (this.hud.modal) this.hud.closeModal(); else this.pauseMenu(); return; }
    if (code === 'KeyM') { if (this.hud.bigMap) this.hud.hideBigMap(); else if (!this.hud.modal) this.hud.showBigMap(this.player.pos.x, this.player.pos.z, this.game.blips(), this.route, (x, z) => { this.userWay = { x, z }; this.hud.toast('Wegpunkt gesetzt.'); }, () => {}); return; }
    if (code === 'Tab' || code === 'KeyI') { if (this.hud.modal) this.hud.closeModal(); else this.game.inventory(); return; }
  }

  private pauseMenu() {
    const hud = this.hud, env = this.env;
    const render = () => hud.sheet(s => {
      s.innerHTML = `<h1>Pause</h1><p>BERN – MOBILE OPEN WORLD · ${SEASONS[env.season]}, ${env.weekday} ${env.clockText()}</p>`;
      const sec = (t: string) => { s.insertAdjacentHTML('beforeend', `<h2>${t}</h2>`); const r = document.createElement('div'); r.className = 'row'; s.appendChild(r); return r; };
      const opt = (row: HTMLElement, label: string, on: boolean, fn: () => void) => row.appendChild(hud.button(label, () => { fn(); this.audio.ui(); render(); }, on ? 'on' : ''));
      const a = sec('Spiel'); a.appendChild(hud.button('Weiterspielen', () => { hud.closeModal(); this.lockPointer(); }, 'pri'));
      a.appendChild(hud.button('Speichern', () => { this.game.persist(); hud.toast('Spiel gespeichert.', 'good'); hud.closeModal(); }));
      a.appendChild(hud.button('Fahrzeug / Figur zurücksetzen', () => { hud.closeModal(); this.unstuck(); }));
      const g = sec('Grafikqualität (lädt neu)');
      for (const k of Object.keys(QUALITY)) opt(g, QUALITY[k].name, k === this.qKey, () => { this.game.persist(); let ok = false; try { localStorage.setItem('bern-ow-quality', k); ok = true; } catch { /* storage unavailable */ } if (ok && !new URLSearchParams(location.search).get('q')) location.reload(); else location.search = '?q=' + k; });
      const w = sec('Wetter');
      opt(w, 'Automatisch', env.autoWeather, () => { env.autoWeather = true; });
      for (const k of Object.keys(WEATHER_LABEL) as WeatherType[]) opt(w, WEATHER_LABEL[k], !env.autoWeather && env.weather === k, () => { env.autoWeather = false; env.setWeather(k); });
      const se = sec('Jahreszeit'); SEASONS.forEach((n, i) => opt(se, n, env.season === i, () => env.setSeason(i)));
      const t = sec('Tageszeit'); for (const [n, h] of [['Morgen 07:00', 7], ['Mittag 12:30', 12.5], ['Abend 19:30', 19.5], ['Nacht 23:00', 23]] as [string, number][]) opt(t, n, false, () => { env.time = h; });
      const sp = sec('Zeitablauf'); for (const [n, v] of [['Echtzeit', 1], ['Normal', 60], ['Schnell', 240]] as [string, number][]) opt(sp, n, env.timeScale === v, () => { env.timeScale = v; });
      const d = sec('Verkehrs- und Passantendichte'); for (const [n, v] of [['Ruhig', 0.5], ['Normal', 1], ['Dicht', 1.6]] as [string, number][]) opt(d, n, this.traffic.density === v, () => { this.traffic.density = v; this.crowd.density = v; });
      const vo = sec('Lautstärke'); for (const [n, v] of [['Aus', 0], ['Leise', 0.35], ['Normal', 0.8], ['Laut', 1.2]] as [string, number][]) opt(vo, n, this.audio.volume === v, () => this.audio.setVolume(v));
      const tc = this.touch;
      if (tc) {
        const ts = sec('Touch: Kamera-Empfindlichkeit'); for (const [n, v] of [['Niedrig', 0.6], ['Normal', 1], ['Hoch', 1.5]] as [string, number][]) opt(ts, n, tc.prefs.sens === v, () => tc.setPrefs({ sens: v }));
        const tz = sec('Touch: Tastengrösse'); for (const [n, v] of [['Klein', 0.85], ['Normal', 1], ['Gross', 1.2]] as [string, number][]) opt(tz, n, tc.prefs.size === v, () => tc.setPrefs({ size: v }));
        const tw = sec('Touch: Anordnung'); opt(tw, 'Stick links', !tc.prefs.swap, () => tc.setPrefs({ swap: false })); opt(tw, 'Stick rechts', tc.prefs.swap, () => tc.setPrefs({ swap: true }));
      }
      if (!tc) s.insertAdjacentHTML('beforeend', `<h2>Steuerung</h2><div class="grid2">
        <div class="kv"><span>Bewegen / Fahren</span><span>W A S D</span></div><div class="kv"><span>Umsehen</span><span>Maus / Pfeiltasten</span></div>
        <div class="kv"><span>Sprinten</span><span>Shift</span></div><div class="kv"><span>Gehen an/aus</span><span>Caps Lock</span></div>
        <div class="kv"><span>Springen / Handbremse</span><span>Leertaste</span></div><div class="kv"><span>Ducken</span><span>C</span></div>
        <div class="kv"><span>Interagieren, Ein-/Aussteigen</span><span>E</span></div><div class="kv"><span>Kamera (3rd / 1st Person)</span><span>V</span></div>
        <div class="kv"><span>Licht / Hupe</span><span>L / H</span></div><div class="kv"><span>Karte / Inventar</span><span>M / Tab</span></div></div>`);
      s.insertAdjacentHTML('beforeend', `<p style="font-size:11px;opacity:.55;margin-top:18px">${this.geo.w.meta.attribution}</p>`);
    });
    render();
  }

  private unstuck() {
    const p = this.player, v = p.vehicle, n = this.geo.nearest(this.geo.drive, p.pos.x, p.pos.z, 300, nn => nn.e.length > 0 && !nn.e[0].way.br);
    if (!n) return;
    const sp = this.roadSpot(n.x, n.z, true);
    if (v) { v.place(sp.x, sp.z, sp.h, this.geo); v.sunk = false; } else p.teleport(sp.x, sp.z, sp.h);
  }

  /** Dynamic render resolution: lowers the pixel ratio when the frame rate stays low and restores it when there is headroom. */
  private adaptResolution(dt: number) {
    if (!this.dynRes || !this.started || this.paused) return;
    if (this.fps < 27) { this.slowT += dt; this.fastT = 0; } else if (this.fps > 52) { this.fastT += dt; this.slowT = 0; } else { this.slowT = this.fastT = 0; }
    let s = this.prScale;
    if (this.slowT > 2.5 && s > 0.55) { s = Math.max(0.55, s - 0.12); this.slowT = 0; }
    else if (this.fastT > 6 && s < 1) { s = Math.min(1, s + 0.08); this.fastT = 0; }
    if (s !== this.prScale) { this.prScale = s; this.renderer.setPixelRatio(this.prBase * s); if (this.composer) this.composer.setPixelRatio(this.prBase * s); }
  }

  /** Title-screen panel to enter or remove the player's own Google Maps key for the photorealistic 3D city. */
  private googlePanel(key: string, testUrl: boolean) {
    const t = document.getElementById('title'); if (!t) return;
    const box = document.createElement('div'); box.id = 'gbox'; box.className = 'panel';
    const row = t.querySelector('.att')!; t.insertBefore(box, row);
    if (key || testUrl) {
      box.innerHTML = '<b>Google-3D-Bern aktiv.</b> <span id="gstat">Lade Stadtmodell …</span> ';
      if (key) box.appendChild(this.hud.button('Schlüssel entfernen', () => { setGoogleKey(''); location.reload(); }));
      const st = box.querySelector('#gstat') as HTMLElement;
      const iv = setInterval(() => {
        const g = this.google; if (!g || !st.isConnected) { clearInterval(iv); return; }
        st.textContent = g.error ? 'Fehler: Google hat die Anfrage abgelehnt (' + g.error.slice(0, 120) + '). Schlüssel und «Map Tiles API» prüfen.' : g.models ? g.models + ' Kacheln geladen.' : 'Lade Stadtmodell …';
      }, 700);
    } else {
      box.innerHTML = '<b>Fotorealistisches Google-3D-Bern</b> – eigenen Google-Maps-Schlüssel (Map Tiles API) einfügen. Er bleibt nur auf diesem Gerät gespeichert.<div class="row"><input id="gkey" type="text" inputmode="latin" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="API-Schlüssel (AIza…)"></div>';
      const inp = box.querySelector('#gkey') as HTMLInputElement;
      inp.addEventListener('keydown', e => e.stopPropagation());
      box.querySelector('.row')!.appendChild(this.hud.button('Aktivieren', () => { const v = inp.value.trim(); if (v.length < 20) { inp.focus(); return; } setGoogleKey(v); location.reload(); }));
    }
  }

  private resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.composer) this.composer.setSize(w, h);
  }

  // ------------------------------------------------------------------ frame
  private frame(t: number) {
    const dt = Math.min(0.05, Math.max(0.001, (t - this.last) / 1000)); this.last = t; this.frames++;
    this.fps = this.fps * 0.95 + (1 / dt) * 0.05;
    if (!this.started) {
      // slow orbit around the Zytglogge for the title screen
      const z = this.game.L('zytglogge'), a = t / 16000, y = this.geo.ground(z.x, z.z);
      this.camera.position.set(z.x + Math.cos(a) * 170, y + 75, z.z + Math.sin(a) * 170); this.camera.lookAt(z.x, y + 18, z.z);
      this.env.update(dt, this.camera, new THREE.Vector3(z.x, y, z.z));
    } else if (!this.paused) this.step(dt);
    this.mdx = this.mdy = 0;
    if (this.touch) this.touch.update();
    if (this.google) { const p = this.started ? this.player.pos : this.camera.position; this.google.update(dt, p.x, p.z, (x, z) => this.geo.surface(x, z, this.started ? p.y + 1.5 : 1e9), this.env.night, this.env.cur.cloud); }
    this.adaptResolution(dt);
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }

  step(dt: number) {
    const p = this.player, geo = this.geo, env = this.env, game = this.game, hud = this.hud, audio = this.audio;
    this.input.mdx = this.mdx; this.input.mdy = this.mdy;
    const tc = this.touch; this.input.ax = tc ? tc.ax : 0; this.input.ay = tc ? tc.ay : 0; this.input.steer = tc ? tc.steer : 0;
    const k = this.keys;
    // interactions
    const inter = game.interaction();
    let prompt: [string, string] | null = inter ? [inter.key, inter.text] : null;
    const use = this.input.pressed('KeyE') || this.input.pressed('KeyF') || this.input.pressed('Enter');
    let used = false;
    if (inter && use) { inter.act(); used = true; }
    const v = p.vehicle;
    if (v) {
      if (!prompt && v.speed < 2.5) prompt = ['E', 'Aussteigen'];
      if (use && !used) { if (p.exit()) audio.door(); else hud.toast('Hier kannst du nicht aussteigen.'); }
    } else if (!inter) {
      let best: Vehicle | null = null, bd = 3.4;
      for (const c of game.enterable()) { const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (d < bd) { bd = d; best = c; } }
      if (best) {
        prompt = ['E', best.kind === 'share' ? 'TeilAuto nehmen (CHF 3 / Stunde Spielzeit)' : `In ${best.label || best.spec.name} einsteigen`];
        if (use) { p.enter(best); audio.door(); if (best.kind === 'share') hud.toast('TeilAuto gemietet. Stell es irgendwo sauber ab.'); }
      } else {
        let np = null as any, nd = 2.2;
        for (const q of this.crowd.peds) { const d = Math.hypot(q.x - p.pos.x, q.z - p.pos.z); if (d < nd) { nd = d; np = q; } }
        if (np && np.state !== 'down') { prompt = ['E', 'Grüssen']; if (use) this.crowd.greet(np, p.pos.x, p.pos.z); }
      }
    }
    hud.setPrompt(prompt ? prompt[0] : null, prompt ? prompt[1] : '');
    // driving controls
    const car = p.vehicle;
    if (car) {
      car.throttle = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
      car.steerIn = clamp((k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.input.steer, -1, 1);
      car.handbrake = k.has('Space'); car.brake = 0;
      if (this.input.pressed('KeyL')) car.setLights(!car.lightsOn);
      if (this.input.pressed('KeyH')) { audio.horn(); this.crowd.notify('horn', car.x, car.z); }
      if (this.input.pressed('KeyR')) this.unstuck();
      const sub = 2;
      for (let i = 0; i < sub; i++) {
        const imp = car.physics(dt / sub, geo, env);
        if (imp > 1.5) { audio.crash(imp); game.onImpact(imp); if (imp > 5) this.crowd.notify('crash', car.x, car.z); }
        this.carVsObstacles(car);
      }
      if (car.sunk) this.sunk(car);
    }
    // parked-but-rolling cars (left with speed) settle
    for (const o of game.enterable()) if (o !== car && o.speed > 0.05) { o.throttle = 0; o.brake = 1; o.steerIn = 0; o.physics(dt, geo, env); }
    p.update(dt, this.input, this.locked);
    if (!car) {
      // people cannot walk through vehicles
      for (const o of this.traffic.obstacles()) { const dx = p.pos.x - o.x, dz = p.pos.z - o.z, d = Math.hypot(dx, dz), rr = o.r + 0.32; if (d < rr && d > 1e-4) { p.pos.x = o.x + dx / d * rr; p.pos.z = o.z + dz / d * rr; } }
      for (const o of game.enterable()) { const dx = p.pos.x - o.x, dz = p.pos.z - o.z, d = Math.hypot(dx, dz), rr = o.spec.wid / 2 + 0.45; if (d < rr && d > 1e-4) { p.pos.x = o.x + dx / d * rr; p.pos.z = o.z + dz / d * rr; } }
      if (p.stepEvent) audio.step(env.wet > 0.4, p.crouch);
      if (p.splash) audio.splash();
    }
    p.updateCamera(this.camera, dt);
    // world simulation
    const extra: Obstacle[] = [];
    for (const o of game.enterable()) { const fx = Math.sin(o.heading), fz = Math.cos(o.heading), off = o.spec.len / 2 - o.spec.wid / 2; for (const s of [off, -off]) extra.push({ x: o.x + fx * s, z: o.z + fz * s, r: o.spec.wid / 2, vx: o.vx, vz: o.vz, ref: o }); }
    const pedPts = this.crowd.peds.filter(q => q.state !== 'sit').map(q => ({ x: q.x, z: q.z }));
    if (!car) pedPts.push({ x: p.pos.x, z: p.pos.z });
    this.traffic.update(dt, p.pos.x, p.pos.z, extra, pedPts);
    const vehObs = this.traffic.obstacles().concat(extra);
    this.crowd.update(dt, p.pos.x, p.pos.z, p.speed, !car, vehObs, car);
    env.update(dt, this.camera, p.pos);
    game.update(dt);
    hud.update(dt);
    // traffic lights
    this.sigT += dt;
    if ((this.frames & 7) === 0) for (const s of this.city.signals) {
      if (Math.abs(s.node.x - p.pos.x) > 260 || Math.abs(s.node.z - p.pos.z) > 260) continue;
      const st = signalState(s.node, s.heading, (this.traffic as any).simT), m = this.city.sigMats;
      s.lamps[0].material = st === 'r' ? m.r : m.off; s.lamps[1].material = st === 'y' ? m.y : m.off; s.lamps[2].material = st === 'g' ? m.g : m.off;
    }
    // events -> audio
    for (const e of this.traffic.events.splice(0)) { const d = Math.hypot(e.x - p.pos.x, e.z - p.pos.z); if (e.type === 'horn' && d < 80) audio.horn(0.1 * (1 - d / 80)); if (e.type === 'trambell') audio.tramBell(d); }
    for (const e of this.crowd.events.splice(0)) { const d = Math.hypot(e.x - p.pos.x, e.z - p.pos.z); if (e.type === 'hit') audio.crash(7); audio.shout(d); }
    this.bells();
    this.updateAudio(dt);
    this.updateSmoke(dt);
    // GPS
    this.routeT -= dt;
    const wp = this.waypoint || this.userWay;
    if (this.userWay && Math.hypot(this.userWay.x - p.pos.x, this.userWay.z - p.pos.z) < 12) { this.userWay = null; hud.toast('Wegpunkt erreicht.'); }
    if (this.routeT <= 0) {
      this.routeT = 1.2;
      if (wp) { const g = car ? geo.drive : geo.foot, a = geo.nearest(g, p.pos.x, p.pos.z, 150), b = geo.nearest(g, wp.x, wp.z, 200); this.route = a && b ? geo.route(g, a, b) : null; }
      else this.route = null;
    }
    // HUD refresh
    this.hudT -= dt;
    const blips = game.blips(); if (this.userWay) blips.push({ x: this.userWay.x, z: this.userWay.z, color: '#b48cff', kind: 'way' });
    hud.drawMinimap(p.pos.x, p.pos.z, p.camYaw, car ? car.heading : p.heading, blips, this.route, car ? clamp(1.5 - car.speed * 0.02, 0.85, 1.5) : 1.7);
    if (this.hudT <= 0) {
      this.hudT = 0.12;
      hud.setMoney(game.save.money); hud.setRep(game.level, game.levelFrac);
      hud.setClock(env.clockText(), env.weekday, env.weather, WEATHER_LABEL[env.weather], env.temperature, env.night > 0.5, SEASONS[env.season]);
      hud.setVehicle(car, car && car.kind === 'share' ? 'Miete läuft' : '');
      hud.setStreet(geo.streetAt(p.pos.x, p.pos.z), this.quarter(p.pos.x, p.pos.z, p.pos.y));
      hud.crosshair(p.firstPerson && !car);
      if (car && !car.lightsOn && env.night > 0.5 && car.speed > 3 && Math.random() < 0.01) hud.toast('Es ist dunkel – Licht mit L einschalten.');
    }
  }

  private carVsObstacles(car: Vehicle) {
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading), r = car.spec.wid / 2 + 0.05, off = car.spec.len / 2 - r;
    const list = this.traffic.obstacles(car);
    for (const o of this.game.enterable()) if (o !== car && o.kind !== 'share') { const ox = Math.sin(o.heading), oz = Math.cos(o.heading), oo = o.spec.len / 2 - o.spec.wid / 2; for (const s of [oo, -oo]) list.push({ x: o.x + ox * s, z: o.z + oz * s, r: o.spec.wid / 2, vx: o.vx, vz: o.vz, ref: o }); }
    for (const o of list) {
      if (Math.abs(o.x - car.x) > 9 || Math.abs(o.z - car.z) > 9) continue;
      for (const s of [off, 0, -off]) {
        const cx = car.x + fx * s, cz = car.z + fz * s, dx = cx - o.x, dz = cz - o.z, d = Math.hypot(dx, dz), rr = r + o.r;
        if (d >= rr || d < 1e-4) continue;
        const nx = dx / d, nz = dz / d; car.x += nx * (rr - d); car.z += nz * (rr - d);
        const vn = (car.vx - o.vx) * nx + (car.vz - o.vz) * nz;
        if (vn < 0) {
          car.vx -= 1.2 * vn * nx; car.vz -= 1.2 * vn * nz; const imp = -vn;
          if (imp > 1.5) { car.damage(imp * imp * 0.14); this.audio.crash(imp); this.game.onImpact(imp); if (imp > 4) this.crowd.notify('crash', car.x, car.z); if (o.ref instanceof Vehicle) { o.ref.damage(imp * imp * 0.1); if (o.ref.kind === 'ai') { o.ref.aiSpeed = 0; o.ref.wait = 0; } if (o.ref.kind === 'parked' && imp > 5 && Math.random() < 0.5) this.game.fine(120, 'Parkschaden'); } }
        }
      }
    }
  }

  private sunk(car: Vehicle) {
    const game = this.game, p = this.player;
    car.sunk = false; this.audio.splash();
    this.fadeTo(() => {
      p.vehicle = null; p.rig.root.visible = true; car.setCockpit(false); car.vx = car.vz = 0; car.throttle = 0; car.engineOn = false;
      const n = this.geo.nearest(this.geo.foot, car.x, car.z, 300, nn => !this.geo.water(nn.x, nn.z) && !nn.e.some(e => e.way.br));
      if (n) p.teleport(n.x, n.z, 0);
      if (car.kind === 'share') { const sp = this.roadSpot(game.L('casinoplatz').x, game.L('casinoplatz').z); car.place(sp.x, sp.z, sp.h, this.geo); car.health = 100; game.fine(800, 'TeilAuto in der Aare versenkt (Selbstbehalt)'); }
      else if (car === game.ownedCar) { game.summonOwned(game.L('matte')); car.health = 35; game.fine(400, 'Bergung aus der Aare'); this.hud.toast('Dein Auto steht wieder bei der Garage Matte – es braucht eine Reparatur.'); }
      if (game.active) game.failMission('Das Fahrzeug liegt in der Aare.');
    });
  }

  private bells() {
    const env = this.env, h = env.hour, q = Math.floor(env.minute / 15), p = this.player.pos;
    if (this.lastHour < 0) { this.lastHour = h; this.lastQuarter = q; return; }
    if (h !== this.lastHour) {
      this.lastHour = h;
      const m = this.city.landmarks.get('muenster'), z = this.city.landmarks.get('zytglogge');
      if (z) this.audio.chime(Math.hypot(z.x - p.x, z.z - p.z));
      if (m && env.timeScale <= 120) setTimeout(() => this.audio.bell(Math.hypot(m.x - p.x, m.z - p.z), Math.min(6, (h % 12) || 12), 147), 2600);
    } else if (q !== this.lastQuarter && q > 0) { const m = this.city.landmarks.get('heiliggeist'); if (m && env.timeScale <= 120) this.audio.bell(Math.hypot(m.x - p.x, m.z - p.z), 1, 330); }
    this.lastQuarter = q;
  }

  private updateAudio(dt: number) {
    const p = this.player, geo = this.geo, env = this.env, car = p.vehicle;
    let river = 200;
    for (const r of [0, 12, 28, 50, 80]) { let f = false; for (let a = 0; a < 6.28 && !f; a += 0.785) if (geo.water(p.pos.x + Math.cos(a) * r, p.pos.z + Math.sin(a) * r)) f = true; if (f) { river = r; break; } }
    let near = 0; for (const c of this.traffic.cars) if (Math.hypot(c.x - p.pos.x, c.z - p.pos.z) < 60) near++;
    let crowd = 0; for (const q of this.crowd.peds) if (Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < 18) crowd++;
    let td = 999, ts = 0; for (const t of this.traffic.trams) { const d = Math.hypot(t.x - p.pos.x, t.z - p.pos.z); if (d < td) { td = d; ts = t.speed; } }
    const ob = geo.w.meta.oldBox, old = p.pos.x > ob[0] && p.pos.x < ob[1] && p.pos.z > ob[2] && p.pos.z < ob[3] ? 1 : 0;
    const slope = Math.hypot(geo.ground(p.pos.x + 8, p.pos.z) - geo.ground(p.pos.x - 8, p.pos.z), geo.ground(p.pos.x, p.pos.z + 8) - geo.ground(p.pos.x, p.pos.z - 8)) / 16;
    this.audio.update(dt, {
      inCar: !!car, rpm: car ? car.rpm : 0, throttle: car ? Math.abs(car.throttle) : 0, slip: car ? car.slip : 0, speed: car ? car.speed : 0, carPitch: car ? car.spec.pitch : 1,
      rain: env.cur.rain, wind: env.cur.wind, night: env.night, riverDist: river, traffic: clamp(near / 8, 0, 1), crowd: clamp(crowd / 8, 0, 1), trees: clamp(0.25 + slope * 2 + (old ? 0 : 0.3), 0, 1),
      oldTown: old, tramDist: td, tramSpeed: ts, swimming: p.swimming, hour: env.time,
    });
  }

  /** Smoke from a badly damaged engine. */
  private updateSmoke(dt: number) {
    const car = this.player.vehicle;
    if (!this.smoke) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(40 * 3), 3));
      this.smoke = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x555555, size: 0.9, transparent: true, opacity: 0.35, depthWrite: false })); this.smoke.frustumCulled = false; this.scene.add(this.smoke);
    }
    this.smoke.visible = !!car && car.health < 40; if (!car || !this.smoke.visible) return;
    const a = this.smoke.geometry.getAttribute('position') as THREE.BufferAttribute, arr = a.array as Float32Array;
    const hx = car.x + Math.sin(car.heading) * car.spec.len * 0.4, hz = car.z + Math.cos(car.heading) * car.spec.len * 0.4;
    for (let i = 0; i < 40; i++) { arr[i * 3 + 1] += dt * (1.2 + (i % 5) * 0.3); arr[i * 3] += dt * 0.4; if (arr[i * 3 + 1] > car.y + 4 || Math.abs(arr[i * 3] - hx) > 6 || Math.random() < dt * 0.6) { arr[i * 3] = hx + (Math.random() - 0.5) * 0.5; arr[i * 3 + 1] = car.y + car.spec.hood; arr[i * 3 + 2] = hz + (Math.random() - 0.5) * 0.5; } }
    a.needsUpdate = true;
  }

  quarter(x: number, z: number, y: number): string {
    const ob = this.geo.w.meta.oldBox;
    if (x > ob[0] && x < ob[1] && z > ob[2] && z < ob[3]) return y < 34 && x > 380 ? 'Matte' : x > 640 ? 'Nydegg' : 'Altstadt';
    if (z < ob[2]) return x < -250 ? 'Länggasse' : x > 500 ? 'Altenberg' : 'Lorraine';
    if (x <= ob[0]) return z < -40 ? 'Bahnhof' : z < 250 ? 'Monbijou' : 'Marzili';
    if (x > ob[1]) return 'Obstberg';
    return y < 34 ? 'Marzili' : x > 80 ? 'Kirchenfeld' : 'Marzili';
  }
}

const app = new App();
(window as any).__dbg = app;
app.boot().catch(e => { console.error(e); (window as any).__err = String(e && e.stack || e); const l = document.getElementById('load'); if (l) l.querySelector('.msg')!.textContent = 'Fehler beim Laden: ' + e; });
