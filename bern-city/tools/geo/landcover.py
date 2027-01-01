"""landcover.json (disjoint planar partition), groundmask.png (0.25 m class raster) and kerbs.
Vector zones with known geometry (carriageways, tracks, pitches, water, playgrounds) win; the rest comes from the LiDAR/ortho segmentation,
typed by OSM context, and is vectorised with shared, smoothed edges."""
from common import *
import pickle, cv2, collections, shapely
from shapely.geometry import Polygon, LineString, Point, box, shape
from shapely.ops import unary_union, linemerge, polygonize
from shapely.strtree import STRtree
from rasterio.features import shapes, sieve
net = pickle.load(open(TMP + 'net.pkl', 'rb')); N, W, R = osm(); U, SOL = net['U'], net['SOLID']; seg = dict(np.load(RAW + 'segment.npz')); G4 = .25; H_, W_ = seg['psealed'].shape
CT = box(*CTX); warm, green, L, lit, vh = seg['warm'], seg['green'], seg['L'], seg['lit'], seg['vh']
def area(r): q = way_pts(r); return Polygon(q).buffer(0) if len(q) > 3 and r[0] == r[-1] else None
def rel_area(m):
    o = [LineString(way_pts(W[i][0])) for t, i, ro in m if t == 'way' and ro in ('outer', '') and i in W and len(way_pts(W[i][0])) > 1]; h = [Polygon(way_pts(W[i][0])).buffer(0) for t, i, ro in m if t == 'way' and ro == 'inner' and i in W and len(way_pts(W[i][0])) > 3]
    p = list(polygonize(linemerge(o) if len(o) > 1 else o)) if o else []; return unary_union(p).difference(unary_union(h)) if p else None
AR = [(a, t) for r, t in W.values() if (a := area(r)) is not None] + [(a, t) for m, t in R.values() if t.get('type') == 'multipolygon' and (a := rel_area(m)) is not None]
pick = lambda f: [a for a, t in AR if f(t) and 'building' not in t and t.get('location') != 'underground' and float(t.get('layer', 0) or 0) >= 0]
# --- vector zones, highest priority first ----------------------------------------------------------------------
Z = []
def zone(kind, sub, g_, **kw): Z.append((kind, sub, g_, kw))
from foot_util import bay_rect
bays = json.load(open(TMP + 'parking.json')); svcp = unary_union([e['poly'] for e in net['E'] if e['t']['highway'] in ('service', 'living_street')]); big = unary_union([e['poly'] for e in net['E'] if e['t']['highway'] not in ('service', 'living_street')])
kb = unary_union([bay_rect(b).buffer(.25, join_style=2) for b in bays if b['kind'] == 'parallel' and big.distance(Point(b['x'], b['z'])) < 1.6]); U = unary_union([U, kb.buffer(1.5, join_style=2).buffer(-1.5, join_style=2)]).buffer(.3).buffer(-.3).difference(SOL.buffer(.12, join_style=2))      # kerb-side bays belong to the carriageway
net['U'] = U; pickle.dump(net, open(TMP + 'net.pkl', 'wb')); sv = svcp.difference(big.buffer(.02)).intersection(U)
zone('asphalt', 'service', sv); zone('asphalt', 'road', U.difference(sv))
plat = unary_union(pick(lambda t: t.get('public_transport') == 'platform' or t.get('railway') == 'platform') + [LineString(way_pts(r)).buffer(1.4, cap_style=2) for r, t in W.values() if t.get('railway') == 'platform' and r[0] != r[-1]])
zone('concrete', 'platform', plat)
tl = [LineString(t['pts'][:, :2]) for t in net['tram']]; tb = unary_union([l.buffer(1.75, cap_style=2) for l in tl[:2]]).buffer(.9).buffer(-.9); zone('rail', 'tram', tb)
rl = [LineString(way_pts(r)) for r, t in W.values() if t.get('railway') == 'rail' and t.get('tunnel') != 'yes' and len(way_pts(r)) > 1]; zone('rail', 'train', unary_union([l.buffer(2.2, cap_style=2) for l in rl]).buffer(1.6).buffer(-1.6))
zone('water', None, unary_union([a for a in pick(lambda t: t.get('natural') == 'water' or t.get('landuse') in ('basin', 'reservoir') or t.get('leisure') == 'swimming_pool' or t.get('amenity') == 'fountain') if a.area > 2]))
zone('playground', 'basin', unary_union([a for a in pick(lambda t: t.get('landuse') == 'basin' and t.get('natural') != 'water')]))
for s in ('tartan', 'asphalt', 'grass', 'artificial_turf', 'clay', None): 
    a = pick(lambda t: t.get('leisure') in ('pitch', 'track') and (t.get('surface') if t.get('surface') in ('tartan', 'asphalt', 'grass', 'artificial_turf', 'clay') else None) == s)
    if a: zone('grass' if s == 'grass' else 'sport', 'pitch_' + (s or 'unknown'), unary_union(a), osm=s)
