// Room reflection probes: small cube captures, one face per frame, filtered with PMREM and kept per room.
import * as THREE from 'three';
import type { GameContext } from '../core/types';

export interface ProbeDef { id: string; /** Building frame. */ min: THREE.Vector3; max: THREE.Vector3; pos: THREE.Vector3; world: THREE.Vector3 }
export class Probes {
  private cam = new THREE.CubeCamera(0.05, 90, new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false })); private pm: THREE.PMREMGenerator;
  private out = new Map<string, { rt: THREE.WebGLRenderTarget; at: number }>(); private job: { d: ProbeDef; face: number; before: () => void; after: () => void } | null = null;
  constructor(private ctx: GameContext) { this.pm = new THREE.PMREMGenerator(ctx.renderer); }
  get busy() { return !!this.job; }
  texture(id: string) { return this.out.get(id)?.rt.texture ?? null; }
  age(id: string) { const o = this.out.get(id); return o ? this.ctx.time.elapsed - o.at : Infinity; }
  /** Made with stand-in textures: draw it again soon. */
  forget(id: string) { const o = this.out.get(id); if (o) o.at = -1e9; }
  request(d: ProbeDef, before: () => void, after: () => void) { if (!this.job) this.job = { d, face: 0, before, after }; }
  /** Draws up to `n` faces; returns the id of a probe that was finished in this call. */
  step(n = 1): string | null {
    const j = this.job; if (!j) return null; const r = this.ctx.renderer, rt = this.cam.renderTarget, old = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, tm = r.toneMapping; this.cam.position.copy(j.d.world);
    if (this.cam.coordinateSystem !== r.coordinateSystem) { this.cam.coordinateSystem = r.coordinateSystem; this.cam.updateCoordinateSystem(); } this.cam.updateMatrixWorld(true); r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; j.before();
    const drawn = j.face >= 6; /* filtering gets a frame of its own */ for (; n > 0 && j.face < 6; n--, j.face++) { r.setRenderTarget(rt as THREE.WebGLCubeRenderTarget, j.face); r.clear(); r.render(this.ctx.scene, this.cam.children[j.face] as THREE.PerspectiveCamera); }
    j.after(); let done: string | null = null;
    if (drawn) { const t = this.pm.fromCubemap(rt.texture); this.out.get(j.d.id)?.rt.dispose(); this.out.set(j.d.id, { rt: t, at: this.ctx.time.elapsed }); done = j.d.id; this.job = null; }
    r.setRenderTarget(old); r.shadowMap.autoUpdate = auto; r.toneMapping = tm; return done;
  }
  dispose() { this.pm.dispose(); this.cam.renderTarget.dispose(); for (const o of this.out.values()) o.rt.dispose(); }
}
