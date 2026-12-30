import Module, { type CrossSection, type Manifold, type ManifoldToplevel } from 'manifold-3d'
import type { Mesh as Solid } from '../suit/shell'
import { gear, KINDS, OUTLINES, type Shape } from './shapes'

/** A surface to draw. `loose` means it's in the shape's own position, so moving the shape doesn't change it. */
export interface Skin { id: number; key: string; points: Float32Array; faces: Uint32Array; loose: boolean }
const ROUND = 64

/** Cuts and joins solids, using the Manifold library. Its results are always closed, which is what a printer needs. */
export class Kernel {
  private plain = new Map<string, Manifold>(); private skins = new Map<number, Skin>(); private bin: { delete(): void }[] = []
  private constructor(private m: ManifoldToplevel) {}
  static async load(wasm: ArrayBuffer | Uint8Array) {
    // The library's types leave out wasmBinary, but it's how you hand it a file you already have.
    const m = await Module({ wasmBinary: wasm } as unknown as Parameters<typeof Module>[0]); m.setup(); return new Kernel(m)
  }
  /** The library's memory isn't cleaned up for us, so everything made on the way goes in the bin. */
  private use<T extends { delete(): void }>(x: T): T { this.bin.push(x); return x }
  private empty() { for (const x of this.bin) x.delete(); this.bin = [] }

  private flat(s: Shape): CrossSection {
    const { CrossSection } = this.m, [w, d] = s.size, use = <T extends { delete(): void }>(x: T) => this.use(x)
    if (s.kind === 'tube') return use(use(CrossSection.circle(0.5, ROUND)).scale([w, d]))
    if (s.kind === 'box') { const r = Math.min(s.round, w / 2 - 0.01, d / 2 - 0.01); return r > 0.05 ? use(use(CrossSection.square([w - 2 * r, d - 2 * r], true)).offset(r, 'Round', 2, ROUND)) : use(CrossSection.square([w, d], true)) }
    if (s.kind === 'gear') return use(use(CrossSection.nonZero([gear(s.teeth, w)])).scale([1, d / w]))
    return use(use(CrossSection.nonZero([s.outline ?? OUTLINES[s.kind]!])).scale([w, d]))
  }
  private build(s: Shape): Manifold {
    const { Manifold, CrossSection } = this.m, [w, d, h] = s.size, use = <T extends { delete(): void }>(x: T) => this.use(x)
    if (s.kind === 'ball') return use(Manifold.sphere(0.5, ROUND)).scale([w, d, h])
    if (s.kind === 'cone') return use(Manifold.cylinder(h, 0.5, 0, ROUND, true)).scale([w, d, 1])
    if (s.kind === 'ramp') return Manifold.hull([[-w / 2, -d / 2, -h / 2], [w / 2, -d / 2, -h / 2], [-w / 2, d / 2, -h / 2], [w / 2, d / 2, -h / 2], [w / 2, -d / 2, h / 2], [w / 2, d / 2, h / 2]])
    if (s.kind === 'ring') { const r = Math.min(h / 2, w / 4 - 0.01); return use(use(use(use(CrossSection.circle(1, ROUND / 2)).scale([r, h / 2])).translate([w / 2 - r, 0])).revolve(ROUND)).scale([1, d / w, 1]) }
    const flat = this.flat(s), full = use(flat.extrude(h, 0, 0, 1, true)); if (!KINDS[s.kind][2] || !s.wall || s.wall >= h) return full.translate([0, 0, 0])
    const inner = use(flat.offset(-s.wall, 'Round', 2, ROUND)); return inner.isEmpty() ? full.translate([0, 0, 0]) : full.subtract(use(use(inner.extrude(h)).translate([0, 0, s.wall - h / 2])))
  }
  private own = (s: Shape) => JSON.stringify([s.kind, s.size, s.round, s.wall, s.kind === 'gear' && s.teeth, s.outline])
  private base(s: Shape) { const k = this.own(s); let m = this.plain.get(k); if (!m) this.plain.set(k, m = this.build(s)); return m }
  private put(s: Shape) { return this.use(this.use(this.base(s).rotate(s.turn)).translate(s.at)) }
  /** Every solid with its holes cut out, and which holes touched it. */
  private cut(shapes: Shape[]) {
    const holes = shapes.filter(s => s.hole).map(s => { const m = this.put(s); return { s, m, b: m.boundingBox() } })
    return shapes.filter(s => !s.hole).map(s => {
      const m = this.put(s), b = m.boundingBox(), hits = s.spare ? [] : holes.filter(h => [0, 1, 2].every(k => h.b.min[k] < b.max[k] && h.b.max[k] > b.min[k]))
      return { s, hits: hits.map(h => h.s), solid: () => hits.length ? this.use(m.subtract(this.use(this.m.Manifold.union(hits.map(h => h.m))))) : m }
    })
  }
  private skin(id: number, key: string, loose: boolean, from: () => Manifold): Skin {
    const old = this.skins.get(id); if (old?.key === key) return old
    const { vertProperties: points, triVerts: faces } = from().getMesh(), s = { id, key, points, faces, loose }; this.skins.set(id, s); return s
  }
  /** What to draw for each shape. Anything that hasn't changed comes back as the same object. */
  draw(shapes: Shape[]): Skin[] {
    try {
      const where = (s: Shape) => this.own(s) + s.at + '/' + s.turn, live = new Set(shapes.map(this.own))
      for (const [k, m] of this.plain) if (!live.has(k)) { m.delete(); this.plain.delete(k) }
      for (const id of this.skins.keys()) if (!shapes.some(s => s.id === id)) this.skins.delete(id)
      const cuts = new Map(this.cut(shapes).map(c => [c.s.id, c]))
      return shapes.map(s => { const c = cuts.get(s.id); return c?.hits.length ? this.skin(s.id, [where(s), ...c.hits.map(where)].join('|'), false, c.solid) : this.skin(s.id, this.own(s), true, () => this.base(s)) })
    } finally { this.empty() }
  }
  /** Everything joined into what you'd print, with its lowest corner at zero. Null when there's nothing left. */
  finish(shapes: Shape[]): Solid | null {
    try {
      const all = this.cut(shapes); if (!all.length) return null
      const one = this.use(this.m.Manifold.union(all.map(c => c.solid()))); if (one.isEmpty()) return null
      const lo = one.boundingBox().min, { vertProperties: p, triVerts: t } = this.use(one.translate([-lo[0], -lo[1], -lo[2]])).getMesh()
      return { points: Array.from({ length: p.length / 3 }, (_, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]]), faces: Array.from({ length: t.length / 3 }, (_, i) => [t[3 * i], t[3 * i + 1], t[3 * i + 2]]) }
    } finally { this.empty() }
  }
  /** The corners of the space a shape takes up, holes not counted. */
  box(s: Shape) { try { return this.put(s).boundingBox() } finally { this.empty() } }
  /** Cubic millimetres two shapes share. */
  overlap(a: Shape, b: Shape) { try { return this.use(this.put(a).intersect(this.put(b))).volume() } finally { this.empty() } }
}
