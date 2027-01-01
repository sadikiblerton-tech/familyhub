"""Pedestrian network: OSM foot ways + sidewalks + crossings, cleaned against buildings and carriageways, building entrances linked by
least-cost paths on a 0.5 m grid. -> test-out/geo/foot.json (foot, entrances)"""
from common import *
import pickle, math, collections, shapely, networkx as nx
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import nearest_points
from shapely.strtree import STRtree
from skimage.graph import MCP_Geometric
net = pickle.load(open(TMP + 'net.pkl', 'rb')); N, W, R = osm(); SOL, U = net['SOLID'], net['U']; B = load('buildings.json'); BP = [Polygon(b['ring'], b['holes']) for b in B]; seg = dict(np.load(RAW + 'segment.npz'))
SB = SOL.buffer(.35, join_style=2); shapely.prepare(SB); SH = SOL.buffer(.25, join_style=2); shapely.prepare(SH); shapely.prepare(U)
pad = box(CTX[0] + 1.5, CTX[1] + 1.5, CTX[2] - 1.5, CTX[3] - 1.5); big = shapely.union_all([e['poly'] for e in net['E'] if e['t']['highway'] not in ('service', 'living_street')]); shapely.prepare(big)
BGB = {d: big.buffer(-d) for d in (.1, .4, .5, 1.6)}; [shapely.prepare(v) for v in BGB.values()]; BE, SE_ = shapely.boundary(big), None
water = shapely.union_all([Polygon(way_pts(r)).buffer(0) for r, t in W.values() if (t.get('natural') == 'water' or t.get('landuse') == 'basin') and len(way_pts(r)) > 3]); shapely.prepare(water)
P, EDG = {}, {}                               # node id -> [x,z]; (a,b) -> kind
FOOT = ('footway', 'path', 'pedestrian', 'steps', 'cycleway', 'track'); SHARE = ('residential', 'living_street', 'service', 'unclassified')
skipped = []; shared_shift = {e['id']: e for e in net['E']}; RL = {}
def add(a, b, k):
    if a != b and (a, b) not in EDG and (b, a) not in EDG: EDG[a, b] = k
for i, (r, t) in W.items():
    h = t.get('highway'); r = [n for n in r if n in N]
    if h not in FOOT + SHARE or len(r) < 2: continue
    if t.get('area') == 'yes' and h != 'pedestrian' and False: continue
    if t.get('foot') == 'no' or t.get('access') in ('private', 'no') and h in SHARE and t.get('service') != 'driveway': continue
    if t.get('tunnel') in ('yes', 'building_passage') or float(t.get('layer', 0) or 0) < 0 or h == 'motorway': skipped.append(i); continue
    if h in SHARE and (t.get('sidewalk') == 'separate' or t.get('sidewalk:both') == 'separate' or t.get('tunnel') or t.get('service') == 'parking_aisle'): continue
    k = 'steps' if h == 'steps' else 'crossing' if t.get('footway') == 'crossing' else 'sidewalk' if t.get('footway') == 'sidewalk' else 'shared' if h in SHARE else 'path'
    if t.get('bridge') == 'yes': k = 'bridge'
    for n in r: P[n] = np.array(N[n][:2])
    for a, b in zip(r, r[1:]): add(a, b, k)
# crossings that are only nodes on sidewalk-less streets need no geometry; clip to context
for (a, b), k in list(EDG.items()):
    ia, ib = pad.contains(Point(P[a])), pad.contains(Point(P[b]))
    if ia and ib: continue
    del EDG[a, b]
    if ia or ib:
        c = LineString([P[a], P[b]]).intersection(pad)
        if c.is_empty or c.length < 1: continue
        q = [np.array(z) for z in c.coords]; i_, o = (a, b) if ia else (b, a); m = f'e{i_}_{o}'; P[m] = max(q, key=lambda z: np.hypot(*(z - P[i_]))); add(i_, m, k)
def kinds(n): return {k for (a, b), k in EDG.items() if n in (a, b)}
inc = collections.defaultdict(set); [inc[n].add(k) for (a, b), k in EDG.items() for n in (a, b)]; P = {n: P[n] for n in inc}
# 1. sidewalks / paths whose nodes sit on the carriageway move behind the kerb; 2. nodes inside buildings move out
def project_out(q, poly, d):
    e = shapely.boundary(poly); u = np.array(nearest_points(e, Point(q))[0].coords[0]); v = u - q; l = np.hypot(*v); return u + (v / l if l > 1e-6 else np.zeros(2)) * d
