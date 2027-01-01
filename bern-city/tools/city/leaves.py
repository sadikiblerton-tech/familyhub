"""Leaf atlas public/textures/leaves.webp: 4 x 4 cells of 512 px, twigs of several species drawn leaf by leaf."""
import math, random, os, numpy as np, cv2
from PIL import Image, ImageDraw
ROOT = os.path.abspath(os.path.dirname(__file__) + '/../..'); C = 512; Q = 2; N = C * Q
SHAPE = {  # half outline (t along the leaf 0..1, half width)
    'linden': [(0, .02), (.04, .26), (.14, .40), (.32, .46), (.52, .40), (.72, .25), (.88, .09), (1, 0)], 'birch': [(0, .01), (.1, .16), (.3, .30), (.45, .30), (.7, .16), (.9, .04), (1, 0)], 'poplar': [(0, .02), (.08, .25), (.2, .36), (.4, .30), (.7, .14), (1, 0)], 'beech': [(0, .01), (.15, .2), (.4, .31), (.65, .26), (.85, .12), (1, 0)],
    'maple': [(0, .03), (.06, .2), (.10, .42), (.2, .36), (.24, .33), (.34, .60), (.44, .46), (.46, .24), (.62, .30), (.72, .16), (.84, .12), (1, 0)]}
def leaf(d, x, y, a, s, col, sh, r):
    o = SHAPE[sh]; c, n = math.cos(a), math.sin(a); wob = r.uniform(.62, 1.05); pt = lambda t, w: (x + (c * t - n * w * wob) * s, y + (n * t + c * w * wob) * s); cup = r.uniform(.80, 1.0)
    L = [pt(t, w) for t, w in o]; R_ = [pt(t, -w) for t, w in o]; f = lambda k: tuple(int(max(0, min(255, v * k))) for v in col) + (255,)
    d.polygon(L + R_[::-1], fill=f(1)); d.polygon(R_ + [pt(1, 0), pt(0, 0)], fill=f(cup)); vein = f(1.28)
    d.line([pt(0, 0), pt(.95, 0)], fill=vein, width=max(1, int(s * .022)))
    for t in (.2, .36, .52, .68): w = np.interp(t + .12, [q[0] for q in o], [q[1] for q in o]) * .82; [d.line([pt(t, 0), pt(t + .14, sg * w)], fill=f(1.12 if sg > 0 else cup * 1.12), width=max(1, int(s * .012))) for sg in (1, -1)]
def col(base, r, v=.2): k = r.uniform(1 - v, 1 + v); y = r.uniform(-.1, .14); return (base[0] * k * (1 + y * 1.4), base[1] * k * (1 + y * .5), base[2] * k * (1 - y))
def twig(sh, base, size, n, seed, wide=.95, fill=1.0):
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(im); r = random.Random(seed); st = []
    def stem(x, y, a, L_, w, dep):
        k = 9; p = [(x, y)]
        for i in range(k): a += r.uniform(-.13, .13); x += math.cos(a) * L_ / k; y += math.sin(a) * L_ / k; p.append((x, y)); st.append((x, y, a, dep, i / k))
        d.line(p, fill=(74, 62, 44, 255), width=max(2, int(w)), joint='curve')
        if dep < 2:
            for i in range(2, k): r.random() < .92 and stem(*p[i], a + (1 if i % 2 else -1) * r.uniform(.55, 1.05), L_ * r.uniform(.40, .60) * (1 - .35 * i / k), w * .55, dep + 1)
    stem(N * .5, N * .985, -math.pi / 2, N * .80 * fill, N * .012, 0); P = []
    for (x, y, a, dep, t) in st:
        if r.random() < n * (.4 if dep == 0 else 1): P.append((x, y, a + r.choice([-1, 1]) * r.uniform(.3, 1.3)))
    r.shuffle(P)
    for i, (x, y, a) in enumerate(P):
        s = N * size * r.uniform(.7, 1.15)
        if not (s * .6 < x + math.cos(a) * s * .6 < N - s * .5 and s * .5 < y + math.sin(a) * s * .5 < N - s * .3): continue
        k = .62 + .5 * i / len(P); leaf(d, x, y, a, s, [v * k for v in col(base, r)], sh, r)
    return im
