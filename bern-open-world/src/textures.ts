// Procedurally generated PBR texture sets. Everything is authored in code, so no third-party assets are needed.
import * as THREE from 'three';
import { mulberry } from './data';

type Ctx = CanvasRenderingContext2D;
function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}
export function tex(c: HTMLCanvasElement, srgb = true, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Tileable value-noise fbm, returns Float32Array in 0..1. */
export function fbm(w: number, h: number, cells: number, oct: number, seed: number): Float32Array {
  const out = new Float32Array(w * h);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = cells << o, rnd = mulberry(seed + o * 977);
    const lat = new Float32Array(n * n); for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    for (let y = 0; y < h; y++) {
      const fy = y / h * n, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % n;
      for (let x = 0; x < w; x++) {
        const fx = x / w * n, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % n;
        const a = lat[y0 * n + x0] * (1 - sx) + lat[y0 * n + x1] * sx, b = lat[y1 * n + x0] * (1 - sx) + lat[y1 * n + x1] * sx;
        out[y * w + x] += (a * (1 - sy) + b * sy) * amp;
      }
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function grain(g: Ctx, w: number, h: number, strength: number, seed: number, cells = 8, oct = 5) {
  const n = fbm(w, h, cells, oct, seed), rnd = mulberry(seed * 3 + 1);
  const d = g.getImageData(0, 0, w, h);
  for (let i = 0; i < n.length; i++) {
    const v = ((n[i] - 0.5) * 2 + (rnd() - 0.5) * 0.5) * strength;
    d.data[i * 4] = Math.max(0, Math.min(255, d.data[i * 4] + v)); d.data[i * 4 + 1] = Math.max(0, Math.min(255, d.data[i * 4 + 1] + v));
    d.data[i * 4 + 2] = Math.max(0, Math.min(255, d.data[i * 4 + 2] + v));
  }
  g.putImageData(d, 0, 0);
}

function normalFromHeight(hm: Float32Array, w: number, h: number, strength: number): HTMLCanvasElement {
  const [c, g] = canvas(w, h); const d = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = hm[y * w + (x + w - 1) % w], r = hm[y * w + (x + 1) % w], u = hm[((y + h - 1) % h) * w + x], dn = hm[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1; const il = 1 / Math.hypot(nx, ny, nz);
    const o = (y * w + x) * 4; d.data[o] = (nx * il * 0.5 + 0.5) * 255; d.data[o + 1] = (ny * il * 0.5 + 0.5) * 255; d.data[o + 2] = (nz * il * 0.5 + 0.5) * 255; d.data[o + 3] = 255;
  }
  g.putImageData(d, 0, 0); return c;
}
function heightOf(g: Ctx, w: number, h: number): Float32Array {
  const d = g.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765;
  return out;
}

export interface FacadeSet { upper: THREE.MeshStandardMaterial; ground: THREE.MeshStandardMaterial }

const S = 80; // px per metre for facades

function windowPane(g: Ctx, e: Ctx, x: number, y: number, w: number, h: number, rnd: () => number, lit: number, frame: string, cross = true) {
  g.fillStyle = frame; g.fillRect(x - 7, y - 7, w + 14, h + 16);
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, '#2b3a4a'); gr.addColorStop(0.5, '#1c2630'); gr.addColorStop(1, '#10161c');
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(190,210,230,0.16)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * 0.7, y); g.lineTo(x, y + h * 0.6); g.fill();
  if (rnd() < 0.55) { g.fillStyle = 'rgba(235,230,215,0.5)'; g.fillRect(x, y, w, h * (0.15 + rnd() * 0.35)); } // curtains
  if (cross) { g.fillStyle = '#e8e4d8'; g.fillRect(x + w / 2 - 2, y, 4, h); g.fillRect(x, y + h * 0.33, w, 3); }
  if (rnd() < lit) {
    const warm = rnd() < 0.8 ? `rgb(${230 + rnd() * 25 | 0},${170 + rnd() * 40 | 0},${90 + rnd() * 50 | 0})` : '#9fc0e8';
    e.fillStyle = warm; e.globalAlpha = 0.5 + rnd() * 0.5; e.fillRect(x, y, w, h); e.globalAlpha = 1;
    e.fillStyle = '#000'; if (cross) { e.fillRect(x + w / 2 - 2, y, 4, h); e.fillRect(x, y + h * 0.33, w, 3); }
  }
}

function facadeMaterial(c: HTMLCanvasElement, e: HTMLCanvasElement, rough: number): THREE.MeshStandardMaterial {
  const g = c.getContext('2d')!;
  const nm = tex(normalFromHeight(heightOf(g, c.width, c.height), c.width, c.height, 2.2), false);
  const m = new THREE.MeshStandardMaterial({
    map: tex(c), normalMap: nm, normalScale: new THREE.Vector2(0.7, 0.7), roughness: rough, metalness: 0,
    emissiveMap: tex(e), emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, vertexColors: true,
  });
  return m;
}

/** Old-town sandstone: greenish-grey Berner Sandstein, tall windows, geraniums; arcaded ground floor (Lauben). */
function oldTown(): FacadeSet {
  const W = 1024, H = 1024, rnd = mulberry(11);
  const [c, g] = canvas(W, H), [ec, e] = canvas(W, H);
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  g.fillStyle = '#a9a68e'; g.fillRect(0, 0, W, H);
  // ashlar courses
  for (let y = 0; y < H; y += 32) {
    for (let x = -40; x < W; x += 96) {
      const xo = x + ((y / 32) % 2) * 48, v = (rnd() - 0.5) * 18;
      g.fillStyle = `rgb(${170 + v | 0},${167 + v | 0},${143 + v * 0.8 | 0})`; g.fillRect(xo + 1, y + 1, 94, 30);
    }
    g.fillStyle = 'rgba(70,70,55,0.18)'; g.fillRect(0, y, W, 1.5);
  }
  grain(g, W, H, 26, 5, 6, 6);
  const bay = W / 4, fl = H / 4;
  for (let f = 0; f < 4; f++) {
    g.fillStyle = 'rgba(215,212,190,0.9)'; g.fillRect(0, f * fl + fl - 10, W, 10);          // string course
    g.fillStyle = 'rgba(40,40,30,0.25)'; g.fillRect(0, f * fl + fl, W, 3);
    for (let b = 0; b < 4; b++) {
      const ww = 1.05 * S, wh = 1.75 * S, x = b * bay + (bay - ww) / 2, y = f * fl + 0.55 * S;
      windowPane(g, e, x, y, ww, wh, rnd, 0.32, '#d2cfb8');
      g.fillStyle = '#c9c6ae'; g.fillRect(x - 12, y + wh + 6, ww + 24, 9);                      // sill
      g.fillStyle = 'rgba(30,30,20,0.3)'; g.fillRect(x - 12, y + wh + 15, ww + 24, 4);
      if (rnd() < 0.45) {                                                                        // geraniums
        g.fillStyle = '#3e5a2c'; g.fillRect(x - 4, y + wh - 8, ww + 8, 14);
        for (let k = 0; k < 26; k++) { g.fillStyle = rnd() < 0.8 ? '#c8202a' : '#e05a7a'; g.beginPath(); g.arc(x + rnd() * ww, y + wh - 6 + rnd() * 10, 3.5, 0, 7); g.fill(); }
      }
    }
  }
  const upper = facadeMaterial(c, ec, 0.92);
  // ground floor: 4 arcade bays over 14.4 m x 4 m
  const GW = 1024, GH = 284; const [gc, gg] = canvas(GW, GH), [gec, ge] = canvas(GW, GH);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, GW, GH);
  gg.fillStyle = '#b4b098'; gg.fillRect(0, 0, GW, GH); grain(gg, GW, GH, 28, 9, 6, 6);
  const gb = GW / 4;
  for (let b = 0; b < 4; b++) {
    const x0 = b * gb + 34, x1 = (b + 1) * gb - 34, top = 50, cx = (x0 + x1) / 2, r = (x1 - x0) / 2;
    const path = (t: Ctx) => { t.beginPath(); t.moveTo(x0, GH); t.lineTo(x0, top + r * 0.55); t.quadraticCurveTo(x0, top, cx, top); t.quadraticCurveTo(x1, top, x1, top + r * 0.55); t.lineTo(x1, GH); t.closePath(); };
    path(gg); const gr = gg.createLinearGradient(0, top, 0, GH); gr.addColorStop(0, '#0d0c0a'); gr.addColorStop(1, '#2a2620'); gg.fillStyle = gr; gg.fill();
    // shop window glowing at the back of the arcade
    const sx = x0 + 22, sw = x1 - x0 - 44, sy = top + 70, sh = GH - sy - 26;
    const hue = [36, 28, 44, 200][b];
    gg.fillStyle = `hsl(${hue},45%,${30 + rnd() * 12}%)`; gg.fillRect(sx, sy, sw, sh);
    gg.fillStyle = 'rgba(255,240,200,0.25)'; for (let k = 0; k < 5; k++) gg.fillRect(sx + 8 + k * (sw - 16) / 5, sy + sh * 0.45, (sw - 16) / 5 - 8, sh * 0.5);
    gg.fillStyle = '#1b1a17'; gg.fillRect(sx + sw / 2 - 2, sy, 4, sh);
    ge.fillStyle = `hsl(${hue},70%,62%)`; ge.fillRect(sx, sy, sw, sh);
    path(gg); gg.strokeStyle = '#d0ccb4'; gg.lineWidth = 7; gg.stroke();
    gg.fillStyle = 'rgba(0,0,0,0.25)'; gg.fillRect(x0 - 34, GH - 14, 68, 14);
  }
  gg.fillStyle = '#cfcbb3'; gg.fillRect(0, 0, GW, 12); gg.fillStyle = 'rgba(40,40,30,0.3)'; gg.fillRect(0, 12, GW, 3);
  const ground = facadeMaterial(gc, gec, 0.9);
  return { upper, ground };
}

