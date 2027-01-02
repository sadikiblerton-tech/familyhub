"""Definitions of the player and the passers-by."""
import numpy as np
import fabric, hair
from garments import BodySurface
from geom import *
from body import ID, NAMES


# ---------------------------------------------------------------------------------- hair styles
def short_textured(top=.046, side=.012, n=2300, sweep=.30, width=.0105, up=.13, fringe=.0, vol=.0):
    """`vol` 0..1 lets the hair on top stand away from the head instead of lying on it. Short scissor cut: every card grows away from the whorl at the crown, so that one continuous flow covers top, sides and nape without a visible step."""
    def f(B, look, faces, npc):
        H = (B.headtop - B.J[7][1]) / .115; S = BodySurface(B); W = np.array([.010, .100, -.128]) * H
        def top_(r): return sstep(.030 * H, .092 * H, r[:, 1] + .22 * np.clip(r[:, 2] + .085, -.06, .02))
        def length(r, rng):
            t = top_(r); fr = sstep(-.05, .0, r[:, 2]) * t; crown = np.exp(-(np.linalg.norm(r - W, axis=1) / (.045 * H))**2)
            return ((side * (1.35 - .45 * sstep(.0, -.065, r[:, 1])) + (top - side) * t**1.3) * (1 - .10 * crown) + fringe * fr) * rng.uniform(.82 - .30 * sstep(-.03, -.06, r[:, 1]), 1.10, len(r))
        def flow(r, n_, rng):
            v = r - W; d = np.linalg.norm(v, axis=1)[:, None]; near = np.exp(-(d / (.022 * H))**2); out = v / (d + .006) * (1 - near) + np.array([.35, 0, .95]) * near; t = top_(r)[:, None]; swirl = np.cross(n_, out) * np.exp(-d / (.040 * H)) * .9
            fw = np.stack([sweep * sstep(-.10, .0, r[:, 2]), 0 * r[:, 0], .35 * sstep(-.11, -.02, r[:, 2])], 1) * t
            down = np.stack([0 * r[:, 0], -1 + 0 * r[:, 0], -.30 * sstep(-.11, -.07, r[:, 2])], 1) * (1 - t)
            return out + swirl + fw + down + .16 * np.stack([noise3(r, 45, 1), noise3(r, 45, 2), noise3(r, 45, 3)], 1) * (.4 + t) + rng.normal(0, .05, r.shape)
        lift = lambda r, rng: np.clip(.07 + up * top_(r) + .16 * sstep(-.03, .0, r[:, 2]) * top_(r) + rng.normal(0, .035 + .05 * vol, len(r)), .03, .7)
        k = .42 if npc else 1
        st = dict(length=length, flow=flow, lift=lift, gravity=.10, seg=2 if npc else 3, curl=.02, roll=.10, tiles=5, taper=[.9, 1.1, 1, .7], pull=lambda c, nn: -nn * (.30 - .27 * vol * top_(c)[:, None]), layers=.005, gap=.0015, rim=.10, wide=lambda r: 1 - .48 * sstep(-.025, -.06, r[:, 1]))
        m = hair.grow(B, look, faces, st, int(n * k), look.seed, width * (1.9 if npc else 1), collide=S)
        c = hair.cap(B, look, faces, grow_out=lambda r: .0010 + (.0012 if npc else .005 - .0035 * vol) * top_(r))
        # soft edge: fine single hairs in front of the hairline and along the nape, no blunt rim
        if npc: return [c, m]
        ed = hair.grow(B, look, faces, dict(length=lambda r, rng: np.minimum(length(r, rng), .022) * rng.uniform(.45, .9, len(r)), flow=flow, lift=.06, gravity=.10, seg=2, curl=.03, roll=.20, thr=.12, tiles=7, taper=[.5, 1, .9, .4], rim=.10), 1700, look.seed + 7, .0065)
        return [c, m, ed]
    return f


def cropped(length=.009, cap_out=.0018, n=900, width=.012):
    """Very short or tightly curled hair: a dense cap with a soft fringe of short cards."""
    def f(B, look, faces, npc):
        L = lambda r, rng: length * rng.uniform(.7, 1.3, len(r)); flow = lambda r, n_, rng: np.array([0, -.6, -.3]) + rng.normal(0, .5, r.shape)
        m = hair.grow(B, look, faces, dict(length=L, flow=flow, lift=.45, seg=1, curl=.1, roll=.3, tiles=6), int(n * (.35 if npc else 1)), look.seed, width)
        return [hair.cap(B, look, faces, gap=cap_out), m]
    return f


