"""Makes the ready-made designs in Blender: pip install bpy==5.3.1, then python tools/make_models.py [name]

Everything is in millimetres with Z up and sits on the printer's bed. Each object in a file becomes its own piece in the app.
"""
import math, os, sys
import bpy
import bmesh
from mathutils import Matrix, Vector as V

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'design', 'starters')
PAINT = {  # As you'd see them on screen.
    'white': '#e4e2dc', 'grey': '#9aa0a5', 'dark': '#2b3035', 'metal': '#767c82', 'gold': '#c8963c', 'copper': '#a85a32', 'glass': '#1d4e7a', 'red': '#b8322a',
    'yellow': '#e8b21c', 'blue': '#2f7fb8', 'green': '#3b9a6b', 'purple': '#7a5bb5',
}
def paint(name):
    m = bpy.data.materials.get(name)
    if not m:
        c = [int(PAINT[name][i:i + 2], 16) / 255 for i in (1, 3, 5)]; m = bpy.data.materials.new(name); m.use_nodes = True
        m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*[x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c], 1)
    return m

class Piece:
    """One object, put together from closed shapes that may overlap. Colours can differ from shape to shape."""
    def __init__(self, name): self.name, self.bm, self.mats = name, bmesh.new(), []
    def _in(self, bm, colour, at=None):
        if at: bm.transform(at)
        if colour not in self.mats: self.mats.append(colour)
        for f in bm.faces: f.material_index = self.mats.index(colour)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        # Blender sometimes agrees on inwards, and then cutting with it does nothing.
        if bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free(); self.bm.from_mesh(me); bpy.data.meshes.remove(me); return self
    def box(self, colour, size, at, round=1.0, turn=(0, 0, 0), seg=2):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
        if round: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=round, segments=seg, profile=.5, affect='EDGES')
        return self._in(bm, colour, frame(at, turn))
    def rod(self, colour, a, b, r, r2=None, round=.6, n=24):
        a, b = V(a), V(b); d = b - a; bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
        if round: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6], offset=round, segments=2, profile=.5, affect='EDGES')
        return self._in(bm, colour, Matrix.Translation((a + b) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4())
    def ball(self, colour, at, r, n=20): bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=n // 2, radius=r); return self._in(bm, colour, Matrix.Translation(at))
    def spin(self, colour, profile, at, turn=(0, 0, 0), n=48):
        """Spins a closed outline of (distance out, height) round the upright axis."""
        bm = bmesh.new(); rings = [[bm.verts.new((r * math.cos(t), r * math.sin(t), z)) for r, z in profile] for t in (2 * math.pi * k / n for k in range(n))]
        for k in range(n):
            for i in range(len(profile)):
                j = (i + 1) % len(profile)
                if profile[i][0] or profile[j][0]: bm.faces.new((rings[k][i], rings[(k + 1) % n][i], rings[(k + 1) % n][j], rings[k][j]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5); return self._in(bm, colour, frame(at, turn))
    def slab(self, colour, outline, tall, at=(0, 0, 0), turn=(0, 0, 0), round=.8, seg=2):
        """Pulls a flat outline upwards and softens its top and bottom edges."""
        bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, y, 0)) for x, y in outline]); up = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, verts=[g for g in up['geom'] if isinstance(g, bmesh.types.BMVert)], vec=(0, 0, tall))
        if round: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6], offset=round, segments=seg, profile=.5, affect='EDGES')
        return self._in(bm, colour, frame(at, turn))
    def make(self):
        me = bpy.data.meshes.new(self.name); self.bm.to_mesh(me)
        for m in self.mats: me.materials.append(paint(m))
        o = bpy.data.objects.new(self.name, me); bpy.context.collection.objects.link(o); return o

def frame(at, turn): return Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn[2]), 4, 'Z') @ Matrix.Rotation(math.radians(turn[1]), 4, 'Y') @ Matrix.Rotation(math.radians(turn[0]), 4, 'X')
def change(o, kind, **how):
    m = o.modifiers.new('m', kind)
    for k, v in how.items(): setattr(m, k, v)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me; return o
