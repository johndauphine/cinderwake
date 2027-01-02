/** Everything in the arena that moves: falling and pooled water, steam, kiln fire, hanging loads and local lights. */
import * as THREE from 'three';
import { sluiceSheet, splashFan } from './sluice.js';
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
  const jets = [[-1.44, 0.79, 0.11], [-1.13, 1.05, 0.3], [-0.79, 0.9, 0.11], [-0.37, 0.76, 0.19],
    [0.06, 1.14, 0.14], [0.46, 0.86, 0.16], [0.92, 1.21, 0.33], [1.37, 0.81, 0.18]].map((p) => v3(...p));
  // Time at the lip is conserved along each trajectory. A surge first
  // fills a gap, then travels down the sheet and drives a new splash.
  const flight = Math.sqrt(2 * (w.h - 0.6) / 9.81);
  const surge = /* glsl */`
    vec3 atLip(vec3 jet, float born) {
      float phase = born * 5.17 + jet.x * 8.2;
      float head = 0.56 + 0.28 * sin(phase) + 0.21 * cos(4.15 * jet.x - 6.8 * born) + 0.11 * sin(phase * 2.8);
      float drift = 0.125 * sin(3.2 * born - 5.41 * jet.x) + 0.041 * cos(phase * 1.91);
      float mass = smoothstep(0.04, 0.98, head + jet.z * 0.57 - 0.1);
      return vec3(jet.x + drift * (1.0 - 0.35 * abs(jet.x)), jet.y * (0.78 + mass * 0.34), jet.z * (0.22 + 1.14 * mass));
    }
    const float flight = ${flight};
  `;
  const pos = [], uv = [], flow = [], idx = [];
  // Draw from the rear of the fall forwards. The rear sheet has flow.x
  // set to -1. Raised fans have flow.x = -2 and carry their jet index in flow.y.
  function surface(mesh, kind, origin = 0) {
    const base = pos.length / 3;
    pos.push(...mesh.attributes.position.array);
    uv.push(...mesh.attributes.uv.array);
    for (let i = 0; i < mesh.attributes.position.count; i++) flow.push(kind, origin);
    for (const i of mesh.index.array) idx.push(base + i);
  }
  const strip = (jet, seed, rows, cols = 1) => {
    const start = pos.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const u = j / rows, side = i * 2 / cols - 1;
      if (!jet) pos.push(side * 3.3, 0.019, u * 6.2 - 0.4);
      else if (seed) pos.push(jet.x, 0.047, jet.y);
      else pos.push(jet.x, (w.h - 0.6) * (1 - u * u) + 0.035, jet.y);
      uv.push(side, u); flow.push(jet?.z ?? 0, seed);
      if (j && i) {
        const a = start + (j - 1) * (cols + 1) + i - 1, b = a + cols + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  };
  const fan = splashFan();
  surface(sluiceSheet(), -1);
  strip(null, 0, 18, 29);
  jets.forEach((jet, i) => {
    strip(jet, 0, 18, 4);
    surface(fan, -2, i);
    for (let k = 0; k < 34 + jet.z * 82; k++) {
      const seed = 1 + k + 67 * i;
      strip(jet, seed, 1); strip(jet, -seed, 1);
      if (k < 12) strip(jet, 600 + seed, 1);
    }
  });
  wash.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wash.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  wash.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2));
  wash.setIndex(idx);
  const washMesh = new THREE.Mesh(wash, shader(/* glsl */`
    uniform float t; uniform vec3 jets[${jets.length}]; attribute vec2 flow; varying vec2 vUv, vQ, vFlow; varying vec3 vP;
    ${NOISE} ${surge}
    void main() {
      vec3 p = position;
      vFlow = flow; vUv = uv; vQ = p.xz;
      vec2 stretch = vec2(0.0);
      if (flow.x < -1.5) {
        vec3 source = jets[int(flow.y)];
        vec3 hit = atLip(source, t - flight - uv.y * 0.19);
        float surge = hit.z / source.z;
        float burst = 0.6 + 0.31 * sin(21.5 * t - 5.1 * source.x - uv.y * 4.0 + uv.x);
        float reach = 0.29 + surge * (0.25 + 0.44 * burst);
        p.xz = hit.xy + p.xz * reach;
        p.y = 0.016 + p.y * surge * (0.31 + 0.42 * burst);
        vQ = vec2(surge, burst);
      } else if (flow.x < 0.0) {
        float u = uv.y, born = t - u * flight;
        float crest = sin(born * 6.2 - 4.7 * p.x) + 0.46 * cos(born * 11.2 + 9.3 * p.x);
        float fold = sin(15.3 * born + 19.5 * p.x + 1.6 * crest);
        p.z += u * (0.17 * crest + 0.051 * fold);
        p.x += u * (0.09 * sin(born * 6.2 + p.x * 3.4) + 0.027 * fold);
        vQ = vec2(crest, fold);
      } else if (flow.y != 0.0) {
        float seed = abs(flow.y), speed = 1.45 + fract(seed * 0.754) * 2.6;
        float age = fract(t * speed + seed * 0.419);
        vec2 spread = vec2(sin(seed * 7.3), cos(seed * 8.1));
        float size = 0.004 + 0.017 * pow(fract(seed * 0.377), 2.0);
        if (flow.y > 600.0) {
          // A diffuse packet of spray leaves the crown and fans out.
          // Its birth time and strength come from the impacting parcel.
          vec3 hit = atLip(vec3(p.xz, flow.x), t - flight - age / speed);
          float radius = 0.081 + 0.16 * age;
          p.xz = hit.xy + vec2(0.0, 0.17) + (age + 0.15) * vec2(0.56, 0.46) * spread;
          p.y += (0.74 + 1.14 * hit.z) * age * (1.0 - age);
          vFlow.x = smoothstep(0.0, 0.16, age) * (1.0 - age) * smoothstep(0.024, 0.28, hit.z);
          stretch = vec2(radius, 1.21 * radius);
        } else if (flow.y < 0.0) {
          // Drops peel off the sides of the fall with its outward velocity.
          float fall = 0.46 + 0.54 * age;
          vec3 jet = atLip(vec3(p.xz, flow.x), t - fall * flight);
          p.y += 2.6 * (1.0 - fall * fall);
          p.xz = vec2(jet.x, jet.y * fall) + spread * vec2(jet.z + 0.13 * age, 0.14 * age);
          vFlow.x = smoothstep(0.04, 0.68, age) * smoothstep(0.02, 0.14, jet.z);
          stretch = vec2(size, size + 0.026 * age);
        } else {
          vec3 jet = atLip(vec3(p.xz, flow.x), t - flight - age / speed);
          float reach = age * (0.51 + 0.73 * fract(seed * 0.12));
          p.y += (4.9 / (speed * speed)) * age * (1.0 - age);
          p.xz = jet.xy + spread * vec2(jet.z, 0.15) + (spread * vec2(0.82, 0.76) + vec2(0.0, 0.61)) * reach;
          vFlow.x = (1.0 - age * age) * smoothstep(0.01, 0.16, jet.z);
          stretch = vec2(size, size * (1.0 + 0.81 * abs(2.0 * age - 1.0)));
        }
      } else if (flow.x > 0.0) {
        float u = uv.y, born = t - u * flight;
        vec3 jet = atLip(vec3(p.xz, flow.x), born);
        float swirl = sin(14.0 * born + p.x * 16.0 + uv.x * 1.6);
        p.x = jet.x + jet.z * uv.x * (1.0 + 0.31 * u) + 0.064 * swirl * u;
        p.z = mix(0.015, jet.y + 0.047 * swirl - 0.11 * uv.x * uv.x, u);
        vQ.y = jet.z / flow.x;
      } else {
        // Turbulence lifts the froth unevenly off the paving.
        float boil = wn(p.xz * 4.0 - vec2(1.8, 3.8) * t);
        float raised = (1.0 - smoothstep(0.05, 0.92, abs(p.z - 1.12))) * (1.0 - smoothstep(1.5, 2.2, abs(p.x)));
        float force = 0.0;
        if (raised > 0.0) for (int i = 0; i < ${jets.length}; i++) {
          vec3 hit = atLip(jets[i], t - flight);
          float d = length((p.xz - hit.xy) * vec2(1.0, 0.83));
          force = max(force, (1.0 - smoothstep(0.1, 0.78, d)) * smoothstep(0.018, 0.31, hit.z));
        }
        p.y += raised * (0.01 + 0.109 * boil * boil) * (0.31 + force);
      }
      vec4 world = modelMatrix * vec4(p, 1.0);
      vP = world.xyz;
      vec4 eye = viewMatrix * world;
      eye.xy += vec2(uv.x, uv.y * 2.0 - 1.0) * stretch;
      gl_Position = projectionMatrix * eye;
    }`, /* glsl */`
#include <cw_scene>
    uniform float t; uniform vec3 jets[${jets.length}]; varying vec2 vUv, vQ, vFlow; varying vec3 vP; ${NOISE} ${surge}
    void main() {
      vec3 foam = vec3(0.26, 0.35, 0.36), c = foam;
      float a;
      if (vFlow.x < -1.5) {
        vec2 q = vec2(vUv.x * 3.1 + vFlow.y * 3.17, vUv.y * 1.6 - t * 4.5);
        float n = wf(q), lace = wn(q * vec2(6.8, 4.0) + n * 3.3);
        float rind = 1.0 - smoothstep(0.03, 0.17, abs(n + 0.32 * lace - 0.63));
        float grain = wn(q * 16.1 + 5.3 * lace);
        float mass = n + 0.51 * lace + 0.23 * vQ.x - 0.24 * abs(vUv.x) - 0.23 * vUv.y;
        c = mix(vec3(0.038, 0.09, 0.105), foam * (0.78 + lace * 0.5), 0.18 + 0.75 * rind);
        // Thin spray at the crown pulls apart first. The gaps expose
        // the wet stone and keep the crest from reading as a solid arch.
        float tear = smoothstep(0.05, 0.23, vP.y + 0.091 * (1.0 - vQ.y));
        float skim = smoothstep(0.07 + 0.55 * tear, 0.67 + 0.29 * tear, grain + 0.16 * (n - 0.5));
        a = smoothstep(0.68, 1.13, mass + 0.53 * (grain - 0.5)) * 0.61 * skim * smoothstep(0.0, 0.23, vUv.y)
            * (1.0 - smoothstep(0.7, 1.0, max(abs(vUv.x), vUv.y)));
      } else if (vFlow.x < 0.0) {
        // The unbroken, dark underside of the sheet. The lip transmits
        // the culvert, then turns over and reflects the sky on each fold.
        float u = vUv.y, born = t - u * flight;
        vec2 q = vec2(vUv.x * 6.2, born * 3.6);
        float n = wf(q), wave = wf(q * vec2(3.9, 2.2) + n * 3.8);
        float fine = wn(q * vec2(14.7, 9.2) + wave * 5.2);
        float body = n + wave * 0.5 + vQ.x * 0.16 + fine * 0.18;
        float thin = smoothstep(0.27, 1.0, u);
        float fold = 0.47 * vQ.y + 1.65 * (wave - 0.5) + 0.47 * (fine - 0.5);
        float reflectance = smoothstep(0.14, 0.88, abs(fold + 0.32 * (1.0 - u)));
        vec3 glass = vec3(0.011, 0.034, 0.037);
        if (cwOn > 0.5) {
          vec2 uv = gl_FragCoord.xy * cwRes.zw + vec2(fold, n - 0.5) * 0.021;
          glass += min(textureLod(cwPrev, clamp(uv, vec2(0.004), vec2(0.996)), 1.0).rgb, vec3(0.32)) * vec3(0.28, 0.52, 0.53);
        }
        float air = smoothstep(0.94, 1.34, body + 0.21 * thin + 0.12 * vQ.y);
        float light = smoothstep(0.7, 0.92, reflectance) * smoothstep(0.42, 0.7, fine);
        c = mix(glass + vec3(0.088, 0.159, 0.175) * reflectance, foam, air * 0.72);
        c += vec3(0.21, 0.31, 0.34) * light;
        a = (0.43 + reflectance * 0.35 + 0.11 * air) * smoothstep(-0.16, 0.51, body - 0.58 * thin)
            * smoothstep(0.0, 0.12, 1.0 - abs(vUv.x) + (fine - 0.62) * u * 0.13);
      } else if (vFlow.y != 0.0) {
        vec2 r = vec2(vUv.x, vUv.y * 2.0 - 1.0);
        if (vFlow.y > 600.0) {
          float n = wf(r * 2.2 + vFlow.y + t * vec2(0.45, -1.9));
          float lace = wn(r * 23.0 + n * 3.0 + vFlow.y);
          a = smoothstep(0.26, 0.9, n + lace * 0.41) * 0.22 * vFlow.x *
              (1.0 - smoothstep(0.03, 0.96, dot(r, r) + 0.47 * (n - 0.5)));
        } else {
          c *= 0.55 + 1.19 * smoothstep(0.0, 0.72, r.y - r.x);
          a = vFlow.x * (1.0 - smoothstep(0.13, 0.93, dot(r, r)));
        }
      } else if (vFlow.x > 0.0) {
        float tau = t - vUv.y * flight, u = vUv.y, x = vUv.x * vFlow.x + vQ.x;
        float n = wf(vec2(x * 9.0, tau * 5.0));
        float strand = wn(vec2(x * 43.0 + n * 2.8, tau * 14.0));
        float mist = wn(vec2(x * 96.0 + strand * 2.1, tau * 76.0));
        float churn = wn(vec2(x * 28.0, tau * 19.0) + n * 3.1);
        mist = mix(mist, churn, 0.28);
        float torn = smoothstep(0.33, 1.0, u) * (0.5 + 0.69 * abs(vUv.x));
        float f = 0.54 * n + 0.46 * strand + torn * (mist - 0.76) - 0.32 * vUv.x * vUv.x;
        f += 0.14 * (vQ.y - 0.94) - 0.38 * smoothstep(0.52, 0.9, 1.0 - n) * u;
        float light = smoothstep(0.31, 0.69, f + 0.32 * torn) * (0.13 + 1.19 * mist) * (0.72 + 0.31 * u);
        c = mix(vec3(0.018, 0.047, 0.058), foam, light);
        c += vec3(0.25, 0.31, 0.31) * smoothstep(0.73, 0.92, strand + 0.2 * (n - 0.5));
        a = smoothstep(0.14, 0.57, f) * 0.73 * (1.0 - smoothstep(0.68, 1.0, abs(vUv.x))) * smoothstep(0.05, 0.63, vQ.y);
      } else {
        vec2 q = vQ;
        // Draw the froth inwards as it runs down the trench. Each wake
        // widens and shears, then joins the streams spilling onto the grate.
        float narrow = smoothstep(1.15, 4.05, q.y), travel = max(0.0, q.y - 1.0) * (0.42 + 0.11 * narrow);
        float advect = q.y - t * 1.95 + 0.1 * narrow * q.y;
        float turn = q.x / (1.0 - 0.68 * narrow) + 0.125 * sin(advect * 4.6 + 3.4 * q.x);
        float n = wf(vec2(turn * 3.2, advect * 1.85));
        float lace = wf(vec2(turn * 9.8, advect * 6.4) + 2.2 * n);
        float hit = 0.0, wake = 0.0;
        for (int i = 0; i < ${jets.length}; i++) {
          vec3 jet = atLip(jets[i], t - flight - travel);
          float dx = q.x - jet.x * (1.0 - narrow * 0.81) + (n - 0.5) * 0.39;
          float dz = q.y - jet.y + (lace - 0.5) * 0.26;
          float r = jet.z + 0.12, d = length(vec2(dx, dz * 0.84));
          float strength = smoothstep(0.015, 0.22, jet.z);
          hit += (1.0 - smoothstep(0.04, r + 0.25, d)) * strength;
          wake += strength * (1.0 - smoothstep(0.0, r + 0.32, abs(dx))) * smoothstep(-0.36, 0.31, dz) * (1.0 - smoothstep(1.23, 4.85, dz));
        }
        float rails = 1.0 - smoothstep(0.0, 0.098, abs(abs(q.x) - 0.46 + 0.083 * (n - 0.5)));
        float boil = smoothstep(0.18, 1.08, hit + 0.07 * wake + 0.88 * (lace - 0.5));
        float froth = smoothstep(0.54, 0.75, n * 0.52 + lace * 0.61 + 0.1 * wake + rails * 0.09);
        float film = smoothstep(0.03, 0.94, wake + 0.4 * hit + rails * 0.71) * (1.0 - narrow * 0.42) * (1.0 - smoothstep(4.1, 5.6, q.y));
        float ridge = 1.0 - smoothstep(0.01, 0.17, abs(lace - 0.5));
        c = mix(vec3(0.019, 0.042, 0.046), foam, min(1.0, boil * (0.6 + 0.56 * n) + 0.54 * froth));
        c *= 0.43 + 0.7 * ridge + 0.13 * n;
        // Foam breaks around the raised seams, then disappears through
        // the iron grating in staggered streams instead of a single tail.
        float grate = smoothstep(0.34, 0.46, abs(q.x));
        float seams = 1.0 - smoothstep(0.008, 0.09, abs(fract((q.y + 0.4) / 1.3 + 0.5) - 0.5) * 1.3);
        float drain = smoothstep(2.3, 4.85, q.y + 0.57 * (n - 0.5) + 0.45 * sin(q.x * 22.0 + advect * 1.53));
        float bubbles = wn(vec2(q.x * 49.0, advect * 38.0) + vec2(5.1 * n, 3.4 * lace));
        float spray = smoothstep(0.5, 0.73, lace + 0.21 * seams + 0.12 * rails + 0.24 * (bubbles - 0.5));
        float torn = drain * (1.0 - 0.69 * grate) * (1.27 - 0.49 * spray);
        c = mix(c, foam * (0.23 + 1.4 * bubbles), spray * 0.46 + 0.27 * boil);
        a = (0.65 * boil + film * (0.08 + 0.32 * froth + 0.19 * spray)) * max(0.0, 1.0 - torn);
      }
      gl_FragColor = vec4(cwApplyFog(c, vP, 1.0, 0.0), clamp(a, 0.0, 0.83)); ${OUT} }`, {
    uniforms: { jets: { value: jets } }, set: { forceSinglePass: true },
  }));
  washMesh.position.copy(w.pos);
  washMesh.rotation.y = w.yaw;
  // Falls farther back in the culvert draw at 4. Keep this outer sheet
  // ahead of them but underneath the gate burst and mist at 5.
  washMesh.renderOrder = 4.5;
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
