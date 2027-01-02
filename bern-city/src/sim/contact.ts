// Soft dark patch under cars and the player for presets without ambient occlusion; without it everything in the shade seems to float.
import * as THREE from 'three';

const M = new THREE.Matrix4(), S = new THREE.Matrix4();
export class ContactShade {
  readonly mesh: THREE.InstancedMesh; private n = 0;
  constructor(private cap = 90) {
    const N = 64, d = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = Math.max(0, Math.abs((x + .5) / N * 2 - 1) - .45) / .55, v = Math.max(0, Math.abs((y + .5) / N * 2 - 1) - .6) / .4, r = Math.min(1, Math.hypot(u, v)), a = 1 - r * r * (3 - 2 * r); d[(y * N + x) * 4 + 3] = a * 255; }
    const t = new THREE.DataTexture(d, N, N); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ name: 'contact', color: 0, map: t, transparent: true, opacity: .78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), cap);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.name = 'contact_shade'; this.mesh.userData.noHeight = true; this.mesh.count = 0; this.mesh.visible = false;
  }
  begin() { this.n = 0; }
  /** `m` stands on the ground with its origin; width and length in metres. */
  add(m: THREE.Matrix4, w: number, l: number, y = .025) { if (this.n >= this.cap) return; this.mesh.setMatrixAt(this.n++, M.copy(m).multiply(S.makeScale(w, 1, l).setPosition(0, y, 0))); }
  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; this.mesh.instanceMatrix.needsUpdate = true; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}
