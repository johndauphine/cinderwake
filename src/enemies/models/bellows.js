/**
 * Bellows: a hunched furnace on pillar legs, 2.7 m. Raked slabs climb over its back higher than its head, which is
 * sunk between the shoulders as a small cleft visor. A wide louvred firebox fills the front; the armour round it
 * parts as it draws breath. Right arm ends in a forked burner, left arm in a slab ram. The louvred vent on its back
 * is the weak point.
 * Humanoid skeleton with an identity bind pose.
 */
import { Rig } from '../pose.js';
import { HALF, forward, rod, ram, hinge, cable, lug } from './parts.js';

export const DIM = { hip: 0.33, thigh: 0.46, shin: 0.45, ankle: 0.17, upper: 0.5, fore: 0.52, stand: 1.12 };

export const rig = new Rig()
  .bone('hips', null)
  .bone('spine', 'hips', [0, 0.14, 0])
  .bone('chest', 'spine', [0, 0.34, 0])
  .bone('neck', 'chest', [0, 0.3, 0.3])
  .bone('head', 'neck', [0, 0.05, 0.06])
  .bone('brow', 'head', [0, 0.12, -0.04]);
for (const [k, x] of [['L', 1], ['R', -1]]) {
  rig.bone(`upperArm${k}`, 'chest', [0.72 * x, 0.32, -0.02])
    .bone(`lowerArm${k}`, `upperArm${k}`, [0, -DIM.upper, 0])
    .bone(`hand${k}`, `lowerArm${k}`, [0, -DIM.fore, 0])
    .bone(`upperLeg${k}`, 'hips', [DIM.hip * x, -0.04, 0])
    .bone(`lowerLeg${k}`, `upperLeg${k}`, [0, -DIM.thigh, 0])
    .bone(`foot${k}`, `lowerLeg${k}`, [0, -DIM.shin, 0])
    .bone(`ram${k}`, `upperLeg${k}`, [0.05 * x, -0.08, -0.14])
    .bone(`rod${k}`, `lowerLeg${k}`, [0.05 * x, -0.16, -0.14])
    .bone(`armRam${k}`, `upperArm${k}`, [-0.03 * x, -0.1, 0.11])
    .bone(`armRod${k}`, `lowerArm${k}`, [-0.03 * x, -0.14, 0.12]);
}
// The breathing front: apron above and below the fire, flanks to either side, bars across it.
rig.bone('apron', 'spine', [0, 0, 0], { hp: 190, part: 'belly' })
  .bone('flankL', 'spine', [0.36, 0.1, 0])
  .bone('flankR', 'spine', [-0.36, 0.1, 0])
  .bone('bars', 'spine', [0, 0.14, 0.4])
  .bone('vent', 'chest', [0, 0.02, -0.52])
  .bone('mask', 'head', [0, 0, 0], { hp: 70, part: 'head' })
  .bone('padL', 'upperArmL', [0, 0, 0], { hp: 110, part: 'armL' })
  .bone('padR', 'upperArmR', [0, 0, 0], { hp: 110, part: 'armR' })
  .bone('hump', 'chest', [0, 0, 0], { hp: 120, part: 'back' });
for (const k of ['L', 'R']) {
  rig.bone(`sleeve${k}`, `lowerArm${k}`, [0, 0, 0], { hp: 80, part: `arm${k}` })
    .bone(`cuisse${k}`, `upperLeg${k}`, [0, 0, 0], { hp: 90, part: `leg${k}` })
    .bone(`greave${k}`, `lowerLeg${k}`, [0, 0, 0], { hp: 90, part: `leg${k}` });
}

const rivet = (s, p, r, size = 0.02) => s.use('brass').at({ p, r }, () => s.bolt(size));

