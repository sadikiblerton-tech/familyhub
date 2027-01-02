// Shared contract between all packages. Additive changes only (see docs/ARCHITECTURE.md).
import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';

export type Vec3 = [number, number, number];

/** Everything a system may use. Created by main.ts, passed to every system. */
export interface GameContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  physics: IPhysics;
  input: IInput;
  env: IEnvironment;
  ui: IUi;
  audio: IAudio;
  quality: Quality;
  assets: IAssets;
  time: { elapsed: number; dt: number };
  /** Cross-system registry; systems register themselves under their id. */
  systems: Map<string, ISystem>;
  get<T extends ISystem>(id: string): T;
}

export interface ISystem {
  readonly id: string;
  /** Second part of the set-up, run while the game is already played; waits for its own files. */
  late?(): Promise<void>;
  init(ctx: GameContext, progress?: (f: number, label: string) => void): Promise<void>;
  /** Fixed 60 Hz step, before physics. */
  fixedUpdate?(dt: number): void;
  /** Variable rate, after physics; animation, visuals. */
  update?(dt: number): void;
  /** After the camera has its final pose for this frame: culling, mirrors. */
  lateUpdate?(dt: number): void;
  serialize?(): unknown;
  deserialize?(data: unknown): void;
  dispose?(): void;
}

export interface Quality {
  key: 'performance' | 'balanced' | 'high' | 'ultra';
  /** Phones: cached shadow, merged cars, fewer passes. */ lite: boolean;
  mobile: boolean; pixelRatio: number; shadowMap: number; shadowDistance: number; ao: boolean; post: boolean;
  drawDistance: number; npcs: number; cars: number; grass: number; anisotropy: number;
}

export interface IAssets {
  /** Loads a GLB (meshopt + KTX2 capable), cached; returned object is the original – clone it (SkeletonUtils) before use. */
  gltf(url: string): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>;
  texture(url: string, opts?: { srgb?: boolean; repeat?: boolean }): Promise<THREE.Texture>;
  json<T>(url: string): Promise<T>;
  bin(url: string): Promise<ArrayBuffer>;
}

export const GROUP = { STATIC: 1, PLAYER: 2, VEHICLE: 4, NPC: 8, DOOR: 16, CAMERA_BLOCK: 32 } as const;
export type Surface = 'asphalt' | 'sidewalk' | 'cobble' | 'grass' | 'gravel' | 'concrete' | 'wood' | 'tile' | 'carpet' | 'metal' | 'water' | 'snow';
export interface RayHit { point: THREE.Vector3; normal: THREE.Vector3; distance: number; collider: RAPIER.Collider; surface: Surface }

export interface IPhysics {
  /** Static mesh in world space, built in small pieces between pictures; for everything that is loaded while playing. */
  meshLater(verts: Float32Array, idx: Uint32Array, group: number, friction: number, surface: Surface, size?: number): Promise<RAPIER.Collider[]>;
  R: typeof RAPIER; world: RAPIER.World;
  /** Static triangle mesh in world space. */
  addStaticMesh(obj: THREE.Object3D, surface?: Surface, groups?: number): RAPIER.Collider[];
  addHeightfield(x0: number, z0: number, step: number, nx: number, nz: number, heights: Float32Array): void;
  /** `mask` is a bit set of GROUP values; `exclude` skips one rigid body. */
  raycast(from: THREE.Vector3, dir: THREE.Vector3, max: number, mask?: number, exclude?: RAPIER.RigidBody): RayHit | null;
  /** Highest walkable surface at or below `yFrom`. */
  groundAt(x: number, z: number, yFrom: number, maxDrop?: number): { y: number; normal: THREE.Vector3; surface: Surface } | null;
  setSurface(c: RAPIER.Collider, s: Surface): void;
}

export type Action = 'interact' | 'jump' | 'sprint' | 'crouch' | 'camera' | 'map' | 'pause' | 'phone' | 'lights' | 'horn' | 'handbrake' | 'blinkL' | 'blinkR' | 'photo' | 'lookBack';
export interface IInput {
  /** Analog axes, already merged from keyboard, gamepad and touch. move: x right, y forward; drive: throttle 0..1, brake 0..1, steer −1 left … 1 right. */
  move: { x: number; y: number }; look: { dx: number; dy: number };
  drive: { throttle: number; brake: number; steer: number };
  held(a: Action): boolean; pressed(a: Action): boolean;
  /** 'foot' | 'drive' | 'menu' | 'cutscene' changes touch layout and consumes input accordingly. */
  mode: 'foot' | 'drive' | 'menu' | 'cutscene';
  isTouch: boolean;
  /** Test hook: virtual input. */
  inject(p: Partial<{ move: { x: number; y: number }; drive: { throttle: number; brake: number; steer: number }; press: Action[]; hold: Action[]; release: Action[]; look: { dx: number; dy: number } }>): void;
}

