"""Debug overlay: overlay.py x0 z0 x1 z1 scale out.png [layers: R lanes/roads, L landcover, F foot, T trees, P parking, B buildings]"""
from common import *
from PIL import Image, ImageDraw
def main(x0, z0, x1, z1, sc, out, lay='RBFP', base=None):
    w, h = int((x1 - x0) * sc), int((z1 - z0) * sc)
    if base: im = Image.open(base).convert('RGB').resize((w, h))
    else:
        f = 'ortho10.tif' if -340 <= x0 and x1 <= 360 and -270 <= z0 and z1 <= 280 else 'ortho50.tif'
        with rasterio.open(RAW + f) as d: a = d.read(window=rasterio.windows.from_bounds(x0 + E0, N0 - z1, x1 + E0, N0 - z0, d.transform), out_shape=(3, h, w)).transpose(1, 2, 0)
        im = Image.fromarray(a)
    ov = Image.new('RGBA', im.size, (0, 0, 0, 0)); D = ImageDraw.Draw(ov); P = lambda q: [((a[0] - x0) * sc, (a[-1] - z0) * sc) for a in q]
    COL = {'asphalt': (90, 90, 100), 'sidewalk': (255, 120, 220), 'cobble': (200, 140, 60), 'grass': (60, 200, 60), 'gravel': (230, 210, 120), 'concrete': (200, 200, 210), 'water': (40, 90, 255), 'bed': (0, 110, 40), 'playground': (255, 90, 0), 'sport': (200, 40, 40), 'rail': (120, 60, 160)}
    if 'L' in lay:
        LC = load('landcover.json') if 'L' in lay else []
        for p in LC:
            if min(a[0] for a in p['ring']) > x1 or max(a[0] for a in p['ring']) < x0 or min(a[1] for a in p['ring']) > z1 or max(a[1] for a in p['ring']) < z0: continue
            c = COL[p['kind']]; c = (60, 60, 160) if p.get('sub') == 'road' else (110, 110, 190) if p.get('sub') == 'service' else c; al = 130 if lay != 'L!' else 255; xs, zs = [a[0] for a in p['ring']], [a[1] for a in p['ring']]
            bx = (max(0, int((min(xs) - x0) * sc)), max(0, int((min(zs) - z0) * sc)), min(w, int((max(xs) - x0) * sc) + 2), min(h, int((max(zs) - z0) * sc) + 2)); o = (bx[0], bx[1]); Q = lambda q: [(u - o[0], v - o[1]) for u, v in P(q)]
            m = Image.new('L', (bx[2] - bx[0], bx[3] - bx[1]), 0); dm = ImageDraw.Draw(m); dm.polygon(Q(p['ring']), fill=255); [dm.polygon(Q(q), fill=0) for q in p.get('holes', [])]; ov.paste((*c, al), o, m); D.line(P(p['ring'] + p['ring'][:1]), fill=(0, 0, 0, 160), width=1)
    r = json.load(open(OUT + 'roads.json')) if os.path.exists(OUT + 'roads.json') else json.load(open(TMP + 'roads_part.json'))
    if 'B' in lay:
        for b in load('buildings.json'): D.line(P(b['ring'] + b['ring'][:1]), fill=(255, 0, 0, 255) if not b.get('open') else (255, 150, 0, 255), width=2)
    if 'K' in lay:
        for k in r.get('kerbs', []): D.line(P(k['pts']), fill=(255, 255, 255, 255) if k['h'] > .05 else (255, 0, 0, 255), width=2)
    if 'R' in lay:
        import pickle
        U = pickle.load(open(TMP + 'net.pkl', 'rb'))['U']
        for p in polys(U): D.line(P(p.exterior.coords), fill=(255, 255, 0, 255), width=2); [D.line(P(q.coords), fill=(255, 255, 0, 255), width=2) for q in p.interiors]
        for l in r['lanes']:
            q = P(l['pts']); D.line(q, fill=(0, 255, 255, 255) if l.get('road') else (255, 0, 255, 255), width=2); a, b = q[-2], q[-1]; d = np.array(b) - a; d = d / max(np.hypot(*d), 1e-6) * 2.0 * sc; n = np.array([-d[1], d[0]]) * .4; e = np.array(b)
            if l.get('road'): D.polygon([tuple(e), tuple(e - d + n), tuple(e - d - n)], fill=(0, 255, 255, 255))
        for c in r['crossings']: D.line(P(c['pts']), fill=(255, 220, 0, 255) if c['marked'] else (255, 255, 255, 255), width=5)
        for s in r['signals']: q = P([[s['x'], s['z']]])[0]; D.ellipse([q[0] - 6, q[1] - 6, q[0] + 6, q[1] + 6], fill=(255, 0, 0, 255)); D.line([q, (q[0] + np.sin(s['heading']) * 15, q[1] + np.cos(s['heading']) * 15)], fill=(255, 0, 0, 255), width=3)
        for t in r['tram']: D.line(P(t['pts']), fill=(0, 255, 0, 255), width=2)
        for s in r['stops']: q = P([[s['x'], s['z']]])[0]; D.rectangle([q[0] - 5, q[1] - 5, q[0] + 5, q[1] + 5], fill=(0, 0, 255, 255)); s.get('platform') and D.line(P(s['platform'] + s['platform'][:1]), fill=(0, 0, 255, 255), width=2)
    if 'F' in lay:
        C = {'sidewalk': (255, 120, 255), 'path': (0, 255, 200), 'crossing': (255, 220, 0), 'steps': (0, 0, 255), 'entrance': (255, 160, 60), 'shared': (255, 255, 255)}; nd = r['foot']['nodes']
        for e in r['foot']['edges']: D.line(P([nd[e[0]], nd[e[1]]]), fill=(*C.get(e[2], (255, 255, 255)), 255), width=2)
    if 'P' in lay:
        for p in r['parking']: f = np.array([np.sin(p['heading']), np.cos(p['heading'])]); s = np.array([f[1], -f[0]]); c = np.array([p['x'], p['z']]); q = [c + f * a * p['len'] / 2 + s * b * p['wid'] / 2 for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1))]; D.line(P(q + q[:1]), fill=(255, 255, 0, 255) if p.get('occupied') else (255, 140, 0, 255), width=2)
    if 'T' in lay:
        for t in load('trees.json'): q = P([[t['x'], t['z']]])[0]; c = t['crownR'] * sc; D.ellipse([q[0] - c, q[1] - c, q[0] + c, q[1] + c], outline={'broad': (255, 255, 0, 255), 'conifer': (255, 60, 0, 255), 'columnar': (0, 255, 255, 255)}[t['kind']], width=2)
    im = im.convert('RGBA'); im.alpha_composite(ov); im.convert('RGB').save(out)
if __name__ == '__main__': main(*map(float, sys.argv[1:6]), sys.argv[6], *sys.argv[7:])