export function sculpt(s) {
  const b = (n, mat) => s.on(rig.id[n], mat);
  const mirrored = (fn) => s.at({ s: [-1, 1, 1] }, fn);

  b('hips', 'iron').loft([{ p: [-0.38, -0.04, 0], w: 0.1, h: 0.11, e: 4 }, { p: [-0.15, 0.0, 0], w: 0.12, h: 0.16, e: 4 }, { p: [0.15, 0.0, 0], w: 0.12, h: 0.16, e: 4 }, { p: [0.38, -0.04, 0], w: 0.1, h: 0.11, e: 4 }], { segs: 22, steps: 4 });
  s.use('armature').lathe([[0, 0.08], [0.27, 0.08], [0.27, 0.12], [0.22, 0.13], [0.22, 0.18], [0, 0.18]], { segs: 32, bevel: 0.008 });
  s.at({ p: [0, 0.12, 0] }, () => s.bolts(12, 0.245, 0.014));
  // One long tongue of armour hangs off centre between the legs.
  s.use('celadon').slab([
    [[-0.08, -0.36, 0.2], [0.02, -0.44, 0.235], [0.1, -0.3, 0.2]],
    [[-0.13, -0.14, 0.2], [0.02, -0.14, 0.245], [0.15, -0.14, 0.2]],
    [[-0.14, 0.05, 0.16], [0.02, 0.06, 0.2], [0.16, 0.05, 0.16]]], { t: 0.026, pitch: 0.04, snap: { b: 0.07 } });

  furnace(s, b);
  shoulders(s, b, mirrored);
  head(s, b);
  for (const [k, x] of [['L', 1], ['R', -1]]) { leg(s, b, k, x); arm(s, b, k, x); }
}

