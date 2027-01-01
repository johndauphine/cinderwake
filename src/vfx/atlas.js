/**
 * Sprite layers, put together once at load.
 *
 * Fire, smoke, steam, dust and splashes are flipbooks baked from our own fluid solver (tools/fluid, tools/bake_vfx.py).
 * Flat shapes (sparks, chips, droplets, slag) and the faint wisps are drawn here by shaders. All share one layout:
 *   A.rgba = light arriving from sprite right, left, up, down
 *   B.rgba = light from the viewer side, light from behind, heat (emission), coverage
 * The particle shader can then relight any sprite from any direction with one weighted sum, in one draw call.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE } from './glsl.js';
import { LayerPacker, loadClips, motionTexture } from './flipbooks.js';

const VOL = 96;

/** Baked clips and their frame counts. They come first, so a layer below CLIP_LAYERS has motion data. */
const CLIPS = [['blast', 16], ['blastB', 16], ['puff', 14], ['column', 10], ['steam', 10], ['flame', 14], ['dust', 12],
  ...[0, 1, 2, 3, 4, 5].map((i) => [`muzzle${i}`, 1]), ...[0, 1, 2, 3, 4, 5].map((i) => [`star${i}`, 1]), ...[0, 1, 2, 3].map((i) => [`splash${i}`, 5])];
const SHAPES = [
  ['glow', 0, 1], ['spark', 1, 1], ['ember', 2, 1], ['ring', 5, 1], ['drop', 6, 2], ['streak', 7, 1], ['ripple', 9, 1],
  ['chip', 10, 4], ['sheet', 11, 2], ['slag', 12, 4], ['tracer', 13, 1], ['melt', 14, 2], ['pool', 15, 1],
];
const WISP_FRAMES = 8;

/** Sprite name -> { base layer, frame count }. */
export const SPRITE = {};
let layers = 0;
const lay = (name, n) => { SPRITE[name] = { base: layers, count: n }; layers += n; };
CLIPS.forEach(([name, n]) => lay(name, n));
export const CLIP_LAYERS = layers;
lay('wisp', WISP_FRAMES);
SHAPES.forEach(([name, , n]) => lay(name, n));
// Single-frame flashes next to each other double as one sprite with six variants.
SPRITE.muzzle = { base: SPRITE.muzzle0.base, count: 6 }; SPRITE.star = { base: SPRITE.star0.base, count: 6 };
/** Decal name -> { base layer, variants }. */
export const DECAL = {};
const DECALS = [['stone', 0, 3], ['metal', 1, 2], ['ceramic', 2, 2], ['wood', 3, 2], ['scorch', 4, 2], ['gouge', 6, 1], ['crater', 7, 2], ['pock', 8, 2], ['bore', 9, 2], ['punch', 10, 2]];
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

const DENSITY_FRAG = /* glsl */`${HEAD}
layout(location = 0) out vec4 o;
uniform sampler3D uNoise;
uniform float uZ, uT;
uniform int uSeed;
${NOISE}
vec2 wisp(vec3 p){
  vec3 off = vec3(float(uSeed) * 0.17, uT * 0.10, uT * 0.16);
  vec3 warp = texture(uNoise, p * 0.28 + off).rgb - 0.5;
  vec4 n = texture(uNoise, p * vec3(0.40, 0.30, 0.40) + warp * 0.55 + off);
  float ridge = pow(1.0 - abs(n.r * 2.0 - 1.0), 2.6) * 0.8 + n.b * 0.55 - 0.34;
  float r = length(p * vec3(1.0, 1.08, 1.0) + warp * 0.6);
  float rho = ridge * smoothstep(0.92, mix(0.10, 0.35, uT), r);
  return vec2(clamp(rho * mix(1.4, 0.75, uT), 0.0, 1.0), 0.6 + 0.6 * n.r);
}

void main(){
  vec3 p = vec3(vUv, uZ) * 2.0 - 1.0;
  vec2 r = wisp(p);
  vec3 w = smoothstep(vec3(1.0), vec3(0.88), abs(p));
  o = vec4(r.x * w.x * w.y * w.z, clamp(r.y * 0.5, 0.0, 1.0), 0.0, 1.0);
}`;

