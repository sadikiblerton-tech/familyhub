// System 'world': city geometry, vegetation, far terrain, static colliders.
import * as THREE from 'three';
import { GROUP, type GameContext, type ISystem } from '../core/types';
import { groups } from '../physics/physics';
import { cityMaterial, cityDepthMaterial, initShared, LOD, U } from './material';
import { loadLayers } from './textures';
import { LodInstances } from './lod';
import { Tiles } from './tiles';
import { Vegetation } from './vegetation';
import { Far } from './far';
import { irisBed } from './iris';
import { Cores, type Footprint } from './cores';

export interface SiteInfo { [k: string]: unknown }
interface Phys { walls: number[][]; decks: number[][]; access: Record<string, unknown>[]; sleepers: number[][] }

export class World implements ISystem {
  readonly id = 'world'; group = new THREE.Group(); instances = new LodInstances(); tiles!: Tiles; vegetation!: Vegetation; far!: Far; site: SiteInfo = {}; access: Phys['access'] = [];
  private cores!: Cores; private irises!: THREE.Group; private mBuild!: THREE.Material; private ctx!: GameContext; private timer = 0; heights!: Float32Array;

  async init(ctx: GameContext, progress: (f: number, label: string) => void = () => {}) {
    this.ctx = ctx; const { assets, quality, env, scene } = ctx; initShared(); this.group.name = 'world'; scene.add(this.group);
    const low = quality.key === 'performance', size = low || quality.mobile ? 512 : 1024; LOD.set(low ? 20 : quality.key === 'balanced' ? 34 : quality.key === 'high' ? 46 : 60, low ? 60 : quality.key === 'balanced' ? 120 : 170, 4, quality.drawDistance);
    progress(0, 'Texturen'); const tex = loadLayers(assets, size, quality.anisotropy, (f) => progress(f * 0.5, 'Texturen'));
    const [rooms, grime, lowf, head, inst, phys, site, mods, terr] = await Promise.all([assets.texture('textures/rooms.jpg', { srgb: true }), assets.texture('textures/grime.jpg'), assets.texture('world/ortho/lowfreq.jpg', { srgb: true }), assets.json<{ sets: [string, number, number, number][] }>('models/props/instances.json'), assets.bin('models/props/instances.bin'), assets.json<Phys>('models/props/physics.json'), assets.json<SiteInfo>('models/interior/site.json'), assets.gltf('models/props/modules.glb'), assets.bin('world/terrain.bin')]);
    for (const t of [grime, lowf]) { t.flipY = false; t.needsUpdate = true; }
    const signs = await assets.texture('textures/signs.png', { srgb: true }).catch(() => null);
    const arr = await tex; U.uAlb.value = arr.albedo; U.uNrm.value = arr.normal; U.uRooms.value = rooms; U.uGrime.value = grime; U.uLow.value = lowf; U.uSigns.value = signs ?? rooms; this.site = site; this.access = phys.access; this.heights = new Float32Array(terr);
    const mInst = cityMaterial({ inst: true }), mGround = cityMaterial({ ground: true }), mDecal = cityMaterial({ ground: true, decal: true }), mBuild = cityMaterial({}); this.mBuild = mBuild; mBuild.shadowSide = THREE.DoubleSide; // roofs are planes that look up: with back faces alone the sun went through them
    env.registerWet(mGround, { puddles: true }); env.registerWet(mDecal); env.registerWet(mBuild); env.registerWet(mInst);
    const geo = new Map<string, THREE.BufferGeometry>(); mods.scene.updateMatrixWorld(true);
    mods.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const g = m.geometry.clone(), nm = this.key(m); bakeMatrix(g, m.matrixWorld); geo.set(nm, g); } });
    this.instances.shadowDistance = quality.shadowDistance; this.instances.farShadow = !low; this.instances.cheapShadow = low; this.instances.build(new Float32Array(inst), head.sets, (n, i) => geo.get(`${n}@${i}`) ?? null, mInst, cityDepthMaterial()); this.group.add(this.instances.group);
    progress(0.6, 'Quartier'); this.tiles = new Tiles(ctx, { ground: mGround, decal: mDecal, build: mBuild, rail: mBuild }); await this.tiles.init(); this.group.add(this.tiles.group); this.tiles.radius = quality.mobile ? 520 : 1400;
    this.cores = new Cores(await assets.json<Footprint[]>('world/buildings.json'), 'Waldmannstrasse 25', [22.3, 25.1]); this.group.add(this.cores.group); this.irises = irisBed((x, z) => this.height(x, z)); this.group.add(this.irises);
    this.colliders(phys); const c = new THREE.Vector3(161, 8, -89), total = this.tiles.tiles.filter((t) => this.tiles.dist(t, c) < 90).length; let k = 0;
    while (!this.tiles.ready(c, 90) && k < 40) { await this.tiles.step(c, 2); progress(0.6 + 0.35 * Math.min(1, ++k / total), 'Quartier'); }
    progress(0.95, 'Bäume'); this.vegetation = new Vegetation(ctx, (x, z) => this.height(x, z)); await this.vegetation.init(); this.group.add(this.vegetation.group); this.extras(); this.far = new Far(ctx); await this.far.init(); this.group.add(this.far.group); this.trunks(); this.furniture(geo); progress(1, 'Quartier');
  }
  private key(m: THREE.Mesh) { let o: THREE.Object3D | null = m; while (o) { const n = (o.userData.name as string) || o.name; if (/@|_?\d$/.test(n)) { const a = n.match(/^(.*?)@?(\d)$/); if (a) return `${a[1]}@${a[2]}`; } o = o.parent; } return m.name; }
  private colliders(p: Phys) {
    const { world, R } = this.ctx.physics, q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), g = groups(GROUP.STATIC | GROUP.CAMERA_BLOCK);
    for (const [x0, z0, x1, z1, y0, y1] of p.walls) { const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.05) continue; q.setFromAxisAngle(up, Math.atan2(-(z1 - z0), x1 - x0)); this.ctx.physics.setSurface(world.createCollider(R.ColliderDesc.cuboid(l / 2 + 0.02, (y1 - y0) / 2, 0.09).setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).setRotation(q).setCollisionGroups(g)), 'concrete'); }
    for (const [cx, cy, cz, hx, hy, hz, ry] of p.decks) { q.setFromAxisAngle(up, ry); this.ctx.physics.setSurface(world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz).setRotation(q).setCollisionGroups(g)), 'concrete'); }
  }
  /** Pool of street lights. */
  private extras() {
    for (const s of this.instances.sets) if (s.name === 'lamp' || s.name === 'lampp') for (let i = s.off; i < s.off + s.count; i++) { const o = i * 13, d = this.instances.data, arm = s.name === 'lamp' ? 0.85 : 0; this.lamps.push(new THREE.Vector4(d[o] + Math.sin(d[o + 3]) * arm, d[o + 1] + (s.name === 'lamp' ? 7.5 : 4.35), d[o + 2] + Math.cos(d[o + 3]) * arm, s.name === 'lamp' ? 1 : 0.34)); }
    this.pools();
    for (let i = 0; i < (this.ctx.quality.key === 'performance' ? 3 : this.ctx.quality.mobile ? 4 : 7); i++) { const l = new THREE.SpotLight(0xffd9ae, 0, 32, 1.22, 0.75, 1.6); l.castShadow = false; l.name = `street_light_${i}`; this.group.add(l, l.target); this.lights.push(l); }
  }
  /** Map of the light of all lamps, 2 m per pixel: a lamp of height h lights a point at distance r with h * h / (h * h + r * r), fading to nothing at 4.5 h. */
  private pools() {
    const W = 550, H = 500, e = new Float32Array(W * H), y = new Float32Array(W * H), best = new Float32Array(W * H), o = new Uint8Array(W * H * 2);
    for (const l of this.lamps) {
      const h = l.w > 0.5 ? 7.5 : 4.35, k = (l.w > 0.5 ? 1 : 0.30) * h ** 2, R = h * 4.5, cx = (l.x + 540) / 2 - 0.5, cz = (l.z + 520) / 2 - 0.5, n = Math.ceil(R / 2);
      for (let j = Math.max(0, Math.floor(cz - n)); j <= Math.min(H - 1, cz + n); j++) for (let i = Math.max(0, Math.floor(cx - n)); i <= Math.min(W - 1, cx + n); i++) { const r = Math.hypot(i - cx, j - cz) * 2, v = k / (h * h + r * r) * Math.max(0, 1 - (r / R) ** 2), q = j * W + i; if (v <= 0) continue; e[q] += v; if (v > best[q]) { best[q] = v; y[q] = l.y - h; } }
    }
    // the height spreads outwards, so that filtering at the rim of a pool does not mix in the empty value
    for (let p = 0; p < 2; p++) for (let q = W + 1; q < W * H - W - 1; q++) if (!best[q]) for (const d of [1, -1, W, -W]) if (best[q + d] > 0) { y[q] = y[q + d]; best[q] = 1e-6; break; }
    for (let q = 0; q < W * H; q++) { o[q * 2] = Math.round(255 * Math.sqrt(Math.min(1, e[q]))); o[q * 2 + 1] = Math.max(0, Math.min(255, Math.round((y[q] + 10) / 60 * 255))); }
    const t = new THREE.DataTexture(o, W, H, THREE.RGFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uLamps.value = t;
  }
  private lamps: THREE.Vector4[] = []; private lights: THREE.SpotLight[] = []; private lampOf: number[] = [];
  /** Nearest lamps get a real light; a changing slot fades in and out. */
  private street(dt: number) {
    const on = (U.uLife.value as THREE.Vector4).z, c = U.uCam.value as THREE.Vector3; if (on <= 0.001) { for (const l of this.lights) l.intensity = 0; return; }
    const f = this.ctx.camera.getWorldDirection(new THREE.Vector3()), want = this.lamps.map((l, i) => ({ i, d: Math.hypot(l.x - c.x - f.x * 12, l.z - c.z - f.z * 12) })).sort((a, b) => a.d - b.d).slice(0, this.lights.length).map((v) => v.i), free = want.filter((i) => !this.lampOf.includes(i));
    this.lights.forEach((l, k) => {
      const cur = this.lampOf[k], keep = cur !== undefined && want.includes(cur), p = cur !== undefined ? this.lamps[cur] : null, full = p ? 30 * p.w * on : 0; l.intensity = THREE.MathUtils.damp(l.intensity, keep ? full : 0, 5, dt);
      if (!keep && l.intensity < 0.4 && free.length) { const n = free.shift()!, q = this.lamps[n]; this.lampOf[k] = n; l.position.set(q.x, q.y, q.z); l.target.position.set(q.x, q.y - 5, q.z); l.target.updateMatrixWorld(); l.updateMatrixWorld(); }
    });
  }
  /** Shows a phase on a traffic light from roads.json (index in `signals`). */
  setSignal(index: number, phase: 'off' | 'red' | 'amber' | 'green') { const s = this.instances.sets.find((s) => s.name === 'signal'); if (!s || index >= s.count) return; const o = (s.off + index) * 13 + 7, v = { off: 0, red: 1, amber: 2, green: 3 }[phase]; if (this.instances.data[o] !== v) { this.instances.data[o] = v; this.instances.dirty = true; } }
  /** Set by the interior while the camera is in a closed room without a view outside (garage with its gate shut, lift cabin): nothing of the city is drawn. */
  covered = false;
  /** Ground height including raised pavements. */
  ground(x: number, z: number) { return this.height(x, z) + (this.vegetation?.grass?.offset(x, z) ?? 0); }
  /** Boxes for solid street furniture, thin posts as cylinders; frames that one can walk through stay free. */
  private furniture(geo: Map<string, THREE.BufferGeometry>) {
    const { world, R } = this.ctx.physics, g = groups(GROUP.STATIC), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), D = this.instances.data;
    const box = /^(bench|postbox|hydrant|barrier|fountain|table|vending|bin|cont_|slide|pingpong|board|rack|bike|dumpster|cabinet|mailbox)/, post = /^(lamp|flagpole|stop|sign|street|signal|mast|bollard)/;
    for (const s of this.instances.sets) {
      const b = box.test(s.name), p = post.test(s.name); if (!b && !p && s.name !== 'shelter') continue; const gg = geo.get(`${s.name}@0`); if (!gg) continue; gg.computeBoundingBox(); const bb = gg.boundingBox!, c = bb.getCenter(new THREE.Vector3()), h = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      const add = (i: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number) => { const o = i * 13; q.setFromAxisAngle(up, D[o + 3]); v.set(cx, cy, cz).applyQuaternion(q); this.ctx.physics.setSurface(world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(D[o] + v.x, D[o + 1] + v.y, D[o + 2] + v.z).setRotation(q).setCollisionGroups(g)), s.name === 'bench' || s.name === 'table' ? 'wood' : 'metal'); };
      for (let i = s.off; i < s.off + s.count; i++) {
        if (b) add(i, c.x, c.y, c.z, h.x, h.y, h.z);
        else if (p) { const t = s.name === 'mast' ? 0.13 : 0.06; add(i, 0, Math.min(h.y, 1.5), 0, t, Math.min(h.y, 1.5), t); }
        else { add(i, c.x, 1.2, bb.min.z + 0.3, h.x - 0.3, 1.2, 0.05); for (const e of [-1, 1]) add(i, c.x + e * (h.x - 0.35), 1.2, c.z - 0.2, 0.05, 1.2, h.z - 0.4); add(i, c.x, bb.max.y - 0.1, c.z, h.x, 0.1, h.z); }
      }
    }
  }
  private trunks() {
    const { world, R } = this.ctx.physics, g = groups(GROUP.STATIC);
    for (const s of this.vegetation.trees.sets) { if (s.name === 'shrub') continue; for (let i = s.off; i < s.off + s.count; i++) { const o = i * 13, d = this.vegetation.trees.data; if (d[o] < -540 || d[o] > 560 || d[o + 2] < -520 || d[o + 2] > 480) continue; if (s.name === 'hedge') { this.ctx.physics.setSurface(world.createCollider(R.ColliderDesc.cuboid(0.5, d[o + 5] / 2, 0.3).setTranslation(d[o], d[o + 1] + d[o + 5] / 2, d[o + 2]).setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d[o + 3])).setCollisionGroups(g)), 'grass'); } else this.ctx.physics.setSurface(world.createCollider(R.ColliderDesc.cylinder(1.6, Math.min(0.4, 0.17 * d[o + 4])).setTranslation(d[o], d[o + 1] + 1.5, d[o + 2]).setCollisionGroups(g)), 'wood'); } }
  }
  /** Height of the rendered ground without kerbs; same cells as tools/city/ground.py. */
  height(x: number, z: number) {
    const X = Math.min(559.9, Math.max(-540, x)), Z = Math.min(479.9, Math.max(-520, z)), tx = -540 + Math.floor((X + 540) / 128) * 128, tz = -520 + Math.floor((Z + 520) / 128) * 128, c = tx + 128 > -290 && tx < 290 && tz + 128 > -240 && tz < 240 ? 2 : 4;
    const a = Math.min(1100 / c - 1, Math.floor((X + 540) / c)), b = Math.min(1000 / c - 1, Math.floor((Z + 520) / c)), f = (X + 540) / c - a, g = (Z + 520) / c - b, h = this.heights, o = b * c * 1101 + a * c, r = c * 1101, h00 = h[o], h11 = h[o + r + c];
    return f >= g ? h00 + (h[o + c] - h00) * f + (h11 - h[o + c]) * g : h00 + (h11 - h[o + r]) * f + (h[o + r] - h00) * g;
  }
  /** True when the ground with its colliders is loaded within `r` metres. */
  ready(p: THREE.Vector3, r = 30) { return this.tiles.ready(p, r); }
  /** Keeps loading the nearest missing tile while play is held. */
  stream(p: THREE.Vector3) { void this.tiles.step(p, 2).catch(() => {}); }
  update(dt: number) {
    const { env } = this.ctx;
    const h = env.hour, eve = h > 12 ? THREE.MathUtils.clamp(h < 21.5 ? 0.62 : 0.62 - (h - 21.5) * 0.24, 0.05, 1) : h < 5 ? 0.05 : h < 8 ? 0.45 : 0.2; const life = U.uLife.value as THREE.Vector4; const li = (env as unknown as { light?: { skyE: number; sunE: number } }).light; life.x = 0.5 * Math.min(1, li ? li.skyE / 2.2 + li.sunE / 60 : 1 - env.night) ** 1.5; // rooms without lamps are darker than the street at night
    const e = env as unknown as { light: { sun: THREE.Color; isMoon: boolean }; sunDir: THREE.Vector3 }, up = e.light.isMoon ? 0 : Math.max(0, e.sunDir.y); (U.uBounce.value as THREE.Vector3).set(e.light.sun.r * 0.187, e.light.sun.g * 0.18, e.light.sun.b * 0.166).multiplyScalar(up); life.y = THREE.MathUtils.smoothstep(env.night, 0.12, 0.7) * eve; life.z = THREE.MathUtils.smoothstep(env.night, 0.25, 0.6); life.w += dt;
    const mon = env.date.getMonth() + env.date.getDate() / 31; (U.uSeason.value as THREE.Vector4).set(1, mon < 2.5 || mon > 11 ? 1 : mon > 10 ? mon - 10 : 0, mon > 9 && mon < 11.6 ? 1 : 0, 0);
    const I = this.ctx.systems.get('interior') as unknown as { openings?: { outside: boolean } } | undefined; if (this.cores.update(this.ctx.camera.position, !!I?.openings && !I.openings.outside)) { /* the wall before the own windows has no holes for the sun: near them it casts nothing */ this.mBuild.shadowSide = this.cores.home!.visible ? THREE.DoubleSide : null; (env as unknown as { csm?: { invalidate(): void } }).csm?.invalidate(); }
    this.street(dt);
    { const c = this.ctx.camera.position; this.irises.visible = Math.hypot(c.x + 34, c.z + 92) < 70; }
    if ((this.timer -= dt) < 0) { this.timer = 0.4; void this.tiles.step(U.uCam.value, 1).catch(() => {}); }
  }
  /** Culling and detail levels for the final camera pose of this frame. */
  lateUpdate() {
    for (const o of [this.instances.group, this.tiles.group, this.vegetation.group, this.far.group]) o.visible = !this.covered; if (this.covered) { this.ctx.camera.updateMatrixWorld(); (U.uCam.value as THREE.Vector3).setFromMatrixPosition(this.ctx.camera.matrixWorld); return; }
    const { camera } = this.ctx; camera.updateMatrixWorld(); (U.uCam.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld); const now = (U.uLife.value as THREE.Vector4).w;
    this.instances.update(camera, now); this.vegetation.update(camera); this.far.update(camera); this.tiles.lod(U.uCam.value);
  }
  /** Draws the scene for a second camera (rear-view mirrors) with its own culling at low detail; the main view culls again afterwards. */
  renderFor(camera: THREE.PerspectiveCamera, range: number, draw: () => void) {
    camera.updateMatrixWorld(); const u = U.uCam.value as THREE.Vector3, keep = u.clone(), G = this.vegetation.grass, lawn = G ? [G.mesh, G.herbs.mesh] : [], vis = lawn.map((m) => m.visible), view = { range, bias: 3 }, now = (U.uLife.value as THREE.Vector4).w; u.setFromMatrixPosition(camera.matrixWorld);
    this.instances.update(camera, now, view); this.vegetation.mirror(camera, view); for (const m of lawn) m.visible = false; draw(); u.copy(keep); lawn.forEach((m, i) => { m.visible = vis[i]; }); this.instances.dirty = this.vegetation.trees.dirty = true;
  }
}
/** Quantised positions are stored with a node matrix; apply it, so that levels share one space. */
function bakeMatrix(g: THREE.BufferGeometry, m: THREE.Matrix4) {
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(a, i * 3); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeBoundingSphere();
}
export function createSystems(): ISystem[] { return [new World()]; }
