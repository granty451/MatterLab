"""Builds the suit and the person in Blender and writes src/suit/suit.bin and src/suit/person.webp for the app.

  python tools/blender/build.py [name for a .blend file to keep]

It needs the `bpy` package and the free body data described in README.md next to this file.
"""
import gzip, json, os, struct, sys
import bpy
import numpy as np
from PIL import Image
import armour as ar, person, studio as st
from plates import closed, volume

B, HERE = ar.B, os.path.dirname(os.path.abspath(__file__)); APP = os.path.join(HERE, '../../src/suit'); TEX = person.DATA + '/textures/'
LIMBS = {'torso': ar.torso, 'arm': ar.arm, 'forearm': ar.fore, 'hand': ar.hand, 'thigh': ar.thigh, 'shin': ar.shin, 'foot': ar.foot, 'head': ar.Head}; ORDER = list(LIMBS); STEP = 64
OWNERS = {'arm': ('shoulder', 'upperarm'), 'forearm': ('lowerarm',), 'hand': ('wrist', 'metacarpal', 'finger'), 'thigh': ('upperleg',), 'shin': ('lowerleg',), 'foot': ('foot', 'toe'), 'torso': ('spine', 'clavicle', 'pelvis', 'breast', 'root', 'neck')}
own = np.zeros((len(B.points), len(ORDER)))
for i, n in enumerate(B.names): own[:, next((ORDER.index(k) for k, v in OWNERS.items() if n.startswith(v)), ORDER.index('head'))] += B.weights[:, i]


def girths():
    """How far round this body is, where the app asks you to measure. Centimetres, and how far up each limb it was taken."""
    f, out = ar.TIGHTS, {}
    def ring(limb, faces, reach, pick): t = np.arange(.12, .95, .02); g = [person.girth(ar.P, faces, limb.o + limb.y * limb.length * k, limb.y, reach) for k in t]; i = pick(g); return [round(g[i] / 10, 2), round(float(t[i]), 3)]
    trunk = ar.trunk(); n = np.arange(.3, .5, .02)
    out['chest'] = [round(person.girth(ar.P, trunk, np.array([0, 1330, 0.]), [0, 1, 0], 400) / 10, 2), (1330 - 880) / 640]; w = [person.girth(ar.P, trunk, np.array([0, 880 + 640 * k, 0]), [0, 1, 0], 400) for k in n]; out['waist'] = [round(min(w) / 10, 2), float(n[np.argmin(w)])]
    out['arm'] = [round(person.girth(ar.P, ar.skin('upperarm', 'lowerarm'), ar.arm.o + ar.arm.y * ar.arm.length * .45, ar.arm.y, 90) / 10, 2), .45]
    out['forearm'], out['calf'] = ring(ar.fore, ar.skin('lowerarm', 'wrist'), 80, lambda g: int(np.argmax(g[:35]))), ring(ar.shin, ar.skin('lowerleg', 'foot'), 110, lambda g: int(np.argmax(g[:36]))); out['thigh'] = [round(person.girth(ar.P, ar.skin('upperleg'), ar.thigh.o + ar.thigh.y * ar.thigh.length * .72, ar.thigh.y, 130) / 10, 2), .72]
    skull = B.faces[B.faces.max(1) < 13380]; out['head'] = [round(max(person.girth(B.points, skull, np.array([0, y, 20.]), [0, 1, 0], 140) for y in range(1660, 1720, 10)) / 10, 2), 0]; z = ar.P[np.unique(ar.skin('foot', 'toe'))]; z = z[z[:, 1] < 80]; out['foot'] = [round(float(np.ptp(z[:, 2])) / 10, 2), 0]; return out


