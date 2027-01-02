/**
 * The Warden: a pressure-hardened salvage diver, modelled entirely in code (see geo.js for the kit).
 * buildWarden(ctx, { variant }) -> rig { root, tilt, mesh, under, visor, decals, bones, rest, socket, setFade, setHeat }.
 * Undersuit and armour are separate skinned meshes on one skeleton, so a sourced body could replace the undersuit.
 * With the visor and the stencils that makes four draw calls per pass.
 */
import * as THREE from 'three';
import {
  DEG, MeshBuilder, Loft, Path, around, bevel, block, bolt, clamp, disc, fitting, flatMap, frameAt, grid, hose, join,
  lathe, lerp, mirror, outline, place, plate, range, rect, ring, ringOf, rivet, seat, smooth, strapProfile, sweep, xf,
} from './geo.js';
import { ARM_MATRIX, FINGERS, SHOULDER, UPPER_ARM, WRIST, createBones } from './skeleton.js';
import { DECALS, SHADES, SURF, decalMaterial, loadTextures, paintDecals, suitMaterial, visorMaterial } from './surface.js';
import { breath } from '../core/breath.js';
import { pressureGlass, runner, liner, handwheel } from './plates.js';
import { jacketSleeve, jacketFlank, copperVane } from './suit.js';

const V = THREE.Vector3;
const v = (x, y, z) => new V(x, y, z);
const UNDER = { under: true };

// Preserve the cut pattern in metres. On the jacket the edge mask records
// pressure at the webbing and the adjacent damp margin.
function pattern(g, edge) {
  const { position, uv } = g.attributes, e = new Float32Array(position.count);
  for (let i = 0; i < e.length; i++) e[i] = edge(position.getY(i), position.getZ(i));
  return { p: position.array, i: g.index.array, uv: uv.array, e };
}

export const VARIANTS = {
  voss: { stripe: 0xe0a032, name: 'VOSS', number: '07', tint: 1 },
  tern: { stripe: 0x4f8a7c, name: 'TERN', number: '12', tint: 1.12 },
  hale: { stripe: 0xb9b3a2, name: 'HALE', number: '31', tint: 0.9 },
};

// ---------------------------------------------------------------- skin rules

const torsoSkin = (x, y) => {
  const a = smooth(1.02, 1.17, y), b = smooth(1.18, 1.35, y);
  return [['hips', 1 - a], ['spine', a * (1 - b)], ['chest', b]];
};
const armAxis = v(0, -1, 0).transformDirection(ARM_MATRIX);
const alongArm = (x, y, z) => (x - SHOULDER.x) * armAxis.x + (y - SHOULDER.y) * armAxis.y + (z - SHOULDER.z) * armAxis.z;
const armSkin = (x, y, z) => {
  const s = alongArm(x, y, z), c = 1 - smooth(-0.07, 0.035, s), e = smooth(UPPER_ARM - 0.045, UPPER_ARM + 0.045, s);
  return [['clavicleL', c], ['upperArmL', (1 - c) * (1 - e)], ['lowerArmL', e]];
};
const wristSkin = (x, y, z) => { const h = smooth(-0.03, 0.022, alongArm(x, y, z) + WRIST); return [['lowerArmL', 1 - h], ['handL', h]]; };
const legSkin = (x, y) => {
  const k = 1 - smooth(0.475, 0.59, y), h = smooth(0.9, 1.02, y), f = 1 - smooth(0.1, 0.19, y);
  return [['hips', h], ['upperLegL', (1 - k) * (1 - h)], ['lowerLegL', k * (1 - f)], ['footL', k * f]];
};
const footSkin = (x, y, z) => { const t = smooth(0.06, 0.115, z); return [['footL', 1 - t], ['toeL', t]]; };

// ---------------------------------------------------------------- shared shapes

/** A closed shell over a loft. `prof` lists [metres along, height] from the far end to the near end. */
function cuff(loft, prof, nu = 40, { r = 0.0016, lump = null } = {}) {
  const pr = bevel(prof, r, { seg: 2 });
  return grid((u, j) => {
    const q = pr[j], th = u % (Math.PI * 2), p = loft.at(th, q[0] / loft.length, q[1] + (lump ? lump(th, q[0]) : 0));
    return [p.x, p.y, p.z, q[2]];
  }, around(nu), pr.map((_, j) => j));
}

/** Strap wrapped round a loft at t, riding h above it. */
function band(loft, t, w, thick, h = 0.001, n = 28) {
  const pts = around(24).slice(0, -1).map((a) => loft.at(a, t, h));
  const c = loft.section(t).c, path = new Path(pts, { closed: true, up: (p) => v(p.x - c[0], p.y - c[1], p.z - c[2]) });
  return sweep(path, strapProfile(w, thick), n);
}

/** Accordion joint seal. */
function bellows(loft, y0, y1, ribs, h0, h1, nu = 26) {
  const pr = [];
  for (let i = 0; i <= ribs * 4; i++) {
    const f = i / (ribs * 4), s = Math.sin(f * ribs * Math.PI);
    pr.push([lerp(y0, y1, f), lerp(h0, h1, s * s) * (0.6 + 0.4 * Math.sin(f * Math.PI)), Math.abs(s) > 0.93 ? 0.5 : 0]);
  }
  return grid((u, j) => { const p = loft.at(u % (Math.PI * 2), pr[j][0], pr[j][1]); return [p.x, p.y, p.z, pr[j][2]]; }, around(nu), pr.map((_, j) => j));
}

function buckle(m, w = 0.034, h = 0.03) {
  return join(
    plate(flatMap(m), rect(w, h, 0.005, 0.02), { t: 0.006, b: 0.0012, loops: 1, face: [[0.005, -0.003]] }),
    xf(lathe([[0.0028, -w * 0.36, 0], [0.0028, w * 0.36, 0]], 8, { capStart: true, capEnd: true }), m.clone().multiply(place([0, 0, 0.004], [0, 0, 90]))),
  );
}

/** Toggle latch: base, lever and a hook. */
function latch(map, x, y, h, len = 0.034) {
  const p = map(x, y, h), dx = map(x + 0.004, y, h).sub(p).normalize(), n = map(x, y, h + 0.01).sub(p).normalize();
  const yy = new V().crossVectors(n, dx).normalize();
  const m = new THREE.Matrix4().makeBasis(new V().crossVectors(yy, n), yy, n).setPosition(p);
  // Turned on its side so the lever pulls the two shells together.
  m.multiply(place([0, 0, 0], [0, 0, 90]));
  const at = (a, b, c, r = [0, 0, 0]) => m.clone().multiply(place([a, b, c], r));
  return join(
    block(at(0, 0, 0), 0.02, len, 0.004, { r: 0.003 }),
    block(at(0, -len * 0.08, 0.008, [-5, 0, 0]), 0.013, len * 0.8, 0.0035, { r: 0.003 }),
    xf(lathe([[0.004, -0.012, 0], [0.004, 0.012, 0]], 8, { capStart: true, capEnd: true }), at(0, len * 0.36, 0.006, [0, 0, 90])),
  );
}

const scatter = (map, pts, s, h = 0) => join(pts.map(([x, y]) => seat(map, s, x, y, h)));

// ---------------------------------------------------------------- torso

const TORSO = new Loft([
  { t: 0, c: [0, 0.9, -0.005], rx: 0.1882, rf: 0.1338, rb: 0.1498, n: 2.3 },
  { t: 0.15, c: [0, 1.0, -0.005], rx: 0.2016, rf: 0.1391, rb: 0.1605, n: 2.3 },
  { t: 0.3, c: [0, 1.1, -0.004], rx: 0.1859, rf: 0.1338, rb: 0.1412, n: 2.3 },
  { t: 0.45, c: [0, 1.2, -0.004], rx: 0.1904, rf: 0.1434, rb: 0.1434, n: 2.4 },
  { t: 0.67, c: [0, 1.34, -0.008], rx: 0.256, rf: 0.1724, rb: 0.1669, n: 2.5 },
  { t: 0.85, c: [0, 1.46, -0.01], rx: 0.25, rf: 0.158, rb: 0.1614, n: 2.5 },
  { t: 1, c: [0, 1.56, -0.006], rx: 0.1288, rf: 0.1177, rb: 0.1177, n: 2.1 },
]);
const torsoT = (y) => (y - 0.9) / 0.66;

const CUIRASS = new Loft([
  { t: 0, c: [0, 1.17, -0.004], rx: 0.2215, rf: 0.1675, rb: 0.1654, n: 2.7 },
  { t: 0.35, c: [0, 1.3, -0.006], rx: 0.284, rf: 0.21, rb: 0.1944, n: 2.8 },
  { t: 0.68, c: [0, 1.42, -0.008], rx: 0.292, rf: 0.206, rb: 0.1987, n: 2.8 },
  { t: 1, c: [0, 1.54, -0.006], rx: 0.222, rf: 0.155, rb: 0.1594, n: 2.4 },
]);
const cuT = (y) => (y - 1.17) / 0.37;

/** Where the collar ring sits. */
const GORGET = place([0, 1.545, 0], [9, 0, 0], [1.08, 1, 1]), GORGET_INV = GORGET.clone().invert();
/** Cloth stays under the collar's rolled edge, so its border is the edge of the ring and never a cut through it. */
function tuck(s) {
  const p = v(0, 0, 0);
  for (let k = 0; k < s.p.length; k += 3) {
    p.fromArray(s.p, k).applyMatrix4(GORGET_INV);
    const r = Math.hypot(p.x, p.z), top = -0.064 + 0.13 * smooth(0.238, 0.31, r);
    if (r > 0.145 && p.y > top) { p.y = top; p.applyMatrix4(GORGET).toArray(s.p, k); }
  }
  return s;
}