pg = unary_union(pick(lambda t: t.get('leisure') == 'playground')); shapely.prepare(pg)
SB = SOL.buffer(-.2, join_style=2)
# zones disjoint by order, holes for buildings
used = SB; ZZ = []
for k, s, g_, kw in Z:
    d = g_.intersection(CT).difference(used); d = d.buffer(-.04).buffer(.04, join_style=2).intersection(g_).difference(used); used = used.union(d); ZZ.append((k, s, d))
# --- raster labels for the rest --------------------------------------------------------------------------------
KIND = ['none', 'asphalt', 'sidewalk', 'cobble', 'grass', 'gravel', 'concrete', 'water', 'bed', 'playground', 'sport', 'rail']; LB = [('none', None)]
def lb(k, s=None):
    if (k, s) not in LB: LB.append((k, s))
    return LB.index((k, s))
ps = seg['psealed']; can = vh > 3; ps = np.where(cv2.dilate(can.astype('u1'), np.ones((5, 5), 'u1')) > 0, cv2.GaussianBlur(ps, (0, 0), 3.0), cv2.GaussianBlur(ps, (0, 0), 1.0))
def ln(f, w): return [LineString(way_pts(r)).buffer(w(t) if callable(w) else w, cap_style=1) for r, t in W.values() if f(t) and len(way_pts(r)) > 1 and t.get('tunnel') != 'yes' and float(t.get('layer', 0) or 0) >= 0]
def num(t, d):
    try: return float(t['width']) / 2
    except (KeyError, ValueError): return d
M = lambda q, at=False: rasterize(q, G4, all_touched=at) > 0
foot = lambda t: t.get('highway') in ('footway', 'path', 'cycleway', 'pedestrian', 'steps', 'track') and t.get('area') != 'yes'
GRV = ('fine_gravel', 'loose_fine_gravel', 'gravel', 'pebblestone', 'compacted', 'unpaved', 'ground', 'dirt'); PAV = ('paving_stones', 'sett', 'cobblestone')
ps = np.maximum(ps, np.where(M(ln(lambda t: foot(t) and t.get('surface') not in GRV + ('grass',), lambda t: num(t, .7))), .9, 0))       # mapped paths stay continuous under trees
wd = M(pick(lambda t: t.get('natural') == 'wood' or t.get('landuse') == 'forest')); sealed = (ps > .5) & (~wd | M(ln(foot, 1.3)) | (cv2.dilate(M([U]).astype('u1'), np.ones((17, 17), 'u1')) > 0))
zs = M([g_ for k, s, g_ in ZZ if k in ('asphalt', 'concrete')] + [SB]); n_, cc, st, _ = cv2.connectedComponentsWithStats((sealed | zs).astype('u1'), connectivity=8)        # islands of 'sealed' under trees are trunks and shade
tc = np.bincount(cc.ravel(), (can | wood0).ravel() if False else can.ravel().astype('f8'), n_) / np.maximum(st[:, 4], 1); kill = (st[:, 4] * G4 * G4 < 170) & ((tc > .25) | (st[:, 4] * G4 * G4 < 14)); kill[0] = False; sealed &= ~kill[cc] | M(ln(lambda t: foot(t) and t.get('surface') not in GRV + ('grass',), lambda t: num(t, .7)))
op = cv2.morphologyEx((sealed | zs).astype('u1'), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))); blob = sealed & can & (ps < .75) & (op == 0) & ~M(ln(foot, 1.5)); sealed &= ~blob
lab = np.full((H_, W_), lb('grass'), 'u1')
wood = M(pick(lambda t: t.get('natural') == 'wood' or t.get('landuse') == 'forest')); hedge = (cv2.GaussianBlur(((vh > .35) & (vh < 3.2)).astype('f4'), (0, 0), 1.6) > .3); lab[hedge] = lb('bed', 'shrub'); lab[wood] = lb('bed', 'wood')
cand = cv2.GaussianBlur(can.astype('f4'), (0, 0), 5) > .55; lab[cand & ~wood & (cv2.GaussianBlur(green, (0, 0), 3) < .05) & ~hedge & (lit > .7)] = lb('bed', 'undergrowth')
al = M(pick(lambda t: t.get('landuse') == 'allotments')); lab[al & ~sealed & (green < .12)] = lb('bed', 'garden')
# sealed typing: nearest mapped use
svc = [LineString(e['p'][:, :2]).buffer(e['w'] / 2 + 6) for e in net['E'] if e['t']['highway'] == 'service']; lab[sealed] = lb('asphalt', 'yard'); lab[sealed & M(svc)] = lb('asphalt', 'service')
sm = cv2.erode(sealed.astype('u1'), np.ones((9, 9), 'u1')); wide = cv2.dilate(sm, np.ones((11, 11), 'u1')) > 0                       # wider than ~2.3 m
blt = M([SOL.buffer(3.2)]); lab[sealed & ~wide] = lb('asphalt', 'path'); 
sv_ = cv2.dilate(cv2.erode((sealed | M([SB])).astype('u1') & ~M([SB]), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19))) > 0; lab[sealed & blt & ~sv_] = lb('concrete', 'apron')
park = pick(lambda t: t.get('amenity') == 'parking' and t.get('parking') in (None, 'surface', 'street_side')); 
lab[sealed & M(park + [bay_rect(b).buffer(.3) for b in bays])] = lb('asphalt', 'parking')
fa = pick(lambda t: t.get('highway') in ('footway', 'pedestrian') and (t.get('area') == 'yes' or t.get('type') == 'multipolygon')); ft = [t for a, t in AR if t.get('highway') in ('footway', 'pedestrian')]
for a, t in AR:
    if t.get('highway') in ('footway', 'pedestrian') and (t.get('area') == 'yes' or t.get('type') == 'multipolygon') and a.area > 10:
        s = t.get('surface', ''); lab[sealed & M([a])] = lb('cobble', 'plaza') if s in PAV else lb('concrete', 'plaza') if s in ('concrete', 'paved', 'concrete:plates') else lb('gravel', 'path') if s in GRV else lb('asphalt', 'plaza')
