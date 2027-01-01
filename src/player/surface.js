/**
 * One material for the whole suit. Each vertex carries its base colour, roughness, metalness, a detail layer and masks
 * for edge wear, occlusion, paint and patina, so steel, brass, canvas and rubber share a single draw call.
 * Detail comes from one texture array (a single sampler) and one tiling noise map, both generated here.
 */
import * as THREE from 'three';

export const LAYER = { steel: 0, quilt: 1, rubber: 2, web: 3, hide: 4, cast: 5, turned: 6, canvas: 7 };

/** tile: metres covered by one repeat of the detail layer. wear: how readily edges chip to bare metal or thread. */
export const SURF = {
  plate: { color: 0x2b2f36, rough: 0.36, metal: 0.84, layer: LAYER.steel, tile: 0.42, wear: 0.8 },
  plateDark: { color: 0x1a1d22, rough: 0.42, metal: 0.8, layer: LAYER.steel, tile: 0.36, wear: 0.65 },
  /** Faded hull paint on the salvaged hatch cover: the palest large shape on her. */
  hatch: { color: 0x64776d, rough: 0.46, metal: 0.12, layer: LAYER.steel, tile: 0.34, wear: 0.95 },
  steel: { color: 0x8b8a86, rough: 0.36, metal: 1, layer: LAYER.turned, tile: 0.16, wear: 0.3 },
  iron: { color: 0x55555a, rough: 0.52, metal: 0.95, layer: LAYER.cast, tile: 0.2, wear: 0.6 },
  brass: { color: 0x7c6440, rough: 0.46, metal: 1, layer: LAYER.cast, tile: 0.22, wear: 0.5, patina: 0.5 },
  copper: { color: 0xc67a52, rough: 0.42, metal: 1, layer: LAYER.turned, tile: 0.12, wear: 0.4, patina: 0.8 },
  quilt: { color: 0x625b4b, rough: 0.94, metal: 0, layer: LAYER.quilt, tile: 0.22, wear: 0.1 },
  canvas: { color: 0x5f5848, rough: 0.92, metal: 0, layer: LAYER.canvas, tile: 0.11, wear: 0.3 },
  /** Trousers: a darker, heavier cloth than the jacket, so the legs part from the trunk and the boots from the legs. */
  drill: { color: 0x45413a, rough: 0.96, metal: 0, layer: LAYER.canvas, tile: 0.14, wear: 0.2 },
  rubber: { color: 0x15181b, rough: 0.46, metal: 0, layer: LAYER.rubber, tile: 0.1, wear: 0.2 },
  web: { color: 0x2f2a21, rough: 0.88, metal: 0, layer: LAYER.web, tile: 0.05, wear: 0.35 },
  hide: { color: 0x4a2e1c, rough: 0.6, metal: 0, layer: LAYER.hide, tile: 0.09, wear: 0.4 },
  hideDark: { color: 0x231914, rough: 0.56, metal: 0, layer: LAYER.hide, tile: 0.08, wear: 0.35 },
};

const mod = (a, n) => ((a % n) + n) % n;
const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483647 - 58);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Tiling value noise with `cells` lattice cells across the image. */
function valueNoise(N, cx, cy, seed) {
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const fy = (y / N) * cy, iy = Math.floor(fy), ty = fy - iy, wy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < N; x++) {
      const fx = (x / N) * cx, ix = Math.floor(fx), tx = fx - ix, wx = tx * tx * (3 - 2 * tx);
      const a = hash(ix % cx, iy % cy, seed), b = hash((ix + 1) % cx, iy % cy, seed);
      const c = hash(ix % cx, (iy + 1) % cy, seed), d = hash((ix + 1) % cx, (iy + 1) % cy, seed);
      out[y * N + x] = a + (b - a) * wx + (c - a + (a - b - c + d) * wx) * wy;
    }
  }
  return out;
}

