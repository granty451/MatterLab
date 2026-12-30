import { centre, ELEMENT, toCart, volume, type Cell, type Structure, type V3 } from '../core/structure'
import { pick, strong, type Model } from './models'
import { findPairs, type Pairs } from './pairs'

export const KB = 8.617333e-5, ACC = 9.648533e-3   // eV per kelvin; eV/Å per atomic mass unit, to Å per femtosecond squared
export const GPA = 160.21766
const SKIN = 0.6
/** A carbon bond longer than this counts as snapped, Å. */
const SNAP = 2.1

/** Atoms with forces and speeds. Knows nothing about the screen. */
export class Sim {
  n: number; x: Float64Array; v: Float64Array; f: Float64Array; m: Float64Array; w = new Float64Array(3); held: Uint8Array; cell: Cell | null; pbc: boolean[]; e = 0; time = 0
  private lists: Pairs[] = []; private seen: Float64Array; private spare: number | null = null
  constructor(public s: Structure, public model: Model, private random: () => number = Math.random) {
    this.n = s.atoms.length; this.x = Float64Array.from(s.atoms.flatMap(a => a.p)); this.v = new Float64Array(3 * this.n); this.f = new Float64Array(3 * this.n)
    this.m = Float64Array.from(s.atoms, a => ELEMENT[a.el].mass); this.held = new Uint8Array(this.n); this.cell = s.cell && s.cell.map(r => [...r]) as Cell; this.pbc = [...s.pbc]; this.seen = new Float64Array(3 * this.n); this.forces()
  }
  forces() {
    let far = this.lists.length ? 0 : 1e9
    for (let i = 0; i < this.n && far < 1e9; i++) far = Math.max(far, (this.x[3 * i] - this.seen[3 * i]) ** 2 + (this.x[3 * i + 1] - this.seen[3 * i + 1]) ** 2 + (this.x[3 * i + 2] - this.seen[3 * i + 2]) ** 2)
    if (far > SKIN * SKIN / 4) { this.lists = this.model.forces.map(f => findPairs(this.x, this.cell, this.pbc, f.reach + SKIN, f.half, f.apart)); this.seen.set(this.x) }
    this.f.fill(0); this.w.fill(0); this.e = 0
    this.model.forces.forEach((f, k) => { this.e += f.run(this.x, this.cell, this.lists[k], this.f, this.w) })
    for (let i = 0; i < this.n; i++) if (this.held[i]) this.f[3 * i] = this.f[3 * i + 1] = this.f[3 * i + 2] = 0
    return this.e
  }
  /** Stretches the box and everything in it along x, y or z. */
  strain(k: number, by: number) {
    for (let i = 0; i < this.n; i++) this.x[3 * i + k] *= 1 + by
    if (this.cell) for (const r of this.cell) r[k] *= 1 + by
    this.lists = []
  }
  biggest() { let q = 0; for (let i = 0; i < this.n; i++) q = Math.max(q, this.f[3 * i] ** 2 + this.f[3 * i + 1] ** 2 + this.f[3 * i + 2] ** 2); return Math.sqrt(q) }
  kinetic() { let q = 0; for (let i = 0; i < 3 * this.n; i++) q += this.m[(i / 3) | 0] * this.v[i] * this.v[i]; return q / (2 * ACC) }
  temperature() { let free = 0; for (const h of this.held) free += h ? 0 : 3; return free > 3 ? 2 * this.kinetic() / ((free - (free === 3 * this.n ? 3 : 0)) * KB) : 0 }
  private normal() { if (this.spare !== null) { const s = this.spare; this.spare = null; return s } const r = Math.sqrt(-2 * Math.log(1 - this.random())), t = 2 * Math.PI * this.random(); this.spare = r * Math.sin(t); return r * Math.cos(t) }
  /** One moment of real motion. With `T`, atoms are also nudged as if touching something at that temperature. */
  step(dt: number, T: number | null) {
    const { x, v, f, m, held } = this, half = dt / 2 * ACC
    for (let i = 0; i < this.n; i++) if (!held[i]) for (let k = 3 * i; k < 3 * i + 3; k++) { v[k] += half * f[k] / m[i]; x[k] += dt / 2 * v[k] }
    if (T !== null) {
      const a = Math.exp(-dt / 200), b = Math.sqrt((1 - a * a) * KB * T * ACC); let free = true; const p = [0, 0, 0]; let M = 0
      for (let i = 0; i < this.n; i++) { if (held[i]) { free = false; continue } const c = b / Math.sqrt(m[i]); M += m[i]; for (let k = 0; k < 3; k++) { v[3 * i + k] = a * v[3 * i + k] + c * this.normal(); p[k] += m[i] * v[3 * i + k] } }
      if (free) for (let i = 0; i < 3 * this.n; i++) v[i] -= p[i % 3] / M
    }
    for (let i = 0; i < this.n; i++) if (!held[i]) for (let k = 3 * i; k < 3 * i + 3; k++) x[k] += dt / 2 * v[k]
    this.forces()
    for (let i = 0; i < this.n; i++) if (!held[i]) for (let k = 3 * i; k < 3 * i + 3; k++) v[k] += half * f[k] / m[i]
    this.time += dt
  }
  /** Rolls downhill until no atom feels more than `tol` eV/Å. */
  *settle(tol: number, most = 4000): Generator<number, boolean> {
    let dt = 0.1, a = 0.1, down = 0; const u = new Float64Array(3 * this.n)
    this.forces()
    for (let c = 0; c < most; c++) {
      const big = this.biggest(); if (big < tol) return true
      let P = 0, vv = 0, ff = 0; for (let k = 0; k < u.length; k++) { P += this.f[k] * u[k]; vv += u[k] * u[k]; ff += this.f[k] * this.f[k] }
      if (P > 0) { const s = a * Math.sqrt(vv / ff); for (let k = 0; k < u.length; k++) u[k] = (1 - a) * u[k] + s * this.f[k]; if (++down > 5) { dt = Math.min(dt * 1.1, 0.35); a *= 0.99 } } else { u.fill(0); a = 0.1; dt *= 0.5; down = 0 }
      let q = 0; for (let k = 0; k < u.length; k++) { u[k] += dt * this.f[k]; q = Math.max(q, Math.abs(dt * u[k])) }
      const cap = Math.min(1, 0.15 / q); for (let k = 0; k < u.length; k++) this.x[k] += cap * dt * u[k]
      this.forces(); yield big
    }
    return false
  }
  /** Settles the atoms, and lets the box find its own size along `axes`. */
  *settleBox(axes: number[], tol: number, most = 4000): Generator<number, boolean> {
    let ok = yield* this.settle(tol, most); if (!axes.length || !this.cell) return ok
    // Newton steps on each side of the box. The first guess at stiffness is deliberately high, so it can't overshoot.
    const stiff = axes.map(() => 60 * this.n), was = axes.map(k => this.w[k]), by = axes.map(() => 0)
    for (let turn = 0; turn < 25; turn++) {
      if (Math.max(...axes.map(k => Math.abs(this.w[k]))) / this.n < 2e-3) return ok
      axes.forEach((k, i) => { was[i] = this.w[k]; by[i] = Math.max(-0.02, Math.min(0.02, -this.w[k] / stiff[i])); this.strain(k, by[i]) })
      ok = yield* this.settle(tol, most)
      axes.forEach((k, i) => { const s = (this.w[k] - was[i]) / by[i]; if (s > 5 * this.n && s < 300 * this.n) stiff[i] = s })
    }
    return ok
  }
  structure(): Structure { return { ...this.s, cell: this.cell && this.cell.map(r => [...r]) as Cell, pbc: [...this.pbc] as Structure['pbc'], atoms: this.s.atoms.map((a, i) => ({ ...a, p: [this.x[3 * i], this.x[3 * i + 1], this.x[3 * i + 2]] as V3 })) } }
}

