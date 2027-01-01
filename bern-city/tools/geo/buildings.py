"""buildings.json + building_shells.glb from swissBUILDINGS3D 3.0, official address directory and OSM attributes."""
from common import *
import collections, trimesh
from shapely.geometry import Polygon, Point, box
from shapely.ops import unary_union
from shapely.strtree import STRtree
L = {l: [json.loads(x) for x in open(f'{RAW}sb3_{l}.jsonl')] for l in ('Floor', 'Roof', 'Wall')}
unit = lambda p: p.get('GEBAEUDEEINHEIT') or p['UUID']
def xyz(x): a = np.array(tris(x['wkt']))[:, :3]; return np.stack([a[..., 0] - E0, a[..., 2] - H0, N0 - a[..., 1]], -1)   # tri,3,xyz
def foot(t):
    p = unary_union([q for q in (Polygon(a[:, [0, 2]]).buffer(0) for a in t) if q.area > 1e-4]).buffer(.02, join_style=2).buffer(-.02, join_style=2)
    return max(polys(p), key=lambda q: q.area).simplify(.04) if not p.is_empty else None
roofs = collections.defaultdict(list)
for r in L['Roof']: roofs[unit(r['props'])].append(xyz(r))
B = []
for f, w in zip(L['Floor'], L['Wall']):
    p = f['props']; assert p['UUID'] == w['props']['UUID']
    poly = foot(xyz(f))
    if poly is None or poly.area < 1: continue
    B.append({'uuid': p['UUID'], 'unit': unit(p), 'egid': p.get('EGID'), 'art': p['OBJEKTART'], 'poly': poly, 'wall': xyz(w), 'open': False})
have = {b['unit'] for b in B}; multi = collections.Counter(b['unit'] for b in B)
for b in B:                      # several floors in one unit: give each roof to the floor it covers most
    rs = roofs.get(b['unit'], [])
    if multi[b['unit']] > 1: rs = [r for r in rs if max((q for q in B if q['unit'] == b['unit']), key=lambda q: q['poly'].intersection(foot(r)).area if foot(r) else 0) is b]
    b['roof'] = np.concatenate(rs) if rs else np.zeros((0, 3, 3))
for r in L['Roof']:              # roofs without walls: canopies, carports, shelters
    u = unit(r['props'])
    if u in have: continue
    t = xyz(r); q = foot(t)
    if q is None or q.area < 1: continue
    B.append({'uuid': r['props']['UUID'], 'unit': u, 'egid': r['props'].get('EGID'), 'art': r['props']['OBJEKTART'], 'poly': q, 'wall': np.zeros((0, 3, 3)), 'roof': t, 'open': True})
B = [b for b in B if b['poly'].intersects(box(*CTX))]
# --- attributes -----------------------------------------------------------------------------------------------
N, W, Rl = osm(); ob = []
for i, (r, t) in W.items():
    if 'building' in t and t['building'] != 'no':
        q = way_pts(r)
        if len(q) > 3: ob.append((Polygon(q).buffer(0), t))
for i, (m, t) in Rl.items():
    if 'building' in t:
        for ty, ref, role in m:
            if ty == 'way' and role == 'outer' and ref in W and len(way_pts(W[ref][0])) > 3: ob.append((Polygon(way_pts(W[ref][0])).buffer(0), t))