function fbm(N, cx, cy, oct, seed, gain = 0.5) {
  const out = new Float32Array(N * N);
  let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++) {
    const n = valueNoise(N, cx << o, cy << o, seed + o * 17);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    sum += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

/** Tiling cell noise: distance to the nearest point and the gap to the second nearest. */
function cells(N, c, seed) {
  const near = new Float32Array(N * N), gap = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = (x / N) * c, fy = (y / N) * c, ix = Math.floor(fx), iy = Math.floor(fy);
    let a = 9, b = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = mod(ix + i, c), gy = mod(iy + j, c);
      const d = Math.hypot(ix + i + hash(gx, gy, seed) - fx, iy + j + hash(gx, gy, seed + 5) - fy);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    near[y * N + x] = a; gap[y * N + x] = b - a;
  }
  return { near, gap };
}

const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Straight tiling scratches drawn into a height field. */
function scratches(h, N, count, seed, depth, long = 0.35) {
  for (let k = 0; k < count; k++) {
    let x = hash(k, 1, seed) * N, y = hash(k, 2, seed) * N;
    const a = hash(k, 3, seed) * Math.PI * 2, len = (0.05 + hash(k, 4, seed) * long) * N, d = depth * (0.3 + hash(k, 5, seed));
    const bend = (hash(k, 6, seed) - 0.5) * 0.004;
    for (let s = 0; s < len; s++) {
      const q = a + bend * s, fade = Math.sin((s / len) * Math.PI);
      x += Math.cos(q); y += Math.sin(q);
      h[mod(Math.round(y), N) * N + mod(Math.round(x), N)] -= d * fade;
    }
  }
}

