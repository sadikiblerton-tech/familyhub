"""Foliage atlas of the game: leaf masses ("puffs") built in depth from photographed leaves (CC0, see scan_plants.py), plus the dense leaf tile for hedges and crown interiors.
  ref/ready/textures/foliage.png      2048 px, 4 x 4 cells of 512 px; cells 10, 11, 14, 15 hold the ground plants (4 x 4 cells of 256 px)
  ref/ready/textures/foliage_{albedo,normal,orm}.jpg   tileable leaf wall, 1.0 m
Maple and plane leaves are cut with a drawn five-lobed outline from a photographed leaf surface, because no photographed maple leaf was available.
Usage: python tools/city/foliage.py [atlas] [tile]"""
import math, random, sys, numpy as np, cv2
import scans as S, scan_plants as Q
from PIL import Image
C, NN = 512, 1024
GREEN = dict(linden=(.088, .130, .036), maple=(.072, .110, .032), plane=(.100, .134, .044), birch=(.108, .145, .046), poplar=(.080, .118, .038), spruce=(.040, .062, .027), pine=(.052, .078, .038), privet=(.056, .096, .028), olive=(.120, .145, .050), red=(.090, .026, .024), beech=(.074, .120, .028)); Q.GREEN.update(GREEN)
def palmate(src, lobes=5, seed=0, depth=.42, teeth=1.0):
    """Lobed leaf, tip up, stem at the bottom centre: photographed blade inside a drawn outline, drawn main veins."""
    r = np.random.default_rng(seed); n = 192; t = cv2.resize(src[int(src.shape[0] * .2):int(src.shape[0] * .8), int(src.shape[1] * .25):int(src.shape[1] * .75)], (n, n), interpolation=cv2.INTER_LINEAR); rgb = t[..., :3] / np.maximum(t[..., 3:], .2); c = np.array([n / 2, n * .70]); ang = np.radians([-128, -62, 0, 62, 128][:lobes]); ln = np.array([.40, .58, .68, .58, .40]) * n * r.uniform(.94, 1.06, 5); P = []
    for i, (a, l) in enumerate(zip(ang, ln)):
        u = np.array([math.sin(a), -math.cos(a)]); v = np.array([-u[1], u[0]]); w = l * .30
        for f, g in ((.45, -.62), (.60, -1.0), (.66, -.60), (.80, -.62), (.84, -.30), (1.0, 0), (.84, .30), (.80, .62), (.66, .60), (.60, 1.0), (.45, .62)): P.append(c + u * l * f + v * w * g * teeth)
        if i < 4: m = (a + ang[i + 1]) / 2; P.append(c + np.array([math.sin(m), -math.cos(m)]) * l * depth)
    P.append(c + (n * .03, n * .10)); P.append(c + (-n * .03, n * .10)); a = np.zeros((n, n), 'f4'); cv2.fillPoly(a, [np.round(np.array(P) * 16).astype('i4')], 1.0, cv2.LINE_AA, 4)
    k = np.zeros((n, n), 'f4')
    for g, l in zip(ang, ln): cv2.line(k, tuple(int(q) for q in c), tuple(int(q) for q in c + np.array([math.sin(g), -math.cos(g)]) * l * .92), 1.0, 3, cv2.LINE_AA)
    st = np.zeros((n, n), 'f4'); cv2.line(st, tuple(int(q) for q in c), (n // 2, n - 2), 1.0, 3, cv2.LINE_AA); rgb = rgb * (1 + .55 * k[..., None]); al = np.maximum(a, st); rgb = np.where(st[..., None] > a[..., None], np.array([.16, .13, .05], 'f4'), rgb); return np.dstack([rgb * al[..., None], al]).astype('f4')
def sprigs(r, n, R, flat=.55, droop=0.0, lift=0.0):
    """Short shoots that leave a common centre towards the viewer and sideways: list of (x, y, z, angle, reach)."""
    out = []
    for i in range(n):
        a = i * 2.39996 + r.uniform(-.3, .3); q = math.sqrt((i + .5) / n); lob = 1 + .13 * math.sin(3 * a + n) + .08 * math.sin(5 * a); x, y = math.cos(a) * q * R * lob, math.sin(a) * q * R * lob; z = math.sqrt(max(0, 1 - q * q)) * flat; out.append((x, y + droop * q * R * .25 - lift, z, a))
    return out
def puff(L, col, size, seed, n=40, per=15, R=.34, droop=0., twig=(.060, .045, .028), keep=.3, dark=.20):
    """Ends of a few boughs seen from outside. Every leaf has its own tilt, so that it catches more or less light; deep ones are darker, and the sky shows between the shoots. """
    cv = Q.Canvas(NN); r = random.Random(seed); J = []
    for (x, y, z, a) in sprigs(r, n, R, droop=droop):
        x, y = x + .5, y + .5; rim = math.hypot(x - .5, y - .5) / R; ln = R * r.uniform(.40, .68) * (1.0 if rim > .6 else .85); a2 = a + r.uniform(-.7, .7); a2 = a2 * (1 - droop * .5) + droop * .5 * math.pi / 2; px, py = x - math.cos(a2) * ln * .45, y - math.sin(a2) * ln * .45; z0 = z + r.uniform(-.20, .12); bend = r.uniform(-.06, .06)
        for j in range(per):
            t = (j + .5) / per; a2 += bend + r.uniform(-.06, .06); qx, qy = px + math.cos(a2) * ln / per, py + math.sin(a2) * ln / per; J.append((z0 - .02 + .06 * t, 'w', px, py, qx, qy, 0))
            px, py = qx, qy; side = 1 if j % 2 else -1; J.append((z0 + .10 * t + r.uniform(-.05, .05), 'l', qx, qy, a2 + side * r.uniform(.55, 1.25) * (1 - .6 * t), size * r.uniform(.70, 1.15) * (1 - .25 * t), 0))
    J.sort(key=lambda v: v[0]); z0, z1 = J[0][0], J[-1][0]
    for (z, t, a, b, c, d, _) in J:
        k = dark + (1.10 - dark) * ((z - z0) / (z1 - z0)) ** 1.2
        if t == 'w': cv2.line(cv.c, (int(a * NN), int(b * NN)), (int(c * NN), int(d * NN)), (*[float(v * k) for v in twig], 1), 3, cv2.LINE_AA); continue
        x, y, s = a * NN, b * NN, d * NN
        if min(x + math.cos(c) * s, x) < 5 or max(x + math.cos(c) * s, x) > NN - 5 or min(y + math.sin(c) * s, y) < 5 or max(y + math.sin(c) * s, y) > NN - 5: continue
        q = r.random(); k *= .58 + .72 * r.random() if q < .84 else 1.45; i = r.randrange(len(L)); im = Q.recolc(L, i, col, keep); tone = (1, 1, 1) if q < .84 else (1.05, 1.0, 1.7)  # one leaf in six turns its smooth side to the sky
        cv.paste(im * np.array([*(np.array(tone) * (r.uniform(.88, 1.18), 1, r.uniform(.85, 1.1))), 1], 'f4'), x, y, c, s, k, squash=r.choice([-1, 1]) * r.uniform(.42, 1.0), shear=r.uniform(-.2, .2))
    return cv.c
def conifer(P, col, seed, pine):
    """Spruce: flat bough seen from above, sprigs hanging to both sides, stem at the bottom. Pine: round needle brush."""
    cv = Q.Canvas(NN); r = random.Random(seed); Z = []
    if pine:
        for i in range(130): a = i * 2.39996; q = math.sqrt((i + .5) / 130); x, y = .5 + math.cos(a) * q * .27, .5 + math.sin(a) * q * .26; Z.append((1 - q + r.uniform(-.25, .25), x, y, a + r.uniform(-.6, .6) if q > .4 else r.uniform(0, 6.28), .19 * r.uniform(.8, 1.15)))
    else:
        for i in range(12):
            t = i / 11; y = .97 - .80 * t; l = .43 * (1 - t) ** .7 + .05
            for sg in (-1, 1):
                a = -math.pi / 2 + sg * (1.0 - .25 * t + r.uniform(-.1, .1)); m = max(2, int(l / .088))
                for j in range(m): f = (j + .2) / m; Z += [(t * .3 + f * .5 + r.uniform(0, .35), .5 + math.cos(a) * l * f, y + math.sin(a) * l * f, a + d + r.uniform(-.2, .2), .150 * r.uniform(.8, 1.1) * (1 if d == 0 else .8)) for d in (-.5, .5, 0)]
        Z += [(1, .5, .22, -math.pi / 2 + d, .19) for d in (-.4, .4, 0)]
    Z.sort()
    for i, (z, x, y, a, s) in enumerate(Z): cv.paste(Q.recolc(P, r.randrange(len(P)), col, .25), x * NN, y * NN, a, s * NN, .38 + .85 * i / len(Z) * r.uniform(.9, 1.1), squash=r.choice([-1, 1]) * r.uniform(.8, 1.05))
    return cv.c
def blossom(c, seed):
    """Small white umbels on a shrub (drawn)."""
    r = random.Random(seed)
    for _ in range(46):
        a, q = r.uniform(0, 6.28), math.sqrt(r.random()) * .31 * NN; x, y = NN / 2 + math.cos(a) * q, NN / 2 + math.sin(a) * q
        if c[int(y), int(x), 3] < .8: continue
        for _ in range(34): b, p = r.uniform(0, 6.28), math.sqrt(r.random()) * 20; k = r.uniform(.45, .78); cv2.circle(c, (int(x + math.cos(b) * p), int(y + math.sin(b) * p * .8)), 3, (k, k * .98, k * .88, 1), -1, cv2.LINE_AA)
    return c
def shade(im, lo=.62, hi=1.12):
    """Each leaf mass is a little lighter towards its upper left rim and darker below, as under open sky."""
    y = np.linspace(hi, lo, im.shape[0], dtype='f4')[:, None, None]; o = im.copy(); o[..., :3] *= y ** .5; return o
def atlas():
    L = {k: [cv2.resize(i, None, fx=q, fy=q, interpolation=cv2.INTER_AREA) if (q := 160 / max(i.shape)) < 1 else i for i in v] for k, v in Q.leaves().items()}; mp = [palmate(L['linden'][i % 6], seed=i) for i in range(6)]; pl = [palmate(L['linden'][i % 6], seed=9 + i, depth=.52, teeth=.85) for i in range(6)]; A = np.zeros((2048, 2048, 4), 'f4')
    J = {0: lambda: puff(L['linden'], 'linden', .060, 1, n=62, per=15), 1: lambda: puff(mp, 'maple', .084, 2, n=52, per=13), 2: lambda: puff(pl, 'plane', .092, 3, n=46, per=12), 3: lambda: puff(L['birch'], 'birch', .042, 4, n=74, per=20, droop=.9, dark=.36), 4: lambda: conifer(Q.spr(), 'spruce', 5, False), 5: lambda: conifer(Q.pin(), 'pine', 6, True), 6: lambda: puff(L['privet'], 'privet', .050, 7, n=86, per=18), 7: lambda: puff(L['birch'], 'olive', .046, 8, n=80, per=18),
         8: lambda: blossom(puff(L['beech'], 'beech', .054, 9, n=84, per=16), 3), 9: lambda: puff(L['birch'], 'poplar', .047, 10, n=74, per=18), 12: lambda: puff(L['birch'], 'red', .046, 11, n=80, per=18), 13: lambda: puff(L['beech'], 'beech', .062, 12, n=60, per=13, R=.36, dark=.4)}
    for i, f in J.items():
        im = Q.finish(shade(f()) if i not in (4, 13) else f()); y, x = i // 4 * C, i % 4 * C; A[y:y + C, x:x + C] = im; print(i, 'coverage', round(float((im[..., 3] > .5).mean()), 2), flush=True)
    A = (np.clip(A, 0, 1) * 255 + .5).astype('u1'); pg = np.asarray(Image.open(S.OUT + 'plants.webp').convert('RGBA')); A[1024:1024 + pg.shape[0], 1024:2048] = pg; Image.fromarray(A).save(S.OUT + 'foliage.png')
def tile():
    """Leaf wall without gaps, 1 m."""
    L = Q.leaves(); N = 2048; cv = Q.Canvas(N, True); r = random.Random(4); n = 9000; cv.c[:] = (.010, .014, .005, 1)
    for i in range(n): t = i / n; cv.paste(Q.recolc(L['privet'] if r.random() < .7 else L['beech'], r.randrange(6), 'privet', .3) * np.array([1, 1, 1, 1], 'f4'), r.random() * N, r.random() * N, math.pi / 2 * r.choice([1, -1]) * r.uniform(.2, 1.2) + r.choice([0, math.pi]), N * .052 * r.uniform(.7, 1.15), (.20 + .95 * t ** 1.3) * r.uniform(.8, 1.2), r.choice([-1, 1]) * r.uniform(.55, 1), z=t)
    dn = lambda q: cv2.resize(q, (S.N, S.N), interpolation=cv2.INTER_AREA); a, h = dn(cv.c[..., :3]), dn(cv.h); hb = S.blur(h, 1.5); gx = (np.roll(hb, -1, 1) - np.roll(hb, 1, 1)) * 3; gy = (np.roll(hb, -1, 0) - np.roll(hb, 1, 0)) * 3; nm = np.dstack([-gx, gy, np.ones_like(h)]); nm[..., :2] *= 1 / np.maximum(1, np.hypot(gx, gy) / 1.1)[..., None]; o = np.clip(1 - 1.3 * np.clip(S.blur(h, 9) - h, 0, None), .35, 1)
    S.write('foliage', 1.0, 'searsia_lucida, tree_small_02 (leaves laid by script)', S.tone(a, GREEN['privet'], 1.0, .7, 1.1, 80), nm, np.dstack([o, np.full_like(h, .72), 0 * h]))
if __name__ == '__main__':
    w = sys.argv[1:]
    if not w or 'atlas' in w: atlas()
    if not w or 'tile' in w: tile()
