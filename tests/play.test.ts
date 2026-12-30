import { describe, expect, it, vi } from 'vitest'
import { lattice, particle, repeatCell } from '../src/core/builders'
import { METALS, metal, type Force } from '../src/sim/models'
import { findPairs } from '../src/sim/pairs'
import { Sim } from '../src/sim/sim'
import { alloy } from '../src/play/alloy'
import { letters, stamp } from '../src/play/ink'
import { layOut, READY, tidyProgram } from '../src/play/program'
import { tidyBegin } from '../src/play/store'
import { STAND, World, type Texture } from '../src/play/world'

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
  it('sprayed atoms land and stick', () => { const w = new World('Ag', 'Au', 'flat', dice()); play(w, 4, t => { if (t < 3) w.spray(0, 0) }); const n = w.coat.filter(Boolean).length; expect(n).toBeGreaterThan(30); expect(w.covered).toBeGreaterThan(0.03); sound(w) })
  it('a dragged atom keeps up with the finger and stays where it is put', () => {
    const w = new World('Ag', 'Au', 'flat', dice()); w.add(0, 0); play(w, 2); const from = w.grab([w.id.at(-1)!]), [id, a] = [...from][0]
    play(w, 1.5, t => w.haul(from, [Math.min(14, 14 * t), 0, 0], false)); expect(w.spot(w.index(id))[0] - a[0]).toBeGreaterThan(13); w.release([id]); play(w, 1); const b = w.spot(w.index(id)); expect(b[0] - a[0]).toBeGreaterThan(11.5); expect(Math.abs(b[2] - a[2])).toBeLessThan(0.6)
  })
  it('sliding digs a buried atom out and takes it along', () => { for (const s of ['Ag', 'Pt', 'Ni']) {
    const w = new World(s, 'Au', 'flat', dice()), i = w.top(0, 0, w.d, true), from = w.grab([w.id[i]]), [id, a] = [...from][0]; play(w, 2, t => w.haul(from, [Math.min(12, 12 * t), 0, 0], false)); w.release([id]); play(w, 1); const b = w.spot(w.index(id)); expect(b[0] - a[0]).toBeGreaterThan(9.5); expect(b[2]).toBeGreaterThan(1); sound(w)
  } })
  it('nothing is left hanging in the air', () => {
    const w = new World('Ag', 'Au', 'flat', dice()); w.crew(4); play(w, 5, t => { if (t < 3) w.spray(0, 0) }); const clump = w.id.filter((_, i) => w.coat[i]), from = w.grab(clump); expect(clump.length).toBeGreaterThan(20)
    play(w, 2, t => w.haul(from, [0, 0, Math.min(18, 12 * t)], true)); expect(w.spot(w.index(clump[0]))[2]).toBeGreaterThan(12); const high = () => Math.max(...w.id.map((_, i) => w.spot(i)[2])), was = high(); w.release(clump); play(w, 3); expect(w.loose.every(q => q === 0)).toBe(true); expect(high()).toBeLessThan(was - 8); sound(w)
  })
  it('bots with nothing to do stand on the stage, and followers stand on the metal', () => {
    const w = new World('Cu', 'Au', 'bumps', dice()); w.crew(30); const up = () => w.bots.map(b => b.p[2] - w.ground(b.p[0], b.p[1])); w.rest = true; play(w, 1); up().forEach(h => expect(Math.abs(h - STAND)).toBeLessThan(0.3)); expect(w.bots.every(b => w.ground(b.p[0], b.p[1]) === w.floor)).toBe(true)
    w.rest = false; w.point(0, 0); play(w, 4); up().forEach(h => expect(Math.abs(h - STAND)).toBeLessThan(0.9)); expect(w.bots.every(b => w.ground(b.p[0], b.p[1]) > 0)).toBe(true)
  })
  it('bots cover the whole surface', () => { for (const [s, c, t] of [['Ag', 'Au', 'flat'], ['Cu', 'Pt', 'bumps'], ['Ag', 'Au', 'grooves']] as const) { const w = new World(s, c, t, dice()); w.crew(16); w.coverAll(); let sec = 0; while (w.all && sec < 90) { play(w, 2); sec += 2 } expect(w.covered).toBeGreaterThan(0.9); sound(w) } })
  it('bots draw a line, undo it, and dig', () => {
    const w = new World('Ag', 'Au', 'flat', dice()); w.crew(12); w.command('draw'); for (let x = -9; x <= 9; x += 0.5) w.point(x, 0, x === -9); const asked = w.busy; play(w, 9); expect(asked).toBeGreaterThan(5); expect(w.coat.filter(Boolean).length).toBe(asked); expect(w.busy).toBe(0)
    w.id.forEach((_, i) => { if (w.coat[i]) expect(Math.abs(w.spot(i)[1])).toBeLessThan(3) }); w.undo(); expect(w.busy).toBe(asked); play(w, 12); expect(w.busy).toBe(0); expect(w.coat.filter(Boolean).length).toBe(0)
    const n = w.id.length; w.command('remove'); for (let x = -9; x <= 9; x += 0.5) w.point(x, 0); play(w, 12); expect(w.id.length).toBeLessThan(n - 5); sound(w)
  })
  it('a shaky line has no gaps and no doubled corners', () => {
    const w = new World('Ag', 'Au', 'flat', dice()), r = dice(9); w.command('draw'); for (let x = -24; x <= 24; x += 5) w.point(x, 0.4 * x + 2 * (r() - 0.5), x === -24); const l = w.strokes[0].map(s => [Math.floor(s / w.deep), s % w.deep])
    for (let k = 1; k < l.length; k++) expect(Math.max(Math.abs(l[k][0] - l[k - 1][0]), Math.abs(l[k][1] - l[k - 1][1]))).toBe(1); for (let k = 2; k < l.length; k++) expect(l[k][0] !== l[k - 2][0] || Math.abs(l[k][1] - l[k - 2][1]) !== 1).toBe(true); expect(w.jobs.length).toBe(l.length)
  })
  it('bots write a word in the metal it was asked for in', () => {
    const w = new World('Ag', 'Au', 'flat', dice()); w.crew(16); expect(w.write('Sé!')).toBe(true); const n = w.jobs.length; w.paint = 'Cu'; let sec = 0; while (w.busy && sec < 40) { play(w, 1); sec++ } play(w, 1); expect(sec).toBeLessThan(25); expect(w.id.filter((_, i) => w.coat[i] && w.el[i] === 'Au').length).toBe(n); expect(w.write('This is far too long to fit on here, sorry about that')).toBe(false)
  })
  it('lays out letters and stamps', () => {
    expect(letters('', 20, 10)).toBeNull(); expect(letters('HI', 20, 4)).toBeNull(); expect(letters('i', 5, 5)).toEqual([[2, 4], [2, 3], [2, 2], [2, 1], [2, 0]]); const two = letters('AB CD', 8, 14)!; expect(Math.max(...two.map(d => d[1])) - Math.min(...two.map(d => d[1]))).toBe(10); for (const [x, y] of two) { expect(x >= 0 && x < 8 && y >= 0 && y < 14).toBe(true) }
    for (const n of ['heart', 'star', 'smile', 'bot'] as const) { const s = stamp(n), x = s.map(d => d[0]); expect(Math.abs(Math.max(...x) + Math.min(...x))).toBeLessThan(2) }
  })
})
describe('orders', () => {
  const order = (name: string, w: World) => w.run(READY.find(r => r.name === name)!.rules(w.surface, w.half)), until = (w: World, most: number, over: () => boolean) => { let t = 0; while (t < most && !over()) { play(w, 1); t++ } return t }
  const start = (surface = 'Ag', texture: Texture = 'flat', seed = 7) => { const w = new World(surface, 'Au', texture, dice(seed)); w.crew(12); w.command('program'); return w }
  const whole = (w: World) => w.built.all === w.slots.size && w.built.done === w.built.all
  it('bots build a wall and a fort from the tray, and mend them', () => { for (const [name, s] of [['Wall', 'Ag'], ['Fort', 'Ag'], ['Wall', 'Pt']]) {
    const w = start(s); order(name, w); until(w, 90, () => w.built.all > 0 && whole(w)); expect(w.built.done).toBeGreaterThan(0.95 * w.slots.size); sound(w)
    if (name === 'Wall' && s === 'Ag') { const i = w.top(0, 0), id = w.id[i], from = w.grab([id]); play(w, 1.5, t => w.haul(from, [0, Math.min(14, 14 * t), 0], false)); w.release([id]); play(w, 0.5); until(w, 20, () => whole(w)); expect(whole(w)).toBe(true) }
  } })
  it('bots sort two metals into two heaps', () => { for (const s of ['Ag', 'Pt']) {
    const w = start(s); order('Sort', w); w.scatter(); until(w, 90, () => w.built.all > 0 && whole(w)); expect(w.built.done).toBeGreaterThan(0.9 * w.slots.size)
    for (const q of w.slots.values()) if (q.state === 'done') { const i = w.top(q.p[0], q.p[1]); expect(w.el[i]).toBe(q.el) } sound(w)
  } })
  it('bots clear everything off the surface', () => { for (const t of ['flat', 'bumps'] as Texture[]) { const w = start('Ag', t); w.scatter(); play(w, 2); order('Clear up', w); until(w, 120, () => !w.id.some((_, i) => w.spot(i)[2] > 1.2)); expect(w.id.filter((_, i) => w.spot(i)[2] > 1.2).length).toBe(0); sound(w) } })
  it('clears the ground before building on bumps', () => { const w = start('Ag', 'bumps'); order('Fort', w); until(w, 150, () => w.built.all > 0 && whole(w)); expect(w.built.done).toBeGreaterThan(0.9 * w.slots.size); sound(w) })
  it('makes sense of any list of orders, and keeps every build on the metal', () => {
    for (const bad of [null, 'x', {}, [null, 3, { make: 'moon', el: 'Au' }, { make: 'wall', el: 'constructor' }]]) expect(tidyProgram(bad)).toEqual([])
    expect(tidyProgram([{ make: 'wall', el: 'Au', x: 1e9, y: NaN, big: 9, junk: 1 }])).toEqual([{ el: 'Au', from: 'tray', make: 'wall', x: 60, y: 0, turn: false, big: 2 }]); expect(tidyProgram(Array(50).fill({ make: 'tray', el: 'any' })).length).toBe(6)
    for (const t of ['flat', 'bumps'] as Texture[]) for (const surface of ['Ag', 'Cu']) { const w = new World(surface, 'Au', t, dice()); for (const make of ['wall', 'tower', 'ring', 'patch']) for (const big of [1, 2, 3]) for (const turn of [true, false]) for (const at of [-60, 0, 60]) { const s = [...layOut(tidyProgram([{ make, el: 'Au', x: at, y: -at, big, turn }]), w).values()]; expect(s.length).toBeGreaterThan(5); for (const q of s) { expect(w.inside(q.p[0], q.p[1])).toBe(true); expect(q.on.length).toBe(q.p[2] > 3 ? 4 : 0) } } }
  })
})

