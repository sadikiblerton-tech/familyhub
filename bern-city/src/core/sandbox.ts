// Lighting test scene (?sandbox): neutral terrain, material spheres, a small street with facade, roofed passage and a room.
// Only for judging light, weather, camera and input. Not part of the game world.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Game } from './game';
import { GROUP, type GameContext, type ISystem, type Surface } from './types';
import { STEP, groups } from '../physics/physics';
import type RAPIER from '@dimforge/rapier3d-compat';

/** Paints a tileable texture set from a height/colour function. */
function surface(size: number, repeat: number, f: (x: number, y: number, n: (c: number, s?: number) => number) => { h: number; c: [number, number, number]; r: number }, strength: number) {
  const N = size, grids = new Map<string, Float32Array>(); let seed = 11; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  let X = 0, Y = 0; const noise = (c: number, s = 0) => { const k = c + '_' + s; let g = grids.get(k); if (!g) grids.set(k, g = Float32Array.from({ length: c * c }, rnd)); const fx = X * c, fy = Y * c, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), p = (q: number, w: number) => g![((j + w) % c) * c + ((i + q) % c)]; return (p(0, 0) * (1 - a) + p(1, 0) * a) * (1 - b) + (p(0, 1) * (1 - a) + p(1, 1) * a) * b; };
  const H = new Float32Array(N * N), col = new Uint8Array(N * N * 4), rm = new Uint8Array(N * N * 4), nm = new Uint8Array(N * N * 4);
  for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, o++) { X = x / N; Y = y / N; const q = f(X, Y, noise); H[o] = q.h; for (let c = 0; c < 3; c++) col[o * 4 + c] = Math.max(0, Math.min(255, q.c[c] * 255)); col[o * 4 + 3] = 255; rm[o * 4] = 255; rm[o * 4 + 1] = q.r * 255; rm[o * 4 + 2] = 0; rm[o * 4 + 3] = 255; }
  for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, o++) { const dx = (H[y * N + (x + 1) % N] - H[y * N + (x + N - 1) % N]) * strength, dy = (H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]) * strength, l = Math.hypot(dx, dy, 1); nm[o * 4] = (-dx / l * 0.5 + 0.5) * 255; nm[o * 4 + 1] = (-dy / l * 0.5 + 0.5) * 255; nm[o * 4 + 2] = (1 / l * 0.5 + 0.5) * 255; nm[o * 4 + 3] = 255; }
  const t = (d: Uint8Array, srgb: boolean) => { const q = new THREE.DataTexture(d, N, N); q.wrapS = q.wrapT = THREE.RepeatWrapping; q.repeat.setScalar(repeat); q.magFilter = THREE.LinearFilter; q.minFilter = THREE.LinearMipmapLinearFilter; q.generateMipmaps = true; q.anisotropy = 8; if (srgb) q.colorSpace = THREE.SRGBColorSpace; q.needsUpdate = true; return q; };
  return { map: t(col, true), normalMap: t(nm, false), roughnessMap: t(rm, false) };
}

