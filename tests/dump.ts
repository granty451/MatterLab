import { writeFileSync } from 'node:fs'
import cards from '../src/data/cards.json'
import * as B from '../src/core/builders'
import { writeCif, writePoscar, writeXyz } from '../src/core/io'
const out = (f: string, t: string) => writeFileSync(`${process.argv[2]}/${f}`, t)
const cr = (id: string) => { const s = cards.find(c => c.id === id)!.structure as any; return B.crystal(s.cell, s.atoms) }
for (const [n, m] of [[5, 5], [9, 0], [8, 4], [6, 3]]) out(`tube${n}${m}.xyz`, writeXyz(B.tube(n, m, 1)))
out('zigzag.xyz', writeXyz(B.ribbon('zigzag', 4, 3, true))); out('armchair.xyz', writeXyz(B.ribbon('armchair', 6, 3, true)))
out('cu.cif', writeCif(cr('copper'), 'Copper')); out('cu.vasp', writePoscar(cr('copper'))); out('cu.xyz', writeXyz(cr('copper'))); out('mgo.cif', writeCif(cr('magnesia')))
