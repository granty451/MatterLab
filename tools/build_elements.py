"""Builds src/data/elements.json from ASE's tables (Cordero 2008 covalent radii, Jmol colours, IUPAC masses)."""
import json
import numpy as np
from ase.data import atomic_masses, atomic_names, chemical_symbols, covalent_radii
from ase.data.colors import jmol_colors

def place(z):
    for lo, period in ((1, 1), (3, 2), (11, 3), (19, 4), (37, 5), (55, 6), (87, 7)):
        if z >= lo: start, p = lo, period
    i = z - start
    if p == 1: return (1 if z == 1 else 18), 1
    if p <= 3: return (i + 1 if i < 2 else i + 11), p
    if p <= 5: return i + 1, p
    if i < 2: return i + 1, p
    if i <= 16: return i + 1, p + 3        # lanthanides and actinides: own rows
    return i - 13, p

METALLOID, NONMETAL = {5, 14, 32, 33, 51, 52}, {1, 6, 7, 8, 15, 16, 34}
def kind(z, g, row):
    if z in METALLOID: return "metalloid"
    if z in NONMETAL: return "nonmetal"
    if row > 7: return "fblock"
    if g == 18: return "noble"
    if g == 17: return "halogen" if z < 117 else "metal"
    if g == 1: return "alkali"
    if g == 2: return "alkaline"
    return "transition" if g <= 12 else "metal"

out = []
for z in range(1, 119):
    g, row = place(z)
    out.append(dict(z=z, sym=chemical_symbols[z], name=atomic_names[z], mass=round(float(atomic_masses[z]), 4),
                    r=round(float(covalent_radii[z]), 2) if covalent_radii[z] > 0.21 else None,
                    color="#" + "".join(f"{round(c * 255):02x}" for c in (jmol_colors[z] if z < len(jmol_colors) else (1, 0, .5))),
                    col=g, row=row, kind=kind(z, g, row)))
json.dump(out, open("src/data/elements.json", "w"), indent=0)
print(len(out), [e["sym"] for e in out if e["r"] is None])