function torso(b) {
  const folds = (th, t) => 0.004 * Math.sin(t * 46 + Math.sin(th * 3) * 1.7) * smooth(0.1, 0.3, t) * (1 - smooth(0.4, 0.62, t));
  b.add(tuck(TORSO.mesh(28, 22, { disp: folds, t1: 0.97 })), SURF.quilt, torsoSkin, UNDER);

  // Breastplate: one forged piece with a rolled rim, a recessed field and a blunt keel.
  const front = CUIRASS.map(90, cuT(1.345), { flat: 0.28 });
  const fm = (x, y, h) => front(x, y, h + 0.016 * Math.exp(-((x / 0.05) ** 2)) * smooth(-0.17, -0.02, y));
  const breast = outline([[-0.182, 0.135], [-0.1, 0.155], [0.1, 0.155], [0.182, 0.135], [0.206, 0.02], [0.172, -0.09], [0.07, -0.158], [-0.07, -0.158], [-0.172, -0.09], [-0.206, 0.02]], 0.022, 0.018);
  b.add(plate(fm, breast, { t: 0.014, b: 0.0028, crown: 0.006, loops: 7, back: true, face: [[0.012, 0.0022], [0.018, 0.0022, 1], [0.021, -0.0015]] }), SURF.plate, 'chest');
  // Bolted upper yoke over the breastplate, and a sternum service cover.
  const ym = (x, y, h) => fm(x, y + 0.118, h + 0.013);
  b.add(plate(ym, outline([[-0.13, -0.022], [-0.06, -0.044], [0.06, -0.044], [0.13, -0.022], [0.145, 0.034], [-0.145, 0.034]], 0.012, 0.018), { t: 0.011, b: 0.0024, loops: 3, face: [[0.012, 0], [0.014, -0.002]] }), SURF.plateDark, 'chest');
  b.add(scatter(ym, [[-0.115, 0.008], [-0.06, -0.016], [0, -0.02], [0.06, -0.016], [0.115, 0.008]], bolt(0.0058, 0.006), 0.001), SURF.steel, 'chest');
  const seatAt = front(0, -0.025, 0.03), cm = (x, y, h) => v(-x, seatAt.y + y, seatAt.z + h - 0.9 * x * x);
  b.add(plate((x, y, h) => cm(x, y, h - 0.01), rect(0.07, 0.07, 0.008, 0.02), { t: 0.022, b: 0.002, loops: 1 }), SURF.iron, 'chest');
  b.add(plate(cm, outline([[-0.04, -0.05], [0.04, -0.05], [0.05, 0], [0.04, 0.05], [-0.04, 0.05], [-0.05, 0]], 0.008, 0.016), { t: 0.012, b: 0.002, loops: 2, face: [[0.008, 0], [0.01, -0.002]] }), SURF.brass, 'chest');
  b.add(scatter(cm, [[-0.033, 0.04], [0.033, 0.04], [-0.033, -0.04], [0.033, -0.04]], bolt(0.0036, 0.004)), SURF.steel, 'chest');
  const rv = [];
  for (const s of [-1, 1]) for (let k = 0; k < 7; k++) rv.push([s * lerp(0.176, 0.082, smooth(0.25, 1, k / 6)), lerp(0.055, -0.138, k / 6)]);
  b.add(scatter(fm, rv, rivet(0.0046), 0.0018), SURF.steel, 'chest');

  // Abdomen: overlapping lames, front and back, each skinned to its own height so they telescope.
  const cage = new Loft([
    { t: 0, c: [0, 0.98, -0.004], rx: 0.212, rf: 0.162, rb: 0.17, n: 2.5 },
    { t: 0.5, c: [0, 1.1, -0.004], rx: 0.2, rf: 0.155, rb: 0.16, n: 2.5 },
    { t: 1, c: [0, 1.22, -0.004], rx: 0.213, rf: 0.167, rb: 0.164, n: 2.6 },
  ]);
  for (let k = 0; k < 3; k++) {
    const y = 1.075 + k * 0.052, skin = () => torsoSkin(0, y);
    for (const [deg, w] of [[90, 0.128 + k * 0.008], [270, 0.12]]) {
      const m = cage.map(deg, (y - 0.98) / 0.24, { h: 0.006 + k * 0.005 });
      const o = outline([[-w, 0.026], [w, 0.026], [w + 0.008, -0.012], [w * 0.55, -0.036], [-w * 0.55, -0.036], [-w - 0.008, -0.012]], 0.009, 0.02);
      b.add(plate(m, o, { t: 0.007, b: 0.0018, loops: 3, face: [[0.01, 0], [0.0115, -0.0016]] }), k % 2 ? SURF.plateDark : SURF.plate, skin);
      b.add(scatter(m, [[-w + 0.012, 0.006], [w - 0.012, 0.006]], rivet(0.005)), SURF.steel, skin);
    }
  }

  // Back plate; the heat exchanger bolts on to it.
  const back = CUIRASS.map(270, cuT(1.35), { flat: 0.35 });
  // Two more lames lie under it and only slide into view when she bends, so her back never opens.
  for (const [y, h] of [[1.229, -0.011], [1.281, -0.02]]) {
    b.add(plate(CUIRASS.map(270, cuT(y), { flat: 0.35, h }), outline([[-0.15, 0.034], [0.15, 0.034], [0.156, -0.02], [0.1, -0.046], [-0.1, -0.046], [-0.156, -0.02]], 0.01, 0.03), { t: 0.006, b: 0.0018, loops: 1 }), y > 1.25 ? SURF.plateDark : SURF.plate, () => torsoSkin(0, y));
  }
  const bp = outline([[-0.15, 0.15], [0.15, 0.15], [0.19, 0.05], [0.175, -0.1], [0.08, -0.17], [-0.08, -0.17], [-0.175, -0.1], [-0.19, 0.05]], 0.022, 0.018);
  b.add(plate(back, bp, { t: 0.014, b: 0.0028, crown: 0.004, loops: 6, back: true, face: [[0.012, 0.002], [0.018, 0.002, 1], [0.021, -0.0015]] }), SURF.plate, 'chest');
  const br = [];
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) br.push([s * lerp(0.176, 0.09, smooth(0.35, 1, k / 5)), lerp(0.03, -0.15, k / 5)]);
  b.add(scatter(back, br, rivet(0.0046), 0.0018), SURF.steel, 'chest');

  // Shoulder gussets: a padded cap from the side of the chest into the sleeve, so the armhole stays shut at any reach.
  const cap = new Loft([
    { t: 0, c: [0.14, 1.4, -0.012], rx: 0.05, rf: 0.05, rb: 0.05, n: 2.3 }, { t: 0.45, c: [0.25, 1.474, -0.014], rx: 0.098, rf: 0.104, rb: 0.104, n: 2.2 },
    { t: 0.8, c: [0.312, 1.484, -0.015], rx: 0.087, rf: 0.095, rb: 0.098 }, { t: 1, c: [0.35, 1.482, -0.015], rx: 0.04, rf: 0.045, rb: 0.045 },
  ]);
  b.both(tuck(cap.mesh(18, 9, { capEnd: true, disp: (th, t) => 0.0035 * Math.sin(t * 26 + Math.sin(th * 2)) })), SURF.quilt, (x) => { const c = smooth(0.245, 0.33, x), u = 0.75 * smooth(0.25, 0.35, x); return [['chest', 1 - c], ['clavicleL', c * (1 - u)], ['upperArmL', c * u]]; }, UNDER);

  // Padded flank gussets close the gap between front and back plates.
  b.both(pattern(jacketFlank(), (y) => 1 - smooth(0.014, 0.034, Math.min(Math.abs(y - 1.235), Math.abs(y - 1.315)))), SURF.quilt, 'chest', UNDER);
  // Flank: two webbing straps with buckles over the open side.
  for (const y of [1.235, 1.315]) {
    const pts = range(-52, 52, 8).map((d) => CUIRASS.at(d * DEG, cuT(y), 0.004));
    b.both(sweep(new Path(pts, { up: (p) => v(p.x, 0, p.z) }), strapProfile(0.03, 0.004), 12), SURF.web, 'chest');
    const m = CUIRASS.map(0, cuT(y), { h: 0.008 }), p = m(0, 0, 0), n = m(0, 0, 0.01).sub(p).normalize();
    b.both(buckle(frameAt(p, v(0, 1, 0), n), 0.036, 0.038), SURF.steel, 'chest');
  }

  // Shoulder harness: bolted to both plates and made fast under the collar's rolled edge.
  const lay = (map, x, y, h) => { const p = map(x, y, h); p.x = Math.abs(p.x); return p; };
  // The right one comes down nearer the middle, clear of a stock in the shoulder.
  for (const [x, turn] of [[0.12, (s) => s], [0.082, mirror]]) {
  const roll = (at, s) => v(at / 1.08, -0.044, s * Math.sqrt(0.216 ** 2 - (at / 1.08) ** 2)).applyMatrix4(GORGET);
  for (const [hp, n] of [[[lay(back, 0.118, 0.06, 0.006), lay(back, 0.12, 0.12, 0.007), roll(0.122, -1)], 6], [[roll(x, 1), lay(front, x, 0.12, 0.02), lay(front, x, 0.09, 0.0165), lay(front, x, 0.06, 0.011), lay(front, x - 0.002, 0.02, 0.006)], 13]]) b.add(turn(sweep(new Path(hp, { up: (p) => v(p.x * 0.2, (p.y - 1.36) * 0.3, p.z) }), strapProfile(0.042, 0.006), n)), SURF.web, 'chest');
  for (const [map, y, at] of [[front, 0.02, x - 0.002], [back, 0.06, 0.118]]) {
    const p = lay(map, at, y, 0.006), n = lay(map, at, y, 0.02).sub(p).normalize(), f = frameAt(p, v(0, 1, 0), n);
    b.add(turn(block(f.clone().multiply(place([0, 0, 0.007])), 0.056, 0.034, 0.012, { r: 0.006 })), SURF.steel, 'chest');
    b.add(turn(join([-0.019, 0.019].map((k) => xf(bolt(0.005, 0.005), f.clone().multiply(place([k, 0, 0.007], [90, 0, 0])))))), SURF.iron, 'chest');
  }
  const bp0 = lay(front, x, 0.09, 0.02), bn = lay(front, x, 0.09, 0.04).sub(bp0).normalize();
  b.add(turn(buckle(frameAt(bp0, v(0, 1, 0), bn), 0.05, 0.036)), SURF.brass, 'chest');
  }
}
// ---------------------------------------------------------------- collar and helmet

// An upturned hull: sides that lean in, a crown that runs back in one long curve and a blunt prow under the slot.
const HELMET = new Loft([
  { t: 0, c: [0, 1.632, 0.002], rx: 0.1, rf: 0.112, rb: 0.108, n: 2.7 },
  { t: 0.15, c: [0, 1.682, 0.004], rx: 0.119, rf: 0.146, rb: 0.126, n: 2.7 },
  { t: 0.36, c: [0, 1.752, 0.006], rx: 0.131, rf: 0.168, rb: 0.144, n: 2.9 },
  { t: 0.55, c: [0, 1.818, 0.006], rx: 0.135, rf: 0.166, rb: 0.152, n: 3.1 },
  { t: 0.7, c: [0, 1.868, 0.0], rx: 0.12, rf: 0.142, rb: 0.156, n: 2.6 },
  { t: 0.81, c: [0, 1.9, -0.012], rx: 0.1, rf: 0.116, rb: 0.144, n: 2.4 },
  { t: 0.91, c: [0, 1.916, -0.026], rx: 0.07, rf: 0.08, rb: 0.108, n: 2.2 },
  { t: 1, c: [0, 1.921, -0.034], rx: 0.004, rf: 0.004, rb: 0.004, n: 2 },
]);
/** Height on the helmet, on a nominal 1.628 to 1.998 scale that is independent of the final proportions. */
const helT = (y) => (y - 1.628) / 0.37;
const SLIT = { y: 1.812, half: 0.0165, span: 61 * DEG, R: 0.148 };

