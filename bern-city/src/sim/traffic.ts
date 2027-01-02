// Cars on screen: the closest ones are real vehicles of the vehicle package (posed every step), all others are instances.
import * as THREE from 'three';
import type { GameContext, ISystem } from '../core/types';
import { clamp, hash, type Car, type Thing } from './core';
import { bakeSeated, type Seated } from './drivers';
import { Fleet, type FleetItem, type Kind } from './fleet';
import { PERF, hiddenAt } from '../core/perf';
import { LAYER } from '../render/csm';
import { has } from '../core/packs';
import { pick, type Hub, type VehicleLike } from './hub';

interface Veh extends VehicleLike { pose(x: number, y: number, z: number, h: number, v: number, steer: number, dt: number, pitch?: number, roll?: number): void; place(x: number, y: number, z: number, h: number): void; setKinematic(on: boolean): void; setColor(c: string): void; horn(): void; has(n: string): boolean; node(n: string): THREE.Object3D; onHit: ((i: number) => void) | null; lights: { head: number; blinkL: boolean; blinkR: boolean; interior: boolean }; busDoors: number; sign?: { set(l: string, d: string): void } | null; controls: { brake: number; handbrake: boolean; throttle: number }; locked: boolean }
interface VehSys extends ISystem { spawn(kind: string, x: number, y: number, z: number, h: number, o: object): Promise<Veh>; list: Veh[] }
/** Something that wants to be drawn: a moving car or an occupied bay. */
interface Item { key: string; car: Car | null; bay: number; kind: Kind | 'bus'; color: number; d: number }
interface Slot { v: Veh; kind: Kind | 'bus'; key: string; item: Item | null; y0: number; y1: number; driver: THREE.Mesh | null; fresh: boolean }
interface Wreck { s: Slot; slot: number; t: number }
const FAR = { x: 4000, y: -300, z: 4000 }, WHEELBASE: Record<string, number> = { kombi: 2.64, hatch: 2.54, sedan: 2.84, suv: 2.74, van: 3.44, bus: 5.9 };
const ANGER = ['He, pass doch auf!', 'Das darf nicht wahr sein. Mein Auto!', 'Haben Sie mich nicht gesehen?', 'Bleiben Sie stehen, wir müssen das aufnehmen!'];

export class TrafficSystem implements ISystem {
  readonly id = 'traffic'; private ctx!: GameContext; fleet!: Fleet; slots: Slot[] = []; wrecks: Wreck[] = []; private items: Item[] = []; private t = 0; private assignT = 0; private from = new THREE.Vector3(); private o = { x: 0, y: 0, z: 0, h: 0 }; private epoch = 0; private drivers: Seated[] = [];
  /** Called after the player or a loose car has hit a car of the traffic. */ onCrash: ((v: VehicleLike, impulse: number) => void) | null = null;
  constructor(readonly hub: Hub) {}
  /** The headless simulation, for other packages. */
  get sim() { return this.hub.world.traffic; }
  get world() { return this.hub.world; }

