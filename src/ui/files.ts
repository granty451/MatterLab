import { readAny, writeCif, writePoscar, writeXyz } from '../core/io'
import { readProject, writeProject, type Doc } from '../core/recipes'

/** Offered by the desktop app. In a browser it isn't there and we fall back to ordinary downloads. */
interface Desktop {
  open(): Promise<{ name: string; data: Uint8Array<ArrayBuffer> } | null>
  save(name: string, data: string, kind: 'text' | 'binary'): Promise<string | null>
  saveProject(name: string, files: Record<string, string>): Promise<string | null>
  engine: EngineLink
  /** Answers once there's a newer version. `installs` is false where the app can't replace itself. */
  updateReady(): Promise<{ installs: boolean }>; updateNow(): Promise<void>
}
/** The heavy physics engine, a separate program that only the desktop app can set up and run. */
export interface EngineLink {
  state(): Promise<{ cannot: string | null; ready: boolean; busy: boolean }>
  setUp(): Promise<void>; cancel(): Promise<void>; remove(): Promise<void>
  send(m: object): Promise<void>; hear(f: (m: any) => void): () => void
}
declare global { interface Window { matter?: Desktop; claude?: { use(name: string): Promise<any> } } }
export const desktop = typeof window === 'undefined' ? undefined : window.matter
const downloads = desktop ? null : window.claude?.use('downloads').catch(() => null)

export const safeName = (n: string) => n.replace(/[^\p{L}\p{N}\-_(), ]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'matterlab'

export function parse(name: string, text: string): Doc {
  if (/\.(json|matterlab)$/i.test(name)) return readProject(text)
  const s = readAny(name, text)
  return { name: name.replace(/\.\w+$/, ''), s, start: 'idea', how: `Opened from ${name}. MatterLab can't tell where the file came from.`, edited: true }
}
export type Format = 'project' | 'cif' | 'xyz' | 'poscar' | 'png'
export async function save(d: Doc, f: Format, steps: string[], picture: () => string): Promise<string | null> {
  const base = safeName(d.name)
  if (f === 'project' && desktop) {
    const files: Record<string, string> = { 'matterlab.json': writeProject(d, steps) }
    if (d.s.cell) files['structure.cif'] = writeCif(d.s, d.name); else files['structure.xyz'] = writeXyz(d.s, d.name)
    return desktop.saveProject(base, files)
  }
  const [name, data] = f === 'project' ? [`${base}.matterlab.json`, writeProject(d, steps)] : f === 'cif' ? [`${base}.cif`, writeCif(d.s, d.name)] : f === 'xyz' ? [`${base}.xyz`, writeXyz(d.s, d.name)] : f === 'poscar' ? [`${base}.vasp`, writePoscar(d.s, d.name)] : [`${base}.png`, picture()]
  if (desktop) return desktop.save(name, data, f === 'png' ? 'binary' : 'text')
  return offer(name, f === 'png' ? await (async () => { const b = atob(data.split(',')[1]); return new Blob([Uint8Array.from(b, c => c.charCodeAt(0))], { type: 'image/png' }) })() : new Blob([data], { type: 'text/plain' }))
}
/** Hands someone a finished file, wherever the app is running. */
export async function offer(name: string, blob: Blob): Promise<string | null> {
  if (desktop) return desktop.save(name, await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(new Error("That didn't save.")); r.readAsDataURL(blob) }), 'binary')
  if (window.claude) {
    const api = await downloads
    if (!api) throw new Error("This preview can't save files. The desktop app can.")
    await api.save({ filename: name, data: blob }); return name
  }
  // An iPhone home-screen app can't download, so hand the file to the share sheet, which has "Save to Files".
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' })
  if (matchMedia('(display-mode: standalone)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return name } catch (e) { if ((e as Error).name === 'AbortError') return null }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  return name
}
