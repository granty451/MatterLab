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

def seam(q, width=1.3, deep=1.5): return groove(q, width, deep)

# ---- Chest, back, stomach and belt. Broad on top and narrow at the hips, with only thin gaps between plates. ----
def torso_bulk(a, t):
    f, b = np.abs(a), np.abs(np.abs(a) - 180)
    return 9 * bump(f, t, 48, 20, 87, 9) + 9 * bump(f, t, 0, 26, 84, 12) + 15 * bump(f, t, 0, 52, 59, 7) + 15 * bump(f, t, 88, 34, 67, 13) + 13 * bump(b, t, 34, 28, 76, 12) + 4 * bump(f, t, 0, 20, 40, 14) + 8 * bump(f, t, 90, 40, 10, 9) + 7 * bump(b, t, 0, 40, 12, 9)
T = torso.form(bulk=torso_bulk, smooth=(3.6, 2.6)); front, rear = Wrap(torso, T), Wrap(torso, T, 180)
G = lower.form(bulk=torso_bulk, smooth=(3, 3)); U = upper.form(9, smooth=(3, 1.6), wide=(5, 3)); front2, rear2 = Wrap(upper, U), Wrap(upper, U, 180); seat, flank = Wrap(lower, G, 180), {z: Wrap(lower, G, 90 * z) for z in (1, -1)}
lamp = front.dot(0, 71.5); disc = lambda r: soft(Polygon([(lamp[0] + r * a, lamp[1] + r * b) for a, b in [(0, 1.2), (.8, .5), (.8, -.5), (0, -1.2), (-.8, -.5), (-.8, .5)]]), 1.5)  # A tall six-sided cell, like one ring of graphene
s = front.half([(0, 57.6), (7, 58.6), (15, 63.5), (20, 70), (18.5, 78), (12, 84), (10, 90.6), (0, 89)], 4)
add('chest', 'plate', 'Breastbone', 'main', torso, front, s, 4.4, [raised(disc(46), 2.8, 3.2), raised(disc(38), -2.4, 1.6), inner(s, 5, 1.8, 3), seam(front.lines((0, 60.5), (5.5, 61.5), (8, 63.2)))], [disc(33.6)], 7)
add('chest', 'ring', 'Light ring', 'trim', torso, front, disc(32.8).difference(disc(25.8)), 6.4, [raised(disc(30.8).difference(disc(27.8)), 1.4, .8)], (), 5)
add('chest', 'lamp', 'Light cover', 'light', torso, front, disc(25.2), 4, [raised(disc(22.4), 1.6, 2), raised(disc(12), 1.4, 1.5), groove(disc(17).boundary, .8, .7)], (), 6)
for z in (1, -1):
    F = lambda w: (lambda q, r=4: w.any([(z * a, b) for a, b in q], r)); f = F(front)
    s = f([(9, 57.2), (26, 55.6), (46, 56.6), (62, 60.2), (71.5, 64), (71, 70), (68, 76), (65, 83), (58, 89.6), (40, 93), (12, 92.4), (13.6, 84.6), (20.2, 78.4), (21.8, 70), (16.8, 62.8)])
    add('chest', 'pecs', 'Chest plates', 'main', torso, front, s, 3.4, [raised(f([(26, 60), (45, 60.4), (59, 64), (63, 68), (60, 76), (54, 84), (38, 87.6), (24, 84), (26, 72)], 3), 3.4, 3.4), raised(f([(33, 64), (45, 64), (56, 67), (55, 73), (49, 78), (36, 79), (33, 72)], 3), 2, 3), seam(front.line((z * 17, 88), (z * 27, 80), (z * 29, 70), (z * 24, 61.5), (z * 21, 56))), seam(front.line((z * 29, 70), (z * 46, 66.4), (z * 72, 66.6)), 1.1, 1.2), lip(s, 4, 1, .7)], (), 9)
    f = F(front); s = f([(73.4, 58.6), (92, 57), (107, 57.6), (107, 64.4), (92, 66.4), (76, 67.4), (73.6, 65)]); add('chest', 'ribs', 'Side ribs', 'main', torso, front, s, 3, [inner(s, 5, 2, 4), *[raised(f([(81, y), (101, y - .4), (101, y + 1), (82, y + 1.4)], .8), -1.6, .7) for y in (60.2, 62.6)]], (), 8)
    f = F(front2); s = f([(5, 90.8), (22, 91.6), (40, 91.2), (54, 88), (70, 88.6), (88, 94.4), (89, 99.2), (60, 98.8), (28, 98), (12, 96.6)]); add('chest', 'yoke', 'Shoulder yokes, front', 'main', torso, front2, s, 3.4, [inner(s, 6, 2.6, 4), seam(front2.line((z * 6, 94.4), (z * 40, 95.4), (z * 90, 97.2)), 1.1, 1.1)], (), 7)
    f = F(rear2); s = f([(4, 94), (30, 93.4), (52, 88.6), (68, 88.6), (90, 94.4), (89, 99.2), (60, 99), (28, 99), (4, 99)]); add('back', 'yoke', 'Shoulder yokes, back', 'main', torso, rear2, s, 3.4, [inner(s, 6, 2.6, 4), seam(rear2.line((z * 4, 97), (z * 90, 97.2)), 1.1, 1.1)], (), 7)
