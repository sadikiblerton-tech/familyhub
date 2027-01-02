// Chamfers of a few millimetres on the outside of the house: from the rooms and from the street they are far below one pixel, cost
// triangles, and as needles they left single bright pixels right across walls in front of them.
import * as THREE from 'three';

/** Sorts triangles narrower than `w` metres to the end of the index; returns the number of indices before them. */
export function splitThin(g: THREE.BufferGeometry, w = 0.008): number {
  const ix = g.index, p = g.getAttribute('position'); if (!ix) return 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), big: number[] = [], thin: number[] = [];
  for (let i = 0; i < ix.count; i += 3) {
    const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; a.fromBufferAttribute(p, t[0]); b.fromBufferAttribute(p, t[1]); c.fromBufferAttribute(p, t[2]);
    const long = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)), area = b.sub(a).cross(c.sub(a)).length(); (area / Math.max(long, 1e-9) < w ? thin : big).push(...t);
  }
  const all = big.concat(thin); g.setIndex(p.count > 65535 ? new THREE.Uint32BufferAttribute(all, 1) : new THREE.Uint16BufferAttribute(all, 1)); return big.length;
}
