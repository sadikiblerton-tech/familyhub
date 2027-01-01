#!/usr/bin/env python3
"""Numeric checks of public/world/ against the raw data. Reads only the published files (plus raw/ as reference). Exit code 1 when a hard check fails.
python tools/geo/validate.py [--png]   --png renders test-out/geo/validate_{all,core}.jpg"""
from common import *
import struct, collections, networkx as nx, shapely
from shapely.geometry import Polygon, LineString, Point, box
M = load('manifest.json'); B = load('buildings.json'); R = load('roads.json'); LC = load('landcover.json'); TR = load('trees.json'); EN = load('entrances.json'); fails = []
def chk(name, ok, val): print(('PASS ' if ok else 'FAIL ') + name + ': ' + str(val)); ok or fails.append(name)
def info(name, val): print('INFO ' + name + ': ' + str(val))
q = lambda a: dict(median=round(float(np.median(a)), 3), p95=round(float(np.percentile(a, 95)), 3), max=round(float(np.max(a)), 3))
P = [Polygon(b['ring'], b.get('holes') or []) for b in B]; P = [p if p.is_valid else p.buffer(0) for p in P]; solid = [p for p, b in zip(P, B) if not b.get('open')]; ST = shapely.STRtree(solid); SOL = shapely.union_all(solid)
# --- files
miss = [f for f in [M['terrain']['file'], M['terrainLo']['file'], M['far']['file'], M['orthoLowfreq']['file'], M['groundmask']['file'], *[o['file'] for o in M['ortho']], *M['files'].values()] if not os.path.exists(OUT + f)]; chk('files named in the manifest exist', not miss, miss or 'all')
osz = sum(os.path.getsize(OUT + 'ortho/' + f) for f in os.listdir(OUT + 'ortho')) / 1e6; chk('ortho total < 12 MB', osz < 12, round(osz, 2))
# --- terrain
t = M['terrain']; h = np.fromfile(OUT + t['file'], '<f4').reshape(t['nz'], t['nx']); xx, zz = np.meshgrid(t['x0'] + np.arange(t['nx']) * t['step'], t['z0'] + np.arange(t['nz']) * t['step'])
def H(x, z):
    i, j = np.clip((np.asarray(z) - t['z0']) / t['step'], 0, t['nz'] - 1.001), np.clip((np.asarray(x) - t['x0']) / t['step'], 0, t['nx'] - 1.001); a, b = i.astype(int), j.astype(int); u, v = i - a, j - b
    return (1 - u) * ((1 - v) * h[a, b] + v * h[a, b + 1]) + u * ((1 - v) * h[a + 1, b] + v * h[a + 1, b + 1])
rng = np.random.default_rng(1); x, z = rng.uniform(-538, 558, 200000), rng.uniform(-518, 478, 200000); d = H(x, z) - ground(x, z); out = ~shapely.contains_xy(SOL.buffer(1.5), x, z)
chk('terrain.bin vs raw swissALTI3D, off buildings: RMS < 0.15 m', np.sqrt((d[out] ** 2).mean()) < .15, dict(rms=round(float(np.sqrt((d[out] ** 2).mean())), 3), **q(abs(d[out]))))
gp = np.load(RAW + 'ground.npy', mmap_mode='r'); s = gp[rng.integers(0, len(gp), 200000)]; gx, gz = s[:, 0] + CTX[0], s[:, 1] + CTX[1]
k = (gx > -539) & (gx < 559) & (gz > -519) & (gz < 479) & ~shapely.contains_xy(SOL.buffer(1), gx, gz); e = H(gx[k], gz[k]) - s[k, 2]; info('terrain.bin minus LiDAR 2023 ground returns (independent survey)', dict(bias=round(float(np.median(e)), 3), rms=round(float(np.sqrt((e ** 2).mean())), 3), p95=round(float(np.percentile(abs(e), 95)), 3)))
fr = M['far']; f = np.fromfile(OUT + fr['file'], '<f4').reshape(fr['nz'], fr['nx']); chk('far.bin finite and plausible', np.isfinite(f).all() and -150 < f.min() and f.max() < 600, (round(float(f.min()) + H0, 1), round(float(f.max()) + H0, 1)))
i, j = np.round((zz[::20, ::20] - fr['z0']) / 20).astype(int), np.round((xx[::20, ::20] - fr['x0']) / 20).astype(int); info('far vs near terrain at shared points, abs m', q(abs(f[i, j] - h[::20, ::20])))
# --- buildings
def ccw(r): a = np.array(r, float); return (a[:, 0] * np.roll(-a[:, 1], -1) - np.roll(a[:, 0], -1) * -a[:, 1]).sum() > 0
chk('building rings clockwise, valid, unique ids', not any(ccw(b['ring']) for b in B) and len({b['id'] for b in B}) == len(B), len(B))
g0 = np.array([min(H(np.array(b['ring'])[:, 0], np.array(b['ring'])[:, 1])) for b in B]); info('building y0 minus lowest terrain on the outline', q(abs(np.array([b['y0'] for b in B]) - g0)))
ov = []; 
for a, p in enumerate(solid):
    for b in ST.query(p): 
        if b > a and (ar := p.intersection(solid[b]).area) > .5: ov.append(round(ar, 1))