s = front2.half([(0, 91), (5, 92), (10, 96), (24, 99), (60, 99.8), (178, 100), (178, 103), (60, 103), (20, 102), (8, 99.6), (0, 97)], 2); add('chest', 'collar', 'Collar', 'main', torso, front2, s, 5, [inner(s, 3.6, 1.6, 2)], (), 6)
for i in range(4): y = 101.6 + i * 1.8; s = front2.half([(0, y - .6), (30, y), (178, y), (178, y + 1.66), (30, y + 1.66), (0, y + 1.06)], .5); add('chest', 'neck', 'Neck rings', 'dark', torso, front2, s, 3.6 - i * .4, [raised(front2.half([(0, y - .2), (30, y + .4), (174, y + .4), (174, y + 1), (30, y + 1), (0, y + .4)], .3), 1.6, 1)], (), 7)
# Stomach: a tapering stack down the middle, with long side plates that sweep from the ribs to the hips.
for i, (lo, hi, wl, wh) in enumerate([(49.4, 56.8, 17, 20), (41.4, 48.8, 15.5, 16.6), (33.4, 40.8, 15, 15.2)]):
    s = front.half([(0, lo - 1.4), (wl * .55, lo - .6), (wl, lo + 1.6), (wh, hi + (1.2 if i else -1.8)), (wh * .55, hi - .6 - (0 if i else .6)), (0, hi - 1.4 + (0 if i else .8))], 2.4)
    add('belly', f'band{i + 1}', f'Stomach plate {i + 1}', 'main', torso, front, s, 3.2, [raised(front.half([(0, lo + .6), (wl * .5, lo + 1.2), (wl - 4, lo + 2.8), (wh - 4, hi - 2), (wh * .5, hi - 2.4), (0, hi - 3)], 2), 3, 4), seam(front.line((0, lo - 3), (0, hi + 2)), 1.2, 1.2)], (), 8)
for i, (role, q, up) in enumerate([
    ('main', [(21.6, 55), (17.8, 49.8), (44, 47.4), (72, 49), (104, 50.6), (107, 56.4), (92, 55.8), (72, 57.4), (62, 58.6), (46, 55), (30, 54.2)], [(26, 53), (44, 50.6), (70, 52), (98, 53), (70, 54.8), (46, 52.8)]),
    ('trim', [(17.4, 48.8), (16.8, 43.6), (42, 38.4), (72, 38.8), (100, 40), (103.6, 49.8), (72, 48.2), (44, 46.6)], [(23, 46.4), (43, 41.6), (70, 41.6), (94, 42.8), (96, 47), (70, 45.6), (44, 44.4)]),
    ('main', [(16.6, 42.6), (16.2, 34.6), (38, 28.4), (70, 27.8), (96, 28.4), (99.4, 39.2), (72, 38), (42, 37.6)], [(22, 40), (22, 36.6), (40, 31.6), (68, 31), (90, 31.6), (92, 36.4), (70, 35.2), (42, 34.8)])]):
    for z in (1, -1): s = front.any([(z * a, b) for a, b in q], 2.4); add('belly', f'side{i + 1}', f'Side plate {i + 1}', role, torso, front, s, 3, [raised(front.any([(z * a, b) for a, b in up], 2), 2.6, 4), lip(s, 3, .9, .6)], (), 9)
s = front.half([(0, -1), (7, 1), (13, 6.4), (22, 12.6), (36, 17.4), (46, 19), (46, 27.4), (30, 28.8), (16, 32.8), (0, 31.4)], 4)
add('belt', 'front', 'Belt front', 'main', torso, front, s, 3.4, [raised(front.half([(0, 4), (6, 6), (11, 11.6), (17, 17.4), (13, 27.4), (0, 26.6)], 4), 2.8, 3.2), seam(front.lines((13, 32), (17, 18), (10, 8), (5, 0)), 1.2, 1.3), raised(front.both([(21, 19), (41, 21.4), (41, 25.6), (21, 27.6)], 2), 2.2, 3), lip(s, 3.4, 1, .7)], (), 8)
for z in (1, -1):  # Hip guards cover the gap between belt and thigh.
    w = flank[z]; s = w.any([(z * a, b) for a, b in [(-43, 20), (-38, 14), (-24, 7.4), (-8, 2), (14, 1), (34, 8), (44, 18), (44, 27.6), (0, 27.4), (-43, 27.4)]], 5); o = w.dot(0, 16.6)
    add('belt', 'hips', 'Hip guards', 'main', torso, w, s, 5, [raised(w.any([(z * a, b) for a, b in [(-33, 20), (-26, 14), (-10, 7.6), (10, 6.6), (26, 12), (34, 19), (34, 24.4), (0, 24.2), (-33, 24.2)]], 5), 2.8, 3.2), seam(w.line((z * -46, 23), (z * -8, 21), (z * 46, 23)), 1.1, 1.2)], (), 8)
