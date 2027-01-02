/**
 * Weapon surface finish: a layer added on top of the shared library materials.
 *
 * Adds what a gun filling half the screen needs and a wall does not: chipped edges down to bare metal, contact grime
 * from the baked density volume, cast grain, handling scratches, stamped markings, temper colours and heat glow.
 * It costs two texture units (one 2D array, one small 3D volume).
 */
import * as THREE from 'three';

const SIZE = 1024;

/**
 * hue, hold: the metal's own colour and how firmly it overrides the library's patina, so every metal does not share one rust,
 * rough: its own sheen, mottle: how blotchy it may be, flat: how much of the library's relief is ironed out,
 * grain: cast texture strength, brush: scratch strength, wear: how far edges have chipped,
 * lift: brightens the library colour, since a gun in shade must still read against dark ground,
 * tarnish: colour and depth of the brown skin that grows wherever nothing rubs,
 * layers: 1 if there is paint and primer over the metal, stencil: 1 for painted marks, 0 for stamped ones.
 * base is only used while the materials system is missing.
 */
const FINISH = {
  // Blued steel: cool, smooth and plainly metal.
  blackIron: { hue: [0.172, 0.188, 0.212], hold: 0.97, rough: 0.3, mottle: 0.07, flat: 0.88, lift: 1.1, bare: [0.56, 0.57, 0.58], bareRough: 0.24, grain: 0.22, brush: 0.4, wear: 0.3, layers: 0, stencil: 0, ink: [0.62, 0.61, 0.57], base: { color: 0x2b2f31, metalness: 0.85, roughness: 0.5 } },
  // Old yard brass: dark and brown in the flats, polished only along the edges that hands and straps run over.
  brass: { hue: [0.42, 0.25, 0.085], hold: 0.94, rough: 0.34, mottle: 0.16, flat: 0.92, bare: [0.9, 0.67, 0.33], bareRough: 0.2, tarnish: [0.085, 0.058, 0.028, 0.85], grain: 0.06, brush: 0.3, wear: 0.42, layers: 0, stencil: 0, ink: [0.06, 0.045, 0.03], base: { color: 0x9a7238, metalness: 1, roughness: 0.36 } },
  verdigrisCopper: { hue: [0.4, 0.21, 0.13], hold: 0.35, rough: 0.42, mottle: 0.24, flat: 0.85, bare: [0.86, 0.44, 0.28], bareRough: 0.24, grain: 0.25, brush: 0.4, wear: 0.42, layers: 0, stencil: 0, ink: [0.04, 0.04, 0.03], base: { color: 0x6d6a55, metalness: 0.75, roughness: 0.55 } },
  // Yard enamel: no metal in it at all, but a hard gloss.
  paintedSteel: { hold: 0, rough: 0.36, mottle: 0.06, flat: 0.8, lift: 1.5, bare: [0.5, 0.505, 0.51], bareRough: 0.28, grain: 0.1, brush: 0.45, wear: 0.33, layers: 1, stencil: 1, ink: [0.78, 0.7, 0.55], base: { color: 0x43585a, metalness: 0.05, roughness: 0.48 } },
  // Dead matt and blue-black, so it can never be taken for the steel beside it.
  rubber: { hue: [0.0095, 0.0112, 0.0135], hold: 0.95, rough: 0.9, mottle: 0.05, flat: 0.6, lift: 1, bare: [0.036, 0.04, 0.044], bareRough: 0.74, grain: 0.8, brush: 0.08, wear: -0.7, layers: 0, stencil: 0, ink: [0.02, 0.02, 0.02], base: { color: 0x191b1c, metalness: 0, roughness: 0.78 } },
  charredWood: { hue: [0.06, 0.034, 0.02], hold: 1, rough: 0.55, mottle: 0, flat: 1, bare: [0.2, 0.115, 0.064], bareRough: 0.42, grain: 0, brush: 0.12, wear: 0.24, layers: 0, stencil: 0, ink: [0.02, 0.015, 0.01], base: { color: 0x3a2418, metalness: 0, roughness: 0.62 } },
};

/* ------------------------------------------------------------------ generated textures */

/** Tiling value noise with a smooth fade; period is in lattice cells. */
function lattice(rng, period) {
  const g = new Float32Array(period * period).map(() => rng());
  return (x, y) => {
    const X = x * period, Y = y * period, x0 = Math.floor(X), y0 = Math.floor(Y);
    let u = X - x0, v = Y - y0;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const xa = x0 % period, xb = (x0 + 1) % period, ya = (y0 % period) * period, yb = ((y0 + 1) % period) * period;
    return (g[ya + xa] * (1 - u) + g[ya + xb] * u) * (1 - v) + (g[yb + xa] * (1 - u) + g[yb + xb] * u) * v;
  };
}

function field(n, octaves) {
  const f = new Float32Array(n * n);
  const sum = octaves.reduce((s, o) => s + o[1], 0);
  for (const [fn, amp] of octaves) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f[y * n + x] += (fn(x / n, y / n) * amp) / sum;
  return f;
}

/** Fine marks from handling and tooling: many faint hairlines, a few deep ones, all wrapping at the border. */
function scratches(rng, n) {
  const f = new Float32Array(n * n);
  for (let i = 0; i < 620; i++) {
    const deep = i % 14 === 0, len = rng.range(0.03, deep ? 0.22 : 0.16) * n, bend = rng.range(-0.004, 0.004);
    let a = rng() < 0.6 ? rng.range(-0.3, 0.3) : rng.range(0, Math.PI), x = rng() * n, y = rng() * n;
    const s = deep ? rng.range(0.6, 1) : rng.range(0.1, 0.4);
    for (let t = 0; t < len; t++) {
      const k = ((Math.floor(y) + n) % n) * n + ((Math.floor(x) + n) % n), fade = Math.sin((t / len) * Math.PI);
      f[k] = Math.max(f[k], s * fade);
      x = (x + Math.cos(a) + n) % n; y = (y + Math.sin(a) + n) % n; a += bend;
    }
  }
  return f;
}

function heightToNormal(f, n, k, out, layer, ch) {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = f[y * n + ((x + 1) % n)] - f[y * n + ((x + n - 1) % n)], dy = f[((y + 1) % n) * n + x] - f[((y + n - 1) % n) * n + x];
    put(out, layer, n, x, y, ch, 0.5 - dx * k);
    put(out, layer, n, x, y, ch + 1, 0.5 - dy * k);
  }
}

