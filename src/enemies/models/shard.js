/**
 * Shard: a low, fast machine made of blades. Two unequal halves of a cleft wedge ride either side of a molten keel
 * where a head would be; raked lames run down its back with a hot seam between them; it stands on two knife forelegs
 * and two sprung hind legs that end in iron talons.
 */
import { Rig } from '../pose.js';
import { mix } from '../kit.js';
import { HALF, forward, rod, ram, hinge, cable, lug } from './parts.js';

export const DIM = { stand: 0.8, upper: 0.32, blade: 0.66, thigh: 0.33, shin: 0.34, toe: 0.24, foreX: 0.2, foreZ: 0.3, hindX: 0.15, hindZ: -0.3 };

export const rig = new Rig()
  .bone('body', null)
  .bone('chest', 'body', [0, 0.02, 0.2])
  .bone('rump', 'body', [0, 0, -0.2])
  .bone('neck', 'chest', [0, 0.05, 0.22])
  .bone('head', 'neck', [0, 0.0, 0.17]);
for (const [k, x] of [['L', 1], ['R', -1]]) {
  rig.bone(`fore${k}`, 'chest', [0.15 * x, 0.07, 0.08])
    .bone(`blade${k}`, `fore${k}`, [0, -DIM.upper, 0])
    .bone(`thigh${k}`, 'rump', [0.11 * x, 0.02, -0.08])
    .bone(`shin${k}`, `thigh${k}`, [0, -DIM.thigh, 0])
    .bone(`toe${k}`, `shin${k}`, [0, -DIM.shin, 0])
    .bone(`ram${k}`, 'chest', [0.11 * x, 0.13, -0.06])
    .bone(`rod${k}`, `fore${k}`, [0.015 * x, -0.2, -0.035]);
}
rig.bone('lames', 'chest', [0, 0, 0], { hp: 18, part: 'chest' })
  .bone('haunch', 'rump', [0, 0, 0], { hp: 14, part: 'rump' })
  .bone('mask', 'head', [0, 0, 0], { hp: 12, part: 'head' });
for (const k of ['L', 'R']) rig.bone(`cap${k}`, `fore${k}`, [0, 0, 0], { hp: 10, part: `arm${k}` });

/** One raked lame on the left flank, from z0 at its leading edge to z1; it lifts off the back as it goes. */
const lame = (s, z0, z1, wide, high, lift, o) => s.slab([
  [[wide * 0.62, -0.1, z0 - 0.02], [wide * 0.75, -0.125, z1 - 0.05]],
  [[wide * 0.92, 0.04, z0], [wide + lift * 0.5, 0.05, z1 - 0.03]],
  [[0.046, high - 0.006, z0 - 0.005], [0.056, high + lift, z1 - 0.055]]], { t: 0.011, ...o });

