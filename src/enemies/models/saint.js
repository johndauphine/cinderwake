/**
 * The Crucible Saint: 5 m. A great bell of glazed stoneware carried on six arched limbs, a hooded niche where a face
 * should be, a broken halo of firing cones, and a cracked crucible held out on a yoke. Three shield plates cover the
 * windows of its core; all three must break before the body takes full damage.
 */
import { Rig } from '../pose.js';
import { throwing, smooth } from '../kit.js';
import { HALF, arch, oval, cuts, snapped, rod, ram, hinge, cable, thumbed } from './parts.js';

export const DIM = { stand: 2.55, upper: 1.5, lower: 2.75, hipR: 0.74, hipY: 0.02, reach: 2.2 };
/** Limb bearings from +Z, left side then right side, front to back. */
export const LEGS = [0.62, 1.6, 2.6, -0.62, -1.6, -2.6];

export const rig = new Rig()
  .bone('body', null)
  .bone('hood', 'body', [0, 1.36, 0.02])
  .bone('halo', 'body', [0, 1.78, -0.42])
  .bone('yoke', 'body', [0, 0.72, 0.42])
  .bone('crucible', 'yoke', [0, 0.02, 0.86])
  .bone('coreF', 'body', [0, 0, 0], { hp: 900, part: 'core0' })
  .bone('coreL', 'body', [0, 0, 0], { hp: 900, part: 'core1' })
  .bone('coreR', 'body', [0, 0, 0], { hp: 900, part: 'core2' })
  .bone('yokeRam', 'body', [0, 0.36, 0.62])
  .bone('yokeRod', 'yoke', [0, -0.03, 0.42]);
LEGS.forEach((a, i) => {
  rig.bone(`hip${i}`, 'body', [Math.sin(a) * DIM.hipR, DIM.hipY, Math.cos(a) * DIM.hipR])
    .bone(`limb${i}`, `hip${i}`, [0, -DIM.upper, 0])
    .bone(`ram${i}`, 'body', [Math.sin(a) * 0.62, 0.42, Math.cos(a) * 0.62])
    .bone(`rod${i}`, `hip${i}`, [0, -0.72, 0.1])
    .bone(`guard${i}`, `hip${i}`, [0, 0, 0], { hp: 260, part: `leg${i}` })
    .bone(`tile${i}`, 'body', [Math.sin(a + 0.5) * 0.93, -0.62, Math.cos(a + 0.5) * 0.93]);
});

const BELL = [[1.0, -0.72], [0.985, -0.62], [0.9, -0.3], [0.78, 0.06], [0.7, 0.42], [0.66, 0.78], [0.56, 1.06], [0.4, 1.25], [0.33, 1.34]];
const WINDOW = [1 / 3, 0.5, 0.062, 0.135];

