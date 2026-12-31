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

export const RECIPES = {
  basaltBlock: {
    size: 4.8, res: 2048, depth: 0.06, scans: ['dark_rock', 'concrete_debris'],
    height: /* glsl */`vec4 height(vec2 p) {
      vec2 q = p + 0.0011 * vec2(n1(p, 9.0), n2(p, 9.0));
      vec4 b = blocks(q, 8.0, 4.0, 0.42, 0.02, 3.0);
      // Chips bite into the arrises, bigger at some corners.
      float chip = sat(n1(p, 3.0) * 1.5 + 0.15) * 0.034 * sat(1.1 - wo(p, 3.0).x * 1.4) + 0.006 * sat(n2(p, 11.0) + 0.3);
      float d = b.x - chip, face = smoothstep(0.004, 0.022, d);
      // Pick-dressed face: broken diagonal tool strokes on some blocks.
      vec2 tq = p + 0.004 * vec2(sm(p, 7.0), sm(p, 6.0));
      float lean = floor(h1(b.y * 13.0) * 4.0) * 24.0 - 36.0;
      float tool = abs(fract(tq.x * lean + tq.y * 96.0) - 0.5) * 2.0;
      tool *= sat(n2(p, 5.0) + 0.45) * step(0.45, b.y);
      float rock = n1(p, 2.0) * 0.16 + (rdg(p, 3.0) - 0.5) * 0.2 + n2(p, 9.0) * 0.06;
      float crack = fissure(p, 1.0, 0.02) * step(0.7, h1(floor(b.y * 97.0))) * face;
      float pit = smoothstep(0.24, 0.05, wo(p, 5.0).w) * 0.07;
      float tilt = (b.z - 0.5) * (h1(b.y * 31.0) - 0.5) * 0.1 + (b.w - 0.5) * (h1(b.y * 57.0) - 0.5) * 0.1;
      float hf = 0.66 + (b.y - 0.5) * 0.2 + rock * 0.55 - tool * 0.04 - pit - crack * 0.25 + tilt;
      float mort = 0.4 + n1(p, 13.0) * 0.07 + n2(p, 3.0) * 0.12;
      return vec4(mix(mort, hf, face), b.y, face, sat(chip * 26.0) * smoothstep(0.075, 0.012, b.x));
    }`,
    shade: /* glsl */`${SH} {
      float id = blocks(p + 0.0011 * vec2(n1(p, 9.0), n2(p, 9.0)), 8.0, 4.0, 0.42, 0.02, 3.0).y, face = m.y, chip = m.z * face;
      // Every block shows a different piece of the rock scan, so no two faces match.
      vec2 off = vec2(h1(id * 71.0), h1(id * 37.0));
      vec3 rk = scanCol0(p * 2.0, off), ar = scanArm0(p * 2.0, off), mk = scanCol1(p * 3.0, vec2(0.0));
      g += scanSlope0(p * 2.0, off) * 0.85 * face + scanSlope1(p * 3.0, vec2(0.0)) * 0.5 * (1.0 - face);
      vec3 stone = mix(${C('#33393b')}, ${C('#5b6365')}, sat(0.42 + n1(p, 4.0) * 0.5 + (h - 0.6) * 0.8));
      stone = mix(stone, ${C('#4d4a45')}, sat(n2(p, 3.0) * 0.9) * 0.55) * toned(rk, 0.6, 0.3);
      stone = mix(stone, ${C('#79807e')} * toned(rk, 0.35, 0.2), chip * 0.5 + edge * 0.35);
      vec3 mortar = mix(${C('#5c5850')}, ${C('#7d7a70')}, sat(0.5 + n1(p, 15.0))) * 0.75 * toned(mk, 0.9, 0.3);
      s.col = mix(mortar, stone, face);
      // Salt weeps out of the joints and runs down the face below.
      float run = sat(n1(p, vec2(17.0, 1.0)) * 1.1 + n2(p, vec2(41.0, 2.0)) * 0.5 - 0.12);
      float salt = sat(run * sat(n1(p, 2.0) * 1.5 + 0.35) + (1.0 - face) * sat(n2(p, 4.0) * 1.4) * 0.8);
      salt *= 0.55 + 0.6 * sat(n1(p, 27.0) + 0.5);
      s.col = mix(s.col, ${C('#b3b2a6')}, salt * 0.5);
      float grime = sat(cav * mix(0.45, 1.0, face) + sat(n1(p, vec2(9.0, 1.0)) - 0.25) * 0.8);
      s.col *= 1.0 - 0.55 * grime;
      s.ao *= mix(1.0, ar.r, 0.8 * face);
      s.rough = clamp(0.74 + 0.1 * n1(p, 13.0) + ar.g * 0.8 - edge * 0.16 + chip * 0.1 + salt * 0.12 - 0.16 * sat(n2(p, 5.0)), 0.4, 0.97);
      s.wear = edge * 0.55 + chip * 0.35;
      s.mask = sat(1.0 - h);
      s.metal = id;
      s.keep = salt * 0.7;
    }`,
  },

  basaltFloor: {
    size: 4, res: 2048, depth: 0.035, scans: ['monastery_stone_floor', 'dark_rock'],
    height: /* glsl */`vec4 height(vec2 p) {
      vec4 b = blocks(p + 0.0012 * vec2(n1(p, 8.0), n2(p, 8.0)), 5.0, 4.0, 0.36, 0.035, 11.0);
      float chip = sat(n1(p, 4.0) * 1.4) * 0.035 * sat(1.15 - wo(p, 3.0).x * 1.5) + 0.005 * sat(n2(p, 12.0) + 0.3);
      float d = b.x - chip, face = smoothstep(0.003, 0.026, d);
      float broke = step(0.55, h1(floor(b.y * 131.0)));
      float crack = fissure(p, 1.0, 0.02) * broke * face;
      vec2 c = vec2(b.z, b.w) - 0.5;
      float dish = -(0.25 - dot(c, c)) * 0.26 * sat(0.6 + n1(p, 1.0));
      float hf = 0.74 + (b.y - 0.5) * 0.16 + dish + n1(p, 3.0) * 0.07 + (rdg(p, 5.0) - 0.5) * 0.08
        + n2(p, 13.0) * 0.03 - smoothstep(0.22, 0.05, wo(p, 5.0).w) * 0.08 - crack * 0.3;
      float gap = 0.36 + n1(p, 11.0) * 0.1;
      return vec4(mix(gap, hf, face), b.y, face, max(crack, sat(chip * 24.0) * smoothstep(0.07, 0.01, b.x)));
    }`,
    shade: /* glsl */`${SH} {
      float face = m.y;
      float id = blocks(p + 0.0012 * vec2(n1(p, 8.0), n2(p, 8.0)), 5.0, 4.0, 0.36, 0.035, 11.0).y;
      vec2 off = vec2(h1(id * 53.0), h1(id * 29.0));
      vec3 rk = scanCol1(p * 2.0, off), ar = scanArm1(p * 2.0, off), fl = scanCol0(p * 2.0, vec2(0.0));
      g += scanSlope1(p * 2.0, off) * 0.6 * face + scanSlope0(p * 2.0, vec2(0.0)) * mix(0.55, 0.12, face);
      vec3 stone = mix(${C('#2f3537')}, ${C('#565e60')}, sat(0.45 + n1(p, 3.0) * 0.6));
      stone = mix(stone, ${C('#4b4741')}, sat(n2(p, 2.0)) * 0.6) * toned(rk, 0.55, 0.3) * toned(fl, 0.3, 0.3);
      stone = mix(stone, ${C('#737a79')}, edge * 0.4 + m.z * 0.18 * face);
      vec3 silt = mix(${C('#2b2a26')}, ${C('#4a463d')}, sat(0.5 + n1(p, 17.0))) * toned(fl, 0.8, 0.4);
      s.col = mix(silt, stone, face) * (1.0 - 0.6 * cav);
      s.ao *= mix(1.0, ar.r, 0.7 * face);
      float traffic = sat(0.5 + n1(p, 2.0) * 0.9) * face;
      s.rough = clamp(0.8 - traffic * 0.26 + 0.1 * n1(p, 15.0) + ar.g * 0.7 - edge * 0.12, 0.34, 0.97);
      s.wear = edge * 0.5;
      s.mask = sat(0.5 - n2(p, 1.0) * 0.9 + (0.68 - h) * 1.1);
      s.metal = id;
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
      vec3 c = mix(${C('#5a5f5d')}, ${C('#858782')}, sat(0.5 + n1(p, 3.0) * 0.5 + (h - 0.65) * 0.5));
      c = mix(c, ${C('#766f63')}, sat(n2(p, 2.0) + 0.1) * 0.5) * toned(cw, 0.55, 0.25);
      c = mix(c, ${C('#5e5d58')} * toned(db, 1.1, 0.4), m.x * 0.8);
      float stain = sat(n1(p, vec2(11.0, 1.0)) * 0.9 + n2(p, vec2(37.0, 2.0)) * 0.5);
      c *= 1.0 - 0.5 * stain;
      // Rust weeping from the tie holes.
      vec2 u = p * vec2(4.0, 2.0) + vec2(0.5, 0.28), t = fract(u) - 0.5;
      float weep = smoothstep(0.05, 0.0, abs(t.x + 0.012 * n1(p, 9.0))) * smoothstep(-0.42, 0.0, t.y) * step(t.y, 0.01)
        * step(0.45, h2(mod(floor(u), vec2(4.0, 2.0)) + 3.0));
      c = mix(c, ${C('#6d4023')}, weep * 0.6);
      float moss = sat(n2(p, 1.0) * 1.3 - 0.1) * sat(cav * 2.0 + 0.25);
      c = mix(c, ${C('#3d463a')}, moss * 0.5);
      s.col = c * (1.0 - 0.55 * cav) * (1.0 - 0.45 * m.y);
      s.ao *= ar.r;
      s.rough = clamp(0.78 + 0.1 * n1(p, 11.0) + ar.g * 0.6 - stain * 0.2 + m.x * 0.12, 0.42, 0.97);
      s.wear = edge * 0.4;
      s.mask = sat(0.5 - n1(p, 1.0) * 0.8 + (0.6 - h) * 0.6);
      s.keep = weep;
    }`,
  },

  rubble: {
    size: 2.4, res: 1024, depth: 0.03, scans: ['dark_rock', 'concrete_debris'],
    height: /* glsl */`vec4 height(vec2 p) {
      vec4 w = wo(warp(p, 4.0, 0.02), 1.0);
      float grit = 0.5 - wo(p, 4.0).w;
      return vec4(0.5 + n1(p, 2.0) * 0.25 + (rdg(p, 3.0) - 0.45) * 0.3 + grit * 0.1, w.z, grit, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      float t = smoothstep(-0.1, 0.25, n2(p, 2.0));
      vec3 a = scanCol0(p, vec2(0.0)), b = scanCol1(p, vec2(0.0)), ar = scanArm0(p, vec2(0.0));
      g += scanSlope0(p, vec2(0.0)) * mix(1.0, 0.3, t) + scanSlope1(p, vec2(0.0)) * 0.7 * t;
      vec3 c = mix(${C('#3c4244')} * toned(a, 0.7, 0.3), ${C('#625f58')} * toned(b, 0.9, 0.4), t * 0.75);
      s.col = mix(c, ${C('#87897f')}, edge * 0.3) * (1.0 - 0.55 * cav);
      s.ao *= mix(ar.r, 1.0, t * 0.5);
      s.rough = clamp(0.84 + ar.g * 0.6 + 0.08 * n1(p, 9.0), 0.5, 0.98);
      s.wear = edge * 0.5; s.mask = sat(0.7 - h);
    }`,
  },

  blackIron: {
    size: 2.2, res: 2048, depth: 0.004, scans: ['rust_coarse_01', 'rusty_metal_02'],
    height: /* glsl */`vec4 height(vec2 p) {
      float peel = n1(p, 21.0) * 0.12 + n2(p, 47.0) * 0.08 + n1(p, 5.0) * 0.1;
      vec4 w = wo(p, 4.0); float pit = smoothstep(0.2, 0.04, wo(p, 5.0).w);
      float big = smoothstep(0.24, 0.06, w.x) * step(0.78, w.z);
      float bloom = smoothstep(0.12, 0.46, n1(p, 3.0) + 0.35 * n2(p, 13.0) + pit * 0.2);
      return vec4(0.6 + peel - pit * 0.22 - big * 0.32 + (rdg(p, 17.0) - 0.4) * 0.3 * bloom, bloom, max(pit, big), 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec3 rc = scanCol0(p, vec2(0.0)), ra = scanArm0(p, vec2(0.0)), mc = scanCol1(p * 2.0, vec2(0.0));
      float bloom = sat(m.x * (0.6 + 0.7 * sat(n2(p, 23.0) + 0.4)) + m.y * 0.3 + (lum(rc) - 1.0) * 0.35 * m.x);
      g += scanSlope0(p, vec2(0.0)) * bloom * 0.9 + scanSlope1(p * 2.0, vec2(0.0)) * 0.25 * (1.0 - bloom);
      vec3 iron = mix(${C('#2b2d2e')}, ${C('#4b4e4f')}, sat(0.45 + n1(p, 15.0) * 0.5 + edge * 0.6)) * toned(mc, 0.22, 0.12);
      vec3 rust = mix(${C('#3c2015')}, ${C('#8a4a22')}, sat(0.4 + n2(p, 17.0) * 0.6 + (h - 0.6))) * toned(rc, 0.9, 0.5);
      s.col = mix(iron, rust, bloom * 0.85) * (1.0 - 0.45 * cav);
      s.metal = mix(0.86, 0.1, bloom);
      s.ao *= mix(1.0, ra.r, bloom);
      s.rough = clamp(mix(0.5 + 0.14 * n1(p, 11.0) - edge * 0.1 + (lum(mc) - 1.0) * -0.08, 0.86 + ra.g * 0.5, bloom), 0.28, 0.97);
      s.wear = sat(0.35 + edge * 0.6 + n1(p, 9.0) * 0.25) * (1.0 - bloom * 0.6);
      s.keep = bloom;
    }`,
  },

  rivetPlate: {
    size: 2.4, res: 2048, depth: 0.012, scans: ['metal_plate_02', 'rust_coarse_01'],
    height: /* glsl */`
    // Two courses of overlapping plate, 1.2 m high, with staggered vertical laps.
    vec4 plate(vec2 p) {
      float y = p.y * 2.0, r = floor(y), x = p.x * 2.0 + r * 0.5;
      return vec4(fract(x) * 1.2, fract(y) * 1.2, mod(floor(x), 2.0), mod(r, 2.0));
    }
    float rivet(vec2 q, float r) { float d = length(q); return sqrt(max(0.0, 1.0 - d * d / (r * r))) * 0.62 + smoothstep(r * 1.3, r, d) * 0.08; }
    vec4 height(vec2 p) {
      vec4 t = plate(p); float id = h2(t.zw + 2.0);
      float lap = max(smoothstep(0.004, 0.0, t.x - 0.075), smoothstep(0.004, 0.0, t.y - 0.075));
      float base = 0.32 + (id - 0.5) * 0.05 + lap * 0.17;
      float dent = n1(p, 1.0) * 0.1 + sm(p, 1.0) * 0.07 - smoothstep(0.28, 0.0, wo(p, 1.0).x) * step(0.8, wo(p, 1.0).z) * 0.16;
      vec2 a = vec2(t.x - 0.038, mod(t.y + 0.05, 0.1) - 0.05), b = vec2(mod(t.x + 0.05, 0.1) - 0.05, t.y - 0.038);
      float rv = max(rivet(a, 0.0145), rivet(b, 0.0145));
      float corrode = smoothstep(0.05, 0.45, n1(p, 3.0) + 0.4 * n2(p, 11.0));
      float skin = n2(p, 17.0) * 0.02 + (rdg(p, 11.0) - 0.45) * 0.05 * corrode;
      float gap = smoothstep(0.0035, 0.0, min(abs(t.x - 0.0775), abs(t.y - 0.0775))) * 0.1;
      return vec4(base + dent + rv * 0.5 + skin - gap, lap, sat(rv * 3.0), corrode);
    }`,
    shade: /* glsl */`${SH} {
      vec3 pc = scanCol0(p, vec2(0.0)), pa = scanArm0(p, vec2(0.0)), rc = scanCol1(p, vec2(0.3));
      // Streaks fall from the horizontal rivet rows and laps.
      float below = 1.2 - fract(p.y * 2.0) * 1.2;
      float col = abs(mod(fract(p.x * 2.0 + floor(p.y * 2.0) * 0.5) * 1.2 + 0.05, 0.1) - 0.05 + 0.006 * n1(p, 7.0));
      float streak = smoothstep(0.02, 0.0, col) * exp(-below * 3.2) * sat(0.6 + n1(p, vec2(23.0, 1.0)) * 1.5);
      streak = sat(streak + sat(n1(p, vec2(19.0, 1.0)) - 0.12) * 1.1 * exp(-below * 1.6));
      float flake = smoothstep(1.12, 1.55, lum(pc)); // scraped patches in the scan
      float rusty = sat(m.z * 0.55 * sat(0.5 + n2(p, 9.0)) + cav * 0.9 + streak * 0.75 + flake * 0.35 * sat(n1(p, 2.0) + 0.3));
      g += scanSlope0(p, vec2(0.0)) * 0.8 + scanSlope1(p, vec2(0.3)) * 0.6 * rusty;
      vec3 paint = mix(${C('#2c3436')}, ${C('#465154')}, sat(0.5 + n1(p, 4.0) * 0.5)) * toned(pc, 0.7, 0.15);
      vec3 rust = mix(${C('#35190f')}, ${C('#87461f')}, sat(0.45 + n2(p, 13.0) * 0.6)) * toned(rc, 0.8, 0.5);
      s.col = mix(paint, rust, rusty * 0.85) * (1.0 - 0.35 * cav);
      s.metal = mix(0.7, 0.08, rusty);
      s.rough = clamp(mix(0.46 + 0.13 * n1(p, 6.0) + pa.g * 0.5, 0.86, rusty) - m.y * 0.06, 0.25, 0.96);
      s.wear = sat(edge * 0.75 + m.y * 0.3 + 0.18 + flake * 0.2 + n1(p, 8.0) * 0.25) * (1.0 - 0.5 * rusty);
      s.keep = rusty;
    }`,
  },

  verdigrisCopper: {
    size: 1.6, res: 2048, depth: 0.007, scans: ['green_metal_rust', 'rust_coarse_01'],
    height: /* glsl */`vec4 height(vec2 p) {
      vec2 q = p + 0.0015 * vec2(sm(p, 3.0), sm(p, 4.0));
      float y = fract(q.y * 2.0) * 0.8, seam = abs(y - 0.4);
      float roll = sqrt(max(0.0, 1.0 - seam * seam / 0.000196)) * 0.4 + smoothstep(0.03, 0.0, seam) * 0.06;
      float crease = smoothstep(0.004, 0.0, abs(seam - 0.0155)) * 0.12;
      // Planished by hand: shallow overlapping hammer facets.
      vec4 w = wo(warp(p, 3.0, 0.01), 2.0);
      float ham = w.x * w.x * 0.17;
      float crust = smoothstep(-0.12, 0.38, n1(p, 4.0) + 0.4 * n2(p, 13.0) - seam * 0.5 + 0.1);
      float grit = (0.45 - wo(p, 4.0).w) * 0.11 + n2(p, 19.0) * 0.04;
      return vec4(0.42 + roll - crease + ham + n1(p, 2.0) * 0.07 + crust * (0.07 + grit), crust, seam, y);
    }`,
    shade: /* glsl */`${SH} {
      vec3 gc = scanCol0(p * 2.0, vec2(0.0)), rc = scanCol1(p, vec2(0.0)), ra = scanArm1(p, vec2(0.0));
      float drop = mod(0.4 - m.z + 0.8, 0.8); // metres below the seam above
      float run = sat(n1(p, vec2(13.0, 1.0)) * 1.2 + n2(p, vec2(37.0, 1.0)) * 0.6 + 0.42 - drop * 0.75);
      float pat = sat(m.x * 0.75 + run * 0.75 + cav * 0.8 - edge * 0.5 - 0.1);
      pat = smoothstep(0.18, 0.72, pat + 0.1 * n2(p, 15.0) + (lum(rc) - 1.0) * 0.22);
      g += scanSlope0(p * 2.0, vec2(0.0)) * 0.6 * (1.0 - pat) + scanSlope1(p, vec2(0.0)) * 0.7 * pat;
      vec3 cop = mix(${C('#5a3222')}, ${C('#a8663f')}, sat(0.45 + n1(p, 6.0) * 0.6 + edge * 0.6)) * toned(gc, 0.5, 0.2);
      vec3 green = mix(${C('#2f5e55')}, ${C('#7fb3a2')}, sat(0.42 + n2(p, 7.0) * 0.6 + run * 0.25 - cav * 0.3)) * toned(rc, 0.55, 0.1);
      green = mix(green, ${C('#a9c8b8')}, sat(n1(p, vec2(29.0, 1.0)) - 0.15) * run * 0.7);
      vec3 brown = ${C('#38281f')};
      s.col = mix(mix(cop, brown, sat(pat * 2.0) * 0.6), green, smoothstep(0.35, 0.8, pat)) * (1.0 - 0.45 * cav);
      s.metal = mix(0.95, 0.04, smoothstep(0.25, 0.7, pat));
      s.ao *= mix(1.0, ra.r, pat);
      s.rough = clamp(mix(0.36 + 0.14 * n1(p, 9.0), 0.82 + ra.g * 0.5, pat), 0.22, 0.96);
      s.wear = sat(edge * 0.8 + 0.12 + n1(p, 7.0) * 0.2) * (1.0 - pat * 0.35);
      s.keep = pat * 0.5;
    }`,
  },

  brass: {
    size: 0.8, res: 1024, depth: 0.0011,
    height: /* glsl */`vec4 height(vec2 p) {
      float brush = n1(p, vec2(2.0, 47.0)) * 0.12 + n2(p, vec2(3.0, 90.0)) * 0.08;
      float ding = smoothstep(0.16, 0.0, wo(p, 2.0).x) * step(0.7, wo(p, 2.0).z);
      float scr = 1.0 - smoothstep(0.0, 0.035, abs(n1(p + 0.2, vec2(3.0, 9.0))));
      float tarn = smoothstep(0.12, 0.62, n2(p, 2.0) + 0.35 * n1(p, 9.0));
      return vec4(0.6 + brush + n1(p, 3.0) * 0.16 - ding * 0.3 - scr * 0.07 + tarn * n2(p, 21.0) * 0.12, tarn, ding, scr);
    }`,
    shade: /* glsl */`${SH} {
      float tarn = sat(m.x * 0.8 + cav * 0.8 - edge * 0.4 + m.y * 0.4);
      vec3 b = mix(${C('#8d6530')}, ${C('#c79d55')}, sat(0.5 + n1(p, 5.0) * 0.5));
      vec3 t = mix(${C('#33261a')}, ${C('#5e4a2a')}, sat(0.5 + n2(p, 8.0)));
      s.col = mix(b, t, tarn * 0.75);
      s.col = mix(s.col, ${C('#4d7f70')}, sat(cav * 1.4 + m.y * 0.5 - 0.35) * 0.4);
      s.metal = mix(1.0, 0.72, tarn);
      s.rough = clamp(mix(0.27 + 0.1 * n1(p, 8.0), 0.58, tarn) + m.z * 0.08, 0.16, 0.8);
      s.wear = sat(0.42 + edge * 0.4 + n1(p, 4.0) * 0.3);
      s.keep = tarn * 0.4;
    }`,
  },

  gantryGrate: {
    size: 0.4, res: 1024, depth: 0.02,
    height: /* glsl */`vec4 height(vec2 p) {
      // Serrated bearing bars every 40 mm, twisted cross rods every 100 mm.
      float x = abs(fract(p.x * 10.0) - 0.5) * 0.04, y = abs(fract(p.y * 4.0) - 0.5) * 0.1;
      float bar = smoothstep(0.0048, 0.0041, x), rod = smoothstep(0.0056, 0.0048, y);
      float serr = abs(fract(p.y * 32.0) - 0.5) * 0.18, tw = sin((p.x * 20.0 + y * 90.0) * 6.2832) * 0.05;
      float hb = 0.86 - serr - x * x * 3600.0, hr = 0.55 + tw + sqrt(max(0.0, 1.0 - y * y / 0.000031)) * 0.2;
      float weld = smoothstep(0.011, 0.004, length(vec2(x, y))) * 0.1;
      float on = max(bar, rod);
      return vec4(max(max(bar * hb, rod * hr) + weld * on, 0.05) + n1(p, 5.0) * 0.03 * on, on, bar, weld * 8.0);
    }`,
    shade: /* glsl */`${SH} {
      float rust = smoothstep(0.0, 0.5, n1(p, 3.0) + 0.3 * n2(p, 9.0) + m.z * 0.3 - (h - 0.7) * 1.4);
      vec3 iron = mix(${C('#33383a')}, ${C('#5f6566')}, sat(0.5 + n1(p, 7.0) * 0.5));
      s.col = mix(iron, mix(${C('#3a1f13')}, ${C('#80451f')}, sat(0.5 + n2(p, 7.0))), rust * 0.8);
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
      vec3 rust = mix(${C('#3c2015')}, ${C('#84451f')}, sat(0.45 + n2(p, 9.0) * 0.8)) * toned(r, 0.8, 0.5);
      s.col = mix(zinc, rust, m.x * 0.85);
      s.ao *= a.r;
      s.metal = mix(0.75, 0.08, m.x);
      s.rough = clamp(mix(0.5 + 0.1 * n1(p, 6.0), 0.86, m.x) + a.g * 0.6, 0.28, 0.97);
      s.wear = sat(0.3 + n1(p, 7.0) * 0.3) * (1.0 - m.x * 0.6);
      s.keep = m.x;
    }`,
  },

  paintedSteel: {
    size: 2.2, res: 2048, depth: 0.0035, scans: ['rusty_painted_metal', 'blue_metal_plate'],
    height: /* glsl */`vec4 height(vec2 p) {
      float f = n1(p, 4.0) * 0.55 + n2(p, 13.0) * 0.4 + n1(p, 33.0) * 0.22;
      float chip = smoothstep(0.34, 0.37, f);
      float blister = smoothstep(0.2, 0.34, f) * (1.0 - chip);
      float sag = n1(p, vec2(9.0, 3.0)) * 0.05;
      float scr = 1.0 - smoothstep(0.0, 0.016, abs(n2(p + 0.1, vec2(3.0, 7.0)) + 0.03));
      float steel = 0.36 + n2(p, 19.0) * 0.07 + (rdg(p, 13.0) - 0.45) * 0.12;
      float paint = 0.6 + sag + n1(p, 27.0) * 0.022 + blister * 0.13 - scr * 0.06;
      return vec4(mix(paint, steel, chip), chip, blister, scr);
    }`,
    shade: /* glsl */`${SH} {
      // Paint stays near white: the runtime tint is the paint colour.
      vec3 rp = scanCol0(p, vec2(0.0)), ra = scanArm0(p, vec2(0.0)), bp = scanCol1(p, vec2(0.0));
      float bareScan = smoothstep(0.62, 0.38, lum(rp)); // dark flaked strips in the scan
      float bare = max(m.x, bareScan);
      g += scanSlope0(p, vec2(0.0)) * 0.8 + scanSlope1(p, vec2(0.0)) * 0.3;
      float chalk = sat(0.5 + n1(p, 3.0) * 0.7);
      vec3 paint = vec3(0.6 + 0.2 * chalk) * vec3(lum(toned(bp, 0.45, 0.0))) * mix(1.0, min(lum(rp), 1.25), 0.5);
      float run = sat(n1(p, vec2(19.0, 1.0)) * 1.1 + n2(p, vec2(59.0, 3.0)) * 0.4 - 0.05);
      paint *= 1.0 - run * 0.4 - cav * 0.4;
      vec3 rust = mix(${C('#2c1710')}, ${C('#7d421f')}, sat(0.45 + n2(p, 15.0) * 0.9));
      vec3 steel = mix(rust, ${C('#6c6f6e')}, sat(edge + n1(p, 9.0) * 0.7) * 0.5) * mix(1.0, sat(lum(rp) * 2.0) + 0.3, bareScan);
      float halo = sat(m.y * 0.55 + run * m.y);
      s.col = mix(mix(paint, rust, halo), steel, bare);
      s.metal = bare * 0.4;
      s.ao *= ra.r;
      s.rough = clamp(mix(0.44 + 0.2 * chalk + 0.08 * n2(p, 7.0), 0.82, max(bare, halo)) + ra.g * 0.4, 0.25, 0.96);
      s.wear = sat(0.3 + m.y * 0.35 + m.z * 0.3 + n1(p, 9.0) * 0.3) * (1.0 - bare);
      s.keep = max(bare, halo);
    }`,
  },

  suitPlate: {
    size: 0.6, res: 1024, depth: 0.0011, scans: ['rusty_metal_02'],
    height: /* glsl */`vec4 height(vec2 p) {
      float peel = n2(p, 25.0) * 0.1 + n1(p, 11.0) * 0.08;
      float s1 = 1.0 - smoothstep(0.0, 0.016, abs(n1(p, vec2(3.0, 5.0)) + 0.06));
      float s2 = 1.0 - smoothstep(0.0, 0.014, abs(n2(p + 0.3, vec2(6.0, 2.0))));
      float scr = max(s1 * step(0.05, sm(p, 5.0)), s2 * step(0.1, sm(p + 0.4, 4.0)));
      vec4 w = wo(p, 2.0); float ding = smoothstep(0.2, 0.03, w.x) * step(0.78, w.z);
      return vec4(0.62 + peel + n1(p, 2.0) * 0.08 - scr * 0.2 - ding * 0.45, scr, ding, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec3 mc = scanCol0(p, vec2(0.0)); g += scanSlope0(p, vec2(0.0)) * 0.3;
      vec3 c = mix(${C('#1d2022')}, ${C('#363b3d')}, sat(0.45 + n1(p, 4.0) * 0.6)) * toned(mc, 0.25, 0.05);
      c = mix(c, ${C('#2b3140')}, sat(n2(p, 2.0)) * 0.35);
      float dust = sat(n2(p, 3.0) * 0.9 + cav * 0.9 - 0.12);
      c = mix(c, ${C('#58544b')}, dust * 0.35);
      s.col = mix(c, ${C('#74797a')}, m.x * 0.45 + m.y * 0.3);
      s.metal = mix(0.62, 0.9, max(m.x, m.y)) * (1.0 - dust * 0.4);
      s.rough = clamp(0.43 + 0.13 * n1(p, 6.0) + (1.0 - lum(mc)) * 0.12 + dust * 0.26 - m.x * 0.08, 0.24, 0.85);
      s.wear = sat(0.34 + n1(p, 5.0) * 0.3 + n2(p, 15.0) * 0.18 + edge * 0.3 + m.y * 0.2);
      s.keep = dust * 0.5;
    }`,
  },

  canvas: {
    size: 0.3, res: 1024, depth: 0.01, scans: ['denmin_fabric_02'],
    height: /* glsl */`vec4 height(vec2 p) {
      // Diamond quilting; the weave itself comes from the scan.
      vec2 q = vec2(p.x + p.y, p.x - p.y) * 3.0; vec2 f = abs(fract(q) - 0.5);
      float line = min(0.5 - f.x, 0.5 - f.y) * 0.0707;
      float pad = 1.0 - exp(-line * 95.0);
      vec2 along = vec2(p.x - p.y, p.x + p.y) * 36.0;
      float st = abs(fract(f.x > f.y ? along.x : along.y) - 0.5);
      float stitch = smoothstep(0.0011, 0.0004, line) * smoothstep(0.36, 0.28, st);
      float fold = n1(p, 1.0) * 0.12 + rdg(p, 1.0) * 0.1 * (1.0 - pad);
      return vec4(0.2 + pad * 0.55 + fold + stitch * 0.1, pad, stitch, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec3 dn = scanCol0(p * 3.0, vec2(0.0)), a = scanArm0(p * 3.0, vec2(0.0));
      g += scanSlope0(p * 3.0, vec2(0.0)) * 0.55 * (1.0 - m.y);
      float grease = sat(n1(p, 1.0) * 1.2 + 0.05) + (1.0 - m.x) * 0.45;
      vec3 c = mix(${C('#4a4538')}, ${C('#7c745f')}, sat(0.5 + n1(p, 2.0) * 0.5)) * toned(dn, 0.55, 0.0);
      s.col = mix(c, ${C('#96907c')}, m.y * 0.7) * (1.0 - 0.5 * sat(grease));
      s.ao *= (0.6 + 0.4 * m.x) * a.r;
      s.rough = clamp(0.93 - sat(grease) * 0.16 + a.g * 0.3, 0.6, 1.0);
      s.wear = sat(m.x * 0.4 + n2(p, 6.0) * 0.3);
    }`,
  },

  gloves: { size: 0.4, res: 1024, depth: 0.003, scans: ['brown_leather'], ...leather('#2b2621', '#4d4338', 0.62) },
  straps: { size: 0.4, res: 1024, depth: 0.002, scans: ['brown_leather'], ...leather('#352a1f', '#664c33', 0.52) },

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
      vec3 c = mix(${C('#1b1d1e')}, ${C('#2f3233')}, sat(0.45 + n1(p, 3.0) * 0.6)) * toned(t, 0.3, 0.0);
      float dust = sat(n2(p, 2.0) * 0.8 + m.x * 0.5 + cav * 0.5 - 0.1);
      s.col = mix(c, ${C('#5c5a52')}, dust * 0.38) * (1.0 - 0.3 * m.y);
      s.ao *= mix(1.0, a.r, 0.5);
      s.rough = clamp(0.62 + 0.12 * n2(p, 7.0) + a.g * 0.4 + dust * 0.2 - m.x * 0.05, 0.42, 0.96);
      s.wear = m.x * 0.5;
      s.keep = dust * 0.5;
    }`,
  },

  visorGlass: {
    size: 0.4, res: 512, depth: 0.0002,
    height: /* glsl */`vec4 height(vec2 p) {
      float s = (1.0 - smoothstep(0.0, 0.01, abs(n1(p, vec2(2.0, 4.0))))) * step(0.1, sm(p, 5.0));
      s = max(s, (1.0 - smoothstep(0.0, 0.008, abs(n2(p, vec2(5.0, 1.0))))) * step(0.2, sm(p, 3.0)));
      return vec4(0.6 - s * 0.3 + n1(p, 1.0) * 0.1, s, smoothstep(0.0, 0.5, n2(p, 3.0)), 0.0);
    }`,
    shade: /* glsl */`${SH} {
      s.col = mix(${C('#2a1405')}, ${C('#5c2f0d')}, sat(0.5 + n1(p, 1.0) * 0.5));
      s.col = mix(s.col, ${C('#6b6252')}, m.x * 0.25 + m.y * 0.06);
      s.rough = clamp(0.07 + m.y * 0.1 + m.x * 0.2, 0.05, 0.5);
      s.ao = 1.0;
    }`,
  },

  ceramicWhite: { size: 0.8, res: 1024, depth: 0.0024, ...ceramic('#cfcbbb', '#e9e6da', '#a9a28d', '#6f6757') },
  ceramicCeladon: { size: 0.8, res: 1024, depth: 0.0024, ...ceramic('#86a490', '#bccdbb', '#5f8071', '#3d5449') },

  darkArmature: {
    size: 0.6, res: 1024, depth: 0.0016,
    height: /* glsl */`vec4 height(vec2 p) {
      float turn = n1(p, vec2(1.0, 60.0)) * 0.1;
      float scale = smoothstep(0.05, 0.35, n1(p, 4.0) + 0.4 * n2(p, 12.0));
      float pit = smoothstep(0.2, 0.05, wo(p, 3.0).w);
      return vec4(0.55 + turn * (1.0 - scale) + scale * (0.13 + (rdg(p, 13.0) - 0.45) * 0.25) - pit * 0.2, scale, pit, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec3 c = mix(${C('#26262a')}, ${C('#4a494b')}, sat(0.45 + n1(p, 7.0) * 0.6 + edge * 0.5));
      // Temper colours left by the firing: straw, then blue.
      float t = sat(0.5 + n2(p, 1.0) * 0.9);
      vec3 temper = mix(${C('#6d5230')}, ${C('#3a4460')}, smoothstep(0.35, 0.75, t));
      c = mix(c, temper, 0.38 * (1.0 - m.x) * smoothstep(0.15, 0.4, t));
      s.col = mix(c, ${C('#1c1a19')}, m.x * 0.7) * (1.0 - 0.4 * cav);
      s.metal = mix(0.95, 0.4, m.x);
      s.rough = clamp(mix(0.34 + 0.13 * n1(p, 5.0), 0.74, m.x), 0.2, 0.9);
      s.wear = sat(0.35 + edge * 0.5 + n1(p, 6.0) * 0.25);
      s.keep = m.x * 0.5;
    }`,
  },

  moltenSlag: {
    size: 2, res: 1024, depth: 0.05,
    height: /* glsl */`vec4 height(vec2 p) {
      vec2 q = warp(warp(p, 3.0, 0.03), 7.0, 0.01);
      vec4 a = wo(q, 1.0), b = wo(q + 0.31, 2.0);
      float crack = min(smoothstep(0.0, 0.34, a.y), 0.35 + smoothstep(0.0, 0.28, b.y));
      float rope = sin((q.y * 24.0 + n1(p, 2.0) * 2.4) * 6.2832) * 0.05;
      return vec4(0.15 + crack * (0.5 + a.z * 0.16) + (rope + n1(p, 7.0) * 0.12 + (rdg(p, 9.0) - 0.45) * 0.14) * crack, crack, a.z, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      s.col = mix(${C('#191615')}, ${C('#4a4340')}, sat(0.35 + n1(p, 6.0) * 0.5 + edge * 0.5));
      s.rough = clamp(0.8 + 0.14 * n2(p, 9.0) - edge * 0.2, 0.45, 0.97);
      s.mask = sat(1.0 - m.x * (0.86 + 0.14 * m.y) + n2(p, 13.0) * 0.05);
      s.metal = 0.15;
      s.wear = m.y;
    }`,
  },

  charredWood: {
    size: 2, res: 1024, depth: 0.014, scans: ['dark_wooden_planks'],
    height: /* glsl */`vec4 height(vec2 p) {
      // Grain runs along v, matching the turned scan. Alligator char: blocky cells split across the grain.
      vec2 q = vec2(p.x + 0.004 * n1(p, vec2(13.0, 2.0)), p.y);
      vec4 w = texture(nB, warp(p, 7.0, 0.007) * vec2(3.0, 2.0));
      float cell = smoothstep(0.0, 0.22, w.y), burnt = smoothstep(-0.25, 0.2, n1(p, 2.0) + 0.05);
      float grain = n1(q, vec2(58.0, 3.0)) * 0.1 + n2(q, vec2(90.0, 4.0)) * 0.05;
      return vec4(0.5 + mix(grain, cell * (0.2 + 0.12 * w.z) - 0.1 + grain * 0.5, burnt), burnt, cell, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec2 t = p.yx;
      vec3 k = scanCol0(t, vec2(0.0)), a = scanArm0(t, vec2(0.0)); vec2 sg = scanSlope0(t, vec2(0.0));
      g += sg.yx;
      vec3 wood = mix(${C('#3a2a1d')}, ${C('#6d5338')}, sat(0.5 + n1(p, vec2(58.0, 3.0)) * 0.6)) * toned(k, 0.8, 0.4);
      vec3 coal = mix(${C('#171616')}, ${C('#322f2e')}, sat(0.35 + n2(p, 13.0) * 0.6 + edge * 0.5)) * toned(k, 0.5, 0.0);
      float ash = sat(edge * 0.9 + n1(p, 11.0) * 0.9 - 0.2) * m.x;
      s.col = mix(mix(wood, coal, sat(m.x * 1.1)), ${C('#8a8781')}, ash * 0.45) * (1.0 - 0.6 * cav);
      s.ao *= a.r;
      s.rough = clamp(mix(0.8 + a.g * 0.6, 0.58, m.x * m.y) + ash * 0.3 + 0.08 * n2(p, 17.0), 0.38, 0.98);
      s.wear = edge * 0.5;
      s.mask = m.x * (1.0 - m.y);
      s.keep = ash * 0.6;
    }`,
  },

  rope: {
    // Metres around the rope in u and along it in v. Three strands, one full turn per tile, fibre from the fabric scan.
    size: 0.12, res: 512, depth: 0.008, scans: ['denmin_fabric_02'],
    height: /* glsl */`vec4 height(vec2 p) {
      float a = fract(p.y * 3.0 + p.x * 3.0), s = abs(a - 0.5) * 2.0, strand = sqrt(max(0.0, 1.0 - s * s));
      float yarn = abs(fract(p.x * 21.0 - p.y * 9.0 + 0.1 * n1(p, 3.0)) - 0.5) * 2.0;
      float fib = n1(p, vec2(14.0, 6.0)) * 0.07 + n2(p, vec2(23.0, 11.0)) * 0.05;
      return vec4(0.12 + strand * 0.65 + (1.0 - yarn * yarn) * 0.11 * strand + fib, strand, yarn, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      g += scanSlope0(p, vec2(0.0)) * 0.3;
      vec3 c = mix(${C('#4b3f2c')}, ${C('#94825c')}, sat(0.3 + (1.0 - m.y) * 0.4 + n1(p, 4.0) * 0.4));
      s.col = c * toned(scanCol0(p, vec2(0.0)), 0.3, 0.0) * (0.35 + 0.65 * m.x) * (1.0 - 0.3 * sat(n2(p, 2.0)));
      s.rough = clamp(0.9 + 0.08 * n1(p, 5.0), 0.7, 1.0);
      s.ao = 0.3 + 0.7 * m.x;
    }`,
  },

  water: {
    size: 3, res: 1024, depth: 0.05,
    height: /* glsl */`vec4 height(vec2 p) {
      vec2 q = warp(p, 2.0, 0.03);
      float h = (rdg(q, 1.0) - 0.5) * 0.5 + n1(q, 2.0) * 0.18 + n2(p, 4.0) * 0.06;
      return vec4(0.5 + h, sat(rdg(q, 2.0) * 1.7 - 0.75), wo(p, 3.0).w, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      s.col = vec3(1.0);
      s.mask = sat(m.x * (1.25 - m.y * 1.4) * 1.5); // lacy foam
      s.rough = 0.05; s.ao = 1.0;
    }`,
  },
};

/** Fired shell: glaze pooling, two scales of crackle, and wide repaired breaks whose seams carry heat (mask). */
function ceramic(lo, hi, pool, line) {
  return {
    height: /* glsl */`vec4 height(vec2 p) {
      vec4 w = texture(nB, warp(p, 5.0, 0.012) + 0.13);
      // Only some cell borders are open breaks, so seams wander instead of forming a net.
      float gate = smoothstep(-0.05, 0.22, sm(p, 1.0) + 0.25 * n1(p, 2.0));
      float br = w.y * 0.057 + (1.0 - gate) * 0.05; // metres from a break
      float seam = 1.0 - smoothstep(0.0, 0.0042, br), lip = smoothstep(0.012, 0.004, br) * (1.0 - seam);
      float c1 = 1.0 - smoothstep(0.0, 0.045, wo(warp(p, 7.0, 0.006), 2.0).y);
      float c2 = 1.0 - smoothstep(0.0, 0.07, wo(warp(p, 9.0, 0.004), 5.0).y);
      float crk = max(c1, c2 * 0.55 * smoothstep(-0.2, 0.25, n2(p, 2.0)));
      return vec4(0.6 + sm(p, 2.0) * 0.12 + n1(p, 3.0) * 0.06 + lip * 0.1 - seam * 0.45 - crk * 0.035, crk, br * 20.0, seam);
    }`,
    shade: /* glsl */`${SH} {
      float thick = sat(0.5 + n1(p, 2.0) * 0.6 - (h - 0.6) * 1.2);
      vec3 c = mix(${C(hi)}, ${C(lo)}, thick);
      c = mix(c, ${C(pool)}, sat(cav * 0.8 + sat(n2(p, 3.0) - 0.1) * 0.7) * 0.6);
      float speck = smoothstep(0.13, 0.07, wo(p, 4.0).x) * step(0.86, wo(p, 4.0).z);
      c = mix(c, ${C('#4b3a28')}, speck * 0.65);
      c = mix(c, ${C(line)}, m.x * 0.62);
      // Scorch where the break has breathed heat.
      float near = exp(-m.y * 4.2);
      c = mix(c, ${C('#5b4433')}, near * 0.5 * sat(0.6 + n1(p, 6.0)));
      s.col = mix(c, ${C('#2b1d14')}, m.z);
      s.rough = clamp(0.24 + 0.1 * n2(p, 5.0) + m.x * 0.1 + near * 0.18 + m.z * 0.35, 0.1, 0.9);
      s.metal = 0.0;
      s.wear = sat(n1(p, 5.0) * 0.4 + n2(p, 13.0) * 0.25 + 0.2);
      s.mask = max(m.z, near * 0.6);
      s.keep = max(m.z, m.x * 0.4);
    }`,
  };
}

function leather(lo, hi, rough) {
  return {
    height: /* glsl */`vec4 height(vec2 p) {
      float fold = 1.0 - smoothstep(0.0, 0.1, abs(n1(p, vec2(2.0, 3.0)) + 0.1 * n2(p, 7.0)));
      float scuff = smoothstep(0.1, 0.4, n2(p, 3.0) + 0.3 * n1(p, 11.0));
      return vec4(0.6 + n1(p, 2.0) * 0.15 - fold * 0.2, scuff, fold, 0.0);
    }`,
    shade: /* glsl */`${SH} {
      vec3 k = scanCol0(p, vec2(0.0)), a = scanArm0(p, vec2(0.0));
      g += scanSlope0(p, vec2(0.0)) * 0.9;
      vec3 c = mix(${C(lo)}, ${C(hi)}, sat(0.4 + n1(p, 2.0) * 0.5 + m.x * 0.35)) * toned(k, 0.6, 0.2);
      s.col = c * (1.0 - 0.4 * m.y * 0.8 - 0.3 * cav);
      s.ao *= a.r;
      s.rough = clamp(${rough.toFixed(2)} + a.g * 0.8 + m.x * 0.16 - 0.1 * sat(n1(p, 1.0)), 0.32, 0.95);
      s.wear = sat(0.3 + m.x * 0.4);
    }`,
  };
}