export function sculpt(s) {
  const b = (n, mat) => s.on(rig.id[n], mat);
  const mirrored = (fn) => s.at({ s: [-1, 1, 1] }, fn);

  // Middle: iron vertebrae on a hot shaft, bare from every side.
  forward(b('body', 'molten'), [0, 0.02, -0.15], () => s.drum(0.026, 0, 0.3, { segs: 12 }));
  s.use('iron');
  for (let i = 0; i < 5; i++) {
    const z = -0.12 + i * 0.058;
    s.loft([{ p: [0, -0.045, z], w: 0.03, h: 0.013, e: 4 }, { p: [0, 0.03, z - 0.006], w: 0.046, h: 0.014, e: 4 }, { p: [0, 0.095, z - 0.03], w: 0.011, h: 0.009, e: 4 }], { segs: 12, steps: 2 });
  }
  cable(s, [[0.05, 0.05, -0.18], [0.08, 0.06, -0.05], [0.075, 0.07, 0.08], [0.05, 0.06, 0.2]], 0.0095);
  cable(s, [[-0.055, 0.02, -0.18], [-0.085, 0.0, -0.04], [-0.075, 0.03, 0.1], [-0.05, 0.04, 0.2]], 0.0085);

  // The hot seam stands proud between the lames from neck to hips, in one piece per joint.
  const seam = (bone, pts) => b(bone, 'molten').loft(pts.map(([y, z, w]) => ({ p: [0, y, z], w, h: w * 0.85, e: 2.6 })), { segs: 8, steps: 2, up: [0, 1, 0] });
  seam('body', [[0.105, -0.17, 0.02], [0.12, -0.06, 0.026], [0.125, 0.03, 0.022]]);

  // Chest: an iron yoke round the core.
  b('chest', 'molten').loft([{ p: [0, 0, -0.1], w: 0.05, h: 0.045, e: 2.4 }, { p: [0, 0.02, 0.0], w: 0.095, h: 0.09, e: 2.4 }, { p: [0, 0.03, 0.12], w: 0.06, h: 0.06, e: 2.4 }], { segs: 20, steps: 4, up: [0, 1, 0] });
  s.use('iron').loft([{ p: [-0.15, 0.07, 0.08], w: 0.032, h: 0.035, e: 4 }, { p: [-0.05, 0.085, 0.09], w: 0.026, h: 0.042, e: 4 }, { p: [0.05, 0.085, 0.09], w: 0.026, h: 0.042, e: 4 }, { p: [0.15, 0.07, 0.08], w: 0.032, h: 0.035, e: 4 }], { segs: 14, steps: 3 });
  for (const a of [-1.5, -0.7, 0, 0.7, 1.5]) s.at({ r: [0, 0, a + Math.PI] }, () => s.loft([{ p: [0, 0.05, -0.12], w: 0.01, h: 0.012, e: 4 }, { p: [0, 0.108, -0.01], w: 0.01, h: 0.012, e: 4 }, { p: [0, 0.1, 0.1], w: 0.01, h: 0.012, e: 4 }, { p: [0, 0.045, 0.19], w: 0.012, h: 0.012, e: 4 }], { segs: 8, steps: 3, up: [0, 1, 0] }));
  seam('chest', [[0.13, -0.2, 0.022], [0.16, -0.07, 0.032], [0.145, 0.09, 0.03], [0.1, 0.21, 0.014]]);
  // Three lames on the left. On the right the middle one is gone and the core burns through.
  b('lames', 'white'); lame(s, 0.21, 0.06, 0.16, 0.13, 0.03, { mark: { u: 0.5, v: 0.55, size: 0.05 } });
  s.use('celadon'); lame(s, 0.1, -0.06, 0.18, 0.15, 0.045, { snap: { b: 0.05 } });
  s.use('white'); lame(s, -0.02, -0.17, 0.17, 0.145, 0.05, { snap: { b: 0.03, r: 0.03 } });
  mirrored(() => {
    s.use('celadon'); lame(s, 0.215, 0.05, 0.165, 0.135, 0.04, { snap: { r: 0.04 } });
    s.use('white'); lame(s, -0.03, -0.19, 0.175, 0.15, 0.075, { snap: { l: 0.03 } });
  });

  // Rump: the same lames, shorter, and one long splinter swept back over the hips.
  b('rump', 'iron').loft([{ p: [-0.11, 0.02, -0.08], w: 0.034, h: 0.036, e: 4 }, { p: [0, 0.035, -0.07], w: 0.036, h: 0.05, e: 4 }, { p: [0.11, 0.02, -0.08], w: 0.034, h: 0.036, e: 4 }], { segs: 14, steps: 3 });
  s.loft([{ p: [0, 0.01, 0.02], w: 0.045, h: 0.045, e: 4 }, { p: [0, 0.015, -0.12], w: 0.05, h: 0.045, e: 4 }, { p: [0, 0.03, -0.24], w: 0.018, h: 0.02, e: 4 }], { segs: 14, steps: 3, up: [0, 1, 0] });
  seam('rump', [[0.1, 0.03, 0.022], [0.115, -0.1, 0.028], [0.085, -0.24, 0.01]]);
  b('haunch', 'white'); lame(s, 0.07, -0.09, 0.145, 0.115, 0.04, { snap: { b: 0.04 } });
  mirrored(() => { s.use('celadon'); lame(s, 0.06, -0.12, 0.15, 0.12, 0.05, { snap: { b: 0.05, r: 0.02 }, mark: { u: 0.5, v: 0.5, size: 0.05 } }); });
  s.use('celadon').slab([
    [[0.05, 0.05, -0.1], [0.055, 0.06, -0.2], [0.02, 0.1, -0.36]],
    [[0.03, 0.12, -0.07], [0.034, 0.145, -0.2], [0.014, 0.165, -0.43]]], { t: 0.011, snap: { b: 0.02 } });
  mirrored(() => s.use('white').slab([
    [[0.05, 0.03, -0.12], [0.05, 0.03, -0.19], [0.03, 0.03, -0.27]],
    [[0.03, 0.12, -0.12], [0.034, 0.12, -0.2], [0.022, 0.1, -0.31]]], { t: 0.011, snap: { r: 0.05 } }));

  // Neck: stacked iron wedges.
  forward(b('neck', 'iron'), [0, 0, -0.02], () => s.drum(0.021, -0.06, 0.23, { segs: 10 }));
  for (let i = 0; i < 4; i++) s.loft([{ p: [0, -0.034, i * 0.05], w: 0.026, h: 0.015, e: 4 }, { p: [0, 0.02, i * 0.05 - 0.004], w: 0.036 - i * 0.002, h: 0.016, e: 4 }, { p: [0, 0.056, i * 0.05 - 0.028], w: 0.008, h: 0.008, e: 4 }], { segs: 10, steps: 2 });
  cable(s, [[0.03, 0.03, -0.03], [0.05, 0.06, 0.04], [0.045, 0.055, 0.11], [0.025, 0.03, 0.17]], 0.007);

  // Gullet: dark at rest, and the first thing to burn when it coils to leap.
  s.use('molten').loft([{ p: [0, -0.035, -0.02], w: 0.024, h: 0.02, e: 2.6 }, { p: [0, -0.058, 0.07], w: 0.038, h: 0.034, e: 2.6 }, { p: [0, -0.048, 0.16], w: 0.024, h: 0.022, e: 2.6 }], { segs: 9, steps: 2, up: [0, 1, 0] });

  // Head: a molten keel with half a cleft wedge clamped to each side. The halves do not match.
  b('head', 'molten').loft([{ p: [0, 0.01, -0.05], w: 0.044, h: 0.055, e: 3 }, { p: [0, 0.0, 0.06], w: 0.04, h: 0.055, e: 3 }, { p: [0, -0.03, 0.2], w: 0.018, h: 0.028, e: 3 }, { p: [0, -0.045, 0.29], w: 0.004, h: 0.01, e: 3 }], { segs: 14, steps: 4, up: [0, 1, 0] });
  s.use('iron').loft([{ p: [0, -0.055, -0.04], w: 0.034, h: 0.013, e: 4 }, { p: [0, -0.07, 0.09], w: 0.026, h: 0.012, e: 4 }, { p: [0, -0.07, 0.24], w: 0.009, h: 0.009, e: 4 }], { segs: 10, up: [0, 1, 0] });
  for (const [x, z] of [[0.06, -0.03], [0.042, 0.07]]) s.loft([{ p: [-x, -0.02, z], w: 0.012, h: 0.012, e: 4 }, { p: [0, -0.066, z], w: 0.012, h: 0.012, e: 4 }, { p: [x, -0.02, z], w: 0.012, h: 0.012, e: 4 }], { segs: 8, steps: 3 });
  // The longer half has split again, along its length, so the keel burns through from nose to neck.
  b('mask', 'white').slab([
    [[0.012, -0.078, 0.33], [0.046, -0.094, 0.12], [0.064, -0.08, -0.07]],
    [[0.016, -0.058, 0.4], [0.07, -0.042, 0.12], [0.09, -0.036, -0.06]]], { t: 0.01, soft: 0.3, snap: { b: 0.012 } });
  s.slab([
    [[0.014, -0.022, 0.32], [0.072, 0.01, 0.11], [0.094, 0.028, -0.09]],
    [[0.013, 0.0, 0.3], [0.05, 0.052, 0.09], [0.07, 0.085, -0.13]],
    [[0.01, 0.018, 0.22], [0.022, 0.076, 0.06], [0.034, 0.125, -0.17]]], { t: 0.01, soft: 0.3, snap: { r: 0.02 }, mark: { u: 0.7, v: 0.45, size: 0.045 } });
  mirrored(() => s.slab([
    [[0.026, -0.075, 0.21], [0.05, -0.085, 0.1], [0.066, -0.07, -0.05]],
    [[0.03, -0.03, 0.235], [0.074, -0.005, 0.1], [0.09, 0.005, -0.06]],
    [[0.024, 0.01, 0.17], [0.034, 0.05, 0.07], [0.042, 0.075, -0.06]]], { t: 0.01, soft: 0.3, snap: { l: 0.04, r: 0.02 } }));
  // A torn sail of pale fins, each broad at its foot and broken to a point, overlapping down the back of the head: what shows of it at a distance.
  const fin = (foot, tip, w, snap) => {
    const mid = foot.map((a, i) => mix(a, tip[i], 0.5));
    s.slab([
      [[foot[0] - 0.008, foot[1], foot[2] + w], [foot[0] + 0.014, foot[1] - 0.005, foot[2]], [foot[0], foot[1], foot[2] - w]],
      [[mid[0], mid[1], mid[2] + w * 0.72], [mid[0] + 0.012, mid[1], mid[2]], [mid[0], mid[1] - 0.01, mid[2] - w * 0.55]],
      [[tip[0], tip[1] - 0.02, tip[2] + w * 0.12], [tip[0] + 0.004, tip[1], tip[2]], [tip[0], tip[1] - 0.02, tip[2] - w * 0.1]]], { t: 0.011, pitch: 0.034, soft: 0.2, corner: 0.02, snap });
  };
  s.use('white'); fin([0.05, 0.055, 0.06], [0.1, 0.3, -0.13], 0.085, { r: 0.02 }); fin([0.064, 0.065, -0.03], [0.19, 0.27, -0.26], 0.085, { r: 0.03 }); fin([0.07, 0.06, -0.11], [0.27, 0.17, -0.37], 0.07, { l: 0.02 });
  mirrored(() => { fin([0.05, 0.045, 0.02], [0.17, 0.2, -0.15], 0.085, { t: 0.06, r: 0.02 }); s.use('celadon'); fin([0.06, 0.05, -0.08], [0.26, 0.13, -0.3], 0.07, { r: 0.03 }); });

  for (const [k, x] of [['L', 1], ['R', -1]]) limbs(s, b, k, x);
}