function furnace(s, b) {
  // Slag bed inside an iron box: corner posts, lintel and sill, with the fire standing well back from the grate.
  b('spine', 'molten').loft([{ p: [0, -0.12, 0], w: 0.3, h: 0.24, e: 4 }, { p: [0, 0.05, 0.02], w: 0.38, h: 0.3, e: 4 }, { p: [0, 0.3, 0], w: 0.37, h: 0.29, e: 4 }, { p: [0, 0.52, -0.04], w: 0.28, h: 0.22, e: 4 }], { segs: 34, steps: 4 });
  s.use('iron');
  for (const x of [-1, 1]) for (const z of [-0.3, 0.33]) s.loft([{ p: [0.3 * x, -0.16, z * 0.8], w: 0.04, h: 0.045, e: 6 }, { p: [0.4 * x, 0.1, z], w: 0.042, h: 0.05, e: 6 }, { p: [0.38 * x, 0.36, z * 0.95], w: 0.042, h: 0.05, e: 6 }, { p: [0.28 * x, 0.6, z * 0.65], w: 0.04, h: 0.045, e: 6 }], { segs: 12, steps: 3 });
  s.loft([{ p: [-0.38, 0.33, 0.35], w: 0.045, h: 0.04, e: 6 }, { p: [0, 0.35, 0.44], w: 0.05, h: 0.045, e: 6 }, { p: [0.38, 0.33, 0.35], w: 0.045, h: 0.04, e: 6 }], { segs: 12, steps: 4, up: [0, 1, 0] });
  s.loft([{ p: [-0.38, -0.05, 0.34], w: 0.05, h: 0.035, e: 6 }, { p: [0, -0.06, 0.45], w: 0.06, h: 0.04, e: 6 }, { p: [0.38, -0.05, 0.34], w: 0.05, h: 0.035, e: 6 }], { segs: 12, steps: 4, up: [0, 1, 0] });
  s.use('armature').loft([{ p: [0, -0.14, -0.3], w: 0.27, h: 0.05, e: 6 }, { p: [0, 0.16, -0.38], w: 0.36, h: 0.06, e: 6 }, { p: [0, 0.5, -0.32], w: 0.3, h: 0.05, e: 6 }], { segs: 22, steps: 3 });

  // Grate: tilted louvres, the middle one torn short, behind a single strut set off centre.
  b('bars', 'iron');
  const slat = (y, x0, x1, tilt) => s.at({ p: [0, y, 0.01], r: [0.6, 0, tilt] }, () => {
    const mid = (x0 + x1) / 2, back = (x) => -Math.abs(x) * 0.2;
    s.loft([x0, mid, x1].map((x) => ({ p: [x, 0, back(x)], w: 0.012, h: 0.046, e: 6 })), { segs: 10, steps: 3 });
  });
  slat(0.115, -0.33, 0.33, 0.02); slat(0.0, -0.33, 0.05, -0.05); slat(-0.115, -0.33, 0.33, -0.015);
  s.loft([{ p: [0.13, -0.2, -0.05], w: 0.024, h: 0.026, e: 6 }, { p: [0.1, 0.2, -0.05], w: 0.024, h: 0.026, e: 6 }], { segs: 10, steps: 2 });

  // Apron: a deep brow slab over the fire and a split sill under it.
  b('apron', 'white').slab([
    [[-0.45, 0.3, 0.27], [-0.17, 0.27, 0.5], [0.16, 0.31, 0.51], [0.45, 0.35, 0.27]],
    [[-0.47, 0.47, 0.24], [-0.17, 0.47, 0.53], [0.17, 0.49, 0.53], [0.47, 0.51, 0.24]],
    [[-0.38, 0.68, 0.14], [-0.15, 0.68, 0.36], [0.15, 0.7, 0.36], [0.38, 0.72, 0.14]]], { t: 0.036, pitch: 0.045, chip: 0.008, snap: { b: 0.05 }, mark: { u: 0.32, v: 0.5, size: 0.16 } });
  s.use('celadon').slab([
    [[-0.31, -0.24, 0.25], [-0.17, -0.3, 0.37], [-0.03, -0.24, 0.41]],
    [[-0.45, -0.02, 0.27], [-0.22, -0.03, 0.47], [-0.02, -0.05, 0.52]]], { t: 0.034, pitch: 0.045, chip: 0.008, snap: { b: 0.05 } });
  s.use('white').slab([
    [[0.02, -0.18, 0.41], [0.18, -0.27, 0.37], [0.31, -0.2, 0.25]],
    [[0.03, -0.06, 0.52], [0.22, -0.08, 0.47], [0.45, -0.03, 0.27]]], { t: 0.034, pitch: 0.045, chip: 0.008, snap: { b: 0.08, l: 0.03 } });
  for (const [x, y, z] of [[-0.28, 0.4, 0.44], [0.29, 0.43, 0.43], [-0.2, -0.1, 0.46], [0.24, -0.12, 0.45]]) rivet(s, [x, y, z], [HALF, 0, -x * 1.9], 0.022);

  // Flanks: three lames a side, each hanging over the one below. The right side has lost its middle one.
  const flank = (y, wide, z0, z1, o) => s.slab([
    [[wide + 0.09, y - 0.02, z0], [wide + 0.14, y - 0.05, (z0 + z1) / 2], [wide + 0.07, y, z1]],
    [[wide, y + 0.23, z0 * 0.9], [wide + 0.05, y + 0.24, (z0 + z1) / 2], [wide - 0.02, y + 0.22, z1 * 0.9]]], { t: 0.03, pitch: 0.045, chip: 0.008, ...o });
  b('flankL', 'celadon'); flank(-0.34, -0.03, 0.2, -0.24, { snap: { b: 0.05 } });
  s.use('white'); flank(-0.16, 0.06, 0.26, -0.3, { mark: { u: 0.4, v: 0.5, size: 0.13 } });
  s.use('celadon'); flank(0.05, 0.08, 0.24, -0.3, { snap: { r: 0.05 } });
  b('flankR').at({ s: [-1, 1, 1] }, () => {
    s.use('white'); flank(-0.33, -0.02, 0.21, -0.25, { snap: { b: 0.09, l: 0.04 } });
    s.use('white'); flank(0.05, 0.08, 0.25, -0.31, { snap: { b: 0.05 } });
  });
}

