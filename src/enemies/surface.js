/**
 * Kilnborn surfaces. Takes the shared PBR materials and adds what only these creatures need: rigid skinning from a
 * bone texture, crackle glaze, breaks with real depth that open with damage, chipped rims, maker's marks, core glow
 * in the cavities, and a crusted slag core.
 *
 * Per-bone state texel: x damage 0..1, y heat 0..1.5, z seed of this enemy, w how far the slag's crust has melted away.
 */
import * as THREE from 'three';
import { MATS } from './kit.js';

/** Used while the materials system is missing; otherwise its material supplies these. */
const FALLBACK = {
  white: { name: 'ceramicWhite', color: 0xd9d6c8, roughness: 0.3, metalness: 0, glaze: 'vec3(0.7, 0.675, 0.58)' },
  celadon: { name: 'ceramicCeladon', color: 0x9fb8a6, roughness: 0.26, metalness: 0, glaze: 'vec3(0.25, 0.43, 0.34)' },
  armature: { name: 'darkArmature', color: 0x3a3b3b, roughness: 0.52, metalness: 0.9 },
  iron: { name: 'blackIron', color: 0x2a2c2d, roughness: 0.62, metalness: 0.85 },
  brass: { name: 'brass', color: 0xa8803f, roughness: 0.36, metalness: 1 },
  molten: { name: 'moltenSlag', color: 0x17110e, roughness: 0.85, metalness: 0.1 },
};
const KIND = { white: 0, celadon: 0, armature: 1, iron: 1, brass: 1, molten: 2 };

