// Loads the animation set and the people; hands out independent, rig-controlled instances.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { GameContext } from '../core/types';
import { AnimSet, type AnimMeta } from './anims';
import { CharacterRig, type RigOptions } from './rig';
import { finishMaterials } from './materials';
import { LAYER } from '../render/csm';

export interface PersonInfo { id: string; sex: 'm' | 'f'; age: number; height: number; tris: number; lodTris: number }
const DIR = 'models/character/';

export class CharacterLibrary {
  anims!: AnimSet; people: PersonInfo[] = [];
  private scenes = new Map<string, Promise<THREE.Group>>();
  constructor(private ctx: GameContext) {}
  async init() {
    const [meta, bin, people] = await Promise.all([this.ctx.assets.json<AnimMeta>(DIR + 'anims.json'), this.ctx.assets.bin(DIR + 'anims.bin'), this.ctx.assets.json<PersonInfo[]>(DIR + 'people.json')]);
    this.anims = new AnimSet(meta, bin); this.people = people.filter((p) => p.id !== 'player');
  }
  private scene(id: string): Promise<THREE.Group> {
    let p = this.scenes.get(id); if (!p) { p = this.ctx.assets.gltf(`${DIR}${id}.glb`).then((g) => { finishMaterials(g.scene, this.ctx); return g.scene; }); this.scenes.set(id, p); } return p;
  }
  /** A new person: 'player' or an id from `people`. `tint` recolours the clothing slightly. */
  async create(id: string, opt: RigOptions & { tint?: THREE.ColorRepresentation; /** Own hair and skin materials, recoloured per person. */ own?: boolean } = {}): Promise<CharacterRig> {
    const src = await this.scene(id), obj = cloneSkinned(src) as THREE.Group; obj.name = id; const own = new Map<string, THREE.MeshStandardMaterial>();
    obj.traverse((o) => {
      const m = o as THREE.SkinnedMesh; if (!m.isMesh) return;
      // One generous sphere instead of a per-frame bound over all skinned vertices; covers sitting, lying and reaching.
      if (m.isSkinnedMesh) { m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.35); m.boundingBox = new THREE.Box3(new THREE.Vector3(-1.2, -0.3, -1.2), new THREE.Vector3(1.2, 2.2, 1.2)); }
      m.castShadow = !/eye|teeth/.test(m.name); m.receiveShadow = true; if (/_lod1$/.test(m.name)) m.visible = false;
      const nm = (m.material as THREE.Material).name; if (opt.own && (nm === 'hair' || nm === 'skin')) { const key = nm, c = own.get(key) ?? (m.material as THREE.MeshStandardMaterial).clone(); if (!own.has(key)) { own.set(key, c); m.material = c; finishMaterials(m, this.ctx); } m.material = c; }
      if (opt.tint !== undefined && (m.material as THREE.Material).name === 'cloth') { const c = (m.material as THREE.MeshStandardMaterial).clone(); c.color.set(opt.tint); m.material = c; finishMaterials(m, this.ctx); }
    });
    if (this.ctx.quality.lite) { const low = new Set<string>(); obj.traverse((o) => { if (/_lod1$/.test(o.name)) low.add(o.name.slice(0, -5)); }); obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !/_lod1$/.test(m.name) && low.has(m.name)) m.castShadow = false; }); obj.userData.lite = true; }
    setLod(obj, 0); const box = new CharacterRig(obj, this.anims, { physics: this.ctx.physics, female: this.people.find((p) => p.id === id)?.sex === 'f', ...opt }); return box;
  }
}
/** Switches a person between the full model (0) and the distant one (1). */
export function setLod(obj: THREE.Object3D, level: 0 | 1) {
  // Phones: the simple model always casts the shadow, the full one is only looked at.
  if (obj.userData.lite) { obj.traverse((o) => { if (!(o as THREE.Mesh).isMesh || o.name === 'eyes') return; const low = /_lod1$/.test(o.name); if (low) o.visible = true; o.layers.mask = low ? 1 << (level ? LAYER.MOVING : LAYER.CASTER) : level ? 0 : 1 << LAYER.MOVING; }); return; }
  obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.layers.set(LAYER.MOVING); }); obj.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name !== 'eyes') o.visible = /_lod1$/.test(o.name) === (level === 1); }); }
