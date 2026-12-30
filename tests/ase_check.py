"""Second opinion: compares MatterLab's builders and files with ASE. Run: npm run test:ase"""
import subprocess, sys, tempfile, pathlib, numpy as np
from ase import Atoms
from ase.io import read
from ase.build import nanotube, graphene_nanoribbon, bulk
from ase.neighborlist import neighbor_list
d = pathlib.Path(tempfile.mkdtemp()); subprocess.run(["npx", "esbuild", "tests/dump.ts", "--bundle", "--platform=node", "--format=cjs", f"--outfile={d}/dump.cjs", "--log-level=error"], check=True)
subprocess.run(["node", f"{d}/dump.cjs", str(d)], check=True)
def shells(a, r=4.0): return np.sort(neighbor_list("d", a, r))
def same(name, a, b, tol=2e-3):
    assert sorted(a.get_chemical_symbols()) == sorted(b.get_chemical_symbols()), (name, a, b)
    x, y = shells(a), shells(b); assert len(x) == len(y) and np.abs(x - y).max() < tol, (name, len(x), len(y)); print("ok", name, len(a), "atoms")
for n, m in ((5, 5), (9, 0), (8, 4), (6, 3)): same(f"tube {n},{m}", read(d / f"tube{n}{m}.xyz"), nanotube(n, m, length=1, bond=1.42, vacuum=8))
for t in ("zigzag", "armchair"): same(f"ribbon {t}", read(d / f"{t}.xyz"), graphene_nanoribbon(*((4, 3) if t == "zigzag" else (3, 3)), type=t, saturated=True, C_H=1.09, C_C=1.42, vacuum=7.5))
for f in ("cif", "vasp", "xyz"): same(f"copper .{f}", read(d / f"cu.{f}"), bulk("Cu", cubic=True, a=3.615))
same("magnesia .cif", read(d / "mgo.cif"), bulk("MgO", "rocksalt", a=4.212, cubic=True))
import json
from ase.build import molecule
for m in json.load(open("src/data/molecules.json", encoding="utf8")):
    a = molecule(m["id"].upper()); same(m["name"], Atoms([x[0] for x in m["atoms"]], [x[1:] for x in m["atoms"]]), a, 1e-3)

from ase.calculators.tersoff import Tersoff, TersoffParameters
for m in json.load(open(d / "forces.json")):
    a, t, P = Atoms([x[0] for x in m["atoms"]], [x[1:] for x in m["atoms"]], cell=m["cell"], pbc=m["pbc"]), m["table"], {}
    els = sorted(set(a.get_chemical_symbols()))
    for i in els:
        for j in els:
            for k in els:
                c, dd, h, n, beta, l2, B, l1, A, R, D = t[f"{i} {j}"]; R, D = t[f"{i} {k}"][-2:]
                P[i, j, k] = TersoffParameters.from_list([3, 1, 0, c, dd, h, n, beta, l2, B, R, D, l1, A])
    a = a.repeat([2 if p and a.cell.lengths()[q] < 7 else 1 for q, p in enumerate(a.pbc)]); times = len(a) // len(m["atoms"]); a.calc = Tersoff(P)
    e, f = a.get_potential_energy() / times, a.get_forces()[:len(m["atoms"])]; worst = np.abs(f.ravel() - m["f"]).max()
    assert abs(e - m["e"]) < 1e-5 * abs(e) and worst < 1e-4, (m["name"], e, m["e"], worst); print("ok", f"forces in {m['name']}, {e:.3f} eV, worst difference {worst:.1e} eV/Å")

# The breaking formula against its authors' own program.
import atomistica; from atomistica.parameters import Tersoff_PRB_39_5566_Si_C__Scr as SCREENED
for m in json.load(open(d / "breaking.json")):
    x = np.array(m["x"]).reshape(-1, 3); a = Atoms(f"C{len(x)}", x, cell=m["cell"], pbc=m["pbc"] if m["cell"] else False)
    if not m["cell"]: a.center(20)
    a.calc = atomistica.TersoffScr(**SCREENED); e, f = a.get_potential_energy(), a.get_forces(); worst = np.abs(f.ravel() - m["f"]).max()
    assert abs(e - m["e"]) < 1e-5 * abs(e) and worst < 1e-3, (m["name"], e, m["e"], worst); print("ok", f"breaking {m['name']}, {e:.3f} eV, worst difference {worst:.1e} eV/Å")
