"""Turns the walk from Quaternius' Universal Animation Library (CC0) into src/suit/walk.json.

python moves.py path/to/AnimationLibrary_Godot_Standard.gltf

Each frame holds how far every limb has turned from standing with the arms down, as a quaternion (x, y, z, w) in the world.
"""
import json, os, sys
import numpy as np
from scipy.spatial.transform import Rotation as R, Slerp

path = sys.argv[1]; doc = json.load(open(path)); blob = [open(os.path.join(os.path.dirname(path), b['uri']), 'rb').read() for b in doc['buffers']]
def read(i):
    a = doc['accessors'][i]; v = doc['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]; assert a['componentType'] == 5126 and 'byteStride' not in v
    return np.frombuffer(blob[v['buffer']], '<f4', a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
nodes = doc['nodes']; ids = {n['name']: i for i, n in enumerate(nodes)}; parent = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
def world(name, turns, moves):
    i = ids[name]; chain = [i]
    while i in parent: i = parent[i]; chain.append(i)
    r, p = R.identity(), np.zeros(3)
    for i in reversed(chain): p = p + r.apply(moves.get(i, nodes[i].get('translation', [0, 0, 0]))); r = r * R.from_quat(turns.get(i, nodes[i].get('rotation', [0, 0, 0, 1])))
    return r, p
# Standing, arms down: which way each limb points in our own model.
OURS = json.loads(os.environ['LIMBS']) if 'LIMBS' in os.environ else {'arm': [.17, -.98, -.03], 'forearm': [.12, -.98, .15]}
limbs = {'hips': ('hips', None), 'chest': ('spine.003', None), 'head': ('head', None)}
for s, z in (('L', ''), ('R', '2')): limbs |= {a + z: (f'{b}.{s}', c and f'{c}.{s}') for a, b, c in [('arm', 'upper_arm', 'forearm'), ('forearm', 'forearm', 'hand'), ('hand', 'hand', 'f_middle.01'), ('thigh', 'thigh', None), ('shin', 'shin', None), ('foot', 'foot', None)]}
def track(name, count):
    clip = next(a for a in doc['animations'] if a['name'] == name); turns, end = {}, 0
    for c in clip['channels']:
        if c['target']['path'] != 'rotation': continue
        s = clip['samplers'][c['sampler']]; t, q = read(s['input'])[:, 0], read(s['output']); end = max(end, float(t[-1])); turns[c['target']['node']] = Slerp(t, R.from_quat(q)) if len(t) > 1 else (lambda u, q=q: R.from_quat(np.repeat(q[:1], len(u), 0)))
    tpose = {c['target']['node']: read(a['samplers'][c['sampler']]['output'])[0] for a in doc['animations'] if a['name'] == 'A_TPose' for c in a['channels'] if c['target']['path'] == 'rotation'}
    times = np.linspace(0, end, count, endpoint=False); at = [{i: f(np.clip(times, 0, None))[k].as_quat() for i, f in turns.items()} for k in range(count)]; out = {}
    for limb, (bone, tip) in limbs.items():
        rest, a = world('DEF-' + bone, tpose, {}); fix = R.identity()
        if tip:  # Swing our arm from hanging down to where theirs points at rest.
            there = world('DEF-' + tip, tpose, {})[1] - a; there /= np.linalg.norm(there); ours = np.array(OURS['arm' if limb.startswith('arm') else 'forearm'], float); ours[0] *= -1 if limb.endswith('2') else 1; ours /= np.linalg.norm(ours)
            axis = np.cross(ours, there); fix = R.from_rotvec(axis / np.linalg.norm(axis) * np.arccos(np.clip(ours @ there, -1, 1)))
        q = np.array([(world('DEF-' + bone, k, {})[0] * rest.inv() * fix).as_quat() for k in at])
        for i in range(1, count):
            if q[i] @ q[i - 1] < 0: q[i] *= -1
        out[limb] = [[round(float(v), 3) for v in r] for r in q]
        print(limb, 'rest', np.round(a, 2), 'turn', np.round(R.from_quat(q).as_euler('xyz', degrees=True)[[0, count // 4, count // 2]]).tolist())
    return {'seconds': round(end, 3), 'turns': out}
json.dump(track('Walk_Loop', 24), open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/suit/walk.json'), 'w'), separators=(',', ':'))
