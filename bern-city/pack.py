# Packs dist/ into a few download files for out/. Groups: start (needed before the first picture), people, flat, later.
# Files that no code asks for are left out; files that shrink are stored as raw deflate. Models are packed more tightly before
# (tools/slimglb.mjs), PNG pictures become lossless WebP, the terrain heights are stored as differences in steps of 2 mm.
import io, os, json, shutil, struct, subprocess, sys, zlib, re
import numpy as np
from PIL import Image
D = 'dist'; O = 'out'; shutil.rmtree(O, ignore_errors=True); os.makedirs(O + '/packs')
shutil.copytree(D + '/assets', O + '/assets'); open(O + '/index.html', 'w', encoding='utf-8').write(open(D + '/index.html', encoding='utf-8').read().replace('<head>', '<head>\n  <meta name="packs" content="1">', 1))
subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(sys.argv[0])) if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(sys.argv[0])), 'tools')) else '.', 'tools/slimglb.mjs'), D], check=True)
M = {'.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript', '.wasm': 'application/wasm'}
# the player with the face of a real person is never part of the repository
if os.path.exists('private/player.glb'): shutil.copy('private/player.glb', D + '/models/character/player.glb'); print('Spielfigur aus private/')
HEAD = b'BERNCITY PACK 2\n'; LIMIT = 12e6; ORDER = ['start', 'people', 'flat', 'later']
SKIP = [r'world/building_shells\.glb', r'world/far\.bin', r'world/groundmask\.png', r'world/trees\.json', r'world/terrain_lo\.bin', r'world/manifest\.json', r'world/ortho/(core_|context)']
if os.path.exists(D + '/textures/layers_albedo.ktx2'): SKIP.append(r'textures/.*_(albedo|normal|orm)\.jpg')
# parts of the building that are seen from outside need these; the rest of the flat follows
FLAT_FIRST = re.compile(r'models/interior/(tex/(concrete|ramp|plaster)_|lm1_|[a-z]+\.(glb|json))')
try: T = json.load(open(D + '/models/props/tiles.json'))
except OSError: T = None
START = (188, -80)
def group(n):
    if n.startswith('models/character/npc_'): return 'people'
    if n.startswith('models/interior/') and not FLAT_FIRST.match(n): return 'flat'
    if n == 'world/landcover.json' or n.startswith('audio/'): return 'later'
    m = re.match(r'world/buildings_tiles/tile_(\d+)_(\d+)\.glb', n)
    if m and T:
        x = T['x0'] + int(m[1]) * T['size']; z = T['z0'] + int(m[2]) * T['size']; s = T['size']
        if max(x - START[0], 0, START[0] - x - s) ** 2 + max(z - START[1], 0, START[1] - z - s) ** 2 > 190 ** 2: return 'later'
    return 'start'
def slim(n, b):
    if n != 'world/landcover.json': return b
    L = json.loads(b); L = L if isinstance(L, list) else L['polygons']; r = lambda q: [[round(p[0], 1), round(p[1], 1)] for p in q]
    return json.dumps([{'kind': p['kind'], 'ring': r(p['ring']), **({'holes': [r(h) for h in p['holes']]} if p.get('holes') else {})} for p in L], separators=(',', ':')).encode()
def heights(b, step=.002):
    """Grid of float heights -> second differences as zigzag integers, byte by byte; unpacked by src/core/packs.ts."""
    m = json.load(open(D + '/world/manifest.json'))['terrain']; q = np.round(np.frombuffer(b, '<f4').reshape(m['nz'], m['nx']) / step).astype('<i4')
    d = np.diff(np.diff(q, axis=1, prepend=0), axis=0, prepend=0).astype('<i4'); return ((d << 1) ^ (d >> 31)).astype('<u4').view('u1').reshape(-1, 4).T.tobytes(), [m['nx'], step]
def webp(b):
    i = Image.open(io.BytesIO(b)); i.load(); o = io.BytesIO(); i.save(o, 'webp', lossless=True, quality=100, method=6, exact=True); q = Image.open(io.BytesIO(o.getvalue())); q.load()
    assert np.array_equal(np.asarray(i.convert('RGBA')), np.asarray(q.convert('RGBA'))); return o.getvalue()
packs = []; files = {}; left = []; todo = {g: [] for g in ORDER}
for r, _, fs in sorted(os.walk(D)):
    for f in sorted(fs):
        p = os.path.join(r, f); n = os.path.relpath(p, D)
        if n.startswith('assets/') or n == 'index.html': continue
        if any(re.match(s + ('' if s.endswith(')') else '$'), n) for s in SKIP): left.append((n, os.path.getsize(p))); continue
        todo[group(n)].append((n, p))
for g in ORDER:
    cur = bytearray(HEAD)
    def flush():
        global cur
        if len(cur) > len(HEAD): n = f'{g}{sum(p["group"] == g for p in packs)}.bin'; open(f'{O}/packs/{n}', 'wb').write(cur); packs.append({'file': n, 'size': len(cur), 'group': g})
        cur = bytearray(HEAD)
    for n, p in todo[g]:
        b = slim(n, open(p, 'rb').read()); z = 0; grid = None; kind = M.get(os.path.splitext(n)[1], 'application/octet-stream')
        if n == 'world/terrain.bin': b, grid = heights(b)
        if n.endswith('.png'):
            w = webp(b)
            if len(w) < len(b): b = w; kind = 'image/webp'
        size = len(b)
        if n.endswith('.glb'):
            j = json.loads(b[20:20 + struct.unpack('<I', b[12:16])[0]]); ext = [i['uri'] for i in j.get('images', []) if 'uri' in i and not i['uri'].startswith('data')]
            if ext: print('extern', n, ext[:3])
        if not n.endswith(('.jpg', '.png', '.webp')):
            c = zlib.compressobj(9, zlib.DEFLATED, -15); q = c.compress(b) + c.flush()
            if len(q) < len(b) * 0.93: b = q; z = size
        if len(cur) + len(b) > LIMIT and len(cur) > len(HEAD): flush()
        files[n] = [len(packs), len(cur), len(b), kind, z] + ([grid] if grid else []); cur += b
    flush()
json.dump({'packs': packs, 'files': files}, open(O + '/packs/index.json', 'w'), separators=(',', ':'))
S = {g: round(sum(p['size'] for p in packs if p['group'] == g) / 1e6, 1) for g in ORDER}; app = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(O + '/assets') for f in fs)
print('Dateien', len(files), 'MB', S, 'Programm', round(app / 1e6, 1), 'weggelassen', len(left), round(sum(x[1] for x in left) / 1e6, 1), 'MB')
if '-v' in sys.argv: print(*left, sep='\n')
