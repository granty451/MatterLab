import { describe, expect, it, vi } from 'vitest'
import * as B from '../src/core/builders'
import { CARDS, fromRecipe } from '../src/core/recipes'
import { findBonds, make, type Structure, type V3 } from '../src/core/structure'
import { METALS, pick, strong, type Model } from '../src/sim/models'
import { actions, Sim, start, between, type Frame, type Action, type Now } from '../src/sim/sim'

vi.setConfig({ testTimeout: 40_000 })
const dice = (seed = 7) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
const cr = (id: string, r: V3 = [1, 1, 1]) => fromRecipe({ t: 'card', id, repeat: r }).s
const shake = (s: Structure, by: number) => { const r = dice(); return { ...s, atoms: s.atoms.map(a => ({ ...a, p: a.p.map(v => v + by * (r() - 0.5)) as V3 })) } }
const model = (s: Structure) => { const m = pick(s); if (typeof m === 'string') throw new Error(m); return m as Model }
const sim = (s: Structure) => new Sim(s, model(s), dice())
const all = <T, R>(g: Generator<T, R>) => { let r = g.next(); while (!r.done) r = g.next(); return r.value }
const CASES: [string, Structure][] = [['graphene', shake(B.graphene(2, 2), 0.2)], ['diamond', shake(cr('diamond'), 0.2)], ['silicon', shake(cr('silicon'), 0.3)], ['silicon carbide', shake(cr('sic'), 0.2)], ['copper', shake(cr('copper', [2, 2, 2]), 0.3)], ['gold ball', shake(B.particle(cr('gold'), 'ball', 14), 0.3)], ['nested tubes', shake(B.nested(5, 2, 2, 8), 0.1)], ['boron nitride sheet', shake(sheetBN(), 0.15)]]
/** A honeycomb with every other atom swapped. */
function sheetBN(): Structure { const s = B.graphene(2, 2), kind = new Map([[0, 'B']]); for (const b of [...findBonds(s), ...findBonds(s), ...findBonds(s), ...findBonds(s)]) { const a = kind.get(b.i), c = kind.get(b.j); if (a) kind.set(b.j, a === 'B' ? 'N' : 'B'); else if (c) kind.set(b.i, c === 'B' ? 'N' : 'B') } return { ...s, atoms: s.atoms.map((a, i) => ({ ...a, el: kind.get(i)! })) } }

