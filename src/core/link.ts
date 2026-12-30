import { build, readProject, type Doc } from './recipes'

/** The build travels inside the address itself, after the #, which browsers never send to a website. */
const MARK = '#b=', VERSION = 1
/** Longer than this and too many chat apps cut the link short. */
export const LONGEST = 16_000
const BIGGEST = 4e6 // Stops a tiny link that unpacks into something enormous.

async function squeeze(from: Uint8Array<ArrayBuffer>, by: CompressionStream | DecompressionStream) {
  const r = new Blob([from]).stream().pipeThrough(by).getReader(), out: Uint8Array<ArrayBuffer>[] = []; let n = 0
  for (;;) { const { done, value } = await r.read(); if (done) return new Blob(out); n += value.length; if (n > BIGGEST) { void r.cancel(); throw new Error('Too big') } out.push(value) }
}
/** Packs a build into the end of a link, or null when it's too big for one. */
export async function writeLink(kind: string, data: object): Promise<string | null> {
  const text = new TextEncoder().encode(JSON.stringify({ v: VERSION, kind, data })); if (text.length > BIGGEST) return null
  const b = new Uint8Array(await (await squeeze(text, new CompressionStream('deflate'))).arrayBuffer()); if (b.length > LONGEST) return null
  const link = MARK + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); return link.length > LONGEST ? null : link
}
/** Null when the address holds no build. What comes back is from a stranger, so whoever uses `data` has to check it. */
export async function readLink(hash: string): Promise<{ kind: string; data: any } | null> {
  if (!hash.startsWith(MARK)) return null
  let j: any; try { j = JSON.parse(await (await squeeze(Uint8Array.from(atob(hash.slice(MARK.length).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), new DecompressionStream('deflate'))).text()) } catch { throw new Error('That link is damaged or got cut short. Ask them to send it again.') }
  if (j?.v !== VERSION || typeof j.kind !== 'string' || !j.data || typeof j.data !== 'object') throw new Error('That link was made by a newer version of MatterLab.')
  return j
}

// Each number is kept as the step from the one before, because small numbers squash better.
const steps = (l: number[], by = 1) => l.map((v, i) => v - (l[i - by] ?? 0)), sums = (l: unknown, by = 1) => { const out: number[] = []; if (Array.isArray(l)) for (const v of l) out.push(v + (out[out.length - by] ?? 0)); return out }
/** An untouched build is only its recipe. A changed one is every atom, to a thousandth of an ångström. */
export function shrink(d: Doc): object {
  if (d.recipe && !d.edited) return { name: d.name, recipe: d.recipe }
  const { atoms, ...rest } = d.s, els = [...new Set(atoms.map(a => a.el))]
  return { name: d.name, how: d.how, cardId: d.cardId, ...rest, els, el: atoms.map(a => els.indexOf(a.el)), id: steps(atoms.map(a => a.id)), p: steps(atoms.flatMap(a => a.p.map(v => Math.round(v * 1000))), 3) }
}
/** Goes through the project reader, so a link can't claim a better label than a file could. */
export function regrow(j: any): Doc {
  const id = sums(j.id), p = sums(j.p, 3)
  const structure = j.recipe ? build(j.recipe).s : { cell: j.cell, pbc: j.pbc, cut: j.cut, joined: j.joined, atoms: id.map((q, i) => ({ id: q, el: j.els?.[j.el?.[i]], p: p.slice(3 * i, 3 * i + 3).map(v => v / 1000) })) }
  return readProject(JSON.stringify({ format: 'matterlab', version: 1, name: j.name, how: j.how, cardId: j.cardId, recipe: j.recipe, edited: !j.recipe, structure }))
}
