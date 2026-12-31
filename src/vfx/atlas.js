/**
 * Sprite atlases, generated on the GPU once at load.
 *
 * Smoke, fire, dust and wisps are real volumes: each flipbook frame is baked to a small 3D density field, then
 * ray-marched once for the view and once per light axis. The result is a "six-way" sprite:
 *   A.rgba = light arriving from sprite right, left, up, down
 *   B.rgba = light from the viewer side, light from behind, heat (emission), coverage
 * The particle shader can then relight any sprite from any direction with one weighted sum. Flat shapes (sparks,
 * flashes, chips, droplets) are drawn into the same layout so everything goes through one draw call.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE } from './glsl.js';

const SIZE = 256;
const VOL = 96;

/** Sprite name -> { base layer, frame count }. Volumes first, flat shapes after. */
export const SPRITE = {};
const VOLUMES = [['billow', 0, 24, 3], ['billowB', 0, 24, 11], ['wisp', 1, 16, 5], ['flame', 2, 16, 7], ['jet', 3, 16, 9],
  ['dust', 4, 16, 13], ['splash', 5, 12, 17]];
const SHAPES = [
  ['glow', 0, 1], ['spark', 1, 1], ['ember', 2, 1], ['star', 3, 4], ['side', 4, 4], ['ring', 5, 1], ['drop', 6, 2],
  ['streak', 7, 1], ['ripple', 9, 1], ['chip', 10, 4], ['sheet', 11, 2], ['slag', 12, 4], ['tracer', 13, 1], ['melt', 14, 2], ['pool', 15, 1],
];
let layers = 0;
for (const [name, , n] of [...VOLUMES, ...SHAPES]) { SPRITE[name] = { base: layers, count: n }; layers += n; }

/** Decal name -> { base layer, variants }. */
export const DECAL = {};
const DECALS = [['stone', 0, 3], ['metal', 1, 2], ['ceramic', 2, 2], ['wood', 3, 2], ['scorch', 4, 2], ['gouge', 6, 1], ['crater', 7, 2]];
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
uniform int uKind, uSeed;
${NOISE}
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }

vec2 billow(vec3 p, bool dusty){
  float open = 1.0 - exp(-3.2 * uT);
  float R = mix(0.66, 0.90, open);
  float d = length(p) - R * 0.62;
  for (int i = 0; i < 14; i++) {
    vec3 h = hash1(i, uint(uSeed)), g = hash1(i + 40, uint(uSeed));
    // Lobes sit on a jittered spiral, so the ball stays full from every side without looking regular.
    float y = 1.0 - (float(i) + 0.5) / 7.0, a = float(i) * 2.39996 + float(uSeed);
    vec3 dir = normalize(vec3(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y)) + (h - 0.5) * 0.7);
    d = smin(d, length(p - dir * R * mix(0.40, 0.66, g.x)) - R * mix(0.24, 0.42, g.y), 0.09);
  }
  // Noise drifts inward relative to the surface, which reads as the skin rolling outward.
  vec3 off = vec3(float(uSeed) * 0.137, float(uSeed) * 0.291, 0.0);
  vec3 q = p * (0.62 - 0.16 * open) + off;
  vec4 n = texture(uNoise, q), m = texture(uNoise, q * 2.3 + n.rgb * 0.10 + 0.31);
  float crease = 1.0 - n.g;
  d -= (n.g - 0.46) * 0.42 + (n.r - 0.5) * 0.30 + (m.g - 0.45) * 0.17 + (m.b - 0.5) * 0.10 + (m.a - 0.45) * 0.055;
  float edge = dusty ? mix(0.40, 0.62, uT) : mix(0.045, 0.20, uT);
  float rho = smoothstep(dusty ? 0.06 : 0.0, -edge, d);
  // Dust is a cloud of grains, not a skin: no hard outline, uneven all the way through.
  if (dusty) rho = pow(rho, 1.5) * (0.35 + 1.1 * n.b) * (0.6 + 0.8 * m.g);
  float frayed = texture(uNoise, p * 0.9 + off + vec3(0.0, -uT * 0.2, 0.4)).b;
  rho = clamp(rho - max(0.0, uT - 0.15) * 1.55 * smoothstep(0.72, 0.30, frayed), 0.0, 1.0);
  // Hot everywhere at first, then only deep inside and in the creases.
  float cool = uT * 2.4;
  float heat = smoothstep(-0.10 + cool * 0.1, -0.34, d - (crease - 0.5) * 0.34);
  // Cool skin over hot creases: that contrast is what makes a fireball look dense.
  // Folded ridges break the creases up; lumps alone would leave dark round cells.
  float fold = 1.0 - abs(m.b * 2.0 - 1.0) * 1.8, vein = smoothstep(0.42, 0.76, crease * 0.45 + fold * 0.30 + n.b * 0.28);
  heat = mix(0.62 + 0.38 * vein, heat * (0.12 + 0.95 * vein), clamp(cool, 0.0, 1.0));
  return vec2(rho, heat);
}