tree = STRtree([o[0] for o in ob])
A = json.load(open(RAW + 'addresses.json'))['rows']; by = collections.defaultdict(list)
for a in A: by[a['BDG_EGID']].append(a)
bt = STRtree([b['poly'] for b in B]); nb = {id(b): any(B[k] is not b and .4 < B[k]['poly'].area / b['poly'].area < 2.5 and B[k]['poly'].buffer(.3).intersection(b['poly']).area > 1 for k in bt.query(b['poly'].buffer(.3))) for b in B}
core = box(*CORE); out = []; meshes = {}
for b in sorted(B, key=lambda b: (round(b['poly'].centroid.x), round(b['poly'].centroid.y))):
    P = b['poly']; best, t = 0, {}
    for k in tree.query(P):
        a = ob[k][0].intersection(P).area
        if a > best: best, t = a, ob[k][1]
    if best < .25 * P.area: t = {}
    ad = [a for a in A if P.buffer(1.5).contains(Point(g(a['_e'], a['_n'])))] or by.get(b['egid'], [])
    if b['open']: ad = []
    rt = b['roof']; y = rt[..., 1]; top = float(y.max()) if len(rt) else float(b['wall'][..., 1].max())
    nr = np.cross(rt[:, 1] - rt[:, 0], rt[:, 2] - rt[:, 0]); pa = np.abs(nr[:, 1]) / 2; sl = np.degrees(np.arccos(np.clip(np.abs(nr[:, 1]) / np.maximum(np.linalg.norm(nr, axis=1), 1e-9), 0, 1)))
    c = np.array(P.exterior.coords); s = P.exterior.interpolate(np.linspace(0, 1, 60), normalized=True); s = np.array([(q.x, q.y) for q in s]); gy = ground(s[:, 0], s[:, 1]); y0 = float(min(gy.min(), np.min(ground(c[:, 0], c[:, 1]))))
    if pa.sum() > 0:
        m = sl < 6; flat = pa[m].sum() / pa.sum(); pit = pa[sl > 12].sum() / pa.sum()
        kind_r = 'flat' if flat > .7 else 'pitched' if pit > .6 else 'other'
        mid = y.mean(1); u = mid > y0 + .4 * (top - y0); o = np.argsort(mid[u]); cs = np.cumsum(pa[u][o]); main = mid[u][o][np.searchsorted(cs, cs[-1] * .5)]       # main roof level, podium ignored
        if kind_r == 'flat' or (kind_r == 'other' and flat > .4) or top - y0 > 28: eave = float(main)
        else: lo = y.min(1); o = np.argsort(lo); cs = np.cumsum(pa[o]); eave = float(lo[o][np.searchsorted(cs, cs[-1] * .25)])
    else: kind_r, eave = 'other', top
    lv = t.get('building:levels'); yg = float(np.median(gy)); h = eave - yg; area = P.area; mr = P.minimum_rotated_rectangle.exterior.coords; e = sorted([np.hypot(mr[1][0] - mr[0][0], mr[1][1] - mr[0][1]), np.hypot(mr[2][0] - mr[1][0], mr[2][1] - mr[1][1])])
    ot = t.get('building', ''); am = t.get('amenity', '') + ' ' + t.get('shop', '') + ' ' + t.get('name', ''); cat = collections.Counter(a['BDG_CATEGORY'] for a in ad).most_common(1); cat = cat[0][0] if cat else ''
    if b['art'].startswith('Sakral') or ot in ('church', 'chapel'): kind = 'church'
    elif b['open'] or b['art'] == 'Hochkamin': kind = 'other'
    elif ot in ('school', 'kindergarten') or 'school' in am.lower() or 'kindergarten' in am.lower() or 'schul' in am.lower(): kind = 'school'
    elif ot in ('garage', 'garages', 'carport') or (area < 60 and h < 4 and not ad): kind = 'garage' if ot.startswith('garage') or area > 12 else 'other'
    elif h > 28 and (e[1] < 3.2 * e[0]): kind = 'tower'
    elif ot in ('commercial', 'retail', 'industrial', 'office', 'warehouse', 'supermarket', 'hotel', 'train_station') or 'shop' in t: kind = 'commercial'
    elif area < 130 and h < 12 and 'residential' in cat and cat != 'non_residential' and nb[id(b)]: kind = 'row'
    elif h > 9 and e[1] > 25 and cat in ('non_residential', 'special'): kind = 'commercial'
    elif h > 9 and e[1] > 25 or ot == 'apartments' and h > 8 or h > 28: kind = 'slab'
    elif area < 260 and h < 12 and cat == 'residential': kind = 'house'
    elif h < 11 and e[1] > 2.2 * e[0] and (ot in ('terrace', 'house', 'residential') or cat == 'residential'): kind = 'row'
    elif h > 9 and cat in ('residential', 'partly_residential', 'other_residential'): kind = 'slab'
    elif area > 250 or cat in ('non_residential', 'special'): kind = 'commercial'
    else: kind = 'other'
    use = {'church': 'religious', 'school': 'education', 'commercial': 'commercial', 'garage': 'garage'}.get(kind) or (t.get('shop') and 'retail') or ('residential' if cat in ('residential', 'partly_residential', 'other_residential') or kind in ('tower', 'slab', 'row', 'house') else 'shelter' if b['open'] else 'other')
    i = f'b{len(out):03d}'; adr = sorted({(a['STN_LABEL'] + ' ' + a['ADR_NUMBER']).strip() for a in ad if a['ADR_OFFICIAL'] == 'true'})
    lev = int(float(lv)) if lv and lv.replace('.', '').isdigit() else max(1, int(round(h / 2.8))) if use == 'residential' else None
    d = {'id': i, 'egid': b['egid'], 'addr': ', '.join(adr) or None, 'name': t.get('name'), 'use': use, 'levels': lev, 'levelsSrc': ('osm' if lv else 'est') if lev else None, 'core': bool(P.intersection(core).area > .3 * area), 'open': b['open'] or None,
         'y0': y0, 'yg': yg, 'y1': float(gy.max()), 'eave': eave, 'top': top, 'area': round(area, 1), 'ring': cw(P.exterior.coords), 'holes': [cw(q.coords) for q in P.interiors if Polygon(q).area > 1], 'kind': kind, 'roof': kind_r}
    out.append({k: rnd(v, 3 if k in ('ring', 'holes') else 2) for k, v in d.items() if v is not None}); meshes[i] = (b['wall'], rt, y0)
