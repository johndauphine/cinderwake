/**
 * Bellows: a hunched furnace on pillar legs, 2.7 m. Raked slabs climb over its back higher than its head, a wide low
 * hood thrust out ahead of the chest. One breastplate runs slantwise from hip to shoulder above an open firebox with
 * upright bars; the armour round it parts as it draws breath. Right arm ends in a forked burner, left arm in a slab
 * ram. The louvred vent on its back is the weak point.
 * Humanoid skeleton with an identity bind pose.
 */
import { Rig } from '../pose.js';
import { chimney } from '../kiln.js';
import { HALF, forward, rod, ram, hinge, cable, lug, cast } from './parts.js';

export const DIM = { hip: 0.33, thigh: 0.46, shin: 0.45, ankle: 0.17, upper: 0.5, fore: 0.52, stand: 1.12 };

export const rig = new Rig()
  .bone('hips', null)
  .bone('spine', 'hips', [0, 0.14, 0])
  .bone('chest', 'spine', [0, 0.34, 0])
  .bone('neck', 'chest', [-0.03, 0.27, 0.42])
  .bone('head', 'neck', [0, 0.03, 0.15])
  .bone('brow', 'head', [0, 0.05, -0.1]);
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
// The breathing front: breastplate above the fire, sill below, flanks to either side, bars before it.
rig.bone('apron', 'spine', [0, 0, 0], { hp: 120, part: 'belly' })
  .bone('apronL', 'spine', [0, 0, 0], { hp: 100, part: 'belly' })
  .bone('sill', 'spine', [0, 0, 0], { hp: 80, part: 'hips' })
  .bone('flankL', 'spine', [0.36, 0.1, 0])
  .bone('flankR', 'spine', [-0.36, 0.1, 0])
  .bone('bars', 'spine', [0, 0.14, 0.4])
  .bone('vent', 'chest', [0, 0.02, -0.52])
  .bone('mask', 'head', [0, 0, 0], { hp: 70, part: 'head' })
  .bone('padL', 'upperArmL', [0, 0, 0], { hp: 110, part: 'armL' })
  .bone('padR', 'upperArmR', [0, 0, 0], { hp: 110, part: 'armR' })
  .bone('humpL', 'chest', [0, 0, 0], { hp: 70, part: 'back' })
  .bone('humpR', 'chest', [0, 0, 0], { hp: 70, part: 'back' })
  .bone('ridge', 'chest', [0, 0, 0], { hp: 70, part: 'back' })
  .bone('yokeL', 'chest', [0, 0, 0], { hp: 60, part: 'back' })
  .bone('yokeR', 'chest', [0, 0, 0], { hp: 60, part: 'back' });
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
  // A riveted iron belt closes the gap under the sill.
  s.use('iron').loft([{ p: [-0.36, -0.02, 0.1], w: 0.03, h: 0.07, e: 6 }, { p: [-0.18, -0.05, 0.19], w: 0.032, h: 0.085, e: 6 }, { p: [0.18, -0.05, 0.19], w: 0.032, h: 0.085, e: 6 }, { p: [0.36, -0.02, 0.1], w: 0.03, h: 0.07, e: 6 }], { segs: 12, steps: 4, up: [0, 1, 0] });
  for (const x of [-0.15, -0.02, 0.13]) rivet(s, [x, -0.05, 0.222], [HALF, 0, 0], 0.016);

  furnace(s, b);
  shoulders(s, b, mirrored);
  head(s, b);
  for (const [k, x] of [['L', 1], ['R', -1]]) { leg(s, b, k, x); arm(s, b, k, x); }
}

