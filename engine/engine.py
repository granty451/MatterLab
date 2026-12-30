"""The heavy physics engine. MatterLab's desktop app starts this and talks to it one line of JSON at a time.

In:   {"job": {"id", "act", "atoms", "cell", "pbc", "kelvin", "along", "area"}}, {"kelvin": 300}, {"pause": true}, {"stop": true}
Out:  {"ready": ...}, {"now": ..., "x": [...], "cell": ...}, {"error": "..."}, each with the id of the job it belongs to

`now` has the shape MatterLab's simulator panel already shows. eV, Å, GPa, ps.
"""
import hashlib, itertools, json, math, os, queue, sys, threading, warnings
warnings.filterwarnings("ignore")
wire, sys.stdout = os.fdopen(os.dup(1), "w", encoding="utf8"), sys.stderr   # Libraries that print must not break the messages.
os.dup2(2, 1)
STATE = {"kelvin": 300, "id": None}
send = lambda **m: (wire.write(json.dumps({"id": STATE["id"], **m}) + "\n"), wire.flush())
SHA = "75428afe3a1d7d8062e19bcaabd5c433623cabf308242ec9fb493e38604fb638"

inbox = queue.Queue()
def listen():
    for line in sys.stdin: inbox.put(json.loads(line))
    os._exit(0)   # The app has gone, so go too.
class Stop(Exception): pass

import numpy as np, torch
from ase import Atoms, units
from ase.data import atomic_numbers
from ase.filters import FrechetCellFilter
from ase.md.langevin import Langevin
from ase.md.velocitydistribution import MaxwellBoltzmannDistribution, Stationary
from ase.optimize import FIRE, LBFGS

def check():
    """Anything new from the app? Called between steps."""
    wait = False
    while wait or not inbox.empty():
        m = inbox.get()
        if "kelvin" in m: STATE["kelvin"] = float(m["kelvin"])
        elif "pause" in m: wait = bool(m["pause"])
        else:
            if "job" in m: inbox.put(m)
            raise Stop

num = lambda v, d=0: f"{v:,.{d}f}".replace("-0" if not float(f"{v:.{d}f}") else "\0", "0", 1)
push = lambda a: float(np.linalg.norm(a.get_forces(), axis=1).max())
def show(a, state, rows, graph=None, **more):
    send(now=dict(state=state, rows=rows, graph=graph, **more), x=[round(v, 5) for v in a.positions.ravel().tolist()], cell=a.cell.tolist() if a.cell.rank == 3 else None)

def relax(a, axes, tol, steps, each=lambda: None):
    """Lets the atoms settle, and the box find its own size along `axes`. True if it got there."""
    where = FrechetCellFilter(a, mask=[k in axes for k in range(3)] + [0, 0, 0]) if axes else a
    # Near a resting shape LBFGS needs far fewer steps. FIRE copes better once things tear.
    opt = (LBFGS if tol <= 0.001 else FIRE)(where, logfile=None, maxstep=0.1)
    for done in opt.irun(fmax=tol, steps=steps):
        check(); each()
        if not math.isfinite(a.get_potential_energy()) : raise ValueError("The atoms are too close together or too far apart for this engine. Try spacing them out.")
    return bool(done)

def first(a):
    count = itertools.count(1)
    return lambda: show(a, "Letting the atoms settle first", [["Settling first, step", num(next(count)), ""], ["Strongest push", num(push(a), 3), "eV/Å"]])

def settle(a, job, axes):
    first, points = a.get_potential_energy(), []
    rows = lambda: [["Energy given up", num((first - a.get_potential_energy()) / len(a), 3), "eV/atom"], ["Strongest push", num(push(a), 3), "eV/Å"], ["Energy per atom", num(a.get_potential_energy() / len(a), 2), "eV"]]
    graph = lambda: dict(x="Steps", y="Energy, eV/atom", points=points)
    def each(): points.append([len(points), (a.get_potential_energy() - first) / len(a)]); show(a, "Rolling downhill to a calmer shape", rows(), graph())
    ok = relax(a, axes, 0.01, 500, each)
    show(a, "", rows(), graph(), done="It found a resting shape in this model. That means it holds together here, not that it would in real life." if ok else "It didn't fully settle. Run it again to carry on.")

def heat(a, job, axes):
    relax(a, axes, 0.05, 150, first(a))
    light = min(a.get_masses()) < 5; dt = 0.5 if light else 1.0; start, points, t, mean = a.positions.copy(), [], 0, 0
    MaxwellBoltzmannDistribution(a, temperature_K=STATE["kelvin"]); Stationary(a); md = Langevin(a, dt * units.fs, temperature_K=STATE["kelvin"], friction=0.005 / units.fs)
    while True:
        check(); md.set_temperature(temperature_K=STATE["kelvin"]); md.run(1); t += 1; mean += (a.get_temperature() - mean) / min(t, 100)
        move = a.positions - start; move -= move.mean(0); far = float(np.sqrt((move ** 2).sum(1).mean()))
        if not math.isfinite(far): raise ValueError("The atoms flew apart faster than the engine can follow. Settle it first, or use less heat.")
        if t % 5 == 1: points.append([t * dt / 1000, far]); points[:] = points[::2] if len(points) > 600 else points
        show(a, f"Kept at {num(STATE['kelvin'])} K", [["Temperature", num(mean), "K"], ["Average wander", num(far, 2), "Å"], ["Time passed", num(t * dt / 1000, 3), "ps"]], dict(x="Time, ps", y="Wandered, Å", points=points))