info('overlapping building pairs > 0.5 m2', (len(ov), sorted(ov)[-5:]))
N, W, RL = osm(); ob = [Polygon(way_pts(r)).buffer(0) for r, tt in W.values() if 'building' in tt and len(way_pts(r)) > 3]; off, iou, ed = [], [], []; OU = shapely.STRtree(ob); raw_ = []
for p, b in zip(P, B):
    c = [ob[i] for i in OU.query(p) if ob[i].intersection(p).area > .5 * min(ob[i].area, p.area)]
    if len(c) != 1: continue
    o = c[0]; u = o.intersection(p).area / o.union(p).area
    if u > .85 and p.area > 60: off.append([o.centroid.x - p.centroid.x, o.centroid.y - p.centroid.y]); iou.append(u); ed.append(np.median([p.exterior.distance(Point(v)) for v in o.exterior.segmentize(2).coords]))
off = np.array(off); chk('outline offset against OSM: median centroid distance < 0.5 m', np.median(np.hypot(*off.T)) < .5, dict(n=len(off), shift_x=round(float(np.median(off[:, 0])), 3), shift_z=round(float(np.median(off[:, 1])), 3), **q(np.hypot(*off.T)), edge_median=round(float(np.median(ed)), 3), iou_median=round(float(np.median(iou)), 3)))
# against the LiDAR building class: independent of OSM and not affected by roof lean
lb = np.load(RAW + 'lidar.npz')['bcnt'] > 0; best = []
sel = [(p, b) for p, b in zip(P, B) if p.area > 150 and not b.get('open')]; rm = rasterize([p for p, b in sel], .5) > 0; near_ = rasterize([p.buffer(3) for p, b in sel], .5) > 0; oth_ = rasterize([p.buffer(.6) for p, b in zip(P, B) if p.area <= 150 or b.get('open')], .5) > 0
for dx in range(-4, 5):
    for dz in range(-4, 5): best.append((float((np.roll(rm, (dz, dx), (0, 1)) != lb)[near_ & ~oth_].mean()), dx * .5, dz * .5))
chk('outline offset against LiDAR building points: best shift <= 0.5 m', max(abs(min(best)[1]), abs(min(best)[2])) <= .5, dict(best_shift=min(best)[1:], mismatch=round(min(best)[0], 4), mismatch_unshifted=round(next(b[0] for b in best if b[1] == b[2] == 0), 4)))
# --- roads, lanes
L = {l['id']: l for l in R['lanes']}; inb = []; nn = 0
SI = SOL.buffer(-.02); shapely.prepare(SI)
for l in R['lanes']:
    p = np.array(l['pts']); nn += len(p)
    if LineString(p[:, [0, 2]]).intersects(SI): inb.append(l['id'])
