/**
 * Shard: a broken amphora lying on its side, running on two scythe-like potsherds and two sprung hind legs.
 * High shoulders, falling back, blade spurs crossing above the elbows. No tail, no jaw, no eyes: only a spout.
 */
import { Rig } from '../pose.js';
import { throwing, smooth } from '../kit.js';
import { HALF, forward, arch, oval, cuts, snapped, rod, ram, hinge, cable } from './parts.js';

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
rig.bone('ribs', 'chest', [0, 0, 0], { hp: 18, part: 'chest' })
  .bone('bowl', 'rump', [0, 0, 0], { hp: 14, part: 'rump' })
  .bone('mask', 'head', [0, 0, 0], { hp: 12, part: 'head' });
for (const k of ['L', 'R']) rig.bone(`cap${k}`, `fore${k}`, [0, 0, 0], { hp: 10, part: `arm${k}` });

export function sculpt(s) {
  const b = (n, mat) => s.on(rig.id[n], mat);

  // Middle: a bare waist of insulators and cable. This is what you see glowing when it leaps.
  forward(b('body', 'white'), [0, 0.015, -0.13], () => s.insulators(6, 0.052, 0.043, { segs: 18 }));
  cable(s, [[0.05, 0.06, -0.18], [0.085, 0.09, -0.05], [0.08, 0.1, 0.08], [0.05, 0.08, 0.2]], 0.0095);
  cable(s, [[-0.055, 0.03, -0.18], [-0.09, 0.02, -0.04], [-0.08, 0.05, 0.1], [-0.05, 0.06, 0.2]], 0.0085);

  // Chest: iron yoke round a small core, half a jar over it.
  forward(b('chest', 'molten'), [0, 0.0, -0.09], () => s.lathe([[0, 0], [0.07, 0.02], [0.104, 0.09], [0.092, 0.17], [0, 0.215]], { segs: 20 }));
  s.use('iron').loft([{ p: [-0.15, 0.07, 0.08], w: 0.032, h: 0.035, e: 4 }, { p: [-0.05, 0.1, 0.08], w: 0.026, h: 0.042, e: 4 }, { p: [0.05, 0.1, 0.08], w: 0.026, h: 0.042, e: 4 }, { p: [0.15, 0.07, 0.08], w: 0.032, h: 0.035, e: 4 }], { segs: 14, steps: 3 });
  for (const a of [-0.8, 0, 0.8]) {
    s.at({ r: [0, 0, a + Math.PI] }, () => s.loft([{ p: [0, 0.05, -0.11], w: 0.01, h: 0.012, e: 4 }, { p: [0, 0.105, -0.01], w: 0.01, h: 0.012, e: 4 }, { p: [0, 0.1, 0.1], w: 0.01, h: 0.012, e: 4 }, { p: [0, 0.05, 0.19], w: 0.012, h: 0.012, e: 4 }], { segs: 8, steps: 3, up: [0, 1, 0] }));
  }
  forward(s, [0, 0, 0.17], () => s.hoop(0.04, 0.072, 0, 0.028, { segs: 20 }));
  const along = (prof, o) => forward(s, [0, 0.01, 0], () => s.pot(prof, o));
  // u = 0.5 faces up once the jar lies down, so the belly stays open.
  b('ribs', 'white');
  along([[0.1, -0.2], [0.142, -0.12], [0.178, -0.01], [0.182, 0.08], [0.146, 0.17], [0.088, 0.225], [0.07, 0.25]], { u0: 0.17, u1: 0.83, nu: 62, nv: 34, t: 0.014, rings: 11, amp: 0.002,
    v0: snapped(0, 0.32, 15, 3, 1), cut: cuts(oval(0.36, 0.52, 0.036, 0.12), oval(0.64, 0.5, 0.036, 0.12), oval(0.27, 0.5, 0.026, 0.085), oval(0.73, 0.48, 0.026, 0.085)), warp: (o) => { o[0] *= 0.92; o[2] *= 1.08; }, mark: { u: 0.42, v: 0.7, size: 0.06 } });
  s.use('celadon'); along([[0.082, 0.215], [0.096, 0.232], [0.09, 0.255]], { nu: 32, nv: 4, t: 0.01, rings: 1 });

  // Rump: the foot of the same vessel, snapped off, with its unglazed foot ring facing back.
  b('rump', 'iron').loft([{ p: [-0.11, 0.02, -0.08], w: 0.034, h: 0.036, e: 4 }, { p: [0, 0.035, -0.07], w: 0.03, h: 0.045, e: 4 }, { p: [0.11, 0.02, -0.08], w: 0.034, h: 0.036, e: 4 }], { segs: 14, steps: 3 });
  forward(s, [0, 0.01, -0.12], () => s.drum(0.05, 0, 0.14, { segs: 16 }));
  forward(s.use('molten'), [0, 0.01, -0.245], () => s.lathe([[0.03, 0], [0.05, 0.03], [0, 0.05]], { segs: 16 }));
  b('bowl', 'celadon');
  along([[0.046, -0.262], [0.078, -0.245], [0.118, -0.18], [0.136, -0.08], [0.128, 0.03], [0.122, 0.06]], { u0: 0.2, u1: 0.8, nu: 40, nv: 24, t: 0.013, rings: 9, amp: 0.002, v1: snapped(1, 0.34, 13, 8), mark: { u: 0.58, v: 0.45, size: 0.055 } });
  s.use('white'); forward(s, [0, 0.01, -0.272], () => s.pot([[0.052, 0], [0.05, 0.02], [0.056, 0.034]], { nu: 28, nv: 3, t: 0.009, rings: 1 }));

  // Neck: stacked iron vertebrae.
  forward(b('neck', 'iron'), [0, 0, -0.02], () => {
    s.drum(0.021, -0.06, 0.23, { segs: 10 });
    for (let i = 0; i < 4; i++) s.at({ p: [0, i * 0.05, 0] }, () => s.lathe([[0, 0], [0.042 - i * 0.003, 0], [0.047 - i * 0.003, 0.014], [0.036, 0.027], [0.024, 0.032], [0, 0.032]], { segs: 14, bevel: 0.003 }));
  });
  cable(s, [[0.03, 0.04, -0.03], [0.05, 0.075, 0.04], [0.045, 0.07, 0.11], [0.025, 0.04, 0.17]], 0.007);

  // Head: a pouring spout, blade-thin at the lip. Light leaks from a crack along its underside.
  forward(b('head', 'molten'), [0, 0.0, 0.0], () => s.lathe([[0, -0.01], [0.032, 0.01], [0.036, 0.07], [0.018, 0.17], [0, 0.2]], { segs: 12 }));
  s.use('iron').loft([{ p: [0, -0.03, -0.02], w: 0.03, h: 0.012, e: 4 }, { p: [0, -0.05, 0.08], w: 0.02, h: 0.01, e: 4 }, { p: [0, -0.045, 0.19], w: 0.009, h: 0.007, e: 4 }], { segs: 10, up: [0, 1, 0] });
  b('mask', 'white').shell((u, v, o) => {
    // A folded spout: a wide collar closing to a long downturned beak.
    const a = (u - 0.5) * Math.PI * 1.62, k = v * v, w = 0.082 * (1 - 0.86 * smooth(0.1, 1, v)) + 0.004;
    o[0] = Math.sin(a) * w; o[1] = Math.cos(a) * w * (1.05 + 0.5 * (1 - v)) - 0.012 - 0.07 * k; o[2] = -0.055 + v * 0.365;
    return o;
  }, { nu: 34, nv: 26, t: (u, v) => 0.012 - 0.007 * v, flip: true, disp: throwing(7, 0.0016, 4), v0: snapped(0, 0.16, 7, 14, 1), cut: cuts(arch(0.33, 0.36, 0.04, 0.16), arch(0.67, 0.36, 0.04, 0.16)), mark: { u: 0.5, v: 0.22, size: 0.05 } });
  s.use('celadon').shell((u, v, o) => {
    const a = (u - 0.5) * 1.5, r = 0.115 + v * 0.05;
    o[0] = Math.sin(a) * r * 0.75; o[1] = Math.cos(a) * r + 0.004; o[2] = -0.06 - v * 0.1;
    return o;
  }, { nu: 18, nv: 8, t: 0.01, v1: snapped(1, 0.55, 7, 23) });

  for (const [k, x] of [['L', 1], ['R', -1]]) limbs(s, b, k, x);
}

