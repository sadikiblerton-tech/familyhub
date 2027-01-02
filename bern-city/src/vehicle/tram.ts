// Articulated low-floor tram: three rigid sections guided by bogie points on the track polyline. Kinematic, moved by the traffic package.
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { GROUP, type GameContext } from '../core/types';
import { carUniforms, CH } from './materials';
import { DestSign } from './screens';
import { dress, slideDoors } from './vehicle';
import { markMoving } from '../render/csm';
import { hiddenAt } from '../core/perf';
import { MergedLod, shadowProxy } from './merge';

/** Section centre distance from the front of the tram and support points (pivots) used for its pose. Must match tools/vehicle/bigveh.py. */
export const TRAM = { length: 31.5, width: 2.4, height: 3.45, sections: [{ name: 'CAR_A', centre: 5.6, half: 5.6, sup: [2.9, 11.2] }, { name: 'CAR_B', centre: 15.75, half: 4.55, sup: [11.2, 20.3] }, { name: 'CAR_C', centre: 25.9, half: 5.6, sup: [20.3, 28.6] }], wheelR: .30 } as const;
export class Tram {
  readonly object = new THREE.Group(); readonly bodies: RAPIER.RigidBody[] = []; readonly u = carUniforms(); speed = 0; s = 0; doors = 0; lights = { head: 1 as 0 | 1, blinkL: false, blinkR: false }; length = TRAM.length;
  private lods: THREE.Group[] = []; private maps: Map<string, THREE.Object3D>[] = []; private shown = -1; private merged: [number, MergedLod][] = []; private wheels: THREE.Object3D[][] = []; private angle = 0; private t = 0; readonly sign = new DestSign('8', 'Brünnen Westside Bahnhof'); private loop: { set(g: number, r?: number, p?: THREE.Vector3): void; stop(): void } | null = null;
  constructor(private ctx: GameContext, models: THREE.Group[]) {
    const mats = new Map<string, THREE.Material>();
    models.forEach((m, i) => { const g = dress(ctx, m, this.u, mats, '#b3141c', i, 0); this.sign.apply(g); this.object.add(g); this.lods.push(g); const mp = new Map<string, THREE.Object3D>(); g.traverse(o => { if (o.name) mp.set(o.name, o); }); this.maps.push(mp); });
    markMoving(this.object); if (ctx.quality.lite) {
      this.object.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
      for (const s of TRAM.sections) { [1, 2].forEach(i => { const b = this.maps[i].get(s.name); if (b) this.merged.push([i, new MergedLod(b as THREE.Group, b, `tram${i}${s.name}`, true)]); }); for (const mp of this.maps) { const b = mp.get(s.name), src = this.maps[2].get(s.name); if (b && src) b.add(shadowProxy(src as THREE.Group, `tram${s.name}`, src)); } }
    }
    for (const s of TRAM.sections) { const R = ctx.physics.R, b = ctx.physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()); const col = ctx.physics.world.createCollider(R.ColliderDesc.cuboid(TRAM.width / 2, 1.55, s.half - .05).setTranslation(0, 1.85, 0).setCollisionGroups((GROUP.VEHICLE << 16) | (GROUP.PLAYER | GROUP.VEHICLE | GROUP.NPC)).setFriction(.3), b); ctx.physics.setSurface(col, 'metal'); this.bodies.push(b); }
    this.setLod(0);
  }
  setDestination(line: string, text: string): void { this.sign.set(line, text); }
  /** `at(d)` returns the track point d metres behind the front of the tram (d grows backwards). Call once per fixed step. */
  follow(at: (d: number) => THREE.Vector3, speed: number, dt: number): void {
    this.speed = speed; this.angle += speed * dt / TRAM.wheelR; const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), x = new THREE.Vector3();
    TRAM.sections.forEach((s, i) => {
      a.copy(at(s.sup[0])); b.copy(at(s.sup[1])); d.subVectors(a, b).normalize(); x.crossVectors(up, d).normalize(); const y = new THREE.Vector3().crossVectors(d, x); m.makeBasis(x, y, d); q.setFromRotationMatrix(m); p.copy(a).addScaledVector(d, s.sup[0] - s.centre);
      for (const mp of this.maps) { const o = mp.get(s.name); if (o) { o.position.copy(p); o.quaternion.copy(q); } } this.bodies[i].setNextKinematicTranslation(p); this.bodies[i].setNextKinematicRotation(q);
    });
  }
  private setLod(i: number): void { if (i === this.shown) return; this.shown = i; this.lods.forEach((g, k) => g.visible = k === i); }
  update(dt: number): void {
    this.t += dt; const front = this.maps[this.shown].get('CAR_A')!, c = this.ctx, d = Math.min(...TRAM.sections.map(s => this.maps[this.shown].get(s.name)!.position.distanceTo(c.camera.position))); const L0 = c.quality.lite; this.setLod(d < (L0 ? 13 : 28) ? 0 : d < (L0 ? 50 : 85) ? 1 : 2); if (L0) for (const [i, m] of this.merged) m.show(i === 2 || d > 20 && this.doors <= 0); this.object.visible = d < c.quality.drawDistance * 1.4 && !hiddenAt(front.position.x, front.position.y, front.position.z); if (!this.object.visible) { this.loop?.stop(); this.loop = null; return; }
    const mp = this.maps[this.shown]; const W = this.wheels[this.shown] ??= [...mp].filter(([n]) => n.startsWith('WHEEL_')).map(([, o]) => o); for (const o of W) o.rotation.x = this.angle; slideDoors(mp, this.doors);
    const L = this.u.uLamp.value, n = c.env.night, day = 1 - n * .5, bl = this.t % .72 < .38 ? 10 * day : 0; L[CH.head].setScalar(this.lights.head ? 15 * day : 0); L[CH.drl].setScalar(7 * day); L[CH.tail].set(3 * day, .05, .04); L[CH.brake].set(this.speed < .1 ? 9 * day : .5, .04, .03); L[CH.blinkL].set(this.lights.blinkL ? bl : 0, this.lights.blinkL ? bl * .36 : 0, 0); L[CH.blinkR].set(this.lights.blinkR ? bl : 0, this.lights.blinkR ? bl * .36 : 0, 0); L[CH.ambient].set(1.5, 1.45, 1.3).multiplyScalar(.5 + n * .5); L[CH.dome].set(1.6, 1.55, 1.4);
    front.updateWorldMatrix(true, false); this.u.uCarInv.value.copy(front.matrixWorld).invert(); this.u.uCar.value.set(.1, c.env.wetness, 0, 0);
    const v = Math.abs(this.speed); if (d < 90 && v > .1) { this.loop ??= c.audio.loop('tram:' + this.object.id, 'tram'); this.loop.set(Math.min(.8, .15 + v / 14), .6 + v / 18, front.position); } else if (this.loop) { this.loop.stop(); this.loop = null; }
  }
  dispose(): void { this.loop?.stop(); this.object.removeFromParent(); this.bodies.forEach(b => this.ctx.physics.world.removeRigidBody(b)); this.sign.dispose(); }
}
