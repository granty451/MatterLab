import { findBonds, type Cell, type Structure } from '../core/structure'
import type { Pairs } from './pairs'
import { screened } from './screened'

/** Adds forces to `f` and the strain derivative of the energy to `w` (xx, yy, zz), and returns the energy. eV and Å. */
export interface Force { reach: number; half: boolean; apart?: Int32Array; run(x: Float64Array, cell: Cell | null, p: Pairs, f: Float64Array, w: Float64Array): number }
const NO: Cell = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]

// ---- Carbon, boron nitride, silicon and germanium ------------------------
// Per kind of pair: c, d, h, n, β, λ2, B, λ1, A, then the cutoff R and D.
type Row = [number, number, number, number, number, number, number, number, number, number, number]
const C89 = [3.8049e4, 4.3484, -0.57058, 0.72751, 1.5724e-7] as const, SI = [1.0039e5, 16.217, -0.59825, 0.78734, 1.1e-6] as const, GE = [1.0643e5, 15.652, -0.43884, 0.75627, 9.0166e-7] as const
const SIC = [1.97205, 395.1451, 2.9839, 1597.3111, 2.3573, 0.1527] as const, SIGE = [1.71845, 444.7177, 2.4625, 1799.6347, 2.8996, 0.15] as const
export const TERSOFF: Record<string, Row> = { 'C C': [...C89, 2.2119, 346.74, 3.4879, 1393.6, 1.95, 0.15], 'Si Si': [...SI, 1.7322, 471.18, 2.4799, 1830.8, 2.85, 0.15], 'Ge Ge': [...GE, 1.7047, 419.23, 2.4451, 1769, 2.95, 0.15], 'C Si': [...C89, ...SIC], 'Si C': [...SI, ...SIC], 'Si Ge': [...SI, ...SIGE], 'Ge Si': [...GE, ...SIGE] }
const CF = [3.8049e4, 4.3484, -0.93, 0.72751, 1.5724e-7] as const, BNX = [2.5e4, 4.3484, -0.89, 0.72751, 1.25724e-7] as const
const BN = [2.199, 340, 3.568, 1380, 1.95, 0.05] as const, CB = [2.2054, 339.06891, 3.5279, 1386.78, 1.95, 0.1] as const, CN = [2.2054, 387.575152, 3.5279, 1386.78, 1.95, 0.1] as const
export const FLAT: Record<string, Row> = {
  'C C': [...CF, 2.2119, 430, 3.4879, 1393.6, 1.95, 0.15], 'N B': [...BNX, ...BN], 'B N': [...BNX, ...BN], 'C B': [...CF, ...CB], 'C N': [...CF, ...CN], 'B C': [...BNX, ...CB], 'N C': [...BNX, ...CN],
  'N N': [17.7959, 5.9484, 0, 0.6184432, 0.019251, 2.6272721, 138.77866, 2.8293093, 128.86866, 2, 0.1], 'B B': [0.52629, 0.001587, 0.5, 3.9929061, 1.6e-6, 2.0774982, 43.132016, 2.2372578, 40.0520156, 2, 0.1],
}

