// Composition root: creates the context, owns the fixed-step loop, pause modes, statistics and dynamic resolution.
import * as THREE from 'three';
import type { GameContext, IInput, ISystem } from './types';
import { Assets } from './assets';
import { makeQuality, type EngineQuality } from './quality';
import { settings } from './settings';
import { SaveSystem } from './save';
import { loadPackage, PACKAGES } from './registry';
import { Physics, STEP } from '../physics/physics';
import { Input } from '../input/input';
import { Environment } from '../render/environment';
import { Pipeline } from '../render/pipeline';
import { CameraSystem } from '../render/camera';
import { Ui } from '../ui/ui';
import { AudioEngine } from '../audio/audio';
import type { Perches } from '../audio/birds';
import { Ladder, Pacer, PERF, Slices } from './perf';
import { Zones } from './zones';
import { loadGroup } from './packs';
import { updateMatrices } from './matrices';
import { LAYER } from '../render/csm';

/** More than six steps per picture would start a spiral on a slow phone; the game then runs a little slower instead. */
const MAX_STEPS = 6;

export class Game {
  ctx!: GameContext; quality!: EngineQuality; renderer!: THREE.WebGLRenderer; scene = new THREE.Scene(); view = new THREE.PerspectiveCamera(55, 1, 0.15, 9000);
  physics = new Physics(); input!: Input; env = new Environment(); pipeline!: Pipeline; camera = new CameraSystem(); ui!: Ui; audio = new AudioEngine(); assets!: Assets; save!: SaveSystem;
  errors: string[] = []; running = false; manual = false;
  private acc = 0; private last = 0; private frames = new Float32Array(600); private fi = 0; private modes: IInput['mode'][] = []; private list: ISystem[] = []; ladder!: Ladder; readonly pacer = new Pacer(); readonly zones = new Zones(); private cpu = 0; private lost = false; private dead = new Set<string>();
  /** Every error is logged once per system and method; other systems go on. */
  private guard(s: ISystem, m: 'fixedUpdate' | 'update' | 'lateUpdate', dt: number) {
    if (!s[m] || this.dead.has(s.id + m)) return;
    try { s[m]!(dt); this.fails.delete(s.id + m); } catch (e) {
      const n = (this.fails.get(s.id + m) ?? 0) + 1; this.fails.set(s.id + m, n);
      if (n === 1) this.report(`${s.id}.${m}`, e); if (n > 120) { this.dead.add(s.id + m); console.error(`[engine] ${s.id}.${m} deaktiviert`); }
    }
  }
  private fails = new Map<string, number>();
  report(where: string, e: unknown) { const t = `${where}: ${e instanceof Error ? e.message : e}`; this.errors.push(t); console.error(`[engine] ${t}`, e); }

