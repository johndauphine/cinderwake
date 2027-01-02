# CINDERWAKE: handoff

Updated 2 January 2027. Start from the latest published game on `main`.

## 1. Start here

CINDERWAKE is an original third-person cover shooter with a wave-survival horde mode. It runs in the browser on
Three.js r188 and WebGL2, as plain ES modules with no build step.

- **Play:** https://johndauphine.github.io/cinderwake/
- **Code:** https://github.com/johndauphine/cinderwake (public, branch `main`)
- The game is playable from the title screen through repeated waves, with a boss every fifth wave.

Read in this order: this file, `DESIGN.md` (the art bible and the contracts between systems, which are binding),
`docs/BUILDER.md` (working rules), `docs/CRITIC.md` (how work is judged), then `src/main.js` and `src/core/`.

### Before making changes

1. Every push to `main` releases the game on GitHub Pages. Test the proposed release first (section 6).
2. Use a clean working copy of the latest `main`. Leave existing local experiments and review captures in place.
3. Preserve both gamepad layouts described in section 4. Check older examples against the current input code.
4. Follow the originality requirements in section 0 of `DESIGN.md`.

## 2. What the owner asked for

The goal is a third-person shooter with the production quality of the most recent Gears of War games, with a horde mode,
built in Three.js. Separate harsh reviewers judge it from screenshots, including blind side-by-side comparisons, and the
work repeats until it is genuinely impressive. The owner has been told that 8 out of 10 is unlikely in some areas.

Decisions already made. Do not reverse them without asking:

| Decision | Detail |
| --- | --- |
| Original game | Own name, world, characters, weapons, enemies, HUD and music. Gears of War is a quality and feel reference only |
| Gun cooling | Hold R to vent, let go at any time. Never bring back a timed press |
| Music and gunfire sound | Approved as they are. Do not change them |
| Gamepad | Same layout as Gears of War (section 4) |
| Outside assets | CC0 textures and the credited motion clips are approved. Ask before any new download |
| Distribution | Players open one web address and play, with nothing to install |

The owner also asked to be told new review scores whether good or bad, and to see screenshots when a round of work lands.

## 3. Historical review scores

These rounds predate the current title screen and Blender artwork. They document earlier feedback.
For a current assessment, capture the published build and follow `docs/CRITIC.md`.

Reviewers score 1 to 10 against shipped big-budget games. The overall score is the mean of the three lowest categories.
The target is 8. Originality passed in every area in these rounds.

| Area | Round 4 | Round 5 | What gave it away first in round 5 |
| --- | --- | --- | --- |
| Arena | 6.8 | 6.0 | The breaking wave, then the cardboard-looking skyline |
| Surfaces | 6.2 | 6.7 | Faceted round metal, evenly lit signs, puddles that look like paint in shade |
| Enemies | 6.7 | 6.7 | The boss looks light and stilt-legged; plates look inflated |
| Guns | 6.5 | 6.5 | The gun disappears behind the hero when fired from the hip |
| HUD and waves | 6.3 | 6.3 | Tutorial boxes cover the fight |
| Hero, Maren Voss | 5.7 | 5.3 | Rigid upper body; a hollow back when she is down |
| Effects | 5.2 | 5.0 | Round smoke balls; dry dust from puddle hits |
| **Average** | **6.2** | **6.1** | |

### Issues reported in the earlier round 5

Check each issue against the current build before treating it as an open task.

- **Hero:** open back and missing head when down; the camera jumps and swaps shoulder when running past cover; torso and
  stowed guns stay frozen over moving legs; aiming beside a wall fills half the screen; lumpy left forearm and hand; feet
  skate out of a roll.
- **Effects:** puddle hits need a splash; smoke needs rolling, eroding shapes; the boss's pour looks like a plank; stone
  hits are slow powder; bullet marks are flat black blobs; the boss core break barely registers; vent steam is one lump.
- **Arena:** wave, skyline, sea stacks that read as masonry, pale discs in mid-air, flat crucible crack, a paper-thin
  wreck plate, loaf-shaped rubble.
