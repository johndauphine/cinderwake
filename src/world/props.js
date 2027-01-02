/**
 * Cover props. Each model fills the l x h x d box of its layout entry, so what you see is what stops a bullet.
 * Local frame: base centre at the origin, length along X, depth along Z.
 */
import * as THREE from 'three';
import { bendPath, cBeam, chamferBox, crease, drum, extrude, hexBolt, lathe, noise3, sheetGrid, splitShell, subdivide, tube } from './geo.js';
import { M, along, facing } from './kit.js';
import { IRON, OCHRE, PALE, RED, RUST, SOOT, TEAL, v3 } from './fittings.js';
import { ruinSteps } from './layout.js';
import { BLOWER, blowerScroll, ropeFill, tankKeel } from './solids.js';
import { fireBrick, brokenBrick, halfBrick, peeledBand } from './foundry.js';

export function createProps(kit, f) {
  const { rng } = kit;

  /** One half of a casting flask: ribbed iron frame with flanges, lugs and clamps. */
  function flask(l, h, d, y, tint, { lugs = true } = {}) {
    const t = 0.05, inX = l / 2 - 0.09, inZ = d / 2 - 0.09;
    for (const s of [-1, 1]) {
      f.box('paintedSteel', inX * 2, h - 0.04, t, 0, y + h / 2, s * inZ, { tint });
      f.box('paintedSteel', t, h - 0.04, inZ * 2, s * inX, y + h / 2, 0, { tint });
      for (const yy of [y + 0.03, y + h - 0.03]) {
        f.box('blackIron', l, 0.05, 0.11, 0, yy, s * (d / 2 - 0.055), { c: 0.012 });
        f.box('blackIron', 0.11, 0.05, d - 0.2, s * (l / 2 - 0.055), yy, 0, { c: 0.012 });
      }
      const n = Math.round(l / 0.4);
      for (let i = 0; i <= n; i++) {
        const x = -inX + 0.05 + ((inX * 2 - 0.1) * i) / n;
        f.box('paintedSteel', 0.035, h - 0.1, 0.075, x, y + h / 2, s * (d / 2 - 0.05), { tint, c: 0.008 });
        f.boltRing(v3(x + 0.13, y + h * 0.5, s * (inZ + t / 2)), v3(0, 0, s), 0, 1, 0.019);
      }
      for (const z of [-0.28, 0.28]) f.box('paintedSteel', 0.075, h - 0.1, 0.035, s * (l / 2 - 0.05), y + h / 2, z * d, { tint, c: 0.008 });
      if (lugs) {
        kit.add('blackIron', drum(0.085, 0.09, 14), M(s * (l / 2 - 0.045), y + h / 2, 0, 0, 0, Math.PI / 2));
        for (const x of [-0.32, 0.32]) {
          // Wedge clamp across the parting line.
          f.box('brass', 0.07, 0.2, 0.05, x * l, y + 0.02, s * (d / 2 - 0.026), { c: 0.01 });
          f.box('blackIron', 0.13, 0.035, 0.035, x * l, y + 0.02, s * (d / 2 - 0.018), { rz: 0.12 });
        }
      }
    }
  }
  /** Bottom boards clamped over a rammed flask: planks with gaps, two battens, and iron cups where the metal went in. */
  function lid(l, d, y, hot) {
    const n = Math.round((d - 0.22) / 0.17), w = (d - 0.22) / n;
    f.box('blackIron', l - 0.24, 0.03, d - 0.24, 0, y - 0.075, 0, { tint: SOOT, shadow: false });
    for (let i = 0; i < n; i++) f.box('charredWood', l - rng.range(0.23, 0.27), 0.05, w - rng.range(0.008, 0.02), rng.range(-0.01, 0.01), y - 0.04 + rng.range(-0.004, 0.004), (i - (n - 1) / 2) * w, { c: 0.008, rx: rng.range(-0.015, 0.015), vary: 0.45, grime: 0 });
    for (const s of [-1, 1]) {
      const x = s * l * 0.4;
      f.box('charredWood', 0.13, 0.045, d - 0.26, x, y + 0.006, 0, { c: 0.008, vary: 0.35, grime: 0 });
      for (let i = 0; i < n; i++) f.rivets(v3(x + (i % 2 ? 0.03 : -0.03), y + 0.028, (i - (n - 1) / 2) * w), v3(), 1, v3(0, 1, 0), 0.013);
    }
    for (const [x, z, r] of [[-l * 0.24, 0.06, 0.13], [l * 0.1, -0.14, 0.08], [l * 0.27, 0.12, 0.09]]) {
      kit.add('blackIron', lathe([[r * 1.45, -0.02], [r * 1.45, 0], [r * 1.38, 0.008], [r * 1.12, 0.012], [r * 1.06, 0.05], [r * 0.98, 0.055], [r * 0.9, 0.05], [r * 0.84, -0.01]], 22), M(x, y - 0.014, z), { tint: RUST, grime: 0 });
      kit.add(hot && r > 0.1 ? 'moltenSlag' : 'blackIron', drum(r * 0.88, 0.02, 16, 0.004), M(x, y + 0.006, z), { grime: 0, tint: hot && r > 0.1 ? undefined : SOOT });
    }
  }

  /** Loose pieces run out to the foot of a heap. */
  const fringe = (l, d, n, mat, make, tint) => {
    for (let i = 0; i < n; i++) {
      const a = rng() * 6.283, k = rng.range(0.07, 0.2), q = rng.range(0.94, 1.14);
      kit.add(mat, make(), M(Math.cos(a) * l * 0.5 * q, k * 0.34, Math.sin(a) * d * 0.5 * q, rng() * 6, rng() * 0.5, 0, k), { tint, vary: 0.35, shadow: k > 0.15 });
    }
  };
  /**
   * Horn plate of a tram, facing +Z: two lapped plates of the frame's iron, riveted along the lap and bolted at the edges.
   * Rust runs down from every head, soot has gathered over the buffer beam, and the load has scraped the top edge bare.
   */
  function horn(seed) {
    const wide = (y) => 0.26 - (y - 0.4) * 0.2414, outline = (y0, y1) => [[-wide(y0), y0], [wide(y0), y0], [wide(y1), y1], [-wide(y1), y1]];
    const lot = (i) => { const q = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return q - Math.floor(q); };
    const LAP = 0.74, TOP = 0.98, heads = [[-0.095, 0.9], [0.095, 0.9], [-0.115, 0.69], [0, 0.69], [0.115, 0.69], [-0.195, 0.53], [0.195, 0.53]];
    const inverse = kit.top.clone().invert(), at = v3();
    const wash = (p, rgb) => {
      at.copy(p).applyMatrix4(inverse);
      let rust = Math.max(0, 1 - Math.abs(at.y - LAP + 0.012) / 0.03) * 0.5;
      heads.forEach(([x, y], i) => {
        const fall = y + 0.012 - at.y, len = 0.14 + 0.2 * lot(i);
        if (fall > 0 && fall < len) rust = Math.max(rust, (1 - fall / len) * Math.max(0, 1 - Math.abs(at.x - x) / 0.03));
      });
      const k = 0.9 - 0.6 * Math.max(0, 1 - (at.y - 0.44) / (0.12 + 0.1 * noise3(at.x * 9 + seed, 1, 2)));
      for (let c = 0; c < 3; c++) rgb[c] = rgb[c] * k * (1 - rust) + rust * [1, 0.5, 0.24][c];
    };
    const look = { wash, grime: 0.5, streak: 0.3 }, skin = { ...look, vary: 0, shadow: false, still: true };
    kit.add('blackIron', extrude(outline(0.4, TOP), 0.05), null, look);
    kit.add('blackIron', extrude(outline(0.4, LAP), 0.07), null, { ...look, shadow: false, still: true });
    // The weathering needs a vertex under each run; columns past the sloping edge fold up on it.
    const face = (rows, cols, z) => {
      const g = sheetGrid(cols, rows), q = g.attributes.position;
      for (let i = 0; i < q.count; i++) q.setX(i, Math.max(-wide(q.getY(i)), Math.min(wide(q.getY(i)), q.getX(i))));
      kit.add('blackIron', crease(g, 0.5), M(0, 0, z), skin);
    };
    face([0.44, 0.5, 0.56, 0.65, 0.71, LAP], [-0.26, -0.219, -0.195, -0.171, -0.139, -0.115, -0.091, -0.024, 0, 0.024, 0.091, 0.115, 0.139, 0.171, 0.195, 0.219, 0.26], 0.0365);
    face([LAP, 0.8, 0.915, TOP], [-0.18, -0.119, -0.095, -0.071, 0.071, 0.095, 0.119, 0.18], 0.0265);
    const bare = sheetGrid([-0.118, -0.08, -0.045, -0.01, 0.03, 0.062, 0.09, 0.118], [TOP - 0.02, TOP]), q = bare.attributes.position;
    for (let i = 0; i < q.count; i++) if (q.getY(i) < TOP - 0.01) q.setY(i, TOP - 0.001 - 0.012 * lot(20 + (i % 8)) ** 2);
    kit.add('rivetPlate', bare, M(0, 0, 0.028), { ...skin, wash: undefined, streak: 0, tint: [0.62, 0.58, 0.54] });
    kit.add('rivetPlate', sheetGrid([-0.116, 0.116], [-0.022, 0.024]), M(0, TOP + 0.0015, 0, 0, -Math.PI / 2), { ...skin, wash: undefined, streak: 0, tint: [0.62, 0.58, 0.54] });
    for (const [x, y] of heads) kit.add('blackIron', hexBolt(0.019), facing(v3(x, y, y > LAP ? 0.026 : 0.036), v3(0, 0, 1), 1.35), { tint: IRON, grime: 0, streak: 0, vary: 0, shadow: false, still: true });
  }
  /** What the trams carry. */
  const ORE = { coke: SOOT, ore: [1, 0.55, 0.4], slag: [0.62, 0.7, 0.72] };
  const brick = fireBrick(), split = brokenBrick(), half = halfBrick();
  const FIRED = [[1, 0.56, 0.38], [0.86, 0.5, 0.36], [1, 0.68, 0.48], [0.5, 0.4, 0.36]], CRUST = [0.42, 0.44, 0.48];
  const heaps = {
    wall({ l, h, d, y = 0 }) {
      const worn = { chip: 1, cuts: 3, wear: 0.13, seg: 0.23, amp: 0.03 };
      for (let i = 0; i < 7; i++) {
        const x = (i / 6 - 0.5) * (l - 0.7), w = rng.range(0.5, 0.85);
        f.stone(w, rng.range(0.44, 0.6), rng.range(0.55, 0.8), x, 0.25, rng.range(-0.2, 0.2), rng.range(-0.6, 0.6), { ...worn, rz: rng.range(-0.16, 0.16) });
      }
      for (let i = 0; i < 5; i++) f.stone(rng.range(0.5, 0.8), 0.47, rng.range(0.45, 0.65), (i / 4 - 0.5) * (l - 0.8), h - 0.28, rng.range(-0.12, 0.12), rng.range(-1, 1), { ...worn, rz: rng.range(-0.16, 0.16) });
      for (let i = 0; i < 9; i++) kit.add('rubble', f.rock(), M(rng.range(-0.42, 0.42) * l, rng.range(0.42, 0.62), rng.range(-0.16, 0.16) * d, rng() * 6, rng() * 6, 0, rng.range(0.16, 0.26)), { vary: 0.35, shadow: false });
      fringe(l, d, 24, 'rubble', f.rock);
      // In the channel the sea has hung it with weed; on the floor a mat of reinforcing bars came down with it.
      if (y < 0) for (let i = 0; i < 16; i++) {
        const x = rng.range(-0.45, 0.45) * l, s = i % 2 ? 1 : -1, n = rng.range(0.3, 0.7);
        kit.add('rope', tube([v3(x, h - 0.06, s * 0.2), v3(x + 0.05, h - 0.2, s * d * 0.38), v3(x - 0.04, h - 0.2 - n, s * d * 0.48)], (q) => 0.035 * (1 - q * 0.6), 5, false), null, { tint: [0.3, 0.46, 0.26], grime: 0 });
      } else for (let i = 0; i < 7; i++) {
        const x = (i / 6 - 0.5) * l * 0.62 + rng.range(-0.05, 0.05);
        kit.add('blackIron', tube(bendPath([v3(x - 0.25, 0.1, d * 0.56), v3(x, h * 0.62, d * 0.5), v3(x + 0.08, h + 0.06, d * 0.08), v3(x + rng.range(0, 0.3), h + rng.range(0.1, 0.42), -d * rng.range(0.1, 0.3))], 0.2, 4), 0.016, 6), null, { tint: RUST });
      }
    },
    /** Part of a furnace lining: slumped curved panels with their courses still together, and loose brick. */
    brick({ l, h, d }) {
      const frame = kit.top.clone().invert(), supports = [], mortar = [0.53, 0.49, 0.46];
      const chips = rng.fork(539 + Math.round(kit.top.elements[12] * 10));
      const slag = extrude([[-0.13, -0.06], [0.1, -0.06], [0.04, 0.08], [-0.11, 0.025]], 0.14);
      const ray = new THREE.Ray(), hit = v3(), point = v3();
      const one = (m, loose = false, g = brick) => {
        if (!g.boundingBox) g.computeBoundingBox();
        const { min, max } = g.boundingBox;
        if (loose) {
          // Drop the rotated lower corners and centre onto the courses already
          // laid. Sloping faces leave a small amount embedded in the mortar.
          const e = m.elements, limit = e[13] + 0.14;
          e[13] = 0;
          let base = 0;
          for (const x of [min.x, 0, max.x]) for (const z of [min.z, max.z]) {
            point.set(x, min.y, z).applyMatrix4(m);
            const slope = 0.8 * (0.98 - Math.hypot(point.x / (l * 0.57), point.z / (d * 0.58)));
            base = Math.max(base, Math.max(0, Math.min(0.61, slope)) - point.y);
            for (const { local, inv, bounds } of supports) {
              const p = local.elements;
              if (Math.abs(p[12] - point.x) > 0.21 || Math.abs(p[14] - point.z) > 0.21) continue;
              ray.origin.set(point.x, 2, point.z); ray.direction.set(0, -1); ray.applyMatrix4(inv);
              if (ray.intersectBox(bounds, hit)) {
                const y = hit.applyMatrix4(local).y - point.y;
                if (y < limit) base = Math.max(base, y);
              }
            }
          }
          e[13] = base - 0.018;
        }
        const local = frame.clone().multiply(kit.top).multiply(m);
        supports.push({ local, inv: local.clone().invert(), bounds: g.boundingBox });
        kit.add('rubble', g, m, { tint: rng.pick(FIRED), vary: 0.4, grime: 0.5, shadow: g !== slag });
      };
      for (let i = 0; i < 4; i++) {
        const a = i / 3 - 0.5;
        f.stone(0.74, 0.62, 0.72, a * (l - 0.97), 0.33 - 0.41 * Math.abs(a), rng.range(-0.08, 0.08), rng.range(-0.5, 0.5), {
          chip: 1, cuts: 3, seg: 0.3, tint: [0.5, 0.36, 0.3], wear: 0.16, amp: 0.056, round: 0.145, rz: rng.range(-0.2, 0.2) - 0.86 * a, rx: a * 0.47,
        });
      }
      for (const [x, y, z, ry, rx, rz, cols, rows] of [[-0.78, 0.49, 0.34, 0.12, -0.82, 0.38, 4, 8], [0.62, 0.43, 0.36, -0.25, -0.44, -0.48, 4, 7], [0.05, 0.56, -0.33, 3.2, -0.69, 0.17, 5, 8], [-0.1, h - 0.22, 0.04, 0.5, -1.24, 0.08, 4, 4]]) kit.in(M(x, y, z, ry, rx, rz), () => {
        // Each section fell with its mortar bed still bonded to the back.
        kit.add('rubble', chamferBox((cols - 1.35) * 0.35, rows * 0.091, 0.22, 0.055), M(0, 0, -0.146), { tint: mortar, still: true });
        const hinge = chips.range(-0.22, 0.04);
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          // The torn edge steps in from both ends.
          const edge = Math.min(c + (r % 2) * 0.5, cols - 1 - c + 0.5 - (r % 2) * 0.5);
          if (edge < 1 && rng() < 0.3 + 0.4 * (r / rows)) continue;
          const u = (c - (cols - 1) / 2 + (r % 2 ? 0.25 : -0.25)) * 0.35;
          // A diagonal fault split each panel. The upper part slewed aside
          // and most of the unsupported edge crumbled into the mortar.
          const v = (r - (rows - 1) / 2) * 0.118, crack = u - hinge + 0.48 * v;
          const depth = -u * u * 0.22 + rng.range(-0.012, 0.012), lean = rng.range(-0.02, 0.02);
          if (Math.abs(crack) < 0.14 || edge < 0.7 || chips() < 0.18) {
            one(M(u, v - 0.021, depth + 0.033, chips.range(-0.61, 0.61), chips.range(-0.42, 0.27), chips.range(-0.55, 0.57)), false, chips() < 0.49 ? half : slag);
          } else if (crack > 0) one(M(u + 0.04, v - 0.29 * u + 0.05, depth + 0.026, u * 0.48, 0.15, lean - 0.27), false, split);
          else one(M(u, v + u * 0.08, depth, u * 0.44, 0, lean + 0.08));
        }
      });
      for (let i = 0; i < 26; i++) {
        const x = rng.range(-0.46, 0.46) * l, z = rng.range(-0.3, 0.3) * d;
        one(M(x, h * (0.68 + 0.2 * rng()) - Math.abs(x) * 0.13, z, rng() * 6, rng.range(-0.6, 0.6), rng.range(-0.6, 0.6)), true, chips.pick([half, slag, split]));
      }
      for (let i = 0; i < 30; i++) {
        const a = rng() * 6.283, q = rng.range(0.92, 1.2);
        one(M(Math.cos(a) * l * 0.5 * q, 0.06, Math.sin(a) * d * 0.5 * q, rng() * 6, rng() < 0.3 ? Math.PI / 2 : rng.range(-0.1, 0.1), rng.range(-0.1, 0.1)), true, chips.pick([half, slag, slag, split]));
      }
      kit.add('rubble', lathe([[1.12, -0.03], [0.96, 0.07], [0.72, 0.245], [0.5, 0.43], [0, 0.56]], 18, { wobble: 0.16, seed: 11 }), M(0, 0, 0, 0, 0, 0, l * 0.57, 1, d * 0.58), { tint: mortar, still: true });
      for (let i = 0; i < 88; i++) {
        const a = i * 2.4, q = chips.range(0.68, 1.38), scale = chips.range(0.18, 1.18) / (q * q);
        const y = Math.max(0, (1.03 - q) * 0.71) + 0.012 * scale;
        kit.add('rubble', slag, M(Math.cos(a) * l * 0.56 * q, y, Math.sin(a) * d * 0.58 * q, chips() * 6, chips.range(-0.42, 0.42), 0, scale), { tint: i % 3 ? mortar : chips.pick(FIRED), still: true, shadow: false });
      }
      for (let i = 0; i < 50; i++) {
        const a = chips() * Math.PI * 2, q = chips.range(1, 1.53), s = chips.range(0.11, 0.44) / q;
        const x = Math.cos(a) * l * 0.56 * q, z = Math.sin(a) * d * 0.58 * q;
        if (f.grounded(x, z)) kit.add('rubble', slag, M(x, 0.04 * s, z, a * 4, i, 0, s), { tint: i % 2 ? mortar : chips.pick(FIRED), still: true, shadow: false });
      }
      // One fire bar that came down with it.
      kit.add('blackIron', tube([v3(-l * 0.34, 0.16, d * 0.52), v3(0.11, 0.71, 0), v3(l * 0.14, h - 0.03, -d * 0.19), v3(l * 0.2, h, -d * 0.32)], 0.038, 8), null, { tint: RUST });
    },
    /** The floor of an old spill, levered up and thrown in a pile: thick glassy plates, broken across, lying every way. */
    slag({ l, h, d }) {
      const plate = (x, y, z, w, t, b, ry, rx, rz) => f.stone(w, t, b, x, y, z, ry, { mat: 'basaltFloor', chip: 1, cuts: 4, wear: 0.06, seg: 0.24, amp: 0.022, round: 0.03, tint: CRUST, vary: 0.4, streak: 0, rx, rz });
      for (const [y, n, half, k] of [[0.15, 4, 0.37, 1], [0.41, 3, 0.3, 1], [0.65, 3, 0.27, 0.94], [h - 0.15, 2, 0.17, 0.86]]) for (let i = 0; i < n; i++) {
        plate((i / (n - 1) - 0.5) * 2 * half * l + rng.range(-0.06, 0.06), y + rng.range(-0.02, 0.02), rng.range(-0.07, 0.07), rng.range(0.9, 1.15) * k, rng.range(0.24, 0.3), rng.range(0.8, 1) * d * k, rng.range(-0.5, 0.5), rng.range(-0.1, 0.1), rng.range(-0.13, 0.13));
      }
      // Two stand on edge against the pile.
      plate(l * 0.2, 0.42, d * 0.46, 0.86, 0.16, 0.8, 0.14, 1.16, 0.1); plate(-l * 0.28, 0.36, -d * 0.46, 0.8, 0.15, 0.72, -0.2, -1.12, -0.12);
      fringe(l, d, 22, 'basaltFloor', f.rock, CRUST);
    },
  };

  /** Cast plates with lifting eyes, kept apart by slats. */
  function plates(l, h, d) {
    const n = 5, step = (h - 0.165) / n;
    for (let i = 0; i < n; i++) {
      const y = 0.165 + step * (i + 0.5) + 0.02, w = l - rng.range(0.02, 0.16), b = d - rng.range(0.02, 0.1), x = rng.range(-0.03, 0.03);
      f.box('blackIron', w, step - 0.045, b, x, y, rng.range(-0.02, 0.02), { c: 0.018, tint: i % 2 ? RUST : IRON, vary: 0.4, ry: rng.range(-0.012, 0.012) });
      if (i) for (const u of [-0.34, 0.34]) f.box('charredWood', 0.09, 0.04, d - 0.04, u * l, y - step / 2, 0, { c: 0.006, grime: 0 });
      for (const s of [-1, 1]) for (const u of [-0.24, 0.24]) kit.add('blackIron', new THREE.TorusGeometry(0.045, 0.014, 5, 10), M(x + u * l, y, s * (b / 2 + 0.012), rng.range(-0.5, 0.5)), { tint: RUST });
    }
    for (const u of [-0.3, 0.3]) f.boltRing(v3(u * l, h - 0.004, 0), v3(0, 1, 0), 0.2, 4, 0.03);
    f.chain(v3(-l * 0.1, h + 0.02, -d / 2 + 0.06), v3(-l * 0.06, h + 0.02, d / 2 - 0.02), 1); f.chain(v3(-l * 0.06, h, d / 2 + 0.03), v3(-l * 0.02, 0.5, d / 2 + 0.05), 1);
  }
  /** Round bar nested between iron stakes, ends drawn out unevenly. */
  function billets(l, h, d) {
    const r = Math.min(0.103, (h - 0.165) / 9.95), across = Math.floor((d - 0.12) / (r * 2)), g = lathe([[0, 0], [r - 0.008, 0], [r, 0.01], [r, 0.99], [r - 0.008, 1], [0, 1]], 11);
    for (let y = 0.165 + r, row = 0; y < h - r * 0.9; y += r * 1.74, row++) for (let i = 0; i < across - (row % 2); i++) {
      const len = l - rng.range(0.04, 0.3), x = rng.range(-0.5, 0.5) * (l - len);
      kit.add('blackIron', g, M(x + len / 2, y, (i - (across - (row % 2) - 1) / 2) * r * 2, 0, rng() * 6, Math.PI / 2, 1, len, 1), { tint: rng() < 0.3 ? RUST : IRON, vary: 0.45, grime: 0.5 });
    }
    for (const x of [-0.3, 0.3]) {
      for (const s of [-1, 1]) f.box('blackIron', 0.09, h - 0.02, 0.05, x * l, h / 2, s * (d / 2 - 0.02), { tint: OCHRE, c: 0.01 });
      kit.add('blackIron', tube(bendPath([v3(x * l, h - 0.1, -d / 2 - 0.02), v3(x * l, h + 0.012, -d / 2 + 0.06), v3(x * l, h + 0.012, d / 2 - 0.06), v3(x * l, h - 0.1, d / 2 + 0.02)], 0.05, 3), 0.013, 5), null, { tint: RUST });
    }
  }

  /** Shell, end caps and bands of the three sorts of pressure vessel; `e` is how far the heads bulge. */
  const COATS = { copper: { mat: 'verdigrisCopper', e: 0.36 }, iron: { mat: 'blackIron', tint: RUST, e: 0.2 }, boiler: { mat: 'paintedSteel', tint: RED, e: 0.07 } };

  const build = {
    wall(p) {
      const { l, h, d } = p, rows = [[0.55, 0.275], [0.48, 0.79]];
      rows.forEach(([bh, y], r) => {
        for (let x = -l / 2, i = 0; x < l / 2 - 0.05; i++) {
          const w = Math.min(rng.range(0.7, 1.15) * (r && i === 0 ? 0.6 : 1), l / 2 - x), rest = l / 2 - x - w, bw = rest < 0.35 ? w + rest : w;
          f.stone(bw - 0.015, bh, d - rng.range(0, 0.08), x + bw / 2, y + (r ? rng.range(-0.02, 0.015) : 0), rng.range(-0.015, 0.015), r ? rng.range(-0.03, 0.03) : 0, { amp: 0.03, chip: r ? 0.9 : 0.4, seam: (x > -l / 2 && x + bw < l / 2 - 0.05 ? 'x' : '') + (r ? '' : 't') });
          if (r) {
            f.chips(x + bw / 2, 0, 0.35, 5, h - 0.02, 0.03);
            // Iron cramp set across the joint.
            if (rest > 0.35 && rng() < 0.6) f.box('blackIron', 0.3, 0.02, 0.05, x + bw, h - 0.012, rng.range(-0.15, 0.15), { tint: RUST });
          }
          x += bw;
        }
      });
      // A bent tie bar still holds the two courses together.
      const z = d / 2 + 0.01;
      kit.add('blackIron', tube(bendPath([v3(l * 0.2, 0.1, z), v3(l * 0.21, 0.6, z + 0.015), v3(l * 0.19, h, z - 0.06), v3(l * 0.24, h + 0.12, z - 0.2)], 0.1), 0.014, 6), null, { tint: RUST });
      f.skirt(l, d, 16);
    },
    /** A chest-high heap. `load` says what fell: dressed stone, the brick lining of a furnace, or cakes of cold slag. */
    rubble(p) {
      const { l, d } = p;
      heaps[p.load](p);
      kit.add('rubble', lathe([[1.16, -0.02], [1, 0.03], [0.8, 0.075], [0, 0.1]], 22, { wobble: 0.3, seed: p.x }), M(0, 0, 0, 0, 0, 0, l * 0.53, 1, d * 0.6), { tint: { wall: [0.62, 0.6, 0.58], brick: [0.62, 0.42, 0.33], slag: [0.34, 0.33, 0.34] }[p.load], shadow: false });
      f.skirt(l, d, 20);
    },
    mould(p) {
      const { l, h, d } = p, tint = rng.pick([TEAL, RUST, PALE]);
      for (const x of [-l * 0.32, l * 0.32]) f.box('charredWood', 0.16, 0.13, d - 0.04, x, 0.065, 0);
      flask(l, 0.44, d, 0.13, tint); flask(l, 0.45, d, 0.58, tint);
      lid(l, d, h, rng() < 0.4);
      f.chips(0, 0, l * 0.62, 16, p.y || 0 ? 0.004 : 0, 0.028);
    },
    ingots(p) {
      const { l, h, d, load } = p;
      for (const x of [-0.38, 0, 0.38]) f.box('charredWood', 0.14, 0.12, d, x * l, 0.06, 0);
      for (const z of [-0.36, 0, 0.36]) f.box('charredWood', l, 0.045, 0.18, 0, 0.142, z * d);
      if (load === 'plates') return plates(l, h, d);
      if (load === 'billets') return billets(l, h, d);
      const mat = 'verdigrisCopper';
      const rows = 5, rh = (h - 0.165) / rows;
      const bar = (len) => extrude([[-0.105, -rh / 2], [0.105, -rh / 2], [0.112, -rh / 2 + 0.012], [0.084, rh / 2 - 0.012], [0.074, rh / 2 - 0.002], [-0.074, rh / 2 - 0.002], [-0.084, rh / 2 - 0.012], [-0.112, -rh / 2 + 0.012]], len);
      for (let r = 0; r < rows; r++) {
        const cross = r % 2, span = cross ? l : d, len = (cross ? d : l) / (cross ? 1 : 2) - 0.03, n = Math.floor((span - 0.02) / 0.235), g = bar(len);
        for (let i = 0; i < n; i++) for (const s of cross ? [0] : [-1, 1]) {
          if (r === rows - 1 && rng() < 0.12) continue;
          const u = (i - (n - 1) / 2) * (span / n), j = rng.range(-0.015, 0.015), y = 0.165 + rh * (r + 0.5);
          if (cross) kit.add(mat, g, M(u, y, j, rng.range(-0.03, 0.03)), { vary: 0.4 });
          else kit.add(mat, g, M(s * (l / 4) + j, y, u, Math.PI / 2 + rng.range(-0.03, 0.03)), { vary: 0.4 });
        }
      }
      for (const x of [-0.27, 0.27]) {
        // Steel strapping.
        const g = chamferBox(0.045, 0.006, d + 0.015, 0.002);
        kit.add('blackIron', g, M(x * l, h + 0.002, 0));
        for (const s of [-1, 1]) f.box('blackIron', 0.045, h - 0.12, 0.006, x * l, h / 2 + 0.06, s * (d / 2 + 0.006), { c: 0.002 });
      }
      const g = bar(l / 2);
      kit.add(mat, g, M(l * 0.33, rh / 2, d * 0.5 + 0.17, 1.2), { vary: 0.4 });
    },
    conveyor(p) {
      const { l, h, d } = p, z = d / 2 - 0.05;
      for (const s of [-1, 1]) {
        kit.add('paintedSteel', cBeam(l, 0.26, 0.08, 0.016), M(0, h - 0.13, s * (d / 2), Math.PI / 2 * -s), { tint: TEAL });
        f.box('rivetPlate', l - 0.1, 0.56, 0.02, 0, 0.45, s * (z - 0.05), {});
        f.rivets(v3(-l / 2 + 0.15, 0.68, s * (z - 0.038)), v3(l / 2 - 0.15, 0.68, s * (z - 0.038)), Math.round(l / 0.22), v3(0, 0, s), 0.018);
        for (let i = 0; i <= 4; i++) {
          const x = (i / 4 - 0.5) * (l - 0.2);
          f.box('blackIron', 0.1, h - 0.24, 0.08, x, (h - 0.24) / 2, s * z);
          f.box('blackIron', 0.22, 0.03, 0.16, x, 0.015, s * (z - 0.04));
          f.rivets(v3(x - 0.075, 0.03, s * (z + 0.01)), v3(x + 0.075, 0.03, s * (z + 0.01)), 2, v3(0, 1, 0), 0.02);
        }
      }
      const n = Math.floor((l - 0.3) / 0.19), g = drum(0.07, d - 0.18, 24, 0.01);
      for (let i = 0; i < n; i++) {
        if (rng() < 0.08) continue;
        const x = (i - (n - 1) / 2) * 0.19;
        kit.add('blackIron', g, M(x, h - 0.09, 0, 0, Math.PI / 2), { tint: IRON, vary: 0.3, grime: 0 });
        for (const s of [-1, 1]) kit.inst('bolt0.02', () => drum(0.02, 0.03, 6), 'blackIron', M(x, h - 0.09, s * (d / 2 + 0.01), 0, Math.PI / 2));
      }
      // Drive housing at one end.
      f.box('paintedSteel', 0.62, 0.62, 0.2, l / 2 - 0.42, 0.42, z - 0.02, { tint: OCHRE, c: 0.03 });
      kit.add('blackIron', drum(0.17, 0.08, 18), M(l / 2 - 0.42, 0.44, d / 2 + 0.03, 0, Math.PI / 2));
      f.boltRing(v3(l / 2 - 0.42, 0.44, d / 2 + 0.07), v3(0, 0, 1), 0.12, 6, 0.018);
      f.chips(0, 0, l * 0.5, 22, 0, 0.03, 'blackIron');
    },
    launder(p) {
      const { l, h, d } = p;
      for (let x = -l / 2, i = 0; x < l / 2 - 0.05; i++) {
        const w = Math.min(rng.range(0.65, 1), l / 2 - x), bw = l / 2 - x - w < 0.3 ? l / 2 - x : w;
        f.stone(bw - 0.012, 0.56, d - 0.06, x + bw / 2, 0.28, 0, 0, { chip: 0.5, seam: x > -l / 2 && x + bw < l / 2 - 0.05 ? 'xt' : 't' });
        x += bw;
      }
      const w = d / 2 - 0.03, prof = [[-w, 0], [w, 0], [w, 0.48], [w - 0.05, 0.485], [w - 0.17, 0.16], [-w + 0.17, 0.16], [-w + 0.05, 0.485], [-w, 0.48]];
      kit.add('blackIron', extrude(prof, l), M(0, h - 0.485, 0, Math.PI / 2), { tint: SOOT });
      const n = Math.round(l / 0.7);
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
        const x = (i / n - 0.5) * (l - 0.1);
        f.box('blackIron', 0.06, 0.46, 0.05, x, h - 0.25, s * (d / 2 - 0.015), { c: 0.01 });
        f.rivets(v3(x, h - 0.42, s * (d / 2 + 0.01)), v3(x, h - 0.08, s * (d / 2 + 0.01)), 3, v3(0, 0, s), 0.016);
      }
      // Slag that froze in the channel, still hot underneath.
      kit.add('moltenSlag', chamferBox(l - 0.05, 0.03, d - 0.42, 0.01), M(0, h - 0.3, 0), { grime: 0, streak: 0, vary: 0, shadow: false });
      for (let i = 0; i < l * 7; i++) {
        kit.add('rubble', f.rock(), M(rng.range(-0.49, 0.49) * l, h - 0.285, rng.range(-0.24, 0.24) * d, rng() * 6, 0, 0, rng.range(0.1, 0.19), 0.06, rng.range(0.08, 0.16)), { tint: SOOT, shadow: false });
      }
      f.skirt(l, d, 14);
    },
    bulkhead(p) {
      const { l, h, d } = p;
      f.box('rivetPlate', l, h - 0.06, 0.05, 0, h / 2, 0, { tint: IRON });
      f.box('blackIron', l, 0.08, 0.14, 0, h - 0.04, 0);
      f.box('blackIron', l, 0.05, d, 0, 0.025, 0);
      const n = Math.round(l / 0.7);
      for (let i = 0; i <= n; i++) {
        const x = (i / n - 0.5) * (l - 0.1);
        for (const s of [-1, 1]) {
          const tri = extrude([[0.025, 0.05], [d / 2, 0.05], [d / 2, 0.1], [0.06, h - 0.1], [0.025, h - 0.1]], 0.025);
          kit.add('blackIron', tri, M(x, 0, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2));
        }
        if (i < n) for (const s of [-1, 1]) f.rivets(v3(x + 0.12, h - 0.14, s * 0.025), v3(x + (l - 0.1) / n - 0.12, h - 0.14, s * 0.025), 4, v3(0, 0, s), 0.02);
      }
      f.box('paintedSteel', l * 0.32, 0.22, 0.012, l * 0.16, h * 0.6, 0.032, { tint: OCHRE, c: 0.004 });
    },
    stack(p) {
      const { l, h, d } = p, y1 = 1.2;
      for (const x of [-l * 0.32, l * 0.32]) f.box('charredWood', 0.18, 0.13, d - 0.04, x, 0.065, 0);
      flask(l, 0.52, d, 0.13, RUST); flask(l, 0.52, d, 0.66, RUST);
      for (const x of [-l * 0.3, l * 0.3]) f.box('charredWood', 0.14, 0.1, d - 0.1, x, y1 + 0.03, 0);
      kit.in(M(0.03, 0, 0, 0.05), () => {
        flask(l - 0.12, 0.54, d - 0.1, y1 + 0.08, TEAL); flask(l - 0.12, 0.54, d - 0.1, y1 + 0.63, TEAL);
        lid(l - 0.12, d - 0.1, h + 0.01, false);
      });
      f.chain(v3(-l * 0.18, h + 0.02, d / 2 - 0.02), v3(-l * 0.18, 0.75, d / 2 + 0.03), 0.9);
      f.chain(v3(-l * 0.18, h + 0.03, d / 2 - 0.04), v3(-l * 0.12, h + 0.03, -d / 2 + 0.05), 0.9);
      f.chips(0, 0, l * 0.65, 18, 0, 0.03);
    },
    tank(p) {
      const { l, h, d } = p, r = d / 2 - 0.05, cy = h - r - 0.06, { mat, tint, e } = COATS[p.coat], copper = p.coat === 'copper';
      for (let x = -l / 2; x < l / 2 - 0.1; x += l / 4) f.stone(l / 4 - 0.015, 0.5, d, x + l / 8, 0.25, 0, 0, { chip: 0.6 });
      const len = l - 0.1;
      kit.in(M(0, cy, 0, 0, 0, Math.PI / 2), () => {
        const half = len / 2;
        const head = Array.from({ length: 9 }, (_, i) => [r * Math.sin((i / 8) * Math.PI / 2), half - e + e * Math.cos((i / 8) * Math.PI / 2)]);
        const prof = [...head.map(([x, y]) => [x, -y]), ...head.slice().reverse()];
        kit.add(mat, lathe(prof, 56), null, { tint, streak: 0.9 });
        // Lapped straps with rivets both sides.
        for (const y of copper ? [-half + e + 0.1, -half * 0.33, half * 0.33, half - e - 0.1] : [-half + e + 0.1, 0, half - e - 0.1]) {
          kit.add(copper ? mat : 'blackIron', lathe([[r, y - 0.09], [r + 0.014, y - 0.082], [r + 0.014, y + 0.082], [r, y + 0.09]], 56), null, { tint: [0.85, 0.85, 0.85] });
          for (let i = 0; i < 40; i++) {
            const a = (i / 40) * 6.283, n = v3(Math.cos(a), 0, Math.sin(a));
            for (const s of [-0.055, 0.055]) f.rivets(n.clone().multiplyScalar(r + 0.013).setY(y + s), v3(), 1, n, 0.018, copper ? mat : 'blackIron');
          }
        }
      });
      for (const x of [-l * 0.3, l * 0.3]) {
        const n = 12, pts = [[-d / 2 + 0.04, 0], [d / 2 - 0.04, 0]];
        for (let i = 0; i <= n; i++) { const a = -0.25 - (i / n) * (Math.PI - 0.5); pts.push([Math.cos(a) * (r + 0.015), cy - 0.5 + Math.sin(a) * (r + 0.015)]); }
        kit.add('blackIron', extrude(pts, 0.2), M(x, 0.5, 0, Math.PI / 2));
        f.box('blackIron', 0.34, 0.04, d - 0.05, x, 0.52, 0);
      }
      const keel = tankKeel(p);
      if (keel) f.box('blackIron', keel.half * 2, keel.y1 - keel.y0, 0.03, 0, (keel.y0 + keel.y1) / 2, keel.z, { c: 0.006, still: true });
      // Pipework fills the gap below the belly.
      for (const z of [-0.45, 0, 0.45]) f.pipe([v3(-l / 2 + 0.3, 0.66, z), v3(l / 2 - 0.3, 0.66, z)], 0.075, { joint: 1.4, tint: [0.9, 0.8, 0.7] });
      if (p.coat === 'boiler') {
        // Fire door and sight glass in each flat end, a stay bar across it, and a row of tappings along the side.
        for (const s of [-1, 1]) kit.in(M(s * (l / 2 - 0.05), 0, 0, (s * Math.PI) / 2), () => {
          kit.add('blackIron', drum(0.4, 0.07, 26, 0.02), M(0, cy - 0.16, 0.02, 0, Math.PI / 2)); f.boltRing(v3(0, cy - 0.16, 0.055), v3(0, 0, 1), 0.33, 10, 0.022);
          f.box('blackIron', 0.96, 0.08, 0.05, 0, cy - 0.16, 0.07, { c: 0.012, tint: RUST }); kit.add('brass', drum(0.07, 0.06, 14), M(0, cy + 0.46, 0.02, 0, Math.PI / 2));
        });
        for (const x of [-0.3, -0.1, 0.1, 0.3]) kit.add('brass', lathe([[0.07, -0.02], [0.07, 0.02], [0.035, 0.03], [0.035, 0.1], [0.05, 0.11], [0.05, 0.13], [0, 0.135]], 12), M(x * l, cy + 0.2, r - 0.02, 0, Math.PI / 2 - 0.24));
        f.box('rivetPlate', l * 0.5, 0.26, 0.02, 0, cy - 0.16, r + 0.008, { tint: OCHRE, c: 0.005 });
      } else if (p.coat === 'iron') {
        // Ladder up the side, and a gauge where the drop pipe meets the shell.
        kit.in(M(l * 0.18, 0, 0), () => f.ladder(0, 0.1, cy + 0.5, r - 0.06, v3(0, 0, 1)));
        f.pipe([v3(-l * 0.26, cy, d / 2 - 0.12), v3(-l * 0.26, cy, d / 2 + 0.02), v3(-l * 0.26, 0.3, d / 2 + 0.02)], 0.075, { joint: 1, mat: 'blackIron' });
        f.gauge(v3(-l * 0.08, cy + 0.25, r - 0.02), v3(0, 0.3, 1).normalize());
      } else {
        f.pipe([v3(l * 0.12, cy, d / 2 - 0.12), v3(l * 0.12, cy, d / 2 + 0.02), v3(l * 0.12, 0.72, d / 2 + 0.02), v3(l * 0.4, 0.72, d / 2 + 0.02)], 0.055, { joint: 1, mat: 'brass' });
        f.valve(v3(-l * 0.1, cy, r + 0.05), v3(0, 0, 1), 0.7);
        f.gauge(v3(-l * 0.24, cy + 0.25, r - 0.02), v3(0, 0.3, 1).normalize());
      }
      kit.add(mat, lathe([[0.34, 0], [0.34, 0.03], [0.24, 0.035], [0.24, 0.06], [0, 0.075]], 22), M(0, h - 0.075, 0), { tint });
      f.boltRing(v3(0, h - 0.045, 0), v3(0, 1, 0), 0.29, 12, 0.02);
      f.skirt(l, d, 12);
    },
    pier(p) {
      const { l, h, d } = p, rows = Math.round(h / 0.52), bh = h / rows;
      for (let r = 0; r < rows; r++) {
        const top = r === rows - 1, n = r % 2 ? 2 : 3;
        for (let i = 0; i < n; i++) f.stone(l / n - 0.015, bh, d - rng.range(0, 0.06) + (r ? 0 : 0.05), (i + 0.5 - n / 2) * (l / n), bh * (r + 0.5), rng.range(-0.02, 0.02), top ? rng.range(-0.04, 0.04) : 0, { chip: top ? 1 : 0.55, seam: (i && i < n - 1 ? 'x' : '') + (top ? '' : 't') });
      }
      // Broken crown: loose stones and torn tie rods above the solid part.
      f.stone(l * 0.34, 0.4, d * 0.7, -l * 0.27, h + 0.18, 0, 0.1, { chip: 1 });
      f.stone(l * 0.2, 0.24, d * 0.5, l * 0.12, h + 0.1, 0.1, 0.5, { chip: 1 });
      for (let i = 0; i < 4; i++) kit.add('blackIron', tube(bendPath([v3((i - 1.5) * 0.3, h - 0.1, 0.2), v3((i - 1.5) * 0.32, h + 0.35, 0.22), v3((i - 1.3) * 0.42, h + rng.range(0.5, 0.8), rng.range(-0.2, 0.4))], 0.15), 0.016, 6), null, { tint: RUST });
      for (const y of [bh * 1.5, bh * 3.5]) {
        for (const s of [-1, 1]) {
          // Thick enough to stand proud of the most uneven stone.
          f.box('blackIron', l + 0.1, 0.12, 0.06, 0, y, s * (d / 2 + 0.02), { tint: RUST });
          f.box('blackIron', 0.06, 0.12, d + 0.1, s * (l / 2 + 0.02), y, 0, { tint: RUST });
          f.rivets(v3(-l / 2 + 0.12, y, s * (d / 2 + 0.05)), v3(l / 2 - 0.12, y, s * (d / 2 + 0.05)), 7, v3(0, 0, s));
        }
      }
      f.skirt(l, d, 30);
    },
    winch(p) {
      const { l, h, d } = p;
      f.box('blackIron', l, 0.16, d, 0, 0.08, 0, { c: 0.02 });
      for (const s of [-1, 1]) {
        const x = s * (l / 2 - 0.14);
        const side = extrude([[-d / 2 + 0.05, 0.16], [d / 2 - 0.05, 0.16], [d / 2 - 0.12, 1.5], [0.35, h - 0.03], [-0.35, h - 0.03], [-d / 2 + 0.12, 1.5]], 0.07);
        kit.add('paintedSteel', side, M(x, 0, 0, Math.PI / 2), { tint: OCHRE });
        kit.add('brass', lathe([[0.24, 0], [0.24, 0.03], [0.16, 0.05], [0.16, 0.09], [0, 0.1]], 18), M(x + s * 0.03, 1.15, 0, 0, 0, -s * Math.PI / 2));
        f.boltRing(v3(x + s * 0.06, 1.15, 0), v3(s, 0, 0), 0.2, 8, 0.02);
        f.rivets(v3(x + s * 0.035, 0.3, -d / 2 + 0.16), v3(x + s * 0.035, 0.3, d / 2 - 0.16), 8, v3(s, 0, 0));
      }
      // Drum wound with cable.
      const prof = [[0.74, -0.86], [0.74, -0.8]];
      for (let i = 0; i <= 26; i++) prof.push([0.585 + (i % 2) * 0.035, -0.78 + (i / 26) * 1.56]);
      prof.push([0.74, 0.8], [0.74, 0.86]);
      kit.add('blackIron', lathe(prof, 30), M(0, 1.15, 0, 0, 0, Math.PI / 2), { tint: IRON });
      f.box('rivetPlate', l - 0.36, 0.9, 0.05, 0, h - 0.5, -d / 2 + 0.32, { rx: 0.25 });
      f.box('paintedSteel', l - 0.3, 0.07, 0.76, 0, h - 0.04, 0, { tint: OCHRE });
      f.box('rivetPlate', l - 0.36, 0.55, 0.05, 0, 0.42, d / 2 - 0.12, {});
      kit.add('blackIron', tube([v3(-0.3, h - 0.02, 0.5), v3(-0.38, h - 0.45, 0.92)], 0.02, 8), null);
      f.gauge(v3(0.4, h - 0.32, 0.45), v3(0, 0.4, 1).normalize(), 0.09);
    },
    /** Cable drum tipped onto its flange: timber cheeks, iron tyre, half its rope still wound on. */
    reel(p) {
      const R = p.l / 2, h = p.h, n = 8, bw = (R * 2) / n;
      for (const [y, gap] of [[0.055, -1], [h - 0.055, rng.int(0, n - 1)]]) {
        for (let i = 0; i < n; i++) {
          const z = (i + 0.5) * bw - R, half = Math.sqrt(Math.max(0.05, (R - 0.04) ** 2 - z * z));
          // One top board has snapped off short.
          const cut = i === gap ? rng.range(0.5, 0.9) * half : 0;
          f.box('charredWood', half * 2 - cut, 0.075, bw - 0.014, -cut / 2, y + rng.range(-0.006, 0.006), z, { c: 0.01, vary: 0.4 });
        }
        kit.add('blackIron', lathe([[R - 0.035, y - 0.05], [R - 0.008, y - 0.055], [R, y - 0.045], [R, y + 0.045], [R - 0.008, y + 0.055], [R - 0.035, y + 0.05]], 44), null, { tint: RUST });
        f.boltRing(v3(0, y + 0.036, 0), v3(0, 1, 0), R * 0.66, 10, 0.026);
      }
      const prof = [], turns = 9, y0 = 0.1, y1 = h - 0.1;
      for (let i = 0; i <= turns * 3; i++) {
        const t = i / (turns * 3), fill = ropeFill(p, t);
        prof.push([R * fill + 0.034 * Math.abs(Math.sin(t * turns * Math.PI)), y0 + (y1 - y0) * t]);
      }
      kit.add('blackIron', lathe(prof, 30, { wobble: 0.03, seed: p.x }), null, { tint: SOOT });
      kit.add('blackIron', lathe([[0.34, h - 0.02], [0.33, h + 0.02], [0.2, h + 0.025], [0.17, h + 0.06], [0.11, h + 0.06], [0.1, h - 0.06]], 24));
      f.boltRing(v3(0, h + 0.02, 0), v3(0, 1, 0), 0.27, 6, 0.028);
      // The free end springs over the cheek and runs off across the floor.
      const e = [v3(R * 0.5, h * 0.55, R * 0.66), v3(R * 0.86, h * 0.62, R * 0.72), v3(R * 1.08, h * 0.3, R * 0.5), v3(R * 1.22, 0.03, R * 0.1), v3(R * 1.3, 0.025, -R * 0.5), v3(R * 1.02, 0.025, -R * 0.95)];
      kit.add('blackIron', tube(new THREE.CatmullRomCurve3(e).getPoints(26), 0.022, 7), null, { tint: IRON });
      f.chips(0, 0, R * 1.3, 14, 0, 0.028);
    },
    /** Slag tram off its rails: a tilted hopper on a wheeled frame, its load spilt down the low side. */
    cart(p) {
      const { l, h, d } = p, tint = { coke: RUST, ore: OCHRE, slag: TEAL }[p.load];
      kit.in(M(0, 0.02, 0, 0, 0.085, 0.03), () => {
        for (const s of [-1, 1]) {
          f.box('blackIron', l - 0.1, 0.16, 0.08, 0, 0.34, s * 0.36, { c: 0.014 });
          for (const x of [-0.78, 0.78]) {
            kit.add('blackIron', lathe([[0.1, -0.055], [0.1, -0.02], [0.2, -0.015], [0.235, -0.045], [0.24, 0.025], [0.29, 0.03], [0.285, 0.06], [0.06, 0.06]], 30), M(x, 0.27, s * 0.46, 0, (-s * Math.PI) / 2), { tint: IRON });
            f.box('blackIron', 0.24, 0.2, 0.09, x, 0.31, s * 0.55, { c: 0.02 });
          }
          f.box('blackIron', 0.1, 0.2, d - 0.35, s * (l / 2 - 0.06), 0.36, 0, { c: 0.02 });
          kit.add('blackIron', lathe([[0.1, -0.015], [0.1, 0.01], [0.085, 0.025], [0, 0.025]], 24), M(s * (l / 2 - 0.01), 0.36, 0, 0, 0, (-s * Math.PI) / 2));
          // Rocker horn that the hopper tips on.
          kit.in(M(s * (l / 2 - 0.16), 0, 0, (s * Math.PI) / 2), () => horn(p.x + s));
        }
        for (const x of [-0.78, 0.78]) kit.add('blackIron', drum(0.045, d - 0.3, 10), M(x, 0.27, 0, 0, Math.PI / 2));
        // Brackets from the frame out to the lips, halfway along.
        const web = extrude([[0.3, 0.3], [0.43, 0.3], [d / 2 - 0.05, h - 0.24], [0.24, 0.48]], 0.04);
        for (const s of [-1, 1]) kit.add('blackIron', web, M(0, 0, 0, (s * Math.PI) / 2), { still: true });
        // Hopper: a V-section trough with rolled lips.
        const w = d / 2 - 0.02, top = h - 0.04, L = l - 0.44;
        const sec = [[-0.2, 0.44], [0.2, 0.44], [w - 0.04, top - 0.16], [w, top - 0.03], [w - 0.015, top], [w - 0.06, top - 0.01], [w - 0.09, top - 0.15], [0.17, 0.5], [-0.17, 0.5], [-w + 0.09, top - 0.15], [-w + 0.06, top - 0.01], [-w + 0.015, top], [-w, top - 0.03], [-w + 0.04, top - 0.16]];
        kit.add('paintedSteel', extrude(sec, L), M(0, 0, 0, Math.PI / 2), { tint });
        for (const s of [-1, 1]) {
          kit.add('paintedSteel', extrude([[-0.2, 0.44], [0.2, 0.44], [w - 0.04, top - 0.16], [w - 0.02, top - 0.02], [-w + 0.02, top - 0.02], [-w + 0.04, top - 0.16]], 0.035), M(s * (L / 2), 0, 0, Math.PI / 2), { tint });
          for (const x of [-0.62, 0, 0.62]) {
            kit.add('blackIron', chamferBox(0.06, 0.03, Math.hypot(w - 0.24, top - 0.6), 0.008), along(v3(x, 0.46, s * 0.23), v3(x, top - 0.16, s * (w - 0.015))));
            f.rivets(v3(x + 0.09, 0.56, s * 0.3), v3(x + 0.09, top - 0.24, s * (w - 0.07)), 4, v3(0, -0.4, s).normalize(), 0.018);
          }
        }
        // The load: a heaped bed that meets the walls all round, with its coarser lumps bedded in it.
        const X = L / 2 - 0.025, Z = w - 0.085, mound = (x, z) => 0.15 * (1 - Math.abs(x / X) ** 3) * (1 - Math.abs(z / Z) ** 2.5) + 0.05 * (noise3(x * 4 + p.x, 1, z * 4) - 0.5);
        const bed = new THREE.PlaneGeometry(X * 2, Z * 2, 16, 7).rotateX(-Math.PI / 2), q = bed.attributes.position;
        for (let i = 0; i < q.count; i++) q.setY(i, mound(q.getX(i), q.getZ(i)));
        kit.add('rubble', crease(bed, 0.4), M(0, top - 0.16, 0), { tint: ORE[p.load], grime: 0, shadow: false });
        for (let i = 0; i < 40; i++) {
          const k = rng.range(0.07, 0.17), x = rng.range(-1, 1) * (X - k * 1.35), z = rng.range(-1, 1) * (Z - k * 1.2), hot = p.load === 'slag' && i % 9 === 4;
          kit.add(hot ? 'moltenSlag' : 'rubble', f.rock(), M(x, top - 0.16 + mound(x, z) + k * 0.16, z, rng() * 6, rng() * 3, 0, k), { tint: hot ? undefined : ORE[p.load], grime: 0, vary: 0.45, shadow: false });
        }
      });
      f.chain(v3(l / 2 - 0.02, 0.36, 0.08), v3(l / 2 + 0.16, 0.05, 0.2), 0.9);
      // What ran over the low side lies clear of the wheels, in a drift between the axle boxes and a scatter beyond.
      for (let i = 0; i < 24; i++) {
        const mid = i < 13, k = rng.range(0.06, mid ? 0.16 : 0.12), x = mid ? rng.range(-0.34, 0.34) : rng.range(-0.48, 0.48) * l, z = mid ? rng.range(0.42, 0.8) : d / 2 + 0.06 + k * 1.3 + rng() * 0.34;
        kit.add('rubble', f.rock(), M(x, mid ? Math.max(0, 0.16 - Math.abs(z - 0.56) * 0.6) * rng() + k * 0.3 : k * 0.3, z, rng() * 6, rng() * 3, 0, k), { tint: ORE[p.load], vary: 0.4, shadow: k > 0.12 });
      }
      f.chips(0, 0.3, l * 0.6, 22, 0, 0.032);
    },
    /** Fallen roof steel: girders heaped across each other with torn plate caught between them. */
    wreck(p) {
      const { l, h, d } = p, k = h / 3, q = d / 2 - 0.13;
      const girder = (x0, x1, y, z0, z1, roll, tint) => f.beam(v3(x0, y, z0), v3(x1, y, z1), k - 0.01, 0.24, { roll, tint });
      girder(-l / 2, l / 2 - 0.3, k / 2, -q, -q + 0.06, 0, RUST); girder(-l / 2 + 0.25, l / 2, k / 2, q, q - 0.05, 0);
      girder(-l / 2 + 0.05, l / 2 - 0.05, k * 1.5, q * 0.7, -q * 0.5, 0); girder(-l / 2 + 0.5, l / 2 - 0.12, k * 1.5, -q * 0.9, q * 0.8, 0, RUST);
      girder(-l / 2 + 0.2, l / 2 - 0.45, k * 2.5, -q * 0.3, q * 0.35, 0);
      // The torn end of the top girder, twisted up off the heap.
      f.beam(v3(l / 2 - 0.5, k * 2.5, q * 0.34), v3(l / 2 + 0.02, h + 0.3, q * 0.1), k * 0.8, 0.2, { roll: 0.5, tint: RUST, plate: false });
      for (const s of [-1, 1]) {
        const g = extrude([[-0.62, 0], [0.5, 0], [0.62, 0.5], [0.34, h - 0.16], [0.02, h - 0.3], [-0.4, h - 0.06], [-0.58, 0.55]], 0.02);
        kit.add('rivetPlate', g, M(s * l * 0.2, 0, s * (d / 2 + 0.02), s > 0 ? 0 : Math.PI, -0.13, 0.03), { tint: s > 0 ? RUST : IRON });
        f.strut(v3(-s * l * 0.42, 0.04, s * (d / 2 + 0.02)), v3(-s * l * 0.02, h - 0.1, s * (d / 2 - 0.12)), 0.09, RUST);
      }
      f.strut(v3(-l * 0.3, h - 0.25, 0.1), v3(-l * 0.4, h + 0.5, -0.12), 0.07, RUST);
      f.gusset(v3(-l * 0.12, h * 0.55, d / 2 - 0.02), 0.5, 1, RUST);
      f.chips(0, 0, l * 0.55, 24, 0, 0.034, 'blackIron');
      f.skirt(l, d, 10);
    },
    /** Corner of a fallen party wall: full height at one end, broken down in steps to cover height. */
    ruin(p) {
      const { l, d, h, tall } = p, [[a, top], [b, mid]] = ruinSteps(p), low = h / 2, rows = [];
      for (let y = 0; y < h - 0.01; y += low) rows.push([y, low, l]);
      rows.push([h, mid - h, a + b]);
      const n = Math.round((top - mid) / 0.48), bh = (top - mid) / n;
      for (let i = 0; i < n; i++) rows.push([mid + bh * i, bh, a]);
      rows.forEach(([y, rh, len], r) => {
        const over = r + 1 < rows.length ? rows[r + 1][2] : 0;
        for (let x = 0, i = 0; x < len - 0.05; i++) {
          let w = rng.range(0.62, 1.05) * (r % 2 && i === 0 ? 0.55 : 1);
          if (len - x - w < 0.34) w = len - x;
          // Stones with nothing on top of them took the damage.
          const bare = x + w > over + 0.1;
          f.stone(w - 0.012, rh - 0.01, d - rng.range(0, 0.07), x + w / 2 - l / 2, y + rh / 2, rng.range(-0.02, 0.02), bare ? rng.range(-0.05, 0.05) : 0, { chip: bare ? 1 : 0.4, seam: (x > 0 && x + w < len - 0.05 ? 'x' : '') + (bare ? '' : 't'), rz: bare ? rng.range(-0.03, 0.03) : 0, tint: r === 0 ? [0.8, 0.84, 0.86] : undefined });
          x += w;
        }
      });
      for (let i = 0; i < 3; i++) f.stone(rng.range(0.25, 0.4), rng.range(0.16, 0.26), rng.range(0.25, 0.4), a + b * (i * 0.6) - l / 2, (i ? h : mid) + 0.1, rng.range(-0.15, 0.15), rng() * 3, { chip: 1, rz: rng.range(-0.3, 0.3) });
      // A cut pipe and its wall plate, and tie rods sheared where the wall tore.
      const px = -l / 2 + a * 0.55;
      f.pipe([v3(px, 1.45, -d / 2 - 0.12), v3(px, 1.45, d / 2 + 0.12)], 0.1, { joint: 9 });
      for (const s of [-1, 1]) { f.box('blackIron', 0.42, 0.42, 0.03, px, 1.45, s * (d / 2 + 0.01), { tint: RUST }); f.boltRing(v3(px, 1.45, s * (d / 2 + 0.03)), v3(0, 0, s), 0.17, 6, 0.022); }
      for (const [x, y, u] of [[a, mid + 0.25, 0.5], [a, mid + 0.6, 0.34], [a + b, h + 0.22, 0.42]]) kit.add('blackIron', tube(bendPath([v3(x - l / 2 - 0.2, y, 0.1), v3(x - l / 2 + u * 0.6, y + 0.02, 0.12), v3(x - l / 2 + u, y - rng.range(0.1, 0.3), rng.range(-0.1, 0.25))], 0.12), 0.015, 6), null, { tint: RUST });
      f.skirt(l, d, 34);
      f.rubble(l * 0.2, d * 0.5 + 0.15, 0.5, 9, 0, 0.17);
    },
    /** Blast fan: a snail-shell casing on a cast bed, with its inlet bell, motor and upturned outlet. */
    blower(p) {
      const { l, h, d } = p, w = d * 0.52, { cx, cy } = BLOWER, pts = blowerScroll(p);
      f.box('blackIron', l, 0.2, d, 0, 0.1, 0, { c: 0.025 });
      for (const x of [-0.82, 0.62]) for (const s of [-1, 1]) {
        kit.add('blackIron', extrude([[-0.2, 0.2], [0.2, 0.2], [0.12, 0.72], [-0.12, 0.72]], 0.07), M(x, 0, s * w * 0.42));
        f.boltRing(v3(x, 0.2, s * (d / 2 - 0.13)), v3(0, 1, 0), 0.1, 4, 0.024);
      }

      const tint = PALE;
      kit.add('paintedSteel', f.creased(extrude(pts, w), 0.5), null, { tint, streak: 1.2 });
      // Stiffening rims either side, with rivets following the scroll.
      const rim = pts.map(([x, y]) => [cx + (x - cx) * 1.035, cy + (y - cy) * 1.035]);
      for (const s of [-1, 1]) {
        kit.add('blackIron', f.creased(extrude(rim, 0.04), 0.5), M(0, 0, s * (w / 2)), { tint: RUST });
        for (let i = 3; i < pts.length - 1; i += 2) f.rivets(v3(cx + (pts[i][0] - cx) * 0.95, cy + (pts[i][1] - cy) * 0.95, s * (w / 2 + 0.02)), v3(), 1, v3(0, 0, s), 0.022);
      }
      f.box('blackIron', 0.62, 0.07, w + 0.16, l / 2 - 0.32, h - 0.05, 0, { c: 0.012 });
      f.boltRing(v3(l / 2 - 0.32, h - 0.015, 0), v3(0, 1, 0), 0.27, 8, 0.024);
      kit.in(M(cx, cy, w / 2, 0, Math.PI / 2), () => {
        const o = d / 2 - w / 2;
        kit.add('blackIron', lathe([[0.62, 0], [0.62, 0.035], [0.5, 0.045], [0.45, o * 0.5], [0.5, o - 0.03], [0.55, o - 0.01], [0.55, o], [0.5, o], [0.42, o * 0.6], [0.4, 0.03], [0, 0.02]], 40), null, { tint: IRON });
        f.boltRing(v3(0, 0.035, 0), v3(0, 1, 0), 0.57, 14, 0.022);
        for (let i = 0; i < 7; i++) f.box('blackIron', 0.38, 0.012, 0.13, Math.cos(i * 0.898) * 0.2, 0.09, Math.sin(i * 0.898) * 0.2, { ry: -i * 0.898, rx: 0.5, c: 0.004 });
        kit.add('brass', lathe([[0.11, 0.03], [0.1, 0.15], [0.05, 0.19], [0, 0.195]], 18));
      });
      kit.add('blackIron', lathe([[0, -0.3], [0.3, -0.3], [0.34, -0.26], [0.34, 0.2], [0.24, 0.3], [0, 0.3]], 30), M(cx, cy, -(d / 2 + w / 2) / 2, 0, Math.PI / 2, 0, 1, (d - w) / 1.2, 1), { tint: SOOT });
      f.box('blackIron', 0.62, cy - 0.4, (d - w) / 2 - 0.06, cx, (cy - 0.4) / 2 + 0.18, -(d / 2 + w / 2) / 2 + 0.02, { c: 0.02 });
      f.gauge(v3(-0.72, 0.5, w * 0.42 + 0.05), v3(0, 0.2, 1).normalize(), 0.1);
      f.skirt(l, d, 10);
    },
    pot(p) {
      const { h, l } = p, r = l / 2 - 0.12;
      kit.in(M(0, 0, 0, 0, 0.05, -0.06), () => {
        ladle(r, h - 0.06, false);
      });
      f.rubble(0, 0, l * 0.62, 18, 0, 0.2);
    },
  };

  /** Pouring ladle: lined iron shell with bands, trunnions and a lip. Base at y = 0. */
  function ladle(r, h, hot) {
    const shell = lathe([[0, 0], [r * 0.7, 0.01], [r * 0.82, 0.07], [r * 0.86, 0.16], [r * 0.98, h - 0.14], [r * 1.02, h - 0.125], [r * 1.045, h - 0.1], [r * 1.05, h - 0.06], [r * 1.045, h - 0.025], [r * 1.02, h - 0.005], [r * 0.97, h], [r * 0.92, h - 0.006], [r * 0.89, h - 0.03], [r * 0.87, h - 0.07], [r * 0.8, h * 0.72]], 60, { wobble: 0.02 }), q = shell.attributes.position;
    // The rim is drawn out into a pouring lip at +Z.
    for (let i = 0; i < q.count; i++) {
      const x = q.getX(i), y = q.getY(i), z = q.getZ(i), k = Math.exp(-(((Math.atan2(z, x) - Math.PI / 2) / 0.2) ** 2)) * Math.max(0, (y / h - 0.72) / 0.28) ** 1.5;
      if (z > 0) q.setXYZ(i, x * (1 - k * 0.12), y - k * 0.05 * h, z + k * r * 0.26);
    }
    kit.add('blackIron', f.creased(shell, 0.6), null, { tint: IRON });
    kit.add(hot ? 'moltenSlag' : 'rubble', lathe([[r * 0.85, 0], [0, 0.03]], 26, { wobble: 0.03 }), M(0, h * 0.72, 0), { tint: hot ? undefined : SOOT, grime: 0 });
    for (const t of [0.22, 0.62]) {
      const R = r * (0.86 + 0.12 * ((h * t - 0.16) / (h - 0.28)));
      kit.add('rivetPlate', lathe([[R, h * t - 0.09], [R + 0.035, h * t - 0.08], [R + 0.035, h * t + 0.08], [R, h * t + 0.09]], 60));
      for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283, n = v3(Math.cos(a), 0, Math.sin(a)); f.rivets(n.clone().multiplyScalar(R + 0.034).setY(h * t), v3(), 1, n, 0.026); }
    }
    for (const s of [-1, 1]) {
      kit.add('blackIron', drum(r * 0.13, 0.26, 18, 0.02), M(s * (r + 0.06), h * 0.62, 0, 0, 0, Math.PI / 2));
      f.box('rivetPlate', 0.05, h * 0.3, r * 0.6, s * (r * 0.95 + 0.02), h * 0.62, 0);
    }
  }

  /** Fallen chips and small stones that seat a stone prop on the ground. Visual only, all below knee height. */
  f.skirt = (l, d, n) => {
    for (let i = 0; i < n; i++) {
      const s = rng() < 0.5 ? -1 : 1, onEnd = rng() < 0.3, k = rng.range(0.03, 0.1);
      const x = onEnd ? s * (l / 2 + rng.range(0, 0.25)) : rng.range(-0.5, 0.5) * l, z = onEnd ? rng.range(-0.5, 0.5) * d : s * (d / 2 + rng.range(0, 0.25));
      if (f.grounded(x, z)) kit.add('rubble', f.rock(), M(x, k * 0.3, z, rng() * 6, rng() * 3, 0, k), { vary: 0.4, shadow: k > 0.07 });
    }
    f.chips(0, 0, l * 0.6, n, 0.0, 0.03);
  };

  /** Riveted box column with a masonry foot; snapped ones end in torn plate. */
  function column(c) {
    const { h } = c, w = 0.62, broken = h < 6;
    f.stone(1.3, 0.55, 1.3, 0, 0.275, 0, 0, { chip: 0.8 });
    kit.add('blackIron', chamferBox(1, 0.07, 1, 0.012), M(0, 0.58, 0));
    f.boltRing(v3(0, 0.615, 0), v3(0, 1, 0), 0.6, 4, 0.045);
    const y0 = 0.6, y1 = h, len = y1 - y0, cy = (y0 + y1) / 2;
    for (const s of [-1, 1]) {
      kit.add('rivetPlate', chamferBox(0.03, len, w, 0.006), M(s * w / 2, cy, 0));
      for (const t of [-1, 1]) kit.add('blackIron', chamferBox(0.11, len, 0.025, 0.006), M(s * (w / 2 - 0.05), cy, t * (w / 2 + 0.005)));
      // Lattice lacing between the plates, front and back.
      const step = 0.62;
      for (let y = y0 + 0.5, i = 0; y < y1 - step; y += step, i++) {
        const k = i % 2 ? 1 : -1;
        kit.add('blackIron', chamferBox(0.07, 0.014, Math.hypot(w - 0.12, step), 0.004), along(v3(-k * (w / 2 - 0.06), y, s * (w / 2 + 0.022)), v3(k * (w / 2 - 0.06), y + step, s * (w / 2 + 0.022)), Math.PI / 2));
        for (const t of [-1, 1]) {
          f.rivets(v3(t * (w / 2 - 0.05), y, s * (w / 2 + 0.018)), v3(), 1, v3(0, 0, s));
          f.rivets(v3(s * (w / 2 + 0.015), y, t * 0.24), v3(), 1, v3(s, 0, 0));
        }
      }
      f.box('blackIron', w + 0.16, 0.42, 0.03, 0, y0 + 0.21, s * (w / 2 + 0.03));
      f.rivets(v3(-0.3, y0 + 0.3, s * (w / 2 + 0.045)), v3(0.3, y0 + 0.3, s * (w / 2 + 0.045)), 5, v3(0, 0, s), 0.03);
    }
    if (broken) {
      for (let i = 0; i < 5; i++) kit.add('rivetPlate', extrude([[-0.12, 0], [0.12, 0], [rng.range(-0.05, 0.1), rng.range(0.25, 0.6)]], 0.02), M(rng.range(-0.25, 0.25), h - 0.02, (i % 2 ? 1 : -1) * w / 2, rng.range(-0.2, 0.2), rng.range(-0.7, 0.7)), { tint: RUST });
    } else {
      f.box('blackIron', 1, 0.1, 1, 0, h - 0.05, 0);
      for (const s of [-1, 1]) for (const a of [0, 1]) {
        const g = extrude([[w / 2, 0], [w / 2 + 0.42, 0.7], [w / 2, 0.7]], 0.04);
        kit.add('rivetPlate', g, M(0, h - 0.8, 0, a * Math.PI / 2 + (s > 0 ? 0 : Math.PI)));
      }
    }
    f.chips(0, 0, 1.1, 14, 0, 0.035);
  }

  /** The landmark: a cracked crucible on its plinth, tipped seaward, with slag frozen mid-spill. */
  function crucible(c) {
    const R = c.r, n = 24;
    // Two courses of plinth blocks laid as an octagon.
    for (let r = 0; r < 2; r++) for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * Math.PI / 4, side = 2 * R * Math.tan(Math.PI / 8), k = 2;
      for (let j = 0; j < k; j++) kit.in(M(0, 0, 0, a + Math.PI / 8), () => {
        f.stone(side / k + 0.03, 0.52, 1.1, (j + 0.5 - k / 2) * (side / k), 0.26 + r * 0.53, R - 0.56, 0, { chip: r ? 0.9 : 0.4, seam: r ? 'x' : 'xt' });
      });
    }
    kit.add('basaltFloor', drum(R - 0.3, 0.9, 24, 0.02), M(0, 0.5, 0), { tint: SOOT });
    // The hearth the bowl was fired on, in the shade of the ring beam.
    kit.add('basaltFloor', lathe([[c.hearth - 0.1, 1.02], [c.hearth - 0.1, 1.3]], 16), null, { tint: [0.2, 0.2, 0.2], still: true });
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8, burnt = 0.42 + 0.3 * noise3(i * 1.7, 4, 2), fired = FIRED[(i * 5) % 4];
      kit.add('rubble', chamferBox(2 * c.hearth * Math.tan(Math.PI / 16) - 0.014, 0.325, 0.2, 0.018), M(Math.sin(a) * (c.hearth - 0.1), 1.135, Math.cos(a) * (c.hearth - 0.1), a), { tint: fired.map((t) => t * burnt), still: true });
    }
    // Everything above the plinth turns so the crack (modelled at -Z) opens towards the defended side.
    kit.push(M(0, 0, 0, c.turn));
    // Iron cradle: ring beam, six legs, tie rods.
    kit.add('blackIron', lathe([[2.75, 1.3], [3.15, 1.3], [3.17, 1.32], [3.17, 1.62], [3.15, 1.64], [2.75, 1.64]], 48));
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, d = v3(Math.cos(a), 0, Math.sin(a)); f.rivets(d.clone().multiplyScalar(3.17).setY(1.47), v3(), 1, d, 0.04); }
    for (let i = 0; i < 6; i++) kit.in(M(0, 0, 0, i * Math.PI / 3 + 0.3), () => {
      f.box('blackIron', 0.34, 0.5, 0.34, 0, 1.2, 2.96, { c: 0.03 });
      f.box('rivetPlate', 0.5, 0.05, 0.5, 0, 1.08, 2.96);
      // Flanged ribs follow the belly of the shell; none across the crack.
      if (i !== 2) {
        kit.add('blackIron', extrude([[2.55, 1.64], [3.02, 1.64], [3, 2.6], [2.9, 3.5], [2.66, 3.5], [2.62, 2.5]], 0.07), M(0, 0, 0, -Math.PI / 2));
        for (const [y0, y1, z0, z1] of [[1.64, 2.6, 3.03, 3.01], [2.6, 3.5, 3.01, 2.91]]) {
          kit.add('blackIron', chamferBox(0.3, 0.035, Math.hypot(y1 - y0, z1 - z0), 0.008), along(v3(0, y0, z0), v3(0, y1, z1), Math.PI / 2));
          f.rivets(v3(0.1, y0 + 0.12, z0 + 0.018), v3(0.1, y1 - 0.12, z1 + 0.018), 4, v3(0, 0, 1), 0.026); f.rivets(v3(-0.1, y0 + 0.12, z0 + 0.018), v3(-0.1, y1 - 0.12, z1 + 0.018), 4, v3(0, 0, 1), 0.026);
        }
      }
      f.boltRing(v3(0, 1.11, 2.96), v3(0, 1, 0), 0.3, 4, 0.035);
    });
    kit.in(M(0, c.lift, 0, c.tilt[1], c.tilt[0], c.tilt[2]), () => {
      // Cast shell with real wall thickness; the crack is a missing wedge and both its lips show the full section.
      const arc = Math.PI * 2 - 0.3, lip = -Math.PI / 2;
      // The rim split on one side. Lower down, the escaping melt blew a
      // pocket out of the other lip. The exposed refractory follows both.
      const fracture = (y, side) => {
        const loss = side < 0 ? 0.156 * THREE.MathUtils.smoothstep(y, 3.21, 3.81) : 0.091 * Math.max(0, 1 - Math.abs(y - 2.61) / 0.48);
        return loss + 0.16 * (noise3(y * 1.42, side * 4.1, 1) - 0.5) + 0.08 * (noise3(y * 7.6, side * 4.9, 5) - 0.5);
      };
      const wall = splitShell(c.shell, [[0, 0.22], [1.15, 0.28], [1.74, 0.52], [2.1, 0.98], [2.3, 1.66], [2.4, 2.6], [2.46, 3.58], [2.57, 3.84]], arc, { seg: 48, reach: 0.37, fracture });
      kit.add('blackIron', wall, M(0, 0, 0, 1.42), { tint: [0.9, 0.86, 0.84], streak: 1 });
      for (const side of [-1, 1]) for (let i = 0; i < 11; i++) {
        if ((i === 6 && side > 0) || (i === 3 && side < 0)) continue;
        const y = 1.43 + 0.219 * i + 0.04 * side, q = noise3(y * 3.8, side, 9);
        const theta = side * (0.149 + fracture(y, side)), r = 2.42 + 0.118 * (y - 1.43) + 0.085 * q + (i === 10 ? 0.066 : 0);
        const m = M(r * Math.sin(theta), y, -r * Math.cos(theta), -theta + (q - 0.5) * 0.67, 0.22 - 0.6 * q, side * (q - 0.48) * 0.27, 0.92, 1.84, 1.48);
        kit.add('rubble', q > 0.56 ? split : half, m, { tint: i % 4 ? [0.98, 0.54, 0.28] : [0.52, 0.33, 0.21], still: true, shadow: false });
      }
      // The melt stands back from the lips, lower where it ran out.
      const melt = lathe([[2.44, 2.36], [2.1, 2.42], [1.2, 2.35], [0, 2.42]], 56, { wobble: 0.04 }), mp = melt.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        const r = Math.hypot(mp.getX(i), mp.getZ(i)), off = Math.abs(Math.atan2(mp.getZ(i), mp.getX(i)) - lip), near = Math.max(0, 1 - off / 0.75), R = Math.min(r, 2.44 - 0.42 * Math.min(1, near * 2));
        if (r > 0.01) mp.setXYZ(i, (mp.getX(i) * R) / r, mp.getY(i) - 0.22 * near * (r / 2.44) ** 3, (mp.getZ(i) * R) / r);
      }
      kit.add('moltenSlag', crease(melt, 0.9), null, { grime: 0, streak: 0, vary: 0, shadow: false });
      for (let i = 0; i < 46; i++) { const a = rng() * 6.283, q = Math.sqrt(rng()) * 2; if (q < 1.6 || Math.abs(a - 4.712) > 0.7) kit.add('rubble', f.rock(), M(Math.cos(a) * q, 2.4, Math.sin(a) * q, a, 0, 0, rng.range(0.2, 0.46), 0.09, rng.range(0.18, 0.4)), { tint: SOOT, shadow: false }); }
      // The bands parted with the shell, a little short of the crack.
      for (const [y, r] of c.bands) {
        kit.add('rivetPlate', lathe([[r - 0.08, y - 0.13], [r + 0.03, y - 0.12], [r + 0.03, y + 0.12], [r - 0.08, y + 0.13]], 64, { arc: arc - 0.24 }), M(0, 0, 0, 1.3), { tint: RUST });
        // The straps tore through their last bolt, then peeled away from the hot lining.
        for (const side of [-1, 1]) {
          if (y > 3 && side < 0) {
            const a = 0.31;
            kit.add('rivetPlate', peeledBand(), M(-(r + 0.044) * Math.sin(a), y, -(r + 0.044) * Math.cos(a), a), { tint: RUST, still: true });
            continue;
          }
          const k = noise3(y * 5.3, side, 2), len = 0.33 + 0.23 * k;
          const hole = Array.from({ length: 10 }, (_, i) => [0.185 + 0.057 * Math.cos(-i * 0.6283), 0.042 * Math.sin(-i * 0.6283)]);
          const strap = extrude([[-0.035, -0.12], [0.18, -0.12], [len - 0.04, -0.13], [len - 0.13, -0.04],
            [len, -0.062], [len - 0.09, 0.024], [len + 0.03, 0.11], [0.18, 0.12], [-0.035, 0.12]], 0.056, [hole]);
          const p = strap.attributes.position;
          for (let j = 0; j < p.count; j++) {
            const x = p.getX(j), t = x / len, h = p.getY(j), arc = 0.27 - (x - 0.085 * t ** 3) / r;
            const radius = r + 0.001 + side * p.getZ(j) + t * t * (0.13 + 0.2 * k + h * side * 0.58);
            const buckle = y > 2 && y < 3 ? (side > 0 ? 0.33 : -0.12) : 0;
            p.setXYZ(j, side * radius * Math.sin(arc), y + h + ((k - 0.47) * 0.56 + buckle) * t * t, -radius * Math.cos(arc));
          }
          kit.add('rivetPlate', crease(strap, 0.96), null, { tint: RUST, still: true });
        }
        for (let i = 0; i < 44; i++) { const a = -1.3 + ((i + 0.5) / 44) * (arc - 0.24), d = v3(Math.cos(a), 0, Math.sin(a)); f.rivets(d.clone().multiplyScalar(r + 0.028).setY(y), v3(), 1, d, 0.036); }
      }
      // Hot core behind the crack. It lies against the wall to both sides and falls back into a cleft where the melt ran out.
      const core = (arc, seg, deep) => {
        const g = lathe(subdivide([[0.3, 0.3], [1.1, 0.36], [1.56, 0.66], [1.86, 1.12], [2, 1.7], [2.03, 2.26]], 0.16), seg, { arc, wobble: 0.14, seed: 2 }), q = g.attributes.position;
        for (let i = 0; i < q.count; i++) {
          const x = q.getX(i), y = q.getY(i), z = q.getZ(i), r = Math.hypot(x, z), off = Math.atan2(z, x) - arc / 2 - 0.07 * Math.sin(y * 4.2);
          const k = Math.max(0, 1 - Math.abs(off) / 0.24) ** 0.7 * Math.min(1, y * 0.9) * Math.min(1, (2.5 - y) * 2), R = r - deep * k * (0.6 + 0.8 * noise3(y * 3.1, off * 5, 4));
          q.setXYZ(i, (x * R) / r, y, (z * R) / r);
        }
        return [crease(g, 0.9), M(0, 0, 0, (Math.PI + arc) / 2)];
      };
      const still = { grime: 0, streak: 0, vary: 0, shadow: false };
      kit.add('moltenCore', ...core(1.7, 44, 0.85), still);
      // The melt still burns at the bottom of the cleft, seen only from in front of it.
      kit.add('slagHeart', ...core(0.17, 5, 0.8), still);
      // Drips that froze on their way out, hanging from the ledges of the cleft.
      for (const [off, y, len, r, hot] of [[-0.085, 2.1, 0.5, 0.045, 0], [0.03, 2.18, 0.34, 0.034, 1], [0.1, 1.72, 0.42, 0.04, 0], [-0.04, 1.5, 0.3, 0.03, 1], [0.06, 1.16, 0.26, 0.036, 0], [-0.1, 1.28, 0.36, 0.032, 0]]) {
        const a = lip + off, R = 2.02 + 0.5 * Math.min(1, y / 2.2) * 0.3, at = (t) => v3(Math.cos(a) * (R + 0.05 * t), y - len * t, Math.sin(a) * (R + 0.05 * t));
        kit.add(hot ? 'slagHeart' : 'slagCrust', tube([0, 0.15, 0.5, 0.82, 0.93, 1].map(at), (t) => r * (t < 0.1 ? 1.9 : t < 0.7 ? 0.62 : t < 0.95 ? 0.95 : 0.3), 7), null, { tint: hot ? undefined : [0.2, 0.18, 0.17], ...still });
      }
      for (const s of [-1, 1]) {
        kit.add('blackIron', drum(0.42, 0.7, 26, 0.04), M(s * 3.02, 2.35, 0.2, 0, 0, Math.PI / 2));
        f.boltRing(v3(s * 3.36, 2.35, 0.2), v3(s, 0, 0), 0.3, 8, 0.045);
      }
    });
    // Trunnion pedestals carry the weight down to the ring beam.
    for (const s of [-1, 1]) {
      kit.add('blackIron', extrude([[-0.62, 1.6], [0.62, 1.6], [0.42, 3.5], [-0.42, 3.5]], 0.34), M(s * 3.12, 0, 0.1, Math.PI / 2));
      f.box('rivetPlate', 0.4, 0.3, 1.15, s * 3.12, 3.42, 0.1, { c: 0.03 });
      f.rivets(v3(s * 3.3, 1.8, -0.36), v3(s * 3.3, 3.2, -0.22), 7, v3(s, 0, 0), 0.03); f.rivets(v3(s * 3.3, 1.8, 0.56), v3(s * 3.3, 3.2, 0.42), 7, v3(s, 0, 0), 0.03);
    }
    // Slag that ran out and froze: it fell between the shell and the ring beam and spread on the plinth.
    const sheet = (rows, cols, at) => {
      const pos = [], idx = [], g = new THREE.BufferGeometry();
      for (let j = 0; j <= rows; j++) for (let k = 0; k <= cols; k++) pos.push(...at(j / rows, k / cols));
      for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++) { const q = j * (cols + 1) + k, r = q + cols + 1; idx.push(q, q + 1, r, q + 1, r + 1, r); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      kit.add('slagCrust', crease(g, 0.8), null, { tint: [0.16, 0.15, 0.15], grime: 0, streak: 0, vary: 0, shadow: false });
    };
    const mouth = -Math.PI / 2 - 0.12;
    // Overflow piles across the top flange, then cools into separate tongues down its front.
    sheet(10, 22, (t, v) => {
      const u = v * 2 - 1, foot = Math.max(0, t - 0.62) / 0.38;
      const radius = 2.22 + 0.98 * Math.min(1, t / 0.62) + 0.08 * noise3(u * 7, t * 6, 5) - 0.1 * foot ** 5;
      const a = mouth + u * (0.13 + 0.038 * noise3(t * 5, u * 6, 3));
      const y = 1.625 + (1 - u ** 4) * (0.055 + 0.076 * noise3(u * 6, t * 8, 3)) - foot * (0.12 + 0.42 * noise3(u * 9, 4, 6));
      return [Math.cos(a) * radius, y, Math.sin(a) * radius];
    });
    const fall = subdivide([[1.95, 2.35], [2.35, 2.08], [2.56, 1.82], [2.63, 1.45], [2.68, 1.05]], 0.05);
    sheet(fall.length - 1, 14, (t, v) => {
      const [r, y] = fall[Math.round(t * (fall.length - 1))], u = v * 2 - 1, d = 0.1 * (1 - u * u) * (0.5 + 0.9 * noise3(t * 7, u * 3, 1));
      const a = mouth + (u * 0.26 * (0.65 + 0.7 * noise3(t * 6, 3, u < 0 ? 2 : 7))) / r;
      const R = r + d * 0.8 - 0.3 * Math.abs(u) ** 6; // both edges turn in under the shell
      return [Math.cos(a) * R, y + d * 0.6, Math.sin(a) * R];
    });
    sheet(12, 48, (t, v) => {
      const a = v * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), reach = 0.62 + 0.75 * noise3(c * 2.2 + 4, q * 2.2, 5), x = c * 0.72 * reach * t, out = q * 0.4 * reach * t;
      const h = (1 - t * t) ** 0.55 * (0.05 + 0.16 * noise3(x * 4, out * 4, 2)) + 0.016 * Math.sin(t * 24 + 4 * noise3(x * 3, out * 3, 6)) * (1 - t);
      return [Math.cos(mouth) * (2.95 + out) - Math.sin(mouth) * x, 1.035 + h, Math.sin(mouth) * (2.95 + out) + Math.cos(mouth) * x];
    });
    // Crust that broke off as it cooled lies on the plinth to both sides.
    for (let i = 0; i < 22; i++) {
      const s = i % 2 ? 1 : -1, a = -Math.PI / 2 - 0.12 + s * rng.range(0.2, 0.5), r = rng.range(3.22, R - 0.08), k = rng.range(0.05, 0.15);
      kit.add('basaltFloor', f.rock(), M(Math.cos(a) * r, 1.055 + k * 0.28, Math.sin(a) * r, rng() * 6, 0, 0, k, k * 0.6, k), { tint: SOOT, grime: 0 });
    }
    kit.pop();
    f.skirt(R * 1.9, R * 1.9, 30);
  }

  return { build, column, crucible, ladle, place(p) { kit.in(M(p.x, p.y || 0, p.z, p.yaw), () => build[p.type](p)); } };
}
