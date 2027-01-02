// World matrices once per picture, without the parts that are switched off.
// three.js walks over the whole scene in every render call, also over hidden detail levels and parked cars: 3200 objects, of which
// about 700 are shown. Whatever becomes visible again is computed in the same picture.
import * as THREE from 'three';

const plain = THREE.Object3D.prototype.updateMatrixWorld;
function walk(o: THREE.Object3D, force: boolean): void {
  // The mark makes sure that a hidden branch follows a parent that moved meanwhile.
  if (!o.visible) { if (force) o.matrixWorldNeedsUpdate = true; return; }
  if (o.updateMatrixWorld !== plain) { o.updateMatrixWorld(force); return; }
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || force) { if (o.matrixWorldAutoUpdate) { if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix); } o.matrixWorldNeedsUpdate = false; force = true; }
  const c = o.children; for (let i = 0; i < c.length; i++) walk(c[i], force);
}
export function updateMatrices(scene: THREE.Scene): void { scene.matrixWorldAutoUpdate = true; walk(scene, false); scene.matrixWorldAutoUpdate = false; }