function shoulders(s, b, mirrored) {
  b('chest', 'iron').loft([{ p: [-0.72, 0.32, -0.02], w: 0.085, h: 0.095, e: 4 }, { p: [-0.35, 0.36, -0.06], w: 0.08, h: 0.13, e: 4 }, { p: [0.35, 0.36, -0.06], w: 0.08, h: 0.13, e: 4 }, { p: [0.72, 0.32, -0.02], w: 0.085, h: 0.095, e: 4 }], { segs: 20, steps: 4 });
  s.use('armature').loft([{ p: [0, 0.18, -0.12], w: 0.36, h: 0.24, e: 5 }, { p: [0, 0.42, -0.14], w: 0.33, h: 0.24, e: 5 }, { p: [0, 0.66, -0.2], w: 0.2, h: 0.15, e: 5 }], { segs: 26, steps: 3 });
  s.use('iron').loft([{ p: [0, 0.16, 0.02], w: 0.1, h: 0.09, e: 4 }, { p: [0, 0.24, 0.2], w: 0.1, h: 0.085, e: 4 }, { p: [0, 0.3, 0.3], w: 0.09, h: 0.07, e: 4 }], { segs: 18, steps: 3 });
  // Flues: square iron ducts raked back through the hump, slotted so the fire shows down their sides.
  for (const [x, h, lean] of [[0.3, 1.02, 0.1], [-0.26, 0.86, -0.07]]) {
    s.use('iron').loft([{ p: [x, 0.42, -0.24], w: 0.075, h: 0.085, e: 7 }, { p: [x + lean * 0.5, 0.72, -0.38], w: 0.066, h: 0.076, e: 7 }, { p: [x + lean, h, -0.56], w: 0.056, h: 0.064, e: 7 }], { segs: 18, steps: 3 });
    s.use('molten');
    for (let i = 0; i < 3; i++) { const t = 0.35 + i * 0.2, y = 0.42 + (h - 0.42) * t, z = -0.24 - 0.32 * t; for (const e of [-1, 1]) s.loft([{ p: [x + lean * t + e * 0.068, y, z + 0.03], w: 0.004, h: 0.012, e: 4 }, { p: [x + lean * t + e * 0.068, y + 0.02, z - 0.04], w: 0.004, h: 0.012, e: 4 }], { segs: 6, steps: 2 }); }
  }
  s.use('iron').tube([[-0.24, 0.2, -0.42], [-0.44, 0.34, -0.4], [-0.62, 0.42, -0.24], [-0.7, 0.38, -0.08]], 0.034, { sides: 10, steps: 5 });
  cable(s, [[0.3, 0.1, -0.44], [0.46, 0.2, -0.42], [0.58, 0.34, -0.26], [0.66, 0.34, -0.1]], 0.018);

  // Hump: raked slabs stepping up and over, parted down the middle where the vent sits.
  const big = { t: 0.036, pitch: 0.05, chip: 0.009 };
  b('hump', 'white').slab([
    [[0.55, -0.16, -0.26], [0.4, -0.22, -0.42], [0.235, -0.16, -0.5]],
    [[0.62, 0.18, -0.3], [0.44, 0.18, -0.52], [0.23, 0.2, -0.6]],
    [[0.54, 0.5, -0.12], [0.38, 0.54, -0.34], [0.1, 0.56, -0.44]]], { ...big, snap: { b: 0.07 }, mark: { u: 0.45, v: 0.55, size: 0.16 } });
  mirrored(() => s.use('celadon').slab([
    [[0.54, -0.06, -0.26], [0.4, -0.12, -0.42], [0.235, -0.04, -0.5]],
    [[0.61, 0.2, -0.3], [0.44, 0.2, -0.52], [0.23, 0.22, -0.6]],
    [[0.5, 0.42, -0.14], [0.38, 0.46, -0.33], [0.16, 0.48, -0.42]]], { ...big, snap: { b: 0.1, t: 0.05 } }));
  s.use('celadon').slab([
    [[0.33, 0.33, -0.58], [0.02, 0.27, -0.68], [-0.27, 0.35, -0.58]],
    [[0.37, 0.7, -0.4], [0.04, 0.76, -0.5], [-0.28, 0.7, -0.4]],
    [[0.24, 0.9, -0.06], [0.05, 0.98, -0.06], [-0.18, 0.86, -0.08]]], { ...big, snap: { b: 0.05, t: 0.08 } });
  s.use('white').slab([
    [[0.5, 0.45, -0.26], [0.34, 0.62, -0.3], [0.12, 0.66, -0.3]],
    [[0.5, 0.48, 0.06], [0.33, 0.68, 0.08], [0.14, 0.74, 0.06]],
    [[0.42, 0.42, 0.26], [0.28, 0.55, 0.3], [0.17, 0.6, 0.26]]], { ...big, snap: { t: 0.06 } });
  mirrored(() => s.slab([
    [[0.48, 0.44, -0.24], [0.34, 0.6, -0.28], [0.13, 0.64, -0.28]],
    [[0.44, 0.44, 0.16], [0.3, 0.58, 0.2], [0.17, 0.64, 0.16]]], { ...big, snap: { t: 0.1, l: 0.04 } }));
  rivet(s, [0.42, 0.12, -0.55], [-HALF, 0, -0.5], 0.026); rivet(s, [-0.43, 0.14, -0.55], [-HALF, 0, 0.5], 0.026);

  // Vent: louvres over raw heat, in an iron throat that stands proud of the hump.
  forward(b('vent', 'molten'), [0, 0, 0], () => s.lathe([[0, -0.08], [0.13, -0.08], [0.13, 0.03], [0, 0.03]], { segs: 24 }));
  s.use('iron').at({ r: [-HALF, 0, 0] }, () => { s.hoop(0.135, 0.19, -0.06, 0.11, { segs: 8, bevel: 0.01 }); s.at({ p: [0, 0.11, 0] }, () => s.bolts(8, 0.165, 0.012)); });
  for (let i = -2; i <= 2; i++) s.use('armature').at({ p: [0, i * 0.05, -0.075], r: [0.6, 0, 0] }, () => s.loft([{ p: [-0.13 * Math.cos(i * 0.42), 0, 0], w: 0.005, h: 0.026, e: 4 }, { p: [0.13 * Math.cos(i * 0.42), 0, 0], w: 0.005, h: 0.026, e: 4 }], { segs: 8, steps: 2 }));
}

