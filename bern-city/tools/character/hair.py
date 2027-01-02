"""Hair cards grown on the scalp, hair strand textures, lashes and brows cards."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from geom import *
from body import ID, NAMES
import skin


def strand_texture(size=512, seed=3, color=(.5, .5, .5), grey=0., contrast=1.):
    """8 card tiles side by side (u), root at v=1 (top of the image), tip at v=0. RGBA. Left 7 tiles strands, last tile lashes."""
    S = 3 if size <= 1024 else 2; W = size * S; rng = np.random.default_rng(seed)
    A = Image.new('L', (W, W), 0); C = Image.new('RGB', (W, W), tuple(int(255 * c * .8) for c in color))
    da, dc = ImageDraw.Draw(A), ImageDraw.Draw(C); tw = W // 8; c0 = np.array(color); um = tw / 100
    for t in range(7):
        x0 = t * tw; clumps = [9, 8, 8, 7, 7, 5, 4][t]; cx = (np.arange(clumps) + .5 + rng.normal(0, .15, clumps)) / clumps; cl_L = rng.uniform(.72, 1.0, clumps) * (1 - .22 * np.abs(cx - .5) * 2)
        cb = rng.uniform(1 - .07 * contrast, 1 + .08 * contrast, clumps); cd = rng.normal(0, .05, clumps)
        order = []
        for j in range(clumps): order += [j] * [30, 28, 24, 20, 14, 10, 7][t]
        rng.shuffle(order)
        for j in order:
            o = rng.normal(0, .46) / clumps; edge = min(1, 1.9 * (1 - 2 * abs(np.clip(cx[j] + o, .02, .98) - .5)) + .30); L = cl_L[j] * rng.uniform(.62, 1.0) * edge; n = 22; tt = np.linspace(0, 1, n)
            xs = cx[j] + o * (1 - .72 * tt**1.6) + cd[j] * tt**2 + .012 * np.sin(tt * 4 + rng.uniform(0, 6)) * tt; xs = x0 + np.clip(xs, .03, .97) * tw; ys = tt * L * W
            g = rng.random() < grey; c = np.clip((np.array([.47, .46, .445]) * rng.uniform(.8, 1.15) if g else c0) * cb[j] * rng.uniform(.84, 1.17) * np.array([1 + rng.normal(0, .03), 1, 1 + rng.normal(0, .03)]), 0, 1)
            wd = rng.uniform(.9, 1.7) * um; tip = rng.uniform(1.05, 1.35)
            for i in range(n - 1):
                w = max(1, int(round(wd * (1 - .7 * tt[i]**2)))); q = [(xs[i], ys[i]), (xs[i + 1], ys[i + 1])]
                da.line(q, fill=255, width=w); sh = 1 - .24 * contrast + .24 * contrast * min(1, tt[i] * 2.2) + (tip - 1) * tt[i]; dc.line(q, fill=tuple(int(255 * v) for v in np.clip(c * sh, 0, 1)), width=w + 1)
    # lash tile: separate curved tapering hairs
    x0 = 7 * tw
    for k in range(13):
        x = x0 + (k + .5) / 13 * tw; L = rng.uniform(.6, .95); lean = rng.normal(0, .04) * tw
        for i in range(24):
            a, b_ = i / 24 * L, (i + 1) / 24 * L; w = max(1, int(round(tw * .055 * (1 - (i / 24)**1.5))))
            da.line([(x + lean * a, a * W), (x + lean * b_, b_ * W)], fill=255, width=w)
            dc.line([(x + lean * a, a * W), (x + lean * b_, b_ * W)], fill=(14, 10, 8), width=w + 6)
    A = A.resize((size, size), Image.LANCZOS); C = C.resize((size, size), Image.LANCZOS)
    a = np.asarray(A, np.float32) / 255; a = np.clip(a * 1.25, 0, 1)
    return np.dstack([np.asarray(C), (a * 255).astype(np.uint8)])


class Scalp:
    def __init__(self, B, look, faces):
        b = B.base; self.B = B; self.look = look
        self.m = Mesh(B.v, b.f[faces], b.vt[b.fuv[faces]], B.W)
        self.n = self.m.calc_normals(); _, self.t = self.m.tris()
        self.P = B.v[self.t]; self.N = self.n[self.t]
        self.area = np.linalg.norm(np.cross(self.P[:, 1] - self.P[:, 0], self.P[:, 2] - self.P[:, 0]), axis=1) / 2
        self.reg = skin.hair_region(B, self.P.mean(1), look)
        # smooth ellipsoid-like normals of the skull for shading and flow
        from scipy.spatial import cKDTree
        q = self.P.mean(1); k = self.reg > .3
        self.center = np.array([0, np.percentile(q[k][:, 1], 30), q[k][:, 2].mean()]) if k.any() else B.J[ID['head']]
        self.surf = None

    def roots(self, n, rng, thr=.35, weight=None):
        w = self.area * (self.reg > .02); w = w / w.sum()
        # stratified: Poisson-like by elimination
        N = n * 6; T = rng.choice(len(w), N, p=w); r = rng.random((N, 2)); fl = r.sum(1) > 1; r[fl] = 1 - r[fl]
        bc = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1)
        p = (self.P[T] * bc[:, :, None]).sum(1); nn = unit((self.N[T] * bc[:, :, None]).sum(1))
        g = skin.hair_region(self.B, p, self.look); ok = g > thr
        p, nn = p[ok], nn[ok]
        if weight is not None: pass
        from scipy.spatial import cKDTree
        R = np.sqrt(self.area[self.reg > thr].sum() / max(n, 1)) * .80
        t = cKDTree(p); alive = np.ones(len(p), bool); keep = []
        for i in range(len(p)):
            if not alive[i]: continue
            keep.append(i)
            for j in t.query_ball_point(p[i], R): alive[j] = False
        return p[keep], nn[keep]


def grow(B, look, faces, style, n=900, seed=1, width=.010, collide=None):
    """Returns a card mesh. style: dict(length(p)->m, flow(p,n)->dir, lift, gravity, seg, curl, part)."""
    rng = np.random.default_rng(seed); S = Scalp(B, look, faces)
    p, nn = S.roots(n, rng, style.get('thr', .35))
    e = (B.J[ID['eye_l']] + B.J[ID['eye_r']]) / 2
    rel = p - e
    L = style['length'](rel, rng); D = unit(style['flow'](rel, nn, rng)); seg = style.get('seg', 3)
    lift = style.get('lift', .5); grav = style.get('gravity', 0.); curl = style.get('curl', 0.); gap0 = style.get('gap', .003)
    d = D - nn * (D * nn).sum(1, keepdims=True); lf = lift(rel, rng)[:, None] if callable(lift) else lift
    d = unit(unit(d) * (1 - lf) + nn * lf)
    surf = collide
    pts = [p - nn * .002]; cur = p.copy(); layer = rng.uniform(0, 1, len(p)) * style.get('layers', .008) + gap0
    for k in range(seg):
        st = (L / seg)[:, None]
        g = np.array([0, -1., 0]) * grav + (style['pull'](cur - e, nn) if 'pull' in style else 0)
        d = unit(d + g * (k + 1) / seg + rng.normal(0, curl, d.shape))
        cur = cur + d * st
        if surf is not None:
            c2 = surf.push(cur, np.minimum(layer, .35 * L * (k + 1) / seg + .002), 3)
            if 'cling' in style:    # long hair: lies on the skull until the surface turns vertical, then hangs by its own weight
                _, ii = surf.t.query(c2); nr = surf.n[ii]; off = ((c2 - surf.v[ii]) * nr).sum(1); hold = sstep(-.25, .25, nr[:, 1]) * (off > layer) * (off < .09)
                c2 = c2 - nr * (np.maximum(off - layer, 0) * hold * style['cling'])[:, None]
                free = 1 - sstep(.0, .5, nr[:, 1]); v = c2 - pts[-1]; down = np.array([0, -1., 0]); v = v * (1 - .75 * free[:, None]) + down * (np.linalg.norm(v, axis=1) * .75 * free)[:, None]; c2 = surf.push(pts[-1] + unit(v) * st, layer, 3)
            d = unit(unit(c2 - pts[-1]) if 'cling' in style else .4 * d + .6 * unit(c2 - pts[-1])); cur = c2
        pts.append(cur.copy())
    C = np.stack(pts, 1)                       # (n, seg+1, 3)
    T = unit(np.gradient(C, axis=1))
    N0 = np.repeat(nn[:, None], seg + 1, 1)
    if surf is not None:
        dd, ii = surf.t.query(C.reshape(-1, 3), k=1); N0 = .5 * N0 + .5 * surf.n[ii].reshape(C.shape)
    side = unit(np.cross(T, unit(N0))); roll = rng.normal(0, style.get('roll', .35), len(p))[:, None, None]
    face = np.cross(side, T); side = unit(side * np.cos(roll) + face * np.sin(roll))
    wt = np.interp(np.linspace(0, 1, seg + 1), [0, .3, .8, 1], style.get('taper', [.8, 1.1, .9, .5]))[None, :, None]
    w = (width * rng.uniform(.75, 1.25, len(p)) * (style['wide'](rel) if 'wide' in style else 1))[:, None, None] * wt
    a, b_ = C - side * w / 2, C + side * w / 2
    V = np.stack([a, b_], 2).reshape(-1, 3); k1 = seg + 1
    i0 = (np.arange(len(p)) * k1 * 2)[:, None] + np.arange(seg)[None] * 2
    f = np.stack([i0, i0 + 1, i0 + 3, i0 + 2], -1).reshape(-1, 4)
    tile = rng.integers(0, style.get('tiles', 5), len(p)); vs = np.linspace(1, .02, k1)
    fl = rng.random(len(p)) < .5
    u0 = np.where(fl, tile + .94, tile + .06) / 8; u1 = np.where(fl, tile + .06, tile + .94) / 8
    UV = np.zeros((len(p), k1, 2, 2)); UV[..., 0, 0] = u0[:, None]; UV[..., 1, 0] = u1[:, None]; UV[..., 1] = vs[None, :, None]
    uv = UV.reshape(-1, 2)[f]
    # shading normals: skull direction blended with the card, so the mass shades as one volume
    sn = unit(C - S.center)[:, :, None] * .6 + unit(N0)[:, :, None] * .4 + np.stack([-side, side], 2) * style.get('rim', .28)
    W = np.zeros((len(V), len(NAMES)))
    hang = np.clip((B.J[ID['neck_01'], 1] + .02 - V[:, 1]) / .10, 0, 1) * style.get('hang', .0)
    W[:, ID['head']] = 1 - hang; W[:, ID['spine_03']] = hang
    m = Mesh(V, f, uv, W); m.normals_override = unit(sn.reshape(-1, 3))
    return m


def cap(B, look, faces, gap=.0025, tile=.030, grow_out=None, solid=True):
    """Dense under-layer that follows the scalp; uses the densest strand tile so gaps never show skin."""
    b = B.base; m = Mesh(B.v, b.f[faces], None, B.W); c = m.v[m.f]
    n = m.calc_normals(); r = skin.hair_region(B, B.v, look)
    s = m.select((r[m.f].min(1) > .62))[0]   # the soft rim is left to the painted scalp and to single hairs
    nn = s.calc_normals(); g = np.full(len(s.v), gap)
    if grow_out is not None: g = grow_out(s.v - (B.J[ID['eye_l']] + B.J[ID['eye_r']]) / 2)
    rr = skin.hair_region(B, s.v, look)
    s.v = s.v + nn * (g * sstep(.6, 1, rr))[:, None]
    ang = np.arctan2(s.v[:, 0], s.v[:, 2] - B.J[ID['head']][2] - .01); y = s.v[:, 1]
    u = np.stack([np.zeros_like(y), y], 1)
    q = s.f; a = ang[q]; a = np.where(a - a[:, :1] > np.pi, a - 2 * np.pi, np.where(a - a[:, :1] < -np.pi, a + 2 * np.pi, a))
    U = a * .085 / tile; V = (y[q] - y.min()) / .085
    flat = nn[q][..., 1].mean(1) > .62     # around the pole the angle is useless as a coordinate (holes at the crown): flat projection there
    U[flat] = s.v[q][flat][..., 0] / tile; V[flat] = s.v[q][flat][..., 2] / .085
    base = np.floor(U.min(1)); U = np.clip(U - base[:, None], .03, .97); V = 1 - np.abs(V % 2 - 1)   # mirrored: no seam between repeats
    s.uv = np.stack([(U * .8 + .1 + (base[:, None] % 2)) / 8, (.80 + .18 * V) if solid else (.66 + .28 * V)], -1)   # solid: rows near the roots, without gaps
    s.normals_override = nn
    return s


def lashes(B, v=None, up=.0095, low=.0055, n=14):
    """Lash strips along both lid rims, rim curve fitted to the helper geometry (v: morphed vertices)."""
    b = B.base; v = B.v if v is None else v; out = []
    for s in 'lr':
        sg = 1 if s == 'l' else -1; e = B.J[ID[f'eye_{s}']]
        for g, L, d in (('2', up, 1), ('1', low, -1)):
            ids = np.unique(b.f[b.fgrp == f'helper-{s}-eyelashes-{g}'])
            q0 = B.v[ids] - e; dist = np.linalg.norm(q0, axis=1); k = ids[dist < np.percentile(dist, 52)]
            q = v[k] - e; x = q[:, 0] * sg
            X = np.linspace(x.min() + .001, x.max(), n); py = np.poly1d(np.polyfit(x, q[:, 1], 4)); pz = np.poly1d(np.polyfit(x, q[:, 2], 4))
            r = np.stack([X * sg, py(X), pz(X)], 1)
            fw = unit(r * [1, 0, 1] + [0, 0, .004]); o = fw * (.75 if d > 0 else .8) + np.array([0, .10 * d, 0]); o2 = fw * .55 + np.array([0, .75 * d, 0])
            o = o + np.stack([.35 * (X / .014) * sg, 0 * X, 0 * X], 1); env = np.interp(X, [X[0], X[3], X[-3], X[-1]], [.45, .85, 1.1, .8])[:, None]
            a0 = r + e - unit(o) * .0006; a1 = a0 + unit(o) * L * .55 * env; a2 = a1 + unit(o2) * L * .5 * env
            V = np.stack([a0, a1, a2], 1).reshape(-1, 3); i = np.arange(n - 1)[:, None] * 3 + np.arange(2)[None]
            f = np.stack([i, i + 3, i + 4, i + 1], -1).reshape(-1, 4)
            U = (7 + (np.arange(n) / (n - 1) * 3.0 % 1.0)) / 8
            uu = np.zeros((len(f), 4, 2)); rep = np.repeat(np.arange(n - 1), 2); uu[:, 0, 0] = uu[:, 3, 0] = 7 / 8 + .125 * ((rep / (n - 1) * 3) % 1) * .98 + .001
            uu[:, 1, 0] = uu[:, 2, 0] = uu[:, 0, 0] + 3 / (n - 1) / 8 * .98
            vv = np.tile([1, .55], n - 1); uu[:, 0, 1] = uu[:, 1, 1] = vv; uu[:, 2, 1] = uu[:, 3, 1] = np.tile([.55, .05], n - 1)
            uu[:, :, 0] = np.minimum(uu[:, :, 0], .999)
            W = np.zeros((len(V), len(NAMES))); W[:, ID['head']] = 1
            out.append(Mesh(V, f, uu, W))
    m = join(out); m.normals_override = np.tile([0, .5, .85], (len(m.v), 1)); return m
