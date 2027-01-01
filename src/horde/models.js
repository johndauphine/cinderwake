/**
 * Models for the fortifications and the Press. All built from foundry salvage: hatch plates, sluice boards,
 * hydraulic legs, copper windings. Local space: +Z faces the enemy, feet at y = 0.
 *
 * model(type, level) returns { base, head?, headPivot?, muzzles? } of compiled blueprints, cached for good.
 *
 * Shaping one takes 20 to 45 ms. Every builder is a generator that yields every millisecond or so, and prepare() uses
 * those pauses to shape models a little in each frame before they are needed.
 */
import * as THREE from 'three';
import { Blueprint, box, lathe, rod, ringTube, tube, plate, rivet, hexBolt, sack, chain } from './kit.js';

const PI = Math.PI, H = PI / 2;
const cache = new Map();

/** Rounded rectangle outline, optionally with cut corners. */
function rrect(w, h, r = 0.05, n = 4) {
  const out = [];
  for (const [cx, cy, a0] of [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, H], [-w / 2 + r, -h / 2 + r, PI], [w / 2 - r, -h / 2 + r, PI + H]]) {
    for (let i = 0; i <= n; i++) { const a = a0 + (H * i) / n; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  }
  return out;
}
const circle = (r, n = 28, x = 0, y = 0) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 2 * PI) * r, y + Math.sin((i / n) * 2 * PI) * r]);
const around = (n, r, fn, off = 0) => Array.from({ length: n }, (_, i) => { const a = off + (i / n) * 2 * PI; return fn(Math.cos(a) * r, Math.sin(a) * r, a, i); });
const row = (n, a, b) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));

/** Broken bits on the floor around a work. They lie flat from the start and appear one by one as it is damaged. */
function litter(b, seed, mats, r0, r1, count = 14) {
  for (let i = 0; i < count; i++) {
    const q = (k) => { const h = Math.sin(seed * 91.7 + i * 12.9 + k * 78.2) * 43758.5; return h - Math.floor(h); };
    const a = q(1) * 2 * PI, r = r0 + (r1 - r0) * q(2), s = 0.6 + q(3) * 0.9, o = { shows: 0.3 + 0.5 * (i / count), wear: 1 };
    const at = (y) => [Math.cos(a) * r, y, Math.sin(a) * r], mat = mats[i % mats.length];
    if (i % 3 === 0) b.add(mat, rod(0.011 * s, 0.17 * s, 8), { ...o, at: at(0.011 * s), rot: [H, 0, q(4) * 6] });
    else if (i % 3 === 1) b.add(mat, plate([[-0.1 * s, -0.05 * s], [0.03 * s, -0.08 * s], [0.12 * s, 0.01], [0.02, 0.07 * s], [-0.07 * s, 0.06 * s]], 0.014, 0.004), { ...o, at: at(0.007), rot: [-H, 0, q(4) * 6] });
    else b.add('steel', hexBolt(0.015 * s), { ...o, at: at(0), rot: [0, q(4) * 6, 0] });
  }
}

// ---------------------------------------------------------------- Barricade: salvaged sluice boards on iron legs
function* barricade(level) {
  const b = new Blueprint(`barricade${level}`);
  const W = 2.5, top = 1.08;
  for (const x of [-1.02, 1.02]) {
    // Rolled channel legs, a raking brace behind, and a spade foot dug into the floor.
    b.add('iron', box(0.1, top + 0.02, 0.13, 0.012), { at: [x, (top + 0.02) / 2, -0.04], step: 0, breaks: 2 });
    b.add('iron', box(0.03, top - 0.08, 0.17, 0.006), { at: [x - 0.045, top / 2, -0.04], step: 0.05 });
    b.add('iron', box(0.03, top - 0.08, 0.17, 0.006), { at: [x + 0.045, top / 2, -0.04], step: 0.05 });
    b.add('iron', box(0.075, 1.12, 0.075, 0.01), { at: [x, 0.45, -0.42], rot: [0.68, 0, 0], step: 0.12 });
    b.add('iron', box(0.24, 0.035, 0.36, 0.01), { at: [x, 0.018, -0.76], step: 0.08 });
    b.add('iron', box(0.26, 0.045, 0.42, 0.012), { at: [x, 0.022, 0], step: 0 });
    b.bolts('steel', [[x - 0.09, 0.044, 0.15], [x + 0.09, 0.044, 0.15], [x - 0.09, 0.044, -0.15], [x + 0.09, 0.044, -0.15]], [0, 0, 0], {}, hexBolt, 0.021);
    b.bolts('steel', [[x - 0.08, 0.036, -0.86], [x + 0.08, 0.036, -0.86]], [0, 0, 0], {}, hexBolt, 0.02);
    yield;
  }
  // Four heavy boards, uneven lengths, with iron end straps.
  const boards = [[0.17, 2.42, 0.012, 0.24], [0.43, 2.5, -0.014, 0.235], [0.685, 2.36, 0.008, 0.225], [0.93, 2.46, -0.01, 0.2]];
  boards.forEach(([y, len, tilt, h], i) => {
    const t = 0.88 + (i % 2) * 0.2;
    b.add('wood', box(len, h, 0.085, 0.014, 2), { at: [(i % 2 ? 0.03 : -0.02), y, 0.07], rot: [0, 0, tilt], step: 0.2 + i * 0.09, breaks: [2, 0.6, 0.72, 0.42][i], tint: [t * 1.35, t * 1.24, t * 1.1], wear: 0.25, grain: true });
    // Split and sheared ends, each bound with an iron hoop.
    for (const sx of [-1, 1]) b.add('iron', box(0.05, h + 0.016, 0.1, 0.004), { at: [sx * (len / 2 - 0.09 - (i % 2) * 0.05), y + sx * tilt * len * 0.46, 0.07], rot: [0, 0, tilt], step: 0.24 + i * 0.09, breaks: [2, 0.6, 0.72, 0.42][i] });
  });
  yield;
  litter(b, 1 + level, ['wood', 'iron'], 0.5, 1.15, 16);
  yield;
  for (const x of [-0.62, 0.62]) {
    b.add('iron', box(0.085, 0.99, 0.016, 0.005), { at: [x, 0.545, 0.122], step: 0.62, breaks: 0.8 });
    b.bolts('steel', row(8, 0.12, 0.98).map((y) => [x, y, 0.13]), [H, 0, 0], { breaks: 0.8 });
  }
  // One hatch plate patched across the boards, off centre.
  b.add('copper', plate(rrect(0.78, 0.58, 0.09), 0.022, 0.006), { at: [-0.12, 0.56, 0.142], rot: [0, 0, -0.045], step: 0.66, breaks: 0.35, from: [0, 0.2, 0.7] });
  b.bolts('brass', [...row(5, -0.44, 0.2).flatMap((x) => [[x, 0.8, 0.152], [x, 0.32, 0.152]]), [-0.46, 0.56, 0.152], [0.22, 0.56, 0.152]], [H, 0, 0], { breaks: 0.35 }, rivet, 0.016);
  b.add('iron', chain([-1.02, 0.98, 0.1], [-0.62, 0.72, 0.15], 0.08, 0.055), { step: 0.8, breaks: 0.5 });
  yield;

  if (level >= 2) {
    // Ballast: canvas sacks of slag behind, and a second skin of ribbed plate in front.
    let k = 0;
    for (const [y, xs] of [[0.12, [-0.72, 0, 0.72]], [0.33, [-0.4, 0.36]]]) {
      for (const x of xs) {
        b.add('canvas', sack(0.7, 0.25, 0.36, k * 3.1), { at: [x, y, -0.23], rot: [0, (k % 2 ? 0.12 : -0.08), 0], step: 0.5 + 0.05 * k++, breaks: 2 });
        yield;
      }
    }
    for (const [x, w, r] of [[-0.78, 0.66, 0.03], [0.74, 0.74, -0.025]]) {
      b.add('steel', plate(rrect(w, 0.86, 0.04), 0.03, 0.008), { at: [x, 0.53, 0.19], rot: [-0.06, 0, r], step: 0.72, breaks: x < 0 ? 0.55 : 0.28, from: [0, 0.1, 0.9], tint: [0.72, 0.76, 0.76] });
      for (const dx of [-0.2, 0, 0.2]) b.add('iron', box(0.035, 0.78, 0.04, 0.01), { at: [x + dx, 0.53, 0.217], rot: [-0.06, 0, r], step: 0.8, breaks: x < 0 ? 0.55 : 0.28 });
      b.bolts('steel', [-1, 1].flatMap((sx) => row(5, 0.17, 0.89).map((y) => [x + sx * (w / 2 - 0.04), y, 0.207 + (0.53 - y) * 0.06])), [H, 0, 0], { breaks: x < 0 ? 0.55 : 0.28 }, hexBolt, 0.015);
      yield;
    }
    b.add('iron', box(2.44, 0.05, 0.2, 0.012), { at: [0, top + 0.03, 0.03], step: 0.85, breaks: 0.75 });
  }
  if (level >= 3) {
    // Boarding hooks on the crest, tie rods, brass capping and a storm lamp.
    b.add('brass', box(2.5, 0.022, 0.09, 0.006), { at: [0, top + 0.063, 0.1], step: 0.9, breaks: 0.75, wear: 1 });
    for (const x of row(7, -1.05, 1.05)) {
      b.add('steel', tube([[x, 1.05, 0.13], [x, 1.1, 0.26], [x + 0.01, 1.04, 0.38], [x + 0.015, 0.9, 0.42]], 0.017, 12, 7), { step: 0.9, breaks: 0.3 + Math.abs(x) * 0.35, from: [0, 0.3, 0.3] });
      b.add('steel', lathe([[0.017, 0], [0.002, 0.13, 1]], 7), { at: [x + 0.015, 0.905, 0.42], rot: [PI - 0.2, 0, 0], step: 0.92, breaks: 0.3 + Math.abs(x) * 0.35 });
      yield;
    }
    for (const y of [0.3, 0.8]) {
      b.add('steel', rod(0.018, 2.66, 10), { at: [0, y, 0.265], rot: [0, 0, H], step: 0.86, breaks: 0.65 });
      for (const x of [-1.3, 1.3]) b.add('brass', hexBolt(0.036), { at: [x, y, 0.265], rot: [0, 0, x < 0 ? H : -H], step: 0.95 });
    }
    lamp(b, [1.16, 1.12, -0.05], 0.95);
  }
  return { base: yield* b.compile() };
}

