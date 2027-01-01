"""roads.json part 1: carriageways with kerb-measured widths, lanes with turn connectors, tram, stops, crossings, signals.
Also writes test-out/geo/net.pkl (shapely geometry) for landcover/foot/parking."""
from common import *
import shapely, shapely.ops
import collections, math, pickle, networkx as nx
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union, substring
from shapely.strtree import STRtree
from shapely.prepared import prep
from kerbs import Ground, profile_edges
N, W, R = osm(); B = load('buildings.json'); BP = [Polygon(b['ring'], b['holes']) for b in B]
SOLID = unary_union([p for p, b in zip(BP, B) if not b.get('open')]); SP = prep(SOLID)
seg = np.load(RAW + 'segment.npz'); PS = seg['psealed']
def sealed(x, z): return sample_q(PS, x, z)
def sample_q(a, x, z): return map_coordinates(a, [(np.asarray(z) - CTX[1]) * 4 - .5, (np.asarray(x) - CTX[0]) * 4 - .5], order=1, mode='nearest')
CLS = {'motorway': 7, 'motorway_link': 6, 'trunk': 6, 'primary': 5, 'primary_link': 5, 'secondary': 4, 'tertiary': 3, 'unclassified': 2, 'residential': 2, 'living_street': 1, 'service': 0}
DEFW = {'motorway': 11, 'motorway_link': 7, 'primary': 7.5, 'tertiary': 6.5, 'residential': 5.5, 'living_street': 5, 'service': 4.5, 'unclassified': 5}
SPEED = {'motorway': 100, 'primary': 50, 'tertiary': 30, 'residential': 30, 'living_street': 20, 'service': 15, 'unclassified': 30}
pad = box(CTX[0] + 1, CTX[1] + 1, CTX[2] - 1, CTX[3] - 1); inside = lambda p: pad.contains(Point(p[:2]))
G = nx.MultiGraph(); use = {}
for i, (r, t) in W.items():
    h = t.get('highway')
    if h not in CLS or t.get('area') == 'yes' or t.get('tunnel') in ('yes', 'building_passage') or t.get('access') == 'no' and h != 'service': continue
    if t.get('covered') == 'yes' or float(t.get('layer', 0)) < 0: continue
    if h == 'service' and t.get('service') == 'emergency_access': continue
    r = [n for n in r if n in N]
    if len(r) > 1: use[i] = (r, t)
cnt = collections.Counter(n for r, t in use.values() for n in r); ends = {n for r, t in use.values() for n in (r[0], r[-1])}
segs = []                                     # (nodes, tags, way)
for i, (r, t) in use.items():
    cur = [r[0]]
    for a, b in zip(r, r[1:]):
        pa, pb = N[a], N[b]; ia, ib = inside(pa), inside(pb)
        if ia != ib:                          # clip at the context border
            c = LineString([pa[:2], pb[:2]]).intersection(pad); q = [k for k in c.coords if not (abs(k[0] - pa[0]) + abs(k[1] - pa[1]) < 1e-6 or abs(k[0] - pb[0]) + abs(k[1] - pb[1]) < 1e-6)]
            n = f'x{a}_{b}' if f'x{b}_{a}' not in N else f'x{b}_{a}'; N[n] = (*q[0], {'border': '1'}) if q else (*pb[:2], {'border': '1'})
            if ia: segs.append((cur + [n], t, i)); cur = []
            else: cur = [n, b]
            continue
        if not ia: cur = []; continue
        if not cur: cur = [a]
        cur.append(b)
        if cnt[b] > 1 and b != r[-1]: segs.append((cur, t, i)); cur = [b]
    if len(cur) > 1: segs.append((cur, t, i))
# drop parts inside solid buildings, and isolated bits
segs = [s for s in segs if LineString([N[n][:2] for n in s[0]]).intersection(SOLID).length < .6]
for it in range(2):
    G = nx.MultiGraph(); [G.add_edge(s[0][0], s[0][-1], key=k) for k, s in enumerate(segs)]
    comp = set().union(*[c for c in nx.connected_components(G) if len(c) > 25 or any(n.startswith('x') for n in c)]); mot = lambda s: s[1]['highway'].startswith('motorway')
    segs = [s for s in segs if s[0][0] in comp or mot(s)]
# merge degree-2 joints with identical attributes
def key(t): return tuple(t.get(k) for k in ('highway', 'oneway', 'lanes', 'lanes:forward', 'lanes:backward', 'maxspeed', 'bridge', 'name', 'service', 'junction'))
while True:
    at = collections.defaultdict(list); [at[n].append(k) for k, s in enumerate(segs) for n in (s[0][0], s[0][-1])]; done = False
    for n, k in at.items():
        if len(k) == 2 and k[0] != k[1]:
            a, b = segs[k[0]], segs[k[1]]
            if key(a[1]) != key(b[1]): continue
            one = a[1].get('oneway') == 'yes' or a[1].get('junction') == 'roundabout'; A, C = a[0], b[0]
            if A[-1] == n and C[0] == n: m = A + C[1:]
            elif A[0] == n and C[-1] == n: m = C + A[1:]
            elif one: continue
            elif A[-1] == n: m = A + C[::-1][1:]
            else: m = A[::-1] + C[1:]
            if m[0] == m[-1]: continue
            segs = [s for j, s in enumerate(segs) if j not in k] + [(m, a[1], a[2])]; done = True; break
    if not done: break
