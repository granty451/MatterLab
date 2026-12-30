import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../ui/icons'
import { useBench } from '../ui/store'
import './play.css'
import { usePlay } from './store'
import { PAINT, PlayView, type Hand } from './view'
import { METAL_NAMES, World, type Order, type Pen, type Texture } from './world'

const HANDS: [Hand, string, string][] = [['bots', 'Bots', 'bot'], ['drag', 'Drag', 'select'], ['spray', 'Spray', 'spray'], ['look', 'Look', 'look']]
const ORDERS: [Order, string, string][] = [['follow', 'Follow', 'Press and slide over the surface. The swarm runs to where you point.'], ['draw', 'Draw', 'Draw on the surface, or type a word. The bots build it, one atom at a time.'], ['cover', 'Cover', 'Rub the bit you want covered, or let them do the lot.'], ['remove', 'Dig', 'Rub the atoms you want gone. The bots pull them off and take them away.']]
const PENS: [Pen, string, string][] = [[1, '1', 'Thin line'], [2, '2', 'Thick line'], [3, '3', 'Fat line'], ['heart', '♥', 'Heart stamp'], ['star', '★', 'Star stamp'], ['smile', '☺', 'Smiley stamp'], ['bot', '⚙', 'Robot stamp']]
const TEXTURES: [Texture, string][] = [['flat', 'Flat'], ['bumps', 'Bumps'], ['grooves', 'Grooves'], ['rough', 'Rough']]
const Metals = ({ name, value, pick }: { name: string; value: string; pick: (el: string) => void }) => <fieldset className="metals" aria-label={name}><legend>{name}</legend>{Object.entries(METAL_NAMES).map(([el, n]) => <button key={el} aria-pressed={value === el} onClick={() => pick(el)}><i style={{ background: PAINT[el] }} />{n}</button>)}</fieldset>

