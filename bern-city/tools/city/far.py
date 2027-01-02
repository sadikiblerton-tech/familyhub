"""Far world: hills within 10 km (public/models/props/far.glb) and a ray-marched panorama of the Alps (public/textures/alps.png: R snow line height, G distance, BA normal x,z)."""
import json, math, os, sys, numpy as np, cv2
from PIL import Image
from kit import *
WD = ROOT + '/public/world/'
def noise(x, z, s, seed=0):
    r = np.random.default_rng(seed); g = r.random((256, 256)).astype('f4'); u, v = (x / s) % 255, (z / s) % 255; i, j = u.astype(int), v.astype(int); f, h = u - i, v - j; f, h = f * f * (3 - 2 * f), h * h * (3 - 2 * h); return (g[j, i] * (1 - f) + g[j, i + 1] * f) * (1 - h) + (g[j + 1, i] * (1 - f) + g[j + 1, i + 1] * f) * h
FAR = np.fromfile(WD + 'far.bin', '<f4').reshape(1000, 1000).astype('f8'); fx0, fz0 = -10030., -10360.
def smp(a, x, z):
    i, j = np.clip((x - fx0) / 20, 0, 998.99), np.clip((z - fz0) / 20, 0, 998.99); a0, b0 = i.astype(int), j.astype(int); f, g = i - a0, j - b0; return (a[b0, a0] * (1 - f) + a[b0, a0 + 1] * f) * (1 - g) + (a[b0 + 1, a0] * (1 - f) + a[b0 + 1, a0 + 1] * f) * g
BL = cv2.GaussianBlur(FAR, (0, 0), 30); SL = np.hypot(*np.gradient(cv2.GaussianBlur(FAR, (0, 0), 1.5), 20))
def forest(x, z):
    """Share of forest: large known woods (Bremgartenwald north east, Koenizbergwald south east, approximate), steep slopes, hill tops."""
    q = lambda cx, cz, rx, rz: np.clip(1.5 - np.hypot((x - cx) / rx, (z - cz) / rz) + (noise(x, z, 260, 3) - .5) * .7, 0, 1); k = np.maximum.reduce([q(2300, -1750, 2000, 900), q(450, -1250, 800, 420), q(2500, 2700, 900, 800), q(-2600, -900, 700, 600)])
    k = np.maximum(k, np.clip((smp(SL, x, z) - .17) * 9, 0, 1)); k = np.maximum(k, np.clip((smp(FAR, x, z) - smp(BL, x, z) - 22) / 18 + (noise(x, z, 420, 5) - .5) * 2.2, 0, 1)); return np.clip((k - .42) * 7, 0, 1)
def town(x, z): return np.clip(1.35 - np.hypot((x - 3600) / 3300, (z - 900) / 2100) + (noise(x, z, 300, 8) - .5) * .8, 0, 1)
def terrain():
    m = Mesh(); P, N, C, I = [], [], [], []; o = 0
    for (c, r0, r1) in ((20, 0, 1500), (60, 1500, 4200), (160, 4200, 9800)):
        n = int(round(2 * r1 / c)); g = np.linspace(-r1, r1, n + 1); X, Z = np.meshgrid(g, g); F = forest(X, Z); H = smp(FAR if c < 40 else cv2.GaussianBlur(FAR, (0, 0), c / 50), X, Z); tree = F * (17 + 7 * noise(X, Z, 23, 1)) * (1 if c < 100 else .8); Y = H + tree; gx, gz = np.gradient(Y, c)[1], np.gradient(Y, c)[0]; nn = np.stack([-gx, np.ones_like(gx), -gz], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
        fld = noise(X, Z, 170, 12) + .35 * noise(X, Z, 60, 14); col = np.where(fld[..., None] < .55, [.115, .145, .045], np.where(fld[..., None] < .86, [.135, .16, .055], [.19, .17, .085])); tw = town(X, Z) * (1 - F); hs = noise(X, Z, 33, 21); col = col * (1 - tw[..., None] * .8) + .8 * tw[..., None] * np.where(hs[..., None] > .66, [.20, .18, .16], np.where(hs[..., None] > .45, [.15, .10, .075], [.085, .105, .05])); col = col * (1 - F[..., None]) + F[..., None] * np.array([.030, .047, .022]) * (.7 + .6 * noise(X, Z, 31, 9)[..., None])
        cx, cz = (X[:-1, :-1] + X[1:, 1:]) / 2, (Z[:-1, :-1] + Z[1:, 1:]) / 2; keep = (np.maximum(abs(cx), abs(cz)) > r0) if r0 else cx < 1e9
        if not r0: Y = np.where((X >= -560) & (X <= 560) & (Z >= -540) & (Z <= 500), H - 2.0, Y); inn = (X > -525) & (X < 545) & (Z > -505) & (Z < 465); Y = np.where(inn, H - 7.0, Y); col = np.where(inn[..., None], [.17, .165, .155], col)  # fallback floor below courtyards and roof gaps
        a = (np.arange((n + 1) ** 2).reshape(n + 1, n + 1)); q = np.stack([a[:-1, :-1], a[1:, :-1], a[1:, 1:], a[:-1, 1:]], -1)[keep]; P.append(np.stack([X, Y, Z], -1).reshape(-1, 3)); N.append(nn.reshape(-1, 3)); C.append(np.clip(col, 0, 1).reshape(-1, 3)); I.append(np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]) + o); o += (n + 1) ** 2
        if r0 == 0 or c < 100: pass
    P, N, C, I = map(np.concatenate, (P, N, C, I)); ce = P[I].mean(1); I = I[np.argsort(-np.hypot(ce[:, 0], ce[:, 2]))]; P[:, 1] -= np.maximum(0, np.hypot(P[:, 0], P[:, 2]) - 500) ** 2 / (2 * 7.3e6)
    use = np.unique(I); mp = np.zeros(len(P), int); mp[use] = np.arange(len(use)); P, N, C, I = P[use], N[use], C[use], mp[I]; m.add(P, N, np.zeros((len(P), 2)), I, 'grass', tint=(1, 1, 1)); m.C[-1] = np.concatenate([C ** (1 / 2.2), np.ones((len(C), 1))], 1); houses(m); print('far', len(I)); write_glb(ROOT + '/test-out/city/glb/far.glb', [('far', m, None)])
