import type { V3 } from '../core/structure'
import { isKey } from './models'

/** Millimetres, with Z pointing up off the printer's bed. `at` is the middle, and `turn` is degrees about X, then Y, then Z. */
export interface Shape {
  id: number; kind: Kind; at: V3; turn: V3; size: V3; hole: boolean; colour: string
  /** Rounded upright corners, for a box. */
  round: number
  /** Wall thickness when it's hollow with an open top. Zero is filled in. */
  wall: number
  teeth: number
  /** Holes leave this one alone, such as a hinge pin inside its hole. */
  spare: boolean
  /** Your own drawing, as a share of the width and depth. */
  outline?: [number, number][]
  /** Which build this is, when you brought it in, and whether it's still in the colours it came with. */
  model?: string; own?: boolean
}
export type Kind = keyof typeof KINDS
/** Name, usual size, and whether it's a flat outline pulled upwards, which is what can be hollowed. */
export const KINDS = {
  box: ['Box', [40, 40, 20], true], tube: ['Cylinder', [30, 30, 30], true], ball: ['Ball', [30, 30, 30], false], cone: ['Cone', [30, 30, 35], false], ramp: ['Ramp', [40, 30, 25], false], ring: ['Ring', [40, 40, 8], false],
  hex: ['Hexagon', [30, 26, 12], true], star: ['Star', [40, 40, 6], true], heart: ['Heart', [40, 37, 8], true], gear: ['Gear', [44, 44, 8], true], drawn: ['Your drawing', [50, 50, 8], true], model: ['Your build', [100, 100, 100], false],
} as const satisfies Record<string, readonly [string, readonly [number, number, number], boolean]>
export const COLOURS = ['#e8b21c', '#d4533a', '#2f7fb8', '#3b9a6b', '#7a5bb5', '#8b9298']
export const MOST = 500, LEAST = 0.4, FULL = 150
const clamp = (v: unknown, lo: number, hi: number, or: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or

export const make = (kind: Kind, more: Partial<Shape> = {}): Shape => { const size = [...(more.size ?? KINDS[kind][1])] as V3; return { id: 0, kind, at: [0, 0, size[2] / 2], turn: [0, 0, 0], hole: false, colour: COLOURS[0], round: 0, wall: 0, teeth: 20, spare: false, ...more, size } }

/** Which way is up for a turned shape. */
export function up([x, y, z]: V3): V3 {
  const [a, b, c] = [x, y, z].map(d => d * Math.PI / 180), n = Math.cos(a) * Math.sin(b), m = -Math.sin(a)
  return [n * Math.cos(c) - m * Math.sin(c), n * Math.sin(c) + m * Math.cos(c), Math.cos(a) * Math.cos(b)]
}
/** Changes the size but keeps the shape's own underside where it was. */
export function resize(s: Shape, size: V3): Shape {
  const next = size.map(v => clamp(v, LEAST, MOST, 10)) as V3, u = up(s.turn), grow = (next[2] - s.size[2]) / 2
  return { ...s, size: next, at: s.at.map((v, k) => v + u[k] * grow) as V3 }
}

/** Fits a build that came in absurdly big or tiny. Files often don't say what they were measured in, so this is a guess you can change. */
export const fitted = (size: V3): V3 => { const most = Math.max(...size), by = most > MOST || most < 5 ? 100 / most : 1; return size.map(v => Math.max(LEAST, v * by)) as V3 }
/** Changes the longest side and keeps the proportions. */
export const grow = (s: Shape, longest: number) => { const by = longest / Math.max(...s.size); return resize(s, s.size.map(v => v * by) as V3) }

/** An involute gear, the curve real gears use, `across` millimetres over the tips. */
export function gear(teeth: number, across: number): [number, number][] {
  const m = across / (teeth + 2), pitch = m * teeth / 2, base = pitch * Math.cos(Math.PI / 9), root = pitch - 1.25 * m, tip = across / 2, inv = (r: number) => { const t = Math.sqrt(Math.max(0, (r / base) ** 2 - 1)); return t - Math.atan(t) }
  // Half a tooth at the pitch circle, less a sliver so printed gears turn freely.
  const half = Math.PI / (2 * teeth) - 0.1 / pitch + inv(pitch), low = Math.max(base, root), out: [number, number][] = [], put = (r: number, a: number) => out.push([r * Math.cos(a), r * Math.sin(a)])
  for (let i = 0; i < teeth; i++) {
    const mid = i * 2 * Math.PI / teeth, side = Array.from({ length: 7 }, (_, k) => { const r = low + (tip - low) * k / 6; return [r, Math.max(0.02 / pitch, half - inv(r))] })
    if (root < low) put(root, mid - side[0][1]); for (const [r, a] of side) put(r, mid - a); for (const [r, a] of side.reverse()) put(r, mid + a); if (root < low) put(root, mid + side[6][1])
  }
  return out
}
/** How far apart two gears with the same size of tooth should sit. */
export const mesh = (a: number, b: number, tooth: number) => tooth * (a + b) / 2

const fill = (pts: [number, number][]): [number, number][] => { const x = pts.map(p => p[0]), y = pts.map(p => p[1]), a = Math.min(...x), b = Math.min(...y), w = Math.max(...x) - a, h = Math.max(...y) - b; return pts.map(p => [(p[0] - a) / w - 0.5, (p[1] - b) / h - 0.5]) }
const ring = (n: number, f: (a: number, i: number) => [number, number]) => fill(Array.from({ length: n }, (_, i) => f(i * 2 * Math.PI / n, i)))
export const OUTLINES: Partial<Record<Kind, [number, number][]>> = {
  hex: ring(6, a => [Math.cos(a), Math.sin(a)]), star: ring(10, (a, i) => { const r = i % 2 ? 0.45 : 1; return [r * Math.sin(a), r * Math.cos(a)] }).reverse(),
  heart: ring(72, a => [16 * Math.sin(a) ** 3, 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)]).reverse(),
}