  async init(canvas: HTMLCanvasElement, progress: (f: number, label: string) => void, opts: { manual: boolean; quality?: EngineQuality['key']; sandbox: boolean; only?: string[] }) {
    this.manual = opts.manual;
    const q = this.quality = makeQuality(opts.quality ?? settings.value.quality);
    // The scene is multisampled off-screen, the canvas itself needs neither depth nor antialiasing.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: opts.manual });
    this.view.layers.enable(LAYER.MOVING);
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.debug.checkShaderErrors = opts.manual || import.meta.env.DEV;
    this.assets = new Assets(this.renderer, q.anisotropy, q.key === 'performance' ? 1100 : 4096); this.input = new Input(canvas); this.view.far = q.drawDistance;
    if (!opts.manual) this.audio.prewarm();
    progress(0.03, 'Physik');
    // In the build the physics program is a file of its own (vite.config.ts); the library compiles it from here.
    const W = globalThis as { __rapierWasm?: ArrayBuffer }; if (import.meta.env.PROD) W.__rapierWasm = await this.assets.bin('engine/rapier.wasm'); await this.physics.init(); delete W.__rapierWasm;
    const systems = new Map<string, ISystem>();
    this.ctx = { scene: this.scene, camera: this.view, renderer: this.renderer, physics: this.physics, input: this.input, env: this.env, ui: null as never, audio: this.audio, quality: q, assets: this.assets, time: { elapsed: 0, dt: 0 }, systems, get: <T extends ISystem>(id: string) => { const s = systems.get(id); if (!s) throw new Error(`System nicht geladen: ${id}`); return s as T; } };
    this.ui = new Ui(this); this.ctx.ui = this.ui;
    progress(0.06, 'Himmel und Licht'); await this.env.init(this.ctx, q, await this.assets.bin('engine/noise64.bin'));
    this.env.onThunder = (d) => this.audio.thunder(d);
    this.pipeline = new Pipeline(this.renderer, q); this.ladder = new Ladder(q.lite, () => { if (!this.ui.photoActive) this.pipeline.setScale(PERF.scale); }); await this.camera.init(this.ctx); systems.set('camera', this.camera); this.camera.onCut = () => this.pipeline.snapExposure();
    this.save = new SaveSystem(this.ctx); this.save.enabled = !opts.manual && !opts.sandbox;
    this.resize(); addEventListener('resize', () => this.resize()); window.visualViewport?.addEventListener('resize', () => this.resize());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.ui.toast('Grafik wird neu gestartet', 6000); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.losses++; try { this.pipeline.rebuild(); this.env.restore(); this.pipeline.snapExposure(); this.pacer.reset(performance.now()); this.ladder.hold(3); this.dropMemory(); } catch (e) { this.report('context restore', e); } });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.pacer.reset(performance.now()); this.ladder.hold(1.5); this.acc = 0; } });
    if (opts.sandbox) { progress(0.3, 'Testszene'); const { Sandbox } = await import('./sandbox'); await this.addSystem(new Sandbox(this), progress); }
    else await this.loadPackages(progress, opts.only);
    // New colliders become visible to ray casts after one step.
    this.physics.step(); progress(0.96, 'Beleuchtung'); this.env.settle();
    if (!this.camera.subject && !this.input.freeDrag && !opts.sandbox) this.overview();
    if (!opts.manual) { progress(0.97, 'Darstellung wird vorbereitet'); await this.warm(); }
  }
  /** Builds all shader programs and shadow maps behind the loading screen, so that nothing stops when something appears for the first time. */
  private async warm() {
    const all: THREE.Object3D[] = []; try { await Promise.race([this.renderer.compileAsync(this.scene, this.view), new Promise((r) => setTimeout(r, 20000))]); } catch (e) { this.report('Shader', e); }
    // One tiny picture with everything switched on also uploads buffers and compiles the shadow versions.
    const masks: [THREE.Object3D, number][] = [], cull: THREE.Object3D[] = []; this.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !o.visible && !(o as THREE.InstancedMesh).isInstancedMesh) { all.push(o); o.visible = true; } if (o.layers.mask === 0) { masks.push([o, 0]); o.layers.mask = 1 << LAYER.MOVING; } if ((o as THREE.Mesh).isMesh && o.frustumCulled) { cull.push(o); o.frustumCulled = false; } });
    try { this.env.csm.invalidate(); this.renderFrame(1 / 60); } catch (e) { this.report('Vorwärmen', e); }
    for (const o of all) o.visible = false; for (const [o, m] of masks) o.layers.mask = m; for (const o of cull) o.frustumCulled = true; this.env.csm.invalidate(); this.pipeline.snapExposure(); this.unbuilt();
  }
  /** New shaders and textures reach the graphics chip one at a time, before they are seen for the first time. */
  private async upload() {
    const S = new Slices(4), seen = new Set<THREE.Texture>();
    // Only what is new since the last round, one after the other: the whole scene in one go held up the game for 70 ms.
    for (const m of this.unbuilt()) { if (S.due) await S.rest(); if (this.lost) return; try { this.renderer.compile(m, this.view, this.scene); } catch { /* compiled on first use instead */ } }
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of Array.isArray(m) ? m : [m]) for (const v of Object.values(x)) if ((v as THREE.Texture)?.isTexture && !(v as THREE.Texture).isRenderTargetTexture) seen.add(v as THREE.Texture); });
    for (const t of seen) { if (this.sent.has(t)) continue; this.sent.add(t); if (this.lost) return; await S.rest(); this.renderer.initTexture(t); }
  }
  private sent = new WeakSet<THREE.Texture>(); private built = new WeakMap<THREE.Material, Set<string>>();
  /** One mesh for every material and kind of geometry that has not been seen before; each such pair is a shader program of its own. */
  private unbuilt(): THREE.Mesh[] {
    const out: THREE.Mesh[] = []; this.scene.traverse((o) => { const m = o as THREE.InstancedMesh & THREE.SkinnedMesh; if (!m.isMesh || !m.material) return; const a = m.geometry.attributes, k = `${m.isInstancedMesh ? m.instanceColor ? 2 : 1 : 0}${m.isSkinnedMesh ? 1 : 0}${m.receiveShadow ? 1 : 0}${m.geometry.morphAttributes.position ? 1 : 0}${a.color?.itemSize ?? 0}${a.tangent ? 1 : 0}${a.uv ? 1 : 0}${a.uv1 ? 1 : 0}${a.normal ? 1 : 0}`; let fresh = false; for (const x of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[]) { let s = this.built.get(x); if (!s) this.built.set(x, s = new Set()); if (!s.has(k)) { s.add(k); fresh = true; } } if (fresh) out.push(m); }); return out;
  }
  /** All background work is done. */ complete = false;
  /** Everything that is not needed for the first steps arrives while the game runs: people, the far quarter, the rooms. */
  async background(rooms: () => Promise<void>) {
    const wait = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000)), job = async (name: string, f: () => Promise<unknown>, stay = false) => { for (let i = 0; i < 3 || stay; i++) try { await f(); return; } catch (e) { if (i === 2) this.report(name, e); await wait(Math.min(60, 4 * 1.6 ** Math.min(i, 8))); } };
    void job('Karte', () => this.ui.map.load(this.assets)); void job('Vögel', async () => { this.audio.birds.perches = () => (this.ctx.systems.get('world') as unknown as { vegetation?: { trees?: Perches } } | undefined)?.vegetation?.trees ?? null; this.audio.setBirds(await this.assets.bin('audio/birds.mp3')); }); await job('Figuren', () => loadGroup('people')); for (const s of [...this.ctx.systems.values()]) if (s.late) { await job(s.id, () => s.late!()); await this.upload(); } await job('Wohnung', rooms, true); /* without its rooms the flat cannot be shown, so this one never gives up */ await this.upload(); this.assets.forget(); this.complete = true;
  }
  private async addSystem(s: ISystem, progress: (f: number, label: string) => void): Promise<boolean> {
    try { await s.init(this.ctx, progress); this.ctx.systems.set(s.id, s); return true; } catch (e) { this.report(`${s.id}.init`, e); return false; }
  }
  private async loadPackages(progress: (f: number, label: string) => void, only?: string[]) {
    const list = PACKAGES.filter((p) => !only || only.includes(p.name)), total = list.reduce((a, p) => a + p.weight, 0); let done = 0;
    for (const p of list) {
      const a = 0.1 + 0.84 * done / total, b = 0.1 + 0.84 * (done += p.weight) / total; progress(a, p.label);
      try { const ss = await loadPackage(p.name); for (let i = 0; i < ss.length; i++) await this.addSystem(ss[i], (f, l) => progress(a + (b - a) * (i + Math.min(1, f)) / ss.length, l || p.label)); } catch (e) { this.report(`Paket ${p.name}`, e); }
    }
  }
  /** Without a player the camera hovers over the estate. */
  private overview() { const g = this.physics.groundAt(0, 60, 200, 300); this.view.position.set(0, (g?.y ?? 0) + 1.7, 60); this.camera.yaw = Math.PI; this.camera.pitch = 0; this.camera.play({ blend: 0, update: (_t, _d, p) => { p.pos.copy(this.view.position); } }); this.camera.release(0); this.camera.setFree(true); this.input.freeDrag = true; }

  /** Input modes form a stack: menus and cutscenes restore what was active before. */
  pushMode(m: IInput['mode']) { this.modes.push(this.input.mode); this.input.mode = m; }
  popMode() { this.input.mode = this.modes.pop() ?? 'foot'; }

  resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight); this.pipeline.setSize(w, h); this.view.aspect = w / h; this.view.updateProjectionMatrix();
  }

  /** A second loss in one session means that the graphics memory is short: half the shadow map and less far geometry. */
  losses = 0; private dropMemory() { if (this.losses < 2) return; this.ladder.emergency(); this.ui.toast('Wenig Speicher: Darstellung vereinfacht', 5000); }

  /** Builds the surroundings of the player behind the loading screen and lets light, shadows and figure settle. */
  async arrive(progress: (f: number, label: string) => void) {
    const W = this.ctx.systems.get('world') as unknown as { ready?(p: THREE.Vector3, r: number): boolean; stream?(p: THREE.Vector3): void } | undefined, P = this.ctx.systems.get('player') as unknown as { rig?: { object: THREE.Object3D } } | undefined, t0 = performance.now(), t = () => performance.now() - t0;
    const frame = () => new Promise<void>((r) => setTimeout(r, 16)), at = P?.rig?.object.position; progress(0, 'Umgebung wird geladen'); await frame();
    // A minute is enough for a slow line; after that the game holds itself until the ground has arrived.
    if (W?.ready && at) for (let k = 0; !W.ready(at, 70) && t() < 60000; k++) { W.stream?.(at); progress(1 - 0.97 ** k, 'Umgebung wird geladen'); await frame(); }
    for (let k = 0; k < 4; k++) { this.simulate(1 / 60); if (k === 1) { this.env.settle(); this.env.csm.invalidate(); } this.pipeline.snapExposure(); this.renderFrame(1 / 60); await frame(); } progress(1, 'Bereit');
  }
  start() { if (this.running) return; this.running = true; this.physics.behindScreen = false; this.last = performance.now(); this.pacer.reset(this.last); this.ladder.hold(2.5); this.renderer.setAnimationLoop((t) => this.frame(t)); }
  stop() { this.running = false; this.renderer.setAnimationLoop(null); }
  private frame(now: number) {
    if (this.lost || document.hidden) { this.pacer.reset(now); return; }
    // the notice covers the whole screen: nothing moves and nothing is drawn behind it
    if (this.upright.matches) { this.pacer.reset(now); this.simulate(1 / 60); this.ladder.hold(1); return; }
    const cap = this.ladder.cap; if (!this.pacer.tick(now, cap)) return; const raw = this.pacer.interval, t = performance.now();
    this.frames[this.fi++ % 600] = raw; const dt = Math.min(0.1, this.pacer.dt);
    this.simulate(dt); this.renderFrame(dt); this.cpu = performance.now() - t;
    if (this.ui.paused || this.ui.photoActive || this.held) this.ladder.hold(); else this.ladder.frame(raw, this.cpu, this.pacer.slot(cap)); this.save.update(dt);
  }
  /** A phone held upright only shows the notice to turn it (same condition as in style.css). */ private upright = matchMedia('(orientation:portrait) and (pointer:coarse)');
  /** Stops play while it returns true (ground under the player still loading). */
  hold: (() => boolean) | null = null; private held = false;
  /** Runs input, fixed steps and updates for dt seconds without drawing. */
  simulate(dt: number) {
    const paused = this.ui.paused || this.upright.matches || this.ui.photoActive || (this.held = !!this.hold?.()), sys = this.list; if (sys.length !== this.ctx.systems.size) { sys.length = 0; for (const q of this.ctx.systems.values()) sys.push(q); }
    this.input.sample(dt); this.camera.look(dt);
    this.ui.update(dt);
    const game = paused ? 0 : dt; this.ctx.time.dt = game; this.ctx.time.elapsed += game;
    if (!paused) {
      this.acc += dt; let n = 0;
      while (this.acc >= STEP - 1e-7 && n < MAX_STEPS) { this.input.beginFixed(); for (const s of sys) this.guard(s, 'fixedUpdate', STEP); this.input.endFixed(); this.physics.step(); this.acc -= STEP; n++; }
      if (n === MAX_STEPS) this.acc = Math.min(this.acc, STEP); this.acc = Math.max(0, this.acc); this.physics.alpha = Math.min(1, this.acc / STEP);
      for (const s of sys) if (s !== this.camera) this.guard(s, 'update', dt);
    }
    try { this.camera.update(dt); } catch (e) { this.report('camera', e); }
    // The world was loaded first and culls last: mirrors use its instance buffers before the main view does.
    for (let i = sys.length; i-- > 0;) if (sys[i].lateUpdate) this.guard(sys[i], 'lateUpdate', dt);
    this.env.update(this.ui.paused || this.upright.matches ? 0 : dt);
    const c = this.view; this.audio.listener(c.position, this.fwd.set(0, 0, -1).applyQuaternion(c.quaternion)); this.audio.update(dt, this.env, paused);
    this.input.endFrame();
  }
  private fwd = new THREE.Vector3();
  renderFrame(dt: number) { this.view.updateMatrixWorld(); this.zones.apply(this.ctx.systems, this.env, this.view, this.quality); if (this.quality.lite) updateMatrices(this.scene); this.env.preRender(dt, this.view); this.zones.sunOnFloor(this.env, this.quality.lite); this.pipeline.render(this.scene, this.view, this.env, dt); }

  stats() {
    const f = Array.from(this.frames.subarray(0, Math.min(600, this.fi))).sort((a, b) => a - b), avg = f.reduce((a, b) => a + b, 0) / (f.length || 1), i = this.renderer.info;
    return { fps: f.length ? 1000 / avg : 0, low1: f.length ? 1000 / f[Math.min(f.length - 1, Math.floor(f.length * 0.99))] : 0, frameMs: avg, cpuMs: this.cpu, cap: this.ladder.cap, level: PERF.level, steps: this.ladder.steps, world: PERF.world, calls: this.pipeline.drawn.calls, triangles: this.pipeline.drawn.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? 0, size: this.pipeline.size, scale: this.pipeline.scale, quality: this.quality.key, systems: [...this.ctx.systems.keys()], errors: this.errors, heapMB: ((performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1048576, assetsMB: this.assets.bytes / 1048576 };
  }
}