def spruce(seed, pine=False):
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(im); r = random.Random(seed)
    def br(x, y, a, L_, w, dep):
        k = int(L_ / (N * .011)); p = [(x, y)]
        for i in range(k): a += r.uniform(-.03, .03); x += math.cos(a) * L_ / k; y += math.sin(a) * L_ / k; p.append((x, y))
        if dep < (1 if pine else 2):
            for i in range(3, k - 2, 3 if not pine else 5):
                for s in (-1, 1): r.random() < .9 and br(*p[i], a + s * r.uniform(.7, 1.0), L_ * (.55 if dep == 0 else .42) * (1 - .72 * i / k), w * .5, dep + 1)
        d.line(p, fill=(84, 66, 44, 255), width=max(2, int(w)))
        nl = N * (.034 if not pine else .085)
        for i in range(0, len(p) - 1):
            if pine and i < len(p) * .35: continue
            for s in (-1, 1):
                for j in range(2 if not pine else 4): b = a + s * r.uniform(.35, 1.15) if not pine else a + s * r.uniform(0, 1.2); c = col((36, 62, 34) if not pine else (58, 84, 52), r, .32); ln = nl * r.uniform(.75, 1.1); x0, y0 = p[i]; d.line([x0, y0, x0 + math.cos(b) * ln, y0 + math.sin(b) * ln], fill=tuple(int(v) for v in c) + (255,), width=max(3, int(N * (.0042 if not pine else .0034))))
    br(N * .5, N * .985, -math.pi / 2, N * .90, N * .012, 0); return im
def clump(sh, base, size, n, seed, rad=.47):
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(im); r = random.Random(seed)
    for i in range(n):
        t = r.uniform(0, 2 * math.pi); q = math.sqrt(r.random()) * (rad - size * .7) * (1 + .18 * math.sin(t * 3 + seed) + .1 * math.sin(t * 7)); x, y = N * (.5 + q * math.cos(t)), N * (.5 + q * math.sin(t)); k = .45 + .65 * i / n; leaf(d, x, y, r.uniform(0, 2 * math.pi), N * size * r.uniform(.7, 1.15), [v * k for v in col(base, r)], sh, r)
    return im
cells = [twig('linden', (88, 118, 44), .105, .95, 1), twig('maple', (78, 108, 40), .125, .85, 2), twig('birch', (104, 128, 52), .062, 1.0, 3), twig('poplar', (84, 112, 46), .075, 1.0, 4),
         spruce(5), spruce(6, True), clump('beech', (82, 108, 38), .085, 620, 7, .50), clump('linden', (84, 114, 42), .055, 1100, 8),
         clump('birch', (102, 128, 52), .042, 1300, 9), clump('beech', (66, 92, 40), .06, 900, 10), twig('linden', (92, 120, 46), .10, .95, 11), twig('beech', (86, 112, 40), .085, 1.0, 12), clump('poplar', (80, 110, 46), .05, 1100, 13), twig('birch', (110, 120, 60), .075, 1.0, 14), twig('maple', (110, 46, 40), .11, .85, 15), clump('maple', (80, 110, 42), .07, 800, 16)]
A = np.zeros((C * 4, C * 4, 4), 'u1')
for i, im in enumerate(cells):
    a = np.asarray(im).astype('f4'); al = a[..., 3:] / 255; rgb = cv2.resize(a[..., :3] * al, (C, C), interpolation=cv2.INTER_AREA); al = cv2.resize(al, (C, C), interpolation=cv2.INTER_AREA); al = al[..., None] if al.ndim == 2 else al
    big, bw = rgb.copy(), al.copy(); acc, w = rgb.copy(), al.copy()
    for s in (2, 6, 20, 80): b = cv2.GaussianBlur(rgb, (0, 0), s); c = cv2.GaussianBlur(al, (0, 0), s)[..., None]; k = np.clip(1 - w, 0, 1); acc += b * k; w += c * k
    out = acc / np.maximum(w, 1e-4); y, x = i // 4 * C, i % 4 * C; A[y:y + C, x:x + C, :3] = np.clip(out, 0, 255); A[y:y + C, x:x + C, 3] = al[..., 0] * 255; print(i, 'coverage', round(float(al.mean()), 2))
Image.fromarray(A).save(ROOT + '/public/textures/leaves.webp', quality=86, exact=True, method=5); print(os.path.getsize(ROOT + '/public/textures/leaves.webp') // 1024, 'KB')
b = A[..., :3] * (A[..., 3:] / 255.) + 235 * (1 - A[..., 3:] / 255.); Image.fromarray(b.astype('u1')).resize((1200, 1200)).save(ROOT + '/test-out/city/leaves.jpg')
