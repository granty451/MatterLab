# MatterLab

An open-source materials science and 3D design app. Right now it's an atom bench: build crystals, nanotubes, nanoparticles and molecules, and see where every number came from.

**This is an early version.** It draws and checks shapes. It doesn't simulate anything yet, so it can't tell you whether something you invent would hold together, and it says so.

## What works

- **Build:** 32 materials, 7 molecules, nanotubes, nested tubes, ribbons, twisted layers, nanoparticles, and your own crystals.
- **Edit:** add, move, delete, swap, copy and join atoms, with undo for everything.
- **Measure:** distances, angles and twists.
- **Open and save:** CIF, XYZ, POSCAR, pictures, and projects saved as plain folders.
- **Three levels:** Beginner, Intermediate and Advanced show more or less of the same tools.

## Two labels you can trust

- **How do we know this number?** Measured, calculated and compared, or calculated. Tap any number to see its source.
- **How real is this thing?** Made and tested, plausible, untested idea, or conflicts with known physics.

Code sets both from where a thing came from. Nobody can switch them by hand, and neither can an AI. The limits of that are in [docs/STATUS.md](docs/STATUS.md).

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm ci
npm start
```

`npm run package` makes an installer for the computer you're on. The installers aren't signed yet, so Windows and Mac will warn you.

## Try the physics engine

The simulation add-on isn't in the app yet. To see whether your computer can run it, install [uv](https://docs.astral.sh/uv/) and run:

```
uv run engine/check.py
```

It downloads a few GB the first time.

## More

- [What's proven and what isn't](docs/STATUS.md)
- [Where the data comes from](docs/DATA.md)
- [How to help](CONTRIBUTING.md)
- [Other people's code we ship](THIRD-PARTY.md)

MatterLab's own code is under the [MIT licence](LICENSE).
