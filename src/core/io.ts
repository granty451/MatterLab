import { ELEMENT, formula, make, toCart, toFrac, sub, len, type Cell, type Structure, type V3 } from './structure'

const el = (raw: string): string => {
  const m = raw.match(/^([A-Za-z]{1,2})/)
  const two = m && m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()
  if (two && ELEMENT[two]) return two
  if (two && ELEMENT[two[0]]) return two[0]
  throw new Error(`"${raw}" isn't an element I know.`)
}
const num = (raw: string | undefined, what: string) => {
  const v = parseFloat((raw ?? '').replace(/\(.*\)$/, ''))
  if (!Number.isFinite(v)) throw new Error(`Expected a number for ${what}, found "${raw ?? 'nothing'}".`)
  return v
}
const MAX_ATOMS = 200_000
const guard = (n: number) => { if (!(n > 0)) throw new Error('There are no atoms in this file.'); if (n > MAX_ATOMS) throw new Error(`This file has ${n.toLocaleString()} atoms. The limit is ${MAX_ATOMS.toLocaleString()}.`) }

export function readXyz(text: string): Structure {
  const L = text.split(/\r?\n/), n = parseInt(L[0], 10)
  guard(n)
  if (L.length < n + 2) throw new Error(`The file says ${n} atoms but stops early.`)
  const lat = L[1].match(/Lattice\s*=\s*"([^"]+)"/i)?.[1].trim().split(/\s+/).map(v => num(v, 'the cell'))
  const p = L[1].match(/pbc\s*=\s*"([^"]+)"/i)?.[1].trim().split(/\s+/).map(v => /^t/i.test(v) || v === '1')
  const cols = L[1].match(/Properties\s*=\s*(\S+)/i)?.[1].split(':') ?? ['species', 'S', '1', 'pos', 'R', '3']
  let at = 0, iEl = 0, iPos = 1
  for (let k = 0; k + 2 < cols.length; k += 3) { if (cols[k] === 'species') iEl = at; if (cols[k] === 'pos') iPos = at; at += +cols[k + 2] }
  const atoms = L.slice(2, n + 2).map((l, k) => { const w = l.trim().split(/\s+/); return [el(w[iEl] ?? ''), [0, 1, 2].map(j => num(w[iPos + j], `atom ${k + 1}`)) as V3] as [string, V3] })
  const cell = lat?.length === 9 ? [lat.slice(0, 3), lat.slice(3, 6), lat.slice(6, 9)] as Cell : null
  return make(atoms, cell, p?.length === 3 ? p as [boolean, boolean, boolean] : undefined)
}
export function writeXyz(s: Structure, title = ''): string {
  const f = (v: number) => v.toFixed(8), t = title.replace(/["\r\n]/g, ' ')
  const head = s.cell ? `Lattice="${s.cell.flat().map(f).join(' ')}" Properties=species:S:1:pos:R:3 pbc="${s.pbc.map(b => b ? 'T' : 'F').join(' ')}" title="${t}"` : `Properties=species:S:1:pos:R:3 title="${t}"`
  return [s.atoms.length, head, ...s.atoms.map(a => `${a.el.padEnd(2)} ${a.p.map(v => f(v).padStart(14)).join(' ')}`)].join('\n') + '\n'
}

export function readPoscar(text: string): Structure {
  const L = text.split(/\r?\n/).map(l => l.trim())
  let k = num(L[1]?.split(/\s+/)[0], 'the scale')
  let cell = [2, 3, 4].map(i => (L[i] ?? '').split(/\s+/).slice(0, 3).map(v => num(v, 'the cell'))) as Cell
  if (k < 0) { const [a, b, c] = cell; k = Math.cbrt(-k / Math.abs(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]))) }
  cell = cell.map(r => r.map(v => v * k)) as Cell
  const names = L[5]?.split(/\s+/) ?? []
  if (!/^[A-Za-z]/.test(names[0] ?? '')) throw new Error('This POSCAR has no line of element names. Add one above the counts.')
  const n = L[6].split(/\s+/).map(v => num(v, 'the atom counts')); guard(n.reduce((a, b) => a + b, 0))
  let at = 7
  if (/^s/i.test(L[at])) at++
  const cart = /^[ck]/i.test(L[at++]), atoms: [string, V3][] = []
  names.forEach((name, i) => { for (let j = 0; j < (n[i] ?? 0); j++) { const v = (L[at++] ?? '').split(/\s+/).slice(0, 3).map(x => num(x, 'a position')) as V3; if (v.length < 3) throw new Error('The file stops early.'); atoms.push([el(name), cart ? v.map(x => x * k) as V3 : toCart(cell, v)]) } })
  return make(atoms, cell)
}
export function writePoscar(s: Structure, title = ''): string {
  if (!s.cell) throw new Error('POSCAR files need a repeating cell. Save as XYZ instead.')
  const els = [...new Set(s.atoms.map(a => a.el))], f = (v: V3) => v.map(x => x.toFixed(10).padStart(15)).join(' ')
  return [title.replace(/[\r\n]/g, ' ') || 'MatterLab', '1.0', ...s.cell.map(f), els.join(' '), els.map(e => s.atoms.filter(a => a.el === e).length).join(' '), 'Direct',
    ...els.flatMap(e => s.atoms.filter(a => a.el === e).map(a => f(toFrac(s.cell!, a.p))))].join('\n') + '\n'
}

