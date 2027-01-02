import { Game } from './core/game';
import type { Weather } from './core/types';
import { loadPacks } from './core/packs';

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
    // Set by tools/pack_build.py: all files come from a few large packs.
    if (document.querySelector('meta[name=packs]')) await loadPacks(progress);
    if (Q.has('d')) { const [y, m, d] = Q.get('d')!.split('-').map(Number); game.env.date = new Date(y, m - 1, d); }
    if (Q.has('t')) game.env.hour = Number(Q.get('t'));
    await game.init(document.getElementById('view') as HTMLCanvasElement, progress, { manual: Q.has('manual'), sandbox: Q.has('sandbox'), quality: (Q.get('q') as never) ?? undefined, only: Q.get('only')?.split(',') });
    if (Q.has('w')) game.env.setWeather(Q.get('w') as Weather, true);
  } catch (e) { game.report('Start', e); label.textContent = 'Das Spiel konnte nicht gestartet werden. Bitte den Browser aktualisieren und neu laden.'; resolve(); return; }
  const begin = (fresh: boolean) => { const again = !fresh && game.save.has() && game.save.load(); game.save.active = true; game.audio.unlock(); game.start(); (game.ctx.systems.get('gameplay') as unknown as { begin?(f: boolean): void } | undefined)?.begin?.(!again); boot.classList.add('out'); setTimeout(() => boot.remove(), 1000); if (!game.input.isTouch) game.input.lock(); };
  if (Q.has('manual')) { boot.remove(); api.step(1 / 60); api.render(); resolve(); return; }
  if (Q.has('sandbox') || Q.has('auto')) { boot.remove(); game.start(); addEventListener('pointerdown', () => game.audio.unlock(), { once: true }); resolve(); return; }
  game.simulate(1 / 60); game.renderFrame(1 / 60); boot.classList.add('ready');
  const go = document.getElementById('go')!, nw = document.getElementById('go-new')!;
  if (game.save.has()) { go.textContent = 'Weiterspielen'; nw.hidden = false; }
  go.onclick = () => begin(false); nw.onclick = () => { game.save.clear(); begin(true); }; go.focus(); resolve();
})();
