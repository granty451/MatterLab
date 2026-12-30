import { useMemo, useState } from 'react'
import { guessSize, moirePeriod, nestedWalls, PROTOS, sites, tubeDiameter, tubeKind, type Proto, type Shape } from '../core/builders'
import { CARDS, MOLECULES, type Recipe } from '../core/recipes'
import { ELEMENTS, prettyFormula } from '../core/structure'
import { Icon } from './icons'
import { useBench, useDoc } from './store'

const FAMILIES = ['All', 'Carbon', 'Nano', 'Metal', 'Semiconductor', 'Ceramic', '2D material', 'Molecule']
type Tab = 'library' | 'nano' | 'crystal'

export function Left({ tab, setTab, done }: { tab: Tab; setTab: (t: Tab) => void; done: () => void }) {
  const level = useBench(s => s.level), tabs: [Tab, string][] = [['library', 'Library'], ['nano', 'Nano'], ...(level > 1 ? [['crystal', 'Crystal'] as [Tab, string]] : [])]
  const now = tab === 'crystal' && level === 1 ? 'library' : tab
  return <aside className="panel left" aria-label="Things to build">
    <div className="tabs" role="tablist">{tabs.map(([k, n]) => <button key={k} role="tab" aria-selected={now === k} onClick={() => setTab(k)}>{n}</button>)}<button className="icon shut" onClick={done} aria-label="Close panel"><Icon name="close" /></button></div>
    <div className="scroll">{now === 'library' ? <Library done={done} /> : now === 'nano' ? <Nano done={done} /> : <Crystal done={done} />}</div>
  </aside>
}

function Library({ done }: { done: () => void }) {
  const make = useBench(s => s.make), doc = useDoc(), [q, setQ] = useState(''), [fam, setFam] = useState('All')
  const items = useMemo(() => {
    const all = [...CARDS.map(c => ({ id: c.id, name: c.name, f: c.formula, fam: c.family, blurb: c.blurb, n: c.props.length, r: { t: 'card', id: c.id } as Recipe })),
      ...MOLECULES.filter(m => m.id !== 'c60').map(m => ({ id: m.id, name: m.name, f: m.formula, fam: 'Molecule', blurb: 'Starting shape for building.', n: 0, r: { t: 'molecule', id: m.id } as Recipe }))]
    const w = q.trim().toLowerCase()
    return all.filter(c => (fam === 'All' || c.fam === fam) && (!w || `${c.name} ${c.f} ${c.fam} ${c.blurb}`.toLowerCase().includes(w)))
  }, [q, fam])
  return <>
    <label className="find"><Icon name="search" size={18} /><input id="find" type="search" placeholder="Search materials" value={q} onChange={e => setQ(e.target.value)} /></label>
    <div className="chips">{FAMILIES.map(f => <button key={f} aria-pressed={fam === f} onClick={() => setFam(f)}>{f}</button>)}</div>
    <ul className="cards">{items.map(c => <li key={c.id}><button aria-current={doc.cardId === c.id && !doc.edited || undefined} onClick={() => { make(c.r); done() }}>
      <b>{prettyFormula(c.f)}</b><span><strong>{c.name}</strong><small>{c.blurb}</small></span></button></li>)}</ul>
    {!items.length && <p className="none">Nothing matches "{q}". Try an element symbol such as Ti, or clear the search.</p>}
  </>
}

const Num = ({ label, value, set, min, max, step = 1, unit, note }: { label: string; value: number; set: (n: number) => void; min: number; max: number; step?: number; unit?: string; note?: string }) =>
  <label className="num"><span>{label}{note && <small>{note}</small>}</span><input type="range" min={min} max={max} step={step} value={value} onChange={e => set(+e.target.value)} aria-label={label} /><output>{value}{unit}</output></label>
const Pick = <T extends string>({ label, value, set, of }: { label: string; value: T; set: (v: T) => void; of: readonly (readonly [T, string])[] }) =>
  <fieldset className="pick"><legend>{label}</legend>{of.map(([k, n]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => set(k)}>{n}</button>)}</fieldset>

