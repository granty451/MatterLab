"""The suit: an original design, drawn plate by plate on the person in person.py. Run build.py to make the app's files."""
import sys
import numpy as np, shapely
from shapely.geometry import LineString, Point, Polygon
import person
from frame import GAP, Dome, Limb, Wrap, bump, lump, region, unit
from plates import bolt, closed, groove, plate, raised, ridge, soft, volume

B = person.Body(); TIGHTS = person.bodysuit(); P = B.points.copy(); CLOTH = person.relax(P, TIGHTS, 8)
P[np.unique(TIGHTS)] = CLOTH[np.unique(TIGHTS)]; A = B.at; own = B.weights[TIGHTS].mean(1)
def skin(*names): return TIGHTS[own[:, [i for i, n in enumerate(B.names) if n.startswith(names) and not n.endswith('.R')]].sum(1) > .3]

torso = Limb('torso', (0, 880, 8), (0, 1520, 8), P, TIGHTS[own[:, [i for i, n in enumerate(B.names) if n.startswith(('spine', 'pelvis', 'breast', 'root', 'clavicle', 'neck'))]].sum(1) > .5], above=40)
def trunk(*more): return TIGHTS[own[:, [i for i, n in enumerate(B.names) if n.startswith(('spine', 'pelvis', 'breast', 'root', 'clavicle', 'neck', *more))]].sum(1) > .5]
upper = Limb('torso', (0, 880, 8), (0, 1520, 8), P, trunk('shoulder', 'upperarm01'), above=40); lower = Limb('torso', (0, 880, 8), (0, 1520, 8), P, trunk('upperleg01'), below=30, above=0)
arm = Limb('arm', A['lowerarm01.L.head'], A['upperarm01.L.head'], P, skin('upperarm', 'shoulder', 'lowerarm'), above=30, below=30)
fore = Limb('forearm', A['wrist.L.head'], A['lowerarm01.L.head'], P, skin('lowerarm', 'upperarm02', 'wrist'), above=20)
hip = A['upperleg01.L.head']; thigh = Limb('thigh', A['lowerleg01.L.head'], hip, P, skin('upperleg', 'lowerleg'), above=10, below=40)
shin = Limb('shin', A['foot.L.head'], A['lowerleg01.L.head'], P, skin('lowerleg', 'upperleg02', 'foot', 'toe'), above=40, below=86)
heel = P[np.unique(skin('foot', 'toe'))]; low = heel[heel[:, 1] < 90]; mid = np.array([(low[:, 0].min() + low[:, 0].max()) / 2, 42, 0])
toes = np.array([mid[0], 38, low[:, 2].max()]); back = np.array([mid[0], 42, low[:, 2].min()])
foot = Limb('foot', back, toes, P, skin('foot', 'toe', 'lowerleg02'), front=(0, 1, 0))  # 0 degrees is the top of the foot.

parts = []
class Head: name, o, y = 'head', np.zeros(3), np.array([0, 1.0, 0])
def add(piece, id, name, role, limb, surface, shape, thick=3, features=(), holes=(), grid=9, pair=None):
    pts, faces = plate(surface, shape, thick, features, holes, grid); v = volume(pts, faces)
    if v < 0: faces = faces[:, ::-1]
    assert closed(faces), f'{piece}-{id} has a hole'
    assert abs(v) > 50, f'{piece}-{id} is empty'
    old = next((p for p in parts if p['id'] == f'{piece}-{id}'), None)
    if old: old['faces'] = np.concatenate([old['faces'], faces + len(old['points'])]); old['points'] = np.concatenate([old['points'], pts])
    else: parts.append(dict(piece=piece, id=f'{piece}-{id}', name=name, role=role, limb=limb, pair=limb.name not in ('torso', 'head') if pair is None else pair, points=pts, faces=faces))
def lip(shape, inset=5, width=1.1, deep=.8): return groove(shape.buffer(-inset, join_style='mitre').boundary, width, deep)
def inner(shape, inset, up, slope=3): return raised(shape.buffer(-inset, join_style='mitre'), up, slope)
def vents(w, x, y, n, step, wide, tall, tilt=0, both=True):
    """A row of dark slots, sunk into the plate."""
    out = []
    for i in range(n):
        for s in ((1, -1) if both else (1,)):
            cx, cy = w.dot(x, y); cx += tilt * i; cy += i * step; q = [(s * (cx + a), cy + b) for a, b in ((-wide / 2, -tall / 2), (wide / 2, -tall / 2 + 2), (wide / 2, tall / 2 + 2), (-wide / 2, tall / 2))]; out.append(raised(soft(Polygon(q), .8), -1.7, .5))
    return out

