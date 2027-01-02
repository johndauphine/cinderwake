/** Architecture of the foundry: floor, walls, terrace, channel, gates, colonnade, roof and services. */
import * as THREE from 'three';
import { cBeam, chainLink, chamferBox, crease, drum, extrude, hexBolt, lathe, noise3, railBar, roofSheet, sheetGrid, slab, splitPoly, tube, bendPath, voussoir } from './geo.js';
import { M, along, facing } from './kit.js';
import { BONE, IRON, OCHRE, PALE, RED, RUST, SOOT, TEAL, WORN, v3 } from './fittings.js';
import {
  BED, BREACH, BRIDGE, BUTTRESS, CHANNEL, COLUMNS, CRUCIBLE, DECK, GAP, GATES, HALF_X, HALF_Z, PROPS, RAMPS, RISERS, STAGES, STAGE_H, TERRACE, WALL, heightAt, onWall, railSegments,
} from './layout.js';
import { breath } from '../core/breath.js';
import { coupling, roofCurl, roofSplit } from './foundry.js';
import { valveCase, valveWheel } from './sluice.js';

/** Depth of the firing chamber behind each kiln throat. */
const HEARTH = 2.5;

/** Sign of the wall-local X axis relative to the `at` coordinate. */
const SIGN = { N: 1, S: -1, W: -1, E: 1 };