  async init(ctx: GameContext, progress?: (f: number, label: string) => void): Promise<void> {
    this.ctx = ctx; progress?.(0, 'Strassennetz'); await this.hub.init(ctx); progress?.(.5, 'Verkehr'); const V = ctx.systems.get('vehicles') as VehSys | undefined, colors = await import('../vehicle').then((m) => m.COLORS, () => [['#8a8f94', .7]] as [string, number][]); this.colors = colors;
    this.fleet = new Fleet(ctx, colors, 160); await this.fleet.init(); ctx.scene.add(this.fleet.group); this.hub.extra.push(() => this.obstacles());
    if (V) {
      const k = ctx.quality.key, P: Record<string, number> = k === 'performance' ? { kombi: 2, hatch: 2, suv: 1, sedan: 1, van: 1 } : k === 'balanced' ? { kombi: 2, hatch: 3, suv: 2, sedan: 1, van: 1 } : k === 'high' ? { kombi: 4, hatch: 4, suv: 3, sedan: 2, van: 2 } : { kombi: 5, hatch: 5, suv: 4, sedan: 3, van: 3 }; P.bus = 2; if (has('people')) this.drivers = await bakeSeated(ctx, 'drive', 3);
      for (const [kind, n] of Object.entries(P)) for (let i = 0; i < n; i++) try { const v = await V.spawn(kind, FAR.x + this.slots.length * 20, FAR.y, FAR.z, 0, { kinematic: true, color: kind === 'bus' ? '#b3141c' : undefined }); this.hub.claim(v, true); const s: Slot = { v, kind: kind as Kind, key: '', item: null, y0: NaN, y1: NaN, driver: null, fresh: true }; v.onHit = (q) => this.hit(s, q); this.seat(s, i); this.park(s); this.slots.push(s); } catch (e) { console.warn('[sim] Fahrzeug', kind, e); break; }
    }
    this.assign(); this.draw(); progress?.(1, 'Verkehr');
  }
  private colors: [string, number][] = [];
  /** Drivers take their seats as soon as the people are on the device. */
  async late(): Promise<void> { if (this.drivers.length || !this.ctx) return; const d = await bakeSeated(this.ctx, 'drive', 3); if (d.length) await this.ctx.renderer.compileAsync(new THREE.Mesh(d[0].geo, d[0].mats), this.ctx.camera, this.ctx.scene); this.drivers = d; [...this.slots, ...this.wrecks.map((w) => w.s)].forEach((s, i) => { if (!s.driver) this.seat(s, i); }); }
  private seat(s: Slot, i: number): void { if (!this.drivers.length || !s.v.has('A_SEAT')) return; const d = this.drivers[(i + this.slots.length) % this.drivers.length], a = s.v.node('A_SEAT'), m = new THREE.Mesh(d.geo, d.mats); m.name = 'driver'; s.v.object.updateWorldMatrix(true, true); m.position.copy(s.v.object.worldToLocal(a.getWorldPosition(new THREE.Vector3()))); m.position.y += .09; m.visible = false; m.castShadow = false; m.layers.set(LAYER.MOVING); s.v.object.add(m); s.driver = m; }
  private park(s: Slot): void { s.key = ''; s.item = null; s.v.engineOn = false; Object.assign(s.v.lights, { head: 0, blinkL: false, blinkR: false }); const i = Math.max(0, this.slots.indexOf(s)); s.v.place(FAR.x + i * 20, FAR.y, FAR.z, 0); if (s.driver) s.driver.visible = false; }
  private cell(kind: Kind | 'bus'): boolean { return kind === 'bus' || !this.fleet.missing.includes(kind); }

