"""Parking bays: parked cars found in the 2023 LiDAR (class 1 points 0.5..2.4 m above ground on sealed surface) anchor the bays;
gaps in a row and row ends inside OSM car parks are filled. -> test-out/geo/parking.json"""
from common import *
import pickle, cv2, math, shapely
from shapely.geometry import Polygon, box, Point
from shapely.strtree import STRtree
from shapely import affinity
net = pickle.load(open(TMP + 'net.pkl', 'rb')); seg = np.load(RAW + 'segment.npz'); PS, VH = seg['psealed'], seg['vh']; N, W, R = osm()
r = .2; nx, nz = int(1100 / r), int(1000 / r); a = np.load(RAW + 'other.npy'); h = a[:, 2] - sample(dtm(), a[:, 0] + CTX[0], a[:, 1] + CTX[1]); a = a[(h > .45) & (h < 2.3)]
ix = np.clip((a[:, 1] / r).astype(int), 0, nz - 1) * nx + np.clip((a[:, 0] / r).astype(int), 0, nx - 1); M = (np.bincount(ix, minlength=nx * nz).reshape(nz, nx) > 0).astype('u1')
gr_ = np.load(RAW + 'ground.npy', mmap_mode='r'); gi = np.clip((gr_[:, 1] / r).astype(int), 0, nz - 1) * nx + np.clip((gr_[:, 0] / r).astype(int), 0, nx - 1); gc = np.bincount(gi, minlength=nx * nz).reshape(nz, nx).astype('f4')
SB = cv2.dilate(rasterize([net['SOLID'].buffer(.4)], r), np.ones((3, 3), 'u1')) > 0; veg = cv2.dilate(cv2.resize((VH > 2.5).astype('u1'), (nx, nz), interpolation=cv2.INTER_NEAREST), np.ones((3, 3), 'u1')) > 0
void = ((cv2.GaussianBlur((gc > 0).astype('f4'), (0, 0), 1.0) < .22) & ~SB & ~veg).astype('u1')      # vehicle shadows in the point cloud: no ground return at all
M0 = cv2.morphologyEx(M, cv2.MORPH_CLOSE, np.ones((3, 3), 'u1')); M = ((M0 > 0) & ~SB).astype('u1') | void
q25 = lambda A, x, z: A[int(np.clip((z - CTX[1]) * 4, 0, 3999)), int(np.clip((x - CTX[0]) * 4, 0, 4399))]
SOL = net['SOLID']; shapely.prepare(SOL); roads = [e for e in net['E']]; RT = STRtree([e['poly'] for e in roads]); cars = []
import collections
for M in (M, ((M0 > 0) & ~SB).astype('u1')):        # combined mask first, then vehicle returns alone
    M = cv2.morphologyEx(M, cv2.MORPH_OPEN, np.ones((3, 3), 'u1')); n, lab, st, cen = cv2.connectedComponentsWithStats(M, connectivity=4)
    for i in range(1, n):
        A = st[i, 4] * r * r
        if not 3.5 < A < 30: continue
        x0, y0, w, hh = st[i, :4]; yy, xx = np.nonzero(lab[y0:y0 + hh, x0:x0 + w] == i); pts = np.stack([xx + x0, yy + y0], 1).astype('f4') * r; (cx, cz), (u, v), ang = cv2.minAreaRect(pts); L, B_ = max(u, v) + r, min(u, v) + r; t = math.radians(ang + (0 if u >= v else 90))
        fx, fz = math.cos(t), math.sin(t); cx += CTX[0]; cz += CTX[1]
        if A / (L * B_) < .55: continue
        k = 1
        if 3.3 < L < 5.6 and 1.4 < B_ < 2.35: lst = [(cx, cz, fx, fz)]
        elif 3.6 < B_ < 5.4 and L >= 3.8 and L < 14:       # merged neighbours side by side
            k = round(L / 2.45); lst = [(cx + fx * (j - (k - 1) / 2) * L / k, cz + fz * (j - (k - 1) / 2) * L / k, -fz, fx) for j in range(k)]
        else: continue
        for x, z, fx, fz in lst:
            if min(max(q25(PS, x + a * fz + b * fx, z - a * fx + b * fz) for a in (-1.5, -1.9)) for b in (-1, 1)) < .5 and min(max(q25(PS, x + a * fz + b * fx, z - a * fx + b * fz) for a in (1.5, 1.9)) for b in (-1, 1)) < .5: continue
            if max(q25(PS, x + b * fx, z + b * fz) for b in (-3, 3)) < .5: continue
            if SOL.distance(Point(x, z)) < .8 : continue
            cars.append([x, z, math.atan2(fx, fz) % math.pi])
