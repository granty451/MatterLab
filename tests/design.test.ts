import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Kernel } from '../src/design/kernel'
import { apart } from '../src/design/starters'
import { models, newKey } from '../src/design/models'
import { readModel } from '../src/design/read'
import { KINDS, make, resize, STARTERS, tidy, trace, up, type Kind, type Shape } from '../src/design/shapes'
import type { V3 } from '../src/core/structure'
import { extent, pieces, volume, watertight } from '../src/suit/shell'

const k = await Kernel.load(readFileSync('node_modules/manifold-3d/manifold.wasm')), number = (l: Shape[]) => l.map((s, i) => ({ ...s, id: i + 1 }))
const loop = Array.from({ length: 40 }, (_, i) => [30 * Math.cos(i / 40 * 6.283), 20 * Math.sin(i / 40 * 6.283)] as [number, number])
const separate = (l: Shape[]) => pieces(k.finish(number(l))!).filter(p => volume(p) > 0).length

/** A ready-made design as the app would put it on the bed. */
const starter = async (name: string): Promise<Shape[]> => {
  const { parts } = await readModel('x.glb', new Uint8Array(readFileSync(`src/design/starters/${STARTERS[name].file}.glb`)).buffer as ArrayBuffer)
  return apart(k, parts).map(({ model, at }) => { const key = newKey(); models.set(key, model); return make('model', { model: key, size: model.size, at, own: true }) })
}

