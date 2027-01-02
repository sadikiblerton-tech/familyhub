"""Leaf atlas public/textures/leaves.webp: 4 x 4 cells of 512 px. Twigs grown in space and drawn leaf by leaf from back to front:
every leaf has its own tilt, fold and shade, upper leaves throw a soft shadow on lower ones. One cell covers about 1.1 m (twigs) or 1.9 m (masses)."""
import math, random, os, numpy as np, cv2
from PIL import Image
ROOT = os.path.abspath(os.path.dirname(__file__) + '/../..'); C = 512; Q = 2; N = C * Q; LAY = 7
SHAPE = {  # half outline (t along the leaf 0..1, half width)
    'linden': [(0, .02), (.04, .26), (.14, .40), (.32, .46), (.52, .40), (.72, .25), (.88, .09), (1, 0)], 'birch': [(0, .01), (.1, .16), (.3, .30), (.45, .30), (.7, .16), (.9, .04), (1, 0)], 'poplar': [(0, .02), (.08, .25), (.2, .36), (.4, .30), (.7, .14), (1, 0)], 'beech': [(0, .01), (.15, .2), (.4, .31), (.65, .26), (.85, .12), (1, 0)],
    'maple': [(0, .03), (.06, .2), (.10, .42), (.2, .36), (.24, .33), (.34, .60), (.44, .46), (.46, .24), (.62, .30), (.72, .16), (.84, .12), (1, 0)]}
SUN = np.array([-.35, -.62, .70]); SUN /= np.linalg.norm(SUN)  # image axes: x right, y down, z to the viewer
def rot(a, b, c):
    """In-plane angle, pitch of the blade, roll about the midrib."""
    ca, sa, cb, sb, cc, sc = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(c), math.sin(c)
    return np.array([[ca, -sa, 0], [sa, ca, 0], [0, 0, 1]]) @ np.array([[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]]) @ np.array([[1, 0, 0], [0, cc, -sc], [0, sc, cc]])
class Canvas:
    def __init__(s): s.q = []
    def poly(s, z, P, col): s.q.append((z, 0, P, col, 0))
    def line(s, z, P, col, w): s.q.append((z, 1, P, col, w))
    def done(s):
        """Composites depth layers; the blurred cover of a nearer layer darkens what lies behind it."""
        s.q.sort(key=lambda e: e[0]); k = max(1, math.ceil(len(s.q) / LAY)); rgb, al = np.zeros((N, N, 3), 'f4'), np.zeros((N, N, 1), 'f4')
        for i in range(0, len(s.q), k):
            im, m = np.zeros((N, N, 3), 'u1'), np.zeros((N, N), 'u1')
            for z, t, P, c, w in s.q[i:i + k]:
                p = np.round(np.asarray(P) * 16).astype('i4'); c = tuple(float(np.clip(v, 0, 255)) for v in c)
                if t == 0: cv2.fillPoly(im, [p], c, cv2.LINE_AA, 4); cv2.fillPoly(m, [p], 255, cv2.LINE_AA, 4)
                else: cv2.polylines(im, [p], False, c, w, cv2.LINE_AA, 4); cv2.polylines(m, [p], False, 255, w, cv2.LINE_AA, 4)
            a = m[..., None].astype('f4') / 255; sh = np.roll(cv2.GaussianBlur(m.astype('f4') / 255, (0, 0), N * .011), (int(N * .010), int(N * .005)), (0, 1))[..., None]
            rgb *= 1 - .50 * sh; rgb = rgb * (1 - a) + im.astype('f4') * a; al = al + a * (1 - al)
        return rgb, al
def leaf(cv, x, y, z, a, s, base, sh, r, tilt=.55):
    """x, y, z: stalk end; a: direction in the picture; s: length in pixels."""
    o = SHAPE[sh]; M = rot(a, r.gauss(0, tilt), r.gauss(0, tilt)); fold = r.uniform(.12, .5); curl = r.uniform(-.1, .35); wob = r.uniform(.82, 1.08)
    at = lambda t, w: np.array([x, y, z]) + M @ np.array([t, w * wob, abs(w) * fold - curl * t * t]) * s
    k = r.uniform(.80, 1.18); hue = r.uniform(-.10, .13); old = max(0, r.gauss(-.8, .6))
    col = np.array([base[0] * k * (1 + hue * 1.2 + old * .5), base[1] * k * (1 + hue * .4 + old * .1), base[2] * k * (1 - hue * .8)])
    for sg in (1, -1):
        n = M @ np.array([curl * .8, -sg * fold, 1.]); n /= np.linalg.norm(n); f = n @ SUN; back = n[2] < 0
        # the underside is paler and matt, light from behind turns it yellow
        lum = .50 + .62 * max(0, abs(f)) if not back else .66 + .30 * abs(f); c = col * lum * (np.array([1.10, 1.06, 1.05]) if back else 1); P = [at(t, sg * w)[:2] for t, w in o] + [at(t, 0)[:2] for t in (1, .5, 0)]
        cv.poly(z + .01 * s, P, c)
        if s > N * .045:
            for t in (.18, .34, .5, .66): w = np.interp(t + .14, [q[0] for q in o], [q[1] for q in o]) * .84; cv.line(z + .012 * s, [at(t, 0)[:2], at(t + .15, sg * w)[:2]], c * 1.07, max(1, int(s * .010)))
    cv.line(z + .013 * s, [at(0, 0)[:2], at(.5, 0)[:2], at(.94, 0)[:2]], col * 1.18, max(1, int(s * .018)))