/** A small cleft visor: two cheeks that meet in a keel, and a brow that lifts off the fire before each gout. */
function head(s, b) {
  b('neck', 'iron').loft([{ p: [0, -0.06, -0.06], w: 0.1, h: 0.08, e: 4 }, { p: [0, 0.02, 0.02], w: 0.085, h: 0.07, e: 4 }, { p: [0, 0.06, 0.06], w: 0.08, h: 0.07, e: 4 }], { segs: 16, steps: 2 });
  b('head', 'molten').loft([{ p: [0, -0.04, 0.02], w: 0.08, h: 0.07, e: 3 }, { p: [0, 0.06, 0.03], w: 0.105, h: 0.085, e: 3 }, { p: [0, 0.12, -0.01], w: 0.07, h: 0.05, e: 3 }], { segs: 20, steps: 3 });
  s.use('iron').loft([{ p: [0, -0.06, -0.07], w: 0.12, h: 0.035, e: 4 }, { p: [0, 0.06, -0.09], w: 0.13, h: 0.035, e: 4 }, { p: [0, 0.16, -0.07], w: 0.1, h: 0.03, e: 4 }], { segs: 16, steps: 2 });
  for (const x of [-1, 1]) s.loft([{ p: [0.135 * x, -0.03, -0.05], w: 0.02, h: 0.05, e: 4 }, { p: [0.145 * x, 0.1, -0.02], w: 0.018, h: 0.05, e: 4 }], { segs: 10, steps: 2 });
  b('mask', 'white').slab([
    [[-0.12, -0.12, 0.05], [-0.05, -0.16, 0.18], [-0.012, -0.15, 0.2]],
    [[-0.175, 0.045, 0.0], [-0.07, 0.03, 0.2], [-0.018, 0.0, 0.235]]], { t: 0.022, pitch: 0.03, snap: { b: 0.03 } });
  s.use('celadon').slab([
    [[0.02, -0.1, 0.205], [0.06, -0.13, 0.18], [0.12, -0.09, 0.05]],
    [[0.026, -0.01, 0.235], [0.08, 0.055, 0.2], [0.175, 0.08, 0.0]]], { t: 0.022, pitch: 0.03, snap: { b: 0.05 } });
  b('brow', 'white').slab([
    [[-0.19, -0.045, 0.03], [0.0, -0.065, 0.285], [0.19, -0.005, 0.03]],
    [[-0.17, 0.05, -0.02], [0.005, 0.075, 0.15], [0.17, 0.08, -0.02]],
    [[-0.1, 0.11, -0.12], [0.01, 0.15, -0.06], [0.11, 0.13, -0.12]]], { t: 0.024, pitch: 0.03, snap: { b: 0.02, t: 0.03 }, mark: { u: 0.3, v: 0.5, size: 0.07 } });
  s.use('iron').loft([{ p: [0, 0.02, -0.06], w: 0.03, h: 0.03, e: 4 }, { p: [0, 0.05, 0.05], w: 0.03, h: 0.02, e: 4 }], { segs: 10, steps: 2, up: [0, 1, 0] });
}

