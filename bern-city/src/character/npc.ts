// Passers-by. The traffic package decides where they go; this class turns speed and heading into a walking person and saves work with distance.
import * as THREE from 'three';
import { GROUP, type GameContext } from '../core/types';
import type RAPIER from '@dimforge/rapier3d-compat';
import { groups } from '../physics/physics';
import type { CharacterRig } from './rig';
import { setLod, type CharacterLibrary } from './library';
import { damp, wrap } from './mathx';
import { hiddenAt } from '../core/perf';

export interface NpcOptions { /** Id from `library.people`; random when omitted. */ person?: string; seed?: number; tint?: THREE.ColorRepresentation; /** Kinematic capsule so that the player and cars collide. */ collide?: boolean; /** Own hair and skin materials so that they can be recoloured. */ own?: boolean }

/** Mild dye differences so that the same garment does not repeat in a crowd. */
const TINTS: (number | undefined)[] = [undefined, 0xd8cfc4, 0xb9c6d6, 0xa8a8ac, 0xe0c2b4, 0xbfd0bd];

export class Npc {
  readonly position = new THREE.Vector3(); heading = 0; /** Wanted speed along the heading in m/s. */ speed = 0; private cur = 0; private v = new THREE.Vector3(); private acc = 0; private level: 0 | 1 = 0; private body: RAPIER.RigidBody | null = null; private h = 0; private gy = NaN; /** Behind closed walls: neither drawn nor animated. */ private gone = false; private gt = 0; private frame = Math.floor(Math.random() * 8);
  private constructor(readonly rig: CharacterRig, private ctx: GameContext, collide: boolean) { if (collide) { const P = ctx.physics, K = P.R; this.body = P.world.createRigidBody(K.RigidBodyDesc.kinematicPositionBased()); P.world.createCollider(K.ColliderDesc.capsule(0.58, 0.24).setCollisionGroups(groups(GROUP.NPC)), this.body); } }
  static async create(ctx: GameContext, lib: CharacterLibrary, o: NpcOptions = {}): Promise<Npc> {
    const seed = o.seed ?? Math.floor(Math.random() * 1e6), h = (k: number) => { const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }, id = o.person ?? lib.people[Math.floor(h(1) * lib.people.length)].id, rig = await lib.create(id, { seed, own: o.own, tint: o.tint ?? TINTS[Math.floor(h(2) * TINTS.length)] }); ctx.scene.add(rig.object); return new Npc(rig, ctx, o.collide ?? true);
  }
  get object() { return this.rig.object; }
  place(p: THREE.Vector3, heading: number) { this.position.copy(p); this.heading = this.h = heading; this.cur = this.speed; this.gy = p.y; this.gone = false; this.rig.object.position.copy(p); this.rig.resetFeet(); }
  /** Call every frame. Moves by `speed` along `heading` unless `move` is false (then the owner sets `position`). */
  update(dt: number, move = true) {
    const o = this.rig.object, cam = this.ctx.camera.position, d = Math.hypot(cam.x - this.position.x, cam.z - this.position.z); this.cur += Math.max(-3.2 * dt, Math.min(2.2 * dt, this.speed - this.cur)); this.h = wrap(this.h + wrap(this.heading - this.h) * (1 - Math.exp(-dt * 5)));
    if (move) { this.position.x += Math.sin(this.h) * this.cur * dt; this.position.z += Math.cos(this.h) * this.cur * dt; }
    // ground height: every frame nearby, rarely far away
    this.gt -= dt; if (this.gt <= 0) { this.gt = d < 25 ? 0 : d < 70 ? 0.12 : 0.5; const g = this.ctx.physics.groundAt(this.position.x, this.position.z, this.position.y + 0.6, 4); if (g) this.position.y = g.y; }
    this.gy = Number.isNaN(this.gy) ? this.position.y : damp(this.gy, this.position.y, 0.09, dt); o.position.set(this.position.x, this.gy, this.position.z); this.body?.setNextKinematicTranslation({ x: o.position.x, y: o.position.y + 0.82, z: o.position.z });
    const lite = this.ctx.quality.lite, lod = d > (lite ? (this.level ? 8 : 9) : this.level ? 15 : 17) ? 1 : 0; if (lod !== this.level) { this.level = lod; setLod(o, lod); }
    const cheap = d > (lite ? (this.rig.cheap ? 10 : 12) : this.rig.cheap ? 20 : 23); const gone = hiddenAt(o.position.x, o.position.y + 0.5, o.position.z); if (gone !== this.gone) { this.gone = gone; o.visible = !gone; } if (cheap !== this.rig.cheap) { this.rig.cheap = cheap; if (!cheap) this.rig.resetFeet(); }
    // animation rate falls with distance: full, half, quarter, eighth
    const every = d < (lite ? 14 : 28) ? 1 : d < (lite ? 32 : 50) ? 2 : d < (lite ? 65 : 90) ? 4 : 8; this.acc += dt; this.frame++; if (this.gone || this.frame % every) return; const t = Math.min(0.2, this.acc); this.acc = 0;
    this.rig.locomotion({ velocity: this.v.set(Math.sin(this.h) * this.cur, 0, Math.cos(this.h) * this.cur), heading: this.h, grounded: true, crouch: 0 }, t); this.rig.update(t); if (t > 0.1) this.rig.update(0);
  }
  dispose() { this.ctx.scene.remove(this.rig.object); this.rig.dispose(); if (this.body) this.ctx.physics.world.removeRigidBody(this.body); }
}
