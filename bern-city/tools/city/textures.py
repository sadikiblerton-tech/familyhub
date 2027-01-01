"""Procedural PBR textures (albedo sRGB, OpenGL normal, ORM) -> public/textures/<name>_{albedo,normal,orm}.jpg, 1024 px, tileable.
Swap any of them for a scan with the same name and tile size (layers.json) and the game picks it up.
Usage: python tools/city/textures.py [name ...]"""
import json, os, sys, numpy as np, cv2
from scipy.spatial import cKDTree
from scipy import ndimage as ndi
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/textures'); N = 1024
Y, X = np.mgrid[0:N, 0:N].astype('f4') / N
R = lambda s: np.random.default_rng(s)
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def norm(a, lo=1, hi=99): p, q = np.percentile(a, (lo, hi)); return np.clip((a - p) / (q - p + 1e-9), 0, 1).astype('f4')
def fft(seed, beta=2.0, lo=1, hi=512, ax=1.0, ay=1.0):
    """Periodic noise with a power spectrum 1/f^beta between lo and hi cycles per tile; ax/ay stretch it."""
    f = np.fft.fft2(R(seed).standard_normal((N, N)))
    ky, kx = np.meshgrid(np.fft.fftfreq(N) * N * ay, np.fft.fftfreq(N) * N * ax, indexing='ij'); k = np.hypot(kx, ky)
    w = np.where((k >= lo) & (k <= hi), np.maximum(k, 1e-6) ** (-beta / 2), 0)
    a = np.fft.ifft2(f * w).real; return ((a - a.mean()) / a.std()).astype('f4')
def pts(seed, n, jitter=True):
    return R(seed).random((n, 2))
def worley(seed, n, k=2, sx=1.0, sy=1.0):
    """Distances to the k nearest of n periodic feature points (in tile units) and the index of the nearest."""
    p = pts(seed, n); o = np.array([[i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)]); q = (p[None] + o[:, None]).reshape(-1, 2) * (sx, sy)
    d, i = cKDTree(q).query(np.stack([X.ravel() * sx, Y.ravel() * sy], 1), k=k, workers=4)
    return d.reshape(N, N, k).astype('f4'), (i.reshape(N, N, k)[..., 0] % n)
def blur(a, s): return cv2.GaussianBlur(np.pad(a, 64, mode='wrap'), (0, 0), s)[64:-64, 64:-64] if s > 0 else a
def warp(a, dx, dy):
    return cv2.remap(np.tile(a, (3, 3)) if a.ndim == 2 else np.tile(a, (3, 3, 1)), ((X * N) + N + dx).astype('f4'), ((Y * N) + N + dy).astype('f4'), cv2.INTER_LINEAR)
def nrm(h, metres, tile):
    """Normal map from a height field in metres on a tile of the given size."""
    s = N / tile * metres; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * s; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * s
    n = np.stack([-gx, gy, np.ones_like(h)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)
def ao(h, metres, tile, r=(2, 6, 18), k=1.0):
    s = N / tile * metres; o = 0
    for q in r: o = o + np.clip((blur(h, q) - h) * s / q, 0, None)
    return np.clip(1 - k * o / len(r) * 1.6, .25, 1)
def col(*stops):
    """Colour ramp: [(t, '#rrggbb'), ...]"""
    t = [s[0] for s in stops]; c = np.array([[int(s[1][i:i + 2], 16) for i in (1, 3, 5)] for s in stops], 'f4') / 255
    return lambda v: np.stack([np.interp(v, t, c[:, i]) for i in range(3)], -1).astype('f4')
def mix(a, b, t): return a * (1 - t[..., None]) + b * t[..., None]
def rgb(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], 'f4') / 255
def cracks(seed, n, width=1.2, w=14):
    """Thin meandering cracks: cell borders of a warped coarse Worley diagram, partly erased."""
    d, _ = worley(seed, n); e = d[..., 1] - d[..., 0]
    e = warp(e, fft(seed + 1, 2.2, 3, 90) * w, fft(seed + 2, 2.2, 3, 90) * w)
    keep = sm(.0, .5, fft(seed + 3, 2.5, 1, 7)); return (1 - sm(0, width * 1.6 / N, e)) * keep
