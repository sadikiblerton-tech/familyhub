// Versioned save games in localStorage; each system stores its own blob.
import type { GameContext } from './types';

const KEY = 'bern-city.save.';
export interface SaveFile { v: 1; t: number; env: { date: string; hour: number; weather: string; wetness: number; snow: number }; systems: Record<string, unknown> }

export class SaveSystem {
  enabled = true;
  /** Set when play begins; leaving during loading must not overwrite a good save. */
  active = false; private timer = 0;
  constructor(private ctx: GameContext) {
    const flush = () => { if (document.visibilityState === 'hidden' && this.active) this.save('auto'); };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', () => { if (this.active) this.save('auto'); });
  }
  has(slot = 'auto'): boolean { try { return localStorage.getItem(KEY + slot) !== null; } catch { return false; } }
  info(slot = 'auto'): SaveFile | null { try { const s = localStorage.getItem(KEY + slot); return s ? JSON.parse(s) as SaveFile : null; } catch { return null; } }
  save(slot = 'auto'): boolean {
    if (!this.enabled) return false;
    const { env, systems } = this.ctx;
    const f: SaveFile = { v: 1, t: Date.now(), env: { date: env.date.toISOString(), hour: env.hour, weather: env.weather, wetness: env.wetness, snow: env.snow }, systems: {} };
    for (const [id, s] of systems) {
      try { const d = s.serialize?.(); if (d !== undefined) f.systems[id] = d; } catch (e) { console.error(`[save] ${id}`, e); }
    }
    try { localStorage.setItem(KEY + slot, JSON.stringify(f)); return true; } catch { return false; }
  }
  load(slot = 'auto'): boolean {
    const f = this.info(slot);
    if (!f || f.v !== 1) return false;
    const { env, systems } = this.ctx;
    env.date = new Date(f.env.date); env.hour = f.env.hour; env.wetness = f.env.wetness; env.snow = f.env.snow;
    env.setWeather(f.env.weather as never, true);
    for (const [id, d] of Object.entries(f.systems)) { try { systems.get(id)?.deserialize?.(d); } catch (e) { console.error(`[save] ${id}`, e); } }
    return true;
  }
  clear(slot = 'auto') { try { localStorage.removeItem(KEY + slot); } catch { /* ignore */ } }
  update(dt: number) { this.timer += dt; if (this.timer > 60) { this.timer = 0; this.save('auto'); } }
}
