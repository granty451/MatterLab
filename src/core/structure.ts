import elementData from '../data/elements.json'

export type V3 = [number, number, number]
export type Cell = [V3, V3, V3]
export interface Element { z: number; sym: string; name: string; mass: number; r: number; color: string; col: number; row: number; kind: string }
export interface Atom { id: number; el: string; p: V3 }
export interface Structure {
  atoms: Atom[]
  cell: Cell | null
  pbc: [boolean, boolean, boolean]
  /** Bonds the user made or removed by hand, as "smallerId-largerId". They override the distance rule. */
  joined: string[]
  cut: string[]
}
/** Bond from atom index i to atom index j shifted by whole cells `s`. */
export interface Bond { i: number; j: number; s: V3; d: number }

export const ELEMENTS = elementData as Element[]
export const ELEMENT: Record<string, Element> = Object.fromEntries(ELEMENTS.map(e => [e.sym, e]))
const NON_METALS = new Set(ELEMENTS.filter(e => ['nonmetal', 'metalloid', 'halogen', 'noble'].includes(e.kind)).map(e => e.sym))

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
export const unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1))
export const volume = (c: Cell) => Math.abs(dot(c[0], cross(c[1], c[2])))
export const toCart = (c: Cell, f: V3): V3 => add(add(mul(c[0], f[0]), mul(c[1], f[1])), mul(c[2], f[2]))
export function toFrac(c: Cell, p: V3): V3 {
  const det = dot(c[0], cross(c[1], c[2]))
  return [dot(p, cross(c[1], c[2])) / det, dot(p, cross(c[2], c[0])) / det, dot(p, cross(c[0], c[1])) / det]
}
export const centre = (atoms: Atom[]): V3 =>
  atoms.length ? mul(atoms.reduce<V3>((s, a) => add(s, a.p), [0, 0, 0]), 1 / atoms.length) : [0, 0, 0]

export const empty = (): Structure => ({ atoms: [], cell: null, pbc: [false, false, false], joined: [], cut: [] })
export const make = (atoms: [string, V3][], cell: Cell | null = null, pbc: Structure['pbc'] = cell ? [true, true, true] : [false, false, false]): Structure =>
  ({ atoms: atoms.map(([el, p], id) => ({ id, el, p })), cell, pbc, joined: [], cut: [] })
export const nextId = (s: Structure) => s.atoms.reduce((m, a) => Math.max(m, a.id), -1) + 1
export const pairKey = (a: number, b: number) => a < b ? `${a}-${b}` : `${b}-${a}`

const radius = (el: string) => ELEMENT[el].r
/** Longest distance still drawn as a bond. Two metals only count as bonded when nothing else is present. */
const REACH = 1.2

