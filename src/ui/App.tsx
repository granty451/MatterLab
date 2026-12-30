import { useEffect, useRef, useState } from 'react'
import { ELEMENT, ELEMENTS } from '../core/structure'
import { Bench, cmd, live, useDark } from './Bench'
import { desktop, parse, save, type Format } from './files'
import { Icon, Mark } from './icons'
import { Left } from './Left'
import { Right } from './Right'
import { fromRecipe } from '../core/recipes'
import { Share } from './Share'
import { Simulate } from './Simulate'
import { backToAtoms, Tour } from './Tour'
import { useSuit } from '../suit/store'
import { Suit } from '../suit/Suit'
import { openPlay, usePlay } from '../play/store'
import { Play } from '../play/Play'
import { openLattice, useLattice } from '../lattice/store'
import { Lattice } from '../lattice/Lattice'
import { MODEL_FILE } from '../design/read'
import { bringIn, openDesign, useDesign } from '../design/store'
import { Design } from '../design/Design'
import { blank, useBench, useDoc, type Level, type Tool } from './store'

const TOOLS: [Tool, string, string, string][] = [['select', 'Choose and move', 'V', 'Tap an atom to choose it. Drag to move it. Shift-drag to box several.'], ['add', 'Add atoms', 'A', 'Tap an atom to attach a new one, or tap empty space.'], ['bond', 'Join or cut', 'B', 'Tap two atoms.'], ['measure', 'Measure', 'M', 'Tap two, three or four atoms.']]
const coarse = matchMedia('(pointer: coarse)').matches
const LEVELS = ['Beginner', 'Intermediate', 'Advanced']

