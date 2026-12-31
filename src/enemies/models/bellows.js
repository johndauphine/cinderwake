/**
 * Bellows: a walking bottle kiln, 2.6 m. The belly is a front bowl and three loose hoops that spread as it draws
 * breath; the head is a lidded jar whose lid rattles before each gout. Right arm is a burner horn, left arm a
 * weighted crusher. The louvred vent on its back is the weak point.
 * Humanoid skeleton with an identity bind pose.
 */
import { Rig } from '../pose.js';
import { throwing, curve } from '../kit.js';
import { HALF, forward, oval, snapped, rod, ram, hinge, cable, thumbed } from './parts.js';

export const DIM = { hip: 0.33, thigh: 0.46, shin: 0.45, ankle: 0.17, upper: 0.5, fore: 0.52, stand: 1.12 };

export const rig = new Rig()
  .bone('hips', null)
  .bone('spine', 'hips', [0, 0.14, 0])
  .bone('chest', 'spine', [0, 0.34, 0])
  .bone('neck', 'chest', [0, 0.45, 0.2])
  .bone('head', 'neck', [0, 0.06, 0.04])
  .bone('lid', 'head', [0, 0.215, 0]);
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
// The breathing belly, front to back.
rig.bone('bowl', 'spine', [0, 0.16, 0.14], { hp: 190, part: 'belly' })
  .bone('hoop1', 'spine', [0, 0.16, 0.1])
  .bone('hoop2', 'spine', [0, 0.16, 0.0])
  .bone('hoop3', 'spine', [0, 0.16, -0.1])
  .bone('vent', 'chest', [0, 0.02, -0.52])
  .bone('mask', 'head', [0, 0, 0], { hp: 70, part: 'head' })
  .bone('padL', 'upperArmL', [0, 0, 0], { hp: 110, part: 'armL' })
  .bone('padR', 'upperArmR', [0, 0, 0], { hp: 110, part: 'armR' })
  .bone('mantle', 'chest', [0, 0, 0], { hp: 120, part: 'back' });
for (const k of ['L', 'R']) {
  rig.bone(`sleeve${k}`, `lowerArm${k}`, [0, 0, 0], { hp: 80, part: `arm${k}` })
    .bone(`cuisse${k}`, `upperLeg${k}`, [0, 0, 0], { hp: 90, part: `leg${k}` })
    .bone(`greave${k}`, `lowerLeg${k}`, [0, 0, 0], { hp: 90, part: `leg${k}` });
}

