import { useEffect, useRef, useState } from 'react'
import { readLink, regrow, shrink, writeLink } from '../core/link'
import { fetchModels, pack } from '../design/models'
import { starterOf } from '../design/shapes'
import { modelKeys, openDesign, useDesign } from '../design/store'
import { openLattice, tidyDesign, useLattice } from '../lattice/store'
import { openPlay, tidyBegin, usePlay } from '../play/store'
import { tidy as tidySuit, useSuit } from '../suit/store'
import { Icon } from './icons'
import { useBench } from './store'

const SITE = 'https://granty451.github.io/MatterLab/'
interface Way {
  /** Where this screen keeps your own work, and what opening someone else's does to it. */
  saved?: string; swaps?: string
  /** Anything about the link its sender should know, and what to do when the build won't fit in one. */
  note?: string; big?: string
  /** What goes in the link, or null when there's nothing to send. */
  get: () => object | null | Promise<object | null>; put: (data: any) => void
}
const later = 'Undo brings yours back, until you close MatterLab.'
const WAYS: Record<string, Way> = {
  atoms: {
    saved: 'matterlab.bench', swaps: `It replaces the atoms on your bench. ${later}`, big: 'Use File, then Save project, and send them that file. They open it from the same menu.',
    get: () => { const st = useBench.getState(), { doc } = st.steps[st.at]; return doc.s.atoms.length ? shrink(doc) : null }, put: d => { const doc = regrow(d); useBench.getState().load(doc, `Shared: ${doc.name}`) },
  },
  suit: {
    saved: 'matterlab.suit', swaps: "It replaces the pieces and paint on your suit. Your measurements stay as they are.", note: 'It has your pieces and paint. Your body measurements are left out.',
    get: () => { const { on, colours, metal } = useSuit.getState(); return { on, colours, metal } }, put: ({ on, colours, metal }) => { const { body, printer } = useSuit.getState(); useSuit.setState({ ...tidySuit({ on, colours, metal, body, printer }), chosen: null, apart: 0, open: true }) },
  },
  lattice: { saved: 'matterlab.lattice', swaps: "It replaces the lattice you've set up. A prediction you've locked in stays.", get: () => useLattice.getState().design, put: d => { useLattice.setState({ design: tidyDesign(d) }); openLattice() } },
  design: {
    saved: 'matterlab.design', swaps: `It replaces what's on your bed. ${later}`, big: "That's normal if it has a build you brought in from a file. Use Save it, under Shapes, and send them that file. They open it with Open one.",
    // The ready-made builds are in everyone's copy already, so a link only has to name them.
    get: async () => { const { shapes } = useDesign.getState(), own = modelKeys(shapes).filter(k => !starterOf(k)); await fetchModels(own); return shapes.length ? { shapes, models: pack(own) } : null }, put: d => { openDesign(); useDesign.setState({ incoming: d }) },
  },
  play: { note: "Their bots build your drawing again from scratch. Holes you dug and atoms you moved aren't in it.", get: () => usePlay.getState().now?.() ?? null, put: d => openPlay(tidyBegin(d)) },
}
export const leave = () => { for (const s of [useSuit, usePlay, useLattice, useDesign]) (s as typeof usePlay).setState({ open: false }) }
const where = () => useSuit.getState().open ? 'suit' : usePlay.getState().open ? 'play' : useLattice.getState().open ? 'lattice' : useDesign.getState().open ? 'design' : 'atoms'
const say = (text: string, bad?: boolean) => useBench.getState().say(text, bad), oops = (e: unknown) => say((e as Error)?.message || "That didn't work.", true)
const kept = (k?: string) => { try { return !!k && localStorage.getItem(k) !== null } catch { return false } }

/** The Share button, and whatever arrives in a link someone else made with it. */
export function Share() {
  const [out, setOut] = useState<{ way: Way; link: string | null } | null>(null), [got, setGot] = useState<{ kind: string; data: any } | null>(null)
  const make = async () => { try { const kind = where(), way = WAYS[kind], data = await way.get(); if (!data) return say("There's nothing here to share yet.", true); const end = await writeLink(kind, data); setOut({ way, link: end && SITE + end }) } catch (e) { oops(e) } }
  // Lets the old screen close first, so one that's already open starts afresh.
  const open = ({ kind, data }: { kind: string; data: any }) => { setGot(null); leave(); setTimeout(() => { try { WAYS[kind].put(data); say('Opened the build you were sent') } catch (e) { oops(e) } }) }
  useEffect(() => {
    const look = async () => {
      const { hash, pathname, search } = location
      try {
        const g = readLink(hash); if (hash.startsWith('#b=')) history.replaceState(null, '', pathname + search) // So reloading later doesn't bring it back over your changes.
        const j = await g; if (!j) return; if (!Object.hasOwn(WAYS, j.kind)) throw new Error('That link was made by a newer version of MatterLab.')
        setOut(null); if (kept(WAYS[j.kind].saved)) setGot(j); else open(j)
      } catch (e) { oops(e) }
    }
    void look(); addEventListener('hashchange', look); return () => removeEventListener('hashchange', look)
  }, [])
  return <>
    <button className="file" onClick={make}>Share</button>
    {out && <Box title={out.link ? 'Share this build' : 'Too big for a link'} close={() => setOut(null)}>{out.link ? <Send link={out.link} note={out.way.note} /> : <p>{out.way.big ?? 'Try a smaller one.'}</p>}</Box>}
    {got && <Box title="Someone sent you a build" close={() => setGot(null)}><p>{WAYS[got.kind].swaps}</p><div className="row"><button className="go" onClick={() => open(got)}>Open it</button><button onClick={() => setGot(null)}>Keep mine</button></div></Box>}
  </>
}

function Send({ link, note }: { link: string; note?: string }) {
  const box = useRef<HTMLInputElement>(null)
  const copy = () => navigator.clipboard.writeText(link).then(() => say('Link copied'), () => { box.current!.select(); say('Copy the link from the box.', true) })
  const send = () => navigator.share({ title: 'MatterLab', url: link }).catch(e => { if (e.name !== 'AbortError') void copy() })
  return <>
    <p>Anyone with this link can open a copy in their browser. Yours stays as it is.{note && ` ${note}`}</p>
    <input ref={box} readOnly value={link} aria-label="Link to this build" onFocus={e => e.target.select()} />
    <div className="row">{'share' in navigator && matchMedia('(pointer: coarse)').matches ? <><button className="go" onClick={send}>Send it</button><button onClick={copy}>Copy link</button></> : <button className="go" onClick={copy}>Copy link</button>}</div>
    {link.length > 2000 && <p className="fine">It's a long link, because the whole build is inside it. Some chat apps cut long links short, so if it won't open for them, try email.</p>}
  </>
}

function Box({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDialogElement>(null); useEffect(() => { box.current!.showModal() }, [])
  return <dialog ref={box} className="table share" onClose={close} onClick={e => { if (e.target === box.current) close() }} aria-label={title}><div className="in"><div className="now"><p><strong>{title}</strong></p><button className="icon" onClick={close} aria-label="Close"><Icon name="close" /></button></div>{children}</div></dialog>
}
