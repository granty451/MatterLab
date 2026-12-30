import { describe, expect, it } from 'vitest'
import cards from '../src/data/cards.json'
import molecules from '../src/data/molecules.json'
import * as B from '../src/core/builders'
import { add, angle, density, directions, findBonds, formula, geometryChecks, len, make, openDirection, sub, toCart, type Cell, type Structure, type V3 } from '../src/core/structure'
import { problems, reality, type Prop } from '../src/core/evidence'
import { readAny, readCif, readPoscar, readXyz, writeCif, writePoscar, writeXyz } from '../src/core/io'

const card = (id: string) => cards.find(c => c.id === id)!
const cr = (id: string) => { const s = card(id).structure as any; return B.crystal(s.cell, s.atoms) }
const degree = (s: Structure) => { const d = new Array(s.atoms.length).fill(0); for (const b of findBonds(s)) { d[b.i]++; d[b.j]++ } return d as number[] }
const all = (d: number[], n: number) => d.length > 0 && d.every(x => x === n)

describe('bonds', () => {
  it('gives each crystal the neighbours it is known for', () => {
    for (const [id, n] of [['diamond', 4], ['silicon', 4], ['copper', 12], ['gold', 12], ['salt', 6], ['magnesia', 6], ['gaas', 4], ['graphite', 3], ['hbn', 3], ['titanium', 12], ['zno', 4]] as const)
      expect([id, all(degree(cr(id)), n)]).toEqual([id, true])
    const mo = cr('mos2'), d = degree(mo); mo.atoms.forEach((a, i) => expect(d[i]).toBe(a.el === 'Mo' ? 6 : 3))
  })
  it('matches a slow, obviously correct search', () => {
    for (const s of [cr('alumina'), cr('graphite'), B.tube(6, 3, 1), B.repeatCell(cr('iron'), [2, 1, 1])]) {
      const slow = new Set<string>(), fast = findBonds(s), reach = 6
      for (let i = 0; i < s.atoms.length; i++) for (let j = i; j < s.atoms.length; j++)
        for (let x = -reach; x <= reach; x++) for (let y = -reach; y <= reach; y++) for (let z = -reach; z <= reach; z++) {
          if ((x && !s.pbc[0]) || (y && !s.pbc[1]) || (z && !s.pbc[2]) || (i === j && (x || y || z) <= 0)) continue
          const d = len(sub(add(s.atoms[j].p, toCart(s.cell!, [x, y, z])), s.atoms[i].p)), pair = findBonds(make([[s.atoms[i].el, [0, 0, 0]], [s.atoms[j].el, [d, 0, 0]]])).length
          const metals = s.atoms.some(a => ['O', 'C'].includes(a.el)) && s.atoms[i].el === 'Al' && s.atoms[j].el === 'Al'
          if (d < 4 && pair && !metals) slow.add(`${i},${j},${x},${y},${z}`)
        }
      expect(new Set(fast.map(b => `${b.i},${b.j},${b.s.join()}`))).toEqual(slow)
    }
  }, 60_000)
  it('lets hand-made changes win, and forgets them when the atoms go', () => {
    const s = make([['C', [0, 0, 0]], ['C', [1.4, 0, 0]], ['C', [6, 0, 0]]])
    expect(findBonds(s)).toHaveLength(1)
    expect(findBonds({ ...s, cut: ['0-1'] })).toHaveLength(0)
    expect(findBonds({ ...s, joined: ['1-2'] })).toHaveLength(2)
    expect(findBonds({ ...s, joined: ['1-99'] })).toHaveLength(1)
  })
  it('handles 50,000 atoms', () => {
    const s = B.repeatCell(cr('copper'), [24, 24, 22]), t = performance.now()
    expect(s.atoms.length).toBe(50688)
    expect(findBonds(s).length).toBe(50688 * 6)
    expect(performance.now() - t).toBeLessThan(5000)
  })
})

