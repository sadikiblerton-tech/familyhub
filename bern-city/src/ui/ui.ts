// HUD, interaction prompts, dialogue texts, pause/settings menu, large map and photo mode.
import './style.css';
import * as THREE from 'three';
import type { Action, Interaction, IUi, Weather } from '../core/types';
import type { Game } from '../core/game';
import { settings, type Settings } from '../core/settings';
import { MODE_NAME, type PerfMode } from '../core/perf';
import { ACTIONS } from '../input/input';
import { icon } from './icons';
import { CityMap } from './map';

const el = (tag: string, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
const W_NAME: Record<Weather, string> = { clear: 'Klar', cloudy: 'Bewölkt', rain: 'Regen', storm: 'Gewitter', fog: 'Nebel', snow: 'Schnee' };
const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const keyName = (c: string) => c.replace(/^Key|^Digit/, '').replace('Space', 'Leertaste').replace('Escape', 'Esc').replace('ShiftLeft', 'Shift').replace('ControlLeft', 'Ctrl').replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace('ArrowLeft', '←').replace('ArrowRight', '→');

export interface VehicleHud { kmh: number; gear: string; blinkL: boolean; blinkR: boolean; lights: 0 | 1 | 2 }

export class Ui implements IUi {
  root = el('div'); menuOpen = false; map = new CityMap();
  private hud = el('div', 'hud'); private elClock = el('div', 'clock sh'); private elMini = el('div', 'mini'); private mini = document.createElement('canvas');
  private elCar = el('div', 'car sh'); private elPrompt = el('div', 'prompt sh'); private elToast = el('div', 'toast'); private elSub = el('div', 'sub sh'); private elGoal = el('div', 'goal sh'); private elFade = el('div', 'fade'); private reticle = el('div', 'reticle');
  private elPerf = el('div', 'perf'); private perfT = 0; private panel: HTMLElement | null = null; private listEl: HTMLElement | null = null; private photoEl: HTMLElement | null = null; private mapEl: HTMLElement | null = null;
  private inter = new Map<string, Interaction>(); private current: Interaction | null = null; private vehicle: VehicleHud | null = null; private timers = { toast: 0, sub: 0 }; private miniK = ''; private miniT = 0; private clockS = ''; private promptS = ''; private tab = 'Spiel';
  /** Point used for interaction distance; defaults to the camera subject. */
  playerPos: ((out: THREE.Vector3) => THREE.Vector3) | null = null;
  private photoPrev = { ts: 0, mode: 'foot' as const }; private p = new THREE.Vector3(); private autofocus = true;

  /** Another full-screen element (phone) that takes the back key first. */
  overlay: { open(): boolean; back(): void } | null = null;
  constructor(readonly game: Game) {
    const r = this.root; r.id = 'ui'; r.classList.toggle('touch', game.input.isTouch);
    this.elMini.append(this.mini); this.elPrompt.hidden = this.elSub.hidden = this.elGoal.hidden = this.elCar.hidden = this.reticle.hidden = true;
    this.elSub.setAttribute('aria-live', 'polite'); this.elToast.setAttribute('role', 'status');
    this.elPerf.hidden = true; this.hud.append(this.elPerf, this.elMini, this.elClock, this.elCar, this.elPrompt, this.elGoal, this.reticle);
    r.append(this.hud, this.elSub, this.elToast, this.elFade, el('div', 'turn', 'Bitte das Gerät quer halten.'));
    document.body.append(game.input.touch.root, r);
  }

  /* ---------- contract ---------- */
  addInteraction(i: Interaction) { this.inter.set(i.id, i); }
  removeInteraction(id: string) { this.inter.delete(id); if (this.current?.id === id) this.current = null; }
  toast(text: string, ms = 2600) { this.elToast.textContent = text; this.elToast.classList.add('on'); clearTimeout(this.timers.toast); this.timers.toast = window.setTimeout(() => this.elToast.classList.remove('on'), ms); }
  subtitle(speaker: string, text: string, ms = 3500) {
    clearTimeout(this.timers.sub); if (!text || !settings.value.subtitles) { this.elSub.hidden = true; return; }
    this.elSub.textContent = ''; if (speaker) { const i = el('i'); i.textContent = speaker; this.elSub.append(i); } this.elSub.append(text); this.elSub.hidden = false;
    this.timers.sub = window.setTimeout(() => { this.elSub.hidden = true; }, ms);
  }
  objective(text: string | null) { this.elGoal.hidden = !text; this.elGoal.textContent = text ?? ''; }
  fade(to: number, ms: number): Promise<void> {
    const f = this.elFade; f.style.transition = `opacity ${ms}ms linear`; void f.offsetWidth; f.style.opacity = String(to);
    return new Promise((r) => setTimeout(r, ms));
  }
  menu(title: string, options: { label: string; detail?: string; act: () => void }[]) {
    this.closeMenu(); const l = el('div', options.length > 6 ? 'list two' : 'list'); const h = el('h2'); h.textContent = title; l.append(h); l.setAttribute('role', 'dialog');
    for (const o of options) { const b = el('button'); b.textContent = o.label; if (o.detail) { const s = el('small'); s.textContent = o.detail; b.append(s); } b.onclick = () => { this.closeMenu(); o.act(); }; l.append(b); }
    this.listEl = l; this.root.append(l); this.game.pushMode('menu'); this.menuOpen = true; (l.querySelector('button') as HTMLElement | null)?.focus();
  }
  closeMenu() { if (!this.listEl) return; this.listEl.remove(); this.listEl = null; this.menuOpen = !!this.panel; this.game.popMode(); }

  /* ---------- engine additions ---------- */
  /** Called by the vehicle system every frame while driving, null on foot. */
  setVehicle(v: VehicleHud | null) { this.vehicle = v; }
  setReticle(on: boolean) { this.reticle.hidden = !on; }
  hideHud(on: boolean) { this.root.classList.toggle('nohud', on); }
  get paused() { return !!this.panel || !!this.mapEl; }

  update(dt: number) {
    const g = this.game, inp = g.input, env = g.env;
    if (inp.pressed('pause') && !this.photoEl) { inp.consume('pause'); if (this.overlay?.open()) this.overlay.back(); else if (this.mapEl) this.toggleMap(); else if (this.listEl) this.closeMenu(); else this.togglePause(); }
    if (inp.pressed('map') && !this.overlay?.open() && !this.panel && !this.photoEl && !this.listEl) this.toggleMap();
    if (inp.pressed('photo') && !this.panel && !this.mapEl) { inp.consume('photo'); this.togglePhoto(); } else if (this.photoEl && inp.pressed('pause')) { inp.consume('pause'); this.togglePhoto(); }
    const t = `${clock(env.hour)}|${env.weather === 'clear' && env.night > 0.5 ? 'night' : env.weather}`;
    if (t !== this.clockS) { this.clockS = t; const [a, b] = t.split('|'); this.elClock.innerHTML = `${icon(b)}<span>${a}</span>`; this.elClock.title = W_NAME[env.weather]; }
    // Vehicle block.
    const v = this.vehicle; this.elCar.hidden = !v;
    if (v) this.drawCar(v, (performance.now() / 360 | 0) % 2 === 0);
    this.pick();
    // Minimap at 20 Hz.
    this.miniT += dt; const show = settings.value.minimap && !this.photoEl; this.elMini.hidden = !show;
    if (show && this.miniT > 0.05) { this.miniT = 0; const s = g.camera.subject; if (s) s.position(this.p); else this.p.copy(g.ctx.camera.position); const yaw = g.camera.yaw, mk = `${Math.round(this.p.x * 10)},${Math.round(this.p.z * 10)},${Math.round(yaw * 200)},${s ? Math.round(s.heading() * 100) : 0},${this.map.version},${innerWidth},${this.map.markers.size}`; /* standing still: the picture stays */ if (mk !== this.miniK) { this.miniK = mk; this.map.draw(this.mini, this.p.x, this.p.z, v ? 1.1 + Math.min(1, Math.abs(v.kmh) / 70) : 0.75, yaw - Math.PI, { x: this.p.x, z: this.p.z, heading: s ? s.heading() : yaw }); } }
    if (this.photoEl) this.photoUpdate();
    if (settings.value.showPerf === this.elPerf.hidden) this.elPerf.hidden = !settings.value.showPerf;
    if (!this.elPerf.hidden && (this.perfT -= dt) < 0) { this.perfT = 0.5; this.elPerf.textContent = this.perfText(); }
  }
  /** Two short lines that stay readable on a screenshot. */
  private perfText() {
    const q = this.game.stats(), n = (v: number, d = 0) => v.toFixed(d).replace('.', ','), m = settings.value.perfMode, z = this.root.classList.contains('touch') ? '\n' : ' · ';
    return `${n(q.fps)} Bilder/s · langsamste 1 %: ${n(q.low1)}${z}Ziel ${q.cap} · Rechenzeit ${n(q.cpuMs)} ms\n${q.size.w}×${q.size.h} (${n(q.scale * 100)} %)${z}${q.calls} Aufrufe · ${n(q.triangles / 1e6, 2)} Mio. Dreiecke · ${MODE_NAME[m]}, Stufe ${q.level} von 9`;
  }
  /** The speed block is built once; afterwards only what changed is written, so the page is not laid out anew with every km/h. */
  private drawCar(v: NonNullable<Ui['vehicle']>, blink: boolean) {
    let c = this.carN; if (!c) { this.elCar.innerHTML = `<div class="row">${icon('blinkL')}${icon('lights')}${icon('blinkR')}<strong> </strong></div><b> </b><span>km/h</span>`; const s = this.elCar.querySelectorAll('svg'), x = (q: string) => this.elCar.querySelector(q)!.firstChild as Text; s[1].classList.add('lamp'); c = this.carN = { s: [s[0], s[1], s[2]], on: [false, false, false], gear: x('strong'), kmh: x('b') }; }
    const set = (i: number, on: boolean) => { if (c.on[i] !== on) { c.on[i] = on; c.s[i].classList.toggle('on', on); } }; set(0, v.blinkL && blink); set(1, !!v.lights); set(2, v.blinkR && blink);
    const g = String(v.gear), k = String(Math.round(Math.abs(v.kmh))); if (c.gear.data !== g) c.gear.data = g; if (c.kmh.data !== k) c.kmh.data = k;
  }
  private carN: { s: SVGElement[]; on: boolean[]; gear: Text; kmh: Text } | null = null;
  private pick() {
    const g = this.game, inp = g.input, m = inp.mode; let best: Interaction | null = null, bs = Infinity;
    if (m === 'foot' || m === 'drive') {
      const s = g.camera.subject; if (this.playerPos) this.playerPos(this.p); else if (s) s.position(this.p); else this.p.copy(g.ctx.camera.position);
      const h = s ? s.heading() : g.camera.yaw;
      for (const i of this.inter.values()) {
        const dx = i.position.x - this.p.x, dz = i.position.z - this.p.z, d = Math.hypot(dx, dz);
        if (d > i.radius || i.position.y - this.p.y < -1.2 || i.position.y - this.p.y > 1.8 /* own storey only: floors are 2.7 m apart */ || (i.enabled && !i.enabled())) continue;
        const face = d > 0.3 ? (dx * Math.sin(h) + dz * Math.cos(h)) / d : 1, sc = d - face * 0.6 - (i.priority ?? 0) * 10 - (i === this.current ? 0.2 : 0);
        if (sc < bs) { bs = sc; best = i; }
      }
    }
    this.current = best; const label = best?.label ?? '';
    const key = inp.lastDevice === 'pad' ? 'X' : keyName(inp.keyOf('interact')), s = `${label}|${key}|${inp.isTouch}`;
    if (s !== this.promptS) { this.promptS = s; this.elPrompt.hidden = !label || inp.isTouch; this.elPrompt.innerHTML = `<kbd>${key}</kbd>`; this.elPrompt.append(label); inp.touch.setInteraction(label || null); }
    if (best && inp.pressed('interact')) { inp.consume('interact'); best.act(); }
  }

  /* ---------- pause menu ---------- */
  togglePause() {
    if (this.panel) { this.panel.remove(); this.panel = null; this.menuOpen = !!this.listEl; this.hideHud(false); this.game.popMode(); return; }
    this.panel = el('div', 'panel'); this.panel.setAttribute('role', 'dialog'); this.panel.setAttribute('aria-label', 'Pause'); this.root.append(this.panel); this.menuOpen = true; this.hideHud(true); this.game.pushMode('menu'); this.game.input.unlock(); this.build();
    (this.panel.querySelector('nav button') as HTMLElement).focus();
  }
  private build() {
    const p = this.panel!; p.textContent = ''; const nav = el('nav'); nav.append(el('h2', '', 'Pause')); const sec = el('section'); p.append(nav, sec);
    const go = el('button', '', 'Weiterspielen'); go.onclick = () => this.togglePause(); nav.append(go);
    for (const t of ['Spiel', 'Grafik', 'Steuerung', 'Ton']) { const b = el('button', t === this.tab ? 'on' : '', t); b.onclick = () => { this.tab = t; this.build(); }; nav.append(b); }
    const ph = el('button', '', 'Fotomodus'); ph.onclick = () => { this.togglePause(); this.togglePhoto(); }; nav.append(ph);
    ({ Spiel: this.tabGame, Grafik: this.tabGfx, Steuerung: this.tabCtl, Ton: this.tabSnd } as Record<string, (s: HTMLElement) => void>)[this.tab].call(this, sec);
  }
  private row(sec: HTMLElement, label: string, ctl: HTMLElement, note = '') { const o = el('div', 'opt'), l = el('label', '', label); if (note) l.append(el('small', '', note)); const d = el('div'); d.append(ctl); o.append(l, d); sec.append(o); return d; }
  private range(sec: HTMLElement, label: string, min: number, max: number, step: number, get: () => number, set: (v: number) => void, fmt = (v: number) => `${Math.round(v * 100)} %`) {
    const i = el('input') as HTMLInputElement; i.type = 'range'; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(get()); i.setAttribute('aria-label', label); const e = el('em', '', fmt(get()));
    i.oninput = () => { set(+i.value); e.textContent = fmt(+i.value); }; this.row(sec, label, i).append(e); return { i, e, sync: () => { i.value = String(get()); e.textContent = fmt(get()); } };
  }
  private seg<T extends string | boolean>(sec: HTMLElement, label: string, opts: [T, string][], get: () => T, set: (v: T) => void, note = '') {
    const d = el('div', 'seg'); const draw = () => { d.textContent = ''; for (const [v, n] of opts) { const b = el('button', get() === v ? 'on' : '', n); b.setAttribute('aria-pressed', String(get() === v)); b.onclick = () => { set(v); draw(); }; d.append(b); } }; draw(); this.row(sec, label, d, note);
  }
  private S<K extends keyof Settings>(k: K) { return { get: () => settings.value[k], set: (v: Settings[K]) => settings.set(k, v) }; }

  private tabGame(s: HTMLElement) {
    const g = this.game, env = g.env; s.append(el('h3', '', 'Spielstand'));
    const b = el('button', 'act', 'Speichern'); b.onclick = () => this.toast(g.save.save('manual') ? 'Gespeichert' : 'Speichern ist in diesem Browser nicht möglich'); this.row(s, 'Aktuellen Stand sichern', b);
    const i = g.save.info('manual'); if (i) { const l = el('button', 'key', 'Laden'); l.onclick = () => { this.togglePause(); g.save.load('manual'); g.camera.snap(); }; this.row(s, 'Letzter Spielstand', l, new Date(i.t).toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' })); }
    s.append(el('h3', '', 'Zeit und Wetter'));
    this.range(s, 'Uhrzeit', 0, 23.9, 0.1, () => env.hour, (v) => { env.hour = v; }, clock);
    const mo = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']; this.range(s, 'Monat', 0, 11, 1, () => env.date.getMonth(), (v) => { env.date = new Date(env.date.getFullYear(), v, 18); }, (v) => mo[v]);
    this.weather(s);
    this.seg(s, 'Zeitablauf', [['1', 'Echtzeit'], ['12', '12-fach'], ['60', '60-fach']], () => String(env.timeScale), (v) => { env.timeScale = +v; });
    const r = el('button', 'key', 'Übernehmen'); r.onclick = () => { env.syncRealTime(); this.build(); }; this.row(s, 'Aktuelle Zeit in Bern', r);
    s.append(el('h3', '', 'Anzeige')); this.toggle(s, 'Minikarte', 'minimap'); this.toggle(s, 'Untertitel', 'subtitles');
  }
  private weather(s: HTMLElement) { const env = this.game.env, sel = el('select') as HTMLSelectElement; sel.className = 'key'; for (const [k, n] of Object.entries(W_NAME)) { const o = el('option') as HTMLOptionElement; o.value = k; o.textContent = n; o.style.color = '#111'; sel.append(o); } sel.value = env.weather; sel.onchange = () => env.setWeather(sel.value as Weather, true); this.row(s, 'Wetter', sel); }
  private toggle(s: HTMLElement, label: string, k: 'minimap' | 'subtitles' | 'invertY' | 'showPerf', note = '') { this.seg<boolean>(s, label, [[false, 'Aus'], [true, 'Ein']], this.S(k).get, this.S(k).set, note); }
  private tabGfx(s: HTMLElement) {
    const g = this.game; s.append(el('h3', '', 'Leistung'));
    this.seg<PerfMode>(s, 'Darstellung', (Object.keys(MODE_NAME) as PerfMode[]).map((k) => [k, MODE_NAME[k]]), this.S('perfMode').get, this.S('perfMode').set, 'Automatisch passt Auflösung und Details an dein Gerät an. Wirkt sofort.');
    this.toggle(s, 'Leistung anzeigen', 'showPerf', 'Bilder pro Sekunde und Auslastung unten links.');
    s.append(el('h3', '', g.ctx.quality.mobile ? 'Ansicht' : 'Bildqualität'));
    const start = settings.value.quality; let rb: HTMLElement | null = null;
    if (!g.ctx.quality.mobile) this.seg(s, 'Stufe', [['auto', 'Auto'], ['performance', 'Niedrig'], ['balanced', 'Mittel'], ['high', 'Hoch'], ['ultra', 'Ultra']], this.S('quality').get, (v) => { settings.set('quality', v); if (rb) rb.hidden = v === start; }, `Aktiv: ${({ performance: 'Niedrig', balanced: 'Mittel', high: 'Hoch', ultra: 'Ultra' })[g.ctx.quality.key]}`);
    const b = el('button', 'act', 'Neu laden'); b.onclick = () => { g.save.save('auto'); location.reload(); }; rb = this.row(s, 'Neue Stufe anwenden', b, 'Der Spielstand wird vorher gesichert.').parentElement!; rb.hidden = true;
    this.range(s, 'Sichtfeld', 45, 75, 1, this.S('fov').get, this.S('fov').set, (v) => `${v}°`); this.range(s, 'Kameraabstand', 0.7, 1.6, 0.05, this.S('cameraDistance').get, this.S('cameraDistance').set); this.range(s, 'Kopfbewegung', 0, 1, 0.1, this.S('headBob').get, this.S('headBob').set);
  }
  private tabCtl(s: HTMLElement) {
    const inp = this.game.input; const pc = (v: number) => `${Math.round(v * 100)} %`;
    if (inp.isTouch) {
      s.append(el('h3', '', 'Touch')); this.range(s, 'Empfindlichkeit', 0.3, 2.5, 0.05, this.S('touchLookSens').get, this.S('touchLookSens').set, pc); this.range(s, 'Tastengrösse', 0.75, 1.4, 0.05, this.S('touchSize').get, this.S('touchSize').set, pc); this.range(s, 'Deckkraft', 0.25, 1, 0.05, this.S('touchOpacity').get, this.S('touchOpacity').set, pc);
      this.seg(s, 'Lenkung', [['slider', 'Regler'], ['stick', 'Stick'], ['buttons', 'Tasten']], this.S('steerMode').get, this.S('steerMode').set);
      const b = el('button', 'key', 'Anordnen'); b.onclick = () => this.editTouch(); this.row(s, 'Position der Tasten', b); const r = el('button', 'key', 'Zurücksetzen'); r.onclick = () => settings.set('touchPos', {}); this.row(s, 'Standardanordnung', r);
    }
    s.append(el('h3', '', 'Maus und Controller')); this.range(s, 'Maus', 0.2, 3, 0.05, this.S('lookSens').get, this.S('lookSens').set, pc); this.range(s, 'Controller', 0.3, 2.5, 0.05, this.S('padLookSens').get, this.S('padLookSens').set, pc); this.toggle(s, 'Vertikal umkehren', 'invertY');
    s.append(el('h3', '', 'Tastatur'));
    for (const a of ACTIONS) { const b = el('button', 'key'); const t = () => { b.textContent = keyName(inp.keyOf(a.id as Action)); }; t(); b.onclick = () => { b.textContent = 'Taste drücken'; inp.capture = (c) => { if (c !== 'Escape' || a.id === 'pause') settings.set('keys', { ...settings.value.keys, [a.id]: c }); t(); }; }; this.row(s, a.label, b); }
    const r = el('button', 'key', 'Zurücksetzen'); r.onclick = () => { settings.set('keys', {}); this.build(); }; this.row(s, 'Alle Tasten', r);
  }
  private tabSnd(s: HTMLElement) { this.range(s, 'Gesamt', 0, 1, 0.05, this.S('volMaster').get, this.S('volMaster').set); this.range(s, 'Geräusche', 0, 1, 0.05, this.S('volFx').get, this.S('volFx').set); this.range(s, 'Umgebung', 0, 1, 0.05, this.S('volAmb').get, this.S('volAmb').set); this.range(s, 'Vögel', 0, 1, 0.05, this.S('volBirds').get, this.S('volBirds').set); }
  private editTouch() {
    const t = this.game.input.touch, p = this.panel!; p.hidden = true; t.editing = true; t.editMode = this.game.input.mode === 'drive' || this.game.camera.subject?.kind === 'vehicle' ? 'drive' : 'foot'; t.layout();
    // the two sets of buttons share their places, so each is arranged on its own
    const bar = el('div', 'arrange'), seg = el('div', 'seg'), b = el('button', 'act', 'Fertig'), show = () => { for (const [i, k] of (['foot', 'drive'] as const).entries()) seg.children[i].classList.toggle('on', t.editMode === k); t.layout(); };
    for (const [k, l] of [['foot', 'Zu Fuss'], ['drive', 'Im Auto']] as const) { const x = el('button', '', l); x.onclick = () => { t.editMode = k; show(); }; seg.append(x); } bar.append(el('p', '', 'Tasten an die gewünschte Stelle ziehen'), seg, b); this.root.append(bar); show();
    b.onclick = () => { bar.remove(); t.editing = false; t.layout(); p.hidden = false; };
  }

  /* ---------- large map ---------- */
  toggleMap() {
    if (this.mapEl) { this.mapEl.remove(); this.mapEl = null; this.game.popMode(); return; }
    const m = this.mapEl = el('div', 'map'), c = document.createElement('canvas'), b = el('button', '', icon('close')); b.setAttribute('aria-label', 'Karte schliessen'); b.onclick = () => this.toggleMap(); m.append(c, b, el('p', '', '© swisstopo, OpenStreetMap-Mitwirkende')); this.root.append(m); this.game.pushMode('menu'); this.game.input.unlock();
    const s = this.game.camera.subject, me = this.p; if (s) s.position(me); else me.copy(this.game.ctx.camera.position); let x = me.x, z = me.z, k = 0.8; const hd = s ? s.heading() : this.game.camera.yaw, mx = me.x, mz = me.z;
    const draw = () => this.map.draw(c, x, z, k, 0, { x: mx, z: mz, heading: hd }, true); requestAnimationFrame(draw); draw(); const pt = new Map<number, [number, number]>(); let pd = 0;
    const zoom = (f: number) => { k = Math.max(0.2, Math.min(2.2, k * f)); draw(); };
    c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); pt.set(e.pointerId, [e.clientX, e.clientY]); pd = 0; };
    c.onpointermove = (e) => { const o = pt.get(e.pointerId); if (!o) return; if (pt.size === 1) { x -= (e.clientX - o[0]) * k; z -= (e.clientY - o[1]) * k; } pt.set(e.pointerId, [e.clientX, e.clientY]); if (pt.size === 2) { const [a, q] = [...pt.values()], d = Math.hypot(a[0] - q[0], a[1] - q[1]); if (pd) zoom(pd / d); pd = d; } x = CityMap.clamp(x, -540, 560); z = CityMap.clamp(z, -520, 480); draw(); };
    c.onpointerup = c.onpointercancel = (e) => { pt.delete(e.pointerId); pd = 0; }; c.onwheel = (e) => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.15 : 0.87); };
  }

  /* ---------- photo mode ---------- */
  get photoActive() { return !!this.photoEl; }
  togglePhoto() {
    const g = this.game, pl = g.pipeline, cam = g.camera;
    if (this.photoEl) { this.photoEl.remove(); this.photoEl = null; g.input.freeDrag = false; cam.setFree(false); cam.flyRoll = 0; pl.ev = 0; pl.lens.fstop = 0; pl.photo = false; g.env.timeScale = this.photoPrev.ts; this.hideHud(false); g.popMode(); return; }
    this.photoPrev.ts = g.env.timeScale; g.env.timeScale = 0; g.pushMode('menu'); g.input.freeDrag = true; g.input.unlock(); cam.setFree(true); pl.photo = true; pl.lens = { focus: 6, fstop: 0 }; this.autofocus = true; this.hideHud(true);
    const p = this.photoEl = el('div', 'photo'); p.setAttribute('role', 'dialog'); p.append(el('h2', '', 'Fotomodus'));
    const mm = () => 12 / Math.tan(cam.flyFov * Math.PI / 360);
    this.range(p, 'Belichtung', -3, 3, 0.1, () => pl.ev, (v) => { pl.ev = v; }, (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} EV`);
    this.range(p, 'Brennweite', 14, 200, 1, mm, (v) => { cam.flyFov = 2 * Math.atan(12 / v) * 180 / Math.PI; }, (v) => `${Math.round(v)} mm`);
    const F = [0, 1.4, 2, 2.8, 4, 5.6, 8, 11]; this.range(p, 'Blende', 0, 7, 1, () => 0, (v) => { pl.lens.fstop = F[v]; }, (v) => (v ? `f/${F[v]}` : 'Aus'));
    const fo = this.range(p, 'Fokus', -0.7, 2.3, 0.02, () => Math.log10(pl.lens.focus), (v) => { this.autofocus = false; pl.lens.focus = 10 ** v; }, (v) => `${(10 ** v).toFixed(1)} m`); this.focusSync = fo.sync;
    this.range(p, 'Neigung', -25, 25, 1, () => 0, (v) => { cam.flyRoll = v * Math.PI / 180; }, (v) => `${v}°`);
    this.range(p, 'Uhrzeit', 0, 23.9, 0.1, () => g.env.hour, (v) => { g.env.hour = v; }, clock); this.weather(p);
    const r = el('div', 'row'), a = el('button', 'act', 'Auslösen'), af = el('button', 'alt', 'Autofokus'), x = el('button', 'alt', 'Schliessen'); a.onclick = () => void this.shoot(); af.onclick = () => { this.autofocus = true; }; x.onclick = () => this.togglePhoto(); r.append(a, af, x); p.append(r); this.root.append(p);
  }
  private focusSync = () => {};
  private photoUpdate() {
    if (!this.autofocus) return; const c = this.game.ctx.camera, d = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), h = this.game.physics.raycast(c.position, d, 180);
    const f = h ? h.distance : 180; if (Math.abs(f - this.game.pipeline.lens.focus) > 0.02) { this.game.pipeline.lens.focus += (f - this.game.pipeline.lens.focus) * 0.25; this.focusSync(); }
  }
  private async shoot() {
    const g = this.game; g.renderFrame(0);
    const b = await new Promise<Blob | null>((r) => g.ctx.renderer.domElement.toBlob(r, 'image/png')); if (!b) return;
    g.audio.play('shutter'); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `bern-city-${Date.now()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); this.toast('Foto gespeichert');
  }
}