def houses(m):
    """Simple houses and blocks between 0.55 and 2.6 km, so that the town does not end at the edge of the survey (positions invented)."""
    r = np.random.default_rng(7); P, N, C, I = [], [], [], []; o = 0; g = np.arange(-2600, 2600, 34.); n = 0
    for x in g:
        for z in g:
            px, pz = x + r.uniform(-9, 9), z + r.uniform(-9, 9)
            if (-590 < px < 610 and -570 < pz < 530) or r.random() > .62: continue
            if town(np.array([px]), np.array([pz]))[0] < .25 and r.random() > .16: continue
            if forest(np.array([px]), np.array([pz]))[0] > .05: continue
            big = r.random() < .13; w, d, h = (r.uniform(14, 48), r.uniform(11, 15), r.choice([11, 14, 17, 25, 38])) if big else (r.uniform(9, 18), r.uniform(8, 11), r.uniform(5, 8)); a = .19 + r.choice([0, 1.5708]) + r.normal(0, .12); c, s = math.cos(a), math.sin(a); y = float(smp(FAR, np.array([px]), np.array([pz]))[0]) - 2; h += 2; rh = 0 if big else d * .36
            wl = np.array([(.42, .40, .36), (.50, .47, .41), (.34, .33, .31), (.46, .41, .32)][r.integers(4)]) * r.uniform(.8, 1.05); rf = np.array((.20, .19, .18) if big else [(.23, .105, .07), (.18, .09, .065), (.13, .115, .105)][r.integers(3)]) * r.uniform(.8, 1.2)
            def quad(pts, col):
                nonlocal o; q = np.array([(px + c * u + s * v, y + k, pz - s * u + c * v) for u, k, v in pts]); nn = np.cross(q[1] - q[0], q[2] - q[0]); nn /= np.linalg.norm(nn); P.append(q); N.append(np.repeat(nn[None], len(q), 0)); C.append(np.repeat(col[None], len(q), 0)); I.extend([[o, o + k, o + k + 1] for k in range(1, len(q) - 1)]); o += len(q)
            w2, d2 = w / 2, d / 2; quad([(-w2, 0, d2), (w2, 0, d2), (w2, h, d2), (-w2, h, d2)], wl); quad([(w2, 0, -d2), (-w2, 0, -d2), (-w2, h, -d2), (w2, h, -d2)], wl)
            if big: quad([(w2, 0, d2), (w2, 0, -d2), (w2, h, -d2), (w2, h, d2)], wl); quad([(-w2, 0, -d2), (-w2, 0, d2), (-w2, h, d2), (-w2, h, -d2)], wl); quad([(-w2, h, d2), (w2, h, d2), (w2, h, -d2), (-w2, h, -d2)], rf)
            else: quad([(w2, 0, d2), (w2, 0, -d2), (w2, h, -d2), (w2, h + rh, 0), (w2, h, d2)], wl); quad([(-w2, 0, -d2), (-w2, 0, d2), (-w2, h, d2), (-w2, h + rh, 0), (-w2, h, -d2)], wl); quad([(-w2, h, d2), (w2, h, d2), (w2, h + rh, 0), (-w2, h + rh, 0)], rf); quad([(w2, h, -d2), (-w2, h, -d2), (-w2, h + rh, 0), (w2, h + rh, 0)], rf)
            n += 1
    P, N, C, I = np.concatenate(P), np.concatenate(N), np.concatenate(C), np.array(I); m.add(P, N, np.zeros((len(P), 2)), I, 'grass', tint=(1, 1, 1)); m.C[-1] = np.concatenate([np.clip(C, 0, 1) ** (1 / 2.2), np.full((len(C), 1), .5)], 1); print('houses', n, len(I))
