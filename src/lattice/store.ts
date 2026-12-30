import { create } from 'zustand'
import { useBench } from '../ui/store'
import { CELLS, type CellId } from './cells'
import { STUFF, type Design, type StuffId } from './squash'

/** A prediction that's locked before the test, so it can't quietly change to match. Depths in millimetres, loads in kilograms. */
export interface Locked { design: Design; day: string; curve: [number, number][]; snaps: boolean; grams: number }
interface Kept { design: Design; locked: Locked | null; tests: [number, number][] }
interface State extends Kept { open: boolean; set: (p: Partial<State>) => void; change: (p: Partial<Design>) => void }
export const SIZE = [8, 20], REPEATS = [2, 4], THIN = 1.2, thickest = (size: number) => Math.round(size * 2) / 10

const START: Design = { cell: 'waist', size: 12, n: 3, thick: 2, stuff: 'tpu' }, SAVE = 'matterlab.lattice'
const num = (v: unknown, lo: number, hi: number, or: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or
export function tidyDesign(raw: any): Design {
  const j = raw && typeof raw === 'object' ? raw : {}, size = Math.round(num(j.size, SIZE[0], SIZE[1], START.size))
  return { cell: Object.hasOwn(CELLS, j.cell) ? j.cell as CellId : START.cell, stuff: Object.hasOwn(STUFF, j.stuff) ? j.stuff as StuffId : START.stuff, size, n: Math.round(num(j.n, REPEATS[0], REPEATS[1], START.n)), thick: num(j.thick, THIN, thickest(size), Math.min(START.thick, thickest(size))) }
}
const pairs = (raw: unknown): [number, number][] => Array.isArray(raw) ? raw.filter(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0)) as [number, number][] : []
/** Reads what was saved, and drops anything missing or odd. */
export function tidy(raw: unknown): Kept {
  const j = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>, l = j.locked, curve = pairs(l?.curve), locked = l && curve.length > 1 && typeof l.day === 'string' ? { design: tidyDesign(l.design), day: l.day.slice(0, 40), curve, snaps: !!l.snaps, grams: num(l.grams, 0, 1e5, 0) } : null
  return { design: tidyDesign(j.design), locked, tests: locked ? pairs(j.tests) : [] }
}
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE) ?? 'null') } catch { return null } })()
export const useLattice = create<State>((set, get) => ({ ...tidy(saved), open: false, set: p => set(p), change: p => set({ design: tidyDesign({ ...get().design, ...p }) }) }))
/** Stops the bench turning behind, so the phone only has one thing to draw. */
export const openLattice = () => { const b = useBench.getState(); b.set({ look: { ...b.look, spin: false } }); useLattice.setState({ open: true }) }
useLattice.subscribe(({ design, locked, tests }) => { try { localStorage.setItem(SAVE, JSON.stringify({ design, locked, tests })) } catch { /* private window or full: the lab still works */ } })
// Opening a file or building something else goes back to the atoms.
useBench.subscribe((s, p) => { if (s.steps !== p.steps && useLattice.getState().open) useLattice.setState({ open: false }) })
