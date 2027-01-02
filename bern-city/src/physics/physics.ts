// Rapier wrapper: fixed step, collision groups, surface tags, interpolation of dynamic bodies.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Slices } from '../core/perf';
import { GROUP, type IPhysics, type RayHit, type Surface } from '../core/types';

/** Builds Rapier interaction groups: membership bits and filter bits. */
export const groups = (member: number, filter = 0xffff) => ((member & 0xffff) << 16) | (filter & 0xffff);
export const STEP = 1 / 60;

interface Snap { p0: THREE.Vector3; q0: THREE.Quaternion; p1: THREE.Vector3; q1: THREE.Quaternion }

export class Physics implements IPhysics {
  R = RAPIER; world!: RAPIER.World;
  /** Render interpolation factor between the last two fixed steps. */
  alpha = 1;
  private surfaces = new Map<number, Surface>();
  private snaps = new Map<number, Snap>();
  private ray!: RAPIER.Ray;
  private static ready?: Promise<void>;
  onStep: (() => void)[] = [];
  /** Loading screen: larger pieces, nobody waits for pictures. */ behindScreen = true;

  async init() {
    await (Physics.ready ??= RAPIER.init());
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = STEP;
    // The library walks over every body and collider after each step to look for soft bodies; the game has none (4 ms per step on a phone).
    (this.world as unknown as { mapNewSoftBodies(): void }).mapNewSoftBodies = () => {};
    this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    return this;
  }

  step() {
    // Shift snapshots before the step so that (p0,p1) always brackets the render time.
    for (const s of this.snaps.values()) { s.p0.copy(s.p1); s.q0.copy(s.q1); }
    this.world.step();
    this.world.forEachActiveRigidBody((b) => {
      const t = b.translation(), r = b.rotation();
      const s = this.snaps.get(b.handle);
      if (!s) {
        const p = new THREE.Vector3(t.x, t.y, t.z), q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
        this.snaps.set(b.handle, { p0: p.clone(), q0: q.clone(), p1: p, q1: q });
      } else {
        s.p1.set(t.x, t.y, t.z); s.q1.set(r.x, r.y, r.z, r.w);
        // Teleports must not be smeared over a frame.
        if (s.p0.distanceToSquared(s.p1) > 9) { s.p0.copy(s.p1); s.q0.copy(s.q1); }
      }
    });
    for (const f of this.onStep) f();
  }

  /** Smoothed pose for rendering; falls back to the raw body pose. */
  interpolated(b: RAPIER.RigidBody, pos: THREE.Vector3, quat?: THREE.Quaternion) {
    const s = this.snaps.get(b.handle);
    if (!s) {
      const t = b.translation(); pos.set(t.x, t.y, t.z);
      if (quat) { const r = b.rotation(); quat.set(r.x, r.y, r.z, r.w); }
      return;
    }
    pos.lerpVectors(s.p0, s.p1, this.alpha);
    quat?.slerpQuaternions(s.q0, s.q1, this.alpha);
  }
  /** Call after setTranslation/setRotation teleports and before removing a body. */
  resetInterpolation(b: RAPIER.RigidBody) { this.snaps.delete(b.handle); }