function limbs(s, b, k, x) {
  b(`fore${k}`, 'iron'); hinge(s, 0.045, 0.045);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.026, h: 0.034, e: 3.6 }, { p: [0, -0.14, 0.006], w: 0.019, h: 0.029, e: 3.8 }, { p: [0, -DIM.upper + 0.02, 0], w: 0.024, h: 0.03, e: 3.4 }], { segs: 14, steps: 3 });
  cable(s, [[0.022 * x, -0.03, 0.03], [0.042 * x, -0.12, 0.042], [0.036 * x, -0.22, 0.036], [0.018 * x, -0.29, 0.025]], 0.007);
  b(`cap${k}`, x > 0 ? 'celadon' : 'white').at({ p: [0.018 * x, 0.015, 0], r: [0, 0, -0.42 * x] }, () => s.pot([[0.096, -0.12], [0.1, -0.06], [0.086, 0.0], [0.052, 0.035], [0.012, 0.046]], { nu: 32, nv: 13, t: 0.011, rings: 4, v0: snapped(0, 0.3, 8, 31 + x, 1) }));
  s.use('brass').at({ p: [0.036 * x, 0.056, 0], r: [0, 0, -0.42 * x] }, () => s.bolt(0.01));

  // Blade: one long curved sherd gripped by an iron spine; it runs past the elbow as a spur.
  b(`blade${k}`, 'iron'); hinge(s, 0.036, 0.04);
  s.loft([{ p: [0, 0.16, -0.035], w: 0.006, h: 0.012, e: 3 }, { p: [0, 0.05, -0.02], w: 0.011, h: 0.02, e: 4 }, { p: [0, -0.1, -0.004], w: 0.012, h: 0.022, e: 4 }, { p: [0, -0.32, 0.026], w: 0.009, h: 0.016, e: 4 }, { p: [0, -0.48, 0.03], w: 0.005, h: 0.009, e: 3 }], { segs: 10, steps: 4 });
  s.use('white').shell((u, v, o) => {
    const y = 0.2 - v * (DIM.blade + 0.2), c = 0.075 * Math.sin(Math.PI * Math.min(1, v * 1.02)) - 0.03, w = 0.074 * Math.sin(Math.PI * (0.1 + 0.9 * v)) ** 0.62 + 0.002;
    o[0] = x * (0.013 + 0.014 * Math.cos((u - 0.35) * 2.6)); o[1] = y; o[2] = c + (u - 0.36) * w * 1.75 - 0.03 * v ** 6;
    return o;
  }, { nu: 12, nv: 44, t: (u) => 0.0135 * (1 - 0.86 * smooth(0.35, 1, u)) , flip: x < 0, disp: throwing(3, 0.0012, 9 + x), u1: 1, v0: 0.0, v1: snapped(1, 0.02, 3, 41 + x), mark: { u: 0.35, v: 0.4, size: 0.045 } });
  s.use('brass');
  for (const y of [-0.06, -0.16, -0.26]) s.at({ p: [0.03 * x, y, 0.012], r: [0, 0, -HALF * x] }, () => s.bolt(0.0085));

  // Hind leg: three segments, the last a sprung ceramic hoof.
  b(`thigh${k}`, 'iron'); hinge(s, 0.042, 0.038);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.026, h: 0.036, e: 3.6 }, { p: [0, -0.15, 0.008], w: 0.019, h: 0.03, e: 3.8 }, { p: [0, -DIM.thigh + 0.02, 0], w: 0.022, h: 0.027, e: 3.4 }], { segs: 14, steps: 3 });
  s.use('white').pot([[0.05, -0.27], [0.064, -0.2], [0.076, -0.1], [0.066, -0.02]], { u0: 0.04, u1: 0.46, nu: 20, nv: 14, t: 0.01, rings: 6, warp: (o) => { if (x < 0) o[0] = -o[0]; }, flip: x < 0, v0: snapped(0, 0.3, 9, 51 + x, 1) });
  b(`shin${k}`, 'iron'); hinge(s, 0.034, 0.036);
  s.use('armature').loft([{ p: [0, -0.02, 0], w: 0.018, h: 0.024, e: 3.6 }, { p: [0, -0.16, -0.01], w: 0.013, h: 0.02, e: 3.8 }, { p: [0, -DIM.shin + 0.02, 0], w: 0.017, h: 0.02, e: 3.4 }], { segs: 12, steps: 3 });
  s.use('brass').at({ p: [0, -0.02, 0.026], r: [Math.PI + 0.05, 0, 0] }, () => s.drum(0.0075, 0, DIM.shin - 0.03, { segs: 8 }));
  b(`toe${k}`, 'iron'); hinge(s, 0.026, 0.032);
  s.use('armature').loft([{ p: [0, -0.01, 0], w: 0.014, h: 0.018, e: 3.4 }, { p: [0, -0.12, 0.012], w: 0.011, h: 0.015, e: 3.4 }, { p: [0, -0.19, 0], w: 0.012, h: 0.016, e: 3.4 }], { segs: 10, steps: 3 });
  s.use('celadon').pot([[0.012, -0.238], [0.034, -0.226], [0.038, -0.19], [0.028, -0.14], [0.03, -0.125]], { nu: 18, nv: 9, t: 0.007, rings: 3, warp: (o) => { o[2] = o[2] * 1.35 + 0.012; } });

  b(`ram${k}`); ram(s, 0.013, 0.1);
  b(`rod${k}`); rod(s, 0.0068, 0.13);
}
