"""trees.json from the LiDAR vegetation class: canopy height model -> local maxima -> watershed crowns; OSM trees add species hints."""
from common import *
import cv2, collections, shapely, shapely.ops
from skimage.feature import peak_local_max
from skimage.segmentation import watershed
from shapely.geometry import Point
import pickle
from scipy.spatial import cKDTree
seg = dict(np.load(RAW + 'segment.npz')); vh, green, lit, L = seg['vh'], seg['green'], seg['lit'], seg['L']; N, W, R = osm(); U = pickle.load(open(TMP + 'net.pkl', 'rb'))['U']
c = cv2.morphologyEx(np.where((vh > 2) & (vh < 45), vh, 0), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))); sB = rasterize([shapely.Polygon(b['ring']).buffer(.8) for b in load('buildings.json')], .25) > 0
mask = (cv2.GaussianBlur((vh > 2).astype('f4'), (0, 0), 1.6) > .22); mask &= ~(sB & (cv2.GaussianBlur((vh > 2).astype('f4'), (0, 0), 3) < .5)); s1, s2 = cv2.GaussianBlur(c, (0, 0), 2.2), cv2.GaussianBlur(c, (0, 0), 5)
S = np.where(s2 > 11, s2, s1 * .5 + s2 * .5) * mask; pk = peak_local_max(S, min_distance=7, threshold_abs=1.7, exclude_border=12); mk = np.zeros(S.shape, 'i4'); mk[tuple(pk.T)] = np.arange(1, len(pk) + 1); ws = watershed(-S, mk, mask=mask); print('peaks', len(pk))
n = len(pk) + 1; A = np.bincount(ws.ravel(), minlength=n) * .0625; yy, xx = np.indices(ws.shape); w = np.where(vh > 0, 1, .05); sw = np.bincount(ws.ravel(), w.ravel(), n); cx, cy = np.bincount(ws.ravel(), (w * xx).ravel(), n) / sw, np.bincount(ws.ravel(), (w * yy).ravel(), n) / sw
o = np.argsort(ws.ravel(), kind='stable'); lo = np.searchsorted(ws.ravel()[o], np.arange(n + 1)); V, GR, LI, LL = vh.ravel(), green.ravel(), lit.ravel(), L.ravel(); tr = []
OT = [(x, z, t) for x, z, t in N.values() if t.get('natural') == 'tree' and CTX[0] < x < CTX[2] and CTX[1] < z < CTX[3]]; K = cKDTree([(x, z) for x, z, t in OT]); wp = [shapely.Polygon(way_pts(r)).buffer(0) for r, t in W.values() if (t.get('natural') == 'wood' or t.get('landuse') == 'forest') and len(way_pts(r)) > 3]
for m, t in R.values():
    if t.get('natural') == 'wood' or t.get('landuse') == 'forest': wp += list(shapely.ops.polygonize(shapely.ops.linemerge([shapely.LineString(way_pts(W[i][0])) for ty, i, ro in m if ty == 'way' and ro == 'outer' and i in W and len(way_pts(W[i][0])) > 1] + [shapely.LineString([(9e5, 0), (9e5, 1)])])))
wood = rasterize(wp, .25) > 0; LAMP = cKDTree([(x, z) for x, z, t in N.values() if t.get('highway') == 'street_lamp']); TK = cKDTree([(a[0], a[1]) for a in tr_pts]) if (tr_pts := []) else None; poles = []
for i in range(1, n):
    q = o[lo[i]:lo[i + 1]]; v = V[q]; v = v[v > 1.5]
    if len(v) < 8 or A[i] < 1.2: continue
    h = float(np.percentile(v, 99.5)); 
    if h < 2.4: continue
    x, z = CTX[0] + (cx[i] + .5) * .25, CTX[1] + (cy[i] + .5) * .25; px, pz = CTX[0] + (pk[i - 1][1] + .5) * .25, CTX[1] + (pk[i - 1][0] + .5) * .25; x, z = .6 * x + .4 * px, .6 * z + .4 * pz; r = float(np.sqrt(A[i] / np.pi)) * 1.06
    lm = LI[q] > .6; g_ = float(np.median(GR[q][lm])) if lm.sum() > 6 else None; br = float(np.median(LL[q][lm])) if lm.sum() > 6 else None
    yz, xz = np.divmod(q, W_ := vh.shape[1]); d = np.hypot(xz * .25 + CTX[0] - px, yz * .25 + CTX[1] - pz); vv = V[q]; m = vv > 1.5; rr = d[m] / max(r, .5); inner, outer = vv[m][rr < .35], vv[m][rr > .8]; taper = (np.percentile(inner, 90) - np.percentile(outer, 75)) / h if len(inner) > 3 and len(outer) > 3 else 0
    dens = len(v) * .0625 / A[i]; tr.append([x, z, h, min(r, .55 * h + 1.2), taper, g_, br, dens, bool(wood[int(cy[i]), int(cx[i])])])
