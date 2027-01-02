/**
 * Lantern: a floating furnace heart behind a split prow, 2 m from crest to barb. Everything rakes back from the forked
 * emitter at its point, so it always shows where it is looking. Two snapped hoops carrying shards turn about that same
 * axis behind it, against each other; they lock together and glow when it holds a veil on an ally.
 */
import { Rig } from '../pose.js';
import { vane } from '../kiln.js';
import { HALF, forward, lug, cable, cast } from './parts.js';

export const DIM = { hover: 2.3, tail: 0.15 };

export const rig = new Rig()
  .bone('core', null)
  .bone('cheekL', 'core', [0, 0, 0], { hp: 36, part: 'body' })
  .bone('cheekR', 'core', [0, 0, 0], { hp: 30, part: 'body' })
  .bone('crest', 'core', [0, 0.26, -0.1], { hp: 40, part: 'head' })
  .bone('emitter', 'core', [0, -0.03, 0.22])
  .bone('ringA', 'core', [0, 0, -0.2], { hp: 999, part: 'hoop' })
  .bone('ringB', 'ringA', [0, 0, -0.1], { hp: 999, part: 'hoop' })
  .bone('tail0', 'core', [0, -0.4, 0]);
for (let i = 1; i < 5; i++) rig.bone(`tail${i}`, `tail${i - 1}`, [0, -DIM.tail, 0]);

