/**
 * The Crucible Saint: 7.2 m, and more when it looms over its prey. A furnace column walled in staggered slabs, slung forward between six heavy limbs whose
 * knees stand above their hips; a cleft blade cowl over an empty niche, a broken halo of firing cones, and a trough of
 * slag held out on a yoke, bolted together from what armour was left. Trough, core and two fire-lined horns, one of them
 * broken off, all point at whoever it faces. Three shield plates cover the windows of its core, each with a burning sight
 * ring that nothing else on it resembles; all three must break, exposing the molten column, before the body takes full damage.
 */
import { Rig } from '../pose.js';
import { caulk, splinter } from '../kiln.js';
import { pendant, clevis } from '../molds.js';
import { clamp, curve, mix, smooth } from '../kit.js';
import { HALF, forward, rod, ram, hinge, cable, lug, cast } from './parts.js';

/** hipR, hipY: the limb bearings, level with the ground whatever the body's own LEAN. */
export const DIM = { stand: 2.65, upper: 1.55, lower: 3.4, hipR: 1.1, hipY: 0, reach: 3.3 };
/** How far the column is pitched forward over the player when it stands at rest. */
export const LEAN = 0.26;
/** Scale of the shapes below on the body, and of cowl and halo, which would overtop it. */
const BODY = 1.4, CROWN = 1.25;
/** The pouring edge of the trough, in the middle of its width and level with the slag, in the crucible's own space. */
export const LIP = [0, 0.14 * BODY, 0.66 * BODY];
/** Distance from the axis and height of the middle of each window, in the body's space. */
export const WINDOW = [0.75 * BODY, 0.375 * BODY];
/** Limb bearings from +Z, left side then right side, front to back. */
export const LEGS = [0.92, 1.56, 2.72, -0.92, -1.56, -2.72];
// Each mounting sits on a broad face, clear of the joints and the broken
// gaps in the skirt. Place the axle just beyond the flare of the wall.
export const APRON = [1.29, 2.04, 3.02, -0.36, -1.28, -2.22];
const pivots = APRON.map((a) => [1.61 * Math.sin(a), -0.70, 1.61 * Math.cos(a)]);

/** A point given level with the ground, in the space of the leaning body. */
const level = (x, y, z) => [x, y * Math.cos(LEAN) + z * Math.sin(LEAN), z * Math.cos(LEAN) - y * Math.sin(LEAN)];
const big = (...p) => p.map((x) => x * BODY);

export const rig = new Rig()
  .bone('body', null)
  .bone('hood', 'body', big(0, 1.34, 0.06))
  .bone('halo', 'body', big(0, 1.66, -0.42), { hp: 999, part: 'hoop' })
  .bone('yoke', 'body', big(0, 0.72, 0.42))
  .bone('crucible', 'yoke', big(0, 0.02, 0.86))
  .bone('coreF', 'body', [0, 0, 0], { hp: 650, part: 'core0' })
  .bone('coreL', 'body', [0, 0, 0], { hp: 400, part: 'core1' })
  .bone('coreR', 'body', [0, 0, 0], { hp: 400, part: 'core2' })
  .bone('pit0', 'body').bone('pit1', 'body').bone('pit2', 'body')
  // Rigid, but apart from the body, so that no hit volume spans the open space between them, where the front core is shot at.
  .bone('hornL', 'body').bone('hornR', 'body')
  .bone('yokeRam', 'body', big(0, 0.36, 0.62))
  .bone('yokeRod', 'yoke', big(0, -0.03, 0.42));
LEGS.forEach((a, i) => {
  rig.bone(`hip${i}`, 'body', level(Math.sin(a) * DIM.hipR, DIM.hipY, Math.cos(a) * DIM.hipR))
    .bone(`limb${i}`, `hip${i}`, [0, -DIM.upper, 0])
    .bone(`ram${i}`, 'body', level(Math.sin(a) * 0.9, 0.66, Math.cos(a) * 0.9))
    .bone(`rod${i}`, `hip${i}`, [0, -0.86, 0.17])
    .bone(`guard${i}`, `hip${i}`, [0, 0, 0], { hp: 260, part: `leg${i}` })
    .bone(`shoe${i}`, `limb${i}`, [0, -DIM.lower, 0])
    .bone(`axle${i}`, `shoe${i}`, [0, 0.37, 0])
    .bone(`tile${i}`, 'body', big(Math.sin(a + 0.5) * 0.9, -0.5, Math.cos(a + 0.5) * 0.9));
});
// Each detailed panel rotates on a fixed pin. Leave the original tile
// bones on the two lighter models for shadows, hit volumes and wrecks.
pivots.forEach((p, i) => rig.bone(`pendant${i}`, 'body', p));

/** Radius of the wall at each height, and slabs laid against it: columns are bearings, rows are heights. */
const WALL = [[-0.75, 1.0], [-0.3, 0.9], [0.06, 0.8], [0.42, 0.71], [0.78, 0.66], [1.06, 0.57], [1.3, 0.38]];
const wall = (y) => { let i = 0; while (i < WALL.length - 2 && y > WALL[i + 1][0]) i++; const [a, b] = [WALL[i], WALL[i + 1]]; return mix(a[1], b[1], (y - a[0]) / (b[0] - a[0])); };
const lay = (a0, a1, rows) => rows.map(([y, out, tilt = 0]) => [0, 0.5, 1].map((k) => { const a = mix(a0, a1, k), h = y + tilt * (k - 0.5) - (k === 0.5 ? 0.03 : 0), r = wall(h) + out + (k === 0.5 ? 0.025 : 0); return [Math.sin(a) * r, h, Math.cos(a) * r]; }));
const THIRD = (Math.PI * 2) / 3;

export function sculpt(s) {
  const b = (n, mat) => s.on(rig.id[n], mat), thick = { t: 0.05, pitch: 0.09, chip: 0.014 };
  s.at({ s: BODY }, () => { column(s, b, thick); for (const x of [1, -1]) horn(s, b, x, thick); trough(s, b, thick); });
  s.at({ s: CROWN }, () => { hood(s, b, thick); halo(s, b); });
  const toe = s.fine && cast(caulk(), (p, n) => 0.72 * smooth(0.32, 0.46, p.z) + 0.21 * Math.abs(n.x));
  LEGS.forEach((a, i) => limb(s, b, i, thick, toe));
  if (s.fine) hangApron(s);
}

