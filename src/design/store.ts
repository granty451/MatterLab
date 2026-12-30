import { create } from 'zustand'
import { PRINTERS, type PrinterId } from '../suit/print'
import { useBench } from '../ui/store'
import { fetchModels, models, sweep } from './models'
import { FULL, tidy, type Shape } from './shapes'

const SAVE = 'matterlab.design', DEEP = 100
interface State {
  /** A 3D file waiting to come in, or a design from a link. */
  incoming: File | { shapes?: unknown; models?: unknown } | null
  /** Nobody has designed anything here yet, so there's a ready-made one to look at first. */
  fresh: boolean
  open: boolean; shapes: Shape[]; chosen: number | null; past: Shape[][]; next: Shape[][]; printer: PrinterId
  /** Changes the design as one undo step. Changes in a row with the same tag count as one, so a drag is one step. */
  edit: (f: (s: Shape[]) => Shape[], tag?: string) => void
  change: (id: number, p: Partial<Shape> | ((s: Shape) => Shape), tag?: string) => void
  add: (s: Shape[]) => void; remove: () => void; undo: () => void; redo: () => void; choose: (id: number | null) => void
}
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE) ?? 'null') } catch { return null } })()
const first = tidy(saved); let last: string | undefined

export const useDesign = create<State>((set, get) => ({
  incoming: null, open: false, chosen: null, past: [], next: [], printer: Object.hasOwn(PRINTERS, saved?.printer) ? saved.printer : 'common',
  shapes: first, fresh: !saved,
  edit: (f, tag) => { const { shapes, past } = get(), now = f(shapes); if (now === shapes) return; set({ shapes: now, next: [], ...(tag && tag === last ? {} : { past: [...past, shapes].slice(-DEEP) }) }); last = tag },
  change: (id, p, tag) => get().edit(l => l.map(s => s.id !== id ? s : typeof p === 'function' ? p(s) : { ...s, ...p }), tag && `${tag} ${id}`),
  add: s => {
    if (get().shapes.length + s.length > FULL) return useBench.getState().say(`That's the most it can hold, ${FULL} shapes.`, true)
    let id = Math.max(0, ...get().shapes.map(x => x.id)); const fresh = s.map(x => ({ ...x, id: ++id })); get().edit(l => [...l, ...fresh]); set({ chosen: fresh.length === 1 ? id : null })
  },
  remove: () => { const { chosen, edit } = get(); if (chosen === null) return; edit(l => l.filter(s => s.id !== chosen)); set({ chosen: null }) },
  undo: () => { const { past, shapes, next } = get(); if (past.length) { last = undefined; set({ shapes: past.at(-1)!, past: past.slice(0, -1), next: [shapes, ...next], chosen: null }) } },
  redo: () => { const { past, shapes, next } = get(); if (next.length) { last = undefined; set({ shapes: next[0], past: [...past, shapes], next: next.slice(1), chosen: null }) } },
  choose: id => { last = undefined; set({ chosen: id }) },
}))
/** Ends a drag, so the next one is its own undo step. */
export const settle = () => { last = undefined }
export const modelKeys = (l: Shape[]) => l.flatMap(s => s.model ?? [])
/** Gets your own builds back from this device before anything is drawn. */
export async function ready() {
  const { shapes, past, next } = useDesign.getState(), all = [shapes, ...past, ...next]; await fetchModels(modelKeys(all.flat()))
  const here = (l: Shape[]) => l.every(s => !s.model || models.has(s.model)) ? l : l.filter(s => !s.model || models.has(s.model)), left = here(shapes)
  if (left !== shapes) { useDesign.setState({ shapes: left, past: past.map(here), next: next.map(here) }); useBench.getState().say("A build you brought in wasn't kept on this device. Bring the file in again.", true) }
  // Reads it fresh, because another window may have saved since this one opened.
  if (!wait) try { void sweep(localStorage.getItem(SAVE) ?? '') } catch { /* no storage, so nothing to tidy */ }
}
/** Stops the bench turning behind, so the phone only has one thing to draw. */
export const openDesign = () => { const b = useBench.getState(); b.set({ look: { ...b.look, spin: false } }); useDesign.setState({ open: true }) }

let wait: ReturnType<typeof setTimeout> | undefined
const keep = () => { clearTimeout(wait); wait = undefined; const { shapes, printer } = useDesign.getState(); try { localStorage.setItem(SAVE, JSON.stringify({ shapes, printer })) } catch { /* private window or full: the design still works */ } }
useDesign.subscribe((s, p) => { if (s.shapes !== p.shapes || s.printer !== p.printer) { clearTimeout(wait); wait = setTimeout(keep, 300) } })
if (typeof addEventListener === 'function') addEventListener('pagehide', () => { if (wait) keep() })
// Opening a file or building something else goes back to the atoms.
useBench.subscribe((s, p) => { if (s.steps !== p.steps && useDesign.getState().open) useDesign.setState({ open: false }) })
/** Opens the design screen with a 3D file made somewhere else. */
export const bringIn = (f: File) => { if (!useDesign.getState().open) openDesign(); useDesign.setState({ incoming: f }) }
