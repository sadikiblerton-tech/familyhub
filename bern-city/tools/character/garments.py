"""Garments cut from the helper-tights surface of hm08, loosened, draped and finished with hems."""
import numpy as np
from scipy.spatial import cKDTree
from geom import *
from body import ID, NAMES
import cloth, bpy


def tights(B):
    b = B.base; m = b.fgrp == 'helper-tights'
    return Mesh(B.v, b.f[m], b.vt[b.fuv[m]], B.W).select(np.ones(m.sum(), bool))[0]


def arm_coord(B, v, s):
    """Distance along shoulder-elbow-wrist (0 shoulder, 1 elbow, 2 wrist) and radial vector."""
    a, b, c = (B.J[ID[f'{n}_{s}']] for n in ('upperarm', 'lowerarm', 'hand'))
    t1 = (v - a) @ (b - a) / ((b - a) @ (b - a)); t2 = (v - b) @ (c - b) / ((c - b) @ (c - b))
    lower = t2 > 0
    t = np.where(lower, 1 + t2, np.minimum(t1, 1))
    ax = np.where(lower[:, None], b + np.clip(t2, 0, 9)[:, None] * (c - b), a + np.minimum(t1, 1)[:, None] * (b - a))
    return t, v - ax


def leg_axis(B, v, s):
    a, b, c = (B.J[ID[f'{n}_{s}']] for n in ('thigh', 'calf', 'foot'))
    y = v[:, 1]
    k = np.clip((b[1] - y) / (b[1] - c[1]), 0, 1.5)[:, None]; u = np.clip((a[1] - y) / (a[1] - b[1]), -.2, 1)[:, None]
    return np.where(y[:, None] < b[1], b + k * (c - b), a + u * (b - a))


def arm_mask(B, m, s):
    return m.w[:, [ID[x] for x in NAMES if x.startswith(('upperarm', 'lowerarm', 'hand')) and x.endswith('_' + s)]].sum(1)


class BodySurface:
    """Approximate signed distance to the body for push-out."""

    def __init__(self, B, extra=()):
        b = B.base; f = b.f[b.fgrp == 'body']
        m = Mesh(B.v, f).select(np.ones(len(f), bool))[0]
        m = subdivide(m)
        V, N = [m.v], [m.calc_normals()]
        for e in extra:   # an outer layer replaces the body below it
            d, _ = cKDTree(e.v).query(V[0]); k = d > .045; V[0] = V[0][k]; N[0] = N[0][k]
            V.append(e.v); N.append(e.calc_normals())
        self.v = np.concatenate(V); self.n = np.concatenate(N); self.t = cKDTree(self.v); self.extra = list(extra)

    def push(self, v, gap, k=4):
        d, i = self.t.query(v, k=k)
        n = unit(self.n[i].mean(1)); p = self.v[i].mean(1)
        s = ((v - p) * n).sum(1)
        return v + n * np.maximum(gap - s, 0)[:, None]


def relax_boundary(m, loop, it=6, rings=2):
    A = adjacency(m.f, len(m.v))
    act = np.zeros(len(m.v), bool); act[loop] = True
    isb = act.copy()
    for _ in range(rings): act = act | (np.asarray((A @ act.astype(float))).ravel() > 0)
    for l in boundary_loops(m.f):
        if set(l) != set(loop): act[l] = False
    n = len(loop); p = m.v[loop]
    for _ in range(it):
        p = .5 * p + .25 * (np.roll(p, 1, 0) + np.roll(p, -1, 0))
    m.v[loop] = p
    for _ in range(it):
        q = A @ m.v; k = act & ~isb
        m.v[k] = .5 * m.v[k] + .5 * q[k]