function column(s, b, big) {
  const first = s.paint.length;
  // Furnace column and frame.
  b('body', 'molten').lathe([[0, -0.42], [0.3, -0.4], [0.5, -0.2], [0.56, 0.12], [0.52, 0.5], [0.44, 0.85], [0.2, 1.1], [0, 1.12]], { segs: 44 });
  s.use('iron');
  for (let i = 0; i < 12; i++) s.at({ r: [0, (i + 0.5) * (Math.PI / 6), 0] }, () => s.loft([{ p: [0, -0.62, 0.62], w: 0.036, h: 0.03, e: 4 }, { p: [0, -0.2, 0.64], w: 0.034, h: 0.036, e: 4 }, { p: [0, 0.35, 0.61], w: 0.034, h: 0.036, e: 4 }, { p: [0, 0.8, 0.54], w: 0.032, h: 0.032, e: 4 }, { p: [0, 1.16, 0.34], w: 0.034, h: 0.03, e: 4 }], { segs: 9, steps: 3 }));
  for (const [r, y] of [[0.66, -0.34], [0.655, 0.32], [0.6, 0.76]]) s.hoop(r - 0.03, r + 0.022, y, y + 0.055, { segs: 56, bevel: 0.01 });
  s.use('armature').lathe([[0, -0.72], [0.5, -0.72], [0.78, -0.66], [0.8, -0.58], [0.6, -0.5], [0.3, -0.46], [0, -0.46]], { segs: 48, bevel: 0.014 });
  s.at({ p: [0, -0.72, 0], r: [Math.PI, 0, 0] }, () => { s.bolts(16, 0.44, 0.022); s.lathe([[0.3, 0], [0.28, 0.1], [0.16, 0.24], [0.06, 0.3], [0, 0.3]], { segs: 32 }); s.use('brass').at({ p: [0, 0.3, 0] }, () => s.bolt(0.05)); });

  // Wall: three courses of slabs, each hung over the one below, none lined up with its neighbour.
  b('body');
  for (let i = 0; i < 3; i++) {
    const c = i * THIRD;
    // Skirt: four a bay, cut to different lengths.
    [[-1.02, -0.56, -0.78, -0.1, 0.12], [-0.53, -0.04, -0.62, 0.04, -0.1], [0.0, 0.46, -0.82, 0.02, 0.1], [0.5, 1.0, -0.56, -0.06, -0.14]].forEach(([a0, a1, lo, hi, tilt], k) => {
      s.use((k + i) % 3 === 1 ? 'celadon' : 'white').slab(lay(c + a0, c + a1, [[lo, 0.06, tilt], [(lo + hi) / 2, 0.05], [hi, -0.01]]), { ...big, ware: 1, snap: { b: 0.1 }, mark: k === 2 ? { u: 0.5, v: 0.5, size: 0.2 } : undefined });
    });
    // Waist: two uneven slabs fill the bay between one window and the next.
    s.use('white').slab(lay(c + 0.5, c + 1.0 + (i % 2) * 0.12, [[-0.06, 0.07, 0.05], [0.4, 0.06], [0.86, 0.02, 0.1]]), { ...big, snap: { b: 0.05, r: 0.05 }, mark: { u: 0.5, v: 0.62, size: 0.2 } });
    s.use('celadon').slab(lay(c + 1.1 + (i % 2) * 0.1, c + THIRD - 0.5, [[0.02, 0.05, -0.06], [0.4, 0.04], [0.74, 0.0, -0.12]]), { ...big, snap: { l: 0.04, t: 0.09 } });
    // Shoulders: long raked slabs that climb to the neck.
    s.use('white').slab(lay(c - 0.62, c + 0.12, [[0.76, 0.07, 0.06], [1.03, 0.05], [1.3, 0.0, 0.1]]), { ...big, snap: { b: 0.05, t: 0.06 } });
    s.use(i === 1 ? 'white' : 'celadon').slab(lay(c + 0.2, c + 0.8, [[0.8, 0.05, -0.05], [1.0, 0.04], [1.2, 0.0, -0.1]]), { ...big, snap: { r: 0.05, t: 0.08 } });
    s.use('white').slab(lay(c + 0.88, c + 1.4, [[0.82, 0.07, 0.08], [1.08, 0.06], [1.34, 0.02, 0.12]]), { ...big, snap: { b: 0.07, t: 0.05 } });
    // Window frame: eight flat irons bolted corner to corner.
    s.use('iron').at({ r: [0, c, 0] }, () => {
      const pts = [];
      for (let k = 0; k <= 8; k++) { const a = ((k + 0.5) / 8) * Math.PI * 2, y = 0.375 + Math.sin(a) * 0.36, x = Math.cos(a) * 0.31, r = wall(y) + 0.02; pts.push([x, y, Math.sqrt(Math.max(0, r * r - x * x))]); }
      for (let k = 0; k < 8; k++) s.loft([{ p: pts[k], w: 0.03, h: 0.036, e: 6 }, { p: pts[k + 1], w: 0.03, h: 0.036, e: 6 }], { segs: 8, steps: 1 });
      s.use('brass'); for (let k = 0; k < 8; k += 2) s.at({ p: [pts[k][0], pts[k][1], pts[k][2] + 0.03], r: [HALF, 0, 0] }, () => s.bolt(0.026));
    });
  }

  s.use('iron').tube([[0.5, 0.86, 0.3], [0.66, 0.98, 0.28], [0.74, 0.94, 0.06], [0.66, 0.84, -0.18]], 0.036, { sides: 10, steps: 5 });
  s.tube([[-0.5, 0.86, 0.3], [-0.68, 1.0, 0.24], [-0.74, 0.92, 0.0], [-0.64, 0.8, -0.24]], 0.03, { sides: 10, steps: 5 });

  // Mark the fixed wall and frame for light from the three windows. Preserve the fractional glaze seed.
  for (let j = first + 2; j < s.paint.length; j += 4) s.paint[j] += 2;

  // Shield plates: a keeled slab over each window, standing proud on four studs.
  ['coreF', 'coreL', 'coreR'].forEach((n, i) => b(n, 'celadon').at({ r: [0, i * THIRD, 0] }, () => {
    s.slab([
      [[-0.17, -0.02, 0.9], [0.0, -0.1, 0.99], [0.17, -0.02, 0.9]],
      [[-0.37, 0.24, 0.78], [0.0, 0.26, 0.98], [0.37, 0.24, 0.78]],
      [[-0.36, 0.54, 0.73], [0.0, 0.56, 0.92], [0.36, 0.54, 0.73]],
      [[-0.16, 0.78, 0.76], [0.0, 0.88, 0.82], [0.16, 0.78, 0.76]]], { ...big, pitch: 0.07, snap: { l: i === 1 ? 0.05 : 0, r: i === 2 ? 0.05 : 0 } });
    // Sight ring: bright slag in an iron bezel, held by uneven claws round a cold stud.
    s.at({ p: [0, 0.31, 0.985], r: [HALF - 0.1, 0, 0], s: i ? 1 : 1.2 }, () => {
      s.use('iron').lathe([[0, -0.2], [0.27, -0.2], [0.29, 0.03], [0.275, 0.085], [0.24, 0.085], [0.226, -0.03], [0.1, -0.03], [0.096, 0.06], [0.07, 0.085], [0, 0.085]], { segs: 48, bevel: 0.008 });
      // The melt lies deep in the ring: white along the middle, red where the iron chills it.
      s.use('molten').lathe([[0.228, 0.012, 1], [0.208, 0.003, 0.72], [0.186, 0.008, 0.16], [0.163, 0.012, 0], [0.14, 0.008, 0.16], [0.118, 0.003, 0.72], [0.098, 0.012, 1]].reverse().map(([r, y, c]) => [r, y, c]).reverse(), { segs: 48 });
      s.use('iron');
      for (const a of [0.3, 1.25, 2.9, 3.6, 5.05]) s.at({ r: [0, a, 0] }, () => s.loft([{ p: [0, 0.05, 0.08], w: 0.02, h: 0.018, e: 5 }, { p: [0, 0.062, 0.166], w: 0.014, h: 0.016, e: 5 }, { p: [0, 0.05, 0.265], w: 0.024, h: 0.022, e: 5 }], { segs: 8, steps: 3, up: [0, 1, 0] }));
      s.use('brass').at({ p: [0, 0.075, 0] }, () => s.bolt(0.03));
    });
    s.use('brass'); for (const [x, y, z] of [[0, 0.76, 0.86], [0, 0.02, 0.97], [0.27, 0.4, 0.8], [-0.27, 0.4, 0.8]]) s.at({ p: [x, y, z], r: [HALF - 0.1, 0, 0] }, () => { s.lathe([[0, -0.16], [0.022, -0.16], [0.022, 0], [0.044, 0], [0.044, 0.018], [0, 0.018]], { segs: 14 }); s.at({ p: [0, 0.018, 0] }, () => s.bolt(0.022)); });
  }));

  // Fracture faces stay rough beside the surviving glaze. The same casting
  // shears off to different lengths on the six damaged mounting points.
  const tooth = s.fine && cast(splinter(), (p, n) => 0.74 * smooth(0.072, 0.13, -p.y) + 0.26 * Math.abs(n.x),
    (p, n) => n.z < -0.4 ? 1 : 0);
  for (let i = 0; i < 3; i++) b(`pit${i}`, 'iron').at({ r: [0, i * THIRD, 0] }, () => {
    s.at({ p: [0, 0.375, 0], r: [HALF, 0, 0] }, () => {
      s.lathe([[0.18, 0.555], [0.30, 0.61], [0.37, 0.72], [0.34, 0.725], [0.27, 0.64], [0.16, 0.58]], { segs: 20, flat: true });
      // The occlusion bake sees the intact shield. Mark the live bath under it
      // so a shattered port lights itself despite the old shadow.
      s.ware = 6;
      s.use('molten').lathe([[0.31, 0.655, 1], [0.26, 0.675, 0.6], [0.19, 0.69, 0.16], [0.10, 0.7, 0], [0, 0.697, 0]], { segs: 32, flat: true });
      s.ware = 0;
    });
    for (const [a, l] of [[0.5, 0.16], [1.5, 0.09], [2.3, 0.2], [3.6, 0.11], [4.7, 0.17], [5.6, 0.08]]) {
      const at = (r, t) => [Math.cos(a + t) * r, 0.375 + Math.sin(a + t) * r, 0.77 - r * 0.06];
      s.use(a < 1 || a > 4 ? 'celadon' : 'white');
      if (tooth) {
        s.ware = 4;
        s.at({ p: at(0.348, 0), r: [0, 0, a - HALF + Math.cos(a * 7) * 0.1],
          s: [Math.cos(5 * a) > 0 ? -1.07 : 1, l / 0.134, 1.22 + 0.32 * Math.sin(a * 6)] }, () => s.emit(...tooth));
        s.ware = 0;
      } else {
        const root = [at(0.35, 0.26), at(0.36, 0), at(0.35, -0.26)], tip = [at(0.34 - l * 0.6, 0.13), at(0.34 - l, 0), at(0.34 - l * 0.5, -0.16)];
        s.slab([root, tip], { t: 0.03, pitch: 0.09, chip: 0.008, ware: 4 });
      }
    }
  });
}

