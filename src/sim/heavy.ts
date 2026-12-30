import type { Cell, Structure } from '../core/structure'
import type { EngineLink } from '../ui/files'
import { area, type Action, type Frame, type Now } from './sim'

/** What the simulator panel needs from a run, whichever engine does the maths. `next` gives undefined while there is nothing new yet, and null at the end. */
export interface Ride { next(): Now | null | undefined; frame(now: Now): Frame; glow(): Float32Array | null; set(kelvin: number): void; model: { name: string }; sim: { e: number; structure(): Structure }; failed?: string; pause?(on: boolean): void; stop?(): void }

export const HEAVY = {
  name: 'MACE-MPA-0', paper: 'Batatia and others, a foundation model for atomistic materials chemistry', doi: '10.48550/arXiv.2401.00096',
  good: 'solid materials made of almost any mix of elements. It learnt from millions of quantum calculations',
  bad: "It copies those calculations, faults included, and it can be well off for shapes unlike anything it learnt from. It misses the weak pull between layers, so don't trust it for stacked sheets or nested tubes. In our own checks, crystal sizes came within about 1% of measurements, but stiffness came out up to about a third too low."
}
const NOT = "The heavy engine can't do this one yet. Switch to the quick one."
export const heavyActions = (s: Structure): Record<Action, string | null> => ({ settle: null, heat: null, stretch: s.pbc.some(Boolean) ? null : 'Stretching needs something that repeats, such as a nanotube, a sheet or a crystal.', twist: NOT, slide: NOT })

let count = 0
export function startHeavy(link: EngineLink, s: Structure, act: Action, kelvin: number): Ride {
  const id = ++count, along = Math.max(0, s.pbc.indexOf(true)), send = (m: object) => { link.send(m).catch((e: Error) => { r.failed ??= e.message }) }
  let x = Float32Array.from(s.atoms.flatMap(a => a.p)), cell = s.cell, over = false
  const waiting: { now: Now; x?: number[]; cell?: Cell | null }[] = [{ now: { state: 'Waking the engine up', rows: [], graph: null } }]
  const off = link.hear(m => {
    if (m.id !== undefined && m.id !== null && m.id !== id) return // Left over from an earlier run.
    if (m.error) r.failed ??= m.error
    if (m.now) { if (act === 'heat') waiting.length = 0; waiting.push(m) } // Heating can go on for ever, so only the newest moment is kept.
  })
  const r: Ride = {
    model: HEAVY,
    next() { if (over) return null; const m = waiting.shift(); if (!m) return undefined; if (m.x) { x = Float32Array.from(m.x); cell = m.cell ?? null } if (m.now.done) { over = true; off() } return m.now },
    frame: now => ({ x: x.slice(), cell, now, glow: null }), glow: () => null, set: k => send({ kelvin: k }), pause: on => send({ pause: on }), stop() { off(); if (!over) send({ stop: true }); over = true },
    sim: { e: 0, structure: () => ({ ...s, cell, atoms: s.atoms.map((a, i) => ({ ...a, p: [x[3 * i], x[3 * i + 1], x[3 * i + 2]] })) }) }
  }
  send({ job: { id, act, kelvin, along, atoms: s.atoms.map(a => [a.el, ...a.p]), cell: s.cell, pbc: s.pbc, area: s.cell && s.pbc.some(Boolean) ? area(s, s.cell, along) : 1 } })
  return r
}
