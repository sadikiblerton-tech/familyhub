// Cached asset loading: GLB with meshopt/KTX2, textures, JSON, binaries.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import type { IAssets } from './types';
import { loadedImageUrl } from './packs';

/** Resolves paths relative to the deployed folder, so "world/x.json" and "/world/x.json" both work. */
export function resolveUrl(url: string): string {
  if (/^(https?:|data:|blob:)/.test(url)) return url;
  return new URL(url.replace(/^\/+/, '').replace(/^public\//, ''), document.baseURI).href;
}

/** Models are unpacked beside the game once a worker has answered; where the page may not start one, the game does it itself. */
function startWorkers(): void {
  try {
    const u = URL.createObjectURL(new Blob(['postMessage(typeof WebAssembly)'], { type: 'text/javascript' })), w = new Worker(u), end = () => { w.terminate(); URL.revokeObjectURL(u); };
    w.onmessage = (e) => { end(); if (e.data === 'object') MeshoptDecoder.useWorkers(2); }; w.onerror = (e) => { e.preventDefault(); end(); };
  } catch { /* not allowed here */ }
}

export class Assets implements IAssets {
  private gltfLoader = new GLTFLoader();
  private ktx2 = new KTX2Loader();
  private texLoader = new THREE.TextureLoader();
  private cache = new Map<string, Promise<unknown>>();
  bytes = 0; pending = 0;
  constructor(renderer: THREE.WebGLRenderer, private anisotropy: number, /** Uncompressed JPEG maps are halved until they fit; phones pay four bytes per texel for them. */ private maxImage = 4096) {
    this.ktx2.setTranscoderPath(resolveUrl('engine/basis/')).detectSupport(renderer);
    this.gltfLoader.setKTX2Loader(this.ktx2);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder as never); startWorkers();
  }
  private once<T>(key: string, f: () => Promise<T>): Promise<T> {
    let p = this.cache.get(key) as Promise<T> | undefined;
    if (!p) {
      this.pending++;
      p = f().finally(() => { this.pending--; });
      // A failed download may be retried later.
      p.catch(() => this.cache.delete(key));
      this.cache.set(key, p);
    }
    return p;
  }
  private async fetchOk(url: string): Promise<Response> {
    const r = await fetch(resolveUrl(url));
    // The dev server answers unknown paths with index.html; treat that as missing.
    if (!r.ok || (r.headers.get('content-type') ?? '').startsWith('text/html')) throw new Error(`Datei fehlt: ${url} (${r.status})`);
    return r;
  }
  gltf(url: string) {
    return this.once('g:' + url, async () => {
      const buf = await (await this.fetchOk(url)).arrayBuffer();
      this.bytes += buf.byteLength;
      const base = resolveUrl(url).replace(/[^/]*$/, '');
      const g = await this.gltfLoader.parseAsync(buf, base);
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).anisotropy = this.anisotropy;
      });
      return { scene: g.scene, animations: g.animations };
    });
  }
  texture(url: string, opts: { srgb?: boolean; repeat?: boolean } = {}): Promise<THREE.Texture> {
    return this.once(`t:${url}:${opts.srgb}:${opts.repeat}`, async () => {
      const t = await (/\.ktx2$/i.test(url) ? this.ktx2.loadAsync(resolveUrl(url)) : this.texLoader.loadAsync(await loadedImageUrl(resolveUrl(url))));
      const im = t.image as HTMLImageElement | undefined;
      if (/\.jpe?g$/i.test(url) && im && im.width > this.maxImage) {
        const k = 1 / 2 ** Math.ceil(Math.log2(im.width / this.maxImage)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); t.image = c;
      }
      if (opts.srgb) t.colorSpace = THREE.SRGBColorSpace;
      else if (!/\.ktx2$/i.test(url)) t.colorSpace = THREE.NoColorSpace;
      if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = this.anisotropy;
      t.needsUpdate = true;
      return t;
    });
  }
  /** Lets go of parsed files that every system has read by now. */
  forget() { for (const k of [...this.cache.keys()]) if (/^[jb]:/.test(k)) this.cache.delete(k); }
  json<T>(url: string): Promise<T> { return this.once('j:' + url, async () => (await this.fetchOk(url)).json() as Promise<T>); }
  bin(url: string): Promise<ArrayBuffer> {
    return this.once('b:' + url, async () => { const b = await (await this.fetchOk(url)).arrayBuffer(); this.bytes += b.byteLength; return b; });
  }
}
