import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Kit, Flesh, LimbId, tailor } from './armour'
import walk from './walk.json'

export type Move = 'stand' | 'walk' | 'fly' | 'fire'
export const MOVES: [Move, string][] = [['stand', 'Stand'], ['walk', 'Walk'], ['fly', 'Fly'], ['fire', 'Fire']]
/** Every joint, and the one it hangs from. The left side comes first, then the right one with a 2. */
const TREE = { hips: '', mid: 'hips', chest: 'mid', head: 'chest', shoulder: 'chest', arm: 'chest', forearm: 'arm', hand: 'forearm', thigh: 'hips', knee: 'thigh', shin: 'thigh', foot: 'shin', shoulder2: 'chest', arm2: 'chest', forearm2: 'arm2', hand2: 'forearm2', thigh2: 'hips', knee2: 'thigh2', shin2: 'thigh2', foot2: 'shin2' } as const
export type Joint = keyof typeof TREE
export const JOINTS = Object.keys(TREE) as Joint[]
type Turns = Record<Joint, Quaternion>
export interface Pose { turns: Turns; lift: number; jets: number; palm: number; bolt: number }

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), RAD = Math.PI / 180, ease = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u) }
/** Degrees: x tips forward, y twists left, z leans the left side out. */
const turn = (x = 0, y = 0, z = 0) => new Quaternion().setFromAxisAngle(Z, z * RAD).multiply(new Quaternion().setFromAxisAngle(Y, y * RAD)).multiply(new Quaternion().setFromAxisAngle(X, x * RAD)), half = (a: Quaternion, b: Quaternion, t = 0.5) => a.clone().slerp(b, t)
const axes = (x: number[], y: number[], z: number[]) => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z)))
/** Fills in the joints that sit halfway between two others, so plates over a joint share the bend. */
function whole(q: Partial<Turns>): Turns {
  const t = Object.fromEntries(JOINTS.map(j => [j, q[j]?.clone() ?? new Quaternion()])) as Turns; t.mid = half(t.hips, t.chest)
  for (const s of ['', '2'] as const) { t[`shoulder${s}`] = half(t.chest, t[`arm${s}`]); t[`knee${s}`] = half(t[`thigh${s}`], t[`shin${s}`]) } return t
}
/** The right arm pushed out with the palm facing forwards. The left one is its mirror image. */
const reach = axes([0, -1, 0], [0, 0, -1], [1, 0, 0]), palmOut = half(reach, axes([0, 0, 1], [0, -1, 0], [1, 0, 0]), 0.8)
const mirror = (q: Quaternion) => new Quaternion(q.x, -q.y, -q.z, q.w)
/** One pulse takes this long: it charges up between the hands, then lets go. */
export const SHOT = 1.7, LETS_GO = 0.9

/** What the body does `t` seconds into a move. */
export function pose(move: Move, t: number): Pose {
  const still = { lift: 0, jets: 0, palm: 0, bolt: -1 }
  if (move === 'walk') {
    const n = walk.turns.hips.length, at = t / walk.seconds * n, i = Math.floor(at) % n, j = (i + 1) % n, q: Partial<Turns> = {}
    for (const [k, v] of Object.entries(walk.turns)) q[k as Joint] = new Quaternion().fromArray(v[i]).slerp(new Quaternion().fromArray(v[j]), at % 1).normalize()
    q.chest!.slerp(q.hips!, 0.6); q.head!.slerp(new Quaternion(), 0.7); return { ...still, turns: whole(q) } // The recording slouches. Someone in armour doesn't.
  }
  if (move === 'fly') {
    // Up, hover, then lean into a fast run and come back up again.
    const up = ease((t - 0.35) / 1.6), fast = up * ease((Math.sin((t - 4.2) * 0.62) + 0.25) / 0.9), sway = Math.sin(t * 1.7) * up, bend = ease(t / 0.35) * (1 - ease((t - 0.35) / 0.5)), lean = turn(68 * fast + 3 * sway, 0, 2.5 * Math.sin(t * 1.1) * up), mix = (a: number, b: number) => a * up * (1 - fast) + b * fast, q: Partial<Turns> = { hips: turn(-4 * up), chest: turn(mix(4, -13)), head: turn(mix(6, -40)) }
    for (const [s, k] of [['', 1], ['2', -1]] as const) { const out = mix(27, 13) + 2 * sway; q[`arm${s}`] = turn(mix(10, 9), 0, k * out); q[`forearm${s}`] = turn(mix(-4, 4), 0, k * (out + 6 * up)); q[`hand${s}`] = turn(mix(-8, 6), 0, k * (out - 4 * up)); q[`thigh${s}`] = turn(mix(k > 0 ? -16 : -4, 1) - 28 * bend, 0, k * 2 * up); q[`shin${s}`] = turn(mix(k > 0 ? 16 : 9, 3) + 26 * bend, 0, k * 2 * up); q[`foot${s}`] = turn(mix(14, 22)) }
    const turns = whole(q); for (const j of JOINTS) turns[j].premultiply(lean); return { ...still, turns, lift: (0.17 + 0.3 * fast + 0.012 * sway) * up, jets: Math.min(1, ease(t / 0.4) * (0.75 + 0.25 * fast) + 0.2 * bend) }
  }
  if (move === 'fire') {
    const at = t % SHOT, held = ease(at / LETS_GO), kick = at > LETS_GO ? Math.exp(-(at - LETS_GO) * 4) : 0, tuck = 1 - (at < LETS_GO ? held : kick * 0.4 + ease((SHOT - at) / 0.5) * 0.6), inward = turn(12 * tuck, 13), q: Partial<Turns> = { hips: turn(3), chest: turn(5 + 5 * (1 - tuck)), head: turn(2) }
    const right = { arm: inward.clone().multiply(half(turn(-84 + 26 * tuck), reach)), forearm: inward.clone().multiply(turn(-16 * tuck)).multiply(reach), hand: inward.clone().multiply(palmOut) }
    for (const [k, v] of Object.entries(right)) { q[`${k}2` as Joint] = v; q[k as Joint] = mirror(v) } // Both hands push together.
    Object.assign(q, { thigh: turn(-19, 0, 5), shin: turn(9, 0, 4), thigh2: turn(16, 0, -5), shin2: turn(25, 0, -4), foot2: turn(6) }); return { ...still, palm: at < LETS_GO ? held : kick, bolt: at < LETS_GO ? -1 : (at - LETS_GO) / (SHOT - LETS_GO), turns: whole(q) }
  }
  return { ...still, turns: whole({}) }
}
/** Part way from one pose to another, so nothing jumps when you change moves. */
export function between(a: Pose, b: Pose, t: number): Pose {
  const u = ease(t), n = (x: number, y: number) => x + (y - x) * u; return { turns: Object.fromEntries(JOINTS.map(j => [j, half(a.turns[j], b.turns[j], u)])) as Turns, lift: n(a.lift, b.lift), jets: n(a.jets, b.jets), palm: n(a.palm, b.palm), bolt: u > 0.9 ? b.bolt : -1 }
}