export function App() {
  const suit = useSuit(s => s.open), play = usePlay(s => s.open), lattice = useLattice(s => s.open), design = useDesign(s => s.open), b = useBench(), doc = useDoc(), dark = useDark(), [side, setSide] = useState<'left' | 'right' | null>(null), [tab, setTab] = useState<'library' | 'nano' | 'crystal'>('library'), [table, setTable] = useState<null | 'pick' | 'swap'>(null), [menu, setMenu] = useState(false), file = useRef<HTMLInputElement>(null)
  useEffect(() => { document.documentElement.classList.toggle('dark', dark) }, [dark])

  const take = (name: string, text: string) => { try { b.load(parse(name, text)); b.say(`Opened ${name}`) } catch (e) { b.say((e as Error).message, true) } }
  /** Atoms open here. A 3D build goes to the design screen. */
  const receive = async (f: File) => MODEL_FILE.test(f.name) ? bringIn(f) : take(f.name, await f.text())
  const open = async () => { setMenu(false); if (!desktop) return file.current!.click(); try { const f = await desktop.open(); if (f) await receive(new File([f.data], f.name)) } catch (e) { b.say((e as Error).message, true) } }
  const store = async (f: Format) => { setMenu(false); const st = useBench.getState(); try { const n = await save(st.steps[st.at].doc, f, st.steps.slice(0, st.at + 1).map(x => x.label), () => live.scene!.picture()); if (n) b.say(`Saved ${n}`) } catch (e) { b.say((e as Error)?.message || "That didn't save.", true) } }

  const speed = async () => {
    setMenu(false); b.load(fromRecipe({ t: 'card', id: 'silicon', repeat: [18, 18, 20] }), 'Speed test'); b.say('Testing for five seconds')
    await new Promise(r => setTimeout(r, 1500)); const f = await live.scene!.benchmark(5000), t = `${f < 10 ? f.toFixed(1) : Math.round(f)} frames a second with ${useBench.getState().steps.at(-1)!.doc.s.atoms.length.toLocaleString()} atoms on ${live.scene!.card()}`; b.set({ speed: t })
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (useSuit.getState().open || usePlay.getState().open || useLattice.getState().open || useDesign.getState().open || (e.target as HTMLElement).closest('input,select,textarea')) return
      const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, st = useBench.getState()
      if (c && k === 'z') { e.preventDefault(); e.shiftKey ? cmd.redo() : cmd.undo() } else if (c && k === 'y') { e.preventDefault(); cmd.redo() }
      else if (c && k === 'a') { e.preventDefault(); cmd.all() } else if (c && k === 's') { e.preventDefault(); void store('project') } else if (c && k === 'o') { e.preventDefault(); void open() }
      else if (c || e.altKey) return
      else if (k === 'delete' || k === 'backspace') { e.preventDefault(); cmd.remove() }
      else if (k === 'escape') { setTable(null); setMenu(false); st.set({ selection: new Set(), measure: [], tool: 'select' }) }
      else if (k === 'f') cmd.fit(); else if (k === 'p') setTable('pick')
      else { const t = TOOLS.find(t => t[2].toLowerCase() === k); if (t) st.set({ tool: t[0], measure: [] }) }
    }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  }, [])
  const tool = TOOLS.find(t => t[0] === b.tool) ?? TOOLS[0], close = () => setSide(null)

  return <div className={`app ${side ?? ''}`} onDragOver={e => e.preventDefault()} onDrop={async e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) await receive(f) }}>
    <header>
      <h1>MatterLab</h1>
      <div className="levels" role="group" aria-label="How much to show">{LEVELS.map((n, i) => <button key={n} aria-pressed={b.level === i + 1} onClick={() => b.set({ level: i + 1 as Level })}>{n}</button>)}</div>
      <span className="gap" />
      <Share />
      {suit || play || lattice || design ? <button className="back" onClick={backToAtoms}>Back to atoms</button> : <>
      <button className="file wide" onClick={() => { setSide(null); openPlay() }}>Play</button>
      <button className="file wide" onClick={() => { setSide(null); useSuit.setState({ open: true }) }}>Suit</button>
      <button className="file wide" onClick={() => { setSide(null); openLattice() }}>Lattice</button>
      <button className="file wide" onClick={() => { setSide(null); openDesign() }}>Design</button>
      <button className="icon" onClick={cmd.undo} disabled={!b.at} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" /></button>
      <button className="icon" onClick={cmd.redo} disabled={b.at === b.steps.length - 1} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Icon name="redo" /></button>
      <div className="menu"><button className="file" aria-expanded={menu} onClick={() => setMenu(!menu)}>File</button>{menu && <><div className="veil" onClick={() => setMenu(false)} /><div className="drop" role="menu">
        <button role="menuitem" onClick={() => { setMenu(false); b.load(blank(), 'New bench') }}>New, empty bench</button><button role="menuitem" onClick={open}>Open a file</button><button role="menuitem" onClick={() => store('project')}>Save project</button><hr />
        <button role="menuitem" disabled={!doc.s.cell} onClick={() => store('cif')}>Export CIF</button><button role="menuitem" onClick={() => store('xyz')}>Export XYZ</button><button role="menuitem" disabled={!doc.s.cell} onClick={() => store('poscar')}>Export POSCAR</button><button role="menuitem" onClick={() => store('png')}>Save a picture</button><hr />
        <div className="levels" role="group" aria-label="How much to show">{LEVELS.map((n, i) => <button key={n} aria-pressed={b.level === i + 1} onClick={() => { setMenu(false); b.set({ level: i + 1 as Level }) }}>{n}</button>)}</div>
        <button role="menuitem" onClick={() => { setMenu(false); b.set({ theme: dark ? 'light' : 'dark' }) }}>{dark ? 'Light' : 'Dark'} colours</button><button role="menuitem" onClick={() => { setMenu(false); setSide(null); b.set({ tour: 0, guide: null, tool: 'select' }) }}>Quick intro</button><button role="menuitem" onClick={() => { setMenu(false); b.set({ guide: 0, tour: null, seenSource: false, seenLabel: false, tool: 'select' }) }}>Make graphene, step by step</button><button role="menuitem" onClick={speed}>Test 3D speed</button></div></>}</div></>}
      <input ref={file} id="openfile" type="file" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) await receive(f) }} />
    </header>

    <Left tab={tab} setTab={setTab} done={close} />
    <main className={b.tool === 'watch' ? 'watching' : ''}>
      <Bench dark={dark} />
      <nav className="rail" aria-label="Tools">{TOOLS.map(([k, n, key]) => <button key={k} aria-pressed={b.tool === k} title={`${n} (${key})`} aria-label={n} onClick={() => b.set({ tool: k, measure: [] })}><Icon name={k} /></button>)}
        <button className="tile" title="Periodic table (P)" aria-label={`Element: ${ELEMENT[b.el].name}. Open the periodic table`} onClick={() => setTable('pick')}><small>{ELEMENT[b.el].z}</small>{b.el}</button></nav>
      <div className="view"><button className="icon" onClick={cmd.fit} title="Fit to view (F)" aria-label="Fit to view"><Icon name="fit" /></button>
        <div className="seg" role="group" aria-label="Drawing style">{([['ball', 'Balls'], ['stick', 'Sticks'], ['fill', 'Full size']] as const).map(([k, n]) => <button key={k} aria-pressed={b.look.style === k} onClick={() => b.set({ look: { ...b.look, style: k } })}>{n}</button>)}</div>
        {b.level > 1 && <div className="seg" role="group" aria-label="Look along">{(['x', 'y', 'z'] as const).map((n, i) => <button key={n} onClick={() => live.scene?.look([i === 0 ? 1 : 0, i === 1 ? 1 : 0.0001, i === 2 ? 1 : 0.0001])}>{n}</button>)}</div>}
        {doc.s.cell && b.level > 1 && <button className="seg solo" aria-pressed={b.look.cell} onClick={() => b.set({ look: { ...b.look, cell: !b.look.cell } })}>Box</button>}</div>
      {b.tool === 'watch' && <Simulate />}
      {!b.welcome && b.guide === null && b.tour === null && b.tool !== 'watch' && doc.s.atoms.length > 1 && <button className="run" onClick={() => { setSide(null); b.set({ tool: 'watch', selection: new Set(), measure: [], look: { ...b.look, spin: false } }) }}><Icon name="play" size={18} />Simulate</button>}
      {!b.welcome && b.guide === null && b.tour === null && b.tool !== 'watch' && <p className="hint">{b.tool === 'add' ? `Adding ${ELEMENT[b.el].name.toLowerCase()}. ` : ''}{b.selection.size && b.tool === 'select' ? `${b.selection.size.toLocaleString()} chosen. ${coarse ? 'Drag to move.' : 'Press Delete to remove, or drag to move.'}` : coarse ? tool[3].replace(' Shift-drag to box several.', '') : tool[3]}</p>}
      {b.welcome && b.tour === null && <div className="welcome"><h2>Build something out of atoms.</h2><p>Start from a real material or make up your own. Every number shows where it came from.</p><div><button className="go" onClick={() => { b.set({ welcome: false, guide: 0 }); setTab('library'); setSide('left') }}>Make graphene, step by step</button><button onClick={() => openPlay()}>Play with nanobots</button><button onClick={() => { b.set({ welcome: false }); setTab('nano'); setSide('left') }}>Make nanotech</button><button onClick={() => useSuit.setState({ open: true })}>Build a suit</button><button onClick={openLattice}>Squash a lattice</button><button onClick={openDesign}>Design a 3D part</button><button onClick={() => b.load(blank(), 'New bench')}>Empty bench</button></div></div>}
      {b.guide !== null && <Guide openLeft={() => { setTab('library'); setSide('left') }} openRight={() => setSide('right')} />}
      {b.speed && <div className="guide" role="status"><h2>3D speed</h2><p>{b.speed}. Your screen's own refresh rate is the most this can show.</p><button className="go" onClick={() => { b.set({ speed: null }); cmd.undo() }}>Go back to my bench</button></div>}
      {b.toast && <p className={`toast ${b.toast.bad ? 'bad' : ''}`} role="status">{b.toast.text}</p>}
    </main>
    <Right done={close} table={sw => setTable(sw ? 'swap' : 'pick')} />
    <nav className="foot"><button aria-pressed={side === 'left' && tab !== 'nano'} onClick={() => { setTab('library'); setSide(side === 'left' && tab !== 'nano' ? null : 'left') }}><Icon name="library" />Library</button><button aria-pressed={side === 'left' && tab === 'nano'} onClick={() => { setTab('nano'); setSide(side === 'left' && tab === 'nano' ? null : 'left') }}><Icon name="tube" />Nano</button><button onClick={() => { setSide(null); openPlay() }}><Icon name="bot" />Play</button><button onClick={() => { setSide(null); useSuit.setState({ open: true }) }}><Icon name="suit" />Suit</button><button onClick={() => { setSide(null); openLattice() }}><Icon name="lattice" />Lattice</button><button onClick={() => { setSide(null); openDesign() }}><Icon name="design" />Design</button><button aria-pressed={side === 'right'} onClick={() => setSide(side === 'right' ? null : 'right')}><Icon name="info" />Details</button>{b.selection.size > 0 && <button className="danger" onClick={cmd.remove}><Icon name="trash" />Delete</button>}</nav>
    {suit && <Suit dark={dark} />}
    {play && <Play />}
    {lattice && <Lattice />}
    {design && <Design dark={dark} />}
    {b.tour !== null && <Tour at={b.tour} screen={suit ? 'suit' : play ? 'play' : lattice ? 'lattice' : design ? 'design' : 'atoms'} />}
    <Update />
    {table && <Table swap={table === 'swap'} close={() => setTable(null)} />}
  </div>
}

