// Solid cores of the larger houses, seen only by the sun: the modelled facades are hollow, and light would cross a slab from one row of loggias to the other.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAYER } from '../render/csm';

export interface Footprint { addr?: string; area: number; yg: number; eave: number; ring: [number, number][]; open?: boolean }
/** Deeper than any loggia, so that their shadows stay those of the model. */
const INSET = 2.4;

const STEP = 0.8;

/** Boxes along the longest wall that fill the outline up to `d` metres from its edge. Offsetting the ring itself fails at the many small steps of the facades. */
function fill(r: [number, number][], d: number, y0: number, y1: number): THREE.BufferGeometry[] {
  const n = r.length; let best = 0, a = 0; for (let i = 0; i < n; i++) { const p = r[i], q = r[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > best) { best = l; a = Math.atan2(q[1] - p[1], q[0] - p[0]); } }
  const c = Math.cos(a), s = Math.sin(a), P = r.map(([x, z]) => [x * c + z * s, z * c - x * s]); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [u, v] of P) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const nu = Math.ceil((u1 - u0) / STEP), nv = Math.ceil((v1 - v0) / STEP), on = new Uint8Array(nu * nv);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const u = u0 + (i + 0.5) * STEP, v = v0 + (j + 0.5) * STEP; let inside = false, near = 1e9;
    for (let k = 0; k < n; k++) { const p = P[k], q = P[(k + 1) % n], ex = q[0] - p[0], ey = q[1] - p[1], t = Math.max(0, Math.min(1, ((u - p[0]) * ex + (v - p[1]) * ey) / (ex * ex + ey * ey || 1))); near = Math.min(near, Math.hypot(u - p[0] - ex * t, v - p[1] - ey * t)); if (p[1] > v !== q[1] > v && u < p[0] + (v - p[1]) / (q[1] - p[1]) * ex) inside = !inside; }
    if (inside && near >= d) on[j * nu + i] = 1;
  }
  const out: THREE.BufferGeometry[] = []; // rows of cells, grown downwards as long as the whole row is free
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (!on[j * nu + i]) continue; let w = 1, h = 1; while (i + w < nu && on[j * nu + i + w]) w++; grow: for (; j + h < nv; h++) for (let k = 0; k < w; k++) if (!on[(j + h) * nu + i + k]) break grow;
    for (let y = 0; y < h; y++) on.fill(0, (j + y) * nu + i, (j + y) * nu + i + w); const u = u0 + (i + w / 2) * STEP, v = v0 + (j + h / 2) * STEP, g = new THREE.BoxGeometry(w * STEP + 0.02, y1 - y0, h * STEP + 0.02); g.rotateY(-a).translate(u * c - v * s, (y0 + y1) / 2, u * s + v * c); g.deleteAttribute('uv'); g.deleteAttribute('normal'); out.push(g);
  }
  return out;
}

export class Cores {
  readonly group = new THREE.Group(); home: THREE.Mesh | null = null;
  /** `home` is the house whose rooms and stairs are modelled; its own storey `gap` stays open, the sun shines into the flat. */
  constructor(list: Footprint[], home: string, gap: [number, number]) {
    const mat = new THREE.MeshBasicMaterial({ name: 'sun_core', colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), cells = new Map<string, THREE.BufferGeometry[]>(); this.group.name = 'sun_cores';
    const mesh = (g: THREE.BufferGeometry[]) => { const m = new THREE.Mesh(mergeGeometries(g), mat); m.name = 'sun_core'; m.castShadow = true; m.layers.set(LAYER.SUN); m.matrixAutoUpdate = false; m.userData.noHeight = true; this.group.add(m); return m; };
    for (const b of list) {
      if (b.open || b.area < 120 || b.eave - b.yg < 6) continue; const top = b.eave - 0.9;
      if (b.addr === home) { this.home = mesh([...fill(b.ring, INSET, b.yg - 1, gap[0]), ...fill(b.ring, INSET, gap[1], top)]); continue; }
      const [x, z] = b.ring[0], k = `${Math.floor(x / 128)},${Math.floor(z / 128)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(...fill(b.ring, INSET, b.yg - 1, top));
    }
    for (const g of cells.values()) mesh(g);
  }
  /** Close to the windows of the own house the sun has to reach the stairs. Returns true when the shadow has to be drawn again. */
  update(eye: THREE.Vector3, inside: boolean): boolean { if (!this.home) return false; const on = !inside && !(eye.y > 14 && eye.y < 40 && Math.hypot(eye.x - 180, eye.z + 30) < 22); if (on === this.home.visible) return false; this.home.visible = on; return true; }
}
