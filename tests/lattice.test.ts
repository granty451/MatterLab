import { describe, expect, it } from 'vitest'
import { block, CELLS, type CellId } from '../src/lattice/cells'
import { Frame } from '../src/lattice/frame'
import { amount, solid } from '../src/lattice/shape'
import { Press, stiffness, verdict, type Design, type Frozen } from '../src/lattice/squash'
import { thickest, tidy } from '../src/lattice/store'
import { extent, pieces, volume, watertight } from '../src/suit/shell'

const ids = Object.keys(CELLS) as CellId[], make = (cell: CellId, more: Partial<Design> = {}): Design => ({ cell, size: 12, n: 2, thick: 2, stuff: 'tpu', ...more })
const squash = (d: Design) => [...new Press(d).squash()].filter((f): f is Frozen => !!f)

describe('lattice', () => {
  it('bends a bar like the textbook', () => {
    const E = 1000, r = 1, L = 40, f = new Frame([[0, 0, 0], [L, 0, 0]], [{ a: 0, b: 1, r }], { E, nu: 0.3 }); f.hold.fill(1, 0, 3); f.hold.fill(1, 6, 9); f.hold[5] = 1; f.x[5] = 0.01; f.settle(1e-9)
    expect(f.g[5] / (3 * E * Math.PI / 4 * 0.01 / L ** 3)).toBeCloseTo(1, 2)
  })
  it('buckles a column where Euler said, within 3%', () => {
    const E = 1000, r = 1, L = 60, f = new Frame([[0, 0, 0], [0.02, 0, L / 2], [0, 0, L]], [{ a: 0, b: 1, r }, { a: 1, b: 2, r }], { E, nu: 0.3 }); f.hold.fill(1, 0, 3); f.hold.fill(1, 6, 9); f.hold[11] = f.hold[17] = 1
    f.x[8] = L * 0.995; expect(f.settle(1e-6)).toBe(true); expect(Math.abs(-f.g[8] / (Math.PI ** 2 * E * Math.PI / 4 / L ** 2) - 1)).toBeLessThan(0.03)
  })
  it('forces match the slope of the energy, bent and all', () => {
    const p = new Press(make('waist', { n: 2 })), f = p.frame, tall = p.tall, energy = (by: number) => { for (const i of p.top) f.x[3 * i + 2] = tall * (1 - by); f.settle(1e-7); return f.energy }
    const a = energy(0.05), b = energy(0.0502), force = p.to(0.0501).force; expect((b - a) / (0.0002 * tall) / force).toBeCloseTo(1, 2)
  })
  it.each(ids)('%s prints as one closed solid, flat top and bottom', id => {
    const p = new Press(make(id)), m = solid(p), { lo, size } = extent(m); expect([watertight(m), pieces(m).length]).toEqual([true, 1]); expect(volume(m) / amount(p)).toBeGreaterThan(0.9); expect(volume(m) / amount(p)).toBeLessThan(1.02)
    expect(size[0]).toBeCloseTo(p.tall + 2 * p.r, 0); expect(size[2]).toBeCloseTo(p.tall + p.r, 1); expect(m.points.filter(q => q[2] < lo[2] + 1e-6).length).toBeGreaterThan(20)
  })
  it('the shrinker pulls in and the cross bulges', () => { expect(new Press(make('waist')).to(0.05).waist).toBeLessThan(-0.1); expect(new Press(make('cross')).to(0.05).waist).toBeGreaterThan(0.1) })
  it('triangles are far stiffer than bending struts, and thicker is stiffer', () => { expect(stiffness(make('octet'))).toBeGreaterThan(5 * stiffness(make('cross'))); expect(stiffness(make('cross', { thick: 2.4 }))).toBeGreaterThan(1.5 * stiffness(make('cross'))) })
  it('comes out like the authors’ own sums for a printed octet (Ertek 2026: 145.9 MPa)', () => { const mpa = stiffness({ cell: 'octet', size: 8, n: 4, thick: 1.2, stuff: 'pla' }) / 33.2; expect(mpa).toBeGreaterThan(130); expect(mpa).toBeLessThan(180) })
  it('PLA stops at the first snap, TPU keeps going', () => {
    const pla = squash(make('octet', { stuff: 'pla' })).at(-1)!, tpu = squash(make('octet')).at(-1)!
    expect(pla.snaps).toBe(true); expect(Math.max(...pla.stress)).toBeCloseTo(1, 1); expect(tpu.snaps).toBeUndefined(); expect(tpu.by).toBeCloseTo(0.16)
  })
  it('neighbours share their struts', () => { const b = block('cube', 10, 2); expect([b.points.length, b.struts.length]).toEqual([27, 54]) })
  it('compares a real test fairly', () => {
    const curve: [number, number][] = [[0, 0], [1, 10], [2, 18]]
    expect(verdict(curve, [[0.2, 1], [0.6, 3], [1, 5], [9, 99]])).toEqual({ ratio: expect.closeTo(0.5), used: 3 }); expect(verdict(curve, [[0.3, 0], [1, 7]])!.ratio).toBeCloseTo(1); expect(verdict(curve, [[1, 5]])).toBeNull(); expect(verdict(curve, [[1, 5], [1, 6]])).toBeNull()
  })
  it('survives a damaged save', () => {
    expect(tidy(null)).toMatchObject({ design: { cell: 'waist' }, locked: null, tests: [] })
    const t = tidy({ design: { cell: 'toString', size: 8, thick: 99, n: 2.6, stuff: 'gold' }, locked: { day: 'x', curve: [[0, 0], [1, 'a']] }, tests: [[1, 2]] }); expect(t).toEqual({ design: { cell: 'waist', size: 8, thick: thickest(8), n: 3, stuff: 'tpu' }, locked: null, tests: [] })
  })
})