cars = np.array(cars); print('cars detected', len(cars))
ax, ad = [], []
for e in roads:                                # road axes, to align headings
    p = e['p'][:, :2]; c = (p[1:] + p[:-1]) / 2; d = np.diff(p, axis=0); ax.append(c); ad.append(np.arctan2(d[:, 0], d[:, 1]))
ax, ad = np.concatenate(ax), np.concatenate(ad)
from scipy.spatial import cKDTree
park = shapely.union_all([Polygon(way_pts(r_)).buffer(0) for i, (r_, t) in W.items() if t.get('amenity') == 'parking' and t.get('parking') in (None, 'surface', 'street_side') and len(way_pts(r_)) > 3]); shapely.prepare(park)
KR = cKDTree(ax); cars = cars[(KR.query(cars[:, :2])[0] < 11) | shapely.contains_xy(park, cars[:, 0], cars[:, 1])]; KC = cKDTree(cars[:, :2]); ang = lambda a, b: abs((a - b + math.pi / 2) % math.pi - math.pi / 2)
bays = []
H = cars[:, 2].copy()
for it in range(3):                            # smooth headings with row neighbours
    H = np.array([.5 * math.atan2(s := sum(math.sin(2 * H[j]) for j in nb), c := sum(math.cos(2 * H[j]) for j in nb)) % math.pi for i, _ in enumerate(H) for nb in [[j for j in KC.query_ball_point(cars[i, :2], 8) if ang(H[i], H[j]) < .25]]])
def rect(x, z, h, L=5., w=2.4): f = np.array([math.sin(h), math.cos(h)]); s = np.array([f[1], -f[0]]); c = np.array([x, z]); return Polygon([c + f * a * L / 2 + s * b * w / 2 for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1))])
axes = []                                      # narrow driving strip that must stay free
from shapely.geometry import LineString
strip = shapely.union_all([LineString(e['p'][:, :2]).buffer(min(1.5, e['w'] / 2 - .2) if e['t']['highway'] == 'service' else min(2.6, e['w'] / 2 - .3)) for e in roads]); shapely.prepare(strip); cr = shapely.union_all([c['ln'].buffer(2.2, cap_style=2) for c in net['cross']]); shapely.prepare(cr)
with rasterio.open(RAW + 'ortho10.tif') as d: OO = d.read().astype('i2'); ob = d.bounds
YL = ((OO[0] + OO[1]) / 2 - OO[2]).astype('f4'); YL = np.maximum(YL - cv2.blur(YL, (15, 15)), 0); BR = OO.mean(0).astype('f4'); BR = np.maximum(BR - cv2.blur(BR, (15, 15)), 0)
def lines_at(x, z, h, L=5., w=2.5):            # painted bay lines: both long sides must carry a thin yellow (or white) stripe
    f = np.array([math.sin(h), math.cos(h)]); s = np.array([f[1], -f[0]]); u = np.linspace(-L * .35, L * .35, 30)[:, None]; r_ = []
    for sg in (-1, 1):
        v = []
        for o in np.arange(-.35, .36, .1):
            q = np.array([x, z]) + f * u + s * sg * (w / 2 + o); i, j = ((q[:, 0] + E0 - ob.left) * 10).astype(int), ((q[:, 1] - N0 + ob.top) * 10).astype(int)
            if i.min() < 0 or j.min() < 0 or i.max() >= OO.shape[2] or j.max() >= OO.shape[1]: return 0
            v.append(max((YL[j, i] > 9).mean(), (BR[j, i] > 22).mean()))
        r_.append(max(v))
    return min(r_)
