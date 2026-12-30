import type { V3 } from '../core/structure'

export type CellId = 'cube' | 'cross' | 'octet' | 'foam' | 'diamond' | 'waist'
type Line = [V3, V3]
const corners = [0, 1].flatMap(x => [0, 1].flatMap(y => [0, 1].map(z => [x, y, z] as V3)))
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** Every pair of points a set distance apart. */
const joined = (p: V3[], d: number): Line[] => p.flatMap((a, i) => p.slice(i + 1).filter(b => Math.abs(dist(a, b) - d) < 1e-6).map(b => [a, b] as Line))
const middles = [0, 1, 2].flatMap(k => [0, 1].map(v => [0, 1, 2].map(i => i === k ? v : 0.5) as V3))
const bent = [0, 1, 2].flatMap(k => [0, 1].flatMap(v => [1, 2].flatMap(o => [0.25, 0.75].map(w => { const p: V3 = [0.5, 0.5, 0.5]; p[k] = v; p[(k + o) % 3] = w; return p }))))
/** Posts that overlap their neighbours, joined by struts that lean back. Squashing it drags the sides inwards. */
const waist = (): Line[] => {
  const h = 0.35, A: [number, number][] = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]], B: [number, number][] = [[0.5, 0], [0, 0.5], [1, 0.5], [0.5, 1]]
  return [...A.flatMap(([x, y]) => [[[x, y, 0], [x, y, h]], [[x, y, 1 - h], [x, y, 1]]] as Line[]), ...B.map(([x, y]) => [[x, y, 0.5 - h], [x, y, 0.5 + h]] as Line),
    ...A.flatMap(a => B.filter(b => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.51).flatMap(b => [[[...a, h], [...b, 0.5 - h]], [[...b, 0.5 + h], [...a, 1 - h]]] as Line[]))]
}
/** One repeat of each pattern, in a box one unit across. */
export const CELLS: Record<CellId, { name: string; about: string; lines: Line[] }> = {
  waist: { name: 'Shrinker', about: 'Squash it and its waist pulls in', lines: waist() },
  cross: { name: 'Cross', about: 'Springy. The struts bend', lines: corners.map(c => [c, [0.5, 0.5, 0.5]]) },
  octet: { name: 'Octet', about: 'All triangles, so it’s stiff', lines: [...middles.flatMap(m => corners.filter(c => dist(m, c) < 0.71).map(c => [m, c] as Line)), ...joined(middles, Math.SQRT1_2)] },
  cube: { name: 'Cube', about: 'Strong straight down, weak sideways', lines: joined(corners, 1) },
  foam: { name: 'Foam', about: 'Shaped like perfect soap bubbles', lines: joined(bent, Math.SQRT2 / 4) },
  diamond: { name: 'Diamond', about: 'Laid out like the atoms in diamond', lines: [[0.25, 0.25, 0.25], [0.75, 0.75, 0.25], [0.75, 0.25, 0.75], [0.25, 0.75, 0.75]].flatMap(c => [...corners, ...middles].filter(p => Math.abs(dist(p, c as V3) - Math.sqrt(3) / 4) < 1e-6).map(p => [c as V3, p] as Line)) },
}

export interface Block { points: V3[]; struts: [number, number][]; side: number }
/** A block of repeats, `cell` millimetres each. Neighbours share their points and struts. */
export function block(id: CellId, cell: number, n: number): Block {
  const points: V3[] = [], struts: [number, number][] = [], at = new Map<string, number>(), seen = new Set<string>()
  const put = (p: V3) => { const k = p.map(v => Math.round(v * 1000)).join(); let i = at.get(k); if (i === undefined) { at.set(k, i = points.length); points.push(p.map(v => v * cell) as V3) } return i }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) for (const l of CELLS[id].lines) {
    const [a, b] = l.map(p => put([p[0] + i, p[1] + j, p[2] + k])).sort((x, y) => x - y), key = `${a},${b}`
    if (!seen.has(key)) { seen.add(key); struts.push([a, b]) }
  }
  return { points, struts, side: cell * n }
}