function buildLayers(N) {
  const data = new Uint8Array(N * N * 4 * 8);
  const fine = fbm(N, 64, 64, 3, 11), mid = fbm(N, 12, 12, 4, 23), broad = fbm(N, 4, 4, 4, 31);
  const grit = valueNoise(N, 256, 256, 71);
  const brush = fbm(N, 4, 160, 2, 41), pores = cells(N, 34, 7), grain = cells(N, 26, 13);

  /** height in arbitrary units, rough as an offset around 0.5, normal strength k. */
  const write = (layer, height, rough, k) => {
    const o = layer * N * N * 4;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const dx = (height[y * N + mod(x + 1, N)] - height[y * N + mod(x - 1, N)]) * k;
      const dy = (height[mod(y + 1, N) * N + x] - height[mod(y - 1, N) * N + x]) * k;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1), q = o + i * 4;
      data[q] = (-dx * l * 0.5 + 0.5) * 255; data[q + 1] = (-dy * l * 0.5 + 0.5) * 255;
      data[q + 2] = Math.min(1, Math.max(0, height[i])) * 255;
      data[q + 3] = Math.min(1, Math.max(0, rough[i])) * 255;
    }
  };
  const make = (fn) => {
    const h = new Float32Array(N * N), r = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, v = fn(x / N, y / N, i); h[i] = v[0]; r[i] = v[1]; }
    return [h, r];
  };
  const tri = (v) => Math.abs(((v % 1) + 1) % 1 - 0.5) * 2;

  // Rolled plate, dressed with a grinder: long low waves, a faint one-way grain and a few scratches. No cell noise here,
  // because any pebbling reads as leather.
  {
    const [h, r] = make((u, v, i) => [0.62 + (broad[i] - 0.5) * 0.34 + (brush[i] - 0.5) * 0.022, 0.5 + (broad[i] - 0.5) * 0.75 + (brush[i] - 0.5) * 0.2 + (mid[i] - 0.5) * 0.3]);
    scratches(h, N, 46, 5, 0.1, 0.5);
    write(LAYER.steel, h, r, 1.5);
  }
  // Padded canvas: stitched diamonds, full in the middle and drawn tight at the thread, with short puckers running off it.
  // The rows wander a little, as hand-guided work does. Its weave is laid over it in the shader, at the scale of the thread.
  {
    const [h, r] = make((u, v, i) => {
      const wu = u + (broad[i] - 0.5) * 0.03, wv = v + (broad[mod(i + (N >> 1) * N, N * N)] - 0.5) * 0.03;
      const a = (wu + wv) * 2, b = (wu - wv) * 2, da = tri(a + 0.5), db = tri(b + 0.5);
      const ch = Math.min(da, db), run = da < db ? b : a, fill = 0.85 + 0.3 * broad[i];
      const puff = (1 - Math.exp(-ch * 5.5)) * 0.46 * fill, near = sstep(0.32, 0.02, ch);
      const pucker = Math.sin((run * 6 + broad[i] * 2) * Math.PI * 2) * near * sstep(0, 0.08, ch) * 0.05;
      const stitch = sstep(0.018, 0.008, ch) * sstep(0.35, 0.5, tri(run * 20));
      return [0.24 + puff + pucker + stitch * 0.16, 0.55 + (broad[i] - 0.5) * 0.4 - stitch * 0.1];
    });
    write(LAYER.quilt, h, r, 8);
  }
  // Moulded rubber: fine grain, scuffs.
  {
    const [h, r] = make((u, v, i) => [0.6 + (grit[i] - 0.5) * 0.09 + (fine[i] - 0.5) * 0.1, 0.48 + (mid[i] - 0.5) * 0.85]);
    scratches(h, N, 40, 77, 0.1, 0.12);
    write(LAYER.rubber, h, r, 2.6);
  }
  // Webbing: herringbone with raised selvedges.
  {
    const [h, r] = make((u, v, i) => {
      const z = tri(u * 4) * 0.5, rib = Math.sin((v * 22 + z * 5) * Math.PI * 2);
      return [0.5 + rib * 0.15 + Math.sin(u * Math.PI * 2 * 44) * 0.05 + (grit[i] - 0.5) * 0.1, 0.55 + (mid[i] - 0.5) * 0.5];
    });
    write(LAYER.web, h, r, 3.4);
  }
  // Waxed hide: pebbled grain and creases.
  {
    const [h, r] = make((u, v, i) => {
      const g = sstep(0, 0.35, grain.gap[i]), cr = sstep(0.06, 0, Math.abs(mid[i] - 0.5)) * 0.25;
      return [0.45 + g * 0.22 - cr + (fine[i] - 0.5) * 0.12, 0.42 + (broad[i] - 0.5) * 0.7 + (1 - g) * 0.15 + cr * 0.4];
    });
    write(LAYER.hide, h, r, 3);
  }
  // Sand-cast brass and iron.
  {
    const [h, r] = make((u, v, i) => {
      const pit = sstep(0.24, 0.04, pores.near[i]);
      return [0.6 + (fine[i] - 0.5) * 0.2 + (grit[i] - 0.5) * 0.07 - pit * 0.22, 0.45 + (mid[i] - 0.5) * 0.9 + pit * 0.25];
    });
    scratches(h, N, 50, 19, 0.12);
    write(LAYER.cast, h, r, 1.25);
  }
  // Machined and drawn metal: fine directional lines.
  {
    const [h, r] = make((u, v, i) => [0.6 + (brush[i] - 0.5) * 0.12, 0.5 + (brush[i] - 0.5) * 0.7 + (mid[i] - 0.5) * 0.6]);
    scratches(h, N, 60, 43, 0.12);
    write(LAYER.turned, h, r, 1.6);
  }
  // Waxed canvas: plain weave with slubs and fold lines.
  {
    const [h, r] = make((u, v, i) => {
      // Each thread passes over one neighbour and under the next; some are thicker than others.
      const a = u * 40, b = v * 40, ia = Math.floor(a), ib = Math.floor(b), ca = Math.cos((a - ia - 0.5) * Math.PI), cb = Math.cos((b - ib - 0.5) * Math.PI);
      const w = (ia + ib) & 1 ? ca * (0.55 + 0.45 * cb) * (0.8 + 0.4 * hash(ia, 3, 61)) : cb * (0.55 + 0.45 * ca) * (0.8 + 0.4 * hash(5, ib, 67));
      return [0.3 + w * 0.34 + (mid[i] - 0.5) * 0.16 + (broad[i] - 0.5) * 0.24, 0.62 - w * 0.14 + (mid[i] - 0.5) * 0.4];
    });
    write(LAYER.canvas, h, r, 2.6);
  }
  return data;
}

