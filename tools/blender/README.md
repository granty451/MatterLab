# The suit and the person, in Blender

The app's armour and the person inside it are modelled here and saved as `src/suit/suit.bin` and `src/suit/person.webp`. You only need this folder to change their shape. The app itself never runs Blender.

## Rebuild them

```sh
python3 -m venv .blender && .blender/bin/pip install bpy numpy pillow scipy shapely trimesh
npm pack ara3d-data@1.4.0 && tar xf ara3d-data-1.4.0.tgz     # makes package/assets
git clone --depth 1 https://github.com/makehumancommunity/mpfb2
HUMAN_DATA=$PWD/package/assets HUMAN_BASE=$PWD/mpfb2/src/mpfb/data/3dobjs/base.obj .blender/bin/python tools/blender/build.py suit.blend
npx vitest run tests/suit.test.ts
```

Leave out `suit.blend` if you don't want a Blender file to look at. Changes made by hand in that file don't come back into the app: change the scripts instead.

| File | What it does |
|---|---|
| `person.py` | Mixes the free MakeHuman body, poses it, fits hair and eyes |
| `frame.py` | Measures the body and lets you draw on it as if it were flat |
| `plates.py` | Turns a flat drawing into a closed plate with rims, grooves and bolts |
| `armour.py` | Every plate of the suit |
| `moves.py` | Turns a recorded walk into `src/suit/walk.json`. The note at the top says how to run it |
| `studio.py` | Blender lights, paint and camera |
| `build.py` | Works out the soft shadows and worn edges, then writes the app's files |

The body, skin, hair and eyes come from [MakeHuman](https://github.com/makehumancommunity) and are public domain (CC0). The armour is our own design. Please keep film models, logos and names out of it.
