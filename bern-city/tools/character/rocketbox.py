"""Converts avatars of the Microsoft Rocketbox library (MIT) to the skeleton and canonical bind pose of the game.

python tools/character/rocketbox.py <folder with the FBX and TGA files> <avatar> <id> [texture size]   -> test-out/character/raw/<id>.glb for pack.mjs
"""
import glob, json, os, re, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from PIL import Image
from body import NAMES, PARENT, ID
from scipy.ndimage import gaussian_filter
from geom import Mesh, unit, rot_between, axis_rot, raster, dilate
from glb import GLB

ROOT = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../..'); OUT = ROOT + '/test-out/character/raw/'
ZUP = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]])          # Blender world to game axes
MAP = {'Pelvis': 'pelvis', 'Spine': 'spine_01', 'Spine1': 'spine_02', 'Spine2': 'spine_03', 'Neck': 'neck_01', 'Head': 'head', 'LEye': 'eye_l', 'REye': 'eye_r'}
for S, s in (('L', 'l'), ('R', 'r')):
    MAP |= {f'{S} Clavicle': f'clavicle_{s}', f'{S} UpperArm': f'upperarm_{s}', f'{S} Forearm': f'lowerarm_{s}', f'{S} Hand': f'hand_{s}', f'{S} Thigh': f'thigh_{s}', f'{S} Calf': f'calf_{s}', f'{S} Foot': f'foot_{s}', f'{S} Toe0': f'ball_{s}'}
    for i, f in enumerate(('thumb', 'index', 'middle', 'ring', 'pinky')): MAP |= {f'{S} Finger{i}': f'{f}_01_{s}', f'{S} Finger{i}1': f'{f}_02_{s}', f'{S} Finger{i}2': f'{f}_03_{s}'}
SHAPES = dict(blink={'AK_09_EyeBlinkLeft': 1, 'AK_10_EyeBlinkRight': 1}, smile={'AK_44_MouthSmileLeft': .8, 'AK_45_MouthSmileRight': .8, 'AU_06_CheekRaiser': .3}, mouthOpen={'AK_25_JawOpen': .8},
              browUp={'AU_01_InnerBrowRaiser': .6, 'AU_02_OuterBrowRaiser': .6}, browDown={'AU_04_BrowLowerer': .8}, squint={'AU_44_Squint': .8})
gm = lambda M: ZUP @ np.array(M)[:3, :3]
short = lambda n: n.removeprefix('Bip01 ')


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=path)
    return next(o for o in bpy.data.objects if o.type == 'ARMATURE')


def rest_of(arm):
    """Joint positions and bone frames of the modelled pose, game axes."""
    J = np.zeros((len(NAMES), 3)); B = {}
    for b in arm.data.bones:
        n = MAP.get(short(b.name))
        if n: M = arm.matrix_world @ b.matrix_local; J[ID[n]] = ZUP @ np.array(M.translation); q = gm(M); B[n] = q / np.linalg.norm(q, axis=0)
    for s in 'lr':
        J[ID[f'upperarm_twist_01_{s}']] = (J[ID[f'upperarm_{s}']] + J[ID[f'lowerarm_{s}']]) / 2; J[ID[f'lowerarm_twist_01_{s}']] = (J[ID[f'lowerarm_{s}']] + J[ID[f'hand_{s}']]) / 2
    return J, B