/** Plastered residential houses (Länggasse / Kirchenfeld type) with shutters. */
function residential(): FacadeSet {
  const W = 1024, H = 1024, rnd = mulberry(23);
  const [c, g] = canvas(W, H), [ec, e] = canvas(W, H);
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  g.fillStyle = '#d9d4c6'; g.fillRect(0, 0, W, H); grain(g, W, H, 14, 31, 10, 5);
  const bay = W / 4, fl = H / 4, shut = ['#4d6b4f', '#6a4a3a', '#55656f', '#7b2f2a'];
  for (let f = 0; f < 4; f++) {
    g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, f * fl + fl - 4, W, 4);
    const sc = shut[f % 4 | 0];
    for (let b = 0; b < 4; b++) {
      const ww = 1.0 * S, wh = 1.5 * S, x = b * bay + (bay - ww) / 2, y = f * fl + 0.75 * S;
      windowPane(g, e, x, y, ww, wh, rnd, 0.38, '#efece2');
      g.fillStyle = shut[0]; g.fillStyle = sc;
      for (const sx of [x - 0.5 * S - 6, x + ww + 6]) {
        g.fillRect(sx, y - 4, 0.5 * S, wh + 8);
        g.fillStyle = 'rgba(0,0,0,0.22)'; for (let k = 0; k < 14; k++) g.fillRect(sx + 3, y + k * (wh / 14), 0.5 * S - 6, 2);
        g.fillStyle = sc;
      }
      g.fillStyle = '#c8c3b4'; g.fillRect(x - 10, y + wh + 6, ww + 20, 8);
    }
  }
  const upper = facadeMaterial(c, ec, 0.95);
  const GW = 1024, GH = 284; const [gc, gg] = canvas(GW, GH), [gec, ge] = canvas(GW, GH);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, GW, GH);
  gg.fillStyle = '#cfc9ba'; gg.fillRect(0, 0, GW, GH); grain(gg, GW, GH, 14, 37, 10, 5);
  gg.fillStyle = '#9b968a'; gg.fillRect(0, GH - 56, GW, 56); grain(gg, GW, GH, 10, 41, 24, 3);
  const gb = GW / 4;
  for (let b = 0; b < 4; b++) {
    if (b === 1) {
      const x = b * gb + gb / 2 - 44, y = 70; gg.fillStyle = '#e9e5da'; gg.fillRect(x - 10, y - 10, 108, GH - y + 10);
      gg.fillStyle = '#4a3527'; gg.fillRect(x, y, 88, GH - y); gg.fillStyle = '#2c3a44'; gg.fillRect(x + 14, y + 14, 60, 60);
      ge.fillStyle = '#d8a860'; ge.globalAlpha = 0.5; ge.fillRect(x + 14, y + 14, 60, 60); ge.globalAlpha = 1;
    } else {
      const ww = 1.0 * S, wh = 1.45 * S, x = b * gb + (gb - ww) / 2, y = 56;
      windowPane(gg, ge, x, y, ww, wh, rnd, 0.3, '#efece2');
    }
  }
  const ground = facadeMaterial(gc, gec, 0.95);
  return { upper, ground };
}

