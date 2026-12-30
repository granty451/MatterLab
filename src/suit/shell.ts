import { cross, sub, type V3 } from '../core/structure'

/** A solid: points in millimetres, and triangles that all face out. */
export interface Mesh { points: V3[]; faces: [number, number, number][] }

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
