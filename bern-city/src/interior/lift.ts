// Passenger lift: doors, travel with limited acceleration and jerk, buttons, displays; carries the player without relative motion.
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { GROUP, type GameContext } from '../core/types';
import { groups, type Physics } from '../physics/physics';

const VMAX = 1.6, ACC = 0.85;
export interface LiftRider { inside: boolean; move(dy: number): void; local: THREE.Vector3 }
export class Lift {
  stops: number[]; names: string[]; level: number; target: number; state: 'rest' | 'opening' | 'open' | 'closing' | 'move' = 'rest';
  /** 0 closed … 1 open. */
  door = 0; y: number; speed = 0; private next: number; private from = 0; private s = 0; private hold = 0; private queue: number[] = []; private body: RAPIER.RigidBody; private gate: RAPIER.Collider; private landing: RAPIER.Collider[] = [];
  private cab: THREE.Object3D; private leaves: THREE.Object3D[] = []; private outer: THREE.Object3D[][] = []; private leds: THREE.Object3D[] = []; private tex: THREE.CanvasTexture; private cv: HTMLCanvasElement; private shown = ''; private loop: { set(g: number, r?: number, p?: THREE.Vector3): void; stop(): void } | null = null;
  readonly centre = new THREE.Vector3(); onArrive?: (level: number) => void; blocked = false;
  constructor(private ctx: GameContext, private group: THREE.Object3D, node: (n: string) => THREE.Object3D, start: number) {
    this.cab = node('LIFT'); const e = this.cab.userData as { stops: number[]; names: string[] }; this.stops = e.stops; this.names = e.names; this.level = this.target = start; this.y = this.next = this.stops[start];
    for (const k of [0, 1]) this.leaves.push(node('LIFT_DOOR_' + k));
    const base = this.stops[7]; // modelled at the flat's floor
    for (const src of ['LDOOR_0', 'LDOOR_1', 'LIFT_CALL', 'LIFT_CALL_LED', 'LIFT_LANDING_DISPLAY']) { const o = node(src), list: THREE.Object3D[] = []; this.stops.forEach((y, i) => { const c = i === 7 ? o : o.clone(); if (i !== 7) { c.position.y += y - base; group.add(c); } c.userData.level = i; c.userData.z0 = c.position.z; list.push(c); }); this.copies.push(...list); if (src.startsWith('LDOOR')) this.outer.push(list); if (src === 'LIFT_CALL_LED') this.leds = list; }
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = 128; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; const m = new THREE.MeshBasicMaterial({ map: this.tex }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= 2.2;\n#include <opaque_fragment>'); };
    for (const o of [node('LIFT_DISPLAY'), ...this.copies.filter((c) => c.name.startsWith('LIFT_LANDING_DISPLAY'))]) o.traverse((q) => { if ((q as THREE.Mesh).isMesh) (q as THREE.Mesh).material = m; });
    // colliders: kinematic cabin (building frame is rotated about y)
    const P = ctx.physics as Physics, R = P.R, q = group.getWorldQuaternion(new THREE.Quaternion()), w = group.localToWorld(new THREE.Vector3(3.03, this.y, 66.6)); this.centre.copy(w); this.body = P.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(w.x, w.y, w.z).setRotation(q));
    const box = (hx: number, hy: number, hz: number, x: number, y: number, z: number, g: number = GROUP.STATIC | GROUP.CAMERA_BLOCK) => { const c = P.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setCollisionGroups(groups(g)), this.body); P.setSurface(c, 'carpet'); return c; };
    box(0.80, 0.10, 0.62, 0.06, -0.10, 0); box(0.74, 0.05, 0.60, 0, 2.21, 0); box(0.05, 1.1, 0.6, -0.75, 1.08, 0); box(0.75, 1.1, 0.05, 0, 1.08, -0.60); box(0.75, 1.1, 0.05, 0, 1.08, 0.60);
    this.gate = box(0.03, 1.05, 0.46, 0.74, 1.05, 0, GROUP.DOOR | GROUP.CAMERA_BLOCK);
    for (const y of this.stops) { const p = group.localToWorld(new THREE.Vector3(3.87, y + 1.05, 66.6)); const c = P.world.createCollider(R.ColliderDesc.cuboid(0.04, 1.05, 0.47).setTranslation(p.x, p.y, p.z).setRotation(q).setCollisionGroups(groups(GROUP.DOOR | GROUP.CAMERA_BLOCK))); P.setSurface(c, 'metal'); this.landing.push(c); }
    this.draw(); this.apply();
  }
  readonly copies: THREE.Object3D[] = [];
  /** Button in the cabin or on a landing. */
  call(level: number) {
    this.ctx.audio.play('switch', this.centre, 0.5); if (level === this.level && this.state !== 'move') { if (this.state !== 'open') this.state = 'opening'; this.hold = 0; return; }
    if (!this.queue.includes(level)) this.queue.push(level); if (this.state === 'open') this.hold = Math.max(this.hold, 3.2);
  }
  closeDoors() { if (this.state === 'open') this.hold = 99; }
  get moving() { return this.state === 'move'; }
  /** Fixed step, runs before the character: the cabin collider is one step ahead so that queries see it in place. */
  fixed(dt: number, rider: LiftRider | null, near: boolean) {
    const y0 = this.y; this.y = this.next;
    if (this.state === 'rest' && this.queue.length) { this.target = this.queue[0]; if (this.target === this.level) { this.queue.shift(); this.state = 'opening'; } else { this.from = this.y; this.s = 0; this.state = 'move'; } }
    else if (this.state === 'opening') { if (this.door === 0) this.ctx.audio.play('lift_door', this.centre, 0.6); this.door = Math.min(1, this.door + dt / 1.5); if (this.door === 1) { this.state = 'open'; this.hold = 0; } }
    else if (this.state === 'open') { this.hold += dt; if (this.blocked) this.hold = Math.min(this.hold, 3); if (this.hold > (this.queue.length ? 3.2 : 7) && !this.blocked) { this.state = 'closing'; this.ctx.audio.play('lift_door', this.centre, 0.6, 0.94); } }
    else if (this.state === 'closing') { if (this.blocked) this.state = 'opening'; else { this.door = Math.max(0, this.door - dt / 1.7); if (this.door === 0) this.state = 'rest'; } }
    else if (this.state === 'move') {
      const D = this.stops[this.target] - this.from, L = Math.abs(D); this.s += dt; const ta = Math.min(VMAX / ACC, Math.sqrt(L / ACC)), v = ACC * ta, T = 2 * ta + (L - v * ta) / v, t = Math.min(this.s, T);
      // trapezoid in velocity, softened by a smooth time warp at both ends
      const d = t < ta ? 0.5 * ACC * t * t : t < T - ta ? 0.5 * ACC * ta * ta + v * (t - ta) : L - 0.5 * ACC * (T - t) ** 2; this.next = this.from + Math.sign(D) * d; this.speed = (this.next - this.y) / dt;
      if (this.s >= T) { this.next = this.stops[this.target]; this.speed = 0; this.level = this.target; this.queue = this.queue.filter((q) => q !== this.level); this.state = 'opening'; this.door = 0; this.ctx.audio.play('lift_bell', this.centre, 0.6); this.onArrive?.(this.level); }
    }
    const dy = this.y - y0; if (rider?.inside && dy) rider.move(dy);
    const t = this.body.translation(); if (Math.abs(t.y - this.next) > 1e-5) this.body.setTranslation({ x: t.x, y: this.next, z: t.z }, true); this.centre.y = this.y + 1.2;
    const openNow = this.door > 0.72; this.gate.setEnabled(!openNow); this.landing.forEach((c, i) => c.setEnabled(!(openNow && i === this.level && this.state !== 'move'))); void near;
  }
  update(near: boolean, label: (n: string) => void) {
    this.apply(); if (near && this.state === 'move') { this.loop ??= this.ctx.audio.loop('lift', 'lift'); this.loop.set(Math.min(1, Math.abs(this.speed) / VMAX) * 0.4 + 0.05, 0.85 + 0.15 * Math.abs(this.speed) / VMAX, this.centre); } else if (this.loop) { this.loop.stop(); this.loop = null; }
    let i = 0; this.stops.forEach((s, k) => { if (Math.abs(s - this.y) < Math.abs(this.stops[i] - this.y)) i = k; }); const dir = this.state === 'move' ? (this.stops[this.target] > this.y ? '▲' : '▼') : ''; const txt = this.names[i] + dir; if (txt !== this.shown) { this.shown = txt; this.draw(); label(txt); }
  }
  private apply() {
    const e = this.door * this.door * (3 - 2 * this.door); this.cab.position.y = this.y; this.leaves.forEach((o, k) => { o.position.z = (o.userData.z0 ??= o.position.z) + (k ? 1 : -1) * 0.435 * e; });
    this.outer.forEach((l, k) => l.forEach((o, i) => { o.position.z = o.userData.z0 + (i === this.level && this.state !== 'move' ? (k ? 1 : -1) * 0.435 * e : 0); })); this.leds.forEach((o, i) => { o.visible = this.queue.includes(i) && Math.abs(this.stops[i] - this.y) < 60; });
  }
  private draw() { const c = this.cv.getContext('2d')!, t = this.shown || this.names[this.level]; c.fillStyle = '#05070a'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#ffb45a'; c.font = '600 76px Inter, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t[0], t.length > 1 ? 44 : 64, 68); if (t.length > 1) { c.font = '44px sans-serif'; c.fillText(t[1], 98, 68); } this.tex.needsUpdate = true; }
  serialize() { return { level: this.state === 'move' ? this.target : this.level }; }
  place(level: number) { this.level = this.target = level; this.y = this.next = this.stops[level]; this.state = 'rest'; this.door = 0; this.queue = []; const t = this.body.translation(); this.body.setTranslation({ x: t.x, y: this.y, z: t.z }, true); this.apply(); }
}