def long_hair(length=.20, part=.012, n=520, width=.020, vol=.010, wave=.02, hang=.0, fringe=False, thr=.3):
    """Bob to shoulder length: cards fall from the parting over the skull and then straight down."""
    def f(B, look, faces, npc):
        H = (B.headtop - B.J[7][1]) / .115; S = BodySurface(B)
        def L(r, rng):
            base = length * H / 1.0 - np.clip(.085 * H - r[:, 1], 0, .2) * .75      # roots further down need less length for an even hem
            k = np.maximum(base, .03); fr = sstep(-.03, -.01, r[:, 2]) * (np.abs(r[:, 0]) < .035)
            return np.where((fr > .5) & fringe, .062, k) * rng.uniform(.93, 1.05, len(r))
        def flow(r, n_, rng):
            sd = np.where(r[:, 0] > part, 1, -1.); fr = (sstep(-.03, -.01, r[:, 2]) * (np.abs(r[:, 0]) < .035))[:, None] * fringe
            d = np.stack([sd * (.9 + 0 * sd), -.35 + 0 * sd, -.55 * sstep(-.14, .0, r[:, 2]) - .2], 1)
            return d * (1 - fr) + fr * np.stack([.25 + 0 * sd, -.3 + 0 * sd, 1 + 0 * sd], 1) + .10 * np.stack([noise3(r, 40, 1), noise3(r, 40, 2), noise3(r, 40, 3)], 1) + rng.normal(0, .03, r.shape)
        st = dict(length=L, flow=flow, lift=.03, gravity=.85, seg=8 if npc else 10, cling=.9, curl=wave, roll=.10, tiles=4, taper=[.9, 1.15, 1.1, .8], layers=vol, gap=.004, hang=hang, thr=thr)
        m = hair.grow(B, look, faces, st, int(n * (.62 if npc else 1)), look.seed, width * (1.25 if npc else 1), collide=S)
        return [hair.cap(B, look, faces, grow_out=lambda r: .002 + .003 * sstep(.05 * H, .09 * H, r[:, 1])), m]
    return f


def bun(n=480, width=.018):
    """Combed back tightly into a knot."""
    def f(B, look, faces, npc):
        S = BodySurface(B); e = (B.J[ID['eye_l']] + B.J[ID['eye_r']]) / 2; H = (B.headtop - e[1]) / .115; K = np.array([0, .045 * H, -.172 * H])
        flow = lambda r, n_, rng: unit(K - r) + rng.normal(0, .03, r.shape)
        L = lambda r, rng: np.clip(np.linalg.norm(K - r, axis=1) * .95, .02, .14)
        m = hair.grow(B, look, faces, dict(length=L, flow=flow, lift=.05, seg=3 if npc else 5, curl=.01, roll=.08, tiles=3, layers=.004, gap=.003, pull=lambda c, n_: unit(K - c) * .6), int(n * (.6 if npc else 1)), look.seed + 3, width * 1.3, collide=S)
        a = np.linspace(0, 2 * np.pi, 15); t = np.linspace(0, np.pi, 9); A, T = np.meshgrid(a, t); R = .031 * H * (1 + .06 * np.sin(5 * A + 3 * T))
        V = np.stack([R * np.sin(T) * np.cos(A), R * np.sin(T) * np.sin(A) * 1.0, .78 * R * np.cos(T)], -1).reshape(-1, 3) + e + K + [0, 0, -.008]
        f_ = np.array([[i * 15 + j, i * 15 + j + 1, i * 15 + j + 16, i * 15 + j + 15] for i in range(8) for j in range(14)]); uv = np.stack([(.06 + .88 * ((A * 2 / np.pi) % 1)) / 8, .95 - .55 * np.abs(((T * 2 / np.pi) % 1) - .5) * 2], -1).reshape(-1, 2)
        W = np.zeros((len(V), len(NAMES))); W[:, ID['head']] = 1; k = Mesh(V, f_[:, ::-1], uv[f_[:, ::-1]], W)
        return [hair.cap(B, look, faces, gap=.003), m, k]
    return f