export type Weather = 'clear' | 'cloudy' | 'rain' | 'storm' | 'fog' | 'snow';
export interface IEnvironment {
  /** Local date and hour in Bern (fractional, 0..24). */
  date: Date; hour: number; timeScale: number; weather: Weather;
  /** 0 dry … 1 soaked, 0 … 1 snow cover, 0 day … 1 night. */
  wetness: number; snow: number; night: number; sunDir: THREE.Vector3;
  /** 0 outside … 1 fully inside; drives exposure and ambience. */
  interior: number;
  setWeather(w: Weather, instant?: boolean): void;
  /** Register a material so that wetness/snow affects it. */
  registerWet(m: THREE.MeshStandardMaterial, opts?: { puddles?: boolean }): void;
}

export interface Interaction { id: string; label: string; position: THREE.Vector3; radius: number; enabled?: () => boolean; priority?: number; act: () => void }
export interface IUi {
  addInteraction(i: Interaction): void; removeInteraction(id: string): void;
  toast(text: string, ms?: number): void; subtitle(speaker: string, text: string, ms?: number): void;
  objective(text: string | null): void; fade(to: number, ms: number): Promise<void>;
  menu(title: string, options: { label: string; detail?: string; act: () => void }[]): void; closeMenu(): void; menuOpen: boolean;
}
export interface IAudio {
  unlock(): void; listener(pos: THREE.Vector3, fwd: THREE.Vector3): void;
  /** One-shot synthesized or sampled sound at a position. */
  play(name: string, pos?: THREE.Vector3, gain?: number, rate?: number): void;
  /** Continuous sound; call set every frame. */
  loop(id: string, name: string): { set(gain: number, rate?: number, pos?: THREE.Vector3): void; stop(): void };
}

/** Character: animation and IK. Position is the ground point between the feet. */
export interface ICharacterRig {
  object: THREE.Object3D; height: number;
  bone(name: string): THREE.Bone;
  /** Locomotion blend; velocity in world space, grounded state, and facing are supplied each frame. */
  locomotion(p: { velocity: THREE.Vector3; heading: number; grounded: boolean; crouch: number; swim?: boolean; slope?: number }, dt: number): void;
  /** Action clip by name on full body or upper body layer, resolves when finished. */
  play(name: string, opts?: { layer?: 'full' | 'upper'; fade?: number; speed?: number; loop?: boolean }): Promise<void>;
  stop(layer?: 'full' | 'upper', fade?: number): void;
  /** World-space IK targets, weight 0..1; null releases. `grip` 0 open … 1 closed fingers. */
  setHand(side: 'l' | 'r', target: { pos: THREE.Vector3; quat?: THREE.Quaternion; pole?: THREE.Vector3 } | null, weight: number, grip?: number): void;
  setFoot(side: 'l' | 'r', target: { pos: THREE.Vector3; quat?: THREE.Quaternion; pole?: THREE.Vector3 } | null, weight: number): void;
  /** Overrides pelvis position/orientation in world space (sitting, entering a car). weight 0..1. */
  setPelvis(target: { pos: THREE.Vector3; quat: THREE.Quaternion } | null, weight: number): void;
  /** Spine lean in radians (pitch forward, roll right, yaw left), additive. */
  setSpine(pitch: number, roll: number, yaw: number): void;
  lookAt(p: THREE.Vector3 | null, weight?: number): void;
  /** Automatic foot placement on the physics ground. */
  footIk(enabled: boolean): void;
  update(dt: number): void;
}

/** A car that can be driven by player or AI. */
export interface IVehicle {
  id: string; spec: { name: string; kind: 'kombi' | 'hatch' | 'sedan' | 'suv' | 'van' | 'bus'; length: number; width: number; height: number; mass: number };
  object: THREE.Object3D; body: RAPIER.RigidBody;
  node(name: string): THREE.Object3D;
  controls: { throttle: number; brake: number; steer: number; handbrake: boolean; reverse?: boolean };
  speed: number; rpm: number; gear: number; engineOn: boolean;
  /** 0 closed … 1 open, per door node name. */
  door(name: 'DOOR_FL' | 'DOOR_FR' | 'DOOR_RL' | 'DOOR_RR' | 'TRUNK', open: number): void;
  lights: { head: 0 | 1 | 2; blinkL: boolean; blinkR: boolean; interior: boolean };
  locked: boolean;
  place(x: number, y: number, z: number, heading: number): void;
  /** AI cars run kinematically until hit. */
  setKinematic(on: boolean): void;
}