function collarAndHelmet(b) {
  // Gorget: a low forged ring, higher at the nape, closed by three over-centre clamps.
  const cm = GORGET;
  b.add(xf(lathe([[0.15, -0.03, 0], [0.2, -0.026], [0.205, -0.012], [0.182, 0.03], [0.168, 0.034], [0.146, 0.026], [0.139, -0.02, 0]], 72, { r: 0.003 }), cm), SURF.brass, 'chest');
  b.add(xf(lathe([[0.194, -0.04, 0], [0.208, -0.036], [0.208, -0.028], [0.194, -0.024, 0]], 52, { r: 0.002 }), cm), SURF.rubber, 'chest');
  b.add(xf(lathe([[0.196, -0.05, 0], [0.214, -0.056, 0.006], [0.229, -0.048, 0.008], [0.231, -0.034, 0.008], [0.219, -0.024, 0.006], [0.198, -0.026, 0]], 62), cm), SURF.hideDark, 'chest');
  const clamp3 = join(
    block(place([0.197, 0.0, 0], [0, 90, 0]), 0.052, 0.04, 0.012, { r: 0.005 }),
    block(place([0.206, 0.003, 0], [0, 90, 0]), 0.03, 0.052, 0.008, { r: 0.004 }),
    xf(lathe([[0.0055, -0.03, 0], [0.0055, 0.03, 0]], 10, { capStart: true, capEnd: true }), place([0.203, -0.016, 0], [90, 0, 0])),
  );
  for (const a of [40, 140, 270]) b.add(xf(xf(clamp3, place([0, 0, 0], [0, -a, 0])), cm), SURF.steel, 'chest');
  b.add(xf(lathe([[0.158, 0.002, 0], [0.146, 0.02], [0.126, 0.018], [0.088, -0.012, 0]], 40, { r: 0.006 }), cm), SURF.rubber, 'chest', UNDER);  const neck = new Loft([{ t: 0, c: [0, 1.56, 0], rx: 0.124 }, { t: 0.5, c: [0, 1.605, 0.001], rx: 0.114 }, { t: 1, c: [0, 1.65, 0.003], rx: 0.109 }]);
  b.add(bellows(neck, 0, 1, 4, 0, 0.012, 30), SURF.rubber, (x, y) => { const h = smooth(1.58, 1.64, y); return [['chest', 1 - h], ['head', h]]; }, UNDER);

  // Shell with the visor slot cut in: columns and rows crowd round the slot so its lip has real bevels.
  const c = 90 * DEG, marks = [-0.0035, -0.0015, 0, 0.003, 0.007, 0.009, 0.0115];
  const us = around(30).concat([-1, 1].flatMap((s) => marks.map((m) => c + s * (SLIT.span + m / SLIT.R)))).sort((p, q) => p - q);
  const vs = range(0, 1, 14).concat([-1, 1].flatMap((s) => marks.map((m) => helT(SLIT.y + s * (SLIT.half + m))))).sort((p, q) => p - q);
  const sd = (u, y) => {
    const r = 0.007, dx = (Math.abs(u - c) - SLIT.span) * SLIT.R + r, dy = Math.abs(y - SLIT.y) - SLIT.half + r;
    return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - r;
  };
  b.add(grid((u, t) => {
    const d = sd(u, 1.628 + t * 0.37);
    const h = d < 0.007 ? lerp(-0.03, 0.005, smooth(-0.0036, 0.0005, d)) : 0.005 * (1 - smooth(0.007, 0.0092, d));
    const p = HELMET.at(u % (Math.PI * 2), t, h);
    return [p.x, p.y, p.z, d > -0.002 && d < 0.0095 ? 1 : 0];
  }, us, vs), SURF.plate, 'head');

  // Brow: a heavy visor that runs straight across and juts over the slot, with swept-back ends.
  // Built straight from the slot's own line, so it stays flat and hard: a shallow chevron in plan with a square lip.
  const browAt = (u, r) => { const p = HELMET.at(u, helT(1.846), r); p.y = 1.846; return p; };
  const reach = range(90 - 68, 90 + 68, 18).map((d) => { const e = Math.abs(d - 90) / 68, p = browAt(d * DEG, 0.004); p.y += 0.004 + 0.012 * e * e; return p; });
  b.add(sweep(new Path(reach, { up: (p) => v(p.x, 0, p.z) }), bevel([[-0.031, -0.006], [-0.027, 0.006], [-0.006, 0.019], [0.007, 0.019], [0.007, -0.006]], 0.0025, { closed: true, seg: 1 }), 40, { scale: (t) => 0.62 + 0.38 * Math.sin(Math.PI * t) ** 0.6 }), SURF.plateDark, 'head');
  // Face: two flat cheek plates that meet at a prow, with a vertical breather slot down the join.
  const prow = (x) => 0.02 * Math.max(0, 1 - Math.abs(x) / 0.105);
  const face = HELMET.map(90, helT(1.722), { h: 0.007, flat: 0.45 });
  for (const s of [-1, 1]) {
    const o = outline([[s * 0.011, 0.054], [s * 0.142, 0.056], [s * 0.15, 0.018], [s * 0.098, -0.05], [s * 0.034, -0.062], [s * 0.022, -0.056]], 0.007, 0.014);
    b.add(plate((x, y, h) => face(x, y, h + prow(x)), o, { t: 0.016, b: 0.0028, loops: 4, face: [[0.01, 0], [0.012, -0.0024]] }), SURF.plate, 'head');
    // Three raked breather cuts on each cheek.
    for (let k = 0; k < 3; k++) {
      const x0 = s * (0.044 + k * 0.021), y0 = 0.012 - k * 0.007;
      b.add(plate((x, y, h) => face(x + x0 + s * y * 0.45, y + y0, h + prow(x + x0) - 0.001), rect(0.0085, 0.046 - k * 0.006, 0.003, 0.012), { t: 0.004, b: 0.001, loops: 1 }), SURF.iron, 'head');
    }
    b.add(scatter((x, y, h) => face(x, y, h + prow(x)), [[s * 0.128, 0.04]], bolt(0.0062, 0.005), 0.001), SURF.steel, 'head');
  }
  // The prow itself: one broad forged rib in the same steel, so the slot stays the only opening in the face.
  b.add(plate((x, y, h) => face(x, y, h + prow(x) + 0.004), outline([[-0.024, 0.05], [0.024, 0.05], [0.03, 0.01], [0.014, -0.066], [-0.014, -0.066], [-0.03, 0.01]], 0.004, 0.012), { t: 0.02, b: 0.0036, loops: 3 }), SURF.plate, 'head');

  // Crown: the shell runs over unbroken, like an upturned hull. A keel is riveted along the middle from brow to nape and
  // one lapped strake lies either side of it, following the same curve.
  const over = [...range(0.66, 0.94, 5).map((t) => [90, t]), ...range(0.94, 0.5, 8).map((t) => [270, t])].map(([d, t]) => HELMET.at(d * DEG, helT(1.628) + t, 0.002).setX(0));
  b.add(sweep(new Path(over, { up: (q) => v(0, q.y - 1.77, q.z) }), bevel([[-0.03, -0.004], [-0.027, 0.006], [-0.011, 0.009], [-0.007, 0.021], [0.007, 0.021], [0.011, 0.009], [0.027, 0.006], [0.03, -0.004]], 0.002, { closed: true, seg: 1 }), 24, { scale: (t) => 0.72 + 0.28 * Math.sin(Math.PI * t) ** 0.5 }), SURF.plateDark, 'head');
  for (const s of [-1, 1]) {
    const strake = HELMET.map(90 - s * 74, 0.7, { h: 0.0015 });
    b.add(plate((x, y, h) => strake(x * (1 - 1.6 * Math.max(0, y)), y, h), outline([[-0.098, -0.026], [0.07, -0.034], [0.082, 0.004], [0.05, 0.034], [-0.066, 0.036], [-0.1, 0.01]], 0.012, 0.014), { t: 0.007, b: 0.002, loops: 3, face: [[0.007, 0], [0.0085, -0.0012]] }), SURF.plate, 'head');
    b.add(scatter((x, y, h) => strake(x * (1 - 1.6 * Math.max(0, y)), y, h), [[-0.084, -0.012], [-0.03, -0.018], [0.024, -0.021], [0.066, -0.018]], rivet(0.0042), 0.001), SURF.steel, 'head');
  }

  // Seam where the helm drops into the gorget.
  const y0 = helT(1.655) * HELMET.length, y1 = helT(1.676) * HELMET.length;
  b.add(cuff(HELMET, [[y0, -0.002], [y0, 0.009], [y1, 0.009], [y1, -0.002]], 60, { r: 0.002 }), SURF.plateDark, 'head');

  // Ear plates: long hexagons raked back, each with a pressure latch.
  const em = HELMET.map(-8, helT(1.775), { h: 0.006, flat: 0.55 });
  const ear = outline([[-0.062, 0.012], [-0.034, 0.05], [0.05, 0.036], [0.066, -0.006], [0.034, -0.05], [-0.044, -0.034]], 0.007, 0.014);
  b.both(plate(em, ear, { t: 0.012, b: 0.0026, loops: 3, face: [[0.008, 0], [0.0098, -0.002]] }), SURF.plateDark, 'head');
  b.both(latch(em, 0.004, 0, 0.003, 0.04), SURF.steel, 'head');
  // Nape: overlapping guard plates in place of a crest.
  for (let k = 0; k < 3; k++) {
    const nm = HELMET.map(270, helT(1.836 - k * 0.054), { h: 0.005 + k * 0.0045, flat: 0.3 }), w = 0.112 - k * 0.006;
    b.add(plate(nm, outline([[-w, 0.026], [w, 0.026], [w + 0.01, -0.016], [w * 0.4, -0.034], [-w * 0.4, -0.034], [-w - 0.01, -0.016]], 0.008, 0.016), { t: 0.009, b: 0.0022, loops: 3, face: [[0.008, 0], [0.0098, -0.0016]] }), k % 2 ? SURF.plateDark : SURF.plate, 'head', { paint: k === 0 ? (x, y) => (y - 1.801) / 0.008 : null });
  }  // Cheek regulator on the left with a short hose down to the chest.
  const cheek = frameAt(HELMET.at(38 * DEG, helT(1.7), 0.004), HELMET.normal(38 * DEG, helT(1.7)).add(v(0, -0.35, 0)));
  b.add(xf(lathe([[0.033, -0.012, 0], [0.033, 0.01], [0.028, 0.014], [0.028, 0.024], [0.022, 0.03], [0.012, 0.03], [0.01, 0.026], [0.0001, 0.026, 0]], 28), cheek), SURF.brass, 'head');
  b.add(xf(ringOf(block(place([0.028, 0.019, 0], [0, 90, 0]), 0.004, 0.009, 0.003, { r: 0.001 }), 14, 0), cheek), SURF.steel, 'head');
}

