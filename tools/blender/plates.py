"""Draws armour plates flat, then bends them onto a surface.

A plate starts as an outline on a flat drawing. Bevels, raised panels, grooves, holes and bolts are added as edges in that
drawing, so every one of them comes out crisp without needing millions of triangles. Each plate is one closed solid.
"""
import bpy  # Has to come before mathutils.
import numpy as np, shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

RIM, THIN = 1.7, 1.3


def soft(p, r):
    """Rounds the corners of a shape, inside and out."""
    return p.buffer(-r, quad_segs=3).buffer(2 * r, quad_segs=3).buffer(-r, quad_segs=3) if r else p


def rings(g):
    """Every closed or open line that bounds a shape."""
    if g.is_empty: return []
    if hasattr(g, 'geoms'): return [r for x in g.geoms for r in rings(x)]
    if g.geom_type == 'Polygon': return [np.array(r.coords) for r in (g.exterior, *g.interiors)]
    return [np.array(g.coords)] if g.geom_type in ('LineString', 'LinearRing') else []


def raised(area, up, slope=3, soft_edge=False): return dict(kind='raise', area=area, up=up, slope=slope)
def groove(line, width=1.6, deep=1.1): return dict(kind='groove', line=line, width=width, deep=deep)
def ridge(line, up, width): return dict(kind='ridge', line=line, up=up, width=width)
def bolt(x, y, r=3.2): return [raised(Point(x, y).buffer(r, quad_segs=4), .9, .7), raised(Point(x, y).buffer(r * .52, quad_segs=2), -1.3, .3)]


def far(shape, p):
    """Millimetres inside a shape's edge. Negative outside."""
    pt = shapely.points(p); shapely.prepare(shape); return np.where(shapely.contains(shape, pt), 1, -1) * shapely.distance(shape.boundary, pt)


def lift(p, shape, thick, features):
    h = np.full(len(p), float(thick))
    for f in features:
        if f['kind'] == 'raise': h += f['up'] * np.clip(far(f['area'], p) / f['slope'], 0, 1)
        else: d = shapely.distance(f['line'], shapely.points(p)); k = np.clip(1 - d / f['width'], 0, 1); h += (f['up'] if f['kind'] == 'ridge' else -f['deep']) * k
    edge = np.maximum(far(shape, p), 0); round_off = np.maximum(h - RIM, 0); bevel = np.minimum(round_off, 1.1)
    # Rounds the rim over in two small steps, which is what catches the light.
    h -= bevel * np.interp(edge, [0, .35, 1.1], [1, .42, 0]); return np.maximum(h, THIN)


def plate(surface, shape, thick=3, features=(), holes=(), grid=9, inner_grid=None):
    """Points and triangles of one solid. `surface(xy, height)` puts drawn points in space."""
    features = [g for f in features for g in (f if isinstance(f, list) else [f])]; holes = [h for h in holes if not h.is_empty]
    if holes: shape = shape.difference(unary_union(holes))
    if shape.geom_type != 'Polygon': shape = max(shape.geoms, key=lambda g: g.area)
    outline = [resample(r, grid) for r in rings(shape)]; solid = Polygon(outline[0], outline[1:])
    lines = []
    for d in (.35, 1.1): lines += rings(solid.buffer(-d, join_style='mitre'))
    for f in features:
        if f['kind'] == 'raise': lines += rings(f['area']) + rings(f['area'].buffer(-f['slope'], join_style='mitre'))
        elif f['kind'] == 'groove': lines += rings(f['line'].buffer(f['width'], quad_segs=1, cap_style='flat', join_style='mitre')) + rings(f['line'])
        else: lines += rings(f['line'])
    keep = solid.buffer(-.36)
    marks = [resample(r, grid) for g in lines for r in rings(LineString(g).intersection(keep)) if len(r) > 1]
    top_p, top_f = triangles(solid, outline, marks, grid); low_p, low_f = triangles(solid, outline, [], inner_grid or grid * 1.7)
    n = sum(len(r) - 1 for r in outline); assert np.allclose(top_p[:n], low_p[:n])
    top = surface(top_p, lift(top_p, solid, thick, features)); low = surface(low_p, np.zeros(len(low_p))); m = len(top); walls = []; s = 0
    link = lambda i: i if i < n else i + m
    base = np.where(np.arange(len(low_p)) < n, np.arange(len(low_p)) + m, np.arange(len(low_p)) + m)
    for r in outline:
        k = len(r) - 1; i = s + np.arange(k); j = s + (np.arange(k) + 1) % k; walls += [np.c_[i, base[i], base[j]], np.c_[i, base[j], j]]; s += k
    faces = np.concatenate([top_f, base[low_f][:, ::-1], *walls]); points = np.concatenate([top, low]); return points, faces