BARK = (70, 60, 46)
def twig(cv, sh, base, size, seed, x=.5, y=.985, a=-math.pi / 2, L_=.80, dens=1.0, droop=0., spread=.13, dep0=0, tilt=.55, z0=0.):
    """A branch tip with side twigs; leaves stand alternately on stalks along the young wood."""
    r = random.Random(seed)
    def stem(x, y, z, a, L, w, dep):
        k = max(4, int(L / (N * size * .60))); p = [(x, y)]; n = []
        for i in range(k): a += r.uniform(-spread, spread) + droop * math.cos(a) * .10; x += math.cos(a) * L / k; y += math.sin(a) * L / k; z += r.uniform(-.25, .25) * L / k; p.append((x, y)); n.append((x, y, z, a))
        cv.line(z - 4, p, np.array(BARK) * r.uniform(.8, 1.15), max(2, int(w)))
        for i, (qx, qy, qz, qa) in enumerate(n):
            t = (i + 1) / k; sg = 1 if i % 2 else -1
            if dep < 2 and .16 < t < .93 and r.random() < (.95 if dep == 0 else .75): stem(qx, qy, qz + r.uniform(-.1, .1) * L, qa + sg * r.uniform(.45, 1.05), L * r.uniform(.30, .62) * (1.12 - .62 * t), w * .55, dep + 1)
            if r.random() > dens * (.35 if dep == 0 else .96): continue
            for q in range(1 if dep == 0 else r.choice((1, 1, 2))):
                s = N * size * r.uniform(.62, 1.14); b = qa + sg * (1 if q == 0 else -1) * r.uniform(.35, 1.25) + droop * .5 * math.cos(qa); st = s * r.uniform(.25, .5); lx, ly = qx + math.cos(b) * st, qy + math.sin(b) * st; ex, ey = lx + math.cos(b) * s, ly + math.sin(b) * s
                if not (N * .02 < ex < N * .98 and N * .02 < ey < N * .98 and s * .5 < lx < N - s * .5 and s * .5 < ly < N - s * .4): continue
                lz = qz + r.uniform(-.4, .7) * s; cv.line(lz - 1, [(qx, qy), (lx, ly)], np.array(base) * .9, max(1, int(N * .0018))); leaf(cv, lx, ly, lz, b, s, base, sh, r, tilt)
    stem(N * x, N * y, z0, a, N * L_, N * .011 * (L_ / .8) ** .5, dep0)
def sprig(sh, base, size, seed, **k): cv = Canvas(); twig(cv, sh, base, size, seed, **k); return cv.done()
def mass(sh, base, size, seed, n=7, **k):
    """Several tips seen from outside: the far level of a crown. Loose rim, darker gaps."""
    cv = Canvas(); r = random.Random(seed)
    for i in range(n): t = i * 2.4 + r.uniform(-.3, .3); q = r.uniform(-.20, -.06) if i % 2 else r.uniform(-.02, .12); twig(cv, sh, base, size, seed * 31 + i, x=.5 + q * math.cos(t), y=.5 + q * math.sin(t), a=t + r.uniform(-.3, .3), L_=r.uniform(.28, .40), dep0=0, z0=r.uniform(-60, 0) + (60 if i % 2 else 0), **k)
    return cv.done()
