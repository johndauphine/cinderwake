# Blender parts for CINDERWAKE

The parts in this folder are original Blender Python models. The game reads the compact mesh modules committed with the source. Playing in a browser requires no Blender installation or extra build step.

## Rebuild

Use Blender 4.5.15 LTS and run these commands from the repository root with its executable on the path.

```
blender --background --factory-startup --offline-mode --python-exit-code 1 --python tools/author/cast.py
blender --background --factory-startup --offline-mode --python-exit-code 1 --python tools/author/foundry.py
blender --background --factory-startup --offline-mode --python-exit-code 1 --python tools/author/weapons.py
blender --background --factory-startup --offline-mode --python-exit-code 1 --python tools/author/water.py
blender --background --factory-startup --offline-mode --python-exit-code 1 --python tools/author/suit.py
blender --background --factory-startup --offline-mode --python-exit-code 1 --python tools/author/kiln.py
blender --background --factory-startup --offline-mode --python-exit-code 1 --python tools/author/sluice.py
```

Make sure the destination folders exist in the game tree. Each script creates a fresh scene and writes only its own generated modules. To save a separate working scene, append `--python-expr "import bpy; bpy.ops.wm.save_as_mainfile(filepath='/absolute/path/part.blend')"` with a new absolute filename. Use a separate Blender process for each script. Running a generator within a Blender editing session can discard unsaved scene edits.

| Generator | Parts | Output under src |
|---|---|---|
| cast | Pressure glass, skid, inlay, handwheel, ceramic pendant and iron clevis | player/plates.js, enemies/molds.js |
| foundry | Outcrop, roof remnants, chipped bricks, hose coupling and peeled band | world/foundry.js |
| weapons | Slide, muzzle, pawl, harpoon, braided cable and fittings | weapons/tooling.js |
| water | Fluted liquid jet, separate bead and breaking wave sheet | vfx/splash.js |
| suit | Upper sleeve, side gusset and copper vane | player/suit.js |
| kiln | Lantern vane, Saint tread, Bellows cowl and ceramic splinter | enemies/kiln.js |
| sluice | Falling sheet, splash fan, stop valve and wheel | world/sluice.js |

Edit the modeling script to change a part. Each script exports before arranging the pieces for display. The scene files in the review package show the meshes for inspection. The game applies its own materials, motion and lighting.

## Coordinates and packing

Build in the game's local axes with Y up and one unit per metre. The shape before the optional display transforms defines the pivot. `cwmesh.py` evaluates the modifier stack, transforms positions and split normals, and keeps UV seams. Each vertex occupies 16 bytes in the binary payload. Triangle indices use unsigned 16-bit integers. The base64 wrapper keeps the data local to its module and avoids a runtime loader. `src/core/mesh.js` decodes each part once and returns independent attributes to its callers.

Regenerate the weapon cache with `python tools/bake_guns.py` after changing gun geometry. Regenerate the title with `python tools/title.py` after changing the scene. Both tools expect the project server to be running. Recheck the material and weapon labs, merged world geometry, fixed vista, controller mappings and six-wave performance before release.
