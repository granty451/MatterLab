import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, shell, type IpcMainInvokeEvent } from 'electron'
import { access, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { cancelSetUp, engineState, onEngine, removeEngine, setUpEngine, stopEngine, toEngine } from './engine'
import { cleanName, PROJECT_FILES } from './names'
import { startUpdates, updateNow, updateReady } from './update'

const HOME = 'app://matterlab/', DIST = join(__dirname, '..', 'dist')
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'"
let win: BrowserWindow | null = null, folder: string | undefined

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
// The tests give each run its own settings folder.
if (process.env.MATTERLAB_DATA) app.setPath('userData', process.env.MATTERLAB_DATA)
if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus() })

/** Every request from the page passes through here, and only MatterLab's own page may ask. */
function handle<T extends unknown[], R>(name: string, f: (...a: T) => Promise<R>) {
  ipcMain.handle(name, (e: IpcMainInvokeEvent, ...a) => {
    if (!e.senderFrame?.url.startsWith(HOME)) throw new Error('Blocked')
    return f(...a as T)
  })
}
/** Writes to a spare file first, so a crash half way can't ruin the old one. */
async function put(path: string, data: string | Buffer) { const t = `${path}.saving`; await writeFile(t, data); await rename(t, path) }
const exists = (p: string) => access(p).then(() => true, () => false)

handle('open', async () => {
  const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], defaultPath: folder, filters: [{ name: 'Atoms, projects and 3D builds', extensions: ['json', 'cif', 'xyz', 'extxyz', 'vasp', 'poscar', 'glb', 'gltf', 'stl', 'obj', '3mf'] }, { name: 'All files', extensions: ['*'] }] })
  if (r.canceled) return null
  if ((await stat(r.filePaths[0])).size > 100e6) throw new Error('That file is too big to open here.')
  return { name: basename(r.filePaths[0]), data: await readFile(r.filePaths[0]) }
})
handle('save', async (name: string, data: string, kind: string) => {
  const r = await dialog.showSaveDialog(win!, { defaultPath: folder ? join(folder, cleanName(name)) : cleanName(name) })
  if (r.canceled) return null
  await put(r.filePath, kind === 'binary' ? Buffer.from(String(data).split(',')[1], 'base64') : String(data)); return basename(r.filePath)
})
handle('saveProject', async (name: string, files: Record<string, string>) => {
  const r = await dialog.showOpenDialog(win!, { title: 'Choose where to keep the project', buttonLabel: 'Save here', defaultPath: folder, properties: ['openDirectory', 'createDirectory'] })
  if (r.canceled) return null
  folder = r.filePaths[0]; const dir = join(folder, cleanName(name))
  if (await exists(dir)) {
    if (!await exists(join(dir, 'matterlab.json'))) throw new Error(`There's already a folder called ${basename(dir)} there, and it isn't a MatterLab project. Rename yours or pick another place.`)
    const a = await dialog.showMessageBox(win!, { type: 'question', message: `Replace the saved project "${basename(dir)}"?`, detail: 'Other files in that folder are left alone.', buttons: ['Replace', 'Cancel'], defaultId: 0, cancelId: 1 })
    if (a.response) return null
  }
  await mkdir(dir, { recursive: true })
  for (const f of PROJECT_FILES) if (typeof files[f] === 'string') await put(join(dir, f), files[f]); else await rm(join(dir, f), { force: true })
  return basename(dir)
})

handle('engineState', engineState); handle('engineSetUp', setUpEngine); handle('engineCancel', cancelSetUp); handle('engineRemove', removeEngine); handle('engineSend', toEngine)
handle('updateReady', updateReady); handle('updateNow', updateNow)
onEngine(m => { if (win && !win.isDestroyed()) win.webContents.send('engine', m) })

app.whenReady().then(() => {
  protocol.handle('app', async q => {
    const u = new URL(q.url), path = normalize(join(DIST, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)))
    if (u.host !== 'matterlab' || !path.startsWith(DIST + sep)) return new Response('Not found', { status: 404 })
    try { const r = await net.fetch(pathToFileURL(path).href), h = new Headers(r.headers); h.set('Content-Security-Policy', CSP); return new Response(r.body, { headers: h }) } catch { return new Response('Not found', { status: 404 }) }
  })
  session.defaultSession.setSpellCheckerLanguages([]) // Otherwise Chromium downloads a dictionary from Google, even with spellcheck off below.
  session.defaultSession.setPermissionRequestHandler((_, what, ok) => ok(what === 'clipboard-sanitized-write')) // Only for Copy link.
  // The app has its own File menu and shortcuts. A Mac still needs the system one for quit, copy and paste.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null)
  startUpdates()
  open(); app.on('activate', () => { if (!win) open() })
})
app.on('window-all-closed', () => { void cancelSetUp(); void stopEngine(); if (process.platform !== 'darwin') app.quit() })

function open() {
  win = new BrowserWindow({ width: 1360, height: 860, minWidth: 380, minHeight: 520, title: 'MatterLab', show: false, webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } })
  win.once('ready-to-show', () => win?.show()); win.on('closed', () => { win = null })
  // Links to sources open in your normal browser. Nothing else may leave the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', e => e.preventDefault())
  void win.loadURL(HOME)
}