let shared = null;
function textures(renderer) {
  if (shared) return shared;
  const N = 512;
  const detail = new THREE.DataArrayTexture(buildLayers(N), N, N, 8);
  const M = 256, a = fbm(M, 4, 4, 5, 101), b = fbm(M, 16, 16, 4, 202, 0.62), c = fbm(M, 40, 3, 3, 303), d = cells(M, 14, 404);
  const nd = new Uint8Array(M * M * 4);
  for (let i = 0; i < M * M; i++) {
    nd[i * 4] = a[i] * 255; nd[i * 4 + 1] = b[i] * 255; nd[i * 4 + 2] = c[i] * 255; nd[i * 4 + 3] = Math.min(1, d.near[i]) * 255;
  }
  const noise = new THREE.DataTexture(nd, M, M);
  for (const t of [detail, noise]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
  }
  shared = { detail, noise };
  return shared;
}

/** Body parts that shade one another, as capsules. Filled in by the rig before each draw. */
export const SHADES = 11;

const VERT_HEAD = /* glsl */`
attribute vec4 aSurf; attribute vec4 aMask;
varying vec4 vSurf; varying vec4 vMask; varying vec3 vBind; varying vec3 vBindN; varying vec2 vDUv;
`;
const VERT_BODY = /* glsl */`
vSurf = aSurf; vMask = aMask; vBind = position; vBindN = normal; vDUv = uv;
`;

const FRAG_HEAD = /* glsl */`
uniform mediump sampler2DArray tDetail; uniform sampler2D tSuit;
uniform float uWet, uFade, uHeat; uniform vec3 uStripe, uRim;
uniform vec4 uOccA[${SHADES}], uOccB[${SHADES}], uFloor;
varying vec4 vSurf; varying vec4 vMask; varying vec3 vBind; varying vec3 vBindN; varying vec2 vDUv;
vec3 suitAlb; vec4 suitDet; float suitRough, suitMetal, suitCav, suitHot, suitBead, suitOcc, suitFold;
// Two planar lookups in the bind pose, blended by facing: never swims and has no seams at uv edges.
vec4 suitNoise(float s) {
  vec3 w = abs(vBindN); w.xz += 0.001; float k = smoothstep(0.35, 0.65, w.x / (w.x + w.z));
  return mix(texture2D(tSuit, vBind.xy * s), texture2D(tSuit, vBind.zy * s + 0.37), k);
}
// Light the rest of her body keeps off this point: the pack off the back, the skirt and trunk off the thighs, arms off the
// flanks. Each part is a capsule in view space; the ground takes what would come from below.
float suitShade(vec3 P, vec3 N) {
  float o = 1.0;
  for (int i = 0; i < ${SHADES}; i++) {
    vec3 a = uOccA[i].xyz, ab = uOccB[i].xyz - a;
    vec3 d = a + ab * clamp(dot(P - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0) - P;
    float l2 = max(dot(d, d), 1e-5), r = uOccA[i].w;
    o *= 1.0 - 0.88 * clamp(dot(N, d) * inversesqrt(l2) * 0.9 + 0.1, 0.0, 1.0) * min(1.0, r * r / l2);
  }
  float h = max(0.0, dot(uFloor.xyz, P) + uFloor.w);
  return o * (1.0 - 0.7 * (0.5 - 0.5 * dot(N, uFloor.xyz)) * exp(-h * 4.5));
}
// How much the cloth is pulled into folds here: shoulder, elbow, waist, fork and knee, in the bind pose.
float suitPull() {
  vec3 p = vec3(abs(vBind.x), vBind.yz);
  float d = min(min(distance(p, vec3(0.31, 1.45, 0.0)) / 0.15, distance(p, vec3(0.513, 1.274, -0.015)) / 0.16), min(distance(p, vec3(0.15, 0.55, 0.0)) / 0.2, distance(p, vec3(0.12, 0.9, 0.02)) / 0.17));
  return 1.0 - smoothstep(0.45, 1.0, min(d, abs(p.y - 1.13) / 0.12 + step(0.3, p.x)));
}
float suitDither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
`;

