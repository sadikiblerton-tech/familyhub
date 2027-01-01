// System 'world': city geometry, vegetation, far terrain, static colliders.
import * as THREE from 'three';
import { GROUP, type GameContext, type ISystem } from '../core/types';
import { groups } from '../physics/physics';
import { cityMaterial, cityDepthMaterial, initShared, LOD, U } from './material';
import { loadLayers } from './textures';
import { LodInstances } from './lod';
import { Tiles } from './tiles';

export interface SiteInfo { [k: string]: unknown }
interface Phys { walls: number[][]; decks: number[][]; access: Record<string, unknown>[]; sleepers: number[][] }

export class World implements ISystem {
  readonly id = 'world'; group = new THREE.Group(); instances = new LodInstances(); tiles!: Tiles; site: SiteInfo = {}; access: Phys['access'] = [];
  private ctx!: GameContext; private timer = 0; heights!: Float32Array;

  async init(ctx: GameContext, progress: (f: number, label: string) => void = () => {}) {
    this.ctx = ctx; const { assets, quality, env, scene } = ctx; initShared(); this.group.name = 'world'; scene.add(this.group);
    const low = quality.key === 'performance', size = low || quality.mobile ? 512 : 1024; LOD.set(low ? 26 : quality.key === 'balanced' ? 34 : quality.key === 'high' ? 46 : 60, low ? 90 : quality.key === 'balanced' ? 120 : 170, 8, quality.drawDistance);
    progress(0, 'Texturen'); const tex = loadLayers(assets, size, quality.anisotropy, (f) => progress(f * 0.5, 'Texturen'));
    const [rooms, grime, lowf, head, inst, phys, site, mods, terr] = await Promise.all([assets.texture('textures/rooms.jpg', { srgb: true }), assets.texture('textures/grime.jpg'), assets.texture('world/ortho/lowfreq.jpg', { srgb: true }), assets.json<{ sets: [string, number, number, number][] }>('models/props/instances.json'), assets.bin('models/props/instances.bin'), assets.json<Phys>('models/props/physics.json'), assets.json<SiteInfo>('models/props/site.json'), assets.gltf('models/props/modules.glb'), assets.bin('world/terrain.bin')]);
    for (const t of [grime, lowf]) { t.flipY = false; t.needsUpdate = true; }
    const signs = await assets.texture('textures/signs.png', { srgb: true }).catch(() => null);
    const arr = await tex; U.uAlb.value = arr.albedo; U.uNrm.value = arr.normal; U.uRooms.value = rooms; U.uGrime.value = grime; U.uLow.value = lowf; U.uSigns.value = signs ?? rooms; this.site = site; this.access = phys.access; this.heights = new Float32Array(terr);
    const mInst = cityMaterial({ inst: true }), mGround = cityMaterial({ ground: true }), mDecal = cityMaterial({ ground: true, decal: true }), mBuild = cityMaterial({});
    env.registerWet(mGround, { puddles: true }); env.registerWet(mDecal); env.registerWet(mBuild); env.registerWet(mInst);
    const geo = new Map<string, THREE.BufferGeometry>(); mods.scene.updateMatrixWorld(true);
    mods.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const g = m.geometry.clone(), nm = this.key(m); bakeMatrix(g, m.matrixWorld); geo.set(nm, g); } });
    this.instances.shadowDistance = quality.shadowDistance; this.instances.build(new Float32Array(inst), head.sets, (n, i) => geo.get(`${n}@${i}`) ?? null, mInst, cityDepthMaterial()); this.group.add(this.instances.group);
    progress(0.6, 'Quartier'); this.tiles = new Tiles(ctx, { ground: mGround, decal: mDecal, build: mBuild, rail: mBuild }); await this.tiles.init(); this.group.add(this.tiles.group); this.tiles.radius = quality.mobile ? 520 : 1400;
    this.colliders(phys); const c = new THREE.Vector3(161, 8, -89), total = this.tiles.tiles.filter((t) => this.tiles.dist(t, c) < 90).length; let k = 0;
    while (!this.tiles.ready(c, 90) && k < 40) { await this.tiles.step(c, 2); progress(0.6 + 0.35 * Math.min(1, ++k / total), 'Quartier'); }
    progress(1, 'Quartier');
  }
  private key(m: THREE.Mesh) { let o: THREE.Object3D | null = m; while (o) { const n = (o.userData.name as string) || o.name; if (/@|_?\d$/.test(n)) { const a = n.match(/^(.*?)@?(\d)$/); if (a) return `${a[1]}@${a[2]}`; } o = o.parent; } return m.name; }
  private colliders(p: Phys) {
    const { world, R } = this.ctx.physics, q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), g = groups(GROUP.STATIC | GROUP.CAMERA_BLOCK);
    for (const [x0, z0, x1, z1, y0, y1] of p.walls) { const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.05) continue; q.setFromAxisAngle(up, Math.atan2(-(z1 - z0), x1 - x0)); this.ctx.physics.setSurface(world.createCollider(R.ColliderDesc.cuboid(l / 2 + 0.02, (y1 - y0) / 2, 0.09).setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).setRotation(q).setCollisionGroups(g)), 'concrete'); }
    for (const [cx, cy, cz, hx, hy, hz, ry] of p.decks) { q.setFromAxisAngle(up, ry); this.ctx.physics.setSurface(world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz).setRotation(q).setCollisionGroups(g)), 'concrete'); }
  }
  /** Height of the rendered ground without kerbs; same cells as tools/city/ground.py. */
  height(x: number, z: number) {
    const X = Math.min(559.9, Math.max(-540, x)), Z = Math.min(479.9, Math.max(-520, z)), tx = -540 + Math.floor((X + 540) / 128) * 128, tz = -520 + Math.floor((Z + 520) / 128) * 128, c = tx + 128 > -290 && tx < 290 && tz + 128 > -240 && tz < 240 ? 2 : 4;
    const a = Math.min(1100 / c - 1, Math.floor((X + 540) / c)), b = Math.min(1000 / c - 1, Math.floor((Z + 520) / c)), f = (X + 540) / c - a, g = (Z + 520) / c - b, h = this.heights, o = b * c * 1101 + a * c, r = c * 1101, h00 = h[o], h11 = h[o + r + c];
    return f >= g ? h00 + (h[o + c] - h00) * f + (h11 - h[o + c]) * g : h00 + (h11 - h[o + r]) * f + (h[o + r] - h00) * g;
  }
  update(dt: number) {
    const { camera, env } = this.ctx; camera.updateMatrixWorld(); (U.uCam.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld); this.instances.update(camera);
    const h = env.hour, eve = h > 12 ? THREE.MathUtils.clamp(h < 21.5 ? 0.62 : 0.62 - (h - 21.5) * 0.24, 0.05, 1) : h < 5 ? 0.05 : h < 8 ? 0.45 : 0.2; const life = U.uLife.value as THREE.Vector4; life.x = THREE.MathUtils.lerp(0.5, 0.004, THREE.MathUtils.smoothstep(env.night, 0, 0.8)); life.y = THREE.MathUtils.smoothstep(env.night, 0.12, 0.7) * eve; life.z = THREE.MathUtils.smoothstep(env.night, 0.25, 0.6); life.w += dt;
    const mon = env.date.getMonth() + env.date.getDate() / 31; (U.uSeason.value as THREE.Vector4).set(1, mon < 2.5 || mon > 11 ? 1 : mon > 10 ? mon - 10 : 0, mon > 9 && mon < 11.6 ? 1 : 0, 0);
    if ((this.timer -= dt) < 0) { this.timer = 0.4; void this.tiles.step(U.uCam.value, 1).catch(() => {}); }
  }
}
/** Quantised positions are stored with a node matrix; apply it, so that levels share one space. */
function bakeMatrix(g: THREE.BufferGeometry, m: THREE.Matrix4) {
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(a, i * 3); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeBoundingSphere();
}
export function createSystems(): ISystem[] { return [new World()]; }
