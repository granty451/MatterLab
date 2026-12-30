import wasm from 'manifold-3d/manifold.wasm?url'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { V3 } from '../core/structure'
import { PLA, PRINTERS, write3mf, type PrinterId } from '../suit/print'
import { extent, pieces, volume } from '../suit/shell'
import '../suit/suit.css'
import { offer } from '../ui/files'
import { Icon } from '../ui/icons'
import { useBench } from '../ui/store'
import './design.css'
import { Kernel } from './kernel'
import { COLOURS, KINDS, LEAST, make, MOST, resize, STARTERS, tidy, trace, type Kind, type Shape } from './shapes'
import { settle, useDesign } from './store'
import { DesignView, type Handle } from './view'

let kernel: Promise<Kernel> | undefined
/** The one-page preview carries the file inside itself. The app has it alongside. */
const start = () => kernel ??= (async () => wasm.startsWith('data:') ? Uint8Array.from(atob(wasm.split(',')[1]), c => c.charCodeAt(0)) : await (await fetch(wasm)).arrayBuffer())().then(b => Kernel.load(b)).catch(e => { kernel = undefined; throw e })
const PICS: Record<Kind, string> = {
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', tube: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6', ball: 'M12 12m-9 0a9 9 0 1018 0 9 9 0 10-18 0M3 12c0 1.9 4 3.4 9 3.4s9-1.5 9-3.4', cone: 'M12 3L4.5 18c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3z', ramp: 'M3 19h13V6zM16 6l5-2v13l-5 2', ring: 'M2.5 12a9.5 6 0 1019 0 9.5 6 0 10-19 0M8.5 12a3.5 1.8 0 107 0 3.5 1.8 0 10-7 0',
  hex: 'M8 4h8l5 8-5 8H8l-5-8z', star: 'M12 3l2.7 6 6.3.6-4.8 4.2 1.5 6.2-5.7-3.4L6.3 20l1.5-6.2L3 9.6l6.3-.6z', heart: 'M12 20C4 14 3 11 3 8.5a4.5 4.5 0 019-1 4.5 4.5 0 019 1c0 2.5-1 5.5-9 11.5z', gear: 'M12 12m-3 0a3 3 0 106 0 3 3 0 10-6 0M12 12m-6.5 0a6.5 6.5 0 1013 0 6.5 6.5 0 10-13 0M12 5.5V2.5M12 21.5v-3M5.5 12h-3M21.5 12h-3M7.4 7.4L5.3 5.3M18.7 18.7l-2.1-2.1M7.4 16.6l-2.1 2.1M18.7 5.3l-2.1 2.1', drawn: 'M4 20l1-4L16 5l3 3L8 19zM13 8l3 3',
}
const Pic = ({ kind }: { kind: Kind }) => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={PICS[kind]} /></svg>
const say = (e: unknown) => { if ((e as { code?: string })?.code !== 'declined') useBench.getState().say((e as Error)?.message || "That didn't work.", true) }