def patchnoise(seed, lo=1, hi=8): return norm(fft(seed, 2.4, lo, hi))

def asphalt(seed=1, old=False):
    T = 2.0; d, i = worley(seed, 46000); r = R(seed + 5).random(46000).astype('f4')
    size = .55 + .45 * r[i]; stone = 1 - sm(.0, .0042, d[..., 0] / size); e = d[..., 1] - d[..., 0]; bind = 1 - sm(0, .0016, e)
    worn = patchnoise(seed + 2); big = patchnoise(seed + 9, 1, 5); fine = fft(seed + 3, .6, 60, 512)
    h = stone * .8 * (1 - .35 * bind) + .12 * fine * .4 + .2 * norm(fft(seed + 4, 1.6, 8, 120))
    tone = r[i] ** 1.5; st = col((0, '#4c4b49'), (.45, '#6d6c69'), (.8, '#8b8883'), (1, '#b3aea6'))(tone); bi = col((0, '#37383a'), (1, '#4d4d4d'))(norm(fine))
    a = mix(bi, st, np.clip(stone * (.45 + .6 * worn) * (1 - .8 * bind), 0, 1)); a *= (.9 + .22 * big)[..., None]
    m = norm(fft(seed + 11, 1.4, 20, 300)); a = mix(a, a * rgb('#d8cfbf') * 1.06, sm(.6, .95, m) * .5)
    rough = .93 - .12 * stone * worn + .03 * fine
    if old:
        c = np.maximum(cracks(seed + 20, 7, 3.2, 22), cracks(seed + 30, 90, 2.2, 8) * sm(.5, .62, patchnoise(seed + 40)))
        h = h - 1.8 * c; a = mix(a, np.ones_like(a) * rgb('#2a2927'), np.clip(blur(c, .7) * .95, 0, 1)); a = mix(a, a * 1.14, blur(c, 9) * .8 * (1 - c))
        seal = sm(.78, .8, patchnoise(seed + 60, 1, 4)) * 0
    return T, a, h, .0016, np.clip(rough, .6, 1), 0, 1.0
def concrete(seed=2, boards=True):
    T = 2.5; a0 = patchnoise(seed, 1, 12); a1 = norm(fft(seed + 1, 1.8, 6, 200)); fine = fft(seed + 2, .7, 80, 512)
    p, _ = worley(seed + 3, 2600, 1); rr = R(seed + 4).random(2600); _, ix = worley(seed + 3, 2600, 1)
    pore = (1 - sm(.0, 1, p[..., 0] / (.0006 + .0032 * rr[ix] ** 5))) * (rr[ix] > .25)
    tone = .5 * a0 + .35 * a1 + .15 * norm(fine); h = -1.6 * pore + .10 * fine + .25 * a1
    a = col((0, '#8f8b83'), (.35, '#a5a198'), (.7, '#b6b2a8'), (1, '#c6c2b7'))(tone)
    if boards:
        nb = 20; bx = X * nb; b = np.floor(bx).astype(int) % nb; fr = bx - np.floor(bx); rb = R(seed + 7); off = rb.random(nb).astype('f4'); br = rb.normal(0, 1, nb).astype('f4')
        grain = norm(fft(seed + 8, 1.5, 4, 400, 1, 14)); knots = 0
        edge = np.exp(-((np.minimum(fr, 1 - fr)) / .02) ** 2); h = h + .9 * off[b] + .5 * grain - 0.2 * edge + 1.1 * edge * (off[(b + 1) % nb] > .5)
        a *= (1 + .035 * br[b] + .05 * (grain - .5))[..., None]; a = mix(a, a * .84, edge * .5)
        ends = ((Y + off[b]) % 1.0); ej = np.exp(-(np.minimum(ends, 1 - ends) / .0018) ** 2); h += .7 * ej; a = mix(a, a * .85, ej * .6)
    a = mix(a, a * .62, pore * .8); stain = sm(.55, .95, norm(fft(seed + 12, 2.4, 2, 40, 1, 1))); a = mix(a, a * .95, stain * .35)
    return T, a, h, .0011 if boards else .0006, np.clip(.82 + .05 * fine + .08 * (a1 - .5), .5, 1), 0, 1.0