print('segments', len(segs))
# --- widths ----------------------------------------------------------------------------------------------------
Gd = Ground(); E = []
for nodes, t, wid in segs:
    h = t['highway']; p = np.array([N[n][:2] for n in nodes]); hw = DEFW.get(h, 5) / 2; L = np.hypot(*np.diff(p, axis=0).T).sum(); br = t.get('bridge') == 'yes'
    if h == 'service' and t.get('oneway') == 'yes': hw = 1.9
    if h == 'motorway': hw = 5.6
    lim = {0: (1.4, 3.1), 1: (1.8, 4.2), 2: (1.8, 5.), 3: (2.3, 6.5), 5: (2.6, 7)}.get(CLS[h], (3, 7)); e = []
    if not br and h != 'motorway' and L > 8:
        e = profile_edges(Gd, p, tmin=1.5, tmax=7.5, win=min(10., L * .7))
    def side(j, sg):
        v = np.array([sg * a[j] for a in e if a[j] == a[j]]) if e else np.array([])
        if len(v) < max(1, .25 * len(e)): return None
        m = np.median(v); return float(np.clip(m, *lim)) if lim[0] - .3 < m < lim[1] + (1 if CLS[h] else .6) else None
    l, r = side(1, -1), side(2, 1); src = 'lidar' if l and r else 'mixed' if l or r else 'default'
    if 'width' in t and not (l and r):
        try: l = r = float(t['width']) / 2; src = 'osm'
        except ValueError: pass
    if h == 'service' and (l is None or r is None) and l != r: o = l or r; l, r = l or min(o, 2.3), r or min(o, 2.3)
    l, r = l or hw, r or hw; E.append({'nodes': nodes, 't': t, 'way': wid, 'l': l, 'r': r, 'src': src, 'L': L, 'e': e})
at = collections.defaultdict(list); [at[n].append((k, j)) for k, e in enumerate(E) for n, j in ((e['nodes'][0], 0), (e['nodes'][-1], -1))]
def tang(p, j):
    p = np.asarray(p); d = p[1] - p[0] if j == 0 else p[-1] - p[-2]; return d / max(np.hypot(*d), 1e-9)
# centre-line shift: section normals want shift (r-l)/2; the shared node gets the least-squares displacement
disp = {}
for n, ks in at.items():
    A, b, w = [], [], []
    for k, j in ks:
        e = E[k]; t_ = tang([N[q][:2] for q in e['nodes']], j); A.append([-t_[1], t_[0]]); b.append((e['r'] - e['l']) / 2); w.append(1 + CLS[e['t']['highway']] * 2)
    A, b, w = np.array(A), np.array(b), np.array(w)[:, None]; M = (A * w).T @ A + np.eye(2) * .3; d = np.linalg.solve(M, (A * w).T @ b); m = np.hypot(*d); disp[n] = d * min(1, 2.0 / max(m, 1e-9)) if not n.startswith('x') or True else d * 0
