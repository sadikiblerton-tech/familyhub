// Builds the visible city from the geodata: terrain, river, buildings, roads, bridges, trees and street furniture.
import * as THREE from 'three';
import { Geo, BuildingD, WayD, GNode, hash, mulberry, pip } from './data';
import { TexLib, labelTexture, tex } from './textures';
import { ENV, patchSurface } from './shaders';

const CHUNK = 300;

class Geom {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; col: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, c: number[]) {
    this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.uv.push(u, w); this.col.push(c[0], c[1], c[2]);
  }
  /** Triangle with automatically computed normal; flipped so that it faces up/outwards from `ref` when given. */
  tri(a: number[], b: number[], c: number[], ua: number[], ub: number[], uc: number[], col: number[], up = true) {
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (up && ny < 0) { const t = b; b = c; c = t; const tu = ub; ub = uc; uc = tu; nx = -nx; ny = -ny; nz = -nz; }
    this.v(a[0], a[1], a[2], nx, ny, nz, ua[0], ua[1], col); this.v(b[0], b[1], b[2], nx, ny, nz, ub[0], ub[1], col); this.v(c[0], c[1], c[2], nx, ny, nz, uc[0], uc[1], col);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

export interface Spot { x: number; z: number; name: string; kind: string }
export interface SignalHead { node: GNode; heading: number; lamps: THREE.Mesh[] }

export class City {
  group = new THREE.Group();
  cover!: HTMLCanvasElement;          // 1 px per metre map of the ground, also used by the minimap
  water!: THREE.Mesh;
  foliage!: THREE.MeshStandardMaterial;
  lamps: { x: number; y: number; z: number }[] = [];
  lampGlow!: THREE.Points; lampHeadMat!: THREE.MeshStandardMaterial;
  signals: SignalHead[] = [];
  sigMats!: { off: THREE.Material; r: THREE.Material; y: THREE.Material; g: THREE.Material };
  facadeMats: THREE.MeshStandardMaterial[] = [];
  cafes: Spot[] = []; shops: Spot[] = []; sights: Spot[] = []; fountains: Spot[] = []; tramStops: Spot[] = [];
  landmarks = new Map<string, { x: number; z: number; y: number }>();
  private buckets = new Map<string, Geom>();
  private mats = new Map<string, THREE.Material>();
  private clockCtx?: CanvasRenderingContext2D; private clockTex?: THREE.CanvasTexture; private lastClock = -1;

  constructor(private geo: Geo, private lib: TexLib, private q: { terrainStep: number; shadows: boolean; light?: boolean }) {}

  private bucket(x: number, z: number, mat: string): Geom {
    const k = `${Math.floor(x / CHUNK)}_${Math.floor(z / CHUNK)}|${mat}`;
    let b = this.buckets.get(k); if (!b) this.buckets.set(k, b = new Geom());
    return b;
  }

  build() {
    const lib = this.lib;
    ENV.uDetail.value = lib.detail;
    const F = lib.facades;
    this.mats.set('u0', F[0].upper); this.mats.set('g0', F[0].ground); this.mats.set('u1', F[1].upper); this.mats.set('g1', F[1].ground);
    this.mats.set('u2', F[2].upper); this.mats.set('g2', F[2].ground);
    this.facadeMats = [F[0].upper, F[0].ground, F[1].upper, F[1].ground, F[2].upper, F[2].ground];
    this.mats.set('stone', lib.stone); this.mats.set('plaster', lib.plaster); this.mats.set('concrete', lib.concrete);
    this.mats.set('roof', patchSurface(lib.roof, { snow: 1 })); this.mats.set('roofFlat', patchSurface(lib.roofFlat, { snow: 1, puddles: true }));
    this.mats.set('roofMetal', patchSurface(lib.roofMetal, { snow: 0.8 }));
    this.mats.set('deck', patchSurface(lib.asphalt.clone(), { puddles: true, snow: 0.45 }));
    this.mats.set('deckSide', lib.concrete);
    this.buildCover();
    // light mode: the visible city comes from streamed photogrammetry, so only the data the game logic needs is built
    const light = !!this.q.light;
    if (!light) this.buildTerrain();
    this.buildWater();
    if (!light) {
      for (const b of this.geo.w.buildings) if (!b.hp) this.building(b, false);
      for (const b of this.geo.w.parts) this.building(b, true);
      this.buildRoads();
    }
    for (const [k, g] of this.buckets) {
      if (!g.pos.length) continue;
      const mk = k.split('|')[1];
      const m = new THREE.Mesh(g.build(), this.mats.get(mk)!);
      m.castShadow = this.q.shadows; m.receiveShadow = true;
      if (mk.startsWith('rd')) { m.castShadow = false; m.renderOrder = mk === 'rdMark' || mk === 'rdRail' ? 3 : mk === 'rdSide' || mk === 'rdFoot' || mk === 'rdGravel' || mk === 'rdSteps' ? 1 : 2; }
      this.group.add(m);
    }
    this.buckets.clear();
    if (light) this.foliage = new THREE.MeshStandardMaterial(); else this.buildTrees();
    this.buildFurniture();
    this.findLandmarks();
  }

  // ------------------------------------------------------------------ ground cover map
  private buildCover() {
    const g0 = this.geo, W = Math.round(g0.xMax - g0.xMin), H = Math.round(g0.zMax - g0.zMin);
    const c = document.createElement('canvas'); c.width = W; c.height = H; this.cover = c;
    const g = c.getContext('2d')!;
    g.fillStyle = '#6a7a4c'; g.fillRect(0, 0, W, H);
    g.setTransform(1, 0, 0, 1, -g0.xMin, -g0.zMin);
    const path = (r: number[]) => { g.beginPath(); g.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) g.lineTo(r[i], r[i + 1]); g.closePath(); };
    // paved halo around buildings
    g.lineJoin = 'round'; g.strokeStyle = '#8f8b82'; g.fillStyle = '#8f8b82'; g.lineWidth = 16;
    for (const b of g0.w.buildings) { path(b.p); g.stroke(); g.fill(); }
    for (const a of g0.w.areas) {
      path(a.p);
      g.fillStyle = a.k === 'wood' ? '#4f6a3c' : a.k === 'park' || a.k === 'grass' ? '#6f8a4a' : a.k === 'pitch' ? '#5f9650' : a.k === 'plaza' ? '#8a857b' : a.k === 'parking' ? '#55565a' : a.k === 'pool' ? '#4aa0c0' : '#777';
      g.fill();
    }
    g.lineCap = 'round';
    const order = ['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'service', 'living_street', 'residential', 'unclassified', 'tertiary', 'tertiary_link', 'secondary', 'secondary_link', 'primary', 'primary_link'];
    for (const kind of order) for (const w of g0.w.ways) {
      if (w.k !== kind || w.br) continue;
      const car = !['footway', 'path', 'steps', 'cycleway', 'pedestrian'].includes(kind);
      g.beginPath(); g.moveTo(w.p[0], w.p[1]); for (let i = 3; i < w.p.length; i += 3) g.lineTo(w.p[i], w.p[i + 1]);
      if (car && !w.cb && kind !== 'service') { g.strokeStyle = '#98958e'; g.lineWidth = w.w + 4; g.stroke(); }
      g.strokeStyle = w.cb ? '#7d7970' : car ? '#46474a' : '#9a968c'; g.lineWidth = w.w; g.stroke();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    // subtle large-scale variation
    const d = g.getImageData(0, 0, W, H), rnd = mulberry(5);
    for (let i = 0; i < d.data.length; i += 4) { const v = (rnd() - 0.5) * 10; d.data[i] += v; d.data[i + 1] += v; d.data[i + 2] += v; }
    g.putImageData(d, 0, 0);
  }

  private buildTerrain() {
    const geo = this.geo, s = this.q.terrainStep, W = geo.xMax - geo.xMin, H = geo.zMax - geo.zMin;
    const coverTex = tex(this.cover, true, false); coverTex.anisotropy = 16;
    const mat = patchSurface(new THREE.MeshStandardMaterial({ map: coverTex, roughness: 0.96 }), { detail: true, snow: 1, puddles: false });
    this.mats.set('terrain', mat);
    const T = 128;
    const hAt = (i: number, j: number) => geo.heights[Math.min(geo.gh - 1, Math.max(0, j)) * geo.gw + Math.min(geo.gw - 1, Math.max(0, i))] * 0.01;
    for (let tj = 0; tj < geo.gh - 1; tj += T) for (let ti = 0; ti < geo.gw - 1; ti += T) {
      const i1 = Math.min(geo.gw - 1, ti + T), j1 = Math.min(geo.gh - 1, tj + T);
      const nx = Math.floor((i1 - ti) / s) + 1, nz = Math.floor((j1 - tj) / s) + 1;
      const pos = new Float32Array(nx * nz * 3), nrm = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
      for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) {
        const i = Math.min(i1, ti + a * s), j = Math.min(j1, tj + b * s), o = b * nx + a;
        const x = geo.xMin + (i + 0.5) * geo.cell, z = geo.zMin + (j + 0.5) * geo.cell;
        pos[o * 3] = x; pos[o * 3 + 1] = hAt(i, j); pos[o * 3 + 2] = z;
        const dx = hAt(i + 1, j) - hAt(i - 1, j), dz = hAt(i, j + 1) - hAt(i, j - 1), l = Math.hypot(dx, 2 * geo.cell, dz);
        nrm[o * 3] = -dx / l; nrm[o * 3 + 1] = 2 * geo.cell / l; nrm[o * 3 + 2] = -dz / l;
        uv[o * 2] = (x - geo.xMin) / W; uv[o * 2 + 1] = 1 - (z - geo.zMin) / H;
      }
      const idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let k = 0;
      for (let b = 0; b < nz - 1; b++) for (let a = 0; a < nx - 1; a++) {
        const o = b * nx + a; idx[k++] = o; idx[k++] = o + nx; idx[k++] = o + 1; idx[k++] = o + 1; idx[k++] = o + nx; idx[k++] = o + nx + 1;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; this.group.add(m);
    }
  }

  private buildWater() {
    const geo = this.geo, gw = geo.gw, gh = geo.gh, L = geo.level;
    const vid = new Map<number, number>(), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const lv = (i: number, j: number) => (i < 0 || j < 0 || i >= gw || j >= gh) ? 0 : L[j * gw + i] * 0.01;
    const vert = (i: number, j: number, fallback: number) => {
      const k = j * (gw + 1) + i; let id = vid.get(k);
      if (id === undefined) {
        let s = 0, n = 0;
        for (let dj = -2; dj < 2; dj++) for (let di = -2; di < 2; di++) { const v = lv(i + di, j + dj); if (v > 0) { s += v; n++; } }
        id = pos.length / 3; vid.set(k, id);
        const x = geo.xMin + i * geo.cell, z = geo.zMin + j * geo.cell;
        pos.push(x, n ? s / n : fallback, z); uv.push(x / 24, z / 24);
      }
      return id;
    };
    for (let j = 0; j < gh; j += 2) for (let i = 0; i < gw; i += 2) {
      let s = 0, n = 0;
      for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) { const v = lv(i + di, j + dj); if (v > 0) { s += v; n++; } }
      if (!n) continue;
      const f = s / n, a = vert(i, j, f), b = vert(i + 2, j, f), c = vert(i, j + 2, f), d = vert(i + 2, j + 2, f);
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2f8a80, roughness: 0.06, metalness: 0.0, normalMap: this.lib.waterNormal, normalScale: new THREE.Vector2(0.55, 0.55),
      transparent: true, opacity: 0.86, envMapIntensity: 1.4,
    });
    this.water = new THREE.Mesh(g, mat); this.water.receiveShadow = true; this.water.renderOrder = 4;
    this.group.add(this.water);
  }

  // ------------------------------------------------------------------ buildings
  private ring(flat: number[], ccw: boolean): number[][] {
    const r: number[][] = []; for (let i = 0; i < flat.length; i += 2) r.push([flat[i], flat[i + 1]]);
    let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
    if ((a > 0) !== ccw) r.reverse();
    return r;
  }

  private tint(b: BuildingD, isPart: boolean): number[] {
    const h = hash(b.c[0] * 13.7 + b.c[1] * 7.3);
    if (b.col) { try { const c = new THREE.Color(b.col); return [Math.min(1.25, c.r * 1.5 + 0.1), Math.min(1.25, c.g * 1.5 + 0.1), Math.min(1.25, c.b * 1.5 + 0.1)]; } catch { /* ignore */ } }
    if (b.s === 0 || isPart) { const v = 0.86 + h * 0.22, w = hash(h * 91.1); return [v * (1 + w * 0.05), v, v * (0.95 + w * 0.05)]; }
    if (b.s === 2) {
      const pal = [[1.05, 1.03, 0.98], [1.06, 1.0, 0.86], [1.0, 0.93, 0.86], [0.92, 0.98, 0.92], [0.95, 0.95, 0.98], [1.08, 0.96, 0.9], [0.88, 0.88, 0.86]];
      return pal[Math.floor(h * pal.length) % pal.length];
    }
    const v = 0.8 + h * 0.3; return [v, v, v * 1.02];
  }

  private walls(b: BuildingD, ring: number[][], y0: number | null, yTop: number, isPart: boolean, col: number[]) {
    const geo = this.geo, n = ring.length, cx = b.c[0], cz = b.c[1];
    const plainKey = b.s === 1 ? 'concrete' : b.s === 2 ? 'plaster' : 'stone';
    const windows = !b.lm && !(isPart && (b.mh || 0) > 0) && (yTop - b.gm) > 5.6 && b.k !== 'roof';
    const yG = b.gm + 4;
    const nF = Math.max(1, Math.round((yTop - yG) / 3.2));
    for (let i = 0; i < n; i++) {
      const p0 = ring[i], p1 = ring[(i + 1) % n];
      const dx = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const nx = dz / len, nz = -dx / len;
      const b0 = y0 !== null ? y0 : geo.ground(p0[0], p0[1]) - 0.5, b1 = y0 !== null ? y0 : geo.ground(p1[0], p1[1]) - 0.5;
      const quad = (key: string, ya0: number, ya1: number, yb: number, u0: number, u1: number, v0: number, v1: number) => {
        const g = this.bucket(cx, cz, key);
        g.v(p1[0], ya1, p1[1], nx, 0, nz, u1, v0, col); g.v(p0[0], ya0, p0[1], nx, 0, nz, u0, v0, col); g.v(p0[0], yb, p0[1], nx, 0, nz, u0, v1, col);
        g.v(p1[0], ya1, p1[1], nx, 0, nz, u1, v0, col); g.v(p0[0], yb, p0[1], nx, 0, nz, u0, v1, col); g.v(p1[0], yb, p1[1], nx, 0, nz, u1, v1, col);
      };
      if (!windows || len < 1.7) {
        const uo = hash(i * 3.1 + cx);
        quad(plainKey, b0, b1, yTop, uo, uo + len / 6.4, b0 / 6.4, yTop / 6.4);
      } else {
        const uo = Math.floor(hash(i * 5.3 + cz) * 4) / 4;
        const nb = Math.max(1, Math.round(len / 3.2)), ng = Math.max(1, Math.round(len / 3.6));
        quad('g' + b.s, b0, b1, yG, uo, uo + ng / 4, 0, 1);
        quad('u' + b.s, yG, yG, yTop, uo, uo + nb / 4, 0, nF / 4);
      }
    }
  }

  private building(b: BuildingD, isPart: boolean) {
    if (b.k === 'roof' && !isPart) { this.canopy(b); return; }
    const ring = this.ring(b.p, true), col = this.tint(b, isPart);
    const base = b.gm + (b.mh || 0), top = b.gm + b.h;
    if (top > base + 0.05) {
      this.walls(b, ring, (b.mh || 0) > 0 ? base : null, top, isPart, col);
      if (b.holes) for (const h of b.holes) this.walls(b, this.ring(h, false), null, top, isPart, col);
    }
    this.roofOf(b, ring, top);
  }

  private canopy(b: BuildingD) {
    const ring = this.ring(b.p, true), y = b.gm + Math.max(3.2, b.h), g = this.bucket(b.c[0], b.c[1], 'roofMetal'), col = [0.55, 0.57, 0.6];
    const tris = THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(p[0], p[1])), []);
    for (const t of tris) {
      const a = ring[t[0]], c = ring[t[1]], d = ring[t[2]];
      g.tri([a[0], y, a[1]], [c[0], y, c[1]], [d[0], y, d[1]], [0, 0], [0, 0], [0, 0], col, true);
      g.tri([a[0], y - 0.3, a[1]], [d[0], y - 0.3, d[1]], [c[0], y - 0.3, c[1]], [0, 0], [0, 0], [0, 0], col, false);
    }
  }

  private roofOf(b: BuildingD, ring: number[][], y: number) {
    const n = ring.length, cx = b.c[0], cz = b.c[1];
    const hv = hash(cx * 3.3 + cz * 1.7);
    let matKey = 'roof', col = [0.82 + hv * 0.3, 0.8 + hv * 0.28, 0.8 + hv * 0.26];
    if (b.rcol) { try { const c = new THREE.Color(b.rcol); col = [c.r, c.g, c.b]; matKey = 'roofMetal'; } catch { /* keep */ } }
    let shape = b.rs;
    const rh = b.rh;
    if (rh < 0.3 || shape === 'flat') shape = 'flat';
    else if (shape === 'dome' || shape === 'onion' || shape === 'round') shape = 'dome';
    else if (shape === 'pyramidal' || shape === 'cone') shape = 'pyramidal';
    else shape = 'pitched';
    if (shape === 'pitched' && (b.holes || n > 14 || b.a > 1100)) shape = 'ring';
    if (shape === 'flat' && matKey === 'roof') matKey = 'roofFlat';
    const g = this.bucket(cx, cz, matKey);
    const uvp = (p: number[]) => [p[0] / 5, p[2] / 5];
    const P = (p: number[], h: number) => [p[0], y + h, p[1]];
    const cap = (r: number[][], h: number, holes: number[][][] = []) => {
      const all = r.concat(...holes);
      const tris = THREE.ShapeUtils.triangulateShape(r.map(p => new THREE.Vector2(p[0], p[1])), holes.map(hh => hh.map(p => new THREE.Vector2(p[0], p[1]))));
      for (const t of tris) { const a = P(all[t[0]], h), c = P(all[t[1]], h), d = P(all[t[2]], h); g.tri(a, c, d, uvp(a), uvp(c), uvp(d), col, true); }
    };
    const slope = (a: number[], c: number[], d: number[], e?: number[]) => {
      // uv: u along eave, v up the slope
      const len = Math.hypot(c[0] - a[0], c[2] - a[2]) / 4, up = Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2]) / 4;
      if (e) { g.tri(a, c, d, [0, 0], [len, 0], [len, up], col, true); g.tri(a, d, e, [0, 0], [len, up], [0, up], col, true); }
      else g.tri(a, c, d, [0, 0], [len, 0], [len / 2, up], col, true);
    };
    if (shape === 'flat') {
      const holes = (b.holes || []).map(h => this.ring(h, false));
      cap(ring, 0, holes);
      if (b.s === 1 && !b.lm && b.h > 4 && !b.mh) { // parapet
        const gp = this.bucket(cx, cz, 'concrete'), pc = [0.8, 0.8, 0.8];
        for (let i = 0; i < n; i++) { const p0 = ring[i], p1 = ring[(i + 1) % n], dx = p1[0] - p0[0], dz = p1[1] - p0[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
          gp.v(p0[0], y, p0[1], nx, 0, nz, 0, 0, pc); gp.v(p1[0], y, p1[1], nx, 0, nz, 1, 0, pc); gp.v(p1[0], y + 0.5, p1[1], nx, 0, nz, 1, 0.1, pc);
          gp.v(p0[0], y, p0[1], nx, 0, nz, 0, 0, pc); gp.v(p1[0], y + 0.5, p1[1], nx, 0, nz, 1, 0.1, pc); gp.v(p0[0], y + 0.5, p0[1], nx, 0, nz, 0, 0.1, pc); }
      }
      return;
    }
    if (shape === 'pyramidal') {
      const apex = [cx, y + rh, cz];
      for (let i = 0; i < n; i++) slope(P(ring[i], 0), P(ring[(i + 1) % n], 0), apex);
      return;
    }
    if (shape === 'dome') {
      const K = 6; let prev = ring.map(p => P(p, 0));
      for (let k = 1; k <= K; k++) {
        const a = k / K * Math.PI / 2, s = Math.cos(a), h = rh * Math.sin(a);
        const cur = ring.map(p => [cx + (p[0] - cx) * s, y + h, cz + (p[1] - cz) * s]);
        for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (k < K) slope(prev[i], prev[j], cur[j], cur[i]); else slope(prev[i], prev[j], [cx, y + rh, cz]); }
        prev = cur;
      }
      return;
    }
    if (shape === 'ring') {
      const d = Math.min(4.5, Math.sqrt(b.a) * 0.22), inner: number[][] = [];
      for (let i = 0; i < n; i++) {
        const p = ring[i], a = ring[(i + n - 1) % n], c = ring[(i + 1) % n];
        let e1x = p[0] - a[0], e1z = p[1] - a[1], e2x = c[0] - p[0], e2z = c[1] - p[1];
        const l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1; e1x /= l1; e1z /= l1; e2x /= l2; e2z /= l2;
        let mx = -(e1z + e2z), mz = (e1x + e2x); const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
        const cosH = Math.max(0.4, mx * -e1z + mz * e1x);
        inner.push([p[0] + mx * d / cosH, p[1] + mz * d / cosH]);
      }
      // inward check: if the first inset point left the polygon the ring was mis-oriented, flip
      if (!pip(inner[0][0], inner[0][1], b.p)) for (let i = 0; i < n; i++) { inner[i][0] = ring[i][0] * 2 - inner[i][0]; inner[i][1] = ring[i][1] * 2 - inner[i][1]; }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; slope(P(ring[i], 0), P(ring[j], 0), P(inner[j], rh), P(inner[i], rh)); }
      const holes = (b.holes || []).map(h => this.ring(h, false));
      try { cap(inner, rh, holes); } catch { /* degenerate inset */ }
      return;
    }
    // hipped roof along the long axis
    let sxx = 0, szz = 0, sxz = 0;
    for (const p of ring) { sxx += (p[0] - cx) ** 2; szz += (p[1] - cz) ** 2; sxz += (p[0] - cx) * (p[1] - cz); }
    const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), ax = Math.cos(ang), az = Math.sin(ang);
    let lo = 1e9, hi = -1e9, plo = 1e9, phi = -1e9;
    for (const p of ring) { const t = (p[0] - cx) * ax + (p[1] - cz) * az, s = -(p[0] - cx) * az + (p[1] - cz) * ax; lo = Math.min(lo, t); hi = Math.max(hi, t); plo = Math.min(plo, s); phi = Math.max(phi, s); }
    const halfW = (phi - plo) / 2, mid = (lo + hi) / 2, pm = (plo + phi) / 2, half = (hi - lo) / 2;
    const inset = Math.max(0, half - Math.min(half, halfW * 0.35));
    const R = (t: number) => [cx + ax * (mid + t) - az * pm, y + rh, cz + az * (mid + t) + ax * pm];
    const R1 = R(-inset), R2 = R(inset);
    const side = ring.map(p => ((p[0] - cx) * ax + (p[1] - cz) * az) < mid ? 0 : 1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = P(ring[i], 0), c = P(ring[j], 0);
      if (side[i] === side[j]) slope(a, c, side[i] ? R2 : R1);
      else slope(a, c, side[j] ? R2 : R1, side[i] ? R2 : R1);
    }
  }

  // ------------------------------------------------------------------ roads
  private strip(w: WayD, l0: number, l1: number, matKey: string, yOff: number, uScale: number, vScale: number, cross = 2) {
    const geo = this.geo, P = w.p, col = [1, 1, 1];
    // resample
    const st: number[][] = [];  // x, z, yDeck, dist
    let dist = 0;
    for (let i = 0; i + 5 < P.length; i += 3) {
      const ax = P[i], az = P[i + 1], ay = P[i + 2], bx = P[i + 3], bz = P[i + 4], by = P[i + 5], len = Math.hypot(bx - ax, bz - az);
      const nseg = Math.max(1, Math.ceil(len / 3));
      for (let k = (i === 0 ? 0 : 1); k <= nseg; k++) { const t = k / nseg; st.push([ax + (bx - ax) * t, az + (bz - az) * t, ay + (by - ay) * t, dist + len * t]); }
      dist += len;
    }
    if (st.length < 2) return;
    let prev: number[][] | null = null, pd = 0;
    for (let i = 0; i < st.length; i++) {
      const a = st[Math.max(0, i - 1)], b = st[Math.min(st.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const row: number[][] = [];
      for (let c = 0; c <= cross; c++) {
        const lat = l0 + (l1 - l0) * c / cross, x = st[i][0] - dz * lat, z = st[i][1] + dx * lat;
        const y = (w.br ? st[i][2] : geo.ground(x, z)) + yOff;
        row.push([x, y, z]);
      }
      if (prev) {
        const g = this.bucket(st[i][0], st[i][1], matKey);
        for (let c = 0; c < cross; c++) {
          const u0 = (c / cross) * uScale, u1 = ((c + 1) / cross) * uScale, v0 = pd * vScale, v1 = st[i][3] * vScale;
          g.tri(prev[c], prev[c + 1], row[c + 1], [u0, v0], [u1, v0], [u1, v1], col, true);
          g.tri(prev[c], row[c + 1], row[c], [u0, v0], [u1, v1], [u0, v1], col, true);
        }
      }
      prev = row; pd = st[i][3];
    }
  }

  private deckMesh(w: WayD, hw: number, thick: number, rail: boolean) {
    const geo = this.geo, P = w.p, col = [1, 1, 1], sc = [0.78, 0.77, 0.74];
    for (let i = 0; i + 5 < P.length; i += 3) {
      const ax = P[i], az = P[i + 1], ay = P[i + 2] - 0.04, bx = P[i + 3], bz = P[i + 4], by = P[i + 5] - 0.04, len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len, px = -dz * hw, pz = dx * hw;
      const A = [[ax - px, ay, az - pz], [ax + px, ay, az + pz]], B = [[bx - px, by, bz - pz], [bx + px, by, bz + pz]];
      const gs = this.bucket(ax, az, 'deckSide');
      const low = (p: number[]) => [p[0], p[1] - thick, p[2]];
      gs.tri(low(A[0]), low(B[0]), low(B[1]), [0, 0], [1, 0], [1, 1], sc, false); gs.tri(low(A[0]), low(B[1]), low(A[1]), [0, 0], [1, 1], [0, 1], sc, false);
      for (const s of [0, 1]) {
        const a = A[s], b = B[s], top = rail ? 1.1 : 0;
        const q = (p0: number[], p1: number[], p2: number[], p3: number[]) => { gs.tri(p0, p1, p2, [0, 0], [len / 6, 0], [len / 6, 0.3], sc, false); gs.tri(p0, p2, p3, [0, 0], [len / 6, 0.3], [0, 0.3], sc, false); gs.tri(p0, p2, p1, [0, 0], [len / 6, 0.3], [len / 6, 0], sc, false); gs.tri(p0, p3, p2, [0, 0], [0, 0.3], [len / 6, 0.3], sc, false); };
        q(low(a), low(b), [b[0], b[1] + top, b[2]], [a[0], a[1] + top, a[2]]);
      }
      // piers
      const np = Math.floor(len / 30);
      for (let k = 1; k <= np; k++) {
        const t = k / (np + 1), x = ax + (bx - ax) * t, z = az + (bz - az) * t, yT = ay + (by - ay) * t - thick, yB = geo.ground(x, z) - 1;
        if (yT - yB < 5) continue;
        const w2 = hw * 0.8, d2 = 1.4, c = [[x - px / hw * w2 - dx * d2, z - pz / hw * w2 - dz * d2], [x + px / hw * w2 - dx * d2, z + pz / hw * w2 - dz * d2], [x + px / hw * w2 + dx * d2, z + pz / hw * w2 + dz * d2], [x - px / hw * w2 + dx * d2, z - pz / hw * w2 + dz * d2]];
        for (let e = 0; e < 4; e++) { const p = c[e], q2 = c[(e + 1) % 4];
          gs.tri([p[0], yB, p[1]], [q2[0], yB, q2[1]], [q2[0], yT, q2[1]], [0, 0], [1, 0], [1, 3], sc, false); gs.tri([p[0], yB, p[1]], [q2[0], yT, q2[1]], [p[0], yT, p[1]], [0, 0], [1, 3], [0, 3], sc, false);
          gs.tri([p[0], yB, p[1]], [q2[0], yT, q2[1]], [q2[0], yB, q2[1]], [0, 0], [1, 3], [1, 0], sc, false); gs.tri([p[0], yB, p[1]], [p[0], yT, p[1]], [q2[0], yT, q2[1]], [0, 0], [0, 3], [1, 3], sc, false); }
      }
    }
    this.strip(w, -hw, hw, 'deck', -0.04, hw / 2, 0.25, 2);
    void col;
  }

  private buildRoads() {
    const L = this.lib;
    const road = (m: THREE.MeshStandardMaterial, o: { puddles?: boolean; snow?: number }) => {
      const c = patchSurface(m.clone(), { puddles: o.puddles ?? true, snow: o.snow ?? 0.5 });
      c.depthWrite = false; c.polygonOffset = true; c.polygonOffsetFactor = -2; c.polygonOffsetUnits = -2;
      return c;
    };
    this.mats.set('rdAsphalt', road(L.asphalt, {})); this.mats.set('rdLine', road(L.asphaltLine, {})); this.mats.set('rdCobble', road(L.cobble, {}));
    this.mats.set('rdFoot', road(L.paving, { snow: 0.8 })); this.mats.set('rdSide', road(L.paving, { snow: 0.8 })); this.mats.set('rdGravel', road(L.gravel, { snow: 0.9 }));
    this.mats.set('rdSteps', road(L.steps, { snow: 0.7, puddles: false }));
    const mark = new THREE.MeshStandardMaterial({ color: 0xe2bd10, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const railM = new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.35, metalness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.mats.set('rdMark', mark); this.mats.set('rdRail', railM);
    const CAR = new Set(['primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street', 'service']);
    for (const w of this.geo.w.ways) {
      const k = w.k, hw = w.w / 2, cross = Math.max(2, Math.ceil(w.w / 3));
      if (k === 'tram') {
        if (w.br) this.deckMesh(w, 2.4, 0.6, false);
        this.strip(w, -0.55, -0.45, 'rdRail', 0.1, 1, 1, 1); this.strip(w, 0.45, 0.55, 'rdRail', 0.1, 1, 1, 1);
        continue;
      }
      if (k === 'rail' || k === 'narrow_gauge') {
        if (w.br) this.deckMesh(w, 2.6, 1.0, true); else this.strip(w, -1.7, 1.7, 'rdGravel', 0.05, 1, 0.3, 2);
        this.strip(w, -0.77, -0.67, 'rdRail', 0.14, 1, 1, 1); this.strip(w, 0.67, 0.77, 'rdRail', 0.14, 1, 1, 1);
        continue;
      }
      if (w.br) { this.deckMesh(w, CAR.has(k) && k !== 'service' ? hw + 2.6 : Math.max(1.6, hw + 0.5), CAR.has(k) ? 1.3 : 0.5, true); continue; }
      if (CAR.has(k)) {
        const main = k === 'primary' || k === 'secondary' || k === 'tertiary';
        if (w.cb) this.strip(w, -hw, hw, 'rdCobble', 0.07, w.w / 4, 0.25, cross);
        else if (main && !w.ow && w.w >= 6) this.strip(w, -hw, hw, 'rdLine', 0.08, 1, 1 / 9, cross);
        else this.strip(w, -hw, hw, 'rdAsphalt', 0.07, w.w / 5, 0.2, cross);
        if (!w.cb && k !== 'service' && k !== 'living_street' && !w.pa) {
          this.strip(w, hw, hw + 1.9, 'rdSide', 0.06, 1, 0.5, 1); this.strip(w, -hw - 1.9, -hw, 'rdSide', 0.06, 1, 0.5, 1);
        }
      } else if (k === 'pedestrian') this.strip(w, -hw, hw, 'rdCobble', 0.065, w.w / 4, 0.25, cross);
      else if (k === 'steps') this.strip(w, -hw, hw, 'rdSteps', 0.06, 1, 1 / 2.4, 1);
      else if (k === 'path') this.strip(w, -hw, hw, 'rdGravel', 0.055, 1, 0.3, 1);
      else this.strip(w, -hw, hw, w.cb ? 'rdCobble' : 'rdFoot', 0.055, w.cb ? w.w / 4 : 1, w.cb ? 0.25 : 0.5, 1);
    }
    // Swiss pedestrian crossings are yellow
    for (const n of this.geo.car.list) {
      if (!n.crossing || !n.e.length) continue;
      const e = n.e[0]; if (e.way.br) continue;
      const dx = (e.b.x - n.x) / e.len, dz = (e.b.z - n.z) / e.len, hw = e.way.w / 2, g = this.bucket(n.x, n.z, 'rdMark');
      for (let s = -hw + 0.4; s < hw - 0.4; s += 1.0) {
        const q = (a: number, l: number) => { const x = n.x + dx * a - dz * (s + l), z = n.z + dz * a + dx * (s + l); return [x, this.geo.ground(x, z) + 0.09, z]; };
        const a = q(-1.6, 0), b = q(1.6, 0), c = q(1.6, 0.5), d = q(-1.6, 0.5);
        g.tri(a, b, c, [0, 0], [1, 0], [1, 1], [1, 1, 1], true); g.tri(a, c, d, [0, 0], [1, 1], [0, 1], [1, 1, 1], true);
      }
    }
  }

  // ------------------------------------------------------------------ vegetation
  private buildTrees() {
    const geo = this.geo, rnd = mulberry(99), pts: number[][] = [];
    const ok = (x: number, z: number) => geo.inBounds(x, z, 4) && !geo.water(x, z) && !geo.blocked(x, z);
    for (const p of geo.w.points.tree || []) if (ok(p[0], p[1])) pts.push([p[0], p[1], 0.8 + rnd() * 0.5]);
    for (const a of geo.w.areas) {
      if (a.k !== 'wood' && a.k !== 'park') continue;
      let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      for (let i = 0; i < a.p.length; i += 2) { minX = Math.min(minX, a.p[i]); maxX = Math.max(maxX, a.p[i]); minZ = Math.min(minZ, a.p[i + 1]); maxZ = Math.max(maxZ, a.p[i + 1]); }
      const count = Math.min(900, (maxX - minX) * (maxZ - minZ) / (a.k === 'wood' ? 70 : 600));
      for (let i = 0; i < count; i++) { const x = minX + rnd() * (maxX - minX), z = minZ + rnd() * (maxZ - minZ); if (pip(x, z, a.p) && ok(x, z)) pts.push([x, z, (a.k === 'wood' ? 0.9 : 0.8) + rnd() * 0.7]); }
    }
    // the steep, wooded Aare slopes are not mapped as forest everywhere: plant where the terrain is steep and unbuilt
    for (let i = 0; i < 5200; i++) {
      const x = geo.xMin + rnd() * (geo.xMax - geo.xMin), z = geo.zMin + rnd() * (geo.zMax - geo.zMin);
      const s = Math.hypot(geo.ground(x + 3, z) - geo.ground(x - 3, z), geo.ground(x, z + 3) - geo.ground(x, z - 3)) / 6;
      if (s > 0.38 && s < 1.6 && ok(x, z) && !geo.nearest(geo.foot, x, z, 5)) pts.push([x, z, 0.8 + rnd() * 0.6]);
    }
    const trunkG = new THREE.CylinderGeometry(0.16, 0.26, 1, 6); trunkG.translate(0, 0.5, 0);
    const blobs: THREE.BufferGeometry[] = [];
    const mk = (r: number, x: number, y: number, z: number) => { const g = new THREE.IcosahedronGeometry(r, 1); g.translate(x, y, z); return g; };
    blobs.push(mk(2.1, 0, 5.2, 0), mk(1.6, 1.2, 4.4, 0.5), mk(1.5, -1.0, 4.5, -0.7), mk(1.3, 0.2, 6.6, 0.3));
    const merged = mergeGeoms(blobs);
    // fake ambient occlusion: darker below
    const pos = merged.getAttribute('position'), cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { const v = 0.55 + 0.45 * Math.min(1, Math.max(0, (pos.getY(i) - 3) / 4)); cols[i * 3] = cols[i * 3 + 1] = cols[i * 3 + 2] = v; }
    merged.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.foliage = new THREE.MeshStandardMaterial({ color: 0x4f7a35, roughness: 0.9, vertexColors: true, flatShading: false });
    const trunks = new THREE.InstancedMesh(trunkG, this.lib.bark, pts.length), leaves = new THREE.InstancedMesh(merged, this.foliage, pts.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    pts.forEach((t, i) => {
      const y = geo.ground(t[0], t[1]) - 0.2, sc = t[2];
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      p.set(t[0], y, t[1]); s.set(sc, 3.6 * sc, sc); m.compose(p, q, s); trunks.setMatrixAt(i, m);
      s.set(sc * (0.9 + rnd() * 0.3), sc * (0.9 + rnd() * 0.25), sc * (0.9 + rnd() * 0.3)); m.compose(p, q, s); leaves.setMatrixAt(i, m);
      const v = 0.75 + rnd() * 0.5; c.setRGB(v * (0.9 + rnd() * 0.2), v, v * (0.85 + rnd() * 0.2)); leaves.setColorAt(i, c);
      geo.addCircle(t[0], t[1], 0.3 * sc);
    });
    trunks.castShadow = leaves.castShadow = this.q.shadows; leaves.receiveShadow = true;
    trunks.frustumCulled = leaves.frustumCulled = false;
    this.group.add(trunks, leaves);
  }

  // ------------------------------------------------------------------ street furniture
  streetPoint(x: number, z: number, pull = 0.85): [number, number] {
    const n = this.geo.nearest(this.geo.foot, x, z, 45);
    if (!n) return [x, z];
    let px = x + (n.x - x) * pull, pz = z + (n.z - z) * pull;
    if (this.geo.blocked(px, pz)) { px = n.x; pz = n.z; }
    return [px, pz];
  }

  private buildFurniture() {
    const geo = this.geo, rnd = mulberry(7), P = geo.w.points;
    const spots = (src: any[][] | undefined, kind: string, out: Spot[]) => { for (const p of src || []) { const [x, z] = this.streetPoint(p[0], p[1]); out.push({ x, z, name: p[2], kind: p[3] || kind }); } };
    spots(P.food, 'food', this.cafes); spots(P.shop, 'shop', this.shops); spots(P.sight, 'sight', this.sights);
    for (const p of P.fountain || []) this.fountains.push({ x: p[0], z: p[1], name: p[2], kind: 'fountain' });
    for (const p of P.tramstop || []) this.tramStops.push({ x: p[0], z: p[1], name: p[2], kind: 'tram' });

    // street lamps
    const lampPos: number[][] = [];
    for (const w of geo.w.ways) {
      if (!['primary', 'secondary', 'tertiary', 'residential', 'living_street', 'pedestrian', 'unclassified'].includes(w.k)) continue;
      let acc = 14 + rnd() * 10, side = rnd() < 0.5 ? 1 : -1;
      for (let i = 0; i + 5 < w.p.length; i += 3) {
        const ax = w.p[i], az = w.p[i + 1], bx = w.p[i + 3], bz = w.p[i + 4], len = Math.hypot(bx - ax, bz - az); if (len < 0.1) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        while (acc < len) {
          const off = (w.w / 2 + (w.br ? 2.2 : 0.7)) * side, x = ax + dx * acc - dz * off, z = az + dz * acc + dx * off;
          const y = w.br ? w.p[i + 2] + (w.p[i + 5] - w.p[i + 2]) * acc / len : geo.ground(x, z);
          if (geo.inBounds(x, z, 3) && !geo.blocked(x, z) && !(geo.water(x, z) && !w.br)) lampPos.push([x, y, z, Math.atan2(-dz * side, dx * side)]);
          acc += 34; side = -side;
        }
        acc -= len;
      }
    }
    const poleG = new THREE.CylinderGeometry(0.06, 0.09, 5.2, 6); poleG.translate(0, 2.6, 0);
    const headG = new THREE.BoxGeometry(0.5, 0.12, 0.26); headG.translate(0.3, 5.2, 0);
    const poleM = new THREE.MeshStandardMaterial({ color: 0x2c3033, roughness: 0.6, metalness: 0.6 });
    this.lampHeadMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffd9a0, emissiveIntensity: 0 });
    const poles = new THREE.InstancedMesh(poleG, poleM, lampPos.length), heads = new THREE.InstancedMesh(headG, this.lampHeadMat, lampPos.length);
    const m = new THREE.Matrix4(), glow: number[] = [];
    lampPos.forEach((l, i) => {
      m.makeRotationY(-l[3] + Math.PI / 2); m.setPosition(l[0], l[1], l[2]); poles.setMatrixAt(i, m); heads.setMatrixAt(i, m);
      this.lamps.push({ x: l[0], y: l[1] + 5.1, z: l[2] }); glow.push(l[0], l[1] + 5.05, l[2]);
      geo.addCircle(l[0], l[2], 0.12);
    });
    poles.frustumCulled = heads.frustumCulled = false; this.group.add(poles, heads);
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(glow, 3));
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const g2 = gc.getContext('2d')!;
    const gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,225,170,1)'); gr.addColorStop(0.25, 'rgba(255,200,120,0.5)'); gr.addColorStop(1, 'rgba(255,180,90,0)');
    g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
    this.lampGlow = new THREE.Points(gg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(gc), size: 3.2, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    this.lampGlow.frustumCulled = false; this.group.add(this.lampGlow);

    // benches
    const benchG = mergeGeoms([box(1.6, 0.08, 0.45, 0, 0.45, 0), box(1.6, 0.5, 0.06, 0, 0.75, -0.2), box(0.08, 0.45, 0.4, -0.7, 0.22, 0), box(0.08, 0.45, 0.4, 0.7, 0.22, 0)]);
    const benchPts = (P.bench || []).filter(b => !geo.blocked(b[0], b[1]));
    const benches = new THREE.InstancedMesh(benchG, new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.8 }), benchPts.length);
    benchPts.forEach((b, i) => { m.makeRotationY(hash(b[0] + b[1]) * 6.28); m.setPosition(b[0], geo.ground(b[0], b[1]), b[1]); benches.setMatrixAt(i, m); });
    benches.castShadow = this.q.shadows; benches.frustumCulled = false; this.group.add(benches);

    // café terraces: table + parasol
    const tableG = mergeGeoms([cyl(0.38, 0.38, 0.04, 0, 0.74, 0, 12), cyl(0.04, 0.04, 0.74, 0, 0.37, 0, 6), cyl(0.22, 0.22, 0.03, 0, 0.02, 0, 10)]);
    const parasolG = mergeGeoms([cone(1.5, 0.55, 0, 2.55, 0), cyl(0.03, 0.03, 2.5, 0, 1.25, 0, 5)]);
    const caf = this.cafes.filter((c, i) => i % 2 === 0 && !geo.blocked(c.x, c.z)).slice(0, 110);
    const tables = new THREE.InstancedMesh(tableG, new THREE.MeshStandardMaterial({ color: 0xb8b8b4, roughness: 0.4, metalness: 0.6 }), caf.length * 2);
    const parasols = new THREE.InstancedMesh(parasolG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), caf.length);
    const pc = new THREE.Color(), pal = [0xb32a2a, 0xe8e0cc, 0x2f5d8a, 0x3f7a4a, 0xd9a520];
    caf.forEach((c, i) => {
      const y = geo.ground(c.x, c.z);
      m.identity(); m.setPosition(c.x + 0.6, y, c.z); tables.setMatrixAt(i * 2, m); m.setPosition(c.x - 0.9, y, c.z + 0.8); tables.setMatrixAt(i * 2 + 1, m);
      m.setPosition(c.x, y, c.z + 0.3); parasols.setMatrixAt(i, m); pc.setHex(pal[i % pal.length]); parasols.setColorAt(i, pc);
      geo.addCircle(c.x + 0.6, c.z, 0.4); geo.addCircle(c.x - 0.9, c.z + 0.8, 0.4);
    });
    tables.frustumCulled = parasols.frustumCulled = false; parasols.castShadow = this.q.shadows; this.group.add(tables, parasols);

    // fountains (Bern's old town is famous for them)
    const stone = new THREE.MeshStandardMaterial({ color: 0xb8b39c, roughness: 0.85 });
    const waterM = new THREE.MeshStandardMaterial({ color: 0x3f8f9a, roughness: 0.1, transparent: true, opacity: 0.85 });
    const figCols = [0xc0392b, 0x2e5fa3, 0xd4a017, 0x2f7d4f, 0x8e44ad];
    this.fountains.forEach((f, i) => {
      if (geo.blocked(f.x, f.z)) { const [x, z] = this.streetPoint(f.x, f.z); f.x = x; f.z = z; }
      const y = geo.ground(f.x, f.z), grp = new THREE.Group();
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.35, 0.8, 8), stone); basin.position.y = 0.4;
      const wat = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.05, 8), waterM); wat.position.y = 0.72;
      const colm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 3.2, 8), stone); colm.position.y = 1.6;
      const capM = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0xc9a545, roughness: 0.4, metalness: 0.7 })); capM.position.y = 3.3;
      const fig = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.7, 3, 8), new THREE.MeshStandardMaterial({ color: figCols[i % figCols.length], roughness: 0.6 })); fig.position.y = 4.05;
      grp.add(basin, wat, colm, capM, fig); grp.position.set(f.x, y, f.z);
      grp.traverse(o => { o.castShadow = this.q.shadows; }); this.group.add(grp);
      geo.addCircle(f.x, f.z, 1.55);
    });

    // tram stops: sign with the real stop name
    const seen = new Set<string>();
    for (const s of this.tramStops) {
      const k = s.name + Math.round(s.x / 40) + '_' + Math.round(s.z / 40); if (seen.has(k) || !s.name) continue; seen.add(k);
      let x = s.x + 3.2, z = s.z + 1.5; if (geo.blocked(x, z)) { x = s.x - 3.2; z = s.z - 1.5; } if (geo.blocked(x, z)) continue;
      const y = geo.surface(x, z, 1e9);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 6), poleM); pole.position.set(x, y + 1.5, z);
      const lt = labelTexture(s.name, { bg: '#b1121b', fg: '#fff', font: 'bold 36px Arial, sans-serif' });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.42 * lt.aspect, 0.42), new THREE.MeshBasicMaterial({ map: lt.tex, side: THREE.DoubleSide })); sign.position.set(x, y + 2.8, z);
      sign.rotation.y = hash(x) * 3.14;
      this.group.add(pole, sign);
    }
    // street name plates (white on blue, as in Bern)
    const named = new Set<string>(); let count = 0;
    for (const w of geo.w.ways) {
      if (!w.name || named.has(w.name) || count > 170 || ['footway', 'steps', 'path', 'rail', 'tram'].includes(w.k) || w.br) continue;
      const i = Math.floor(w.p.length / 6) * 3; if (i + 5 >= w.p.length) continue;
      const dx = w.p[i + 3] - w.p[i], dz = w.p[i + 4] - w.p[i + 1], l = Math.hypot(dx, dz) || 1, off = w.w / 2 + 0.9;
      const x = w.p[i] - dz / l * off, z = w.p[i + 1] + dx / l * off; if (geo.blocked(x, z) || geo.water(x, z)) continue;
      named.add(w.name); count++;
      const y = geo.ground(x, z), lt = labelTexture(w.name, { bg: '#1c3f94', fg: '#fff', border: '#fff' });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.9, 6), poleM); pole.position.set(x, y + 1.45, z);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.3 * lt.aspect, 0.3), new THREE.MeshBasicMaterial({ map: lt.tex, side: THREE.DoubleSide })); sign.position.set(x, y + 2.75, z);
      sign.rotation.y = Math.atan2(dx, dz) + Math.PI / 2;
      this.group.add(pole, sign);
    }
    // traffic lights
    const off = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5 });
    const on = (c: number) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2.2 });
    this.sigMats = { off, r: on(0xff2a1a), y: on(0xffb400), g: on(0x25e05a) };
    const boxG = new THREE.BoxGeometry(0.32, 0.95, 0.26), lampG = new THREE.SphereGeometry(0.1, 10, 8), sPole = new THREE.CylinderGeometry(0.06, 0.06, 3.4, 6);
    for (const n of geo.car.list) {
      if (!n.signal) continue;
      const incoming = new Set<GNode>(); for (const e of n.e) incoming.add(e.b);
      for (const other of geo.car.list.length ? incoming : []) {
        // traffic arriving from `other` towards n
        const e = n.e.find(ee => ee.b === other)!; if (e.way.ow && !e.rev) continue;
        const dx = (n.x - other.x) / e.len, dz = (n.z - other.z) / e.len, offR = e.way.w / 2 + 0.7;
        const x = n.x - dx * 1.5 - dz * offR, z = n.z - dz * 1.5 + dx * offR;
        if (geo.blocked(x, z)) continue;
        const y = geo.surface(x, z, 1e9), grp = new THREE.Group();
        const pole = new THREE.Mesh(sPole, poleM); pole.position.y = 1.7;
        const bx = new THREE.Mesh(boxG, off); bx.position.y = 3.3;
        const lamps = [0.3, 0, -0.3].map(o => { const l = new THREE.Mesh(lampG, off); l.position.set(0, 3.3 + o, 0.13); return l; });
        grp.add(pole, bx, ...lamps); grp.position.set(x, y, z); grp.rotation.y = Math.atan2(-dx, -dz);
        this.group.add(grp);
        this.signals.push({ node: n, heading: Math.atan2(dx, dz), lamps });
      }
    }
    // Zytglogge clock faces
    const zt = geo.w.buildings.find(b => b.lm === 'zytglogge');
    if (zt) {
      const c = document.createElement('canvas'); c.width = c.height = 256; this.clockCtx = c.getContext('2d')!;
      this.clockTex = new THREE.CanvasTexture(c); this.clockTex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshStandardMaterial({ map: this.clockTex, roughness: 0.6, emissiveMap: this.clockTex, emissive: 0xffffff, emissiveIntensity: 0.25 });
      const r = this.ring(zt.p, true); let best = [1, 0];
      for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > 6) { best = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; if (Math.abs(best[0]) > Math.abs(best[1])) break; } }
      for (const s of [1, -1]) {
        const f = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), mat);
        f.position.set(zt.c[0] + best[0] * 5.55 * s, zt.gm + 15.5, zt.c[1] + best[1] * 5.55 * s); f.rotation.y = Math.atan2(best[0] * s, best[1] * s);
        this.group.add(f);
      }
      this.updateClock(10, 10);
    }
  }

  updateClock(h: number, min: number) {
    const key = h * 60 + min; if (!this.clockCtx || key === this.lastClock) return; this.lastClock = key;
    const g = this.clockCtx, c = 128;
    g.fillStyle = '#1d2a4a'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#c9a545'; g.beginPath(); g.arc(c, c, 124, 0, 7); g.fill(); g.fillStyle = '#1d2a4a'; g.beginPath(); g.arc(c, c, 112, 0, 7); g.fill();
    g.fillStyle = '#e7c765'; g.font = 'bold 22px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const R = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    R.forEach((t, i) => { const a = i / 12 * Math.PI * 2; g.fillText(t, c + Math.sin(a) * 92, c - Math.cos(a) * 92); });
    g.strokeStyle = '#e7c765'; g.lineCap = 'round';
    const hand = (a: number, len: number, w: number) => { g.lineWidth = w; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.sin(a) * len, c - Math.cos(a) * len); g.stroke(); };
    hand((h % 12 + min / 60) / 12 * Math.PI * 2, 56, 9); hand(min / 60 * Math.PI * 2, 84, 6);
    g.fillStyle = '#e7c765'; g.beginPath(); g.arc(c, c, 9, 0, 7); g.fill();
    this.clockTex!.needsUpdate = true;
  }

  private findLandmarks() {
    const geo = this.geo;
    const put = (key: string, x: number, z: number) => { const [sx, sz] = this.streetPoint(x, z, 1); this.landmarks.set(key, { x: sx, z: sz, y: geo.surface(sx, sz, 1e9) }); };
    const byName = (key: string, name: string) => { const c = geo.w.buildings.filter(b => b.n === name).sort((a, b) => b.a - a.a)[0]; if (c) put(key, c.c[0], c.c[1]); };
    byName('zytglogge', 'Zytglogge'); byName('muenster', 'Münster'); byName('bundeshaus', 'Bundeshaus – Parlamentsgebäude'); byName('rathaus', 'Rathaus');
    byName('kornhaus', 'Kornhaus'); byName('kaefigturm', 'Käfigturm'); byName('heiliggeist', 'Heiliggeistkirche'); byName('casino', 'Casino');
    byName('nydegg', 'Nydeggkirche'); byName('erlacherhof', 'Erlacherhof'); byName('histmuseum', 'Bernisches Historisches Museum'); byName('stadttheater', 'Stadttheater');
    const area = (key: string, name: string) => { const a = geo.w.areas.find(aa => aa.name === name); if (a) { let x = 0, z = 0; for (let i = 0; i < a.p.length; i += 2) { x += a.p[i]; z += a.p[i + 1]; } put(key, x / (a.p.length / 2), z / (a.p.length / 2)); } };
    area('bundesplatz', 'Bundesplatz'); area('bahnhofplatz', 'Bahnhofplatz'); area('casinoplatz', 'Casinoplatz'); area('waisenhausplatz', 'Waisenhausplatz');
    area('muensterplatz', 'Münsterplatz'); area('helvetiaplatz', 'Helvetiaplatz'); area('laeuferplatz', 'Läuferplatz'); area('plattform', 'Münsterplattform'); area('kornhausplatz', 'Kornhausplatz');
    const way = (key: string, name: string, f = 0.5) => { const ws = geo.w.ways.filter(w => w.name === name && w.k !== 'footway'); if (ws.length) { const w = ws[Math.floor(ws.length * f) % ws.length]; const i = Math.floor(w.p.length / 6) * 3; this.landmarks.set(key, { x: w.p[i], z: w.p[i + 1], y: w.p[i + 2] }); } };
    way('matte', 'Gerberngasse'); way('muehlenplatz', 'Mühlenplatz'); way('marzili', 'Marzilistrasse', 0.2); way('kramgasse', 'Kramgasse'); way('aarstrasse', 'Aarstrasse'); way('schifflaube', 'Schifflaube');
    const sight = (key: string, name: string) => { const s = this.sights.find(ss => ss.name === name); if (s) this.landmarks.set(key, { x: s.x, z: s.z, y: geo.surface(s.x, s.z, 1e9) }); };
    sight('baerenpark', 'Bärengraben'); sight('einsteinhaus', 'Einsteinhaus');
    const ts = (key: string, name: string) => { const s = this.tramStops.find(ss => ss.name === name); if (s && !this.landmarks.has(key)) put(key, s.x, s.z); };
    ts('bahnhof', 'Bern Bahnhof'); ts('baerenplatz', 'Bärenplatz'); ts('zytgloggeStop', 'Zytglogge'); ts('helvetiaplatz', 'Helvetiaplatz');
  }
}

function box(w: number, h: number, d: number, x: number, y: number, z: number) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; }
function cyl(r0: number, r1: number, h: number, x: number, y: number, z: number, seg: number) { const g = new THREE.CylinderGeometry(r0, r1, h, seg); g.translate(x, y, z); return g; }
function cone(r: number, h: number, x: number, y: number, z: number) { const g = new THREE.ConeGeometry(r, h, 8); g.translate(x, y, z); return g; }

export function mergeGeoms(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [];
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.push(...(g.getAttribute('position').array as any)); nrm.push(...(g.getAttribute('normal').array as any));
    const u = g.getAttribute('uv'); if (u) uv.push(...(u.array as any)); else for (let i = 0; i < g.getAttribute('position').count; i++) uv.push(0, 0);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}