export function sculpt(s) {
  const b = (n, mat) => s.on(rig.id[n], mat);

  // Furnace column and frame.
  b('body', 'molten').lathe([[0, -0.42], [0.3, -0.4], [0.5, -0.2], [0.56, 0.12], [0.52, 0.5], [0.44, 0.85], [0.2, 1.1], [0, 1.12]], { segs: 44 });
  s.use('iron');
  for (let i = 0; i < 12; i++) s.at({ r: [0, (i + 0.5) * (Math.PI / 6), 0] }, () => s.loft([{ p: [0, -0.62, 0.62], w: 0.036, h: 0.03, e: 4 }, { p: [0, -0.2, 0.64], w: 0.034, h: 0.036, e: 4 }, { p: [0, 0.35, 0.61], w: 0.034, h: 0.036, e: 4 }, { p: [0, 0.8, 0.54], w: 0.032, h: 0.032, e: 4 }, { p: [0, 1.16, 0.34], w: 0.034, h: 0.03, e: 4 }], { segs: 9, steps: 3 }));
  for (const [r, y] of [[0.66, -0.34], [0.655, 0.32], [0.6, 0.76]]) s.hoop(r - 0.03, r + 0.022, y, y + 0.055, { segs: 56, bevel: 0.01 });
  s.use('armature').lathe([[0, -0.72], [0.5, -0.72], [0.78, -0.66], [0.8, -0.58], [0.6, -0.5], [0.3, -0.46], [0, -0.46]], { segs: 48, bevel: 0.014 });
  s.at({ p: [0, -0.72, 0], r: [Math.PI, 0, 0] }, () => { s.bolts(16, 0.44, 0.022); s.lathe([[0.3, 0], [0.28, 0.1], [0.16, 0.24], [0.06, 0.3], [0, 0.3]], { segs: 32 }); s.use('brass').at({ p: [0, 0.3, 0] }, () => s.bolt(0.05)); });

  // Bell: three windows, thumb-pressed bands and a torn skirt.
  const disp = (u, v, p) => throwing(17, 0.006, 5)(u, v, p) + thumbed(40, 0.2, 0.035, 0.02)(u, v) + thumbed(40, 0.82, 0.03, 0.014)(u, v);
  b('body', 'white');
  for (let i = 0; i < 3; i++) {
    // Built as three staves so each window gets its own fine grid.
    const c = i / 3;
    s.pot(BELL, { u0: c - 0.1655, u1: c + 0.1655, nu: 56, nv: 60, t: 0.055, disp, cut: oval(c, WINDOW[1], WINDOW[2], WINDOW[3]), focus: [c, 0.07, WINDOW[1], 0.15, 16],
      v0: snapped(0, 0.1, 40, 11 + i, 1), mark: { u: c + 0.105, v: 0.62, size: 0.2 } });
    s.use('brass').at({ r: [0, c * Math.PI * 2, 0] }, () => {
      const pts = [];
      for (let k = 0; k <= 16; k++) { const a = (k / 16) * Math.PI * 2, y = 0.375 + Math.sin(a) * 0.33, x = Math.cos(a) * 0.3, r = 0.725 - 0.14 * (y - 0.375); pts.push([x, y, Math.sqrt(Math.max(0, r * r - x * x)) + 0.012]); }
      s.tube(pts, 0.026, { sides: 10, steps: 2, cap: false });
    }).use('white');
  }
  // Stave joints: iron straps bolted over the seams.
  for (let i = 0; i < 3; i++) s.at({ r: [0, ((i + 0.5) / 3) * Math.PI * 2, 0] }, () => {
    s.use('iron').loft([{ p: [0, -0.68, 1.012], w: 0.05, h: 0.016, e: 5 }, { p: [0, -0.3, 0.915], w: 0.046, h: 0.016, e: 5 }, { p: [0, 0.1, 0.79], w: 0.044, h: 0.016, e: 5 }, { p: [0, 0.78, 0.675], w: 0.04, h: 0.016, e: 5 }, { p: [0, 1.2, 0.46], w: 0.034, h: 0.016, e: 5 }], { segs: 12, steps: 5 });
    s.use('brass'); for (const [y, z] of [[-0.55, 0.995], [-0.12, 0.878], [0.32, 0.74], [0.68, 0.702]]) s.at({ p: [0, y, z], r: [HALF - 0.2, 0, 0] }, () => s.bolt(0.026));
  });
  s.use('celadon').pot([[0.38, 1.24], [0.43, 1.28], [0.42, 1.36], [0.47, 1.44]], { nu: 60, nv: 8, t: 0.036, rings: 2, v1: snapped(1, 0.5, 15, 31) });

  // Flues either side of the hood.
  for (const [x, h, seed] of [[1, 0.78, 3], [-1, 0.52, 8]]) s.at({ p: [0.46 * x, 0.94, -0.3], r: [-0.24, 0, -0.26 * x] }, () => {
    s.use(x > 0 ? 'celadon' : 'white').pot([[0.17, 0], [0.155, h * 0.2], [0.115, h * 0.55], [0.1, h * 0.9], [0.128, h]], { nu: 36, nv: 22, t: 0.028, rings: 9, amp: 0.004, v1: snapped(1, 0.24, 7, seed) });
    s.use('iron').hoop(0.14, 0.166, h * 0.25, h * 0.3, { segs: 28 });
  });
  s.use('iron').tube([[0.5, 0.86, 0.3], [0.66, 0.98, 0.28], [0.74, 0.94, 0.06], [0.66, 0.84, -0.18]], 0.036, { sides: 10, steps: 5 });
  s.tube([[-0.5, 0.86, 0.3], [-0.68, 1.0, 0.24], [-0.74, 0.92, 0.0], [-0.64, 0.8, -0.24]], 0.03, { sides: 10, steps: 5 });

  // Shield plates over the windows.
  ['coreF', 'coreL', 'coreR'].forEach((n, i) => {
    const c = i / 3, plump = (o) => { const l = Math.hypot(o[0], o[2]), k = (l + 0.115) / l; o[0] *= k; o[2] *= k; };
    b(n, 'celadon').pot(BELL, { u0: c - 0.085, u1: c + 0.085, v0: 0.31, v1: 0.69, nu: 36, nv: 36, t: 0.045, warp: plump, cut: (u, v) => 1 - Math.hypot((u - c) / 0.077, (v - 0.5) / 0.172) ** 1.0,
      disp: (u, v, p) => { const d = Math.hypot((u - c) / 0.077, (v - 0.5) / 0.172); return throwing(1, 0.003, 7 + i)(u, v, p) + 0.02 * Math.cos(d * 9.4) * (1 - 0.5 * d) + 0.05 * (1 - d * d); }, mark: { u: c, v: 0.5, size: 0.2 } });
    s.at({ r: [0, c * Math.PI * 2, 0] }, () => { s.use('brass'); for (const [x, y, z] of [[0, 0.74, 0.8], [0, 0.0, 0.92], [0.3, 0.375, 0.77], [-0.3, 0.375, 0.77]]) s.at({ p: [x, y, z], r: [HALF - 0.12, 0, 0] }, () => { s.lathe([[0, -0.1], [0.022, -0.1], [0.022, 0], [0.044, 0], [0.044, 0.018], [0, 0.018]], { segs: 14 }); s.at({ p: [0, 0.018, 0] }, () => s.bolt(0.022)); }); });
  });

  hood(s, b);
  halo(s, b);
  crucible(s, b);
  LEGS.forEach((a, i) => limb(s, b, i));
}

