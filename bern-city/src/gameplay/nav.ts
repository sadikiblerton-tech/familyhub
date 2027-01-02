// Navigation: destination, route, guidance line in the HUD, drawing on minimap, large map and the screen of the car.
import type { GameContext } from '../core/types';
import { icon } from '../ui/icons';
import { project, Router, type Route, type Step } from './route';

export interface Place { name: string; detail?: string; x: number; z: number; kind: 'street' | 'address' | 'stop' | 'home' | 'car' | 'edge' | 'point' }
interface MapLike { route: number[][] | null; markers: Map<string, { x: number; z: number; color: string }>; draw: unknown; paint(g: CanvasRenderingContext2D, x: number, z: number, mPerPx: number, rot: number, labels?: boolean): void }
const TURN: Record<Step['turn'], string> = { left: 'Links abbiegen', right: 'Rechts abbiegen', straight: 'Geradeaus', uturn: 'Wenden', arrive: 'Ziel' };
export const metres = (m: number) => (m >= 950 ? `${(m / 1000).toFixed(1)} km` : m >= 95 ? `${Math.round(m / 10) * 10} m` : `${Math.max(0, Math.round(m / 5) * 5)} m`);

export class Navigation {
  target: Place | null = null; route: Route | null = null; /** Arc length reached on the route. */ s = 0; reroutes = 0; private seg = 0; private off = 0; private el = document.createElement('div'); private txt = ''; private t = 0;
  /** Path from the garage to the street, used while the car is still below ground. */
  garagePath: number[][] = [];
  places: Place[] = [];
  constructor(private ctx: GameContext, readonly router: Router, private map: MapLike, private where: () => { x: number; y: number; z: number; heading: number; car: boolean; below: boolean }) { this.el.className = 'navline sh'; this.el.hidden = true; document.querySelector('#ui .hud')?.append(this.el); }
  start(p: Place): boolean { this.target = p; this.reroutes = 0; const ok = this.compute(); if (!ok) { this.stop(); this.ctx.ui.toast(this.where().car ? 'Mit dem Auto führt der Weg dorthin nur über Strassen ausserhalb des Quartiers.' : 'Dorthin gibt es auf der Karte keinen Weg.'); } return ok; }
  stop() { this.target = null; this.route = null; this.map.route = null; this.map.markers.delete('ziel'); this.el.hidden = true; this.txt = ''; }
  compute(): boolean {
    const t = this.target; if (!t) return false; const w = this.where(); let r: Route | null; if (w.car) { const pre = w.below && this.garagePath.length ? this.garagePath : []; const o = pre.length ? { x: pre[pre.length - 1][0], z: pre[pre.length - 1][2] } : w; r = this.router.car({ ...o, heading: pre.length ? undefined : w.heading, y: undefined }, t, pre.length ? [[w.x, w.y, w.z], ...pre.filter((_, i) => i >= project(pre, pre.map((__, k) => k), w.x, w.z)[2])] : []); } else r = this.router.foot(w, t);
    this.route = r; this.s = 0; this.seg = 0; this.off = 0; this.map.route = r ? r.pts : null; this.map.markers.set('ziel', { x: t.x, z: t.z, color: '#e0533d' }); return !!r;
  }
  update(dt: number) {
    const r = this.route, t = this.target; if (!r || !t) return; const w = this.where(); if (r.kind === 'car' !== w.car) { this.compute(); return; }
    const a = Math.max(0, this.seg - 2), [d, s, i] = project(r.pts, r.cum, w.x, w.z, a, Math.min(r.pts.length - 1, this.seg + 40)); this.s = s; this.seg = i; this.off = d > (w.car ? 22 : 18) ? this.off + dt : 0; if (this.off > 1.2) { this.reroutes++; if (!this.compute()) { this.off = -8; this.route = r; this.map.route = r.pts; } return; }
    const end = Math.hypot(t.x - w.x, t.z - w.z); if (r.length - s < (w.car ? 12 : 5) || end < (w.car ? 14 : 5)) { this.ctx.ui.toast(`Ziel erreicht: ${t.name}`); this.ctx.audio.play('switch', undefined, .5); this.stop(); return; }
    this.t -= dt; if (this.t > 0) return; this.t = .2; const st = r.steps.find((q) => q.at > s + 2) ?? r.steps[r.steps.length - 1], m = metres(st.at - s), what = w.car ? (st.turn === 'arrive' ? t.name : st.turn === 'straight' ? `Weiter auf ${st.name}` : TURN[st.turn] + (st.name ? `: ${st.name}` : '')) : t.name, mn = Math.max(1, Math.round((r.length - s) / r.length * r.seconds / 60)), rest = `${metres(r.length - s)}, ${mn} Min.`, sig = m + what + rest;
    if (sig === this.txt) return; this.txt = sig; this.el.hidden = false; this.el.textContent = ''; const ic = document.createElement('i'); ic.innerHTML = icon(w.car ? st.turn === 'left' || st.turn === 'uturn' ? 'blinkL' : st.turn === 'right' ? 'blinkR' : st.turn === 'arrive' ? 'flag' : 'up' : 'flag'); const b = document.createElement('div'), h = document.createElement('b'), p = document.createElement('span'); h.textContent = w.car ? m : what; p.textContent = w.car ? what : rest; b.append(h, p); if (w.car) { const q = document.createElement('small'); q.textContent = rest; b.append(q); } this.el.append(ic, b);
  }
  /** Map page of the centre screen of the car, heading up. */
  paint = (g: CanvasRenderingContext2D, x: number, z: number, heading: number) => this.map.paint(g, x, z, .32, heading + Math.PI, true);
  search(q: string): Place[] { const n = q.trim().toLowerCase(); if (!n) return this.places.filter((p) => p.kind !== 'address' && p.kind !== 'street'); return this.places.filter((p) => p.name.toLowerCase().includes(n)).sort((a, b) => Number(b.name.toLowerCase().startsWith(n)) - Number(a.name.toLowerCase().startsWith(n)) || a.name.localeCompare(b.name, 'de', { numeric: true })).slice(0, 24); }
  serialize() { return this.target; }
}
