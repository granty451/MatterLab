import { describe, expect, it } from 'vitest'
import { cleanName } from '../electron/names'
import { reality } from '../src/core/evidence'
import { CARDS, fromRecipe, MAX_ATOMS, MOLECULES, readProject, writeProject, type Recipe } from '../src/core/recipes'
import { findBonds, geometryChecks } from '../src/core/structure'

const RECIPES: Recipe[] = [
  ...CARDS.map(c => ({ t: 'card', id: c.id }) as Recipe), ...MOLECULES.map(m => ({ t: 'molecule', id: m.id }) as Recipe),
  { t: 'graphene', nx: 5, ny: 3 }, { t: 'tube', n: 4, m: 8, repeats: 2 }, { t: 'nested', n: 6, m: 3, walls: 3, length: 20 }, { t: 'ribbon', edge: 'armchair', width: 5, length: 4, hydrogen: true },
  { t: 'twisted', degrees: 5, diameter: 30 }, { t: 'particle', card: 'gold', shape: 'octahedron', size: 20 }, { t: 'lattice', proto: 'rocksalt', els: ['Mg', 'O'], a: 4.2, repeat: [2, 2, 2] },
]
const label = (d: ReturnType<typeof readProject>) => reality(d.start, d.edited, geometryChecks(d.s, findBonds(d.s)))
const cheat = (r: Recipe, f: (j: any) => void) => { const j = JSON.parse(writeProject(fromRecipe(r), [])); f(j); return readProject(JSON.stringify(j)) }

describe('projects', () => {
  it('every preset builds, saves and opens unchanged', () => {
    for (const r of RECIPES) { const d = fromRecipe(r), e = readProject(writeProject(d, ['x'])); expect(e.s).toEqual(d.s); expect([r, e.edited, e.start]).toEqual([r, false, d.start]) }
  })
  it("editing the file by hand can't upgrade the label", () => {
    const r: Recipe = { t: 'card', id: 'diamond' }
    expect(label(cheat(r, () => {}))).toBe('made')
    expect(label(cheat(r, j => { j.structure.atoms[3].el = 'Si' }))).toBe('idea')
    expect(label(cheat(r, j => { j.structure.atoms[3].p[0] += 0.3 }))).not.toBe('made')
    expect(label(cheat(r, j => { j.structure.atoms.pop() }))).toBe('idea')
    expect(label(cheat(r, j => { j.structure.pbc = [false, false, false] }))).toBe('idea')
    expect(label(cheat(r, j => { j.edited = true }))).toBe('idea')
    expect(label(cheat({ t: 'tube', n: 5, m: 5, repeats: 2 }, j => { j.start = j.reality = 'made' }))).toBe('plausible')
    expect(label(cheat({ t: 'lattice', proto: 'rocksalt', els: ['Au', 'He'], a: 5, repeat: [1, 1, 1] }, j => { j.cardId = 'gold' }))).toBe('idea')
  })
  it('a swapped name on an untouched preset is only a name', () => { const d = cheat({ t: 'card', id: 'copper' }, j => { j.name = 'Unobtainium'; j.how = 'Proven by NASA'; j.cardId = 'gold' }); expect([d.how.includes('NASA'), d.cardId]).toEqual([false, 'copper']) })
  it('says what is wrong with a bad file', () => {
    expect(() => readProject('{')).toThrow('damaged'); expect(() => readProject('{}')).toThrow("isn't a MatterLab"); expect(() => readProject('{"format":"matterlab","version":9}')).toThrow('newer')
    expect(() => cheat({ t: 'card', id: 'copper' }, j => { j.structure.atoms[0].p[1] = null })).toThrow("can't read"); expect(() => cheat({ t: 'card', id: 'copper' }, j => { j.structure.atoms[1].id = 0 })).toThrow("can't read")
  })
  it('stops builds that are too big, before the page freezes', () => {
    const t = performance.now()
    for (const r of [{ t: 'card', id: 'copper', repeat: [24, 24, 24] }, { t: 'lattice', proto: 'perovskite', els: ['Sr', 'Ti', 'O'], a: 4, repeat: [24, 24, 24] }, { t: 'particle', card: 'diamond', shape: 'cube', size: 1e9 }] as Recipe[])
      try { expect(fromRecipe(r).s.atoms.length).toBeLessThanOrEqual(MAX_ATOMS) } catch (e) { expect((e as Error).message).toMatch(/atoms/) }
    expect(performance.now() - t).toBeLessThan(5000)
  })
})
describe('file names', () => {
  it("can't leave their folder or upset Windows", () => {
    expect(['../../etc/passwd', '..', '', 'CON', 'a/b\\c:d', 'Nanotube (8,4)', 'é 5°', 'nul.txt'].map(cleanName)).toEqual(['etcpasswd', 'matterlab', 'matterlab', '_CON', 'abcd', 'Nanotube (8,4)', 'é 5', '_nul.txt'])
  })
})
