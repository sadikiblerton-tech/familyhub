"""Game-ready tiles from CC0 scans (Poly Haven): ref/cc0/src1k -> ref/ready/textures/<name>_{albedo,normal,orm}.jpg + sources.json (layers.json comes from pack_layers.mjs).
Same file names, size and channel order as tools/city/textures.py writes, so a set can be copied over public/textures one by one.
Usage: python tools/city/scans.py [name ...]   Sources and sizes: docs/MATERIAL_PLAN.md"""
import json, os, sys, numpy as np, cv2
from scipy import ndimage as ndi
ROOT = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../..'); SRC = ROOT + '/ref/cc0/src1k/'; OUT = ROOT + '/ref/ready/textures/'; N = 1024
LUM = np.array([.2126, .7152, .0722], 'f4')
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4).astype('f4')
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, 1) ** (1 / 2.4) - .055).astype('f4')
def blur(a, s): p = int(min(N, 3 * s)); return cv2.GaussianBlur(np.pad(a, [(p, p), (p, p)] + [(0, 0)] * (a.ndim - 2), mode='wrap'), (0, 0), s)[p:-p, p:-p]
def read(p): return cv2.imread(p, cv2.IMREAD_COLOR)[..., ::-1].astype('f4') / 255
def load(n): return lin(read(SRC + n + '_diff_1k.jpg')), read(SRC + n + '_nor_gl_1k.jpg') * 2 - 1, read(SRC + n + '_arm_1k.jpg')
def unit(v): v = v.copy(); v[..., 2] = np.maximum(v[..., 2], .05); return v / np.linalg.norm(v, axis=-1, keepdims=True)
def tone(a, target, keep=1.0, flat=.6, contrast=1.0, s=110, cs=0):
    """Match the mean to `target` (linear rgb), keep a share of the colour differences, remove `flat` of the large light and dark clouds that reveal a repeat."""
    y = a @ LUM; c = a / np.maximum(y, 1e-4)[..., None]; cm = (a.mean((0, 1)) / max(1e-4, y.mean())); c = cm + (c - cm) * keep
    if cs: lc = blur(c, cs); c = c - (lc - cm) * .85
    lo = blur(y, s); y = y * (1 - flat + flat * y.mean() / np.maximum(lo, 1e-4)); y = y.mean() * (np.maximum(y, 1e-5) / y.mean()) ** contrast
    o = np.maximum(c, 0) * y[..., None]; t = np.array(target, 'f4'); 
    for _ in range(4): o = np.clip(o * (t / o.mean((0, 1))), 0, .92)
    return o
def rot90(a, n, m):
    """Quarter turn of picture and normals, clockwise: old up points right."""
    r = lambda q: np.rot90(q, -1).copy(); n = r(n); return r(a), np.stack([n[..., 1], -n[..., 0], n[..., 2]], -1), r(m)
def scaled(n, k): n = n.copy(); n[..., :2] *= k; return unit(n)
def plain(src, target, keep=1.0, flat=.6, contrast=1.0, rough=(0, 1), ns=1.0, rot=False, metal=0, hf=None, pre=None, s=110, cs=0, hp=0, cap=0):
    a, n, m = load(src)
    if pre: a, n, m = pre([a, n, m])
    if rot: a, n, m = rot90(a, n, m)
    if hf: a = hf(a)
    if hp: n, m = n.copy(), m.copy(); m -= blur(m, hp) - m.mean((0, 1)); n[..., :2] -= blur(n[..., :2], hp)  # broad bumps show the repeat
    if cap: y = a @ LUM; a = a * np.minimum(1, cap * y.mean() / np.maximum(y, 1e-4))[..., None]  # bright marks
    return tone(a, target, keep, flat, contrast, s, cs), scaled(n, ns), np.stack([m[..., 0], np.clip(rough[0] + rough[1] * m[..., 1], .05, 1), np.full(m.shape[:2], metal, 'f4')], -1)
def quilt(maps, x0, x1, rolls=(0, 395, 700, 170), b=40):
    """Tile put together from one clean vertical strip (x0..x1 of the picture), each time shifted along its length; soft seams of 2 b pixels."""
    k = len(rolls); w = N // k; X0, X1 = int(x0 * N), int(x1 * N); assert X1 - X0 >= w + 2 * b, (X1 - X0, w + 2 * b); out = [np.zeros_like(q) for q in maps]; W = np.zeros((N, N), 'f4'); r = np.random.default_rng(4)
    mean = [q.mean((0, 1)) for q in maps]
    for i, ro in enumerate(rolls):
        x = X0 + int(r.integers(0, X1 - X0 - w - 2 * b + 1)); ramp = np.ones(w + 2 * b, 'f4'); ramp[:2 * b] = np.linspace(0, 1, 2 * b); ramp[-2 * b:] = np.linspace(1, 0, 2 * b); ix = (np.arange(w + 2 * b) + i * w - b) % N
        for o, q, c in zip(out, maps, mean): o[:, ix] += np.roll(q - c, ro, 0)[:, x:x + w + 2 * b] * ramp[None, :, None]
        W[:, ix] += ramp ** 2
    return [c + o / np.sqrt(W)[..., None] for o, c in zip(out, mean)]  # keeps the contrast inside the seams
