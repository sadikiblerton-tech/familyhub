"""Foliage and turf from photographed leaves and blades (CC0, Poly Haven plant models, ref/cc0/plants).
  atlas   ref/ready/textures/leaves.webp   same 4 x 4 layout as public/textures/leaves.webp (stem at the bottom centre of a cell, growing up)
  turf    ref/ready/textures/grass_*, meadow_*   tileable, seen from above, blade by blade
  cards   ref/ready/textures/plants.webp + plants.json   tufts, fern, dock, dandelion, clover, nettle for ground cover cards
Usage: python tools/city/scan_plants.py [atlas] [turf] [cards]"""
import json, math, os, random, sys, numpy as np, cv2
from scipy import ndimage as ndi
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scans as S
SRC, OUT, LUM = S.ROOT + '/ref/cc0/plants/', S.OUT, S.LUM
_c = {}
def sheet(n):
    if n not in _c:
        d = cv2.imread(SRC + n + '_diff_1k.jpg')[..., ::-1].astype('f4') / 255; a = cv2.imread(SRC + n + '_alpha_1k.png', cv2.IMREAD_UNCHANGED).astype('f4'); a = a / a.max(); a = a if a.ndim == 2 else a[..., 0]; _c[n] = (S.lin(d), a)
    return _c[n]
