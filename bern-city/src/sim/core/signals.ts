// Signal controller. g0: junction with fixed stages and demand, g1: tram priority (dark until a tram approaches), g5: pedestrian push button.
import type { Network } from './network';

export type Aspect = 'green' | 'amber' | 'red' | 'redamber' | 'dark';
export type Walk = 'walk' | 'stop' | 'none';
interface Ctl { id: string; groups: string[]; mode: 'stages' | 'tram' | 'request'; t: number; stage: number; phase: 'green' | 'amber' | 'clear' | 'redamber'; ask: number; /** Seconds since the group became red. */ red: Map<string, number>; state: Map<string, Aspect> }
const GREEN = [22, 16], AMBER = 3, CLEAR = 3.5, REDAMBER = 1;

export class Signals {
  private ctl: Ctl[] = []; private byGroup = new Map<string, Ctl>(); /** Set every tick by the transit simulation: seconds until a tram reaches the rails guarded by a controller. */ tramEta = new Map<string, number>();
  /** Groups with pedestrians waiting, filled by the people simulation. */ ask = new Set<string>();
  constructor(net: Network) {
    for (const s of net.signals) { let c = this.ctl.find((q) => q.id === s.controller); if (!c) this.ctl.push(c = { id: s.controller, groups: [], mode: s.type === 'tram_priority' ? 'tram' : 'stages', t: 0, stage: 0, phase: 'green', ask: 0, red: new Map(), state: new Map() }); if (!c.groups.includes(s.group)) c.groups.push(s.group); this.byGroup.set(s.group, c); }
    for (const c of this.ctl) { c.groups.sort(); if (c.mode === 'stages' && c.groups.length === 1) c.mode = 'request'; c.groups.forEach((g, i) => { c.state.set(g, c.mode === 'tram' ? 'dark' : i === 0 ? 'green' : 'red'); c.red.set(g, i ? 99 : 0); }); }
  }
  private set(c: Ctl, g: string, a: Aspect): void { if (c.state.get(g) !== a) { c.state.set(g, a); if (a === 'red') c.red.set(g, 0); } }
  step(dt: number): void {
    for (const c of this.ctl) {
      c.t += dt; for (const g of c.groups) c.red.set(g, (c.red.get(g) ?? 0) + dt);
      if (c.mode === 'stages') {
        const g = c.groups[c.stage]; if (c.phase === 'green' && c.t > GREEN[c.stage % 2]) { c.phase = 'amber'; c.t = 0; this.set(c, g, 'amber'); } else if (c.phase === 'amber' && c.t > AMBER) { c.phase = 'clear'; c.t = 0; this.set(c, g, 'red'); } else if (c.phase === 'clear' && c.t > CLEAR) { c.phase = 'redamber'; c.t = 0; c.stage = (c.stage + 1) % c.groups.length; this.set(c, c.groups[c.stage], 'redamber'); } else if (c.phase === 'redamber' && c.t > REDAMBER) { c.phase = 'green'; c.t = 0; this.set(c, g, 'green'); }
      } else {
        const want = c.mode === 'tram' ? (this.tramEta.get(c.id) ?? 99) < 14 : c.groups.some((g) => this.ask.has(g)), idle: Aspect = c.mode === 'tram' ? 'dark' : 'green'; const all = (a: Aspect) => c.groups.forEach((g) => this.set(c, g, a));
        if (c.phase === 'green' && want && c.t > (c.mode === 'tram' ? 1 : 18)) { c.phase = 'amber'; c.t = 0; all('amber'); } else if (c.phase === 'amber' && c.t > AMBER) { c.phase = 'clear'; c.t = 0; all('red'); } else if (c.phase === 'clear' && (c.mode === 'tram' ? !want && c.t > 4 : c.t > 16)) { c.phase = 'redamber'; c.t = 0; all(idle === 'dark' ? 'red' : 'redamber'); } else if (c.phase === 'redamber' && c.t > REDAMBER) { c.phase = 'green'; c.t = 0; all(idle); }
      }
    }
    this.ask.clear();
  }
  aspect(group: string): Aspect { return this.byGroup.get(group)?.state.get(group) ?? 'dark'; }
  /** Pedestrian lamp of the crossing guarded by `group`: walk while the cars have had red for 1.5 s and will keep it for `need` seconds. */
  walk(group: string, need: number): Walk {
    const c = this.byGroup.get(group); if (!c) return 'none'; if (c.mode === 'tram') return 'none'; if (c.state.get(group) !== 'red') return 'stop'; const r = c.red.get(group) ?? 0; if (r < 1.5) return 'stop';
    const total = c.mode === 'request' ? 16 : CLEAR + REDAMBER + GREEN[(c.groups.indexOf(group) + 1) % 2] + AMBER + CLEAR; return total - r > need ? 'walk' : 'stop';
  }
}
