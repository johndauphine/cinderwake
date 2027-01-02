/**
 * The caldera's rock: cliffs round the landward sides and the sea stacks off the breach. Each is one sculpted mass of tilted
 * strata: hard beds stand proud, soft ones are cut back into ledges, gullies run down between buttresses and the crest has broken away.
 * The small relief comes from a normal map painted here; rows of vertices sit on the lips of the ledges, so few are needed.
 */
import * as THREE from 'three';
import { crease, fbm3, merge, noise3, rock } from './geo.js';
import { M } from './kit.js';
import { NOISE } from './fx.js';
import { outcrop } from './foundry.js';

const ease = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

/** Grid of rows of points, lowest row first, as creased geometry. */
function skin(rows, angle = 0.55) {
  const n = rows[0].length, g = new THREE.BufferGeometry(), idx = [];
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + n;
    // The shorter diagonal keeps ledges from folding.
    const d = (p, q) => Math.hypot(...[0, 1, 2].map((k) => p[k] - q[k]));
    if (d(rows[j][i], rows[j + 1][i + 1]) < d(rows[j][i + 1], rows[j + 1][i])) idx.push(a, b + 1, a + 1, a, b, b + 1); else idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3)); g.setIndex(idx);
  return crease(g, angle);
}

/** Beds of uneven thickness from 0 to 1, as [foot, lip, how far it is cut back]. */
function beds(rng, n) {
  const cuts = [0];
  for (let i = 0; i < n; i++) cuts.push(cuts[i] + rng.range(0.5, 1.6));
  return cuts.slice(1).map((c, i) => [cuts[i] / cuts[n], c / cuts[n], rng.range(0.25, 1)]);
}