def washed(seed=3):
    T = 1.2; d, i = worley(seed, 15000, 3); r = R(seed + 1).random(15000).astype('f4'); r2 = R(seed + 2).random(15000).astype('f4')
    e = d[..., 1] - d[..., 0]; s = sm(.0003, .0040, e); dome = np.sqrt(np.clip(s, 0, 1)); h = dome * (.6 + .6 * r2[i]) + .03 * fft(seed + 3, .7, 80, 512)
    pal = np.array([rgb(c) for c in ('#9a958a', '#b9b3a6', '#8a8782', '#c8c0b0', '#a79a86', '#77756f', '#d3cec3', '#9b8f80')], 'f4')[(r * 8).astype(int) % 8][i]
    a = mix(np.ones((N, N, 3), 'f4') * rgb('#8d887d'), pal * (.9 + .2 * r2[i])[..., None], s) * (.92 + .16 * patchnoise(seed + 5))[..., None]
    return T, a, h, .0032, np.clip(.86 - .2 * s, .5, 1), 0, 1.0
def plaster(seed=4):
    T = 1.5; d, i = worley(seed, 26000); r = R(seed + 1).random(26000); g = (1 - sm(.0, .0052, d[..., 0])) * (r[i] > .35) * (.4 + .6 * r[i]); w = norm(fft(seed + 2, 1.5, 20, 260))
    h = g * .8 + .5 * w; big = patchnoise(seed + 3, 1, 10); a = col((0, '#d6d3cb'), (1, '#eceae4'))(.55 * big + .25 * w + .2 * g); return T, a, h, .0018, np.clip(.93 - .05 * g, 0, 1), 0, 1.0
def paint(seed=5):
    T = 1.0; w = norm(fft(seed, 1.0, 40, 300)); s = norm(fft(seed + 1, 2.2, 2, 40)); d, i = worley(seed + 2, 500, 1); sp = (1 - sm(0, .0022, d[..., 0])) * (R(3).random(500)[i] > .75)
    a = (np.ones((N, N, 3)) * .93 * (.975 + .05 * s)[..., None]).astype('f4'); a = mix(a, a * rgb('#b0a090'), sp * .5); return T, a, w * .4 - sp, .00016, np.clip(.42 + .16 * s + .1 * w, 0, 1), 0, 1.0
def metal(seed=6):
    T = 1.0; br = norm(fft(seed, .8, 10, 512, .05, 1)); s = patchnoise(seed + 1, 2, 30); sp = norm(fft(seed + 2, .9, 40, 400)) ; c, i = worley(seed + 3, 260); z = R(9).random(260).astype('f4')[i]
    a = col((0, '#9a9da0'), (1, '#b9bcbe'))(.35 * z + .35 * s + .3 * sp); return T, a, br * .3 + .2 * sp, .00012, np.clip(.34 + .18 * s + .12 * z, 0, 1), 1, 1.0
def corrugated(seed=7):
    """Fibre cement sheets, corrugation pitch 177 mm, sheet laps."""
    T = 2.124; w = np.cos(X * 12 * 2 * np.pi) * .5 + .5; lap = (Y * 1) % 1; l = sm(0, .004, lap) * (1 - lap); h = w * 1.0 + l * .12; fine = fft(seed, .8, 60, 512); big = norm(fft(seed + 1, 2, 2, 60, 1.6, .6))
    d, i = worley(seed + 2, 2600); li = (1 - sm(0, .0095, d[..., 0] + .002 * fine)) * (R(8).random(2600)[i] > .72)
    a = col((0, '#77746f'), (.5, '#8f8c86'), (1, '#a5a29b'))(.5 * big + .3 * norm(fine) + .2 * w); a = mix(a, np.ones_like(a) * rgb('#a8a77f') * (.8 + .3 * norm(fine))[..., None], li * .6); a *= (.82 + .18 * w)[..., None]
    a = mix(a, a * .45, np.exp(-(lap / .004) ** 2)); return T, a, h + .01 * fine, .048, np.clip(.9 + .03 * fine, 0, 1), 0, 1.0
