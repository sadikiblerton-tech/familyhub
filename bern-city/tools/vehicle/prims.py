"""Signed-distance primitives, sweeps, lathes and wheel construction."""
import numpy as np
from surf import *

def rbox(x, y, z, c, h, r):
    q = [np.abs(a - b) - (e - r) for a, b, e in zip((x, y, z), c, h)]
    return np.sqrt(sum(np.maximum(a, 0) ** 2 for a in q) + 1e-12) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r
def cap(x, y, z, a, b, r):
    a, b = np.array(a, float), np.array(b, float); d = b - a; t = np.clip(((x - a[0])*d[0] + (y - a[1])*d[1] + (z - a[2])*d[2]) / (d @ d), 0, 1)
    return np.sqrt((x - a[0] - t*d[0])**2 + (y - a[1] - t*d[1])**2 + (z - a[2] - t*d[2])**2 + 1e-12) - r
def rot(ax, deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a)
    return np.array(dict(x=[[1, 0, 0], [0, c, -s], [0, s, c]], y=[[c, 0, s], [0, 1, 0], [-s, 0, c]], z=[[c, -s, 0], [s, c, 0], [0, 0, 1]])[ax])
def solid(F, lo, hi, h, flip=False):
    """mesh of an arbitrary field (no symmetry plane handling)"""
    G = F; m = extract(lambda x, y, z: G(x, y, z), np.array(lo) + 1.3e-4, hi, h); m.V = project(F, m.V, 2, keep_x0=False); m.N = grad(F, m.V); m.N /= np.linalg.norm(m.N, axis=1, keepdims=True) + 1e-12
    if flip: m.F = m.F[:, ::-1]; m.N = -m.N
    return m
def split(F, m, rules):
    """[(cond|None, mat)] -> {mat: mesh}; first match wins"""
    out = {}
    for c, mat in rules:
        if c is None: p = m; m = None
        else: p = clip(m, c, F); m = clip(m, lambda x, y, z: -c(x, y, z), F)
        if len(p.F): n = grad(F, p.V); p.N = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12); out[mat] = join([out[mat], p]) if mat in out else p
        if m is None or not len(m.F): break
    return out

def sweep(path, prof, closed=False, up=None, caps=True, scale=None, tw=None):
    """sweep closed profile [(a,b)] (a along side vector, b along up) along a 3D path"""
    P = np.asarray(path, float); n = len(P); prof = np.asarray(prof, float); k = len(prof)
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
    if up is not None: U = np.broadcast_to(np.asarray(up, float), P.shape).copy()
    else:
        U = np.zeros_like(P); a = np.eye(3)[np.argmin(np.abs(T[0]))]; U[0] = a
        for i in range(1, n): U[i] = U[i-1] - (U[i-1] @ T[i]) * T[i]
    U -= (U * T).sum(1, keepdims=True) * T; U /= np.linalg.norm(U, axis=1, keepdims=True) + 1e-12; S = np.cross(U, T)
    if tw is not None: c, s = np.cos(tw)[:, None], np.sin(tw)[:, None]; U, S = U*c + S*s, S*c - U*s
    sc = np.ones(n) if scale is None else np.asarray(scale)
    V = P[:, None] + sc[:, None, None] * (S[:, None] * prof[None, :, :1] + U[:, None] * prof[None, :, 1:])
    d = np.roll(prof, -1, 0) - np.roll(prof, 1, 0); q = np.c_[d[:, 1], -d[:, 0]]; area = np.sum(prof[:, 0] * np.roll(prof[:, 1], -1) - prof[:, 1] * np.roll(prof[:, 0], -1)); q *= np.sign(area); q /= np.linalg.norm(q, axis=1, keepdims=True) + 1e-12
    N = S[:, None] * q[None, :, :1] + U[:, None] * q[None, :, 1:]
    V, N = V.reshape(-1, 3), N.reshape(-1, 3); F = []
    for i in range(n if closed else n - 1):
        for j in range(k):
            a, b, c, e = i*k + j, i*k + (j+1) % k, ((i+1) % n)*k + j, ((i+1) % n)*k + (j+1) % k; F += [(a, b, e), (a, e, c)]
    m = Mesh(V, F, N); fn = facet_normals(m)
    if (fn * N).sum() < 0: m.F = m.F[:, ::-1]
    if caps and not closed:
        ms = [m]
        for i, sgn in ((0, -1), (n-1, 1)):
            v = np.r_[V[i*k:(i+1)*k], P[i:i+1]]; f = np.array([(j, (j+1) % k, k) for j in range(k)]); cm = Mesh(v, f, np.tile(T[i] * sgn, (k+1, 1)))
            if (facet_normals(cm) * cm.N).sum() < 0: cm.F = cm.F[:, ::-1]
            ms.append(cm)
        m = join(ms)
    return m