s = rear.half([(0, 9), (14, 9.6), (30, 12.4), (45, 17), (45, 27.6), (22, 28), (0, 28.4)], 4)
add('belt', 'back', 'Belt back', 'main', torso, rear, s, 3.4, [raised(rear.both([(8, 13), (24, 15), (38, 20.4), (38, 24.4), (8, 25)], 3), 3, 4), seam(rear.lines((5, 8), (5, 29)), 1.2, 1.2), lip(s, 3.4, 1, .7)], (), 9)
for z in (1, -1):
    f = lambda q, r=4: rear.any([(z * a, b) for a, b in q], r)
    s = f([(6.6, 56), (28, 54.4), (50, 56.4), (70.6, 58.6), (72, 67.6), (70, 75), (66, 82), (58, 89), (30, 93), (6.6, 93)])
    add('back', 'left' if z < 0 else 'right', f"Back, {'left' if z < 0 else 'right'} side", 'main', torso, rear, s, 3.4, [raised(f([(14, 64), (32, 61), (56, 64), (61, 68), (52, 78), (40, 85), (16, 87)], 6), 2.8, 3.2), raised(f([(20, 69), (36, 67), (48, 70), (38, 78), (20, 81)], 4), -2.2, 2), *[raised(f([(24, y), (40 - i * 2, y - .3), (40 - i * 2, y + 1), (24, y + 1.3)], .6), 2.2, .8) for i, y in enumerate((70.4, 73.2, 76))], seam(rear.line((z * 6, 60), (z * 34, 57.8), (z * 72, 62.4)), 1.1, 1.2), lip(s, 4, 1, .7)], (), 9)
    for i, (role, lo, hi) in enumerate([('main', 29.4, 41.4), ('main', 42.4, 54.4)]):
        s = f([(6.6, lo), (40, lo - .4), (74, lo - .8), (76, hi - 1.6 + i * 2), (50, hi + .6 + i * .6), (28, hi - .8 - i * .6), (6.6, hi + i * .6)]); add('back', f'lower{i + 1}', f'Lower back plates {i + 1}', role, torso, rear, s, 3, [raised(f([(12, lo + 2.6), (38, lo + 2), (64, lo + 2), (66, hi - 3.6), (46, hi - 2), (12, hi - 2.6)]), 2.8, 5), lip(s, 3.4, 1, .7)], (), 9)
for i in range(13): y = 29.4 + i * 4.95; w = 5.4; s = rear.half([(0, y + .7), (w * .6, y), (w, y + 1.2), (w * .92, y + 3.8), (w * .5, y + 4.3), (0, y + 4.8)], 1.4); add('back', 'spine', 'Spine', 'dark', torso, rear, s, 3.4, [raised(rear.half([(0, y + 1.6), (w * .5, y + 1.2), (w * .5, y + 3.2), (0, y + 3.8)], 1), 3, 2)], (), 8)
for z in (1, -1):
    f = lambda q, r=4: seat.any([(z * a, b) for a, b in q], r); s = f([(2, 1), (20, -4), (52, -4), (76, 4), (60, 7), (44, 12), (30, 11.2), (14, 8.4), (2, 7.8)]); add('belt', 'seat', 'Seat plates', 'main', torso, seat, s, 3, [seam(seat.line((z * 0, 4), (z * 26, 5), (z * 50, 3), (z * 80, 6))), lip(s, 3.4, 1, .7)], (), 9)