/** Turns a finger drawing into an outline, or null if there's nothing inside it. */
export function trace(pts: [number, number][]): { outline: [number, number][]; size: [number, number] } | null {
  const keep: [number, number][] = []; for (const p of pts) { const q = keep.at(-1); if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= 0.8) keep.push(p) }
  if (keep.length < 3) return null
  const w = Math.max(...keep.map(p => p[0])) - Math.min(...keep.map(p => p[0])), h = Math.max(...keep.map(p => p[1])) - Math.min(...keep.map(p => p[1]))
  // Rounds off the wobble of a finger. Two passes of cutting each corner.
  let line = keep; for (let k = 0; k < 2 && line.length < 1000; k++) line = line.flatMap((p, i) => { const q = line[(i + 1) % line.length]; return [[p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]] as [number, number][] })
  return w < 3 || h < 3 ? null : { outline: fill(line), size: [Math.round(w), Math.round(h)] }
}

const [Y, R, B, G, P, S] = COLOURS
export const STARTERS: Record<string, { about: string; shapes: () => Shape[] }> = {
  'Nanobot': { about: 'A little desk robot', shapes: () => [
    make('box', { size: [34, 26, 24], at: [0, 0, 24], round: 7, colour: S }), make('tube', { size: [15, 15, 8], at: [0, -12, 27], turn: [90, 0, 0], colour: B }), make('tube', { size: [8, 8, 8], at: [0, -15, 27], turn: [90, 0, 0], hole: true }),
    ...[[-12, -9], [12, -9], [-12, 9], [12, 9]].map(([x, y]) => make('tube', { size: [7, 7, 14], at: [x, y, 7], colour: Y })), make('tube', { size: [3.5, 3.5, 12], at: [0, 0, 41], colour: Y }), make('ball', { size: [8, 8, 8], at: [0, 0, 48], colour: R })] },
  'Phone stand': { about: 'With a slot for the cable', shapes: () => [
    make('box', { size: [76, 90, 6], at: [0, 0, 3], round: 8, colour: B }), make('box', { size: [76, 6, 96], at: [0, 14, 48], turn: [-18, 0, 0], round: 2, colour: B }), make('box', { size: [76, 5, 16], at: [0, -24, 12], round: 2, colour: Y }), make('box', { size: [16, 34, 40], at: [0, -26, 26], hole: true })] },
  'Box with a lid': { about: 'The lid drops in', shapes: () => [
    make('box', { size: [60, 40, 30], at: [-34, 0, 15], round: 5, wall: 2, colour: G }), make('box', { size: [60, 40, 3], at: [34, 0, 1.5], round: 5, colour: Y }), make('box', { size: [55.4, 35.4, 6], at: [34, 0, 5], round: 2.7, wall: 2, colour: Y })] },
  'Hinge': { about: 'Prints in one go and still folds', shapes: () => [
    make('box', { size: [40, 30, 4], at: [0, -20.4, 2], colour: B }), make('box', { size: [40, 30, 4], at: [0, 20.4, 2], colour: Y }),
    // Knuckles: two on one leaf, one on the other, with 0.4 mm of air wherever they'd touch.
    ...[-13.6, 13.6].flatMap(x => [make('tube', { size: [10, 10, 12.8], at: [x, 0, 5], turn: [0, 90, 0], colour: B }), make('box', { size: [12.8, 6, 4], at: [x, -4, 2], colour: B })]), make('tube', { size: [10, 10, 13.6], at: [0, 0, 5], turn: [0, 90, 0], colour: Y }), make('box', { size: [13.6, 6, 4], at: [0, 4, 2], colour: Y }),
    make('tube', { size: [5, 5, 30], at: [0, 0, 5], turn: [0, 90, 0], colour: R, spare: true }), make('tube', { size: [5.8, 5.8, 14.4], at: [0, 0, 5], turn: [0, 90, 0], hole: true })] },
  'Pair of gears': { about: 'Push them on the pegs and turn', shapes: () => {
    const [a, b] = [12, 20], far = mesh(a, b, 2), peg = (x: number) => make('tube', { size: [8, 8, 16], at: [x, 40, 8], colour: S }), wheel = (n: number, x: number, colour: string) => [make('gear', { size: [2 * (n + 2), 2 * (n + 2), 8], at: [x, 0, 4], teeth: n, colour }), make('tube', { size: [8.6, 8.6, 10], at: [x, 0, 4], hole: true })]
    return [make('box', { size: [far + 26, 26, 5], at: [0, 40, 2.5], round: 12, colour: S }), peg(-far / 2), peg(far / 2), ...wheel(a, -24, R), ...wheel(b, 18, P)] } },
}

