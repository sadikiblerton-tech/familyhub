"""Mesh helpers: quad meshes, Catmull-Clark as sparse matrices, rasteriser, noise."""
import numpy as np
import scipy.sparse as sp
from scipy.spatial import cKDTree


def unit(a, axis=-1):
    a = np.asarray(a, float)
    return a / np.maximum(np.linalg.norm(a, axis=axis, keepdims=True), 1e-12)


def rot_between(a, b):
    """Smallest rotation matrix turning a into b."""
    a, b = unit(a), unit(b)
    c = a @ b
    v = np.cross(a, b)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def axis_rot(ax, ang):
    ax = unit(ax); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K


class Mesh:
    """Quad mesh (triangles repeat the last index). uv is per corner (F,4,2)."""

    def __init__(self, v, f, uv=None, w=None, mat=None, **attrs):
        self.v = np.asarray(v, float); self.f = np.asarray(f, int)
        self.uv = np.zeros((len(f), 4, 2)) if uv is None else np.asarray(uv, float)
        self.w = w
        self.mat = np.zeros(len(f), int) if mat is None else np.asarray(mat)
        self.attrs = attrs  # per-vertex arrays
        self.normals_override = None

    def copy(self):
        m = Mesh(self.v.copy(), self.f.copy(), self.uv.copy(), None if self.w is None else self.w.copy(), self.mat.copy(),
                 **{k: a.copy() for k, a in self.attrs.items()})
        m.normals_override = None if self.normals_override is None else self.normals_override.copy()
        return m

    def select(self, mask):
        """Keep faces in mask, drop unused vertices. Also returns the kept vertex ids."""
        f = self.f[mask]
        ids = np.unique(f)
        re = -np.ones(len(self.v), int); re[ids] = np.arange(len(ids))
        m = Mesh(self.v[ids], re[f], self.uv[mask], None if self.w is None else self.w[ids], self.mat[mask],
                 **{k: a[ids] for k, a in self.attrs.items()})
        if self.normals_override is not None:
            m.normals_override = self.normals_override[ids]
        return m, ids

    def tris(self):
        """Triangle corner indices into (face, corner) plus vertex ids, skipping degenerate halves."""
        F = np.arange(len(self.f))
        a = np.stack([np.stack([F, F, F], 1), np.broadcast_to([0, 1, 2], (len(F), 3))], -1)
        b = np.stack([np.stack([F, F, F], 1), np.broadcast_to([0, 2, 3], (len(F), 3))], -1)
        quad = self.f[:, 2] != self.f[:, 3]
        c = np.concatenate([a, b[quad]])
        return c, self.f[c[..., 0], c[..., 1]]

    def normals(self):
        if self.normals_override is not None:
            return self.normals_override
        return self.calc_normals()

    def calc_normals(self):
        _, t = self.tris()
        p = self.v[t]
        e = [unit(p[:, (i + 1) % 3] - p[:, i]) for i in range(3)]
        fn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        fn = unit(fn)
        n = np.zeros_like(self.v)
        for i in range(3):
            ang = np.arccos(np.clip(-(e[i] * e[(i + 2) % 3]).sum(1), -1, 1))
            np.add.at(n, t[:, i], fn * ang[:, None])
        return unit(n)


def join(meshes, nb=None):
    V, F, U, W, M, N = [], [], [], [], [], []
    o = 0
    anyn = any(m.normals_override is not None for m in meshes)
    for m in meshes:
        V.append(m.v); F.append(m.f + o); U.append(m.uv); W.append(m.w); M.append(m.mat); o += len(m.v)
        N.append(m.normals())
    r = Mesh(np.concatenate(V), np.concatenate(F), np.concatenate(U), np.concatenate(W), np.concatenate(M))
    if anyn: r.normals_override = np.concatenate(N)
    return r


def _edges(f):
    e = np.stack([f, np.roll(f, -1, 1)], -1).reshape(-1, 2)
    keep = e[:, 0] != e[:, 1]
    return e, keep


def boundary_loops(f):
    """Ordered boundary loops (vertex ids), oriented like the faces."""
    e, keep = _edges(f); e = e[keep]
    s = {(a, b) for a, b in e.tolist()}
    nxt = {}
    for a, b in s:
        if (b, a) not in s: nxt.setdefault(a, []).append(b)
    loops = []
    while nxt:
        st = next(iter(nxt)); loop = [st]; cur = st
        while True:
            l = nxt[cur]; n = l.pop()
            if not l: del nxt[cur]
            if n == st: break
            loop.append(n); cur = n
            if cur not in nxt: break
        loops.append(np.array(loop))
    return sorted(loops, key=lambda l: -len(l))


