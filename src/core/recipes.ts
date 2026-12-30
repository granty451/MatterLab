import cardData from '../data/cards.json'
import moleculeData from '../data/molecules.json'
import * as B from './builders'
import type { Prop, Reality } from './evidence'
import { ELEMENT, make, prettyFormula, type Cell, type Structure, type V3 } from './structure'

export interface Card { id: string; name: string; formula: string; family: string; blurb: string; note?: string; props: Prop[]; structure: any }
export const CARDS = cardData as unknown as Card[]
export const MOLECULES = moleculeData as unknown as { id: string; name: string; formula: string; atoms: [string, number, number, number][] }[]

/** Everything MatterLab can build by itself. Saved with a project, so an untouched build can be rebuilt and checked. */
export type Recipe =
  | { t: 'card'; id: string; repeat?: V3 }
  | { t: 'molecule'; id: string }
  | { t: 'graphene'; nx: number; ny: number }
  | { t: 'tube'; n: number; m: number; repeats: number }
  | { t: 'nested'; n: number; m: number; walls: number; length: number }
  | { t: 'ribbon'; edge: 'zigzag' | 'armchair'; width: number; length: number; hydrogen: boolean }
  | { t: 'twisted'; degrees: number; diameter: number }
  | { t: 'particle'; card: string; shape: B.Shape; size: number }
  | { t: 'lattice'; proto: B.Proto; els: string[]; a: number; repeat: V3 }

export interface Built { name: string; s: Structure; start: Reality; how: string; cardId?: string }

const whole = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || lo))
const real = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number(v) || lo))
const triple = (v: unknown): V3 => Array.isArray(v) && v.length === 3 ? v.map(x => whole(x, 1, 24)) as V3 : [1, 1, 1]
export const MAX_ATOMS = 60_000
const checked = (b: Built): Built => { if (b.s.atoms.length > MAX_ATOMS) throw new Error(`That would be ${b.s.atoms.length.toLocaleString()} atoms. The limit is ${MAX_ATOMS.toLocaleString()}.`); if (!b.s.atoms.length) throw new Error('That size leaves no atoms.'); return b }
const cardCrystal = (c: Card, repeat: V3 = [1, 1, 1]) => B.crystal(c.structure.cell as Cell, c.structure.atoms, repeat)

/** Copies that make a crystal big enough to look like one, about 11 Å a side. */
export function niceRepeat(c: Card): V3 {
  if (c.structure.kind !== 'crystal') return [1, 1, 1]
  return (c.structure.cell as Cell).map(v => Math.max(1, Math.round(11 / Math.hypot(...v)))) as V3
}
export function build(r: Recipe): Built {
  switch (r.t) {
    case 'card': {
      const c = CARDS.find(c => c.id === r.id); if (!c) throw new Error('That material is not in the library.')
      const p = c.structure
      if (p.kind === 'crystal') {
        const repeat = r.repeat ? triple(r.repeat) : niceRepeat(c)
        if (repeat[0] * repeat[1] * repeat[2] * p.atoms.length > MAX_ATOMS) throw new Error(`That is too many copies. The limit is ${MAX_ATOMS.toLocaleString()} atoms.`)
        return checked({ name: c.name, cardId: c.id, start: 'made', s: cardCrystal(c, repeat), how: `Crystal from the library, ${repeat.join(' × ')} cells. ${p.cellFrom === 'measured' ? 'Cell size is measured' : 'Cell size is calculated'}; atom positions are from Materials Project ${p.mp}.` })
      }
      const [s, how] = p.kind === 'graphene' ? [B.graphene(p.nx, p.ny), 'Honeycomb sheet drawn with the measured bond length, 1.42 Å.']
        : p.kind === 'tube' ? [B.tube(p.n, p.m, p.repeats), `Graphene rolled up as a (${p.n},${p.m}) tube with 1.42 Å bonds.`]
        : [build({ t: 'molecule', id: p.id }).s, 'Starting shape from the ASE library.']
      return { name: c.name, cardId: c.id, start: 'made', s, how }
    }
    case 'molecule': {
      const m = MOLECULES.find(m => m.id === r.id); if (!m) throw new Error('That molecule is not in the library.')
      return { name: m.name, start: 'made', s: make(m.atoms.map(([e, ...p]) => [e, p as V3])), how: m.id === 'c60' ? 'Starting shape from the ASE library.' : 'Shape calculated with MP2/6-31G(d) for the G2 molecule set, by way of ASE.', cardId: m.id === 'c60' ? 'c60' : undefined }
    }
    case 'graphene': { const x = whole(r.nx, 1, 60), y = whole(r.ny, 1, 40); return checked({ name: 'Graphene sheet', cardId: 'graphene', start: 'made', s: B.graphene(x, y), how: `Honeycomb sheet, ${(x * 0.246).toFixed(1)} × ${(y * 0.426).toFixed(1)} nm, with 1.42 Å bonds.` }) }
    case 'tube': {
      let n = whole(r.n, 1, 30), m = whole(r.m, 0, 30); if (m > n) [n, m] = [m, n]
      if (B.tubeDiameter(n, m) < 3) throw new Error('A tube that thin would tear itself apart. Try bigger numbers.')
      return checked({ name: `Nanotube (${n},${m})`, start: 'plausible', s: B.tube(n, m, whole(r.repeats, 1, 40)), how: `Graphene rolled into a ${B.tubeKind(n, m)} tube, ${(B.tubeDiameter(n, m) / 10).toFixed(2)} nm wide, with 1.42 Å bonds. Not relaxed.` })
    }
    case 'nested': {
      let n = whole(r.n, 1, 30), m = whole(r.m, 0, 30); if (m > n) [n, m] = [m, n]
      if (B.tubeDiameter(n, m) < 3) throw new Error('A tube that thin would tear itself apart. Try bigger numbers.')
      const k = whole(r.walls, 2, 6), w = B.nestedWalls(n, m, k)
      return checked({ name: `${k}-wall nanotube`, start: 'plausible', s: B.nested(n, m, k, real(r.length, 5, 120)), how: `Tubes ${w.map(x => `(${x})`).join(' in ')}, spaced as near to 3.35 Å as their sizes allow. Not relaxed.` })
    }
    case 'ribbon': {
      const w = whole(r.width, 2, 40), l = whole(r.length, 1, 40), edge = r.edge === 'armchair' ? 'armchair' : 'zigzag'
      return checked({ name: `${edge === 'zigzag' ? 'Zigzag' : 'Armchair'} ribbon`, start: 'plausible', s: B.ribbon(edge, w, l, !!r.hydrogen), how: `Strip of graphene with ${edge} edges${r.hydrogen ? ', capped with hydrogen' : ''}. Not relaxed.` })
    }
    case 'twisted': { const d = real(r.degrees, 0, 60), w = real(r.diameter, 10, 200); return checked({ name: `Twisted graphene, ${d}°`, start: 'plausible', s: B.twisted(d, w), how: `Two flat sheets 3.35 Å apart, the top one turned ${d}°. Real layers ripple slightly.` }) }
    case 'particle': {
      const c = CARDS.find(c => c.id === r.card); if (c?.structure.kind !== 'crystal') throw new Error('Pick a crystal to cut from.')
      const size = real(r.size, 4, 80), shape = (['ball', 'cube', 'octahedron', 'rod'] as const).find(x => x === r.shape) ?? 'ball'
      return checked({ name: `${c.name} ${shape === 'ball' ? 'nanoparticle' : 'nano-' + shape}`, start: 'plausible', s: B.particle(cardCrystal(c), shape, size), how: `Cut from a perfect ${c.name.toLowerCase()} crystal, ${(size / 10).toFixed(1)} nm across. Real surfaces shift a little.` })
    }
    case 'lattice': {
      const p = B.PROTOS[r.proto], k = p && B.sites(r.proto); if (!p || !k.every((_, i) => ELEMENT[r.els?.[i]])) throw new Error('Pick an element for every site.')
      const els = r.els.slice(0, k.length), a = real(r.a, 1, 30)
      return checked({ name: `${prettyFormula(els.length === 3 ? els[0] + els[1] + els[2] + '3' : [...new Set(els)].join(''))}, ${p.name.toLowerCase()}`, start: 'idea', s: B.repeatCell(B.lattice(r.proto, els, a), triple(r.repeat)), how: `${p.name} pattern with a ${a} Å box. You chose the elements and size, so nothing here says it could exist.` })
    }
    default: throw new Error('This file was built by a newer version of MatterLab.')
  }
}

