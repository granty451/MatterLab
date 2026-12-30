import type { V3 } from '../core/structure'
import type { Kernel } from './kernel'
import { measure, type Model } from './models'
import type { Part } from './read'

const FILES = import.meta.glob<string>('./starters/*.glb', { query: '?url', import: 'default', eager: true })
export const starterFile = (name: string) => FILES[`./starters/${name}.glb`]

/** Every object in a ready-made design as a build of its own, where it was placed. */
export function apart(kernel: Kernel, parts: Part[]): { model: Model; at: V3 }[] {
  return [...new Set(parts.map(p => p.piece))].map(name => {
    const mine = parts.filter(p => p.piece === name), ends = mine.map(p => measure(p.points)), lo = [0, 1, 2].map(k => Math.min(...ends.map(e => e.lo[k]))), hi = [0, 1, 2].map(k => Math.max(...ends.map(e => e.lo[k] + e.size[k])))
    return { model: kernel.take(name ?? 'Build', mine), at: lo.map((v, k) => (v + hi[k]) / 2) as V3 }
  })
}
