"""The person under the suit, from MakeHuman's free (CC0) body, skin, hair and eyes.

Everything here is in millimetres, y up, z forward and x to the person's left, which is how the app stores the suit.
"""
import gzip, json, os, struct
import numpy as np

DATA = os.environ['HUMAN_DATA']  # Both are explained in README.md.
TIGHTS = os.environ['HUMAN_BASE']
TYPES = {'Uint32Array': '<u4', 'Uint16Array': '<u2', 'Int16Array': '<i2', 'Uint8Array': 'u1', 'Float32Array': '<f4', 'Int32Array': '<i4', 'Int8Array': 'i1'}
HEIGHT = 1780


def pack(name):
    raw = gzip.open(f'{DATA}/{name}.pack').read(); size = struct.unpack('<I', raw[4:8])[0]; head = json.loads(raw[8:8 + size]); start = 8 + size
    return head['meta'], {a['name']: np.frombuffer(raw, TYPES[a['type']], a['length'], start + a['offset']) for a in head['arrays']}


def turn(axis, angle):
    x, y, z = axis / np.linalg.norm(axis); c, s = np.cos(angle), np.sin(angle); t = 1 - c
    return np.array([[t*x*x + c, t*x*y - s*z, t*x*z + s*y], [t*x*y + s*z, t*y*y + c, t*y*z - s*x], [t*x*z - s*y, t*y*z + s*x, t*z*z + c]])


def between(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); axis = np.cross(a, b); n = np.linalg.norm(axis)
    return np.eye(3) if n < 1e-9 else turn(axis, np.arctan2(n, a @ b))


class Body:
    """An adult of ordinary build, standing with arms down. `muscle` runs from 0 (slight) to 1 (heavy)."""
    def __init__(self, muscle=0.8, male=0.85, looks=None):
        self.meta, a = pack('base'); points = a['positions'].reshape(-1, 3).astype(float).copy()
        tm, ta = pack('targets'); names = tm['targets']; self.regions = a['regions']
        def add(name, k):
            if k <= 0 or name not in names: return
            # Each target lists the points it moves, and how far, both as steps from one to the next, with the distances split into low and high bytes.
            start, n, scale = names[name]; cut = slice(start, start + n)
            points[np.cumsum(ta['idx'][cut].astype(int))] += np.stack([(ta[c + 'lo'][cut].astype(int) | ta[c + 'hi'][cut].astype(int) << 8).cumsum().astype(np.int16) for c in 'xyz'], 1) * scale * k
        looks = looks or {'caucasian': 1/3, 'asian': 1/3, 'african': 1/3}
        for sex, s in (('male', male), ('female', 1 - male)):
            for r, k in looks.items(): add(f'macrodetails/{r}-{sex}-young', s * k)
            for m, k in ((('averagemuscle', 1 - (muscle * 2 - 1)), ('maxmuscle', muscle * 2 - 1)) if muscle > .5 else (('minmuscle', 1 - muscle * 2), ('averagemuscle', muscle * 2))):
                add(f'macrodetails/universal-{sex}-young-{m}-averageweight', s * k)
                add(f'macrodetails/proportions/{sex}-young-{m}-averageweight-idealproportions', s * k * .6)
        self.rest = points; self.faces = a['faceVerts'].reshape(-1, 4).astype(int); self.uv_faces = a['faceUVs'].reshape(-1, 4).astype(int); self.uvs = a['uvs'].reshape(-1, 2)
        off, bone, val = a['wOff'].astype(int), a['wBone'], a['wVal']; self.bones = self.meta['bones']; self.names = [b['name'] for b in self.bones]
        w = np.zeros((len(points), len(self.bones)))
        for i in range(len(points)): w[i, bone[off[i]:off[i + 1]]] = val[off[i]:off[i + 1]]
        self.weights = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
        self.joint = {k: points[v].mean(0) for k, v in self.meta['joints'].items()}
        self.pose()

    def pose(self):
        """Arms by the sides, a little out, with loosely curled fingers. Then stands the person on the floor at full height."""
        j, order, M = self.joint, {n: i for i, n in enumerate(self.names)}, {}
        aim = {}
        for s, x in (('L', 1), ('R', -1)):
            down = lambda out, fwd: np.array([x * np.sin(np.radians(out)), -np.cos(np.radians(out)), np.sin(np.radians(fwd))])
            aim[f'upperarm01.{s}'] = aim[f'upperarm02.{s}'] = down(17, -2); aim[f'lowerarm01.{s}'] = aim[f'lowerarm02.{s}'] = down(12, 9); aim[f'wrist.{s}'] = down(7, 9)
            aim[f'upperleg01.{s}'] = aim[f'upperleg02.{s}'] = down(3.6, 0); aim[f'lowerleg01.{s}'] = aim[f'lowerleg02.{s}'] = down(2.4, -1)
        def matrix(name):
            if name in M: return M[name]
            b = self.bones[order[name]]; parent = matrix(b['parent']) if b.get('parent') else np.eye(4)
            h, t = j[b['head']], j[b['tail']]; R = np.eye(3)
            if name in aim: R = between(parent[:3, :3] @ (t - h), aim[name])
            elif name.startswith('finger') and not name.startswith('finger1'):
                # Bends every finger joint a little towards the palm.
                side = name[-1]; knuckles = parent[:3, :3] @ (j[f'finger5-1.{side}____head'] - j[f'finger2-1.{side}____head']); along = parent[:3, :3] @ (t - h); palm = np.cross(knuckles, along) * (1 if side == 'L' else -1)
                R = turn(np.cross(along, palm), np.radians({'1': 10, '2': 18, '3': 12}[name[8]]))
            m = np.eye(4); m[:3, :3] = R @ parent[:3, :3]; m[:3, 3] = (parent @ [*h, 1])[:3] - m[:3, :3] @ h; M[name] = m; return m
        T = np.stack([matrix(n) for n in self.names]); P = np.c_[self.rest, np.ones(len(self.rest))]
        out = np.einsum('vb,bij,vj->vi', self.weights, T, P)[:, :3]
        skin = np.unique(self.faces[self.faces.max(1) < 13380]); lo, hi = out[skin, 1].min(), out[skin, 1].max(); k = HEIGHT / (hi - lo)
        shift = np.array([0, lo, 0]); self.points = (out - shift) * k; self.scale = k; self.T = T
        self.at = {}
        for b in self.bones:
            m = T[order[b['name']]]
            for end in ('head', 'tail'): self.at[f"{b['name']}.{end}"] = ((m @ [*j[b[end]], 1])[:3] - shift) * k

    def wear(self, name):
        """Fits hair, eyes, brows or lashes to this body. Returns points, quads and the texture position of every corner."""
        meta, a = pack(f'proxies/{name}'); ref, w, o = a['refs'].reshape(-1, 3).astype(int), a['weights'].reshape(-1, 3), a['offsets'].reshape(-1, 3)
        # Offsets are in the resting pose, and the head doesn't turn, so scaling is all they need.
        size = np.array([abs(self.rest[i][k] - self.rest[j][k]) / d for k, (i, j, d) in zip((0, 1, 2), meta['scale'])])
        points = np.einsum('vk,vkc->vc', w, self.points[ref]) + o * size * self.scale
        quads = a['faceVerts'].reshape(-1, 4).astype(int); return points, quads, a['uvs'].reshape(-1, 2)[a['faceUVs'].reshape(-1, 4).astype(int)]