# ---- Shoulders and arms, drawn on the wearer's left ----
Af = arm.form(smooth=(7, 5), bulk=lambda a, t: 4 * bump(np.abs(a), t, 10, 50, 46, 24) + 4 * bump(np.abs(np.abs(a) - 180), t, 0, 50, 56, 24)); out, ins = Wrap(arm, Af, 80), Wrap(arm, Af, -100)
s = out.half([(0, 17), (40, 16), (87, 19), (87, 70), (50, 78), (0, 80)], 4); add('arm', 'outer', 'Upper arm, outside', 'main', arm, out, s, 3.2, [raised(out.half([(0, 26), (26, 26), (40, 34), (42, 58), (26, 68), (0, 70)], 6), 2.8, 3.2), seam(out.lines((60, 14), (54, 40), (60, 80)), 1.2, 1.3), lip(s, 3.6, 1, .7)], (), 8)
s = ins.half([(0, 23), (50, 19), (87, 19), (87, 66), (50, 57), (0, 50)], 4); add('arm', 'inner', 'Upper arm, inside', 'main', arm, ins, s, 2.8, [inner(s, 7, 2, 5)], (), 8)
s = out.half([(0, 1), (40, 1.6), (84, 4), (84, 16.6), (60, 14.6), (30, 13.8), (0, 14.4)], 2.5); add('arm', 'band', 'Elbow band', 'dark', arm, out, s, 2.6, [raised(out.half([(0, y), (80, y + 1.6), (80, y + 4), (0, y + 2.4)], .8), 1.8, 1.2) for y in (3, 7.4, 11.4)], (), 7)
eb = arm.o + np.array([0, 4, -1.]); add('arm', 'elbow', 'Elbow cap', 'trim', arm, Dome(eb, lump(53, 62, 62), (.3, 0, -1), 54), soft(Polygon([(-26, 46), (26, 46), (45, 14), (38, -26), (0, -50), (-38, -26), (-45, 14)]), 7), 3, [raised(soft(Polygon([(-15, 30), (15, 30), (27, 8), (20, -16), (0, -30), (-20, -16), (-27, 8)]), 4), 2.8, 3.2)], (), 7)
top = arm.o + arm.y * (arm.length - 12) + np.array([-6, 4, -3.]); cap = Dome(top, lump(110, 106, 104, 2.3), (1, .8, .05), 100)
s = cap.half([(0, 116), (52, 110), (98, 82), (128, 30), (130, -26), (96, -66), (48, -82), (0, -86)], 10)
add('shoulder', 'cap', 'Shoulder cap', 'trim', arm, cap, s, 3.6, [raised(cap.half([(0, 76), (40, 70), (78, 40), (92, 0), (76, -36), (40, -52), (0, -56)], 10), 2.8, 3.2), seam(cap.lines((0, 34), (34, 26), (62, -4), (74, -40), (92, -72)), 1.4, 1.5), lip(s, 5, 1.1, .8)], (), 9)
Of = arm.form(bulk=lambda a, t: 8 + 7 * np.clip((t - 66) / 30, 0, 1), smooth=(5, 3.4)); of = Wrap(arm, Of, 80)
for i, role in enumerate(('dark', 'main')): y = 86 - i * 11; s = of.half([(0, y - 3), (40, y - 2), (76, y + 2), (90, y + 6), (90, y + 14), (40, y + 12), (0, y + 11)], 3); add('shoulder', f'fold{i + 1}', f'Shoulder fold {i + 1}', role, arm, of, s, 3, [inner(s, 5, 2.2, 4)], (), 8)
def fore_bulk(a, t): return 5 + 9 * bump(np.abs(a - 90), t, 0, 80, 66, 26) + 8 * bump(np.abs(a + 90), t, 0, 80, 70, 24) + 3 * np.clip((24 - t) / 24, 0, 1)
Ff = fore.form(bulk=fore_bulk, smooth=(6, 4.5)); fo, fi = Wrap(fore, Ff, 90), Wrap(fore, Ff, -90)
s = fo.half([(0, 10), (40, 10), (87.6, 13), (87.6, 78), (66, 86), (40, 98), (18, 104), (0, 105)], 5)
add('forearm', 'outer', 'Forearm, outside', 'main', fore, fo, s, 3.4, [raised(fo.half([(0, 20), (18, 21), (34, 40), (40, 66), (28, 88), (0, 95)], 6), 2.8, 3.2), seam(fo.lines((88, 30), (58, 34), (50, 52), (56, 72), (44, 96)), 1.2, 1.4), raised(fo.half([(0, 32), (7, 33), (12, 50), (8, 66), (0, 67)], 3), -2.2, 1.6), raised(fo.half([(0, 36), (4, 37), (7, 50), (4, 62), (0, 63)], 2), 2.4, 1.4), lip(s, 4, 1, .7)], (), 8)
s = fi.half([(0, 11), (40, 11), (87.6, 13), (87.6, 78), (50, 82), (0, 74)], 5); add('forearm', 'inner', 'Forearm, inside', 'main', fore, fi, s, 3.2, [raised(fi.half([(0, 20), (34, 22), (52, 40), (52, 62), (28, 70), (0, 64)], 6), 2.8, 3.2), seam(fi.lines((0, 34), (34, 38), (88, 30)), 1.2, 1.3), lip(s, 4, 1, .7)], (), 8)
for f in (fo, fi): s = f.half([(0, -3), (40, -2.6), (87, -2), (87, 11.4), (40, 8.8), (0, 8.8)], 2.5); add('forearm', 'cuff', 'Wrist cuffs', 'trim', fore, f, s, 3.2, [raised(f.half([(0, .6), (82, 1.6), (82, 7), (0, 5.4)], 1.5), 2, 2)], (), 7)