export async function buildShell(kit, f, props, out) {
  const { rng } = kit;
  const UP = v3(0, 1, 0);

  // ---------------------------------------------------------------- floor

  function paving(x0, x1, z0, z1, y, { max = 2.7, mat = 'basaltFloor', tint = [1, 1, 1], thick = 0.16, crack = 0.3 } = {}) {
    const w = x1 - x0, d = z1 - z0;
    const lim = max * rng.range(0.72, 1);
    if (w > lim || d > lim) {
      const t = rng.range(0.4, 0.6);
      const o = { max, mat, tint, thick, crack };
      // These slabs are the only source of joints: the floor material is one plain split face.
      const zc = z0 + d * t;
      if (w > d) { paving(x0, x0 + w * t, z0, z1, y, o); paving(x0 + w * t, x1, z0, z1, y, o); } else { paving(x0, x1, z0, zc, y, o); paving(x0, x1, zc, z1, y, o); }
      return;
    }
    const e = 0.011, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    let polys = [[[x0 + e - cx, z0 + e - cz], [x1 - e - cx, z0 + e - cz], [x1 - e - cx, z1 - e - cz], [x0 + e - cx, z1 - e - cz]]];
    const cracked = rng() < crack;
    if (cracked) for (let i = rng.int(1, 3); i > 0; i--) {
      const a = rng() * 6.283, p = [rng.range(-0.3, 0.3) * w, rng.range(-0.3, 0.3) * d];
      polys = polys.flatMap((q) => splitPoly(q, p, [Math.cos(a), Math.sin(a)]));
      if (rng() < 0.4) break;
    }
    // The low light never reaches the west side, so its floor is darker stone: the walls stand out from it.
    const base = y + rng.range(-0.02, 0.006), t = rng.range(0.8, 1) * (1 - 0.3 * Math.min(1, Math.max(0, (-10 - cx) / 7)));
    for (const p of polys) {
      const g = slab(p, thick, cracked ? 0.018 : 0.026, 0.14);
      kit.add(mat, g, M(cx, base + (cracked ? rng.range(-0.022, 0.004) : 0), cz, 0, rng.range(-0.005, 0.005), rng.range(-0.005, 0.005)), { tint: tint.map((c) => c * t), grime: 0, streak: 0, vary: 0.12, shadow: false });
    }
    if (cracked) f.chips(cx, cz, Math.min(w, d) * 0.4, 5, y, 0.022);
  }

  function floor() {
    const X = HALF_X, Z = HALF_Z, C = CHANNEL, D0 = -11.15, D1 = -10.05;
    paving(-X, C.x0, -Z, D0, 0); paving(TERRACE.x1, C.x0, D1, Z, 0); paving(-X, TERRACE.x1, D1, TERRACE.z0, 0);
    paving(-X, TERRACE.x1, TERRACE.z1, Z, 0); paving(C.x0, C.x1, C.z1, Z, 0); paving(C.x1, X, -Z, Z, 0, { max: 2 });
    paving(C.x0, C.x1, BRIDGE.z0, BRIDGE.z1, 0, { max: 2, crack: 0.15 });
    paving(C.x0, C.x1, C.z0 - 3, C.z1, BED, { max: 3, tint: [0.7, 0.8, 0.76] });
    // Bed of dark mortar that shows in the joints.
    for (const [x0, x1, z0, z1, y] of [[-X, C.x0, -Z, Z, 0], [C.x1, X, -Z, Z, 0], [C.x0, C.x1, C.z1, Z, 0], [C.x0, C.x1, BRIDGE.z0, BRIDGE.z1, 0], [C.x0, C.x1, C.z0 - 3, C.z1, BED]]) {
      f.box('basaltFloor', x1 - x0, 0.1, z1 - z0, (x0 + x1) / 2, y - 0.105, (z0 + z1) / 2, { tint: [0.4, 0.4, 0.4], grime: 0, streak: 0, shadow: false });
    }
    // Drain trench from the west sluice to the channel, under iron grates.
    for (const z of [D0 + 0.05, D1 - 0.05]) f.box('blackIron', C.x0 + X, 0.05, 0.09, (C.x0 - X) / 2, -0.012, z, { grime: 0, c: 0.01 });
    for (let x = -X; x < C.x0 - 0.1; x += 1.3) {
      const w = Math.min(1.28, C.x0 - x), y = rng.range(-0.03, -0.018);
      f.box('gantryGrate', w, 0.03, 0.9, x + w / 2, y, (D0 + D1) / 2, { rx: rng.range(-0.012, 0.012), grime: 0, c: 0.006 });
      for (const s of [-1, 1]) f.box('blackIron', 0.04, 0.045, 0.92, x + w / 2 + s * (w / 2 - 0.03), y, (D0 + D1) / 2, { grime: 0, c: 0.006 });
    }
    f.box('basaltBlock', C.x0 + X, 0.05, 1.1, (C.x0 - X) / 2, -0.42, (D0 + D1) / 2, { tint: [0.3, 0.32, 0.32], grime: 0, shadow: false });
    // Cart tracks sunk flush with the paving.
    for (const [cx, z0, z1] of [[14, -22.6, 23.8], [-13.7, -21, 23.8]]) {
      for (const s of [-0.5, 0.5]) {
        f.box('blackIron', 0.24, 0.03, z1 - z0, cx + s, -0.006, (z0 + z1) / 2, { grime: 0, tint: SOOT, c: 0.006, shadow: false });
        for (let z = z0; z < z1; z += 5.8) kit.add('blackIron', railBar(Math.min(5.78, z1 - z), 0.6), M(cx + s, -0.066, z + Math.min(5.78, z1 - z) / 2), { grime: 0, tint: IRON });
      }
      for (let z = z0 + 0.5; z < z1; z += 1.45) if (rng() < 0.72) {
        f.box('blackIron', 1.25, 0.018, 0.13, cx, 0.002, z, { grime: 0, tint: RUST, c: 0.004, shadow: false });
        for (const s of [-0.62, -0.38, 0.38, 0.62]) f.rivets(v3(cx + s, 0.01, z), v3(), 1, UP, 0.026);
      }
    }
  }

  // ---------------------------------------------------------------- channel

  function channel() {
    const C = CHANNEL, runs = [[C.z0, BRIDGE.z0], [BRIDGE.z1, C.z1]];
    for (const [z0, z1] of runs) for (const s of [0, 1]) {
      const x = s ? C.x1 + 0.3 : C.x0 - 0.3;
      for (let r = 0; r < 2; r++) for (let z = z0, i = 0; z < z1 - 0.05; i++) {
        let w = rng.range(1, 1.7) * (i === 0 && r ? 0.6 : 1);
        if (z1 - z - w < 0.5) w = z1 - z;
        f.stone(w - 0.014, 0.52, 0.62, x, BED + 0.26 + r * 0.53, z + w / 2, s ? -Math.PI / 2 : Math.PI / 2, { tint: [0.72, 0.82, 0.76], chip: 0.6, joint: true, mat: r ? 'rubble' : 'wetConcrete' });
        z += w;
      }
      // Solid ground behind the facing stones.
      f.box('basaltBlock', 0.34, 1.14, z1 - z0, x + (s ? 0.12 : -0.12), BED + 0.5, (z0 + z1) / 2, { tint: [0.3, 0.32, 0.32], shadow: false });
      // Iron nosing along the quay edge.
      f.box('blackIron', 0.1, 0.05, z1 - z0, s ? C.x1 + 0.05 : C.x0 - 0.05, -0.022, (z0 + z1) / 2, { grime: 0, c: 0.012 });
      for (let z = z0 + 1.2; z < z1; z += 4.7) {
        const e = s ? -1 : 1, px = s ? C.x1 : C.x0;
        kit.add('blackIron', new THREE.TorusGeometry(0.11, 0.02, 8, 18), M(px + e * 0.05, -0.42, z, Math.PI / 2 + 0.2));
        f.box('blackIron', 0.03, 0.14, 0.14, px + e * 0.012, -0.3, z);
      }
    }
    // Bridge faces: barred culverts, so the water passes but nobody does.
    for (const s of [-1, 1]) {
      const z = s < 0 ? BRIDGE.z0 : BRIDGE.z1, w = C.x1 - C.x0;
      f.box('basaltBlock', w, 1.05, 0.1, (C.x0 + C.x1) / 2, BED + 0.52, z - s * 0.5, { tint: [0.16, 0.18, 0.18] });
      for (let i = 0; i < 4; i++) f.stone(0.85, 1.05, 0.6, C.x0 + 0.42 + i * ((w - 0.85) / 3), BED + 0.52, z - s * 0.3, 0, { tint: [0.75, 0.84, 0.8] });
      for (let i = 0; i < 6; i++) f.stone(w / 6 - 0.012, 0.34, 0.62, C.x0 + (i + 0.5) * (w / 6), -0.3, z - s * 0.31, 0, { chip: 0.5 });
      for (let x = C.x0 + 0.9; x < C.x1 - 0.8; x += 0.17) kit.add('blackIron', tube([v3(x, BED, z - s * 0.2), v3(x, -0.4, z - s * 0.2)], 0.017, 6, false), null, { tint: RUST });
      f.box('blackIron', w, 0.06, 0.12, (C.x0 + C.x1) / 2, -0.02, z - s * 0.06, { grime: 0 });
    }
    // Ground under the bed, reaching in below the banks so no light comes up at their foot.
    for (const [z0, z1] of runs) f.box('basaltBlock', C.x1 - C.x0 + 1.4, 0.3, z1 - z0 + 0.6, (C.x0 + C.x1) / 2, BED - 0.17, (z0 + z1) / 2, { tint: [0.3, 0.32, 0.32], shadow: false });
    for (const r of RAMPS.filter((q) => q.kind === 'stone')) stoneRamp(r);
  }

  function stoneRamp(r) {
    const lenX = r.x1 - r.x0, lenZ = r.z1 - r.z0, alongX = r.axis === 'x', L = alongX ? lenX : lenZ, W = alongX ? lenZ : lenX;
    // Local frame: +X climbs, origin at the foot.
    const climb = r.h1 > r.h0 ? 1 : -1, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, rise = Math.abs(r.h1 - r.h0);
    const yaw = alongX ? (climb > 0 ? 0 : Math.PI) : climb > 0 ? -Math.PI / 2 : Math.PI / 2, tilt = Math.atan2(rise, L), n = 5;
    kit.in(M(cx, Math.min(r.h0, r.h1), cz, yaw), () => {
      kit.add('basaltBlock', extrude([[-L / 2, -0.05], [L / 2, -0.05], [L / 2, rise - 0.14], [-L / 2 + 0.2, -0.04]], W - 0.02), null, { tint: [0.7, 0.78, 0.74] });
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
        const t = (i + 0.5) / n, k = rng.range(-0.012, 0.004);
        const b = f.block(L / n / Math.cos(tilt) - 0.015, 0.15, W / 3 - 0.015, { amp: 0.012, round: 0.03, chip: 0.3 });
        kit.add('basaltFloor', b.g, M((t - 0.5) * L + Math.sin(tilt) * 0.075, rise * t - 0.075 * Math.cos(tilt) + k, (j - 1) * (W / 3), 0, 0, tilt, ...b.s), { tint: [0.86, 0.9, 0.88], grime: 0.3 });
      }
      // Grip cleats across the slope.
      for (let i = 1; i < 9; i++) f.box('blackIron', 0.05, 0.02, W * 0.8, (i / 9 - 0.5) * L, (rise * i) / 9 + 0.006, 0, { rz: tilt, tint: RUST, grime: 0, c: 0.005 });
    });
  }

  /** Raised working floors: two courses of facing stone, an iron nosing and their own paving. */
  function stages() {
    for (const s of STAGES) {
      const W = s.x1 - s.x0, D = s.z1 - s.z0, cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
      f.box('basaltBlock', W - 0.9, STAGE_H - 0.2, D - 0.9, cx, (STAGE_H - 0.2) / 2, cz, { tint: [0.3, 0.32, 0.32], shadow: false });
      for (const [len, x, z, yaw] of [[W, cx, s.z1, 0], [W, cx, s.z0, Math.PI], [D, s.x1, cz, Math.PI / 2], [D, s.x0, cz, -Math.PI / 2]]) kit.in(M(x, 0, z, yaw), () => {
        for (let r = 0; r < 2; r++) for (let u = -len / 2, i = 0; u < len / 2 - 0.05; i++) {
          let w = rng.range(0.9, 1.5) * (i === 0 && r ? 0.55 : 1);
          if (len / 2 - u - w < 0.45) w = len / 2 - u;
          f.stone(w - 0.014, 0.42, 0.6, u + w / 2, 0.2 + r * 0.43, -0.31, 0, { chip: 0.6, joint: true });
          u += w;
        }
        f.box('blackIron', len, 0.14, 0.05, 0, STAGE_H - 0.075, -0.03, { grime: 0, tint: RUST, c: 0.012 });
        f.rivets(v3(-len / 2 + 0.12, STAGE_H - 0.075, -0.004), v3(len / 2 - 0.12, STAGE_H - 0.075, -0.004), Math.round(len / 0.4), v3(0, 0, 1), 0.02);
      });
      paving(s.x0 + 0.04, s.x1 - 0.04, s.z0 + 0.04, s.z1 - 0.04, STAGE_H, { max: 2, crack: 0.35 });
    }
  }

  // ---------------------------------------------------------------- walls

  /** Stretches of wall that came down in one piece: [centre, half width, depth]. The rest keeps its level top. */
  const BITES = {
    N: [[-27.6, 3, 2.2], [29, 2.6, 2]], S: [[-19.5, 5, 3.6], [11.5, 3.4, 2.6], [25.4, 3.6, 3.4]],
    W: [[-12.4, 3.4, 3.4], [10.8, 3.1, 2.8], [22.6, 2.6, 3]], E: [[-11.6, 3.9, 3.6], [10.4, 2.7, 2.2], [22.2, 3.2, 3.4]],
  };
  /** 0 on standing wall, up to 1 in the heart of a collapse; steep on one flank, a long slope on the other. */
  function bite(key, at) {
    for (const [c, hw, depth] of BITES[key]) {
      const t = 1 - Math.abs(at - c) / (at < c ? hw * 0.55 : hw * 1.35);
      if (t > 0) return [t ** 0.65, depth];
    }
    return [0, 0];
  }
  function profile(key, at) {
    const [k, depth] = bite(key, at), level = Math.round(noise3(at * 0.07 + key.charCodeAt(0), 3.1, 0.5) * 3) * 0.78;
    let h = (key === 'N' ? 7.7 : 8.9) + level * (key === 'N' ? 0.67 : 1);
    if (k) h = Math.max(7.05, h - k * depth - (noise3(at * 1.4, key.charCodeAt(0), 7) - 0.4) * 1.1);
    if (key === 'N') {
      // The breach tears down in steps on both sides.
      const d = at < 0 ? BREACH.x0 - at : at - BREACH.x1;
      const g = Math.min(at - GAP.x0, GAP.x1 - at);
      h = d < 0 ? (g > 0 ? 0.5 - Math.min(1.7, g * 1.5) : 0.95 + 0.6 * noise3(at * 0.8, 4, 4)) : Math.min(h, 2 + d * 1.5 + 2.4 * noise3(at * 0.7, 9, 2));
    }
    return h;
  }
  const holesOf = (key) => GATES.filter((g) => g.wall === key).map((g) => ({ a: g.at - g.w / 2, b: g.at + g.w / 2, y0: g.y, top: g.y + g.h }));

  function wall(key) {
    const w = WALL[key], sg = SIGN[key], holes = holesOf(key), course = 0.78, base = key === 'N' ? BED : 0;
    const [ox, oz] = onWall(w, 0, 0);
    kit.in(M(ox, 0, oz, w.yaw), () => {
      const y00 = base ? -1.22 : -0.02;
      /** Height of the stone actually laid, per quarter metre, so the mortar behind never stands above it. */
      const laid = new Map();
      const torn = (at) => bite(key, at)[0] > 0 || (key === 'N' && at > BREACH.x0 - 6 && at < BREACH.x1 + 6);
      for (let r = 0, y = y00; y < 12; r++, y += course) {
        for (let u = w.from - 0.9 - rng() * 0.8; u < w.to + 0.9;) {
          const nearTop = y + course * 2.2 > profile(key, u + 0.6) && torn(u + 0.6);
          let a = u, b = a + rng.range(1.15, 2.1) * (nearTop ? 0.5 : 1);
          u = b;
          const mid = (a + b) / 2, limit = profile(key, mid);
          if (y + course * 0.75 > limit) continue;
          for (const h of holes) if (y < h.top - 0.1 && y + course > h.y0 + 0.1) {
            if (a < h.b && b > h.a) { if (a < h.a) b = h.a; else if (b > h.b) a = h.b; else { a = b; } }
          }
          if (b - a < 0.22) continue;
          const crown = y + course * 1.75 > limit, band = Math.abs(y - y00 - (base ? 10 : 8) * course) < 0.1, plinth = r === (base ? 2 : 0) || r === (base ? 1 : -1);
          const loose = crown && torn(mid), depth = loose ? rng.range(0.6, 1) : 0.95, push = (plinth ? 0.1 : 0) + (band && !crown ? 0.14 : 0) + rng.range(-0.045, 0.035) + (rng() < 0.05 ? -0.03 : 0);
          // The stones on the broken sea wall roll out towards the breach.
          const shift = loose && key === 'N' && y > 1.5 ? (noise3(mid * 2.5, y * 2.1, 9) - 0.42) * 0.79 : 0;
          f.stone(b - a - 0.014, course - 0.014, depth, sg * (a + b) / 2, y + course / 2 - 0.34 * Math.abs(shift), -depth / 2 + push + 0.32 * shift, loose ? rng.range(-0.08, 0.08) : 0, {
            shadow: crown || (torn(mid) && y + course * 2.75 > limit), seg: y > 5 ? 1.1 : y > 3.2 ? 0.75 : 0.42, chip: loose ? 1 : 0.42, joint: !crown, open: torn(mid), slant: loose && limit > 2.2 && rng() < 0.22, amp: 0.032,
            rx: shift, rz: loose ? rng.range(-0.05, 0.05) + Math.sign(mid) * 1.3 * Math.abs(shift) : 0, streak: 1.1, vary: 0.3, tint: rng() < 0.12 ? [0.82, 0.88, 0.84] : [0.97, 0.98, 1],
          });
          for (let i = Math.ceil(a * 4 - 0.5); i + 0.5 < b * 4; i++) laid.set(i, Math.max(laid.get(i) ?? -9, y + (loose ? 0.1 : course)));
          // Packing stones in the upright joints, where a player in cover sees them.
          if (y < 3 && rng() < 0.6) f.chip(M(sg * b, y + rng.range(0.1, 0.9) * course, -0.085, rng() * 6, rng() * 3, 0, rng.range(0.035, 0.085)), 'rubble', 0.8);
        }
      }
      // Loose stones and torn iron along the broken crown.
      const crest = (at) => y00 + (Math.floor((profile(key, at) - course * 0.75 - y00) / course) + 1) * course;
      for (let u = w.from; u < w.to; u += 0.55) {
        const h = profile(key, u);
        if (!torn(u) || (key === 'N' && u > BREACH.x0 - 1.4 && u < BREACH.x1 + 1.4)) continue;
        for (let i = 0; i < 3; i++) kit.add('rubble', f.rock(), M(sg * (u + rng.range(-0.4, 0.4)), h - rng.range(0.35, 1), -rng.range(0.1, 0.9), rng() * 6, rng() * 6, 0, rng.range(0.14, 0.5)), { vary: 0.35, shadow: i === 0 });
        if (rng() < 0.22) kit.add('blackIron', tube(bendPath([v3(sg * u, h - 1.6, -0.4), v3(sg * u + 0.05, h - 0.2, -0.4), v3(sg * u + rng.range(-0.7, 0.7), h + rng.range(0.1, 0.8), rng.range(-0.7, 0.3))], 0.3), 0.018, 6), null, { tint: RUST });
      }
      // Weathered coping survives in runs along the standing lengths.
      for (let u = w.from; u < w.to - 1.5;) {
        const l = rng.range(1.3, 1.9), top = crest(u + 0.1);
        if (!torn(u) && !torn(u + l) && Math.abs(crest(u + l - 0.1) - top) < 0.01 && Math.abs(crest(u + l / 2) - top) < 0.01 && noise3(u * 0.16, key.charCodeAt(0), 9) > 0.36) {
          f.stone(l - 0.02, 0.27, 1.3, sg * (u + l / 2), top + 0.13, -0.42, 0, { chip: 0.5, streak: 1.1, vary: 0.3 });
        }
        u += l;
      }
      // Mortar bed just behind the face. It fills the joints and casts the shadow of the whole wall.
      for (let c = Math.floor(w.from * 2) - 2; c < w.to * 2 + 2; c++) {
        const u = c / 2, hole = holes.find((h) => u + 0.5 > h.a && u < h.b), top = Math.min(laid.get(c * 2) ?? -9, laid.get(c * 2 + 1) ?? -9) - 0.12;
        const y0 = hole ? hole.top + 0.1 : BED;
        if (top - y0 > 0.3) kit.add('rubble', new THREE.BoxGeometry(0.52, top - y0, 0.8), M(sg * (u + 0.25), (top + y0) / 2, -0.5), { tint: [0.9, 0.85, 0.76], streak: 0.3 });
      }
      // The same behind the jambs of each gate, where the courses are cut short.
      for (const h of holes) for (const [a, b] of [[h.a - 1.5, h.a - 0.04], [h.b + 0.04, h.b + 1.5]]) {
        f.box('basaltBlock', b - a, h.top + 0.5 - y00, 0.7, sg * (a + b) / 2, (h.top + 0.5 + y00) / 2, -0.55, { tint: [0.6, 0.61, 0.63] });
      }
      for (const [at, hw, proj] of BUTTRESS[key]) {
        const bh = Math.min(7.4, profile(key, at) - 0.6), n = Math.round(bh / 0.74);
        for (let i = 0; i < n; i++) {
          const t = i / n, d = proj * (t < 0.72 ? 1 : 1 - (t - 0.72) * 2.4) + 0.2;
          f.stone(hw * 2 - (i % 2) * 0.07, bh / n - 0.014, d, sg * at, (bh / n) * (i + 0.5), d / 2 - 0.2, 0, { chip: 0.6, streak: 1.1, flank: true });
        }
        // Wall anchor plate and tie rod end.
        f.box('blackIron', 0.62, 0.62, 0.05, sg * at, 3.4, proj + 0.02, { rz: Math.PI / 4, tint: RUST });
        kit.add('blackIron', drum(0.11, 0.12, 6), M(sg * at, 3.4, proj + 0.08, 0, Math.PI / 2));
        f.boltRing(v3(sg * at, 3.4, proj + 0.045), v3(0, 0, 1), 0.27, 4, 0.03);
      }
    });
    // Fallen stone along the foot, thin enough to step over.
    for (let i = 0; i < 26; i++) {
      const at = rng.range(w.from + 1, w.to - 1);
      if (holes.some((h) => at > h.a - 0.6 && at < h.b + 0.6) || (key === 'W' && at > TERRACE.z0 - 1 && at < TERRACE.z1 + 1) || (key === 'N' && at > 19 && at < 29)) continue;
      const [x, z] = onWall(w, at, -0.3);
      f.rubble(x, z, 0.55, 4, 0, 0.14); f.chips(x, z, 1, 9, 0, 0.032);
    }
  }

  function breach() {
    for (const [x, s] of [[BREACH.x0, -1], [BREACH.x1, 1]]) {
      f.rubble(x + s * 0.6, -HALF_Z - 1.6, 2.4, 46, -3.5, 0.7, 'rubble', 4.6);
      for (let i = 0; i < 5; i++) kit.add('blackIron', tube(bendPath([v3(x + s * 1.5, 1.6 + i * 0.75, -HALF_Z - 0.5), v3(x + s * 0.2 - s * i * 0.12, 1.7 + i * 0.72, -HALF_Z - 0.45), v3(x - s * rng.range(0.6, 1.4), 1.2 + i * 0.7 + rng.range(-0.5, 0.4), -HALF_Z - rng.range(0.1, 0.9))], 0.35), 0.02, 6), null, { tint: RUST });
    }
    // Solid heart of the sill either side of the gap, and stones that came to rest on it.
    for (const [a, b] of [[BREACH.x0 - 1, GAP.x0 - 0.3], [GAP.x1 + 0.3, BREACH.x1 + 1]]) {
      f.box('basaltBlock', b - a, 1.9, 0.5, (a + b) / 2, -0.35, -HALF_Z - 0.6, { tint: SOOT });
      for (let x = a + 1.4; x < b - 0.5; x += rng.range(0.9, 1.7)) f.stone(rng.range(0.4, 0.9), rng.range(0.25, 0.45), rng.range(0.4, 0.7), x, 1.15 + rng.range(-0.05, 0.1), -HALF_Z - 0.5, rng.range(-0.7, 0.7), { chip: 1, slant: rng() < 0.6, rz: rng.range(-0.2, 0.2) });
      for (let x = a + 1; x < b; x += 1.1) f.rubble(x, -HALF_Z - 2.2, 1.3, 9, -3.5, 0.75, 'rubble', 1.8);
    }
    // The gap: footings broken off below the floor, and the wall itself lying in the surf outside.
    const W = GAP.x1 - GAP.x0;
    f.box('basaltBlock', W + 0.8, 2.6, 1, (GAP.x0 + GAP.x1) / 2, -1.45, -HALF_Z - 0.35, { tint: [0.42, 0.44, 0.45] });
    for (let i = 0; i < 26; i++) {
      const t = rng(), x = GAP.x0 + rng.range(-1, W + 1), z = -HALF_Z - 1 - t * 6.5, k = rng.range(0.7, 1.5);
      f.stone(k * 1.5, k * 0.8, k, x, -0.75 - t * 2.9 + rng.range(-0.2, 0.3), z, rng() * 3, { chip: 1, rx: rng.range(-0.5, 0.5), rz: rng.range(-0.5, 0.5), slant: rng() < 0.3, tint: [0.72, 0.8, 0.78] });
    }
    for (const t of [0.1, 0.5, 0.9]) f.rubble(GAP.x0 + W * t, -HALF_Z - 2.4, 2.9, 24, -3.5, 0.75, 'rubble', 2.1);
    // Washed inside: stones low enough to step over, thinning out across the paving.
    for (let i = 0; i < 9; i++) f.rubble(rng.range(GAP.x0 + 0.4, GAP.x1 - 0.4), -HALF_Z + rng.range(0.2, 1), 0.8, 7, 0, 0.17);
    for (let i = 0; i < 14; i++) f.chips(rng.range(GAP.x0 - 1, GAP.x1 + 1), -HALF_Z + 0.4 + rng() ** 2 * 5, 0.9, 7, 0, 0.034);
    // Reinforcing bars drawn out of both broken ends.
    for (const [x, s] of [[GAP.x0, 1], [GAP.x1, -1]]) for (let i = 0; i < 5; i++) {
      const y = -0.5 + i * 0.32, z = -HALF_Z - 0.2 - (i % 3) * 0.3;
      kit.add('blackIron', tube(bendPath([v3(x - s * 0.8, y, z), v3(x + s * 0.12, y + 0.03, z), v3(x + s * rng.range(0.3, 0.65), y - rng.range(0.25, 0.7), z - rng.range(0.1, 0.5))], 0.2), 0.02, 6), null, { tint: RUST });
    }
  }

  // ---------------------------------------------------------------- terrace

  function terrace() {
    const T = TERRACE, W = T.x1 - T.x0;
    // Masonry core faces between iron posts, set back under the deck edge.
    const face = (len, cx, cz, yaw) => kit.in(M(cx, 0, cz, yaw), () => {
      for (let r = 0; r < 3; r++) for (let x = -len / 2, i = 0; x < len / 2 - 0.05; i++) {
        let w = rng.range(1, 1.6) * (i === 0 && r % 2 ? 0.55 : 1);
        if (len / 2 - x - w < 0.4) w = len / 2 - x;
        f.stone(w - 0.014, 0.71, 0.6, x + w / 2, 0.355 + r * 0.72, -0.58, 0, { chip: 0.5, joint: true, tint: [0.86, 0.9, 0.92] });
        x += w;
      }
      f.box('basaltBlock', len - 0.1, DECK - 0.3, 0.3, 0, (DECK - 0.3) / 2, -0.62, { tint: [0.3, 0.31, 0.33], shadow: false });
      const n = Math.round(len / 2.9);
      for (let i = 0; i <= n; i++) {
        const x = (i / n - 0.5) * (len - 0.24);
        f.beam(v3(x, 0.02, -0.14), v3(x, DECK - 0.2, -0.14), 0.2, 0.2, { roll: 0 });
        f.box('blackIron', 0.36, 0.03, 0.3, x, 0.015, -0.15);
        for (const s of [-1, 1]) if (Math.abs(x + s * 0.5) < len / 2) f.strut(v3(x + s * 0.06, DECK - 0.8, -0.14), v3(x + s * 0.6, DECK - 0.24, -0.14), 0.06);
      }
      kit.add('blackIron', cBeam(len, 0.26, 0.1, 0.022), M(0, DECK - 0.15, -0.1, -Math.PI / 2), { grime: 0 });
      f.rivets(v3(-len / 2 + 0.1, DECK - 0.09, 0.002), v3(len / 2 - 0.1, DECK - 0.09, 0.002), Math.round(len / 0.24), v3(0, 0, 1), 0.02);
      f.pipe([v3(-len / 2 + 0.2, DECK - 0.42, -0.2), v3(len / 2 - 0.2, DECK - 0.42, -0.2)], 0.06, { joint: 2.4 });
    });
    face(T.z1 - T.z0, T.x1, (T.z0 + T.z1) / 2, Math.PI / 2);
    face(W, (T.x0 + T.x1) / 2, T.z0, Math.PI); face(W, (T.x0 + T.x1) / 2, T.z1, 0);
    f.box('basaltBlock', W - 0.5, 0.1, T.z1 - T.z0 - 0.5, (T.x0 + T.x1) / 2 - 0.2, DECK - 0.42, (T.z0 + T.z1) / 2, { tint: [0.35, 0.36, 0.38], grime: 0, shadow: false });
    // Deck plates in frames, a few replaced by solid patches.
    const nx = 5, nz = 9, pw = (W - 0.2) / nx, pd = (T.z1 - T.z0 - 0.2) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = T.x0 + 0.1 + (i + 0.5) * pw, z = T.z0 + 0.1 + (j + 0.5) * pd, solid = rng() < 0.2;
      kit.in(M(x, DECK, z, 0, rng.range(-0.004, 0.004), rng.range(-0.004, 0.004)), () => {
        f.box(solid ? 'rivetPlate' : 'gantryGrate', pw - 0.1, 0.035, pd - 0.1, 0, -0.025, 0, { grime: 0, c: 0.006, tint: solid ? RUST : IRON });
        for (const s of [-1, 1]) {
          f.box('blackIron', pw - 0.015, 0.05, 0.05, 0, -0.026, s * (pd / 2 - 0.032), { grime: 0, c: 0.008 });
          f.box('blackIron', 0.05, 0.05, pd - 0.1, s * (pw / 2 - 0.032), -0.026, 0, { grime: 0, c: 0.008 });
          for (const t of [-1, 1]) f.rivets(v3(s * (pw / 2 - 0.05), -0.002, t * (pd / 2 - 0.05)), v3(), 1, UP, 0.018);
        }
      });
    }
    for (const r of RAMPS) if (r.kind !== 'stone') ironRamp(r);
    // Rails: draw the sloped ones as one run each.
    const segs = railSegments(1);
    for (const s of segs) f.handrail(s.a, s.b, { tint: WORN });
  }

  function ironRamp(r) {
    const alongX = r.axis === 'x', L = alongX ? r.x1 - r.x0 : r.z1 - r.z0, W = alongX ? r.z1 - r.z0 : r.x1 - r.x0;
    const climb = r.h1 > r.h0 ? 1 : -1, yaw = alongX ? (climb > 0 ? 0 : Math.PI) : climb > 0 ? -Math.PI / 2 : Math.PI / 2;
    kit.in(M((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2, yaw), () => {
      const tilt = Math.atan2(DECK, L), hyp = Math.hypot(DECK, L);
      for (const s of [-1, 1]) {
        kit.add('blackIron', cBeam(hyp - 0.12, 0.28, 0.09, 0.02), M(-0.02, DECK / 2 - 0.17, s * (W / 2 - 0.012), s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? -tilt : tilt), {});
        for (const t of [0.34, 0.68]) {
          const x = (t - 0.5) * L;
          f.beam(v3(x, 0.02, s * (W / 2 - 0.14)), v3(x, DECK * t - 0.28, s * (W / 2 - 0.14)), 0.14, 0.12);
        }
        f.strut(v3(-0.32 * L * 0.5, 0.1, s * (W / 2 - 0.14)), v3(0.18 * L, DECK * 0.68 - 0.35, s * (W / 2 - 0.14)), 0.06);
      }
      if (r.kind === 'stair') {
        const n = 14;
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n - 0.5) * L, y = (DECK * (i + 0.5)) / n;
          f.box('gantryGrate', L / n + 0.03, 0.035, W - 0.12, x, y - 0.018, 0, { grime: 0, c: 0.006 });
          f.box('blackIron', 0.03, 0.06, W - 0.12, x - L / n / 2, y - 0.02, 0, { grime: 0, c: 0.008, tint: IRON });
        }
      } else {
        kit.in(M(0, DECK / 2, 0, 0, 0, tilt), () => {
          for (let i = 0; i < 4; i++) f.box('rivetPlate', hyp / 4 - 0.012, 0.03, W - 0.1, (i - 1.5) * (hyp / 4), -0.016 + rng.range(-0.004, 0), 0, { grime: 0, c: 0.006, tint: IRON });
          for (let i = 1; i < 18; i++) f.box('blackIron', 0.035, 0.022, W - 0.3, (i / 18 - 0.5) * hyp, 0.008, 0, { grime: 0, c: 0.006, tint: IRON });
        });
      }
    });
    // Brace frame below, so the wedge reads as solid from the side.
    f.chips((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 2.4, 16, 0, 0.03);
  }

  // ---------------------------------------------------------------- gates

  function kiln(g) {
    const w = WALL[g.wall], [ox, oz] = onWall(w, g.at, 0), R = g.w / 2, spring = g.h - R;
    kit.in(M(ox, 0, oz, w.yaw), () => {
      // Jambs, voussoirs and the masonry between arch and wall.
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) f.stone(0.62, spring / 3 - 0.012, 0.5, s * (R + 0.3), (spring / 3) * (i + 0.5), 0.06, 0, { chip: 0.5, tint: PALE });
      const n = 13;
      for (let i = 0; i < n; i++) {
        const key = i === 6;
        kit.add('rubble', voussoir(R, R + (key ? 0.82 : 0.6 + (i % 2) * 0.07), (i / n) * Math.PI, ((i + 1) / n) * Math.PI, key ? 0.62 : 0.5, rng), M(0, spring, key ? 0.12 : 0.06), { tint: PALE, vary: 0.25 });
      }
      const pts = [[-R - 0.02, g.h + 0.5], [-R - 0.02, spring]];
      for (let i = 0; i <= 16; i++) { const a = Math.PI - (i / 16) * Math.PI; pts.push([Math.cos(a) * R, spring + Math.sin(a) * R]); }
      pts.push([R + 0.02, spring], [R + 0.02, g.h + 0.5]);
      kit.add('basaltBlock', extrude(pts, 0.9), M(0, 0, -0.5), { tint: SOOT });
      // Barrel-vaulted throat lined with sooted fire brick.
      const throat = [[-R, 0]];
      for (let i = 0; i <= 16; i++) { const a = Math.PI - (i / 16) * Math.PI; throat.push([Math.cos(a) * R, spring + Math.sin(a) * R]); }
      throat.push([R, 0]);
      const inner = throat.map(([x, y]) => [x * 1.0, y]), outer = throat.map(([x, y]) => [x * 1.25, y + (y > 0.1 ? 0.4 : 0)]).reverse();
      kit.add('basaltBlock', extrude([...inner, ...outer].reverse(), g.depth), M(0, 0, -g.depth / 2), { tint: [0.8, 0.6, 0.5], shadow: false });
      paving(-R, R, -g.depth, 0, 0, { max: 1.2, tint: [0.6, 0.55, 0.5] });
      for (const z of [-0.7, -1.7]) for (const s of [-1, 1]) f.box('blackIron', 0.09, spring + 0.2, 0.14, s * (R - 0.03), (spring + 0.2) / 2, z, { tint: RUST });
      // Ring wall that the throat opens through; the firing chamber beyond it is wider and taller.
      const D = g.depth + 0.12;
      kit.add('basaltBlock', extrude([...throat, [R + 0.9, 0], [R + 0.9, g.h + 1], [-R - 0.9, g.h + 1], [-R - 0.9, 0]], 0.34), M(0, 0, -D), { tint: SOOT, shadow: false });
      f.box('basaltBlock', g.w + 1.7, 0.3, 1.1, 0, -0.17, -D, { tint: SOOT, shadow: false });
      // Basalt housing round throat and chamber: two sides, a back and a lid, standing on the rock outside.
      const H = g.h + 1.3, back = -D - HEARTH - 0.7, deep = -0.9 - back, side = R + 0.78, zc = (back - 0.9) / 2, hull = { tint: [0.62, 0.64, 0.68], grime: 0 };
      for (const s of [-1, 1]) f.box('basaltBlock', 0.56, H + 3.6, deep, s * side, H / 2 - 1.8, zc, hull);
      f.box('basaltBlock', side * 2, H + 3.6, 0.5, 0, H / 2 - 1.8, back + 0.25, hull); f.box('basaltBlock', side * 2, 0.5, deep, 0, H - 0.25, zc, hull);
      if (g.no === 1) housing(side + 0.28, H, deep, zc);
      for (let i = 0; i < 5; i++) f.stone(g.w / 5 - 0.01, 0.34, 0.34, (i - 2) * (g.w / 5), 0.17, -D - 0.12, 0, { chip: 0.7, tint: [0.8, 0.6, 0.5] });
      // Coke bed: dark lumps over the glow, and fire bars across it.
      f.box('basaltFloor', g.w + 0.3, 0.5, 2.1, 0, 0.14, -D - 1.3, { rx: 0.178, tint: SOOT, grime: 0, shadow: false });
      for (let i = 0; i < 34; i++) {
        const z = rng(), hot = i % 6 === 0;
        kit.add(hot ? 'moltenSlag' : 'basaltFloor', f.rock(), M(rng.range(-1, 1) * (R + 0.2), 0.3 + z * 0.34 + rng.range(-0.05, 0.08), -D - 0.35 - z * (HEARTH - 0.6), rng() * 6, rng() * 3, 0, rng.range(0.09, 0.22)), { tint: hot ? undefined : SOOT, grime: 0, shadow: false });
      }
      for (const z of [0.7, 1.5]) kit.add('blackIron', tube([v3(-R - 0.3, 0.78, -D - z), v3(R + 0.3, 0.74, -D - z)], 0.05, 8), null, { tint: RUST, grime: 0 });
      // Fire grate in the throat.
      for (let x = -R + 0.25; x < R; x += 0.24) kit.add('blackIron', tube([v3(x, 0, -g.depth + 0.06), v3(x, spring + Math.sqrt(Math.max(0, R * R - x * x)) - 0.05, -g.depth + 0.06)], 0.03, 8, false), null, { tint: RUST });
      f.box('blackIron', g.w, 0.09, 0.09, 0, 1, -g.depth + 0.06); f.box('blackIron', g.w, 0.09, 0.09, 0, 2.2, -g.depth + 0.06);
      if (g.no === 1) liftDoor(g, R); else smokeHood(g);
      f.lamp(v3(R + 1.1, 2.9, 0.12), v3(0, 0, 1));
    });
    const [bx, bz] = onWall(w, g.at, g.depth + 0.26), [lx, lz] = onWall(w, g.at, 0.4), [px, pz] = onWall(w, g.at + SIGN[g.wall] * (R + 1.1), -0.9);
    out.fires.push({ pos: v3(bx, 0, bz), yaw: w.yaw, w: g.w, h: g.h, depth: HEARTH, light: v3(lx, 1.5, lz), in: v3(-w.out[0], 0, -w.out[1]) });
    out.lamps.push({ pos: v3(px, 2.9, pz), power: 40, range: 12 });
  }

  /** The seaward flank of a kiln that shows through the breach: coursed stone, a coping, and its square flue above the wall. */
  function housing(x, h, deep, zc) {
    kit.in(M(x, 0, zc, Math.PI / 2), () => {
      const rows = 7, rh = (h + 0.8) / rows;
      for (let r = 0; r < rows; r++) for (let u = -deep / 2, i = 0; u < deep / 2 - 0.05; i++) {
        let w = rng.range(1.2, 2) * (i === 0 && r % 2 ? 0.55 : 1);
        if (deep / 2 - u - w < 0.6) w = deep / 2 - u;
        f.stone(w - 0.014, rh - 0.014, 0.7, u + w / 2, -0.8 + rh * (r + 0.5), -0.2 + rng.range(-0.04, 0.04), 0, { chip: 0.6, joint: true, seg: 0.9, streak: 1.1, vary: 0.3, shadow: false });
        u += w;
      }
      for (let i = 0; i < 3; i++) f.stone(deep / 3 - 0.02, 0.3, 1.1, (i - 1) * (deep / 3), h + 0.13, -0.3, 0, { chip: 0.7, seg: 0.9, shadow: false });
    });
    const z = zc - 1.1, top = 14.6, rows = 13, rh = (top - h) / rows, wide = (y) => 2.3 - 0.07 * (y - h);
    kit.add('basaltBlock', new THREE.BoxGeometry(1.4, top - h, 1.4), M(0, (top + h) / 2, z), { tint: SOOT });
    for (let r = 0; r < rows; r++) {
      const y = h + rh * (r + 0.5), w = wide(y) + (r === rows - 2 ? 0.36 : 0);
      f.stone(w, rh - 0.014, w, 0, y, z, (r % 4) * (Math.PI / 2), { chip: 0.8, seg: 0.9, streak: 1.2, vary: 0.35, shadow: false, tint: r > rows - 4 ? SOOT : undefined });
      if (r % 3 === 1 && r < rows - 2) for (const q of [0, 1]) f.box('blackIron', wide(y) + 0.06, 0.13, wide(y) + 0.06, 0, y + (q - 0.5) * 0.3, z, { tint: RUST, shadow: false });
    }
  }

  /** Kiln 1: a red lift door parked above the mouth, in guides, on chains. */
  function liftDoor(g, R) {
    const dy = g.h + 1.75, red = { tint: RED, streak: 1.3 };
    f.box('paintedSteel', g.w + 0.5, 2.1, 0.1, 0, dy, 0.5, red);
    for (const y of [-0.96, 0.96]) {
      f.box('blackIron', g.w + 0.5, 0.16, 0.06, 0, dy + y, 0.57);
      f.rivets(v3(-R - 0.1, dy + y, 0.6), v3(R + 0.1, dy + y, 0.6), 15, v3(0, 0, 1), 0.026);
    }
    for (const s of [-1, 1]) for (const x of [0.58, 1]) f.box('paintedSteel', 0.1, 1.76, 0.06, s * x * R, dy, 0.56, red);
    numeral(g, 0, dy, 0.553, 1.5);
    for (const s of [-1, 1]) {
      f.beam(v3(s * (R + 0.42), 0, 0.5), v3(s * (R + 0.42), g.h + 3.6, 0.5), 0.24, 0.2);
      f.box('blackIron', 0.4, 0.05, 0.42, s * (R + 0.42), 0.025, 0.46);
      kit.add('blackIron', drum(0.26, 0.12, 20, 0.02), M(s * R * 0.72, g.h + 3.45, 0.5, 0, Math.PI / 2));
      f.chain(v3(s * R * 0.72 - s * 0.26, dy + 1, 0.5), v3(s * R * 0.72 - s * 0.26, g.h + 3.45, 0.5), 1.1);
      f.chain(v3(s * R * 0.72 + s * 0.26, g.h + 1.3, 0.72), v3(s * R * 0.72 + s * 0.26, g.h + 3.45, 0.5), 1.1);
      f.box('blackIron', 0.36, 0.9, 0.24, s * (R * 0.72 + 0.26), g.h + 0.9, 0.74, { c: 0.03 });
    }
    f.box('blackIron', g.w + 1.4, 0.2, 0.26, 0, g.h + 3.75, 0.48);
  }

  /** Kiln 2: no door, but a bone-white smoke hood that flares out over the mouth and draws into a duct through the wall. */
  function smokeHood(g) {
    const y0 = g.h + 0.5, h = 2.5, a = g.w / 2 + 0.85, b = 0.78, d0 = 1.5, d1 = 0.72, white = { tint: BONE, streak: 1.4 };
    const ring = (w, d, y) => [[-w, y, 0.02], [-w, y, d], [w, y, d], [w, y, 0.02]], lo = ring(a, d0, y0), hi = ring(b, d1, y0 + h), pos = [];
    for (let i = 0; i < 3; i++) for (const p of [lo[i], lo[i + 1], hi[i + 1], lo[i], hi[i + 1], hi[i]]) pos.push(...p);
    // Soot-black inside, a hand's breadth under the skin.
    const under = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([lo[0], lo[2], lo[1], lo[0], lo[3], lo[2]].flat(), 3));
    kit.add('paintedSteel', crease(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), 0.2), null, white);
    kit.add('rivetPlate', crease(under, 0.2), M(0, 0.1, 0), { tint: SOOT, shadow: false });
    // Rolled lip, arris straps, and the duct with its collar.
    f.box('blackIron', a * 2 + 0.12, 0.2, 0.1, 0, y0 + 0.04, d0, { c: 0.02 }); f.rivets(v3(-a + 0.1, y0 + 0.04, d0 + 0.05), v3(a - 0.1, y0 + 0.04, d0 + 0.05), 17, v3(0, 0, 1), 0.026);
    for (const s of [-1, 1]) {
      f.box('blackIron', 0.1, 0.2, d0, s * a, y0 + 0.04, d0 / 2, { c: 0.02 });
      kit.add('blackIron', chamferBox(0.13, 0.05, Math.hypot(a - b, h, d0 - d1), 0.01), along(v3(s * a, y0, d0), v3(s * b, y0 + h, d1)));
      // Stays back to the wall, and brackets under the lip.
      kit.add('blackIron', tube([v3(s * (a - 0.25), y0 + 0.1, d0 - 0.06), v3(s * (a - 0.1), y0 + 2.3, 0.04)], 0.035, 8), null, { tint: RUST });
      kit.add('rivetPlate', extrude([[0, 0], [1.15, 0.86], [1.15, 0.98], [0, 0.98]], 0.09), M(s * (a - 0.06), y0 - 1.02, 0, -Math.PI / 2), { tint: RUST });
    }
    f.box('blackIron', b * 2 + 0.2, 0.16, d1 + 0.16, 0, y0 + h, d1 / 2, { c: 0.02 });
    f.box('paintedSteel', b * 2 - 0.1, 1.1, d1 - 0.06, 0, y0 + h + 0.5, d1 / 2 - 0.03, white); f.box('blackIron', b * 2 + 0.06, 0.14, d1 + 0.08, 0, y0 + h + 1.05, d1 / 2, { c: 0.02 });
    const t = 0.44, lean = Math.atan2(d0 - d1, h);
    numeral(g, 0, y0 + h * t, d0 + (d1 - d0) * t + 0.008, 1.5, -lean);
  }

  /** The gate's number, painted in the current frame for signs.js to draw. */
  function numeral(g, x, y, z, size, rx = 0) { out.numerals.push({ no: g.no, dark: g.no > 1, m: kit.top.clone().multiply(M(x, y, z, 0, rx, 0, size)) }); }

  function sluice(g) {
    const w = WALL[g.wall], [ox, oz] = onWall(w, g.at, 0), R = g.w / 2, sg = SIGN[g.wall];
    // The lamp hangs beside the gate; at the west one it hangs over the board, which is the darker side.
    const lit = g.no === 3 ? -sg : sg, high = g.no === 3 ? 3.1 : 2.7;
    kit.in(M(ox, g.y, oz, w.yaw), () => {
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) f.stone(0.7, g.h / 6 - 0.012, 0.55, s * (R + 0.36), (g.h / 6) * (i + 0.5), 0.05, 0, { chip: 0.5, tint: [0.72, 0.84, 0.78], streak: 1.2 });
        // Side walls run past the floor and the back, so no joint is open to the light outside.
        f.box('wetConcrete', 0.5, g.h + 0.5, g.depth + 0.5, s * (R + 0.25), g.h / 2 - 0.1, -g.depth / 2 - 0.15, { tint: [0.42, 0.52, 0.46], streak: 1.6 });
        for (const z of [-0.85, -1.8]) f.box('wetConcrete', 0.2, g.h, 0.34, s * (R - 0.06), g.h / 2, z, { tint: [0.34, 0.44, 0.38], c: 0.04, streak: 1.4 });
        f.beam(v3(s * (R + 0.02), 0, 0.42), v3(s * (R + 0.02), g.h + 2.9, 0.42), 0.26, 0.2);
      }
      f.box('basaltBlock', g.w + 1.6, 0.6, 0.9, 0, g.h + 0.3, -0.25, { tint: [0.8, 0.9, 0.85], c: 0.05, streak: 1.2 });
      f.box('wetConcrete', g.w + 1, 0.4, g.depth + 0.5, 0, g.h + 0.18, -g.depth / 2 - 0.15, { tint: SOOT });
      for (const z of [-0.85, -1.8]) f.box('wetConcrete', g.w, 0.26, 0.34, 0, g.h - 0.13, z, { tint: [0.34, 0.44, 0.38], c: 0.04 });
      f.box('wetConcrete', g.w + 1, 0.3, g.depth + 0.6, 0, -0.3, -g.depth / 2 - 0.1, { tint: SOOT, shadow: false });
      // Back wall with a brick-ringed culvert that runs on into the dark.
      const r = Math.min(1.15, g.w * 0.28), cy = r + 0.34, Z = -g.depth, round = (q, dir) => Array.from({ length: 28 }, (_, i) => [Math.cos((dir * i * 6.2832) / 28) * q, cy + Math.sin((dir * i * 6.2832) / 28) * q]);
      kit.add('wetConcrete', extrude([[-R - 0.5, -0.2], [R + 0.5, -0.2], [R + 0.5, g.h + 0.2], [-R - 0.5, g.h + 0.2]], 0.3, [round(r, -1)]), M(0, 0, Z - 0.1), { tint: [0.3, 0.38, 0.35], streak: 1.6 });
      for (let i = 0; i < 16; i++) kit.add('rubble', voussoir(r - 0.02, r + 0.26, (i / 16) * 6.2832, ((i + 1) / 16) * 6.2832, 0.3, rng), M(0, cy, Z + 0.08), { tint: [0.46, 0.56, 0.48], vary: 0.3 });
      kit.add('wetConcrete', extrude(round(r + 0.3, 1), 2.2, [round(r, -1)]), M(0, 0, Z - 1.3), { tint: [0.16, 0.2, 0.19] });
      f.box('wetConcrete', r * 2 + 0.6, r * 2 + 0.6, 0.2, 0, cy, Z - 2.45, { tint: [0.05, 0.06, 0.06] });
      for (const x of [-0.6, -0.2, 0.2, 0.6]) kit.add('blackIron', tube(bendPath([v3(x * r, cy - Math.sqrt(1 - x * x) * r, Z - 0.12), v3(x * r + (x > 0.5 ? 0.22 : 0), cy, Z - 0.12), v3(x * r, cy + Math.sqrt(1 - x * x) * r, Z - 0.12)], 0.2), 0.028, 8, false), null, { tint: RUST, grime: 0 });
      // Slime: a bed in the pipe, a tongue down the wall, and weed hanging off the lip.
      const SLIME = [0.2, 0.36, 0.18];
      f.box('wetConcrete', r * 1.1, 0.1, 2.3, 0, cy - r * 0.88, Z - 1.1, { tint: SLIME, c: 0.04, grime: 0, shadow: false });
      for (const [x, w0, t] of [[0, r * 0.95, 0.07], [-r * 0.5, r * 0.4, 0.045], [r * 0.42, r * 0.5, 0.05]]) f.box('wetConcrete', w0, cy - r * 0.84, t, x, (cy - r * 0.84) / 2, Z + 0.22, { tint: SLIME, c: 0.02, rz: x * 0.06, grime: 0, streak: 1.4, shadow: false });
      for (let i = 0; i < 14; i++) { const x = rng.range(-0.8, 0.8) * r, l = rng.range(0.15, 0.5), y0 = cy - Math.sqrt(r * r - x * x) + 0.03; kit.add('rope', tube([v3(x, y0, Z + 0.2), v3(x + 0.02, y0 - l * 0.5, Z + 0.28), v3(x, Math.max(0.03, y0 - l), Z + 0.27)], (t) => 0.02 * (1 - t * 0.7), 5, false), null, { tint: [0.34, 0.5, 0.28] }); }
      paving(-R, R, -g.depth, 0, 0, { max: 1.6, mat: 'wetConcrete', tint: [0.6, 0.7, 0.66] });
      // Raised gate leaf with stiffeners, lifting screws and a cross head.
      const gy = g.h + 0.35, gh = 1.9, coat = g.no === 3 ? TEAL : OCHRE;
      f.box('paintedSteel', g.w, gh, 0.1, 0, gy, 0.42, { tint: coat, streak: 1.3 });
      kit.add('paintedSteel', drum(0.78, 0.06, 30), M(0, gy, 0.63, 0, Math.PI / 2), { tint: BONE, streak: 1 }); f.boltRing(v3(0, gy, 0.66), v3(0, 0, 1), 0.69, 8, 0.024);
      numeral(g, 0, gy, 0.668, 1.16);
      for (const y of [-0.8, -0.28, 0.28, 0.8]) {
        kit.add('blackIron', cBeam(g.w, 0.16, 0.12, 0.02), M(0, gy + y, 0.47, Math.PI / 2), { tint: RUST });
        f.rivets(v3(-R + 0.12, gy + y, 0.6), v3(R - 0.12, gy + y, 0.6), 14, v3(0, 0, 1), 0.024);
      }
      for (const s of [-0.55, 0.55]) {
        // Lifting screw, held to the leaf by a forged eye.
        kit.add('blackIron', tube([v3(s * R, gy + 0.62, 0.56), v3(s * R, g.h + 3.5, 0.56)], 0.045, 12), null, { tint: IRON });
        f.box('blackIron', 0.24, 0.34, 0.2, s * R, gy + 0.72, 0.55, { c: 0.03 }); f.boltRing(v3(s * R, gy + 0.72, 0.655), v3(0, 0, 1), 0.08, 4, 0.02);
        f.box('blackIron', 0.4, 0.36, 0.36, s * R, g.h + 2.95, 0.5, { c: 0.04 });
      }
      f.box('blackIron', g.w + 0.7, 0.26, 0.3, 0, g.h + 2.75, 0.46);
      // The west leaf is wound up by hand; the sea leaf hangs on two great balance wheels.
      const wheel = (x, y, r, tint) => {
        kit.add('paintedSteel', new THREE.TorusGeometry(r, r * 0.075, 8, 30), M(x, y, 0.66), { tint });
        for (let i = 0; i < 3; i++) f.box('paintedSteel', r * 1.95, r * 0.085, 0.035, x, y, 0.66, { rz: i * 1.047, tint });
        kit.add('brass', drum(r * 0.17, 0.2, 10), M(x, y, 0.6, 0, Math.PI / 2));
      };
      if (g.no === 3) wheel(0, g.h + 3.05, 0.42, RED);
      else for (const s of [-1, 1]) {
        wheel(s * 1.15, g.h + 3.95, 1.02, OCHRE);
        for (const t of [-0.55, 0.55]) f.beam(v3(s * 1.15 + t, g.h + 2.85, 0.4), v3(s * 1.15, g.h + 3.95, 0.4), 0.14, 0.12);
        f.chain(v3(s * 2.17, g.h + 2.3, 0.68), v3(s * 2.17, g.h + 3.95, 0.68), 1.2); f.box('blackIron', 0.5, 1.2, 0.34, s * 2.17, g.h + 1.7, 0.7, { c: 0.04 });
      }
      // Weed and scale ropes hanging from the lip.
      for (let i = 0; i < 16; i++) { const x = rng.range(-R, R), l = rng.range(0.15, 0.7); kit.add('rope', tube([v3(x, gy - gh / 2, 0.44), v3(x + 0.03, gy - gh / 2 - l * 0.5, 0.46), v3(x, gy - gh / 2 - l, 0.45)], (t) => 0.018 * (1 - t * 0.7), 5, false), null, { tint: [0.4, 0.55, 0.36] }); }
      f.lamp(v3(lit * (R + 1.35), high - g.y, 0.1), v3(0, 0, 1));
    });
    const [bx, bz] = onWall(w, g.at, g.depth - 0.1), [lx, lz] = onWall(w, g.at + lit * sg * (R + 1.35), -0.55), [fx, fz] = onWall(w, g.at, -0.4);
    out.falls.push({ pos: v3(fx, g.y, fz), back: v3(bx, g.y, bz), yaw: w.yaw, w: g.w, h: g.h, id: g.id, in: v3(-w.out[0], 0, -w.out[1]) });
    out.lamps.push({ pos: v3(lx, high, lz), power: 24, range: 11 });
    // Cold light off the falling water.
    const [cx, cz] = onWall(w, g.at, -0.7);
    out.glows.push({ pos: v3(cx, g.y + 1.9, cz), color: 0x86b9cc, power: 34, range: 13 });
  }

  // ---------------------------------------------------------------- iron roof

  /** How far the chord of the broken truss has dropped at x. */
  const sag = (x) => (x < 5.5 ? -((5.5 - x) ** 1.6) * 0.07 : 0);
  /** Standing purlins as [x, end, end], south end last. Sheets and hangers may only use these. */
  const purlins = [];
  /** Height of the purlin line at x over z, or null where it is down. */
  function purlinAt(x, z) {
    for (const [px, a, b] of purlins) if (Math.abs(px - x) < 0.01 && z > a.z - 0.05 && z < b.z + 0.05) return a.y + ((b.y - a.y) * (z - a.z)) / (b.z - a.z);
    return null;
  }

  function truss(z, x0, x1, broken = false) {
    const Y = 11.05, span = 16, top = (x) => Y + 0.7 + 2.7 * (1 - Math.abs(x) / span), n = Math.round((x1 - x0) / 4);
    const bend = (x) => (broken ? sag(x) : 0);
    const lo = (i) => { const x = x0 + ((x1 - x0) * i) / n; return v3(x, Y + bend(x), z); };
    const hi = (i) => { const x = x0 + ((x1 - x0) * i) / n; return v3(x, top(x) + bend(x), z + bend(x) * 0.3); };
    for (let i = 0; i < n; i++) {
      f.beam(lo(i), lo(i + 1), 0.2, 0.2, { plate: false }); f.beam(hi(i), hi(i + 1), 0.24, 0.2, { plate: false });
      f.strut(lo(i), hi(i), 0.1);
      if (i < n / 2) f.strut(hi(i), lo(i + 1), 0.1); else f.strut(lo(i), hi(i + 1), 0.1);
    }
    f.strut(lo(n), hi(n), 0.1);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
      f.gusset(lo(i).add(v3(0, 0.12, s * 0.12)), 0.62, s); f.gusset(hi(i).add(v3(0, -0.1, s * 0.12)), 0.55, s);
    }
    if (broken) {
      // Lower chord has folded under itself at the splice. One angle of the web has pulled through the bolts.
      const root = lo(0), at = (x, y, z) => root.clone().add(v3(x, y, z));
      const points = [[-0.82, -0.26, 0.08], [-1.17, -0.78, 0.26], [-1.09, -1.42, 0.42], [-0.66, -1.68, 0.51]];
      let prev = root;
      for (const [x, y, z] of points) {
        const end = at(x + rng.range(-0.04, 0.04), y + rng.range(-0.08, 0.08), z + rng.range(-0.07, 0.07));
        f.strut(prev, end, 0.12, RUST);
        prev = end;
      }
      const scrap = { tint: RUST, still: true };
      const strip = extrude([[-0.3, 0], [-0.37, -0.74], [-0.15, -0.66], [-0.14, -1.38], [-0.08, -1.17], [0.03, -1.32],
        [0.05, -0.81], [0.28, -0.93], [0.25, -0.64], [0.43, -0.6], [0.34, 0.14]], 0.024);
      kit.add('rivetPlate', strip, M(root.x, root.y, root.z + 0.115, 0.32, -0.28, -0.16), scrap);
      kit.add('blackIron', tube([at(-0.15, 0.1, 0.06), at(-0.48, -0.77, 0.17), at(-0.72, -1.03, 0.29),
        at(-1.06, -1.26, 0.4), at(-1.52, -1.75, 0.39), at(-1.63, -2.25, 0.49)], 0.021, 6), null, scrap);
      const tear = extrude([[-0.21, 0.03], [-0.68, -0.24], [-0.34, -0.21], [-0.54, -0.37], [-0.1, -0.22], [0.05, 0.06]], 0.071);
      kit.add('blackIron', tear, M(prev.x, prev.y, prev.z, 0.59, 0, 2.95), scrap);
    }
  }

  function roof() {
    const Y = 11.05, top = (x) => Y + 0.7 + 2.7 * (1 - Math.abs(x) / 16);
    truss(-17, -16, 16); truss(-6, -16, 16); truss(16, -16, 16); truss(5, -3.5, 16, true);
    for (const c of COLUMNS) if (c.h > 6) {
      const s = Math.sign(c.x), end = v3(s * 32.4, 9 + 0.6 * noise3(c.z, 1, 2), c.z);
      f.beam(v3(c.x + s * 0.3, 10.9, c.z), end, 0.42, 0.22);
      f.strut(v3(c.x + s * 0.3, 8.6, c.z), v3(c.x + s * 3.4, 10.45, c.z), 0.11);
      f.box('basaltBlock', 0.9, 0.5, 0.9, s * 32.2, end.y - 0.5, c.z, { c: 0.05 });
    }
    // The snapped column has left the west aisle without a beam; a bracket off the wall carries its purlins.
    f.beam(v3(-23.3, 10.12, 5), v3(-32.4, 9.16, 5), 0.42, 0.22); f.strut(v3(-31.9, 6.9, 5), v3(-27, 9.55, 5), 0.14);
    f.box('basaltBlock', 0.9, 0.5, 0.9, -32.2, 8.66, 5, { c: 0.05 });
    /** Where a purlin sits on the truss or aisle beam at z. */
    const seat = (x, z) => (Math.abs(x) > 15 ? v3(x, 10.9 - ((Math.abs(x) - 16) / 16) * 1.7 + 0.3, z) : v3(x, top(x) + 0.22 + (z === 5 ? sag(x) : 0), z + (z === 5 ? sag(x) * 0.3 : 0)));
    const bar = (a, b) => kit.add('blackIron', cBeam(a.distanceTo(b), 0.2, 0.08, 0.014), along(a, b), { tint: RUST });
    /** A purlin torn off short of the next truss: a straight stub, then the end bent down where it gave. */
    const stub = (x, z, dir) => {
      // The west bay pulled its neighbours with it. A short shear beside a deep fold,
      // then a longer span which stayed almost straight until the last fixing tore.
      const failure = Math.abs(Math.sin(x * 4.7 + z * 0.7));
      const [reach, fixed, pull] = (z === -6 && dir > 0 && ({
        '-20': [0.78, 0.64, 0.47], '-16': [1.15, 0.51, 0.9], '-14': [0.36, 0.75, 0.1],
        '-10': [1.54, 0.36, 1.24], '-6': [1.22, 0.81, 0.36], '-2': [0.72, 0.56, 0.82],
      })[x]) || [0.58 + failure, 0.82 - failure * 0.48, 0.12 + failure ** 3];
      const len = rng.range(1.1, 2.9) * reach, a = seat(x, z), k = a.clone().add(v3(0, -0.03 * len, dir * len * fixed));
      const free = len * (1 - fixed), lean = rng.range(-0.04, 0.04) - 0.25 * pull;
      const j = k.clone().add(v3(lean, -0.31 * pull, dir * (0.58 - 0.18 * pull)).multiplyScalar(free));
      const e = j.clone().add(v3(lean * 0.55 + rng.range(-0.07, 0.07), -rng.range(0.07, 0.13) - 0.39 * pull, dir * (0.42 - 0.38 * pull)).multiplyScalar(free));
      if (dir > 0) { bar(a, k); bar(k, j); bar(j, e); purlins.push([x, a, k]); } else { bar(k, a); bar(j, k); bar(e, j); purlins.push([x, k, a]); }
      kit.add('blackIron', extrude([[0, -0.1], [0.014, -0.1], [0.014, rng.range(-0.02, 0.05)], [0, 0.1]], rng.range(0.1, 0.22)), M(e.x, e.y, e.z), { tint: RUST });
    };
    const bays = [[-17, -6], [-6, 5], [5, 16]], whole = (x, z0, z1) => { const a = seat(x, z0), b = seat(x, z1); bar(a, b); purlins.push([x, a, b]); };
    bays.forEach(([z0, z1], b) => {
      for (const x of [-14, -10, -6, -2, 2, 6, 10, 14]) {
        // West of the broken truss only stubs are left. The south bay carries the water main, so it stands.
        if (x < -3 && b) { if (b === 1 || rng() < 0.7) stub(x, b === 1 ? z0 : z1, b === 1 ? 1 : -1); } else if (b === 2 || rng() > 0.25) whole(x, z0, z1); else { stub(x, z0, 1); stub(x, z1, -1); }
      }
      for (const s of [-1, 1]) for (const x of [16, 20, 24, 28, 31.7]) {
        if (s > 0 || !b || x > 22) whole(s * x, z0, z1); else stub(s * x, b === 1 ? z0 : z1, b === 1 ? 1 : -1);
      }
    });
    // Sheeting survives in runs of panels bolted to the purlins; some have slipped or hang by one edge.
    const sheet = (x, y, z, pitch) => {
      const w = rng.range(4.1, 4.4), loose = rng(), slip = loose < 0.16, hang = loose > 0.92;
      const down = Math.sign(x) * (slip ? rng.range(0.3, 0.9) : 0);
      // Slipped panels slide down the slope and swing on the fixing that held; hanging ones came off the upper purlin and swing from the lower.
      const side = Math.sign(x), m = hang ? M(x + side * (2 - 1.94 * Math.cos(0.62)), y + side * 2 * pitch - 1.94 * Math.sin(0.62), z, rng.range(-0.03, 0.03), 0, side * 0.62) : M(x + down, y + down * pitch + (slip ? 0.05 : 0), z, slip ? rng.range(-0.16, 0.16) : 0, 0, pitch);
      // Two strips over the casting aisle still hang on their east fixing.
      const formed = x === 4 && z > -6 && z < -2 ? (z > -4 ? roofCurl : roofSplit) : null;
      const seatY = formed && purlinAt(x + 2, z);
      if (formed) m.copy(M(x + 2 - 2 * Math.cos(pitch), seatY + 0.125 - 2 * Math.sin(pitch), z, 0, 0, pitch));
      kit.in(m, () => {
        const { g, at } = roofSheet(w, rng.range(1.86, 1.94), rng, rng.range(0.25, 1), formed);
        kit.add('roofSheet', g, null, { tint: rng.pick([RUST, [0.7, 0.82, 0.8], [0.8, 0.84, 0.86]]), grime: 0, vary: 0.3 });
        // Hook bolts through the crowns at each purlin; the odd one has pulled out.
        for (const e of hang ? [Math.sign(x)] : [-1, 1]) for (const t of [-0.62, 0, 0.62]) if (rng() > 0.18 && at(e * 1.94, t) !== null) {
          const stud = formed ? m.clone().invert().multiply(M(x + e * 2, purlinAt(x + e * 2, z + t) + 0.097, z + t, 0, 0, 0, 1.42)) : M(e * 1.94, at(e * 1.94, t), t);
          kit.inst('bolt0.024', () => hexBolt(0.024), 'blackIron', stud);
          if (formed) {
            const hook = [v3(-0.047, 0.06, 0), v3(-0.047, -0.15, 0), v3(-0.02, -0.18, 0), v3(0.05, -0.18, 0), v3(0.051, -0.13, 0)];
            kit.add('blackIron', tube(hook, 0.014, 6), stud, { still: true, shadow: false, tint: RUST });
          }
        }
      });
      if (!hang) out.sheets.push({ x, z, y });
    };
    // Each panel spans two purlins: centres sit halfway between them.
    for (const s of [-1, 1]) for (const [xs, aisle] of [[[18, 22, 26, 30], true], [[4, 8, 12], false]]) for (const x of xs) for (let z = -16; z < 15.5; z += 1.85) {
      const keep = noise3(z * 0.2 + (aisle ? 20 : 0), s * 3 + x * 0.13, 6) + rng.range(-0.12, 0.12);
      if (keep < (aisle ? 0.46 : 0.66) || (s < 0 && z > -6 && z < 5 && (!aisle || x < 23))) continue;
      const over = rng() * 0.03, held = (u) => purlinAt(s * u, z - 0.6) !== null && purlinAt(s * u, z + 0.6) !== null;
      if (!held(x - 2) || !held(Math.min(31.7, x + 2))) continue;
      if (aisle) sheet(s * x, 11.33 - ((x - 16) / 16) * 1.7 + over, z, s * -0.106); else sheet(s * x, top(x) + 0.36 + over, z, s * -0.169);
    }
    crane();
    catwalk(v3(-15, 7.15, -5.4), v3(-15, 7.15, -0.6), 1, (c) => v3(-15.7, Math.max(4.6, 7 - (c.z + 6) * 0.6), -5.7));
    catwalk(v3(15.2, 8.25, -7.4), v3(9.6, 8.25, -7.4), -1, (c) => v3(c.x, 11, -6));
  }

  function crane() {
    for (const s of [-1, 1]) {
      const x = s * 15.05, y = 9.25, runs = s < 0 ? [[-19, -5]] : [[-19, -6], [-6, 5], [5, 17]];
      for (const [a, b] of runs) f.beam(v3(x, y, a), v3(x, y, b), 0.6, 0.3);
      for (const [a, b] of runs) kit.add('blackIron', railBar(b - a), M(x, y + 0.3, (a + b) / 2), { tint: IRON });
      for (const c of COLUMNS) if (Math.sign(c.x) === s && c.h > 6) {
        kit.add('rivetPlate', extrude([[0, 0], [0.9, 0.55], [0.9, 0.7], [0, 0.7]], 0.12), M(c.x - s * 0.3, y - 1, c.z, s > 0 ? Math.PI : 0));
      }
    }
    // Broken west runway hangs from its last bracket.
    f.beam(v3(-15.05, 9.2, -5), v3(-14.7, 7.9, -1.6), 0.6, 0.3, { tint: RUST });
    const z = -11.8, y = 10.05;
    // Girders that worked for decades over the melt: rust runs down from the rivets and soot lies where the heat rose.
    const N = 52, pitch = 29.6 / (N - 1), lot = (i, k) => { const q = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return q - Math.floor(q); };
    const wide = (i) => 0.03 + 0.07 * lot(i, 1) ** 2, weathered = (p, rgb) => {
      const i = Math.round((p.x + 14.8) / pitch), h = y + 0.33 - p.y, run = lot(i, 2) < 0.3 ? 0 : Math.max(0, 1 - Math.abs(p.x + 14.8 - i * pitch) / wide(i));
      const rust = h < -0.01 ? 0 : run * (0.55 + 0.45 * lot(i, 3)) * Math.max(0, 1 - h / (0.3 + 0.6 * lot(i, 4)));
      const over = Math.exp(-((p.x / 6) ** 2)) * (p.z > z ? 1 : 0.3), soot = Math.min(0.8, over * (0.5 + 0.3 * h) * (0.7 + 0.7 * noise3(p.x * 0.7, p.y * 1.6, 3)) + 0.25 * noise3(p.x * 0.35, p.y * 2, 8));
      const k = 1 - soot, worn = [1 - 0.3 * rust, 1 - 0.68 * rust, 1 - 0.74 * rust];
      for (let c = 0; c < 3; c++) rgb[c] *= k * worn[c] + 0.012;
    };
    const cols = [-14.97]; for (let i = 0; i < N; i++) for (const t of [-1, 0, 1]) cols.push(-14.8 + i * pitch + t * wide(i)); cols.push(14.97);
    const skin = sheetGrid(cols, [-0.37, -0.22, 0.06, 0.325, 0.37]);
    for (const s of [-0.85, 0.85]) {
      kit.add('blackIronOchre', chamferBox(30, 0.78, 0.34, 0.02), M(0, y, z + s), { streak: 1.2, wash: weathered });
      kit.add('blackIronOchre', skin, M(0, y, z + s + Math.sign(s) * 0.176, s > 0 ? 0 : Math.PI), { streak: 0, vary: 0, shadow: false, still: true, wash: weathered });
      for (const h of [-0.33, 0.33]) f.rivets(v3(-14.8, y + h, z + s + Math.sign(s) * 0.17), v3(14.8, y + h, z + s + Math.sign(s) * 0.17), 52, v3(0, 0, Math.sign(s)), 0.022);
      for (let x = -14; x <= 14; x += 2) f.box('blackIronOchre', 0.05, 0.7, 0.05, x, y, z + s + Math.sign(s) * 0.18, { wash: weathered });
    }
    for (const s of [-1, 1]) {
      f.box('blackIron', 0.5, 0.42, 3.4, s * 15.05, 9.82, z, { c: 0.03 });
      for (const t of [-1.2, 1.2]) kit.add('blackIron', drum(0.24, 0.14, 20, 0.02), M(s * 15.05, 9.72, z + t, 0, 0, Math.PI / 2), { tint: IRON });
    }
    f.box('blackIron', 2, 0.34, 2.4, 6.2, y + 0.5, z, { c: 0.03 }); f.box('blackIronOchre', 1.1, 0.62, 1.2, 6, y + 0.95, z, { c: 0.05 });
    kit.add('blackIron', drum(0.3, 1.5, 22, 0.03), M(6.9, y + 0.9, z, 0, Math.PI / 2));
    out.hangs.push({ kind: 'ladle', pivot: v3(6.2, y + 0.3, z), len: 4.2, r: 1, h: 1.7, sway: 0.012, hot: true });
    out.hangs.push({ kind: 'hook', pivot: v3(-7.4, 11, -6), len: 4.4, sway: 0.035 }, { kind: 'ladle', pivot: v3(8.4, 11, 5), len: 4.7, r: 0.62, h: 1.05, sway: 0.022 });
    out.hangs.push({ kind: 'hook', pivot: v3(2.6, 11, 16), len: 3.6, sway: 0.03 });
    for (const [x, zz, l] of [[-10.3, -17, 5.6], [-3.1, -17, 3.3], [12.4, 5, 4.6], [-9.5, 16, 4], [10.6, -17, 3.9], [3.7, -6, 2.6]]) out.hangs.push({ kind: 'chain', pivot: v3(x, 11, zz), len: l, sway: 0.05 });
  }

  /** Service walkway bolted to a column; enemies drop from its open end. */
  function catwalk(a, b, side, anchor) {
    const d = v3().subVectors(b, a), L = d.length(), n = Math.round(L / 1.2);
    d.normalize();
    const p = v3(-d.z, 0, d.x).multiplyScalar(side * 0.55);
    for (const s of [-1, 1]) {
      const o = p.clone().multiplyScalar(s);
      kit.add('blackIron', cBeam(L, 0.2, 0.07, 0.014), along(a.clone().add(o).add(v3(0, -0.1, 0)), b.clone().add(o).add(v3(0, -0.1, 0))));
    }
    for (let i = 0; i < n; i++) {
      if (i === n - 2) continue;
      const c = a.clone().addScaledVector(d, ((i + 0.5) * L) / n);
      kit.add('gantryGrate', chamferBox(1.12, 0.035, L / n - 0.02, 0.006), along(c, c.clone().add(d)).setPosition(c), { grime: 0 });
    }
    f.handrail(a.clone().sub(p), a.clone().sub(p).addScaledVector(d, L * 0.72), { tint: WORN });
    for (const t of [0.15, 0.8]) {
      const c = a.clone().addScaledVector(d, L * t);
      for (const s of [-1, 1]) { const e = c.clone().addScaledVector(p, s); f.strut(e, anchor(e), 0.06); }
    }
  }

  // ---------------------------------------------------------------- services

  function services() {
    const W = v3(-1, 0, 0), E = v3(1, 0, 0), S = v3(0, 0, 1), N = v3(0, 0, -1);
    // Every run turns into the masonry and stops on a flange flat against it: `X` and `Z` are the wall faces.
    const X = HALF_X - 0.17, Z = HALF_Z - 0.17;
    // West wall, above the terrace.
    f.pipe([v3(-X, 5.6, -7), v3(-31.4, 5.6, -7), v3(-31.4, 5.6, Z)], 0.2, { wall: W, gap: 0.45 });
    f.pipe([v3(-X, 6.15, -4), v3(-31.6, 6.15, -4), v3(-31.6, 6.15, 7), v3(-31.6, 4.9, 7), v3(-31.6, 4.9, 11), v3(-31.6, 6.15, 11), v3(-31.6, 6.15, Z)], 0.11, { wall: W, gap: 0.4 });
    const riser = (w) => RISERS.filter((r) => r.wall === w), [west] = riser('W'), [east] = riser('E');
    f.pipe([v3(-31.6, west.top, west.z), v3(west.x, west.top, west.z), v3(west.x, west.y + 0.05, west.z)], west.r, { joint: 1.6 });
    f.valve(v3(-31.1, 3.75, 4.2), E, 0.9); f.gauge(v3(-31.35, 5.6, 9), E, 0.14);
    f.ladder(-31.95, DECK, 9.4, 12.2, E, true);
    // East wall behind the quay.
    f.pipe([v3(X, 4.8, 4), v3(31.3, 4.8, 4), v3(31.3, 4.8, Z)], 0.24, { wall: E, gap: 0.5 }); f.pipe([v3(X, 5.5, 4.6), v3(31.6, 5.5, 4.6), v3(31.6, 5.5, Z)], 0.12, { wall: E, gap: 0.4 });
    f.pipe([v3(X, 5.2, -2.4), v3(31.4, 5.2, -2.4), v3(31.4, 5.2, -Z)], 0.2, { wall: E, gap: 0.5 }); f.pipe([v3(X, 5.75, -3), v3(31.62, 5.75, -3), v3(31.62, 5.75, -10), v3(31.62, 3.2, -10), v3(31.62, 3.2, -18), v3(31.62, 5.75, -18), v3(31.62, 5.75, -Z)], 0.1, { wall: E, gap: 0.38 });
    f.pipe([v3(31.3, east.top, east.z), v3(east.x, east.top, east.z), v3(east.x, east.y + 0.05, east.z)], east.r, { joint: 1.7 }); f.valve(v3(east.x, 1.35, east.z), W, 0.95);
    f.ladder(31.95, 0, 9, 16.4, W, true);
    // South wall main with drops beside the foundry doors.
    for (const s of [-1, 1]) f.pipe([v3(s * X, 6.5, 23.2), v3(s * 5.9, 6.5, 23.2), v3(s * 5.9, 6.5, Z)], 0.32, { wall: S, gap: 0.65, joint: 4 });
    for (const { x, y, z, top, r } of riser('S')) {
      f.pipe([v3(x, 6.5, 23.2), v3(x, 6.5, 22.75), v3(x, top, 22.85), v3(x, top, z), v3(x, y + 0.05, z)], r, { joint: 1.8 });
      if (x !== 8.2) {
        f.valve(v3(x, 1.5, z), N, 0.9);
        continue;
      }
      // The high-pressure drop has a stop valve before the elbow.
      // Its rear socket ties it to the masonry. Six studs clamp the bonnet.
      kit.in(M(x, 3.97, 22.83), () => {
        kit.add('verdigrisCopper', valveCase(), null, { tint: [0.66, 0.77, 0.74] });
        kit.add('blackIron', valveWheel(), null, { tint: [1, 0.44, 0.24] });
        for (let i = 0; i < 6; i++) {
          const a = i * Math.PI / 3;
          kit.add('blackIron', drum(0.026, 0.024, 6), M(0.167 * Math.cos(a), 0.167 * Math.sin(a), -0.412, 0, Math.PI / 2));
        }
      });
    }
    f.gauge(v3(-7.4, 4.4, 22.59), N, 0.15); f.gauge(v3(8.2, 5.42, 22.57), N, 0.17);
    // North wall stubs torn off at the breach.
    f.pipe([v3(-31, 6.3, -23.5), v3(-19, 6.3 + 1.6, -23.5), v3(-15.4, 7.9, -23.5), v3(-14.6, 7.1, -23.9)], 0.2, { wall: N, gap: 0.45, tint: [0.9, 0.9, 0.85] });
    // Overhead main crossing the hall on hangers.
    f.pipe([v3(-X, 8.1, 9.6), v3(-17, 8.1, 9.6), v3(-17, 9.6, 9.6), v3(13, 9.6, 9.6), v3(13, 8.1, 9.6), v3(X, 8.1, 9.6)], 0.27, { joint: 4.4 });
    for (const [x, y] of [[-28, 8.1], [-24, 8.1], [-2, 9.6], [2, 9.6], [6, 9.6], [10, 9.6], [20, 8.1], [24, 8.1], [28, 8.1]]) {
      // A band round the pipe, a chain, and a shackle bolted under the purlin.
      const up = purlinAt(x, 9.6) - 0.1;
      kit.add('blackIron', lathe([[0.27, -0.06], [0.3, -0.05], [0.3, 0.05], [0.27, 0.06]], 20), facing(v3(x, y, 9.6), E));
      f.box('blackIron', 0.1, 0.12, 0.07, x, y + 0.33, 9.6); f.box('blackIron', 0.2, 0.1, 0.16, x + 0.04, up - 0.03, 9.6);
      f.chain(v3(x, y + 0.36, 9.6), v3(x, up - 0.06, 9.6), 1.4);
    }
    // Slack cables between columns, walls and trusses.
    for (const [a, b, s] of [[[-31.8, 8, 15], [-16, 9.6, 16], 1.3], [[-16, 9.4, -6], [-31.8, 7.6, -8], 1.6], [[16, 9.6, 5], [31.8, 7.8, 9], 1.5], [[16, 9.4, -17], [31.8, 8, -14], 1.4], [[-16, 8.6, -17], [-7.4, 10.8, -17], 1.1], [[16, 8.2, 16], [16, 8.6, 5], 1.2], [[16, 9, 5], [16, 8.8, -6], 1.5], [[3, 10.9, -6], [9, 10.9, 5], 1.8], [[-31.8, 7, 18], [-31.8, 7.4, 7], 0.9]]) {
      f.cable(v3(...a), v3(...b), s); f.cable(v3(a[0], a[1] - 0.12, a[2] + 0.1), v3(b[0], b[1] - 0.06, b[2] + 0.08), s * 1.18, 0.015);
    }
    for (const [x, y, z, o] of [[-16.36, 2.9, -17, W], [15.6, 2.9, 5, W], [15.6, 2.9, 16, W], [-15.64, 2.9, 16, E]]) f.lamp(v3(x + o.x * -0.02, y, z), o);
    // Work lights over the terrace and its stair, and one at the foot of the terrace for the west lane.
    for (const [x, y, z, power, range] of [[-31.86, 4.3, 0.7, 46, 13], [-31.86, 4.3, 10.6, 46, 13], [-23.9, 1.8, 5.2, 46, 14]]) out.lamps.push({ pos: f.lamp(v3(x, y, z), E).add(v3(0.8, 0, 0)), power, range });
    out.lamps.push({ pos: v3(-16.9, 2.9, -17), power: 34, range: 13 });
    // The shadow side: a lamp in each southern corner and one midway up the east wall, hung 0.8 m clear so the wall behind is lit too.
    for (const [x, y, z, o] of [[31.98, 3.2, 18, W], [31.98, 3.2, -8, W], [-31.98, 3.4, 22.2, E]]) {
      f.lamp(v3(x, y, z), o);
      out.lamps.push({ pos: v3(x, y, z).addScaledVector(o, 0.78), power: 46, range: 14 });
    }
    foundryDoors();
  }

  function foundryDoors() {
    const w = 8, h = 6.4, z = HALF_Z - 0.02;
    for (const s of [-1, 1]) {
      const cx = (s * w) / 4;
      f.box('rivetPlate', w / 2 - 0.03, h, 0.16, cx, h / 2, z, { streak: 1.3 });
      for (const y of [0.25, 2.1, 4.2, h - 0.2]) { f.box('blackIron', w / 2 - 0.05, 0.26, 0.08, cx, y, z - 0.11); f.rivets(v3(cx - w / 4 + 0.15, y, z - 0.15), v3(cx + w / 4 - 0.15, y, z - 0.15), 14, v3(0, 0, -1), 0.032); }
      for (const [y0, y1] of [[0.38, 1.98], [2.24, 4.06]]) kit.add('blackIron', chamferBox(0.16, 0.05, Math.hypot(w / 2 - 0.4, y1 - y0), 0.01), along(v3(cx - s * (w / 4 - 0.15), y0, z - 0.1), v3(cx + s * (w / 4 - 0.15), y1, z - 0.1), Math.PI / 2), { tint: RUST });
      f.box('blackIron', 0.3, h + 0.3, 0.4, s * (w / 2 + 0.15), h / 2 + 0.1, z - 0.1, { c: 0.03 });
      kit.add('brass', new THREE.TorusGeometry(0.22, 0.03, 8, 20), M(s * 0.45, 1.35, z - 0.2));
    }
    f.box('blackIron', w + 0.9, 0.42, 0.5, 0, h + 0.26, z - 0.12, { c: 0.03 });
    f.box('rivetPlate', w + 0.2, 0.7, 0.06, 0, h + 0.9, z - 0.1, { tint: OCHRE });
    for (const s of [-1, 1]) {
      f.lamp(v3(s * 5, 3.6, z - 0.02), v3(0, 0, -1));
      out.lamps.push({ pos: v3(s * 5, 3.6, 23.2), power: 46, range: 13 });
    }
  }

  /** Small working clutter, all below shin height and without colliders. */
  function dressing() {
    // Air hoses snake between the moulds.
    const ferrule = coupling();
    for (const [pts, r, tint] of [
      [[[2.2, 14.8], [0.6, 13.4], [1.6, 11.8], [-0.8, 10.4], [-2.49, 10.77]], 0.032, IRON], [[[6.2, 13.6], [7.4, 12.2], [6.9, 10.2], [8.4, 8.9]], 0.032, IRON],
      [[[-8.6, 7.3], [-7.2, 6.6], [-7.8, 4.9], [-6.2, 3.6]], 0.026, RUST], [[[-17.4, 1.2], [-15.9, -0.6], [-17.6, -2.6], [-16.8, -4.4]], 0.03, SOOT],
      [[[17.6, 7], [18.9, 5.2], [17.7, 3.4]], 0.03, SOOT], [[[3, -8.4], [1.2, -9.4], [2.4, -11.4], [0.6, -12.6]], 0.03, SOOT],
    ]) {
      // The heavy outer jacket splays under its own weight and kinks on
      // tight bends. Only the last handspan is held round by the fitting.
      const path = new THREE.CatmullRomCurve3(pts.map(([x, z]) => v3(x, 0, z))).getPoints(pts.length * 9);
      const e = path[path.length - 1], d = v3().subVectors(e, path[path.length - 3]).normalize();
      const cuff = e.clone().setY(1.55 * r), seg = 10, jacket = tube(path, r, seg);
      const { position, normal, uv } = jacket.attributes;
      for (let j = 0; j < position.count; j++) {
        const cap = j >= path.length * (seg + 1);
        const centre = cap ? path[j < path.length * (seg + 1) + seg + 2 ? 0 : path.length - 1] : path[Math.floor(j / (seg + 1))];
        const round = 1 - THREE.MathUtils.smoothstep(centre.distanceTo(e), 0.09, 0.39);
        const height = 0.64 + 0.91 * round, press = (1 - round) * (0.27 + 0.21 * noise3(centre.x * 3, 1, centre.z * 3));
        const width = 1 + press * 0.61;
        const y = Math.max(-0.007, height * r - position.getY(j) * (1 - press));
        position.setXYZ(j, centre.x + (centre.x - position.getX(j)) * width, y, centre.z + (centre.z - position.getZ(j)) * width);
        if (!cap) {
          // The UV seam is under the hose. One winding is 20 cm in the material.
          uv.setX(j, j % (seg + 1) / seg * 0.2);
          const n = v3(-normal.getX(j) / width, -normal.getY(j) / (1 - press), -normal.getZ(j) / width).normalize();
          normal.setXYZ(j, n.x, n.y, n.z);
        }
      }
      kit.add('rubber', jacket, null, { tint, grime: 0, streak: 0 });
      const scale = r / 0.032;
      kit.add('brass', ferrule, facing(cuff, d, scale), {
        grime: 0.34, wash(p, rgb) {
          const t = ((p.x - cuff.x) * d.x + (p.z - cuff.z) * d.z) / scale;
          const dirt = 0.18 + 0.43 * noise3(p.x * 52, p.y * 41, p.z * 57);
          const dark = t < -0.027 || (t > -0.015 && t < 0.012) || (t > 0.049 && t < 0.066) || (t > 0.14 && t < 0.16);
          rgb[0] *= dark ? dirt * 0.45 : 0.68 + dirt * 0.51;
          rgb[1] *= dark ? dirt : 0.87;
          rgb[2] *= dark ? dirt : 0.8;
        },
      });
    }
    // Chain heaps, tongs, buckets, planks and dropped bar stock.
    for (const [x, z] of [[-6.4, 13.6], [12.9, 13.4], [-12, -8.4], [4.2, -8.6], [-22.4, -3.6]]) for (let i = 0; i < 26; i++) {
      const a = i * 0.62, q = 0.1 + i * 0.012;
      kit.inst('link', () => chainLink(), 'blackIron', M(x + Math.cos(a) * q, 0.022 + (i % 7) * 0.012, z + Math.sin(a) * q, -a, Math.PI / 2, (i % 2) * 1.2, 1.15));
    }
    for (const [x, z, a] of [[1.4, 13.2, 0.7], [8, 15.2, 2.2], [-3, 9.4, 1.4], [-11.8, 6.2, 0.2], [3.4, -15.4, 1.1], [-15, -10.2, 0.4]]) kit.in(M(x, 0.02, z, a), () => {
      for (const s of [-1, 1]) kit.add('blackIron', tube(bendPath([v3(-0.62, 0, s * 0.13), v3(0, 0.01, s * 0.03), v3(0.2, 0.01, -s * 0.09), v3(0.36, 0, -s * 0.03)], 0.08), 0.014, 6), null, { tint: RUST, grime: 0 });
      kit.add('blackIron', drum(0.025, 0.05, 8), M(0.02, 0.015, 0), { grime: 0 });
    });
    for (const [x, z, lie] of [[5.7, 14.6, 0], [-2.2, 13.3, 1], [12.9, 9.7, 0], [-19, 3.7, 1], [6.3, -14.6, 0]]) kit.in(M(x, lie ? 0.14 : 0, z, x, lie ? Math.PI / 2 : 0), () => {
      kit.add('blackIron', lathe([[0, 0], [0.12, 0], [0.13, 0.012], [0.165, 0.28], [0.178, 0.285], [0.178, 0.3], [0.158, 0.3], [0.125, 0.03], [0, 0.03]], 18, { wobble: 0.06, seed: x }), M(0, lie ? -0.14 : 0, 0), { tint: IRON });
      kit.add('blackIron', new THREE.TorusGeometry(0.165, 0.007, 5, 16, Math.PI), M(0, lie ? 0.14 : 0.28, 0, 0, lie ? 0.3 : -1.1), {});
    });
    for (const [x, z, a, l] of [[-0.9, 14.4, 0.35, 2.3], [0, 14.7, 0.62, 1.7], [9.2, 13.9, 1.2, 2], [-14.8, 11.6, 0.2, 2.4], [-3.6, -14.6, 0.9, 2.2], [13.2, -15.4, 0.1, 2]]) {
      f.box('charredWood', l, 0.045, 0.2, x, 0.026, z, { ry: a, grime: 0, c: 0.01 });
      if (l > 2) f.box('charredWood', l * 0.7, 0.04, 0.17, x + 0.12, 0.068, z + 0.12, { ry: a + 0.3, rz: 0.012, grime: 0, c: 0.01 });
    }
    for (const [x, z, a] of [[3.1, 11, 0.4], [3.5, 11.2, 0.9], [-8.2, 13.4, 1.9], [11, 8.4, 2.4], [-12.2, -14.6, 0.3], [7.4, -9.4, 1]]) kit.add('blackIron', tube([v3(x, 0.024, z), v3(x + Math.cos(a) * 1.5, 0.024, z + Math.sin(a) * 1.5)], 0.02, 7), null, { tint: RUST, grime: 0 });
  }

  /** Bed plate, swarf and ash under the horde's press, so the machine belongs to this floor. */
  function pressBed() {
    kit.in(M(5.1, 0, 6.6, 0.35), () => {
      for (const s of [-1, 1]) f.box('rivetPlate', 1.72, 0.05, 2.7, s * 0.87, 0.012, 0.15, { tint: SOOT, grime: 0, c: 0.008 });
      for (const s of [-1, 1]) for (const t of [-1, 1]) f.boltRing(v3(s * 1.56, 0.036, 0.15 + t * 1.18), UP, 0.07, 4, 0.024);
      for (const s of [-1, 1]) f.box('blackIron', 0.09, 0.055, 2.74, s * 1.74, 0.014, 0.15, { tint: RUST, grime: 0, c: 0.008 });
      for (let i = 0; i < 26; i++) {
        const a = rng() * 6.283, q = rng.range(1.35, 2.1), k = rng.range(0.03, 0.085);
        kit.add(i % 3 ? 'basaltFloor' : 'verdigrisCopper', f.rock(), M(Math.cos(a) * q, k * 0.3, 0.15 + Math.sin(a) * q * 0.85, a, rng() * 3, 0, k, k * 0.6, k), { tint: i % 3 ? SOOT : undefined, vary: 0.4, shadow: false });
      }
      f.chips(0, 0.2, 2.2, 36, 0.03, 0.022, 'blackIron');
    });
  }

  // One section after another, always in this order: they share the random numbers.
  const sections = [
    floor, channel, stages, ...['N', 'S', 'W', 'E'].map((k) => () => wall(k)), breach, terrace,
    ...GATES.map((g) => () => (g.kind === 'kiln' ? kiln : sluice)(g)),
    ...COLUMNS.map((c) => () => kit.in(M(c.x, 0, c.z), () => props.column(c))),
    // The snapped shaft lies where it fell, as part of the wall prop beside it.
    () => props.crucible(CRUCIBLE), ...PROPS.map((p) => () => props.place(p)),
    roof, services, dressing, pressBed,
  ];
  for (const make of sections) { make(); await breath(); }
  // Loose debris field, denser along the walls and around the crucible.
  for (let i = 0; i < 150; i++) {
    const x = rng.range(-23, 19), z = rng.range(-22, 22);
    if (Math.hypot(x, z) > 4.4) f.chips(x, z, rng.range(0.5, 1.5), 7, heightAt, rng.range(0.014, 0.036), rng() < 0.2 ? 'blackIron' : 'rubble');
  }
}