/**
 * A horn from the shoulder, out round the trough and forward to a point beside it: an iron core in three overlapping
 * sleeves, with a seam of slag along the side that faces the core. The one on the right has snapped.
 */
function horn(s, b, x, big) {
  const whole = x > 0, spine = [[0.44 * x, 0.92, 0.08, 0.15], [0.94 * x, 1.2, 0.5, 0.15], [1.06 * x, 0.98, 1.2, 0.115], [0.7 * x, 0.5, 1.95, 0.02]].slice(0, whole ? 4 : 3), at = curve(spine);
  // Narrow the core beneath the outer curve to allow for the fired sleeve.
  const iron = s.fine ? 0.79 : 1;
  b(whole ? 'hornL' : 'hornR', 'iron').loft(spine.map(([px, y, z, w]) => ({ p: [px, y, z], w: iron * w, h: iron * w * 1.15, e: 4 })), { segs: 14, steps: 4, up: [0, 1, 0] });
  /** Points round the spine at t, `out` metres off the iron, at angles from the side turned away from the core. */
  const ring = (t, out, turns) => {
    const p = at(t), q = at(Math.min(1, t + 0.02)), o = at(Math.max(0, t - 0.02)), l = Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]), d = [0, 1, 2].map((k) => (q[k] - o[k]) / l);
    const k = x * 0.85 * d[0] + 0.5 * d[1], side = [x * 0.85 - k * d[0], 0.5 - k * d[1], -k * d[2]], m = Math.hypot(...side), n = side.map((v) => v / m);
    const r = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]], w = p[3] * 1.15 + out;
    return turns.map((a) => [0, 1, 2].map((j) => p[j] + (n[j] * Math.cos(a) + r[j] * Math.sin(a)) * w));
  };
  const end = whole ? 1 : 0.9, sleeve = (t0, t1, out) => [0, 0.5, 1].map((k) => ring(mix(t0, t1, k) * end, out * (1 - k * 0.6), [-1.5, -0.1, 1.25]));
  s.use('white').slab(sleeve(0.06, 0.44, 0.05), { ...big, t: 0.04, pitch: 0.07, snap: { b: 0.06, t: 0.03 }, mark: { u: 0.5, v: 0.5, size: 0.14 } });
  s.use('celadon').slab(sleeve(0.36, 0.72, 0.045), { ...big, t: 0.036, pitch: 0.07, snap: { l: 0.03, t: 0.04 } });
  if (whole) s.use('white').slab(sleeve(0.64, 0.93, 0.035), { ...big, t: 0.03, pitch: 0.06, chip: 0.008, snap: { t: 0.05 } });
  s.use('molten').loft([0.12, 0.35, 0.6, 0.88].map((t, i) => ({ p: ring(t * end, -0.02, [Math.PI - 0.25])[0], w: 0.03 - i * 0.005, h: 0.022, e: 2.6 })), { segs: 8, steps: 4 });
  if (!whole) {
    const c = at(1), f = at(0.97);
    s.aim(c.slice(0, 3), [c[0] - f[0], c[1] - f[1], c[2] - f[2]], () => s.lathe([[0.082, -0.01, 1], [0.06, 0.035, 0.3], [0.03, 0.06, 0], [0, 0.075, 0]], { segs: 18 }));
  }
}

