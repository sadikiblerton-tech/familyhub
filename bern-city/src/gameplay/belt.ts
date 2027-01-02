// Visible seat belt of the driver: a flat ribbon from the pillar over shoulder and chest to the buckle and back over the lap.
import * as THREE from 'three';
import { LAYER } from '../render/csm';
import type { CharacterRig } from '../character/index';

type V3 = THREE.Vector3; const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const N = 30, W = .0235;
export class Belt {
  readonly mesh: THREE.Mesh; held = false; private mode: 'off' | 'hand' | 'on' | 'back' = 'off'; private back = 0; private pos: THREE.BufferAttribute; private last = V();
  constructor() {
    const g = new THREE.BufferGeometry(), ix: number[] = []; this.pos = new THREE.BufferAttribute(new Float32Array(2 * N * 2 * 3), 3); this.pos.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(2 * N * 2 * 3), 3));
    for (let p = 0; p < 2; p++) for (let i = 0; i < N - 1; i++) { const a = (p * N + i) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'belt', color: 0x17181a, roughness: .72, side: THREE.DoubleSide })); this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.visible = false; this.mesh.name = 'GURT'; this.mesh.layers.set(LAYER.MOVING);
  }
  grab() { this.mode = 'hand'; this.held = true; } lock(_now = false) { this.mode = 'on'; this.held = false; } open() { this.mode = 'back'; this.back = 0; this.held = false; } hide() { this.mode = 'off'; this.mesh.visible = false; }
  /** `at` gives world positions of anchors of the car; `hand` the palm that pulls the belt. */
  update(rig: CharacterRig, at: (n: string) => V3, hand: V3 | null, dt: number) {
    this.mesh.visible = this.mode !== 'off'; if (this.mode === 'off') return; const top = at('A_BELT'), buckle = at('A_BUCKLE'), J = (n: string) => rig.joint(n, V()), q = rig.turn('spine_03', new THREE.Quaternion()), f = V(0, 0, 1).applyQuaternion(q), up = V(0, 1, 0).applyQuaternion(q), side = V(1, 0, 0).applyQuaternion(q), low = top.clone().setY(buckle.y - .1).add(side.clone().multiplyScalar(.01));
    const cl = J('upperarm_l'), ch = J('spine_03'), pe = J('pelvis'); let end = buckle; if (this.mode === 'hand') end = hand ?? this.last; if (hand) this.last.copy(hand);
    if (this.mode === 'back') { this.back += dt / .75; if (this.back >= 1) { this.hide(); return; } const e = this.back * this.back; end = buckle.clone().lerp(top, e).addScaledVector(f, .16 * Math.sin(Math.PI * this.back)); }
    const P = (o: V3, x: number, y: number, z: number) => o.clone().addScaledVector(side, x).addScaledVector(up, y).addScaledVector(f, z);
    const sh = P(cl, -.075, .105, -.02), collar = P(cl, -.10, .06, .11), breast = P(ch, .025, .06, .222), ribs = P(ch, -.04, -.10, .232), belly = P(pe, -.13, .20, .205), lapM = P(pe, 0, .185, .20);
    const worn = this.mode === 'on', up1 = worn || end.distanceTo(buckle) < .3 ? [top, sh, collar, breast, ribs, belly, end] : [top, top.clone().lerp(end, .5).addScaledVector(f, .05 * Math.min(1, end.distanceTo(top) * 3)), end], lap = worn ? [buckle, P(pe, -.215, .07, .02), P(pe, -.14, .165, .165), lapM, P(pe, .14, .165, .165), P(pe, .215, .07, .02), low] : [end, end.clone().lerp(low, .5), low];
    this.strip(0, up1, f, side.clone().multiplyScalar(.6).add(up.clone().multiplyScalar(.8))); this.strip(1, lap, f, up); this.pos.needsUpdate = true; this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
  private strip(p: number, pts: V3[], out: V3, wide: V3) {
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), n = this.mesh.geometry.attributes.normal as THREE.BufferAttribute, a = V(), t = V(), w = V(), m = V();
    for (let i = 0; i < N; i++) { const u = i / (N - 1); c.getPoint(u, a); c.getTangent(u, t); w.copy(wide).addScaledVector(t, -wide.dot(t)).normalize().multiplyScalar(W); m.crossVectors(t, w).normalize(); if (m.dot(out) < 0) m.negate(); const k = (p * N + i) * 2; this.pos.setXYZ(k, a.x + w.x, a.y + w.y, a.z + w.z); this.pos.setXYZ(k + 1, a.x - w.x, a.y - w.y, a.z - w.z); n.setXYZ(k, m.x, m.y, m.z); n.setXYZ(k + 1, m.x, m.y, m.z); }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