# ---- Hands ----
hand_faces = B.faces[(B.faces.max(1) < 13380) & (B.weights[B.faces].mean(1)[:, [i for i, n in enumerate(B.names) if n.endswith('.L') and n.startswith(('wrist', 'metacarpal', 'finger', 'lowerarm02'))]].sum(1) > .5)]
wrist, knuckle = A['wrist.L.head'], (A['finger3-1.L.head'] + A['finger4-1.L.head']) / 2; across = unit(A['finger2-1.L.head'] - A['finger5-1.L.head']); outside = unit(np.cross(wrist - knuckle, across)); outside *= np.sign(outside[0])
palm_faces = hand_faces[B.weights[hand_faces].mean(1)[:, [i for i, n in enumerate(B.names) if n.startswith('finger1')]].sum(1) < .4]
hand = Limb('hand', knuckle - (wrist - knuckle) * .12, wrist, B.points, palm_faces, front=np.cross(outside, unit(wrist - knuckle)), above=0)
if hand.x @ outside < 0: raise SystemExit('the hand is inside out')
Hf = hand.form(3.5, smooth=(2, 2), wide=(3, 3)); ho, hp = Wrap(hand, Hf, 90), Wrap(hand, Hf, -90)
s = ho.half([(0, 20), (30, 21), (46, 26), (44, 60), (34, 86), (0, 92)], 3); add('hand', 'back', 'Back of hand', 'main', hand, ho, s, 2.8, [raised(ho.half([(0, 30), (20, 32), (30, 42), (24, 68), (0, 76)], 3), 3.2, 3), raised(ho.half([(0, 38), (9, 40), (14, 50), (8, 62), (0, 63)], 2), 1.4, 1.6), lip(s, 3, .9, .7)], (), 6)
s = ho.half([(0, 4), (30, 4.5), (50, 8), (50, 19), (30, 18.4), (0, 18)], 2); add('hand', 'knuckle', 'Knuckle guard', 'trim', hand, ho, s, 2.8, [raised(shapely.union_all([soft(ho.any([(x - 8, 7), (x + 8, 7), (x + 7, 16), (x - 7, 16)]), 2) for x in (-37, -12.5, 12.5, 37)]), 3, 2.4)], (), 5)
pc = hp.dot(0, 47); ring = lambda r: Point(pc).buffer(r, quad_segs=6)
add('hand', 'palm', 'Palm light ring', 'trim', hand, hp, ring(21).difference(ring(14.2)), 2.6, [raised(ring(19).difference(ring(16)), 1.4, .8)], (), 5); add('hand', 'glow', 'Palm light', 'light', hand, hp, ring(13.7), 2, [raised(ring(11), 1.2, 1.4)], (), 5)
for n in range(1, 6):
    for k in range(1, 4):
        if n == 1 and k == 1: continue
        lo, hi = A[f'finger{n}-{k}.L.tail'], A[f'finger{n}-{k}.L.head']; side = outside if n > 1 else unit(np.cross(hi - lo, A['wrist.L.head'] - A['finger5-1.L.head'])); side = side * np.sign(side @ outside) if abs(side @ outside) > .15 else side
        only = B.faces[(B.faces.max(1) < 13380) & (B.weights[B.faces].mean(1)[:, [i for i, m in enumerate(B.names) if m.startswith(f'finger{n}-') and m.endswith('.L')]].sum(1) > .5)]
        seg = Limb('hand', lo, hi, B.points, only, front=side); tip = k == 3; w = Wrap(seg, seg.form(1.6, smooth=(3, 1.5), wide=(3, 3)), 0)
        s = w.half([(0, -4 if tip else 6), (50, -2 if tip else 8), (100, 14), (100, 80), (50, 90), (0, 94)], 1.6); add('hand', 'fingers', 'Finger plates', 'main', hand, w, s, 1.7, [raised(w.half([(0, 18), (38, 22), (46, 50), (34, 78), (0, 82)], 1.6), 1.3, 1.6)], (), 4.5)

