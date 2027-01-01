"""Directional folds added to draped garments: compression rings at joints, stacks at cuffs and hems, tension lines from armpit and crotch."""
import numpy as np
from geom import *
from body import ID
from garments import arm_coord, arm_mask, leg_axis


def crease(ph):   # broad crest, tighter valley
    return np.sqrt(np.sin(ph)**2 + .05) - .62


def apply(levels, d):
    """Displaces along the normals; coarse levels receive a low-passed version, the difference ends up in the normal map."""
    f = levels[-1]; n = f.calc_normals(); d = smooth_attr(f.f, d, 1); k = len(levels)
    for i, l in enumerate(levels):
        e = d if i == k - 1 else smooth_attr(f.f, d, 3 if i == k - 2 else 14)
        l.v = (f.v + n * e[:, None])[:len(l.v)].copy() if i == k - 1 else (f.v + n * e[:, None])[:len(l.v)].copy()
    return levels


def upper_folds(levels, B, k=1., open_y=None, seed=1):
    m = levels[-1]; p = m.attrs['rest']; at = m.attrs; arm = at['arm'][:, 0]; dh, dc, dn = (at[q][:, 0] for q in ('dhem', 'dcuff', 'dneck'))
    nz = lambda f, s: noise3(p, f, seed * 17 + s); brk = lambda f, s: sstep(-.35, .35, nz(f, s)); d = np.zeros(len(p)); right = p[:, 0] < 0
    for s in 'lr':
        q = (arm > .5) & (right == (s == 'r'))
        t, r = arm_coord(B, p, s); a = ID[f'upperarm_{s}'], ID[f'lowerarm_{s}'], ID[f'hand_{s}']
        LU, LL = np.linalg.norm(B.J[a[1]] - B.J[a[0]]), np.linalg.norm(B.J[a[2]] - B.J[a[1]]); th = np.arctan2(r[:, 2], r[:, 0] * (1 if s == 'l' else -1)); u = np.where(t < 1, (t - 1) * LU, (t - 1) * LL)
        fr = .5 + .5 * np.sin(th)
        e = np.exp(-((t - 1.02) / .26)**2) * (.30 + .70 * fr) * brk(13, 1); d += q * e * .0078 * crease(np.pi * u / .040 + .9 * np.cos(th + .6) * 1.6 + 1.5 * nz(9, 2))
        e = sstep(.030, .060, dc) * sstep(.20, .07, dc) * (.5 + .5 * brk(12, 3)); d += q * e * .0070 * crease(np.pi * dc / .030 + 1.5 * np.sin(th * 1 + 1) + 1.9 * nz(11, 4)) * (dc < 1)
        e = sstep(.02, .2, t) * sstep(1.0, .7, t) * brk(9, 5); d += q * e * .0046 * crease(np.pi * (u * .55 + th * .030) / .038 + 1.8 * nz(7, 6))
        e = sstep(1.15, 1.4, t) * sstep(1.95, 1.6, t) * brk(9, 7); d += q * e * .0036 * crease(np.pi * (u * .5 - th * .030) / .036 + 1.8 * nz(8, 8))
        # tension lines fanning out of the armpit
        J = B.J[a[0]]; ap = J + np.array([(-.022 if s == 'l' else .022), -.095, 0]); w = p - ap; rr = np.linalg.norm(w, axis=1); an = np.arctan2(w[:, 1], np.abs(w[:, 2]) + np.abs(w[:, 0]))
        e = sstep(.015, .05, rr) * np.exp(-(rr / .13)**2) * (arm < .5) * (right == (s == 'r')); d += e * .0068 * crease(an * 4.6 + 1.4 * nz(7, 9))
    tor = (arm < .5); x = p[:, 0]; z = p[:, 2]; ang = np.arctan2(x, z)
    e = tor * sstep(.045, .075, dh) * sstep(.23, .08, dh) * (.05 + .95 * brk(8, 11)); d += e * .0046 * crease(np.pi * dh / .064 + 3.6 * nz(6, 12) + 1.3 * np.sin(ang * 2 + .7))
    e = tor * sstep(.10, .2, dh) * sstep(.05, .16, dn) * brk(5, 13); d += e * .0046 * crease(np.pi * (ang * .15 + .25 * p[:, 1] * np.sign(x)) / .060 + 2.2 * nz(4.5, 14))
    d *= sstep(.0, .03, dn) * sstep(.0, .02, np.minimum(dh, dc))
    if open_y is not None: d *= 1 - .85 * np.exp(-(x / .022)**2) * (z > 0) * tor
    return apply(levels, d * k * 2.1)