describe('builders', () => {
  it('graphene has three bonds everywhere, all 1.42 Å', () => {
    const s = B.graphene(4, 3); expect(s.atoms.length).toBe(48); expect(all(degree(s), 3)).toBe(true)
    for (const b of findBonds(s)) expect(b.d).toBeCloseTo(1.42, 6)
  })
  it('nanotubes have the textbook atom count, width and bonding', () => {
    for (const [n, m, atoms] of [[5, 5, 20], [9, 0, 36], [8, 4, 112], [6, 3, 84], [10, 2, 248]] as const) {
      const s = B.tube(n, m, 1); expect([n, m, s.atoms.length]).toEqual([n, m, atoms]); expect(all(degree(s), 3)).toBe(true)
      expect(B.tubeDiameter(n, m)).toBeCloseTo(0.783 * Math.sqrt(n * n + n * m + m * m), 1)
    }
  })
  it('nested walls sit about one graphite gap apart', () => {
    const w = B.nestedWalls(5, 5, 3); expect(w).toEqual([[5, 5], [10, 10], [15, 15]])
    for (let k = 1; k < 3; k++) expect((B.tubeDiameter(...w[k]) - B.tubeDiameter(...w[k - 1])) / 2).toBeCloseTo(3.39, 1)
    expect(geometryChecks(B.nested(6, 3, 3, 20), findBonds(B.nested(6, 3, 3, 20))).some(c => c.level === 'error')).toBe(false)
  })
  it('ribbons have clean edges once capped', () => {
    for (const e of ['zigzag', 'armchair'] as const) for (const w of [4, 5, 7]) {
      const s = B.ribbon(e, w, 3, true), d = degree(s)
      s.atoms.forEach((a, i) => expect(d[i]).toBe(a.el === 'H' ? 1 : 3))
      expect(B.ribbon(e, w, 3, false).atoms.length).toBe(e === 'zigzag' ? w * 2 * 3 : w * 2 * 3)
    }
  })
  it('twisted layers keep the gap and the turn', () => {
    const s = B.twisted(10, 30), low = s.atoms.filter(a => a.p[2] === 0)
    expect(low.length * 2).toBe(s.atoms.length); expect(B.moirePeriod(1.1)).toBeCloseTo(128, 0)
    expect(findBonds(s).every(b => Math.abs(b.d - 1.42) < 1e-6)).toBe(true)
  })
  it('cuts particles to size', () => {
    for (const k of ['ball', 'cube', 'octahedron'] as const) {
      const s = B.particle(cr('gold'), k, 20); expect(s.atoms.length).toBeGreaterThan(30)
      for (const a of s.atoms) expect(Math.max(...a.p.map(Math.abs))).toBeLessThanOrEqual(10.001)
    }
  })
  it('guesses lattice sizes near the real ones', () => {
    expect(B.guessSize('fcc', ['Cu'])).toBeCloseTo(3.73, 1); expect(B.guessSize('diamond', ['Si'])).toBeCloseTo(5.13, 1)
    expect(B.guessSize('rocksalt', ['Mg', 'O'])).toBeCloseTo(4.14, 1)
  })
  it('puts a fourth neighbour where a tetrahedron wants it', () => {
    const s = make([['C', [0, 0, 0]], ['H', [.63, .63, .63]], ['H', [-.63, -.63, .63]], ['H', [-.63, .63, -.63]]])
    const d = openDirection(directions(s, findBonds(s), 0), [0, 0, 1]); expect(angle(d, [0, 0, 0], [1, 1, 1])).toBeCloseTo(109.47, 1)
    const grow = (n: number, flat: boolean) => { const d: V3[] = []; while (d.length < n) d.push(openDirection(d, [0.2, 0.3, 0.9], flat)); return d }
    const angles = (d: V3[]) => d.flatMap((a, i) => d.slice(i + 1).map(b => angle(a, [0, 0, 0], b)))
    for (const a of angles(grow(4, false))) expect(a).toBeCloseTo(109.47, 1)
    for (const a of angles(grow(3, true))) expect(a).toBeCloseTo(120, 5)
    expect(angle(openDirection([[1, 0, 0], [-0.5, 0.866025, 0]], [0, 0, 1]), [0, 0, 0], [1, 0, 0])).toBeCloseTo(120, 2)
  })
})

describe('labels', () => {
  it('drops the label after an edit, and flags overlaps', () => {
    const s = make([['C', [0, 0, 0]], ['C', [0.5, 0, 0]]]), c = geometryChecks(s, findBonds(s))
    expect(reality('made', false, [])).toBe('made'); expect(reality('made', true, [])).toBe('idea'); expect(reality('made', false, c)).toBe('conflict')
  })
  it('never calls a preset impossible', () => {
    for (const c of cards) if ((c.structure as any).kind === 'crystal') { const s = cr(c.id); expect([c.id, geometryChecks(s, findBonds(s)).filter(k => k.level !== 'info')]).toEqual([c.id, []]) }
    for (const m of molecules) { const s = make(m.atoms.map(([e, ...p]) => [e, p] as [string, V3])); expect([m.id, geometryChecks(s, findBonds(s))]).toEqual([m.id, []]) }
  })
  it('works out formula and density', () => {
    expect(formula(cr('alumina'), true)).toBe('Al₂O₃'); expect(formula(cr('salt'), true)).toBe('NaCl'); expect(formula(make([['H', [0, 0, 0]], ['O', [1, 0, 0]], ['H', [2, 0, 0]]]))).toBe('H₂O')
    expect(density(cr('copper'))).toBeCloseTo(8.93, 2); expect(density(cr('silicon'))).toBeCloseTo(2.329, 3); expect(density(B.graphene(2, 2))).toBeNull()
  })
})