describe('sending a drawing', () => {
  it('reads out what is drawn, half done or finished, and the bots build it again', () => {
    const w = new World('Ag', 'Au', 'flat', dice()); w.crew(12); expect(w.write('Hi')).toBe(true); play(w, 4); w.paint = 'Cu'; w.pen = 'heart'; w.command('draw'); w.point(9, -6, true); const sent = tidyBegin(JSON.parse(JSON.stringify({ surface: 'Ag', drawing: w.drawing }))); expect(Object.keys(sent.drawing).sort()).toEqual(['Au', 'Cu'])
    const v = new World(sent.surface, sent.paint, sent.texture, dice(3)), flat = (d: Record<string, number[]>) => Object.entries(d).flatMap(([el, l]) => l.map(s => el + s)).sort(); v.crew(sent.crew); v.lay(sent.drawing); expect(flat(v.drawing)).toEqual(flat(sent.drawing)); for (let i = 0; i < 25; i++) { play(v, 1); expect(flat(v.drawing).length, `after ${i} s`).toBeGreaterThan(0.95 * flat(sent.drawing).length) } sound(v); expect(v.coat.filter(Boolean).length).toBeGreaterThan(0.9 * flat(sent.drawing).length)
  })
  it('drops nonsense from a stranger', () => {
    const b = tidyBegin({ surface: 'constructor', paint: 7, texture: 'x', kelvin: 1e9, crew: -4, drawing: { Au: ['length', 1.5, -1, 99999, null, 3], Xx: [1] }, rules: [{ make: 'moon' }] }); expect(b).toEqual({ surface: 'Ag', paint: 'Au', texture: 'flat', kelvin: 2000, crew: 1, rules: [], drawing: { Au: [-1, 99999, 3] } }); const w = new World(b.surface, b.paint, b.texture, dice()); w.lay(b.drawing); expect(w.jobs.map(j => j.site)).toEqual([3])
  })
})