# ---- Legs ----
def thigh_bulk(a, t): f = np.abs(a); return 9 * bump(a, t, 12, 52, 60, 26) + 9 * bump(a, t, 92, 42, 66, 26) + 6 * bump(np.abs(np.abs(a) - 180), t, 0, 60, 62, 24)
Lf = thigh.form(bulk=thigh_bulk, smooth=(7, 5.5)); tf, tb, to = Wrap(thigh, Lf, 8), Wrap(thigh, Lf, 196), Wrap(thigh, Lf, 96)
s = tf.any([(-6, 15), (30, 17), (50, 24), (56, 40), (54, 70), (50, 95), (30, 99), (0, 93), (-34, 82), (-62, 73), (-84, 66), (-84, 22), (-46, 17)], 6)
add('thigh', 'front', 'Thigh, front', 'main', thigh, tf, s, 3.4, [raised(tf.any([(-4, 24), (22, 27), (38, 40), (40, 66), (34, 80), (4, 72), (-26, 62), (-44, 54), (-42, 34), (-24, 25)], 8), 2.8, 3.2), seam(tf.line((-60, 14), (-54, 40), (-62, 66))), seam(tf.line((2, 13), (6, 34), (14, 56), (34, 92))), lip(s, 4.4, 1, .7)], (), 10)
s = to.any([(-31, 25), (-20, 18), (14, 15), (46, 17), (50, 30), (50, 76), (34, 90), (6, 95), (-36, 92), (-30, 70), (-29, 42)], 6)
add('thigh', 'side', 'Thigh, outside', 'main', thigh, to, s, 3.4, [raised(to.any([(-18, 28), (6, 24), (32, 26), (38, 40), (36, 68), (16, 82), (-18, 82), (-15, 56)], 7), 2.8, 3.2), seam(to.line((-32, 34), (0, 38), (30, 34), (54, 24))), raised(to.any([(4, 46), (14, 44), (18, 60), (8, 72), (0, 62)], 4), -2.2, 2), lip(s, 4.4, 1, .7)], (), 10)
s = tb.any([(-48, 17), (0, 15), (50, 18), (84, 22), (84, 58), (50, 68), (0, 76), (-48, 78)], 6); add('thigh', 'back', 'Thigh, back', 'main', thigh, tb, s, 3.2, [raised(tb.any([(-34, 26), (0, 23), (42, 26), (60, 34), (54, 52), (4, 64), (-34, 66)], 7), 2.8, 3.2), seam(tb.line((-50, 40), (0, 46), (86, 38))), lip(s, 4.4, 1, .7)], (), 10)
kn = thigh.o + np.array([0, 4, 16.]); ky = lump(77, 122, 84, 2.2)
d = Dome(kn, ky, (.06, 0, 1), 74); s = d.half([(0, 78), (34, 74), (66, 44), (76, 6), (64, -34), (30, -62), (0, -72)], 10); add('knee', 'cap', 'Knee cap', 'trim', thigh, d, s, 3.4, [raised(d.half([(0, 54), (24, 50), (44, 26), (48, -2), (32, -34), (0, -48)], 9), 2.8, 3.2), seam(d.lines((0, 22), (20, 14), (40, -12), (54, -46))), lip(s, 4.4, 1, .7)], (), 8)
def shin_bulk(a, t): f, b = np.abs(a), np.abs(np.abs(a) - 180); return 8 + 7 * bump(f, t, 0, 45, 70, 34) + 13 * bump(b, t, 0, 66, 72, 20) + 6 * bump(f, t, 90, 50, 74, 20) + 9 * np.clip((24 - t) / 24, 0, 1)
Sf = shin.form(bulk=shin_bulk, smooth=(6, 5)); sf, sb = Wrap(shin, Sf, 4), Wrap(shin, Sf, 184)
back_knee = Wrap(thigh, thigh.form(6, smooth=(4, 3)), 184)
for y in (-7, -1.4, 4.2, 9.8): add('knee', 'back', 'Knee folds, behind', 'dark', thigh, back_knee, back_knee.half([(0, y), (88, y + 1), (88, y + 5.4), (0, y + 4.6)], 1.4), 3, [raised(back_knee.half([(0, y + 1.4), (84, y + 2.2), (84, y + 4.2), (0, y + 3.4)], .8), 2, 1.4)], (), 9)
w = Wrap(thigh, Lf, 4); s = w.half([(0, 6), (40, 4.6), (62, 3), (62, 13), (40, 13.4), (0, 14)], 3); add('knee', 'above', 'Knee fold, above', 'dark', thigh, w, s, 3, [raised(w.half([(0, y), (56, y - 1), (56, y + 1.6), (0, y + 2.6)], 1), 1.8, 1.4) for y in (7, 10.6)], (), 8)
s = sf.half([(0, 86), (36, 90), (62, 84), (80, 84), (80, 92), (54, 96), (32, 99), (0, 96)], 3); add('knee', 'below', 'Knee fold, below', 'dark', shin, sf, s, 3, [inner(s, 4, 2.2, 3)], (), 8)
s = sf.half([(0, 10), (30, 11), (87.6, 14), (87.6, 80), (62, 82.6), (36, 87.6), (16, 84.6), (0, 83.6)], 6)
add('shin', 'front', 'Shin, front', 'main', shin, sf, s, 3.6, [raised(sf.half([(0, 17), (14, 19), (30, 40), (38, 68), (28, 79), (0, 76)], 8), 2.8, 3.2), ridge(sf.line((0, 19), (0, 74)), 2.4, 12), seam(sf.lines((22, 8), (34, 26), (50, 52), (52, 70), (44, 88))), seam(sf.lines((50, 52), (70, 46), (90, 46)), 1.1, 1.2), raised(sf.both([(62, 54), (79, 53), (79, 72), (63, 72)], 4), 2.4, 4), lip(s, 4.4, 1, .7)], (), 10)
for z in (1, -1):
    f = lambda q, r=5: sb.any([(z * a, b) for a, b in q], r); s = f([(.8, 16), (40, 14), (90.6, 14), (90.6, 80), (62, 83), (24, 86), (.8, 85)]); add('shin', 'calf', 'Calf plates', 'main', shin, sb, s, 3.4, [raised(f([(12, 30), (36, 26), (62, 34), (70, 60), (48, 75), (12, 77)], 8), 2.8, 3.2), seam(f([(26, 42), (48, 46), (52, 62), (30, 68)], 5).boundary, 1.2, 1.4), *[raised(f([(32, y), (45, y + 1), (45, y + 2.2), (32, y + 1.2)], .7), -1.8, .7) for y in (50, 54.4, 58.8)], lip(s, 4.4, 1, .7)], (), 10)

# ---- Boots. They fit over a thin shoe, and are drawn round the foot from the top. The thick sole adds height. ----
RISE = 44; floor = -12 - RISE; hull = shapely.convex_hull(shapely.multipoints(low[:, [2, 0]])); sole = soft(hull.buffer(17), 12); zlo, _, zhi, _ = sole.bounds; ball = zhi - 76; sx = mid[0]
ground = lambda p, h: np.c_[p[:, 1], floor + RISE + 6 - h, p[:, 0]]
add('boot', 'sole', 'Sole', 'dark', foot, ground, sole, RISE - 4, [raised(sole.buffer(-5), 3, 6), *[raised(shapely.box(z, -200, z + 13, 400).intersection(sole.buffer(-14)), 4, 1.5) for z in np.arange(zlo + 18, zhi - 20, 26)]], (), 12)
band = sole.buffer(3.4).exterior; skirt = lambda p, h: np.c_[(q := np.array([[g.x, g.y] for g in band.interpolate(p[:, 0] % band.length)]) + np.array([[-(b.y - a.y), b.x - a.x] for a, b in zip(band.interpolate((p[:, 0] - .5) % band.length), band.interpolate((p[:, 0] + .5) % band.length))]) * (h * band_side)[:, None])[:, 1], floor + p[:, 1], q[:, 0]]
band_side = -1 if band.is_ccw else 1; heel_at = band.project(Point(zlo - 4, sx)); toe_at = band.project(Point(zhi + 4, sx)); L = band.length; half_way = (toe_at - heel_at) % L
for i, (a0, a1) in enumerate(((heel_at + 2, heel_at + half_way - 2), (heel_at + half_way + 2, heel_at + L - 2))):
    long = a1 - a0; up = (lambda x: x) if i == 0 else (lambda x: long - x); g = lambda q, r: soft(Polygon([(a0 + up(x * long), y) for x, y in q]), r); s = g([(0, 12), (.3, 9), (.62, 9), (1, 13), (1, 33), (.62, 36), (.3, 38), (0, 42)], 3)
    add('boot', 'skirt', 'Sole guard', 'main', foot, skirt, s, 3.4, [raised(g([(.05, 18), (.3, 16), (.6, 16), (.8, 19), (.8, 28), (.6, 30), (.3, 31), (.05, 34)], 3), 2.6, 3)], (), 8)
