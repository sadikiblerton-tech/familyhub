// The ground and wall layers as two ready-made KTX2 texture arrays (UASTC + zstd, mip maps included), from ref/ready/textures where a scan is accepted, else from tools/city/generated.
// Layer order = LAYERS in src/world/material.ts. albedo = sRGB rgb; normal = normal x, y, roughness, occlusion (as makeArray in src/world/textures.ts).
// node tools/city/pack_layers.mjs [size=512] [keep=name,name]   -> ref/ready/ktx2/layers_{albedo,normal}_<size>.ktx2, layers.json
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import sharp from 'sharp'; import { encodeToKTX2 } from 'ktx2-encoder'; import * as K from 'ktx-parse';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..') + '/', R = ROOT + 'ref/ready/textures/', P = ROOT + 'public/textures/', GEN = ROOT + 'tools/city/generated/', OUT = ROOT + 'ref/ready/ktx2/', TMP = ROOT + 'test-out/scout/ktx/';
const S = Number(process.argv[2] || 512), KEEP = new Set((process.argv[3] || '').replace('keep=', '').split(',')); fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true }); sharp.concurrency(2);
const old = JSON.parse(fs.readFileSync(P + 'layers.json')), neu = JSON.parse(fs.readFileSync(R + 'sources.json')), EXTRA = ['bark_pine', 'bark_cherry', 'foliage', 'meadow', 'forest_floor'], names = [...Object.keys(old).filter((n) => !EXTRA.includes(n)).sort((a, b) => old[a].layer - old[b].layer), ...EXTRA]; // extra layers follow the 21 of the city
// Relief of roofs, lacquer, sheet metal and cloth, and the colour of roofs, carry no detail that is seen at 512 px: half the resolution in the same array.
const SOFTN = new Set(['washed_concrete', 'roof_tiles', 'corrugated', 'foliage', 'ballast', 'gravel', 'paint', 'metal', 'fabric', 'rubber', 'bark_cherry', 'forest_floor']), SOFTA = new Set(['roof_tiles', 'corrugated', 'foliage', 'ballast']);
const raw = async (f, soft) => { let p = sharp(f).removeAlpha(); if (soft) p = sharp(await p.resize(S / 2, S / 2, { kernel: 'lanczos3' }).png().toBuffer()); return p.resize(S, S, { kernel: soft ? 'cubic' : 'lanczos3' }).removeAlpha().raw().toBuffer(); };
// How hard a layer is squeezed. Colour of asphalt, render, smooth concrete, turf and metal shows block colours early and stays mild; busy or distant surfaces and all normals take more.
const MILD = new Set(['asphalt', 'asphalt_old', 'plaster', 'concrete_smooth', 'concrete_board', 'paint', 'metal', 'pavers', 'paving_blocks', 'cobble', 'grass', 'wood', 'fabric', 'bark', 'rubber']), FLAT = new Set(['plaster', 'paint', 'metal', 'concrete_smooth', 'rubber', 'fabric']);
const squeeze = (n, srgb) => srgb ? (MILD.has(n) ? 2.5 : 6) : FLAT.has(n) ? 4 : 7;
async function enc(data, srgb, n) {
  const o = { isUASTC: true, enableRDO: true, rdoQualityLevel: squeeze(n, srgb), needSupercompression: false, generateMipmap: true, isPerceptual: srgb, isSetKTX2SRGBTransferFunc: srgb, isKTX2File: true }, f = TMP + crypto.createHash('md5').update(data).update(JSON.stringify(o) + S).digest('hex') + '.ktx2';
  if (!fs.existsSync(f)) fs.writeFileSync(f, await encodeToKTX2(new Uint8Array(1), { ...o, imageDecoder: async () => ({ data, width: S, height: S }) })); return K.read(new Uint8Array(fs.readFileSync(f)));
}
function join(list, file) {
  const c = list[0]; if (list.some((k) => k.supercompressionScheme !== 0 || k.levels.length !== c.levels.length)) throw new Error('layers differ');
  c.layerCount = list.length; c.levels = c.levels.map((_, i) => { const u = Buffer.concat(list.map((k) => Buffer.from(k.levels[i].levelData))); return { levelData: new Uint8Array(zlib.zstdCompressSync(u, { params: { [zlib.constants.ZSTD_c_compressionLevel]: 19 } })), uncompressedByteLength: u.length }; });
  c.supercompressionScheme = K.KHR_SUPERCOMPRESSION_ZSTD; for (const d of c.dataFormatDescriptor) d.bytesPlane = [0, 0, 0, 0, 0, 0, 0, 0]; const b = K.write(c, { keepWriter: true }); fs.writeFileSync(file, b); console.log(path.basename(file), (b.length / 1024).toFixed(0), 'KB,', list.length, 'layers,', c.levels.length, 'levels, video memory', (c.levels.reduce((s, l) => s + l.uncompressedByteLength, 0) / 1048576).toFixed(1), 'MB as 8 bit per pixel');
}
const info = {}, A = [], N = [];
for (const [i, n] of names.entries()) {
  const scan = neu[n] && !KEEP.has(n), d = scan ? R : GEN, a = await raw(d + n + '_albedo.jpg', SOFTA.has(n)), q = await raw(d + n + '_normal.jpg', SOFTN.has(n)), m = await raw(d + n + '_orm.jpg', SOFTN.has(n)), x = new Uint8Array(S * S * 4), y = new Uint8Array(S * S * 4);
  for (let p = 0; p < S * S; p++) { x.set([a[p * 3], a[p * 3 + 1], a[p * 3 + 2], 255], p * 4); y.set([q[p * 3], q[p * 3 + 1], m[p * 3 + 1], m[p * 3]], p * 4); }
  A.push(await enc(x, true, n)); N.push(await enc(y, false, n)); info[n] = { layer: i, tile: scan ? neu[n].tile : old[n].tile, mean: scan ? neu[n].mean : old[n].mean, scan: !!scan }; console.log(i, n, scan ? 'scan' : 'generated');
}
fs.mkdirSync(P, { recursive: true });
join(A, `${OUT}layers_albedo_${S}.ktx2`); join(N, `${OUT}layers_normal_${S}.ktx2`); fs.writeFileSync(OUT + 'layers.json', JSON.stringify(info, null, 1)); for (const k of ['albedo', 'normal']) fs.copyFileSync(`${OUT}layers_${k}_${S}.ktx2`, `${P}layers_${k}.ktx2`); fs.writeFileSync(P + 'layers.json', JSON.stringify(info));