def join(o, *others):
    for x in others: change(o, 'BOOLEAN', operation='UNION', solver='EXACT', object=x); bpy.data.objects.remove(x)
    return o
def cut(o, *others):
    for x in others: change(o, 'BOOLEAN', operation='DIFFERENCE', solver='EXACT', object=x); bpy.data.objects.remove(x)
    return o
def rounded(w, d, r, n=8): return [(sx * (w / 2 - r) + r * math.cos(a), sy * (d / 2 - r) + r * math.sin(a)) for q, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))) for a in (math.pi / 2 * (q + k / n) for k in range(n + 1))]
def arc(at, a, b, r, n=8):
    """The rounded corner a path makes at `at` on its way from a to b."""
    at, a, b = V(at), V(a), V(b); u, w = (a - at).normalized(), (b - at).normalized(); half = u.angle(w) / 2; mid = at + (u + w).normalized() * (r / math.sin(half)); p, q = at + u * r / math.tan(half) - mid, at + w * r / math.tan(half) - mid
    t = math.atan2(p.x * q.y - p.y * q.x, p.dot(q)); return [mid + Matrix.Rotation(t * k / n, 2) @ p for k in range(n + 1)]
def ribbon(path, thick, bend):
    """A strip of even thickness along a path, with rounded bends and round ends."""
    line = [V(path[0])]
    for i in range(1, len(path) - 1): line += arc(path[i], path[i - 1], path[i + 1], bend)
    line.append(V(path[-1])); side = []
    for i, p in enumerate(line): d = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized(); side.append(V((-d.y, d.x)) * thick / 2)
    cap = lambda p, s, way: [p + Matrix.Rotation(way * math.pi * k / 8, 2) @ s for k in range(1, 8)]
    return [tuple(p) for p in [p + s for p, s in zip(line, side)] + cap(line[-1], side[-1], -1) + [p - s for p, s in zip(line, side)][::-1] + cap(line[0], -side[0], -1)]