save('buildings.json', out)
# --- shells ---------------------------------------------------------------------------------------------------
sc = trimesh.Scene(); nt = 0
mat = {'wall': trimesh.visual.material.PBRMaterial(name='wall', baseColorFactor=[200, 196, 188, 255], roughnessFactor=.9, metallicFactor=0, doubleSided=True), 'roof': trimesh.visual.material.PBRMaterial(name='roof', baseColorFactor=[110, 108, 105, 255], roughnessFactor=.9, metallicFactor=0, doubleSided=True)}
for d in out:
    i = d['id']; sc.graph.update(frame_to=i, frame_from=sc.graph.base_frame, matrix=np.eye(4)); P = Polygon(d['ring'], d['holes'])
    for part, t in zip(('wall', 'roof'), meshes[i]):
        if not len(t): continue
        a = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1); t = t[a > 2e-4].copy()
        n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); n /= np.linalg.norm(n, axis=1)[:, None]; c = t.mean(1)
        if part == 'roof': flip = n[:, 1] < 0
        else:                                       # outward = away from the footprint; roof-top structures keep the sign by local test
            import shapely; q = c[:, [0, 2]]; io = shapely.contains_xy(P, *(q + n[:, [0, 2]] * .08).T); oo = shapely.contains_xy(P, *(q - n[:, [0, 2]] * .08).T); flip = io & ~oo
        t[flip] = t[flip][:, ::-1]; v, ix = np.unique(np.round(t.reshape(-1, 3), 3), axis=0, return_inverse=True)
        m = trimesh.Trimesh(v, ix.reshape(-1, 3), process=False); m.unmerge_vertices(); m.visual = trimesh.visual.TextureVisuals(material=mat[part]); nt += len(m.faces)
        sc.add_geometry(m, node_name=f'{i}_{part}', geom_name=f'{i}_{part}', parent_node_name=i)
open(OUT + 'building_shells.glb', 'wb').write(sc.export(file_type='glb', include_normals=True))
print('shells', len(out), 'tris', nt, os.path.getsize(OUT + 'building_shells.glb') // 1024, 'KB')
print(collections.Counter((d['kind'], d['roof']) for d in out).most_common()); print('core', sum(d['core'] for d in out), 'addr', sum('addr' in d for d in out), 'egid', sum('egid' in d for d in out))