def alps():
    f = ROOT + '/test-out/city/dhm/DHM200.asc'; L_ = open(f); h = [L_.readline().split() for _ in range(6)]; nc, nr, x0, y0 = int(h[0][1]), int(h[1][1]), float(h[2][1]), float(h[3][1]); A = np.fromstring(L_.read(), sep=' ', dtype='f4')[:nc * nr].reshape(nr, nc)[::-1]; A = np.where(A < 0, 300, A)
    E0, N0 = 596040., 199630.; W, H = 4096, 192; az = np.radians(np.linspace(75, 235, W)); e0, e1 = math.radians(-.6), math.radians(4.6); R = np.arange(11000, 118000, 90.); hor = np.full(W, -1.); out = np.zeros((H, W, 4), 'u1'); gy, gx = np.gradient(cv2.GaussianBlur(A, (0, 0), .6), 200); filled = np.zeros((H, W), bool); el = np.linspace(e1, e0, H)
    def bil(a, e, n): u, v = np.clip((e - x0) / 200 - .5, 0, nc - 1.01), np.clip((n - y0) / 200 - .5, 0, nr - 1.01); i, j = u.astype(int), v.astype(int); p, q = u - i, v - j; return (a[j, i] * (1 - p) + a[j, i + 1] * p) * (1 - q) + (a[j + 1, i] * (1 - p) + a[j + 1, i + 1] * p) * q
    rg = np.random.default_rng(1)
    for d in R:
        e, n = E0 + np.sin(az) * d, N0 + np.cos(az) * d; z = bil(A, e, n); z = z + (noise(e, n, 330, 2) - .5) * np.clip((z - 1100) * .12, 0, 190) + (noise(e, n, 120, 4) - .5) * np.clip((z - 1300) * .05, 0, 70); a = (z - 560 - d * d / (2 * 7.3e6)) / d; new = a > hor
        if not new.any(): continue
        rows = np.clip(((e1 - a) / (e1 - e0) * (H - 1)), 0, H - 1).astype(int); hx, hy = bil(gx, e, n), bil(gy, e, n); j1 = noise(e, n, 210, 6) - .5; j2 = noise(e, n, 210, 7) - .5; nx, nn = -hx * 1.1 + j1 * .5, -hy * 1.1 + j2 * .5; l = np.sqrt(nx * nx + nn * nn + 1); val = np.stack([np.clip(z / 4300 * 255, 0, 255), np.full(W, d / 120000 * 255), nx / l * 127 + 128, 128 - nn / l * 127], -1).astype('u1'); old = np.where(hor < e0, H, np.clip(((e1 - hor) / (e1 - e0) * (H - 1)), 0, H).astype(int))
        for x in np.nonzero(new & (rows < old))[0]: out[rows[x]:old[x], x] = val[x]
        hor = np.maximum(hor, a)
    solid = out[..., 1] > 0  # coverage goes into its own channel; the colour columns continue upwards, so that filtering has no dark rim
    for x in range(W):
        k = np.argmax(solid[:, x])
        if solid[k, x]: out[:k, x] = out[k, x]
    Image.fromarray(out[..., :3]).save(ROOT + '/public/textures/alps.png', optimize=True); Image.fromarray(np.stack([out[..., 3], solid * 255, solid * 0], -1).astype('u1')).save(ROOT + '/public/textures/alps_n.png', optimize=True); print('alps', out[..., 1].max(), os.path.getsize(ROOT + '/public/textures/alps.png') // 1024); Image.fromarray(out[..., :3]).crop((1200, 0, 3200, 192)).save(ROOT + '/test-out/city/alps.jpg')
    json.dump(dict(az0=75, az1=235, e0=-.6, e1=4.6), open(ROOT + '/test-out/city/alps.json', 'w'))
def belt():
    """Trees of the woods beyond the surveyed area, drawn as sprites."""
    r = np.random.default_rng(2); g = np.arange(-1000, 1000, 10.5); X, Z = np.meshgrid(g, g); X = (X + r.uniform(-4, 4, X.shape)).ravel(); Z = (Z + r.uniform(-4, 4, Z.shape)).ravel(); o = ~((X > -538) & (X < 558) & (Z > -518) & (Z < 478)) & (X > -900) & (X < 920) & (Z > -880) & (Z < 840); X, Z = X[o], Z[o]; F = forest(X, Z); k = (F > .5) | (r.random(len(X)) < .05 + .10 * town(X, Z)); X, Z = X[k], Z[k]; return X, smp(FAR, X, Z), Z
if __name__ == '__main__': terrain(); alps(); print('belt', len(belt()[0]))