export function tersoff(els: string[], table: Record<string, Row>): Force {
  const kinds = [...new Set(els)], K = kinds.length, k = Int32Array.from(els, e => kinds.indexOf(e)), T = kinds.flatMap(a => kinds.map(b => table[`${a} ${b}`]))
  const reach = Math.max(...T.map(r => r[9] + r[10])), mx = new Float64Array(3 * 256), rr = new Float64Array(256), fc = new Float64Array(256), dfc = new Float64Array(256), jj = new Int32Array(256), row = new Int32Array(256)
  return {
    reach, half: false,
    run(x, cell, p, f, w) {
      const c = cell ?? NO; let E = 0
      for (let i = 0; i < els.length; i++) {
        let m = 0
        for (let q = p.at[i]; q < p.at[i + 1]; q++) {
          const j = p.j[q], a = p.s[3 * q], b = p.s[3 * q + 1], d = p.s[3 * q + 2]
          const X = x[3 * j] + a * c[0][0] + b * c[1][0] + d * c[2][0] - x[3 * i], Y = x[3 * j + 1] + a * c[0][1] + b * c[1][1] + d * c[2][1] - x[3 * i + 1], Z = x[3 * j + 2] + a * c[0][2] + b * c[1][2] + d * c[2][2] - x[3 * i + 2]
          const r2 = X * X + Y * Y + Z * Z, t = k[i] * K + k[j], P = T[t], R = P[9], D = P[10]
          if (r2 >= (R + D) * (R + D) || m === 256) continue
          const r = Math.sqrt(r2); mx[3 * m] = X / r; mx[3 * m + 1] = Y / r; mx[3 * m + 2] = Z / r; rr[m] = r; jj[m] = j; row[m] = t
          if (r < R - D) { fc[m] = 1; dfc[m] = 0 } else { const u = Math.PI * (r - R) / (2 * D); fc[m] = 0.5 - 0.5 * Math.sin(u); dfc[m] = -Math.PI / (4 * D) * Math.cos(u) }
          m++
        }
        for (let a = 0; a < m; a++) {
          const P = T[row[a]], [c0, d0, h, n, beta, l2, B, l1, A] = P, r = rr[a], ux = mx[3 * a], uy = mx[3 * a + 1], uz = mx[3 * a + 2], c2 = c0 * c0, d2 = d0 * d0
          let z = 0
          for (let b = 0; b < m; b++) if (b !== a) { const q = h - (ux * mx[3 * b] + uy * mx[3 * b + 1] + uz * mx[3 * b + 2]); z += fc[b] * (1 + c2 / d2 - c2 / (d2 + q * q)) }
          const bz = beta * z, pz = bz > 0 ? bz ** n : 0, bij = (1 + pz) ** (-0.5 / n), rep = A * Math.exp(-l1 * r), att = B * Math.exp(-l2 * r)
          E += 0.5 * fc[a] * (rep - bij * att)
          let g = 0.5 * (dfc[a] * (rep - bij * att) + fc[a] * (-l1 * rep + l2 * bij * att))   // dE/dr along this bond
          const dz = z > 0 ? 0.25 * fc[a] * att * bij * pz / (z * (1 + pz)) : 0              // dE/dζ
          let Fx = g * ux, Fy = g * uy, Fz = g * uz
          if (dz) for (let b = 0; b < m; b++) if (b !== a) {
            const vx = mx[3 * b], vy = mx[3 * b + 1], vz = mx[3 * b + 2], cs = ux * vx + uy * vy + uz * vz, q = h - cs, den = d2 + q * q
            const G = 1 + c2 / d2 - c2 / den, dG = -2 * c2 * q / (den * den), s = dz * fc[b] * dG, rb = rr[b]   // dG is dg/dcosθ
            Fx += s * (vx - cs * ux) / r; Fy += s * (vy - cs * uy) / r; Fz += s * (vz - cs * uz) / r
            const e = dz * dfc[b] * G, Kx = e * vx + s * (ux - cs * vx) / rb, Ky = e * vy + s * (uy - cs * vy) / rb, Kz = e * vz + s * (uz - cs * vz) / rb, j = jj[b]
            f[3 * j] -= Kx; f[3 * j + 1] -= Ky; f[3 * j + 2] -= Kz; f[3 * i] += Kx; f[3 * i + 1] += Ky; f[3 * i + 2] += Kz
            w[0] += Kx * vx * rb; w[1] += Ky * vy * rb; w[2] += Kz * vz * rb
          }
          const j = jj[a]
          f[3 * j] -= Fx; f[3 * j + 1] -= Fy; f[3 * j + 2] -= Fz; f[3 * i] += Fx; f[3 * i + 1] += Fy; f[3 * i + 2] += Fz
          w[0] += Fx * ux * r; w[1] += Fy * uy * r; w[2] += Fz * uz * r
        }
      }
      return E
    },
  }
}

// ---- The weak pull between separate carbon layers --------------------------
const LJ_A = 15.2, LJ_B = 24.1e3
export function layers(group: Int32Array, reach = 10): Force {
  const e = (r: number) => LJ_B / r ** 12 - LJ_A / r ** 6, g = (r: number) => -12 * LJ_B / r ** 13 + 6 * LJ_A / r ** 7, e0 = e(reach), g0 = g(reach)
  return {
    reach, half: true, apart: group,
    run(x, _, p, f, w) {
      let E = 0
      for (let i = 0; i < group.length; i++) for (let q = p.at[i]; q < p.at[i + 1]; q++) {
        const j = p.j[q]
        const X = x[3 * j] - x[3 * i], Y = x[3 * j + 1] - x[3 * i + 1], Z = x[3 * j + 2] - x[3 * i + 2], r2 = X * X + Y * Y + Z * Z; if (r2 >= reach * reach) continue
        const r = Math.sqrt(r2), i6 = 1 / (r2 * r2 * r2); E += (LJ_B * i6 - LJ_A) * i6 - e0 - g0 * (r - reach)
        const s = ((-12 * LJ_B * i6 + 6 * LJ_A) * i6 / r - g0) / r
        f[3 * i] += s * X; f[3 * i + 1] += s * Y; f[3 * i + 2] += s * Z; f[3 * j] -= s * X; f[3 * j + 1] -= s * Y; f[3 * j + 2] -= s * Z; w[0] += s * X * X; w[1] += s * Y * Y; w[2] += s * Z * Z
      }
      return E
    },
  }
}

