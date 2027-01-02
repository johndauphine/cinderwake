/**
 * Deepline: a line-throwing harpoon gun, built from the jib of a pier crane.
 *
 * A reel of tarred line hangs in a bolted yoke behind the breech. The line runs forward over a fairlead and the length of
 * a riveted lattice jib, turns over a sheave at its tip and is made fast to the harpoon. One pair of flat coils beside
 * the breech gives the throw; its cover plates swing up to vent. The bar across the top is a rangefinder: two windows a
 * hand's breadth apart, one eyepiece.
 */
import * as G from '../geo.js';
import { LOOK, MARK } from '../finish.js';
import { hawser, pendant, iron } from '../tooling.js';

const AXIS = 0.125;
/** Centre of the reel, and the height the line runs at along the top. */
const REEL = [0, 0.11, -0.172], LINE = 0.187;
/** Tail to tip of the harpoon. */
export const HARPOON = 0.83;

/** The harpoon on its own, centred at its tail and pointing +Z. Also used for the projectile in flight. */
export function harpoonParts(add, at = [0, 0, 0], o = {}) {
  const { plate, turn } = G;
  add(turn([[0, 0], [0, 0.0085], [0.012, 0.0085], [0.015, 0.0062], [0.672, 0.0062], [0.678, 0.0095], [0.7, 0.0095], [0.708, 0.0072], [0.722, 0.0072]], { segs: 16 }), 'blackIron', { at, ...o });
  for (let i = 0; i < 4; i++) add(turn([[0.642 - i * 0.012, 0.0062], [0.644 - i * 0.012, 0.0078], [0.648 - i * 0.012, 0.0078], [0.65 - i * 0.012, 0.0062]], { segs: 14, round: 0.0006 }), 'brass', { at, ...o });
  // Cruciform head: four swept barbs, their edges ground bright.
  for (const r of [Math.PI / 4, -Math.PI / 4]) {
    const head = o.bone ? G.tooling(iron) : plate([[0.708, -0.0072, 0.002], [0.736, -0.0135, 0.004], [0.716, -0.0305, 0.0012], [0.722, -0.0325, 0.0012], [0.79, -0.0105, 0.03], [HARPOON, 0, 0.0014],
      [0.79, 0.0105, 0.03], [0.722, 0.0325, 0.0012], [0.716, 0.0305, 0.0012], [0.736, 0.0135, 0.004], [0.708, 0.0072, 0.002]], 0.0082, { bevel: 0.0034 });
    if (o.bone) {
      // Preserve distance along the grind across both orientations.
      const { position, aFx } = head.attributes;
      for (let j = 0; j < position.count; j++) aFx.setX(j, 1 - Math.abs(position.getX(j)) / 0.00425);
    }
    add(head, 'blackIron', { at, rot: [0, 0, r], tone: 1, wear: 1, look: o.bone ? LOOK.grind : 0, ...o });
  }
  for (let i = 0; i < 3; i++) add(plate([[0.004, 0.006, 0.001], [0.05, 0.006, 0.001], [0.03, 0.017, 0.003], [0.004, 0.017, 0.003]], 0.0022, { bevel: 0.0008 }), 'brass', { at, rot: [0, 0, (i * Math.PI * 2) / 3 + Math.PI / 2], ...o });
}

