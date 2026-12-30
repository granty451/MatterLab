import { cross, sub, unit, type V3 } from '../core/structure'

/**
 * Round struts joined rigidly at their ends, in newtons and millimetres.
 * Each strut stretches, bends, shears and twists like a textbook (Timoshenko) beam, measured from its own moving line,
 * so big movements and buckling are included. The material itself is springy right up until it breaks.
 */
export interface Stuff { E: number; nu: number }
/** `stub` is how much of each end, in millimetres, is buried in the joint and moves with it. */
export interface Strut { a: number; b: number; r: number; stub?: [number, number] }

export class Frame {
  readonly n: number; x: Float64Array; R: Float64Array
  /** What it takes to hold each point still: forces, then turning forces. */
  g: Float64Array; hold: Uint8Array
  /** Stress in each strut: stretch (squash is minus) and the most from bending, in MPa. */
  pull: Float64Array; bend: Float64Array; energy = 0
  private k: { a: number; b: number; L: number; s: number; o: number; r: number; EA: number; k1: number; k2: number; GJ: number; e: V3[] }[]

  constructor(points: V3[], struts: Strut[], { E, nu }: Stuff) {
    this.n = points.length; this.x = Float64Array.from(points.flat()); this.R = new Float64Array(9 * this.n); for (let i = 0; i < this.n; i++) this.R[9 * i] = this.R[9 * i + 4] = this.R[9 * i + 8] = 1
    this.g = new Float64Array(6 * this.n); this.hold = new Uint8Array(6 * this.n); this.pull = new Float64Array(struts.length); this.bend = new Float64Array(struts.length)
    const G = E / 2 / (1 + nu), form = 6 * (1 + nu) / (7 + 6 * nu) // Cowper's shear factor for a solid round bar.
    this.k = struts.map(({ a, b, r, stub: [s, o] = [0, 0] }) => {
      const d = sub(points[b], points[a]), L = Math.hypot(...d) - s - o, t = unit(d), u = unit(cross(t, Math.abs(t[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0])), A = Math.PI * r * r, I = A * r * r / 4, soft = 12 * E * I / (form * G * A * L * L)
      return { a, b, L, s, o, r, EA: E * A, k1: (4 + soft) * E * I / L / (1 + soft), k2: (2 - soft) * E * I / L / (1 + soft), GJ: 2 * G * I / L, e: [t, u, cross(t, u)] }
    })
  }

  /** Works out the energy, and fills in the forces and stresses. */
  private run(x: Float64Array, R: Float64Array, g: Float64Array) {
    g.fill(0); let U = 0
    for (let q = 0; q < this.k.length; q++) {
      const { a, b, L, s, o: s2, r, EA, k1, k2, GJ, e: [e, f, h] } = this.k[q], A = 9 * a, B = 9 * b
      const tx = R[A] * e[0] + R[A + 1] * e[1] + R[A + 2] * e[2], ty = R[A + 3] * e[0] + R[A + 4] * e[1] + R[A + 5] * e[2], tz = R[A + 6] * e[0] + R[A + 7] * e[1] + R[A + 8] * e[2]
      const ux = R[B] * e[0] + R[B + 1] * e[1] + R[B + 2] * e[2], uy = R[B + 3] * e[0] + R[B + 4] * e[1] + R[B + 5] * e[2], uz = R[B + 6] * e[0] + R[B + 7] * e[1] + R[B + 8] * e[2]
      let cx = x[3 * b] - x[3 * a] - s * tx - s2 * ux, cy = x[3 * b + 1] - x[3 * a + 1] - s * ty - s2 * uy, cz = x[3 * b + 2] - x[3 * a + 2] - s * tz - s2 * uz; const l = Math.sqrt(cx * cx + cy * cy + cz * cz); cx /= l; cy /= l; cz /= l
      const p = cx * tx + cy * ty + cz * tz, o = cx * ux + cy * uy + cz * uz, d = tx * ux + ty * uy + tz * uz, i2 = 2 - 2 * p, j2 = 2 - 2 * o, ij = d - p * o
      const strain = (l - L) / L + (2 * i2 + 2 * j2 - ij) / 30, N = EA * strain, w = N * L / 30
      const Ui = k1 / 2 + 2 * w, Uj = k2 - w, Up = -2 * Ui - Uj * o, Uo = -2 * Ui - Uj * p // How the energy changes with each cosine.
      let wx = 0, wy = 0, wz = 0, ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0
      for (const v of [f, h]) {
        const mx = R[A] * v[0] + R[A + 1] * v[1] + R[A + 2] * v[2], my = R[A + 3] * v[0] + R[A + 4] * v[1] + R[A + 5] * v[2], mz = R[A + 6] * v[0] + R[A + 7] * v[1] + R[A + 8] * v[2]
        const nx = R[B] * v[0] + R[B + 1] * v[1] + R[B + 2] * v[2], ny = R[B + 3] * v[0] + R[B + 4] * v[1] + R[B + 5] * v[2], nz = R[B + 6] * v[0] + R[B + 7] * v[1] + R[B + 8] * v[2]
        const mn = mx * nx + my * ny + mz * nz, cm = cx * mx + cy * my + cz * mz, cn = cx * nx + cy * ny + cz * nz
        wx += my * nz - mz * ny; wy += mz * nx - mx * nz; wz += mx * ny - my * nx
        ax += nx * cm - cx * mn; ay += ny * cm - cy * mn; az += nz * cm - cz * mn; bx += cx * mn - mx * cn; by += cy * mn - my * cn; bz += cz * mn - mz * cn
      }
      const twist = (cx * wx + cy * wy + cz * wz) / 2, T = GJ * twist / 2
      U += EA * L * strain * strain / 2 + k1 / 2 * (i2 + j2) + k2 * ij + GJ * twist * twist / 2
      // Pull along the strut, and the sideways push that goes with bending.
      let vx = Up * tx + Uo * ux + T * wx, vy = Up * ty + Uo * uy + T * wy, vz = Up * tz + Uo * uz + T * wz; const vc = vx * cx + vy * cy + vz * cz
      const Fx = N * cx + (vx - vc * cx) / l, Fy = N * cy + (vy - vc * cy) / l, Fz = N * cz + (vz - vc * cz) / l
      const Mx = Up * (ty * cz - tz * cy) + Uj * (ty * uz - tz * uy), My = Up * (tz * cx - tx * cz) + Uj * (tz * ux - tx * uz), Mz = Up * (tx * cy - ty * cx) + Uj * (tx * uy - ty * ux)
      const Kx = Uo * (uy * cz - uz * cy) - Uj * (ty * uz - tz * uy), Ky = Uo * (uz * cx - ux * cz) - Uj * (tz * ux - tx * uz), Kz = Uo * (ux * cy - uy * cx) - Uj * (tx * uy - ty * ux)
      const P = 3 * a, Q = 3 * b, V = 3 * this.n + P, W = 3 * this.n + Q
      g[P] -= Fx; g[P + 1] -= Fy; g[P + 2] -= Fz; g[Q] += Fx; g[Q + 1] += Fy; g[Q + 2] += Fz
      g[V] += Mx + T * ax - s * (ty * Fz - tz * Fy); g[V + 1] += My + T * ay - s * (tz * Fx - tx * Fz); g[V + 2] += Mz + T * az - s * (tx * Fy - ty * Fx)
      g[W] += Kx + T * bx - s2 * (uy * Fz - uz * Fy); g[W + 1] += Ky + T * by - s2 * (uz * Fx - ux * Fz); g[W + 2] += Kz + T * bz - s2 * (ux * Fy - uy * Fx)
      this.pull[q] = N / (Math.PI * r * r); this.bend[q] = 4 * Math.sqrt(Math.max(Mx * Mx + My * My + Mz * Mz, Kx * Kx + Ky * Ky + Kz * Kz)) / (Math.PI * r ** 3)
    }
    return U
  }
  /** Moves every point by `t` times `v`: a shift, then a turn. */
  private step(v: Float64Array, t: number, x: Float64Array, R: Float64Array) {
    const m = 3 * this.n; for (let i = 0; i < m; i++) x[i] = this.x[i] + t * v[i]
    for (let i = 0; i < this.n; i++) {
      const a = t * v[m + 3 * i], b = t * v[m + 3 * i + 1], c = t * v[m + 3 * i + 2], q = a * a + b * b + c * c, w = Math.sqrt(q), S = w > 1e-4 ? Math.sin(w) / w : 1 - q / 6, C = w > 1e-4 ? (1 - Math.cos(w)) / q : 0.5 - q / 24, o = 9 * i
      for (let k = 0; k < 3; k++) { const X = this.R[o + k], Y = this.R[o + 3 + k], Z = this.R[o + 6 + k], d = a * X + b * Y + c * Z; R[o + k] = X + S * (b * Z - c * Y) + C * (a * d - q * X); R[o + 3 + k] = Y + S * (c * X - a * Z) + C * (b * d - q * Y); R[o + 6 + k] = Z + S * (a * Y - b * X) + C * (c * d - q * Z) }
    }
  }
  /** Forces where things are now. */
  look() { this.energy = this.run(this.x, this.R, this.g) }

  /** Lets go of everything that isn't held until nothing wants to move. True if it got there. */
  settle(tol?: number): boolean { for (const s = this.settling(tol); ;) { const { done, value } = s.next(); if (done) return value } }
  /** The same, stopping for breath between rounds so a phone can keep drawing. */
  *settling(tol = 1e-4, rounds = 60): Generator<null, boolean> {
    const m = 6 * this.n, x = new Float64Array(3 * this.n), R = new Float64Array(9 * this.n), h = new Float64Array(m), r = new Float64Array(m), z = new Float64Array(m), p = new Float64Array(m), d = new Float64Array(m), D = new Float64Array(m).fill(1e-9)
    for (let q = 0; q < this.k.length; q++) { const { a, b, L, s, o, EA, k1, GJ, e: [t] } = this.k[q], side = 4 * k1 / L / L; for (const [i, e] of [[a, s], [b, o]]) for (let c = 0; c < 3; c++) { D[3 * i + c] += EA / L * t[c] ** 2 + side; D[3 * this.n + 3 * i + c] += k1 + GJ + side * e * (L + e) } }
    const free = (v: Float64Array) => { for (let i = 0; i < m; i++) if (this.hold[i]) v[i] = 0 }, dot = (a: Float64Array, b: Float64Array) => { let t = 0; for (let i = 0; i < m; i++) t += a[i] * b[i]; return t }
    for (let round = 0; round < rounds; round++) {
      if (round) yield null
      this.look(); let size = 0; for (let i = 0; i < 3 * this.n; i++) size = Math.max(size, Math.abs(this.g[i]))
      for (let i = 0; i < m; i++) r[i] = -this.g[i]; free(r); let off = 0; for (let i = 0; i < m; i++) off = Math.max(off, Math.abs(r[i]) * (i < 3 * this.n ? 1 : 0.2)); if (off <= tol * size + 1e-9) return true
      // Newton's method: solve for the step with conjugate gradients, feeling out the stiffness by nudging.
      d.fill(0); let rz = 0; for (let i = 0; i < m; i++) { z[i] = r[i] / D[i]; p[i] = z[i]; rz += r[i] * z[i] } const start = rz
      for (let it = 0; it < 1500 && rz > start * 1e-4; it++) {
        let big = 0; for (let i = 0; i < m; i++) big = Math.max(big, Math.abs(p[i])); const eps = 1e-6 / (big || 1)
        this.step(p, eps, x, R); this.run(x, R, h); for (let i = 0; i < m; i++) h[i] = (h[i] - this.g[i]) / eps; free(h)
        const curve = dot(p, h); if (curve <= 0) { if (!it) d.set(p); break } // It wants to buckle: go with the best way down so far.
        const al = rz / curve; let next = 0; for (let i = 0; i < m; i++) { d[i] += al * p[i]; r[i] -= al * h[i]; z[i] = r[i] / D[i]; next += r[i] * z[i] }
        const be = next / rz; rz = next; for (let i = 0; i < m; i++) p[i] = z[i] + be * p[i]
      }
      const slope = dot(this.g, d), was = this.energy; let t = 1, big = 0; for (let i = 3 * this.n; i < m; i++) big = Math.max(big, Math.abs(d[i])); if (big > 0.4) t = 0.4 / big
      for (let i = 0; ; i++) { this.step(d, t, x, R); if (this.run(x, R, h) <= was + 1e-4 * t * slope + 1e-12 * Math.abs(was) || i > 25) break; t /= 2 }
      this.x.set(x); this.R.set(R)
    }
    this.look(); return false
  }
}
