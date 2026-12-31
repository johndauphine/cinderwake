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
 * grain: cast texture strength, brush: scratch strength, wear: how far edges have chipped,
 * lift: brightens the library colour, since a gun in shade must still read against dark ground,
 * layers: 1 if there is paint and primer over the metal, stencil: 1 for painted marks, 0 for stamped ones.
 * base is only used while the materials system is missing.
 */
const FINISH = {
  blackIron: { lift: 1.5, bare: [0.27, 0.262, 0.255], bareRough: 0.34, grain: 0.55, brush: 0.35, wear: 0.26, layers: 0, stencil: 0, ink: [0.5, 0.49, 0.46], base: { color: 0x2b2f31, metalness: 0.85, roughness: 0.5 } },
  brass: { bare: [0.86, 0.66, 0.34], bareRough: 0.2, grain: 0.18, brush: 0.55, wear: 0.4, layers: 0, stencil: 0, ink: [0.06, 0.045, 0.03], base: { color: 0x9a7238, metalness: 1, roughness: 0.36 } },
  verdigrisCopper: { bare: [0.8, 0.42, 0.27], bareRough: 0.28, grain: 0.35, brush: 0.4, wear: 0.42, layers: 0, stencil: 0, ink: [0.04, 0.04, 0.03], base: { color: 0x6d6a55, metalness: 0.75, roughness: 0.55 } },
  paintedSteel: { lift: 1.15, bare: [0.42, 0.41, 0.4], bareRough: 0.32, grain: 0.22, brush: 0.5, wear: 0.33, layers: 1, stencil: 1, ink: [0.78, 0.7, 0.55], base: { color: 0x43585a, metalness: 0.05, roughness: 0.48 } },
  rubber: { lift: 1.35, bare: [0.075, 0.075, 0.072], bareRough: 0.62, grain: 0.7, brush: 0.12, wear: -0.7, layers: 0, stencil: 0, ink: [0.02, 0.02, 0.02], base: { color: 0x191b1c, metalness: 0, roughness: 0.78 } },
  charredWood: { bare: [0.15, 0.088, 0.05], bareRough: 0.5, grain: 0.3, brush: 0.3, wear: 0.24, layers: 0, stencil: 0, ink: [0.02, 0.015, 0.01], base: { color: 0x3a2418, metalness: 0, roughness: 0.62 } },
  suitPlate: { bare: [0.4, 0.39, 0.37], bareRough: 0.32, grain: 0.4, brush: 0.4, wear: 0.45, layers: 1, stencil: 1, ink: [0.72, 0.5, 0.2], base: { color: 0x34393a, metalness: 0.4, roughness: 0.52 } },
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
  // Yard script: a stem with one to three branches, so no two glyphs match a real alphabet.
  const glyph = (x, y, w, h, lw) => {
    const stem = x + w * rng.pick([0.15, 0.5, 0.85]);
    line(lw, [stem, y], [stem, y + h]);
    const k = rng.int(1, 3);
    for (let i = 0; i < k; i++) {
      const yy = y + h * rng.pick([0.08, 0.35, 0.62, 0.92]), side = stem > x + w * 0.5 ? x : x + w;
      if (rng() < 0.5) line(lw, [stem, yy], [side, yy]); else line(lw, [stem, yy], [side, yy + h * rng.pick([-0.25, 0.25])]);
    }
    if (rng() < 0.35) g.fillRect(x + w * 0.35, y + h + lw, w * 0.3, lw);
  };
  const script = (n, x, y, w, h, lw) => { for (let i = 0; i < n; i++) glyph(x + (i * w) / n, y, (w / n) * 0.62, h, lw); };

  // A wave parted by a wedge.
  cell(MARK.crest, () => {
    line(13, [128, 34], [92, 150], [164, 150], [128, 34]);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) line(10, [128 + s * 54, 88 + i * 30], [128 + s * 84, 70 + i * 30], [128 + s * 112, 88 + i * 30]);
    script(6, 34, 186, 194, 34, 7);
  });
  cell(MARK.serialT, () => { text('TB-0417', 128, 84, 62); g.fillRect(16, 124, 224, 6); script(9, 20, 148, 222, 28, 6); text('HESPER DEEP', 128, 212, 30); });
  cell(MARK.chevron, () => { for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(i * 60, 250); g.lineTo(i * 60 + 90, 6); g.lineTo(i * 60 + 122, 6); g.lineTo(i * 60 + 32, 250); g.fill(); } });
  cell(MARK.dial, () => {
    g.lineWidth = 6; g.beginPath(); g.arc(128, 128, 116, 0, 7); g.stroke();
    for (let i = 0; i <= 30; i++) {
      const a = Math.PI * (0.75 + (1.5 * i) / 30), big = i % 5 === 0;
      line(big ? 8 : 4, [128 + Math.cos(a) * 106, 128 + Math.sin(a) * 106], [128 + Math.cos(a) * (big ? 78 : 90), 128 + Math.sin(a) * (big ? 78 : 90)]);
    }
    g.lineWidth = 16; g.beginPath(); g.arc(128, 128, 66, Math.PI * 1.85, Math.PI * 2.25); g.stroke();
    script(3, 98, 178, 66, 22, 5);
  });
  // Two bores behind a gate.
  cell(MARK.crestH, () => {
    g.lineWidth = 13;
    for (const x of [88, 168]) { g.beginPath(); g.arc(x, 90, 36, 0, 7); g.stroke(); }
    line(13, [30, 142], [226, 142]); line(13, [30, 32], [30, 148]); line(13, [226, 32], [226, 148]);
    script(6, 34, 184, 194, 34, 7);
  });
  cell(MARK.serialH, () => { text('HG-22', 128, 84, 76); g.fillRect(16, 130, 224, 6); script(9, 20, 152, 222, 28, 6); text('TWIN BORE', 128, 214, 30); });
  // A barb over three tide lines.
  cell(MARK.crestL, () => {
    line(13, [22, 80], [206, 80]); line(13, [236, 80], [178, 46]); line(13, [236, 80], [178, 114]);
    for (let i = 0; i < 3; i++) line(8, [40 + i * 20, 130 + i * 15], [216 - i * 20, 130 + i * 15]);
    script(6, 34, 190, 194, 34, 7);
  });
  cell(MARK.serialL, () => { text('LS-09', 128, 84, 76); g.fillRect(16, 130, 224, 6); script(9, 20, 152, 222, 28, 6); text('LINE CLEAR', 128, 214, 30); });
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
uniform vec3 wpMin, wpSize, wpInk; uniform vec4 wpBare, wpA, wpB, wpHeat;
float wpAo = 1.0; vec3 wpGlow = vec3(0.0);