export function deepline(kit) {
  const { rect, circle, slot, plate, turn, tube } = G;
  const K = (...a) => kit.add(...a);
  const lerp = (a, b, t) => a + (b - a) * t;
  /** Straight member between two points: a bevelled bar w wide and h high. */
  const bar = (a, b, w, h, mat, o = {}) => {
    const d = b.map((x, i) => x - a[i]), len = Math.hypot(...d);
    K(plate(rect(-w / 2, -h / 2, w / 2, h / 2, 0.00145), len, { plane: 'front', bevel: 0.00145, lo: true }), mat, { at: a.map((x, i) => x + d[i] / 2), dir: d, wear: 0.42, look: LOOK.jib, ...o });
  };

  kit.bone('harpoon', [0, AXIS, 0.2]);
  kit.bone('trigger', [0, 0.056, 0.048]);
  kit.bone('spool', REEL);
  kit.bone('bolt', [-0.03, 0.128, 0.1]);
  for (let i = 0; i < 2; i++) { kit.bone(`louvreL${i}`, [0.043, 0.171, 0.297 + i * 0.106]); kit.bone(`louvreR${i}`, [-0.043, 0.171, 0.297 + i * 0.106]); }

  // Where it gets rubbed: butt, grip heel, bolt handle, jib tip, fore-grip, rangefinder ends and the reel's rims.
  kit.contact([0, 0.07, -0.39], 0.06);
  kit.contact([0, -0.06, -0.02], 0.03);
  kit.contact([-0.055, 0.115, 0.09], 0.045);
  kit.contact([0, AXIS, 0.86], 0.07);
  kit.contact([0.1, 0.245, 0.09], 0.022, 0.8);
  kit.contact([-0.1, 0.245, 0.09], 0.022, 0.8);
  kit.contact([0, -0.09, 0.325], 0.028, 0.5);
  kit.contact([0, 0.165, -0.172], 0.05, 0.8);
  kit.contact([0.05, 0.075, -0.172], 0.05, 0.5);

  track();
  coils();
  jib();
  receiver();
  reel();
  stock();
  handles();
  rangefinder();

  kit.node('muzzle', [0, AXIS, 0.93]);
  kit.node('grip', [0, 0, 0]);
  // Middle of the fore-grip. The left palm closes on its left flank, so that is where +Y points.
  kit.node('support', [0, -0.015, 0.331], { up: [1, 0, 0], data: { radius: 0.0192, kind: 'vertical' } });
  kit.node('butt', [0, 0.08, -0.395]);
  kit.node('cheek', [0, 0.157, -0.3]);
  kit.ventBar([0.024, 0.2, 0.4], [0, 1, 0], 0.0215);
  kit.node('eject', [-0.045, 0.13, 0.1]);
  kit.node('sight', [0, 0.225, 0.02]);
  kit.node('vent', [0, 0.18, 0.35]);

  function track() {
    // Two slim launch rails, brass on their running faces. They are what gets hot out along the open jib.
    const hot = (x, y, z) => Math.max(0, 0.86 - Math.abs(z - 0.33) * 1.75);
    for (const s of [-1, 1]) {
      K(plate(rect(0.2, -0.0095, 0.868, 0.0095, 0.002), 0.006, { bevel: 0.0014 }), 'blackIron', { at: [s * 0.0165, AXIS, 0], tone: 0.4, glow: hot });
      K(plate(rect(0.2, -0.0035, 0.868, 0.0035, 0.001), 0.003, { bevel: 0.0009, lo: true }), 'brass', { at: [s * 0.0125, AXIS, 0], tone: 0.9, glow: hot });
    }
    harpoonParts(K, [0, AXIS, 0.2], { bone: 'harpoon' });
    // The line's last run, off the sheave to an eye behind the barbs. It belongs to the harpoon and leaves with it.
    K(kit.lod ? tube([[0, LINE - 0.004, 0.859], [0, 0.168, 0.8735], [0, 0.148, 0.8755], [0, 0.1365, 0.874]], 0.0032, { segs: 7, rows: 8 })
      : G.tooling(pendant), 'rubber', { bone: 'harpoon', look: kit.lod ? LOOK.rope : LOOK.yarn, wear: 0 });
    K(turn([[-0.0035, 0.0062], [-0.0035, 0.0118], [0.0035, 0.0118], [0.0035, 0.0062]], { segs: 20 }), 'brass', { at: [0, AXIS, 0.874], bone: 'harpoon' });
  }

  function coils() {
    // Flat racetrack windings, one stack on each flank. The inner turns by the breech carry the most current.
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const hz = 0.094 - k * 0.0095, hy = 0.0345 - k * 0.0082, pts = [];
        for (let i = 0; i <= 28; i++) {
          const a = (i / 28) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
          pts.push([s * 0.0345, 0.127 + Math.sign(n) * Math.abs(n) ** 0.55 * hy, 0.35 + Math.sign(c) * Math.abs(c) ** 0.4 * hz]);
        }
        K(tube(pts, 0.0044, { rows: 25, segs: 6 }), 'verdigrisCopper', { tone: 0.5 + k * 0.05, glow: (x, y, z) => Math.max(0.05, Math.min(1, 0.7 + k * 0.1 - (z - 0.256) * 2.9)) });
      }
      // Laminated core in the eye of the winding, and the back plate behind it.
      for (let i = 0; i < 6; i++) K(plate(rect(-0.0035, -0.0075, 0.0035, 0.0075, 0.0005), 0.012, { bevel: 0.0005, lo: true }), 'blackIron', { at: [s * 0.0345, 0.127, 0.317 + i * 0.0135], glow: (x, y, z) => Math.max(0, 1 - (z - 0.31) * 3) });
      K(plate(rect(0.248, 0.086, 0.452, 0.168, 0.004), 0.004, { bevel: 0.0012 }), 'blackIron', { at: [s * 0.0275, 0, 0], tone: 0.1, glow: (x, y, z) => Math.max(0, 0.75 - (z - 0.25) * 2.6) });
      // Two cover plates a side, hinged on one long pin.
      for (let i = 0; i < 2; i++) {
        const z = 0.297 + i * 0.106, bone = `louvre${s > 0 ? 'L' : 'R'}${i}`;
        const skin = [[z - 0.051, 0.087, 0.012], [z + 0.051, 0.087, 0.012], [z + 0.051, 0.1685, 0.002], [z - 0.051, 0.1685, 0.002]];
        K(plate(skin, 0.0034, { bevel: 0.0013, holes: [0, 1, 2].map((k) => slot(z - 0.032 + k * 0.006, 0.106 + k * 0.017, z + 0.024 + k * 0.006, 0.106 + k * 0.017, 0.0032, 2)) }), 'paintedSteel', { at: [s * 0.0435, 0, 0], bone, tone: 0.62 });
        for (const dz of [-0.034, 0, 0.034]) K(turn([[-0.013, 0], [-0.013, 0.0042], [0.013, 0.0042], [0.013, 0]], { segs: 12, round: 0 }), 'brass', { at: [s * 0.043, 0.171, z + dz], bone });
      }
    }
    // Bulkheads at both ends, a roof, and the keel the fore-grip hangs from.
    const bulk = [[-0.046, 0.083, 0.006], [-0.034, 0.07, 0.006], [0.034, 0.07, 0.006], [0.046, 0.083, 0.006], [0.046, 0.164, 0.006], [0.036, 0.177, 0.006], [-0.036, 0.177, 0.006], [-0.046, 0.164, 0.006]];
    for (const [z, t] of [[0.238, 0.018], [0.462, 0.014]]) {
      K(plate(bulk, t, { plane: 'front', bevel: 0.0024, holes: z > 0.3 ? [rect(-0.0205, 0.1, 0.0205, 0.15, 0.004)] : [] }), 'blackIron', { at: [0, 0, z], tone: 0.5, glow: z > 0.3 ? 0.3 : (x, y) => 0.34 + 0.3 * Math.max(0, Math.min(1, (y - 0.08) / 0.08)) });
      for (const s of [-1, 1]) kit.fasten(G.hexBolt(0.0048), 'brass', [[s * 0.046, 0.097, z], [s * 0.046, 0.15, z]], [s, 0, 0]);
    }
    K(plate(rect(0.246, -0.036, 0.456, 0.036, 0.003), 0.0045, { plane: 'top', bevel: 0.0014, holes: [-1, 1].flatMap((s) => Array.from({ length: 5 }, (_, i) => slot(0.275 + i * 0.038, s * 0.026, 0.275 + i * 0.038, s * 0.01, 0.0058, 2))) }), 'paintedSteel', { at: [0, 0.1745, 0], tone: 0.55, glow: (x, y, z) => 0.6 - (z - 0.25) * 1.1 });
    // Hot core close under the slots, so that it shows at the low angle the shooter sees it from.
    K(plate(rect(0.254, -0.032, 0.448, 0.032, 0.001), 0.004, { plane: 'top', bevel: 0.0006, lo: true }), 'verdigrisCopper', { at: [0, 0.1715, 0], glow: (x, y, z) => 0.95 - (z - 0.25) * 1.2 });
    K(plate([[0.21, 0.066, 0.006], [0.466, 0.066, 0.006], [0.466, 0.08, 0.004], [0.21, 0.08, 0.004]], 0.05, { bevel: 0.0026 }), 'blackIron', { tone: 0.35 });
  }

  function jib() {
    // Lattice box that narrows towards the tip: four chords, zigzag braces on every face, riveted gussets.
    const z0 = 0.466, z1 = 0.852, N = 5;
    const X = (z) => lerp(0.0375, 0.0265, (z - z0) / (z1 - z0)), hi = (z) => lerp(0.17, 0.156, (z - z0) / (z1 - z0)), lo = (z) => lerp(0.077, 0.096, (z - z0) / (z1 - z0));
    const at = (i) => lerp(z0, z1, i / N);
    for (const s of [-1, 1]) {
      bar([s * X(z0), hi(z0), z0], [s * X(z1), hi(z1), z1], 0.0085, 0.0085, 'paintedSteel', { tone: 0.6 });
      bar([s * X(z0), lo(z0), z0], [s * X(z1), lo(z1), z1], 0.0085, 0.0085, 'paintedSteel', { tone: 0.5 });
      for (let i = 0; i < N; i++) {
        const a = at(i), b = at(i + 1), up = i % 2 === 0;
        bar([s * X(a), up ? lo(a) : hi(a), a], [s * X(b), up ? hi(b) : lo(b), b], 0.0045, 0.0068, 'paintedSteel', { tone: 0.42 });
      }
      for (let i = 1; i < N; i++) {
        const z = at(i), y = i % 2 ? hi(z) : lo(z), k = i % 2 ? -1 : 1;
        K(plate([[z - 0.021, y - k * 0.003, 0.002], [z + 0.021, y - k * 0.003, 0.002], [z + 0.01, y + k * 0.0165, 0.003], [z - 0.01, y + k * 0.0165, 0.003]], 0.0024, { bevel: 0.0008, lo: true }), 'blackIron', { at: [s * (X(z) + 0.0044), 0, 0], tone: 0.24, look: LOOK.jib });
        for (const dz of [-0.012, 0.012]) K(G.rivet(0.0024), 'brass', { at: [s * (X(z) + 0.0056), y + k * 0.0015, z + dz], dir: [s, 0, 0], micro: true });
      }
    }
    for (let i = 1; i < N; i++) {
      const z = at(i);
      bar([-X(z), hi(z), z], [X(z), hi(z), z], 0.006, 0.006, 'paintedSteel', { tone: 0.45 });
      bar([-X(z), lo(z), z], [X(z), lo(z), z], 0.006, 0.006, 'paintedSteel', { tone: 0.45 });
      // Saddles that carry the launch rails.
      for (const s of [-1, 1]) K(plate([[s * 0.0185, 0.114, 0.001], [s * 0.0185, 0.136, 0.001], [s * X(z), 0.131, 0.001], [s * X(z), 0.119, 0.001]], 0.005, { plane: 'front', bevel: 0.0009, lo: true }), 'blackIron', { at: [0, 0, z] });
    }
    for (let i = 0; i < N; i++) { const a = at(i), b = at(i + 1), k = i % 2 ? 1 : -1; bar([-k * X(a), lo(a), a], [k * X(b), lo(b), b], 0.0042, 0.0042, 'paintedSteel', { tone: 0.4 }); }

    // Tip: a forged collar, and two cheeks holding the sheave the line turns over.
    const collar = [[-0.0335, 0.092, 0.006], [0.0335, 0.092, 0.006], [0.0355, 0.125, 0.012], [0.0335, 0.16, 0.006], [-0.0335, 0.16, 0.006], [-0.0355, 0.125, 0.012]];
    K(plate(collar, 0.024, { plane: 'front', bevel: 0.0034, holes: [circle(0, AXIS, 0.0235, 28)] }), 'blackIron', { at: [0, 0, 0.858], tone: 0.7 });
    for (const s of [-1, 1]) {
      K(plate([[0.836, 0.156, 0.003], [0.87, 0.156, 0.003], [0.862, 0.183, 0.012], [0.846, 0.187, 0.012]], 0.0042, { bevel: 0.0013 }), 'blackIron', { at: [s * 0.0105, 0, 0], tone: 0.6 });
      K(G.hexBolt(0.0042), 'brass', { at: [s * 0.0126, 0.1755, 0.8535], dir: [s, 0, 0] });
      K(G.hexBolt(0.0044), 'brass', { at: [s * 0.0215, 0.151, 0.87], dir: [0, 0, 1], micro: true });
      K(G.hexBolt(0.0044), 'brass', { at: [s * 0.0215, 0.1, 0.87], dir: [0, 0, 1], micro: true });
    }
    K(turn([[-0.0078, 0], [-0.0078, 0.0142], [-0.0058, 0.0148], [-0.002, 0.0092, 0.002], [0.002, 0.0092, 0.002], [0.0058, 0.0148], [0.0078, 0.0142], [0.0078, 0]], { segs: 28 }), 'brass', { at: [0, 0.1755, 0.8535], dir: [1, 0, 0], look: LOOK.sheave, wear: 0.53 });
  }

  function receiver() {
    const body = [[-0.112, 0.062, 0.008], [-0.03, 0.054, 0.006], [0.088, 0.054, 0.006], [0.112, 0.066, 0.006], [0.23, 0.068, 0.006], [0.23, 0.168, 0.006], [0.02, 0.168, 0.006], [-0.02, 0.158, 0.01], [-0.112, 0.152, 0.01]];
    K(plate(body, 0.054, { bevel: 0.003, holes: [rect(0.06, 0.106, 0.178, 0.146, 0.006)] }), 'blackIron', { tone: 0.3 });
    const skin = [[-0.026, 0.063, 0.006], [0.082, 0.063, 0.006], [0.106, 0.076, 0.006], [0.222, 0.079, 0.006], [0.222, 0.159, 0.006], [0.024, 0.159, 0.006], [-0.026, 0.147, 0.012]];
    for (const s of [-1, 1]) {
      K(plate(skin, 0.006, { bevel: 0.0016, holes: [rect(0.054, 0.101, 0.184, 0.15, 0.007)], mark: { cell: s < 0 ? MARK.serialL : MARK.crestL, a: 0.014, b: 0.112, w: 0.056, h: 0.056, side: s < 0 ? 1 : 0 } }), 'paintedSteel', { at: [s * 0.03, 0, 0], tone: 0.5 });
      kit.fasten(G.socketBolt(0.0047), 'blackIron', [[0.046, 0.076], [0.118, 0.089], [0.212, 0.09], [0.212, 0.148]].map(([z, y]) => [s * 0.033, y, z]), [s, 0, 0]);
    }
    // Fairlead on the roof: a bronze roller between horns, so the line never touches the receiver.
    K(plate(rect(-0.036, -0.024, 0.014, 0.024, 0.005), 0.006, { plane: 'top', bevel: 0.0018 }), 'blackIron', { at: [0, 0.1655, 0], tone: 0.55 });
    for (const s of [-1, 1]) K(plate([[-0.022, 0.166, 0.003], [0.002, 0.166, 0.003], [-0.003, 0.195, 0.006], [-0.017, 0.195, 0.006]], 0.005, { bevel: 0.0015 }), 'blackIron', { at: [s * 0.017, 0, 0], tone: 0.7 });
    K(turn([[-0.0145, 0], [-0.0145, 0.0085], [-0.012, 0.0085], [-0.004, 0.0055, 0.004], [0.004, 0.0055, 0.004], [0.012, 0.0085], [0.0145, 0.0085], [0.0145, 0]], { segs: 24 }), 'brass', { at: [0, LINE - 0.0085, -0.01], dir: [1, 0, 0] });
    kit.fasten(G.slotScrew(0.0042), 'brass', [[-0.017, 0.1688, 0.0085], [0.017, 0.1688, 0.0085], [-0.017, 0.1688, -0.03], [0.017, 0.1688, -0.03]], [0, 1, 0]);
    // Breech carriage with a curved pull handle.
    K(turn([[0.05, 0.0], [0.05, 0.0165], [0.066, 0.0165], [0.069, 0.0135], [0.12, 0.0135], [0.123, 0.0165], [0.16, 0.0165], [0.165, 0.012], [0.172, 0.012]], { segs: 24 }), 'brass', { at: [0, AXIS, 0], bone: 'bolt', look: LOOK.breech });
    K(tube([[-0.012, 0.128, 0.1], [-0.036, 0.13, 0.1], [-0.05, 0.126, 0.096], [-0.057, 0.114, 0.09]], 0.0046, { segs: 10, rows: 12 }), 'blackIron', { bone: 'bolt', look: LOOK.breech });
    K(turn([[-0.011, 0], [-0.011, 0.005], [-0.006, 0.0098], [0.004, 0.0105], [0.01, 0.007], [0.012, 0]], { segs: 26, round: 0.004 }), 'rubber', { at: [-0.0605, 0.106, 0.0865], dir: [-0.35, -0.9, -0.3], bone: 'bolt' });
  }

  function reel() {
    const [, ry, rz] = REEL, on = { bone: 'spool' };
    // Laid line: ten turns wound side by side, and the run that leaves the top for the fairlead and the jib.
    const wraps = [[-0.0255, 0.024]];
    for (let i = 0; i < 9; i++) { const x = -0.0252 + i * 0.0056; wraps.push([x, 0.0385], [x + 0.0028, 0.0432, 0.0026]); }
    wraps.push([0.0255, 0.024]);
    K(turn(wraps, { segs: 24, round: 0 }), 'rubber', { at: REEL, dir: [1, 0, 0], look: LOOK.rope, wear: 0, ...on });
    const run = [[0, ry + 0.041, rz + 0.004], [0, 0.163, -0.13], [0, 0.178, -0.07], [0, LINE, -0.014], [0, LINE + 0.0006, 0.1], [0, LINE - 0.0005, 0.45]];
    if (kit.lod) run.push([0, LINE + 0.0012, 0.82], [0, LINE + 0.0025, 0.8495], [0, LINE - 0.004, 0.859]);
    else run.push([0, LINE + 0.0009, 0.784]);
    K(tube(run, 0.0032, { segs: 7, rows: 34 }), 'rubber', { look: LOOK.rope, wear: 0 });
    if (!kit.lod) {
      K(G.tooling(hawser), 'rubber', { look: LOOK.yarn, wear: 0 });
      // The eye splice sits under a short swaged brass sleeve.
      K(turn([[0.777, 0.0028], [0.7775, 0.0044], [0.78, 0.0044], [0.7807, 0.0038],
        [0.787, 0.0038], [0.7877, 0.0044], [0.79, 0.0044], [0.7905, 0.0028]],
      { segs: 10, round: 0.0002, fade: false }), 'brass', { at: [0, LINE + 0.0009, 0], wear: 0.82 });
    }
    // Pressed flanges with lightening holes, so the line shows from the side as well.
    const holes = Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2; return circle(Math.cos(a) * 0.032, Math.sin(a) * 0.032, 0.0092, 10); });
    for (const s of [-1, 1]) {
      K(plate(circle(0, 0, 0.053, 40), 0.0042, { plane: 'side', bevel: 0.0017, holes }), 'blackIron', { at: [s * 0.0282, ry, rz], tone: 0.75, ...on });
      K(turn([[0, 0.0175], [0.003, 0.0175], [0.0045, 0.014], [0.0075, 0.014]], { segs: 28 }), 'brass', { at: [s * 0.03, ry, rz], dir: [s, 0, 0], ...on });
    }
    // Yoke: two plates bolted along the receiver, spreading round the reel and closing on a cast crosshead behind it.
    const cheek = [[-0.026, 0.071, 0.006], [-0.026, 0.147, 0.008], [-0.1, 0.147, 0.02], [-0.128, 0.136, 0.02], [-0.216, 0.14, 0.02], [-0.262, 0.147, 0.006], [-0.262, 0.079, 0.006], [-0.214, 0.079, 0.02], [-0.172, 0.062, 0.03], [-0.12, 0.071, 0.02]];
    for (const s of [-1, 1]) {
      K(plate(cheek, 0.0068, { bevel: 0.0022, holes: [slot(-0.206, 0.1235, -0.223, 0.098, 0.0055), slot(-0.137, 0.1235, -0.126, 0.096, 0.0055)] }), 'paintedSteel', { at: [s * 0.0412, 0, 0], tone: 0.35 });
      // Packing piece that fills the step between receiver and yoke.
      K(plate(rect(-0.1, 0.078, -0.032, 0.14, 0.004), 0.012, { bevel: 0.0014 }), 'blackIron', { at: [s * 0.0325, 0, 0], tone: 0.4 });
      kit.fasten(G.hexBolt(0.0062), 'brass', [[s * 0.0446, 0.087, -0.04], [s * 0.0446, 0.131, -0.04], [s * 0.0446, 0.087, -0.088], [s * 0.0446, 0.131, -0.088], [s * 0.0446, 0.094, -0.249], [s * 0.0446, 0.132, -0.249]], [s, 0, 0], { micro: false });
      K(turn([[0, 0.0185], [0.0035, 0.0185], [0.0055, 0.014], [0.0105, 0.014], [0.0125, 0.011], [0.0125, 0]], { segs: 28 }), 'brass', { at: [s * 0.0444, ry, rz], dir: [s, 0, 0] });
    }
    K(plate([[-0.265, 0.081, 0.006], [-0.234, 0.081, 0.006], [-0.234, 0.145, 0.006], [-0.265, 0.145, 0.006]], 0.0755, { bevel: 0.0032, bevelSegs: 2 }), 'blackIron', { tone: 0.5 });
    // Hand crank on the left end of the axle, for winding the line back in.
    K(plate([[-0.0085, -0.009, 0.008], [0.0085, -0.009, 0.008], [0.0055, 0.034, 0.005], [-0.0055, 0.034, 0.005]], 0.005, { bevel: 0.0016 }), 'blackIron', { at: [0.0592, ry, rz], rot: [0.9, 0, 0], tone: 0.7, ...on });
    K(turn([[0, 0], [0, 0.0055], [0.003, 0.0082], [0.018, 0.0092, 0.004], [0.022, 0.0065, 0.004], [0.0225, 0]], { segs: 24 }), 'rubber', { at: [0.0615, ry + Math.cos(0.9) * 0.03, rz - Math.sin(0.9) * 0.03], dir: [1, 0, 0], ...on });
    K(G.hexBolt(0.0052), 'brass', { at: [0.0617, ry, rz], dir: [1, 0, 0], ...on });
  }

  function stock() {
    // Solid fishtail: one pressed-steel paddle, ribbed for stiffness, that spreads the shove of the throw across the shoulder.
    const tail = [[-0.256, 0.09, 0.004], [-0.256, 0.138, 0.004], [-0.3, 0.142, 0.04], [-0.372, 0.152, 0.005], [-0.372, 0.004, 0.005], [-0.345, 0.012, 0.03], [-0.3, 0.07, 0.05]];
    K(plate(tail, 0.03, { bevel: 0.0068, bevelSegs: 2, rim: 0.002 }), 'paintedSteel', { tone: 0.5 });
    for (const s of [-1, 1]) {
      const rib = (a, b, r) => K(plate(slot(a[0], a[1], b[0], b[1], r, 3), 0.004, { bevel: 0.0016, lo: true }), 'paintedSteel', { at: [s * 0.0158, 0, 0], tone: 0.58 });
      rib([-0.286, 0.112], [-0.355, 0.13], 0.0042); rib([-0.291, 0.099], [-0.355, 0.095], 0.0042); rib([-0.305, 0.084], [-0.355, 0.058], 0.0042);
      kit.fasten(G.socketBolt(0.0048), 'blackIron', [[s * 0.0152, 0.032, -0.36], [s * 0.0152, 0.1425, -0.362]], [s, 0, 0]);
    }
    // Buffer sleeve let into its spine, and the comb.
    K(turn([[-0.278, 0.0155], [-0.274, 0.0185], [-0.266, 0.0185], [-0.262, 0.0155]], { segs: 28 }), 'brass', { at: [0, 0.115, 0] });
    K(plate([[-0.352, 0.143, 0.004], [-0.264, 0.136, 0.004], [-0.27, 0.152, 0.008], [-0.344, 0.1605, 0.008]], 0.036, { bevel: 0.0075, bevelSegs: 3, rim: 0.001 }), 'rubber', { tone: 0.6 });
    // Crescent butt, hollowed for the shoulder.
    const pad = [[-0.37, -0.006, 0.004], [-0.37, 0.162, 0.004]];
    for (let i = 0; i <= 10; i++) { const y = 0.164 - i * 0.0172; pad.push([-0.396 - ((y - 0.078) / 0.086) ** 2 * 0.012, y, 0.004]); }
    K(plate(pad, 0.046, { bevel: 0.006, bevelSegs: 2, rim: 0 }), 'rubber');
    K(plate(rect(-0.375, -0.002, -0.367, 0.158, 0.003), 0.043, { bevel: 0.0018 }), 'blackIron', { tone: 0.6 });
  }

  function handles() {
    // Grip, guard and trigger.
    const scale = [[-0.031, 0.058, 0.006], [0.014, 0.058, 0.005], [0.0165, 0.012, 0.016], [0.002, -0.054, 0.016], [-0.002, -0.07, 0.006], [-0.046, -0.062, 0.008], [-0.038, -0.028, 0.03], [-0.03, 0.014, 0.03]];
    K(plate(scale, 0.02, { bevel: 0.002 }), 'blackIron');
    for (const s of [-1, 1]) {
      K(plate(scale.map(([z, y, r]) => [z * 0.93 - 0.0008, y * 0.96, r]), 0.013, { bevel: 0.006, bevelSegs: 2, rim: 0.001 }), 'rubber', { at: [s * 0.0145, 0, 0], tone: 0.4 });
      for (let i = 0; i < 6; i++) K(plate(slot(-0.011, 0, 0.011, 0, 0.0026, 3), 0.003, { bevel: 0.0011, lo: true }), 'rubber', { at: [s * 0.0212, 0.022 - i * 0.0125, -0.0085 - i * 0.0031], rot: [0.12, 0, 0], tone: 0.3, micro: true });
      kit.fasten(G.slotScrew(0.0042), 'brass', [[s * 0.021, 0.042, -0.009]], [s, 0, 0]);
    }
    K(plate([[-0.012, 0.06, 0.004], [-0.002, 0.008, 0.014], [0.03, -0.002, 0.014], [0.078, 0.006, 0.016], [0.092, 0.06, 0.004]], 0.016, { bevel: 0.0024, bevelSegs: 2, holes: [[[0.001, 0.052, 0.004], [0.0075, 0.015, 0.01], [0.031, 0.006, 0.01], [0.072, 0.013, 0.012], [0.082, 0.052, 0.004]]] }), 'blackIron');
    K(plate([[-0.004, 0.006, 0.002], [0.007, 0.006, 0.002], [0.005, -0.012, 0.01], [0.009, -0.03, 0.003], [0.004, -0.032, 0.002], [-0.003, -0.012, 0.012]], 0.0085, { bevel: 0.0018 }), 'brass', { at: [0, 0.056, 0.044], bone: 'trigger' });

    // Fore-grip under the first coil. Longer than a gloved fist by a thumb's width at each end, so it still shows in the hand.
    K(plate([[0.292, 0.074, 0.004], [0.352, 0.074, 0.004], [0.346, 0.058, 0.004], [0.3, 0.058, 0.004]], 0.034, { bevel: 0.0024 }), 'blackIron');
    const fg = [[0, 0.0145], [0.006, 0.017]];
    for (let i = 0; i < 6; i++) { const y = 0.014 + i * 0.0195; fg.push([y, 0.0168, 0.0015], [y + 0.002, 0.0192, 0.002], [y + 0.0155, 0.0192, 0.002], [y + 0.0175, 0.0168, 0.0015]); }
    fg.push([0.136, 0.0168]);
    K(turn(fg, { segs: 18 }), 'rubber', { at: [0, 0.06, 0.322], dir: [0, -1, 0.12] });
    K(turn([[0.134, 0.0178], [0.14, 0.0195], [0.147, 0.0262, 0.003], [0.154, 0.0262, 0.003], [0.158, 0.019], [0.158, 0]], { segs: 24 }), 'brass', { at: [0, 0.06, 0.322], dir: [0, -1, 0.12] });
    // Knuckle guard from the keel to the pommel, standing clear of the fingers.
    K(plate([[0.372, 0.072, 0.002], [0.404, 0.072, 0.002], [0.398, 0.05, 0.02], [0.398, -0.068, 0.022], [0.376, -0.093, 0.014], [0.345, -0.093, 0.002], [0.345, -0.086, 0.002], [0.373, -0.086, 0.01], [0.391, -0.065, 0.016], [0.391, 0.05, 0.016]], 0.02, { bevel: 0.0018, lo: true }), 'paintedSteel', { tone: 0.55, wear: 0.3 });
    kit.fasten(G.hexBolt(0.0042), 'brass', [[0, -0.02, 0.398]], [0, 0, 1]);
  }

  function rangefinder() {
    // The tube lies across the gun. Light enters at both ends, and the eyepiece in the middle brings the two views together.
    const y = 0.225, z = 0.092;
    for (const s of [-1, 1]) {
      K(plate([[0.064, 0.166, 0.003], [0.12, 0.166, 0.003], [0.108, 0.205, 0.006], [0.076, 0.205, 0.006]], 0.0055, { bevel: 0.0016, holes: [slot(0.086, 0.18, 0.098, 0.18, 0.0048, 5)] }), 'blackIron', { at: [s * 0.0165, 0, 0], tone: 0.6 });
      K(turn([[0.02, 0.0142], [0.062, 0.0142], [0.063, 0.0168], [0.068, 0.0168], [0.069, 0.0142]], { segs: 28 }), 'blackIron', { at: [0, y, z], dir: [s, 0, 0], tone: 0.5 });
      K(turn([[0.062, 0.0148], [0.063, 0.0172], [0.0668, 0.0172], [0.068, 0.0148]], { segs: 28 }), 'brass', { at: [0, y, z], dir: [s, 0, 0] });
      // End housings with a hooded window that looks forward.
      K(plate([[z - 0.0195, y - 0.0195, 0.005], [z + 0.0235, y - 0.0195, 0.003], [z + 0.0235, y + 0.0195, 0.003], [z - 0.0195, y + 0.0195, 0.005]], 0.032, { bevel: 0.003, bevelSegs: 2 }), 'paintedSteel', { at: [s * 0.084, 0, 0], tone: 0.55 });
      K(turn([[0, 0.0142], [0.0065, 0.0142], [0.0065, 0.0118], [0.001, 0.0114]], { segs: 28 }), 'blackIron', { at: [s * 0.084, y, z + 0.0225], dir: [0, 0, 1] });
      K(plate(circle(0, 0, 0.0118, 28), 0.0014, { plane: 'front', bevel: 0.0002, mark: { cell: LOOK.lens - 1, a: 0, b: 0, w: 0.0236, h: 0.0236, side: 1 } }), 'blackIron', { at: [s * 0.084, y, z + 0.0248], tone: 0.2, wear: 0 });
      kit.fasten(G.slotScrew(0.0036), 'brass', [[s * 0.1002, y + 0.0125, z - 0.013], [s * 0.1002, y - 0.0125, z + 0.017]], [s, 0, 0]);
    }
    // Range drum on the left, milled for wet gloves.
    K(G.knurl(0.0178, 0.017, { n: 24, rows: 4 }), 'brass', { at: [0.0485, y, z], rot: [0, Math.PI / 2, 0], tone: 0.7 });
    // Middle block, eyepiece and its soft cup.
    K(plate([[-0.021, y - 0.02, 0.006], [0.021, y - 0.02, 0.006], [0.021, y + 0.015, 0.008], [0.012, y + 0.0215, 0.005], [-0.012, y + 0.0215, 0.005], [-0.021, y + 0.015, 0.008]], 0.036, { plane: 'front', bevel: 0.003, bevelSegs: 2 }), 'paintedSteel', { at: [0, 0, z + 0.002], tone: 0.5 });
    K(turn([[0, 0.0148], [0.017, 0.0136], [0.0175, 0.0168], [0.0205, 0.0172]], { segs: 32 }), 'blackIron', { at: [0, y, z - 0.014], dir: [0, 0, -1] });
    K(turn([[0.018, 0.0148], [0.0195, 0.0182, 0.002], [0.032, 0.0192, 0.003], [0.0325, 0.0162, 0.002], [0.026, 0.0132], [0.024, 0.0125]], { segs: 32 }), 'rubber', { at: [0, y, z - 0.014], dir: [0, 0, -1] });
    K(plate(circle(0, 0, 0.0132, 32), 0.0014, { plane: 'front', bevel: 0.0002, mark: { cell: LOOK.lens - 1, a: 0, b: 0, w: 0.0264, h: 0.0264, side: 0 } }), 'blackIron', { at: [0, y, z - 0.038], tone: 0.2, wear: 0 });
  }
}