PLAYER = dict(
    id='player', npc=False,
    body=dict(gender=1.0, age=.545, muscle=.56, weight=.48, height=.5, proportions=.72, height_m=1.75,
              details={'head/head-oval': .25, 'nose/nose-scale-horiz-decr': .15, 'chin/chin-jaw-drop-decr': .15, 'mouth/mouth-scale-horiz-decr': .2}),
    look=dict(tone=(.755, .585, .500), age=31, hair=(.235, .160, .105), beard=.55, iris=(.27, .36, .38), seed=4, red=.55, hairline=dict(front=.60, temple=.013, burn=.018, nape=.070)),
    hair=short_textured(top=.049, side=.014, up=.30, sweep=.34, n=2000, width=.0125, vol=1.), strands=2.2,
    shoe=dict(kind='sneaker'),
    leg=dict(cut={}, paint=lambda B, t: fabric.paint_jeans(B, t, (.165, .215, .30), .45)),
    top=dict(cut=dict(hem=.925, open_y=1.33, collar=.040, collar_lean=.0, spread=.085, rib_gap=.010, sleeve=2.07, gap_arm=.016, gap_body=.015), paint=lambda B: fabric.paint_jacket(B, None, (.175, .215, .215), zip_y=1.33),
             under=dict(hem=1.0, neck_drop=.004, neck_tilt=.50, gap_body=.006, gap_arm=.006, rib_gap=.005), under_paint=lambda B: fabric.paint_knit(B, (.70, .69, .665), .03, neck=.020)),
)
CAU, AFR, ASI = ({k: 1.0} for k in ('caucasian', 'african', 'asian'))
JK = dict(rib_gap=.010, sleeve=2.05, gap_arm=.016, gap_body=.016); J_ = lambda c, **k: (lambda B: fabric.paint_jacket(B, None, c, **k)); KN = lambda c, **k: (lambda B: fabric.paint_knit(B, c, **k)); JE = lambda c, f=.45, **k: (lambda B, t: fabric.paint_jeans(B, t, c, f, **k))
TEE = dict(hem=1.0, neck_drop=.004, neck_tilt=.50, gap_body=.006, gap_arm=.006, rib_gap=.005)
def npc(id, body, look, hair, shoe, leg, top, **k): return dict(id=id, npc=True, body=body, look=look, hair=hair, shoe=shoe, leg=leg, top=top, **k)


