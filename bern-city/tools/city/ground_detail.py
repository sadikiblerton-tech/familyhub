"""Wear of asphalt, tileable over 16 m (1024 px): r cracks and sealed seams, g tone of laid fields (0.5 = neutral), b stains. Drawn by script, self-made.
Writes ref/ready/textures/asphalt_wear.png; packed by pack_veg.mjs."""
import math, os, numpy as np, cv2
N, T = 1024, 16.; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../ref/ready/textures/asphalt_wear.png'); r = np.random.default_rng(11); Q = 2; M = N * Q
def wrapblur(a, s): p = int(3 * s) + 1; return cv2.GaussianBlur(np.pad(a, p, mode='wrap'), (0, 0), s)[p:-p, p:-p]
def noise(s): a = wrapblur(r.standard_normal((N, N)).astype('f4'), s); return (a - a.mean()) / a.std()
C = np.zeros((M, M), 'f4')
def line(p, w, v):
    for ox in (-M, 0, M):
        for oy in (-M, 0, M): cv2.polylines(C, [np.round((np.array(p) + (ox, oy)) * 8).astype('i4')], False, v, w, cv2.LINE_AA, 3)
def crack(x, y, a, L, v, dep=0):
    p = [(x, y)]; s = .07 * M / T
    for i in range(int(L * M / T / s)):
        a += r.normal(0, .30); a += (round(a / .785) * .785 - a) * .05; x += math.cos(a) * s * r.uniform(.5, 1.4); y += math.sin(a) * s * r.uniform(.5, 1.4); p.append((x, y))
        if dep < 2 and r.random() < .035: crack(x, y, a + r.choice([-1, 1]) * r.uniform(.6, 1.5), L * r.uniform(.2, .5), v * .8, dep + 1)
    for i in range(0, len(p) - 1): line(p[i:i + 2], 1 if r.random() < .6 else 2, float(v * r.uniform(.45, 1)))
for i in range(15): crack(r.uniform(0, M), r.uniform(0, M), r.uniform(0, 6.28), r.uniform(1.5, 6), r.uniform(.5, .95))
for cx, cy in r.uniform(0, M, (4, 2)):  # crazed areas
    for i in range(16): crack(cx + r.normal(0, .5) * M / T, cy + r.normal(0, .5) * M / T, r.uniform(0, 6.28), r.uniform(.3, .9), .55, 1)
seal = np.zeros((M, M), 'f4'); keep, C = C, seal
for i in range(3):  # cracks closed with bitumen: wide, soft edged bands
    x, y, a = r.uniform(0, M), r.uniform(0, M), r.uniform(0, 6.28); p = [(x, y)]
    for k in range(46): a += r.normal(0, .16); x += math.cos(a) * .13 * M / T; y += math.sin(a) * .13 * M / T; p.append((x, y))
    line(p, 6, .50)
seal = wrapblur(C, 1.2); C = np.maximum(keep, seal); G = np.full((M, M), .5, 'f4'); TH = .189922
for i in range(9):  # trenches and patches, parallel to the estate, with a cut edge
    w, h = (r.uniform(.6, 1.1), r.uniform(4, 9)) if i < 4 else (r.uniform(1, 2.6), r.uniform(.8, 2.2)); w, h = (h, w) if r.random() < .5 else (w, h); c = r.uniform(0, M, 2); R = np.array([[math.cos(TH), math.sin(TH)], [-math.sin(TH), math.cos(TH)]]); b = np.array([[-w, -h], [w, -h], [w, h], [-w, h]]) / 2 * M / T @ R; v = float(np.clip(r.choice([.34, .40, .60, .66]) + r.normal(0, .03), 0, 1))
    for ox in (-M, 0, M):
        for oy in (-M, 0, M): q = np.round((b + c + (ox, oy)) * 8).astype('i4'); cv2.fillPoly(G, [q], v, cv2.LINE_AA, 3); cv2.polylines(C, [q], True, .55, 2, cv2.LINE_AA, 3)
dn = lambda a: cv2.resize(a, (N, N), interpolation=cv2.INTER_AREA); C, G = dn(C), dn(G); G = G + .035 * noise(40) + .03 * noise(9); B = np.zeros((M, M), 'f4')
for i in range(300): c = r.uniform(0, M, 2); s = r.lognormal(-.2, .6) * .035 * M / T; cv2.ellipse(B, (int(c[0]), int(c[1])), (max(1, int(s * r.uniform(.6, 1.4))), max(1, int(s))), r.uniform(0, 180), 0, 360, float(r.uniform(.3, 1)), -1, cv2.LINE_AA)
for i in range(14): c = r.uniform(.1 * M, .9 * M, 2); s = r.uniform(.12, .35) * M / T; cv2.ellipse(B, (int(c[0]), int(c[1])), (int(s * r.uniform(.6, 1.6)), int(s)), r.uniform(0, 180), 0, 360, float(r.uniform(.4, .8)), -1, cv2.LINE_AA)
B = wrapblur(dn(B), 1.0); o = np.dstack([np.clip(C * 1.25, 0, 1), np.clip(G, 0, 1), np.clip(B, 0, 1), np.ones((N, N))]); cv2.imwrite(OUT, (o[..., [2, 1, 0, 3]] * 255 + .5).astype('u1')); cv2.imwrite(OUT.replace('ref/ready/textures/asphalt_wear', 'test-out/gruen/asphalt_wear'), (o[..., [2, 1, 0]] * 255).astype('u1'))
