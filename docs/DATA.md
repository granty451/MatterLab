# Where the data comes from

| Data | Source | Licence |
|---|---|---|
| Measured values, and some calculated ones | Fixed versions of English Wikipedia pages, listed in `data-sources/wikipedia-revisions.json`. Each value keeps a short quote and the paper Wikipedia cites. | The quotes are from Wikipedia contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Calculated values and crystal positions | [Materials Project](https://materialsproject.org), dataset 2026-09-28. The entries used are in `data-sources/materials-project.json`. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Element names, masses, sizes and colours, and molecule shapes | [ASE](https://ase-lib.org) 3.30 | LGPL 2.1 or later. Only the numbers are used. No ASE code ships with the app. |

Materials Project values were rounded and matched to cards. Nothing was invented to fill a gap: if there's no sourced number, the card has none.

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
