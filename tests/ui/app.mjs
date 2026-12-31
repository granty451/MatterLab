// Uses MatterLab the way a person does: clicks, drags, types, saves, reopens. Run: npm run test:app
//   node tests/ui/app.mjs                 the desktop app from this folder
//   node tests/ui/app.mjs <path to app>   an installed or packaged copy
//   node tests/ui/app.mjs --phone         the single-page preview, at phone size with touch
// Set SHOTS=<folder> to keep screenshots, and HEAVY=1 to download, set up and use the heavy engine too (a few GB).
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron, chromium } from 'playwright-core'

const arg = process.argv[2], phone = arg === '--phone', tmp = mkdtempSync(join(tmpdir(), 'matterlab-')), errors = []
// Test machines have no graphics card, so the processor draws instead. Macs manage without.
const SOFT = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
// Test machines often have no graphics card. Windows and Linux ones draw in software. Mac ones differ, so try the app as it ships first and say which way worked.
const ways = !(process.env.CI || process.env.SOFT) ? [[]] : process.platform === 'darwin' ? [[], ['--ignore-gpu-blocklist'], SOFT, [...SOFT, '--ignore-gpu-blocklist', '--disable-gpu-sandbox']] : [[...SOFT, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])]]
let soft = ways[0]
let app, page
const listen = p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()) }) }
async function open() {
  if (phone) {
    app = await chromium.launch({ executablePath: process.env.CHROME, args: soft })
    page = await (await app.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage(); listen(page)
    await page.goto('file://' + resolve('dist-preview/index.html'))
  } else {
    app = await _electron.launch({ ...(arg ? { executablePath: resolve(arg), args: soft } : { args: ['.', ...soft] }), env: { ...process.env, MATTERLAB_DATA: join(tmp, 'settings') } })
    page = await app.firstWindow(); listen(page)
  }
  await page.waitForSelector('.panel.right', { state: 'attached' }); return page.waitForSelector('canvas', { timeout: ways.length > 1 ? 8000 : 30000 }).then(() => true, () => false)
}
async function start() {
  for (;;) {
    if (await open()) break
    const said = `The page says: ${await page.locator('body').innerText()}\n${errors.join('\n')}`; await app.close(); errors.length = 0; ways.shift()
    if (!ways.length) throw new Error(`No 3D view. ${said}`)
    console.log(`no 3D view with [${soft}], so trying [${ways[0]}]`); soft = ways[0]
  }
  await page.waitForTimeout(800)
}
const shot = n => process.env.SHOTS && page.screenshot({ path: join(process.env.SHOTS, `${phone ? 'phone' : 'desk'}-${n}.png`) })
const press = async s => { const l = page.locator(s).first(); if (phone) await l.tap(); else await l.click() }
const right = () => page.locator('.panel.right').innerText()
const at = id => page.evaluate(i => window.__scene.where(i), id)
const poke = async p => { if (phone) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); await page.waitForTimeout(150) }
const count = async () => parseInt((await page.locator('.bench').getAttribute('aria-label')).match(/(\d+) atom/)[1])
const label = () => page.locator('.stamp strong').innerText()
const step = async (n, f) => {
  try { await f() } catch (e) { const fps = await Promise.race([page.evaluate(() => new Promise(ok => { let k = 0; const t = performance.now(), g = () => { k++; if (performance.now() - t > 5000) ok(k / 5); else requestAnimationFrame(g) }; g() })), new Promise(ok => setTimeout(ok, 20_000, 'no'))]).catch(() => 'no'); console.log(`failed: ${n}. The page was drawing ${fps} frames a second. Play was holding ${await Promise.race([page.evaluate(() => JSON.stringify([window.__play?.held, window.__play?.now?.pulls])), new Promise(ok => setTimeout(ok, 20_000, 'no answer'))]).catch(() => 'no answer')}.`); throw e }
  console.log('ok', n)
}
/** Play redraws all the time, and without a graphics card a full window of it can take a second a frame. Fewer pixels, same checks. */
const resize = (w, h) => !phone && soft.length && app.evaluate(({ BrowserWindow }, s) => { BrowserWindow.getAllWindows()[0].setSize(...s) }, [w, h])
/** An atom you can really see: the topmost thing at its own spot. */
const visible = async (ids = 60) => page.evaluate(n => { for (let i = 0; i < n; i++) { const p = window.__scene.where(i); if (p && window.__scene.at(p.x, p.y) === i && document.elementFromPoint(p.x, p.y)?.tagName === 'CANVAS') return i } return -1 }, ids)
const library = async name => { if (phone) await press('.foot button:has-text("Library")'); else await press('[role=tab]:has-text("Library")'); await press(`.cards button:has(strong:text-is("${name}"))`); await page.waitForTimeout(900) }
const details = async f => { if (phone) await press('.foot button:has-text("Details")'); await page.waitForTimeout(350); await f(); if (phone) { await press('.panel.right .shut'); await page.waitForTimeout(350) } }