/** Caged storm lamp used across the set as the level-three mark. */
function lamp(b, [x, y, z], step = 0.9) {
  b.add('brass', lathe([[0, 0], [0.055, 0, 1], [0.055, 0.02, 1], [0.035, 0.035]], 16), { at: [x, y, z], step });
  b.add('glass', lathe([[0.03, 0.03], [0.04, 0.07], [0.036, 0.12], [0.02, 0.145]], 14), { at: [x, y, z], step });
  b.add('brass', lathe([[0.045, 0.14, 1], [0.05, 0.152, 1], [0.02, 0.185], [0.008, 0.2, 1], [0, 0.2]], 16), { at: [x, y, z], step });
  for (const [dx, dz] of around(4, 0.047, (c, s) => [c, s])) b.add('brass', rod(0.004, 0.125, 6), { at: [x + dx, y + 0.083, z + dz], step });
}

/** Splayed hydraulic leg ending in a spade foot. Shared by the turret and the bell. */
function leg(b, a, { r0 = 0.12, y0 = 0.72, r1 = 0.62, thick = 0.05, step = 0.1 }) {
  const c = Math.cos(a), s = Math.sin(a), dx = r1 - r0, len = Math.hypot(dx, y0 - 0.05), lean = Math.atan2(dx, y0 - 0.05);
  const put = (f, extra = 0) => ({ at: [c * (r0 + dx * f) + c * extra * Math.cos(lean), y0 + (0.05 - y0) * f + extra * Math.sin(lean), s * (r0 + dx * f) + s * extra * Math.cos(lean)], rot: [0, 0, 0] });
  const tilt = (g) => { g.rotateZ(lean); g.rotateY(-a); return g; };
  b.add('iron', tilt(box(thick * 1.7, len * 0.62, thick * 1.25, 0.01, 2)), { ...put(0.3), step });
  b.add('iron', tilt(box(thick * 0.5, len * 0.5, thick * 1.7, 0.006)), { ...put(0.3), step });
  b.add('steel', tilt(rod(thick * 0.45, len * 0.62, 14)), { ...put(0.7), step: step + 0.08 });
  b.add('brass', tilt(lathe([[thick * 0.45, -0.03], [thick * 0.8, -0.03, 1], [thick * 0.8, 0.03, 1], [thick * 0.45, 0.03]], 16)), { ...put(0.6), step: step + 0.1 });
  const F = [c * r1, 0, s * r1];
  const foot = plate([[-0.11, -0.09], [0.05, -0.11], [0.15, 0], [0.05, 0.11], [-0.11, 0.09]], 0.028, 0.007);
  foot.rotateX(-H); foot.rotateY(-a);
  b.add('iron', foot, { at: [F[0], 0.016, F[2]], step: step + 0.05 });
  b.add('iron', lathe([[0.055, 0], [0.05, 0.03, 1], [0.03, 0.06, 1], [0, 0.065]], 14), { at: [F[0], 0.028, F[2]], step: step + 0.05 });
  b.bolts('steel', [[-0.07, 0.05], [-0.07, -0.05]].map(([u, v]) => [F[0] + c * u - s * v, 0.03, F[2] + s * u + c * v]), [0, 0, 0], {}, hexBolt, 0.014);
}