export function cellFromLengths(a: number, b: number, c: number, al: number, be: number, ga: number): Cell {
  const r = Math.PI / 180, ca = Math.cos(al * r), cb = Math.cos(be * r), cg = Math.cos(ga * r), sg = Math.sin(ga * r)
  const y = (ca - cb * cg) / sg, z2 = 1 - cb * cb - y * y
  if (!(a > 0 && b > 0 && c > 0) || !(z2 > 1e-9)) throw new Error("These cell lengths and angles don't make a box.")
  const z = (v: number) => Math.abs(v) < 1e-12 ? 0 : v
  return [[a, 0, 0], [z(b * cg), b * sg, 0], [z(c * cb), z(c * y), c * Math.sqrt(z2)]]
}
export function cellLengths(c: Cell) {
  const ang = (u: V3, v: V3) => Math.acos((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / len(u) / len(v)) * 180 / Math.PI
  return { a: len(c[0]), b: len(c[1]), c: len(c[2]), alpha: ang(c[1], c[2]), beta: ang(c[0], c[2]), gamma: ang(c[0], c[1]) }
}

function cifTokens(text: string): string[] {
  const out: string[] = [], L = text.split(/\r?\n/)
  for (let i = 0; i < L.length; i++) {
    if (L[i][0] === ';') { let b = L[i].slice(1); while (++i < L.length && L[i][0] !== ';') b += '\n' + L[i]; out.push('\u0001' + b); continue }
    for (const m of L[i].matchAll(/'((?:[^']|'(?=\S))*)'(?=\s|$)|"((?:[^"]|"(?=\S))*)"(?=\s|$)|#.*$|(\S+)/g)) {
      if (m[1] !== undefined) out.push('\u0001' + m[1]); else if (m[2] !== undefined) out.push('\u0001' + m[2]); else if (m[3]) out.push(m[3])
    }
  }
  return out
}
/** "-x+1/2" and friends, as a function. */
function symop(op: string): (f: V3) => V3 {
  const rows = op.toLowerCase().replace(/\s/g, '').split(',').map(part => {
    const row = [0, 0, 0, 0]
    if (!/^([+-]?(\d+(\.\d+)?(\/\d+)?|\.\d+|[xyz]))+$/.test(part)) throw new Error(`Can't read the symmetry rule "${op}".`)
    for (const [, sign, a, b, axis] of part.matchAll(/([+-]?)(?:(\d*\.?\d+)(?:\/(\d+))?|([xyz]))/g)) {
      const k = sign === '-' ? -1 : 1
      if (axis) row['xyz'.indexOf(axis)] += k; else row[3] += k * parseFloat(a) / (b ? +b : 1)
    }
    return row
  })
  if (rows.length !== 3) throw new Error(`Can't read the symmetry rule "${op}".`)
  return f => rows.map(r => r[0] * f[0] + r[1] * f[1] + r[2] * f[2] + r[3]) as V3
}
export function readCif(text: string): Structure {
  const t = cifTokens(text), single: Record<string, string> = {}, loops: { keys: string[]; rows: string[][] }[] = []
  const quoted = (x: string) => x[0] === '\u0001', val = (x: string) => quoted(x) ? x.slice(1) : x
  const stop = (x: string) => !quoted(x) && /^(_|loop_|data_)/i.test(x)
  let blocks = 0
  for (let i = 0; i < t.length;) {
    if (/^data_/i.test(t[i]) && !quoted(t[i])) { if (++blocks > 1 && loops.some(l => l.keys.some(k => k.startsWith('_atom_site_fract')))) break; i++ }
    else if (/^loop_$/i.test(t[i])) {
      const keys: string[] = [], v: string[] = []; i++
      while (i < t.length && t[i][0] === '_') keys.push(t[i++].toLowerCase().replace('.', '_'))
      while (i < t.length && !stop(t[i])) v.push(val(t[i++]))
      const rows: string[][] = []
      if (keys.length) for (let k = 0; k + keys.length <= v.length; k += keys.length) rows.push(v.slice(k, k + keys.length))
      loops.push({ keys, rows })
    } else if (t[i][0] === '_' && i + 1 < t.length) { single[t[i].toLowerCase().replace('.', '_')] = val(t[i + 1]); i += 2 } else i++
  }
  const g = (k: string) => num(single['_cell_' + k], `cell ${k.replace('_', ' ')}`)
  const cell = cellFromLengths(g('length_a'), g('length_b'), g('length_c'), g('angle_alpha'), g('angle_beta'), g('angle_gamma'))
  const site = loops.find(l => l.keys.includes('_atom_site_fract_x'))
  if (!site) throw new Error('This CIF has no atom positions.')
  guard(site.rows.length)
  const col = (k: string) => site.keys.indexOf('_atom_site_' + k)
  const OPS = ['_space_group_symop_operation_xyz', '_symmetry_equiv_pos_as_xyz']
  const loop = loops.find(l => l.keys.some(k => OPS.includes(k)))
  const one = OPS.map(k => single[k]).find(Boolean)
  const ops = loop ? loop.rows.map(r => r[loop.keys.findIndex(k => OPS.includes(k))]) : one ? [one] : ['x,y,z']
  const group = (single['_space_group_name_h-m_alt'] ?? single['_symmetry_space_group_name_h-m'] ?? 'P 1').replace(/\s/g, '')
  const number = single['_space_group_it_number'] ?? single['_symmetry_int_tables_number']
  if (!loop && !one && ((number && number !== '1') || (!number && group !== 'P1'))) throw new Error(`This CIF uses the symmetry of ${group} but doesn't list the rules, so I can't place every atom. Re-save it as P1 in another program first.`)
  const occ = col('occupancy')
  if (occ >= 0 && site.rows.some(r => num(r[occ], 'occupancy') < 0.99)) throw new Error('Some sites in this CIF are only partly filled or shared between elements. MatterLab needs one whole atom per site.')
  const fns = ops.map(symop), atoms: [string, V3][] = [], kept: { el: string; f: V3 }[] = []
  const key = col('type_symbol') >= 0 ? col('type_symbol') : col('label')
  const wrap = (x: number) => { const y = x - Math.floor(x); return y > 1 - 1e-5 ? 0 : y }
  guard(site.rows.length * fns.length)
  for (const r of site.rows) {
    const e = el(r[key]), f = ['fract_x', 'fract_y', 'fract_z'].map(k => num(r[col(k)], 'a position')) as V3
    const first = kept.length
    for (const op of fns) {
      const q = (fns.length > 1 ? op(f).map(wrap) : op(f)) as V3
      // Several rules can land on the same spot: keep one atom there.
      const same = fns.length > 1 && kept.slice(first).some(k => { const d = sub(k.f, q).map(x => x - Math.round(x)) as V3; return len(toCart(cell, d)) < 0.05 })
      if (!same) { kept.push({ el: e, f: q }); atoms.push([e, toCart(cell, q)]) }
    }
  }
  return make(atoms, cell)
}
export function writeCif(s: Structure, title = ''): string {
  if (!s.cell) throw new Error('CIF files need a repeating cell. Save as XYZ instead.')
  const c = cellLengths(s.cell), n: Record<string, number> = {}
  // CIF stores lengths and angles only, so positions go in as fractions and the box may come back turned.
  const plain = formula(s).replace(/[₀-₉]/g, d => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(d)))
  return [`data_${(title || 'matterlab').replace(/[^\w-]+/g, '_')}`, `_audit_creation_method 'MatterLab'`, `_chemical_formula_sum '${plain.replace(/([A-Z])/g, ' $1').trim()}'`,
    `_cell_length_a ${c.a.toFixed(6)}`, `_cell_length_b ${c.b.toFixed(6)}`, `_cell_length_c ${c.c.toFixed(6)}`, `_cell_angle_alpha ${c.alpha.toFixed(6)}`, `_cell_angle_beta ${c.beta.toFixed(6)}`, `_cell_angle_gamma ${c.gamma.toFixed(6)}`,
    `_space_group_name_H-M_alt 'P 1'`, '_space_group_IT_number 1', 'loop_', '_space_group_symop_operation_xyz', "'x, y, z'",
    'loop_', '_atom_site_label', '_atom_site_type_symbol', '_atom_site_fract_x', '_atom_site_fract_y', '_atom_site_fract_z', '_atom_site_occupancy',
    ...s.atoms.map(a => `${a.el}${n[a.el] = (n[a.el] ?? 0) + 1} ${a.el} ${toFrac(s.cell!, a.p).map(v => v.toFixed(8)).join(' ')} 1.0`)].join('\n') + '\n'
}

export function readAny(name: string, text: string): Structure {
  if (/\.cif$/i.test(name)) return readCif(text)
  if (/\.(ext)?xyz$/i.test(name)) return readXyz(text)
  if (/(poscar|contcar|\.vasp$)/i.test(name)) return readPoscar(text)
  throw new Error(`MatterLab opens CIF, XYZ, POSCAR and its own project files. "${name}" is none of those.`)
}