def subdivide(m, smooth=True):
    """One Catmull-Clark step for pure quad meshes. Coarse vertices keep their index (first N)."""
    f = m.f; nv = len(m.v); nf = len(f)
    e = np.stack([f, np.roll(f, -1, 1)], -1)
    es = np.sort(e.reshape(-1, 2), 1)
    ue, inv, cnt = np.unique(es, axis=0, return_inverse=True, return_counts=True)
    inv = inv.reshape(nf, 4); ne = len(ue)
    fp = sp.csr_matrix((np.full(nf * 4, .25), (np.repeat(np.arange(nf), 4), f.ravel())), (nf, nv))
    mid = sp.csr_matrix((np.full(ne * 2, .5), (np.repeat(np.arange(ne), 2), ue.ravel())), (ne, nv))
    e2f = sp.csr_matrix((np.ones(nf * 4), (inv.ravel(), np.repeat(np.arange(nf), 4))), (ne, nf))
    bnd = cnt != 2
    I = sp.identity(nv, format='csr')
    lin = sp.vstack([I, mid, fp]).tocsr()
    if smooth:
        inner = sp.diags((~bnd).astype(float))
        ep = sp.diags(bnd.astype(float)) @ mid + inner @ (0.5 * mid + 0.25 * (e2f @ fp))
        v2e = sp.csr_matrix((np.ones(ne * 2), (ue.ravel(), np.repeat(np.arange(ne), 2))), (nv, ne))
        v2f = sp.csr_matrix((np.ones(nf * 4), (f.ravel(), np.repeat(np.arange(nf), 4))), (nv, nf))
        n = np.asarray(v2f.sum(1)).ravel(); nE = np.asarray(v2e.sum(1)).ravel()
        vb = np.zeros(nv, bool); vb[ue[bnd].ravel()] = True
        nn = np.maximum(n, 1)
        vin = sp.diags(1 / nn**2) @ (v2f @ fp) + sp.diags(2 / nn / np.maximum(nE, 1)) @ (v2e @ mid) + sp.diags((nn - 3) / nn) @ I
        be = v2e @ sp.diags(bnd.astype(float))
        vbd = 0.75 * I + sp.diags(0.25 / 1.0 * np.ones(nv)) @ (be @ mid * 1.0 - 0.0 * I)
        # boundary rule: 3/4 v + 1/8 (a+b) = 1/2 v + 1/4 (m1+m2)
        vbd = 0.5 * I + 0.25 * (be @ mid)
        nb = np.asarray(be.sum(1)).ravel()
        vb_ok = vb & (nb == 2)
        vp = sp.diags((~vb).astype(float)) @ vin + sp.diags(vb_ok.astype(float)) @ vbd + sp.diags((vb & ~vb_ok).astype(float)) @ I
        S = sp.vstack([vp, ep, fp]).tocsr()
    else:
        S = lin
    c = nv + ne + np.arange(nf)
    E = nv + inv
    nfaces = np.stack([np.stack([f[:, i], E[:, i], c, E[:, i - 1]], 1) for i in range(4)], 1)
    uc = m.uv.mean(1); um = (m.uv + np.roll(m.uv, -1, 1)) / 2
    nuv = np.stack([np.stack([m.uv[:, i], um[:, i], uc, um[:, i - 1]], 1) for i in range(4)], 1)
    # Rotate so that corner order is preserved per child (corner 0 is the original vertex).
    out = Mesh(S @ m.v, nfaces.reshape(-1, 4), nuv.reshape(-1, 4, 2), None if m.w is None else lin @ m.w, np.repeat(m.mat, 4),
               **{k: lin @ a for k, a in m.attrs.items()})
    out.S = S; out.lin = lin
    return out


def adjacency(f, n):
    e, k = _edges(f); e = e[k]
    a = sp.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n))
    a = ((a + a.T) > 0).astype(float)
    return sp.diags(1 / np.maximum(np.asarray(a.sum(1)).ravel(), 1)) @ a


def smooth_attr(f, x, it=5, k=.5):
    A = adjacency(f, len(x))
    for _ in range(it): x = (1 - k) * x + k * (A @ x)
    return x