def canonical(J0):
    """Rotation of every bone from the modelled pose to the shared bind pose (same directions as body.py) and the new joints."""
    R = [np.eye(3) for _ in NAMES]; J = J0.copy()
    for i, n in enumerate(NAMES):
        p = PARENT[i]
        if p >= 0: J[i] = J[p] + R[p] @ (J0[i] - J0[p]); R[i] = R[p]
        s = n[-1]; m = 1 if s == 'l' else -1; d = None
        if n.startswith('upperarm_') and 'twist' not in n: d, c = (.40 * m, -1, .03), f'lowerarm_{s}'
        if n.startswith('lowerarm_') and 'twist' not in n: d, c = (.20 * m, -1, .24), f'hand_{s}'
        if n.startswith('thigh_'): d, c = (-.015 * m, -1, .035), f'calf_{s}'
        if n.startswith('calf_'): d, c = (-.02 * m, -1, -.045), f'foot_{s}'
        if d is not None: R[i] = rot_between(R[p] @ (J0[ID[c]] - J0[i]), np.array(d, float)) @ R[p]
        if n.startswith('hand_'):
            f0 = unit(J0[ID[f'middle_01_{s}']] - J0[i]); across = unit(J0[ID[f'index_01_{s}']] - J0[ID[f'pinky_01_{s}']]); up0 = unit(across - f0 * (across @ f0))
            f1 = unit(np.array([.10 * m, -1, .16])); a1 = np.array([.25 * m, 0, 1.]); a1 = unit(a1 - f1 * (a1 @ f1))
            Rh = np.stack([f1, a1, np.cross(f1, a1)], 1) @ np.stack([f0, up0, np.cross(f0, up0)], 1).T; R[i] = Rh
            li = ID[f'lowerarm_{s}']; ax = unit(J[i] - J[li]); Rel = Rh @ R[li].T; q = np.array([Rel[2, 1] - Rel[1, 2], Rel[0, 2] - Rel[2, 0], Rel[1, 0] - Rel[0, 1]]); tw = 2 * np.arctan2(q @ ax, 1 + np.trace(Rel))
            R[ID[f'lowerarm_twist_01_{s}']] = axis_rot(ax, tw * .75) @ R[li]
        if n.startswith('foot_'): t = J0[ID[f'ball_{s}']] - J0[i]; R[i] = axis_rot(np.array([0, 1., 0]), -np.arctan2(t[0], t[2]))
    return np.array(R), J


def weights(mesh, groups, J):
    W = np.zeros((len(mesh.vertices), len(NAMES))); idx = {g.index: ID[MAP.get(short(g.name), 'head')] for g in groups}
    for v in mesh.vertices:
        for g in v.groups:
            if g.group in idx: W[v.index, idx[g.group]] += g.weight
    W[W.sum(1) < 1e-6, ID['pelvis']] = 1; W /= W.sum(1, keepdims=True); v = np.array([ZUP @ np.array(x.co) for x in mesh.vertices]) if J is None else J[1]; J = J[0]
    for s in 'lr':
        for a, b in (('upperarm', 'lowerarm'), ('lowerarm', 'hand')):
            i, k, t = ID[f'{a}_{s}'], ID[f'{b}_{s}'], ID[f'{a}_twist_01_{s}']; ax = J[k] - J[i]; x = np.clip((v - J[i]) @ ax / (ax @ ax), 0, 1); fr = np.clip(x * 1.1, 0, 1) if a == 'lowerarm' else np.clip(1 - x * 1.2, 0, 1); W[:, t] = W[:, i] * fr; W[:, i] *= 1 - fr
    return W


def tex(src, pre, part, kind, size):
    f = f'{src}/{pre}_{part}_{kind}.tga'
    if not os.path.exists(f): return None
    im = Image.open(f); return np.array(im.resize((size, size), Image.LANCZOS) if im.size != (size, size) else im)


def regions(P):
    """Hands, trousers, shoes, shirt and jacket of Male_Adult_07 as masks of the body texture, from the skin weights and the colours."""
    c = np.power(P['tex']['body', 'color'][..., :3] / 255., 2.2); H = c.shape[0]; yy, xx = (np.mgrid[0:H, 0:H] + .5) / H; L = c @ np.array([.2126, .7152, .0722]); sat = (c.max(2) - c.min(2)) / (c.max(2) + 1e-3)
    bod = np.isin(P['mi'], np.unique(P['mi'][(P['W'][P['tr']][:, :, ID['thigh_l']] > .5).all(1)])); W = P['W']; part = lambda *n: W[:, [i for k, i in ID.items() if k.startswith(n)]].sum(1); att = np.stack([part('hand', 'thumb', 'index', 'middle', 'ring', 'pinky'), part('thigh', 'calf'), part('foot', 'ball'), P['v'][:, 1], np.ones(len(W))], 1); r = raster(P['uv'][bod], dict(a=att[P['tr'][bod]]), H)['a']; have = r[..., 4] > .5; r = dilate(r, have)
    flesh = (c[..., 0] > c[..., 2] * 2.2) & (L > .12); hands = (r[..., 0] > .5) & flesh; jean = c[..., 2] > c[..., 0]; shoe = (r[..., 2] > .5) & (r[..., 3] < .125) & ~jean; legs = (r[..., 1] + r[..., 2] > .5) & ~shoe & (r[..., 3] < 1.06) & (jean | (r[..., 3] < .7) | (sat < .2) & (yy < .425) & ((xx < .28) | (xx > .72))); shirt = ~hands & ~legs & ~shoe & (gaussian_filter((sat > .45).astype('f4'), H / 500) > .5); coat = ~hands & ~legs & ~shoe & ~shirt
    # the trousers fill two whole islands of the texture; the leather belt with its buckle along their top keeps its own colour
    isle = ((xx < .292) | (xx > .708)) & (yy < .425); belt = isle & (yy < .036) & (gaussian_filter(((c[..., 0] > c[..., 2] * 1.05)).astype('f4'), H / 400) > .5); legs = (legs | isle) & ~belt; hands &= ~isle; shoe &= ~isle; shirt &= ~isle; coat &= ~isle
    return hands, legs, shoe, shirt, coat


