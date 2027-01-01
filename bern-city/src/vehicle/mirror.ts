// Working rear-view mirrors in the cockpit: one small render target per mirror, one mirror refreshed per frame.
import * as THREE from 'three';
import type { GameContext } from '../core/types';
import type { Vehicle } from './vehicle';
const DEF = [['MIRROR_C', 256, 72, 26, 0, .0], ['MIRROR_L', 192, 128, 30, .36, .03], ['MIRROR_R', 192, 128, 30, -.36, .03]] as const;
export class MirrorRig {
  private rt: THREE.WebGLRenderTarget[]; private mat: THREE.MeshBasicMaterial[]; private cam = new THREE.PerspectiveCamera(20, 3, .3, 260); private car: Vehicle | null = null; private old: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []; private i = 0; private busy = false;
  constructor(private ctx: GameContext) { this.rt = DEF.map(d => new THREE.WebGLRenderTarget(d[1], d[2], { type: THREE.HalfFloatType })); this.mat = this.rt.map(r => { r.texture.wrapS = THREE.RepeatWrapping; r.texture.repeat.x = -1; return new THREE.MeshBasicMaterial({ map: r.texture, name: 'mirror', fog: false, color: '#c8ccd0' }); }); }
  private attach(v: Vehicle | null): void { for (const [m, o] of this.old) m.material = o; this.old = []; this.car = v; if (!v) return; DEF.forEach((d, i) => { if (v.has(d[0])) v.node(d[0]).traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === 'mirror') { this.old.push([m, m.material]); m.material = this.mat[i]; } }); }); }
  /** Renders only while the camera is inside the driven car. */
  update(v: Vehicle | null): void {
    if (this.busy) return; const c = this.ctx, inside = v && v.has('A_EYE') && v.node('A_EYE').getWorldPosition(new THREE.Vector3()).distanceTo(c.camera.position) < .6 ? v : null; if (inside !== this.car) this.attach(inside); if (!inside) return;
    const k = this.i = (this.i + 1) % DEF.length, d = DEF[k]; if (!inside.has(d[0])) return; const p = inside.node(d[0]).getWorldPosition(new THREE.Vector3()), h = new THREE.Vector3(d[4] * .22, d[5] * -1, -1).applyQuaternion(inside.object.quaternion); this.cam.fov = d[3]; this.cam.aspect = d[1] / d[2]; this.cam.updateProjectionMatrix(); this.cam.position.copy(p); if (!k) this.cam.position.add(new THREE.Vector3(0, 0, -2.6).applyQuaternion(inside.object.quaternion)); this.cam.lookAt(p.add(h.multiplyScalar(20)));
    const r = c.renderer, t = r.getRenderTarget(), a = r.shadowMap.autoUpdate, vis = inside.object.visible; this.busy = true; inside.object.visible = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt[k]); r.clear(); r.render(c.scene, this.cam); r.setRenderTarget(t); r.shadowMap.autoUpdate = a; inside.object.visible = vis; this.busy = false;
  }
  dispose(): void { this.attach(null); this.rt.forEach(r => r.dispose()); this.mat.forEach(m => m.dispose()); }
}