/** An empty niche between two blades that lean together and miss. The great blade has split from tip to hem and been stapled shut; its fire shows through the cleft. */
function hood(s, b, big) {
  b('hood', 'iron').loft([{ p: [0, -0.08, 0], w: 0.25, h: 0.24, e: 5 }, { p: [0, 0.03, 0], w: 0.2, h: 0.2, e: 5 }, { p: [0, 0.13, -0.02], w: 0.19, h: 0.18, e: 5 }], { segs: 22, steps: 2 });
  s.use('molten').loft([{ p: [0, 0.1, 0.02], w: 0.1, h: 0.09, e: 3 }, { p: [0, 0.32, 0.03], w: 0.14, h: 0.12, e: 3 }, { p: [0.01, 0.56, 0.0], w: 0.09, h: 0.08, e: 3 }, { p: [0.02, 0.8, -0.04], w: 0.02, h: 0.02, e: 3 }], { segs: 20, steps: 4 });
  const plate = { ...big, t: 0.036, pitch: 0.06, chip: 0.01 };
  s.use('white').slab([
    [[0.07, 0.0, 0.35], [0.12, -0.04, 0.315], [0.17, -0.05, 0.27]],
    [[0.085, 0.36, 0.39], [0.13, 0.36, 0.36], [0.165, 0.35, 0.325]],
    [[0.06, 0.78, 0.27], [0.1, 0.8, 0.225], [0.125, 0.8, 0.18]],
    [[0.035, 1.24, 0.0], [0.05, 1.27, -0.04], [0.06, 1.25, -0.08]]], { ...plate, pitch: 0.05, snap: { t: 0.03 } });
  s.slab([
    [[0.245, -0.05, 0.2], [0.3, -0.03, 0.06], [0.27, 0.03, -0.2]],
    [[0.29, 0.38, 0.215], [0.34, 0.38, 0.06], [0.28, 0.4, -0.24]],
    [[0.19, 0.8, 0.1], [0.21, 0.79, -0.04], [0.16, 0.76, -0.24]],
    [[0.07, 1.16, -0.11], [0.07, 1.14, -0.17], [0.05, 1.06, -0.24]]], { ...plate, snap: { t: 0.05 }, mark: { u: 0.6, v: 0.4, size: 0.16 } });
  s.use('molten').loft([{ p: [0.17, 0.0, 0.18], w: 0.05, h: 0.04, e: 2.4 }, { p: [0.19, 0.38, 0.21], w: 0.075, h: 0.05, e: 2.4 }, { p: [0.125, 0.78, 0.1], w: 0.05, h: 0.04, e: 2.4 }, { p: [0.055, 1.14, -0.1], w: 0.012, h: 0.012, e: 2.4 }], { segs: 14, steps: 5, up: [0.6, 0, 0.8] });
  s.use('brass');
  for (const [y, a, b] of [[0.08, [0.15, 0.315], [0.285, 0.155]], [0.27, [0.15, 0.36], [0.325, 0.175]], [0.46, [0.145, 0.35], [0.315, 0.165]], [0.64, [0.125, 0.3], [0.265, 0.125]], [0.82, [0.105, 0.22], [0.215, 0.055]], [0.99, [0.085, 0.11], [0.14, -0.025]]]) {
    const mid = [(a[0] + b[0]) / 2 + 0.035, y + 0.012, (a[1] + b[1]) / 2 + 0.045];
    s.loft([{ p: [a[0] - 0.012, y, a[1] - 0.02], w: 0.013, h: 0.016, e: 4 }, { p: [a[0] + 0.006, y, a[1] + 0.03], w: 0.016, h: 0.02, e: 4 }, { p: mid, w: 0.014, h: 0.022, e: 4 }, { p: [b[0] + 0.03, y, b[1] + 0.02], w: 0.016, h: 0.02, e: 4 }, { p: [b[0] - 0.015, y, b[1] - 0.005], w: 0.013, h: 0.016, e: 4 }], { segs: 8, steps: 3, up: [0, 1, 0] });
  }
  s.at({ s: [-1, 1, 1] }, () => s.slab([
    [[0.09, 0.06, 0.33], [0.28, -0.02, 0.12], [0.26, 0.03, -0.2]],
    [[0.09, 0.38, 0.35], [0.32, 0.36, 0.08], [0.27, 0.38, -0.24]],
    [[0.03, 0.72, 0.22], [0.17, 0.8, 0.0], [0.13, 0.7, -0.22]]], { ...plate, snap: { t: 0.09, l: 0.03 } }));
  s.use('celadon').slab([
    [[0.24, 0.05, -0.23], [0.0, -0.02, -0.33], [-0.23, 0.06, -0.23]],
    [[0.24, 0.45, -0.27], [0.0, 0.46, -0.36], [-0.21, 0.42, -0.27]],
    [[0.12, 0.9, -0.27], [0.03, 1.0, -0.32], [-0.09, 0.74, -0.26]]], { ...plate, snap: { t: 0.08 } });
  s.use('iron');
  for (const [y, tilt, x, z] of [[0.17, 0.05, 0.2, 0.16], [0.36, -0.07, 0.2, 0.16], [0.53, 0.06, 0.12, 0.14]]) s.loft([{ p: [-x, y - tilt, z], w: 0.017, h: 0.02, e: 6 }, { p: [0, y, 0.25], w: 0.017, h: 0.02, e: 6 }, { p: [x, y + tilt, z], w: 0.017, h: 0.02, e: 6 }], { segs: 8, steps: 3, up: [0, 1, 0] });
}

