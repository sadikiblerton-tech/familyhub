// World data access: terrain, water, bridges, collision, road graphs, routing.

export interface BuildingD {
  id: string; p: number[]; h: number; rh: number; rs: string; s: number; g: number; gm: number; a: number;
  c: [number, number]; mh?: number; holes?: number[][]; n?: string; col?: string; rcol?: string; mat?: string;
  k?: string; hp?: number; lm?: string | number; tower?: [number, number]; am?: string; shop?: string; tour?: string;
}
export interface WayD {
  k: string; w: number; p: number[]; n: number[]; name?: string; ow?: number; br?: number; pa?: number; cb?: number;
  ln?: number; ms?: number; nc?: number; psv?: number;
}
export interface AreaD { k: string; p: number[]; name?: string }
export interface WorldD {
  meta: { e0: number; n0: number; baseAlt: number; cell: number; gw: number; gh: number; xMin: number; xMax: number;
    zMin: number; zMax: number; oldBox: number[]; attribution: string };
  buildings: BuildingD[]; parts: BuildingD[]; ways: WayD[]; areas: AreaD[];
  rivers: { name: string; p: number[]; id: number }[];
  points: Record<string, any[][]>;
}

export interface GNode { id: number; x: number; z: number; y: number; e: GEdge[]; signal?: boolean; crossing?: boolean }
export interface GEdge { a: GNode; b: GNode; len: number; way: WayD; wi: number; rev: boolean }
export interface Graph { nodes: Map<number, GNode>; list: GNode[]; grid: Map<number, GNode[]> }

const CAR_KINDS = new Set(['primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link',
  'residential', 'unclassified', 'living_street']);
const FOOT_KINDS = new Set(['footway', 'pedestrian', 'path', 'steps', 'living_street', 'residential', 'service',
  'tertiary', 'secondary', 'unclassified', 'cycleway']);

interface Deck { ax: number; az: number; ay: number; bx: number; bz: number; by: number; hw: number; len: number; dx: number; dz: number }
interface ColPoly { r: number[]; top: number; minX: number; maxX: number; minZ: number; maxZ: number; base: number }
interface Seg { ax: number; az: number; bx: number; bz: number; hw: number }

const key = (i: number, j: number) => (i + 512) * 4096 + (j + 512);

export class Geo {
  w!: WorldD;
  heights!: Uint16Array; level!: Uint16Array;
  gw = 0; gh = 0; cell = 2; xMin = 0; zMin = 0; xMax = 0; zMax = 0;
  decks: Deck[] = []; deckGrid = new Map<number, Deck[]>();
  colGrid = new Map<number, ColPoly[]>();
  circles = new Map<number, number[][]>();      // [x,z,r]
  passGrid = new Map<number, Seg[]>();
  car!: Graph; drive!: Graph; foot!: Graph; tram!: Graph;
  riverSegs: { ax: number; az: number; dx: number; dz: number; len: number }[] = [];

