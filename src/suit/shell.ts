import { add, cross, mul, sub, unit, type V3 } from '../core/structure'

/** A curved surface you can draw flat shapes on. `at` takes millimetres across and up the flat drawing. */
export interface Surface { at(a: number, b: number): V3; box: [number, number, number, number] }
/** A point on the drawing: where it is flat, and where that lands in space. */
export interface Spot { a: number; b: number; p: V3 }
/** Millimetres to an edge: negative inside, positive outside. */
export type Field = (q: Spot) => number
export interface Plate {
  surface: Surface; shape: Field
  /** Areas that stand proud, and thin V-shaped lines cut in. */
  tiers?: { area: Field; up: number; slope?: number }[]; lines?: Field[]
  /** Openings too small to bother drawing on screen, such as strap slots. */
  slots?: Field[]
  thick?: number; mirror?: boolean
}
export interface Mesh { points: V3[]; faces: [number, number, number][] }

const RIM = 1.8, GROOVE = 1.6

/** Signed distance to a closed outline, with rounded corners. */
export function outline(pts: [number, number][], round = 0) {
  return (x: number, y: number) => {
    let d = Infinity, inside = false
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[j], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay
      const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1))); d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t))
      if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside
    }
    return (inside ? -d : d) - round
  }
}

/** Turns a drawing into a solid, printable shell. Every cut edge is shared by both sides, so the result has no holes. */
export function solid(plate: Plate, grid: number, cuts: Field[] = [], fine = false): Mesh {
  const { at, box: [a0, a1, b0, b1] } = plate.surface, na = Math.ceil((a1 - a0) / grid), nb = Math.ceil((b1 - b0) / grid)
  const spots: Spot[] = [], fixed: boolean[] = [], put = (a: number, b: number, fix = false) => { spots.push({ a, b, p: at(a, b) }); fixed.push(fix); return spots.length - 1 }
  for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) put(a0 + (a1 - a0) * i / na, b0 + (b1 - b0) * j / nb)
  let tris: number[][] = []
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const k = j * (na + 1) + i, r = k + 1, u = k + na + 1; tris.push(...((i + j) % 2 ? [[k, r, u], [r, u + 1, u]] : [[k, r, u + 1], [k, u + 1, u]])) }

  /** Cuts every triangle along the line where the field is zero, then keeps the inside or both sides. */
  const split = (f: Field, keep: 'in' | 'both') => {
    const val = new Map<number, number>(), of = (i: number) => { let v = val.get(i); if (v === undefined) val.set(i, v = f(spots[i])); return v }
    // Moves loose corners that nearly touch the line onto it, which avoids sliver triangles.
    for (const t of tris) for (let k = 0; k < 3; k++) for (const [i, j] of [[t[k], t[(k + 1) % 3]], [t[(k + 1) % 3], t[k]]]) {
      const x = of(i), y = of(j); if (fixed[i] || x === 0 || x * y >= 0) continue
      const s = x / (x - y); if (s > 0.18) continue
      const q = spots[i], r = spots[j], a = q.a + (r.a - q.a) * s, b = q.b + (r.b - q.b) * s; spots[i] = { a, b, p: at(a, b) }; val.set(i, 0); fixed[i] = true
    }
    const mids = new Map<string, number>(), mid = (i: number, j: number) => {
      if (i > j) [i, j] = [j, i]
      const key = `${i},${j}`, old = mids.get(key); if (old !== undefined) return old
      const x = of(i), s = Math.max(0.02, Math.min(0.98, x / (x - of(j)))), q = spots[i], r = spots[j], n = put(q.a + (r.a - q.a) * s, q.b + (r.b - q.b) * s, true)
      val.set(n, 0); mids.set(key, n); return n
    }
    const out: number[][] = []
    for (const t of tris) {
      const v = t.map(of), low = v.some(x => x < 0), high = v.some(x => x > 0)
      if (!(low && high)) { if (keep === 'both' || low) out.push(t); continue }
      for (const side of keep === 'both' ? [-1, 1] : [-1]) {
        const poly: number[] = []
        for (let k = 0; k < 3; k++) { const n = (k + 1) % 3; if (v[k] * side >= 0) poly.push(t[k]); if (v[k] * v[n] < 0) poly.push(mid(t[k], t[n])) }
        for (let k = 2; k < poly.length; k++) out.push([poly[0], poly[k - 1], poly[k]])
      }
    }
    for (const [i, x] of val) if (x === 0) fixed[i] = true
    tris = out
  }

  const thick = plate.thick ?? 3.2, tiers = plate.tiers ?? [], lines = plate.lines ?? [], shape: Field = fine && plate.slots ? q => Math.max(plate.shape(q), ...plate.slots!.map(s => -s(q))) : plate.shape
  split(shape, 'in'); split(q => shape(q) + (thick - RIM), 'both')
  for (const t of tiers) { split(t.area, 'both'); split(q => t.area(q) + (t.slope ?? 2.5), 'both') }
  for (const l of lines) { split(l, 'both'); split(q => Math.abs(l(q)) - GROOVE, 'both') }
  for (const c of cuts) split(c, 'in')

  const used = [...new Set(tris.flat())], n = used.length, slot = new Map(used.map((k, i) => [k, i]))
  const inner: V3[] = [], outer: V3[] = []
  for (const k of used) {
    const q = spots[k], e = 0.5, N = unit(cross(sub(at(q.a + e, q.b), at(q.a - e, q.b)), sub(at(q.a, q.b + e), at(q.a, q.b - e))))
    let h = thick; for (const t of tiers) h += t.up * Math.max(0, Math.min(1, -t.area(q) / (t.slope ?? 2.5)))
    for (const l of lines) h -= (thick - RIM) * Math.max(0, 1 - Math.abs(l(q)) / GROOVE)
    inner.push(q.p); outer.push(add(q.p, mul(N, Math.max(RIM, Math.min(h, RIM + Math.max(0, -shape(q)))))))
  }
  const faces: Mesh['faces'] = [], open = new Set<string>()
  for (const t of tris) { const [x, y, z] = t.map(k => slot.get(k)!); faces.push([x + n, y + n, z + n], [x, z, y]); for (const [i, j] of [[x, y], [y, z], [z, x]]) if (!open.delete(`${j},${i}`)) open.add(`${i},${j}`) }
  for (const k of open) { const [i, j] = k.split(',').map(Number); faces.push([i, j, j + n], [i, j + n, i + n]) }
  return { points: [...inner, ...outer], faces }
}