def stretch(a, job, axes):
    k, side, points = job["along"], [q for q in axes if q != job["along"]], [[0, 0]]
    relax(a, axes, 0.001, 300, first(a))
    long = a.cell[k][k]; area = a.get_volume() / long if len(axes) == 3 else job["area"] * (a.cell[side[0]][side[0]] / job["cell"][side[0]][side[0]] if side else 1)
    pull = lambda: float(a.get_stress()[k]) * a.get_volume() / (a.cell[k][k] * area) / units.GPa
    zero, top, peak, stiff, e = pull(), 0, 0, 0, 0; rng = np.random.default_rng(1)
    out = lambda: ("Pulling, then letting it settle, over and over", [["Stretched by", num(e * 100, 1), "%"], ["Pull needed", num(points[-1][1], 1), "GPa"]] + ([["Stiffness", num(stiff), "GPa"]] if stiff else []), dict(x="Stretch, %", y="Pull, GPa", points=points))
    show(a, *out())
    while e < 0.3999:
        step = 0.0025 if e < 0.0099 else 0.01; by = (1 + e + step) / (1 + e); e += step
        cell, x = a.cell.array.copy(), a.positions.copy(); cell[:, k] *= by; x[:, k] *= by; a.set_cell(cell); # The first four small pulls give the stiffness, so they settle fully. A loose finish there read copper as twice as stiff as this model says.
        early = len(points) < 5; a.set_positions(x if early else x + 0.005 * rng.standard_normal(x.shape))
        relax(a, side, 0.001 if early else 0.01, 250); now = pull() - zero; points.append([e * 100, now])
        if now > top: top, peak = now, e
        if len(points) == 5: stiff = sum(p / 100 * q for p, q in points) / sum((p / 100) ** 2 for p, _ in points)
        if now < top * 0.2: return show(a, "", *out()[1:], done=f"It gave way. The pull peaked at {num(top)} GPa when stretched by {num(peak * 100, 1)}%. A real piece fails sooner, because of heat and flaws.")
        show(a, *out())
    show(a, "", *out()[1:], done="Stretched by 40%, which is as far as this test goes. A real piece usually breaks long before this, because of flaws.")

def main():
    from mace.calculators import MACECalculator
    path = sys.argv[1]
    # A model file can run code when it loads, so only ever load the exact one that was checked.
    if hashlib.sha256(open(path, "rb").read()).hexdigest() != SHA: raise ValueError("The engine's model file is damaged. Remove the engine and set it up again.")
    card = torch.cuda.is_available(); most = 1000 if card else 200
    if sys.platform == "win32" and not card: torch.set_num_threads(max(1, (os.cpu_count() or 2) // 2))   # Leaves room for the app itself, which may be drawing on the same processor.
    calcs = {p: MACECalculator(model_paths=path, device="cuda" if card else "cpu", default_dtype=p) for p in ("float64", "float32")}
    known = {int(z) for z in calcs["float64"].z_table.zs}
    send(ready=dict(on=torch.cuda.get_device_name() if card else "this computer's processor", card=card, most=most))
    threading.Thread(target=listen, daemon=True).start()
    while True:
        m = inbox.get()
        if "kelvin" in m: STATE["kelvin"] = float(m["kelvin"])
        if "job" not in m: continue
        job = m["job"]; STATE["id"] = job["id"]
        try:
            els = [q[0] for q in job["atoms"]]; missing = sorted({e for e in els if atomic_numbers.get(e) not in known}); pbc = [bool(q) for q in job["pbc"]]
            if missing: raise ValueError(f"The heavy engine doesn't know {', '.join(missing)}.")
            if len(els) > most: raise ValueError(f"The heavy engine handles up to {most:,} atoms on {'your graphics card' if card else 'a processor'}, and this has {len(els):,}. Try a smaller piece.")
            a = Atoms(els, [q[1:] for q in job["atoms"]], cell=job["cell"], pbc=pbc if job["cell"] else False); STATE["kelvin"] = float(job["kelvin"])
            a.calc = calcs["float32" if job["act"] == "heat" else "float64"]
            dict(settle=settle, heat=heat, stretch=stretch)[job["act"]](a, job, [k for k in range(3) if a.pbc[k]])
        except Stop: send(stopped=True)
        except torch.OutOfMemoryError: torch.cuda.empty_cache(); send(error="That didn't fit in your graphics card's memory. Try fewer atoms.")
        except ValueError as e: send(error=str(e))
        except Exception as e: print(repr(e), file=sys.stderr); send(error="The engine couldn't handle that shape. Try settling a simpler one first.")
try: main()
except Exception as e: print(repr(e), file=sys.stderr); send(error=str(e) if isinstance(e, ValueError) else "The engine couldn't start. Remove it and set it up again."); sys.exit(1)
