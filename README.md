# MatterLab

An open-source materials science and 3D design app. Build crystals, nanotubes and molecules atom by atom, pull them until they snap, steer nanobots, and design parts for a 3D printer. Every number says where it came from.

![A carbon nanotube being pulled until it snaps](docs/pictures/nanotube-snapping.webp)

| ![Three nanotubes inside each other](docs/pictures/nested-tubes.webp) | ![Nanobots writing in gold atoms on a silver surface](docs/pictures/nanobots.webp) | ![A printable lattice being squashed](docs/pictures/lattice.webp) |
|---|---|---|
| Build it from atoms | Play with nanobots | Squash a printable lattice |

**This is an early version.** The built-in simulator uses simple published models. They're good for some questions and useless for others, and the app says which. None of them can prove that something you invent could be made.

## What works

- **Build:** 32 materials, 7 molecules, nanotubes, nested tubes, ribbons, twisted layers, nanoparticles, and your own crystals.
- **Simulate:** settle, heat, stretch, twist and slide. Carbon sheets, tubes and diamond can be pulled until they snap. Works for carbon, silicon, germanium, silicon carbide, flat boron nitride, and pure copper, silver, gold, nickel or platinum, up to 3,000 atoms.
- **Play:** steer a swarm of nanobots with your finger. Draw or type something and they build it from atoms, or have them coat a surface or dig it up. Give them orders, like "get gold from the tray and build a wall" or sorting two mixed metals into heaps, and they work through the list. Or drag, lift and spray the atoms yourself. The bots are made up. The atoms follow a published formula, for silver, gold, copper, nickel and platinum.
- **Suit up:** build an armoured suit piece by piece, paint it, size it to yourself, zoom from the metal down to real atoms, and save any piece as a 3MF file for a 3D printer. It's a costume, not protection.
- **Squash a lattice:** pick a pattern, push down on it with your finger, and see how much it takes and where it snaps. Save it for a 3D printer, squash the real one, and see how far off the prediction was.
- **Design:** make your own 3D parts from shapes, or draw one with your finger. Cut holes, hollow things out, mesh gears, and save it all as a 3MF file for a 3D printer.
- **Bring in your own builds:** open a .glb, .stl, .obj or .3mf from Blender or anything else, then cut it, resize it, mix it with other shapes and print it. It stays on your device unless you share it.
- **Simulate nearly anything else (desktop app):** the optional heavy engine settles, heats and stretches mixes of 89 elements, up to 1,000 atoms on an NVIDIA card or 200 without one.
- **Edit:** add, move, delete, swap, copy and join atoms, with undo for everything.
- **Measure:** distances, angles and twists.
- **Open and save:** CIF, XYZ, POSCAR, pictures, and projects saved as plain folders.
- **Share:** the Share button turns what you've made into a link that opens it in anyone's browser. The build is inside the link, so nothing is uploaded. Big ones are sent as a file instead.
- **Three levels:** Beginner, Intermediate and Advanced show more or less of the same tools.

## Two labels you can trust

- **How do we know this number?** Measured, calculated and compared, or calculated. Tap any number to see its source.
- **How real is this thing?** Made and tested, plausible, untested idea, or conflicts with known physics.

Code sets both from where a thing came from. Nobody can switch them by hand, and neither can an AI. The limits of that are in [docs/STATUS.md](docs/STATUS.md).

## On your phone

Open [the website](https://granty451.github.io/MatterLab/), then add it to your home screen: **Share, Add to Home Screen** on iPhone, or the menu's **Install** or **Add to Home screen** on Android. It opens like an app and works with no internet after the first visit. It's the same code as the desktop app.

## On your computer

Get it from the [latest release](https://github.com/granty451/MatterLab/releases/latest): `win-x64.exe` for Windows, `mac-arm64.zip` for a Mac with an Apple chip (M1 or newer), `mac-x64.zip` for an Intel Mac, or the `.AppImage` or `.deb` for Linux.

It isn't signed yet, so the first time you open it you'll get a warning:

- **Windows:** click **More info**, then **Run anyway**.
- **Mac:** unzip it, drag it into Applications and open it. When the Mac blocks it, go to **System Settings, Privacy & Security**, scroll down and click **Open Anyway**.

**The Mac download itself hasn't been opened on a Mac yet.** The same code passed every test on an Apple chip Mac on 30 December 2026, but these files are put together without one, because GitHub hardly ever has one free. Nobody has tried it on an Intel Mac. If it doesn't open, please [tell us](https://github.com/granty451/MatterLab/issues).

**It keeps itself up to date.** On Windows and with the AppImage, a new version downloads by itself and goes in when you close the app. On a Mac or with the `.deb`, the app tells you and gives you a download button. To find new versions, it asks GitHub when it opens and every four hours.

## Run it from the code

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm ci
npm start
```

`npm run package` makes an installer for the computer you're on.

## Which computers

| | App and built-in simulator | Heavy physics engine (optional) |
|---|---|---|
| Windows | Yes | Yes, quickest with an NVIDIA card |
| Linux | Yes | Yes, quickest with an NVIDIA card |
| Mac with an Apple chip | Yes | Yes, on the processor |
| Mac with an Intel chip | Yes | No. The PyTorch software it needs has dropped Intel Macs. |

## The heavy physics engine

In the desktop app, open the simulator, pick **Heavy** and press **Set it up**. That downloads about 1 GB, or 4 GB with an NVIDIA card, into one folder that the app can remove again. Everything else works without it.

To check it against measured crystals without the app, install [uv](https://docs.astral.sh/uv/) and run:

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
