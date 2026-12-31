/**
 * Longshore: a harpoon rail made from a pier crane's launch track.
 *
 * Two iron I-rails with an open channel carry a barbed harpoon. Four copper coil packs throw it, fed by a stack of
 * ringed insulators at the back. A cable drum sits behind the breech, and an optic looks down the line.
 */
import * as G from '../geo.js';
import { MARK } from '../finish.js';

const AXIS = 0.125;
export const COILS = [0.26, 0.4, 0.54, 0.68];

/** The harpoon on its own, centred at its tail and pointing +Z. Also used for the projectile in flight. */
export function harpoonParts(add, at = [0, 0, 0], o = {}) {
  const { plate, turn } = G;
  add(turn([[0, 0], [0, 0.0085], [0.012, 0.0085], [0.015, 0.0062], [0.47, 0.0062], [0.476, 0.0095], [0.5, 0.0095], [0.51, 0.007], [0.52, 0.007]], { segs: 20 }), 'blackIron', { at, ...o });
  for (let i = 0; i < 4; i++) add(turn([[0.44 - i * 0.012, 0.0062], [0.442 - i * 0.012, 0.0078], [0.446 - i * 0.012, 0.0078], [0.448 - i * 0.012, 0.0062]], { segs: 18, round: 0.0006 }), 'brass', { at, ...o });
  for (const r of [0, Math.PI / 2]) {
    const head = plate([[0.51, -0.007, 0.002], [0.53, -0.013, 0.003], [0.522, -0.021, 0.0015], [0.6, 0, 0.0015], [0.522, 0.021, 0.0015], [0.53, 0.013, 0.003], [0.51, 0.007, 0.002]], 0.008, { bevel: 0.0026, bevelSegs: 2 });
    add(head, 'blackIron', { at, rot: [0, 0, r], tone: 0.95, ...o });
  }
  for (let i = 0; i < 3; i++) add(plate([[0.004, 0.006, 0.001], [0.05, 0.006, 0.001], [0.03, 0.017, 0.003], [0.004, 0.017, 0.003]], 0.0022, { bevel: 0.0008 }), 'brass', { at, rot: [0, 0, (i * Math.PI * 2) / 3 + Math.PI / 2], ...o });
}