def circ(r, n=10): a = np.arange(n) / n * 2 * np.pi; return np.c_[np.cos(a), np.sin(a)] * r
def rrect(w, h, r, seg=3): return fillet([(-w/2, -h/2, r), (w/2, -h/2, r), (w/2, h/2, r), (-w/2, h/2, r)], seg)
def tube(path, r, n=10, closed=False, scale=None): return sweep(path, circ(r, n), closed, scale=scale)
def smooth_path(pts, n=40, closed=False):
    p = np.array(pts, float)
    if closed: p = np.r_[p, p[:1]]
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    q = CubicSpline(t, p, bc_type='periodic' if closed else 'natural')(np.linspace(0, t[-1], n + 1 if closed else n)); return q[:-1] if closed else q
def lathe(prof, n=64, axis='x', sharp=25, uv=False, urep=1):
    """prof [(r, a)] revolved about x. Normals split where the profile turns more than `sharp` degrees. The outside lies to the left of increasing a: run the profile from -a to +a."""
    p = np.array(prof, float); segs = np.diff(p, axis=0); L = np.linalg.norm(segs, axis=1); sn = np.c_[segs[:, 1], -segs[:, 0]] / (L[:, None] + 1e-12)
    rows = []; 
    for i in range(len(segs)):
        def nn(j):
            if 0 <= j < len(segs) and sn[j] @ sn[i] > np.cos(np.radians(sharp)): v = sn[j] * 1. + sn[i]; return v / np.linalg.norm(v)
            return sn[i]
        rows.append((p[i], p[i+1], nn(i-1), nn(i+1)))
    a = np.linspace(0, 2*np.pi, n + 1); c, s = np.cos(a), np.sin(a); V, N, F, U = [], [], [], []; o = 0; cum = np.r_[0, np.cumsum(L)] / L.sum()
    for i, (A, B, na, nb) in enumerate(rows):
        for (q, m, v) in ((A, na, cum[i]), (B, nb, cum[i+1])):
            V.append(np.c_[np.full(n+1, q[1]), q[0]*c, q[0]*s]); N.append(np.c_[np.full(n+1, m[1]), m[0]*c, m[0]*s]); U.append(np.c_[-a / (2*np.pi) * urep, np.full(n+1, v)])
        j = np.arange(n); F += [np.c_[o+j, o+j+1, o+n+1+j+1], np.c_[o+j, o+n+1+j+1, o+n+1+j]]; o += 2 * (n + 1)
    m = Mesh(np.concatenate(V), np.concatenate(F), np.concatenate(N), np.concatenate(U) if uv else None)
    ar = np.linalg.norm(np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]]), axis=1); m.F = m.F[ar > 1e-12]
    if (facet_normals(m) * m.N).sum() < 0: m.F = m.F[:, ::-1]
    return m
def patch(P, uv=True, flip=False):
    """grid of points (i,j,3) -> mesh with smooth normals and UV"""
    a, b = P.shape[:2]; V = P.reshape(-1, 3); i, j = np.meshgrid(np.arange(a-1), np.arange(b-1), indexing='ij'); q = (i*b + j).ravel(); F = np.r_[np.c_[q, q+1, q+b+1], np.c_[q, q+b+1, q+b]]
    if flip: F = F[:, ::-1]
    u, v = np.meshgrid(np.linspace(0, 1, a), np.linspace(0, 1, b), indexing='ij'); m = Mesh(V, F, None, np.c_[u.ravel(), v.ravel()] if uv else None); m.N = facet_normals(m); return m