def inflate(m, S, gap, smooth=20, keep=None):
    """Moves the garment to `gap` metres off the body and bridges concave areas like tensioned fabric."""
    A = adjacency(m.f, len(m.v))
    b = np.zeros(len(m.v), bool)
    for l in boundary_loops(m.f): b[l] = True
    v = m.v + m.calc_normals() * gap[:, None]
    for i in range(smooth):
        q = A @ v; k = ~b
        v[k] = .5 * v[k] + .5 * q[k]
        v = S.push(v, gap)
    m.v = v


def label_smooth(m, lab, it=3):
    f = m.f; nf = len(f)
    import scipy.sparse as sp
    e = np.sort(np.stack([f, np.roll(f, -1, 1)], -1).reshape(-1, 2), 1)
    _, inv = np.unique(e, axis=0, return_inverse=True)
    M = sp.csr_matrix((np.ones(nf * 4), (np.repeat(np.arange(nf), 4), inv.ravel())))
    FF = M @ M.T
    u = np.unique(lab)
    for _ in range(it):
        votes = np.stack([FF @ (lab == k).astype(float) for k in u], 1)
        lab = u[votes.argmax(1)]
    return lab


def unwrap(m, lab):
    """Blender unwrap with seams along panel borders; result in metres, grain upright. Returns per-corner uv."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new('u'); me.from_pydata(m.v.tolist(), [], m.f.tolist())
    o = bpy.data.objects.new('u', me); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    e2f = {}
    for i, q in enumerate(m.f.tolist()):
        for a, b in zip(q, q[1:] + q[:1]): e2f.setdefault((min(a, b), max(a, b)), []).append(i)
    for e in me.edges:
        fs = e2f.get(tuple(sorted(e.vertices)), [])
        e.use_seam = bool(len(fs) == 2 and lab[fs[0]] != lab[fs[1]])
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0.01)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.zeros(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 4, 2)
    out = np.zeros_like(uv)
    for k in np.unique(lab):
        s = lab == k; U = uv[s]; P = m.v[m.f[s]]
        ed = lambda a: np.linalg.norm(a - np.roll(a, -1, 1), axis=2)
        U = U * (ed(P).sum() / ed(U).sum())
        # Align: regress world "up" gradient in uv
        u = U.reshape(-1, 2); u = u - u.mean(0); y = P.reshape(-1, 3)[:, 1]; y = y - y.mean()
        g = np.linalg.lstsq(u, y, rcond=None)[0]; g = g / np.linalg.norm(g)
        R = np.array([[g[1], g[0]], [-g[0], g[1]]])
        out[s] = (U.reshape(-1, 2) - U.reshape(-1, 2).mean(0)).dot(R).reshape(U.shape)
        # no mirrored panels: check the orientation against the normal
        a = out[s]; ar = ((a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1])).sum()
        if ar < 0: out[s] = a * [-1, 1]
    return out


def turn_hems(fine, loops, depth=.02, thick=.004):
    """Adds an inward turned edge (real material thickness) to boundary loops."""
    v, f, uv, w, mat = [fine.v], [fine.f], [fine.uv], [fine.w], [fine.mat]
    n = fine.calc_normals(); o = len(fine.v)
    A = adjacency(fine.f, len(fine.v))
    inward = unit(A @ fine.v - fine.v)       # points into the garment surface
    corner = {}
    for fi, q in enumerate(fine.f.tolist()):
        for a in range(4): corner.setdefault(q[a], (fi, a))
    bset = set(); [bset.update(l.tolist()) for l in loops]
    for l in loops:
        k = len(l); base = fine.v[l]; N = n[l]
        I = inward[l]; I = unit(I - N * (I * N).sum(1, keepdims=True))
        for _ in range(3): I = unit(I + np.roll(I, 1, 0) + np.roll(I, -1, 0)); N = unit(N * 2 + np.roll(N, 1, 0) + np.roll(N, -1, 0))
        r1 = base - N * thick * .5 - I * thick * .35
        r2 = base - N * thick + I * thick * .2
        r3 = base - N * thick * 1.15 + I * depth
        rows = [l, np.arange(k) + o, np.arange(k) + o + k, np.arange(k) + o + 2 * k]
        v += [r1, r2, r3]; w += [fine.w[l]] * 3; o += 3 * k
        U = np.array([fine.uv[corner[a]] for a in l.tolist()])
        for j in range(3):
            a, b = rows[j], rows[j + 1]
            q = np.stack([np.roll(a, -1), a, b, np.roll(b, -1)], 1)
            f.append(q); uv.append(np.stack([np.roll(U, -1, 0), U, U, np.roll(U, -1, 0)], 1)); mat.append(np.full(k, fine.mat[0]))
    return Mesh(np.concatenate(v), np.concatenate(f), np.concatenate(uv), np.concatenate(w), np.concatenate(mat))


def upper(B, S, hem=.90, sleeve=1.93, gap_body=.018, gap_arm=.022, grow=(.015, .075), open_y=None, spread=.11, collar=0., collar_lean=.12, rib=.055, cuff_rib=.05, rib_gap=.007,
          neck_drop=.012, neck_tilt=.55, sub=2, frames=40, sim=True, stiff=20, bend=3, straight=.75, loose_hem=False, loose_cuff=False, waist=0.):
    """Jacket, shirt, pullover or T-shirt. Returns dict(L0, fine, loops, labels)."""
    t = tights(B); c = t.v[t.f].mean(1)
    al, ar = arm_mask(B, t, 'l'), arm_mask(B, t, 'r')
    isl, isr = al[t.f].mean(1) > .5, ar[t.f].mean(1) > .5
    sl, sr = arm_coord(B, c, 'l')[0], arm_coord(B, c, 'r')[0]
    neck = B.J[ID['neck_01']]; ny = neck[1] - neck_drop
    keep = (c[:, 1] > hem) | isl | isr
    keep &= ~(isl & (sl > sleeve)) & ~(isr & (sr > sleeve))
    keep &= (c[:, 1] - ny) + (c[:, 2] - neck[2]) * neck_tilt < 0
    m, ids = t.select(keep)
    loops = {}
    for l in boundary_loops(m.f):
        p = m.v[l].mean(0)
        if len(l) < 8: continue
        if abs(p[0]) > .1:
            s = 'l' if p[0] > 0 else 'r'; loops['cuff_' + s] = l
            tt, r = arm_coord(B, m.v[l], s)
            a, b, h = (B.J[ID[f'{n}_{s}']] for n in ('upperarm', 'lowerarm', 'hand'))
            d = (h - b) if sleeve > 1 else (b - a)
            m.v[l] += ((sleeve - tt)[:, None]) * d
        elif p[1] < hem + .1: loops['hem'] = l; m.v[l, 1] = hem
        else:
            loops['neck'] = l; q = m.v[l]; m.v[l, 1] = ny - (q[:, 2] - neck[2]) * neck_tilt
    for l in loops.values(): relax_boundary(m, l)
    m.v[loops['hem'], 1] = hem
    # ---- clearance
    al, ar = arm_mask(B, m, 'l'), arm_mask(B, m, 'r'); arm = np.clip(al + ar, 0, 1)
    tl, tr = arm_coord(B, m.v, 'l')[0], arm_coord(B, m.v, 'r')[0]
    ta = np.where(al > .5, tl, np.where(ar > .5, tr, 0))
    y = m.v[:, 1]
    gap = gap_body * (1 - arm) + gap_arm * arm
    LA = np.linalg.norm(B.J[ID['hand_l']] - B.J[ID['lowerarm_l']])
    dcuff = np.where(arm > .5, (sleeve - ta) * LA, 9)
    dhem = np.where(arm < .5, y - hem, 9)
    if not loose_hem: gap = np.where(dhem < 9, rib_gap + (gap - rib_gap) * sstep(rib * .6, rib * 1.9, dhem), gap)
    if not loose_cuff: gap = np.where(dcuff < 9, rib_gap * .8 + (gap - rib_gap * .8) * sstep(cuff_rib * .6, cuff_rib * 2, dcuff), gap)
    dn = (ny - (m.v[:, 2] - neck[2]) * neck_tilt) - y
    gap = np.minimum(gap, .006 + .14 * np.maximum(dn, 0))
    gap *= 1 - .25 * np.exp(-((m.v[:, 1] - (B.J[ID['upperarm_l']][1] - .12)) / .05)**2) * (np.abs(np.abs(m.v[:, 0]) - .19) < .05)
    inflate(m, S, gap)
    if straight > 0:   # fabric hangs straight down from chest and shoulder blades
        ych = B.J[ID['spine_03']][1] + .06; tor = arm < .5
        zc = .02
        ang = np.arctan2(m.v[:, 0], m.v[:, 2] - zc); rad = np.hypot(m.v[:, 0], m.v[:, 2] - zc)
        nb = 48; prof = np.zeros(nb); bi = ((ang / (2 * np.pi)) % 1 * nb).astype(int) % nb
        sel = tor & (np.abs(y - ych) < .07)
        np.maximum.at(prof, bi[sel], rad[sel])
        for _ in range(3): prof = np.where(prof == 0, np.maximum(np.roll(prof, 1), np.roll(prof, -1)), prof)
        for _ in range(3): prof = (np.roll(prof, 1) + 2 * prof + np.roll(prof, -1)) / 4
        want = prof[bi] * straight + rad * (1 - straight)
        k = np.where(tor, sstep(ych, ych - .12, y), 0)
        if not loose_hem: k = k * sstep(rib * .7, rib * 1.9, dhem)
        nr = rad + np.maximum(want - rad, 0) * k - waist * k * np.exp(-((y - B.J[ID['spine_01']][1]) / .07)**2)
        m.v[:, 0] *= nr / rad; m.v[:, 2] = zc + (m.v[:, 2] - zc) * nr / rad
        m.v = smooth_positions(m, 4)
    # ---- front opening and collar
    pinned = np.zeros(len(m.v))
    L = loops['neck']
    if open_y is not None:
        cf = np.nonzero((np.abs(m.v[:, 0]) < 1e-3) & (m.v[:, 2] > neck[2]) & (m.v[:, 1] > open_y))[0]
        nv = len(m.v); dup = {int(a): nv + i for i, a in enumerate(cf)}
        right = m.v[m.f][:, :, 0].mean(1) < 0
        f = m.f.copy()
        for a, b in dup.items(): f[right] = np.where(f[right] == a, b, f[right])
        m.v = np.concatenate([m.v, m.v[cf]]); m.w = np.concatenate([m.w, m.w[cf]]); m.f = f
        pinned = np.concatenate([pinned, pinned[cf]])
        top = ny - (m.v[cf, 2] - neck[2]).max() * neck_tilt
        k = np.clip((m.v[:, 1] - open_y) / (top - open_y), 0, 1.3)
        sg = np.sign(np.where(np.arange(len(m.v)) >= nv, -1, m.v[:, 0] + 1e-9)); sg[cf] = 1
        front = (m.v[:, 2] > neck[2]) & (np.concatenate([arm, arm[cf]]) < .5)
        x = np.abs(m.v[:, 0]); push = spread * .5 * k**1.1 * np.exp(-(x / .075)**1.5)
        m.v[:, 0] += sg * push * front
        m.v = np.where(front[:, None] & (k > 0)[:, None], S.push(m.v, np.full(len(m.v), .012)), m.v)
        loops = {}
        for l in boundary_loops(m.f):
            p = m.v[l].mean(0)
            if len(l) < 8: continue
            if abs(p[0]) > .1: loops['cuff_' + ('l' if p[0] > 0 else 'r')] = l
            elif p[1] < hem + .1: loops['hem'] = l
            else: loops['neck'] = l
        L = loops['neck']
        pinned = np.maximum(pinned, sstep(0, .25, k) * np.exp(-(x / .1)**2) * front)
    ncol = 0
    if collar > 0:
        # open strip along the neckline without the vertical zip edges
        yy = m.v[L]; isneck = np.abs(yy[:, 1] - (ny - (yy[:, 2] - neck[2]) * neck_tilt)) < .03
        if open_y is not None:
            isneck &= ~((np.abs(yy[:, 0]) < spread * .5 + .02) & (yy[:, 2] > neck[2] + .03) & (yy[:, 1] < (yy[isneck, 1].min() if isneck.any() else 0) - .002))
            st = [i for i in range(len(L)) if isneck[i] and not isneck[i - 1]]
            i0 = st[0]; order = [L[(i0 + j) % len(L)] for j in range(len(L))]
            strip = []
            for a in order:
                if isneck[list(L).index(a)]: strip.append(a)
                else: break
        else: strip = list(L) + [L[0]]
        strip = np.array(strip)[::-1]
        rows = [strip]; rr = 3
        P = m.v[strip]; cen = np.array([0, neck[1], neck[2] - .005])
        out = P - cen; out[:, 1] = 0; out = unit(out)
        up = unit(np.array([0, 1, .28]))
        for j in range(1, rr + 1):
            h = collar * j / rr
            Q = P + up * h + out * (collar_lean * h + .004 * np.sin(j / rr * np.pi)) - out * .25 * h * (1 - np.clip(j / rr, 0, 1))
            # the standing collar follows the neck: a finger's breadth at the throat, close at nape and sides
            want = (.0065 + .010 * sstep(.25, .95, out[:, 2])) * (1 + collar_lean * 3) + .004 * (1 - j / rr)
            for _ in range(6):
                _, ii = S.t.query(Q, k=4); off = ((Q - S.v[ii].mean(1)) * unit(S.n[ii].mean(1))).sum(1); Q = Q - out * np.clip((off - want) * .8, -.006, .008)[:, None]
            base = len(m.v); closed = open_y is None
            m.v = np.concatenate([m.v, Q if not closed else Q[:-1]])
            m.w = np.concatenate([m.w, m.w[strip] if not closed else m.w[strip[:-1]]])
            pinned = np.concatenate([pinned, np.ones(len(Q) - closed)])
            r = base + np.arange(len(Q) - closed)
            if closed: r = np.append(r, r[0])
            rows.append(r)
        fs = []
        for a, b in zip(rows, rows[1:]): fs.append(np.stack([a[:-1], a[1:], b[1:], b[:-1]], 1))
        fs = np.concatenate(fs); ncol = len(fs)
        # orientation must match
        nn = np.cross(m.v[fs[:, 1]] - m.v[fs[:, 0]], m.v[fs[:, 3]] - m.v[fs[:, 0]]); cc = m.v[fs].mean(1) - cen; cc[:, 1] = 0
        if (nn * cc).sum() < 0: fs = fs[:, ::-1]
        m.f = np.concatenate([m.f, fs])
        # collar weights: neck and upper spine
        for r in rows[1:]:
            q = r[:-1] if closed else r
            w = np.zeros((len(q), len(NAMES))); w[:, ID['spine_03']] = .6; w[:, ID['neck_01']] = .4
            m.w[q] = .35 * m.w[q] + .65 * w
    nf = len(m.f)
    m = Mesh(m.v, m.f, None, m.w)
    # ---- pattern pieces
    c = m.v[m.f].mean(1); lab = np.zeros(nf, int)
    al, ar = arm_mask(B, m, 'l'), arm_mask(B, m, 'r')
    n = m.calc_normals()[m.f].mean(1)
    zside = .012
    lab[:] = np.where(c[:, 2] > zside + .0 * c[:, 1], 0, 1)
    for k, a, s in ((2, al, 'l'), (4, ar, 'r')):
        q = a[m.f].mean(1) > .52; r = arm_coord(B, c, s)[1]
        lab[q] = np.where(r[q, 2] > 0, k, k + 1)
    if ncol: lab[-ncol:] = 6
    body_f = lab < 6
    l2 = label_smooth(m, lab, 3); lab[body_f] = np.where(l2[body_f] < 6, l2[body_f], lab[body_f])
    # the front is one pattern piece or two when the zip is open at the top (still connected below)
    m.uv = unwrap(m, lab); m.mat = lab
    # ---- drape
    pin = pinned.copy() if len(pinned) == len(m.v) else np.zeros(len(m.v))
    y = m.v[:, 1]; arm = np.clip(al + ar, 0, 1)
    tl, tr = arm_coord(B, m.v, 'l')[0], arm_coord(B, m.v, 'r')[0]; ta = np.where(al > .5, tl, np.where(ar > .5, tr, 0))
    dcuff = np.where(arm > .5, (sleeve - ta) * LA, 9); dhem = np.where(arm < .5, y - hem, 9)
    dn = (ny - (m.v[:, 2] - neck[2]) * neck_tilt) - y
    pin = np.maximum(pin, sstep(.035, .0, dn))
    if open_y is not None: pin = np.maximum(pin, .35 * np.exp(-(m.v[:, 0] / .02)**2) * (m.v[:, 2] > neck[2]) * (arm < .5))
    if not loose_hem: pin = np.maximum(pin, sstep(rib * 1.25, rib * .7, dhem))
    if not loose_cuff: pin = np.maximum(pin, sstep(cuff_rib * 1.35, cuff_rib * .7, dcuff))
    m.attrs = dict(pin=pin[:, None], dcuff=dcuff[:, None], dhem=dhem[:, None], dneck=dn[:, None], rest=m.v.copy(), arm=arm[:, None])
    fine = m; levels = [m]
    for _ in range(sub): fine = subdivide(fine); levels.append(fine)
    if sim:
        _v = fine.v; _v += .0022 * np.stack([noise3(_v, 26, 1), noise3(_v, 26, 2) * .3, noise3(_v, 26, 3)], 1)
        g = np.clip(.35 + .65 * fine.attrs['arm'][:, 0] + .3 * sstep(1.25, 1.0, fine.v[:, 1]), 0, 1)
        b = B.base
        fine.v = cloth.simulate(fine.v, fine.f, [(B.v, b.f[b.fgrp == 'body'])] + [(e.v, e.f) for e in S.extra], np.round(fine.attrs['pin'][:, 0], 1), grow=grow, frames=frames, stiff=stiff, bend=bend)
        fine.v = smooth_positions(fine, 1)
    return finish(levels)


def smooth_positions(m, it):
    A = adjacency(m.f, len(m.v)); b = np.zeros(len(m.v), bool)
    for l in boundary_loops(m.f): b[l] = True
    v = m.v.copy()
    for _ in range(it): v[~b] = .5 * v[~b] + .5 * (A @ v)[~b]
    return v


def finish(levels):
    """Copies the draped positions to every subdivision level (coarse vertices come first)."""
    for l in levels[:-1]: l.v = levels[-1].v[:len(l.v)].copy()
    return levels


def trousers(B, S, top=None, bottom=.066, gap=.010, hem_r=.064, knee_gap=.020, grow=(.012, .07), sub=2, frames=40, shoes=None, sim=True, stiff=20, bend=3.5):
    """Jeans/chinos. hem_r: radius of the leg opening."""
    t = tights(B); c = t.v[t.f].mean(1)
    top = top or B.J[ID['spine_01']][1] - .03
    ank = B.J[ID['foot_l']][1]
    cut = ank + .012
    m, ids = t.select((c[:, 1] < top) & (c[:, 1] > cut) & (np.abs(c[:, 0]) < .3))
    # hands/arms never reach here in the tights mesh
    loops = boundary_loops(m.f); hemL = {}
    for l in loops:
        p = m.v[l].mean(0)
        if p[1] > .6: m.v[l, 1] = top; relax_boundary(m, l, 4); m.v[l, 1] = top
        else: hemL['l' if p[0] > 0 else 'r'] = l; m.v[l, 1] = cut; relax_boundary(m, l, 6); m.v[l, 1] = cut
    y = m.v[:, 1]; yk = B.J[ID['calf_l']][1]; yh = B.J[ID['thigh_l']][1]
    g = np.interp(y, [cut, yk, yh - .12, yh, top], [.004, knee_gap, gap + .003, gap, .006])
    crotch = np.exp(-(m.v[:, 0] / .05)**2) * sstep(yh - .2, yh - .1, y); g = np.minimum(g, .006 + .02 * (1 - crotch))
    inflate(m, S, g, 14)
    # widen below the knee to the leg opening and lengthen to the shoe
    for s, sg in (('l', 1), ('r', -1)):
        q = (m.v[:, 0] * sg > 0) & (y < yk + .05)
        ax = leg_axis(B, m.v, s); r = m.v - ax; r[:, 1] = 0; rad = np.linalg.norm(r, axis=1) + 1e-9
        k = sstep(yk + .05, cut, y); fwd = np.array([0, 0, .006])
        ang = np.arctan2(r[:, 2], r[:, 0]); target = hem_r * (1 + .10 * np.sin(ang) * np.sign(1))
        want = np.maximum(rad, rad * (1 - k) + target * k)
        m.v[q] = (m.v + r / rad[:, None] * (want - rad)[:, None] + fwd * k[:, None])[q]
        q2 = q & (y < yk)
        m.v[q2, 1] = np.interp(y[q2], [cut, yk], [bottom, yk]) + (k * .010 * sstep(.0, .08, r[:, 2]))[q2]
    if shoes:
        sv = np.concatenate([x.v for x in shoes]); sn = np.concatenate([x.calc_normals() for x in shoes])
        T = cKDTree(sv); low = m.v[:, 1] < .22
        for _ in range(3):
            d, i = T.query(m.v[low], k=3); n = sn[i].mean(1) * [1, .25, 1]; n = unit(n)
            sd = ((m.v[low] - sv[i].mean(1)) * n).sum(1); near = d[:, 0] < .03
            m.v[low] += n * (np.maximum(.007 - sd, 0) * near)[:, None]
    c = m.v[m.f].mean(1); sl = c[:, 0] > 0
    ax = np.where(sl[:, None], leg_axis(B, c, 'l'), leg_axis(B, c, 'r'))
    fr = c[:, 2] > ax[:, 2] * .8 + .006
    lab = np.where(sl, 0, 2) + np.where(fr, 0, 1); lab = label_smooth(m, lab, 3)
    m = Mesh(m.v, m.f, None, m.w, lab); m.uv = unwrap(m, lab)
    y = m.v[:, 1]
    pin = np.maximum(sstep(top - .06, top - .03, y), sstep(bottom + .07, bottom + .03, y))
    m.attrs = dict(pin=pin[:, None], rest=m.v.copy(), dhem=(y - bottom)[:, None], dtop=(top - y)[:, None])
    levels = [m]
    for _ in range(sub): m = subdivide(m); levels.append(m)
    if sim:
        _v = m.v; _v += .0022 * np.stack([noise3(_v, 26, 1), noise3(_v, 26, 2) * .3, noise3(_v, 26, 3)], 1)
        b = B.base; col = [(B.v, b.f[b.fgrp == 'body'])] + [(x.v, x.f) for x in (shoes or [])]
        gw = np.clip(.3 + .7 * sstep(yh - .05, yk, m.v[:, 1]), 0, 1)
        m.v = cloth.simulate(m.v, m.f, col, np.round(m.attrs['pin'][:, 0], 1), grow=grow, frames=frames, stiff=stiff, bend=bend, mass=.45)
        m.v = smooth_positions(m, 1)
    return finish(levels)
