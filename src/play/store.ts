import { create } from 'zustand'
import { useBench } from '../ui/store'

export const usePlay = create<{ open: boolean }>(() => ({ open: false }))
/** Stops the bench turning behind, so the phone only has one thing to draw. */
export const openPlay = () => { const b = useBench.getState(); b.set({ look: { ...b.look, spin: false } }); usePlay.setState({ open: true }) }