- **Enemies:** boss needs a larger body, thicker legs and more weight; boss and small enemies are hard to see at range;
  the boss wreck vanishes; the Potter's outline is a jumble; Shards bunch together.
- **Guns:** gun hidden at the hip and dwarfed by the helmet when aiming; Tidebreaker barely kicks; no warning when cover
  blocks a shot; the flask arc is hidden; brass looks like paint.
- **HUD and waves:** too much text at the start of the build phase; health is hard to see when aiming; one orange is used
  for everything; early waves are slow and thin; perk cards are plain.

## 4. How the game is put together

`index.html` loads `src/main.js`, which creates one shared `ctx` and loads the systems in order: input, render, materials,
world, physics, vfx, audio, weapons, player, enemies, horde, hud. Each folder in `src/` is one system and exports
`create(ctx)`. A system that fails to load becomes a stub, so always check the console for errors. The full API table,
events and units are in `DESIGN.md` sections 3 and 4.

- **Setting:** the Tidegate Foundry, a flooded foundry in a sea cliff.
- **Weapons:** Tidebreaker (carbine), Hullgate (scatter gun), Deepline (harpoon rail), Ember flask (grenade). They build heat
  instead of using magazines.
- **Enemies, the Kilnborn:** Shard, Potter, Bellows, Lantern, and the Crucible Saint (boss, every fifth wave).
- **Budgets:** 60 fps at 1440p on an RTX 5070 Ti laptop, at most 3.495 M triangles in the `vista` view, about 640 draw calls,
  at most 128 shader programs, 65 MB of effects memory. No shader may compile during a wave.

### Useful addresses

| Address | Purpose |
| --- | --- |
| `/?autostart=1` | Skip the title and start wave 1 |
| `/?stats` | Frame-rate readout |
| `/?fixed` | Turn off automatic resolution scaling |
| `/?q=low`, `high` or `ultra` | Force a quality level |
| `/?shot=vista` | Fixed camera views; the names are in `src/shots.js` |
| `/lab.html?sys=enemies&view=<name>` | Test bench for one system; view names are at the top of each `src/<system>/lab.js` |

In the browser console, `__cw.systems` holds every system, and `__cw.loop.paused` and `__cw.loop.step(n)` control time.

### Gamepad

| Control | Action |
| --- | --- |
| A | Press toward a wall: take cover. At low cover: vault. Tap: roll. Hold with the stick: run |
| B / X / Y | Melee / use / start the next wave |
| LT / RT | Aim / fire, or throw when a flask is in hand |
| RB (hold) | Cool the gun |
| LB or View / Menu | Run record / pause |
| Left / right stick click | Crouch / switch shoulder |
| D-pad right, left, down, up | Tidebreaker, Hullgate, Deepline, flask |

The owner plays with an Xbox Series controller over **Bluetooth**. Browsers on Windows report it in a raw, non-standard
order, which once locked the view straight up. `createStandard()` in `src/core/input.js` corrects it. Any gamepad change
must be tested with both the standard order and that raw order. There is no rumble.

## 5. Current baseline

The title screen, loading improvements, updated foundry and character art, and revised sprint and shoulder roll are on
`main`. The Blender source and rebuild instructions are in [tools/author](../tools/author/README.md).
Players do not need Blender.

The older experiments are archived locally. No separate branch is needed to build, play or test the game.
Start new work from the current game and reproduce issues there first. For performance checks, record resolution,
quality, GPU, power mode and the longest frames alongside average frame rate. Intermittent stalls have occurred
even on runs with a high average frame rate.

## 6. Running, testing and releasing

You need Python 3 and a desktop browser. Three.js comes from a CDN, so you must be online.

```
python tools/serve.py 8123
```

Then open http://localhost:8123/.

`tools/capture.py` drives the game in headless Microsoft Edge on Windows, saves screenshots, and reports errors:

```
python tools/capture.py --url "/?shot=vista" --out shots/vista.png
python tools/capture.py --url "/" --cold --steps tests/r4f.json --logs
```