SOLB = shapely.union_all([shapely.Polygon(b['ring']).buffer(.05) for b in load('buildings.json') if not b.get('open')]); shapely.prepare(SOLB); out, used = [], set(); cnt = collections.Counter()
for x, z, h, r, tp, g_, br, dens, wd in tr:
    kind, src = None, 'form'; d, k = K.query((x, z)); ti = OT[k][2] if d < max(1.8, min(r, 3.5)) and k not in used else None
    if ti is not None: used.add(k); lt = ti.get('leaf_type') or ''; ge = (ti.get('genus') or ti.get('species') or ti.get('taxon') or '').split(' ')[0]; x, z = (OT[k][:2] if not wd and d < 2.5 else (x, z)); kind = 'conifer' if lt == 'needleleaved' or ge in ('Picea', 'Abies', 'Pinus', 'Larix', 'Cedrus', 'Taxus', 'Thuja', 'Pseudotsuga', 'Sequoiadendron') else 'broad' if lt == 'broadleaved' or ge else None; src = 'osm' if kind else src
    if ti is None and r < 1.3 and (h / r > 5.2 or LAMP.query((x, z))[0] < 1.8) and not wd:      # lamp posts and catenary masts classified as vegetation
        poles.append({'x': x, 'y': ground(x, z), 'z': z, 'h': h, 'lamp': bool(LAMP.query((x, z))[0] < 2.5)}); continue
    if h / max(r, .1) > 6 and h > 7 and r >= .9 and not wd and sum(abs(q[0] - x) < 6 and abs(q[1] - z) < 6 for q in tr) < 4: kind = 'columnar'
    if kind is None: kind = 'conifer' if (tp > .42 and h > 8 and h / r > 3.0) or (g_ is not None and br < 72 and tp > .33 and h > 8 and dens > .45) else 'broad'
    if not wd and U.contains(Point(x, z)):        # a trunk never stands on the carriageway
        u = np.array(shapely.ops.nearest_points(U.boundary, Point(x, z))[0].coords[0]); v = u - np.array([x, z]); l = np.hypot(*v)
        if l > 3: cnt['on road'] += 1; continue
        x, z = u + v / max(l, 1e-6) * .6
    if SOLB.contains(Point(x, z)):
        u = shapely.ops.nearest_points(SOLB.boundary, Point(x, z))[0]; v = np.array([u.x - x, u.y - z]); l = np.hypot(*v)
        if l > 2.2: cnt['in building'] += 1; continue
        x, z = np.array([x, z]) + v / max(l, 1e-6) * (l + .5)
    y = ground(x, z); leaf = None if g_ is None else 'bare' if g_ < .03 else 'leafy'; out.append({'x': x, 'y': y, 'z': z, 'h': h, 'crownR': r, 'kind': kind, 'wood': wd or None, 'src': src if src == 'osm' else None, 'genus': (ti or {}).get('genus')})
# street / park trees mapped in OSM that the 2023 flight missed or that stand too close together
P = cKDTree([(t['x'], t['z']) for t in out]); add = 0
for k, (x, z, t) in enumerate(OT):
    if k in used: continue
    d, j = P.query((x, z))
    if d < max(1.5, .6 * out[j]['crownR']) or U.contains(Point(x, z)) or SOLB.contains(Point(x, z)): continue
    i, jx = int((z - CTX[1]) * 4), int((x - CTX[0]) * 4); hh = vh[max(0, i - 6):i + 7, max(0, jx - 6):jx + 7].max()
    if hh < 2.4: continue
    out.append({'x': x, 'y': ground(x, z), 'z': z, 'h': float(hh), 'crownR': float(np.clip(hh * .25, .8, 4)), 'kind': 'broad', 'wood': None, 'src': 'osm', 'genus': t.get('genus')}); add += 1
json.dump(rnd([{k: float(v) if k != 'lamp' else v for k, v in p.items()} for p in poles]) if False else [{k: rnd(v) for k, v in p.items()} for p in poles], open(TMP + 'poles.json', 'w')); print('poles', len(poles), 'near lamps', sum(p['lamp'] for p in poles)); out.sort(key=lambda t: (t['x'] // 50, t['z'] // 50)); save('trees.json', [{k: rnd(v) for k, v in t.items() if v is not None} for t in out]); print('trees', len(out), 'from OSM only', add, 'matched OSM', len(used), '/', len(OT), collections.Counter(t['kind'] for t in out), dict(cnt), 'h', np.percentile([t['h'] for t in out], (5, 50, 95)).round(1), 'core', sum(abs(t['x']) < 250 and abs(t['z']) < 200 for t in out))
