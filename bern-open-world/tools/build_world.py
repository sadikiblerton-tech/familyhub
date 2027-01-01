#!/usr/bin/env python3
"""Builds the game world data for BERN - OPEN WORLD from open geodata.

Inputs (in raw/):
  osm_*.json      OpenStreetMap extracts (c) OpenStreetMap contributors, ODbL 1.0
  swissalti3d_*   swisstopo swissALTI3D 2 m terrain model (Open Government Data)
Outputs (in public/data/):
  world.json      buildings, roads, rails, areas, points, river centre lines
  terrain.bin     uint16 heights (cm above BASE_ALT) + uint16 water level grid
"""
import glob, json, math, os, sys, collections, hashlib
import numpy as np
import tifffile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'raw')
OUT = os.path.join(ROOT, 'public', 'data')

# World rectangle in LV95 (EPSG:2056)
E_MIN, E_MAX = 2599500.0, 2601650.0
N_MIN, N_MAX = 1198800.0, 1200150.0
E0, N0 = 2600600.0, 1199500.0      # game origin
BASE_ALT = 480.0
CELL = 2.0
GW = int((E_MAX - E_MIN) / CELL)   # 1075
GH = int((N_MAX - N_MIN) / CELL)   # 675
X_MIN, X_MAX = E_MIN - E0, E_MAX - E0
Z_MIN, Z_MAX = N0 - N_MAX, N0 - N_MIN


def wgs_to_lv95(lat, lon):
    p = (lat * 3600 - 169028.66) / 10000.0
    l = (lon * 3600 - 26782.5) / 10000.0
    e = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3
    n = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3
    return e, n


def to_game(lat, lon):
    e, n = wgs_to_lv95(lat, lon)
    return e - E0, N0 - n


# ---------------------------------------------------------------- terrain
def load_dem():
    dem = np.full((GH, GW), np.nan, dtype=np.float32)
    for f in glob.glob(os.path.join(RAW, 'swissalti3d_*.tif')):
        with tifffile.TiffFile(f) as t:
            p = t.pages[0]
            tp = p.tags['ModelTiepointTag'].value
            te, tn = tp[3], tp[4]          # top-left corner
            a = p.asarray()
        h, w = a.shape
        # tile pixel (r,c) -> E = te + c*2, N = tn - r*2 ; grid (j,i) -> E = E_MIN+i*2, N = N_MAX - j*2
        i0 = int(round((te - E_MIN) / CELL)); j0 = int(round((N_MAX - tn) / CELL))
        si0, sj0 = max(0, -i0), max(0, -j0)
        di0, dj0 = max(0, i0), max(0, j0)
        ww = min(w - si0, GW - di0); hh = min(h - sj0, GH - dj0)
        if ww <= 0 or hh <= 0:
            continue
        dem[dj0:dj0 + hh, di0:di0 + ww] = a[sj0:sj0 + hh, si0:si0 + ww]
    assert not np.isnan(dem).any(), 'DEM has holes'
    return dem


DEM = load_dem()


def ground(x, z):
    """Bilinear terrain height (metres above BASE_ALT) at game coords."""
    fx = (x - X_MIN) / CELL - 0.5
    fz = (z - Z_MIN) / CELL - 0.5
    fx = min(max(fx, 0), GW - 1.001); fz = min(max(fz, 0), GH - 1.001)
    i, j = int(fx), int(fz)
    tx, tz = fx - i, fz - j
    a = DEM[j, i] * (1 - tx) + DEM[j, i + 1] * tx
    b = DEM[j + 1, i] * (1 - tx) + DEM[j + 1, i + 1] * tx
    return float(a * (1 - tz) + b * tz) - BASE_ALT


def inside(x, z, m=0.0):
    return X_MIN + m <= x <= X_MAX - m and Z_MIN + m <= z <= Z_MAX - m


# ---------------------------------------------------------------- osm
N, W, R = {}, {}, {}
for f in glob.glob(os.path.join(RAW, 'osm_*.json')):
    for e in json.load(open(f))['elements']:
        {'node': N, 'way': W, 'relation': R}[e['type']][e['id']] = e