mv = collections.Counter()
for n, ks in inc.items():
    q = P[n]
    if ks & {'sidewalk'} and BGB[.1].contains(Point(q)):
        if 'crossing' in ks or not BGB[1.6].contains(Point(q)): P[n] = project_out(q, big, .9); mv['kerb'] += 1
    if 'bridge' not in ks and SB.contains(Point(P[n])):
        u = project_out(P[n], SB, .15)
        if np.hypot(*(u - P[n])) < 6: P[n] = u; mv['bldg'] += 1
        else: P[n] = None; mv['drop'] += 1
for e in [e for e in EDG if P[e[0]] is None or P[e[1]] is None]: del EDG[e]
# --- cost grid -------------------------------------------------------------------------------------------------
GR = .5; gx, gz = int(1100 / GR), int(1000 / GR); ps = seg['psealed'].reshape(gz, 2, gx, 2).mean((1, 3)); vh = seg['vh'].reshape(gz, 2, gx, 2).max((1, 3)); C = np.where(ps > .5, 1., 3.); C[(vh > .4) & (vh < 2.2)] = 9
yy = np.stack(np.gradient(gaussian_filter(dtm(), 1.))); C[np.hypot(*yy) * 2 > .45] += 8                       # retaining walls, steep banks
C[rasterize([big], GR) > 0] = 14; C[rasterize([water.buffer(.5)], GR) > 0] = -1; C[rasterize([SB], GR, all_touched=True) > 0] = -1
cell = lambda q: (int(np.clip((q[1] - CTX[1]) / GR, 0, gz - 1)), int(np.clip((q[0] - CTX[0]) / GR, 0, gx - 1))); pos = lambda c: np.array([CTX[0] + (c[1] + .5) * GR, CTX[1] + (c[0] + .5) * GR])
def straighten(p):                            # string pulling on the grid path: shortest visible chords without higher cost
    out = [p[0]]; i = 0
    while i < len(p) - 1:
        j = min(len(p) - 1, i + 60)
        while j > i + 1:
            l = LineString([p[i], p[j]]); m = max(2, int(l.length / .4)); u = np.linspace(0, 1, m)[:, None]; s = p[i] + (p[j] - p[i]) * u; c = np.array([C[cell(q)] for q in s]); base = np.mean([C[cell(q)] for q in p[i:j + 1]])
            if not SH.intersects(l) and c.min() > 0 and c.mean() <= base * 1.1 + .05: break
            j -= 1
        out.append(p[j]); i = j
    return out
def route(a, b, m=25):
    (r0, c0), (r1, c1) = cell(a), cell(b); lo = (max(0, min(r0, r1) - m * 2), max(0, min(c0, c1) - m * 2)); hi = (max(r0, r1) + m * 2, max(c0, c1) + m * 2); S = C[lo[0]:hi[0], lo[1]:hi[1]]
    s, e = (r0 - lo[0], c0 - lo[1]), (r1 - lo[0], c1 - lo[1])
    if S[s] < 0 or S[e] < 0: return None
    M = MCP_Geometric(S); d, _ = M.find_costs([s], [e]); 
    if not np.isfinite(d[e]): return None
    p = [a] + [pos((i + lo[0], j + lo[1])) for i, j in M.traceback(e)][1:-1] + [b]; return straighten(p)
cnt = [0]
def chain(a, pts, b, k):
    last = a
    for q in pts[1:-1]: cnt[0] += 1; n = f'g{cnt[0]}'; P[n] = np.array(q); add(last, n, k); last = n
    add(last, b, k)
rer = collections.Counter()
for (a, b), k in list(EDG.items()):           # 3. edges through buildings are rerouted or removed
    if k == 'bridge' or not SH.intersects(LineString([P[a], P[b]])): continue
    del EDG[a, b]; p = route(P[a], P[b]); L = np.hypot(*(P[a] - P[b]))
    if p is not None and sum(np.hypot(*(u - v)) for u, v in zip(p, p[1:])) < 3 * L + 15 and not any(SH.intersects(LineString([u, v])) for u, v in zip(p, p[1:])): chain(a, p, b, k); rer['rerouted'] += 1
    else: rer['removed'] += 1
# 4. people on streets without pavement keep to the edge, not the middle
RG = [LineString(e['p'][:, :2]) for e in net['E']]; RT = STRtree(RG)
def side(q, t):
    k = RT.nearest(Point(q)); w = net['E'][k]['w']; return np.array([-t[1], t[0]]) * (max(0, min(w / 2 - .55, 2.)) if RG[k].distance(Point(q)) < 1.5 else 0)