# ---- The models ------------------------------------------------------------
def rover():
    """A six-wheeled Mars rover, 200 mm or so long. Its own design, in the style of the real ones."""
    p = Piece('rover')
    # Body: a warm box under a deck that sticks out a little, with panels and bolts.
    p.box('white', (104, 62, 27), (-6, 0, 69), 3, seg=3).box('grey', (112, 70, 4), (-6, 0, 84.5), 1.2).box('gold', (92, 63.6, 13), (-6, 0, 67), 1).box('gold', (105.6, 48, 13), (-6, 0, 67), 1).box('dark', (90, 52, 4), (-6, 0, 55.5), 1)
    for x in (-56, -36, -16, 4, 24, 44):
        for y in (-32, 32): p.rod('dark', (x, y, 86), (x, y, 87.4), 1.3, round=.3, n=12)
    p.box('white', (30, 24, 7), (-10, 14, 89), 1.2).box('dark', (22, 16, 1.6), (-10, 14, 93), .4).box('white', (20, 16, 10), (18, -20, 90), 1.2).box('copper', (14, 10, 2), (18, -20, 95.6), .5).rod('metal', (24, 18, 85), (24, 18, 91), 7).rod('gold', (24, 18, 90), (24, 18, 92.4), 5, round=.4)
    for y in (4, 8, 12): p.rod('metal', (6, -y, 87), (-42, -y, 87), .9, round=0, n=10)
    # Power pack hung off the back, with cooling fins.
    a, b = V((-62, 0, 70)), V((-94, 0, 84)); d = (b - a).normalized(); p.rod('dark', a - d * 6, b, 8.5, round=1.4).rod('metal', b - d, b + d * 2.5, 5.5, round=.8)
    for k in range(8):
        t = math.pi * k / 4 + math.pi / 8; q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4(); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((8, 1.3, 27, 1))); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.4, segments=1, affect='EDGES'); p._in(bm, 'grey', Matrix.Translation((a + b) / 2) @ q @ Matrix.Rotation(t, 4, 'Z') @ Matrix.Translation((11, 0, 1)))
    # Wheels on their rocking arms, the same either side.
    for s in (-1, 1):
        y = 52 * s; rock, bogie = V((4, 41 * s, 68)), V((-34, 43 * s, 50)); hubs = [V((70, y, 19.85)), V((-2, y, 19.85)), V((-68, y, 19.85))]
        p.rod('dark', (4, 28 * s, 68), (4, 46 * s, 68), 6.5, round=1.2).rod('dark', (-34, 38 * s, 50), (-34, 48 * s, 50), 5.5, round=1)
        knee = V((52, 43 * s, 58)); top = [h + V((0, -9 * s, 28)) for h in hubs]
        for u, w in ((rock, knee), (knee, top[0]), (rock, bogie), (bogie, V((-20, 43 * s, 44))), (V((-20, 43 * s, 44)), hubs[1] + V((0, -9 * s, 0))), (bogie, top[2])): p.rod('grey', u, w, 3.1, round=0, n=16).ball('grey', u, 3.6, 16).ball('grey', w, 3.6, 16)
        for i, h in enumerate(hubs):
            inner = h + V((0, -9 * s, 0))
            if i != 1: p.rod('dark', top[i] + V((0, 0, 4)), top[i] + V((0, 0, -9)), 5, round=1).rod('grey', top[i], inner, 2.6, round=0, n=16)
            p.rod('dark', inner + V((0, -3 * s, 0)), h + V((0, 2 * s, 0)), 5.2, round=1)
            W, R = 9, 18.6
            p.spin('metal', [(R - 2, -W), (R - .9, -W - .5), (R, -W + .3), (R + .3, 0), (R, W - .3), (R - .9, W + .5), (R - 2, W), (R - 1.7, 0)], h, (90, 0, 0), 60)
            for k in range(6):  # Springy spokes, bent the way it rolls.
                t = 2 * math.pi * k / 6; at = lambda r, u: h + V((r * math.cos(t + u), 0, r * math.sin(t + u))); pts = [at(4, 0), at(9, .28), at(14, .36), at(R - 1.2, .26)]
                for u, w in zip(pts, pts[1:]): p.rod('metal', u, w, 1.5, round=0, n=10).ball('metal', w, 1.5, 10)
            p.rod('gold', h + V((0, 1 * s, 0)), h + V((0, 5 * s, 0)), 4, round=.8)
            for k in range(24):  # Treads.
                for lean, off in ((14, -4.6), (-14, 4.6)): p._in(_bar(9.8, 1.5, 1.5), 'dark', Matrix.Translation(h) @ Matrix.Rotation(2 * math.pi * k / 24, 4, 'Y') @ Matrix.Translation((R + .5, off, 0)) @ Matrix.Rotation(math.radians(lean), 4, 'X'))
    # Mast with its camera head.
    p.rod('dark', (38, 20, 85), (38, 20, 92), 7, round=1.2).rod('white', (38, 20, 90), (38, 20, 134), 3.6, round=0).rod('grey', (38, 20, 106), (38, 20, 110), 4.8, round=.8).rod('dark', (38, 20, 131), (38, 20, 137), 5.2, round=1)
    p.box('white', (17, 33, 15), (39, 20, 144), 2, seg=3).rod('dark', (45, 20, 146), (50, 20, 146), 6, round=.8).rod('glass', (47, 20, 146), (50.7, 20, 146), 4.6, round=.5)
    for y in (8.5, 31.5): p.box('dark', (5, 6.4, 6.4), (47, y, 143), .7).rod('glass', (48, y, 143), (50.4, y, 143), 2.2, round=.4, n=16)
    # Dish and aerial.
    p.rod('dark', (-44, 20, 85), (-44, 20, 97), 3.4).ball('grey', (-44, 20, 98), 4.2); f = frame((-44, 20, 101), (18, -26, 0))
    p._in(_plate([(15 * math.cos(math.pi / 3 * k), 15 * math.sin(math.pi / 3 * k)) for k in range(6)], 3, .7), 'white', f)._in(_plate([(12 * math.cos(math.pi / 3 * k), 12 * math.sin(math.pi / 3 * k)) for k in range(6)], 1.2, .3), 'copper', f @ Matrix.Translation((0, 0, 2.4)))
    p.rod('grey', (-46, -22, 85), (-46, -22, 89), 6).rod('gold', (-46, -22, 88), (-46, -22, 106), 4.4, round=1)
    # Folded arm at the front, with its tools.
    s, e, w = V((52, -16, 66)), V((78, -20, 88)), V((96, -8, 60)); p.box('dark', (12, 16, 14), (48, -16, 66), 1.6).ball('dark', s + V((4, 0, 0)), 6).rod('white', s, e, 3.4, round=0).ball('dark', e, 5.6).rod('white', e, w, 3, round=0).ball('dark', w, 5)
    p.rod('metal', w + V((0, 0, 1)), w + V((0, 0, -9)), 6.5, round=1)
    for k, c in enumerate(('gold', 'white', 'dark', 'grey')): t = math.pi / 2 * k + .5; n = V((math.cos(t), math.sin(t), 0)); p.rod(c, w + V((0, 0, -5)) + n * 4, w + V((0, 0, -5)) + n * 12.5, 3.6, round=.8, n=20)
    p.rod('metal', w + V((0, 0, -8)), w + V((0, 0, -17)), 2, .7, round=0, n=16)
    for y in (18, 27): p.box('dark', (4, 5, 5), (47, y, 60), .6).rod('glass', (48, y, 60), (49.8, y, 60), 1.6, round=.3, n=12)
    p.make()
