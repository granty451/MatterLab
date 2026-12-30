import { useEffect, useRef, useState } from 'react'
import { write3mf } from '../suit/print'
import { offer } from '../ui/files'
import { Mark } from '../ui/icons'
import { useBench } from '../ui/store'
import { CELLS, type CellId } from './cells'
import './lattice.css'
import { amount, risks, solid, tooFine } from './shape'
import { at, KILO, MOST, Press, STUFF, verdict, type Design, type Frozen, type StuffId } from './squash'
import { REPEATS, SIZE, thickest, THIN, useLattice, type Locked } from './store'
import { PressView } from './view'

/** A finished or half finished squash. */
interface Run { design: Design; press: Press; frames: Frozen[]; done: boolean; grams: number; grow: number }
const breath = () => new Promise(r => setTimeout(r)), round = (v: number) => v >= 100 ? Math.round(v / 5) * 5 : v >= 10 ? Math.round(v) : Math.round(v * 10) / 10
const curve = (r: Run) => r.frames.map(f => [f.by * r.press.tall, f.force / KILO] as [number, number])
/** Kilograms for each millimetre, from the gentle start of the squash. */
const soft = (r: Run) => { const f = r.frames[1]; return f.force / KILO / (f.by * r.press.tall) }
/** The same, for the step the screen quotes: a tenth of a millimetre for plastics that snap. */
const per = (r: Run) => soft(r) * (r.press.s.limit ? 0.1 : 1)
/** Far enough along to print and test. */
const ready = (r: Run | null) => !!r && (r.done || r.frames.length > 0 && r.frames.at(-1)!.by >= 0.1 - 1e-9)
const title = (d: Design) => `${CELLS[d.cell].name} lattice, ${STUFF[d.stuff].name}`

