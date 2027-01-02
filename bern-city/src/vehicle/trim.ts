// Closes the slit between the A-pillar lining and the black border of the windscreen of the estate (seen from the driver's seat).
import * as THREE from 'three';

/** Pillar side and windscreen side of the slit in the frame of BODY, left half of the car, from the roof down to the dashboard. */
const P = [[.560, 1.300, .290], [.580, 1.243, .363], [.582, 1.225, .382], [.600, 1.187, .434], [.630, 1.129, .510], [.663, 1.056, .614], [.676, 1.024, .664]], W = [[.522, 1.300, .345], [.544, 1.251, .412], [.551, 1.233, .440], [.574, 1.191, .501], [.605, 1.127, .597], [.645, 1.044, .724], [.655, 1.015, .760]], EYE = new THREE.Vector3(.37, 1.145, -.225);
export function pillarTrim(): THREE.Mesh {
  const pos: number[] = [], ix: number[] = [];
  for (const m of [1, -1]) { const o = pos.length / 3; P.forEach((p, i) => { const a = new THREE.Vector3().fromArray(p), b = new THREE.Vector3().fromArray(W[i]), d = b.clone().sub(a), q = [a.clone().addScaledVector(d, -.05), b.clone().addScaledVector(d, .15)]; for (const v of q) { v.addScaledVector(v.clone().sub(EYE).normalize(), -.028); pos.push(v.x * m, v.y, v.z); } if (i) { const k = o + i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } }); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
  const r = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ name: 'pillar_trim', color: 0x060607, side: THREE.DoubleSide })); r.name = 'pillar_trim'; r.castShadow = false; return r;
}
