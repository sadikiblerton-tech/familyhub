"""Moves bus shelters that stand across the foot network sideways until the walkways, lanes, rails and houses are free.
Works on the existing export (public/models/props/instances.bin); the next full run of props.py needs it again.
Usage: python tools/city/fix_shelters.py [--write]"""
import json, math, sys
import numpy as np
P = 'public/'
H = json.load(open(P + 'models/props/instances.json')); raw = np.fromfile(P + 'models/props/instances.bin', '<f4').copy(); d = raw.reshape(-1, 13)
R = json.load(open(P + 'world/roads.json')); B = json.load(open(P + 'world/buildings.json')); N = R['foot']['nodes']; W, D = 2.45, 1.05

def dense(pts, step=.15):
    o = []
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / step)); o += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]
    return o

foot = np.array([p for e in R['foot']['edges'] for p in dense([(N[e[0]][0], N[e[0]][2]), (N[e[1]][0], N[e[1]][2])])])
lanes = [(np.array(dense([(p[0], p[2]) for p in l['pts']], .4)), l['width'] / 2 + .25) for l in R['lanes']]
lanes += [(np.array(dense([(p[0], p[2]) if len(p) > 2 else (p[0], p[1]) for p in (t['pts'] if isinstance(t, dict) else t)], .4)), 1.5) for t in (R['rails'] if isinstance(R['rails'], list) else [])]
walls = np.array([p for b in B for p in dense([tuple(q[:2]) for q in b['ring']] + [tuple(b['ring'][0][:2])], .3)])

def gap(Q, x, z, c, s):
    """Smallest distance of the points to the base of the shelter."""
    px, pz = Q[:, 0] - x, Q[:, 1] - z; u, v = np.abs(px * c - pz * s) - W, np.abs(px * s + pz * c) - D
    return float(np.min(np.hypot(np.maximum(u, 0), np.maximum(v, 0))))

def score(x, z, c, s):
    bad = max(0, .35 - gap(foot, x, z, c, s)) * 1.0
    for q, w in lanes:
        if np.min(np.abs(q[:, 0] - x) + np.abs(q[:, 1] - z)) < 20: bad += max(0, w - gap(q, x, z, c, s))
    return bad + max(0, .3 - gap(walls, x, z, c, s))

for name, a, n, *_ in H['sets']:
    if name != 'shelter': continue
    for i in range(a, a + n):
        x, y, z, ry = map(float, d[i, :4]); c, s = math.cos(ry), math.sin(ry)
        if gap(foot, x, z, c, s) > 0: continue
        best = min(((score(x + c * u + s * v, z - s * u + c * v, c, s), math.hypot(u, v * 1.0), u, v) for v in np.arange(-4, 4.1, .2) for u in np.arange(-6, 6.1, .5)), key=lambda t: (round(t[0], 2), t[1]))
        print(i, (round(x, 1), round(z, 1)), 'before', round(score(x, z, c, s), 2), 'best', [round(float(t), 2) for t in best])
        if best[0] < .02: d[i, 0] = x + c * best[2] + s * best[3]; d[i, 2] = z - s * best[2] + c * best[3]
if '--write' in sys.argv: raw.tofile(P + 'models/props/instances.bin'); print('written')
