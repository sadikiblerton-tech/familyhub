// Hinged doors: lever, leaf, collision and the player's hand on the lever.
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { GROUP, type GameContext, type ICharacterRig } from '../core/types';
import { groups, type Physics } from '../physics/physics';

export interface DoorInfo { kind: string; sign: number; width: number; label: string; hinge: number[]; center: number[]; normal: number[]; handleIn: number[]; handleOut: number[]; wall: 'x' | 'z'; thick: number; height: number; leaf: number }
interface Body { position: THREE.Vector3; rig: ICharacterRig }
const ease = (x: number) => x * x * (3 - 2 * x), clamp = THREE.MathUtils.clamp;

export class Door {
  /** 0 closed … 1 open; `want` is the target. */
  open = 0; want = 0; lever = 0; readonly max: number; locked = false;
  readonly handleW = new THREE.Vector3(); readonly centreW: THREE.Vector3; private body: RAPIER.RigidBody; private col: RAPIER.Collider; private handle: THREE.Object3D | null; private t = -1; private free = 0; private hand: THREE.Object3D; private by: Body | null = null; private side = 1;
  autoClose = 0; /** The leaf gives way, for a walk in a narrow room. */ ghost = false; onState?: (open: boolean) => void;
  constructor(readonly id: string, readonly node: THREE.Object3D, readonly info: DoorInfo, private ctx: GameContext, private group: THREE.Object3D, max = 1.5) {
    this.max = max * info.sign; this.handle = node.getObjectByName(id + '_H') ?? null; this.centreW = group.localToWorld(new THREE.Vector3(...info.center as [number, number, number]));
    const P = ctx.physics as Physics, R = P.R, h = info, hinge = new THREE.Vector3(...h.hinge as [number, number, number]), c = new THREE.Vector3(...h.center as [number, number, number]); c.sub(hinge); const along = h.wall === 'x' ? c.z : c.x, n = new THREE.Vector3(...h.normal as [number, number, number]), t = h.leaf / 2 + 0.005;
    const q = group.getWorldQuaternion(new THREE.Quaternion()), w = group.localToWorld(hinge.clone()); this.body = P.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(w.x, w.y, w.z).setRotation(q));
    const off = new THREE.Vector3(h.wall === 'x' ? -n.x * t : along, h.height / 2, h.wall === 'x' ? along : -n.z * t), half: [number, number, number] = h.wall === 'x' ? [t, h.height / 2 - 0.01, Math.abs(along) - 0.01] : [Math.abs(along) - 0.01, h.height / 2 - 0.01, t];
    this.col = P.world.createCollider(R.ColliderDesc.cuboid(...half).setTranslation(off.x, off.y, off.z).setCollisionGroups(groups(GROUP.DOOR | GROUP.CAMERA_BLOCK)), this.body); P.setSurface(this.col, 'wood');
    // the hand target travels with the leaf
    this.hand = new THREE.Object3D(); node.add(this.hand); this.q0 = q;
  }
  private q0: THREE.Quaternion;
  get moving() { return Math.abs(this.open - this.want) > 1e-3 || this.t >= 0; }
  /** Opens or closes; with `by` the person reaches for the lever first. */
  toggle(by?: Body) { this.set(this.want < 0.5, by); }
  set(open: boolean, by?: Body) {
    const w = open ? 1 : 0; if (w === this.want && !this.moving) return; if (this.locked && open) return; this.want = w; this.by = by ?? null; this.t = by ? 0 : 0.42; this.free = 0;
    if (by) { const p = this.group.worldToLocal(by.position.clone()), n = this.info.normal, c = this.info.center; this.side = (p.x - c[0]) * n[0] + (p.z - c[2]) * n[2] > 0 ? 1 : -1; const a = this.side > 0 ? this.info.handleOut : this.info.handleIn, h = this.info.hinge; this.hand.position.set(a[0] - h[0], a[1] - h[1], a[2] - h[2]); }
  }
  /** Immediately, without sound. */
  place(open: boolean) { this.want = this.open = open ? 1 : 0; this.t = -1; this.apply(); }
  private apply() { const a = this.max * ease(this.open); this.node.rotation.y = a; if (this.handle) { const r = ease(clamp(this.lever, 0, 1)) * 0.62; const d = this.info.wall === 'x' ? 'x' : 'z', hx = this.info.wall === 'x' ? Math.sign(this.info.center[2] - this.info.hinge[2]) : -Math.sign(this.info.center[0] - this.info.hinge[0]); this.handle.rotation[d] = -r * hx * (this.info.wall === 'x' ? -1 : -1); } this.body.setRotation(Door.q.setFromAxisAngle(Door.up, a).premultiply(this.q0), true); }
  private static q = new THREE.Quaternion(); private static up = new THREE.Vector3(0, 1, 0);
  /** Collision only while the leaf rests, and never on top of the player. */
  fixed(player: THREE.Vector3 | null, dt: number) {
    const rest = Math.abs(this.open - this.want) < 1e-3; let on = rest && !this.ghost; const shut = rest && this.want === 0;
    if (on && player && !this.col.isEnabled()) { const a = this.max * (this.want ? 1 : 0), h = Door.v.set(...this.info.hinge as [number, number, number]), p = this.group.worldToLocal(Door.v2.copy(player)); const len = this.info.width, wallX = this.info.wall === 'x', s = wallX ? Math.sign(this.info.center[2] - this.info.hinge[2]) : Math.sign(this.info.center[0] - this.info.hinge[0]); let dx = wallX ? 0 : s, dz = wallX ? s : 0; const c = Math.cos(a), q = Math.sin(a); [dx, dz] = [dx * c + dz * q, -dx * q + dz * c]; const rx = p.x - h.x, rz = p.z - h.z, k = clamp((rx * dx + rz * dz) / len, 0, 1) * len; if (Math.abs(p.y - h.y) < 1.5 && Math.hypot(rx - dx * k, rz - dz * k) < 0.34) on = false; }
    if (on !== this.col.isEnabled()) { this.col.setEnabled(on); this.col.setCollisionGroups(groups(shut ? GROUP.DOOR | GROUP.CAMERA_BLOCK : GROUP.DOOR)); }
    if (this.autoClose > 0 && this.want === 1 && rest) { const d = player ? player.distanceTo(this.centreW) : 99; this.free = d > 1.5 ? this.free + dt : 0; if (this.free > this.autoClose) this.set(false); }
  }
  private static v = new THREE.Vector3(); private static v2 = new THREE.Vector3();
  update(dt: number) {
    if (this.t < 0) return; const t0 = this.t; this.t += dt; const t = this.t, opening = this.want === 1, by = this.by;
    // 0 … 0.42 reach, 0.42 … 0.60 lever down, then the leaf moves
    if (t0 < 0.42 && t >= 0.42 || (!by && t0 === 0.42)) { if (opening) this.ctx.audio.play('door_open', this.centreW, 0.7); }
    const start = opening ? 0.58 : 0.5, dur = opening ? 1.05 : 0.95, k = clamp((t - start) / dur, 0, 1), from = opening ? 0 : 1; const next = opening ? Math.max(this.open, k) : Math.min(this.open, 1 - k); this.open = from === this.want ? this.open : next;
    this.lever = opening ? clamp((t - 0.38) / 0.16, 0, 1) * (1 - clamp((t - 0.95) / 0.18, 0, 1)) : clamp((t - start - dur + 0.28) / 0.12, 0, 1) * (1 - clamp((t - start - dur) / 0.14, 0, 1)); this.apply();
    if (by) { const w = t < 0.4 ? ease(t / 0.4) : 1 - ease(clamp((t - 0.95) / 0.45, 0, 1)); this.hand.getWorldPosition(this.handleW); if (w > 0.01) by.rig.setHand('r', { pos: this.handleW }, w, clamp((t - 0.25) / 0.15, 0, 1) * 0.8 * w); else { by.rig.setHand('r', null, 0); this.by = null; } if (t < 0.7) by.rig.lookAt(this.handleW, 0.6); else by.rig.lookAt(null); }
    if (k >= 1 && t > start + dur + 0.16) { if (by) by.rig.setHand('r', null, 0); this.by = null; this.open = this.want; this.t = -1; this.lever = 0; this.apply(); if (!opening) this.ctx.audio.play('door_close', this.centreW, 0.55); this.onState?.(opening); }
  }
}
/** The light of a leaf is baked in one position only: the side that lay against the wall came out black and is what one sees of the open door. Each face gets at least most of the light of the brighter one. */
export function evenLight(leaf: THREE.Object3D, wall: 'x' | 'z', like?: Float64Array | null): Float64Array | null {
  const axis = wall === 'x' ? 0 : 2, K: [string, number[]][] = [['_lit', [0, 1, 2, 3]], ['_litb', [0, 1, 2, 3]], ['_tint', [3]]], S = [new Float64Array(9), new Float64Array(9)], n = [0, 0], M: THREE.Mesh[] = [];
  leaf.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.attributes._lit) M.push(m); });
  for (const m of M) { const N = m.geometry.attributes.normal; for (let i = 0; i < N.count; i++) { const v = N.getComponent(i, axis); if (Math.abs(v) < 0.8) continue; const s = v > 0 ? 1 : 0; let c = 0; n[s]++; for (const [k, q] of K) for (const e of q) S[s][c++] += m.geometry.attributes[k].getComponent(i, e); } }
  if (!n[0] || !n[1]) return null; for (const s of [0, 1]) for (let c = 0; c < 9; c++) S[s][c] /= n[s]; const sum = (a: Float64Array) => a.reduce((x, y) => x + y, 0), best = sum(S[0]) > sum(S[1]) ? S[0] : S[1]; if (like) like.forEach((v, c) => { best[c] = Math.max(best[c], v * 0.6); }); // the open leaf of the bathroom was dark on both sides
  for (const m of M) { const g = m.geometry = m.geometry.clone(), A = g.attributes; let c = 0; for (const [k, q] of K) for (const e of q) { const a = A[k], low = best[c++] * 0.9; for (let i = 0; i < a.count; i++) if (a.getComponent(i, e) < low) a.setComponent(i, e, low); a.needsUpdate = true; } }
  return best;
}
