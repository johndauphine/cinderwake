/**
 * Sprite layers, put together once at load.
 *
 * Fire, smoke, steam, dust and splashes are flipbooks baked from our own fluid solver (tools/fluid, tools/bake_vfx.py).
 * Flat shapes (sparks, chips, droplets, slag) are drawn here by shaders. All share one layout:
 *   A.rgba = light arriving from sprite right, left, up, down
 *   B.rgba = light from the viewer side, light from behind, heat (emission), coverage
 * The particle shader can then relight any sprite from any direction with one weighted sum, in one draw call.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE } from './glsl.js';
import { LayerPacker, loadClips, motionTexture } from './flipbooks.js';

/** Baked clips: name, frames, tiles per side of a layer. They come first, so a layer below CLIP_LAYERS has motion data. */
const CLIPS = [['blast', 16], ['blastB', 16], ['burst', 48, 2], ['burstF', 32, 2], ['roll', 48, 2], ['jet', 48, 2], ['flame', 14],
  ...[0, 1, 2, 3, 4, 5].map((i) => [`muzzle${i}`, 1]), ...[0, 1, 2, 3, 4, 5].map((i) => [`star${i}`, 1]), ...[0, 1, 2, 3].map((i) => [`splash${i}`, 5])];
const SHAPES = [
  ['glow', 0, 1], ['spark', 1, 1], ['ember', 2, 1], ['ring', 5, 1], ['drop', 6, 2], ['streak', 7, 1], ['ripple', 9, 1],
  ['chip', 10, 4], ['sheet', 11, 2], ['slag', 12, 4], ['tracer', 13, 1], ['melt', 14, 2], ['pool', 15, 1],
];

/** Sprite name -> { base layer, layer count, frames }. */
export const SPRITE = {};
let layers = 0;
const lay = (name, n, tile = 1) => { const count = Math.ceil(n / (tile * tile)); SPRITE[name] = { base: layers, count, frames: n }; layers += count; };
CLIPS.forEach((c) => lay(...c));
/** Loose smoke, dust and steam: these layers hold four frames each and store thickness instead of cover. */
export const GAS = { base: SPRITE.burst.base, count: SPRITE.flame.base - SPRITE.burst.base };
export const CLIP_LAYERS = layers;
SHAPES.forEach(([name, , n]) => lay(name, n));
// Single-frame flashes next to each other double as one sprite with six variants.
SPRITE.muzzle = { base: SPRITE.muzzle0.base, count: 6, frames: 6 }; SPRITE.star = { base: SPRITE.star0.base, count: 6, frames: 6 };
/** Decal name -> { base layer, variants }. */
export const DECAL = {};
const DECALS = [['stone', 0, 8], ['metal', 1, 2], ['ceramic', 2, 2], ['wood', 3, 2], ['scorch', 4, 2], ['gouge', 6, 1], ['crater', 7, 3], ['pock', 8, 4], ['bore', 9, 3], ['punch', 10, 2], ['damp', 11, 3], ['cracks', 12, 2]];
let decalLayers = 0;
for (const [name, , n] of DECALS) { DECAL[name] = { base: decalLayers, count: n }; decalLayers += n; }

const VERT = /* glsl */`out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const HEAD = /* glsl */`precision highp float; precision highp int; precision highp sampler3D; in vec2 vUv;`;

const NOISE_FRAG = /* glsl */`${HEAD}
layout(location = 0) out vec4 o;
uniform float uZ;
${NOISE}
void main(){
  vec3 p = vec3(vUv, uZ);
  float a = 0.0, b = 0.0, c = 0.0, d = 0.0, w = 1.0;
  for (int i = 0; i < 3; i++) {
    int k = 4 << i;
    a += w * gradNoise(p * float(k), k, 1u + uint(i));
    b += w * gradNoise(p * float(k * 2), k * 2, 21u + uint(i));
    c += w * (lumps(p * float(k), k, 41u + uint(i)) - 0.5);
    if (i < 2) d += w * (lumps(p * float(k * 2), k * 2, 61u + uint(i)) - 0.5);
    w *= 0.5;
  }
  o = vec4(a * 0.62 + 0.5, c * 0.72 + 0.42, b * 0.62 + 0.5, d * 0.8 + 0.42);
}`;

const SHAPE_FRAG = /* glsl */`${HEAD}
layout(location = 0) out vec4 oA;
layout(location = 1) out vec4 oB;
uniform sampler3D uNoise;
uniform int uKind, uIndex;
${NOISE}
vec4 N(vec3 p){ return texture(uNoise, p); }
float seed;