export function sculpt(s) {
  const b = (n, mat) => s.on(rig.id[n], mat);

  b('hips', 'iron').loft([{ p: [-0.38, -0.04, 0], w: 0.1, h: 0.11, e: 4 }, { p: [-0.15, 0.0, 0], w: 0.12, h: 0.16, e: 4 }, { p: [0.15, 0.0, 0], w: 0.12, h: 0.16, e: 4 }, { p: [0.38, -0.04, 0], w: 0.1, h: 0.11, e: 4 }], { segs: 22, steps: 4 });
  s.use('armature').lathe([[0, 0.08], [0.27, 0.08], [0.27, 0.12], [0.22, 0.13], [0.22, 0.18], [0, 0.18]], { segs: 32, bevel: 0.008 });
  s.at({ p: [0, 0.12, 0] }, () => s.bolts(12, 0.245, 0.014));
  s.use('celadon').at({ p: [0, 0.02, 0] }, () => s.pot([[0.36, -0.3], [0.33, -0.22], [0.27, -0.08], [0.235, 0.04]], { u0: -0.09, u1: 0.09, nu: 16, nv: 14, t: 0.026, rings: 5, v0: snapped(0, 0.2, 14, 3, 1) }));

  // Boiler: the iron drum everything hangs from, with the furnace inside.
  forward(b('spine', 'molten'), [0, 0.16, -0.22], () => s.lathe([[0, 0], [0.2, 0.02], [0.34, 0.1], [0.4, 0.22], [0.38, 0.36], [0.26, 0.5], [0, 0.56]], { segs: 34 }));
  s.use('iron');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.35;
    s.at({ p: [0, 0.16, 0], r: [0, 0, a] }, () => s.loft([{ p: [0, 0.3, -0.34], w: 0.026, h: 0.02, e: 4 }, { p: [0, 0.44, -0.18], w: 0.024, h: 0.022, e: 4 }, { p: [0, 0.47, 0.02], w: 0.024, h: 0.022, e: 4 }, { p: [0, 0.43, 0.2], w: 0.024, h: 0.02, e: 4 }], { segs: 8, steps: 3, up: [0, 1, 0] }));
  }
  s.use('armature'); forward(s, [0, 0.16, -0.44], () => { s.lathe([[0, 0], [0.3, 0], [0.38, 0.04], [0.42, 0.12], [0.42, 0.2], [0.39, 0.2], [0, 0.12]], { segs: 36, bevel: 0.01 }); s.use('brass').at({ p: [0, 0.2, 0] }, () => s.bolts(18, 0.405, 0.012)); });

  // Front bowl with the kiln mouth: brick-toothed arch, iron door bars, a rolled brass sill.
  const front = (prof, o) => forward(s, [0, 0, 0], () => s.pot(prof, o));
  const bowl = [[0.585, 0.1], [0.592, 0.15], [0.56, 0.25], [0.46, 0.37], [0.29, 0.45], [0.09, 0.476], [0.012, 0.478]], wall = curve(bowl), ring = [];
  b('bowl', 'white'); front(bowl, { nu: 92, nv: 34, t: 0.036, focus: [0, 0, 0.74, 0.17, 18], rings: 13, amp: 0.0035, v0: snapped(0, 0.13, 26, 5, 1), mark: { u: 0.61, v: 0.5, size: 0.17 },
    // u = 0 points down here, so the mouth is measured in the plane of the bowl instead.
    cut: (u, v) => { const r = wall(v, ring)[0], w = u * Math.PI * 2, x = Math.sin(w) * r, y = -Math.cos(w) * r; return Math.hypot(x / 0.2, (y + 0.02) / (y < -0.02 ? 0.17 : 0.22)) * 0.5 - 0.5; } });
  s.use('iron').tube([[-0.15, -0.15, 0.462], [-0.205, -0.02, 0.466], [-0.15, 0.14, 0.462], [0, 0.205, 0.462], [0.15, 0.14, 0.462], [0.205, -0.02, 0.466], [0.15, -0.15, 0.462]], 0.023, { sides: 12, steps: 6 });
  s.use('iron').loft([{ p: [-0.21, -0.175, 0.445], w: 0.022, h: 0.03, e: 4 }, { p: [0, -0.18, 0.475], w: 0.022, h: 0.034, e: 4 }, { p: [0.21, -0.175, 0.445], w: 0.022, h: 0.03, e: 4 }], { segs: 10, up: [0, 1, 0] });
  for (const x of [-0.11, -0.037, 0.037, 0.11]) s.loft([{ p: [x, -0.17, 0.44], w: 0.011, h: 0.015, e: 3.4 }, { p: [x, 0.0, 0.462], w: 0.011, h: 0.015, e: 3.4 }, { p: [x, 0.16 - Math.abs(x) * 0.55, 0.445], w: 0.011, h: 0.015, e: 3.4 }], { segs: 8, steps: 3 });
  s.loft([{ p: [-0.17, 0.02, 0.455], w: 0.01, h: 0.012, e: 3.4 }, { p: [0, 0.02, 0.478], w: 0.01, h: 0.012, e: 3.4 }, { p: [0.17, 0.02, 0.455], w: 0.01, h: 0.012, e: 3.4 }], { segs: 8, up: [0, 1, 0] });

  // Hoops: pinched rings, each its own bone, sliding on the ribs.
  [['hoop1', 'celadon', 0.6, 7], ['hoop2', 'white', 0.615, 8], ['hoop3', 'celadon', 0.6, 9]].forEach(([n, m, r, seed]) => {
    b(n, m); front([[r - 0.055, -0.052], [r - 0.012, -0.036], [r + 0.012, 0.0], [r - 0.012, 0.036], [r - 0.055, 0.052]], { nu: 72, nv: 8, t: 0.022, rings: 1, disp: (u, v, p) => throwing(2, 0.004, seed)(u, v, p) + thumbed(34, 0.5, 0.5, 0.012)(u, v) });
  });

  // Chest bar, smoke stack and feed pipes.
  b('chest', 'iron').loft([{ p: [-0.72, 0.32, -0.02], w: 0.085, h: 0.095, e: 4 }, { p: [-0.35, 0.36, -0.06], w: 0.075, h: 0.12, e: 4 }, { p: [0.35, 0.36, -0.06], w: 0.075, h: 0.12, e: 4 }, { p: [0.72, 0.32, -0.02], w: 0.085, h: 0.095, e: 4 }], { segs: 20, steps: 4 });
  s.use('armature').lathe([[0, 0.3], [0.2, 0.3], [0.2, 0.38], [0.15, 0.4], [0.15, 0.44], [0, 0.44]], { segs: 26, bevel: 0.008 });
  s.at({ p: [0.24, 0.3, -0.3], r: [-0.22, 0, -0.1] }, () => {
    s.use('white').pot([[0.14, 0], [0.128, 0.1], [0.1, 0.28], [0.088, 0.44], [0.1, 0.5], [0.112, 0.52]], { nu: 36, nv: 24, t: 0.02, rings: 11, v1: snapped(1, 0.16, 7, 12), mark: { u: 0.55, v: 0.4, size: 0.09 } });
    s.use('iron').hoop(0.118, 0.136, 0.12, 0.15, { segs: 26 }).hoop(0.096, 0.112, 0.34, 0.365, { segs: 26 });
  });
  s.at({ p: [-0.2, 0.3, -0.34], r: [-0.3, 0, 0.16] }, () => {
    s.use('celadon').pot([[0.1, 0], [0.09, 0.1], [0.072, 0.22], [0.066, 0.3]], { nu: 30, nv: 14, t: 0.016, rings: 7, v1: snapped(1, 0.4, 6, 18) });
    s.use('iron').hoop(0.084, 0.1, 0.08, 0.105, { segs: 22 });
  });
  s.use('iron').tube([[-0.24, 0.2, -0.42], [-0.44, 0.34, -0.4], [-0.62, 0.42, -0.24], [-0.7, 0.38, -0.08]], 0.034, { sides: 10, steps: 5 });
  s.use('brass').aim([-0.24, 0.2, -0.42], [-0.2, 0.14, 0.02], () => s.lathe([[0.034, 0], [0.056, 0], [0.056, 0.03], [0.036, 0.034]], { segs: 16 }));
  cable(s, [[0.3, 0.1, -0.44], [0.46, 0.2, -0.42], [0.58, 0.34, -0.26], [0.66, 0.34, -0.1]], 0.018);

  // Mantle: a broken collar over the shoulders and back, open where the vent is.
  b('mantle', 'white').pot([[0.62, 0.0], [0.6, 0.16], [0.52, 0.32], [0.38, 0.43], [0.25, 0.47], [0.22, 0.5]], { u0: 0.2, u1: 0.8, nu: 64, nv: 26, t: 0.03, rings: 8, amp: 0.0035, warp: (o) => { o[0] *= 1.04; o[2] = o[2] * 0.86 - 0.02; },
    v0: snapped(0, 0.24, 26, 21, 1), cut: oval(0.5, 0.0, 0.07, 0.42), mark: { u: 0.31, v: 0.4, size: 0.15 } });

  // Vent: louvres over raw heat, between two iron petals.
  forward(b('vent', 'molten'), [0, 0, 0], () => s.lathe([[0, -0.05], [0.13, -0.05], [0.13, 0.03], [0, 0.03]], { segs: 24 }));
  s.use('iron').at({ r: [-HALF, 0, 0] }, () => { s.hoop(0.135, 0.185, -0.04, 0.05, { segs: 30, bevel: 0.008 }); s.at({ p: [0, 0.05, 0] }, () => s.bolts(8, 0.16, 0.012)); });
  for (let i = -2; i <= 2; i++) s.use('armature').at({ p: [0, i * 0.05, -0.048], r: [0.6, 0, 0] }, () => s.loft([{ p: [-0.13 * Math.cos(i * 0.42), 0, 0], w: 0.005, h: 0.024, e: 4 }, { p: [0.13 * Math.cos(i * 0.42), 0, 0], w: 0.005, h: 0.024, e: 4 }], { segs: 8, steps: 2 }));

  // Head: a squat firing jar sunk between the shoulders, one barred slit across it, under a wide iron-shod lid.
  b('neck', 'iron').lathe([[0, -0.04], [0.13, -0.04], [0.13, 0], [0.105, 0.01], [0.12, 0.025], [0.105, 0.04], [0.12, 0.055], [0, 0.07]], { segs: 24 });
  b('head', 'molten').lathe([[0, 0.02], [0.1, 0.04], [0.128, 0.1], [0.1, 0.17], [0, 0.185]], { segs: 22 });
  s.use('iron').hoop(0.15, 0.176, 0.0, 0.03, { segs: 28 });
  for (const w of [-0.62, -0.31, 0, 0.31, 0.62]) s.at({ r: [0, w, 0] }, () => s.loft([{ p: [0, 0.05, 0.166], w: 0.008, h: 0.011, e: 4 }, { p: [0, 0.115, 0.182], w: 0.008, h: 0.011, e: 4 }, { p: [0, 0.18, 0.176], w: 0.008, h: 0.011, e: 4 }], { segs: 8, steps: 2 }));
  b('mask', 'white').pot([[0.15, 0], [0.172, 0.03], [0.2, 0.09], [0.204, 0.14], [0.19, 0.185], [0.182, 0.205]], { u0: -0.5, u1: 0.5, nu: 60, nv: 24, t: 0.02, rings: 7,
    focus: [0, 0.16, 0.52, 0.16, 20], cut: oval(0, 0.52, 0.15, 0.13), v0: snapped(0, 0.12, 12, 27, 1), mark: { u: 0.27, v: 0.5, size: 0.08 } });
  b('lid', 'celadon').pot([[0.262, -0.052], [0.25, -0.03], [0.19, 0.012], [0.11, 0.045], [0.05, 0.056]], { nu: 52, nv: 14, t: 0.018, rings: 5, v0: snapped(0, 0.24, 11, 26, 1) });
  s.use('iron').lathe([[0.03, 0.03], [0.062, 0.05], [0.062, 0.066], [0.045, 0.07], [0.045, 0.1], [0.054, 0.104], [0.054, 0.12], [0, 0.12]], { segs: 18 });
  for (const w of [0.8, 2.37, 3.95, 5.5]) s.at({ r: [0, w, 0] }, () => s.loft([{ p: [0, 0.066, 0.05], w: 0.013, h: 0.007, e: 4 }, { p: [0, 0.03, 0.17], w: 0.013, h: 0.007, e: 4 }, { p: [0, -0.02, 0.25], w: 0.013, h: 0.007, e: 4 }], { segs: 8, steps: 3, up: [0, 1, 0] }));

  for (const [k, x] of [['L', 1], ['R', -1]]) { leg(s, b, k, x); arm(s, b, k, x); }
}

