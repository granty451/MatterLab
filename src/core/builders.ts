import { add, cross, directions, ELEMENT, findBonds, len, make, mul, sub, toCart, toFrac, unit, type Cell, type Structure, type V3 } from './structure'

export const CC = 1.42          // carbon to carbon in a graphite layer, Å (graphite card)
export const LAYER_GAP = 3.35   // between graphite layers, Å (graphite card)
const CH = 1.09                 // carbon to hydrogen, Å, the usual starting length
const VACUUM = 15
const S3 = Math.sqrt(3)

export function crystal(cell: Cell, atoms: [string, number, number, number][], repeat: V3 = [1, 1, 1]): Structure {
  return repeatCell(make(atoms.map(([el, x, y, z]) => [el, toCart(cell, [x, y, z])]), cell), repeat)
}

/** Copies the cell n times along each side. */
export function repeatCell(s: Structure, n: V3): Structure {
  if (!s.cell) return s
  const c = s.cell, out: [string, V3][] = []
  for (let x = 0; x < n[0]; x++) for (let y = 0; y < n[1]; y++) for (let z = 0; z < n[2]; z++) {
    const t = toCart(c, [x, y, z])
    for (const a of s.atoms) out.push([a.el, add(a.p, t)])
  }
  return make(out, [mul(c[0], n[0]), mul(c[1], n[1]), mul(c[2], n[2])], s.pbc)
}

/** Honeycomb positions covering a w by h rectangle. Zigzag edges run along x. */
function honeycomb(w: number, h: number, cc = CC): V3[] {
  const out: V3[] = [], ax = S3 * cc, ay = 3 * cc
  for (let i = 0; i < Math.round(w / ax); i++) for (let j = 0; j < Math.ceil(h / ay - 1e-6); j++)
    for (const [x, y] of [[0, 0.5], [0.5, 1], [0.5, 2], [0, 2.5]]) out.push([(i + x) * ax, j * ay + y * cc, 0])
  return out
}
export function graphene(nx: number, ny: number): Structure {
  const w = nx * S3 * CC, h = ny * 3 * CC
  return make(honeycomb(w, h).map(p => ['C', [p[0], p[1], VACUUM / 2]]), [[w, 0, 0], [0, h, 0], [0, 0, VACUUM]], [true, true, false])
}

/** Caps every carbon that has only two neighbours with a hydrogen. */
function passivate(s: Structure): Structure {
  const bonds = findBonds(s), degree = new Map<number, number>()
  for (const b of bonds) for (const k of [b.i, b.j]) degree.set(k, (degree.get(k) ?? 0) + 1)
  const extra: [string, V3][] = []
  s.atoms.forEach((a, i) => {
    if (degree.get(i) === 2) extra.push(['H', add(a.p, mul(unit(directions(s, bonds, i).reduce(add)), -CH))])
  })
  return make([...s.atoms.map(a => [a.el, a.p] as [string, V3]), ...extra], s.cell, s.pbc)
}

/** A strip of graphene. `width` counts zigzag rows, or armchair dimer lines. */
export function ribbon(edge: 'zigzag' | 'armchair', width: number, length: number, hydrogen: boolean): Structure {
  let pts: V3[], run: number
  if (edge === 'zigzag') {
    run = length * S3 * CC
    const rows = honeycomb(run, Math.ceil(width / 2) * 3 * CC)
    pts = rows.filter(p => Math.floor(p[1] / (1.5 * CC)) < width)
  } else {
    run = length * 3 * CC
    const lines = honeycomb(Math.ceil(width / 2) * S3 * CC, run)
    pts = lines.filter(p => Math.round(p[0] / (S3 * CC / 2)) < width).map(p => [p[1], p[0], p[2]])
  }
  const s = make(pts.map(p => ['C', p]), [[run, 0, 0], [0, VACUUM + width * 2.2, 0], [0, 0, VACUUM]], [true, false, false])
  return hydrogen ? passivate(s) : s
}

