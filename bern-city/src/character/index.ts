// Package "character": player system, people library, rig and passers-by.
import type { GameContext, ISystem } from '../core/types';
import { CharacterLibrary } from './library';
import { PlayerController } from './player';
import { Npc, type NpcOptions } from './npc';

/** System 'characters': shared library; `await ctx.get<Characters>('characters').npc({...})` creates a passer-by. */
export class Characters implements ISystem {
  readonly id = 'characters'; lib!: CharacterLibrary; private ctx!: GameContext;
  async init(ctx: GameContext) { this.ctx = ctx; this.lib = new CharacterLibrary(ctx); await this.lib.init(); }
  npc(o?: NpcOptions): Promise<Npc> { return Npc.create(this.ctx, this.lib, o); }
}
export function createSystems(): ISystem[] {
  const c = new Characters(), p = new PlayerController(() => c.lib);
  return [c, p];
}
export { CharacterLibrary, setLod } from './library';
export { CharacterRig } from './rig';
export { PlayerController, SPEED } from './player';
export { Npc, type NpcOptions } from './npc';