def _bar(l, w, t): bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((t, l, w, 1))); return bm
def _plate(outline, tall, round): t = Piece('t').slab('white', outline, tall, round=round); return t.bm

def stand():
    """A phone stand bent from one strip, leaning back 18 degrees, with room for the cable."""
    lean = math.radians(18); back = V((math.sin(lean), math.cos(lean))); out = V((-math.cos(lean), math.sin(lean))); seat = V((-2, 24)); wide = 72
    def strip(path, bend):  # Drawn from the side as (back, up), then pulled across.
        return Piece('stand').slab('blue', ribbon(path, 6, bend), wide, (-wide / 2, 0, 0), (90, 0, 90), 1.4, 3)
    hold = strip([seat + back * 92, seat, seat + out * 17, seat + out * 17 + back * 12], 5).make(); foot = strip([(62, 3), (-26, 3), tuple(seat + V((1, 0)))], 8).make(); join(hold, foot)
    # Rounded shoulders, a cable slot up the middle and a window that saves plastic.
    tall = lambda w, d, r, at, turn=(0, 0, 0): Piece('c').slab('blue', rounded(w, d, r), 60, at, turn, 0).make()
    big = Piece('c').slab('blue', rounded(400, 300, 5), 100, (0, 0, 0), (90, 0, 0), 0).make(); big.location = (0, 50, 163); keep = Piece('k').slab('blue', rounded(wide - .01, 200, 16), 140, (0, 0, 0), (90, 0, 0), 0).make(); keep.location = (0, 100, 115.5 - 100); cut(big, keep); cut(hold, big)
    cut(hold, tall(14, 34, 6.9, (0, -19, 12)), tall(34, 40, 9, (0, 40, 74), (90, 0, 0)), tall(40, 40, 10, (0, 26, -10)))

