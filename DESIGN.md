# CINDERWAKE: art bible and module contracts

A third-person cover shooter with a wave-survival horde mode. Three.js r188, WebGL2, no build step.

## 0. Originality (hard rule, checked by critics)
CINDERWAKE is its own game. The target from other AAA cover shooters is **production quality and genre feel only**
(weight, camera, readability, material fidelity). Never reproduce another game's names, characters, armour designs,
logos, weapons, creatures, maps, HUD layout, dialogue, music or sounds. Specifically not allowed: chainsaw bayonets,
skull-in-gear emblems, glowing blue chest-lamp armour, bandana soldiers, pale reptilian humanoids, burrow-hole spawns,
a sliding reload-timing bar. If something you made reads as another game's asset, redesign it.
Models, effects, interface and music are authored in code. Outside assets are limited to CC0 surface scans from Poly
Haven in `assets/textures/`, used as base layers by the materials system, licensed motion clips in
`assets/motion/`, retargeted onto our own rigs under procedural layers, and CC0 recordings in `assets/audio/`, used as
the real-world core of guns, impacts and blasts, with our own layers for what is unique to this world. Each folder has a `manifest.json` with authors,
licences and links. The CC BY and MIT motion sources must be credited in the game's credits screen (HUD owner). Only
the lead adds downloads. Glazed ceramic, molten slag, water and glass stay procedural.

## 1. World
**Setting.** Hesper Deep: a geothermal foundry built into a flooded sea-cliff caldera. The sea broke in years ago.
Storm-dusk outside, furnace light inside. The arena, **the Tidegate Foundry**, is a roofless casting hall: basalt
block walls, riveted verdigris-copper pipework, black iron gantries, a cracked crucible at the centre, sluice gates
where the sea leaks in, and a drowned city skyline with a lighthouse beyond the broken seaward wall.

**Heroes: Wardens.** Salvage divers in pressure-hardened suits: layered oxide-black plate over quilted canvas and
rubber, brass collar ring, asymmetric left pauldron made from a hatch cover, a closed helmet with one horizontal
smoked-amber visor slit, hoses and a back-mounted heat exchanger with copper fins. Heavy, about 2.0 m tall. Closed
helmets, so no faces. Player: **Maren Voss**, ochre shoulder stripe.

**Enemies: the Kilnborn.** Ceramic war machines fired in the drowned kilns. Chalk-white and celadon glazed shells
with crackle glaze and kintsugi-like molten seams, over dark iron armatures, with a molten core. Shells fracture into
shards and expose glowing cores. They arrive by sluice gate, by drop from the gantries, and through kiln doors.
- **Shard**: fast, thin, runs on all fours, blade forearms. 60 hp.
- **Potter**: rifle infantry, uses cover, flanks. 140 hp.
- **Bellows**: heavy with a furnace belly and a flame gout; weak vent on its back. 700 hp.
- **Lantern**: floating kiln-drone that shields allies with a heat veil. 180 hp.
- **Crucible Saint** (boss, every 5th wave): 5 m, six-limbed, pours molten slag; three core plates to break. 6000 hp.

**Weapons (heat, not magazines).** Guns build heat, and the player chooses how much to keep (approved by the user;
it replaces the timed "Clean Vent", so never bring back a second press, a window or a miss).
- **Vent: hold R.** The louvres open and heat falls for as long as R is held; the gun cannot fire meanwhile. Let go
  at any point and it shuts and fires again within 0.12 s. Red line to cold takes about 1.6 s, set per gun.
- **Banked heat.** Heat left in the gun adds damage: none at or below 40% heat, rising evenly to +25% at 95%. It fades
  as the gun cools. The price is fewer shots before the gun overheats. Total damage over a wave stays as it was.
- **Overheated** at 100%: the gun locks and must go all the way to cold, by venting, or by waiting about three times
  as long. Letting go early keeps it locked. Venting an overheated gun is slower than venting at the red line
  (Tidebreaker 2.3 s, Hullgate 3.2 s, Deepline 3.4 s), so overheating on purpose never pays best.
- **Steam** from an open vent staggers and pushes back Kilnborn within about 2 m in front, at most once per second
  each; never the Saint.
- Shown on the weapon itself and by a round HUD dial with a fixed "Banked" band, never a sliding bar.
- **Tidebreaker**: rivet carbine, default, 600 rpm, with a hydraulic *splitter wedge* for melee executions.
- **Hullgate**: twin-bore scatter gun, brutal inside 8 m.
- **Deepline**: single-shot harpoon rail, pins light enemies to walls.
- **Ember flask**: thrown grenade with a visible arc.

## 2. Look
- Palette: basalt #23282b, wet slate #39444a, verdigris #4f8a7c, brass #a8803f, ceramic #d9d6c8, celadon #9fb8a6.
  Emissive only in the furnace range #ff5a14 to #ffc36b. Sky storm teal #2a3c44 with a low peach break #d98f5c.
- Key light: low cold-peach sun through the broken seaward wall, long shadows. Fill: teal sky. Accents: furnaces.
- Always wet: rain, puddles, streaks, dripping edges. Volumetric haze, embers near heat, spray near sluices.
- Materials: every surface has macro variation, meso detail (seams, bolts, chips) and micro roughness breakup, plus
  edge wear, cavity dirt and water streaks. No flat colours, no visible tiling, no untouched primitives. Bevel edges.
- Filmic grade, restrained bloom, slight vignette and grain. Blacks are never crushed: enemies must read at 40 m.
- Camera: right-shoulder, 62 degree FOV, 2.6 m back; aim 42 degree FOV, 1.25 m back; roadie run is low with sway.

