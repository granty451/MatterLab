import type { Force } from './models'

// Tersoff's 1989 carbon formula with the screening of Pastewka, Klemenz, Gumbsch and Moseler (Physical Review B, 2013).
// The usual version cuts bonds off at a fixed length, which makes them pull far too hard just before they break. Here a
// pair keeps its bond as it stretches, out to 4 Å, unless another atom gets between them.
const c0 = 3.8049e4, d0 = 4.3484, h0 = -0.57058, n0 = 0.72751, beta = 1.5724e-7, l2 = 2.2119, B = 346.74, l1 = 3.4879, A = 1393.6, c2 = c0 * c0, d2 = d0 * d0, NEAR = 2, EDGE = 2.4, REACH = 4
/** Twice one over the length of a lone pair of atoms. It sets how strongly nearer atoms weaken a longer bond. */
const K = 2 * (l1 - l2) / Math.log(l1 * A / (l2 * B)), MOST = 160
/** 1 up to 2 Å, falling away by `end`. The small extra terms bring it, its slope and its bend to exactly zero there, so nothing jolts. The slope goes in `slope`. */
let slope = 0
const TAIL = Math.exp(-8), ALL = 1 - 57 * TAIL
const fade = (r: number, end: number) => {
  slope = 0; if (r <= NEAR) return 1; if (r >= end) return 0
  const x = (r - NEAR) / (end - NEAR), x3 = x * x * x, v = Math.exp(-8 * x3); slope = (-24 * x * x * v + TAIL * (600 * x * x - 576 * x3)) / ALL / (end - NEAR); return (v + TAIL * (200 * x3 - 144 * x3 * x - 57)) / ALL
}