def lidded():
    """A box with a drop-in lid, 0.3 mm of room all round. The pattern is graphene."""
    def tub(name, colour, w, d, h, r, wall): o = Piece(name).slab(colour, rounded(w, d, r), h, round=.8, seg=3).make(); return cut(o, Piece('c').slab(colour, rounded(w - 2 * wall, d - 2 * wall, r - wall), h, (0, 0, wall), round=.6).make())
    def comb(w, h, a, line, colour='green'):  # Six-sided dents, clipped to a rounded window.
        q = Piece('comb'); dx, dy = a * math.sqrt(3), a * 1.5
        for j in range(-9, 10):
            for i in range(-12, 13):
                x, y = dx * (i + (j % 2) / 2), dy * j
                if abs(x) < w / 2 - a and abs(y) < h / 2 - a * .9: q.slab(colour, [((a - line) * math.sin(math.pi / 3 * k), (a - line) * math.cos(math.pi / 3 * k)) for k in range(6)][::-1], 4, (x, y, 0), round=0)
        return q.make()
    box = tub('box', 'green', 60, 40, 30, 5, 2.4)
    for z in (0, 180): c = comb(52, 25, 4.4, .55); c.matrix_world = frame((0, 0, 15), (90, 0, z)) @ Matrix.Translation((0, 0, 19.2)); cut(box, c)
    for z in (90, 270): c = comb(32, 25, 4.4, .55); c.matrix_world = frame((0, 0, 15), (90, 0, z)) @ Matrix.Translation((0, 0, 29.2)); cut(box, c)
    lid = Piece('lid').slab('yellow', rounded(60, 40, 5), 3, round=.8, seg=3).make(); lip = cut(Piece('l').slab('yellow', rounded(54.6, 34.6, 2.3), 6, (0, 0, 2), round=.5).make(), Piece('c').slab('yellow', rounded(50.6, 30.6, 1), 9, (0, 0, 3), round=0).make()); join(lid, lip)
    c = comb(52, 32, 4.4, .55, 'yellow'); c.matrix_world = Matrix.Translation((0, 0, -3.2)); cut(lid, c); box.location.x, lid.location.x = -34, 34

def hinge():
    """Prints in one go and still folds. The knuckles have 0.4 mm of air wherever they'd touch."""
    def leaf(name, colour, side):
        o = Piece(name).slab(colour, rounded(42, 30, 4), 4, (0, side * 20.4, 0), round=.7).make()
        for x in (-13, 0, 13): cut(o, Piece('c').spin(colour, [(0, -1), (1.9, -1), (1.9, 2), (4, 4.05), (4, 6), (0, 6)], (x, side * (23 if x else 28), 0), n=32).make())
        return o
    def knuckle(colour, x, long, side): return Piece('k').rod(colour, (x - long / 2, 0, 5), (x + long / 2, 0, 5), 5, round=.5, n=48).make(), Piece('w').box(colour, (long, 6, 4), (x, side * 4, 2), 0).make()
    a = leaf('leaf', 'blue', -1); join(a, *[o for x in (-13.6, 13.6) for o in knuckle('blue', x, 12.8, -1)], Piece('pin').rod('blue', (-15, 0, 5), (15, 0, 5), 2.5, round=0, n=48).make())
    b = leaf('other leaf', 'yellow', 1); join(b, *knuckle('yellow', 0, 13.6, 1)); cut(b, Piece('c').rod('yellow', (-7.2, 0, 5), (7.2, 0, 5), 2.9, round=0, n=48).make())

