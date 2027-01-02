/** GPU texture baking: tileable noise, then height field -> packed PBR maps for every recipe. */
import * as THREE from 'three';

const VERT = /* glsl */`
in vec3 position; in vec2 uv; out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const HEAD = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv;
float sat(float x) { return clamp(x, 0.0, 1.0); }
float rm(float x, float a, float b) { return clamp((x - a) / (b - a), 0.0, 1.0); }
float h1(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
`;

const PERIODIC = /* glsl */`
// Gradient noise with period k, about -1..1.
float gd(vec2 i, vec2 o, vec2 f, float k, float s) {
  return dot(normalize(h22(mod(i + o, k) + s) * 2.0 - 1.0 + 1e-4), f - o);
}
float pn(vec2 p, float k, float s) {
  p *= k; vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 1.45 * mix(mix(gd(i, vec2(0, 0), f, k, s), gd(i, vec2(1, 0), f, k, s), u.x),
                    mix(gd(i, vec2(0, 1), f, k, s), gd(i, vec2(1, 1), f, k, s), u.x), u.y);
}
float fbm(vec2 p, float k, float s) {
  float a = 0.55, r = 0.0;
  for (int i = 0; i < 7; i++) { r += a * pn(p, k, s + float(i) * 17.0); k *= 2.0; a *= 0.5; }
  return r;
}
float ridge(vec2 p, float k, float s) {
  float a = 0.5, r = 0.0;
  for (int i = 0; i < 6; i++) { float n = 1.0 - abs(pn(p, k, s + float(i) * 13.0)); r += a * n * n; k *= 2.0; a *= 0.5; }
  return r;
}
// x: nearest distance, y: distance to the cell border, z: cell random.
vec3 worley(vec2 p, float k, float s) {
  p *= k; vec2 i = floor(p), f = p - i; float d1 = 9.0, d2 = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), c = mod(i + g, k); float d = length(g + h22(c + s) - f);
    if (d < d1) { d2 = d1; d1 = d; id = h2(c + s + 5.0); } else if (d < d2) d2 = d;
  }
  return vec3(d1, d2 - d1, id);
}
`;

const NOISE_FRAG = {
  value: `out vec4 o; void main() {
    o = vec4(fbm(vUv, 4.0, 1.0), fbm(vUv, 5.0, 71.0), ridge(vUv, 5.0, 31.0), pn(vUv, 6.0, 91.0) * 0.7 + pn(vUv, 13.0, 23.0) * 0.3); }`,
  worley: `out vec4 o; void main() {
    vec3 a = worley(vUv, 14.0, 3.0), b = worley(vUv, 37.0, 9.0);
    o = vec4(a, b.x * 0.6 + worley(vUv, 71.0, 41.0).x * 0.4); }`,
  curl: `out vec4 o;
    float F(vec2 q) { return pn(q, 5.0, 7.0) + 0.5 * pn(q, 11.0, 19.0) + 0.25 * pn(q, 23.0, 47.0); }
    void main() {
      vec2 e = vec2(1.0 / 512.0, 0.0);
      vec2 c = vec2(F(vUv + e.yx) - F(vUv - e.yx), F(vUv - e.xy) - F(vUv + e.xy)) * 36.0;
      o = vec4(c, F(vUv), 1.0); }`,
};

