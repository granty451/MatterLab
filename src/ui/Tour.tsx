import { useEffect } from 'react'
import { openDesign, useDesign } from '../design/store'
import { openLattice, useLattice } from '../lattice/store'
import { openPlay, usePlay } from '../play/store'
import { useSuit } from '../suit/store'
import { useBench } from './store'

export const backToAtoms = () => { useSuit.setState({ open: false }); usePlay.setState({ open: false }); useLattice.setState({ open: false }); useDesign.setState({ open: false }) }
const STEPS: [string, string, string, () => void][] = [
  ['atoms', 'This is built from atoms', 'Drag to spin this one round. Pinch or scroll to zoom in.', () => {}],
  ['play', 'Boss some nanobots about', 'Press and slide over the metal. The swarm runs to wherever you point.', openPlay],
  ['suit', 'Build a suit of armour', 'Spin it round and tap a piece. You can size it to your body and 3D print it.', () => useSuit.setState({ open: true })],
  ['lattice', 'Squash a lattice', 'Drag it down and watch which struts give way. Good ones are light and strong.', openLattice],
  ['design', 'Design your own part', 'Join shapes, cut holes, or bring in a build of your own. Then print it.', openDesign],
]

/** Shows each screen for real, so you can have a go as you pass through. Leaving early keeps you on the screen you liked. */
export function Tour({ at, screen }: { at: number; screen: string }) {
  const set = useBench(s => s.set), [place, title, text] = STEPS[at], last = at === STEPS.length - 1
  useEffect(() => { if (screen !== place) set({ tour: null }) }, [screen, place]) // You went somewhere else, so the card no longer fits.
  const next = () => { backToAtoms(); if (!last) STEPS[at + 1][3](); set({ tour: last ? null : at + 1 }) }
  return <section className="guide tour" aria-label="Quick intro"><ol aria-label={`Step ${at + 1} of ${STEPS.length}`}>{STEPS.map((_, i) => <li key={i} className={i < at ? 'done' : i === at ? 'on' : ''} />)}</ol>
    <div aria-live="polite"><h2>{title}</h2><p>{text}</p></div><div className="row"><button className="go" onClick={next}>{last ? 'Start building' : 'Next'}</button><button className="link" onClick={() => set({ tour: null })}>{at ? 'Stay here' : 'Skip the intro'}</button></div></section>
}
