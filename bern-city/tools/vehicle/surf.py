"""Implicit class-A surface toolkit.

A body is a scalar field F(x,y,z) (metres, negative inside) assembled from splines with C2 smooth
blends.  The field is meshed, every vertex is projected back onto F=0 and gets the analytic
gradient as normal, so reflections stay continuous whatever the tessellation.  Panels are cut from
that surface along level sets (real shut lines) and get rolled edges with thickness.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline, Akima1DInterpolator
from skimage import measure

def spl(pts, kind='c'):
    """C2 spline through (t,value) pairs, linear extrapolation. kind p = monotone."""
    p = np.array(sorted(pts), float)
    f = CubicSpline(p[:, 0], p[:, 1], bc_type='natural') if kind == 'c' else PchipInterpolator(p[:, 0], p[:, 1])
    a, b = p[0, 0], p[-1, 0]
    d = f.derivative(); da, db, fa, fb = float(d(a)), float(d(b)), float(f(a)), float(f(b))
    # table lookup of a dense quadratic is much faster than the spline object
    n = 4096; t = np.linspace(a, b, n); v = f(t); dv = d(t); h = (b - a) / (n - 1)
    def g(x):
        x = np.asarray(x, float); u = (np.clip(x, a, b) - a) / h
        i = np.minimum(u.astype(int), n - 2); s = u - i
        s2 = s * s; s3 = s2 * s
        r = v[i] * (2*s3 - 3*s2 + 1) + dv[i] * h * (s3 - 2*s2 + s) + v[i+1] * (3*s2 - 2*s3) + dv[i+1] * h * (s3 - s2)
        return r + np.where(x < a, da * (x - a), 0) + np.where(x > b, db * (x - b), 0)
    return g

def smax(a, b, k):
    h = np.clip(k - np.abs(a - b), 0, None) / k
    return np.maximum(a, b) + h * h * h * k / 6
def smin(a, b, k): return -smax(-a, -b, k)
def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10)
def bump(x, w): return np.exp(-(x / w) ** 2)
def soft(x, r):
    """softplus: 0 for x<<0, x for x>>0, radius r"""
    u = np.clip(x / r, -40, 40); return np.where(x / r > 30, x, r * np.log1p(np.exp(u)))

# ---------------------------------------------------------------- 2D regions
def fillet(pts, seg=8):
    """Closed polygon [(a,b[,r])...] with filleted corners."""
    P = [np.array(p[:2], float) for p in pts]; R = [p[2] if len(p) > 2 else 0 for p in pts]; n = len(P); out = []
    for i in range(n):
        p, a, b, r = P[i], P[i-1], P[(i+1) % n], R[i]
        if r <= 0: out.append(p); continue
        u, v = a - p, b - p; lu, lv = np.linalg.norm(u), np.linalg.norm(v); u /= lu; v /= lv
        ang = np.arccos(np.clip(u @ v, -1, 1)); t = min(r / np.tan(ang / 2), lu * .49, lv * .49)
        A, B = p + u * t, p + v * t
        for s in np.linspace(0, 1, seg + 1): out.append((1-s)**2 * A + 2*s*(1-s) * p + s*s * B)
    return np.array(out)
def curve(pts, n=40):
    """smooth open curve through points (chord-length parametrised)"""
    p = np.array(pts, float); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    return CubicSpline(t, p, bc_type='natural')(np.linspace(0, t[-1], n)) if len(p) > 2 else p
def region(poly):
    """signed distance to polygon, positive inside"""
    poly = np.asarray(poly, float); A = poly; B = np.roll(poly, -1, 0); D = B - A; L = (D * D).sum(1) + 1e-18
    lo, hi = A.min(0), A.max(0)
    def d(a, b):
        a = np.asarray(a, float); q = np.stack([a.ravel(), np.broadcast_to(b, a.shape).ravel()], 1); out = np.empty(len(q))
        for s in range(0, len(q), 40000):
            Q = q[s:s+40000, None, :]; w = Q - A[None]
            t = np.clip((w * D).sum(2) / L, 0, 1); dd = ((w - t[..., None] * D) ** 2).sum(2).min(1)
            y = Q[..., 1]; x = Q[..., 0]; c = (A[:, 1] > y) != (B[:, 1] > y)
            with np.errstate(divide='ignore', invalid='ignore'): xi = A[:, 0] + (y - A[:, 1]) * D[:, 0] / np.where(D[:, 1] == 0, 1e-18, D[:, 1])
            ins = (c & (x < xi)).sum(1) % 2 == 1
            out[s:s+40000] = np.sqrt(dd) * np.where(ins, 1, -1)
        return out.reshape(a.shape)
    d.poly = poly; return d

def memo(f):
    """cache the last few evaluations by array identity (whole-body cuts reuse the same vertex columns)"""
    C = []
    def g(x, y, z):
        if np.size(x) > 20000:
            for k, v in C:
                if k is x: return v
        v = f(x, y, z)
        if np.size(x) > 20000: C.append((x, v)); del C[:-3]
        return v
    return g
# ---------------------------------------------------------------- mesh
class Mesh:
    def __init__(s, V, F, N=None, UV=None): s.V = np.asarray(V, float).reshape(-1, 3); s.F = np.asarray(F, int).reshape(-1, 3); s.N = N; s.UV = UV
    def copy(s): return Mesh(s.V.copy(), s.F.copy(), None if s.N is None else s.N.copy(), None if s.UV is None else s.UV.copy())
    def cols(s):
        if getattr(s, '_c', None) is None or s._c[3] is not s.V: s._c = (s.V[:, 0].copy(), s.V[:, 1].copy(), s.V[:, 2].copy(), s.V)
        return s._c[:3]
    def compact(s):
        u, inv = np.unique(s.F, return_inverse=True); return Mesh(s.V[u], inv.reshape(-1, 3), None if s.N is None else s.N[u], None if s.UV is None else s.UV[u])
    def mirrored(s):
        m = s.copy(); m.V[:, 0] *= -1; m.F = m.F[:, ::-1]
        if m.N is not None: m.N[:, 0] *= -1
        return m
    def moved(s, p): m = s.copy(); m.V = m.V + np.asarray(p, float); return m
    def xf(s, R, p=(0, 0, 0)):
        m = s.copy(); m.V = m.V @ np.asarray(R).T + np.asarray(p, float)
        if m.N is not None: m.N = m.N @ np.asarray(R).T; m.N /= np.linalg.norm(m.N, axis=1, keepdims=True) + 1e-12
        return m
def join(ms):
    ms = [m for m in ms if m is not None and len(m.F)]
    if not ms: return Mesh(np.zeros((0, 3)), np.zeros((0, 3), int), np.zeros((0, 3)))
    V, F, N, U, o = [], [], [], [], 0
    for m in ms:
        V.append(m.V); F.append(m.F + o); N.append(m.N if m.N is not None else facet_normals(m)); U.append(m.UV if m.UV is not None else np.zeros((len(m.V), 2))); o += len(m.V)
    return Mesh(np.concatenate(V), np.concatenate(F), np.concatenate(N), np.concatenate(U) if any(m.UV is not None for m in ms) else None)
def facet_normals(m):
    n = np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]]); N = np.zeros_like(m.V)
    for i in range(3): np.add.at(N, m.F[:, i], n)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-15)
def both(m): return join([m, m.mirrored()])

def grad(F, P, e=4e-4):
    g = np.empty_like(P)
    for i in range(3):
        d = np.zeros(3); d[i] = e; g[:, i] = (F(*(P + d).T) - F(*(P - d).T)) / (2 * e)
    return g
def project(F, P, it=4, lim=.02, keep_x0=True):
    P = P.copy(); x0 = np.abs(P[:, 0]) < 1e-7
    for _ in range(it):
        f = F(*P.T); g = grad(F, P)
        if keep_x0: g[x0, 0] = 0
        s = f / np.maximum((g * g).sum(1), .05); P -= np.clip(s, -lim, lim)[:, None] * g
    return P
def normals(F, P):
    g = grad(F, P); g[np.abs(P[:, 0]) < 1e-7, 0] = 0; return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-12)

def extract(F, lo, hi, h, coarse=4):
    """Marching cubes in a narrow band, projected to F=0. lo[0]=0 keeps the symmetry plane exact."""
    lo = np.array(lo, float); n = np.ceil((np.array(hi) - lo) / (h * coarse)).astype(int)
    H = h * coarse; ax = [lo[i] + H * (np.arange(n[i]) + .5) for i in range(3)]
    C = F(*np.meshgrid(*ax, indexing='ij')); near = np.abs(C) < H * 2.2
    N = n * coarse + 1; G = np.ones(N, np.float32); mask = np.zeros(N, bool)
    up = np.repeat(np.repeat(np.repeat(C, coarse, 0), coarse, 1), coarse, 2); G[:-1, :-1, :-1] = up
    nm = np.repeat(np.repeat(np.repeat(near, coarse, 0), coarse, 1), coarse, 2)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1): mask[dx:N[0]-1+dx, dy:N[1]-1+dy, dz:N[2]-1+dz] |= nm
    I = np.argwhere(mask); G[mask] = F(*(lo + I * h).T)
    cm = np.zeros(N, bool); cm[1:, 1:, 1:] = nm
    V, Fc, _, _ = measure.marching_cubes(G, 0, mask=cm)
    V = V * h + lo; V[np.abs(V[:, 0] - lo[0]) < 1e-5, 0] = lo[0]
    V = project(F, V); m = Mesh(V, Fc); nn = facet_normals(m); N_ = normals(F, V)
    if (nn * N_).sum() < 0: m.F = m.F[:, ::-1]
    a = np.linalg.norm(np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]]), axis=1); m.F = m.F[a > 1e-12]
    return m

def clip(m, d, F=None):
    """keep the part where d(x,y,z) > 0; the new border lies exactly on d=0 (and on F=0)"""
    if not len(m.F): return m
    v = d(*m.cols()); v = np.where(np.abs(v) < 1e-7, 1e-7, v); ins = v > 0; f = m.F; c = ins[f].sum(1)
    keep = f[c == 3]; part = f[(c == 1) | (c == 2)]
    if not len(part): return Mesh(m.V, keep).compact()
    nV = len(m.V); e = np.stack([part, np.roll(part, -1, 1)], -1); cr = ins[e[..., 0]] != ins[e[..., 1]]; key = np.minimum(e[..., 0], e[..., 1]) * nV + np.maximum(e[..., 0], e[..., 1])
    uk, inv = np.unique(key[cr], return_inverse=True); eid = np.full(key.shape, -1); eid[cr] = inv; ea = np.c_[uk // nV, uk % nV]
    A, B = m.V[ea[:, 0]], m.V[ea[:, 1]]; va, vb = v[ea[:, 0]].copy(), v[ea[:, 1]].copy()
    ta, tb = np.zeros(len(ea)), np.ones(len(ea)); t = va / (va - vb)
    for _ in range(5):
        P = A + (B - A) * t[:, None]
        if F is not None: P = project(F, P, 2)
        r = d(*P.T); same = (r > 0) == (va > 0)
        ta = np.where(same, t, ta); va = np.where(same, r, va); tb = np.where(same, tb, t); vb = np.where(same, vb, r)
        t = np.clip(ta + (tb - ta) * np.clip(va / np.where(va == vb, 1, va - vb), .05, .95), 0, 1)
    P = A + (B - A) * t[:, None]
    if F is not None: P = project(F, P, 3)
    ip = ins[part]; one = ip.sum(1) == 1; new = []
    for i in range(3):
        j, k = (i+1) % 3, (i+2) % 3; a = one & ip[:, i]; new.append(np.c_[part[a, i], nV + eid[a, i], nV + eid[a, k]])
        t2 = ~one & ~ip[:, k]; new += [np.c_[part[t2, i], part[t2, j], nV + eid[t2, j]], np.c_[part[t2, i], nV + eid[t2, j], nV + eid[t2, k]]]
    return Mesh(np.r_[m.V, P], np.r_[keep, np.concatenate(new)]).compact()

def border(m):
    """directed boundary edges, excluding the symmetry plane"""
    f = m.F; e = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]; n = len(m.V)
    k = e[:, 0] * n + e[:, 1]; r = e[:, 1] * n + e[:, 0]; b = e[~np.isin(k, r)]
    return b[~((np.abs(m.V[b[:, 0], 0]) < 1e-6) & (np.abs(m.V[b[:, 1], 0]) < 1e-6))]
def lip(m, N, r=.002, depth=.012, seg=3, inward=0., drop=0., wall=True, only_wall=False):
    """rolled edge: round-over of radius r then a wall of `depth` along -normal. returns strip mesh"""
    b = border(m)
    if not len(b): return None
    u, inv = np.unique(b, return_inverse=True); b = inv.reshape(-1, 2); V, n = m.V[u], N[u]; T = np.zeros_like(V)
    d = V[b[:, 1]] - V[b[:, 0]]
    for i in (0, 1):
        q = np.cross(d, n[b[:, i]]); q /= np.linalg.norm(q, axis=1, keepdims=True) + 1e-12; np.add.at(T, b[:, i], q * np.linalg.norm(d, axis=1, keepdims=True))
    T -= (T * n).sum(1, keepdims=True) * n; T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
    x0 = np.abs(V[:, 0]) < 1e-6; T[x0, 0] = 0
    rows, nr = [V], [n]
    for a in ([np.pi/5] if not wall else np.linspace(np.pi/5, np.pi/2, 3) if only_wall else np.linspace(0, np.pi/2, seg + 1)[1:]):
        rows.append(V + T * r * np.sin(a) - n * r * (1 - np.cos(a))); nr.append(n * np.cos(a) + T * np.sin(a))
    if only_wall: rows, nr = rows[1:], nr[1:]
    if not wall: depth = 0
    if callable(depth): rows += [rows[-1], rows[-1] - n * depth(V)[:, None]]; nr += [T, T]
    elif depth > 0: rows.append(rows[-1] - n * depth - T * inward); nr.append(T)
    k = len(u); F = []
    for i in range(len(rows) - 1):
        a, c = b[:, 0] + i*k, b[:, 1] + i*k; F += [np.c_[c, a, a + k], np.c_[c, a + k, c + k]]
    return Mesh(np.concatenate(rows), np.concatenate(F), np.concatenate(nr))

def panel(base, F, cond, r=.002, depth=.012, off=0., seg=3, edge=True):
    """cut `cond`>0 out of base surface; optional offset along the normal and rolled edge"""
    m = clip(base, lambda x, y, z: cond(x, y, z) - (r if edge else 0), F); m.N = normals(F, m.V) if len(m.V) else np.zeros((0, 3))
    if off: m.V = m.V + m.N * off
    return join([m, lip(m, m.N, r, depth, seg)]) if edge and len(m.F) else m

def ray_x(F, y, z, x0=1.2, x1=.0, n=60):
    """outermost surface x for given y,z (vectorised)"""
    y, z = np.broadcast_arrays(np.asarray(y, float), np.asarray(z, float)); return ray(F, np.stack([np.full(y.shape, x0), y, z], -1), np.array([-1., 0, 0]), x0 - x1, n)[..., 0]
def ray(F, O, D, L, n=80):
    O = np.asarray(O, float); sh = O.shape[:-1]; O = O.reshape(-1, 3); D = np.broadcast_to(np.asarray(D, float), O.shape)
    t = np.linspace(0, L, n); Q = (O[None] + D[None] * t[:, None, None]).reshape(-1, 3); f = F(*Q.T).reshape(n, -1); i = np.argmax(f < 0, 0); i = np.maximum(i, 1); a, b = t[i-1].copy(), t[i].copy()
    for _ in range(14):
        c = (a + b) / 2; s = F(*(O + D * c[:, None]).T) < 0; b = np.where(s, c, b); a = np.where(s, a, c)
    return (O + D * ((a + b) / 2)[:, None]).reshape(*sh, 3)