/** Two-thirds of a kiln ring set with pyrometric cones, some slumped by heat. */
function halo(s, b) {
  b('halo', 'iron').at({ r: [HALF, 0, 0] }, () => {
    s.use('iron').hoop(0.8, 0.838, -0.03, 0.03, { segs: 72, bevel: 0.008 });
    // Fired segments clamped along the ring, with gaps where some have dropped out.
    for (const [a0, a1, mat] of [[3.92, 4.55, 'celadon'], [4.62, 5.0, 'white'], [5.3, 6.0, 'celadon'], [6.08, 6.75, 'white'], [6.85, 7.3, 'celadon'], [7.62, 8.1, 'white']]) {
      const row = (r, y) => [0, 0.5, 1].map((k) => { const a = mix(a0, a1, k); return [Math.sin(a) * r, y, Math.cos(a) * r]; });
      s.use(mat).slab([row(0.87, -0.065), row(0.935, 0), row(0.87, 0.065)], { t: 0.03, pitch: 0.06, chip: 0.01, snap: { l: 0.03, r: 0.03 } });
    }
    s.use('iron');
    for (const a of [0.5, 2.2, 4.0, 5.4]) s.at({ r: [0, a, 0] }, () => s.loft([{ p: [0, 0, 0.12], w: 0.03, h: 0.022, e: 4 }, { p: [0, 0.02, 0.46], w: 0.02, h: 0.016, e: 4 }, { p: [0, 0, 0.81], w: 0.026, h: 0.02, e: 4 }], { segs: 10, up: [0, 1, 0] }));
    s.lathe([[0, -0.06], [0.12, -0.06], [0.15, -0.02], [0.15, 0.03], [0.06, 0.06], [0, 0.06]], { segs: 26 });
    for (let i = 0; i < 17; i++) {
      const a = (0.635 + (i / 16) * 0.65) * Math.PI * 2, slump = i % 5 === 2 ? 0.9 : i % 3 === 0 ? 0.32 : 0.06, h = 0.24 + 0.09 * Math.abs(Math.sin(i * 2.3));
      if (i === 5 || i === 13) continue;
      s.use('iron').at({ r: [0, a, 0] }, () => {
        s.loft([{ p: [0, 0, 0.815], w: 0.05, h: 0.034, e: 5 }, { p: [0, 0, 0.855], w: 0.03, h: 0.028, e: 5 }, { p: [0, 0, 0.895], w: 0.034, h: 0.032, e: 5 }], { segs: 7, steps: 1, up: [0, 1, 0] });
        forward(s, [0, 0, 0.885], () => s.lathe([[0.03, 0.05], [0.03, 0], [0.056, 0], [0.056, 0.05], [0.03, 0.05]], { segs: 10, flat: true }));
      });
      s.use(i % 4 === 1 ? 'brass' : 'white').at({ p: [Math.sin(a) * 0.92, 0, Math.cos(a) * 0.92], r: [0, a, 0] }, () => s.loft([{ p: [0, 0, -0.02], w: 0.042, h: 0.038, e: 4 }, { p: [slump * 0.05, 0, h * 0.5], w: 0.028, h: 0.026, e: 3.6 }, { p: [slump * h * 0.7, 0, h * (1 - slump * 0.35)], w: 0.008, h: 0.008, e: 3 }], { segs: 10, steps: 4, up: [0, 1, 0], wear: 0.5 }));
    }
  });
}

