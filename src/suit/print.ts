import type { V3 } from '../core/structure'
import type { ManifoldToplevel } from 'manifold-3d'
import { extent, pieces, volume, type Mesh } from './shell'

/** Printers by how big a thing they can print: across, deep and tall, in millimetres. */
export const PRINTERS = { small: { name: 'Small, 180 mm', size: [180, 180, 180] }, common: { name: 'Common, 220 mm', size: [220, 220, 250] }, large: { name: 'Large, 256 mm', size: [256, 256, 256] }, huge: { name: 'Huge, 350 mm', size: [350, 350, 350] } } as const
export type PrinterId = keyof typeof PRINTERS
export interface Section { name: string; mesh: Mesh }
const EDGE = 8
/** Grams in a cubic millimetre of PLA, the usual printing plastic. */
export const PLA = 1.24e-3

/** Stands a part up on its lower edge, corner at zero, flipped for the other side of the body. */
function stand(m: Mesh, mirror: boolean): Mesh {
  const points = m.points.map(([x, y, z]) => [mirror ? -x : x, -z, y] as V3), { lo } = extent({ points, faces: [] })
  return { points: points.map(p => p.map((v, k) => v - lo[k]) as V3), faces: mirror ? m.faces.map(([a, b, c]) => [a, c, b]) : m.faces }
}
/** Everything you'd print for one part, cut wherever it's too big for the printer. `lib` is the Manifold library, which keeps cut solids closed. */
export function sections(whole: Mesh, name: string, pair: boolean, printer: PrinterId, lib: ManifoldToplevel): Section[] {
  const [w, d, h] = PRINTERS[printer].size, room = [w - EDGE, h - EDGE, d - EDGE], bits: Mesh[] = []
  const cut = (m: Mesh): Mesh[] => {
    const { lo, size } = extent(m), n = size.map((s, k) => Math.ceil(s / room[k])), axis = n.findIndex(k => k > 1); if (axis < 0) return [m]
    // Slices off one printer's worth, then looks again at both bits.
    const solid = new lib.Manifold(new lib.Mesh({ numProp: 3, vertProperties: new Float32Array(m.points.flat()), triVerts: new Uint32Array(m.faces.flat()) })), way: V3 = [0, 0, 0]; way[axis] = 1
    const halves = solid.splitByPlane(way, lo[axis] + size[axis] / n[axis]), out: Mesh[] = []
    for (const half of halves) for (const bit of half.decompose()) {
      if (bit.volume() > 1) { const g = bit.getMesh(), points: V3[] = [], faces: Mesh['faces'] = []; for (let i = 0; i < g.numVert; i++) points.push([...g.position(i)] as V3); for (let i = 0; i < g.numTri; i++) faces.push([...g.verts(i)] as Mesh['faces'][number]); out.push({ points, faces }) }
      bit.delete()
    }
    solid.delete(); for (const half of halves) half.delete(); return out.flatMap(cut)
  }
  for (const m of pieces(whole)) bits.push(...cut(m))
  return (pair ? ['left', 'right'] : ['']).flatMap(side => bits.map((m, i) => ({ name: [name, side, bits.length > 1 ? `${i + 1} of ${bits.length}` : ''].filter(Boolean).join(', '), mesh: stand(m, side === 'right') })))
}
export const grams = (s: Section[]) => s.reduce((t, x) => t + volume(x.mesh) * PLA, 0)

// ---- 3MF: a zip holding one XML file of solids, in millimetres. Slicers open every solid as its own object. ----
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n })
const crc = (b: Uint8Array) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0 }
async function zip(files: [string, string][]): Promise<Uint8Array<ArrayBuffer>> {
  const text = new TextEncoder(), body: Uint8Array[] = [], index: Uint8Array[] = []; let at = 0
  for (const [name, content] of files) {
    const raw = text.encode(content), title = text.encode(name), data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
    // Version 2.0, plain names, deflate, and 1 January 1980 so the same suit always gives the same file.
    const about = new DataView(new ArrayBuffer(26)); [[0, 20], [2, 0x800], [4, 8], [6, 0], [8, 33]].forEach(([o, v]) => about.setUint16(o, v, true)); about.setUint32(10, crc(raw), true); about.setUint32(14, data.length, true); about.setUint32(18, raw.length, true); about.setUint16(22, title.length, true)
    const meta = new Uint8Array(about.buffer), tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, at, true)
    index.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), meta, new Uint8Array(tail.buffer), title)
    body.push(Uint8Array.of(0x50, 0x4b, 3, 4), meta, title, data); at += 30 + title.length + data.length
  }
  const size = index.reduce((s, x) => s + x.length, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true)
  const all = [...body, ...index, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of all) { out.set(x, o); o += x.length } return out
}
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
export function write3mf(title: string, list: Section[]) {
  const across = Math.ceil(Math.sqrt(list.length)), step = Math.max(...list.flatMap(s => extent(s.mesh).size.slice(0, 2))) + 30, num = (v: number) => String(Math.round(v * 1000) / 1000)
  const model = ['<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">', `<metadata name="Title">${escape(title)}</metadata><metadata name="Application">MatterLab</metadata><resources>`]
  list.forEach(({ name, mesh }, i) => model.push(`<object id="${i + 1}" type="model" name="${escape(name)}"><mesh><vertices>`, mesh.points.map(p => `<vertex x="${num(p[0])}" y="${num(p[1])}" z="${num(p[2])}"/>`).join('\n'), '</vertices><triangles>', mesh.faces.map(f => `<triangle v1="${f[0]}" v2="${f[1]}" v3="${f[2]}"/>`).join('\n'), '</triangles></mesh></object>'))
  model.push('</resources><build>', ...list.map((_, i) => `<item objectid="${i + 1}" transform="1 0 0 0 1 0 0 0 1 ${num(i % across * step)} ${num(Math.floor(i / across) * step)} 0"/>`), '</build></model>')
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', model.join('\n')],
  ])
}