export function findBonds(s: Structure): Bond[] {
  const { atoms, cell, pbc } = s, n = atoms.length
  if (!n) return []
  const els = [...new Set(atoms.map(a => a.el))]
  const mixed = els.some(e => NON_METALS.has(e))
  const rAny = Math.max(...els.map(radius))
  const rNon = mixed ? Math.max(...els.filter(e => NON_METALS.has(e)).map(radius)) : rAny
  const cutoff = REACH * (rAny + rNon)

  // Every atom, plus the copies in neighbouring cells that sit close enough to matter.
  const px: number[] = [], py: number[] = [], pz: number[] = [], from: number[] = [], shift: V3[] = []
  const zero: V3 = [0, 0, 0]
  atoms.forEach((a, i) => { px.push(a.p[0]); py.push(a.p[1]); pz.push(a.p[2]); from.push(i); shift.push(zero) })
  if (cell && pbc.some(Boolean)) {
    const f = atoms.map(a => toFrac(cell, a.p)), v = volume(cell)
    const range = [0, 1, 2].map(k => {
      if (!pbc[k]) return null
      const margin = cutoff * len(cross(cell[(k + 1) % 3], cell[(k + 2) % 3])) / v
      let lo = Infinity, hi = -Infinity
      for (const q of f) { lo = Math.min(lo, q[k]); hi = Math.max(hi, q[k]) }
      return [lo - margin, hi + margin] as const
    })
    f.forEach((q, i) => {
      const [a, b, c] = range.map((r, k) => r ? [Math.ceil(r[0] - q[k]), Math.floor(r[1] - q[k])] : [0, 0])
      for (let x = a[0]; x <= a[1]; x++) for (let y = b[0]; y <= b[1]; y++) for (let z = c[0]; z <= c[1]; z++) {
        if (!x && !y && !z) continue
        const t = add(atoms[i].p, toCart(cell, [x, y, z]))
        px.push(t[0]); py.push(t[1]); pz.push(t[2]); from.push(i); shift.push([x, y, z])
      }
    })
  }

  const min = (a: number[]) => a.reduce((m, x) => Math.min(m, x), Infinity), max = (a: number[]) => a.reduce((m, x) => Math.max(m, x), -Infinity)
  const x0 = min(px), y0 = min(py), z0 = min(pz)
  const nx = Math.floor((max(px) - x0) / cutoff) + 1, ny = Math.floor((max(py) - y0) / cutoff) + 1
  const bin = (k: number) => Math.floor((px[k] - x0) / cutoff) + nx * (Math.floor((py[k] - y0) / cutoff) + ny * Math.floor((pz[k] - z0) / cutoff))
  const bins = new Map<number, number[]>()
  for (let k = 0; k < px.length; k++) { const b = bin(k); const l = bins.get(b); l ? l.push(k) : bins.set(b, [k]) }

  const cut = new Set(s.cut), joined = new Set(s.joined), done = new Set<string>(), out: Bond[] = []
  for (let i = 0; i < n; i++) {
    const cx = Math.floor((px[i] - x0) / cutoff), cy = Math.floor((py[i] - y0) / cutoff), cz = Math.floor((pz[i] - z0) / cutoff)
    const ei = atoms[i].el, ri = radius(ei), mi = !NON_METALS.has(ei)
    for (let z = cz - 1; z <= cz + 1; z++) for (let y = Math.max(0, cy - 1); y <= Math.min(ny - 1, cy + 1); y++) for (let x = Math.max(0, cx - 1); x <= Math.min(nx - 1, cx + 1); x++) {
      for (const k of bins.get(x + nx * (y + ny * z)) ?? []) {
        const j = from[k], t = shift[k]
        if (j < i || (j === i && (t[0] || t[1] || t[2]) <= 0)) continue
        const ej = atoms[j].el
        if (mixed && mi && !NON_METALS.has(ej)) continue
        const d = Math.hypot(px[k] - px[i], py[k] - py[i], pz[k] - pz[i])
        if (d > REACH * (ri + radius(ej))) continue
        const key = pairKey(atoms[i].id, atoms[j].id)
        if (cut.has(key)) continue
        if (joined.has(key)) done.add(key)
        out.push({ i, j, s: t, d })
      }
    }
  }
  if (joined.size) {
    const index = new Map(atoms.map((a, i) => [a.id, i]))
    for (const key of joined) if (!done.has(key)) {
      const [i, j] = key.split('-').map(k => index.get(+k))
      if (i !== undefined && j !== undefined) out.push({ i, j, s: [0, 0, 0], d: len(sub(atoms[i].p, atoms[j].p)) })
    }
  }
  return out
}

/** Unit vectors from each atom to everything it's bonded to. */
export function directions(s: Structure, bonds: Bond[], index: number): V3[] {
  const out: V3[] = []
  for (const b of bonds) if (b.i === index || b.j === index) {
    const d = unit(sub(add(s.atoms[b.j].p, s.cell ? toCart(s.cell, b.s) : [0, 0, 0]), s.atoms[b.i].p))
    if (b.i === index) out.push(d)
    if (b.j === index) out.push(mul(d, -1))
  }
  return out
}

const HALF = Math.acos(-1 / 3) / 2
/** Where a new neighbour fits: away from the ones already there. `facing` points at the viewer.
 *  Heads for a pyramid of four, as in methane, unless `flat` (boron) or the neighbours already lie flat, as in graphene. */