/** The pour: an open trough of armour slabs in an iron cradle. Slag runs out where the front was left open. */
function trough(s, b, big) {
  b('yoke', 'iron');
  for (const x of [-1, 1]) {
    s.loft([{ p: [0.3 * x, 0, 0], w: 0.06, h: 0.075, e: 5 }, { p: [0.44 * x, 0.04, 0.26], w: 0.05, h: 0.07, e: 5 }, { p: [0.56 * x, 0.05, 0.58], w: 0.046, h: 0.066, e: 5 }, { p: [0.575 * x, 0.02, 0.9], w: 0.05, h: 0.075, e: 5 }], { segs: 16, steps: 5, up: [0, 1, 0] });
    s.use('brass').at({ p: [0.54 * x, 0.02, 0.86], r: [0, 0, -HALF * x] }, () => { s.lathe([[0, -0.06], [0.075, -0.06], [0.075, 0.07], [0.05, 0.08], [0.05, 0.11], [0, 0.11]], { segs: 22, bevel: 0.007 }); s.at({ p: [0, 0.11, 0] }, () => s.bolt(0.035)); }).use('iron');
  }
  s.loft([{ p: [-0.34, 0, 0], w: 0.07, h: 0.08, e: 5 }, { p: [0.34, 0, 0], w: 0.07, h: 0.08, e: 5 }], { segs: 16 });
  s.loft([{ p: [-0.42, 0.0, 0.24], w: 0.034, h: 0.04, e: 4 }, { p: [0, -0.03, 0.42], w: 0.04, h: 0.05, e: 4 }, { p: [0.42, 0.0, 0.24], w: 0.034, h: 0.04, e: 4 }], { segs: 12, steps: 5, up: [0, 1, 0] });

  // Cradle: keel, two frames and a side bar on each trunnion.
  b('crucible', 'iron').loft([{ p: [0, -0.1, -0.5], w: 0.05, h: 0.05, e: 6 }, { p: [0, -0.36, -0.28], w: 0.06, h: 0.05, e: 6 }, { p: [0, -0.3, 0.2], w: 0.06, h: 0.045, e: 6 }, { p: [0, 0.03, 0.62], w: 0.045, h: 0.03, e: 6 }], { segs: 12, steps: 4, up: [0, 1, 0] });
  const inset = s.fine ? 0.049 : 0;
  for (const z of [-0.22, 0.16]) for (const x of [-1, 1]) s.loft([{ p: [0, -0.33 + (z > 0 ? 0.04 : 0), z], w: 0.04, h: 0.036, e: 6 }, { p: [(0.3 - inset) * x, -0.22, z], w: 0.036, h: 0.034, e: 6 }, { p: [(0.41 - inset) * x, 0.06, z], w: 0.034, h: 0.034, e: 6 }, { p: [(0.42 - inset) * x, 0.27, z], w: 0.026, h: 0.026, e: 6 }], { segs: 10, steps: 3, up: [0, 0, 1] });
  for (const x of [-1, 1]) s.loft([{ p: [(0.4 - inset) * x, 0.02, -0.34], w: 0.03, h: 0.05, e: 6 }, { p: [(0.42 - inset) * x, 0.02, 0.3], w: 0.03, h: 0.05, e: 6 }], { segs: 10, steps: 2, up: [0, 1, 0] });
  // Floor and slag. The surface narrows into a tongue that hangs over the open front.
  s.use('armature').slab([
    [[-0.38, -0.08, -0.34], [0, -0.3, -0.3], [0.38, -0.08, -0.34]],
    [[-0.4, -0.08, 0.1], [0, -0.28, 0.12], [0.4, -0.08, 0.1]],
    [[-0.17, 0.12, 0.56], [0, 0.07, 0.6], [0.17, 0.12, 0.56]]], { t: 0.035, pitch: 0.08, chip: 0.002 });
  s.use('molten').shell((u, v, o) => {
    const z = mix(-0.4, 0.68, v), w = mix(0.4, 0.13, smooth(0.45, 0.92, v)), x = u * 2 - 1;
    o[0] = x * w; o[2] = z; o[1] = 0.17 + 0.012 * Math.sin(z * 19 + x * 3) - 0.03 * x * x + 0.05 * smooth(0.6, 0.9, v) - 0.12 * smooth(0.93, 1, v);
    return o;
  }, { nu: 18, nv: 30, t: 0.05, flip: true, cooled: (u, v) => Math.min(1, smooth(0.45, 1, Math.abs(u * 2 - 1)) + smooth(0.3, 0, v)) * 0.95 });
  // Sides, back and one raised cheek; the plates overlap like planks and stand to different heights.
  const wallOf = { ...big, t: 0.045, pitch: 0.07, chip: 0.004, melted: true };
  s.at({ s: [1, 1, 1] }, () => s.use('white').slab([
    [[0.17, -0.3, 0.3], [0.28, -0.28, -0.02], [0.24, -0.3, -0.36]],
    [[0.36, 0.0, 0.42], [0.52, 0.0, 0.0], [0.46, 0.0, -0.4]],
    [[0.3, 0.34, 0.52], [0.56, 0.42, 0.02], [0.48, 0.35, -0.42]]], { ...wallOf, snap: { t: 0.08 }, mark: { u: 0.4, v: 0.6, size: 0.18 } }));
  s.at({ s: [-1, 1, 1] }, () => {
    s.use('celadon').slab([
      [[0.17, -0.3, 0.3], [0.24, -0.28, 0.1], [0.27, -0.29, -0.08]],
      [[0.36, 0.0, 0.42], [0.47, 0.0, 0.2], [0.53, 0.0, -0.04]],
      [[0.31, 0.27, 0.52], [0.48, 0.3, 0.24], [0.55, 0.24, -0.02]]], { ...wallOf, snap: { t: 0.05 } });
    s.use('white').slab([
      [[0.29, -0.31, -0.04], [0.28, -0.32, -0.2], [0.22, -0.29, -0.38]],
      [[0.55, 0.0, 0.0], [0.54, 0.0, -0.2], [0.45, 0.0, -0.43]],
      [[0.57, 0.42, 0.02], [0.56, 0.5, -0.18], [0.46, 0.38, -0.44]]], { ...wallOf, snap: { t: 0.09 } });
  });
  s.use('celadon').slab([
    [[0.24, -0.27, -0.42], [0.0, -0.34, -0.46], [-0.24, -0.27, -0.42]],
    [[0.44, 0.02, -0.45], [0.0, 0.0, -0.56], [-0.44, 0.02, -0.45]],
    [[0.42, 0.42, -0.47], [0.02, 0.52, -0.6], [-0.4, 0.33, -0.47]]], { ...wallOf, snap: { t: 0.09 } });
  s.use('brass'); for (const x of [-1, 1]) for (const z of [-0.22, 0.16]) s.at({ p: [0.575 * x, 0.12, z], r: [0, 0, -HALF * x] }, () => s.bolt(0.03));

  b('yokeRam'); ram(s, 0.05, 0.3);
  b('yokeRod'); rod(s, 0.026, 0.34);
}