const RECIPE_LIB = /* glsl */`
${PERIODIC}
uniform sampler2D nA, nB;
float n1(vec2 p, vec2 k) { return texture(nA, p * k).r; }
float n1(vec2 p, float k) { return texture(nA, p * k).r; }
float n2(vec2 p, vec2 k) { return texture(nA, p * k + 0.37).g; }
float n2(vec2 p, float k) { return texture(nA, p * k + 0.37).g; }
float rdg(vec2 p, float k) { return texture(nA, p * k).b; }
float sm(vec2 p, float k) { return texture(nA, p * k).a; }
vec4 wo(vec2 p, float k) { return texture(nB, p * k); }
vec2 warp(vec2 p, float k, float a) { return p + a * vec2(texture(nA, p * k).a, texture(nA, p * k + 0.5).a); }
// A few wandering cracks that thin out and stop, rather than a closed net of cells.
float fissure(vec2 p, float k, float w) {
  float gate = smoothstep(0.02, 0.4, texture(nA, p * 3.0 * k + 0.61).g + 0.25 * texture(nA, p * 11.0).r);
  float d = texture(nB, warp(warp(p, 3.0, 0.022), 11.0, 0.004) * k).y;
  return (1.0 - smoothstep(0.0, w * gate + 0.0005, d)) * step(0.02, gate);
}
// Quarter turn and mirror picked per block, so one scan feature never faces the same way twice in a row.
mat2 turn(float id) {
  float q = floor(h1(id * 17.0) * 4.0), c = q == 0.0 ? 1.0 : q == 2.0 ? -1.0 : 0.0, s = q == 1.0 ? 1.0 : q == 3.0 ? -1.0 : 0.0;
  return mat2(c, s, -s, c) * mat2(h1(id * 43.0) > 0.5 ? 1.0 : -1.0, 0.0, 0.0, 1.0);
}
// Keeps small relief and holds back the few steep features that make a scan recognisable.
vec2 soften(vec2 s, float k) { return s / (1.0 + k * dot(s, s) + k * length(s)); }
// Straight scratches with tapered ends, at most one per cell of 1 / k. keep: share of cells used, lean: angle, w: width in cells.
float scratch(vec2 p, float k, float seed, float keep, float lean, float w) {
  p *= k; vec2 i = floor(p); float r = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(x, y), id = mod(c, k) + seed;
    if (h2(id) > keep) continue;
    float a = lean + (h2(id + 3.1) - 0.5) * 0.7, l = 0.25 + 0.7 * h2(id + 9.4);
    vec2 d = vec2(cos(a), sin(a)), q = p - c - 0.5 - (h22(id + 1.7) - 0.5) * 0.5;
    float t = dot(q, d) / l, e = abs(q.x * d.y - q.y * d.x + 0.02 * t * t);
    r = max(r, smoothstep(w, w * 0.25, e) * sat(1.6 - 1.6 * t * t) * (0.35 + 0.65 * h2(id + 5.2)));
  }
  return r;
}
float joint(float k, float r, float cols, float jit, float seed) {
  return k + (h2(vec2(mod(k, cols), r + seed)) - 0.5) * jit;
}
// Running-bond masonry. x: metres to the nearest joint (rounded corners), y: block random, zw: position inside the block.
vec4 blocks(vec2 p, float rows, float cols, float jit, float rad, float seed) {
  float y = p.y * rows, r = mod(floor(y), rows), x = p.x * cols + h1(r + seed) * 0.4 + mod(r, 2.0) * 0.5;
  float i = floor(x), a = joint(i, r, cols, jit, seed), b = joint(i + 1.0, r, cols, jit, seed);
  if (x < a) { b = a; i -= 1.0; a = joint(i, r, cols, jit, seed); }
  else if (x > b) { a = b; i += 1.0; b = joint(i + 1.0, r, cols, jit, seed); }
  vec2 q = vec2(min(x - a, b - x) * SIZE / cols, min(fract(y), 1.0 - fract(y)) * SIZE / rows);
  float d = (q.x < rad && q.y < rad) ? rad - length(rad - q) : min(q.x, q.y);
  return vec4(d, h2(vec2(mod(i, cols) + 7.0, r + seed)), (x - a) / (b - a), fract(y));
}
`;

/**
 * Scan access for slot i. Colour comes back relative to the scan's own mean, and roughness as an offset from its mean,
 * so recipes keep their palette and a missing scan simply contributes nothing. o shifts the scan per block without
 * breaking the derivatives.
 */
const scanLib = (i, on) => (on ? `
uniform sampler2D sD${i}, sN${i}, sA${i};
vec3 scanCol${i}(vec2 u, vec2 o) { return textureGrad(sD${i}, u + o, dFdx(u), dFdy(u)).rgb / max(textureLod(sD${i}, vec2(0.5), 11.0).rgb, 0.01); }
vec2 scanSlope${i}(vec2 u, vec2 o) { vec3 n = textureGrad(sN${i}, u + o, dFdx(u), dFdy(u)).xyz * 2.0 - 1.0; return -n.xy / max(n.z, 0.25); }
vec3 scanArm${i}(vec2 u, vec2 o) { vec3 a = textureGrad(sA${i}, u + o, dFdx(u), dFdy(u)).rgb; a.g -= textureLod(sA${i}, vec2(0.5), 11.0).g; return a; }` : `
vec3 scanCol${i}(vec2 u, vec2 o) { return vec3(1.0); }
vec2 scanSlope${i}(vec2 u, vec2 o) { return vec2(0.0); }
vec3 scanArm${i}(vec2 u, vec2 o) { return vec3(1.0, 0.0, 0.0); }`);

