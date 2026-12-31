import type { ManifoldToplevel } from 'manifold-3d'
import wasm from 'manifold-3d/manifold.wasm?url'
import { useEffect, useRef, useState } from 'react'
import { bytes } from '../core/bytes'
import { fromRecipe } from '../core/recipes'
import { offer } from '../ui/files'
import { Icon } from '../ui/icons'
import { useBench } from '../ui/store'
import { forge, guess, LIMITS, PIECES, unpack, type Body, type Kit, type PieceId, type Role } from './armour'
import { grams, PRINTERS, sections, write3mf, type PrinterId, type Section } from './print'
import { METALS, PAINTS, useSuit } from './store'
import file from './suit.bin?url'
import { MOVES, type Move } from './moves'
import './suit.css'
import { SuitView } from './view'

const NAMES = Object.fromEntries(PIECES.map(p => [p[0], p[1]])) as Record<PieceId, string>
const SIZES: [keyof Body, string, string][] = [
  ['head', 'Head', 'Round the forehead'], ['chest', 'Chest', 'Round the widest part'], ['waist', 'Waist', 'Round the narrowest part'], ['arm', 'Upper arm', 'Round the thickest part'], ['forearm', 'Forearm', 'Round the thickest part'],
  ['thigh', 'Thigh', 'Round, near the top'], ['calf', 'Calf', 'Round the thickest part'], ['foot', 'Foot', 'Heel to toe'],
]
/** Pieces a move can't do without. */
const NEEDS: Partial<Record<Move, PieceId[]>> = { fly: ['boot', 'back'], fire: ['hand'] }
let kit: Promise<Kit> | undefined, lib: Promise<ManifoldToplevel> | undefined
const openKit = () => kit ??= bytes(file).then(unpack).catch(e => { kit = undefined; throw e })
/** Cuts big plates up. It's only needed for printing, so it waits until then. */
const cutter = () => lib ??= (async () => { const { default: Module } = await import('manifold-3d'), m = await Module({ wasmBinary: await bytes(wasm) } as unknown as Parameters<typeof Module>[0]); m.setup(); return m })().catch(e => { lib = undefined; throw e })
const pause = () => new Promise(r => setTimeout(r, 20))

export function Suit({ dark }: { dark: boolean }) {
  const s = useSuit(), el = useRef<HTMLDivElement>(null), view = useRef<SuitView>(null), [tab, setTab] = useState<'build' | 'size' | 'print'>('build'), [ready, setReady] = useState(false), [broken, setBroken] = useState(false), [lost, setLost] = useState('')
  useEffect(() => {
    let v: SuitView
    try { v = view.current = new SuitView(el.current!, p => { const st = useSuit.getState(); st.set({ chosen: st.chosen === p ? null : p }) }) } catch { setBroken(true); return }
    ;(window as any).__suit = v; return () => { v.dispose(); view.current = null }
  }, [])
  useEffect(() => { view.current?.show({ on: s.on, colours: s.colours, apart: s.apart, chosen: s.chosen, dark, move: s.move }) }, [s.on, s.colours, s.apart, s.chosen, s.move, dark])
  const first = useRef(true)
  useEffect(() => { // Waits until you stop dragging, because every part gets refitted.
    const t = setTimeout(async () => { setReady(false); try { if (!await view.current?.fit(await openKit(), s.body)) return } catch (e) { setLost((e as Error).message); return }
      setReady(true); if (first.current) { first.current = false; view.current?.suitUp() } }, first.current ? 0 : 350)
    return () => clearTimeout(t)
  }, [s.body])

  const zoom = () => { const [name, , recipe] = METALS[s.metal]; view.current?.zoomIn(s.chosen, () => { useBench.getState().load(fromRecipe(recipe), `Zoomed in: ${name.toLowerCase()}`); useBench.getState().say('Real atoms now. Press Simulate to pull or heat them.') }) }
  const chosen = s.chosen && s.on.includes(s.chosen) ? s.chosen : null
  return <section className="suit" aria-label="Suit">
    <div className="stage" ref={el} role="application" aria-label={`3D view of the suit, ${s.on.length} of ${PIECES.length} pieces on`}>{broken && <p className="nogl">This device can't draw 3D right now. Try updating your graphics driver, or turning on hardware acceleration in your browser.</p>}</div>
    {lost && <p className="nogl" role="alert">{lost}</p>}
    {!broken && !lost && !ready && <p className="working" role="status">Shaping the armour</p>}
    {ready && chosen && <div className="tag"><strong>{NAMES[chosen]}</strong><button onClick={() => s.toggle(chosen)}>Take off</button><button className="icon" aria-label="Done with this piece" onClick={() => s.set({ chosen: null })}><Icon name="close" size={16} /></button></div>}
    <aside>
      <div className="tabs" role="tablist">{([['build', 'Build'], ['size', 'Your size'], ['print', 'Make it real']] as const).map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>)}</div>
      <div className="scroll" key={tab}>
        {tab === 'build' && <Build suitUp={() => { if (!s.on.length) s.set({ on: PIECES.map(p => p[0]) }); s.set({ apart: 0, chosen: null, move: 'stand' }); view.current?.home(); view.current?.suitUp() }} zoom={zoom} ready={ready} />}
        {tab === 'size' && <Size />}
        {tab === 'print' && <Print />}
      </div>
    </aside>
  </section>
}

