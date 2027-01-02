import { Vector3 } from 'three';
import { Game } from './core/game';
import type { Weather } from './core/types';
import { has, loadGroup, loadPacks } from './core/packs';

// Query: ?sandbox test scene · ?manual no real-time loop (tests) · ?q=performance|balanced|high|ultra · ?t=14.5 hour · ?d=2026-12-18 date · ?w=rain · ?only=world,vehicle
const Q = new URLSearchParams(location.search), game = new Game(), boot = document.getElementById('boot')!;
const bar = boot.querySelector('i')!, label = boot.querySelector('small')!;
let resolve!: () => void; const ready = new Promise<void>((r) => { resolve = r; });

const api = {
  get ctx() { return game.ctx; }, game, ready,
  /** Advances the simulation by dt seconds in frames of 1/60 s; draws only on request. */
  step(dt: number, render = false) { const n = Math.max(1, Math.round(dt * 60)); for (let i = 0; i < n; i++) game.simulate(1 / 60); if (render) { game.renderFrame(1 / 60); } return game.ctx.time.elapsed; },
  /** Draws n frames so that exposure, shadows and sky have settled. */
  render(n = 3) { game.env.settle(); game.pipeline.snapExposure(); for (let i = 0; i < n; i++) game.renderFrame(1 / 60); },
  stats: () => game.stats(),
};
(window as unknown as { __game: typeof api }).__game = api;

(async () => {
  const progress = (f: number, l: string) => { bar.style.transform = `scaleX(${f})`; label.textContent = l; };
  try {
    // Set by pack.py: all files come from a few large packs.
    if (document.querySelector('meta[name=packs]')) await loadPacks(progress);
    if (Q.has('d')) { const [y, m, d] = Q.get('d')!.split('-').map(Number); game.env.date = new Date(y, m - 1, d); }
    if (Q.has('t')) game.env.hour = Number(Q.get('t'));
    await game.init(document.getElementById('view') as HTMLCanvasElement, progress, { manual: Q.has('manual'), sandbox: Q.has('sandbox'), quality: (Q.get('q') as never) ?? undefined, only: Q.get('only')?.split(',') });
    if (Q.has('w')) game.env.setWeather(Q.get('w') as Weather, true);
  } catch (e) { game.report('Start', e); label.textContent = 'Das Spiel konnte nicht gestartet werden. Bitte den Browser aktualisieren und neu laden.'; resolve(); return; }
  const rooms = async () => { const I = game.ctx.systems.get('interior') as (import('./core/types').ISystem & { loadRooms?(): Promise<void> }) | undefined; await I?.loadRooms?.(); };
  /** The saved place is in the flat, so its furniture is needed before the first picture. */
  const savedInFlat = () => { const s = game.save.info()?.systems.gameplay as { seated?: boolean; stand?: number[]; chapter?: string } | undefined, I = game.ctx.systems.get('interior') as unknown as { roomAt?(p: Vector3): string | null } | undefined; if (!s || s.seated || !s.stand) return false; const r = I?.roomAt?.(new Vector3(...s.stand as [number, number, number]).setY(s.stand[1] + 0.3)); return s.chapter === 'wake' || !!r && !['core', 'lift', 'garage'].includes(r); };
  let begun = false;
  const begin = async (where: 'save' | 'flat' | 'street') => {
    if (begun) return; begun = true; game.audio.unlock(); if (!game.input.isTouch) game.input.lock();
    // The rooms are a download of their own; on the street it runs in the background.
    const inside = where === 'flat' || where === 'save' && savedInFlat();
    if (inside) try { if (!has('flat')) { boot.classList.remove('ready'); progress(0, 'Wohnung wird geladen'); await loadGroup('flat', progress); } await rooms(); } catch (e) { game.report('Wohnung', e); begun = false; boot.classList.add('ready', 'again'); label.textContent = 'Die Wohnung konnte nicht geladen werden. Bitte nochmals versuchen.'; return; }
    const again = where === 'save' && game.save.load(); if (where !== 'save') game.save.clear();
    (game.ctx.systems.get('gameplay') as unknown as { begin?(fresh: boolean, where: 'flat' | 'street'): void } | undefined)?.begin?.(!again, where === 'flat' ? 'flat' : 'street');
    // The loading screen stays until the place is built and the first picture is right.
    boot.classList.remove('ready', 'again'); await game.arrive(progress); game.save.active = true; game.start();
    boot.classList.add('out'); setTimeout(() => boot.remove(), 1000); setTimeout(() => void game.background(rooms), inside ? 500 : 1500);
  };
  if (Q.has('manual')) { boot.remove(); await game.background(rooms); api.step(1 / 60); api.render(); resolve(); return; }
  if (Q.has('sandbox') || Q.has('auto')) { boot.remove(); game.start(); void game.background(rooms); addEventListener('pointerdown', () => game.audio.unlock(), { once: true }); resolve(); return; }
  game.simulate(1 / 60); game.renderFrame(1 / 60); boot.classList.add('ready'); void game.pacer.probe(); void loadGroup('people', undefined, 1).catch(() => {});
  const button = (id: string, where: 'save' | 'flat' | 'street') => { const b = document.getElementById(id) as HTMLButtonElement; b.onclick = () => void begin(where); return b; };
  const on = button('go-on', 'save'), go = button('go', 'street'); button('go-new', 'flat'); if (game.save.has()) { on.hidden = false; go.classList.add('alt'); on.focus(); } else go.focus(); resolve();
})();