over = Dome((sx, 12, ball), lump(60, 44, 92, 2.2, front=zhi - ball + 6), (0, .6, 1), 74); s = soft(region(over, lambda p: np.maximum(-26 - p[:, 1], -12 - p[:, 2] - .1 * p[:, 1])), 4)
add('boot', 'toe', 'Toe cap', 'trim', foot, over, s, 3.4, [ridge(over.line((0, -40), (0, 70)), 2.6, 16), seam(over.lines((0, -6), (22, -2), (48, 14), (70, 44))), lip(s, 4, 1, .7)], (), 8)
Bf = foot.form(7, bulk=lambda a, t: 9 - 5 * np.clip((t - 62) / 14, 0, 1) + 5 * bump(np.abs(a), t, 80, 40, 60, 40), smooth=(4, 3)); bt = Wrap(foot, Bf, 0)
s = bt.half([(0, 43), (40, 41), (76, 38), (106, 37), (108, 78), (60, 77), (0, 77)], 4); add('boot', 'middle', 'Boot top', 'main', foot, bt, s, 3.4, [raised(bt.half([(0, 50), (34, 46), (52, 46), (52, 63), (0, 67)], 5), 2.8, 3.2), seam(bt.lines((64, 22), (70, 50), (64, 74))), lip(s, 4, 1, .7)], (), 8)
Uf = shin.form(GAP, bulk=lambda a, t: 12 + 9 * np.clip((10 - t) / 24, 0, 1), smooth=(4, 2.6)); uw = Wrap(shin, Uf, 180); uf = Wrap(shin, Uf, 0)
s = uf.half([(0, 4), (30, 1), (60, 2), (78, 6), (78, 13), (40, 16), (0, 19)], 4); add('boot', 'cuff', 'Ankle, front', 'main', shin, uf, s, 3.4, [inner(s, 7, 3, 5), lip(s, 3.4, 1, .7)], (), 8)
s = uw.half([(0, -24), (56, -24), (70, -14), (60, 2), (50, 14), (24, 20), (0, 21)], 5); add('boot', 'heel', 'Heel', 'main', shin, uw, s, 3.4, [raised(uw.half([(0, -15), (36, -14), (44, -7), (34, 7), (16, 14), (0, 15)], 5), 2.8, 3.2), lip(s, 3.6, 1, .7)], (), 8)
for z, n in ((1, 'outside'), (-1, 'inside')):
    w = Wrap(shin, Uf, 180 - z * 90); s = w.any([(z * a, b) for a, b in [(-38, 14), (-28, 1), (-18, -14), (10, -14), (32, -2), (62, 4), (78, 4.6), (12, 6.4), (10, 14), (-20, 16)]], 3); add('boot', n, f'Ankle, {n}', 'main', shin, w, s, 3, [inner(s, 5, 2.4, 3), *([raised(w.disc(z * -8, 2, 12), 3, 2), raised(w.disc(z * -8, 2, 7), -2, 1.4)])], (), 7)

# ---- Helmet. The middle of the drawing is the middle of the head. ----
skull = B.points[np.unique(B.faces[(B.faces.max(1) < 13380) & (B.weights[B.faces].mean(1)[:, B.names.index('head')] > .3)])]; top_y = skull[:, 1].max(); C = np.array([0, top_y - 108, (skull[:, 2].max() + skull[:, 2].min()) / 2 - 2]); HEAD = 1
def helm(p):
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; top, W, F, K = 116, 94, 123, 114; up = np.clip(y / top, 0, 1); v = np.maximum(-y, 0) / 130
    cap = np.clip(1 - up ** 2.5, 1e-9, 1) ** (1 / 2.5); w = W * cap * (1 - .26 * v ** 1.9); d = np.where(z > 0, F * cap * (1 - .05 * v ** 2), K * cap * (1 - .26 * v ** 1.6)); f = (x / w) ** 2.5 + (np.abs(z) / d) ** 2.5 - 1
    # Flat planes over the brow, cheeks and temples give the face hard edges.
    planes = np.maximum.reduce([(x * .74 + z * .67 + y * .05) / 115 - 1, (x * .82 + z * .57 - y * .27) / 121 - 1, (x * .96 + y * .27) / 100 - 1, (z * .93 - y * .36) / 129 - 1, (z * .95 + y * .3) / 129.5 - 1])
    return np.where(y >= top, 1, np.maximum(f, planes * 2.2))