const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a
export const tubeDiameter = (n: number, m: number) => S3 * CC * Math.sqrt(n * n + n * m + m * m) / Math.PI
export const tubeKind = (n: number, m: number) => n === m ? 'armchair' : m === 0 ? 'zigzag' : 'chiral'
/** Rolls graphene along the (n,m) vector. Without `length` you get exactly one repeat of the pattern. */
function roll(n: number, m: number, length?: number): { pts: V3[]; period: number } {
  const a = S3 * CC, a1: V3 = [a * S3 / 2, a / 2, 0], a2: V3 = [a * S3 / 2, -a / 2, 0]
  const Ch = add(mul(a1, n), mul(a2, m)), dR = gcd(2 * n + m, 2 * m + n)
  const T = add(mul(a1, (2 * m + n) / dR), mul(a2, -(2 * n + m) / dR))
  const C = len(Ch), period = len(T), L = length ?? period, r = C / (2 * Math.PI)
  const u = unit(Ch), w = unit(T), basis: V3[] = [[0, 0, 0], mul(add(a1, a2), 1 / 3)]
  const reach = Math.ceil((C + L) / (a * S3 / 2)) + 2, pts: V3[] = []
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (const b of basis) {
    const p = add(add(mul(a1, i), mul(a2, j)), b)
    const s = (p[0] * u[0] + p[1] * u[1]) / C, z = p[0] * w[0] + p[1] * w[1]
    if (s < -1e-6 || s >= 1 - 1e-6 || z < -1e-6 || z >= L - 1e-6) continue
    const t = 2 * Math.PI * s
    pts.push([r * Math.cos(t), r * Math.sin(t), z])
  }
  return { pts, period }
}
export function tube(n: number, m: number, repeats: number): Structure {
  const { pts, period } = roll(n, m), side = tubeDiameter(n, m) + VACUUM
  const one = make(pts.map(p => ['C', [p[0] + side / 2, p[1] + side / 2, p[2]]]), [[side, 0, 0], [0, side, 0], [0, 0, period]], [false, false, true])
  return repeatCell(one, [1, 1, repeats])
}
/** Tubes inside tubes, each wall as close to 3.35 Å outside the last as the (n,m) numbers allow. */
export function nestedWalls(n: number, m: number, walls: number): [number, number][] {
  const out: [number, number][] = [[n, m]]
  for (let k = 1; k < walls; k++) {
    const d = tubeDiameter(n, m), f = (d + 2 * LAYER_GAP * k) / d
    out.push([Math.round(n * f), Math.round(m * f)])
  }
  return out
}
export function nested(n: number, m: number, walls: number, length: number): Structure {
  return make(nestedWalls(n, m, walls).flatMap(([a, b]) => roll(a, b, length).pts.map(p => ['C', p] as [string, V3])))
}

/** Two graphene discs, the top one turned. */
export function twisted(degrees: number, diameter: number): Structure {
  const t = degrees * Math.PI / 180, R = diameter / 2, out: [string, V3][] = []
  const sheet = honeycomb(diameter + 12, diameter + 12), c = add(sheet[Math.floor(sheet.length / 2)], [0, 0, 0])
  // Turn about the middle of a hexagon so the pattern is centred.
  const hub = [0, 1, 2, 3, 4].map(k => add(c, [0, (k - 2) * CC, 0] as V3)).find(h => sheet.every(p => len(sub(p, h)) > CC * 0.9)) ?? c
  for (const p of sheet) {
    const q = sub(p, hub)
    if (Math.hypot(q[0], q[1]) > R) continue
    out.push(['C', q], ['C', [q[0] * Math.cos(t) - q[1] * Math.sin(t), q[0] * Math.sin(t) + q[1] * Math.cos(t), LAYER_GAP]])
  }
  return make(out)
}
export const moirePeriod = (degrees: number) => S3 * CC / (2 * Math.sin(degrees * Math.PI / 360))

export type Shape = 'ball' | 'cube' | 'octahedron' | 'rod'
/** Cuts a nanoparticle out of any crystal, `size` Å across. */
export function particle(s: Structure, shape: Shape, size: number): Structure {
  if (!s.cell) return s
  const c = s.cell, R = size / 2, long = shape === 'rod' ? size * 1.5 : shape === 'octahedron' ? size / 2 * 1.01 : R
  const reach = Math.hypot(R, R, long) + 6, out: [string, V3][] = []
  const v = Math.abs(c[0][0] * (c[1][1] * c[2][2] - c[1][2] * c[2][1]) - c[0][1] * (c[1][0] * c[2][2] - c[1][2] * c[2][0]) + c[0][2] * (c[1][0] * c[2][1] - c[1][1] * c[2][0]))
  const n = [0, 1, 2].map(k => Math.ceil(reach * len(cross(c[(k + 1) % 3], c[(k + 2) % 3])) / v))
  const hub = s.atoms[0].p, e = 1e-6
  const inside: Record<Shape, (p: V3) => boolean> = {
    ball: p => len(p) <= R + e,
    cube: p => Math.max(...p.map(Math.abs)) <= R + e,
    octahedron: p => Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) <= R + e,
    rod: p => Math.hypot(p[0], p[1]) <= R + e && Math.abs(p[2]) <= long + e,
  }
  for (let x = -n[0]; x <= n[0]; x++) for (let y = -n[1]; y <= n[1]; y++) for (let z = -n[2]; z <= n[2]; z++) {
    const t = sub(toCart(c, [x, y, z]), hub)
    for (const a of s.atoms) { const p = add(a.p, t); if (inside[shape](p)) out.push([a.el, p]) }
  }
  return make(out)
}

