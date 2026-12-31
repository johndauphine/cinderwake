/**
 * Potter: rifle infantry, 1.95 m. A jug-headed figure with a flared bell skirt, one broad dish on the left shoulder
 * and a long lance built from line insulators. A kiln mouth in the chest shows the core.
 * Humanoid skeleton with an identity bind pose (arms and legs hanging along -Y) so clips can be retargeted.
 */
import { Rig } from '../pose.js';
import { throwing, smooth } from '../kit.js';
import { HALF, forward, arch, cuts, oval, snapped, rod, ram, hinge, cable, grate, thumbed } from './parts.js';

export const DIM = { hip: 0.135, thigh: 0.42, shin: 0.41, ankle: 0.11, upper: 0.29, fore: 0.28, stand: 0.97 };

export const rig = new Rig()
  .bone('hips', null)
  .bone('spine', 'hips', [0, 0.12, 0])
  .bone('chest', 'spine', [0, 0.17, 0])
  .bone('neck', 'chest', [0, 0.42, 0.01])
  .bone('head', 'neck', [0, 0.07, 0.015]);
for (const [k, x] of [['L', 1], ['R', -1]]) {
  rig.bone(`upperArm${k}`, 'chest', [0.285 * x, 0.3, -0.005])
    .bone(`lowerArm${k}`, `upperArm${k}`, [0, -DIM.upper, 0])
    .bone(`hand${k}`, `lowerArm${k}`, [0, -DIM.fore, 0])
    .bone(`upperLeg${k}`, 'hips', [DIM.hip * x, -0.04, 0])
    .bone(`lowerLeg${k}`, `upperLeg${k}`, [0, -DIM.thigh, 0])
    .bone(`foot${k}`, `lowerLeg${k}`, [0, -DIM.shin, 0])
    .bone(`ram${k}`, `upperLeg${k}`, [0.03 * x, -0.1, -0.075])
    .bone(`rod${k}`, `lowerLeg${k}`, [0.03 * x, -0.14, -0.075]);
}
rig.bone('gun', 'handR', [0, -0.07, 0.03])
  .bone('chestPlate', 'chest', [0, 0, 0], { hp: 42, part: 'chest' })
  .bone('backPlate', 'chest', [0, 0, 0], { hp: 34, part: 'back' })
  .bone('mask', 'head', [0, 0, 0], { hp: 24, part: 'head' })
  .bone('dish', 'upperArmL', [0.02, 0.06, 0], { hp: 40, part: 'armL' })
  .bone('cup', 'upperArmR', [0, 0.04, 0], { hp: 22, part: 'armR' })
  .bone('skirtL', 'hips', [0, 0.09, 0], { hp: 26, part: 'hips' })
  .bone('skirtR', 'hips', [0, 0.09, 0], { hp: 26, part: 'hips' })
  .bone('skirtB', 'hips', [0, 0.09, 0], { hp: 26, part: 'hips' });
for (const k of ['L', 'R']) {
  rig.bone(`sleeve${k}`, `lowerArm${k}`, [0, 0, 0], { hp: 20, part: `arm${k}` })
    .bone(`cuisse${k}`, `upperLeg${k}`, [0, 0, 0], { hp: 24, part: `leg${k}` })
    .bone(`greave${k}`, `lowerLeg${k}`, [0, 0, 0], { hp: 24, part: `leg${k}` });
}

