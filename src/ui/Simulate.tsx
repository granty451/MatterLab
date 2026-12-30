import { useEffect, useMemo, useRef, useState } from 'react'
import { evidence } from '../core/evidence'
import { CARDS } from '../core/recipes'
import { pick, strong } from '../sim/models'
import { HEAVY, heavyActions, startHeavy, type Ride } from '../sim/heavy'
import { actions, between, start, type Action, type Frame, type Now } from '../sim/sim'
import { live } from './Bench'
import { desktop } from './files'
import { Icon, Mark } from './icons'
import { bondsOf, useBench, useDoc } from './store'

const ACTIONS: [Action, string, string, string][] = [
  ['settle', 'Settle', 'Let every atom roll to where it feels least push. Do this first with anything you made up.', 'Settled'],
  ['heat', 'Heat', 'Shake the atoms at a temperature you choose. Slide it while it runs.', 'Heated'],
  ['stretch', 'Stretch', 'Pull it a little, let it settle, and pull again. The slope of the graph is its stiffness.', 'Stretched'],
  ['twist', 'Twist', 'Hold one end and turn the other.', 'Twisted'],
  ['slide', 'Slide', 'Pull the inner tube part way out and let go.', 'Slid'],
]
const LOOK: Partial<Record<Action, string>> = { heat: 'Brighter atoms are moving faster', slide: 'Brighter atoms are moving faster', stretch: 'Brighter atoms have more strained bonds', twist: 'Brighter atoms have more strained bonds' }
/** The physics can finish in a blink, so these play back at this many frames a second, and can then be dragged by hand. */
const PACE: Partial<Record<Action, number>> = { settle: 20, stretch: 5, twist: 20 }
const DRAG: Partial<Record<Action, string>> = { settle: 'Drag to replay it', stretch: 'Drag to pull it yourself', twist: 'Drag to twist it yourself' }
/** Runs a model on the bench. Frames go straight to the 3D view, so the rest of the page stays still. */
export function Simulate() {
  const b = useBench(), doc = useDoc(), [heavy, setHeavy] = useState(false), engine = useEngine(heavy), model = useMemo(() => pick(doc.s), [doc.s]), ok = heavy ? engine.ready : typeof model !== 'string', can = useMemo(() => heavy ? heavyActions(doc.s) : typeof model !== 'string' ? actions(doc.s, model) : null, [doc.s, model, heavy])
  const [act, setAct] = useState<Action>('settle'), [kelvin, setKelvin] = useState(300), [on, setOn] = useState(false), [now, setNow] = useState<Now | null>(null), run = useRef<Ride | null>(null), film = useRef<Frame[]>([]), at = useRef(0), [head, setHead] = useState(0)
  const reset = () => { run.current?.stop?.(); run.current = null; film.current = []; at.current = 0; setHead(0); setOn(false); setNow(null); live.scene?.show(doc.s, bondsOf(doc.s)) }
  useEffect(() => { reset(); return () => { run.current?.stop?.(); run.current = null; const st = useBench.getState(), s = st.steps[st.at].doc.s; live.scene?.show(s, bondsOf(s)) } }, [doc.s, heavy])

  /** Puts one moment of the kept run on screen. */
  const showAt = (where: number) => {
    const f = film.current, { s, frame } = between(doc.s, f, where); at.current = where
    live.scene?.show(s, bondsOf(s), frame.glow); return frame.now
  }
  const drag = (where: number) => { setNow(showAt(where)); setHead(where) }

  useEffect(() => {
    if (!on) return
    const pace = PACE[act]; let clock = performance.now()
    let raf = 0, last: Now | null = null, told = 0, drawn = 0, bonds = bondsOf(doc.s)
    let spare = 13, before = performance.now(); const loop = () => {
      const r = run.current; if (!r) return
      const t = performance.now(); let end = false, fresh = false
      // Half the time goes on physics and half on drawing, whatever the speed of the machine.
      spare = Math.max(12, Math.min(200, t - before - spare)); before = t
      while (performance.now() - t < spare) { const n = r.next(); if (n === undefined) break; if (!n) { end = true; break } last = n; fresh = true; const f = film.current; if (pace && (n.done || n.snap || (n.graph && n.graph.points.length > (f.at(-1)?.now.graph?.points.length ?? 0)))) f.push(r.frame(n)); if (n.done) { end = true; break } }
      if (r.failed) { reset(); return b.say(r.failed, true) }
      if (!Number.isFinite(r.sim.e)) { reset(); return b.say('The atoms flew apart faster than the model can follow. Settle it first, or use less heat.', true) }
      if (pace && film.current.length) {
        const f = film.current, finished = !!f.at(-1)!.now.done, passed = Math.min(0.4, (t - clock) / 1000); clock = t
        const speed = f[Math.min(f.length - 1, Math.floor(at.current) + 1)].now.snap ? 20 : pace, where = Math.min(f.length - 1, at.current + passed * speed), stop = finished && where >= f.length - 1
        if (where === at.current && !fresh && !stop) { raf = requestAnimationFrame(loop); return } // Caught up with the heavy engine. Drawing the same thing again would only slow it down.
        const n = showAt(where)
        if (stop || t - told > 120) { told = t; setNow(n); setHead(where) }
        if (stop) setOn(false); else raf = requestAnimationFrame(loop)
        return
      }
      clock = t; if (!fresh && !end) { raf = requestAnimationFrame(loop); return }
      const s = r.sim.structure(); if (end || t - drawn > 200 || s.atoms.length < 400) { bonds = bondsOf(s); drawn = t }
      live.scene?.show(s, bonds, r.glow())
      if (last && (end || t - told > 120)) { told = t; setNow({ ...last }) }
      if (end) { setOn(false); live.scene?.fit() } else raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf)
  }, [on])

  const used = heavy ? HEAVY : act === 'stretch' || act === 'twist' ? strong(doc.s) : model, shown = typeof used === 'string' ? null : used
  const card = useRef<HTMLElement>(null)
  useEffect(() => { // The 3D view shrinks to the space left above this panel, so nothing hides behind it.
    const main = card.current!.parentElement!, fit = () => main.style.setProperty('--dock', `${card.current?.offsetHeight ?? 0}px`), w = new ResizeObserver(fit); w.observe(card.current!); fit(); const t = setTimeout(() => live.scene?.fit(), 60)
    return () => { clearTimeout(t); w.disconnect(); main.style.removeProperty('--dock'); setTimeout(() => live.scene?.fit(), 60) }
  }, [])

  const go = () => {
    if (on) { run.current?.pause?.(true); return setOn(false) }
    if (run.current && !now?.done) run.current.pause?.(false)
    else { const r = heavy ? startHeavy(desktop!.engine, doc.s, act, kelvin) : start(doc.s, act, kelvin); if (typeof r === 'string') return b.say(r, true); film.current = []; at.current = 0; setHead(0); run.current = r; setNow(null) }
    setOn(true)
  }
  const keep = () => { const r = run.current; if (!r) return; const name = ACTIONS.find(a => a[0] === act)![3]; b.edit(name, film.current.length ? between(doc.s, film.current, at.current).s : r.sim.structure(), undefined, `${doc.how} Then ${name.toLowerCase()} with the ${r.model.name} model.`); b.set({ tool: 'select' }) }
  const swap = (to: boolean) => { if (to && act !== 'heat' && act !== 'stretch') setAct('settle'); setHeavy(to) }
  const choose = (a: Action) => { if (can?.[a]) return b.say(can[a]!, true); setAct(a); reset() }
  const young = act === 'stretch' && now?.rows.some(r => r[0].startsWith('Stiffness')) ? CARDS.find(c => c.id === doc.cardId)?.props.filter(p => p.key === 'young') ?? [] : []

  return <section ref={card} className="sim" aria-label="Simulate">
    <div className="top"><div className="kinds">{ACTIONS.map(([k, n]) => <button key={k} aria-pressed={act === k && ok} aria-disabled={!ok || !can || !!can[k] || undefined} onClick={() => ok ? choose(k) : b.say(heavy ? 'Set the heavy engine up first.' : String(model), true)}>{n}</button>)}</div><button className="icon" aria-label="Close the simulator" onClick={() => b.set({ tool: 'select' })}><Icon name="close" /></button></div>
    {desktop && <div className="which" role="group" aria-label="Physics engine"><button aria-pressed={!heavy} disabled={on} onClick={() => swap(false)}>Quick</button><button aria-pressed={heavy} disabled={on} onClick={() => swap(true)}>Heavy</button><span>{heavy ? engine.ready && 'Slower, works on almost any material' : 'Runs straight away, on a few materials'}</span></div>}
    {!ok ? heavy ? engine.card : <p>{String(model)}{desktop && ' The heavy engine might.'}</p> : <>
      {!now && <p>{ACTIONS.find(a => a[0] === act)![2]}</p>}
      {on && now && !now.rows.length && <p role="status">{now.state}</p>}
      {now && !!now.rows.length && <div className="live"><ul>{now.rows.map(([k, v, u]) => <li key={k}><Mark kind="calculated" size={13} /><span>{k}</span><b>{v}<small>{u}</small></b></li>)}{young.map((p, i) => <li key={i}><Mark kind={evidence(p, young)} size={13} /><span>In the library, for comparison</span><b>{p.value.join('–')}<small>{p.unit}</small></b></li>)}</ul>{now.graph && now.graph.points.length > 1 && <Graph {...now.graph} />}</div>}
      {on && !heavy && LOOK[act] && <p className="key"><i />{LOOK[act]}</p>}
      {now?.done && <p className="end" role="status">{now.done}</p>}
      {act === 'heat' && <label className="num"><span>Heat<small>{(kelvin - 273).toLocaleString()} °C</small></span><input type="range" min={10} max={4000} step={10} value={kelvin} aria-label="Temperature" onChange={e => { setKelvin(+e.target.value); run.current?.set(+e.target.value) }} /><output>{kelvin} K</output></label>}
      {!on && now && film.current.length > 1 && <label className="num drag"><span>{DRAG[act]}</span><input type="range" min={0} max={film.current.length - 1} step="any" value={head} aria-label={DRAG[act]} onChange={e => drag(+e.target.value)} /><output>{now.rows[0][1]}{now.rows[0][2].length < 3 && now.rows[0][2]}</output></label>}
      <div className="row"><button className="go" onClick={go}>{on ? 'Pause' : now && !now.done ? 'Carry on' : now?.done ? 'Run it again' : 'Start'}</button>{now && !on && <><button onClick={keep}>Keep this shape</button><button onClick={reset}>Put it back</button></>}</div>
      <details><summary>Can I trust this?</summary><p>These numbers are calculated with a {heavy ? 'machine-learnt' : 'simple'} model called {shown!.name}. It is good for {shown!.good}.</p><p>{shown!.bad}</p>{act === 'stretch' && <p>This pulls one perfect crystal in one direction. Library values for metals average over many crystals, so the two can differ a lot even when the model is right.</p>}<p>1 ps is a trillionth of a second. 1 GHz is a billion times a second.</p><p>It can't prove that something could be made. <a href={`https://doi.org/${shown!.doi}`} target="_blank" rel="noreferrer">{shown!.paper}</a></p>{heavy && <p>{engine.about} <button className="link" disabled={on} onClick={engine.remove}>Remove the heavy engine</button></p>}</details>
    </>}
  </section>
}

