// Loads the PBR set: two ready-made KTX2 texture arrays (albedo; normal xy, roughness, occlusion) from tools/city/pack_layers.mjs.
// The data stay compressed in video memory and bring their own mip maps, so nothing has to be drawn or scaled while loading.
import * as THREE from 'three';
import type { IAssets } from '../core/types';
import { ground, LAYERS, TILE } from './material';

export async function loadLayers(assets: IAssets, size: number, aniso: number, progress: (f: number) => void) {
  ground.lite = size <= 512; let done = 0; const step = <T>(v: T) => { progress(++done / 3); return v; };
  const [info, albedo, normal] = await Promise.all([assets.json<Record<string, { layer: number; tile: number }>>('textures/layers.json').then(step), assets.texture('textures/layers_albedo.ktx2', { srgb: true, repeat: true }).then(step), assets.texture('textures/layers_normal.ktx2', { repeat: true }).then(step)]);
  for (const [i, n] of LAYERS.entries()) { if (!info[n] || info[n].layer !== i) throw new Error(`Textur fehlt: ${n}`); TILE[i] = info[n].tile; }
  albedo.anisotropy = Math.min(aniso, ground.lite ? 4 : 16); normal.anisotropy = Math.min(aniso, ground.lite ? 2 : 8);
  for (const t of [albedo, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; }
  return { albedo, normal };
}
