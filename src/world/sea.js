/** Beyond the broken wall: storm sea, drowned city, caldera cliffs and the lighthouse. Unlit shaders with their own haze. */
import * as THREE from 'three';
import { chamferBox, fbm3, lathe, merge, noise3, rock } from './geo.js';
import { M } from './kit.js';
import { NOISE } from './fx.js';

const SEA_Y = -3.4, STACKS = 11;
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>';

/** Haze shared by all distant things: teal, turning peach towards the sun, thickest at the waterline. */
const HAZE = /* glsl */`
uniform vec3 sunDir, hazeCool, hazeWarm;
vec3 hazeColor(vec3 dir) {
  float s = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0);
  return mix(hazeCool, hazeWarm, pow(s, 7.0) * 0.8) * (1.0 - 0.25 * clamp(dir.y * 3.0, 0.0, 1.0));
}
float hazeAmount(float dist, float y) { return 1.0 - exp(-max(dist - 60.0, 0.0) * (0.0012 + 0.0032 * exp(-max(y - ${SEA_Y.toFixed(1)}, 0.0) * 0.045))); }
`;

/** Loose flat-shaded faces gathered into one geometry. */
function soup() {
  const pos = [], nor = [], uv = [], sh = [], idx = [];
  /** Winding that agrees with the stated normal. */
  const turned = (a, b, c, n) => ((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])) * n[0] + ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) * n[1] + ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * n[2] < 0;
  return {
    /** Corners run round the face from the lower left; the normal decides which side is the front. */
    quad(a, b, c, d, n, u0, v0, u1, v1, s = 1) {
      const i = pos.length / 3;
      pos.push(...a, ...b, ...c, ...d); nor.push(...n, ...n, ...n, ...n); uv.push(u0, v0, u1, v0, u1, v1, u0, v1); sh.push(s, s, s, s);
      if (turned(a, b, c, n)) idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    },
    fan(pts, n, s = 1) {
      const i = pos.length / 3;
      for (const p of pts) { pos.push(...p); nor.push(...n); uv.push(p[0], p[2]); sh.push(s); }
      for (let k = 1; k < pts.length - 1; k++) idx.push(i, i + k, i + k + 1);
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['shade', sh, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
      g.setIndex(idx);
      return g;
    },
  };
}