export function Lattice() {
  const s = useLattice(), d = s.design, el = useRef<HTMLDivElement>(null), view = useRef<PressView>(null), [tab, setTab] = useState<'squash' | 'print' | 'test'>('squash'), [broken, setBroken] = useState(false), [run, setRun] = useState<Run | null>(null), [, tick] = useState(0), [by, setBy] = useState(0), live = useRef<Run | null>(null), now = useRef(0), back = useRef(0), want = useRef<number | null>(null), [ends, setEnds] = useState<Ends | null>(null)
  const put = (v: number) => { const r = live.current; if (!r?.frames.length) return; now.current = Math.max(0, Math.min(v, r.frames.at(-1)!.by)); view.current?.show(now.current, r.grow); setBy(now.current) }
  const push = (v: number | null) => {
    cancelAnimationFrame(back.current); want.current = v; if (v !== null) return put(v)
    const r = live.current, from = now.current; if (!r || r.done && r.frames.at(-1)!.snaps && from >= r.frames.at(-1)!.by - 1e-9) return // Snapped things stay snapped.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return put(0)
    const t0 = performance.now(), spring = () => { const t = (performance.now() - t0) / 260; put(t >= 1 ? 0 : from * (1 - t) ** 3); if (t < 1) back.current = requestAnimationFrame(spring) }; spring()
  }
  useEffect(() => {
    let v: PressView; try { v = view.current = new PressView(el.current!, push) } catch { setBroken(true); return }
    ;(window as any).__lattice = { view: v, get run() { return live.current } }; return () => { cancelAnimationFrame(back.current); v.dispose(); view.current = null }
  }, [])
  useEffect(() => { // Starts over whenever the design changes, and lets go of the old sums.
    let off = false; cancelAnimationFrame(back.current); want.current = null
    const go = async () => {
      try {
        const press = new Press(d), soften = d.stuff === 'tpu', r: Run = { design: d, press, frames: [], done: false, grams: amount(press) * STUFF[d.stuff].density / 1000, grow: soften ? 1 : 10 }
        let since = performance.now(); for (const f of press.squash()) {
          if (off) return; if (f) { r.frames.push(f); if (r.frames.length === 1) { live.current = r; view.current?.load(press, r.frames); put(0); setRun(r) } else if (want.current !== null && want.current > now.current) put(want.current) }
          if (performance.now() - since > 14) { tick(n => n + 1); await breath(); since = performance.now() }
        }
        if (!off) { r.done = true; tick(n => n + 1) }
      } catch (e) { if (!off) useBench.getState().say((e as Error).message, true) }
    }
    const t = setTimeout(go, live.current ? 160 : 0); return () => { off = true; clearTimeout(t) }
  }, [d])
  useEffect(() => { // The thinnest and thickest struts, so you can see what the slider does before you touch it.
    let off = false; setEnds(null)
    const go = async () => {
      const out: number[] = []; for (const thick of [THIN, thickest(d.size)]) {
        const press = new Press({ ...d, thick }), r = { press, frames: [] as Frozen[] } as unknown as Run; let since = performance.now()
        for (const f of press.squash()) { if (off) return; if (f && r.frames.push(f) === 2) break; if (performance.now() - since > 14) { await breath(); since = performance.now() } }
        if (r.frames.length < 2) return; out.push(per(r))
      }
      if (!off) setEnds({ thin: out[0], thick: out[1] })
    }
    const t = setTimeout(go, 400); return () => { off = true; clearTimeout(t) }
  }, [d.cell, d.size, d.n, d.stuff])

  const fresh = run?.design === d ? run : null, tall = run?.press.tall ?? 0, mm = by * tall, kg = run ? at(curve(run), mm) ?? 0 : 0, last = run?.frames.at(-1), far = !!last && by > 0 && by >= last.by - 1e-9, snapped = far && !!last.snaps
  const why = by === 0 ? 'Push down on it. Drag beside it to turn it.' : !far ? null : snapped ? 'A strut snapped. We can’t work out what happens after that.' : !run!.done ? 'Still working out what happens deeper down' : last.by > MOST - 1e-6 ? 'Our sums stop at half its height. Real ones go on.' : 'Our sums got stuck here. A real one would keep going.'
  const waist = run && last ? run.frames.reduce((q, f, i) => i && f.by >= by - 1e-9 && run.frames[i - 1].by <= by ? run.frames[i - 1].waist + (f.waist - run.frames[i - 1].waist) * (by - run.frames[i - 1].by) / (f.by - run.frames[i - 1].by || 1) : q, 0) : 0
  return <section className="suit lattice" aria-label="Lattice lab">
    <div className="stage" ref={el} role="application" aria-label={`3D view of a ${title(d)}. Drag down on it to squash it.`}>{broken && <p className="nogl">This device can't draw 3D right now. Try updating your graphics driver, or turning on hardware acceleration in your browser.</p>}</div>
    <div className="read"><p><b>{round(kg)}</b> kg on top</p><p><b>{mm.toFixed(mm < 1 ? 2 : 1)}</b> mm down</p>{snapped ? <p className="snap">Snapped</p> : Math.abs(waist) > 0.02 && <p><b>{Math.abs(waist).toFixed(2)}</b> mm {waist < 0 ? 'narrower' : 'wider'}</p>}</div>
    {why && !broken && <p className="nudge" role="status">{why}</p>}
    <aside>
      <div className="tabs" role="tablist">{([['squash', 'Squash'], ['print', 'Print'], ['test', 'Test it']] as const).map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>)}</div>
      <div className="scroll" key={tab}>
        {tab === 'squash' && <Squash run={fresh} by={by} end={d.stuff === 'tpu' ? MOST : last?.by ?? 0} ends={ends} put={v => { cancelAnimationFrame(back.current); put(v) }} />}
        {tab === 'print' && <Print run={fresh} />}
        {tab === 'test' && <Test run={fresh} />}
      </div>
    </aside>
  </section>
}