function visorGeometry(index) {
  const g = pressureGlass(), n = g.attributes.position.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) { si[k * 4] = index.head; sw[k * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}

// ---------------------------------------------------------------- heat exchanger

const PACK = v(0, 1.365, -0.276);
/** Curved cowl over the top header; also carries the stencilled number. */
const cowlMap = (r0) => (x, y, h) => {
  const a = y / 0.062 + 0.55, r = r0 + h;
  return v(PACK.x + x, PACK.y + 0.165 + Math.sin(a) * r, PACK.z - 0.004 - Math.cos(a) * r);
};

function exchanger(b) {
  const at = (x, y, z, r) => place([PACK.x + x, PACK.y + y, PACK.z + z], r);
  b.add(block(at(0, 0, 0.062, [0, 180, 0]), 0.31, 0.38, 0.016, { r: 0.028, step: 0.03, face: [[0.01, 0.003], [0.018, 0.003, 1], [0.021, 0]] }), SURF.plateDark, 'chest');
  for (const x of [-0.1, 0.1]) for (const y of [-0.12, 0.12]) b.add(xf(lathe([[0.017, 0, 0], [0.017, 0.045, 0]], 8), at(x, y, 0.05, [90, 0, 0])), SURF.iron, 'chest');

  // Two fin banks over vertical tubes, either side of the pressure flask. A few fins are bent.
  const fin = pattern(copperVane(), (y, z) => smooth(0.04, 0.065, -z));
  const N = 11;
  for (const s of [-1, 1]) {
    for (let k = 0; k < N; k++) {
      const y = lerp(-0.118, 0.118, k / (N - 1)), bent = Math.sin(k * 7.3 + s) * (k % 6 === 2 ? 1.6 : 0.3);
      const m = at(s * 0.088, y, -0.004, [8 + bent, 0, bent * 0.8]).multiply(place([0, 0, 0], [0, 0, 0], [s, 1, 1]));
      b.add(xf(fin, m), SURF.copper, 'chest', { tint: 0.96 + 0.3 * ((k * 0.618) % 1) });
    }
    for (const [x, z] of [[-0.024, -0.024], [0.024, -0.024], [-0.024, 0.02], [0.024, 0.02]]) {
      b.add(xf(lathe([[0.0085, -0.15, 0], [0.0085, 0.15, 0]], 8), at(s * 0.088 + x, 0, z)), SURF.brass, 'chest');
    }
    b.add(block(at(s * 0.158, 0, 0.004, [0, s * 90, 0]), 0.096, 0.33, 0.01, { r: 0.014, step: 0.03, face: [[0.012, 0], [0.0145, -0.003]] }), SURF.plate, 'chest');
    b.add(join([-0.145, -0.05, 0.05, 0.145].map((y) => xf(bolt(0.0062, 0.006), at(s * 0.158, y, 0.034, [0, 0, -s * 90])))), SURF.steel, 'chest');
  }
  // Rolled channels run from header to header. The two shoulders wear
  // down to bright metal long before the recessed brass.
  for (const [g, material] of [[runner(), SURF.plate], [liner(), SURF.brass]]) {
    const { position, normal, uv } = g.attributes, e = new Float32Array(position.count);
    for (let i = 0; i < e.length; i++) {
      const edge = Math.abs(position.getX(i) - 0.144), outside = -normal.getZ(i);
      e[i] = smooth(0.007, 0.013, edge) * smooth(0.15, 0.8, outside);
    }
    b.both({ p: position.array, i: g.index.array, uv: uv.array, e }, material, 'chest');
  }
  // The guns clip into two saddles on each pack rail. The lower jaw is open to the
  // outside so the barrel can rock free when the stock is drawn past her shoulder.
  for (const y of [0.088, -0.094]) {
    const shoe = at(0.224, y, -0.091, [0, 180, 0]);
    b.both(block(shoe, 0.145, 0.042, 0.096, { r: 0.009, b: 0.003, back: true }), SURF.iron, 'chest');
    b.both(block(at(0.222, y, -0.103, [0, 180, 0]), 0.158, 0.026, 0.016, { r: 0.005, back: true }), SURF.brass, 'chest');
    b.both(xf(bolt(0.007, 0.007), at(0.161, y, -0.103, [-90, 0, 0])), SURF.steel, 'chest');
  }
  const header = (y, r, w) => {
    const dome = [[0.0001, -w - 0.02, 0], [r * 0.55, -w - 0.018], [r * 0.95, -w - 0.004], [r, -w + 0.008, 0], [r, -w * 0.55], [r * 1.09, -w * 0.55 + 0.001], [r * 1.09, -w * 0.55 + 0.016], [r, -w * 0.55 + 0.017], [r, w * 0.55 - 0.017], [r * 1.09, w * 0.55 - 0.016], [r * 1.09, w * 0.55 - 0.001], [r, w * 0.55], [r, w - 0.008, 0], [r * 0.95, w + 0.004], [r * 0.55, w + 0.018], [0.0001, w + 0.02, 0]];
    b.add(xf(lathe(dome, 24, { r: 0.0018 }), at(0, y, -0.004, [0, 0, 90])), SURF.brass, 'chest');
    for (const s of [-1, 1]) b.add(xf(ringOf(rivet(0.005, 0.9), 8, r * 1.05), at(s * w * 0.55 + s * 0.001, y, -0.004, [0, 0, -s * 90])), SURF.steel, 'chest');
  };
  header(0.165, 0.044, 0.15);
  header(-0.162, 0.037, 0.142);
  // Pressure flask with bands and a valve head.
  b.add(xf(lathe([[0.0001, -0.152, 0], [0.026, -0.146, 0.012], [0.031, -0.12, 0.01], [0.031, 0.105, 0.012], [0.022, 0.128, 0.01], [0.012, 0.134], [0.012, 0.15, 0]], 28), at(0, -0.004, -0.028)), SURF.iron, 'chest');
  for (const y of [-0.085, 0.07]) b.add(xf(ring(0.0325, [[0, -0.008], [0.004, -0.008], [0.004, 0.008], [0, 0.008]], 28), at(0, y, -0.028)), SURF.steel, 'chest');
  // Guard straps over the fins.
  for (const y of [-0.062, 0.062]) {
    const g = new Path([[-0.166, 0.02], [-0.163, -0.05], [-0.125, -0.072], [0, -0.079], [0.125, -0.072], [0.163, -0.05], [0.166, 0.02]].map(([x, z]) => v(x, y, z).add(PACK)), { up: (p) => v(p.x * 0.6, 0, p.z - PACK.z - 0.02) });
    b.add(sweep(g, strapProfile(0.017, 0.0045), 26), SURF.steel, 'chest');
  }
  const cowl = cowlMap(0.058);
  b.add(plate(cowl, rect(0.17, 0.13, 0.012, 0.014), { t: 0.007, b: 0.002, loops: 3, back: true, face: [[0.007, 0], [0.009, -0.0016]] }), SURF.plate, 'chest');
  b.add(scatter(cowl, [[-0.076, -0.056], [0.076, -0.056], [-0.076, 0.056], [0.076, 0.056]], bolt(0.0045, 0.005)), SURF.steel, 'chest');
  // Gauge on one lower corner, relief handwheel on the other.
  b.add(xf(join(
    lathe([[0.012, -0.03, 0], [0.012, 0, 0], [0.03, 0.002], [0.032, 0.02], [0.026, 0.023], [0.025, 0.016], [0.0001, 0.0155, 0]], 30),
    block(place([0, 0.0165, 0.004], [-90, 0, 32]), 0.0022, 0.024, 0.001, { r: 0.0006 }),
  ), at(0.112, -0.166, -0.03, [-90, 0, 0])), SURF.brass, 'chest');
  const wheel = join(
    ring(0.03, [[-0.0045, -0.0045], [0.0045, -0.0045], [0.0045, 0.0045], [-0.0045, 0.0045]], 30, 0.003),
    ringOf(xf(block(place([0, 0, 0]), 0.0065, 0.026, 0.005, { r: 0.002 }), place([0.016, 0.002, 0], [-90, 0, 90])), 4, 0),
    lathe([[0.007, -0.03, 0], [0.007, 0.003], [0.01, 0.005], [0.01, 0.011], [0.0001, 0.012, 0]], 14),
  );
  b.add(xf(wheel, at(-0.112, -0.166, -0.062, [-90, 0, 0])), SURF.iron, 'chest');

  // Hoses. Middles follow small spring bones: the weight peaks half way along.
  const run = (pts, r, rib, ends, mid) => {
    const path = new Path(pts), samples = path.frames(60);
    const skin = (x, y, z) => {
      let best = 1e9, t = 0;
      samples.forEach(({ p }, i) => { const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; t = i / 60; } });
      const m = Math.sin(t * Math.PI) ** 2 * 0.85, e = smooth(0.2, 0.8, t);
      return [[ends[0], (1 - m) * (1 - e)], [ends[1], (1 - m) * e], [mid, m]];
    };
    b.add(hose(path, r, { rib: rib * 0.8, pitch: r * 1.5, seg: r < 0.01 ? 6 : 8 }), SURF.rubber, skin);
    const a = samples[0], z = samples[60];
    b.add(xf(fitting(r + rib, 0.022), frameAt(a.p, a.w)), SURF.brass, ends[0]);
    const mount = frameAt(z.p, z.w.clone().negate());
    if (ends[1] === 'head') {
      // The ferrule screws into a keyed socket that passes through both the nape guard and the helmet shell.
      b.add(xf(lathe([[0.024, -0.068, 0], [0.029, -0.027], [0.031, -0.018], [0.031, -0.008], [0.027, -0.005], [0.021, -0.005]], 8), mount), SURF.plateDark, 'head');
      b.add(xf(lathe([[0.024, -0.011, 0], [0.025, -0.004], [0.025, 0], [0.019, 0.002, 0]], 16), mount), SURF.steel, 'head');
    }
    b.add(xf(fitting(r + rib, 0.022), mount), SURF.brass, ends[1]);
  };
  const chestAt = CUIRASS.map(90, cuT(1.345), { flat: 0.28 }), port = chestAt(0.15, -0.05, 0.004), portN = chestAt(0.15, -0.05, 0.02).sub(port).normalize();
  const tap = chestAt(-0.078, 0.108, 0.026), tapN = chestAt(-0.078, 0.108, 0.04).sub(tap).normalize();
  run([v(-0.13, 1.545, -0.284), v(-0.142, 1.61, -0.289), v(-0.152, 1.68, -0.254), v(-0.125, 1.725, -0.199), v(-0.085, 1.738, -0.154)], 0.0125, 0.0036, ['chest', 'head'], 'hoseA');
  run([v(0.13, 1.545, -0.284), v(0.15, 1.605, -0.286), v(0.158, 1.66, -0.246), v(0.13, 1.7, -0.194), v(0.085, 1.712, -0.152)], 0.0125, 0.0036, ['chest', 'head'], 'hoseB');
  run([v(-0.165, 1.205, -0.276), v(-0.215, 1.185, -0.249), v(-0.292, 1.19, -0.15), v(-0.302, 1.22, -0.03), v(-0.275, 1.262, 0.09), port.clone().addScaledVector(portN, 0.045), port.clone().addScaledVector(portN, 0.016)], 0.0145, 0.0042, ['chest', 'chest'], 'hoseC');
  run([v(0.108, 1.676, 0.158), v(0.14, 1.63, 0.202), v(0.135, 1.575, 0.23), v(0.108, 1.512, 0.262), tap.clone().addScaledVector(tapN, 0.04), tap.clone().addScaledVector(tapN, 0.012)], 0.009, 0.0026, ['head', 'chest'], 'hoseD');
  b.add(xf(lathe([[0.021, -0.01, 0], [0.021, 0.005], [0.015, 0.009], [0.0135, 0.02, 0]], 16), frameAt(tap, tapN)), SURF.brass, 'chest');
  b.add(xf(lathe([[0.024, -0.014, 0], [0.024, 0.01], [0.017, 0.014], [0.017, 0.024, 0]], 18), frameAt(v(-0.15, 1.203, -0.278), v(-1, -0.15, 0.1))), SURF.brass, 'chest');
  b.add(xf(lathe([[0.03, -0.012, 0], [0.03, 0.006], [0.022, 0.012], [0.02, 0.026, 0]], 18), frameAt(port, portN)), SURF.brass, 'chest');
}

// ---------------------------------------------------------------- shoulders

const ARM_INV = ARM_MATRIX.clone().invert();
/** Hanging-arm space -> bind pose. */
const A = (s) => xf(s, ARM_MATRIX);
const SHOULDER_CAGE = new Loft([
  { t: 0, c: [0.002, -0.2, 0], rx: 0.0902, rf: 0.0968, rb: 0.099, n: 2.2 },
  { t: 0.4, c: [0.004, -0.08, 0], rx: 0.1034, rf: 0.1122, rb: 0.1144, n: 2.2 },
  { t: 0.72, c: [0, 0.016, -0.002], rx: 0.1078, rf: 0.1232, rb: 0.1276, n: 2.2 },
  { t: 1, c: [-0.022, 0.1, -0.004], rx: 0.099, rf: 0.1232, rb: 0.1298, n: 2.2 },
]);

