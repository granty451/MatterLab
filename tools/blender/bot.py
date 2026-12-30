"""Models Play's nanobot, its tray and the stage they stand on in Blender, and writes src/play/bot.bin for the app.

  python tools/blender/bot.py [--picture bot.png] [--file bot.blend] [--design nanobot.glb]

It only needs the `bpy` package, which brings numpy. One unit is one ångström, so it fits the atoms. Up is z, and the bot looks along -y.
The app moves each leg itself, so a thigh and a shin are modelled lying along +x. `stage` and `frame` get stretched to fit the metal, so keep details near their corners.
`--design` saves a finer one standing up, 10 mm to the ångström, for the Design screen.
"""
import json, math, os, struct, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/play/bot.bin'); GRASP, THIGH, SHIN = 3.6, 1.51, 2.76  # The same as in src/play/world.ts and view.ts.
ARGS = dict(zip(sys.argv[1::2], sys.argv[2::2])); FINE = '--design' in ARGS
# Each finish: colour, how metallic, how rough, how much it glows.
LOOK = dict(shell=((.80, .82, .84), .35, .32, 0), dark=((.045, .055, .065), .7, .42, 0), steel=((.42, .46, .50), 1, .28, 0), yellow=((1, .55, .01), .15, .34, 0), rubber=((.02, .022, .025), 0, .8, 0), deck=((.09, .105, .12), .55, .5, 0), lens=((.004, .012, .02), .2, .05, 0), glow=((.16, .72, 1), 0, .3, 1), lamp=((1, .62, .12), 0, .3, .8))
NAMES = list(LOOK)
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; parts = {}
for n, (c, m, r, g) in LOOK.items():
    x = bpy.data.materials.new(n); x.use_nodes = True; b = x.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Metallic'].default_value = m; b.inputs['Roughness'].default_value = r
    if g: b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = 5 * g


def put(part, bm, look, at=None, bevel=0, steps=2, sharp=.6):
    """Adds a shape to one of the bot's parts, with rounded edges and smooth shading that stops at real corners."""
    if at is not None: bm.transform(at)
    m = bpy.data.meshes.new(part); bm.to_mesh(m); bm.free(); o = bpy.data.objects.new(part, m); scene.collection.objects.link(o); m.materials.append(bpy.data.materials[look]); m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = steps if FINE else max(1, steps - 1); b.limit_method = 'ANGLE'; b.angle_limit = .5; b.harden_normals = False
    m.set_sharp_from_angle(angle=sharp); w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True; parts.setdefault(part, []).append(o); return o
def new(f, **k): bm = bmesh.new(); f(bm, **k); return bm
def tube(r, h, r2=None, n=24):
    if not FINE and n > 8: n = max(8, round(n * .55))
    return new(bmesh.ops.create_cone, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=h)