function leg(s, b, k, x) {
  b(`upperLeg${k}`, 'iron'); hinge(s, 0.12, 0.11);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.085, h: 0.095, e: 3.8 }, { p: [0, -0.2, 0.01], w: 0.066, h: 0.082, e: 4 }, { p: [0, -DIM.thigh + 0.02, 0], w: 0.07, h: 0.08, e: 3.6 }], { segs: 18 });
  b(`cuisse${k}`, 'white').pot([[0.17, -0.4], [0.19, -0.32], [0.215, -0.18], [0.2, -0.04], [0.21, 0.0]], { u0: -0.36, u1: 0.36, nu: 44, nv: 18, t: 0.026, rings: 7, amp: 0.003, v0: snapped(0, 0.2, 15, 31 + x, 1), v1: snapped(1, 0.1, 9, 35 + x) });
  b(`lowerLeg${k}`, 'iron'); hinge(s, 0.105, 0.11);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.07, h: 0.075, e: 3.6 }, { p: [0, -0.22, 0], w: 0.058, h: 0.066, e: 4 }, { p: [0, -DIM.shin + 0.02, 0], w: 0.07, h: 0.07, e: 3.6 }], { segs: 18 });
  b(`greave${k}`, 'celadon').pot([[0.25, -0.5], [0.232, -0.46], [0.186, -0.34], [0.172, -0.22], [0.186, -0.1], [0.202, -0.07]], { u0: -0.4, u1: 0.4, nu: 48, nv: 22, t: 0.026, rings: 9, amp: 0.003, v1: snapped(1, 0.16, 12, 41 + x), mark: { u: 0.12 * x, v: 0.55, size: 0.12 } });
  s.use('brass').at({ p: [0, -0.4, 0.208], r: [HALF - 0.25, 0, 0] }, () => s.bolt(0.022));
  // Foot: a squat iron pad with a ceramic boot and four short claws of kiln furniture.
  b(`foot${k}`, 'iron').lathe([[0, -0.17], [0.19, -0.17], [0.2, -0.15], [0.2, -0.12], [0.15, -0.09], [0.1, -0.02], [0.1, 0.03], [0, 0.04]], { segs: 26, bevel: 0.012 });
  s.use('white'); s.ring(4, 0.17, () => s.at({ p: [0, -0.105, 0], r: [0.18, 0, 0] }, () => s.pot([[0.058, -0.056], [0.056, -0.02], [0.038, 0.03], [0.012, 0.05]], { nu: 16, nv: 7, t: 0.012, rings: 2 })), { start: 0.4 });
  b(`ram${k}`); ram(s, 0.034, 0.18);
  b(`rod${k}`); rod(s, 0.018, 0.39);
}