export function Play() {
  const el = useRef<HTMLDivElement>(null), view = useRef<PlayView>(null), [broken, setBroken] = useState(false), [, redraw] = useState(0)
  const sent = usePlay.getState().begin, laid = useRef(false)
  const [hand, setHand] = useState<Hand>('bots'), [order, setOrder] = useState<Order>(sent && Object.keys(sent.drawing).length ? 'draw' : 'follow'), [lift, setLift] = useState(false), [clump, setClump] = useState(false), [surface, setSurface] = useState(sent?.surface ?? 'Ag'), [paint, setPaint] = useState(sent?.paint ?? 'Au'), [texture, setTexture] = useState<Texture>(sent?.texture ?? 'flat'), [kelvin, setKelvin] = useState(sent?.kelvin ?? 50), [crew, setCrew] = useState(sent?.crew ?? 12), [again, setAgain] = useState(0), [pen, setPen] = useState<Pen>(1), [words, setWords] = useState('')
  useEffect(() => {
    let v: PlayView; try { v = view.current = new PlayView(el.current!) } catch { setBroken(true); return }
    let full = false; v.tick = () => { const w = v.now; if (w.full && !full) useBench.getState().say("That's as many atoms as this can move at once. Dig some out, or start again.", true); full = w.full; redraw(n => n + 1) }; v.trouble = () => useBench.getState().say("The bots didn't load. Check your connection, then open Play again.", true)
    ;(window as any).__play = v; return () => { v.dispose(); view.current = null }
  }, [])
  useEffect(() => { const w = new World(surface, paint, texture); w.kelvin = kelvin; w.crew(crew); w.command(order); w.pen = pen; if (sent && !laid.current) w.lay(sent.drawing); laid.current = true; view.current?.use(w) }, [surface, texture, again])
  useEffect(() => { const v = view.current; if (v) { v.way = { hand, lift, clump }; v.now.rest = hand !== 'bots' } }, [hand, lift, clump, surface, texture, again])
  useEffect(() => { const w = view.current?.now; if (w) { w.paint = paint; w.kelvin = kelvin; w.pen = pen; w.crew(crew) } }, [paint, kelvin, crew, pen])
  useEffect(() => { usePlay.setState({ now: () => ({ surface, paint, texture, kelvin, crew, drawing: view.current?.now.drawing ?? {} }) }) }, [surface, paint, texture, kelvin, crew])
  useLayoutEffect(() => { view.current?.home(hand === 'bots' && order === 'draw') }, [hand === 'bots' && order === 'draw'])
  const w = view.current?.now, pull = view.current?.held.length ? view.current.effort() : 0, give = (o: Order) => { setOrder(o); w?.command(o) }, drawing = hand === 'bots' && order === 'draw'
  const say = hand === 'bots' ? w?.all ? 'Covering the whole surface. Watch them go.' : drawing && w?.busy ? `${w.busy} atom${w.busy === 1 ? '' : 's'} to go.` : ORDERS.find(o => o[0] === order)![2] : hand === 'spray' ? 'Press and hold to rain atoms on that spot.' : hand === 'look' ? 'Drag to turn it round. Pinch or scroll to zoom.' : pull ? `Pulling with ${pull.toFixed(1)} billionths of a newton.` : lift ? 'Grab an atom and pull it up, off the surface.' : 'Grab any atom and push it along. Buried ones pop out on top.'
  return <section className="play" aria-label="Play with atoms">
    <div className="stage" ref={el} role="application" tabIndex={0} aria-label={`3D view of ${METAL_NAMES[surface].toLowerCase()} atoms with ${crew} nanobots. Arrow keys steer the bots.`} onKeyDown={e => { const d = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, 2], ArrowDown: [0, -2] }[e.key]; if (!d || !w) return; e.preventDefault(); const x = w.target[0] + d[0], y = w.target[1] + d[1]; if (w.inside(x, y)) w.point(x, y) }}>{broken && <p className="nogl">This device can't draw 3D right now. Try updating your graphics driver, or turning on hardware acceleration in your browser.</p>}</div>
    {w && <div className="count"><b>{Math.round(w.covered * 100)}%</b> covered<progress max={1} value={w.covered} aria-label="Covered" /></div>}
    <button className="icon fit" aria-label="Fit to view" title="Fit to view" onClick={() => view.current?.home()}><Icon name="fit" /></button>
    <div className="dock">
      <div className="hands" role="group" aria-label="What your finger does">{HANDS.map(([k, n, icon]) => <button key={k} aria-pressed={hand === k} onClick={() => setHand(k)}><Icon name={icon} />{n}</button>)}</div>
      {hand === 'bots' && <div className="tight"><div className="seg" role="group" aria-label="What the bots do">{ORDERS.map(([k, n]) => <button key={k} aria-pressed={order === k} onClick={() => give(k)}>{n}</button>)}</div>{order === 'cover' && <button className="go" disabled={w?.all} onClick={() => w?.coverAll()}>Cover it all</button>}</div>}
      {drawing && <>
        <div className="tight"><div className="seg pens" role="group" aria-label="Pen">{PENS.map(([k, sign, n]) => <button key={k} aria-label={n} title={n} aria-pressed={pen === k} onClick={() => setPen(k)}>{typeof k === 'number' ? <i style={{ height: 1 + 3 * k }} /> : sign}</button>)}</div><button className="toggle" disabled={!w?.strokes.length} onClick={() => w?.undo()}>Undo</button><button className="toggle" onClick={() => w?.wipe()}>Wipe</button></div>
        <form className="tight" onSubmit={e => { e.preventDefault(); if (!words.trim()) return; if (w?.write(words)) (document.activeElement as HTMLElement | null)?.blur(); else useBench.getState().say(/[a-z0-9]/i.test(words) ? "That's too long to fit. Try fewer letters." : 'The bots only know A to Z, numbers and a few signs.', true) }}><input value={words} maxLength={40} placeholder="Type something for them to write" aria-label="What the bots should write" enterKeyHint="go" onChange={e => setWords(e.target.value)} /><button className="go">Write it</button></form></>}
      {hand === 'drag' && <div className="tight"><div className="seg" role="group" aria-label="Which way to pull"><button aria-pressed={!lift} onClick={() => setLift(false)}>Slide</button><button aria-pressed={lift} onClick={() => setLift(true)}>Lift</button></div><button className="toggle" aria-pressed={clump} onClick={() => setClump(!clump)}>Grab a clump</button></div>}
      {(hand === 'spray' || (hand === 'bots' && (order === 'draw' || order === 'cover'))) && <Metals name="Coat with" value={paint} pick={setPaint} />}
      <p className="fine" role="status">{say}</p>
      <details><summary>Change the surface, heat or bots</summary><div>
        <Metals name="Surface" value={surface} pick={setSurface} />
        <div className="seg" role="group" aria-label="Texture">{TEXTURES.map(([k, n]) => <button key={k} aria-pressed={texture === k} onClick={() => setTexture(k)}>{n}</button>)}</div>
        <label className="num"><span>Heat<small>{kelvin < 150 ? 'Atoms stay put' : kelvin < 600 ? 'Loose atoms wander' : kelvin < 1100 ? 'Things get slippery' : 'Things start to melt'}</small></span><input type="range" min={10} max={2000} step={10} value={kelvin} onChange={e => setKelvin(+e.target.value)} /><output>{kelvin - 273} °C</output></label>
        <label className="num"><span>Nanobots</span><input type="range" min={1} max={30} value={crew} onChange={e => setCrew(+e.target.value)} /><output>{crew}</output></label>
        <div className="row"><button onClick={() => setAgain(again + 1)}>Start again</button><span className="fine">Changing the surface starts again too.</span></div></div></details>
      <details><summary>What's real here?</summary><div>
        <p><strong>The atoms are real physics.</strong> Each one feels the others nearby, using a published formula for metals (Sutton and Chen, 1990). It's all slowed down about a trillion times. The colours are how the metal looks as a lump.</p>
        <p><strong>It's rough.</strong> The formula melts metals too cool, the outside edge is held still, and real coatings grow far more slowly than this. Atoms that come loose are pushed back down so they don't drift off, which nothing would really do.</p>
        <p><strong>The nanobots are made up.</strong> Nobody can build one. Labs can push single atoms about with a very sharp needle, though, which is what Slide is like.</p></div></details>
    </div>
  </section>
}
