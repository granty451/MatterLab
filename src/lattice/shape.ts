import type { V3 } from '../core/structure'
import type { Mesh } from '../suit/shell'
import type { Press } from './squash'

/** How far the outside struts stick past the plates' line before they're cut flat, as a share of their radius. */
const FLAT = 0.5
/** Millimetres to the surface at every point of a grid. Minus is inside. */
function distances({ b, r, tall }: Press) {
  const h = r / 1.6, pad = 2 * h, across = b.side + 2 * r + 2 * pad, n = Math.ceil(across / h) + 1, up = Math.ceil((tall + 2 * r * FLAT + 2 * pad) / h) + 1, o: V3 = [-r - pad + 0.0137 * h, -r - pad + 0.0171 * h, -r * FLAT - pad + 0.0193 * h]
  // Distance to the nearest strut, worked out only close to each one.
  const f = new Float32Array(n * n * up).fill(h * 4), key = (i: number, j: number, k: number) => (k * n + j) * n + i
  for (const [p, q] of b.struts) {
    const A = b.points[p], B = b.points[q], d = B.map((v, k) => v - A[k]), dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], far = r + 1.8 * h
    const lo = A.map((v, k) => Math.max(0, Math.floor((Math.min(v, B[k]) - far - o[k]) / h))), hi = A.map((v, k) => Math.min((k === 2 ? up : n) - 1, Math.ceil((Math.max(v, B[k]) + far - o[k]) / h)))
    for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) {
      const x = o[0] + i * h - A[0], y = o[1] + j * h - A[1], z = o[2] + k * h - A[2], t = Math.max(0, Math.min(1, (x * d[0] + y * d[1] + z * d[2]) / dd)), e = Math.sqrt((x - t * d[0]) ** 2 + (y - t * d[1]) ** 2 + (z - t * d[2]) ** 2) - r, c = key(i, j, k); if (e < f[c]) f[c] = e
    }
  }
  for (let k = 0; k < up; k++) { const z = o[2] + k * h, cut = Math.max(-FLAT * r - z, z - tall - FLAT * r); for (let c = k * n * n; c < (k + 1) * n * n; c++) if (cut > f[c]) f[c] = cut }
  return { f, h, n, up, key }
}
/** Cubic millimetres of plastic. */
export function amount(p: Press) { const { f, h } = distances(p); let v = 0; for (const d of f) v += Math.max(0, Math.min(1, 0.5 - d / h)); return v * h ** 3 / (1 + (h / p.r) ** 2 / 12) } // The last part undoes how much a blurred edge fattens something round.
/** One closed solid of the whole lattice, sitting on the print bed with its bottom and top cut flat. */
export function solid(p: Press): Mesh {
  const { f, h, n, up, key } = distances(p)
  // Marching tetrahedra: each little cube is six pyramids that share a diagonal, so neighbours always meet edge to edge.
  const at = [0, 1, n, n + 1, n * n, n * n + 1, n * n + n, n * n + n + 1], tets = [[0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7]], points: V3[] = [], faces: Mesh['faces'] = [], made = new Map<number, number>(), all = f.length
  const mid = (a: number, c: number) => {
    if (a > c) [a, c] = [c, a]
    const k = a * 8 + at.indexOf(c - a); let v = made.get(k); if (v !== undefined) return v
    const t = Math.max(0.02, Math.min(0.98, f[a] / (f[a] - f[c]))), P = [a % n, Math.floor(a / n) % n, Math.floor(a / n / n)], Q = [c % n, Math.floor(c / n) % n, Math.floor(c / n / n)]
    made.set(k, v = points.length); points.push(P.map((p, i) => (p + (Q[i] - p) * t) * h) as V3); return v
  }
  for (let k = 0; k < up - 1; k++) for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const c = key(i, j, k); let inside = 0; for (const w of at) if (c + w < all && f[c + w] < 0) inside++; if (!inside || inside === 8) continue
    for (const T of tets) {
      const v = T.map(w => c + at[w]), low = v.filter(w => f[w] < 0), high = v.filter(w => f[w] >= 0); if (!low.length || !high.length) continue
      const even = (order: number[]) => { let s = 1; for (let a = 0; a < 4; a++) for (let q = a + 1; q < 4; q++) if (v.indexOf(order[a]) > v.indexOf(order[q])) s = -s; return s > 0 }, right = even([...low, ...high])
      if (low.length === 2) { const [a, e] = low, [p, q] = high, [w, x, y, z] = [mid(a, p), mid(a, q), mid(e, q), mid(e, p)]; faces.push(...(right ? [[w, x, y], [w, y, z]] : [[w, y, x], [w, z, y]]) as Mesh['faces']) }
      else { const one = low.length === 1, [w, x, y] = one ? high.map(q => mid(low[0], q)) : low.map(q => mid(q, high[0])); faces.push(right ? [w, x, y] : [w, y, x]) }
    }
  }
  return { points, faces }
}
/** What might go wrong on the printer. A strut flatter than this from the bed has nothing much under it. */
export function risks({ b, d }: Press) {
  let flat = 0, lean = 0
  for (const [p, q] of b.struts) { const [x, y, z] = b.points[p].map((v, k) => Math.abs(v - b.points[q][k])), L = Math.hypot(x, y); if (z < 1e-6) flat = Math.max(flat, L - d.thick); else if (z < L) lean = Math.max(lean, 90 - Math.atan2(z, L) * 180 / Math.PI) }
  return { flat, lean }
}
/** True when the printer file would be too big for a phone to put together. */
export const tooFine = ({ b, r }: Press) => b.struts.reduce((s, [p, q]) => s + Math.hypot(...b.points[p].map((v, k) => v - b.points[q][k])), 0) / r > 12_000