// ---- Editing -------------------------------------------------------------

/** Copies the chosen atoms, moved by `offset`. */
export function duplicate(s: Structure, ids: Set<number>, offset: V3): { s: Structure; ids: number[] } {
  let id = s.atoms.reduce((m, a) => Math.max(m, a.id), -1) + 1
  const copies = s.atoms.filter(a => ids.has(a.id)).map(a => ({ ...a, id: id++, p: add(a.p, offset) }))
  return { s: { ...s, atoms: [...s.atoms, ...copies] }, ids: copies.map(a => a.id) }
}
/** Moves every atom of a repeating structure back inside its box. */
export function wrap(s: Structure): Structure {
  const c = s.cell
  if (!c) return s
  return { ...s, atoms: s.atoms.map(a => ({ ...a, p: toCart(c, toFrac(c, a.p).map((x, k) => s.pbc[k] ? x - Math.floor(x + 1e-9) : x) as V3) })) }
}

const PROTOTYPES = {
  sc: { name: 'Simple cubic', a: ['A 0 0 0'], ca: 1 },
  bcc: { name: 'Body-centred cubic', a: ['A 0 0 0', 'A .5 .5 .5'], ca: 1 },
  fcc: { name: 'Face-centred cubic', a: ['A 0 0 0', 'A 0 .5 .5', 'A .5 0 .5', 'A .5 .5 0'], ca: 1 },
  hcp: { name: 'Hexagonal close-packed', a: ['A .33333333 .66666667 .25', 'A .66666667 .33333333 .75'], ca: Math.sqrt(8 / 3), hex: true },
  diamond: { name: 'Diamond', a: ['A 0 0 0', 'A 0 .5 .5', 'A .5 0 .5', 'A .5 .5 0', 'A .25 .25 .25', 'A .25 .75 .75', 'A .75 .25 .75', 'A .75 .75 .25'], ca: 1 },
  rocksalt: { name: 'Rock salt', a: ['A 0 0 0', 'A 0 .5 .5', 'A .5 0 .5', 'A .5 .5 0', 'B .5 0 0', 'B 0 .5 0', 'B 0 0 .5', 'B .5 .5 .5'], ca: 1 },
  cscl: { name: 'Caesium chloride', a: ['A 0 0 0', 'B .5 .5 .5'], ca: 1 },
  zincblende: { name: 'Zinc blende', a: ['A 0 0 0', 'A 0 .5 .5', 'A .5 0 .5', 'A .5 .5 0', 'B .25 .25 .25', 'B .25 .75 .75', 'B .75 .25 .75', 'B .75 .75 .25'], ca: 1 },
  perovskite: { name: 'Perovskite', a: ['A 0 0 0', 'B .5 .5 .5', 'C .5 .5 0', 'C .5 0 .5', 'C 0 .5 .5'], ca: 1 },
} as const
export type Proto = keyof typeof PROTOTYPES
export const PROTOS = PROTOTYPES as Record<Proto, { name: string; a: readonly string[]; ca: number; hex?: boolean }>
export const sites = (p: Proto) => [...new Set(PROTOS[p].a.map(x => x[0]))]

export function lattice(p: Proto, els: string[], a: number): Structure {
  const t = PROTOS[p], c = a * t.ca
  const cell: Cell = t.hex ? [[a, 0, 0], [-a / 2, a * S3 / 2, 0], [0, 0, c]] : [[a, 0, 0], [0, a, 0], [0, 0, c]]
  return crystal(cell, t.a.map(x => { const [s, ...f] = x.split(' '); return [els['ABC'.indexOf(s)], +f[0], +f[1], +f[2]] }))
}
/** First guess at the box size: nearest neighbours exactly touching, from atom sizes alone. */
export function guessSize(p: Proto, els: string[]): number {
  const s = lattice(p, els, 1), c = s.cell!
  let need = 0
  for (const a of s.atoms) for (const b of s.atoms) for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    const d = len(sub(add(b.p, toCart(c, [x, y, z])), a.p))
    const metals = [a.el, b.el].every(e => !['nonmetal', 'halogen', 'metalloid'].includes(ELEMENT[e].kind))
    if (d < 1e-6 || (metals && a.el !== b.el) || (new Set(els).size > 1 && a.el === b.el)) continue
    need = Math.max(need, (ELEMENT[a.el].r + ELEMENT[b.el].r) / d)
  }
  return Math.round((need || 4) * 1000) / 1000
}
