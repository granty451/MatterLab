import { readFileSync } from 'node:fs'
import Module from 'manifold-3d'
import { inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fitted, forge, grown, guess, LIMITS, PIECES, tailor, unpack, type Body } from '../src/suit/armour'
import { Matrix4, Vector3 } from 'three'
import { JOINTS, joints, MOVES, place, pose, pulls, type Joint } from '../src/suit/moves'
import { grams, PLA, PRINTERS, sections, write3mf, type PrinterId } from '../src/suit/print'
import { extent, volume, watertight } from '../src/suit/shell'
import { tidy } from '../src/suit/store'

const kit = await unpack(new Uint8Array(readFileSync('src/suit/suit.bin'))), lib = await Module(); lib.setup()
const edge = (k: 0 | 1) => Object.fromEntries(Object.entries(LIMITS).map(([n, v]) => [n, v[k]])) as unknown as Body, part = (id: string) => kit.parts.find(p => p.id === id)!
const people: [string, Body][] = [['average', guess(178)], ['smallest', edge(0)], ['biggest', edge(1)], ['short and wide', { ...edge(1), height: 150 }], ['tall and thin', { ...edge(0), height: 200 }]]

describe('suit', () => {
  for (const [name, body] of people) it(`every part is one closed solid (${name})`, () => {
    for (const p of kit.parts) { const m = forge(kit, p, body); expect([p.id, watertight(m), volume(m) > 0]).toEqual([p.id, true, true]) }
  }, 20_000)
  it('every piece has parts, and every part belongs to a piece', () => { expect(new Set(kit.parts.map(p => p.piece))).toEqual(new Set(PIECES.map(p => p[0]))) })
  it('makes the person your size', () => {
    const body: Body = { ...guess(170), chest: 112, waist: 80, arm: 37, forearm: 25, thigh: 60, calf: 41 }, bends = tailor(kit, body), cloth = kit.person.find(m => m.kind === 'cloth')!, skin = kit.person.filter(m => m.kind === 'skin').map(m => grown(kit, m, bends)), p = grown(kit, cloth, bends), old = grown(kit, cloth, tailor(kit, { ...body, height: kit.height, ...Object.fromEntries(Object.entries(kit.girth).map(([k, v]) => [k, v[0]])) } as Body))
    const top = Math.max(...skin.map(a => a.reduce((m, v, i) => i % 3 === 1 ? Math.max(m, v) : m, 0))); expect(top).toBeGreaterThan(1690); expect(top).toBeLessThan(1710)
    // Skin at each measuring spot should have moved out by as much as your tape says.
    for (const [m, limb] of [['chest', 'torso'], ['waist', 'torso'], ['arm', 'arm'], ['forearm', 'forearm'], ['thigh', 'thigh'], ['calf', 'shin']] as const) {
      const [was, at] = kit.girth[m], { o, y, length } = kit.limbs[limb], to = bends.at(limb); let a = 0, b = 0, n = 0
      const off = (q: Float32Array, i: number, c: number[]) => { const d = [0, 1, 2].map(j => q[i + j] - c[j]), t = d[0] * y[0] + d[1] * y[1] + d[2] * y[2]; return [t, Math.hypot(...d.map((v, j) => v - t * y[j]))] }
      for (let i = 0; i < p.length; i += 3) { const [t, r] = off(old, i, o); if (Math.abs(t - at * length) > 14 || r > (limb === 'torso' ? 170 : 105) || (limb !== 'torso' && old[i] < 0)) continue; a += r; b += off(p, i, to)[1]; n++ }
      expect(n, m).toBeGreaterThan(8); expect(b / a / (body[m] / was), m).toBeGreaterThan(0.96); expect(b / a / (body[m] / was), m).toBeLessThan(1.04)
    }
  })
  it('keeps plates as thick and as far off you at any size', () => {
    const p = part('thigh-front'), { y } = kit.limbs.thigh, off = (q: Float32Array, i: number, c: number[]) => { const d = [0, 1, 2].map(j => q[i * 3 + j] - c[j]), t = d[0] * y[0] + d[1] * y[1] + d[2] * y[2]; return Math.hypot(...d.map((v, j) => v - t * y[j])) }
    const small = tailor(kit, guess(178)), big = tailor(kit, { ...guess(178), thigh: 70 }), a = fitted(kit, p, small), b = fitted(kit, p, big), skin = new Uint16Array(kit.data, p.r!, p.n)
    for (let i = 0; i < p.n; i += 50) expect(off(b, i, big.at('thigh')) - off(a, i, small.at('thigh'))).toBeCloseTo(skin[i] / kit.step * (70 - 56) / kit.girth.thigh[0], 1)
  })
  it('cuts parts to fit the printer without losing any', () => {
    for (const [id, printer] of [['shin-front', 'small'], ['chest-plate', 'common'], ['knee-cap', 'large']] as [string, PrinterId][]) {
      const p = part(id), solid = forge(kit, p, guess(178)), list = sections(solid, p.name, p.pair, printer, lib), whole = volume(solid) * PLA * (p.pair ? 2 : 1)
      for (const s of list) { expect([s.name, watertight(s.mesh), volume(s.mesh) > 0]).toEqual([s.name, true, true]); extent(s.mesh).size.forEach((v, k) => expect(v).toBeLessThan(PRINTERS[printer].size[k])); expect(Math.min(...extent(s.mesh).lo)).toBeCloseTo(0) }
      expect(Math.abs(grams(list) / whole - 1), id).toBeLessThan(0.01); expect(new Set(list.map(s => s.name)).size).toBe(list.length)
    }
  }, 20_000)
  it('writes a 3MF that unpacks to the same solids', async () => {
    const p = part('knee-cap'), list = sections(forge(kit, p, guess(178)), p.name, p.pair, 'common', lib), z = Buffer.from(await write3mf('A & "B"', list)), files: Record<string, string> = {}
    for (let o = 0; z.readUInt32LE(o) === 0x04034b50;) { const n = z.readUInt16LE(o + 26), size = z.readUInt32LE(o + 18), name = z.toString('utf8', o + 30, o + 30 + n); files[name] = inflateRawSync(z.subarray(o + 30 + n, o + 30 + n + size)).toString(); o += 30 + n + size }
    expect(Object.keys(files)).toEqual(['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']); const x = files['3D/3dmodel.model']
    expect(x).toContain('A &amp; &quot;B&quot;'); expect(x).toContain('unit="millimeter"'); expect(x.match(/<vertex /g)!.length).toBe(list.reduce((n, s) => n + s.mesh.points.length, 0)); expect(x.match(/<triangle /g)!.length).toBe(list.reduce((n, s) => n + s.mesh.faces.length, 0))
  })
  it('stands exactly as it was modelled, and every move keeps the feet off the floor or on it', () => {
    const body = guess(178), at = joints(kit, tailor(kit, body), 1780), out = Object.fromEntries(JOINTS.map(j => [j, new Matrix4()])) as Record<Joint, Matrix4>
    place(pose('stand', 0), at, -40, 1780, out); for (const j of JOINTS) out[j].elements.forEach((v, i) => expect(v).toBeCloseTo(i % 5 ? 0 : 1, 4))
    for (const [m] of MOVES) for (let t = 0; t < 12; t += 0.13) {
      const p = pose(m, t); place(p, at, -40, 1780, out); const low = Math.min(...(['foot', 'foot2'] as const).flatMap(j => [-0.035, 0.11].map(z => new Vector3(at[j].x, -40, at[j].z + z * 1780).applyMatrix4(out[j]).y))); expect(low).toBeCloseTo(-40 + p.lift * 1780, 3)
      for (const [a, b] of [['thigh', 'shin'], ['shin', 'foot'], ['arm2', 'forearm2'], ['chest', 'head']] as const) { const q = at[b].clone().applyMatrix4(out[a]); expect(q.distanceTo(at[b].clone().applyMatrix4(out[b]))).toBeLessThan(0.01) } // Joints never come apart.
    }
  })
  it('ties every point of the person to joints on its own side', () => {
    const bends = tailor(kit, guess(178)); for (const m of kit.person) { const p = grown(kit, m, bends), { joint, weight } = pulls(kit, m, p, 1780)
      for (let i = 0; i < m.n; i++) { let sum = 0; for (let k = 0; k < 4; k++) { const w = weight[i * 4 + k], right = JOINTS[joint[i * 4 + k]].endsWith('2'); sum += w; if (w > 0 && p[i * 3] > 40) expect(right).toBe(false) } expect(sum).toBeCloseTo(1, 4) } }
  }, 20_000)
  it('survives a damaged save', () => {
    expect(tidy(null).on).toHaveLength(PIECES.length); expect(tidy({ body: { height: 9999, chest: 'x' }, on: ['belt', 'cape'], colours: { main: 'red' }, printer: 'toString', metal: 77 })).toMatchObject({ body: { height: LIMITS.height[1], chest: guess(178).chest }, on: ['belt'], colours: { main: '#07434d' }, printer: 'common', metal: 0 })
  })
})
