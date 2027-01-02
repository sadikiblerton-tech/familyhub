// Runs the headless simulation (20 Hz) inside the game loop (60 Hz) and offers interpolated poses, clock, observer and obstacles.
import * as THREE from 'three';
import type { GameContext, ISystem } from '../core/types';
import { Network, SimWorld, TICK, wrap, type Look, type Thing, type WorldData } from './core';
import bus from './data/bus.json';

/** Loosely typed views of other packages, so that this package also runs without them. */
export interface VehicleLike { spec: { kind: string; length: number; width: number }; object: THREE.Object3D; kinematic: boolean; speed: number; heading: number; engineOn: boolean }
export interface VehiclesLike extends ISystem { list: VehicleLike[]; driver: VehicleLike | null; player: VehicleLike | null }
export interface PlayerLike extends ISystem { position: THREE.Vector3; velocity: THREE.Vector3; heading: number; enabled: boolean; rig: { object: THREE.Object3D; height: number; play(n: string, o?: object): Promise<void>; stop(l?: string): void; locomotion(p: object, dt: number): void; update(dt: number): void; setHand(s: string, t: unknown, w: number, g?: number): void }; subject: unknown; setEnabled(on: boolean): void; teleport(p: THREE.Vector3, h?: number, snap?: boolean): void }

const STEPS = Math.round(TICK * 60);
export const PEOPLE_PER_RIG = 3;
export class Hub {
  ctx!: GameContext; world!: SimWorld; net!: Network; /** 0..1 between the last two simulation ticks. */ alpha = 1; /** Increases when the whole simulation was rebuilt (time jump). */ epoch = 0;
  private n = 0; private lastHour = -1; private v = new THREE.Vector3(); looks: Look[] = []; seed = 1291; private ready: Promise<void> | null = null; private own = new Set<VehicleLike>(); /** Wrecks and other obstacles reported by the traffic system. */ extra: (() => Thing[])[] = []; msTick = 0;
  init(ctx: GameContext): Promise<void> { return this.ready ??= this.load(ctx); }
  private async load(ctx: GameContext): Promise<void> {
    this.ctx = ctx; const J = <T,>(f: string) => ctx.assets.json<T>('world/' + f); const [roads, buildings, entrances, furniture, site] = await Promise.all([J<WorldData['roads']>('roads.json'), J<WorldData['buildings']>('buildings.json'), J<WorldData['entrances']>('entrances.json'), J<WorldData['furniture']>('furniture.json'), ctx.assets.json<{ terrainHole?: [number, number][]; apron?: { ring: [number, number][] } }>('models/interior/site.json').catch(() => null)]);
    // assets are cached and shared: the lanes are moved apart in a private copy
    const own = { ...roads, lanes: roads.lanes.map((l) => ({ ...l, pts: l.pts.map((p) => [...p] as [number, number, number]) })) };
    this.net = new Network({ roads: own, buildings, entrances, furniture, buses: bus as WorldData['buses'], exclude: [site?.terrainHole, site?.apron?.ring].filter((r): r is [number, number][] => !!r) }); this.rebuild();
  }
  private clock() { const e = this.ctx.env; return { hour: e.hour, day: e.date.getDay(), rain: e.weather === 'rain' ? .7 : e.weather === 'storm' ? 1 : 0, snow: e.snow }; }
  rebuild(): void { const q = this.ctx.quality; this.world = new SimWorld(this.net, { seed: this.seed, cars: q.cars, buses: 2, people: Math.min(160, q.npcs * PEOPLE_PER_RIG), clock: this.clock() }); this.world.trams.max = 3; this.looks = this.world.traffic.slots as Look[]; this.lastHour = this.ctx.env.hour; this.epoch++; this.observe(); }
  /** Vehicles posed by this package are not obstacles for themselves. */
  claim(v: VehicleLike, on: boolean): void { if (on) this.own.add(v); else this.own.delete(v); }
  /** Cars in the underground garage must not stop the traffic above them. */
  private below(p: THREE.Vector3): boolean { const W = this.ctx.systems.get('world') as unknown as { height?(x: number, z: number): number } | undefined; const g = W?.height?.(p.x, p.z); return g !== undefined && p.y < g - 2; }
  get vehicles(): VehiclesLike | undefined { return this.ctx.systems.get('vehicles') as VehiclesLike | undefined; }
  get player(): PlayerLike | undefined { return this.ctx.systems.get('player') as PlayerLike | undefined; }
  private observe(): void {
    const c = this.ctx.camera, d = c.getWorldDirection(this.v), l = Math.hypot(d.x, d.z) || 1, half = Math.atan(Math.tan(c.fov * Math.PI / 360) * Math.max(1, c.aspect)) + .12, P = this.player, V = this.vehicles?.driver; const W = this.world;
    W.observe({ x: c.position.x, z: c.position.z, dx: d.x / l, dz: d.z / l, cos: Math.cos(half) }, V ? { x: V.object.position.x, y: V.object.position.y, z: V.object.position.z, h: V.heading, v: Math.abs(V.speed), car: true } : P?.enabled ? { x: P.position.x, y: P.position.y, z: P.position.z, h: P.heading, v: Math.hypot(P.velocity.x, P.velocity.z), car: false } : null);
    const X: Thing[] = []; if (P?.enabled) X.push({ x: P.position.x, z: P.position.z, r: .3, vx: P.velocity.x, vz: P.velocity.z, id: -1, still: false, ped: true });
    for (const v of this.vehicles?.list ?? []) { if (this.own.has(v) || this.below(v.object.position)) continue; const p = v.object.position, h = v.heading, sp = v.speed, L = v.spec.length, r = v.spec.width / 2; for (let k = -1; k <= 1; k++) X.push({ x: p.x + Math.sin(h) * k * (L / 2 - r), z: p.z + Math.cos(h) * k * (L / 2 - r), r, vx: Math.sin(h) * sp, vz: Math.cos(h) * sp, id: -2, still: Math.abs(sp) < .2, ped: false }); }
    for (const f of this.extra) X.push(...f()); W.extra = X;
  }
  /** Call once per fixed step; true when a simulation tick was done. */
  fixed(): boolean {
    this.n = (this.n + 1) % STEPS; this.alpha = (this.n + 1) / STEPS; if (this.n) return false; const e = this.ctx.env; let dh = Math.abs(e.hour - this.lastHour); if (dh > 12) dh = 24 - dh; if (dh > .75) { this.rebuild(); return true; } this.lastHour = e.hour;
    Object.assign(this.world.clock, this.clock()); this.observe(); const t = performance.now(); this.world.step(); this.msTick += (performance.now() - t - this.msTick) * .05; return true;
  }
  /** Interpolated pose of a simulated body. */
  pose(a: { x: number; y: number; z: number; h: number; px: number; py: number; pz: number; ph: number }, o: { x: number; y: number; z: number; h: number }): void { const k = this.alpha; o.x = a.px + (a.x - a.px) * k; o.y = a.py + (a.y - a.py) * k; o.z = a.pz + (a.z - a.pz) * k; o.h = a.ph + wrap(a.h - a.ph) * k; }
}
/** Deterministic text choice. */
export const pick = <T,>(a: readonly T[], r: number): T => a[Math.min(a.length - 1, Math.floor(r * a.length))];
