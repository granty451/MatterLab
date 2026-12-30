import { writeFileSync } from 'node:fs'
import cards from '../src/data/cards.json'
import * as B from '../src/core/builders'
import { writeCif, writePoscar, writeXyz } from '../src/core/io'
import type { Structure, V3 } from '../src/core/structure'
import { FLAT, pick, strong, TERSOFF, type Model } from '../src/sim/models'
import { Sim } from '../src/sim/sim'
const out = (f: string, t: string) => writeFileSync(`${process.argv[2]}/${f}`, t)
const cr = (id: string) => { const s = cards.find(c => c.id === id)!.structure as any; return B.crystal(s.cell, s.atoms) }
for (const [n, m] of [[5, 5], [9, 0], [8, 4], [6, 3]]) out(`tube${n}${m}.xyz`, writeXyz(B.tube(n, m, 1)))
out('zigzag.xyz', writeXyz(B.ribbon('zigzag', 4, 3, true))); out('armchair.xyz', writeXyz(B.ribbon('armchair', 6, 3, true)))
out('cu.cif', writeCif(cr('copper'), 'Copper')); out('cu.vasp', writePoscar(cr('copper'))); out('cu.xyz', writeXyz(cr('copper'))); out('mgo.cif', writeCif(cr('magnesia')))

// Energies and forces from our own model code, for ASE to check.
const shaken = (s: Structure, by: number) => { let q = 5; const r = () => (q = (q * 16807) % 2147483647) / 2147483647 - 0.5; return { ...s, atoms: s.atoms.map(a => ({ ...a, p: a.p.map(v => v + by * r()) as V3 })) } }
const swap = (s: Structure, f: (i: number) => string) => ({ ...s, atoms: s.atoms.map((a, i) => ({ ...a, el: f(i) })) })
const jobs: [string, Structure][] = [['graphene', B.graphene(2, 2)], ['tube', B.tube(5, 2, 1)], ['diamond', cr('diamond')], ['silicon', cr('silicon')], ['germanium', cr('germanium')], ['silicon carbide', cr('sic')], ['boron nitride and carbon', swap(B.graphene(3, 2), i => 'BNC'[i % 3])]]
out('forces.json', JSON.stringify(jobs.map(([name, s]) => { const t = shaken(s, 0.25), m = pick(t); if (typeof m === 'string') throw new Error(`${name}: ${m}`); const q = new Sim(t, m); return { name, table: m.name === 'Tersoff' ? TERSOFF : FLAT, cell: t.cell, pbc: t.pbc, atoms: t.atoms.map(a => [a.el, ...a.p]), e: q.e, f: [...q.f] } })))

// The breaking formula, pulled hard enough for bonds to be on their way out.
const pulled: [string, Structure, number, number][] = [['a sheet', B.graphene(3, 2), 0.3, 0.4], ['a tube', B.tube(5, 2, 1), 0.3, 0.35], ['diamond', cr('diamond'), 0.5, 0.2], ['a ragged ball', B.particle(cr('diamond'), 'ball', 10), 0.9, 0]]
out('breaking.json', JSON.stringify(pulled.map(([name, s, by, pull]) => { const q = new Sim(shaken(s, by), strong(s) as Model); q.strain(s.pbc[2] && !s.pbc[0] ? 2 : 0, pull); const e = q.forces(); return { name, cell: q.cell, pbc: q.pbc, x: [...q.x], e, f: [...q.f] } })))
