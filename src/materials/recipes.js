/**
 * One recipe per material. `height(p)` returns (height 0..1, three working masks) over a tile of `size` metres whose
 * relief is `depth` metres. `shade()` derives colour, roughness, metalness and masks from that same height field and
 * may add slope from a scan to `g`. `scans` are photoscanned base layers, sampled relative to their own mean, so the
 * palette stays ours and a recipe still works when a scan is missing.
 */
import * as THREE from 'three';

/** sRGB hex to a linear GLSL vec3 literal. */
const C = (hex) => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)})`;
};
const SH = 'void shade(vec2 p, float h, vec3 m, float cav, float edge, inout vec2 g, inout Surf s)';

/** Riveted plating. xy: metres from the left lap and up from the bottom edge, zw: plate and course. */
const PLATE = /* glsl */`vec4 plate(vec2 p) {
  float r = mod(floor(p.y * 2.0), 2.0), x = p.x * 3.0 + r * 0.4, i = floor(x), a = joint(i, r, 3.0, 0.62, 5.0), b = joint(i + 1.0, r, 3.0, 0.62, 5.0);
  if (x < a) { i -= 1.0; a = joint(i, r, 3.0, 0.62, 5.0); } else if (x >= b) { i += 1.0; a = b; }
  return vec4((x - a) * SIZE / 3.0, fract(p.y * 2.0) * 1.2, mod(i, 3.0), r);
}`;

export const RECIPES = {
  basaltBlock: {
    size: 4.8, res: 2048, depth: 0.06, scans: ['dark_rock', 'concrete_debris'],
    height: /* glsl */`vec4 height(vec2 p) {
      vec2 q = p + 0.0011 * vec2(n1(p, 9.0), n2(p, 9.0));
      vec4 b = blocks(q, 8.0, 4.0, 0.42, 0.02, 3.0);
      // Chips bite into the arrises, bigger at some corners.
      float chip = sat(n1(p, 3.0) * 1.5 + 0.15) * 0.034 * sat(1.1 - wo(p, 3.0).x * 1.4) + 0.006 * sat(n2(p, 11.0) + 0.3);
      float d = b.x - chip, face = smoothstep(0.004, 0.016, d);
      // Pick-dressed face: broken diagonal tool strokes on some blocks.
      vec2 tq = p + 0.004 * vec2(sm(p, 7.0), sm(p, 6.0));
      float lean = floor(h1(b.y * 13.0) * 4.0) * 24.0 - 36.0;
      float tool = abs(fract(tq.x * lean + tq.y * 96.0) - 0.5) * 2.0;
      tool *= sat(n2(p, 5.0) + 0.45) * step(0.45, b.y);
      float rock = n1(p, 2.0) * 0.16 + (rdg(p, 3.0) - 0.5) * 0.2 + n2(p, 9.0) * 0.1 + (rdg(p, 17.0) - 0.45) * 0.07;
      float crack = fissure(p, 1.0, 0.012) * step(0.8, h1(floor(b.y * 97.0))) * face;
      float pit = smoothstep(0.2, 0.05, wo(p, 5.0).w) * 0.05 * smoothstep(0.0, 0.35, n2(p, 4.0));
      float tilt = (b.z - 0.5) * (h1(b.y * 31.0) - 0.5) * 0.1 + (b.w - 0.5) * (h1(b.y * 57.0) - 0.5) * 0.1;
      float hf = 0.66 + (b.y - 0.5) * 0.2 + rock * 0.55 - tool * 0.05 - pit - crack * 0.25 + tilt;
      float mort = 0.4 + n1(p, 13.0) * 0.07 + n2(p, 3.0) * 0.12;
      return vec4(mix(mort, hf, face), b.y, face, sat(chip * 26.0) * smoothstep(0.075, 0.012, b.x));
    }`,
    shade: /* glsl */`${SH} {
      float id = blocks(p + 0.0011 * vec2(n1(p, 9.0), n2(p, 9.0)), 8.0, 4.0, 0.42, 0.02, 3.0).y, face = m.y, chip = m.z * face;
      // Every block shows another piece of the rock scan, turned and mirrored its own way.
      vec2 off = vec2(h1(id * 71.0), h1(id * 37.0));
      mat2 T = turn(id); vec2 u = T * p * 2.0;
      vec3 rk = scanCol0(u, off), ar = scanArm0(u, off), mk = scanCol1(p * 3.0, vec2(0.0));
      g += soften(scanSlope0(u, off) * T, 0.8) * face + scanSlope1(p * 3.0, vec2(0.0)) * 0.5 * (1.0 - face);
      vec3 stone = mix(${C('#131a20')}, ${C('#2b3841')}, sat(0.4 + n1(p, 4.0) * 0.5 + n2(p, 19.0) * 0.25 + (h - 0.6) * 0.8));
      stone = mix(stone, ${C('#232b34')}, sat(n2(p, 3.0) * 0.9) * 0.5) * toned(rk, 0.4, 0.12);
      stone = mix(stone, ${C('#45525b')}, chip * 0.45 + edge * 0.3);
      vec3 mortar = mix(${C('#12171a')}, ${C('#232a2d')}, sat(0.5 + n1(p, 15.0))) * 0.7 * toned(mk, 0.6, 0.2);
      s.col = mix(mortar, stone, face);
      // Salt weeps out of the joints and runs down the face below.
      float run = sat(n1(p, vec2(17.0, 1.0)) * 1.1 + n2(p, vec2(41.0, 2.0)) * 0.5 - 0.2);
      float salt = run * sat(n1(p, 2.0) * 1.5 + 0.2) * face * (0.55 + 0.6 * sat(n1(p, 27.0) + 0.5));
      s.col = mix(s.col, ${C('#76858b')}, sat(salt) * 0.32);
      float grime = sat(cav * mix(0.45, 1.0, face) + sat(n1(p, vec2(9.0, 1.0)) - 0.25) * 0.8);
      s.col *= (1.0 - 0.55 * grime) * vec3(1.13, 1.28, 1.43); // leans blue, so a low orange sun turns it grey, not tan
      s.ao *= mix(0.4, mix(1.0, ar.r, 0.8), face);
      s.rough = clamp(0.86 + 0.08 * n1(p, 13.0) + 0.06 * n2(p, 23.0) + ar.g * 0.4 - edge * 0.08, 0.64, 0.99);
      s.wear = edge * 0.5 + chip * 0.3;
      s.mask = sat(1.0 - h);
      s.metal = id;
      s.keep = sat(salt) * 0.7;
    }`,
  },

  basaltFloor: {
    size: 4, res: 2048, depth: 0.035, scans: ['monastery_stone_floor', 'dark_rock'],
    // One riven face without joints: the slabs of the mesh bring those, and a second grid would fight them.
    height: /* glsl */`vec4 height(vec2 p) {
      // Split along its bed, the stone breaks off in thin flakes that leave low, ragged steps.
      float l1 = n1(p, 2.0) + 0.3 * n2(p, 7.0), l2 = n2(p, 3.0) + 0.3 * n1(p, 9.0);
      float flake = smoothstep(-0.015, 0.03, l1) * 0.07 + smoothstep(0.1, 0.14, l2) * 0.05;
      float crack = fissure(p, 1.0, 0.012) * smoothstep(0.12, 0.3, n1(p + 0.37, 2.0));
      float hf = 0.66 + flake + n1(p, 3.0) * 0.07 + (rdg(p, 5.0) - 0.5) * 0.08 + (rdg(p, 19.0) - 0.45) * 0.07
        + n2(p, 13.0) * 0.05 - smoothstep(0.2, 0.05, wo(p, 5.0).w) * 0.05 * smoothstep(0.0, 0.35, n2(p, 4.0)) - crack * 0.25;
      return vec4(hf, 0.0, 0.0, crack);
    }`,
    shade: /* glsl */`${SH} {
      vec2 u = p * 2.0, off = vec2(0.31, 0.17);
      vec3 rk = scanCol1(u, off), ar = scanArm1(u, off), fl = scanCol0(p * 2.0, vec2(0.0));
      g += soften(scanSlope1(u, off), 0.6) + scanSlope0(p * 2.0, vec2(0.0)) * 0.08;
      vec3 stone = mix(${C('#161e24')}, ${C('#323f47')}, sat(0.42 + n1(p, 3.0) * 0.55 + n2(p, 21.0) * 0.25));
      stone = mix(stone, ${C('#28313a')}, sat(n2(p, 2.0)) * 0.6) * toned(rk, 0.4, 0.1) * toned(fl, 0.2, 0.1);
      stone = mix(stone, ${C('#4c5a62')}, edge * 0.35);
      s.col = stone * (1.0 - 0.6 * cav) * vec3(1.07, 1.21, 1.35);
      s.ao *= mix(1.0, ar.r, 0.7);
      float traffic = sat(0.5 + n1(p, 2.0) * 0.9);
      s.rough = clamp(0.88 - traffic * 0.14 + 0.08 * n1(p, 15.0) + 0.06 * n2(p, 27.0) + ar.g * 0.4 - edge * 0.06, 0.6, 0.99);
      s.wear = edge * 0.45;
      s.mask = sat(0.5 - sm(p, 1.0) * 0.7 + (0.68 - h) * 0.5);
    }`,
  },

  wetConcrete: {
    size: 4, res: 2048, depth: 0.018, scans: ['concrete_wall_003', 'concrete_debris'],
    height: /* glsl */`vec4 height(vec2 p) {
      // Cast against sawn boards: each keeps its own level, grain and a thin fin at the joint.
      float y = p.y * 16.0 + 0.05 * sm(p, 2.0), r = mod(floor(y), 16.0), f = fract(y), id = h1(r + 2.0);
      float joint = min(f, 1.0 - f) * 0.25;
      float fin = smoothstep(0.004, 0.0, abs(joint - 0.001)) * sat(n1(p, 5.0) + 0.5);
      float grain = n1(p + vec2(id, 0.0), vec2(2.0, 34.0)) * 0.13 + n2(p + vec2(id, 0.0), vec2(1.0, 13.0)) * 0.1;
      vec4 bw = wo(p, 3.0);
      float bug = smoothstep(0.1, 0.055, bw.x) * step(0.62, bw.z) + smoothstep(0.16, 0.09, wo(p, 2.0).w);
      vec2 t = (fract(p * vec2(4.0, 2.0) + vec2(0.5, 0.28)) - 0.5) * vec2(1.0, 2.0);
      float tie = smoothstep(0.024, 0.019, length(t));
      float spall = smoothstep(0.34, 0.5, n1(p, 2.0) + 0.25 * n2(p, 9.0));
      float crack = fissure(p, 1.0, 0.014);
      float cast0 = 0.68 + (id - 0.5) * 0.16 + grain + fin * 0.12 + n2(p, 21.0) * 0.03 - bug * 0.3;
      float agg = 0.36 + (0.5 - wo(p, 3.0).w) * 0.3 + n1(p, 17.0) * 0.1;
      return vec4(mix(cast0, agg, spall) - tie * 0.6 - crack * 0.35, spall, tie, max(bug, crack));
    }`,
    shade: /* glsl */`${SH} {
      vec3 cw = scanCol0(p, vec2(0.0)), db = scanCol1(p * 2.0, vec2(0.0)), ar = scanArm0(p, vec2(0.0));
      g += scanSlope0(p, vec2(0.0)) * 0.7 * (1.0 - m.x) + scanSlope1(p * 2.0, vec2(0.0)) * mix(0.18, 0.8, m.x);
      vec3 c = mix(${C('#2f393e')}, ${C('#4d5a60')}, sat(0.5 + n1(p, 3.0) * 0.5 + n2(p, 21.0) * 0.2 + (h - 0.65) * 0.5));
      c = mix(c, ${C('#4c4e4c')}, sat(n2(p, 2.0) + 0.1) * 0.5) * toned(cw, 0.5, 0.1);
      c = mix(c, ${C('#484a49')} * toned(db, 1.0, 0.2), m.x * 0.8);
      float stain = sat(n1(p, vec2(11.0, 1.0)) * 0.9 + n2(p, vec2(37.0, 2.0)) * 0.5);
      c *= 1.0 - 0.5 * stain;
      // Rust weeping from the tie holes.
      vec2 u = p * vec2(4.0, 2.0) + vec2(0.5, 0.28), t = fract(u) - 0.5;
      float weep = smoothstep(0.05, 0.0, abs(t.x + 0.012 * n1(p, 9.0))) * smoothstep(-0.42, 0.0, t.y) * step(t.y, 0.01)
        * step(0.45, h2(mod(floor(u), vec2(4.0, 2.0)) + 3.0));
      c = mix(c, ${C('#54392a')}, weep * 0.55);
      float moss = sat(n2(p, 1.0) * 1.3 - 0.1) * sat(cav * 2.0 + 0.25);
      c = mix(c, ${C('#3d463a')}, moss * 0.5);
      s.col = c * (1.0 - 0.55 * cav) * (1.0 - 0.45 * m.y) * (1.0 - 0.45 * sat(m.z));
      s.ao *= ar.r;
      s.rough = clamp(0.84 + 0.1 * n1(p, 11.0) + ar.g * 0.5 - stain * 0.08 + m.x * 0.08, 0.62, 0.98);
      s.wear = edge * 0.4;
      s.mask = sat(0.5 - sm(p, 1.0) * 0.7 + (0.6 - h) * 0.4);
      s.keep = weep;
    }`,
  },

  rubble: {
    size: 2.4, res: 1024, depth: 0.03, scans: ['dark_rock', 'concrete_debris'],
    height: /* glsl */`vec4 height(vec2 p) {
      vec4 w = wo(warp(p, 4.0, 0.02), 1.0);
      float grit = 0.5 - wo(p, 4.0).w;
      return vec4(0.5 + n1(p, 2.0) * 0.25 + (rdg(p, 3.0) - 0.45) * 0.3 + (rdg(p, 13.0) - 0.45) * 0.08 + grit * 0.12, w.z, grit, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      float t = smoothstep(-0.1, 0.25, n2(p, 2.0));
      vec3 a = scanCol0(p, vec2(0.0)), b = scanCol1(p, vec2(0.0)), ar = scanArm0(p, vec2(0.0));
      g += soften(scanSlope0(p, vec2(0.0)), 0.8) * mix(1.0, 0.3, t) + scanSlope1(p, vec2(0.0)) * 0.7 * t;
      vec3 c = mix(${C('#1c252c')} * toned(a, 0.5, 0.15), ${C('#363f44')} * toned(b, 0.8, 0.12), t * 0.7);
      float pit = smoothstep(0.52, 0.3, h);
      s.col = mix(c, ${C('#626b6e')}, edge * 0.3) * (1.0 - 0.55 * cav) * (1.0 - 0.5 * pit) * vec3(0.88, 1.0, 1.12);
      s.ao *= mix(ar.r, 1.0, t * 0.5) * (1.0 - 0.4 * pit);
      s.rough = clamp(0.88 + ar.g * 0.4 + 0.08 * n1(p, 9.0), 0.66, 0.99);
      s.wear = edge * 0.45; s.mask = sat(0.7 - h);
    }`,
  },

  blackIron: {
    // Rust itself is laid on at runtime; the mask says where it starts.
    size: 2.2, res: 2048, depth: 0.004, scans: ['rust_coarse_01'],
    height: /* glsl */`vec4 height(vec2 p) {
      float peel = n1(p, 21.0) * 0.14 + n2(p, 47.0) * 0.1 + n1(p, 5.0) * 0.1;
      vec4 w = wo(p, 4.0); float pit = smoothstep(0.2, 0.04, wo(p, 5.0).w) * smoothstep(-0.1, 0.3, n2(p, 5.0));
      float big = smoothstep(0.24, 0.06, w.x) * step(0.9, w.z);
      // A gouge crossing a patch of short scuffs where the mill scale has been rubbed thin.
      float rub = smoothstep(-0.12, 0.28, n1(p, 6.0) + n2(p, 13.0) * 0.48);
      float score = scratch(p, 7.0, 53.0, 0.32, 0.18, 0.009 + 0.006 * rub) * (0.26 + 0.74 * rub);
      score = max(score, scratch(p, 16.0, 9.0, 0.72, -1.08, 0.014 + peel * 0.045) * rub * 0.75);
      float pore = (1.0 - smoothstep(0.054, 0.11, wo(p, 12.0).x)) * smoothstep(-0.015, 0.27, peel + n1(p, 6.0));
      return vec4(0.6 + peel - pit * 0.18 - big * 0.25 + (rdg(p, 17.0) - 0.4) * 0.16 - score * 0.23 - pore * 0.36,
        max(pit, big), score, pore);
    }`,
    shade: /* glsl */`${SH} {
      vec3 rc = scanCol0(p, vec2(0.0)), ra = scanArm0(p, vec2(0.0));
      g += scanSlope0(p, vec2(0.0)) * 0.45;
      vec3 iron = mix(${C('#1a1d20')}, ${C('#31363a')}, sat(0.42 + n1(p, 15.0) * 0.4 + n2(p, 5.0) * 0.3 + edge * 0.6));
      s.col = iron * toned(rc, 0.2, 0.05) * (1.0 - 0.45 * cav);
      s.metal = 0.86;
      s.ao *= mix(1.0, ra.r, 0.5);
      // Skin left by the mould: dull where it survives, rubbed smoother in between.
      s.rough = clamp(0.64 + 0.16 * n1(p, 4.0) + 0.1 * n2(p, 29.0) - edge * 0.12 + ra.g * 0.3, 0.32, 0.92);
      s.col *= 1.0 - 0.75 * m.z;
      s.wear = sat(0.3 + edge * 0.7 + n1(p, 9.0) * 0.2 + 0.62 * m.y - 0.8 * m.z);
      s.mask = sat(0.42 + n2(p, 13.0) * 0.3 + n1(p, 29.0) * 0.26 + m.x * 0.3 + cav * 0.4 + (lum(rc) - 1.0) * 0.5);
    }`,
  },

  rivetPlate: {
    // Two courses of overlapping plate, 1.2 m high and of mixed width. Each hangs from a riveted lap along its top edge.
    size: 2.4, res: 2048, depth: 0.012, scans: ['rusty_metal_02', 'rust_coarse_01'],
    height: /* glsl */`
    ${PLATE}
    float rivet(vec2 q, float r) { float d = length(q); return sqrt(max(0.0, 1.0 - d * d / (r * r))) * 0.62 + smoothstep(r * 1.3, r, d) * 0.08; }
    vec4 height(vec2 p) {
      vec4 t = plate(p); float id = h2(t.zw + 2.0), top = 1.2 - t.y;
      float lap = max(smoothstep(0.004, 0.0, t.x - 0.075), smoothstep(0.004, 0.0, top - 0.075));
      float base = 0.32 + (id - 0.5) * 0.08 + lap * 0.17;
      float dent = n1(p, 1.0) * 0.1 + sm(p, 1.0) * 0.07 - smoothstep(0.28, 0.0, wo(p, 1.0).x) * step(0.8, wo(p, 1.0).z) * 0.16;
      vec2 a = vec2(t.x - 0.038, mod(top + 0.012, 0.1) - 0.05), b = vec2(mod(t.x + 0.012, 0.1) - 0.05, top - 0.038);
      float rv = max(rivet(a, 0.0145), rivet(b, 0.0145));
      float corrode = smoothstep(0.05, 0.45, n1(p, 3.0) + 0.4 * n2(p, 11.0));
      float skin = n2(p, 17.0) * 0.03 + (rdg(p, 11.0) - 0.45) * 0.05 * corrode;
      float gap = smoothstep(0.0035, 0.0, min(abs(t.x - 0.0775), abs(top - 0.0775))) * 0.1;
      return vec4(base + dent + rv * 0.5 + skin - gap, lap, sat(rv * 3.0), corrode);
    }`,
    shade: /* glsl */`
    ${PLATE}
    ${SH} {
      vec3 pc = scanCol0(p * 2.0, vec2(0.0)), rc = scanCol1(p, vec2(0.3));
      vec4 t = plate(p); float id = h2(t.zw + 2.0), top = 1.2 - t.y;
      // Rust starts at the rivets. Each bleeds down its own length, and some stay dry.
      float n = floor((t.x + 0.012) / 0.1), rid = n + t.z * 23.0 + t.w * 71.0, fall = max(top - 0.04, 0.0);
      float off = abs(mod(t.x + 0.012, 0.1) - 0.05 + 0.008 * n1(p, 6.0) + 0.004 * n2(p, 17.0));
      float streak = smoothstep(0.024, 0.002, off - fall * 0.012) * exp(-fall * mix(1.6, 11.0, h1(rid * 3.1))) * step(0.55, h1(rid * 7.7)) * step(0.03, top) * sat(0.75 + n1(p, vec2(11.0, 5.0)) * 1.4);
      float side = smoothstep(0.11, 0.03, t.x) * sat(n1(p, vec2(5.0, 2.0)) * 1.4 + 0.2);
      float weep = sat(n1(p, vec2(23.0, 1.0)) - 0.2) * exp(-fall * 1.4);
      float rusty = sat(streak * 0.95 + side * 0.4 + weep * 0.9 + m.z * 0.5 * sat(0.5 + n2(p, 9.0)) + cav * 0.8);
      g += scanSlope1(p, vec2(0.3)) * mix(0.1, 0.7, rusty);
      vec3 plateCol = mix(${C('#2b353c')}, ${C('#566572')}, sat(0.2 + id * 0.6 + n1(p, 4.0) * 0.35 + n2(p, 15.0) * 0.15)) * toned(pc, 0.12, 0.0);
      vec3 rust = mix(${C('#17110f')}, ${C('#412c21')}, sat(0.4 + n2(p, 13.0) * 0.7)) * toned(rc, 0.7, 0.25);
      s.mask = sat(0.08 + rusty * 0.85 + n1(p, 21.0) * 0.12);
      s.col = mix(plateCol, rust, rusty * 0.6) * (1.0 - 0.35 * cav);
      s.metal = mix(0.9, 0.08, rusty);
      s.rough = clamp(mix(0.4 + (id - 0.5) * 0.14 + 0.14 * n1(p, 5.0) + 0.08 * n2(p, 19.0), 0.88, rusty), 0.3, 0.97);
      s.wear = sat(edge * 0.75 + m.y * 0.3 + 0.14 + n1(p, 8.0) * 0.25) * (1.0 - 0.5 * rusty);
      s.keep = rusty;
    }`,
  },

  verdigrisCopper: {
    // The green is laid on at runtime. The mask only holds fine grain and what gathers at the seams, equal on both
    // sides of a seam, so no course ends in a straight line.
    size: 1.6, res: 2048, depth: 0.007, scans: ['green_metal_rust', 'rust_coarse_01'],
    height: /* glsl */`vec4 height(vec2 p) {
      float y = fract(p.y * 2.0) * 0.8, seam = abs(y - 0.4);
      float roll = sqrt(max(0.0, 1.0 - seam * seam / 0.000196)) * 0.4 + smoothstep(0.03, 0.0, seam) * 0.06;
      float crease = smoothstep(0.004, 0.0, abs(seam - 0.0155)) * 0.12;
      // Planished by hand: shallow overlapping hammer facets.
      vec4 w = wo(warp(p, 3.0, 0.01), 2.0);
      return vec4(0.42 + roll - crease + w.x * w.x * 0.15 + n1(p, 2.0) * 0.07 + (0.45 - wo(p, 4.0).w) * 0.05 + n2(p, 19.0) * 0.04, seam, y, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec3 gc = scanCol0(p * 2.0, vec2(0.0)), rc = scanCol1(p, vec2(0.0)), ra = scanArm1(p, vec2(0.0));
      g += scanSlope0(p * 2.0, vec2(0.0)) * 0.4 + scanSlope1(p, vec2(0.0)) * 0.35;
      vec3 cop = mix(${C('#26231f')}, ${C('#4a4038')}, sat(0.45 + n1(p, 15.0) * 0.4 + edge * 0.7)) * toned(gc, 0.2, 0.05);
      s.col = mix(cop, ${C('#241e1c')}, sat(cav * 1.5) * 0.6) * toned(rc, 0.15, 0.05);
      s.metal = 0.6; // browned over, so it no longer mirrors every lamp in orange
      s.ao *= mix(1.0, ra.r, 0.5);
      s.rough = clamp(0.54 + 0.14 * n1(p, 9.0) + 0.08 * n2(p, 23.0) + ra.g * 0.3, 0.26, 0.92);
      s.wear = sat(edge * 0.8 + 0.1 + n1(p, 7.0) * 0.2);
      s.mask = sat(0.38 + exp(-m.x * 16.0) * 0.22 + cav * 0.4 - edge * 0.25 + n2(p, 5.0) * 0.2 + n1(p, 11.0) * 0.08);
    }`,
  },

  brass: {
    size: 0.8, res: 1024, depth: 0.0011,
    height: /* glsl */`vec4 height(vec2 p) {
      float brush = n1(p, 13.0) * 0.05 + n2(p, 29.0) * 0.03; // cast and rubbed by hand: a drawn grain passes for varnished pine
      float ding = smoothstep(0.13, 0.0, wo(p, 1.0).x) * step(0.965, wo(p, 1.0).z);
      float scr = max(scratch(p, 5.0, 3.0, 0.5, 0.2, 0.008), scratch(p, 9.0, 11.0, 0.35, 0.5, 0.012));
      return vec4(0.6 + brush + n1(p, 2.0) * 0.14 - ding * 0.4 - scr * 0.12, ding, scr, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      // Polished by hands on the high parts, brown in every hollow and scratch.
      float tarn = sat(cav * 1.3 + m.x * 0.5 - edge * 0.4 + n1(p, 7.0) * 0.3 + n2(p, 21.0) * 0.12);
      s.mask = sat(0.2 + cav * 1.1 + m.x * 0.5 + m.y * 0.3 + n1(p, 23.0) * 0.14);
      vec3 b = mix(${C('#6f5b3b')}, ${C('#b29a6c')}, sat(0.5 + n1(p, 4.0) * 0.6 + n2(p, 11.0) * 0.3));
      vec3 t = mix(${C('#271c13')}, ${C('#4f3a22')}, sat(0.5 + n2(p, 8.0)));
      s.col = mix(b, t, tarn * 0.8);
      s.col = mix(s.col, ${C('#3f7a70')}, sat(cav * 1.4 + m.x * 0.4 - 0.4) * 0.45);
      s.metal = mix(1.0, 0.72, tarn);
      s.rough = clamp(mix(0.2 + 0.08 * n1(p, 5.0) + 0.04 * n2(p, 17.0), 0.52, tarn) + m.y * 0.06, 0.13, 0.8);
      s.wear = sat(0.38 + edge * 0.5 + n1(p, 4.0) * 0.15);
      s.keep = tarn * 0.4;
    }`,
  },

  gantryGrate: {
    size: 0.4, res: 1024, depth: 0.02,
    height: /* glsl */`vec4 height(vec2 p) {
      // Serrated bearing bars every 40 mm, twisted cross rods every 100 mm.
      float x = abs(fract(p.x * 10.0) - 0.5) * 0.04, y = abs(fract(p.y * 4.0) - 0.5) * 0.1;
      float bar = smoothstep(0.0066, 0.0056, x), rod = smoothstep(0.0076, 0.0066, y);
      float serr = abs(fract(p.y * 32.0) - 0.5) * 0.18, tw = sin((p.x * 20.0 + y * 90.0) * 6.2832) * 0.05;
      float hb = 0.86 - serr - x * x * 1900.0, hr = 0.55 + tw + sqrt(max(0.0, 1.0 - y * y / 0.000058)) * 0.2;
      float weld = smoothstep(0.011, 0.004, length(vec2(x, y))) * 0.1;
      float on = max(bar, rod);
      return vec4(max(max(bar * hb, rod * hr) + weld * on, 0.05) + n1(p, 5.0) * 0.03 * on, on, bar, weld * 8.0);
    }`,
    shade: /* glsl */`${SH} {
      float rust = smoothstep(0.0, 0.5, n1(p, 3.0) + 0.3 * n2(p, 9.0) + m.z * 0.3 - (h - 0.7) * 1.4);
      vec3 iron = mix(${C('#33383a')}, ${C('#5f6566')}, sat(0.5 + n1(p, 7.0) * 0.5));
      s.col = mix(iron, mix(${C('#2a1d18')}, ${C('#5e4230')}, sat(0.5 + n2(p, 7.0))), rust * 0.8);
      s.metal = mix(0.85, 0.12, rust);
      s.rough = clamp(mix(0.42 + 0.12 * n2(p, 5.0), 0.86, rust), 0.24, 0.95);
      s.wear = sat(0.2 + rm(h, 0.72, 0.9) * 0.6);
      s.keep = rust;
      s.alpha = m.x;
      s.ao = 0.55 + 0.45 * rm(h, 0.3, 0.8);
      g = clamp(g, -1.5, 1.5);
    }`,
  },

  roofSheet: {
    size: 1.8, res: 1024, depth: 0.012, scans: ['worn_corrugated_iron', 'rust_coarse_01'],
    height: /* glsl */`vec4 height(vec2 p) {
      float rust = smoothstep(0.05, 0.42, n1(p, vec2(5.0, 1.0)) + 0.4 * n2(p, 7.0));
      return vec4(0.5 + n1(p, 2.0) * 0.12 + n2(p, 11.0) * 0.03 * rust, rust, 0.0, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec3 c = scanCol0(p, vec2(0.0)), a = scanArm0(p, vec2(0.0)), r = scanCol1(p, vec2(0.0));
      g += scanSlope0(p, vec2(0.0)) + scanSlope1(p, vec2(0.0)) * 0.5 * m.x;
      vec3 zinc = mix(${C('#454d4f')}, ${C('#737b7b')}, sat(0.5 + n1(p, 3.0) * 0.6)) * toned(c, 0.8, 0.3);
      vec3 rust = mix(${C('#2a1d18')}, ${C('#5e4230')}, sat(0.45 + n2(p, 9.0) * 0.8)) * toned(r, 0.8, 0.3);
      s.mask = sat(0.35 + m.x * 0.35 + (lum(r) - 1.0) * 0.4);
      s.col = mix(zinc, rust, m.x * 0.3);
      s.ao *= a.r;
      s.metal = 0.75 - 0.2 * m.x;
      s.rough = clamp(mix(0.5 + 0.1 * n1(p, 6.0), 0.66, m.x) + a.g * 0.6, 0.28, 0.97);
      s.wear = sat(0.3 + n1(p, 7.0) * 0.3) * (1.0 - m.x * 0.6);
      s.keep = m.x;
    }`,
  },

  paintedSteel: {
    // Chips down to primer and steel are laid on at runtime, from the mesh's own edges and from noise in metres.
    size: 2.5, res: 2048, depth: 0.0035, scans: ['blue_metal_plate', 'rust_coarse_01'],
    height: /* glsl */`vec4 height(vec2 p) {
      float f = n1(p, 3.0) * 0.6 + n2(p, 13.0) * 0.3 + n1(p, 33.0) * 0.24;
      float blister = smoothstep(0.42, 0.62, f);
      float scr = max(scratch(p, 7.0, 5.0, 0.3, 0.1, 0.004), scratch(p, 13.0, 17.0, 0.2, 1.4, 0.006));
      float paint = 0.6 + n1(p, 5.0) * 0.05 + n1(p, 37.0) * 0.04 + n2(p, 61.0) * 0.03 + blister * 0.14 - scr * 0.12;
      return vec4(paint, blister, scr, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      // Paint stays near white: the runtime tint is the paint colour.
      vec3 bp = scanCol0(p, vec2(0.0)), ba = scanArm0(p, vec2(0.0)), rc = scanCol1(p, vec2(0.0));
      g += scanSlope0(p, vec2(0.0)) * 0.7;
      float chalk = sat(0.5 + n1(p, 3.0) * 0.45 + n2(p, 11.0) * 0.2);
      vec3 paint = vec3(0.35 + 0.16 * chalk) * clamp(lum(toned(bp, 0.75, 0.0)), 0.5, 1.3);
      float run = sat(n1(p, vec2(19.0, 1.0)) + n2(p, vec2(59.0, 3.0)) * 0.4 - 0.3) * sat(n2(p, 3.0) * 2.0);
      float dirt = sat(run * 0.5 + cav * 0.8 + sat(n2(p, 2.0) - 0.05) * 0.5);
      paint *= 1.0 + 0.35 * m.y - 0.1 * smoothstep(0.1, 0.45, n2(p, 7.0) + n1(p, 23.0) * 0.5); // scuffs and hand grime
      s.col = mix(paint, ${C('#2c2a26')}, dirt * 0.75);
      vec3 rust = mix(${C('#1f1613')}, ${C('#4d3425')}, sat(0.45 + n2(p, 15.0) * 0.8)) * toned(rc, 0.6, 0.2);
      float halo = sat(m.x * m.x * 0.45 + run * m.x * 0.5);
      s.col = mix(s.col, rust, halo);
      s.metal = m.y * 0.4;
      s.ao *= ba.r;
      // Chalked where weather reaches, still smooth under the runs.
      s.rough = clamp(0.24 + 0.18 * chalk + 0.1 * n2(p, 7.0) - run * 0.14 + dirt * 0.12 + halo * 0.2, 0.24, 0.96);
      s.wear = sat(0.2 + m.y * 0.62 + n1(p, 9.0) * 0.14);
      s.keep = max(halo, dirt * 0.5);
      s.mask = sat(0.3 + n1(p, 17.0) * 0.26 + n2(p, 43.0) * 0.2 + m.x * 0.25 + cav * 0.3);
    }`,
  },

  suitPlate: {
    size: 0.6, res: 1024, depth: 0.0009,
    height: /* glsl */`vec4 height(vec2 p) {
      // Few scratches, nearly all along the direction the plate gets dragged, over a satin oxide skin.
      float scr = max(scratch(p, 4.0, 3.0, 0.6, 0.35, 0.0055), scratch(p, 7.0, 19.0, 0.4, 0.5, 0.007));
      scr = max(scr, scratch(p, 3.0, 41.0, 0.3, 1.7, 0.006) * 0.8);
      vec4 w = wo(p, 1.0); float ding = smoothstep(0.1, 0.02, w.x) * step(0.93, w.z);
      return vec4(0.62 + n2(p, 31.0) * 0.05 + n1(p, 13.0) * 0.05 + n1(p, 2.0) * 0.1 - scr * 0.22 - ding * 0.4, scr, ding, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      float smear = sat(0.5 + n1(p + 0.01 * vec2(n2(p, 5.0)), vec2(2.0, 5.0)) * 0.9);
      vec3 c = mix(${C('#12171c')}, ${C('#262f37')}, sat(0.4 + n1(p, 2.0) * 0.35 + n2(p, 9.0) * 0.2));
      c = mix(c, ${C('#262d3b')}, sat(n2(p, 2.0)) * 0.35);
      float dust = sat(n2(p, 1.0) * 0.5 + cav * 1.1 - 0.08);
      c = mix(c, ${C('#363a3b')}, dust * 0.22);
      s.col = mix(c, ${C('#7d8385')}, m.x * 0.55 + m.y * 0.4);
      s.metal = mix(0.62, 0.95, max(m.x, m.y)) * (1.0 - dust * 0.4);
      // Wiped, greasy and dry areas: this is what breaks the highlight up.
      s.rough = clamp(0.34 + 0.24 * smear + 0.08 * n2(p, 13.0) + dust * 0.2 - m.x * 0.05, 0.22, 0.88);
      s.wear = sat(0.3 + n1(p, 3.0) * 0.16 + n2(p, 17.0) * 0.14 + edge * 0.4 + m.x * 0.3 + m.y * 0.3);
      s.keep = dust * 0.5;
    }`,
  },

  canvas: {
    size: 0.6, res: 1024, depth: 0.01, scans: ['denmin_fabric_02'],
    height: /* glsl */`vec4 height(vec2 p) {
      // Diamond quilting that sags and pulls, each pad stuffed a little differently; the weave comes from the scan.
      vec2 w = p + 0.02 * vec2(n1(p, 1.0), n2(p, 1.0)) + 0.004 * vec2(sm(p, 2.0), n1(p, 3.0));
      vec2 q = vec2(w.x + w.y, w.x - w.y) * 6.0, i = mod(floor(q), 6.0), f = abs(fract(q) - 0.5);
      float fat = h2(i + 3.0), line = min(0.5 - f.x, 0.5 - f.y) * 0.0707;
      float pad = 1.0 - exp(-line * mix(65.0, 130.0, fat));
      vec2 along = vec2(w.x - w.y, w.x + w.y) * 72.0;
      float st = abs(fract(f.x > f.y ? along.x : along.y) - 0.5);
      float stitch = smoothstep(0.0012, 0.0004, line) * smoothstep(0.36, 0.28, st) * step(0.06, h2(floor(q * 4.0) + 9.0));
      float pucker = rdg(p, 3.0) * 0.12 * (1.0 - pad) + n2(p, 7.0) * 0.05;
      return vec4(0.18 + pad * mix(0.4, 0.62, fat) + sm(p, 1.0) * 0.14 + pucker + stitch * 0.1, pad, stitch, fat);
    }`,
    shade: /* glsl */`${SH} {
      vec3 dn = scanCol0(p * 6.0, vec2(0.0)), a = scanArm0(p * 6.0, vec2(0.0));
      g += scanSlope0(p * 6.0, vec2(0.0)) * 0.6 * (1.0 - m.y);
      float grease = sat(n1(p, 1.0) * 1.3 - 0.05), damp = sat(0.5 + sm(p + 0.3, 1.0) * 1.4);
      // A dried water line keeps a dark, sharp rim.
      float tide = smoothstep(0.1, 0.0, abs(damp - 0.62)) * sat(0.6 + n2(p, 5.0));
      vec3 c = mix(${C('#282b28')}, ${C('#565a50')}, sat(0.15 + m.z * 0.65 + n1(p, 5.0) * 0.4)) * toned(dn, 0.6, 0.0);
      c *= 1.0 - 0.6 * grease - 0.3 * tide - 0.42 * (1.0 - m.x) - 0.15 * damp;
      s.col = mix(c, ${C('#6f7064')}, m.y * 0.5);
      s.ao *= (0.55 + 0.45 * m.x) * a.r;
      s.rough = clamp(0.95 - grease * 0.24 + a.g * 0.3, 0.6, 1.0);
      s.wear = sat(m.x * 0.35 + m.z * 0.15 + n2(p, 6.0) * 0.3);
    }`,
  },

  gloves: { size: 0.4, res: 1024, depth: 0.003, scans: ['brown_leather'], ...leather('#25221f', '#423c35', 0.62) },
  straps: { size: 0.4, res: 1024, depth: 0.002, scans: ['brown_leather'], ...leather('#2e2620', '#54453a', 0.52) },

  rubber: {
    size: 0.4, res: 1024, depth: 0.0012, scans: ['rubberized_track'],
    height: /* glsl */`vec4 height(vec2 p) {
      vec4 w = wo(warp(p, 4.0, 0.02), 2.0);
      float perish = (1.0 - smoothstep(0.0, 0.05, w.y)) * smoothstep(0.05, 0.4, n2(p, 2.0));
      float scuff = smoothstep(0.15, 0.4, n1(p, vec2(4.0, 9.0)) + n2(p, 3.0) * 0.4);
      return vec4(0.6 + (0.45 - wo(p, 3.0).w) * 0.14 + n1(p, 2.0) * 0.12 - perish * 0.3, scuff, perish, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec3 t = scanCol0(p, vec2(0.0)), a = scanArm0(p, vec2(0.0));
      g += scanSlope0(p, vec2(0.0)) * 0.28 * (1.0 - m.x * 0.6);
      vec3 c = mix(${C('#11151a')}, ${C('#20272d')}, sat(0.45 + n1(p, 3.0) * 0.6)) * toned(t, 0.3, 0.0);
      float dust = sat(n2(p, 2.0) * 0.8 + m.x * 0.5 + cav * 0.5 - 0.1);
      s.col = mix(c, ${C('#474e53')}, dust * 0.2) * (1.0 - 0.3 * m.y);
      s.ao *= mix(1.0, a.r, 0.5);
      s.rough = clamp(0.62 + 0.12 * n2(p, 7.0) + a.g * 0.4 + dust * 0.2 - m.x * 0.05, 0.42, 0.96);
      s.wear = m.x * 0.5;
      s.keep = dust * 0.5;
    }`,
  },

  visorGlass: {
    // Clear amber pane. Wear holds the film on it: dust, dried drops and a few fine scratches.
    size: 0.4, res: 512, depth: 0.0002,
    height: /* glsl */`vec4 height(vec2 p) {
      float s = max(scratch(p, 3.0, 5.0, 0.5, 0.4, 0.004), scratch(p, 5.0, 23.0, 0.3, 1.2, 0.005));
      vec4 w = wo(p, 1.0); float drop = smoothstep(0.34, 0.3, w.x) * smoothstep(0.1, 0.3, w.x) * step(0.86, w.z) * 0.6;
      return vec4(0.6 - s * 0.3 + n1(p, 1.0) * 0.12, s, drop, sat(n2(p, 1.0) * 0.9 + n1(p, 7.0) * 0.4 - 0.1));
    }`,
    shade: /* glsl */`${SH} {
      s.wear = sat(m.z * 0.35 + m.y * 0.3 + m.x * 0.5);
      s.col = mix(${C('#4a3208')}, ${C('#5f5a4e')}, s.wear);
      s.rough = clamp(0.05 + m.z * 0.16 + m.x * 0.2 + m.y * 0.15, 0.05, 0.5);
      s.ao = 1.0;
    }`,
  },

  ceramicWhite: { size: 1.2, res: 1024, depth: 0.0024, ...ceramic('#cfcbbb', '#e9e6da', '#a9a28d', '#6f6757') },
  ceramicCeladon: { size: 1.2, res: 1024, depth: 0.0024, ...ceramic('#6f9a87', '#a4c6b5', '#5f8071', '#3d5449') },

  darkArmature: {
    size: 0.6, res: 1024, depth: 0.0016,
    height: /* glsl */`vec4 height(vec2 p) {
      float turn = n1(p, vec2(1.0, 60.0)) * 0.1;
      float scale = smoothstep(-0.25, 0.7, n1(p, 3.0) + 0.25 * n2(p, 12.0));
      float pit = smoothstep(0.2, 0.05, wo(p, 3.0).w);
      return vec4(0.55 + turn * (1.0 - scale) + scale * (0.13 + (rdg(p, 13.0) - 0.45) * 0.25) - pit * 0.2, scale, pit, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec3 c = mix(${C('#26262a')}, ${C('#4a494b')}, sat(0.45 + n1(p, 7.0) * 0.6 + edge * 0.5));
      // Temper colours left by the firing: straw, then blue.
      float t = sat(0.5 + n2(p, 1.0) * 0.9);
      vec3 temper = mix(${C('#574a37')}, ${C('#3a4254')}, smoothstep(0.35, 0.75, t));
      c = mix(c, temper, 0.2 * smoothstep(0.15, 0.4, t));
      s.mask = sat(0.4 + n1(p, 11.0) * 0.16 + n2(p, 31.0) * 0.14 + m.y * 0.25 + cav * 0.3);
      s.col = mix(c, ${C('#1c1a19')}, m.x * 0.3) * (1.0 - 0.4 * cav);
      s.metal = mix(0.95, 0.6, m.x);
      s.rough = clamp(mix(0.36 + 0.13 * n1(p, 5.0), 0.62, m.x), 0.2, 0.9);
      s.wear = sat(0.35 + edge * 0.5 + n1(p, 6.0) * 0.25);
      s.keep = m.x * 0.2;
    }`,
  },

  moltenSlag: {
    // Plates of clinker with sharp broken edges. The mask is a ramp towards the middle of each crack, so the runtime can
    // open or close the hot core by moving one threshold.
    size: 2, res: 2048, depth: 0.045,
    height: /* glsl */`vec4 height(vec2 p) {
      vec2 q = warp(warp(p, 3.0, 0.03), 13.0, 0.006) + 0.0025 * vec2(n1(p, 21.0), n2(p, 21.0));
      vec4 a = wo(q, 2.0), b = wo(q + 0.31, 5.0);
      float d = min(a.y, 0.16 + b.y * 0.7 + 0.5 * sat(-n2(p, 2.0)));
      float plate = smoothstep(0.02, 0.085, d);
      float clinker = (rdg(p, 5.0) - 0.45) * 0.34 + (rdg(p, 19.0) - 0.45) * 0.2 - smoothstep(0.24, 0.04, wo(p, 3.0).w) * 0.16 + n1(p, 9.0) * 0.12;
      return vec4(0.12 + plate * (0.5 + a.z * 0.2 + clinker), d, a.z, plate);
    }`,
    shade: /* glsl */`${SH} {
      s.col = mix(${C('#050607')}, ${C('#15181a')}, sat(0.25 + n1(p, 11.0) * 0.4 + edge * 0.7 + (h - 0.6) * 0.5));
      s.col = mix(s.col, ${C('#2c3032')}, sat(edge - 0.4) * 0.6);
      s.rough = clamp(0.84 + 0.12 * n2(p, 17.0) - edge * 0.18, 0.6, 0.98);
      s.mask = sat(1.0 - m.x / 0.3);
      s.metal = 0.0;
      s.wear = m.y;
    }`,
  },

  charredWood: {
    // Four boards to the tile, grain along v. The runtime deals them out at random and slides each one.
    size: 1, res: 1024, depth: 0.007, scans: ['dark_wooden_planks'],
    height: /* glsl */`vec4 height(vec2 p) {
      float x = p.x * 4.0, i = floor(x), f = x - i, id = h1(i + 3.0), d = min(f, 1.0 - f) * 0.25;
      d += 0.0016 * n1(p, vec2(4.0, 3.0));
      // Growth rings cut lengthwise: arches in the middle of a board, straight lines at its sides.
      float ring = abs(fract((f - 0.5) * (5.0 + 5.0 * id) + sm(p, vec2(1.0).x) * 1.5 + n1(p, vec2(3.0, 1.0)) * 0.8) - 0.5) * 2.0;
      float fibre = n1(p, vec2(38.0, 1.0)) * 0.5 + n2(p, vec2(71.0, 2.0)) * 0.45;
      // Splits run with the grain, open in the middle and close to nothing. A few are long, most are short.
      float split = 0.0;
      for (int k = 0; k < 2; k++) {
        float n = k == 0 ? 20.0 : 52.0, lx = p.x * n + 0.3 * n1(p, vec2(2.0, 1.0)) + 0.07 * n2(p, vec2(5.0, 9.0)), li = mod(floor(lx), n) + float(k) * 100.0;
        float rows = k == 0 ? 1.0 : 3.0, v = p.y * rows + h1(li), row = mod(floor(v), rows), r = h1(li * 3.0 + row * 11.0);
        float t = (fract(v) - 0.5) / mix(0.12, 0.48, r * r), w = (k == 0 ? 0.0016 : 0.0007) * (0.4 + r) * sat(1.0 - t * t) * step(0.45, h1(li * 7.0 + row));
        split = max(split, smoothstep(w, w * 0.3, abs(fract(lx) - 0.5) / n) * step(1e-5, w));
      }
      float burnt = sat(0.5 + n1(p, vec2(3.0, 1.0)) * 0.6 + n2(p, vec2(13.0, 4.0)) * 0.4);
      // Char breaks across the splits, into long shallow blocks.
      float block = smoothstep(0.0, 0.16, wo(p + 0.004 * vec2(n1(p, 5.0), n2(p, 5.0)), 1.0).y * 0.5 + abs(fract(p.y * 17.0 + n1(p, vec2(19.0, 2.0)) * 1.4) - 0.5) * 0.7);
      float h = 0.62 + (id - 0.5) * 0.12 + (ring - 0.5) * 0.07 + fibre * 0.14 - split * 0.42 - burnt * (0.08 + (1.0 - block) * 0.24);
      return vec4(mix(0.05, h, smoothstep(0.0005, 0.0045, d)), burnt, split, ring);
    }`,
    shade: /* glsl */`${SH} {
      float i = floor(p.x * 4.0), id = h1(i + 13.0);
      vec2 t = vec2(p.y, p.x) + vec2(h1(i * 7.0), h1(i * 5.0));
      vec3 k = scanCol0(t, vec2(0.0));
      g += soften(scanSlope0(t, vec2(0.0)).yx, 1.5) * 0.4;
      float fibre = n1(p, vec2(38.0, 1.0)) * 0.6 + n2(p, vec2(71.0, 2.0)) * 0.5;
      // Weathered to silver on top, brown where the surface has split away.
      vec3 wood = mix(${C('#241f1b')}, ${C('#4d4740')}, sat(0.42 + fibre * 0.55 + (id - 0.5) * 0.5 - m.z * 0.16)) * toned(k, 0.45, 0.2);
      s.col = wood * (1.0 - 0.65 * cav) * (1.0 - 0.7 * m.y);
      s.rough = clamp(0.82 + fibre * 0.12 + 0.05 * n2(p, 17.0), 0.55, 0.98);
      s.wear = sat(edge * 0.45 + 0.08);
      s.mask = m.x;
    }`,
  },

  rope: {
    // Metres around the rope in u and along it in v. Three strands to a turn, each of many yarns laid the other way.
    size: 0.24, res: 512, depth: 0.011, scans: ['denmin_fabric_02'],
    height: /* glsl */`vec4 height(vec2 p) {
      // Strands swell and wander, so no two crowns are ruled alike.
      float a = (p.x + p.y) * 6.0 + 0.16 * n1(p, 2.0) + 0.05 * n2(p, 5.0), i = floor(a), s = abs(a - i - 0.5) * 2.0;
      float fat = 0.94 + 0.12 * h1(mod(i, 6.0) + 2.0) + 0.1 * n1(p, 5.0), strand = sqrt(max(0.0, 1.0 - s * s)) * fat;
      float y = p.x * 33.0 - p.y * 17.0 + 0.35 * n2(p, 4.0) + (a - i) * 1.4, yarn = abs(fract(y) - 0.5) * 2.0, yid = h1(mod(floor(y), 50.0) + i * 3.0);
      // Broken fibres stand off the lay in every direction.
      float fuzz = max(scratch(p, 13.0, 3.0, 0.7, 0.9, 0.035), scratch(p, 17.0, 29.0, 0.6, 2.4, 0.04));
      float tw = n1(p, vec2(23.0, 9.0)) * 0.08 + n2(p, vec2(41.0, 21.0)) * 0.07;
      return vec4(0.08 + strand * 0.6 + (1.0 - yarn * yarn) * 0.15 * strand + tw + fuzz * 0.12, strand, yid, fuzz);
    }`,
    shade: /* glsl */`${SH} {
      g += scanSlope0(p * 2.0, vec2(0.0)) * 0.35;
      vec3 c = mix(${C('#3a3226')}, ${C('#85775b')}, sat(0.12 + m.y * 0.6 + n1(p, 7.0) * 0.25 + n2(p, vec2(41.0, 21.0)) * 0.35));
      // Tar and dirt soak in along some stretches.
      float grime = 0.35 + 0.4 * n2(p, 5.0);
      c = mix(c * (1.0 - 0.55 * grime), ${C('#9c8f72')}, m.z * 0.35);
      s.col = c * toned(scanCol0(p * 2.0, vec2(0.0)), 0.4, 0.0) * (0.16 + 0.84 * sat(m.x)) * (1.0 - 0.45 * cav);
      s.rough = clamp(0.92 - grime * 0.16 + 0.08 * n1(p, 5.0), 0.62, 1.0);
      s.ao = 0.25 + 0.75 * sat(m.x);
    }`,
  },

  water: {
    // Only the wave slopes are used; foam comes from its own detail map at runtime.
    size: 3, res: 1024, depth: 0.05,
    height: /* glsl */`vec4 height(vec2 p) {
      vec2 q = warp(p, 2.0, 0.03);
      return vec4(0.5 + (rdg(q, 1.0) - 0.5) * 0.5 + n1(q, 2.0) * 0.18 + n2(p, 4.0) * 0.08 + n1(p, 9.0) * 0.03, 0.0, 0.0, 0.0);
    }`,
    shade: /* glsl */`${SH} { s.col = vec3(1.0); s.rough = 0.05; s.ao = 1.0; }`,
  },
};

/** Fired shell: glaze pooling, two scales of crackle, and wide repaired breaks whose seams carry heat (mask). */
function ceramic(lo, hi, pool, line) {
  return {
    height: /* glsl */`vec4 height(vec2 p) {
      // Broad shards with broken outlines. Some borders never opened, so seams wander instead of forming a net.
      vec3 w = worley(p + 0.03 * vec2(sm(p, 1.0), sm(p + 0.5, 1.0)) + 0.012 * vec2(n1(p, 3.0), n2(p, 3.0)), 5.0, 4.0);
      float gate = smoothstep(-0.35, -0.1, sm(p + 0.2, 1.0));
      float br = w.y * SIZE / 5.0 * 0.5 + (1.0 - gate) * 0.03; // metres from a break
      float wide = 0.45 + 1.1 * sat(0.5 + n2(p, 7.0) * 1.3);
      float seam = 1.0 - smoothstep(0.0, 0.0062 * wide, br), lip = smoothstep(0.022, 0.0062 * wide, br) * (1.0 - seam);
      float c1 = 1.0 - smoothstep(0.0, 0.045, wo(warp(p, 7.0, 0.006), 2.0).y);
      float c2 = 1.0 - smoothstep(0.0, 0.07, wo(warp(p, 9.0, 0.004), 5.0).y);
      float stress = (1.0 - smoothstep(0.008, 0.052, br)) * smoothstep(-0.18, 0.16, n2(p, 4.0));
      float crk = max(c1, c2 * (0.5 + stress * 0.5) * smoothstep(-0.2, 0.25, n2(p, 2.0) + stress));
      crk = max(crk, stress * (1.0 - smoothstep(0.012, 0.13, wo(warp(p, 10.0, 0.003), 3.0).y)));
      return vec4(0.6 + sm(p, 2.0) * 0.12 + n1(p, 3.0) * 0.06 + lip * 0.2 - seam * 0.75 - crk * 0.075, crk, br * 20.0, seam);
    }`,
    shade: /* glsl */`${SH} {
      float thick = sat(0.5 + n1(p, 2.0) * 0.6 - (h - 0.6) * 1.2);
      vec3 c = mix(${C(hi)}, ${C(lo)}, thick);
      c = mix(c, ${C(pool)}, sat(cav * 0.8 + sat(n2(p, 3.0) - 0.1) * 0.7) * 0.6);
      float speck = smoothstep(0.13, 0.07, wo(p, 4.0).x) * step(0.86, wo(p, 4.0).z);
      c = mix(c, ${C('#4b3a28')}, speck * 0.65);
      c = mix(c, ${C(line)}, m.x * 0.62);
      // Scorch where the break has breathed heat.
      float near = exp(-m.y * 3.4);
      c = mix(c, ${C('#5b4433')}, near * 0.35 * sat(0.5 + n1(p, 6.0)));
      c = mix(c, ${C(pool)}, smoothstep(0.62, 0.2, m.y) * (1.0 - m.z) * 0.45); // glaze pooled against the break
      s.col = mix(mix(c, ${C('#77634f')}, sat(m.z * 2.2) * 0.75), ${C('#0e0906')}, smoothstep(0.78, 1.0, m.z)); // bare clay on the slope, dark only at the bottom
      s.ao *= 1.0 - 0.6 * m.z;
      s.rough = clamp(0.24 + 0.1 * n2(p, 5.0) + m.x * 0.1 + near * 0.18 + m.z * 0.35, 0.1, 0.9);
      s.metal = 0.0;
      s.wear = sat(n1(p, 5.0) * 0.4 + n2(p, 13.0) * 0.25 + 0.2);
      s.mask = max(m.z, near * 0.55);
      s.keep = max(m.z, m.x * 0.4);
    }`,
  };
}

function leather(lo, hi, rough) {
  return {
    height: /* glsl */`vec4 height(vec2 p) {
      float fold = smoothstep(0.1, 0.6, rdg(p, 1.0)) * sat(0.4 + sm(p, 1.0));
      float scuff = smoothstep(0.1, 0.4, n2(p, 3.0) + 0.3 * n1(p, 11.0));
      return vec4(0.6 + sm(p, 1.0) * 0.2 - fold * 0.12, scuff, fold, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec3 k = scanCol0(p, vec2(0.0)), a = scanArm0(p, vec2(0.0));
      g += scanSlope0(p, vec2(0.0)) * 0.9;
      vec3 c = mix(${C(lo)}, ${C(hi)}, sat(0.45 + n1(p, 2.0) * 0.5 + m.x * 0.1)) * toned(k, 0.6, 0.2);
      s.col = c * (1.0 - 0.2 * m.y - 0.3 * cav);
      s.ao *= a.r;
      s.rough = clamp(${rough.toFixed(2)} + a.g * 0.8 + m.x * 0.16 - 0.1 * sat(n1(p, 1.0)), 0.32, 0.95);
      s.wear = sat(0.3 + m.x * 0.15);
    }`,
  };
}