/** Modern office / commercial blocks: band windows, metal mullions, glazed ground floor. */
function modern(): FacadeSet {
  const W = 1024, H = 1024, rnd = mulberry(47);
  const [c, g] = canvas(W, H), [ec, e] = canvas(W, H);
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  g.fillStyle = '#b7b9b8'; g.fillRect(0, 0, W, H); grain(g, W, H, 10, 53, 12, 4);
  const fl = H / 4;
  for (let f = 0; f < 4; f++) {
    const y = f * fl + 0.45 * S, wh = 1.9 * S;
    for (let b = 0; b < 8; b++) {
      const x = b * (W / 8) + 6, ww = W / 8 - 12;
      const gr = g.createLinearGradient(0, y, 0, y + wh); gr.addColorStop(0, '#3a5166'); gr.addColorStop(1, '#18222c');
      g.fillStyle = gr; g.fillRect(x, y, ww, wh);
      g.fillStyle = 'rgba(200,225,245,0.12)'; g.fillRect(x, y, ww, wh * 0.3);
      if (rnd() < 0.3) { g.fillStyle = 'rgba(230,230,225,0.55)'; g.fillRect(x, y, ww, wh * rnd() * 0.8); }
      if (rnd() < 0.3) { e.fillStyle = rnd() < 0.5 ? '#dfe8f0' : '#f1d9a0'; e.globalAlpha = 0.6 + rnd() * 0.4; e.fillRect(x, y, ww, wh); e.globalAlpha = 1; }
    }
    g.fillStyle = '#8d9091'; g.fillRect(0, y - 6, W, 6); g.fillRect(0, y + wh, W, 6);
  }
  const upper = facadeMaterial(c, ec, 0.55);
  const GW = 1024, GH = 284; const [gc, gg] = canvas(GW, GH), [gec, ge] = canvas(GW, GH);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, GW, GH);
  gg.fillStyle = '#9fa2a2'; gg.fillRect(0, 0, GW, GH); grain(gg, GW, GH, 10, 59, 12, 4);
  for (let b = 0; b < 4; b++) {
    const x = b * 256 + 18, ww = 220, y = 42, wh = GH - y - 18;
    const gr = gg.createLinearGradient(0, y, 0, y + wh); gr.addColorStop(0, '#31475a'); gr.addColorStop(1, '#161d24');
    gg.fillStyle = gr; gg.fillRect(x, y, ww, wh);
    gg.fillStyle = 'rgba(255,235,190,0.2)'; gg.fillRect(x + 10, y + wh * 0.5, ww - 20, wh * 0.45);
    gg.fillStyle = '#2a2d2f'; gg.fillRect(x + ww / 2 - 3, y, 6, wh);
    ge.fillStyle = '#f3e3b8'; ge.globalAlpha = 0.75; ge.fillRect(x, y, ww, wh); ge.globalAlpha = 1;
  }
  gg.fillStyle = '#6f7374'; gg.fillRect(0, 0, GW, 30);
  const ground = facadeMaterial(gc, gec, 0.5);
  return { upper, ground };
}

