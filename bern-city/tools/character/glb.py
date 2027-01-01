"""Minimal glTF 2.0 binary writer for skinned, morphed meshes and animations."""
import json, struct, io
import numpy as np
from PIL import Image
from body import NAMES, PARENT, top4


class GLB:
    def __init__(s):
        s.g = dict(asset=dict(version='2.0', generator='BERN CITY character pipeline'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[],
                   bufferViews=[], buffers=[], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)], skins=[])
        s.b = bytearray()

    def view(s, data, target=None):
        while len(s.b) % 4: s.b += b'\0'
        v = dict(buffer=0, byteOffset=len(s.b), byteLength=len(data))
        if target: v['target'] = target
        s.b += data; s.g['bufferViews'].append(v); return len(s.g['bufferViews']) - 1

    def acc(s, a, typ, target=None, minmax=False, norm=False):
        ct = {np.dtype('f4'): 5126, np.dtype('u4'): 5125, np.dtype('u2'): 5123, np.dtype('u1'): 5121, np.dtype('i2'): 5122}[a.dtype]
        d = dict(bufferView=s.view(a.tobytes(), target), componentType=ct, count=len(a), type=typ)
        if norm: d['normalized'] = True
        if minmax: q = a.reshape(len(a), -1); d['min'] = q.min(0).tolist(); d['max'] = q.max(0).tolist()
        s.g['accessors'].append(d); return len(s.g['accessors']) - 1

    def image(s, arr, name):
        f = io.BytesIO(); Image.fromarray(arr).save(f, 'PNG'); v = s.view(f.getvalue())
        s.g['images'].append(dict(bufferView=v, mimeType='image/png', name=name)); s.g['textures'].append(dict(source=len(s.g['images']) - 1, sampler=0))
        return len(s.g['textures']) - 1

    def material(s, name, albedo=None, normal=None, orm=None, mask=None, double=False, rough=1.0, color=None, nscale=1.0):
        m = dict(name=name, pbrMetallicRoughness=dict(metallicFactor=1.0 if orm is not None else 0.0, roughnessFactor=rough))
        if color: m['pbrMetallicRoughness']['baseColorFactor'] = [*color, 1]
        if albedo is not None: m['pbrMetallicRoughness']['baseColorTexture'] = dict(index=s.image(albedo, name + '_albedo'))
        if orm is not None:
            t = s.image(orm, name + '_orm'); m['pbrMetallicRoughness']['metallicRoughnessTexture'] = dict(index=t); m['occlusionTexture'] = dict(index=t)
        if normal is not None: m['normalTexture'] = dict(index=s.image(normal, name + '_normal'), scale=nscale)
        if mask: m['alphaMode'] = 'MASK'; m['alphaCutoff'] = mask
        if double: m['doubleSided'] = True
        s.g['materials'].append(m); return len(s.g['materials']) - 1

    def skeleton(s, J):
        base = len(s.g['nodes'])
        for i, n in enumerate(NAMES):
            p = PARENT[i]; t = J[i] - (J[p] if p >= 0 else 0)
            s.g['nodes'].append(dict(name=n, translation=[float(x) for x in t]))
        for i, p in enumerate(PARENT):
            if p >= 0: s.g['nodes'][base + p].setdefault('children', []).append(base + i)
        ib = np.tile(np.eye(4, dtype='f4'), (len(NAMES), 1, 1)); ib[:, 3, :3] = -J
        s.g['skins'].append(dict(joints=list(range(base, base + len(NAMES))), skeleton=base, inverseBindMatrices=s.acc(ib.reshape(-1, 16).astype('f4'), 'MAT4')))
        s.g['scenes'][0]['nodes'].append(base); s.base = base
        return base

    def mesh(s, name, m, mat, morphs=None):
        """m: geom.Mesh; morphs: name -> (V,3) displaced positions."""
        c, t = m.tris(); n = m.normals().astype('f4'); uv = m.uv[c[..., 0], c[..., 1]]
        key = np.concatenate([t.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 16384)], 1).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
        vi = t.reshape(-1)[first]; UV = uv.reshape(-1, 2)[first].copy(); UV[:, 1] = 1 - UV[:, 1]
        j, w = top4(m.w)
        w8 = np.round(w * 255).astype(int); w8[:, 0] += 255 - w8.sum(1)
        at = dict(POSITION=s.acc(m.v[vi].astype('f4'), 'VEC3', 34962, True), NORMAL=s.acc(n[vi], 'VEC3', 34962), TEXCOORD_0=s.acc(UV.astype('f4'), 'VEC2', 34962),
                  JOINTS_0=s.acc(j[vi].astype('u1'), 'VEC4', 34962), WEIGHTS_0=s.acc(w8[vi].astype('u1'), 'VEC4', 34962, norm=True))
        pr = dict(attributes=at, indices=s.acc(inv.astype('u4'), 'SCALAR', 34963), material=mat)
        me = dict(name=name, primitives=[pr])
        if morphs:
            pr['targets'] = []
            for k, v in morphs.items():
                q = m.copy(); q.v = v; q.normals_override = None
                base_n = m.calc_normals(); dn = (q.calc_normals() - base_n) if m.normals_override is None else np.zeros_like(v)
                pr['targets'].append(dict(POSITION=s.acc((v - m.v)[vi].astype('f4'), 'VEC3', 34962, True), NORMAL=s.acc(dn[vi].astype('f4'), 'VEC3', 34962)))
            me['extras'] = dict(targetNames=list(morphs)); me['weights'] = [0.0] * len(morphs)
        s.g['meshes'].append(me)
        s.g['nodes'].append(dict(name=name, mesh=len(s.g['meshes']) - 1, skin=0)); s.g['scenes'][0]['nodes'].append(len(s.g['nodes']) - 1)
        return len(inv) // 3, len(vi)

    def save(s, path):
        while len(s.b) % 4: s.b += b'\0'
        s.g['buffers'] = [dict(byteLength=len(s.b))]
        g = {k: v for k, v in s.g.items() if v != []}
        j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(s.b)))
            f.write(struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(s.b), 0x004E4942) + bytes(s.b))
