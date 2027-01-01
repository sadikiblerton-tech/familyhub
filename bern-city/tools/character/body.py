"""Skeleton, canonical bind pose and skin weights."""
import numpy as np
import mh
from geom import unit, rot_between, axis_rot

F5 = {'thumb': 1, 'index': 2, 'middle': 3, 'ring': 4, 'pinky': 5}
# name, parent, joint cube
BONES = [('root', None, None), ('pelvis', 'root', 'joint-pelvis'), ('spine_01', 'pelvis', 'joint-spine-4'),
         ('spine_02', 'spine_01', 'joint-spine-3'), ('spine_03', 'spine_02', 'joint-spine-2'),
         ('neck_01', 'spine_03', 'joint-neck'), ('head', 'neck_01', 'joint-head'),
         ('eye_l', 'head', 'joint-l-eye'), ('eye_r', 'head', 'joint-r-eye')]
for s in 'lr':
    BONES += [(f'clavicle_{s}', 'spine_03', f'joint-{s}-clavicle'), (f'upperarm_{s}', f'clavicle_{s}', f'joint-{s}-shoulder'),
              (f'upperarm_twist_01_{s}', f'upperarm_{s}', None),
              (f'lowerarm_{s}', f'upperarm_{s}', f'joint-{s}-elbow'), (f'lowerarm_twist_01_{s}', f'lowerarm_{s}', None),
              (f'hand_{s}', f'lowerarm_{s}', f'joint-{s}-hand')]
    for fn, i in F5.items():
        for k in (1, 2, 3):
            BONES.append((f'{fn}_0{k}_{s}', f'hand_{s}' if k == 1 else f'{fn}_0{k-1}_{s}', f'joint-{s}-finger-{i}-{k}'))
    BONES += [(f'thigh_{s}', 'pelvis', f'joint-{s}-upper-leg'), (f'calf_{s}', f'thigh_{s}', f'joint-{s}-knee'),
              (f'foot_{s}', f'calf_{s}', f'joint-{s}-ankle'), (f'ball_{s}', f'foot_{s}', f'joint-{s}-foot-1')]
NAMES = [b[0] for b in BONES]
ID = {n: i for i, n in enumerate(NAMES)}
PARENT = np.array([-1 if b[1] is None else ID[b[1]] for b in BONES])


