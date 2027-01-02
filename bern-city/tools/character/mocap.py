"""Replaces the forward gaits and the standing clips by motion capture of the Microsoft Rocketbox library (MIT).

python tools/character/mocap.py <folder with the FBX files>   run after anim.py; rewrites public/models/character/anims.{json,bin}
A recording gives the rotation of every bone in space; relative to the modelled pose of the avatar that is the same number the game uses, apart from
the change of bind pose (rocketbox.canonical). Foot prints, heel lift and contact are measured from the recording, made even and written as foot channels.
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import anim as A
from anim import J, LOC, ANK, BALL, HEEL, D, quat, Rx, foot_transform
from body import NAMES, PARENT, ID
from geom import unit, axis_rot
import rocketbox as RB

SRC = sys.argv[1]; O = A.ROOT + '/public/models/character/'; n = len(NAMES); SUB = 4; N = 32
# clip: recording, gait?, run?
GAITS = dict(walk_slow=('m_walk_slow_01', False), walk=('m_walk_neutral_02', False), walk_fast=('m_walk_fast_02', False), jog=('m_run_slow_01', True), run=('m_run_neutral', True), sprint=('m_run_fast_02', True),
             f_walk_slow=('f_walk_slow_01', False), f_walk=('f_walk_neutral_01', False), f_walk_fast=('f_walk_fast_02', False))
STANDS = dict(idle='m_idle_neutral_01', idle_shift='m_idle_neutral_02', idle_look='m_idle_look_around_01', f_idle='f_idle_neutral_01')
ROT = lambda M: (lambda q: q / np.linalg.norm(q, axis=0))(RB.gm(M))


def reference(avatar):
    J0, B = RB.rest_of(RB.load(f'{SRC}/{avatar}_facial.fbx')); C, _ = RB.canonical(J0); leg = J0[ID['thigh_l'], 1] - J0[ID['foot_l'], 1]
    return dict(J=J0, B=B, C=C, k=(J[ID['thigh_l'], 1] - ANK) / leg)


def record(name, ref):
    """Global bone rotations in game terms and scaled joint positions; SUB samples per recorded frame, last frame (= first) dropped."""
    arm = RB.load(f'{SRC}/{name}.max.fbx'); sc = bpy.context.scene; a, b = map(int, arm.animation_data.action.frame_range); G, X = [], []
    for i in range((b - a) * SUB + 1):
        sc.frame_set(a + i // SUB, subframe=(i % SUB) / SUB); g = np.tile(np.eye(3), (n, 1, 1)); x = np.zeros((n, 3))
        for p in arm.pose.bones:
            nm = RB.MAP.get(RB.short(p.name))
            if nm: M = arm.matrix_world @ p.matrix; g[ID[nm]] = ROT(M) @ ref['B'][nm].T @ ref['C'][ID[nm]].T; x[ID[nm]] = RB.ZUP @ np.array(M.translation) * ref['k']
        for s in 'lr':
            li, ti, hi = ID[f'lowerarm_{s}'], ID[f'lowerarm_twist_01_{s}'], ID[f'hand_{s}']; g[ID[f'upperarm_twist_01_{s}']] = g[ID[f'upperarm_{s}']]; fa = unit(LOC[hi]); q = quat(g[li].T @ g[hi]); t = 2 * np.arctan2(q[:3] @ fa, q[3]); t = (t + np.pi) % (2 * np.pi) - np.pi; g[ti] = g[li] @ axis_rot(fa, t * .55)
        g[ID['eye_l']] = g[ID['eye_r']] = g[ID['head']]; G.append(g); X.append(x)
    return np.array(G), np.array(X), (b - a) / 30


def locals_(G): return np.array([[quat((g[PARENT[i]].T if PARENT[i] >= 0 else np.eye(3)) @ g[i]) for i in range(n)] for g in G])


def resample(Y, at):
    """Periodic linear sampling of Y (T, ...) at phases in cycles."""
    T = len(Y); f = (np.asarray(at) % 1) * T; i = np.floor(f).astype(int) % T; k = (f - np.floor(f)).reshape(-1, *[1] * (Y.ndim - 1)); return Y[i] * (1 - k) + Y[(i + 1) % T] * k


def smooth(y, it=2):
    for _ in range(it): y = (np.roll(y, 1) + 2 * y + np.roll(y, -1)) / 4
    return y


def gait(name, run, ref):
    G, X, T = record(name, ref); M = len(G) - 1; pz = X[:, ID['pelvis'], 2]; stride = pz[M] - pz[0]; G, X = G[:M], X[:M]; t = np.arange(M) / M; X[:, :, 2] -= (pz[0] + stride * t)[:, None]; off = X[:, ID['pelvis'], [0, 2]].mean(0); X[:, :, 0] -= off[0]; X[:, :, 2] -= off[1]
    F, td, to = {}, {}, {}
    for s, m in (('l', 1), ('r', -1)):
        f = G[:, ID[f'foot_{s}']]; ank = X[:, ID[f'foot_{s}']]; fw = f[:, :, 2]; yaw = np.arctan2(fw[:, 0], fw[:, 2]); th = np.arcsin(np.clip(-fw[:, 1], -1, 1))
        heel = ank + np.einsum('tij,j->ti', f, HEEL); ball = ank + np.einsum('tij,j->ti', f, np.array([0, -ANK, BALL[2]])); tip = ank + np.einsum('tij,j->ti', f, BALL) + np.einsum('tij,j->ti', G[:, ID[f'ball_{s}']], np.array([0, -ANK - BALL[1], .07])); low = np.minimum(np.minimum(heel[:, 1], ball[:, 1]), tip[:, 1]); on = low < low.min() + (.022 if not run else .030)
        # over the ground a resting point moves backwards with the root
        vel = lambda p: np.abs((np.roll(p[:, 2], -1) - np.roll(p[:, 2], 1)) * M / 2 + stride) / stride; on &= np.minimum(np.minimum(vel(heel), vel(ball)), vel(tip)) < (.45 if not run else .6)
        # longest contact run
        best = (0, 0); L = 0; d = np.r_[on, on]
        for i in range(2 * M):
            L = L + 1 if d[i] else 0
            if L > best[0] and L <= M: best = (L, i)
        td[s] = ((best[1] - best[0] + 1) % M) / M; to[s] = best[0] / M; mid = np.arange(best[1] - int(best[0] * .62), best[1] - int(best[0] * .45)) % M; th = th - np.median(th[mid]); F[s] = dict(yaw=yaw * m, th=th, x=ank[:, 0] * m, y=ank[:, 1], z=ank[:, 2])
    duty = (to['l'] + to['r']) / 2; ph = np.arange(N * SUB) / (N * SUB); C = {k: (resample(F['l'][k], ph + td['l']) + resample(F['r'][k], ph + td['r'])) / 2 for k in F['l']}   # both feet as one, phase 0 = touch-down
    st = ph < duty; u = np.clip(ph / duty, 0, 1); yaw = np.full(len(ph), C['yaw'][st].mean()); yaw = np.where(st, yaw, yaw + (C['yaw'] - yaw) * np.sin(np.pi * np.clip((ph - duty) / (1 - duty), 0, 1)) * .6)
    th = smooth(C['th'], 3); flat = (u > .22) & (u < .5) & st; th = np.where(st & (u < .5), np.where(u < .22, np.minimum(th, 0) * (1 - np.clip(u / .22, 0, 1) ** 2) if not run or C['th'][0] < 0 else th * (1 - np.clip(u / .22, 0, 1)), 0), th); th = np.where(st & (u >= .5), np.maximum(th, 0) * A.sstep(.5, .72, u), th)
    th0 = th.copy(); toe = np.where(st, np.clip(th, 0, 42 * D), np.clip(th, 0, 42 * D) * np.clip(1 - (ph - duty) / (1 - duty) * 3.2, 0, 1)); pos = np.array([foot_transform(np.array([0, 0, y, a, 0, 0, 0.]), 'l')[0] for y, a in zip(yaw, th)]); x, z, lift = C['x'] - pos[:, 0], C['z'] - pos[:, 2], C['y'] - pos[:, 1]
    core = st & (u > .15) & (u < .8); land = (z + ph * stride)[core].mean(); X0 = x[core].mean(); L0 = lift[core].mean()
    def settle(y, want):
        """In contact the wanted value; in the air the recording, led into it at both ends."""
        r = y - want; e1 = r[st][-1]; e0 = r[0]; q = np.clip((ph - duty) / (1 - duty), 0, 1); w = A.sstep(0, 1, q); return np.where(st, want, y - e1 * (1 - w) - e0 * w)
    z = settle(z, land - ph * stride + 0.) if True else z
    # the landing print is one stride further on than the last one: bring the end of the swing to it
    q = np.clip((ph - duty) / (1 - duty), 0, 1); end = z[-1] - (land + stride / len(ph) * 1.0); z = np.where(st, z, z - end * A.sstep(.4, 1, q)); x = settle(x, X0); lift = np.maximum(0, settle(lift - L0, 0 * ph)); lift = np.where(st, 0, lift)
    ch = np.stack([x, z, yaw, th, lift, toe, st.astype(float)], 1); cut = ch[::SUB]; R = ch[(np.arange(N) * SUB + N * SUB // 2) % (N * SUB)].copy(); R[:, [0, 2]] *= -1
    at = np.arange(N) / N + td['l']; Q = locals_(G); Q0 = Q.copy()
    for i in range(1, M):
        f = (Q0[i] * Q0[i - 1]).sum(1) < 0; Q0[i, f] *= -1
    w = (Q0[-1] * Q0[0]).sum(1); 
    for b in np.where(w < 0)[0]: print('Achtung Vorzeichen', name, NAMES[b])
    q = resample(Q0, at); q /= np.linalg.norm(q, axis=2, keepdims=True); P = X[:, ID['pelvis']] - J[ID['pelvis']]; p = resample(P, at); mir = np.roll(p, N // 2, 0) * [-1, 1, 1]; p = (p + mir) / 2
    if run:   # running hands stay half closed: the recorded finger flicks look like jumps between two speeds
        for i, nm in enumerate(NAMES):
            if nm.split('_')[0] in ('thumb', 'index', 'middle', 'ring', 'pinky'): m_ = q[:, i] * np.sign((q[:, i] * q[0, i]).sum(1, keepdims=True)); m_ = m_.mean(0); q[:, i] = m_ / np.linalg.norm(m_)
    print(f'{name:22s} Schritt {stride:.2f} m  v {stride / T / np.sqrt(ref["k"]):.2f}  Bodenkontakt {duty:.3f} ({to["l"]:.2f}/{to["r"]:.2f})  rechts bei {(td["r"] - td["l"]) % 1:.2f}  Ferse {th[0] / D:.0f} ab {th[st][-1] / D:.0f} max {th.max() / D:.0f}  Hub {lift.max() * 100:.1f} cm  Spur {X0 * 200:.1f} cm  Becken {p[:, 1].mean() * 100:.1f} cm')
    return q, p, np.concatenate([cut, R], 1), dict(loop=True, gait=True, run=run, stride=float(stride), duty=float(duty), land=float(land), speed=float(stride / T / np.sqrt(ref['k'])), dir=[0., 1.], back=False)


def stand(name, ref):
    G, X, T = record(name, ref); G, X = G[:-1:SUB], X[:-1:SUB]; X = X - np.array([X[:, ID['pelvis'], 0].mean(), 0, X[:, ID['pelvis'], 2].mean()]); ch = []
    move = max(np.ptp(X[:, ID[f'foot_{s}']], axis=0).max() for s in 'lr')
    for s in 'lr':
        f = np.median(G[:, ID[f'foot_{s}']], 0); yaw = np.arctan2(f[0, 2], f[2, 2]); a = np.median(X[:, ID[f'foot_{s}']], 0); ch += [a[0], a[2], yaw, 0, 0, 0, 1]
    Q = locals_(G); print(f'{name:22s} {T:.1f} s, Fuesse bewegen sich {move * 100:.1f} cm, Schleife {np.abs(Q[-1] - Q[0]).max():.3f}'); return Q, X[:, ID['pelvis']] - J[ID['pelvis']], np.repeat([ch], len(Q), 0), dict(loop=True, upper=False, dur=float(len(Q) / 30))


meta = json.load(open(O + 'anims.json')); old = open(O + 'anims.bin', 'rb').read(); ref = dict(m=reference('Male_Adult_07'), f=reference('Female_Adult_07')); new = {}
for k, (f, run) in GAITS.items(): new[k] = gait(f, run, ref[f[0]])
for k, f in STANDS.items(): new[k] = stand(f, ref[f[0]])
blob = bytearray(); clips = {}
def put(name, qb, fb, m):
    while len(blob) % 4: blob.append(0)
    a = len(blob); blob.extend(qb)
    while len(blob) % 4: blob.append(0)
    clips[name] = {**m, 'off': a, 'foff': len(blob)}; blob.extend(fb)
for k, c in meta['clips'].items():
    if k not in new: fr = c['frames']; put(k, old[c['off']:c['off'] + fr * n * 8], old[c['foff']:c['foff'] + fr * 17 * 4], c)
for k, (Q, X, C, m) in new.items():
    Q = Q.copy()
    for i in range(1, len(Q)):
        f = (Q[i] * Q[i - 1]).sum(1) < 0; Q[i, f] *= -1
    put(k, np.round(Q * 32767).astype('<i2').tobytes(), np.concatenate([X, C], 1).astype('<f4').tobytes(), dict(frames=len(Q), **m))
meta['clips'] = clips; open(O + 'anims.bin', 'wb').write(bytes(blob)); json.dump(meta, open(O + 'anims.json', 'w'), separators=(',', ':')); print(len(clips), 'clips', len(blob) // 1024, 'KB')