function plain(base: string, seed: number, courses: boolean, rough: number): THREE.MeshStandardMaterial {
  const W = 512, [c, g] = canvas(W, W), rnd = mulberry(seed);
  g.fillStyle = base; g.fillRect(0, 0, W, W);
  if (courses) for (let y = 0; y < W; y += 32) {
    for (let x = -40; x < W; x += 96) { const v = (rnd() - 0.5) * 22; g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 235 : 0},${Math.abs(v) / 120})`; g.fillRect(x + ((y / 32) % 2) * 48 + 1, y + 1, 94, 30); }
    g.fillStyle = 'rgba(60,60,45,0.22)'; g.fillRect(0, y, W, 1.5);
  }
  grain(g, W, W, 24, seed, 6, 6);
  const nm = tex(normalFromHeight(heightOf(g, W, W), W, W, 2), false);
  return new THREE.MeshStandardMaterial({ map: tex(c), normalMap: nm, roughness: rough, vertexColors: true });
}

function roofTiles(): THREE.MeshStandardMaterial {
  const W = 512, [c, g] = canvas(W, W), rnd = mulberry(71);
  g.fillStyle = '#7a4030'; g.fillRect(0, 0, W, W);
  const rows = 16, cols = 20, rh = W / rows, cw = W / cols;
  for (let r = 0; r < rows; r++) for (let k = -1; k < cols; k++) {
    const x = k * cw + (r % 2) * cw / 2, y = r * rh, v = rnd();
    g.fillStyle = `rgb(${96 + v * 40 | 0},${52 + v * 22 | 0},${40 + v * 16 | 0})`;
    g.beginPath(); g.moveTo(x + 1, y); g.lineTo(x + cw - 1, y); g.lineTo(x + cw - 1, y + rh * 0.7); g.quadraticCurveTo(x + cw / 2, y + rh * 1.12, x + 1, y + rh * 0.7); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x, y, cw, 2.5);
  }
  grain(g, W, W, 22, 73, 5, 5);
  const nm = tex(normalFromHeight(heightOf(g, W, W), W, W, 3), false);
  return new THREE.MeshStandardMaterial({ map: tex(c), normalMap: nm, roughness: 0.85, vertexColors: true });
}

function surface(base: string, seed: number, draw: (g: Ctx, W: number, rnd: () => number) => void, rough: number, nStrength = 2.5, W = 512): THREE.MeshStandardMaterial {
  const [c, g] = canvas(W, W), rnd = mulberry(seed);
  g.fillStyle = base; g.fillRect(0, 0, W, W);
  draw(g, W, rnd);
  const nm = tex(normalFromHeight(heightOf(g, W, W), W, W, nStrength), false);
  return new THREE.MeshStandardMaterial({ map: tex(c), normalMap: nm, roughness: rough });
}

export interface TexLib {
  facades: FacadeSet[]; stone: THREE.MeshStandardMaterial; plaster: THREE.MeshStandardMaterial; concrete: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial; roofFlat: THREE.MeshStandardMaterial; roofMetal: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial; asphaltLine: THREE.MeshStandardMaterial; cobble: THREE.MeshStandardMaterial;
  paving: THREE.MeshStandardMaterial; gravel: THREE.MeshStandardMaterial; steps: THREE.MeshStandardMaterial;
  detail: THREE.Texture; waterNormal: THREE.Texture; cloud: THREE.Texture; bark: THREE.MeshStandardMaterial;
}

export function buildTextures(): TexLib {
  const asphaltDraw = (line: boolean) => (g: Ctx, W: number, rnd: () => number) => {
    grain(g, W, W, 20, 83, 24, 4);
    for (let i = 0; i < 2600; i++) { const v = rnd(); g.fillStyle = v < 0.5 ? 'rgba(15,15,16,0.5)' : 'rgba(150,150,145,0.35)'; g.fillRect(rnd() * W, rnd() * W, 1.5, 1.5); }
    g.strokeStyle = 'rgba(12,12,12,0.45)'; g.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) { g.beginPath(); let x = rnd() * W, y = rnd() * W; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (rnd() - 0.5) * 70; y += rnd() * 50; g.lineTo(x, y); } g.stroke(); }
    if (line) { g.fillStyle = 'rgba(232,232,224,0.92)'; g.fillRect(W / 2 - 5, 0, 10, W * 0.36); }
  };
  const lib: TexLib = {
    facades: [oldTown(), modern(), residential()],
    stone: plain('#b7b39b', 101, true, 0.93), plaster: plain('#d6d1c3', 103, false, 0.95), concrete: plain('#a9aaa6', 107, false, 0.85),
    roof: roofTiles(),
    roofFlat: surface('#6d6c68', 113, (g, W, rnd) => { grain(g, W, W, 26, 113, 40, 3); for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${rnd() * 255 | 0},${rnd() * 255 | 0},${rnd() * 255 | 0},0.12)`; g.fillRect(rnd() * W, rnd() * W, 2, 2); } }, 0.95),
    roofMetal: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.35, vertexColors: true }),
    asphalt: surface('#3b3c3e', 83, asphaltDraw(false), 0.9, 1.6),
    asphaltLine: surface('#3b3c3e', 83, asphaltDraw(true), 0.9, 1.6),
    cobble: surface('#6e6a62', 127, (g, W, rnd) => {
      const n = 14, s = W / n;
      for (let r = 0; r < n; r++) for (let k = -1; k < n; k++) {
        const x = k * s + (r % 2) * s / 2 + (rnd() - 0.5) * 3, y = r * s + (rnd() - 0.5) * 3, v = rnd();
        g.fillStyle = `rgb(${120 + v * 50 | 0},${116 + v * 46 | 0},${106 + v * 42 | 0})`;
        g.beginPath(); (g as any).roundRect(x + 2.5, y + 2.5, s - 5, s - 5, 6); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); (g as any).roundRect(x + 5, y + 5, s - 14, s - 14, 5); g.fill();
      }
      grain(g, W, W, 16, 131, 30, 3);
    }, 0.82, 4),
    paving: surface('#a09d96', 137, (g, W, rnd) => {
      const n = 8, s = W / n;
      for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) { const v = rnd(); g.fillStyle = `rgb(${150 + v * 26 | 0},${148 + v * 24 | 0},${140 + v * 22 | 0})`; g.fillRect(k * s + 1.5, r * s + 1.5, s - 3, s - 3); }
      grain(g, W, W, 14, 139, 30, 3);
    }, 0.88, 2),
    gravel: surface('#9a917f', 149, (g, W, rnd) => { grain(g, W, W, 30, 149, 50, 3); for (let i = 0; i < 7000; i++) { const v = rnd() * 80; g.fillStyle = `rgba(${90 + v},${84 + v},${70 + v},0.5)`; g.fillRect(rnd() * W, rnd() * W, 2.5, 2.5); } }, 0.97, 3),
    steps: surface('#8f8b80', 151, (g, W) => { grain(g, W, W, 14, 151, 30, 3); for (let y = 0; y < W; y += W / 8) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, y, W, 5); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, y + 5, W, 6); } }, 0.9, 3),
    detail: null as any, waterNormal: null as any, cloud: null as any,
    bark: surface('#4a3d30', 157, (g, W, rnd) => { for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.3})`; g.fillRect(rnd() * W, 0, 2 + rnd() * 4, W); } grain(g, W, W, 20, 157, 20, 3); }, 0.95, 3, 256),
  };
  { // neutral detail texture (multiplied x2 on terrain)
    const W = 512, [c, g] = canvas(W, W); g.fillStyle = '#808080'; g.fillRect(0, 0, W, W); grain(g, W, W, 46, 163, 6, 7);
    lib.detail = tex(c, false);
  }
  { // water normals
    const W = 256, a = fbm(W, W, 6, 5, 167), b = fbm(W, W, 12, 4, 173), hm = new Float32Array(W * W);
    for (let i = 0; i < hm.length; i++) hm[i] = a[i] * 0.65 + Math.abs(b[i] - 0.5) * 0.7;
    lib.waterNormal = tex(normalFromHeight(hm, W, W, 5), false);
  }
  { // clouds
    const W = 512, [c, g] = canvas(W, W), n = fbm(W, W, 4, 7, 179), d = g.createImageData(W, W);
    for (let i = 0; i < n.length; i++) { const v = Math.max(0, Math.min(1, (n[i] - 0.42) * 4.2)); d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = 255; d.data[i * 4 + 3] = v * 255; }
    g.putImageData(d, 0, 0); lib.cloud = tex(c, true);
  }
  return lib;
}

/** Swiss number plate of the canton of Bern: "BE 123 456" with shield placeholders. */
export function plateTexture(num: number): THREE.CanvasTexture {
  const [c, g] = canvas(256, 56);
  g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 256, 56); g.strokeStyle = '#111'; g.lineWidth = 3; g.strokeRect(2, 2, 252, 52);
  g.fillStyle = '#d52b1e'; g.fillRect(10, 14, 22, 26); g.fillStyle = '#fff'; g.fillRect(19, 18, 4, 18); g.fillRect(12, 25, 18, 4);   // Swiss cross
  g.fillStyle = '#d52b1e'; g.fillRect(224, 14, 22, 26); g.fillStyle = '#f2c500'; g.beginPath(); g.moveTo(224, 34); g.lineTo(240, 14); g.lineTo(246, 14); g.lineTo(246, 20); g.lineTo(230, 40); g.lineTo(224, 40); g.fill();
  g.fillStyle = '#111'; g.font = 'bold 36px Arial, Helvetica, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
  const s = String(num); g.fillText('BE·' + s.slice(0, s.length - 3) + ' ' + s.slice(-3), 128, 30);
  return tex(c, true, false);
}

/** Text label as texture (street signs, stops, speech bubbles). */
export function labelTexture(text: string, opt: { bg?: string; fg?: string; font?: string; pad?: number; border?: string; radius?: number } = {}): { tex: THREE.CanvasTexture; aspect: number } {
  const font = opt.font || 'bold 40px "Helvetica Neue", Arial, sans-serif', pad = opt.pad ?? 18;
  const [m, mg] = canvas(8, 8); mg.font = font; const tw = Math.ceil(mg.measureText(text).width);
  const [c, g] = canvas(tw + pad * 2, 40 + pad * 2);
  g.fillStyle = opt.bg || '#1f4fa3'; g.beginPath(); (g as any).roundRect(0, 0, c.width, c.height, opt.radius ?? 6); g.fill();
  if (opt.border) { g.strokeStyle = opt.border; g.lineWidth = 4; g.beginPath(); (g as any).roundRect(2, 2, c.width - 4, c.height - 4, opt.radius ?? 6); g.stroke(); }
  g.font = font; g.fillStyle = opt.fg || '#fff'; g.textBaseline = 'middle'; g.fillText(text, pad, c.height / 2 + 2);
  void m;
  return { tex: tex(c, true, false), aspect: c.width / c.height };
}