describe('design', () => {
  for (const kind of (Object.keys(KINDS) as Kind[]).filter(k => k !== 'model')) it(`${KINDS[kind][0]} is one closed solid of the size you asked for`, () => {
    for (const wall of KINDS[kind][2] ? [0, 2] : [0]) { const s = make(kind, { size: [44, 32, 9], wall, outline: kind === 'drawn' ? trace(loop)!.outline : undefined }), m = k.finish([s])!; expect([watertight(m), volume(m) > 0, pieces(m).length]).toEqual([true, true, 1]); extent(m).size.forEach((v, i) => expect(Math.abs(v - s.size[i])).toBeLessThan(kind === 'gear' ? 0.6 : 0.2)) }
  })
  it('cuts holes to the right volume, and spares what it should', () => {
    const block = make('box', { size: [40, 40, 10] }), hole = make('box', { size: [10, 10, 30], hole: true }), pin = make('box', { size: [4, 4, 10], spare: true })
    expect(volume(k.finish(number([block, hole]))!)).toBeCloseTo(15_000, 0); expect(volume(k.finish(number([block, hole, pin]))!)).toBeCloseTo(15_160, 0); expect(separate([block, hole, pin])).toBe(2)
    expect(k.finish([hole])).toBeNull(); expect(k.finish(number([make('box', { size: [5, 5, 5] }), hole]))).toBeNull()
  })
  it('hollows a box with the wall and floor you ask for', () => expect(volume(k.finish([make('box', { size: [20, 20, 10], wall: 2 })])!)).toBeCloseTo(4000 - 16 * 16 * 8, 0))
  it('only redraws what changed', () => {
    const list = number([make('box'), make('ball', { at: [100, 0, 15] }), make('tube', { size: [5, 5, 50], hole: true })]), a = k.draw(list), b = k.draw(list.map((s, i) => i === 1 ? { ...s, at: [120, 0, 15] } : s)), c = k.draw(list.map((s, i) => i === 2 ? { ...s, at: [4, 0, 25] } : s))
    expect(b.map((s, i) => s === a[i])).toEqual([true, true, true]); expect(c.map((s, i) => s === a[i])).toEqual([false, true, true]); expect(a.map(s => s.loose)).toEqual([false, true, true])
  })
  it('keeps the underside still when you resize', () => {
    const s = make('box', { turn: [30, 40, 50] }), t = resize(s, [40, 40, 50]), u = up(s.turn); for (let i = 0; i < 3; i++) expect(t.at[i] - u[i] * 25).toBeCloseTo(s.at[i] - u[i] * 10, 6)
    const far = k.box(make('box', { size: [0.4, 0.4, 100], at: [0, 0, 0], turn: [30, 40, 50] })); expect(far.max[0]).toBeCloseTo(Math.abs(u[0]) * 50, 0); expect(far.max[2]).toBeCloseTo(u[2] * 50, 0)
  })
  it('makes gears that turn without hitting each other', () => {
    for (const [a, b] of [[12, 20], [9, 33]]) for (let i = 0; i < 12; i++) {
      const turn = i * 360 / a / 12, one = make('gear', { teeth: a, size: [2 * (a + 2), 2 * (a + 2), 5], turn: [0, 0, turn] }), two = make('gear', { teeth: b, size: [2 * (b + 2), 2 * (b + 2), 5], at: [a + b, 0, 2.5], turn: [0, 0, 180 + 180 / b - turn * a / b] })
      if (a === 12) expect(k.overlap(one, two), `${a}:${b} at ${i}`).toBeLessThan(0.5); expect(k.overlap(one, { ...two, turn: [0, 0, two.turn[2] + 180 / b] }), 'and do lock when out of step').toBeGreaterThan(5)
    }
  })
  for (const [name, n] of [['Nanobot', 1], ['Mars rover', 1], ['Phone stand', 1], ['Box with a lid', 2], ['Hinge', 2], ['Pair of gears', 3]] as [string, number][]) it(`${name} comes as ${n} closed solid pieces, flat on the bed`, async () => {
    const l = await starter(name), m = k.finish(number(l))!; expect(l.filter(s => k.open(s))).toEqual([]); expect([separate(l), watertight(m)]).toEqual([n, true]); expect(Math.min(...l.filter(s => !s.hole).map(s => k.box(s).min[2]))).toBeCloseTo(0, 1)
    expect(Object.keys(STARTERS)).toHaveLength(6); expect(m.faces.length).toBeLessThan(60_000); extent(m).size.forEach(v => expect(v).toBeLessThan(220))
  })
  it('the hinge folds shut without the leaves touching', async () => {
    const [still, moves] = (await starter('Hinge')).sort((a, b) => a.at[1] - b.at[1])
    for (const deg of [0, 45, 90, 135, 180]) { const r = deg * Math.PI / 180, [x, y, z] = [moves.at[0], moves.at[1], moves.at[2] - 5]; expect(k.overlap(still, { ...moves, turn: [deg, 0, 0], at: [x, y * Math.cos(r) - z * Math.sin(r), 5 + y * Math.sin(r) + z * Math.cos(r)] }), `${deg} degrees`).toBeLessThan(0.01) }
  })
  it('the gears fit their pegs and turn together', async () => {
    const l = await starter('Pair of gears'), plate = l.find(s => s.size[0] > 50)!, [small, big] = l.filter(s => s !== plate).sort((a, b) => a.size[0] - b.size[0])
    // Set down on the pegs, clear of the collars round their feet, and turned through one tooth.
    for (let i = 0; i < 8; i++) { const t = i * 30 / 8, on = [{ ...small, at: [-16, 40, 9.7] as V3, turn: [0, 0, t] as V3 }, { ...big, at: [16, 40, 9.7] as V3, turn: [0, 0, 180 + 9 - t * 12 / 20] as V3 }]; expect(k.overlap(on[0], on[1]), `step ${i}`).toBeLessThan(0.5); for (const g of on) expect(k.overlap(g, plate)).toBeLessThan(0.01) }
  })
  it('the lid drops into its box', async () => {
    const [lid, box] = (await starter('Box with a lid')).sort((a, b) => a.size[2] - b.size[2]); expect(k.overlap(box, { ...lid, turn: [180, 0, 0], at: [box.at[0], 0, 30 + 3 - lid.size[2] / 2] })).toBeLessThan(0.01)
  })
  it('survives a damaged save and a scribble', () => {
    expect(tidy(null)).toEqual([]); expect(tidy({ shapes: [{ kind: 'toString' }, null, { kind: 'drawn' }, { kind: 'box', size: [-5, 1e9, 'x'], colour: 'red', turn: 7 }] })).toMatchObject([{ kind: 'box', size: [0.4, 500, 20], colour: '#e8b21c', turn: [0, 0, 0] }])
    const all = number((Object.keys(KINDS) as Kind[]).filter(k => k !== 'drawn' && k !== 'model').map((kind, i) => make(kind, { at: [i, 0, 9], turn: [0, i, 0], hole: i % 2 > 0, spare: i % 3 > 0 }))); expect(tidy(JSON.parse(JSON.stringify({ shapes: all })))).toEqual(all)
    expect(trace([[0, 0], [1, 1]])).toBeNull(); const knot = trace([[0, 0], [30, 30], [30, 0], [0, 30]])!; const m = k.finish([make('drawn', { outline: knot.outline })])!; expect(watertight(m)).toBe(true)
  })
})
