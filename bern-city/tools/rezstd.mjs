// Packs the zstd layer of all KTX2 textures below public/ again at the highest level. The pixels stay bit for bit the same.
// node tools/rezstd.mjs [folder below public]
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { read, write } from 'ktx-parse';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public', process.argv[2] ?? ''), C = zlib.constants; let before = 0, after = 0;
for (const f of fs.readdirSync(ROOT, { recursive: true }).filter((n) => n.endsWith('.ktx2')).sort()) {
  const p = path.join(ROOT, f), b = fs.readFileSync(p), k = read(new Uint8Array(b)); if (k.supercompressionScheme !== 2) continue;
  const raw = k.levels.map((l) => zlib.zstdDecompressSync(l.levelData));
  k.levels.forEach((l, i) => { l.levelData = new Uint8Array(zlib.zstdCompressSync(raw[i], { params: { [C.ZSTD_c_compressionLevel]: 22, [C.ZSTD_c_windowLog]: 23 }, pledgedSrcSize: raw[i].length })); });
  const out = Buffer.from(write(k)), t = read(new Uint8Array(out));
  t.levels.forEach((l, i) => { if (!zlib.zstdDecompressSync(l.levelData).equals(raw[i])) throw new Error(f + ': level ' + i + ' differs'); });
  before += b.length; const keep = out.length < b.length * .995; if (keep) fs.writeFileSync(p, out); after += keep ? out.length : b.length;
}
console.log('UASTC files', (before / 1e6).toFixed(2), '->', (after / 1e6).toFixed(2), 'MB');
