"""Builds one character: python build.py <id>  ->  test-out/character/raw/<id>.glb (packed later by pack.mjs)."""
import sys, os, pickle, time, hashlib, json
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import mh, skin, hair, fabric, folds
from geom import *
from body import Body, ID, NAMES
from garments import *
from shoes import shoe, sock
from glb import GLB

ROOT = os.path.abspath(os.path.dirname(__file__) + '/../..'); TMP = ROOT + '/test-out/character'; RAW = TMP + '/raw'
os.makedirs(RAW, exist_ok=True); os.makedirs(TMP + '/cache', exist_ok=True)


def cached(key, fn):
    src = open(os.path.dirname(os.path.abspath(__file__)) + '/garments.py').read() + open(os.path.dirname(os.path.abspath(__file__)) + '/cloth.py').read()
    p = f"{TMP}/cache/{hashlib.md5((key + src).encode()).hexdigest()[:16]}.pkl"
    if os.path.exists(p): return pickle.load(open(p, 'rb'))
    r = fn(); pickle.dump(r, open(p, 'wb')); return r


def eyeballs(B, rings=9, seg=18):
    out = []
    b = B.base
    for s in 'lr':
        e = B.J[ID[f'eye_{s}']]; g = b.groups[f'helper-{s}-eye']; R = np.median(np.linalg.norm(B.v[g] - e, axis=1)) * .995
        th = np.r_[0, np.array([.10, .24, .38, .43, .55, .75, 1.0, 1.3, 1.6])[:rings]]; V = [[0, 0, 1.0]]; U = [[.5, .5]]
        a = np.arange(seg) / seg * 2 * np.pi
        for t in th[1:]:
            for x in a: V.append([np.sin(t) * np.cos(x), np.sin(t) * np.sin(x), np.cos(t)]); r = t / (np.pi / 2) / 2; U.append([.5 + r * np.cos(x), .5 + r * np.sin(x)])
        V = np.array(V); U = np.array(U); ang = np.arccos(np.clip(V[:, 2], -1, 1))
        V = V * (R * (1 + .035 * np.clip(1 - (ang / .42)**2, 0, 1)**1.0))[:, None] + e
        f = [[0, 1 + i, 1 + (i + 1) % seg, 1 + (i + 1) % seg] for i in range(seg)]
        for k in range(len(th) - 2):
            o = 1 + k * seg; f += [[o + i, o + seg + i, o + seg + (i + 1) % seg, o + (i + 1) % seg] for i in range(seg)]
        f = np.array(f); W = np.zeros((len(V), len(NAMES))); W[:, ID[f'eye_{s}']] = 1
        out.append(Mesh(V, f, np.clip(U, .002, .998)[f], W))
    return join(out)


EXPR = 'expression/units/caucasian/'
MORPHS = dict(blink=['eye-left-closure', 'eye-right-closure'], smile=['mouth-corner-puller'], browUp=['eyebrows-left-up', 'eyebrows-right-up'],
              browDown=['eyebrows-left-down', 'eyebrows-right-down'], mouthOpen=['mouth-open'], squint=['eye-left-slit', 'eye-right-slit'])


def tc_open(top): return top['cut'].get('open_y')