const FRAG_COLOR = /* glsl */`
if (uFade < 0.999 && suitDither() > uFade) discard;
{
  int layer = int(vSurf.z + 0.5);
  bool cloth = layer == 1 || layer == 3 || layer == 7;
  suitDet = texture(tDetail, vec3(vDUv, float(layer)));
  if (layer == 1) {
    vec4 weave = texture(tDetail, vec3(vDUv * 2.0, 7.0));
    suitDet.xy += (weave.xy - 0.5) * 1.2;
    suitDet.z += (weave.z - 0.5) * 0.16;
  }
  vec4 n1 = suitNoise(0.9), n2 = suitNoise(3.1), n3 = suitNoise(9.0);
  float ao = vMask.y, edge = vMask.x, hgt = suitDet.z;
  suitAlb = diffuseColor.rgb;
  suitMetal = vSurf.y;
  suitRough = vSurf.x + (suitDet.w - 0.5) * 0.34 + (n1.x - 0.5) * 0.2;
  // Broad tonal drift so large plates never read as one flat value.
  suitAlb *= cloth ? 0.93 + 0.14 * n1.x : 0.82 + 0.36 * n1.x + (n2.y - 0.5) * 0.14;
  // Folds run round the limb, across the pull, each dying out somewhere else. vDUv.y counts along it, in repeats of the layer.
  suitFold = 0.0;
  if (layer == 1 || layer == 7) {
    float ph = vDUv.y * (layer == 1 ? 21.0 : 13.0) + vDUv.x * 1.6 + (n1.y - 0.5) * 9.0;
    float pull = suitPull() * (0.45 + 0.55 * smoothstep(0.3, 0.7, n1.z));
    suitFold = cos(ph) * 0.5 * pull;
    suitAlb *= mix(1.0, 0.68 + 0.36 * smoothstep(-0.95, 0.4, sin(ph)), pull);
  }

  // Painted stripe with chipped borders.
  float band = 1.0 - smoothstep(0.93, 1.0, abs(vMask.z) + (n3.y - 0.5) * 0.1);
  float chips = smoothstep(0.55, 0.62, n3.y * 0.62 + n2.w * 0.22 + (1.0 - hgt) * 0.3 + edge * 0.35);
  float paint = band * (1.0 - chips);
  suitAlb = mix(suitAlb, uStripe * (0.78 + 0.4 * n2.x), paint);
  suitMetal = mix(suitMetal, 0.0, paint);
  suitRough = mix(suitRough, 0.5 + (n2.x - 0.5) * 0.35, paint);

  if (vSurf.y > 0.5) {
    // Edges rub to bright metal with a thin dark halo of old oxide around the break.
    // Bare metal needs contact: edges that stand proud, in the patches that get knocked. Every other edge stays black.
    float use = smoothstep(0.52, 0.7, n1.x * 0.55 + n2.x * 0.5) * smoothstep(0.6, 0.92, ao);
    float w = edge * 0.78 * use + (n3.y - 0.5) * 0.9 + (n2.x - 0.5) * 0.55 - (1.0 - ao) * 0.4 - 0.06;
    float bare = smoothstep(0.42, 0.62, w) * vSurf.w * (1.0 - paint * 0.4) * (0.35 + 0.65 * use);
    float halo = smoothstep(0.24, 0.42, w) * vSurf.w * (1.0 - bare);
    vec3 bright = suitAlb.r > suitAlb.b * 1.5 ? min(suitAlb * 1.5, vec3(0.8)) : vec3(0.3, 0.29, 0.27);
    suitAlb = mix(suitAlb, vec3(0.075, 0.05, 0.036), halo * 0.42);
    suitAlb = mix(suitAlb, bright, bare * 0.85);
    suitMetal = mix(suitMetal, 1.0, bare);
    suitRough = mix(suitRough, 0.36 + n3.x * 0.18, bare);
    // Rust bleeding down from sheltered seams.
    float rust = smoothstep(0.5, 0.78, n2.z * 0.75 + (1.0 - ao) * 0.62 - 0.1) * (1.0 - bare) * step(vMask.w, 0.01);
    suitAlb = mix(suitAlb, vec3(0.115, 0.05, 0.024) * (0.6 + n3.y), rust * 0.6);
    suitMetal = mix(suitMetal, 0.15, rust * 0.7);
    suitRough = mix(suitRough, 0.86, rust * 0.7);
    // Verdigris in the recesses of brass and copper.
    float green = vMask.w * smoothstep(0.42, 0.72, (1.0 - ao) * 0.85 + n2.x * 0.42 + n1.y * 0.3 - edge * 0.45);
    suitAlb = mix(suitAlb, vec3(0.07, 0.16, 0.135) * (0.75 + 0.5 * n3.x), green * 0.85);
    suitMetal = mix(suitMetal, 0.08, green * 0.9);
    suitRough = mix(suitRough, 0.84, green * 0.9);
  } else {
    // Cloth and rubber fade and fray where they stand proud.
    float worn = smoothstep(0.55, 0.95, hgt * 0.55 + edge * 0.5 + (n2.y - 0.4) * 0.7) * vSurf.w * 2.0;
    suitAlb = mix(suitAlb, suitAlb * 1.65 + 0.012, clamp(worn, 0.0, 1.0));
    suitAlb *= cloth ? mix(layer == 1 ? 0.6 : 0.5, 1.04, layer == 1 ? smoothstep(0.2, 0.46, hgt) : smoothstep(0.15, 0.72, hgt)) : 0.8 + 0.3 * hgt;
    // Salt bloom where sea water has dried.
    suitAlb = mix(suitAlb, vec3(0.3, 0.29, 0.26), smoothstep(0.6, 0.85, n2.x * 0.6 + n1.y * 0.4) * 0.07 * float(cloth));
  }
  // Soot and grease collect where the voxel occlusion is low, silt near the boots.
  float grime = smoothstep(0.62, 0.12, ao + (n2.x - 0.5) * 0.45);
  suitAlb = mix(suitAlb, vec3(0.03, 0.029, 0.027), grime * 0.62);
  suitRough = mix(suitRough, 0.88, grime * 0.55);
  suitMetal *= 1.0 - grime * 0.55;
  float silt = smoothstep(0.24, 0.0, vBind.y + (n2.y - 0.5) * 0.4) * (0.35 + 0.65 * n3.y);
  suitAlb = mix(suitAlb, vec3(0.13, 0.115, 0.09), silt * 0.4);
  suitRough = mix(suitRough, 0.8, silt * 0.5);
  suitCav = mix(0.16, 1.0, smoothstep(0.05, 0.95, ao));

  // Rain. Cloth soaks it up and darkens; hard parts carry a film on top, runs down the sides, and beads between them.
  float upF = clamp(vBindN.y * 0.6 + 0.4, 0.0, 1.0);
  float runs = smoothstep(0.52, 0.62, n2.z) * smoothstep(0.3, 0.6, n1.y + 0.1);
  float wet = uWet * mix(0.5, 1.0, ao);
  suitBead = 0.0;
  if (cloth) {
    // Shoulders and whatever faces the sky are soaked through, with an edge where the water has crept to.
    float soak = wet * smoothstep(0.42, 0.56, upF * 0.72 + runs * 0.3 + (n2.x - 0.5) * 0.45);
    suitAlb *= 1.0 - soak * 0.46;
    suitRough = mix(suitRough, 0.52, soak * 0.75);
  } else {
    float film = wet * clamp(upF * upF * 0.8 + runs, 0.0, 1.0);
    suitAlb *= 1.0 - film * 0.22 * (1.0 - suitMetal);
    suitRough = mix(suitRough, 0.12, film * 0.85);
    // Beads in two sizes, thinned out so they cluster; a run wipes the ones in its path.
    float big = suitNoise(5.0).w, small = suitNoise(11.0).w, some = smoothstep(0.42, 0.6, n3.x * 0.5 + n2.y * 0.5);
    suitBead = max(smoothstep(0.3, 0.08, big), smoothstep(0.34, 0.12, small) * 0.55) * some * (1.0 - runs) * wet;
    // Too small to resolve at a distance: let them go before they shimmer.
    suitBead *= smoothstep(0.0035, 0.0012, length(fwidth(vBind)));
    suitRough = mix(suitRough, 0.07, clamp(suitBead * 1.6, 0.0, 1.0));
  }
  suitRough = clamp(suitRough, 0.07, 1.0);
  suitHot = uHeat * step(0.7, vMask.w) * smoothstep(0.95, 0.25, ao);
  diffuseColor.rgb = suitAlb;
}
`;