const SHADE_LIB = /* glsl */`
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Scan contrast with only part of its hue: k is contrast, t is how much colour variation survives.
vec3 toned(vec3 rel, float k, float t) { return pow(max(mix(vec3(lum(rel)), rel, t), 0.02), vec3(k)); }
uniform sampler2D uH; uniform int uPass;
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
// mask: puddle, emissive or frost amount by material. keep: how much the tint is ignored (rust, salt, dirt).
struct Surf { vec3 col; float rough, metal, wear, mask, keep, ao, alpha; };
`;

// Slopes are stored as the sine of the height gradient, so mips average sensibly.
const SHADE_MAIN = /* glsl */`
void main() {
  vec2 p = vUv; float e = 1.0 / RES, tex = SIZE / RES;
  vec4 hm = texture(uH, p); float h = hm.x;
  vec2 g = vec2(texture(uH, p + vec2(e, 0)).x - texture(uH, p - vec2(e, 0)).x,
                texture(uH, p + vec2(0, e)).x - texture(uH, p - vec2(0, e)).x) * DEPTH / (2.0 * tex);
  vec3 lo = vec3(textureLod(uH, p, 2.0).x, textureLod(uH, p, 4.0).x, textureLod(uH, p, 6.0).x) - h;
  vec3 k = lo * DEPTH / (tex * vec3(4.0, 16.0, 64.0));
  float cav = sat(dot(max(k, 0.0), vec3(1.0, 1.6, 2.2)));
  float edge = sat(dot(max(-k, 0.0), vec3(1.0, 1.6, 2.2)));
  Surf s = Surf(vec3(0.2), 0.6, 0.0, 0.0, 0.0, 0.0, exp(-2.4 * cav), h);
  shade(p, h, hm.yzw, cav, edge, g, s);
  if (uPass == 1) { o0 = vec4(s.metal, s.wear, s.mask, s.keep); o1 = vec4(0); return; }
  o0 = vec4(clamp(s.col, 0.0, 1.0), s.alpha);
  o1 = vec4(g / sqrt(1.0 + dot(g, g)) * 0.5 + 0.5, s.rough, s.ao);
}`;

const FLT = (n) => Number(n).toFixed(6);

