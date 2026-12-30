# What's proven and what isn't

Updated 30 December 2026.

## Stage 0: prove the risky parts

| Check | State |
|---|---|
| Physics engine runs | Yes, on a Linux processor. Not tried on a graphics card. |
| Runs on an RTX 4060 | **Open.** Run `uv run engine/check.py` on that PC. |
| 50,000 atoms at 60 frames a second | **Open.** In the app, choose File, Test 3D speed. It uses 51,840 atoms and names the graphics card. |
| Installs cleanly on Windows, Mac and Linux | Checked by the "desktop" job on each pull request, which installs the real installer on a clean machine and then uses the app. |
| Installs on a normal home PC | **Open.** The installers aren't signed, so expect a warning. |

Engine results on a processor, with MACE-MPA-0. The 2% limit was picked after seeing the first results, so this shows that it runs, not that it's accurate.

| Material | Cell size, Å | Measured, Å | Off by |
|---|---|---|---|
| Diamond | 3.578 | 3.567 | +0.3% |
| Silicon | 5.468 | 5.431 | +0.7% |
| Copper | 3.639 | 3.615 | +0.7% |
| Aluminium | 4.038 | 4.049 | -0.3% |
| Tungsten | 3.175 | 3.165 | +0.3% |
| Magnesium oxide | 4.256 | 4.212 | +1.1% |

## Stage 1: the atom bench

Pass mark: a beginner builds graphene unaided and can say where each number came from. **Open.** A script can finish the guided tour, but no beginner has tried it.

## Known limits

- **Nothing is simulated.** Shapes are ideal and haven't been allowed to settle.
- **Bonds are drawn by distance.** They aren't calculated, and there are no double bonds.
- **Shape checks only look at distances and bond counts.** Passing them doesn't mean stable.
- **No second reviewer has checked the material cards.** A script confirms each number is on the cited page. Nobody has opened the original papers.
- **Labels can't be raised by editing a project file,** because MatterLab rebuilds the structure and compares. Someone could still change the app's own code, since it's open source.
- **Models over 20,000 atoms aren't saved automatically.** The app tells you.
- **The most it will build is 60,000 atoms.**

## Before simulation goes in

- Compare MACE-MPA-0 with Orb-v3 on carbon before picking the default.
- Layered and nested carbon needs a dispersion correction with MACE-MP models.
- PyTorch has to stay on 2.10, because MACE needs a feature that newer versions dropped.
