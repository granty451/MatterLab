import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Kernel } from '../src/design/kernel'
import { models, pack, sound, unpack } from '../src/design/models'
import { readModel } from '../src/design/read'
import { fitted, grow, make, tidy, type Shape } from '../src/design/shapes'
import { extent, volume, watertight } from '../src/suit/shell'

// Exported from real Blender by tests/models/make.py.
const k = await Kernel.load(readFileSync('node_modules/manifold-3d/manifold.wasm')), file = (n: string) => new Uint8Array(readFileSync(`tests/models/${n}`)).buffer as ArrayBuffer
const bring = async (n: string) => { const { parts } = await readModel(n, file(n)); return k.take(n, parts) }
let n = 0
const place = (m: Awaited<ReturnType<typeof bring>>): Shape => { const key = String(++n).padStart(20, '0'); models.set(key, m); return make('model', { id: 1, model: key, size: fitted(m.size), own: true }) }
/** 200 x 130 x 130 mm: the body is 200 x 100 x 60, wheels stick out to 65 either side, and the dome tops out at 130. */
const SIZE = [200, 130, 130]

describe('bringing in your own builds', () => {
  it('a .glb from Blender arrives the right size, the right way up, in its own colours, as one closed solid', async () => {
    const m = await bring('rover.glb'); m.size.forEach((v, i) => expect(v).toBeCloseTo(SIZE[i], 1)); expect(m.solid).toBe(true)
    expect(new Set(m.paint.map(p => p[0])).size).toBe(3); expect(m.paint.every(p => p[0])).toBe(true)
    const out = k.finish([place(m)])!; expect(watertight(out)).toBe(true); expect(volume(out)).toBeGreaterThan(1.2e6); extent(out).size.forEach((v, i) => expect(v).toBeCloseTo(SIZE[i], 1))
    // The dome is at the top and towards the front, so it isn't upside down or back to front.
    let top = 0; for (let i = 2; i < m.points.length; i += 3) if (m.points[i] > m.points[top + 2]) top = i - 2; expect(m.points[top]).toBeCloseTo(50, 0)
  })
  it('the same build as .stl and .obj matches it, even though those are in metres and say nothing about it', async () => {
    const want = volume(k.finish([place(await bring('rover.glb'))])!) / 8 // Fitted to 100 mm long instead of 200.
    for (const n of ['rover.stl', 'rover.obj']) { const m = await bring(n), s = place(m); expect(m.solid, n).toBe(true); s.size.forEach((v, i) => expect(v, n).toBeCloseTo(SIZE[i] / 2, 1)); expect(volume(k.finish([s])!) / want, n).toBeCloseTo(1, 2) }
  })
  it('can be cut, keeps its colours when it is, and can be a hole itself', async () => {
    const m = await bring('rover.glb'), s = place(m), hole = make('tube', { id: 2, size: [20, 20, 400], at: [-50, 0, 65], hole: true }), whole = volume(k.finish([s])!)
    expect(whole - volume(k.finish([s, hole])!)).toBeCloseTo(Math.PI * 100 * 60, -3)
    const [cut] = k.draw([s, hole]); expect(cut.loose).toBe(false); expect(new Set(cut.paint!.map(p => p[0]))).toEqual(new Set([...m.paint.map(p => p[0]), null]))
    const mould = [make('box', { id: 2, size: [220, 150, 150], at: [0, 0, 65] }), { ...s, hole: true }]; expect(volume(k.finish(mould)!)).toBeCloseTo(220 * 150 * 150 - whole, -2)
  })
  it('stretching one does not rebuild it', async () => {
    const s = place(await bring('rover.glb')), [a] = k.draw([s]), t = grow(s, 100), [b] = k.draw([t]); expect(b).toBe(a); expect(t.size.map(Math.round)).toEqual([100, 65, 65]); expect(k.box(t).max[2] - k.box(t).min[2]).toBeCloseTo(65, 1); expect(k.box(t).min[2]).toBeCloseTo(0, 1)
  })
  it('one with gaps can be seen and moved but is left out of cutting and printing', async () => {
    const m = await bring('open.glb'), s = place(m), block = make('box', { id: 2, size: [50, 50, 50] }); expect(m.solid).toBe(false); expect(k.open(s)).toBe(true)
    expect(k.draw([s])[0].faces.length).toBe(m.faces.length); expect(k.box(s).max[2]).toBeCloseTo(130, 0); expect(k.finish([s])).toBeNull(); expect(volume(k.finish([block, { ...s, hole: true }])!)).toBeCloseTo(125_000, 0)
  })
  it('survives being saved and opened, and damage', async () => {
    const m = await bring('rover.glb'), s = place(m), text = JSON.stringify({ shapes: [s], models: pack([s.model!]) }); models.clear(); const raw = JSON.parse(text); unpack(raw.models)
    expect({ ...models.get(s.model!)!, size: m.size }).toEqual(m); expect(tidy(raw)).toEqual([s])
    models.clear(); unpack({ [s.model!]: { ...raw.models[s.model!], faces: 'AAAA' }, nonsense: raw.models[s.model!] }); expect(models.size).toBe(0)
    expect(sound({ ...m, faces: Uint32Array.of(0, 1, 1e9) })).toBeNull(); expect(sound({ ...m, points: m.points.map((v, i) => i ? v : NaN) })).toBeNull(); expect(tidy({ shapes: [{ kind: 'model', model: '../x' }] })).toEqual([])
  })
  it('says what to do about a file it cannot open', async () => {
    const none = new ArrayBuffer(8); await expect(readModel('a.blend', none)).rejects.toThrow(/File, Export, glTF/); await expect(readModel('a.fbx', none)).rejects.toThrow(/\.glb/); for (const n of ['a.glb', 'a.stl', 'a.obj']) await expect(readModel(n, none), n).rejects.toThrow(/damaged|aren't any/)
  })
  it('turns away a file with everything in one spot, rather than hanging on it', () => expect(() => k.take('dot', [{ points: new Float32Array(90_000), paint: [[null, 0]] }])).toThrow(/single point/))
  it('guesses a sensible size only when the one it came with is silly', () => { expect(fitted([200, 130, 130])).toEqual([200, 130, 130]); expect(fitted([2, 1, 0])).toEqual([100, 50, 0.4]); expect(fitted([2000, 1000, 1000])).toEqual([100, 50, 50]) })
})
