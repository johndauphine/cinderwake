/**
 * Kilnborn surfaces. Takes the shared PBR materials and adds what only these creatures need: rigid skinning from a
 * bone texture, crackle glaze, kintsugi seams that heat up with damage, chipped rims, maker's marks, core glow in
 * the cavities, and the dissolve used when a corpse leaves the field.
 *
 * Per-bone state texel: x damage 0..1, y heat 0..1.5, z dissolve 0..1, w molten level (belly charge, pours).
 */
import * as THREE from 'three';
import { MATS } from './kit.js';

/** Used while the materials system is missing; otherwise its material supplies these. */
const FALLBACK = {
  white: { name: 'ceramicWhite', color: 0xd9d6c8, roughness: 0.3, metalness: 0 },
  celadon: { name: 'ceramicCeladon', color: 0x9fb8a6, roughness: 0.26, metalness: 0 },
  armature: { name: 'darkArmature', color: 0x3a3b3b, roughness: 0.52, metalness: 0.9 },
  iron: { name: 'blackIron', color: 0x2a2c2d, roughness: 0.62, metalness: 0.85 },
  brass: { name: 'brass', color: 0xa8803f, roughness: 0.36, metalness: 1 },
  molten: { name: 'moltenSlag', color: 0x17110e, roughness: 0.85, metalness: 0.1 },
};
const KIND = { white: 0, celadon: 0, armature: 1, iron: 1, brass: 1, molten: 2 };

