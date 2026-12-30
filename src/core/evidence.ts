/**
 * The two labels every material carries. Code sets both from where a thing came from.
 * Nothing here takes an opinion from an AI, or from the person using the app.
 */
import type { Check } from './structure'

export type Evidence = 'measured' | 'checked' | 'calculated'
export type Reality = 'made' | 'plausible' | 'idea' | 'conflict'

export interface WikiSource { via: 'Wikipedia'; page: string; revision: number; primary: { text: string; doi?: string; url?: string } }
export interface MpSource { via: 'Materials Project'; id: string; version: string; licence: string }
export interface Prop {
  key: string; label: string; value: number[]; unit: string; conditions: string
  origin: 'measured' | 'calculated'; source: WikiSource | MpSource
  quote?: string; printed?: { value: number[]; unit: string }
  aiReview: null | { model: string; date: string; verdict: string }
}

export const EVIDENCE: Record<Evidence, { name: string; means: string }> = {
  measured: { name: 'Measured', means: 'Somebody tested a real sample. The source is attached.' },
  checked: { name: 'Calculated, compared', means: 'A computer worked it out, and there is a measured value here to compare it with.' },
  calculated: { name: 'Calculated', means: 'A computer worked it out. There is no measured value here to compare it with.' },
}
export const REALITY: Record<Reality, { name: string; means: string }> = {
  made: { name: 'Made and tested', means: 'This material exists. People have made it or dug it up and measured it.' },
  plausible: { name: 'Plausible, not calculated', means: 'Things like this have been made, but nobody has checked this exact one here.' },
  idea: { name: 'Untested idea', means: "You've changed it, or it came from a file. Nothing here says it could exist." },
  conflict: { name: 'Conflicts with known physics', means: 'Something about the shape rules it out. See the checks below.' },
}

const mid = (p: Prop) => p.value.reduce((a, b) => a + b, 0) / p.value.length
export const evidence = (p: Prop, all: Prop[]): Evidence =>
  p.origin === 'measured' ? 'measured' : all.some(q => q.origin === 'measured' && q.key === p.key) ? 'checked' : 'calculated'
/** How far a calculated value sits from the measured one, in percent. Zero when it falls inside a measured range. */
export function offBy(p: Prop, all: Prop[]): number | null {
  if (p.origin !== 'calculated') return null
  const m = all.find(q => q.origin === 'measured' && q.key === p.key && q.label === p.label)
  if (!m) return null
  const lo = Math.min(...m.value), hi = Math.max(...m.value), v = mid(p)
  return v >= lo && v <= hi ? 0 : (v < lo ? v / lo - 1 : v / hi - 1) * 100
}

export const reality = (start: Reality, edited: boolean, checks: Check[]): Reality =>
  checks.some(c => c.level === 'error') ? 'conflict' : edited ? 'idea' : start

/** Rules a stored value must pass. Returns the reasons it fails. Used by the tests and by `npm run check:cards`. */
const UNIT_IN_QUOTE: Record<string, RegExp> = {
  pm: /pm/, nm: /nm/, 'W/(cm·K)': /cm/, '10⁻⁶/K': /e=−6/, 'g/cm³': /[Dd]ensity|g\/cm/, '°C': /MeltingPtC|°C/,
}
const FACTOR: Record<string, number> = { 'pm>Å': 0.01, 'nm>Å': 10, 'W/(cm·K)>W/(m·K)': 100 }
/** Loose limits that catch a slipped decimal point or the wrong unit, not a small error. */
const SANE: Record<string, [number, number, string]> = {
  a: [2, 20, 'Å'], c: [2, 60, 'Å'], bond: [0.7, 8, 'Å'], density: [0.05, 23, 'g/cm³'], young: [0.001, 1300, 'GPa'], bulk: [0.001, 500, 'GPa'],
  shear: [0.001, 550, 'GPa'], thermal: [0.01, 6000, 'W/(m·K)'], melt: [-273, 4500, '°C'], strength: [0.0001, 150, 'GPa'], expansion: [-10, 300, '10⁻⁶/K'], hardness: [1, 10, ''],
}
export function problems(p: Prop, all: Prop[]): string[] {
  const out: string[] = [], s = p.source
  if (!p.value.length || !p.value.every(Number.isFinite)) out.push('no number')
  const limit = SANE[p.key]
  if (!limit) out.push(`no limits set for ${p.key}`)
  else {
    if (p.unit !== limit[2]) out.push(`unit should be ${limit[2]}, not ${p.unit}`)
    if (p.value.some(v => v < limit[0] || v > limit[1])) out.push('outside the believable range')
  }
  if (s?.via === 'Materials Project') {
    if (p.origin !== 'calculated') out.push('Materials Project values are calculated, not measured')
    if (!s.id || !s.version) out.push('no dataset id or version')
    const raw = parseFloat(p.quote?.split('=')[1] ?? '')
    if (!(Math.abs(raw - p.value[0]) <= (p.unit === 'GPa' ? 0.0501 : 0.000501))) out.push('does not match the dataset entry')
    const off = offBy(p, all)
    if (off !== null && Math.abs(off) > 25) out.push(`${off.toFixed(0)}% from the measured value`)
  } else if (s?.via === 'Wikipedia') {
    if (!s.primary?.text) out.push('no original reference')
    if (/ab initio|first.principles|simulation|density functional|Materials Project/i.test(s.primary?.text ?? '') && p.origin !== 'calculated') out.push('the reference is a calculation, so this is not measured')
    if (!s.revision) out.push('page version not fixed')
    if (!p.quote || !p.printed) out.push('no quote')
    else {
      const numbers = p.quote.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(\.\d+)?/g)?.map(Number) ?? []
      for (const v of p.printed.value) if (!numbers.includes(v)) out.push(`${v} is not in the quote`)
      if (UNIT_IN_QUOTE[p.printed.unit] && !UNIT_IN_QUOTE[p.printed.unit].test(p.quote)) out.push(`the quote doesn't use ${p.printed.unit}`)
      const k = p.printed.unit === p.unit ? 1 : FACTOR[`${p.printed.unit}>${p.unit}`]
      if (!k) out.push(`can't convert ${p.printed.unit} to ${p.unit}`)
      else p.printed.value.forEach((v, i) => { if (Math.abs(v * k - p.value[i]) > 1e-5 * Math.abs(v * k)) out.push('stored number does not match the printed one') })
    }
  } else out.push('no source')
  return out
}

/** Wiki markup to something a person can read. */
export const readable = (q: string) => q
  .replace(/<ref.*$/s, '').replace(/<br ?\/?>/g, ', ').replace(/<sup>(.*?)<\/sup>/g, '^$1').replace(/<[^>]+>/g, '')
  .replace(/\{\{(?:cvt|convert|val)\|([\d.,]+)\|-\|([\d.,]+)\|(?:u=)?([^|}]+).*?(\}\}|$)/g, '$1–$2 $3').replace(/\{\{(?:cvt|convert)\|([\d.,]+)\|([^|}]+).*?(\}\}|$)/g, '$1 $2')
  .replace(/\{\{val\|([\d.,]+)\|e=−6\}\}/g, '$1 × 10⁻⁶ ').replace(/\{\{val\|([\d.,]+)\|u=([^}]+)\}\}/g, '$1 $2').replace(/\{\{[a-zA-Z0-9]+\|([^}|]+)(\|[^}]*)?\}\}/g, '$1')
  .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/&nbsp;/g, ' ').replace(/''+/g, '').replace(/[|!\n]+/g, ' ').replace(/\s+/g, ' ').trim()
