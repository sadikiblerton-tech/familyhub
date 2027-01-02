// Single bird calls from real recordings, sung from real trees near the player: rare by day, more at dawn and dusk, silent in rain, wind, at night and indoors.
import * as THREE from 'three';
import type { Environment } from '../render/environment';

/** Start and length in seconds inside audio/birds.mp3, written by tools/audio/birds.py. */
const CUTS = { blackbird: [[0.1, 2.01], [2.31, 2.27], [4.78, 2.34], [7.32, 1.91]], sparrow: [[9.43, 0.87]] } as const;
type Kind = keyof typeof CUTS;
/** Tree instances of the world: 13 numbers each, position first, height at 5. */
export interface Perches { sets: { name: string; off: number; count: number }[]; data: Float32Array }
export interface Call { kind: Kind; pos: THREE.Vector3; cut: readonly [number, number]; gain: number; rate: number }

const bump = (h: number, at: number, w: number) => Math.exp(-(((h - at) / w) ** 2));
/** Songs per minute: a handful by day, lively around sunrise. Blackbirds stop singing in late July. */
export function songRate(env: Pick<Environment, 'hour' | 'night' | 'rain' | 'date' | 'wind'>): Record<Kind, number> {
  const m = env.date.getMonth(), h = env.hour, calm = Math.max(0, 1 - env.rain * 4) * Math.max(0, 1 - Math.max(0, env.wind.length() - 5) / 5), sing = m >= 2 && m <= 5 ? 1 : m === 6 ? 0.5 : 0;
  return { blackbird: calm * sing * (1.8 * bump(h, 5.2, 1.1) + 1.2 * bump(h, 20.6, 0.9) + (h > 7 && h < 20 ? 0.22 : 0)), sparrow: calm * (1 - env.night) * (m >= 2 && m <= 8 ? 0.55 : 0.2) };
}

export class Birds {
  perches: (() => Perches | null) | null = null; quiet = 0; /** For tests. */ last: Call | null = null; count = 0;
  private next = 6; private song: { kind: Kind; pos: THREE.Vector3; left: number; t: number; cut: number } | null = null;
  constructor(private sing: (c: Call) => void, private rnd: () => number = Math.random) {}

  update(dt: number, env: Environment, ear: THREE.Vector3, enclosed: number) {
    if (enclosed > 0.3) { this.song = null; return; }
    const s = this.song;
    if (s) {
      if ((s.t -= dt) > 0) return; const cuts = CUTS[s.kind], i = cuts.length > 1 ? (s.cut + 1 + Math.floor(this.rnd() * (cuts.length - 1))) % cuts.length : 0, black = s.kind === 'blackbird'; s.cut = i;
      if (s.pos.distanceTo(ear) < 130) { this.count++; this.sing(this.last = { kind: s.kind, pos: s.pos, cut: cuts[i], gain: (black ? 0.5 : 0.3) * (0.75 + this.rnd() * 0.25), rate: black ? 0.98 + this.rnd() * 0.04 : 0.93 + this.rnd() * 0.14 }); }
      // pause between two verses as in the recording; sparrows chirp unevenly
      s.t = black ? 5 + this.rnd() * 6 : 0.7 + this.rnd() ** 2 * 3.5; if (--s.left <= 0) { this.song = null; this.next = 8 + this.rnd() * 10; } return;
    }
    if ((this.next -= dt) > 0) return; this.next = 1;
    const r = songRate(env), all = r.blackbird + r.sparrow; if (this.rnd() > all / 60) return;
    const kind: Kind = this.rnd() * all < r.blackbird ? 'blackbird' : 'sparrow', pos = this.pick(kind, ear); if (pos) this.song = { kind, pos, left: kind === 'blackbird' ? 2 + Math.floor(this.rnd() * 3) : 2 + Math.floor(this.rnd() * 4), t: 0, cut: Math.floor(this.rnd() * 4) };
  }
  /** A tree top 25 to 80 m away for the blackbird, a shrub or hedge 10 to 40 m away for sparrows. */
  private pick(kind: Kind, ear: THREE.Vector3): THREE.Vector3 | null {
    const p = this.perches?.(); if (!p) return null; const black = kind === 'blackbird', lo = black ? 25 : 10, hi = black ? 80 : 40; let n = 0, best = -1;
    for (const s of p.sets) { if ((s.name === 'shrub' || s.name === 'hedge') === black) continue; for (let i = s.off; i < s.off + s.count; i++) { const o = i * 13, d = Math.hypot(p.data[o] - ear.x, p.data[o + 2] - ear.z); if (d > lo && d < hi && this.rnd() * ++n < 1) best = o; } }
    return best < 0 ? null : new THREE.Vector3(p.data[best], p.data[best + 1] + p.data[best + 5] * (black ? 0.85 : 0.6), p.data[best + 2]);
  }
}
