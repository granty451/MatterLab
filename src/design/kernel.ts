import Module, { type CrossSection, type Manifold, type ManifoldToplevel, type Mesh } from 'manifold-3d'
import type { V3 } from '../core/structure'
import type { Mesh as Solid } from '../suit/shell'
import { MAX_FACES, measure, models, type Model } from './models'
import type { Part } from './read'
import { gear, KINDS, OUTLINES, type Shape } from './shapes'

/** A surface to draw. `loose` means it's in the shape's own position, so moving the shape doesn't change it. */
export interface Skin { id: number; key: string; points: Float32Array; faces: Uint32Array; loose: boolean; /** Only for a build brought in: its colours, and the size it was drawn at if it still needs stretching. */ paint?: Model['paint']; unit?: V3 }
const ROUND = 64

/** Cuts and joins solids, using the Manifold library. Its results are always closed, which is what a printer needs. */
export class Kernel {
  private plain = new Map<string, Manifold>(); private skins = new Map<number, Skin>(); private bin: { delete(): void }[] = []
  private units = new Map<string, Manifold>(); private inks = new Map<string | null, number>()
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
    if (s.kind === 'model') { const m = models.get(s.model!); if (!m) throw new Error('A build you brought in has gone missing'); return this.unit(s.model!, m).scale(s.size.map((v, k) => v / (m.size[k] || 1)) as V3) }
    if (s.kind === 'ball') return use(Manifold.sphere(0.5, ROUND)).scale([w, d, h])
    if (s.kind === 'cone') return use(Manifold.cylinder(h, 0.5, 0, ROUND, true)).scale([w, d, 1])
    if (s.kind === 'ramp') return Manifold.hull([[-w / 2, -d / 2, -h / 2], [w / 2, -d / 2, -h / 2], [-w / 2, d / 2, -h / 2], [w / 2, d / 2, -h / 2], [w / 2, -d / 2, h / 2], [w / 2, d / 2, h / 2]])
    if (s.kind === 'ring') { const r = Math.min(h / 2, w / 4 - 0.01); return use(use(use(use(CrossSection.circle(1, ROUND / 2)).scale([r, h / 2])).translate([w / 2 - r, 0])).revolve(ROUND)).scale([1, d / w, 1]) }
    const flat = this.flat(s), full = use(flat.extrude(h, 0, 0, 1, true)); if (!KINDS[s.kind][2] || !s.wall || s.wall >= h) return full.translate([0, 0, 0])
    const inner = use(flat.offset(-s.wall, 'Round', 2, ROUND)); return inner.isEmpty() ? full.translate([0, 0, 0]) : full.subtract(use(use(inner.extrude(h)).translate([0, 0, s.wall - h / 2])))
  }
  private own = (s: Shape) => JSON.stringify([s.kind, s.size, s.round, s.wall, s.kind === 'gear' && s.teeth, s.outline, s.model])
  private base(s: Shape) { const k = this.own(s); let m = this.plain.get(k); if (!m) this.plain.set(k, m = this.build(s)); return m }
  private put(s: Shape) { return this.use(this.use(this.base(s).rotate(s.turn)).translate(s.at)) }
  /** True for a build with gaps in it. It has no inside, so it can be looked at but not cut, used as a hole or printed. */
  open(s: Shape) { return s.kind === 'model' && !models.get(s.model!)?.solid }
  /** A number the library carries along with each triangle, so colours survive cutting. */
  private ink(c: string | null) { let id = this.inks.get(c); if (id === undefined) this.inks.set(c, id = this.m.Manifold.reserveIDs(1)); return id }
  private paint(g: Mesh): Model['paint'] { const by = new Map([...this.inks].map(([c, id]) => [id, c])); return Array.from(g.runOriginalID, (id, i) => [by.get(id) ?? null, g.runIndex[i] / 3] as [string | null, number]).filter(([, at]) => at * 3 < g.triVerts.length) }
  /** Null when the surface isn't closed. */
  private solid(points: Float32Array, faces: Uint32Array, paint: Model['paint']): Manifold | null {
    const go = (f: Uint32Array) => { const g = new this.m.Mesh({ numProp: 3, vertProperties: points, triVerts: f, runIndex: Uint32Array.from([...paint.map(p => p[1] * 3), f.length]), runOriginalID: Uint32Array.from(paint, p => this.ink(p[0])) }); return this.use(new this.m.Manifold(g.merge())) }
    // Three.js and the library both want corners in the same order, but some programs save them inside out.
    try {
      const m = go(faces), v = m.volume() / m.surfaceArea() ** 1.5; if (!(Math.abs(v) >= 1e-7)) return null
      if (v > 0) return this.fuse(m); const back = faces.slice(); for (let i = 0; i < back.length; i += 3) { back[i] = faces[i + 1]; back[i + 1] = faces[i] }
      return this.fuse(go(back))
    } catch { return null }
  }
  /** Files such as .stl hold every object in one lump. Joins the ones that overlap, unless some are hollows inside others. */
  private fuse(m: Manifold): Manifold { const l = m.decompose().map(x => this.use(x)); return l.length > 1 && l.every(x => x.volume() > 0) ? this.use(this.m.Manifold.union(l)) : m }
  /** The build at its own size. One with gaps gets a tight wrapper instead, just to know how much room it takes. */
  private unit(key: string, m: Model): Manifold {
    let u = this.units.get(key); if (u) return u
    const made = m.solid ? this.solid(m.points, m.faces, m.paint) : null; if (!made) m.solid = false
    u = made ? made.translate([0, 0, 0]) : this.m.Manifold.hull(Array.from({ length: m.points.length / 3 }, (_, i) => [m.points[3 * i], m.points[3 * i + 1], m.points[3 * i + 2]] as V3))
    this.units.set(key, u); return u
  }
  /** Joins what came out of a file into one build with its middle at zero. */
  take(name: string, parts: Part[]): Model {
    if (parts.reduce((n, p) => n + p.points.length / 9, 0) > MAX_FACES) throw new Error(`That build has too much detail. The most is ${MAX_FACES.toLocaleString()} triangles. In Blender, the Decimate modifier brings it down.`)
    const { size: across } = measure(new Float32Array(parts.flatMap(p => { const { lo, size } = measure(p.points); return [...lo, ...lo.map((v, k) => v + size[k])] }))); if (!(Math.max(...across) > 0)) throw new Error('Everything in that file is squashed to a single point.')
    const weld = (l: Part[]): Part => { const points = new Float32Array(l.reduce((n, p) => n + p.points.length, 0)), paint: Part['paint'] = []; let at = 0; for (const p of l) { points.set(p.points, at); for (const [c, t] of p.paint) paint.push([c, t + at / 9]); at += p.points.length } return { points, paint } }
    const order = (p: Part) => Uint32Array.from({ length: p.points.length / 3 }, (_, i) => i) as Uint32Array, whole = (p: Part) => this.solid(p.points, order(p), p.paint)
    try {
      // An object with several materials arrives as several open pieces, which only close up once they're back together.
      const got = parts.map(whole), loose = parts.filter((_, i) => !got[i]), rest = loose.length ? whole(weld(loose)) : null, solid = !loose.length || !!rest
      let { points, paint } = weld(parts), faces = order({ points, paint })
      if (solid) { const g = this.use(this.m.Manifold.union([...got, rest].filter(m => !!m))).getMesh(); points = g.vertProperties; faces = g.triVerts; paint = this.paint(g) }
      const { lo, size } = measure(points); return { name, size, points: points.map((v, i) => v - lo[i % 3] - size[i % 3] / 2), faces, paint, solid }
    } finally { this.empty() }
  }
  /** Every solid with its holes cut out, and which holes touched it. */
  private cut(shapes: Shape[]) {
    const holes = shapes.filter(s => s.hole && !this.open(s)).map(s => { const m = this.put(s); return { s, m, b: m.boundingBox() } })
    return shapes.filter(s => !s.hole && !this.open(s)).map(s => {
      const m = this.put(s), b = m.boundingBox(), hits = s.spare ? [] : holes.filter(h => [0, 1, 2].every(k => h.b.min[k] < b.max[k] && h.b.max[k] > b.min[k]))
      return { s, hits: hits.map(h => h.s), solid: () => hits.length ? this.use(m.subtract(this.use(this.m.Manifold.union(hits.map(h => h.m))))) : m }
    })
  }
  private skin(id: number, key: string, loose: boolean, from: () => Manifold): Skin {
    const old = this.skins.get(id); if (old?.key === key) return old
    const g = from().getMesh(), s: Skin = { id, key, points: g.vertProperties, faces: g.triVerts, loose, paint: this.paint(g) }; this.skins.set(id, s); return s
  }
  /** A build nothing cuts is drawn straight from its file and stretched on the graphics card, so resizing a big one stays quick. */
  private whole(s: Shape): Skin {
    const old = this.skins.get(s.id), m = models.get(s.model!)!; if (old?.key === s.model) return old!
    const k: Skin = { id: s.id, key: s.model!, points: m.points, faces: m.faces, loose: true, paint: m.paint, unit: m.size }; this.skins.set(s.id, k); return k
  }
  /** What to draw for each shape. Anything that hasn't changed comes back as the same object. */
  draw(shapes: Shape[]): Skin[] {
    try {
      const where = (s: Shape) => this.own(s) + s.at + '/' + s.turn, live = new Set(shapes.map(this.own))
      for (const [k, m] of this.plain) if (!live.has(k)) { m.delete(); this.plain.delete(k) }
      for (const id of this.skins.keys()) if (!shapes.some(s => s.id === id)) this.skins.delete(id)
      for (const [k, m] of this.units) if (!shapes.some(s => s.model === k)) { m.delete(); this.units.delete(k) }
      const cuts = new Map(this.cut(shapes).map(c => [c.s.id, c]))
      return shapes.map(s => { const c = cuts.get(s.id); if (!c?.hits.length && s.kind === 'model') return this.whole(s); return c?.hits.length ? this.skin(s.id, [where(s), ...c.hits.map(where)].join('|'), false, c.solid) : this.skin(s.id, this.own(s), true, () => this.base(s)) })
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