// ---- Copper, silver, gold, nickel, platinum --------------------------------
/** ε in eV, a in Å, c, n, m. */
export const METALS: Record<string, [number, number, number, number, number]> = { Ni: [1.5707e-2, 3.52, 39.432, 9, 6], Cu: [1.2382e-2, 3.61, 39.432, 9, 6], Ag: [2.5415e-3, 4.09, 144.41, 12, 6], Au: [1.2793e-2, 4.08, 34.408, 10, 8], Pt: [1.9833e-2, 3.92, 34.408, 10, 8] }
/** Whole-number powers, several times quicker than ** in the inner loop. */
const pow = (x: number, n: number) => { let r = 1; for (; n; n >>= 1, x *= x) if (n & 1) r *= x; return r }
export function metal(el: string, n: number): Force {
  const [eps, a, c, N, M] = METALS[el], reach = 2 * a, V0 = 0.5 ** N, dV0 = -N * 0.5 ** N / reach, P0 = 0.5 ** M, dP0 = -M * 0.5 ** M / reach, rho = new Float64Array(n)
  return {
    reach, half: true,
    run(x, cell, p, f, w) {
      const C = cell ?? NO, tot = p.j.length, D = new Float64Array(6 * tot); let E = 0; rho.fill(0)
      // Both sums are shifted so they reach zero smoothly at the cutoff.
      for (let i = 0; i < n; i++) for (let q = p.at[i]; q < p.at[i + 1]; q++) {
        const j = p.j[q], s0 = p.s[3 * q], s1 = p.s[3 * q + 1], s2 = p.s[3 * q + 2]
        const X = x[3 * j] + s0 * C[0][0] + s1 * C[1][0] + s2 * C[2][0] - x[3 * i], Y = x[3 * j + 1] + s0 * C[0][1] + s1 * C[1][1] + s2 * C[2][1] - x[3 * i + 1], Z = x[3 * j + 2] + s0 * C[0][2] + s1 * C[1][2] + s2 * C[2][2] - x[3 * i + 2]
        const r2 = X * X + Y * Y + Z * Z; if (r2 >= reach * reach) continue
        const r = Math.sqrt(r2); const u = a / r, pm = pow(u, M), pn = pow(u, N), k = 6 * q; D[k] = X; D[k + 1] = Y; D[k + 2] = Z; D[k + 3] = r; D[k + 4] = pm; D[k + 5] = pn
        const y = pm - P0 - dP0 * (r - reach); rho[i] += y; rho[j] += y; E += eps * (pn - V0 - dV0 * (r - reach))
      }
      for (let i = 0; i < n; i++) { const q = Math.sqrt(rho[i]); E -= eps * c * q; rho[i] = q ? 0.5 / q : 0 }
      for (let i = 0; i < n; i++) for (let q = p.at[i]; q < p.at[i + 1]; q++) {
        const k = 6 * q, r = D[k + 3]; if (!r) continue
        const j = p.j[q], X = D[k], Y = D[k + 1], Z = D[k + 2]
        const s = eps * (-N * D[k + 5] / r - dV0 - c * (rho[i] + rho[j]) * (-M * D[k + 4] / r - dP0)) / r
        f[3 * i] += s * X; f[3 * i + 1] += s * Y; f[3 * i + 2] += s * Z; f[3 * j] -= s * X; f[3 * j + 1] -= s * Y; f[3 * j + 2] -= s * Z; w[0] += s * X * X; w[1] += s * Y * Y; w[2] += s * Z * Z
      }
      return E
    },
  }
}

// ---- Choosing one ----------------------------------------------------------
export interface Model { name: string; paper: string; doi: string; good: string; bad: string; forces: Force[]; dt: number; group: Int32Array; groups: number; tear: number | null; /** Made for bonds that snap. */ snaps?: boolean }
export const MAX_SIM = 3000

/** Separate pieces: atoms joined by bonds share a number. */
export function pieces(s: Structure): { group: Int32Array; groups: number } {
  const up = Int32Array.from(s.atoms, (_, i) => i), top = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }
  for (const b of findBonds(s)) up[top(b.i)] = top(b.j)
  const ids = new Map<number, number>(), group = up.map((_, i) => { const t = top(i); if (!ids.has(t)) ids.set(t, ids.size); return ids.get(t)! })
  return { group, groups: ids.size }
}

