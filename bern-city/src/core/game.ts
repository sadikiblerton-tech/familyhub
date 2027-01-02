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

export class Game {
  ctx!: GameContext; quality!: EngineQuality; renderer!: THREE.WebGLRenderer; scene = new THREE.Scene(); view = new THREE.PerspectiveCamera(55, 1, 0.15, 9000);
  physics = new Physics(); input!: Input; env = new Environment(); pipeline!: Pipeline; camera = new CameraSystem(); ui!: Ui; audio = new AudioEngine(); assets!: Assets; save!: SaveSystem;
  errors: string[] = []; running = false; manual = false;
  private acc = 0; private last = 0; private frames: number[] = []; private modes: IInput['mode'][] = []; private slow = 0; private lost = false; private dead = new Set<string>();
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
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.debug.checkShaderErrors = opts.manual || import.meta.env.DEV;
    this.assets = new Assets(this.renderer, q.anisotropy, q.key === 'performance' ? 1100 : 4096); this.input = new Input(canvas); this.view.far = q.drawDistance;
    if (!opts.manual) this.audio.prewarm();
    progress(0.03, 'Physik'); await this.physics.init();
    const systems = new Map<string, ISystem>();
    this.ctx = { scene: this.scene, camera: this.view, renderer: this.renderer, physics: this.physics, input: this.input, env: this.env, ui: null as never, audio: this.audio, quality: q, assets: this.assets, time: { elapsed: 0, dt: 0 }, systems, get: <T extends ISystem>(id: string) => { const s = systems.get(id); if (!s) throw new Error(`System nicht geladen: ${id}`); return s as T; } };
    this.ui = new Ui(this); this.ctx.ui = this.ui;
    progress(0.06, 'Himmel und Licht'); await this.env.init(this.ctx, q, await this.assets.bin('engine/noise64.bin'));
    this.env.onThunder = (d) => this.audio.thunder(d);
    this.pipeline = new Pipeline(this.renderer, q); await this.camera.init(this.ctx); systems.set('camera', this.camera); this.camera.onCut = () => this.pipeline.snapExposure();
    this.save = new SaveSystem(this.ctx); this.save.enabled = !opts.manual && !opts.sandbox;
    this.resize(); addEventListener('resize', () => this.resize()); window.visualViewport?.addEventListener('resize', () => this.resize());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.ui.toast('Grafik wird neu gestartet', 6000); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; try { this.env.restore(); this.pipeline.snapExposure(); } catch (e) { this.report('context restore', e); } });
    if (opts.sandbox) { progress(0.3, 'Testszene'); const { Sandbox } = await import('./sandbox'); await this.addSystem(new Sandbox(this), progress); }
    else await this.loadPackages(progress, opts.only);
    void this.ui.map.load(this.assets).catch((e) => this.report('map', e));
    // New colliders become visible to ray casts after one step.
    this.physics.step(); progress(0.96, 'Beleuchtung'); this.env.settle();
    if (!this.camera.subject && !this.input.freeDrag && !opts.sandbox) this.overview();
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

  start() { if (this.running) return; this.running = true; this.last = performance.now(); this.renderer.setAnimationLoop((t) => this.frame(t)); }
  stop() { this.running = false; this.renderer.setAnimationLoop(null); }
  private frame(now: number) {
    const raw = (now - this.last) / 1000; this.last = now;
    if (this.lost || document.hidden) return;
    const dt = Math.min(0.1, Math.max(0, raw)); this.frames.push(raw * 1000); if (this.frames.length > 600) this.frames.shift();
    this.simulate(dt); this.renderFrame(dt); this.adapt(raw); this.save.update(dt);
  }
  /** Stops play while it returns true (ground under the player still loading). */
  hold: (() => boolean) | null = null;
  /** Runs input, fixed steps and updates for dt seconds without drawing. */
  simulate(dt: number) {
    const paused = this.ui.paused || this.ui.photoActive || !!this.hold?.(), sys = [...this.ctx.systems.values()];
    this.input.sample(dt); this.camera.look(dt);
    this.ui.update(dt);
    const game = paused ? 0 : dt; this.ctx.time.dt = game; this.ctx.time.elapsed += game;
    if (!paused) {
      this.acc += dt; let n = 0;
      while (this.acc >= STEP - 1e-7 && n < 7) { this.input.beginFixed(); for (const s of sys) this.guard(s, 'fixedUpdate', STEP); this.input.endFixed(); this.physics.step(); this.acc -= STEP; n++; }
      if (n === 7) this.acc = 0; this.acc = Math.max(0, this.acc); this.physics.alpha = Math.min(1, this.acc / STEP);
      for (const s of sys) if (s !== this.camera) this.guard(s, 'update', dt);
    }
    try { this.camera.update(dt); } catch (e) { this.report('camera', e); }
    // The world was loaded first and culls last: mirrors use its instance buffers before the main view does.
    for (let i = sys.length; i-- > 0;) if (sys[i].lateUpdate) this.guard(sys[i], 'lateUpdate', dt);
    this.env.update(this.ui.paused ? 0 : dt);
    const c = this.view; this.audio.listener(c.position, this.fwd.set(0, 0, -1).applyQuaternion(c.quaternion)); this.audio.update(dt, this.env, paused);
    this.input.endFrame();
  }
  private fwd = new THREE.Vector3();
  renderFrame(dt: number) { this.env.preRender(dt, this.view); this.pipeline.render(this.scene, this.view, this.env, dt); }

  /** Dynamic resolution: small steps, 80 % at the lowest, slow to come back. */
  private adapt(raw: number) {
    if (!settings.value.dynamicResolution || this.ui.photoActive) { if (this.pipeline.scale !== 1 && this.ui.photoActive) this.pipeline.setScale(1); return; }
    if (raw > 0.25) return; const target = this.quality.mobile ? 1 / 30 : 1 / 50;
    this.slow = THREE.MathUtils.clamp(this.slow + (raw > target * 1.12 ? raw : raw < target * 0.8 ? -raw * 0.5 : 0), -6, 1.2);
    if (this.slow >= 1.2) { this.slow = 0; this.pipeline.setScale(this.pipeline.scale - 0.07); } else if (this.slow <= -6) { this.slow = 0; this.pipeline.setScale(this.pipeline.scale + 0.05); }
  }
  stats() {
    const f = [...this.frames].sort((a, b) => a - b), avg = f.reduce((a, b) => a + b, 0) / (f.length || 1), i = this.renderer.info;
    return { fps: f.length ? 1000 / avg : 0, low1: f.length ? 1000 / f[Math.min(f.length - 1, Math.floor(f.length * 0.99))] : 0, frameMs: avg, calls: this.pipeline.drawn.calls, triangles: this.pipeline.drawn.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? 0, size: this.pipeline.size, scale: this.pipeline.scale, quality: this.quality.key, systems: [...this.ctx.systems.keys()], errors: this.errors, heapMB: ((performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1048576, assetsMB: this.assets.bytes / 1048576 };
  }
}