function Update() {
  const [found, setFound] = useState<{ installs: boolean } | null>(null)
  useEffect(() => { void desktop?.updateReady().then(setFound) }, [])
  return found && <div className="update" role="status"><p>{found.installs ? "A new version is ready. It goes in when you close MatterLab." : 'A new version is out.'}</p><button className="go" onClick={() => void desktop!.updateNow()}>{found.installs ? 'Restart now' : 'Download it'}</button><button className="link" onClick={() => setFound(null)}>Later</button></div>
}

function Table({ swap, close }: { swap: boolean; close: () => void }) {
  const b = useBench(), [over, setOver] = useState(ELEMENT[b.el]), box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current!.showModal() }, [])
  return <dialog ref={box} className="table" onClose={close} onClick={e => { if (e.target === box.current) close() }} aria-label="Periodic table"><div className="in">
    <div className="now"><span className={`cell ${over.kind}`}><small>{over.z}</small>{over.sym}</span><p><strong>{over.name}</strong><br />{over.mass} g/mol, bonding radius {over.r} Å</p><button className="icon" onClick={close} aria-label="Close"><Icon name="close" /></button></div>
    <p className="ask">{swap ? `Swap ${b.selection.size.toLocaleString()} chosen atom${b.selection.size === 1 ? '' : 's'} for:` : 'Choose an element to add.'}</p>
    <div className="slide"><div className="grid">{ELEMENTS.map(e => <button key={e.z} className={`cell ${e.kind}`} aria-pressed={!swap && e.sym === b.el} style={{ gridColumn: e.col, gridRow: e.row }} onPointerEnter={() => setOver(e)} onFocus={() => setOver(e)} aria-label={e.name}
      onClick={() => { if (swap) cmd.swap(e.sym); else b.set({ el: e.sym, tool: 'add', measure: [] }); close() }}><small>{e.z}</small>{e.sym}</button>)}</div></div>
  </div></dialog>
}