/** Reads a saved design and drops anything damaged, so a bad file can't break the app. */
export function tidy(raw: unknown): Shape[] {
  const list = (raw as { shapes?: unknown } | null)?.shapes; if (!Array.isArray(list)) return []
  const three = (v: unknown, lo: number, hi: number, or: readonly number[]) => or.map((d, k) => clamp((v as number[] | undefined)?.[k], lo, hi, d)) as V3
  return list.filter(s => s && typeof s === 'object' && Object.hasOwn(KINDS, s.kind)).slice(0, FULL).flatMap((s, i) => {
    const size = three(s.size, LEAST, MOST, KINDS[s.kind as Kind][1]), outline = Array.isArray(s.outline) ? s.outline.slice(0, 4000).filter((p: unknown) => Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(v) && Math.abs(v) <= 0.6)) : undefined
    if ((s.kind === 'drawn' && !(outline?.length > 2)) || (s.kind === 'model' && !isKey(s.model))) return []
    return [make(s.kind, { id: i + 1, size, at: three(s.at, -2 * MOST, 2 * MOST, [0, 0, size[2] / 2]), turn: three(s.turn, -360, 360, [0, 0, 0]), hole: s.hole === true, spare: s.spare === true, colour: /^#[0-9a-f]{6}$/i.test(s.colour) ? s.colour : COLOURS[0], round: clamp(s.round, 0, MOST, 0), wall: clamp(s.wall, 0, MOST, 0), teeth: Math.round(clamp(s.teeth, 8, 60, 20)), ...(s.kind === 'drawn' ? { outline } : s.kind === 'model' ? { model: s.model, own: s.own === true } : {}) })]
  })
}
