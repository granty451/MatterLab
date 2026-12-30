import { CC, graphene, tube } from '../core/builders'
import type { V3 } from '../core/structure'

export const CARBON_NAMES: Record<string, string> = { graphene: 'Graphene', tube: 'Nanotube' }
/** How long carbon's bonds come out in the formula that lets them snap, against the measured length it starts from. */
const GROWN = 1.4605 / CC
/** One place in a perfect piece: where it is, which way is outwards, and which places it's joined to. */
export interface Site { p: V3; out: V3; next: number[]; held: boolean }
export interface Piece { sites: Site[]; half: [number, number]; floor: number; /** Middle height and radius of a tube lying along x. */ round?: { z: number; r: number } }

/** A sheet held all round its edge, or a tube held at its left end. The perfect version, which the bots mend towards. */
export function piece(kind: string): Piece {
  const flat = kind === 'graphene', s = flat ? graphene(16, 8) : tube(7, 7, 18), at = s.atoms.map(a => a.p.map(v => v * GROWN)), low = [0, 1, 2].map(k => Math.min(...at.map(p => p[k]))), high = [0, 1, 2].map(k => Math.max(...at.map(p => p[k]))), mid = low.map((v, k) => (v + high[k]) / 2), size = high.map((v, k) => v - low[k])
  const p = at.map(q => q.map((v, k) => v - mid[k])).map(([x, y, z]): V3 => flat ? [x, y, 0] : [z, x, y - size[1] / 2]), half: [number, number] = flat ? [size[0] / 2, size[1] / 2] : [size[2] / 2, size[0] / 2], r = size[0] / 2
  return {
    half, floor: flat ? -11 : -2 * r - 9, round: flat ? undefined : { z: -r, r },
    sites: p.map((a): Site => ({ p: a, out: flat ? [0, 0, 1] : [0, a[1] / r, (a[2] + r) / r], next: p.flatMap((b, j) => b !== a && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1.8 ? [j] : []), held: flat ? Math.abs(a[0]) > half[0] - 1.5 || Math.abs(a[1]) > half[1] - 1.6 : a[0] < 3 - half[0] })),
  }
}