const NANO = [['tube', 'Nanotube'], ['nested', 'Nested tubes'], ['particle', 'Nanoparticle'], ['twisted', 'Twisted layers'], ['ribbon', 'Ribbon'], ['graphene', 'Sheet']] as const
function Nano({ done }: { done: () => void }) {
  const make = useBench(s => s.make), [kind, setKind] = useState<typeof NANO[number][0]>('tube')
  const [n, setN] = useState(8), [m, setM] = useState(4), [rep, setRep] = useState(3), [walls, setWalls] = useState(3), [L, setL] = useState(3)
  const [deg, setDeg] = useState(5), [wide, setWide] = useState(6), [edge, setEdge] = useState<'zigzag' | 'armchair'>('zigzag'), [w, setW] = useState(6), [len, setLen] = useState(8), [cap, setCap] = useState(true)
  const [card, setCard] = useState('gold'), [shape, setShape] = useState<Shape>('ball'), [size, setSize] = useState(2.5), [nx, setNx] = useState(10), [ny, setNy] = useState(6)
  const a = Math.max(n, m), b = Math.min(n, m), d = tubeDiameter(a, b)
  const recipe: Recipe = kind === 'tube' ? { t: 'tube', n, m, repeats: rep } : kind === 'nested' ? { t: 'nested', n, m, walls, length: L * 10 } : kind === 'particle' ? { t: 'particle', card, shape, size: size * 10 }
    : kind === 'twisted' ? { t: 'twisted', degrees: deg, diameter: wide * 10 } : kind === 'ribbon' ? { t: 'ribbon', edge, width: w, length: len, hydrogen: cap } : { t: 'graphene', nx, ny }
  const rolled = <><Num label="n" note="steps one way" value={n} set={setN} min={1} max={24} /><Num label="m" note="steps the other way" value={m} set={setM} min={0} max={24} /></>
  return <div className="maker">
    <div className="kinds">{NANO.map(([k, t]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{t}</button>)}</div>
    {kind === 'tube' && <><p>Roll up a sheet of graphene. The two numbers set which way it rolls, and so how wide it is.</p>{rolled}<Num label="Repeats" value={rep} set={setRep} min={1} max={12} />
      <p className="fact"><b>{(d / 10).toFixed(2)} nm</b> wide, {tubeKind(a, b)}. {(a - b) % 3 === 0 ? 'By the simple rule, this one conducts like a metal, or very nearly.' : 'By the simple rule, this one is a semiconductor.'}</p></>}
    {kind === 'nested' && <><p>Tubes inside tubes, like a telescope. Each wall sits about one graphite gap from the next.</p>{rolled}<Num label="Walls" value={walls} set={setWalls} min={2} max={5} /><Num label="Length" value={L} set={setL} min={1} max={10} step={0.5} unit=" nm" />
      <p className="fact">Walls: <b>{nestedWalls(a, b, walls).map(x => `(${x})`).join(' ')}</b></p></>}
    {kind === 'particle' && <><p>Cut a tiny piece out of any crystal in the library.</p>
      <label className="sel">Material<select id="cutfrom" value={card} onChange={e => setCard(e.target.value)}>{CARDS.filter(c => c.structure.kind === 'crystal').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <Pick label="Shape" value={shape} set={setShape} of={[['ball', 'Ball'], ['cube', 'Cube'], ['octahedron', 'Octahedron'], ['rod', 'Rod']]} /><Num label="Width" value={size} set={setSize} min={0.8} max={6} step={0.1} unit=" nm" />
      <p className="fact">A human hair is about 80,000 nm wide, so roughly <b>{(Math.round(80000 / size / 1000) * 1000).toLocaleString()}</b> of these would fit across one.</p></>}
    {kind === 'twisted' && <><p>Lay one graphene sheet on another and turn it. A large pattern appears that neither sheet has alone.</p><Num label="Turn" value={deg} set={setDeg} min={0.5} max={30} step={0.1} unit="°" /><Num label="Width" value={wide} set={setWide} min={2} max={15} step={0.5} unit=" nm" />
      <p className="fact">Pattern repeats every <b>{(moirePeriod(deg) / 10).toFixed(1)} nm</b>.{moirePeriod(deg) > wide * 10 && ' Make it wider to see a whole repeat.'}</p></>}
    {kind === 'ribbon' && <><p>A strip of graphene. The shape of its edge changes how it conducts.</p><Pick label="Edge" value={edge} set={setEdge} of={[['zigzag', 'Zigzag'], ['armchair', 'Armchair']]} /><Num label="Width" value={w} set={setW} min={2} max={24} unit=" rows" /><Num label="Length" value={len} set={setLen} min={1} max={24} /><label className="tick"><input id="cap" type="checkbox" checked={cap} onChange={e => setCap(e.target.checked)} />Cap the edges with hydrogen</label></>}
    {kind === 'graphene' && <><p>A flat sheet of carbon, one atom thick, that repeats forever sideways.</p><Num label="Across" value={nx} set={setNx} min={1} max={40} /><Num label="Up" value={ny} set={setNy} min={1} max={24} /><p className="fact"><b>{(nx * .246).toFixed(1)} × {(ny * .426).toFixed(1)} nm</b></p></>}
    <button className="go" onClick={() => { make(recipe); done() }}>Build it</button>
    <p className="fine">These are clean, perfect shapes. MatterLab hasn't worked out whether they'd hold together, so they're marked "Plausible, not calculated". Press Simulate afterwards to pull, heat or twist one.</p>
  </div>
}

function Crystal({ done }: { done: () => void }) {
  const make = useBench(s => s.make), [p, setP] = useState<Proto>('rocksalt'), [els, setEls] = useState(['Mg', 'O', 'O']), [own, setOwn] = useState<number | null>(null), [n, setN] = useState(3)
  const k = sites(p), use = els.slice(0, k.length), guess = guessSize(p, use), a = own ?? guess
  return <div className="maker">
    <p>Choose a pattern and put elements in its seats. You can make things here that nobody has ever made, so the result is always an untested idea.</p>
    <label className="sel">Pattern<select id="proto" value={p} onChange={e => { setP(e.target.value as Proto); setOwn(null) }}>{Object.entries(PROTOS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></label>
    {k.map((s, i) => <label className="sel" key={s}>Seat {s}<select id={`seat${s}`} value={els[i]} onChange={e => { setEls(els.map((x, j) => j === i ? e.target.value : x)); setOwn(null) }}>{ELEMENTS.slice(0, 94).map(e => <option key={e.sym} value={e.sym}>{e.sym} {e.name}</option>)}</select></label>)}
    <label className="sel">Box size, Å<input id="boxsize" type="number" min={1} max={30} step={0.01} value={a} onChange={e => setOwn(+e.target.value)} /></label>
    <p className="fact">{own === null ? 'Guessed from how big the atoms are. The real size will differ.' : <>You set this size. <button className="link" onClick={() => setOwn(null)}>Go back to the guess ({guess} Å)</button></>}</p>
    <Num label="Copies each way" value={n} set={setN} min={1} max={8} />
    <button className="go" onClick={() => { make({ t: 'lattice', proto: p, els: use, a, repeat: [n, n, n] }); done() }}>Build it</button>
  </div>
}