export type Action = 'settle' | 'heat' | 'stretch' | 'twist' | 'slide'
export interface Now { state: string; rows: [string, string, string][]; graph: { x: string; y: string; points: [number, number][] } | null; done?: string; /** A moment of snapping, to keep and play quickly. */ snap?: boolean }
/** One moment kept from a run, so it can be played at a pace people can follow and then dragged back and forth. */
export interface Frame { x: Float32Array; cell: Cell | null; now: Now; glow: Float32Array | null }
/** The shape `at` frames in, blending the two frames either side. */
export function between(s: Structure, frames: Frame[], at: number): { s: Structure; frame: Frame } {
  const i = Math.max(0, Math.min(frames.length - 1, Math.floor(at))), a = frames[i], b = frames[Math.min(i + 1, frames.length - 1)], t = Math.max(0, Math.min(1, at - i)), mix = (p: number, q: number) => p + (q - p) * t
  return { frame: a, s: { ...s, cell: a.cell && a.cell.map((r, j) => r.map((v, k) => mix(v, b.cell![j][k]))) as Cell, atoms: s.atoms.map((o, j) => ({ ...o, p: [0, 1, 2].map(k => mix(a.x[3 * j + k], b.x[3 * j + k])) as V3 })) } }
}
export interface Run { frame(now: Now): Frame;  /** How hot or how strained each atom is, 0 to 1, for colouring. */ glow(): Float32Array | null; sim: Sim; model: Model; next(): Now | null; set(kelvin: number): void }