for e in E:
    p = np.array([N[q][:2] for q in e['nodes']]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; L = s[-1]; sh = (e['r'] - e['l']) / 2; q = offset(p, sh) - p
    wa = np.clip(1 - s / min(12, L / 2 + .01), 0, 1); wb = np.clip(1 - (L - s) / min(12, L / 2 + .01), 0, 1); d = (q.T * (1 - wa - wb) + np.outer(disp[e['nodes'][0]], wa) + np.outer(disp[e['nodes'][-1]], wb)).T
    e['p'] = resample(p + d, 2.); e['w'] = e['l'] + e['r']; e['id'] = None
# --- heights ---------------------------------------------------------------------------------------------------
Ds = gaussian_filter(dtm(), 1.); Dsurf = dsm()
def yroad(p, bridge=False):
    if bridge:                                # deck: DSM, robust linear + sag from the clean interior
        y = np.array([np.median([sample(Dsurf, x + a, z + b) for a in (-1, 0, 1) for b in (-1, 0, 1)]) for x, z in p[:, :2]]); return gaussian_filter(y, 2, mode='nearest')
    return sample(Ds, p[:, 0], p[:, 1])
for k, e in enumerate(E): e['id'] = f'r{k:03d}'; e['bridge'] = e['t'].get('bridge') == 'yes'; e['p'] = np.c_[e['p'][:, :2], yroad(e['p'], e['bridge'])]      # x, z, y
# --- carriageway polygons --------------------------------------------------------------------------------------
def ribbon(p, l, r, cap=True):
    a, b = offset(p[:, :2], -l), offset(p[:, :2], r); g_ = Polygon(np.r_[a, b[::-1]]).buffer(0)
    return LineString(p[:, :2]).buffer((l + r) / 2, cap_style=2 if not cap else 1) if not g_.is_valid or g_.area < .5 * (l + r) * LineString(p[:, :2]).length else g_
def endw(e, j):                               # width tapers to the mean of the straight continuation, no steps in the kerb
    n = e['nodes'][j]; me = tang(e['p'][:, :2], j); c = [e['w']]
    for k2, j2 in at[n]:
        o = E[k2]
        if o is e or CLS[o['t']['highway']] < CLS[e['t']['highway']]: continue
        d = tang(o['p'][:, :2], j2); d = d if j2 != j else -d
        if d @ me > .93: c.append(o['w'])
    return np.mean(c)
for e in E:
    c = e['p'][:, :2]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; L = s[-1]; m = min(8, L / 2); w = np.full(len(c), e['w']) ; a, b = endw(e, 0), endw(e, -1); f = lambda u: u * u * (3 - 2 * u)
    w = w + (a - e['w']) * f(np.clip(1 - s / m, 0, 1)) + (b - e['w']) * f(np.clip(1 - (L - s) / m, 0, 1)); t = np.gradient(c, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; nn = np.stack([-t[:, 1], t[:, 0]], 1) * w[:, None] / 2
    q = Polygon(np.r_[c - nn, (c + nn)[::-1]]); base = LineString(c).buffer(min(a, b, e['w']) / 2, cap_style=2); e['poly'] = unary_union([q.buffer(0), base]) if q.is_valid else LineString(c).buffer(e['w'] / 2, cap_style=2)
road = [e['poly'] for e in E]; U = unary_union(road)
nodes_p = {n: np.mean([E[k]['p'][j][:2] for k, j in ks], axis=0) for n, ks in at.items()}
extra = []
for n, ks in at.items():
    if len(ks) < 2: continue
    c = Point(nodes_p[n]); w = max(E[k]['w'] for k, j in ks) / 2; extra.append(c.buffer(min(E[k]['w'] for k, j in ks) / 2))
    if len(ks) > 2:
        big = sum(CLS[E[k]['t']['highway']] >= 2 for k, j in ks); rad = 5 if big >= 3 else 3; loc = unary_union([E[k]['poly'] for k, j in ks] + [extra[-1]]).intersection(c.buffer(w + rad + 6))
        extra.append(loc.buffer(rad, join_style=1).buffer(-rad, join_style=1).buffer(0))
U = unary_union([U] + extra).difference(SOLID.buffer(.12, join_style=2)); U = U.buffer(.05).buffer(-.05)
# --- lanes -----------------------------------------------------------------------------------------------------
lanes, links = [], []; IN, OUTL = collections.defaultdict(list), collections.defaultdict(list)     # node -> lanes arriving / leaving
def num(t, k, d=None):
    try: return int(float(t[k]))
    except (KeyError, ValueError): return d
def kmh(t): v = num(t, 'maxspeed'); return v or SPEED.get(t['highway'], 30)
def trim(n, k, j):
    e = E[k]; ks = at[n]
    if len(ks) < 3: return 0.
    me = tang(e['p'][:, :2], j) * (1 if j == 0 else -1); best = 1.
    for k2, j2 in ks:
        if (k2, j2) == (k, j): continue
        o = tang(E[k2]['p'][:, :2], j2) * (1 if j2 == 0 else -1); c = float(me @ o); sn = math.sqrt(max(0, 1 - c * c))
        if c < -.9: continue                  # straight continuation
        best = max(best, min(14, (E[k2]['w'] / 2 + 1.2) / max(sn, .35) + max(0, c) * e['w'] / 2))
    return best
def sub(p, a, b):
    L = LineString(p[:, :2]).length; s = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]; t = np.unique(np.r_[a, s[(s > a + .3) & (s < L - b - .3)], L - b]); return np.stack([np.interp(t, s, p[:, i]) for i in range(3)], 1)
for k, e in enumerate(E):
    t = e['t']; one = t.get('oneway') == 'yes' or t.get('junction') == 'roundabout' or t['highway'] == 'motorway'; n = num(t, 'lanes')
    nf, nb = (max(1, n if CLS[t['highway']] >= 3 and n else 1), 0) if one else (num(t, 'lanes:forward', 1), num(t, 'lanes:backward', 1))
    if not one and n == 3 and nf + nb == 2 and e['w'] > 8.5: nf = 2
    if e['w'] / (nf + nb) < 2.3 and not one and e['w'] > 4.6: nf = nb = 1
    lw = min(3.6, e['w'] / (nf + nb)) if e['w'] >= 4.2 or one else e['w'] / 2; single = not one and e['w'] < 4.2; lw = min(e['w'], 3.2) if single else lw
    L = LineString(e['p'][:, :2]).length; a, b = trim(e['nodes'][0], k, 0), trim(e['nodes'][-1], k, -1)
    if a + b > L * .7: f = L * .7 / (a + b); a, b = a * f, b * f
    e['lanes'] = []; c = sub(e['p'], a, b); tot = (nf + nb) * lw
    for d, m in ((1, nf), (-1, nb)):
        for i in range(m):                    # i = 0 innermost
            off = (i + .5) * lw + (nb * lw - tot / 2 if d == 1 else nf * lw - tot / 2) if not one else (i + .5) * lw - tot / 2
            if single: off = e['w'] * .14     # narrow two-way road: both directions share the strip, slight right bias
            q = offset(c, off if d == 1 else -off); q[:, 2] = yroad(q, e['bridge']) if not e['bridge'] else c[:, 2]; q = q if d == 1 else q[::-1]
            l = {'id': f"{e['id']}{'f' if d == 1 else 'b'}{i}", 'road': e['id'], 'pts': q, 'width': lw, 'speed': kmh(t), 'next': [], 'dir': d, 'idx': i, 'k': k, 'narrow': single}
            lanes.append(l); e['lanes'].append(l); s_, e_ = (e['nodes'][0], e['nodes'][-1])[::d]; OUTL[s_].append(l); IN[e_].append(l); l['from'], l['to'] = s_, e_
    for d in (1, -1):
        g_ = [l for l in e['lanes'] if l['dir'] == d]
        for x, y in zip(g_, g_[1:]): x['right'] = y['id']; y['left'] = x['id']
restr = collections.defaultdict(list)
for i, (m, t) in R.items():
    if t.get('type') == 'restriction':
        q = {r: ref for ty, ref, r in m}
        if {'from', 'via', 'to'} <= set(q): restr[q['via']].append((q['from'], q['to'], t.get('restriction', '')))
wayat = collections.defaultdict(set); [wayat[n].add(i) for i, (r, t) in use.items() for n in r]
def banned(n, a, b):
    for f, to, k in restr.get(n, []):
        if f == E[a['k']]['way'] or f in wayat[n] and len([1 for _ in E[a['k']]['nodes'][-2:] if _ in use[f][0]]) > 1:
            hit = to == E[b['k']]['way']
            if k.startswith('no_') and hit or k.startswith('only_') and not hit and to in use: return True
    return False
def bez(p0, t0, p1, t1, y0, y1, f=None):
    d = np.hypot(*(p1 - p0)); ang = math.acos(np.clip(t0 @ t1, -1, 1)); f = f or (.33 + .1 * ang / math.pi); n = max(3, int(d * (1 + ang / 4) / .8) + 1); u = np.linspace(0, 1, n)[:, None]; a, b = p0 + t0 * d * f, p1 - t1 * d * f
    p = (1 - u) ** 3 * p0 + 3 * u * (1 - u) ** 2 * a + 3 * u * u * (1 - u) * b + u ** 3 * p1; return np.c_[p, y0 + (y1 - y0) * u]
def ldir(l, end): q = l['pts'][:, :2]; return tang(q, -1 if end else 0)
conn = []; dead = 0
for n in sorted(at):
    I, O = IN[n], OUTL[n]; ks = at[n]; junction = len(ks) > 2; border = n.startswith('x') or len(ks) == 1 and E[(I + OUTL[n])[0]['k']]['t']['highway'].startswith('motorway')       # tunnel portals are map exits too
    if border:
        for l in I: l['exit'] = True
        for l in O: l['entry'] = True
        continue
    for a in I:
        ta = ldir(a, True); cand = []
        for b in O:
            if b['k'] == a['k'] and not (len(ks) == 1): continue
            tb = ldir(b, False); ang = math.atan2(ta[0] * tb[1] - ta[1] * tb[0], ta @ tb)            # + = right (z down)
            if abs(ang) > 2.75 and len(ks) > 1 and len(O) > 2: continue
            if banned(n, a, b): continue
            cand.append((ang, b))
        groups = collections.defaultdict(list); [groups[b['k']].append((g_, b)) for g_, b in cand]; na = sum(1 for l in I if l['k'] == a['k'])
        for kk, v in groups.items():
            v.sort(key=lambda q: q[1]['idx']); ang = v[0][0]; nb_ = len(v)
            if nb_ > 1 or na > 1:             # lane assignment: left turns from inner, right turns from outer lane, straight keeps index
                if na > 1 and len(groups) > 1 and abs(ang) > .6 and (ang < 0) != (a['idx'] == 0) and (ang > 0) != (a['idx'] == na - 1): continue
                if na > 1 and len(groups) > 1 and ang > .6 and a['idx'] != na - 1 or na > 1 and len(groups) > 1 and ang < -.6 and a['idx'] != 0: continue
                j = nb_ - 1 if ang > .6 else 0 if ang < -.6 else min(a['idx'], nb_ - 1) if na <= nb_ else max(0, a['idx'] - (na - nb_)); v = [v[j]] + ([u for u in v if u[1]['idx'] >= na and a['idx'] == na - 1] if na < nb_ else [])
            for q in {id(u[1]): u for u in v}.values(): conn.append((a, q[1], q[0], n, 'uturn' if len(ks) == 1 else 'straight' if abs(q[0]) < .5 else 'right' if q[0] > 0 else 'left'))
    if len(ks) == 1: dead += 1
byid = {l['id']: l for l in lanes}; C = []
def reach(a): return any(c[0] is a for c in conn)
for l in lanes:                               # safety: a lane that ends inside the map without successor turns round
    if not l.get('exit') and not reach(l):
        o = [b for b in E[l['k']]['lanes'] if b['dir'] != l['dir']]
        if o: conn.append((l, o[0], math.pi, l['to'], 'uturn'))
# --- clearance: a 1.9 m wide car must pass every building ----------------------------------------------------------
CLR = SOLID.buffer(-.02); shapely.prepare(CLR); push = 0
for l in lanes:
    q = l['pts']; ax_ = LineString(np.asarray(E[l['k']]['p'])[:, :2]); D0 = shapely.distance(SOLID, shapely.points(q[:, :2])); mv = D0 < 1.15
    if not mv.any(): continue
    o = q.copy()
    for i in np.flatnonzero(mv):
        z = q[i, :2].copy(); c = ax_.interpolate(ax_.project(Point(z))); c = np.array([c.x, c.y])
        for _ in range(40):                   # towards the road axis first, then away from the wall / to the middle of the gap
            dd = SOLID.distance(Point(z))
            if dd >= 1.15: break
            if np.hypot(*(c - z)) > .06: z = z + (c - z) / np.hypot(*(c - z)) * .06; continue
            w = shapely.ops.nearest_points(SOLID, Point(z))[0]; v = z - np.array([w.x, w.y]); v = v / max(np.hypot(*v), 1e-6); z2 = z + v * .06
            if SOLID.distance(Point(z2)) <= dd: break
            z = c = z2
        q[i, :2] = z
    dv = q[:, :2] - o[:, :2]; k_ = np.array([1, 2, 3, 2, 1.]) / 9
    for _ in range(3):                        # ease the shift in and out over about 10 m
        sm = np.stack([np.convolve(np.pad(dv[:, j], 2, mode='edge'), k_, 'valid') for j in (0, 1)], 1); dv = np.where(mv[:, None], dv, sm)
    q[:, :2] = o[:, :2] + dv; l['pts'] = q; l['narrow'] = True; push += 1
print('lanes moved away from walls', push)
def clear(q, w=.92): return LineString(q[:, :2]).buffer(w, cap_style=2).intersection(SOLID).area < .02
def teardrop(a, b):
    for trim in (0, 2, 4, 7, 10, 14):
        pa, pb = a['pts'], b['pts']
        if trim:
            sa = np.r_[0, np.cumsum(np.hypot(*np.diff(pa[:, :2], axis=0).T))]; sb = np.r_[0, np.cumsum(np.hypot(*np.diff(pb[:, :2], axis=0).T))]
            if sa[-1] < trim + 4 or sb[-1] < trim + 4: break
            pa, pb = pa[sa <= sa[-1] - trim], pb[sb >= trim]
            if len(pa) < 2 or len(pb) < 2: break
        p0, p1, t0 = pa[-1], pb[0], tang(pa[:, :2], -1); left = np.array([t0[1], -t0[0]])
        for L_r, r in ((7, 3.), (7, 1.5), (5, 1.5), (4, .6), (2.5, .2)):
            u = np.linspace(0, 1, 15)[:, None]; A, D_ = p0[:2] + t0 * L_r - left * r, p1[:2] + t0 * L_r + left * r
            q = (1 - u) ** 3 * p0[:2] + 3 * u * (1 - u) ** 2 * A + 3 * u * u * (1 - u) * D_ + u ** 3 * p1[:2]
            if clear(q): a['pts'], b['pts'] = pa, pb; return q, True
    return q, False
nbad = 0; single = collections.Counter(id(c[0]) for c in conn)
for a, b, ang, n, turn in conn:
    p0, p1 = a['pts'][-1], b['pts'][0]; t0, t1 = ldir(a, True), ldir(b, False); d = np.hypot(*(p1 - p0)[:2])
    if turn == 'uturn':                       # teardrop, 2.6 m radius where the turning area allows
        q, ok = teardrop(a, b); nbad += not ok; q = np.c_[q, yroad(q)]
    elif d < .6 and (single[id(a)] == 1 or d < .25):
        if d > .02: a['pts'] = np.vstack([a['pts'][:-1], b['pts'][:1]])
        a['next'].append(b['id']); continue
    else:
        q = bez(p0[:2], t0, p1[:2], t1, p0[2], p1[2]); q[1:-1, 2] = yroad(q[1:-1]) if not (E[a['k']]['bridge'] or E[b['k']]['bridge']) else q[1:-1, 2]
    i = f"j{len(C):03d}"; v = min(a['speed'], b['speed']); v = min(v, {'straight': v, 'left': 20, 'right': 18, 'uturn': 8}[turn]); C.append({'id': i, 'road': None, 'pts': q, 'width': min(a['width'], b['width']), 'speed': v, 'next': [b['id']], 'junction': n, 'turn': turn, 'from': a['id'], 'a': a, 'b': b}); a['next'].append(i)
for c in C:                                   # connectors: interior points keep the same clearance where the gap allows it
    if clear(c['pts']): continue
    q = c['pts'].copy(); w_ = np.minimum(1, np.minimum(np.arange(len(q)), np.arange(len(q))[::-1]) / 1.)[:, None]
    for _ in range(60):
        D0 = np.array([SOLID.distance(Point(z)) for z in q[:, :2]])
        for i in np.flatnonzero(D0[1:-1] < 1.15) + 1:
            z = q[i, :2]; w = shapely.ops.nearest_points(SOLID if D0[i] > 0 else SOLID.boundary, Point(z))[0]; v = np.array([w.x, w.y]) - z; v = v if D0[i] == 0 else -v; q[i, :2] = z + v / max(np.hypot(*v), 1e-6) * .05
        q[1:-1, :2] = .8 * q[1:-1, :2] + .1 * (q[:-2, :2] + q[2:, :2])
    c['pts'] = q; print('connector', c['id'], c['turn'], 'clear after push', clear(q))
print('turning loops without clearance', nbad)
# --- right of way ----------------------------------------------------------------------------------------------
sig = {n: N[n][2] for n in N if N[n][2].get('highway') == 'traffic_signals' and inside(N[n])}; gw = [(n, N[n][2]) for n in N if N[n][2].get('highway') in ('give_way', 'stop') and inside(N[n])]
junc = {n for n, ks in at.items() if len(ks) > 2}
for l in lanes:
    if l.get('exit') or l['to'] not in junc: continue
    e = E[l['k']]; c = CLS[e['t']['highway']]; oth = [E[k] for k, j in at[l['to']] if k != l['k']]; mx = max(CLS[o['t']['highway']] for o in oth)
    if e['t'].get('junction') == 'roundabout': l['yield'] = 'none'; continue
    if any(o['t'].get('junction') == 'roundabout' for o in oth): l['yield'] = 'giveway'; continue
    ends_ = LineString(l['pts'][:, :2])
    gv = any(Point(N[n][:2]).distance(Point(l['pts'][-1][:2])) < 14 and n in e['nodes'] and ends_.project(Point(N[n][:2])) > ends_.length * .5 for n, t in gw)
    same = [o for o in oth if CLS[o['t']['highway']] == c]
    l['yield'] = 'giveway' if gv or c < mx and (c == 0 or max(o['t'] and kmh(o['t']) for o in oth) > 30) else 'right' if c >= 1 and mx >= 1 and (c <= mx and l['speed'] <= 30) and len([o for o in oth if CLS[o['t']['highway']] >= 1]) >= 2 else 'none'
# --- connector conflicts ---------------------------------------------------------------------------------------
byj = collections.defaultdict(list); [byj[c['junction']].append(c) for c in C]
for n, cs in byj.items():
    bf = [LineString(c['pts'][:, :2]).buffer(1.1) for c in cs]
    for i, c in enumerate(cs): c['conflicts'] = [d['id'] for j, d in enumerate(cs) if d is not c and d['from'] != c['from'] and bf[i].intersection(bf[j]).area > .8]
AL = lanes + C; geo = [LineString(l['pts'][:, :2]) for l in AL]; LT = STRtree(geo)
# --- tram 8 ----------------------------------------------------------------------------------------------------
def chain(rel, name):
    ws = [W[m[1]][0] for m in R[rel][0] if m[0] == 'way' and m[1] in W and W[m[1]][1].get('railway') == 'tram']
    o = list(ws.pop(0))
    while ws:
        for k, r in enumerate(ws):
            if r[0] == o[-1]: o += r[1:]; break
            if r[-1] == o[0]: o = r[:-1] + o; break
        else: break
        ws.pop(k)
    p = [N[n][:2] for n in o if n in N]; q = resample(np.array(p), 1.); m = np.array([pad.contains(Point(a)) for a in q]); i = np.flatnonzero(m); return q[i[0]:i[-1] + 1]
tram = []
for rel, d in (('8468175', 'Brünnen Westside Bahnhof'), ('8468176', 'Saali')):
    q = chain(rel, d); y = gaussian_filter(sample(Ds, q[:, 0], q[:, 1]), 4); tram.append({'id': f'tram8{"a" if d[0] == "B" else "b"}', 'line': '8', 'dir': d, 'gauge': 1.0, 'pts': np.c_[q, y]})
    print('tram', d, len(q), q[0].round(), q[-1].round())
TL = [LineString(t['pts'][:, :2]) for t in tram]
# service loop (Wendeschleife Holenacker)
for w in ('44367622', '122174800'):
    q = resample(np.array(way_pts(W[w][0])), 1.); tram.append({'id': 'tram_loop_' + w[-3:], 'line': None, 'dir': 'Dienstgleis', 'gauge': 1.0, 'pts': np.c_[q, sample(Ds, q[:, 0], q[:, 1])]})
for l, g_ in zip(AL, geo):
    x = [{'tram': t['id'], 's': g_.project(Point(c)), 'ts': tl.project(Point(c))} for t, tl in zip(tram, TL) for c in [q.coords[0] for q in getattr(g_.intersection(tl), 'geoms', [g_.intersection(tl)]) if not q.is_empty and q.geom_type == 'Point']]
    if x: l['rail'] = x
# --- crossings -------------------------------------------------------------------------------------------------
ER = [LineString(e['p'][:, :2]) for e in E]; ET_ = STRtree(ER); O = seg['ortho']
def yellow(line):                            # share of yellow paint under the crossing (only meaningful in lit pixels)
    b = line.buffer(1.8, cap_style=2); x0, z0, x1, z1 = b.bounds; X, Z = np.meshgrid(np.arange(x0, x1, .25), np.arange(z0, z1, .25)); import shapely; m = shapely.contains_xy(b, X, Z); c = np.stack([sample_q(O[i].astype('f4'), X[m], Z[m]) for i in range(3)])
    return float(((c[0] > 95) & (c[1] > 85) & ((c[0] + c[1]) / 2 - c[2] > 28) & (abs(c[0] - c[1]) < 45)).mean()) if m.any() else 0
fw = {}                                      # foot ways through a node give the crossing direction
for i, (r, t) in W.items():
    if t.get('highway') in ('footway', 'path', 'cycleway', 'pedestrian', 'steps'):
        for a, n in enumerate(r): fw.setdefault(n, []).append((i, a))
cross = []
for n, (x, z, t) in N.items():
    if t.get('highway') != 'crossing' and t.get('railway') not in ('tram_crossing',) or not inside((x, z)): continue
    if t.get('highway') != 'crossing': continue
    P = Point(x, z); k = ET_.nearest(P); e = E[k]
    if ER[k].distance(P) > 3.5: continue
    s = ER[k].project(P); c = np.array(ER[k].interpolate(s).coords[0]); a, b = np.array(ER[k].interpolate(max(s - 1, 0)).coords[0]), np.array(ER[k].interpolate(min(s + 1, ER[k].length)).coords[0]); u = (b - a) / max(np.hypot(*(b - a)), 1e-9); d = np.array([-u[1], u[0]])
    for i, a_ in fw.get(n, [])[:1]:
        r = [q for q in W[i][0] if q in N]; j = r.index(n) if n in r else 0; v = np.array(N[r[min(j + 1, len(r) - 1)]][:2]) - np.array(N[r[max(j - 1, 0)]][:2]); v = v / max(np.hypot(*v), 1e-9)
        if abs(v @ d) > .75: d = v * np.sign(v @ d)
    ray = LineString([c - d * 12, c + d * 12]); pc = [q for q in lines(ray.intersection(U)) if q.distance(Point(c)) < .3]
    hw = e['w'] / 2; A_, B_ = c - d * hw, c + d * hw
    if pc and pc[0].length < e['w'] * 1.9: A_, B_ = [np.array(q) for q in (pc[0].coords[0], pc[0].coords[-1])]
    ln = LineString([A_, B_]); yel = yellow(ln); zb = t.get('crossing') in ('uncontrolled', 'marked', 'zebra') or t.get('crossing_ref') == 'zebra' or t.get('crossing:markings', 'no') not in ('no', 'surface')
    cross.append({'id': f'c{len(cross):03d}', 'pts': np.array([A_, B_]), 'road': e['id'], 'width': 4. if zb else 2.5, 'marked': bool(zb or (yel > .16 and t.get('crossing') != 'unmarked')), 'yellow': round(yel, 2), 'island': t.get('crossing:island') == 'yes' or None, 'sig': t.get('crossing') == 'traffic_signals', 'ln': ln, 'osm': n})
    for j in LT.query(ln.buffer(.1)):
        if geo[j].intersects(ln): AL[j].setdefault('cross', []).append({'id': cross[-1]['id'], 's': geo[j].project(geo[j].intersection(ln).centroid)})
print('crossings', len(cross), 'marked', sum(c['marked'] for c in cross), 'yellow on marked/unmarked', np.median([c['yellow'] for c in cross if c['marked']]), np.median([c['yellow'] for c in cross if not c['marked']] or [0]))
# --- signals ---------------------------------------------------------------------------------------------------
S = []
for n, t in sig.items():
    P = Point(N[n][:2]); k = ET_.nearest(P); e = E[k]
    if ER[k].distance(P) > 4: continue
    fwd = t.get('traffic_signals:direction')
    if fwd: r = W[e['way']][0]; same = True; dirs = [1 if fwd == 'forward' else -1]
    else: dirs = [1, -1]
    for d in dirs:
        # OSM way direction can be reversed by the merge; compare node order
        r = next((W[w][0] for w in wayat[n] if n in W[w][0]), None); en = e['nodes']; c2 = [q for q in r if q in en]
        flip = len(c2) > 1 and en.index(c2[0]) > en.index(c2[-1]); dd = d * (-1 if flip else 1); ls = [l for l in e['lanes'] if l['dir'] == dd]
        if not ls and t.get('traffic_signals') != 'tram_priority': continue
        if not ls: ls = e['lanes']
        g_ = LineString(ls[-1]['pts'][:, :2]); s = min(g_.project(P), g_.length - .5); p = np.array(g_.interpolate(s).coords[0]); q = np.array(g_.interpolate(max(0, s - 1)).coords[0]); u = (p - q) / max(np.hypot(*(p - q)), 1e-9) if s > 1 else ldir(ls[-1], False)
        rt = np.array([-u[1], u[0]]); pole = p + rt * (ls[-1]['width'] / 2 + .9); 
        for a in range(30):
            if U.contains(Point(pole)) : pole = pole + rt * .25
            else: break
        i = f's{len(S):02d}'; S.append({'id': i, 'x': pole[0], 'z': pole[1], 'y': ground(*pole), 'heading': math.atan2(-u[0], -u[1]), 'type': t.get('traffic_signals') or 'signal', 'lanes': [l['id'] for l in ls], 'stopS': s, 'axis': math.atan2(u[0], u[1]), 'pos': p, 'osm': n})
        for l in ls: l['signal'] = i; l['signalS'] = min(LineString(l['pts'][:, :2]).project(P), LineString(l['pts'][:, :2]).length - .5); l['yield'] = 'signal' if l.get('yield') else l.get('yield', 'none')
par = list(range(len(S)))                     # clusters of signals within 45 m form one controller; phases by axis
def find(a):
    while par[a] != a: a = par[a]
    return a
for a in range(len(S)):
    for b in range(a): 
        if np.hypot(*(S[a]['pos'] - S[b]['pos'])) < 45: par[find(a)] = find(b)
for cl in {find(a) for a in range(len(S))}:
    mem = [a for a in range(len(S)) if find(a) == cl]; ph = []
    for a in mem:
        x = S[a]['axis'] % math.pi
        for j, y in enumerate(ph):
            if min(abs(x - y), math.pi - abs(x - y)) < .7: break
        else: ph.append(x); j = len(ph) - 1
        S[a]['group'] = f'g{cl}{"abcd"[min(j, 3)]}'; S[a]['controller'] = f'g{cl}'
for c in cross:
    if c['sig'] or any(np.hypot(*(s['pos'] - np.array(c['ln'].centroid.coords[0]))) < 9 and s['type'] == 'signal' for s in S):
        m = [s for s in S if np.hypot(*(s['pos'] - np.array(c['ln'].centroid.coords[0]))) < 30]
        if m: c['signal'] = min(m, key=lambda s: np.hypot(*(s['pos'] - np.array(c['ln'].centroid.coords[0]))))['id']
# --- stops -----------------------------------------------------------------------------------------------------
bav = [(g(r['_e'], r['_n']), r) for r in json.load(open(RAW + 'stops_bav.json'))['rows'] if r.get('Name')]; stops = []
plats = [(LineString(way_pts(r)) if len(r) < 4 or r[0] != r[-1] else Polygon(way_pts(r)), t) for i, (r, t) in W.items() if t.get('public_transport') == 'platform' or t.get('highway') == 'platform']
for n, (x, z, t) in N.items():
    if not inside((x, z)) or not (t.get('public_transport') == 'stop_position' or t.get('railway') == 'tram_stop' or t.get('highway') == 'bus_stop'): continue
    tr = t.get('tram') == 'yes' or t.get('railway') == 'tram_stop'; P = Point(x, z)
    if t.get('train') == 'yes' or t.get('railway') == 'stop': continue
    d = {'id': f'h{len(stops):02d}', 'name': t.get('name'), 'mode': 'tram' if tr else 'bus', 'x': x, 'z': z}
    if tr: k = int(np.argmin([tl.distance(P) for tl in TL])); d.update(tram=tram[k]['id'], s=TL[k].project(P)); u = tang(substring(TL[k], max(0, d['s'] - 1), d['s'] + 1).coords, 0)
    else:
        c = [k for k in np.argsort([q.distance(P) for q in geo[:len(lanes)]])[:4] if geo[k].distance(P) < 5]
        pf = [q for q, a in plats if q.distance(P) < 9]
        if not c: continue
        if pf: pc = np.array(min(pf, key=lambda q: q.distance(P)).centroid.coords[0]); c = [k for k in c if (lambda u, v: u[0] * v[1] - u[1] * v[0])(ldir(lanes[k], False), pc - np.array([x, z])) > 0] or c
        k = c[0]; d.update(lane=lanes[k]['id'], s=geo[k].project(P)); u = ldir(lanes[k], False)
    pf = sorted([(q.distance(P), q) for q, a in plats if q.distance(P) < 9], key=lambda q: q[0])
    if pf: q = pf[0][1]; q = q.buffer(1.3, cap_style=2) if q.geom_type == 'LineString' else q; d['platform'] = cw(q.exterior.coords)
    d['heading'] = math.atan2(u[0], u[1]); d['y'] = ground(x, z); r = min(bav, key=lambda b: math.hypot(b[0][0] - x, b[0][1] - z)); 
    if math.hypot(r[0][0] - x, r[0][1] - z) < 130: d['didok'] = r[1]['Nummer']
    if not d['name'] or any(s['name'] == d['name'] and s['mode'] == d['mode'] and math.hypot(s['x'] - x, s['z'] - z) < 4 for s in stops): continue
    stops.append(d)
# --- write -----------------------------------------------------------------------------------------------------
def p3(q): return [[float(a[0]), float(a[2]), float(a[1])] for a in q]
def simp(q, tol=.02):                         # drop collinear samples, keeps bends
    l = LineString(q[:, :3] if q.shape[1] > 2 else q); k = np.array(l.simplify(tol).coords); return k
def zpts(q):                                  # keep vertical detail: at most 8 m between points
    keep = [0]; 
    for i in range(1, len(q) - 1):
        a = q[keep[-1]]; seg_ = LineString([a[:2], q[i + 1][:2]]); dev = max(seg_.distance(Point(b[:2])) for b in q[keep[-1]:i + 2]); u = np.linspace(0, 1, i + 2 - keep[-1]); dy = np.abs(q[keep[-1]:i + 2, 2] - (a[2] + (q[i + 1][2] - a[2]) * u)).max()
        if dev > .025 or dy > .03 or np.hypot(*(q[i + 1] - a)[:2]) > 12: keep.append(i)
    return p3(q[keep + [len(q) - 1]])
roads = [{'id': e['id'], 'name': e['t'].get('name'), 'class': e['t']['highway'], 'service': e['t'].get('service'), 'width': e['w'], 'widthSrc': e['src'], 'oneway': e['t'].get('oneway') == 'yes' or e['t'].get('junction') == 'roundabout' or e['t']['highway'] == 'motorway', 'roundabout': e['t'].get('junction') == 'roundabout' or None, 'maxspeed': kmh(e['t']), 'surface': e['t'].get('surface', 'asphalt'), 'bridge': e['bridge'], 'tunnel': False, 'access': e['t'].get('access'), 'nodes': [e['nodes'][0], e['nodes'][-1]], 'pts': zpts(e['p'])} for e in E]
def clean(d): return {k: rnd(v, 3 if k == 'heading' else 2) for k, v in d.items() if v is not None}
L_ = [clean({'id': l['id'], 'road': l['road'], 'width': l['width'], 'speed': l['speed'], 'next': l['next'], 'left': l.get('left'), 'right': l.get('right'), 'signal': l.get('signal'), 'signalS': l.get('signalS'), 'yield': l.get('yield'), 'narrow': l.get('narrow') or None, 'entry': l.get('entry'), 'exit': l.get('exit'), 'junction': l.get('junction'), 'turn': l.get('turn'), 'conflicts': l.get('conflicts') or None, 'cross': [clean(c) for c in l['cross']] if l.get('cross') else None, 'rail': [clean(c) for c in l['rail']] if l.get('rail') else None, 'pts': zpts(l['pts'])}) for l in AL]
def deck(e):                                   # bridge deck ring with heights, 1.5 m wider each side for parapets / walkways
    a, b = offset(e['p'], -e['w'] / 2 - 1.5), offset(e['p'], e['w'] / 2 + 1.5); return p3(np.r_[a, b[::-1]])
footbridges = []
for i, (r, t) in W.items():
    if t.get('bridge') == 'yes' and t.get('highway') in ('footway', 'pedestrian', 'path', 'cycleway') and all(inside(q) for q in way_pts(r)):
        q = resample(np.array(way_pts(r)), 2.); q = np.c_[q, yroad(q, True)]; w = {'pedestrian': 7.}.get(t['highway'], 3.); footbridges.append(clean({'way': i, 'name': t.get('name'), 'kind': t['highway'], 'ring': p3(np.r_[offset(q, -w / 2), offset(q, w / 2)[::-1]])}))
rails = []                                     # railway tracks with heights (DSM on bridges), for trains and track meshes
for i, (r, t) in W.items():
    if t.get('railway') != 'rail' or t.get('tunnel') == 'yes' or len(way_pts(r)) < 2: continue
    q = resample(np.array(way_pts(r)), 2.); q = q[[pad.contains(Point(a)) for a in q]]
    if len(q) < 2: continue
    br = t.get('bridge') == 'yes'; q = np.c_[q, yroad(np.c_[q, q[:, 0]], True) if br else sample(Ds, q[:, 0], q[:, 1])]; rails.append(clean({'id': 'rail' + i, 'gauge': 1.435, 'bridge': br or None, 'service': t.get('service'), 'pts': zpts(q)}))
    if br: footbridges.append(clean({'way': i, 'kind': 'rail', 'ring': p3(np.r_[offset(q, -2.3), offset(q, 2.3)[::-1]])}))
lvl = [clean({'x': x, 'y': float(ground(x, z)), 'z': z}) for x, z, t in N.values() if t.get('railway') == 'level_crossing' and inside((x, z))]
out = {'rails': rails, 'levelCrossings': lvl, 'roads': [clean(r) for r in roads], 'lanes': L_, 'tram': [clean({**t, 'pts': zpts(t['pts'])}) for t in tram], 'stops': [clean(s) for s in stops],
       'crossings': [clean({'id': c['id'], 'road': c['road'], 'width': c['width'], 'marked': c['marked'], 'island': c['island'], 'signal': c.get('signal'), 'yellow': c['yellow'], 'pts': [[a[0], float(ground(*a)), a[1]] for a in c['pts']]}) for c in cross],
       'signals': [clean({k: v for k, v in s.items() if k not in ('axis', 'pos', 'osm')}) for s in S], 'bridges': [clean({'road': e['id'], 'ring': deck(e)}) for e in E if e['bridge']] + footbridges, 'foot': {'nodes': [], 'edges': []}, 'parking': []}
json.dump(out, open(TMP + 'roads_part.json', 'w'), ensure_ascii=False)
pickle.dump({'U': U, 'E': [{k: e[k] for k in ('id', 'nodes', 'p', 'w', 'poly', 'bridge', 't', 'src')} for e in E], 'cross': cross, 'tram': tram, 'SOLID': SOLID, 'disp': disp}, open(TMP + 'net.pkl', 'wb'))
DG = nx.DiGraph([(l['id'], m) for l in AL for m in l['next']]); DG.add_nodes_from(l['id'] for l in AL); big = max(nx.strongly_connected_components(DG), key=len)
ex, en = [l['id'] for l in lanes if l.get('exit')], [l['id'] for l in lanes if l.get('entry')]; D2 = DG.copy(); [D2.add_edge(a, 'OUT') for a in ex]; [D2.add_edge('OUT', b) for b in en]; big2 = max(nx.strongly_connected_components(D2), key=len)
print('roads', len(E), collections.Counter(e['src'] for e in E), 'lanes', len(lanes), 'conn', len(C), 'dead ends', dead, 'SCC', round(len(big) / len(AL), 3), 'with outside', round((len(big2) - 1) / len(AL), 3), 'signals', len(S), 'stops', len(stops), 'no next', sum(not l['next'] and not l.get('exit') for l in AL))
print('NONEXT', [(l['id'], l.get('junction'), l['pts'][-1]) for l in AL if not l['next'] and not l.get('exit')]); print(collections.Counter(l.get('yield') for l in lanes), [l['id'] for l in AL if l['id'] not in big2][:30])