/** What it takes to push it down with the thinnest and the thickest struts. */
interface Ends { thin: number; thick: number }

function Squash({ run, by, end, ends, put }: { run: Run | null; by: number; end: number; ends: Ends | null; put: (v: number) => void }) {
  const { design: d, change } = useLattice(), stuff = STUFF[d.stuff], last = run?.done ? run.frames.at(-1)! : null, tiny = stuff.limit !== null
  return <div className="maker">
    <label className="num"><span>Push down</span><input type="range" min={0} max={1} step={0.005} value={end ? by / end : 0} onChange={e => put(+e.target.value * end)} /><output>{(by * 100).toFixed(1)}%</output></label>
    <ul className="facts">
      <li><Mark kind="calculated" /><span>Pushing it down {tiny ? 0.1 : 1} mm takes</span><b>{run?.frames[1] ? `${round(per(run))} kg` : '…'}</b></li>
      {stuff.limit !== null && <li><Mark kind="calculated" /><span>First strut snaps at roughly</span><b>{last?.snaps ? `${round(last.force / KILO)} kg` : last ? 'not reached' : '…'}</b></li>}
      <li><Mark kind="calculated" /><span>The whole block weighs</span><b>{run ? `${round(run.grams)} g` : '…'}</b></li>
    </ul>
    {run && run.grow > 1 && <p className="fine">{stuff.name} hardly moves before it snaps, so the movement is drawn {run.grow} times bigger than real.</p>}
    <ul className="bits">{(Object.keys(CELLS) as CellId[]).map(k => <li key={k}><button aria-pressed={d.cell === k} onClick={() => change({ cell: k })}><strong>{CELLS[k].name}</strong><small>{CELLS[k].about}</small></button></li>)}</ul>
    <div><h3>Plastic</h3><div className="kinds">{(Object.keys(STUFF) as StuffId[]).map(k => <button key={k} aria-pressed={d.stuff === k} onClick={() => change({ stuff: k })}>{STUFF[k].name}</button>)}</div><p className="fine">{stuff.about}.</p></div>
    <label className="num"><span>Strut thickness</span><input type="range" min={THIN} max={thickest(d.size)} step={0.1} value={d.thick} onChange={e => change({ thick: +e.target.value })} /><output>{d.thick.toFixed(1)} mm</output></label>
    <p className="fine">Thicker is stronger, but uses more plastic. {ends ? `Pushing this block down ${tiny ? 0.1 : 1} mm takes ${round(ends.thin)} kg with ${THIN} mm struts, and ${round(ends.thick)} kg with ${thickest(d.size).toFixed(1)} mm ones.` : 'Working out by how much.'}</p>
    <label className="num"><span>Size of one repeat</span><input type="range" min={SIZE[0]} max={SIZE[1]} step={1} value={d.size} onChange={e => change({ size: +e.target.value })} /><output>{d.size} mm</output></label>
    <label className="num"><span>Repeats each way</span><input type="range" min={REPEATS[0]} max={REPEATS[1]} step={1} value={d.n} onChange={e => change({ n: +e.target.value })} /><output>{d.n}</output></label>
    <p className="key"><i /> Calm to strained</p>
    <details><summary>How far to trust this</summary>
      <p>Every strut is worked out as a springy beam. That lands within 20% of a much slower sum done on the solid shape.</p>
      <p>A real print can be a long way off. In <a href="https://doi.org/10.1590/0104-1428.20260019" target="_blank" rel="noreferrer">one published test</a>, printed PLA octets were less than half as stiff as the authors' own sums, and ours come out like theirs. Gaps, thin layers and stringing all matter. That's what Test it is for.</p>
      <p>{stuff.limit === null ? 'Struts bump into each other and pile up, and the plastic softens as it goes, like the real thing. But they slide past each other with no grip, the softening comes from a stretching test, and we don’t work out when it tears. Trust the first few percent most.' : 'The snapping point is rougher than the stiffness.'} Nothing here covers wear, heat or being hit.</p>
      <p>Plastic: {stuff.E.toLocaleString()} MPa stiff{stuff.limit === null ? '' : `, and it breaks at ${stuff.limit} MPa`}, printed standing up. <a href={stuff.source.url} target="_blank" rel="noreferrer">{stuff.source.text}</a>. Other brands differ.</p></details>
  </div>
}