function furnace(s, b) {
  // Slag bed inside an iron box: corner posts, lintel and sill, with the fire standing well back from the grate.
  s.ware = 6;
  b('spine', 'molten').loft([{ p: [0, -0.12, 0], w: 0.3, h: 0.24, e: 4 }, { p: [0, 0.05, 0.02], w: 0.38, h: 0.3, e: 4 }, { p: [0, 0.3, 0], w: 0.37, h: 0.29, e: 4 }, { p: [0, 0.52, -0.04], w: 0.28, h: 0.22, e: 4 }], { segs: 34, steps: 4 });
  s.ware = 0;
  s.use('iron');
  for (const x of [-1, 1]) for (const z of [-0.3, 0.33]) s.loft([{ p: [0.3 * x, -0.16, z * 0.8], w: 0.04, h: 0.045, e: 6 }, { p: [0.4 * x, 0.1, z], w: 0.042, h: 0.05, e: 6 }, { p: [0.38 * x, 0.36, z * 0.95], w: 0.042, h: 0.05, e: 6 }, { p: [0.28 * x, 0.6, z * 0.65], w: 0.04, h: 0.045, e: 6 }], { segs: 12, steps: 3 });
  s.loft([{ p: [-0.38, 0.33, 0.35], w: 0.045, h: 0.04, e: 6 }, { p: [0, 0.35, 0.44], w: 0.05, h: 0.045, e: 6 }, { p: [0.38, 0.33, 0.35], w: 0.045, h: 0.04, e: 6 }], { segs: 12, steps: 4, up: [0, 1, 0] });
  s.loft([{ p: [-0.38, -0.05, 0.34], w: 0.05, h: 0.035, e: 6 }, { p: [0, -0.06, 0.45], w: 0.06, h: 0.04, e: 6 }, { p: [0.38, -0.05, 0.34], w: 0.05, h: 0.035, e: 6 }], { segs: 12, steps: 4, up: [0, 1, 0] });
  s.use('armature').loft([{ p: [0, -0.14, -0.3], w: 0.27, h: 0.05, e: 6 }, { p: [0, 0.16, -0.38], w: 0.36, h: 0.06, e: 6 }, { p: [0, 0.5, -0.32], w: 0.3, h: 0.05, e: 6 }], { segs: 22, steps: 3 });

  // Bars: a few heavy uprights, no two alike, one of them burnt through, held by a brace that runs across them at a slant.
  b('bars', 'iron');
  const bar = (x, y0, y1, w, lean) => {
    const at = (y, k) => ({ p: [x + lean * k, y, 0.055 - (x + lean * k) ** 2 * 0.95 + 0.03 * (1 - (2 * k - 1) ** 2)], w, h: w * 1.25, e: 6 });
    s.loft([at(y0, 0), at((y0 + y1) / 2, 0.5), at(y1, 1)], { segs: 10, steps: 3 });
  };
  bar(-0.22, -0.21, 0.21, 0.03, -0.012);
  bar(-0.045, -0.22, -0.02, 0.03, 0.02); bar(-0.035, 0.13, 0.22, 0.027, -0.01);
  bar(0.12, -0.22, 0.22, 0.034, 0.014); bar(0.285, -0.2, 0.2, 0.029, -0.016);
  s.loft([{ p: [0.36, 0.17, -0.02], w: 0.014, h: 0.03, e: 6 }, { p: [0.12, 0.05, 0.125], w: 0.016, h: 0.032, e: 6 }, { p: [-0.14, -0.1, 0.11], w: 0.014, h: 0.03, e: 6 }], { segs: 8, steps: 4, up: [0, 1, 0] });

  // Breastplate: low on its right and climbing to the left shoulder. It cracked through long ago, so it comes off in two pieces.
  const plate = { t: 0.04, pitch: 0.045, chip: 0.008, soft: 0.7, crown: 0.02 };
  b('apron', 'white').slab([
    [[-0.5, 0.37, 0.2], [-0.29, 0.33, 0.43], [-0.05, 0.33, 0.51], [0.1, 0.345, 0.515]],
    [[-0.55, 0.5, 0.17], [-0.3, 0.47, 0.46], [-0.06, 0.48, 0.565], [0.16, 0.53, 0.57]],
    [[-0.44, 0.6, 0.12], [-0.24, 0.57, 0.39], [-0.04, 0.6, 0.48], [0.07, 0.655, 0.49]]], { ...plate, snap: { b: 0.04, r: 0.035 } });
  b('apronL', 'white').slab([
    [[0.12, 0.35, 0.51], [0.24, 0.36, 0.48], [0.38, 0.39, 0.37], [0.5, 0.42, 0.24]],
    [[0.18, 0.53, 0.562], [0.3, 0.58, 0.5], [0.45, 0.63, 0.36], [0.58, 0.66, 0.2]],
    [[0.09, 0.66, 0.485], [0.25, 0.74, 0.43], [0.4, 0.85, 0.29], [0.52, 0.94, 0.12]]], { ...plate, snap: { l: 0.03, b: 0.03, r: 0.02 }, mark: { u: 0.55, v: 0.55, size: 0.16 } });
  for (const [n, x, y, z] of [['apron', -0.33, 0.47, 0.41], ['apron', 0.02, 0.43, 0.55], ['apronL', 0.37, 0.58, 0.43]]) { b(n); rivet(s, [x, y, z], [HALF, 0, -x * 1.9], 0.024); }
  // Sill: climbs to meet the breastplate on its right and falls away to the left, so the fire shows through a slanted gap.
  b('sill', 'celadon').slab([
    [[-0.34, -0.27, 0.23], [-0.13, -0.32, 0.4], [0.15, -0.23, 0.41], [0.34, -0.13, 0.25]],
    [[-0.47, 0.0, 0.26], [-0.24, -0.02, 0.475], [0.04, -0.12, 0.52], [0.43, -0.1, 0.28]],
    [[-0.46, 0.3, 0.24], [-0.27, 0.27, 0.45], [-0.06, 0.0, 0.54], [0.46, -0.06, 0.28]]], { t: 0.036, pitch: 0.045, chip: 0.008, soft: 0.7, crown: 0.02, snap: { b: 0.05, t: 0.03 } });
  for (const [x, y, z] of [[-0.3, 0.12, 0.43], [0.26, -0.13, 0.43]]) rivet(s, [x, y, z], [HALF, 0, -x * 1.9], 0.022);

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
  s.use('iron').loft([{ p: [0, 0.16, 0.02], w: 0.1, h: 0.09, e: 4 }, { p: [0, 0.24, 0.2], w: 0.1, h: 0.085, e: 4 }, { p: [-0.02, 0.27, 0.4], w: 0.11, h: 0.08, e: 4 }], { segs: 18, steps: 3 });
  // Flues: square iron ducts raked back and outwards, slotted so the fire shows down their sides. The right one broke off low.
  const cowl = s.fine && cast(chimney(), (p, n) => 0.67 * Math.abs(n.y) + 0.18);
  for (const [x, h, lean, fat] of [[0.31, 1.0, 0.24, 1.3], [-0.3, 0.68, -0.13, 1.15]]) {
    s.use('iron').loft([{ p: [x, 0.42, -0.24], w: 0.075 * fat, h: 0.085 * fat, e: 7 }, { p: [x + lean * 0.5, (0.42 + h) / 2, -0.4], w: 0.066 * fat, h: 0.076 * fat, e: 7 }, { p: [x + lean, h, -0.6], w: 0.058 * fat, h: 0.066 * fat, e: 7 }], { segs: 18, steps: 3 });
    const at = (t, w) => ({ p: [x + lean * t, 0.42 + (h - 0.42) * t, -0.24 - 0.36 * t], w: w * fat, h: w * 1.14 * fat, e: 7 });
    if (cowl) s.aim(at(0.99, 0).p, [lean, h - 0.42, -0.36], () => {
      s.use('brass').at({ s: fat * 0.84 }, () => s.emit(...cowl));
      s.use('iron');
    });
    for (const t of cowl ? [0.3] : [0.3, 0.9]) s.loft([at(t, 0.078), at(t + 0.09, 0.076)], { segs: 18, steps: 2 });
    s.use('molten').loft([at(0.97, 0.05), at(1.02, 0.046)], { segs: 14, steps: 2 });
    for (let i = 0; i < 3; i++) { const t = 0.35 + i * 0.2, y = 0.42 + (h - 0.42) * t, z = -0.24 - 0.36 * t; for (const e of [-1, 1]) s.loft([{ p: [x + lean * t + e * 0.064 * fat, y, z + 0.03], w: 0.004, h: 0.012, e: 4 }, { p: [x + lean * t + e * 0.064 * fat, y + 0.02, z - 0.04], w: 0.004, h: 0.012, e: 4 }], { segs: 6, steps: 2 }); }
  }
  s.use('iron').tube([[-0.24, 0.2, -0.42], [-0.44, 0.34, -0.4], [-0.62, 0.42, -0.24], [-0.7, 0.38, -0.08]], 0.034, { sides: 10, steps: 5 });
  cable(s, [[0.3, 0.1, -0.44], [0.46, 0.2, -0.42], [0.58, 0.34, -0.26], [0.66, 0.34, -0.1]], 0.018);

  // Hump: raked slabs stepping up and over, each on its own mounts, parted down the middle where the vent sits.
  const big = { t: 0.036, pitch: 0.05, chip: 0.009 };
  b('humpL', 'white').slab([
    [[0.55, -0.16, -0.26], [0.4, -0.22, -0.42], [0.235, -0.16, -0.5]],
    [[0.62, 0.18, -0.3], [0.44, 0.18, -0.52], [0.23, 0.2, -0.6]],
    [[0.54, 0.5, -0.12], [0.38, 0.54, -0.34], [0.1, 0.56, -0.44]]], { ...big, snap: { b: 0.07 }, mark: { u: 0.45, v: 0.55, size: 0.16 } });
  b('humpR'); mirrored(() => s.use('celadon').slab([
    [[0.54, -0.06, -0.26], [0.4, -0.12, -0.42], [0.235, -0.04, -0.5]],
    [[0.61, 0.2, -0.3], [0.44, 0.2, -0.52], [0.23, 0.22, -0.6]],
    [[0.5, 0.42, -0.14], [0.38, 0.46, -0.33], [0.16, 0.48, -0.42]]], { ...big, snap: { b: 0.1, t: 0.05 } }));
  b('ridge', 'celadon').slab([
    [[0.33, 0.33, -0.58], [0.02, 0.27, -0.68], [-0.27, 0.35, -0.58]],
    [[0.37, 0.7, -0.4], [0.04, 0.76, -0.5], [-0.28, 0.7, -0.4]],
    [[0.24, 0.9, -0.06], [0.05, 0.98, -0.06], [-0.18, 0.86, -0.08]]], { ...big, snap: { b: 0.05, t: 0.08 } });
  b('yokeL', 'white').slab([
    [[0.5, 0.45, -0.26], [0.34, 0.62, -0.3], [0.12, 0.66, -0.3]],
    [[0.5, 0.48, 0.06], [0.33, 0.68, 0.08], [0.14, 0.74, 0.06]],
    [[0.42, 0.42, 0.26], [0.28, 0.55, 0.3], [0.17, 0.6, 0.26]]], { ...big, snap: { t: 0.06 } });
  b('yokeR', 'white'); mirrored(() => s.slab([
    [[0.48, 0.44, -0.24], [0.34, 0.6, -0.28], [0.13, 0.64, -0.28]],
    [[0.44, 0.44, 0.16], [0.3, 0.58, 0.2], [0.17, 0.64, 0.16]]], { ...big, snap: { t: 0.1, l: 0.04 } }));
  b('humpL'); rivet(s, [0.42, 0.12, -0.55], [-HALF, 0, -0.5], 0.026); b('humpR'); rivet(s, [-0.43, 0.14, -0.55], [-HALF, 0, 0.5], 0.026);

  // Vent: louvres over raw heat, in an iron throat that stands proud of the hump.
  forward(b('vent', 'molten'), [0, 0, 0], () => s.lathe([[0, -0.08], [0.13, -0.08], [0.13, 0.03], [0, 0.03]], { segs: 24 }));
  s.use('iron').at({ r: [-HALF, 0, 0] }, () => { s.hoop(0.135, 0.19, -0.06, 0.11, { segs: 8, bevel: 0.01 }); s.at({ p: [0, 0.11, 0] }, () => s.bolts(8, 0.165, 0.012)); });
  for (let i = -2; i <= 2; i++) s.use('armature').at({ p: [0, i * 0.05, -0.075], r: [0.6, 0, 0] }, () => s.loft([{ p: [-0.13 * Math.cos(i * 0.42), 0, 0], w: 0.005, h: 0.026, e: 4 }, { p: [0.13 * Math.cos(i * 0.42), 0, 0], w: 0.005, h: 0.026, e: 4 }], { segs: 8, steps: 2 }));
}