  addStaticMesh(obj: THREE.Object3D, surface: Surface = 'concrete', group: number = GROUP.STATIC | GROUP.CAMERA_BLOCK): RAPIER.Collider[] {
    const out: RAPIER.Collider[] = [];
    obj.updateWorldMatrix(true, true);
    const v = new THREE.Vector3(), im = new THREE.Matrix4();
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry?.attributes.position) return;
      const pos = m.geometry.attributes.position;
      const inst = (m as unknown as THREE.InstancedMesh).isInstancedMesh ? m as unknown as THREE.InstancedMesh : null;
      const idx = m.geometry.index ? Uint32Array.from(m.geometry.index.array) : Uint32Array.from({ length: pos.count }, (_, i) => i);
      if (idx.length < 3) return;
      for (let k = 0; k < (inst?.count ?? 1); k++) {
        const mat = inst ? (inst.getMatrixAt(k, im), im.clone().premultiply(m.matrixWorld)) : m.matrixWorld;
        const verts = new Float32Array(pos.count * 3);
        // fromBufferAttribute de-quantises meshopt/normalised data.
        for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(mat); verts[i * 3] = v.x; verts[i * 3 + 1] = v.y; verts[i * 3 + 2] = v.z; }
        const c = this.world.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx).setCollisionGroups(groups(group)).setFriction(0.9));
        this.surfaces.set(c.handle, surface); out.push(c);
      }
    });
    return out;
  }

  addHeightfield(x0: number, z0: number, step: number, nx: number, nz: number, heights: Float32Array) {
    // Input rows run along x (west-east), rows from north to south. Rapier wants column-major with rows along z.
    const h = new Float32Array(nx * nz);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) h[i * nz + j] = heights[j * nx + i];
    const sx = (nx - 1) * step, sz = (nz - 1) * step;
    const c = this.world.createCollider(RAPIER.ColliderDesc.heightfield(nz - 1, nx - 1, h, { x: sx, y: 1, z: sz })
      .setTranslation(x0 + sx / 2, 0, z0 + sz / 2).setCollisionGroups(groups(GROUP.STATIC | GROUP.CAMERA_BLOCK)).setFriction(0.95));
    this.surfaces.set(c.handle, 'grass');
  }

  raycast(from: THREE.Vector3, dir: THREE.Vector3, max: number, mask = 0xffff, exclude?: RAPIER.RigidBody): RayHit | null {
    const r = this.ray; r.origin.x = from.x; r.origin.y = from.y; r.origin.z = from.z; r.dir.x = dir.x; r.dir.y = dir.y; r.dir.z = dir.z;
    const h = this.world.castRayAndGetNormal(r, max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, mask), undefined, exclude);
    if (!h) return null;
    const d = h.timeOfImpact;
    return { point: new THREE.Vector3(from.x + dir.x * d, from.y + dir.y * d, from.z + dir.z * d), normal: new THREE.Vector3(h.normal.x, h.normal.y, h.normal.z), distance: d, collider: h.collider, surface: this.surfaces.get(h.collider.handle) ?? 'concrete' };
  }

  /** Sphere sweep used by the camera; returns the free distance. */
  sweep(from: THREE.Vector3, dir: THREE.Vector3, max: number, radius: number, mask: number, exclude?: RAPIER.RigidBody): number {
    const h = this.world.castShape(from, { x: 0, y: 0, z: 0, w: 1 }, dir, this.ball(radius), 0, max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, mask), undefined, exclude);
    return h ? h.time_of_impact : max;
  }
  private balls = new Map<number, RAPIER.Ball>();
  private ball(r: number) { let b = this.balls.get(r); if (!b) this.balls.set(r, b = new RAPIER.Ball(r)); return b; }

  private static down = new THREE.Vector3(0, -1, 0);
  private tmp = new THREE.Vector3();
  groundAt(x: number, z: number, yFrom: number, maxDrop = 60) {
    // Small lift tolerates standing exactly on or slightly inside the surface.
    let y = yFrom + 0.05, left = maxDrop + 0.05;
    for (let i = 0; i < 4; i++) {
      const h = this.raycast(this.tmp.set(x, y, z), Physics.down, left, GROUP.STATIC);
      if (!h) return null;
      if (h.normal.y > 0.5) return { y: h.point.y, normal: h.normal, surface: h.surface };
      y = h.point.y - 0.02; left -= h.distance + 0.02;
    }
    return null;
  }
  /**
   * Character controller step without the hitches Rapier shows on triangle edges: gravity presses the capsule onto an edge and
   * a whole step is lost. Such a step is repeated without the downward part; real walls still block it.
   * Returns the movement; `grounded` is valid for the step.
   */
  moveCharacter(ctl: RAPIER.KinematicCharacterController, col: RAPIER.Collider, want: { x: number; y: number; z: number }, filter?: number, out = new THREE.Vector3()): { move: THREE.Vector3; grounded: boolean } {
    ctl.computeColliderMovement(col, want, undefined, filter); let m = ctl.computedMovement(); const grounded = ctl.computedGrounded(); out.set(m.x, m.y, m.z);
    const w = Math.hypot(want.x, want.z);
    if (want.y <= 0 && w > 1e-4 && (m.x * want.x + m.z * want.z) / w < w * 0.9) {
      ctl.computeColliderMovement(col, { x: want.x, y: 0, z: want.z }, undefined, filter); m = ctl.computedMovement();
      if (m.x * want.x + m.z * want.z > out.x * want.x + out.z * want.z + 1e-7) out.set(m.x, m.y, m.z);
    }
    return { move: out, grounded };
  }

  /** Static ground or building mesh in world space, built in small pieces between pictures; one large piece would stop the game for a tenth of a second. */
  async meshLater(verts: Float32Array, idx: Uint32Array, group: number, friction: number, surface: Surface, size = 900): Promise<RAPIER.Collider[]> {
    const n = idx.length / 3, S = new Slices(this.behindScreen ? 40 : 4), order = new Uint32Array(n), cell = new Float64Array(n), out: RAPIER.Collider[] = [];
    for (let i = 0; i < n; i++) { order[i] = i; const a = idx[i * 3] * 3; cell[i] = Math.floor(verts[a] / 24) * 4096 + Math.floor(verts[a + 2] / 24); } if (n > size) order.sort((a, b) => cell[a] - cell[b]);
    for (let from = 0; from < n; from += size) {
      if (S.due) await S.rest(); const map = new Map<number, number>(), vs: number[] = [], to = Math.min(n, from + size), ix = new Uint32Array((to - from) * 3);
      for (let i = from; i < to; i++) for (let k = 0; k < 3; k++) { const a = idx[order[i] * 3 + k]; let b = map.get(a); if (b === undefined) { map.set(a, b = map.size); vs.push(verts[a * 3], verts[a * 3 + 1], verts[a * 3 + 2]); } ix[(i - from) * 3 + k] = b; }
      const c = this.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(vs), ix).setCollisionGroups(groups(group)).setFriction(friction)); this.setSurface(c, surface); out.push(c);
    }
    return out;
  }
  setSurface(c: RAPIER.Collider, s: Surface) { this.surfaces.set(c.handle, s); }
  surfaceOf(c: RAPIER.Collider): Surface { return this.surfaces.get(c.handle) ?? 'concrete'; }
  removeCollider(c: RAPIER.Collider) { this.surfaces.delete(c.handle); this.world.removeCollider(c, true); }
}
