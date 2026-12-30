import type { V3 } from '../core/structure'

/** A build someone brought in. Millimetres, with its middle at zero. Shapes point at it by key, so moving or copying one costs nothing. */
export interface Model {
  name: string; size: V3; points: Float32Array; faces: Uint32Array
  /** Colour runs as [colour, first triangle]. Null where the file didn't say. */
  paint: [string | null, number][]
  /** False when the surface has gaps, so there's no inside to cut or print. */
  solid: boolean
}
export const MAX_FACES = 500_000
export const models = new Map<string, Model>()
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(16).padStart(2, '0')).join('')
export const isKey = (k: unknown): k is string => typeof k === 'string' && /^[0-9a-f]{20}$/.test(k)

export function measure(points: Float32Array): { lo: V3; size: V3 } {
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < points.length; i++) { const k = i % 3; if (points[i] < lo[k]) lo[k] = points[i]; if (points[i] > hi[k]) hi[k] = points[i] }
  return { lo, size: hi.map((v, k) => v - lo[k]) as V3 }
}
/** Checks a saved model all the way through, so a damaged one can't break the app. */
export function sound(m: any): Model | null {
  const { points, faces, paint } = m ?? {}
  if (!(points instanceof Float32Array) || !(faces instanceof Uint32Array) || !points.length || !faces.length || points.length % 3 || faces.length % 3 || faces.length > 3 * MAX_FACES || points.length > 9 * MAX_FACES) return null
  const n = points.length / 3; if (!points.every(Number.isFinite) || !faces.every(i => i < n)) return null
  const runs = (Array.isArray(paint) ? paint : []).filter((r, i, l) => Array.isArray(r) && Number.isInteger(r[1]) && r[1] >= 0 && r[1] * 3 < faces.length && (!i || r[1] > l[i - 1]?.[1])).map(([c, at]) => [/^#[0-9a-f]{6}$/i.test(c) ? c : null, at]) as Model['paint']
  return { name: String(m.name).slice(0, 80), size: measure(points).size, points, faces, paint: runs.length && runs[0][1] === 0 ? runs : [[null, 0]], solid: m.solid === true }
}

// ---- Inside a saved design, the numbers travel as text. ----
const toText = (a: Float32Array | Uint32Array) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s) }
const toBytes = (s: unknown) => Uint8Array.from(atob(String(s)), c => c.charCodeAt(0)).buffer
export const pack = (keys: Iterable<string>) => Object.fromEntries([...new Set(keys)].flatMap(k => { const m = models.get(k); return m ? [[k, { ...m, points: toText(m.points), faces: toText(m.faces) }]] : [] }))
/** Takes the models out of a saved design. */
export function unpack(raw: unknown) {
  if (!raw || typeof raw !== 'object') return
  for (const [k, m] of Object.entries(raw)) if (isKey(k) && !models.has(k)) try { const got = sound({ ...m, points: new Float32Array(toBytes(m.points)), faces: new Uint32Array(toBytes(m.faces)) }); if (got) keep(k, got) } catch { /* damaged: its shape gets left out */ }
}

// ---- On this device they live in the browser's database, because ordinary browser storage is far too small. ----
let base: Promise<IDBDatabase> | undefined
const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const shelf = async (mode: IDBTransactionMode) => (await (base ??= (() => { const r = indexedDB.open('matterlab', 1); r.onupgradeneeded = () => r.result.createObjectStore('models'); return done(r) })())).transaction('models', mode).objectStore('models')
/** Holds on to a model, and says whether it'll still be here next time. */
export async function keep(key: string, m: Model): Promise<boolean> { models.set(key, m); try { await done((await shelf('readwrite')).put(m, key)); return true } catch { return false } }
/** Gets back the models a design needs. */
export async function fetchModels(keys: Iterable<string>) {
  for (const k of new Set(keys)) if (!models.has(k)) try { const m = sound(await done((await shelf('readonly')).get(k))); if (m) models.set(k, m) } catch { /* private window: nothing was kept */ }
}
/** Throws out stored models that the saved design no longer mentions. */
export async function sweep(saved: string) { try { const s = await shelf('readwrite'); for (const k of await done(s.getAllKeys())) if (!saved.includes(String(k))) s.delete(k) } catch { /* nothing to tidy */ } }
