"""Parametric lofted footwear (own design, no brand): sneaker, boot, leather shoe."""
import numpy as np
from geom import *
from body import ID, NAMES


def _interp(x, xs, ys):
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(xs, ys)(np.clip(x, xs[0], xs[-1]))


def grid_mesh(P, wrap=False):
    n, k = P.shape[:2]; I = np.arange(n * k).reshape(n, k)
    J = np.roll(I, -1, 1) if wrap else I[:, 1:]
    A = I if wrap else I[:, :-1]
    f = np.stack([A[:-1], J[:-1], J[1:], A[1:]], -1).reshape(-1, 4)
    return P.reshape(-1, 3), f


_fs = {}


def foot_surface(B, side):
    from garments import tights, BodySurface
    if (id(B), side) not in _fs:
        t = tights(B); c = t.v[t.f].mean(1); sg = 1 if side == 'l' else -1
        o = BodySurface.__new__(BodySurface)
        m = subdivide(t.select((c[:, 1] < .2) & (c[:, 0] * sg > 0))[0])
        from scipy.spatial import cKDTree
        o.v = m.v; o.n = m.calc_normals(); o.t = cKDTree(o.v); _fs[id(B), side] = o
    return _fs[id(B), side]


def shoe(B, side='l', kind='sneaker', ns=30, nt=17, laces=True):
    """Returns Mesh with mat ids 0 upper, 1 sole, 2 lace, 3 sock and attrs sh=(s, theta/pi)."""
    sg = 1 if side == 'l' else -1
    ft = B.v[B.base.groups['body']]
    q = ft[(ft[:, 1] < .10 + B.sole) & (ft[:, 0] * sg > 0)]
    z0, z1 = q[:, 2].min() - .010, q[:, 2].max() + .013
    L = z1 - z0; cx = B.J[ID[f'foot_{side}'], 0] * sg
    ball = q[(q[:, 2] > z0 + .6 * L) & (q[:, 2] < z0 + .72 * L)]
    wb = (ball[:, 0].max() - ball[:, 0].min()) / 2; cb = (ball[:, 0] * sg).mean() * .5 + .5 * ((ball[:, 0] * sg).max() + (ball[:, 0] * sg).min()) / 1
    cb = ((ball[:, 0] * sg).max() + (ball[:, 0] * sg).min()) / 2
    k = wb / .046 * 1.0
    u = np.linspace(0, 1, ns); s = .5 - .5 * np.cos(np.pi * (u * .92 + .04)); s = (s - s[0]) / (s[-1] - s[0])
    slim = .9 if kind == 'leather' else 1
    hwl = _interp(s, [0, .03, .10, .25, .45, .66, .80, .92, .98, 1], np.array([.006, .022, .0325, .035, .040, .0505, .0485, .034, .016, .003]) * k * slim)
    hwm = _interp(s, [0, .03, .10, .25, .45, .66, .80, .92, .98, 1], np.array([.006, .022, .032, .033, .032, .0475, .046, .032, .016, .003]) * k * slim)
    cen = _interp(s, [0, .3, .66, 1], [cx - .001, cx - .001, cb, cb - .004])
    top = {'sneaker': [.030, .060, .074, .070, .082, .088, .068, .050, .042, .030, .004],
           'boot': [.030, .070, .100, .108, .114, .104, .074, .053, .045, .033, .004],
           'leather': [.030, .057, .069, .064, .076, .082, .060, .043, .035, .025, .004]}[kind]
    H = _interp(s, [0, .025, .08, .2, .32, .42, .55, .68, .82, .94, 1], top)
    sole_t = B.sole + np.interp(s, [0, .35, .7, 1], [.007, .004, -.002, -.002]) * (1 if kind != 'leather' else .6)
    spring = .014 * sstep(.72, 1.02, s)**1.5 + .004 * sstep(.08, 0, s)
    z = z0 + s * L
    th = np.linspace(0, np.pi, nt)
    # upper
    P = np.zeros((ns, nt, 3)); A = np.zeros((ns, nt, 2))
    pw = np.interp(s, [0, .3, .55, .8, 1], [.55, .6, .8, .75, .8])[:, None]
    cs = np.cos(th)[None]; sn = np.sin(th)[None]
    xx = np.sign(cs) * np.abs(cs)**.75 * np.where(cs > 0, hwl[:, None], hwm[:, None])
    yy = H[:, None] * np.abs(sn)**pw
    # foot opening
    cz = z0 + .225 * L; ex = (xx / (.031 * k))**2 + ((z[:, None] - cz) / (.155 * L))**2
    if kind == 'boot': ex = (xx / (.036 * k))**2 + ((z[:, None] - cz) / (.15 * L))**2
    inside = sstep(1.08, .80, ex) * (sn > .3)
    rim = np.exp(-((ex - 1.18) / .16)**2) * (sn > .3)
    yy = yy - inside * .032 + rim * .0035
    # lace valley / tongue
    tz = (s[:, None] - .40) / .32; ton = sstep(0, .1, tz) * sstep(1, .9, tz)
    if kind != 'leather': yy = yy - ton * .0022 * sstep(.016, .012, np.abs(xx - .001))
    P[..., 0] = (cen[:, None] + xx) * sg; P[..., 1] = sole_t[:, None] + spring[:, None] + yy; P[..., 2] = z[:, None]
    A[..., 0] = s[:, None]; A[..., 1] = th[None] / np.pi
    S = foot_surface(B, side); Q = S.push(P.reshape(-1, 3), .0055).reshape(P.shape)
    k_ = (1 - sstep(1.25, 1.0, ex))[..., None] * np.clip(np.minimum(np.arange(nt), np.arange(nt)[::-1]) / 2, 0, 1)[None, :, None]
    k_ = k_ * np.clip(np.minimum(np.arange(ns), np.arange(ns)[::-1]) / 3, 0, 1)[:, None, None]
    D = (Q - P) * k_
    for _ in range(2): D[1:-1, 1:-1] = np.maximum(np.abs(D[1:-1, 1:-1]), 0) * np.sign(D[1:-1, 1:-1]) * .5 + .125 * (D[:-2, 1:-1] + D[2:, 1:-1] + D[1:-1, :-2] + D[1:-1, 2:])
    P = P + D
    v, f = grid_mesh(P)
    I0 = np.arange(nt); hq = nt // 2; f = np.concatenate([f, np.stack([I0[1:hq + 1], I0[:hq], I0[::-1][:hq], I0[::-1][1:hq + 1]], 1)])
    arc = np.cumsum(np.r_[0, np.linalg.norm(np.diff(P[ns // 2], axis=0), axis=1)])
    Ug = np.stack([np.broadcast_to(arc[None], (ns, nt)), np.broadcast_to((z - z0)[:, None], (ns, nt))], -1).reshape(-1, 2)
    if sg < 0: pass
    parts = [Mesh(v, f, Ug[f], sh=A.reshape(-1, 2), mat=np.zeros(len(f)))]
    # sole: closed outline, several rows
    out = np.concatenate([np.stack([cen + hwl, z], 1), np.stack([cen - hwm, z], 1)[::-1]])
    so = np.concatenate([s, s[::-1]]); st = np.concatenate([sole_t, sole_t[::-1]]); sp_ = np.concatenate([spring, spring[::-1]])
    nrm = unit(np.stack([np.roll(out[:, 1], -1) - np.roll(out[:, 1], 1), -(np.roll(out[:, 0], -1) - np.roll(out[:, 0], 1))], 1))
    if ((out - out.mean(0)) * nrm).sum() < 0: nrm = -nrm
    for _ in range(2): nrm = unit(nrm + np.roll(nrm, 1, 0) + np.roll(nrm, -1, 0))
    fl = .0045 if kind == 'sneaker' else .0035
    prof = [(1.0, -.003, .003), (1.0, fl * .5, .0015), (.9, fl, 0), (.5, fl * .85, 0), (.16, fl * 1.05, 0), (.0, fl * .2, .0004), (.0, -.008, .0)]
    R = np.zeros((len(prof), len(out), 3)); SA = np.zeros((len(prof), len(out), 2)); UU = np.zeros((len(prof), len(out), 2))
    al = np.r_[0, np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))]
    for i, (h, o, dy) in enumerate(prof):
        p = out + nrm * o
        R[i, :, 0] = p[:, 0] * sg; R[i, :, 2] = p[:, 1]; R[i, :, 1] = st * h + dy + sp_
        SA[i, :, 0] = so; SA[i, :, 1] = h; UU[i, :, 0] = al; UU[i, :, 1] = i * .006
    v, f = grid_mesh(R, wrap=True)
    uu = UU.reshape(-1, 2)[f]; w = uu[:, :, 0].max(1) - uu[:, :, 0].min(1) > .1
    uu[w] = np.where(uu[w][:, :, :1] < .1, uu[w] + [al[-1] + .004, 0], uu[w])
    parts.append(Mesh(v, f, uu, sh=SA.reshape(-1, 2), mat=np.ones(len(f))))
    # bottom fill between lateral and medial outline
    n = ns; bot = R[-1]; I = np.arange(n); 
    v2 = bot; f2 = np.stack([I[:-1], I[1:], 2 * n - 2 - I[:-1], 2 * n - 1 - I[:-1]], 1)
    uv2 = np.stack([v2[:, 0] * sg - cx + .05, v2[:, 2] - z0], 1)[f2]
    parts.append(Mesh(v2, f2, uv2, sh=np.stack([so, np.full(2 * n, -1.)], 1), mat=np.ones(len(f2))))
    # laces
    if laces and kind != 'leather':
        from scipy.interpolate import RegularGridInterpolator
        ip = RegularGridInterpolator((s, th), P, bounds_error=False, fill_value=None)
        for i, sl in enumerate(np.linspace(.455, .665, 5)):
            tt = np.linspace(np.pi / 2 - .62, np.pi / 2 + .62, 9)
            c = ip(np.stack([np.full(9, sl) + .010 * np.linspace(-1, 1, 9) * (1 if i % 2 else -1), tt], 1))
            c[:, 1] += .0022 + .0010 * np.sin(np.linspace(0, np.pi, 9)); c[[0, -1], 1] -= .003
            tan = unit(np.gradient(c, axis=0)); nn = unit(np.cross(tan, [0, 0, 1]) * (-sg)); nn[nn[:, 1] < 0] *= -1; bb = np.cross(tan, nn)
            a = np.linspace(0, 2 * np.pi, 6, endpoint=False)
            G = c[:, None] + .0016 * np.sin(a)[None, :, None] * nn[:, None] + .0034 * np.cos(a)[None, :, None] * bb[:, None]
            v, f = grid_mesh(G, wrap=True)
            uu = np.stack([np.broadcast_to((np.arange(6) * .003)[None], (9, 6)), np.broadcast_to((np.arange(9) * .006)[:, None] + i * .06, (9, 6))], -1).reshape(-1, 2)[f]
            parts.append(Mesh(v, f, uu, sh=np.zeros((len(v), 2)), mat=np.full(len(f), 2)))
    o = 0; V = []; F = []; U = []; M = []; SH = []
    for p in parts:
        V.append(p.v); F.append(p.f + o); U.append(p.uv); M.append(p.mat); SH.append(p.attrs['sh']); o += len(p.v)
    m = Mesh(np.concatenate(V), np.concatenate(F), np.concatenate(U), None, np.concatenate(M).astype(int), sh=np.concatenate(SH))
    # consistent outward orientation per part
    o = 0; fo = 0
    for p in parts:
        fr = slice(fo, fo + len(p.f)); q = m.f[fr]; c = m.v[q].mean(1)
        nn = np.cross(m.v[q[:, 1]] - m.v[q[:, 0]], m.v[q[:, 3]] - m.v[q[:, 0]])
        ref = np.array([0, 1., 0]) if p.mat[0] in (0,) else None
        if p.mat[0] == 2: cc = m.v[q].reshape(-1, 3); ref_d = (c - np.array([cx * sg, -.1, 0])); sc = (nn * ref_d).sum()
        elif ref is not None: sc = (nn * (c - np.array([cen.mean() * sg, .02, z.mean()]))).sum()
        elif (p.attrs['sh'][:, 1] == -1).all(): sc = -(nn[:, 1]).sum()
        else: sc = (nn * ((c - np.array([cen.mean() * sg, 0, z.mean()])) * [1, 0, 1])).sum()
        if sc < 0: m.f[fr] = q[:, ::-1]; m.uv[fr] = m.uv[fr][:, ::-1]
        fo += len(p.f)
    # laces: orientation per tube from radial test
    bz = B.J[ID[f'ball_{side}'], 2]; t = sstep(bz - .03, bz + .03, m.v[:, 2])
    W = np.zeros((len(m.v), len(NAMES))); W[:, ID[f'foot_{side}']] = 1 - t; W[:, ID[f'ball_{side}']] = t
    m.w = W
    return m


def sock(B, side):
    from garments import tights
    t = tights(B); c = t.v[t.f].mean(1); sg = 1 if side == 'l' else -1
    a = B.J[ID[f'foot_{side}'], 1]
    m = t.select((c[:, 1] > a - .028) & (c[:, 1] < a + .15) & (c[:, 0] * sg > 0) & (c[:, 2] < .050) & (c[:, 2] > -.06 - .6 * (c[:, 1] - a + .028)))[0]
    m.v = m.v + m.calc_normals() * .0015
    n = len(m.f); cy = m.v - m.v.mean(0)
    uu = np.stack([(np.arctan2(cy[:, 0], cy[:, 2]) * .035), m.v[:, 1]], 1)
    m.uv = uu[m.f]; w = np.ptp(m.uv[:, :, 0], axis=1) > .1
    m.uv[w] = np.where(m.uv[w][:, :, :1] < 0, m.uv[w] + [.2199, 0], m.uv[w])
    m.mat = np.full(n, 3); m.attrs = dict(sh=np.zeros((len(m.v), 2)))
    return m