/** One headland, w wide, its foot along z = 0 and its face towards -Z. */
function headland(rng, { w, h, d, cols, layers, notch, slabs = 1 }) {
  const seed = rng() * 90, dip = rng.range(0.06, 0.2) * rng.pick([-1, 1]), list = beds(rng, layers), gap = rng.range(-0.3, 0.3) * w;
  /** The mass as a whole, before its edge broke. */
  const whole = (x) => {
    const s = Math.abs(2 * x / w), ridge = noise3(x * 0.052 + seed, 1, seed);
    return h * (1 - 0.54 * s ** 3) * (0.69 + 0.38 * ridge + 0.08 * noise3(x * 0.21, seed, 6)) * (1 - notch * 0.7 * Math.exp(-(((x - gap) / (w * 0.14)) ** 2)));
  };
  // The crest breaks in runs along the beds: each ends in a sheer step, and here and there one has dropped out as a notch.
  const xs = [], tops = new Map(), unit = 30 / cols, runs = [];
  for (let x = -w / 2; x < w / 2 - 0.5;) {
    const len = Math.min(w / 2 - x, unit * rng.range(2.1, 5.8)), mid = x + len / 2;
    runs.push({ x, len, mid, top: whole(mid) + h * (rng() < 0.24 ? -rng.range(0.1, 0.2) : rng.range(-0.06, 0.04)), tip: dip * 0.8 + rng.range(-0.1, 0.1) });
    x += len;
  }
  runs.forEach((r, i) => {
    // No run stands alone above both its neighbours, so none ends as a fin.
    const top = Math.min(r.top, Math.max(runs[i - 1]?.top ?? 0, runs[i + 1]?.top ?? 0) + 0.02 * h), n = r.len > 3.4 * unit ? 3 : 2;
    for (let k = 0; k <= n; k++) { const q = r.x + 0.1 + (k / n) * (r.len - 0.2); xs.push(q); tops.set(q, top + r.tip * (q - r.mid) + rng.range(-0.3, 0.3)); }
  });
  const at = (x, t, back) => {
    const H = whole(x), s = Math.abs(2 * x / w), y = t * H + dip * x * Math.sin(Math.PI * Math.min(1, t)) + (noise3(x * 0.3, t * 5, seed) - 0.5) * 1.5 * Math.sin(Math.PI * Math.min(1, t)), step = (tops.get(x) - H) * ease((t - 0.6) / 0.4);
    // Buttresses stand out between gullies that narrow as they climb; the face is broken into slabs, each set at its own depth.
    const gully = 1 - Math.abs(noise3(x * 0.1 + seed, y * 0.03, 7) - 0.5) * 2, rib = fbm3(x * 0.085, y * 0.05 + seed, 3, 2) - 0.5, slab = Math.floor(noise3(x * 0.42 + y * 0.12, y * 0.2, seed) * 5) / 5;
    // Depth is read from the unbroken mass, so the two sides of a step stay in one face.
    const drift = t * (dip * h * 0.85 - 0.24 * x) + 2.1 * (noise3(x * 0.14, t * 4, seed) - 0.5);
    const ledge = 0.55 + 0.9 * noise3(x * 0.19, seed, t * 4);
    return [x + drift, y + step, back * ledge + d * 0.46 * Math.max(t, 0) ** 1.3 + 6 * gully ** 2 - 14 * rib + 3.4 * slabs * (slab - 0.4) + 1.6 * (noise3(x * 0.8, y * 0.5, seed) - 0.5) + d * 0.8 * s ** 5];
  };
  const rows = [xs.map((x) => at(x, -0.06, -1.5))];
  let back = 0;
  for (const [a, b, cut] of list) {
    back += cut * 2.7;
    rows.push(xs.map((x) => at(x, a + 0.012, back)), xs.map((x) => at(x, b - 0.012 - 0.036 * noise3(x * 0.5, a * 9, seed), back - 0.9)));
  }
  // Weathering rounds exposed teeth. Average across the crest, keeping the
  // offset faces of each bed below it and a broken edge on the skyline.
  const top = rows[rows.length - 1];
  const crest = top.map(([x, y, z], i) => {
    const at = (j) => top[Math.max(0, Math.min(top.length - 1, j))][1];
    const rounded = (at(i - 2) + 2 * at(i - 1) + 6 * y + 2 * at(i + 1) + at(i + 2)) / 12;
    const slice = 2.7 * (noise3(x * 0.76, seed, 9) - 0.5);
    return [x + 0.36 * slice, rounded + slice, z + slice];
  });
  rows[rows.length - 1] = crest;
  rows.push(crest.map(([x, y, z]) => [x + dip * 7, y - 0.3 - 0.9 * noise3(x * 0.2, seed, 9), z + d * 0.16]), crest.map(([x, y, z]) => [x, y * 0.55, z + d * 0.7]));
  // Only the lips of the ledges stay sharp; the faces between them are one rounded surface.
  return skin(rows, 1.15);
}

/** Height of each sea stack from west to east: low on the bearing of the sun and of the lighthouse. */
export const STACK_H = [12, 6.5, 15, 7.5, 3.6, 9.5, 4.2, 5.5, 16, 5, 11];
/** How far below the sea's mean level the stacks are rooted, so no trough bares a foot. */
const SUNK = 2.6;