function Build({ suitUp, zoom, ready }: { suitUp: () => void; zoom: () => void; ready: boolean }) {
  const s = useSuit(), same = (c: Record<Role, string>) => (Object.keys(c) as Role[]).every(k => c[k] === s.colours[k])
  return <>
    <div className="row"><button className="go" onClick={suitUp} disabled={!ready}>Suit up</button><button onClick={() => s.set({ on: [], chosen: null })} disabled={!s.on.length}>Take it all off</button></div>
    <p className="fine">Tap a piece to put it on or take it off. You can tap them on the suit too.</p>
    <ul className="bits">{PIECES.map(([id, name, about]) => <li key={id}><button aria-pressed={s.on.includes(id)} onClick={() => s.toggle(id)}><strong>{name}</strong><small>{about}</small></button></li>)}</ul>
    <section><h3>Moves</h3><div className="kinds">{MOVES.map(([m, n]) => <button key={m} aria-pressed={s.move === m} disabled={!ready} onClick={() => s.set({ move: m, chosen: null, on: PIECES.map(p => p[0]).filter(p => s.on.includes(p) || (NEEDS[m] ?? []).includes(p)) })}>{n}</button>)}</div>
      <p className="fine">Flying and firing are animated for fun. A real suit couldn't do either.</p></section>
    <section><h3>Paint</h3><div className="paints">{PAINTS.map(([n, c]) => <button key={n} aria-pressed={same(c)} aria-label={n} title={n} onClick={() => s.set({ colours: c })}><i style={{ background: c.main }} /><i style={{ background: c.trim }} /></button>)}</div>
      <div className="own">{([['main', 'Main'], ['trim', 'Trim'], ['light', 'Lights']] as [Role, string][]).map(([k, n]) => <label key={k}><input type="color" value={s.colours[k]} onChange={e => s.set({ colours: { ...s.colours, [k]: e.target.value } })} />{n}</label>)}</div></section>
    <section><label className="num"><span>Pull apart</span><input type="range" min={0} max={1} step={0.01} value={s.apart} onChange={e => s.set({ apart: +e.target.value })} /><output>{Math.round(s.apart * 100)}%</output></label></section>
    <section><h3>What's it made of?</h3><div className="kinds">{METALS.map(([n], i) => <button key={n} aria-pressed={s.metal === i} onClick={() => s.set({ metal: i })}>{n}</button>)}</div>
      <p className="fine">{METALS[s.metal][1]}. Zoom in to pull it and heat it with real physics.</p><div className="row"><button className="go" onClick={zoom} disabled={!ready || !s.on.length}>Zoom in to the atoms</button></div></section>
    <p className="note">The suit growing over you is film magic. Nobody can make a suit out of nano. The atoms you zoom in to are simulated properly, but on their own they don't tell you how strong a whole suit would be.</p>
  </>
}

