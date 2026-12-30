import type { V3 } from '../core/structure'
import { outline, solid, type Field, type Mesh, type Plate, type Surface } from './shell'

/** Your measurements. Height is in centimetres, and so are the distances round you. */
export interface Body { height: number; head: number; chest: number; waist: number; arm: number; forearm: number; thigh: number; calf: number; foot: number }
/** Starting guesses for a height. They're only somewhere to start: measure yourself before printing. */
export const guess = (height: number): Body => { const k = height / 178, r = (v: number) => Math.round(v * k); return { height, head: 57, chest: r(100), waist: r(86), arm: r(32), forearm: r(28), thigh: r(56), calf: r(38), foot: r(27) } }
export const LIMITS: Record<keyof Body, [number, number]> = { height: [120, 210], head: [48, 66], chest: [60, 150], waist: [50, 150], arm: [18, 55], forearm: [16, 42], thigh: [32, 85], calf: [22, 58], foot: [18, 34] }

export const PIECES = [
  ['helmet', 'Helmet', 'Face, frame and back'], ['chest', 'Chest', 'With the light'], ['back', 'Back', 'Two plates'], ['belly', 'Stomach', 'Bands that bend with you'], ['belt', 'Belt', 'Front and back'],
  ['shoulder', 'Shoulders', 'Left and right'], ['arm', 'Upper arms', 'Left and right'], ['forearm', 'Forearms', 'Left and right'], ['hand', 'Hands', 'Left and right'],
  ['thigh', 'Thighs', 'Left and right'], ['knee', 'Knees', 'Left and right'], ['shin', 'Shins', 'Left and right'], ['boot', 'Boots', 'Fit over a shoe'],
] as const
export type PieceId = typeof PIECES[number][0]
export type Role = 'main' | 'trim' | 'light'
/** How a part sits on the body: its own x, y and z directions, then where its origin goes. */
export type Place = [V3, V3, V3, V3]
export interface Part extends Plate { id: string; name: string; piece: PieceId; role: Role; place: Place; pair: boolean; grid?: number }
/** The person underneath. Drawn on screen, never printed. */
export interface Limb { surface: Surface; place: Place; pair: boolean }

const GAP = 8, HEADROOM = 13, RAD = Math.PI / 180
const pow = (v: number, n: number) => Math.abs(v) ** n

// ---- Limbs and torso: rings stacked along a line ----
/** Height, half width, depth in front, depth behind, then shifts sideways and forwards. */
type Ring = [number, number, number, number, number?, number?]
interface Tube { ring(y: number): number[]; n: number; length: number; mid: number }
function tube(rings: Ring[], n: number, gap: number): Tube {
  const full = rings.map(r => [r[0], r[1] + gap, r[2] + gap, r[3] + gap, r[4] ?? 0, r[5] ?? 0]), last = full.length - 1
  const ring = (y: number) => {
    let i = 0; while (i < last - 1 && y > full[i + 1][0]) i++
    const p = full[Math.max(0, i - 1)], a = full[i], b = full[i + 1], q = full[Math.min(last, i + 2)], h = b[0] - a[0], t = Math.max(0, Math.min(1, (y - a[0]) / h))
    return a.map((_, k) => { const m0 = i ? (b[k] - p[k]) / (b[0] - p[0]) * h : b[k] - a[k], m1 = i < last - 1 ? (q[k] - a[k]) / (q[0] - a[0]) * h : b[k] - a[k]; return (2 * t ** 3 - 3 * t * t + 1) * a[k] + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * b[k] + (t ** 3 - t * t) * m1 })
  }
  return { ring, n, length: full[last][0], mid: full.reduce((s, r) => s + (r[1] * 2 + r[2] + r[3]) / 4, 0) / full.length }
}
function onTube(t: Tube, angle: number, y: number): V3 {
  const [, w, f, b, x, z] = t.ring(y), s = Math.sin(angle), c = Math.cos(angle), r = (pow(s / w, t.n) + pow(c / (c > 0 ? f : b), t.n)) ** (-1 / t.n)
  return [x + r * s, y, z + r * c]
}
/** Distance round a ring, for checking the fit. */
export function round(t: Tube, y: number) { let d = 0, p = onTube(t, 0, y); for (let i = 1; i <= 180; i++) { const q = onTube(t, i * Math.PI / 90, y); d += Math.hypot(q[0] - p[0], q[2] - p[2]); p = q } return d }
/** Grows or shrinks rings so the distance round one of them matches yours. */
function fitted(rings: Ring[], n: number, at: number, cm: number): Ring[] { const k = cm * 10 / round(tube(rings, n, 0), at); return rings.map(([y, w, f, b, x = 0, z = 0]) => [y, w * k, f * k, b * k, x * k, z * k]) }