# ---- Chest, back, stomach and belt ----
def torso_bulk(a, t): f, b = np.abs(a), np.abs(np.abs(a) - 180); return 15 * bump(f, t, 0, 52, 67, 12) + 5 * bump(f, t, 34, 22, 65, 8) + 10 * bump(b, t, 30, 40, 70, 13) + 4 * bump(f, t, 90, 40, 60, 14) + 7 * bump(f, t, 0, 24, 14, 9) + 6 * bump(b, t, 30, 30, 10, 9)
T = torso.form(bulk=torso_bulk, smooth=(4.5, 3)); front, rear = Wrap(torso, T), Wrap(torso, T, 180); front2, rear2 = (Wrap(upper, upper.form(9, smooth=(3, 1.6), wide=(5, 3)), a) for a in (0, 180)); seat = Wrap(lower, lower.form(bulk=torso_bulk, smooth=(3, 3)), 180); lamp = front.dot(0, 71.5)
disc = lambda r, n=32: Point(lamp).buffer(r, quad_segs=n // 4)
def lamp_hex(r): return Polygon([(lamp[0] + r * np.sin(np.radians(60 * i)), lamp[1] + r * np.cos(np.radians(60 * i))) for i in range(6)])
s = front.half([(0, 51.5), (12, 50), (26, 50.5), (44, 53), (62, 58.5), (66, 64), (58, 69), (53, 75), (50, 82), (48, 87.6), (34, 91), (20, 88.6), (12, 85.4), (0, 84)], 4)
pec = front.both([(8.5, 56), (22, 54), (40, 56.5), (54, 62), (50, 69), (45, 77), (40, 84), (24, 84), (18.5, 78), (15.5, 70), (10, 64)], 5)
add('chest', 'plate', 'Chest plate', 'main', torso, front, s, 3.2, [raised(pec, 6.5, 7), raised(front.both([(15, 60), (36, 60.5), (46, 63.5), (42, 71), (35, 78), (26, 76), (21, 71)], 4), 2.6, 4), lip(s, 4.5), raised(disc(48), 4.5, 3), raised(disc(40), -2.6, 1.6), groove(front.lines((9, 84), (12, 78.5), (0, 78.5)), 1.3, 1), *vents(front, 37, 58, 3, 6.5, 30, 3.4), bolt(*front.dot(38, 87.2)), bolt(*front.dot(-38, 87.2)), bolt(*front.dot(59, 63.3)), bolt(*front.dot(-59, 63.3)), groove(front.lines((0, 57), (5, 58), (8.5, 64), (13, 70)), 1.3, 1)], [disc(34), *front.slots(61.5, 60.4, tall=22)], 9)
add('chest', 'ring', 'Light ring', 'trim', torso, front, disc(33.2).difference(disc(25.2)), 5.4, [raised(disc(30.6).difference(disc(27.4)), 1.6, .8), *[raised(shapely.affinity.rotate(shapely.box(lamp[0] - 2, lamp[1] + 25, lamp[0] + 2, lamp[1] + 34), 45 * i + 22.5, origin=lamp), -1.8, .4) for i in range(8)]], (), 6)
add('chest', 'lamp', 'Light cover', 'light', torso, front, disc(24.6), 3, [raised(disc(22), 1.4, 2), raised(disc(13), 1.2, 1.5), groove(disc(17.5).boundary, .8, .7)], (), 6)
s = front2.half([(0, 85.6), (12, 87), (20, 90.2), (34, 92.8), (60, 94.6), (84, 95), (84, 99.6), (50, 99.6), (24, 98.4), (0, 96)], 2.5); add('chest', 'collar', 'Collar, front', 'trim', torso, front2, s, 2.8, [inner(s, 4, 2, 2), groove(front2.lines((0, 91.4), (24, 95.6), (84, 97)), 1.2, 1)], (), 6)
s = rear2.half([(0, 95), (30, 94.8), (60, 94.6), (94, 95), (94, 99.6), (50, 100.4), (0, 100.4)], 2.5); add('back', 'collar', 'Collar, back', 'trim', torso, rear2, s, 2.8, [inner(s, 4, 2, 2), groove(rear2.lines((0, 97.8), (94, 97)), 1.2, 1)], (), 6)
for z in (1, -1):
    f = lambda q, r=3: front2.any([(z * a, b) for a, b in q], r); s = f([(51, 88.4), (62, 88), (78, 90.6), (86, 94), (62, 93.8), (37, 92), (47, 90)]); add('chest', 'yoke', 'Shoulder yokes, front', 'main', torso, front2, s, 3, [inner(s, 6, 2.6, 3), lip(s, 3.2)], (), 7)
    f = lambda q, r=3: rear2.any([(z * a, b) for a, b in q], r); s = f([(46, 91.6), (52, 88), (64, 88), (78, 90.6), (86, 94), (62, 93.8), (30, 94.2)]); add('back', 'yoke', 'Shoulder yokes, back', 'main', torso, rear2, s, 3, [inner(s, 6, 2.6, 3), lip(s, 3.2)], (), 7)
    f = lambda q, r=3: front.any([(z * a, b) for a, b in q], r); s = f([(68, 53.4), (88, 54), (104, 54.4), (102, 61), (88, 62.4), (72, 61), (70, 57)]); add('chest', 'ribs', 'Side ribs', 'trim', torso, front, s, 3, [raised(f([(75, y), (100, y + 1), (99, y + 3), (76, y + 2.4)], 1), 2.6, 1.6) for y in (55.4, 58.4)], (), 8)
for i in range(2): y = 99.9 + i * 2.7; s = front2.half([(0, y), (178, y + .6), (178, y + 3), (0, y + 2.4)], 1); add('chest', 'neck', 'Neck rings', 'dark', torso, front2, s, 2.6, [raised(front2.half([(0, y + .7), (174, y + 1.2), (174, y + 2.4), (0, y + 1.7)], .6), 1.6, 1.2)], (), 8)
for i, (lo, hi, role) in enumerate([(42.4, 49.6, 'trim'), (34.4, 41.8, 'main'), (26.4, 33.8, 'trim')]):
    m = (hi - lo); s = front.half([(0, lo + .6), (4, lo), (24, lo + .4), (33, lo + 1.6), (36, hi + .4), (22, hi), (4, hi - .3), (0, hi + .3)], 2.5); pad = front.both([(3, lo + 1.3), (22, lo + 1.5), (28, lo + 2.6), (30, hi - 1.1), (21, hi - 1.4), (3, hi - 1.5)], 3)
    add('belly', f'band{i + 1}', f'Stomach plate {i + 1}', role, torso, front, s, 3, [raised(pad, 3.6, 4), groove(front.line((0, lo - 1), (0, hi + 1)), 1.6, 1.2), groove(front.lines((9, (lo + hi) / 2), (21, (lo + hi) / 2 + .3)), 1.1, .9)], front.slots(32.6, (lo + hi) / 2 + 1, tall=22, wide=4), 9)
    for z in (1, -1):
        w = Wrap(torso, T, 0); q = [(z * a, b) for a, b in [(36.5, lo + 1.8), (56, lo + 4.4), (80, lo + 5.6), (82, hi + 4.8), (58, hi + 3.8), (39.5, hi + .8)]]; s = w.any(q, 2.5)
        add('belly', f'side{i + 1}', f'Side plate {i + 1}', 'main' if role == 'trim' else 'trim', torso, w, s, 2.8, [inner(s, 6, 2.4, 3), raised(w.any([(z * 60, lo + 7), (z * 74, lo + 7.8), (z * 74, lo + 8.8), (z * 60, lo + 8)], .6), -1.6, .5)], w.slots(76.5, (lo + hi) / 2 + 5, tall=22, wide=4)[0 if z > 0 else 1:][:1], 9)
s = front.half([(0, 1.5), (8, 3), (15, 8), (24, 12.8), (44, 16.2), (84, 17.6), (84, 25), (40, 25), (0, 25.6)], 3)
add('belt', 'front', 'Belt front', 'main', torso, front, s, 3, [raised(front.half([(0, 5), (6.5, 6.5), (13, 12), (17, 17), (13, 22), (0, 22.6)], 3), 4.5, 4), raised(front.half([(0, 10), (6, 12), (9, 16.5), (6, 20), (0, 20.4)], 2), 1.8, 2), raised(front.both([(26, 16.4), (46, 18.4), (76, 19.4), (76, 23.4), (46, 23.2), (26, 23.2)], 2), 5, 3), *vents(front, 52, 21.3, 1, 0, 30, 5), lip(s, 4)], front.slots(80.5, 21.4, tall=26, wide=4), 9)
s = rear.half([(0, 5), (14, 6.5), (34, 11), (60, 15), (84, 17.6), (84, 25), (40, 25), (0, 25.4)], 3)
add('belt', 'back', 'Belt back', 'main', torso, rear, s, 3, [raised(rear.both([(9, 9), (22, 10.5), (44, 15.5), (44, 18), (9, 17.6)], 3), 3.5, 4), raised(rear.both([(9, 19.4), (44, 19.6), (76, 19.8), (76, 23.4), (9, 23.6)], 2), 5, 3), raised(rear.half([(0, 8), (5, 9), (5, 24), (0, 24)], 2), 3, 2), lip(s, 4)], rear.slots(80.5, 21.4, tall=26, wide=4), 9)
s = rear.both([(8, 53), (30, 50.5), (52, 52.5), (72, 58.5), (72, 64), (62, 69), (55, 76), (49, 84), (43, 90), (24, 93.4), (8, 93.6)], 4)
for z in (1, -1):
    s = rear.any([(z * a, b) for a, b in [(7, 53), (30, 50.5), (52, 52.5), (72, 58.5), (72, 64), (62, 69), (55, 76), (49, 84), (43, 90), (24, 93.4), (7, 93.6)]], 4); f = lambda q, r=4: rear.any([(z * a, b) for a, b in q], r)
    add('back', 'left' if z < 0 else 'right', f"Back, {'left' if z < 0 else 'right'} side", 'main', torso, rear, s, 3.2, [raised(f([(12, 58), (34, 56), (58, 61), (52, 70), (42, 80), (28, 88), (12, 88)]), 6, 7), raised(f([(17, 66), (34, 62), (46, 66), (36, 76), (24, 83), (17, 82)]), 2.6, 4), lip(s, 4.5), *[raised(f([(20 + i * 1.6, 68 + i * 3), (36 - i * 2.6, 66 + i * 3), (36 - i * 2.6, 67 + i * 3), (20 + i * 1.6, 69 + i * 3)], .5), -1.8, .5) for i in range(4)], bolt(*rear.dot(z * 36, 87)), bolt(*rear.dot(z * 65, 62.5))], [f([(66.4, 60.6), (68.2, 60.8), (68.2, 64), (66.4, 63.8)], .8)], 9)
for i in range(11):
    y = 26.6 + i * 6.05; w = 5.6 if y > 52 else 8; s = rear.half([(0, y + .9), (w * .6, y), (w, y + 1.6), (w * .92, y + 4.6), (w * .5, y + 5.4), (0, y + 6)], 1.6); add('back', 'spine', 'Spine', 'dark', torso, rear, s, 3.4, [raised(rear.half([(0, y + 1.9), (w * .5, y + 1.5), (w * .5, y + 4), (0, y + 4.8)], 1), 3.2, 2)], (), 8)
for i, (lo, hi) in enumerate([(26.6, 38.4), (39.2, 50)]):
    for z in (1, -1):
        s = rear.any([(z * a, b) for a, b in [(10, lo), (40, lo + .4), (70, lo + 4), (74, hi + 2.4 + i * 1.6), (50, hi + (0 if i else 1.2)), (28, hi - .4), (10, hi)]], 3); add('back', f'lower{i + 1}', f'Lower back plates {i + 1}', 'trim' if i else 'main', torso, rear, s, 3, [raised(rear.any([(z * a, b) for a, b in [(14, lo + 2), (38, lo + 2.4), (60, lo + 5), (62, hi), (48, hi - 1.6), (14, hi - 2)]], 3), 3, 4), lip(s, 3.6)], rear.slots(68.5, (lo + hi) / 2 + 3.4, tall=22, wide=4)[0 if z > 0 else 1:][:1], 9)

for z in (1, -1):
    f = lambda q, r=3: seat.any([(z * a, b) for a, b in q], r); s = f([(5, -1), (22, 1), (50, 4), (76, 9), (82, 16.4), (60, 13.8), (34, 9.8), (16, 5.4), (5, 3.6)]); add('belt', 'seat', 'Seat plates', 'trim', torso, seat, s, 2.8, [inner(s, 6, 2.4, 3)], (), 8)

# ---- Shoulders and arms, drawn on the wearer's left ----
Af = arm.form(smooth=(5, 4), bulk=lambda a, t: 5 * bump(np.abs(a - 90), t, 0, 60, 52, 26)); out, ins, tri = Wrap(arm, Af, 90), Wrap(arm, Af, -90), Wrap(arm, Af, 180)
s = out.half([(0, 13), (30, 15), (66, 21), (84, 24), (84, 62), (50, 74), (0, 78)], 4); add('arm', 'outer', 'Upper arm, outside', 'trim', arm, out, s, 3, [raised(out.half([(0, 20), (28, 22), (58, 30), (62, 52), (34, 64), (0, 67)], 4), 3.4, 5), raised(out.half([(0, 27), (16, 29), (26, 38), (18, 54), (0, 57)], 3), 2, 3), lip(s, 4), *vents(out, 43, 36, 3, 7, 16, 3)], out.slots(77.5, 44), 8)
s = ins.half([(0, 22), (50, 21), (84, 22), (84, 60), (50, 52), (0, 44)], 4); add('arm', 'inner', 'Upper arm, inside', 'main', arm, ins, s, 2.8, [inner(s, 8, 2, 4)], ins.slots(77.5, 41), 8)
s = out.half([(0, 1), (40, 2), (78, 4), (78, 17), (60, 15), (30, 11), (0, 9.5)], 2.5); add('arm', 'band', 'Elbow band', 'main', arm, out, s, 2.6, [inner(s, 3.6, 1.6, 2)], out.slots(73, 10.6, tall=20, wide=4), 8)
eb = arm.o + np.array([0, 4, -1.]); add('arm', 'elbow', 'Elbow cap', 'main', arm, Dome(eb, lump(52, 58, 60), (.25, 0, -1), 52), soft(Polygon([(-24, 44), (24, 44), (43, 12), (36, -22), (0, -44), (-36, -22), (-43, 12)]), 5), 2.8, [raised(soft(Polygon([(-14, 28), (14, 28), (25, 8), (18, -14), (0, -26), (-18, -14), (-25, 8)]), 3), 4, 4)], [soft(shapely.box(z * 35 - 2, -4, z * 35 + 2, 18), 1) for z in (1, -1)], 7)
top = arm.o + arm.y * (arm.length - 14) + np.array([-12, 6, -3.]); cap = Dome(top, lump(100, 96, 98, 2.5), (1, .95, 0), 96)
s = cap.half([(0, 92), (50, 88), (100, 62), (122, 14), (116, -30), (72, -62), (0, -74)], 7); add('shoulder', 'cap', 'Shoulder cap', 'main', arm, cap, s, 3.2, [raised(cap.half([(0, 70), (38, 66), (74, 42), (88, 8), (80, -24), (48, -46), (0, -54)], 6), 6, 8), raised(cap.half([(0, 44), (22, 40), (44, 16), (40, -10), (0, -30)], 4), 2.4, 3), lip(s, 5), groove(shapely.union_all([LineString([(z * a, b) for a, b in [(48, 72), (64, 24), (60, -8), (82, -40)]]) for z in (1, -1)]), 1.3, 1), bolt(97, 30), bolt(-97, 30)], cap.slots(106, 0, tall=26, wide=5), 9)
Of = arm.form(bulk=lambda a, t: 9 + 5 * np.clip((t - 70) / 30, 0, 1), smooth=(6, 4)); of = Wrap(arm, Of, 90)
for i, role in enumerate(('trim', 'main')): y = 87 - i * 11; s = of.half([(0, y - 2), (30, y - 1), (62, y + 3), (76, y + 6), (76, y + 13), (40, y + 12), (0, y + 11)], 3); add('shoulder', f'fold{i + 1}', f'Shoulder fold {i + 1}', role, arm, of, s, 2.8, [inner(s, 6, 2, 3), lip(s, 3.2)], (), 8)
def fore_bulk(a, t): return 8 * bump(np.abs(a - 90), t, 0, 70, 62, 30) + 5 * bump(np.abs(a + 90), t, 0, 70, 70, 26) + 5 * np.clip((t - 60) / 40, 0, 1) + 3
Ff = fore.form(bulk=fore_bulk, smooth=(5, 4)); fo, fi = Wrap(fore, Ff, 90), Wrap(fore, Ff, -90)
s = fo.half([(0, 13), (30, 14), (84, 18), (84, 74), (62, 82), (36, 96), (16, 102), (0, 103)], 4)
add('forearm', 'outer', 'Forearm, outside', 'main', fore, fo, s, 3.2, [raised(fo.half([(0, 20), (22, 22), (44, 44), (46, 68), (28, 88), (0, 95)], 4), 6, 6), raised(fo.half([(0, 30), (12, 32), (26, 50), (26, 66), (14, 78), (0, 81)], 3), 2.6, 3), lip(s, 4), raised(fo.half([(0, 38), (6, 39), (9, 50), (6, 62), (0, 63)], 2), -2.2, 1), *vents(fo, 60, 40, 4, 8, 14, 3.4), groove(fo.lines((44, 44), (72, 36), (84, 36)), 1.2, 1), bolt(*fo.dot(66, 72)), bolt(*fo.dot(-66, 72))], fo.slots(78, 28, 58), 8)
s = fi.half([(0, 15), (40, 15), (84, 18), (84, 74), (50, 80), (0, 72)], 4); add('forearm', 'inner', 'Forearm, inside', 'trim', fore, fi, s, 3, [raised(fi.half([(0, 22), (30, 23), (48, 40), (48, 62), (28, 70), (0, 64)], 4), 3, 4), raised(fi.half([(0, 32), (14, 34), (20, 46), (12, 56), (0, 56)], 2), -1.8, 1), lip(s, 4)], fi.slots(78, 28, 58), 8)
for f, n in ((fo, 'outer'), (fi, 'inner')): s = f.half([(0, -2), (40, -1), (84, 0), (84, 13), (40, 11.4), (0, 10.4)], 2.5); add('forearm', 'cuff', 'Wrist cuffs', 'trim' if n == 'outer' else 'trim', fore, f, s, 3, [raised(f.half([(0, 2.4), (76, 3.4), (76, 9), (0, 7.4)], 1.5), 2.4, 1.6)], (), 7)

# ---- Hands ----
hand_faces = B.faces[(B.faces.max(1) < 13380) & (B.weights[B.faces].mean(1)[:, [i for i, n in enumerate(B.names) if n.endswith('.L') and n.startswith(('wrist', 'metacarpal', 'finger', 'lowerarm02'))]].sum(1) > .5)]
wrist, knuckle = A['wrist.L.head'], (A['finger3-1.L.head'] + A['finger4-1.L.head']) / 2; across = unit(A['finger2-1.L.head'] - A['finger5-1.L.head']); outside = unit(np.cross(wrist - knuckle, across)); outside *= np.sign(outside[0])
palm_faces = hand_faces[B.weights[hand_faces].mean(1)[:, [i for i, n in enumerate(B.names) if n.startswith('finger1')]].sum(1) < .4]
hand = Limb('hand', knuckle - (wrist - knuckle) * .12, wrist, B.points, palm_faces, front=np.cross(outside, unit(wrist - knuckle)), above=0)
if hand.x @ outside < 0: raise SystemExit('the hand is inside out')
Hf = hand.form(3.5, smooth=(2, 2), wide=(3, 3)); ho, hp = Wrap(hand, Hf, 90), Wrap(hand, Hf, -90)
s = ho.half([(0, 20), (30, 21), (46, 26), (44, 60), (34, 86), (0, 92)], 3); add('hand', 'back', 'Back of hand', 'main', hand, ho, s, 2.8, [raised(ho.half([(0, 30), (20, 32), (30, 42), (24, 68), (0, 76)], 3), 3.2, 3), raised(ho.half([(0, 38), (9, 40), (14, 50), (8, 62), (0, 63)], 2), 1.4, 1.6), lip(s, 3, .9, .7)], ho.slots(39.5, 52, tall=20, wide=3.4), 6)
s = ho.half([(0, 4), (30, 4.5), (50, 8), (50, 19), (30, 18.4), (0, 18)], 2); add('hand', 'knuckle', 'Knuckle guard', 'trim', hand, ho, s, 2.8, [raised(shapely.union_all([soft(ho.any([(x - 8, 7), (x + 8, 7), (x + 7, 16), (x - 7, 16)]), 2) for x in (-37, -12.5, 12.5, 37)]), 3, 2.4)], (), 5)
pc = hp.dot(0, 47); ring = lambda r: Point(pc).buffer(r, quad_segs=6)
add('hand', 'palm', 'Palm light ring', 'trim', hand, hp, ring(21).difference(ring(14.2)), 2.6, [raised(ring(19).difference(ring(16)), 1.4, .8)], (), 5); add('hand', 'glow', 'Palm light', 'light', hand, hp, ring(13.7), 2, [raised(ring(11), 1.2, 1.4)], (), 5)
for n in range(1, 6):
    for k in range(1, 4):
        if n == 1 and k == 1: continue
        lo, hi = A[f'finger{n}-{k}.L.tail'], A[f'finger{n}-{k}.L.head']; side = outside if n > 1 else unit(np.cross(hi - lo, A['wrist.L.head'] - A['finger5-1.L.head'])); side = side * np.sign(side @ outside) if abs(side @ outside) > .15 else side
        only = B.faces[(B.faces.max(1) < 13380) & (B.weights[B.faces].mean(1)[:, [i for i, m in enumerate(B.names) if m.startswith(f'finger{n}-') and m.endswith('.L')]].sum(1) > .5)]
        seg = Limb('hand', lo, hi, B.points, only, front=side); tip = k == 3; w = Wrap(seg, seg.form(1.6, smooth=(3, 1.5), wide=(3, 3)), 0)
        s = w.half([(0, -4 if tip else 6), (50, -2 if tip else 8), (82, 14), (82, 80), (50, 90), (0, 94)], 1.6); add('hand', 'fingers', 'Finger plates', 'trim' if k == 2 else 'main', hand, w, s, 1.7, [raised(w.half([(0, 18), (38, 22), (46, 50), (34, 78), (0, 82)], 1.6), 1.3, 1.6)], (), 4.5)

# ---- Legs ----
def thigh_bulk(a, t): return 7 * bump(a, t, 15, 60, 56, 26) + 5 * bump(a, t, 95, 40, 62, 24)
Lf = thigh.form(bulk=thigh_bulk, smooth=(5, 4.5)); tf, tb, to = Wrap(thigh, Lf, 14), Wrap(thigh, Lf, 194), Wrap(thigh, Lf, 95)
s = tf.any([(0, 14), (28, 16), (54, 20), (60, 30), (60, 82), (52, 97), (26, 91), (-14, 74), (-62, 58), (-82, 52), (-82, 20), (-40, 17)], 5)
add('thigh', 'front', 'Thigh, front', 'trim', thigh, tf, s, 3.2, [raised(tf.any([(0, 21), (24, 23), (42, 32), (46, 72), (36, 84), (6, 72), (-30, 58), (-44, 46), (-40, 30), (-22, 23)], 5), 5.5, 7), raised(tf.any([(2, 30), (18, 32), (28, 44), (22, 60), (4, 58), (-18, 50), (-22, 40), (-12, 32)], 4), 2.4, 4), groove(tf.line((6, 26), (8, 44), (12, 70)), 1.3, 1), lip(s, 4.5), *vents(tf, -52, 36, 3, 9, 14, 3.4, both=False)], [tf.slots(76, 37)[1]], 10)
s = to.any([(-20, 22), (0, 16), (34, 16), (50, 24), (50, 74), (30, 92), (4, 101), (-18, 95), (-20, 40)], 5)
add('thigh', 'side', 'Thigh, outside', 'main', thigh, to, s, 3.2, [raised(to.any([(-10, 28), (6, 23), (28, 24), (38, 34), (38, 68), (20, 84), (-8, 86)], 4), 5, 5), raised(to.any([(0, 36), (14, 33), (24, 40), (22, 54), (8, 62), (0, 58)], 3), -2.4, 1.4), *[raised(to.any([(3, y), (20, y + .4), (20, y + 2.2), (3, y + 1.8)], .8), 2, .8) for y in (39, 44, 49, 54)], lip(s, 4)], (), 10)
s = tb.any([(-46, 24), (-20, 18), (40, 17), (84, 20), (84, 52), (50, 62), (0, 72), (-46, 80)], 5); add('thigh', 'back', 'Thigh, back', 'main', thigh, tb, s, 3, [raised(tb.any([(-34, 30), (-14, 25), (34, 25), (54, 32), (50, 50), (0, 62), (-34, 68)], 4), 3.4, 5), lip(s, 4.5), groove(tb.line((10, 26), (6, 52)), 1.3, 1)], [tb.slots(76, 36)[0]], 10)
kn = thigh.o + np.array([0, 2, 16.]); ky = lump(76, 112, 84)
d = Dome(kn, ky, (.06, 0, 1), 72); s = d.half([(0, 70), (36, 66), (68, 34), (76, -4), (52, -44), (0, -60)], 6); add('knee', 'cap', 'Knee cap', 'main', thigh, d, s, 3.2, [raised(d.half([(0, 50), (24, 46), (48, 22), (50, -4), (32, -32), (0, -46)], 5), 6, 6), raised(d.half([(0, 28), (14, 24), (27, 4), (0, -24)], 3), 2.4, 3), lip(s, 4.5), bolt(60, 18), bolt(-60, 18)], d.slots(66, -6, tall=20, wide=4), 8)
def shin_bulk(a, t): return 5 + 8 * bump(a, t, 0, 45, 66, 34) + 5 * bump(np.abs(np.abs(a) - 180), t, 0, 60, 66, 22) + 4 * np.clip((22 - t) / 22, 0, 1)
Sf = shin.form(bulk=shin_bulk, smooth=(5, 4)); sf, sb = Wrap(shin, Sf, 4), Wrap(shin, Sf, 184)
s = Wrap(thigh, Lf, 4).half([(0, 6), (30, 5), (56, 2), (66, 4), (66, 13), (40, 12.6), (0, 12)], 3); add('knee', 'above', 'Knee fold, above', 'main', thigh, Wrap(thigh, Lf, 4), s, 2.8, [inner(s, 5, 2, 3)], (), 8)
s = sf.half([(0, 87), (32, 89.6), (60, 82), (72, 82), (72, 89), (54, 94), (32, 97), (0, 95)], 3); add('knee', 'below', 'Knee fold, below', 'trim', shin, sf, s, 2.8, [inner(s, 5, 2, 3)], (), 8)
s = sf.half([(0, 14), (26, 16), (66, 20), (84, 26), (84, 72), (60, 80), (36, 88), (0, 82)], 5)
add('shin', 'front', 'Shin, front', 'main', shin, sf, s, 3.2, [raised(sf.half([(0, 20), (16, 22), (32, 40), (38, 66), (26, 78), (0, 74)], 5), 6, 7), ridge(sf.line((0, 21), (0, 73)), 2.6, 9), groove(sf.lines((9, 27), (17, 44), (19, 64), (12, 71)), 1.3, 1), lip(s, 4.5), raised(sf.both([(44, 34), (62, 34), (62, 62), (50, 66)], 3), 3.4, 3), *vents(sf, 54, 42, 4, 11, 16, 3.4), bolt(*sf.dot(54, 73)), bolt(*sf.dot(-54, 73))], sf.slots(78.5, 34, 66), 10)
for z in (1, -1):
    f = lambda q, r=4: sb.any([(z * a, b) for a, b in q], r); s = f([(1.2, 24), (40, 21), (92, 26), (92, 72), (60, 80), (24, 85), (1.2, 82)]); add('shin', 'calf', 'Calf plates', 'trim', shin, sb, s, 3, [raised(f([(10, 34), (36, 32), (62, 42), (66, 62), (44, 74), (10, 76)]), 4.5, 5), *[raised(f([(18, y), (46, y + 2), (46, y + 3.4), (18, y + 1.4)], .8), -2, .6) for y in (46, 51, 56, 61)], lip(s, 4)], [f([(83, 32), (86, 32), (86, 39), (83, 39)], .8), f([(83, 60), (86, 60), (86, 67), (83, 67)], .8)], 10)

# ---- Boots. They fit over a thin shoe, and are drawn round the foot from the top. ----
floor = -24; hull = shapely.convex_hull(shapely.multipoints(low[:, [2, 0]])); sole = soft(hull.buffer(15), 8); zlo, _, zhi, _ = sole.bounds; ball = zhi - 74; sx = mid[0]
ground = lambda p, h: np.c_[p[:, 1], floor + 18 - h, p[:, 0]]
add('boot', 'sole', 'Sole', 'dark', foot, ground, sole, 12, [raised(sole.buffer(-7), 2, 1.5), *[raised(shapely.box(z, -200, z + 11, 400).intersection(sole.buffer(-12)), 4, 1.5) for z in np.arange(zlo + 18, zhi - 20, 24)]], (), 12)
over = Dome((sx, 12, ball), lump(56, 47, 90, 2.9, front=zhi - ball - 2), (0, .45, 1), 74); s = soft(region(over, lambda p: np.maximum(-18 - p[:, 1], 8 - p[:, 2] - .25 * p[:, 1])), 3)
add('boot', 'toe', 'Toe cap', 'main', foot, over, s, 3, [raised(over.half([(0, 60), (30, 56), (40, 30), (26, -8), (0, -14)], 5).intersection(s.buffer(-7)), 4, 4), lip(s, 4)], (), 8)
Bf = foot.form(6, bulk=lambda a, t: 8 + 4 * bump(np.abs(a), t, 80, 40, 60, 40), smooth=(5, 4)); bt = Wrap(foot, Bf, 0)
s = bt.half([(0, 50), (40, 44), (84, 36), (104, 38), (104, 70), (60, 69), (0, 72)], 3); add('boot', 'middle', 'Boot top', 'trim', foot, bt, s, 3, [raised(bt.half([(0, 55), (40, 50), (62, 48), (62, 62), (0, 66)], 3), 3.4, 3), lip(s, 3.6), *vents(bt, 82, 46, 3, 9, 16, 3.4)], bt.slots(98, 54, tall=22, wide=4), 8)
Uf = shin.form(GAP, bulk=lambda a, t: 5 + 5 * np.clip((12 - t) / 20, 0, 1), smooth=(5, 3)); uw = Wrap(shin, Uf, 180); uf = Wrap(shin, Uf, 0)
s = uf.half([(0, 3), (30, 0), (64, 2), (76, 8), (76, 12), (40, 13), (0, 13.5)], 3); add('boot', 'cuff', 'Ankle, front', 'main', shin, uf, s, 3, [inner(s, 7, 2.6, 3), lip(s, 3.4)], (), 8)
s = uw.half([(0, -20), (60, -20), (74, -12), (46, 0), (24, 14), (0, 18)], 4); add('boot', 'heel', 'Heel', 'trim', shin, uw, s, 3, [raised(uw.half([(0, -14), (40, -13), (46, -8), (22, 2), (10, 11), (0, 12)], 3), 4, 4), lip(s, 3.6)], (), 8)
for z, n in ((1, 'outside'), (-1, 'inside')):
    w = Wrap(shin, Uf, 180 - z * 84); s = w.any([(z * a, b) for a, b in [(-56, 16), (-36, 2), (-8, -11), (22, -9), (48, 3), (84, 10), (84, 18), (0, 19), (-56, 20)]], 3); add('boot', n, f'Ankle, {n}', 'main', shin, w, s, 3, [raised(w.any([(z * a, b) for a, b in [(-40, 13), (-26, 4), (-4, -5), (16, -4), (40, 7), (66, 13), (0, 15)]], 3), 3.4, 3), lip(s, 3.6), bolt(*w.dot(0, 5), 5)], (), 7)

# ---- Helmet. The middle of the drawing is the middle of the head. ----
skull = B.points[np.unique(B.faces[(B.faces.max(1) < 13380) & (B.weights[B.faces].mean(1)[:, B.names.index('head')] > .3)])]; top_y = skull[:, 1].max(); C = np.array([0, top_y - 108, (skull[:, 2].max() + skull[:, 2].min()) / 2 - 2]); HEAD = 1
def helm(p):
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; top, W, F, K = 122, 95, 123, 120; up = np.clip(y / top, 0, 1); v = np.maximum(-y, 0) / 130
    cap = np.clip(1 - up ** 2.3, 1e-9, 1) ** (1 / 2.3); w = W * cap * (1 - .4 * v ** 1.7); d = np.where(z > 0, F * cap * (1 - .1 * v ** 2), K * cap * (1 - .3 * v ** 1.6)); f = (x / w) ** 2.4 + (np.abs(z) / d) ** 2.4 - 1
    # Flat planes over the cheeks and temples give the face hard edges.
    planes = np.maximum.reduce([(x * .8 + z * .62 + y * .10) / 113 - 1, (x * .93 + y * .37) / 104 - 1, (z * .86 - y * .50) / 128 - 1])
    return np.where(y >= top, 1, np.maximum(f, planes * 2.2))
face, rear_h = Dome(C, helm, (0, -.08, 1), 112), Dome(C, helm, (0, 0, -1), 112)
seen = lambda q, r=2.5: soft(Polygon(face.seen(q)), r); mirror = lambda q: [*q, *[(-x, y) for x, y in q[::-1]]]; both = lambda q, r=2: shapely.union_all([seen(q, r), seen([(-x, y) for x, y in q], r)])
edge = [(0, 58), (14, 70), (44, 76), (58, 60), (64, 26), (69, -4), (64, -40), (50, -76), (35, -104), (22, -113), (0, -114)]; plate_shape = seen(mirror(edge), 3); eye = both([(16, 4), (54, 17), (57, 27), (40, 23), (18, 14)], 1.2)
add('helmet', 'face', 'Face plate', 'trim', Head, face, plate_shape, 3.2, [
    raised(seen(mirror([(0, 25), (12, 26), (40, 34), (59, 38), (54, 62), (24, 60), (10, 50), (0, 47)]), 2), 4.6, 5),  # Brow
    raised(both([(15, -4), (42, 2), (64, 8), (63, -30), (52, -66), (38, -88), (30, -60), (19, -34)], 2.5), 4.4, 6),  # Cheeks run down to the jaw
    raised(both([(40, -8), (55, -4), (54, -28), (46, -44)], 2), -1.8, 2.4),
    groove(LineString(face.seen([(-30, -78), (-25, -68), (25, -68), (30, -78), (25, -68), (-25, -68)])[:25]), 1.5, 1.7),  # Mouth
    lip(plate_shape, 3.4, 1, .7)], [eye], 5)
add('helmet', 'eyes', 'Eye covers', 'light', Head, face, max(eye.buffer(-.6).geoms, key=lambda g: g.centroid.x), 1.8, (), (), 4); add('helmet', 'eyes', 'Eye covers', 'light', Head, face, min(eye.buffer(-.6).geoms, key=lambda g: g.centroid.x), 1.8, (), (), 4)
def side(d, q, r=3):
    """Both sides of the helmet, drawn as seen from the left: forwards, up."""
    out = []
    for z in (1, -1):
        g = np.asarray(q, float); g = np.concatenate([a + (b - a) * np.linspace(0, 1, 9)[:-1, None] for a, b in zip(g, np.roll(g, -1, 0))]); lo, hi = np.zeros(len(g)), np.full(len(g), 300.0)
        for _ in range(30): m = (lo + hi) / 2; k = helm(np.c_[m, g[:, 1], g[:, 0]]) < 0; lo, hi = np.where(k, m, lo), np.where(k, hi, m)
        out.append(soft(Polygon(d.flat(np.c_[z * hi, g[:, 1], g[:, 0]])), r))
    return out
# The frame runs from the face plate's edge back over the head to a seam behind the ears.
bottom = lambda p: -122 + .16 * p[:, 2] - p[:, 1]; seam = lambda p: -(p[:, 2] + 16 - .16 * p[:, 1])
hole = plate_shape.buffer(1.4); whole = region(face, lambda p: np.maximum(bottom(p), seam(p) + .8)); frame = soft(whole.difference(hole), 1.2)
if frame.geom_type != 'Polygon': frame = max(frame.geoms, key=lambda g: g.area)
ear = lambda d, r: shapely.union_all([Polygon(d.flat(np.c_[np.full(20, z * 90.0), -2 + r * np.sin(np.arange(20) * np.pi / 10), -2 + r * np.cos(np.arange(20) * np.pi / 10)])) for z in (1, -1)])
crest = lambda d: region(d, lambda p: np.where(p[:, 1] > 10, np.abs(p[:, 0]) - 15, 9)) 
jaw = side(face, [(12, -44), (46, -56), (56, -88), (40, -108), (4, -98)], 3); temple = side(face, [(8, 34), (52, 46), (50, 72), (20, 82), (0, 66)], 4)
add('helmet', 'frame', 'Helmet frame', 'main', Head, face, frame, 3.2, [raised(crest(face), 3.4, 4), *[raised(j, 3, 4) for j in jaw], *[raised(j, 2.6, 4) for j in temple], lip(frame, 3.6, 1, .8)], (), 7)
shell = soft(region(rear_h, lambda p: np.maximum(bottom(p), -seam(p) + .8)), 1.2)
add('helmet', 'back', 'Helmet back', 'main', Head, rear_h, shell, 3.2, [raised(crest(rear_h), 3.4, 4), *[raised(j, 3, 4) for j in side(rear_h, [(-30, 40), (-60, 50), (-84, 20), (-80, -30), (-40, -30)], 5)], groove(LineString(rear_h.seen([(-70, -60), (0, -64), (70, -60), (0, -64)])[:16]), 1.3, 1), groove(LineString(rear_h.seen([(-66, -80), (0, -84), (66, -80), (0, -84)])[:16]), 1.3, 1), lip(shell, 3.6, 1, .8)], (), 7)
for z in (1, -1):
    d = Dome(C, helm, (z, 0, 0), 100); c = d.flat(np.array([[z * 90.0, -4, -6]]))[0]; r = lambda k: Point(c).buffer(k, quad_segs=8)
    add('helmet', 'ears', 'Side discs', 'trim', Head, lambda p, h, d=d: d(p, h + 5.2), r(25), 3, [raised(r(21), 2.4, 2), raised(r(13), -2, 1.2), raised(r(7), 2.6, 1.6)], (), 5)

if __name__ == '__main__':
    for p in sorted(parts, key=lambda p: -len(p['faces']))[:14]: print(p['id'], len(p['faces']), end='; ')
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    solid = B.faces[B.faces.max(1) < 13380]; tree = BVHTree.FromPolygons(P.tolist(), TIGHTS.tolist() + solid[B.weights[solid].mean(1)[:, B.names.index('head')] > .2].tolist() + hand_faces.tolist())
    print(); tight = []
    for p in parts:
        d = [((lambda h: h[3] * (1 if (Vector(q) - h[0]).dot(h[1]) > 0 else -1))(tree.find_nearest(Vector(q)))) for q in p['points'][::7]]; tight.append((round(float(np.min(d)), 1), p['id']))
    q = B.points[np.unique(solid[B.weights[solid].mean(1)[:, B.names.index('head')] > .3])] - C; q = q[q[:, 1] > -116]; print('helmet to head', np.round(np.linalg.norm(q, axis=1) * 0 + face.cast(q / np.linalg.norm(q, axis=1)[:, None]) - np.linalg.norm(q, axis=1), 1).min(), 'chin', q[q[:, 2] > 60][:, 1].min(), 'nose', q[:, 2].max(), 'ears', q[:, 0].max())
    print('closest to the body, mm:', sorted(tight)[:24])
    n = sum(len(p['faces']) * (2 if p['pair'] else 1) for p in parts); print(len(parts), 'parts', sum(len(p['faces']) for p in parts), 'triangles,', n, 'drawn')
