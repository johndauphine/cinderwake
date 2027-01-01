# Builder brief (applies to every builder)

1. Read `DESIGN.md` in full, then `src/core/*.js`, `src/main.js`, `src/lab.js`. The contracts there are binding.
2. Edit only the folder you own. Other builders are working at the same time in theirs. If you need something from
   another system, code against its contract, guard for its absence, and list the request in your report.
3. No installs and no downloads. The only external assets are the CC0 scans the lead puts in `assets/textures/`, and
   they reach you through the materials system. The only external code is three r188 from the import map (including
   `three/addons/`). Python 3.13 is available for tools; Node and Git are not.
4. The server already runs at http://localhost:8123. Do not start another or stop this one. Do not use the browser
   pane; use `python tools/capture.py` (read its docstring). Put step files and shots in `shots/<your system>/`.
   Captures queue behind a lock, so make each one count: several `out` steps per run.
5. Ship `lab.js` in your folder: a bench that shows your work from fair and unflattering angles. Accept
   `?view=<name>` to jump to named cameras, and document the names at the top of the file.
6. Work in a loop: build, capture, **open the PNG with Read and look at it**, list what a lead artist at a top
   studio would reject, fix the worst item, repeat. Do at least five full passes. Zero console errors at the end.
7. Common failures to avoid: visible primitives, uniform roughness, flat colour, tiling, unbevelled edges, floating
   or intersecting parts, everything glowing, crushed blacks, plastic look, scale mistakes, snapping animation,
   allocation per frame, shader compiles during play, textures over 2048 without need, over 16 samplers in a material.
8. Originality is a hard rule (DESIGN.md section 0). If a part drifts toward another game's look, redesign it.
9. Write clear code with short comments where the reason is not obvious. No dead code and no debug leftovers.
10. Report back in under 300 words: what exists, exact API including anything beyond the contract, `?view=` names,
    measured cost (draw calls, triangles, ms where you can), known weaknesses stated plainly, requests to others.
    Say what you did not verify. Do not claim a quality level; critics decide that.

## Stored gun data

The guns' hidden-triangle and contact-shadow results are computed ahead and kept in `assets/weapons/baked.bin`. After any
change to `src/weapons/models/` or `src/weapons/geo.js`, rebuild it with the server running:

```
python tools/bake_guns.py
```

To prepare changed guns from a staging copy, add `--page <staging page> --keep`: the file then serves the old and the new
guns. Run it once more without options after they are live, which drops the old entries.

It opens the game twice in headless Edge: once to compute, once to check that the game accepts the file. If you forget,
the guns still look right, because each result is stored under a hash of its geometry and of the code that made it. The
game then computes them at every load (about 2 s more) and logs one warning. For a staging copy of the weapons folder,
add `--page` with the page that maps to it.