// ---------------------------------------------------------------- Rivet turret on a tripod
function* turret(level) {
  const b = new Blueprint(`turret${level}`), h = new Blueprint(`turretHead${level}`, { turns: true });
  litter(b, 5 + level, ['iron', 'copper', 'brass'], 0.3, 0.85);
  for (const a of [-H, PI / 6, (5 * PI) / 6]) { yield; leg(b, a, { y0: 0.78, r1: 0.6, thick: 0.05 + level * 0.004 }); }
  yield;
  // Slewing drum with a toothless clamp ring and a pressure bottle slung between the legs.
  b.add('iron', lathe([[0, 0.68], [0.1, 0.68, 1], [0.13, 0.71, 1], [0.13, 0.8], [0.16, 0.82, 1], [0.16, 0.86, 1], [0.11, 0.88], [0, 0.88]], 28), { step: 0.2 });
  b.add('brass', ringTube(0.142, 0.012, 36, 8), { rot: [H, 0, 0], at: [0, 0.79, 0], step: 0.3 });
  b.bolts('steel', around(8, 0.137, (c, s) => [c, 0.86, s]), [0, 0, 0], {}, hexBolt, 0.011);
  b.add('copper', lathe([[0, 0.24], [0.05, 0.25], [0.085, 0.29], [0.09, 0.32], [0.09, 0.53], [0.08, 0.57], [0.035, 0.61], [0.03, 0.66, 1], [0, 0.66]], 24), { step: 0.4, breaks: 0.45 });
  for (const y of [0.33, 0.52]) b.add('brass', lathe([[0.09, y - 0.012], [0.096, y - 0.012, 1], [0.096, y + 0.012, 1], [0.09, y + 0.012]], 24), { step: 0.45, breaks: 0.45 });
  b.add('rubber', tube([[0.03, 0.64, 0.02], [0.14, 0.6, 0.06], [0.19, 0.72, 0.02], [0.12, 0.85, -0.05]], 0.013, 22, 8), { step: 0.5, breaks: 0.45 });
  yield;

  // Head: pivot at the origin, barrel along +Z.
  h.add('iron', box(0.05, 0.2, 0.13, 0.012, 2), { at: [-0.125, 0.09, 0], step: 0.4 });
  h.add('iron', box(0.05, 0.2, 0.13, 0.012, 2), { at: [0.125, 0.09, 0], step: 0.4 });
  for (const sx of [-1, 1]) h.add('brass', hexBolt(0.036), { at: [sx * 0.15, 0.15, 0], rot: [0, 0, -sx * H], step: 0.5 });
  const twin = level === 3, xs = twin ? [-0.052, 0.052] : [0];
  const len = [0.52, 0.62, 0.66][level - 1];
  // Receiver: a stepped casting, not a box.
  const side = plate([[-0.3, 0.05], [-0.26, 0.02], [0.14, 0.02], [0.2, 0.06], [0.22, 0.1], [0.22, 0.2], [0.17, 0.25], [-0.18, 0.26], [-0.28, 0.21], [-0.31, 0.15]], twin ? 0.2 : 0.16, 0.014);
  side.rotateY(-H);
  h.add('iron', side, { step: 0.45 });
  h.add('steel', box(twin ? 0.15 : 0.11, 0.02, 0.3, 0.007), { at: [0, 0.262, -0.02], step: 0.6, breaks: 0.7 });
  h.bolts('brass', [-1, 1].flatMap((s) => row(5, -0.22, 0.13).map((z) => [s * (twin ? 0.1 : 0.08), 0.21, z])).filter(([x]) => x > 0), [0, 0, -H], {}, rivet, 0.011);
  h.bolts('brass', row(5, -0.22, 0.13).map((z) => [-(twin ? 0.1 : 0.08), 0.21, z]), [0, 0, H], {}, rivet, 0.011);
  yield;
  for (const x of xs) {
    h.add('steel', lathe([[0.017, 0], [0.03, 0, 1], [0.03, len - 0.1], [0.026, len - 0.1], [0.026, len - 0.02], [0.034, len - 0.015, 1], [0.034, len + 0.05, 1], [0.017, len + 0.05, 1], [0.017, len - 0.02], [0, len - 0.02]], 18), { at: [x, 0.145, 0.2], rot: [H, 0, 0], step: 0.6, from: [0, 0, 0.5] });
    // Copper cooling fins, each a separate disc.
    h.add('copper', row(9, 0.05, len - 0.16).map((z) => lathe([[0.03, z], [0.052, z + 0.003, 1], [0.052, z + 0.011, 1], [0.03, z + 0.014]], 18)), { at: [x, 0.145, 0.2], rot: [H, 0, 0], step: 0.7, from: [0, 0, 0.6], breaks: 0.6 });
    yield;
  }
  // Rivet drum on the left with an exposed feed.
  for (const sx of level >= 2 ? [-1, 1] : [-1]) {
    h.add('iron', lathe([[0, -0.065], [0.105, -0.065, 1], [0.115, -0.055, 1], [0.115, 0.055, 1], [0.105, 0.065, 1], [0.03, 0.065], [0.026, 0.085, 1], [0, 0.085]], 26), { at: [sx * 0.21, 0.2, -0.08], rot: [0, 0, -sx * H], step: 0.75, breaks: 0.5 });
    h.bolts('brass', around(12, 0.086, (c, s) => [sx * 0.275, 0.2 + s, -0.08 + c]), [0, 0, -sx * H], { breaks: 0.5 }, rivet, 0.012);
    h.add('brass', plate(rrect(0.07, 0.1, 0.015), 0.05, 0.006), { at: [sx * 0.13, 0.215, -0.07], rot: [0, H, 0], step: 0.8, breaks: 0.5 });
    yield;
  }
  // Spade grips left over from when it was fired by hand.
  h.add('rubber', tube([[-0.09, 0.1, -0.31], [-0.1, 0.13, -0.42], [-0.1, 0.24, -0.43]], 0.014, 14, 8), { step: 0.8 });
  h.add('rubber', tube([[0.09, 0.1, -0.31], [0.1, 0.13, -0.42], [0.1, 0.24, -0.43]], 0.014, 14, 8), { step: 0.8 });
  h.add('steel', box(0.24, 0.018, 0.018, 0.004), { at: [0, 0.18, -0.428], step: 0.8 });

  if (level >= 2) {
    // Gun shield cut from a hatch: two leaves with a sight slot, swept back.
    for (const sx of [-1, 1]) {
      const leaf = plate([[0.055, -0.1], [0.3, -0.14], [0.36, -0.04], [0.35, 0.2], [0.27, 0.32], [0.055, 0.34]], 0.018, 0.006);
      if (sx < 0) { leaf.scale(-1, 1, 1); flip(leaf); }
      h.add('copper', leaf, { at: [0, 0.12, 0.27], rot: [-0.1, -sx * 0.22, 0], step: 0.85, breaks: sx < 0 ? 0.3 : 0.55, from: [sx * 0.4, 0, 0.4] });
      h.bolts('brass', [[0.1, 0.01], [0.27, -0.03], [0.3, 0.2], [0.1, 0.4]].map(([x, y]) => [sx * x, y + 0.02, 0.285 - x * 0.2]), [H, 0, 0], { breaks: sx < 0 ? 0.3 : 0.55 }, rivet, 0.012);
      yield;
    }
  }
  if (level >= 3) {
    h.add('iron', lathe([[0, 0], [0.09, 0, 1], [0.1, 0.012, 1], [0.13, 0.16, 1], [0.135, 0.17, 1], [0.12, 0.17], [0.09, 0.03], [0, 0.03]], 20), { at: [0, 0.27, -0.13], step: 0.9, breaks: 0.65 });
    h.bolts('steel', around(9, 0.07, (c, s, a, i) => [c * (0.5 + (i % 3) * 0.3), 0.33 + (i % 2) * 0.02, -0.13 + s]), [0.4, 0, 0.5], { breaks: 0.65 }, rivet, 0.022);
    lamp(h, [0.12, 0.27, 0.1], 0.95);
  }
  return { base: yield* b.compile(), head: yield* h.compile(), headPivot: [0, 0.88, 0], muzzles: xs.map((x) => [x, 0.145, 0.25 + len]) };
}

/** Reverses winding after a mirror, for non-indexed geometry. */
function flip(g) {
  for (const k in g.attributes) {
    const a = g.attributes[k], n = a.itemSize, A = a.array;
    for (let i = 0; i < a.count; i += 3) for (let c = 0; c < n; c++) {
      const p = (i + 1) * n + c, q = (i + 2) * n + c, t = A[p]; A[p] = A[q]; A[q] = t;
    }
  }
}