/** An empty niche: pointed cowl, three small fires behind bars. */
function hood(s, b) {
  b('hood', 'iron').lathe([[0, -0.06], [0.24, -0.06], [0.24, 0.0], [0.17, 0.02], [0.2, 0.05], [0.17, 0.08], [0.2, 0.11], [0, 0.13]], { segs: 32, bevel: 0.008 });
  s.use('white').shell((u, v, o) => {
    const a = (0.1 + u * 0.8) * Math.PI * 2, k = Math.sin(Math.PI * (0.16 + 0.84 * v) ** 0.9), w = (0.3 * k ** 0.62 + 0.035) * (1 - 0.35 * v * v);
    o[0] = Math.sin(a) * w; o[1] = 0.05 + v * 1.0; o[2] = Math.cos(a) * w * 1.12 - 0.02 + 0.2 * v * v;
    return o;
  }, { nu: 56, nv: 40, t: (u, v) => 0.034 - 0.012 * v, disp: throwing(13, 0.0045, 3), v0: 0, v1: snapped(1, 0.03, 5, 14), mark: { u: 0.5, v: 0.45, size: 0.17 } });
  // Rolled lip around the mouth of the niche.
  for (const x of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 8; i++) { const v = (i / 8) * 0.95, k = Math.sin(Math.PI * (0.16 + 0.84 * v) ** 0.9), w = (0.3 * k ** 0.62 + 0.035) * (1 - 0.35 * v * v), a = 0.1 * Math.PI * 2; pts.push([x * Math.sin(a) * w, 0.05 + v, Math.cos(a) * w * 1.12 - 0.02 + 0.2 * v * v]); }
    s.use('celadon').tube(pts, 0.03, { sides: 10, steps: 3 });
  }
  s.use('molten').lathe([[0, 0.14], [0.09, 0.16], [0.13, 0.3], [0.1, 0.5], [0.045, 0.66], [0, 0.72]], { segs: 22 });
  s.use('iron');
  for (const x of [-0.105, -0.035, 0.035, 0.105]) s.loft([{ p: [x * 1.1, 0.07, 0.17], w: 0.011, h: 0.014, e: 3.6 }, { p: [x * 1.15, 0.36, 0.23], w: 0.01, h: 0.014, e: 3.6 }, { p: [x * 0.7, 0.62, 0.22], w: 0.01, h: 0.013, e: 3.6 }, { p: [x * 0.1, 0.84, 0.17], w: 0.009, h: 0.011, e: 3.6 }], { segs: 8, steps: 4 });
  for (const y of [0.24, 0.48]) s.loft([{ p: [-0.18 + y * 0.09, y, 0.18], w: 0.011, h: 0.012, e: 3.6 }, { p: [0, y, 0.245], w: 0.011, h: 0.012, e: 3.6 }, { p: [0.18 - y * 0.09, y, 0.18], w: 0.011, h: 0.012, e: 3.6 }], { segs: 8, up: [0, 1, 0] });
}

