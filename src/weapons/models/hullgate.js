/**
 * Hullgate: a twin-bore scatter gun built from a dockyard line-thrower.
 *
 * Two side-by-side bores sit in one forged gate block. External hammers fall one after the other, a screw-lock wheel
 * on the right seals the breech, and after each pull a slide on top runs back, throws out both spent charges and closes on
 * two new ones. A corrugated copper saddle over the bores
 * takes the heat; its two clamshell louvres lift like bilge hatches to vent. Charred timber where hands go, because iron
 * gets too hot and rubber would not survive this gun.
 */
import * as G from '../geo.js';
import { LOOK, MARK } from '../finish.js';
import { crown } from '../tooling.js';

const BORE = 0.112, GAP = 0.0315;

export function hullgate(kit) {
  const { rect, circle, slot, ngon, plate, turn, tube } = G;
  const K = (...a) => kit.add(...a);

  kit.bone('hammerL', [0.018, 0.118, -0.092]);
  kit.bone('hammerR', [-0.018, 0.118, -0.092]);
  kit.bone('trigger', [0, 0.05, 0.05]);
  kit.bone('wheel', [-0.045, 0.098, 0.05]);
  kit.bone('slide', [0, 0.15, 0.06]);
  kit.bone('charges', [0, 0.1555, 0.098]);
  kit.bone('louvreL0', [0.052, 0.147, 0.31]);
  kit.bone('louvreR0', [-0.052, 0.147, 0.31]);

  // Hottest where the charges burn; the receiver draws some off behind, and it is dark steel again by the gate block.
  const hot = (x, y, z) => Math.max(0.02, Math.min(1, 1.04 - (z - 0.17) / 0.33, 0.45 + (z - 0.11) / 0.1));
  // 1 against either bore, falling to 0 about 4 cm out, so the outer edges of thick parts stay dark.
  const seat = (x, y) => Math.max(0, Math.min(1, 1 - (Math.hypot(Math.abs(x) - GAP, y - BORE) - 0.027) / 0.038));

  // Where it gets rubbed: butt, grip heel, gate block, wheel, hammer spurs and the breech shoulder.
  kit.contact([0, 0.08, -0.33], 0.075);
  kit.contact([0, -0.08, -0.028], 0.03);
  kit.contact([0, 0.11, 0.55], 0.075, 0.9);
  kit.contact([-0.0565, 0.098, 0.05], 0.036);
  kit.contact([0, 0.158, -0.1], 0.026);
  kit.contact([0, 0.155, 0.02], 0.045, 0.7);
  kit.contact([-0.04, 0.066, 0], 0.04, 0.6);

  // Down the bore it is brightest in the middle of the far end, and the walls darken all the way out to a black rim.
  const bore = (x, y, z) => { const r = Math.hypot(Math.abs(x) - GAP, y - BORE); return r > 0.0225 ? 0 : Math.max(0, 0.85 - 5.4 * (z - 0.42)) * (1 - 0.5 * (r / 0.0205) ** 2); };

  // Bores.
  for (const s of [-1, 1]) {
    K(turn([[0.145, 0], [0.145, 0.034], [0.168, 0.034], [0.174, 0.0275], [0.49, 0.0262], [0.49, 0.024]], { segs: 32 }), 'blackIron', { at: [s * GAP, BORE, 0], glow: (x, y, z) => hot(x, y, z) * 0.95 });
    K(kit.lod ? turn([[0.548, 0.0215], [0.548, 0.0298], [0.552, 0.0314], [0.572, 0.0314], [0.578, 0.0295], [0.578, 0.0232], [0.57, 0.0205], [0.53, 0.0205], [0.49, 0.0205], [0.45, 0.0205], [0.42, 0.0205], [0.42, 0.011], [0.42, 0]], { segs: 32 }) : G.tooling(crown), 'blackIron',
      { at: [s * GAP, BORE, 0], glow: bore, look: LOOK.crown, wear: 0, deep: !kit.lod });
    for (const z of [0.205, 0.415]) K(turn([[z - 0.007, 0.0265], [z - 0.007, 0.0302], [z + 0.007, 0.0302], [z + 0.007, 0.0265]], { segs: 32 }), 'brass', { at: [s * GAP, BORE, 0] });
  }

  // Trunnion: one thick forging that carries both breeches, bolted through to the receiver.
  K(plate([[-0.071, 0.082, 0.009], [-0.056, 0.07, 0.007], [0.056, 0.07, 0.007], [0.071, 0.082, 0.009], [0.071, 0.136, 0.012], [0.052, 0.1525, 0.008], [-0.052, 0.1525, 0.008], [-0.071, 0.136, 0.012]], 0.036, { plane: 'front', bevel: 0.0046, bevelSegs: 2 }), 'blackIron', { at: [0, 0, 0.152], tone: 0.55, glow: (x, y, z) => 0.42 * seat(x, y) });
  for (const s of [-1, 1]) {
    kit.fasten(G.hexBolt(0.0056), 'brass', [[s * 0.054, 0.137, 0.1342], [s * 0.056, 0.086, 0.1342]], [0, 0, -1]);
    K(turn([[0, 0.0165], [0.004, 0.0165], [0.0055, 0.013], [0.009, 0.013], [0.0105, 0.01], [0.0105, 0]], { segs: 28 }), 'brass', { at: [s * 0.0705, 0.108, 0.152], dir: [s, 0, 0], tone: 0.6 });
  }

  // Gate block: the forged muzzle that names the gun. Chamfered hard, bolted through, with a lifting eye.
  K(plate([[-0.074, 0.074, 0.01], [-0.058, 0.066, 0.008], [0.058, 0.066, 0.008], [0.074, 0.074, 0.01], [0.074, 0.134, 0.01], [0.054, 0.154, 0.008], [-0.054, 0.154, 0.008], [-0.074, 0.134, 0.01]], 0.058, {
    plane: 'front', holes: [circle(-GAP, BORE, 0.0262, 40), circle(GAP, BORE, 0.0262, 40)], bevel: 0.0055, bevelSegs: 3,
  }), 'blackIron', { at: [0, 0, 0.52], tone: 0.7 });
  K(plate([[-0.0672, 0.08, 0.008], [0.0672, 0.08, 0.008], [0.0672, 0.134, 0.008], [0.05, 0.147, 0.006], [-0.05, 0.147, 0.006], [-0.0672, 0.134, 0.008]], 0.006, { plane: 'front', holes: [circle(-GAP, BORE, 0.0305, 40), circle(GAP, BORE, 0.0305, 40)], bevel: 0.0018 }), 'brass', { at: [0, 0, 0.5495], tone: 0.35 });
  kit.fasten(G.hexBolt(0.0046), 'blackIron', [[-0.0595, 0.088, 0.5525], [0.0595, 0.088, 0.5525], [-0.058, 0.132, 0.5525], [0.058, 0.132, 0.5525], [0, 0.0885, 0.5525], [0, 0.1385, 0.5525]], [0, 0, 1]);
  for (const s of [-1, 1]) {
    K(plate(rect(0.498, 0.086, 0.543, 0.128, 0.006), 0.005, { bevel: 0.0016, mark: { cell: MARK.crestH, a: 0.5205, b: 0.107, w: 0.036, h: 0.036 } }), 'paintedSteel', { at: [s * 0.0755, 0, 0], tone: 0.3 });
    kit.fasten(G.slotScrew(0.0026), 'brass', [[s * 0.078, 0.0905, 0.5025], [s * 0.078, 0.0905, 0.5385], [s * 0.078, 0.1235, 0.5025], [s * 0.078, 0.1235, 0.5385]], [s, 0, 0]);
  }
  K(plate(circle(0.512, 0.166, 0.013, 28), 0.009, { holes: [circle(0.512, 0.168, 0.0068, 18)], bevel: 0.0022 }), 'blackIron');
  K(plate([[0.527, 0.152, 0.002], [0.543, 0.152, 0.002], [0.54, 0.171, 0.003], [0.534, 0.171, 0.003]], 0.006, { bevel: 0.0014 }), 'brass');
  K(G.rivet(0.0024), 'brass', { at: [0, 0.1665, 0.5325], dir: [0, 0, -1], lamp: 0.9 });

  // Receiver: slab body with stepped shoulders and a lock plate each side.
  const body = [[-0.098, 0.06, 0.008], [-0.03, 0.05, 0.006], [0.092, 0.05, 0.006], [0.15, 0.07, 0.008], [0.15, 0.148, 0.008], [0.12, 0.156, 0.006], [-0.052, 0.156, 0.014], [-0.098, 0.118, 0.012]];
  K(plate(body, 0.07, { bevel: 0.0045, bevelSegs: 2 }), 'blackIron', { tone: 0.35 });
  const lock = [[-0.082, 0.07, 0.01], [-0.02, 0.06, 0.008], [0.084, 0.06, 0.008], [0.134, 0.078, 0.01], [0.134, 0.136, 0.01], [0.1, 0.146, 0.008], [-0.04, 0.146, 0.016], [-0.082, 0.112, 0.012]];
  for (const s of [-1, 1]) {
    K(plate(lock, 0.006, { bevel: 0.0018, holes: s < 0 ? [circle(0.05, 0.098, 0.019, 32)] : [slot(0.03, 0.098, 0.09, 0.098, 0.009)], mark: { cell: s < 0 ? MARK.tally : MARK.serialH, a: -0.028, b: 0.105, w: 0.056, h: 0.056, side: s < 0 ? 1 : 0 } }), 'paintedSteel', { at: [s * 0.0365, 0, 0], tone: 0.4 });
    const bolts = [[-0.071, 0.081], [-0.068, 0.108], [-0.03, 0.135], [0.095, 0.136], [0.123, 0.126], [0.123, 0.087], [0.078, 0.07], [0.006, 0.07]];
    kit.fasten(G.slotScrew(0.0052), 'brass', bolts.map(([z, y]) => [s * 0.0395, y, z]), [s, 0, 0]);
  }
  // Recoil slide on top: jumps back with each bore and runs home on its spring, in plain sight of the shooter.
  K(plate([[-0.034, 0.15, 0.002], [0.034, 0.15, 0.002], [0.034, 0.1625, 0.005], [0.024, 0.169, 0.005], [-0.024, 0.169, 0.005], [-0.034, 0.1625, 0.005]], 0.112, { plane: 'front', bevel: 0.0028, bevelSegs: 2 }), 'blackIron', { at: [0, 0, 0.073], bone: 'slide', tone: 0.8, look: LOOK.breech });
  for (let i = 0; i < 8; i++) K(plate(rect(-0.0024, -0.0026, 0.0024, 0.0026, 0.001), 0.04, { bevel: 0.001, lo: true }), 'brass', { at: [0, 0.1695, 0.034 + i * 0.0102], bone: 'slide', tone: 0.4, look: LOOK.breech });
  for (const s of [-1, 1]) K(turn([[-0.052, 0], [-0.052, 0.0038], [0.018, 0.0038], [0.018, 0]], { segs: 16, round: 0.0006 }), 'brass', { at: [s * 0.0225, 0.1585, 0], tone: 0.85, wear: 0.8 });
  // Under the slide: a dark port with two charges in it, seen only while the breech stands open.
  K(plate(rect(0.064, -0.031, 0.1275, 0.031, 0.004), 0.002, { plane: 'top', bevel: 0.0005, lo: true }), 'blackIron', { at: [0, 0.1562, 0], tone: 0.02, micro: true });
  for (const s of [-1, 1]) K(turn([[-0.026, 0], [-0.026, 0.0118], [-0.0225, 0.0118], [-0.0215, 0.0106], [0.025, 0.0106], [0.025, 0]], { segs: 16 }), 'brass', { at: [s * 0.0145, 0.1555, 0.098], bone: 'charges', tone: 0.75, micro: true });

  // Breech wheel on the right, with a screw spindle.
  K(turn([[0, 0.0178], [0.004, 0.0178], [0.006, 0.0135], [0.013, 0.0135], [0.0145, 0.0095], [0.024, 0.0095]], { segs: 32 }), 'brass', { at: [-0.0365, 0.098, 0.05], dir: [-1, 0, 0] });
  const rim = [];
  for (let i = 0; i <= 36; i++) { const a = (i / 36) * Math.PI * 2; rim.push([0, Math.sin(a) * 0.0285, Math.cos(a) * 0.0285]); }
  K(tube(rim, 0.0043, { rows: 40, segs: 9 }), 'blackIron', { at: [-0.0565, 0.098, 0.05], bone: 'wheel' });
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; K(plate([[0.006, -0.0036, 0.001], [0.027, -0.0024, 0.001], [0.027, 0.0024, 0.001], [0.006, 0.0036, 0.001]], 0.0046, { bevel: 0.0014 }), 'blackIron', { at: [-0.0565, 0.098, 0.05], rot: [a, 0, 0], bone: 'wheel' }); }
  K(turn([[-0.005, 0], [-0.005, 0.0092], [0.005, 0.0092], [0.0065, 0.0068], [0.0065, 0]], { segs: 24 }), 'brass', { at: [-0.0565, 0.098, 0.05], dir: [-1, 0, 0], bone: 'wheel' });

  // Hammers: forged spurs that stand up behind the breech, in plain sight of the shooter.
  for (const s of [-1, 1]) {
    const bone = s > 0 ? 'hammerL' : 'hammerR';
    K(plate([[-0.006, -0.009, 0.006], [0.009, -0.008, 0.006], [0.008, 0.018, 0.012], [0.016, 0.028, 0.004], [0.014, 0.037, 0.003], [0.0, 0.034, 0.006], [-0.016, 0.044, 0.004], [-0.02, 0.039, 0.003], [-0.007, 0.02, 0.012]], 0.0105, { bevel: 0.0024, bevelSegs: 2 }), 'blackIron', { at: [s * 0.018, 0.118, -0.092], bone, tone: 0.8 });
    for (let i = 0; i < 4; i++) K(plate(rect(-0.0008, -0.001, 0.0008, 0.001, 0.0003), 0.009, { bevel: 0.0004 }), 'brass', { at: [s * 0.018, 0.1555 + i * 0.0016, -0.0985 - i * 0.0026], rot: [0.6, 0, 0], bone, micro: true });
    K(turn([[-0.0075, 0], [-0.0075, 0.0062], [0.0075, 0.0062], [0.0075, 0]], { segs: 18 }), 'brass', { at: [s * 0.018, 0.118, -0.092], dir: [1, 0, 0], bone });
    K(turn([[-0.074, 0], [-0.074, 0.0052], [-0.066, 0.0052], [-0.063, 0.0085], [-0.056, 0.0085]], { segs: 20 }), 'brass', { at: [s * 0.018, 0.146, 0], tone: 0.8 });
  }
  K(plate([[-0.108, 0.098, 0.004], [-0.08, 0.098, 0.004], [-0.08, 0.124, 0.004], [-0.098, 0.124, 0.006]], 0.0056, { bevel: 0.0014 }), 'blackIron');

  // Copper saddle: corrugated plates across both bores.
  const saddle = [[-0.064, 0.092, 0.003], [-0.058, 0.092, 0.003], [-0.0575, 0.118, 0.02], [-0.0345, 0.1405, 0.02], [-0.006, 0.127, 0.01], [0.006, 0.127, 0.01], [0.0345, 0.1405, 0.02], [0.0575, 0.118, 0.02], [0.058, 0.092, 0.003], [0.064, 0.092, 0.003], [0.067, 0.122, 0.02], [0.05, 0.147, 0.012], [-0.05, 0.147, 0.012], [-0.067, 0.122, 0.02]];
  const finGeo = plate(saddle, 0.003, { plane: 'front', bevel: 0.0009, lo: true });
  for (let i = 0; i < 17; i++) K(finGeo, 'verdigrisCopper', { at: [0, 0, 0.226 + i * 0.0108], glow: (x, y, z) => hot(x, y, z) * (0.3 + 0.66 * seat(x, y)) });
  K(plate(rect(0.222, -0.045, 0.402, 0.045, 0.004), 0.004, { plane: 'top', bevel: 0.001 }), 'blackIron', { at: [0, 0.1375, 0], glow: (x, y, z) => hot(x, y, z), tone: 0.1 });
  for (const s of [-1, 1]) {
    const bone = s > 0 ? 'louvreL0' : 'louvreR0';
    // Hatch leaves meet on the centre line and hinge at the outside.
    K(plate([[0.219, s * 0.0015, 0.004], [0.405, s * 0.0015, 0.004], [0.405, s * 0.05, 0.008], [0.219, s * 0.05, 0.008]], 0.0045, { plane: 'top', bevel: 0.0015, holes: Array.from({ length: 6 }, (_, i) => slot(0.24 + i * 0.0288, s * 0.014, 0.24 + i * 0.0288, s * 0.036, 0.0052)) }), 'paintedSteel', { at: [0, 0.152, 0], bone, tone: 0.5 });
    for (let i = 0; i < 6; i++) K(plate([[-0.0068, -0.001, 0.0006], [0.0068, 0.0036, 0.0008], [0.0062, 0.0056, 0.0008], [-0.0074, 0.001, 0.0006]], 0.025, { bevel: 0.0007 }), 'paintedSteel', { at: [s * 0.025, 0.1535, 0.2405 + i * 0.0288], bone, tone: 0.5, wear: 0.45, micro: true });
    K(turn([[0.216, 0], [0.216, 0.0046], [0.262, 0.0046], [0.262, 0.0036], [0.362, 0.0036], [0.362, 0.0046], [0.408, 0.0046], [0.408, 0]], { segs: 16, round: 0.0006 }), 'brass', { at: [s * 0.053, 0.149, 0], bone });
    K(plate(rect(-0.007, -0.0035, 0.007, 0.0035, 0.0025), 0.006, { bevel: 0.0014 }), 'brass', { at: [s * 0.009, 0.156, 0.392], bone, micro: true });
  }

  // A folded steel heat shield on two stand-offs. Keep air between it and the timber.
  K(plate([[-0.065, 0.091], [-0.057, 0.076], [0.057, 0.076], [0.065, 0.091], [0.061, 0.091], [0.054, 0.081], [-0.054, 0.081], [-0.061, 0.091]],
    0.212, { plane: 'front', bevel: 0.001, lo: true }), 'blackIron', { at: [0, 0, 0.31], tone: 0.35 });
  for (const z of [0.212, 0.4]) K(plate(rect(-0.052, 0.065, 0.052, 0.078, 0.003), 0.015, { plane: 'front', bevel: 0.001, lo: true }), 'brass', { at: [0, 0, z], micro: true });

  // Timber fore-end, bellied and strapped.
  const fore = plate([[-0.052, 0.082, 0.006], [-0.061, 0.056, 0.02], [-0.044, 0.026, 0.02], [0, 0.017, 0.05], [0.044, 0.026, 0.02], [0.061, 0.056, 0.02], [0.052, 0.082, 0.006]], 0.232, { plane: 'front', bevel: 0.007, bevelSegs: 3 });
  G.warp(fore, (p) => { const t = p.z / 0.116; p.x *= 1 - 0.05 * t * t; p.y = 0.069 + (p.y - 0.082) * (0.82 - 0.05 * t * t); });
  K(fore, 'charredWood', { at: [0, 0, 0.314], tone: 0.5 });
  for (const z of [0.212, 0.4]) {
    K(plate([[-0.062, 0.095, 0.004], [-0.065, 0.055, 0.02], [-0.046, 0.0215, 0.02], [0, 0.0125, 0.05], [0.046, 0.0215, 0.02], [0.065, 0.055, 0.02], [0.062, 0.095, 0.004], [0.057, 0.095, 0.002], [0.0595, 0.055, 0.02], [0.043, 0.0275, 0.02], [0, 0.0185, 0.05], [-0.043, 0.0275, 0.02], [-0.0595, 0.055, 0.02], [-0.057, 0.095, 0.002]], 0.017, { plane: 'front', bevel: 0.0016 }), 'verdigrisCopper', { at: [0, 0, z], tone: 0.7 });
    for (const s of [-1, 1]) kit.fasten(G.hexBolt(0.0042), 'brass', [[s * 0.063, 0.082, z]], [s, 0, 0.0]);
  }
  K(turn([[0, 0.012], [0.004, 0.012], [0.006, 0.0095], [0.006, 0]], { segs: 24 }), 'brass', { at: [0, 0.0235, 0.306], dir: [0, -1, 0] });

  // Trigger group.
  K(plate([[-0.01, 0.058, 0.004], [-0.002, 0.006, 0.014], [0.03, -0.004, 0.014], [0.082, 0.004, 0.016], [0.096, 0.058, 0.004]], 0.019, { bevel: 0.0026, bevelSegs: 2, holes: [[[0.003, 0.05, 0.004], [0.008, 0.014, 0.01], [0.031, 0.0045, 0.01], [0.075, 0.0115, 0.012], [0.085, 0.05, 0.004]]] }), 'blackIron');
  for (const [z, s] of [[0.05, -1], [0.034, 1]]) K(plate([[-0.004, 0.006, 0.002], [0.006, 0.006, 0.002], [0.004, -0.012, 0.01], [0.009, -0.032, 0.003], [0.004, -0.034, 0.002], [-0.004, -0.012, 0.012]], 0.0062, { bevel: 0.0016 }), 'brass', { at: [s * 0.0038, 0.05, z], bone: 'trigger' });

  // Pistol grip and butt in charred timber with copper straps.
  const gripG = plate([[-0.036, 0.062, 0.01], [0.014, 0.056, 0.008], [0.018, 0.012, 0.02], [0.004, -0.058, 0.02], [-0.004, -0.078, 0.008], [-0.05, -0.068, 0.012], [-0.036, -0.01, 0.05]], 0.044, { bevel: 0.0135, bevelSegs: 4, rim: 0.001 });
  K(gripG, 'charredWood', { tone: 0.6, look: LOOK.grainUp });
  for (const s of [-1, 1]) {
    kit.fasten(G.slotScrew(0.0046), 'brass', [[s * 0.0222, 0.041, -0.011]], [s, 0, 0]);
  }
  K(plate([[-0.054, -0.083, 0.005], [-0.002, -0.093, 0.005], [-0.001, -0.075, 0.004], [-0.052, -0.066, 0.004]], 0.036, { bevel: 0.0035, bevelSegs: 2 }), 'brass', { tone: 0.3 });
  const butt = plate([[-0.09, 0.078, 0.008], [-0.09, 0.124, 0.01], [-0.16, 0.126, 0.05], [-0.31, 0.14, 0.012], [-0.31, 0.004, 0.012], [-0.22, 0.04, 0.05], [-0.13, 0.068, 0.04]], 0.042, { bevel: 0.0115, bevelSegs: 4, rim: 0.002, holes: [[[-0.235, 0.062, 0.012], [-0.282, 0.044, 0.01], [-0.282, 0.094, 0.01], [-0.235, 0.094, 0.012]]] });
  K(butt, 'charredWood', { tone: 0.55 });
  for (const [z, y0, y1] of [[-0.118, 0.066, 0.129], [-0.205, 0.04, 0.133]]) K(plate(rect(z - 0.008, y0, z + 0.008, y1, 0.003), 0.045, { bevel: 0.0014 }), 'verdigrisCopper', { tone: 0.65 });
  K(plate(rect(-0.319, 0.0, -0.309, 0.146, 0.004), 0.044, { bevel: 0.0024 }), 'blackIron');
  const pad = [[-0.317, -0.002, 0.004], [-0.317, 0.148, 0.004], [-0.328, 0.15, 0.005]];
  for (let i = 0; i < 6; i++) { const y = 0.139 - i * 0.0235; pad.push([-0.34 + Math.abs(i - 2.5) * 0.001, y, 0.004], [-0.34 + Math.abs(i - 2.5) * 0.001, y - 0.0175, 0.004], [-0.332, y - 0.0195, 0.0015], [-0.332, y - 0.0215, 0.0015]); }
  pad.push([-0.328, -0.004, 0.005]);
  K(plate(pad, 0.047, { bevel: 0.004, bevelSegs: 2 }), 'blackIron', { tone: 0.2 });
  // Spare charge loops: four brass-capped cartridges on the left of the butt.
  for (let i = 0; i < 4; i++) {
    const at = [0.034, 0.105 - i * 0.0004, -0.142 - i * 0.0265];
    K(turn([[-0.028, 0], [-0.028, 0.0106], [-0.025, 0.0118], [-0.02, 0.0118], [-0.019, 0.0108], [-0.004, 0.0108], [-0.003, 0.0101], [0.026, 0.0101], [0.029, 0.0075], [0.029, 0]], { segs: 16 }), 'brass', { at, dir: [0, 1, 0.12] });
    K(turn([[-0.006, 0.0104], [-0.006, 0.0128], [0.008, 0.0128], [0.008, 0.0104]], { segs: 20 }), 'blackIron', { at, dir: [0, 1, 0.12] });
  }

  // Coolant hose from the saddle to the breech, right side low.
  K(tube([[-0.06, 0.086, 0.2], [-0.066, 0.074, 0.18], [-0.056, 0.058, 0.15], [-0.044, 0.056, 0.12], [-0.04, 0.062, 0.1]], G.ribbed(0.0058, 0.0058, 0.15), { rows: 96, segs: 9 }), 'blackIron', { tone: 0.15 });
  K(G.fitting(0.0058), 'brass', { at: [-0.0585, 0.0885, 0.208], dir: [0, -0.5, -1] });
  K(G.fitting(0.0058), 'brass', { at: [-0.036, 0.064, 0.094], dir: [-0.3, -0.2, 1] });

  kit.node('muzzle', [0, BORE, 0.585]);
  kit.node('muzzleL', [GAP, BORE, 0.585]);
  kit.node('muzzleR', [-GAP, BORE, 0.585]);
  kit.node('grip', [0, 0, 0]);
  kit.node('support', [0, 0.052, 0.306], { up: [0, -1, 0], data: { radius: 0.036, kind: 'handguard' } });
  kit.node('butt', [0, 0.073, -0.34]);
  kit.node('cheek', [0, 0.133, -0.24]);
  kit.ventBar([0.083, 0.128, 0.31], [0.94, 0.34, 0], 0.018);
  kit.node('eject', [0, 0.176, 0.098]);
  kit.node('sight', [0, 0.17, -0.02]);
  kit.node('vent', [0, 0.155, 0.31]);
}