function leg(s, b, k, x) {
  const outside = (fn) => s.at({ s: [x, 1, 1] }, fn), big = { t: 0.027, pitch: 0.045, chip: 0.007 };
  b(`upperLeg${k}`, 'iron'); hinge(s, 0.12, 0.11);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.09, h: 0.1, e: 3.8 }, { p: [0, -0.2, 0.01], w: 0.075, h: 0.09, e: 4 }, { p: [0, -DIM.thigh + 0.02, 0], w: 0.075, h: 0.085, e: 3.6 }], { segs: 18 });
  lug(s, [0.04 * x, -0.07, -0.04], [0.05 * x, -0.08, -0.14], 0.036);
  b(`cuisse${k}`); outside(() => {
    s.use('white').slab([
      [[-0.1, -0.36, 0.13], [0.06, -0.41, 0.19], [0.19, -0.34, 0.02], [0.14, -0.28, -0.13]],
      [[-0.12, -0.18, 0.16], [0.07, -0.18, 0.22], [0.22, -0.16, 0.02], [0.16, -0.14, -0.15]],
      [[-0.09, 0.0, 0.15], [0.07, 0.04, 0.2], [0.21, 0.05, 0.02], [0.15, 0.02, -0.13]]], { ...big, snap: x > 0 ? { b: 0.05 } : { b: 0.11, l: 0.04 } });
    rivet(s, [0.205, -0.08, 0.04], [0, 0, -HALF]);
  });
  b(`lowerLeg${k}`, 'iron'); hinge(s, 0.105, 0.11);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.075, h: 0.08, e: 3.6 }, { p: [0, -0.22, 0], w: 0.068, h: 0.076, e: 4 }, { p: [0, -DIM.shin + 0.02, 0], w: 0.08, h: 0.08, e: 3.6 }], { segs: 18 });
  lug(s, [0.04 * x, -0.15, -0.04], [0.05 * x, -0.16, -0.14], 0.032);
  // Greaves are straight buttresses: square shoulders at the knee, no flare at the foot.
  b(`greave${k}`); outside(() => {
    s.use('celadon').slab([
      [[-0.13, -0.42, 0.05], [-0.08, -0.45, 0.155], [0.08, -0.45, 0.155], [0.13, -0.42, 0.03]],
      [[-0.14, -0.2, 0.04], [-0.09, -0.2, 0.17], [0.09, -0.2, 0.17], [0.15, -0.2, 0.02]],
      [[-0.13, -0.05, 0.05], [-0.09, 0.08, 0.175], [0.09, 0.13, 0.175], [0.15, 0.02, 0.02]]], { ...big, snap: { t: 0.03, b: x > 0 ? 0.02 : 0.08 }, mark: { u: 0.5, v: 0.5, size: 0.12 } });
    s.use('white').slab([
      [[0.155, -0.36, 0.06], [0.17, -0.4, -0.03], [0.12, -0.33, -0.12]],
      [[0.17, -0.06, 0.06], [0.185, -0.03, -0.03], [0.135, -0.06, -0.12]]], { ...big, snap: { b: 0.06 } });
    rivet(s, [0.175, -0.12, 0.02], [0, 0, -HALF]);
  });
  // Foot: an iron sole with two splayed toes, and one slab over the instep.
  b(`foot${k}`, 'iron').loft([{ p: [0, 0.03, -0.02], w: 0.1, h: 0.1, e: 4 }, { p: [0, -0.07, 0.0], w: 0.12, h: 0.13, e: 4 }, { p: [0, -0.15, 0.0], w: 0.15, h: 0.17, e: 5 }], { segs: 20, steps: 2 });
  for (const t of [-1, 1]) s.loft([{ p: [0.05 * t, -0.1, 0.08], w: 0.06, h: 0.06, e: 5 }, { p: [0.09 * t, -0.125, 0.22], w: 0.058, h: 0.042, e: 5 }, { p: [0.115 * t, -0.152, 0.33], w: 0.036, h: 0.016, e: 5 }], { segs: 14, steps: 3, up: [0, 1, 0] });
  s.loft([{ p: [0, -0.11, -0.1], w: 0.075, h: 0.05, e: 5 }, { p: [0, -0.145, -0.23], w: 0.05, h: 0.022, e: 5 }], { segs: 12, steps: 3, up: [0, 1, 0] });
  s.use('white').slab([
    [[-0.13, -0.1, 0.23], [0.0, -0.06, 0.27], [0.13, -0.1, 0.23]],
    [[-0.15, -0.08, 0.1], [0.0, 0.0, 0.14], [0.15, -0.08, 0.1]]], { ...big, t: 0.022, snap: { b: 0.03 } });
  b(`ram${k}`); ram(s, 0.034, 0.18);
  b(`rod${k}`); rod(s, 0.018, 0.39);
}

