"""Minimal GLB writer: nodes with pivots, empties, PBR materials, textures."""
import json, struct, numpy as np
class Glb:
    def __init__(s): s.nodes = {}; s.order = []; s.mats = {}; s.tex = {}; s.parts = []
    def node(s, name, pivot=(0, 0, 0), parent=None, quat=None, extras=None): s.nodes[name] = dict(pivot=np.array(pivot, float), parent=parent, quat=quat, extras=extras); return name
    def add(s, node, mat, mesh, name=None):
        if mesh is not None and len(mesh.F): s.parts.append((node, mat, mesh))
    def tris(s, node=None): return sum(len(m.F) for n, _, m in s.parts if node in (None, n))
    def save(s, path):
        bin_ = bytearray(); views, acc, meshes, nodes, images, textures = [], [], [], [], [], []
        def view(b, target=None):
            while len(bin_) % 4: bin_.append(0)
            views.append(dict(buffer=0, byteOffset=len(bin_), byteLength=len(b), **({'target': target} if target else {}))); bin_.extend(b); return len(views) - 1
        def accessor(a, typ, ct, target, mm=False):
            d = dict(bufferView=view(a.tobytes(), target), componentType=ct, count=len(a) if typ != 'SCALAR' else a.size, type=typ)
            if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
            acc.append(d); return len(acc) - 1
        ti = {}
        for k, p in s.tex.items():
            images.append(dict(name=k, mimeType='image/png' if p.endswith('png') else 'image/jpeg', bufferView=view(open(p, 'rb').read()))); textures.append(dict(source=len(images)-1, sampler=0)); ti[k] = len(textures) - 1
        def res(o):
            if isinstance(o, dict): return {k: (ti[v] if k == 'index' and isinstance(v, str) else res(v)) for k, v in o.items()}
            return o
        mi = {k: i for i, k in enumerate(s.mats)}; mats = [dict(name=k, **res(v)) for k, v in s.mats.items()]
        idx = {n: i for i, n in enumerate(s.nodes)}
        for n, d in s.nodes.items():
            par = s.nodes[d['parent']]['pivot'] if d['parent'] else np.zeros(3)
            e = dict(name=n, translation=(d['pivot'] - par).tolist())
            if d['quat'] is not None: e['rotation'] = [float(q) for q in d['quat']]
            if d['extras']: e['extras'] = d['extras']
            by = {}
            for nn, mat, m in s.parts:
                if nn == n: by.setdefault(mat, []).append(m)
            pr = []
            from surf import join
            for mat, ms in by.items():
                m = join(ms).compact(); V = (m.V - d['pivot']).astype('<f4'); at = dict(POSITION=accessor(V, 'VEC3', 5126, 34962, True), NORMAL=accessor((m.N / (np.linalg.norm(m.N, axis=1, keepdims=True) + 1e-12)).astype('<f4'), 'VEC3', 5126, 34962))
                if m.UV is not None: at['TEXCOORD_0'] = accessor(m.UV.astype('<f4'), 'VEC2', 5126, 34962)
                pr.append(dict(attributes=at, indices=accessor(m.F.astype('<u4').ravel(), 'SCALAR', 5125, 34963), material=mi[mat]))
            if pr: meshes.append(dict(name=n, primitives=pr)); e['mesh'] = len(meshes) - 1
            nodes.append(e)
        for n, d in s.nodes.items():
            if d['parent']: nodes[idx[d['parent']]].setdefault('children', []).append(idx[n])
        roots = [i for n, i in idx.items() if not s.nodes[n]['parent']]
        ext = sorted({x for m in mats for x in m.get('extensions', {})})
        js = dict(asset=dict(version='2.0', generator='BERN CITY vehicle toolchain'), scene=0, scenes=[dict(nodes=roots)], nodes=nodes, meshes=meshes, materials=mats, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(bin_))], extensionsUsed=ext)
        if images: js.update(images=images, textures=textures, samplers=[dict(magFilter=9729, minFilter=9987)])
        j = json.dumps(js).encode(); j += b' ' * (-len(j) % 4); bin_ += b'\0' * (-len(bin_) % 4)
        open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(bin_)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(bin_), b'BIN\0') + bytes(bin_))