P = {i: to_game(n['lat'], n['lon']) for i, n in N.items()}
print('osm', len(N), len(W), len(R))


def ring_of(way):
    ids = way['nodes']
    if len(ids) < 4 or ids[0] != ids[-1]:
        return None
    return [P[i] for i in ids[:-1] if i in P]


def area_centroid(r):
    a = cx = cz = 0.0
    for k in range(len(r)):
        x0, z0 = r[k]; x1, z1 = r[(k + 1) % len(r)]
        c = x0 * z1 - x1 * z0
        a += c; cx += (x0 + x1) * c; cz += (z0 + z1) * c
    if abs(a) < 1e-6:
        return 0.0, r[0][0], r[0][1]
    return abs(a) / 2, cx / (3 * a), cz / (3 * a)


def pip(x, z, r):
    c = False
    j = len(r) - 1
    for i in range(len(r)):
        xi, zi = r[i]; xj, zj = r[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            c = not c
        j = i
    return c


def assemble(way_ids):
    """Join ways into closed rings."""
    segs = [list(W[i]['nodes']) for i in way_ids if i in W]
    rings = []
    while segs:
        cur = segs.pop(0)
        changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for k, s in enumerate(segs):
                if s[0] == cur[-1]: cur += s[1:]
                elif s[-1] == cur[-1]: cur += s[-2::-1]
                elif s[-1] == cur[0]: cur = s[:-1] + cur
                elif s[0] == cur[0]: cur = s[:0:-1] + cur
                else: continue
                segs.pop(k); changed = True; break
        if cur[0] == cur[-1] and len(cur) >= 4:
            rings.append([P[i] for i in cur[:-1] if i in P])
    return rings


def num(v, d=None):
    if v is None: return d
    try:
        return float(str(v).replace(',', '.').replace('m', '').strip().split()[0])
    except Exception:
        return d


def hsh(s):
    return int(hashlib.md5(str(s).encode()).hexdigest()[:8], 16) / 0xffffffff


def rnd(r):
    return [round(v, 2) for p in r for v in p]


def in_oldtown(lat, lon):
    return 7.4400 <= lon <= 7.4600 and 46.9455 <= lat <= 46.9500


# ---------------------------------------------------------------- buildings
buildings = []
parts = []
MODERN = {'office', 'commercial', 'retail', 'train_station', 'industrial', 'university', 'hospital', 'public',
          'civic', 'government', 'school', 'hotel', 'parking', 'warehouse', 'supermarket', 'college', 'transportation'}


def add_building(eid, tags, outer, holes):
    area, cx, cz = area_centroid(outer)
    if area < 6 or not inside(cx, cz, 2):
        return
    is_part = 'building:part' in tags and tags.get('building:part') != 'no'
    if not is_part and tags.get('building') in ('no', 'roof') and False:
        return
    # lat/lon of centroid for the old-town test (invert roughly through a vertex)
    lat = lon = None
    kind = tags.get('building', tags.get('building:part', 'yes'))
    ys = [ground(x, z) for x, z in outer]
    gmin, gmean = min(ys), sum(ys) / len(ys)
    # style: 0 old town, 1 modern, 2 residential
    ot = OLD_BOX[0] <= cx <= OLD_BOX[1] and OLD_BOX[2] <= cz <= OLD_BOX[3]
    if kind in ('church', 'cathedral', 'chapel') or ot and kind not in MODERN | {'roof'}:
        style = 0
    elif kind in MODERN or area > 1400:
        style = 1
    else:
        style = 2 if not ot else 0
    h = num(tags.get('height'))
    lv = num(tags.get('building:levels'))
    rlv = num(tags.get('roof:levels'), 0)
    mh = num(tags.get('min_height'), 0.0)
    if mh == 0 and tags.get('building:min_level'):
        mh = num(tags.get('building:min_level'), 0) * 3.2
    rshape = tags.get('roof:shape')
    rh = num(tags.get('roof:height'))
    r = hsh(eid)
    if kind == 'roof':
        style = 1; rshape = 'flat'
        if h is None: h = 5.0
        mh = max(mh, h - 0.5)
    small = area < 35
    if h is None:
        if lv is not None:
            h = lv * 3.2 + (rlv * 2.8 if rlv else 0) + (0 if style == 1 else 0.8)
        elif small:
            h = 3.0
        elif kind in ('church', 'cathedral'):
            h = 18
        elif style == 0:
            h = 13.5 + r * 3.5
        elif style == 1:
            h = 15 + r * 6
        else:
            h = 9.5 + r * 3.5
        wall_h = h
        if rshape is None:
            rshape = 'flat' if (style == 1 or small) else 'pitched'
        if rh is None:
            rh = 0 if rshape == 'flat' else (4.5 if style == 0 else 3.5) * (0.8 + 0.4 * r)
            if rshape != 'flat':
                rh = min(rh, max(1.5, math.sqrt(area) * 0.45))
    else:
        if rshape is None:
            rshape = 'flat' if (style == 1 or small or is_part) else 'pitched'
        if rh is None:
            rh = 0 if rshape == 'flat' else min(h * 0.3, (4.5 if style == 0 else 3.5), max(1.5, math.sqrt(area) * 0.45))
        if rshape in ('dome', 'onion', 'pyramidal', 'round', 'cone') and num(tags.get('roof:height')) is None:
            rh = min(h - mh, max(rh, math.sqrt(area) * 0.5))
        wall_h = h - rh
    if wall_h < mh:
        wall_h = mh
    b = {
        'id': eid, 'p': rnd(outer), 'h': round(wall_h, 2), 'rh': round(rh, 2), 'rs': rshape, 's': style,
        'g': round(gmin, 2), 'gm': round(gmean, 2), 'a': round(area, 1), 'c': [round(cx, 1), round(cz, 1)],
    }
    if mh: b['mh'] = round(mh, 2)
    if holes: b['holes'] = [rnd(hh) for hh in holes]
    for k_in, k_out in (('name', 'n'), ('building:colour', 'col'), ('roof:colour', 'rcol'), ('building:material', 'mat'),
                        ('amenity', 'am'), ('shop', 'shop'), ('tourism', 'tour')):
        if tags.get(k_in): b[k_out] = tags[k_in]
    if kind not in ('yes',): b['k'] = kind
    (parts if is_part else buildings).append(b)


# old town box in game coords
_a = to_game(46.9455, 7.4400); _b = to_game(46.9500, 7.4600)
OLD_BOX = (min(_a[0], _b[0]), max(_a[0], _b[0]), min(_a[1], _b[1]), max(_a[1], _b[1]))

for w in W.values():
    t = w.get('tags', {})
    if ('building' in t and t['building'] != 'no') or ('building:part' in t and t['building:part'] != 'no'):
        if t.get('location') == 'underground' or num(t.get('layer'), 0) < 0:
            continue
        r = ring_of(w)
        if r and len(r) >= 3:
            add_building('w%d' % w['id'], t, r, [])
rel_member_ways = set()
for r in R.values():
    t = r.get('tags', {})
    if t.get('type') == 'multipolygon' and (('building' in t and t['building'] != 'no') or 'building:part' in t):
        outers = assemble([m['ref'] for m in r['members'] if m['type'] == 'way' and m.get('role') != 'inner'])
        inners = assemble([m['ref'] for m in r['members'] if m['type'] == 'way' and m.get('role') == 'inner'])
        for k, o in enumerate(outers):
            if len(o) < 3: continue
            hs = [i for i in inners if len(i) >= 3 and pip(i[0][0], i[0][1], o)]
            add_building('r%d_%d' % (r['id'], k), t, o, hs)

# Buildings that are fully described by building:part volumes are only kept for collision.
grid = collections.defaultdict(list)
for bi, b in enumerate(buildings):
    grid[(int(b['c'][0] // 80), int(b['c'][1] // 80))].append(bi)
part_area = collections.Counter()
for p in parts:
    cx, cz = p['c']
    best = None
    for gx in (-1, 0, 1):
        for gz in (-1, 0, 1):
            for bi in grid[(int(cx // 80) + gx, int(cz // 80) + gz)]:
                b = buildings[bi]
                ring = list(zip(b['p'][0::2], b['p'][1::2]))
                if pip(cx, cz, ring) and (best is None or b['a'] < buildings[best]['a']):
                    best = bi
    if best is not None:
        if not p.get('mh'):
            part_area[best] += p['a']
        p['g'] = buildings[best]['g']; p['gm'] = buildings[best]['gm']
        p['s'] = buildings[best]['s']
        for k in ('col', 'mat'):
            if k not in p and k in buildings[best]: p[k] = buildings[best][k]
for bi, a in part_area.items():
    if a > buildings[bi]['a'] * 0.6:
        buildings[bi]['hp'] = 1       # has parts: do not render outline
print('buildings', len(buildings), 'parts', len(parts), 'outlines replaced', sum(1 for b in buildings if b.get('hp')))


# ---------------------------------------------------------------- landmark corrections
# OSM carries only coarse volumes for the most recognisable silhouettes; heights below are the published ones.
def find_b(name):
    c = [b for b in buildings if b.get('n') == name]
    return max(c, key=lambda b: b['a']) if c else None

def poly(cx, cz, r, n, rot=0.0):
    return [(cx + r * math.cos(rot + k * 2 * math.pi / n), cz + r * math.sin(rot + k * 2 * math.pi / n)) for k in range(n)]

def add_part(base, ring, mh, h, rh, rs, **kw):
    a, cx, cz = area_centroid(ring)
    p = {'id': base['id'] + '_x%d' % len(parts), 'p': rnd(ring), 'h': h, 'rh': rh, 'rs': rs, 's': 0, 'g': base['g'],
         'gm': base['gm'], 'a': round(a, 1), 'c': [round(cx, 1), round(cz, 1)], 'lm': 1}
    if mh: p['mh'] = mh
    p.update(kw)
    parts.append(p)

def long_axis(b):
    r = list(zip(b['p'][0::2], b['p'][1::2]))
    cx, cz = b['c']
    sxx = sum((x - cx) ** 2 for x, z in r); szz = sum((z - cz) ** 2 for x, z in r); sxz = sum((x - cx) * (z - cz) for x, z in r)
    ang = 0.5 * math.atan2(2 * sxz, sxx - szz)
    ax = (math.cos(ang), math.sin(ang))
    ext = [(x - cx) * ax[0] + (z - cz) * ax[1] for x, z in r]
    return ax, min(ext), max(ext), ang

b = find_b('Zytglogge')
if b:
    b.update(h=23.0, rh=0.0, rs='flat', lm='zytglogge')
    cx, cz = b['c']; ax, lo, hi, ang = long_axis(b)
    add_part(b, poly(cx, cz, 7.6, 4, ang + math.pi / 4), 23.0, 23.0, 17.0, 'pyramidal', rcol='#7a3b2a')
    add_part(b, poly(cx, cz, 1.6, 8), 38.0, 44.0, 10.5, 'pyramidal', rcol='#5d6b5a', col='#5d6b5a')
b = find_b('Münster')
if b:
    b.update(h=24.0, rh=9.0, rs='pitched', lm='muenster')
    ax, lo, hi, ang = long_axis(b)
    if ax[0] > 0: ax = (-ax[0], -ax[1]); lo, hi = -hi, -lo      # tower stands at the west end
    tx = b['c'][0] + ax[0] * (hi - 9); tz = b['c'][1] + ax[1] * (hi - 9)
    add_part(b, poly(tx, tz, 9.5, 4, ang + math.pi / 4), 0, 46.0, 0, 'flat')
    add_part(b, poly(tx, tz, 7.2, 8, ang + math.pi / 8), 46.0, 64.0, 0, 'flat')
    add_part(b, poly(tx, tz, 6.2, 8, ang + math.pi / 8), 64.0, 64.0, 36.6, 'pyramidal', rcol='#b9ab8a')
    b['tower'] = [round(tx, 1), round(tz, 1)]
b = find_b('Bundeshaus – Parlamentsgebäude')
if b:
    b.update(h=26.0, rh=0.0, rs='flat', lm='bundeshaus')
    cx, cz = b['c']
    add_part(b, poly(cx, cz, 13.0, 16), 26.0, 40.0, 0, 'flat')
    add_part(b, poly(cx, cz, 12.4, 16), 40.0, 40.0, 19.0, 'dome', rcol='#5f8f7a')
    add_part(b, poly(cx, cz, 2.0, 8), 58.5, 61.0, 3.0, 'pyramidal', rcol='#c9a545', col='#c9a545')
    ax, lo, hi, ang = long_axis(b)
    for s in (lo + 9, hi - 9):
        add_part(b, poly(cx + ax[0] * s, cz + ax[1] * s, 6.0, 8), 26.0, 33.0, 6.0, 'dome', rcol='#5f8f7a')
for nm, hh in (('Bundeshaus West', 22.0), ('Bundeshaus Ost', 22.0), ('Bundeshaus Nord', 20.0)):
    b = find_b(nm)
    if b: b.update(h=hh, rh=0.0, rs='flat', s=0)
b = find_b('Nydeggkirche')
if b:
    ax, lo, hi, ang = long_axis(b)
    tx = b['c'][0] + ax[0] * (lo + 4); tz = b['c'][1] + ax[1] * (lo + 4)
    add_part(b, poly(tx, tz, 4.2, 4, ang + math.pi / 4), 0, 30.0, 14.0, 'pyramidal', rcol='#5d6b5a')

# ---------------------------------------------------------------- ways (roads, rails)
ROAD_W = {'primary': 11, 'primary_link': 6, 'secondary': 9.5, 'secondary_link': 6, 'tertiary': 8, 'tertiary_link': 5.5,
          'residential': 6.5, 'unclassified': 6.5, 'living_street': 6, 'service': 4, 'pedestrian': 7,
          'footway': 2.2, 'path': 1.6, 'steps': 2.2, 'cycleway': 2.2, 'track': 2.5}
node_uses = collections.Counter()     # how many non-bridge, non-tunnel highway ways use a node
way_sel = []
for w in W.values():
    t = w.get('tags', {})
    hw, rw = t.get('highway'), t.get('railway')
    kind = None
    if hw in ROAD_W: kind = hw
    elif rw in ('tram', 'rail', 'narrow_gauge'): kind = rw
    if not kind: continue
    if t.get('area') == 'yes': continue
    tunnel = t.get('tunnel')
    layer = num(t.get('layer'), 0)
    passage = tunnel in ('building_passage', 'arcade') or t.get('covered') in ('yes', 'arcade', 'building_passage')
    if tunnel and not passage: continue
    if t.get('indoor') == 'yes' or layer < 0 or num(t.get('level'), 0) < 0: continue
    if t.get('location') == 'underground': continue
    if kind == 'rail' and t.get('service') in ('siding', 'yard'): pass
    bridge = t.get('bridge') not in (None, 'no')
    way_sel.append((w, kind, bridge, passage))
    if not bridge:
        for n in w['nodes']: node_uses[n] += 1

# bridge heights: relax over each connected component of bridge edges
badj = collections.defaultdict(set)
for w, kind, bridge, passage in way_sel:
    if bridge:
        ns = w['nodes']
        for a, b in zip(ns, ns[1:]):
            badj[a].add(b); badj[b].add(a)
bridge_y = {}
seen = set()
for start in list(badj):
    if start in seen: continue
    comp = []; st = [start]; seen.add(start)
    while st:
        n = st.pop(); comp.append(n)
        for m in badj[n]:
            if m not in seen: seen.add(m); st.append(m)
    anchors = [n for n in comp if node_uses[n] > 0 or len(badj[n]) == 1]
    anchors = [n for n in anchors if n in P]
    y = {n: ground(*P[n]) for n in comp if n in P}
    fixed = set(anchors)
    if len(fixed) >= 1:
        top = max(y[n] for n in fixed)
        for n in comp:
            if n in y and n not in fixed: y[n] = top
        for it in range(600):
            for n in comp:
                if n in fixed or n not in y: continue
                sw = sv = 0.0
                for m in badj[n]:
                    if m not in y: continue
                    d = math.dist(P[n], P[m]) + 0.01
                    sw += 1 / d; sv += y[m] / d
                if sw: y[n] = sv / sw
    # a bridge must never dip below the terrain
    for n in comp:
        if n in y: y[n] = max(y[n], ground(*P[n]))
    bridge_y.update(y)

nid = {}
def node_index(n):
    if n not in nid: nid[n] = len(nid)
    return nid[n]

ways = []
for w, kind, bridge, passage in way_sel:
    t = w.get('tags', {})
    pieces = [[]]
    for n in w['nodes']:
        if n in P and inside(*P[n], 1):
            pieces[-1].append(n)
        elif pieces[-1]:
            pieces.append([])
    for pc in pieces:
        if len(pc) < 2: continue
        pts = []
        for n in pc:
            x, z = P[n]
            y = bridge_y[n] if (bridge and n in bridge_y) else ground(x, z)
            pts += [round(x, 2), round(z, 2), round(y, 2)]
        wd = num(t.get('width'))
        lanes = num(t.get('lanes'))
        if wd is None:
            wd = ROAD_W.get(kind, 3)
            if lanes and kind in ('primary', 'secondary', 'tertiary', 'residential', 'unclassified'):
                wd = max(wd if lanes >= 2 else 4.5, lanes * 3.2 + 1)
        mid = pc[len(pc) // 2]
        lat, lon = N[mid]['lat'], N[mid]['lon']
        surf = t.get('surface', '')
        cobble = surf in ('sett', 'cobblestone', 'paving_stones', 'unhewn_cobblestone') or (
            not surf and in_oldtown(lat, lon) and kind in ('pedestrian', 'living_street', 'residential', 'footway', 'tertiary', 'unclassified', 'service'))
        o = {'k': kind, 'w': round(wd, 1), 'p': pts, 'n': [node_index(n) for n in pc]}
        if t.get('name'): o['name'] = t['name']
        if t.get('oneway') in ('yes', '1', 'true') or t.get('junction') == 'roundabout': o['ow'] = 1
        if t.get('oneway') == '-1': o['ow'] = -1
        if bridge: o['br'] = 1
        if passage: o['pa'] = 1
        if cobble: o['cb'] = 1
        if lanes: o['ln'] = int(lanes)
        if t.get('maxspeed') and num(t['maxspeed']): o['ms'] = int(num(t['maxspeed']))
        if t.get('motor_vehicle') in ('no', 'private') or t.get('vehicle') in ('no', 'private') or t.get('access') in ('no', 'private'):
            o['nc'] = 1     # not for through car traffic
        if t.get('psv') in ('yes', 'designated') and o.get('nc'): o['psv'] = 1
        ways.append(o)
print('ways', len(ways), 'bridges', sum(1 for w in ways if w.get('br')))

# ---------------------------------------------------------------- areas
areas = []
def add_area(kind, ring, name=None):
    a, cx, cz = area_centroid(ring)
    if a < 20: return
    if not any(inside(x, z) for x, z in ring): return
    o = {'k': kind, 'p': rnd(ring)}
    if name: o['name'] = name
    areas.append(o)

def area_kind(t):
    if t.get('highway') == 'pedestrian' and (t.get('area') == 'yes'): return 'plaza'
    if t.get('place') == 'square': return 'plaza'
    if t.get('leisure') in ('park', 'garden', 'playground'): return 'park'
    if t.get('leisure') == 'pitch': return 'pitch'
    if t.get('leisure') == 'swimming_pool': return 'pool'
    if t.get('landuse') in ('grass', 'meadow', 'village_green', 'cemetery', 'recreation_ground', 'flowerbed'): return 'grass'
    if t.get('landuse') == 'forest' or t.get('natural') in ('wood', 'scrub'): return 'wood'
    if t.get('natural') == 'grass': return 'grass'
    if t.get('amenity') == 'parking' and t.get('parking', 'surface') == 'surface': return 'parking'
    return None

for w in W.values():
    t = w.get('tags', {})
    k = area_kind(t)
    if k:
        r = ring_of(w)
        if r and len(r) >= 3: add_area(k, r, t.get('name'))
for r in R.values():
    t = r.get('tags', {})
    k = area_kind(t)
    if k and t.get('type') == 'multipolygon':
        for o in assemble([m['ref'] for m in r['members'] if m['type'] == 'way' and m.get('role') != 'inner']):
            if len(o) >= 3: add_area(k, o, t.get('name'))
print('areas', collections.Counter(a['k'] for a in areas))

# ---------------------------------------------------------------- water from DEM + river centre lines
rivers = []
for w in W.values():
    t = w.get('tags', {})
    if t.get('waterway') == 'river':
        pts = [P[n] for n in w['nodes'] if n in P]
        rivers.append({'name': t.get('name', ''), 'p': rnd(pts), 'id': w['id']})
level = np.zeros((GH, GW), dtype=np.float32)       # 0 = no water, else water surface alt above BASE_ALT
from collections import deque
q = deque()
def cell_of(x, z):
    return int((x - X_MIN) / CELL), int((z - Z_MIN) / CELL)
for rv in rivers:
    p = list(zip(rv['p'][0::2], rv['p'][1::2]))
    for (x0, z0), (x1, z1) in zip(p, p[1:]):
        d = math.dist((x0, z0), (x1, z1)); n = max(1, int(d / 1.5))
        for k in range(n + 1):
            x = x0 + (x1 - x0) * k / n; z = z0 + (z1 - z0) * k / n
            i, j = cell_of(x, z)
            if 0 <= i < GW and 0 <= j < GH and level[j, i] == 0:
                lv = float(DEM[j, i]) - BASE_ALT
                level[j, i] = lv; q.append((i, j, lv, 0))
while q:
    i, j, lv, d = q.popleft()
    if d > 75: continue
    for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        a, b = i + di, j + dj
        if 0 <= a < GW and 0 <= b < GH and level[b, a] == 0:
            h = float(DEM[b, a]) - BASE_ALT
            if h <= lv + 0.45:
                level[b, a] = lv; q.append((a, b, lv, d + 1))
# remove isolated speckles / fill pin holes (3x3 majority)
m = (level > 0).astype(np.int32)
cnt = sum(np.roll(np.roll(m, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1))
fill = (m == 0) & (cnt >= 6)
if fill.any():
    s = sum(np.roll(np.roll(level, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1))
    level[fill] = (s / np.maximum(cnt, 1))[fill]
water = level > 0
# smooth the water level a little so the surface has no steps (except at the weir)
for _ in range(6):
    s = np.zeros_like(level); c = np.zeros_like(level)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            l2 = np.roll(np.roll(level, dy, 0), dx, 1)
            ok = (l2 > 0) & (np.abs(l2 - level) < 0.6)
            s += np.where(ok, l2, 0); c += ok
    level = np.where(water, s / np.maximum(c, 1), 0)
print('water cells', int(water.sum()), 'levels', float(level[water].min()), float(level[water].max()))
# carve the river bed so the water has depth
bed = DEM.copy() - BASE_ALT
bed[water] = np.minimum(bed[water], level[water] - 1.6)
# soften the bank: cells right next to water drop a little
edge = (~water) & (sum(np.roll(np.roll(water.astype(np.int32), dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)) > 0)
heights_cm = np.clip(np.round(bed * 100), 0, 65535).astype('<u2')
level_cm = np.clip(np.round(level * 100), 0, 65535).astype('<u2')

# ---------------------------------------------------------------- points
points = collections.defaultdict(list)
def add_point(cat, x, z, name=None, extra=None):
    if not inside(x, z, 2): return
    o = [round(x, 1), round(z, 1)]
    if name is not None or extra is not None:
        o.append(name or '')
    if extra is not None: o.append(extra)
    points[cat].append(o)

def poi_cat(t):
    am = t.get('amenity')
    if am in ('cafe', 'restaurant', 'bar', 'pub', 'fast_food', 'ice_cream'): return 'food'
    if am == 'fountain' or t.get('natural') == 'spring' and False: return 'fountain'
    if am == 'bank': return 'bank'
    if t.get('tourism') in ('attraction', 'museum', 'viewpoint', 'artwork', 'hotel', 'gallery'): return 'sight'
    if t.get('historic') in ('monument', 'memorial', 'castle', 'city_gate', 'tower', 'building', 'church'): return 'sight'
    if t.get('shop'): return 'shop'
    return None

for n in N.values():
    t = n.get('tags')
    if not t: continue
    x, z = P[n['id']]
    if t.get('natural') == 'tree': add_point('tree', x, z)
    elif t.get('highway') == 'traffic_signals': add_point('signal', x, z, None, nid.get(n['id'], -1))
    elif t.get('highway') == 'crossing': add_point('crossing', x, z, None, nid.get(n['id'], -1))
    elif t.get('highway') == 'street_lamp': add_point('lamp', x, z)
    elif t.get('railway') == 'tram_stop' or (t.get('public_transport') == 'stop_position' and t.get('tram') == 'yes'):
        add_point('tramstop', x, z, t.get('name', ''), nid.get(n['id'], -1))
    elif t.get('highway') == 'bus_stop': add_point('busstop', x, z, t.get('name', ''))
    elif t.get('amenity') == 'bench': add_point('bench', x, z)
    else:
        c = poi_cat(t)
        if c and t.get('name'):
            add_point(c, x, z, t['name'], t.get('amenity') or t.get('tourism') or t.get('historic') or t.get('shop'))
for w in W.values():
    t = w.get('tags', {})
    c = poi_cat(t)
    if c and t.get('name'):
        pts = [P[n] for n in w['nodes'] if n in P]
        if pts:
            x = sum(p[0] for p in pts) / len(pts); z = sum(p[1] for p in pts) / len(pts)
            add_point(c, x, z, t['name'], t.get('amenity') or t.get('tourism') or t.get('historic') or t.get('shop'))
# de-duplicate POIs by name
for c in ('food', 'fountain', 'sight', 'shop', 'bank'):
    seen_n = set(); out = []
    for p in points[c]:
        if p[2] in seen_n: continue
        seen_n.add(p[2]); out.append(p)
    points[c] = out
print({k: len(v) for k, v in points.items()})

world = {
    'meta': {
        'name': 'Bern', 'e0': E0, 'n0': N0, 'baseAlt': BASE_ALT, 'cell': CELL, 'gw': GW, 'gh': GH,
        'xMin': X_MIN, 'xMax': X_MAX, 'zMin': Z_MIN, 'zMax': Z_MAX, 'oldBox': [round(v, 1) for v in OLD_BOX],
        'attribution': 'Map data (c) OpenStreetMap contributors (ODbL 1.0). Terrain: swissALTI3D (c) swisstopo.',
    },
    'buildings': buildings, 'parts': parts, 'ways': ways, 'areas': areas, 'rivers': rivers, 'points': points,
}
os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'world.json'), 'w') as f:
    json.dump(world, f, separators=(',', ':'), ensure_ascii=False)
with open(os.path.join(OUT, 'terrain.bin'), 'wb') as f:
    f.write(heights_cm.tobytes()); f.write(level_cm.tobytes())
print('world.json %.1f MB' % (os.path.getsize(os.path.join(OUT, 'world.json')) / 1e6))

if '--report' in sys.argv:
    for key in ('Zytglogge', 'Münster', 'Bundeshaus', 'Käfigturm', 'Heiliggeist', 'Rathaus', 'Kornhaus', 'Bahnhof', 'Nydegg', 'Bären'):
        for b in buildings + parts:
            if key.lower() in b.get('n', '').lower():
                print(key, '|', b.get('n'), b['id'], 'h', b['h'], 'rh', b['rh'], b['rs'], 'a', b['a'], 'c', b['c'], 'hp', b.get('hp'), 'g', b['gm'])
    for w in ways:
        if w.get('br') and w['k'] in ('primary', 'secondary', 'tertiary', 'residential'):
            print('bridge', w.get('name'), w['k'], [w['p'][i] for i in range(2, len(w['p']), 3)], 'ground', [round(ground(w['p'][i], w['p'][i + 1]), 1) for i in range(0, len(w['p']), 3)])