# ---- The person's pictures, packed into one. Each entry: file, corner and size in the sheet. ----
SHEET, slots = Image.new('RGBA', (2048, 1024), (60, 45, 38, 0)), {}
def tint(im, k, grey=0): a = np.asarray(im.convert('RGBA')).astype(float); g = a[..., :3].mean(-1, keepdims=True); a[..., :3] = (a[..., :3] * (1 - grey) + g * grey) * k; return Image.fromarray(a.clip(0, 255).astype('u1'))
def pack(name, im, uv, x, y, w, h):
    """Cuts out the part of a picture that's used and gives back where each corner went."""
    lo, hi = uv.min((0, 1)) - .004, uv.max((0, 1)) + .004; box = (lo[0] * im.width, (1 - hi[1]) * im.height, hi[0] * im.width, (1 - lo[1]) * im.height); SHEET.paste(im.crop(tuple(int(round(v)) for v in box)).resize((w, h), Image.LANCZOS), (x, y)); u = (uv - lo) / (hi - lo); return np.stack([(x + u[..., 0] * w) / SHEET.width, 1 - (y + (1 - u[..., 1]) * h) / SHEET.height], -1)
tones = (('caucasian', .5), ('asian', .3), ('african', .2)); tone = sum(np.asarray(Image.open(TEX + f'skin_young_{n}_male_bare.jpg')).astype(float) * k for n, k in tones); tone = Image.fromarray(np.dstack([tone, np.full(tone.shape[:2], 255.)]).astype('u1'))
f = B.faces; uv = B.uvs[B.uv_faces]; mid = B.points[f].mean(1); real = f.max(1) < 13380; hw = own[f].mean(1)[:, ORDER.index('head')]
head = real & (mid[:, 1] > 1520) & (np.abs(mid[:, 0]) < 110) & (mid[:, 2] < 200) & (np.abs(mid[:, 0]) + np.maximum(1575 - mid[:, 1], 0) * .4 < 100); gloves = real & (own[f].mean(1)[:, ORDER.index('hand')] + own[f].mean(1)[:, ORDER.index('forearm')] > .9) & (mid[:, 1] < 926)
items = [('cloth', ar.P, ar.TIGHTS, None, 1, own), ('glove', B.points, f[gloves], None, 0, own), ('skin', B.points, f[head], pack('skin', tone, uv[head], 0, 0, 1020, 1024), 1, own)]
only_head = lambda n: np.eye(len(ORDER))[np.full(n, ORDER.index('head'))]
for n, img, kind, spot, look in (('eyes_high-poly', 'eyes_brown.png', 'eye', (1028, 640, 380, 380), (np.array([.92, .9, .88]), .45)), ('hair_short02', 'hair_short02.png', 'cut', (1028, 0, 1020, 632), (np.array([.50, .42, .36]), .5)), ('eyebrows_eyebrow001', 'eyebrows_eyebrow001.png', 'cut', (1416, 640, 420, 180), (np.array([1.1, .9, .8]), 0)), ('eyelashes_eyelashes01', 'eyelashes_eyelashes01.png', 'cut', (1416, 828, 420, 190), (1, 0))):
    p, q, u = B.wear(n); items.append((kind, p, q, pack(n, tint(Image.open(TEX + img), *look), u, *spot), 0, only_head(len(p))))


def corner_normals(o): return np.array([tuple(n.vector) for n in o.data.corner_normals])
def finish(o, angle):
    o.data.set_sharp_from_angle(angle=angle); m = o.modifiers.new('w', 'WEIGHTED_NORMAL'); m.keep_sharp = True; bpy.context.view_layer.update()
def bake(objects, samples=48):
    """How much open air each point sees, for soft shadows in the gaps."""
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.world.light_settings.distance = .07; bpy.ops.object.select_all(action='DESELECT')
    for o in objects: a = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a; o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); out = []
    for o in objects: c = np.zeros(len(o.data.vertices) * 4); o.data.color_attributes['ao'].data.foreach_get('color', c); out.append(c[::4])
    return out
def worn(p, f):
    """Where a corner sticks out, and so where paint would rub off first."""
    n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12; e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); t = np.tile(np.arange(len(f)), 3); key = np.sort(e, 1); o = np.lexsort(key.T); a, b = t[o[::2]], t[o[1::2]]; ends = key[o[::2]]
    far = p[f[b]].mean(1) - p[f[a]].mean(1); bend = np.arccos(np.clip((n[a] * n[b]).sum(1), -1, 1)) * np.where((far * n[a]).sum(1) < 0, 1, -1); w = np.zeros(len(p))
    for k in (0, 1): np.maximum.at(w, ends[:, k], bend)
    return np.clip(w / .9, 0, 1)

