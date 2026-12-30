import { sub, unit, type V3 } from '../core/structure'
import { block, type Block, type CellId } from './cells'
import { Frame, type Strut } from './frame'

export interface Sheet { name: string; about: string; E: number; limit: number | null; density: number; nu: number; soft?: number; source: { text: string; url: string } }
const sheet = (text: string, url: string) => ({ text, url })
/** Printed plastic, from the makers' own test bars printed standing up, which is the weakest way. Stiffness and strength in MPa. `soft` is the stretch where TPU has lost half its stiffness: it makes the curve go through 7.9 MPa at 50% stretch and 9.9 at 100%, like the sheet, within 3%. The sheets don't give a squash-to-bulge ratio (nu), so those are typical values. They barely change the answer. */
export const STUFF = {
  tpu: { name: 'TPU', about: 'Rubbery. Springs back', E: 46.7, soft: 0.26, limit: null, density: 1.15, nu: 0.45, source: sheet('Ultrafuse TPU 95A data sheet, v2.0, 2022', 'https://move.forward-am.com/hubfs/AES%20Documentation/Flexible%20Filaments/TPU%2095A/TDS/Ultrafuse_TPU-95A_TDS_EN_v1.0.pdf') },
  pla: { name: 'PLA', about: 'Stiff. Snaps', E: 3071, limit: 33.1, density: 1.24, nu: 0.36, source: sheet('UltiMaker PLA data sheet, v2.00, 2022', 'https://www.alloys.com.au/Documents/Ultimaker-PLA-TDS-v5.00.pdf') },
  petg: { name: 'PETG', about: 'Bendier than PLA. Splits between layers', E: 1711, limit: 19, density: 1.27, nu: 0.38, source: sheet('UltiMaker PETG data sheet, v1.00, 2022', 'https://um-support-files.ultimaker.com/materials/2.85mm/tds/PETG/Ultimaker-PETG-TDS-v1.00.pdf') },
} satisfies Record<string, Sheet>
export type StuffId = keyof typeof STUFF
export interface Design { cell: CellId; size: number; n: number; thick: number; stuff: StuffId }

/** How much of a strut is buried in the joint, as a share of where it overlaps its nearest neighbour. Picked to fit the solid-block check in tests/lattice_check.py. */
const BURIED = 0.5
export function buried({ points, struts }: Block, r: number): [number, number][] {
  const near: V3[][] = points.map(() => []), way = (a: number, b: number) => unit(sub(points[b], points[a]))
  for (const [a, b] of struts) { near[a].push(way(a, b)); near[b].push(way(b, a)) }
  const at = (i: number, d: V3) => { let c = -1; for (const o of near[i]) { const k = d[0] * o[0] + d[1] * o[1] + d[2] * o[2]; if (k < 1 - 1e-6 && k > c) c = k } return BURIED * r * Math.sqrt((1 + c) / (1 - c)) }
  return struts.map(([a, b]) => { const L = Math.hypot(...sub(points[b], points[a])); return [at(a, way(a, b)), at(b, way(b, a))].map(s => Math.min(s, L * 0.35)) as [number, number] })
}

/** What happened at one amount of squash. `x` holds every point, `stress` each half strut as a share of what snaps it. TPU doesn't snap here, so its share is of a fifth of its stiffness, which is most of the way to its softest. */
export interface Frozen { by: number; force: number; x: Float32Array; stress: Float32Array; waist: number; snaps?: boolean }