/** Draw on a tube in degrees round from `face` and percent of the way up. */
function wrap(t: Tube, face: number) {
  const mm = t.mid * RAD, L = t.length / 100
  const surface = (reach: number, from: number, to: number): Surface => ({ at: (a, b) => onTube(t, face * RAD + a / t.mid, Math.max(0, Math.min(t.length, b))), box: [-reach * mm, reach * mm, from * L, to * L] })
  const half = (pts: [number, number][], r = 4): Field => { const f = outline([...pts, ...pts.slice().reverse().map(([x, y]) => [-x, y] as [number, number])].map(([x, y]) => [x * mm, y * L]), 0), g = inset(f, r); return q => g(q.a, q.b) }
  const any = (pts: [number, number][], r = 4): Field => { const f = inset(outline(pts.map(([x, y]) => [x * mm, y * L])), r); return q => f(q.a, q.b) }
  const both = (pts: [number, number][], r = 4): Field => { const f = any(pts, r); return q => f({ ...q, a: Math.abs(q.a) }) }
  const level = (y: number, tilt = 0): Field => q => q.b - y * L - Math.abs(q.a) * tilt
  /** Four slots near the side edges for elastic straps. */
  const straps = (deg: number, ...ys: number[]): Field[] => ys.map(y => q => Math.max(Math.abs(Math.abs(q.a) - deg * mm) - 2.5, Math.abs(q.b - y * L) - 13))
  return { surface, half, any, both, level, straps }
}
/** Softens an outline without moving its straight edges much. */
const inset = (f: (x: number, y: number) => number, r: number) => (x: number, y: number) => {
  // A few samples round a small circle blunt the sharp corners.
  let m = -Infinity; for (let i = 0; i < 8; i++) m = Math.max(m, f(x + r * Math.cos(i * Math.PI / 4), y + r * Math.sin(i * Math.PI / 4))); return m - r
}

// ---- Helmet, shoulders and knees: a rounded lump, drawn on from one side ----
type Shape = (p: V3) => number
/** Where a ray from the middle leaves the lump. */
function cast(f: Shape, d: V3, far: number) { let lo = 0, hi = far; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (f([d[0] * m, d[1] * m, d[2] * m]) < 0) lo = m; else hi = m } return hi }
function dome(f: Shape, facing: V3, size: number, reach: number): Surface {
  const l = Math.hypot(...facing), z = facing.map(v => v / l) as V3, k = Math.hypot(z[2], z[0]), x: V3 = [z[2] / k, 0, -z[0] / k], y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]
  return { box: [-reach, reach, -reach, reach], at: (a, b) => { const h = Math.hypot(a, b) || 1e-9, w = Math.min(h / size, 3.1), s = Math.sin(w) / h, c = Math.cos(w), d = [0, 1, 2].map(i => z[i] * c + (x[i] * a + y[i] * b) * s) as V3, r = cast(f, d, size * 4); return [d[0] * r, d[1] * r, d[2] * r] } }
}
const skull = (k: number, gap: number): Shape => {
  const top = 108 * k + gap, W = 77 * k + gap, F = 100 * k + gap, B = 98 * k + gap
  return ([x, y, z]) => {
    if (y >= top) return 1
    const cap = y > 0 ? (1 - (y / top) ** 2.3) ** (1 / 2.3) : 1, v = Math.max(0, -y) / (130 * k)
    // The jaw narrows and comes forward. The back tucks in to the neck.
    const w = W * cap * (1 - 0.27 * v ** 1.8), d = z > 0 ? F * cap * (1 - 0.1 * v ** 2) : B * cap * (1 - 0.3 * v ** 1.6)
    return pow(x / w, 2.35) + pow(z / d, 2.35) - 1
  }
}
const lump = (w: number, h: number, d: number, n = 2.3): Shape => ([x, y, z]) => pow(x / w, n) + pow(y / h, n) + pow(z / d, n) - 1