export class Sandbox implements ISystem {
  readonly id = 'sandbox'; private ctx!: GameContext; private body!: RAPIER.RigidBody; private ctl!: RAPIER.KinematicCharacterController; private col!: RAPIER.Collider;
  private fig = new THREE.Group(); private pos = new THREE.Vector3(0, 0, 9); private prev = this.pos.clone(); private vel = new THREE.Vector3(); private heading = Math.PI; private vy = 0; private walked = 0; private steps = 0; private lamp!: THREE.SpotLight; private bulb!: THREE.MeshStandardMaterial; private room!: THREE.PointLight;
  constructor(private game: Game) {}
  async init(ctx: GameContext) {
    this.ctx = ctx; const { scene, env, physics } = ctx, phys = this.game.physics;
    const mat = (p: THREE.MeshStandardMaterialParameters, wet = true, puddles = false) => { const m = new THREE.MeshStandardMaterial(p); if (wet) env.registerWet(m, { puddles }); return m; };
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, s: Surface | null = 'concrete', ry = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; scene.add(o); if (s) physics.addStaticMesh(o, s); return o; };
    const asphalt = mat({ ...surface(512, 30, (x, y, n) => { const g = n(170) * 0.55 + n(90, 1) * 0.45, b = n(5) * 0.5 + n(13, 1) * 0.5, v = 0.245 + 0.1 * g + 0.045 * b; return { h: g, c: [v, v * 1.0, v * 1.01], r: 0.82 + 0.12 * g }; }, 2.2), roughness: 1 }, true, true);
    const slab = mat({ ...surface(512, 4, (x, y, n) => { const u = (x * 2) % 1, w = (y * 2) % 1, e = Math.min(u, 1 - u, w, 1 - w), j = Math.min(1, e / 0.011), g = n(110) * 0.5 + n(12) * 0.5, v = (0.56 + 0.09 * (g - 0.5) + 0.04 * n(2, 3)) * (0.55 + 0.45 * j); return { h: j * 2 + g * 0.25, c: [v, v * 0.985, v * 0.95], r: 0.86 }; }, 1.6), roughness: 1 }, true, true);
    const grass = mat({ ...surface(512, 60, (x, y, n) => { const g = n(120) * 0.6 + n(60, 2) * 0.4, b = n(7); return { h: g * 3, c: [0.25 + 0.13 * g + 0.05 * b, 0.31 + 0.15 * g, 0.15 + 0.06 * g], r: 0.95 }; }, 1.4), roughness: 1 });
    const render = mat({ ...surface(512, 1, (x, y, n) => { const g = n(128) * 0.6 + n(64) * 0.4, d = n(4) * 0.5 + n(9) * 0.5, v = 0.80 + 0.03 * g + 0.035 * (d - 0.5); return { h: g, c: [v, v * 0.975, v * 0.925], r: 0.93 }; }, 1.2), roughness: 1 });
    const conc = mat({ ...surface(512, 1, (x, y, n) => { const g = n(140) * 0.5 + n(16) * 0.5, hole = Math.hypot(((x * 2) % 1) - 0.5, ((y * 2) % 1) - 0.5) < 0.012 ? 0 : 1, v = (0.60 + 0.10 * (g - 0.5) + 0.06 * (n(3) - 0.5)) * (0.6 + 0.4 * hole); return { h: hole + g * 0.2, c: [v, v * 0.99, v * 0.965], r: 0.85 }; }, 1.2), roughness: 1 });
    // Terrain with a soft hill in the distance.
    const g = new THREE.PlaneGeometry(1600, 1600, 160, 160).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z); p.setY(i, -0.06 + Math.max(0, d - 130) * 0.05 * (1 + 0.6 * Math.sin(x * 0.01) + 0.5 * Math.cos(z * 0.013))); } g.computeVertexNormals(); add(g, grass, 0, 0, 0, 'grass');
    add(new THREE.BoxGeometry(7, 0.3, 110, 1, 1, 55), asphalt, 0, -0.15, 0, 'asphalt'); const uvW = (geo: THREE.BufferGeometry, k: number) => { const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv; for (let i = 0; i < P.count; i++) { const ny = Math.abs(N.getY(i)), nx = Math.abs(N.getX(i)); U.setXY(i, (ny > 0.6 ? P.getX(i) : nx > 0.6 ? P.getZ(i) : P.getX(i)) * k, (ny > 0.6 ? P.getZ(i) : P.getY(i)) * k); } return geo; };
    asphalt.map!.repeat.setScalar(1); asphalt.normalMap!.repeat.setScalar(1); asphalt.roughnessMap!.repeat.setScalar(1); for (const m of [slab]) { m.map!.repeat.setScalar(1); m.normalMap!.repeat.setScalar(1); m.roughnessMap!.repeat.setScalar(1); }
    scene.traverse((o) => { const m = o as THREE.Mesh; if (m.material === asphalt) uvW(m.geometry, 0.55); });
    for (const s of [-1, 1]) { add(uvW(new THREE.BoxGeometry(2.6, 0.3, 110, 1, 1, 55), 1), slab, s * 4.95, -0.02, 0, 'sidewalk'); add(uvW(new THREE.BoxGeometry(0.16, 0.3, 110, 1, 1, 55), 0.6), conc, s * 3.58, -0.02, 0, 'concrete'); }
    // Block with recessed windows, plinth and balconies.
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b0e10, roughness: 0.05, metalness: 0, specularIntensity: 1, ior: 1.52, envMapIntensity: 1 }), frame = mat({ color: 0xe6e4de, roughness: 0.45 }), lit = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffc98a, emissiveIntensity: 0.5, roughness: 0.2 });
    const facade = (x: number, z: number, ry: number, cols: number, rows: number) => {
      const G = new THREE.Group(); G.position.set(x, 0, z); G.rotation.y = ry; const W = cols * 3.2, Hh = rows * 2.8 + 0.6; const sh = new THREE.Shape(); sh.moveTo(-W / 2, 0); sh.lineTo(W / 2, 0); sh.lineTo(W / 2, Hh); sh.lineTo(-W / 2, Hh); sh.closePath();
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) { const cx = -W / 2 + 1.6 + c * 3.2, cy = 0.95 + r * 2.8, h = new THREE.Path(); h.moveTo(cx - 0.8, cy); h.lineTo(cx - 0.8, cy + 1.45); h.lineTo(cx + 0.8, cy + 1.45); h.lineTo(cx + 0.8, cy); h.closePath(); sh.holes.push(h);
        const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.35), (c * 7 + r * 5) % 4 === 0 ? lit : glass); gl.position.set(cx, cy + 0.72, 0.1); G.add(gl); for (const [w, hh, px, py] of [[1.6, 0.07, 0, 0.035], [1.6, 0.07, 0, 1.415], [0.07, 1.45, -0.765, 0.725], [0.07, 1.45, 0.765, 0.725], [0.06, 1.45, 0.1, 0.725]]) { const f = new THREE.Mesh(new RoundedBoxGeometry(w, hh, 0.07, 2, 0.012), frame); f.position.set(cx + px, cy + py, 0.12); G.add(f); } const sill = new THREE.Mesh(new RoundedBoxGeometry(1.72, 0.045, 0.2, 2, 0.01), conc); sill.position.set(cx, cy - 0.01, 0.34); G.add(sill); }
      const w = new THREE.ExtrudeGeometry(sh, { depth: 0.28, bevelEnabled: false }); const U = w.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * 0.4, U.getY(i) * 0.4); G.add(new THREE.Mesh(w, render)); const body = new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, Hh - 0.02, 11), render); body.position.set(0, Hh / 2, -5.52); G.add(body); const roof = new THREE.Mesh(new RoundedBoxGeometry(W + 0.7, 0.28, 12.2, 2, 0.02), conc); roof.position.set(0, Hh + 0.14, -5.4); G.add(roof); const pl = new THREE.Mesh(new RoundedBoxGeometry(W + 0.06, 0.62, 0.06, 2, 0.015), conc); pl.position.set(0, 0.3, 0.3); G.add(pl);
      G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = m.receiveShadow = true; }); scene.add(G); physics.addStaticMesh(G, 'concrete');
    };
    facade(-7.5, -6, Math.PI / 2, 7, 4); facade(8.2, -26, -Math.PI / 2, 5, 8);
    // Covered passage: occlusion, rain shelter.
    add(uvW(new RoundedBoxGeometry(5, 0.3, 9, 3, 0.04), 0.5), conc, 9.2, 2.75, 3); for (const [x, z] of [[7.0, -1], [7.0, 7], [11.4, -1], [11.4, 7]]) add(new THREE.CylinderGeometry(0.16, 0.16, 2.6, 40), conc, x, 1.3, z); add(uvW(new RoundedBoxGeometry(5.2, 0.2, 9.4, 2, 0.02), 1), slab, 9.2, 0.02, 3, 'sidewalk');
    // Room with window openings for interior exposure.
    const room = new THREE.Group(), wall = new THREE.MeshStandardMaterial({ color: 0xd9d4ca, roughness: 0.95 }), wood = new THREE.MeshStandardMaterial({ color: 0x8a6444, roughness: 0.5 }); const b = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); room.add(o); };
    b(6, 0.2, 5, 0, -0.02, 0, wood); b(6.4, 0.2, 5.4, 0, 2.7, 0, wall); b(0.2, 2.6, 5, 3.1, 1.3, 0, wall); b(6.4, 2.6, 0.2, 0, 1.3, -2.6, wall); b(2, 2.6, 0.2, -2.2, 1.3, 2.6, wall); b(3.2, 2.6, 0.2, 1.6, 1.3, 2.6, wall); b(1.2, 0.5, 0.2, -0.6, 2.35, 2.6, wall); b(0.2, 0.9, 5, -3.1, 0.45, 0, wall); b(0.2, 0.4, 5, -3.1, 2.4, 0, wall); b(0.2, 1.4, 1, -3.1, 1.5, -2, wall); b(0.2, 1.4, 1, -3.1, 1.5, 2, wall); b(1.4, 0.05, 0.8, 1.2, 0.76, -1, wood); for (const sx of [-0.62, 0.62]) for (const sz of [-0.33, 0.33]) b(0.05, 0.74, 0.05, 1.2 + sx, 0.38, -1 + sz, wood);
    room.position.set(14, 0.1, 22); room.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = m.receiveShadow = true; }); scene.add(room); physics.addStaticMesh(room, 'wood'); this.env.addIndoorVolume({ center: [14, 1.4, 22], half: [3.1, 1.35, 2.6], sky: 0.06, ambient: [0.5, 0.47, 0.42] });
    this.room = new THREE.PointLight(0xffe0bd, 3.2, 9, 2); this.room.position.set(14, 2.3, 22); scene.add(this.room);
    // Material spheres.
    const S: THREE.Material[] = [mat({ color: 0xbdbdbd, roughness: 1 }), mat({ color: 0xbdbdbd, roughness: 0.5 }), mat({ color: 0x808080, roughness: 0.18 }), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, metalness: 1, roughness: 0.05 }), new THREE.MeshStandardMaterial({ color: 0xcfcfcf, metalness: 1, roughness: 0.35 }), new THREE.MeshPhysicalMaterial({ color: 0x1c3f5e, metalness: 0.4, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.03 }), mat({ color: 0x9a3b2c, roughness: 0.9 }), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.22 })];
    S.forEach((m, i) => add(new THREE.SphereGeometry(0.4, 64, 48), m, -4.9, 0.53, 3.2 - i * 1.1));
    // Street lamp, working at night.
    add(new THREE.CylinderGeometry(0.05, 0.08, 5.2, 32), new THREE.MeshStandardMaterial({ color: 0x6b6f72, metalness: 0.7, roughness: 0.45 }), 4.2, 2.6, -2); this.bulb = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffdcae, emissiveIntensity: 0 }); const hd = add(new RoundedBoxGeometry(0.7, 0.09, 0.22, 3, 0.03), new THREE.MeshStandardMaterial({ color: 0x55595c, roughness: 0.5, metalness: 0.5 }), 3.9, 5.22, -2, null); const led = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.15).rotateX(Math.PI / 2), this.bulb); led.position.y = -0.047; hd.add(led);
    this.lamp = new THREE.SpotLight(0xffd9ab, 0, 24, 1.15, 0.7, 2); this.lamp.position.set(3.8, 5.1, -2); this.lamp.target.position.set(3.0, 0, -2); scene.add(this.lamp, this.lamp.target);
    // Stand-in figure for camera tests, no game asset.
    const skin = new THREE.MeshStandardMaterial({ color: 0xb58a70, roughness: 0.6 }), coat = mat({ color: 0x39424a, roughness: 0.9 }), pants = mat({ color: 0x23262b, roughness: 0.9 }); const limb = (r: number, h: number, m: THREE.Material, x: number, y: number) => { const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, h, 8, 20), m); o.position.set(x, y, 0); o.castShadow = o.receiveShadow = true; this.fig.add(o); return o; }; limb(0.17, 0.38, coat, 0, 1.2).scale.set(1.15, 1, 0.75); limb(0.1, 0.06, skin, 0, 1.63); limb(0.07, 0.72, pants, 0.09, 0.45); limb(0.07, 0.72, pants, -0.09, 0.45); limb(0.05, 0.5, coat, 0.25, 1.12); limb(0.05, 0.5, coat, -0.25, 1.12); scene.add(this.fig); this.fig.userData.noHeight = true;
    const R = physics.R; this.body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.pos.x, 0.9, this.pos.z)); this.col = physics.world.createCollider(R.ColliderDesc.capsule(0.6, 0.28).setCollisionGroups(groups(GROUP.PLAYER)), this.body); this.ctl = physics.world.createCharacterController(0.02); this.ctl.enableAutostep(0.28, 0.15, false); this.ctl.enableSnapToGround(0.3);
    this.game.camera.setSubject({ kind: 'foot', height: 1.75, body: this.body, position: (o) => o.lerpVectors(this.prev, this.pos, phys.alpha), heading: () => this.heading, velocity: (o) => o.copy(this.vel) }); this.game.camera.snap(Math.PI);
    ctx.ui.addInteraction({ id: 'sb', label: 'Lampe schalten', position: new THREE.Vector3(4.2, 1, -2), radius: 1.9, act: () => { this.force = !this.force; ctx.audio.play('switch'); } });
  }
  private force = false;
  private get env() { return this.game.env; }
  fixedUpdate(dt: number) {
    const i = this.ctx.input, d = this.game.camera.moveDir(i.move.x, i.move.y, new THREE.Vector3()), sp = (i.held('sprint') ? 4.6 : 1.5); d.multiplyScalar(sp); this.vel.x += (d.x - this.vel.x) * (1 - Math.exp(-dt * 8)); this.vel.z += (d.z - this.vel.z) * (1 - Math.exp(-dt * 8)); this.vy -= 9.81 * dt; if (i.pressed('jump') && this.ctl.computedGrounded()) this.vy = 3.4;
const { move: m, grounded } = this.game.physics.moveCharacter(this.ctl, this.col, { x: this.vel.x * dt, y: this.vy * dt, z: this.vel.z * dt }, groups(0xffff, GROUP.STATIC)); if (grounded) this.vy = Math.max(this.vy, -0.5); this.prev.copy(this.pos); const t = this.body.translation(); this.pos.set(t.x + m.x, t.y + m.y - 0.9, t.z + m.z); this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y + 0.9, z: this.pos.z });
    const s = Math.hypot(this.vel.x, this.vel.z); if (s > 0.2) { const h = Math.atan2(this.vel.x, this.vel.z), e = Math.atan2(Math.sin(h - this.heading), Math.cos(h - this.heading)); this.heading += e * (1 - Math.exp(-dt * 10)); this.walked += s * dt; if (this.walked - this.steps > 0.72) { this.steps = this.walked; const q = this.ctx.physics.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.5); if (q) this.ctx.audio.play('footstep_' + q.surface, this.pos); } }
  }
  update() {
    const phys = this.game.physics; this.fig.position.lerpVectors(this.prev, this.pos, phys.alpha); this.fig.rotation.y = this.heading; this.fig.visible = this.game.camera.mode !== 'first';
    const on = this.force ? 1 : THREE.MathUtils.smoothstep(this.env.night, 0.25, 0.6); this.lamp.intensity = 9 * on; this.bulb.emissiveIntensity = 7 * on;
  }
  get figure() { return this.fig; }
  static readonly step = STEP;
}