// ---------------------------------------------------------------- Arc snare: a floor coil ringed with insulators
function* snare(level) {
  const b = new Blueprint(`snare${level}`), n = level + 2, R = 0.92;
  litter(b, 9 + level, ['ceramic', 'copper', 'ceramic'], 0.35, 1.25, 18);
  // Low iron frame: ring segments and spokes, so the floor stays visible.
  b.add('iron', lathe([[R + 0.08, 0], [R + 0.05, 0.03, 1], [R - 0.05, 0.03, 1], [R - 0.06, 0]], 56), { step: 0, from: [0, 0.4, 0] });
  for (const [c, s, a] of around(6, 0.52, (c, s, a) => [c, s, a], 0.3)) b.add('iron', box(0.78, 0.022, 0.055, 0.006), { at: [c, 0.013, s], rot: [0, -a, 0], step: 0.15 });
  b.bolts('steel', around(18, R, (c, s) => [c, 0.03, s]), [0, 0, 0], { step: 0.4 }, hexBolt, 0.015);
  yield;
  // Hub: copper windings over a stepped core.
  b.add('iron', lathe([[0, 0], [0.26, 0], [0.26, 0.04, 1], [0.2, 0.06, 1], [0.11, 0.07], [0.1, 0.3], [0.15, 0.31, 1], [0.15, 0.335, 1], [0.04, 0.35], [0, 0.35]], 30), { step: 0.2 });
  b.add('copper', row(9 + level * 2, 0.085, 0.29).map((y) => { const g = ringTube(0.115, 0.0095, 34, 7); g.rotateX(H); g.translate(0, y, 0); return g; }), { step: 0.4, tint: [1.35, 0.95, 0.75], wear: 1 });
  yield;
  b.add('brass', lathe([[0, 0.345], [0.055, 0.35, 1], [0.06, 0.4], [0.035, 0.43], [0.05, 0.47], [0.03, 0.51, 1], [0, 0.515, 1]], 20), { step: 0.6 });
  // Posts lean inward and carry glazed insulators.
  const tall = [0.48, 0.58, 0.7][level - 1];
  for (const [c, s, a, i] of around(n, R, (...p) => p, H)) {
    const lean = 0.2, br = i % 2 ? 0.4 : 0.65;
    const put = (g) => { g.rotateZ(lean); g.rotateY(-a); return g; };
    b.add('iron', put(lathe([[0, 0], [0.07, 0], [0.07, 0.03, 1], [0.04, 0.05], [0.028, 0.06], [0.026, tall], [0, tall]], 16)), { at: [c, 0.02, s], step: 0.35 + i * 0.05, breaks: br });
    b.add('ceramic', put(mergeStack(row(3 + level, 0.14, tall - 0.08), [0.03, 0.062])), { at: [c, 0.02, s], step: 0.5 + i * 0.05, breaks: br, wear: 0.05 });
    b.add('brass', put(lathe([[0.018, tall - 0.02], [0.034, tall, 1], [0.045, tall + 0.035], [0.034, tall + 0.07], [0, tall + 0.08]], 18)), { at: [c, 0.02, s], step: 0.6 + i * 0.05, breaks: br });
    b.add('rubber', tube([[c * 0.96, 0.05, s * 0.96], [c * 0.72, 0.035, s * 0.72 + 0.03], [c * 0.42, 0.035, s * 0.42 - 0.02], [c * 0.26, 0.06, s * 0.26]], 0.012, 20, 7), { step: 0.7, breaks: br - 0.1 });
    yield;
  }
  if (level >= 2) for (const a of [0.9, 0.9 + PI]) {
    // Accumulator jars clamped to the ring.
    const c = Math.cos(a) * 0.55, s = Math.sin(a) * 0.55;
    b.add('copper', lathe([[0, 0], [0.075, 0, 1], [0.08, 0.01, 1], [0.08, 0.2, 1], [0.07, 0.215, 1], [0, 0.22]], 22), { at: [c, 0.024, s], step: 0.75, breaks: 0.5 });
    b.add('brass', lathe([[0.08, 0.06], [0.088, 0.06, 1], [0.088, 0.085, 1], [0.08, 0.085]], 22), { at: [c, 0.024, s], step: 0.78, breaks: 0.5 });
    for (const d of [-0.03, 0.03]) b.add('ceramic', lathe([[0.016, 0.21], [0.018, 0.25], [0.01, 0.27, 1], [0, 0.27]], 10), { at: [c + d, 0.024, s], step: 0.8, breaks: 0.5, wear: 0.05 });
  }
  if (level >= 3) {
    const g = ringTube(R * 0.8, 0.016, 60, 8); g.rotateX(H);
    b.add('brass', g, { at: [0, tall + 0.08, 0], step: 0.9, breaks: 0.45, wear: 1 });
  }
  const posts = around(n, R - Math.sin(0.2) * (tall + 0.04), (c, s) => [c, tall * Math.cos(0.2) + 0.06, s], H);
  return { base: yield* b.compile(), posts, hub: [0, 0.5, 0] };
}

/** Insulator skirts: wide at the bottom, tucked at the top, stacked at the given heights. */
function mergeStack(ys, [r0, r1]) {
  const pts = [];
  for (const y of ys) pts.push([r0, y - 0.03], [r1, y - 0.012], [r1, y - 0.002, 1], [r0 + 0.008, y + 0.022]);
  return lathe(pts, 18);
}

