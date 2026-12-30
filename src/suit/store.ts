import type { Move } from './moves'
import { create } from 'zustand'
import type { Recipe } from '../core/recipes'
import { useBench } from '../ui/store'
import { guess, LIMITS, PIECES, type Body, type PieceId, type Role } from './armour'
import { PRINTERS, type PrinterId } from './print'

export const PAINTS: [string, Record<Role, string>][] = [
  ['Teal and copper', { main: '#07434d', trim: '#c4794a', light: '#ffb84d' }], ['Graphite', { main: '#3b4147', trim: '#b9bfc4', light: '#ffc400' }], ['Midnight', { main: '#16305c', trim: '#c9d2da', light: '#7fe0ff' }],
  ['Jade', { main: '#0f5b49', trim: '#c98f4a', light: '#c9ffd8' }], ['Bare metal', { main: '#a9adb1', trim: '#74797e', light: '#e6f6ff' }],
]
/** What you find when you zoom in. Each one is a normal MatterLab structure. */
export const METALS: [string, string, Recipe][] = [
  ['Nanotubes', 'Three carbon tubes, one inside another', { t: 'nested', n: 6, m: 3, walls: 3, length: 34 }], ['Graphene', 'A sheet of carbon one atom thick', { t: 'graphene', nx: 8, ny: 5 }],
  ['Gold', 'A gold crystal 2.4 nm across', { t: 'particle', card: 'gold', shape: 'octahedron', size: 24 }], ['Nickel', 'A nickel crystal 2 nm across', { t: 'particle', card: 'nickel', shape: 'cube', size: 20 }],
]
const ALL = PIECES.map(p => p[0]), SAVE = 'matterlab.suit'
interface Kept { body: Body; on: PieceId[]; colours: Record<Role, string>; printer: PrinterId; metal: number }
interface State extends Kept { open: boolean; chosen: PieceId | null; apart: number; move: Move; set: (p: Partial<State>) => void; toggle: (p: PieceId) => void }

/** Reads the saved suit, and falls back to the usual one for anything missing or odd. */
export function tidy(raw: unknown): Kept {
  const j = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>, body = guess(178), paint = { ...PAINTS[0][1] }
  for (const k of Object.keys(LIMITS) as (keyof Body)[]) { const v = j.body?.[k], [lo, hi] = LIMITS[k]; if (Number.isFinite(v)) body[k] = Math.max(lo, Math.min(hi, v)) }
  for (const k of Object.keys(paint) as Role[]) if (/^#[0-9a-f]{6}$/i.test(j.colours?.[k])) paint[k] = j.colours[k]
  return { body, colours: paint, on: Array.isArray(j.on) ? ALL.filter(p => j.on.includes(p)) : [...ALL], printer: Object.hasOwn(PRINTERS, j.printer) ? j.printer : 'common', metal: METALS[j.metal] ? +j.metal : 0 }
}
const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVE) ?? 'null') } catch { return null } })()

export const useSuit = create<State>((set, get) => ({
  ...tidy(saved), open: false, chosen: null, apart: 0, move: 'stand', set: p => set(p),
  toggle: p => { const on = get().on.includes(p); set({ on: on ? get().on.filter(x => x !== p) : ALL.filter(x => x === p || get().on.includes(x)), chosen: on ? null : p }) },
}))
useSuit.subscribe(({ body, on, colours, printer, metal }) => { try { localStorage.setItem(SAVE, JSON.stringify({ body, on, colours, printer, metal })) } catch { /* private window or full: the suit still works */ } })
// Opening a file or building something else goes back to the atoms.
useBench.subscribe((s, p) => { if (s.steps !== p.steps && useSuit.getState().open) useSuit.setState({ open: false }) })