export function sculpt(s) {
  const b = (n, mat) => s.on(rig.id[n], mat);

  // Heart: a faceted wedge of slag, deep enough that no daylight shows through the claw.
  b('core', 'molten').loft([{ p: [0, -0.33, 0], w: 0.05, h: 0.05, e: 3 }, { p: [0.01, -0.17, 0], w: 0.17, h: 0.16, e: 3 }, { p: [0, 0.03, 0], w: 0.225, h: 0.215, e: 3 }, { p: [-0.01, 0.2, -0.02], w: 0.165, h: 0.16, e: 3 }, { p: [0, 0.31, -0.04], w: 0.06, h: 0.06, e: 3 }], { segs: 28, steps: 4 });
  // Claw: heavy cast fingers from a block below and a block above, open to the front. One has snapped off short.
  s.use('iron').loft([{ p: [0, -0.42, 0], w: 0.05, h: 0.05, e: 5 }, { p: [0, -0.36, 0], w: 0.1, h: 0.09, e: 5 }, { p: [0, -0.29, 0], w: 0.11, h: 0.1, e: 5 }], { segs: 18, steps: 2 });
  s.loft([{ p: [0, 0.25, -0.05], w: 0.12, h: 0.11, e: 5 }, { p: [0, 0.32, -0.07], w: 0.1, h: 0.1, e: 5 }, { p: [0, 0.37, -0.1], w: 0.05, h: 0.06, e: 5 }], { segs: 18, steps: 2 });
  for (const [a, top] of [[0.95, 1], [2.2, 1], [3.14, 0.45], [4.1, 1], [5.33, 1]]) s.at({ r: [0, a, 0] }, () => {
    const at = (y, z, w) => ({ p: [0, y, z], w, h: w * 1.35, e: 5 });
    if (top === 1) s.loft([at(-0.34, 0.07, 0.022), at(-0.17, 0.215, 0.023), at(0.03, 0.262, 0.021), at(0.2, 0.2, 0.019), at(0.3, 0.07, 0.018)], { segs: 9, steps: 3 });
    else s.loft([at(-0.34, 0.07, 0.022), at(-0.17, 0.215, 0.023), at(-0.17 + top * 0.35, 0.275, 0.016), at(-0.12 + top * 0.4, 0.33, 0.004)], { segs: 9, steps: 3 });
  });
  cable(s, [[0.09, -0.34, 0.05], [0.17, -0.37, 0.08], [0.15, -0.45, 0.05], [0.04, -0.47, 0.02]], 0.0095);
  cable(s, [[-0.06, 0.3, -0.12], [-0.16, 0.24, -0.22], [-0.2, 0.02, -0.24], [-0.1, -0.28, -0.13]], 0.011);

  // Husk: a split prow. The left cheek is whole and runs far back, the right one broke off short; a cowl roofs the emitter.
  const slab = { t: 0.018, chip: 0.006, pitch: 0.028 };
  const keen = { ...slab, soft: 0.3 };
  b('cheekL', 'white').slab([
    [[0.12, -0.1, 0.5], [0.25, -0.27, 0.1], [0.24, -0.14, -0.24]],
    [[0.125, 0.0, 0.6], [0.33, 0.0, 0.1], [0.33, 0.06, -0.42]],
    [[0.12, 0.1, 0.46], [0.24, 0.29, 0.04], [0.22, 0.2, -0.3]]], { ...keen, snap: { b: 0.04, t: 0.03 }, mark: { u: 0.5, v: 0.5, size: 0.1 } });
  b('cheekR', 'celadon').slab([
    [[-0.22, -0.13, -0.1], [-0.26, -0.24, 0.08], [-0.14, -0.1, 0.38]],
    [[-0.31, 0.05, -0.14], [-0.32, 0.04, 0.1], [-0.13, 0.0, 0.44]],
    [[-0.2, 0.26, -0.1], [-0.23, 0.29, 0.05], [-0.14, 0.1, 0.36]]], { ...keen, snap: { b: 0.06, l: 0.06 } });
  b('cheekL', 'white').slab([
    [[-0.06, 0.12, 0.4], [0.0, 0.11, 0.52], [0.06, 0.12, 0.4]],
    [[-0.12, 0.23, 0.2], [0.0, 0.29, 0.24], [0.13, 0.24, 0.2]],
    [[-0.05, 0.36, -0.04], [0.01, 0.42, -0.08], [0.07, 0.37, -0.04]]], { ...keen, snap: { l: 0.02 } });
  s.use('celadon');
  s.slab([
    [[0.18, -0.2, -0.15], [0.07, -0.3, -0.24], [0.0, -0.24, -0.23]],
    [[0.25, 0.01, -0.18], [0.1, 0.0, -0.32], [-0.01, 0.0, -0.31]],
    [[0.2, 0.16, -0.17], [0.08, 0.22, -0.28], [0.02, 0.15, -0.27]]], { ...slab, snap: { t: 0.06 } });
  b('cheekR', 'white').slab([
    [[-0.09, -0.1, -0.26], [-0.18, -0.15, -0.21], [-0.23, -0.08, -0.12]],
    [[-0.08, 0.2, -0.27], [-0.17, 0.25, -0.21], [-0.21, 0.16, -0.12]]], { ...slab, snap: { b: 0.05, t: 0.04 } });
  for (const [n, x, y, z, a] of [['cheekL', 0.325, -0.02, 0.1, -HALF], ['cheekR', -0.33, 0.05, 0.09, HALF]]) b(n, 'brass').at({ p: [x, y, z], r: [0, 0, a] }, () => s.bolt(0.016));

  // Crest: three blades laid well back, none the same length.
  b('crest', 'white').slab([
    [[0.045, -0.02, 0.07], [0.055, 0.0, -0.03], [0.05, 0.03, -0.12]],
    [[0.035, 0.13, -0.1], [0.045, 0.13, -0.19], [0.035, 0.11, -0.26]],
    [[0.012, 0.24, -0.46], [0.016, 0.22, -0.49], [0.012, 0.17, -0.5]]], { ...slab, t: 0.014, snap: { r: 0.03 } });
  s.use('celadon').slab([
    [[0.1, -0.06, 0.03], [0.13, -0.05, -0.06], [0.11, -0.03, -0.14]],
    [[0.16, 0.06, -0.12], [0.18, 0.07, -0.18], [0.16, 0.05, -0.24]],
    [[0.2, 0.14, -0.33], [0.21, 0.13, -0.35], [0.2, 0.1, -0.37]]], { ...slab, t: 0.013, snap: { l: 0.02 } });
  s.at({ s: [-1, 1, 1] }, () => s.slab([
    [[0.08, -0.06, 0.03], [0.12, -0.05, -0.06], [0.1, -0.03, -0.14]],
    [[0.14, 0.06, -0.11], [0.17, 0.07, -0.17], [0.14, 0.05, -0.23]]], { ...slab, t: 0.013, snap: { t: 0.05 } }));
  for (const x of [0.05, 0.12, -0.1]) lug(s, [x * 0.4, 0.0, -0.02], [x, 0.03, -0.04], 0.022);

  // Emitter: two iron jaws, longer below, around a hot slit. It tracks its target on its own bone.
  b('emitter').at({ s: [1.35, 1.3, 1.1] }, () => {
  forward(s.use('iron'), [0, 0, 0], () => s.hoop(0.07, 0.115, -0.02, 0.05, { segs: 8, bevel: 0.01 }));
  s.loft([{ p: [0, 0.07, 0.02], w: 0.07, h: 0.03, e: 6 }, { p: [0, 0.075, 0.15], w: 0.055, h: 0.032, e: 6 }, { p: [0, 0.035, 0.27], w: 0.02, h: 0.012, e: 5 }], { segs: 14, steps: 3, up: [0, 1, 0] });
  s.loft([{ p: [0, -0.07, 0.02], w: 0.075, h: 0.034, e: 6 }, { p: [0, -0.085, 0.2], w: 0.055, h: 0.036, e: 6 }, { p: [0, -0.035, 0.38], w: 0.014, h: 0.01, e: 5 }], { segs: 14, steps: 3, up: [0, 1, 0] });
  for (const x of [-1, 1]) s.loft([{ p: [0.09 * x, 0, 0.0], w: 0.014, h: 0.045, e: 5 }, { p: [0.085 * x, -0.01, 0.13], w: 0.01, h: 0.03, e: 5 }, { p: [0.05 * x, -0.03, 0.22], w: 0.004, h: 0.01, e: 4 }], { segs: 9, steps: 3, up: [0, 1, 0] });
  s.use('molten').loft([{ p: [0, 0, -0.04], w: 0.066, h: 0.06, e: 3 }, { p: [0, -0.002, 0.1], w: 0.052, h: 0.046, e: 3 }, { p: [0, -0.01, 0.22], w: 0.01, h: 0.008, e: 3 }], { segs: 12, steps: 3, up: [0, 1, 0] });
  });

  // Hoops: square iron bar, both snapped, facing forwards, with shards still clamped to them that stream back.
  const fin = cast(vane(), (p, n) => 0.55 * Math.abs(n.x) + 0.6 * Math.max(0, p.y), (p, n) => n.z < -0.6 ? 1 : 0);
  const hoop = (r, bar, a0, a1, shards) => s.at({ r: [-HALF, 0, 0] }, () => {
    const pts = [], n = Math.round((a1 - a0) / 0.22);
    for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n, k = i === 0 || i === n ? 0.35 : 1; pts.push({ p: [Math.sin(a) * r, 0, Math.cos(a) * r], w: bar * (s.fine ? 1.32 : 1) * k, h: bar * (s.fine ? 1.26 : 0.8) * k, e: 6 }); }
    s.ware = 8;
    s.use(r > 0.5 ? 'brass' : 'iron').loft(pts, { segs: 8, steps: 2, up: [0, 1, 0] });
    s.ware = 0;
    s.use('brass'); for (const a of [0, Math.PI]) s.at({ p: [Math.sin(a) * r, 0, Math.cos(a) * r], r: [HALF, 0, 0] }, () => s.drum(0.026, -0.032, 0.032, { segs: 10, bevel: 0.004 }));
    for (const [a, w, up, down, mat] of shards) s.at({ r: [0, a, 0] }, () => s.use(mat).slab([
      [[-w * 0.4, -down, r + 0.02], [w * 0.1, -down * 1.2, r + 0.035], [w * 0.5, -down * 0.7, r + 0.01]],
      [[-w, 0, r + 0.012], [0, 0, r + 0.045], [w, 0, r + 0.0]],
      [[-w * 0.7, up * 0.8, r - 0.02], [-w * 0.1, up, r + (s.fine ? 0.105 : 0)], [w * 0.4, up * 0.6, r - 0.03]]], { ...slab, t: 0.013, snap: { t: 0.03, b: 0.03 } }));
  });
  // Opposed arcs form one open oval when locked. The flared vanes carry
  // its outline beyond the shoulders of the machine it guards.
  b('ringA').at({ s: [-1, 1, 1] }, () => {
    hoop(0.45, 0.028, -0.5, 4.1, [[3.5, 0.08, 0.2, 0.06, 'celadon']]);
    s.use('white').at({ p: [0.463, 0, 0], s: [1.18, 0.95, 1.0] }, () => s.emit(...fin));
  });
  b('ringB'); hoop(0.58, 0.031, 0.0, 3.3, [[0.5, 0.14, 0.36, 0.06, 'white'], [2.7, 0.1, 0.27, 0.06, 'celadon']]);
  s.use('celadon').at({ p: [0.592, 0, 0] }, () => s.emit(...fin));

  // Tail: a chain of iron links with a splinter wedged in each, ending in a barb.
  for (let i = 0; i < 5; i++) {
    const w = 0.046 - i * 0.005, turn = i * 1.9;
    b(`tail${i}`, 'iron').loft([{ p: [0, 0.012, 0], w: 0.014, h: 0.014, e: 4 }, { p: [0, -DIM.tail * 0.45, 0], w: 0.02, h: 0.014, e: 5 }, { p: [0, -DIM.tail, 0], w: 0.012, h: 0.012, e: 4 }], { segs: 8, steps: 2 });
    if (i < 4) s.at({ r: [0, turn, 0] }, () => s.use(i % 2 ? 'white' : 'celadon').slab([
      [[-w * 0.3, -DIM.tail * 1.25, 0.034], [w * 0.4, -DIM.tail * 1.05, 0.03]],
      [[-w, -DIM.tail * 0.5, 0.03], [w, -DIM.tail * 0.4, 0.028]],
      [[-w * 0.7, 0.0, 0.018], [w * 0.5, 0.02, 0.018]]], { ...slab, t: 0.01, snap: { b: 0.02 } }));
    else for (const a of [0, 2.1, 4.2]) s.at({ r: [0, a, 0] }, () => s.use('iron').loft([{ p: [0, -0.1, 0.012], w: 0.012, h: 0.018, e: 4 }, { p: [0, -0.15, 0.045], w: 0.008, h: 0.014, e: 4 }, { p: [0, -0.3, 0.004], w: 0.002, h: 0.003, e: 3 }], { segs: 7, steps: 3 }));
  }
}