/** True when every edge is shared by exactly two faces that agree which way is out. A slicer needs that. */
export function watertight(m: Mesh): boolean {
  const seen = new Set<string>()
  for (const [a, b, c] of m.faces) for (const [i, j] of [[a, b], [b, c], [c, a]]) { const k = `${i},${j}`; if (i === j || seen.has(k)) return false; seen.add(k) }
  for (const k of seen) if (!seen.has(k.split(',').reverse().join())) return false
  return seen.size > 0
}
/** Cubic millimetres of material. */
export const volume = (m: Mesh) => m.faces.reduce((s, [a, b, c]) => { const [p, q, r] = [m.points[a], m.points[b], m.points[c]], x = cross(q, r); return s + p[0] * x[0] + p[1] * x[1] + p[2] * x[2] }, 0) / 6
export function extent(m: Mesh): { lo: V3; hi: V3; size: V3 } {
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity]
  for (const p of m.points) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]) }
  return { lo, hi, size: sub(hi, lo) }
}
/** Separates a mesh into the bits that aren't joined to each other. */
export function pieces(m: Mesh): Mesh[] {
  const up = m.points.map((_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }
  for (const [a, b, c] of m.faces) { up[root(a)] = root(b); up[root(b)] = root(c) }
  const out = new Map<number, Mesh & { at: Map<number, number> }>()
  for (const f of m.faces) {
    const r = root(f[0]); let g = out.get(r); if (!g) out.set(r, g = { points: [], faces: [], at: new Map() })
    g.faces.push(f.map(i => { let k = g.at.get(i); if (k === undefined) { g.at.set(i, k = g.points.length); g.points.push(m.points[i]) } return k }) as [number, number, number])
  }
  return [...out.values()].map(({ points, faces }) => ({ points, faces }))
}