/** Two-thirds of a kiln ring set with pyrometric cones, some slumped by heat. */
function halo(s, b) {
  b('halo', 'iron').at({ r: [HALF, 0, 0] }, () => {
    s.use('celadon').pot([[0.84, -0.05], [0.9, -0.06], [0.93, 0], [0.9, 0.06], [0.84, 0.05]], { u0: 0.62, u1: 1.3, nu: 84, nv: 8, t: 0.03, rings: 1, disp: throwing(2, 0.005, 21) });
    s.use('iron').hoop(0.8, 0.838, -0.03, 0.03, { segs: 72, bevel: 0.008 });
    for (const a of [0.5, 2.2, 4.0, 5.4]) s.at({ r: [0, a, 0] }, () => s.loft([{ p: [0, 0, 0.12], w: 0.03, h: 0.022, e: 4 }, { p: [0, 0.02, 0.46], w: 0.02, h: 0.016, e: 4 }, { p: [0, 0, 0.81], w: 0.026, h: 0.02, e: 4 }], { segs: 10, up: [0, 1, 0] }));
    s.lathe([[0, -0.06], [0.12, -0.06], [0.15, -0.02], [0.15, 0.03], [0.06, 0.06], [0, 0.06]], { segs: 26 });
    for (let i = 0; i < 17; i++) {
      const a = (0.635 + (i / 16) * 0.65) * Math.PI * 2, slump = i % 5 === 2 ? 0.9 : i % 3 === 0 ? 0.32 : 0.06, h = 0.24 + 0.09 * Math.abs(Math.sin(i * 2.3));
      if (i === 5 || i === 13) continue;
      s.use(i % 4 === 1 ? 'brass' : 'white').at({ p: [Math.sin(a) * 0.92, 0, Math.cos(a) * 0.92], r: [0, a, 0] }, () => s.loft([{ p: [0, 0, -0.02], w: 0.042, h: 0.038, e: 4 }, { p: [slump * 0.05, 0, h * 0.5], w: 0.028, h: 0.026, e: 3.6 }, { p: [slump * h * 0.7, 0, h * (1 - slump * 0.35)], w: 0.008, h: 0.008, e: 3 }], { segs: 10, steps: 4, up: [0, 1, 0], wear: 0.5 }));
    }
  });
}