  async load(onProgress: (t: string) => void) {
    onProgress('Lade Geodaten …');
    const [wj, tb] = await Promise.all([
      fetch('data/world.json').then(r => r.json()),
      fetch('data/terrain.bin').then(r => r.arrayBuffer()),
    ]);
    this.w = wj as WorldD;
    const m = this.w.meta;
    this.gw = m.gw; this.gh = m.gh; this.cell = m.cell; this.xMin = m.xMin; this.zMin = m.zMin; this.xMax = m.xMax; this.zMax = m.zMax;
    const n = this.gw * this.gh;
    this.heights = new Uint16Array(tb, 0, n);
    this.level = new Uint16Array(tb, n * 2, n);
    onProgress('Baue Strassennetz …');
    this.buildCollision();
    this.buildDecks();
    this.car = this.buildGraph(w => CAR_KINDS.has(w.k) && !w.nc, true);
    this.drive = this.buildGraph(w => CAR_KINDS.has(w.k) || w.k === 'service', true);
    this.foot = this.buildGraph(w => FOOT_KINDS.has(w.k), false);
    this.tram = this.buildGraph(w => w.k === 'tram', false);
    for (const p of this.w.points.signal || []) { const nd = this.car.nodes.get(p[3]); if (nd) nd.signal = true; }
    for (const p of this.w.points.crossing || []) { const nd = this.car.nodes.get(p[3]); if (nd) nd.crossing = true; }
    for (const r of this.w.rivers) {
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        this.riverSegs.push({ ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len });
      }
    }
  }

  inBounds(x: number, z: number, m = 0) { return x > this.xMin + m && x < this.xMax - m && z > this.zMin + m && z < this.zMax - m; }

  /** Terrain (river bed carved) height in metres above base altitude. */
  ground(x: number, z: number): number {
    let fx = (x - this.xMin) / this.cell - 0.5, fz = (z - this.zMin) / this.cell - 0.5;
    fx = Math.min(Math.max(fx, 0), this.gw - 1.001); fz = Math.min(Math.max(fz, 0), this.gh - 1.001);
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, h = this.heights, o = j * this.gw + i;
    const a = h[o] * (1 - tx) + h[o + 1] * tx, b = h[o + this.gw] * (1 - tx) + h[o + this.gw + 1] * tx;
    return (a * (1 - tz) + b * tz) * 0.01;
  }

  /** Water surface height, or 0 where there is no water. */
  water(x: number, z: number): number {
    const i = Math.floor((x - this.xMin) / this.cell), j = Math.floor((z - this.zMin) / this.cell);
    if (i < 0 || j < 0 || i >= this.gw || j >= this.gh) return 0;
    return this.level[j * this.gw + i] * 0.01;
  }

  /** River flow direction near a point (unit vector), or null when far from the river axis. */
  flow(x: number, z: number): [number, number] | null {
    let best = 1e9, bx = 0, bz = 0;
    for (const s of this.riverSegs) {
      const t = Math.max(0, Math.min(s.len, (x - s.ax) * s.dx + (z - s.az) * s.dz));
      const d = Math.hypot(x - (s.ax + s.dx * t), z - (s.az + s.dz * t));
      if (d < best) { best = d; bx = s.dx; bz = s.dz; }
    }
    return best < 120 ? [bx, bz] : null;
  }

  private buildDecks() {
    for (const w of this.w.ways) {
      if (!w.br || w.k === 'rail' || w.k === 'narrow_gauge') continue;
      const hw = (CAR_KINDS.has(w.k) ? w.w / 2 + 2.6 : w.k === 'tram' ? 2.4 : Math.max(1.6, w.w / 2 + 0.5));
      for (let i = 0; i + 5 < w.p.length; i += 3) {
        const ax = w.p[i], az = w.p[i + 1], ay = w.p[i + 2], bx = w.p[i + 3], bz = w.p[i + 4], by = w.p[i + 5];
        const len = Math.hypot(bx - ax, bz - az); if (len < 0.01) continue;
        const d: Deck = { ax, az, ay, bx, bz, by, hw, len, dx: (bx - ax) / len, dz: (bz - az) / len };
        this.decks.push(d);
        const x0 = Math.floor((Math.min(ax, bx) - hw) / 32), x1 = Math.floor((Math.max(ax, bx) + hw) / 32);
        const z0 = Math.floor((Math.min(az, bz) - hw) / 32), z1 = Math.floor((Math.max(az, bz) + hw) / 32);
        for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
          const k = key(gx, gz); let l = this.deckGrid.get(k); if (!l) this.deckGrid.set(k, l = []); l.push(d);
        }
      }
    }
  }

  /** Height of a bridge deck at (x,z) reachable from height y, or -1. */
  deck(x: number, z: number, y: number): number {
    const l = this.deckGrid.get(key(Math.floor(x / 32), Math.floor(z / 32)));
    if (!l) return -1;
    let best = -1;
    for (const d of l) {
      const t = (x - d.ax) * d.dx + (z - d.az) * d.dz;
      if (t < -0.5 || t > d.len + 0.5) continue;
      const lat = Math.abs((x - d.ax) * -d.dz + (z - d.az) * d.dx);
      if (lat > d.hw) continue;
      const dy = d.ay + (d.by - d.ay) * Math.min(1, Math.max(0, t / d.len));
      if (y >= dy - 1.2 && dy > best) best = dy;
    }
    return best;
  }

  /** Walkable / drivable surface height below a body at height y. */
  surface(x: number, z: number, y: number): number {
    const g = this.ground(x, z);
    const d = this.deck(x, z, y);
    return d > g ? d : g;
  }

  private buildCollision() {
    const add = (b: BuildingD) => {
      if (b.mh && b.mh > 2.5) return;
      if (b.k === 'roof') return;
      const r = b.p; let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      for (let i = 0; i < r.length; i += 2) { minX = Math.min(minX, r[i]); maxX = Math.max(maxX, r[i]); minZ = Math.min(minZ, r[i + 1]); maxZ = Math.max(maxZ, r[i + 1]); }
      const cp: ColPoly = { r, top: b.gm + b.h + b.rh, base: b.g, minX, maxX, minZ, maxZ };
      for (let gx = Math.floor(minX / 32); gx <= Math.floor(maxX / 32); gx++)
        for (let gz = Math.floor(minZ / 32); gz <= Math.floor(maxZ / 32); gz++) {
          const k = key(gx, gz); let l = this.colGrid.get(k); if (!l) this.colGrid.set(k, l = []); l.push(cp);
        }
    };
    for (const b of this.w.buildings) add(b);
    for (const w of this.w.ways) {
      if (!w.pa) continue;
      for (let i = 0; i + 5 < w.p.length; i += 3) {
        const s: Seg = { ax: w.p[i], az: w.p[i + 1], bx: w.p[i + 3], bz: w.p[i + 4], hw: Math.max(1.8, w.w / 2 + 0.6) };
        const x0 = Math.floor((Math.min(s.ax, s.bx) - 4) / 32), x1 = Math.floor((Math.max(s.ax, s.bx) + 4) / 32);
        const z0 = Math.floor((Math.min(s.az, s.bz) - 4) / 32), z1 = Math.floor((Math.max(s.az, s.bz) + 4) / 32);
        for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
          const k = key(gx, gz); let l = this.passGrid.get(k); if (!l) this.passGrid.set(k, l = []); l.push(s);
        }
      }
    }
  }

  addCircle(x: number, z: number, r: number) {
    const k = key(Math.floor(x / 32), Math.floor(z / 32));
    let l = this.circles.get(k); if (!l) this.circles.set(k, l = []); l.push([x, z, r]);
  }

  private inPassage(x: number, z: number): boolean {
    const l = this.passGrid.get(key(Math.floor(x / 32), Math.floor(z / 32)));
    if (!l) return false;
    for (const s of l) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, ll = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / ll));
      if (Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t)) < s.hw) return true;
    }
    return false;
  }

  /** True when the point is inside a building footprint (used for camera and spawning). */
  blocked(x: number, z: number, y = -1e9): boolean {
    const l = this.colGrid.get(key(Math.floor(x / 32), Math.floor(z / 32)));
    if (!l) return false;
    for (const c of l) {
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ || y > c.top) continue;
      if (pip(x, z, c.r)) return !this.inPassage(x, z);
    }
    return false;
  }

  /** Resolve a circle against buildings and props. Returns [x, z, nx, nz] when pushed, else null. */
  collide(x: number, z: number, r: number, y: number): [number, number, number, number] | null {
    let hit = false, nx = 0, nz = 0;
    const gx0 = Math.floor((x - r) / 32), gx1 = Math.floor((x + r) / 32), gz0 = Math.floor((z - r) / 32), gz1 = Math.floor((z + r) / 32);
    let passChecked = false, pass = false;
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const k = key(gx, gz);
      const l = this.colGrid.get(k);
      if (l) for (const c of l) {
        if (x < c.minX - r || x > c.maxX + r || z < c.minZ - r || z > c.maxZ + r || y > c.top) continue;
        const ring = c.r, n = ring.length;
        const ins = pip(x, z, ring);
        let bd = 1e9, bx = 0, bz = 0;
        for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
          const ax = ring[j], az = ring[j + 1], ex = ring[i] - ax, ez = ring[i + 1] - az, ll = ex * ex + ez * ez || 1;
          const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / ll));
          const px = ax + ex * t, pz = az + ez * t, d = Math.hypot(x - px, z - pz);
          if (d < bd) { bd = d; bx = px; bz = pz; }
        }
        if (!ins && bd >= r) continue;
        if (!passChecked) { pass = this.inPassage(x, z); passChecked = true; }
        if (pass) continue;
        let ox = x - bx, oz = z - bz; const d = Math.hypot(ox, oz) || 1e-6; ox /= d; oz /= d;
        if (ins) { ox = -ox; oz = -oz; x = bx + ox * r; z = bz + oz * r; }
        else { x = bx + ox * r; z = bz + oz * r; }
        nx = ox; nz = oz; hit = true;
      }
      const cl = this.circles.get(k);
      if (cl) for (const c of cl) {
        const dx = x - c[0], dz = z - c[1], d = Math.hypot(dx, dz), rr = r + c[2];
        if (d < rr && d > 1e-6) { x = c[0] + dx / d * rr; z = c[1] + dz / d * rr; nx = dx / d; nz = dz / d; hit = true; }
      }
    }
    return hit ? [x, z, nx, nz] : null;
  }

  private buildGraph(sel: (w: WayD) => boolean, directed: boolean): Graph {
    const g: Graph = { nodes: new Map(), list: [], grid: new Map() };
    const node = (id: number, x: number, z: number, y: number) => {
      let n = g.nodes.get(id);
      if (!n) { n = { id, x, z, y, e: [] }; g.nodes.set(id, n); g.list.push(n); }
      return n;
    };
    this.w.ways.forEach((w, wi) => {
      if (!sel(w)) return;
      for (let i = 0; i + 1 < w.n.length; i++) {
        const a = node(w.n[i], w.p[i * 3], w.p[i * 3 + 1], w.p[i * 3 + 2]);
        const b = node(w.n[i + 1], w.p[i * 3 + 3], w.p[i * 3 + 4], w.p[i * 3 + 5]);
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.05) continue;
        if (!directed || w.ow !== -1) a.e.push({ a, b, len, way: w, wi, rev: false });
        if (!directed || w.ow !== 1) b.e.push({ a: b, b: a, len, way: w, wi, rev: true });
      }
    });
    for (const n of g.list) {
      const k = key(Math.floor(n.x / 64), Math.floor(n.z / 64));
      let l = g.grid.get(k); if (!l) g.grid.set(k, l = []); l.push(n);
    }
    return g;
  }

  nearest(g: Graph, x: number, z: number, maxR = 200, filter?: (n: GNode) => boolean): GNode | null {
    let best: GNode | null = null, bd = maxR;
    const R = Math.ceil(maxR / 64), cx = Math.floor(x / 64), cz = Math.floor(z / 64);
    for (let ring = 0; ring <= R; ring++) {
      for (let gx = cx - ring; gx <= cx + ring; gx++) for (let gz = cz - ring; gz <= cz + ring; gz++) {
        if (Math.max(Math.abs(gx - cx), Math.abs(gz - cz)) !== ring) continue;
        const l = g.grid.get(key(gx, gz)); if (!l) continue;
        for (const n of l) {
          if (filter && !filter(n)) continue;
          const d = Math.hypot(n.x - x, n.z - z);
          if (d < bd) { bd = d; best = n; }
        }
      }
      if (best && bd < ring * 64) break;
    }
    return best;
  }

  /** A* route between two graph nodes; returns node list or null. */
  route(g: Graph, from: GNode, to: GNode): GNode[] | null {
    const open: [number, GNode][] = [[0, from]];
    const gs = new Map<GNode, number>([[from, 0]]);
    const prev = new Map<GNode, GNode>();
    const done = new Set<GNode>();
    let guard = 0;
    while (open.length && guard++ < 60000) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [, cur] = open.splice(bi, 1)[0];
      if (cur === to) {
        const out = [cur]; let c = cur;
        while (prev.has(c)) { c = prev.get(c)!; out.push(c); }
        return out.reverse();
      }
      if (done.has(cur)) continue; done.add(cur);
      const gc = gs.get(cur)!;
      for (const e of cur.e) {
        const cost = e.len * (e.way.nc ? 2.5 : e.way.k === 'service' ? 1.6 : 1);
        const ng = gc + cost;
        if (ng < (gs.get(e.b) ?? 1e18)) {
          gs.set(e.b, ng); prev.set(e.b, cur);
          open.push([ng + Math.hypot(e.b.x - to.x, e.b.z - to.z), e.b]);
        }
      }
    }
    return null;
  }

  /** Nearest named road at a point (for HUD street display). */
  streetAt(x: number, z: number): string {
    const n = this.nearest(this.foot, x, z, 40, nn => nn.e.some(e => !!e.way.name));
    if (!n) return '';
    const e = n.e.find(ee => !!ee.way.name);
    return e ? e.way.name! : '';
  }
}

export function pip(x: number, z: number, r: number[]): boolean {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** Deterministic pseudo random helpers. */
export function hash(n: number): number { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function angDiff(a: number, b: number) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