// ---------------------------------------------------------------- Decoy bell: a harbour bell in a wrecked yoke
function* bell(level) {
  const b = new Blueprint(`bell${level}`), h = new Blueprint(`bellHead${level}`, { turns: true });
  const top = 1.72, half = 0.52;
  litter(b, 13 + level, ['copper', 'iron', 'copper'], 0.25, 0.8);
  for (const sx of [-1, 1]) {
    // Uprights are pairs of rolled flats with spacers, raked fore and aft.
    for (const sz of [-1, 1]) {
      b.add('iron', box(0.05, top + 0.05, 0.075, 0.01, 2), { at: [sx * half, top / 2, sz * 0.21], rot: [-sz * 0.21, 0, 0], step: 0.05 });
      b.add('iron', box(0.2, 0.03, 0.17, 0.008), { at: [sx * half, 0.016, sz * 0.4], step: 0 });
      b.bolts('steel', [[sx * half - 0.07, 0.03, sz * 0.4], [sx * half + 0.07, 0.03, sz * 0.4]], [0, 0, 0], {}, hexBolt, 0.018);
    }
    b.add('iron', box(0.04, 0.055, 0.5, 0.008), { at: [sx * half, 0.62, 0], step: 0.2, breaks: 0.6 });
    b.add('iron', lathe([[0, -0.05], [0.085, -0.05, 1], [0.095, -0.04, 1], [0.095, 0.04, 1], [0.085, 0.05, 1], [0, 0.05]], 22), { at: [sx * half, top, 0], rot: [0, 0, H], step: 0.3 });
    b.add('brass', hexBolt(0.045), { at: [sx * (half + 0.05), top, 0], rot: [0, 0, -sx * H], step: 0.5 });
    yield;
  }
  b.add('iron', box(1.08, 0.05, 0.06, 0.01), { at: [0, 0.3, -0.31], step: 0.25, breaks: 0.7 });
  // Clockwork striker box on one upright with a copper cover.
  b.add('copper', box(0.16, 0.3, 0.22, 0.022, 2), { at: [half + 0.13, 0.95, 0], step: 0.5, breaks: 0.4 });
  b.add('brass', lathe([[0, 0], [0.065, 0, 1], [0.07, 0.012, 1], [0.05, 0.022], [0, 0.022]], 22), { at: [half + 0.21, 1.0, 0], rot: [0, 0, -H], step: 0.6, breaks: 0.4 });
  b.add('steel', tube([[half + 0.12, 1.1, 0], [half + 0.1, 1.3, 0.02], [half - 0.02, 1.38, 0.04], [half - 0.13, 1.34, 0.02]], 0.014, 18, 8), { step: 0.65, breaks: 0.5 });
  b.add('steel', lathe([[0, -0.045], [0.032, -0.045, 1], [0.04, -0.03, 1], [0.04, 0.03, 1], [0.032, 0.045, 1], [0, 0.045]], 16), { at: [half - 0.15, 1.33, 0.02], rot: [0, 0, H], step: 0.7, breaks: 0.5 });
  yield;

  // Bell hangs from the axle at the head origin.
  const S = 1 + (level - 1) * 0.08;
  h.add('iron', rod(0.032, 2 * half - 0.02, 16), { rot: [0, 0, H], step: 0.4 });
  h.add('iron', box(0.34, 0.075, 0.11, 0.016, 2), { at: [0, -0.02, 0], step: 0.42 });
  // Dredged up from the harbour: green all over, bare only on the lip where the clapper and the tide have worked it.
  const skin = [[0, -0.1], [0.07, -0.1], [0.12, -0.115], [0.155, -0.15], [0.17, -0.2, 0.4], [0.172, -0.215], [0.168, -0.23], [0.18, -0.36], [0.2, -0.46], [0.235, -0.55]];
  const lip = [[0.235, -0.55], [0.238, -0.565, 0.5], [0.24, -0.58], [0.285, -0.66, 1], [0.29, -0.685, 1], [0.27, -0.69], [0.225, -0.6]];
  const bore = [[0.225, -0.6], [0.185, -0.48], [0.155, -0.3], [0.14, -0.18], [0, -0.14]];
  const turned = (p) => lathe([...p].reverse(), 44).scale(S, S, S);
  h.add('copper', turned(skin), { step: 0.55, wear: 1, tint: [0.8, 0.84, 0.8] });
  h.add('bronze', turned(lip), { step: 0.55, wear: 1, tint: [0.62, 0.58, 0.5] });
  h.add('iron', turned(bore), { step: 0.55 });
  yield;
  // Raised inscription bands made of small lozenges, some of them worn away.
  h.add('copper', around(26, 0.173 * S, (c, s, a) => { const g = box(0.012, 0.03, 0.022, 0.004); g.rotateY(-a); g.translate(c, -0.275 * S, s); return g; }).filter((_, i) => i % 7 !== 3 && i !== 11), { step: 0.6, wear: 1 });
  yield;
  const wall = (y) => { let i = 0; while (skin[i + 1][1] > y) i++; const [p, q] = [skin[i], skin[i + 1]]; return p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]); };
  // Barnacles in two crusts low on the waist, front and back.
  for (let i = 0; i < 30; i++) {
    const a = (i % 2 ? 0.95 : 4.3) + Math.sin(i * 5.3) * 0.5, y = -0.5 + Math.sin(i * 3.1) * 0.042 - Math.abs(Math.sin(i * 1.7)) * 0.02, k = 0.7 + (i % 5) * 0.16, r = wall(y);
    const g = lathe([[0.015 * k, -0.003], [0.008 * k, 0.012 * k, 1], [0.005 * k, 0.006 * k]], 7);
    g.rotateZ(-H); g.rotateY(-a); g.translate(Math.cos(a) * r * S, y * S, Math.sin(a) * r * S);
    h.add('ceramic', g, { step: 0.6, wear: 0.2, tint: [0.5, 0.52, 0.47] });
    if (i % 10 === 9) yield;
  }
  // Cracks run up from the lip as it is beaten.
  for (const [a0, shows, reach] of [[1.75, 0.3, 0.2], [0.9, 0.55, 0.3], [2.5, 0.7, 0.26], [4.6, 0.4, 0.24]]) {
    const pts = row(7, 0, 1).map((t, i) => { const y = -0.547 + t * reach, a = a0 + (i % 2 ? 0.09 : -0.05) + t * 0.2, r = wall(y) + 0.001; return [Math.cos(a) * r * S, y * S, Math.sin(a) * r * S]; });
    h.add('rubber', tube(pts, 0.0075, 18, 5), { shows, tint: [0.2, 0.2, 0.2] });
    yield;
  }
  h.add('iron', tube([[0, -0.14, 0], [0.01, -0.4, 0], [0, -0.62 * S, 0]], 0.014, 8, 8), { step: 0.6 });
  h.add('iron', lathe([[0, -0.05], [0.03, -0.045], [0.05, -0.015, 1], [0.05, 0.015, 1], [0.03, 0.045], [0, 0.05]], 18), { at: [0, -0.64 * S, 0], step: 0.6 });
  for (const sx of [-1, 1]) h.add('steel', tube([[sx * 0.1, 0.03, 0.04], [sx * 0.1, -0.08, 0.06], [sx * 0.07, -0.13, 0.03]], 0.012, 10, 7), { step: 0.6 });

  if (level >= 2) {
    // Splinter plates over the legs, and a brace so it stands up to a mauling.
    for (const sx of [-1, 1]) {
      b.add('steel', plate(rrect(0.62, 0.62, 0.06), 0.022, 0.007), { at: [sx * (half + (sx > 0 ? 0.035 : 0.05)), 0.34, 0], rot: [0, H, 0], step: 0.75, breaks: sx < 0 ? 0.3 : 0.5, from: [sx * 0.7, 0, 0], tint: [0.7, 0.74, 0.74] });
      b.bolts('steel', [[0.12, -0.24], [0.12, 0.24], [0.56, -0.24], [0.56, 0.24]].map(([y, z]) => [sx * (half + 0.063), y, z]), [0, 0, -sx * H], { breaks: sx < 0 ? 0.3 : 0.5 }, hexBolt, 0.016);
      yield;
    }
    b.add('iron', box(1.2, 0.06, 0.05, 0.012), { at: [0, 0.98, -0.16], step: 0.7, breaks: 0.65 });
  }
  if (level >= 3) {
    // Resonator horn: a flared copper trumpet bolted to the back brace, aimed out over the hall.
    h.add('brass', lathe([[0.02, -0.03], [0.06, -0.03, 1], [0.06, 0.03, 1], [0.02, 0.03]], 18), { at: [0, 0.075, 0], step: 0.8 });
    b.add('copper', lathe([[0.05, 0], [0.055, 0.08], [0.075, 0.18], [0.12, 0.27], [0.2, 0.33], [0.23, 0.34, 1], [0.225, 0.35, 1], [0.19, 0.34], [0.1, 0.27], [0.055, 0.17], [0.035, 0]], 34), { at: [0, 1.84, -0.22], rot: [H - 0.35, 0, 0], step: 0.85, breaks: 0.55, wear: 1 });
    b.add('iron', tube([[0, 0.98, -0.18], [0, 1.4, -0.42], [0, 1.78, -0.26]], 0.024, 16, 8), { step: 0.8, breaks: 0.7 });
    lamp(b, [-half, top + 0.09, 0], 0.95);
  }
  return { base: yield* b.compile(), head: yield* h.compile(), headPivot: [0, top, 0] };
}