  /** Chooses which cars are shown as real vehicles. */
  private assign(): void {
    const W = this.hub.world, c = this.ctx.camera.position, L: Item[] = this.items; L.length = 0; if (this.epoch !== this.hub.epoch) { this.epoch = this.hub.epoch; for (const s of this.slots) if (s.item) this.park(s); for (const w of this.wrecks) w.slot = -1; }
    for (const q of W.traffic.cars) L.push({ key: 'c' + q.id, car: q, bay: -1, kind: q.look.kind, color: q.look.color, d: Math.hypot(q.x - c.x, q.z - c.z) }); W.traffic.bays.forEach((b, i) => { if (!b) return; const p = this.hub.net.bays[i], d = Math.hypot(p.x - c.x, p.z - c.z); if (d < 420) L.push({ key: 'b' + i, car: null, bay: i, kind: b.kind, color: b.color, d }); });
    L.sort((a, b) => a.d * (a.car ? .7 : 1) - b.d * (b.car ? .7 : 1)); const want = new Map<string, Item>(), left = new Map<string, number>(); for (const s of this.slots) left.set(s.kind, (left.get(s.kind) ?? 0) + 1);
    for (const i of L) { const n = left.get(i.kind) ?? 0; if (!n || i.d > (i.kind === 'bus' ? 1e4 : (i.car ? 75 : this.ctx.quality.lite ? 12 : 45) * (this.ctx.quality.lite ? .5 + .5 * PERF.traffic : 1))) continue; want.set(i.key, i); left.set(i.kind, n - 1); }
    for (const s of this.slots) { if (!s.item) continue; const w = want.get(s.key); if (w) { s.item = w; want.delete(s.key); } else this.park(s); }
    for (const i of want.values()) { const s = this.slots.find((q) => !q.item && q.kind === i.kind); if (!s) continue; s.item = i; s.key = i.key; s.y0 = s.y1 = NaN; s.fresh = true; if (i.kind !== 'bus') s.v.setColor(this.colors[i.color % this.colors.length][0]); else if (i.car?.bus) s.v.sign?.set(i.car.bus.r.line, i.car.bus.r.dest); this.show(s, 1 / 60); }
  }
  private where(i: Item): void { if (i.car) this.hub.pose(i.car, this.o); else { const b = this.hub.net.bays[i.bay], o = this.o; o.x = b.x; o.y = b.y; o.z = b.z; o.h = b.h; } }
  private show(s: Slot, dt: number): void {
    const i = s.item!, c = i.car, o = this.o, v = s.v; if (!c && !s.fresh) return; this.where(i); const wb = WHEELBASE[i.kind] / 2, sx = Math.sin(o.h), cz = Math.cos(o.h), P = this.ctx.physics;
    // wheels on the visible road: one ray per axle while near
    if (i.d < 90) { const a = P.groundAt(o.x + sx * wb, o.z + cz * wb, o.y + 1.3, 3), b = P.groundAt(o.x - sx * wb, o.z - cz * wb, o.y + 1.3, 3), f = a && Math.abs(a.y - o.y) < .9 ? a.y : o.y + Math.tan(c?.pitch ?? 0) * wb, r = b && Math.abs(b.y - o.y) < .9 ? b.y : o.y - Math.tan(c?.pitch ?? 0) * wb, k = s.fresh || Number.isNaN(s.y0) ? 1 : .25; s.y0 = Number.isNaN(s.y0) ? f : s.y0 + (f - s.y0) * k; s.y1 = Number.isNaN(s.y1) ? r : s.y1 + (r - s.y1) * k; } else { s.y0 = o.y + Math.tan(c?.pitch ?? 0) * wb; s.y1 = o.y - Math.tan(c?.pitch ?? 0) * wb; }
    const y = (s.y0 + s.y1) / 2, pitch = Math.atan2(s.y0 - s.y1, wb * 2), speed = c ? c.v : 0, steer = c ? clamp(Math.atan(c.curve * wb * 2) * (speed < 0 ? 1 : 1), -.6, .6) : 0;
    if (s.fresh) { s.fresh = false; v.place(o.x, y, o.z, o.h); for (let k = 0; k < 40; k++) v.pose(o.x, y, o.z, o.h, speed, steer, dt, pitch); if (!c) { v.place(o.x, y, o.z, o.h); v.pose(o.x, y, o.z, o.h, 0, 0, dt, pitch); } } else v.pose(o.x, y, o.z, o.h, speed, steer, dt, pitch);
    const on = !!c && c.state !== 'parked'; v.engineOn = on; v.lights.head = on && this.dark() ? 1 : 0; v.lights.blinkL = on && c!.blink > 0; v.lights.blinkR = on && c!.blink < 0; if (c?.bus) v.busDoors = c.bus.doors; if (s.driver) s.driver.visible = on && i.d < 60;
  }
  private dark(): boolean { const e = this.ctx.env; return e.night > .12 || e.weather === 'rain' || e.weather === 'storm' || e.weather === 'fog' || e.weather === 'snow'; }

  /** A traffic car was hit: it leaves the simulation and stays as a physical wreck. */
  private hit(s: Slot, impulse: number): void {
    const i = s.item; if (!i) return; let slot = -1; if (i.car) slot = this.hub.world.traffic.detach(i.car); else this.hub.world.traffic.clearBay(i.bay); s.item = null; s.key = ''; s.v.lights.blinkL = s.v.lights.blinkR = true; s.v.controls.brake = 1; s.v.controls.handbrake = true; this.hub.claim(s.v, false); this.slots.splice(this.slots.indexOf(s), 1); this.wrecks.push({ s, slot, t: 0 }); this.onCrash?.(s.v, impulse); this.hub.world.people.noise(s.v.object.position.x, s.v.object.position.z, s.v.object.position.y);
    if (i.car && impulse > 2500) this.ctx.ui.subtitle('Fahrer', pick(ANGER, hash(i.car.id, 5)), 3200);
  }
  private obstacles(): Thing[] { return []; }
  private recover(dt: number): void { for (const w of [...this.wrecks]) { w.t += dt; const p = w.s.v.object.position; if (w.t < 45 || !this.hub.world.traffic.hidden(p.x, p.z)) continue; this.wrecks.splice(this.wrecks.indexOf(w), 1); w.s.v.controls.brake = 0; w.s.v.controls.handbrake = false; w.s.v.setKinematic(true); this.hub.claim(w.s.v, true); this.slots.push(w.s); this.park(w.s); if (w.slot >= 0) this.hub.world.traffic.restore(w.slot); } }