export function openDirection(dirs: V3[], facing: V3, flat = false): V3 {
  if (!dirs.length) return unit(cross(facing, Math.abs(facing[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))
  if (dirs.length === 1) {                                        // a bend, in the plane of the screen
    const back = mul(dirs[0], -1)
    let side = cross(facing, back)
    if (len(side) < 1e-3) side = cross([0, 1, 0.01], back)
    const bend = flat ? Math.PI / 3 : Math.PI - 2 * HALF
    return unit(add(mul(back, Math.cos(bend)), mul(unit(side), Math.sin(bend))))
  }
  const sum = dirs.reduce(add, [0, 0, 0] as V3)
  if (dirs.length === 2 && !flat) {
    const n = cross(dirs[0], dirs[1]), deg = angle(dirs[0], [0, 0, 0], dirs[1])
    if (deg > 80 && deg < 115) return unit(add(mul(unit(sum), -Math.cos(HALF)), mul(unit(n), Math.sin(HALF) * (n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] < 0 ? -1 : 1))))
  }
  if (len(sum) > 0.15) return unit(mul(sum, -1))
  const normal = cross(dirs[0], dirs[1])
  return len(normal) > 1e-3 ? unit(normal) : unit(cross(dirs[0], Math.abs(dirs[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]))
}

export function counts(s: Structure) {
  const m = new Map<string, number>()
  for (const a of s.atoms) m.set(a.el, (m.get(a.el) ?? 0) + 1)
  return m
}
const SUB = '₀₁₂₃₄₅₆₇₈₉'
const lower = (n: number) => n === 1 ? '' : String(n).replace(/\d/g, d => SUB[+d])
export const prettyFormula = (f: string) => f.replace(/\d+/g, n => lower(+n))
/** Carbon first, hydrogen second, then A to Z for molecules. Metals first for everything else. */
export function formula(s: Structure, reduce = false) {
  const c = counts(s), gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a
  const k = reduce ? [...c.values()].reduce(gcd, 0) || 1 : 1
  const rank = (el: string) => c.has('C') && c.has('H') ? (el === 'C' ? 0 : el === 'H' ? 1 : 2) : NON_METALS.has(el) ? 1000 + (el === 'O' ? 90 : ELEMENT[el].col) : ELEMENT[el].col
  return [...c.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map(el => el + lower(c.get(el)! / k)).join('')
}
/** g/cm³, or null when the box includes empty space and the number would mean nothing. */
export function density(s: Structure) {
  if (!s.cell || !s.pbc.every(Boolean) || !s.atoms.length) return null
  return s.atoms.reduce((m, a) => m + ELEMENT[a.el].mass, 0) * 1.66053906660 / volume(s.cell)
}

export interface Check { level: 'error' | 'warn' | 'info'; title: string; detail: string; atoms: number[] }
const MOST_BONDS: Record<string, number> = { H: 1, C: 4, N: 4, O: 3, F: 1, Cl: 4, Br: 4 }
const COMFORTABLE: Record<string, number> = { C: 3, Si: 4, N: 3 }

/** Simple shape checks. They spot obvious trouble; they don't calculate whether something is stable. */
export function geometryChecks(s: Structure, bonds: Bond[]): Check[] {
  const out: Check[] = [], degree = new Array(s.atoms.length).fill(0), covalent = new Array(s.atoms.length).fill(true)
  const close = new Set<number>()
  for (const b of bonds) {
    const a = s.atoms[b.i], c = s.atoms[b.j]
    degree[b.i]++; degree[b.j]++
    if (!NON_METALS.has(a.el) || !NON_METALS.has(c.el)) covalent[b.i] = covalent[b.j] = false
    if (b.d < 0.6 * (radius(a.el) + radius(c.el))) { close.add(a.id); close.add(c.id) }
  }
  const partners = new Map<number, Bond[]>()
  for (const b of bonds) for (const k of [b.i, b.j]) { const l = partners.get(k); l ? l.push(b) : partners.set(k, [b]) }
  // Two neighbours in a straight line, as in carbon dioxide, is a complete arrangement.
  const straight = (i: number) => { const [u, v] = directions(s, partners.get(i) ?? [], i); return dot(u, v) < -0.95 }
  const n = (k: number) => `${k} atom${k === 1 ? '' : 's'}`
  if (close.size) out.push({ level: 'error', title: `${n(close.size)} overlapping`, detail: 'These atoms are squeezed far closer than any normal bond. Nothing real would hold this shape.', atoms: [...close] })
  const over = s.atoms.filter((a, i) => covalent[i] && MOST_BONDS[a.el] !== undefined && degree[i] > MOST_BONDS[a.el])
  if (over.length) out.push({ level: 'warn', title: `${n(over.length)} with too many bonds`, detail: `For example, ${ELEMENT[over[0].el].name.toLowerCase()} normally makes at most ${MOST_BONDS[over[0].el]}.`, atoms: over.map(a => a.id) })
  const loose = s.atoms.filter((a, i) => covalent[i] && COMFORTABLE[a.el] !== undefined && degree[i] < COMFORTABLE[a.el] && degree[i] > 0 && !(degree[i] === 2 && straight(i)))
  if (loose.length) out.push({ level: 'info', title: `${n(loose.length)} with open bonds`, detail: 'Edges and holes leave atoms short of partners. In real life they would grab hydrogen or oxygen, or rearrange.', atoms: loose.map(a => a.id) })
  const alone = s.atoms.filter((_, i) => degree[i] === 0)
  if (alone.length && s.atoms.length > 1) out.push({ level: 'warn', title: `${n(alone.length)} not attached`, detail: 'Nothing is close enough to bond with.', atoms: alone.map(a => a.id) })
  return out
}

export const angle = (a: V3, b: V3, c: V3) => Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(a, b)), unit(sub(c, b)))))) * 180 / Math.PI
export function dihedral(a: V3, b: V3, c: V3, d: V3) {
  const b1 = sub(b, a), b2 = sub(c, b), b3 = sub(d, c), n1 = cross(b1, b2), n2 = cross(b2, b3)
  return Math.atan2(dot(cross(n1, n2), unit(b2)), dot(n1, n2)) * 180 / Math.PI
}
