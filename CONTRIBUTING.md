# How to help

## Rules that don't bend

- **No fake science.** If something isn't calculated, the app says so. No placeholder results.
- **Models are made in Blender.** The ready-made designs come from `tools/make_models.py`, so change them there and run it again.
- **Every number has a source.** Don't type numbers into `src/data/cards.json`. Add them to `tools/build_cards.py` with a quote, then rebuild. See [docs/DATA.md](docs/DATA.md).
- **AI never sets a label.** Labels come from code in `src/core/evidence.ts`.
- **No keys, passwords or personal details in the repository.**
- **Ship only code whose licence fits MIT.** `npm run check:licences` stops the rest. GPL tools stay separate programs.

## Where things are

| Folder | What's in it |
|---|---|
| `src/core` | Atoms, bonds, builders, files and labels. No screen code. |
| `src/sim` | The built-in simulator: models, forces and motion. No screen code. |
| `src/suit` | The armoured suit: fitting it to a person, printing and its screen. `suit.bin` and `person.webp` are made by `tools/blender`. |
| `tools/blender` | The Blender scripts that model the suit and the person. Its README says how to run them. |
| `src/lattice` | The lattice lab. `cells.ts` holds the patterns, `frame.ts` works out bending struts, `squash.ts` presses a block, `shape.ts` makes the printable solid. |
| `src/ui` | The app you see |
| `site` | Icons and the offline copy's script for the website. The page itself is the same app. |
| `src/core/link.ts`, `src/ui/Share.tsx` | Share links. Anything in one comes from a stranger, so check it before using it, and old links have to keep working. |
| `src/data` | Generated data. Don't edit by hand. |
| `electron` | The desktop window, and the only code that touches your files |
| `engine` | The heavy physics engine, a separate Python program, and a check of its results |
| `tools` | Builds the data files |

## Checks

```
npm test                 maths, files, labels and material cards
npm run test:ase         compares our shapes and forces with ASE and Atomistica (needs pip install ase spglib atomistica)
npm run test:lattice     compares lattice stiffness with a slow sum on the solid shape (needs pip install numpy)
npm run build && npm run test:app     uses the desktop app like a person would
npm run preview && node tests/ui/app.mjs --phone     the same at phone size (set CHROME to your browser)
npm run site && node tests/ui/site.mjs     the website: installing it, updating it and using it offline (set CHROME too)
node tests/ui/update.mjs     an installed app turning itself into a newer one (the top of the file says how)
npm run check:licences
```

A Mac check uses GitHub minutes at ten times the normal rate on a private repository, so push finished work rather than every small change.

Every push to main that passes on Windows and Linux becomes a new release, and installed copies update to it by themselves. So only merge what you'd be happy for people to get that day.