face, rear_h = Dome(C, helm, (0, -.08, 1), 112), Dome(C, helm, (0, 0, -1), 112)
seen = lambda q, r=2.5: soft(Polygon(face.seen(q)), r); mirror = lambda q: [*q, *[(-x, y) for x, y in q[::-1]]]; both = lambda q, r=2: shapely.union_all([seen(q, r), seen([(-x, y) for x, y in q], r)])
trail = lambda *q, d=face: shapely.union_all([LineString(d.seen([(s * x, y) for x, y in (*q, *q[-2:0:-1])])[:8 * (len(q) - 1) + 1]) for s in (1, -1)])
# One wide visor, a mask in two halves split by a blade, and slanted vents. There is no mouth and no separate eyes.
edge = [(0, 58), (20, 54), (48, 44), (72, 40), (80, 24), (78, -4), (68, -26), (62, -58), (44, -84), (20, -78), (0, -70)]; plate_shape = seen(mirror(edge), 3)
visor = seen(mirror([(0, -14), (12, -11), (40, 1), (70, 8), (73, 27), (40, 21), (12, 10), (0, 5)]), 2.5); jaw_shape = seen(mirror([(0, -73), (20, -81), (45, -87.4), (38, -102), (22, -113), (0, -117)]), 2)
vents = [both([(24 + 3 * i, -31 - 13 * i), (56 - 2 * i, -20 - 13 * i), (56 - 2 * i, -25 - 13 * i), (24 + 3 * i, -36.5 - 13 * i)], 1) for i in range(3)]
add('helmet', 'face', 'Mask', 'main', Head, face, plate_shape, 3.6, [
    raised(seen(mirror([(0, 14), (12, 18), (40, 29), (73, 34), (66, 38), (46, 40), (19, 49), (0, 53)]), 3), 4.2, 3.4),
    raised(seen(mirror([(0, -20), (6, -20), (4.5, -66), (0, -66)]), 1.5), 5, 2.6), *[raised(v, -2, 1.4) for v in vents], lip(plate_shape, 3.6, .9, .7)], [visor], 5)
add('helmet', 'jaw', 'Chin guard', 'main', Head, face, jaw_shape, 4.6, [*[raised(both([(9, y), (27, y - 6), (26, y - 10), (9, y - 4.5)], 1), -1.8, 1.2) for y in (-84, -93)]], (), 5)
add('helmet', 'eyes', 'Visor', 'light', Head, face, visor.buffer(-.4), 1.8, (), (), 4)
def side(d, q, r=3):
    """Both sides of the helmet, drawn as seen from the left: forwards, up."""
    out = []
    for z in (1, -1):
        g = np.asarray(q, float); g = np.concatenate([a + (b - a) * np.linspace(0, 1, 9)[:-1, None] for a, b in zip(g, np.roll(g, -1, 0))]); lo, hi = np.zeros(len(g)), np.full(len(g), 300.0)
        for _ in range(30): m = (lo + hi) / 2; k = helm(np.c_[m, g[:, 1], g[:, 0]]) < 0; lo, hi = np.where(k, m, lo), np.where(k, hi, m)
        out.append(soft(Polygon(d.flat(np.c_[z * hi, g[:, 1], g[:, 0]])), r))
    return out
# The frame runs from the face plate's edge back over the head to a join behind the ears.
bottom = lambda p: -121 + .2 * p[:, 2] - p[:, 1]; join = lambda p: -(p[:, 2] + 20 - .2 * p[:, 1])
hole = shapely.union_all([plate_shape, jaw_shape]).buffer(1.2).buffer(3).buffer(-3); whole = region(face, lambda p: np.maximum(bottom(p), join(p) + .6)); frame = soft(whole.difference(hole), 1.2)
if frame.geom_type != 'Polygon': frame = max(frame.geoms, key=lambda g: g.area)
crest = lambda d: region(d, lambda p: np.where(p[:, 1] > 10, np.minimum(np.abs(p[:, 0]) - 7, np.abs(np.abs(p[:, 0]) - 30) - 6), 9))
cheek = side(face, [(-4, -8), (30, -20), (54, -40), (58, -62), (46, -108), (30, -116), (8, -112), (-8, -60)], 7); brow_line = side(face, [(-10, 8), (30, 8), (58, 24), (56, 44), (34, 62), (0, 66), (-14, 44)], 9)
add('helmet', 'frame', 'Helmet frame', 'main', Head, face, frame, 3.4, [raised(crest(face), 2.6, 5), *[raised(j, 3.6, 9) for j in cheek], *[seam(j.boundary, 1.2, 1.3) for j in brow_line], lip(frame, 3.4, .9, .7)], (), 7)
shell = soft(region(rear_h, lambda p: np.maximum(bottom(p), -join(p) + .6)), 1.2)
add('helmet', 'back', 'Helmet back', 'main', Head, rear_h, shell, 3.4, [raised(crest(rear_h), 2.6, 5), *[seam(j.boundary, 1.2, 1.3) for j in side(rear_h, [(-34, 40), (-66, 48), (-94, 14), (-88, -30), (-36, -26)], 12)], *[seam(trail((0, y), (60, y + 5), d=rear_h), 1.3, 1.4) for y in (-58, -76, -94)], lip(shell, 3.4, .9, .7)], (), 7)
for z in (1, -1):
    d = Dome(C, helm, (z, 0, 0), 100); fin = lambda k: soft(Polygon(d.flat(np.array([[z * 90.0, y, x] for x, y in [(22, -22), (4, -34), (-22, -20), (-62, 34), (-58, 44), (-14, 16)]]))), 3).buffer(-k)
    add('helmet', 'ears', 'Side fins', 'trim', Head, lambda p, h, d=d: d(p, h + 4), fin(0), 3.4, [raised(fin(4), 3, 3), raised(fin(9), -1.6, 1.2)], (), 5)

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