lab[sealed & M(ln(lambda t: foot(t) and t.get('footway') not in ('sidewalk', 'crossing') and t.get('surface') not in PAV, lambda t: max(1.5, num(t, 1.5))))] = lb('asphalt', 'path'); lab[sealed & M(ln(lambda t: foot(t) and t.get('surface') in PAV, 1.5))] = lb('cobble', 'path')
near = cv2.distanceTransform((~M([big])).astype('u1'), cv2.DIST_L2, 5) * G4
sw = M(ln(lambda t: t.get('footway') == 'sidewalk', 1.6)) | (near < 2.6); notpark = ~M(park) & ~M([bay_rect(b) for b in bays]); lab[sealed & sw & (near < 5.5) & notpark] = lb('sidewalk')
def warmway(r):                                # the photo decides whether a 'fine gravel' way is really light and warm today
    p = np.array(LineString(way_pts(r)).segmentize(1.).coords) if len(way_pts(r)) > 1 else np.zeros((0, 2)); p = p[(abs(p[:, 0]) < 539) & (p[:, 1] > -519) & (p[:, 1] < 479)]
    i, j = ((p[:, 1] - CTX[1]) * 4).astype(int), ((p[:, 0] - CTX[0]) * 4).astype(int); ok = lit[i, j] > .8; return ok.sum() < 4 or np.median(warm[i, j][ok]) > .045
gw_ = [LineString(way_pts(r)).buffer(num(t, 1.1)) for r, t in W.values() if foot(t) and t.get('surface') in GRV and t.get('highway') != 'track' and len(way_pts(r)) > 1 and warmway(r)]; lab[M(gw_)] = lb('gravel', 'path'); lab[M(ln(lambda t: t.get('highway') == 'track' and t.get('surface') in GRV + (None,), 1.5)) & ~sealed] = lb('gravel', 'path')
bright = cv2.GaussianBlur(((warm > .085) & (green < .05) & (L > 118) & (lit > .9) & ~can).astype('f4'), (0, 0), 1.2) > .5; bright &= ~M([SOL.buffer(2.5)]); lab[bright & (near > 1)] = lb('gravel', 'sand')
pm = M([pg]); lab[pm & bright] = lb('playground', 'chips'); ten = pm & sealed; lab[ten] = lb('playground', 'paved')
ctxm = ~(M([box(CORE[0] - 30, CORE[1] - 30, CORE[2] + 30, CORE[3] + 30)]))
# smooth labels (soft vote), coarser outside the core, sieve speckle
def vote(l, s): 
    best, arg = np.zeros(l.shape, 'f4'), np.zeros(l.shape, 'u1')
    for v in np.unique(l): q = cv2.GaussianBlur((l == v).astype('f4'), (0, 0), s); m = q > best; best[m] = q[m]; arg[m] = v
    return arg
