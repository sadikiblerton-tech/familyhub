// Systems of the other packages. Each package provides src/<name>/index.ts with createSystems(): ISystem[].
// import.meta.glob only contains files that exist, so a missing package simply does not load.
import type { ISystem } from './types';

interface Mod { createSystems?: () => ISystem[] | Promise<ISystem[]>; default?: () => ISystem[] | Promise<ISystem[]> }
const mods = import.meta.glob<Mod>(['../world/index.ts', '../interior/index.ts', '../vehicle/index.ts', '../character/index.ts', '../sim/index.ts', '../gameplay/index.ts']);

/** Load order; labels are shown on the loading screen. */
export const PACKAGES: { name: string; label: string; weight: number }[] = [
  { name: 'world', label: 'Quartier Tscharnergut', weight: 5 }, { name: 'interior', label: 'Innenräume', weight: 2 }, { name: 'vehicle', label: 'Fahrzeuge', weight: 2 },
  { name: 'character', label: 'Figuren', weight: 2 }, { name: 'sim', label: 'Verkehr und Passanten', weight: 1 }, { name: 'gameplay', label: 'Spiel', weight: 1 },
];

export async function loadPackage(name: string): Promise<ISystem[]> {
  const imp = mods[`../${name}/index.ts`];
  if (!imp) return [];
  const m = await imp(), f = m.createSystems ?? m.default;
  if (!f) throw new Error(`src/${name}/index.ts exportiert kein createSystems()`);
  return f();
}