export function sculpt(s) {
  const b = (n, mat) => s.on(rig.id[n], mat);

  // Hips: cast yoke with a turned waist bearing.
  b('hips', 'iron').loft([
    { p: [-0.17, -0.04, 0], w: 0.05, h: 0.055, e: 3.4 }, { p: [-0.07, 0.01, 0], w: 0.055, h: 0.075, e: 3.4 },
    { p: [0.07, 0.01, 0], w: 0.055, h: 0.075, e: 3.4 }, { p: [0.17, -0.04, 0], w: 0.05, h: 0.055, e: 3.4 }], { segs: 20, steps: 4 });
  s.use('armature').lathe([[0, 0.03], [0.1, 0.03], [0.1, 0.055], [0.078, 0.06], [0.078, 0.1], [0.092, 0.105], [0.092, 0.125], [0, 0.125]], { segs: 26 });
  s.at({ p: [0, 0.055, 0] }, () => s.bolts(8, 0.088, 0.007));
  s.use('iron').loft([{ p: [0, -0.02, 0.07], w: 0.045, h: 0.02, e: 4 }, { p: [0, -0.12, 0.075], w: 0.036, h: 0.018, e: 4 }, { p: [0, -0.2, 0.05], w: 0.022, h: 0.014, e: 4 }], { segs: 12 });

  // Spine: insulator column between paired rams.
  b('spine', 'white').insulators(4, 0.062, 0.042, { segs: 22 });
  for (const x of [-1, 1]) {
    s.use('armature').at({ p: [0.075 * x, 0, -0.03], r: [0, 0, -0.1 * x] }, () => s.cylinder(0.017, 0.12));
    s.use('brass').at({ p: [0.087 * x, 0.11, -0.03], r: [0, 0, -0.1 * x] }, () => s.drum(0.009, 0, 0.07, { segs: 10 }));
  }
  cable(s, [[-0.05, 0.0, 0.055], [-0.085, 0.06, 0.09], [-0.06, 0.13, 0.08], [-0.05, 0.2, 0.05]], 0.0095);
  cable(s, [[0.045, 0.0, 0.055], [0.06, 0.07, 0.1], [0.075, 0.13, 0.07], [0.06, 0.2, 0.05]], 0.0075);

  // Chest armature: core retort in a cage of ribs, hung from a shoulder bar.
  b('chest', 'molten').lathe([[0, -0.03], [0.05, -0.02], [0.088, 0.04], [0.098, 0.12], [0.085, 0.2], [0.045, 0.25], [0, 0.26]], { segs: 26 });
  s.use('iron');
  for (const a of [-1.05, -0.62, 0.62, 1.05, 2.3, 3.14, 3.98]) {
    s.at({ r: [0, a, 0] }, () => s.loft([
      { p: [0, -0.06, 0.07], w: 0.012, h: 0.009, e: 4 }, { p: [0, 0.05, 0.12], w: 0.013, h: 0.01, e: 4 },
      { p: [0, 0.18, 0.122], w: 0.013, h: 0.01, e: 4 }, { p: [0, 0.29, 0.07], w: 0.014, h: 0.01, e: 4 }], { segs: 10, steps: 3 }));
  }
  s.hoop(0.1, 0.122, 0.105, 0.128, { segs: 28 });
  s.loft([
    { p: [-0.27, 0.3, -0.005], w: 0.035, h: 0.04, e: 4 }, { p: [-0.12, 0.315, -0.01], w: 0.03, h: 0.05, e: 4 },
    { p: [0.12, 0.315, -0.01], w: 0.03, h: 0.05, e: 4 }, { p: [0.27, 0.3, -0.005], w: 0.035, h: 0.04, e: 4 }], { segs: 16, steps: 3 });
  s.use('armature').lathe([[0, 0.31], [0.085, 0.31], [0.085, 0.34], [0.06, 0.35], [0.052, 0.41], [0.062, 0.415], [0.062, 0.43], [0, 0.43]], { segs: 24 });
  // Slag bottle, insulator bank and feeds on the back.
  s.at({ p: [-0.06, 0.02, -0.215], r: [0.06, 0, 0.12] }, () => {
    s.use('brass').lathe([[0, 0], [0.038, 0.004], [0.05, 0.03], [0.05, 0.2], [0.04, 0.235], [0.018, 0.25], [0.018, 0.275], [0.026, 0.28], [0.026, 0.295], [0, 0.295]], { segs: 22 });
    s.use('iron').hoop(0.05, 0.056, 0.05, 0.068, { segs: 20 }).hoop(0.05, 0.056, 0.16, 0.178, { segs: 20 });
  });
  s.at({ p: [0.075, 0.03, -0.2], r: [0.05, 0, -0.1] }, () => s.use('white').insulators(5, 0.042, 0.041, { segs: 16, taper: 0.15 }));
  cable(s, [[-0.09, 0.3, -0.24], [-0.16, 0.37, -0.23], [-0.24, 0.36, -0.13], [-0.25, 0.32, -0.04]], 0.011);
  cable(s, [[0.05, 0.25, -0.2], [0.02, 0.33, -0.23], [0.0, 0.38, -0.15], [0.02, 0.4, -0.06]], 0.0085);

  // Chest shells: an inverted jar split at the sides, kiln arch in front.
  const jar = [[0.148, -0.13], [0.176, -0.06], [0.216, 0.06], [0.238, 0.17], [0.232, 0.27], [0.186, 0.35], [0.118, 0.392], [0.098, 0.418]];
  const wide = (o) => { o[0] *= 1.13; o[2] *= 0.86; };
  b('chestPlate', 'white').pot(jar, { u0: -0.225, u1: 0.225, nu: 46, nv: 34, t: 0.021, warp: wide, cut: arch(0, 0.385, 0.031, 0.085), focus: [0, 0.036, 0.385, 0.1, 12],
    v0: snapped(0.03, 0.07, 26, 4, 1), rings: 13, amp: 0.0018, mark: { u: 0.135, v: 0.62, size: 0.07 } });
  // Bronze fillet around the kiln mouth, and its grate.
  s.use('brass').tube([[-0.057, 0.078, 0.2], [-0.059, 0.14, 0.207], [-0.042, 0.186, 0.21], [0, 0.206, 0.211], [0.042, 0.186, 0.21], [0.059, 0.14, 0.207], [0.057, 0.078, 0.2]], 0.0075, { sides: 8, steps: 4 });
  s.at({ p: [0, 0.137, 0.184] }, () => grate(s, 0.05, 0.062, 3, 0.0048));
  b('backPlate', 'white').pot(jar, { u0: 0.285, u1: 0.715, nu: 40, nv: 28, t: 0.02, warp: wide, v0: snapped(0.1, 0.16, 20, 9, 1), rings: 13, amp: 0.0018,
    cut: cuts(oval(0.44, 0.5, 0.042, 0.075), oval(0.56, 0.5, 0.042, 0.075)) });
  s.use('celadon').pot([[0.105, 0.385], [0.12, 0.4], [0.118, 0.425], [0.132, 0.452]], { nu: 40, nv: 6, t: 0.013, rings: 2, v1: snapped(1, 0.5, 9, 31) });

  // Neck and jug head. The slit is upright; the ear-like handle breaks the symmetry.
  b('neck', 'iron').lathe([[0, 0], [0.047, 0], [0.047, 0.012], [0.034, 0.018], [0.044, 0.028], [0.034, 0.038], [0.044, 0.048], [0.034, 0.058], [0.046, 0.07], [0.046, 0.085], [0, 0.085]], { segs: 20, bevel: 0.002 });
  b('head', 'molten').lathe([[0, 0.03], [0.062, 0.045], [0.09, 0.1], [0.074, 0.165], [0, 0.185]], { segs: 18 });
  s.use('iron');
  for (const y of [0.078, 0.122]) s.tube([-0.85, -0.42, 0, 0.42, 0.85].map((a) => [Math.sin(a) * 0.103, y, Math.cos(a) * 0.109 + 0.014]), 0.0045, { sides: 6, steps: 1 });
  s.use('iron').hoop(0.06, 0.082, 0.015, 0.035, { segs: 24 });
  s.loft([{ p: [0, 0.03, -0.075], w: 0.02, h: 0.01, e: 4 }, { p: [0, 0.12, -0.095], w: 0.018, h: 0.01, e: 4 }, { p: [0, 0.2, -0.06], w: 0.016, h: 0.01, e: 4 }], { segs: 10 });
  const jug = [[0.082, 0.0], [0.098, 0.035], [0.12, 0.092], [0.121, 0.135], [0.1, 0.182], [0.06, 0.216], [0.04, 0.243], [0.041, 0.268], [0.055, 0.29]];
  b('mask', 'white').pot(jug, { u0: -0.5, u1: 0.5, nu: 40, nv: 26, t: 0.012, rings: 11, amp: 0.0013, v1: snapped(1, 0.1, 7, 12),
    warp: (o) => { o[2] = o[2] * 1.06 + 0.02 * smooth(0.02, 0.12, o[1]) * (o[2] > 0 ? 1 : 0); },
    focus: [0, 0.125, 0.4, 0.2, 34], cut: cuts(arch(0, 0.4, 0.024, 0.18), arch(0.082, 0.42, 0.021, 0.115), arch(-0.082, 0.42, 0.021, 0.115)),
    mark: { u: -0.24, v: 0.4, size: 0.055 } });
  s.tube([[-0.04, 0.252, -0.022], [-0.085, 0.262, -0.05], [-0.137, 0.215, -0.066], [-0.143, 0.14, -0.062], [-0.112, 0.085, -0.05]], (t) => 0.0125 + 0.004 * Math.abs(t - 0.5), { sides: 12, steps: 5 });
  s.use('celadon').pot([[0.09, -0.006], [0.107, 0.008], [0.11, 0.024], [0.104, 0.034]], { nu: 38, nv: 5, t: 0.009, rings: 1 });

  for (const [k, x] of [['L', 1], ['R', -1]]) { arm(s, b, k, x); leg(s, b, k, x); }

  // The dish: a wide platter tipped off the left shoulder, foot ring outwards.
  b('dish', 'celadon').at({ p: [0.045, 0.02, 0], r: [0.12, 0, -0.98] }, () => {
    s.pot([[0.226, -0.032], [0.214, -0.012], [0.168, 0.034], [0.1, 0.058], [0.012, 0.062]], { nu: 84, nv: 15, t: 0.017, rings: 6, amp: 0.0024,
      v0: snapped(0, 0.2, 13, 5, 1), mark: { u: 0.2, v: 0.62, size: 0.085 } });
    s.use('white').at({ p: [0, 0.052, 0] }, () => s.pot([[0.076, 0], [0.074, 0.018], [0.07, 0.026]], { nu: 40, nv: 4, t: 0.011, rings: 1 }));
    s.use('brass').at({ p: [0, 0.058, 0] }, () => { s.drum(0.03, 0, 0.012, { segs: 20 }); s.at({ p: [0, 0.012, 0] }, () => s.bolt(0.013)); });
  });
  b('cup', 'white').at({ p: [-0.028, 0.012, 0], r: [0, 0, 0.62] }, () => {
    s.pot([[0.118, -0.095], [0.118, -0.05], [0.104, 0.0], [0.066, 0.036], [0.018, 0.048]], { nu: 40, nv: 16, t: 0.014, rings: 5, v0: snapped(0, 0.24, 9, 17, 1) });
    s.use('brass').at({ p: [0, 0.046, 0] }, () => s.bolt(0.014));
  });

  // Skirt: a bell split into three so the legs can drive through it.
  const bell = [[0.275, -0.262], [0.262, -0.235], [0.232, -0.16], [0.19, -0.07], [0.166, 0.0], [0.158, 0.03]];
  const band = (rings, seed) => { const a = throwing(rings, 0.0022, seed), c = thumbed(22, 0.86, 0.09, 0.006); return (u, v, p) => a(u, v, p) + c(u, v); };
  const flat = (o) => { o[0] *= 1.06; o[2] *= 0.9; };
  b('skirtL', 'celadon').pot(bell, { u0: 0.018, u1: 0.3, nu: 34, nv: 26, t: 0.017, warp: flat, disp: band(8, 2), v0: snapped(0, 0.13, 22, 21, 1) });
  b('skirtR', 'celadon').pot(bell, { u0: -0.3, u1: -0.018, nu: 34, nv: 26, t: 0.017, warp: flat, disp: band(8, 6), v0: snapped(0, 0.3, 17, 27, 1), mark: { u: -0.14, v: 0.45, size: 0.08 } });
  b('skirtB', 'white').pot(bell, { u0: 0.33, u1: 0.67, nu: 36, nv: 24, t: 0.017, warp: flat, disp: band(8, 8), v0: snapped(0, 0.14, 19, 33, 1) });

  lance(s, b);
}