def snapped(points, faces, mid):
    """Rounds a solid's points, then drops the slivers that rounding squashed flat, so it's still closed."""
    q = np.round((points - mid) * STEP); _, first, same = np.unique(q, axis=0, return_index=True, return_inverse=True); f = same.ravel()[faces]; ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 2] != f[:, 0]); f = f[ok]
    key = np.sort(f, 1); _, back, n = np.unique(key, axis=0, return_inverse=True, return_counts=True); single = n[back.ravel()] == 1; ids = np.flatnonzero(ok)[single]; return ids, first[f[single]], f[single]

blob, meta = [], dict(step=STEP, limbs={k: dict(o=np.round(v.o, 3).tolist(), y=np.round(v.y, 6).tolist(), length=round(getattr(v, 'length', 0), 3)) for k, v in LIMBS.items()}, order=ORDER, height=person.HEIGHT / 10, girth=girths(), headAt=ar.C.round(2).tolist(), top=float(ar.top_y - ar.C[1]), light=None, parts=[], person=[]); size = 0
def keep(a):
    global size
    b = a.tobytes(); b += b'\0' * (-len(b) % 4); blob.append(b); at = size; size += len(b); return at
def unique(cols): _, first, back = np.unique(np.concatenate(cols, 1), axis=0, return_index=True, return_inverse=True); return first, back.ravel()

def save_mesh(points, faces, normals, ao, extra, radius=None, uv=None, weights=None, mid=None):
    """Splits points where the shading or picture has an edge, then stores everything in small whole numbers."""
    mid = ((points.min(0) + points.max(0)) / 2).round() if mid is None else mid; step = min(STEP, int(32000 / np.abs(points - mid).max())); q = np.round((points - mid) * step).astype('<i2'); c = faces.ravel(); n = np.round(normals * 127).astype('i1'); cols = [q[c].astype(float), n.astype(float)]
    if uv is not None: t = np.round(np.clip(uv.reshape(-1, 2), 0, 1) * 65535).astype('<u2'); cols.append(t.astype(float))
    first, back = unique(cols); v = c[first]; d = dict(k=step, n=len(first), f=len(faces), mid=mid.tolist(), p=keep(q[v].astype('<i2')), i=keep(back.astype('<u2' if len(first) < 65536 else '<u4')), s=keep(np.c_[n[first], np.round(ao[v] * 127).astype('i1')].astype('i1')))
    if extra is not None: d['w'] = keep(np.round(extra[v] * 255).astype('u1'))
    if radius is not None: d['r'] = keep(np.round(radius[v] * STEP).astype('<u2'))
    if uv is not None: d['u'] = keep(t[first])
    if weights is not None: d['b'] = keep(np.round(weights[v] * 255).astype('u1'))
    return d

st.clear(); bpy.context.scene.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); drawn, flips = [], []
for p in ar.parts:
    o = st.mesh(p['id'], p['points'], p['faces']); finish(o, .42); drawn.append(o)
    if p['pair']: flips.append(st.mesh(p['id'] + ' right', p['points'] * [-1, 1, 1], p['faces'][:, ::-1]))
cloth = st.mesh('cloth', ar.P, ar.TIGHTS); shade = bake(drawn); dg = bpy.context.evaluated_depsgraph_get(); total = 0
for p, o, ao in zip(ar.parts, drawn, shade):
    e = o.evaluated_get(dg); n = corner_normals(e); n = np.c_[n[:, 0], n[:, 2], -n[:, 1]]; limb = LIMBS[p['limb'].name]
    r = np.zeros(len(p['points'])) if p['limb'].name in ('head', 'hand', 'foot') else np.clip(np.minimum(limb.radius(p['points']), limb.locate(p['points'])[2] - 2), 1, None)
    mid = ((p['points'].min(0) + p['points'].max(0)) / 2).round(); ids, f, g = snapped(p['points'], p['faces'], mid)
    if not closed(g): print(p['id'], 'came apart when rounded'); continue
    corners = (ids[:, None] * 3 + np.arange(3)).ravel(); wear = worn(p['points'], p['faces']); d = save_mesh(p['points'], f, n[corners], ao, wear, r, mid=mid)
    total += len(g); meta['parts'].append(dict(id=p['id'], name=p['name'], piece=p['piece'], role=p['role'], limb=p['limb'].name, pair=p['pair'], **d))
    if p['id'] == 'chest-lamp': meta['light'] = p['points'].mean(0).round(1).tolist()