/** The model for pulling and twisting. Joined-up carbon gets the one made for breaking, and the rest keep their usual one. */
export function strong(s: Structure): Model | string {
  const m = pick(s); if (typeof m === 'string' || m.groups > 1 || s.atoms.some(a => a.el !== 'C')) return m
  return { ...m, name: 'Tersoff with screening', paper: 'Pastewka and others, Physical Review B, 2013', doi: '10.1103/PhysRevB.87.205410', good: 'how carbon stretches and snaps. In quantum calculations by Liu and others (2007), perfect graphene gives way when stretched 19% one way and 27% the other. This gives 18% and 25%',
    bad: 'It snaps up to 15% too easily and is about 10% too stiff, and it makes carbon 3% too big. It runs near absolute zero with no flaws, so real carbon breaks sooner. The exact way the pieces tear is one possibility, not a prediction.', forces: [screened(s.atoms.length)], tear: null, snaps: true }
}

/** The right quick model for these atoms, or the reason there isn't one. */
export function pick(s: Structure): Model | string {
  const els = s.atoms.map(a => a.el), set = new Set(els), n = els.length, only = (...l: string[]) => [...set].every(e => l.includes(e))
  if (n < 2) return 'Put at least two atoms on the bench first.'
  if (n > MAX_SIM) return `The built-in models handle up to ${MAX_SIM.toLocaleString()} atoms, and this has ${n.toLocaleString()}. Try a smaller piece.`
  if (set.size === 1 && els[0] in METALS) return { name: 'Sutton-Chen', paper: 'Sutton and Chen, Philosophical Magazine Letters, 1990', doi: '10.1080/09500839008206493', good: 'cell size, how tightly the metal holds together, and the general way small particles wobble and melt', bad: 'It usually melts too cool, and its stiffness can be well off. A perfect crystal is also not ordinary metal, which is made of many small grains.', forces: [metal(els[0], n)], dt: 2, group: new Int32Array(n), groups: 1, tear: null }
  const { group, groups } = pieces(s), bonds = findBonds(s).length * 2 / n, flat = bonds < 3.4, repeats = s.pbc.some(Boolean)
  if (flat && only('B', 'C', 'N') && !only('N') && !only('B')) {
    if (groups > 1 && !only('C')) return "MatterLab has no quick model for how separate boron nitride layers pull on each other. A single layer works."
    if (groups > 1 && repeats) return "Stacked crystals that repeat forever aren't supported yet. Twisted layers and nested tubes from the Nano tab are."
    const pure = only('C')
    return { name: pure ? 'Tersoff, tuned for graphene' : 'Tersoff, for boron nitride', paper: pure ? 'Lindsay and Broido, Physical Review B, 2010' : 'Kınacı and others, Physical Review B, 2012', doi: pure ? '10.1103/PhysRevB.81.205441' : '10.1103/PhysRevB.86.115410', good: 'how sheets and tubes stretch, bend and shake',
      bad: 'Bonds feel artificially tough once they pass 1.8 Å, so it can\'t say when something breaks.' + (groups > 1 ? ' The pull between layers is a separate, simple formula (Girifalco and others, 2000) that makes sliding too easy.' : ''), forces: [tersoff(els, FLAT), ...(groups > 1 ? [layers(group)] : [])], dt: 0.5, group, groups, tear: pure ? 1.8 : 1.9 }
  }
  if (groups > 1 && !repeats) return 'These pieces aren\'t joined, and MatterLab has no quick model for the pull between them.'
  if (only('C', 'Si') || only('Si', 'Ge')) return { name: 'Tersoff', paper: 'Tersoff, Physical Review B, 1989', doi: '10.1103/PhysRevB.39.5566', good: 'the shape and stiffness of diamond-like crystals', bad: 'It melts much too hot, and it can\'t say when something breaks.', forces: [tersoff(els, TERSOFF)], dt: 0.5, group, groups, tear: only('C') ? 1.8 : null }
  const odd = [...set].filter(e => !['C', 'B', 'N', 'Si', 'Ge', ...Object.keys(METALS)].includes(e))
  return odd.length ? `MatterLab has no quick model for ${odd.slice(0, 3).join(', ')}${odd.includes('H') ? '. If hydrogen is only capping edges, build it without the caps' : ''}. The full engine will cover more.` : "MatterLab has no quick model for this mix. The full engine will cover more."
}