function arm(s, b, k, x) {
  b(`upperArm${k}`, 'iron'); hinge(s, 0.05, 0.055);
  s.use('armature').loft([
    { p: [0, -0.02, 0], w: 0.034, h: 0.04, e: 3.4 }, { p: [0, -0.11, 0.004], w: 0.024, h: 0.034, e: 3.6 },
    { p: [0, -0.2, 0], w: 0.025, h: 0.036, e: 3.6 }, { p: [0, -0.27, 0], w: 0.03, h: 0.036, e: 3.2 }], { segs: 16 });
  s.use('brass').hoop(0.03, 0.044, -0.17, -0.145, { segs: 18 });
  cable(s, [[0.03 * x, -0.04, -0.035], [0.055 * x, -0.12, -0.055], [0.045 * x, -0.2, -0.05], [0.02 * x, -0.26, -0.035]], 0.0085);
  b(`lowerArm${k}`, 'iron'); hinge(s, 0.04, 0.046);
  s.use('white').at({ p: [0, -0.115, 0] }, () => s.insulators(2, 0.05, 0.04, { segs: 18 }));
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.026, h: 0.028, e: 3 }, { p: [0, -0.15, 0], w: 0.022, h: 0.024, e: 3 }, { p: [0, -0.265, 0], w: 0.026, h: 0.022, e: 3 }], { segs: 14 });
  b(`sleeve${k}`, k === 'L' ? 'white' : 'celadon').pot([[0.044, -0.268], [0.05, -0.255], [0.06, -0.19], [0.068, -0.12], [0.064, -0.07], [0.074, -0.05]],
    { u0: -0.4, u1: 0.4, nu: 34, nv: 20, t: 0.0125, rings: 8, amp: 0.0014, v1: snapped(1, 0.14, 11, x > 0 ? 41 : 45) });
  s.use('brass').at({ p: [0, -0.235, 0.056], r: [HALF, 0, 0] }, () => s.bolt(0.009));

  // Hand: three cast fingers and a thumb around whatever it holds.
  b(`hand${k}`, 'iron').loft([{ p: [0, 0.02, 0], w: 0.026, h: 0.026, e: 3 }, { p: [0, -0.03, 0.004], w: 0.02, h: 0.038, e: 4 }, { p: [0, -0.07, 0.006], w: 0.018, h: 0.042, e: 4 }], { segs: 14 });
  for (let i = 0; i < 3; i++) {
    const z = 0.036 - i * 0.03;
    s.use('armature').loft([
      { p: [0.004 * x, -0.066, z], w: 0.013, h: 0.013, e: 3.4 }, { p: [0.008 * x, -0.098, z], w: 0.012, h: 0.012, e: 3.4 },
      { p: [-0.02 * x, -0.118, z], w: 0.011, h: 0.012, e: 3.4 }, { p: [-0.046 * x, -0.1, z], w: 0.009, h: 0.01, e: 3.2 }], { segs: 9, steps: 3 });
  }
  s.loft([{ p: [-0.016 * x, -0.03, 0.03], w: 0.012, h: 0.013, e: 3 }, { p: [-0.045 * x, -0.045, 0.045], w: 0.011, h: 0.012, e: 3 }, { p: [-0.052 * x, -0.078, 0.04], w: 0.009, h: 0.01, e: 3 }], { segs: 9 });
}