def bodysuit():
    """Quads of the close-fitting suit that MakeHuman keeps as a guide for clothes. It covers neck to toes and stops at the wrists."""
    out, on = [], False
    for line in open(TIGHTS):
        if line.startswith('g '): on = line.split()[1] == 'helper-tights'
        elif on and line.startswith('f '): out.append([int(x.split('/')[0]) - 1 for x in line.split()[1:]])
    return np.array(out)


def relax(points, faces, rounds, amount=.5):
    """Evens out a surface, so cloth bridges the hollows. Works on the points the faces use; open edges stay put."""
    import scipy.sparse as sp
    e = np.concatenate([faces[:, [i, (i + 1) % faces.shape[1]]] for i in range(faces.shape[1])]); n = len(points)
    A = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A = ((A + A.T) > 0).astype(float); d = np.asarray(A.sum(1)).ravel()
    key = np.sort(e, 1); u, c = np.unique(key, axis=0, return_counts=True); free = d > 0; free[u[c == 1].ravel()] = False; p = points.copy()
    for _ in range(rounds):  # A step in, then a slightly bigger step out, which smooths without making anything thinner.
        for k in (amount, -amount * 1.06): q = (A @ p) / np.maximum(d, 1)[:, None]; p[free] += (q - p)[free] * k
    return p


def girth(points, faces, origin, axis, reach):
    """Distance round a closed mesh where a plane cuts it, the way a tape measure goes: straight over the hollows. Millimetres."""
    from scipy.spatial import ConvexHull
    axis = np.asarray(axis, float) / np.linalg.norm(axis); d = (points - origin) @ axis; tri = np.concatenate([faces[:, [0, 1, 2]], faces[:, [0, 2, 3]]]) if faces.shape[1] == 4 else faces; cut = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        x, y = d[tri[:, a]], d[tri[:, b]]; hit = x * y < 0; t = (x[hit] / (x[hit] - y[hit]))[:, None]; cut.append(points[tri[hit, a]] * (1 - t) + points[tri[hit, b]] * t)
    cut = np.concatenate(cut) - origin; u = np.cross(axis, [0, 0, 1.0]); u /= np.linalg.norm(u); q = np.c_[cut @ u, cut @ np.cross(axis, u)]
    return ConvexHull(q[np.hypot(*q.T) < reach]).area


if __name__ == '__main__':
    b = Body(); f = bodysuit(); tri = b.faces[b.faces.max(1) < 13380]; a = b.at; owner = b.weights[f].mean(1); trunk = [i for i, n in enumerate(b.names) if n.startswith(('spine', 'pelvis', 'breast', 'root', 'clavicle', 'neck'))]
    body = f[owner[:, trunk].sum(1) > .5]; up = np.array([0, 1.0, 0])
    for y in range(900, 1500, 40): print(y, round(girth(b.points, body, np.array([0, y, 0]), up, 400) / 10, 1), end='; ')
    print()
    for name, p, q, r in (('arm', 'upperarm01.L.head', 'lowerarm01.L.head', 90), ('forearm', 'lowerarm01.L.head', 'wrist.L.head', 80), ('thigh', 'upperleg01.L.head', 'lowerleg01.L.head', 130), ('calf', 'lowerleg01.L.head', 'foot.L.head', 110)):
        print(name, [round(girth(b.points, f, a[p] + (a[q] - a[p]) * t, a[q] - a[p], r) / 10, 1) for t in np.linspace(.1, .95, 12)])
    h = b.points[tri]; print('head', [round(girth(b.points, tri, np.array([0, y, 20.]), up, 140) / 10, 1) for y in (1660, 1680, 1700, 1720)], 'foot', np.ptp(b.points[f][b.points[f][:, :, 1] < 80][:, 2]))
