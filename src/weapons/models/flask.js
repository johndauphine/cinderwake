/**
 * Ember flask: thick glass full of furnace slag, capped top and bottom in spun copper and held in an iron cage, with a
 * screw valve on top. A quarter turn of the T-handle opens the valve and the slag flares through the cage.
 * Origin is the middle of the body. It is often held close to the lens, so its round parts are cut finer than a gun's.
 */
import * as THREE from 'three';
import * as G from '../geo.js';
import { LOOK, MARK } from '../finish.js';

export function flask(kit) {
  const { rect, plate, turn, tube } = G;
  const K = (...a) => kit.add(...a), up = [0, 1, 0], N = kit.lod ? 24 : 56, T = (p, o) => turn(p, { segs: N, fine: true, ...o });
  kit.bone('valve', [0, 0.062, 0]);
  kit.bone('lever', [0, 0.095, 0]);
  kit.contact([0, 0.1, 0], 0.03);
  kit.contact([0, -0.064, 0], 0.028);
  kit.contact([0.04, 0, 0.02], 0.022, 0.8);
  kit.contact([-0.035, 0.01, -0.03], 0.02, 0.6);

  // Glass barrel, bulging between the seams, then the copper body in two spun halves.
  K(T([[-0.0205, 0.0372], [-0.012, 0.0386, 0.02], [-0.002, 0.039, 0.03], [0.008, 0.0386, 0.02], [0.0165, 0.0372]]), 'blackIron', { dir: up, look: LOOK.ember, tone: 0.5, wear: 0 });
  const dome = (z0, dz, r0, dr) => Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) / 8) * (Math.PI / 2); return [z0 + dz * Math.sin(a), r0 + dr * Math.cos(a), 0.05]; });
  K(T([[-0.056, 0], [-0.056, 0.02], ...dome(-0.02, -0.036, 0.02, 0.019).reverse(), [-0.018, 0.039], [-0.018, 0.033]]), 'verdigrisCopper', { dir: up, tone: 0.55, glow: (x, y) => Math.max(0, 0.5 + (y - 0.002) * 20) });
  K(T([[0.014, 0.033], [0.014, 0.039], ...dome(0.016, 0.034, 0.0165, 0.0225), [0.05, 0.0165, 0.002], [0.062, 0.0165]]), 'verdigrisCopper', { dir: up, tone: 0.6, glow: (x, y) => Math.max(0, 0.5 - (y - 0.002) * 26) });
  // Rolled seams with rivets.
  const stud = turn([[0, 0.002], [0.0003, 0.0019], [0.0009, 0.0013, 0.001], [0.0012, 0]], { segs: 12, round: 0.0003, fine: true });
  for (const y of [-0.0205, 0.0165]) {
    K(T([[y - 0.0032, 0.037], [y - 0.0032, 0.0415], [y + 0.0032, 0.0415], [y + 0.0032, 0.037]]), 'brass', { dir: up });
    for (let i = 0; i < 18; i++) { const a = ((i + 0.5) / 18) * Math.PI * 2, d = [Math.cos(a), 0, Math.sin(a)]; K(stud, 'brass', { at: [d[0] * 0.0413, y, d[2] * 0.0413], dir: d, micro: true }); }
  }
  // Cage: six bars swept over shoulder and foot along one smooth curve.
  const bow = new THREE.CatmullRomCurve3([[0.0185, -0.06], [0.03, -0.0565], [0.0415, -0.043], [0.0447, -0.022], [0.0453, 0], [0.0447, 0.02], [0.0395, 0.037], [0.029, 0.0495], [0.0195, 0.0545]].map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  const steps = kit.lod ? 10 : 48, outer = [], inner = [];
  for (let i = 0; i <= steps; i++) {
    const p = bow.getPointAt(i / steps), t = bow.getTangentAt(i / steps);
    outer.push([p.x + t.y * 0.0019, p.y - t.x * 0.0019]); inner.unshift([p.x - t.y * 0.0019, p.y + t.x * 0.0019]);
  }
  const outline = [...outer, ...inner];
  outline.smooth = true;
  const bar = plate(outline, 0.0092, { plane: 'front', bevel: 0.0011, lo: true });
  for (let i = 0; i < 6; i++) K(bar, 'blackIron', { rot: [0, (i / 6) * Math.PI * 2 + Math.PI / 6, 0] });
  K(T([[-0.066, 0.012], [-0.066, 0.021], [-0.0625, 0.0245], [-0.056, 0.0245], [-0.054, 0.02]]), 'blackIron', { dir: up });
  // Data plate, stood off from the glass on its own backing.
  const tag = plate(rect(-0.0165, -0.0135, 0.0165, 0.0135, 0.003), 0.0016, { plane: 'front', bevel: 0.0005, mark: { cell: MARK.flask, a: 0, b: 0, w: 0.026, h: 0.026, side: 1 } });
  K(tag, 'brass', { at: [0, -0.002, 0.0478], tone: 0.75 });
  K(plate(rect(-0.0185, -0.0155, 0.0185, 0.0155, 0.003), 0.0035, { plane: 'front', bevel: 0.0012 }), 'blackIron', { at: [0, -0.002, 0.0455] });
  kit.fasten(G.slotScrew(0.0019), 'blackIron', [[-0.0142, 0.0085, 0.0486], [0.0142, 0.0085, 0.0486], [-0.0142, -0.0125, 0.0486], [0.0142, -0.0125, 0.0486]], [0, 0, 1]);
  // Valve: knurled cap over a gland nut.
  K(plate(G.ngon(0, 0, 0.0215, 6, 0, 0.002), 0.01, { plane: 'front', bevel: 0.002, lo: false }), 'brass', { at: [0, 0.056, 0], dir: up });
  K(T([[0.058, 0.0125], [0.066, 0.0125], [0.067, 0.0175], [0.0695, 0.0185]]), 'blackIron', { dir: up, bone: 'valve' });
  K(G.knurl(0.0185, 0.013, { n: kit.lod ? 16 : 36, rows: kit.lod ? 3 : 7 }), 'blackIron', { at: [0, 0.076, 0], dir: up, bone: 'valve' });
  K(T([[0.0825, 0.0185], [0.0855, 0.0165], [0.0865, 0.0125], [0.0855, 0.0105], [0.0855, 0]]), 'brass', { dir: up, bone: 'valve' });
  // T-handle on a square stem, chained to the neck so it is not lost.
  K(plate(rect(-0.0042, -0.0042, 0.0042, 0.0042, 0.0008), 0.014, { plane: 'front', bevel: 0.0006 }), 'blackIron', { at: [0, 0.092, 0], dir: up, bone: 'lever' });
  K(turn([[-0.027, 0], [-0.027, 0.0052, 0.003], [-0.018, 0.0062, 0.003], [-0.008, 0.0044], [0.008, 0.0044], [0.018, 0.0062, 0.003], [0.027, 0.0052, 0.003], [0.027, 0]], { segs: 24, fine: true }), 'blackIron', { at: [0, 0.101, 0], dir: [1, 0, 0], bone: 'lever', tone: 0.85 });
  K(turn([[-0.0075, 0.0058], [-0.0075, 0.0078], [0.0075, 0.0078], [0.0075, 0.0058]], { segs: 24, fine: true }), 'brass', { at: [0, 0.101, 0], dir: up, bone: 'lever' });
  const chain = [[0.0205, 0.062, 0.004], [0.029, 0.054, 0.006], [0.034, 0.062, 0.004], [0.033, 0.08, 0.001], [0.0275, 0.0985, 0]];
  K(tube(chain, (t, s) => 0.0011 + 0.0009 * Math.abs(Math.sin(s * 900)), { rows: 60, segs: 5 }), 'brass', { micro: true });
  kit.node('grip', [0, 0, 0]);
  kit.node('support', [0, 0, 0]);
  kit.node('muzzle', [0, 0.09, 0]);
  // The neck, where a belt clip takes hold.
  kit.node('hang', [0, 0.056, 0]);
}
