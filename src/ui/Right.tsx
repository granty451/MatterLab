import { useEffect, useState } from 'react'
import { duplicate, repeatCell, wrap } from '../core/builders'
import { EVIDENCE, evidence, offBy, reality, REALITY, readable, type Prop } from '../core/evidence'
import { cellLengths } from '../core/io'
import { CARDS, fromRecipe, niceRepeat } from '../core/recipes'
import { add, centre, counts, density, ELEMENT, formula, sub, type Cell, type V3 } from '../core/structure'
import { cmd, measured } from './Bench'
import { Icon, Mark } from './icons'
import { bondsOf, checksOf, useBench, useDoc } from './store'

const show = (v: number) => Math.abs(v) >= 1000 ? v.toLocaleString() : String(+v.toPrecision(5))
export function Right({ done, table }: { done: () => void; table: (swap: boolean) => void }) {
  const b = useBench(), doc = useDoc(), s = b.preview ?? doc.s, checks = checksOf(doc.s), real = reality(doc.start, doc.edited, checks), card = CARDS.find(c => c.id === doc.cardId)
  const [open, setOpen] = useState(false), rho = density(s)
  useEffect(() => { if (open && b.guide !== null) useBench.setState({ seenLabel: true }) }, [open, b.guide])
  return <aside className="panel right" aria-label="About this structure"><div className="scroll">
    <button className="icon shut" onClick={done} aria-label="Close panel"><Icon name="close" /></button>
    <input id="docname" className="title" value={doc.name} aria-label="Name" onChange={e => b.rename(e.target.value)} />
    <p className="formula">{s.atoms.length ? <>{formula(s, true)} <span>{s.atoms.length.toLocaleString()} atom{s.atoms.length === 1 ? '' : 's'}</span></> : <span>Nothing here yet</span>}</p>
    {!!s.atoms.length && <button className={`stamp ${real}`} aria-expanded={open} onClick={() => setOpen(!open)}><Mark kind={real} size={22} /><span><small>How real is this?</small><strong>{REALITY[real].name}</strong></span><Icon name="chevron" /></button>}
    {open && <div className="why"><p>{REALITY[real].means}</p><p>{doc.how}</p>{doc.edited && card && <p>It started as {card.name.toLowerCase()}, and you've changed it since.</p>}<p className="fine">MatterLab sets this from where the structure came from. Nobody can switch it by hand, including any AI.</p></div>}
    {b.selection.size > 0 && <Chosen table={table} />}
    {b.tool === 'measure' && <section><h3>Measure</h3><p>{measured(s, b.measure) ? <b className="big">{measured(s, b.measure)}</b> : b.measure.length ? 'Now tap a second atom.' : 'Tap two atoms for a distance, three for an angle, four for a twist.'}</p></section>}
    {b.tool === 'bond' && <section><h3>Bond</h3><p>{b.measure.length ? 'Now tap the other atom.' : 'Tap two atoms to join them, or to cut the bond between them.'} MatterLab draws a bond when two atoms are close enough. That's a drawing rule, not a calculation.</p></section>}
    {checks.length > 0 && !!s.atoms.length && <section><h3>Shape checks</h3><ul className="checks">{checks.map(c => <li key={c.title} className={c.level}><button onClick={() => b.set({ selection: new Set(c.atoms), tool: 'select' })}><strong>{c.title}</strong><small>{c.detail}</small></button></li>)}</ul><p className="fine">These only look at distances and bond counts. They can't tell you it's stable.</p></section>}
    {card && <Numbers props={card.props} note={card.note} name={card.name} edited={doc.edited} />}
    {s.cell && <section><h3>Box</h3><dl>{rho !== null && <><dt>Density of this drawing</dt><dd>{rho.toFixed(2)} g/cm³</dd></>}{Object.entries(cellLengths(s.cell)).map(([k, v]) => (b.level > 1 || k.length === 1) && <div key={k}><dt>{({ a: 'Side a', b: 'Side b', c: 'Side c', alpha: 'Angle α', beta: 'Angle β', gamma: 'Angle γ' } as any)[k]}</dt><dd>{v.toFixed(k.length === 1 ? 3 : 1)}{k.length === 1 ? ' Å' : '°'}</dd></div>)}</dl>{b.level > 1 && <Box cell={s.cell} />}</section>}
    {b.level > 1 && !!s.atoms.length && <section><h3>What's in it</h3><dl>{[...counts(s)].map(([e, n]) => <div key={e}><dt>{ELEMENT[e].name}</dt><dd>{n.toLocaleString()} ({(n / s.atoms.length * 100).toFixed(1)}%)</dd></div>)}<div><dt>Bonds drawn</dt><dd>{bondsOf(doc.s).length.toLocaleString()}</dd></div></dl></section>}
    {b.steps.length > 1 && b.level > 1 && <section><h3>History</h3><ol className="steps">{b.steps.map((x, i) => <li key={i}><button aria-current={i === b.at || undefined} className={i > b.at ? 'later' : ''} onClick={() => b.jump(i)}>{x.label}</button></li>).slice(-30)}</ol></section>}
    {b.level === 1 && !!s.atoms.length && <p className="fine deeper">Want exact positions, box size and history? <button className="link" onClick={() => b.set({ level: 2 })}>Switch to Intermediate</button></p>}
  </div></aside>
}

function Chosen({ table }: { table: (swap: boolean) => void }) {
  const b = useBench(), s = useDoc().s, sel = s.atoms.filter(a => b.selection.has(a.id)); if (!sel.length) return null
  const one = sel.length === 1 ? sel[0] : null, mid = centre(sel)
  const go = (k: number, x: number) => { if (!Number.isFinite(x)) return; const d: V3 = [0, 0, 0]; d[k] = x - mid[k]; if (d[k]) b.edit(`Moved ${sel.length} atom${one ? '' : 's'}`, { ...s, atoms: s.atoms.map(a => b.selection.has(a.id) ? { ...a, p: add(a.p, d) } : a) }) }
  const turn = (axis: number, deg: number) => { const t = deg * Math.PI / 180, [i, j] = [(axis + 1) % 3, (axis + 2) % 3]; b.edit(`Turned ${sel.length} atoms`, { ...s, atoms: s.atoms.map(a => { if (!b.selection.has(a.id)) return a; const d = sub(a.p, mid), p = [...d] as V3; p[i] = d[i] * Math.cos(t) - d[j] * Math.sin(t); p[j] = d[i] * Math.sin(t) + d[j] * Math.cos(t); return { ...a, p: add(p, mid) } }) }) }
  return <section className="chosen"><h3>{one ? `${ELEMENT[one.el].name} atom` : `${sel.length.toLocaleString()} atoms chosen`}</h3>
    <div className="row"><button onClick={() => table(true)}><Icon name="grid" size={18} />Change element</button><button onClick={() => { const r = duplicate(s, b.selection, [2.5, 0, 0]); b.edit(`Copied ${sel.length} atom${one ? '' : 's'}`, r.s, r.ids) }}><Icon name="copy" size={18} />Duplicate</button><button className="danger" onClick={cmd.remove}><Icon name="trash" size={18} />Delete</button></div>
    {b.level > 1 && <div className="xyz">{(['x', 'y', 'z'] as const).map((n, k) => <label key={n}>{n}<Field id={`pos${n}`} value={mid[k]} set={v => go(k, v)} /></label>)}<span>Å{one ? '' : ', middle of the group'}</span></div>}
    {b.level > 1 && !one && <div className="row">{(['x', 'y', 'z'] as const).map((n, k) => <button key={n} onClick={() => turn(k, 15)}>Turn 15° about {n}</button>)}</div>}
  </section>
}
function Field({ id, value, set }: { id: string; value: number; set: (v: number) => void }) {
  const [t, setT] = useState<string | null>(null), send = () => { if (t !== null) { set(parseFloat(t)); setT(null) } }
  return <input id={id} inputMode="decimal" value={t ?? value.toFixed(3)} onChange={e => setT(e.target.value)} onBlur={send} onKeyDown={e => { if (e.key === 'Enter') send(); if (e.key === 'Escape') setT(null) }} />
}
function Box({ cell }: { cell: Cell }) {
  const b = useBench(), doc = useDoc(), card = CARDS.find(c => c.id === doc.cardId), [n, setN] = useState<V3>([2, 2, 2])
  const grow = () => { const k = n.map((v, i) => doc.s.pbc[i] ? v : 1) as V3; if (k[0] * k[1] * k[2] * doc.s.atoms.length > 60000) return b.say('That would be more than 60,000 atoms. Try fewer copies.', true); const r = doc.recipe // More copies of an untouched crystal are still that crystal, so it keeps its label.
    if (!doc.edited && (r?.t === 'lattice' || (r?.t === 'card' && card?.structure.kind === 'crystal'))) { const was = r.t === 'card' ? niceRepeat(card!) : r.repeat; b.load({ ...fromRecipe({ ...r, repeat: (r.repeat ?? was).map((v, i) => v * k[i]) as V3 }), name: doc.name }, `Repeated ${k.join(' × ')}`) }
    else { b.edit(`Repeated ${k.join(' × ')}`, repeatCell(doc.s, k), []); cmd.fit() } }
  const resize = (i: number, j: number, v: number) => { if (!Number.isFinite(v)) return; const c = cell.map(r => [...r]) as Cell; c[i][j] = v; const det = c[0][0] * (c[1][1] * c[2][2] - c[1][2] * c[2][1]) - c[0][1] * (c[1][0] * c[2][2] - c[1][2] * c[2][0]) + c[0][2] * (c[1][0] * c[2][1] - c[1][1] * c[2][0]); if (Math.abs(det) < 1) return b.say('That would squash the box flat.', true); b.edit('Changed the box', { ...doc.s, cell: c }) }
  return <><div className="xyz">{n.map((v, i) => <label key={i}>{'abc'[i]}<input id={`rep${i}`} type="number" min={1} max={12} disabled={!doc.s.pbc[i]} value={doc.s.pbc[i] ? v : 1} onChange={e => setN(n.map((x, k) => k === i ? Math.max(1, Math.min(12, +e.target.value || 1)) : x) as V3)} /></label>)}<button onClick={grow}>Repeat</button></div>
    {b.level > 2 && <><h4>Box vectors, Å</h4><div className="matrix">{cell.map((r, i) => r.map((v, j) => <Field key={`${i}${j}`} id={`cell${i}${j}`} value={v} set={x => resize(i, j, x)} />))}</div><div className="row"><button onClick={() => b.edit('Moved atoms back inside the box', wrap(doc.s))}>Move atoms inside the box</button></div></>}</>
}

function Numbers({ props, note, name, edited }: { props: Prop[]; note?: string; name: string; edited: boolean }) {
  const [open, setOpen] = useState<number | null>(null); useEffect(() => setOpen(null), [props])
  return <section><h3>{edited ? `Numbers for unchanged ${name.toLowerCase()}` : 'Known numbers'}</h3>
    {edited && <p className="fine">You've changed the structure, so these no longer describe what's on your bench.</p>}
    {note && <p className="note">{note}</p>}
    {!props.length && <p>No number here has a source good enough to show, so there isn't one.</p>}
    <ul className="props">{props.map((p, i) => { const e = evidence(p, props), off = offBy(p, props); return <li key={i} className={e}><button aria-expanded={open === i} onClick={() => { setOpen(open === i ? null : i); useBench.setState({ seenSource: true }) }}><Mark kind={e} /><span>{p.label}</span><b>{p.value.map(show).join('–')}<small>{p.unit}</small></b></button>
      {open === i && <div className="source"><p><strong>{EVIDENCE[e].name}.</strong> {EVIDENCE[e].means}</p>{p.conditions && <p>Conditions: {p.conditions}.</p>}{off !== null && <p>{off === 0 ? 'Falls inside the measured range.' : `${Math.abs(off).toFixed(1)}% ${off > 0 ? 'above' : 'below'} the measured value.`}</p>}
        {p.source.via === 'Wikipedia' ? <><p>Original source: {p.source.primary.doi ? <a href={`https://doi.org/${p.source.primary.doi}`} target="_blank" rel="noreferrer">{p.source.primary.text}</a> : p.source.primary.text}</p><blockquote>{readable(p.quote!)}</blockquote><p className="fine">Read from Wikipedia, <a href={`https://en.wikipedia.org/w/index.php?oldid=${p.source.revision}`} target="_blank" rel="noreferrer">{p.source.page}</a>, which cites that source. A script confirmed the number is on that page. Nobody has opened the original yet.</p></>
          : <p>Materials Project entry {p.source.id}, dataset {p.source.version}, {p.source.licence}. Calculated with density functional theory for a perfect crystal at absolute zero.</p>}
        <p className="fine">{p.aiReview ? `Second check: ${(p.aiReview as any).verdict}.` : 'Second check: waiting. No independent reviewer has signed this off.'}</p></div>}</li> })}</ul>
    <ul className="legend">{(['measured', 'checked', 'calculated'] as const).map(k => <li key={k} className={k}><Mark kind={k} size={13} />{EVIDENCE[k].name}</li>)}</ul>
  </section>
}
