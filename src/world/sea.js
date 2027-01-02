/** Beyond the broken wall: storm sea, drowned city, caldera cliffs and the lighthouse. Unlit shaders with their own haze. */
import * as THREE from 'three';
import { chamferBox, faces, lathe, merge, noise3, sift, tube } from './geo.js';
import { M } from './kit.js';
import { NOISE } from './fx.js';
import { STACK_H, createCliffs } from './cliffs.js';
import { createSkyline, heroRuins } from './skyline.js';

const SEA_Y = -3.4, STACKS = STACK_H.length;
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

export function createSea(ctx, group, scan) {
  const rng = ctx.rng.fork(29);
  const uniforms = {
    t: { value: 0 }, sunDir: { value: new THREE.Vector3(-0.25, 0.2, -1).normalize() },
    hazeCool: { value: new THREE.Color(0x35474d) }, hazeWarm: { value: new THREE.Color(0xc98a5e) },
    stacks: { value: Array.from({ length: STACKS }, () => new THREE.Vector3()) },
    swells: { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, -99, 1)) }, // where it lands, when, and how long it runs
  };

  // ---------------------------------------------------------------- water

  // Polar grid: dense near the wall, stretching to the horizon. Past 130 m rings are a few pixels apart, so only every third one stays.
  const pos = [], idx = [], NA = 84, rings = Array.from({ length: 109 }, (_, i) => i).filter((i) => i < 50 || i % 3 === 0), NR = rings.length - 1;
  for (const i of rings) {
    const r = 22 + 860 * (i / 108) ** 2.6;
    for (let j = 0; j <= NA; j++) { const a = -Math.PI / 2 + (j / NA - 0.5) * 2.7; pos.push(Math.cos(a) * r, SEA_Y, Math.sin(a) * r); }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  // The foundry floor lies over the near edge of the grid.
  const covered = (p) => Math.abs(p.x) < 31 && p.z > -21.5;
  sift(g, (a, b, c) => !(covered(a) && covered(b) && covered(c)));
  const sea = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: /* glsl */`
    uniform float t; uniform vec4 swells[3]; varying vec3 vP; varying float vCrest, vRise;
    vec3 wave(vec2 p, vec2 d, float len, float amp, float sp) {
      float k = 6.2832 / len, f = k * dot(d, p) + t * sp * sqrt(9.8 * k); return vec3(-d * sin(f) * amp * 0.75, cos(f) * amp).xzy; }
    void main() {
      vec3 p = position; float r = length(p.xz), far = exp(-r * 0.004), near = smoothstep(22.0, 40.0, r);
      vec3 o = wave(p.xz, normalize(vec2(0.25, -1.0)), 34.0, 0.95, 0.9) + wave(p.xz, normalize(vec2(-0.5, -1.0)), 19.0, 0.5, 1.0)
             + wave(p.xz, normalize(vec2(0.8, -0.7)), 11.0, 0.27, 1.0) + wave(p.xz, normalize(vec2(-0.9, -0.3)), 6.3, 0.13, 1.1);
      o *= mix(0.45, 1.0, near) * mix(0.35, 1.0, far);
      vCrest = o.y; vRise = 0.0;
      // A swell sent for from outside runs in from the open sea, steep in front, and is spent at the wall.
      for (int i = 0; i < 3; i++) {
        vec4 s = swells[i]; float left = s.z - t;
        if (left > s.w || left < -2.0) continue;
        float ahead = (p.z - s.y + left * 5.5) / 3.4, off = (p.x - s.x) / (6.5 + 1.4 * max(left, 0.0));
        float rise = 1.55 * exp(-off * off - ahead * ahead * (ahead > 0.0 ? 2.0 : 0.45)) * smoothstep(s.w, s.w * 0.6, left) * smoothstep(-2.0, 0.0, left);
        o += vec3(0.0, rise, rise * 0.7); vRise += rise;
      }
      p += o; vP = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, fragmentShader: /* glsl */`
    uniform float t; varying vec3 vP; varying float vCrest, vRise; uniform vec3 stacks[${STACKS}]; ${NOISE} ${HAZE}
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
      vec3 deep = mix(vec3(0.004, 0.014, 0.017), vec3(0.016, 0.06, 0.06), smoothstep(-0.6, 1.5, vCrest + 0.55 * vRise));
      vec3 c = mix(deep, sky, F * 0.9);
      c += hazeWarm * pow(max(dot(R, sunDir), 0.0), 90.0) * 3.0;
      float foam = smoothstep(0.62, 0.86, wf(p * 0.55 + vec2(0.0, t * 0.3)) + vCrest * 0.22) * smoothstep(0.35, 0.65, wf(p * 3.1));
      // Surf working at the foot of the wall.
      float shore = smoothstep(11.0, 1.0, -24.5 - p.y) * step(abs(p.x), 40.0);
      foam = max(foam, shore * smoothstep(0.42, 0.66, wf(p * 0.9 + vec2(0.0, sin(t * 0.6) * 0.8)) + 0.1 * sin(t * 0.6)));
      // A swell draws its foam out into torn threads the way it runs; lace hangs on its lip, and its face is ribbed and streaked with depth.
      float rise = clamp(vRise / 1.4, 0.0, 1.0);
      if (rise > 0.02) {
        float across = p.x + 1.1 * wn(p * vec2(0.35, 0.5)), on = smoothstep(0.02, 0.4, rise);
        float thread = 0.45 * wn(vec2(across * 3.4, p.y * 0.55 - t * 0.5)) + 0.33 * wn(vec2(across * 8.7, p.y * 1.3 - t * 0.9)) + 0.22 * wf(p * vec2(6.0, 3.0));
        c *= mix(1.0, 0.45 + 0.75 * wf(vec2(across * 1.3, p.y * 0.8 - t * 0.4)) + 0.3 * wn(vec2(across * 7.0, p.y * 2.6)), on);
        float torn = smoothstep(0.56, 0.78, thread) * (0.25 + 0.75 * smoothstep(0.35, 0.65, wf(p * vec2(0.9, 0.6) + 3.0))), lace = smoothstep(0.72, 1.0, rise + 0.3 * (wf(p * 2.6) - 0.5)) * smoothstep(0.38, 0.62, wf(p * 4.1));
        foam = mix(foam, max(0.7 * torn, 0.85 * lace), on);
      }
      // Seas break round the stacks and drain off in streaks.
      float surf = 0.0;
      for (int i = 0; i < ${STACKS}; i++) {
        vec2 q = p - stacks[i].xy; float l = length(q), swell = sin(t * 0.8 + float(i) * 2.1);
        if (l > stacks[i].z + 9.0) continue;
        // The reach wanders round the stack, and trails off down the wind.
        float d = l - stacks[i].z * (0.75 + 0.4 * wn(q / l * 1.6 + float(i) * 7.0));
        surf = max(surf, smoothstep(4.2 + swell * 0.8 + 2.5 * wn(q * 0.35 + float(i)), 0.0, d));
      }
      foam = max(foam, smoothstep(0.0, 0.5, surf) * smoothstep(0.42, 0.72, wf(p * 1.4 + vec2(t * 0.3, -t * 0.2)) + surf * 0.3 - 0.12) * (0.5 + 0.5 * wf(p * 4.3)));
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
    void main() {
      vec3 V = vP - cameraPosition, N = normalize(vN); float d = length(V); V /= d;
      float lit = max(dot(N, sunDir), 0.0), rim = pow(1.0 - abs(dot(N, V)), 3.0) * max(dot(V, sunDir), 0.0);
      float n = wf(vP.xy * 0.35 + vP.z * 0.21), base = 0.014 + 0.022 * n;
      vec3 c = base * vec3(0.8, 0.95, 1.0) * (0.55 + 0.45 * N.y + 0.3) + (lit * 0.07 + rim * 0.35) * hazeWarm * (0.3 + n);
      if (vC.r > 0.75) {
        // Bare concrete: pour lines, soot under the floors and rust weeping from the torn steel.
        vec2 q = vec2(vP.x + vP.z * 0.7, vP.y);
        float weep = smoothstep(0.5, 0.75, wf(vec2(q.x * 0.9, q.y * 0.09))), skin = wf(q * vec2(0.5, 0.35) + 4.0);
        c *= (0.45 + 1.0 * skin) * (0.8 + 0.4 * wf(q * 2.3)) * (1.0 - 0.25 * smoothstep(0.1, 0.0, abs(fract(q.y / 2.05) - 0.5) * 2.0)) * (1.0 - 0.45 * smoothstep(0.1, -0.6, N.y));
        c *= mix(vec3(1.0), vec3(1.15, 0.8, 0.6), weep);
      } else if (vC.r < 0.25) c *= (0.6 + 0.8 * wf(vP.xy * 0.4)) * (1.0 - vC.b);
      else if (vC.r > 0.55) {
        // Stacks: staggered riveted plates, each weathered its own way, with rust running down from the seams.
        vec2 size = vec2(1.9, 1.45), q = vUv / size; q.x += 0.5 * mod(floor(q.y), 2.0);
        vec2 f = fract(q), e = min(f, 1.0 - f) * size; float plate = wh(floor(q) + vC.g * 57.0);
        float run = smoothstep(0.48, 0.74, wf(vec2(vUv.x * 1.7 + vC.g * 30.0, vUv.y * 0.1))) * (0.3 + 0.7 * f.y);
        c *= (0.76 + 0.42 * plate) * (0.62 + 0.76 * wf(vUv * vec2(1.2, 0.5) + vC.g * 9.0)) * (1.0 - 0.42 * smoothstep(0.07, 0.015, min(e.x, e.y)));
        c *= mix(vec3(1.0), vec3(1.45, 0.9, 0.6), run) * (1.0 - 0.82 * vC.b);
      }
      else c *= (0.6 + 0.7 * wf(vec2(vUv.x * 0.8, vUv.y * 0.12))) * (0.85 + 0.15 * step(0.12, fract(vUv.y * 0.9))) * (1.0 - 0.75 * vC.b);
      // Tide line and spray at the water.
      c = mix(c, vec3(0.2, 0.24, 0.24), smoothstep(3.0, 0.0, vP.y - ${SEA_Y.toFixed(1)}) * 0.35 * wn(vP.xz * 0.4 + t * 0.2));
      gl_FragColor = vec4(mix(c, hazeColor(V), hazeAmount(d, vP.y + 8.0 * wn(vP.xz * 0.012 + t * 0.02))), 1.0); ${OUT} }` });
  far.userData.cwPrepass = true;
  /** Colours carry the surface: r picks concrete, plated stacks, masonry or rock and steel, g is a seed, b soot. */
  const parts = [], put = (geo, m, r, seed, b = 0) => parts.push({ g: geo, m, f: (p, n, s, o) => { o[0] = r; o[1] = seed ?? s; o[2] = typeof b === 'function' ? b(p) : b; } });

  for (const [g, m, part] of heroRuins(ctx.rng.fork(34), SEA_Y)) put(g, m, part ? 0.1 : 0.9, undefined, part === 2 ? 0.85 : 0);
  group.add(createSkyline(ctx.rng.fork(35), { uniforms, haze: HAZE, seaY: SEA_Y, out: OUT }));

  // Arched viaduct crossing the bay side-on to the breach, so its arches show; two spans are down and the broken ends still stand.
  const SPAN = 19.1, arch = (broken) => {
    const s = new THREE.Shape().moveTo(0, -8).lineTo(1.7, -8).lineTo(1.7, 7);
    if (broken) s.absarc(SPAN / 2, 7, SPAN / 2 - 1.7, Math.PI, Math.PI * 0.68, true)
      .lineTo(5.1, 14.4).lineTo(6.5, 14.95).lineTo(3.8, 15.52).lineTo(4.08, 15.9)
      .lineTo(2.4, 16.04).lineTo(2.55, 16.78).lineTo(3.36, 16.63).lineTo(2.95, 17.62).lineTo(1.1, 17.18).lineTo(0, 17.4);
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
    if (i === 3 || i === 4) {
      const atEnd = i === 3 ? M(x, y, z, way) : M(u, y, w, way + Math.PI);
      for (let j = 0; j < 5; j++) {
        const d = j * 0.93 - 1.9, l = 4.5 + 5.1 * noise3(i, j, 2);
        const rebar = [[1.8, 16.8], [4.3, 16.5], [l, 16 - j * 0.54], [l + 0.8, 15 - j * 0.93]];
        put(tube(rebar.map(([a, b]) => new THREE.Vector3(a, b, d)), 0.1, 4), atEnd, 0.1, 0.45);
      }
      put(chamferBox(8.2, 0.56, 2.1, 0.1), atEnd.clone().multiply(M(5.1, 15.8, 0.9, -0.06, 0.18, -0.41)), 0.9, 0.31);
    }
    // Cutwaters and a string course stop the piers reading as slabs.
    if (i !== 4) { put(chamferBox(4.6, 9, 6.4, 0.9), M(x, y - 1.5, z, way), 0.5, rng()); put(chamferBox(4, 0.7, 5.4, 0.15), M(x, y + 7, z, way), 0.5, rng()); }
  }

  createCliffs(ctx, group, { uniforms, haze: HAZE, seaY: SEA_Y, scan });

  // Foundry chimneys outside the walls: soot below the crown, hoops, a ladder on the arena side; `snap` is the height lost.
  for (const [x, z, r, h, snap] of [[-44, -14, 1.9, 34, 0], [-49, -4, 1.5, 27, 9], [-42, 16, 2.2, 38, 0], [45, -8, 2, 36, 12], [51, 4, 1.5, 28, 0], [43, 20, 1.8, 31, 6], [-12, 42, 2, 35, 0], [15, 45, 2.4, 40, 14]]) {
    const top = h - snap, seed = rng(), at = (y) => r * (1.25 - 0.25 * Math.min(1, Math.max(0, (y - 4) / (h * 0.7 - 4)))), soot = (p) => Math.min(1, Math.max(0, 1 - (h - p.y) / 13) * 0.8 + 0.35 * noise3(Math.atan2(p.z - z, p.x - x) * 3 + seed * 9, p.y * 0.05, seed));
    const line = [[r * 1.7, -6], [r * 1.6, 3], [r * 1.25, 4]];
    for (let y = 8; y < top - 3; y += 4) line.push([at(y), y]);
    if (snap) line.push([at(top - 2), top - 2], [at(top), top], [at(top) * 0.78, top], [at(top) * 0.76, top - 5]);
    else line.push([r * 0.92, h - 2.4], [r * 1.25, h - 1.6], [r * 1.3, h - 0.4], [r, h], [r * 0.7, h], [r * 0.7, h - 3]);
    const g = lathe(line, 18), p = g.attributes.position;
    // Broken crown: one side torn lower, brick by brick.
    if (snap) for (let i = 0; i < p.count; i++) if (p.getY(i) > top - 0.1) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      p.setY(i, top - 1.7 * (1 + Math.cos(a - seed * 6)) * 0.55 - Math.round(noise3(Math.cos(a) * 3 + 9, seed * 7, Math.sin(a) * 3 + 9) * 4) * 0.35);
    }
    put(g, M(x, 0, z), 0.62, seed, soot);
    for (let y = 7; y < top - 3; y += 5.2) put(lathe([[at(y) + 0.01, -0.14], [at(y) + 0.09, -0.12], [at(y) + 0.09, 0.12], [at(y) + 0.01, 0.14]], 18), M(x, y, z), 0.5, 0.3, 0.7);
    const face = Math.atan2(-x, -z), foot = 5, y1 = top - (snap ? 4 : 2.6), up = y1 - foot, side = new THREE.BoxGeometry(0.07, up, 0.07), rung = new THREE.BoxGeometry(0.5, 0.05, 0.05);
    rung.setIndex([...rung.index.array].slice(12)); // the ends are inside the rails
    for (const s of [-0.27, 0.27]) put(side, M(x, 0, z, face).multiply(M(s, foot + up / 2, (at(foot) + at(y1)) / 2 + 0.3, 0, -Math.atan2(at(foot) - at(y1), up))), 0.5, 0.3, 0.6);
    for (let y = foot; y < y1; y += 0.75) put(rung, M(x, 0, z, face).multiply(M(0, y, at(foot) + (at(y1) - at(foot)) * ((y - foot) / up) + 0.3)), 0.5, 0.3, 0.6);
  }

  // ---------------------------------------------------------------- lighthouse

  const L = { x: 58, z: -235, h: 46 }, lampY = SEA_Y + 8 + L.h;
  put(lathe([[16, -6], [13, 2], [10, 6], [7.5, 8.5], [0, 9]], 14, { wobble: 0.5 }), M(L.x, SEA_Y, L.z), 0.1, 0.4);
  put(lathe([[5, 0], [4.6, 4], [3.1, L.h - 7], [3.6, L.h - 6], [4.4, L.h - 5], [4.4, L.h - 4.2], [2.7, L.h - 4.1], [2.6, L.h - 1], [2.6, L.h + 1]], 24), M(L.x, SEA_Y + 8, L.z), 0.5, 0.2);
  put(lathe([[3.1, 3.4], [2.6, 4.6], [1.2, 6.4], [0.25, 7], [0.2, 10], [0, 10]], 18), M(L.x, lampY, L.z), 0.5, 0.2);
  for (let i = 0; i < 8; i++) put(chamferBox(0.28, 3, 0.28, 0.05), M(L.x + Math.cos(i * 0.785) * 2.5, lampY + 2, L.z + Math.sin(i * 0.785) * 2.5), 0.5, 0);
  // Seen only from the arena, and never deeper than the troughs of the waves.
  const city = merge(parts, true), every = city.index, solids = new THREE.Mesh(sift(city, (a, b, c) => Math.max(a.y, b.y, c.y) > SEA_Y - 2.2 && faces(a, b, c, [-36, -2, -30], [36, 36, 30])), far);
  solids.name = 'skyline'; solids.frustumCulled = false; solids.userData.whole = every; // the bench checks support on all faces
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
  let nextSwell = 0;
  return {
    lighthouse: beam.position,
    /** Sends a crest in from the open sea that reaches (x, z) after the given seconds. */
    swell(x, z, seconds) { uniforms.swells.value[nextSwell++ % 3].set(x, z, uniforms.t.value + seconds, Math.max(seconds, 0.1)); },
    /** 0..1: how fully either cone of the beam lies over a place, judged on the level. */
    beamAt(x, z) {
      const dx = x - beam.position.x, dz = z - beam.position.z, s = Math.sin(beam.rotation.y), c = Math.cos(beam.rotation.y), side = (dx * c - dz * s) / (1.1 + 0.07 * Math.abs(dx * s + dz * c));
      return Math.max(0, 1 - side * side);
    },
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