describe('material cards', () => {
  const props = cards.flatMap(c => c.props.map(p => [c.id, p as unknown as Prop, c.props as unknown as Prop[]] as const))
  it('has 30 or more, and every value passes', () => {
    expect(cards.length).toBeGreaterThanOrEqual(30)
    expect(props.map(([id, p, a]) => [id, p.key, problems(p, a)]).filter(x => x[2].length)).toEqual([])
  })
  // Planted errors: break good values on purpose and make sure the checker notices every one.
  const plant: [string, (p: Prop) => Prop | null][] = [
    ['decimal point slipped', p => ({ ...p, value: p.value.map(v => v * 10) })],
    ['wrong unit', p => ({ ...p, unit: p.unit === 'GPa' ? 'MPa' : 'GPa' })],
    ['calculation passed off as a measurement', p => p.origin === 'calculated' ? { ...p, origin: 'measured' } : null],
    ['source removed', p => ({ ...p, source: undefined as any })],
    ['original reference removed', p => p.source.via === 'Wikipedia' ? { ...p, source: { ...p.source, primary: undefined as any } } : null],
    ['quote swapped', p => p.quote ? { ...p, quote: 'Density = 99999' } : null],
    ['digit changed', p => p.quote ? { ...p, value: p.value.map(v => v * 1.01) } : null],
  ]
  for (const [name, f] of plant) it(`catches: ${name}`, () => {
    let n = 0; const missed: string[] = []
    for (const [id, p, a] of props) { const bad = f(p); if (!bad) continue; n++; if (!problems(bad, a).length) missed.push(`${id} ${p.key} ${p.value} ${p.source.via}`) }
    expect(n).toBeGreaterThan(0); expect(missed).toEqual([])
  })
})

describe('files', () => {
  const same = (a: Structure, b: Structure, tol = 1e-5) => { expect(b.atoms.map(x => x.el)).toEqual(a.atoms.map(x => x.el)); const d = (s: Structure) => findBonds(s).map(x => x.d).sort((p, q) => p - q); d(a).forEach((x, i) => expect(Math.abs(x - d(b)[i])).toBeLessThan(tol)) }
  it('survive a round trip', () => {
    for (const s of [cr('copper'), cr('titanium'), B.tube(5, 5, 1)]) { same(s, readXyz(writeXyz(s, 'a "b"'))); same({ ...s, pbc: [true, true, true] }, readCif(writeCif(s))); same({ ...s, pbc: [true, true, true] }, readPoscar(writePoscar(s))) }
    const mol = make([['O', [0, 0, 0]], ['H', [.96, 0, 0]]]); same(mol, readXyz(writeXyz(mol))); expect(() => writeCif(mol)).toThrow(/XYZ/)
    expect(readXyz(writeXyz(B.graphene(1, 1))).pbc).toEqual([true, true, false])
  })
  it('uses CIF symmetry rules', () => {
    const cif = (extra: string) => `data_x\n_cell_length_a 5.64(1)\n_cell_length_b 5.64\n_cell_length_c 5.64\n_cell_angle_alpha 90\n_cell_angle_beta 90\n_cell_angle_gamma 90\n_space_group_IT_number 225\n${extra}loop_\n_atom_site_label\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\nNa1 0 0 0\nCl1 0.5 0.5 0.5\n`
    const s = readCif(cif("loop_\n_symmetry_equiv_pos_as_xyz\n'x, y, z'\n'x, y+1/2, z+1/2'\n'1/2+x, y, 1/2+z'\nx+0.5,y+0.5,z\n'-x, -y, -z' # inversion\n"))
    expect(formula(s)).toBe('Na₄Cl₄'); expect(all(degree(s), 6)).toBe(true)
    expect(() => readCif(cif(''))).toThrow(/symmetry/)
  })
  it('says what is wrong with a bad file', () => {
    expect(() => readAny('a.pdf', '')).toThrow(/CIF, XYZ/); expect(() => readXyz('3\n\nC 0 0 0')).toThrow(/stops early/); expect(() => readXyz('1\n\nQq 0 0 0')).toThrow(/element/); expect(() => readXyz('1\n\nC 0 zero 0')).toThrow(/number/); expect(() => readCif('data_x')).toThrow()
  })
  it('keeps odd cells intact', () => { const c: Cell = [[3, 0, 0], [1, 4, 0], [0.5, -0.7, 5]]; same(make([['Si', [0, 0, 0]], ['O', [1.2, 1, 0.3]]], c), readCif(writeCif(make([['Si', [0, 0, 0]], ['O', [1.2, 1, 0.3]]], c)))) })
})