chk('no lane line enters a building', not inb, f'{len(inb)} of {len(L)} lanes ({nn} nodes) {inb[:6]}')
chk('every successor exists and starts where the lane ends (< 0.3 m)', all(n in L and np.hypot(*(np.array(l['pts'][-1]) - L[n]['pts'][0])[[0, 2]]) < .3 for l in R['lanes'] for n in l['next']), sum(len(l['next']) for l in R['lanes']))
G = nx.DiGraph(); G.add_nodes_from(L); [G.add_edge(l['id'], n) for l in R['lanes'] for n in l['next']]; scc = max(nx.strongly_connected_components(G), key=len); G2 = G.copy(); [G2.add_edge(i, 'OUT') for i, l in L.items() if l.get('exit')]; [G2.add_edge('OUT', i) for i, l in L.items() if l.get('entry')]; s2 = max(nx.strongly_connected_components(G2), key=len) - {'OUT'}
info('lanes: largest strongly connected share inside the map alone', round(len(scc) / len(L), 3)); chk('lanes strongly connected when map exits re-enter', len(s2) / len(L) > .97, round(len(s2) / len(L), 4)); chk('dead lanes (no successor, not a map exit)', all(l['next'] or l.get('exit') for l in R['lanes']), 0)
core = [i for i, l in L.items() if all(abs(p[0]) < 250 and abs(p[2]) < 200 for p in l['pts'])]; info('core lanes in that component', f'{sum(i in s2 for i in core)} of {len(core)}')
gl = np.concatenate([np.array(l['pts'])[1:-1] for l in R['lanes'] if not l.get('junction')]); rb = [r for r in R['roads'] if r.get('bridge')]; dy = gl[:, 1] - H(gl[:, 0], gl[:, 2]); info('lane height minus terrain.bin', q(abs(dy)))
side = []
for r in R['roads']:
    if r.get('oneway'): continue
    a = LineString([p[::2] for p in r['pts']])
    for l in R['lanes']:
        if l.get('road') == r['id'] and not l.get('junction') and len(l['pts']) > 2 and a.length > 8:
            m = len(l['pts']) // 2; p0, p1 = np.array(l['pts'][m - 1])[[0, 2]], np.array(l['pts'][m])[[0, 2]]; c = a.interpolate(a.project(Point(p1))); dd = p1 - p0; v = np.array([c.x, c.y]) - p1; side.append((dd[0] * v[1] - dd[1] * v[0]) < .02 or np.hypot(*v) < .15)