  fixedUpdate(dt: number): void {
    this.t += dt; const tick = this.hub.fixed(); for (const s of this.slots) if (s.item) this.show(s, dt); if (!tick) return;
    for (const e of this.hub.world.traffic.events) { if (e.type !== 'horn') continue; const s = this.slots.find((q) => q.item?.car === e.car); if (s) s.v.horn(); else this.ctx.audio.play('horn', new THREE.Vector3(e.x, e.car.y + 1, e.z), .8); }
    const V = this.hub.vehicles?.driver; if (V && this.ctx.input.pressed('horn')) this.hub.world.people.noise(V.object.position.x, V.object.position.z, V.object.position.y);
    // room for cars that do not belong to the traffic: bays below them are emptied
    if ((this.assignT -= dt * 3) < 0) { this.assignT = .2; for (const v of this.hub.vehicles?.list ?? []) { if (this.slots.some((s) => s.v === v)) continue; const p = v.object.position; for (const b of this.hub.net.bays) if (Math.abs(b.x - p.x) < 3 && Math.abs(b.z - p.z) < 3 && Math.hypot(b.x - p.x, b.z - p.z) < 2.6 && Math.abs(b.y - p.y) < 2) this.hub.world.traffic.clearBay(b.i); } this.assign(); this.recover(.2); }
  }
  update(): void { this.draw(); }
  private real = new Set<string>(); private live = new Set<Car>(); private one: FleetItem = { kind: 'kombi', color: 0, x: 0, y: 0, z: 0, h: 0, pitch: 0, lamp: [0, 0, 0, 0], beam: 0 };
  private draw(): void {
    const F = this.fleet, e = this.ctx.env, c = this.ctx.camera, dark = this.dark(), head = dark ? 15 * (1 - e.night * .55) : 7, tail = dark ? 2.6 : .6, far = this.ctx.quality.lite ? 60 + 120 * PERF.traffic * PERF.view : Math.min(420, this.ctx.quality.drawDistance), real = this.real, live = this.live, fl = this.t % .72 < .38 ? 10 : 0, D = c.getWorldDirection(this.from), dx = D.x, dz = D.z, I = this.one, L = I.lamp, T = this.hub.world.traffic; F.begin();
    real.clear(); for (const s of this.slots) if (s.item) real.add(s.key); live.clear(); for (const q of T.cars) live.add(q);
    for (const i of this.items) {
      if (i.kind === 'bus' || i.d > far || real.has(i.key) || !this.cell(i.kind)) continue; const k = i.car; if (i.bay >= 0 && !T.bays[i.bay]) continue; if (k && !live.has(k)) continue; this.where(i); const o = this.o, x = o.x - c.position.x, z = o.z - c.position.z; if (i.d > 45 && x * dx + z * dz < -12 || hiddenAt(o.x, o.y, o.z)) continue; const on = k && k.state !== 'parked';
      I.kind = i.kind as Kind; I.color = i.color; I.x = o.x; I.y = o.y + .01; I.z = o.z; I.h = o.h; I.pitch = k?.pitch ?? 0; L[0] = on ? head : 0; L[1] = on ? (k.brake || k.a < -.7 ? 9 : tail) : 0; L[2] = on && k.blink > 0 ? fl : 0; L[3] = on && k.blink < 0 ? fl : 0; I.beam = on && dark ? e.night * .32 : 0; F.add(I, Math.hypot(x, z));
    }
    if (F.shade) { const cars = (this.ctx.systems.get('vehicles') as unknown as { list?: { object: THREE.Object3D; spec: { width: number; length: number } }[] } | undefined)?.list ?? []; for (const v of cars) if (v.object.visible && v.object.position.distanceToSquared(c.position) < 3600) { v.object.updateMatrixWorld(); F.shade.add(v.object.matrixWorld, v.spec.width + 1, v.spec.length + 1, .07); } const P = this.hub.player; if (P?.enabled) F.shade.add(P.rig.object.matrixWorld, .75, .6, .012); }
    F.end();
  }
  dispose(): void { this.fleet?.dispose(); }
}