def tiles(seed=8):
    """Interlocking clay roof tiles (Falzziegel), 10 x 7.5 per tile of 2.4 m."""
    T = 2.4; nx, ny = 12, 8; row = np.floor(Y * ny).astype(int) % ny; fy = Y * ny % 1; cx = X * nx; c = np.floor(cx).astype(int) % nx; fx = cx % 1; rr = R(seed).random((ny, nx, 3)).astype('f4'); q = rr[row, c]
    prof = .5 * (1 - np.cos(np.clip(fx * 1.0, 0, 1) * 2 * np.pi)) ** .8; prof = np.where(fx < .16, .9 - .5 * np.cos(fx / .16 * np.pi) * .2, .25 + .5 * np.sin((fx - .16) / .84 * np.pi) ** 2 * .6)
    h = prof * .45 + fy * .9 + .05 * q[..., 0] + .012 * fft(seed + 1, .8, 50, 512); b = fft(seed + 2, 1.6, 4, 200); big = patchnoise(seed + 4, 1, 8)
    a = col((0, '#62402f'), (.3, '#7d4f3b'), (.65, '#956249'), (1, '#a9795f'))(np.clip(.2 + .45 * q[..., 1] + .12 * b * .5 + .25 * big, 0, 1)); d, i = worley(seed + 5, 1500); li = (1 - sm(0, .010, d[..., 0] + .003 * b)) * (R(4).random(1500)[i] > .7)
    a = mix(a, np.ones_like(a) * rgb('#7c7a68'), li * .55); a = mix(a, a * .35, np.exp(-(fy / .035) ** 2)); a = mix(a, a * .5, np.exp(-(np.minimum(fx, 1 - fx) / .025) ** 2) * .8); a = mix(a, a * rgb('#8b8a80') * 1.1, sm(.5, 1, norm(fft(seed + 7, 2.2, 2, 30))) * .6)
    return T, a, h, .035, np.clip(.84 + .05 * b * .4, .5, 1), 0, 1.0
def slabs(seed=9, nx=4, ny=4, T=2.0, offset=.5, gap=.0045, base=('#8e8a82', '#aaa69d', '#bdb9ae'), bev=.004):
    row = np.floor(Y * ny).astype(int) % ny; xx = (X + (row % 2) * offset / nx) % 1; c = np.floor(xx * nx).astype(int) % nx; fx = (xx * nx % 1); fy = (Y * ny % 1); dx = np.minimum(fx, 1 - fx) / nx; dy = np.minimum(fy, 1 - fy) / ny; e = np.minimum(dx, dy) * T + .0012 * fft(seed + 9, 1.6, 20, 200) * .5
    q = R(seed).random((ny, nx, 4)).astype('f4')[row, c]; s = sm(gap * .5, gap * .5 + bev, e); fine = fft(seed + 1, .7, 60, 512); m = norm(fft(seed + 2, 1.9, 3, 120)); d, i = worley(seed + 3, 14000); g = (1 - sm(0, .004, d[..., 0])) * R(seed + 4).random(14000).astype('f4')[i]
    tilt = ((fx - .5) * (q[..., 0] - .5) + (fy - .5) * (q[..., 1] - .5)) * .8; h = s * (1 + tilt) + .05 * fine * .5 - .08 * g + .12 * m; a = col((0, base[0]), (.5, base[1]), (1, base[2]))(np.clip(.35 * q[..., 2] + .35 * m + .15 * norm(fine) + .2 * (1 - g), 0, 1))
    moss = sm(.45, .8, norm(fft(seed + 6, 2, 2, 40))); j = np.ones_like(a) * rgb('#3c3a33'); j = mix(j, np.ones_like(a) * rgb('#4c5a30') * (.7 + .5 * norm(fine))[..., None], moss * .8); a = mix(j, a, s); a = mix(a, a * .78, (1 - sm(0, .03, e)) * s * .6); return T, a, h, .007, np.clip(.86 + .04 * fine * .5 + .05 * (1 - s), .5, 1), 0, 1.0