function pauldrons(b) {
  // Left: a cut-down hatch cover. One side is flame-cut flat to clear the helmet.
  // Plane axes: x runs back to front, y points up toward the neck, z faces out of the cover.
  const n = v(0.8, 0.6, 0), up = v(-0.6, 0.8, 0), m = new THREE.Matrix4().makeBasis(v(0, 0, -1), up, n).setPosition(0.424, 1.547, -0.012);
  const dome = flatMap(m, (x, y) => -(x * x + y * y) / 0.52), rim = [], flat = 0.112, side = Math.sqrt(0.162 ** 2 - flat ** 2);
  const a0 = Math.atan2(flat, side), a1 = Math.PI - a0 - Math.PI * 2;
  for (let k = 0; k <= 60; k++) { const a = lerp(a0, a1, k / 60); rim.push([Math.cos(a) * 0.162, Math.sin(a) * 0.162]); }
  const cut = outline(rim, 0.003, 0.016, 1);
  b.add(plate(dome, cut, { t: 0.026, b: 0.004, crown: 0.002, loops: 4, back: true, face: [[0.016, 0], [0.018, -0.007], [0.034, -0.007], [0.036, -0.001]] }), SURF.hatch, 'pauldronL');
  // Weld bead round the inner field, dogs on the rim.
  const bead = new Path(around(40).slice(0, -1).map((a) => dome(Math.cos(a) * 0.094, Math.sin(a) * 0.094, 0)), { closed: true, up: () => n });
  b.add(sweep(bead, disc(0.0036, 5).reverse().map(([x, y]) => [x, y, 0.5]), 44, { scale: (t) => 1 + 0.18 * Math.sin(t * 420) }), SURF.iron, 'pauldronL');
  for (let k = 0; k < 9; k++) {
    const a = (128 + k * 35.5) * DEG, x = Math.cos(a) * 0.134, y = Math.min(Math.sin(a) * 0.134, 0.09);
    const p = dome(x, y, -0.007), dir = dome(x * 1.05, y * 1.05, -0.007).sub(p);
    const f = frameAt(p, n, dir);
    b.add(xf(block(place([0, 0, 0], [-90, 0, 0]), 0.02, 0.038, 0.011, { r: 0.005 }), f), k % 3 ? SURF.iron : SURF.plateDark, 'pauldronL');
    b.add(xf(bolt(0.0072, 0.008), f.multiply(place([0, 0.011, 0], [0, k * 47, 0]))), k % 4 === 1 ? SURF.brass : SURF.steel, 'pauldronL');
  }
  // Handwheel on a stuffing box.
  const hub = frameAt(dome(0, 0, -0.002), n);
  b.add(xf(join(lathe([[0.044, 0, 0], [0.044, 0.008], [0.03, 0.012], [0.026, 0.026], [0.014, 0.03], [0.012, 0.045, 0]], 28), ringOf(bolt(0.005, 0.005), 6, 0.0365, { y: 0.0085 })), hub), SURF.brass, 'pauldronL');
  const valve = handwheel(), { position, normal, uv } = valve.attributes, e = new Float32Array(position.count);
  for (let k = 0; k < e.length; k++) {
    const r = Math.hypot(position.getX(k), position.getZ(k));
    e[k] = smooth(0.049, 0.059, r) * (0.66 + 0.34 * Math.max(0, normal.getY(k)));
  }
  b.add(xf({ p: position.array, i: valve.index.array, uv: uv.array, e }, hub), SURF.valve, 'pauldronL');
  b.add(xf(lathe([[0.015, -0.006, 0], [0.015, 0.006], [0.009, 0.01], [0.009, 0.015], [0.0001, 0.016, 0]], 16),
    hub.clone().multiply(place([0, 0.043, 0]))), SURF.brass, 'pauldronL');
  // Hinge lugs and pin on the flame-cut edge.
  for (const x of [-0.05, 0.05]) {
    b.add(block(m.clone().multiply(place([x, flat - 0.006, -0.035])), 0.026, 0.044, 0.03, { r: 0.006 }), SURF.iron, 'pauldronL');
    const hinge = m.clone().multiply(place([x, 0.12, -0.024], [0, 0, 90]));
    b.add(xf(lathe([[0.0074, -0.018], [0.012, -0.017], [0.013, -0.015], [0.013, 0.015], [0.012, 0.017], [0.0074, 0.018]], 12), hinge), SURF.brass, 'pauldronL');
  }
  b.add(xf(lathe([[0.0001, -0.082, 0], [0.0075, -0.08], [0.0075, 0.08], [0.0001, 0.082, 0]], 12), m.clone().multiply(place([0, 0.12, -0.024], [0, 0, 90]))), SURF.steel, 'pauldronL');

  // What holds it: two iron posts into the shoulder pad, and a strap from each side of the lower rim to the band round her arm.
  for (const x of [-0.055, 0.055]) b.add(xf(lathe([[0.017, 0, 0], [0.017, 0.008], [0.011, 0.012], [0.011, 0.075, 0]], 14), frameAt(dome(x, -0.02, -0.024), n.clone().negate())), SURF.iron, 'pauldronL');
  for (const s of [-1, 1]) {
    const arm = SLEEVE.at(s * 62 * DEG, 0.42, 0.007).applyMatrix4(ARM_MATRIX), rim = dome(-s * 0.098, -0.098, -0.03), run = rim.clone().sub(arm), l2 = run.lengthSq();
    const bow = arm.clone().lerp(rim, 0.5).add(v(0.006, 0.004, s * 0.014));
    b.add(sweep(new Path([arm, bow, rim], { up: () => v(0.5, 0.45, s * 0.75) }), strapProfile(0.028, 0.0045), 6), SURF.web, (px, py, pz) => { const k = clamp(v(px, py, pz).sub(arm).dot(run) / l2); return [['upperArmL', 1 - k], ['pauldronL', k]]; });
    b.add(block(frameAt(rim, v(0, 1, 0), v(0.5, 0.45, s * 0.75)).multiply(place([0, 0, 0.006])), 0.036, 0.026, 0.008, { r: 0.004 }), SURF.steel, 'pauldronL');
  }

  // Right: three sprung lames wrapped round the shoulder like roof slates, the middle one painted. Built on the left
  // arm and mirrored. The cage runs along the arm, from past the joint up toward the neck.
  const lames = [[-0.13, 0.002, 0.092, 0.044, 'lameR'], [-0.068, 0.008, 0.108, 0.045, () => [['pauldronR', 0.5], ['lameR', 0.5]]], [-0.006, 0.014, 0.118, 0.044, 'pauldronR']];
  lames.forEach(([y, h, w, half, skin], k) => {
    const map = SHOULDER_CAGE.map(-6, (y + 0.2) / 0.3, { h }), o = outline([[-w, -half * 0.5], [-w * 0.72, -half], [w * 0.72, -half], [w, -half * 0.5], [w * 0.96, half * 0.7], [w * 0.8, half], [-w * 0.8, half], [-w * 0.96, half * 0.7]], 0.014, 0.014);
    const lip = (x, yy, hh) => map(x, yy, hh + 0.007 * (1 - smooth(-half, -half * 0.35, yy)));
    const paint = (px, py, pz) => (v(-px, py, pz).applyMatrix4(ARM_INV).y - y + 0.012) / 0.02;
    b.add(mirror(A(plate(lip, o, { t: 0.01, b: 0.0028, loops: 5, back: true, face: [[0.009, 0.0014], [0.013, 0.0014, 1], [0.0155, -0.001]] }))), k === 1 ? SURF.plate : SURF.plateDark, skin, { paint: k === 1 ? paint : null });
    b.add(mirror(A(scatter(lip, [[-w * 0.86, -half * 0.05], [w * 0.86, -half * 0.05], [-w * 0.45, half * 0.4], [w * 0.45, half * 0.4]], rivet(0.006), 0.001))), SURF.steel, skin);
  });
}

// ---------------------------------------------------------------- arms and hands (modelled hanging, then posed)

const SLEEVE = new Loft([
  { t: 0, c: [0, -0.285, 0], rx: 0.057, rf: 0.062, rb: 0.062 },
  { t: 0.32, c: [0, -0.18, 0], rx: 0.0785, rf: 0.0837, rb: 0.085 },
  { t: 0.62, c: [0, -0.08, 0], rx: 0.0889, rf: 0.0927, rb: 0.0953 },
  { t: 0.85, c: [-0.002, 0, 0], rx: 0.0927, rf: 0.1005, rb: 0.103 },
  { t: 1, c: [-0.01, 0.055, 0], rx: 0.0644, rf: 0.0773, rb: 0.0799 },
]);
const FORE = new Loft([
  { t: 0, c: [0, -0.565, 0], rx: 0.036, rf: 0.046, rb: 0.046, n: 2.2 },
  { t: 0.35, c: [0, -0.48, 0], rx: 0.053, rf: 0.0605, rb: 0.0605, n: 2.3 },
  { t: 0.75, c: [0, -0.38, 0], rx: 0.071, rf: 0.0765, rb: 0.078, n: 2.3 },
  { t: 1, c: [0, -0.31, 0], rx: 0.057, rf: 0.063, rb: 0.063 },
]);
const foreT = (y) => (y + 0.565) / 0.255;

function arms(b) {
  const sleeve = pattern(jacketSleeve(), (y) => 1 - smooth(0.012, 0.027, Math.abs(y + 0.1468)));
  b.both(A(sleeve), SURF.quilt, armSkin, UNDER);
  b.both(A(FORE.mesh(16, 5)), SURF.quilt, armSkin, UNDER);
  const elbow = new Loft([{ t: 0, c: [0, -0.366, 0], rx: 0.0715, rf: 0.077, rb: 0.0785 }, { t: 0.5, c: [0, -0.302, 0], rx: 0.0655, rf: 0.0705, rb: 0.0715 }, { t: 1, c: [0, -0.238, 0], rx: 0.072, rf: 0.077, rb: 0.078 }]);
  b.both(A(bellows(elbow, 0, 1, 5, -0.001, 0.0095, 20)), SURF.rubber, armSkin, UNDER);
  const em = elbow.map(-62, 0.5, { h: 0.007, flat: 0.3 });
  b.both(A(plate(em, disc(0.043, 28), { t: 0.01, b: 0.0026, crown: 0.012, loops: 4, back: true, face: [[0.008, 0], [0.0095, -0.0018]] })), SURF.plate, 'lowerArmL');
  b.both(A(seat(em, bolt(0.009, 0.007), 0, 0, 0.0105)), SURF.brass, 'lowerArmL');
  b.both(A(band(SLEEVE, 0.42, 0.024, 0.0035, 0.001, 40)), SURF.web, 'upperArmL');
  b.both(A(buckle(frameAt(SLEEVE.at(10 * DEG, 0.42, 0.006), v(0, 1, 0), SLEEVE.normal(10 * DEG, 0.42)), 0.028, 0.03)), SURF.steel, 'upperArmL');

  // Vambraces: an outer and an inner shell, latched together.
  const shape = (map, k) => (x, y, h) => map(x * lerp(0.97, 1.22, smooth(-0.09, 0.09, y)), y, h + k * (1 - smooth(0, 0.05, Math.abs(x))));
  const out = shape(FORE.map(-14, foreT(-0.438), { h: 0.013 }), 0.005), inn = shape(FORE.map(166, foreT(-0.438), { h: 0.009 }), 0);
  const vo = outline([[-0.088, 0.084], [-0.035, 0.1], [0.035, 0.1], [0.088, 0.084], [0.074, -0.042], [0.036, -0.064], [-0.036, -0.064], [-0.074, -0.042]], 0.013, 0.015);
  b.both(A(plate(out, vo, { t: 0.01, b: 0.0026, loops: 5, back: true, face: [[0.008, 0.0014], [0.012, 0.0014, 1], [0.0145, -0.001]] })), SURF.plate, 'lowerArmL');
  b.both(A(plate(inn, outline([[-0.08, 0.07], [0.08, 0.07], [0.068, -0.05], [-0.068, -0.05]], 0.014, 0.018), { t: 0.007, b: 0.002, loops: 3, face: [[0.008, 0], [0.01, -0.0015]] })), SURF.plateDark, 'lowerArmL');
  b.both(A(scatter(out, [[-0.052, 0.068], [0.052, 0.068], [-0.045, -0.04], [0.045, -0.04]], rivet(0.0048), 0.001)), SURF.steel, 'lowerArmL');
  for (const y of [0.046, -0.018]) for (const [d, s] of [[76, SURF.steel], [256, SURF.iron]]) b.both(A(latch(FORE.map(d, foreT(-0.438 + y), { h: 0.0035 }), 0, 0, 0, 0.03)), s, 'lowerArmL');
  // Left forearm: depth gauge. Right forearm: coolant junction feeding the weapon hand.
  b.add(A(seat(out, join(
    lathe([[0.027, -0.004, 0], [0.029, 0.004], [0.029, 0.016], [0.024, 0.02], [0.0225, 0.014], [0.0001, 0.0135, 0]], 30),
    ringOf(block(place([0.028, 0.009, 0], [0, 90, 0]), 0.004, 0.008, 0.0025, { r: 0.001 }), 16, 0),
    block(place([0, 0.0145, 0.004], [-90, 0, -40]), 0.002, 0.018, 0.001, { r: 0.0005 }),
  ), 0, 0.02)), SURF.brass, 'lowerArmL');
  b.add(mirror(A(join(
    seat(out, join(lathe([[0.02, -0.004, 0], [0.02, 0.01], [0.015, 0.015], [0.0001, 0.016, 0]], 20), ringOf(bolt(0.003, 0.004), 5, 0.0155, { y: 0.0085 })), 0, 0.03),
  ))), SURF.brass, 'lowerArmR');
  // Coolant line from the pack, clipped down the outside of the right arm.
  const line = [[0.03, -95, 0.045], [-0.05, -74, 0.034], [-0.13, -58, 0.02], [-0.21, -46, 0.017], [-0.29, -30, 0.04], [-0.36, -24, 0.034]].map(([y, d, h]) => {
    const up = y > -0.27;
    return (up ? SLEEVE : FORE).at(d * DEG, clamp(up ? (y + 0.285) / 0.34 : foreT(y)), h).applyMatrix4(ARM_MATRIX);
  });
  const path = new Path([v(0.15, 1.52, -0.264), v(0.19, 1.53, -0.229), v(0.225, 1.5, -0.169), ...line]);
  b.add(mirror(hose(path, 0.0088, { rib: 0.002, pitch: 0.016, seg: 7 })), SURF.rubber, (x, y, z) => {
    const s = alongArm(-x, y, z), c = 1 - smooth(-0.03, 0.09, s) * smooth(-0.24, -0.1, z), e = smooth(UPPER_ARM - 0.045, UPPER_ARM + 0.045, s);
    return [['chest', c], ['upperArmR', (1 - c) * (1 - e)], ['lowerArmR', (1 - c) * e]];
  });
  const pf = path.frames(40);
  b.add(mirror(xf(fitting(0.011, 0.02), frameAt(pf[0].p, pf[0].w))), SURF.brass, 'chest');
  b.add(mirror(xf(fitting(0.011, 0.018), frameAt(pf[40].p, pf[40].w.clone().negate()))), SURF.brass, 'lowerArmR');
}