def heal(maps, spots):
    """Covers single marks (x, y, radius in shares of the tile) with a patch of the same scan from a place without marks."""
    yy, xx = np.mgrid[0:N, 0:N] / N; d = lambda x, y: np.hypot((xx - x + .5) % 1 - .5, ((yy - y + .5) % 1 - .5) * .8); M = np.zeros((N, N), 'f4')
    for x, y, r in spots: M = np.maximum(M, np.clip((r * 1.25 - d(x, y)) / (r * .35), 0, 1))
    f = np.fft.rfft2((M > 0).astype('f4')); ov = np.fft.irfft2(f * np.conj(f), (N, N)); dy, dx = np.unravel_index(np.argmin(ov), (N, N)); print('  shift', dx, dy, 'overlap px', int(ov.min())); w = (M * M * (3 - 2 * M))[..., None]
    return [q * (1 - w) + np.roll(q, (dy, dx), (0, 1)) * w for q in maps]
KNOTS = [(.17, .39, .055), (.19, .49, .05), (.10, .75, .07), (.51, .25, .05), (.64, .57, .075), (.82, .51, .08), (.92, .91, .07), (.53, .72, .05)]
def slabs():
    """Concrete slabs 50 x 50 cm in half bond: own joints, surface from the scan granular_concrete (2.4 m)."""
    a, n, m = load('granular_concrete'); T = 2.0; k = T / 2.4; r = np.random.default_rng(9); q = N // 4; A, Nn, M, H = np.zeros((N, N, 3), 'f4'), np.zeros((N, N, 3), 'f4'), np.zeros((N, N, 3), 'f4'), np.zeros((N, N), 'f4'); t = (np.arange(q) * k).astype('f4'); gx, gy = np.meshgrid(t, t)
    yy, xx = np.mgrid[0:q, 0:q].astype('f4') + .5; e = np.minimum(np.minimum(xx, q - xx), np.minimum(yy, q - yy)) * T / N * 1000  # mm to the slab edge
    for j in range(4):
        for i in range(4):
            ox, oy = r.uniform(0, N, 2); mx, my = ((gx + ox) % N).astype('f4'), ((gy + oy) % N).astype('f4'); s = lambda z: cv2.remap(z, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP); x0 = (i * q + (j % 2) * q // 2) % N; ix = (np.arange(q) + x0) % N; sl = np.ix_(np.arange(j * q, (j + 1) * q), ix); c = r.uniform(.88, 1.10)
            A[sl] = s(a) * c * (1 + np.array([1, 0, -1]) * r.uniform(-.006, .006)); Nn[sl] = s(n); M[sl] = s(m)
            wob = e + .9 * (s(a @ LUM) / .14 - 1); H[sl] = np.clip((wob - 2.2) / 5.5, 0, 1)
    joint = np.clip(1 - H * 2.2, 0, 1); js = blur(r.standard_normal((N, N)).astype('f4'), 2); js = np.clip(.5 + js * 2, 0, 1); dirt = np.array([.035, .031, .022]) * (.7 + .6 * js[..., None]); green = np.array([.035, .050, .014]); g = np.clip(blur(r.standard_normal((N, N)).astype('f4'), 24) * 30, 0, 1)[..., None] * .6; dirt = dirt * (1 - g) + green * g
    A = tone(A, (.30, .288, .262), .55, .0, .9) * (.80 + .20 * np.clip(H, 0, 1))[..., None]; A = A * (1 - joint[..., None]) + dirt * joint[..., None]; h = blur(H, 1.0) * .0035; s = N / T; gx_ = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * s; gy_ = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * s
    n2 = Nn.copy(); n2[..., :2] *= .55 * (1 - joint[..., None]); n2[..., 0] -= gx_; n2[..., 1] += gy_; return A, unit(n2), np.stack([np.clip((.45 + .55 * M[..., 0]) * (.45 + .55 * H), 0, 1), np.clip(.35 + .62 * M[..., 1], 0, 1), np.zeros((N, N), 'f4')], -1)
def mulch(a):
    """Takes the yellow petals back to the brown of the chips."""
    y = a @ LUM; hue = a[..., 1] / np.maximum(a[..., 0], 1e-4); w = np.clip(blur(np.clip((hue - .57) / .05, 0, 1), 1.5) * 1.6, 0, 1)[..., None]; c = a.mean((0, 1)) / (a.mean((0, 1)) @ LUM); return a * (1 - w) + c * np.minimum(y, .09)[..., None] * w
def unmoss(a):
    y = a @ LUM; w = np.clip((a[..., 1] / np.maximum(a[..., 0], 1e-4) - .92) / .10, 0, 1); w = blur(w, 2)[..., None] * .9; c = a.mean((0, 1)) / (a.mean((0, 1)) @ LUM); return a * (1 - w) + c * y[..., None] * w
Y = lambda y, c: tuple(np.array(c) / (np.array(c) @ LUM) * y)
ASPH = (1.0, 1.0, .985)  # aerial photo: sunlit roads and yards are neutral grey within 2 %
# name: (tile in metres, source, builder). Names of the first block replace layers of src/world/material.ts.
SETS = {
    'concrete_board': (2.0, 'concrete_layers_02', lambda: plain('concrete_layers_02', (.355, .340, .306), .35, .35, 1.0, rot=True)),
    'concrete_smooth': (2.0, 'painted_plaster_wall', lambda: plain('painted_plaster_wall', (.385, .368, .330), .1, .6, .9, (.05, .92), s=50)),
    'washed_concrete': (2.1, 'gravel_concrete_02', lambda: plain('gravel_concrete_02', (.300, .272, .228), .7, .5, 1.1, (.1, .85), .8)),
    'plaster': (2.0, 'white_stucco', lambda: plain('white_stucco', (.700, .682, .640), .8, .3, 1.0)),
    'corrugated': (2.7, 'corrugated_iron_02', lambda: plain('corrugated_iron_02', (.225, .222, .210), .15, .5, 1.0, (.15, .7))),
    'roof_tiles': (2.6, 'clay_roof_tiles_03', lambda: plain('clay_roof_tiles_03', (.205, .088, .050), .75, .5, 1.0)),
    'asphalt': (2.0, 'asphalt_pit_lane', lambda: plain('asphalt_pit_lane', Y(.086, ASPH), .35, .85, .85, (.18, .76), .8)),
    'asphalt_old': (3.0, 'asphalt_02', lambda: plain('asphalt_02', Y(.108, ASPH), .35, .95, .85, (.18, .76), .8, pre=lambda q: quilt(q, .17, .505), s=16, hp=16)),
    'pavers': (2.0, 'granular_concrete + own joints', slabs),
    'paving_blocks': (1.92, 'concrete_pavers', lambda: plain('concrete_pavers', (.235, .222, .196), .45, .45, .9)),
    'cobble': (2.5, 'cobblestone_pavement', lambda: plain('cobblestone_pavement', (.172, .165, .148), .45, .4, 1.1, ns=1.5)),
    'gravel': (2.0, 'gravel_floor_02', lambda: plain('gravel_floor_02', (.300, .282, .240), .8, .5, 1.3, (.55, .45), .75)),
    'soil': (2.0, 'yellow_flower_mulch', lambda: plain('yellow_flower_mulch', (.105, .068, .040), .25, .6, 1.1, hf=mulch, ns=.9)),
    'wood': (1.0, 'brown_planks_03', lambda: plain('brown_planks_03', (.215, .165, .118), .8, .7, .9, (.3, .7), s=60)),
    'bark': (0.9, 'bark_brown_02', lambda: plain('bark_brown_02', (.120, .102, .078), .45, .9, .95, hf=unmoss, ns=.85, pre=lambda q: heal(q, KNOTS), s=70, cs=60)),
    # extra sets for new layers or models
    'forest_floor': (2.35, 'mud_forest', lambda: plain('mud_forest', (.072, .046, .024), .85, .5, .95)),
    'leaf_litter': (2.3, 'forest_leaves_03', lambda: plain('forest_leaves_03', (.082, .058, .028), .9, .5, 1.0)),
    'bark_pine': (2.0, 'pine_bark', lambda: plain('pine_bark', (.135, .092, .062), .6, .6, 1.0, cap=2.0)),
    'bark_cherry': (1.6, 'sakura_bark', lambda: plain('sakura_bark', (.165, .128, .098), .7, .6, 1.0)),
    'concrete_formed': (2.71, 'concrete_wall_008', lambda: plain('concrete_wall_008', (.360, .345, .308), .7, .3, 1.0)),
}
DROP = list(SETS)[:15]
def write(name, tile, src, a, n, m, d=OUT):
    os.makedirs(d, exist_ok=True); sv = lambda s, v, q, full: cv2.imwrite(f'{d}{name}_{s}.jpg', np.clip(v * 255 + .5, 0, 255).astype('u1')[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, q, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, 0x111111 if full else 0x221111, cv2.IMWRITE_JPEG_OPTIMIZE, 1])
    n = unit(n); sv('albedo', srgb(a), 86, False); sv('normal', n * .5 + .5, 84, True); sv('orm', m, 82, True)
    kb = {s: os.path.getsize(f'{d}{name}_{s}.jpg') // 1024 for s in ('albedo', 'normal', 'orm')}; p = d + 'sources.json'; J = json.load(open(p)) if os.path.exists(p) else {}
    J[name] = dict(source=src, tile=tile, mean=[round(float(v), 4) for v in a.mean((0, 1))], luminance=round(float((a @ LUM).mean()), 4), rough=round(float(m[..., 1].mean()), 3), kb=kb); json.dump(J, open(p, 'w'), indent=1); print(name, J[name], flush=True)
if __name__ == '__main__':
    for k in sys.argv[1:] or SETS: t, s, f = SETS[k]; write(k, t, s, *f())