out, geo = [], []; grid = collections.defaultdict(list)
def add(x, z, h, occ, tol=.35, need=.55, par=False):
    L = 5.6 if par else 5.; w = 2.1 if par else 2.4; p = rect(x, z, h, L, w); sm = rect(x, z, h, 4.2, 1.7)
    if SOL.intersects(p.buffer(.1)) and SOL.intersection(p).area > .15: return False
    if strip.intersection(sm).area > .6 or cr.intersects(sm): return False
    if not (CTX[0] + 4 < x < CTX[2] - 4 and CTX[1] + 4 < z < CTX[3] - 4): return False
    k = (int(x // 6), int(z // 6))
    for a in range(-1, 2):
        for b in range(-1, 2):
            for q in grid[k[0] + a, k[1] + b]:
                if geo[q].intersection(p).area > tol * w: return False
    s = np.mean([q25(PS, *c) for c in np.array(sm.exterior.coords[:4])] + [q25(PS, x, z)])
    if s < need: return False
    grid[k].append(len(out)); geo.append(p); out.append({'x': x, 'z': z, 'heading': h, 'len': L, 'wid': w, 'occupied': occ, 'par': par}); return True
def along(x, z, h):                            # kerb-side parallel parking?
    d, k = KR.query((x, z)); return d < 6 and ang(h, ad[k]) < .3
def lonely(i):
    if shapely.contains_xy(park, *cars[i, :2]) or along(cars[i, 0], cars[i, 1], H[i]): return False
    return not any(j != i and ang(H[i], H[j]) < .2 for j in KC.query_ball_point(cars[i, :2], 5.6))
for i in np.argsort([-len(KC.query_ball_point(c[:2], 7)) for c in cars]): lonely(i) or add(cars[i, 0], cars[i, 1], H[i], True, tol=.7, need=.0, par=along(cars[i, 0], cars[i, 1], H[i]))
base = len(out)
def nb_rows(par):
    step = 6. if par else 2.5; cs = [o for o in out[:base] if o['par'] == par]
    if not cs: return
    K = cKDTree([(o['x'], o['z']) for o in cs])
    for o in cs:
        f = np.array([math.sin(o['heading']), math.cos(o['heading'])]); d = f if par else np.array([f[1], -f[0]]); c = np.array([o['x'], o['z']])
        for j in K.query_ball_point(c, step * 9):
            q = cs[j]; v = np.array([q['x'], q['z']]) - c; s = v @ d; t = abs(v @ np.array([-d[1], d[0]]))
            if s < step * 1.5 or t > .8 + .03 * s or ang(o['heading'], q['heading']) > .14: continue
            k = round(s / step)
            if par and k > 4: continue
            if abs(s / k - step) > .25 * step / 2.5: continue
            for m in range(1, k): p = c + v * m / k; add(p[0], p[1], o['heading'], False, par=par, need=.7)
        for sg in (-1, 1):
            for m in range(1, 9):
                p = c + d * sg * step * m
                if not (shapely.contains_xy(park, *p) or lines_at(*p, o['heading']) > .55): break
                if not add(p[0], p[1], o['heading'], False, par=par, need=.8) and m > 1: break
nb_rows(False); nb_rows(True)
# bay orientation: nose points away from the driving lane (+ = direction a parked, nose-in car faces); parallel: along the right-hand lane
for o in out:
    d, k = KR.query((o['x'], o['z'])); v = np.array([o['x'], o['z']]) - ax[k]; f = np.array([math.sin(o['heading']), math.cos(o['heading'])])
    if o['par']: t = np.array([math.sin(ad[k]), math.cos(ad[k])]); right = (t[0] * v[1] - t[1] * v[0]) > 0; w = t if right else -t; o['heading'] += 0 if f @ w > 0 else math.pi
    elif f @ v < 0: o['heading'] += math.pi
    o['heading'] = (o['heading'] + math.pi) % (2 * math.pi) - math.pi; o['y'] = ground(o['x'], o['z']); o['kind'] = 'parallel' if o.pop('par') else 'perpendicular'
json.dump([{k: rnd(o[k], 3 if k == 'heading' else 2) for k in ('x', 'y', 'z', 'heading', 'len', 'wid', 'kind', 'occupied')} for o in out], open(TMP + 'parking.json', 'w')); print('bays', len(out), 'occupied', base, collections.Counter(o['kind'] for o in out), 'core', sum(abs(o['x']) < 250 and abs(o['z']) < 200 for o in out))