function arm(s, b, k, x) {
  b(`upperArm${k}`, 'iron'); hinge(s, 0.125, 0.13);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.08, h: 0.09, e: 3.8 }, { p: [0, -0.24, 0], w: 0.06, h: 0.075, e: 4 }, { p: [0, -DIM.upper + 0.02, 0], w: 0.07, h: 0.075, e: 3.6 }], { segs: 18 });
  s.use('white').at({ p: [0, -0.42, 0] }, () => s.insulators(4, 0.105, 0.05, { segs: 24 }));
  b(`pad${k}`, x > 0 ? 'celadon' : 'white').at({ p: [0.05 * x, 0.03, 0], r: [0, 0, -0.5 * x] }, () => {
    s.pot([[0.29, -0.24], [0.285, -0.16], [0.24, -0.02], [0.14, 0.075], [0.03, 0.1]], { nu: 56, nv: 20, t: 0.03, rings: 7, amp: 0.0035, v0: snapped(0, 0.26, 13, 51 + x, 1), mark: { u: 0.02, v: 0.42, size: 0.14 } });
    s.use('brass').at({ p: [0, 0.095, 0] }, () => { s.drum(0.05, 0, 0.018, { segs: 20 }); s.at({ p: [0, 0.018, 0] }, () => s.bolt(0.024)); });
  });
  b(`lowerArm${k}`, 'iron'); hinge(s, 0.095, 0.1);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.065, h: 0.07, e: 3.6 }, { p: [0, -0.26, 0], w: 0.055, h: 0.06, e: 4 }, { p: [0, -DIM.fore + 0.02, 0], w: 0.07, h: 0.07, e: 3.6 }], { segs: 18 });
  b(`sleeve${k}`, x > 0 ? 'white' : 'celadon').pot([[0.15, -0.46], [0.165, -0.42], [0.158, -0.3], [0.132, -0.16], [0.146, -0.1]], { u0: -0.42, u1: 0.42, nu: 44, nv: 18, t: 0.024, rings: 8, amp: 0.003, v1: snapped(1, 0.18, 12, 61 + x) });
  if (x > 0) crusher(s, b); else horn(s, b);
  b(`armRam${k}`); ram(s, 0.03, 0.2);
  b(`armRod${k}`); rod(s, 0.016, 0.37);
}

