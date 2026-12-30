// Checks that an installed MatterLab turns itself into a newer one. It uses your real settings folder, so it's meant for test machines.
//   node tests/ui/update.mjs <installed .exe or .AppImage> <folder with a newer build and its latest.yml> <button|close>
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { _electron } from 'playwright-core'

const [app, feed, how] = [resolve(process.argv[2]), resolve(process.argv[3]), process.argv[4]], windows = process.platform === 'win32'
const newest = /^version: (.+)$/m.exec(readFileSync(join(feed, windows ? 'latest.yml' : 'latest-linux.yml'), 'utf8'))[1].trim()
const server = createServer((q, r) => { const f = join(feed, basename(decodeURIComponent(new URL(q.url, 'http://x').pathname))); if (existsSync(f)) createReadStream(f).pipe(r); else r.writeHead(404).end() }).listen(0, '127.0.0.1')
await new Promise(ok => server.once('listening', ok))

/** An AppImage is one sealed file, so it's unpacked to run it, the way it does itself. */
function unpack() {
  if (windows) return { exe: app, res: join(dirname(app), 'resources') }
  const d = mkdtempSync(join(tmpdir(), 'matterlab-')); execFileSync(app, ['--appimage-extract'], { cwd: d, stdio: 'ignore' })
  return { exe: join(d, 'squashfs-root', 'matterlab'), res: join(d, 'squashfs-root', 'resources') }
}
const env = { ...process.env, ...(!windows && { APPIMAGE: app, APPIMAGE_EXTRACT_AND_RUN: '1' }) }; delete env.MATTERLAB_DATA
const start = exe => _electron.launch({ executablePath: exe, args: windows ? [] : ['--no-sandbox'], env })
const stopAll = () => { try { windows ? execFileSync('taskkill', ['/F', '/T', '/IM', 'MatterLab.exe'], { stdio: 'ignore' }) : execFileSync('pkill', ['-x', 'matterlab'], { stdio: 'ignore' }) } catch { /* none running */ } }
const version = () => windows ? execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${app}').VersionInfo.ProductVersion`], { encoding: 'utf8' }).trim() : ''
setTimeout(() => { console.error('Gave up after 5 minutes.'); stopAll(); process.exit(1) }, 300_000).unref()
const wait = ms => new Promise(ok => setTimeout(ok, ms))

const old = unpack()
// The same installed app, looking for updates on this computer instead of GitHub.
writeFileSync(join(old.res, 'app-update.yml'), `provider: generic\nurl: http://127.0.0.1:${server.address().port}\nupdaterCacheDirName: matterlab-updater\n`)
const before = readFileSync(app), a = await start(old.exe), page = await a.firstWindow(), was = await a.evaluate(({ app }) => app.getVersion())
assert.notEqual(was, newest); console.log('ok starts as', was)
await page.waitForSelector('.update', { timeout: 120_000 }); if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'update.png') })
assert.match(await page.locator('.update').innerText(), /new version is ready/); console.log('ok finds the newer one and downloads it')
// Not Playwright's own 'close': the restarted app shares the old one's output, so that waits for both.
const gone = new Promise(ok => a.process().once('exit', ok))
if (how === 'button') await page.click('.update .go').catch(() => {}); else await a.evaluate(({ app }) => { app.quit() }).catch(() => {})
await gone
// Windows won't let anyone read the file while the installer writes it, which just means it isn't done.
const swapped = () => { try { return !readFileSync(app).equals(before) && (!windows || version().startsWith(newest)) } catch { return false } }
for (let i = 0; i < 60 && !swapped(); i++) await wait(2000)
await wait(5000)
if (how === 'button') {
  const running = () => windows ? /^MatterLab\.exe/m.test(execFileSync('tasklist', { encoding: 'utf8' })) : /^matterlab$/m.test(execFileSync('ps', ['-A', '-o', 'comm'], { encoding: 'utf8' }))
  for (let i = 0; i < 30 && !running(); i++) await wait(1000)
  assert.ok(running(), 'it opens again by itself'); console.log('ok opens again by itself')
}
stopAll(); await wait(2000)
const b = await start(unpack().exe); assert.equal(await b.evaluate(({ app }) => app.getVersion()), newest); await (await b.firstWindow()).waitForSelector('header'); await b.close(); server.close()
console.log(`ok is ${newest} after`, how === 'button' ? 'pressing Restart now' : 'closing it'); process.exit(0)
