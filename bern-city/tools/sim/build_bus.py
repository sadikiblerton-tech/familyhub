#!/usr/bin/env python3
"""Maps the OSM route relations of bus 27 and 25 onto the lanes of roads.json -> src/sim/data/bus.json.
A way sequence gives a node path; the lane path is the cheapest one that prefers lanes along those nodes."""
import glob, heapq, json, math, os, xml.etree.ElementTree as E
B = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
R = json.load(open(B + '/public/world/roads.json')); L = {l['id']: l for l in R['lanes']}
def ln(l): return sum(math.dist((a[0], a[2]), (b[0], b[2])) for a, b in zip(l['pts'], l['pts'][1:]))
W, P, rel = {}, {}, {}
for f in sorted(glob.glob(B + '/raw/osm_*.xml')):
    t = E.parse(f).getroot()
    for n in t.iter('node'): P[n.get('id')] = (float(n.get('lon')), float(n.get('lat')))
    for w in t.iter('way'): W[w.get('id')] = [n.get('ref') for n in w.iter('nd')]
    for r in t.iter('relation'):
        g = {x.get('k'): x.get('v') for x in r.iter('tag')}
        if g.get('route') == 'bus' and g.get('ref') in ('25', '27'): rel[r.get('id')] = (g, [m.get('ref') for m in r.iter('member') if m.get('type') == 'way' and not (m.get('role') or '').startswith('platform')])
from pyproj import Transformer
T = Transformer.from_crs(4326, 2056, always_xy=True)
def xz(n): e, k = T.transform(*P[n]); return e - 2596040, 1199630 - k
out = []
for rid, (g, ways) in rel.items():
    ways = [w for w in ways if w in W]; seq = []
    for i, w in enumerate(ways):
        n = W[w]
        if i + 1 < len(ways) and n[0] in W[ways[i + 1]] and n[-1] not in W[ways[i + 1]]: n = n[::-1]
        elif seq and n[-1] == seq[-1]: n = n[::-1]
        seq += n if not seq or seq[-1] != n[0] else n[1:]
    line = [xz(n) for n in seq if n in P]; pts = []
    for a, b in zip(line, line[1:]):
        k = max(1, int(math.dist(a, b) / 4)); pts += [(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k) for j in range(k)]
    def near(l):  # mean distance of the lane from the mapped line, running in the same direction
        q = [l['pts'][0], l['pts'][len(l['pts']) // 2], l['pts'][-1]]; idx = [min(range(len(pts)), key=lambda i: math.dist(pts[i], (p[0], p[2]))) for p in q]
        return sum(math.dist(pts[i], (p[0], p[2])) for i, p in zip(idx, q)) / 3
    cost = {k: ln(l) * (1 + min(40, max(0, near(l) - 5) * 3)) + (400 if l.get('turn') == 'uturn' else 0) for k, l in L.items()}
    runs, cur = [], []
    for p in pts + [(1e9, 1e9)]:
        if -540 < p[0] < 560 and -520 < p[1] < 480 and (not cur or math.dist(cur[-1], p) < 30): cur.append(p)
        else:
            if len(cur) > 100: runs.append(cur)
            cur = []
    def path(a, b):
        D = {n: 0 for n in L[a]['next']}; pre = {n: a for n in D}; h = [(0, n) for n in D]; heapq.heapify(h)
        while h:
            d, k = heapq.heappop(h)
            if k == b: break
            if d > D[k]: continue
            for n in L[k]['next']:
                e = d + cost[n]
                if e < D.get(n, 1e18): D[n] = e; pre[n] = k; heapq.heappush(h, (e, n))
        if b not in D: return None
        o = [b]
        while True:
            o.append(pre[o[-1]])
            if o[-1] == a: return o[::-1]
    for run in runs:
        ends = lambda key, i, q: min(((math.dist(q, (l['pts'][i][0], l['pts'][i][2])), l['id']) for l in R['lanes'] if l.get(key) or l['id'] == ('r415f0' if key == 'exit' else 'r415b0')))
        (da, ent), (de, ext) = ends('entry', 0, run[0]), ends('exit', -1, run[-1]); via = []
        for s in R['stops']:
            if s['mode'] != 'bus': continue
            last = -99
            for i in range(1, len(run)):
                hx, hz = run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]; n = math.hypot(hx, hz) or 1
                if math.dist(run[i], (s['x'], s['z'])) < 7 and (hx * math.sin(s['heading']) + hz * math.cos(s['heading'])) / n > .2 and i - last > 15: via.append((i, s)); last = i
        via.sort(key=lambda v: v[0]); p = [ent]; stops = []; ok = True
        for i, s in via:
            if p[-1] != s['lane'] or any(t['id'] == s['id'] for t in stops):
                q = path(p[-1], s['lane'])
                if not q: print('  no way to', s['name'], s['lane']); continue
                p += q[1:]
            stops.append({'id': s['id'], 'i': len(p) - 1, 'lane': s['lane'], 's': s['s'], 'name': s['name']})
        q = path(p[-1], ext) if p[-1] != ext else [ext]
        if not q: print('NO EXIT', ext); continue
        p += q[1:]
        if max(near(L[k]) for k in p) > 10: continue
        stops = [t for j, t in enumerate(stops) if not any(u['lane'] == t['lane'] and u['i'] == t['i'] and u['s'] > t['s'] and u['s'] - t['s'] < 20 for u in stops)]
        # the mapped heading of stop h06 points the other way, but the line runs along its platform
        if 'r409f0' in p and not any(t['lane'] == 'r409f0' for t in stops): h = next(x for x in R['stops'] if x['id'] == 'h06'); stops.append({'id': 'h06', 'i': p.index('r409f0'), 'lane': 'r409f0', 's': h['s'], 'name': h['name']}); stops.sort(key=lambda t: t['i'])
        print(g['ref'], g['to'], ent, round(da), ext, round(de), 'len', round(sum(ln(L[k]) for k in p)), 'run', len(run) * 4, 'max off', sorted((round(near(L[k]), 1), k) for k in p)[-3:], 'uturns', sum(L[k].get('turn') == 'uturn' for k in p), [(s['name'], s['lane']) for s in stops])
        out.append({'line': g['ref'], 'dest': g['to'].replace('Bern, ', ''), 'lanes': p, 'stops': stops})
json.dump(out, open(B + '/src/sim/data/bus.json', 'w'), separators=(',', ':'), ensure_ascii=False)