export function screened(n: number): Force {
  const X = new Float64Array(MOST), Y = new Float64Array(MOST), Z = new Float64Array(MOST), R = new Float64Array(MOST), S = new Float64Array(MOST), dS = new Float64Array(MOST), J = new Int32Array(MOST), on = new Int32Array(MOST), fr = new Float64Array(MOST), gx = new Float64Array(MOST), gy = new Float64Array(MOST), gz = new Float64Array(MOST)
  return {
    reach: REACH, half: false,
    run(x, cell, p, f, w) {
      let E = 0
      for (let i = 0; i < n; i++) {
        let m = 0, close = 0
        for (let q = p.at[i]; q < p.at[i + 1] && m < MOST; q++) {
          const j = p.j[q]; let u = x[3 * j] - x[3 * i], v = x[3 * j + 1] - x[3 * i + 1], t = x[3 * j + 2] - x[3 * i + 2]
          if (cell) { const a = p.s[3 * q], b = p.s[3 * q + 1], d = p.s[3 * q + 2]; u += a * cell[0][0] + b * cell[1][0] + d * cell[2][0]; v += a * cell[0][1] + b * cell[1][1] + d * cell[2][1]; t += a * cell[0][2] + b * cell[1][2] + d * cell[2][2] }
          const r2 = u * u + v * v + t * t
          if (r2 >= REACH * REACH) continue
          // The nearest go first, because they're the ones most likely to be in the way of the rest.
          let at = m++; if (r2 < NEAR * NEAR) { const o = close++; X[at] = X[o]; Y[at] = Y[o]; Z[at] = Z[o]; R[at] = R[o]; J[at] = J[o]; at = o }
          X[at] = u; Y[at] = v; Z[at] = t; R[at] = Math.sqrt(r2); J[at] = j
        }
        // How much of each bond is left, given what stands between its two atoms.
        let bonds = 0
        for (let a = 0; a < m; a++) {
          dS[a] = fr[a] = gx[a] = gy[a] = gz[a] = 0; S[a] = 1
          if (R[a] > NEAR) {
            let sum = 0; const r2 = R[a] * R[a]
            for (let k = 0; k < m; k++) if (k !== a) {
              const u = X[k] - X[a], v = Y[k] - Y[a], t = Z[k] - Z[a], P = R[k] * R[k] / r2, Q = (u * u + v * v + t * t) / r2, D = P - Q, den = 1 - D * D; if (den <= 0) continue
              const C = (2 * (P + Q) - D * D - 1) / den; if (C >= 3) continue; if (C <= 1) { sum = Infinity; break }
              const y = (3 - C) / (C - 1); sum += y * y; if (sum > 40) { sum = Infinity; break }
            }
            const near = fade(R[a], EDGE); S[a] = sum === Infinity ? near : near + (1 - near) * fade(R[a], REACH) * Math.exp(-sum)
          }
          if (S[a] > 1e-12) on[bonds++] = a
        }
        for (let p1 = 0; p1 < bonds; p1++) {
          const a = on[p1], r = R[a], ux = X[a] / r, uy = Y[a] / r, uz = Z[a] / r; let z = 0
          for (let p2 = 0; p2 < bonds; p2++) if (p2 !== p1) { const k = on[p2], q = h0 - (ux * X[k] + uy * Y[k] + uz * Z[k]) / R[k], y = K * (r - R[k]); z += S[k] * Math.exp(y * y * y) * (1 + c2 / d2 - c2 / (d2 + q * q)) }
          const pz = z > 0 ? Math.exp(n0 * Math.log(beta * z)) : 0, bij = Math.exp(-0.5 / n0 * Math.log1p(pz)), rep = A * Math.exp(-l1 * r), att = B * Math.exp(-l2 * r), whole = 0.5 * (rep - bij * att)
          E += S[a] * whole; dS[a] += whole; fr[a] += 0.5 * S[a] * (l2 * bij * att - l1 * rep)
          const dz = z > 0 ? 0.25 * S[a] * att * bij * pz / (z * (1 + pz)) : 0; if (!dz) continue
          for (let p2 = 0; p2 < bonds; p2++) if (p2 !== p1) {
            const k = on[p2], rk = R[k], vx = X[k] / rk, vy = Y[k] / rk, vz = Z[k] / rk, cs = ux * vx + uy * vy + uz * vz, q = h0 - cs, den = d2 + q * q, y = K * (r - rk), H = Math.exp(y * y * y), G = 1 + c2 / d2 - c2 / den
            dS[k] += dz * H * G; const dh = dz * S[k] * H * G * 3 * K * y * y; fr[a] += dh; fr[k] -= dh
            const s = dz * S[k] * H * -2 * c2 * q / (den * den)
            gx[a] += s * (vx - cs * ux) / r; gy[a] += s * (vy - cs * uy) / r; gz[a] += s * (vz - cs * uz) / r
            gx[k] += s * (ux - cs * vx) / rk; gy[k] += s * (uy - cs * vy) / rk; gz[k] += s * (uz - cs * vz) / rk
          }
        }
        // Then what moving each atom does to those screens.
        for (let a = 0; a < m; a++) if (R[a] > NEAR && S[a] > 1e-12 && dS[a]) {
          const near = fade(R[a], EDGE), dn = slope, far = fade(R[a], REACH), df = slope, r2 = R[a] * R[a], through = near < 1 ? (S[a] - near) / ((1 - near) * far) : 0
          fr[a] += dS[a] * (dn * (1 - far * through) + (1 - near) * df * through)
          const T = dS[a] * (1 - near) * far * through; if (!T) continue
          for (let k = 0; k < m; k++) if (k !== a) {
            const u = X[k] - X[a], v = Y[k] - Y[a], t = Z[k] - Z[a], P = R[k] * R[k] / r2, Q = (u * u + v * v + t * t) / r2, D = P - Q, den = 1 - D * D; if (den <= 0) continue
            const C = (2 * (P + Q) - D * D - 1) / den; if (C >= 3) continue
            const dC = T * 4 * (3 - C) / (C - 1) ** 3, cs = 2 / den, cd = 2 * D * (C - 1) / den, dP = dC * (cs + cd), dQ = dC * (cs - cd)
            // P and Q are squared lengths over the bond's own, so each pulls on two pairs of atoms.
            fr[a] -= 2 * (dP * P + dQ * Q) / R[a]; fr[k] += 2 * dP * R[k] / r2; const g = 2 * dQ / r2
            gx[k] += g * u; gy[k] += g * v; gz[k] += g * t; gx[a] -= g * u; gy[a] -= g * v; gz[a] -= g * t
          }
        }
        for (let a = 0; a < m; a++) {
          const g = fr[a] / R[a], Fx = gx[a] + g * X[a], Fy = gy[a] + g * Y[a], Fz = gz[a] + g * Z[a], j = J[a]; if (!Fx && !Fy && !Fz) continue
          f[3 * j] -= Fx; f[3 * j + 1] -= Fy; f[3 * j + 2] -= Fz; f[3 * i] += Fx; f[3 * i + 1] += Fy; f[3 * i + 2] += Fz; w[0] += Fx * X[a]; w[1] += Fy * Y[a]; w[2] += Fz * Z[a]
        }
      }
      return E
    },
  }
}