def trouser_folds(levels, B, k=1., seed=1):
    m = levels[-1]; p = m.attrs['rest']; dh, dt = m.attrs['dhem'][:, 0], m.attrs['dtop'][:, 0]; y = p[:, 1]; x = p[:, 0]; ax = np.abs(x)
    nz = lambda f, s: noise3(p, f, seed * 19 + s); brk = lambda f, s: sstep(-.35, .35, nz(f, s)); yk, yh, hx = B.J[ID['calf_l'], 1], B.J[ID['thigh_l'], 1], B.J[ID['thigh_l'], 0]
    c = np.where((x > 0)[:, None], leg_axis(B, p, 'l'), leg_axis(B, p, 'r')); r = p - c; th = np.arctan2(r[:, 2], r[:, 0] * np.sign(x + 1e-9)); bk = .5 - .5 * np.sin(th); d = np.zeros(len(p))
    e = np.exp(-((y - yk + .005) / .075)**2) * (.28 + .72 * bk) * (.4 + .6 * brk(11, 1)); d += e * .0075 * crease(np.pi * (y - yk) / .036 + 1.2 * np.cos(th) + 1.5 * nz(8, 2))
    e = sstep(.022, .05, dh) * sstep(.26, .06, dh) * (.45 + .55 * brk(10, 3)); d += e * .0088 * crease(np.pi * dh / .040 + 1.5 * np.sin(th * 1 + .7) + 2.0 * nz(8, 4))
    w = np.stack([ax - .015, y - (yh - .085)], 1); rr = np.hypot(w[:, 0], w[:, 1]); an = np.arctan2(w[:, 1], w[:, 0]); e = sstep(.01, .04, rr) * np.exp(-(rr / .15)**2); d += e * .0062 * crease(an * 4.2 + 1.3 * nz(7, 5)) * (.5 + .5 * np.sign(p[:, 2]) * .4 + .3)
    e = sstep(yk + .06, yk + .15, y) * sstep(yh - .02, yh - .10, y) * brk(6, 7); d += e * .0038 * crease(np.pi * (y * .42 + th * .030) / .050 + 2 * nz(5, 8))
    e = sstep(yk - .05, yk - .12, y) * sstep(.15, .2, dh) * brk(7, 9); d += e * .0035 * crease(np.pi * (y * .45 - th * .030) / .046 + 2 * nz(6, 10))
    d *= sstep(.040, .075, dt) * sstep(.0, .022, dh)
    return apply(levels, d * k * 1.9)


# --------------------------------------------------------------- sewing lines as smooth distance fields on the rest shape
def seam_upper(B, arm_seam=True):
    def f(c):
        p = c['at']['rest']; n = c['n']; arm = c['at']['arm'][..., 0]; dn = c['at']['dneck'][..., 0]; d = np.full(p.shape[:2], 9., np.float32); x = np.abs(p[..., 0])
        J = B.J[ID['upperarm_l']]; N = unit(np.array([1, -.10, 0.])); nn = np.abs(n[..., 0]) * 1.; g = np.sqrt(np.maximum(1 - nn**2, .12))
        s = (np.stack([x, p[..., 1], p[..., 2]], -1) - J - [.004, 0, 0]) @ N
        if arm_seam: d = np.where(p[..., 1] > J[1] - .115, np.minimum(d, np.abs(s) / g), d)
        gz = np.sqrt(np.maximum(1 - n[..., 2]**2, .05)); d = np.where(arm < .5, np.minimum(d, np.abs(p[..., 2] - .012) / gz + 9 * (p[..., 1] > J[1] - .10) + 9 * (x < .08)), d)
        q = p.reshape(-1, 3)
        for sd in 'lr':
            t, r = arm_coord(B, q, sd); t = t.reshape(d.shape); r = r.reshape(p.shape); sg = 1 if sd == 'l' else -1
            d = np.where((arm > .5) & (p[..., 0] * sg > 0) & (r[..., 0] * sg < 0), np.minimum(d, np.abs(r[..., 2]) / gz), d)
        return d
    return f


def seam_trousers(B):
    def f(c):
        p = c['at']['rest']; n = c['n']; q = p.reshape(-1, 3); ax = np.where(q[:, :1] > 0, leg_axis(B, q, 'l'), leg_axis(B, q, 'r')).reshape(p.shape); gz = np.sqrt(np.maximum(1 - n[..., 2]**2, .05))
        d = np.abs(p[..., 2] - ax[..., 2] * .8 - .006) / gz; yh = B.J[ID['thigh_l'], 1]
        gx = np.sqrt(np.maximum(1 - n[..., 0]**2, .05)); return np.minimum(d, np.abs(p[..., 0]) / gx + 9 * (p[..., 1] < yh - .09))
    return f