export function createBaker(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geo = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(geo);
  quad.frustumCulled = false;
  scene.add(quad);

  const material = (frag, uniforms = {}, defs = '') => new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: defs + HEAD + frag,
    uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });

  function target(size, { type = THREE.UnsignedByteType, count = 1, srgb = false, aniso = 8 } = {}) {
    const rt = new THREE.WebGLRenderTarget(size, size, {
      type, count, depthBuffer: false, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: aniso,
    });
    if (srgb) rt.textures[0].colorSpace = THREE.SRGBColorSpace;
    return rt;
  }

  /** Renders one full-screen pass and leaves the renderer's target as it was. */
  function draw(mat, rt) {
    const prev = renderer.getRenderTarget();
    quad.material = mat;
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
  }

  /** Compiles many programs at once so the driver can use several threads. */
  async function warm(mats, rt) {
    const s = new THREE.Scene();
    for (const m of mats) { const q = new THREE.Mesh(geo, m); q.frustumCulled = false; s.add(q); }
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt); // the output colour space is part of the program key
    const done = renderer.compileAsync(s, cam);
    renderer.setRenderTarget(prev);
    await done;
  }

  /** The textures exist at once; `done` resolves when they are drawn. */
  function noise() {
    const out = {}, rts = {}, mats = {}, sizes = { value: 1024, worley: 1024, curl: 512 };
    for (const k in NOISE_FRAG) {
      mats[k] = material(PERIODIC + NOISE_FRAG[k]);
      rts[k] = target(sizes[k], { type: THREE.HalfFloatType });
    }
    for (const k in mats) out[k] = rts[k].texture;
    out.blue = blueNoise(64);
    const done = (async () => {
      await renderer.caughtUp();
      await warm(Object.values(mats), rts.value);
      for (const k in mats) { draw(mats[k], rts[k]); mats[k].dispose(); await renderer.caughtUp(); }
    })();
    return { out, done };
  }

  /** recipes: { name: { size, res, depth, height, shade } } -> { sets: { name: { a, n, m } }, bytes, draw(scans) }; scans: { id: { diff, nor_gl, arm } } */
  function bake(recipes, nz) {
    const sets = {}, targets = {};
    let bytes = 0;
    for (const [name, r] of Object.entries(recipes)) {
      const main = target(r.res, { count: 2, srgb: true }), masks = target(r.res / 2);
      targets[name] = [main, masks];
      sets[name] = { a: main.textures[0], n: main.textures[1], m: masks.texture };
      bytes += r.res * r.res * 4 * 2.25 * 4 / 3;
    }
    return { sets, bytes, draw: (scans) => drawSets(recipes, nz, scans, targets) };
  }

  async function drawSets(recipes, nz, scans, targets) {
    const jobs = Object.entries(recipes).map(([name, r]) => {
      const defs = `#define SIZE ${FLT(r.size)}\n#define DEPTH ${FLT(r.depth)}\n#define RES ${FLT(r.res)}\n`;
      const base = { nA: { value: nz.value }, nB: { value: nz.worley } };
      const scanU = {}, ids = r.scans || [];
      ids.forEach((id, i) => {
        const s = scans[id];
        if (s) Object.assign(scanU, { [`sD${i}`]: { value: s.diff }, [`sN${i}`]: { value: s.nor_gl }, [`sA${i}`]: { value: s.arm } });
      });
      const lib = ids.map((id, i) => scanLib(i, !!scans[id])).join('\n');
      return {
        name, r,
        hm: material(`${RECIPE_LIB}\nout vec4 o;\n${r.height}\nvoid main() { o = height(vUv); }`, base, defs),
        sm: material(`${RECIPE_LIB}${lib}${SHADE_LIB}\n${r.shade}\n${SHADE_MAIN}`,
          { ...base, ...scanU, uH: { value: null }, uPass: { value: 0 } }, defs),
      };
    });
    const scratch = {};
    for (const { r } of jobs) scratch[r.res] ||= target(r.res, { type: THREE.HalfFloatType, aniso: 1 });
    await warm(jobs.flatMap((j) => [j.hm, j.sm]), Object.values(scratch)[0]);
    for (const { name, r, hm, sm } of jobs) {
      const H = scratch[r.res];
      draw(hm, H);
      const [main, masks] = targets[name];
      sm.uniforms.uH.value = H.texture;
      draw(sm, main);
      sm.uniforms.uPass.value = 1;
      draw(sm, masks);
      hm.dispose(); sm.dispose();
      await renderer.caughtUp();
    }
    for (const k in scratch) scratch[k].dispose();
  }

  return { material, target, draw, warm, noise, bake };
}

/** Void-and-cluster dither mask; the four channels are the same mask shifted. */
function blueNoise(n) {
  const N = n * n, R = 6, energy = new Float32Array(N), rank = new Float32Array(N), on = new Uint8Array(N);
  const kernel = [];
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) kernel.push([x, y, Math.exp(-(x * x + y * y) / 4.5)]);
  const splat = (i, s) => {
    const x0 = i % n, y0 = (i / n) | 0;
    for (const [x, y, w] of kernel) energy[((y0 + y + n) % n) * n + ((x0 + x + n) % n)] += w * s;
  };
  const best = (want, sign) => {
    let b = -1, e = Infinity;
    for (let i = 0; i < N; i++) if (on[i] === want && energy[i] * sign < e) { e = energy[i] * sign; b = i; }
    return b;
  };
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const start = (N / 10) | 0;
  for (let c = 0; c < start;) { const i = (rnd() * N) | 0; if (!on[i]) { on[i] = 1; splat(i, 1); c++; } }
  for (let k = 0; k < 400; k++) { // relax the seed pattern: the tightest cluster moves to the largest void
    const a = best(1, -1); on[a] = 0; splat(a, -1);
    const b = best(0, 1); on[b] = 1; splat(b, 1);
    if (a === b) break;
  }
  const seedOn = on.slice(), seedEnergy = energy.slice();
  for (let r = start - 1; r >= 0; r--) { const a = best(1, -1); on[a] = 0; splat(a, -1); rank[a] = r; }
  on.set(seedOn); energy.set(seedEnergy);
  for (let r = start; r < N; r++) { const b = best(0, 1); on[b] = 1; splat(b, 1); rank[b] = r; }
  const data = new Uint8Array(N * 4), shift = [0, 17 * n + 41, 43 * n + 13, 31 * n + 29];
  for (let i = 0; i < N; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = (rank[(i + shift[c]) % N] / N) * 256;
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
