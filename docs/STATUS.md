# What's proven and what isn't

Updated 30 December 2026.

## Stage 0: prove the risky parts

| Check | State |
|---|---|
| Physics engine runs | Yes, on Windows, Linux and Apple chip Mac processors, set up from inside the app. Not tried on a graphics card. |
| Runs on an RTX 4060 | **Open.** Run `uv run engine/check.py` on that PC. |
| 50,000 atoms at 60 frames a second | **Open.** In the app, choose File, Test 3D speed. It uses 51,840 atoms and names the graphics card. |
| The website can go on a home screen, and opens with no internet | Checked in Chrome on every change. **Open** on a real iPhone or Android phone. |
| Installs cleanly on Windows, Mac and Linux | Checked on Windows and Linux on each pull request, which installs the real installer on a clean machine and then uses the app. The Mac download is put together and sealed on Linux, and [passed every step on an Apple chip Mac](https://github.com/granty451/MatterLab/actions/runs/52856128515/job/163626602616) on 30 December 2026. The "mac" job tries it again when GitHub has a Mac free, which is rare, so a given release may not have been. **Open:** nothing has been tried on an Intel Mac, and nobody has downloaded it in a browser and clicked through the Mac's warning yet. |
| Updates itself | On Windows and with the Linux AppImage, checked on every change: an installed copy finds a newer one on the test machine and turns into it. The Linux one has also done it from the real Releases page. A Mac only lets signed apps replace themselves, so there it's a download button, not tried on a Mac yet. The installers aren't signed, so an update is only as safe as the GitHub account it comes from. |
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

## The built-in simulator

| Check | Result |
|---|---|
| Tersoff forces against ASE, a separate library | Match to 12 decimal places on 7 structures |
| Metal and layer forces against the slope of the energy | Match |
| Energy when left alone | Stays put to within 0.001 eV per atom |
| Diamond, silicon and germanium cell size and energy | Match the values usually quoted for Tersoff's model |
| Metal cell size, and energy holding each atom | Within 1% and 6% of textbook values |
| Gap between two carbon layers | 3.4 Å, about right |
| Graphene stiffness | 1,179 GPa with the breaking formula that Stretch uses. The library's calculated value is 1,050. |
| Breaking formula against its authors' own program (Atomistica) | Forces match to 0.0001 eV/Å on 4 structures with bonds on their way out |
| Where perfect graphene gives way (Liu and others, 2007, quantum calculations: 110 GPa at 19%, 121 GPa at 27%) | 94 GPa at 18%, 113 GPa at 25% |

What it can't do:

- **Only joined-up carbon can break.** Stretching and twisting a sheet, tube or diamond uses a formula made for snapping bonds. Nested tubes, layers and boron nitride still stop before that, because their formula can't be trusted there.
- **Breaking is for perfect pieces near absolute zero.** Real carbon has flaws and heat, and fails sooner. How the pieces tear is one possibility, not a prediction. Twisting hasn't been checked against published results.
- **Metals are rough.** They melt too cool, and stiffness can be well off.
- **Sliding is too easy.** The simple formula between carbon layers has too little friction.
- **Keeping a simulated shape doesn't raise its label.** It still says "Untested idea".

## Play

| Check | Result |
|---|---|
| Forces with one metal, against the simulator's own | Match |
| Forces with a mix of metals, against the slope of the energy | Match |
| Energy of mixing silver with gold, and copper with nickel, half and half | -2,980 and -480 J/mol. [Published values](https://arxiv.org/abs/cond-mat/9709114) for this formula are -2,710 and -411 at 300 K. |
| An untouched surface stays put, and a dragged atom goes where it's put | Yes, tested on every change |
| Nothing hangs in the air: clumps let go of above the surface come back down, and idle bots stand on the stage | Yes, tested on every change |
| Bots follow orders: build a wall and a fort, sort two metals, clear the surface, build on bumps | Yes, tested on every change. A metal that's a poor fit for the surface (gold on copper or nickel) can leave gaps, and the app says so. |
| It runs smoothly on a real phone | **Open.** Only tried at phone size on a computer. |

- **The nanobots are made up.** They walk and fly by animation. They only push and pull on the atoms, with a limit on how hard. The bot, its tray and the stage are modelled in Blender by `tools/blender/bot.py`, which says how to rebuild them.
- **It's a small patch.** The bottom layer and the outer edge never move. The flat one, for drawing, is wide but only two layers deep, to keep it quick.
- **Loose atoms are pushed back down.** Real ones would drift off.
- **Coating is far quicker than in real life**, so it can come out rougher than a real one.
- **The rule for two different metals** is the usual average of the two pure ones (Rafii-Tabar and Sutton, 1991). We checked it against published mixing energies, not against the original paper.

## The suit

| Check | State |
|---|---|
| Every part is one closed solid, for small, tall and wide people | Yes, tested on every change |
| Cut parts fit the printer you pick, and cutting changes the amount of plastic by under 1% | Yes, tested on every change |
| A real slicer accepts the files | Yes. PrusaSlicer 2.7.2 sliced all 13 pieces at the default size. The chest, back, hands and shins need supports turned on. |
| Someone has printed a part | **Open.** |
| Someone has worn it | **Open.** Sizes come from your tape measure and typical body proportions, not from a scan. |

- **The person is an average made-up adult**, not a scan of you. Only the sizes you type in change them.
- **The suit growing over you, walking, flying and firing are animations.** Nothing about them is calculated, and a real suit couldn't fly or fire.
- **The atoms you zoom in to are ordinary MatterLab structures.** They don't say how strong a suit would be.
- **It's a costume.** It protects you from nothing, and the helmet blocks a lot of your view.
- **The design is our own.** Please keep film models, logos and names out of it.

## The lattice lab

Pass mark: one lattice printed, tested and logged against its prediction. **Open.** Nobody has printed or squashed one yet.

| Check | Result |
|---|---|
| A bending bar and a buckling column, against textbook formulas | Within 1% and 3% |
| Stiffness of all six patterns at two thicknesses, against a separate, slower sum on the solid shape | Within 18%, and usually within 10%. How much of each strut the joints bury was tuned to this same check. |
| A printed PLA octet from [a published test](https://doi.org/10.1590/0104-1428.20260019) (8 mm repeats, 1.2 mm struts) | Our sum gives 167 MPa with their measured plastic. Their own sum gave 146, and the real print measured 62. |
| Each printer file is one closed solid | Yes, tested on every change |
| A real slicer accepts the files | Yes. PrusaSlicer 2.7.2 sliced all six patterns at 36 mm. |

- **Real prints can be far off the sums,** as that published test shows. It's why the app locks in a prediction before you test. We only simulated part of their block, and the paper gives two different sizes for it.
- **The snapping point hasn't been checked against anything.** It's when the most strained strut reaches the breaking stress on the plastic's data sheet. What happens after that isn't worked out.
- **TPU softens as it goes, to match a real data sheet within 3%** (7.9 MPa at 50% stretch, 9.9 at 100%). Those are stretching tests, and we use them for squashing too. Each strut softens as a whole, not just where it bends most. We don't work out when it tears.
- **Struts bump into each other and pile up.** Two crossed bars push back exactly as Hertz's formula says. They slide with no friction, and a strut folded in half can still pass through itself. A deep squash hasn't been checked against a real one.
- **TPU stops at half its height,** because past that the struts are too mashed to count as beams. The app says so on screen.
- **PLA and PETG movement is drawn 10 times bigger than real.** The numbers aren't.
- **Plastic numbers come from data sheets,** Ultrafuse's for TPU and UltiMaker's for PLA and PETG, for bars printed standing up. The bulge of each plastic is a typical value, not from a sheet.
- **It must never be used to say something will hold a person.**

## 3D design

| Check | State |
|---|---|
| Every shape, cut and starter comes out as one or more closed solids | Yes, tested on every change |
| Cuts remove the right amount, against sums done by hand | Yes, tested on every change |
| Gears with 12 and 20 teeth turn a full tooth without overlapping | Yes, tested on every change |
| The hinge stays in two separate parts as it folds to 180 degrees | Yes, tested on every change |
| A real slicer accepts the files | Yes. PrusaSlicer 2.7.2 sliced all six ready-made designs. It advises supports for the nanobot, rover, phone stand and box. |
| Builds from Blender come in the right size, way up and colour, and can be cut | Yes for .glb, .stl and .obj, with files exported from Blender 5.3.1. For .3mf, only MatterLab's own files have been tried. Not tried with files from other programs. |
| Someone has printed one | **Open.** The gaps for moving parts, 0.4 mm in the hinge and 0.3 mm all round the lid and pegs, are our pick, not tested. |

- **Curves are made of flat faces**, 64 to a circle. That's fine for printing. It isn't exact CAD, so there's no STEP file.
- **A build you bring in keeps its plain colours, not its pictures.** Moving parts come in frozen. The most is 500,000 triangles.
- **.stl and .obj files don't say what they were measured in.** Anything under 5 mm or over 500 mm long is set to 100 mm, and the app says so.
- **A build with gaps in its surface can be looked at but not cut or printed.** MatterLab doesn't mend it.
- **Holes cut every solid they touch**, except ones marked to be left alone.
- **It doesn't work out strength.**
- **Not in it yet:** rounded edges other than a box's upright corners, screw threads, lining shapes up with each other, and moving hinges on screen.
- **The ready-made designs are modelled in Blender** by `tools/make_models.py`. The nanobot and rover are display models, so nothing on them turns.

## The heavy engine

It runs MACE-MPA-0 as a separate program, set up from inside the desktop app. Checked on a processor:

| Check | Result |
|---|---|
| Pull, against the slope of the energy, on aluminium, graphene and a nanotube | Matches to 6 figures or better |
| Stiffness of aluminium along the cube edge (textbook value, about 64 GPa) | 68 GPa |
| Copper, the same way (about 67) | 56 to 61 GPa |
| Diamond, the same way (about 1,050) | 670 GPa, a third too low |
| Graphene (1,050, calculated) | 843 GPa, a fifth too low |
| Where perfect graphene gives way in its strongest and weakest directions (Liu and others, 2007: 110 GPa at 19%, 121 GPa at 27%) | 106 GPa at 19%, 128 GPa at 28% |

What it can't do:

- **No twisting or sliding yet.** Those stay with the quick engine.
- **It misses the weak pull between layers,** so stacked sheets and nested tubes can drift apart.
- **The size limits are guesses.** 1,000 atoms on an NVIDIA card and 200 on a processor haven't been tuned, and no NVIDIA card has been tried.
- **The Python packages are pinned by version, not by fingerprint.** The installer and the model are checked by fingerprint.

## Known limits

- **Presets are ideal shapes.** They haven't been allowed to settle until you press Settle.
- **Bonds are drawn by distance.** They aren't calculated, and there are no double bonds.
- **Shape checks only look at distances and bond counts.** Passing them doesn't mean stable.
- **No second reviewer has checked the material cards.** A script confirms each number is on the cited page. Nobody has opened the original papers.
- **Labels can't be raised by editing a project file,** because MatterLab rebuilds the structure and compares. Someone could still change the app's own code, since it's open source.
- **Models over 20,000 atoms aren't saved automatically.** The app tells you.
- **The most it will build is 60,000 atoms.**

## Still to decide

- Compare MACE-MPA-0 with Orb-v3 on carbon before settling on the heavy engine's model.
- Layered and nested carbon needs a dispersion correction with MACE-MP models.
- PyTorch has to stay on 2.10, because MACE needs a feature that newer versions dropped.
