// Streamed tiles (GLB of 256 m, meshes of 128 m): ground, markings, tracks and unique building parts, with their colliders.
import * as THREE from 'three';
import { GROUP, type GameContext, type Surface } from '../core/types';
import { groups } from '../physics/physics';
import type RAPIER from '@dimforge/rapier3d-compat';

interface Tile { i: number; j: number; state: 0 | 1 | 2; group?: THREE.Group; colliders: RAPIER.Collider[]; meshes: THREE.Mesh[]; pairs: [THREE.Mesh, THREE.Mesh, THREE.Box3][] }
interface Index { size: number; x0: number; z0: number; tiles: [number, number][] }
const SURF: Record<number, Surface> = { 0: 'concrete', 1: 'concrete', 2: 'concrete', 3: 'concrete', 4: 'water', 8: 'asphalt', 9: 'asphalt', 10: 'sidewalk', 11: 'cobble', 12: 'cobble', 13: 'gravel', 14: 'gravel', 15: 'grass', 16: 'grass', 17: 'wood', 20: 'grass' };

export class Tiles {
  group = new THREE.Group(); tiles: Tile[] = []; private idx!: Index; radius = 1200; loading = 0;
  constructor(private ctx: GameContext, private mats: { ground: THREE.Material; decal: THREE.Material; build: THREE.Material; rail: THREE.Material }) { this.group.name = 'city_tiles'; }
  async init() { this.idx = await this.ctx.assets.json<Index>('models/props/tiles.json'); this.tiles = this.idx.tiles.map(([i, j]) => ({ i, j, state: 0, colliders: [], meshes: [], pairs: [] })); }
  dist(t: Tile, p: THREE.Vector3) { const s = this.idx.size, x = this.idx.x0 + t.i * s, z = this.idx.z0 + t.j * s; return Math.hypot(Math.max(x - p.x, 0, p.x - x - s), Math.max(z - p.z, 0, p.z - z - s)); }
  /** Loads the nearest missing tile, drops far ones. */
  async step(p: THREE.Vector3, parallel = 1): Promise<void> {
    const jobs: Promise<void>[] = [];
    for (const t of this.tiles.filter((t) => !t.state && this.dist(t, p) < this.radius).sort((a, b) => this.dist(a, p) - this.dist(b, p)).slice(0, parallel - this.loading)) jobs.push(this.load(t));
    for (const t of this.tiles) if (t.state === 2 && this.dist(t, p) > this.radius * 1.35) this.drop(t);
    await Promise.all(jobs);
  }
  /** Ground beyond 70 m uses the simplified mesh (with 10 m hysteresis). */
  lod(p: THREE.Vector3) { const near = this.ctx.quality.key === 'performance' ? 40 : 60; for (const t of this.tiles) for (const [hi, lo, b] of t.pairs) { const d = b.distanceToPoint(p), far = d > (lo.visible ? near : near + 10); hi.visible = !far; lo.visible = far; } }
  ready(p: THREE.Vector3, r: number) { return this.tiles.every((t) => t.state === 2 || this.dist(t, p) > r); }
  private async load(t: Tile) {
    t.state = 1; this.loading++;
    try {
      const g = (await this.ctx.assets.gltf(`world/buildings_tiles/tile_${t.i}_${t.j}.glb`)).scene; g.updateMatrixWorld(true);
      const meshes: THREE.Mesh[] = []; g.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      const group = new THREE.Group(); group.name = `tile_${t.i}_${t.j}`;
      for (const m of meshes) {
        const geo = m.geometry, kind = (m.name || m.parent?.name || '').split('_')[0];
        const n = new THREE.Mesh(geo, kind.startsWith('ground') ? this.mats.ground : kind === 'decal' ? this.mats.decal : this.mats.build); n.matrix.copy(m.matrixWorld); n.matrixAutoUpdate = false; n.name = m.name || kind; n.receiveShadow = true; n.castShadow = kind === 'build' || kind === 'extra'; if (kind === 'decal') { n.renderOrder = 1; n.userData.noHeight = true; } if (kind === 'groundlow') { n.userData.noHeight = true; n.visible = false; } group.add(n); t.meshes.push(n);
        if (kind === 'ground') { this.groundColliders(n, t); await new Promise((r) => setTimeout(r)); }
      }
      for (const n of t.meshes) n.updateMatrixWorld(true);
      for (const n of t.meshes) if (n.name.startsWith('ground_')) { const low = t.meshes.find((m) => m.name === n.name.replace('ground', 'groundlow')); if (low) t.pairs.push([n, low, new THREE.Box3().setFromObject(n)]); }
      t.group = group; this.group.add(group); group.updateMatrixWorld(true); t.state = 2;
    } catch (e) { t.state = 0; console.error('Kachel', t.i, t.j, e); throw e; } finally { this.loading--; }
  }
  private groundColliders(m: THREE.Mesh, t: Tile) {
    const pos = m.geometry.attributes.position as THREE.BufferAttribute, data = m.geometry.attributes._data as THREE.BufferAttribute, idx = m.geometry.index!, by = new Map<Surface, number[]>(), v = new THREE.Vector3(), { physics } = this.ctx;
    for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), l = Math.round(data.getX(a)); const s = SURF[l] ?? 'asphalt'; let L = by.get(s); if (!L) by.set(s, L = []); L.push(a, idx.getX(i + 1), idx.getX(i + 2)); }
    for (const [s, L] of by) {
      const map = new Map<number, number>(), vs: number[] = [], ix = new Uint32Array(L.length); L.forEach((a, k) => { let b = map.get(a); if (b === undefined) { map.set(a, b = map.size); v.fromBufferAttribute(pos, a).applyMatrix4(m.matrix); vs.push(v.x, v.y, v.z); } ix[k] = b; });
      const c = physics.world.createCollider(physics.R.ColliderDesc.trimesh(new Float32Array(vs), ix).setCollisionGroups(groups(GROUP.STATIC | GROUP.CAMERA_BLOCK)).setFriction(0.95)); physics.setSurface(c, s); t.colliders.push(c);
    }
  }
  private drop(t: Tile) {
    for (const c of t.colliders) this.ctx.physics.world.removeCollider(c, false); t.colliders = [];
    for (const m of t.meshes) m.geometry.dispose(); // uploads again when the tile returns
    t.meshes = []; t.pairs = []; if (t.group) this.group.remove(t.group); t.group = undefined; t.state = 0;
  }
}