def cobble(seed=10):
    T = 1.6; n = 16; row = np.floor(Y * n).astype(int); p = []; r = R(seed)
    for j in range(n):
        for i in range(n): p.append(((i + .5 * (j % 2) + r.normal(0, .09)) / n % 1, (j + .5 + r.normal(0, .08)) / n % 1))
    p = np.array(p); o = np.array([[i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)]); q = (p[None] + o[:, None]).reshape(-1, 2); wx = X + .006 * fft(seed + 1, 2, 3, 60) * .5; wy = Y + .006 * fft(seed + 2, 2, 3, 60) * .5
    d, i = cKDTree(q).query(np.stack([wx.ravel(), wy.ravel()], 1), k=2, p=3, workers=4); d = d.reshape(N, N, 2); i = i.reshape(N, N, 2)[..., 0] % len(p); e = (d[..., 1] - d[..., 0]) * T; s = sm(.004, .03, e); v = r.random((len(p), 3)).astype('f4')[i]; f = fft(seed + 3, .9, 30, 512)
    h = np.sqrt(s) + .04 * f + .15 * v[..., 0] * s; a = col((0, '#5d5b58'), (.5, '#7f7c77'), (1, '#a09b92'))(np.clip(v[..., 1] * .7 + .25 * norm(f), 0, 1)); a = mix(np.ones_like(a) * rgb('#4a463c'), a, s); return T, a.astype('f4'), h.astype('f4'), .016, np.clip(.85 - .15 * s + .04 * f, .5, 1), 0, 1.0