await start()
await step('the quick intro shows every screen, then lets you choose', async () => {
  for (const [title, screen] of [['atoms', '.bench'], ['nanobots', '.play'], ['suit', '.suit'], ['lattice', '.lattice'], ['Design', '.design']]) { await page.waitForSelector(`.tour h2:has-text("${title}")`); await page.waitForSelector(screen); await page.waitForTimeout(600); await shot(`0-${title}`); await press('.tour .go') }
  assert.equal(await page.locator('.tour,.design').count(), 0)
  await press('text="File"'); await press('text="Quick intro"'); await press('.tour .go'); await press('text="Stay here"'); assert.equal(await page.locator('.tour').count(), 0); assert.ok(await page.locator('.play').isVisible()); await press('text="Back to atoms"')
  await press('text="File"'); await press('text="Quick intro"'); await press('.tour .go'); await press('text="Back to atoms"'); assert.equal(await page.locator('.tour').count(), 0, 'going elsewhere ends it')
})
await step('opens on the welcome screen', async () => { assert.match(await page.locator('.welcome h2').innerText(), /atoms/); await shot('1-welcome') })
await step('the guided graphene tour can be finished', async () => {
  await press('text=Make graphene, step by step'); await page.waitForTimeout(400)
  await press('.cards button:has(strong:text-is("Graphene"))'); await page.waitForSelector('.guide h2:has-text("where a number")')
  if (phone) await press('.guide .go'); await page.waitForTimeout(400)
  await press('.props button >> nth=0'); await page.waitForSelector('.source'); assert.match(await page.locator('.source').innerText(), /Original source/); await shot('2-source')
  await page.waitForSelector('.guide h2:has-text("Knock out")'); if (phone) { await press('.guide .go'); } await page.waitForTimeout(500)
  const n = await count(), id = await visible(160); assert.ok(id >= 0, 'an atom is visible'); await poke(await at(id)); await shot('3-chosen')
  if (phone) await press('.foot .danger'); else await page.keyboard.press('Delete')
  assert.equal(await count(), n - 1); await page.waitForSelector('.guide h2:has-text("label change")'); if (phone) await press('.guide .go'); await page.waitForTimeout(400)
  assert.equal(await label(), 'Untested idea'); await press('.stamp'); await page.waitForSelector('.guide h2:has-text("whole idea")'); await shot('4-done')
  if (phone) await press('.panel.right .shut'); await page.waitForTimeout(400); await press('text=Start building')
})
await step('undo and redo', async () => { const n = await count(); await press('[aria-label=Undo]'); assert.equal(await count(), n + 1); await press('[aria-label=Redo]'); assert.equal(await count(), n) })
await step('build methane by hand, atom by atom', async () => {
  await press('text="File"'); await press('text=New, empty bench'); await page.waitForTimeout(500); assert.equal(await count(), 0)
  const put = async el => { await press('.rail .tile'); await press(`dialog .grid button[aria-label="${el}"]`) }, b = await page.locator('.bench').boundingBox()
  await put('Carbon'); await poke({ x: b.x + b.width / 2, y: b.y + b.height / 2 }); assert.equal(await count(), 1)
  await press('[aria-label="Fit to view"]'); await page.waitForTimeout(700); await put('Hydrogen'); for (let i = 0; i < 4; i++) await poke(await at(0))
  assert.equal(await count(), 5); await shot('5-methane')
  await details(async () => { const t = await right(); assert.match(t, /CH4|CH₄/); assert.doesNotMatch(t, /open bond|too close|overlap/i) })
})
await step('measure one of its angles', async () => {
  await press('[aria-label="Fit to view"]'); await page.waitForTimeout(700); await press('[aria-label=Measure]')
  const seen = await page.evaluate(() => [1, 2, 3, 4].filter(i => { const p = window.__scene.where(i); return window.__scene.at(p.x, p.y) === i })); assert.ok(seen.length >= 2)
  await poke(await at(seen[0])); await poke(await at(0)); await poke(await at(seen[1])); const deg = parseFloat(await page.locator('.ruler-label').innerText()); assert.ok(Math.abs(deg - 109.5) < 1, `angle ${deg}`); await shot('6-angle')
})
await step('cut a bond and join it again', async () => {
  await press('[aria-label="Join or cut"]'); const seen = await visible(5) || 1, bonds = () => page.evaluate(() => window.__scene.bonds()), n = await bonds()
  await poke(await at(0)); await poke(await at(seen)); assert.equal(await bonds(), n - 1); await poke(await at(0)); await poke(await at(seen)); assert.equal(await bonds(), n)
})
await step('drag an atom', async () => {
  await press('[aria-label="Choose and move"]'); const id = await visible(5), p = await at(id)
  if (phone) { const c = await page.context().newCDPSession(page), t = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); await t('touchStart', p.x, p.y); for (let i = 1; i <= 6; i++) await t('touchMove', p.x + 8 * i, p.y); await t('touchEnd') }
  else { await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 24, p.y, { steps: 4 }); await page.mouse.move(p.x + 48, p.y, { steps: 4 }); await page.mouse.up() }
  await page.waitForTimeout(200); const q = await at(id); assert.ok(Math.abs(q.x - p.x - 48) < 4 && Math.abs(q.y - p.y) < 4, `moved to ${q.x - p.x}, ${q.y - p.y}`); 
  // Phone Chromium swallows a tap that comes within about 200 ms of a swipe, on any page. If Undo still fails, the click count says whether the app is at fault.
  await page.waitForTimeout(500); await page.evaluate(() => { window.__clicks = 0; document.querySelector('[aria-label=Undo]').addEventListener('click', () => window.__clicks++) })
  await press('[aria-label=Undo]'); await page.waitForFunction(([i, x]) => Math.abs(window.__scene.where(i).x - x) < 1, [id, p.x], { timeout: 5000 }).catch(async () => { throw new Error(`Undo was clicked ${await page.evaluate(() => window.__clicks)} times and left atom ${id} at ${JSON.stringify(await at(id))}, from ${JSON.stringify(p)}. Redo ${await page.locator('[aria-label=Redo]').isEnabled() ? 'is' : 'is not'} lit, ${await count()} atoms. ${await page.locator('.toast').allInnerTexts()}`) })
})
await step('build every kind of nanotech', async () => {
  for (const [k, want] of [['Nested tubes', /3-wall/], ['Nanoparticle', /Au/], ['Twisted layers', /Twisted/], ['Ribbon', /ribbon/], ['Nanotube', /Nanotube/]]) {
    if (phone) await press('.foot button:has-text("Nano")'); else await press('[role=tab]:has-text("Nano")'); await press(`.kinds button:text-is("${k}")`); await press('.maker .go'); await page.waitForTimeout(900)
    assert.ok(await count() > 20); await shot(`7-${k.toLowerCase().replace(' ', '-')}`)
    await details(async () => { assert.equal(await label(), 'Plausible, not calculated', k); assert.match(await right() + await page.locator('#docname').inputValue(), want) })
  }
})
const rows = () => page.locator('.sim .live').innerText()
await step('simulate a nanotube: settle, stretch, heat', async () => {
  await press('.run'); await press('.sim .go'); await page.waitForSelector('.sim .end', { timeout: 60_000 }); assert.match(await page.locator('.sim .end').innerText(), /not that it would in real life/); await shot('12-settled')
  await press('.sim .kinds button:text-is("Stretch")'); const began = Date.now(); await press('.sim .go'); await page.waitForSelector('.sim .end', { timeout: 90_000 }); const g = parseFloat((await rows()).match(/Stiffness\s*([\d,]+)/)[1].replace(/,/g, '')); assert.ok(g > 800 && g < 1300, `stiffness ${g}`); assert.match(await page.locator('.sim .end').innerText(), /^It snapped/); await shot('13-stretched'); assert.ok(Date.now() - began > 4000, 'slow enough to watch')
  const by = async () => parseFloat((await rows()).match(/Stretched by\s*([\d.]+)/)[1]), most = await by(), slider = page.locator('.sim .drag input'); await slider.focus(); await page.keyboard.press('Home'); await page.waitForTimeout(150); assert.equal(await by(), 0); await slider.fill('10'); await page.waitForTimeout(150); assert.ok(await by() > 1 && await by() < most); await shot('13b-dragged')
  await press('.sim .kinds button:text-is("Heat")'); await press('.sim .go'); await page.waitForSelector('.sim .live:has-text("wander")', { timeout: 60_000 }); await page.waitForTimeout(1500); await press('.sim .go'); await shot('14-hot')
  const n = await count(); await press('text=Put it back'); await page.waitForTimeout(200); assert.equal(await label(), 'Plausible, not calculated'); await press('.sim summary'); await shot('15-trust'); await press('[aria-label="Close the simulator"]'); assert.equal(await count(), n)
})
await step('it says no when it has no model', async () => { await library('Table salt').catch(() => library('Titanium')); await press('.run'); assert.match(await page.locator('.sim').innerText(), /no quick model/); await shot('16-no'); await press('[aria-label="Close the simulator"]') })
await step('build a suit, piece by piece', async () => {
  await press(phone ? '.foot button:has-text("Suit")' : 'header button:text-is("Suit")'); await page.waitForSelector('.suit .go:enabled', { timeout: 60_000 }); await page.waitForTimeout(1200); await shot('17-suiting-up'); await page.waitForTimeout(4500); await shot('18-suit')
  const on = async () => +(await page.locator('.stage').getAttribute('aria-label')).match(/(\d+) of/)[1]; assert.equal(await on(), 13)
  await poke(await page.evaluate(() => window.__suit.where('chest'))); assert.equal(await page.locator('.tag strong').innerText(), 'Chest'); await press('.tag button:text-is("Take off")'); assert.equal(await on(), 12)
  await press('text=Take it all off'); assert.equal(await on(), 0); await press('.bits button:has-text("Helmet")'); await press('.bits button:has-text("Chest")'); assert.equal(await on(), 2); await page.waitForTimeout(900); await shot('19-two-pieces')
  await press('.suit .go:text-is("Suit up")'); await press('[aria-label=Graphite]'); await page.locator('.suit input[type=range]').first().fill('0.6'); await page.waitForTimeout(4600); await shot('20-apart')
})
await step('walk, fly and fire', async () => {
  await page.locator('.suit input[type=range]').first().fill('0'); const foot = () => page.evaluate(() => window.__suit.bones.foot.elements.slice(12, 15))
  for (const m of ['Walk', 'Fly', 'Fire']) { await press(`.suit button:text-is("${m}")`); assert.equal(await page.locator(`.suit button:text-is("${m}")`).getAttribute('aria-pressed'), 'true'); const a = await foot(); await page.waitForFunction(a => Math.hypot(...window.__suit.bones.foot.elements.slice(12, 15).map((v, i) => v - a[i])) > 15, a, { timeout: 60_000 }); await page.evaluate(t => window.__suit.jump(t), { Walk: 0.4, Fly: 5.5, Fire: 1.1 }[m]); await shot(`20-${m}`) }
  await press('.suit button:text-is("Stand")'); await page.waitForFunction(() => window.__suit.since === 1 && window.__suit.bones.hand2.elements.every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < 0.01), null, { timeout: 60_000 })
})
await step('size it and get a piece ready to print', async () => {
  await press('.suit [role=tab]:has-text("Your size")'); await shot('21-size'); await page.locator('.suit input[type=range]').first().fill('160'); await page.waitForFunction(() => { const top = Math.max(...window.__suit.figure.children.map(m => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox.max.y })); return top > 1570 && top < 1640 }, null, { timeout: 60_000 }); await page.waitForSelector('.working', { state: 'detached' })
  await press('.suit [role=tab]:has-text("Make it real")'); await press('.suit .go'); await page.waitForSelector('.suit .fact', { timeout: 60_000 }); assert.match(await page.locator('.suit .fact').innerText(), /^14 parts to print, about \d+ g/); await shot('22-print')
  const file = join(tmp, 'hand.3mf')
  if (phone) { const [d] = await Promise.all([page.waitForEvent('download'), press('.suit .go')]); await d.saveAs(file) } else { await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }) }, file); await press('.suit .go'); await page.waitForSelector('.toast:has-text("Saved")') }
  const f = readFileSync(file); assert.equal(f.subarray(0, 2).toString(), 'PK'); assert.ok(f.length > 20_000)
})
await step('zoom from the suit into its atoms', async () => { await press('.suit [role=tab]:has-text("Build")'); await press('.suit button:has-text("Zoom in to the atoms")'); await page.waitForSelector('.suit', { state: 'detached', timeout: 20_000 }); assert.ok(await count() > 100); assert.equal(await label(), 'Plausible, not calculated'); await shot('23-atoms') })
await step('play: steer the bots, draw, cover, drag and spray', async () => {
  await resize(1000, 640); page.setDefaultTimeout(90_000)
  await press(phone ? '.foot button:has-text("Play")' : 'header button:text-is("Play")'); await page.waitForFunction(() => window.__play?.now); await page.waitForTimeout(800)
  const spot = (x, y) => page.evaluate(([x, y]) => window.__play.where([x, y, window.__play.now.height(x, y)]), [x, y]), coats = () => page.evaluate(() => window.__play.now.coat.filter(Boolean).length)
  const cdp = phone && await page.context().newCDPSession(page), finger = async (type, p) => { if (phone) { await cdp.send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [p] }); if (type === 'up') await page.waitForTimeout(500) } else { if (p) await page.mouse.move(p.x, p.y); if (type !== 'move') await page.mouse[type]() } }
  const swipe = async (a, b) => { await finger('down', a); for (let i = 1; i <= 6; i++) await finger('move', { x: a.x + (b.x - a.x) * i / 6, y: a.y + (b.y - a.y) * i / 6 }); await page.waitForTimeout(200); await finger('up') }
  await swipe(await spot(0, 0), await spot(9, -9)); assert.ok(await page.evaluate(() => Math.hypot(window.__play.now.target[0] - 9, window.__play.now.target[1] + 9) < 2), 'the swarm was sent there')
  await page.waitForFunction(() => { const b = window.__play.now.bots; return b.reduce((q, o) => q + Math.hypot(o.p[0] - 9, o.p[1] + 9), 0) / b.length < 14 }, null, { timeout: 30_000 }); await shot('24-swarm')
  await press('.play button:text-is("Draw")'); await swipe(await spot(-9, 5), await spot(9, 5)); assert.ok(await page.evaluate(() => window.__play.now.busy) + await coats() > 4, 'the line became jobs, or atoms if the bots got there first'); await page.waitForFunction(() => !window.__play.now.busy, null, { timeout: 60_000 }); await page.waitForFunction(() => window.__play.now.coat.filter(Boolean).length > 4, null, { timeout: 10_000 }); await shot('25-drawn') // Dropped atoms join the simulation every third frame, so the last few show up just after the bots finish.
  const drawn = await coats(); await page.waitForFunction(() => { const w = window.__play.now; return w.bots.every(b => [w.floor, w.ground(b.p[0], b.p[1])].every(z => Math.abs(b.p[2] - z - 2.7) < 0.5)) }, null, { timeout: 30_000 }) // Bots stand on the stage when they finish.
  await press('.play button:text-is("Undo")'); await page.waitForFunction(n => window.__play.now.coat.filter(Boolean).length < n, drawn, { timeout: 60_000 })
  await page.fill('.play form input', 'Hi'); await press('text=Write it'); assert.ok(await page.evaluate(() => window.__play.now.busy) > 8, 'the word became jobs'); await page.waitForFunction(() => window.__play.now.coat.filter(Boolean).length > 8, null, { timeout: 60_000 }); await shot('29-writing')
  await press('.hands button:has-text("Spray")'); const n = await coats(), mid = await spot(0, -5); await page.evaluate(() => { window.__stopped = []; addEventListener('touchstart', e => window.__stopped.push(e.defaultPrevented)) }); await finger('down', mid); await page.waitForFunction(n => window.__play.now.coat.filter(Boolean).length > n + 3, n, { timeout: 30_000 }); await finger('up'); assert.equal(await page.evaluate(() => String(getSelection())), '', 'holding to spray selects nothing'); if (phone) assert.deepEqual(await page.evaluate(() => window.__stopped), [true], 'the phone is told not to select on a long press')
  await press('.hands button:has-text("Drag")'); await press('.play button:text-is("Lift")'); await page.waitForTimeout(300)
  // A settled atom with nothing in front of it. One behind a fixed edge atom can't be picked up.
  const at = await page.evaluate(() => { const v = window.__play, w = v.now; for (let i = 0; i < w.id.length; i++) if (w.coat[i] && !w.loose[i]) { const p = v.where(w.spot(i)); if (document.elementFromPoint(p.x, p.y)?.tagName === 'CANVAS' && v.hit(p.x, p.y) === i) return p } })
  await finger('down', at); for (let i = 1; i <= 5; i++) await finger('move', { x: at.x, y: at.y - 6 * i }); await page.waitForFunction(() => window.__play.held.length === 1 && window.__play.effort() > 0); await page.waitForSelector('.dock .fine:has-text("Pulling with")'); await shot('26-dragged'); await finger('up'); assert.equal(await page.evaluate(() => window.__play.held.length), 0)
  await press('.hands button:has-text("Bots")'); await press('.play button:text-is("Cover")'); const was = await page.evaluate(() => window.__play.now.covered); await press('text=Cover it all'); await page.waitForFunction(q => window.__play.now.covered > q + 0.1, was, { timeout: 60_000 }); await shot('27-covering')
  await press('.play button:text-is("Orders")'); await press('.ready button:text-is("Sort")'); assert.equal(await page.locator('.orders li').count(), 2); await page.waitForFunction(() => window.__play.now.built.done > 2, null, { timeout: 60_000 }); await press('.ready button:text-is("Wall")'); await press('.orders [aria-label="Small"]'); await page.selectOption('.orders [aria-label="What to do with it"]', 'patch'); const to = await spot(12, 0); await swipe(to, to); assert.ok(await page.evaluate(() => { const q = window.__play.now.rules[0]; return q.make === 'patch' && q.big === 1 && Math.abs(q.x - 12) < 2 }), 'the order changed and moved'); await page.waitForFunction(() => window.__play.now.built.done > 5, null, { timeout: 60_000 }); await shot('30-orders')
  await press('.dock summary'); await press('.play button:text-is("Bumps")'); assert.equal(await coats(), 0); await press('.play fieldset[aria-label=Surface] button:has-text("Copper")'); assert.equal(await page.evaluate(() => window.__play.now.surface), 'Cu'); await page.waitForTimeout(400); await shot('28-bumps')
  await press('text=Back to atoms'); await page.waitForSelector('.play', { state: 'detached' }); await resize(1360, 860); page.setDefaultTimeout(30_000)
})
await step('squash a lattice, snap one, print it and test it', async () => {
  await press(phone ? '.foot button:has-text("Lattice")' : 'header button:text-is("Lattice")'); const ready = cell => page.waitForFunction(c => { const r = window.__lattice?.run; return r?.frames.at(-1)?.by > 0.19 && r.design.cell === c }, cell, { timeout: 90_000 }); await ready('waist'); await page.waitForTimeout(300); await shot('35-lattice')
  const mid = await page.evaluate(() => window.__lattice.view.where()), read = () => page.locator('.read').innerText(); await page.mouse.move(mid.x, mid.y); await page.mouse.down(); await page.mouse.move(mid.x, mid.y + 40, { steps: 5 }); await page.waitForTimeout(150); assert.match(await read(), /mm narrower/); assert.ok(parseFloat(await read()) > 1); await shot('36-squashed'); assert.ok(parseFloat((await read()).match(/([\d.]+)\s+mm down/)[1]) > 6, 'a short drag goes a long way'); await page.mouse.move(mid.x, mid.y + 400, { steps: 8 }); await page.waitForSelector('.nudge:has-text("half its height")', { timeout: 120_000 }); await shot('36b-crushed'); await page.waitForSelector('text=/kg with 1.2 mm struts, and/'); await page.mouse.up(); await page.waitForFunction(() => /^0\s/.test(document.querySelector('.read').innerText))
  await press('.lattice .bits button:has-text("Octet")'); await press('.lattice .kinds button:text-is("PLA")'); await page.waitForFunction(() => { const r = window.__lattice.run; return r.done && r.design.cell === 'octet' && r.design.stuff === 'pla' }, null, { timeout: 90_000 }); await page.locator('.lattice input[type=range]').first().fill('1'); await page.waitForSelector('.read .snap'); await shot('37-snapped')
  await press('.lattice [role=tab]:has-text("Print")'); const file = join(tmp, 'lattice.3mf')
  if (phone) { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), press('.lattice .go')]); await d.saveAs(file) } else { await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }) }, file); await press('.lattice .go'); await page.waitForSelector('.toast:has-text("Saved")', { timeout: 60_000 }) }
  assert.ok(readFileSync(file).length > 200_000); await press('.lattice [role=tab]:has-text("Test it")'); await page.waitForSelector('.lattice .fact:has-text("Octet lattice, PLA")')
  for (const [kg, mm] of [['20', '0.1'], ['60', '0.2']]) { await page.fill('[aria-label^="Weight on top"]', kg); await page.fill('[aria-label^="How far"]', mm); await press('.lattice .xyz button') } assert.match(await page.locator('.lattice .fact[role=status]').innerText(), /% softer than predicted, from 2/); await shot('38-tested')
  await press('text=Back to atoms'); await page.waitForSelector('.lattice', { state: 'detached' })
})
await step('design a part: drag it, cut it, draw one, save it', async () => {
  await press(phone ? '.foot button:has-text("Design")' : 'header button:text-is("Design")'); await page.waitForFunction(() => window.__design && !/ 0 shapes/.test(document.querySelector('.design .stage').ariaLabel) && !document.querySelector('.design .working')); await page.waitForTimeout(500); await shot('29-design')
  const shapes = async () => +(await page.locator('.design .stage').getAttribute('aria-label')).match(/(\d+) shapes/)[1], n = await shapes(), spot = p => page.evaluate(p => window.__design.where(p), p), field = name => page.locator(`.trio label:has(span:text-is("${name}")) input`)
  const cdp = phone && await page.context().newCDPSession(page), finger = async (type, p) => { if (phone) { await cdp.send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [p] }); if (type === 'up') await page.waitForTimeout(500) } else { if (p) await page.mouse.move(p.x, p.y); if (type !== 'move') await page.mouse[type]() } }
  await press('text=Clear the bed'); assert.equal(await shapes(), 0); await press('[aria-label=Undo] >> visible=true'); assert.equal(await shapes(), n); await press('text=Clear the bed')
  await press('.shapes button:has-text("Box")'); await page.waitForTimeout(500); assert.equal(await field('Across').inputValue(), '0')
  await press('[role=tab]:has-text("Shapes")'); const a = await spot([18, -18, 20]), b = await spot([48, -18, 20]); await finger('down', a); for (let i = 1; i <= 6; i++) await finger('move', { x: a.x + (b.x - a.x) * i / 6, y: a.y + (b.y - a.y) * i / 6 }); await finger('up'); await page.waitForTimeout(150)
  await page.waitForSelector('.trio'); const across = +await field('Across').inputValue(); assert.ok(Math.abs(across - 30) <= 2, `slid to ${across}`); await press('[aria-label=Undo] >> visible=true'); await poke(await spot([18, -18, 20])); assert.equal(await field('Across').inputValue(), '0', 'one undo takes back the whole drag')
  await field('Tall').fill('30'); assert.equal(await field('Up').inputValue(), '15', 'it grows from the bed up'); await press('text=Cut a hole in it'); assert.equal(await shapes(), 2); await shot('30-hole')
  await press('.over button:text-is("Size")'); await press('text=See it finished'); await shot('31-finished'); await press('text=Keep editing')
  await press('[role=tab]:has-text("Shapes")'); await press('text=Draw one'); const p = await page.locator('.pad [role=img]').boundingBox(), round = i => ({ x: p.x + p.width * (0.5 + 0.3 * Math.cos(i / 24 * 6.28)), y: p.y + p.height * (0.5 + 0.2 * Math.sin(i / 24 * 6.28)) })
  await finger('down', round(0)); for (let i = 1; i < 24; i++) await finger('move', round(i)); await finger('up'); await page.waitForTimeout(500); await shot('32-draw'); await press('text=Make it solid'); await page.waitForSelector('.pad', { state: 'detached', timeout: 5000 }); assert.equal(await shapes(), 3); assert.ok(Math.abs(+await field('Wide').inputValue() - 60) <= 3)
  await press('.design [role=tab]:has-text("Make it real")'); assert.match(await page.locator('.design .fact').innerText(), /in 2 separate pieces\. About \d+ g/); await shot('33-print')
  const save = async (button, name) => { const file = join(tmp, name); if (phone) { const [d] = await Promise.all([page.waitForEvent('download'), press(button)]); await d.saveAs(file) } else { await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }) }, file); await press(button); await page.waitForSelector(`.toast:has-text("Saved ${name}")`) } return file }
  assert.equal(readFileSync(await save('.design .go', 'part.3mf')).subarray(0, 2).toString(), 'PK')
  await press('.design [role=tab]:has-text("Shapes")'); const kept = await save('text=Save it', 'part.json'); await press('.bits button:has-text("Hinge")'); await page.waitForFunction(() => / 2 shapes/.test(document.querySelector('.design .stage').ariaLabel)); await page.waitForTimeout(500); await shot('34-hinge'); await press('.bits button:has-text("Mars rover")'); await page.waitForFunction(() => / 1 shapes/.test(document.querySelector('.design .stage').ariaLabel), null, { timeout: 60_000 }); await page.waitForTimeout(700); await shot('34b-rover'); await page.locator('#designfile').setInputFiles(kept); await page.waitForSelector('.toast:has-text("Opened")'); assert.equal(await shapes(), 3)
  await press('text=Back to atoms'); await page.waitForSelector('.design', { state: 'detached' })
})
await step('share each kind of build with a link, and open them again', async () => {
  const go = async n => { if (n) await press(phone ? `.foot button:has-text("${n}")` : `header button:text-is("${n}")`); await page.waitForTimeout(600) }, stage = '.stage'
  const link = async () => { await press('header button:text-is("Share")'); const v = await page.locator('.share input').inputValue(); assert.match(v, /^https:\/\/granty451\.github\.io\/MatterLab\/#b=[\w-]+$/); return v }
  const shut = () => press('.share [aria-label=Close]'), home = async () => { await press('text=Back to atoms'); await page.waitForSelector('.suit,.play', { state: 'detached' }) }
  const visit = async (l, yes = true) => { await page.evaluate(h => { location.hash = h }, new URL(l).hash); await press(`.share button:text-is("${yes ? 'Open it' : 'Keep mine'}")`); await page.waitForSelector('.share', { state: 'detached' }); assert.equal(await page.evaluate(() => location.hash), '') }
  await library('Diamond'); const n = await count(), atoms = await link(); await shot('41-share'); if (!phone) { await press('text="Copy link"'); await page.waitForSelector('.toast:has-text("Link copied")') } await shut()
  await library('Copper'); const mine = await count(); await visit(atoms, false); assert.equal(await count(), mine, 'keeping mine changes nothing'); await visit(atoms); await page.waitForTimeout(700); assert.equal(await count(), n); assert.equal(await label(), 'Made and tested'); await press('[aria-label=Undo]'); assert.equal(await count(), mine)
  await go('Suit'); await press('text=Take it all off'); await press('.bits button:has-text("Helmet")'); await press('[aria-label=Jade]'); const suit = await link(); await shut(); await press('[aria-label=Midnight]'); await press('.bits button:has-text("Chest")'); await visit(suit); await page.waitForSelector('[aria-label=Jade][aria-pressed=true]'); assert.match(await page.locator(stage).getAttribute('aria-label'), / 1 of/); await home()
  await go('Lattice'); await press('.lattice .bits button:has-text("Octet")'); const block = await link(); await shut(); await press('.lattice .bits button >> nth=0'); await home(); await visit(block); await page.waitForSelector('.lattice .bits button[aria-pressed=true]:has-text("Octet")'); await home()
  const shapes = async () => +(await page.locator('.design .stage').getAttribute('aria-label')).match(/(\d+) shapes/)[1], holds = n => page.waitForFunction(n => document.querySelector('.design .stage')?.ariaLabel.includes(` ${n} shapes`) && !document.querySelector('.design .working'), n, { timeout: 60_000 })
  await go('Design'); await page.waitForSelector('.bits button:has-text("Pair of gears"):enabled'); await press('.bits button:has-text("Pair of gears")'); await page.waitForFunction(() => !document.querySelector('.design .working')); await page.waitForTimeout(500); await press('.shapes button:has-text("Heart")'); const all = await shapes(), part = await link(); assert.ok(part.length < 2000, `ready-made parts are only named, not carried: ${part.length}`); await shut()
  await press('[role=tab]:has-text("Shapes")'); await press('text=Clear the bed'); await holds(0); await home()
  await page.evaluate(() => new Promise(ok => { const r = indexedDB.open('matterlab'); r.onsuccess = () => { const q = r.result.transaction('models', 'readwrite'); q.objectStore('models').clear(); q.oncomplete = ok } })) // As it would be on someone else's device.
  await visit(part); await holds(all); await page.waitForTimeout(500); await shot('42-shared-design'); await home()
  await resize(1000, 640); page.setDefaultTimeout(90_000); await go('Play'); await page.waitForFunction(() => window.__play?.now); await press('.play button:text-is("Draw")'); await page.fill('.play form input', 'Hi'); await press('text=Write it'); await page.waitForFunction(() => window.__play.now.coat.filter(Boolean).length > 3, null, { timeout: 60_000 }); const places = () => page.evaluate(() => Object.values(window.__play.now.drawing).flat().sort().join()), drew = await places(), play = await link(); await shot('43-share-play'); await shut(); await home()
  await page.evaluate(h => { location.hash = h }, new URL(play).hash); await page.waitForFunction(() => window.__play?.now.busy); assert.equal(await places(), drew); await page.waitForFunction(() => window.__play.now.coat.filter(Boolean).length > 3, null, { timeout: 60_000 }); await shot('44-shared-play')
  await press('.play button:text-is("Orders")'); await press('.play button:text-is("Fort")'); const orders = () => page.evaluate(() => JSON.stringify([window.__play.now.order, window.__play.now.rules])), told = await orders(), fort = await link(); await shut(); await home(); await page.evaluate(h => { location.hash = h }, new URL(fort).hash); await page.waitForSelector('.orders li >> nth=1'); assert.equal(await orders(), told); await page.waitForFunction(() => window.__play.now.built.done > 0, null, { timeout: 60_000 }); await shot('45-shared-orders'); await home(); await resize(1360, 860); page.setDefaultTimeout(30_000)
  await page.evaluate(h => { location.hash = h }, new URL(atoms).hash.slice(0, -9)); await page.waitForSelector('.toast.bad:has-text("cut short")')
})
await step('bring in a build made in Blender, cut it, print it, and find it still there', async () => {
  const shapes = async () => +(await page.locator('.design .stage').getAttribute('aria-label')).match(/(\d+) shapes/)[1], rover = resolve('tests/models/rover.glb'), longest = page.locator('label:has(span:text-is("Longest side")) input'), said = t => page.waitForSelector(`.toast:has-text("${t}")`)
  // Dropped or opened on the atoms, a 3D file goes to the design screen by itself.
  if (phone) await page.locator('#openfile').setInputFiles(rover); else { await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }) }, rover); await press('text="File"'); await press('text=Open a file') }
  await said('Brought in rover.glb'); await page.waitForFunction(() => window.__design); await page.waitForTimeout(700); assert.equal(await longest.inputValue(), '200'); await shot('39-rover')
  await press('.design [role=tab]:has-text("Shapes")'); await press('text=Clear the bed'); await page.locator('#buildfile').setInputFiles(rover); await longest.waitFor(); await page.waitForTimeout(600); assert.equal(await shapes(), 1)
  await longest.fill('120'); assert.equal(await page.locator('.trio label:has(span:text-is("Tall")) input').inputValue(), '78'); await press('text=Cut a hole in it'); await page.waitForTimeout(300); await press('text=See it finished'); await shot('40-rover-cut'); await press('text=Keep editing')
  await press('.design [role=tab]:has-text("Make it real")'); assert.match(await page.locator('.design .fact').innerText(), /^120 × 78 × 78 mm, in 1 separate piece/)
  await press('.design [role=tab]:has-text("Shapes")'); await page.locator('#buildfile').setInputFiles({ name: 'robot.blend', mimeType: '', buffer: Buffer.from('BLENDER') }); await said('File, Export, glTF'); assert.equal(await shapes(), 2)
  await page.locator('#buildfile').setInputFiles(join(tmp, 'part.3mf')); await said('Brought in part.3mf'); assert.equal(await shapes(), 3); await press('[aria-label=Undo] >> visible=true'); assert.equal(await shapes(), 2)
  await page.locator('#buildfile').setInputFiles(resolve('tests/models/open.glb')); await page.waitForSelector('.design .note:has-text("gaps in its surface")'); assert.equal(await shapes(), 3); await page.waitForTimeout(700); await shot('41-gaps')
  await page.waitForTimeout(500); await page.reload(); await page.waitForSelector('canvas'); await press(phone ? '.foot button:has-text("Design")' : 'header button:text-is("Design")'); await page.waitForFunction(() => window.__design); await page.waitForTimeout(700); assert.equal(await shapes(), 3, 'your builds came back'); await shot('42-back')
  await press('text=Back to atoms'); await page.waitForSelector('.design', { state: 'detached' })
})
await step('no part of the page spills sideways', async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)))

