/**
 * Tidebreaker: a yard rivet driver cut down into a carbine.
 *
 * How it works: recoil squeezes a stack of disc springs in the open stock, and their push drives the hammer forward again.
 * The brass drum on the left indexes one rivet per shot into the breech. The barrel sheds heat through a copper fin
 * stack under a steel shroud, whose louvres open to vent, and a quadrant gauge at the back shows how hot it is. Below,
 * a hydraulic ram on two guide pillars drives a squat press head with a blunt wedge nose, the yard's tool for parting seized
 * hull plates.
 */
import * as G from '../geo.js';
import { LOOK, MARK } from '../finish.js';
import { shoe, toggle } from '../tooling.js';

const BORE = 0.118, RAM = 0.036;

export function tidebreaker(kit) {
  const { rect, circle, slot, ngon, plate, turn, tube } = G;
  const K = (...a) => kit.add(...a);

  kit.bone('hammer', [0, BORE, 0.06]);
  if (!kit.lod) kit.bone('pawl', [-0.045, 0.167, 0.134], 'hammer');
  kit.bone('drum', [0.062, 0.082, 0.115]);
  kit.bone('trigger', [0, 0.058, 0.048]);
  kit.bone('needle', [-0.012, 0.174, -0.06]);
  kit.bone('wedge', [0, RAM, 0.47]);
  // Squeezed towards their origins as the gun is thrown back: the disc stack, and the butt plate on its two coil springs.
  kit.bone('recoilSpring', [0, 0.106, -0.304]);
  kit.bone('buttPlate', [0, 0.08, -0.375]);
  kit.bone('buttSpring', [0, 0.07, -0.343]);
  for (let i = 0; i < 4; i++) {
    kit.bone(`louvreL${i}`, [0.036, 0.142, 0.262 + i * 0.062]);
    kit.bone(`louvreR${i}`, [-0.036, 0.142, 0.262 + i * 0.062]);
  }

  // Where it gets rubbed: butt, grip heel, window, cocking lug, muzzle, sight, shroud corners and the press head.
  kit.contact([0, 0.08, -0.38], 0.07);
  kit.contact([0, -0.075, -0.025], 0.03);
  kit.contact([-0.035, 0.12, 0.09], 0.034, 0.9);
  kit.contact([-0.032, 0.082, 0.006], 0.024, 0.78);
  kit.contact([0, BORE, 0.69], 0.045);
  kit.contact([0, 0.225, 0.02], 0.024, 0.8);
  kit.contact([0, 0.155, 0.51], 0.04, 0.8);
  kit.contact([-0.03, 0.075, -0.08], 0.035, 0.7);
  kit.contact([0, RAM, 0.54], 0.035, 0.9);
  kit.contact([0.085, 0.082, 0.115], 0.05, 0.6);

  receiver();
  feed();
  barrel();
  ram();
  grip();
  stock();
  sight();
  plumbing();

  kit.node('muzzle', [0, BORE, 0.705]);
  kit.node('grip', [0, 0, 0]);
  kit.node('support', [0, RAM, 0.315], { up: [0, -1, 0], data: { radius: 0.0284, kind: 'bar' } });
  kit.node('butt', [0, 0.08, -0.402]);
  kit.node('cheek', [0, 0.161, -0.245]);
  kit.ventBar([0.03, 0.184, 0.36], [0, 1, 0], 0.0215);
  kit.node('eject', [-0.046, 0.128, 0.09]);
  kit.node('sight', [0, 0.214, 0.02]);
  kit.node('vent', [0, 0.16, 0.35]);

  function receiver() {
    // Forged core.
    K(plate([[-0.112, 0.07, 0.006], [-0.03, 0.054, 0.006], [0.085, 0.054, 0.004], [0.1, 0.07, 0.004], [0.208, 0.07, 0.004], [0.208, 0.152, 0.006],
      [0.19, 0.162, 0.004], [-0.085, 0.162, 0.01], [-0.112, 0.14, 0.008]], 0.05, { bevel: 0.0026, holes: [rect(0.052, 0.104, 0.128, 0.14, 0.004)] }), 'blackIron');
    // Bolted side plates, with a window on the right where the hammer shows and collars leave.
    const side = [[-0.1, 0.078, 0.007], [-0.03, 0.064, 0.005], [0.076, 0.064, 0.005], [0.094, 0.08, 0.005], [0.196, 0.08, 0.006], [0.196, 0.146, 0.009], [0.176, 0.154, 0.004], [-0.074, 0.154, 0.012], [-0.1, 0.13, 0.008]];
    K(plate(side, 0.0055, { bevel: 0.0014, holes: [rect(0.046, 0.1, 0.134, 0.143, 0.005), slot(-0.074, 0.093, -0.045, 0.0875, 0.0038)], mark: { cell: MARK.serialT, a: -0.03, b: 0.122, w: 0.062, h: 0.062, side: 1 } }), 'paintedSteel', { at: [-0.0277, 0, 0], tone: 0.55 });
    K(plate(side, 0.0055, { bevel: 0.0014, holes: [slot(-0.074, 0.093, -0.045, 0.0875, 0.0038)], mark: { cell: MARK.crest, a: -0.036, b: 0.119, w: 0.062, h: 0.062, side: 0 } }), 'paintedSteel', { at: [0.0277, 0, 0], tone: 0.55 });
    const bolts = [[-0.086, 0.092], [-0.078, 0.14], [0.026, 0.144], [0.03, 0.076], [0.184, 0.134], [0.184, 0.092]];
    kit.fasten(G.socketBolt(0.0048), 'blackIron', bolts.map(([z, y]) => [-0.0305, y, z]), [-1, 0, 0]);
    kit.fasten(G.socketBolt(0.0048), 'blackIron', bolts.map(([z, y]) => [0.0305, y, z]), [1, 0, 0]);

    // Raised frame around the ejection window, a deflector and the window's dark back wall.
    K(plate(rect(0.042, 0.096, 0.138, 0.147, 0.007), 0.004, { holes: [rect(0.049, 0.103, 0.131, 0.14, 0.004)], bevel: 0.0012 }), 'blackIron', { at: [-0.0322, 0, 0] });
    K(plate([[0.128, 0.1], [0.14, 0.1], [0.153, 0.142, 0.004], [0.134, 0.142]], 0.009, { bevel: 0.0016 }), 'blackIron', { at: [-0.0355, 0, 0] });
    K(plate(rect(0.048, 0.1, 0.132, 0.143, 0.003), 0.003), 'blackIron', { at: [0.018, 0, 0], tone: 0.1 });

    // Reciprocating hammer: brass head, sprung guide rods, and a cocking lug through the window.
    K(turn([[-0.05, 0], [-0.05, 0.012], [-0.012, 0.012], [-0.012, 0.0165], [-0.004, 0.0165], [-0.004, 0.0145], [0.004, 0.0145], [0.004, 0.0165], [0.026, 0.0165], [0.031, 0.011], [0.031, 0]], { segs: 24 }), 'brass', { at: [0, BORE, 0.085], bone: 'hammer' });
    K(plate(rect(-0.01, -0.006, 0.01, 0.006, 0.0025), 0.022, { bevel: 0.0016 }), 'blackIron', { at: [-0.026, BORE + 0.001, 0.106], bone: 'hammer' });
    // A thumb spur stands clear of the slot so its stroke reads over the shoulder.
    K(plate([[-0.009, -0.008], [0.009, -0.008], [0.008, 0.019], [0.003, 0.027], [-0.013, 0.027], [-0.013, 0.017]],
      0.014, { bevel: 0.002 }), 'brass', { at: [-0.043, BORE, 0.106], bone: 'hammer', wear: 0.8 });
    for (let i = 0; i < 3; i++) K(plate(rect(-0.001, -0.007, 0.001, 0.007, 0.0004), 0.0015, { bevel: 0.0004 }), 'blackIron', { at: [-0.0502, BORE + 0.016, 0.098 + i * 0.005], bone: 'hammer', micro: true });
    // The polished shoe and its two brass witness bands travel with the lug above the deflector.
    const slide = { at: [-0.045, 0, 0], bone: 'hammer', look: LOOK.slide };
    K(kit.lod ? plate([[0.073, 0.144], [0.139, 0.144], [0.148, 0.154], [0.139, 0.16], [0.08, 0.16], [0.073, 0.154]],
      0.021, { bevel: 0.002, lo: true }) : G.tooling(shoe), 'blackIron', slide);
    for (const z of [0.083, 0.0935]) K(plate(rect(z, 0.143, z + 0.0048, 0.1621, 0.001), 0.0224,
      { bevel: 0.001, lo: true }), 'brass', { at: slide.at, bone: 'hammer', wear: 0.92 });
    if (!kit.lod) {
      // The bronze pawl kicks up as the slide comes back. Its heel returns
      // to the stop with the new collar. Two ears on the shoe take the pivot.
      K(G.tooling(toggle), 'brass', { at: slide.at, bone: 'pawl', look: LOOK.pawl });
      for (const s of [-1, 1]) {
        K(plate([[0.123, 0.159], [0.142, 0.156], [0.14, 0.169], [0.137, 0.173], [0.13, 0.173], [0.126, 0.168]],
          0.0032, { bevel: 0.0011 }), 'blackIron', { at: [-0.045 + s * 0.0096, 0, 0], bone: 'hammer', wear: 0.83 });
      }
      K(turn([[-0.0116, 0.0037], [0.0116, 0.0037]], { segs: 18 }), 'blackIron',
        { at: [-0.045, 0.167, 0.134], dir: [1, 0, 0], bone: 'hammer' });
      kit.fasten(G.slotScrew(0.0042), 'brass', [[-0.0566, 0.167, 0.134]], [-1, 0, 0], { bone: 'hammer', spin: 0.65 });
      K(plate([[0.063, 0.163], [0.072, 0.16], [0.084, 0.16], [0.082, 0.164], [0.063, 0.167]], 0.012,
        { bevel: 0.0012 }), 'blackIron', { at: slide.at, bone: 'hammer', tone: 0.1 });
      // Dark ground behind the pawl, also the stationary witness for its travel.
      K(plate([[-0.008, 0.152], [0.156, 0.146], [0.17, 0.16], [0.15, 0.17], [0.011, 0.17]],
        0.009, { bevel: 0.002 }), 'blackIron', { at: [-0.028, 0, 0], tone: 0.12 });
      K(turn([[0.009, 0], [0.009, 0.0038], [0.159, 0.0038], [0.159, 0]], { segs: 12 }), 'brass',
        { at: [-0.03, 0.165, 0], tone: 0.92, wear: 0.47 });
    }
    for (const y of [-0.013, 0.013]) {
      K(turn([[0.04, 0], [0.04, 0.003], [0.14, 0.003], [0.14, 0]], { segs: 12, round: 0.0004 }), 'blackIron', { at: [-0.0125, BORE + y, 0] });
      K(G.spring(0.0046, 0.001, 0.036, 6, 5), 'brass', { at: [-0.0125, BORE + y, 0.112], micro: true });
    }

    // Top cover: ribbed heat guard with a carrying channel for the pressure line. Its ribs and the trunnion draw heat back from
    // the breech, and they face the shooter, who reads the gun's heat from them.
    const drawn = (x, y, z) => 0.16 + 0.79 * Math.max(0, Math.min(1, (z - 0.05) / 0.14));
    K(plate([[-0.03, 0.158, 0.002], [0.2, 0.158, 0.002], [0.2, 0.17, 0.004], [0.188, 0.175, 0.004], [-0.014, 0.175, 0.004], [-0.03, 0.166, 0.004]], 0.036, { bevel: 0.002 }), 'blackIron');
    const slots = Array.from({ length: 11 }, (_, i) => rect(0.051 + i * 0.0125, -0.0125, 0.059 + i * 0.0125, 0.0125, 0.0015));
    K(plate(rect(0.047, -0.017, 0.188, 0.017, 0.003), 0.004, { plane: 'top', holes: slots, bevel: 0.0008, lo: true }), 'blackIron',
      { at: [0, 0.1765, 0], micro: true, glow: (x, y, z) => drawn(x, y, z) * 0.35 });
    const rib = plate(rect(-0.0024, -0.003, 0.0024, 0.003, 0.001), 0.021, { bevel: 0.0009 });
    for (let i = 0; i < slots.length; i++) K(rib, 'verdigrisCopper', { at: [0, 0.177, 0.055 + i * 0.0125], micro: true,
      glow: (x, y, z) => drawn(x, y, z) * (0.94 + 0.06 * Math.sin(i * 2.2)), look: LOOK.rail });
    // Trunnion.
    K(plate([[0.196, 0.066, 0.004], [0.232, 0.076, 0.004], [0.232, 0.158, 0.006], [0.196, 0.165, 0.005]], 0.064, { bevel: 0.0035 }), 'blackIron', { glow: (x, y) => 0.21 + 0.46 * Math.max(0, Math.min(1, (y - 0.08) / 0.07)) });
    kit.fasten(G.hexBolt(0.0052), 'brass', [[-0.032, 0.088, 0.214], [-0.032, 0.146, 0.214]], [-1, 0, 0]);
    kit.fasten(G.hexBolt(0.0052), 'brass', [[0.032, 0.088, 0.214], [0.032, 0.146, 0.214]], [1, 0, 0]);
    // Weld where the trunnion meets the core.
    K(tube([[-0.026, 0.074, 0.197], [-0.0262, 0.11, 0.197], [-0.0262, 0.152, 0.197]], G.bead(0.0021), { rows: 24, segs: 4 }), 'blackIron', { both: true, micro: true });

    // Pressure selector, left side.
    K(turn([[0, 0.01], [0.004, 0.01], [0.0045, 0.0075], [0.007, 0.0072], [0.007, 0]], { segs: 22 }), 'brass', { at: [-0.03, 0.083, 0.004], dir: [-1, 0, 0], wear: 1.07 });
    K(plate([[-0.004, -0.0032, 0.002], [0.024, -0.002, 0.0018], [0.024, 0.002, 0.0018], [-0.004, 0.0032, 0.002]], 0.0034, { bevel: 0.001 }), 'brass', { at: [-0.0385, 0.083, 0.006], rot: [0.5, 0, 0] });

    // Trigger group.
    K(plate([[-0.012, 0.06, 0.004], [-0.004, 0.012, 0.012], [0.026, 0.004, 0.012], [0.074, 0.01, 0.014], [0.084, 0.06, 0.004]], 0.015, {
      bevel: 0.0022, holes: [[[0.0, 0.053, 0.004], [0.005, 0.019, 0.009], [0.028, 0.0115, 0.01], [0.068, 0.0165, 0.01], [0.0745, 0.053, 0.004]]],
    }), 'blackIron');
    K(plate([[-0.004, 0.006, 0.002], [0.007, 0.006, 0.002], [0.005, -0.012, 0.01], [0.009, -0.03, 0.003], [0.004, -0.032, 0.002], [-0.003, -0.012, 0.012]], 0.0085, { bevel: 0.0018 }), 'brass', { at: [0, 0.058, 0.044], bone: 'trigger' });
    kit.fasten(G.slotScrew(0.0042), 'blackIron', [[-0.0255, 0.061, 0.046]], [-1, 0, 0]);
  }

  function feed() {
    // Drum housing on the left, axis across the gun, with radial windows onto the rivets.
    const X = 0.062, at = [X, 0.082, 0.115];
    const windows = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, w = 0.2, p = [];
      for (const [r, s] of [[0.032, -1], [0.05, -0.75], [0.05, 0.75], [0.032, 1]]) p.push([Math.cos(a + s * w) * r, Math.sin(a + s * w) * r, 0.003]);
      windows.push(p);
    }
    K(plate(circle(0, 0, 0.06, 36), 0.004, { holes: [...windows, circle(0, 0, 0.012, 16)], bevel: 0.0013, lo: true }), 'brass', { at: [at[0] + 0.022, at[1], at[2]], tone: 0.4 });
    K(turn([[-0.024, 0.02], [-0.024, 0.0595], [-0.0205, 0.0625], [-0.017, 0.0595], [0.017, 0.0595], [0.0205, 0.0625], [0.024, 0.0615], [0.024, 0.056]], { segs: 32, round: 0.0014 }), 'brass', { at, dir: [1, 0, 0], tone: 0.42 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      K(plate(rect(-0.002, -0.0013, 0.002, 0.0013, 0.0006), 0.03, { bevel: 0.0008 }), 'brass', { at: [X, at[1] + Math.sin(a) * 0.0605, at[2] + Math.cos(a) * 0.0605], rot: [Math.PI / 2 - a, 0, 0], micro: true });
    }
    // Rotating rivet ring and its star wheel.
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2, y = at[1] + Math.sin(a) * 0.0425, z = at[2] + Math.cos(a) * 0.0425;
      K(G.rivet(0.0058), 'blackIron', { at: [X + 0.0135, y, z], dir: [1, 0, 0], bone: 'drum' });
    }
    K(plate(circle(0, 0, 0.055, 40), 0.003, { bevel: 0.0006 }), 'blackIron', { at: [X + 0.011, at[1], at[2]], bone: 'drum', tone: 0.15 });
    const star = [];
    for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; star.push([Math.cos(a) * (i & 1 ? 0.021 : 0.03), Math.sin(a) * (i & 1 ? 0.021 : 0.03), 0.002]); }
    K(plate(star, 0.004, { bevel: 0.001 }), 'brass', { at: [X + 0.0165, at[1], at[2]], bone: 'drum' });
    // Hub nut with a winding key.
    K(turn([[0, 0.0155], [0.005, 0.0155], [0.007, 0.012], [0.012, 0.0115], [0.0135, 0.009], [0.0135, 0]], { segs: 28 }), 'blackIron', { at: [X + 0.0235, at[1], at[2]], dir: [1, 0, 0] });
    K(plate([[-0.018, -0.0035, 0.003], [0.018, -0.0035, 0.003], [0.018, 0.0035, 0.003], [-0.018, 0.0035, 0.003]], 0.006, { bevel: 0.0018 }), 'blackIron', { at: [X + 0.04, at[1], at[2]], rot: [0.6, 0, 0] });
    kit.fasten(G.rivet(0.0036), 'blackIron', Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) / 8) * Math.PI * 2; return [X + 0.0238, at[1] + Math.sin(a) * 0.053, at[2] + Math.cos(a) * 0.053]; }), [1, 0, 0]);
    // Throat into the breech, and the catch that releases the drum.
    K(plate([[0.07, 0.078, 0.004], [0.162, 0.078, 0.004], [0.156, 0.132, 0.006], [0.074, 0.132, 0.006]], 0.014, { bevel: 0.0022 }), 'blackIron', { at: [0.034, 0, 0] });
    K(plate([[0.05, 0.142, 0.003], [0.108, 0.146, 0.003], [0.108, 0.152, 0.002], [0.05, 0.151, 0.002]], 0.012, { bevel: 0.0014 }), 'brass', { at: [0.043, 0, 0.012] });
  }

  function barrel() {
    // Heat enters at the breech and is spent by the time it reaches the muzzle.
    const hot = (x, y, z) => Math.max(0.03, Math.min(1, 1.06 - (z - 0.2) / 0.42));
    // Hollow barrel with a stepped breech. The fins are solid across it, since the bore hides their middles.
    K(turn([[0.2, 0.026], [0.246, 0.026], [0.25, 0.021], [0.52, 0.0185], [0.525, 0.0215], [0.545, 0.0215], [0.55, 0.018], [0.64, 0.018]], { segs: 16 }), 'blackIron', { at: [0, BORE, 0], glow: (x, y, z) => hot(x, y, z) * 0.85 });
    // Copper fin stack. The profile is flattened under the sight line.
    const fin = [[-0.03, -0.024, 0.006], [0.03, -0.024, 0.006], [0.033, 0.012, 0.008], [0.02, 0.031, 0.008], [-0.02, 0.031, 0.008], [-0.033, 0.012, 0.008]];
    const finGeo = plate(fin, 0.0026, { plane: 'front', bevel: 0.0008, lo: true });
    for (let i = 0; i < 16; i++) K(finGeo, 'verdigrisCopper', { at: [0, BORE, 0.252 + i * 0.0168], glow: (x, y, z) => hot(x, y, z) * (0.95 - 0.4 * Math.min(1, Math.hypot(x, y - BORE) / 0.034)) });
    // Tie rods that clamp the stack.
    for (const x of [-0.0225, 0.0225]) {
      K(turn([[0.236, 0], [0.236, 0.0042], [0.524, 0.0042], [0.524, 0]], { segs: 8, round: 0.0006 }), 'blackIron', { at: [x, BORE - 0.008, 0] });
      K(G.hexBolt(0.0052), 'blackIron', { at: [x, BORE - 0.008, 0.527], dir: [0, 0, 1], micro: true });
    }
    // Glowing throat seen through open louvres.
    K(plate([[0.25, 0.108], [0.5, 0.108], [0.5, 0.144], [0.25, 0.144]], 0.05, { bevel: 0.002 }), 'blackIron', { scale: [0.94, 1, 1], glow: (x, y, z) => hot(x, y, z) * 0.9, tone: 0.05 });

    // Shroud: folded steel frame carrying four louvres a side.
    const frame = [[0.222, 0.098, 0.004], [0.5, 0.098, 0.004], [0.522, 0.112, 0.006], [0.522, 0.146, 0.006], [0.506, 0.158, 0.006], [0.222, 0.158, 0.004]];
    const windows = [];
    for (let i = 0; i < 4; i++) windows.push([[0.236 + i * 0.062, 0.11, 0.004], [0.288 + i * 0.062, 0.11, 0.004], [0.288 + i * 0.062, 0.146, 0.004], [0.236 + i * 0.062, 0.146, 0.004]]);
    for (const s of [-1, 1]) {
      K(plate(frame, 0.0045, { holes: windows, bevel: 0.0014, segs: 1 }), 'paintedSteel', { at: [s * 0.0385, 0, 0], tone: 0.62 });
      for (let i = 0; i < 4; i++) {
        const bone = `louvre${s > 0 ? 'L' : 'R'}${i}`, z = 0.262 + i * 0.062;
        // Each louvre is a dished blade hinged along its top edge.
        K(plate([[-0.0245, -0.032, 0.005], [0.0245, -0.032, 0.005], [0.0245, 0.003, 0.002], [-0.0245, 0.003, 0.002]], 0.0028, { bevel: 0.0011 }), 'paintedSteel', { at: [s * 0.0405, 0.142, z], bone, tone: 0.75 });
        for (let k = 0; k < 2; k++) K(plate(slot(-0.017, 0, 0.017, 0, 0.0022, 2), 0.0024, { bevel: 0.001, lo: true }), 'paintedSteel', { at: [s * 0.0421, 0.121 + k * 0.0095, z], bone, tone: 0.75, micro: true });
        K(turn([[-0.026, 0], [-0.026, 0.0034], [0.026, 0.0034], [0.026, 0]], { segs: 8, round: 0.0007 }), 'brass', { at: [s * 0.0405, 0.1445, z], bone, glow: (x, y, z) => 0.85 * hot(x, y, z) });
      }
      kit.fasten(G.rivet(0.0036), 'blackIron', [0.2295, 0.2935, 0.3555, 0.4175].map((z) => [s * 0.0407, 0.1035, z]).concat([[s * 0.0407, 0.128, 0.505]]), [s, 0, 0]);
      // Belly pan flange.
      K(plate([[0.232, 0.079, 0.004], [0.51, 0.079, 0.004], [0.52, 0.1, 0.004], [0.226, 0.1, 0.004]], 0.0036, { bevel: 0.0012, lo: true, holes: Array.from({ length: 6 }, (_, i) => slot(0.26 + i * 0.043, 0.0885, 0.282 + i * 0.043, 0.0885, 0.0032, 2)) }), 'blackIron', { at: [s * 0.0345, 0, 0] });
    }
    K(plate(rect(-0.036, 0.23, 0.036, 0.512, 0.004).map(([x, z, r]) => [z, x, r]), 0.005, { plane: 'top', bevel: 0.0016 }), 'blackIron', { at: [0, 0.0795, 0] });
    // Spine: raised strip with vent slots, stencilled.
    K(plate(rect(0.224, -0.026, 0.51, 0.026, 0.008), 0.0045, { plane: 'top', bevel: 0.0016, holes: Array.from({ length: 7 }, (_, i) => slot(0.253 + i * 0.038, -0.013, 0.253 + i * 0.038, 0.013, 0.007, 3)) }), 'paintedSteel', { at: [0, 0.1595, 0], tone: 0.6, glow: (x, y, z) => 0.62 * hot(x, y, z) });
    // Hot core just under the slots: from behind they are seen at a low angle, where anything deeper would be hidden by their edges.
    K(plate(rect(0.24, -0.0215, 0.494, 0.0215, 0.001), 0.006, { plane: 'top', bevel: 0.0006, lo: true }), 'verdigrisCopper', { at: [0, 0.1575, 0], look: LOOK.rail, glow: (x, y, z) => Math.min(0.9, 0.4 + 0.54 * hot(x, y, z)) });
    kit.fasten(G.slotScrew(0.0034), 'brass', [[-0.02, 0.1617, 0.234], [0.02, 0.1617, 0.234], [-0.02, 0.1617, 0.501], [0.02, 0.1617, 0.501]], [0, 1, 0]);

    // Muzzle: a rivet-setting anvil. Hex collar, thrust ports between three rings, and a plain rounded nose.
    K(plate(ngon(0, 0, 0.031, 6, Math.PI / 6, 0.003), 0.024, { plane: 'front', holes: [circle(0, 0, 0.0175, 16)], bevel: 0.0026 }), 'brass', { at: [0, BORE, 0.566], tone: 0.35 });
    const body = [];
    for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, r = 0.0275 - 0.0032 * Math.max(0, Math.cos(a * 4) - 0.55) * 2.2; body.push([Math.cos(a) * r, Math.sin(a) * r]); }
    body.smooth = true;
    for (const [z, d] of [[0.5905, 0.019], [0.6205, 0.013], [0.6455, 0.013]]) K(plate(body, d, { plane: 'front', holes: [circle(0, 0, 0.0125, 14)], bevel: 0.0022, lo: true }), 'blackIron', { at: [0, BORE, z], glow: 0.05 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      K(plate(rect(0.58, -0.0045, 0.69, 0.0045, 0.0015), 0.0075, { bevel: 0.0015 }), 'blackIron', { at: [Math.cos(a) * 0.0225, BORE + Math.sin(a) * 0.0225, 0], rot: [0, 0, a], glow: 0.05 });
    }
    K(turn([[0.658, 0.0125], [0.658, 0.026], [0.662, 0.0288], [0.684, 0.0288, 0.004], [0.697, 0.0225, 0.006], [0.7, 0.0165, 0.003], [0.7, 0.0115], [0.692, 0.0085], [0.58, 0.0085], [0.58, 0]], { segs: 28 }), 'blackIron', { at: [0, BORE, 0], glow: (x, y, z) => (Math.hypot(x, y - BORE) < 0.013 ? 0.45 : 0.03) });
  }

  function ram() {
    // Double-acting cylinder slung under the barrel; the support hand holds its ribbed sleeve.
    K(turn([[0.12, 0], [0.12, 0.022], [0.126, 0.027], [0.15, 0.027], [0.153, 0.0225], [0.226, 0.0225], [0.23, 0.0265], [0.242, 0.0265], [0.246, 0.0225]], { segs: 26 }), 'blackIron', { at: [0, RAM, 0] });
    K(turn([[0.384, 0.0225], [0.388, 0.0285], [0.398, 0.0305], [0.426, 0.0305], [0.434, 0.0275], [0.446, 0.0265], [0.45, 0.0165], [0.45, 0.012]], { segs: 26 }), 'blackIron', { at: [0, RAM, 0] });
    const sleeve = [];
    for (let i = 0; i < 7; i++) { const z = 0.25 + i * 0.019; sleeve.push([z, 0.0252, 0], [z + 0.0016, 0.0284, 0.001], [z + 0.0142, 0.0284, 0.001], [z + 0.0158, 0.0252, 0]); }
    K(turn([[0.246, 0.022], ...sleeve, [0.386, 0.0252], [0.386, 0.022]], { segs: 20, fade: false }), 'rubber', { at: [0, RAM, 0] });
    // Hanger clamps to the belly pan.
    for (const z of [0.236, 0.412]) {
      const r = z > 0.3 ? 0.0325 : 0.029;
      K(plate([[-0.036, 0.046, 0.003], [-r, 0.012, 0.01], [-r, -0.018, 0.016], [-0.016, -r - 0.002, 0.014], [0.016, -r - 0.002, 0.014], [r, -0.018, 0.016], [r, 0.012, 0.01], [0.036, 0.046, 0.003]], 0.013, { plane: 'front', holes: [circle(0, 0, r - 0.0045, 12)], bevel: 0.0022 }), 'paintedSteel', { at: [0, RAM, z], tone: 0.3 });
      kit.fasten(G.hexBolt(0.0045), 'brass', [[-0.034, RAM + 0.032, z]], [-1, 0, 0.0]);
      kit.fasten(G.hexBolt(0.0045), 'brass', [[0.034, RAM + 0.032, z]], [1, 0, 0]);
    }
    // Moving part: three polished rods through a gland plate, driving a squat press head. It rests behind the muzzle.
    const on = { bone: 'wedge' };
    K(plate([[-0.0345, -0.014, 0.008], [0.0345, -0.014, 0.008], [0.0345, 0.018, 0.008], [-0.0345, 0.018, 0.008]], 0.012, { plane: 'front', bevel: 0.0024 }), 'blackIron', { at: [0, RAM, 0.451], tone: 0.6 });
    for (const [x, y, r] of [[0, 0, 0.0098], [-0.0242, 0.002, 0.0058], [0.0242, 0.002, 0.0058]]) {
      K(turn([[0.268, r], [0.488, r]], { segs: 24 }), 'brass', { at: [x, RAM + y, 0], wear: 0.6, tone: 0.95, ...on });
      K(turn([[0.4565, r + 0.001], [0.4575, r + 0.0042], [0.4625, r + 0.0036], [0.4635, r + 0.0006]], { segs: 16 }), 'rubber', { at: [x, RAM + y, 0] });
    }
    // Crosshead, then a broad blunt nose: a splitter that is driven into a seam and parts it, not an edge that cuts.
    K(plate([[-0.0385, -0.016, 0.007], [-0.03, -0.024, 0.006], [0.03, -0.024, 0.006], [0.0385, -0.016, 0.007], [0.0385, 0.014, 0.007], [0.03, 0.022, 0.006], [-0.03, 0.022, 0.006], [-0.0385, 0.014, 0.007]], 0.022, { plane: 'front', bevel: 0.0032 }), 'blackIron', { at: [0, RAM, 0.494], tone: 0.75, ...on });
    const nose = plate([[0.503, -0.0195, 0.003], [0.522, -0.0195, 0.008], [0.543, -0.0075, 0.007], [0.543, 0.0055, 0.007], [0.522, 0.0175, 0.008], [0.503, 0.0175, 0.003]], 0.062, { bevel: 0.0055, bevelSegs: 2 });
    K(nose, 'blackIron', { at: [0, RAM, 0], tone: 0.95, ...on });
    kit.fasten(G.hexBolt(0.0046), 'brass', [[-0.0242, RAM + 0.002, 0.5045], [0.0242, RAM + 0.002, 0.5045]], [0, 0, 1], on);
    for (const s of [-1, 1]) kit.fasten(G.socketBolt(0.004), 'blackIron', [[s * 0.0385, RAM - 0.008, 0.494], [s * 0.0385, RAM + 0.006, 0.494]], [s, 0, 0], on);
  }

  function grip() {
    // Raked grip: iron frame, rubber scales with moulded ribs, brass heel.
    const shape = [[-0.03, 0.062, 0.006], [0.018, 0.062, 0.005], [0.017, 0.03, 0.012], [0.02, 0.006, 0.014], [0.006, -0.05, 0.016], [0.001, -0.072, 0.006], [-0.047, -0.064, 0.007], [-0.04, -0.03, 0.03], [-0.032, 0.012, 0.03], [-0.041, 0.04, 0.008]];
    K(plate(shape, 0.022, { bevel: 0.003 }), 'blackIron');
    const scale = [[-0.029, 0.05, 0.006], [0.012, 0.05, 0.005], [0.0125, 0.03, 0.012], [0.0145, 0.006, 0.014], [0.0015, -0.05, 0.016], [-0.002, -0.065, 0.005], [-0.043, -0.058, 0.006], [-0.036, -0.03, 0.03], [-0.028, 0.012, 0.03]];
    for (const s of [-1, 1]) {
      const g = plate(scale, 0.011, { bevel: 0.0055, rim: 0.002 });
      K(g, 'rubber', { at: [s * 0.0145, 0, 0], tone: 0.4 });
      for (let i = 0; i < 7; i++) {
        const y = 0.025 - i * 0.0115, z = -0.0077 - i * 0.0027;
        K(plate(slot(-0.0125, 0.0018, 0.0125, -0.0018, 0.002, 2), 0.003, { bevel: 0.0011, lo: true }), 'rubber', { at: [s * 0.0203, y, z], tone: 0.3, micro: true });
      }
      kit.fasten(G.slotScrew(0.0042), 'brass', [[s * 0.0198, 0.038, -0.009]], [s, 0, 0]);
    }
    K(plate([[-0.05, -0.078, 0.004], [0.004, -0.087, 0.004], [0.004, -0.07, 0.003], [-0.048, -0.061, 0.003]], 0.034, { bevel: 0.003, bevelSegs: 2 }), 'brass', { tone: 0.3 });
    K(turn([[-0.0022, 0.0085], [0.0022, 0.0085]], { segs: 20 }), 'blackIron', { at: [0, -0.088, -0.024], dir: [0, -1, 0.16] });
  }

  function stock() {
    // Open steel frame with the recoil spring on show: a rod strung with paired disc springs, brass against iron.
    const frame = [[-0.1, 0.066, 0.004], [-0.1, 0.152, 0.004], [-0.15, 0.147, 0.03], [-0.343, 0.154, 0.006], [-0.343, 0.004, 0.006], [-0.322, 0.004, 0.006], [-0.24, 0.058, 0.03], [-0.16, 0.064, 0.02]];
    K(plate(frame, 0.032, {
      bevel: 0.0032, holes: [[[-0.314, 0.0815, 0.007], [-0.138, 0.0815, 0.007], [-0.138, 0.1275, 0.007], [-0.314, 0.1325, 0.007]], [[-0.329, 0.03, 0.004], [-0.27, 0.066, 0.005], [-0.329, 0.0675, 0.004]]],
    }), 'paintedSteel', { tone: 0.5 });
    K(plate(rect(-0.121, 0.06, -0.101, 0.158, 0.005), 0.048, { bevel: 0.0026 }), 'blackIron', { tone: 0.6 });
    K(turn([[-0.32, 0.0062], [-0.13, 0.0062]], { segs: 14 }), 'brass', { at: [0, 0.106, 0], tone: 0.8 });
    // Each disc is a shallow cone; neighbours face opposite ways, as they are stacked in a real buffer.
    const disc = turn([[-0.0034, 0.0075], [0.0012, 0.0186], [0.0036, 0.0186], [0.0008, 0.0075]], { segs: 24, round: 0, fade: false });
    for (let i = 0; i < 13; i++) K(disc, i % 4 < 2 ? 'blackIron' : 'brass', { at: [0, 0.106, -0.153 - i * 0.0121], dir: [0, 0, i % 2 ? 1 : -1], tone: 0.45 + (i % 3) * 0.1, bone: 'recoilSpring', squeezed: true });
    for (const z of [-0.1425, -0.3085]) K(turn([[z - 0.0045, 0], [z - 0.0045, 0.0192], [z + 0.0045, 0.0192], [z + 0.0045, 0]], { segs: 18 }), 'blackIron', { at: [0, 0.106, 0], bone: z > -0.2 ? 'recoilSpring' : 'body' });
    // Cheek rest strapped along the top edge.
    K(plate([[-0.325, 0.1495, 0.003], [-0.165, 0.144, 0.003], [-0.172, 0.158, 0.007], [-0.318, 0.1635, 0.007]], 0.036, { bevel: 0.006, bevelSegs: 3, rim: 0.001 }), 'rubber', { tone: 0.6 });
    // Sprung butt plate with a moulded pad.
    for (const y of [0.03, 0.112]) {
      K(turn([[-0.374, 0.006], [-0.335, 0.006]], { segs: 14 }), 'brass', { at: [0, y, 0], bone: 'buttPlate', squeezed: true });
      K(G.spring(0.0095, 0.0016, 0.022, 4, 7), 'blackIron', { at: [0, y, -0.3565], bone: 'buttSpring', squeezed: true });
    }
    K(plate([[-0.38, 0.002, 0.004], [-0.37, 0.002, 0.004], [-0.37, 0.158, 0.004], [-0.38, 0.158, 0.004]], 0.04, { bevel: 0.0024 }), 'blackIron', { bone: 'buttPlate', squeezed: true });
    const pad = [[-0.379, 0.0, 0.004], [-0.379, 0.16, 0.004], [-0.392, 0.162, 0.006]];
    for (let i = 0; i < 4; i++) { const y = 0.15 - i * 0.0385; pad.push([-0.402, y, 0.004], [-0.402, y - 0.0295, 0.004], [-0.3965, y - 0.032, 0.0015], [-0.3965, y - 0.0355, 0.0015]); }
    pad.push([-0.392, -0.002, 0.005]);
    K(plate(pad, 0.044, { bevel: 0.005, rim: 0 }), 'rubber', { bone: 'buttPlate', squeezed: true });
    for (const s of [-1, 1]) kit.fasten(G.socketBolt(0.0045), 'blackIron', [[s * 0.0165, 0.074, -0.332], [s * 0.0165, 0.142, -0.332], [s * 0.0245, 0.07, -0.111], [s * 0.0245, 0.148, -0.111]], [s, 0, 0]);
  }

  function sight() {
    // Ring sight on a dovetail, with a wire-thin post and a pip lit from the breech.
    K(plate(rect(-0.022, 0.172, 0.05, 0.18, 0.002), 0.022, { bevel: 0.0016 }), 'blackIron');
    K(plate([[-0.0135, 0, 0.002], [0.0135, 0, 0.002], [0.01, 0.0175, 0.004], [-0.01, 0.0175, 0.004]], 0.014, { plane: 'front', bevel: 0.0018 }), 'blackIron', { at: [0, 0.178, 0.02] });
    K(turn([[-0.011, 0.0165], [-0.011, 0.0202], [0.009, 0.0202], [0.014, 0.0185], [0.014, 0.0165], [-0.011, 0.0165]], { segs: 32, round: 0.0009 }), 'blackIron', { at: [0, 0.214, 0.02] });
    for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / 3; K(plate(rect(0.0062, -0.00065, 0.017, 0.00065, 0.0003), 0.0016, { plane: 'front', bevel: 0.0003 }), 'blackIron', { at: [0, 0.214, 0.022], rot: [0, 0, a] }); }
    K(turn([[0, 0.0052], [0, 0.0066], [0.0018, 0.0066], [0.0018, 0.0052], [0, 0.0052]], { segs: 28, round: 0.0003 }), 'brass', { at: [0, 0.214, 0.021] });
    K(turn([[0, 0], [0, 0.0012], [0.001, 0.0008], [0.0012, 0]], { segs: 10, round: 0.0002 }), 'brass', { at: [0, 0.214, 0.021], lamp: 1 });
    kit.fasten(G.slotScrew(0.0036), 'brass', [[-0.0112, 0.1762, -0.008], [-0.0112, 0.1762, 0.04]], [-1, 0, 0]);
    // Front blade.
    K(plate([[0.476, 0.16, 0.002], [0.506, 0.16, 0.002], [0.5, 0.172, 0.003], [0.497, 0.196, 0.002], [0.491, 0.196, 0.002], [0.482, 0.172, 0.006]], 0.005, { bevel: 0.0012 }), 'blackIron');
    // Quadrant gauge: a fan-shaped plate standing on the back of the receiver, its pointer hinged at the foot.
    const [gx, gy, gz] = [-0.012, 0.174, -0.06], arc = (r, a = 1.18, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const t = a - (2 * a * i) / n; return [gx + Math.sin(t) * r, gy + Math.cos(t) * r, 0.001]; });
    const fan = (r, foot) => [...arc(r), [gx - foot, gy - foot * 0.8, 0.003], [gx + foot, gy - foot * 0.8, 0.003]];
    K(plate(fan(0.0275, 0.009), 0.009, { plane: 'front', bevel: 0.0014 }), 'blackIron', { at: [0, 0, gz + 0.006] });
    K(plate(fan(0.0275, 0.009), 0.0035, { plane: 'front', bevel: 0.0008, holes: [fan(0.0243, 0.0055)] }), 'brass', { at: [0, 0, gz - 0.0003], tone: 0.7 });
    K(plate(fan(0.0246, 0.006), 0.001, { plane: 'front', bevel: 0.0002, mark: { cell: MARK.dial, a: gx, b: gy + 0.0112, w: 0.0292, h: 0.0292, side: 0 } }), 'blackIron', { at: [0, 0, gz + 0.0012], tone: 0.1, wear: 0 });
    K(plate([[-0.0011, -0.003, 0.0005], [0.0011, -0.003, 0.0005], [0.0004, 0.0205, 0.0002], [-0.0004, 0.0205, 0.0002]], 0.0008, { plane: 'front', bevel: 0.0002 }), 'brass', { at: [gx, gy, gz - 0.0002], bone: 'needle', lamp: 0.5 });
    K(G.rivet(0.0026), 'brass', { at: [gx, gy, gz - 0.0004], dir: [0, 0, -1], bone: 'needle' });
    K(plate([[gz - 0.004, 0.158, 0.002], [gz + 0.018, 0.158, 0.002], [gz + 0.013, 0.1725, 0.004], [gz + 0.002, 0.1725, 0.002]], 0.026, { bevel: 0.0018 }), 'blackIron', { at: [gx, 0, 0] });
  }

  function plumbing() {
    // Bleed line from the rear chamber over the receiver, and the ram's supply and return.
    K(tube([[0.0165, 0.156, -0.074], [0.0165, 0.172, -0.072], [0.0165, 0.1815, -0.05], [0.0165, 0.182, 0], [0.0165, 0.181, 0.06], [0.0165, 0.179, 0.18]], 0.0044, { segs: 8, rows: 18 }), 'verdigrisCopper');
    K(G.fitting(0.0044), 'brass', { at: [0.0165, 0.1555, -0.0742], dir: [0, 1, 0], scale: 0.9 });
    for (const z of [0.07, 0.17]) K(plate([[-0.0085, -0.004, 0.002], [0.0085, -0.004, 0.002], [0.0068, 0.0066, 0.005], [-0.0068, 0.0066, 0.005]], 0.008, { plane: 'front', bevel: 0.0014 }), 'blackIron', { at: [0.0165, 0.179, z], micro: true });
    K(G.fitting(0.0048), 'brass', { at: [0.0165, 0.179, 0.192], dir: [0, 0, -1] });
    for (const s of [-1, 1]) {
      // Keep the lines against the shroud above the support hand. Drop back
      // to the ram only beyond the last finger, at the two end fittings.
      const y0 = s < 0 ? 0.075 : 0.072;
      K(tube([[s * 0.022, RAM, 0.138], [s * 0.043, RAM - 0.004, 0.142], [s * 0.05, y0 - 0.002, 0.18], [s * 0.05, y0 + 0.004, 0.26], [s * 0.049, y0 - 0.002, 0.365], [s * 0.045, RAM, 0.4], [s * 0.028, RAM, 0.413]], s < 0 ? G.ribbed(0.0062, 0.0125, 0.16) : 0.0058, { rows: s < 0 ? 66 : 16, segs: 5 }), 'rubber', { tone: s < 0 ? 0.6 : 0.35 });
      K(G.fitting(0.0062), 'brass', { at: [s * 0.0225, RAM, 0.138], dir: [s, 0, 0.05] });
      K(G.fitting(0.0062), 'brass', { at: [s * 0.029, RAM, 0.413], dir: [s, 0, -0.15] });
    }
    // Bleed valve under the breech.
    K(turn([[0, 0.0062], [0.01, 0.0062], [0.011, 0.0092], [0.016, 0.0092], [0.018, 0.007], [0.018, 0]], { segs: 20 }), 'brass', { at: [0, 0.058, 0.108], dir: [0, -1, 0], micro: true });
    // Stamped tag wired to the trigger guard.
    K(plate(rect(-0.0125, -0.0095, 0.0125, 0.0095, 0.003), 0.0012, { bevel: 0.0004, holes: [circle(-0.0085, 0.0055, 0.0016, 10)], mark: { cell: MARK.bar, a: 0.001, b: -0.0005, w: 0.017, h: 0.017 } }), 'brass', { at: [-0.0338, 0.0905, 0.163], tone: 0.7, micro: true });
  }
}