def ball(r, n=20):
    if not FINE: n = max(8, round(n * .6))
    return new(bmesh.ops.create_uvsphere, u_segments=n, v_segments=n // 2 + 2, radius=r)
def block(x, y, z): bm = new(bmesh.ops.create_cube, size=1); bm.transform(Matrix.Diagonal((x, y, z, 1))); return bm
def turned(outline, n=48):
    """Spins an outline of (radius, height) points round the z axis."""
    if not FINE: n = round(n * .55)
    bm = bmesh.new(); rings = [[bm.verts.new((r * math.cos(t), r * math.sin(t), z)) for t in np.arange(n) * 2 * math.pi / n] for r, z in outline]
    for a, b in zip(rings, rings[1:] + rings[:1]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm
def between(a, b): """Turns something standing along z so it runs from a to b."""; a, b = Vector(a), Vector(b); return Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4()
move = lambda *v: Matrix.Translation(v); spin = lambda a, axis: Matrix.Rotation(a, 4, axis)

# ---- Body: a core wrapped in the same pattern of six- and five-sided plates as a carbon ball. ----
put('body', ball(1.78, 32), 'dark', Matrix.Diagonal((1, 1, .8, 1)))
geo = new(bmesh.ops.create_icosphere, subdivisions=2, radius=1); geo.verts.ensure_lookup_table()
for v in geo.verts:
    ring = [f.calc_center_median().normalized() for f in v.link_faces]; n = v.co.normalized(); u = n.orthogonal().normalized(); w = n.cross(u); ring.sort(key=lambda p: math.atan2(p.dot(w), p.dot(u)))
    if n.y < -.62 and abs(n.x) < .62 and abs(n.z) < .6: continue  # Room for the eye.
    if abs(n.z) < .2 or n.z < -.82: continue                      # Room for the belt and the grip lamp.
    mid = sum(ring, Vector()) / len(ring); bm = bmesh.new(); flat = [mid + (p - mid) * .9 for p in ring]; low = [bm.verts.new(p * 1.72) for p in flat]; top = [bm.verts.new(p * 2.02) for p in flat]
    bm.faces.new(top); bm.faces.new(low[::-1])
    for i in range(len(ring)): j = (i + 1) % len(ring); bm.faces.new((low[i], low[j], top[j], top[i]))
    put('body', bm, 'yellow' if len(ring) == 5 and n.z > .2 else 'shell', Matrix.Diagonal((1, 1, .8, 1)), bevel=.07)
geo.free()
# Eye: a housing, a dark lens with a glowing ring inside it, and two small sensors.
eye = move(0, -1.62, .22) @ spin(math.pi / 2, 'X') @ spin(-.12, 'X')
put('body', turned([(.55, -.3), (1.02, -.3), (1.06, .22), (.94, .42), (.8, .42), (.76, .1), (.55, .1)]), 'steel', eye, bevel=.04)
put('body', turned([(.5, .12), (.7, .12), (.7, .24), (.5, .24)]), 'glow', eye); put('body', ball(.62, 28), 'lens', eye @ move(0, 0, .08) @ Matrix.Diagonal((1, 1, .62, 1))); put('body', ball(.17, 14), 'glow', eye @ move(0, 0, .4))
for s in (-1, 1): put('body', tube(.2, .5, .17), 'steel', move(s * 1.18, -1.42, .72) @ spin(math.pi / 2 - .25, 'X') @ spin(s * .5, 'Y'), bevel=.03); put('body', ball(.13, 12), 'lamp', move(s * 1.3, -1.63, .78))
# Tank for spare atoms on its back, with straps and a filler cap.
back = move(0, 1.5, .85) @ spin(-.62, 'X'); put('body', tube(.72, 1.5, n=32), 'steel', back @ spin(math.pi / 2, 'Y'), bevel=.2, steps=4)
for s in (-.42, .42): put('body', turned([(.7, -.09), (.8, -.09), (.8, .09), (.7, .09)], 32), 'dark', back @ move(s, 0, 0) @ spin(math.pi / 2, 'Y'), bevel=.02)
put('body', tube(.26, .3, n=20), 'yellow', back @ move(0, 0, .8), bevel=.05); put('body', tube(.05, 1.3, .03, 10), 'steel', move(.62, .75, 2.05) @ spin(.28, 'Y')); put('body', ball(.12, 12), 'glow', move(.8, .75, 2.7))
# Underneath: the lamp it uses to see what it's holding, and four shoulders.
put('body', turned([(.42, -1.62), (.8, -1.62), (.95, -1.25), (.42, -1.25)], 36), 'steel', bevel=.04); put('body', tube(.42, .16, n=28), 'glow', move(0, 0, -1.5))
for k in range(4): t = (k + .5) * math.pi / 2; put('body', tube(.34, .62, n=22), 'dark', spin(t, 'Z') @ move(2.02, 0, -.5) @ spin(math.pi / 2, 'X'), bevel=.06); put('body', tube(.17, .74, n=16), 'yellow', spin(t, 'Z') @ move(2.02, 0, -.5) @ spin(math.pi / 2, 'X'), bevel=.03)

# ---- Belt: spins round the middle. ----
put('belt', turned([(1.96, -.17), (2.2, -.17), (2.3, 0), (2.2, .17), (1.96, .17)], 64), 'yellow', bevel=.03)
for k in range(12): put('belt', block(.12, .34, .2), 'dark', spin(k * math.pi / 6, 'Z') @ move(2.25, 0, 0) , bevel=.03)
for k in range(3): put('belt', block(.1, .5, .13), 'glow', spin((k + .25) * 2 * math.pi / 3, 'Z') @ move(2.27, 0, 0), bevel=.02)

# ---- Legs. A thigh runs from the hip at the origin to the knee, and a shin from the knee to the tip of the foot. ----
along = spin(math.pi / 2, 'Y')
for y in (-.17, .17): put('thigh', block(THIGH + .3, .1, .3), 'shell', move(THIGH / 2, y, 0), bevel=.045)
put('thigh', tube(.09, THIGH * .8, n=10), 'steel', move(THIGH / 2, 0, 0) @ along); put('thigh', tube(.25, .5, n=22), 'dark', move(THIGH, 0, 0) @ spin(math.pi / 2, 'X'), bevel=.05); put('thigh', tube(.12, .6, n=14), 'yellow', move(THIGH, 0, 0) @ spin(math.pi / 2, 'X'))
bm = block(SHIN - .1, .26, .34)
for v in bm.verts:
    if v.co.x > 0: v.co.y *= .6; v.co.z *= .42
put('shin', bm, 'shell', move(SHIN / 2 - .1, 0, 0), bevel=.06); put('shin', tube(.06, SHIN * .5, n=10), 'steel', move(SHIN * .38, 0, .24) @ spin(.06, 'Y') @ along); put('shin', block(.5, .3, .12), 'yellow', move(SHIN * .42, 0, -.13), bevel=.02); put('shin', ball(.24, 16), 'rubber', move(SHIN - .23, 0, 0))

# ---- Tray the coating comes from. Its top is at z = 0 and it stands on the stage at z = -1.3. ----
hexa = lambda r, h, r2=None: tube(r, h, r2, 6); put('tray', hexa(8.8, 1.1, 9.2), 'dark', move(0, 0, -.75), bevel=.18, steps=3); put('tray', hexa(7.9, .3), 'steel', move(0, 0, -.13), bevel=.08); put('tray', turned([(4.1, 0), (4.5, 0), (4.5, .1), (4.1, .1)], 64), 'glow'); put('tray', turned([(1.6, -.02), (4.0, -.02), (4.0, .06), (1.6, .06)], 64), 'dark')
for k in range(6):
    a = k * math.pi / 3; r = spin(a, 'Z'); put('tray', tube(.42, 1.5, .34, 16), 'yellow', r @ move(0, 8.35, .15), bevel=.08); put('tray', ball(.24, 12), 'lamp', r @ move(0, 8.35, .95)); r = spin(a + math.pi / 6, 'Z'); put('tray', block(5.6, .34, .5), 'shell', r @ move(0, 7.35, .1), bevel=.1)
    for q in (-1, 1): put('tray', tube(.17, .16, n=10), 'steel', r @ move(q * 2.2, 6.4, .06), bevel=.03)

# ---- The stage everything stands on, with its top at z = 0, and the frame that holds the metal. ----
def band(half, r, profile, lid=False):
    """Sweeps an outline of (outwards, height) points round a square with rounded corners, or closes it over with `lid`."""
    bm = bmesh.new(); n = 8 if FINE else 5; rings = []
    for o, z in profile: rings.append([bm.verts.new((sx * (half - r) + (r + o) * math.cos(t), sy * (half - r) + (r + o) * math.sin(t), z)) for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))) for t in (k + np.linspace(0, 1, n)) * math.pi / 2])
    N = len(rings[0])
    for a, b in zip(rings, rings[1:] + ([] if lid else rings[:1])):
        for i in range(N): bm.faces.new((a[i], a[(i + 1) % N], b[(i + 1) % N], b[i]))
    if lid: bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm
put('stage', band(10, 3, [(-.6, -2.4), (0, -1.9), (0, -.35), (-.35, 0)], True), 'deck'); put('stage', band(10, 3, [(.02, -1.5), (.12, -1.5), (.12, -1.0), (.02, -1.0)]), 'yellow'); put('stage', band(10, 3, [(-1.5, -.05), (-1.25, -.05), (-1.25, .06), (-1.5, .06)]), 'glow')
for x in (-1, 1):
    for y in (-1, 1): put('stage', tube(.42, .3, n=20), 'steel', move(7.4 * x, 7.4 * y, .1), bevel=.08); put('stage', hexa(.22, .1), 'dark', move(7.4 * x, 7.4 * y, .24)); put('stage', tube(1.5, 1.2, 1.2, 28), 'dark', move(7 * x, 7 * y, -2.9), bevel=.15)
put('frame', band(10, 1.2, [(.35, 0), (1.5, 0), (1.5, .8), (1.15, 1.15), (.6, 1.15), (.35, .9)]), 'steel')
for x in (-1, 1):
    for y in (-1, 1): put('frame', block(1.9, 1.9, 1.6), 'yellow', move(10.2 * x, 10.2 * y, .7) @ spin(math.pi / 4, 'Z'), bevel=.2); put('frame', tube(.4, .3, n=18), 'dark', move(10.2 * x, 10.2 * y, 1.55), bevel=.06)

