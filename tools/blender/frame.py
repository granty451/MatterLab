"""Measures the body along each limb and shapes the smooth surface the armour is drawn on."""
import bpy  # Has to come before mathutils.
import numpy as np, shapely
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.interpolate import RectBivariateSpline
from scipy.ndimage import gaussian_filter, maximum_filter
from skimage.measure import find_contours
from shapely.geometry import LineString, Point, Polygon
from plates import soft

GAP = 8
TURN = np.arange(0, 360, 4.0)
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)


class Limb:
    """A straight line through a body part. Places are given as degrees round it (0 is the front, 90 the outside) and millimetres up it."""
    def __init__(self, name, low, high, points, faces, front=(0, 0, 1), below=0, above=0):
        self.name, self.o = name, np.asarray(low, float); self.length = np.linalg.norm(high - self.o); self.y = unit(high - self.o)
        self.z = unit(np.asarray(front, float) - self.y * (np.asarray(front, float) @ self.y)); self.x = np.cross(self.y, self.z); self.t = np.arange(-below, self.length + above + 5.9, 6.0)
        tree = BVHTree.FromPolygons(points.tolist(), faces.tolist()); R = np.full((len(TURN), len(self.t)), np.nan)
        for j, t in enumerate(self.t):
            for i, a in enumerate(np.radians(TURN)):
                d = self.x * np.sin(a) + self.z * np.cos(a); hit = tree.ray_cast(Vector(self.o + self.y * t + d * 400), Vector(-d), 400)
                if hit[0] is not None: R[i, j] = 400 - hit[3]
        for j in range(R.shape[1]):
            ok = ~np.isnan(R[:, j])
            if ok.sum() > 8: R[:, j] = np.interp(TURN, np.r_[TURN[ok] - 360, TURN[ok], TURN[ok] + 360], np.tile(R[ok, j], 3))
        good = np.flatnonzero(~np.isnan(R).any(0)); R = R[:, good[np.abs(np.arange(R.shape[1])[:, None] - good).argmin(1)]]; self.body = R

    def table(self, R):
        n = 6; return RectBivariateSpline(np.r_[TURN[-n:] - 360, TURN, TURN[:n] + 360], self.t, np.r_[R[-n:], R, R[:n]], kx=3, ky=3)

    def form(self, gap=GAP, bulk=None, smooth=(2.2, 2.6), wide=(5, 5)):
        """The body, filled out and evened, a gap away."""
        R = maximum_filter(self.body, wide, mode=('wrap', 'nearest')); R = gaussian_filter(R, smooth, mode=('wrap', 'nearest')); A, T = np.meshgrid(TURN, self.t, indexing='ij')
        if bulk is not None: R = R + bulk((A + 180) % 360 - 180, T / self.length * 100)
        return self.table(np.maximum(gaussian_filter(R, (.8, .8), mode=('wrap', 'nearest')), gaussian_filter(self.body, .6, mode=('wrap', 'nearest'))) + gap)

    def at(self, a, t, r): a = np.radians(a); return self.o + np.multiply.outer(t, self.y) + np.multiply.outer(np.sin(a) * r, self.x) + np.multiply.outer(np.cos(a) * r, self.z)
    def locate(self, p): q = p - self.o; x, y, z = q @ self.x, q @ self.y, q @ self.z; return np.degrees(np.arctan2(x, z)) % 360, y, np.hypot(x, z)
    def radius(self, p): a, t, _ = self.locate(p); return self.table(self.body).ev(a, np.clip(t, self.t[0], self.t[-1]))


class Wrap:
    """A drawing board wrapped round a limb. Draw in degrees from `face` and percent of the way up."""
    def __init__(self, limb, table, face=0): self.limb, self.table, self.face = limb, table, face; self.mm = np.radians(float(table(np.arange(0, 360, 10), limb.length * np.linspace(.15, .85, 8)).mean())); self.L = limb.length / 100
    def raw(self, p, h):
        a = p[:, 0] / self.mm + self.face; t = p[:, 1]; c = np.clip(t, self.limb.t[0], self.limb.t[-1]); return self.limb.at(a, t, self.table.ev(a % 360, c) + h)
    def __call__(self, p, h):
        e = .6; n = np.cross(self.raw(p + [e, 0], 0) - self.raw(p - [e, 0], 0), self.raw(p + [0, e], 0) - self.raw(p - [0, e], 0)); return self.raw(p, 0) + n / np.linalg.norm(n, axis=1)[:, None] * np.asarray(h)[:, None]
    def pts(self, q): return [(x * self.mm, y * self.L) for x, y in q]
    def any(self, q, r=3): return soft(Polygon(self.pts(q)), r)
    def half(self, q, r=3): return self.any([*q, *[(-x, y) for x, y in q[::-1]]], r)
    def both(self, q, r=3): return shapely.union_all([self.any(q, r), self.any([(-x, y) for x, y in q], r)])
    def line(self, *q): return LineString(self.pts(q))
    def lines(self, *q): return shapely.union_all([self.line(*q), self.line(*[(-x, y) for x, y in q])])
    def dot(self, x, y): return self.pts([(x, y)])[0]
    def disc(self, x, y, r): return Point(self.dot(x, y)).buffer(r, quad_segs=8)
    def slots(self, x, *ys, tall=26, wide=5):
        """Slots for 25 mm elastic straps near both side edges."""
        out = []
        for y in ys:
            for s in (1, -1): cx, cy = self.dot(s * x, y); out.append(soft(shapely.box(cx - wide / 2, cy - tall / 2, cx + wide / 2, cy + tall / 2), 1))
        return out


