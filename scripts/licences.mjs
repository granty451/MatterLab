// Stops the build if anything that ships with the app has a licence that doesn't fit MIT.
// Writes THIRD-PARTY.md. With --check, fails if that file is out of date.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
const OK = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'OFL-1.1', 'CC0-1.0', 'BlueOak-1.0.0', 'Python-2.0'])
// Says MIT in its package.json but ships no licence file.
const BARE = { 'lazy-val': 'MIT, by Vladimir Krivosheev. https://github.com/develar/lazy-val' }
const read = p => JSON.parse(readFileSync(p, 'utf8')), lock = read('package-lock.json').packages, want = [...Object.keys(read('package.json').dependencies), 'electron'].map(n => `node_modules/${n}`), seen = new Map()
while (want.length) {
  const dir = want.pop(), p = read(`${dir}/package.json`), n = p.name; if (seen.has(n)) continue
  if (!lock[dir]) throw new Error(`${n} is not in package-lock.json`)
  const file = readdirSync(dir).find(f => /^licen[cs]e/i.test(f)); seen.set(n, { v: p.version, l: p.license, text: file ? readFileSync(`${dir}/${file}`, 'utf8').trim() : BARE[n] ?? '' })
  // Electron's own npm dependencies only download it. They don't ship.
  if (n !== 'electron') want.push(...Object.keys(p.dependencies ?? {}).map(d => [`${dir}/node_modules/${d}`, `node_modules/${d}`].find(existsSync)).filter(Boolean))
}
const rows = [...seen].sort(([a], [b]) => a < b ? -1 : 1), bad = rows.filter(([, x]) => !OK.has(x.l) || !x.text)
if (bad.length) { console.error('Licence problem:', bad.map(([n, x]) => `${n} (${x.l || 'no licence'}${x.text ? '' : ', no licence text'})`).join(', ')); process.exit(1) }
const out = `# Third-party code\n\nMatterLab ships with these. Made by \`npm run check:licences\`, so don't edit it by hand.\nElectron also bundles Chromium and Node.js. Their notices are in \`LICENSES.chromium.html\` inside the installed app.\nWhere the data came from is in [DATA.md](docs/DATA.md).\n\n${rows.map(([n, x]) => `- ${n} ${x.v}, ${x.l}`).join('\n')}\n\n${rows.map(([n, x]) => `## ${n}\n\n\`\`\`\n${x.text}\n\`\`\`\n`).join('\n')}`
if (process.argv.includes('--check')) { if (!existsSync('THIRD-PARTY.md') || readFileSync('THIRD-PARTY.md', 'utf8').replace(/\r/g, '') !== out.replace(/\r/g, '')) { console.error('THIRD-PARTY.md is out of date. Run npm run check:licences.'); process.exit(1) } } else writeFileSync('THIRD-PARTY.md', out)
console.log(`${rows.length} shipped packages, all with licences that fit MIT`)
