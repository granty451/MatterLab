import { CELLS, type CellId } from '../src/lattice/cells'
import { Press, STUFF, stiffness } from '../src/lattice/squash'
const out = []
for (const thick of [2.7, 2]) for (const cell of Object.keys(CELLS) as CellId[]) {
  const d = { cell, size: 14, n: 2, thick, stuff: 'pla' as const }, { b, r } = new Press(d)
  out.push({ name: `${cell}, ${thick} mm struts`, points: b.points, struts: b.struts, r, side: b.side, E: STUFF.pla.E, nu: STUFF.pla.nu, flat: r / 2, ours: stiffness(d) })
}
console.log(JSON.stringify(out))
