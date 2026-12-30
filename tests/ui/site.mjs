// Opens the website the way a phone does, then cuts the internet and opens it again. Run: npm run site && node tests/ui/site.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { chromium } from 'playwright-core'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }, errors = []
let mark = '', stall = false
// Served from a folder, as GitHub Pages does, so a path that only works at the top of a site fails here.
const server = createServer(async (q, r) => {
  const f = q.url.split('?')[0].replace(/^\/MatterLab\//, '') || 'index.html'
  if (stall) return
  try { if (!q.url.startsWith('/MatterLab/')) throw 0; const b = await readFile(join('dist-site', f)); r.writeHead(200, { 'content-type': TYPES[extname(f)] }); r.end(f === 'index.html' ? b + mark : b) } catch { r.writeHead(404); r.end() }
}).listen(0)
await new Promise(ok => server.once('listening', ok))
const url = `http://localhost:${server.address().port}/MatterLab/`
const app = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] })
const context = await app.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), page = await context.newPage()
page.on('pageerror', e => errors.push(e.message))
const step = async (n, f) => { await f(); console.log('ok', n) }, ready = () => page.waitForSelector('canvas', { timeout: 30_000 })

await step('opens and keeps a copy', async () => { await page.goto(url); await ready(); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => navigator.serviceWorker.controller) })
// One page at a time, because two drawing at once can stall a slow test machine. The blank page between makes each address load afresh.
const visit = async to => { await page.goto('about:blank'); await page.goto(to); await ready() }
await step('a shared link goes past the intro', async () => { await visit(url + '#b=x'); assert.equal(await page.locator('.tour').count(), 0) })
await step('the intro shows once', async () => { await visit(url); await page.locator('text=Skip the intro').tap(); await page.reload(); await ready(); assert.equal(await page.locator('.tour').count(), 0) })
await step('Chrome says it can be installed', async () => {
  const cdp = await context.newCDPSession(page), m = await cdp.send('Page.getAppManifest'); assert.deepEqual(m.errors, [])
  // A Playwright window counts as private browsing, which is the one complaint to expect.
  assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors.map(e => e.errorId).filter(e => e !== 'in-incognito'), [])
  for (const s of [180, 192, 512]) assert.deepEqual(await page.evaluate(async s => { const i = new Image(); i.src = `icon-${s}.png`; await i.decode(); return [i.naturalWidth, i.naturalHeight] }, s), [s, s])
})
await step('a link from someone opens their build straight away', async () => {
  await page.locator('text="Share"').tap(); const end = new URL(await page.locator('.share input').inputValue()).hash
  // One page at a time, because a test machine with no graphics card may stop drawing one that's behind another.
  await page.goto('about:blank'); await page.goto(url + end); await ready(); const seen = () => page.evaluate(() => ({ name: document.querySelector('#docname')?.value, label: document.querySelector('.stamp strong')?.textContent, welcome: !!document.querySelector('.welcome'), toast: document.querySelector('.toast')?.textContent, at: location.href }))
  await page.waitForSelector('.welcome', { state: 'detached' }).catch(async () => { throw new Error(`The link didn't open: ${JSON.stringify(await seen())}`) })
  const s = await seen(); assert.deepEqual([s.name, s.label, s.at], ['3-wall nanotube', 'Plausible, not calculated', url])
  await page.waitForFunction(() => localStorage.getItem('matterlab.bench')); await page.evaluate(() => localStorage.removeItem('matterlab.bench')); await page.reload(); await page.waitForSelector('.welcome')
})
await step('a new version shows on the next open', async () => { mark = '<i id="v2"></i>'; await page.reload(); await ready(); assert.equal(await page.locator('#v2').count(), 1) })
// Times the copy arriving, not the page drawing, which alone can take 14 seconds on a busy test machine.
await step('a stuck connection still opens the kept copy', async () => { stall = true; await page.reload(); await ready(); const wait = await page.evaluate(() => performance.getEntriesByType('navigation')[0].responseStart); assert.ok(wait > 2_500 && wait < 8_000, `the copy took ${Math.round(wait)} ms`); assert.equal(await page.locator('#v2').count(), 1) })
await step('opens and works with no internet', async () => {
  server.closeAllConnections(); await new Promise(ok => server.close(ok))
  await page.reload(); await ready(); await page.locator('text=Make graphene, step by step').tap(); await page.locator('.cards button:has(strong:text-is("Graphene"))').tap()
  await page.waitForFunction(() => /[1-9]\d* atom/.test(document.querySelector('.bench').ariaLabel))
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'site-offline.png') })
})
await step('from the home screen, saving opens the share sheet', async () => {
  await page.evaluate(() => { const m = matchMedia; window.matchMedia = q => q.includes('standalone') ? { matches: true } : m(q); navigator.canShare = () => true; navigator.share = async d => { window.shared = d.files[0].name } })
  await page.locator('text="File"').tap(); await page.locator('text=Export XYZ').tap(); await page.waitForFunction(() => window.shared?.endsWith('.xyz'), null, { timeout: 10_000 })
})
assert.deepEqual(errors, []); await app.close(); console.log('All good')