sh = collections.defaultdict(list); [sh[n].append((a, b, k)) for (a, b), k in EDG.items() for n in (a, b)]; new = {}
for n, v in sh.items():
    if len(v) == 2 and all(k == 'shared' for *_, k in v): a, b = ([x for x in e[:2] if x != n][0] for e in v); a, b = (a, b) if str(a) < str(b) or True else (b, a); u = P[b] - P[a]; u = u / max(np.hypot(*u), 1e-9); new[n] = (u, side(P[n], u))
ref = {n: P[n].copy() for n in P}
def orient(a, b): u = ref[b] - ref[a]; return u / max(np.hypot(*u), 1e-9)
for n, (u, d) in new.items(): P[n] = P[n] + d * (1 if u @ np.array([.6, .8]) > 0 else -1)
for (a, b), k in list(EDG.items()):
    if k != 'shared' or np.hypot(*(ref[a] - ref[b])) < 14: continue
    u = orient(a, b); f = 1 if u @ np.array([.6, .8]) > 0 else -1; L = np.hypot(*(ref[a] - ref[b])); pts = [P[a]] + [ref[a] + u * s + side(ref[a] + u * s, u) * f for s in (4, L - 4)] + [P[b]]
    if any(SH.intersects(LineString([x, y])) for x, y in zip(pts, pts[1:])): continue
    del EDG[a, b]; chain(a, pts, b, 'shared')
# 5. planar network: ways that cross without a shared OSM node get one
KE = [e for e, k in EDG.items() if k != 'bridge']; KG = [LineString([P[a], P[b]]) for a, b in KE]; KT = STRtree(KG); cut = collections.defaultdict(list)
for i, l in enumerate(KG):
    for j in KT.query(l):
        if j <= i or set(KE[i]) & set(KE[j]) or not l.intersects(KG[j]): continue
        q = l.intersection(KG[j])
        if q.geom_type != 'Point': continue
        cnt[0] += 1; n = f'g{cnt[0]}'; P[n] = np.array(q.coords[0]); cut[i].append((l.project(q), n)); cut[j].append((KG[j].project(q), n))
for i, v in cut.items():
    a, b = KE[i]; k = EDG.pop((a, b)); last = a
    for s_, n in sorted(v): add(last, n, k); last = n
    add(last, b, k)
# --- connectivity: keep the large components, bridge small gaps ------------------------------------------------
def graph(): G = nx.Graph(); [G.add_edge(a, b, k=k) for (a, b), k in EDG.items()]; return G
G = graph(); comps = sorted(nx.connected_components(G), key=len, reverse=True); main = comps[0]; joined = 0
for c in comps[1:]:
    from scipy.spatial import cKDTree
    mn = [n for n in main]; K = cKDTree([P[n] for n in mn]); cs = list(c); d, i = K.query([P[n] for n in cs]); j = int(np.argmin(d)); L = sum(np.hypot(*(P[a] - P[b])) for a, b in G.subgraph(c).edges)
    if d[j] < 12 and (L > 8 or d[j] < 3):
        p = route(P[cs[j]], P[mn[i[j]]])
        if p is not None and not any(SH.intersects(LineString([u, v])) for u, v in zip(p, p[1:])) and sum(shapely.length(shapely.intersection(big, LineString([u, v]))) if big.intersects(LineString([u, v])) else 0 for u, v in zip(p, p[1:])) < 1: chain(cs[j], p, mn[i[j]], 'path'); joined += 1; main = main | c; continue
    for e in [e for e in EDG if e[0] in c]: del EDG[e]
# --- entrances -------------------------------------------------------------------------------------------------
ent = []; bt = STRtree(BP); A = json.load(open(RAW + 'addresses.json'))['rows']
def onwall(q, k):
    p = BP[k]; u = nearest_points(p.exterior, Point(q))[0]; s = p.exterior.project(u); a, b = (np.array(p.exterior.interpolate(s + d).coords[0]) for d in (-.15, .15)); t = (b - a) / max(np.hypot(*(b - a)), 1e-9); n_ = np.array([t[1], -t[0]]); u = np.array(u.coords[0])
    if p.contains(Point(u + n_ * .1)): n_ = -n_
    return u, n_
for n, (x, z, t) in N.items():
    if 'entrance' not in t or not pad.contains(Point(x, z)): continue
    k = int(bt.nearest(Point(x, z)))
    if BP[k].distance(Point(x, z)) > 3.5 or B[k].get('open'): continue
    if BP[k].exterior.distance(Point(x, z)) > 6: continue
    u, n_ = onwall((x, z), k); ent.append({'b': k, 'u': u, 'n': n_, 'kind': t['entrance'], 'src': 'osm', 'num': t.get('addr:housenumber'), 'street': t.get('addr:street')})