/** One sea stack about the origin: undercut at the tide line, leaning, its head sheared off on a slant. Returns [geometry, radius]. */
function stack(rng, h, split) {
  const R = 2.3 + h * 0.2 + rng.range(0, 1.4), seed = rng() * 90, N = h > 8 ? 24 : 16, list = beds(rng, h > 8 ? 4 : 2), lean = [rng.range(-0.16, 0.16), rng.range(-0.1, 0.05)];
  const to = rng() * 6.283, shear = rng.range(0.18, 0.42), long = rng.range(0.6, 0.85), cleft = h > 8 ? rng.range(0.1, 0.34) : 0, turn = rng() * 3.14;
  // The stack directly off the quay has split into a group of buttresses.
  // Retain the sampled footprint so the surf still breaks over its apron.
  if (split) return [outcrop().scale(R / 6.5, h / 16, R / 6.5), R];
  const ring = (t, k) => Array.from({ length: N + 1 }, (_, i) => {
    const a = ((i % N) / N) * 6.283, c = Math.cos(a), s = Math.sin(a), broken = Math.floor(noise3(c * 1.9 + seed, 5, s * 1.9) * 4) / 4;
    const H = SUNK + h * (1 - shear * (0.5 + 0.5 * Math.cos(a - to)) - 0.3 * broken - cleft * Math.exp(-((Math.sin(a - to) / 0.3) ** 2))), y = t * H;
    const foot = 1 - 0.11 * Math.exp(-(((y - SUNK - 0.5) / 1.1) ** 2)), r = R * k * foot * (0.6 + 0.66 * fbm3(c * 1.3 + seed, y * 0.1, s * 1.3, 2) + 0.16 * Math.floor(noise3(c * 2.6, y * 0.3 + seed, s * 2.6) * 4) / 4) * (1.3 - 0.52 * t ** 0.6) * (1 - 0.3 * Math.max(0, 1 - 3 * Math.abs(noise3(c * 2.4, y * 0.05 + seed, s * 2.4) - 0.5)));
    const px = c * r, pz = s * r * long;
    return [px * Math.cos(turn) - pz * Math.sin(turn) + y * lean[0], y - SUNK + 0.9 * (noise3(c * 2 + seed, t * 4, s * 2) - 0.5) * (t > 0.05 && t < 1 ? 1 : 0), px * Math.sin(turn) + pz * Math.cos(turn) + y * lean[1]];
  });
  const rows = [ring(0, 1.25)];
  let k = 1.12;
  for (const [a, b, cut] of list) { k *= 1 - 0.17 * cut; rows.push(ring(Math.max(0.04, a + 0.015), k * 1.1), ring(b - 0.02, k * 1.05)); }
  const head = ring(1, k * 0.72), mid = head.slice(0, N).reduce((m, p) => m.map((v, k) => v + p[k] / N), [0, 0, 0]);
  rows.push(head.map((p, i) => [p[0], p[1] + 1.1 * (noise3((i % N) * 0.9, seed, 2) - 0.35), p[2]]), head.map(() => [mid[0], mid[1] + 0.3, mid[2]]));
  // A tilted abrasion platform beneath the stack. The surf has eaten the softer bed above it.
  const shelf = (level, spread) => rows[0].map(([x, , z], i) => {
    const ledge = noise3(x * 0.38 + seed, z * 0.42, 5), tip = Math.sin((i % N) / N * Math.PI * 2 + seed);
    const size = 0.55 + spread * (0.16 + 0.56 * ledge + tip * 0.23);
    return [x * size, level + 0.52 * tip + 0.44 * (ledge - 0.5), z * size];
  });
  const platform = [shelf(-1.85, 1.1), shelf(0.62, 0.9), shelf(0.87, 0.8), shelf(1.15, 0.05)];
  // Preserve the existing rows higher up the spire, where only the hard beds remain.
  const shoulder = rows.findIndex((row) => row.reduce((a, p) => a + p[1], 0) / row.length > 1.4);
  if (shoulder > 0) rows.splice(1, shoulder - 1, ...platform);
  return [skin(rows), R];
}

const KINDS = [
  { w: 36, h: 30, d: 17, cols: 32, layers: 5, notch: 0 }, { w: 31, h: 34, d: 15, cols: 28, layers: 5, notch: 0.45 },
  { w: 40, h: 25, d: 19, cols: 34, layers: 4, notch: 0.3 }, { w: 29, h: 38, d: 15, cols: 27, layers: 6, notch: 0.15 },
];

