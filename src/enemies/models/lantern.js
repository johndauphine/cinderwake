/**
 * Lantern: a floating openwork vessel, 1.9 m from cowl to plumb bob. Three gimballed rings turn around a pierced
 * celadon jar; a chain of insulators trails below. Its rings stand still and glow when it holds a veil on an ally.
 */
import { Rig } from '../pose.js';
import { HALF, oval, cuts, snapped, cable } from './parts.js';

export const DIM = { hover: 2.3, tail: 0.15 };

export const rig = new Rig()
  .bone('core', null)
  .bone('jar', 'core', [0, 0, 0], { hp: 60, part: 'body' })
  .bone('cowl', 'core', [0, 0.36, 0], { hp: 40, part: 'head' })
  .bone('ringA', 'core')
  .bone('ringB', 'ringA')
  .bone('ringC', 'ringB')
  .bone('tail0', 'core', [0, -0.4, 0]);
for (let i = 1; i < 5; i++) rig.bone(`tail${i}`, `tail${i - 1}`, [0, -DIM.tail, 0]);

export function sculpt(s) {
  const b = (n, mat) => s.on(rig.id[n], mat);

  b('core', 'molten').lathe([[0, -0.17], [0.07, -0.15], [0.135, -0.06], [0.15, 0.03], [0.11, 0.13], [0.04, 0.19], [0, 0.2]], { segs: 28 });
  s.use('iron').lathe([[0, -0.4], [0.05, -0.4], [0.062, -0.36], [0.14, -0.33], [0.15, -0.3], [0.13, -0.29], [0.05, -0.28], [0.03, -0.17], [0, -0.17]], { segs: 24 });
  s.lathe([[0, 0.19], [0.026, 0.2], [0.04, 0.28], [0.15, 0.3], [0.16, 0.33], [0.05, 0.36], [0, 0.36]], { segs: 24 });
  for (let i = 0; i < 4; i++) s.at({ r: [0, (i + 0.5) * HALF, 0] }, () => s.loft([{ p: [0, -0.31, 0.12], w: 0.011, h: 0.009, e: 4 }, { p: [0, -0.12, 0.2], w: 0.011, h: 0.009, e: 4 }, { p: [0, 0.12, 0.2], w: 0.011, h: 0.009, e: 4 }, { p: [0, 0.31, 0.12], w: 0.011, h: 0.009, e: 4 }], { segs: 8, steps: 3 }));
  cable(s, [[0.09, -0.32, 0.05], [0.17, -0.36, 0.08], [0.15, -0.44, 0.05], [0.04, -0.46, 0.02]], 0.0085);

  // Openwork: staggered leaf-shaped piercings between two plain bands, one side broken out.
  const holes = [];
  for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) {
    const u = ((i + (row % 2) * 0.5) / 9) % 1;
    for (const w of u < 0.06 ? [u, u + 1] : u > 0.94 ? [u, u - 1] : [u]) holes.push(oval(w, 0.3 + row * 0.185, 0.031, 0.076));
  }
  b('jar', 'celadon').pot([[0.15, -0.315], [0.19, -0.29], [0.262, -0.17], [0.285, -0.02], [0.262, 0.14], [0.19, 0.27], [0.155, 0.31], [0.17, 0.335]], { nu: 104, nv: 44, t: 0.016, rings: 5, amp: 0.0016, cut: cuts(...holes, oval(0.13, 0.86, 0.06, 0.15)) });
  s.use('white').pot([[0.172, -0.318], [0.186, -0.33], [0.176, -0.352]], { nu: 36, nv: 4, t: 0.012, rings: 1 });

  // Cowl: a wide chimney cap with a snapped brim and a stub flue.
  b('cowl', 'white').pot([[0.35, -0.085], [0.33, -0.05], [0.24, 0.015], [0.14, 0.06], [0.09, 0.1], [0.08, 0.16], [0.094, 0.185]], { nu: 60, nv: 24, t: 0.016, rings: 9, amp: 0.002, v0: snapped(0, 0.2, 15, 6, 1), v1: snapped(1, 0.1, 6, 9), mark: { u: 0.1, v: 0.35, size: 0.085 } });
  s.use('iron').hoop(0.09, 0.104, 0.085, 0.105, { segs: 24 });
  s.use('brass'); s.ring(4, 0.225, () => s.at({ p: [0, 0.03, 0], r: [0.35, 0, 0] }, () => s.bolt(0.012)));

  // Gimbals: each ring is pinned to the next on brass trunnions.
  const gimbal = (r, w, mat, weights) => {
    s.use(mat).hoop(r - 0.011, r + 0.011, -w, w, { segs: 64, bevel: 0.004 });
    s.use('brass');
    for (const a of [0, Math.PI]) s.at({ r: [0, a, 0], p: [Math.sin(a) * r, 0, Math.cos(a) * r] }, () => s.at({ r: [HALF, 0, 0] }, () => s.lathe([[0, -0.026], [0.024, -0.026], [0.024, 0.012], [0.013, 0.018], [0.013, 0.046], [0, 0.046]], { segs: 14 })));
    for (const a of weights) s.at({ p: [Math.sin(a) * r, 0, Math.cos(a) * r], r: [0, a, 0] }, () => { s.use('white').at({ p: [0, -0.055, 0.01] }, () => s.insulators(3, 0.03, 0.036, { segs: 14 })); });
  };
  b('ringA'); gimbal(0.43, 0.017, 'iron', [HALF]);
  b('ringB'); s.at({ r: [0, 0, 0] }, () => gimbal(0.515, 0.014, 'brass', [0.8, 3.94]));
  b('ringC'); gimbal(0.6, 0.021, 'iron', [HALF, -HALF]);
  // A broken ceramic band rides the outermost ring.
  s.use('celadon').pot([[0.608, -0.036], [0.616, 0.0], [0.608, 0.036]], { u0: 0.06, u1: 0.44, nu: 44, nv: 4, t: 0.011, rings: 1, v1: snapped(1, 0.5, 26, 17) });

  for (let i = 0; i < 5; i++) {
    b(`tail${i}`, 'iron').lathe([[0, -0.012], [0.011, -0.012], [0.011, 0.012], [0, 0.012]], { segs: 8 });
    s.drum(0.006, -DIM.tail, 0, { segs: 7 });
    if (i < 4) s.use(i % 2 ? 'white' : 'celadon').at({ p: [0, -DIM.tail + 0.02, 0] }, () => s.insulators(3, 0.062 - i * 0.008, 0.034, { segs: 18, taper: -0.2 }));
    else {
      s.use('brass').lathe([[0, -0.27], [0.006, -0.262], [0.036, -0.16], [0.042, -0.12], [0.03, -0.09], [0.014, -0.075], [0, -0.075]], { segs: 18 });
      s.use('iron').hoop(0.04, 0.047, -0.132, -0.118, { segs: 18 });
    }
  }
}
