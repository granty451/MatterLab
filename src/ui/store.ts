import { create } from 'zustand'
import { fromRecipe, readProject, writeProject, type Doc, type Recipe } from '../core/recipes'
import { empty, findBonds, geometryChecks, type Bond, type Check, type Structure } from '../core/structure'

export type Tool = 'select' | 'add' | 'bond' | 'measure' | 'watch'
export type Level = 1 | 2 | 3
export interface Look { style: 'ball' | 'stick' | 'fill'; cell: boolean; spin: boolean }
interface Step { label: string; doc: Doc }

const cache = new WeakMap<Structure, Bond[]>(), checkCache = new WeakMap<Structure, Check[]>()
export const bondsOf = (s: Structure) => { let b = cache.get(s); if (!b) cache.set(s, b = findBonds(s)); return b }
export const checksOf = (s: Structure) => { let c = checkCache.get(s); if (!c) checkCache.set(s, c = geometryChecks(s, bondsOf(s))); return c }

const KEEP = 100, SAVE = 'matterlab.bench', PREFS = 'matterlab.prefs', TOURED = 'matterlab.toured'
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private window or full: the bench still works */ } }

interface State {
  steps: Step[]; at: number; preview: Structure | null
  selection: Set<number>; measure: number[]; tool: Tool; el: string; level: Level; look: Look
  theme: 'auto' | 'light' | 'dark'; toast: { text: string; bad?: boolean } | null; fit: number
  guide: number | null; tour: number | null; seenSource: boolean; seenLabel: boolean; welcome: boolean; speed: string | null
  set: (p: Partial<State>) => void
  load: (d: Doc, label?: string) => void
  make: (r: Recipe) => void
  edit: (label: string, s: Structure, selection?: Iterable<number>, how?: string) => void
  rename: (name: string) => void
  jump: (to: number) => void
  say: (text: string, bad?: boolean) => void
}
export const blank = (): Doc => ({ name: 'New bench', s: empty(), start: 'idea', how: 'Built by hand.', edited: true })

function restore(): { doc: Doc; welcome: boolean } {
  const saved = read(SAVE)
  if (saved) try { const doc = readProject(saved); if (doc.s.atoms.length) return { doc, welcome: false } } catch { /* start fresh */ }
  return { doc: fromRecipe({ t: 'nested', n: 6, m: 3, walls: 3, length: 34 }), welcome: true }
}
const first = restore(), prefs = (() => { try { return JSON.parse(read(PREFS) ?? '{}') } catch { return {} } })()
let timer: ReturnType<typeof setTimeout> | undefined, saver: ReturnType<typeof setTimeout> | undefined

export const useBench = create<State>((set, get) => ({
  steps: [{ label: 'Opened', doc: first.doc }], at: 0, preview: null,
  selection: new Set(), measure: [], tool: 'select', el: 'C', level: [1, 2, 3].includes(prefs.level) ? prefs.level : 1, look: { style: 'ball', cell: true, spin: first.welcome },
  theme: ['light', 'dark'].includes(prefs.theme) ? prefs.theme : 'auto', toast: null, fit: 0, guide: null, tour: first.welcome && !read(TOURED) && !globalThis.location?.hash.startsWith('#b=') ? 0 : null, seenSource: false, seenLabel: false, welcome: first.welcome, speed: null,
  set: p => set(p),
  load: (doc, label) => set(st => ({ steps: [...st.steps.slice(0, st.at + 1), { label: label ?? doc.name, doc }].slice(-KEEP), at: Math.min(st.at + 1, KEEP - 1), selection: new Set(), measure: [], preview: null, fit: st.fit + 1, welcome: false, tour: null, look: { ...st.look, spin: false } })),
  make: r => { try { get().load(fromRecipe(r)) } catch (e) { get().say((e as Error).message, true) } },
  edit: (label, s, selection, how) => set(st => {
    const doc: Doc = { ...st.steps[st.at].doc, s, edited: true, recipe: undefined, ...(how && { how: how.slice(0, 400) }) }, ids = new Set(s.atoms.map(a => a.id))
    return { steps: [...st.steps.slice(0, st.at + 1), { label, doc }].slice(-KEEP), at: Math.min(st.at + 1, KEEP - 1), preview: null, selection: new Set([...(selection ?? st.selection)].filter(i => ids.has(i))), measure: st.measure.filter(i => ids.has(i)), welcome: false, look: { ...st.look, spin: false } }
  }),
  rename: name => set(st => ({ steps: st.steps.map((x, i) => i === st.at ? { ...x, doc: { ...x.doc, name } } : x) })),
  jump: to => set(st => {
    const at = Math.max(0, Math.min(st.steps.length - 1, to)), ids = new Set(st.steps[at].doc.s.atoms.map(a => a.id))
    return { at, preview: null, selection: new Set([...st.selection].filter(i => ids.has(i))), measure: st.measure.filter(i => ids.has(i)) }
  }),
  say: (text, bad) => { clearTimeout(timer); set({ toast: { text, bad } }); timer = setTimeout(() => set({ toast: null }), bad ? 7000 : 3500) },
}))
export const useDoc = () => useBench(s => s.steps[s.at].doc)

useBench.subscribe((s, p) => {
  if (s.level !== p.level || s.theme !== p.theme) write(PREFS, JSON.stringify({ level: s.level, theme: s.theme }))
  if (p.tour !== null && s.tour === null) write(TOURED, '1')
  if (s.steps[s.at] === p.steps[p.at] || s.welcome) return
  clearTimeout(saver)
  saver = setTimeout(() => { const st = useBench.getState(), d = st.steps[st.at].doc; if (d.s.atoms.length < 20_000) write(SAVE, writeProject(d, []))
    // shortcut: browser storage is small, so big models aren't autosaved. Move this to a file if people lose work.
    else if (d.edited && !p.steps[p.at].doc.edited) st.say('This model is too big to save by itself. Use File, Save project.', true) }, 600)
})