NPCS = [
    npc('npc_m1', dict(gender=1., age=.64, muscle=.50, weight=.66, height=.5, proportions=.5, height_m=1.80, details={'head/head-round': .4, 'stomach/stomach-pregnant-incr': .12}),
        dict(tone=(.74, .565, .48), age=46, hair=(.20, .15, .11), grey=.30, beard=.9, iris=(.34, .30, .20), seed=11, red=1.2, hairline=dict(front=.68, temple=.020)), short_textured(top=.032, side=.009, sweep=.5, up=.16),
        dict(kind='leather', color=(.16, .095, .06), sole=(.10, .08, .07), lace=(.10, .07, .05)), dict(paint=JE((.50, .43, .33), chino=True)),
        dict(cut=dict(hem=.93, neck_drop=.006, sleeve=2.04, rib_gap=.010, gap_body=.014, gap_arm=.014), paint=KN((.085, .115, .175), gauge=.006, neck=.022, hem=.05, melange=.14), thick=.005)),
    npc('npc_m2', dict(gender=1., age=.90, muscle=.40, weight=.56, height=.5, proportions=.45, height_m=1.71),
        dict(tone=(.76, .60, .52), age=73, hair=(.36, .35, .335), grey=.75, beard=.25, iris=(.33, .40, .45), seed=12, red=1.35, brow=.9, hairline=dict(front=.95, temple=.030)), short_textured(top=.022, side=.011, sweep=.8, up=.06, n=1900),
        dict(kind='leather', color=(.20, .15, .11), sole=(.13, .11, .10), lace=(.14, .11, .08)), dict(paint=JE((.235, .235, .24), chino=True)),
        dict(cut=dict(hem=.88, collar=.045, collar_lean=.05, open_y=1.36, **JK), paint=J_((.43, .385, .30), zip_y=1.36), under=TEE, under_paint=KN((.30, .36, .44), neck=.020))),
    npc('npc_m3', dict(gender=1., age=.48, muscle=.66, weight=.45, height=.5, proportions=.8, height_m=1.84, race=AFR),
        dict(tone=(.315, .195, .140), age=24, hair=(.035, .028, .025), beard=.35, iris=(.13, .075, .045), lips=(.36, .205, .18), seed=13, red=.35, freckle=.1, hairline=dict(front=.62, temple=.006)), cropped(.008, .0018),
        dict(kind='sneaker', color=(.10, .10, .11), accent=(.55, .55, .56), sole=(.80, .80, .78), lace=(.12, .12, .13)), dict(paint=JE((.055, .058, .066), .12, thread=(.10, .10, .11))),
        dict(cut=dict(hem=.94, sleeve=.62, neck_drop=.004, neck_tilt=.50, loose_hem=True, loose_cuff=True, gap_body=.016, gap_arm=.020, rib_gap=.016), paint=KN((.60, .255, .145), neck=.020, hem=.022), thick=.0025)),
    npc('npc_m4', dict(gender=1., age=.56, muscle=.48, weight=.44, height=.5, proportions=.65, height_m=1.74, race=ASI),
        dict(tone=(.735, .560, .435), age=34, hair=(.045, .038, .036), beard=.15, iris=(.15, .085, .05), lips=(.60, .38, .33), seed=14, red=.7, freckle=.15, hairline=dict(front=.58, temple=.008)), short_textured(top=.058, side=.016, sweep=.15, up=.20, fringe=.008),
        dict(kind='sneaker', color=(.28, .33, .31), accent=(.80, .80, .77), sole=(.78, .77, .73)), dict(paint=JE((.115, .155, .235), .30)),
        dict(cut=dict(hem=.90, collar=.05, collar_lean=.03, open_y=1.38, **JK), paint=J_((.44, .125, .09), zip_y=1.38), under=TEE, under_paint=KN((.12, .12, .13), neck=.020))),
    npc('npc_w1', dict(gender=0., age=.50, muscle=.48, weight=.42, height=.5, proportions=.8, height_m=1.68, cup=.42, firmness=.7),
        dict(tone=(.80, .625, .545), age=27, hair=(.33, .215, .125), beard=0, iris=(.24, .33, .26), lips=(.70, .40, .38), seed=21, brow=.72, freckle=.5, hairline=dict(front=.62, temple=.0)), long_hair(.262, part=.012, n=700, hang=.55),
        dict(kind='sneaker', color=(.82, .81, .78), accent=(.60, .42, .40)), dict(cut=dict(gap=.005, hem_r=.050, knee_gap=.010), paint=JE((.16, .22, .32), .55), folds=.8),
        dict(cut=dict(hem=.97, collar=.0, open_y=1.27, neck_drop=.0, **JK), paint=J_((.27, .34, .30), zip_y=1.27), under={**TEE, 'neck_drop': .018}, under_paint=KN((.72, .70, .67), neck=.016)), lash=.0105),
    npc('npc_w2', dict(gender=0., age=.69, muscle=.45, weight=.70, height=.5, proportions=.45, height_m=1.64, cup=.62, firmness=.4),
        dict(tone=(.765, .585, .505), age=52, hair=(.27, .140, .095), beard=0, iris=(.26, .20, .12), lips=(.66, .34, .33), seed=22, red=1.15, brow=.7, hairline=dict(front=.62, temple=.0)), long_hair(.165, part=-.018, n=520, vol=.016, fringe=True),
        dict(kind='leather', color=(.09, .085, .09), sole=(.08, .08, .08), lace=(.08, .08, .08)), dict(cut=dict(hem_r=.058), paint=JE((.075, .095, .14), .18)),
        dict(cut=dict(hem=.87, neck_drop=.010, sleeve=2.04, gap_body=.016, gap_arm=.016, rib_gap=.012), paint=KN((.37, .085, .12), gauge=.007, neck=.024, hem=.05), thick=.005), lash=.0095),
    npc('npc_w3', dict(gender=0., age=.89, muscle=.38, weight=.55, height=.5, proportions=.4, height_m=1.60, cup=.5, firmness=.25),
        dict(tone=(.775, .620, .545), age=71, hair=(.42, .41, .395), grey=.8, beard=0, iris=(.30, .38, .46), lips=(.66, .41, .38), seed=23, red=1.3, brow=.6, hairline=dict(front=.62, temple=.0)), long_hair(.115, part=.022, n=560, vol=.020, wave=.06, fringe=True),
        dict(kind='leather', color=(.34, .29, .24), sole=(.25, .22, .19), lace=(.30, .26, .22)), dict(cut=dict(hem_r=.060), paint=JE((.20, .20, .235), chino=True)),
        dict(cut=dict(hem=.83, collar=.045, collar_lean=.06, open_y=1.25, **JK), paint=J_((.30, .40, .50), zip_y=1.25), under={**TEE, 'neck_drop': .010}, under_paint=KN((.68, .64, .56), neck=.020))),
    npc('npc_w4', dict(gender=0., age=.57, muscle=.52, weight=.50, height=.5, proportions=.7, height_m=1.71, cup=.5, firmness=.6, race={'african': .55, 'caucasian': .45}),
        dict(tone=(.525, .355, .265), age=36, hair=(.060, .042, .034), beard=0, iris=(.16, .09, .05), lips=(.50, .25, .23), seed=24, red=.5, freckle=.15, brow=.8, hairline=dict(front=.60, temple=.0)), bun(),
        dict(kind='sneaker', color=(.72, .70, .66), accent=(.15, .15, .17)), dict(cut=dict(gap=.005, hem_r=.050, knee_gap=.010), paint=JE((.05, .052, .06), .10, thread=(.09, .09, .10)), folds=.8),
        dict(cut=dict(hem=.80, collar=.055, collar_lean=.06, open_y=1.30, loose_hem=True, **JK), paint=J_((.50, .40, .28), zip_y=None, button=True, rib=None), under={**TEE, 'neck_drop': .006}, under_paint=KN((.13, .13, .14), neck=.020)), lash=.0105),
]
PEOPLE = {p['id']: p for p in [PLAYER, *NPCS]}