/** Where each joint is on a body of this size, standing still. */
export function joints(k: Kit, bends: ReturnType<typeof tailor>, tall: number): Record<Joint, Vector3> {
  const s = tall / (k.height * 10), low = (l: LimbId) => new Vector3(...bends.at(l)), top = (l: LimbId) => low(l).addScaledVector(new Vector3(...k.limbs[l].y), k.limbs[l].length * s), mid = (y: number) => new Vector3(0, y * s, 0)
  const one = { hips: mid(950), mid: mid(1000), chest: mid(1120), head: mid(1530), shoulder: top('arm'), arm: top('arm'), forearm: low('arm'), hand: low('forearm'), thigh: top('thigh'), knee: low('thigh'), shin: low('thigh'), foot: low('shin') }, flip = (v: Vector3) => new Vector3(-v.x, v.y, v.z)
  return { ...one, shoulder2: flip(one.shoulder), arm2: flip(one.arm), forearm2: flip(one.forearm), hand2: flip(one.hand), thigh2: flip(one.thigh), knee2: flip(one.knee), shin2: flip(one.shin), foot2: flip(one.foot) }
}
/** How far every joint has moved from standing still. The lowest corner of the feet ends up `lift` above the floor. */
export function place(p: Pose, at: Record<Joint, Vector3>, sole: number, tall: number, out: Record<Joint, Matrix4>): { foot: number; z: number } {
  for (const j of JOINTS) { const up = TREE[j], to = up ? at[j].clone().applyMatrix4(out[up]) : at[j].clone(), m = out[j].makeRotationFromQuaternion(p.turns[j]), back = at[j].clone().applyMatrix4(m); m.setPosition(to.sub(back)) }
  let low = Infinity, foot = 0, z = 0; ([['foot', -0.035], ['foot', 0.11], ['foot2', -0.035], ['foot2', 0.11]] as const).forEach(([j, ahead], i) => { const v = new Vector3(at[j].x, sole, at[j].z + ahead * tall).applyMatrix4(out[j]); if (v.y < low) { low = v.y; foot = i; z = v.z } })
  const drop = sole + p.lift * tall - low; for (const j of JOINTS) out[j].elements[13] += drop; return { foot, z }
}
/** The joint each plate follows. */
export const holds = (piece: string, limb: LimbId, right: boolean): Joint => limb === 'torso' ? piece === 'belt' ? 'hips' : piece === 'belly' ? 'mid' : 'chest' : limb === 'head' ? 'head' : `${piece === 'shoulder' ? 'shoulder' : piece === 'knee' ? 'knee' : limb}${right ? '2' : ''}` as Joint
/** Which joints pull on each point of the person, and how hard. At most four each, so a graphics card can do it. */
export function pulls(k: Kit, m: Flesh, p: Float32Array, tall: number): { joint: Uint16Array; weight: Float32Array } {
  const w = new Uint8Array(k.data, m.b!, m.n * k.order.length), joint = new Uint16Array(m.n * 4), weight = new Float32Array(m.n * 4), s = tall / (k.height * 10), id = Object.fromEntries(JOINTS.map((j, i) => [j, i])) as Record<Joint, number>, all = new Float32Array(JOINTS.length)
  for (let i = 0; i < m.n; i++) {
    all.fill(0); const left = ease(0.5 + p[i * 3] / (60 * s)), y = p[i * 3 + 1] / s, a = ease((y - 930) / 90), b = ease((y - 1040) / 110)
    k.order.forEach((l, j) => { const v = w[i * k.order.length + j]; if (!v) return; if (l === 'torso') { all[id.hips] += v * (1 - a); all[id.mid] += v * a * (1 - b); all[id.chest] += v * a * b } else if (l === 'head') all[id.head] += v; else { all[id[l as Joint]] += v * left; all[id[`${l}2` as Joint]] += v * (1 - left) } })
    const best = [...all.keys()].filter(j => all[j] > 0).sort((x, z) => all[z] - all[x]).slice(0, 4), sum = best.reduce((t, j) => t + all[j], 0) || 1; best.forEach((j, n) => { joint[i * 4 + n] = j; weight[i * 4 + n] = all[j] / sum })
  }
  return { joint, weight }
}