function hands(b) {
  const wrist = new Loft([
    { t: 0, c: [0, WRIST - 0.012, 0], rx: 0.0285, rf: 0.0405, rb: 0.039, n: 2.5 },
    { t: 0.3, c: [0, WRIST + 0.012, 0], rx: 0.0295, rf: 0.0385, rb: 0.038, n: 2.3 },
    { t: 1, c: [0, WRIST + 0.068, 0], rx: 0.0505, rf: 0.0585, rb: 0.0585, n: 2.2 },
  ]);
  b.both(A(cuff(wrist, [[0, 0], [0.02, 0.0015, 0], [0.055, 0.003, 0], [0.066, 0.003], [0.068, 0.0062], [0.0795, 0.0062], [0.0795, 0], [0.055, -0.001]], 36, { r: 0.002, lump: (th, y) => 0.0014 * Math.sin(y * 300 + Math.sin(th * 2)) * (1 - smooth(0.03, 0.05, y)) })), SURF.hide, wristSkin, UNDER);
  b.both(A(band(wrist, 0.3, 0.018, 0.0035, 0.002, 26)), SURF.web, wristSkin);
  b.both(A(buckle(frameAt(wrist.at(-20 * DEG, 0.3, 0.0045), v(0, 1, 0), wrist.normal(-20 * DEG, 0.3)), 0.022, 0.024)), SURF.brass, wristSkin);

  // Palm: squared section, wide from thumb to little finger.
  const palm = new Loft([
    { t: 0, c: [0.001, WRIST - 0.112, -0.002], rx: 0.0141, ri: 0.0147, rf: 0.0497, rb: 0.0497, n: 2.9 },
    { t: 0.2, c: [0.002, WRIST - 0.094, -0.002], rx: 0.0186, ri: 0.0186, rf: 0.0525, rb: 0.0514, n: 2.8 },
    { t: 0.55, c: [0, WRIST - 0.055, 0], rx: 0.0209, ri: 0.0232, rf: 0.0537, rb: 0.0486, n: 2.6 },
    { t: 1, c: [0, WRIST, 0], rx: 0.0266, ri: 0.0271, rf: 0.0418, rb: 0.0407, n: 2.3 },
  ]);
  b.both(A(palm.mesh(20, 8, { capStart: true })), SURF.hideDark, 'handL', UNDER);
  const hm = palm.map(0, 0.55, { h: 0.005, flat: 0.5 });
  b.both(A(plate(hm, outline([[-0.034, -0.036], [0.034, -0.036], [0.031, 0.022], [0.018, 0.038], [-0.018, 0.038], [-0.031, 0.022]], 0.008, 0.014), { t: 0.006, b: 0.0018, crown: 0.003, loops: 3, face: [[0.006, 0], [0.0075, -0.0014]] })), SURF.plate, 'handL');
  b.both(A(scatter(hm, [[-0.024, -0.026], [0.024, -0.026], [0, 0.026]], rivet(0.0036), 0.001)), SURF.steel, 'handL');

  for (const [f, d] of Object.entries(FINGERS)) {
    const dir = v(...d.dir).normalize(), total = d.len[0] + d.len[1] + d.len[2], root = v(d.root[0], WRIST + d.root[1], d.root[2]);
    const at = (s) => root.clone().addScaledVector(dir, s).toArray();
    const r = d.r, j1 = d.len[0], j2 = j1 + d.len[1], T = (s) => (total + 0.002 - s) / (total + 0.018);
    // Swollen at the joints, blunt at the tip: a thick working glove.
    const keys = [
      [total + 0.002, 0.22], [total - 0.002, 0.62], [total - 0.011, 0.88], [j2 + 0.006, 0.88], [j2, 1], [j2 - 0.008, 0.93], [j1 + 0.008, 0.96], [j1, 1.08], [j1 - 0.01, 0.99], [0.012, 1.06], [0, 1.14], [-0.016, 1],
    ].map(([s, k]) => ({ t: T(s), c: at(s), rx: r * k * 0.98, ri: r * k * 1.02, rf: r * k * 0.95, rb: r * k * 0.95, n: 2.4 }));
    const fl = new Loft(keys);
    const skin = (x, y, z) => {
      const s = v(x, y, z).applyMatrix4(ARM_INV).sub(root).dot(dir), w = 0.007;
      const a = smooth(-w, w, s), c = smooth(j1 - w, j1 + w, s), e = smooth(j2 - w, j2 + w, s);
      return [['handL', 1 - a], [`${f}L1`, a * (1 - c)], [`${f}L2`, c * (1 - e)], [`${f}L3`, e]];
    };
    b.both(A(fl.mesh(8, 9, { capStart: true })), SURF.hide, skin, UNDER);
    for (const [s, w, h, i] of [[j1 * 0.5, r * 1.7, j1 * 0.66, 1], [(j1 + j2) / 2, r * 1.55, d.len[1] * 0.66, 2]]) {
      const pm = fl.map(f === 'thumb' ? -20 : 0, T(s), { h: 0.0035 });
      b.both(A(plate(pm, outline([[-w / 2, -h / 2], [w / 2, -h / 2], [w * 0.42, h / 2], [-w * 0.42, h / 2]], 0.004, 0.012, 2), { t: 0.004, b: 0.0012, crown: 0.0012, loops: 2 })), SURF.plateDark, `${f}L${i}`);
    }
  }
}

// ---------------------------------------------------------------- hips and legs

const THIGH = new Loft([
  { t: 0, c: [0.148, 0.565, 0.01], rx: 0.0784, rf: 0.0836, rb: 0.0814 },
  { t: 0.3, c: [0.143, 0.69, 0.006], rx: 0.0952, rf: 0.1012, rb: 0.1012, n: 2.1 },
  { t: 0.65, c: [0.135, 0.84, 0], rx: 0.1098, rf: 0.1166, rb: 0.121, n: 2.2 },
  { t: 1, c: [0.118, 0.99, -0.004], rx: 0.1075, rf: 0.1232, rb: 0.143, n: 2.2 },
]);
const thT = (y) => (y - 0.565) / 0.425;
const SHIN = new Loft([
  { t: 0, c: [0.166, 0.125, -0.014], rx: 0.0715, rf: 0.0737, rb: 0.076 },
  { t: 0.35, c: [0.163, 0.265, -0.016], rx: 0.0801, rf: 0.0784, rb: 0.095, n: 2.1 },
  { t: 0.7, c: [0.157, 0.4, -0.01], rx: 0.0875, rf: 0.0843, rb: 0.1057, n: 2.1 },
  { t: 1, c: [0.152, 0.515, 0.006], rx: 0.0825, rf: 0.0843, rb: 0.0867 },
]);
const shT = (y) => (y - 0.125) / 0.39;
const outerThigh = () => THIGH.map(24, thT(0.8), { h: 0.025, flat: 0.15 });

function legs(b) {
  const crease = (th, t) => 0.005 * Math.sin(t * 30 + Math.sin(th * 2) * 1.8) * (0.4 + 0.6 * (1 - smooth(0, 0.5, t))) + 0.0025 * Math.sin(t * 57 + th * 3);
  b.both(THIGH.mesh(24, 15, { disp: crease }), SURF.drill, legSkin, UNDER);
  b.both(SHIN.mesh(24, 14, { disp: (th, t) => 0.003 * Math.sin(t * 40 + Math.sin(th * 2) * 2) }), SURF.drill, legSkin, UNDER);
  const knee = new Loft([{ t: 0, c: [0.153, 0.455, 0], rx: 0.077, rf: 0.08, rb: 0.085 }, { t: 0.5, c: [0.15, 0.53, 0.008], rx: 0.076, rf: 0.081, rb: 0.08 }, { t: 1, c: [0.147, 0.605, 0.009], rx: 0.083, rf: 0.088, rb: 0.087 }]);
  b.both(bellows(knee, 0, 1, 6, 0.002, 0.014, 18), SURF.rubber, legSkin, UNDER);

  // Knee cop: a stepped cup with a side wing.
  const km = knee.map(82, 0.52, { h: 0.022, flat: 0.25 });
  const kskin = () => [['upperLegL', 0.35], ['lowerLegL', 0.65]];
  b.both(plate(km, outline([[-0.056, 0.03], [-0.03, 0.066], [0.03, 0.066], [0.056, 0.03], [0.05, -0.04], [0.022, -0.068], [-0.022, -0.068], [-0.05, -0.04]], 0.014, 0.013), { t: 0.014, b: 0.0032, crown: 0.014, loops: 6, back: true, face: [[0.01, 0], [0.012, -0.0024]] }), SURF.plate, kskin);
  b.both(scatter(km, [[-0.044, 0.024], [0.044, 0.024], [-0.038, -0.036], [0.038, -0.036]], bolt(0.0052, 0.005), 0.001), SURF.steel, kskin);
  const wing = knee.map(12, 0.5, { h: 0.018 });
  b.both(join(plate(wing, disc(0.032, 24), { t: 0.01, b: 0.0024, loops: 3, face: [[0.006, 0], [0.0075, -0.002]] }), seat(wing, bolt(0.011, 0.009), 0, 0, -0.002)), SURF.brass, kskin);

  // Cuisses: a front plate tucked under a broad outer one.
  const tf = THIGH.map(96, thT(0.775), { h: 0.014, flat: 0.15 });
  b.both(plate(tf, outline([[-0.068, 0.1], [0.055, 0.1], [0.066, -0.02], [0.05, -0.115], [-0.045, -0.115], [-0.066, -0.03]], 0.018, 0.028), { t: 0.009, b: 0.0024, crown: 0.004, loops: 5, back: true, face: [[0.01, 0.0012], [0.0135, 0.0012, 1], [0.016, -0.001]] }), SURF.plate, 'upperLegL');
  const to = outerThigh();
  b.both(plate(to, outline([[-0.07, 0.085], [0.07, 0.1], [0.076, -0.04], [0.045, -0.12], [-0.05, -0.105], [-0.076, -0.02]], 0.018, 0.028), { t: 0.01, b: 0.0026, crown: 0.004, loops: 5, back: true, face: [[0.01, 0.0014], [0.0135, 0.0014, 1], [0.016, -0.001]] }), SURF.plateDark, 'upperLegL');
  b.both(scatter(to, [[-0.056, 0.064], [0.056, 0.078], [0.061, -0.036], [0.034, -0.1], [-0.04, -0.088]], rivet(0.0052), 0.0015), SURF.steel, 'upperLegL');
  for (const y of [0.835, 0.715]) {
    b.both(band(THIGH, thT(y), 0.032, 0.004, 0.006, 26), SURF.web, 'upperLegL');
    b.both(buckle(frameAt(THIGH.at(-62 * DEG, thT(y), 0.009), v(0, 1, 0), THIGH.normal(-62 * DEG, thT(y))), 0.036, 0.04), SURF.steel, 'upperLegL');
  }

  // Greaves: ridged shin shell, calf shell, latches down both sides.
  const gf = SHIN.map(88, shT(0.31), { h: 0.013 });
  const ridge = (x, y, h) => gf(x, y, h + 0.011 * Math.exp(-((x / 0.02) ** 2)) * (1 - smooth(0.1, 0.18, y)));
  b.both(plate(ridge, outline([[-0.108, 0.115], [-0.05, 0.158], [0.05, 0.158], [0.108, 0.115], [0.096, -0.1], [0.07, -0.15], [-0.07, -0.15], [-0.096, -0.1]], 0.018, 0.026), { t: 0.011, b: 0.0028, loops: 6, back: true, face: [[0.009, 0.0014], [0.0125, 0.0014, 1], [0.015, -0.001]] }), SURF.plate, 'lowerLegL');
  b.both(scatter(ridge, [[-0.084, 0.108], [0.084, 0.108], [-0.05, 0.135], [0.05, 0.135], [-0.058, -0.128], [0.058, -0.128]], rivet(0.005), 0.0012), SURF.steel, 'lowerLegL');
  const gb = SHIN.map(270, shT(0.33), { h: 0.012 });
  b.both(plate(gb, outline([[-0.102, 0.06], [-0.04, 0.105], [0.04, 0.105], [0.102, 0.06], [0.09, -0.09], [0.035, -0.125], [-0.035, -0.125], [-0.09, -0.09]], 0.018, 0.026), { t: 0.01, b: 0.0026, crown: 0.003, loops: 5, back: true, face: [[0.01, 0], [0.012, -0.0022], [0.022, -0.0022], [0.024, 0]] }), SURF.plateDark, 'lowerLegL');
  b.both(scatter(gb, [[0, 0.085], [-0.045, -0.076], [0.045, -0.076]], bolt(0.0055, 0.005)), SURF.steel, 'lowerLegL');
  for (const d of [-2, 182]) b.both(plate(SHIN.map(d, shT(0.305), { h: 0.012 }), rect(0.05, 0.2, 0.008, 0.016), { t: 0.01, b: 0.002, loops: 2 }), SURF.iron, 'lowerLegL');
  for (const y of [0.37, 0.24]) for (const d of [-2, 182]) b.both(latch(SHIN.map(d, shT(y), { h: 0.013 }), 0, 0, 0, 0.05), SURF.steel, 'lowerLegL');
}

