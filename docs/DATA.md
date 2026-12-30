# Where the data comes from

| Data | Source | Licence |
|---|---|---|
| Measured values, and some calculated ones | Fixed versions of English Wikipedia pages, listed in `data-sources/wikipedia-revisions.json`. Each value keeps a short quote and the paper Wikipedia cites. | The quotes are from Wikipedia contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Calculated values and crystal positions | [Materials Project](https://materialsproject.org), dataset 2026-09-28. The entries used are in `data-sources/materials-project.json`. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Element names, masses, sizes and colours, and molecule shapes | [ASE](https://ase-lib.org) 3.30 | LGPL 2.1 or later. Only the numbers are used. No ASE code ships with the app. |
| The body, skin, hair and eyes of the person inside the suit | [MakeHuman](https://github.com/makehumancommunity), from the npm package `ara3d-data` 1.4.0 and from MPFB2 | [CC0](https://creativecommons.org/publicdomain/zero/1.0/), public domain |
| How the suit walks | [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) by Quaternius, the Standard version | [CC0](https://creativecommons.org/publicdomain/zero/1.0/), public domain |

Materials Project values were rounded and matched to cards. Nothing was invented to fill a gap: if there's no sourced number, the card has none.

## Models in the simulator

| Model | Used for | Paper |
|---|---|---|
| Tersoff, tuned for graphene | Sheets, tubes and buckyballs | Lindsay and Broido, Physical Review B 81, 205441 (2010) |
| Tersoff | Diamond, silicon, germanium, silicon carbide | Tersoff, Physical Review B 39, 5566 (1989), with its correction |
| Tersoff with screening | Stretching and twisting joined-up carbon until it snaps | Pastewka, Klemenz, Gumbsch and Moseler, Physical Review B 87, 205410 (2013), read as arXiv 1301.2142 |
| Tersoff, for boron nitride | Flat boron nitride, with or without carbon | Kınacı and others, Physical Review B 86, 115410 (2012) |
| Graphitic Lennard-Jones | The pull between separate carbon layers | Girifalco, Hodak and Lee, Physical Review B 62, 13104 (2000) |
| Sutton-Chen | Copper, silver, gold, nickel, platinum | Sutton and Chen, Philosophical Magazine Letters 61, 139 (1990) |

The Tersoff numbers were read from the parameter files that come with LAMMPS, which name these papers. The other two were read from later papers that reuse them (arXiv 0811.0221 and cond-mat/9709114). Nobody has opened the originals yet. The code is our own. For the screened formula, details the paper leaves out (how it fades to zero at 4 Å) were read from the authors' program, Atomistica, which is GPL. None of its code is in MatterLab, and it runs only as a separate check.

## Rules a value must pass

`npm run check:cards` fails the build if a value:

- isn't in its own quote or dataset entry
- has the wrong unit, or a bad conversion
- has no original reference, or no fixed page version
- is called measured when its reference is a calculation
- is outside a believable range
- is calculated and more than 25% from the measured one

The tests also plant each of these mistakes on purpose and make sure they're caught.

## One we left out

Strontium titanate has no measured cell size. Wikipedia gives 3.988 Å in one place and 3.905 Å in another, and only one has a reference. The card draws it at the calculated size and says why.

## Rebuild the cards

```
pip install ase==3.30.0 spglib==2.8.0
python tools/fetch_sources.py wiki
python tools/build_cards.py wiki data-sources/materials-project.json
```