# entrance porches of the slabs and towers: small boxes protruding from the long side on the paved side
psg = lambda q: float(seg['psealed'][int(np.clip((q[1] - CTX[1]) * 4, 0, 3999)), int(np.clip((q[0] - CTX[0]) * 4, 0, 4399))])
for k, b in enumerate(B):
    if b['kind'] not in ('slab', 'tower') or b['eave'] - b['y0'] < 14 or b.get('open'): continue
    body = BP[k].buffer(-3.2, join_style=2).buffer(3.25, join_style=2)
    if body.is_empty: continue
    for q in (v for v in shapely.get_parts(BP[k].difference(body)) if v.geom_type == 'Polygon'):
        if not 6 < q.area < 60 or min(np.ptp(np.array(q.exterior.coords), 0)) < 1.6: continue
        c = np.array(q.centroid.coords[0]); w = np.array(nearest_points(body, q.centroid)[0].coords[0]); d = (c - w) / max(np.hypot(*(c - w)), 1e-9); u, n_ = onwall(c + d * 8, k)
        if BP[k].exterior.distance(Point(u)) < .1 and psg(u + n_ * 1.5) > .5 and not any(e['b'] == k and np.hypot(*(e['u'] - u)) < 6 for e in ent): ent.append({'b': k, 'u': u, 'n': n_, 'kind': 'main', 'src': 'shape'})
for a in A:                                    # official address points for buildings without mapped entrance
    q = np.array(g(a['_e'], a['_n'])); k = int(bt.nearest(Point(q)))
    if not pad.contains(Point(q)) or BP[k].distance(Point(q)) > 1.5 or B[k].get('open'): continue
    lab = (a['STN_LABEL'] + ' ' + a['ADR_NUMBER']).strip(); own = [e for e in ent if e['b'] == k and e['src'] in ('osm', 'shape')]; near = sorted(own, key=lambda e: np.hypot(*(e['u'] - q)))
    if near:
        m = [e for e in near if e.get('num') == a['ADR_NUMBER']] or near[:1]; m[0].setdefault('addr', lab); continue
    if any(e['b'] == k and np.hypot(*((e['u'] if e['u'] is not None else e['q']) - q)) < 4 for e in ent): continue
    # point inside the footprint: choose the wall spot nearest to the foot network
    if BP[k].exterior.distance(Point(q)) > 2.5: ent.append({'b': k, 'u': None, 'q': q, 'kind': 'yes', 'src': 'gwr', 'addr': lab})
    else: u, n_ = onwall(q, k); ent.append({'b': k, 'u': u, 'n': n_, 'kind': 'yes', 'src': 'gwr', 'addr': lab})
main_kinds = lambda k: k in ('path', 'sidewalk', 'shared')
SE = [(a, b) for (a, b), k in EDG.items() if main_kinds(k)]; SG = [LineString([P[a], P[b]]) for a, b in SE]; ST = STRtree(SG)
def out_(v, k):
    u, n_ = onwall(v, k); return 14 * (1 - np.mean([psg(u + n_ * d) for d in (.8, 1.5, 2.2)]))
for e in ent:
    if e['u'] is None:
        L = BP[e['b']].exterior; s = np.arange(.8, L.length, 1.5); w = [np.array(L.interpolate(v).coords[0]) for v in s]; d = [SG[ST.nearest(Point(v))].distance(Point(v)) + .15 * np.hypot(*(v - e['q'])) + out_(v, e['b']) + (8 if min((BP[j].distance(Point(v)) for j in bt.query(Point(v).buffer(1.5)) if j != e['b']), default=9) < 1 else 0) for v in w]; e['u'], e['n'] = onwall(w[int(np.argmin(d))], e['b'])
# multi-source least-cost field from the whole network
src = {}; 
for (a, b), l in zip(SE, SG):
    for s in np.arange(0, l.length + .01, .5):
        q = l.interpolate(s).coords[0]; c = cell(q)
        if C[c] > 0: src.setdefault(c, (a, b, s))
M = MCP_Geometric(C); D_, _ = M.find_costs(list(src)); split = collections.defaultdict(list); ok = 0
for i, e in enumerate(ent):
    o = None
    for d in (.9, 1.2, 1.6, .7):
        q = e['u'] + e['n'] * d
        if not SB.contains(Point(q)) and C[cell(q)] > 0 and np.isfinite(D_[cell(q)]): o = q; break
    e['id'] = f'd{i:03d}'
    if o is None or D_[cell(o)] > 260: continue
    p = [pos(c) for c in M.traceback(cell(o))]; a, b, s = src[cell(p[0])]; l = LineString([P[a], P[b]]); j = np.array(l.interpolate(s).coords[0]); p = straighten([j] + p[1:-1] + [o]) if len(p) > 2 else [j, o]
    if any(SH.intersects(LineString([u, v])) for u, v in zip(p, p[1:])): continue
    jn = f'k{i}'; P[jn] = j; P[e['id']] = o; split[a, b].append((s, jn)); chain(jn, p, e['id'], 'entrance'); e['node'] = e['id']; ok += 1
