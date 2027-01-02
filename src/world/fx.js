/** Everything in the arena that moves: falling and pooled water, steam, kiln fire, hanging loads and local lights. */
import * as THREE from 'three';
import { drum, merge, noise3 } from './geo.js';
import { M } from './kit.js';
import { OCHRE, v3 } from './fittings.js';
import { BED, BRIDGE, CHANNEL, WATER } from './layout.js';

export const NOISE = /* glsl */`
float wh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wn(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }
float wf(vec2 p) { return wn(p) * 0.5 + wn(p * 2.03 + 7.1) * 0.27 + wn(p * 4.1 + 3.7) * 0.15 + wn(p * 8.3) * 0.08; }
`;
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>';

export function createFx(ctx, group, kit, f, props, out) {
  const time = { value: 0 }, swing = [], lights = [], emitters = [];

  const shader = (vertexShader, fragmentShader, o = {}) => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms: { t: time, ...(o.uniforms || {}) }, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o.set,
  });

  // ---------------------------------------------------------------- sluices

  // The main curtains are drawn by src/vfx/gates.js. Mist hangs above their foot.
  for (const s of out.falls) emitters.push({ kind: 'spray', pos: s.pos.clone().addScaledVector(s.in, 0.6).add(v3(0, 0.15, 0)), dir: s.in.clone(), radius: s.w * 0.45, rate: 1 });
  // Waves breaking on the footings of the collapsed north wall.
  emitters.push({ kind: 'breaker', pos: v3(2, -2.6, -25.2), dir: v3(0, 0, 1), radius: 4, rate: 1 });
  emitters.push({ kind: 'breaker', pos: v3(-9.5, -2.6, -25.4), dir: v3(0, 0, 1), radius: 3, rate: 1 });

  // West gate. A parcel accelerates from the lip, frays into strands and
  // falls through the spray. Its wake feeds the same drain as its neighbours.
  const w = out.falls.find((s) => s.pos.y === 0), wash = new THREE.BufferGeometry();
  const jets = [[-1.48, 0.79, 0.11], [-1.18, 1.05, 0.28], [-0.84, 0.9, 0.075], [-0.36, 0.76, 0.16],
    [0.47, 0.86, 0.11], [0.91, 1.21, 0.38], [1.41, 0.81, 0.19]].map((p) => v3(...p));
  const pos = [], uv = [], flow = [], idx = [];
  const strip = (jet, seed, rows, cols = 1) => {
    const start = pos.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const u = j / rows, side = i * 2 / cols - 1;
      if (!jet) pos.push(side * 3.3, 0.025, u * 4.6 - 0.4);
      else if (seed) pos.push(jet.x, 0.047, jet.y);
      else pos.push(jet.x, (w.h - 0.6) * (1 - u * u) + 0.035, 0.015 + (jet.y - 0.015) * u);
      uv.push(side, u); flow.push(jet?.z ?? 0, seed);
      if (j && i) {
        const a = start + (j - 1) * (cols + 1) + i - 1, b = a + cols + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  };
  strip(null, 0, 18, 29);
  jets.forEach((jet, i) => {
    strip(jet, 0, 14, 4);
    for (let k = 0; k < 18 + jet.z * 82; k++) {
      const seed = 1 + k + 53 * i;
      strip(jet, seed, 1); strip(jet, -seed, 1);
    }
  });
  wash.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wash.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  wash.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2));
  wash.setIndex(idx);
  const washMesh = new THREE.Mesh(wash, shader(/* glsl */`
    uniform float t; attribute vec2 flow; varying vec2 vUv, vQ, vFlow; varying vec3 vP;
    ${NOISE}
    void main() {
      vec3 p = position;
      vFlow = flow; vUv = uv; vQ = p.xz;
      vec2 stretch = vec2(0.0);
      if (flow.y != 0.0) {
        float seed = abs(flow.y), speed = 1.45 + fract(seed * 0.754) * 2.6;
        float age = fract(t * speed + seed * 0.419);
        vec2 spread = vec2(sin(seed * 7.3), cos(seed * 8.1));
        float size = 0.005 + 0.016 * pow(fract(seed * 0.377), 2.0);
        if (flow.y < 0.0) {
          // Drops peel off the sides of the fall with its outward velocity.
          float fall = 0.54 + 0.46 * age;
          p.y += 2.6 * (1.0 - fall * fall);
          p.xz = vec2(p.x, p.z * fall) + spread * vec2(flow.x + 0.13 * age, 0.14 * age);
          vFlow.x = smoothstep(0.04, 0.68, age);
          stretch = vec2(size, size + 0.026 * age);
        } else {
          float reach = age * (0.4 + 0.49 * fract(seed * 0.12));
          p.y += (4.9 / (speed * speed)) * age * (1.0 - age);
          p.xz += spread * vec2(flow.x, 0.15) + (spread * vec2(0.82, 0.76) + vec2(0.0, 0.61)) * reach;
          vFlow.x = 1.0 - age * age;
          stretch = vec2(size, size * (1.0 + 0.81 * abs(2.0 * age - 1.0)));
        }
      } else if (flow.x > 0.0) {
        float u = uv.y, phase = 7.7 * (t - u * 0.73) + p.x * 9.0;
        float swell = sin(phase) * 0.15 + cos(phase * 2.37) * 0.085;
        p.x += flow.x * (uv.x * (1.0 + 0.45 * u * u + swell) + 1.8 * swell * u);
        p.z += flow.x * (0.22 * cos(phase + uv.x * 3.0) - 0.23 * uv.x * uv.x) * u;
      } else {
        // Turbulence lifts the froth unevenly off the paving.
        float boil = wn(p.xz * 4.0 - vec2(1.8, 3.8) * t);
        float raised = (1.0 - smoothstep(0.05, 0.92, abs(p.z - 1.12))) * (1.0 - smoothstep(1.5, 2.2, abs(p.x)));
        p.y += raised * (0.01 + 0.17 * boil * boil);
      }
      vec4 world = modelMatrix * vec4(p, 1.0);
      vP = world.xyz;
      vec4 eye = viewMatrix * world;
      eye.xy += vec2(uv.x, uv.y * 2.0 - 1.0) * stretch;
      gl_Position = projectionMatrix * eye;
    }`, /* glsl */`
#include <cw_scene>
    uniform float t; uniform vec3 jets[${jets.length}]; varying vec2 vUv, vQ, vFlow; varying vec3 vP; ${NOISE}
    void main() {
      vec3 foam = vec3(0.26, 0.35, 0.36), c = foam;
      float a;
      if (vFlow.y != 0.0) {
        vec2 r = vec2(vUv.x, vUv.y * 2.0 - 1.0);
        c *= 0.6 + 0.75 * smoothstep(0.0, 0.72, r.y - r.x);
        a = vFlow.x * (1.0 - smoothstep(0.16, 0.95, dot(r, r)));
      } else if (vFlow.x > 0.0) {
        float tau = t - vUv.y * 0.73, u = vUv.y, x = vUv.x * vFlow.x + vQ.x;
        float n = wf(vec2(x * 9.0, tau * 5.0));
        float strand = wn(vec2(x * 43.0 + n * 2.8, tau * 14.0));
        float mist = wn(vec2(x * 81.0 + strand * 0.8, tau * 60.0));
        float torn = smoothstep(0.33, 1.0, u) * (0.5 + 0.69 * abs(vUv.x));
        float f = 0.54 * n + 0.46 * strand + torn * (mist - 0.76) - 0.32 * vUv.x * vUv.x;
        float light = smoothstep(0.28, 0.69, f + 0.31 * torn) * (0.42 + 0.75 * mist);
        c = mix(vec3(0.018, 0.047, 0.058), foam, light);
        c += vec3(0.25, 0.31, 0.31) * smoothstep(0.73, 0.92, strand + 0.2 * (n - 0.5));
        a = smoothstep(0.14, 0.57, f) * 0.71 * (1.0 - smoothstep(0.68, 1.0, abs(vUv.x)));
      } else {
        vec2 q = vQ;
        // Draw the froth inwards as it runs down the trench. Each wake
        // widens and shears, then joins the streams spilling onto the grate.
        float advect = q.y - t * 1.1, narrow = smoothstep(1.0, 3.65, q.y);
        float n = wf(vec2(q.x * (4.2 + 6.0 * narrow), advect * 2.6));
        float lace = wf(vec2(q.x * 14.7, advect * 8.3) + 2.2 * n);
        float hit = 0.0, wake = 0.0;
        for (int i = 0; i < ${jets.length}; i++) {
          vec3 jet = jets[i];
          float dx = q.x - jet.x * (1.0 - narrow * 0.87) + (n - 0.5) * 0.39;
          float dz = q.y - jet.y + (lace - 0.5) * 0.26;
          float r = jet.z + 0.12, d = length(vec2(dx, dz * 0.84));
          hit += 1.0 - smoothstep(0.04, r + 0.19, d);
          wake += (1.0 - smoothstep(0.0, r + 0.27, abs(dx))) * smoothstep(-0.36, 0.31, dz) * (1.0 - smoothstep(0.0, 2.94, dz));
        }
        float boil = smoothstep(0.1, 1.1, hit + 0.16 * wake + 0.91 * (lace - 0.5));
        float froth = smoothstep(0.53, 0.72, n * 0.57 + lace * 0.54 + 0.11 * wake);
        float film = smoothstep(0.09, 1.14, wake + 0.4 * hit) * (1.0 - narrow * 0.69);
        float ridge = 1.0 - smoothstep(0.01, 0.17, abs(lace - 0.5));
        c = mix(vec3(0.019, 0.042, 0.046), foam, min(1.0, boil * (0.6 + 0.56 * n) + 0.54 * froth));
        c *= 0.43 + 0.7 * ridge + 0.13 * n;
        a = 0.63 * boil + film * (0.09 + 0.49 * froth);
      }
      gl_FragColor = vec4(cwApplyFog(c, vP, 1.0, 0.0), clamp(a, 0.0, 0.83)); ${OUT} }`, {
    uniforms: { jets: { value: jets } }, set: { forceSinglePass: true },
  }));
  washMesh.position.copy(w.pos);
  washMesh.rotation.y = w.yaw;
  washMesh.renderOrder = 2;
  group.add(washMesh);

  // ---------------------------------------------------------------- channel water

  const pools = [], flats = [];
  for (const [z0, z1] of [[CHANNEL.z0 - 2.5, BRIDGE.z0], [BRIDGE.z1, 13.8]]) {
    const g = new THREE.PlaneGeometry(CHANNEL.x1 - CHANNEL.x0, z1 - z0, 32, Math.round((z1 - z0) * 4));
    g.rotateX(-Math.PI / 2); g.translate((CHANNEL.x0 + CHANNEL.x1) / 2, WATER, (z0 + z1) / 2);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    const uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
    pools.push(g);
    flats.push(new THREE.PlaneGeometry(CHANNEL.x1 - CHANNEL.x0, z1 - z0).rotateX(-Math.PI / 2).translate((CHANNEL.x0 + CHANNEL.x1) / 2, WATER, (z0 + z1) / 2));
  }
  const water = new THREE.Mesh(merge(pools), ctx.systems.materials.get('water'));
  water.receiveShadow = true; water.name = 'channel';
  group.add(water);

  // Skin of the water: a mirror march through the depth buffer, and foam wherever something breaks the surface.
  const skin = new THREE.Mesh(merge(flats), shader(/* glsl */`
    varying vec3 vP, vV;
    void main() { vP = position + vec3(0, 0.012, 0); vec4 v = modelViewMatrix * vec4(vP, 1.0); vV = v.xyz; gl_Position = projectionMatrix * v; }`, /* glsl */`
#include <cw_scene>
    uniform float t; varying vec3 vP, vV; ${NOISE}
    vec4 mirror(vec3 P, vec3 R) {
      float s = 0.07 - P.z * 0.008, d = s * (0.3 + cwBlue(gl_FragCoord.xy, 0.0)), last = 0.0;
      for (int i = 0; i < 24; i++) {
        vec3 q = P + R * d;
        if (q.z > -0.1) break;
        vec4 c = cwProj * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
        float gap = -q.z - textureLod(cwScreen, uv, 0.0).b;
        if (gap > 0.0 && gap < 0.3 + (d - last) * 1.6) {
          float lo = last, hi = d;
          for (int k = 0; k < 4; k++) {
            float m = 0.5 * (lo + hi); vec3 w = P + R * m; vec4 e = cwProj * vec4(w, 1.0);
            if (-w.z - textureLod(cwScreen, e.xy / e.w * 0.5 + 0.5, 0.0).b > 0.0) hi = m; else lo = m;
          }
          vec4 e = cwPrevVP * (cwInvView * vec4(P + R * hi, 1.0)); vec2 p = e.xy / e.w * 0.5 + 0.5;
          vec2 rim = smoothstep(vec2(0.0), vec2(0.08), p) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - p);
          return vec4(min(textureLod(cwPrev, p, 0.6 + hi * 0.12).rgb, vec3(8.0)), rim.x * rim.y);
        }
        last = d; s *= 1.2; d += s;
      }
      return vec4(0.0);
    }
    void main() {
      vec2 p = vP.xz; float fall = exp(-max(0.0, p.y + 23.6) * 0.42);
      vec2 w = p * 1.7 + vec2(t * 0.12, -t * 0.3); float e = 0.08, h = wf(w);
      vec3 N = normalize(vec3((h - wf(w + vec2(e, 0.0))) * 0.55, 1.0, (h - wf(w + vec2(0.0, e))) * 0.55));
      vec3 eye = normalize(vV), n = mat3(viewMatrix) * N;
      vec4 m = vec4(0.0); float touch = 0.0;
      if (cwOn > 0.5) {
        if (cwSsr > 0.5) m = mirror(vV, reflect(eye, n));
        // Where the ray through this point meets the ground or whatever stands in the water.
        vec3 bed = cameraPosition + (vP - cameraPosition) * (cwSceneDepth(gl_FragCoord.xy) / -vV.z);
        // The reach wanders along the edge, so a square-cut shape does not get a square outline of foam.
        touch = 1.0 - clamp(max(length(bed.xz - p) / (0.12 + 0.42 * wn(p * 2.3 + t * 0.15)), (vP.y - bed.y) / 0.2), 0.0, 1.0);
      }
      float mirrorA = m.a * (0.16 + 0.74 * pow(1.0 - clamp(dot(-eye, n), 0.0, 1.0), 3.0));
      vec2 q = p + vec2(sin(p.y * 0.7 + t * 0.3) * 0.3, -t * (0.22 + fall * 0.9));
      float patches = wf(q * 0.8 + 9.0), lace = max(0.0, 1.0 - abs(wf(q * 5.0 + patches * 3.0) * 2.0 - 1.0) * 5.0), swell = 0.5 + 0.5 * sin(t * 1.3 + patches * 9.0);
      float foam = smoothstep(0.5, 0.72, lace) * smoothstep(0.56, 0.8, patches + fall * 0.5) * 0.16 + fall * smoothstep(0.42, 0.60, lace) * (0.25 + 0.75 * smoothstep(0.40, 0.66, patches)) * 0.55;
      // A bright broken line at the contact, trailing off in lace.
      foam += smoothstep(0.7 + 0.12 * swell, 1.0, touch * (0.55 + 0.6 * patches) + (lace - 0.5) * 0.9) * 0.34 + smoothstep(0.05, 0.9, touch) * smoothstep(0.48, 0.72, lace) * smoothstep(0.34, 0.62, patches) * 0.4;
      foam = clamp(foam, 0.0, 0.85) * (1.0 - 0.7 * smoothstep(16.0, 42.0, -vV.z));
      float a = foam + (1.0 - foam) * mirrorA;
      vec3 c = cwApplyFog(vec3(0.1, 0.13, 0.13), vP, 1.0, 0.0) * foam + m.rgb * (1.0 - foam) * mirrorA;
      gl_FragColor = vec4(c / max(a, 1e-3), a); ${OUT} }`));
  skin.renderOrder = 2; skin.name = 'water skin';
  group.add(skin);

  // ---------------------------------------------------------------- kiln chambers

  /** Inside of a firing chamber: vaulted brick walls, end wall and a banked bed. Local -Z runs away from the arena. */
  function chamber(k) {
    const R = k.w / 2 + 0.45, spring = k.h - k.w / 2, line = [[-R, 0], [-R, spring]], pos = [], uv = [], idx = [];
    for (let i = 1; i <= 18; i++) { const a = Math.PI - (i / 18) * Math.PI; line.push([Math.cos(a) * R, spring + Math.sin(a) * R]); }
    line.push([R, 0]);
    let u = 0;
    line.forEach(([x, y], i) => {
      if (i) u += Math.hypot(x - line[i - 1][0], y - line[i - 1][1]);
      // u runs along a brick course, v counts the courses up the wall.
      for (const z of [0, -k.depth]) { pos.push(x, y, z); uv.push(-z, u); }
      if (i) { const a = i * 2; idx.push(a - 2, a - 1, a, a, a - 1, a + 1); }
    });
    const c = pos.length / 3;
    pos.push(0, 0, -k.depth); uv.push(0, 0);
    line.forEach(([x, y]) => { pos.push(x, y, -k.depth); uv.push(x, y); });
    for (let i = 1; i < line.length; i++) idx.push(c, c + i + 1, c + i);
    // The bed carries u above 40 to pick its own pattern.
    const b = pos.length / 3, nx = 14, nz = 10;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = (i / nx * 2 - 1) * R, z = -(j / nz) * k.depth;
      pos.push(x, j ? 0.16 + (j / nz) * 0.4 + 0.2 * noise3(x * 2 + k.pos.x, 1, z * 2) : -0.4, z); uv.push(50 + x, -z);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = b + j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return { g, m: M(k.pos.x, 0, k.pos.z, k.yaw) };
  }
  const brick = shader(/* glsl */`
    varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, /* glsl */`
    uniform float t; varying vec2 vUv; varying vec3 vP; ${NOISE}
    void main() {
      float heat, soot = wf(vP.xz * 0.9 + vP.y * 0.7), lick = wf(vec2((vP.x + vP.z) * 1.4, vP.y * 1.1 - t * 1.7));
      float px = max(0.004, 1.5 * (fwidth(vUv.x) + fwidth(vUv.y)));   // a joint softens with distance and never flickers
      if (vUv.x > 40.0) {
        float n = wf(vUv * 3.4), seam = 1.0 - smoothstep(0.0, 0.13, abs(n - 0.48));
        heat = 0.34 + seam * 0.75 + 0.22 * wf(vUv * 1.3 + vec2(t * 0.25, -t * 0.4));
      } else {
        // Fire brick, 23 by 7.5 cm: mortar set back, arrises chipped, hottest at the bed and black with soot up in the vault.
        float v = vUv.y / 0.082, row = floor(v), along = vUv.x / 0.24 + 0.5 * mod(row, 2.0) + 0.12 * (wh(vec2(row, 3.0)) - 0.5);
        vec2 id = vec2(floor(along), row), f = vec2(fract(along), fract(v)), m = min(f, 1.0 - f) * vec2(0.24, 0.082); // metres from a joint
        float chip = 0.014 * smoothstep(0.52, 0.8, wf(vUv * 21.0)), d = min(m.x, m.y) - chip;
        float face = smoothstep(0.003, 0.003 + px, d), lip = face * (1.0 - smoothstep(0.006, 0.02, d));
        float pit = wf(vUv * 48.0), rise = exp(-vP.y * 0.85), sooty = smoothstep(0.35, 0.75, soot + 0.16 * (vP.y - 1.0));
        heat = (0.3 + 0.85 * rise) * (0.78 + 0.34 * lick) * (0.92 + 0.16 * wh(id)) * (0.86 + 0.28 * pit);
        heat *= mix(0.5, 1.0, face) * (1.0 + 0.18 * lip) * (1.0 - 0.6 * sooty);
      }
      heat = max(heat, 0.05);
      vec3 c = vec3(1.0, 0.2, 0.028) * pow(heat, 2.3) * 1.35 + vec3(0.9, 0.62, 0.22) * pow(max(heat - 0.6, 0.0), 2.0) * 2.4;
      gl_FragColor = vec4(c, 1.0); ${OUT} }`, { set: { transparent: false, depthWrite: true } });
  // Opaque to the haze pass, which would otherwise wash it out as open sky.
  brick.userData.cwPrepass = true;
  group.add(new THREE.Mesh(merge(out.fires.map(chamber)), brick));
  // The flames in the chamber belong to src/vfx/gates.js; embers drift out through the grate.
  for (const k of out.fires) emitters.push({ kind: 'ember', pos: k.light.clone(), dir: k.in.clone().add(v3(0, 0.8, 0)).normalize(), radius: 1.2, rate: 1 });

  // ---------------------------------------------------------------- steam

  // Camera-facing puffs animated in the vertex shader: one draw call for the arena. A seventh value marks the foot of a
  // sluice, where the spray already does the work of a steam source; its mist stays low, so the culvert behind it shows.
  const vents = [
    [0, 5.4, 0, 1.5, 7, 1], [-31.1, 3.9, 4.2, 0.35, 5, 0.6], [31, 1.6, 14.4, 0.35, 4, 0.6], [-7.4, 3.3, 22.7, 0.4, 4, 0.5], [18.6, 1.7, 23.2, 0.35, 4, 0.6],
    [-20.6, 0, -10.6, 0.7, 4, 0.55], [4.5, 0, -10.6, 0.7, 4, 0.5], [-5.5, 2.6, 19.6, 0.4, 4, 0.5], [9.8, 0.9, -1, 0.7, 4, 0.5], [24, BED + 0.5, -22.6, 1.8, 2.4, 0.8, 1],
    [-31, 0.3, -10.6, 1.4, 2.4, 0.7, 1], [22.8, 2.6, 20.6, 0.4, 4, 0.5],
  ];
  const PUFFS = 9, puff = new THREE.InstancedBufferGeometry(), count = vents.length * PUFFS;
  puff.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  puff.setIndex([0, 1, 2, 0, 2, 3]);
  const org = new Float32Array(count * 4), par = new Float32Array(count * 3);
  vents.forEach(([x, y, z, r, rise, a, foot], i) => {
    for (let j = 0; j < PUFFS; j++) { org.set([x, y, z, r], (i * PUFFS + j) * 4); par.set([rise, foot ? -a : a, j / PUFFS + i * 0.37], (i * PUFFS + j) * 3); }   // below zero: low mist
    if (!foot) emitters.push({ kind: 'steam', pos: v3(x, y, z), dir: v3(0, 1, 0), radius: r, rate: a });
  });
  puff.setAttribute('org', new THREE.InstancedBufferAttribute(org, 4));
  puff.setAttribute('par', new THREE.InstancedBufferAttribute(par, 3));
  puff.instanceCount = count;
  const steam = new THREE.Mesh(puff, shader(/* glsl */`
    attribute vec4 org; attribute vec3 par; uniform float t; varying vec2 vQ; varying float vA; varying float vS; varying vec3 vP; varying float vD; varying float vThin;
    void main() {
      float life = fract(t * 0.11 + par.z), s = par.z * 37.0;
      vec3 c = org.xyz + vec3(sin(s) * org.w * 0.5, life * par.x, cos(s * 1.7) * org.w * 0.5);
      c.x += life * life * 1.6 + sin(t * 0.5 + s) * 0.25 * life; c.z += life * life * 0.9;
      float size = org.w * (0.55 + life * 2.1);
      vec4 v = viewMatrix * vec4(c, 1.0);
      float r = s + t * 0.12 * (fract(s) > 0.5 ? 1.0 : -1.0); mat2 R = mat2(cos(r), sin(r), -sin(r), cos(r));
      // Fade close to the lens so nobody walks into a flat card.
      vA = smoothstep(0.0, 0.18, life) * pow(1.0 - life, 1.4) * abs(par.y) * smoothstep(0.8, 3.5, -v.z);
      vec2 q = R * position.xy * size; vThin = par.y < 0.0 ? c.y - org.y + q.y : 0.0;
      v.xy += q; vQ = position.xy; vS = s; vP = c; vD = -v.z;
      gl_Position = projectionMatrix * v;
    }`, /* glsl */`

#include <cw_scene>
    uniform float t; varying vec2 vQ; varying float vA; varying float vS; varying vec3 vP; varying float vD; varying float vThin; ${NOISE}
    void main() {
      float r = length(vQ), n = wf(vQ * 1.6 + vS + vec2(0.0, -t * 0.25));
      float a = smoothstep(1.0, 0.1, r + (n - 0.5) * 0.9) * (0.4 + n * 0.8) * vA * 0.3 * cwSoft(vD, 0.5) * mix(1.0, 0.25, smoothstep(0.15, 0.75, vThin));
      if (a < 0.003) discard;
      gl_FragColor = vec4(cwApplyFog(mix(vec3(0.12, 0.155, 0.165), vec3(0.34, 0.33, 0.31), n), vP, 1.0, 0.0), a); ${OUT} }`));
  steam.frustumCulled = false; steam.renderOrder = 5;
  group.add(steam);

  // ---------------------------------------------------------------- hanging loads

  for (const h of out.hangs) {
    const g = kit.moving(h.pivot, () => {
      const L = -h.len;
      f.box('blackIron', 0.3, 0.16, 0.24, 0, 0.02, 0, { c: 0.02, grime: 0 });
      if (h.kind === 'chain') { f.chainParts(v3(), v3(0, L, 0), 1.15); f.hook(v3(0, L - 0.4, 0), 0.8); return; }
      if (h.kind === 'hook') {
        for (const x of [-0.12, 0.12]) f.chainParts(v3(x, 0, 0), v3(x, L, 0), 1);
        f.box('paintedSteel', 0.46, 0.5, 0.2, 0, L - 0.2, 0, { tint: OCHRE, c: 0.03, grime: 0 });
        kit.add('blackIron', drum(0.17, 0.24, 18), M(0, L - 0.2, 0, 0, Math.PI / 2), { grime: 0 });
        f.hook(v3(0, L - 0.85, 0), 1.15);
        return;
      }
      // Bail and ladle on a pair of chain falls.
      const w = h.r + 0.18, top = L + 0.7;
      for (const x of [-0.16, 0.16]) f.chainParts(v3(x, 0, 0), v3(x, top, 0), 1.2);
      f.box('blackIron', w * 2 + 0.3, 0.26, 0.2, 0, top - 0.1, 0, { c: 0.03, grime: 0 });
      const yT = L - h.h * 0.38;
      for (const s of [-1, 1]) { f.box('blackIron', 0.09, top - yT + 0.2, 0.17, s * w, (top + yT) / 2, 0, { c: 0.02, grime: 0 }); kit.add('blackIron', drum(0.17, 0.12, 16), M(s * w, yT, 0, 0, 0, Math.PI / 2), { grime: 0 }); }
      kit.in(M(0, L - h.h, 0), () => props.ladle(h.r, h.h, !!h.hot));
    });
    swing.push({ g, a: h.sway, w: Math.sqrt(9.8 / (h.len + 1)), p: swing.length * 1.7 });
  }

  // ---------------------------------------------------------------- lights

  const add = (pos, color, power, dist, flicker) => {
    const l = new THREE.PointLight(color, power, dist, 2);
    l.position.copy(pos);
    group.add(l);
    lights.push({ l, power, flicker, p: lights.length * 3.1 });
  };
  for (const k of out.fires) add(k.light.clone().addScaledVector(k.in, 1.9), 0xff7a2c, 80, 17, 0.3);
  add(v3(1.15, 2.3, 4.25), 0xff6a20, 90, 15, 0.16);
  add(v3(-0.4, 6.4, 0.6), 0xff8238, 60, 16, 0.12);
  // Lamps that light a route; the other bulbs only glow.
  for (const p of out.lamps) add(p.pos, 0xffb068, p.power, p.range, 0.03);

  return {
    lights: lights.map((o) => o.l), emitters, water,
    update() {
      const t = ctx.time.t;
      time.value = t;
      for (const s of swing) {
        s.g.rotation.z = Math.sin(t * s.w + s.p) * s.a + Math.sin(t * 0.37 + s.p) * s.a * 0.5;
        s.g.rotation.x = Math.sin(t * s.w * 0.93 + s.p * 2.1) * s.a * 0.6;
      }
      for (const o of lights) {
        const n = Math.sin(t * 9.1 + o.p) * 0.4 + Math.sin(t * 14.7 + o.p * 2.3) * 0.35 + Math.sin(t * 23.3 + o.p) * 0.25;
        o.l.intensity = o.power * (1 + n * o.flicker);
      }
    },
  };
}