class Body:
    """Morphed human in the canonical bind pose. v: all hm08 vertices, W: (V, bones) weights, J: joints."""

    def __init__(self, base, sole=.022, **params):
        self.base = base
        v0 = mh.human(base, **params)
        J0 = np.zeros((len(NAMES), 3))
        for n, p, c in BONES:
            if c: J0[ID[n]] = mh.joint(base, v0, c)
        for s in 'lr':
            J0[ID[f'upperarm_twist_01_{s}']] = (J0[ID[f'upperarm_{s}']] + J0[ID[f'lowerarm_{s}']]) / 2
            J0[ID[f'lowerarm_twist_01_{s}']] = (J0[ID[f'lowerarm_{s}']] + J0[ID[f'hand_{s}']]) / 2
        self.v0 = v0
        W = self._weights(v0, J0)
        # Canonical directions: relaxed arms, legs under the hips. Shared by every character so clips transfer.
        R = [np.eye(3) for _ in NAMES]
        J = J0.copy()
        tip = {s: mh.joint(base, v0, f'joint-{s}-finger-3-1') for s in 'lr'}
        for i, n in enumerate(NAMES):
            p = PARENT[i]
            if p >= 0:
                J[i] = J[p] + R[p] @ (J0[i] - J0[p]); R[i] = R[p]
            s = n[-1]; m = 1 if s == 'l' else -1
            d = None
            if n.startswith('upperarm_') and 'twist' not in n: d, c = (.40 * m, -1, .03), f'lowerarm_{s}'
            if n.startswith('lowerarm_') and 'twist' not in n: d, c = (.20 * m, -1, .24), f'hand_{s}'
            if n.startswith('thigh_'): d, c = (-.015 * m, -1, .035), f'calf_{s}'
            if n.startswith('calf_'): d, c = (-.02 * m, -1, -.045), f'foot_{s}'
            if d is not None:
                R[i] = rot_between(R[p] @ (J0[ID[c]] - J0[i]), np.array(d, float)) @ R[p]
            if n.startswith('hand_'):
                f0 = unit(tip[s] - J0[i])
                across = unit(mh.joint(base, v0, f'joint-{s}-finger-2-1') - mh.joint(base, v0, f'joint-{s}-finger-5-1'))
                palm = unit(np.cross(across, f0)) * m   # out of the palm
                up0 = unit(across - f0 * (across @ f0))
                f1 = unit(np.array([.10 * m, -1, .16])); a1 = np.array([.25 * m, 0, 1.0]); a1 = unit(a1 - f1 * (a1 @ f1))
                A0 = np.stack([f0, up0, np.cross(f0, up0)], 1); A1 = np.stack([f1, a1, np.cross(f1, a1)], 1)
                Rh = A1 @ A0.T
                R[i] = Rh
                # twist of the hand relative to the forearm about the forearm axis goes to the twist bone
                li = ID[f'lowerarm_{s}']; ax = unit(J[i] - J[li])
                Rel = Rh @ R[li].T
                q = np.array([Rel[2, 1] - Rel[1, 2], Rel[0, 2] - Rel[2, 0], Rel[1, 0] - Rel[0, 1]])
                tw = 2 * np.arctan2(q @ ax, 1 + np.trace(Rel))
                R[ID[f'lowerarm_twist_01_{s}']] = axis_rot(ax, tw * .75) @ R[li]
                self.bind_twist = tw
            if n.startswith('foot_') or n.startswith('ball_'): R[i] = np.eye(3)
        R = np.array(R)
        T = J - np.einsum('bij,bj->bi', R, J0)
        M = np.einsum('vb,bij->vij', W, R); t = W @ T
        self.v = np.einsum('vij,vj->vi', M, v0) + t
        lo = self.v[base.groups['body'], 1].min() - sole
        self.v[:, 1] -= lo; J[:, 1] -= lo
        dz = (J[ID['foot_l'], 2] + J[ID['foot_r'], 2]) / 2
        self.v[:, 2] -= dz; J[:, 2] -= dz
        J[0] = 0
        self.J = J; self.W = W; self.sole = sole
        self.tip = {(f, s): None for f in F5 for s in 'lr'}
        for f, i in F5.items():
            for s in 'lr':
                c = base.groups[f'joint-{s}-finger-{i}-4']; self.tip[f, s] = self.v[c].mean(0)
        self.toe = {s: self.v[base.groups[f'joint-{s}-toe-2-4']].mean(0) for s in 'lr'}
        self.headtop = self.v[base.groups['body'], 1].max()

    def _weights(self, v, J):
        w = mh.weights()
        W = np.zeros((len(v), len(NAMES)))
        for n, l in w.items():
            if n == 'Root' or not l: continue
            a = np.array(l); W[a[:, 0].astype(int), ID[n]] += a[:, 1]
        none = W.sum(1) < 1e-6
        W[none, ID['head']] = 1
        for s in 'lr':  # eyes follow their own bones
            g = self.base.groups[f'helper-{s}-eye']; W[g] = 0; W[g, ID[f'eye_{s}']] = 1
        W /= W.sum(1, keepdims=True)
        for s in 'lr':
            for a, b in (('upperarm', 'lowerarm'), ('lowerarm', 'hand')):
                i, k, t = ID[f'{a}_{s}'], ID[f'{b}_{s}'], ID[f'{a}_twist_01_{s}']
                ax = J[k] - J[i]
                x = np.clip((v - J[i]) @ ax / (ax @ ax), 0, 1)
                # lower arm: twist grows to the wrist; upper arm: the twist bone is the un-twisted shoulder half
                fr = np.clip(x * 1.1, 0, 1) if a == 'lowerarm' else np.clip(1 - x * 1.2, 0, 1)
                W[:, t] = W[:, i] * fr; W[:, i] *= 1 - fr
        return W


def top4(W):
    o = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, o, 1)
    w = w / w.sum(1, keepdims=True)
    o = np.where(w > 0, o, 0)
    return o, w