export function Design({ dark }: { dark: boolean }) {
  const s = useDesign(), el = useRef<HTMLDivElement>(null), view = useRef<DesignView>(null), core = useRef<Kernel>(null), [state, setState] = useState<'loading' | 'ready' | 'broken' | 'nocut'>('loading'), [handle, setHandle] = useState<Handle>('move'), [done, setDone] = useState(false), [tab, setTab] = useState<'add' | 'edit' | 'print'>('add'), [pad, setPad] = useState(false)
  const chosen = s.shapes.find(x => x.id === s.chosen) ?? null
  useEffect(() => {
    let gone = false
    start().then(k => {
      if (gone) return; const st = useDesign.getState; core.current = k
      try {
        view.current = new DesignView(el.current!, k, {
          choose: id => { st().choose(id); if (id !== null) setTab('edit') }, move: (id, at) => st().change(id, { at }, 'move'), turn: (id, turn) => st().change(id, { turn }, 'turn'),
          size: (id, from, by) => st().change(id, () => resize(from, from.size.map((v, i) => Math.max(1, Math.round(v * by[i]))) as V3), 'size'), done: settle,
        })
      } catch { setState('broken'); return }
      (window as any).__design = view.current; setState('ready')
    }, () => { if (!gone) setState('nocut') })
    return () => { gone = true; view.current?.dispose(); view.current = null }
  }, [])
  useEffect(() => { const [w, d] = PRINTERS[s.printer].size; view.current?.printer(w, d, dark) }, [state, s.printer, dark])
  useEffect(() => { const v = view.current; if (!v) return; v.done = done; try { v.show(s.shapes, s.chosen, handle) } catch (e) { say(e) } }, [state, s.shapes, s.chosen, handle, done])
  useEffect(() => { if (!chosen && tab === 'edit') setTab('add') }, [chosen, tab])

  const add = (list: Shape[], look = true) => { setDone(false); s.add(list); if (list.length === 1) setTab('edit'); if (look) requestAnimationFrame(() => view.current?.home()) }
  /** New shapes land to the right of everything else, sitting on the bed. */
  const beside = (list: Shape[]) => { const k = core.current!, solid = s.shapes.filter(x => !x.hole); if (solid.length) { const right = Math.max(...solid.map(x => k.box(x).max[0])), left = Math.min(...list.map(x => k.box(x).min[0])), by = Math.ceil(right + 6 - left); list = list.map(x => ({ ...x, at: [x.at[0] + by, x.at[1], x.at[2]] })) } add(list) }
  const fresh = (kind: Kind, more: Partial<Shape> = {}) => beside([make(kind, { colour: COLOURS[s.shapes.length % COLOURS.length], ...more })])
  const copy = () => { if (!chosen) return; const k = core.current!.box(chosen); add([{ ...chosen, at: [Math.round((chosen.at[0] + k.max[0] - k.min[0] + 4) * 10) / 10, chosen.at[1], chosen.at[2]] }]) }
  const drill = () => { if (!chosen) return; const b = core.current!.box(chosen), across = Math.max(2, Math.round(Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1]) * 0.4)); add([make('tube', { hole: true, size: [across, across, Math.ceil(b.max[2] - b.min[2]) + 2], at: [chosen.at[0], chosen.at[1], (b.min[2] + b.max[2]) / 2] })], false) }
  const sit = () => { if (chosen) s.change(chosen.id, { at: [chosen.at[0], chosen.at[1], chosen.at[2] - core.current!.box(chosen).min[2]] }) }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,select,textarea,dialog')) return
      const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, st = useDesign.getState(), step = ({ arrowleft: [-1, 0, 0], arrowright: [1, 0, 0], arrowup: [0, 1, 0], arrowdown: [0, -1, 0], pageup: [0, 0, 1], pagedown: [0, 0, -1] } as Record<string, V3>)[k]
      if (c && k === 'z') { e.preventDefault(); if (e.shiftKey) st.redo(); else st.undo() } else if (c && k === 'y') { e.preventDefault(); st.redo() } else if (c && k === 'd') { e.preventDefault(); copy() }
      else if (c || e.altKey) return
      else if (k === 'delete' || k === 'backspace') { e.preventDefault(); st.remove() } else if (k === 'escape') st.choose(null)
      else if (step && st.chosen !== null && !(e.target as HTMLElement).closest('[role=tab]')) { e.preventDefault(); st.change(st.chosen, x => ({ ...x, at: x.at.map((v, i) => v + step[i] * (e.shiftKey ? 10 : 1)) as V3 }), 'nudge') }
    }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  })

  return <section className="suit design" aria-label="3D design">
    <div className="stage" ref={el} role="application" aria-label={`3D view of your design, ${s.shapes.length} shapes${chosen ? `, ${chosen.hole ? 'hole' : KINDS[chosen.kind][0].toLowerCase()} chosen` : ''}`}>{(state === 'broken' || state === 'nocut') && <p className="nogl">{state === 'broken' ? "This device can't draw 3D right now. Try updating your graphics driver, or turning on hardware acceleration in your browser." : "The shape cutter didn't load. Go back to atoms and open this again."}</p>}</div>
    {state === 'loading' && <p className="working" role="status">Getting the tools out</p>}
    {state === 'ready' && <>
      <div className="over tl"><button className="icon" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!s.past.length} onClick={s.undo}><Icon name="undo" /></button><button className="icon" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!s.next.length} onClick={s.redo}><Icon name="redo" /></button></div>
      <div className="over tr"><button className="file" aria-pressed={done} onClick={() => setDone(!done)}>{done ? 'Keep editing' : 'See it finished'}</button><button className="icon" aria-label="Fit to view" title="Fit to view" onClick={() => view.current?.home()}><Icon name="fit" /></button></div>
      {chosen && !done && <div className="over bl"><div className="seg" role="group" aria-label="What the handles do">{([['move', 'Move'], ['turn', 'Turn'], ['size', 'Size']] as const).map(([k, n]) => <button key={k} aria-pressed={handle === k} onClick={() => setHandle(k)}>{n}</button>)}</div><output>{chosen.size.map(v => +v.toFixed(1)).join(' × ')} mm</output></div>}
      {!s.shapes.length && <p className="hint">Pick a shape to start.</p>}</>}
    <aside>
      <div className="tabs" role="tablist">{([['add', 'Shapes'], ['edit', 'Change it'], ['print', 'Make it real']] as const).map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} disabled={k === 'edit' && !chosen} onClick={() => setTab(k)}>{n}</button>)}</div>
      <div className="scroll" key={tab}>
        {tab === 'add' && <Add ready={state === 'ready'} fresh={fresh} draw={() => setPad(true)} starter={n => { s.edit(() => []); add(STARTERS[n].shapes()) }} home={() => requestAnimationFrame(() => view.current?.home())} />}
        {tab === 'edit' && chosen && <Edit s={chosen} copy={copy} drill={drill} sit={sit} />}
        {tab === 'print' && core.current && <Print kernel={core.current} />}
      </div>
    </aside>
    {pad && <Pad close={() => setPad(false)} use={d => { setPad(false); fresh('drawn', { outline: d.outline, size: [...d.size, 8] }) }} />}
  </section>
}