# ---- Soft shadows, then save. ----
def solid(o):
    """The finished triangles of a shape, with a direction for every corner."""
    dg = bpy.context.evaluated_depsgraph_get(); m = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bm = bmesh.new(); bm.from_mesh(m); bm.free(); m.calc_loop_triangles(); p = np.array([v.co[:] for v in m.vertices]); t = np.array([x.loops[:] for x in m.loop_triangles]).ravel(); n = np.array([c.vector[:] for c in m.corner_normals])[t]; v = np.array([l.vertex_index for l in m.loops])[t]; return p, v, n
joined, data = [], {}
for name, objects in parts.items():
    P, V, N, K, at = [], [], [], [], 0
    for o in objects: p, v, n = solid(o); P.append(p); V.append(v + at); N.append(n); K.append(np.full(len(v), NAMES.index(o.data.materials[0].name))); at += len(p)
    data[name] = [np.concatenate(x) for x in (P, V, N, K)]; P, V, *_ = data[name]; m = bpy.data.meshes.new('flat ' + name); m.from_pydata(P.tolist(), [], V.reshape(-1, 3).tolist()); o = bpy.data.objects.new('flat ' + name, m); scene.collection.objects.link(o); joined.append(o)
for objects in parts.values():
    for o in objects: o.hide_render = True; o.hide_set(True)