/** The pour: a graphite-dark crucible on trunnions, brimming, with a pulled spout. */
function crucible(s, b) {
  b('yoke', 'iron');
  for (const x of [-1, 1]) {
    s.loft([{ p: [0.3 * x, 0, 0], w: 0.06, h: 0.075, e: 4 }, { p: [0.44 * x, 0.04, 0.26], w: 0.05, h: 0.07, e: 4 }, { p: [0.56 * x, 0.05, 0.58], w: 0.046, h: 0.066, e: 4 }, { p: [0.575 * x, 0.02, 0.9], w: 0.05, h: 0.075, e: 4 }], { segs: 16, steps: 5, up: [0, 1, 0] });
    s.use('brass').at({ p: [0.54 * x, 0.02, 0.86], r: [0, 0, -HALF * x] }, () => { s.lathe([[0, -0.06], [0.075, -0.06], [0.075, 0.07], [0.05, 0.08], [0.05, 0.11], [0, 0.11]], { segs: 22, bevel: 0.007 }); s.at({ p: [0, 0.11, 0] }, () => s.bolt(0.035)); }).use('iron');
  }
  s.loft([{ p: [-0.34, 0, 0], w: 0.07, h: 0.08, e: 4 }, { p: [0.34, 0, 0], w: 0.07, h: 0.08, e: 4 }], { segs: 16 });
  s.loft([{ p: [-0.42, 0.0, 0.24], w: 0.034, h: 0.04, e: 4 }, { p: [0, -0.03, 0.42], w: 0.04, h: 0.05, e: 4 }, { p: [0.42, 0.0, 0.24], w: 0.034, h: 0.04, e: 4 }], { segs: 12, steps: 5, up: [0, 1, 0] });

  const lipPull = (o) => { const a = Math.atan2(o[0], o[2]), k = smooth(0.05, 0.34, o[1]) * Math.exp(-(a * a) / 0.09); o[2] += 0.17 * k; o[1] -= 0.035 * k; };
  b('crucible', 'white').pot([[0.03, -0.47], [0.2, -0.46], [0.36, -0.36], [0.45, -0.18], [0.485, 0.04], [0.47, 0.2], [0.485, 0.29], [0.5, 0.32]], { nu: 84, nv: 40, t: 0.05, rings: 12, amp: 0.005, warp: lipPull, disp: (u, v, p) => throwing(12, 0.005, 9)(u, v, p) + thumbed(30, 0.9, 0.04, 0.012)(u, v), mark: { u: 0.13, v: 0.55, size: 0.2 } });
  s.use('molten').at({ p: [0, 0.18, 0] }, () => s.shell((u, v, o) => { const a = u * Math.PI * 2, r = 0.005 + v * 0.44; o[0] = Math.sin(a) * r; o[2] = Math.cos(a) * r + 0.1 * smooth(0.5, 1, v) * Math.exp(-(((a + Math.PI) % (Math.PI * 2) - Math.PI) ** 2) / 0.07); o[1] = 0.012 * Math.sin(r * 21); return o; }, { closed: true, nu: 40, nv: 10, t: 0.03, wear: 0, flip: true }));
  s.use('iron').hoop(0.478, 0.512, -0.03, 0.05, { segs: 60, bevel: 0.009 }).hoop(0.405, 0.44, -0.3, -0.25, { segs: 56, bevel: 0.008 });
  for (let i = 0; i < 6; i++) s.at({ r: [0, (i + 0.5) * (Math.PI / 3), 0] }, () => s.loft([{ p: [0, 0.03, 0.505], w: 0.03, h: 0.012, e: 5 }, { p: [0, -0.18, 0.468], w: 0.028, h: 0.012, e: 5 }, { p: [0, -0.34, 0.385], w: 0.026, h: 0.012, e: 5 }, { p: [0, -0.47, 0.2], w: 0.024, h: 0.012, e: 5 }], { segs: 9, steps: 3 }));
  b('yokeRam'); ram(s, 0.05, 0.3);
  b('yokeRod'); rod(s, 0.026, 0.34);
}