function Graph({ x, y, points }: { x: string; y: string; points: [number, number][] }) {
  const X = points.map(p => p[0]), Y = points.map(p => p[1]), x1 = Math.max(...X) || 1, lo = Math.min(0, ...Y), hi = Math.max(0, ...Y), h = hi - lo || 1, px = (v: number) => v / x1 * 200, py = (v: number) => 78 - (v - lo) / h * 72, n = (v: number) => String(+v.toPrecision(3))
  return <figure><figcaption>{y} <span>up to {n(Math.abs(lo) > hi ? lo : hi)}</span></figcaption><svg viewBox="0 0 200 84" preserveAspectRatio="none" role="img" aria-label={`${y} against ${x.toLowerCase()}`}><path className="zero" d={`M0 ${py(0)}H200`} /><path className="line" d={'M' + points.map(p => `${px(p[0]).toFixed(1)} ${py(p[1]).toFixed(1)}`).join('L')} /></svg><figcaption className="x">{x} <span>{n(x1)}</span></figcaption></figure>
}

/** Setting up, watching and removing the heavy engine. Only does anything in the desktop app. */
function useEngine(open: boolean) {
  const link = desktop?.engine, say = useBench.getState().say, [state, setState] = useState<Awaited<ReturnType<NonNullable<typeof link>['state']>> | null>(null), [step, setStep] = useState<{ step: number; of: number; text: string } | null>(null), [about, setAbout] = useState('')
  const look = () => link?.state().then(setState)
  useEffect(() => { if (!open || !link) return; void look(); return link.hear(m => { if (m.setup) setStep(m.setup); if (m.ready) setAbout(`It's running on ${m.ready.on}, for up to ${m.ready.most.toLocaleString()} atoms.`) }) }, [open])
  const setUp = async () => { setState(s => s && { ...s, busy: true }); setStep(null); try { await link!.setUp() } catch (e) { say((e as Error).message, true) } void look() }
  const remove = async () => { try { await link!.remove(); setAbout(''); say('The heavy engine is gone. You can set it up again any time.') } catch { say("Some of it couldn't be deleted. Restart MatterLab and try again.", true) } void look() }
  const card = !state ? <p>Looking for the engine</p> : state.cannot ? <p>{state.cannot}</p> : state.busy
    ? <div className="setup" role="status"><p>{step ? `Step ${step.step} of ${step.of}. ${step.text}` : 'Getting ready'}</p><progress max={step?.of ?? 4} value={step ? step.step - 1 : undefined} /><p>You can carry on using MatterLab. Closing it stops the setup.</p><button onClick={() => link!.cancel()}>Cancel</button></div>
    : <div className="setup"><p>This one learnt from millions of quantum calculations, so it works on almost any mix of elements. It's much slower than the quick one, and best with an NVIDIA graphics card.</p><p>It's a separate download from GitHub, PyPI and PyTorch: about 1 GB, or 4 GB if you have an NVIDIA card. It uses up to 10 GB of disk space, and you can remove it whenever you like. Nothing you make leaves your computer.</p><button className="go" onClick={setUp}>Set it up</button></div>
  return { ready: !!state?.ready, card, remove, about }
}
