import { METALS, type Force } from '../sim/models'

const FINE = 4096
/** Holds or pulls one atom towards a point. */
export interface Pull { id: number; to: [number, number, number]; /** eV/Å, filled in as it runs. */ now?: number; /** The bots left it there to hold a new atom still until its neighbours are in. */ pin?: boolean }
/** How stiff a pull is, eV/Å², and the most it can manage, eV/Å. A flat surface lets go of an atom at about 4, so this never gets stuck. */
export const STIFF = 8, GRIP = 12

/** Sutton and Chen's formula for one metal, with Rafii-Tabar and Sutton's rule for the pull between two different ones:
 *  each pair term is the geometric mean of the two pure ones. Tables make it quick enough to run while you play. */
export function alloy(els: string[], held: Uint8Array): Force {
  const kinds = [...new Set(els)], K = kinds.length, k = Uint8Array.from(els, e => kinds.indexOf(e)), n = els.length, sink = kinds.map(e => METALS[e][0] * METALS[e][2])
  const table = kinds.flatMap(p => kinds.map(q => {
    const [e1, a1, , n1, m1] = METALS[p], [e2, a2, , n2, m2] = METALS[q], R = a1 + a2, N = (n1 + n2) / 2, M = (m1 + m2) / 2, A = Math.sqrt(e1 * e2) * a1 ** (n1 / 2) * a2 ** (n2 / 2), B = a1 ** (m1 / 2) * a2 ** (m2 / 2)
    const V = A * R ** -N, dV = -N * V / R, P = B * R ** -M, dP = -M * P / R, t = new Float64Array(4 * (FINE + 2)), step = R * R / FINE
    // Shifted so both parts reach zero smoothly at the cutoff, as in src/sim/models.ts. Each row: V, V'/r, φ, φ'/r, by r².
    for (let i = 0; i < FINE + 2; i++) { const r = Math.sqrt(Math.max(1, Math.min(R * R, i * step))), v = A * r ** -N, f = B * r ** -M; t.set([v - V - dV * (r - R), (-N * v / r - dV) / r, f - P - dP * (r - R), (-M * f / r - dP) / r], 4 * i) }
    return { t, R2: R * R, per: 1 / step }
  }))
  const rho = new Float64Array(n), base = new Float64Array(n), slope = new Float64Array(n); let first = true, live = new Int32Array(0), D = new Float64Array(0)
  return {
    reach: Math.max(...table.map(t => Math.sqrt(t.R2))), half: true,
    run(x, cell, p, f, w) {
      let E = 0, c = 0; rho.set(base); if (live.length < 2 * p.j.length) { live = new Int32Array(2 * p.j.length); D = new Float64Array(5 * p.j.length) }
      for (let i = 0; i < n; i++) for (let q = p.at[i], ki = k[i] * K; q < p.at[i + 1]; q++) {
        const j = p.j[q], fixed = held[i] && held[j]; if (fixed && !first) continue
        let X = x[3 * j] - x[3 * i], Y = x[3 * j + 1] - x[3 * i + 1], Z = x[3 * j + 2] - x[3 * i + 2]
        if (cell) { const [a, b, d] = p.s.subarray(3 * q, 3 * q + 3); X += a * cell[0][0] + b * cell[1][0] + d * cell[2][0]; Y += a * cell[0][1] + b * cell[1][1] + d * cell[2][1]; Z += a * cell[0][2] + b * cell[1][2] + d * cell[2][2] }
        const r2 = X * X + Y * Y + Z * Z, T = table[ki + k[j]]; if (r2 >= T.R2) continue
        const s = r2 * T.per, o = s | 0, u = s - o, a = 4 * o, t = T.t, y = t[a + 2] + u * (t[a + 6] - t[a + 2]); rho[i] += y; rho[j] += y
        if (fixed) { base[i] += y; base[j] += y; continue } // Atoms that never move only need adding up once.
        E += t[a] + u * (t[a + 4] - t[a]); live[2 * c] = i; live[2 * c + 1] = j; const d = 5 * c++; D[d] = X; D[d + 1] = Y; D[d + 2] = Z; D[d + 3] = t[a + 1] + u * (t[a + 5] - t[a + 1]); D[d + 4] = t[a + 3] + u * (t[a + 7] - t[a + 3])
      }
      first = false
      for (let i = 0; i < n; i++) { const q = Math.sqrt(rho[i]); E -= sink[k[i]] * q; slope[i] = q ? sink[k[i]] / (2 * q) : 0 }
      for (let q = 0; q < c; q++) {
        const i = live[2 * q], j = live[2 * q + 1], d = 5 * q, X = D[d], Y = D[d + 1], Z = D[d + 2], s = D[d + 3] - (slope[i] + slope[j]) * D[d + 4]
        f[3 * i] += s * X; f[3 * i + 1] += s * Y; f[3 * i + 2] += s * Z; f[3 * j] -= s * X; f[3 * j + 1] -= s * Y; f[3 * j + 2] -= s * Z; w[0] += s * X * X; w[1] += s * Y * Y; w[2] += s * Z * Z
      }
      return E
    },
  }
}