def gravel(seed=11, n=9000, pal=('#9c958a', '#b6ae9f', '#837e76', '#c6bfb1', '#8f8472', '#a8a49d'), T=1.2, dark='#5b554b'):
    h = np.zeros((N, N), 'f4'); a = np.ones((N, N, 3), 'f4') * rgb(dark); r = R(seed); P = np.array([rgb(c) for c in pal], 'f4')
    for k in range(3):
        d, i = worley(seed + k * 7, n // (k + 1)); e = d[..., 1] - d[..., 0]; s = sm(.0006, .0045 + .002 * k, e); v = r.random((n // (k + 1), 3)).astype('f4')[i]; on = v[..., 0] > .35 * k; hh = (np.sqrt(s) * (.5 + .5 * v[..., 1]) + k * .35) * on; m = hh > h; h = np.where(m, hh, h); a = np.where((m & (s > .15))[..., None], P[(v[..., 2] * len(P)).astype(int) % len(P)] * (.85 + .3 * v[..., 1])[..., None], a)
    f = fft(seed + 30, .9, 40, 512); a = a * (.94 + .12 * norm(f))[..., None] * (.55 + .45 * np.clip(h, 0, 1))[..., None]; return T, a, h, .011, np.clip(.9 + .03 * f, 0, 1), 0, 1.0
def strokes(seed, n, lmin, lmax, wmin, wmax, pal, T, bend=.4, base='#2c3a17', passes=1):
    """Painter's algorithm with blades/needles seen from above; returns colour and height."""
    S = 2; M = N * S; img = np.zeros((M, M, 3), 'f4') + rgb(base); H = np.zeros((M, M), 'f4'); r = R(seed); P = np.array([rgb(c) for c in pal], 'f4'); o = M
    for k in range(n):
        z = k / n; x, y = r.random(2) * M; an = r.random() * 6.283; L = r.uniform(lmin, lmax) / T * M; w = max(1, int(round(r.uniform(wmin, wmax) / T * M))); b = r.normal(0, bend); t = np.linspace(0, 1, 7); aa = an + b * t; q = np.stack([x + np.cumsum(np.cos(aa)) * L / 7, y + np.cumsum(np.sin(aa)) * L / 7], 1)
        c = (P[r.integers(len(P))] * (.45 + .62 * z) * r.uniform(.85, 1.15)).tolist()
        for sx in ((0,) if L < x < M - L else (-M, 0, M)):
            for sy in ((0,) if L < y < M - L else (-M, 0, M)):
                qq = [np.round(q + (sx, sy)).astype('i4')]; cv2.polylines(img, qq, False, c, w, cv2.LINE_AA); cv2.polylines(H, qq, False, .15 + .85 * z, w, cv2.LINE_AA)
    return cv2.resize(img, (N, N), interpolation=cv2.INTER_AREA), cv2.resize(H, (N, N), interpolation=cv2.INTER_AREA)
def grass(seed=12):
    T = 1.6; a, h = strokes(seed, 42000, .03, .085, .0022, .0042, ('#5f7a2c', '#6d8934', '#56732b', '#7b9440', '#4d6a29', '#889a4b', '#9a9a5c'), T, .5, '#27330f'); big = patchnoise(seed + 1, 1, 9); a = a * (.84 + .3 * big)[..., None]; a = mix(a, a * rgb('#ffe9a8'), sm(.55, .95, patchnoise(seed + 2, 1, 14)) * .35)
    r = R(seed + 3)  # clover and daisy rosettes
    for k in range(60):
        x, y = r.integers(20, N - 20, 2)
        for q in range(7): cv2.circle(a, (int(x + r.normal(0, 7)), int(y + r.normal(0, 7))), int(r.integers(2, 5)), (rgb('#63823a') * r.uniform(.8, 1.2)).tolist(), -1, cv2.LINE_AA)
    return T, a, h, .016, np.full((N, N), .88, 'f4'), 0, 1.0
def soil(seed=13):
    T = 1.5; a, h = strokes(seed, 9000, .01, .07, .003, .011, ('#6b5138', '#7d6144', '#584330', '#8e7352', '#4b3a2a', '#9a8363'), T, .25, '#33281c'); d, i = worley(seed + 1, 2500); g = 1 - sm(0, .008, d[..., 0]); a = mix(a, a * .8, g * .4); return T, a * (.85 + .3 * patchnoise(seed + 2))[..., None], h, .018, np.full((N, N), .95, 'f4'), 0, 1.0
def wood(seed=14):
    """Weathered planks along v, 8 per tile."""
    T = 1.12; n = 8; b = np.floor(X * n).astype(int) % n; f = X * n % 1; r = R(seed); o = r.random((n, 3)).astype('f4'); g = norm(fft(seed + 1, 1.3, 3, 420, 1, 22)); g2 = norm(fft(seed + 2, 1.9, 2, 90, 1, 9)); gs = np.zeros_like(g)
    for i in range(n): m = b == i; gs[m] = np.roll(g, int(o[i, 0] * N), 0)[m]
    e = np.minimum(f, 1 - f) / n * T; s = sm(.002, .0055, e); a = col((0, '#5e4a36'), (.5, '#86705a'), (1, '#a8937a'))(np.clip(.55 * gs + .25 * g2 + .25 * (o[b, 1] - .3), 0, 1)); a = mix(np.ones_like(a) * rgb('#1f1a15'), a, s); return T, a, s * 1 + .1 * gs, .006, np.clip(.72 + .15 * (1 - gs), 0, 1), 0, 1.0
def fabric(seed=15):
    T = .25; n = 128; w = np.sin(X * n * 2 * np.pi); v = np.sin(Y * n * 2 * np.pi); ch = ((np.floor(X * n * 2) + np.floor(Y * n * 2)) % 2); h = np.where(ch > 0, np.abs(w), np.abs(v)); b = patchnoise(seed, 1, 20); a = np.ones((N, N, 3), 'f4') * (.80 + .14 * h * .6 + .06 * b)[..., None]; return T, a, h, .0003, np.full((N, N), .88, 'f4'), 0, 1.0
def bark(seed=16):
    T = .9; d, i = worley(seed, 420, 2, 3.2, 1); e = d[..., 1] - d[..., 0]; e = warp(e, fft(seed + 1, 2, 3, 80) * 9, fft(seed + 2, 2, 3, 80) * 9); s = sm(0, .05, e); f = norm(fft(seed + 3, 1.3, 8, 400, 1.6, .7)); h = s * .8 + .3 * f; a = col((0, '#37302a'), (.5, '#6a6057'), (1, '#948a7d'))(np.clip(.5 * s + .45 * f, 0, 1)); li = sm(.62, .85, patchnoise(seed + 5, 2, 24)); a = mix(a, a * rgb('#c3cf9a') * 1.25, li * .5); return T, a, h, .016, np.full((N, N), .93, 'f4'), 0, 1.0
def rubber(seed=17):
    T = 1.0; d, i = worley(seed, 30000); r = R(seed).random(30000).astype('f4')[i]; s = sm(0, .0022, d[..., 1] - d[..., 0]); a = np.ones((N, N, 3), 'f4') * (.62 + .25 * r + .08 * s)[..., None]; return T, a, s * (.5 + .5 * r), .0016, np.full((N, N), .9, 'f4'), 0, 1.0
def ballast(seed=18): return gravel(seed, 3200, ('#77706a', '#8b847b', '#655f5a', '#9a938a', '#7d6f63', '#5a5552'), 2.0, '#35302b')
# Order = layer index in the texture arrays of the game.
LAYERS = [('concrete_board', lambda: concrete(2, True)), ('concrete_smooth', lambda: concrete(40, False)), ('washed_concrete', washed), ('plaster', plaster), ('paint', paint), ('metal', metal), ('corrugated', corrugated), ('roof_tiles', tiles),
    ('asphalt', lambda: asphalt(1)), ('asphalt_old', lambda: asphalt(101, True)), ('pavers', lambda: slabs(9, 4, 4, 2.0)), ('paving_blocks', lambda: slabs(60, 10, 20, 2.0, .5, .004, ('#85817a', '#9c978e', '#b0aba0'), .006)), ('cobble', cobble), ('gravel', gravel), ('ballast', ballast),
    ('grass', grass), ('soil', soil), ('wood', wood), ('fabric', fabric), ('bark', bark), ('rubber', rubber)]
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); want = sys.argv[1:]; lp = OUT + '/layers.json'; meta = json.load(open(lp)) if os.path.exists(lp) else {}
    for n, f in LAYERS:
        if want and n not in want: continue
        T, a, h, m, r, metal_, aok = f(); nm = nrm(h, m, T); o = ao(h, m, T, k=aok); a = np.clip(a, 0, 1)
        w = lambda s, im, q: cv2.imwrite(f'{OUT}/{n}_{s}.jpg', (np.clip(im, 0, 1)[..., ::-1] * 255 + .5).astype('u1'), [cv2.IMWRITE_JPEG_QUALITY, q])
        w('albedo', a, 84); w('normal', nm * .5 + .5, 86); w('orm', np.stack([o, np.broadcast_to(r, (N, N)), np.full((N, N), float(metal_))], -1), 78)
        meta[n] = {'layer': [l[0] for l in LAYERS].index(n), 'tile': T, 'mean': [round(float(v), 4) for v in (np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)).mean((0, 1))]}; print(n, T, a.mean((0, 1)).round(3), 'nz', nm[..., 2].mean().round(3), flush=True)
    json.dump(dict(sorted(meta.items(), key=lambda k: k[1]['layer'])), open(lp, 'w'), indent=1)
