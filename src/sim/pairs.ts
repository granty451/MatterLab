import { cross, dot, len, toCart, volume, type Cell, type V3 } from '../core/structure'

/** Neighbours of every atom within `rc`: for atom i, entries at[i] to at[i+1]. `s` holds how many boxes over each one is. */
export interface Pairs { at: Int32Array; j: Int32Array; s: Int8Array; rc: number }

/** `half` lists each pair once. `apart` skips pairs in the same group. Copies across the box edge count, even an atom's own. */
export function findPairs(x: Float64Array, cell: Cell | null, pbc: boolean[], rc: number, half: boolean, apart?: Int32Array): Pairs {
  const n = x.length / 3, gx: number[] = [], gj: number[] = [], gs: number[] = []
  for (let i = 0; i < n; i++) { gx.push(x[3 * i], x[3 * i + 1], x[3 * i + 2]); gj.push(i); gs.push(0, 0, 0) }
  if (cell && pbc.some(Boolean)) {
    const v = volume(cell), inv = [0, 1, 2].map(k => { const c = cross(cell[(k + 1) % 3], cell[(k + 2) % 3]); return c.map(q => q / dot(cell[k], c)) as V3 })
    const f = inv.map(c => Float64Array.from({ length: n }, (_, i) => c[0] * x[3 * i] + c[1] * x[3 * i + 1] + c[2] * x[3 * i + 2]))
    const range = [0, 1, 2].map(k => { if (!pbc[k]) return null; const m = rc * len(cross(cell[(k + 1) % 3], cell[(k + 2) % 3])) / v; let lo = Infinity, hi = -Infinity; for (const q of f[k]) { if (q < lo) lo = q; if (q > hi) hi = q } return [lo - m, hi + m] })
    for (let i = 0; i < n; i++) {
      const [a, b, c] = range.map((r, k) => r ? [Math.ceil(r[0] - f[k][i]), Math.floor(r[1] - f[k][i])] : [0, 0])
      for (let p = a[0]; p <= a[1]; p++) for (let q = b[0]; q <= b[1]; q++) for (let r = c[0]; r <= c[1]; r++) {
        if (!p && !q && !r) continue
        const t = toCart(cell, [p, q, r]); gx.push(x[3 * i] + t[0], x[3 * i + 1] + t[1], x[3 * i + 2] + t[2]); gj.push(i); gs.push(p, q, r)
      }
    }
  }
  const m = gj.length, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (let k = 0; k < 3 * m; k++) { const a = k % 3, q = gx[k]; if (q < lo[a]) lo[a] = q; if (q > hi[a]) hi[a] = q }
  // An atom that has flown far away must not make the grid huge.
  const w = Math.max(rc, (hi[0] - lo[0]) / 64, (hi[1] - lo[1]) / 64, (hi[2] - lo[2]) / 64), [nx, ny, nz] = [0, 1, 2].map(a => Math.floor((hi[a] - lo[a]) / w) + 1)
  const head = new Int32Array(nx * ny * nz).fill(-1), next = new Int32Array(m), cellOf = (k: number, a: number) => Math.floor((gx[3 * k + a] - lo[a]) / w)
  for (let k = 0; k < m; k++) { const b = cellOf(k, 0) + nx * (cellOf(k, 1) + ny * cellOf(k, 2)); next[k] = head[b]; head[b] = k }
  const at = new Int32Array(n + 1), J: number[] = [], S: number[] = [], r2 = rc * rc
  for (let i = 0; i < n; i++) {
    const a = cellOf(i, 0), b = cellOf(i, 1), c = cellOf(i, 2)
    for (let r = Math.max(0, c - 1); r <= Math.min(nz - 1, c + 1); r++) for (let q = Math.max(0, b - 1); q <= Math.min(ny - 1, b + 1); q++) for (let p = Math.max(0, a - 1); p <= Math.min(nx - 1, a + 1); p++)
      for (let k = head[p + nx * (q + ny * r)]; k >= 0; k = next[k]) {
        if (k === i) continue
        const j = gj[k]; if (apart && apart[i] === apart[j]) continue
        if (half && (j < i || (j === i && (gs[3 * k] || gs[3 * k + 1] || gs[3 * k + 2]) < 0))) continue
        const dx = gx[3 * k] - x[3 * i], dy = gx[3 * k + 1] - x[3 * i + 1], dz = gx[3 * k + 2] - x[3 * i + 2]
        if (dx * dx + dy * dy + dz * dz < r2) { J.push(j); S.push(gs[3 * k], gs[3 * k + 1], gs[3 * k + 2]) }
      }
    at[i + 1] = J.length
  }
  return { at, j: Int32Array.from(J), s: Int8Array.from(S), rc }
}
