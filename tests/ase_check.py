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