export function createSea(ctx, group) {
  const rng = ctx.rng.fork(29);
  const uniforms = {
    t: { value: 0 }, sunDir: { value: new THREE.Vector3(-0.25, 0.2, -1).normalize() },
    hazeCool: { value: new THREE.Color(0x35474d) }, hazeWarm: { value: new THREE.Color(0xc98a5e) },
    stacks: { value: Array.from({ length: STACKS }, () => new THREE.Vector3()) },
  };

  // ---------------------------------------------------------------- water

  // Polar grid: dense near the wall, stretching to the horizon.
  const pos = [], idx = [], NR = 108, NA = 108;
  for (let i = 0; i <= NR; i++) {
    const r = 22 + 860 * (i / NR) ** 2.6;
    for (let j = 0; j <= NA; j++) { const a = -Math.PI / 2 + (j / NA - 0.5) * 2.7; pos.push(Math.cos(a) * r, SEA_Y, Math.sin(a) * r); }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const sea = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: /* glsl */`
    uniform float t; varying vec3 vP; varying float vCrest;
    vec3 wave(vec2 p, vec2 d, float len, float amp, float sp) {
      float k = 6.2832 / len, f = k * dot(d, p) + t * sp * sqrt(9.8 * k); return vec3(-d * sin(f) * amp * 0.75, cos(f) * amp).xzy; }
    void main() {
      vec3 p = position; float r = length(p.xz), far = exp(-r * 0.004), near = smoothstep(22.0, 40.0, r);
      vec3 o = wave(p.xz, normalize(vec2(0.25, -1.0)), 34.0, 0.95, 0.9) + wave(p.xz, normalize(vec2(-0.5, -1.0)), 19.0, 0.5, 1.0)
             + wave(p.xz, normalize(vec2(0.8, -0.7)), 11.0, 0.27, 1.0) + wave(p.xz, normalize(vec2(-0.9, -0.3)), 6.3, 0.13, 1.1);
      o *= mix(0.45, 1.0, near) * mix(0.35, 1.0, far);
      vCrest = o.y; p += o; vP = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, fragmentShader: /* glsl */`
    uniform float t; varying vec3 vP; varying float vCrest; uniform vec3 stacks[${STACKS}]; ${NOISE} ${HAZE}
    float h(vec2 p) { return wf(p * 0.35 + vec2(t * 0.22, t * 0.31)) * 0.9 + wf(p * 1.3 - vec2(t * 0.4, -t * 0.25)) * 0.28 + wf(p * 4.7 + t * 0.6) * 0.07; }
    void main() {
      vec3 V = vP - cameraPosition; float d = length(V); V /= d;
      float e = 0.05 + d * 0.004; vec2 p = vP.xz;
      float h0 = h(p); vec2 g = vec2(h(p + vec2(e, 0)) - h0, h(p + vec2(0, e)) - h0) / e;
      vec3 geo = normalize(cross(dFdy(vP), dFdx(vP))); geo *= sign(geo.y);
      vec3 N = normalize(geo + vec3(-g.x, 0.0, -g.y) * (0.75 / (1.0 + d * 0.012)));
      vec3 R = reflect(V, N); R.y = abs(R.y);
      float F = 0.02 + 0.98 * pow(1.0 - max(dot(-V, N), 0.0), 5.0);
      vec3 sky = mix(hazeColor(R), vec3(0.03, 0.05, 0.06), smoothstep(0.02, 0.6, R.y));
      vec3 deep = mix(vec3(0.004, 0.014, 0.017), vec3(0.016, 0.06, 0.06), smoothstep(-0.6, 1.5, vCrest));
      vec3 c = mix(deep, sky, F * 0.9);
      c += hazeWarm * pow(max(dot(R, sunDir), 0.0), 90.0) * 3.0;
      float foam = smoothstep(0.62, 0.86, wf(p * 0.55 + vec2(0.0, t * 0.3)) + vCrest * 0.22) * smoothstep(0.35, 0.65, wf(p * 3.1));
      // Surf working at the foot of the wall.
      float shore = smoothstep(11.0, 1.0, -24.5 - p.y) * step(abs(p.x), 40.0);
      foam = max(foam, shore * smoothstep(0.42, 0.66, wf(p * 0.9 + vec2(0.0, sin(t * 0.6) * 0.8)) + 0.1 * sin(t * 0.6)));
      // Seas break round the stacks and drain off in streaks.
      float surf = 0.0;
      for (int i = 0; i < ${STACKS}; i++) {
        float d = length(p - stacks[i].xy) - stacks[i].z, swell = sin(t * 0.8 + float(i) * 2.1);
        surf = max(surf, smoothstep(2.6 + swell * 0.7, 0.0, d));
      }
      foam = max(foam, surf * smoothstep(0.4, 0.72, wf(p * 1.4 + vec2(t * 0.3, -t * 0.2)) + surf * 0.12) * (0.5 + 0.5 * wf(p * 4.3)));
      c = mix(c, vec3(0.34, 0.4, 0.4), foam * 0.75);
      gl_FragColor = vec4(mix(c, hazeColor(V), hazeAmount(d, vP.y)), 1.0); ${OUT} }` }));
  sea.material.userData.cwPrepass = true; // the flat sheet is close enough for haze
  sea.frustumCulled = false; sea.name = 'sea';
  group.add(sea);

  // ---------------------------------------------------------------- far solids

  const far = new THREE.ShaderMaterial({ uniforms, vertexShader: /* glsl */`
    attribute vec3 color; varying vec3 vP, vN, vC; varying vec2 vUv;
    void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; vN = mat3(modelMatrix) * normal; vC = color; vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`, fragmentShader: /* glsl */`
    varying vec3 vP, vN, vC; varying vec2 vUv; uniform float t; ${NOISE} ${HAZE}
    /** Jointed rock: xy the lean of the block under p, z the distance to its nearest joint, w its tone. */
    vec4 block(vec2 p) {
      vec2 i = floor(p), f = p - i, best = vec2(0.0); float a = 9.0, b = 9.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(x, y), h = vec2(wh(i + g), wh(i + g + 19.7)), o = abs(g + 0.1 + 0.8 * h - f); float m = max(o.x, o.y) + 0.3 * min(o.x, o.y);
        if (m < a) { b = a; a = m; best = h; } else b = min(b, m);
      }
      return vec4(best - 0.5, b - a, fract(best.x * 7.3 + best.y * 3.1));
    }
    float grit(vec2 p) { return wn(p * 1.3) * 0.5 + wn(p * 3.1 + 4.0) * 0.3 + wn(p * 7.3) * 0.2; }
    void main() {
      vec3 V = vP - cameraPosition, N = normalize(vN); float d = length(V); V /= d;
      bool rock = vC.r < 0.25, cliff = rock && vC.r > 0.15; float seam = 1.0, tone = vC.g, loose = 0.0, grain = 0.5;
      if (cliff) {
        // Metre-wide blocks inside bigger ones, both leaning their own way; rubble where the face is flat enough to hold it.
        loose = max(vC.b, smoothstep(0.6, 0.85, N.y));
        vec3 T = normalize(vec3(N.z + 0.001, 0.0, -N.x)), B = cross(N, T);
        vec2 q = vUv + 1.3 * (vec2(wn(vUv * 0.21), wn(vUv * 0.21 + 8.0)) - 0.5) + 0.16 * (vec2(wn(vUv * 1.9), wn(vUv * 1.9 + 5.0)) - 0.5);
        q += vec2(-0.12 * q.y, 0.2 * q.x);
        float fine = 1.0 - smoothstep(0.12, 0.45, max(fwidth(vUv.x), fwidth(vUv.y))), show = 0.45 + 0.55 * smoothstep(0.3, 0.6, wn(vUv * 0.13 + 2.0));
        vec4 big = block(q * vec2(0.3, 0.2)), small = block(q * mix(vec2(0.8, 0.62), vec2(1.7, 2.1), loose) + big.w * 9.0);
        vec2 w = vUv + 0.6 * big.xy; grain = grit(w);
        vec2 slope = vec2(grit(w + vec2(0.11, 0.0)), grit(w + vec2(0.0, 0.11))) - grain;
        // Rock breaks along planes: the curve of the mesh is cut into a few flat facings, at other angles in every block.
        vec2 turn = vec2(atan(N.z, N.x), asin(clamp(N.y, -1.0, 1.0))) / vec2(0.62, 0.5) + big.xy;
        turn = (floor(turn) + 0.5 - big.xy) * vec2(0.62, 0.5);
        N = mix(N, vec3(cos(turn.x) * cos(turn.y), sin(turn.y), sin(turn.x) * cos(turn.y)), 0.8 * (1.0 - loose));
        N = normalize(N + mat2x3(T, B) * (big.xy * 0.7 * (1.0 - loose) + small.xy * fine * (0.5 + 0.25 * loose) - slope * 1.5 * fine));
        seam = (1.0 - 0.72 * (1.0 - loose) * show * (1.0 - smoothstep(0.02, 0.11, big.z))) * (1.0 - 0.5 * fine * (1.0 - smoothstep(0.03, 0.17, small.z)));
        tone = 0.75 * big.w * (1.0 - loose) + mix(0.3, 0.6, loose) * mix(0.5, small.w, fine) + 0.15;
      } else if (rock && abs(N.y) < 0.6) {
        // Each modelled column is a bundle of finer ones: rounded faces, dark joints, cross cracks at uneven heights.
        float k = vUv.x / mix(1.05, 0.62, vC.b) + 1.3 * wf(vec2(vUv.x * 0.8, tone * 9.0)), id = floor(k), f = fract(k), blur = (1.0 - smoothstep(0.25, 0.9, fwidth(k))) * smoothstep(0.4, 0.6, wf(vec2(vP.x - vP.z, vP.y * 1.4) * mix(0.035, 0.16, vC.b)));
        float len = 1.6 + 2.6 * wh(vec2(id, tone * 57.0)), j = fract(vUv.y / len + wh(vec2(id * 3.1, tone * 23.0)));
        N = normalize(N + vec3(N.z, 0.0, -N.x) * (0.5 - f) * 1.3 * blur);
        seam = mix(0.5 + 0.6 * wf(vUv * vec2(0.9, 0.45)), (0.35 + 0.65 * smoothstep(0.0, 0.16, min(f, 1.0 - f))) * (0.45 + 0.55 * smoothstep(0.0, 0.07, min(j, 1.0 - j))), blur);
        tone = mix(tone, wh(vec2(id, floor(vUv.y / len) + tone * 91.0)), 0.5 * blur);
      }
      float lit = max(dot(N, sunDir), 0.0), rim = pow(1.0 - abs(dot(N, V)), 3.0) * max(dot(V, sunDir), 0.0);
      float n = wf(vP.xy * 0.35 + vP.z * 0.21), base = 0.014 + 0.022 * n;
      vec3 c = base * vec3(0.8, 0.95, 1.0) * (0.55 + 0.45 * N.y + 0.3) + (lit * 0.07 + rim * 0.35) * hazeWarm * (0.3 + n);
      if (vC.r > 0.75) {
        // Openings drawn per bay and storey; the seed picks the building's window.
        vec2 f = fract(vUv), i = floor(vUv); float kind = floor(wh(vec2(vC.g * 71.0, 3.0)) * 4.0), h = wh(i + vC.g * 90.0);
        float lod = 1.0 - smoothstep(0.2, 0.7, max(fwidth(vUv.x), fwidth(vUv.y))), open;
        if (kind < 0.5) open = step(abs(f.x - 0.5), 0.15) * step(0.16, f.y) * step(f.y, 0.84);
        else if (kind < 1.5) open = step(abs(f.x - 0.5), 0.41) * step(0.38, f.y) * step(f.y, 0.78);
        else if (kind < 2.5) open = step(abs(f.x - 0.5), 0.27) * step(0.12, f.y) * step(length(vec2(f.x - 0.5, max(f.y - 0.58, 0.0))), 0.27);
        else open = step(abs(abs(f.x - 0.5) - 0.2), 0.11) * step(0.2, f.y) * step(f.y, 0.74);
        // Some are walled up; round others the wall has gone too.
        open = h < 0.14 ? 0.0 : h > 0.9 ? step(length((f - vec2(0.5, 0.48)) * vec2(1.0, 0.85)) + 0.16 * wn(vUv * 5.0), 0.5) : open;
        if (open * lod > 0.5 && wh(i * 1.7 + vC.g * 33.0) < vC.b) discard;
        c *= mix(1.0, mix(0.8, 0.22 + 0.2 * h, open), lod) * (0.72 + 0.5 * wf(vUv * vec2(0.7, 0.16) + vC.g * 40.0));
        c *= 1.0 - 0.35 * step(0.93, f.y) * lod;
      } else if (cliff) {
        // Sky from above, glow from the sunward side; water streaks the faces and leaves them shinier where it runs.
        float side = 0.5 + 0.5 * dot(N, normalize(vec3(sunDir.x, 0.0, sunDir.z))), up = 0.5 + 0.5 * N.y, run = wf(vec2(vUv.x * 0.7, vUv.y * 0.06)) * (1.0 - loose);
        float gloss = pow(max(dot(N, normalize(sunDir - V)), 0.0), 14.0) * smoothstep(0.35, 0.7, run);
        c = base * vec3(0.9, 0.95, 1.0) * (0.25 + 0.8 * up * up + 0.45 * side * side) * (0.55 + 0.75 * tone) + (lit * 0.2 + rim * 0.14 + gloss * 0.1) * hazeWarm * (0.3 + n) * vC.g;
        c *= seam * vC.g * (0.5 + grain) * (1.25 - 0.7 * smoothstep(0.4, 0.75, run)) * (0.7 + 0.6 * wf(vec2(vUv.x * 0.03, vUv.y * 0.3 + vUv.x * 0.07))) * (1.0 + 0.3 * loose);
      } else if (rock) {
        c = base * vec3(0.86, 0.95, 1.0) * (0.5 + 0.9 * max(N.y, 0.0)) * (0.55 + 0.9 * tone) + (lit * 0.2 + rim * 0.2) * hazeWarm * (0.3 + n);
        c *= seam * (0.45 + 1.1 * wf(vec2(vP.x + vP.z, vP.y * 1.6) * 0.06 + 3.0)) * (abs(N.y) > 0.3 ? 0.6 + 0.8 * wf(vP.xz * 0.9) : 1.0);
        c *= 0.62 + 0.76 * wf(vec2(vP.x + vP.z, vP.y * 1.3) * 1.1) * (0.6 + 0.8 * wf(vec2(vP.x - vP.z, vP.y) * 3.3));
        // Dark wet rock and weed above the waterline.
        float wet = vC.b * (1.0 - smoothstep(1.1, 3.0, vP.y - ${SEA_Y.toFixed(1)} + 1.6 * wf(vP.xz * 0.5) - 0.8));
        c *= mix(vec3(1.0), vec3(0.34, 0.46, 0.33), wet);
        // Breaking water climbs the foot of each stack.
        float wash = wf(vec2(vP.x + vP.z * 0.6, vP.y * 1.3 + t * 0.35) * 1.5);
        c = mix(c, vec3(0.2, 0.25, 0.25) * (0.45 + 0.9 * wash) + lit * 0.08 * hazeWarm, vC.b * smoothstep(0.45, 0.8, wash + 0.48 - 0.8 * (vP.y - ${SEA_Y.toFixed(1)})) * 0.75);
      }
      else c *= (0.6 + 0.7 * wf(vec2(vUv.x * 0.8, vUv.y * 0.12))) * (0.85 + 0.15 * step(0.12, fract(vUv.y * 0.9))) * (1.0 - 0.75 * vC.b);
      // Tide line and spray at the water.
      c = mix(c, vec3(0.2, 0.24, 0.24), smoothstep(3.0, 0.0, vP.y - ${SEA_Y.toFixed(1)}) * (rock ? 0.14 : 0.35) * wn(vP.xz * 0.4 + t * 0.2));
      gl_FragColor = vec4(mix(c, hazeColor(V), hazeAmount(d, vP.y + 8.0 * wn(vP.xz * 0.012 + t * 0.02))), 1.0); ${OUT} }` });
  far.userData.cwPrepass = true;
  /** Colours carry the surface: r picks windows, masonry or rock, g is a seed, or shade on cliffs; b soot on masonry, surf on rock, scree on cliffs and gutted rooms behind windows. */
  const parts = [], put = (geo, m, r, seed, b = 0) => parts.push({ g: geo, m, f: (p, n, s, o) => { o[0] = r; o[1] = seed ?? s; o[2] = typeof b === 'function' ? b(p) : b; } });

  // Drowned city in three tiers. Only the sides that face the arena exist.
  function tower(x, z, w, h, tier) {
    const bay = [2.7, 3.6, 6][tier], storey = [3.5, 4, 7][tier], seed = rng(), nx = Math.max(3, Math.round(w / bay)), nz = Math.max(3, Math.round((w * 0.8) / bay));
    const F = Math.max(3, Math.round(h / storey)), walls = soup(), inner = soup();
    const bx = rng.pick([-1, 1]), bz = rng.range(-0.3, 1), start = rng.range(0.1, 0.75), steep = rng.range(1.1, 3), steps = [rng.range(0.35, 0.6), rng.range(0.66, 0.9)];
    // A third are round with a drawn-in waist; the rest lean in as they rise.
    const round = (seed * 97.3) % 1 < 0.3, batter = round ? 0.3 : 0.05 + 0.2 * ((seed * 41.7) % 1);
    const place = (px, y, pz, W, D) => {
      const t = Math.min(1, y / (F * storey)), k = 1 - batter * (round ? Math.sin(t * 2.4) : t), u = (px * 2) / W, v = (pz * 2) / D;
      return round ? [u * Math.sqrt(1 - v * v / 2) * W * k / 2, y, v * Math.sqrt(1 - u * u / 2) * D * k / 2] : [px * k, y, pz * k];
    };
    /** The bite out of the building: grows with height from one corner. */
    const gone = (u, v, f) => f >= F || (f / F - start) * steep + (u * bx + v * bz) * 0.8 + (noise3(u * 5 + seed * 90, f * 0.8, v * 5) - 0.5) * 0.9 > 0.72;
    for (let f = 0; f <= F; f++) {
      const back = steps.filter((t) => f / F > t).length, a = Math.max(2, nx - back * 2), b = Math.max(2, nz - back * 2), W = a * bay, D = b * bay, y = f * storey;
      // South, east and west faces as [cells, corner, step, normal, sample].
      for (const [n, o, d, nor, at] of [
        [a, [-W / 2, D / 2], [bay, 0], [0, 0, 1], (i) => [(i + 0.5) / a - 0.5, 0.5]],
        [b, [W / 2, D / 2], [0, -bay], [1, 0, 0], (i) => [0.5, 0.5 - (i + 0.5) / b]],
        [b, [-W / 2, -D / 2], [0, bay], [-1, 0, 0], (i) => [-0.5, (i + 0.5) / b - 0.5]],
      ]) for (let i = 0; i < n; i++) {
        const [u, v] = at(i), dead = gone(u, v, f);
        if (dead && (f === 0 || gone(u, v, f - 1))) continue;
        // The storey above the last whole one survives as a stub.
        const top = y + storey * (dead ? rng.range(0.12, 0.8) : 1), slope = dead ? rng.range(-0.3, 0.3) * storey : 0;
        const p = [o[0] + d[0] * i, o[1] + d[1] * i], q = [p[0] + d[0], p[1] + d[1]], e = [nor[0] * 0.5, nor[2] * 0.5], v1 = f + (top - y) / storey, at3 = (c, h, inset = 0) => place(c[0] - e[0] * inset, h, c[1] - e[1] * inset, W, D);
        const mid = place((p[0] + q[0]) / 2, y, (p[1] + q[1]) / 2, W, D), ml = Math.hypot(mid[0], mid[2]), face = round ? [mid[0] / ml, 0, mid[2] / ml] : nor;
        walls.quad(at3(p, y), at3(q, y), at3(q, top + slope), at3(p, top), face, i, f, i + 1, v1);
        if (tier < 2 && (dead || gone(u, v, f + 1) || gone(-u, v, f))) inner.quad(at3(q, y, 1), at3(p, y, 1), at3(p, top, 1), at3(q, top + slope, 1), face.map((k) => -k), 0, 0, bay, storey);
      }
      // Floors left hanging where the wall in front of them fell.
      if (tier < 2 && f) for (let j = 0; j < b; j++) {
        let from = -1;
        for (let i = 0; i <= a; i++) {
          const live = i < a && !gone((i + 0.5) / a - 0.5, (j + 0.5) / b - 0.5, f - 1);
          if (live && from < 0) from = i;
          if (live || from < 0) continue;
          const x0 = -W / 2 + from * bay, x1 = -W / 2 + i * bay + rng.range(-0.4, 0.2) * bay, z0 = -D / 2 + j * bay, z1 = z0 + bay;
          const slab = (px, h, pz) => place(px, h, pz, W, D);
          inner.quad(slab(x0, y - 0.4, z1 - 0.1), slab(x1, y - 0.4, z1 - 0.1), slab(x1, y, z1 - 0.1), slab(x0, y, z1 - 0.1), [0, 0, 1], 0, 0, x1 - x0, 0.4);
          inner.quad(slab(x0, y - 0.4, z0), slab(x1, y - 0.4, z0), slab(x1, y - 0.4, z1), slab(x0, y - 0.4, z1), [0, -1, 0], 0, 0, x1 - x0, bay);
          from = -1;
        }
      }
    }
    const root = M(x, SEA_Y - rng.range(2, 6), z, rng.range(-0.45, 0.45), rng.range(-0.03, 0.03), rng.range(-0.05, 0.05) * (rng() < 0.2 ? 3 : 1));
    // Upper storeys are gutted: blue on a windowed wall is the share of openings that show sky.
    const sill = root.elements[13], gutted = start * 0.55;
    put(walls.geometry(), root, 1, seed, (p) => Math.min(0.95, Math.max(0, ((p.y - sill) / (F * storey) - gutted) * 2.2))); if (tier < 2) put(inner.geometry(), root, 0.5, seed, 0.55);
    // A bent mast left standing on the sound side.
    if (rng() < 0.35) put(lathe([[0.1, 0], [0.09, h * 0.2], [0, h * 0.2]], 5), root.clone().multiply(M(-bx * w * 0.16, F * storey * 0.7, 0, 0, 0, rng.range(-0.2, 0.2))), 0.5, seed, 0.4);
  }
  for (const [tier, count, near, spread, w0, w1, h0, h1] of [[0, 9, 96, 34, 11, 19, 15, 38], [1, 17, 175, 60, 16, 28, 28, 66], [2, 26, 320, 130, 24, 50, 44, 120]]) {
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) / count - 0.5) * 2.15 + rng.range(-0.05, 0.05), d = near + rng() * spread;
      // Keep a gap on the sun's bearing and in front of the lighthouse.
      if (Math.abs(a - 0.24) < 0.06 && tier < 2) continue;
      tower(Math.sin(a) * d, -24 - Math.cos(a) * d, rng.range(w0, w1), h0 + (h1 - h0) * rng() ** 1.6, tier);
    }
  }

  /** One basalt column: a hexagon with a sheared top. `seen(nx, nz)` drops faces nobody can look at. */
  function column(q, x, z, r, y0, y1, turn, flare, seen) {
    const s = rng(), sx = rng.range(-0.35, 0.35), sz = rng.range(-0.35, 0.35), at = (k, m) => [x + Math.cos(turn + k * 1.0472) * r * m, z + Math.sin(turn + k * 1.0472) * r * m];
    const lift = (k) => y1 + (Math.cos(turn + k * 1.0472) * sx + Math.sin(turn + k * 1.0472) * sz) * r, ring = [];
    for (let k = 0; k < 6; k++) {
      const n = [Math.cos(turn + (k + 0.5) * 1.0472), 0, Math.sin(turn + (k + 0.5) * 1.0472)], [ax, az] = at(k + 1, flare), [bx, bz] = at(k, flare), [cx, cz] = at(k, 1), [dx, dz] = at(k + 1, 1);
      ring.push([cx, lift(k), cz]);
      if (seen(n[0], n[2])) q.quad([ax, y0, az], [bx, y0, bz], [cx, lift(k), cz], [dx, lift(k + 1), dz], n, k * r, y0, (k + 1) * r, y1, s);
    }
    q.fan(ring.reverse(), [0, 1, 0], s);
  }
  /** Flat-shaded surface over a grid of [x, y, z, u, v] with m + 1 points per strip; `keep(strip)` drops hidden strips. */
  function faceted(grid, n, m, keep = () => true) {
    const pos = [], uv = [], ix = [];
    for (let i = 0; i < n; i++) if (keep(i)) for (let k = 0; k < m; k++) {
      const p = i * (m + 1) + k, s = p + m + 1;
      for (const v of [p, s, p + 1, s, s + 1, p + 1]) { const c = grid[v]; ix.push(ix.length); pos.push(c[0], c[1], c[2]); uv.push(c[3], c[4]); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    return g;
  }
  // Sea stacks: one fractured mass each, widening in ledges to a foot under the surf, with its fallen columns round it.
  const boulders = Array.from({ length: 4 }, () => rock(rng, 1, 1));
  for (let i = 0; i < STACKS; i++) {
    const x = -50 + i * 10 + rng.range(-4, 4), z = -52 - rng.range(0, 34), h = 4 + 11 * rng() ** 1.7, R = rng.range(3.4, 6.4), n = 36, m = 16, seed = rng() * 50, grid = [];
    const lx = rng.range(-0.22, 0.22), lz = rng.range(-0.12, 0.12);
    for (let j = 0; j <= n; j++) {
      // Strips run clockwise from above so the faces look outwards.
      const a = -((j % n) / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), u = ((j % n) / n) * 6.283 * R, plan = 0.6 + 0.8 * noise3(ca * 1.2 + seed, 1, sa * 1.2 + seed);
      const tall = h * (0.5 + 0.8 * noise3(ca * 1.1 + seed, 7, sa * 1.1 + seed)), col = Math.floor(u / 1.35 + noise3(u * 0.4, seed, 2) * 1.6);
      for (let k = 0; k <= m; k++) {
        const over = Math.max(0, k - (m - 3)), q = (Math.min(k, m - 3) / (m - 3)) * 4 + 0.95 * noise3(ca * 0.9 + seed, 3, sa * 0.9) + 1.5 * (noise3(Math.floor(col / 3) * 2.3 + seed, 11, seed) - 0.5) * Math.min(1, k / 3), whole = Math.floor(q), f = q - whole;
        const y = (tall * (whole + Math.min(1, f / 0.72))) / 4.95, tread = whole + Math.max(0, f - 0.72) / 0.28;
        const block = noise3(col * 2.9 + seed, Math.floor(y / 2 + noise3(col * 5.1, seed, 2) * 3) * 3.3, seed) - 0.5;
        const r = (R * plan * (1.3 - 0.18 * tread) + block * 1.9 + 2.4 * Math.max(0, 1 - y / 2.2) ** 2) * (1 - over * 0.31);
        const top = y + (over ? (noise3(col * 3.3, over * 2.7, seed) - 0.5) * h * 0.24 * (1 - over * 0.28) + over * 0.2 : 0);
        grid.push([ca * r + lx * top, k ? top : -3, sa * r + lz * top, (j / n) * 6.283 * R, y]);
      }
    }
    put(faceted(grid, n, m, (j) => Math.sin(-((j + 0.5) / n) * Math.PI * 2) > -0.6), M(x, SEA_Y, z), 0.1, rng(), 1);
    // Columns that split away: some still lean on the face, most lie in the surf among boulders.
    for (let j = 0; j < 9; j++) {
      const a = rng.range(-0.25, 3.4), d = R * rng.range(0.95, 1.5), lean = j < 3, one = soup(), w = rng.range(0.28, 0.75);
      column(one, 0, 0, w, 0, rng.range(1.6, lean ? h * 0.45 + 1.6 : 4.2), rng(), 1.1, () => true);
      put(one.geometry(), M(x + Math.cos(a) * d, SEA_Y + (lean ? -0.8 : rng.range(-0.2, 0.7)), z + Math.sin(a) * d, lean ? Math.PI / 2 - a + rng.range(-0.4, 0.4) : rng() * 6, lean ? -rng.range(0.08, 0.4) : rng.range(1.05, 1.5)), 0.1, rng(), 1);
      if (j < 7) put(boulders[j % 4], M(x + Math.cos(a + 0.5) * d * 1.1, SEA_Y + rng.range(-0.3, 0.3), z + Math.sin(a + 0.5) * d * 1.1, rng() * 6, rng() * 6, 0, rng.range(0.5, 1.5)), 0.1, rng(), 1);
    }
    uniforms.stacks.value[i].set(x, z, R * 1.15);
  }
  // Arched viaduct crossing the bay side-on to the breach, so its arches show; two spans are down and the broken ends still stand.
  const SPAN = 19.1, arch = (broken) => {
    const s = new THREE.Shape().moveTo(0, -8).lineTo(1.7, -8).lineTo(1.7, 7);
    if (broken) s.absarc(SPAN / 2, 7, SPAN / 2 - 1.7, Math.PI, Math.PI * 0.68, true).lineTo(5.6, 15.1).lineTo(4.1, 15.5).lineTo(4.4, 16.4).lineTo(2.6, 16.7).lineTo(2.7, 17.4).lineTo(0, 17.4);
    else s.absarc(SPAN / 2, 7, SPAN / 2 - 1.7, Math.PI, 0, true).lineTo(SPAN - 1.7, -8).lineTo(SPAN, -8).lineTo(SPAN, 17.4).lineTo(0, 17.4);
    const g = new THREE.ExtrudeGeometry(s, { depth: 4.6, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -2.3);
    return g.setIndex(Array.from({ length: g.attributes.position.count }, (_, k) => k));
  };
  const whole = arch(false), stub = arch(true), way = Math.atan2(0.6, 0.8);
  for (let i = 0; i < 9; i++) {
    const at = (k) => [-92 + k * 15.28, SEA_Y, -78 - k * 11.46], [x, y, z] = at(i), [u, , w] = at(i + 1);
    if (i === 3) put(stub, M(x, y, z, way), 0.5, rng());
    else if (i === 4) put(stub, M(u, y, w, way + Math.PI), 0.5, rng());
    else put(whole, M(x, y, z, way), 0.5, rng());
    // Cutwaters and a string course stop the piers reading as slabs.
    if (i !== 4) { put(chamferBox(4.6, 9, 6.4, 0.9), M(x, y - 1.5, z, way), 0.5, rng()); put(chamferBox(4, 0.7, 5.4, 0.15), M(x, y + 7, z, way), 0.5, rng()); }
  }

  /** Smooth surface over a grid of [x, y, z, u, v, shade] with m + 1 points per strip. */
  function draped(grid, n, m) {
    const g = new THREE.BufferGeometry(), ix = [];
    for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) { const p = i * (m + 1) + k, s = p + m + 1; ix.push(p, s, p + 1, s, s + 1, p + 1); }
    for (const [name, from, size] of [['position', 0, 3], ['uv', 3, 2], ['shade', 5, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(grid.flatMap((c) => c.slice(from, from + size)), size));
    g.setIndex(ix); g.computeVertexNormals();
    return g;
  }
  const ease = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
  // Caldera cliffs wrap the foundry on three sides: rock masses of uneven width, each with its own ledges, standing in
  // their own scree. Sizes are for a 32 m face; the outer ring is the same rock at `k0` times the size.
  for (const [r0, k0, step, m, seed] of [[74, 1, 1.25, 25, 1], [118, 1.94, 1.6, 20, 5]]) {
    const sweep = Math.PI * 2 - 1.84, from = -Math.PI / 2 + 0.92, length = (sweep * r0) / k0, n = Math.floor(length / step), rows = m - 3, masses = [];
    for (let u = -30; u < length + 30;) {
      const w = rng.range(8, 13) * (rng() < 0.4 ? 2 : 1);
      masses.push({ u, w, tall: rng.range(0.76, 1.15), back: rng.range(-3.5, 3.5), cleft: rng.range(0.5, 3.4), ledges: [0.3, 0.58, 0.84].map((at) => [at + rng.range(-0.13, 0.13), rng.range(0.3, 5)]) });
      u += w;
    }
    /** The mass at u, the one across the nearest joint, how far the first prevails, and the distance to the joint. */
    const mass = (u) => {
      const i = masses.findIndex((s) => u < s.u + s.w), one = masses[i], left = u - one.u, right = one.w - left, near = Math.min(left, right);
      return { one, two: masses[i + (left < right ? -1 : 1)], t: 0.5 + 0.5 * ease(near / 1.3), near };
    };
    const cell = (x, y, s) => { const i = Math.floor(x + 1.3 * noise3(x * 0.4, y * 0.5, s)); return noise3(i * 2.9, Math.floor(y + 3 * noise3(i * 5.1, s, 2)) * 3.3, s) - 0.5; };
    const ends = (u) => ease(Math.min(u, length - u) / (length * 0.1));
    const crown = (u) => {
      const a = from + u / length * sweep, { one, two, t } = mass(u);
      return (32 * (0.5 + 0.68 * fbm3(Math.cos(a) * 2.4 + seed, seed, Math.sin(a) * 2.4, 3)) * (one.tall * t + two.tall * (1 - t)) + 7 * cell(u / 6.5, 0, seed + 9)) * (0.1 + 0.9 * ends(u));
    };
    const scree = (u) => crown(u) * (0.1 + 0.34 * noise3(u * 0.07, seed, 4));
    /** How far the face stands back at height y of h. */
    const setback = (u, y, h) => {
      const { one, two, t, near } = mass(u + 7 * (noise3(u * 0.06, y * 0.09, seed) - 0.5)), ragged = 0.36 * cell(u / 5.5, 1, seed);
      const of = (s) => s.ledges.reduce((sum, [at, deep]) => sum + deep * ease((y / h - at - ragged) / 0.045 + 0.5), s.back);
      return of(one) * t + of(two) * (1 - t) + one.cleft * (1 - ease(near / 1.9)) + y * 0.07 + 4.4 * cell(u / 6.2, y / 5, seed) + 1.6 * cell(u / 3.4, y / 3, seed + 3);
    };
    const grid = [], deep = [];
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * length, a = from + (i / n) * sweep, cx = Math.cos(a), cz = Math.sin(a), h = crown(u), heap = scree(u), wide = 22 * (fbm3(cx * 5, seed, cz * 5, 3) - 0.5) / k0, behind = setback(u, heap, h);
      for (let k = 0; k <= m; k++) {
        // The last rows run back over the brow.
        const over = Math.max(0, k - rows), y = (h * Math.min(k, rows)) / rows, rise = k ? y + over * (1.3 * noise3(u * 0.2, over, seed) - 0.5) : -3;
        const back = wide + Math.min(setback(u, y, h), behind - (heap - y) * 1.35) + over * 2.8, r = Math.max(56, r0 + back * k0);
        deep.push(back);
        grid.push([cx * r, SEA_Y + rise * k0, cz * r, u, rise + back * 0.8, 1]);
      }
    }
    // Shade by how far a point lies behind the rock around it.
    for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) {
      let sum = 0;
      for (const [di, dk] of [[-3, 0], [3, 0], [0, -2], [0, 2], [-2, -2], [2, 2], [-2, 2], [2, -2]]) sum += deep[Math.min(n, Math.max(0, i + di)) * (m + 1) + Math.min(m, Math.max(0, k + dk))];
      grid[i * (m + 1) + k][5] = Math.min(1, Math.max(0.3, 0.82 - 0.24 * (deep[i * (m + 1) + k] - sum / 8)));
    }
    const along = (p) => Math.min(length, (((Math.atan2(p.z, p.x) - from + Math.PI * 4) % (Math.PI * 2)) / sweep) * length);
    put(draped(grid, n, m), M(), 0.2, undefined, (p) => ease((scree(along(p)) - (p.y - SEA_Y) / k0) / 1.5 + 0.5));
    // Blocks that came down and stopped on the scree; the outer ring's foot is out of sight.
    if (k0 === 1) for (let i = 0; i < 16; i++) {
      const s = Math.floor(rng.range(0.08, 0.92) * n) * (m + 1) + Math.floor(rng.range(1, 5)), [x, y, z] = grid[s];
      put(boulders[i % 4], M(x, y, z, rng() * 6, rng() * 6, 0, rng.range(0.7, 2.3)), 0.2, 0.8, 0.6);
    }
  }
  // Foundry chimneys outside the walls: soot below the crown, hoops, a ladder on the arena side; `snap` is the height lost.
  for (const [x, z, r, h, snap] of [[-44, -14, 1.9, 34, 0], [-49, -4, 1.5, 27, 9], [-42, 16, 2.2, 38, 0], [45, -8, 2, 36, 12], [51, 4, 1.5, 28, 0], [43, 20, 1.8, 31, 6], [-12, 42, 2, 35, 0], [15, 45, 2.4, 40, 14]]) {
    const top = h - snap, seed = rng(), at = (y) => r * (1.25 - 0.25 * Math.min(1, Math.max(0, (y - 4) / (h * 0.7 - 4)))), soot = (p) => Math.min(1, Math.max(0, 1 - (h - p.y) / 13) * 0.8 + 0.35 * noise3(Math.atan2(p.z - z, p.x - x) * 3 + seed * 9, p.y * 0.05, seed));
    const line = [[r * 1.7, -6], [r * 1.6, 3], [r * 1.25, 4]];
    for (let y = 8; y < top - 3; y += 4) line.push([at(y), y]);
    if (snap) line.push([at(top - 2), top - 2], [at(top), top], [at(top) * 0.78, top], [at(top) * 0.76, top - 5]);
    else line.push([r * 0.92, h - 2.4], [r * 1.25, h - 1.6], [r * 1.3, h - 0.4], [r, h], [r * 0.7, h], [r * 0.7, h - 3]);
    const g = lathe(line, 26), p = g.attributes.position;
    // Broken crown: one side torn lower, brick by brick.
    if (snap) for (let i = 0; i < p.count; i++) if (p.getY(i) > top - 0.1) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      p.setY(i, top - 1.7 * (1 + Math.cos(a - seed * 6)) * 0.55 - Math.round(noise3(Math.cos(a) * 3 + 9, seed * 7, Math.sin(a) * 3 + 9) * 4) * 0.35);
    }
    put(g, M(x, 0, z), 0.5, seed, soot);
    for (let y = 7; y < top - 3; y += 5.2) put(lathe([[at(y) + 0.01, -0.14], [at(y) + 0.09, -0.12], [at(y) + 0.09, 0.12], [at(y) + 0.01, 0.14]], 26), M(x, y, z), 0.5, 0.3, 0.7);
    const face = Math.atan2(-x, -z), foot = 5, y1 = top - (snap ? 4 : 2.6), up = y1 - foot, side = new THREE.BoxGeometry(0.07, up, 0.07), rung = new THREE.BoxGeometry(0.5, 0.05, 0.05);
    for (const s of [-0.27, 0.27]) put(side, M(x, 0, z, face).multiply(M(s, foot + up / 2, (at(foot) + at(y1)) / 2 + 0.3, 0, -Math.atan2(at(foot) - at(y1), up))), 0.5, 0.3, 0.6);
    for (let y = foot; y < y1; y += 0.75) put(rung, M(x, 0, z, face).multiply(M(0, y, at(foot) + (at(y1) - at(foot)) * ((y - foot) / up) + 0.3)), 0.5, 0.3, 0.6);
  }

  // ---------------------------------------------------------------- lighthouse

  const L = { x: 58, z: -235, h: 46 }, lampY = SEA_Y + 8 + L.h;
  put(lathe([[16, -6], [13, 2], [10, 6], [7.5, 8.5], [0, 9]], 14, { wobble: 0.5 }), M(L.x, SEA_Y, L.z), 0.1, 0.4);
  put(lathe([[5, 0], [4.6, 4], [3.1, L.h - 7], [3.6, L.h - 6], [4.4, L.h - 5], [4.4, L.h - 4.2], [2.7, L.h - 4.1], [2.6, L.h - 1], [2.6, L.h + 1]], 24), M(L.x, SEA_Y + 8, L.z), 0.5, 0.2);
  put(lathe([[3.1, 3.4], [2.6, 4.6], [1.2, 6.4], [0.25, 7], [0.2, 10], [0, 10]], 18), M(L.x, lampY, L.z), 0.5, 0.2);
  for (let i = 0; i < 8; i++) put(chamferBox(0.28, 3, 0.28, 0.05), M(L.x + Math.cos(i * 0.785) * 2.5, lampY + 2, L.z + Math.sin(i * 0.785) * 2.5), 0.5, 0);
  const solids = new THREE.Mesh(merge(parts, true), far);
  solids.name = 'skyline'; solids.frustumCulled = false;
  group.add(solids);

  const beam = new THREE.Group();
  beam.position.set(L.x, lampY + 1.9, L.z);
  const cones = [0, Math.PI].map((r) => {
    const c = new THREE.CylinderGeometry(24, 1.1, 330, 28, 1, true);
    c.translate(0, 165, 0); c.rotateX(Math.PI / 2); c.rotateY(r);
    return c;
  });
  beam.add(new THREE.Mesh(merge(cones), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms,
    vertexShader: 'varying float vL; varying vec3 vN, vV; void main() { vL = length(position.xz) / 330.0; vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = v.xyz; gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying float vL; varying vec3 vN, vV; void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(vec3(1.0, 0.8, 0.55) * f * exp(-vL * 3.6) * 0.42 * (1.0 - vL), 1.0); ${OUT} }`,
  })));
  group.add(beam);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.6, 3.8) }));
  lamp.position.copy(beam.position);
  // Halo swells as the beam swings across the viewer.
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 } },
    vertexShader: 'uniform float k; varying vec2 vQ; void main() { vQ = position.xy * 2.0; vec4 v = modelViewMatrix * vec4(0, 0, 0, 1); v.xy += position.xy * (30.0 + 46.0 * k); gl_Position = projectionMatrix * v; }',
    fragmentShader: `uniform float k; varying vec2 vQ; void main() { float r = length(vQ); gl_FragColor = vec4(vec3(1.0, 0.76, 0.48) * pow(max(1.0 - r, 0.0), 3.5) * (0.25 + 2.2 * k), 1.0); ${OUT} }`,
  }));
  halo.position.copy(beam.position); halo.frustumCulled = false;
  group.add(lamp, halo);

  const toEye = new THREE.Vector3();
  return {
    lighthouse: beam.position,
    update() {
      const t = ctx.time.t, sun = ctx.systems.render?.sun;
      uniforms.t.value = t;
      if (sun) uniforms.sunDir.value.subVectors(sun.position, sun.target.position).normalize();
      beam.rotation.y = t * 0.42 + 2.2;
      toEye.subVectors(ctx.camera.position, beam.position).normalize();
      const c = Math.abs(Math.sin(beam.rotation.y) * toEye.x + Math.cos(beam.rotation.y) * toEye.z);
      halo.material.uniforms.k.value = Math.max(0, (c - 0.985) / 0.015) ** 2;
    },
    uniforms,
  };
}