const BOOT = new Loft([
  { t: 0, c: [0.17, 0.048, 0.226], rx: 0.024, rf: 0.012, rb: 0.012, n: 2.2 },
  { t: 0.06, c: [0.17, 0.05, 0.212], rx: 0.05, rf: 0.0285, rb: 0.022, n: 2.4 },
  { t: 0.2, c: [0.1695, 0.05, 0.166], rx: 0.066, rf: 0.0425, rb: 0.025, n: 2.6 },
  { t: 0.36, c: [0.168, 0.052, 0.112], rx: 0.068, ri: 0.063, rf: 0.052, rb: 0.0265, n: 2.5 },
  { t: 0.5, c: [0.1665, 0.056, 0.064], rx: 0.0615, ri: 0.0575, rf: 0.082, rb: 0.03, n: 2.4 },
  { t: 0.64, c: [0.166, 0.06, 0.018], rx: 0.0605, rf: 0.122, rb: 0.034, n: 2.4 },
  { t: 0.84, c: [0.166, 0.064, -0.052], rx: 0.0665, rf: 0.128, rb: 0.039, n: 2.5 },
  { t: 0.97, c: [0.166, 0.064, -0.095], rx: 0.052, rf: 0.1, rb: 0.037, n: 2.4 },
  { t: 1, c: [0.166, 0.064, -0.103], rx: 0.02, rf: 0.036, rb: 0.016, n: 2 },
], { forward: v(0, 1, 0) });

function boots(b) {
  b.both(BOOT.mesh(20, 16, { capStart: true, capEnd: true, disp: (th, t) => (Math.sin(th) > 0 ? 0.0042 * Math.sin(t * 74 + Math.cos(th) * 1.5) * smooth(0.27, 0.36, t) * (1 - smooth(0.52, 0.62, t)) : 0) }), SURF.hideDark, footSkin, UNDER);
  const L = BOOT.length;
  // Toe cap: hammered over the last, with a doubled back edge and a row of rivets through it.
  b.both(cuff(BOOT, [[0, 0.004, 0], [0.018, 0.005, 0], [0.046, 0.005, 0], [0.05, 0.0085], [0.066, 0.0085], [0.066, 0.0005]], 30, { lump: (th, y) => 0.0035 * Math.exp(-(((th - Math.PI / 2) / 0.3) ** 2)) * smooth(0.012, 0.03, y) }), SURF.plate, 'toeL');
  b.both(join([24, 57, 90, 123, 156].map((d) => { const o = BOOT.at(d * DEG, 0.058 / BOOT.length, 0.008), n = BOOT.normal(d * DEG, 0.058 / BOOT.length); return xf(rivet(0.0036), frameAt(o, n, v(0, 0, 1))); })), SURF.steel, 'toeL');
  b.both(cuff(BOOT, [[L * 0.8, 0.0005], [L * 0.8, 0.006], [L * 0.94, 0.006, 0], [L * 0.995, 0.005, 0]], 30), SURF.plateDark, 'footL');
  // Sole: welt, midsole and iron cleats.
  const foot = outline([[-0.034, 0.222], [0.036, 0.22], [0.066, 0.17], [0.066, 0.09], [0.054, 0], [0.056, -0.07], [0.034, -0.112], [-0.034, -0.112], [-0.054, -0.07], [-0.05, 0], [-0.06, 0.09], [-0.06, 0.17]], 0.024, 0.014);
  const sole = (y) => (x, z, h) => v(0.168 + x * 1.13, y + h, z * 1.055);
  b.both(plate(sole(0.041), foot, { t: 0.019, b: 0.0028, loops: 2, back: true }), SURF.rubber, footSkin);
  b.both(plate(sole(0.047), foot.map(([x, y]) => [x * 1.07, y * 1.015]), { t: 0.008, b: 0.0024, loops: 1 }), SURF.hide, footSkin);
  const cl = [];
  for (const [z, w] of [[0.19, 0.03], [0.15, 0.034], [0.11, 0.035], [0.07, 0.033], [-0.04, 0.03], [-0.085, 0.028]]) for (const s of [-1, 1]) cl.push(block(place([0.168 + s * w * 1.13, 0, z * 1.07], [90, 0, s * 8]), 0.038, 0.026, 0.026, { r: 0 }));
  b.both(join(cl), SURF.iron, footSkin);
  const ank = new Loft([{ t: 0, c: [0.166, 0.115, -0.015], rx: 0.075, rf: 0.0792, rb: 0.077 }, { t: 1, c: [0.166, 0.185, -0.015], rx: 0.0784, rf: 0.0803, rb: 0.0858 }]);
  b.both(bellows(ank, 0, 1, 4, 0.001, 0.01, 18), SURF.rubber, legSkin, UNDER);
  const st = range(-28, 208, 10).map((d) => BOOT.at(d * DEG, 0.52, 0.003));
  b.both(sweep(new Path(st, { up: (p) => v(p.x - 0.166, p.y - 0.05, 0.1 * (p.y - 0.05)) }), strapProfile(0.026, 0.004), 26), SURF.web, 'footL');
  b.both(buckle(frameAt(BOOT.at(38 * DEG, 0.52, 0.006), v(0, 0.35, 0.94), BOOT.normal(38 * DEG, 0.52)), 0.03, 0.03), SURF.brass, 'footL');
}

function belt(b) {
  const T = torsoT(1.0), ride = 0.024, Y = (y) => torsoT(y) * TORSO.length;
  // Padded girdle, so the belt has something to sit on.
  b.add(cuff(TORSO, [[Y(0.905), 0.002], [Y(0.915), 0.016], [Y(0.96), 0.022, 0], [Y(1.035), 0.023, 0], [Y(1.055), 0.019], [Y(1.062), 0.001]], 40, { r: 0.006, lump: (th) => 0.0012 * Math.sin(th * 9) }), SURF.hideDark, 'hips');
  b.add(band(TORSO, T, 0.056, 0.0065, ride, 52), SURF.hide, 'hips');
  b.add(band(TORSO, T - 0.045, 0.014, 0.004, ride + 0.004, 40), SURF.web, 'hips');
  const m = (deg, h = ride + 0.007) => TORSO.map(deg, T, { h });
  const face = (deg, dy = 0, h = ride + 0.007) => { const q = m(deg, h), p = q(0, dy, 0); return frameAt(p, v(0, 1, 0), q(0, dy, 0.01).sub(p).normalize()); };
  b.add(plate(m(90), outline([[-0.045, -0.034], [0.045, -0.034], [0.054, 0], [0.045, 0.034], [-0.045, 0.034], [-0.054, 0]], 0.009, 0.014), { t: 0.012, b: 0.0024, loops: 3, face: [[0.008, 0], [0.01, -0.0025]] }), SURF.brass, 'hips');
  b.add(block(face(90, 0, ride + 0.008), 0.018, 0.044, 0.01, { r: 0.004 }), SURF.steel, 'hips');
  for (const d of [20, 62, 118, 205, 250, 290, 335]) b.add(scatter(m(d, ride + 0.0065), [[0, 0.018], [0, -0.004]], rivet(0.004)), SURF.brass, 'hips');

  /** Stuffed pouch with a flap, closing strap and stud, hung on two belt loops. */
  const pouch = (deg, w, h, d, bone, drop = 0.012) => {
    const f = face(deg, -h / 2 + 0.03 - drop), q = (x, y, z, r) => f.clone().multiply(place([x, y, z], r)), bag = flatMap(q(0, 0, d));
    const sag = (x, y, z) => { const k = 0.5 - y / h; return bag(x * (1 + 0.07 * k), y, z * (0.86 + 0.2 * Math.sin(k * 2.4))); };
    b.add(plate(sag, rect(w, h, 0.014, 0.012), { t: d, b: 0.002, pillow: Math.min(0.014, d * 0.45), loops: 4, crown: 0.004 }), SURF.canvas, bone);
    const fh = h * 0.56, over = flatMap(q(0, h / 2 - fh / 2 + 0.004, d + 0.004));
    const fold = (x, y, z) => over(x, y, z + 0.004 * (1 - smooth(-fh / 2, fh * 0.1, y)) - 0.02 * smooth(fh * 0.3, fh * 0.5, y) ** 2);
    b.add(plate(fold, outline([[-w / 2 - 0.003, fh / 2], [w / 2 + 0.003, fh / 2], [w / 2 + 0.003, -fh * 0.3], [w * 0.3, -fh / 2], [-w * 0.3, -fh / 2], [-w / 2 - 0.003, -fh * 0.3]], 0.01, 0.012), { t: 0.005, b: 0.0015, loops: 3, crown: 0.002, face: [[0.005, 0], [0.0062, -0.001]] }), SURF.hide, bone);
    b.add(block(q(0, -h * 0.05, d + 0.0065), 0.02, h * 0.62, 0.0035, { r: 0.004, step: 0.02 }), SURF.web, bone);
    b.add(xf(lathe([[0.0085, -0.002, 0], [0.0085, 0.003], [0.005, 0.005], [0.0001, 0.0055, 0]], 14), q(0, -h * 0.2, d + 0.01, [90, 0, 0])), SURF.brass, bone);
    for (const s of [-1, 1]) b.add(block(q(s * w * 0.3, h / 2 + 0.006, -0.002), 0.022, 0.052, 0.006, { r: 0.004 }), SURF.web, bone);
  };
  pouch(213, 0.098, 0.128, 0.05, 'pouchSide');
  pouch(248, 0.082, 0.104, 0.044, 'pouchR');
  pouch(296, 0.094, 0.112, 0.048, 'pouchL');
  pouch(42, 0.066, 0.086, 0.034, 'hips');

  // Cradles for the ember flasks on the right hip. The flasks themselves are the weapon's own model, hung here in play.
  b.mounts = [150, 173].map((deg) => {
    const f = face(deg, -0.04, ride + 0.05), up = (x, y, z, r) => f.clone().multiply(place([x, y, z], r));
    b.add(block(up(0, 0.012, -0.044), 0.026, 0.11, 0.008, { r: 0.004 }), SURF.iron, 'flask');
    b.add(xf(ring(0.0465, [[-0.001, -0.007], [0.0025, -0.007], [0.0025, 0.007], [-0.001, 0.007]], 26), up(0, -0.03, 0)), SURF.web, 'flask');
    return f;
  });
  // Faulds: hinged side plates below the belt.
  const hip = new Loft([{ t: 0, c: [0.02, 0.8, -0.004], rx: 0.262, rf: 0.18, rb: 0.18, n: 2.4 }, { t: 1, c: [0.01, 1.0, -0.004], rx: 0.226, rf: 0.165, rb: 0.182, n: 2.4 }]);
  const fm = hip.map(4, 0.5, { h: 0.006, flat: 0.25 });
  b.both(plate(fm, outline([[-0.07, 0.07], [0.07, 0.07], [0.082, -0.03], [0.05, -0.085], [-0.045, -0.085], [-0.08, -0.03]], 0.016, 0.017), { t: 0.01, b: 0.0026, crown: 0.004, loops: 5, back: true, face: [[0.009, 0.0014], [0.0125, 0.0014, 1], [0.015, -0.001]] }), SURF.plate, 'fauldL');
  b.both(scatter(fm, [[-0.056, 0.052], [0.056, 0.052], [0.062, -0.03], [-0.06, -0.03], [0, -0.07]], rivet(0.0052), 0.0015), SURF.steel, 'fauldL');
  for (const x of [-0.04, 0.04]) b.both(block(frameAt(fm(x, 0.08, 0.002), v(0, 1, 0), v(1, 0.12, 0)), 0.024, 0.05, 0.006, { r: 0.005 }), SURF.web, 'fauldL');

  // Front apron: a short hide flap with an iron plate, closing the fork.
  const apron = (x, y, h) => v(x, 0.895 + y, 0.162 - 1.4 * x * x + 0.02 * (0.1 - y) + h);
  const shield = (x, y, h) => apron(x, y - 0.018, h + 0.008);
  b.add(plate(apron, outline([[-0.07, 0.075], [0.07, 0.075], [0.075, -0.07], [0.03, -0.105], [-0.03, -0.105], [-0.075, -0.07]], 0.014, 0.016), { t: 0.006, b: 0.002, loops: 3, back: true, face: [[0.007, 0], [0.0085, -0.0012]] }), SURF.hide, 'apron');
  b.add(plate(shield, outline([[-0.042, 0.055], [0.042, 0.055], [0.044, -0.035], [0, -0.062], [-0.044, -0.035]], 0.01, 0.014), { t: 0.008, b: 0.0022, loops: 3, crown: 0.004, face: [[0.008, 0], [0.01, -0.0018]] }), SURF.plate, 'apron');
  b.add(scatter(shield, [[-0.032, 0.044], [0.032, 0.044], [0, -0.046]], rivet(0.005)), SURF.steel, 'apron');

  // Storm skirt: two waxed canvas tails behind the thighs, hemmed in hide.
  const len = 0.25, tailAt = (u, t) => {
    const fold = (0.017 * Math.sin(u * 7.4 + 0.6) + 0.006 * Math.sin(u * 15 + t * 3)) * smooth(0.02, 0.6, t);
    return v(0.103 + u * lerp(0.095, 0.08, t), 0.985 - len * t * (1 + 0.16 * u) - 0.014 * u * u * t, -0.176 - 0.03 * t - 0.018 * (1 - u * u) * (1 - t * 0.4) + fold);
  };
  const us = range(-1, 1, 16), vs = range(0, 1, 11);
  const sheet = (z, o) => grid((t, u) => { const p = tailAt(u, t); return [p.x, p.y, p.z + z, t > 0.99 || Math.abs(u) > 0.99 ? 0.8 : 0]; }, vs, us, o);
  // Two faces so the lining shows when the tails fly up.
  const back = sheet(0, {}), lining = sheet(0.004, { inside: true });
  const sway = (x, y) => { const f = 1 - smooth(0.9, 0.985, y), k = 1 - smooth(0.85, 0.94, y), m = 1 - smooth(0.765, 0.855, y); return [['hips', 1 - f], ['flapL', f * (1 - k)], ['tailL', f * k * (1 - m)], ['hemL', f * k * m]]; };
  b.both(join(back, lining), SURF.canvas, sway, UNDER);
  const hem = range(-1, 1, 16).map((u) => tailAt(u, 0.955).add(v(0, 0, -0.0015)));
  b.both(sweep(new Path(hem, { up: v(0, 0, -1) }), strapProfile(0.026, 0.004), 20), SURF.hide, sway, UNDER);
}