w = bpy.data.worlds.new('w'); scene.world = w; w.light_settings.distance = 1.6; scene.render.engine = 'CYCLES'; scene.cycles.samples = 64
spread = dict(thigh=(20, 0, 0), shin=(20, 10, 0), tray=(40, 0, 0), stage=(80, 0, 0), frame=(120, 0, 0))  # Apart, so they don't shade each other.
for name, o in zip(parts, joined): o.location = spread.get(name, (0, 0, 0))
for o in joined: a = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a; o.select_set(True)
bpy.context.view_layer.objects.active = joined[0]; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
meta, blob, size = {}, [], 0
for (name, (P, V, N, K)), o in zip(data.items(), joined):
    c = np.zeros(len(P) * 4); o.data.color_attributes['ao'].data.foreach_get('color', c); ao = c[::4][V]; scale = float(np.abs(P).max()) / 32767
    rows = np.zeros(len(V), dtype=[('p', '<i2', 3), ('pad', '<i2'), ('n', 'i1', 4), ('c', 'u1', 4), ('s', 'u1', 4)]); rows['p'] = np.round(P[V] / scale); rows['n'][:, :3] = np.round(N * 127)
    srgb = np.array([[x * 12.92 if x < .0031308 else 1.055 * x ** (1 / 2.4) - .055 for x in LOOK[k][0]] + [LOOK[k][3]] for k in NAMES]); rows['c'] = np.round(srgb[K] * 255); rows['s'][:, 0] = np.round(np.array([LOOK[k][1] for k in NAMES])[K] * 255); rows['s'][:, 1] = np.round(np.array([LOOK[k][2] for k in NAMES])[K] * 255); rows['s'][:, 2] = np.round(ao * 255)
    corners, order = np.unique(rows, return_inverse=True); assert len(corners) < 65536; order = order.ravel().astype('<u2'); order = np.append(order, np.zeros(len(order) % 2, '<u2')); a, b = corners.tobytes(), order.tobytes(); meta[name] = dict(scale=scale, corners=len(corners), at=size, order=len(V), orderAt=size + len(a)); blob += [a, b]; size += len(a) + len(b); print(name, len(V) // 3, 'triangles', len(corners), 'corners')
head = json.dumps(meta, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4); raw = struct.pack('<I', len(head)) + head + b''.join(blob)
if not FINE: open(OUT, 'wb').write(raw); print(f'{len(raw) / 1e3:.0f} kB')

# ---- Pictures and files: the bot put together, holding an atom or standing up. ----
def leg(k, foot):
    """Where a thigh and a shin go so the foot lands on a spot, with the knee up and out."""
    out = Vector((math.cos((k + .5) * math.pi / 2), math.sin((k + .5) * math.pi / 2), 0)); hip = out * 2.02 + Vector((0, 0, -.5)); foot = out * foot[0] + Vector((0, 0, foot[1])); d = foot - hip; L = min(d.length, THIGH + SHIN - .02); u = d.normalized(); up = Vector((0, 0, 1)) + out * .5; up = (up - u * up.dot(u)).normalized(); c = (THIGH ** 2 + L * L - SHIN ** 2) / (2 * THIGH * L); knee = hip + u * THIGH * c + up * THIGH * math.sqrt(1 - c * c)
    def lie(a, b): x = (b - a).normalized(); y = u.cross(up); m = Matrix((x, y, x.cross(y))).transposed().to_4x4(); m.translation = a; return m
    return dict(thigh=lie(hip, knee), shin=lie(knee, hip + u * L))
def build(foot):
    """Puts four legs on the bot. Returns every shape in it."""
    made = parts['body'] + parts['belt']
    for k in range(4):
        for name, at in leg(k, foot).items():
            for o in parts[name]: q = o.copy(); q.data = o.data.copy(); q.matrix_world = at; scene.collection.objects.link(q); q.hide_render = False; q.hide_set(False); made.append(q)
    return made
if ARGS:
    for o in joined: bpy.data.objects.remove(o)
if FINE:
    made = build((3.5, -2.7)); bpy.ops.object.select_all(action='DESELECT')
    for o in made: o.hide_set(False); o.hide_render = False; o.matrix_world = Matrix.Diagonal((10, 10, 10, 1)) @ move(0, 0, 2.94) @ o.matrix_world; o.select_set(True)
    bpy.context.view_layer.update(); low = min((o.matrix_world @ v.co).z for o in made for v in o.data.vertices)
    for o in made: o.location.z -= low
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(ARGS['--design']), use_selection=True, export_yup=False, export_apply=True, export_texcoords=False)
elif ARGS:
    made = build((1.62, -GRASP))
    for name, z in dict(tray=-6.2, stage=-7.5, frame=0).items():
        for o in parts[name]:
            if name == 'frame': continue
            o.hide_render = False; o.hide_set(False); o.matrix_world = move(0, 0, z) @ (Matrix.Diagonal((1.5, 1.5, 1, 1)) if name == 'stage' else Matrix())
    for o in made: o.hide_render = False; o.hide_set(False)
    atom = put('atom', ball(1.44, 40), 'yellow', move(0, 0, -GRASP)); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .54, .6, 1)
    def light(at, size, power): d = bpy.data.lights.new('l', 'AREA'); d.size = size; d.energy = power; o = bpy.data.objects.new('l', d); scene.collection.objects.link(o); o.location = at; o.rotation_euler = (-Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    light((-9, -10, 12), 6, 2600); light((12, -4, 5), 4, 900); light((4, 12, 9), 5, 1800); c = bpy.data.cameras.new('c'); c.lens = 60; o = bpy.data.objects.new('c', c); scene.collection.objects.link(o); o.location = (8, -17, 7.5); o.rotation_euler = (Vector((0, 0, -1.4)) - o.location).to_track_quat('-Z', 'Y').to_euler(); scene.camera = o
    scene.cycles.samples = 40; scene.cycles.use_denoising = True; scene.view_settings.view_transform = 'AgX'; scene.render.resolution_x = scene.render.resolution_y = 900; scene.render.filepath = os.path.abspath(ARGS.get('--picture', '/tmp/bot.png')); 
    if '--picture' in ARGS: bpy.ops.render.render(write_still=True)
    if '--file' in ARGS: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(ARGS['--file']), compress=True)