function limbs(s, b, k, x) {
  const outside = (fn) => s.at({ s: [x, 1, 1] }, fn);
  b(`fore${k}`, 'iron'); hinge(s, 0.045, 0.045);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.026, h: 0.034, e: 3.6 }, { p: [0, -0.14, 0.006], w: 0.021, h: 0.032, e: 3.8 }, { p: [0, -DIM.upper + 0.02, 0], w: 0.024, h: 0.03, e: 3.4 }], { segs: 14, steps: 3 });
  lug(s, [0.008 * x, -0.19, -0.012], [0.015 * x, -0.2, -0.035], 0.012);
  cable(s, [[0.022 * x, -0.03, 0.03], [0.042 * x, -0.12, 0.042], [0.036 * x, -0.22, 0.036], [0.018 * x, -0.29, 0.025]], 0.007);
  b(`cap${k}`, x > 0 ? 'celadon' : 'white'); outside(() => s.slab([
    [[0.05, -0.19, 0.045], [0.07, -0.23, 0.0], [0.055, -0.16, -0.05]],
    [[0.055, -0.05, 0.07], [0.092, -0.05, 0.0], [0.06, -0.03, -0.08]],
    [[-0.02, 0.05, 0.05], [0.025, 0.09, -0.02], [0.015, 0.12, -0.12]]], { t: 0.011, snap: x > 0 ? { b: 0.03 } : { b: 0.07, r: 0.03 } }));
  s.use('brass').at({ p: [0.09 * x, -0.045, 0.0], r: [0, 0, -HALF * x] }, () => s.bolt(0.01));

  // Knife: a long pale blade with an iron spine, running past the elbow as a spur and clasped by one iron scale.
  b(`blade${k}`, 'iron'); hinge(s, 0.036, 0.04);
  s.loft([{ p: [0, 0.14, -0.045], w: 0.006, h: 0.012, e: 3 }, { p: [0, 0.05, -0.02], w: 0.012, h: 0.022, e: 4 }, { p: [0, -0.1, -0.012], w: 0.013, h: 0.024, e: 4 }, { p: [0, -0.34, 0.008], w: 0.011, h: 0.02, e: 4 }, { p: [0, -0.54, -0.008], w: 0.009, h: 0.017, e: 4 }, { p: [0, -0.655, -0.04], w: 0.002, h: 0.004, e: 3 }], { segs: 10, steps: 4 });
  outside(() => {
    s.use(x > 0 ? 'celadon' : 'white').slab([
      [[0.01, -0.61, -0.005], [0.014, -0.6, -0.022], [0.011, -0.58, -0.034]],
      [[0.009, -0.42, 0.072], [0.024, -0.42, 0.022], [0.014, -0.4, -0.018]],
      [[0.009, -0.16, 0.082], [0.027, -0.16, 0.01], [0.015, -0.14, -0.04]],
      [[0.01, 0.04, 0.035], [0.027, 0.06, -0.03], [0.016, 0.04, -0.06]],
      [[0.011, 0.23, -0.075], [0.015, 0.25, -0.095], [0.012, 0.21, -0.105]]], { t: 0.0095, chip: 0.01, pitch: 0.03, wear: 0.6, snap: { l: 0.016 } });
    s.use('iron').slab([
      [[0.024, -0.34, 0.045], [0.036, -0.4, 0.012], [0.024, -0.33, -0.01]],
      [[0.027, -0.14, 0.062], [0.042, -0.16, 0.01], [0.026, -0.15, -0.032]],
      [[0.022, 0.05, 0.02], [0.034, 0.1, -0.025], [0.022, 0.07, -0.05]]], { t: 0.008, pitch: 0.03, snap: { b: 0.05, r: 0.012 } });
    s.use('brass');
    for (const y of [-0.04, -0.2]) s.at({ p: [0.042, y, 0.004], r: [0, 0, -HALF] }, () => s.bolt(0.0085));
  });

  // Hind leg: thigh and shin rods under one splint each, then a sprung foot of iron talons.
  b(`thigh${k}`, 'iron'); hinge(s, 0.042, 0.038);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.026, h: 0.036, e: 3.6 }, { p: [0, -0.15, 0.008], w: 0.021, h: 0.032, e: 3.8 }, { p: [0, -DIM.thigh + 0.02, 0], w: 0.022, h: 0.027, e: 3.4 }], { segs: 14, steps: 3 });
  s.use(x > 0 ? 'white' : 'celadon'); outside(() => s.slab([
    [[0.035, -0.28, 0.035], [0.05, -0.31, 0.0], [0.035, -0.24, -0.04]],
    [[0.035, -0.12, 0.062], [0.072, -0.12, 0.005], [0.045, -0.1, -0.06]],
    [[0.02, 0.0, 0.045], [0.05, 0.035, 0.0], [0.035, 0.06, -0.07]]], { t: 0.01, snap: { b: 0.04 } }));
  b(`shin${k}`, 'iron'); hinge(s, 0.034, 0.036);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.018, h: 0.024, e: 3.6 }, { p: [0, -0.16, -0.01], w: 0.015, h: 0.024, e: 3.8 }, { p: [0, -DIM.shin + 0.02, 0], w: 0.017, h: 0.02, e: 3.4 }], { segs: 12, steps: 3 });
  s.use('brass').at({ p: [0, -0.02, 0.026], r: [Math.PI + 0.05, 0, 0] }, () => s.drum(0.0075, 0, DIM.shin - 0.03, { segs: 8 }));
  s.use('white').slab([
    [[-0.022, -0.27, 0.03], [0, -0.29, 0.045], [0.022, -0.26, 0.03]],
    [[-0.03, -0.1, 0.028], [0, -0.1, 0.055], [0.03, -0.1, 0.028]],
    [[-0.016, 0.02, 0.035], [0, 0.065, 0.045], [0.016, 0.03, 0.035]]], { t: 0.008, snap: { b: 0.02 } });
  b(`toe${k}`, 'iron'); hinge(s, 0.026, 0.032);
  s.use('armature').loft([{ p: [0, -0.01, 0], w: 0.014, h: 0.018, e: 3.4 }, { p: [0, -0.1, 0.008], w: 0.013, h: 0.018, e: 3.4 }, { p: [0, -0.17, 0], w: 0.02, h: 0.022, e: 3.6 }], { segs: 10, steps: 3 });
  s.use('iron');
  for (const [tx, tz] of [[0, 0.13], [0.052, 0.095], [-0.052, 0.095], [0, -0.075]]) s.loft([
    { p: [tx * 0.2, -0.165, tz * 0.1], w: 0.011, h: 0.014, e: 3.6 }, { p: [tx * 0.65, -0.172, tz * 0.6], w: 0.011, h: 0.014, e: 3.6 }, { p: [tx, -0.236, tz], w: 0.002, h: 0.003, e: 3 }], { segs: 8, steps: 4, up: [0, 1, 0] });

  b(`ram${k}`); ram(s, 0.013, 0.1);
  b(`rod${k}`); rod(s, 0.0068, 0.13);
}