function Add({ ready, fresh, draw, starter, home }: { ready: boolean; fresh: (k: Kind) => void; draw: () => void; starter: (n: string) => void; home: () => void }) {
  const s = useDesign(), file = useRef<HTMLInputElement>(null)
  const store = async () => { try { const n = await offer('My design.matterlab-design.json', new Blob([JSON.stringify({ format: 'matterlab-design', version: 1, shapes: s.shapes }, null, 1)], { type: 'application/json' })); if (n) useBench.getState().say(`Saved ${n}`) } catch (e) { say(e) } }
  const open = async (f?: File) => { if (!f) return; try { if (f.size > 20e6) throw new Error('That file is too big to open here.'); const got = tidy(JSON.parse(await f.text())); if (!got.length) throw 0; s.choose(null); s.edit(() => got); home(); useBench.getState().say(`Opened ${f.name}`) } catch (e) { say(e instanceof Error && !(e instanceof SyntaxError) ? e : new Error("That isn't a MatterLab design.")) } }
  return <>
    <div className="shapes">{(Object.keys(KINDS) as Kind[]).map(k => <button key={k} disabled={!ready} onClick={() => k === 'drawn' ? draw() : fresh(k)}><Pic kind={k} />{k === 'drawn' ? 'Draw one' : KINDS[k][0]}</button>)}</div>
    <p className="fine">Drag a shape to slide it about. Drag empty space to look round. Solid shapes that touch get joined when you print.</p>
    <section><h3>Start from something</h3><ul className="bits">{Object.entries(STARTERS).map(([n, { about }]) => <li key={n}><button disabled={!ready} onClick={() => starter(n)}><strong>{n}</strong><small>{about}</small></button></li>)}</ul><p className="fine">This swaps out what's on the bed. Undo brings it back.</p></section>
    <section><h3>Your design</h3><div className="row"><button onClick={store} disabled={!s.shapes.length}>Save it</button><button onClick={() => file.current!.click()} disabled={!ready}>Open one</button><button className="danger" disabled={!s.shapes.length} onClick={() => { s.choose(null); s.edit(() => []) }}>Clear the bed</button></div>
      <input ref={file} type="file" hidden accept=".json" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void open(f) }} /><p className="fine">It also keeps itself on this device while you work.</p></section>
  </>
}

