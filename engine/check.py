# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = ["torch==2.10.*", "mace-torch==0.3.*", "ase==3.30.*", "numpy"]
# [[tool.uv.index]]
# name = "nvidia"
# url = "https://download.pytorch.org/whl/cu128"
# explicit = true
# [tool.uv.sources]
# torch = [{ index = "nvidia", marker = "sys_platform != 'darwin'" }]
# ///
"""Does the physics engine run on this computer, and is it sensible and quick?

Run:  uv run engine/check.py        (uv fetches Python and the rest, a few GB the first time)

Works on Windows, Linux and Macs with an Apple chip. PyTorch no longer supports Intel Macs.

torch stays on 2.10: MACE needs torch.jit.script, which newer versions have dropped.
"""
import hashlib, json, pathlib, platform, sys, time, urllib.request, warnings
warnings.filterwarnings("ignore")
import numpy as np, torch
from ase import units
from ase.build import bulk
from ase.eos import EquationOfState
from ase.filters import FrechetCellFilter
from ase.optimize import FIRE
from mace.calculators import MACECalculator

URL = "https://github.com/ACEsuit/mace-mp/releases/download/mace_mpa_0/mace-mpa-0-medium.model"
SHA = "75428afe3a1d7d8062e19bcaabd5c433623cabf308242ec9fb493e38604fb638"
START = dict(diamond=("C", "diamond"), silicon=("Si", "diamond"), copper=("Cu", "fcc"), aluminium=("Al", "fcc"), tungsten=("W", "bcc"), magnesia=("MgO", "rocksalt"))
# Measured cell sizes come from the material cards. The 2% limit was set after the first run on a processor, so passing
# is a smoke test for a new computer, not proof that the model is accurate.
CARDS = json.load(open(pathlib.Path(__file__).parent.parent / "src" / "data" / "cards.json", encoding="utf8"))
MEASURED = {c["id"]: p["value"][0] for c in CARDS if c["id"] in START for p in c["props"] if p["key"] == "a" and p["origin"] == "measured"}
assert MEASURED.keys() == START.keys()

model = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path.home() / ".cache" / "matterlab" / "mace-mpa-0-medium.model"
if not model.exists():
    print("Downloading the model, 80 MB"); model.parent.mkdir(parents=True, exist_ok=True); part = model.with_suffix(".part"); urllib.request.urlretrieve(URL, part); part.rename(model)
# A model file can run code when it loads, so only ever load the exact one that was checked.
if hashlib.sha256(model.read_bytes()).hexdigest() != SHA: sys.exit(f"{model} isn't the file we expect. Delete it and run this again.")

gpu = torch.cuda.is_available(); device = "cuda" if gpu else "cpu"
print(f"{platform.system()} {platform.machine()}, Python {platform.python_version()}, torch {torch.__version__}")
print("Running on", torch.cuda.get_device_name() if gpu else "the processor. No NVIDIA card was found, so this doesn't test one.")

calc, bad = MACECalculator(model_paths=str(model), device=device, default_dtype="float64"), 0
print(f"\n{'':11}{'size, Å':>9}{'measured':>10}{'off by':>8}{'stiffness, GPa':>16}{'time':>8}")
for name, (el, kind) in START.items():
    t, a = time.time(), bulk(el, kind, MEASURED[name]); a.calc = calc
    FIRE(FrechetCellFilter(a), logfile=None).run(fmax=0.005, steps=200)
    size = ((2 if kind == "bcc" else 4) * a.get_volume()) ** (1 / 3); v, e = [], []
    for s in np.linspace(0.985, 1.015, 7):
        b = a.copy(); b.calc = calc; b.set_cell(a.cell * s, scale_atoms=True); v.append(b.get_volume()); e.append(b.get_potential_energy())
    B = EquationOfState(v, e, "birchmurnaghan").fit()[2] / units.GPa; off = (size / MEASURED[name] - 1) * 100; bad += abs(off) > 2
    print(f"{name:11}{size:9.3f}{MEASURED[name]:10.3f}{off:+7.1f}%{B:16.0f}{time.time() - t:7.1f}s", flush=True)

fast = MACECalculator(model_paths=str(model), device=device, default_dtype="float32"); print("\nSpeed on silicon, single precision")
for n in (3, 5) + ((8,) if gpu else ()):
    a = bulk("Si", cubic=True) * (n, n, n); a.rattle(0.02, seed=1); a.calc = fast
    try:
        a.get_forces(); t = time.time(); steps = 10 if gpu else 2
        for k in range(steps): a.rattle(0.001, seed=k); a.get_forces()
        print(f"{len(a):6} atoms  {steps / (time.time() - t):6.1f} steps a second", flush=True)
    except torch.OutOfMemoryError: print(f"{len(a):6} atoms  didn't fit in the card's memory"); break
if gpu: print(f"Most card memory used: {torch.cuda.max_memory_allocated() / 1e9:.1f} GB")
print("\nPASS" if not bad else f"\nFAIL: {bad} sizes are more than 2% off"); sys.exit(bool(bad))