/** Left hand: a drum of stoneware between iron tongs. */
function crusher(s, b) {
  b('handL', 'iron').lathe([[0, 0.04], [0.1, 0.03], [0.12, -0.02], [0.12, -0.07], [0, -0.08]].reverse(), { segs: 22, bevel: 0.01 });
  for (const a of [0.5, 2.6, 4.7]) {
    s.at({ r: [0, a, 0] }, () => {
      s.use('iron').loft([{ p: [0, -0.03, 0.1], w: 0.034, h: 0.03, e: 4 }, { p: [0, -0.14, 0.185], w: 0.036, h: 0.034, e: 4 }, { p: [0, -0.27, 0.165], w: 0.028, h: 0.028, e: 4 }, { p: [0, -0.36, 0.09], w: 0.014, h: 0.014, e: 3 }], { segs: 12, steps: 4 });
      s.use('white').at({ p: [0, -0.15, 0.2], r: [HALF, 0, 0] }, () => s.lathe([[0.056, 0], [0.056, 0.02], [0.03, 0.042], [0, 0.046]], { segs: 16, wear: 0.6 }));
    });
  }
  s.use('brass').at({ p: [0, -0.08, 0], r: [Math.PI, 0, 0] }, () => { s.drum(0.05, 0, 0.03, { segs: 16 }); s.at({ p: [0, 0.03, 0] }, () => s.bolt(0.022)); });
}

