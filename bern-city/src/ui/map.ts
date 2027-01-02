// Minimap and large map, painted once from public/world JSON into an off-screen sheet and then only transformed.
import * as THREE from 'three';
import type { IAssets } from '../core/types';
import { Slices } from '../core/perf';

interface Poly { kind: string; ring: [number, number][]; holes?: [number, number][][] }
interface Bld { ring: [number, number][]; holes?: [number, number][][]; core?: boolean; kind?: string }
interface Roads { roads: { name?: string; class: string; width: number; tunnel?: boolean; pts: number[][] }[]; tram?: { pts: number[][] }[]; stops?: { name?: string; x?: number; z?: number; pts?: number[][] }[] }

const COL: Record<string, string> = { asphalt: '#565b60', sidewalk: '#74787b', cobble: '#74787b', concrete: '#74787b', grass: '#3c4a3b', gravel: '#6a675e', water: '#35556b', bed: '#34422f', playground: '#6b6250', sport: '#46604a', rail: '#4b4743' };

export class CityMap {
  /** World rectangle covered by the sheet. */
  private x0 = -560; private z0 = -540; private s = 1.8; private sheet = document.createElement('canvas'); ready = false; private roads: Roads['roads'] = []; private started = false;
  /** Navigation route in world coordinates. */
  get route() { return this.way; } set route(r: number[][] | null) { this.way = r; this.version++; } private way: number[][] | null = null;
  /** Increases when the sheet or the route changes. */ version = 0;
  markers = new Map<string, { x: number; z: number; color: string }>();
  async load(assets: IAssets) {
    if (this.started) return; this.started = true; const lc = assets.json<Poly[] | { polygons: Poly[] }>('world/landcover.json'); lc.catch(() => {});
    // Roads and houses first, the ground below them as soon as it has been downloaded.
    await this.sheetOf(assets, null); await this.sheetOf(assets, await lc);
  }
  private async sheetOf(assets: IAssets, ground: Poly[] | { polygons: Poly[] } | null) {
    // Painted on a second sheet in small portions while the game runs; the old one stays visible until the new one is finished.
    const S = new Slices(4), c = document.createElement('canvas'); c.width = 2050; c.height = 1880;
    const g = c.getContext('2d')!; g.fillStyle = '#39423a'; g.fillRect(0, 0, c.width, c.height); g.scale(this.s, this.s); g.translate(-this.x0, -this.z0);
    const path = (ring: number[][], holes?: number[][][]) => { g.beginPath(); for (const r of [ring, ...(holes ?? [])]) { r.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); } };
    const [rd, bl] = await Promise.allSettled([assets.json<Roads>('world/roads.json'), assets.json<Bld[]>('world/buildings.json')]);
    if (ground) for (const p of Array.isArray(ground) ? ground : ground.polygons ?? []) { if (S.due) await S.rest(); g.fillStyle = COL[p.kind] ?? '#4a4f4c'; path(p.ring, p.holes); g.fill('evenodd'); }
    if (rd.status === 'fulfilled') {
      this.roads = rd.value.roads; g.lineCap = g.lineJoin = 'round';
      const line = (pts: number[][], w: number, col: string) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[2]) : g.moveTo(p[0], p[2]))); g.stroke(); };
      for (const r of this.roads) if (!r.tunnel) { if (S.due) await S.rest(); line(r.pts, Math.max(1.6, r.width), /foot|path|steps|cycle|pedes/.test(r.class) ? '#8b8f90' : '#a9adae'); }
      for (const t of rd.value.tram ?? []) line(t.pts, 1.3, '#c65a48');
    }
    if (bl.status === 'fulfilled') for (const b of bl.value) { if (S.due) await S.rest(); path(b.ring, b.holes); g.fillStyle = b.core ? '#d9d5cb' : '#b3b0a8'; g.fill('evenodd'); g.strokeStyle = '#0003'; g.lineWidth = 0.5; g.stroke(); }
    this.sheet.width = 0; this.sheet = c; this.version++; // frees the memory of the old sheet at once
    this.ready = [rd, bl].some((r) => r.status === 'fulfilled');
  }
  /** Draws the sheet centred on a world point; `rot` radians turns the map (heading up). */
  draw(cv: HTMLCanvasElement, x: number, z: number, mPerPx: number, rot: number, me: { x: number; z: number; heading: number } | null, labels = false) {
    const d = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
    if (cv.width !== Math.round(W * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    const g = cv.getContext('2d')!; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#39423a'; g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.save(); this.paint(g, x, z, mPerPx, rot, labels); g.restore(); g.rotate(rot); g.scale(1 / mPerPx, 1 / mPerPx); g.translate(-x, -z); const k = mPerPx;
    if (me) {
      g.save(); g.translate(me.x, me.z); g.rotate(Math.PI - me.heading); g.scale(k, k); g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.6); g.lineTo(-6.5, 7); g.closePath();
      g.fillStyle = '#fff'; g.strokeStyle = '#15181b'; g.lineWidth = 2.2; g.stroke(); g.fill(); g.restore();
    }
    g.setTransform(d, 0, 0, d, 0, 0);
  }
  /** Draws map, route, names and markers around the origin of `g` (used by all map views and the screen in the car). */
  paint(g: CanvasRenderingContext2D, x: number, z: number, mPerPx: number, rot: number, labels = false) {
    g.rotate(rot); g.scale(1 / mPerPx, 1 / mPerPx); g.translate(-x, -z); g.imageSmoothingQuality = 'high';
    if (this.ready) g.drawImage(this.sheet, this.x0, this.z0, this.sheet.width / this.s, this.sheet.height / this.s);
    const k = mPerPx;
    if (this.route) { g.lineJoin = g.lineCap = 'round'; g.beginPath(); this.route.forEach((p, i) => (i ? g.lineTo(p[0], p[2]) : g.moveTo(p[0], p[2]))); g.strokeStyle = '#123a66'; g.lineWidth = 8 * k; g.stroke(); g.strokeStyle = '#4aa8ff'; g.lineWidth = 5 * k; g.stroke(); }
    if (labels) {
      g.fillStyle = '#fff'; g.strokeStyle = '#22262acc'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; const seen: [string, number, number][] = [];
      for (const r of this.roads) {
        if (!r.name || r.pts.length < 2) continue;
        const i = Math.max(1, r.pts.length >> 1), a = r.pts[i - 1], b = r.pts[i], px = (a[0] + b[0]) / 2, pz = (a[2] + b[2]) / 2;
        if (seen.some((s) => Math.hypot(s[1] - px, s[2] - pz) < (s[0] === r.name ? 260 : 24) * Math.max(0.5, k))) continue; seen.push([r.name, px, pz]);
        let an = Math.atan2(b[2] - a[2], b[0] - a[0]); if (Math.cos(an + rot) < 0) an += Math.PI;
        g.save(); g.translate(px, pz); g.rotate(an); g.font = `500 ${12 * k}px "Helvetica Neue",Arial,sans-serif`; g.lineWidth = 3.2 * k; g.strokeText(r.name, 0, 0); g.fillText(r.name, 0, 0); g.restore();
      }
    }
    for (const m of this.markers.values()) { g.beginPath(); g.arc(m.x, m.z, 5 * k, 0, 7); g.fillStyle = m.color; g.fill(); g.lineWidth = 1.5 * k; g.strokeStyle = '#fff'; g.stroke(); }
  }
  static clamp(v: number, a: number, b: number) { return THREE.MathUtils.clamp(v, a, b); }
}
