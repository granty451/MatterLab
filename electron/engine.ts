import { app, net } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, openSync } from 'node:fs'
import { mkdir, readFile, rename, rm, statfs, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

/* The heavy physics engine is an add-on: its own Python, kept in one folder that Remove deletes. The app works without it. */
const UV = 'https://github.com/astral-sh/uv/releases/download/0.11.32/uv-', MODEL = 'https://github.com/ACEsuit/mace-mp/releases/download/mace_mpa_0/mace-mpa-0-medium.model'
const MODEL_SHA = '75428afe3a1d7d8062e19bcaabd5c433623cabf308242ec9fb493e38604fb638'
const FOR: Record<string, [string, string]> = { // uv, and the SHA-256 its makers publish.
  'win32 x64': ['x86_64-pc-windows-msvc.zip', 'acfde570451cfdb8689fa159a138ee805ba4e241c466432750302c86254b0984'],
  'darwin arm64': ['aarch64-apple-darwin.tar.gz', 'ed336d0ba49db8ef89b2b41fffa372ce63bd032f22a56f001c265891aec32829'],
  'linux x64': ['x86_64-unknown-linux-gnu.tar.gz', 'aab924fd522efd06f1c5f3b93a243864fc453132c94b2dc49f1371b528a4b967']
}
const windows = process.platform === 'win32', mine = FOR[`${process.platform} ${process.arch}`]
const home = () => join(app.getPath('userData'), 'engine'), at = (...p: string[]) => join(home(), ...p)
const shipped = (f: string) => app.isPackaged ? join(process.resourcesPath, 'engine', f) : join(__dirname, '..', 'engine', f)
const python = () => windows ? at('python', 'Scripts', 'python.exe') : at('python', 'bin', 'python'), model = () => at('mace-mpa-0-medium.model')
const cannot = () => mine ? null
  : process.platform === 'darwin' ? app.runningUnderARM64Translation ? 'This is the Intel version of MatterLab on an Apple chip Mac. Install the Apple chip version to use the heavy engine.' : "Intel Macs can't run the heavy engine, because the software it needs (PyTorch) stopped supporting them."
  : 'The heavy engine only runs on 64-bit Windows, Linux and Macs with an Apple chip.'
/** What was set up, so a newer MatterLab that needs different packages asks again. */
const wanted = async () => createHash('sha256').update(await readFile(shipped('requirements.txt'))).update(MODEL_SHA).digest('hex')

let tell: (m: unknown) => void = () => {}, busy: AbortController | null = null, engine: ChildProcess | null = null
export const onEngine = (f: (m: unknown) => void) => { tell = f }

export async function engineState() {
  const done = await readFile(at('ready'), 'utf8').catch(() => '')
  return { cannot: cannot(), ready: !!mine && done === await wanted(), busy: !!busy }
}
async function sha(path: string) { const h = createHash('sha256'); await pipeline(createReadStream(path), h); return h.digest('hex') }
/** Downloads a file unless the right one is already there. Only a file with the expected fingerprint is ever kept. */
async function fetchFile(url: string, to: string, want: string, signal: AbortSignal, say: (part: number) => void) {
  if (existsSync(to) && await sha(to) === want) return
  const r = await net.fetch(url, { signal }); if (!r.ok || !r.body) throw new Error(`${new URL(url).host} answered ${r.status}.`)
  const all = +(r.headers.get('content-length') ?? 0), part = `${to}.part`; let got = 0
  await pipeline(Readable.fromWeb(r.body as never).on('data', (d: Buffer) => { got += d.length; if (all) say(got / all) }), createWriteStream(part), { signal })
  if (await sha(part) !== want) { await rm(part, { force: true }); throw new Error("A download wasn't the file MatterLab expected, so it was thrown away.") }
  await rm(to, { force: true }); await rename(part, to)
}
function run(cmd: string, args: string[], signal: AbortSignal, heard: (line: string) => void = () => {}) {
  return new Promise<void>((ok, no) => {
    const env = { ...process.env, UV_CACHE_DIR: at('cache'), UV_PYTHON_INSTALL_DIR: at('pythons'), UV_NO_CONFIG: '1', UV_LINK_MODE: 'copy' }, c = spawn(cmd, args, { env, signal, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }); let last = ''
    createInterface(c.stderr!).on('line', l => { last = (last + '\n' + l).slice(-1500); heard(l) }); c.on('error', no); c.on('close', n => n ? no(new Error(last.trim() || `${cmd} stopped with code ${n}.`)) : ok())
  })
}
const hasNvidia = (signal: AbortSignal) => process.platform === 'darwin' ? Promise.resolve(false) : run('nvidia-smi', [], signal).then(() => true, () => { signal.throwIfAborted(); return false })

export async function setUpEngine() {
  if (cannot()) throw new Error(cannot()!)
  if (busy) return
  const { signal } = busy = new AbortController(), say = (step: number, text: string) => tell({ setup: { step, of: 4, text } })
  try {
    await stopEngine(); await mkdir(home(), { recursive: true }); await rm(at('ready'), { force: true })
    const nvidia = await hasNvidia(signal), need = nvidia ? 15 : 4, disk = await statfs(home())
    if (disk.bavail * disk.bsize < need * 1e9) throw new Error(`Setting up needs about ${need} GB of free space, and there isn't that much.`)
    const [file, hash] = mine, tool = at(windows ? 'uv.exe' : 'uv')
    say(1, 'Getting the installer'); await fetchFile(UV + file, at(file), hash, signal, () => {})
    await run(windows ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', at(file), '-C', home(), ...(windows ? [] : ['--strip-components=1'])], signal)
    say(2, 'Getting Python'); await rm(at('python'), { recursive: true, force: true }); await run(tool, ['venv', '--managed-python', '--python', '3.12', at('python')], signal)
    say(3, nvidia ? 'Getting the physics packages for your NVIDIA card. This is the big one.' : 'Getting the physics packages. This is the big one.')
    // Which PyTorch: Windows gets the graphics card one from PyTorch's own site, Linux gets the small one there when there is no card. PyPI has the right one otherwise.
    const torch = windows && nvidia ? ['--torch-backend', 'cu128'] : process.platform === 'linux' && !nvidia ? ['--torch-backend', 'cpu'] : []
    await run(tool, ['pip', 'install', '--python', python(), '--only-binary', ':all:', '--no-binary', 'python-hostlist', ...torch, '-r', shipped('requirements.txt')], signal, l => { const g = /^\s*(Downloading|Downloaded|Building|Built|Installed)\s+(\S+)/.exec(l); if (g) say(3, `Getting the physics packages. ${g[1]} ${g[2]}${g[1] === 'Installed' ? ' packages' : ''}`) })
    say(4, 'Getting the physics model, 80 MB'); let told = 0
    await fetchFile(MODEL, model(), MODEL_SHA, signal, p => { if (p - told > 0.05) { told = p; say(4, `Getting the physics model, ${Math.round(p * 80)} of 80 MB`) } })
    say(4, 'Trying it out'); await wake(); await rm(at('cache'), { recursive: true, force: true }); await writeFile(at('ready'), await wanted())
  } catch (e) {
    await stopEngine(); if (signal.aborted) return
    await writeFile(at('setup-problem.txt'), String((e as Error).stack ?? e)).catch(() => {})
    const why = (e as Error).message; throw new Error(/net::|dns|connect|timed out|network|fetch/i.test(why) ? 'The download stopped. Check your internet connection and press Set it up again. It carries on from where it got to.' : `Setting up didn't work. ${why.length < 200 ? why : `The details are in ${at('setup-problem.txt')}.`}`)
  } finally { busy = null }
}
export async function removeEngine() { busy?.abort(); await stopEngine(); await rm(home(), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }) }
export const cancelSetUp = async () => { busy?.abort() }

export function stopEngine() {
  const c = engine; engine = null; if (!c || c.exitCode !== null) return Promise.resolve()
  return new Promise<void>(ok => { c.once('close', () => ok()); c.kill() })
}
let ready: Promise<void> | null = null
/** Starts the engine if it isn't running, and resolves once it has loaded its model. */
function wake() {
  if (engine) return ready!
  // -I keeps the engine to its own packages, whatever else is on this computer.
  const c = engine = spawn(python(), ['-I', '-X', 'utf8', shipped('engine.py'), model()], { windowsHide: true, stdio: ['pipe', 'pipe', openSync(at('log.txt'), 'w')] })
  c.stdin!.on('error', () => {}) // It closed first. 'close' below says so.
  return ready = new Promise<void>((ok, no) => {
    createInterface(c.stdout!).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.ready) ok(); else if (m.error) no(new Error(m.error)); tell(m) })
    const over = () => { no(new Error('The engine stopped before it was ready.')); if (engine === c) { engine = null; tell({ error: 'The heavy engine stopped. Press Start to wake it up again.' }) } }
    c.on('error', over); c.on('close', over)
  })
}
/** Passes one message to the engine. Only a new job wakes it. */
export async function toEngine(m: Record<string, unknown>) {
  if (m.job) { if (!(await engineState()).ready) throw new Error('Set the heavy engine up first.'); wake().catch(() => {}) }
  engine?.stdin!.write(JSON.stringify(m) + '\n')
}