vec2 wisp(vec3 p){
  vec3 off = vec3(float(uSeed) * 0.17, uT * 0.10, uT * 0.16);
  vec3 warp = texture(uNoise, p * 0.28 + off).rgb - 0.5;
  vec4 n = texture(uNoise, p * vec3(0.40, 0.30, 0.40) + warp * 0.55 + off);
  float ridge = pow(1.0 - abs(n.r * 2.0 - 1.0), 2.6) * 0.8 + n.b * 0.55 - 0.34;
  float r = length(p * vec3(1.0, 1.08, 1.0) + warp * 0.6);
  float rho = ridge * smoothstep(0.92, mix(0.10, 0.35, uT), r);
  return vec2(clamp(rho * mix(1.4, 0.75, uT), 0.0, 1.0), 0.6 + 0.6 * n.r);
}

vec2 flame(vec3 p){
  float y = p.y * 0.5 + 0.5;
  vec3 s = vec3(p.x * 0.5, p.y * 0.36 - uT, p.z * 0.5) + float(uSeed) * 0.13;
  vec3 warp = (texture(uNoise, s * vec3(1.0, 1.0, 1.0)).rgb - 0.5);
  vec4 n = texture(uNoise, vec3(p.x * 0.9, p.y * 0.45 - uT, p.z * 0.9) + warp * 0.22 + 0.37);
  vec2 c = p.xz + warp.xz * 0.95 * y;
  // Widest at the foot: a flame stands on its fuel, it does not hang from a point.
  float R = 0.52 * mix(0.86, 1.0, smoothstep(0.0, 0.18, y)) * pow(max(1.0 - y, 0.0), 0.72) + 0.03;
  float d = length(c) - R - (n.g - 0.52) * 0.62 * (0.25 + y) - (n.a - 0.45) * 0.10;
  float rho = smoothstep(0.02, -0.13, d) * smoothstep(0.02, 0.20, y + (n.b - 0.5) * 0.34 + (n.a - 0.45) * 0.16);
  float heat = mix(1.15, 0.55, y) * smoothstep(0.03, -0.20, d) + 0.12;
  return vec2(rho, heat);
}

vec2 jet(vec3 p){
  float reach = mix(0.45, 1.92, 1.0 - exp(-4.2 * uT));
  float y = (p.y + 1.0) / reach;
  float ang = atan(p.z, p.x);
  vec3 off = vec3(float(uSeed) * 0.21, -uT * 0.55, 0.0);
  // Fingers: noise that depends on direction from the nozzle, so the plume breaks into separate throws.
  vec3 dir = normalize(vec3(p.x, (p.y + 1.05) * 0.55, p.z));
  float finger = texture(uNoise, dir * 0.55 + float(uSeed) * 0.31).r;
  vec4 n = texture(uNoise, p * 0.62 + off);
  float len = mix(0.45, 1.12, smoothstep(0.30, 0.70, finger));
  float R = 0.045 + 0.46 * pow(max(y, 0.0), 0.85) * reach * 0.52;
  float d = max(length(p.xz) - R, (y - len) * 0.6) - (n.g - 0.48) * 0.34 * (0.15 + y) - (n.a - 0.45) * 0.12 * (0.2 + y);
  float rho = smoothstep(0.0, -mix(0.06, 0.22, uT), d) * smoothstep(-0.98, -0.93, p.y);
  rho *= smoothstep(uT * 1.25 - 0.55, uT * 1.25 - 0.10, y + 0.12);
  rho = clamp(rho - uT * uT * 1.25 * smoothstep(0.70, 0.32, n.b), 0.0, 1.0);
  return vec2(rho, 1.1 - y * 0.8);
}