// ---------------------------------------------------------------- Mender: a post with a jointed welding arm
function* mender(level) {
  const b = new Blueprint(`mender${level}`), h = new Blueprint(`menderHead${level}`, { turns: true });
  litter(b, 17 + level, ['iron', 'copper', 'steel'], 0.3, 0.75);
  b.add('iron', lathe([[0, 0], [0.36, 0], [0.36, 0.035, 1], [0.3, 0.06, 1], [0.17, 0.08], [0.13, 0.14], [0.115, 0.2], [0.11, 1.02], [0.15, 1.05, 1], [0.15, 1.12, 1], [0, 1.13]], 30), { step: 0 });
  b.bolts('steel', around(8, 0.315, (c, s) => [c, 0.05, s]), [0, 0, 0], {}, hexBolt, 0.022);
  yield;
  for (const y of [0.32, 0.86]) b.add('brass', lathe([[0.11, y - 0.02], [0.125, y - 0.02, 1], [0.125, y + 0.02, 1], [0.11, y + 0.02]], 26), { step: 0.2 });
  // Gas bottles strapped to the post, count follows the level.
  for (let i = 0; i < level; i++) {
    const a = -H + (i - (level - 1) / 2) * 1.15, x = Math.cos(a) * 0.2, z = Math.sin(a) * 0.2;
    b.add(i % 2 ? 'iron' : 'copper', lathe([[0, 0], [0.055, 0], [0.075, 0.02, 1], [0.078, 0.05], [0.078, 0.56], [0.065, 0.62], [0.028, 0.66], [0.028, 0.69, 1], [0.036, 0.69, 1], [0.036, 0.73, 1], [0, 0.74]], 24), { at: [x, 0.09, z], step: 0.35 + i * 0.1, breaks: 0.35 + i * 0.15 });
    b.add('rubber', tube([[x, 0.82, z], [x * 1.5, 0.95, z * 1.5], [x * 1.1, 1.06, z * 1.1], [0, 1.14, -0.05]], 0.012, 20, 7), { step: 0.6, breaks: 0.35 + i * 0.15 });
    yield;
  }
  b.add('iron', ringTube(0.29, 0.012, 30, 7, PI), { rot: [H, 0, PI], at: [0, 0.55, 0], step: 0.5, breaks: 0.6 });
  // Gas hose coiled on two hooks, and its open end hanging.
  b.add('rubber', [0.105, 0.122, 0.139].flatMap((r, i) => [ringTube(r, 0.0125, 34, 8).translate(0.006 * i, -0.012 * i, 0.012), ringTube(r - 0.008, 0.0125, 34, 8).translate(-0.004 * i, -0.01 * i, 0.036)]), { at: [0, 0.6, 0.15], step: 0.55, breaks: 0.5 });
  b.add('rubber', tube([[0.13, 0.56, 0.18], [0.16, 0.4, 0.2], [0.11, 0.24, 0.24], [0.16, 0.17, 0.27]], 0.0125, 18, 8), { step: 0.58, breaks: 0.5 });
  for (const a of [0.6, PI - 0.6]) b.add('steel', tube([[Math.cos(a) * 0.09, 0.6 + Math.sin(a) * 0.09, 0.1], [Math.cos(a) * 0.09, 0.6 + Math.sin(a) * 0.09, 0.2], [Math.cos(a) * 0.12, 0.6 + Math.sin(a) * 0.15, 0.215]], 0.009, 12, 7), { step: 0.5 });
  yield;
  // Racks of cut patches, ready to weld on: what this post is for.
  for (const sx of [-1, 1]) {
    b.add('iron', box(0.13, 0.03, 0.34, 0.007), { at: [sx * 0.24, 0.3, 0.02], step: 0.45 });
    for (const z of [-0.14, 0.18]) b.add('iron', box(0.13, 0.11, 0.014, 0.004), { at: [sx * 0.24, 0.35, z], step: 0.45 });
    b.add('iron', box(0.12, 0.03, 0.05, 0.006), { at: [sx * 0.14, 0.27, 0.02], step: 0.45 });
    row(level + 1, 0.2, 0.29).forEach((x, i) => b.add(['copper', 'steel', 'brass'][(i + (sx > 0 ? 1 : 0)) % 3], plate(rrect(0.27 - i * 0.02, 0.24 + (i % 2) * 0.05, 0.03), 0.012, 0.004, i % 2 ? [circle(0.025, 14, 0.08, 0.07)] : []), { at: [sx * x, 0.445 + (i % 2) * 0.025, 0.02], rot: [0, H, sx * -0.12], step: 0.6 + i * 0.05, breaks: 0.4 + i * 0.12, wear: 1 }));
    yield;
  }

  // Arm: shoulder at the head origin, reaching along +Z, elbow raised.
  h.add('iron', lathe([[0, 0], [0.13, 0, 1], [0.13, 0.05, 1], [0.08, 0.08], [0.075, 0.15], [0, 0.16]], 26), { step: 0.4 });
  const E = [0, 0.46, 0.34], T = [0, 0.2, 0.86];
  for (const [p, q, w] of [[[0, 0.12, 0], E, 0.034], [E, T, 0.026]]) {
    const dy = q[1] - p[1], dz = q[2] - p[2], L = Math.hypot(dy, dz), rot = [Math.atan2(dz, dy), 0, 0];
    for (const sx of [-1, 1]) h.add('iron', plate(taper(L, w * 1.5, w), 0.014, 0.004), { at: [sx * 0.045, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], rot: [rot[0], 0, 0].map((v, i) => (i ? 0 : v)), scale: [1, 1, 1], step: 0.55 });
    h.add('steel', rod(w * 0.42, L * 0.86, 12), { at: [0, (p[1] + q[1]) / 2 + 0.012, (p[2] + q[2]) / 2], rot, step: 0.6 });
    yield;
  }
  for (const [p, r] of [[[0, 0.12, 0], 0.06], [E, 0.052], [T, 0.04]]) h.add('brass', rod(r, 0.12, 20), { at: p, rot: [0, 0, H], step: 0.65, wear: 1 });
  h.add('rubber', tube([[0.02, 0.14, -0.06], [0.07, 0.42, 0.1], [0.05, 0.56, 0.36], [0.06, 0.4, 0.66], [0, 0.24, 0.88]], 0.013, 40, 8), { step: 0.75, breaks: 0.6 });
  h.add('steel', lathe([[0, 0], [0.03, 0, 1], [0.032, 0.05], [0.016, 0.08], [0.012, 0.17, 1], [0, 0.17]], 16), { at: T, rot: [PI - 0.5, 0, 0], step: 0.8, breaks: 0.8 });
  yield;
  // The nozzle glows, and a half-welded patch hangs in its clamp with the bead still hot.
  h.add('hot', lathe([[0, 0], [0.013, 0, 1], [0.013, 0.02, 1], [0, 0.026]], 12), { at: [0, 0.055, 0.94], rot: [PI - 0.5, 0, 0], step: 0.82 });
  for (const sx of [-1, 1]) h.add('steel', tube([[sx * 0.055, 0.2, 0.86], [sx * 0.1, 0.12, 0.93], [sx * 0.11, 0.02, 1.0]], 0.0085, 14, 7), { step: 0.82, breaks: 0.45 });
  h.add('steel', plate(rrect(0.27, 0.2, 0.02), 0.013, 0.004), { at: [0, 0.0, 1.0], rot: [-0.5, 0, 0], step: 0.84, breaks: 0.45, wear: 1 });
  h.add('copper', plate(rrect(0.17, 0.12, 0.02), 0.01, 0.003), { at: [0, -0.006, 1.011], rot: [-0.5, 0, 0.12], step: 0.86, breaks: 0.45, wear: 1 });
  for (const [x, y, w, d] of [[0, 0.056, 0.17, 0.009], [0.081, 0.012, 0.009, 0.08]]) h.add('hot', box(w, d, 0.008, 0.002), { at: [x - y * 0.12, y * 0.88 - 0.006, 1.013 - y * 0.48], rot: [-0.5, 0, 0.12], step: 0.88, breaks: 0.45 });
  if (level >= 2) h.add('copper', plate(rrect(0.24, 0.2, 0.04), 0.012, 0.004), { at: [0, 0.27, 0.88], rot: [0.9, 0, 0], step: 0.85, breaks: 0.4 });
  if (level >= 3) { h.add('copper', box(0.2, 0.15, 0.16, 0.02, 2), { at: [0, 0.18, -0.15], step: 0.8, breaks: 0.55 }); lamp(h, [0, 0.255, -0.15], 0.95); }
  return { base: yield* b.compile(), head: yield* h.compile(), headPivot: [0, 1.13, 0], tip: [0, 0.055, 0.94] };
}
const taper = (L, a, b) => [[0, -L / 2], [a * 0.7, -L / 2 + 0.02], [a, -L * 0.3], [b, L * 0.4], [b * 0.6, L / 2], [-b * 0.6, L / 2], [-b, L * 0.4], [-a, -L * 0.3], [-a * 0.7, -L / 2 + 0.02]];