## 3. Units and conventions
Metres, seconds, radians. Y up. Characters face **+Z** at yaw 0; feet at y = 0. Arena is about 64 x 48 m, centred on
the origin, with the seaward wall at -Z. Physics steps at a fixed 60 Hz. Units: 1 = 1 m.
Budget: 60 fps at 1440p on an RTX 5070 Ti laptop: under 1200 draw calls, under 3.5 M triangles, 16 texture units per
material including shadows. Instance and merge. No per-frame allocation in hot paths. No shader compiles mid-wave.

## 4. Architecture
Plain ES modules under `src/`. `index.html` has the import map. One folder per system, one owner per folder: **edit
only the files you own**; ask for a contract change in your report. Everything shares one `ctx`:

```js
ctx = {
  THREE, renderer, scene, camera, canvas,
  q,          // quality settings { tier, pixelRatio, shadowSize, ... }
  time: { t, dt, scale, raw },          // dt is scaled (hit-stop, slow-mo); raw is not
  events,     // on(name, fn) -> off, emit(name, payload)
  rng,        // seeded: rng(), rng.range(a,b), rng.int(a,b), rng.pick(arr)
  params,     // URLSearchParams
  systems: { render, materials, world, physics, vfx, audio, input, player, enemies, weapons, horde, hud }
}
```
Each system module exports `async function create(ctx)` and returns an object with optional `update(dt)`,
`fixedUpdate(dt)`, `lateUpdate(dt)`, `dispose()`, plus the API below. A system that fails to load is replaced by a
no-op stub with a console error, so others keep working.

| System | File | API |
|---|---|---|
| render | src/render/index.js | `render(dt)`, `setSize(w,h)`, `addShake(amp,dur)`, `pulse({kind,strength,dur})`, `sun`, `setGrade(o)` |
| materials | src/materials/index.js | `get(name, opts)` -> shared PBR material, `noise` textures, `applyWet(mat)` |
| world | src/world/index.js | `group`, `colliders`, `covers`, `spawns`, `fortSpots`, `heightAt(x,z)`, `nav`, `playerStart` |
| physics | src/physics/index.js | `raycast(o,d,max,mask)`, `moveCapsule(body,vel,dt)`, `addBody(o)`, `explode(p,r,f)`, `ragdoll(rig,imp)` |
| vfx | src/vfx/index.js | `muzzle(o)`, `tracer(a,b,o)`, `impact(p,n,surface)`, `explosion(p,o)`, `shatter(o)`, `decal(p,n,kind)`, `ember(o)` |
| audio | src/audio/index.js | `play(name,{pos,gain,rate})`, `music(state)`, `duck(n,dur)` |
| input | src/core/input.js | `move`, `look`, `down(a)`, `pressed(a)`, `released(a)`, `inject(o)` for tests |
| player | src/player/index.js | `state`, `rig`, `pos`, `yaw`, `pitch`, `hp`, `damage(n,from)`, `cam` |
| enemies | src/enemies/index.js | `list`, `spawn(type,pos)`, `damage(e,hit)`, `clear()` |
| weapons | src/weapons/index.js | `current`, `fire()`, `vent()`, `build(name)` -> Object3D with `muzzle`, `grip`, `support` nodes |
| horde | src/horde/index.js | `phase`, `wave`, `alloy`, `start()`, `skip()`, `buildFort(spot,type)` |
| hud | src/hud/index.js | `toast(t)`, `marker(o)`, `show(b)` |

Shared shapes:
- collider `{ type:'box', center:Vector3, half:Vector3, yaw, surface }`; surface is `stone|metal|ceramic|water|wood`.
- cover `{ a:Vector3, b:Vector3, normal:Vector3, height:'low'|'high' }`; normal points to the side you stand on.
- spawn `{ kind:'sluice'|'gantry'|'kiln', pos, dir }`; fortSpot `{ pos, yaw }`.
- hit `{ point, normal, dir, damage, part, weapon, source }`; masks: 1 world, 2 enemies, 4 player, 8 debris.

Events: `shot`, `hit`, `kill`, `player:damage`, `player:down`, `vent:start`, `vent:end`, `vent:cold`, `overheat`,
`cover:enter`, `cover:exit`, `melee`, `explosion`, `wave:start`, `wave:clear`, `phase`, `alloy`, `fort:built`, `game:over`.

Vent contract (weapons emits; all carry `{ weapon, pos, dir, heat }`): `vent:start` when R opens the louvres; `vent:end`
when they shut, with `from` and `heat` left; `vent:cold` once when a vent reaches zero, with `from`. `overheat` when the
gun locks. `shot`, `hit` and `kill` by the player's guns carry `banked` 0..1. `weapons.hud` has `vent: { from } | null`,
`banked` 0..1 and `locked`. `vent:clean` and `vent:miss` no longer exist.

## 5. Test hooks
`lab.html?sys=<name>` loads the core plus one system's `lab.js` turntable. `index.html?shot=<name>` stages fixed
hero shots. Both set `window.__READY` once warmed up, and expose `window.__cw = ctx`. Capture with:
`python tools/capture.py --url "/index.html?shot=vista" --out shots/vista.png` (see its docstring for steps).

## 6. Quality bar
Approved by the user, so do not change without asking: the music, and the sound of the gunfire (`src/audio/recorded.js`).

Critics look only at captured frames and do not read builder reports. They score 1 to 10 against shipped AAA work;
8 passes. They must name concrete defects with locations. Scores are reported as given.
