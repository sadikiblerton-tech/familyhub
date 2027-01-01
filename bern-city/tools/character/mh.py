"""Loader for the CC0 MakeHuman (hm08) data files. Own implementation; only data files are read.

All output is in metres, y up, facing +Z, the body's left side on +X (the game convention).
"""
import gzip, json, os
import numpy as np

DATA = '/home/user/makehumancommunity/mpfb2/src/mpfb/data'
TARGETS = DATA + '/targets'


class Base:
    def __init__(self):
        v, vt, faces, fuv, fgrp = [], [], [], [], []
        g = None
        with open(DATA + '/3dobjs/base.obj') as f:
            for line in f:
                if line.startswith('v '):
                    v.append([float(x) for x in line.split()[1:4]])
                elif line.startswith('vt '):
                    vt.append([float(x) for x in line.split()[1:3]])
                elif line.startswith('g '):
                    g = line.split()[1]
                elif line.startswith('f '):
                    p = [q.split('/') for q in line.split()[1:]]
                    faces.append([int(q[0]) - 1 for q in p])
                    fuv.append([int(q[1]) - 1 for q in p])
                    fgrp.append(g)
        self.v = np.array(v)
        self.vt = np.array(vt)
        assert all(len(f) == 4 for f in faces)
        self.f = np.array(faces)
        self.fuv = np.array(fuv)
        self.fgrp = np.array(fgrp)
        vg = json.load(open(DATA + '/mesh_metadata/basemesh_vertex_groups.json'))
        self.groups = {k: np.concatenate([np.arange(a, b + 1) for a, b in r]) for k, r in vg.items()}
        self._t = {}

    def target(self, name):
        """Returns (index, delta) or None when the file does not exist."""
        if name not in self._t:
            p = f'{TARGETS}/{name}.target.gz'
            if not os.path.exists(p):
                self._t[name] = None
            else:
                idx, d = [], []
                with gzip.open(p, 'rt') as f:
                    for line in f:
                        if line.startswith('#') or not line.strip():
                            continue
                        a = line.split()
                        idx.append(int(a[0])); d.append([float(x) for x in a[1:4]])
                self._t[name] = (np.array(idx, int), np.array(d, float).reshape(-1, 3))
        return self._t[name]

    def add(self, v, name, w):
        if abs(w) < 1e-6:
            return
        t = self.target(name)
        if t is None:
            return
        np.add.at(v, t[0], t[1] * w)


def _split(x, parts):
    """Piecewise linear weights for (name, position) anchors."""
    out = {}
    for (n0, a), (n1, b) in zip(parts, parts[1:]):
        if a <= x <= b:
            t = (x - a) / (b - a)
            out[n0] = 1 - t; out[n1] = t
            return {k: w for k, w in out.items() if w > 1e-6}
    return {parts[-1][0]: 1.0} if x > parts[-1][1] else {parts[0][0]: 1.0}


def human(base, gender=1.0, age=0.55, muscle=0.5, weight=0.5, height=0.5, proportions=0.5,
          race=None, cup=0.5, firmness=0.5, details=None, height_m=None):
    """Evaluates the macro targets plus detail targets. Returns vertex positions in metres."""
    race = race or {'caucasian': 1.0}
    v = base.v.copy()
    G = _split(gender, [('female', 0), ('male', 1)])
    A = _split(age, [('baby', 0), ('child', .1875), ('young', .5), ('old', 1)])
    M = _split(muscle, [('minmuscle', 0), ('averagemuscle', .5), ('maxmuscle', 1)])
    W = _split(weight, [('minweight', 0), ('averageweight', .5), ('maxweight', 1)])
    H = _split(height, [('minheight', 0), ('', .5), ('maxheight', 1)])
    P = _split(proportions, [('uncommonproportions', 0), ('', .5), ('idealproportions', 1)])
    C = _split(cup, [('mincup', 0), ('averagecup', .5), ('maxcup', 1)])
    F = _split(firmness, [('minfirmness', 0), ('averagefirmness', .5), ('maxfirmness', 1)])
    for g, wg in G.items():
        for a, wa in A.items():
            for r, wr in race.items():
                base.add(v, f'macrodetails/{r}-{g}-{a}', wg * wa * wr)
            for m, wm in M.items():
                for w, ww in W.items():
                    k = wg * wa * wm * ww
                    base.add(v, f'macrodetails/universal-{g}-{a}-{m}-{w}', k)
                    for h, wh in H.items():
                        if h: base.add(v, f'macrodetails/height/{g}-{a}-{m}-{w}-{h}', k * wh)
                    for p, wp in P.items():
                        if p: base.add(v, f'macrodetails/proportions/{g}-{a}-{m}-{w}-{p}', k * wp)
                    if g == 'female':
                        for c, wc in C.items():
                            for fi, wf in F.items():
                                base.add(v, f'breast/{g}-{a}-{m}-{w}-{c}-{fi}', k * wc * wf)
    for name, w in (details or {}).items():
        if '{s}' in name:
            for s in 'lr':
                base.add(v, name.replace('{s}', s), w)
        else:
            base.add(v, name, w)
    v *= 0.1
    body = base.groups['body']
    lo = v[body, 1].min(); hi = v[body, 1].max()
    # Mid-foot line at z = 0 so that the root sits between the feet.
    v[:, 1] -= lo
    if height_m:
        v *= height_m / (hi - lo)
    ank = (v[base.groups['joint-l-ankle']].mean(0) + v[base.groups['joint-r-ankle']].mean(0)) / 2
    v[:, 2] -= ank[2]
    v[:, 0] -= ank[0]
    return v


def rig():
    return json.load(open(DATA + '/rigs/standard/rig.game_engine.json'))


def weights():
    return json.load(open(DATA + '/rigs/standard/weights.game_engine.json'))['weights']


def joint(base, v, name):
    return v[base.groups[name]].mean(0)