function arm(s, b, k, x) {
  const outside = (fn) => s.at({ s: [x, 1, 1] }, fn), big = { t: 0.03, pitch: 0.048, chip: 0.008 };
  b(`upperArm${k}`, 'iron'); hinge(s, 0.125, 0.13);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.085, h: 0.095, e: 3.8 }, { p: [0, -0.24, 0], w: 0.07, h: 0.085, e: 4 }, { p: [0, -DIM.upper + 0.02, 0], w: 0.075, h: 0.08, e: 3.6 }], { segs: 18 });
  for (const y of [-0.3, -0.36, -0.42]) s.use('iron').at({ p: [0, y, 0] }, () => s.hoop(0.06, 0.1, -0.014, 0.014, { segs: 8, bevel: 0.006 }));
  lug(s, [-0.02 * x, -0.1, 0.04], [-0.03 * x, -0.1, 0.11], 0.032);
  // Shoulders: stacked lames, the top one standing up as a broken edge on the left only.
  b(`pad${k}`); outside(() => {
    s.use('celadon').slab([
      [[0.1, -0.34, 0.2], [0.2, -0.4, 0.0], [0.1, -0.32, -0.2]],
      [[0.12, -0.13, 0.23], [0.245, -0.14, 0.0], [0.12, -0.12, -0.23]]], { ...big, snap: { b: x > 0 ? 0.06 : 0.12 } });
    s.use('white').slab([
      [[0.1, -0.16, 0.26], [0.27, -0.19, 0.0], [0.1, -0.15, -0.26]],
      [[0.04, 0.05, 0.24], [0.21, 0.07, 0.0], [0.04, 0.06, -0.24]],
      x > 0 ? [[0.0, 0.2, 0.16], [0.12, 0.33, -0.03], [0.0, 0.24, -0.2]] : [[-0.12, 0.1, 0.17], [-0.03, 0.17, 0.0], [-0.12, 0.11, -0.17]]], { ...big, snap: x > 0 ? { t: 0.07 } : { r: 0.05 }, mark: { u: 0.3, v: 0.4, size: 0.14 } });
    lug(s, [0.02, 0.0, 0], [0.2, 0.0, 0], 0.05);
  });
  b(`lowerArm${k}`, 'iron'); hinge(s, 0.095, 0.1);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.07, h: 0.075, e: 3.6 }, { p: [0, -0.26, 0], w: 0.062, h: 0.068, e: 4 }, { p: [0, -DIM.fore + 0.02, 0], w: 0.075, h: 0.075, e: 3.6 }], { segs: 18 });
  lug(s, [-0.02 * x, -0.14, 0.03], [-0.03 * x, -0.14, 0.12], 0.028);
  b(`sleeve${k}`); outside(() => s.use(x > 0 ? 'white' : 'celadon').slab([
    [[0.02, -0.46, 0.13], [0.13, -0.48, 0.07], [0.14, -0.46, -0.05], [0.04, -0.44, -0.13]],
    [[0.03, -0.26, 0.15], [0.15, -0.26, 0.08], [0.16, -0.25, -0.06], [0.05, -0.24, -0.15]],
    [[0.02, -0.08, 0.13], [0.13, -0.03, 0.08], [0.15, 0.09, -0.07], [0.05, 0.02, -0.15]]], { ...big, t: 0.025, snap: x > 0 ? { b: 0.04 } : { b: 0.09 } }));
  if (x > 0) slabRam(s, b); else burner(s, b);
  b(`armRam${k}`); ram(s, 0.03, 0.2);
  b(`armRod${k}`); rod(s, 0.016, 0.37);
}