/** Splash crown: a thin flared wall that climbs, splits into fingers, and sheds beads. */
vec2 crown(vec3 p){
  float y = p.y * 0.5 + 0.5, a = atan(p.z, p.x), r = length(p.xz);
  vec2 c = vec2(cos(a), sin(a));
  vec4 f = texture(uNoise, vec3(c * 0.34, uT * 0.10) + 0.13), g = texture(uNoise, vec3(c * 0.80, y * 0.35 - uT * 0.45) + 0.41);
  vec4 b = texture(uNoise, p * 0.95 + vec3(0.0, -uT * 0.3, 0.2));
  float rise = sin(3.14159 * min(uT * 0.86 + 0.14, 1.0));
  float top = rise * mix(0.12, 0.80, smoothstep(0.30, 0.74, f.r * 0.6 + g.b * 0.4));
  float wall = mix(0.13, 0.46, sqrt(uT)) + y * (0.20 + 0.45 * uT) + (f.b - 0.5) * 0.24;
  float k = clamp(y / max(top, 0.02), 0.0, 1.5);
  float thick = mix(0.075, 0.020, min(k, 1.0)) * (1.0 - 0.5 * uT);
  float rho = smoothstep(thick, thick * 0.2, abs(r - wall)) * smoothstep(1.05, 0.80, k);
  rho *= mix(1.0, smoothstep(0.44, 0.60, g.g), smoothstep(0.15, 0.75, k + uT * 0.55));
  // Beads fly ahead of the lip.
  float shell = smoothstep(0.20, 0.0, abs(r - wall * 1.08)) * smoothstep(top * 1.7 + 0.10, top * 0.5, y) * smoothstep(0.03, 0.12, y);
  rho = max(rho, smoothstep(0.68, 0.78, b.a) * shell * smoothstep(0.05, 0.25, uT));
  float foam = smoothstep(0.10, 0.0, y) * smoothstep(wall + 0.10, wall - 0.10, r) * (0.3 + g.r) * 0.7;
  // Seen from above the foot is the near half of an ellipse, not a straight line.
  float q = clamp(p.x / (wall + 0.06), -1.0, 1.0), rim = 0.20 * (1.0 - sqrt(1.0 - q * q));
  float foot = smoothstep(rim, rim + 0.10, y + (b.r - 0.5) * 0.10);
  return vec2(max(rho, foam) * foot * smoothstep(1.0, 0.55, uT), 0.0);
}