chk('right-hand traffic (road axis lies left of the lane)', np.mean(side) > .995, f'{sum(side)} of {len(side)}')
rp = shapely.union_all([Polygon(p['ring'], p['holes']).buffer(0) for p in LC if p['kind'] == 'asphalt' and p.get('sub') in ('road', 'service')]); a_ = rp.intersection(SOL).area; chk('carriageway polygons overlap solid buildings: 0 m2', a_ < .5, round(a_, 2))
swept = 0; strips = [LineString([p[::2] for p in l['pts']]).buffer(.9, cap_style=2) for l in R['lanes']]; bad = [l['id'] for l, s_ in zip(R['lanes'], strips) if s_.intersection(SOL).area > .05]; chk('a 1.8 m wide car on every lane clears all buildings', not bad, f'{len(bad)} {bad[:8]}')
opn = [b['id'] for p, b in zip(P, B) if b.get('open') and p.intersection(rp).area > 1]; info('open canopies above a carriageway (drive-through, intended)', opn)
# --- foot network
F = np.array(R['foot']['nodes']); ed = R['foot']['edges']; ib = shapely.contains_xy(SI, F[:, 0], F[:, 2]); chk('no foot node inside a building', not ib.any(), f'{int(ib.sum())} of {len(F)}')
le = [(LineString([F[a][::2], F[b][::2]]).intersection(SI).length, k) for a, b, k in ed]; chk('no foot edge crosses a building (> 5 cm)', not [1 for v, k in le if v > .05], f'{sum(v > .05 for v, k in le)} of {len(ed)}')
U = nx.Graph([(a, b) for a, b, k in ed]); chk('foot network connected', nx.number_connected_components(U) == 1 and len(U) == len(F), [len(c) for c in list(nx.connected_components(U))[:4]])
road = shapely.union_all([Polygon(p['ring'], p['holes']).buffer(0) for p in LC if p.get('sub') == 'road']).buffer(-.35); shapely.prepare(road); wk = collections.Counter(); 
for a, b, k in ed: wk[k] += LineString([F[a][::2], F[b][::2]]).intersection(road).length
info('metres of foot edges on main carriageways by kind', {k: round(v, 1) for k, v in wk.items() if v > .5}); linked = [e for e in EN if 'node' in e]; info('entrances linked to the foot net', f'{len(linked)} of {len(EN)}'); cb = {b['id'] for b in B if b['core'] and b['kind'] in ('tower', 'slab', 'row', 'school')}; info('core housing and school buildings without entrance', sorted(cb - {e['building'] for e in EN}))
# --- landcover
LP = [Polygon(p['ring'], p['holes']) for p in LC]; inv = sum(not p.is_valid for p in LP); LP = [p.buffer(0) for p in LP]; un = shapely.union_all(LP); dbl = sum(p.area for p in LP) - un.area; ctx = box(*CTX); allb = shapely.union_all(P); free = ctx.difference(SOL); chk('landcover disjoint (double area < 0.1 %)', dbl / ctx.area < 1e-3, f'{dbl:.1f} m2, invalid rings {inv}'); chk('landcover has no gaps outside buildings (< 0.3 %)', free.difference(un).area / free.area < 3e-3, f'{free.difference(un).area:.1f} m2 of {free.area:.0f}'); info('landcover area inside solid buildings', round(un.intersection(SOL.buffer(-.3)).area, 1))
T0 = {'grass': ('grass', 'bed'), 'asphalt': ('asphalt', 'sidewalk', 'concrete', 'cobble')}; kk = np.array([p['kind'] for p in LC]); tr = shapely.STRtree(LP); hit = collections.Counter()
for r, tt in W.values():
    w = 'grass' if tt.get('landuse') == 'grass' or tt.get('leisure') == 'pitch' and tt.get('surface') == 'grass' else 'asphalt' if tt.get('amenity') == 'parking' and tt.get('parking', 'surface') == 'surface' else None
    if not w or len(way_pts(r)) < 4: continue
    p = Polygon(way_pts(r)).buffer(-.8).intersection(ctx)
    if p.is_empty: continue
    for i in tr.query(p): hit[w, kk[i] in T0[w]] += LP[i].intersection(p).area
info('landcover agreement with OSM areas', {w: round(hit[w, True] / max(hit[w, True] + hit[w, False], 1), 3) for w in T0})
# --- trees, parking
tx = np.array([[a['x'], a['z']] for a in TR]); ti = shapely.contains_xy(SI, tx[:, 0], tx[:, 1]); wr = shapely.contains_xy(road, tx[:, 0], tx[:, 1]); chk('no trunk in a building or on a main carriageway', not ti.any() and not wr.any(), f'{int(ti.sum())} / {int(wr.sum())} of {len(TR)}')
from foot_util import bay_rect
pb = [bay_rect(p) for p in R['parking']]; pi = sum(p.intersection(SOL).area > .3 for p in pb); chk('no parking bay inside a building', pi == 0, f'{pi} of {len(pb)}'); kt = shapely.STRtree(pb); po = sum(1 for a, p in enumerate(pb) for b in kt.query(p) if b > a and p.intersection(pb[b]).area > 1.5); info('overlapping bay pairs > 1.5 m2', po)
info('counts', {k: len(v) for k, v in R.items() if isinstance(v, list)}); print('RESULT', 'FAILED: ' + '; '.join(fails) if fails else 'all hard checks passed')
if '--png' in sys.argv:
    from overlay import main; main(-540, -520, 560, 480, 1.8, TMP + 'validate_all.jpg', 'RBFPK'); main(-250, -200, 250, 200, 3.8, TMP + 'validate_core.jpg', 'RBFPK')
sys.exit(bool(fails))
