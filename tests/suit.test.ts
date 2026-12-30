import { inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { armour, forge, guess, LIMITS, PIECES, type Body } from '../src/suit/armour'
import { grams, PLA, PRINTERS, sections, write3mf, type PrinterId } from '../src/suit/print'
import { extent, volume, watertight } from '../src/suit/shell'
import { tidy } from '../src/suit/store'

const edge = (k: 0 | 1) => Object.fromEntries(Object.entries(LIMITS).map(([n, v]) => [n, v[k]])) as unknown as Body
const people: [string, Body][] = [['average', guess(178)], ['smallest', edge(0)], ['biggest', edge(1)], ['short and wide', { ...edge(1), height: 150 }]]

describe('suit', () => {
  for (const [name, body] of people) it(`every part is one closed solid (${name})`, () => {
    for (const p of armour(body).parts) { const m = forge(p); expect([p.id, watertight(m), volume(m) > 0]).toEqual([p.id, true, true]) }
  }, 20_000)
  it('every piece has parts, and every part belongs to a piece', () => { expect(new Set(armour(guess(178)).parts.map(p => p.piece))).toEqual(new Set(PIECES.map(p => p[0]))) })
  it('goes round you with 8 mm to spare', () => {
    const body: Body = { ...guess(170), chest: 112, waist: 80, arm: 37, forearm: 25, thigh: 60, calf: 41 }
    for (const f of armour(body).fit) { const extra = f.round / 10 - body[f.name as keyof Body]; expect(extra, f.name).toBeGreaterThan(4.5); expect(extra, f.name).toBeLessThan(6) } // Eight millimetres further out adds about 5 cm to the distance round.
  })
  it('cuts parts to fit the printer without losing any', () => {
    const parts = armour(guess(178)).parts
    for (const [id, printer] of [['shin-front', 'small'], ['thigh-back', 'common'], ['knee-cap', 'large']] as [string, PrinterId][]) {
      const p = parts.find(p => p.id === id)!, list = sections(p, printer), whole = volume(forge(p, 2.6, [], true)) * PLA * 2
      for (const s of list) { expect([s.name, watertight(s.mesh), volume(s.mesh) > 0]).toEqual([s.name, true, true]); extent(s.mesh).size.forEach((v, k) => expect(v).toBeLessThan(PRINTERS[printer].size[k])); expect(Math.min(...extent(s.mesh).lo)).toBeCloseTo(0) }
      expect(Math.abs(grams(list) / whole - 1), id).toBeLessThan(0.01); expect(new Set(list.map(s => s.name)).size).toBe(list.length)
    }
  }, 20_000)
  it('writes a 3MF that unpacks to the same solids', async () => {
    const list = sections(armour(guess(178)).parts.find(p => p.piece === 'hand')!, 'common'), z = Buffer.from(await write3mf('A & "B"', list)), files: Record<string, string> = {}
    for (let o = 0; z.readUInt32LE(o) === 0x04034b50;) { const n = z.readUInt16LE(o + 26), size = z.readUInt32LE(o + 18), name = z.toString('utf8', o + 30, o + 30 + n); files[name] = inflateRawSync(z.subarray(o + 30 + n, o + 30 + n + size)).toString(); o += 30 + n + size }
    expect(Object.keys(files)).toEqual(['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']); const x = files['3D/3dmodel.model']
    expect(x).toContain('A &amp; &quot;B&quot;'); expect(x).toContain('unit="millimeter"'); expect(x.match(/<vertex /g)!.length).toBe(list.reduce((n, s) => n + s.mesh.points.length, 0)); expect(x.match(/<triangle /g)!.length).toBe(list.reduce((n, s) => n + s.mesh.faces.length, 0))
  })
  it('survives a damaged save', () => {
    expect(tidy(null).on).toHaveLength(PIECES.length); expect(tidy({ body: { height: 9999, chest: 'x' }, on: ['belt', 'cape'], colours: { main: 'red' }, printer: 'toString', metal: 77 })).toMatchObject({ body: { height: LIMITS.height[1], chest: guess(178).chest }, on: ['belt'], colours: { main: '#a3121c' }, printer: 'common', metal: 0 })
  })
})