def build(cfg):
    t0 = time.time(); name = cfg['id']; npc = cfg.get('npc', True); ts = cfg.get('tex', 1024 if npc else 2048)
    b = mh.Base(); B = Body(b, **cfg['body']); look = skin.Look(**cfg['look']); isl = skin.islands(b)
    lvl = 0 if npc else 1
    kind = cfg.get('shoe', dict(kind='sneaker')); sh = [shoe(B, s, kind['kind'], *((16, 9) if npc else (30, 17)), laces=not npc) for s in 'lr']
    key = json.dumps(cfg['body'], sort_keys=True) + json.dumps({k: v for k, v in cfg.items() if k in ('leg', 'top', 'shoe')}, sort_keys=True, default=lambda o: 'fn') + str(npc)
    full = [shoe(B, s, kind['kind'], laces=False) for s in 'lr']
    leg = cfg.get('leg', {}); T = cached('T' + key, lambda: trousers(B, BodySurface(B), shoes=full, **leg.get('cut', {})))
    top = cfg['top']; S = BodySurface(B, [T[1]]) ; U = cached('U' + key, lambda: upper(B, S, **top['cut']))
    folds.trouser_folds(T, B, leg.get('folds', 1.), look.seed); folds.upper_folds(U, B, top.get('folds', 1.), tc_open(top), look.seed)
    print('garments', round(time.time() - t0, 1))
    # ------------------------------------------------------------- visible skin
    neck = B.J[ID['neck_01']]; c = B.v[b.f].mean(1)
    under = top.get('under'); tc = top['cut']
    nd, nt = (under or tc).get('neck_drop', .012), (under or tc).get('neck_tilt', .55)
    if tc.get('collar') and not under: nd = nd - .012
    sl = (under or tc).get('sleeve', 1.93) if not under else 1.93
    arml, armr = (B.W[:, [ID[x] for x in NAMES if x.startswith(('upperarm', 'lowerarm', 'hand')) and x.endswith(s)]].sum(1)[b.f].mean(1) for s in ('_l', '_r'))
    al = np.where(arml > .5, arm_coord(B, c, 'l')[0], 0); ar = np.where(armr > .5, arm_coord(B, c, 'r')[0], 0)
    chest = ((c[:, 1] - (neck[1] - nd)) + (c[:, 2] - neck[2]) * nt > -.035) & (np.abs(c[:, 0]) < .14) & (arml < .5) & (armr < .5)
    ml, mr = al > sl - .16, ar > sl - .16
    front_eye = c[:, 2] > B.J[ID['eye_l'], 2] + .006
    isl['chest'] = isl['torso']; isl['arm_l'] = isl['torso']; isl['arm_r'] = isl['torso']
    short = sl < 1.8
    if short: rects = dict(head=(0, .46, 1, 1, 1, None), hand_l=(0, 0, .30, .24, 0, None), hand_r=(.31, 0, .61, .24, 0, None), arm_l=(0, .25, .49, .45, 0, ml), arm_r=(.50, .25, .99, .45, 0, mr), chest=(.62, .0, .98, .18, 0, chest))
    else: rects = dict(head=(0, .30, 1, 1, 1, None), hand_l=(0, 0, .40, .29, 0, None), hand_r=(.41, 0, .81, .29, 0, None), chest=(.82, .17, 1, .29, 0, chest))
    rects |= dict(eye_l=(.90 if not short else .62, .11 if not short else .19, .95 if not short else .67, .16 if not short else .24, 0, front_eye), eye_r=(.95 if not short else .68, .11 if not short else .19, 1 if not short else .73, .16 if not short else .24, 0, front_eye))
    if not npc: rects['mouth'] = (.82, 0, 1, .10, 0, None)
    F, uv = skin.face_uv(B, rects, isl)
    sm = Mesh(B.v, b.f[F], uv, B.W)
    occ_v = [B.v, U[1].v]; occ_f = [b.f[b.fgrp == 'body'], U[1].f + len(B.v)]
    hst = cfg['hair'](B, look, isl['head'], npc) if cfg.get('hair') else []
    tex = skin.paint(B, uv, F, ts, look, (np.concatenate(occ_v), np.concatenate(occ_f)), ao_rays=24 if npc else 48)
    print('skin', round(time.time() - t0, 1))
    # ------------------------------------------------------------- cloth atlas
    cv = fabric.Canvas(ts); rng = 20 if npc else 36
    allv, allf, o = [], [], 0
    for m in [B.v, U[1].v, T[1].v] + [x.v for x in full]: allv.append(m)
    for f in [b.f[b.fgrp == 'body'], U[1].f, T[1].f] + [x.f for x in full]: allf.append(f + o); o += len(allv[len(allf) - 1])
    allv, allf = np.concatenate(allv), np.concatenate(allf)
    def ao_for(L):
        a = skin.ao_field(allv, allf, L[1].v, L[1].calc_normals(), rng, .22); fine = L[-1]
        # level 1 -> fine through the linear subdivision weights
        x = a[:, None]
        for l in L[2:]: x = l.lin @ x
        return x[:, 0]
    items = []
    uo = [U[lvl], U[-1]]; cv.add(uo[0], uo[1], top['paint'](B), 1.0 if not under else 1.0, ao_for(U), folds.seam_upper(B, 'jacket' if top['cut'].get('collar', 0) > 0 else True)); items.append(('hem', uo[0], top.get('thick', .004)))
    lo = [T[lvl], T[-1]]; ltop = T[0].attrs['rest'][:, 1].max(); cv.add(lo[0], lo[1], leg['paint'](B, ltop), .92, ao_for(T), folds.seam_trousers(B)); items.append(('hem', lo[0], .0028))
    if under:
        V = cached('V' + key, lambda: upper(B, BodySurface(B), sim=False, **under)); Uu = []
        oy = tc.get('open_y', 9) - .05
        for k in (lvl, 2):
            m = V[k]; cc = m.v[m.f].mean(1); oo = V[0].v[V[0].f].mean(1); q0 = (oo[:, 1] > oy) & (np.abs(oo[:, 0]) < .125) & (oo[:, 2] > neck[2] - .012); q = np.repeat(q0, 4**k)
            Uu.append(m.select(q)[0])
        cv.add(Uu[0], Uu[1], top['under_paint'](B), 1.0, None, folds.seam_upper(B, False)); items.append(('neck', Uu[0], .003))
    pnt = fabric.paint_shoe(**kind)
    for x, s in zip(sh, 'lr'):
        cv.add(x, x, pnt, .9, None); items.append((None, x, 0))
    if not npc:
        for s in 'lr': k = sock(B, s); cv.add(k, k, pnt, .5, None); items.append((None, k, 0))
    ct = cv.bake(); gm = []
    for kind_, m, th in items:
        if kind_:
            loops = [l for l in boundary_loops(m.f) if len(l) > 7]
            if kind_ == 'neck': loops = loops[:0]
            m = turn_hems(m, loops, .016 if npc else .022, th) if loops else m
        gm.append(Mesh(m.v, m.f, m.uv, m.w))
    cloth_m = join(gm)
    print('cloth', round(time.time() - t0, 1))
    # ------------------------------------------------------------- export
    G = GLB(); G.skeleton(B.J); st = {}
    ms = G.material('skin', tex['albedo'], tex['normal'], tex['orm'], nscale=1.0)
    mo = {}
    for k, l in MORPHS.items():
        if npc and k not in ('blink', 'smile', 'mouthOpen'): continue
        v = mh.human(b, **{**cfg['body'], 'details': {**cfg['body'].get('details', {}), **{EXPR + x: 1.0 for x in l}}})
        d = v - B.v0; d[:, :] -= 0
        keep = B.W[:, ID['head']] + B.W[:, ID['neck_01']] > .5
        d = np.where(keep[:, None] & (np.abs(d).max(1) > 1e-5)[:, None], d, 0)
        mo[k] = (B.v + d, d)
    if not npc:   # teeth and tongue share the skin atlas corner of the mouth island: simple constant uv
        pass
    smc, ids = sm.select(np.ones(len(sm.f), bool))
    st['skin'] = G.mesh('skin', smc, ms, {k: v[0][ids] for k, v in mo.items()})
    mc = G.material('cloth', ct['albedo'], ct['normal'], ct['orm'], double=False); st['cloth'] = G.mesh('cloth', cloth_m, mc)
    me = G.material('eye', skin.eye_texture(look, 256 if npc else 512), rough=.06); st['eyes'] = G.mesh('eyes', eyeballs(B, *((7, 12) if npc else (9, 18))), me)
    if not npc:
        tm = []
        for g in ('helper-upper-teeth', 'helper-lower-teeth'):
            k = b.fgrp == g; tm.append(Mesh(B.v, b.f[k], None, B.W).select(np.ones(k.sum(), bool))[0])
        st['teeth'] = G.mesh('teeth', join(tm), G.material('teeth', rough=.25, color=(.72, .68, .60)))
    ls = hair.lashes(B, up=cfg.get('lash', .0085), n=10 if npc else 14)
    lm = {k: v for k, v in mo.items() if k in ('blink', 'squint')}
    lv = {k: hair.lashes(B, v=B.v + v[1], up=cfg.get('lash', .0085), n=10 if npc else 14).v for k, v in lm.items()}
    hm = join(hst + [ls]); nv = len(hm.v) - len(ls.v)
    hc = [min(1, x * 1.0) for x in look.hair]
    mt = G.material('hair', hair.strand_texture(512 if npc else 1024, color=hc, grey=look.grey, contrast=cfg.get('strands', 1.)), rough=.48, mask=.42 if not npc else .38, double=True)
    st['hair'] = G.mesh('hair', hm, mt, {k: np.concatenate([hm.v[:nv], v]) for k, v in lv.items()})
    G.save(f'{RAW}/{name}.glb')
    json.dump(dict(id=name, height=float(B.headtop), leg=float(B.J[ID['thigh_l'], 1]), tris={k: v[0] for k, v in st.items()}), open(f'{RAW}/{name}.json', 'w'))
    print(name, st, 'total', sum(v[0] for v in st.values()), 'tris', round(time.time() - t0, 1), 's')
    return B


if __name__ == '__main__':
    from people import PEOPLE
    for n in sys.argv[1:]: build(PEOPLE[n])
