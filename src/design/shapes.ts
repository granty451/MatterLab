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

/** Ready-made designs, modelled in Blender. The nanobot comes from tools/blender/bot.py and the rest from tools/make_models.py. */
export const STARTERS: Record<string, { about: string; file: string }> = {
  'Nanobot': { about: 'The one from Play, to hold', file: 'nanobot' },
  'Mars rover': { about: 'Six wheels, camera and arm', file: 'rover' },
  'Phone stand': { about: 'With a slot for the cable', file: 'stand' },
  'Box with a lid': { about: 'The lid drops in', file: 'box' },
  'Hinge': { about: 'Prints in one go and still folds', file: 'hinge' },
  'Pair of gears': { about: 'Push them on the pegs and turn', file: 'gears' },
}

const spell = (file: string) => Array.from(file, c => c.charCodeAt(0).toString(16)).join('').padStart(18, '0')
/** The builds in a ready-made design have keys that spell its file name, so a link can name them instead of carrying them. */
export const starterKey = (file: string, i: number) => spell(file) + i.toString(16).padStart(2, '0')
/** Which ready-made design a key belongs to, if any. */
export const starterOf = (key: string) => Object.values(STARTERS).find(s => key.startsWith(spell(s.file)))?.file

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