void main(){
  vec3 p = vec3(vUv, uZ) * 2.0 - 1.0;
  vec2 r = uKind == 0 ? billow(p, false) : uKind == 1 ? wisp(p) : uKind == 2 ? flame(p) : uKind == 3 ? jet(p) : uKind == 4 ? billow(p, true) : crown(p);
  vec3 w = smoothstep(vec3(1.0), vec3(0.88), abs(p));
  if (uKind == 3 || uKind == 5) w.y = smoothstep(1.0, 0.88, p.y);   // these stand on the lower edge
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
uniform float uT;
${NOISE}
vec4 N(vec3 p){ return texture(uNoise, p); }
float seed;

/** Six-way response of an opaque surface with normal n. */
void surface(vec3 n, float ao, float heat, float alpha){
  oA = vec4(max(n.x, 0.0), max(-n.x, 0.0), max(n.y, 0.0), max(-n.y, 0.0)) * ao;
  oB = vec4(max(n.z, 0.0) * ao, 0.12 * ao, heat, alpha);
}
void emissive(float heat){ oA = vec4(0.0); oB = vec4(0.0, 0.0, clamp(heat, 0.0, 1.0), 0.0); }

float height(vec2 p, float s){ return N(vec3(p, s)).r * 0.65 + N(vec3(p * 2.1, s + 0.4)).g * 0.35; }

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
  } else if (uKind == 3) {
    // Muzzle star seen from the front: a few uneven gas jets, ragged at the edge, with a small solid core.
    int petals = 4 + (uIndex * 3) % 3;
    float a = th / 6.2831853 * float(petals) + hash1(uIndex, 5u).x;
    float id = floor(a), f = abs(fract(a) - 0.5) * 2.0;
    vec3 h = hash1(int(mod(id, float(petals))) + uIndex * 9, 17u);
    vec4 n = N(vec3(p * 0.55 + seed * 3.0, seed));
    vec4 m = N(vec3(p * 1.5 + n.rg * 0.25, seed + 0.3));
    float len = mix(0.38, 0.98, h.x), wide = mix(0.45, 0.9, h.y);
    float reach = len * pow(max(1.0 - f * wide, 0.0), 1.7) + 0.13;
    float q = r / reach + (n.g - 0.5) * 0.75 + (m.g - 0.5) * 0.45 * smoothstep(0.05, 0.5, r);
    float body = smoothstep(1.02, 0.25, q);
    float hot = smoothstep(0.62, 0.05, q) + smoothstep(0.20, 0.04, r);
    emissive((body * 0.42 * (0.55 + 0.9 * m.r) + hot * 0.62) * win);
  } else if (uKind == 4) {
    // Side view of the gas jet: nozzle at the bottom centre, a pinch, then a ragged ball that tears off.
    float y = p.y * 0.5 + 0.5;
    vec4 n = N(vec3(p.x * 0.55, p.y * 0.42 + seed * 5.0, seed));
    vec4 m = N(vec3(p.x * 1.3, p.y * 0.95 + seed * 3.0, seed + 0.5) + n.rgb * 0.12);
    float reach = mix(0.72, 0.96, hash1(uIndex, 9u).x);
    float prof = 0.10 + 0.13 * smoothstep(0.16, 0.0, y) + 0.40 * sin(3.14159 * clamp(pow(y / reach, 0.85), 0.0, 1.0));
    prof *= smoothstep(reach + 0.03, reach * 0.55, y);
    float q = abs(p.x + (n.r - 0.5) * 0.7 * y) / max(prof, 1e-3) + (n.g - 0.5) * 1.3 * y + (m.g - 0.5) * 0.9 * y;
    float body = smoothstep(1.05, 0.3, q);
    float hot = smoothstep(0.75, 0.0, q) * smoothstep(0.75, 0.05, y);
    emissive((body * 0.45 * (0.5 + m.r) + hot * 0.75) * smoothstep(0.0, 0.025, y) * smoothstep(reach * 0.94, reach * 0.62, y + (m.b - 0.5) * 0.25) * win);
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
    // Arms and lobes differ per variant, so no two splats share an outline.
    vec2 c = vec2(cos(th), sin(th));
    float arm = N(vec3(c * 0.55 + seed * 9.0, seed)).r - 0.5, d = r - 0.52 - (n.r - 0.5) * 0.8 - arm * 1.1;
    float body = smoothstep(0.03, -0.05, d);
    float seam = (smoothstep(0.38, 0.20, m.g) + 0.4 * smoothstep(0.62, 0.80, n.b)) * smoothstep(0.0, -0.30, d);
    float e = 0.03;
    vec2 grad = vec2(N(vec3((p + vec2(e, 0)) * 0.42 + n.rg * 0.10, seed + 0.2)).g - m.g, N(vec3((p + vec2(0, e)) * 0.42 + n.rg * 0.10, seed + 0.2)).g - m.g) / e;
    // Domed: the rim rolls over, which reads as thickness.
    surface(normalize(vec3(-grad * 0.5 + c * 1.5 * smoothstep(-0.26, 0.0, d), 1.0)), 0.6 + 0.6 * m.g, body * (0.06 + seam * 0.85), body);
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
    // Spalled pit: steep inner hole, broken conchoidal bowl, pale fresh rock, faint dust halo.
    float k = uKind == 0 ? 1.0 : 1.35;
    float bowlR = (0.40 + lobe * 0.24 + (n.g - 0.5) * 0.34 + (m.g - 0.5) * 0.10) * k;
    float bowl = smoothstep(bowlR, bowlR * 0.35, r), hole = smoothstep(0.15, 0.06, r + (m.r - 0.5) * 0.08);
    float h = -bowl * (0.55 + 0.4 * m.g) - hole * 0.5;
    float fresh = mix(1.30, 1.65, m.g) * mix(1.0, 0.22, hole) * mix(1.0, 0.72, smoothstep(bowlR * 0.65, 0.0, r));
    float dust = smoothstep(0.98, 0.30, r + (n.r - 0.5) * 0.4) * (0.4 + n.r) * 0.34;
    return vec3(h, mix(1.18, fresh, smoothstep(0.0, 0.12, bowl)), max(smoothstep(0.0, 0.10, bowl), dust));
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
    float soot = pow(smoothstep(len, len * 0.10, r), 1.15) * clamp(0.35 + 0.75 * m.r + 0.7 * (n.b - 0.4), 0.0, 1.2);
    float ash = smoothstep(0.26, 0.05, r + (n.g - 0.5) * 0.3);
    return vec3(-ash * 0.1 * m.g, mix(0.07 + 0.12 * m.g, 0.42 + 0.3 * m.g, ash * 0.8), clamp(soot, 0.0, 1.0) * smoothstep(1.0, 0.9, r));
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

function arrayTarget(size, depth, count, aniso) {
  const rt = new THREE.WebGLArrayRenderTarget(size, size, depth, {
    count, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true,
  });
  for (const t of rt.textures) { t.anisotropy = aniso; t.mipmapsAutoUpdate = false; }
  return rt;
}

/** Bakes everything and returns { a, b, decals, noise } textures. */
export function bakeAtlas(renderer) {
  const quad = new FullScreenQuad();
  const saved = { target: renderer.getRenderTarget(), auto: renderer.autoClear };
  renderer.autoClear = false;
  const draw = (mat, target, layer) => {
    quad.material = mat;
    renderer.setRenderTarget(target, layer);
    quad.render(renderer);
  };

  const noise = volumeTarget(64, THREE.RepeatWrapping);
  const mNoise = pass(NOISE_FRAG, { uZ: { value: 0 } });
  for (let z = 0; z < 64; z++) { mNoise.uniforms.uZ.value = (z + 0.5) / 64; draw(mNoise, noise, z); }

  const sprites = arrayTarget(SIZE, layers, 2, 1);
  const vol = volumeTarget(VOL, THREE.ClampToEdgeWrapping);
  const mDensity = pass(DENSITY_FRAG, {
    uNoise: { value: noise.texture }, uZ: { value: 0 }, uT: { value: 0 }, uKind: { value: 0 }, uSeed: { value: 0 },
  });
  const mMarch = pass(MARCH_FRAG, { uVol: { value: vol.texture }, uSigma: { value: 1 } });
  const SIGMA = [30, 5.5, 13, 17, 9, 26];   // optical depth across the sprite, per volume kind
  for (const [name, kind, frames, seed] of VOLUMES) {
    const u = mDensity.uniforms;
    u.uKind.value = kind; u.uSeed.value = seed;
    mMarch.uniforms.uSigma.value = SIGMA[kind];
    for (let f = 0; f < frames; f++) {
      // The flame loops, so its last frame must lead back into the first.
      u.uT.value = kind === 2 ? f / frames : f / (frames - 1);
      for (let z = 0; z < VOL; z++) { u.uZ.value = (z + 0.5) / VOL; draw(mDensity, vol, z); }
      draw(mMarch, sprites, SPRITE[name].base + f);
    }
  }

  const mShape = pass(SHAPE_FRAG, {
    uNoise: { value: noise.texture }, uKind: { value: 0 }, uIndex: { value: 0 }, uT: { value: 0 },
  });
  const last = layers - 1;
  for (const [name, kind, n] of SHAPES) {
    for (let i = 0; i < n; i++) {
      mShape.uniforms.uKind.value = kind; mShape.uniforms.uIndex.value = i; mShape.uniforms.uT.value = i / Math.max(n - 1, 1);
      const layer = SPRITE[name].base + i;
      if (layer === last) for (const t of sprites.textures) t.mipmapsAutoUpdate = true;
      draw(mShape, sprites, layer);
    }
  }

  const decals = arrayTarget(256, decalLayers, 1, 8);
  const mDecal = pass(DECAL_FRAG, { uNoise: { value: noise.texture }, uKind: { value: 0 }, uIndex: { value: 0 } });
  for (const [name, kind, n] of DECALS) {
    for (let i = 0; i < n; i++) {
      mDecal.uniforms.uKind.value = kind; mDecal.uniforms.uIndex.value = i;
      const layer = DECAL[name].base + i;
      if (layer === decalLayers - 1) decals.texture.mipmapsAutoUpdate = true;
      draw(mDecal, decals, layer);
    }
  }

  renderer.setRenderTarget(saved.target);
  renderer.autoClear = saved.auto;
  for (const m of [mNoise, mDensity, mMarch, mShape, mDecal]) m.dispose();
  vol.dispose(); quad.dispose();
  return {
    a: sprites.textures[0], b: sprites.textures[1], decals: decals.texture, noise: noise.texture,
    dispose() { sprites.dispose(); decals.dispose(); noise.dispose(); },
  };
}

