// Digital cluster and centre screen, drawn from the real driving state. German UI text, Swiss spelling.
import * as THREE from 'three';
export interface DashState { kmh: number; rpm: number; gear: number; power: number; battery: number; ev: boolean; on: boolean; blinkL: boolean; blinkR: boolean; head: number; handbrake: boolean; belt: boolean; door: boolean; hour: number; temp: number; odo: number; range: number; esc: boolean; abs: boolean; cruise: number | null; reverse: boolean; x: number; z: number; heading: number; steer: number; limit: number | null }
const F = '"Inter", "Helvetica Neue", "Segoe UI", Arial, sans-serif';
export class DashScreens {
  readonly cluster: THREE.CanvasTexture; readonly center: THREE.CanvasTexture; private a: CanvasRenderingContext2D; private b: CanvasRenderingContext2D; private trail: [number, number][] = []; private last = -1;
  /** Optional map painter supplied by the UI/world package: draws the surroundings into the rectangle. */
  mapPainter: ((g: CanvasRenderingContext2D, x: number, z: number, heading: number, w: number, h: number) => void) | null = null;
  constructor() {
    const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return [t, c.getContext('2d')!] as const; };
    [this.cluster, this.a] = mk(1024, 368); [this.center, this.b] = mk(1024, 608);
  }
  /** Redraws at most `hz` times per second. */
  update(s: DashState, t: number, hz = 15): void { if (t - this.last < 1 / hz && t >= this.last) return; this.last = t; this.drawCluster(s); this.drawCenter(s); this.cluster.needsUpdate = this.center.needsUpdate = true; }
  private drawCluster(s: DashState): void {
    const g = this.a; g.fillStyle = '#04060a'; g.fillRect(0, 0, 1024, 368); if (!s.on) { if (s.door) this.text(g, 'Türe offen', 512, 190, 30, '#9fb0bf'); return; }
    const gauge = (cx: number, v: number, n: number, lab: (i: number) => string, col: string, red = 2) => {
      const r = 138, a0 = Math.PI * .78, a1 = Math.PI * 2.22; g.lineWidth = 12; g.strokeStyle = '#152029'; g.beginPath(); g.arc(cx, 190, r, a0, a1); g.stroke(); g.strokeStyle = col; g.beginPath(); g.arc(cx, 190, r, a0, a0 + (a1 - a0) * Math.max(0, Math.min(1, v)) + .001); g.stroke();
      for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, c = Math.cos(a), d = Math.sin(a); g.strokeStyle = i / n >= red ? '#e0483c' : '#8fa2b2'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx + c * (r - 12), 190 + d * (r - 12)); g.lineTo(cx + c * (r - 24), 190 + d * (r - 24)); g.stroke(); this.text(g, lab(i), cx + c * (r - 42), 190 + d * (r - 42), 17, '#a9b8c4'); }
      const a = a0 + (a1 - a0) * Math.max(0, Math.min(1, v)); g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx + Math.cos(a) * (r - 30), 190 + Math.sin(a) * (r - 30)); g.lineTo(cx + Math.cos(a) * (r + 8), 190 + Math.sin(a) * (r + 8)); g.stroke();
    };
    gauge(190, s.kmh / 220, 11, i => String(i * 20), '#37b6e9'); this.text(g, String(Math.round(s.kmh)), 190, 184, 68, '#fff', 600); this.text(g, 'km/h', 190, 232, 19, '#8fa2b2');
    gauge(834, s.rpm / 7000, 7, i => String(i), s.ev ? '#47d18c' : '#37b6e9', .9); this.text(g, s.gear < 0 ? 'R' : s.gear === 0 ? 'N' : s.handbrake && s.kmh < 1 ? 'P' : 'D' + s.gear, 834, 180, 60, '#fff', 600); this.text(g, s.ev ? 'ELEKTRISCH' : 'x1000/min', 834, 230, 17, s.ev ? '#47d18c' : '#8fa2b2');
    // centre: power flow, battery, range
    this.text(g, s.cruise ? `Tempomat ${s.cruise} km/h` : s.power < -.02 ? 'Rekuperation' : s.ev ? 'E-Antrieb' : 'Hybrid', 512, 92, 24, '#cfe0ec', 500); g.fillStyle = '#152029'; this.rr(g, 372, 122, 280, 14, 7); g.fill(); g.fillStyle = s.power < 0 ? '#47d18c' : '#37b6e9'; const w = Math.max(-1, Math.min(1, s.power)) * 200; this.rr(g, w < 0 ? 452 + w * .4 : 452, 122, Math.abs(w < 0 ? w * .4 : w) + 2, 14, 6); g.fill();
    g.strokeStyle = '#8fa2b2'; g.lineWidth = 3; this.rr(g, 430, 170, 130, 50, 9); g.stroke(); g.fillStyle = '#8fa2b2'; g.fillRect(563, 185, 7, 20); g.fillStyle = s.battery < .25 ? '#e8a13a' : '#47d18c'; this.rr(g, 436, 176, 118 * s.battery, 38, 6); g.fill(); this.text(g, `${Math.round(s.battery * 100)} %`, 612, 196, 24, '#dce8f0', 500, 'left');
    this.text(g, `Reichweite ${Math.round(s.range)} km`, 512, 256, 21, '#a9b8c4'); this.text(g, `${s.odo.toFixed(1)} km    ${s.temp.toFixed(0)} °C`, 512, 332, 19, '#8fa2b2');
    const arrow = (x: number, d: number, on: boolean) => { g.fillStyle = on ? '#37dd6b' : '#122018'; g.beginPath(); g.moveTo(x + d * 24, 40); g.lineTo(x, 20); g.lineTo(x, 32); g.lineTo(x - d * 20, 32); g.lineTo(x - d * 20, 48); g.lineTo(x, 48); g.lineTo(x, 60); g.fill(); }; arrow(400, -1, s.blinkL); arrow(624, 1, s.blinkR);
    const ic: [boolean, string, string][] = [[s.head > 0, s.head > 1 ? 'FERNLICHT' : 'LICHT', s.head > 1 ? '#4a8dff' : '#37dd6b'], [s.handbrake, 'PARKBREMSE', '#e0483c'], [!s.belt, 'GURT', '#e0483c'], [s.door, 'TÜRE', '#e0483c'], [s.esc, 'ESP', '#e8a13a'], [s.abs, 'ABS', '#e8a13a']]; let x = 346; for (const [on, n, c] of ic) if (on) { g.font = `600 16px ${F}`; const tw = g.measureText(n).width + 18; g.strokeStyle = c; g.lineWidth = 2; this.rr(g, x, 284, tw, 26, 6); g.stroke(); this.text(g, n, x + tw / 2, 298, 16, c, 600); x += tw + 8; }
    if (s.limit) { g.fillStyle = '#fff'; g.beginPath(); g.arc(700, 150, 30, 0, 7); g.fill(); g.strokeStyle = '#d4202a'; g.lineWidth = 8; g.beginPath(); g.arc(700, 150, 27, 0, 7); g.stroke(); this.text(g, String(s.limit), 700, 152, 28, '#111', 700); }
  }
  private drawCenter(s: DashState): void {
    const g = this.b, W = 1024, H = 608; g.fillStyle = '#05080c'; g.fillRect(0, 0, W, H); if (!s.on) return;
    if (s.reverse) { this.reverse(g, s); return; }
    // map: heading-up, driven track; streets come from the painter when the world supplies one
    g.save(); g.beginPath(); g.rect(0, 64, 700, H - 64); g.clip(); g.fillStyle = '#101820'; g.fillRect(0, 64, 700, H - 64); g.translate(350, 420);
    if (this.mapPainter) { g.save(); this.mapPainter(g, s.x, s.z, s.heading, 700, H - 64); g.restore(); } else { g.save(); g.rotate(s.heading + Math.PI); g.strokeStyle = '#1b2833'; g.lineWidth = 2; const k = 3.2, o = 50; for (let i = -9; i <= 9; i++) { const ox = (i * o - ((s.x % o) + o) % o) * k, oz = (i * o - ((s.z % o) + o) % o) * k; g.beginPath(); g.moveTo(-ox, -1600); g.lineTo(-ox, 1600); g.moveTo(-1600, -oz); g.lineTo(1600, -oz); g.stroke(); } g.restore(); }
    const L = this.trail[this.trail.length - 1]; if (!L || Math.hypot(L[0] - s.x, L[1] - s.z) > 4) { this.trail.push([s.x, s.z]); if (this.trail.length > 400) this.trail.shift(); }
    const c = Math.cos(s.heading), d = Math.sin(s.heading); g.strokeStyle = '#37b6e9'; g.lineWidth = 7; g.lineJoin = 'round'; g.beginPath(); this.trail.forEach(([x, z], i) => { const dx = x - s.x, dz = z - s.z, px = -(dx * c - dz * d) * 3.2, py = -(dx * d + dz * c) * 3.2; if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.lineTo(0, 0); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -20); g.lineTo(14, 16); g.lineTo(0, 8); g.lineTo(-14, 16); g.fill(); g.restore();
    g.fillStyle = '#0a1016'; g.fillRect(0, 0, W, 64); const hh = Math.floor(s.hour), mm = Math.floor((s.hour % 1) * 60); this.text(g, `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, 30, 34, 30, '#fff', 600, 'left'); this.text(g, 'Navigation', 350, 34, 24, '#9fb0bf'); this.text(g, `${s.temp.toFixed(0)} °C`, 994, 34, 24, '#9fb0bf', 400, 'right');
    const card = (y: number, h: number) => { g.fillStyle = '#0e161e'; this.rr(g, 716, y, 292, h, 14); g.fill(); };
    card(80, 160); this.text(g, 'Radio Aare', 736, 112, 24, '#fff', 600, 'left'); this.text(g, 'DAB+  Bern', 736, 144, 18, '#8fa2b2', 400, 'left'); g.fillStyle = '#37b6e9'; for (let i = 0; i < 22; i++) { const v = 6 + 26 * Math.abs(Math.sin(i * 1.7 + this.last * 3.1) * Math.sin(i * .6 + this.last)); g.fillRect(736 + i * 11.5, 216 - v, 7, v); }
    card(256, 160); this.text(g, 'Energiefluss', 736, 286, 20, '#8fa2b2', 400, 'left'); this.text(g, s.power < -.02 ? 'Batterie wird geladen' : s.ev ? 'Elektrisch unterwegs' : s.kmh < 1 ? 'Bereit' : 'Motor und E-Motor', 736, 322, 22, '#fff', 500, 'left'); g.fillStyle = '#152029'; this.rr(g, 736, 350, 250, 16, 8); g.fill(); g.fillStyle = '#47d18c'; this.rr(g, 736, 350, 250 * s.battery, 16, 8); g.fill(); this.text(g, `Batterie ${Math.round(s.battery * 100)} %`, 736, 392, 18, '#a9b8c4', 400, 'left');
    card(432, 160); this.text(g, 'Klima', 736, 462, 20, '#8fa2b2', 400, 'left'); this.text(g, '21.0°', 788, 520, 40, '#fff', 500); this.text(g, '21.0°', 936, 520, 40, '#fff', 500); this.text(g, 'links', 788, 562, 17, '#8fa2b2'); this.text(g, 'rechts', 936, 562, 17, '#8fa2b2');
  }
  private reverse(g: CanvasRenderingContext2D, s: DashState): void { // guide lines bend with the steering angle
    const gr = g.createLinearGradient(0, 0, 0, 608); gr.addColorStop(0, '#39424a'); gr.addColorStop(.42, '#525b62'); gr.addColorStop(.43, '#2b2e30'); gr.addColorStop(1, '#3a3d3f'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 608); this.text(g, 'Rückfahrassistent – Umgebung prüfen', 512, 36, 24, '#fff', 500);
    const P = (x: number, z: number): [number, number] => { const k = 430 / (z + .55); return [512 + x * k, 250 + k * .78]; }, col = ['#e0483c', '#e8a13a', '#37dd6b'];
    for (const side of [-1, 1]) for (let q = 0; q < 3; q++) { g.strokeStyle = col[q]; g.lineWidth = 7 - q; g.beginPath(); for (let i = 0; i <= 10; i++) { const z = [.25, 1, 2][q] + [.75, 1, 2.4][q] * i / 10, p = P(side * .92 + s.steer * z * z * .16, z); if (i) g.lineTo(...p); else g.moveTo(...p); } g.stroke(); const z = [1, 2, 4.4][q], a = P(side * .92 + s.steer * z * z * .16, z), b = P(side * .6 + s.steer * z * z * .16, z); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
  }
  private rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void { r = Math.min(r, Math.max(0, w) / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  private text(g: CanvasRenderingContext2D, t: string, x: number, y: number, s: number, c: string, w = 400, al: CanvasTextAlign = 'center'): void { g.font = `${w} ${s}px ${F}`; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(t, x, y); }
  dispose(): void { this.cluster.dispose(); this.center.dispose(); }
}

/** Amber matrix display with line number and destination (bus, tram). */
export class DestSign {
  readonly material: THREE.MeshStandardMaterial; private g: CanvasRenderingContext2D; private tex: THREE.CanvasTexture;
  constructor(line: string, text: string) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 64; this.g = c.getContext('2d')!; this.tex = new THREE.CanvasTexture(c); this.tex.flipY = false; this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.material = new THREE.MeshStandardMaterial({ name: 'display_dest', color: '#050505', roughness: .3, emissive: '#ffffff', emissiveMap: this.tex, emissiveIntensity: 6 }); this.set(line, text);
  }
  set(line: string, text: string): void { const g = this.g; g.fillStyle = '#030303'; g.fillRect(0, 0, 512, 64); g.fillStyle = '#ffb428'; g.textBaseline = 'middle'; g.font = '600 50px "Inter", Arial, sans-serif'; g.fillText(line, 10, 34); const x = 22 + g.measureText(line).width + 12; let s = 44; do g.font = `500 ${s--}px "Inter", Arial, sans-serif`; while (g.measureText(text).width > 500 - x && s > 18); g.fillText(text, x, 34); this.tex.needsUpdate = true; }
  apply(o: THREE.Object3D): void { o.traverse(q => { const m = q as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === 'display_dest') m.material = this.material; }); }
  dispose(): void { this.tex.dispose(); this.material.dispose(); }
}