/** A scuttle hood, far wider than it is tall: half a jaw on its right, bare iron on its left, and a roof that lifts off the fire before each gout. */
function head(s, b) {
  b('neck', 'iron').loft([{ p: [0, -0.02, -0.08], w: 0.12, h: 0.09, e: 4 }, { p: [0, 0.0, 0.03], w: 0.11, h: 0.08, e: 4 }, { p: [0, 0.02, 0.1], w: 0.13, h: 0.08, e: 4 }], { segs: 16, steps: 2, up: [0, 1, 0] });
  for (const x of [-1, 1]) s.tube([[0.1 * x, 0.02, -0.08], [0.17 * x, 0.06, 0.0], [0.17 * x, 0.02, 0.1]], 0.02, { sides: 8, steps: 4 });
  const wide = (mat, z, y, w, h, x, bow) => s.use(mat).loft([-1, -0.5, 0.5, 1].map((k) => ({ p: [x * k, y, z - bow * k * k], w: Math.abs(k) > 0.9 ? w * 0.7 : w, h: Math.abs(k) > 0.9 ? h * 0.75 : h, e: 5 })), { segs: 16, steps: 4, up: [0, 1, 0] });
  b('head'); wide('molten', 0.1, -0.04, 0.085, 0.085, 0.235, 0.07); wide('iron', -0.05, -0.02, 0.07, 0.125, 0.26, 0.05);
  // Struts close the slot where the jaw is missing.
  for (const [x, w] of [[0.06, 0.016], [0.13, 0.022], [0.2, 0.018]]) s.use('iron').loft([{ p: [x - 0.012, -0.16, 0.2 - x * x], w, h: 0.022, e: 6 }, { p: [x + 0.01, 0.0, 0.2 - x * x], w, h: 0.022, e: 6 }], { segs: 8, steps: 2 });
  s.loft([{ p: [0.03, -0.15, 0.19], w: 0.028, h: 0.03, e: 6 }, { p: [0.17, -0.145, 0.165], w: 0.026, h: 0.028, e: 6 }, { p: [0.27, -0.11, 0.06], w: 0.022, h: 0.026, e: 6 }], { segs: 10, steps: 3, up: [0, 1, 0] });
  for (const x of [-1, 1]) s.use('brass').at({ p: [0.285 * x, -0.03, -0.03], r: [0, 0, -HALF * x] }, () => { s.lathe([[0, -0.03], [0.05, -0.03], [0.05, 0.02], [0.03, 0.03], [0, 0.03]], { segs: 18, bevel: 0.006 }); s.at({ p: [0, 0.03, 0] }, () => s.bolt(0.018)); });
  b('mask', 'celadon').slab([
    [[-0.27, -0.2, -0.03], [-0.2, -0.28, 0.14], [-0.08, -0.3, 0.22], [0.02, -0.21, 0.23]],
    [[-0.32, -0.07, -0.04], [-0.2, -0.085, 0.23], [-0.08, -0.115, 0.285], [0.06, -0.145, 0.285]]], { t: 0.026, pitch: 0.03, soft: 0.4, crown: 0.015, snap: { b: 0.03, r: 0.03 } });
  b('brow', 'white').slab([
    [[-0.37, 0.0, 0.0], [-0.19, -0.075, 0.35], [0.1, -0.09, 0.42], [0.37, 0.005, 0.03]],
    [[-0.33, 0.05, -0.02], [-0.15, 0.09, 0.23], [0.13, 0.115, 0.26], [0.33, 0.095, 0.0]],
    [[-0.22, 0.1, -0.16], [-0.09, 0.15, -0.05], [0.1, 0.17, -0.04], [0.22, 0.13, -0.15]]], { t: 0.028, pitch: 0.032, soft: 0.4, crown: 0.015, snap: { b: 0.025, r: 0.03 }, mark: { u: 0.3, v: 0.55, size: 0.08 } });
  s.use('iron').loft([{ p: [0, -0.01, -0.1], w: 0.05, h: 0.03, e: 4 }, { p: [0, 0.03, 0.1], w: 0.05, h: 0.02, e: 4 }], { segs: 10, steps: 2, up: [0, 1, 0] });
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