/** Writes one texel, repeated to fill a layer when the source tile is smaller. */
function put(out, layer, n, x, y, ch, v) {
  const b = Math.max(0, Math.min(255, v * 255));
  for (let Y = y; Y < SIZE; Y += n) for (let X = x; X < SIZE; X += n) out[(layer * SIZE * SIZE + Y * SIZE + X) * 4 + ch] = b;
}

/* Marks sheet: 4 x 4 cells. Letterforms are stroked on a small grid so they read as invented yard stamps. */
/** Special surface treatments share the unused cell number of unmarked parts. */
export const LOOK = { grainUp: -1, lens: -2, ember: -3, rope: -4, slide: -5, rail: -6, jib: -7, crown: -8, yarn: -9, sheave: -10 };
export const MARK = { crest: 0, serialT: 1, chevron: 2, dial: 3, crestH: 4, serialH: 5, crestL: 6, serialL: 7, glyphs: 8, bar: 9, vent: 10, band: 11, flask: 12, seal: 13, tally: 14, note: 15 };

function drawMarks(rng) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true }), S = SIZE / 4;
  g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE);
  g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'butt'; g.lineJoin = 'miter';
  const cell = (id, fn) => { g.save(); g.translate((id % 4) * S, Math.floor(id / 4) * S); g.beginPath(); g.rect(4, 4, S - 8, S - 8); g.clip(); fn(); g.restore(); };
  const line = (w, ...p) => { g.lineWidth = w; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const text = (s, x, y, px, align = 'center') => { g.font = `700 ${px}px Bahnschrift, "Arial Narrow", sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  // Tideline script, an invented alphabet: every letter is a weight hung from a line, and the line breaks between words.
  const bow = (lw, x, y, r, a, b) => { g.lineWidth = lw; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  const LETTERS = [
    (x, y, w, h, l) => { line(l, [x + w / 2, y], [x + w / 2, y + h * 0.42]); bow(l, x + w / 2, y + h * 0.7, h * 0.24, 0, 7); },
    (x, y, w, h, l) => { line(l, [x + w * 0.2, y], [x + w * 0.2, y + h]); line(l, [x + w * 0.8, y], [x + w * 0.8, y + h * 0.6]); },
    (x, y, w, h, l) => line(l, [x + w * 0.1, y], [x + w / 2, y + h * 0.92], [x + w * 0.9, y]),
    (x, y, w, h, l) => { line(l, [x + w / 2, y], [x + w / 2, y + h * 0.7]); bow(l, x + w / 2, y + h * 0.52, w * 0.42, 0.15, Math.PI - 0.15); },
    (x, y, w, h, l) => line(l, [x + w * 0.2, y], [x + w * 0.2, y + h * 0.9], [x + w * 0.9, y + h * 0.9]),
    (x, y, w, h, l) => { line(l, [x + w / 2, y], [x + w / 2, y + h]); line(l, [x + w * 0.1, y + h * 0.55], [x + w * 0.9, y + h * 0.55]); },
    (x, y, w, h, l) => { bow(l, x + w / 2, y, w * 0.42, 0, Math.PI); g.fillRect(x + w / 2 - l * 0.7, y + h * 0.74, l * 1.4, l * 1.4); },
  ];
  const script = (n, x, y, w, h, lw) => {
    const step = w / n, split = n > 5 ? Math.ceil(n * 0.55) : n;
    let last = -1;
    for (let i = 0; i < n; i++) {
      let k = rng.int(0, LETTERS.length - 1);
      if (k === last) k = (k + 1) % LETTERS.length;
      last = k;
      LETTERS[k](x + i * step + step * 0.14, y + lw / 2, step * 0.72, h, lw);
    }
    g.fillRect(x, y - lw / 2, split * step - (split < n ? step * 0.12 : 0), lw);
    if (split < n) g.fillRect(x + split * step + step * 0.06, y - lw / 2, (n - split) * step - step * 0.06, lw);
  };

  // A wave parted by a wedge.
  cell(MARK.crest, () => {
    line(13, [128, 34], [92, 150], [164, 150], [128, 34]);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) line(10, [128 + s * 54, 88 + i * 30], [128 + s * 84, 70 + i * 30], [128 + s * 112, 88 + i * 30]);
    script(6, 34, 186, 194, 34, 7);
  });
  cell(MARK.serialT, () => { text('TB-0417', 128, 84, 62); g.fillRect(16, 122, 224, 5); script(7, 18, 146, 220, 36, 7); text('HESPER DEEP', 128, 218, 30); });
  cell(MARK.chevron, () => { for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(i * 60, 250); g.lineTo(i * 60 + 90, 6); g.lineTo(i * 60 + 122, 6); g.lineTo(i * 60 + 32, 250); g.fill(); } });
  cell(MARK.dial, () => {
    // A quadrant: the pointer hinges at the bottom middle and sweeps a third of a turn, with the danger band on the right.
    const at = (a, r) => [128 + Math.sin(a) * r, 226 - Math.cos(a) * r];
    for (let i = 0; i <= 20; i++) { const a = -1.05 + (2.1 * i) / 20, big = i % 5 === 0; line(big ? 9 : 5, at(a, 196), at(a, big ? 158 : 176)); }
    g.lineWidth = 15; g.beginPath(); g.arc(128, 226, 140, -Math.PI / 2 + 0.55, -Math.PI / 2 + 1.05); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.arc(128, 226, 206, -Math.PI / 2 - 1.05, -Math.PI / 2 + 1.05); g.stroke();
  });
  // Two bores behind a gate.
  cell(MARK.crestH, () => {
    g.lineWidth = 13;
    for (const x of [88, 168]) { g.beginPath(); g.arc(x, 90, 36, 0, 7); g.stroke(); }
    line(13, [30, 142], [226, 142]); line(13, [30, 32], [30, 148]); line(13, [226, 32], [226, 148]);
    script(6, 34, 184, 194, 34, 7);
  });
  cell(MARK.serialH, () => { text('HG-22', 128, 78, 76); g.fillRect(16, 122, 224, 5); script(7, 18, 146, 220, 36, 7); text('TWIN BORE', 128, 218, 30); });
  // A barb over three tide lines.
  cell(MARK.crestL, () => {
    line(13, [22, 80], [206, 80]); line(13, [236, 80], [178, 46]); line(13, [236, 80], [178, 114]);
    for (let i = 0; i < 3; i++) line(8, [40 + i * 20, 130 + i * 15], [216 - i * 20, 130 + i * 15]);
    script(6, 34, 190, 194, 34, 7);
  });
  cell(MARK.serialL, () => { text('DL-09', 128, 78, 76); g.fillRect(16, 122, 224, 5); script(7, 18, 146, 220, 36, 7); text('LINE CLEAR', 128, 218, 30); });
  cell(MARK.glyphs, () => { for (let i = 0; i < 3; i++) script(8 - i, 22, 30 + i * 74, 214, 44, 8); });
  cell(MARK.bar, () => { text('240', 128, 70, 88); text('BAR', 128, 142, 52); script(5, 44, 186, 170, 34, 7); });
  cell(MARK.vent, () => { line(16, [128, 150], [128, 40]); line(16, [84, 84], [128, 36], [172, 84]); text('VENT', 128, 198, 64); });
  cell(MARK.band, () => { g.fillRect(0, 96, 256, 40); g.fillRect(0, 148, 256, 12); });
  cell(MARK.flask, () => { text('EMBER', 128, 72, 66); g.fillRect(24, 112, 208, 6); script(7, 28, 134, 204, 34, 7); text('4 SEC', 128, 214, 44); });
  cell(MARK.seal, () => {
    g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 104, 0, 7); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 84, 0, 7); g.stroke();
    script(3, 78, 96, 108, 62, 10);
  });
  // Kills scratched in by hand.
  cell(MARK.tally, () => { for (let k = 0; k < 3; k++) { for (let i = 0; i < 4; i++) line(5, [24 + k * 78 + i * 13, 90 + rng.range(-8, 8)], [20 + k * 78 + i * 14, 168 + rng.range(-9, 9)]); if (k < 2) line(5, [12 + k * 78, 150], [76 + k * 78, 104]); } });
  cell(MARK.note, () => { text('KEEP', 128, 62, 58); text('FINS WET', 128, 122, 52); script(7, 28, 166, 204, 34, 7); });
  return g.getImageData(0, 0, SIZE, SIZE).data;
}

function buildSheet(rng) {
  const n = 512, data = new Uint8Array(SIZE * SIZE * 4 * 3);
  const L = (p) => lattice(rng, p);
  const fbm = field(n, [[L(5), 1], [L(11), 0.6], [L(23), 0.4], [L(47), 0.25], [L(101), 0.16]]);
  const blot = field(n, [[L(9), 1], [L(19), 0.7], [L(67), 0.3]]);
  const grain = field(n, [[L(64), 0.5], [L(128), 1], [L(256), 0.7]]);
  const scr = scratches(rng, n);
  const stretch = (v, k) => 0.5 + (v - 0.5) * k;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    put(data, 0, n, x, y, 0, stretch(fbm[i], 1.9));
    put(data, 0, n, x, y, 1, stretch(blot[i], 1.8));
    put(data, 1, n, x, y, 0, scr[i]);
    put(data, 1, n, x, y, 1, stretch(grain[i], 1.8));
  }
  heightToNormal(grain, n, 1.1, data, 0, 2);
  heightToNormal(scr.map((v) => -v), n, 0.45, data, 1, 2);
  data.set(drawMarks(rng), SIZE * SIZE * 4 * 2);
  const tex = new THREE.DataArrayTexture(data, SIZE, SIZE, 3);
  tex.format = THREE.RGBAFormat;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ shader */

const VERT_HEAD = /* glsl */`
attribute vec4 aFx; attribute vec4 aMark;
varying vec4 vWpFx; varying vec4 vWpMark; varying vec3 vWpPos; varying vec3 vWpNrm; varying vec2 vWpUv;
`;
const VERT_BODY = /* glsl */`
vWpFx = aFx; vWpMark = aMark; vWpPos = position; vWpNrm = normal; vWpUv = uv;
`;

const FRAG_HEAD = /* glsl */`
precision highp sampler2DArray; precision highp sampler3D;
varying vec4 vWpFx; varying vec4 vWpMark; varying vec3 vWpPos; varying vec3 vWpNrm; varying vec2 vWpUv;
uniform sampler2DArray wpSheet; uniform sampler3D wpDensity;
uniform vec3 wpMin, wpSize, wpInk; uniform vec4 wpBare, wpTarnish, wpA, wpB, wpHeat, wpHue; uniform vec3 wpC; uniform float wpSoak, wpLock, wpRain, wpDrink, uFade;
float wpAo = 1.0; vec3 wpGlow = vec3(0.0), wpBounce = vec3(0.0);

/* Furnace range only: dull red, then #ff5a14, then #ffc36b. */
vec3 wpBlackBody(float t) {
  vec3 c = mix(vec3(0.42, 0.012, 0.0), vec3(1.0, 0.102, 0.007), smoothstep(0.08, 0.55, t));
  c = mix(c, vec3(1.0, 0.546, 0.147), smoothstep(0.5, 1.0, t));
  return c * t * t * (0.32 + 0.68 * t * t);
}
/* How far a point behind the surface slides per metre of depth, in the units of coordinate c. */
vec2 wpTilt(vec2 c, vec3 N) {
  vec3 V = normalize(vViewPosition), p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition), r1 = cross(p2, N), r2 = cross(N, p1);
  float det = dot(p1, r1);
  vec3 gx = (r1 * dFdx(c.x) + r2 * dFdy(c.x)) / det, gy = (r1 * dFdx(c.y) + r2 * dFdy(c.y)) / det;
  return vec2(dot(gx, V), dot(gy, V)) / max(abs(dot(N, V)), 0.3);
}
float wpHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/* Standing drops on a grid of cells: xy is the slope of the dome, z its cover. Dissolves before a drop gets under a pixel. */
vec3 wpBeads(vec2 p, float fill) {
  vec2 id = floor(p), c = fract(p) - 0.5;
  float a = wpHash(id), size = mix(0.13, 0.4, a * a), seen = 1.0 - smoothstep(0.14, 0.4, max(length(dFdx(p)), length(dFdy(p))));
  c -= (vec2(wpHash(id + 3.7), wpHash(id + 9.1)) - 0.5) * (1.0 - 2.0 * size);
  float d = length(c) / size, in_ = (1.0 - smoothstep(0.8, 1.0, d)) * step(wpHash(id + 21.3), fill) * seen;
  return vec3(c / size, in_);
}
float wpMarkAt(vec2 m, float cell) {
  float c = cell - 1.0;
  vec2 base = vec2(mod(c, 4.0), floor(c / 4.0));
  return texture(wpSheet, vec3((base + vec2(m.x, 1.0 - m.y)) * 0.25, 2.0)).r;
}
`;

/* The same screen dither as her suit, so that the two thin out as one. */
const FRAG_FADE = /* glsl */`
if (uFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFade) discard;
`;

const FRAG_BODY = /* glsl */`
{
  vec4 n1 = texture(wpSheet, vec3(vWpUv * 4.3, 0.0));
  vec4 n2 = texture(wpSheet, vec3(vWpUv * 21.0 + 0.31, 0.0));
  vec4 n3 = texture(wpSheet, vec3(vWpUv * 38.0 + 0.17, 0.0));
  vec4 s1 = texture(wpSheet, vec3(vWpUv * 3.9, 1.0));
  vec4 s2 = texture(wpSheet, vec3(vWpUv.yx * 27.0 + 0.43, 1.0));
  float tone = vWpMark.w;
  normal = normalize(mix(normal, nonPerturbedNormal, wpC.z));

  vec3 q = (vWpPos + normalize(vWpNrm) * 0.0075 - wpMin) / wpSize;
  vec2 density = texture(wpDensity, q).rg;
  float occ = smoothstep(0.1, 0.42, density.r);
  float cav = clamp(max(vWpFx.y * 0.85, occ), 0.0, 1.0);
  wpAo = 1.0 - 0.78 * cav;

  /* Edge chips: the bevel tag sets where, the noise sets the ragged outline. */
  float ragged = n2.r * 0.62 + n3.g * 0.38;
  float chip = vWpFx.x * (0.35 + 1.15 * n1.r) + (ragged - 0.5) * 1.05 - (1.0 - wpA.z) - occ * 0.5;
  bool jib = abs(vWpMark.z + 7.0) < 0.5;
  if (jib) {
    /* Wear clusters at the five bays' riveted junctions, even on the thin diagonal braces. */
    float joint = abs(fract((vWpPos.z - 0.466) * (5.0 / 0.386) + 0.5) - 0.5);
    chip -= 0.3 * smoothstep(0.06, 0.22, joint) + 0.26 * (1.0 - smoothstep(0.12, 0.32, vWpFx.x));
  }
  float bare = smoothstep(0.0, 0.07, chip);
  float primer = wpB.x * smoothstep(-0.1, -0.05, chip) * (1.0 - bare);
  float hair = smoothstep(0.09, 0.57, s1.r + s2.r * 0.45) * wpA.y * (0.35 + 0.65 * n1.g);
  bare = max(bare, hair * (jib ? 0.09 : 0.84));

  /* Keep the library's light and dark, but not its colour, where this metal has its own. */
  float lum = dot(diffuseColor.rgb, vec3(0.3333)) / max(dot(wpHue.rgb, vec3(0.3333)), 1e-3);
  vec3 col = mix(diffuseColor.rgb, wpHue.rgb * mix(1.0, clamp(lum, 0.6, 1.5), 0.25), wpHue.a);
  /* Retain the yard enamel's colour in shade, where the scan alone reads almost black. */
  col = mix(col, wpHue.rgb * (0.39 + 0.14 * n1.g), wpB.x * (jib ? 0.91 : 0.72));
  col *= wpB.w * (1.0 + wpC.y * (n1.r - 0.5) * 2.0) * mix(0.86, 1.12, tone);
  col = mix(col, col * vec3(0.6, 0.6, 0.6), smoothstep(0.52, 0.8, n2.g) * wpC.y * 2.0);
  col = mix(col, vec3(0.19, 0.075, 0.035), primer * 0.85);
  float skin = wpTarnish.a * clamp(cav * 1.2 + smoothstep(0.38, 0.72, n1.r * 0.7 + n2.g * 0.3), 0.0, 1.0) * (1.0 - bare);
  col = mix(col, wpTarnish.rgb * mix(0.8, 1.2, n2.r), skin);
  col = mix(col, wpBare.rgb * mix(0.72, 1.1, n2.r), bare);

  float rough = mix(roughnessFactor, wpC.x, max(0.65, wpHue.a * 0.92)) + (n2.g - 0.5) * 0.14 + (n1.r - 0.5) * 0.12 + (tone - 0.5) * 0.08;
  rough = mix(rough, 0.52, skin);
  rough = mix(rough, wpBare.a + (n3.r - 0.5) * 0.28, bare);
  /* Rust in the library also dulls the metal, so that is held back by the same amount as its colour. */
  float metal = mix(mix(metalnessFactor, 0.9 * wpB.z, wpHue.a * wpHue.a), wpB.z, bare) * (1.0 - primer) * (1.0 - 0.45 * skin);

#ifdef WP_WOOD
  {
    /* Cut all faces through the same growth rings. Each blank comes from a different part of the tree. */
    bool grip = vWpMark.z < -0.5, fore = vWpPos.z > 0.18;
    float along = grip ? vWpPos.y : vWpPos.z, over = grip ? vWpPos.z - 0.2 * along : vWpPos.y;
    vec2 pith = grip ? vec2(-0.009, -0.021) : fore ? vec2(0.016, 0.046) : vec2(-0.041, 0.065);
    float endCut = smoothstep(0.54, 0.97, abs(grip ? vWpNrm.y : vWpNrm.z));
    float drift = (texture(wpSheet, vec3(along * 0.45, tone, 0.0)).r - 0.5) * 0.006 + (texture(wpSheet, vec3(along * 1.7, over * 2.0 + tone, 0.0)).r - 0.5) * 0.0016;
    float layer = length(vec2(vWpPos.x, over + drift) - pith + along * vec2(0.024, -0.039));
    float ring = layer * 204.0 + 1.1 * texture(wpSheet, vec3(0.3, layer * 5.0, 0.0)).r, fr = fract(ring), px = fwidth(ring);
    float late = smoothstep(0.3, 0.9, fr) * (1.0 - smoothstep(1.0 - max(px, 0.05), 1.0, fr));
    late = mix(late, 0.38, smoothstep(0.35, 0.9, px));
    float broad = texture(wpSheet, vec3(along * 0.12, layer * 7.0, 0.0)).r, seen = 1.0 - smoothstep(0.5, 1.6, fwidth(layer) * 1400.0);
    float pore = smoothstep(0.62, 0.8, texture(wpSheet, vec3(along * 0.9, layer * 26.0, 0.0)).g) * seen;
    vec3 wood = mix(vec3(0.195, 0.097, 0.043), vec3(0.079, 0.033, 0.016), broad) * mix(1.12, 0.74 - 0.2 * endCut, late) * (1.0 - 0.4 * pore);
    /* Wrap a panel of diamond checkering around the fore-end, with a smaller panel on each grip cheek. */
    float across = grip ? over + 0.012 : atan(vWpPos.x, 0.077 - vWpPos.y) * 0.053;
    vec2 panel = grip ? vec2((along + 0.013) / 0.044, across / 0.016)
                      : vec2((along - 0.306) / 0.075, across / 0.062);
    float rub = 1.0 - smoothstep(0.82, 1.18, length(panel));
    float field = (1.0 - smoothstep(0.88, 0.96, length(panel))) * (1.0 - endCut);
    vec2 teeth = vec2(along + across * 1.5, along - across * 1.5) * 148.0;
    vec2 ridge = abs(fract(teeth) - 0.5);
    float groove = field * smoothstep(0.29, 0.47, max(ridge.x, ridge.y)) * (1.0 - smoothstep(0.22, 0.67, length(fwidth(teeth))));
    /* Char: a soft scorch that runs with the grain and deepens in every recess. */
    float scorch = texture(wpSheet, vec3(along * 0.8 + 0.4, layer * 3.0, 0.0)).r;
    wood *= mix(1.0, 0.34, clamp(smoothstep(0.35, 1.0, scorch) * 0.6 + cav, 0.0, 1.0));
    col = mix(wood, wpBare.rgb * mix(1.1, 0.7, late), bare);
    col *= (1.0 + 0.24 * rub - 0.18 * endCut) * (1.0 - 0.44 * groove);
    rough = 0.46 + 0.2 * late + 0.16 * pore - 0.1 * bare - 0.19 * rub + 0.28 * groove;
    float hgt = -(late * 0.00004 + pore * 0.00006 + groove * 0.00052);
    vec3 p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition), r1 = cross(p2, normal), r2 = cross(normal, p1);
    float det = dot(p1, r1);
    normal = normalize(abs(det) * normal - sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2));
    metal = 0.0;
  }