/** One arched limb: glazed thigh guard, insulator knee, and a long iron stilt sheathed in ceramic. */
function limb(s, b, i) {
  const odd = i % 2;
  b(`hip${i}`, 'iron'); hinge(s, 0.16, 0.16);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.105, h: 0.12, e: 4 }, { p: [0, -0.5, 0.02], w: 0.075, h: 0.105, e: 4 }, { p: [0, -1.05, 0.01], w: 0.068, h: 0.09, e: 4 }, { p: [0, -DIM.upper + 0.02, 0], w: 0.085, h: 0.09, e: 3.6 }], { segs: 18, steps: 4 });
  s.use('brass').hoop(0.09, 0.125, -1.2, -1.15, { segs: 24, bevel: 0.007 });
  cable(s, [[0.09, -0.2, -0.05], [0.15, -0.6, -0.12], [0.13, -1.0, -0.12], [0.07, -1.38, -0.06]], 0.02);
  b(`guard${i}`, odd ? 'white' : 'celadon').pot([[0.15, -1.12], [0.175, -1.0], [0.22, -0.7], [0.245, -0.4], [0.23, -0.2], [0.25, -0.13]], { u0: -0.3, u1: 0.3, nu: 34, nv: 30, t: 0.036, rings: 14, amp: 0.004, v0: snapped(0, 0.16, 15, 60 + i, 1), v1: snapped(1, 0.06, 9, 70 + i), mark: { u: 0.0, v: 0.6, size: 0.16 } });
  s.use('brass').at({ p: [0, -0.25, 0.235], r: [HALF, 0, 0] }, () => s.bolt(0.028));

  b(`limb${i}`, 'iron'); hinge(s, 0.125, 0.14);
  s.use('white').at({ p: [0, -0.36, 0] }, () => s.insulators(4, 0.15, 0.065, { segs: 26 }));
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.08, h: 0.09, e: 3.6 }, { p: [0, -0.5, 0.03], w: 0.058, h: 0.075, e: 4 }, { p: [0, -1.4, 0.04], w: 0.044, h: 0.06, e: 4 }, { p: [0, -2.3, 0.01], w: 0.034, h: 0.044, e: 4 }], { segs: 16, steps: 5 });
  s.use(odd ? 'celadon' : 'white').pot([[0.066, -2.24], [0.088, -2.1], [0.115, -1.6], [0.148, -1.0], [0.165, -0.66], [0.15, -0.52], [0.172, -0.46]], { u0: -0.36, u1: 0.36, nu: 30, nv: 44, t: 0.026, rings: 26, amp: 0.003, warp: (o) => { o[2] += 0.03; }, v1: snapped(1, 0.07, 9, 80 + i), v0: snapped(0, 0.12, 8, 90 + i, 1) });
  s.use('iron').lathe([[0, -2.75], [0.012, -2.73], [0.05, -2.52], [0.072, -2.34], [0.082, -2.3], [0.082, -2.22], [0.05, -2.18], [0, -2.18]], { segs: 18, bevel: 0.008 });
  s.use('brass').hoop(0.074, 0.098, -2.31, -2.24, { segs: 22, bevel: 0.006 });

  b(`ram${i}`); ram(s, 0.05, 0.42);
  b(`rod${i}`); rod(s, 0.026, 0.46);

  // Roof-tile apron between the limbs, hung on its own pin so it can sway.
  s.on(rig.id[`tile${i}`]).at({ r: [0, LEGS[i] + 0.5, 0] }, () => {
    s.use(odd ? 'celadon' : 'white').shell((u, v, o) => {
      const a = (u - 0.5) * 1.05, w = 0.25 * (1 - 0.3 * v);
      o[0] = Math.sin(a) * w * 1.25; o[1] = 0.06 - v * 0.92; o[2] = Math.cos(a) * 0.12 - 0.09 + 0.1 * Math.sin(v * 2.6);
      return o;
    }, { nu: 16, nv: 26, t: 0.03, flip: true, disp: throwing(10, 0.004, 40 + i), v1: snapped(1, 0.3, 4, 45 + i), mark: { u: 0.5, v: 0.4, size: 0.14 } });
    s.use('iron').at({ r: [0, 0, HALF] }, () => s.drum(0.03, -0.17, 0.17, { segs: 14 }));
  });
}

export { arch, cuts };