/** Right hand: a trumpet burner. It fires along the forearm, -Y. */
function horn(s, b) {
  b('handR', 'iron').at({ r: [Math.PI, 0, 0] }, () => {
    s.lathe([[0, -0.03], [0.1, -0.03], [0.1, 0.04], [0.075, 0.05], [0.075, 0.12], [0.092, 0.13], [0.092, 0.16], [0, 0.16]], { segs: 24, bevel: 0.008 });
    s.at({ p: [0, 0.04, 0] }, () => s.bolts(8, 0.088, 0.01));
    s.use('white').pot([[0.082, 0.14], [0.088, 0.2], [0.11, 0.28], [0.15, 0.35], [0.196, 0.395], [0.208, 0.4]], { nu: 48, nv: 20, t: 0.02, rings: 8, amp: 0.0028, v1: snapped(1, 0.12, 9, 71) });
    s.use('molten').lathe([[0, 0.16], [0.07, 0.16], [0.08, 0.24], [0, 0.22]], { segs: 20 });
    s.use('brass').hoop(0.092, 0.108, 0.17, 0.2, { segs: 24 });
    for (const a of [0.6, 2.7, 4.8]) s.use('iron').at({ r: [0, a, 0] }, () => s.loft([{ p: [0, 0.14, 0.09], w: 0.012, h: 0.012, e: 4 }, { p: [0, 0.27, 0.13], w: 0.011, h: 0.012, e: 4 }, { p: [0, 0.39, 0.222], w: 0.012, h: 0.014, e: 4 }], { segs: 8, steps: 3 }));
  });
  s.use('iron').tube([[-0.02, 0.06, -0.12], [-0.03, -0.04, -0.17], [-0.01, -0.13, -0.14], [0, -0.18, -0.09]], 0.026, { sides: 9, steps: 4 });
}