# ---------------------------------------------------------------- wheel (left side: outer face at +x), centred on the hub
def wheel(R=.318, W=.215, rimr=.2165, style=0, n=5, h=.0045, lod=0, hubcap=False):
    parts = {}
    b = W / 2; rr = rimr + .008
    half = [(rr - .004, b*.80), (rr + .006, b*.90), (rr + .018, b*.965), (rr + .034, b*1.03), (rr + (R-rr)*.50, b*1.065), (rr + (R-rr)*.68, b*1.045), (R - .020, b*.985), (R - .010, b*.93), (R - .0035, b*.84)]
    g = [(.64, .0005), (.33, .0)]; tread = [(R - .0015, b*.76)]
    for cc in (.50, .17, -.17, -.50): tread += [(R + .0004*(1-abs(cc)), (cc + .050)*b), (R - .0068, (cc + .038)*b), (R - .0068, (cc - .038)*b), (R + .0004*(1-abs(cc)), (cc - .050)*b)]
    tread += [(R - .0015, -b*.76)]
    prof = half + tread + [(r, -a) for r, a in half[::-1]]
    parts['tire'] = lathe(prof[::-1], 72, uv=True, urep=2); parts['tire'].UV[:, 1] = 1 - parts['tire'].UV[:, 1]
    # barrel
    parts['rim'] = [lathe([(rimr + .010, b*.80), (rimr + .0115, b*.865), (rimr + .007, b*.89), (rimr - .003, b*.875), (rimr - .010, b*.82), (rimr - .013, b*.70)], 64, sharp=50)]
    parts['rim_dark'] = [lathe([(rimr - .013, b*.70), (rimr - .022, b*.45), (rimr - .024, 0), (rimr - .020, -b*.7), (rimr + .008, -b*.88)], 48, sharp=50)]
    face = lambda r: b*.62 - .030 * (1 - np.clip(r / rimr, 0, 1)) ** 1.5 + .012 * np.clip((r - .15) / .07, 0, 1) ** 2   # dish
    def F(x, y, z):
        r = np.hypot(y, z) + 1e-9; th = np.arctan2(z, y); k = 2*np.pi / n; t = (th + k/2) % k - k/2; f0 = face(r); dx = np.abs(x - f0 + .016) - .016
        if style == 0:      # twin-spoke, flared to the rim
            off = .016 + .165 * np.clip(r - .05, 0, 1) ; wd = .0105 + .010 * np.clip(r / rimr, 0, 1)**2; lat = np.abs(np.abs(r * np.sin(t)) - off * .74) - wd
            lat = np.where(np.cos(t) > 0, lat, .1)
        elif style == 1:    # single wide spokes with a twist
            lat = np.abs(r * np.sin(t - .9*r)) - (.019 + .030 * np.clip(r / rimr, 0, 1)**2.5)
        elif style == 2:    # Y-spokes
            y_ = np.clip(r - .10, 0, 1); lat = np.abs(np.abs(r * np.sin(t)) - y_ * .42) - (.016 - .03 * y_)
        else:               # steel wheel disc with vent holes
            hole = np.hypot(r - rimr*.74, r*t) - .024; f = smax(np.abs(x - f0*.8 + .01 + .025*np.cos(r/rimr*6)) - .004, -hole, .008); return smax(f, r - rimr + .012, .01)
        sp = smax(lat, dx, .010); sp = smax(sp, r - (rimr - .008), .006)
        ring = np.hypot(np.maximum(np.abs(r - rimr + .012) - .010, 0), np.maximum(np.abs(x - f0 + .012) - .008, 0)) - .004
        hub = smax(r - .068 - .006, np.abs(x - face(.05*0 + .0) + .016) - .018, .012)
        f = smin(smin(sp, ring, .018), hub, .035)
        k5 = 2*np.pi/5; t5 = (th + k5/2 + .63) % k5 - k5/2; bolt = np.maximum(np.hypot(r*np.cos(t5) - .052, r*np.sin(t5)) - .0095, face(.05) - .012 - x)
        return smax(f, -bolt, .003)
    m = solid(F, (-.03, -rimr, -rimr), (b + .01, rimr, rimr), h)
    if style < 3:
        nrm = lambda x, y, z: grad(F, np.stack([x, y, z], -1).reshape(-1, 3))
        def front(x, y, z): g = nrm(x, y, z); return (g[:, 0] / (np.linalg.norm(g, axis=1) + 1e-9) - .80).reshape(np.shape(x)) * .01
        r_ = clip(m, front); d_ = clip(m, lambda x, y, z: -front(x, y, z))
        for q, mt in ((r_, 'rim'), (d_, 'rim_dark')): q.N = grad(F, q.V); q.N /= np.linalg.norm(q.N, axis=1, keepdims=True); parts[mt].append(q)
    else: parts['rim'].append(m)
    hx = face(0.); cp = lathe([(0.0001, hx + .004), (.018, hx + .0035), (.026, hx + .0015), (.0285, hx - .004)][::-1], 32, sharp=60); parts['chrome'] = cp
    k5 = 2*np.pi/5; bolts = [lathe([(.0001, hx - .012), (.0065, hx - .012), (.0078, hx - .0135), (.008, hx - .03)][::-1], 6, sharp=20).moved((0, .052*np.cos(i*k5 - .63), .052*np.sin(i*k5 - .63))) for i in range(5)] if style < 3 else []
    parts['satin'] = join(bolts) if bolts else None
    dr = rimr * .70
    parts['disc'] = lathe([(.05, .012), (.078, .012), (.0785, -.004), (dr - .002, -.004), (dr, -.006), (dr, -.014)][::-1], 56, sharp=30)
    parts['disc'] = join([parts['disc'], lathe([(dr, -.018), (dr, -.026), (dr - .002, -.028), (.07, -.028)][::-1], 56, sharp=30)])
    parts['dark'] = lathe([(dr - .004, -.014), (dr - .004, -.018)][::-1], 40)
    return {k: (join(v) if isinstance(v, list) else v) for k, v in parts.items() if v is not None}
def caliper(rimr=.2165, h=.005):
    dr = rimr * .70
    def F(x, y, z):
        r = np.hypot(y, z); a = np.arctan2(y, -z)     # sits behind the axle
        f = smax(np.abs(r - dr + .012) - .034, np.abs(a) * r - .068, .02); f = smax(f, np.abs(x + .016) - .042, .016)
        slot = smax(np.abs(x + .016) - .016, r - dr - .006, .006); f = smax(f, -slot, .006)
        for s in (-1, 1): f = smax(f, -cap(x, y, z, (.03, s*.030, -dr + .012), (.05, s*.030, -dr + .012), .010), .004)
        return f
    return solid(F, (-.06, -.1, -dr - .04), (.04, .1, -dr + .06), h)
