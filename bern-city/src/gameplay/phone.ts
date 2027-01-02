// The phone: taken out of the pocket by the character, its screen is shown large in the HUD. Only functions that work are on it.
import * as THREE from 'three';
import type { Game } from '../core/game';
import type { Weather } from '../core/types';
import type { PlayerController } from '../character/index';
import type { Vehicle } from '../vehicle/index';
import { icon } from '../ui/icons';
import { markMoving } from '../render/csm';
import { metres, type Navigation, type Place } from './nav';

const WX: [Weather, string][] = [['clear', 'Klar'], ['cloudy', 'Bewölkt'], ['rain', 'Regen'], ['storm', 'Gewitter'], ['fog', 'Nebel'], ['snow', 'Schnee']];
const el = (t: string, c = '', x = '') => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
const clock = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
type App = 'home' | 'map' | 'weather' | 'time' | 'car' | 'tram';
export interface PhoneDeps { game: Game; player: () => PlayerController; nav: Navigation; car: () => Vehicle | null; inHand: () => THREE.Object3D | null; canHold: () => boolean; free: () => boolean; resetCar: () => boolean; departures: (id: string) => { line: string; dest: string; min: number }[]; stops: () => { id: string; name: string }[] }

export class Phone {
  open = false; app: App = 'home'; private root = el('div', 'phone'); private body = el('div', 'pbody'); private head = el('div', 'phead'); private t = 0; private prop: THREE.Object3D | null = null; private clock = el('span'); private query = '';
  constructor(private d: PhoneDeps) { this.root.hidden = true; this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-label', 'Handy'); this.root.append(this.head, this.body); document.getElementById('ui')!.append(this.root); }
  toggle(app: App = 'home') { if (this.open) this.close(); else this.show(app); }
  show(app: App = 'home') {
    if (this.open) { this.app = app; this.build(); return; } const g = this.d.game; this.open = true; this.app = app; this.root.hidden = false; g.pushMode('menu'); g.input.unlock(); g.audio.play('cloth', undefined, .35);
    if (this.d.canHold()) { const p = this.d.player(), r = p.rig, m = this.d.inHand(); void r.play('phone_out', { layer: 'upper', fade: .15 }).then(() => { if (this.open) void r.play('phone_use', { layer: 'upper', fade: .25, loop: true }); });
      if (m) { const c = m.clone(true); c.visible = true; c.traverse((o) => { o.visible = true; }); const box = new THREE.Box3().setFromObject(c), s = box.getSize(new THREE.Vector3()); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(c), q = b2.getCenter(new THREE.Vector3()), h = new THREE.Group(); c.position.sub(q); h.add(c); h.position.set(0, -.032, .085); this.orient(h, b2.getSize(s)); markMoving(h); r.bone('hand_r').add(h); this.prop = h; this.prop.visible = false; } }
    this.build(); requestAnimationFrame(() => this.root.classList.add('on')); (this.body.querySelector('button') as HTMLElement | null)?.focus();
  }
  /** Long side across the fingers, screen away from the palm. */
  private orient(h: THREE.Object3D, s: THREE.Vector3) { const ax = [s.x, s.y, s.z], long = ax.indexOf(Math.max(...ax)), thin = ax.indexOf(Math.min(...ax)), mid = 3 - long - thin, B = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; B[long].set(0, 0, 1); B[thin].set(0, -1, 0); B[mid].crossVectors(B[(mid + 1) % 3], B[(mid + 2) % 3]); h.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(B[0], B[1], B[2])); }
  close() { if (!this.open) return; this.open = false; this.root.classList.remove('on'); this.root.hidden = true; this.d.game.popMode(); const r = this.d.player().rig; if (this.d.canHold()) r.stop('upper', .3); this.prop?.removeFromParent(); this.prop = null; if (!this.d.game.input.isTouch) this.d.game.input.lock(); }
  update(dt: number) {
    const i = this.d.game.input; if (i.pressed('phone')) { i.consume('phone'); if (this.open) this.close(); else if (!this.d.game.ctx.ui.menuOpen && (i.mode === 'foot' || i.mode === 'drive')) this.request(); } if (!this.open) return;
    this.t += dt; if (this.prop && this.t > .55) this.prop.visible = true; this.clock.textContent = clock(this.d.game.env.hour); if (this.t > 5 && (this.app === 'tram' || this.app === 'car')) { this.t = 1; this.build(); }
  }
  /** Set by the gameplay system: checks whether the phone is in the pocket. */
  request: () => void = () => this.show();
  private build() {
    const g = this.d.game, b = this.body; this.t = this.prop?.visible ? 1 : 0; b.textContent = ''; this.head.textContent = ''; this.clock.textContent = clock(g.env.hour); const TT: Record<App, string> = { home: '', map: 'Karte', weather: 'Wetter', time: 'Uhr', car: 'Auto', tram: 'Fahrplan' };
    if (this.app !== 'home') { const k = el('button', 'pback'); k.innerHTML = icon('back'); k.setAttribute('aria-label', 'Zurück'); k.onclick = () => { this.app = 'home'; this.build(); }; this.head.append(k, el('b', '', TT[this.app])); } this.head.append(this.clock); const x = el('button', 'pback'); x.innerHTML = icon('close'); x.setAttribute('aria-label', 'Handy weglegen'); x.onclick = () => this.close(); this.head.append(x);
    ({ home: this.home, map: this.map, weather: this.weather, time: this.time, car: this.car, tram: this.tram } as Record<App, (b: HTMLElement) => void>)[this.app].call(this, b); b.scrollTop = 0;
  }
  private home(b: HTMLElement) {
    const e = this.d.game.env, hero = el('div', 'phero'); hero.append(el('strong', '', clock(e.hour)), el('span', '', e.date.toLocaleDateString('de-CH', { weekday: 'long', day: 'numeric', month: 'long' })), el('span', '', `${WX.find((w) => w[0] === e.weather)![1]} in Bethlehem`)); b.append(hero);
    const grid = el('div', 'papps'), A: [string, string, () => void][] = [['map', 'Karte', () => this.go('map')], ['tram', 'Fahrplan', () => this.go('tram')], ['car', 'Auto', () => this.go('car')], ['clear', 'Wetter', () => this.go('weather')], ['clock', 'Uhr', () => this.go('time')], ['camera', 'Kamera', () => { this.close(); this.d.game.ui.togglePhoto(); }]];
    for (const [i, n, f] of A) { const k = el('button'); k.innerHTML = icon(i); k.append(el('span', '', n)); k.onclick = f; grid.append(k); } b.append(grid);
  }
  private go(a: App) { this.app = a; this.build(); }
  private row(b: HTMLElement, label: string, detail: string, act?: () => void, mark = false) { const r = el(act ? 'button' : 'div', 'prow' + (mark ? ' on' : '')); r.append(el('span', '', label)); if (detail) r.append(el('small', '', detail)); if (act) (r as HTMLButtonElement).onclick = act; b.append(r); return r; }
  private map(b: HTMLElement) {
    const N = this.d.nav, p = this.d.player().rig.object.position; if (N.target) { this.row(b, `Unterwegs: ${N.target.name}`, N.route ? `${metres(N.route.length - N.s)} ${N.route.kind === 'car' ? 'Fahrweg' : 'Fussweg'}` : ''); this.row(b, 'Navigation beenden', '', () => { N.stop(); this.build(); }); }
    this.row(b, 'Ganze Karte', '', () => { this.close(); this.d.game.ui.toggleMap(); }); const f = el('input', 'pfind') as HTMLInputElement; f.type = 'search'; f.placeholder = 'Strasse oder Adresse'; f.setAttribute('aria-label', 'Strasse oder Adresse suchen'); f.value = this.query; f.onkeydown = (e) => e.stopPropagation(); b.append(f); const l = el('div'); b.append(l);
    const fill = () => { l.textContent = ''; const r = N.search(this.query); if (!r.length) this.row(l, 'Nichts gefunden', 'Andere Schreibweise versuchen'); for (const q of r) this.row(l, q.name, [q.detail, metres(Math.hypot(q.x - p.x, q.z - p.z)) + ' Luftlinie'].filter(Boolean).join(', '), () => this.navigate(q)); }; f.oninput = () => { this.query = f.value; fill(); }; fill();
  }
  private navigate(q: Place) { if (this.d.nav.start(q)) { const r = this.d.nav.route!; this.d.game.ctx.ui.toast(`${q.name}: ${metres(r.length)}, ${Math.max(1, Math.round(r.seconds / 60))} Min. ${r.kind === 'car' ? 'mit dem Auto' : 'zu Fuss'}`); this.close(); } }
  private weather(b: HTMLElement) { const e = this.d.game.env; for (const [w, n] of WX) this.row(b, n, w === e.weather ? 'jetzt' : '', () => { e.setWeather(w); this.build(); }, w === e.weather); }
  private time(b: HTMLElement) { const e = this.d.game.env; this.row(b, 'Jetzt', clock(e.hour)); for (const [h, n] of [[6.2, 'Morgendämmerung'], [7.5, 'Morgen'], [12, 'Mittag'], [17.5, 'Feierabend'], [21.3, 'Abenddämmerung'], [23.5, 'Nacht']] as const) this.row(b, n, clock(h), () => { if (h <= e.hour) { const d = new Date(e.date); d.setDate(d.getDate() + 1); e.date = d; } e.hour = h; this.build(); }); for (const [k, n] of [[1, 'Echtzeit'], [12, 'Zeitablauf 12-fach'], [60, 'Zeitablauf 60-fach']] as const) this.row(b, n, '', () => { e.timeScale = k; this.build(); }, e.timeScale === k); }
  private car(b: HTMLElement) {
    const c = this.d.car(); if (!c) { this.row(b, 'Kein Auto verbunden', ''); return; } const p = this.d.player().rig.object.position, d = c.object.position.distanceTo(p); this.row(b, c.spec.name ?? 'Auto', `${metres(d)} entfernt`); this.row(b, 'Türen', c.locked ? 'verriegelt' : 'offen'); this.row(b, 'Batterie', `${Math.round(c.phys.battery * 100)} %`); this.row(b, 'Kilometerstand', `${Math.round(c.odo).toLocaleString('de-CH')} km`);
    if (this.d.player().enabled) { this.row(b, c.locked ? 'Entriegeln' : 'Verriegeln', d < 60 ? '' : 'ausser Reichweite', d < 60 ? () => { c.setLocked(!c.locked); this.build(); } : undefined); this.row(b, 'Zum Auto führen', '', () => this.navigate({ name: 'Dein Auto', x: c.object.position.x, z: c.object.position.z, kind: 'car' })); }
    if (Math.abs(c.speed) < 3) this.row(b, 'Auto zurücksetzen', 'auf die nächste Strasse, wenn es feststeckt', () => { this.close(); if (!this.d.resetCar()) this.d.game.ctx.ui.toast('Das Auto kann hier nicht zurückgesetzt werden.'); });
  }
  private tram(b: HTMLElement) { for (const s of this.d.stops()) { b.append(el('h4', '', s.name)); const D = this.d.departures(s.id).slice(0, 4); if (!D.length) this.row(b, 'Kein Kurs in der nächsten Stunde', ''); for (const q of D) this.row(b, `${q.line} ${q.dest}`, q.min < 1 ? 'jetzt' : `${Math.round(q.min)} Min.`); } }
}
