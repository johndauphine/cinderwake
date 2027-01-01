# CINDERWAKE: handoff

Written 1 January 2027 so that ChatGPT (Astra 6.3), or any developer, can take over. Live code described here is
commit `e648b1f` on `main`.

## 1. Start here

CINDERWAKE is an original third-person cover shooter with a wave-survival horde mode. It runs in the browser on
Three.js r188 and WebGL2, as plain ES modules with no build step.

- **Play:** https://johndauphine.github.io/cinderwake/
- **Code:** https://github.com/johndauphine/cinderwake (public, branch `main`)
- **State:** playable from the title screen through repeated waves and a boss every fifth wave. Work is paused at the
  owner's request. No automated process is running.

Read in this order: this file, `DESIGN.md` (the art bible and the contracts between systems, which are binding),
`docs/BUILDER.md` (working rules), `docs/CRITIC.md` (how work is judged), then `src/main.js` and `src/core/`.

**Before changing anything, know these five things:**

1. **Every push to `main` is a release.** GitHub Pages serves that branch straight to players. Test first (section 6).
2. **Do not resume the unfinished work until the owner asks.** Ask which part they want first.
3. **The unfinished work is not on `main`.** It is on the branch `unfinished-work` (section 5).
4. **Never copy an unfinished file over a live one without checking section 5.** Some are older than the controller fixes
   and would break the gamepad again.
5. **Originality is a hard rule** (`DESIGN.md` section 0).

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

## 3. How good it is now

Reviewers score 1 to 10 against shipped big-budget games. The overall is the mean of the three lowest categories, and
8 passes. **Nothing has passed yet.** Originality passed in every area.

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

Round 6 has not been run. Some defects below were worked on after these scores, live or unfinished, so look at the
current game before fixing one.

### Main defects from round 5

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

## 5. Unfinished work

None of this is live. It is on the branch **`unfinished-work`**, in the folder `unfinished/`. That branch is `main` plus this
folder, and pushing to it does not change the game players see.

```
git fetch origin
git switch unfinished-work
```

Each folder holds only the files that piece changes, at the paths they will have in the game. For example,
`unfinished/enemies/src/enemies/kit.js` is meant for `src/enemies/kit.js`. Review pictures are in `pictures/`.

| Piece | Folder in `unfinished/` | What is left |
| --- | --- | --- |
| Title screen and faster loading, render half | `title-render/`, `title-patches/` | Memory use in waves 1 and 5, a puddle reflection fix (`cwReflect`), final timing |
| Title screen and faster loading, HUD half | `title-hud/` | Two cold loads in a row with the worst frame of the first fight under 50 ms |
| Effects, step 2 | `effects/` (also holds its baking tools) | Judge the `s2_*` strips at full size; two 1440p runs through wave 6; find a 75 ms frame about 1 s into the boss wave |
| Enemies | `enemies/` | Pale gaps in the shells (`shell()` in `kit.js`), triangle check, then a live wave. Covers the boss turning, the Potter, the Lantern and hit marks |
| Hero | `hero/` | Compare the 15 before/after pairs (`r8f_*`), cut the lean at the start of a sprint from 17.1° to 15° or less, regression test, then a fresh review |
| Arena | `arena/` | Check the `r17_*` pictures, then measure. Last count: 3,461,352 triangles and 668 draws, which is over the draw target |
| Waves and perk cards | `waves-cards/` | Waves are unmeasured. Cards use real in-game pictures, not cartoon art; the `ph3_*` pictures are unreviewed |

**Working on the owner's own computer?** Use a fresh clone of this repository. The original project folder there still has
loose copies of the unfinished work (`src/player_next/`, `src/vfx_next/`, `src/weapons_r5/`, `assets/vfx_next/`), uncommitted
edits in `tools/`, and about 26 GB of old review pictures in `shots/`. Do not delete anything in it without asking.

Two more folders help: `merge-base/` has the live files from just before the current gamepad code, and `tests/` has the test
steps from section 6.

### Merging it

Checked on 1 January 2027 with trial merges in scratch copies. The merged results have **not** been run as a game.

Unless listed below, a file can replace the live one, because the live one had not changed since. That stops being true
once the first piece goes live, so merge each later piece against the version it was made from, commit `e648b1f`.

**Keep the gamepad fixes.** Some pieces were started before the current gamepad code:

- `src/core/input.js`: **keep the live file.** The only change the title work needs is `export` in front of
  `const DEFAULTS`.
- `src/player/mover.js`: **keep the live file.** No piece changes it.
- `src/hud/menus.js`: one conflict, in the gamepad polling function. Keep the live lines and change the last one to
  `if (!p || !s || api.asleep) return;`. The base is the version in commit `c8b3d17`.
- `src/horde/index.js`, `src/hud/bindings.js`, `src/hud/index.js` and `src/player/index.js`: use a three-way merge with the copy
  in `merge-base/` as the base. They merge cleanly. Copying them over would lose gamepad code.

**Pieces that belong together or overlap:**

- Release both title halves together. Also apply `r9_world.patch` and `r9_player.patch` from `title-patches/`; both fit the
  live code. `title-hud/tools/title.py` makes the title picture.
- The perk cards are built on top of the HUD half, so release that first.
- Title work and arena: `r9_world.patch` does not fit the arena's `kit.js` and `shell.js`. Merge those by hand.
- Title work and effects step 2: both change `atlas.js`, `flipbooks.js` and `index.js` in `src/vfx/`. Merge those by hand.
- Title work and hero: `r9_player.patch` also fits on top of the hero files.

### Suggested order

1. Title screen and faster loading, both halves together.
2. Effects step 2.
3. Enemies, then the hero, then the arena.
4. Waves and perk cards.
5. A full round 6 review, starting with the hero.

Release one piece at a time so that a problem can be traced and undone. Never merge the whole `unfinished-work` branch into
`main`: that would publish the `unfinished/` folder along with the game.

## 6. Running, testing and releasing

You need Python 3 and a desktop browser. Three.js comes from a CDN, so you must be online.

```
python tools/serve.py 8123
```

Then open http://localhost:8123/. Start it again if it is not running; it was stopped with the rest of the work.

`tools/capture.py` drives the game in headless Microsoft Edge on Windows, saves screenshots, and reports errors:

```
python tools/capture.py --url "/?shot=vista" --out shots/vista.png
python tools/capture.py --url "/?autostart=1" --steps <steps.json> --logs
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

The step files used for this are in `unfinished/tests/` on the `unfinished-work` branch: `r4f.json` (1), `cw_bot6.json` (2), `cw_stand1.json` and
`cw_stand5.json` (3), `cw_public.json` (6), and `pages_serve.py`, a server that mimics GitHub Pages.

### Last results, for comparison

| Check | Result |
| --- | --- |
| Cold load, local copy / public page | 25.7 s / 21.7 s |
| Six waves including the boss | Cleared, 0 errors. One 182 ms frame in wave 1 while another test was starting |
| Standing still, wave 1 / boss wave | 47.8 s / 39.2 s |
| First visit download | 147 MB in 234 files |

### Never checked, or not finished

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

## 9. A first message to paste into ChatGPT

> Take over the CINDERWAKE project. Read `docs/HANDOFF.md`, then `DESIGN.md`. Run the game locally and confirm it starts
> without console errors. Do not change or push anything yet. Check that you can see the `unfinished-work` branch described
> in section 5, and recommend what to do first.