const span = (s: Structure) => [0, 1, 2].map(k => { let lo = Infinity, hi = -Infinity; for (const a of s.atoms) { lo = Math.min(lo, a.p[k]); hi = Math.max(hi, a.p[k]) } return hi - lo })
/** Which actions make sense for this structure. */
export function actions(s: Structure, m: Model): Record<Action, string | null> {
  const [x, y, z] = span(s), long = z > 1.3 * Math.max(x, y) && !(s.pbc[0] || s.pbc[1])
  const nest = m.groups > 1 && !s.pbc.some(Boolean) && nested(s, m)
  return { settle: null, heat: null,
    stretch: s.pbc.some(Boolean) ? null : 'Stretching needs something that repeats, such as a nanotube, a sheet or a crystal.',
    twist: long && s.atoms.length > 40 ? null : 'Twisting needs something long and thin that isn\'t part of a sheet or crystal, such as a nanotube with more repeats.',
    slide: nest ? null : 'Sliding needs tubes inside tubes. Build some in the Nano tab.' }
}
const nested = (s: Structure, m: Model) => { const r = [...Array(m.groups)].map((_, g) => { const a = s.atoms.filter((_, i) => m.group[i] === g), c = centre(a); return a.reduce((q, b) => q + Math.hypot(b.p[0] - c[0], b.p[1] - c[1]), 0) / a.length }); const [x, , z] = span(s); return z > 8 && x > 8 && Math.max(...r) - Math.min(...r) > 2 }
/** Area that carries the load. One layer of carbon counts as 3.35 Å thick, the usual convention. */
function area(s: Structure, cell: Cell, k: number): number {
  const on = s.pbc.filter(Boolean).length; if (on === 3) return volume(cell) / cell[k][k]
  const other = [0, 1, 2].filter(q => q !== k), side = on === 2 ? cell[other.find(q => s.pbc[q])!][other.find(q => s.pbc[q])!] : 0
  if (on === 2) return side * 3.35
  const c = centre(s.atoms), r = s.atoms.reduce((q, a) => q + Math.hypot(...other.map(o => a.p[o] - c[o])), 0) / s.atoms.length, sp = span(s), thin = Math.min(...other.map(o => sp[o]))
  return thin > 2 ? 2 * Math.PI * r * 3.35 : (Math.max(...other.map(o => sp[o])) + 1.23) * 3.35
}
const num = (v: number, d = 0) => v.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })

/** Longest carbon-style bond, to notice when the model is leaving the range it was made for. */
function longest(sim: Sim, pairs: [number, number, V3][]) { let q = 0; for (const [i, j, s] of pairs) { const t = sim.cell ? toCart(sim.cell, s) : [0, 0, 0]; q = Math.max(q, Math.hypot(sim.x[3 * j] + t[0] - sim.x[3 * i], sim.x[3 * j + 1] + t[1] - sim.x[3 * i + 1], sim.x[3 * j + 2] + t[2] - sim.x[3 * i + 2])) } return q }

export function start(s0: Structure, act: Action, kelvin: number, random?: () => number): Run | string {
  const picked = act === 'stretch' || act === 'twist' ? strong(s0) : pick(s0); if (typeof picked === 'string') return picked
  const model: Model = picked
  const no = actions(s0, model)[act]; if (no) return no
  const s: Structure = act === 'twist' ? { ...s0, cell: null, pbc: [false, false, false] } : s0
  const sim = new Sim(s, model, random), axes = [0, 1, 2].filter(k => s.pbc[k]), E0 = sim.e, tol = 0.02; let T = kelvin
  const near = findPairs(sim.x, sim.cell, sim.pbc, model.tear ?? (model.snaps ? 1.8 : 0.1), true), bonds: [number, number, V3][] = []
  for (let i = 0; i < sim.n; i++) for (let q = near.at[i]; q < near.at[i + 1]; q++) if (model.group[i] === model.group[near.j[q]]) bonds.push([i, near.j[q], [near.s[3 * q], near.s[3 * q + 1], near.s[3 * q + 2]]])
  const torn = () => model.tear !== null && longest(sim, bonds) > model.tear, points: [number, number][] = []
  const STOP = 'A bond has stretched past the point where this model can be trusted, so MatterLab stops here. What it would show next is not real.'

  const rnd = random ?? Math.random, jolt = () => { for (let i = 0; i < 3 * sim.n; i++) if (!sim.held[(i / 3) | 0]) sim.x[i] += 0.02 * (rnd() - 0.5) }
  const long = (i: number, j: number, q: V3) => { const t = sim.cell ? toCart(sim.cell, q) : [0, 0, 0]; return Math.hypot(sim.x[3 * j] + t[0] - sim.x[3 * i], sim.x[3 * j + 1] + t[1] - sim.x[3 * i + 1], sim.x[3 * j + 2] + t[2] - sim.x[3 * i + 2]) }
  const snapped = () => bonds.reduce((a, [i, j, q]) => a + (long(i, j, q) > SNAP ? 1 : 0), 0)
  const count = (): Now['rows'] => model.snaps ? [['Bonds snapped', num(snapped()), '']] : []
  /** Settles, and keeps moments along the way when a lot is moving, so a snap can be watched. */
  function* ease(it: Generator<number, boolean>, out: () => Now): Generator<Now> { let c = 0, keep = 90; for (let r = it.next(); !r.done; r = it.next()) { const snap = model.snaps && ++c > keep && snapped() > 0; if (snap) keep = c * 1.15 + 6; yield snap ? { ...out(), snap } : out() } }
  function* go(): Generator<Now, Now> {
    const first = (big: number): Now => ({ state: 'Letting the atoms settle first', rows: [['Strongest push', num(big, 2), 'eV/Å']], graph: null })
    if (act === 'settle') {
      const it = sim.settleBox(axes, 0.01); let r = it.next(), c = 0
      const rows = (big: number): Now['rows'] => [['Energy given up', num((E0 - sim.e) / sim.n, 3), 'eV/atom'], ['Strongest push', num(big, 3), 'eV/Å'], ['Energy per atom', num(sim.e / sim.n, 2), 'eV']]
      while (!r.done) { if (c++ % 2 === 0) points.push([points.length, (sim.e - E0) / sim.n]); yield { state: 'Rolling downhill to a calmer shape', rows: rows(r.value), graph: { x: 'Steps', y: 'Energy, eV/atom', points } }; r = it.next() }
      return { state: '', rows: rows(sim.biggest()), graph: { x: 'Steps', y: 'Energy, eV/atom', points }, done: r.value ? 'It found a resting shape in this model. That means it holds together here, not that it would in real life.' : "It didn't fully settle. Run it again to carry on." }
    }
    if (act === 'heat') {
      const pre = sim.settleBox(axes, 0.05); for (let r = pre.next(); !r.done; r = pre.next()) yield first(r.value)
      const x0 = sim.x.slice(); let mean = 0, c = 0
      for (let i = 0; i < 3 * sim.n; i++) sim.v[i] = 0
      for (;;) {
        sim.step(T > 1500 ? model.dt / 2 : model.dt, T); const t = sim.temperature(); mean += (t - mean) / Math.min(++c, 200)
        const d = [0, 0, 0]; for (let i = 0; i < 3 * sim.n; i++) d[i % 3] += (sim.x[i] - x0[i]) / sim.n
        let q = 0; for (let i = 0; i < 3 * sim.n; i++) q += (sim.x[i] - x0[i] - d[i % 3]) ** 2
        const go = Math.sqrt(q / sim.n); if (c % 10 === 1) { points.push([sim.time / 1000, go]); if (points.length > 600) points.splice(0, points.length, ...points.filter((_, i) => i % 2 === 0)) }
        yield { state: `Kept at ${num(T)} K`, rows: [['Temperature', num(mean), 'K'], ['Average wander', num(go, 2), 'Å'], ['Time passed', num(sim.time / 1000, 2), 'ps']], graph: { x: 'Time, ps', y: 'Wandered, Å', points } }
      }
    }
    if (act === 'stretch') {
      const k = s.pbc[2] && !(s.pbc[0] || s.pbc[1]) ? 2 : axes[0], side = axes.filter(a => a !== k), pre = sim.settleBox(axes, tol)
      for (let r = pre.next(); !r.done; r = pre.next()) yield first(r.value)
      const A = area(sim.structure(), sim.cell!, k), stress = () => sim.w[k] / (A * sim.cell![k][k]) * GPA, zero = stress(); let top = 0, young = 0
      points.push([0, 0]); const out = (strain: number): Now => ({ state: 'Pulling, then letting it settle, over and over', rows: [['Stretched by', num(strain * 100, 2), '%'], ['Pull needed', num(points.at(-1)![1], 1), 'GPa'], ...(young ? [['Stiffness', num(young), 'GPa'] as [string, string, string]] : []), ...count()], graph: { x: 'Stretch, %', y: 'Pull, GPa', points } })
      yield out(0)
      const far = model.snaps ? 0.6 : 0.35; let peak = 0, since = 0
      for (let e = 0; e < far - 1e-4;) {
        const de = e < 0.0099 ? 0.0025 : 0.005; sim.strain(k, (1 + e + de) / (1 + e) - 1); e += de
        if (model.snaps) jolt()
        yield* ease(sim.settleBox(side, tol, since ? 800 : 4000), () => out(e))
        const now = stress() - zero; points.push([e * 100, now]); if (now > top) { top = now; peak = e }
        if (points.length === 5) { let a = 0, b = 0; for (const [p, q] of points) { a += p / 100 * q; b += (p / 100) ** 2 } young = a / b }
        if (torn()) return { ...out(e), state: '', done: STOP }
        // Once it goes, a little further is worth watching. After that it's only stray threads of atoms unravelling, which takes ages.
        since = now < top * 0.2 ? since + 1 : 0; const gone = now < top * 0.05
        if (model.snaps && (gone || since > 4)) return { ...out(e), state: '', done: `It snapped.${gone ? '' : ' Only a few threads of atoms are left holding on.'} The pull peaked at ${num(top)} GPa when stretched by ${num(peak * 100, 1)}%. A real piece fails sooner, because of heat and flaws.` }
        if (!model.snaps && now < top * 0.9) return { ...out(e), state: '', done: `This perfect crystal gives way at about ${num(top)} GPa in the model. A real piece fails far sooner, because flaws decide strength.` }
        yield out(e)
      }
      return { ...out(far), state: '', done: `Stretched by ${far * 100}%, which is as far as this test goes. A real piece usually breaks long before this, because of flaws.` }
    }
    if (act === 'twist') {
      const z = s.atoms.map(a => a.p[2]), lo = Math.min(...z), hi = Math.max(...z), c = centre(s.atoms), end = z.map(q => q < lo + 2.6 ? 1 : q > hi - 2.6 ? 2 : 0)
      const pre = sim.settle(tol, 600); for (let r = pre.next(); !r.done; r = pre.next()) yield first(r.value)
      end.forEach((q, i) => { sim.held[i] = q ? 1 : 0 }); sim.forces(); const base = sim.e; points.push([0, 0]); const T1 = Math.PI / 180, cs = Math.cos(T1), sn = Math.sin(T1), mid = (hi - lo) / 2
      // A perfect tube can't choose which way to buckle, so give it a nudge too small to see.
      jolt()
      /** True once no chain of bonds joins the two held ends. */
      const apart = () => {
        if (!snapped()) return false
        const p = findPairs(sim.x, null, sim.pbc, SNAP, false), seen = new Uint8Array(sim.n), todo = end.flatMap((q, i) => q === 1 ? [i] : []); todo.forEach(i => { seen[i] = 1 })
        for (let i = todo.pop(); i !== undefined; i = todo.pop()) { if (end[i] === 2) return false; for (let q = p.at[i]; q < p.at[i + 1]; q++) if (!seen[p.j[q]]) { seen[p.j[q]] = 1; todo.push(p.j[q]) } }
        return true
      }
      const out = (d: number): Now => ({ state: 'Turning one end and holding the other', rows: [['Turned by', num(d), '°'], ['Energy stored', num(sim.e - base, 1), 'eV'], ['Per length', num((sim.e - base) / (2 * mid / 10), 1), 'eV/nm'], ...count()], graph: { x: 'Turn, °', y: 'Energy, eV', points } })
      yield out(0)
      const most = model.snaps ? 360 : 720
      for (let d = 1; d <= most; d++) {
        for (let i = 0; i < sim.n; i++) { // Turn the far end by a degree, and everything between by its share, so it settles quickly.
          const h = end[i] === 2 ? 1 : end[i] === 1 ? 0 : (z[i] - lo - 2.6) / (hi - lo - 5.2), a = T1 * h, C = h === 1 ? cs : Math.cos(a), S = h === 1 ? sn : Math.sin(a), X = sim.x[3 * i] - c[0], Y = sim.x[3 * i + 1] - c[1]
          sim.x[3 * i] = c[0] + C * X - S * Y; sim.x[3 * i + 1] = c[1] + S * X + C * Y
        }
        yield* ease(sim.settle(0.05, model.snaps ? 400 : 150), () => out(d))
        points.push([d, sim.e - base]); if (torn()) return { ...out(d), state: '', done: STOP }
        if (model.snaps && apart()) return { ...out(d), state: '', done: `It twisted right through after ${num(d)}°. A real tube lets go sooner, because of heat and flaws.` }
      }
      return { ...out(most), state: '', done: model.snaps ? `One full turn, which is as far as this test goes. ${snapped() ? `${num(snapped())} bonds have snapped, and some atoms have joined up again in new places.` : 'Nothing has snapped yet.'}` : 'Two full turns, which is as far as this test goes.' }
    }
    // slide
    const pre = sim.settle(tol, 1500); for (let r = pre.next(); !r.done; r = pre.next()) yield first(r.value)
    const g = [...Array(model.groups)].map((_, q) => q), size = g.map(q => model.group.reduce((a, b) => a + (b === q ? 1 : 0), 0)), inner = g.reduce((a, b) => size[b] < size[a] ? b : a), L = span(s)[2]
    for (let i = 0; i < sim.n; i++) if (model.group[i] === inner) sim.x[3 * i + 2] += 0.35 * L
    sim.forces(); const e = sim.e, out = () => { let a = 0, b = 0; for (let i = 0; i < sim.n; i++) model.group[i] === inner ? a += sim.x[3 * i + 2] / size[inner] : b += sim.x[3 * i + 2] / (sim.n - size[inner]); return a - b }
    const base = out() - 0.35 * L; let c = 0, was = 1, first0 = 0, turns = 0, rate = 0
    for (;;) {
      sim.step(model.dt * 2, null); const o = (out() - base) / 10
      if (Math.sign(o) !== was) { was = Math.sign(o); if (!turns++) first0 = sim.time; else rate = (turns - 1) / 2 / ((sim.time - first0) / 1e6) }
      if (c++ % 10 === 0) { points.push([sim.time / 1000, o]); if (points.length > 800) points.splice(0, points.length, ...points.filter((_, i) => i % 2 === 0)) }
      yield { state: 'Pulled out a third of the way, then let go', rows: [['Out by', num(o, 2), 'nm'], ['Back and forth', rate ? num(rate) : 'timing', rate ? 'GHz' : ''], ['Energy error', num(sim.e + sim.kinetic() - e, 2), 'eV'], ['Warmed up to', num(sim.temperature()), 'K']], graph: { x: 'Time, ps', y: 'Out by, nm', points } }
    }
  }
  const it = go(); let over = false
  const warm = new Float32Array(sim.n), still = bonds.map(([i, j, q]) => { const t = s.cell ? toCart(s.cell, q) : [0, 0, 0], p = s.atoms[i].p, r = s.atoms[j].p; return Math.hypot(r[0] + t[0] - p[0], r[1] + t[1] - p[1], r[2] + t[2] - p[2]) })
  const glow = () => {
    if (act === 'heat' || act === 'slide') { // An atom's own temperature jumps about, so blend it over the last few frames. Full brightness is 4,000 K, or 200 K when sliding.
      const full = act === 'heat' ? 4000 : 200; for (let i = 0; i < sim.n; i++) { const e = sim.m[i] * (sim.v[3 * i] ** 2 + sim.v[3 * i + 1] ** 2 + sim.v[3 * i + 2] ** 2) / (3 * ACC * KB) / full; warm[i] += 0.12 * (Math.min(e, 2) - warm[i]) } return warm
    }
    if (!bonds.length || act === 'settle') return null
    warm.fill(0); bonds.forEach(([i, j, q], b) => { const t = sim.cell ? toCart(sim.cell, q) : [0, 0, 0], e = Math.abs(Math.hypot(sim.x[3 * j] + t[0] - sim.x[3 * i], sim.x[3 * j + 1] + t[1] - sim.x[3 * i + 1], sim.x[3 * j + 2] + t[2] - sim.x[3 * i + 2]) / still[b] - 1) / 0.22; if (e > warm[i]) warm[i] = e; if (e > warm[j]) warm[j] = e }); return warm
  }
  const frame = (now: Now): Frame => ({ x: Float32Array.from(sim.x), cell: sim.cell && sim.cell.map(r => [...r]) as Cell, now: { ...now, graph: now.graph && { ...now.graph, points: [...now.graph.points] } }, glow: glow()?.slice() ?? null })
  return { sim, model, glow, frame, set(k) { T = k }, next() { if (over) return null; const r = it.next(); over = !!r.done; return r.value } }
}