/** R distance to a crack, G hot seam coverage, B soft noise, A fine grain. */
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
  const big = cells(5, 21);
  for (let j = 0, o = 0; j < size; j++) {
    for (let i = 0; i < size; i++, o += 4) {
      const x = i / size, y = j / size;
      const n0 = val(lat[1], x, y), n1 = val(lat[2], x, y), n2 = val(lat[3], x, y), n3 = val(lat[4], x, y);
      const wx = (n1 - 0.5) * 0.05 + (n2 - 0.5) * 0.022 + (n3 - 0.5) * 0.008;
      const wy = (val(lat[2], y, x) - 0.5) * 0.05 + (val(lat[3], y, x) - 0.5) * 0.022 + (val(lat[4], y, x) - 0.5) * 0.008;
      const d = Math.max(0, edge(big, x + wx, y + wy)) * 2;
      data[o] = Math.min(255, d * 255);
      // Average the area of the bright thread in each mip level. Averaging
      // distance alone loses narrow lines altogether as the camera recedes.
      data[o + 1] = Math.min(1, Math.max(0, (0.041 - d) / 0.022)) * 255;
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
varying vec3 vKPos; varying vec3 vKNor; varying vec4 vKPaint; varying vec4 vKState; varying vec4 vKMark; varying vec3 vKEye;
mat4 kbMat; vec4 kbState;
void kbLoad() {
  int c = int(aBone + 0.5) * 4, r = int(aRow + 0.5);
  vec4 a = texelFetch(tBones, ivec2(c, r), 0), b = texelFetch(tBones, ivec2(c + 1, r), 0), d = texelFetch(tBones, ivec2(c + 2, r), 0);
  kbMat = mat4(a.x, b.x, d.x, 0.0, a.y, b.y, d.y, 0.0, a.z, b.z, d.z, 0.0, a.w, b.w, d.w, 1.0);
  kbState = texelFetch(tBones, ivec2(c + 3, r), 0);
}
`;

const FRAG_PARS = /* glsl */`
varying vec3 vKPos; varying vec3 vKNor; varying vec4 vKPaint; varying vec4 vKState; varying vec4 vKMark; varying vec3 vKEye;
uniform sampler2D tCrackle; uniform sampler2D tMarks; uniform float uKTime;
vec4 kTri(vec3 p, vec3 w) { return texture2D(tCrackle, p.zy) * w.x + texture2D(tCrackle, p.xz) * w.y + texture2D(tCrackle, p.xy) * w.z; }
/** Every part of every enemy cuts its breaks from another place and at another angle. */
mat3 kTurn(float s) {
  float a = s * 6.2832, b = s * 23.7, ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b);
  return mat3(ca, 0.0, -sa, 0.0, 1.0, 0.0, sa, 0.0, ca) * mat3(1.0, 0.0, 0.0, 0.0, cb, sb, 0.0, -sb, cb);
}
/** Furnace colours only: dull red, orange, straw, and nearly white at the very hottest. */
vec3 kFire(float t) {
  t = clamp(t, 0.0, 1.6);
  vec3 c = mix(vec3(0.55, 0.018, 0.0015), vec3(1.0, 0.105, 0.008), smoothstep(0.05, 0.5, t));
  c = mix(c, vec3(1.0, 0.42, 0.085), smoothstep(0.5, 1.05, t));
  c = mix(c, vec3(1.0, 0.72, 0.36), smoothstep(1.05, 1.5, t));
  return c * t * t * (1.0 + t);
}
vec3 kBump(vec3 p, vec3 n, float h) {
  vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}
float kRough, kMetal, kH, kAO, kBare, kWet; vec3 kEm, kBounce;
`;

const FRAG_MAIN = /* glsl */`
kEm = kBounce = vec3(0.0); kH = 0.0; kRough = roughness; kMetal = metalness; kBare = 0.0; kWet = 1.0;
kAO = vKPaint.y;
#ifdef MT_MAP
  kRough = mtRough; kMetal = mtMetal;
#endif
float kSeed = fract(vKPaint.z + vKState.z);
mat3 kRot = kTurn(kSeed);
vec3 kn = kRot * normalize(vKNor);
vec3 kw = pow(abs(kn), vec3(6.0)); kw /= kw.x + kw.y + kw.z;
vec3 kp = kRot * vKPos + vec3(7.3, 3.1, 5.7) * kSeed;
float kPix = length(fwidth(vKPos));
// Across the yard the haze eats them, so from a dozen metres on the shell throws back more of whatever light it gets, most of all along its outline, and the slag burns brighter.
float kFar = smoothstep(12.0, 30.0, length(vKEye));
float kNear = 1.0 / (1.0 + kPix * kPix * 90000.0);
vec4 kLo = kTri(kp * 0.9, kw), kHi = kTri(kp * 3.2, kw);
#if KILN_KIND == 0
  // Large cracks follow the piece's own surface, not the blended projections: in a blend a line would fade out half-way across.
  vec2 kq = mat2(cos(kSeed * 6.2832), sin(kSeed * 6.2832), -sin(kSeed * 6.2832), cos(kSeed * 6.2832)) * vKMark.zw * 0.9 + vec2(kSeed * 7.3, kSeed * 3.1);
  vec3 kdx = dFdx(vKPos), kdy = dFdy(vKPos); vec2 kqx = dFdx(kq), kqy = dFdy(kq);
  kLo.rg = texture2D(tCrackle, kq).rg;
#endif
float kHeat = vKState.y, kScorch = clamp(vKPaint.w * 2.0, 0.0, 1.0) * step(vKPaint.w, 0.6);
#if KILN_KIND == 0
{
  float inner = step(0.6, vKPaint.w), grain = kHi.a;
  // Stress gathers in places: round an old knock, along a chipped edge, over some pieces more than others. The rest stays calm.
  float stress = smoothstep(0.5, 0.66, kLo.b + (fract(kSeed * 17.3) - 0.5) * 0.16 + vKPaint.x * 0.12 + vKState.x * 0.25);
  float kDmg = vKState.x;
  vec3 glaze = diffuseColor.rgb;
  #ifdef MT_MAP
    // The library's glaze has broken dark strokes baked in that stop half-way across a piece. They are healed here, colour and groove.
    float scar = smoothstep(0.66, 0.4, dot(glaze, vec3(0.3333)) / dot(KILN_GLAZE, vec3(0.3333)));
    glaze = mix(glaze, KILN_GLAZE * (0.68 + 0.28 * kHi.b), scar);
    mtSlope *= 0.4 * (1.0 - scar); mtAO = mix(mtAO, 1.0, scar);
  #endif
  // Glaze is coloured glass: deep in hollows and behind the rim it goes dark and green, over ridges it runs thin and pale.
  float pool = clamp(smoothstep(0.92, 0.3, kAO) + (kLo.b - 0.5) * 0.8, 0.0, 1.0);
  glaze *= mix(vec3(1.1, 1.08, 1.03), vec3(0.4, 0.55, 0.52), pool * 0.85);
  glaze = mix(glaze, glaze * vec3(1.02, 0.82, 0.64), smoothstep(0.52, 0.74, kLo.b + (kHi.b - 0.5) * 0.35) * 0.3);
  // Smoked ware: reduced in the kiln to a patchy brown-black, with the glaze showing through in places.
  float smoked = step(1.0, mod(vKPaint.z, 2.0)) * (0.78 + 0.22 * smoothstep(0.62, 0.42, kLo.b + (kHi.b - 0.5) * 0.3));
  glaze = mix(glaze, glaze * vec3(0.25, 0.22, 0.19) + vec3(0.012, 0.01, 0.008), smoked);
  // Iron specks.
  glaze *= 1.0 - 0.55 * smoothstep(0.73, 0.8, kHi.a) * kNear;
  // Crackle at two scales, each line held near a pixel's width and paler the further off: a net where the piece is stressed, a finer one in patches.
  float patchy = smoothstep(0.4, 0.62, kLo.b + (kHi.b - 0.5) * 0.3 + stress * 0.1), away = clamp(kPix * 70.0, 0.0, 1.0);
  // Old cracks run unbroken from edge to edge: a hair where the piece is calm, swelling and darkening only where it is stressed.
  float strain = max(stress, smoothstep(0.1, 0.5, kDmg)), crack = mix(0.0075, 0.018, strain * strain);
  float net = 1.0 - smoothstep(crack * 0.35, crack + kPix * 2.4, kLo.r);
  net *= mix(0.8, 1.0, strain) * clamp(crack / (kPix * 1.6), 0.4, 1.0) * (1.0 - 0.4 * away);
  float web = (1.0 - smoothstep(0.02, 0.05 + kPix * 9.0, kHi.r)) * patchy;
  float craze = (1.0 - smoothstep(0.0, 0.07 + kPix * 9.0, texture2D(tCrackle, kq * 11.3).r)) * patchy * kNear;
  glaze *= (1.0 - 0.62 * net) * (1.0 - web * mix(0.42, 0.14, away)) * (1.0 - 0.3 * craze);
  // Soot and slurry run downwards from lips and joints.
  float run = texture2D(tCrackle, vec2(vKPos.x + vKPos.z + kSeed * 5.0, vKPos.y * 0.13) * 2.6).b;
  float smoke = smoothstep(0.46, 0.62, kLo.b * 0.7 + kHi.b * 0.3 + (1.0 - kAO) * 0.2);
  float dirt = smoothstep(0.5, 0.66, run) * 0.42 + smoothstep(0.7, 0.2, kAO) * 0.6 + smoke * 0.14;
  glaze = mix(glaze, vec3(0.058, 0.05, 0.043), clamp(dirt, 0.0, 0.92) * mix(0.7, 0.3, smoothstep(0.012, 0.03, kPix)));
  // Escaping heat flashes the glaze toast-brown, then lays soot over it in tongues.
  float lick = kScorch * 1.9 + (kHi.b - 0.5) * 0.5 + (run - 0.5) * 0.7, burn = smoothstep(0.5, 0.95, lick) * step(0.02, kScorch);
  glaze *= mix(vec3(1.0), vec3(0.8, 0.5, 0.31), smoothstep(0.08, 0.36, lick) * step(0.02, kScorch) * 0.6);
  glaze = mix(glaze, vec3(0.026, 0.022, 0.02), burn * 0.55);
  float rough = 0.13 + kLo.b * 0.1 + dirt * 0.35 + (net + web) * 0.12 + burn * 0.3;
  kWet = clamp(1.0 - dirt * 0.6 - burn * 0.5 - net * 0.5, 0.0, 1.0);

  // Chipped lips: coarse stoneware under the glass.
  float wearN = vKPaint.x + (kHi.b - 0.5) * 0.75 + (kLo.b - 0.5) * 0.5 + (grain - 0.5) * 0.25;
  float chip = smoothstep(0.62, 0.68, wearN);
  // Glaze runs thin over an edge before it chips, letting the warm body tint it.
  glaze = mix(glaze, glaze * vec3(0.78, 0.6, 0.43), smoothstep(0.34, 0.62, wearN) * step(0.02, vKPaint.x) * 0.45);
  vec3 clay = mix(vec3(0.27, 0.215, 0.165), vec3(0.13, 0.1, 0.078), kLo.b) * (0.5 + grain);
  clay *= 1.0 - 0.6 * burn;
  // The unglazed inside is smoked black near the core.
  clay = mix(clay, vec3(0.05, 0.04, 0.034), inner * clamp(0.78 + 0.3 * kLo.b, 0.0, 0.97));
  kBare = max(chip, smoothstep(0.55, 0.85, inner));
  vec3 col = mix(glaze, clay, kBare);
  rough = mix(rough, 0.86, kBare);
  kH -= chip * 0.0011;
  kH += (grain - 0.5) * mix(0.00022, 0.0011, kBare) * kNear;
  // Glaze flows level: broad, shallow swells only, or it would never hold a highlight.
  kH += (kHi.b - 0.5) * mix(0.00022, 0.0016, kBare) + (kLo.b - 0.5) * 0.0024 - (craze * 0.00035 + net * 0.0012 + web * 0.0004) * kNear;

  // Old seams are open cuts in the glaze. An irregular shelf of dry
  // stoneware surrounds each fissure and screens the melt at grazing angles.
  float thread = kLo.r + (kHi.b - 0.5) * 0.024;
  float exposed = smoothstep(0.22, 0.68, kHeat) * (1.0 - inner) * (1.0 - kBare)
                * smoothstep(0.26, 0.47, kLo.b + 0.11 * kDmg) * (1.0 - smoothstep(0.3, 0.93, kDmg));
  float filtered = smoothstep(0.0016, 0.007, max(length(kqx), length(kqy)));
  float spread = smoothstep(0.28, 0.72, kLo.b + 0.24 * (kHi.b - 0.5) + 0.1 * kScorch);
  float fireHeat = exposed * (0.24 + 0.76 * spread) * (0.42 + 0.64 * kScorch) * (0.96 + 0.04 * sin(uKTime * 1.7 + kLo.b * 11.0 + kSeed * 30.0));
  // Small branches glow only next to a live fissure. As the line gets
  // thinner than a pixel, the mip chain integrates the area of the melt.
  float branch = web * (1.0 - smoothstep(0.05, 0.32, thread)) * kNear;
  kEm += kFire(0.58 + 0.29 * min(kHeat, 1.2)) * (kLo.g * filtered * 1.65 + branch * 0.42) * fireHeat;
  float aaEdge = min(0.04, kPix * 2.5);
  if (exposed > 0.001 && thread < 0.22) {
    float split = 0.015 + 0.02 * strain + 0.032 * spread + (kHi.b - 0.5) * 0.071;
    float width = max(0.014, split + (grain - 0.5) * 0.024);
    float spall = smoothstep(0.35, 0.63, grain * 0.57 + kHi.b * 0.43);
    float lip = width + 0.016 + 0.051 * spall;
    float shelf = 1.0 - smoothstep(lip - aaEdge, lip + aaEdge + 0.009, thread);
    float trench = 1.0 - smoothstep(width * 0.8 - aaEdge, width + aaEdge, thread);
    float visible = exposed * (1.0 - smoothstep(0.005, 0.02, kPix));
    col = mix(col, clay * (0.66 + 0.47 * spall), shelf * visible);
    col = mix(col, vec3(0.033, 0.012, 0.005), trench * exposed);
    rough = mix(rough, 0.81, shelf * visible);
    kBare = max(kBare, shelf * visible);
    kH -= (0.002 * shelf + 0.0038 * trench) * visible;
    kAO *= 1.0 - 0.63 * trench * visible;
    // One step at the depth of the repair in its own UVs. A ray that
    // misses the channel here sees its shaded wall instead of bright metal.
    vec3 eye = normalize(vKEye), n = normalize(vKNor);
    float face = max(0.2, dot(n, eye));
    vec3 offset = (n - eye / face) * 0.0038;
    float xx = dot(kdx,kdx), xy = dot(kdx,kdy), yy = dot(kdy,kdy);
    float ax = dot(offset,kdx), ay = dot(offset,kdy);
    vec2 bed = kq + (kqx * (ax*yy - ay*xy) + kqy * (ay*xx - ax*xy)) / max(xx*yy - xy*xy, 1e-18);
    float deep = textureGrad(tCrackle, bed, kqx, kqy).r;
    float core = trench * (1.0 - smoothstep(0.18 * width, 0.79 * width + aaEdge, mix(deep, thread, away)));
    kEm += kFire(0.46 + 0.44 * core * min(kHeat, 1.3)) * (core * 1.8 + trench * 0.27 + shelf * 0.10) * fireHeat * (1.0 - filtered);
  }
  if (kDmg > 0.001) {
    // Where a break is open, how wide, and the flakes of glaze it has thrown off along its edges.
    float open = clamp((kLo.b * 0.8 + 0.1 - (1.0 - kDmg)) * 1.9 + kDmg * 0.6, 0.0, 1.0);
    open *= smoothstep(0.0, 0.45, open);
    float d = kLo.r + (kHi.b - 0.5) * 0.035 + (grain - 0.5) * 0.012, aa = kPix * 2.6;
    float wide = open * mix(0.03, 0.12, kDmg) * (0.29 + 0.37 * spread + 0.98 * kHi.b);
    // A break narrower than a pixel darkens only its share of it.
    float seen = clamp(wide / aa, 0.0, 1.0) * step(0.004, wide), gap = (1.0 - smoothstep(wide - aa, wide + aa, d)) * seen;
    float lip = wide + open * 0.16 * smoothstep(0.44, 0.52, kHi.b + (kHi.r - 0.3) * 0.25);
    float flake = (1.0 - smoothstep(lip - aa, lip + aa, d)) * seen;
    // Fine secondary fractures run off the main ones.
    float hair = (1.0 - smoothstep(0.012, 0.012 + aa * 4.0, kHi.r)) * smoothstep(0.35, 0.8, open) * (1.0 - flake) * kNear;
    col = mix(col, clay * mix(1.0, 0.55, smoothstep(lip, wide, d)), flake);
    col *= 1.0 - 0.8 * hair;
    rough = mix(rough, 0.9, flake); kBare = max(kBare, flake);
    kH -= flake * 0.0016 + gap * 0.003 + hair * 0.0006;
    if (gap > 0.0) {
      // Look into the break: step along the view ray until it meets a side wall or the slag at the bottom.
      vec3 eye = kRot * normalize(vKEye), slide = -(eye - kn * dot(eye, kn)) / max(dot(eye, kn), 0.22);
      float deep = 0.013 + 0.1 * wide, lod = log2(max(kPix * 0.9 * 1024.0, 1.0)), at = 1.0;
      // The same step in the piece's own coordinates.
      vec3 along = transpose(kRot) * slide * deep; float xx = dot(kdx, kdx), xy = dot(kdx, kdy), yy = dot(kdy, kdy), ax = dot(along, kdx), ay = dot(along, kdy);
      vec2 kgo = (kqx * (ax * yy - ay * xy) + kqy * (ay * xx - ax * xy)) / max(xx * yy - xy * xy, 1e-18);
      for (int i = 1; i <= 5; i++) {
        float k = float(i) / 5.0;
        if (textureLod(tCrackle, kq + kgo * k, lod).r > wide * (1.0 - 0.45 * k)) { at = k; break; }
      }
      float floorHit = step(0.999, at), flick = 0.86 + 0.14 * sin(uKTime * 3.1 + kSeed * 40.0 + kLo.b * 9.0);
      col = mix(col, mix(vec3(0.075, 0.055, 0.04), vec3(0.012, 0.009, 0.008), at), gap);
      float glow = mix(0.3 + 0.55 * at * at, 1.05, floorHit) * (0.45 + 0.75 * kDmg) * flick * min(kHeat, 1.3);
      kEm += kFire(glow) * gap * mix(0.5 * at * at, 2.2, floorHit) * (0.36 + 0.82 * spread);
      kEm *= mix(1.0, 0.0, flake * (1.0 - gap));
    }
  }

  // Maker's marks.
  if (vKMark.x > 0.0 && vKMark.x < 1.0 && vKMark.y > 0.0 && vKMark.y < 1.0) {
    float cell = floor(kSeed * 7.99);
    vec2 m = texture2D(tMarks, (vec2(vKMark.x, vKMark.y) + vec2(mod(cell, 4.0), floor(cell / 4.0))) * vec2(0.25, 0.5)).rg;
    float s = smoothstep(0.3, 0.7, m.r), b = smoothstep(0.25, 0.8, m.g - (grain - 0.5) * 0.9);
    col = mix(col, col * vec3(0.3, 0.34, 0.33), s * (1.0 - kBare));
    col = mix(col, vec3(0.085, 0.036, 0.018), b * 0.86 * (1.0 - kBare));
    kH -= m.r * 0.0022;
  }
  // Light of the slag on the clay next to it, outside and in.
  kEm += col * kFire(1.0) * min(kHeat, 1.3) * kScorch * kScorch * 1.3;
  kEm += kFire(0.8 * kHeat) * inner * smoothstep(0.55, 0.0, kAO) * 0.22 * (0.4 + kLo.b);
  if (vKPaint.z >= 4.0) {
    // Fractured lip. A cool clay face and a thin orange line at the raw break.
    float torn = smoothstep(0.22, 0.72, vKPaint.x + kHi.b * 0.23);
    // Light catches the inner fracture plane. The hard outer glaze stays
    // dark against the melting edge. All three ports share the same axis.
    vec3 axis = vKPos.z > abs(vKPos.x) * 0.57735 ? vec3(0.0, 0.0, 1.0) : vec3(sign(vKPos.x) * 0.8660254, 0.0, -0.5);
    vec3 toFire = axis * 0.96 + vec3(0.0, 0.525, 0.0) - vKPos;
    float cut = smoothstep(0.18, 0.53, 0.63 - length(toFire) + (kHi.b - 0.5) * 0.14);
    float face = smoothstep(-0.12, 0.75, dot(normalize(vKNor), normalize(toFire)));
    kEm = kEm * 0.12 + kFire(kHeat * (0.48 + 0.27 * face)) * (0.13 + 0.87 * torn) * (0.15 + cut * 1.35);
    col *= mix(vec3(0.76, 0.72, 0.64), vec3(0.2, 0.12, 0.08), torn);
  }
  // The sky catches the glaze at a grazing angle. Broaden the return as
  // the shell falls below a few dozen pixels, leaving dark breaks in it.
  float edge = 1.0 - clamp(dot(normalize(vKEye), normalize(vKNor)), 0.0, 1.0);
  float backlight = smoothstep(7.0, 22.0, length(vKEye)) * (1.0 - inner) * (1.0 - 0.82 * kBare);
  col *= 1.0 + kFar * (1.0 - inner) * (0.4 + 0.8 * pow(edge, 2.5));
  kBounce = vec3(0.15, 0.29, 0.31) * backlight * (0.12 + 0.88 * edge) * (1.0 - 0.72 * smoked);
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
    col = mix(col * 0.72, vec3(0.05, 0.13, 0.105), rust * 0.62); kMetal = mix(kMetal, 0.2, rust * 0.62);
    col = mix(col, vec3(0.5, 0.35, 0.17), rub * 0.7);
  #else
    col = mix(col, vec3(0.13, 0.046, 0.018) * (0.6 + grain), rust * 0.6); kMetal = mix(kMetal, 0.1, rust * 0.7);
    col = mix(col, vec3(0.17, 0.165, 0.16), rub * 0.7);
  #endif
  rough = mix(rough, 0.9, rust * 0.6); rough = mix(rough, 0.42, rub * 0.8);
  // Scale burnt on by the core.
  float scale = smoothstep(0.25, 0.8, kScorch + (kHi.b - 0.5) * 0.5);
  col *= 1.0 - 0.55 * scale; rough = mix(rough, 0.82, scale * 0.7); kMetal *= 1.0 - 0.5 * scale;
  float oil = smoothstep(0.62, 0.3, kAO) * smoothstep(0.42, 0.6, kHi.b);
  col *= 1.0 - 0.45 * oil; rough = mix(rough, 0.22, oil * 0.7);
  kH += (grain - 0.5) * 0.0009 * kNear * (1.0 - rub) + (kHi.b - 0.5) * 0.0018;
  // Parts next to the core are lit by it, never evenly.
  kEm += col * kFire(1.0) * min(kHeat, 1.3) * kScorch * kScorch * 1.6;
  kEm += kFire(0.62 * kHeat) * smoothstep(0.42, 0.0, kAO) * (0.25 + 0.75 * kLo.b) * 0.4;
  // A hot inlay follows each broken arc and locks bright while shielding.
  if (vKPaint.z >= 8.0) {
    #ifdef KILN_BRASS
      float radius = 0.58;
    #else
      float radius = 0.45;
    #endif
    float groove = abs(length(vKPos.xy) - radius + (kHi.b - 0.5) * 0.009);
    float line = 1.0 - smoothstep(0.007, 0.015 + min(kPix, 0.015), groove);
    float mixHeat = smoothstep(0.28, 0.71, kLo.b + (kHi.b - 0.5) * 0.5);
    kEm += kFire(kHeat * (0.62 + 0.36 * mixHeat)) * (line * (1.0 + kFar) + 0.038);
    kH -= line * 0.002;
  }
  diffuseColor.rgb = col; kRough = rough;
}
#else
{
  // Slag, looked into: a glowing body under a thin skin that tears and drifts. White in the middle of an opening, red where
  // it meets iron and clay. The glow sits below the skin, so the two slide against each other as the eye moves.
  float heat = clamp(kHeat, 0.0, 1.5), melt = vKState.w * min(kHeat, 1.0), cold = clamp(vKPaint.x, 0.0, 1.0);
  vec3 look = kRot * normalize(vKEye); float facing = clamp(dot(look, kn), 0.0, 1.0);
  vec3 drift = vec3(0.0, -uKTime * 0.022, uKTime * 0.013) * (0.25 + heat), sunk = (look - kn * facing) / max(facing, 0.35);
  vec4 f = kTri(kp * 1.15 + drift + (kLo.rba - 0.5) * vec3(0.05, 0.16, 0.05), kw);
  vec4 f2 = kTri((kp - sunk * 0.03) * 1.9 + 3.7 + drift * 2.2 + (f.b - 0.5) * 0.3, kw);
  float body = (0.3 + 0.72 * smoothstep(0.0, 0.55, kAO) * smoothstep(0.15, 1.0, facing)) * (1.0 - 0.66 * cold);
  // Rafts of crust a hand wide, so that they still read from across a room; heat thins them out.
  float raft = f.b + (f2.a - 0.5) * 0.14 + (1.0 - body) * 0.14 - heat * 0.05;
  float skin = smoothstep(0.45, 0.55, raft) * (1.0 - 0.45 * melt);
  float temp = heat * body * (0.95 + (f2.b - 0.5) * 1.1);
  // Most of it never gets past orange, or it would bloom into one pale shape; only small upwellings run white.
  float cap = 0.72 + 0.15 * heat;
  temp = cap * (1.0 - exp(-temp / cap * 1.6));
  temp *= mix(1.0, 0.42 + 0.2 * smoothstep(0.4, 0.6, f2.b), skin);
  temp += 0.55 * smoothstep(0.6, 0.72, f2.b + 0.05 * (heat - 1.0)) * (1.0 - skin) * body;
  if (vKPaint.z >= 6.0) {
    // The solid cover still occludes the furnace in the rest-pose bake.
    // Beneath it, a deep swell breaks through a ragged, cooler crust.
    float pool = 1.0 - smoothstep(0.05, 0.9, cold + (f.b - 0.5) * 0.34);
    float vent = smoothstep(0.24, 0.73, f2.b + 0.18 * (f.a - 0.5));
    temp += heat * pool * (0.15 + 0.37 * vent) * (1.0 - 0.67 * skin);
  }
  kEm += kFire(temp) * (1.3 + 1.5 * kFar);
  diffuseColor.rgb = mix(vec3(0.06, 0.03, 0.02), vec3(0.024, 0.018, 0.016), skin);
  kH += skin * 0.005 + (f.b - 0.5) * 0.008 + (kHi.b - 0.5) * 0.003 * skin;
  kRough = mix(0.42, 0.85, skin); kMetal = 0.0; kAO = mix(1.0, kAO, 0.5);
}
#endif
#if KILN_KIND == 0 || KILN_KIND == 1
// Nearest of three equally spaced furnace ports, in the fixed wall's local space.
if (vKPaint.z >= 2.0 && vKPaint.z < 4.0) {
  vec3 axis = vKPos.z > abs(vKPos.x) * 0.57735 ? vec3(0.0, 0.0, 1.0) : vec3(sign(vKPos.x) * 0.8660254, 0.0, -0.5);
  vec3 ray = axis * 1.55 + vec3(0.0, 0.434, 0.0) - vKPos;
  float d2 = dot(ray, ray);
  float falloff = 1.0 - smoothstep(0.16, 1.72, d2);
  float facing = clamp(0.39 + 0.67 * dot(normalize(vKNor), ray) * inversesqrt(d2 + 0.05), 0.07, 1.0);
  float fire = min(1.2, kHeat * 2.5) * (0.95 + 0.05 * sin(5.1 * uKTime + 1.6 * axis.x));
  kEm += (diffuseColor.rgb + 0.08) * kFire(0.87) * (3.0 * falloff * falloff * facing * fire * (0.32 + 0.68 * kAO));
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
    vKPos = position; vKPaint = aPaint; vKState = kbState; vKMark = vec4(aMark, uv);
    transformed = (kbMat * vec4(transformed, 1.0)).xyz;
    vKEye = transpose(mat3(kbMat)) * (cameraPosition - transformed);`, true);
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
    if (f.glaze) m.defines.KILN_GLAZE = f.glaze;
    m.emissive?.set(0x000000);
    if (KIND[slot] === 0 && 'clearcoat' in m) { m.clearcoat = 1; m.clearcoatRoughness = 0.095; }
    m.onBeforeCompile = (shader, renderer) => {
      chain?.call(base, shader, renderer);
      Object.assign(shader.uniforms, shared);
      skin(shader, tBones);
      let s = insert(shader.fragmentShader, 'common', FRAG_PARS);
      // The library's glaze carries its own mended breaks; the net drawn here takes their place.
      if (KIND[slot] === 0) s = s.replace(/#define MT_SEAMS .*/, '');
      s = insert(s, 'color_fragment', FRAG_MAIN);
      s = insert(s, 'roughnessmap_fragment', 'roughnessFactor = kRough;');
      s = insert(s, 'metalnessmap_fragment', 'metalnessFactor = kMetal;');
      // Only sound, clean glaze is wet.
      s = insert(s, 'lights_physical_fragment', `
        #ifdef USE_CLEARCOAT
          material.clearcoat *= (1.0 - kBare) * kWet; material.clearcoatRoughness = mix(0.34, material.clearcoatRoughness, kWet);
        #endif`);
      s = insert(s, 'normal_fragment_maps', 'normal = kBump(-vViewPosition, normal, kH);');
      s = insert(s, 'emissivemap_fragment', 'totalEmissiveRadiance = kEm;');
      s = insert(s, 'aomap_fragment', `
        reflectedLight.indirectDiffuse = (reflectedLight.indirectDiffuse + kBounce) * kAO;
        reflectedLight.indirectSpecular *= mix(kAO, 1.0, 0.15);
        reflectedLight.directDiffuse *= mix(1.0, kAO, 0.45); reflectedLight.directSpecular *= mix(1.0, kAO, 0.6);`);
      shader.fragmentShader = s;
    };
    m.customProgramCacheKey = () => `kiln:${slot}:${key}`;
    return m;
  }

  function depth(tBones, distance = false) {
    const m = distance ? new THREE.MeshDistanceMaterial() : new THREE.MeshDepthMaterial();
    m.onBeforeCompile = (shader) => skin(shader, tBones);
    m.customProgramCacheKey = () => `kiln:${distance ? 'distance' : 'depth'}`;
    return m;
  }

  /** Normal and motion for the render system's prepass, from this frame's and last frame's poses. */
  function prepass(tBones, tPrev) {
    const m = new THREE.ShaderMaterial({
      uniforms: { tBones, tPrev },
      vertexShader: `${VERT_PARS}
        uniform highp sampler2D tPrev; uniform mat4 cwPrevVP; uniform mat4 cwProj;
        varying vec3 vN; varying vec3 vCur; varying vec3 vWas;
        void main() {
          kbLoad();
          int c = int(aBone + 0.5) * 4, r = int(aRow + 0.5);
          vec4 a = texelFetch(tPrev, ivec2(c, r), 0), b = texelFetch(tPrev, ivec2(c + 1, r), 0), d = texelFetch(tPrev, ivec2(c + 2, r), 0), p = vec4(position, 1.0);
          vN = normalMatrix * (mat3(kbMat) * normal);
          gl_Position = projectionMatrix * viewMatrix * kbMat * p;
          vCur = vec3(gl_Position.xy + vec2(cwProj[2][0], cwProj[2][1]) * gl_Position.w, gl_Position.w);
          vWas = (cwPrevVP * vec4(dot(a, p), dot(b, p), dot(d, p), 1.0)).xyw;
        }`,
      fragmentShader: `
        varying vec3 vN; varying vec3 vCur; varying vec3 vWas;
        void main() {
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