/** A number you can type. It only takes effect once it makes sense, and tidies itself when you leave. */
function Num({ name, value, lo, hi, set }: { name: string; value: number; lo: number; hi: number; set: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  return <label><span>{name}</span><input type="number" step="any" value={text ?? +value.toFixed(2)} onChange={e => { setText(e.target.value); const v = parseFloat(e.target.value); if (Number.isFinite(v) && v >= lo && v <= hi) set(v) }} onBlur={() => { setText(null); settle() }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
}
const Slide = ({ name, about, value, max, step = 0.5, min = 0, unit = 'mm', set }: { name: string; about: string; value: number; max: number; step?: number; min?: number; unit?: string; set: (v: number) => void }) => <label className="num"><span>{name}<small>{about}</small></span><input type="range" min={min} max={max} step={step} value={value} onChange={e => set(+e.target.value)} onPointerUp={settle} /><output>{+value.toFixed(1)} {unit}</output></label>

function Edit({ s, copy, drill, sit }: { s: Shape; copy: () => void; drill: () => void; sit: () => void }) {
  const { change, remove, shapes } = useDesign(), put = (p: Partial<Shape>, tag: string) => change(s.id, p, tag), small = Math.min(s.size[0], s.size[1]), swap = (v: V3, i: number, x: number) => v.map((o, k) => k === i ? x : o) as V3
  return <div className="maker">
    <div className="row"><div className="seg grow" role="group" aria-label="Solid or hole"><button aria-pressed={!s.hole} onClick={() => change(s.id, { hole: false })}>Solid</button><button aria-pressed={s.hole} onClick={() => change(s.id, { hole: true })}>Hole</button></div>{!s.hole && <button onClick={drill}>Cut a hole in it</button>}</div>
    <div className="row"><button onClick={copy}><Icon name="copy" size={16} />Copy</button><button onClick={sit}>Sit on the bed</button><button className="danger" onClick={remove}><Icon name="trash" size={16} />Delete</button></div>
    <fieldset className="trio"><legend>Size, mm</legend>{['Wide', 'Deep', 'Tall'].map((n, i) => <Num key={n} name={n} value={s.size[i]} lo={LEAST} hi={MOST} set={v => change(s.id, x => resize(x, swap(x.size, i, v)), 'size')} />)}</fieldset>
    {s.kind === 'box' && <Slide name="Round" about="Upright corners" value={Math.min(s.round, small / 2)} max={Math.floor(small) / 2} set={round => put({ round }, 'round')} />}
    {KINDS[s.kind][2] && !s.hole && <Slide name="Hollow" about={s.wall ? 'Wall thickness' : 'Off'} value={Math.min(s.wall, small / 2)} max={Math.min(12, Math.floor(small) / 2)} set={wall => put({ wall }, 'wall')} />}
    {s.kind === 'gear' && <Slide name="Teeth" about="To fit together, match the size of tooth" value={s.teeth} min={8} max={60} step={1} unit="" set={teeth => change(s.id, x => { const across = x.size[0] / (x.teeth + 2) * (teeth + 2); return resize({ ...x, teeth }, [across, across, x.size[2]]) }, 'teeth')} />}
    {!s.hole && <div className="dots" role="group" aria-label="Colour">{COLOURS.map((c, i) => <button key={c} aria-label={['Yellow', 'Red', 'Blue', 'Green', 'Purple', 'Grey'][i]} aria-pressed={s.colour === c} style={{ background: c }} onClick={() => change(s.id, { colour: c })} />)}<input type="color" aria-label="Your own colour" value={s.colour} onChange={e => put({ colour: e.target.value }, 'colour')} /></div>}
    <fieldset className="trio"><legend>Where its middle is, mm</legend>{['Across', 'Back', 'Up'].map((n, i) => <Num key={n} name={n} value={s.at[i]} lo={-300} hi={600} set={v => change(s.id, x => ({ ...x, at: swap(x.at, i, v) }), 'at')} />)}</fieldset>
    <fieldset className="trio"><legend>Turned, degrees</legend>{['Tip', 'Lean', 'Spin'].map((n, i) => <Num key={n} name={n} value={s.turn[i]} lo={-360} hi={360} set={v => change(s.id, x => ({ ...x, turn: swap(x.turn, i, v) }), 'angle')} />)}</fieldset>
    {!s.hole && shapes.some(x => x.hole) && <label className="tick"><input type="checkbox" checked={s.spare} onChange={e => change(s.id, { spare: e.target.checked })} />Holes leave this one alone</label>}
  </div>
}

function Print({ kernel }: { kernel: Kernel }) {
  const s = useDesign(), [busy, setBusy] = useState(false), done = useMemo(() => { try { return kernel.finish(s.shapes) } catch (e) { return e as Error } }, [s.shapes, kernel])
  if (done instanceof Error) return <p className="note">That couldn't be joined up: {done.message}. Undo the last change and try again.</p>
  if (!done) return <p className="none">There's nothing solid to print yet.</p>
  const { size } = extent(done), bits = pieces(done).map(volume).filter(v => v > 0), mass = volume(done) * PLA, bed = PRINTERS[s.printer].size, low = Math.min(...s.shapes.filter(x => !x.hole).map(x => kernel.box(x).min[2])), fits = size[2] <= bed[2] && ((size[0] <= bed[0] && size[1] <= bed[1]) || (size[1] <= bed[0] && size[0] <= bed[1]))
  const store = async () => { setBusy(true); try { const n = await offer('My design.3mf', new Blob([await write3mf('My design', [{ name: 'My design', mesh: done }])])); if (n) useBench.getState().say(`Saved ${n}`) } catch (e) { say(e) } setBusy(false) }
  return <div className="maker">
    <p>This joins your shapes, cuts the holes, and saves a file for a 3D printer.</p>
    <label className="sel"><span>Printer</span><select value={s.printer} onChange={e => useDesign.setState({ printer: e.target.value as PrinterId })}>{Object.entries(PRINTERS).map(([k, p]) => <option key={k} value={k}>{p.name}</option>)}</select></label>
    <p className="fact">{size.map(v => +v.toFixed(1)).join(' × ')} mm, in {bits.length} separate {bits.length === 1 ? 'piece' : 'pieces'}. About {mass < 10 ? mass.toFixed(1) : Math.round(mass)} g if it's solid PLA plastic.</p>
    {!fits && <p className="note">It's too big for that printer. Make it smaller or pick a bigger one.</p>}
    {low < -0.05 && <p className="note">Something goes below the bed. The printer will start from the lowest point.</p>}
    <button className="go" disabled={busy} onClick={store}>{busy ? 'Saving' : 'Save the file'}</button>
    <details><summary>What to do with the file</summary><ol className="how"><li>Open it in your slicer, such as PrusaSlicer, Bambu Studio or Cura. It's in millimetres.</li><li>Everything comes as one object, so parts that move stay lined up. To print pieces on their own, use the slicer's split button.</li><li>Turn on supports if anything hangs in mid-air.</li><li>Leave 0.3 to 0.4 mm between parts that should move or fit together.</li></ol></details>
    <p className="note">MatterLab doesn't check how strong it is. Don't trust it to hold up anything that matters.</p>
  </div>
}

function Pad({ close, use }: { close: () => void; use: (d: NonNullable<ReturnType<typeof trace>>) => void }) {
  const box = useRef<HTMLDialogElement>(null), [pts, setPts] = useState<[number, number][]>([]), down = useRef(false), got = useMemo(() => trace(pts), [pts])
  useEffect(() => { box.current!.showModal() }, [])
  // The pad is 100 mm across, with up being away from you on the bed.
  const at = (e: React.PointerEvent): [number, number] => { const b = e.currentTarget.getBoundingClientRect(), c = (v: number) => Math.max(1, Math.min(99, v * 100)); return [c((e.clientX - b.left) / b.width), 100 - c((e.clientY - b.top) / b.height)] }
  return <dialog ref={box} className="table pad" onClose={close} aria-label="Draw a shape"><div className="in">
    <div className="now"><p><strong>Draw a shape</strong><br />One line, all the way round. It joins up by itself.</p><button className="icon" onClick={close} aria-label="Close"><Icon name="close" /></button></div>
    <svg viewBox="0 0 100 100" role="img" aria-label="Drawing pad, 100 mm across" onPointerDown={e => { if (!e.isPrimary) return; e.currentTarget.setPointerCapture(e.pointerId); down.current = true; setPts([at(e)]) }} onPointerMove={e => { if (down.current && e.isPrimary) { const p = at(e); setPts(l => l.length < 1500 ? [...l, p] : l) } }} onPointerUp={() => { down.current = false }} onPointerCancel={() => { down.current = false }}>
      <path className="grid" d={Array.from({ length: 9 }, (_, i) => `M${i * 10 + 10} 0V100M0 ${i * 10 + 10}H100`).join('')} />{pts.length > 1 && <path className="ink" d={`M${pts.map(([x, y]) => `${x} ${100 - y}`).join('L')}Z`} />}</svg>
    <div className="row"><button className="go" disabled={!got} onClick={() => got && use(got)}>Make it solid</button><button disabled={!pts.length} onClick={() => setPts([])}>Start again</button><span className="fine">{got ? `${got.size[0]} × ${got.size[1]} mm` : 'Each square is 10 mm.'}</span></div></div></dialog>
}