/* Furnace range only: dull red, then #ff5a14, then #ffc36b. */
vec3 wpBlackBody(float t) {
  vec3 c = mix(vec3(0.42, 0.012, 0.0), vec3(1.0, 0.102, 0.007), smoothstep(0.08, 0.55, t));
  c = mix(c, vec3(1.0, 0.546, 0.147), smoothstep(0.5, 1.0, t));
  return c * t * t * (0.3 + 1.1 * t * t);
}
float wpMarkAt(vec2 m, float cell) {
  float c = cell - 1.0;
  vec2 base = vec2(mod(c, 4.0), floor(c / 4.0));
  return texture(wpSheet, vec3((base + vec2(m.x, 1.0 - m.y)) * 0.25, 2.0)).r;
}
`;

const FRAG_BODY = /* glsl */`
{
  vec4 n1 = texture(wpSheet, vec3(vWpUv * 4.3, 0.0));
  vec4 n2 = texture(wpSheet, vec3(vWpUv * 21.0 + 0.31, 0.0));
  vec4 n3 = texture(wpSheet, vec3(vWpUv * 38.0 + 0.17, 0.0));
  vec4 s1 = texture(wpSheet, vec3(vWpUv * 9.0, 1.0));
  vec4 s2 = texture(wpSheet, vec3(vWpUv.yx * 27.0 + 0.43, 1.0));
  float tone = vWpMark.w;

  vec3 q = (vWpPos + normalize(vWpNrm) * 0.0075 - wpMin) / wpSize;
  float occ = smoothstep(0.1, 0.42, texture(wpDensity, q).r);
  float cav = clamp(max(vWpFx.y * 0.85, occ), 0.0, 1.0);
  wpAo = 1.0 - 0.78 * cav;

  /* Edge chips: the bevel tag sets where, the noise sets the ragged outline. */
  float ragged = n2.r * 0.62 + n3.g * 0.38;
  float chip = vWpFx.x * (0.35 + 1.15 * n1.r) + (ragged - 0.5) * 1.05 - (1.0 - wpA.z) - occ * 0.5;
  float bare = smoothstep(0.0, 0.07, chip);
  float primer = wpB.x * smoothstep(-0.1, -0.05, chip) * (1.0 - bare);
  float hair = smoothstep(0.35, 0.9, s1.r + s2.r * 0.45) * wpA.y * (0.35 + 0.65 * n1.g);
  bare = max(bare, hair * 0.6);

  vec3 col = diffuseColor.rgb * wpB.w * mix(0.74, 1.22, n1.r) * mix(0.84, 1.14, tone);
  col = mix(col, col * vec3(0.55, 0.5, 0.46), smoothstep(0.52, 0.8, n2.g) * 0.55);
  col = mix(col, vec3(0.19, 0.075, 0.035), primer * 0.85);
  col = mix(col, wpBare.rgb * mix(0.72, 1.1, n2.r), bare);

  float rough = roughnessFactor + (n2.g - 0.5) * 0.3 + (n1.r - 0.5) * 0.22 + (tone - 0.5) * 0.12;
  rough = mix(rough, wpBare.a + (n3.r - 0.5) * 0.28, bare);
  float metal = mix(metalnessFactor, wpB.z, bare) * (1.0 - primer);

  /* Oil and soot settle where nobody can wipe. */
  float grime = clamp(cav * 0.75 + smoothstep(0.6, 0.9, n1.g) * 0.25, 0.0, 1.0) * wpA.w;
  col = mix(col, vec3(0.022, 0.019, 0.016), grime);
  rough = mix(rough, 0.72, grime * 0.7);
  metal *= 1.0 - grime * 0.6;

  /* Temper colours: straw, then violet, then blue, fixed into metal that has been hot many times. */
  float temper = vWpFx.z * (0.7 + 0.6 * n2.r);
  vec3 heatTint = mix(vec3(1.0, 0.82, 0.5), mix(vec3(0.62, 0.42, 0.62), vec3(0.4, 0.52, 0.78), smoothstep(0.6, 0.95, temper)), smoothstep(0.3, 0.65, temper));
  col *= mix(vec3(1.0), heatTint, smoothstep(0.1, 0.4, temper) * 0.55 * metal);

  vec2 bump = (n3.ba - 0.5) * wpA.x * (1.0 - 0.7 * bare) + (s1.ba - 0.5) * wpA.y * 1.5 + (s2.ba - 0.5) * wpA.y * 0.8;

  if (vWpMark.z > 0.5) {
    vec2 m = vWpMark.xy;
    if (all(greaterThan(m, vec2(0.0))) && all(lessThan(m, vec2(1.0)))) {
      float cell = floor(vWpMark.z + 0.5), ink = wpMarkAt(m, cell);
      vec2 e = vec2(0.012, 0.0);
      vec2 slope = vec2(wpMarkAt(m + e.xy, cell) - wpMarkAt(m - e.xy, cell), wpMarkAt(m + e.yx, cell) - wpMarkAt(m - e.yx, cell));
      float worn = smoothstep(0.24, 0.42, ragged) * (1.0 - bare * wpB.y);
      ink *= mix(1.0, worn, wpB.y);
      col = mix(col, wpInk * mix(0.75, 1.1, n2.r), ink * mix(0.8, 0.92, wpB.y));
      metal *= 1.0 - ink * wpB.y;
      rough = mix(rough, 0.6, ink * 0.8);
      bump += slope * mix(0.75, 0.06, wpB.y);
    }
  }

  /* Tangent frame from the metre-scaled UVs. */
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
  vec2 du1 = dFdx(vWpUv), du2 = dFdy(vWpUv);
  vec3 a1 = cross(dp2, normal), a2 = cross(normal, dp1);
  vec3 T = a1 * du1.x + a2 * du2.x, B = a1 * du1.y + a2 * du2.y;
  float len = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  normal = normalize(normal + (T * bump.x + B * bump.y) * len);

  diffuseColor.rgb = max(col, vec3(0.0));
  roughnessFactor = clamp(rough, 0.08, 1.0);
  metalnessFactor = clamp(metal, 0.0, 1.0);

  /* Cooler skin forms where air moves, so hot metal is never one flat colour. */
  float t = clamp(wpHeat.x * vWpFx.z * mix(0.78, 1.14, n2.r), 0.0, 1.1);
  wpGlow = wpBlackBody(t) * wpHeat.z + vec3(1.0, 0.36, 0.07) * (vWpFx.w > 1.0 ? vWpFx.w - 1.0 : vWpFx.w * wpHeat.y) * mix(0.7, 1.2, n1.r);
}
`;

const AO_BODY = /* glsl */`
reflectedLight.indirectDiffuse *= wpAo;
reflectedLight.indirectSpecular *= wpAo * wpAo;
reflectedLight.directDiffuse *= mix(1.0, wpAo, 0.45);
reflectedLight.directSpecular *= mix(1.0, wpAo, 0.6);
`;

export function createFinisher(ctx) {
  const sheet = buildSheet(ctx.rng.fork(41));

  /** heat is the instance's shared uniform: x heat 0..1, y pulse, z gain. paint is the CSS colour of painted parts. */
  function material(name, density, heat, paint) {
    const lib = ctx.systems.materials, f = FINISH[name];
    // The library's own wear is turned down because the edge tags here know exactly where the bevels are.
    const opts = { wear: 0.34, wetness: 0.4 };
    if (f.layers && paint) opts.tint = paint;
    const base = lib && !lib.stub ? lib.get(name, opts) : new THREE.MeshStandardMaterial({ ...f.base, ...(opts.tint && { color: paint }) });
    const m = base.clone();
    m.name = `weapon:${name}`;
    const uniforms = {
      wpSheet: { value: sheet }, wpDensity: { value: density.tex }, wpMin: { value: density.min }, wpSize: { value: density.size },
      wpInk: { value: new THREE.Vector3(...f.ink) }, wpBare: { value: new THREE.Vector4(...f.bare, f.bareRough) },
      wpA: { value: new THREE.Vector4(f.grain, f.brush, f.wear, name === 'rubber' ? 0.35 : 0.8) },
      wpB: { value: new THREE.Vector4(f.layers, f.stencil, name === 'rubber' || name === 'charredWood' ? 0 : 1, f.lift || 1) }, wpHeat: heat,
    };
    m.onBeforeCompile = (shader, renderer) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_BODY}`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += wpGlow;')
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${AO_BODY}`);
      base.onBeforeCompile?.call(m, shader, renderer);
    };
    m.customProgramCacheKey = () => `wp1|${base.customProgramCacheKey?.() ?? ''}`;
    return m;
  }

  return { material, dispose: () => sheet.dispose() };
}