export interface Doc { name: string; s: Structure; start: Reality; how: string; cardId?: string; recipe?: Recipe; edited: boolean }
export const fromRecipe = (recipe: Recipe): Doc => ({ ...build(recipe), recipe, edited: false })

const sameShape = (a: Structure, b: Structure) => a.atoms.length === b.atoms.length && !b.cut.length && !b.joined.length && JSON.stringify([a.cell, a.pbc]) === JSON.stringify([b.cell, b.pbc]) &&
  a.atoms.every((x, i) => x.el === b.atoms[i].el && x.p.every((v, k) => Math.abs(v - b.atoms[i].p[k]) < 1e-6))

export const writeProject = (d: Doc, steps: string[]) => JSON.stringify({ format: 'matterlab', version: 1, name: d.name, how: d.how, edited: d.edited, recipe: d.recipe, cardId: d.cardId, steps, structure: d.s }, null, 1)

/** Reads a project file. The label is worked out again rather than believed, so editing the file by hand can't upgrade it. */
export function readProject(text: string): Doc {
  let j: any
  try { j = JSON.parse(text) } catch { throw new Error('This project file is damaged.') }
  if (j?.format !== 'matterlab') throw new Error("This isn't a MatterLab project.")
  if (j.version !== 1) throw new Error('This project was saved by a newer version of MatterLab.')
  const q = j.structure, fin = (v: any): v is V3 => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), keys = (v: any) => Array.isArray(v) ? v.filter((k: any) => /^\d+-\d+$/.test(k)) : []
  if (!Array.isArray(q?.atoms) || q.atoms.length > 200_000 || !q.atoms.every((a: any) => Number.isInteger(a?.id) && a.id >= 0 && ELEMENT[a.el] && fin(a.p)) || new Set(q.atoms.map((a: any) => a.id)).size !== q.atoms.length) throw new Error('This project file has atoms I can\'t read.')
  if (q.cell !== null && !(Array.isArray(q.cell) && q.cell.length === 3 && q.cell.every(fin))) throw new Error("This project file has a cell I can't read.")
  const s: Structure = { atoms: q.atoms.map((a: any) => ({ id: a.id, el: a.el, p: a.p })), cell: q.cell, pbc: [0, 1, 2].map(k => !!q.pbc?.[k]) as Structure['pbc'], cut: keys(q.cut), joined: keys(q.joined) }
  let again: Built | null = null
  try { if (j.recipe && !j.edited) again = build(j.recipe) } catch { /* unknown recipe: treat as edited */ }
  const name = String(j.name ?? 'Untitled').slice(0, 120)
  if (again && sameShape(again.s, s)) return { ...again, name, recipe: j.recipe, s, edited: false }
  return { name, s, start: 'idea', how: String(j.how ?? '').slice(0, 400), cardId: CARDS.some(c => c.id === j.cardId) ? j.cardId : undefined, edited: true }
}