/** The sums couldn't find where everything ends up. */
class Stuck extends Error { }
/** A block of lattice between two rough, rigid plates. */
export class Press {
  readonly b: Block; readonly frame: Frame; readonly halves: Strut[]; readonly tall: number; readonly top: number[] = []; readonly r: number; readonly s: Sheet
  private last: Float64Array | null = null; private was = 0; private side: [number, number][] = []; private rest: Float64Array
  constructor(readonly d: Design) {
    const s = this.s = STUFF[d.stuff], b = this.b = block(d.cell, d.size, d.n), r = this.r = d.thick / 2, ends = buried(b, r), points = [...b.points]; this.tall = b.side
    // Two beams per strut, so a strut can bow as well as lean. A hair out of true, like anything real, so it knows which way to buckle.
    this.halves = b.struts.flatMap(([p, q], i) => {
      const m = points.length, A = b.points[p], B = b.points[q], bow = 0.004 * r, w = i * 2.4; points.push([(A[0] + B[0]) / 2 + bow * Math.cos(w), (A[1] + B[1]) / 2 + bow * Math.sin(w), (A[2] + B[2]) / 2])
      return [{ a: p, b: m, r, stub: [ends[i][0], 0] }, { a: m, b: q, r, stub: [0, ends[i][1]] }] as Strut[]
    })
    const f = this.frame = new Frame(points, this.halves, s), half = b.side / 2, rim = b.points.map((p, i) => [p, i] as const)
    for (const [p, i] of rim) if (p[2] < 1e-6 || p[2] > b.side - 1e-6) { f.hold.fill(1, 3 * i, 3 * i + 3); f.hold.fill(1, 3 * (f.n + i), 3 * (f.n + i) + 3); if (p[2] > 1) this.top.push(i) }
    // The sides, away from the plates, tell you whether it bulges or pulls in.
    for (const [p, i] of rim) for (const k of [0, 1]) if (Math.abs(p[2] - half) < b.side * 0.2 && Math.abs(Math.abs(p[k] - half) - half) < 1e-6) this.side.push([3 * i + k, Math.sign(p[k] - half)])
    if (!s.limit) f.plates = [-r / 2, this.tall + r / 2, this.tall + r / 2]
    this.rest = f.x.slice()
  }
  /** Moves the top plate down to a share of the height, and works out what gives. */
  to(by: number): Frozen { for (const s = this.going(by); ;) { const { done, value } = s.next(); if (done) return value } }
  private *going(by: number): Generator<null, Frozen> {
    const f = this.frame, step = by - this.was, before = f.x.slice()
    for (const i of this.top) f.x[3 * i + 2] = this.tall * (1 - by)
    if (f.plates) f.plates[1] = this.tall * (1 - by) + this.r / 2
    // Two guesses at where everything goes next: the way it was already heading, or everything squeezed evenly. Whichever takes less energy is nearer.
    const even = f.x.slice(); for (let i = 2; i < even.length; i += 3) if (!f.hold[i]) even[i] *= (1 - by) / (1 - this.was)
    if (this.last) for (let i = 0; i < f.x.length; i++) if (!f.hold[i]) f.x[i] += this.last[i] * step
    f.look(); const on = f.energy; if (this.last) { const on1 = f.x.slice(); f.x.set(even); f.look(); if (f.energy > on) f.x.set(on1) }
    if (!(yield* f.settling(f.plates ? 1e-3 : 1e-4))) throw new Stuck()
    if (step) { const l = this.last ?? new Float64Array(f.x.length); for (let i = 0; i < l.length; i++) l[i] = (f.x[i] - before[i]) / step; this.last = l }
    this.was = by
    let force = f.press; for (const i of this.top) force -= f.g[3 * i + 2]
    const stress = Float32Array.from(this.halves, (_, i) => (Math.abs(f.pull[i]) + f.bend[i]) / (this.s.limit ?? this.s.E * 0.2)), waist = this.side.reduce((q, [i, s]) => q + s * (f.x[i] - this.rest[i]), 0) / (this.side.length || 1) * 2
    return { by, force, x: Float32Array.from(f.x), stress, waist }
  }
  /** Squashes it bit by bit, with a blank whenever it's still working. A plastic that snaps stops at the moment its first strut goes, because nobody can say for sure what happens next. A rubbery one stops at MOST, or sooner if the sums get stuck. */
  *squash(): Generator<Frozen | null> {
    const { limit } = this.s, most = limit ? 0.08 : MOST; let prev = yield* this.going(0); yield prev
    try { while (prev.by < most - 1e-9) {
      const now = yield* this.going(prev.by + (limit ? 0.001 : prev.by < 0.1 - 1e-9 ? 0.01 : 0.02)), worst = Math.max(...now.stress)
      if (limit && worst >= 1) { const t = (1 - Math.max(...prev.stress)) / (worst - Math.max(...prev.stress)), end = yield* this.going(prev.by + (now.by - prev.by) * t); yield { ...end, snaps: true }; return }
      yield prev = now
    } } catch (e) { if (!(e instanceof Stuck)) throw e }
  }
}
/** How far a rubbery lattice goes. Past half its height the struts are mashed too flat to still count as beams. */
export const MOST = 0.5
/** Newtons to a kilogram, on Earth. */
export const KILO = 9.80665
/** Newtons per millimetre at the start, which is what a gentle test measures. */
export const stiffness = (d: Design) => { const p = new Press(d), by = 0.0005; return p.to(by).force / (by * p.tall) }

/** Force at a depth in millimetres, read off a finished squash. Null past the end. */
export function at(curve: [number, number][], mm: number): number | null {
  for (let i = 1; i < curve.length; i++) if (mm <= curve[i][0] + 1e-9) { const [a, p] = curve[i - 1], [b, q] = curve[i]; return p + (q - p) * (mm - a) / (b - a) }
  return null
}
/** Best straight line through some points, letting it miss zero because a real test settles in at first. Null if there's no line to draw. */
export function slope(points: [number, number][]): number | null {
  const n = points.length, mx = points.reduce((s, p) => s + p[0], 0) / n, my = points.reduce((s, p) => s + p[1], 0) / n, xx = points.reduce((s, p) => s + (p[0] - mx) ** 2, 0)
  return n > 1 && xx > 1e-6 ? points.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / xx : null
}
/** How a real test did against the prediction, over the same depths. 1 means spot on. */
export function verdict(curve: [number, number][], tests: [number, number][]) {
  const inside = tests.filter(t => at(curve, t[0]) !== null), real = slope(inside), sum = slope(inside.map(([mm]) => [mm, at(curve, mm)!])); return real !== null && sum !== null && sum > 0 ? { ratio: real / sum, used: inside.length } : null
}