def cut(n, box, rot=0, clean=0):
    """Largest piece inside box (x0, y0, x1, y1 in shares of the sheet) as premultiplied linear rgba; rot in degrees clockwise brings the tip up. clean = opening radius that removes stray slivers."""
    d, a = sheet(n); H = a.shape[0]; x0, y0, x1, y1 = [int(v * H) for v in box]; d, a = d[y0:y1, x0:x1], a[y0:y1, x0:x1].copy(); m = (a > .4)
    if clean > 0: k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * clean + 1,) * 2); m = cv2.dilate(cv2.morphologyEx(m.astype('u1'), cv2.MORPH_OPEN, k), np.ones((3, 3), 'u1')) > 0
    l, c = ndi.label(m, np.ones((3, 3))); 
    if c > 1 and clean >= 0: m = l == 1 + int(np.argmax(ndi.sum(m, l, range(1, c + 1))))
    a = a * (cv2.dilate(m.astype('u1'), np.ones((3, 3), 'u1')) > 0); im = np.dstack([d * a[..., None], a]).astype('f4')
    if rot:
        h, w = a.shape; M = cv2.getRotationMatrix2D((w / 2, h / 2), -rot, 1); L = int(math.hypot(w, h)) + 2; M[:, 2] += (L - w) / 2, (L - h) / 2; im = cv2.warpAffine(im, M, (L, L), flags=cv2.INTER_LINEAR)
    ys, xs = np.nonzero(im[..., 3] > .1); return im[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
def recol(im, target, keep=.35, contrast=1.0):
    """Shifts a piece to a target colour (linear), keeping its own light and dark pattern and a share of its hue."""
    a = im[..., 3:]; c = im[..., :3] / np.maximum(a, 1e-3); w = a[..., 0]; m = (c * a).sum((0, 1)) / max(w.sum(), 1e-3); y = c @ LUM; my = max(m @ LUM, 1e-4); t = np.array(target, 'f4'); hue = c / np.maximum(y, 1e-4)[..., None] - m / my
    o = (t / (t @ LUM) + hue * keep) * ((np.maximum(y, 1e-5) / my) ** contrast * (t @ LUM))[..., None]; return np.dstack([np.clip(o, 0, 1) * a, a]).astype('f4')
class Canvas:
    def __init__(s, n, wrap=False): s.n, s.wrap = n, wrap; s.c = np.zeros((n, n, 4), 'f4'); s.h = np.zeros((n, n), 'f4'); s.half = {}
    def paste(s, im, x, y, ang, L, k=1.0, squash=1.0, anchor=(.5, 1.0), z=None, shear=0.0):
        """Base of the piece at x, y; tip points along ang (radians, screen axes); L = length in pixels."""
        h, w = im.shape[:2]; q = L / h; p = im
        while q < .5 and min(p.shape[:2]) > 3:
            if id(p) not in s.half: s.half[id(p)] = (p, cv2.resize(p, (max(1, p.shape[1] // 2), max(1, p.shape[0] // 2)), interpolation=cv2.INTER_AREA))
            p = s.half[id(p)][1]; q = L / p.shape[0]
        h, w = p.shape[:2]; c, n = math.cos(ang), math.sin(ang); up, rt = np.array([c, n]), np.array([-n, c]) * squash; R = np.array([rt * q, -(up * q) + 0]).T; R[:, 1] += rt * q * shear; an = np.array([anchor[0] * w, anchor[1] * h]); cor = np.array([[0, 0], [w, 0], [0, h], [w, h]]) @ R.T - an @ R.T; lo = np.floor(cor.min(0) + (x, y)).astype(int) - 1; hi = np.ceil(cor.max(0) + (x, y)).astype(int) + 2; W, Hh = hi - lo
        if min(W, Hh) < 1 or max(W, Hh) > 3000: return
        M = np.hstack([R, (np.array([x, y]) - lo - an @ R.T)[:, None]]).astype('f4'); t = cv2.warpAffine(p, M, (int(W), int(Hh)), flags=cv2.INTER_LINEAR); 
        if s.wrap: iy, ix = np.arange(lo[1], hi[1]) % s.n, np.arange(lo[0], hi[0]) % s.n; g = np.ix_(iy, ix)
        else:
            a0, b0, a1, b1 = max(0, lo[1]), max(0, lo[0]), min(s.n, hi[1]), min(s.n, hi[0])
            if a1 <= a0 or b1 <= b0: return
            t = t[a0 - lo[1]:a1 - lo[1], b0 - lo[0]:b1 - lo[0]]; g = np.s_[a0:a1, b0:b1]
        al = t[..., 3:]; t = t * np.array([k, k, k, 1], 'f4'); s.c[g] = s.c[g] * (1 - al) + t
        if z is not None: s.h[g] = np.where(al[..., 0] > .5, z, s.h[g])
# tip-up leaves; linden = heart-shaped, serrated leaves of shrub_03; birch and poplar = shrub_01; hedge = oval leaves of searsia_lucida; beech = tree_small_02; maple = nettle leaves, the nearest lobed shape available
def leaves():
    A = lambda n, L: [cut(n, *b) for b in L]
    return dict(linden=A('shrub_03', [((.03, .31, .32, .65),), ((.47, .60, .76, .935),), ((.31, .115, .52, .355),), ((.42, .375, .60, .59),), ((.05, .04, .27, .30),), ((.045, .67, .25, .905),)]),
        birch=A('shrub_01', [((.44, .0, .69, .40),), ((.20, .41, .475, .81),), ((.675, .39, .93, .77),), ((.74, .125, .885, .355),), ((.575, .705, .67, .885),)]),
        privet=A('searsia_lucida', [((.05, .07, .19, .22), 130), ((.03, .20, .175, .39), 155), ((.18, .23, .33, .40), 140), ((.36, .23, .505, .385), -148), ((.27, .13, .45, .25), -115), ((.50, .02, .595, .21), 200)]),
        beech=A('tree_small_02_leaves', [((.0, .03, .22, .17), -75, 13), ((.0, .30, .23, .45), -75, 13), ((.0, .70, .24, .85), -80, 13), ((.22, .40, .44, .52), -80, 13), ((.22, .74, .44, .87), -85, 13), ((.66, .48, .84, .58), 75, 13)]),
        maple=A('nettle_plant', [((.0, .05, .19, .26), 92, 4), ((.0, .28, .23, .50), 92, 4), ((.02, .55, .21, .73), 92, 4), ((.36, .62, .60, .86), 0, 4), ((.49, .33, .66, .58), 172, 4), ((.78, .76, .97, .94), -92, 4)]))
def spr(): return [cut('fir_tree_01_twig', b, clean=-1) for b in ((.30, .395, .65, .78), (.63, .445, .96, .83), (.65, .04, .945, .375), (.18, .045, .42, .315))]
def pin(): return [cut('pine_tree_01_twig', (.03, .04, .225, .445)), cut('pine_tree_01_twig', (.655, .34, .94, .52), -115)]
C, Q = 512, 2; NN = C * Q
GREEN = {'linden': (.085, .150, .030), 'maple': (.070, .130, .028), 'birch': (.110, .165, .038), 'poplar': (.078, .135, .034), 'beech': (.072, .125, .026), 'privet': (.050, .095, .026), 'dark': (.040, .078, .024), 'olive': (.135, .155, .050), 'red': (.085, .020, .020), 'spruce': (.024, .048, .020), 'pine': (.040, .066, .032)}
def finish(c):
    """Halve, then bleed colour into the empty parts so that small mip levels keep green edges."""
    im = cv2.resize(c, (C, C), interpolation=cv2.INTER_AREA); rgb, al = im[..., :3], im[..., 3]; acc, w = rgb.copy(), al.copy()
    for s in (2, 6, 20, 80): k = np.clip(1 - w, 0, 1); b = cv2.GaussianBlur(rgb, (0, 0), s); acc += b * k[..., None]; w += cv2.GaussianBlur(al, (0, 0), s) * k
    return np.dstack([S.srgb(acc / np.maximum(w, 1e-4)[..., None]), al])
def leaf(cv, L, col, x, y, a, s, k, r, keep=.3): i = r.randrange(len(L)); im = recolc(L, i, col, keep); j = r.uniform(.8, 1.2); cv.paste(im * np.array([j * r.uniform(.9, 1.15), j, j * r.uniform(.85, 1.1), 1], 'f4'), x, y, a, s, k, squash=r.choice([-1, 1]) * r.uniform(.55, 1.0), shear=r.uniform(-.15, .15))
_rc = {}
def recolc(L, i, col, keep):
    key = (id(L), i, col)
    if key not in _rc: _rc[key] = recol(L[i], GREEN[col], keep)
    return _rc[key]
def twig(L, col, size, n, seed, fill=1.0):
    cv = Canvas(NN); r = random.Random(seed); wood = np.zeros((NN, NN), 'u1'); st = []
    def stem(x, y, a, L_, w, dep):
        k = 9; p = [(x, y)]
        for i in range(k): a += r.uniform(-.13, .13); x += math.cos(a) * L_ / k; y += math.sin(a) * L_ / k; p.append((x, y)); st.append((x, y, a, dep, i / k))
        for i in range(k): cv2.line(wood, tuple(int(v) for v in p[i]), tuple(int(v) for v in p[i + 1]), 255, max(2, int(w * (1 - .6 * i / k))), cv2.LINE_AA)
        if dep < 2:
            for i in range(2, k): r.random() < .92 and stem(*p[i], a + (1 if i % 2 else -1) * r.uniform(.55, 1.05), L_ * r.uniform(.40, .60) * (1 - .35 * i / k), w * .55, dep + 1)
    stem(NN * .5, NN * .985, -math.pi / 2, NN * .80 * fill, NN * .012, 0); w = (wood / 255.).astype('f4'); cv.c[:] = np.dstack([w[..., None] * np.array([.075, .055, .035], 'f4'), w]); P = []
    for (x, y, a, dep, t) in st:
        for _ in range(int(n) + (r.random() < n % 1)):
            if dep or r.random() < .4: P.append((x + r.uniform(-.012, .012) * NN, y + r.uniform(-.012, .012) * NN, a + r.choice([-1, 1]) * r.uniform(.2, 1.3)))
    r.shuffle(P)
    for i, (x, y, a) in enumerate(P):
        s = NN * size * r.uniform(.65, 1.15); a = a * .75 + .25 * (math.pi / 2 if r.random() < .5 else a); ex, ey = x + math.cos(a) * s, y + math.sin(a) * s
        if min(ex, x) < s * .45 or max(ex, x) > NN - s * .45 or min(ey, y) < s * .3 or max(ey, y) > NN - s * .25: continue
        leaf(cv, L, col, x, y, a, s, .38 + .8 * i / len(P), r)
    return cv.c
def clump(L, col, size, n, seed, rad=.48):
    cv = Canvas(NN); r = random.Random(seed)
    for i in range(n):
        t = r.uniform(0, 2 * math.pi); q = math.sqrt(r.random()) * (rad - size * .8) * (1 + .16 * math.sin(t * 3 + seed) + .1 * math.sin(t * 7)); leaf(cv, L, col, NN * (.5 + q * math.cos(t)), NN * (.5 + q * math.sin(t)), r.uniform(0, 2 * math.pi), NN * size * r.uniform(.7, 1.15), .24 + .92 * i / n, r)
    return cv.c
def spray(P, col, seed, pine=False):
    """Flat bough: a main axis with real sprigs on side shoots, longest at the base."""
    cv = Canvas(NN); r = random.Random(seed); Z = []; line = lambda a, b, w: cv2.line(cv.c, tuple(int(v) for v in a), tuple(int(v) for v in b), (.055, .038, .022, 1), max(2, int(w)), cv2.LINE_AA)
    x0, y0, y1 = NN * .5, NN * .985, NN * (.16 if not pine else .30); line((x0, y0), (x0, y1), NN * .012); k = 11 if not pine else 5
    for i in range(k):
        t = i / (k - 1); y = y0 + (y1 - y0) * (.10 + .86 * t) if not pine else y0 + (y1 - y0) * (.35 + .6 * t); L_ = NN * (.43 * (1 - t) ** .75 + .07 if not pine else .27 * (1 - .45 * t))
        for sg in (-1, 1):
            a = -math.pi / 2 + sg * (1.02 - .22 * t + r.uniform(-.06, .06)); e = (x0 + math.cos(a) * L_, y + math.sin(a) * L_); line((x0, y), e, NN * .006); m = max(1, int(L_ / (NN * .062))) if not pine else 1
            for j in range(m):
                f = (j + .35) / m if not pine else .45; c = (x0 + (e[0] - x0) * f, y + (e[1] - y) * f); s = NN * (.185 if not pine else .30) * r.uniform(.85, 1.1)
                for d in ((-.5, .5, 0) if not pine else (-.55, .55, 0)): Z.append((r.random(), *c, a + d + r.uniform(-.12, .12), s * (1 if d == 0 else .8)))
    for d in (-.35, .35, 0): Z.append((1, x0, y1 + NN * .05, -math.pi / 2 + d, NN * (.19 if not pine else .34)))
    Z.sort()
    for i, (_, x, y, a, s) in enumerate(Z): cv.paste(recolc(P, r.randrange(len(P)), col, .25) * np.array([1, 1, 1, 1], 'f4'), x, y, a, s, .55 + .75 * i / len(Z) * r.uniform(.9, 1.1), squash=r.choice([-1, 1]) * r.uniform(.8, 1))
    return cv.c
def atlas():
    L = leaves(); sp, pi = spr(), pin(); li, bi, be, ma, pr = L['linden'], L['birch'], L['beech'], L['maple'], L['privet']
    J = [lambda: twig(li, 'linden', .070, .95, 1), lambda: twig(ma, 'maple', .085, .75, 2), lambda: twig(bi, 'birch', .052, 1.9, 3), lambda: twig(bi, 'poplar', .062, 1.8, 4), lambda: spray(sp, 'spruce', 5), lambda: spray(pi, 'pine', 6, True), lambda: clump(pr, 'privet', .056, 1900, 7, .50), lambda: clump(li, 'linden', .044, 1700, 8),
         lambda: clump(bi, 'birch', .042, 3000, 9), lambda: clump(be, 'dark', .050, 1700, 10), lambda: twig(li, 'linden', .068, .95, 11), lambda: twig(be, 'beech', .056, 1.5, 12), lambda: clump(bi, 'poplar', .048, 2400, 13), lambda: twig(pr, 'olive', .058, 1.5, 14), lambda: twig(bi, 'red', .064, 1.2, 15), lambda: clump(ma, 'maple', .058, 1050, 16)]
    A = np.zeros((C * 4, C * 4, 4), 'f4')
    for i, f in enumerate(J): im = finish(f()); y, x = i // 4 * C, i % 4 * C; A[y:y + C, x:x + C] = im; print(i, 'coverage', round(float(im[..., 3].mean()), 2), flush=True)
    from PIL import Image; im = Image.fromarray((np.clip(A, 0, 1) * 255 + .5).astype('u1')); im.save(OUT + 'leaves.webp', quality=86, exact=True, method=5); print('leaves.webp', os.path.getsize(OUT + 'leaves.webp') // 1024, 'KB')
def turf(name, tile, seed, n, length, mix, target):
    """Blades and tufts laid down from the soil upwards on a wrapped canvas of 2048 px."""
    F = 2048; cv = Canvas(F, True); r = random.Random(seed); mm = F / tile / 1000; cv.c[:] = (.030, .036, .012, 1)
    B = [cut('grass_medium_02', b) for b in ((.355, .225, .42, .735), (.02, .02, .13, .97), (.14, .15, .29, .97), (.66, .16, .77, .90), (.84, .01, .99, .98))]; D = [cut('grass_medium_02', b) for b in ((.44, .04, .61, .76), (.545, .44, .64, .81))]
    T = [cut('grass_bermuda_01', b) for b in ((.34, .015, .48, .32), (.525, .02, .67, .245), (.53, .35, .73, .55), (.77, .31, .94, .55), (.27, .395, .47, .545), (.04, .405, .20, .55))]; V = [cut('shrub_sorrel_01', b) for b in ((.0, .02, .405, .37), (.45, .02, .87, .40), (.01, .42, .43, .81))]; W = [cut('dandelion_01', (.02, .21, .175, .945)), cut('weed_plant_02', (.25, .29, .74, .47), 90)]
    G = [(.070, .118, .024), (.085, .135, .028), (.100, .140, .036), (.060, .100, .022)]; bl = [[recol(b, g, .3) for g in G] for b in B]; tf = [[recol(b, g, .3) for g in G] for b in T]; dr = [recol(b, (.24, .19, .10), .4) for b in D]; cl = [recol(v, (.062, .112, .028), .3) for v in V]; wd = [recol(v, (.070, .110, .026), .3) for v in W]
    fx, fy = [r.uniform(0, 6.28) for _ in range(4)], [r.uniform(0, 6.28) for _ in range(4)]; lean = lambda x, y: 2.2 * math.sin(x / F * 6.283 + fx[0]) + 1.9 * math.sin(y / F * 6.283 * 2 + fy[1]) + math.sin((x + y) / F * 6.283 + fx[2])
    for i in range(n):
        t = i / n; x, y = r.random() * F, r.random() * F; a = lean(x, y) * .6 + r.gauss(0, 1.5); k = (.25 + .95 * t ** 1.3) * r.uniform(.82, 1.2); z = t; q = r.random(); L = r.uniform(*length) * mm
        if q < mix['clover'] and t > .4: cv.paste(r.choice(cl), x, y, r.uniform(0, 6.28), r.uniform(11, 19) * mm, k, r.uniform(.75, 1), (.5, .5), z); continue
        if q > 1 - mix['weed'] and t > .5: cv.paste(r.choice(wd), x, y, r.uniform(0, 6.28), r.uniform(50, 95) * mm, k, r.uniform(.7, 1), z=z); continue
        im = r.choice(dr) if r.random() < mix['dry'] * (1.5 - t) else r.choice(r.choice(tf if r.random() < mix['tuft'] else bl)); cv.paste(im, x, y, a, L * (.9 if im.shape[1] * 2 > im.shape[0] else 1), k, r.choice([-1, 1]) * r.uniform(1.0, 1.9) * (.6 if im.shape[1] * 2 > im.shape[0] else 1.0), z=z)
    dn = lambda q: cv2.resize(q, (S.N, S.N), interpolation=cv2.INTER_AREA); a = dn(cv.c[..., :3]); h = dn(cv.h); hb = S.blur(h, 1.0); s = S.N / tile * .009; gx = (np.roll(hb, -1, 1) - np.roll(hb, 1, 1)) * .5 * s; gy = (np.roll(hb, -1, 0) - np.roll(hb, 1, 0)) * .5 * s; nm = np.dstack([-gx, gy, np.ones_like(h)]); nm[..., :2] *= 1 / np.maximum(1, np.hypot(gx, gy) / 1.3)[..., None]
    o = np.clip(1 - 1.5 * np.clip(S.blur(h, 7) - h, 0, None) - .35 * (1 - h), .3, 1); a = S.tone(a, target, 1.0, .75, 1.15, 90); S.write(name, tile, 'grass_medium_02, grass_bermuda_01, shrub_sorrel_01, dandelion_01, weed_plant_02 (blades laid by script)', a, nm, np.dstack([o, np.clip(.78 + .14 * (1 - h), 0, 1), 0 * h]))
def cards():
    """1024 px: 4 x 4 cells of 256 px, base of the plant at the bottom centre of its cell."""
    M = 256 * 2; A = np.zeros((1024, 1024, 4), 'f4'); info = {}; r = random.Random(3)
    gm = [cut('grass_medium_01', b, clean=-1) for b in ((.205, .75, .47, .895), (.59, .745, .80, .845), (.035, .87, .18, .995), (.255, .885, .49, .97), (.605, .865, .785, .975))]; be = [cut('grass_bermuda_01', b) for b in ((.53, .35, .73, .55), (.70, .66, .87, .995), (.43, .68, .62, .995), (.77, .31, .94, .55))]; fe = [cut('fern_02', b) for b in ((.09, .10, .24, .96), (.315, .02, .46, .77), (.72, .10, .84, .90))]
    dn = [cut('dandelion_01', (.02, .21, .175, .945)), cut('dandelion_01', (.19, .19, .40, .80))]; fl = cut('dandelion_01', (.575, .015, .785, .255)); dk = [cut('weed_plant_02', (.25, .29, .74, .47), 90), cut('weed_plant_02', (.25, .0, .87, .29), 90, 9), cut('weed_plant_02', (.34, .77, .995, .995), 90, 6)]; cl = [cut('shrub_sorrel_01', b) for b in ((.0, .02, .405, .37), (.45, .02, .87, .40), (.01, .42, .43, .81))]; ne = leaves()['maple']; U = -math.pi / 2
    g1, g2, g3, dry = (.085, .140, .030), (.105, .150, .038), (.060, .105, .026), (.26, .20, .10)
    def tuft(cv, P, n, L, sp, cols):
        for i in range(n): cv.paste(recol(r.choice(P), r.choice(cols), .3), M * (.5 + r.uniform(-.2, .2)), M * 1.0, U + r.uniform(-sp, sp), M * L * r.uniform(.7, 1.05), .6 + .5 * i / n, r.choice([-1, 1]))
    def rosette(cv, P, n, L, col, sp=1.25):
        for i in range(n): f = (i % 2 * 2 - 1) * (1 - i / n) * sp; cv.paste(recol(r.choice(P), col, .4), M * .5, M * .97, U + f + r.uniform(-.1, .1), M * L * r.uniform(.8, 1.05), .6 + .5 * i / n, r.choice([-1, 1]))
    def stalks(cv, im, n, lo, hi, size, col=(.10, .15, .04)):
        for i in range(n): x0, x = M * (.5 + r.uniform(-.12, .12)), M * (.5 + r.uniform(-.34, .34)); y = M * (1 - r.uniform(lo, hi)); cv2.polylines(cv.c, [np.array([[x0, M * .98], [(x0 * .4 + x * .6), (M * .98 + y) / 2], [x, y]]).astype('i4')], False, (*col, 1), 4, cv2.LINE_AA); cv.paste(im, x, y, r.uniform(-1.9, -1.2), M * size, 1, .8, (.5, .5))
    def clover(cv, n):
        for i in range(n): x0, x, y = M * (.5 + r.uniform(-.1, .1)), M * (.5 + r.uniform(-.38, .38)), M * (1 - r.uniform(.12, .62)); cv2.line(cv.c, (int(x0), int(M * .98)), (int(x), int(y)), (.07, .11, .03, 1), 3, cv2.LINE_AA); cv.paste(recol(r.choice(cl), (.060, .110, .028), .3), x, y, r.uniform(0, 6.28), M * .20, .65 + .45 * i / n, .75, (.5, .5))
    def daisy():
        d = np.zeros((96, 96, 4), 'f4')
        for i in range(21): t = i / 21 * 2 * math.pi; cv2.ellipse(d, (int(48 + 30 * math.cos(t)), int(48 + 30 * math.sin(t))), (15, 4), math.degrees(t), 0, 360, (.78, .78, .76, 1), -1, cv2.LINE_AA)
        cv2.circle(d, (48, 48), 15, (.72, .46, .03, 1), -1, cv2.LINE_AA); return d
    def nettle(cv):
        for j in range(4):
            x0 = M * (.5 + (j - 1.5) * .17); cv2.line(cv.c, (int(x0), int(M * .98)), (int(x0 + M * .05 * (j - 1.5)), int(M * (.12 + .09 * (j % 2)))), (.06, .09, .03, 1), 4, cv2.LINE_AA)
            for i in range(8): y = M * (.90 - i * .09 * (1 - .1 * (j % 2)) + r.uniform(-.02, .02)); [cv.paste(recol(r.choice(ne), (.040, .080, .022), .3), x0 + M * .006 * (j - 1.5) * i, y, U + sg * r.uniform(.8, 1.9), M * .18 * (1 - i * .08) * r.uniform(.7, 1.1), .6 + .06 * i, .8) for sg in (-1, 1)]
    J = [('lawn_tuft_a', .07, lambda c: tuft(c, gm, 7, .42, .3, [g1, g2])), ('lawn_tuft_b', .07, lambda c: tuft(c, be, 14, .75, .55, [g1, g3])), ('grass_mid', .22, lambda c: tuft(c, gm, 9, .55, .25, [g1, g2, g3])), ('grass_dry', .30, lambda c: tuft(c, gm, 9, .58, .25, [dry, g2, dry])),
         ('meadow_tall', .45, lambda c: (tuft(c, gm, 7, .4, .3, [g1]), tuft(c, [cut('grass_medium_02', (.14, .15, .29, .97)), cut('grass_medium_02', (.355, .225, .42, .735)), cut('grass_medium_02', (.02, .02, .13, .97))], 26, .9, .28, [g1, g2, g3]))), ('dandelion', .16, lambda c: (rosette(c, dn, 11, .5, g3), stalks(c, fl, 3, .55, .85, .24))), ('clover', .12, lambda c: clover(c, 26)), ('dock', .35, lambda c: rosette(c, dk, 9, .66, (.055, .095, .024), .75)),
         ('fern', .55, lambda c: rosette(c, fe, 11, .84, (.050, .100, .022), .95)), ('nettle', .60, nettle), ('daisy', .08, lambda c: (tuft(c, be, 6, .5, .6, [g1]), stalks(c, daisy(), 5, .5, .85, .19))), ('grass_bent', .20, lambda c: tuft(c, be, 10, .8, .5, [g1, g2]))]
    for i, (n, h, f) in enumerate(J):
        cv = Canvas(M); f(cv); im = cv2.resize(cv.c, (256, 256), interpolation=cv2.INTER_AREA); e = np.clip(np.minimum(np.arange(256), np.arange(256)[::-1]) / 7., 0, 1).astype('f4'); im = im * (e[None] * np.clip(np.arange(256) / 7., 0, 1).astype('f4')[:, None])[..., None]; rgb, al = im[..., :3], im[..., 3]; acc, w = rgb.copy(), al.copy()
        for s in (2, 6, 20, 80): k = np.clip(1 - w, 0, 1); acc += cv2.GaussianBlur(rgb, (0, 0), s) * k[..., None]; w += cv2.GaussianBlur(al, (0, 0), s) * k
        y, x = i // 4 * 256, i % 4 * 256; A[y:y + 256, x:x + 256] = np.dstack([S.srgb(acc / np.maximum(w, 1e-4)[..., None]), al]); info[n] = dict(cell=i, uv=[x / 1024, 1 - (y + 256) / 1024, .25, .25], height=h)
    from PIL import Image; Image.fromarray((np.clip(A[:768], 0, 1) * 255 + .5).astype('u1')).save(OUT + 'plants.webp', quality=86, exact=True, method=5)
    for v in info.values(): v['uv'] = [v['uv'][0], round(1 - (v['cell'] // 4 + 1) / 3, 5), .25, round(1 / 3, 5)]
    json.dump(dict(note='uv = u, v from below, width, height; height = real height in metres of a cell (assumed typical size)', cells=info), open(OUT + 'plants.json', 'w'), indent=1); print('plants.webp', os.path.getsize(OUT + 'plants.webp') // 1024, 'KB')
if __name__ == '__main__':
    w = sys.argv[1:]; os.makedirs(OUT, exist_ok=True)
    if not w or 'atlas' in w: atlas()
    if not w or 'turf' in w:
        turf('grass', 1.6, 5, 84000, (28, 62), dict(clover=.012, weed=.0004, dry=.06, tuft=0), (.0858, .1110, .0330)); turf('meadow', 2.0, 8, 62000, (50, 130), dict(clover=.010, weed=.0025, dry=.15, tuft=.05), (.1000, .1180, .0430))
    if not w or 'cards' in w: cards()