function Size() {
  const s = useSuit(), b = s.body, put = (k: keyof Body, v: number) => s.set({ body: k === 'height' ? { ...guess(v), head: b.head } : { ...b, [k]: v } })
  const row = (k: keyof Body, name: string, about: string) => <label className="num" key={k}><span>{name}<small>{about}</small></span><input type="range" min={LIMITS[k][0]} max={LIMITS[k][1]} step={k === 'height' ? 1 : 0.5} value={b[k]} onChange={e => put(k, +e.target.value)} /><output>{b[k]} cm</output></label>
  return <div className="maker"><p>Set your height first. That guesses the rest, so then fix each one with a tape measure.</p>{row('height', 'Height', 'Without shoes')}{SIZES.map(x => row(...x))}
    <p className="fine">There's a gap of about 8 mm under most plates for clothes. It's tighter at the hands and collar, and the helmet has room for thin padding. Arm and leg lengths come from your height, so check them on yourself before printing the long pieces.</p></div>
}

function Print() {
  const s = useSuit(), b = useBench(), [piece, setPiece] = useState<PieceId>(s.chosen ?? 'knee'), [busy, setBusy] = useState(false), [made, setMade] = useState<{ key: object; list: Section[] } | null>(null)
  const ask = `${piece} ${s.printer} ${JSON.stringify(s.body)}`, fresh = made && (made.key as { ask: string }).ask === ask ? made.list : null
  const cut = async () => {
    setBusy(true); await pause()
    try { const [k, m] = await Promise.all([openKit(), cutter()]), list: Section[] = []; for (const p of k.parts.filter(p => p.piece === piece)) { list.push(...sections(forge(k, p, s.body), p.name, p.pair, s.printer, m)); await pause() } setMade({ key: { ask }, list }) } catch (e) { b.say((e as Error).message, true) }
    setBusy(false)
  }
  const store = async () => { setBusy(true); try { const n = await offer(`Suit ${NAMES[piece]}.3mf`, new Blob([await write3mf(`Suit: ${NAMES[piece]}`, fresh!)])); if (n) b.say(`Saved ${n}`) } catch (e) { if ((e as { code?: string }).code !== 'declined') b.say((e as Error)?.message || "That didn't save.", true) } setBusy(false) }
  return <div className="maker">
    <p>Turn a piece into a file for a 3D printer, in your size. Start with a knee: it's small and quick to check.</p>
    <label className="sel"><span>Piece</span><select value={piece} onChange={e => setPiece(e.target.value as PieceId)}>{PIECES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
    <label className="sel"><span>Printer</span><select value={s.printer} onChange={e => s.set({ printer: e.target.value as PrinterId })}>{Object.entries(PRINTERS).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}</select></label>
    {fresh ? <><p className="fact">{fresh.length} {fresh.length === 1 ? 'part' : 'parts'} to print, about {Math.round(grams(fresh) / 5) * 5} g altogether if they're solid PLA plastic.</p><button className="go" disabled={busy} onClick={store}>{busy ? 'Saving' : 'Save the file'}</button></> : <button className="go" disabled={busy} onClick={cut}>{busy ? 'Cutting it to fit' : 'Get it ready'}</button>}
    <details><summary>How to put it together</summary><ol className="how">
      <li>Open the file in your slicer, such as PrusaSlicer, Bambu Studio or Cura. Each part is its own object, in millimetres. If it asks, keep them as separate objects.</li>
      <li>Use the slicer's arrange button, then turn on supports and a brim.</li>
      <li>Glue any cut parts edge to edge, and back the join with tape or fabric on the inside.</li>
      <li>Stick strong hook-and-loop tape or small magnets inside the plates, and the other half on a tight base layer.</li>
      <li>The helmet comes in a face, a frame and a back, so you can close it round your head. Join them with magnets or velcro. Print the eye covers and chest light in clear plastic.</li></ol></details>
    <p className="note">This is a costume, not protection. It won't stop anything, and the helmet blocks a lot of your view. Nobody has printed or worn one yet, so try one small piece first.</p>
  </div>
}