#endif

  bool strand = abs(vWpMark.z + 9.0) < 0.5, rope = strand || abs(vWpMark.z + 4.0) < 0.5;
  float twist = 0.0;
  if (rope) {
    // Each raised strand has fine fibres wound the other way. On the long
    // straight run, fake just the valleys between strands, with a softer pitch.
    float lay = vWpUv.y * 785.4 - vWpUv.x * 937.5;
    float yarn = sin((vWpUv.x - vWpUv.y * 0.27) * 5730.0);
    float seen = 1.0 - smoothstep(0.9, 2.8, fwidth(lay));
    float valley = strand ? 0.0 : (1.0 - smoothstep(-1.0, -0.16, sin(lay))) * seen;
    twist = strand ? 0.0 : cos(lay) * seen * 0.68;
    col = mix(vec3(0.235, 0.17, 0.105), vec3(0.45, 0.37, 0.25), n2.r) * (1.0 - 0.58 * valley + 0.085 * yarn * seen);
    rough = 0.78; metal = 0.0; wpAo *= 1.0 - 0.31 * valley;
  }
  if (abs(vWpMark.z + 10.0) < 0.5) {
    // The sheave is burnished on the cheeks and black with grease along the bed.
    float x = abs(vWpPos.x);
    float rub = 1.0 - smoothstep(0.0012, 0.0023, abs(x - 0.0038));
    col = mix(col, vec3(0.69,0.42,0.16) * (0.5 + n3.r), rub);
    rough = mix(rough, 0.22, rub);
    wpAo *= mix(0.26, 1.0, smoothstep(0.0017, 0.0044, x));
  }

  /* Oil and soot settle where nobody can wipe. */
  float grime = clamp(cav * 0.75 + smoothstep(0.6, 0.9, n1.g) * 0.25, 0.0, 1.0) * wpA.w;
  if (jib && wpB.x < 0.5) grime = min(1.0, grime + 0.18 + 0.36 * n2.g);
  col = mix(col, vec3(0.015, 0.0155, 0.016), grime);
  rough = mix(rough, 0.7, grime * 0.55);
  metal *= 1.0 - grime * 0.6;

  // A gloved thumb has swept an arc of paint off the selector quadrant.
  if (abs(vWpMark.z - 2.0) < 0.5) {
    vec2 p = vWpPos.zy - vec2(0.004, 0.083);
    float r = length(p), theta = atan(p.y, p.x);
    float sector = 1.0 - smoothstep(0.87, 1.08, abs(theta - 0.15));
    float wear = smoothstep(0.28, 0.61, ragged) * (1.0 - smoothstep(0.0006, 0.0038, abs(r - 0.019))) * sector;
    float score = abs(fract((theta + 0.5) * 2.0 + 0.5) - 0.5);
    float divisions = (1.0 - smoothstep(0.0007, 0.0014, abs(r - 0.0225))) * (1.0 - smoothstep(0.018, 0.065, score)) * sector;
    col = mix(col, vec3(0.25, 0.23, 0.16), 0.8 * wear);
    col = mix(col, wpInk, divisions);
    col *= 0.54 + 0.46 * smoothstep(0.009, 0.014, r);
    metal = mix(metal, 0.87, wear);
    rough -= 0.17 * wear;

    // An old spanner scored half-rings in the paint on each side of the
    // inspection port. Grease wicks out along its sill and washes down.
    vec2 q = vWpPos.zy;
    vec2 hub = q.x < 0.11 ? (q.y > 0.115 ? vec2(0.026, 0.144) : vec2(0.03, 0.076))
                           : vec2(0.184, q.y > 0.112 ? 0.134 : 0.092);
    float ring = length(q - hub) + (ragged - 0.5) * 0.0026;
    float wrench = (1.0 - smoothstep(0.00013, 0.00075, abs(ring - 0.0075))) * smoothstep(0.39, 0.54, n2.g);
    float seat = 1.0 - smoothstep(0.0043, 0.0064, ring);
    float streaks = texture(wpSheet, vec3((q.x - 0.15 * q.y) * 30.0, q.y * 3.0, 0.0)).g;
    float stain = smoothstep(0.059, 0.106, q.y + 0.04 * (streaks - 0.5)) * (1.0 - smoothstep(0.095, 0.099, q.y));
    stain *= 1.0 - smoothstep(0.029, 0.055, abs(q.x - 0.09) + (n1.r - 0.5) * 0.015);
    col = mix(col, vec3(0.021, 0.018, 0.014), 0.72 * seat + 0.8 * stain);
    col = mix(col, vec3(0.47, 0.41, 0.29), wrench * 0.9);
    rough = mix(rough, 0.19, max(stain, wrench));
    metal = mix(metal, 0.83, wrench);
    wpAo *= 1.0 - 0.5 * seat;
  }

  /* Worn parallel ways, a dark oil reservoir and light catching the turned edges. */
  bool slide = abs(vWpMark.z + 5.0) < 0.5;
  float tool = 0.0;
  if (slide) {
    float across = vWpPos.y + vWpPos.x, z = vWpPos.z;
    float oil = texture(wpSheet, vec3(z * 2.2, across * 31.0, 0.0)).r;
    float pocket = length(vec2(z - clamp(z, 0.108, 0.133), vWpPos.y - 0.1526));
    float bed = (1.0 - smoothstep(0.0031, 0.00365, pocket)) * smoothstep(-0.056, -0.053, vWpPos.x) * (1.0 - smoothstep(-0.05, -0.04, vWpPos.x));
    float ridge = abs(vWpPos.y - 0.1526);
    float wipe = 1.0 - smoothstep(0.0003, 0.001, abs(ridge - 0.0052));
    float mill = across * 6610.0;
    tool = sin(mill + 0.54 * n2.r) * (1.0 - smoothstep(0.85, 3.1, fwidth(mill)));
    col = mix(vec3(0.11, 0.13, 0.15), vec3(0.4, 0.46, 0.48), 0.32 + 0.62 * oil + 0.44 * wipe);
    col *= 1.0 + 0.09 * tool;
    col = mix(col, vec3(0.052, 0.033, 0.019), bed * 0.94);
    rough = 0.32 - 0.1 * oil - 0.11 * wipe + tool * 0.045;
    metal = 0.93 - bed * 0.29;
    wpAo *= 1.0 - 0.54 * bed;
  }
  if (abs(vWpMark.z + 8.0) < 0.5) {
    float r = length(vec2(abs(vWpPos.x) - 0.0315, vWpPos.y - 0.112)), z = vWpPos.z;
    float groove = 1.0 - smoothstep(0.0004, 0.0014, min(abs(z - 0.55745), abs(z - 0.56875)));
    float face = smoothstep(0.573, 0.578, z);
    float soot = 1.0 - smoothstep(0.0208, 0.0258, r + (n2.g - 0.5) * 0.002);
    float burn = smoothstep(0.554, 0.578, z + (n2.r - 0.5) * 0.003);
    vec3 oxide = mix(vec3(0.23,0.135,0.064), vec3(0.103,0.068,0.1), smoothstep(0.15,0.6,burn));
    oxide = mix(oxide, vec3(0.072,0.112,0.159), smoothstep(0.57,0.91,burn));
    float lamina = mix(z, r, face) * 5600.0;
    tool = sin(lamina) * (1.0 - smoothstep(1.2, 3.1, fwidth(lamina)));
    float lip = face * smoothstep(0.5773,0.5779,z) * smoothstep(0.024,0.026,r);
    col = mix(oxide, vec3(0.26,0.27,0.28), lip * 0.87) * (0.67 + 0.68 * n2.r + 0.21 * tool);
    col = mix(col, vec3(0.014,0.012,0.011), soot);
    metal = 0.92 - soot * 0.66;
    rough = 0.31 + 0.1 * n2.g + 0.4 * soot - 0.1 * lip;
    wpAo *= (1.0 - 0.7 * groove) * (1.0 - 0.58 * soot);
  }

  /* Temper colours: straw, then violet, then blue, fixed into metal that has been hot many times. */
  float temper = vWpFx.z * (0.7 + 0.6 * n2.r);
  vec3 heatTint = mix(vec3(1.0, 0.82, 0.5), mix(vec3(0.62, 0.42, 0.62), vec3(0.4, 0.52, 0.78), smoothstep(0.6, 0.95, temper)), smoothstep(0.3, 0.65, temper));
  col *= mix(vec3(1.0), heatTint, smoothstep(0.1, 0.4, temper) * 0.55 * metal);

  vec2 bump = (n3.ba - 0.5) * wpA.x * (1.0 - 0.7 * bare) + (s1.ba - 0.5) * wpA.y * 0.45 + (s2.ba - 0.5) * wpA.y * 0.35;
  bump += vec2(-0.55, 0.37) * twist;
  bump.y += 0.036 * tool;

  float lettering = 0.0;
  if (vWpMark.z > 0.5) {
    vec2 m = vWpMark.xy;
    if (all(greaterThan(m, vec2(0.0))) && all(lessThan(m, vec2(1.0)))) {
      float cell = floor(vWpMark.z + 0.5), ink = wpMarkAt(m, cell);
      vec2 e = vec2(0.012, 0.0);
      vec2 slope = vec2(wpMarkAt(m + e.xy, cell) - wpMarkAt(m - e.xy, cell), wpMarkAt(m + e.yx, cell) - wpMarkAt(m - e.yx, cell));
      float worn = smoothstep(0.12, 0.26, ragged) * (1.0 - bare * wpB.y);
      ink *= mix(1.0, worn, wpB.y);
      lettering = ink;
      col = mix(col, wpInk * mix(0.75, 1.1, n2.r), ink * mix(0.8, 0.92, wpB.y));
      metal *= 1.0 - ink * wpB.y;
      rough = mix(rough, 0.6, ink * 0.8);
      bump += slope * mix(0.75, 0.06, wpB.y);
    }
  }

  /* Rain. Hard finishes hold a broken film and standing drops; timber and rope drink it and only darken. */
  float drink = rope ? 1.0 : wpDrink;
  float upward = inverseTransformDirection(normal, viewMatrix).y;
  float reach = wpRain * smoothstep(-0.5, 0.45, upward) * (1.0 - 0.7 * occ);
  if (abs(vWpMark.z + 8.0) < 0.5) reach *= smoothstep(0.57, 0.578, vWpPos.z);
  float heated = max(wpHeat.x, wpSoak) * max(vWpFx.z, density.g);
  reach *= 1.0 - smoothstep(0.08, 0.46, heated + (n1.g - 0.5) * 0.16);
  float film = reach * smoothstep(0.3, 0.62, n1.r * 0.65 + n2.g * 0.35 + 0.16 * upward);
  col *= mix(1.0, 0.55, reach * drink);
  rough = mix(rough, 0.42, reach * drink * 0.8);
  float steel = slide ? 1.0 : wpB.z * bare;
  rough = mix(rough, min(rough, mix(0.44, 0.24, wpB.z)), film * 0.75 * (1.0 - drink));
  rough = mix(rough, min(rough, 0.19), steel);
  /* Gravity draws the film into narrow runs across the sides. */
  vec2 dripUv = vec2(vWpPos.z + vWpPos.x + n1.g * 0.002, vWpPos.y * 0.08);
  float run = smoothstep(0.6, 0.87, texture(wpSheet, vec3(dripUv * 5.5, 0.0)).g) * (1.0 - abs(upward)) * reach * (1.0 - drink);
  float catchment = reach * mix(0.08, 0.74 - 0.37 * wpB.x, wpB.z) * (slide ? 0.1 : 1.0);
  vec3 fine = wpBeads(vWpUv * 470.0, 0.23 * catchment), big = wpBeads(vWpUv * 205.0 + 0.37, 0.12 * catchment);
  vec3 bead = mix(fine, big, big.z);
  bead.z *= (1.0 - drink) * (1.0 - lettering * 0.9) * (1.0 - 0.65 * run) * (0.18 + 0.73 * wpB.z - 0.29 * wpB.x);
  /* A drop shades its upper rim and gathers light at its foot, so it reads even where nothing bright is reflected. */
  col *= 1.0 - 0.12 * bead.z - 0.14 * run;
  rough = mix(rough, 0.2, max(bead.z, run));
  bump = mix(bump * (1.0 - 0.5 * film), bead.xy * 0.42, bead.z);

  /* Tangent frame from the metre-scaled UVs. */
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
  vec2 du1 = dFdx(vWpUv), du2 = dFdy(vWpUv);
  vec3 a1 = cross(dp2, normal), a2 = cross(normal, dp1);
  vec3 T = a1 * du1.x + a2 * du2.x, B = a1 * du1.y + a2 * du2.y;
  float len = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  normal = normalize(normal + (T * bump.x + B * bump.y) * len);

  vec3 V = normalize(vViewPosition);
  float ndv = abs(dot(normal, V)), least = 0.25 - 0.1 * steel;
  /* Sky and wet floor reflected along exposed edges. Keep the baked shadow in sockets. */
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float rimLight = (1.0 - ndv) * (1.0 - ndv);
  float edge = min(1.0, vWpFx.x * 2.4) * (0.48 + 0.52 * ragged);
  float fill = 0.55 + 0.45 * dot(wn, vec3(-0.78, -0.46, 0.42));
  wpBounce = col * (0.08 + 0.22 * fill) * (1.0 - 0.76 * metal)
    + vec3(0.62, 0.81, 1.0) * (0.004 + 0.018 * edge + 0.046 * rimLight) * (0.32 + fill) * (0.65 + 0.7 * metal);
  float glint = 1.0 - smoothstep(0.08, 0.5, length(bead.xy - vec2(-0.25, 0.42)));
  wpBounce += vec3(0.73, 0.86, 1.0) * (bead.z * (0.26 * glint + 0.044 * max(-bead.y, 0.0)) + run * 0.018);

  if (vWpMark.z < -1.5 && vWpMark.z > -2.5) {
    /* Coated lens: a dark tube seen through it, a violet to sea-green bloom and one faint ghost off the inner glass. */
    normal = nonPerturbedNormal;
    vec2 c = (vWpMark.xy - 0.5) * 2.0, k = wpTilt(vWpMark.xy, normal) * 0.03;
    float tube = smoothstep(0.35, 1.0, length(c - k)), ghost = smoothstep(0.12, 0.0, abs(length(c + k * 0.6 + vec2(0.2, -0.24)) - 0.3));
    col = mix(vec3(0.2, 0.06, 0.26), vec3(0.05, 0.27, 0.24), smoothstep(-0.6, 0.7, c.y + k.y * 0.5)) * mix(0.75, 0.16, tube) + ghost * vec3(0.03, 0.07, 0.06);
    col *= smoothstep(1.0, 0.9, length(c));
    rough = least = 0.08; metal = 0.9; wpAo = 1.0;
  }

  diffuseColor.rgb = max(col, vec3(0.0));
  /* Relief too fine for a pixel turns into roughness instead of sparkle. */
  vec3 bend1 = dFdx(normal), bend2 = dFdy(normal);
  rough = clamp(rough, least, 1.0);
  roughnessFactor = min(1.0, pow(pow(rough, 4.0) + min(0.5 * (dot(bend1, bend1) + dot(bend2, bend2)), 0.16), 0.25));
  metalnessFactor = clamp(metal, 0.0, 1.0);

  /* Heat creeps out from the hottest spot, so vWpFx.z says how soon a point catches rather than how bright it is painted.
     Thin places follow the gun's heat at once; thick ones lag behind it, and stay lit in patches as the rest goes dark. */
  float core = vWpFx.z, lag = smoothstep(0.34, 0.66, n1.r * 0.6 + n2.g * 0.4);
  float level = mix(wpHeat.x, wpSoak, lag);
  float t = level * (1.12 + 0.16 * cav) - (1.0 - core) * 0.95 + (n1.g - 0.5) * 0.2 * level;
  /* Banked heat gathers at the heart of the coils or the bore: hotter and brighter there, and nowhere else. */
  float heart = wpHeat.y * smoothstep(0.45, 0.95, core);
  t += heart * 0.25;
  /* Locked: all of the hot metal flares at once, so the change shows even in the corner of the eye. */
  float flare = wpLock * level * smoothstep(0.3, 0.7, core);
  t += flare * 0.3;
  /* Eased off at the top, or the hottest metal would lose its shape in one flat patch. */
  t = clamp(t, 0.0, 1.3) * smoothstep(0.02, 0.2, core);
  t /= 1.0 + 0.36 * t * t;
  wpGlow = wpBlackBody(t) * wpHeat.z * (1.0 + 0.9 * heart + 0.7 * flare) * (0.45 + 0.6 * ndv) + vec3(1.0, 0.36, 0.07) * vWpFx.w;
  /* Light thrown by hot metal onto its neighbours. */
  float near = density.g, fire = wpHeat.x;
  if (abs(vWpMark.z + 6.0) < 0.5) {
    float strip = smoothstep(0.12, 0.9, fire + (core - 0.85) * 0.97);
    float tip = smoothstep(0.002, 0.011, abs(vWpPos.x));
    wpGlow = mix(wpGlow * 0.3, wpGlow, strip) + vec3(1.0, 0.085 + 0.31 * strip, 0.03)
      * (1.2 * strip * strip + 0.39 * max(0.0, -wpHeat.w));
    wpGlow *= 1.0 - tip * 0.57;
  }
  wpGlow += (col * 1.6 + 0.012) * vec3(1.0, 0.27, 0.05) * near * fire * fire * 2.4;
  /* The first pressure wave lights the hammer, rails and casing before the barrel heats up. */
  wpGlow += (col + 0.08 + edge * 0.22) * vec3(1.0, 0.33, 0.065) * max(0.0, -wpHeat.w)
    * smoothstep(0.0, 0.09, vWpPos.y) * (0.3 + 0.7 * max(0.0, vWpNrm.z)) * wpAo;

  if (vWpMark.z < -2.5 && vWpMark.z > -3.5) {
    /* Molten slag behind thick glass: crust plates drift at three depths, bright where they part, hotter towards the foot. */
    normal = nonPerturbedNormal;
    vec2 k = wpTilt(vWpUv, normal);
    float low = smoothstep(0.03, -0.034, vWpPos.y), sum = 0.0;
    for (int i = 0; i < 3; i++) {
      float dep = 0.0025 + 0.006 * float(i), scale = 11.0 - 2.5 * float(i);
      vec2 p = (vWpUv - k * dep) * vec2(scale, scale * 1.25) + vec2(0.37, 0.21) * float(i) + vec2(0.0, wpHeat.w * (0.4 + 0.25 * float(i)));
      float seam = 1.0 - smoothstep(0.0, 0.3, abs(texture(wpSheet, vec3(p, 0.0)).r - 0.5));
      sum += seam * seam * (0.3 + 0.16 * float(i));
    }
    float body = clamp(0.2 + 0.34 * low + 0.62 * sum * mix(0.6, 1.1, low), 0.0, 1.05), rim = pow(1.0 - ndv, 3.0);
    /* The slag sits back from the seams, so the thick glass goes dark there. */
    body *= smoothstep(-0.0185, -0.0125, vWpPos.y) * smoothstep(0.0145, 0.0085, vWpPos.y) * 0.6 + 0.4;
    wpGlow = wpBlackBody(body * (0.62 + 0.5 * wpHeat.x)) * wpHeat.z * (1.0 - 0.85 * rim) + vec3(0.05, 0.018, 0.006) * rim;
    diffuseColor.rgb = vec3(0.02, 0.009, 0.005);
    roughnessFactor = 0.07; metalnessFactor = 0.0; wpAo = 1.0;
  }
}
`;

const AO_BODY = /* glsl */`
reflectedLight.indirectDiffuse = (reflectedLight.indirectDiffuse + wpBounce) * wpAo;
reflectedLight.indirectSpecular *= wpAo * wpAo;
reflectedLight.directDiffuse *= mix(1.0, wpAo, 0.45);
reflectedLight.directSpecular *= mix(1.0, wpAo, 0.6);
/* The low sun on wet paint would bury colour and stencils, so highlights flatten towards a ceiling, a low one where there is no metal. */
{ vec3 s = reflectedLight.directSpecular; reflectedLight.directSpecular = s / (1.0 + max(s.r, max(s.g, s.b)) / mix(0.22, 1.5, metalnessFactor)); }
`;

export function createFinisher(ctx) {
  const sheet = buildSheet(ctx.rng.fork(41));

  /**
   * heat is the instance's shared uniform: x heat 0..1, y banked heat 0..1, z gain, w slag drift. heat.soak is a second one, the heat
   * still held by the thick parts, and heat.lock a third, 0..1 while the gun is overheated and will not fire. heat.fade thins the gun out below 1. paint is the CSS colour of painted parts.
   */
  function material(name, density, heat, paint) {
    const lib = ctx.systems.materials, f = FINISH[name];
    // The library's own wear is turned down because the edge tags here know exactly where the bevels are.
    const opts = { wear: 0.15, wetness: 0.4 };
    if (f.layers && paint) opts.tint = paint;
    const base = lib && !lib.stub ? lib.get(name, opts) : new THREE.MeshStandardMaterial({ ...f.base, ...(opts.tint && { color: paint }) });
    const m = base.clone();
    m.name = `weapon:${name}`;
    const uniforms = {
      wpSheet: { value: sheet }, wpDensity: { value: density.tex }, wpMin: { value: density.min }, wpSize: { value: density.size },
      wpInk: { value: new THREE.Vector3(...f.ink) }, wpBare: { value: new THREE.Vector4(...f.bare, f.bareRough) },
      wpTarnish: { value: new THREE.Vector4(...(f.tarnish || [0, 0, 0, 0])) },
      wpA: { value: new THREE.Vector4(f.grain, f.brush, f.wear, name === 'rubber' ? 0.35 : 0.8) },
      wpB: { value: new THREE.Vector4(f.layers, f.stencil, name === 'rubber' || name === 'charredWood' ? 0 : 1, f.lift || 1) }, wpHeat: heat,
      wpSoak: heat.soak, wpLock: heat.lock, uFade: heat.fade, wpRain: { value: 1 }, wpDrink: { value: name === 'charredWood' ? 1 : 0 },
      wpHue: { value: new THREE.Vector4(...(f.hue || new THREE.Color(paint).toArray()), f.hold) }, wpC: { value: new THREE.Vector3(f.rough, f.mottle, f.flat) },
    };
    // The depth prepass looks here, to treat a gun that is thinning out as one with holes.
    m.userData.uniforms = uniforms;
    m.onBeforeCompile = (shader, renderer) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${name === 'charredWood' ? '#define WP_WOOD\n' : ''}${FRAG_HEAD}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_FADE}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_BODY}`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += wpGlow;')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${AO_BODY}`);
      base.onBeforeCompile?.call(m, shader, renderer);
      // The library's rain is lost under this finish, so the guns wet themselves from the same live amount.
      if (shader.uniforms.mtRain) shader.uniforms.wpRain = shader.uniforms.mtRain;
      // The library chips every bevel alike. Guns chip where they are handled (Kit.contact), so theirs is held back here.
      const lay = shader.uniforms.mtPat;
      if (f.layers && lay) shader.uniforms.mtPat = { value: lay.value.clone().setW(lay.value.w - 0.42) };
    };
    m.customProgramCacheKey = () => `wp${name === 'charredWood' ? 'wood' : '1'}|${base.customProgramCacheKey?.() ?? ''}`;
    return m;
  }

  return { material, dispose: () => sheet.dispose() };
}
