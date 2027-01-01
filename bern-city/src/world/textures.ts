// Loads the PBR set into two texture arrays. Files are public/textures/<name>_{albedo,normal,orm}.jpg, so single sets can be replaced by scans.
import * as THREE from 'three';
import type { IAssets } from '../core/types';
import { resolveUrl } from '../core/assets';
import { LAYERS, TILE } from './material';

async function pixels(url: string, size: number, cv: OffscreenCanvasRenderingContext2D): Promise<Uint8ClampedArray> {
  const r = await fetch(resolveUrl(url)); if (!r.ok) throw new Error(`Datei fehlt: ${url}`);
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' }); cv.drawImage(bmp, 0, 0, size, size); bmp.close();
  return cv.getImageData(0, 0, size, size).data;
}
function makeArray(data: Uint8Array, size: number, srgb: boolean, aniso: number) {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, size, size, LAYERS.length);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  // The copy in main memory is not needed after the upload.
  t.onUpdate = () => { (t.image as { data: Uint8Array | null }).data = null; t.onUpdate = null as never; };
  return t;
}
export async function loadLayers(assets: IAssets, size: number, aniso: number, progress: (f: number) => void) {
  const info = await assets.json<Record<string, { layer: number; tile: number }>>('textures/layers.json'), n = size * size * 4;
  const a = new Uint8Array(n * LAYERS.length), b = new Uint8Array(n * LAYERS.length); let done = 0;
  const work = LAYERS.map((name, i) => ({ name, i }));
  const run = async () => {
    const cv = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })!; cv.imageSmoothingQuality = 'high';
    for (let w = work.shift(); w; w = work.shift()) {
      const { name, i } = w; TILE[i] = info[name].tile; const base = `textures/${name}_`, o = n * i;
      a.set(await pixels(base + 'albedo.jpg', size, cv), o); b.set(await pixels(base + 'normal.jpg', size, cv), o); const m = await pixels(base + 'orm.jpg', size, cv);
      // rg normal, b roughness, a occlusion
      for (let p = 0; p < n; p += 4) { b[o + p + 2] = m[p + 1]; b[o + p + 3] = m[p]; }
      progress(++done / LAYERS.length);
    }
  };
  await Promise.all([run(), run(), run()]);
  return { albedo: makeArray(a, size, true, aniso), normal: makeArray(b, size, false, aniso) };
}