def convert(src, avatar, pid, size=1024, edit=None):
    """edit(parts): hook that may change textures and vertices before the file is written."""
    arm = load(f'{src}/{avatar}_facial.fbx'); J0, _ = rest_of(arm); objs = [o for o in bpy.data.objects if o.type == 'MESH']; o = max(objs, key=lambda q: len(q.data.vertices)); me = o.data
    M = np.array(o.matrix_world); world = lambda a: (a @ M[:3, :3].T + M[:3, 3]) @ ZUP.T; n = len(me.vertices); co = np.empty(n * 3); kb = me.shape_keys.key_blocks; kb[0].data.foreach_get('co', co); base = co.reshape(n, 3).copy(); v0 = world(base)
    shapes = {}
    for k, mix in SHAPES.items():
        d = np.zeros((n, 3))
        for a, w in mix.items():
            if a in kb: kb[a].data.foreach_get('co', co); d += w * (co.reshape(n, 3) - base)
            else: print('fehlt', a)
        shapes[k] = d @ M[:3, :3].T @ ZUP.T
    W = weights(me, o.vertex_groups, (J0, v0)); R, J = canonical(J0); T = J - np.einsum('bij,bj->bi', R, J0); A = np.einsum('vb,bij->vij', W, R); v = np.einsum('vij,vj->vi', A, v0) + W @ T; shapes = {k: np.einsum('vij,vj->vi', A, d) for k, d in shapes.items()}
    dy = v[:, 1].min(); v[:, 1] -= dy; J[:, 1] -= dy; dz = (J[ID['foot_l'], 2] + J[ID['foot_r'], 2]) / 2; v[:, 2] -= dz; J[:, 2] -= dz; J[0] = 0
    me.calc_loop_triangles(); tr = np.array([t.vertices for t in me.loop_triangles]); lo = np.array([t.loops for t in me.loop_triangles]); mi = np.array([t.material_index for t in me.loop_triangles]); uv = np.array([u.uv for u in me.uv_layers[0].data])
    f4 = tr[:, [0, 1, 2, 2]]; u4 = uv[lo[:, [0, 1, 2, 2]]]; whole = Mesh(v, f4, u4, W, mi)
    # smooth normals across texture seams
    key = np.round(v0 * 2e4).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); nn = whole.calc_normals(); s = np.zeros((inv.max() + 1, 3)); np.add.at(s, inv, nn); whole.normals_override = unit(s[inv])
    mats = [re.sub(r'\.\d+$', '', m.name) for m in me.materials]; pre = mats[0].split('_')[0]; face = lambda part: np.isin(mi, [i for i, m in enumerate(mats) if m.split('_')[-1].startswith(part)])
    eye = W[:, [ID['eye_l'], ID['eye_r']]].sum(1) > .5; ef = eye[tr].all(1); P = dict(pre=pre, J=J, v=v, tr=tr, uv=uv[lo], mi=mi, head=face('head'), eye=ef, W=W, shapes=shapes, whole=whole, size=size)
    T_ = {}
    for part, sz in (('head', size), ('body', size), ('opacity', min(size, 1024))):
        for kind in ('color', 'normal', 'specular'): T_[part, kind] = tex(src, pre, part, kind, sz)
    P['tex'] = T_
    if pid == 'player': P['regions'] = regions(P)
    if edit: edit(P)
    G = GLB(); G.skeleton(J); st = {}
    def orm(part, lo_, hi_):
        s = T_[part, 'specular']; c = T_[part, 'color']; r = np.full(c.shape[:2], hi_, 'f4') if s is None else hi_ - (hi_ - lo_) * np.clip(s[..., :3].mean(2) / 255. * 1.6, 0, 1); im = np.stack([np.full_like(r, 1), r, sum(m * k for m, k in zip(P['regions'], (0, .5, .75, 1, .25))) if part == 'body' and 'regions' in P else np.zeros_like(r)], 2); return np.array(Image.fromarray((im * 255).astype('u1')).resize((512, 512), Image.LANCZOS))
    rgb = lambda a: a[..., :3]
    def put(name, mask, mat, morph=()):
        if not mask.any(): return
        m, ids = P['whole'].select(mask); st[name] = G.mesh(name, m, mat, {k: m.v + shapes[k][ids] for k in morph} or None)
    head = P['head']; has = [k for k in ('blink', 'smile', 'mouthOpen', 'browUp', 'browDown', 'squint')] if pid == 'player' else ['blink', 'smile', 'mouthOpen']
    put('skin', head & ~ef, G.material('skin', rgb(T_['head', 'color']), rgb(T_['head', 'normal']), orm('head', .42, .78)), has)
    # the iris and the white share the head texture; photographs of eyes are lit, so the white is brought down to what sits in a socket
    c = rgb(T_['head', 'color']); e = uv[lo][ef].reshape(-1, 2); a, b = e.min(0), e.max(0); x0, x1 = (np.array([a[0], b[0]]) % 1 * c.shape[1]).astype(int); y0, y1 = ((1 - np.array([b[1], a[1]]) % 1) * c.shape[0]).astype(int); print('Augen', x0, x1, y0, y1)
    put('eyes', ef, G.material('eyeball', np.array(Image.fromarray(c[max(0, y0 - 2):y1 + 2, max(0, x0 - 2):x1 + 2]).resize((256, 256), Image.LANCZOS)), rough=.12)); g = G.g['meshes'][-1]
    if ef.any():   # texture coordinates of the cut-out
        ac = G.g['accessors'][g['primitives'][0]['attributes']['TEXCOORD_0']]; bv = G.g['bufferViews'][ac['bufferView']]; o_ = bv['byteOffset']; q = np.frombuffer(bytes(G.b[o_:o_ + bv['byteLength']]), 'f4').reshape(-1, 2).copy(); H, Wd = c.shape[:2]; X0, X1, Y0, Y1 = max(0, x0 - 2), x1 + 2, max(0, y0 - 2), y1 + 2
        q[:, 0] = (q[:, 0] % 1 * Wd - X0) / (X1 - X0); q[:, 1] = (q[:, 1] % 1 * H - Y0) / (Y1 - Y0); G.b[o_:o_ + bv['byteLength']] = q.astype('f4').tobytes()
    put('cloth', face('body'), G.material('body', rgb(T_['body', 'color']), rgb(T_['body', 'normal']), orm('body', .55, .95)))
    if pid == 'player':
        import haircut
        m, im = haircut.cards(P); st['hair'] = G.mesh('hair', m, G.material('hair2', im, rough=.7, mask=.4, double=True))
    elif T_['opacity', 'color'] is not None:
        im = T_['opacity', 'color']; im = im if im.shape[2] == 4 else np.dstack([im, np.full(im.shape[:2], 255, 'u1')]); put('hair', face('opacity'), G.material('hair2', im, rough=.7, mask=.4, double=True), ['blink'] if pid == 'player' else ())
    os.makedirs(OUT, exist_ok=True); G.save(OUT + pid + '.glb'); json.dump(dict(height=float(v[:, 1].max()), tris=st), open(OUT + pid + '.json', 'w')); print(pid, avatar, 'Groesse %.2f' % v[:, 1].max(), st, mats); return P


if __name__ == '__main__': convert(sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]) if len(sys.argv) > 4 else 1024)
