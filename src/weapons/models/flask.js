/**
 * Ember flask: a hand-spun copper bottle of furnace slag held in an iron cage, with a screw valve on top.
 * A quarter turn of the T-handle opens the valve and the slag flares through the cage. Origin is the middle of the body.
 */
import * as G from '../geo.js';
import { MARK } from '../finish.js';

export function flask(kit) {
  const { rect, circle, plate, turn, tube } = G;
  const K = (...a) => kit.add(...a), up = [0, 1, 0];
  kit.bone('valve', [0, 0.062, 0]);
  kit.bone('lever', [0, 0.095, 0]);

  // Slag core behind the windows, then the copper body in two spun halves.
  K(turn([[-0.034, 0], [-0.034, 0.03, 0.008], [0.03, 0.03, 0.008], [0.03, 0]], { segs: 32 }), 'blackIron', { dir: up, glow: 1, tone: 0.5 });
  K(turn([[-0.056, 0], [-0.056, 0.02], [-0.052, 0.027, 0.006], [-0.036, 0.0375, 0.01], [-0.018, 0.039], [-0.018, 0.033]], { segs: 36 }), 'verdigrisCopper', { dir: up, tone: 0.55, glow: (x, y) => Math.max(0, 0.35 + y * 8) });
  K(turn([[0.014, 0.033], [0.014, 0.039], [0.03, 0.0375, 0.012], [0.044, 0.026, 0.01], [0.05, 0.0165, 0.004], [0.062, 0.0165]], { segs: 36 }), 'verdigrisCopper', { dir: up, tone: 0.6, glow: (x, y) => Math.max(0, 0.35 - y * 8) });
  // Rolled seams with rivets.
  for (const y of [-0.0205, 0.0165]) K(turn([[y - 0.0032, 0.037], [y - 0.0032, 0.0415], [y + 0.0032, 0.0415], [y + 0.0032, 0.037]], { segs: 36 }), 'brass', { dir: up });
  for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * Math.PI * 2, d = [Math.cos(a), 0, Math.sin(a)]; for (const y of [-0.0205, 0.0165]) K(G.rivet(0.0019), 'brass', { at: [d[0] * 0.0413, y, d[2] * 0.0413], dir: d, micro: true }); }
  // Cage: six bars bent over the shoulder and foot.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6, bar = plate([[0.018, -0.0615, 0.003], [0.03, -0.0585, 0.008], [0.0445, -0.04, 0.012], [0.0465, 0.022, 0.012], [0.041, 0.038, 0.012], [0.022, 0.0555, 0.006], [0.0195, 0.0515, 0.002], [0.037, 0.034, 0.01], [0.0405, 0.02, 0.01], [0.0405, -0.038, 0.01], [0.0275, -0.0535, 0.006], [0.018, -0.0565, 0.002]], 0.0095, { plane: 'front', bevel: 0.0016, lo: true });
    K(bar, 'blackIron', { rot: [0, a, 0] });
  }
  K(turn([[-0.066, 0.012], [-0.066, 0.021], [-0.0625, 0.0245], [-0.056, 0.0245], [-0.054, 0.02]], { segs: 40 }), 'blackIron', { dir: up });
  // Data plate curved to the body.
  const tag = plate(rect(-0.0165, -0.0135, 0.0165, 0.0135, 0.003), 0.0016, { plane: 'front', bevel: 0.0005, bevelSegs: 1, mark: { cell: MARK.flask, a: 0, b: 0, w: 0.026, h: 0.026, side: 1 } });
  K(tag, 'brass', { at: [0, -0.002, 0.0478], tone: 0.75 });
  K(plate(rect(-0.0185, -0.0155, 0.0185, 0.0115, 0.003), 0.0035, { plane: 'front', bevel: 0.0012 }), 'blackIron', { at: [0, -0.002, 0.0455] });
  kit.fasten(G.slotScrew(0.0019), 'blackIron', [[-0.0142, 0.0085, 0.0486], [0.0142, 0.0085, 0.0486], [-0.0142, -0.0125, 0.0486], [0.0142, -0.0125, 0.0486]], [0, 0, 1]);
  // Valve: knurled cap over a gland nut, safety lever and pull ring.
  K(plate(G.ngon(0, 0, 0.0215, 6, 0, 0.002), 0.01, { plane: 'front', bevel: 0.002 }), 'brass', { at: [0, 0.056, 0], dir: up });
  K(turn([[0.058, 0.0125], [0.066, 0.0125], [0.067, 0.0175], [0.0695, 0.0185]], { segs: 32 }), 'blackIron', { dir: up, bone: 'valve' });
  K(G.knurl(0.0185, 0.013, { n: 32, rows: 6 }), 'blackIron', { at: [0, 0.076, 0], dir: up, bone: 'valve' });
  K(turn([[0.0825, 0.0185], [0.0855, 0.0165], [0.0865, 0.0125], [0.0855, 0.0105], [0.0855, 0]], { segs: 32 }), 'brass', { dir: up, bone: 'valve' });
  K(G.slotScrew(0.0055), 'blackIron', { at: [0, 0.0855, 0], dir: up, bone: 'valve' });
  // T-handle on a square stem, chained to the neck so it is not lost.
  K(plate(rect(-0.0042, -0.0042, 0.0042, 0.0042, 0.0008), 0.014, { plane: 'front', bevel: 0.0006 }), 'blackIron', { at: [0, 0.092, 0], dir: up, bone: 'lever' });
  K(turn([[-0.027, 0], [-0.027, 0.0052, 0.003], [-0.018, 0.0062, 0.003], [-0.008, 0.0044], [0.008, 0.0044], [0.018, 0.0062, 0.003], [0.027, 0.0052, 0.003], [0.027, 0]], { segs: 18 }), 'blackIron', { at: [0, 0.101, 0], dir: [1, 0, 0], bone: 'lever', tone: 0.85 });
  K(turn([[-0.0075, 0.0058], [-0.0075, 0.0078], [0.0075, 0.0078], [0.0075, 0.0058]], { segs: 18 }), 'brass', { at: [0, 0.101, 0], dir: up, bone: 'lever' });
  const chain = [[0.0205, 0.062, 0.004], [0.029, 0.054, 0.006], [0.034, 0.062, 0.004], [0.033, 0.08, 0.001], [0.0275, 0.0985, 0]];
  K(tube(chain, (t, s) => 0.0011 + 0.0009 * Math.abs(Math.sin(s * 900)), { rows: 60, segs: 5 }), 'brass');
  kit.node('grip', [0, 0, 0]);
  kit.node('support', [0, 0, 0]);
  kit.node('muzzle', [0, 0.09, 0]);
}
