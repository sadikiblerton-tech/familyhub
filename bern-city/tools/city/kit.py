"""Small modelling kit for hard surface parts: every primitive has real thickness, rounded edges and UVs in metres.
Vertex format: position, normal, uv (metres), colour (linear tint rgb, a = ambient occlusion), data (layer, kind, p1, p2)."""
import json, math, os, struct, numpy as np
import mapbox_earcut as earcut
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')
L = {n: i for i, n in enumerate(['concrete_board', 'concrete_smooth', 'washed_concrete', 'plaster', 'paint', 'metal', 'corrugated', 'roof_tiles', 'asphalt', 'asphalt_old', 'pavers', 'paving_blocks', 'cobble', 'gravel', 'ballast', 'grass', 'soil', 'wood', 'fabric', 'bark', 'rubber'])}
# Vertex kinds understood by the shader (src/world/material.ts)
STATIC, ROOM, BLIND, AWNING, LAMP, ACCENT, GLASS, SIGN, WORN, CURTAIN = range(10)
def lin(c):
    if isinstance(c, str): c = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return np.array([v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c])
    return np.array(c, 'f8')
class Mesh:
    def __init__(s): s.P, s.N, s.U, s.C, s.D, s.I, s.n = [], [], [], [], [], [], 0; s.M = np.eye(4); s.stack = []
    def push(s, x=0, y=0, z=0, ry=0, rx=0, rz=0, sc=1):
        s.stack.append(s.M); c, t = math.cos(ry), math.sin(ry); A = np.array([[c, 0, t], [0, 1, 0], [-t, 0, c]]); c, t = math.cos(rx), math.sin(rx); A = A @ np.array([[1, 0, 0], [0, c, -t], [0, t, c]]); c, t = math.cos(rz), math.sin(rz); A = A @ np.array([[c, -t, 0], [t, c, 0], [0, 0, 1]]); m = np.eye(4); m[:3, :3] = A * sc; m[:3, 3] = (x, y, z); s.M = s.M @ m; return s
    def pop(s): s.M = s.stack.pop(); return s
    def __enter__(s): return s
    def __exit__(s, *a): s.pop()
    def add(s, P, N, U, I, mat, tint=(1, 1, 1), ao=1.0, kind=0, p1=0, p2=0):
        P = np.asarray(P, 'f8').reshape(-1, 3); N = np.asarray(N, 'f8').reshape(-1, 3); k = len(P); R = s.M[:3, :3]
        if k == 0: return
        N = N @ np.linalg.inv(R); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
        I = np.asarray(I, 'i8').reshape(-1, 3); I = I[:, ::-1] if np.linalg.det(R) < 0 else I
        C = np.ones((k, 4)); C[:, :3] = lin(tint); C[:, 3] = ao; D = np.zeros((k, 4), 'i8'); D[:, 0] = L[mat] if isinstance(mat, str) else mat; D[:, 1] = kind; D[:, 2] = np.asarray(p1); D[:, 3] = np.asarray(p2)
        s.P.append(P @ R.T + s.M[:3, 3]); s.N.append(N); s.U.append(np.asarray(U, 'f8').reshape(-1, 2)); s.C.append(C); s.D.append(D); s.I.append(I + s.n); s.n += k
    def merge(s, o, off=(0, 0, 0), ry=0):
        """Adds a finished mesh at a position."""
        P, N, U, C, D, I = o.arrays(); s.push(*off, ry=ry); R = s.M[:3, :3]; s.P.append(P @ R.T + s.M[:3, 3]); s.N.append(N @ R.T); s.U.append(U); s.C.append(C); s.D.append(D); s.I.append(I + s.n); s.n += len(P); s.pop()
    def arrays(s):
        if not s.P: return np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 2)), np.zeros((0, 4)), np.zeros((0, 4), 'i8'), np.zeros((0, 3), 'i8')
        return tuple(np.concatenate(a) for a in (s.P, s.N, s.U, s.C, s.D, s.I))
    # -- primitives ------------------------------------------------------------------------------------------------
    def quad(s, a, b, c, d, mat, uv=None, **k):
        """Counter clockwise seen from the front; UV from the edge lengths unless given."""
        a, b, c, d = (np.array(p, 'f8') for p in (a, b, c, d)); n = np.cross(b - a, d - a); n /= np.linalg.norm(n) + 1e-12; w, h = np.linalg.norm(b - a), np.linalg.norm(d - a)
        s.add([a, b, c, d], [n] * 4, uv if uv is not None else [[0, 0], [w, 0], [w, h], [0, h]], [[0, 1, 2], [0, 2, 3]], mat, **k)
    def box(s, x0, y0, z0, x1, y1, z1, mat, r=.006, faces='xXyYzZ', seg=1, uvo=(0, 0), **k):
        """Box with rounded edges (one chamfer segment with smooth normals). faces selects the sides that exist."""
        lo, hi = np.array([x0, y0, z0], 'f8'), np.array([x1, y1, z1], 'f8'); r = min(r, *(hi - lo) * .49); e = np.eye(3); UV_ = s._uv if mat != 'wood' else (lambda P, ax: s._grain(P, ax, lo, hi))
        for ax in range(3):
            u, v = (ax + 1) % 3, (ax + 2) % 3
            for sg, nm in ((-1, 'xyz'[ax]), (1, 'XYZ'[ax])):
                if nm not in faces: continue
                P = []; 
                for (q, w) in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    p = np.zeros(3); p[ax] = hi[ax] if sg > 0 else lo[ax]; p[u] = (hi[u] - r) if q else lo[u] + r; p[v] = (hi[v] - r) if w else lo[v] + r; P.append(p)
                P = np.array(P); uv = UV_(P, ax) + uvo; s.add(P, [e[ax] * sg] * 4, uv, [[0, 1, 2], [0, 2, 3]] if sg > 0 else [[0, 2, 1], [0, 3, 2]], mat, **k)
        if r < .0012: return
        for ax in range(3):  # edges parallel to ax
            u, v = (ax + 1) % 3, (ax + 2) % 3
            for su in (-1, 1):
                for sv in (-1, 1):
                    if ('XYZ' if su > 0 else 'xyz')[u] not in faces or ('XYZ' if sv > 0 else 'xyz')[v] not in faces: continue
                    P, N = [], []
                    for i in range(seg + 1):
                        t = i / seg * math.pi / 2; n = np.zeros(3); n[u] = su * math.cos(t); n[v] = sv * math.sin(t)
                        for w in (0, 1): p = np.zeros(3); p[u] = (hi[u] - r if su > 0 else lo[u] + r) + n[u] * r; p[v] = (hi[v] - r if sv > 0 else lo[v] + r) + n[v] * r; p[ax] = hi[ax] - r if w else lo[ax] + r; P.append(p); N.append(n)
                    I = []; 
                    for i in range(seg): a = i * 2; I += [[a, a + 2, a + 3], [a, a + 3, a + 1]] if su * sv < 0 else [[a, a + 3, a + 2], [a, a + 1, a + 3]]
                    # orientation check keeps the winding outward
                    P = np.array(P); n0 = np.cross(P[I[0][1]] - P[I[0][0]], P[I[0][2]] - P[I[0][0]]); 
                    if n0 @ N[0] < 0: I = [t[::-1] for t in I]
                    s.add(P, N, UV_(P, u) + uvo, I, mat, **k)
    @staticmethod
    def _grain(P, ax, lo, hi):
        """Wood: the grain runs along the longest side; a slat narrower than a board of the scan (about 11 cm) lies inside one board, without its joints."""
        d = hi - lo; g = int(np.argmax(d)); 
        if ax == g: a, b = [i for i in range(3) if i != g]; return np.stack([P[:, a] * .9 + .18, P[:, b]], 1)
        o = 3 - ax - g; w = d[o]; k = int(abs(np.sin(lo @ (12.9, 78.2, 37.7)) * 1e4)); mid = (.18, .295, .404, .509, .612, .72)[k % 6]
        u = (P[:, o] - (lo[o] + hi[o]) / 2) * min(1, .1 / w) + mid if w < .17 else P[:, o]; return np.stack([u, P[:, g] + (k % 97) / 97], 1)
    @staticmethod
    def _uv(P, ax): return np.stack([P[:, 2], P[:, 1]], 1) if ax == 0 else np.stack([P[:, 0], P[:, 2]], 1) if ax == 1 else np.stack([P[:, 0], P[:, 1]], 1)
    def sweep(s, path, prof, mat, closed=False, cap=True, smooth=True, up=(0, 1, 0), **k):
        """Sweeps a closed 2D profile (counter clockwise, [right, up]) along a 3D path with mitred joints."""
        p = np.array(path, 'f8'); q = np.array(prof, 'f8'); m, n = len(p), len(q); up = np.array(up, 'f8'); T = np.zeros_like(p); d = np.diff(np.vstack([p, p[:1]]), axis=0) if closed else np.diff(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-12
        rings = []; nr = []; L_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        qn = np.roll(q, -1, 0) - q; qn = np.stack([qn[:, 1], -qn[:, 0]], 1); qn /= np.linalg.norm(qn, axis=1, keepdims=True) + 1e-12; per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(q, -1, 0) - q, axis=1))])
        r0 = None
        for i in range(m):
            a = d[i - 1] if (i > 0 or closed) else d[0]; b = d[i] if (i < m - 1 or closed) else d[-1]; t = a + b; t /= np.linalg.norm(t) + 1e-12; c = max(.35, t @ b)
            rr = np.cross(t, up); ln = np.linalg.norm(rr); rr = rr / ln if ln > 1e-3 else (r0 if r0 is not None else np.array([1., 0, 0])); rr = rr - t * (rr @ t); rr /= np.linalg.norm(rr); r0 = rr; uu = np.cross(rr, t)
            bis = a - b; bl = np.linalg.norm(bis)
            pts = q[:, :1] * rr + q[:, 1:] * uu
            if bl > 1e-4: bis /= bl; pts = pts + np.outer(pts @ bis, bis) * (1 / c - 1)
            rings.append(p[i] + pts); nr.append((rr, uu))
        P, N, U, I = [], [], [], []; o = 0; mm = m if not closed else m + 1
        sn = qn + np.roll(qn, 1, 0) if smooth else None
        for j in range(n):
            j2 = (j + 1) % n
            for i in range(mm):
                ii = i % m; rr, uu = nr[ii]; n1, n2 = (sn[j], sn[j2]) if smooth else (qn[j], qn[j]); ln = L_[ii] if i < m else L_[-1] + np.linalg.norm(p[0] - p[-1])
                P += [rings[ii][j], rings[ii][j2]]; N += [n1[0] * rr + n1[1] * uu, n2[0] * rr + n2[1] * uu]; U += [[per[j], ln], [per[j + 1], ln]]
            for i in range(mm - 1): a = o + i * 2; I += [[a, a + 1, a + 3], [a, a + 3, a + 2]]
            o += mm * 2
        I = np.array(I); P = np.array(P); N = np.array(N); f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); 
        if (f * N[I[:, 0]]).sum() < 0: I = I[:, ::-1]
        s.add(P, N, U, I, mat, **k)
        if cap and not closed:
            tri = earcut.triangulate_float64(q, np.array([n], 'u4')).reshape(-1, 3)
            for i, sg in ((0, -1), (m - 1, 1)):
                t = d[0] if i == 0 else d[-1]; nn = t * sg; I = tri; R = rings[i]; f = np.cross(R[I[0][1]] - R[I[0][0]], R[I[0][2]] - R[I[0][0]]); s.add(R, [nn] * n, q, I if f @ nn > 0 else I[:, ::-1], mat, **k)
    def tube(s, path, r, mat, n=8, **k): a = np.arange(n) / n * 2 * np.pi; s.sweep(path, np.stack([np.cos(a), np.sin(a)], 1) * r, mat, **k)
    def bar(s, path, w, h, mat, r=.003, **k):
        """Rectangular bar with small chamfers."""
        w, h = w / 2, h / 2; r = min(r, w * .45, h * .45); s.sweep(path, [[-w + r, -h], [w - r, -h], [w, -h + r], [w, h - r], [w - r, h], [-w + r, h], [-w, h - r], [-w, -h + r]], mat, smooth=False, **k)
    def lathe(s, prof, mat, n=20, **k):
        """Revolves [[radius, y], ...] around y."""
        q = np.array(prof, 'f8'); d = np.diff(q, axis=0); nn = np.stack([d[:, 1], -d[:, 0]], 1); nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12; P, N, U, I = [], [], [], []; o = 0; L_ = np.concatenate([[0], np.cumsum(np.linalg.norm(d, axis=1))])
        for j in range(len(q) - 1):
            a = nn[j]; n1 = a + nn[j - 1] if j > 0 and a @ nn[j - 1] > .6 else a; n2 = a + nn[j + 1] if j < len(nn) - 1 and a @ nn[j + 1] > .6 else a
            for i in range(n + 1):
                t = i / n * 2 * math.pi; c, t_ = math.cos(t), math.sin(t)
                for (rr, y), m_, l in ((q[j], n1, L_[j]), (q[j + 1], n2, L_[j + 1])): P.append([rr * c, y, rr * t_]); N.append([m_[0] * c, m_[1], m_[0] * t_]); U.append([i / n * 2 * math.pi * max(q[:, 0]), l])
            for i in range(n): a = o + i * 2; I += [[a, a + 1, a + 3], [a, a + 3, a + 2]]
            o += 2 * (n + 1)
        P, N, I = np.array(P), np.array(N), np.array(I); f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); bad = (f * N[I[:, 0]]).sum(1) < 0; I[bad] = I[bad][:, ::-1]; I = I[np.linalg.norm(f, axis=1) > 1e-12]; s.add(P, N, U, I, mat, **k)
    def prism(s, ring, y0, y1, mat, holes=(), r=.01, bottom=False, top=True, side=True, sidemat=None, **k):
        """Extrudes a polygon in x,z with a rounded top edge."""
        from shapely.geometry import Polygon; from shapely.geometry.polygon import orient
        pg = orient(Polygon(ring, holes), -1.0); inner = pg.buffer(-r, join_style=2) if r > 0 else pg
        if inner.is_empty or inner.geom_type != 'Polygon': inner = pg; r = 0
        if top: s.flat(inner, y1, mat, **k)
        if bottom: s.flat(pg, y0, mat, down=True, **k)
        if side:
            for R in [pg.exterior, *pg.interiors]:
                c = np.array(R.coords); l = 0
                for a, b in zip(c[:-1], c[1:]):
                    d = b - a; w = np.hypot(*d); 
                    if w < 1e-4: continue
                    n = np.array([-d[1], 0, d[0]]) / w; A, B_ = (a[0], a[1]), (b[0], b[1]); i = n * r; v = np.array([d[0], 0, d[1]]) / w * r
                    q = [[A[0], y0, A[1]], [B_[0], y0, B_[1]], [B_[0], y1 - r, B_[1]], [A[0], y1 - r, A[1]]]; nn = n
                    f = np.cross(np.subtract(q[1], q[0]), np.subtract(q[3], q[0])); I = [[0, 1, 2], [0, 2, 3]] if f @ nn > 0 else [[0, 2, 1], [0, 3, 2]]
                    s.add(q, [nn] * 4, [[l, y0], [l + w, y0], [l + w, y1 - r], [l, y1 - r]], I, sidemat or mat, **k)
                    if r > 0 and top:
                        q2 = [q[3], q[2], np.array(q[2]) - i + (0, r, 0) - v, np.array(q[3]) - i + (0, r, 0) + v]; s.add(q2, [nn, nn, [0, 1, 0], [0, 1, 0]], [[l, y1], [l + w, y1], [l + w, y1 + r], [l, y1 + r]], I, mat, **k)
                    l += w
    def flat(s, pg, y, mat, down=False, yfun=None, uvm=None, **k):
        """Triangulated polygon(s) in the x,z plane."""
        gs = getattr(pg, 'geoms', [pg])
        for g in gs:
            if g.geom_type != 'Polygon' or g.area < 1e-6: continue
            rs = [np.array(g.exterior.coords)[:-1]] + [np.array(h.coords)[:-1] for h in g.interiors]; V = np.vstack(rs); I = earcut.triangulate_float64(V, np.cumsum([len(r) for r in rs]).astype('u4')).reshape(-1, 3).astype('i8')
            if not len(I): continue
            yy = np.full(len(V), y) if yfun is None else yfun(V[:, 0], V[:, 1]) + y; P = np.stack([V[:, 0], yy, V[:, 1]], 1); f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])[:, 1]; w = -1 if down else 1; I[f * w < 0] = I[f * w < 0][:, ::-1]; s.add(P, [[0, w, 0]] * len(V), V if uvm is None else uvm(V), I, mat, **k)