// ---------------------------------------------------------------- Mounting plate at every spot
function* pad() {
  const b = new Blueprint('pad'), dark = [0.3, 0.31, 0.34], deck = 0.02; // clear of the cart rails that pass under two of the spots
  b.add('iron', lathe([[0.64, 0], [0.6, 0.03, 1], [0.52, 0.03, 1], [0.5, deck], [0, deck]], 40), { step: 0, tint: dark });
  // The rim is dull from boots, but still the one bright line on the floor that says something can be built here.
  b.add('brass', lathe([[0.58, 0.03], [0.57, 0.037, 1], [0.54, 0.037, 1], [0.53, 0.03]], 40), { step: 0, wear: 1, tint: [0.84, 0.77, 0.62] });
  b.bolts('iron', around(8, 0.475, (c, s) => [c, deck, s], 0.2), [0, 0, 0], { step: 0, tint: [0.6, 0.6, 0.6] }, hexBolt, 0.018);
  // Cast tread: rings of low points, each ring set half a step on so they interlock. Hardly any of the plate is left flat,
  // because a flat plate glares in the low sun whatever it is made of. Two places stay free for the lifting slots.
  const tread = Array.from({ length: 8 }, (_, k) => 0.08 + k * 0.048).flatMap((r, k) => {
    const n = Math.round((2 * PI * r) / 0.084);
    return around(n, r, (x, z) => [x, z], ((k % 2) * PI) / n).filter(([x, z]) => Math.abs(Math.abs(x) - 0.285) > 0.062 || Math.abs(z) > 0.09)
      .map(([x, z]) => lathe([[0.043, 0], [0, 0.015, 1]], 4).rotateY(Math.atan2(x, z)).translate(x, deck, z));
  });
  b.add('iron', tread, { step: 0, tint: [0.42, 0.43, 0.46], wear: 1 });
  for (const x of [-0.285, 0.285]) {
    b.add('iron', lathe([[0.05, 0], [0.046, 0.012, 1], [0.034, 0.012, 1], [0.032, 0.001]], 4).rotateY(PI / 4).scale(1, 1, 1.7), { at: [x, deck, 0], step: 0, tint: dark, wear: 1 });
    b.add('iron', lathe([[0.034, 0.001], [0, 0.001]], 4).rotateY(PI / 4).scale(1, 1, 1.7), { at: [x, deck, 0], step: 0, tint: [0.02, 0.02, 0.02] });
  }
  return { base: yield* b.compile() };
}