export function longshore(kit) {
  const { rect, circle, slot, ngon, plate, turn, tube } = G;
  const K = (...a) => kit.add(...a);

  kit.bone('harpoon', [0, AXIS, 0.2]);
  kit.bone('trigger', [0, 0.056, 0.048]);
  kit.bone('spool', [0, 0.112, -0.17]);
  kit.bone('bolt', [-0.03, 0.128, 0.1]);
  COILS.forEach((z, i) => { kit.bone(`louvreL${i}`, [0.034, 0.17, z]); kit.bone(`louvreR${i}`, [-0.034, 0.17, z]); });

  // Rails: I-section, drilled web, ground running faces.
  const ibeam = (x) => [[x - 0.0095, -0.03, 0.001], [x + 0.0095, -0.03, 0.001], [x + 0.0095, -0.023, 0.001], [x + 0.0034, -0.019, 0.003], [x + 0.0034, 0.019, 0.003], [x + 0.0095, 0.023, 0.001], [x + 0.0095, 0.03, 0.001], [x - 0.0095, 0.03, 0.001], [x - 0.0095, 0.023, 0.001], [x - 0.0034, 0.019, 0.003], [x - 0.0034, -0.019, 0.003], [x - 0.0095, -0.023, 0.001]];
  for (const s of [-1, 1]) {
    K(plate(ibeam(0), 0.72, { plane: 'front', bevel: 0.0014 }), 'blackIron', { at: [s * 0.0215, AXIS, 0.49], tone: 0.4, glow: (x, y, z) => Math.max(0, 0.5 - Math.abs(z - 0.5)) });
    K(plate(rect(0.2, -0.004, 0.852, 0.004, 0.001), 0.003, { bevel: 0.0009 }), 'brass', { at: [s * 0.0165, AXIS, 0], glow: (x, y, z) => Math.max(0, 0.9 - Math.abs(z - 0.5) * 1.6), tone: 0.9 });
    // Prow shoes flare outwards at the front so the barbs clear.
    K(plate([[0.838, -0.034, 0.004], [0.872, -0.034, 0.004], [0.9, -0.014, 0.006], [0.9, 0.014, 0.006], [0.872, 0.034, 0.004], [0.838, 0.034, 0.004]], 0.022, { bevel: 0.0035, bevelSegs: 3, holes: [circle(0.868, 0, 0.0085, 20)] }), 'blackIron', { at: [s * 0.0285, AXIS, 0], tone: 0.7 });
    K(plate(rect(0.846, -0.042, 0.862, 0.042, 0.004), 0.027, { bevel: 0.002 }), 'brass', { at: [s * 0.0285, AXIS, 0], tone: 0.4 });
  }
  K(plate(rect(-0.042, -0.01, 0.042, 0.008, 0.004), 0.017, { plane: 'front', bevel: 0.0022 }), 'blackIron', { at: [0, AXIS - 0.041, 0.854] });
  // Keel beam that ties the coils together.
  K(plate([[0.14, 0.064, 0.004], [0.83, 0.076, 0.004], [0.83, 0.09, 0.004], [0.14, 0.092, 0.004]], 0.03, { bevel: 0.0026, bevelSegs: 1, holes: Array.from({ length: 9 }, (_, i) => slot(0.232 + i * 0.066, 0.0815, 0.262 + i * 0.066, 0.082, 0.0042)) }), 'paintedSteel', { tone: 0.55 });

  // Coil packs: octagonal frame, wound copper either side of the channel, a steel hood with a hatch each side.
  COILS.forEach((z, i) => {
    const hot = 1 - i * 0.12;
    for (const dz of [-0.036, 0.036]) {
      K(plate([[-0.05, 0.088, 0.008], [-0.04, 0.076, 0.006], [0.04, 0.076, 0.006], [0.05, 0.088, 0.008], [0.05, 0.158, 0.012], [0.034, 0.175, 0.008], [-0.034, 0.175, 0.008], [-0.05, 0.158, 0.012]], 0.007, { plane: 'front', holes: [[[-0.0325, 0.092, 0.004], [0.0325, 0.092, 0.004], [0.0325, 0.158, 0.006], [0.012, 0.158, 0.003], [0.012, 0.166, 0.003], [-0.012, 0.166, 0.003], [-0.012, 0.158, 0.003], [-0.0325, 0.158, 0.006]]], bevel: 0.0018, bevelSegs: 1, segs: 1 }), 'blackIron', { at: [0, 0, z + dz] });
      kit.fasten(G.hexBolt(0.0034), 'brass', [[-0.0355, 0.165, z + dz * 1.1], [0.0355, 0.165, z + dz * 1.1]], [0, 0, Math.sign(dz)]);
    }
    for (const s of [-1, 1]) for (let k = 0; k < 7; k++) {
      const pts = [], zz = z - 0.0267 + k * 0.0089;
      for (let j = 0; j <= 14; j++) { const a = (j / 14) * Math.PI * 2; pts.push([s * (0.0392 + Math.cos(a) * 0.0065), AXIS + Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.5 * 0.0335, zz]); }
      K(tube(pts, 0.0043, { rows: 16, segs: 6 }), 'verdigrisCopper', { glow: hot, pulse: k % 2 ? 0 : 0.5, tone: 0.5 + k * 0.03 });
    }
    // Hood and its two hinged hatches.
    K(plate(rect(-0.0305, -0.03, 0.0305, 0.03, 0.004), 0.005, { plane: 'top', bevel: 0.0016, holes: [slot(-0.018, 0, 0.018, 0, 0.005)] }), 'paintedSteel', { at: [0, 0.1755, z], tone: 0.7 });
    for (const s of [-1, 1]) {
      const bone = `louvre${s > 0 ? 'L' : 'R'}${i}`;
      K(plate([[z - 0.031, 0.1, 0.006], [z + 0.031, 0.1, 0.006], [z + 0.031, 0.169, 0.003], [z - 0.031, 0.169, 0.003]], 0.0036, { bevel: 0.0012, lo: true, holes: [0, 1, 2, 3].map((k) => slot(z - 0.018, 0.112 + k * 0.0115, z + 0.018, 0.112 + k * 0.0115, 0.0027)) }), 'paintedSteel', { at: [s * 0.0525, 0, 0], bone, tone: 0.66 });
      K(turn([[-0.032, 0], [-0.032, 0.0033], [0.032, 0.0033], [0.032, 0]], { segs: 12, round: 0.0006 }), 'brass', { at: [s * 0.0515, 0.171, z], bone });
    }
    // Bus bar jumper to the next pack.
    if (i < 3) K(plate([[z + 0.03, 0.0935, 0.002], [z + 0.11, 0.0935, 0.002], [z + 0.11, 0.101, 0.002], [z + 0.03, 0.101, 0.002]], 0.0035, { bevel: 0.001 }), 'verdigrisCopper', { at: [-0.0395, 0, 0], tone: 0.8 });
    if (i < 3) K(G.hexBolt(0.0034), 'brass', { at: [-0.0412, 0.0972, z + 0.07], dir: [-1, 0, 0], micro: true });
  });

  // Receiver: tall slab with a stepped top and an open breech tray.
  const body = [[-0.112, 0.062, 0.008], [-0.03, 0.054, 0.006], [0.088, 0.054, 0.006], [0.112, 0.066, 0.006], [0.212, 0.07, 0.006], [0.212, 0.16, 0.006], [0.18, 0.168, 0.006], [0.02, 0.168, 0.006], [-0.02, 0.158, 0.01], [-0.112, 0.152, 0.01]];
  K(plate(body, 0.054, { bevel: 0.003, bevelSegs: 3, holes: [rect(0.06, 0.106, 0.178, 0.146, 0.006)] }), 'blackIron', { tone: 0.3 });
  const plateP = [[-0.1, 0.072, 0.008], [-0.026, 0.063, 0.006], [0.082, 0.063, 0.006], [0.106, 0.076, 0.006], [0.2, 0.08, 0.008], [0.2, 0.152, 0.008], [0.176, 0.159, 0.006], [0.024, 0.159, 0.006], [-0.016, 0.149, 0.012], [-0.1, 0.143, 0.01]];
  for (const s of [-1, 1]) {
    K(plate(plateP, 0.006, { bevel: 0.0016, holes: [rect(0.054, 0.101, 0.184, 0.15, 0.007)], mark: { cell: s < 0 ? MARK.serialL : MARK.crestL, a: -0.03, b: 0.107, w: 0.06, h: 0.06, side: s < 0 ? 1 : 0 } }), 'paintedSteel', { at: [s * 0.03, 0, 0], tone: 0.5 });
    const bolts = [[-0.088, 0.084], [-0.086, 0.13], [0.04, 0.148], [0.044, 0.076], [0.118, 0.09], [0.19, 0.094], [0.19, 0.136]];
    kit.fasten(G.socketBolt(0.0047), 'blackIron', bolts.map(([z, y]) => [s * 0.033, y, z]), [s, 0, 0]);
  }
  // Breech carriage with a curved pull handle.
  K(turn([[0.05, 0.0], [0.05, 0.0165], [0.066, 0.0165], [0.069, 0.0135], [0.12, 0.0135], [0.123, 0.0165], [0.16, 0.0165], [0.165, 0.012], [0.172, 0.012]], { segs: 32 }), 'brass', { at: [0, AXIS, 0], bone: 'bolt' });
  K(tube([[-0.012, 0.128, 0.1], [-0.036, 0.13, 0.1], [-0.05, 0.126, 0.096], [-0.057, 0.114, 0.09]], 0.0046, { segs: 14, rows: 20 }), 'blackIron', { bone: 'bolt' });
  K(turn([[-0.011, 0], [-0.011, 0.005], [-0.006, 0.0098], [0.004, 0.0105], [0.01, 0.007], [0.012, 0]], { segs: 26, round: 0.004 }), 'rubber', { at: [-0.0605, 0.106, 0.0865], dir: [-0.35, -0.9, -0.3], bone: 'bolt' });
  harpoonParts(K, [0, AXIS, 0.2], { bone: 'harpoon' });

  // Insulator stack: ringed discs on a post, one each side of the spool, standing proud as the silhouette's crest.
  for (const s of [-1, 1]) {
    const rings = [[0, 0.008]];
    for (let i = 0; i < 5; i++) { const y = 0.004 + i * 0.0105; rings.push([y, 0.0085, 0.0015], [y + 0.0015, 0.0158, 0.0012], [y + 0.0045, 0.0142, 0.002], [y + 0.0075, 0.0085, 0.002]); }
    K(turn([...rings, [0.058, 0.0085], [0.058, 0]], { segs: 20 }), 'rubber', { at: [s * 0.0175, 0.156, -0.055], dir: [0, 1, -0.28], tone: 0.8 });
    K(turn([[0, 0], [0, 0.0105], [0.007, 0.0105], [0.009, 0.0078], [0.014, 0.0078], [0.0155, 0.005], [0.0155, 0]], { segs: 24 }), 'brass', { at: [s * 0.0175, 0.2115, -0.0705], dir: [0, 1, -0.28] });
    K(tube([[s * 0.0175, 0.223, -0.074], [s * 0.021, 0.238, -0.062], [s * 0.026, 0.234, -0.02], [s * 0.03, 0.208, 0.05], [s * 0.034, 0.18, 0.13], [s * 0.037, 0.166, 0.21]], 0.0046, { segs: 9, rows: 36 }), 'rubber');
    K(G.fitting(0.0046), 'brass', { at: [s * 0.037, 0.165, 0.216], dir: [0, 0.45, -1] });
  }

  // Cable drum: flanged spool with real wraps, geared to a crank on the right.
  K(turn([[-0.034, 0], [-0.034, 0.014], [-0.032, 0.0395], [-0.027, 0.0405], [-0.025, 0.038], [-0.025, 0.02], [0.025, 0.02], [0.025, 0.038], [0.027, 0.0405], [0.032, 0.0395], [0.034, 0.014], [0.034, 0]], { segs: 36 }), 'blackIron', { at: [0, 0.112, -0.17], dir: [1, 0, 0], bone: 'spool' });
  K(G.spring(0.0225, 0.0021, 0.047, 11, 16), 'brass', { at: [0, 0.112, -0.17], dir: [1, 0, 0], bone: 'spool' });
  K(G.spring(0.0262, 0.0021, 0.046, 11, 18), 'brass', { at: [0, 0.112, -0.17], dir: [1, 0, 0], bone: 'spool', tone: 0.8 });
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; K(G.socketBolt(0.0036), 'brass', { at: [s * 0.0332, 0.112 + Math.sin(a) * 0.026, -0.17 + Math.cos(a) * 0.026], dir: [s, 0, 0], bone: 'spool', micro: true }); }
  for (const s of [-1, 1]) K(plate([[-0.112, 0.072, 0.004], [-0.112, 0.15, 0.006], [-0.15, 0.158, 0.02], [-0.196, 0.15, 0.02], [-0.222, 0.118, 0.012], [-0.222, 0.092, 0.008], [-0.18, 0.066, 0.02]], 0.0065, { bevel: 0.002, holes: [circle(-0.17, 0.112, 0.0135, 28), slot(-0.13, 0.093, -0.13, 0.13, 0.0052)] }), 'paintedSteel', { at: [s * 0.0405, 0, 0], tone: 0.35 });
  for (const s of [-1, 1]) K(turn([[0, 0.0165], [0.004, 0.0165], [0.006, 0.0125], [0.011, 0.0125], [0.0125, 0.01], [0.0125, 0]], { segs: 28 }), 'brass', { at: [s * 0.0435, 0.112, -0.17], dir: [s, 0, 0] });

  // Skeletal stock with a long recoil strut.
  K(plate([[-0.2, 0.072, 0.006], [-0.2, 0.112, 0.006], [-0.36, 0.118, 0.006], [-0.36, 0.0, 0.006], [-0.336, 0.0, 0.006], [-0.29, 0.05, 0.03]], 0.024, { bevel: 0.003, bevelSegs: 3, holes: [[[-0.3, 0.066, 0.008], [-0.342, 0.034, 0.006], [-0.342, 0.1, 0.006], [-0.24, 0.096, 0.006], [-0.24, 0.079, 0.006]]] }), 'paintedSteel', { tone: 0.5 });
  K(turn([[-0.35, 0], [-0.35, 0.008], [-0.29, 0.008], [-0.288, 0.0125], [-0.226, 0.0125], [-0.222, 0.009], [-0.206, 0.009]], { segs: 28 }), 'brass', { at: [0, 0.128, 0] });
  K(plate([[-0.355, 0.121, 0.004], [-0.23, 0.121, 0.004], [-0.236, 0.146, 0.01], [-0.35, 0.15, 0.01]], 0.034, { bevel: 0.007, bevelSegs: 5, rim: 0.001 }), 'rubber', { tone: 0.6 });
  const pad = [[-0.358, -0.006, 0.004], [-0.358, 0.152, 0.004], [-0.37, 0.154, 0.005]];
  for (let i = 0; i < 7; i++) { const y = 0.144 - i * 0.0212; pad.push([-0.382 + Math.abs(i - 3) * 0.0009, y, 0.003], [-0.382 + Math.abs(i - 3) * 0.0009, y - 0.015, 0.003], [-0.375, y - 0.0168, 0.0013], [-0.375, y - 0.0194, 0.0013]); }
  pad.push([-0.37, -0.008, 0.005]);
  K(plate(pad, 0.042, { bevel: 0.005, bevelSegs: 3, rim: 0 }), 'rubber');

  // Grip, guard and trigger.
  const scale = [[-0.031, 0.058, 0.006], [0.014, 0.058, 0.005], [0.0165, 0.012, 0.016], [0.002, -0.054, 0.016], [-0.002, -0.07, 0.006], [-0.046, -0.062, 0.008], [-0.038, -0.028, 0.03], [-0.03, 0.014, 0.03]];
  K(plate(scale, 0.02, { bevel: 0.002, bevelSegs: 2 }), 'blackIron');
  for (const s of [-1, 1]) {
    K(plate(scale.map(([z, y, r]) => [z * 0.93 - 0.0008, y * 0.96, r]), 0.013, { bevel: 0.006, bevelSegs: 4, rim: 0.001 }), 'rubber', { at: [s * 0.0145, 0, 0], tone: 0.4 });
    for (let i = 0; i < 6; i++) K(plate(slot(-0.011, 0, 0.011, 0, 0.0026), 0.003, { bevel: 0.0011, lo: true }), 'rubber', { at: [s * 0.0212, 0.022 - i * 0.0125, -0.0085 - i * 0.0031], rot: [0.12, 0, 0], tone: 0.3, micro: true });
    kit.fasten(G.slotScrew(0.0042), 'brass', [[s * 0.021, 0.042, -0.009]], [s, 0, 0]);
  }
  K(plate([[-0.012, 0.06, 0.004], [-0.002, 0.008, 0.014], [0.03, -0.002, 0.014], [0.078, 0.006, 0.016], [0.092, 0.06, 0.004]], 0.016, { bevel: 0.0024, bevelSegs: 3, holes: [[[0.001, 0.052, 0.004], [0.0075, 0.015, 0.01], [0.031, 0.006, 0.01], [0.072, 0.013, 0.012], [0.082, 0.052, 0.004]]] }), 'blackIron');
  K(plate([[-0.004, 0.006, 0.002], [0.007, 0.006, 0.002], [0.005, -0.012, 0.01], [0.009, -0.03, 0.003], [0.004, -0.032, 0.002], [-0.003, -0.012, 0.012]], 0.0085, { bevel: 0.0018 }), 'brass', { at: [0, 0.056, 0.044], bone: 'trigger' });

  // Hinged fore-grip under the first coil.
  K(plate([[0.292, 0.074, 0.004], [0.352, 0.074, 0.004], [0.346, 0.058, 0.004], [0.3, 0.058, 0.004]], 0.034, { bevel: 0.0024 }), 'blackIron');
  const fg = [[0, 0], [0, 0.0145], [0.006, 0.017]];
  for (let i = 0; i < 6; i++) { const y = 0.012 + i * 0.012; fg.push([y, 0.0168, 0.0015], [y + 0.002, 0.0192, 0.002], [y + 0.008, 0.0192, 0.002], [y + 0.01, 0.0168, 0.0015]); }
  fg.push([0.088, 0.0175], [0.094, 0.0145], [0.094, 0]);
  K(turn(fg, { segs: 22 }), 'rubber', { at: [0, 0.06, 0.322], dir: [0, -1, 0.12] });
  K(turn([[0, 0.0148], [0.003, 0.0165], [0.007, 0.0165], [0.0095, 0.012], [0.0095, 0]], { segs: 28 }), 'brass', { at: [0, -0.033, 0.333], dir: [0, -1, 0.12] });

  // Optic: a stepped tube on two clamps, with a hood and an amber objective.
  const ox = 0, oy = 0.226;
  K(turn([[0.0, 0.0148], [0.0, 0.0205], [0.006, 0.0222], [0.03, 0.0222], [0.036, 0.0165], [0.118, 0.0165], [0.126, 0.0245], [0.17, 0.0262], [0.176, 0.0262], [0.176, 0.0228], [0.15, 0.0218], [0.15, 0]], { segs: 36 }), 'blackIron', { at: [ox, oy, 0.02], tone: 0.55 });
  K(turn([[0.001, 0.0162], [0.005, 0.0148], [0.0055, 0]], { segs: 36 }), 'brass', { at: [ox, oy, 0.02], pulse: 1.05, tone: 0.2 });
  K(turn([[0.1535, 0.0218], [0.1575, 0.012, 0.02], [0.159, 0]], { segs: 36 }), 'brass', { at: [ox, oy, 0.02], pulse: 1.12, tone: 0.3 });
  K(G.knurl(0.0232, 0.014, { n: 28, rows: 4 }), 'blackIron', { at: [ox, oy, 0.039] });
  for (const z of [0.066, 0.124]) {
    K(plate([[-0.012, 0.164, 0.003], [0.012, 0.164, 0.003], [0.012, 0.194, 0.006], [0.0225, 0.21, 0.01], [0.0225, 0.238, 0.012], [0.01, 0.2475, 0.008], [-0.01, 0.2475, 0.008], [-0.0225, 0.238, 0.012], [-0.0225, 0.21, 0.01], [-0.012, 0.194, 0.006]], 0.013, { plane: 'front', holes: [circle(0, oy, 0.0163, 30), slot(0, 0.177, 0, 0.189, 0.004)], bevel: 0.002, bevelSegs: 1 }), 'blackIron', { at: [0, 0, z] });
    kit.fasten(G.hexBolt(0.0034), 'brass', [[-0.022, 0.225, z]], [-1, 0, 0]);
  }
  K(turn([[0, 0.0098], [0.004, 0.0098], [0.005, 0.0118], [0.013, 0.0118], [0.015, 0.0095], [0.015, 0]], { segs: 30 }), 'brass', { at: [ox, oy + 0.0155, 0.095], dir: [0, 1, 0] });
  K(turn([[0, 0.0098], [0.004, 0.0098], [0.005, 0.0118], [0.012, 0.0118], [0.014, 0.0095], [0.014, 0]], { segs: 30 }), 'brass', { at: [ox + 0.0155, oy, 0.095], dir: [1, 0, 0] });

  kit.node('muzzle', [0, AXIS, 0.905]);
  kit.node('grip', [0, 0, 0]);
  kit.node('support', [0, 0.02, 0.328]);
  kit.node('eject', [-0.045, 0.13, 0.1]);
  kit.node('sight', [0, oy, -0.02]);
  kit.node('vent', [0, 0.18, 0.45]);
}

/** Loose harpoon for flight and for pinned targets. */
export function harpoon(kit) { harpoonParts((...a) => kit.add(...a)); }