# --------------------------------------------------------------------------- raster
def raster(uv, tri_vals, size, out=None):
    """uv: (T,3,2) in 0..1 with v up; tri_vals: dict name -> (T,3,C). Returns arrays (H,W,C) and mask."""
    W = H = size
    if out is None: out = {}
    mask = out.setdefault('mask', np.zeros((H, W), bool))
    for k, a in tri_vals.items():
        if k not in out: out[k] = np.zeros((H, W, a.shape[2]), np.float32)
    px = uv * [W, -H] + [0, H]
    lo = np.floor(px.min(1) - .5).astype(int); hi = np.ceil(px.max(1) + .5).astype(int)
    lo = np.clip(lo, 0, W - 1); hi = np.clip(hi, 0, W)
    a, b, c = px[:, 0], px[:, 1], px[:, 2]
    d = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
    for t in np.nonzero(np.abs(d) > 1e-9)[0]:
        x0, y0 = lo[t]; x1, y1 = hi[t]
        if x1 <= x0 or y1 <= y0: continue
        X = np.arange(x0, x1) + .5; Y = (np.arange(y0, y1) + .5)[:, None]
        w1 = ((X - a[t, 0]) * (c[t, 1] - a[t, 1]) - (c[t, 0] - a[t, 0]) * (Y - a[t, 1])) / d[t]
        w2 = ((b[t, 0] - a[t, 0]) * (Y - a[t, 1]) - (X - a[t, 0]) * (b[t, 1] - a[t, 1])) / d[t]
        w0 = 1 - w1 - w2
        e = -1e-4
        ok = (w0 >= e) & (w1 >= e) & (w2 >= e)
        if not ok.any(): continue
        yy, xx = np.nonzero(ok)
        B = np.stack([w0[ok], w1[ok], w2[ok]], 1)
        mask[yy + y0, xx + x0] = True
        for k, v in tri_vals.items():
            out[k][yy + y0, xx + x0] = B @ v[t]
    return out


def dilate(img, mask, px=16):
    from scipy.ndimage import distance_transform_edt
    d, (iy, ix) = distance_transform_edt(~mask, return_indices=True)
    r = img[iy, ix]
    return r


# --------------------------------------------------------------------------- noise
def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.uint32) * np.uint32(374761393) + iy.astype(np.uint32) * np.uint32(668265263)
         + iz.astype(np.uint32) * np.uint32(2147483647) + np.uint32((seed * 1274126177) & 0xffffffff))
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
    return h ^ (h >> np.uint32(16))


def noise3(p, freq=1.0, seed=0):
    """Value-gradient noise in about -1..1; p (...,3)."""
    q = np.asarray(p, np.float32) * np.float32(freq)
    i = np.floor(q).astype(np.int32); f = q - i
    u = f * f * f * (f * (f * 6 - 15) + 10)
    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = _hash(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed)
                gx = (h & np.uint32(1023)).astype(np.float32) / 511.5 - 1
                gy = ((h >> np.uint32(10)) & np.uint32(1023)).astype(np.float32) / 511.5 - 1
                gz = ((h >> np.uint32(20)) & np.uint32(1023)).astype(np.float32) / 511.5 - 1
                g = gx * (f[..., 0] - dx) + gy * (f[..., 1] - dy) + gz * (f[..., 2] - dz)
                w = (u[..., 0] if dx else 1 - u[..., 0]) * (u[..., 1] if dy else 1 - u[..., 1]) * (u[..., 2] if dz else 1 - u[..., 2])
                r = r + g * w
    return r * 1.35


def fbm(p, freq, oct=4, seed=0, gain=.5):
    r = 0; a = 1; s = 0
    for o in range(oct):
        r = r + a * noise3(p, freq * 2**o, seed + o * 17); s += a; a *= gain
    return r / s


def worley(p, freq, seed=0):
    """Distance to nearest feature point (F1), 0..~1, and a random id 0..1."""
    q = np.asarray(p, np.float32) * np.float32(freq)
    i = np.floor(q).astype(np.int32); f = q - i
    best = np.full(q.shape[:-1], 9, np.float32); bid = np.zeros(q.shape[:-1], np.float32)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                h = _hash(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed)
                px = (h & np.uint32(1023)).astype(np.float32) / 1023 + dx - f[..., 0]
                py = ((h >> np.uint32(10)) & np.uint32(1023)).astype(np.float32) / 1023 + dy - f[..., 1]
                pz = ((h >> np.uint32(20)) & np.uint32(1023)).astype(np.float32) / 1023 + dz - f[..., 2]
                d = px * px + py * py + pz * pz
                c = d < best
                best = np.where(c, d, best); bid = np.where(c, (h >> np.uint32(7) & np.uint32(255)).astype(np.float32) / 255, bid)
    return np.sqrt(best), bid


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
