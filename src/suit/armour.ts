import type { V3 } from '../core/structure'
import type { Mesh } from './shell'

/** Your measurements. Height is in centimetres, and so are the distances round you. */
export interface Body { height: number; head: number; chest: number; waist: number; arm: number; forearm: number; thigh: number; calf: number; foot: number }
/** Starting guesses for a height. They're only somewhere to start: measure yourself before printing. */
export const guess = (height: number): Body => { const k = height / 178, r = (v: number) => Math.round(v * k); return { height, head: 57, chest: r(103), waist: r(80), arm: r(34), forearm: r(28), thigh: r(56), calf: r(38), foot: r(27) } }
export const LIMITS: Record<keyof Body, [number, number]> = { height: [120, 210], head: [48, 66], chest: [60, 150], waist: [50, 150], arm: [18, 55], forearm: [16, 42], thigh: [32, 85], calf: [22, 58], foot: [18, 34] }

export const PIECES = [
  ['helmet', 'Helmet', 'Face, frame and back'], ['chest', 'Chest', 'With the light and collar'], ['back', 'Back', 'Plates and spine'], ['belly', 'Stomach', 'Plates that bend with you'], ['belt', 'Belt', 'Front, back and seat'],
  ['shoulder', 'Shoulders', 'Left and right'], ['arm', 'Upper arms', 'Left and right'], ['forearm', 'Forearms', 'Left and right'], ['hand', 'Hands', 'With every finger'],
  ['thigh', 'Thighs', 'Left and right'], ['knee', 'Knees', 'Left and right'], ['shin', 'Shins', 'Left and right'], ['boot', 'Boots', 'Fit over a thin shoe'],
] as const
export type PieceId = typeof PIECES[number][0]
export type Role = 'main' | 'trim' | 'light'
export type LimbId = 'torso' | 'arm' | 'forearm' | 'hand' | 'thigh' | 'shin' | 'foot' | 'head'

/** Where the numbers for one mesh start in the file, and how many there are. `k` is how finely its points are stored, in steps to a millimetre. */
interface Spans { k: number; n: number; f: number; mid: V3; p: number; i: number; s: number; w?: number; r?: number; u?: number; b?: number }
export interface Part extends Spans { id: string; name: string; piece: PieceId; role: Role | 'dark'; limb: LimbId; pair: boolean }
export interface Flesh extends Spans { kind: 'cloth' | 'glove' | 'skin' | 'eye' | 'cut' }
interface Head { step: number; height: number; order: LimbId[]; limbs: Record<LimbId, { o: V3; y: V3; length: number }>; girth: Record<Exclude<keyof Body, 'height'>, [number, number]>; headAt: V3; top: number; light: V3; parts: Part[]; person: Flesh[] }
/** The suit and the person as they were modelled in Blender, for one ordinary body. Everything else is stretched from this. */
export interface Kit extends Head { data: ArrayBuffer }

/** Unpacks suit.bin. tools/blender/build.py writes it. */
export async function unpack(file: Uint8Array<ArrayBuffer>): Promise<Kit> {
  const raw = await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), size = new DataView(raw).getUint32(0, true)
  return { ...JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as Head, data: raw.slice(4 + size) }
}
/** Triangles of a mesh, and the shading that was worked out in Blender: which way each point faces, how much open air it sees and how worn it is. */
export const shape = (k: Kit, m: Spans) => ({
  faces: m.n < 65536 ? new Uint16Array(k.data, m.i, m.f * 3) : new Uint32Array(k.data, m.i, m.f * 3), facing: new Int8Array(k.data, m.s, m.n * 4),
  worn: m.w === undefined ? null : new Uint8Array(k.data, m.w, m.n), spots: m.u === undefined ? null : new Uint16Array(k.data, m.u, m.n * 2),
})
const points = (k: Kit, m: Spans) => { const q = new Int16Array(k.data, m.p, m.n * 3), out = new Float32Array(m.n * 3); for (let i = 0; i < out.length; i++) out[i] = q[i] / m.k + m.mid[i % 3]; return out }

type Bend = (p: V3, radius: number) => V3
/**
 * How each limb moves from the modelled body to yours. Along a limb everything stretches with your height. Round it, skin moves out by how much bigger
 * you are there, and a plate moves by the same distance as the skin under it. So plates keep their thickness and the gap underneath.
 */