class Dome:
    """A drawing board over a rounded shape, drawn from one side. `shape` is negative inside, and drawings are in millimetres."""
    def __init__(self, middle, shape, facing, size, up=(0, 1, 0)):
        self.c, self.f, self.size = np.asarray(middle, float), shape, size; self.z = unit(facing); self.x = unit(np.cross(up, self.z)); self.y = np.cross(self.z, self.x)
    def cast(self, d):
        lo, hi = np.zeros(len(d)), np.full(len(d), self.size * 4.0)
        for _ in range(30): m = (lo + hi) / 2; k = self.f(d * m[:, None]) < 0; lo, hi = np.where(k, m, lo), np.where(k, hi, m)
        return hi
    def aim(self, p): h = np.hypot(p[:, 0], p[:, 1]) + 1e-9; w = np.minimum(h / self.size, 3.1); s = np.sin(w) / h; return self.z * np.cos(w)[:, None] + self.x * (p[:, 0] * s)[:, None] + self.y * (p[:, 1] * s)[:, None]
    def raw(self, p): d = self.aim(p); return self.c + d * self.cast(d)[:, None]
    def __call__(self, p, h):
        e = .6; n = np.cross(self.raw(p + [e, 0]) - self.raw(p - [e, 0]), self.raw(p + [0, e]) - self.raw(p - [0, e])); return self.raw(p) + n / np.linalg.norm(n, axis=1)[:, None] * np.asarray(h)[:, None]
    def flat(self, q):
        """Where points in space, given relative to the middle, land on the drawing."""
        d = q / np.linalg.norm(q, axis=1)[:, None]; w = np.arccos(np.clip(d @ self.z, -1, 1)); x, y = d @ self.x, d @ self.y; s = np.hypot(x, y) + 1e-12; return np.c_[x / s, y / s] * (w * self.size)[:, None]
    def seen(self, q, side=2):
        """Turns points drawn straight on (side 2: from the front, side 0: from the left) into points on the drawing."""
        q = np.asarray(q, float); q = np.concatenate([a + (b - a) * np.linspace(0, 1, 9)[:-1, None] for a, b in zip(q, np.roll(q, -1, 0))]); lo, hi = np.zeros(len(q)), np.full(len(q), 400.0); sign = np.sign(self.z[side]) or 1
        P = lambda d: np.c_[q[:, 0], q[:, 1], d * sign] if side == 2 else np.c_[d * sign, q[:, 1], q[:, 0]]
        for _ in range(30): m = (lo + hi) / 2; k = self.f(P(m)) < 0; lo, hi = np.where(k, m, lo), np.where(k, hi, m)
        return self.flat(P(hi))
    def any(self, q, r=3): return soft(Polygon(q), r)
    def half(self, q, r=3): return self.any([*q, *[(-x, y) for x, y in q[::-1]]], r)
    def both(self, q, r=3): return shapely.union_all([self.any(q, r), self.any([(-x, y) for x, y in q], r)])
    def line(self, *q): return LineString(q)
    def lines(self, *q): return shapely.union_all([self.line(*q), self.line(*[(-x, y) for x, y in q])])
    def slots(self, x, y, tall=26, wide=5): return [soft(shapely.box(s * x - wide / 2, y - tall / 2, s * x + wide / 2, y + tall / 2), 1) for s in (1, -1)]


def lump(w, h, d, n=2.3, front=None): return lambda p: np.abs(p[:, 0] / w) ** n + np.abs(p[:, 1] / h) ** n + np.abs(p[:, 2] / np.where(p[:, 2] > 0, front or d, d)) ** n - 1
def bump(a, t, at, turn, wide, tall): return np.exp(-((a - at) / turn) ** 2 - ((t - wide) / tall) ** 2)


def region(d, test, step=2.0, reach=250):
    """The part of a drawing where test(points relative to the middle) is negative, traced to a smooth outline."""
    v = np.arange(-reach, reach + step, step); X, Y = np.meshgrid(v, v, indexing='ij'); p = np.c_[X.ravel(), Y.ravel()]; f = test(d.raw(p) - d.c).reshape(X.shape); f[np.hypot(X, Y) > reach] = 9
    loops = [Polygon(c * step - reach) for c in find_contours(np.pad(f, 1, constant_values=9), 0) if len(c) > 12]; loops = [(l.buffer(0)) for l in loops]; big = max(loops, key=lambda g: g.area)
    for l in loops:
        if l is not big and big.contains(l.representative_point()): big = big.difference(l)
    return big.simplify(.25)
