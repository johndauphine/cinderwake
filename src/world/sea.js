/** Beyond the broken wall: storm sea, drowned city, caldera cliffs and the lighthouse. Unlit shaders with their own haze. */
import * as THREE from 'three';
import { chamferBox, crease, fbm3, lathe, merge, noise3 } from './geo.js';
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
        surf = max(surf, smoothstep(3.4 + swell, 0.2, d));
      }
      foam = max(foam, surf * smoothstep(0.3, 0.6, wf(p * 1.4 + vec2(t * 0.3, -t * 0.2)) + surf * 0.22));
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
      bool rock = vC.r < 0.25; float relief = 0.0, bed = 0.0;
      if (rock) {
        // Tilted lava beds of uneven hardness, cut by gullies. Stacks (vC.b) carry the same beds at a finer pitch.
        vec2 u = vUv * mix(1.0, 7.0, vC.b); float warp = wf(u * 0.05 + vC.g * 30.0) * 7.0, s = (u.y + warp + u.x * 0.05) / 2.9;
        bed = wh(vec2(floor(s), vC.g * 91.0));
        float ledge = smoothstep(0.0, 0.2, fract(s)) * smoothstep(1.0, 0.86, fract(s)), gully = abs(wf(vec2(u.x * 0.085 + warp * 0.05, u.y * 0.014 + 3.0)) - 0.5) * 3.0;
        float grit = wf(vec2(u.x * 0.45, u.y * 0.8) + warp);
        relief = ledge * (0.35 + bed) * 0.9 + min(gully, 1.0) * 1.7 + grit * 1.5;
        vec3 px = dFdx(vP), py = dFdy(vP), r1 = cross(py, N), r2 = cross(N, px); float det = dot(px, r1);
        N = normalize(abs(det) * N - sign(det) * (dFdx(relief) * r1 + dFdy(relief) * r2) * mix(1.0, 0.16, vC.b));
      }
      float lit = max(dot(N, sunDir), 0.0), rim = pow(1.0 - abs(dot(N, V)), 3.0) * max(dot(V, sunDir), 0.0);
      float n = wf(vP.xy * 0.35 + vP.z * 0.21), base = 0.014 + 0.022 * n;
      vec3 c = base * vec3(0.8, 0.95, 1.0) * (0.55 + 0.45 * N.y + 0.3) + (lit * 0.07 + rim * 0.35) * hazeWarm * (0.3 + n);
      if (vC.r > 0.75) {
        // Window grid: dark glassless openings, a few whole floors gone.
        vec2 w = vUv / vec2(2.6, 3.6), f = fract(w), i = floor(w);
        float open = step(0.24, f.x) * step(f.x, 0.76) * step(0.2, f.y) * step(f.y, 0.78) * step(abs(N.y), 0.4);
        c *= mix(1.0, 0.3 + 0.3 * wh(i + vC.g * 90.0), open);
        c *= 1.0 - 0.3 * step(0.9, f.y);
      } else if (rock) {
        c = base * vec3(0.85, 0.95, 1.0) * (0.45 + 0.75 * max(N.y, 0.0)) * mix(0.5, 1.7, bed) + (lit * 0.15 + rim * 0.3) * hazeWarm * (0.3 + n);
        c *= 0.25 + 0.34 * relief;
        // Breaking water climbs the foot of each stack.
        c = mix(c, vec3(0.3, 0.36, 0.36), vC.b * smoothstep(2.6, 0.3, vP.y - ${SEA_Y.toFixed(1)} - 1.4 * wn(vP.xz * 1.1 + t * 0.7)) * 0.8);
      }
      else c *= (0.6 + 0.7 * wf(vec2(vUv.x * 0.8, vUv.y * 0.12))) * (0.85 + 0.15 * step(0.12, fract(vUv.y * 0.9)));
      // Tide line and spray at the water.
      c = mix(c, vec3(0.2, 0.24, 0.24), smoothstep(3.0, 0.0, vP.y - ${SEA_Y.toFixed(1)}) * 0.35 * wn(vP.xz * 0.4 + t * 0.2));
      gl_FragColor = vec4(mix(c, hazeColor(V), hazeAmount(d, vP.y + 8.0 * wn(vP.xz * 0.012 + t * 0.02))), 1.0); ${OUT} }` });
  far.userData.cwPrepass = true;
  const parts = [], put = (geo, m, r, seed, fine = 0) => parts.push({ g: geo, m, f: (p, n, s, o) => { o[0] = r; o[1] = seed; o[2] = fine; } });

  /** A drowned building: stacked setbacks, a crown and a lean. */
  function tower(x, z, w, h, style) {
    const lean = rng.range(-0.05, 0.05) * (style === 3 ? 3 : 1), yaw = rng.range(-0.5, 0.5), seed = rng();
    const root = M(x, SEA_Y - 4, z, yaw, rng.range(-0.03, 0.03), lean), add = (geo, m, r = 1) => put(geo, root.clone().multiply(m), r, seed);
    let y = 0, k = w, n = rng.int(2, 4);
    for (let i = 0; i < n; i++) {
      const hh = (h * [0.55, 0.27, 0.14, 0.08][i]) + (i === 0 ? 4 : 0);
      add(chamferBox(k, hh, k * 0.85, 0.3), M(rng.range(-0.04, 0.04) * w, y + hh / 2, 0));
      add(chamferBox(k * 1.07, 0.9, k * 0.92, 0.25), M(0, y + hh, 0), 0.5);
      for (const s of [-1, 1]) add(chamferBox(0.8, hh, 0.8, 0.1), M(s * k * 0.5, y + hh / 2, k * 0.42), 0.5);
      y += hh; k *= rng.range(0.62, 0.8);
    }
    if (style === 0) add(lathe([[k * 0.62, 0], [k * 0.6, k * 0.3], [k * 0.42, k * 0.7], [k * 0.12, k * 0.92], [0.25, k], [0.12, k * 2.1], [0, k * 2.12]], 16), M(0, y, 0), 0.5);
    else if (style === 1) { add(lathe([[k * 0.5, 0], [k * 0.44, h * 0.1], [0.2, h * 0.34], [0, h * 0.35]], 8), M(0, y, 0), 0.5); }
    else for (let i = 0; i < 5; i++) add(chamferBox(k * rng.range(0.15, 0.35), rng.range(2, 9), k * 0.3, 0.2), M((i / 4 - 0.5) * k, y + 1, rng.range(-0.3, 0.3) * k, 0, 0, rng.range(-0.2, 0.2)), 0.5);
  }
  for (let i = 0; i < 46; i++) {
    const layer = i % 3, d = [115, 200, 330][layer] * rng.range(0.85, 1.3), a = ((i * 0.618034) % 1 - 0.5) * 2.1;
    // Keep a gap on the sun's bearing and in front of the lighthouse.
    if (Math.abs(a - 0.24) < 0.055 && layer < 2) continue;
    const x = Math.sin(a) * d, z = -24 - Math.cos(a) * d;
    tower(x, z, rng.range(9, 17) * (1 + layer * 0.25), rng.range(16, 44) * (1 + layer * 0.42), rng.int(0, 3));
  }
  // Sea stacks in the surf: undercut, ledged and broken at the crown.
  function stack(r, h, seed) {
    const prof = [], n = 13;
    for (let i = 0; i <= n; i++) {
      const t = i / n, waist = 1 - 0.3 * Math.exp(-(((t * h - 3.4) / 1.1) ** 2));
      prof.push([r * waist * (1 - 0.42 * t ** 2.2) * (i % 3 === 0 ? 1.13 : 0.94), -4 + t * (h + 4)]);
    }
    prof.push([0, h + 0.1]);
    const g = lathe(prof, 24), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), top = Math.max(0, y / h);
      const k = 1 + (fbm3(x * 0.4 + seed * 9, y * 0.22, z * 0.4, 3) - 0.5) * 1.1;
      p.setXYZ(i, x * k + top * top * (noise3(seed, 1, 1) - 0.5) * 2.4, y - top ** 3 * h * 0.26 * noise3(x * 0.6 + seed, 3, z * 0.6), z * k);
    }
    return crease(g, 0.6);
  }
  for (let i = 0; i < STACKS; i++) {
    const x = -36 + i * 7.1 + rng.range(-3, 3), z = -37 - rng.range(0, 26), h = rng.range(5, 14), r = rng.range(1.7, 3.3);
    put(stack(r, h, i + 1), M(x, SEA_Y, z, rng() * 6, rng.range(-0.06, 0.06), rng.range(-0.06, 0.06)), 0.1, rng(), 1);
    uniforms.stacks.value[i].set(x, z, r);
  }
  // Arched viaduct marching out to the city.
  for (let i = 0; i < 9; i++) {
    const t = i / 8, x = -30 - t * 95, z = -58 - t * 120, broken = i === 3 || i === 4;
    put(chamferBox(3.2, 20, 4.5, 0.3), M(x, SEA_Y + 4 - (broken ? 5 : 0), z, 0.9), 0.5, rng());
    if (!broken && i < 8) put(chamferBox(20.5, 2.2, 5, 0.3), M(x - 5.9, SEA_Y + 14.6, z - 7.5, 0.9), 0.5, rng());
  }

  // Caldera cliffs wrap the foundry on three sides: stepped lava benches cut back by gullies over a scree foot.
  for (const [r0, hgt, seed] of [[76, 36, 1], [108, 62, 5]]) {
    const p2 = [], u2 = [], ix = [], NA2 = 250, NY = 20, BENCH = 5;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NA2; i++) {
      const a = -Math.PI / 2 + 0.92 + (i / NA2) * (Math.PI * 2 - 1.84), t = j / NY, end = Math.min(1, Math.min(i, NA2 - i) / 16), cx = Math.cos(a), cz = Math.sin(a);
      const ridge = Math.abs(fbm3(cx * 6 + seed, seed, cz * 6, 3) - 0.5) * 2, raw = 0.6 + 0.5 * fbm3(cx * 2.1 + seed, seed, cz * 2.1, 2) - 0.24 * (1 - ridge) ** 4;
      // Flat-topped benches with a splintered edge.
      const hh = hgt * (raw * 0.35 + (Math.round(raw * 9) / 9) * 0.65 + 0.1 * noise3(cx * 21, seed, cz * 21) - 0.13 * Math.abs(noise3(cx * 34, seed, cz * 34) - 0.5)) * (0.25 + 0.75 * end);
      const s = t * BENCH + noise3(cx * 5, seed, cz * 5) * 0.8, step = Math.floor(s) + Math.min(1, Math.max(0, ((s % 1) - 0.62) / 0.38));
      const r = r0 + (step / BENCH) * hgt * 0.34 + (0.4 - ridge) * 11 * (1 - 0.4 * t) + (fbm3(cx * 15, t * 4 + seed, cz * 15, 3) - 0.5) * 5 - Math.max(0, 0.16 - t) * 46;
      p2.push(cx * r, SEA_Y - 2 + hh * t, cz * r); u2.push(a * r0, hh * t);
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NA2; i++) { const a = j * (NA2 + 1) + i, b = a + NA2 + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
    const c = new THREE.BufferGeometry();
    c.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); c.setIndex(ix); c.computeVertexNormals();
    c.setAttribute('uv', new THREE.Float32BufferAttribute(u2, 2));
    put(c, M(), 0.1, seed);
  }
  // Foundry chimneys and gas holders outside the walls.
  for (const [x, z, r, h] of [[-44, -14, 1.9, 34], [-49, -4, 1.5, 27], [-42, 16, 2.2, 38], [45, -8, 2, 36], [51, 4, 1.5, 28], [43, 20, 1.8, 31], [-12, 42, 2, 35], [15, 45, 2.4, 40]]) {
    put(lathe([[r * 1.7, -6], [r * 1.6, 3], [r * 1.25, 4], [r, h * 0.7], [r * 0.92, h - 2.4], [r * 1.25, h - 1.6], [r * 1.3, h - 0.4], [r, h], [r * 0.7, h]], 20), M(x, 0, z), 0.5, rng());
    for (let i = 1; i < 6; i++) put(lathe([[r * 1.22 - i * 0.05 * r, -0.2], [r * 1.27 - i * 0.045 * r, 0], [r * 1.2 - i * 0.05 * r, 0.2]], 20), M(x, 4 + (h - 8) * (i / 5), z), 0.5, 0.3);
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