def needles(seed, pine=False):
    """Conifer spray: flat branch with side twigs, short needles (spruce) or tufts of long ones (pine)."""
    cv = Canvas(); r = random.Random(seed); base = np.array((40, 62, 38) if not pine else (60, 84, 54)); nl = N * (.030 if not pine else .080)
    def br(x, y, z, a, L, w, dep):
        step = N * (.0085 if not pine else .012); k = max(4, int(L / step)); p = [(x, y)]; nd = []
        for i in range(k): a += r.uniform(-.035, .035) + (.012 * math.cos(a) if not pine else 0); x += math.cos(a) * step; y += math.sin(a) * step; p.append((x, y)); nd.append((x, y, a))
        if dep < (1 if pine else 2):
            gap = (7 if dep == 0 else 6) if not pine else 9; sg = 1
            for i in range(2, k - 2, gap):
                for sg in (1, -1):
                    if r.random() < .88: j = min(k - 1, i + r.randrange(0, 4)); q = nd[j]; br(q[0], q[1], z + r.uniform(-26, 18), q[2] + sg * r.uniform(.62, 1.02), L * (.56 if dep == 0 else .36) * (1 - .70 * j / k) * r.uniform(.75, 1.15), w * .5, dep + 1)
        cv.line(z - 2, p, np.array((78, 62, 44)) * r.uniform(.8, 1.1), max(2, int(w)))
        for i, (qx, qy, qa) in enumerate(nd):
            if pine and i < k * .45: continue
            young = .8 + .45 * (i / k) * (dep > 0)
            for q in range(5 if not pine else 7):
                b = qa + r.choice((-1, 1)) * (r.uniform(.25, 1.2) if not pine else r.uniform(0, 1.15)); ln = nl * r.uniform(.7, 1.1) * r.uniform(.55, 1); c = base * r.uniform(.62, 1.30) * young * np.array([r.uniform(.9, 1.15), 1, r.uniform(.85, 1.1)]); cv.line(z + r.uniform(-3, 9), [(qx, qy), (qx + math.cos(b) * ln, qy + math.sin(b) * ln)], c, max(2, int(N * (.0030 if not pine else .0026))))
    br(N * .5, N * .985, 0, -math.pi / 2, N * (.88 if not pine else .80), N * .011, 0); return cv.done()
# sRGB base colours after measured reflectance of summer leaves (red about 5, green 10, blue 3 per cent)
G = dict(linden=(74, 97, 44), maple=(66, 90, 40), birch=(88, 107, 50), beech=(66, 89, 38), poplar=(74, 97, 48), dark=(54, 76, 36))
def cells():
    yield sprig('linden', G['linden'], .078, 1, droop=.5); yield sprig('maple', G['maple'], .098, 2); yield sprig('birch', G['birch'], .045, 3, droop=.9, spread=.10); yield sprig('poplar', G['poplar'], .058, 4)
    yield needles(5); yield needles(6, True); yield mass('beech', G['beech'], .050, 7, 11); yield mass('linden', G['linden'], .046, 8, 11)
    yield mass('birch', G['birch'], .030, 9, 11, droop=.6); yield mass('beech', G['dark'], .052, 10, 12); yield sprig('linden', G['linden'], .074, 21, droop=.5); yield sprig('beech', G['beech'], .066, 12)
    yield mass('poplar', G['poplar'], .038, 13, 11); yield needles(25); yield sprig('maple', (92, 42, 36), .095, 15); yield mass('maple', G['maple'], .058, 16, 11)
if __name__ == '__main__':
    A = np.zeros((C * 4, C * 4, 4), 'u1')
    for i, (rgb, al) in enumerate(cells()):
        rgb = cv2.resize(rgb * 1.0, (C, C), interpolation=cv2.INTER_AREA); al = cv2.resize(al, (C, C), interpolation=cv2.INTER_AREA)[..., None]; rgb = np.clip(rgb, 0, 255)
        acc, w = rgb.copy(), al.copy()
        for s in (2, 6, 20, 80): b = cv2.GaussianBlur(rgb, (0, 0), s); c = cv2.GaussianBlur(al, (0, 0), s)[..., None]; k = np.clip(1 - w, 0, 1); acc += b * k; w += c * k
        out = acc / np.maximum(w, 1e-4); y, x = i // 4 * C, i % 4 * C; A[y:y + C, x:x + C, :3] = np.clip(out, 0, 255); A[y:y + C, x:x + C, 3] = al[..., 0] * 255; print(i, 'coverage', round(float(al.mean()), 2), 'mean', (rgb.sum((0, 1)) / al.sum()).round(), flush=True)
    Image.fromarray(A).save(ROOT + '/public/textures/leaves.webp', quality=84, exact=True, method=5); print(os.path.getsize(ROOT + '/public/textures/leaves.webp') // 1024, 'KB')
    b = A[..., :3] * (A[..., 3:] / 255.) + 235 * (1 - A[..., 3:] / 255.); Image.fromarray(b.astype('u1')).save(ROOT + '/test-out/city/leaves.jpg')