const FRAG_NORMAL = /* glsl */`
{
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 s0 = dFdx(vDUv), s1 = dFdy(vDUv);
  vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
  vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
  float det = max(dot(T, T), dot(B, B)), k = det == 0.0 ? 0.0 : inversesqrt(det);
  vec2 d = suitDet.xy * 2.0 - 1.0 - vec2(0.0, suitFold);
  normal = normalize(normal + (T * d.x + B * d.y) * k * 0.95);
  // Beads stand up from the plate: bump from the screen-space slope of their height, 1.4 mm at most.
  vec3 r1 = cross(q1, normal), r2 = cross(normal, q0);
  float dt = dot(q0, r1), hs = 0.0014;
  if (abs(dt) > 1e-12) normal = normalize(normal - clamp(vec3((r1 * dFdx(suitBead) + r2 * dFdy(suitBead)) * hs / dt), -0.9, 0.9));
}
`;

/** Compile-stable material: every variant shares one program. */
export function suitMaterial(ctx, { stripe = 0xc58a2a, wet = 0.75 } = {}) {
  const { detail, noise } = textures(ctx.renderer);
  const u = {
    tDetail: { value: detail }, tSuit: { value: noise }, uWet: { value: wet }, uFade: { value: 1 },
    uHeat: { value: 0 }, uFloor: { value: new THREE.Vector4(0, 1, 0, 0) },
    uOccA: { value: Array.from({ length: SHADES }, () => new THREE.Vector4()) }, uOccB: { value: Array.from({ length: SHADES }, () => new THREE.Vector4()) }, uRim: { value: new THREE.Color(0.36, 0.36, 0.35) }, uStripe: { value: new THREE.Color(stripe) },
  };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.name = 'warden-suit';
  m.userData.uniforms = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = VERT_HEAD + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
    s.fragmentShader = FRAG_HEAD + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = suitRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = suitMetal;')
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += vec3(1.0, 0.24, 0.04) * suitHot * suitHot * 2.2;
        // A trace of cool light from above, enough to find her outline in the dark and no more: shade has to stay shade.
        suitOcc = suitShade(-vViewPosition, normal);
        {
          vec3 vd = normalize(vViewPosition);
          float up = dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), sky = 0.12 + 0.88 * clamp(up * 0.5 + 0.5, 0.0, 1.0);
          float rim = pow(1.0 - clamp(dot(normal, vd), 0.0, 1.0), 3.5) * smoothstep(-0.1, 0.6, up);
          // Cool from the sky, warmer where the floor sends it back; where she touches cover or herself there is none.
          vec3 tone = mix(vec3(1.0, 0.82, 0.66), vec3(0.94, 1.0, 1.06), clamp(up * 0.5 + 0.5, 0.0, 1.0));
          totalEmissiveRadiance += uRim * tone * suitCav * suitOcc * cwAmbient(-vViewPosition) * sky * (suitAlb * 0.08 + rim * 0.018);
        }`)
      .replace('#include <aomap_fragment>', `
        // Beside a furnace the lamp light would burn her out to one flat colour: roll the top off and keep the shape.
        {
          float lit = max(max(reflectedLight.directDiffuse.r, reflectedLight.directDiffuse.g), reflectedLight.directDiffuse.b), over = max(0.0, lit - 0.42);
          reflectedLight.directDiffuse *= lit > 0.42 ? (0.42 + over / (1.0 + over * 1.9)) / lit : 1.0;
          float glint = max(max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.g), reflectedLight.directSpecular.b), hotter = max(0.0, glint - 1.1);
          reflectedLight.directSpecular *= glint > 1.1 ? (1.1 + hotter / (1.0 + hotter * 0.7)) / glint : 1.0;
        }
        reflectedLight.indirectDiffuse *= suitCav * suitOcc;
        reflectedLight.directDiffuse *= mix(0.6, 1.0, suitOcc);
        reflectedLight.indirectSpecular *= clamp(pow(suitCav, 1.4) + 0.05, 0.0, 1.0) * mix(0.25, 1.0, suitOcc);
        reflectedLight.directSpecular *= mix(0.55, 1.0, suitCav);`);
  };
  m.customProgramCacheKey = () => 'warden-suit-15';
  return m;
}

/** Smoked amber glass: dark at the rim, a warm depth gradient behind it, and a sharp wet reflection. */
export function visorMaterial() {
  const u = { uFade: { value: 1 }, uGlow: { value: 1 } };
  const m = new THREE.MeshPhysicalMaterial({ color: 0x1a0d04, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 1, ior: 1.7 });
  m.name = 'warden-visor';
  m.userData.uniforms = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = `varying vec2 vV;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvV = uv;')}`;
    s.fragmentShader = `uniform float uFade, uGlow; varying vec2 vV;\n${s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFade) discard;`)
      .replace('#include <emissivemap_fragment>', `
        // vV.x runs across the slit, vV.y up it. View-dependent shift fakes a lamp set behind the glass.
        vec3 vd = normalize(vViewPosition);
        float ndv = clamp(dot(normal, vd), 0.0, 1.0);
        float across = 1.0 - pow(abs(vV.x * 2.0 - 1.0), 2.6), up = vV.y + (vd.y - 0.2) * 0.35;
        float g = across * smoothstep(-0.1, 0.35, up) * smoothstep(1.15, 0.5, up) * (0.25 + 0.75 * ndv);
        // A faint filament low in the slot that falls off fast: smoked glass, not a light strip.
        float line = exp(-pow((up - 0.42) * 7.0, 2.0)) * pow(across, 1.6);
        float hot = exp(-pow((vV.x - 0.5 + vd.x * 0.3) * 4.2, 2.0));
        totalEmissiveRadiance += (vec3(0.03, 0.009, 0.0014) * g + vec3(0.13, 0.038, 0.005) * line * (0.12 + 0.88 * hot)) * uGlow;`)}`;
  };
  m.customProgramCacheKey = () => 'warden-visor-2';
  return m;
}

/** Stencilled markings on a transparent sheet, one draw call for all decals. Cells are listed in DECALS. */
export const DECALS = { name: [0, 0, 0.5, 0.25], number: [0.5, 0, 0.5, 0.5], depth: [0, 0.25, 0.5, 0.25], warn: [0, 0.5, 0.5, 0.25], arrow: [0.5, 0.5, 0.25, 0.25], lot: [0, 0.75, 0.5, 0.25] };

export function decalMaterial({ name = 'VOSS', number = '07' } = {}) {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = (s, px, x, y, w) => { g.font = `700 ${px}px Bahnschrift, "DIN Alternate", "Arial Narrow", sans-serif`; g.fillText(s, x, y, w); };
  text(name, 104, 128, 68, 236);
  text(number, 232, 384, 136, 236);
  text('HESPER DEEP', 34, 128, 172, 236); text('SALVAGE  W.14', 26, 128, 214, 236);
  g.lineWidth = 5; g.strokeRect(10, 266, 236, 108); text('VENT BEFORE', 34, 128, 300, 220); text('OPENING', 34, 128, 342, 220);
  g.beginPath(); g.moveTo(272, 340); g.lineTo(320, 272); g.lineTo(368, 340); g.lineTo(336, 340); g.lineTo(336, 374); g.lineTo(304, 374); g.lineTo(304, 340); g.fill();
  text('NO. 3118  300 M', 27, 128, 416, 236); text('TESTED', 27, 128, 454, 236);
  // Break the paint up so it reads as sprayed and scraped.
  const img = g.getImageData(0, 0, S, S), chip = fbm(S, 40, 40, 4, 555, 0.6);
  for (let i = 0; i < S * S; i++) img.data[i * 4 + 3] *= sstep(0.4, 0.5, 1 - chip[i]) * 0.85;
  // Stencil bridges.
  for (let y = 0; y < 256; y++) for (const x0 of [330, 440]) for (let x = x0; x < x0 + 7; x++) img.data[(y * S + x) * 4 + 3] = 0;
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ color: 0xb9b29c, alphaMap: null, map: t, transparent: true, depthWrite: false, roughness: 0.75, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.name = 'warden-decal';
  return m;
}