// ---------------------------------------------------------------- decals

function decalGeometry(index) {
  const p = [], uv = [], si = [], ix = [], nrm = [];
  /** Lay a stencil on a plate map; `mir` moves it to the other side of the body. */
  const add = (map, w, h, cell, bone, { h0 = 0.0012, nx = 8, ny = 6, mir = false } = {}) => {
    const base = p.length / 3, o = map(0, 0, 0);
    const ax = map(0.002, 0, 0).sub(o), ay = map(0, 0.002, 0).sub(o), n = map(0, 0, 0.002).sub(o);
    const right = ax.cross(ay).dot(n) > 0, s = right === mir ? -1 : 1, k = mir ? -1 : 1;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const x = (i / nx - 0.5) * w * s, y = (j / ny - 0.5) * h, q = map(x, y, h0), m = map(x, y, h0 + 0.004).sub(q).normalize();
      p.push(q.x * k, q.y, q.z); nrm.push(m.x * k, m.y, m.z); si.push(index[bone], 0, 0, 0);
      uv.push(cell[0] + (i / nx) * cell[2], cell[1] + (1 - j / ny) * cell[3]);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, c = a + nx + 1; ix.push(a, a + 1, c, a + 1, c + 1, c); }
  };
  const cowl = cowlMap(0.0565), front = CUIRASS.map(90, cuT(1.345), { flat: 0.28 }), to = outerThigh();
  add((x, y, h) => cowl(x, y - 0.01, h), 0.085, 0.085, DECALS.number, 'chest', { h0: 0.0014, ny: 12 });
  // Keep her stencil clear of the nape hoses, on the centre guard.
  add(HELMET.map(270, helT(1.782), { h: 0.0105, flat: 0.3 }), 0.098, 0.039, DECALS.name, 'head');
  add((x, y, h) => front(x + 0.108, y + 0.035, h - 0.001), 0.09, 0.045, DECALS.depth, 'chest', { h0: 0.004 });
  add((x, y, h) => to(x, y - 0.02, h + 0.004), 0.074, 0.037, DECALS.lot, 'upperLegR', { mir: true });
  const g = new THREE.BufferGeometry(), sw = new Float32Array(si.length);
  for (let k = 0; k < sw.length; k += 4) sw[k] = 1;
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(ix);
  return g;
}

// ---------------------------------------------------------------- assembly

let cached = null;

// The captured roll is unladen. Find the actual surfaces that can now take
// her weight, from a boot edge to the runners and back onto the belt.
function supports({ attributes: { position, skinIndex, skinWeight } }, order, rest) {
  const points = { chest: [], head: [], pauldronL: [], pauldronR: [], hips: [], footL: [], footR: [], toeL: [], toeR: [], pouchSide: [], pouchL: [], pouchR: [] };
  for (let i = 0; i < position.count; i++) {
    // Sole tread uses two weights even at the heel and the toe where only
    // one of the joints drives it. Ignore the flexible section in between.
    const joint = skinWeight.getX(i) === 1 ? skinIndex.getX(i) : skinWeight.getY(i) === 1 ? skinIndex.getY(i) : -1;
    if (joint < 0) continue;
    const name = order[joint].name;
    if (!points[name]) continue;
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i), c = rest[name];
    if (name === 'chest' && z > -0.28) continue;
    points[name].push(x - c.x, y - c.y, z - c.z);
  }
  return Object.entries(points).map(([name, xyz]) => ({ name, xyz: Float32Array.from(xyz) }));
}

export async function buildWarden(ctx, { variant = 'voss' } = {}) {
  const look = VARIANTS[variant] || VARIANTS.voss, sheet = paintDecals(look);
  await loadTextures(ctx.renderer);
  const { bones, order, rest, index } = createBones();
  if (!cached) {
    // Geometry never differs between variants, so it is built once.
    const b = new MeshBuilder(index);
    for (const make of [torso, collarAndHelmet, exchanger, pauldrons, arms, hands, belt, legs, boots]) { make(b); await breath(); }
    const skin = b.build();
    cached = { ...skin, visor: visorGeometry(index), decals: decalGeometry(index), mounts: b.mounts, supports: supports(skin.armour, order, rest) };
  }
  const root = new THREE.Group(), tilt = new THREE.Group(), socket = new THREE.Group();
  root.name = `warden-${variant}`;
  root.add(tilt);
  tilt.add(bones.hips, socket);

  const suit = suitMaterial(ctx, { stripe: look.stripe }), glass = visorMaterial(), decal = decalMaterial(await sheet);
  suit.color.setScalar(look.tint);
  const skeleton = new THREE.Skeleton(order);
  const skinned = (name, geo, mat, shadow) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.name = `warden-${name}`;
    m.castShadow = shadow; m.receiveShadow = true;
    // Poses such as the roll leave the bind bounds, and the player is always near the camera anyway.
    m.frustumCulled = false;
    tilt.add(m);
    return m;
  };
  const under = skinned('under', cached.under, suit, true), mesh = skinned('armour', cached.armour, suit, true);
  const visor = skinned('visor', cached.visor, glass, false), decals = skinned('decals', cached.decals, decal, false);
  root.updateMatrixWorld(true);
  skeleton.calculateInverses();
  for (const m of [under, mesh, visor, decals]) m.bind(skeleton, m.matrixWorld);
  // The helmet is modelled clear of the collar and then seated into it, which folds the neck bellows.
  bones.head.position.y -= 0.036;
  bones.head.scale.setScalar(0.88);

  const us = suit.userData.uniforms, uv = glass.userData.uniforms;
  // What keeps light off the rest of her: [bone, offset, bone, offset, radius].
  const o = (x = 0, y = 0, z = 0) => v(x, y, z);
  const shades = [
    ['chest', o(0, 0.08, 0), 'hips', o(0, -0.1, 0), 0.18], ['chest', o(0, 0.14, -0.255), 'chest', o(0, -0.1, -0.255), 0.13], ['head', o(0, 0.13, 0.01), 'head', o(0, 0.14, 0.01), 0.13],
    ...['L', 'R'].flatMap((s) => [
      [`upperArm${s}`, o(), `lowerArm${s}`, o(), 0.085], [`lowerArm${s}`, o(), `hand${s}`, o(), 0.07],
      [`upperLeg${s}`, o(0, -0.06, 0), `lowerLeg${s}`, o(), 0.1], [`lowerLeg${s}`, o(), `foot${s}`, o(), 0.08],
    ]),
  ];
  if (shades.length !== SHADES) throw new Error('warden: shade count');
  const spot = v(), up = v();
  const shade = (_r, _s, camera) => {
    const view = camera.matrixWorldInverse;
    shades.forEach(([a, pa, c, pc, r], i) => {
      us.uOccA.value[i].set(...spot.copy(pa).applyMatrix4(bones[a].matrixWorld).applyMatrix4(view), r);
      us.uOccB.value[i].set(...spot.copy(pc).applyMatrix4(bones[c].matrixWorld).applyMatrix4(view), 0);
    });
    up.set(0, 1, 0).transformDirection(view); spot.setFromMatrixPosition(root.matrixWorld).applyMatrix4(view);
    us.uFloor.value.set(up.x, up.y, up.z, -up.dot(spot));
  };
  under.onBeforeRender = mesh.onBeforeRender = shade;
  return {
    root, tilt, socket, mounts: cached.mounts, mesh, under, visor, decals, skeleton, bones, rest, variant,
    triangles: [cached.under, cached.armour, cached.visor, cached.decals].reduce((n, g) => n + g.index.count / 3, 0),
    rollLift() {
      const floor = root.matrixWorld.elements[13];
      let low = floor;
      for (const { name, xyz } of cached.supports) {
        const m = bones[name].matrixWorld.elements;
        for (let k = 0; k < xyz.length; k += 3) {
          low = Math.min(low, m[13] + m[1] * xyz[k] + m[5] * xyz[k + 1] + m[9] * xyz[k + 2]);
        }
      }
      return floor - low;
    },
    /** 1 is solid; lower values dissolve the character when the camera is pushed into it. */
    setFade(f) { us.uFade.value = uv.uFade.value = f; decal.opacity = f; },
    /** 0..1 furnace glow deep between the exchanger fins. */
    setHeat(h) { us.uHeat.value = h; },
    setWet(w) { us.uWet.value = w; },
    dispose() { suit.dispose(); glass.dispose(); decal.map.dispose(); decal.dispose(); skeleton.dispose(); },
  };
}