if (!phone) {
  await step('box-select, copy, and swap an element', async () => {
    await library('Copper'); const b = await page.locator('.bench').boundingBox(), n = await count()
    await page.keyboard.down('Shift'); await page.mouse.move(b.x + 120, b.y + 90); await page.mouse.down(); await page.mouse.move(b.x + b.width - 60, b.y + b.height - 60, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Shift')
    const got = +(await right()).match(/(\d+) atoms chosen/)[1]; assert.ok(got > n * .8 && got <= n); await page.keyboard.press('Control+a'); assert.match(await right(), new RegExp(`${n} atoms chosen`)); await press('.chosen button:has-text("Change element")'); await press('dialog button[aria-label="Gold"]'); assert.match(await right(), /Au/); assert.equal(await label(), 'Untested idea')
    await press('.chosen button:has-text("Duplicate")'); assert.equal(await count(), n * 2)
  })
  await step('a bigger untouched crystal keeps its label', async () => {
    await press('.levels button:has-text("Intermediate")'); await library('Diamond'); const n = await count(); await press('.xyz button:has-text("Repeat")'); await page.waitForTimeout(700); assert.equal(await count(), n * 8); assert.equal(await label(), 'Made and tested'); await shot('8-diamond')
  })
  await step('invent a crystal', async () => { await press('[role=tab]:has-text("Crystal")'); await page.selectOption('#seatA', 'Au').catch(async () => page.locator('[id^=seat]').first().selectOption('Au')); await press('.maker .go'); await page.waitForTimeout(700); assert.match(await label(), /Untested idea|Conflicts/); await press('.levels button:has-text("Advanced")'); await shot('9-advanced') })
  await step('the heavy engine explains itself first', async () => {
    await library('Copper'); await press('.run'); await press('.which button:text-is("Heavy")'); await page.waitForSelector('.sim .setup, .sim p:has-text("Intel Macs")'); await shot('17-heavy'); if (!process.env.HEAVY) await press('[aria-label="Close the simulator"]')
  })
  if (process.env.HEAVY) await step('set up the heavy engine, stretch copper, heat salt', async () => {
    const done = page.waitForSelector('.sim .kinds button:text-is("Stretch"):not([aria-disabled])', { timeout: 900_000 }), bad = page.waitForSelector('.toast:has-text("Setting up")', { timeout: 900_000 }); done.catch(() => {}); bad.catch(() => {})
    await press('.setup .go'); let said = ''; const tell = setInterval(async () => { const t = await page.locator('.setup p').first().innerText({ timeout: 500 }).catch(() => ''); if (t && t !== said) console.log('  ', said = t) }, 1000)
    await Promise.race([done, bad.then(async t => { throw new Error(await t.innerText()) })]).finally(() => clearInterval(tell)); await shot('18-heavy-ready')
    await press('.sim .kinds button:text-is("Stretch")'); await press('.sim .go'); const began = Date.now(), watch = setInterval(async () => console.log(`   ${Math.round((Date.now() - began) / 1000)} s:`, (await rows().catch(() => 'nothing yet')).replace(/\s+/g, ' ')), 30_000)
    await page.waitForSelector('.sim .live:has-text("Stiffness")', { timeout: 400_000 }).finally(() => clearInterval(watch)); await press('.sim .go'); await page.waitForSelector('.sim .drag'); await shot('19-heavy-stretched'); const text = await rows(), g = parseFloat(text.match(/Stiffness\s*([\d,]+)/)[1]); assert.ok(g > 50 && g < 72, text) // 56 to 61 when worked out separately, 67 measured.
    await page.locator('.sim .drag input').fill('1'); await press('text=Put it back')
    await library('Table salt'); await press('.which button:text-is("Heavy")').catch(() => {}); await press('.sim .kinds button:text-is("Heat")'); await press('.sim .go'); await page.waitForSelector('.sim .live:has-text("wander")', { timeout: 120_000 })
    const time = async () => parseFloat((await rows()).match(/Time passed\s*([\d.]+)/)[1]); await page.waitForTimeout(3000); await press('.sim .go'); await page.waitForTimeout(400); const held = await time(); await page.waitForTimeout(1500); assert.equal(await time(), held); await press('.sim .go'); await page.waitForTimeout(3000); assert.ok(await time() > held, 'carries on after a pause'); await shot('20-heavy-hot'); await press('.sim .go')
    await press('.sim summary'); assert.match(await page.locator('.sim details').innerText(), /running on/); await press('text=Remove the heavy engine'); await page.waitForSelector('.setup .go', { timeout: 60_000 }); assert.ok(!existsSync(join(tmp, 'settings', 'engine')), 'nothing left behind'); await press('[aria-label="Close the simulator"]')
  })
  await step('dark colours', async () => { await press('text="File"'); await press('text=Dark colours'); await page.waitForTimeout(300); await shot('10-dark'); await press('.rail .tile'); await shot('11-table'); await page.keyboard.press('Escape'); await press('text="File"'); await press('text=Light colours') })
  await step('save a project folder, quit, reopen it', async () => {
    await library('Magnesium oxide').catch(() => library('Copper')); const n = await count(), name = await page.locator('#docname').inputValue()
    const pick = p => app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); dialog.showMessageBox = async () => ({ response: 0 }) }, p)
    await pick(tmp); for (let i = 0; i < 2; i++) { await page.keyboard.press('Control+s'); await page.waitForSelector('.toast:has-text("Saved")'); await page.waitForTimeout(300) }
    const dir = readdirSync(tmp).find(f => existsSync(join(tmp, f, 'matterlab.json'))); assert.ok(dir, 'folder made'); for (let i = 0; i < 50 && readdirSync(join(tmp, dir)).some(f => f.endsWith('.saving')); i++) await page.waitForTimeout(100) // the first save's message can still be up while the second one writes
    assert.deepEqual(readdirSync(join(tmp, dir)).sort(), ['matterlab.json', 'structure.cif'])
    const saved = async (f, more) => { const p = join(tmp, f); for (let i = 0; i < 100 && !(existsSync(p) && statSync(p).size > more); i++) await page.waitForTimeout(100); assert.ok(existsSync(p) && statSync(p).size > more, f + ' saved'); return readFileSync(p) } // a slow machine can take a while to write
    for (const [f, m] of [['CIF', 'cif'], ['XYZ', 'xyz'], ['POSCAR', 'vasp']]) { await pick(join(tmp, 'out.' + m)); await press('text="File"'); await press(`text=Export ${f}`); await saved('out.' + m, 100) }
    await pick(join(tmp, 'pic.png')); await press('text="File"'); await press('text=Save a picture'); assert.equal((await saved('pic.png', 8)).subarray(1, 4).toString(), 'PNG')
    await page.waitForTimeout(800); await app.close(); await start(); assert.equal(await count(), n, 'bench came back by itself')
    await library('Copper'); await pick(join(tmp, dir, 'matterlab.json')); await page.keyboard.press('Control+o'); await page.waitForSelector('.toast:has-text("Opened")'); assert.equal(await count(), n); assert.equal(await page.locator('#docname').inputValue(), name); assert.equal(await label(), 'Made and tested')
    await pick(join(tmp, 'out.cif')); await page.keyboard.press('Control+o'); await page.waitForFunction(() => document.querySelector('#docname').value === 'out'); assert.equal(await count(), n); assert.equal(await label(), 'Untested idea')
  })
  await step('the page has no way into the computer', async () => assert.deepEqual(await page.evaluate(() => [typeof window.require, typeof window.process, Object.keys(window.matter).sort().join()]), ['undefined', 'undefined', 'engine,open,save,saveProject,updateNow,updateReady']))
}
assert.deepEqual(errors, []); await app.close(); console.log('All good')