function hangApron(s) {
  const slab = cast(pendant(), (p, n) => 0.58 * smooth(0.52, 0.94, Math.abs(n.x)) + 0.52 * smooth(0.64, 0.93, -p.y),
    (p, n) => n.z < -0.4 ? 1 : 0);
  slab.push(slab[0].flatMap((p) => [0.5 + p.x / 0.13, 0.5 + (p.y + 0.39) / 0.13]));
  const cheek = cast(clevis(), (p) => smooth(0.02, 0.052, p.z));
  pivots.forEach((p, i) => {
    // A pair of iron jaws stays fixed on the skirt. The brass ends of the
    // axle show even when the hanging tile is seen edge-on.
    s.on(rig.id.body, 'iron').at({ p, r: [0, APRON[i], 0] }, () => {
      s.at({ r: [0, 0, HALF] }, () => {
        s.drum(0.043, -0.19, 0.19, { segs: 14 });
        s.use('brass').hoop(0.041, 0.056, -0.101, 0.101, { segs: 12 });
      });
      for (const side of [-1, 1]) {
        s.use('iron').at({ p: [0.15 * side, 0, 0] }, () => s.emit(...cheek));
        s.use('brass').at({ p: [0.181 * side, 0, 0], r: [0, 0, HALF] }, () => s.hoop(0.036, 0.059, -0.012, 0.012, { segs: 10, flat: true }));
      }
    });
    s.ware = 1;
    s.on(rig.id[`pendant${i}`], i % 2 ? 'celadon' : 'white').at({ s: [i < 3 ? 1.1 : -1.1, 1 - 0.07 * (i % 3), 1] }, () => s.emit(...slab));
    s.ware = 0;
  });
}

