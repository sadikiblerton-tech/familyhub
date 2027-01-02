"""Authors every animation clip from published gait biomechanics and key poses; output public/models/character/anims.{json,bin}.

Sources for the curves (numbers re-typed as parameters, no data files copied): Perry & Burnfield, Gait Analysis;
Winter, Biomechanics and Motor Control of Human Movement; Novacheck 1998, The biomechanics of running.
Rest frames are world aligned (identity), so a bone rotation is simply a rotation relative to the bind pose.
Foot channels (per foot): print x, print z, print yaw, pitch (+ = heel up), lift, toe bend, contact 0/1.
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh
from body import Body, NAMES, PARENT, ID
from geom import unit, rot_between, axis_rot, sstep
from people import PLAYER

ROOT = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../..')
D = np.pi / 180
B = Body(mh.Base(), **PLAYER['body']); J = B.J
LOC = np.array([J[i] - (J[PARENT[i]] if PARENT[i] >= 0 else 0) for i in range(len(NAMES))])
HIP = J[ID['thigh_l']] - J[ID['pelvis']]; L1 = np.linalg.norm(LOC[ID['calf_l']]); L2 = np.linalg.norm(LOC[ID['foot_l']])
ANK = J[ID['foot_l'], 1]; BALL = J[ID['ball_l']] - J[ID['foot_l']]; HEEL = np.array([0, -ANK, -.060]); TOE = np.array([0, -ANK, .205]); PY = J[ID['pelvis'], 1]
A1, A2 = np.linalg.norm(LOC[ID['lowerarm_l']]), np.linalg.norm(LOC[ID['hand_l']])
REST_ABD = np.arctan(.40)
FING = ('index', 'middle', 'ring', 'pinky')


def Rx(a): c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Ry(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def Rz(a): c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def quat(R):
    """Matrix to quaternion x,y,z,w."""
    m = R; t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2; q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    else:
        i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3
        s = np.sqrt(max(1e-12, 1 + m[i, i] - m[j, j] - m[k, k])) * 2; q = [0, 0, 0, 0]
        q[i] = s / 4; q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s; q[3] = (m[k, j] - m[j, k]) / s
    return np.array(q)


def foot_transform(pr, side):
    """Print channel -> ankle position and foot rotation in root space, toe bend handled separately."""
    x, z, yaw, th, lift, toe, c = pr
    Y = Ry(yaw)
    if th >= 0:   # rolls over the ball, later over the toe tip
        a = min(th, 42 * D); tip = max(0, th - 42 * D)
        piv = np.array([0, ANK + BALL[1], BALL[2]])
        p = piv + Rx(th) @ (-np.array([0, BALL[1], BALL[2]])); p[1] += np.sin(tip) * .085; p[2] += (1 - np.cos(tip)) * .02
    else:         # rocks on the rounded heel
        piv = np.array([0, 0, HEEL[2]]); p = piv + Rx(th) @ np.array([0, ANK, -HEEL[2]])
    p = Y @ p + np.array([x, lift, z])
    return p, Y @ Rx(th)


class Pose:
    """Everything needed for one frame, in degrees and metres."""
    def __init__(s, **k):
        s.p = np.zeros(3); s.pelvis = np.zeros(3)     # pelvis offset; pitch (forward +), roll (left side up +), yaw (left +)
        s.spine = np.zeros(3); s.neck = np.zeros(3); s.head = np.zeros(3)
        s.clav = dict(l=np.zeros(2), r=np.zeros(2))   # raise, forward
        # shoulder flexion, abduction, axial twist, elbow flexion, forearm pronation; hand flexion, deviation
        s.arm = dict(l=np.array([2., 9., 8., 16., 0., 0., 0.]), r=np.array([2., 9., 8., 16., 0., 0., 0.]))
        s.curl = dict(l=np.array([14., 26., 30., 34., 38.]), r=np.array([14., 26., 30., 34., 38.]))  # thumb..pinky
        s.feet = dict(l=np.array([.095, .01, 7 * D, 0, 0, 0, 1.]), r=np.array([-.095, .01, -7 * D, 0, 0, 0, 1.]))
        s.hand = dict(l=None, r=None)                 # optional IK: (position, rotation or None, elbow pole)
        s.knee = dict(l=0., r=0.)                     # extra outward knee angle
        for a, b in k.items(): setattr(s, a, b)

    def lerp(s, o, t):
        r = Pose()
        for a in ('p', 'pelvis', 'spine', 'neck', 'head'): setattr(r, a, getattr(s, a) * (1 - t) + getattr(o, a) * t)
        for a in ('clav', 'arm', 'curl', 'feet', 'knee'): setattr(r, a, {k: np.asarray(getattr(s, a)[k]) * (1 - t) + np.asarray(getattr(o, a)[k]) * t for k in 'lr'})
        return r


def two_bone(h, t, l1, l2, pole, maxr=.9992):
    d = t - h; n = np.linalg.norm(d); r = np.clip(n, .15, (l1 + l2) * maxr); u = d / n
    ca = np.clip((l1 * l1 + r * r - l2 * l2) / (2 * l1 * r), -1, 1); a = np.arccos(ca)
    pl = unit(pole - u * (pole @ u)); k = h + l1 * (u * np.cos(a) + pl * np.sin(a))
    return k, h + u * r


def aim(rest_dir, rest_pole, d, pole):
    """Rotation taking the rest bone direction/pole pair to the wanted pair."""
    def fr(a, b): a = unit(a); b = unit(b - a * (a @ b)); return np.stack([a, b, np.cross(a, b)], 1)
    return fr(d, pole) @ fr(rest_dir, rest_pole).T


def solve(P):
    """Pose -> global rotations (bones,3,3), pelvis position. Returns local quats and diagnostics."""
    n = len(NAMES); G = [np.eye(3)] * n; X = np.zeros((n, 3))
    def put(name, L):
        i = ID[name]; p = PARENT[i]; G[i] = G[p] @ L; X[i] = X[p] + G[p] @ LOC[i]
    pi_ = ID['pelvis']; a = P.pelvis * D
    G[pi_] = Ry(a[2]) @ Rz(a[1]) @ Rx(a[0]); X[pi_] = J[pi_] + P.p
    sp = P.spine * D
    for nm, k in (('spine_01', .30), ('spine_02', .33), ('spine_03', .37)): put(nm, Ry(sp[2] * k) @ Rz(sp[1] * k) @ Rx(sp[0] * k))
    for nm, v in (('neck_01', P.neck), ('head', P.head)): v = v * D; put(nm, Ry(v[2]) @ Rz(v[1]) @ Rx(v[0]))
    put('eye_l', np.eye(3)); put('eye_r', np.eye(3))
    for s, m in (('l', 1), ('r', -1)):
        cu, cf = P.clav[s] * D; put(f'clavicle_{s}', Ry(-m * cf) @ Rz(m * cu))
        fl, ab, tw, el, pr, hf, hd = P.arm[s] * D
        U = Rx(-fl) @ Rz(m * (ab - REST_ABD)) @ axis_rot(LOC[ID[f'lowerarm_{s}']], -m * tw * 0)
        ua = ID[f'upperarm_{s}']; rest_f = LOC[ID[f'hand_{s}']]; rest_u = LOC[ID[f'lowerarm_{s}']]
        beta = tw; ax = np.array([-np.cos(beta), 0, -m * np.sin(beta)])
        put(f'upperarm_{s}', U); put(f'upperarm_twist_01_{s}', np.eye(3))
        put(f'lowerarm_{s}', axis_rot(ax, el - 13 * D)); ik = P.hand[s]; wr = None
        if ik is not None:
            pos, rot, pole = ik; h = X[ua]; k, t = two_bone(h, np.asarray(pos, float), A1, A2, np.asarray(pole, float), .998)
            rp = unit(np.cross(rest_u, np.cross(rest_u, rest_f)))      # rest elbow points away from the fore-arm bend
            pl = k - (h + unit(t - h) * ((k - h) @ unit(t - h)))
            Gu = aim(rest_u, rp, k - h, pl if np.linalg.norm(pl) > 1e-4 else np.asarray(pole, float)); G[ua] = Gu; X[ID[f'upperarm_twist_01_{s}']] = h + Gu @ LOC[ID[f'upperarm_twist_01_{s}']]; G[ID[f'upperarm_twist_01_{s}']] = Gu
            li = ID[f'lowerarm_{s}']; X[li] = h + Gu @ LOC[li]; G[li] = rot_between(Gu @ rest_f, t - X[li]) @ Gu
            if rot is not None: wr = np.asarray(rot, float)
        li = ID[f'lowerarm_{s}']; fa = unit(rest_f)
        put(f'lowerarm_twist_01_{s}', np.eye(3))
        H = axis_rot(fa, m * (pr + 36 * D)) @ axis_rot([0, 0, -m], hf) @ axis_rot([1, 0, 0], -hd)
        put(f'hand_{s}', H)
        if wr is not None: G[ID[f'hand_{s}']] = wr
        # forearm twist follows the hand
        Rel = G[li].T @ G[ID[f'hand_{s}']]; q = quat(Rel); t = 2 * np.arctan2(q[:3] @ fa, q[3]); t = (t + np.pi) % (2 * np.pi) - np.pi
        G[ID[f'lowerarm_twist_01_{s}']] = G[li] @ axis_rot(fa, t * .55)
        across = unit(J[ID[f'index_01_{s}']] - J[ID[f'pinky_01_{s}']]) * (-m)
        for i, f in enumerate(FING):
            c = P.curl[s][i + 1] * D
            for k, w in ((1, .85), (2, 1.05), (3, .65)):
                spread = Rx((i - 1.3) * (4.5 if k == 1 else 0) * D * max(0, 1 - 0 * c)) if k == 1 else np.eye(3)
                put(f'{f}_0{k}_{s}', axis_rot(across, c * w) @ spread)
        tc = P.curl[s][0] * D; fdir = unit(LOC[ID[f'thumb_02_{s}']]); tax = unit(np.cross(fdir, np.array([-m * .8, -.5, -.2])))
        for k, w in ((1, .5), (2, .8), (3, .9)): put(f'thumb_0{k}_{s}', axis_rot(tax, tc * w))
    dg = {}
    for s, m in (('l', 1), ('r', -1)):
        hi = X[pi_] + G[pi_] @ LOC[ID[f'thigh_{s}']]; t, F = foot_transform(P.feet[s], s)
        ka = Ry(m * np.radians(P.knee[s])) @ (F[:, 0] * .7 + G[pi_][:, 0] * .3); pole = unit(np.cross(unit(t - hi), ka))
        k, t2 = two_bone(hi, t, L1, L2, pole, .9994)
        for nm, a_, b_, r in ((f'thigh_{s}', hi, k, LOC[ID[f'calf_{s}']]), (f'calf_{s}', k, t2, LOC[ID[f'foot_{s}']])):
            # knee axis plane is kept: pole direction is the rest +z
            i = ID[nm]; G[i] = aim(r, np.array([0, 0, 1.]), b_ - a_, pole); X[i] = a_
        i = ID[f'foot_{s}']; G[i] = F; X[i] = t2; bi = ID[f'ball_{s}']; toe = min(max(P.feet[s][5], 0), 50 * D); G[bi] = F @ Rx(-toe); X[bi] = X[i] + F @ LOC[bi]
        v1, v2 = unit(k - hi), unit(t2 - k); kn = np.degrees(np.arccos(np.clip(v1 @ v2, -1, 1)))
        sag = (Ry(-a[2]) @ v1); hipf = np.degrees(np.arctan2(sag[2], -sag[1])); foot = np.degrees(P.feet[s][3]); shank = np.degrees(np.arctan2(v2[2], -v2[1]))
        dg[s] = dict(knee=kn, hip=hipf, ankle=-(foot) - shank - 0, miss=np.linalg.norm(t2 - t), ank=t2, ball=X[bi])
    G[0] = np.eye(3)
    q = np.array([quat((G[PARENT[i]].T if PARENT[i] >= 0 else np.eye(3)) @ G[i]) for i in range(n)])
    return q, X[pi_].copy(), dg, X, np.array(G)


# ------------------------------------------------------------------------------------------ gait
def per(x): return x - np.floor(x)
def bump(t, a, b): return np.where((t > a) & (t < b), np.sin(np.pi * np.clip((t - a) / (b - a), 0, 1))**2, 0)


class Gait:
    def __init__(s, **k):
        s.speed = 1.35; s.stride = 1.47; s.duty = .62; s.land = .41; s.width = .045; s.hs = -21; s.to = 52; s.flat = .09; s.rise = .36; s.run = False
        s.lift = .02; s.kick = .0; s.pyaw = 5; s.list = 4.2; s.sway = .020; s.bob = .021; s.drop = .016; s.lean = 2.5; s.syaw = 6; s.arm = 18; s.armc = -2; s.elbow = 16; s.elbowA = 13; s.abd = 9
        s.toeout = 6; s.N = 32; s.back = False; s.bobphase = .30; s.headf = 0; s.curl = 1.; s.clav = 0; s.swingmax = 70; s.tilt = 0; s.armlag = .03; s.dir = np.array([0., 1.]); s.surge = .008; s.elev = 0.
        s.__dict__.update(k)

    def foot(s, phi, m):
        """phi: phase of this foot (0 = touch-down)."""
        d = s.duty; zl = s.land * d * s.stride
        if phi < d:
            z = zl - phi * s.stride; u = phi / d; lift = 0
            if s.hs < 0: th = s.hs * (1 - sstep(0, s.flat / d, u)) if phi < s.flat else 0
            else: th = s.hs * (1 - sstep(0, s.flat / d, u))
            k = np.clip((phi - s.rise) / (d - s.rise), 0, 1); th = th + s.to * k**1.7 if phi > s.rise else th
            c = 1.
        else:
            t = (phi - d) / (1 - d); c = 0.
            z0 = zl - d * s.stride; adv = t - np.sin(2 * np.pi * t) / (2 * np.pi) * .92
            # leaves with the velocity of the rolling foot, arrives with slight retraction
            z = z0 + (zl - z0) * adv
            pk = s.swingmax; a = .16 if not s.run else .30
            th = np.interp(t, [0, a, 1], [s.to, pk, 0])
            if t < a: th = s.to + (pk - s.to) * np.sin(t / a * np.pi / 2)
            else:
                q = (t - a) / (1 - a); th = pk * (1 - sstep(0, .72, q)) + (min(s.hs, 0) * sstep(.45, .95, q) + max(s.hs, 0) * sstep(.45, .95, q))
                if s.run: th = pk * (1 - sstep(.05, .80, q)) + s.hs * sstep(.5, 1, q)
            lift = s.lift * np.sin(np.pi * t)**1.3 + s.kick * np.sin(np.pi * np.clip(t / .86, 0, 1)**.80)**2
        toe = np.clip(th, 0, 42) * (1 if c else max(0, 1 - (phi - d) / (1 - d) * 3.2))
        return z, th, lift, toe, c

    def pose(s, f):
        P = Pose(); w = 2 * np.pi; fb = f
        for side, m, off in (('l', 1, 0.), ('r', -1, .5)):
            ph = per(f - off)
            if s.back: ph = per(s.duty - ph)            # time-reversed step
            z, th, lift, toe, c = s.foot(ph, m)
            if s.back: z = z + .0
            px = m * s.width; dx, dz = s.dir
            P.feet[side] = np.array([px + z * dx, z * dz - .005, m * s.toeout * D, th * D, lift, toe * D, c])
        g = f if not s.back else per(s.duty - f)
        c1 = np.cos(w * g); ms = s.bobphase
        bob = s.bob * np.cos(2 * w * (g - ms)) * 1.0
        P.p = np.array([s.sway * np.cos(w * (g - .31)) * 1.0, -s.drop + bob, s.surge * np.sin(2 * w * (g - .02))])
        Ls = s.list * np.cos(w * (g - .16)) + s.list * .12 * np.cos(2 * w * (g - .1))
        yaw = -s.pyaw * np.cos(w * (g - .0))
        P.pelvis = np.array([s.tilt + s.lean * .35 + .8 * np.cos(2 * w * (g - .1)), Ls, yaw])
        sy = s.syaw * np.cos(w * (g - .045)) - yaw
        P.spine = np.array([s.lean * .65 - s.tilt + 1.0 * np.cos(2 * w * (g - .55)), -Ls * 1.15 + 1.0 * np.cos(w * (g - .28)), sy])
        ty = yaw + sy
        P.neck = np.array([-s.lean * .30 + s.headf + 2, Ls * .05, -ty * .45]); P.head = np.array([-s.lean * .55 - 2 - .6 * np.cos(2 * w * (g - .05)), Ls * .08, -ty * .50])
        for side, m, off in (('l', 1, 0.), ('r', -1, .5)):
            a = np.cos(w * (g - off - s.armlag)); e = np.cos(w * (g - off - s.armlag - .05)); fl = s.armc - s.arm * a * (1.0 if a > 0 else .86)
            el = s.elbow + s.elbowA * (1 - e) / 2 * (1 + .15 * (1 - e) / 2)
            P.arm[side] = np.array([fl, s.abd + 1.6 * abs(a) + (3 if s.run else 0) * max(0, a), 10 + (12 if s.run else 6) * (1 - a) / 2, el, 4 + (18 if s.run else 4) * (1 - a) / 2, 4 * np.cos(w * (g - off - .16)) + 4, 0])
            P.clav[side] = np.array([s.clav + .8 * np.cos(2 * w * (g - .1)), -a * (2.5 if not s.run else 5)])
            base = np.array([14., 27, 32, 36, 40]) if not s.run else np.array([30., 52, 56, 58, 60]); P.curl[side] = base * s.curl + 2.5 * np.cos(w * (g - off - .2))
        return P

    def frames(s):
        out = [s.pose(i / s.N) for i in range(s.N)]
        # keep the knee from locking: lower the pelvis where a leg would be over-stretched, smoothly over the cycle
        need = np.zeros(s.N)
        for i, P in enumerate(out):
            _, _, dg, X, G = solve(P)
            for sd in 'lr':
                h = X[ID['pelvis']] + G[ID['pelvis']] @ LOC[ID[f'thigh_{sd}']]; t, _ = foot_transform(P.feet[sd], sd)
                mk = 5. if not s.run else 12.
                R = np.sqrt(L1**2 + L2**2 + 2 * L1 * L2 * np.cos(mk * D)); h2 = (t[0] - h[0])**2 + (t[2] - h[2])**2
                y = t[1] + np.sqrt(max(R * R - h2, .01)); need[i] = max(need[i], h[1] - y)
        for _ in range(60):
            k = (np.roll(need, 1) + np.roll(need, -1)) / 2; need = np.maximum(need, .5 * need + .5 * k)
        sm = need.copy()
        for _ in range(3): sm = np.maximum(need, (np.roll(sm, 1) + 2 * sm + np.roll(sm, -1)) / 4)
        for P, d in zip(out, need): P.p[1] -= d
        s.extra = need.max(); return out


WALKS = dict(
    walk_slow=Gait(speed=.70, stride=1.02, duty=.655, hs=-15, to=42, pyaw=4, list=3.6, sway=.032, bob=.010, syaw=5, arm=13, armc=0, elbow=11, elbowA=10, abd=5.5, lean=2.5, swingmax=52, lift=.016, surge=.005),
    walk=Gait(speed=1.35, stride=1.44, duty=.62, pyaw=6, list=5, sway=.026, bob=.017, drop=.010, syaw=8.5, arm=25, elbow=12, elbowA=20, abd=5.5, lean=2.8, swingmax=64, lift=.016),
    walk_fast=Gait(speed=1.90, stride=1.70, duty=.59, hs=-24, to=56, pyaw=7.5, list=5.5, sway=.020, bob=.027, syaw=10, arm=32, elbow=20, elbowA=28, abd=6.5, lean=4.5, swingmax=72, lift=.018, land=.40, width=.038, curl=1.15),
    jog=Gait(run=True, speed=2.7, stride=2.05, duty=.385, land=.42, hs=-7, flat=.06, rise=.17, to=50, swingmax=78, lift=.03, kick=.085, pyaw=6, list=4, sway=.010, bob=-.034, bobphase=.19, drop=.045, lean=6.5, syaw=10, arm=27, armc=-6, elbow=78, elbowA=16, width=.030, abd=13, toeout=4, surge=.006, clav=2),
    run=Gait(run=True, speed=4.2, stride=2.95, duty=.315, land=.40, hs=-4, flat=.05, rise=.13, to=54, swingmax=96, lift=.04, kick=.165, pyaw=8, list=5, sway=.008, bob=-.040, bobphase=.155, drop=.055, lean=9, syaw=13, arm=36, armc=-4, elbow=82, elbowA=20, width=.022, abd=13, toeout=3, surge=.004, clav=3),
    sprint=Gait(run=True, speed=6.5, stride=3.75, duty=.255, land=.38, hs=8, flat=.03, rise=.09, to=58, swingmax=112, lift=.06, kick=.255, pyaw=11, list=5.5, sway=.005, bob=-.032, bobphase=.125, drop=.060, lean=15, syaw=16, arm=52, armc=2, elbow=72, elbowA=36, width=.014, abd=12, toeout=2, surge=.0, clav=4, curl=.8),
    walk_back=Gait(back=True, speed=-1.05, stride=1.12, duty=.63, hs=-12, to=36, pyaw=3, list=2.5, sway=.024, bob=.010, syaw=3, arm=9, armc=-3, elbow=22, elbowA=8, lean=3.5, swingmax=42, lift=.018, width=.060, surge=.004),
    strafe_l=Gait(speed=1.15, stride=.92, duty=.60, hs=4, flat=.06, rise=.44, to=24, swingmax=26, lift=.045, land=.5, pyaw=0, list=2.5, sway=.0, bob=.012, syaw=0, arm=4, armc=2, elbow=26, elbowA=5, lean=3.5, width=.16, abd=14, dir=np.array([1., 0.]), surge=0, toeout=5),
    strafe_r=Gait(speed=1.15, stride=.92, duty=.60, hs=4, flat=.06, rise=.44, to=24, swingmax=26, lift=.045, land=.5, pyaw=0, list=2.5, sway=.0, bob=.012, syaw=0, arm=4, armc=2, elbow=26, elbowA=5, lean=3.5, width=.16, abd=14, dir=np.array([-1., 0.]), surge=0, toeout=5),
    stairs_up=Gait(speed=.62, stride=.62, duty=.64, hs=3, flat=.06, rise=.44, to=38, swingmax=44, lift=.085, land=.50, pyaw=3, list=5, sway=.030, bob=.010, syaw=4, arm=13, armc=6, elbow=26, elbowA=14, lean=9, width=.055, surge=.0),
    stairs_down=Gait(speed=.66, stride=.62, duty=.62, hs=17, flat=.10, rise=.42, to=40, swingmax=34, lift=.030, land=.52, pyaw=3, list=4.5, sway=.028, bob=.006, syaw=3, arm=10, armc=3, elbow=28, elbowA=8, lean=3, width=.055, surge=.0, headf=8),
)



# ------------------------------------------------------------------------------------------ key poses
def hr(side, fingers, palm):
    """Global hand rotation from finger direction and palm normal."""
    m = 1 if side == 'l' else -1
    return aim(unit(np.array([.10 * m, -1, .16])), np.array([-m, 0, .25]), unit(np.array(fingers, float)), unit(np.array(palm, float)))


def mk(base=None, **k):
    import copy
    P = copy.deepcopy(base) if base else Pose()
    for a, v in k.items():
        if '_' in a and a.rsplit('_', 1)[1] in 'lr': n, sd = a.rsplit('_', 1); getattr(P, n)[sd] = v if n == 'hand' else np.array(v, float)
        else: setattr(P, a, np.array(v, float))
    return P


EL, ER = (.45, -.8, -.35), (-.45, -.8, -.35)
STAND = mk(p=(0, -.010, 0), spine=(1, 0, 0), neck=(4, 0, 0), head=(-4, 0, 0))
CONTRA = mk(STAND, p=(.038, -.022, .004), pelvis=(0, 4.5, -3), spine=(1.5, -6.5, 2), neck=(4, 1.5, 0), head=(-4, 1.5, 1), feet_l=(.085, .0, 8 * D, 0, 0, 0, 1), feet_r=(-.125, .055, -17 * D, 0, 0, 0, 1), clav_l=(-1, 0), clav_r=(1.5, 0), arm_r=(5, 11, 10, 20, 2, 2, 0))
CONTRA_R = mk(STAND, p=(-.036, -.022, .0), pelvis=(0, -4.2, 3), spine=(1.5, 6, -2), neck=(4, -1, 0), head=(-4, -2, -1), feet_l=(.125, .050, 15 * D, 0, 0, 0, 1), feet_r=(-.085, .0, -8 * D, 0, 0, 0, 1), clav_l=(1.5, 0), clav_r=(-1, 0), arm_l=(5, 11, 10, 22, 2, 2, 0))
SEATF = dict(feet_l=(.115, .045, 6 * D, 0, 0, 0, 1), feet_r=(-.115, .045, -6 * D, 0, 0, 0, 1))
SIT = mk(STAND, p=(0, -.405, -.40), pelvis=(-7, 0, 0), spine=(7, 0, 0), neck=(5, 0, 0), head=(-4, 0, 0), **SEATF,
         hand_l=((.15, .66, .02), hr('l', (-.15, -.25, 1), (-.10, -1, -.2)), (.75, -.5, -.5)), hand_r=((-.15, .66, .02), hr('r', (.15, -.25, 1), (.10, -1, -.2)), (-.75, -.5, -.5)), curl_l=(8, 22, 24, 26, 28), curl_r=(8, 22, 24, 26, 28))
LEANSIT = mk(STAND, p=(0, -.27, -.27), pelvis=(28, 0, 0), spine=(14, 0, 0), neck=(-6, 0, 0), head=(-16, 0, 0), **SEATF, arm_l=(38, 14, 15, 38, 0, 5, 0), arm_r=(38, 14, 15, 38, 0, 5, 0))
RISE0 = mk(SIT, p=(0, -.395, -.33), pelvis=(26, 0, 0), spine=(14, 0, 0), neck=(-4, 0, 0), head=(-14, 0, 0), feet_l=(.115, .0, 6 * D, 0, 0, 0, 1), feet_r=(-.115, .0, -6 * D, 0, 0, 0, 1),
           hand_l=((.16, .60, .10), hr('l', (-.1, -.3, 1), (-.1, -1, -.25)), (.75, -.4, -.5)), hand_r=((-.16, .60, .10), hr('r', (.1, -.3, 1), (.1, -1, -.25)), (-.75, -.4, -.5)))
# lying on the back: head to -x, feet to +x, the bed surface is at 0.50 m (pelvis joint 0.11 above)
BED = .50
def lie(px=-.42, pz=-.55, **k):
    return mk(STAND, p=(px, BED + .115 - PY, pz), pelvis=(-90, 0, 90), spine=(3, 0, 0), neck=(13, 0, 0), head=(4, 0, 0),
              feet_l=(px + .93, pz - .10, 82 * D, -70 * D, BED - .03, 0, 0), feet_r=(px + .90, pz + .12, 104 * D, -70 * D, BED - .03, 0, 0),
              hand_l=((px + .02, BED + .045, pz - .31), hr('l', (1, 0, .10), (0, -1, 0)), (-.2, -.2, -1)), hand_r=((px - .13, BED + .300, pz + .06), hr('r', (.35, .05, -1), (0, -1, -.15)), (.1, -.5, 1)), curl_l=(8, 20, 22, 24, 26), curl_r=(6, 14, 16, 18, 20), **k)
LIE = lie()
SITUP = mk(STAND, p=(-.30, BED + .10 - PY, -.50), pelvis=(-22, 0, 78), spine=(26, 0, 0), neck=(6, 0, 0), head=(2, 0, 0), feet_l=(.42, -.55, 75 * D, -40 * D, BED - .02, 0, 0), feet_r=(.42, -.38, 92 * D, -40 * D, BED - .02, 0, 0),
           hand_r=((-.52, BED + .03, -.18), hr('r', (-.2, -.3, 1), (0, -1, -.3)), (-.9, .1, .2)), arm_l=(20, 20, 20, 45, 0, 0, 0))
TWIST = mk(STAND, p=(-.10, -.39, -.44), pelvis=(-10, 0, 40), spine=(18, 2, -12), neck=(6, 0, -8), head=(2, 0, -10), feet_l=(.36, .06, 42 * D, -12 * D, .20, 0, 0), feet_r=(.20, .20, 30 * D, -5 * D, .09, 0, 0),
           hand_r=((-.34, BED + .02, -.38), hr('r', (-.5, -.2, .8), (0, -1, -.2)), (-.6, .2, -.8)), arm_l=(30, 18, 20, 45, 0, 0, 0))
ROLL = mk(LIE, hand_l=None, pelvis=(-78, 0, 88), spine=(28, 0, 8), neck=(24, 0, 0), head=(14, 0, 4), hand_r=((-.62, BED + .05, -.22), hr('r', (.3, -.5, .6), (.1, -1, -.2)), (-.9, -.2, .3)), arm_l=(34, 16, 20, 50, 0, 0, 0))

PHONE = dict(hand_r=((-.055, 1.235, .315), hr('r', (.42, .72, .42), (.15, .50, -.85)), ER), curl_r=(38, 46, 48, 50, 52), neck=(13, 0, 2), head=(13, 0, 4))
CALL = dict(hand_r=((-.128, 1.615, .065), hr('r', (.10, .96, .05), (.98, -.05, .05)), (-.8, -.6, .1)), curl_r=(30, 40, 42, 44, 48), neck=(2, -3, 0), head=(-2, -5, 0))
CUP0 = dict(hand_r=((-.19, 1.12, .30), hr('r', (.25, .02, 1), (.96, 0, -.25)), ER), curl_r=(35, 44, 46, 48, 50))
CUP1 = dict(hand_r=((-.098, 1.535, .205), hr('r', (.62, .22, .75), (.72, -.05, -.62)), (-.85, -.5, .1)), curl_r=(35, 44, 46, 48, 50), neck=(-3, 0, 0), head=(-9, 0, 2), spine=(-1, 0, 2))
CUP2 = dict(hand_r=((-.095, 1.560, .215), hr('r', (.60, .52, .60), (.74, -.15, -.60)), (-.85, -.45, .1)), curl_r=(35, 44, 46, 48, 50), neck=(-7, 0, 0), head=(-17, 0, 2), spine=(-3, 0, 2))
POCK = dict(hand_l=((.190, .955, .085), hr('l', (-.12, -.95, .42), (-.96, 0, -.15)), (.55, .1, -.9)), hand_r=((-.190, .955, .085), hr('r', (.12, -.95, .42), (.96, 0, -.15)), (-.55, .1, -.9)), curl_l=(15, 14, 15, 16, 18), curl_r=(15, 14, 15, 16, 18), clav_l=(2, 0), clav_r=(2, 0))
WATCH = dict(hand_l=((-.045, 1.215, .285), hr('l', (-.93, .10, .28), (-.05, -.90, -.35)), (.75, -.6, 0)), neck=(12, 0, 2), head=(14, 0, 4), curl_l=(14, 24, 28, 32, 36))
COLLAR = dict(hand_l=((.075, 1.34, .195), hr('l', (-.55, .75, .15), (-.35, 0, -.9)), (.8, -.6, 0)), hand_r=((-.075, 1.34, .195), hr('r', (.55, .75, .15), (.35, 0, -.9)), (-.8, -.6, 0)), curl_l=(34, 42, 46, 50, 54), curl_r=(34, 42, 46, 50, 54), neck=(7, 0, 0), head=(6, 0, 0))

CLIPS = {}
def clip(name, keys, loop=False, upper=False, fps=30, lag=.045):
    CLIPS[name] = dict(keys=keys, loop=loop, upper=upper, fps=fps, lag=lag)

# standing at ease: weight on one leg, the other knee loose, shoulders against the hips, hands hanging and different from each other
REST = mk(STAND.lerp(CONTRA, .88), arm_l=(5, 6, -6, 15, -8, 3, 0), arm_r=(1, 6.5, -4, 21, -4, 5, 0), curl_l=(12, 20, 25, 31, 37), curl_r=(18, 29, 35, 41, 46))
REST2 = mk(STAND.lerp(CONTRA_R, .88), arm_l=(1, 6.5, -4, 21, -4, 5, 0), arm_r=(5, 6, -6, 15, -8, 3, 0), curl_l=(18, 29, 35, 41, 46), curl_r=(12, 20, 25, 31, 37))
for _P in (REST, REST2): _P.p = _P.p * [1, .3, 1]; _P.spine = _P.spine + np.array([2.0, 0, 0]); _P.head = _P.head + np.array([-1.0, 0, 0]); _P.clav['l'] = _P.clav['l'] + np.array([-1.5, 1.5]); _P.clav['r'] = _P.clav['r'] + np.array([-1.5, 1.5])
clip('idle', [(0, REST), (2.2, mk(REST, p=REST.p + [.010, -.002, .004], pelvis=REST.pelvis + [0, .8, .6], spine=REST.spine + [.6, -1.6, 1.2], head=REST.head + [0, -1.5, 3])), (4.4, mk(REST, p=REST.p + [-.014, .002, .002], pelvis=REST.pelvis + [0, -1.4, -.8], spine=REST.spine + [-.5, 2.2, -1.2], head=REST.head + [1, 2, -2.5], curl_r=(22, 34, 40, 45, 50), arm_r=(3, 6.5, -4, 25, -4, 5, 0))), (6.4, mk(REST, p=REST.p + [-.004, 0, -.003])), (8, REST)], True)
clip('idle_shift', [(0, REST), (1.0, CONTRA), (3.6, mk(CONTRA, p=(.040, -.024, .006), head=(-3, 2, 6))), (4.6, mk(STAND, p=(0, -.014, .002))), (5.5, REST2), (8.2, mk(REST2, head=(-5, -2, -7))), (9.3, REST)], True)
clip('idle_look', [(0, STAND), (.7, mk(STAND, head=(-4, 0, 22), neck=(4, 0, 16), spine=(1, 0, 7))), (2.1, mk(STAND, p=(.014, -.012, 0), pelvis=(0, 1.4, 1), head=(-5, 1, 24), neck=(4, 0, 18), spine=(1, -1, 9))), (3.0, mk(STAND, head=(-2, 0, -8), neck=(4, 0, -8))), (3.5, mk(STAND, head=(-4, 0, -24), neck=(4, 0, -17), spine=(1, 0, -8))), (4.9, mk(STAND, p=(-.014, -.012, 0), pelvis=(0, -1.4, -1), head=(-6, -1, -22), neck=(4, 0, -16), spine=(1, 1, -8))), (6.0, STAND)])
clip('pockets', [(0, mk(STAND, **POCK)), (3, mk(STAND, p=(.012, -.012, 0), pelvis=(0, 1.2, 0), spine=(2, -2, 0), **POCK)), (6, mk(STAND, **POCK))], True, True)
clip('phone_out', [(0, STAND), (.35, mk(STAND, hand_r=((-.205, .93, .06), hr('r', (.1, -.95, .3), (.96, 0, -.15)), (-.5, .1, -.9)), head=(4, 0, -4))), (.55, mk(STAND, hand_r=((-.205, .95, .07), hr('r', (.1, -.95, .3), (.96, 0, -.15)), (-.5, .1, -.9)), curl_r=(35, 46, 48, 50, 52), head=(6, 0, -4))), (1.0, mk(STAND, hand_r=((-.17, 1.12, .25), hr('r', (.3, .35, .85), (.7, .45, -.5)), ER), curl_r=(38, 46, 48, 50, 52), neck=(9, 0, 1), head=(9, 0, 2))), (1.45, mk(STAND, **PHONE))], False, True)
clip('phone_use', [(0, mk(STAND, **PHONE)), (.5, mk(STAND, **{**PHONE, 'curl_r': (24, 46, 48, 50, 52)})), (.8, mk(STAND, **{**PHONE, 'curl_r': (42, 46, 48, 50, 52)})), (1.3, mk(STAND, **{**PHONE, 'curl_r': (28, 46, 48, 50, 52), 'head': (14, 0, 2)})), (1.9, mk(STAND, **{**PHONE, 'curl_r': (42, 46, 48, 50, 52)})), (3.2, mk(STAND, **{**PHONE, 'head': (12, 0, 5)})), (4, mk(STAND, **PHONE))], True, True)
clip('phone_call', [(0, mk(STAND, **CALL)), (1.5, mk(STAND, **{**CALL, 'head': (-3, -5, 5)})), (3, mk(STAND, **{**CALL, 'head': (1, -6, -3)})), (4.5, mk(STAND, **CALL))], True, True)
clip('coffee_hold', [(0, mk(STAND, **CUP0)), (2, mk(STAND, **{**CUP0, 'spine': (1.5, 0, 1)})), (4, mk(STAND, **CUP0))], True, True)
clip('drink', [(0, mk(STAND, **CUP0)), (.75, mk(STAND, **CUP1)), (1.15, mk(STAND, **CUP2)), (1.9, mk(STAND, **CUP2)), (2.25, mk(STAND, **CUP1)), (3.1, mk(STAND, **CUP0))], False, True)
clip('watch', [(0, STAND), (.55, mk(STAND, **WATCH)), (1.9, mk(STAND, **{**WATCH, 'head': (15, 0, 5)})), (2.6, STAND)], False, True)
clip('jacket', [(0, STAND), (.55, mk(STAND, **COLLAR)), (.95, mk(STAND, **{**COLLAR, 'hand_l': ((.085, 1.30, .205), COLLAR['hand_l'][1], EL), 'hand_r': ((-.085, 1.30, .205), COLLAR['hand_r'][1], ER)})), (1.3, mk(STAND, **COLLAR)), (2.0, STAND)], False, True)
R1 = dict(hand_r=((-.16, 1.22, .56), hr('r', (.05, .05, 1), (.9, -.35, 0)), ER), spine=(6, 0, 12), head=(0, 0, -8), clav_r=(2, 10))
clip('reach', [(0, STAND), (.55, mk(STAND, curl_r=(6, 8, 9, 10, 12), **R1)), (.85, mk(STAND, curl_r=(34, 44, 46, 48, 50), **R1)), (1.6, STAND)], False, True)
DO = lambda x, y, z, yw=8, **k: mk(STAND, hand_r=((x, y, z), hr('r', (.45, -.10, .9), (.25, -.95, 0)), ER), curl_r=(30, 48, 50, 52, 54), spine=(4, 0, yw), head=(4, 0, -yw * .6), clav_r=(1, 7), **k)
clip('door_open', [(0, STAND), (.45, DO(-.15, 1.06, .47)), (.62, DO(-.15, 1.01, .47)), (1.15, DO(-.10, 1.02, .62, 14, p=(0, -.02, .05), pelvis=(3, 0, 3))), (1.45, DO(-.08, 1.05, .60, 14, p=(0, -.02, .05))), (2.0, STAND)], False, True)
PICK = mk(STAND, p=(0, -.43, -.13), pelvis=(34, 0, 4), spine=(24, 0, 6), neck=(-8, 0, 0), head=(-10, 0, -4), feet_l=(.13, .12, 12 * D, 0, 0, 0, 1), feet_r=(-.11, -.12, -10 * D, 34 * D, 0, 34 * D, 1), hand_r=((-.13, .16, .38), hr('r', (.1, -.8, .55), (.95, 0, .1)), ER), arm_l=(20, 20, 20, 40, 0, 0, 0))
clip('pickup', [(0, STAND), (.35, mk(STAND, feet_l=(.13, .08, 12 * D, 0, .05, 0, 0), p=(-.02, -.04, .01), spine=(6, 0, 2))), (.85, mk(PICK, curl_r=(6, 10, 10, 12, 14))), (1.1, mk(PICK, curl_r=(34, 46, 48, 50, 52))), (1.65, mk(STAND, p=(-.02, -.04, .02), spine=(8, 0, 4), feet_l=(.12, .06, 10 * D, 0, .04, 0, 0), hand_r=((-.20, .95, .25), hr('r', (.1, -.2, 1), (.95, 0, 0)), ER), curl_r=(34, 46, 48, 50, 52))), (2.1, mk(STAND, hand_r=((-.19, 1.02, .28), hr('r', (.1, 0, 1), (.95, 0, 0)), ER), curl_r=(34, 46, 48, 50, 52)))])
clip('sit_down', [(0, STAND), (.35, mk(STAND, p=(0, -.05, -.03), pelvis=(9, 0, 0), spine=(7, 0, 0), head=(4, 0, 0), **SEATF)), (.95, LEANSIT), (1.35, mk(SIT, p=(0, -.400, -.385), pelvis=(10, 0, 0), spine=(14, 0, 0))), (1.9, SIT)])
clip('sit_idle', [(0, SIT), (2.5, mk(SIT, spine=(8, 1, 2), head=(-3, 0, 6))), (5, mk(SIT, spine=(6, -1, -1), head=(-4, 0, -5))), (7, SIT)], True)
clip('stand_up', [(0, SIT), (.50, RISE0), (.80, mk(LEANSIT, p=(0, -.30, -.16), pelvis=(32, 0, 0), feet_l=(.115, .0, 6 * D, 0, 0, 0, 1), feet_r=(-.115, .0, -6 * D, 0, 0, 0, 1))), (1.30, mk(STAND, p=(0, -.06, -.01), pelvis=(8, 0, 0), spine=(6, 0, 0), feet_l=(.105, .0, 6 * D, 0, 0, 0, 1), feet_r=(-.105, .0, -6 * D, 0, 0, 0, 1))), (1.8, mk(STAND, feet_l=(.100, .0, 6 * D, 0, 0, 0, 1), feet_r=(-.100, .0, -6 * D, 0, 0, 0, 1)))])
clip('lie_down', [(0, SIT), (.8, mk(TWIST)), (1.6, SITUP), (2.4, ROLL), (3.2, LIE)])
clip('lie_idle', [(0, LIE), (2.5, mk(LIE, head=(4, 0, 7), spine=(4, 0, 0))), (5, LIE)], True)
clip('get_up', [(0, LIE), (.5, mk(LIE, head=(10, 0, 4), neck=(20, 0, 0))), (1.2, ROLL), (2.1, SITUP), (3.0, mk(TWIST)), (3.9, SIT), (4.5, mk(SIT, head=(8, 0, 0), neck=(10, 0, 0), spine=(13, 0, 0)))])
CRO = mk(STAND, p=(0, -.17, -.05), pelvis=(20, 0, 0), spine=(12, 0, 0), neck=(-6, 0, 0), head=(-12, 0, 0), arm_l=(-28, 14, 10, 28, 0, 0, 0), arm_r=(-28, 14, 10, 28, 0, 0, 0))
AIR = mk(STAND, p=(0, .0, 0), pelvis=(4, 0, 3), spine=(4, 0, -4), feet_l=(.10, .10, 6 * D, 20 * D, .12, 5 * D, 0), feet_r=(-.10, -.14, -6 * D, 40 * D, .07, 10 * D, 0), arm_l=(20, 32, 12, 42, 0, 0, 0), arm_r=(32, 30, 12, 46, 0, 0, 0))
clip('jump', [(0, STAND), (.18, CRO), (.34, mk(STAND, p=(0, .06, .03), pelvis=(6, 0, 0), spine=(-2, 0, 0), feet_l=(.095, .0, 7 * D, 48 * D, .0, 40 * D, 1), feet_r=(-.095, -.02, -7 * D, 48 * D, .0, 40 * D, 1), arm_l=(34, 20, 12, 40, 0, 0, 0), arm_r=(38, 20, 12, 40, 0, 0, 0))), (.65, AIR)])
clip('air', [(0, AIR), (.5, mk(AIR, arm_l=(16, 40, 12, 36, 0, 0, 0), arm_r=(26, 38, 12, 40, 0, 0, 0))), (1, AIR)], True)
clip('land', [(0, mk(AIR, feet_l=(.11, .04, 6 * D, 14 * D, .0, 0, 1), feet_r=(-.11, -.03, -6 * D, 18 * D, .0, 0, 1))), (.10, mk(CRO, p=(0, -.13, -.02), pelvis=(14, 0, 0), arm_l=(12, 26, 12, 34, 0, 0, 0), arm_r=(14, 26, 12, 36, 0, 0, 0))), (.20, mk(CRO, p=(0, -.19, -.04), arm_l=(0, 20, 12, 30, 0, 0, 0), arm_r=(0, 20, 12, 30, 0, 0, 0))), (.60, STAND)])
clip('wave', [(0, STAND), (.5, mk(STAND, hand_r=((-.34, 1.62, .22), hr('r', (-.1, 1, .05), (0, .05, 1)), (-.9, -.5, 0)), curl_r=(5, 6, 6, 8, 10))), (.75, mk(STAND, hand_r=((-.42, 1.60, .22), hr('r', (-.4, .9, .05), (0, .05, 1)), (-.9, -.5, 0)), curl_r=(5, 6, 6, 8, 10))), (1.0, mk(STAND, hand_r=((-.34, 1.62, .22), hr('r', (-.05, 1, .05), (0, .05, 1)), (-.9, -.5, 0)), curl_r=(5, 6, 6, 8, 10))), (1.25, mk(STAND, hand_r=((-.42, 1.60, .22), hr('r', (-.4, .9, .05), (0, .05, 1)), (-.9, -.5, 0)), curl_r=(5, 6, 6, 8, 10))), (1.9, STAND)], False, True)
clip('drive', [(0, mk(SIT, pelvis=(-18, 0, 0), spine=(2, 0, 0), head=(4, 0, 0), feet_l=(.13, .42, 0, -32 * D, .03, 0, 0), feet_r=(-.07, .42, 0, -32 * D, .03, 0, 0), hand_l=((.17, .98, .08), hr('l', (-.35, .45, .8), (-.75, -.3, -.3)), EL), hand_r=((-.17, .98, .08), hr('r', (.35, .45, .8), (.75, -.3, -.3)), ER), curl_l=(40, 58, 60, 62, 64), curl_r=(40, 58, 60, 62, 64))), (1, None)], True)


def chan(P): return np.concatenate([P.feet['l'], P.feet['r']])


def bake_keys(c):
    """Keys to frames: shape-preserving splines with slight overlap (head leads, hands follow)."""
    from scipy.interpolate import PchipInterpolator, CubicSpline
    K = [(t, p if p is not None else c['keys'][0][1]) for t, p in c['keys']]
    T = np.array([k[0] for k in K]); S = [solve(k[1]) for k in K]
    Q = np.array([s[0] for s in S]); X = np.array([s[1] for s in S]) - J[ID['pelvis']]; F = np.array([chan(k[1]) for k in K])
    for i in range(1, len(Q)):
        f = (Q[i] * Q[i - 1]).sum(1) < 0; Q[i, f] *= -1
    N = int(round(T[-1] * c['fps'])); n = N if c['loop'] else N + 1; ts = np.arange(n) / c['fps']
    lag = np.zeros(len(NAMES))
    for i, nm in enumerate(NAMES):
        lag[i] = {'head': -1, 'neck_01': -.7, 'spine_03': -.3}.get(nm, .6 if nm.startswith('lowerarm') else 1. if nm.startswith('hand') else 1.4 if '_0' in nm and nm[:2] in ('th', 'in', 'mi', 'ri', 'pi') and not nm.startswith('thigh') else 0)
    def sp(Y):
        if c['loop'] and len(T) > 2: return CubicSpline(T, Y, bc_type='periodic')
        return PchipInterpolator(T, Y)
    if c['loop']: Q[-1] = np.where((Q[-1] * Q[0]).sum(1, keepdims=True) < 0, -Q[0], Q[0]); X[-1] = X[0]; F[-1] = F[0]
    if c['loop'] and (np.abs((Q[-1] * Q[0]).sum(1)) > .999).all(): Q[-1] = Q[0]
    fq = sp(Q.reshape(len(Q), -1)); out = np.zeros((n, len(NAMES), 4))
    for i in range(len(NAMES)):
        tt = ts - lag[i] * c['lag']; tt = np.mod(tt, T[-1]) if c['loop'] else np.clip(tt, 0, T[-1])
        out[:, i] = fq(tt).reshape(n, -1, 4)[:, i]
    out /= np.linalg.norm(out, axis=2, keepdims=True)
    ch = PchipInterpolator(T, F)(ts) if not c['loop'] else np.repeat(F[:1], n, 0) if np.ptp(F, axis=0).max() < 1e-6 else sp(F)(ts)
    ch[:, [6, 13]] = (ch[:, [6, 13]] > .5)
    return out, sp(X)(ts), ch


def export():
    meta = dict(bones=NAMES, fps=30, rest=dict(pelvis=J[ID['pelvis']].tolist(), ankle=float(ANK), ball=BALL.tolist(), heel=float(HEEL[2]), l1=float(L1), l2=float(L2), leg=float(J[ID['thigh_l'], 1])), clips={})
    blob = bytearray()
    def put(name, Q, X, C, **m):
        for i in range(1, len(Q)):
            f = (Q[i] * Q[i - 1]).sum(1) < 0; Q[i, f] *= -1
        q = np.round(Q * 32767).astype('<i2').tobytes(); f = np.concatenate([X, C], 1).astype('<f4').tobytes()
        while len(blob) % 4: blob.append(0)
        meta['clips'][name] = dict(frames=len(Q), off=len(blob), foff=len(blob) + len(q), **m); blob.extend(q)
        while len(blob) % 4: blob.append(0)
        meta['clips'][name]['foff'] = len(blob); blob.extend(f)
    G = {}
    for n, g in WALKS.items():
        fr = g.frames(); S = [solve(P) for P in fr]; Q = np.array([s[0] for s in S]); X = np.array([s[1] for s in S]) - J[ID['pelvis']]; C = np.array([chan(P) for P in fr])
        v = g.speed * g.dir if not g.back else np.array([0, g.speed]); G[n] = (g, S)
        put(n, Q, X, C, loop=True, gait=True, run=g.run, stride=g.stride, duty=g.duty, land=g.land * g.duty * g.stride, speed=float(abs(g.speed)), dir=[float(v[0] / abs(g.speed)), float(v[1] / abs(g.speed))], back=g.back)
    for n, c in CLIPS.items():
        Q, X, C = bake_keys(c); put(n, Q, X, C, loop=c['loop'], upper=c['upper'], dur=float(c['keys'][-1][0]))
    o = ROOT + '/public/models/character'; os.makedirs(o, exist_ok=True)
    open(o + '/anims.bin', 'wb').write(bytes(blob)); json.dump(meta, open(o + '/anims.json', 'w'), separators=(',', ':'))
    print(len(meta['clips']), 'clips', len(blob) // 1024, 'KB')
    return G


if __name__ == '__main__': export()
