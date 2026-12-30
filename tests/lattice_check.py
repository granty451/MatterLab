"""Second opinion on the lattice sums: squashes the same blocks as solid blocks of tiny cubes, and compares.
Run: npm run test:lattice   (needs numpy)"""
import json, subprocess, sys, tempfile, pathlib, concurrent.futures as cf, numpy as np

def brick(nu):
    """Stiffness of one cube, one unit across, with a Young's modulus of 1."""
    c = 1 / (1 + nu) / (1 - 2 * nu); C = np.zeros((6, 6)); C[:3, :3] = nu * c; C[range(3), range(3)] = (1 - nu) * c; C[range(3, 6), range(3, 6)] = 0.5 / (1 + nu)
    s = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]); K = np.zeros((24, 24)); g = 1 / np.sqrt(3)
    for p in s * g:
        d = np.array([[s[n, k] * np.prod([1 + s[n, j] * p[j] for j in range(3) if j != k]) / 4 for n in range(8)] for k in range(3)]); B = np.zeros((6, 24))
        for n in range(8):
            x, y, z = d[:, n]; B[:, 3 * n:3 * n + 3] = [[x, 0, 0], [0, y, 0], [0, 0, z], [y, x, 0], [0, z, y], [z, 0, x]]
        K += B.T @ C @ B / 8
    return K

def squash(m, fine):
    """Newtons per millimetre between two rough, rigid plates."""
    P, S, r, side, E, nu, flat = (m[k] for k in ("points", "struts", "r", "side", "E", "nu", "flat")); P = np.array(P); tall = side + 2 * flat
    nz = round(tall / (r / fine)); h = tall / nz; n = int(np.ceil((side + 2 * r) / h)); o = np.array([side / 2 - n * h / 2] * 2 + [-flat]); on = np.zeros((n, n, nz), bool)
    for a, b in S:
        a, b = P[a], P[b]; lo = np.maximum(0, np.floor((np.minimum(a, b) - r - o) / h).astype(int)); hi = np.minimum(on.shape, np.ceil((np.maximum(a, b) + r - o) / h).astype(int) + 1)
        q = np.stack(np.meshgrid(*[o[k] + (np.arange(lo[k], hi[k]) + .5) * h for k in range(3)], indexing="ij"), -1) - a; d = b - a; t = np.clip(q @ d / (d @ d), 0, 1)[..., None]
        on[tuple(slice(*x) for x in zip(lo, hi))] |= ((q - t * d) ** 2).sum(-1) < r * r
    c = np.argwhere(on); s = np.array([[x, y, z] for x in (0, 1) for y in (0, 1) for z in (0, 1)]); v = c[:, None] + s; key = (v[..., 0] * (n + 1) + v[..., 1]) * (nz + 1) + v[..., 2]
    ids, el = np.unique(key, return_inverse=True); el = el.reshape(-1, 8); z = ids % (nz + 1); N = len(ids); K = brick(nu) * E * h
    dof = (3 * el[..., None] + np.arange(3)).reshape(-1, 24); flat_dof = dof.ravel()
    push = lambda u: np.bincount(flat_dof, (u[dof] @ K).ravel(), 3 * N)
    held = np.repeat((z == 0) | (z == nz), 3); u = np.zeros(3 * N); u[2::3][z == nz] = -1; b = -push(u); b[held] = 0; D = 1 / np.bincount(flat_dof, np.tile(K.diagonal(), len(el)), 3 * N); D[held] = 0
    x = np.zeros(len(b)); g = b.copy(); y = D * g; p = y.copy(); gy = g @ y; end = np.linalg.norm(b) * 1e-4
    while np.linalg.norm(g) > end:
        Fp = push(p); Fp[held] = 0; a = gy / (p @ Fp); x += a * p; g -= a * Fp; y = D * g; new = g @ y; p = y + new / gy * p; gy = new
    u += x; return u @ push(u)

if __name__ == "__main__":
    d = pathlib.Path(tempfile.mkdtemp()); subprocess.run(["npx", "esbuild", "tests/lattice_dump.ts", "--bundle", "--platform=node", "--format=cjs", f"--outfile={d}/dump.cjs", "--log-level=error"], check=True)
    blocks = json.loads(subprocess.run(["node", f"{d}/dump.cjs"], check=True, capture_output=True, text=True).stdout); worst = 0
    # Threads share memory, and numpy lets go of the lock for the heavy part.
    with cf.ThreadPoolExecutor(4) as pool:
        for m, k in zip(blocks, pool.map(lambda m: squash(m, 3), blocks)):
            off = m["ours"] / k - 1; worst = max(worst, abs(off)); print(f"{m['name']}: {m['ours']:.0f} N/mm, solid cubes {k:.0f}, {off:+.0%}", flush=True)
    assert worst < 0.2, "too far apart"