def weld(P, N, U, C, D, I, q=(1e4, 200, 2e3)):
    key = np.concatenate([np.round(P * q[0]), np.round(N * q[1]), np.round(U * q[2]), np.round(C * 255), D], 1).astype('i8'); _, f, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); I = inv[I]; I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]; return P[f], N[f], U[f], C[f], D[f], I
def oct8(N): return np.clip(np.round(N * 127), -127, 127).astype('i1')
def write_glb(path, meshes, extras=None):
    """meshes: [(name, Mesh or arrays, {extras})]. Positions float32; packing (quantisation, meshopt) happens in pack.mjs."""
    J = {'asset': {'version': '2.0', 'generator': 'bern-city tools/city'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'materials': [{'name': 'city'}], 'accessors': [], 'bufferViews': [], 'buffers': [{}]}; B = bytearray()
    if extras: J['scenes'][0]['extras'] = extras
    def acc(a, ct, ty, norm=False, tgt=34962, mm=False):
        while len(B) % 4: B.append(0)
        J['bufferViews'].append({'buffer': 0, 'byteOffset': len(B), 'byteLength': a.nbytes, 'target': tgt, **({'byteStride': a.strides[0]} if tgt == 34962 else {})}); B.extend(a.tobytes()); d = {'bufferView': len(J['bufferViews']) - 1, 'componentType': ct, 'count': len(a), 'type': ty}
        if norm: d['normalized'] = True
        if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        J['accessors'].append(d); return len(J['accessors']) - 1
    for name, m, ex in meshes:
        P, N, U, C, D, I = weld(*(m.arrays() if isinstance(m, Mesh) else m))
        if not len(I): continue
        n4 = np.zeros((len(N), 4), 'i1'); n4[:, :3] = oct8(N); at = {'POSITION': acc(P.astype('<f4'), 5126, 'VEC3', mm=True), 'NORMAL': acc(n4[:, :3].copy() if False else N.astype('<f4'), 5126, 'VEC3'), 'TEXCOORD_0': acc(U.astype('<f4'), 5126, 'VEC2'), 'COLOR_0': acc(np.round(np.clip(C, 0, 1) * 255).astype('u1'), 5121, 'VEC4', True), '_DATA': acc(D.astype('u1'), 5121, 'VEC4')}
        J['meshes'].append({'name': name, 'primitives': [{'attributes': at, 'indices': acc(I.astype('<u4').ravel(), 5125, 'SCALAR', tgt=34963), 'material': 0}]}); J['nodes'].append({'name': name, 'mesh': len(J['meshes']) - 1, **({'extras': ex} if ex else {})}); J['scenes'][0]['nodes'].append(len(J['nodes']) - 1)
    while len(B) % 4: B.append(0)
    J['buffers'][0]['byteLength'] = len(B); j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(B), 0x004E4942) + bytes(B))
def tris(m): return sum(len(i) for i in m.I)