for (a, b), v in split.items():
    k = EDG.pop((a, b)); last = a
    for s, n in sorted(v): add(last, n, k); last = n
    add(last, b, k)
# merge coincident nodes, drop dead stubs on carriageways
G = graph()
for n in [n for n in G if G.degree(n) == 1 and BGB[.5].contains(Point(P[n])) and not n.startswith('e')]:
    for e in [e for e in EDG if n in e]: del EDG[e]
for (a, b), k in list(EDG.items()):
    l = LineString([P[a], P[b]]); inb = BGB[.4].intersection(l).length if BGB[.4].intersects(l) else 0
    if k in ('path', 'sidewalk') and inb > 2 and inb > .6 * l.length and l.length < 30: EDG[a, b] = 'crossing'
# --- densify, heights, write -----------------------------------------------------------------------------------
idx, nodes, edges = {}, [], []
Dd = gaussian_filter(dtm(), .8)
def nid(n, key=None):
    k = key or (round(P[n][0], 1), round(P[n][1], 1))
    if k not in idx: idx[k] = len(nodes); nodes.append([float(P[n][0]), 0., float(P[n][1])])
    return idx[k]
bridge_nodes = {}
for (a, b), k in EDG.items():
    L = np.hypot(*(P[a] - P[b])); m = max(1, int(math.ceil(L / 12))); last = nid(a)
    for j in range(1, m + 1):
        if j == m: n = nid(b)
        else: q = P[a] + (P[b] - P[a]) * j / m; n = len(nodes); nodes.append([float(q[0]), 0., float(q[1])])
        if n != last: edges.append([last, n, k])
        if k == 'bridge': bridge_nodes[n] = bridge_nodes[last] = 1
        last = n
x = np.array(nodes); y = sample(Dd, x[:, 0], x[:, 2])
for i in bridge_nodes: y[i] = max(y[i], np.median([sample(dsm(), x[i, 0] + a, x[i, 2] + b) for a in (-1, 0, 1) for b in (-1, 0, 1)]))
for i, v in enumerate(y): nodes[i][1] = float(v)
import shapely; main_ = shapely.union_all([e['poly'] for e in net['E'] if e['t']['highway'] not in ('service', 'living_street', 'track')]).intersection(net['U']).buffer(-.35); shapely.prepare(main_); rk = 0
for e in edges:                               # whoever crosses a main carriageway without a marked crossing does so knowingly
    if e[2] in ('path', 'sidewalk', 'entrance', 'steps') and LineString([nodes[e[0]][::2], nodes[e[1]][::2]]).intersection(main_).length > .6: e[2] = 'crossing'; rk += 1
print('edges recoded as unmarked crossing', rk)
G = nx.Graph([(a, b) for a, b, k in edges]); cc = sorted(nx.connected_components(G), key=len, reverse=True)
E_ = []
for e in ent:
    b = B[e['b']]; d = {'id': e['id'], 'building': b['id'], 'x': float(e['u'][0]), 'y': float(sample(Dd, *(e['u'] + e['n'] * .8))), 'z': float(e['u'][1]), 'heading': math.atan2(e['n'][0], e['n'][1]), 'kind': e['kind'], 'src': e['src'], 'addr': e.get('addr') or (f"{e['street']} {e['num']}" if e.get('street') and e.get('num') else None), 'node': idx.get((round(P[e['id']][0], 1), round(P[e['id']][1], 1))) if 'node' in e else None}; E_.append({k: rnd(v, 3 if k == 'heading' else 2) for k, v in d.items() if v is not None})
json.dump({'foot': {'nodes': rnd(nodes), 'edges': edges}, 'entrances': E_}, open(TMP + 'foot.json', 'w'), ensure_ascii=False)
print('moved', dict(mv), dict(rer), 'joined', joined, 'skipped tunnel ways', len(skipped)); print('nodes', len(nodes), 'edges', len(edges), collections.Counter(k for *_, k in edges), 'components', [len(c) for c in cc[:5]], 'entrances', len(ent), 'linked', ok, collections.Counter(e['src'] for e in ent))
