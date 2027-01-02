// raw.{json,bin} + textures + lightmaps -> public/models/interior/{interior.glb,tex/*.ktx2,lm*.webp}. node tools/interior/pack.mjs [mesh] [tex] [lm]
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'; import sharp from 'sharp'; import { encodeToKTX2 } from 'ktx2-encoder';
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), IN = ROOT + '/test-out/interior/', OUT = ROOT + '/public/models/interior/', KT = IN + 'ktx/';
fs.mkdirSync(KT, { recursive: true }); fs.mkdirSync(OUT + 'tex', { recursive: true });
const what = process.argv.slice(2), all = !what.length, kb = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';
async function ktx(src, dst, o, size, flip) {
  const b = fs.readFileSync(src), f = KT + crypto.createHash('md5').update(b).update(JSON.stringify([o, size, flip])).digest('hex') + '.ktx2';
  if (!fs.existsSync(f)) fs.writeFileSync(f, await encodeToKTX2(new Uint8Array(b), { ...o, isKTX2File: true, imageDecoder: async (x) => { let i = sharp(x).ensureAlpha(); if (size) i = i.resize(size, size, { kernel: 'lanczos3' }); if (flip) i = i.flip(); const { data, info } = await i.raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: info.width, height: info.height }; } }));
  fs.copyFileSync(f, dst); console.log(path.basename(dst), kb(dst));
}
const ETC = { isUASTC: false, qualityLevel: 210, compressionLevel: 2, generateMipmap: true }, UAS = { isUASTC: true, enableRDO: true, rdoQualityLevel: 4, needSupercompression: true, generateMipmap: true };
if (all || what.includes('tex')) {
  const BIG = new Set(['floor_oak', 'oak', 'concrete', 'tile_floor', 'ramp']);
  for (const n of ['floor_oak', 'oak', 'plaster', 'linen', 'knit', 'rug', 'tile_floor', 'tile_wall', 'terrazzo', 'concrete', 'epoxy', 'ramp', 'steel', 'leather', 'stone']) {
    const s = BIG.has(n) ? 1024 : 512, T = IN + 'tex/' + n, D = OUT + 'tex/' + n;
    await ktx(T + '_c.png', D + '_c.ktx2', { ...ETC, isPerceptual: true, isSetKTX2SRGBTransferFunc: true }, s, true);
    await ktx(T + '_n.png', D + '_n.ktx2', { ...UAS, isNormalMap: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false }, n === 'floor_oak' ? 1024 : 512, true);
    await ktx(T + '_o.png', D + '_o.ktx2', { ...ETC, qualityLevel: 160, isPerceptual: false, isSetKTX2SRGBTransferFunc: false }, 512, true);
  }
  await ktx(IN + 'tex/print_c.png', OUT + 'tex/print_c.ktx2', { ...UAS, rdoQualityLevel: 2.5, isPerceptual: true, isSetKTX2SRGBTransferFunc: true }, 2048, true);
}
// Light is baked at half the size of the atlas: mean of 2 x 2 without the dither, stored without loss. Block compression showed as a grid on the parquet.
if (all || what.includes('lm')) for (const g of [0, 1]) for (const l of ['sky', 'sun', 'lamp']) if (fs.existsSync(`${IN}lm${g}_${l}.png`)) {
  const { data, info } = await sharp(`${IN}lm${g}_${l}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true }), n = info.width / 2, c = info.channels, o = Buffer.alloc(n * n * 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let k = 0; k < 3; k++) { const p = (y * 2 * info.width + x * 2) * c + k, q = p + info.width * c; o[(y * n + x) * 3 + k] = Math.round((data[p] + data[p + c] + data[q] + data[q + c]) / 4); }
  const f = `${OUT}lm${g}_${l}.webp`; await sharp(o, { raw: { width: n, height: n, channels: 3 } }).webp({ lossless: true, quality: 100, effort: 6 }).toFile(f); console.log(path.basename(f), kb(f));
}
if (all || what.includes('mesh')) {
  const J = JSON.parse(fs.readFileSync(IN + 'raw.json')), B = fs.readFileSync(IN + 'raw.bin'), arr = (T, [o, n]) => new T(B.buffer.slice(B.byteOffset + o, B.byteOffset + o + n * T.BYTES_PER_ELEMENT));
  const doc = new Document(), buf = doc.createBuffer(); doc.createExtension(KHRMeshQuantization).setRequired(true); doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const sc = doc.createScene('interior'), mats = {}, nodes = {}, piv = {}; let tris = 0, verts = 0;
  const mat = (k) => mats[k] ??= doc.createMaterial(k);
  for (const n of J.nodes) {
    const nd = nodes[n.name] = doc.createNode(n.name).setExtras(n.extras); piv[n.name] = n.pivot; const p = n.parent ? piv[n.parent] : [0, 0, 0]; nd.setTranslation(n.pivot.map((v, i) => +(v - p[i]).toFixed(5))); (n.parent ? nodes[n.parent] : sc).addChild(nd);
    const me = doc.createMesh(n.name); nd.setMesh(me);
    for (const q of n.prims) {
      const idx = arr(Uint32Array, q.idx), [remap, uniq] = MeshoptEncoder.reorderMesh(idx, true, true), N = uniq, I = idx; const pos = arr(Float32Array, q.pos), nrm = arr(Float32Array, q.nrm), uv = arr(Float32Array, q.uv);
      const take = (src, c, T, f) => { const o = new T(N * c); for (let i = 0; i < remap.length; i++) { const d = remap[i]; if (d !== 0xffffffff) for (let k = 0; k < c; k++) o[d * c + k] = f ? f(src[i * c + k]) : src[i * c + k]; } return o; };
      const A = (a, t, nn) => doc.createAccessor().setArray(a).setType(t).setNormalized(!!nn).setBuffer(buf); const pr = doc.createPrimitive().setMaterial(mat((q.lm ? 'lm' + q.atlas + '_' : '') + q.mat)).setIndices(A(N < 65536 ? new Uint16Array(I) : I, 'SCALAR'));
      pr.setAttribute('POSITION', A(take(pos, 3, Float32Array, (v) => Math.round(v * 16384) / 16384), 'VEC3')).setAttribute('NORMAL', A(take(nrm, 3, Int8Array, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127)), 'VEC3', true)).setAttribute('TEXCOORD_0', A(take(uv, 2, Float32Array, (v) => Math.round(v * 8192) / 8192), 'VEC2'));
      if (q.uv1) pr.setAttribute('TEXCOORD_1', A(take(arr(Float32Array, q.uv1), 2, Float32Array), 'VEC2'));
      for (const [k, s] of [['tint', '_TINT'], ['pbr', '_PBR'], ['lit', '_LIT'], ['lit2', '_LITB']]) if (q[k]) pr.setAttribute(s, A(take(arr(Uint8Array, q[k]), 4, Uint8Array), 'VEC4', true));
      me.addPrimitive(pr); tris += I.length / 3; verts += N;
    }
  }
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }); await io.write(OUT + 'interior.glb', doc); console.log('interior.glb', kb(OUT + 'interior.glb'), tris, 'tris', verts, 'verts');
}