def gears():
    """Two gears that mesh, 12 and 20 teeth, and the plate they turn on. Same involute curve as `gear` in shapes.ts."""
    def teeth(n, m=2):
        pitch, base = m * n / 2, m * n / 2 * math.cos(math.pi / 9); root, tip = pitch - 1.25 * m, pitch + m; inv = lambda r: (lambda t: t - math.atan(t))(math.sqrt(max(0, (r / base) ** 2 - 1))); half = math.pi / (2 * n) - .1 / pitch + inv(pitch); low = max(base, root); out = []
        for i in range(n):
            mid = i * 2 * math.pi / n; side = [(r, max(.02 / pitch, half - inv(r))) for r in (low + (tip - low) * k / 7 for k in range(8))]; foot = [(root, side[0][1])] if root < low else []
            out += [(r * math.cos(mid + s * a), r * math.sin(mid + s * a)) for s, l in ((-1, foot + side), (1, (foot + side)[::-1])) for r, a in l]
        return out
    def wheel(name, colour, n, x):
        o = Piece(name).slab(colour, teeth(n), 8, round=.35, seg=1).make(); pitch = n
        ring = lambda z, h: Piece('c').spin(colour, [(7.4, z), (pitch - 5.4, z), (pitch - 5.4, z + h), (7.4, z + h)], (0, 0, 0)).make()
        if n > 14:
            cut(o, ring(6, 4))
            for k in range(5): t = 2 * math.pi * k / 5; at = 11; cut(o, Piece('c').rod(colour, (at * math.cos(t), at * math.sin(t), -1), (at * math.cos(t), at * math.sin(t), 9), 2.9, round=0, n=32).make())
        cut(o, Piece('c').spin(colour, [(0, -1), (5, -1), (4.3, .7), (4.3, 7.3), (5, 9), (0, 9)], (0, 0, 0), n=64).make()); o.location.x = x
    far = 32; plate = Piece('plate').slab('grey', rounded(far + 26, 26, 12.9, 16), 5, (0, 40, 0), round=1.2, seg=3).make()
    for x in (-far / 2, far / 2): join(plate, Piece('peg').spin('grey', [(0, 2), (5.6, 2), (5.6, 5.6), (4, 5.6), (4, 14.8), (3, 16), (0, 16)], (x, 40, 0), n=64).make())
    wheel('small gear', 'red', 12, -24); wheel('big gear', 'purple', 20, 18)

def nanobot():
    """The bot from Play, made by tools/blender/bot.py. Give its file in BOT. Comes out as one object that prints in one piece."""
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.environ['BOT']); bpy.context.view_layer.update(); new = [o for o in bpy.data.objects if o not in before]; whole = bmesh.new(); mats = []
    for o in new:
        me = o.data.copy(); me.transform(Matrix.Rotation(-math.pi / 2, 4, 'X') @ o.matrix_world)  # It was saved with Z up, which these files don't expect.
        # A printer can't make parts that float, so the aerial gets a bit longer and the rams beside the shins move across to touch them.
        c = sum((v.co for v in me.vertices), V()) / len(me.vertices); size = sorted(max(v.co[k] for v in me.vertices) - min(v.co[k] for v in me.vertices) for k in range(3)); ram = size[1] < 2.1 and 13 < size[2] < 15
        if ram: me.transform(Matrix.Translation(V((c.x, c.y, 0)).normalized() * 2.2))
        elif len(me.polygons) <= 36: me.transform(Matrix.Translation(c) @ Matrix.Scale(1.15, 4) @ Matrix.Translation(-c))
        m = o.data.materials[0]
        if m not in mats: mats.append(m)
        for f in me.polygons: f.material_index = mats.index(m)
        whole.from_mesh(me)
    for o in new: bpy.data.objects.remove(o)
    me = bpy.data.meshes.new('nanobot'); whole.to_mesh(me)
    for m in mats: me.materials.append(m)
    bpy.context.collection.objects.link(bpy.data.objects.new('nanobot', me))

MODELS = {'nanobot': nanobot, 'rover': rover, 'stand': stand, 'box': lidded, 'hinge': hinge, 'gears': gears}
if __name__ == '__main__':
    for name in sys.argv[1:] or [m for m in MODELS if m != 'nanobot' or 'BOT' in os.environ]:
        bpy.ops.wm.read_factory_settings(use_empty=True); MODELS[name](); bpy.context.view_layer.update()
        for o in bpy.data.objects: o.data.transform(Matrix.Scale(.001, 4) @ o.matrix_world); o.matrix_world = Matrix()
        # No shading data: the app works that out, and it makes the file a lot smaller.
        bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), export_format='GLB', export_normals=False, export_texcoords=False, export_animations=False)
