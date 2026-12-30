import { describe, expect, it, vi } from 'vitest'
import { lattice, particle, repeatCell } from '../src/core/builders'
import { METALS, metal, type Force } from '../src/sim/models'
import { findPairs } from '../src/sim/pairs'
import { Sim } from '../src/sim/sim'
import { alloy } from '../src/play/alloy'
import { World, type Texture } from '../src/play/world'

vi.setConfig({ testTimeout: 60_000 })
const dice = (seed = 7) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
/** Energy and forces for atoms with no box round them. */
const run = (els: string[], x: Float64Array, force: Force = alloy(els, new Uint8Array(els.length))) => { const f = new Float64Array(x.length), e = force.run(x, null, findPairs(x, null, [false, false, false], force.reach, true), f, new Float64Array(3)); return { e, f } }
const ball = (el: string, size = 13) => { const r = dice(), s = particle(lattice('fcc', [el], METALS[el][1]), 'ball', size); return Float64Array.from(s.atoms.flatMap(a => a.p.map(v => v + 0.3 * (r() - 0.5)))) }
const play = (w: World, seconds: number, each?: (t: number) => void) => { for (let i = 0; i < seconds * 60; i++) { each?.(i / 60); w.fly(1 / 60); if (i % 4 === 0) w.settleIn(); for (let k = 0; k < 4; k++) w.step() } }
const sound = (w: World) => expect(w.sim.x.every(Number.isFinite)).toBe(true)

describe('the pull between metals', () => {
  it('is the simulator\'s own formula when there is only one metal', () => {
    for (const el of Object.keys(METALS)) { const x = ball(el), els = Array(x.length / 3).fill(el), a = run(els, x), b = run(els, x, metal(el, els.length)); expect(a.e / els.length).toBeCloseTo(b.e / els.length, 4); a.f.forEach((v, i) => expect(v).toBeCloseTo(b.f[i], 3)) }
  })
  it('matches the slope of the energy for a mix', () => {
    const x = ball('Ag'), r = dice(3), els = Array.from({ length: x.length / 3 }, () => ['Ag', 'Au', 'Ni'][Math.floor(r() * 3)]), { f } = run(els, x), h = 0.01
    for (let k = 0; k < 60; k++) { const o = x[k]; x[k] = o + h; const a = run(els, x).e; x[k] = o - h; const b = run(els, x).e; x[k] = o; expect(f[k]).toBeCloseTo((b - a) / (2 * h), 2) }
  })
  it('gives the published energy of mixing', () => { // Çağın and others, arXiv cond-mat/9709114, tables XVI and XVII: half and half at 300 K, J/mol.
    const energy = (els: [string, string], a: number) => {
      const s = repeatCell(lattice('fcc', ['Ag'], a), [4, 4, 4]), r = dice(5), order = s.atoms.map((_, i) => i).sort(() => r() - 0.5), mix = { ...s, atoms: s.atoms.map((o, i) => ({ ...o, el: els[order[i] % 2] })) }, force = alloy(mix.atoms.map(o => o.el), new Uint8Array(mix.atoms.length))
      const q = new Sim(mix, { name: '', paper: '', doi: '', good: '', bad: '', forces: [force], dt: 2, group: new Int32Array(mix.atoms.length), groups: 1, tear: null }), g = q.settleBox([0, 1, 2], 0.01); while (!g.next().done); return q.e / q.n
    }
    for (const [p, q, want] of [['Ag', 'Au', -2710], ['Cu', 'Ni', -411]] as const) { const got = (energy([p, q], (METALS[p][1] + METALS[q][1]) / 2) - (energy([p, p], METALS[p][1]) + energy([q, q], METALS[q][1])) / 2) * 96485; expect(Math.abs(got / want - 1)).toBeLessThan(0.2) }
  })
})
describe('playing', () => {
  it('leaves an untouched surface alone, whatever its texture', () => { for (const t of ['flat', 'bumps', 'grooves', 'rough'] as Texture[]) { const w = new World('Ag', 'Au', t, dice()), n = w.id.length; play(w, 2); expect(w.id.length).toBe(n); expect(w.covered).toBe(0); sound(w) } })
  it('sprayed atoms land and stick', () => { const w = new World('Ag', 'Au', 'flat', dice()); play(w, 4, t => { if (t < 3) w.spray(0, 0) }); const n = w.coat.filter(Boolean).length; expect(n).toBeGreaterThan(30); expect(w.covered).toBeGreaterThan(0.08); sound(w) })
  it('a dragged atom follows the finger and stays where it is put', () => {
    const w = new World('Ag', 'Au', 'flat', dice()); w.add(0, 0); play(w, 2); const id = w.id.at(-1)!, a = w.spot(w.index(id)); w.pulls = [{ id, to: [a[0], a[1], a[2]], flat: true }]
    play(w, 3, t => { w.pulls[0].to[0] = a[0] + Math.min(9, 5 * t) }); w.release([id]); play(w, 1); const b = w.spot(w.index(id)); expect(b[0] - a[0]).toBeGreaterThan(6); expect(Math.abs(b[2] - a[2])).toBeLessThan(0.6)
  })
  it('bots cover the whole surface', () => { for (const [s, c, t] of [['Ag', 'Au', 'flat'], ['Cu', 'Pt', 'bumps'], ['Ag', 'Au', 'grooves']] as const) { const w = new World(s, c, t, dice()); w.crew(16); w.coverAll(); let sec = 0; while (w.all && sec < 90) { play(w, 2); sec += 2 } expect(w.covered).toBeGreaterThan(0.9); sound(w) } })
  it('bots draw a line, then take it away again', () => {
    const w = new World('Ag', 'Au', 'flat', dice()); w.crew(8); w.command('draw'); for (let x = -9; x <= 9; x += 0.5) w.point(x, 0, x === -9); const asked = w.busy; play(w, 12); const n = w.coat.filter(Boolean).length; expect(asked).toBeGreaterThan(5); expect(n).toBe(asked); expect(w.busy).toBe(0)
    w.id.forEach((_, i) => { if (w.coat[i]) expect(Math.abs(w.spot(i)[1])).toBeLessThan(3) })
    w.command('remove'); for (let x = -9; x <= 9; x += 0.5) w.point(x, 0); play(w, 20); expect(w.coat.filter(Boolean).length).toBeLessThan(n / 2); sound(w)
  })
})