/** One limb: a broad guard folded over the thigh and a cuisse under it, a bared knee, and a shin that stands on a clubbed foot. */
function limb(s, b, i, big, toe) {
  const odd = i % 2, x = i < 3 ? 1 : -1, part = { ...big, t: 0.03, pitch: 0.095, chip: 0.01 };
  b(`hip${i}`, 'iron'); hinge(s, 0.29, 0.27);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.21, h: 0.24, e: 4 }, { p: [0, -0.5, 0.02], w: 0.18, h: 0.225, e: 4 }, { p: [0, -1.1, 0.01], w: 0.14, h: 0.17, e: 4 }, { p: [0, -DIM.upper + 0.02, 0], w: 0.16, h: 0.17, e: 3.6 }], { segs: 18, steps: 3 });
  s.use('brass').lathe([[0.15, -1.27], [0.215, -1.27], [0.215, -1.19], [0.15, -1.19]], { segs: 24, flat: true, bevel: 0.01 });
  lug(s, [0, -0.84, 0.08], [0, -0.86, 0.17], 0.08);
  // Both hoses pass inside the cheek plates, then emerge at the knee. Preserve the collision hull.
  if (s.fine) cable(s, [[0.17 * x, -0.22, -0.08], [0.19 * x, -0.65, -0.15], [0.155 * x, -1.03, -0.14], [0.14 * x, -1.4, -0.11]], 0.032);
  else cable(s, [[0.18, -0.25, -0.1], [0.28, -0.65, -0.2], [0.25, -1.1, -0.2], [0.14, -1.4, -0.11]], 0.032);
  b(`guard${i}`, odd ? 'white' : 'celadon').at({ s: [1.8 * x, 1.18, 1.62] }, () => {
    s.slab([
      [[-0.13, -1.1, 0.1], [0.0, -1.24, 0.18], [0.14, -1.05, 0.08]],
      [[-0.2, -0.65, 0.12], [0.0, -0.65, 0.27], [0.21, -0.6, 0.08]],
      [[-0.17, -0.14, 0.14], [0.02, 0.0, 0.29], [0.2, 0.06, 0.1]]], { ...part, ware: 1, snap: { b: 0.09 }, mark: { u: 0.5, v: 0.55, size: 0.14 } });
    s.use(odd ? 'celadon' : 'white').slab([
      [[0.19, -0.84, 0.05], [0.2, -0.92, -0.06], [0.12, -0.78, -0.19]],
      [[0.21, -0.45, 0.06], [0.235, -0.48, -0.07], [0.15, -0.44, -0.22]],
      [[0.22, -0.1, 0.07], [0.25, 0.0, -0.06], [0.17, -0.08, -0.2]]], { ...part, ware: 1, snap: { b: 0.09 } });
    s.use('white').slab([
      [[0.07, -0.98, -0.16], [-0.06, -1.04, -0.17], [-0.16, -0.9, -0.09]],
      [[0.09, -0.5, -0.2], [-0.07, -0.52, -0.22], [-0.2, -0.5, -0.08]],
      [[0.07, -0.16, -0.19], [-0.08, -0.1, -0.2], [-0.2, -0.2, -0.06]]], { ...part, ware: 1, snap: { b: 0.1, l: 0.04 } });
  });
  s.use('brass').at({ p: [0, -0.36, 0.45], r: [HALF, 0, 0] }, () => s.bolt(0.045));

  b(`limb${i}`, 'iron'); hinge(s, 0.225, 0.25);
  for (const y of [-0.34, -0.47, -0.6]) s.at({ p: [0, y, s.fine ? -0.108 : -0.08] }, () => s.lathe([[0.14, -0.032], [0.2, -0.032], [0.2, 0.032], [0.14, 0.032]], { segs: 20, flat: true, bevel: 0.012 }));
  // The shin is a sabre: it drops from the knee, then sweeps out to the foot, thinner and blacker all the way down.
  const bow = (y) => -0.2 * Math.sin(Math.PI * clamp(-y / DIM.lower)), bent = (y, w, h, e = 4) => ({ p: [0, y, bow(y)], w, h, e });
  // The top of the sabre clears all three sprung bands as it rises over the knee.
  const along = (rows) => rows.map((r) => r.map(([px, y, z]) => [px, y, z + bow(y * 1.17) / 1.72 + (s.fine ? 0.041 * smooth(-0.92, -0.4, y) : 0)]));
  s.use('armature').loft([bent(-0.02, 0.17, 0.19, 3.6), bent(-0.7, 0.135, 0.17), bent(-1.7, 0.12, 0.155), bent(-2.82, 0.1, 0.12)], { segs: 16, steps: 5 });
  s.at({ s: [2.05 * x, 1.17, 1.72] }, () => {
    s.use(odd ? 'celadon' : 'white').slab(along([
      [[-0.055, -2.2, 0.045], [0.0, -2.42, 0.09], [0.06, -2.14, 0.04]],
      [[-0.09, -1.45, 0.06], [0.0, -1.45, 0.16], [0.095, -1.4, 0.05]],
      [[-0.13, -0.62, 0.08], [0.01, -0.6, 0.19], [0.14, -0.56, 0.06]],
      [[-0.07, -0.4, 0.13], [0.03, -0.12, 0.23], [0.12, -0.3, 0.12]]]), { ...part, pitch: 0.12, soot: (v) => smooth(0.72, 0.2, v), snap: { b: 0.05 } });
    s.use(odd ? 'white' : 'celadon').slab(along([
      [[0.08, -1.5, 0.03], [0.09, -1.6, -0.03], [0.06, -1.42, -0.08]],
      [[0.145, -0.72, 0.04], [0.16, -0.62, -0.04], [0.11, -0.7, -0.11]]]), { ...part, ware: 1, snap: { b: 0.08 } });
  });
  // A sprung socket telescopes over the shin. Only the near mesh needs the articulated shoe.
  // Keep the lighter silhouettes used for the shadow and the body volumes on the original limb.
  const sole = 3.2 - DIM.lower;
  if (s.fine) {
    s.use('iron').loft([bent(-2.66, 0.115, 0.12), bent(-2.87, 0.115, 0.125), bent(-3.11, 0.095, 0.11)], { segs: 16, steps: 2 });
    s.use('molten').at({ p: [0, -2.85, bow(-2.85)] }, () => s.lathe([[0.14, -0.067, 0.95], [0.151, 0, 0.56], [0.14, 0.06, 0.9]], { segs: 20, flat: true }));
    s.use('brass').at({ p: [0, -2.68, -0.09] }, () => s.hoop(0.10, 0.166, -0.045, 0.04, { segs: 20, flat: true, bevel: 0.012 }));
    b(`axle${i}`, 'iron').at({ r: [0, 0, HALF] }, () => {
      s.lathe([[0, -0.22], [0.12, -0.22], [0.15, -0.18], [0.15, 0.18], [0.12, 0.22], [0, 0.22]], { segs: 24, flat: true, bevel: 0.014 });
      for (const side of [-1, 1]) s.use('brass').at({ p: [0, 0.215 * side, 0], r: [side < 0 ? Math.PI : 0, 0, 0] }, () => {
        s.lathe([[0.094, 0], [0.083, 0.023], [0, 0.023]], { segs: 16, flat: true });
        s.use('iron').at({ p: [0, 0.022, 0] }, () => s.bolt(0.036));
      });
    });
    b(`shoe${i}`, 'iron').loft([{ p: [0, 0.48, 0], w: 0.13, h: 0.14, e: 4 }, { p: [0, 0.27, 0], w: 0.18, h: 0.19, e: 4 }, { p: [0, 0.075, 0], w: 0.24, h: 0.24, e: 4 }], { segs: 16, steps: 3 });
    for (const a of [0, 2.2, -2.2]) {
      const reach = 0.41 + 0.043 * Math.sin(i * 5 + a * 2);
      s.at({ r: [0, a + x * 0.08 * odd, 0], s: [1, 1, reach / 0.41] }, () => s.emit(...toe));
    }
  } else {
    s.use('molten').at({ p: [0, sole, bow(-2.85)] }, () => s.lathe([[0.1, -2.72, 1], [0.165, -2.64, 0.5], [0.15, -2.56, 0.7], [0.08, -2.46, 1]], { segs: 12 }));
    s.use('iron').loft([{ p: [0, -2.46 + sole, bow(-2.66)], w: 0.115, h: 0.13, e: 5 }, { p: [0, -2.72 + sole, bow(-2.92)], w: 0.15, h: 0.16, e: 4 }, { p: [0, -2.98 + sole, 0], w: 0.215, h: 0.225, e: 4 }, { p: [0, -DIM.lower + 0.08, 0], w: 0.23, h: 0.24, e: 4 }], { segs: 16, steps: 3 });
    for (const a of [0, 2.2, -2.2]) s.at({ r: [0, a, 0] }, () => s.loft([{ p: [0, -2.74 + sole, 0.1], w: 0.07, h: 0.07, e: 4 }, { p: [0, -2.95 + sole, 0.3], w: 0.06, h: 0.07, e: 4 }, { p: [0, -3.16 + sole, 0.43], w: 0.03, h: 0.03, e: 4 }], { segs: 7, steps: 2 }));
  }

  b(`ram${i}`); ram(s, 0.085, 0.58);
  b(`rod${i}`); rod(s, 0.045, 0.8);

  if (s.fine) return;
  // The simple slab for the distant silhouette and hit volume.
  s.on(rig.id[`tile${i}`]).at({ r: [0, LEGS[i] + 0.5, 0], s: [1.45, 0.95, 1.3] }, () => {
    s.use(odd ? 'celadon' : 'white').slab([
      [[-0.12, -0.78, 0.05], [0.02, -0.9, 0.1], [0.14, -0.66, 0.04]],
      [[-0.21, -0.38, 0.08], [0.0, -0.38, 0.14], [0.21, -0.36, 0.07]],
      [[-0.23, 0.05, 0.0], [0.0, 0.07, 0.05], [0.23, 0.05, 0.0]]], { ...part, ware: 1, snap: { b: 0.1 }, mark: { u: 0.5, v: 0.5, size: 0.14 } });
    s.on(rig.id[`tile${i}`], 'iron').at({ r: [0, 0, HALF] }, () => s.drum(0.03, -0.17, 0.17, { segs: 14 }));
  });
}
