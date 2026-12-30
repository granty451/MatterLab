import type { V3 } from '../core/structure'
import { METALS } from '../sim/models'

export type Make = 'wall' | 'tower' | 'ring' | 'patch' | 'tray'
/** One order: get this metal from here, and make this with it there. Plain JSON, so it can be saved or sent. */
export interface Rule { /** A metal, or 'any'. */ el: string; /** The tray, or whatever is lying on top of the surface. */ from: 'tray' | 'top'; make: Make; /** The middle of it, Å. */ x: number; y: number; turn: boolean; big: 1 | 2 | 3 }
/** A place in a build where one atom goes. `el` is null when any metal will do. */
export interface Slot { p: V3; el: string | null; rule: number; /** The places it rests on. */ on: Slot[]; state: 'open' | 'done' | 'wrong'; tries: number }
export const MAKES: Make[] = ['wall', 'tower', 'ring', 'patch', 'tray'], RULES = 6

/** Makes a list of orders from anything at all, dropping what makes no sense. */
export function tidyProgram(v: unknown): Rule[] {
  const num = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? Math.max(-60, Math.min(60, n)) : 0
  return (Array.isArray(v) ? v : []).filter(r => r && typeof r === 'object' && MAKES.includes(r.make) && (r.el === 'any' || Object.hasOwn(METALS, r.el))).slice(0, RULES).map(r => {
    const from = r.make === 'tray' ? 'top' : r.el === 'any' || r.from === 'top' ? 'top' : 'tray' // The tray only hands out a metal you name.
    return { el: r.el, from, make: r.make, x: num(r.x), y: num(r.y), turn: r.turn === true, big: r.big === 1 || r.big === 3 ? r.big : 2 }
  })
}

/** Every place the orders want filled, bottom layer first and from the middle out. Where two builds overlap, the earlier order wins. Each layer sits in the dips of the one below, so it is one atom narrower. */
export function layOut(rules: Rule[], w: { d: number; half: readonly [number, number]; wide: number; deep: number }) {
  const all = new Map<string, Slot>()
  rules.forEach((r, rule) => {
    if (r.make === 'tray') return
    const k = r.big - 1, side = { wall: 3, tower: [3, 5, 7][k], patch: [5, 9, 13][k], ring: 2 * Math.min([3, 5, 6][k], (Math.min(w.wide, w.deep) - 1) >> 1) + 1 }[r.make], long = r.make === 'wall' ? [7, 13, 19][k] : side, high = { wall: 3, tower: 4, patch: 1, ring: 1 }[r.make]
    const n = Math.min(r.turn ? side : long, w.wide), m = Math.min(r.turn ? long : side, w.deep), start = (v: number, half: number, n: number, most: number) => Math.max(0, Math.min(most - n, Math.round((v + half) / w.d - 1.5 - (n - 1) / 2))), i0 = start(r.x, w.half[0], n, w.wide), j0 = start(r.y, w.half[1], m, w.deep), mid = [(n - 1) / 2, (m - 1) / 2]
    for (let l = 0; l < Math.min(high, n, m); l++) {
      const row: [number, string, Slot][] = []
      for (let i = 0; i < n - l; i++) for (let j = 0; j < m - l; j++) {
        const u = i + l / 2, v = j + l / 2, far = Math.hypot(u - mid[0], v - mid[1]); if (r.make === 'ring' && Math.abs(far - mid[0]) >= 0.5) continue
        const U = 2 * (i0 + u), V = 2 * (j0 + v), key = `${l},${U},${V}`; if (all.has(key)) continue
        const on = l ? [[-1, -1], [-1, 1], [1, -1], [1, 1]].flatMap(([a, b]) => all.get(`${l - 1},${U + a},${V + b}`) ?? []) : []
        row.push([far, key, { p: [(U / 2 + 1.5) * w.d - w.half[0], (V / 2 + 1.5) * w.d - w.half[1], (l + 1) * w.d / Math.SQRT2], el: r.el === 'any' ? null : r.el, rule, on, state: 'open', tries: 0 }])
      }
      for (const [, key, s] of row.sort((a, b) => a[0] - b[0])) all.set(key, s)
    }
  })
  return all
}

/** Two metals to work with that show up against the surface. The first is close to it in size, so tall builds stand up. */
export const pair = (surface: string) => ({ Ag: ['Au', 'Cu'], Au: ['Ag', 'Cu'], Pt: ['Au', 'Cu'], Cu: ['Ni', 'Au'], Ni: ['Cu', 'Au'] }[surface]!)
/** Orders to try. `mix` means there should be loose atoms lying about first. */
export const READY: { name: string; mix?: boolean; rules: (surface: string, half: readonly [number, number]) => Rule[] }[] = [
  { name: 'Wall', rules: s => [{ el: pair(s)[0], from: 'tray', make: 'wall', x: 0, y: 0, turn: false, big: 2 }] },
  { name: 'Fort', rules: s => [{ el: pair(s)[0], from: 'tray', make: 'tower', x: 0, y: 0, turn: false, big: 1 }, { el: pair(s)[1], from: 'tray', make: 'ring', x: 0, y: 0, turn: false, big: 3 }] },
  { name: 'Sort', mix: true, rules: (s, [x]) => pair(s).map((el, i) => ({ el, from: 'top', make: 'tower', x: (i - 0.5) * x, y: 0, turn: false, big: 1 })) },
  { name: 'Clear up', rules: () => [{ el: 'any', from: 'top', make: 'tray', x: 0, y: 0, turn: false, big: 2 }] }
]
