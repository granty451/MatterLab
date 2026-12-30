import { describe, expect, it } from 'vitest'
import { reality } from '../src/core/evidence'
import { LONGEST, readLink, regrow, shrink, writeLink } from '../src/core/link'
import { fromRecipe, type Doc, type Recipe } from '../src/core/recipes'
import { isKey, newKey } from '../src/design/models'
import { starterKey, starterOf, STARTERS } from '../src/design/shapes'
import { findBonds, geometryChecks } from '../src/core/structure'

const send = async (d: Doc) => { const l = await writeLink('atoms', shrink(d)); return { size: l?.length ?? Infinity, doc: l ? regrow((await readLink(l))!.data) : null } }
const without = (r: Recipe, i: number): Doc => { const d = fromRecipe(r); return { ...d, recipe: undefined, edited: true, s: { ...d.s, atoms: d.s.atoms.filter((_, k) => k !== i), cut: ['0-1'] } } }

describe('share links', () => {
  it('an untouched build comes back the same, label and all, from a short link', async () => {
    const d = { ...fromRecipe({ t: 'nested', n: 6, m: 3, walls: 3, length: 34 }), name: 'Zoë’s tube 🚀' }, { size, doc } = await send(d); expect(doc).toEqual(d); expect(size).toBeLessThan(250)
  })
  it('a changed one comes back atom for atom', async () => {
    const d = without({ t: 'nested', n: 6, m: 3, walls: 3, length: 34 }, 20), { size, doc } = await send(d); expect(size).toBeLessThan(LONGEST)
    expect(doc!.s.atoms.map(a => [a.id, a.el])).toEqual(d.s.atoms.map(a => [a.id, a.el])); doc!.s.atoms.forEach((a, i) => a.p.forEach((v, k) => expect(Math.abs(v - d.s.atoms[i].p[k])).toBeLessThan(0.00051)))
    expect([doc!.s.cut, doc!.s.cell, doc!.s.pbc, doc!.edited]).toEqual([['0-1'], d.s.cell, d.s.pbc, true]); expect(findBonds(doc!.s).length).toBe(findBonds(d.s).length)
  })
  it('says so when a build is too big, instead of making a link that breaks', async () => { const d = without({ t: 'card', id: 'silicon', repeat: [12, 12, 12] }, 3); d.s.atoms.forEach(a => { a.p = a.p.map(v => v + Math.random()) as typeof a.p }); expect((await send(d)).size).toBe(Infinity); expect(LONGEST).toBeLessThan(20_000) })
  it("can't be used to fake a label or smuggle in nonsense", async () => {
    const d = regrow({ ...shrink(without({ t: 'card', id: 'diamond' }, 1)), start: 'made', edited: false }); expect(reality(d.start, d.edited, geometryChecks(d.s, findBonds(d.s)))).toBe('idea')
    for (const j of [{}, { id: [0], el: [0], els: ['Xx'], p: [0, 0, 0], cell: null }, { id: [0], el: [0], els: ['C'], p: [0, 'a', 0], cell: null }, { recipe: { t: 'card', id: 'nope' } }, { recipe: { t: 'new' } }]) expect(() => regrow(j)).toThrow()
  })
  it('names ready-made builds by key', () => { for (const { file } of Object.values(STARTERS)) for (const i of [0, 17]) { const k = starterKey(file, i); expect([isKey(k), starterOf(k)]).toEqual([true, file]) } expect(starterOf(newKey())).toBeUndefined() })
  it('explains a broken link, and ignores an address without one', async () => {
    const l = (await writeLink('suit', { on: ['helmet'] }))!; expect(await readLink(l)).toEqual({ v: 1, kind: 'suit', data: { on: ['helmet'] } }); expect(await readLink('')).toBeNull(); expect(await readLink('#other')).toBeNull()
    for (const bad of [l.slice(0, -6), '#b=', '#b=%%%', l.slice(0, 12) + 'AAAA' + l.slice(16)]) await expect(readLink(bad), bad).rejects.toThrow(/damaged/)
    const bomb = new Uint8Array(await new Response(new Blob([new Uint8Array(3e7)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); await expect(readLink('#b=' + btoa(String.fromCharCode(...bomb.subarray(0, 60_000))))).rejects.toThrow(/damaged/)
  })
})