/** Length of the cut line that hangs from a harpoon once it has struck. */
export const TAIL = 0.62;

/** Loose harpoon for flight and for pinned targets. Its 'line' bone hangs straight down at rest; the holder keeps it plumb. */
export function harpoon(kit) {
  harpoonParts((...a) => kit.add(...a));
  kit.bone('line', [0, 0, 0.012]);
  kit.add(G.tube([[0, 0, 0.012], [0.004, -0.1, 0.01], [-0.006, -0.25, 0.018], [0.008, -0.42, 0.006], [-0.004, -0.54, 0.016], [0.012, -TAIL, 0.004]], 0.0085, { segs: 6, rows: 22 }), 'rubber', { bone: 'line', look: LOOK.rope, wear: 0 });
  // A canvas telltale and a broad brass collar, so that a shot can be found again from across the yard.
  for (const turn of [0, Math.PI / 2]) kit.add(G.plate([[-0.04, -0.05, 0.004], [0.04, -0.05, 0.004], [0.052, -0.42, 0.002], [0, -0.36, 0.002], [-0.052, -0.42, 0.002]], 0.003, { plane: 'front', bevel: 0.0008, lo: true }), 'rubber', { at: [0, 0, 0.012], rot: [0, turn, 0], bone: 'line', look: LOOK.rope, wear: 0 });
  kit.add(G.turn([[-0.006, 0], [-0.006, 0.014], [0.002, 0.0175], [0.012, 0.0175], [0.02, 0.0085]], { segs: 18 }), 'brass', { tone: 0.9 });
}