function leg(s, b, k, x) {
  b(`upperLeg${k}`, 'iron'); hinge(s, 0.062, 0.05);
  s.use('armature').loft([
    { p: [0, -0.02, 0], w: 0.044, h: 0.052, e: 3.4 }, { p: [0, -0.14, 0.008], w: 0.032, h: 0.046, e: 3.8 },
    { p: [0, -0.3, 0.004], w: 0.029, h: 0.04, e: 3.8 }, { p: [0, -0.4, 0], w: 0.034, h: 0.042, e: 3.2 }], { segs: 18 });
  cable(s, [[-0.03 * x, -0.06, -0.04], [-0.05 * x, -0.18, -0.055], [-0.045 * x, -0.32, -0.05], [-0.02 * x, -0.4, -0.04]], 0.009);
  b(`cuisse${k}`, 'white').pot([[0.066, -0.36], [0.077, -0.3], [0.09, -0.19], [0.094, -0.1], [0.086, -0.05]],
    { u0: -0.3, u1: 0.3, nu: 32, nv: 20, t: 0.014, rings: 9, amp: 0.0016, v0: snapped(0, 0.14, 13, x > 0 ? 51 : 57, 1) });

  b(`lowerLeg${k}`, 'iron'); hinge(s, 0.052, 0.054);
  s.use('white').at({ p: [0, 0, 0.05], r: [HALF, 0, 0] }, () => s.lathe([[0.04, 0], [0.048, 0.006], [0.043, 0.02], [0.022, 0.032], [0, 0.036]], { segs: 22, wear: 0.4 }));
  s.use('armature').loft([
    { p: [0, -0.02, 0], w: 0.032, h: 0.036, e: 3.2 }, { p: [0, -0.16, -0.004], w: 0.027, h: 0.036, e: 3.6 },
    { p: [0, -0.3, 0], w: 0.024, h: 0.03, e: 3.6 }, { p: [0, -0.4, 0], w: 0.03, h: 0.032, e: 3 }], { segs: 16 });
  b(`greave${k}`, 'celadon').pot([[0.084, -0.395], [0.072, -0.365], [0.062, -0.3], [0.07, -0.2], [0.082, -0.11], [0.076, -0.055], [0.084, -0.035]],
    { u0: -0.34, u1: 0.34, nu: 36, nv: 26, t: 0.0135, rings: 12, amp: 0.0016, v1: snapped(1, 0.1, 12, x > 0 ? 61 : 67) });
  s.use('brass').at({ p: [0, -0.33, 0.062], r: [HALF - 0.1, 0, 0] }, () => s.bolt(0.009));

  b(`foot${k}`, 'iron'); hinge(s, 0.036, 0.046);
  s.loft([
    { p: [0, -0.02, -0.085], w: 0.034, h: 0.026, e: 3.6 }, { p: [0, -0.045, -0.03], w: 0.044, h: 0.045, e: 3.8 },
    { p: [0, -0.06, 0.05], w: 0.05, h: 0.038, e: 4 }, { p: [0, -0.082, 0.115], w: 0.05, h: 0.022, e: 4 }], { segs: 18, up: [0, 1, 0] });
  s.use('armature').loft([{ p: [0, -0.098, -0.1], w: 0.04, h: 0.012, e: 6 }, { p: [0, -0.098, 0.03], w: 0.056, h: 0.012, e: 6 }, { p: [0, -0.098, 0.15], w: 0.05, h: 0.012, e: 6 }], { segs: 16, up: [0, 1, 0] });
  s.use('white').at({ p: [0, -0.098, 0.085] }, () => s.shell((u, v, o) => {
    const a = (u - 0.5) * Math.PI * 1.15, r = 1 - 0.82 * v ** 2.2;
    o[0] = Math.sin(a) * 0.064 * r; o[1] = 0.004 + 0.062 * Math.sin(v * HALF); o[2] = Math.cos(a) * 0.09 * r - 0.012;
    return o;
  }, { nu: 26, nv: 12, t: 0.01, v1: snapped(0.94, 0.2, 5, 71 + x) }));

  b(`ram${k}`); ram(s, 0.0185, 0.16);
  b(`rod${k}`); rod(s, 0.0095, 0.32);
}