const MARCH_FRAG = /* glsl */`${HEAD}
layout(location = 0) out vec4 oA;
layout(location = 1) out vec4 oB;
uniform sampler3D uVol;
uniform float uSigma;
const int STEPS = 64;
float shade(vec3 p, vec3 dir){
  // Longer strides further out: near occlusion matters most.
  float tau = 0.0, s = 0.035;
  for (int i = 0; i < 6; i++) { p += dir * s; tau += texture(uVol, p).r * s; s *= 1.45; }
  tau *= uSigma * 1.1;
  return exp(-tau) * 0.72 + exp(-tau * 0.22) * 0.28;   // second lobe stands in for multiple scattering
}
void main(){
  vec3 lit1 = vec3(0.0), lit2 = vec3(0.0);
  float trans = 1.0, heat = 0.0, dz = 1.0 / float(STEPS);
  for (int i = 0; i < STEPS; i++) {
    vec3 p = vec3(vUv, 1.0 - (float(i) + 0.5) * dz);
    vec2 v = texture(uVol, p).rg;
    if (v.x < 0.004) continue;
    float a = 1.0 - exp(-v.x * uSigma * dz);
    lit1 += trans * a * vec3(shade(p, vec3(1,0,0)), shade(p, vec3(-1,0,0)), shade(p, vec3(0,1,0)));
    lit2 += trans * a * vec3(shade(p, vec3(0,-1,0)), shade(p, vec3(0,0,1)), shade(p, vec3(0,0,-1)));
    heat += trans * a * v.y * 2.0;
    trans *= 1.0 - a;
    if (trans < 0.004) break;
  }
  float alpha = 1.0 - trans;
  float inv = 1.0 / max(alpha, 1e-3);
  oA = vec4(lit1 * inv, lit2.x * inv);
  oB = vec4(lit2.yz * inv, clamp(heat, 0.0, 1.0), alpha);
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
    // Droplet: lens-like, bright rim opposite the light, small glint.
    vec4 n = N(vec3(p * 0.4 + seed * 7.0, seed));
    float d = r / (0.62 + (n.r - 0.5) * 0.9);
    float a = smoothstep(1.0, 0.86, d);
    float z = sqrt(max(1.0 - d * d, 0.0));
    vec3 nn = normalize(vec3(p / max(r, 1e-3) * min(d, 1.0), z + 0.05));
    float rim = pow(1.0 - z, 1.6);
    float glint = smoothstep(0.93, 0.99, dot(nn, normalize(vec3(-0.35, 0.6, 0.72))));
    oA = vec4(max(-nn.x, 0.0), max(nn.x, 0.0), max(-nn.y, 0.0) + glint * 2.0, max(nn.y, 0.0) * 0.6) * (0.25 + rim);
    oB = vec4(0.12 + glint, 0.30 + rim * 0.7, 0.0, a * (0.55 + 0.45 * rim + glint) * win);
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
    // Spalled pit: black inner hole, dark broken bowl, a pale chipped rim, faint dust halo.
    float k = uKind == 0 ? 1.0 : 1.35;
    float bowlR = (0.48 + lobe * 0.24 + (n.g - 0.5) * 0.34 + (m.g - 0.5) * 0.10) * k;
    float bowl = smoothstep(bowlR, bowlR * 0.35, r), hole = smoothstep(0.15, 0.06, r + (m.r - 0.5) * 0.08);
    float h = -bowl * (0.55 + 0.4 * m.g) - hole * 0.5;
    float rim = smoothstep(0.02, 0.22, bowl) * smoothstep(0.62, 0.30, bowl) * smoothstep(0.30, 0.55, m.g + 0.2 * n.r);
    float fresh = mix(0.20 + 0.24 * m.g, 1.95, rim) * mix(1.0, 0.18, hole);
    float dust = smoothstep(0.98, 0.42, r + (n.r - 0.5) * 0.5) * (0.35 + 1.1 * m.r) * 0.75;
    return vec3(h, mix(1.75, fresh, smoothstep(0.0, 0.12, bowl)), max(smoothstep(0.0, 0.10, bowl), dust));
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

function decalTarget(size, depth) {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, depth, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
  rt.texture.anisotropy = 8; rt.texture.mipmapsAutoUpdate = false;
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
export async function bakeAtlas(renderer) {
  const quad = new FullScreenQuad(), saved = { target: renderer.getRenderTarget(), auto: renderer.autoClear };
  const draw = (mat, target, layer) => { quad.material = mat; renderer.setRenderTarget(target, layer); quad.render(renderer); };

  const noise = volumeTarget(64, THREE.RepeatWrapping);
  const mNoise = pass(NOISE_FRAG, { uZ: { value: 0 } });
  const packer = new LayerPacker(renderer, layers), vol = volumeTarget(VOL, THREE.ClampToEdgeWrapping);
  const mDensity = pass(DENSITY_FRAG, { uNoise: { value: noise.texture }, uZ: { value: 0 }, uT: { value: 0 }, uSeed: { value: 5 } });
  const mMarch = pass(MARCH_FRAG, { uVol: { value: vol.texture }, uSigma: { value: 5.5 } });
  const mShape = pass(SHAPE_FRAG, { uNoise: { value: noise.texture }, uKind: { value: 0 }, uIndex: { value: 0 } });
  const mDecal = pass(DECAL_FRAG, { uNoise: { value: noise.texture }, uKind: { value: 0 }, uIndex: { value: 0 } });

  // The shaders compile side by side while the clips download, instead of one after another at their first draw.
  const [clips] = await Promise.all([loadClips(CLIPS), precompile(renderer, noise, [mNoise, mDensity, mMarch, mShape, mDecal, ...packer.materials])]);
  renderer.autoClear = false;
  for (let z = 0; z < 64; z++) { mNoise.uniforms.uZ.value = (z + 0.5) / 64; draw(mNoise, noise, z); }

  CLIPS.forEach(([name, n], i) => packer.addClip(clips.images[i], n, SPRITE[name].base));

  for (let f = 0; f < WISP_FRAMES; f++) {
    mDensity.uniforms.uT.value = f / (WISP_FRAMES - 1);
    for (let z = 0; z < VOL; z++) { mDensity.uniforms.uZ.value = (z + 0.5) / VOL; draw(mDensity, vol, z); }
    packer.add(mMarch, SPRITE.wisp.base + f);
  }

  for (const [name, kind, n] of SHAPES) for (let i = 0; i < n; i++) {
    mShape.uniforms.uKind.value = kind; mShape.uniforms.uIndex.value = i;
    packer.add(mShape, SPRITE[name].base + i);
  }
  const sprites = packer.finish();

  const decals = decalTarget(256, decalLayers);
  for (const [name, kind, n] of DECALS) for (let i = 0; i < n; i++) {
    mDecal.uniforms.uKind.value = kind; mDecal.uniforms.uIndex.value = i;
    const layer = DECAL[name].base + i;
    if (layer === decalLayers - 1) decals.texture.mipmapsAutoUpdate = true;
    draw(mDecal, decals, layer);
  }

  renderer.setRenderTarget(saved.target);
  renderer.autoClear = saved.auto;
  for (const m of [mNoise, mDensity, mMarch, mShape, mDecal]) m.dispose();
  vol.dispose(); quad.dispose();
  const motion = motionTexture(clips, CLIPS);
  return {
    a: sprites.a, b: sprites.b, motion, decals: decals.texture, noise: noise.texture,
    /** How far gas moves per frame at full scale, per clip: [first layer, sprite widths]. */
    reach: CLIPS.map(([name]) => [SPRITE[name].base, clips.info.clips[name].reach]),
    dispose() { sprites.dispose(); motion.dispose(); decals.dispose(); noise.dispose(); },
  };
}
