"""furniture.json: street furniture mapped in OSM plus masts seen by the LiDAR. {points:[{kind,x,y,z,heading?,...}], lines:[{kind,h,pts}]}"""
from common import *
import collections, pickle, shapely, shapely.ops
from shapely.geometry import Point, LineString
from scipy.spatial import cKDTree
N, W, R = osm(); net = pickle.load(open(TMP + 'net.pkl', 'rb')); U = net['U']; B = shapely.union_all([shapely.Polygon(b['ring']) for b in load('buildings.json') if not b.get('open')]); r = json.load(open(TMP + 'roads_part.json')); foot = json.load(open(TMP + 'foot.json'))['foot']
inside = lambda x, z: CTX[0] + 1 < x < CTX[2] - 1 and CTX[1] + 1 < z < CTX[3] - 1
def kind(t):
    a, h = t.get('amenity'), t.get('highway')
    for k, v in (('bench', a == 'bench'), ('bin', a == 'waste_basket'), ('recycling', a == 'recycling'), ('lamp', h == 'street_lamp'), ('bicycle_parking', a == 'bicycle_parking'), ('shelter', a == 'shelter' and t.get('shelter_type') == 'public_transport'), ('fountain', a == 'fountain' or a == 'drinking_water'),
                 ('post_box', a == 'post_box'), ('vending', a == 'vending_machine'), ('hydrant', t.get('emergency') == 'fire_hydrant'), ('bollard', t.get('barrier') == 'bollard'), ('barrier_gate', t.get('barrier') in ('lift_gate', 'gate', 'swing_gate')), ('flagpole', t.get('man_made') == 'flagpole'), ('board', t.get('tourism') == 'information' or t.get('advertising')), ('clock', a == 'clock'), ('table', t.get('leisure') == 'picnic_table'), ('street_cabinet', t.get('man_made') == 'street_cabinet'), ('playground', t.get('playground')), ('artwork', t.get('tourism') == 'artwork'), ('crossing_island', t.get('traffic_calming') == 'island')):
        if v: return k
P = []; drop = collections.Counter(); ax = [LineString([p[::2] for p in q['pts']]) for q in r['roads']]; fe = [LineString([foot['nodes'][a][::2], foot['nodes'][b][::2]]) for a, b, k in foot['edges'] if foot['nodes'][a] != foot['nodes'][b]]; T = shapely.STRtree(ax + fe)
def put(k, x, z, t, hd=None):
    if not inside(x, z): return
    p = Point(x, z)
    if k not in ('crossing_island', 'barrier_gate') and U.contains(p):        # off the carriageway; mapping errors above 2 m are dropped
        q = shapely.ops.nearest_points(U.boundary, p)[0]; d = q.distance(p)
        if d > 2: drop[k + ' on road'] += 1; return
        x, z = q.x + (q.x - x) / max(d, .01) * .45, q.y + (q.y - z) / max(d, .01) * .45
    if B.contains(Point(x, z)): drop[k + ' in building'] += 1; return
    if t.get('direction', '').replace('.', '').isdigit(): hd = math.pi - math.radians(float(t['direction']))     # compass bearing -> game heading
    if hd is None:                                          # face the nearest road or path
        g_ = (ax + fe)[T.nearest(Point(x, z))]; q = shapely.ops.nearest_points(g_, Point(x, z))[0]; hd = math.atan2(q.x - x, q.y - z)
    P.append({'kind': k, 'x': rnd(x), 'y': rnd(ground(x, z)), 'z': rnd(z), 'heading': rnd((hd + math.pi) % (2 * math.pi) - math.pi, 3), **{b: t[a] for a, b in (('backrest', 'backrest'), ('capacity', 'capacity'), ('playground', 'type'), ('name', 'name'), ('artwork_type', 'type'), ('recycling_type', 'type')) if t.get(a)}})
import math
for x, z, t in N.values():
    k = kind(t); k and put(k, x, z, t)
L = []; HB = {'hedge': 1.4, 'fence': 1.2, 'wall': 1., 'retaining_wall': .8, 'guard_rail': .75, 'handrail': 1.}
for i, (rf, t) in W.items():
    w = way_pts(rf)
    if len(w) < 2: continue
    k = kind(t)
    if k and not t.get('building'):
        c = np.mean(w[:-1] if len(w) > 3 else w, 0); hd = None
        if k in ('shelter', 'bicycle_parking') and len(w) > 3: m = np.array(shapely.Polygon(w).minimum_rotated_rectangle.exterior.coords); e = m[1] - m[0] if np.hypot(*(m[1] - m[0])) > np.hypot(*(m[2] - m[1])) else m[2] - m[1]; hd = math.atan2(-e[1], e[0]); hd = None if k == 'shelter' else hd
        put(k, *c, t, hd)
    if t.get('barrier') in HB:
        try: h = float(t.get('height', HB[t['barrier']]).split(' ')[0]) if isinstance(t.get('height'), str) else HB[t['barrier']]
        except ValueError: h = HB[t['barrier']]
        for q in lines(LineString(w).intersection(shapely.box(*CTX)).difference(U).difference(B.buffer(.05))):
            if q.length > .8: L.append({'kind': t['barrier'], 'h': rnd(min(h, 6)), 'pts': [[rnd(a), rnd(ground(a, b)), rnd(b)] for a, b in q.segmentize(8).simplify(.05).coords]})
lamps = [(p['x'], p['z']) for p in P if p['kind'] == 'lamp']; tram = shapely.union_all([LineString([p[::2] for p in t['pts']]) for t in r['tram'] + r['rails']])
for p in json.load(open(TMP + 'poles.json')):
    d = tram.distance(Point(p['x'], p['z'])); dl = cKDTree(lamps).query((p['x'], p['z']))[0]
    if dl > 3 and 1.2 < d < 6 and 5 < p['h'] < 12: P.append({'kind': 'catenary_mast', 'x': rnd(p['x']), 'y': rnd(p['y']), 'z': rnd(p['z']), 'h': rnd(p['h'], 1)})
save('furniture.json', {'points': P, 'lines': L}); print(collections.Counter(p['kind'] for p in P), collections.Counter(l['kind'] for l in L), 'dropped', dict(drop))