/** Tiling relief of fractured rock, 512 texels across: normal in r and g, how open the spot is in b. */
function relief() {
  const S = 512, H = new Float32Array(S * S), wrap = (v, p) => ((v % p) + p) % p, roll = (i, j, k) => noise3(i * 7 + k * 31, j * 7 + k * 17, k * 3);
  /** Value noise that repeats after p by q cells. */
  const wave = (x, y, p, q, k) => {
    const i = Math.floor(x * p), j = Math.floor(y * q), u = ease(x * p - i), v = ease(y * q - j), w = (a, b) => roll(wrap(a, p), wrap(b, q), k);
    return (w(i, j) * (1 - u) + w(i + 1, j) * u) * (1 - v) + (w(i, j + 1) * (1 - u) + w(i + 1, j + 1) * u) * v;
  };
  /** Split faces: every cell of a scattered pattern is a plane with a tilt and a depth of its own. */
  const cells = (p, q, k) => {
    const list = Array.from({ length: p * q }, (_, n) => { const i = n % p, j = (n - i) / p; return [i + roll(i, j, k), j + roll(i, j, k + 1), roll(i, j, k + 2), roll(i, j, k + 3) - 0.5, roll(i, j, k + 4) - 0.5]; });
    return (x, y) => {
      const u = x * p, v = y * q, i = Math.floor(u), j = Math.floor(v); let near = 9, out = 0;
      for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
        const c = list[wrap(j + b, q) * p + wrap(i + a, p)], dx = u - c[0] - Math.floor((i + a) / p) * p, dy = v - c[1] - Math.floor((j + b) / q) * q, d = dx * dx + dy * dy;
        if (d < near) { near = d; out = c[2] + c[3] * dx * 1.5 + c[4] * dy * 1.5; }
      }
      return out;
    };
  };
  const slabs = cells(9, 4, 1), chips = cells(15, 11, 7), flakes = cells(34, 30, 13);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = i / S, y = j / S, u = x + 0.05 * (wave(x, y, 7, 7, 20) - 0.5) + 0.02 * (wave(x, y, 23, 23, 21) - 0.5), v = y + 0.05 * (wave(x, y, 7, 7, 22) - 0.5) + 0.02 * (wave(x, y, 23, 23, 23) - 0.5);
    const layer = (k, q) => { const b = (v + 1) * k, n = Math.floor(b); return roll(wrap(n, k), 5, q) * ease((b - n) / 0.25) * ease((n + 1 - b) / 0.08); };
    // Cracks wander down across the beds, open for a stretch and close again.
    const crack = (p, q, k, wide) => Math.max(0, 1 - Math.abs(wave(u, v, p, q, k) - 0.5) / wide) * ease(wave(x, y, 6, 5, k + 1) * 2.4 - 0.9);
    H[j * S + i] = 0.5 * slabs(u, v) + 0.24 * chips(u, v) + 0.1 * flakes(u, v) + 0.95 * layer(7, 30) + 0.34 * layer(19, 31) - 0.75 * crack(9, 2, 40, 0.035) - 0.4 * crack(17, 5, 44, 0.05) + 1.1 * wave(x, y, 5, 4, 24) + 0.6 * wave(x, y, 19, 15, 27) + 0.3 * wave(x, y, 60, 60, 25) + 0.13 * wave(x, y, 150, 150, 26);
  }
  const h = (i, j) => H[wrap(j, S) * S + wrap(i, S)];
  const data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const gx = (h(i + 1, j) - h(i - 1, j)) * 3.4, gy = (h(i, j + 1) - h(i, j - 1)) * 3.4, l = Math.hypot(gx, gy, 1), o = (j * S + i) * 4;
    const round = (h(i - 7, j) + h(i + 7, j) + h(i, j - 7) + h(i, j + 7)) / 4;
    data[o] = 127.5 - (gx / l) * 127; data[o + 1] = 127.5 - (gy / l) * 127; data[o + 2] = Math.min(255, Math.max(0, 175 + (h(i, j) - round) * 150)); data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export function createCliffs(ctx, group, { uniforms, haze, seaY, scan }) {
  const rng = ctx.rng.fork(31), flat = (...c) => { const t = new THREE.DataTexture(new Uint8Array(c), 1, 1); t.needsUpdate = true; return t; };
  const maps = scan || { diff: flat(90, 90, 90, 255), nor_gl: flat(128, 128, 255, 255) };
  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, rockD: { value: maps.diff }, rockN: { value: maps.nor_gl }, relief: { value: relief() } },
    vertexShader: /* glsl */`
    varying vec3 vP, vN;
    void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
    fragmentShader: /* glsl */`
    varying vec3 vP, vN; uniform sampler2D rockD, rockN, relief; uniform float t; ${NOISE} ${haze}
    void main() {
      vec3 V = vP - cameraPosition, N = normalize(vN), G = N; float d = length(V); V /= d;
      float ledge = smoothstep(0.55, 0.8, N.y);
      // Beds tilt the same way all round the caldera.
      vec3 T = normalize(vec3(N.z, 0.0, -N.x) + vec3(1e-4, 0.0, 0.0)), B = normalize(cross(N, T));
      float along = abs(N.x) > abs(N.z) ? vP.z : vP.x, tilt = 0.11 * (vP.x - 0.6 * vP.z);
      vec2 side = vec2(along, vP.y + tilt), uv = mix(side, vP.xz, step(0.5, ledge));
      // The second reading is turned, so the two never line up into a pattern.
      vec2 turned = vec2(uv.x * 0.97 - uv.y * 0.24, uv.x * 0.24 + uv.y * 0.97) / 9.0;
      vec3 big = texture2D(relief, uv / 24.0 + 0.37).xyz, mid = texture2D(relief, turned).xyz;
      // A third, far larger one bends the broad faces themselves.
      vec2 broadly = texture2D(relief, side / 71.0 + 0.13).xy * 2.0 - 1.0;
      mid.xy = vec2(0.5) + mat2(0.97, -0.24, 0.24, 0.97) * (mid.xy - 0.5);
      vec2 fine = texture2D(rockN, uv / 3.1).xy * 2.0 - 1.0;
      vec2 bump = broadly * 0.8 * (1.0 - ledge) + (big.xy * 2.0 - 1.0) * 1.05 + (mid.xy * 2.0 - 1.0) * 0.55 * (1.0 - 0.4 * ledge) + fine * 0.45 / (1.0 + d * 0.012);
      N = normalize(N + T * bump.x * sign(dot(T, abs(G.x) > abs(G.z) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0))) + vec3(0.0, 1.0, 0.0) * bump.y * (1.0 - ledge) + B * bump.y * ledge);
      float open = smoothstep(0.15, 0.8, big.z) * smoothstep(0.1, 0.75, mid.z), broad = wf(vec2(vP.x + vP.z, vP.y * 1.7) * 0.045);
      float lum = dot(texture2D(rockD, uv / 4.3).rgb, vec3(0.333)) / max(dot(textureLod(rockD, vec2(0.5), 10.0).rgb, vec3(0.333)), 0.002);
      // Beds of ash-pale, iron-brown and near black stone, drawn out and smudged, never ruled lines.
      float bed = 0.55 * wf(vec2(along * 0.05, side.y * 0.2)) + 0.45 * wf(uv * vec2(0.16, 0.34) + 5.0);
      vec3 rock = mix(vec3(0.017, 0.02, 0.023), mix(vec3(0.036, 0.037, 0.037), vec3(0.04, 0.031, 0.025), wf(uv * 0.07 + 21.0)), smoothstep(0.34, 0.66, bed));
      rock *= (0.5 + 0.5 * min(lum, 1.7)) * (0.55 + 0.9 * broad) * (0.35 + 0.65 * open);
      // Strata run on across every face: each bed has its tone, and the seam under it opens and closes.
      float q = side.y * 0.42 + 2.2 * wf(vec2(along * 0.045, side.y * 0.06)), part = fract(q), tone = mix(wh(vec2(floor(q), 3.0)), wh(vec2(floor(q) + 1.0, 3.0)), smoothstep(0.86, 1.0, part));
      // Tectonic joints run across the beds, splintering the exposed cap.
      float shear = wn(vec2(along * 0.26 + side.y * 0.085, side.y * 0.069)) + (mid.z - 0.7) * 0.13;
      float split = 1.0 - smoothstep(0.008, 0.057, abs(shear - 0.51));
      float shard = smoothstep(0.5, 0.73, shear) * (1.0 - ledge);
      rock *= (0.61 + 0.73 * tone) * (1.0 - split * 0.58 + shard * 0.33);
      N = normalize(N + T * (shard * 0.23 - split * 0.38));
      rock *= 1.0 - 0.6 * smoothstep(0.16, 0.02, abs(part - 0.93)) * smoothstep(0.38, 0.6, wf(vec2(along * 0.16, floor(q) * 3.7))) * (1.0 - ledge);
      rock *= mix(vec3(1.0), vec3(1.3, 1.24, 0.95), ledge * smoothstep(0.4, 0.7, wf(vP.xz * 0.5)));
      // Water runs down from the ledges: darker, and it catches the sky.
      float run = (1.0 - ledge) * smoothstep(0.55, 0.74, wf(vec2(along * 0.3, vP.y * 0.045)));
      rock *= mix(vec3(1.0), vec3(0.5, 0.52, 0.55), 0.6 * run);
      // Tide line: black and soaked up to the reach of the waves, a weed-green band, then a pale rim of salt.
      float above = vP.y - ${seaY.toFixed(1)} - 1.3 * (wf(vec2(along * 0.35, 2.0)) - 0.5), wet = 1.0 - smoothstep(1.7, 2.5, above), salt = smoothstep(2.3, 2.7, above) * smoothstep(3.7, 2.8, above);
      rock = mix(rock * (1.0 + 0.9 * salt * smoothstep(0.35, 0.6, wf(uv * 1.3))), rock * vec3(0.3, 0.37, 0.3), wet);
      rock = mix(rock, vec3(0.011, 0.019, 0.009), 0.7 * wet * smoothstep(0.7, 1.5, above) * smoothstep(0.35, 0.6, wf(uv * vec2(0.9, 2.0))));
      // Scree: pale broken stone banked against the foot of the cliffs in cones, lit from above like any loose slope.
      float bank = vP.y - ${seaY.toFixed(1)} - 3.0 - 9.0 * abs(wn(vec2(along * 0.13, 7.0)) * 2.0 - 1.0) - 1.6 * wf(uv * 0.8), land = smoothstep(-0.95, -0.8, vP.z / max(abs(vP.x), 1.0)), scree = smoothstep(0.8, -0.8, bank) * land * (1.0 - wet);
      rock = mix(rock, vec3(0.034, 0.033, 0.031) * (0.35 + 1.1 * smoothstep(0.3, 0.7, wn(uv * 2.3))) * (0.5 + 0.5 * min(lum, 1.7)), 0.85 * scree);
      N = normalize(mix(N, vec3(G.x, 0.9, G.z) + 0.5 * vec3(fine.x, 0.0, fine.y), 0.6 * scree));
      vec3 sunSide = normalize(vec3(sunDir.x, 0.0, sunDir.z));
      float up = 0.5 + 0.5 * N.y, facing = 0.5 + 0.5 * dot(N, sunSide), lit = max(dot(N, sunDir), 0.0) * smoothstep(-0.1, 0.25, dot(G, sunDir));
      vec3 c = rock * (vec3(0.84, 0.97, 1.1) * (0.1 + 1.35 * up * up * up + 0.6 * facing * facing * facing + 0.2 * (1.0 - facing)) * (0.3 + 0.7 * open) + hazeWarm * lit * 3.4);
      float gloss = 0.03 + 0.1 * run + 0.3 * wet;
      c += gloss * open * (hazeCool * pow(1.0 - max(dot(N, -V), 0.0), 4.0) + hazeWarm * pow(max(dot(N, normalize(sunDir - V)), 0.0), 28.0));
      // Broken water clings to the lowest metre in lace, never in a sheet.
      if (above < 2.2) {
        float wash = wf(vec2(along, vP.y * 1.3 + t * 0.35) * 1.5);
        c = mix(c, vec3(0.2, 0.25, 0.25) * (0.4 + 0.9 * wash), smoothstep(0.52, 0.86, wash + 0.34 - 0.42 * above) * 0.7);
      }
      // Mist lies at the foot and thins with height.
      float mist = 1.0 - exp(-max(d - 38.0, 0.0) * 0.011 * exp(-max(vP.y - ${seaY.toFixed(1)}, 0.0) * 0.062) * (0.6 + 0.8 * wn(vP.xz * 0.03 + t * 0.02)));
      gl_FragColor = vec4(mix(c, hazeColor(V), max(mist, hazeAmount(d, vP.y))), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  material.userData.cwPrepass = true;

  const near = KINDS.map((k) => headland(rng, k)), far = KINDS.map((k) => headland(rng, { ...k, cols: 20, layers: 3, slabs: 0.45 })), sweep = Math.PI * 2 - 1.84, from = -Math.PI / 2 + 0.92;
  function add(g, m, name = 'cliff') {
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name; mesh.matrixAutoUpdate = false;
    if (m) mesh.matrix.copy(m);
    group.add(mesh);
  }
  // Two rings. The far one is larger and shows between and above the headlands of the near one. Both rise behind the foundry and wall it in.
  for (const [set, r0, count, size, off] of [[near, 60, 13, 1, 0], [far, 92, 10, 1.75, 2]]) {
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count, end = ease(Math.min(t, 1 - t) / 0.2), a = from + t * sweep + rng.range(-0.03, 0.03), r = r0 + rng.range(-2, 6), k = size * rng.range(0.92, 1.16);
      // Local +Z runs away from the arena; a mirrored copy reads as another rock.
      add(set[(i + off + (i >> 2)) % 4], M(Math.cos(a) * r, seaY - 1.5, Math.sin(a) * r, Math.PI / 2 - a + rng.range(-0.34, 0.34)).scale(new THREE.Vector3(k * 1.16, k * (0.45 + 0.55 * end) * rng.range(0.78, 1.08) * (1 + 0.3 * Math.max(0, Math.sin(a))), k)));
    }
  }
  // Scree from the foot of the headlands to the back of the foundry walls, with fallen blocks in drifts.
  const N = 91, R = [39, 47, 55, 66, 78], lie = (a, k) => {
    const x = Math.cos(a) * R[k], z = Math.sin(a) * R[k];
    const bank = ease((Math.sin(a) + 0.55) * 1.5);
    return [x, seaY - 0.5 + k * (1.7 + bank * 4.6) + (3 + 7 * bank) * (noise3(x * 0.093, k, z * 0.093) - 0.39) * (k ? 1 : 0), z];
  };
  const parts = [{ g: skin(R.map((_, k) => Array.from({ length: N + 1 }, (__, i) => lie(from - 0.1 + (i / N) * (sweep + 0.2), k))), 1) }];
  for (let i = 0; i < 116; i++) {
    const a = from + rng() * sweep, k = rng.int(1, 3), p = lie(a, k), size = rng.range(1.2, 4.6);
    if (noise3(a * 7, 2, k) > 0.42) parts.push({ g: rock(rng, size, 0, 0.8), m: M(p[0], p[1] + size * 0.2, p[2], rng() * 6.283, rng.range(-0.4, 0.4)) });
  }
  add(merge(parts));

  // Sea stacks in one mesh, with the blocks they shed lying in the surf.
  const place = ctx.rng.fork(33), rocks = [];
  STACK_H.forEach((h, i) => {
    const x = -50 + i * 10 + place.range(-3.5, 3.5), z = -52 - place.range(0, 30) - [0, 0, 6, 22, -3, 13, 3, 24, 0, 9, 0][i], [g, r] = stack(place, h, i === 8);
    rocks.push({ g, m: M(x, seaY, z) });
    for (let n = 0; n < 3; n++) { const a = place.range(0.2, 2.9), q = r * place.range(1.1, 1.6), size = place.range(0.8, 1.9); rocks.push({ g: rock(place, size, 0, 0.8), m: M(x + Math.cos(a) * q, seaY - 0.1, z + Math.sin(a) * q, place() * 6.283, place.range(-0.5, 0.5)) }); }
    uniforms.stacks.value[i].set(x, z, r);
  });
  add(merge(rocks), null, 'stacks');
}