const turned = (deg: number, o: V3): Place => { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [[c, s, 0], [-s, c, 0], [0, 0, 1], o] }
/** The same, but moves the origin so that `top` along its length lands on the joint. */
const hung = (deg: number, joint: V3, top: number): Place => { const p = turned(deg, joint); return [p[0], p[1], p[2], [joint[0] - p[1][0] * top, joint[1] - p[1][1] * top, joint[2]]] }
export const placed = ([x, y, z, o]: Place, p: V3): V3 => [0, 1, 2].map(k => x[k] * p[0] + y[k] * p[1] + z[k] * p[2] + o[k]) as V3
const max = (...f: Field[]): Field => q => { let m = -Infinity; for (const g of f) m = Math.max(m, g(q)); return m }
const not = (f: Field, gap = 0): Field => q => gap - f(q)

export function armour(b: Body): { parts: Part[]; limbs: Limb[]; light: V3; fit: { name: string; round: number }[] } {
  const H = b.height * 10, parts: Part[] = [], limbs: Limb[] = []
  const part = (piece: PieceId, id: string, name: string, role: Role, place: Place, pair: boolean, plate: Omit<Part, 'id' | 'name' | 'piece' | 'role' | 'place' | 'pair'>) => { parts.push({ id: `${piece}-${id}`, name, piece, role, place, pair, ...plate }) }
  const ball = (r: V3, place: Place, pair = true) => { limbs.push({ surface: dome(lump(...r), [0, 1, 0.01], r[0], r[0] * 3.1), place, pair }) }
  const flesh = (rings: Ring[], n: number, place: Place, pair: boolean) => { const t = tube(rings, n, 0); limbs.push({ surface: wrap(t, 0).surface(180, 0, 100), place, pair }) }

  // ---- Torso ----
  const base = 0.455 * H, Y = (f: number) => f * H - base, s = H / 1780, chestY = Y(0.755), waistY = Y(0.625)
  let torso: Ring[] = [[0, 118, 78, 92], [Y(0.48), 160, 100, 118], [Y(0.52), 172, 108, 122], [Y(0.57), 158, 108, 104], [waistY, 143, 106, 94], [Y(0.69), 156, 118, 104], [chestY, 176, 134, 114], [Y(0.795), 178, 122, 112], [Y(0.818), 166, 96, 100], [Y(0.838), 116, 76, 84, 0, -6], [Y(0.862), 66, 58, 62, 0, -4]]
  const kc = b.chest * 10 / round(tube(torso, 2.4, 0), chestY), kw = b.waist * 10 / round(tube(torso, 2.4, 0), waistY)
  torso = torso.map(([y, w, f, k, x, z]) => { const t = Math.max(0, Math.min(1, (y - waistY) / (chestY - waistY))), m = y < waistY ? kw + (kc - kw) * 0.4 * Math.min(1, (waistY - y) / (0.1 * H)) : kw + (kc - kw) * t; return [y, w * m, f * m, k * m, x, z] })
  const at0: Place = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, base, 0]], T = tube(torso, 2.4, GAP), front = wrap(T, 0), behind = wrap(T, 180), pc = (f: number) => Y(f) / T.length * 100
  flesh(torso, 2.4, at0, false)
  const lampY = chestY + 0.004 * H, hex = (r: number): Field => { const f = outline([0, 1, 2, 3, 4, 5].map(i => [r * Math.sin(i * 60 * RAD), lampY + r * Math.cos(i * 60 * RAD)] as [number, number])); return q => f(q.a, q.b) }
  part('chest', 'plate', 'Chest plate', 'main', at0, false, {
    grid: 5, surface: front.surface(96, 55, 98), shape: max(front.half([[0, pc(.7)], [26, pc(.688)], [50, pc(.70)], [84, pc(.715)], [80, pc(.745)], [62, pc(.775)], [52, pc(.832)], [30, pc(.838)], [16, pc(.822)], [0, pc(.815)]], 5), not(hex(33 * s))),
    tiers: [{ area: front.both([[13, pc(.722)], [44, pc(.716)], [66, pc(.738)], [56, pc(.772)], [44, pc(.812)], [24, pc(.812)], [20, pc(.785)]], 5), up: 9, slope: 8 }, { area: max(hex(48 * s), not(hex(33 * s))), up: 5.5, slope: 2.5 }],
    lines: [front.both([[30, pc(.735)], [50, pc(.734)], [54, pc(.748)], [34, pc(.75)]], 2)], slots: front.straps(76, pc(.727)),
  })
  part('chest', 'lamp', 'Light cover', 'light', at0, false, { surface: { ...front.surface(30, 60, 90), box: [-50 * s, 50 * s, lampY - 50 * s, lampY + 50 * s] }, shape: hex(31.5 * s), thick: 2.4, grid: 5, tiers: [{ area: hex(17 * s), up: 2, slope: 2 }] })
  part('chest', 'collar', 'Collar', 'trim', at0, false, { surface: front.surface(80, 85, 100), shape: front.half([[0, pc(.82)], [15, pc(.827)], [31, pc(.843)], [60, pc(.838)], [66, pc(.85)], [40, pc(.858)], [16, pc(.848)], [0, pc(.838)]], 3), grid: 5 })
  const bands: [number, number, Role][] = [[.655, .684, 'trim'], [.624, .651, 'main'], [.594, .62, 'trim']]
  bands.forEach(([lo, hi, role], i) => {
    part('belly', `band${i + 1}`, `Stomach band ${i + 1}`, role, at0, false, { surface: front.surface(60, 25, 65), shape: front.half([[0, pc(lo)], [30, pc(lo + .004)], [43, pc(lo + .008)], [46, pc(hi + .008)], [30, pc(hi + .004)], [0, pc(hi)]], 4), tiers: [{ area: front.both([[5, pc(lo + .006)], [26, pc(lo + .008)], [30, pc(hi - .003)], [6, pc(hi - .006)]], 3), up: 2.5 }], slots: front.straps(39, pc((lo + hi) / 2 + .008)) })
    part('belly', `side${i + 1}`, `Side band ${i + 1}`, role === 'main' ? 'trim' : 'main', at0, true, { surface: wrap(T, 74).surface(40, 25, 70), shape: wrap(T, 74).any([[-26, pc(lo + .01)], [28, pc(lo + .018)], [28, pc(hi + .018)], [-23, pc(hi + .01)]], 4), slots: wrap(T, 74).straps(20, pc((lo + hi) / 2 + .014)) })
  })
  part('belt', 'front', 'Belt front', 'main', at0, false, { surface: front.surface(92, 0, 40), shape: front.half([[0, pc(.505)], [16, pc(.515)], [34, pc(.545)], [84, pc(.552)], [84, pc(.592)], [46, pc(.598)], [30, pc(.594)], [0, pc(.59)]], 5), tiers: [{ area: front.half([[0, pc(.522)], [13, pc(.53)], [19, pc(.56)], [15, pc(.582)], [0, pc(.582)]], 4), up: 4, slope: 4 }, { area: front.both([[50, pc(.56)], [76, pc(.56)], [76, pc(.588)], [54, pc(.588)]], 3), up: 6, slope: 3 }], slots: front.straps(80, pc(.572)) })
  part('belt', 'back', 'Belt back', 'main', at0, false, { surface: behind.surface(92, 0, 40), shape: behind.half([[0, pc(.53)], [30, pc(.545)], [84, pc(.552)], [84, pc(.592)], [0, pc(.6)]], 5), tiers: [{ area: behind.both([[16, pc(.555)], [44, pc(.558)], [44, pc(.587)], [16, pc(.59)]], 3), up: 5, slope: 3 }], slots: behind.straps(80, pc(.572)) })
  part('back', 'upper', 'Upper back', 'main', at0, false, { surface: behind.surface(96, 50, 100), shape: behind.half([[0, pc(.69)], [40, pc(.70)], [86, pc(.715)], [84, pc(.745)], [64, pc(.775)], [54, pc(.828)], [30, pc(.842)], [0, pc(.848)]], 5), tiers: [{ area: behind.both([[10, pc(.715)], [46, pc(.722)], [58, pc(.76)], [42, pc(.815)], [12, pc(.825)]], 5), up: 8, slope: 8 }, { area: behind.half([[0, pc(.70)], [4, pc(.70)], [4, pc(.838)], [0, pc(.838)]], 2), up: 4 }], lines: [behind.both([[20, pc(.74)], [40, pc(.745)], [44, pc(.765)], [22, pc(.762)]], 2)], slots: behind.straps(78, pc(.727)) })
  part('back', 'lower', 'Lower back', 'trim', at0, false, { surface: behind.surface(66, 25, 62), shape: behind.half([[0, pc(.606)], [36, pc(.606)], [46, pc(.63)], [40, pc(.692)], [0, pc(.684)]], 5), tiers: [{ area: behind.half([[0, pc(.612)], [8, pc(.612)], [11, pc(.65)], [8, pc(.676)], [0, pc(.676)]], 3), up: 4 }], lines: [behind.level(pc(.632)), behind.level(pc(.658))], slots: behind.straps(37, pc(.645)) })

  // ---- Head ----
  const k = b.head / 57, headY = H - 112 * k, onHead: Place = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, headY, 6]], S = skull(k, HEADROOM), drawn = (pts: [number, number][], side: 'front' | 'side' = 'front', r = 3): Field => { const f = inset(outline(pts), r); return side === 'front' ? q => f(Math.abs(q.p[0]) / k, q.p[1] / k) * k : q => f(q.p[2] / k, q.p[1] / k) * k }
  const mirrorX = (pts: [number, number][]): [number, number][] => [...pts, ...pts.slice().reverse().map(([x, y]) => [-x, y] as [number, number])]
  const face = drawn(mirrorX([[0, 64], [20, 74], [48, 70], [61, 38], [66, 4], [60, -44], [40, -92], [24, -104], [0, -106]]), 'front', 4), eye = drawn([[17, 1], [55, 15], [57, 27], [44, 24], [19, 12]], 'front', 1)
  part('helmet', 'face', 'Face plate', 'trim', onHead, false, {
    surface: dome(S, [0, -0.1, 1], 105 * k, 150 * k), grid: 3.6, shape: max(face, not(eye), q => 10 - q.p[2]),
    tiers: [{ area: drawn(mirrorX([[0, 20], [10, 28], [52, 40], [46, 62], [18, 66], [0, 57]]), 'front', 3), up: 4, slope: 5 }, { area: drawn([[20, -8], [56, 2], [56, -30], [40, -52], [30, -40]], 'front', 3), up: 3.5, slope: 5 }, { area: drawn(mirrorX([[0, -72], [22, -70], [27, -80], [18, -98], [0, -100]]), 'front', 3), up: 4, slope: 4 }],
    lines: [q => Math.max(Math.abs(q.p[0]) - 0.2, Math.abs(q.p[1] + 26 * k) - 34 * k)],
  })
  const cutoff: Field = q => -118 * k + 0.16 * q.p[2] - q.p[1], seam: Field = q => q.p[2] + 14 * k - 0.12 * q.p[1], disc = (r: number): Field => q => q.p[2] > 90 ? 99 : Math.hypot(q.p[2] - 2 * k, q.p[1] + 4 * k) - r * k
  const ridge = (w: number): Field => q => q.p[1] > 20 * k ? Math.abs(q.p[0]) - w * k : 99
  part('helmet', 'eyes', 'Eye covers', 'light', onHead, false, { surface: dome(S, [0, 0.1, 1], 105 * k, 80 * k), grid: 3, thick: 1.8, shape: q => eye(q) + 0.8 })
  part('helmet', 'frame', 'Helmet frame', 'main', onHead, false, { surface: dome(S, [0, 0, 1], 105 * k, 230 * k), grid: 5.5, shape: max(not(face, 1.2), not(seam, 0.6), cutoff), tiers: [{ area: ridge(13), up: 3.5, slope: 4 }, { area: disc(27), up: 4, slope: 3 }, { area: disc(15), up: 2.5 }] })
  part('helmet', 'back', 'Helmet back', 'main', onHead, false, { surface: dome(S, [0, 0, -1], 105 * k, 230 * k), grid: 5.5, shape: max(q => seam(q) + 0.6, cutoff), tiers: [{ area: ridge(13), up: 3.5, slope: 4 }, { area: disc(27), up: 4, slope: 3 }, { area: disc(15), up: 2.5 }], lines: [q => q.p[1] + 52 * k, q => q.p[1] + 78 * k] })
  limbs.push({ surface: dome(skull(k, 0), [0, 0, 1], 105 * k, 322 * k), place: onHead, pair: false })
  flesh([[0, 60 * s, 58 * s, 60 * s], [70 * s, 55 * s, 52 * s, 56 * s]], 2, turned(0, [0, 0.835 * H, -4]), false)

  // ---- Arms. Drawn as the wearer's left, then mirrored. The outside of the arm is 90 degrees. ----
  const wide = 176 * kc + GAP, joint: V3 = [Math.max(0.108 * H, wide + 14), 0.806 * H, -4], La = 0.186 * H, Lf = 0.146 * H, Lh = 0.104 * H, armR = b.arm * 10 / 2 / Math.PI
  const upper = fitted([[0, 42, 44, 42], [La * .3, 46, 48, 46], [La * .62, 50, 54, 52], [La, 48, 52, 50]], 2.1, La * .62, b.arm), A = tube(upper, 2.1, GAP), onArm = hung(9, joint, La), out = wrap(A, 90), ins = wrap(A, -90)
  flesh(upper, 2.1, onArm, true); ball([armR * 1.12, armR * 1.2, armR * 1.1], turned(9, joint)); ball([upper[0][1], upper[0][1], upper[0][2]], turned(0, placed(onArm, [0, 0, 0])))
  part('arm', 'outer', 'Upper arm, outside', 'trim', onArm, true, { surface: out.surface(100, 4, 80), shape: out.half([[0, 9], [40, 14], [84, 14], [84, 62], [40, 72], [0, 72]], 5), tiers: [{ area: out.half([[0, 18], [26, 23], [42, 40], [30, 62], [0, 64]], 5), up: 3.5, slope: 4 }], slots: out.straps(74, 24, 50) })
  part('arm', 'inner', 'Upper arm, inside', 'main', onArm, true, { surface: ins.surface(100, 4, 80), shape: ins.half([[0, 20], [84, 14], [84, 62], [0, 56]], 5), slots: ins.straps(74, 24, 50) })
  const cap = lump(armR * 1.35 + GAP + 12, armR * 1.5 + 34 * s, armR * 1.5 + GAP + 16), onCap = turned(9, [joint[0] - 4, joint[1] - 22 * s, joint[2]]), cr = armR + 58 * s
  const dotted = (pts: [number, number][], r = 5): Field => { const f = inset(outline(pts.map(([x, y]) => [x * cr / 100, y * cr / 100])), r); return q => f(q.a, q.b) }
  part('shoulder', 'cap', 'Shoulder cap', 'main', onCap, true, { surface: dome(cap, [1, 0.62, 0], cr, 170 * cr / 100), shape: dotted([[-78, 84], [78, 84], [104, 30], [88, -48], [36, -88], [-36, -88], [-88, -48], [-104, 30]], 7), tiers: [{ area: dotted([[-52, 60], [52, 60], [74, 20], [60, -34], [24, -62], [-24, -62], [-60, -34], [-74, 20]], 6), up: 8, slope: 7 }], lines: [dotted([[-30, 40], [30, 40], [44, 10], [0, -38], [-44, 10]], 3)], slots: [q => Math.max(Math.abs(Math.abs(q.a) - .8 * cr) - 13, Math.abs(q.b - .05 * cr) - 2.5)] })
  const elbow = placed(onArm, [0, 0, 0]), lower = fitted([[0, 29, 26, 25], [Lf * .3, 35, 34, 33], [Lf * .75, 45, 45, 44], [Lf, 42, 44, 42]], 2.1, Lf * .75, b.forearm), F = tube(lower, 2.1, GAP), onFore = hung(6, elbow, Lf), fo = wrap(F, 90), fi = wrap(F, -90)
  flesh(lower, 2.1, onFore, true)
  part('forearm', 'outer', 'Forearm, outside', 'main', onFore, true, { surface: fo.surface(100, 0, 100), shape: fo.half([[0, 3], [86, 6], [86, 74], [54, 84], [24, 97], [0, 97]], 5), tiers: [{ area: fo.half([[0, 10], [20, 12], [40, 40], [40, 70], [20, 88], [0, 90]], 5), up: 9, slope: 7 }], lines: [fo.half([[0, 26], [12, 30], [20, 48], [14, 70], [0, 74]], 2)], slots: fo.straps(74, 20, 58) })
  part('forearm', 'inner', 'Forearm, inside', 'trim', onFore, true, { surface: fi.surface(100, 0, 100), shape: fi.half([[0, 6], [86, 6], [86, 74], [50, 78], [0, 68]], 5), tiers: [{ area: fi.half([[0, 14], [34, 14], [46, 60], [0, 60]], 4), up: 3 }], slots: fi.straps(74, 20, 58) })
  const wrist = placed(onFore, [0, 0, 0]), hs = Lf / 260, hand: Ring[] = [[0, 12 * hs, 38 * hs, 36 * hs], [Lh * .3, 14 * hs, 42 * hs, 40 * hs], [Lh * .55, 15 * hs, 44 * hs, 40 * hs]].map(r => r as Ring), palm: Ring[] = [...hand, [Lh * .8, 17 * hs, 38 * hs, 34 * hs], [Lh, 18 * hs, 28 * hs, 26 * hs]], onHand = hung(4, wrist, Lh), P = tube(palm, 2.6, 4), ho = wrap(P, 90)
  flesh(palm, 2.6, hung(4, wrist, Lh), true)
  for (let i = 0; i < 4; i++) { const l = [70, 84, 80, 60][i] * hs, r = 9.5 * hs; flesh([[0, 3, 3, 3], [r * .5, r * .75, r * .75, r * .75], [r, r, r, r], [l, r * 1.1, r * 1.1, r * 1.1]], 2, hung(-4, placed(onHand, [0, 6 * hs, (-30 + i * 20.5) * hs]), l), true) }
  flesh([[0, 3, 3, 3], [6 * hs, 9 * hs, 9 * hs, 9 * hs], [62 * hs, 12 * hs, 12 * hs, 12 * hs]], 2, (() => { const p = placed(onHand, [-4 * hs, 74 * hs, 34 * hs]), a = 32 * RAD, c = Math.cos(a), z = Math.sin(a), L = 62 * hs; return [[1, 0, 0], [0, c, -z], [0, z, c], [p[0], p[1] - c * L, p[2] + z * L]] as Place })(), true)
  part('hand', 'back', 'Back of hand', 'main', onHand, true, { surface: ho.surface(84, 0, 90), grid: 5, thick: 2.8, shape: ho.half([[0, 6], [44, 8], [56, 30], [50, 78], [0, 82]], 4), tiers: [{ area: ho.half([[0, 26], [30, 30], [34, 62], [0, 70]], 4), up: 3 }], slots: ho.straps(45, 45) })

  // ---- Legs ----
  const hip: V3 = [Math.max(0.054 * H, b.thigh * 10 / 2 / Math.PI + GAP + 6), 0.532 * H, -2], Lt = 0.247 * H, Ls = 0.238 * H, thigh = fitted([[0, 56, 58, 56], [Lt * .25, 63, 68, 64], [Lt * .7, 82, 86, 84], [Lt, 88, 92, 96]], 2.1, Lt * .8, b.thigh), Q = tube(thigh, 2.1, GAP), onThigh = hung(2, hip, Lt), tf = wrap(Q, 22), tb = wrap(Q, 202)
  flesh(thigh, 2.1, onThigh, true); ball([thigh[3][1], thigh[3][1] * .9, thigh[3][2]], turned(2, hip)); ball([thigh[0][1], thigh[0][1], thigh[0][2]], turned(0, placed(onThigh, [0, 0, 0])))
  part('thigh', 'front', 'Thigh, front', 'trim', onThigh, true, { surface: tf.surface(100, 6, 92), shape: tf.any([[0, 14], [34, 17], [86, 17], [86, 78], [40, 86], [0, 78], [-40, 70], [-86, 62], [-86, 17], [-34, 17]], 6), tiers: [{ area: tf.any([[0, 22], [28, 26], [44, 48], [34, 78], [0, 70], [-34, 62], [-44, 44], [-28, 26]], 6), up: 7, slope: 7 }], lines: [tf.any([[0, 32], [16, 36], [24, 50], [16, 64], [-14, 58], [-22, 46], [-14, 35]], 2)], slots: tf.straps(75, 28, 54) })
  part('thigh', 'back', 'Thigh, back', 'main', onThigh, true, { surface: tb.surface(100, 6, 92), shape: tb.any([[0, 20], [86, 17], [86, 62], [0, 66], [-86, 78], [-86, 17]], 6), tiers: [{ area: tb.half([[0, 27], [40, 26], [46, 54], [0, 58]], 5), up: 3 }], slots: tb.straps(75, 28, 54) })
  const kneeAt = placed(onThigh, [0, 0, 0]), calf = fitted([[0, 38, 38, 42], [Ls * .3, 44, 44, 50], [Ls * .68, 57, 54, 68], [Ls, 54, 56, 56]], 2.1, Ls * .68, b.calf), C = tube(calf, 2.1, GAP), onShin = hung(0.5, kneeAt, Ls), sf = wrap(C, 0), sb = wrap(C, 180), kr = Math.max(thigh[0][1], calf[3][1]) + GAP + 4
  flesh(calf, 2.1, onShin, true)
  const pad = lump(kr * 1.02, kr * 1.35, kr * 1.06), kd = (pts: [number, number][], r = 5): Field => { const f = inset(outline(pts.map(([x, y]) => [x * kr / 100, y * kr / 100])), r); return q => f(q.a, q.b) }
  part('knee', 'cap', 'Knee cap', 'main', turned(1, [kneeAt[0], kneeAt[1] + 4, kneeAt[2] + 4]), true, { surface: dome(pad, [0, 0, 1], kr, 130 * kr / 100), shape: kd([[-40, 84], [40, 84], [84, 40], [92, -8], [46, -62], [0, -86], [-46, -62], [-92, -8], [-84, 40]], 6), tiers: [{ area: kd([[-26, 58], [26, 58], [48, 18], [28, -34], [0, -52], [-28, -34], [-48, 18]], 5), up: 6, slope: 5 }], slots: [q => Math.max(Math.abs(Math.abs(q.a) - .74 * kr) - 2.5, Math.abs(q.b - .12 * kr) - 13)] })
  part('shin', 'front', 'Shin, front', 'main', onShin, true, { surface: sf.surface(100, 4, 96), shape: sf.half([[0, 8], [30, 12], [86, 14], [86, 72], [50, 80], [34, 76], [0, 70]], 6), tiers: [{ area: sf.half([[0, 14], [16, 17], [30, 42], [34, 68], [0, 63]], 5), up: 8, slope: 7 }, { area: sf.both([[48, 26], [74, 26], [74, 60], [54, 62]], 4), up: 3 }], lines: [sf.half([[0, 24], [9, 27], [15, 42], [13, 55], [0, 53]], 2)], slots: sf.straps(79, 22, 66) })
  part('shin', 'back', 'Calf', 'trim', onShin, true, { surface: sb.surface(100, 4, 96), shape: sb.half([[0, 18], [86, 14], [86, 72], [0, 78]], 6), tiers: [{ area: sb.both([[8, 30], [44, 30], [54, 66], [10, 70]], 5), up: 4, slope: 4 }], slots: sb.straps(78, 22, 66) })
  const ankle = placed(onShin, [0, 0, 0]), fl = b.foot * 10 + 28, fw = fl / 298, shoe: Ring[] = [[0, 4 * fw, 6 * fw, 6 * fw], [fl * .015, 24 * fw, 34 * fw, 36 * fw], [fl * .06, 34 * fw, 62 * fw, 42 * fw], [fl * .22, 38 * fw, 76 * fw, 42 * fw], [fl * .42, 41 * fw, 58 * fw, 42 * fw], [fl * .7, 50 * fw, 30 * fw, 42 * fw], [fl * .9, 43 * fw, 17 * fw, 42 * fw], [fl * .975, 28 * fw, 4 * fw, 38 * fw], [fl, 5 * fw, -8 * fw, 22 * fw]], B = tube(shoe, 2.5, 5), onFoot: Place = [[-1, 0, 0], [0, 0, 1], [0, 1, 0], [ankle[0], 47 * fw, ankle[2] - fl * .24]], bf = wrap(B, 0)
  flesh(shoe, 2.5, onFoot, true)
  part('boot', 'toe', 'Boot top', 'main', onFoot, true, { surface: bf.surface(125, 30, 100), shape: bf.half([[0, 47], [50, 44], [98, 48], [98, 98], [0, 98]], 4), tiers: [{ area: bf.half([[0, 55], [34, 54], [44, 72], [30, 88], [0, 90]], 4), up: 4, slope: 4 }], slots: bf.straps(92, 54) })
  part('boot', 'heel', 'Boot heel', 'trim', onFoot, true, { surface: bf.surface(175, 0, 50), shape: bf.both([[48, 2], [104, 2], [104, 45], [56, 41], [42, 20]], 4), tiers: [{ area: bf.both([[64, 10], [94, 10], [94, 36], [66, 34]], 3), up: 3 }], slots: bf.straps(98, 38) })

  const fit = [['chest', T, chestY], ['waist', T, waistY], ['arm', A, La * .62], ['forearm', F, Lf * .75], ['thigh', Q, Lt * .8], ['calf', C, Ls * .68]].map(([name, t, y]) => ({ name: name as string, round: round(t as Tube, y as number) }))
  return { parts, limbs, light: placed(at0, front.surface(1, 0, 1).at(0, lampY)), fit }
}

/** Meshes one part, in its own upright position. Give it cuts to print it in sections. */
export const forge = (p: Part, grid = p.grid ?? 9, cuts: Field[] = [], fine = false): Mesh => solid(p, grid, cuts, fine)
