# CINDERWAKE

An original third-person cover shooter with a wave-survival horde mode, built with Three.js. Armoured salvage divers
hold a drowned geothermal foundry against the Kilnborn, ceramic war machines with molten cores.

**[Play it in your browser](https://johndauphine.github.io/cinderwake/)**. Nothing to install.

- You need a desktop or laptop computer with a graphics card, and a current version of Chrome or Edge.
- The first visit downloads about 150 MB, so give it a moment. Later visits start faster.
- Click "Hold the foundry" to start. Play with a mouse and keyboard or an Xbox controller; with a controller, make that
  first click with the mouse, or the browser keeps the sound off. All the buttons are listed under Controls.

**Status: playable, still in development.**

## Run it on your own computer

Needs Python 3 and a desktop browser with WebGL2. There is no build step. Three.js loads from a CDN, so you need to be
online.

```bash
python tools/serve.py
```

Then open http://localhost:8123/.

## Layout

| Path | Contents |
| --- | --- |
| `DESIGN.md` | Art direction, budgets and the interfaces between systems |
| `src/` | One folder per system |
| `lab.html?sys=<name>` | Test bench for a single system |
| `tools/` | Local server, screenshot capture, texture download |
| `assets/` | Third-party assets, each folder with a `manifest.json` of sources |

## Asset credits

| Asset | Author | Licence |
| --- | --- | --- |
| Surface textures | [Poly Haven](https://polyhaven.com) authors, listed in `assets/textures/manifest.json` | CC0 1.0 |
| Animation clips `ual1.glb`, `ual2.glb` | [Quaternius](https://quaternius.com) | CC0 1.0 |
| Motion capture, walking, running and crouched legs | [100STYLE dataset](https://zenodo.org/records/8127870) by Ian Mason, Sebastian Starke and Taku Komura; converted and combined with other clips | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Motion capture, all other movement | [Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) by Microsoft; converted | MIT, text in `assets/motion/LICENSE-Rocketbox-MIT.md` |
| Motion capture, the player's vault and melee (`actions.bin`) | [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu), created with funding from NSF EIA-0196217; converted to FBX by [RancidMilk](https://rancidmilk.itch.io/free-character-animations), then cut and retargeted | May be copied, modified and redistributed, also inside products that are sold; the data itself may not be resold, even converted. Pass these terms on and credit mocap.cs.cmu.edu |
| `diving_suit.glb` | ["Steampunk - Styled Combat Diving Suit"](https://sketchfab.com/3d-models/steampunk-styled-combat-diving-suit-7f246e66cf9549cda7e5a870377023f9) by HighPolyDensity (Greeble3d) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

[Three.js](https://threejs.org) is used under the MIT licence.
