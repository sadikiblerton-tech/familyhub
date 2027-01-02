// Quality presets and device detection.
import type { Quality } from './types';

/** Engine-internal additions to the shared contract. */
export interface EngineQuality extends Quality {
  msaa: number; cascades: number; cloudRes: number; cloudSteps: number; ssr: boolean; aoSlices: number; precip: number; envSize: number;
  /** Phones: cached sun shadow, fewer and cheaper passes. */ lite: boolean;
}
type Key = Quality['key'];

const P: Record<Key, Omit<EngineQuality, 'key' | 'mobile' | 'lite'>> = {
  performance: { pixelRatio: 1.4, shadowMap: 2048, shadowDistance: 45, ao: false, post: true, drawDistance: 1000, npcs: 12, cars: 6, grass: 0.2, anisotropy: 4, msaa: 2, cascades: 1, cloudRes: 512, cloudSteps: 24, ssr: false, aoSlices: 1, precip: 2200, envSize: 128 },
  balanced: { pixelRatio: 1.5, shadowMap: 1536, shadowDistance: 170, ao: true, post: true, drawDistance: 2600, npcs: 26, cars: 18, grass: 0.6, anisotropy: 8, msaa: 4, cascades: 3, cloudRes: 768, cloudSteps: 32, ssr: true, aoSlices: 2, precip: 4000, envSize: 256 },
  high: { pixelRatio: 2, shadowMap: 2048, shadowDistance: 240, ao: true, post: true, drawDistance: 5000, npcs: 45, cars: 30, grass: 1, anisotropy: 16, msaa: 4, cascades: 4, cloudRes: 1024, cloudSteps: 44, ssr: true, aoSlices: 2, precip: 7000, envSize: 256 },
  ultra: { pixelRatio: 2, shadowMap: 3072, shadowDistance: 320, ao: true, post: true, drawDistance: 8000, npcs: 70, cars: 44, grass: 1.3, anisotropy: 16, msaa: 4, cascades: 4, cloudRes: 1536, cloudSteps: 64, ssr: true, aoSlices: 3, precip: 10000, envSize: 256 },
};

export function isMobile(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod|Android/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua)) || matchMedia('(pointer: coarse)').matches;
}

/** Picks a preset from GPU name, memory and CPU hints. Safari hides most of them, so phones start with the lightest preset. */
export function detect(): Key {
  const mobile = isMobile();
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) ?? '');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* keep defaults */ }
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (/SwiftShader|llvmpipe|Software/i.test(gpu)) return 'performance';
  if (mobile) {
    return 'performance'; // a first test on a phone was not fluent with more; the menu still offers the other levels
  }
  if (/RTX|RX [67-9]\d{3}|M[1-9] (Pro|Max|Ultra)/i.test(gpu)) return 'ultra';
  if (/Intel|UHD|Iris|Vega \d\b/i.test(gpu)) return 'balanced';
  return mem >= 8 && cores >= 8 ? 'high' : 'balanced';
}

export function makeQuality(key: Key | 'auto'): EngineQuality {
  const k = key === 'auto' ? detect() : key;
  const mobile = isMobile();
  const q: EngineQuality = { key: k, mobile, lite: k === 'performance', ...P[k] };
  if (mobile) {
    // Tile based GPUs: MSAA is cheap, fill rate is not. Retina edge pixels hide the lower ratio.
    q.pixelRatio = { performance: 1.4, balanced: 1.6, high: 2, ultra: 2.25 }[k];
    q.shadowMap = Math.min(q.shadowMap, 2048);
    q.cascades = Math.min(q.cascades, 3);
  }
  q.pixelRatio = Math.min(q.pixelRatio, window.devicePixelRatio || 1);
  return q;
}