export function tailor(k: Kit, b: Body): Record<LimbId, Bend> & { at(limb: LimbId): V3 } {
  const s = b.height / k.height, g = (m: Exclude<keyof Body, 'height'>) => b[m] / k.girth[m][0], chest = g('chest'), waist = g('waist'), [, chestAt] = k.girth.chest, [, waistAt] = k.girth.waist
  // Wider ribs push the arms out, and bigger thighs push the legs apart.
  const out = 150 * (chest - s) + 45 * (g('arm') - s), apart = 82 * (g('thigh') - s), moved = (o: V3, x: number): V3 => [o[0] * s + x, o[1] * s, o[2] * s]
  const along = (limb: LimbId, shift: number, grow: (t: number) => number): Bend => {
    const { o, y, length } = k.limbs[limb], to = moved(o, shift)
    return ([px, py, pz], radius) => {
      const x = px - o[0], h = py - o[1], z = pz - o[2], t = x * y[0] + h * y[1] + z * y[2], a = [x - t * y[0], h - t * y[1], z - t * y[2]], r = Math.hypot(a[0], a[1], a[2]) || 1e-9, f = 1 + (radius < 0 ? 1 : radius / r) * (grow(t / length) - 1)
      return [to[0] + y[0] * t * s + a[0] * f, to[1] + y[1] * t * s + a[1] * f, to[2] + y[2] * t * s + a[2] * f]
    }
  }
  const whole = (from: V3, to: V3, f: number): Bend => p => [to[0] + (p[0] - from[0]) * f, to[1] + (p[1] - from[1]) * f, to[2] + (p[2] - from[2]) * f]
  const hips = waist + (chest - waist) * 0.4, mix = (a: number, b: number, t: number) => { const u = Math.max(0, Math.min(1, t)); return a + (b - a) * u * u * (3 - 2 * u) }
  const trunk = (t: number) => t < waistAt ? mix(hips, waist, t / waistAt) : t < 0.88 ? mix(waist, chest, (t - waistAt) / (chestAt - waistAt)) : mix(chest, s, (t - 0.88) / 0.1)
  const hand = k.limbs.hand.o, ankle = k.limbs.shin.o, h = g('head'), ground: V3 = [ankle[0], 0, ankle[2]], at: Record<LimbId, V3> = { torso: moved(k.limbs.torso.o, 0), arm: moved(k.limbs.arm.o, out), forearm: moved(k.limbs.forearm.o, out), hand: moved(hand, out), thigh: moved(k.limbs.thigh.o, apart), shin: moved(ankle, apart), foot: moved(ground, apart), head: [0, b.height * 10 - k.top * h, k.headAt[2] * s] }
  return { torso: along('torso', 0, trunk), arm: along('arm', out, () => g('arm')), forearm: along('forearm', out, () => g('forearm')), hand: whole(hand, at.hand, s), thigh: along('thigh', apart, () => g('thigh')), shin: along('shin', apart, () => g('calf')), foot: whole(ground, at.foot, g('foot')), head: whole(k.headAt, at.head, h), at: l => at[l] }
}
/** One part's points, on your left side if it comes in pairs. */
export function fitted(k: Kit, part: Part, bends: ReturnType<typeof tailor>): Float32Array {
  const p = points(k, part), r = new Uint16Array(k.data, part.r!, part.n), bend = bends[part.limb]
  for (let i = 0; i < part.n; i++) p.set(bend([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], r[i] / k.step), i * 3)
  return p
}
/** The person's points. Each one follows a few limbs at once, so joints stay smooth. */
export function grown(k: Kit, m: Flesh, bends: ReturnType<typeof tailor>): Float32Array {
  const p = points(k, m), w = new Uint8Array(k.data, m.b!, m.n * k.order.length)
  for (let i = 0; i < m.n; i++) {
    const side = p[i * 3] < 0 ? -1 : 1, from: V3 = [p[i * 3] * side, p[i * 3 + 1], p[i * 3 + 2]], to = [0, 0, 0]; let all = 0
    for (let j = 0; j < k.order.length; j++) { const v = w[i * k.order.length + j]; if (!v) continue; const q = bends[k.order[j]](from, -1); all += v; for (let c = 0; c < 3; c++) to[c] += q[c] * v }
    p[i * 3] = to[0] / all * side; p[i * 3 + 1] = to[1] / all; p[i * 3 + 2] = to[2] / all
  }
  return p
}
/** A part as a closed solid: points that were split for shading are joined up again. */
export function forge(k: Kit, part: Part, body: Body): Mesh {
  const raw = new Int16Array(k.data, part.p, part.n * 3), fit = fitted(k, part, tailor(k, body)), ids = new Map<string, number>(), same: number[] = [], out: V3[] = []
  for (let i = 0; i < part.n; i++) { const key = `${raw[i * 3]},${raw[i * 3 + 1]},${raw[i * 3 + 2]}`; let j = ids.get(key); if (j === undefined) { ids.set(key, j = out.length); out.push([fit[i * 3], fit[i * 3 + 1], fit[i * 3 + 2]]) } same.push(j) }
  const f = shape(k, part).faces, faces: Mesh['faces'] = []; for (let i = 0; i < f.length; i += 3) faces.push([same[f[i]], same[f[i + 1]], same[f[i + 2]]]); return { points: out, faces }
}