/** Left hand: a block of fired stone clamped in an iron yoke. */
function slabRam(s, b) {
  b('handL', 'iron').loft([{ p: [0, 0.04, 0], w: 0.1, h: 0.1, e: 4 }, { p: [0, -0.06, 0], w: 0.13, h: 0.14, e: 5 }, { p: [0, -0.1, 0], w: 0.12, h: 0.15, e: 5 }], { segs: 20, steps: 2 });
  for (const z of [-1, 1]) s.loft([{ p: [0, -0.06, 0.13 * z], w: 0.075, h: 0.028, e: 5 }, { p: [0, -0.22, 0.185 * z], w: 0.07, h: 0.03, e: 5 }, { p: [0, -0.33, 0.165 * z], w: 0.05, h: 0.022, e: 5 }], { segs: 12, steps: 3 });
  s.use('armature').loft([{ p: [0, -0.09, 0], w: 0.09, h: 0.12, e: 6 }, { p: [0, -0.22, 0], w: 0.13, h: 0.15, e: 6 }, { p: [0, -0.35, 0.01], w: 0.115, h: 0.13, e: 6 }, { p: [0, -0.38, 0.01], w: 0.08, h: 0.1, e: 6 }], { segs: 20, steps: 3 });
  const face = { t: 0.03, pitch: 0.045, chip: 0.01 };
  for (const x of [1, -1]) s.at({ s: [x, 1, 1] }, () => s.use(x > 0 ? 'white' : 'celadon').slab([
    [[0.12, -0.4, 0.14], [0.165, -0.42, 0.0], [0.12, -0.38, -0.14]],
    [[0.14, -0.12, 0.15], [0.18, -0.1, 0.0], [0.14, -0.13, -0.15]]], { ...face, snap: { b: 0.05, t: x > 0 ? 0 : 0.05 } }));
  for (const z of [-1, 1]) rivet(s, [0, -0.2, 0.21 * z], [HALF * z, 0, 0], 0.024);
}

/** Right hand: a forked burner. Two iron jaws throw the flame along the forearm, -Y. */
function burner(s, b) {
  b('handR', 'iron').loft([{ p: [0, 0.04, 0], w: 0.095, h: 0.1, e: 5 }, { p: [0, -0.05, 0], w: 0.11, h: 0.13, e: 6 }, { p: [0, -0.16, 0], w: 0.09, h: 0.11, e: 6 }], { segs: 20, steps: 2 });
  s.use('molten').loft([{ p: [0, -0.15, 0], w: 0.06, h: 0.085, e: 5 }, { p: [0, -0.26, 0], w: 0.04, h: 0.06, e: 4 }], { segs: 16, steps: 2 });
  s.use('iron');
  for (const z of [-1, 1]) {
    s.loft([{ p: [0, -0.1, 0.11 * z], w: 0.085, h: 0.03, e: 6 }, { p: [0, -0.24, 0.135 * z], w: 0.075, h: 0.032, e: 6 }, { p: [0, -0.36, 0.12 * z], w: 0.055, h: 0.026, e: 6 }, { p: [0, -0.46 - 0.04 * z, 0.075 * z], w: 0.024, h: 0.014, e: 5 }], { segs: 14, steps: 3 });
    s.loft([{ p: [0.085 * z, -0.12, 0], w: 0.018, h: 0.05, e: 5 }, { p: [0.08 * z, -0.28, 0], w: 0.014, h: 0.034, e: 5 }], { segs: 10, steps: 2 });
  }
  s.use('white').slab([
    [[-0.13, -0.33, 0.07], [-0.14, -0.36, 0.17], [0.0, -0.4, 0.2], [0.12, -0.3, 0.16]],
    [[-0.13, -0.08, 0.06], [-0.13, -0.05, 0.16], [0.0, -0.03, 0.19], [0.12, -0.08, 0.15]]], { t: 0.026, pitch: 0.045, chip: 0.008, snap: { b: 0.06 } });
  s.use('iron').tube([[-0.02, 0.06, -0.12], [-0.03, -0.04, -0.17], [-0.01, -0.13, -0.15], [0, -0.18, -0.1]], 0.026, { sides: 9, steps: 4 });
}