Use `--cold` for a first visit with no saved shaders, `--solo` for anything timed, and `--port` for another server. A game in
a browser takes 2 to 3 GB of memory, so on the owner's 16 GB laptop run no more than two at once.

### Before every push to `main`

Test an exact copy of the files that will be committed, served from a separate folder, not the working folder.

1. Cold load, click **Hold the foundry**, move, fight, throw a flask. No console errors and no missing files. GitHub Pages
   is strict about upper and lower case in file names.
2. Play six waves, including the boss in wave 5. All enemies clear and no errors appear.
3. Stand still without shooting. The hero must survive at least 30 s in wave 1 and 25 s in the boss wave.
4. Test the gamepad if input, menus, movement or weapons changed.
5. Check that no `unfinished/`, `_next`, `_r5` or `shots/` files are included, and no personal names, emails or local paths.
6. Commit, push, then load the public page and check it again.

### Release tests

The [test files](../tests/) are included on `main`. Run the local checks from a clean export of the proposed release.
For case-sensitive file checks, use this server in place of `tools/serve.py`. Run it from the export root in one
terminal, then run the capture commands in a second terminal from the same folder.

```sh
python -B tests/pages_serve.py 8123 . tools
```

```sh
python tools/capture.py --url "/" --cold --steps tests/r4f.json --logs
python tools/capture.py --url "/?autostart=1" --steps tests/cw_bot6.json --solo --logs
python tools/capture.py --url "/?autostart=1" --steps tests/cw_stand1.json --logs
python tools/capture.py --url "/?autostart=1" --steps tests/cw_stand5.json --logs
```

Check the reported steps against the criteria above. The wave script simulates combat. Confirm wave 6 clears,
all three boss cores break, and there are no errors or leftover enemies. Inspect the server report at
[the local request log](http://localhost:8123/__log) for missing files. Save any local screenshots you need
before the public check, which reuses some of the same output names.

After deployment, check the public page from a fresh browser profile.

```sh
python tools/capture.py --url "https://johndauphine.github.io/cinderwake/" --cold --steps tests/cw_public.json --logs
```

### Historical results before the title and loading changes

| Check | Result |
| --- | --- |
| Cold load, local copy / public page | 25.7 s / 21.7 s |
| Six waves including the boss | Cleared, 0 errors. One 182 ms frame in wave 1 while another test was starting |
| Standing still, wave 1 / boss wave | 47.8 s / 39.2 s |
| First visit download | 147 MB in 234 files |

### Earlier testing gaps to verify

- Final speed checks at 1440p, at 3440×1440 and on the laptop's built-in Intel graphics.
- macOS, Safari and Firefox. Only Windows with Edge, or a Chromium-based browser, has been used.
- Hosting under load. GitHub Pages has a soft limit of about 100 GB a month, which is roughly 700 first visits.

## 7. Lessons that cost time

- **Judge effects at full size and in motion.** Small pictures hid serious faults.
- **Simulated gamepad input is not proof.** The Bluetooth fault passed every simulated test.
- **After changing gun models, run `python tools/bake_guns.py`**, or loading gets about 2 s slower.
- **Sound needs one real click or key press** before the browser allows it.
- **Keep the reviewer separate from the builder**, and report scores as given.
- `docs/BUILDER.md` was written for several builders working at once. Its rules on owning one folder and sharing one server
  apply only then, and it says Git is missing, which is no longer true.

## 8. Credits that must stay

Two sources use CC BY 4.0, one uses MIT, and the CMU motion capture has its own terms. Keep the credits in `README.md`,
the in-game credits (`src/hud/credits.js`), the `manifest.json` files and `assets/motion/LICENSE-Rocketbox-MIT.md`.
Any new third-party asset needs the owner's approval, a compatible licence and an entry in all of them.

## 9. Suggested first request

> Take over CINDERWAKE. Read `docs/HANDOFF.md`, then `DESIGN.md`. Run the current game locally and check for console
> errors. Recommend what to do first based on the live game. Leave the files and GitHub unchanged until I approve.
