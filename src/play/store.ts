import { create } from 'zustand'
import { useBench } from '../ui/store'
import { tidyProgram, type Rule } from './program'
import { METAL_NAMES, type Texture } from './world'

/** A surface with either orders for the bots, or what's drawn on it: for each metal, the places it coats. */
export interface Begin { surface: string; paint: string; texture: Texture; kelvin: number; crew: number; rules: Rule[]; drawing: Record<string, number[]> }
/** `begin` is what to start with, when someone sent it. `now` reads what's there, while Play is open. */
export const usePlay = create<{ open: boolean; begin: Begin | null; now: (() => Begin) | null }>(() => ({ open: false, begin: null, now: null }))
/** Checks a setup that came from someone else. */
export function tidyBegin(j: any): Begin {
  const metal = (v: unknown, or: string) => Object.hasOwn(METAL_NAMES, v as string) ? v as string : or, num = (v: unknown, lo: number, hi: number, or: number) => Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v as number))) : or
  return { surface: metal(j.surface, 'Ag'), paint: metal(j.paint, 'Au'), texture: (['bumps', 'grooves', 'rough'] as const).find(t => t === j.texture) ?? 'flat', kelvin: num(j.kelvin, 10, 2000, 50), crew: num(j.crew, 1, 30, 12), rules: tidyProgram(j.rules), drawing: Object.fromEntries(Object.keys(METAL_NAMES).flatMap(el => Array.isArray(j.drawing?.[el]) ? [[el, j.drawing[el].slice(0, 2000).filter(Number.isInteger)]] : [])) }
}
/** Stops the bench turning behind, so the phone only has one thing to draw. */
export const openPlay = (begin: Begin | null = null) => { const b = useBench.getState(); b.set({ look: { ...b.look, spin: false } }); usePlay.setState({ open: true, begin }) }