// ---------------------------------------------------------------- The Press: where salvage becomes Alloy work
function* press() {
  const b = new Blueprint('press'), r = new Blueprint('pressRam'), w = new Blueprint('pressWheel');
  // Bed: a stepped basalt plinth, cast table and die block with a glowing billet slot.
  b.add('stone', box(1.9, 0.22, 1.5, 0.035, 2), { at: [0, 0.11, 0] });
  b.add('stone', box(1.6, 0.16, 1.24, 0.03, 2), { at: [0.02, 0.3, 0] });
  b.add('iron', box(1.36, 0.34, 0.96, 0.035, 2), { at: [0, 0.55, 0] });
  b.add('iron', box(1.5, 0.09, 1.06, 0.022, 2), { at: [0, 0.76, 0] });
  b.add('steel', box(0.62, 0.12, 0.52, 0.02, 2), { at: [0, 0.865, 0.02] });
  b.add('hot', box(0.3, 0.07, 0.16, 0.012), { at: [0, 0.955, 0.04] });
  b.bolts('steel', row(4, -0.56, 0.56).map((x) => [x, 0.62, 0.48]), [H, 0, 0], {}, hexBolt, 0.03);
  for (const sx of [-1, 1]) {
    // Columns are turned steel with cast sockets; the crosshead sits on collars.
    b.add('steel', rod(0.085, 1.62, 28, 0.012), { at: [sx * 0.52, 1.6, -0.12] });
    b.add('iron', lathe([[0.085, 0.8], [0.17, 0.8], [0.17, 0.86, 1], [0.13, 0.9, 1], [0.12, 0.98], [0.1, 1, 1], [0.085, 1]], 28), { at: [sx * 0.52, 0, -0.12] });
    b.add('brass', lathe([[0.085, 2.0], [0.125, 2.0, 1], [0.125, 2.07, 1], [0.085, 2.07]], 28), { at: [sx * 0.52, 0, -0.12], wear: 1 });
    b.add('iron', hexBolt(0.12), { at: [sx * 0.52, 2.39, -0.12] });
  }
  const head = plate([[-0.8, 0.02], [-0.7, -0.14], [-0.3, -0.18], [-0.2, -0.24], [0.2, -0.24], [0.3, -0.18], [0.7, -0.14], [0.8, 0.02], [0.72, 0.13], [0.3, 0.17], [0.16, 0.24], [-0.16, 0.24], [-0.3, 0.17], [-0.72, 0.13]], 0.42, 0.026);
  b.add('iron', head, { at: [0, 2.26, -0.12] });
  // Maker's plate, with the name of the city cast in.
  b.add('brass', plate(rrect(0.46, 0.15, 0.03), 0.02, 0.005), { at: [0, 2.3, 0.1], wear: 1, tint: [0.5, 0.48, 0.42] });
  b.add('brass', lettering('HESPER', 0.0155), { at: [0, 2.302, 0.113], wear: 0, tint: [1.5, 1.5, 1.4] });
  // The back is worked from too: ribs, a firing door, a valve wheel and a lamp to see by.
  for (const x of [-0.44, -0.15, 0.15, 0.44]) b.add('iron', box(0.05, 0.24, 0.05, 0.01), { at: [x, 2.26, -0.345] });
  b.add('copper', plate(rrect(0.5, 0.26, 0.04), 0.022, 0.006), { at: [0.1, 0.56, -0.488], rot: [0, PI, 0], wear: 1 });
  b.bolts('brass', [-0.11, 0.31].flatMap((x) => [[x, 0.65, -0.5], [x, 0.47, -0.5]]), [-H, 0, 0], {}, rivet, 0.016);
  b.add('iron', box(0.34, 0.3, 0.05, 0.02), { at: [-0.98, 0.24, -0.54] });
  for (const y of [0.17, 0.225, 0.28]) b.add('hot', box(0.22, 0.02, 0.012, 0.004), { at: [-0.98, y, -0.566] });
  b.add('brass', ringTube(0.095, 0.013, 30, 8), { at: [-0.98, 1.06, -0.64], wear: 1 });
  for (const a of [0, PI / 3, (2 * PI) / 3]) b.add('brass', rod(0.008, 0.19, 8), { at: [-0.98, 1.06, -0.64], rot: [0, 0, a], wear: 1 });
  b.add('steel', rod(0.017, 0.14, 12), { at: [-0.98, 1.06, -0.585], rot: [H, 0, 0] });
  b.add('copper', tube([[-0.74, 1.2, -0.42], [-0.5, 1.12, -0.52], [-0.3, 0.98, -0.5], [-0.24, 0.8, -0.44]], 0.03, 30, 12), {});
  lamp(b, [-0.05, 0.805, -0.42]);
  b.bolts('brass', [-0.19, 0.19].flatMap((x) => [[x, 2.345, 0.11], [x, 2.255, 0.11]]), [H, 0, 0], {}, rivet, 0.012);
  b.bolts('steel', [-0.62, -0.5, 0.5, 0.62].map((x) => [x, 2.24, 0.09]), [H, 0, 0], {}, hexBolt, 0.028);
  // Pressure plant: copper boiler, relief stack, gauge and pipe runs on the left.
  b.add('copper', lathe([[0, 0.42], [0.2, 0.44], [0.25, 0.5], [0.26, 0.56], [0.26, 1.28], [0.25, 1.34], [0.18, 1.42], [0.07, 1.46], [0.06, 1.62], [0.09, 1.63, 1], [0.09, 1.66, 1], [0, 1.67]], 36), { at: [-0.98, 0, -0.28] });
  for (const y of [0.6, 0.93, 1.24]) b.add('iron', lathe([[0.26, y - 0.025], [0.272, y - 0.025, 1], [0.272, y + 0.025, 1], [0.26, y + 0.025]], 36), { at: [-0.98, 0, -0.28] });
  b.bolts('brass', [0.68, 0.85, 1.01, 1.16].flatMap((y) => around(12, 0.262, (c, s) => [-0.98 + c, y, -0.28 + s]).filter((p) => p[2] > -0.28)), [H, 0, 0], {}, rivet, 0.011);
  b.add('iron', box(0.5, 0.42, 0.5, 0.03, 2), { at: [-0.98, 0.21, -0.28] });
  b.add('hot', box(0.2, 0.1, 0.02, 0.006), { at: [-0.98, 0.24, -0.028] });
  for (const x of row(4, -1.06, -0.9)) b.add('iron', box(0.016, 0.13, 0.03, 0.004), { at: [x, 0.24, -0.015] });
  b.add('copper', tube([[-0.98, 1.62, -0.28], [-0.98, 1.95, -0.3], [-0.86, 2.28, -0.34], [-0.4, 2.5, -0.3], [-0.05, 2.56, -0.16]], 0.045, 40, 12), {});
  b.add('copper', tube([[-0.74, 0.75, -0.2], [-0.62, 0.72, 0.1], [-0.78, 0.6, 0.3], [-0.72, 0.52, 0.12], [-0.62, 0.5, 0.1]], 0.028, 26, 10), {});
  b.add('brass', lathe([[0, 0], [0.105, 0, 1], [0.115, 0.012, 1], [0.115, 0.045, 1], [0.1, 0.055, 1], [0.092, 0.04], [0, 0.04]], 32), { at: [-0.98, 1.06, -0.02], rot: [H, 0, 0], wear: 1 });
  b.add('ceramic', lathe([[0.092, 0.043], [0, 0.043]], 32), { at: [-0.98, 1.06, -0.02], rot: [H, 0, 0], wear: 0 });
  b.add('iron', box(0.007, 0.07, 0.004, 0.001), { at: [-0.965, 1.085, 0.026], rot: [0, 0, -0.6] });
  // Hopper of scrap on the right and a hand rail for the lever.
  const hop = lathe([[0.17, 0], [0.19, 0, 1], [0.36, 0.42, 1], [0.38, 0.44, 1], [0.34, 0.44], [0.17, 0.03]], 4); hop.rotateY(PI / 4);
  b.add('iron', hop, { at: [1.0, 0.82, -0.2] });
  b.add('iron', box(0.09, 0.84, 0.09, 0.012), { at: [1.16, 0.42, -0.36] });
  b.add('iron', box(0.09, 0.84, 0.09, 0.012), { at: [0.86, 0.42, -0.36] });
  b.add('iron', box(0.42, 0.05, 0.36, 0.01), { at: [1.0, 0.8, -0.2] });
  const scrap = ['steel', 'copper', 'iron', 'brass', 'ceramic', 'steel', 'copper', 'iron', 'ceramic', 'steel'];
  scrap.forEach((m, i) => {
    const a = i * 2.4, q = 0.05 + (i % 4) * 0.045;
    b.add(m, i % 3 ? plate([[-0.09, -0.04], [0.07, -0.07], [0.1, 0.03], [-0.03, 0.08]], 0.016, 0.004) : rod(0.018, 0.2, 9), { at: [1 + Math.cos(a) * q, 1.24 + (i % 3) * 0.03, -0.2 + Math.sin(a) * q], rot: [a, a * 1.7, a * 0.6] });
  });
  lamp(b, [0.62, 0.805, 0.42]);
  // Tool shelf details: tongs and finished ingots stacked at the front.
  for (const [x, y, ry] of [[-0.45, 0.83, 0.1], [-0.45, 0.83, 0], [-0.44, 0.89, 0.25]].filter((_, i) => i !== 1)) b.add('brass', ingot(), { at: [x, y, 0.36], rot: [0, ry, 0], wear: 1 });
  b.add('steel', tube([[0.22, 0.815, 0.47], [0.4, 0.82, 0.44], [0.55, 0.82, 0.3]], 0.011, 14, 7), {});
  b.add('steel', tube([[0.22, 0.815, 0.43], [0.4, 0.825, 0.41], [0.56, 0.825, 0.34]], 0.011, 14, 7), {});

  // Handled every day, so its iron is rubbed greyer than the raw stock.
  for (const p of b.parts) if (p.mat === 'iron') p.tint = [1.7, 1.68, 1.6];

  // Ram: screw, slide and die. Origin at the top of its stroke.
  r.add('steel', rod(0.075, 1.045, 26), { at: [0, 0.467, 0] });
  r.add('steel', row(14, 0.12, 0.92).map((y) => { const g = ringTube(0.078, 0.013, 26, 6); g.rotateX(H + 0.07); g.translate(0, y, 0); return g; }), {});
  r.add('iron', box(0.86, 0.16, 0.2, 0.024, 2), { at: [0, -0.02, 0] });
  for (const sx of [-1, 1]) r.add('brass', lathe([[0.088, -0.12], [0.13, -0.12, 1], [0.13, 0.12, 1], [0.088, 0.12]], 26), { at: [sx * 0.52, -0.02, 0], wear: 1 });
  r.add('iron', box(0.42, 0.16, 0.36, 0.03, 2), { at: [0, -0.17, 0.08] });
  r.add('steel', box(0.32, 0.08, 0.26, 0.012), { at: [0, -0.28, 0.12] });
  r.bolts('steel', [-0.15, 0.15].map((x) => [x, -0.15, 0.26]), [H, 0, 0], {}, hexBolt, 0.022);

  // Capstan on top: weighted bars, plainly a hand press and nothing toothed.
  w.add('iron', lathe([[0, 0], [0.12, 0, 1], [0.13, 0.02, 1], [0.13, 0.12, 1], [0.1, 0.15, 1], [0, 0.16]], 26), {});
  for (const [c, s, a] of around(4, 0.34, (c, s, a) => [c, s, a])) {
    w.add('steel', rod(0.024, 0.5, 12), { at: [c, 0.075, s], rot: [0, -a, H] });
    w.add('iron', lathe([[0, -0.07], [0.05, -0.06], [0.075, -0.02, 1], [0.075, 0.02, 1], [0.05, 0.06], [0, 0.07]], 18), { at: [c * 1.78, 0.075, s * 1.78], rot: [0, 0, 0] });
  }
  return { base: yield* b.compile(), ram: yield* r.compile(), wheel: yield* w.compile() };
}
/** Raised capitals built from bars on a 2 by 4 grid, centred on the origin. */
function lettering(word, u) {
  const P = [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 2], [2, 2, 0, 2]];
  const FONT = {
    H: [[0, 0, 0, 4], [2, 0, 2, 4], [0, 2, 2, 2]], E: [[0, 0, 0, 4], [0, 4, 2, 4], [0, 2, 1.6, 2], [0, 0, 2, 0]],
    S: [[2, 4, 0, 4], [0, 4, 0, 2], [0, 2, 2, 2], [2, 2, 2, 0], [2, 0, 0, 0]], P, R: [...P, [0.7, 2, 2, 0]],
  };
  const pitch = 3.4, x0 = -((word.length - 1) * pitch + 2) / 2;
  return [...word].flatMap((ch, i) => FONT[ch].map(([x1, y1, x2, y2]) => {
    const g = box((Math.hypot(x2 - x1, y2 - y1) + 0.5) * u, 0.5 * u, 0.01, 0.002);
    g.rotateZ(Math.atan2(y2 - y1, x2 - x1));
    return g.translate((x0 + i * pitch + (x1 + x2) / 2) * u, ((y1 + y2) / 2 - 2) * u, 0);
  }));
}
function ingot() {
  const g = box(0.2, 0.055, 0.09, 0.008), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.86); p.setZ(i, p.getZ(i) * 0.72); }
  return g;
}

const BUILDERS = { barricade, turret, snare, bell, mender, pad, press };
/** Models that are partly shaped. */
const begun = new Map();
function advance(key, type, level) {
  if (!begun.has(key)) begun.set(key, BUILDERS[type](level));
  const { done, value } = begun.get(key).next();
  if (done) { cache.set(key, value); begun.delete(key); }
}
export function model(type, level = 1) {
  const key = type + level;
  while (!cache.has(key)) advance(key, type, level);
  return cache.get(key);
}
/** Works for about `ms` on the models in `list`, pairs of [type, level]. Returns true once all of them are ready. */
export function prepare(list, ms) {
  const end = performance.now() + ms;
  for (const [type, level] of list) {
    while (!cache.has(type + level)) {
      if (performance.now() >= end) return false;
      advance(type + level, type, level);
    }
  }
  return true;
}