/** Pins the prediction down, if there isn't one waiting to be tested already. */
const lock = (r: Run): Locked => ({ design: r.design, day: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), curve: curve(r).map(p => p.map(v => Math.round(v * 1e4) / 1e4) as [number, number]), snaps: !!r.frames.at(-1)!.snaps, grams: r.grams })

function Print({ run }: { run: Run | null }) {
  const s = useLattice(), b = useBench(), [busy, setBusy] = useState(false), d = s.design, wide = run ? run.press.tall + 2 * run.press.r : 0, { flat, lean } = run ? risks(run.press) : { flat: 0, lean: 0 }, fine = run && tooFine(run.press)
  const store = async () => {
    setBusy(true); await new Promise(r => setTimeout(r, 30))
    try { const n = await offer(`${title(d)}.3mf`, new Blob([await write3mf(title(d), [{ name: title(d), mesh: solid(run!.press) }])])); if (n) { if (!s.locked) s.set({ locked: lock(run!), tests: [] }); b.say(s.locked ? `Saved ${n}` : `Saved ${n}, and locked in the prediction`) } } catch (e) { if ((e as { code?: string }).code !== 'declined') b.say((e as Error)?.message || "That didn't save.", true) }
    setBusy(false)
  }
  return <div className="maker">
    <p className="fact">{run ? `A block ${Math.round(wide)} mm across, about ${round(run.grams)} g of ${STUFF[d.stuff].name}.` : 'Working it out'}</p>
    {fine ? <p className="note">That's too many thin struts to fit in one file. Use fewer repeats or thicker struts.</p> : <button className="go" disabled={busy || !ready(run)} onClick={store}>{busy ? 'Making the solid' : 'Save a 3D printer file'}</button>}
    <div><h3>Will it print?</h3><ul className="how">
      {flat > 0 && <li>Some struts run flat, with {flat.toFixed(flat < 10 ? 1 : 0)} mm of empty air under them. {flat > 10 ? 'That will probably sag. A smaller repeat helps.' : 'Printers can usually bridge a gap that short.'}</li>}
      {lean > 0 && <li>Its struts lean up to {Math.round(lean)}° from upright. {lean > 50 ? 'That’s steep for most printers, so go slowly with the fan up.' : 'Most printers manage that.'}</li>}
      <li>Print it solid (100% infill) with no supports, because you'd never get them out.</li>
      <li>{d.thick < 1.6 ? 'These struts are thin. Expect strings, or a few missing ones.' : 'The struts are thick enough for a normal 0.4 mm nozzle.'}</li>
      <li>Leave it the way up it opens. The top and bottom are already cut flat.</li></ul></div>
    <p className="note">Printing fine is not the same as being strong. Don't use one to hold up a person or anything that matters.</p>
  </div>
}

function Test({ run }: { run: Run | null }) {
  const s = useLattice(), l = s.locked, [kg, setKg] = useState(''), [mm, setMm] = useState(''), [sure, setSure] = useState(false), b = useBench()
  if (!l) return <div className="maker">
    <p>Print one, squash it for real, and see if the sums were right. Lock in the prediction first, so nobody can fudge it afterwards.</p>
    {run?.frames[1] && soft(run) > 25 && <p className="note">This one is so stiff that 10 kg only moves it {(10 / soft(run)).toFixed(2)} mm. You'd struggle to measure that at home. TPU or thinner struts make a better first test.</p>}
    <button className="go" disabled={!ready(run)} onClick={() => s.set({ locked: lock(run!), tests: [] })}>Lock in the prediction</button></div>
  const v = verdict(l.curve, s.tests), most = l.curve.at(-1)![0], line = (p: [number, number][]) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${x / X * 100} ${60 - y / Y * 56}`).join(''), X = Math.max(most, ...s.tests.map(t => t[0])), Y = Math.max(...l.curve.map(p => p[1]), ...s.tests.map(t => t[1]))
  const num = (t: string) => t.trim() ? Number(t.replace(',', '.')) : NaN, K = num(kg), M = num(mm), ok = K >= 0 && M >= 0 && K < 1e5 && M < 1e3
  return <div className="maker">
    <p className="fact"><strong>{title(l.design)}</strong>, {l.design.n} repeats of {l.design.size} mm, {l.design.thick.toFixed(1)} mm struts. Locked on {l.day}. It should weigh about {round(l.grams)} g.</p>
    <figure><div className="plot"><svg viewBox="0 0 100 64" preserveAspectRatio="none" role="img" aria-label={`Predicted load up to ${round(l.curve.at(-1)![1])} kg, with ${s.tests.length} real measurements`}><path className="line" d={line(l.curve)} /></svg>{s.tests.map(([x, y], i) => <i key={i} className="dot" style={{ left: `${x / X * 100}%`, top: `${(60 - y / Y * 56) / 64 * 100}%` }} />)}</div><figcaption><span>Line: predicted. Dots: yours</span><span>{round(X)} mm, {round(Y)} kg</span></figcaption></figure>
    {v ? <p className="fact" role="status"><Mark kind="measured" /> Your print is {Math.abs(v.ratio - 1) < 0.05 ? 'within 5% of the prediction' : `${Math.round(Math.abs(v.ratio - 1) * 100)}% ${v.ratio < 1 ? 'softer' : 'stiffer'} than predicted`}, from {v.used} measurements.</p> : <p className="fine">Add at least two measurements at different depths.</p>}
    <form className="xyz" onSubmit={e => { e.preventDefault(); if (!ok) return b.say('Type a weight and a depth, like 5 and 1.2.', true); s.set({ tests: [...s.tests, [M, K] as [number, number]].sort((a, b) => a[0] - b[0]) }); setKg(''); setMm('') }}>
      <label>kg <input inputMode="decimal" value={kg} onChange={e => setKg(e.target.value)} aria-label="Weight on top, in kilograms" /></label><label>mm <input inputMode="decimal" value={mm} onChange={e => setMm(e.target.value)} aria-label="How far it went down, in millimetres" /></label><button>Add</button></form>
    {s.tests.length > 0 && <ul className="tests">{s.tests.map(([x, y], i) => <li key={i}><span>{y} kg, {x} mm{x > most ? ' (past the prediction)' : ''}</span><button className="link" aria-label={`Remove ${y} kg, ${x} mm`} onClick={() => s.set({ tests: s.tests.filter((_, k) => k !== i) })}>Remove</button></li>)}</ul>}
    <details><summary>How to test it</summary><ol className="how">
      <li>Weigh the block. If it's much lighter than predicted, the printer left gaps.</li>
      <li>Measure its height. Callipers are best.</li>
      <li>Put it on bathroom scales with a flat board on top, then press down evenly with your hands.</li>
      <li>Note the kilograms and how much shorter it got. Take away what the board weighs from every reading, or leave it on for all of them.</li>
      <li>Do five or so depths, gently. Stop at {round(most)} mm.</li>
      {l.snaps && <li>Wear eye protection. {STUFF[l.design.stuff].name} can snap and throw sharp bits.</li>}</ol></details>
    <div className="row"><button onClick={() => { if (s.tests.length && !sure) return setSure(true); setSure(false); s.set({ locked: null, tests: [] }) }}>{sure ? 'Yes, throw these measurements away' : 'Test a different one'}</button></div>
  </div>
}
