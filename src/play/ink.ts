/** Letters five dots tall, and little pictures, for the bots to build out of atoms. Top row first. */
const FONT: Record<string, string> = {
  A: '.#./#.#/###/#.#/#.#', B: '##./#.#/##./#.#/##.', C: '.##/#../#../#../.##', D: '##./#.#/#.#/#.#/##.', E: '###/#../##./#../###', F: '###/#../##./#../#..', G: '.##/#../#.#/#.#/.##', H: '#.#/#.#/###/#.#/#.#', I: '#/#/#/#/#', J: '..#/..#/..#/#.#/.#.', K: '#.#/#.#/##./#.#/#.#', L: '#../#../#../#../###', M: '#...#/##.##/#.#.#/#...#/#...#',
  N: '#..#/##.#/#.##/#..#/#..#', O: '###/#.#/#.#/#.#/###', P: '##./#.#/##./#../#..', Q: '.##./#..#/#..#/#.#./.#.#', R: '##./#.#/##./#.#/#.#', S: '.##/#../.#./..#/##.', T: '###/.#./.#./.#./.#.', U: '#.#/#.#/#.#/#.#/###', V: '#.#/#.#/#.#/#.#/.#.', W: '#...#/#...#/#.#.#/##.##/#...#', X: '#.#/#.#/.#./#.#/#.#', Y: '#.#/#.#/.#./.#./.#.', Z: '###/..#/.#./#../###',
  0: '.#./#.#/#.#/#.#/.#.', 1: '.#/##/.#/.#/.#', 2: '##./..#/.#./#../###', 3: '##./..#/.#./..#/##.', 4: '#.#/#.#/###/..#/..#', 5: '###/#../##./..#/##.', 6: '.##/#../##./#.#/.#.', 7: '###/..#/.#./.#./.#.', 8: '.#./#.#/.#./#.#/.#.', 9: '.#./#.#/.##/..#/##.', '!': '#/#/#/./#', '?': '##./..#/.#./.../.#.', '.': '././././#', '-': '../../##/../..', '+': '.../.#./###/.#./...', '&': '.#../#.#./.#../#.#./.#.#', ' ': '../../../../..',
}
export const STAMPS = {
  heart: '.##...##./####.####/#########/#########/.#######./..#####../...###.../....#....', star: '.....#...../.....#...../....###..../###########/..#######../...#####.../...#####.../..###.###../..#.....#..',
  smile: '..#####../.#.....#./#..#.#..#/#..#.#..#/#.......#/#.#...#.#/#..###..#/.#.....#./..#####..', bot: '....#..../..#####../.#######./.##.#.##./.#######./#.#####.#/#..#.#..#/..#...#..',
}
type Dots = [number, number][]
const dots = (s: string): Dots => s.split('/').flatMap((row, y) => [...row].flatMap((c, x) => c === '#' ? [[x, -y] as [number, number]] : []))
const width = (s: string) => s.indexOf('/')
/** A picture as steps right and up from its middle. */
export const stamp = (name: keyof typeof STAMPS): Dots => { const s = STAMPS[name], w = width(s), h = s.split('/').length; return dots(s).map(([x, y]) => [x - (w >> 1), y + (h >> 1)]) }

/** Lays writing out on a grid this many dots wide and tall, in the middle, with (0, 0) at the bottom left. Null if it can't fit, or there's nothing to write. */
export function letters(text: string, wide: number, tall: number): Dots | null {
  const clean = [...text.normalize('NFD').toUpperCase()].filter(c => c in FONT).join('').trim(); if (!clean) return null
  const long = (s: string) => [...s].reduce((n, c) => n + width(FONT[c]) + 1, -1), lines: string[] = []
  for (const word of clean.split(/ +/)) {
    if (lines.length && long(`${lines.at(-1)} ${word}`) <= wide) { lines[lines.length - 1] += ` ${word}`; continue }
    let line = ''; for (const c of word) { if (line && long(line + c) > wide) { lines.push(line); line = '' } line += c } lines.push(line)
  }
  const high = 6 * lines.length - 1; if (high > tall) return null
  return lines.flatMap((line, k) => { let x = Math.floor((wide - long(line)) / 2); const top = Math.floor((tall + high) / 2) - 1 - 6 * k; return [...line].flatMap(c => { const o = x; x += width(FONT[c]) + 1; return dots(FONT[c]).map(([a, b]) => [o + a, top + b] as [number, number]) }) })
}