function Guide({ openLeft, openRight }: { openLeft: () => void; openRight: () => void }) {
  const b = useBench(), doc = useDoc(), g = b.guide!
  const steps: [string, string, boolean, string, () => void][] = [
    ['Pick graphene', 'Open the library and choose Graphene. It is a sheet of carbon one atom thick.', doc.cardId === 'graphene', 'Open library', openLeft],
    ['Ask where a number came from', 'Under "Known numbers", tap any row to see who measured or calculated it.', b.seenSource, 'Open details', openRight],
    ['Knock out an atom', 'Tap an atom in the sheet, then delete it. Real graphene has holes like this too.', doc.cardId === 'graphene' && doc.edited, 'Back to the sheet', () => { b.set({ tool: 'select' }); document.querySelector<HTMLElement>('.panel.right .shut')?.click() }],
    ['See the label change', 'It was "Made and tested". Now it says "Untested idea", because you changed it. Tap the label to see why.', b.seenLabel, 'Open details', openRight],
  ]
  useEffect(() => { if (g < steps.length && steps[g][2]) { const t = setTimeout(() => useBench.setState({ guide: g + 1, ...(g === 2 ? { seenLabel: false } : {}) }), 700); return () => clearTimeout(t) } }, [g, steps[g]?.[2]])
  if (g >= steps.length) return <div className="guide"><h2>That's the whole idea.</h2><p>Build anything you like. MatterLab keeps track of what's known and what's a guess.</p><button className="go" onClick={() => b.set({ guide: null })}>Start building</button></div>
  const [t, d, done, act, f] = steps[g]
  return <div className="guide"><ol aria-label={`Step ${g + 1} of ${steps.length}`}>{steps.map((_, i) => <li key={i} className={i < g || (i === g && done) ? 'done' : i === g ? 'on' : ''} />)}</ol><h2>{t}</h2><p>{d}</p>{done ? <p className="yes"><Mark kind="measured" /> Done</p> : <div className="row"><button className={`only-small go for-${['left', 'right', 'none', 'right'][g]}`} onClick={f}>{act}</button><button className="link" onClick={() => b.set({ guide: null })}>Skip the tour</button></div>}</div>
}