describe('forces', () => {
  for (const [name, s] of CASES) it(`match the slope of the energy: ${name}`, () => {
    const q = sim(s), f = q.f.slice(), w = q.w.slice(), h = 1e-4
    for (let k = 0; k < Math.min(3 * q.n, 45); k++) { const x = q.x[k]; q.x[k] = x + h; const a = q.forces(); q.x[k] = x - h; const b = q.forces(); q.x[k] = x; expect(f[k]).toBeCloseTo((b - a) / (2 * h), 4) }
    for (let k = 0; k < 3; k++) { const at = (e: number) => { const c = sim(s); c.strain(k, e); return c.forces() }; expect(w[k]).toBeCloseTo((at(h) - at(-h)) / (2 * h), 2) }
    for (let k = 0; k < 3; k++) { let t = 0; for (let i = 0; i < q.n; i++) t += f[3 * i + k]; expect(t).toBeCloseTo(0, 6) }
  })
})
describe('breaking', () => {
  const hard = (s: Structure) => new Sim(s, strong(s) as Model, dice())
  it('uses the breaking formula for joined-up carbon only', () => { const name = (s: Structure) => (strong(s) as Model).snaps ?? false; expect([B.graphene(2, 2), B.tube(5, 5, 2), cr('diamond'), B.nested(5, 2, 2, 8), sheetBN(), cr('copper')].map(name)).toEqual([true, true, true, false, false, false]) })
  for (const [name, s, pull] of [['a sheet', shake(B.graphene(3, 2), 0.3), 0.4], ['a tube', shake(B.tube(5, 2, 1), 0.3), 0.35], ['diamond', shake(cr('diamond'), 0.5), 0.2], ['a ragged ball', shake(B.particle(cr('diamond'), 'ball', 10), 0.9), 0]] as const) it(`forces match the slope of the energy when bonds are breaking: ${name}`, () => {
    const q = hard(s); q.strain(s.pbc[0] || !s.cell ? 0 : 2, pull); q.forces(); const f = q.f.slice(), w = q.w.slice(), h = 1e-5, now = q.structure()
    for (let k = 0; k < Math.min(3 * q.n, 45); k++) { const x = q.x[k]; q.x[k] = x + h; const a = q.forces(); q.x[k] = x - h; const b = q.forces(); q.x[k] = x; expect(f[k]).toBeCloseTo((b - a) / (2 * h), 4) }
    for (let k = 0; k < 3; k++) { const at = (e: number) => { const c = new Sim(now, q.model); c.strain(k, e); return c.forces() }; expect(w[k]).toBeCloseTo((at(h) - at(-h)) / (2 * h), 3) }
  })
  // Liu, Ming and Li, Physical Review B 76, 064120 (2007): 110 GPa at 19.4% along the bonds, 121 GPa at 26.6% across them.
  for (const [k, gpa, strain] of [[1, 110, 0.194], [0, 121, 0.266]] as const) it(`graphene gives way close to where quantum calculations say, direction ${k}`, () => {
    const q = hard(B.graphene(2, 2)), side = 1 - k; all(q.settleBox([0, 1], 0.001)); const L = q.cell![k][k]; let top = 0, at = 0
    for (let e = 0.01; e < 0.35; e += 0.01) { q.strain(k, L * (1 + e) / q.cell![k][k] - 1); all(q.settleBox([side], 0.001)); const p = q.w[k] / (q.cell![0][0] * q.cell![1][1] * 3.34) * 160.21766; if (p > top) { top = p; at = e } }
    expect(top / gpa).toBeGreaterThan(0.83); expect(top / gpa).toBeLessThan(1.05); expect(Math.abs(at - strain)).toBeLessThan(0.025)
  })
  it('a stretched tube really snaps, and the snap can be watched', () => {
    const r = start(B.tube(6, 0, 4), 'stretch', 300, dice()); if (typeof r === 'string') throw new Error(r); let snaps = 0, last: Now | null = null; for (let n = r.next(); n; n = r.next()) { if (n.snap) snaps++; last = n }
    expect(last!.done).toMatch(/^It snapped/); expect(snaps).toBeGreaterThan(3); expect(snaps).toBeLessThan(200); expect(parseInt(last!.rows.find(x => x[0] === 'Bonds snapped')![1])).toBeGreaterThan(3)
  })
})
describe('motion', () => {
  it('keeps its energy when left alone', () => {
    for (const [name, s, dt] of [['sheet', B.graphene(4, 3), 0.5], ['copper', cr('copper', [3, 3, 3]), 2], ['tubes', B.nested(5, 2, 2, 12), 1]] as const) {
      const q = sim(s); all(q.settle(0.05)); const r = dice(3); for (let k = 0; k < 3 * q.n; k++) q.v[k] = Math.sqrt(600 * 8.617e-5 * 9.6485e-3 / q.m[(k / 3) | 0]) * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
      const e = q.e + q.kinetic(); for (let i = 0; i < 1500; i++) q.step(dt, null); expect([name, Math.abs(q.e + q.kinetic() - e) / q.n < 1e-3]).toEqual([name, true])
    }
  })
  it('holds the temperature it is asked for', () => {
    const q = sim(cr('copper', [3, 3, 3])); let t = 0; for (let i = 0; i < 3000; i++) { q.step(2, 500); if (i >= 1000) t += q.temperature() / 2000 } expect(Math.abs(t - 500)).toBeLessThan(25)
  })
})
describe('known answers', () => {
  const box = (id: string) => { const q = sim(cr(id)); all(q.settleBox([0, 1, 2], 0.002)); return { a: q.cell![0][0], e: q.e / q.n } }
  it('Tersoff gives the published cell size and energy', () => {
    for (const [id, a, e] of [['diamond', 3.566, -7.37], ['silicon', 5.432, -4.63], ['germanium', 5.657, -3.85]] as const) { const r = box(id); expect(Math.abs(r.a - a)).toBeLessThan(0.01); expect(Math.abs(r.e - e)).toBeLessThan(0.02) }
  })
  it('metals come out near their real size and grip', () => {
    // Energy to pull one atom out of the solid, eV, as tabulated by Kittel. The cutoff costs a few percent.
    const real: Record<string, number> = { Cu: 3.49, Ag: 2.95, Au: 3.81, Ni: 4.44, Pt: 5.84 }
    for (const el of Object.keys(METALS)) { const a = METALS[el][1], q = sim(make([[el, [0, 0, 0]], [el, [0, a / 2, a / 2]], [el, [a / 2, 0, a / 2]], [el, [a / 2, a / 2, 0]]], [[a, 0, 0], [0, a, 0], [0, 0, a]])); all(q.settleBox([0, 1, 2], 0.002)); expect([el, Math.abs(q.cell![0][0] / a - 1) < 0.01, Math.abs(-q.e / q.n / real[el] - 1) < 0.06]).toEqual([el, true, true]) }
  })
  it('two carbon layers rest about 3.4 Å apart', () => {
    const s = B.twisted(0, 40), q = sim(s); all(q.settle(0.01, 800)); const z = s.atoms.map((_, i) => q.x[3 * i + 2]), mid = (Math.min(...z) + Math.max(...z)) / 2, up = z.filter(v => v > mid), down = z.filter(v => v <= mid), m = (l: number[]) => l.reduce((a, b) => a + b) / l.length
    expect(Math.abs(m(up) - m(down) - 3.4)).toBeLessThan(0.1)
  })
})
const play = (s: Structure, a: Action, T = 300, most = 200_000) => { const r = start(s, a, T, dice()); if (typeof r === 'string') throw new Error(r); let last: Now | null = null; for (let i = 0; i < most; i++) { const n = r.next(); if (!n) break; last = n } return { run: r, last: last!, get: (k: string) => parseFloat(last!.rows.find(x => x[0].startsWith(k))![1].replace(/,/g, '')) } }
describe('the five actions', () => {
  it('graphene comes out about as stiff as it should, and never shows a break', () => { const p = play(B.graphene(3, 2), 'stretch'); expect(p.get('Stiffness')).toBeGreaterThan(850); expect(p.get('Stiffness')).toBeLessThan(1250); expect(p.last.done).toMatch(/real/) })
  it('stretching a tube and copper works', () => { const t = play(B.tube(6, 3, 1), 'stretch'); expect(t.get('Stiffness')).toBeGreaterThan(800); const c = play(cr('copper', [2, 2, 2]), 'stretch'); expect(c.get('Stiffness')).toBeGreaterThan(20); expect(c.last.done).toMatch(/real piece/) })
  it('settling lowers the energy and says so carefully', () => { const p = play(shake(B.tube(6, 3, 1), 0.2), 'settle'); expect(p.get('Energy given up')).toBeGreaterThan(0); expect(p.last.done).toMatch(/not that it would in real life/) })
  it('plays back the shapes the physics made', () => {
    const s = B.tube(6, 3, 1), r = start(s, 'stretch', 300, dice()); if (typeof r === 'string') throw new Error(r)
    const film: Frame[] = []; for (let n = r.next(); n; n = r.next()) if (n.done || (n.graph && n.graph.points.length > (film.at(-1)?.now.graph?.points.length ?? 0))) film.push(r.frame(n))
    expect(film[0].now.graph!.points.length).toBe(1); expect(film[0].now.rows[0][1]).toBe('0.00'); expect(film.at(-1)!.now.done).toBeTruthy()
    const end = between(s, film, 1e9), mid = between(s, film, 1.5); expect(end.s.atoms[5].p[2]).toBeCloseTo(r.sim.x[17], 4); expect(end.s.cell![2][2]).toBeCloseTo(r.sim.cell![2][2], 9)
    expect(mid.s.cell![2][2]).toBeCloseTo((film[1].cell![2][2] + film[2].cell![2][2]) / 2, 9)
  })
  it('twisting stores energy', () => { const p = play({ ...B.tube(6, 6, 12) }, 'twist', 300, 1500); expect(p.get('Energy stored')).toBeGreaterThan(0.5) })
  it('an inner tube springs back and keeps going', () => { const p = play(B.nested(5, 0, 2, 20), 'slide', 300, 9000); expect(p.get('Back and')).toBeGreaterThan(5); expect(Math.abs(p.get('Energy error'))).toBeLessThan(1) })
  it('hot gold wanders more than cold gold', () => { const s = B.particle(cr('gold'), 'ball', 14); expect(play(s, 'heat', 1500, 3000).get('Average')).toBeGreaterThan(3 * play(s, 'heat', 200, 3000).get('Average')) })
  it('says no, with a reason, when it has no model', () => {
    const why = (s: Structure) => pick(s) as string
    expect(why(B.ribbon('zigzag', 4, 3, true))).toMatch(/hydrogen/); expect(why(cr('salt'))).toMatch(/no quick model for Na, Cl/); expect(why(cr('graphite'))).toMatch(/Stacked/); expect(why(make([['Cu', [0, 0, 0]], ['Au', [2.6, 0, 0]]]))).toMatch(/mix/); expect(why(B.particle(cr('gold'), 'ball', 60))).toMatch(/up to/)
    expect(start(cr('copper'), 'slide', 300)).toMatch(/tubes inside tubes/); expect(start(B.particle(cr('gold'), 'ball', 14), 'stretch', 300)).toMatch(/repeats/)
  })
  it('never crashes on a library card', () => { for (const c of CARDS) { const s = fromRecipe({ t: 'card', id: c.id }).s, m = pick(s); if (typeof m !== 'string') { actions(s, m); const r = start(s, 'settle', 300); if (typeof r === 'string') throw new Error(r); for (let i = 0; i < 3; i++) r.next(); expect(Number.isFinite(r.sim.e)).toBe(true) } else expect(m.length).toBeGreaterThan(20) } })
})