for o in drawn + flips + [cloth]: bpy.data.objects.remove(o)
bodies = []
for kind, p, q, u, fine, w in items:
    o = st.mesh(kind, p, q, u, attributes={k: w[:, i] for i, k in enumerate(ORDER)}); m = o.modifiers.new('s', 'SUBSURF'); m.levels = fine; dg = bpy.context.evaluated_depsgraph_get(); e = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o); x = bpy.data.objects.new(kind, e); bpy.context.scene.collection.objects.link(x)
    if fine == 0: e.update()
    t = x.modifiers.new('t', 'TRIANGULATE'); dg = bpy.context.evaluated_depsgraph_get(); e = bpy.data.meshes.new_from_object(x.evaluated_get(dg)); bpy.data.objects.remove(x); x = bpy.data.objects.new(kind, e); bpy.context.scene.collection.objects.link(x); bodies.append(x)
for (kind, *_), o, ao in zip(items, bodies, bake(bodies)):
    e = o.data; p = np.zeros(len(e.vertices) * 3); e.vertices.foreach_get('co', p); p = p.reshape(-1, 3); p = np.c_[p[:, 0], p[:, 2], -p[:, 1]] * 1000; q = np.zeros(len(e.polygons) * 3, int); e.polygons.foreach_get('vertices', q); q = q.reshape(-1, 3)
    n = corner_normals(o); n = np.c_[n[:, 0], n[:, 2], -n[:, 1]]; u = None
    if e.uv_layers: u = np.zeros(len(e.loops) * 2); e.uv_layers[0].data.foreach_get('uv', u)
    w = np.zeros((len(p), len(ORDER)))
    for i, k in enumerate(ORDER): a = np.zeros(len(p)); e.attributes[k].data.foreach_get('value', a); w[:, i] = a
    w /= w.sum(1, keepdims=True); total += len(q); meta['person'].append(dict(kind=kind, **save_mesh(p, q, n, np.ones(len(p)) if kind == 'cut' else ao, None, uv=u, weights=w)))

head = json.dumps(meta, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4); raw = struct.pack('<I', len(head)) + head + b''.join(blob); out = gzip.compress(raw, 9, mtime=0); open(f'{APP}/suit.bin', 'wb').write(out); SHEET.save(f'{APP}/person.webp', quality=84, method=6)
print('girths', meta['girth']); print(f'{len(meta["parts"])} parts, {total} triangles, {len(raw) / 1e6:.2f} MB, {len(out) / 1e6:.2f} MB packed, picture {os.path.getsize(f"{APP}/person.webp") / 1e3:.0f} kB')

if len(sys.argv) > 1:
    st.clear(); st.lights(); person_look = st.paint('person', image=f'{APP}/person.webp', rough=.5, alpha=True); fabric = st.paint('undersuit', (.018, .02, .024), rough=.6)
    look = dict(main=st.paint('main', (.32, .008, .012), rough=.28, metal=.75, coat=.6), trim=st.paint('trim', (.72, .42, .11), rough=.27, metal=.95, coat=.3), dark=st.paint('dark', (.06, .065, .07), rough=.4, metal=.9), light=st.paint('light', (.75, .93, 1), glow=6))
    for kind, p, q, u, fine, _ in items:
        o = st.mesh(kind, p, q, u, material=fabric if u is None else person_look)
        if fine: m = o.modifiers.new('smooth', 'SUBSURF'); m.levels = m.render_levels = 1
    for p in ar.parts:
        for side in (1, -1) if p['pair'] else (1,): o = st.mesh(p['id'] + (' right' if side < 0 else ''), p['points'] * [side, 1, 1], p['faces'][:, ::side], material=look[p['role']]); finish(o, .42)
    bpy.data.objects['floor'].location.z = min(p['points'][:, 1].min() for p in ar.parts) / 1000
    bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(sys.argv[1]), compress=True)
