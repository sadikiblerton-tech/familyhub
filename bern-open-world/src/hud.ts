// Heads-up display, minimap with GPS route, menus and dialogs (DOM based, German UI).
import { Geo, GNode } from './data';
import { City } from './city';
import { Vehicle } from './vehicle';

export interface Blip { x: number; z: number; color: string; kind: 'mission' | 'shop' | 'car' | 'poi' | 'way' | 'home'; label?: string }
const ICON: Record<string, string> = {
  clear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>',
  night: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  cloudy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9.5 4.2 4.2 0 0 0 7 18z"/></svg>',
  rain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 15h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 6.5 4.2 4.2 0 0 0 7 15zM8 18l-1 3M12 18l-1 3M16 18l-1 3"/></svg>',
  fog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 8h16M4 12h16M6 16h12M8 20h8"/></svg>',
  snow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10"/></svg>',
};
const el = (tag: string, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
export const chf = (n: number) => 'CHF ' + Math.round(n).toLocaleString('de-CH').replace(/,/g, '’');

export class Hud {
  map: HTMLCanvasElement;                // full world map, 1 px per metre
  private root: HTMLElement; private mini: HTMLCanvasElement; private mctx: CanvasRenderingContext2D;
  private eMoney: HTMLElement; private eClock: HTMLElement; private eObj: HTMLElement; private eCar: HTMLElement; private ePrompt: HTMLElement;
  private eSub: HTMLElement; private eToasts: HTMLElement; private eBanner: HTMLElement; private eStreet: HTMLElement; private eTimer: HTMLElement; private eRep: HTMLElement;
  private eFade: HTMLElement; private eCross: HTMLElement; private huds: HTMLElement[] = [];
  private subT = 0; private cache: Record<string, string> = {}; modal: HTMLElement | null = null; bigMap: HTMLElement | null = null;
  onModal: (open: boolean) => void = () => {}; onPromptTap: () => void = () => {};

  constructor(private geo: Geo, city: City) {
    this.root = document.getElementById('ui')!;
    const add = (id: string, cls: string, html = '') => { const e = el('div', cls, html); e.id = id; this.root.appendChild(e); if (cls.includes('hud')) this.huds.push(e); return e; };
    const m = add('mini', 'hud'); this.mini = document.createElement('canvas'); this.mini.width = this.mini.height = 432; m.appendChild(this.mini); this.mctx = this.mini.getContext('2d')!;
    this.eStreet = add('street', 'hud panel');
    const top = add('top', 'hud');
    this.eMoney = el('div', 'panel'); this.eMoney.id = 'money'; this.eClock = el('div', 'panel'); this.eClock.id = 'clock'; this.eRep = el('div', 'panel'); this.eRep.id = 'rep';
    top.append(this.eMoney, this.eClock, this.eRep);
    this.eObj = add('obj', 'hud panel'); this.eTimer = add('timer', 'hud panel'); this.eCar = add('car', 'hud panel'); this.ePrompt = add('prompt', 'hud panel'); this.ePrompt.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onPromptTap(); });
    this.eSub = add('sub', 'hud'); this.eToasts = add('toasts', 'hud'); this.eBanner = add('banner', '', '<div class="a"></div><div class="b"></div><div class="c"></div>');
    this.eCross = add('cross', 'hud'); this.eFade = add('fade', '');
    for (const e of [this.eObj, this.eTimer, this.eCar, this.ePrompt, this.eSub]) e.style.display = 'none';
    // base map
    const W = city.cover.width, H = city.cover.height;
    this.map = document.createElement('canvas'); this.map.width = W; this.map.height = H;
    const g = this.map.getContext('2d')!;
    g.filter = 'saturate(0.55) brightness(0.62)'; g.drawImage(city.cover, 0, 0); g.filter = 'none';
    const img = g.getImageData(0, 0, W, H), L = geo.level, gw = geo.gw;
    for (let j = 0; j < geo.gh; j++) for (let i = 0; i < gw; i++) if (L[j * gw + i]) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const o = ((j * 2 + b) * W + i * 2 + a) * 4; if (o < img.data.length) { img.data[o] = 52; img.data[o + 1] = 120; img.data[o + 2] = 138; } }
    g.putImageData(img, 0, 0);
    g.setTransform(1, 0, 0, 1, -geo.xMin, -geo.zMin);
    g.fillStyle = '#20242b'; g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 0.6;
    for (const b of geo.w.buildings) { g.beginPath(); g.moveTo(b.p[0], b.p[1]); for (let i = 2; i < b.p.length; i += 2) g.lineTo(b.p[i], b.p[i + 1]); g.closePath(); g.fillStyle = b.lm ? '#6b5a2a' : '#20242b'; g.fill(); g.stroke(); }
    g.lineCap = 'round';
    for (const w of geo.w.ways) {
      if (!w.br || w.k === 'rail') continue;
      g.beginPath(); g.moveTo(w.p[0], w.p[1]); for (let i = 3; i < w.p.length; i += 3) g.lineTo(w.p[i], w.p[i + 1]);
      g.strokeStyle = '#8c8f96'; g.lineWidth = Math.max(2, w.w + 2); g.stroke();
    }
    g.strokeStyle = 'rgba(226,0,26,0.55)'; g.lineWidth = 1.2;
    for (const w of geo.w.ways) { if (w.k !== 'tram') continue; g.beginPath(); g.moveTo(w.p[0], w.p[1]); for (let i = 3; i < w.p.length; i += 3) g.lineTo(w.p[i], w.p[i + 1]); g.stroke(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  private setHtml(e: HTMLElement, key: string, html: string) { if (this.cache[key] !== html) { this.cache[key] = html; e.innerHTML = html; } }
  visible(v: boolean) { for (const e of this.huds) e.classList.toggle('hidden', !v); }
  fade(on: boolean) { this.eFade.style.opacity = on ? '1' : '0'; }
  crosshair(on: boolean) { this.eCross.style.display = on ? 'block' : 'none'; }
  setMoney(n: number) { this.setHtml(this.eMoney, 'money', `<small>CHF</small>${Math.round(n).toLocaleString('de-CH').replace(/,/g, '’')}`); }
  setRep(level: number, frac: number) { this.setHtml(this.eRep, 'rep', `Ruf · Stufe ${level}<i><b style="width:${Math.round(frac * 100)}%"></b></i>`); }
  setClock(time: string, weekday: string, weather: string, label: string, temp: number, night: boolean, season: string) {
    this.setHtml(this.eClock, 'clock', `${ICON[weather === 'clear' && night ? 'night' : weather]}<span class="w">${label} · ${temp}°C · ${season}</span><span class="w">${weekday}</span><span class="t">${time}</span>`);
  }
  setStreet(s: string, quarter: string) { this.eStreet.style.display = s || quarter ? '' : 'none'; this.setHtml(this.eStreet, 'street', `<b>${s || quarter}</b>${s && quarter ? ' · ' + quarter : ''}`); }
  setObjective(title: string | null, text = '', dist = -1) {
    this.eObj.style.display = title ? '' : 'none'; if (!title) return;
    this.setHtml(this.eObj, 'obj', `<div class="k">${title}</div><div class="x">${text}</div>${dist >= 0 ? `<div class="d">${dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist / 10) * 10 + ' m'}</div>` : ''}`);
  }
  setTimer(text: string | null, warn = false) { this.eTimer.style.display = text ? '' : 'none'; if (text) { this.setHtml(this.eTimer, 'timer', text); this.eTimer.classList.toggle('warn', warn); } }
  setPrompt(key: string | null, text = '') { this.ePrompt.style.display = key ? '' : 'none'; if (key) this.setHtml(this.ePrompt, 'prompt', `<kbd>${key}</kbd>${text}`); }
  setVehicle(v: Vehicle | null, extra = '') {
    this.eCar.style.display = v ? '' : 'none'; if (!v) return;
    const h = Math.round(v.health), col = h > 60 ? '#7bd88f' : h > 30 ? '#f0c44a' : '#ff6b5e';
    this.setHtml(this.eCar, 'car', `<div class="s">${Math.round(Math.abs(v.forwardSpeed) * 3.6)}<small>km/h</small></div><div class="g">Gang ${v.gear === 0 ? 'R' : v.gear} · ${v.lightsOn ? 'Licht an' : 'Licht aus'}</div><div class="n">${v.label || v.spec.name} · ${v.spec.cls}${extra ? ' · ' + extra : ''}</div><div class="bar"><b style="width:${h}%;background:${col}"></b></div><div class="n">Zustand ${h}%</div>`);
  }
  subtitle(speaker: string, text: string, dur = 4.5) { this.eSub.style.display = ''; this.eSub.innerHTML = `<b>${speaker}</b>${text}`; this.subT = dur; }
  toast(text: string, kind: '' | 'good' | 'bad' = '') { const t = el('div', 'toast panel ' + kind, text); this.eToasts.appendChild(t); setTimeout(() => { t.style.transition = 'opacity .5s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 500); }, 4200); while (this.eToasts.children.length > 5) this.eToasts.firstChild!.remove(); }
  banner(a: string, b: string, c: string) { const ch = this.eBanner.children; ch[0].textContent = a; ch[1].textContent = b; ch[2].textContent = c; this.eBanner.classList.add('on'); setTimeout(() => this.eBanner.classList.remove('on'), 4200); }
  update(dt: number) { if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) this.eSub.style.display = 'none'; } }

  drawMinimap(px: number, pz: number, yaw: number, heading: number, blips: Blip[], route: GNode[] | null, scale: number) {
    const g = this.mctx, S = 432, c = S / 2, geo = this.geo;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#12151a'; g.fillRect(0, 0, S, S);
    g.translate(c, c); g.rotate(yaw - Math.PI); g.scale(scale, scale);
    g.imageSmoothingEnabled = true; g.drawImage(this.map, geo.xMin - px, geo.zMin - pz);
    if (route && route.length > 1) {
      g.beginPath(); g.moveTo(route[0].x - px, route[0].z - pz); for (let i = 1; i < route.length; i++) g.lineTo(route[i].x - px, route[i].z - pz);
      g.strokeStyle = '#f0c44a'; g.lineWidth = 5 / scale; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
    }
    const R = (c - 14) / scale, cs = Math.cos(yaw - Math.PI), sn = Math.sin(yaw - Math.PI);
    for (const b of blips) {
      let dx = b.x - px, dz = b.z - pz; const d = Math.hypot(dx, dz);
      if (d > R) { if (b.kind === 'poi' || b.kind === 'car') continue; dx *= R / d; dz *= R / d; }
      const r = (b.kind === 'mission' || b.kind === 'way' ? 8 : 5.5) / scale;
      g.fillStyle = b.color; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 1.6 / scale;
      g.beginPath(); if (b.kind === 'mission' || b.kind === 'way') { g.moveTo(dx, dz - r); g.lineTo(dx + r, dz); g.lineTo(dx, dz + r); g.lineTo(dx - r, dz); g.closePath(); } else g.arc(dx, dz, r, 0, 7);
      g.fill(); g.stroke();
    }
    void cs; void sn;
    // player arrow
    g.setTransform(1, 0, 0, 1, c, c); g.rotate(yaw - heading);
    g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke();
    // north marker
    g.setTransform(1, 0, 0, 1, c, c); const na = yaw - Math.PI, nx = Math.sin(-na) * -1, ny = -Math.cos(na);
    g.fillStyle = '#e2001a'; g.font = '600 22px Helvetica, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', -Math.sin(na) * -(c - 22) * -1 * -1, ny * (c - 22)); void nx;
  }

  // ------------------------------------------------------------------ dialogs
  closeModal() { if (this.modal) { this.modal.remove(); this.modal = null; this.onModal(false); } }
  sheet(build: (sheet: HTMLElement) => void, cls = 'modal'): HTMLElement {
    this.closeModal();
    const m = el('div', cls), s = el('div', 'sheet panel'); m.appendChild(s); build(s); this.root.appendChild(m); this.modal = m; this.onModal(true);
    return s;
  }
  button(label: string, fn: () => void, cls = ''): HTMLButtonElement { const b = el('button', 'btn ' + cls, label) as HTMLButtonElement; b.onclick = (e) => { e.stopPropagation(); fn(); }; return b; }

  title(onStart: (cont: boolean) => void, hasSave: boolean, attribution: string, touch = false) {
    const t = el('div'); t.id = 'title';
    t.innerHTML = `<div class="logo">BERN<b>.</b></div><div class="tag">Mobile Open World</div><div class="row" id="tbtn"></div>
      <div class="att">Steuerung: <kbd class="k">W A S D</kbd> bewegen · <kbd class="k">Maus</kbd> umsehen · <kbd class="k">Shift</kbd> sprinten · <kbd class="k">Leertaste</kbd> springen / Handbremse · <kbd class="k">C</kbd> ducken · <kbd class="k">E</kbd> interagieren / ein- und aussteigen · <kbd class="k">V</kbd> Kamera · <kbd class="k">M</kbd> Karte · <kbd class="k">Tab</kbd> Inventar · <kbd class="k">L</kbd> Licht · <kbd class="k">H</kbd> Hupe · <kbd class="k">Esc</kbd> Menü<br><br>${attribution} Alle Texturen, Modelle und Klänge sind prozedural erzeugt. Figuren, Firmen und Handlung sind frei erfunden.</div>`;
    if (touch) t.querySelector('.att')!.innerHTML = `Steuerung: linker Daumen bewegt · rechts wischen zum Umsehen · Tasten rechts für Aktion, Springen, Sprinten · im Auto: Lenkbalken links, Gas und Bremse rechts.<br><br>${attribution} Figuren, Firmen und Handlung sind frei erfunden.`;
    const row = t.querySelector('#tbtn')!;
    if (hasSave) row.appendChild(this.button('Weiterspielen', () => { t.remove(); onStart(true); }, 'pri'));
    row.appendChild(this.button(hasSave ? 'Neues Spiel' : 'Spiel starten', () => { t.remove(); onStart(false); }, hasSave ? '' : 'pri'));
    this.root.appendChild(t);
  }

  showBigMap(px: number, pz: number, blips: Blip[], route: GNode[] | null, onPick: (x: number, z: number) => void, onClose: () => void) {
    const geo = this.geo, W = this.map.width, H = this.map.height;
    const m = el('div'); m.id = 'bigmap';
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
    g.drawImage(this.map, 0, 0);
    const X = (x: number) => x - geo.xMin, Z = (z: number) => z - geo.zMin;
    if (route && route.length > 1) { g.beginPath(); g.moveTo(X(route[0].x), Z(route[0].z)); for (const n of route) g.lineTo(X(n.x), Z(n.z)); g.strokeStyle = '#f0c44a'; g.lineWidth = 5; g.lineJoin = 'round'; g.stroke(); }
    g.font = '600 15px Helvetica, Arial'; g.textBaseline = 'middle';
    for (const b of blips) {
      g.fillStyle = b.color; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 2; g.beginPath(); g.arc(X(b.x), Z(b.z), b.kind === 'poi' ? 5 : 8, 0, 7); g.fill(); g.stroke();
      if (b.label) { g.lineWidth = 4; g.strokeText(b.label, X(b.x) + 12, Z(b.z)); g.fillStyle = '#fff'; g.fillText(b.label, X(b.x) + 12, Z(b.z)); }
    }
    g.fillStyle = '#fff'; g.strokeStyle = '#e2001a'; g.lineWidth = 4; g.beginPath(); g.arc(X(px), Z(pz), 9, 0, 7); g.fill(); g.stroke();
    c.onclick = (e) => { const r = c.getBoundingClientRect(); onPick(geo.xMin + (e.clientX - r.left) / r.width * W, geo.zMin + (e.clientY - r.top) / r.height * H); this.hideBigMap(); onClose(); };
    m.appendChild(c); m.appendChild(el('div', 'cap', 'Tippen oder Klicken setzt einen Wegpunkt · Norden ist oben')); m.appendChild(this.button('Schliessen', () => this.hideBigMap(), 'mapclose'));
    this.root.appendChild(m); this.bigMap = m; this.onModal(true);
  }
  hideBigMap() { if (this.bigMap) { this.bigMap.remove(); this.bigMap = null; this.onModal(false); } }
}
