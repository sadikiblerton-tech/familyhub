// Packs the plants: public/models/props/veg.glb (quantised, triangle order kept because the closed cores must be drawn before the leaves) and
// public/textures/{foliage,vegetation,asphalt_wear}.ktx2 (UASTC + zstd). Every mip level keeps the share of covered pixels of each cell, so that crowns do not thin out with distance.
// node tools/city/pack_veg.mjs [glb] [tex]
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import sharp from 'sharp'; import { encodeToKTX2 } from 'ktx2-encoder'; import * as K from 'ktx-parse'; import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'; import { quantize } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..') + '/', want = process.argv.slice(2), R = ROOT + 'ref/ready/textures/', P = ROOT + 'public/textures/'; sharp.concurrency(2);
if (!want.length || want.includes('glb')) {
  await MeshoptEncoder.ready; await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }), d = await io.read(ROOT + 'test-out/city/glb/veg.glb');
  await d.transform(quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeColor: 8 })); d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); const o = ROOT + 'public/models/props/veg.glb'; await io.write(o, d); console.log('veg.glb', (fs.statSync(o).size / 1024).toFixed(0), 'KB');
}
/** Half size; colour weighted by coverage. */
function half(a, w, h) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, r = 0, g = 0, b = 0; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const p = (Math.min(h - 1, y * 2 + j) * w + Math.min(w - 1, x * 2 + i)) * 4, k = a[p + 3] + 2; s += a[p + 3]; r += a[p] * k; g += a[p + 1] * k; b += a[p + 2] * k; } const k = s + 8, q = (y * W + x) * 4; o[q] = r / k; o[q + 1] = g / k; o[q + 2] = b / k; o[q + 3] = s / 4; }
  return [o, W, H];
}
const cover = (a, w, c, k) => { let n = 0; for (let y = c[1]; y < c[3]; y++) for (let x = c[0]; x < c[2]; x++) n += a[(y * w + x) * 4 + 3] * k > 127.5; return n / ((c[2] - c[0]) * (c[3] - c[1])); };
async function atlas(name, cells, srgb = true) {
  const { data, info } = await sharp(R + name + '.png').raw().toBuffer({ resolveWithObject: true }); let a = Float32Array.from(data), w = info.width, h = info.height; const W0 = w, H0 = h, base = cells.map((c) => cover(a, w, c, 1)), L = []; let first;
  for (let l = 0; w >= 1 && h >= 1; l++) {
    const e = Uint8Array.from(a, (v) => Math.max(0, Math.min(255, Math.round(v))));
    if (l && w * 64 > W0) cells.forEach((c, i) => { const q = c.map((v, j) => Math.round(v * (j % 2 ? h / H0 : w / W0))); if (q[2] - q[0] < 4) return; let lo = .5, hi = 8; for (let t = 0; t < 18; t++) { const m = (lo + hi) / 2; cover(a, w, q, m) < base[i] ? lo = m : hi = m; } for (let y = q[1]; y < q[3]; y++) for (let x = q[0]; x < q[2]; x++) { const p = (y * w + x) * 4 + 3; e[p] = Math.min(255, a[p] * hi); } });
    const k = K.read(await encodeToKTX2(new Uint8Array(1), { isUASTC: true, enableRDO: true, rdoQualityLevel: 3, needSupercompression: false, generateMipmap: false, isPerceptual: srgb, isSetKTX2SRGBTransferFunc: srgb, isKTX2File: true, imageDecoder: async () => ({ data: e, width: w, height: h }) })); first ??= k; L.push(k.levels[0]); if (w === 1 && h === 1) break; if (Math.min(w, h) <= 4) break; [a, w, h] = half(a, w, h);
  }
  first.levels = L.map((v) => { const u = Buffer.from(v.levelData); return { levelData: new Uint8Array(zlib.zstdCompressSync(u, { params: { [zlib.constants.ZSTD_c_compressionLevel]: 19 } })), uncompressedByteLength: u.length }; }); first.supercompressionScheme = K.KHR_SUPERCOMPRESSION_ZSTD; for (const d of first.dataFormatDescriptor) d.bytesPlane = [0, 0, 0, 0, 0, 0, 0, 0];
  const b = K.write(first, { keepWriter: true }); fs.writeFileSync(P + name + '.ktx2', b); console.log(name, (b.length / 1024).toFixed(0), 'KB', L.length, 'levels, video memory', (first.levels.reduce((s, l) => s + l.uncompressedByteLength, 0) / 1048576).toFixed(1), 'MB');
}
const grid = (x0, y0, x1, y1, w, h) => { const o = []; for (let y = y0; y < y1; y += h) for (let x = x0; x < x1; x += w) o.push([x, y, x + w, y + h]); return o; };
if (!want.length || want.includes('tex')) { await atlas('foliage', [...grid(0, 0, 2048, 1024, 512, 512), ...grid(0, 1024, 1024, 2048, 512, 512), ...grid(1024, 1024, 2048, 2048, 256, 256)]); await atlas('vegetation', [...grid(0, 0, 1792, 1024, 256, 512), ...grid(1792, 0, 2048, 1024, 256, 256)]);  }
if (!want.length || want.includes('wear')) await atlas('asphalt_wear', [], false);
