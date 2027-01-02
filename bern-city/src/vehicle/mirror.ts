// Working rear-view mirrors in the cockpit (not on the phone level, there they are polished metal): one small render target per mirror, one mirror refreshed at a time.
// The city is culled again for the mirror camera (World.renderFor), so that houses, trees and ground behind the car are really there.
import * as THREE from 'three';
import { LAYER } from '../render/csm';
import type { GameContext, ISystem } from '../core/types';
import type { Vehicle } from './vehicle';
// node, size on desktops, vertical field of view, sideways and downward aim
const DEF = [['MIRROR_C', 320, 90, 26, 0, .0], ['MIRROR_L', 224, 150, 30, .36, .03], ['MIRROR_R', 224, 150, 30, -.36, .03]] as const;
type WorldLike = ISystem & { renderFor?(c: THREE.PerspectiveCamera, range: number, draw: () => void): void };
export class MirrorRig {
  private rt: THREE.WebGLRenderTarget[]; private mat: THREE.MeshBasicMaterial[]; private cam = new THREE.PerspectiveCamera(20, 3, .3, 260); private car: Vehicle | null = null; private old: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []; private i = 0; private busy = false; private wait = 0; private fresh = 0; private v = new THREE.Vector3(); private f = new THREE.Frustum(); private m = new THREE.Matrix4();
  /** Pause between two refreshes in seconds and sight distance; phones get a smaller picture less often. */
  private gap: number; private range: number;
  constructor(private ctx: GameContext) {
    const q = ctx.quality, low = q.mobile, k = low ? .6 : 1; this.gap = low ? .14 : q.key === 'balanced' ? .05 : 1 / 45; this.range = low ? 110 : 220; this.cam.far = this.range; this.cam.layers.enable(LAYER.MOVING);
    this.rt = DEF.map(d => new THREE.WebGLRenderTarget(Math.round(d[1] * k), Math.round(d[2] * k), { type: THREE.HalfFloatType, samples: low ? 0 : 2 })); this.mat = this.rt.map((r, i) => { if (!i) { r.texture.wrapT = THREE.RepeatWrapping; r.texture.repeat.y = -1; } /* the glass of the centre mirror is mapped upside down */ return new THREE.MeshBasicMaterial({ map: r.texture, name: 'mirror', fog: false, color: '#c8ccd0' }); });
  }
  private attach(v: Vehicle | null): void { for (const [m, o] of this.old) m.material = o; this.old = []; this.car = v; this.fresh = 0; if (!v) return; DEF.forEach((d, i) => { if (v.has(d[0])) v.node(d[0]).traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === 'mirror') { this.old.push([m, m.material]); m.material = this.mat[i]; } }); }); }
  /** Runs after the camera; renders only while the camera is inside the driven car and only mirrors that are in the picture. */
  update(v: Vehicle | null, dt: number): void {
    if (this.busy) return; const c = this.ctx, view = c.camera, inside = v && v.has('A_EYE') && v.node('A_EYE').getWorldPosition(this.v).distanceTo(view.position) < .6 ? v : null; if (inside !== this.car) this.attach(inside); if (!inside) return;
    this.wait -= dt; if (this.fresh >= DEF.length && this.wait > 0) return; this.wait = this.gap;
    view.updateMatrixWorld(); this.f.setFromProjectionMatrix(this.m.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse)); const seen = DEF.map((_, k) => k).filter(k => inside.has(DEF[k][0]) && this.f.containsPoint(inside.node(DEF[k][0]).getWorldPosition(this.v))); if (!seen.length) return;
    const k = this.i = seen.find(a => a > this.i) ?? seen[0]; this.fresh++; this.draw(inside, k);
  }
  private draw(car: Vehicle, k: number): void {
    const c = this.ctx, d = DEF[k], p = car.node(d[0]).getWorldPosition(new THREE.Vector3()), h = new THREE.Vector3(d[4] * .22, d[5] * -1, -1).applyQuaternion(car.object.quaternion); this.cam.fov = d[3]; this.cam.aspect = d[1] / d[2]; this.cam.updateProjectionMatrix(); this.cam.position.copy(p); if (!k) this.cam.position.add(new THREE.Vector3(0, 0, -2.6).applyQuaternion(car.object.quaternion)); this.cam.lookAt(p.add(h.multiplyScalar(20))); this.cam.updateMatrixWorld();
    const r = c.renderer, t = r.getRenderTarget(), a = r.shadowMap.autoUpdate, vis = car.object.visible; this.busy = true; car.object.visible = false; r.shadowMap.autoUpdate = false;
    const go = () => { r.setRenderTarget(this.rt[k]); r.clear(); r.render(c.scene, this.cam); }; const W = c.systems.get('world') as WorldLike | undefined; try { if (W?.renderFor) W.renderFor(this.cam, this.range, go); else go(); } finally { r.setRenderTarget(t); r.shadowMap.autoUpdate = a; car.object.visible = vis; this.busy = false; }
  }
  dispose(): void { this.attach(null); this.rt.forEach(r => r.dispose()); this.mat.forEach(m => m.dispose()); }
}