/** Slag lance. Origin at the grip, barrel along +Z, 1.0 m long; the muzzle is at (0, 0.07, 0.72). */
function lance(s, b) {
  b('gun', 'iron').loft([
    { p: [0, 0.055, -0.26], w: 0.022, h: 0.04, e: 4 }, { p: [0, 0.06, -0.12], w: 0.026, h: 0.032, e: 4 },
    { p: [0, 0.065, 0.02], w: 0.032, h: 0.044, e: 4.5 }, { p: [0, 0.068, 0.17], w: 0.03, h: 0.038, e: 4.5 }], { segs: 18, up: [0, 1, 0] });
  s.loft([{ p: [0, 0.03, 0.0], w: 0.015, h: 0.022, e: 3.4 }, { p: [0, -0.03, -0.016], w: 0.016, h: 0.021, e: 3.2 }, { p: [0, -0.075, -0.026], w: 0.017, h: 0.024, e: 3.2 }], { segs: 12 });
  s.loft([{ p: [0, 0.02, 0.05], w: 0.006, h: 0.006, e: 3 }, { p: [0, -0.022, 0.04], w: 0.006, h: 0.006, e: 3 }, { p: [0, -0.022, 0.012], w: 0.006, h: 0.006, e: 3 }], { segs: 8 });
  // Butt plate: a curved sherd.
  s.use('white').at({ p: [0, 0.045, -0.275] }, () => s.shell((u, v, o) => {
    const a = (u - 0.5) * 1.9;
    o[0] = Math.sin(a) * 0.034; o[1] = (v - 0.5) * 0.15; o[2] = -0.012 - Math.cos(a) * 0.012 + 0.07 * (v - 0.5) ** 2;
    return o;
  }, { nu: 12, nv: 12, t: 0.011, flip: true, v0: snapped(0, 0.12, 5, 77, 1) }));
  // Barrel: iron liner, ceramic insulator stack, brass throat.
  s.use('armature').at({ p: [0, 0.07, 0.15], r: [HALF, 0, 0] }, () => s.lathe([[0, 0], [0.028, 0], [0.028, 0.03], [0.017, 0.035], [0.017, 0.5], [0, 0.5]], { segs: 18 }));
  s.use('white').at({ p: [0, 0.07, 0.19], r: [HALF, 0, 0] }, () => s.insulators(6, 0.043, 0.042, { segs: 20, taper: 0.32 }));
  s.use('brass').at({ p: [0, 0.07, 0.46], r: [HALF, 0, 0] }, () => {
    s.lathe([[0.017, 0], [0.026, 0], [0.026, 0.05], [0.021, 0.055], [0.021, 0.11], [0.03, 0.135], [0.038, 0.2], [0.041, 0.255], [0.036, 0.258], [0.024, 0.2], [0.015, 0.12], [0, 0.118]], { segs: 24, bevel: 0.002 });
    s.use('iron').at({ p: [0, 0.02, 0] }, () => s.bolts(6, 0.026, 0.004));
  });
  s.use('molten').at({ p: [0, 0.07, 0.585], r: [HALF, 0, 0] }, () => s.lathe([[0.0, 0.0], [0.016, 0.0], [0.02, 0.04], [0, 0.03]], { segs: 14 }));
  // Slag flask slung on top with a feed line to the throat.
  s.use('celadon').at({ p: [0, 0.128, 0.055], r: [HALF, 0, 0] }, () => s.pot([[0.012, -0.08], [0.032, -0.07], [0.04, -0.03], [0.038, 0.03], [0.022, 0.062], [0.018, 0.085]],
    { nu: 32, nv: 18, t: 0.006, rings: 6, amp: 0.001, cut: arch(0.5, 0.5, 0.09, 0.16) }));
  s.use('molten').at({ p: [0, 0.128, 0.05], r: [HALF, 0, 0] }, () => s.lathe([[0, -0.065], [0.026, -0.05], [0.03, 0], [0.026, 0.045], [0, 0.055]], { segs: 14 }));
  s.use('iron').at({ p: [0, 0.128, 0.09], r: [HALF, 0, 0] }, () => s.hoop(0.036, 0.043, 0, 0.012, { segs: 20 }));
  s.at({ p: [0, 0.128, 0], r: [HALF, 0, 0] }, () => s.hoop(0.039, 0.045, 0, 0.012, { segs: 20 }));
  cable(s, [[0, 0.128, 0.14], [0.012, 0.15, 0.2], [0.025, 0.13, 0.3], [0.018, 0.09, 0.42]], 0.0065);
  forward(s, [0, 0.024, 0.24], () => s.use('iron').drum(0.012, 0, 0.12, { segs: 10 }));
}