a, b = vote(lab, 1.3), vote(lab, 4.); lab = np.where(ctxm, b, a).astype('u1'); zm = M([used]); lab[zm] = 0
s1 = sieve(lab, 40, connectivity=4); s2 = sieve(lab, 480, connectivity=4); lab = np.where(ctxm, s2, s1); lab[zm] = 0
# fill 2 px under the zones so raster edges end beyond the exact vector outline
idx = cv2.distanceTransformWithLabels((lab == 0).astype('u1'), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)[1]; src = lab[lab > 0]; lut = np.zeros(idx.max() + 1, 'u1'); lut[idx[lab > 0]] = src; full = lut[idx]; 
# --- shared-edge vectorisation ---------------------------------------------------------------------------------
# lattice edges between different labels -> chains between nodes
def chains(A):
    h, w = A.shape; v = A[:, 1:] != A[:, :-1]; hz = A[1:] != A[:-1]; E = []
    y, x = np.nonzero(v); e1 = np.stack([y * (w + 1) + x + 1, (y + 1) * (w + 1) + x + 1], 1); y, x = np.nonzero(hz); e2 = np.stack([(y + 1) * (w + 1) + x, (y + 1) * (w + 1) + x + 1], 1); E = np.r_[e1, e2]
    nb = collections.defaultdict(list); [(nb[a].append(b), nb[b].append(a)) for a, b in E.tolist()]; seen = set(); out = []
    def walk(a, b):
        c = [a, b]; seen.add((a, b)); seen.add((b, a))
        while len(nb[c[-1]]) == 2 and c[-1] != a:
            n = nb[c[-1]][0] if nb[c[-1]][0] != c[-2] else nb[c[-1]][1]
            if (c[-1], n) in seen: break
            seen.add((c[-1], n)); seen.add((n, c[-1])); c.append(n)
        return c
    for n, q in nb.items():
        if len(q) != 2:
            for m in q:
                if (n, m) not in seen: out.append(walk(n, m))
    for n, q in nb.items():
        for m in q:
            if (n, m) not in seen: out.append(walk(n, m))
    return [np.stack([np.array(c) % (w + 1), np.array(c) // (w + 1)], 1) * G4 + np.array(CTX[:2]) for c in out]
ch = chains(np.where(zm & (cv2.erode(zm.astype('u1'), np.ones((7, 7), 'u1')) > 0), 0, full)); print('chains', len(ch), sum(map(len, ch)))
def smooth(p):
    c = (p[0] == p[-1]).all(); q = p.astype(float)
    if len(p) > 4:                            # lattice midpoints kill the staircase, then a small moving average, ends fixed
        m = (q[1:] + q[:-1]) / 2; k = np.array([1, 2, 3, 2, 1]) / 9
        if c: pad = np.r_[m[-2:], m, m[:2]]; m = np.stack([np.convolve(pad[:, i], k, 'valid') for i in (0, 1)], 1); q = np.r_[m, m[:1]]
        else: pad = np.r_[q[:1], q[:1], m, q[-1:], q[-1:]]; m = np.stack([np.convolve(pad[:, i], k, 'valid') for i in (0, 1)], 1); q = np.r_[q[:1], m, q[-1:]]
    m = q.mean(0); tol = .15 if abs(m[0]) < 280 and abs(m[1]) < 230 else .6; l = LineString(q).simplify(tol); return l if l.length > 0 else LineString(p)
cl = [smooth(c) for c in ch]; zl = [shapely.boundary(d) for *_, d in ZZ if not d.is_empty] + [shapely.boundary(SB), shapely.boundary(CT)]
net_ = shapely.union_all([shapely.set_precision(shapely.multilinestrings([l for c in zl for l in lines(c)]), .002), shapely.set_precision(shapely.multilinestrings(cl), .002)], grid_size=.002); faces = [f for f in polygonize(lines(net_))]; print('faces', len(faces))
SBp, ZP = SB, [d for *_, d in ZZ]; shapely.prepare(SBp); [shapely.prepare(d) for d in ZP]
groups = collections.defaultdict(list); LBn = {}
for f in faces:
    c = f.representative_point()
    if SBp.contains(c): continue
    for (k, s, _), d in zip(ZZ, ZP):
        if d.contains(c): groups[k, s].append(f); break
    else:
        px = [c] + [Point(p) for p in (f.buffer(-.15).representative_point().coords if f.buffer(-.15).area > 0 else [])]; v = [int(full[min(H_ - 1, max(0, int((p.y - CTX[1]) / G4))), min(W_ - 1, max(0, int((p.x - CTX[0]) / G4)))]) for p in px]; groups[LB[v[-1]]].append(f)
out, tot = [], collections.Counter()
for (k, s), fs in groups.items():
    if k == 'none': print('none area', sum(f.area for f in fs)); continue
    g_ = shapely.union_all(fs)
    if s in ('road', 'service'): g_ = g_.difference(SOL.buffer(.01, join_style=2))      # no carriageway below walls (other ground laps 0.2 m under them)
    for p in polys(g_):
        if p.area < .08: continue
        p = shapely.set_precision(p, .01)                        # valid after rounding to centimetres
        if p.geom_type != 'Polygon': p = max(polys(p), key=lambda a: a.area, default=None)
        if p is None: continue
        h = [r for r in p.interiors if Polygon(r).area > .02]; out.append({'kind': k, **({'sub': s} if s else {}), 'ring': rnd(cw(p.exterior.coords)), 'holes': [rnd(cw(r.coords)) for r in h]}); tot[k, s] += p.area
save('landcover.json', out); print(len(out), 'verts', sum(len(p['ring']) + sum(map(len, p.get('holes', []))) for p in out)); print({f'{k}/{s}': round(v) for (k, s), v in tot.most_common()})
# --- class raster ----------------------------------------------------------------------------------------------
G_ = collections.defaultdict(list); [G_[p['kind']].append(Polygon(p['ring'], p.get('holes', []))) for p in out]
m = rasterize([q for k in G_ for q in G_[k]], G4, values=[KIND.index(k) for k in G_ for _ in G_[k]])
from PIL import Image
im = Image.fromarray(m, 'P'); pal = [0, 0, 0, 90, 90, 95, 150, 150, 150, 170, 140, 110, 90, 150, 60, 200, 185, 140, 180, 180, 178, 60, 110, 170, 60, 95, 40, 200, 140, 80, 170, 80, 60, 110, 90, 80]; im.putpalette(pal + [0] * (768 - len(pal))); im.save(OUT + 'groundmask.png', optimize=True); print('mask KB', os.path.getsize(OUT + 'groundmask.png') // 1024)
# --- kerbs -----------------------------------------------------------------------------------------------------
bb = big.boundary.buffer(.35); K = []; cr = unary_union([c['ln'].buffer(c['width'] / 2 + .3, cap_style=3) for c in net['cross']]); kid = {n: i for i, n in enumerate(KIND)}
for l in lines(linemerge([q for q in lines(U.boundary.intersection(bb).difference(CT.boundary.buffer(.2)))])):
    if l.length < 1: continue
    for low, part in ((True, l.intersection(cr)), (False, l.difference(cr))):
        for q in lines(part):
            if q.length < .8: continue
            s = np.arange(0, q.length, 1.); run, cur = [], None
            for v in list(s) + [q.length]:
                a, b = (np.array(q.interpolate(min(max(0, v + d), q.length)).coords[0]) for d in (-.3, .3)); t = (b - a) / max(np.hypot(*(b - a)), 1e-9); c = (a + b) / 2; nn = np.array([-t[1], t[0]])
                o = [m[int(np.clip((p[1] - CTX[1]) / G4, 0, H_ - 1)), int(np.clip((p[0] - CTX[0]) / G4, 0, W_ - 1))] for p in (c + nn * .7, c - nn * .7)]; inside_ = U.contains(Point(c + nn * .3)); k = KIND[o[1] if inside_ else o[0]]
                h = .02 if low else 0. if k in ('none', 'rail') else .03 if k == 'asphalt' else .1
                if h != cur and run and len(run) > 1: K.append({'h': cur, 'pts': run}); run = [run[-1]]
                cur = h; run.append([float(x) for x in c])
            if len(run) > 1: K.append({'h': cur, 'pts': run})
K = [{'h': k['h'], 'pts': rnd(list(map(list, LineString(k['pts']).simplify(.03).coords)))} for k in K if k['h'] and k['h'] > 0]; json.dump(K, open(TMP + 'kerbs.json', 'w')); print('kerbs', len(K), round(sum(LineString(k['pts']).length for k in K)))