/** Six-way response of an opaque surface with normal n. */
void surface(vec3 n, float ao, float heat, float alpha){
  oA = vec4(max(n.x, 0.0), max(-n.x, 0.0), max(n.y, 0.0), max(-n.y, 0.0)) * ao;
  oB = vec4(max(n.z, 0.0) * ao, 0.12 * ao, heat, alpha);
}
void emissive(float heat){ oA = vec4(0.0); oB = vec4(0.0, 0.0, clamp(heat, 0.0, 1.0), 0.0); }


void main(){
  vec2 p = vUv * 2.0 - 1.0;
  seed = float(uIndex) * 0.173 + float(uKind) * 0.071;
  float r = length(p), th = atan(p.y, p.x);
  float win = smoothstep(1.0, 0.86, max(abs(p.x), abs(p.y)));
  if (uKind == 0) {
    // Flash glow: inverse-square core with uneven rays, so it never reads as a gradient disc.
    float ray = N(vec3(vec2(cos(th), sin(th)) * 0.42 + 0.5, 0.21)).r;
    float fall = r * mix(1.75, 0.92, smoothstep(0.3, 0.75, ray));
    float g = 0.030 / (fall * fall + 0.028) - 0.030;
    emissive(max(g, 0.0) * smoothstep(1.0, 0.45, r));
  } else if (uKind == 1) {
    // Spark: head at the top, thin tail that breaks up.
    float y = p.y * 0.5 + 0.5;
    float w = mix(0.10, 0.70, pow(y, 1.4)) * smoothstep(1.0, 0.92, y);
    float core = exp(-pow(abs(p.x) / max(w, 1e-3), 2.0) * 3.0);
    emissive(core * mix(0.12, 1.0, pow(y, 1.8)) * (0.75 + 0.5 * N(vec3(0.3, y * 1.4, 0.2)).r) * win);
  } else if (uKind == 2) {
    vec4 n = N(vec3(p * 0.35 + 0.4, 0.3));
    float d = r - 0.42 - (n.r - 0.5) * 0.9;
    emissive((smoothstep(0.12, -0.25, d) + 0.18 * smoothstep(0.6, 0.0, d)) * win);
  } else if (uKind == 5) {
    // Shock ring: sharp leading edge, soft and broken behind.
    vec2 c = vec2(cos(th), sin(th));
    vec4 n = N(vec3(c * 0.6, r * 0.5 + 0.1));
    float edge = 0.86 + (n.r - 0.5) * 0.07;
    float lead = smoothstep(edge + 0.05, edge, r) * smoothstep(edge - 0.07, edge, r), tail = smoothstep(edge, edge - 0.05, r) * smoothstep(edge - 0.42, edge, r);
    float gaps = smoothstep(0.36, 0.62, N(vec3(c * 0.8, 0.7)).g * 0.6 + N(vec3(p * 0.7, 0.3)).r * 0.5);
    float ring = lead * 0.6 * gaps, a = (lead * 0.55 + tail * tail * 0.35 * N(vec3(p * 1.1, 0.5)).g) * gaps;
    oA = vec4(0.8); oB = vec4(0.8, 0.9, ring, clamp(a, 0.0, 1.0));
  } else if (uKind == 6) {
    // Surface tension keeps small drops convex. A broad transmitted lobe sits opposite the glint.
    vec4 n = N(vec3(p * 0.4 + seed * 7.0, seed));
    float d = length(p * vec2(1.03, 0.96)) / (0.63 + (n.r - 0.5) * 0.16);
    float a = smoothstep(1.0, 0.86, d);
    float z = sqrt(max(1.0 - d * d, 0.0));
    vec3 nn = normalize(vec3(p / max(r, 1e-3) * min(d, 1.0), z + 0.05));
    float rim = 0.38 * pow(1.0 - z, 1.4);
    float glint = smoothstep(0.94, 0.997, dot(nn, normalize(vec3(-0.35, 0.6, 0.72))));
    float lens = smoothstep(0.42, 0.98, dot(nn, normalize(vec3(0.18, -0.74, 0.65))));
    oA = vec4(max(-nn.x, 0.0), max(nn.x, 0.0), max(-nn.y, 0.0) + glint * 2.0, max(nn.y, 0.0) * 0.6) * (0.25 + rim);
    oB = vec4(0.29 + glint + 0.48 * lens, 0.40 + rim * 0.7 + lens * 0.35, 0.0, a * min(1.0, 0.74 + 0.12 * rim + glint) * win);
  } else if (uKind == 7) {
    float y = p.y * 0.5 + 0.5;
    float w = 0.5 * smoothstep(0.0, 0.25, y) * smoothstep(1.0, 0.8, y);
    float a = exp(-pow(p.x / max(w, 1e-3), 2.0) * 2.5) * (0.6 + 0.6 * N(vec3(0.2, y * 0.8, 0.6)).r);
    oA = vec4(0.7); oB = vec4(0.5, 1.0, 0.0, clamp(a * win, 0.0, 1.0));
  } else if (uKind == 9) {
    float w = N(vec3(vec2(cos(th), sin(th)) * 0.3, 0.2)).r;
    float e = smoothstep(0.055, 0.0, abs(r - 0.80 - (w - 0.5) * 0.10)) + 0.35 * smoothstep(0.05, 0.0, abs(r - 0.56 - (w - 0.5) * 0.12));
    vec2 d = p / max(r, 1e-3);
    e *= 0.25 + 1.1 * smoothstep(0.30, 0.66, N(vec3(p * 0.45, 0.6)).r);
    oA = vec4(max(d.x, 0.0), max(-d.x, 0.0), max(d.y, 0.0), max(-d.y, 0.0)); oB = vec4(0.5, 0.6, 0.0, clamp(e, 0.0, 1.0) * win * 0.55);
  } else if (uKind == 10) {
    // Chip: flat facets cut by random planes.
    float d = -1.0; vec3 nn = vec3(0.0, 0.0, 1.0); float h = 0.55;
    for (int i = 0; i < 7; i++) {
      vec3 g = hash1(i + uIndex * 13, 33u);
      float an = (float(i) + g.x * 0.7) / 7.0 * 6.2831853;
      vec2 dir = vec2(cos(an), sin(an));
      d = max(d, dot(p * vec2(1.0, 1.0 + 0.5 * g.z), dir) - mix(0.38, 0.72, g.y));
      vec3 pl = normalize(vec3(dir, mix(0.5, 1.6, g.z)));
      float z = (mix(0.30, 0.5, g.y) - dot(p, pl.xy)) / pl.z;
      if (z < h) { h = z; nn = pl; }
    }
    vec4 n = N(vec3(p * 0.9, seed));
    nn = normalize(nn + (n.rgb - 0.5) * 0.7);
    surface(nn, 0.65 + 0.5 * n.g, 0.0, smoothstep(0.02, -0.03, d));
  } else if (uKind == 11) {
    // Torn water sheet: strands and holes, base at the bottom.
    float y = p.y * 0.5 + 0.5;
    vec4 n = N(vec3(p.x * 0.7 + seed * 3.0, p.y * 0.22 + seed, seed));
    vec4 m = N(vec3(p.x * 1.6, p.y * 0.5 + seed * 2.0, seed + 0.4) + n.rgb * 0.15);
    float side = 1.0 - abs(p.x) / (0.30 + 0.55 * y);
    float a = smoothstep(0.32, 0.62, m.r * 0.6 + n.g * 0.5 + side * 0.35 - y * 0.30) * smoothstep(0.0, 0.25, side + 0.1);
    a *= smoothstep(0.0, 0.05, y) * smoothstep(1.0, 0.7, y);
    a *= 0.35 + 0.65 * smoothstep(0.42, 0.7, m.g);
    oA = vec4(0.5 + m.g * 0.5, 0.5 + n.g * 0.5, 0.95, 0.3); oB = vec4(0.55, 1.0, 0.0, clamp(a, 0.0, 1.0) * win);
  } else if (uKind == 12) {
    // Slag puddle: dark crust plates over a glowing seam network.
    vec4 n = N(vec3(p * 0.45 + seed * 4.0, seed)), m = N(vec3(p * 0.42 + n.rg * 0.10, seed + 0.2));
    // A few broad lobes, different per variant: thick liquid pulls itself round.
    vec2 c = vec2(cos(th), sin(th));
    float arm = N(vec3(c * 0.16 + seed * 9.0, seed)).r - 0.5, d = r - 0.66 - (n.r - 0.5) * 0.30 - arm * 0.55;
    float body = smoothstep(0.03, -0.05, d);
    // Crust closes from the rim inward; the middle stays open longest.
    float crack = exp(-pow((m.g - 0.5) / 0.045, 2.0)) + 0.6 * exp(-pow((m.b - 0.5) / 0.030, 2.0));
    float seam = min(crack * 0.8 + 0.5 * smoothstep(0.60, 0.05, r) * smoothstep(0.35, 0.65, n.b), 1.0) * smoothstep(0.0, -0.22, d);
    float e = 0.03;
    vec2 grad = vec2(N(vec3((p + vec2(e, 0)) * 0.42 + n.rg * 0.10, seed + 0.2)).g - m.g, N(vec3((p + vec2(0, e)) * 0.42 + n.rg * 0.10, seed + 0.2)).g - m.g) / e;
    // Domed: the rim rolls over, which reads as thickness.
    surface(normalize(vec3(-grad * 0.5 + c * 1.9 * smoothstep(-0.20, 0.0, d), 1.0)), 0.6 + 0.6 * m.g, body * (0.06 + seam * 0.85), body);
  } else if (uKind == 15) {
    // Light lying on a surface: smooth and slightly uneven, with no rays.
    emissive(exp(-r * r * 4.5) * (0.7 + 0.6 * N(vec3(p * 0.3, 0.8)).g) * smoothstep(1.0, 0.7, r));
  } else if (uKind == 14) {
    // Falling melt: a heavy drop, bright in the middle with a darker skin and a short neck behind.
    float y = p.y * 0.5 + 0.5; vec4 n = N(vec3(p * 0.4 + seed * 5.0, seed));
    float w = y > 0.70 ? 0.62 * sqrt(max(1.0 - pow((y - 0.70) / 0.29, 2.0), 0.0)) : 0.62 * pow(max(y / 0.70, 0.0), 1.8);
    float q = abs(p.x + (n.r - 0.5) * 0.35 * (1.0 - y)) / max(w * (0.85 + 0.4 * n.g), 1e-3);
    emissive(smoothstep(1.0, 0.75, q) * mix(0.42, 1.0, smoothstep(0.9, 0.2, q)) * (0.45 + 0.75 * y) * win);
  } else {
    // Tracer: hot thread inside a softer sheath, tapering backward.
    float y = p.y * 0.5 + 0.5;
    float taper = pow(y, 0.7) * smoothstep(1.0, 0.965, y);
    float thread = exp(-pow(p.x / (0.13 * taper + 0.02), 2.0));
    float sheath = exp(-pow(p.x / (0.42 * taper + 0.03), 2.0) * 1.6) * (0.5 + N(vec3(0.5, y * 1.5, 0.3)).r);
    emissive((thread * 0.85 * pow(y, 0.6) + sheath * 0.20 * y) * win);
  }
}`;

const DECAL_FRAG = /* glsl */`${HEAD}
layout(location = 0) out vec4 o;
uniform sampler3D uNoise;
uniform int uKind, uIndex;
${NOISE}
vec4 N(vec3 p){ return texture(uNoise, p); }
float sd;
/** x = height, y = albedo multiplier (1 = unchanged), z = mask. */
vec3 field(vec2 p){
  float r = length(p), th = atan(p.y, p.x);
  vec2 c = vec2(cos(th), sin(th));
  vec4 n = N(vec3(p * 0.55 + sd * 3.0, sd)), m = N(vec3(p * 1.7 + sd, sd + 0.3));
  float lobe = N(vec3(c * 0.45 + sd * 5.0, sd)).r - 0.5;
  if (uKind == 0 || uKind == 7) {
    // Stone spalls in scallops: a deep one where the shot went in and shallow flakes that broke away round it. Where two
    // meet they leave a ridge, and the outline is theirs, so no two variants share a shape.
    float k = uKind == 0 ? 1.0 : 1.3, deep = 0.0;
    for (int i = 0; i < 7; i++) {
      vec3 q = hash1(i + uIndex * 23, 57u);
      float a = (float(i) + q.x) * 1.047, R = (i == 0 ? 0.30 : mix(0.16, 0.40, q.y * q.y)) * k, off = i == 0 ? 0.0 : mix(0.12, 0.34, q.z) * k;
      vec2 d = p - vec2(cos(a), sin(a)) * off;
      float t = dot(d, d) * (1.0 + 0.5 * sin(2.0 * atan(d.y, d.x) + q.z * 6.28)) / (R * R);
      deep = max(deep, (1.0 - t) * (i == 0 ? 0.62 : mix(0.20, 0.44, q.x)));
    }
    deep += (m.r - 0.5) * 0.10 + (n.b - 0.5) * 0.10;
    float in_ = smoothstep(0.0, 0.035, deep), hole = smoothstep(0.13, 0.07, r + (m.r - 0.5) * 0.07);
    // Fresh breaks are pale at the chipped rim and dark where the dust and the shadow lie.
    float rim = in_ * smoothstep(0.20, 0.04, deep), fresh = mix(mix(1.05, 0.42, smoothstep(0.10, 0.50, deep)) * (0.75 + 0.5 * m.g), 1.80, rim * (0.55 + 0.45 * n.g)) * mix(1.0, 0.14, hole);
    float dust = smoothstep(0.80, 0.30, r + (n.r - 0.5) * 0.6) * smoothstep(0.42, 0.62, m.r) * 0.35;
    return vec3(-max(deep, 0.0) * 1.5 - hole * 0.4, mix(1.35, fresh, in_), max(in_, dust));
  } else if (uKind == 1) {
    // Dent: smooth dish, raised bright lip, radial scratches.
    float dish = smoothstep(0.32, 0.0, r + lobe * 0.10), lip = exp(-pow((r - 0.32 - lobe * 0.10) / 0.055, 2.0));
    float scr = smoothstep(0.60, 0.80, N(vec3(c * 1.9 + sd, r * 0.12)).b) * smoothstep(0.85, 0.35, r) * smoothstep(0.22, 0.34, r);
    float soot = smoothstep(0.62, 0.22, r + lobe * 0.4);
    float alb = mix(mix(1.0, 0.45, soot), 1.9, clamp(lip + scr, 0.0, 1.0)) * mix(1.0, 0.4, smoothstep(0.17, 0.05, r));
    return vec3(-dish * 0.8 + lip * 0.35, alb, clamp(max(soot * 0.85, max(lip, scr)), 0.0, 1.0));
  } else if (uKind == 2) {
    // Glaze flaked off to biscuit, with broken arcs of crazing around it.
    float crack = smoothstep(0.018, 0.0, abs(r - 0.76 - (n.r - 0.5) * 0.35)) * smoothstep(0.44, 0.56, n.g) * 0.55;
    crack = max(crack, smoothstep(0.03, 0.0, abs(N(vec3(c * 0.9 + sd, 0.6)).r - 0.5)) * smoothstep(0.92, 0.45, r) * 0.6);   // radial
    float flakeR = 0.52 + lobe * 0.36 + (n.g - 0.5) * 0.34 + (m.g - 0.5) * 0.10, flake = smoothstep(flakeR, flakeR - 0.03, r);
    float hole = smoothstep(0.21, 0.13, r + (m.r - 0.5) * 0.16);
    float alb = mix(1.0, 0.50 + 0.30 * m.g, flake); alb = mix(alb, 0.16, hole); alb = mix(alb, 0.45, crack);
    return vec3(-flake * 0.35 - hole * 0.6 - crack * 0.3, alb, max(flake, crack));
  } else if (uKind == 3) {
    // Torn fibres along the grain.
    vec2 q = p * vec2(1.0, 0.45);
    float fib = N(vec3(p.x * 2.2, p.y * 0.22, sd)).b;
    float rr = length(q) + (fib - 0.5) * 0.55;
    float tear = smoothstep(0.34, 0.22, rr), hole = smoothstep(0.14, 0.07, length(p) + (m.r - 0.5) * 0.12);
    return vec3(-tear * (0.3 + fib) - hole * 0.6, mix(1.25 + fib * 0.6, 0.12, hole), tear);
  } else if (uKind == 4) {
    // Blast mark: soot thrown in rays, burnt grey middle.
    float ray = N(vec3(c * 0.55 + sd, r * 0.45)).r * 0.7 + N(vec3(c * 1.3 + sd, r * 0.7)).b * 0.3;
    float len = mix(0.55, 0.98, smoothstep(0.28, 0.74, ray)) + (n.r - 0.5) * 0.65;
    float soot = pow(smoothstep(len, len * 0.10, r), 1.15) * clamp(0.60 + 0.85 * m.r + 0.7 * (n.b - 0.4), 0.0, 1.5);
    float ash = smoothstep(0.26, 0.05, r + (n.g - 0.5) * 0.3);
    return vec3(-ash * 0.1 * m.g, mix(0.07 + 0.12 * m.g, 0.42 + 0.3 * m.g, ash * 0.8), clamp(soot, 0.0, 1.0) * smoothstep(1.0, 0.9, r));
  }
  else if (uKind == 8) {
    // Pellet strike: one shallow pock and a few satellites.
    float pit = 0.0, lip = 0.0;
    for (int i = 0; i < 5; i++) {
      vec3 q = hash1(i + uIndex * 11, 71u);
      float R = i == 0 ? 0.36 : mix(0.08, 0.20, q.z), d = length(p - (i == 0 ? vec2(0.0) : (q.xy - 0.5) * 1.35)) + (m.g - 0.5) * 0.16;
      pit = max(pit, smoothstep(R, R * 0.35, d)); lip = max(lip, smoothstep(0.07, 0.0, abs(d - R)) * step(0.45, m.r + 0.2 * n.g));
    }
    lip *= 1.0 - pit;
    float dust = smoothstep(0.95, 0.30, r + (n.r - 0.5) * 0.5) * (0.3 + m.r) * 0.55;
    return vec3(-pit * 0.6, mix(mix(1.65, 1.95, lip), 0.16 + 0.20 * m.b, pit), max(max(pit, lip), dust));
  } else if (uKind == 9) {
    // Harpoon bore: a clean black hole, a crushed collar and long cracks between lifted plates.
    float hole = smoothstep(0.20, 0.15, r + (m.r - 0.5) * 0.05), collar = smoothstep(0.42 + lobe * 0.25, 0.20, r + (m.g - 0.5) * 0.16);
    // Seven cracks at most, each with its own length, wandering off the straight line.
    float crack = 0.0;
    for (int i = 0; i < 7; i++) {
      vec3 q = hash1(i + uIndex * 17, 83u);
      float a = (float(i) + q.x * 0.9) * 0.8976 + (N(vec3(r * 0.35 + q.y, q.z, sd)).r - 0.5) * 2.2 * r, len = mix(0.35, 1.0, q.z * q.z);
      float off = abs(dot(p, vec2(-sin(a), cos(a)))), w = 0.030 * (1.0 - r / len) * (0.5 + m.g);
      if (dot(p, vec2(cos(a), sin(a))) > 0.0 && r < len) crack = max(crack, smoothstep(w, w * 0.35, off));
    }
    float plate = smoothstep(0.74 + lobe * 0.5, 0.60 + lobe * 0.5, r);
    // Crushed stone lies pale round the collar; the plates it broke out of stay dark.
    float crushed = smoothstep(0.20, 0.30, r) * smoothstep(0.58 + lobe * 0.4, 0.34, r + (m.b - 0.5) * 0.22);
    float alb = mix(mix(1.0, 0.50 + 0.30 * n.g, plate), 0.30 + 0.40 * m.g, collar); alb = mix(alb, 1.55 + 0.4 * m.g, crushed * 0.85); alb = mix(alb, 0.10, crack); alb = mix(alb, 0.03, hole);
    return vec3(-collar * 0.4 - hole * 0.8 - crack * 0.35 + plate * 0.12, alb, max(max(crack, hole), max(max(collar, crushed), plate * 0.85)));
  } else if (uKind == 10) {
    // Plate punched through: black hole, torn bright petals, heat-blued ring.
    float petal = N(vec3(c * 0.26 + sd, 0.3)).r - 0.5 + (m.r - 0.5) * 0.25, edge = 0.24 + petal * 0.24;
    float hole = smoothstep(edge, edge - 0.04, r), lip = smoothstep(edge - 0.02, edge + 0.03, r) * smoothstep(edge + 0.17 + petal * 0.3, edge + 0.05, r);
    float scr = smoothstep(0.60, 0.78, N(vec3(c * 1.9 + sd, r * 0.12)).b) * smoothstep(0.95, 0.4, r) * (1.0 - hole), blue = smoothstep(0.85, 0.35, r + lobe * 0.3);
    return vec3(lip * 0.6 - hole * 0.8, mix(mix(mix(1.0, 0.42, blue), 1.95, max(lip, scr * 0.8)), 0.04, hole), max(max(hole, lip), max(scr, blue * 0.85)));
  }
  else if (uKind == 11) {
    // Thrown water: a soaked patch with fingers and a few drops flung past it. It only darkens.
    float far = 0.46 + lobe * 0.55 + (n.g - 0.5) * 0.25, wet = smoothstep(far, far - 0.12, r);
    for (int i = 0; i < 12; i++) {
      vec3 q = hash1(i + uIndex * 31, 97u); float a = q.x * 6.2832, l = mix(0.45, 0.88, q.y);
      vec2 d = p - vec2(cos(a), sin(a)) * l; d = vec2(dot(d, vec2(cos(a), sin(a))) * 0.55, dot(d, vec2(-sin(a), cos(a))));
      wet = max(wet, smoothstep(0.02 + 0.055 * q.z * q.z, 0.012, length(d)));
    }
    return vec3(0.0, 0.52, wet);
  }
  else if (uKind == 12) {
    // Paving broken by a great weight: a crushed middle, long wandering cracks and short arcs that join them.
    float crack = 0.0, crushed = smoothstep(0.36 + lobe * 0.35, 0.12, r + (m.g - 0.5) * 0.22);
    for (int i = 0; i < 9; i++) {
      vec3 q = hash1(i + uIndex * 19, 109u);
      float a = (float(i) + q.x * 0.9) * 0.6981 + (N(vec3(r * 0.45 + q.y, q.z, sd)).r - 0.5) * 1.9 * r, len = mix(0.50, 1.0, q.z);
      float off = abs(dot(p, vec2(-sin(a), cos(a)))), w = 0.026 * (1.0 - r / len) * (0.5 + m.g);
      if (dot(p, vec2(cos(a), sin(a))) > 0.0 && r < len) crack = max(crack, smoothstep(w, w * 0.35, off));
    }
    for (int j = 0; j < 3; j++) crack = max(crack, smoothstep(0.016, 0.005, abs(r - 0.28 - 0.19 * float(j) - (n.r - 0.5) * 0.30)) * smoothstep(0.50, 0.58, N(vec3(c * 0.7 + sd, 0.2 + 0.3 * float(j))).r));
    return vec3(-crushed * (0.2 + 0.5 * m.r) - crack * 0.5, mix(mix(1.0, 0.65 + 0.9 * m.g, crushed), 0.10, crack), max(crack, crushed * 0.8));
  }
  // Splitter gouge: one deep wedge cut with a burr.
  float w = 0.13 * pow(max(1.0 - p.y * p.y * 1.25, 0.0), 0.7) * (0.8 + 0.5 * n.g);
  float cut = smoothstep(w, 0.0, abs(p.x + (n.r - 0.5) * 0.08)), burr = exp(-pow((abs(p.x) - w * 1.15) / 0.035, 2.0)) * step(0.02, w);
  return vec3(-cut + burr * 0.4, mix(mix(1.0, 1.7, burr), 0.12, cut), clamp(cut * 3.0 + burr, 0.0, 1.0));
}
void main(){
  sd = float(uIndex) * 0.217 + float(uKind) * 0.113;
  vec2 p = vUv * 2.0 - 1.0; float e = 2.0 / 256.0;
  vec3 f = field(p);
  vec2 g = vec2(field(p + vec2(e, 0)).x - field(p - vec2(e, 0)).x, field(p + vec2(0, e)).x - field(p - vec2(0, e)).x) / (2.0 * e);
  float win = smoothstep(1.0, 0.92, max(abs(p.x), abs(p.y)));
  o = vec4(clamp(-g * 0.09 + 0.5, 0.0, 1.0), clamp(f.y * 0.5, 0.0, 1.0), clamp(f.z, 0.0, 1.0) * win);
}`;

function pass(frag, uniforms) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: frag, uniforms,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
}

function volumeTarget(n, wrap) {
  const rt = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false });
  Object.assign(rt.texture, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: wrap, wrapT: wrap, wrapR: wrap, generateMipmaps: false,
  });
  return rt;
}

/**
 * Compiles materials without drawing. three keys programs by the bound target's colour space and by the vertex attributes, so
 * both must match the real draw (a full-screen triangle without normals), or every shader is built twice.
 */
async function precompile(renderer, target, materials) {
  const scene = new THREE.Scene(), plane = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal'), before = renderer.getRenderTarget();
  for (const m of materials) scene.add(new THREE.Mesh(plane, m));
  renderer.setRenderTarget(target);
  const done = renderer.compileAsync(scene, new THREE.OrthographicCamera());
  renderer.setRenderTarget(before);
  await done; plane.dispose();
}

/** Loads the clips, draws the rest and returns { a, b, motion, reach, decals, noise }. */
/** `report(part)` is told how much of the clips is packed, from 0 to 1. */
export async function bakeAtlas(renderer, report) {
  const quad = new FullScreenQuad();
  // Other systems draw between these steps, so each leaves the renderer as it was.
  const step = (f) => {
    const target = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    try { return f(); } finally { renderer.setRenderTarget(target); renderer.autoClear = auto; }
  };
  const draw = (mat, target, layer) => { quad.material = mat; renderer.setRenderTarget(target, layer); quad.render(renderer); };

  const noise = volumeTarget(64, THREE.RepeatWrapping);
  const mNoise = pass(NOISE_FRAG, { uZ: { value: 0 } });
  const packer = new LayerPacker(renderer, layers);
  // Keeping the 34 marks as uncompressed RGBA with mipmaps costs almost 12 MB. Pack them at
  // their original resolution like the sprites, bringing the complete atlas below 65 MB.
  const marks = new LayerPacker(renderer, decalLayers, { size: 256, planes: 1, anisotropy: 8 });
  const mShape = pass(SHAPE_FRAG, { uNoise: { value: noise.texture }, uKind: { value: 0 }, uIndex: { value: 0 } });
  const mDecal = pass(DECAL_FRAG, { uNoise: { value: noise.texture }, uKind: { value: 0 }, uIndex: { value: 0 } });

  // The shaders compile side by side while the clips download, instead of one after another at their first draw.
  const [clips] = await Promise.all([loadClips(CLIPS), precompile(renderer, noise, [mNoise, mShape, mDecal, ...packer.materials, ...marks.materials])]);
  step(() => { for (let z = 0; z < 64; z++) { mNoise.uniforms.uZ.value = (z + 0.5) / 64; draw(mNoise, noise, z); } });

  for (const [i, [name, n, tile = 1]] of CLIPS.entries()) { await renderer.caughtUp(); await packer.addClip(clips.images[i], n, SPRITE[name].base, tile, step); report?.((i + 1) / CLIPS.length); }

  await renderer.caughtUp();
  step(() => { for (const [name, kind, n] of SHAPES) for (let i = 0; i < n; i++) {
    mShape.uniforms.uKind.value = kind; mShape.uniforms.uIndex.value = i;
    packer.add(mShape, SPRITE[name].base + i);
  } });
  await renderer.caughtUp();
  const sprites = step(() => packer.finish());

  await renderer.caughtUp();
  step(() => { for (const [name, kind, n] of DECALS) for (let i = 0; i < n; i++) {
    mDecal.uniforms.uKind.value = kind; mDecal.uniforms.uIndex.value = i;
    marks.add(mDecal, DECAL[name].base + i);
  } });
  await renderer.caughtUp();
  const decals = step(() => marks.finish());
  for (const m of [mNoise, mShape, mDecal]) m.dispose();
  quad.dispose();
  const motion = motionTexture(clips, CLIPS);
  return {
    a: sprites.a, b: sprites.b, motion, decals: decals.a, noise: noise.texture,
    /** How far gas moves per frame at full scale, per clip: [first layer, sprite widths]. */
    reach: CLIPS.map(([name]) => [SPRITE[name].base, clips.info.clips[name].reach]),
    dispose() { sprites.dispose(); motion.dispose(); decals.dispose(); noise.dispose(); },
  };
}