def resample(r, grid):
    """Splits long edges so they can bend."""
    r = np.array(LineString(r).simplify(.08).coords); out = []
    for a, b in zip(r[:-1], r[1:]): k = max(1, int(np.ceil(np.hypot(*(b - a)) / grid))); out += [a + (b - a) * t for t in np.arange(k) / k]
    out.append(r[-1]); out = np.array(out); keep = np.r_[True, np.hypot(*np.diff(out, axis=0).T) > .05]
    if not keep[-1]: keep[-1] = True; keep[np.flatnonzero(keep[:-1])[-1]] = keep.sum() < 4
    return out[keep]


def triangles(solid, outline, marks, grid):
    """Joins up the drawing's edges. The outline's own points come first and in order, facing out, so both sides of a plate match."""
    pts, edges = [], []
    for i, r in enumerate(outline):
        if (Polygon(r).exterior.is_ccw) != (i == 0): r = r[::-1]
        outline[i] = r; s = len(pts); k = len(r) - 1; pts += r[:-1].tolist(); edges += [(s + a, s + (a + 1) % k) for a in range(k)]
    n = len(pts)
    for r in marks: s = len(pts); pts += r.tolist(); edges += [(s + a, s + a + 1) for a in range(len(r) - 1)]
    x0, y0, x1, y1 = solid.bounds; xs, ys = np.arange(x0 + grid / 2, x1, grid), np.arange(y0 + grid * .43, y1, grid * .87); g = np.array([(x + (j % 2) * grid / 2, y) for j, y in enumerate(ys) for x in xs]).reshape(-1, 2)
    if len(g):
        fixed = shapely.union_all([LineString(np.r_[r]) for r in [*outline, *marks]]); shapely.prepare(solid); q = shapely.points(g); g = g[shapely.contains(solid, q) & (shapely.distance(fixed, q) > grid * .42)]; pts += g.tolist()
    v, _, f, source, *_ = delaunay_2d_cdt([Vector(p) for p in pts], edges, [], 0, 1e-4)
    v = np.array([tuple(p) for p in v]); f = np.array([t for t in f if len(t) == 3]); a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]; area = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]); f[area < 0] = f[area < 0][:, ::-1]; f = f[area != 0]
    # The library may move points about, so put the outline back at the front.
    first = np.array([next(k for k, s in enumerate(source) if i in s) for i in range(n)]); assert len(set(first)) == n, 'outline points merged'
    # Which side of the outline a triangle is on: its own edges say so where it touches, and its middle says so elsewhere.
    s, ahead = 0, []
    for r in outline: k = len(r) - 1; ahead.append(np.c_[first[s + np.arange(k)], first[s + (np.arange(k) + 1) % k]]); s += k
    ahead = np.concatenate(ahead); code = lambda e: e[..., 0] * len(v) + e[..., 1]; e = np.stack([f, np.roll(f, -1, 1)], -1)
    good, bad = np.isin(code(e), code(ahead)).any(1), np.isin(code(e), code(ahead[:, ::-1])).any(1); shapely.prepare(solid)
    q = shapely.points(v[f].mean(1)); near = shapely.distance(solid.boundary, q) < 1e-4; inside = good | (shapely.contains(solid, q) & ~near); unsure = near & ~good & ~bad
    while unsure.any():  # Hairline triangles along a straight edge go with whatever they touch.
        share = np.isin(code(e), code(e[bad][:, :, ::-1]).ravel()).any(1) & unsure; bad |= share; unsure &= ~share
        if not share.any(): inside |= unsure; break
    f = f[inside & ~bad]
    order = np.r_[first, np.setdiff1d(np.unique(f), first)]; back = np.full(len(v), -1); back[order] = np.arange(len(order)); return v[order], back[f]


def closed(faces):
    """True when every edge belongs to exactly two triangles that agree which way is out."""
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]); k = e[:, 0] * 10_000_000 + e[:, 1]; r = e[:, 1] * 10_000_000 + e[:, 0]
    return len(np.unique(k)) == len(k) and np.array_equal(np.sort(k), np.sort(r))
def volume(p, f): a, b, c = p[f[:, 0]], p[f[:, 1]], p[f[:, 2]]; return np.einsum('ij,ij->', a, np.cross(b, c)) / 6