/** Tileable texture: R distance to large cracks, G distance to fine crackle, B soft noise, A fine grain. */
function crackleTexture(size = 1024) {
  const data = new Uint8Array(size * size * 4);
  const h = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const lattice = (n, seed) => { const a = new Float32Array(n * n); for (let i = 0; i < n * n; i++) a[i] = h(i % n, Math.floor(i / n), seed); return a; };
  const lat = [[4, 1], [8, 2], [16, 3], [32, 4], [64, 5], [128, 6], [256, 7]].map(([n, s]) => ({ n, a: lattice(n, s) }));
  const val = ({ n, a }, x, y) => {
    const fx = x * n, fy = y * n, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), i0 = i % n, i1 = (i + 1) % n, j0 = (j % n) * n, j1 = ((j + 1) % n) * n;
    return (a[j0 + i0] * (1 - s) + a[j0 + i1] * s) * (1 - t) + (a[j1 + i0] * (1 - s) + a[j1 + i1] * s) * t;
  };
  const cells = (n, seed) => {
    const p = new Float32Array(n * n * 2);
    for (let i = 0; i < n * n; i++) { p[i * 2] = 0.12 + 0.76 * h(i % n, Math.floor(i / n), seed); p[i * 2 + 1] = 0.12 + 0.76 * h(i % n, Math.floor(i / n), seed + 9); }
    return { n, p };
  };
  const edge = ({ n, p }, x, y) => {
    x = (x - Math.floor(x)) * n; y = (y - Math.floor(y)) * n;
    const i = Math.floor(x), j = Math.floor(y);
    let ax = 0, ay = 0, best = 9;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const k = (((j + b + n) % n) * n + ((i + a + n) % n)) * 2, dx = i + a + p[k] - x, dy = j + b + p[k + 1] - y, d = dx * dx + dy * dy;
      if (d < best) { best = d; ax = dx; ay = dy; }
    }
    let e = 9;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
      const k = (((j + b + 2 * n) % n) * n + ((i + a + 2 * n) % n)) * 2, dx = i + a + p[k] - x, dy = j + b + p[k + 1] - y;
      const ex = dx - ax, ey = dy - ay, l = ex * ex + ey * ey;
      if (l > 1e-6) e = Math.min(e, ((ax + dx) * 0.5 * ex + (ay + dy) * 0.5 * ey) / Math.sqrt(l));
    }
    return e;
  };
  const big = cells(5, 21), fine = cells(17, 33);
  for (let j = 0, o = 0; j < size; j++) {
    for (let i = 0; i < size; i++, o += 4) {
      const x = i / size, y = j / size;
      const n0 = val(lat[1], x, y), n1 = val(lat[2], x, y), n2 = val(lat[3], x, y), n3 = val(lat[4], x, y);
      const wx = (n1 - 0.5) * 0.05 + (n2 - 0.5) * 0.022 + (n3 - 0.5) * 0.008;
      const wy = (val(lat[2], y, x) - 0.5) * 0.05 + (val(lat[3], y, x) - 0.5) * 0.022 + (val(lat[4], y, x) - 0.5) * 0.008;
      data[o] = Math.min(255, Math.max(0, edge(big, x + wx, y + wy)) * 510);
      data[o + 1] = Math.min(255, Math.max(0, edge(fine, x + wx * 0.35, y + wy * 0.35)) * 510);
      data[o + 2] = 255 * (val(lat[0], x, y) * 0.42 + n0 * 0.28 + n1 * 0.18 + n2 * 0.12);
      data[o + 3] = 255 * (n3 * 0.4 + val(lat[5], x, y) * 0.35 + val(lat[6], x, y) * 0.25);
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Eight maker's marks, invented for the drowned kilns. R stamped depth, G brushed iron oxide. */
function markTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512);
  g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.lineJoin = 'round';
  const line = (color, w, pts) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const arc = (color, w, x, y, r, a, b) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  for (let k = 0; k < 8; k++) {
    g.save(); g.translate((k % 4) * 256 + 128, Math.floor(k / 4) * 256 + 128); g.scale(0.92, 0.92);
    const stamp = k % 2 === 0, ink = stamp ? '#f00' : '#0f0';
    if (stamp) {
      // Impressed seal: an arch-mouthed kiln over water lines, varied by count and tilt.
      arc(ink, 9, 0, 0, 96, 0, 7);
      arc(ink, 13, 0, 6, 46, Math.PI, 0); line(ink, 13, [[-46, 6], [-46, 34]]); line(ink, 13, [[46, 6], [46, 34]]);
      for (let i = 0; i < 1 + k / 2; i++) line(ink, 9, [[-58 + i * 9, 48 + i * 13], [58 - i * 9, 48 + i * 13]]);
      g.fillStyle = ink; g.beginPath(); g.arc(0, -8 - k, 9, 0, 7); g.fill();
    } else {
      // Brushed batch tally in iron oxide.
      for (let i = 0; i < 2 + (k >> 1); i++) line(ink, 17 - i * 2, [[-70 + i * 26, -60 + i * 5], [-60 + i * 25, 0], [-74 + i * 27, 58 - i * 4]]);
      line(ink, 12, [[-92, 20 - k * 3], [0, 6], [88, -22 + k * 2]]);
      arc(ink, 10, 62, 46, 17, 0.4, 6);
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

const VERT_PARS = /* glsl */`
attribute float aBone; attribute float aRow; attribute vec4 aPaint; attribute vec2 aMark;
uniform highp sampler2D tBones;
varying vec3 vKPos; varying vec3 vKNor; varying vec4 vKPaint; varying vec4 vKState; varying vec2 vKMark; varying float vKTemper;
mat4 kbMat; vec4 kbState;
void kbLoad() {
  int c = int(aBone + 0.5) * 4, r = int(aRow + 0.5);
  vec4 a = texelFetch(tBones, ivec2(c, r), 0), b = texelFetch(tBones, ivec2(c + 1, r), 0), d = texelFetch(tBones, ivec2(c + 2, r), 0);
  kbMat = mat4(a.x, b.x, d.x, 0.0, a.y, b.y, d.y, 0.0, a.z, b.z, d.z, 0.0, a.w, b.w, d.w, 1.0);
  kbState = texelFetch(tBones, ivec2(c + 3, r), 0);
}
`;

const FRAG_PARS = /* glsl */`
varying vec3 vKPos; varying vec3 vKNor; varying vec4 vKPaint; varying vec4 vKState; varying vec2 vKMark; varying float vKTemper;
uniform sampler2D tCrackle; uniform sampler2D tMarks; uniform float uKTime;
vec4 kTri(vec3 p, vec3 w) { return texture2D(tCrackle, p.zy) * w.x + texture2D(tCrackle, p.xz) * w.y + texture2D(tCrackle, p.xy) * w.z; }
/** Below zero where a wreck has burned away. lo and hi are the two scales of crackle noise, z how far it has gone. */
float kBurn(float lo, float hi, float z) { return smoothstep(0.3, 0.7, lo * 0.55 + hi * 0.45) - z * 1.15 + 0.1; }
/** Furnace colours only: dull red, orange, straw. */
vec3 kFire(float t) {
  t = clamp(t, 0.0, 1.6);
  vec3 c = mix(vec3(0.55, 0.018, 0.0015), vec3(1.0, 0.105, 0.008), smoothstep(0.05, 0.5, t));
  c = mix(c, vec3(1.0, 0.42, 0.085), smoothstep(0.5, 1.05, t));
  return c * t * t * (1.0 + t);
}
vec3 kBump(vec3 p, vec3 n, float h) {
  vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}
float kRough, kMetal, kH, kAO, kBare; vec3 kEm;
`;

const FRAG_MAIN = /* glsl */`
kEm = vec3(0.0); kH = 0.0; kRough = roughness; kMetal = metalness; kBare = 0.0;
kAO = vKPaint.y;
#ifdef MT_MAP
  kRough = mtRough; kMetal = mtMetal;
#endif
vec3 kw = pow(abs(normalize(vKNor)), vec3(6.0)); kw /= kw.x + kw.y + kw.z;
vec3 kp = vKPos + vec3(vKPaint.z * 7.3, vKPaint.z * 3.1, vKPaint.z * 5.7);
float kPix = length(fwidth(vKPos));
float kNear = 1.0 / (1.0 + kPix * kPix * 90000.0);
vec4 kLo = kTri(kp * 0.9, kw), kHi = kTri(kp * 4.3, kw);
float kDmg = vKState.x, kHeat = vKState.y;
if (vKState.z > 0.0) {
  float cut = kBurn(kLo.b, kHi.b, vKState.z);
  if (cut < 0.0) discard;
  kEm += kFire(0.75) * smoothstep(0.1, 0.0, cut);
}
#if KILN_KIND == 0
{
  float inner = vKPaint.w, grain = kHi.a;
  vec3 glaze = diffuseColor.rgb;
  // Glaze pools deep in hollows and breaks thin over ridges, where the iron in the body shows through.
  float pool = smoothstep(0.95, 0.35, kAO) + (kLo.b - 0.5) * 0.9;
  glaze *= mix(vec3(1.05, 1.03, 0.98), vec3(0.62, 0.72, 0.7), clamp(pool, 0.0, 1.0) * 0.55);
  glaze = mix(glaze, glaze * vec3(1.02, 0.8, 0.6), smoothstep(0.52, 0.74, kLo.b + (kHi.b - 0.5) * 0.35) * 0.4);
  // Iron specks.
  glaze *= 1.0 - 0.55 * smoothstep(0.73, 0.8, kHi.a) * kNear;
  // Crackle: hairlines stained by soot, dense in patches and absent in others.
  float w = max(0.02, kPix * 9.0);
  float craze = (1.0 - smoothstep(0.0, w + 0.05, kHi.g)) * smoothstep(0.34, 0.62, kLo.b + (kHi.b - 0.5) * 0.3);
  glaze *= 1.0 - craze * mix(0.42, 0.1, clamp(kPix * 160.0, 0.0, 1.0));
  // Soot and slurry run downwards from lips and joints.
  float run = texture2D(tCrackle, vec2(kp.x + kp.z, kp.y * 0.13) * 2.6).b;
  float smoke = smoothstep(0.44, 0.6, kLo.b * 0.7 + kHi.b * 0.3 + (1.0 - kAO) * 0.24);
  float dirt = smoothstep(0.47, 0.62, run) * 0.55 + smoothstep(0.85, 0.25, kAO) * 0.75 + smoke * 0.34;
  glaze = mix(glaze, vec3(0.058, 0.05, 0.043), clamp(dirt, 0.0, 0.92) * 0.8);
  float rough = 0.17 + kLo.b * 0.2 + dirt * 0.34 + craze * 0.12;

  // Chipped lips: coarse stoneware under the glass.
  float wearN = vKPaint.x + (kHi.b - 0.5) * 0.75 + (kLo.b - 0.5) * 0.5 + (grain - 0.5) * 0.25;
  float chip = smoothstep(0.62, 0.68, wearN);
  // Glaze runs thin over an edge before it chips, letting the warm body tint it.
  glaze = mix(glaze, glaze * vec3(0.78, 0.6, 0.43), smoothstep(0.2, 0.62, wearN) * step(0.02, vKPaint.x) * 0.75);
  vec3 clay = mix(vec3(0.40, 0.315, 0.225), vec3(0.24, 0.175, 0.12), kLo.b) * (0.6 + grain * 0.8);
  // The unglazed inside is smoked black near the core.
  clay = mix(clay, vec3(0.05, 0.04, 0.034), inner * clamp(0.45 + 0.8 * kLo.b, 0.0, 0.95));
  kBare = max(chip, smoothstep(0.55, 0.85, inner));
  vec3 col = mix(glaze, clay, kBare);
  rough = mix(rough, 0.86, kBare);
  kH -= chip * 0.0011;
  kH += (grain - 0.5) * mix(0.00022, 0.0011, kBare) * kNear;
  kH += (kHi.b - 0.5) * 0.0016;

  // Mended breaks come with the glaze; damage opens new ones and the core shows through.
  float mend = 0.0;
  #ifdef MT_SEAMS
    mend = smoothstep(0.35, 0.8, mtMetal) * (1.0 - kBare);
    rough = mix(rough, mtRough, mend); kEm += mtEmis * (1.0 - kBare) * (1.0 - inner);
  #endif
  float d = kLo.r;
  float opened = smoothstep(1.0 - kDmg * 1.02, 1.0 - kDmg * 1.02 + 0.2, kLo.b * 0.75 + 0.25 + 0.25 * kDmg) * step(0.001, kDmg);
  float aa = kPix * 3.2;
  float hair = (1.0 - smoothstep(0.0, 0.02 + aa, kHi.r)) * kDmg * step(0.35, kLo.b);
  float wide = mix(0.02, 0.1, kDmg * kDmg) * (0.6 + 0.8 * kHi.b);
  float crack = (1.0 - smoothstep(wide * 0.6, wide + aa, d)) * opened;
  kMetal *= mend;
  kH -= max(crack, hair * 0.6) * 0.004;
  col = mix(col, vec3(0.02, 0.012, 0.01), max(crack, hair * 0.75));
  col *= 1.0 - 0.6 * opened * (1.0 - smoothstep(wide, wide + 0.12, d));
  float flick = 0.86 + 0.14 * sin(uKTime * 3.1 + vKPaint.z * 40.0 + kLo.b * 9.0);
  float vein = 1.0 - smoothstep(0.0, wide * 0.8 + aa, d);
  kEm += kFire((0.35 + 0.85 * vein) * (0.45 + 0.75 * kDmg) * flick * min(kHeat, 1.3)) * crack * 2.6;
  kEm += kFire(0.75 * kDmg * kHeat) * hair * 0.9;

  // Maker's marks.
  if (vKMark.x > 0.0 && vKMark.x < 1.0 && vKMark.y > 0.0 && vKMark.y < 1.0) {
    float cell = floor(vKPaint.z * 7.99);
    vec2 m = texture2D(tMarks, (vec2(vKMark.x, vKMark.y) + vec2(mod(cell, 4.0), floor(cell / 4.0))) * vec2(0.25, 0.5)).rg;
    float s = smoothstep(0.3, 0.7, m.r), b = smoothstep(0.25, 0.8, m.g - (grain - 0.5) * 0.9);
    col = mix(col, col * vec3(0.3, 0.34, 0.33), s * (1.0 - kBare));
    col = mix(col, vec3(0.085, 0.036, 0.018), b * 0.86 * (1.0 - kBare));
    kH -= m.r * 0.0022;
  }
  // Core light caught by the raw inside.
  kEm += kFire(0.8 * kHeat) * inner * smoothstep(0.55, 0.0, kAO) * 0.22 * (0.4 + kLo.b);
  diffuseColor.rgb = col;
  kRough = rough;
}
#elif KILN_KIND == 1
{
  float grain = kHi.a;
  vec3 col = diffuseColor.rgb * (0.7 + 0.6 * kLo.b);
  float rough = kRough * (0.78 + 0.5 * kHi.b);
  // Casting scale, oil in the hollows, rust that bleeds from them, bright metal where parts rub.
  float rub = smoothstep(0.48, 0.66, vKPaint.x + (kHi.b - 0.5) * 0.7);
  float rust = smoothstep(0.52, 0.72, kLo.b + (1.0 - kAO) * 0.28 + (kHi.b - 0.5) * 0.4) * (1.0 - rub);
  #ifdef KILN_BRASS
    col = mix(col, vec3(0.05, 0.13, 0.105), rust * 0.62); kMetal = mix(kMetal, 0.2, rust * 0.62);
    col = mix(col, vec3(0.86, 0.6, 0.27), rub * 0.8);
  #else
    col = mix(col, vec3(0.13, 0.046, 0.018) * (0.6 + grain), rust * 0.6); kMetal = mix(kMetal, 0.1, rust * 0.7);
    col = mix(col, vec3(0.36, 0.35, 0.33), rub * 0.85);
  #endif
  rough = mix(rough, 0.9, rust * 0.6); rough = mix(rough, 0.27, rub * 0.8);
  float oil = smoothstep(0.62, 0.3, kAO) * smoothstep(0.42, 0.6, kHi.b);
  col *= 1.0 - 0.45 * oil; rough = mix(rough, 0.22, oil * 0.7);
  kH += (grain - 0.5) * 0.0009 * kNear * (1.0 - rub) + (kHi.b - 0.5) * 0.0018;
  // Parts next to the core are lit by it from below, never evenly.
  kEm += kFire(0.62 * kHeat) * smoothstep(0.42, 0.0, kAO) * (0.25 + 0.75 * kLo.b) * 0.4;
  diffuseColor.rgb = col; kRough = rough;
}
#else
{
  // Slag: dark crust plates drifting on bright metal.
  vec3 q = kp * 2.1 + vec3(0.0, -uKTime * 0.018 * kHeat, uKTime * 0.011 * kHeat);
  vec4 f = kTri(q + (kLo.b - 0.5) * 0.3, kw), f2 = kTri(q * 2.7 + 3.7, kw);
  float t = clamp(kHeat, 0.0, 1.5) * (0.72 + 0.28 * f.b) + vKState.w * 0.25;
  float open = mix(0.08, 0.46, smoothstep(0.15, 1.3, t));
  float bright = 1.0 - smoothstep(open * 0.35, open, f.r + (f2.r - 0.3) * 0.32);
  float facing = clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0.0, 1.0);
  float temp = t * mix(0.24, 0.98, bright) * mix(0.72, 1.0, facing);
  kEm += kFire(temp) * 1.15;
  diffuseColor.rgb = mix(vec3(0.022, 0.018, 0.016), vec3(0.06, 0.03, 0.02), f.b);
  kH += (1.0 - bright) * 0.006 + (kHi.a - 0.5) * 0.0015;
  kRough = 0.72 + 0.2 * kHi.b; kMetal = 0.0; kAO = mix(1.0, kAO, 0.5);
}
#endif
`;

function insert(src, chunk, code, before = false) {
  const tag = `#include <${chunk}>`;
  if (!src.includes(tag)) return src;
  return src.replace(tag, before ? `${code}\n${tag}` : `${tag}\n${code}`);
}

function skin(shader, tBones) {
  shader.uniforms.tBones = tBones;
  let v = insert(shader.vertexShader, 'common', VERT_PARS);
  v = insert(v, 'beginnormal_vertex', `
    vKNor = objectNormal; objectNormal = mat3(kbMat) * objectNormal;
    #ifdef USE_TANGENT
      objectTangent = mat3(kbMat) * objectTangent;
    #endif`);
  // Done right before projection so that any object-space work in the base material sees the rest pose.
  v = insert(v, 'project_vertex', `
    vKPos = position; vKPaint = aPaint; vKState = kbState; vKMark = aMark;
    transformed = (kbMat * vec4(transformed, 1.0)).xyz;`, true);
  shader.vertexShader = v.replace('void main() {', 'void main() {\n  kbLoad();');
}

export function createSurfaces(ctx) {
  const shared = { tCrackle: { value: crackleTexture() }, tMarks: { value: markTexture() }, uKTime: { value: 0 } };
  const lib = ctx.systems.materials;

  function material(slot, tBones) {
    const f = FALLBACK[slot];
    // The core animates its own heat, so the library's glow is switched off here.
    const base = lib && !lib.stub ? lib.get(f.name, slot === 'molten' ? { heat: 0 } : {}) : null;
    const m = base ? base.clone() : new THREE.MeshStandardMaterial({ color: f.color, roughness: f.roughness, metalness: f.metalness });
    const chain = base ? base.onBeforeCompile : null;
    const key = base ? base.customProgramCacheKey() : 'plain';
    m.name = `kiln_${slot}`;
    m.userData.kiln = true;
    m.defines = { ...(m.defines || {}), KILN_KIND: KIND[slot] };
    if (slot === 'brass') m.defines.KILN_BRASS = 1;
    m.emissive?.set(0x000000);
    m.onBeforeCompile = (shader, renderer) => {
      chain?.call(base, shader, renderer);
      Object.assign(shader.uniforms, shared);
      skin(shader, tBones);
      let s = insert(shader.fragmentShader, 'common', FRAG_PARS);
      // The library's glaze already carries mended breaks. Here every bone heats its own, and only in stretches.
      if (KIND[slot] === 0) s = s.replace('float heat = mtMisc.y;', 'float heat = clamp(vKState.y * 0.72 + vKState.x * 0.2, 0.0, 0.95) * smoothstep(-0.25, 0.3, lo.b * 2.0 - 1.0 + mi.b);');
      s = insert(s, 'color_fragment', FRAG_MAIN);
      s = insert(s, 'roughnessmap_fragment', 'roughnessFactor = kRough;');
      s = insert(s, 'metalnessmap_fragment', 'metalnessFactor = kMetal;');
      s = insert(s, 'normal_fragment_maps', 'normal = kBump(-vViewPosition, normal, kH);');
      s = insert(s, 'emissivemap_fragment', 'totalEmissiveRadiance = kEm;');
      s = insert(s, 'aomap_fragment', `
        reflectedLight.indirectDiffuse *= kAO; reflectedLight.indirectSpecular *= mix(kAO, 1.0, 0.15);
        reflectedLight.directDiffuse *= mix(1.0, kAO, 0.45); reflectedLight.directSpecular *= mix(1.0, kAO, 0.6);`);
      shader.fragmentShader = s;
    };
    m.customProgramCacheKey = () => `kiln:${slot}:${key}`;
    return m;
  }

  function depth(tBones, distance = false) {
    const m = distance ? new THREE.MeshDistanceMaterial() : new THREE.MeshDepthMaterial();
    m.onBeforeCompile = (shader) => {
      skin(shader, tBones);
      // A wreck's shadow thins out with it: a dither that the shadow filter blurs into a fade.
      shader.fragmentShader = `varying vec4 vKState;\n${shader.fragmentShader}`.replace('void main() {', `void main() {
        if (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) < vKState.z * 1.3) discard;`);
    };
    m.customProgramCacheKey = () => `kiln:${distance ? 'distance' : 'depth'}`;
    return m;
  }

  /** Normal and motion for the render system's prepass, from this frame's and last frame's poses. */
  function prepass(tBones, tPrev) {
    const m = new THREE.ShaderMaterial({
      uniforms: { tBones, tPrev, tCrackle: shared.tCrackle },
      vertexShader: `${VERT_PARS}
        uniform highp sampler2D tPrev; uniform mat4 cwPrevVP; uniform mat4 cwProj;
        varying vec3 vN; varying vec3 vCur; varying vec3 vWas;
        void main() {
          kbLoad();
          int c = int(aBone + 0.5) * 4, r = int(aRow + 0.5);
          vec4 a = texelFetch(tPrev, ivec2(c, r), 0), b = texelFetch(tPrev, ivec2(c + 1, r), 0), d = texelFetch(tPrev, ivec2(c + 2, r), 0), p = vec4(position, 1.0);
          vKPos = position; vKNor = normal; vKPaint = aPaint; vKState = kbState;
          vN = normalMatrix * (mat3(kbMat) * normal);
          gl_Position = projectionMatrix * viewMatrix * kbMat * p;
          vCur = vec3(gl_Position.xy + vec2(cwProj[2][0], cwProj[2][1]) * gl_Position.w, gl_Position.w);
          vWas = (cwPrevVP * vec4(dot(a, p), dot(b, p), dot(d, p), 1.0)).xyw;
        }`,
      fragmentShader: `${FRAG_PARS}
        varying vec3 vN; varying vec3 vCur; varying vec3 vWas;
        void main() {
          if (vKState.z > 0.0) {
            vec3 kw = pow(abs(normalize(vKNor)), vec3(6.0)); kw /= kw.x + kw.y + kw.z;
            vec3 kp = vKPos + vec3(vKPaint.z * 7.3, vKPaint.z * 3.1, vKPaint.z * 5.7);
            if (kBurn(kTri(kp * 0.9, kw).b, kTri(kp * 4.3, kw).b, vKState.z) < 0.0) discard;
          }
          vec3 n = normalize(vN); n /= abs(n.x) + abs(n.y) + abs(n.z);
          vec2 o = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
          vec2 v = vCur.z > 0.02 && vWas.z > 0.02 ? (vCur.xy / vCur.z - vWas.xy / vWas.z) * 0.5 : vec2(0.0);
          gl_FragColor = vec4(o, clamp(v, -1.0, 1.0));
        }`,
      blending: THREE.NoBlending,
    });
    m.userData.kiln = true;
    return m;
  }

  return { shared, set(tBones, tPrev) {
      const pre = prepass(tBones, tPrev);
      return MATS.map((s) => { const m = material(s, tBones); m.userData.cwPrepass = pre; return m; });
    },
    depth, update(t) { shared.uKTime.value = t; } };
}
