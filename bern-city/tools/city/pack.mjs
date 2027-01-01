// Quantises and meshopt-compresses the raw GLBs of export.py. Usage: node tools/city/pack.mjs [name ...]
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'; import { quantize, reorder, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'; import { readdirSync, statSync, mkdirSync } from 'node:fs'; import { resolve, dirname } from 'node:path';
const root = resolve(dirname(new URL(import.meta.url).pathname), '../..'), src = root + '/test-out/city/glb/', want = process.argv.slice(2); await MeshoptEncoder.ready; await MeshoptDecoder.ready;
import { Logger } from '@gltf-transform/core';
const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }); let sum = 0;
mkdirSync(root + '/public/world/buildings_tiles', { recursive: true });
for (const f of readdirSync(src).filter((f) => f.endsWith('.glb') && (!want.length || want.some((w) => f.startsWith(w))))) {
  const d = await io.read(src + f), tile = f.startsWith('tile');
  for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const uv = p.getAttribute('TEXCOORD_0'), name = m.getName();
    if (/^ground/.test(name)) { uv.dispose(); continue; } // world position is the UV
    const a = uv.getArray(); uv.setArray(Float32Array.from(a, (v) => Math.round(v * 2048) / 2048));
  }
  await d.transform(prune({ keepAttributes: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: tile ? 16 : 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeColor: 8 }));
  d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const out = tile ? `/public/world/buildings_tiles/${f}` : `/public/models/props/${f}`; await io.write(root + out, d); const s = statSync(root + out).size; sum += s; console.log(out, (s / 1024).toFixed(0), 'KB');
}
console.log('total', (sum / 1048576).toFixed(1), 'MB');
