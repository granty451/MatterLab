import { useEffect, useMemo, useRef } from 'react'
import { angle, dihedral, len, nextId, pairKey, sub, type Structure } from '../core/structure'
import { Scene } from './scene'
import { bondsOf, useBench, useDoc } from './store'

export const live: { scene: Scene | null } = { scene: null }
const plural = (n: number) => `${n} atom${n === 1 ? '' : 's'}`

export function useDark() {
  const theme = useBench(s => s.theme), forced = document.documentElement.dataset.theme
  const sys = matchMedia('(prefers-color-scheme: dark)').matches
  return theme === 'auto' ? forced ? forced === 'dark' : sys : theme === 'dark'
}
export function measured(s: Structure, ids: number[]): string | null {
  const p = ids.map(i => s.atoms.find(a => a.id === i)?.p); if (p.some(x => !x)) return null
  if (p.length === 2) return `${len(sub(p[0]!, p[1]!)).toFixed(3)} Å`
  if (p.length === 3) return `${angle(p[0]!, p[1]!, p[2]!).toFixed(1)}°`
  if (p.length === 4) return `${dihedral(p[0]!, p[1]!, p[2]!, p[3]!).toFixed(1)}° twist`
  return null
}

export function Bench({ dark }: { dark: boolean }) {
  const el = useRef<HTMLDivElement>(null), scene = useRef<Scene>(null)
  const doc = useDoc(), b = useBench(), s = b.preview ?? doc.s
  // While dragging in a big model, keep the old bonds until the atom is dropped.
  const bonds = useMemo(() => b.preview && b.preview.atoms.length > 3000 ? bondsOf(doc.s) : bondsOf(s), [s, doc, b.preview])

  useEffect(() => {
    let sc: Scene
    try {
      sc = scene.current = live.scene = new Scene(el.current!, {
        tap(id, more) {
          const st = useBench.getState(), d = st.steps[st.at].doc.s
          if (st.tool === 'watch') return
          if (st.tool === 'measure') { if (id === null) return st.set({ measure: [] }); const m = st.measure.includes(id) ? st.measure.filter(x => x !== id) : [...st.measure.slice(st.measure.length === 4 ? 4 : 0), id]; return st.set({ measure: m }) }
          if (st.tool === 'bond') {
            if (id === null) return st.set({ measure: [] })
            const one = st.measure[0]
            if (one === undefined || one === id) return st.set({ measure: one === id ? [] : [id] })
            const k = pairKey(one, id), idx = new Map(d.atoms.map((a, i) => [i, a.id])), on = bondsOf(d).some(x => pairKey(idx.get(x.i)!, idx.get(x.j)!) === k)
            st.edit(on ? 'Removed a bond' : 'Added a bond', { ...d, cut: on ? [...d.cut, k] : d.cut.filter(x => x !== k), joined: on ? d.joined.filter(x => x !== k) : [...d.joined, k] }); return useBench.setState({ measure: [] })
          }
          if (id === null) { if (!more) st.set({ selection: new Set() }); return }
          const sel = new Set(more ? st.selection : []); if (st.selection.has(id) && (more || st.selection.size === 1)) sel.delete(id); else sel.add(id)
          st.set({ selection: sel })
        },
        place(p) {
          const st = useBench.getState(), d = st.steps[st.at].doc.s, id = nextId(d)
          st.edit(`Added ${st.el}`, { ...d, atoms: [...d.atoms, { id, el: st.el, p }] }, [])
        },
        moving(s) { useBench.setState({ preview: s }) },
        moved(s, ids) { useBench.getState().edit(`Moved ${plural(ids.length)}`, s) },
        box(ids, more) { const st = useBench.getState(); st.set({ selection: new Set([...(more ? st.selection : []), ...ids]) }) },
      })
    } catch { el.current!.innerHTML = '<p class="nogl">This device can\'t draw 3D right now. Try updating your graphics driver, or turning on hardware acceleration in your browser.</p>'; return }
    ;(window as any).__scene = sc
    return () => { sc.dispose(); scene.current = live.scene = null }
  }, [])
  const marks = b.tool === 'measure' || b.tool === 'bond' ? b.measure : NONE
  useEffect(() => { scene.current?.update({ s, bonds, selection: b.selection, marks, tool: b.tool, el: b.el, look: b.look, dark }) }, [s, bonds, b.selection, marks, b.tool, b.el, b.look, dark])
  useEffect(() => { scene.current?.fit(true) }, [b.fit])
  useEffect(() => { scene.current?.caption(b.tool === 'measure' ? measured(s, b.measure) : null) }, [s, b.measure, b.tool])
  return <div className="bench" ref={el} aria-label={`3D view of ${doc.name}, ${plural(s.atoms.length)}`} role="application" />
}
const NONE: number[] = []

// ---- Commands shared by buttons and keys ----
export const cmd = {
  remove() { const st = useBench.getState(), d = st.steps[st.at].doc.s, n = st.selection.size; if (n) st.edit(`Deleted ${plural(n)}`, { ...d, atoms: d.atoms.filter(a => !st.selection.has(a.id)) }, []) },
  swap(el: string) { const st = useBench.getState(), d = st.steps[st.at].doc.s, n = st.selection.size; if (n) st.edit(`Changed ${plural(n)} to ${el}`, { ...d, atoms: d.atoms.map(a => st.selection.has(a.id) ? { ...a, el } : a) }) },
  all() { const st = useBench.getState(); st.set({ selection: new Set(st.steps[st.at].doc.s.atoms.map(a => a.id)) }) },
  undo() { const st = useBench.getState(); st.jump(st.at - 1) },
  redo() { const st = useBench.getState(); st.jump(st.at + 1) },
  fit() { live.scene?.fit() },
}
