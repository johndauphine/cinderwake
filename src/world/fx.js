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

  const sheet = [];
  const quad = (w, h, m, seed, curve = 0) => {
    const g = new THREE.PlaneGeometry(w, h, 8, 10), p = g.attributes.position;
    // Falling water leaves the lip forwards and speeds up downwards.
    if (curve) for (let i = 0; i < p.count; i++) { const k = Math.max(0, 0.5 - p.getY(i) / h); p.setZ(i, curve * Math.sqrt(k) + Math.sin(p.getX(i) * 3 + seed) * 0.05); }
    g.computeVertexNormals();
    // u in metres, v from lip to foot, then size and seed packed into colour.
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w + seed * 13, (1 - uv.getY(i)) * h);
    g.setAttribute('info', new THREE.BufferAttribute(new Float32Array(p.count * 3).map((_, i) => [w, h, seed][i % 3]), 3));
    g.applyMatrix4(m);
    sheet.push(g);
  };
  for (const s of out.falls) {
    const base = new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.pos);
    const at = (x, y, z, rx = 0) => base.clone().multiply(M(x, y, z, 0, rx));
    quad(s.w - 0.3, s.h - 0.55, at(0, (s.h - 0.55) / 2, -0.35), 1, 0.42);
    quad(s.w * 0.36, s.h - 0.5, at(-s.w * 0.27, (s.h - 0.5) / 2, -0.15), 2, 0.5);
    quad(s.w * 0.25, s.h - 0.5, at(s.w * 0.31, (s.h - 0.5) / 2, -0.12), 3, 0.38);
    emitters.push({ kind: 'spray', pos: s.pos.clone().addScaledVector(s.in, 0.6).add(v3(0, 0.15, 0)), dir: s.in.clone(), radius: s.w * 0.45, rate: 1 });
  }
  const fall = new THREE.BufferGeometry();
  {
    const all = sheet.map((g) => g.toNonIndexed());
    for (const [k, n] of [['position', 3], ['uv', 2], ['info', 3]]) {
      const data = new Float32Array(all.reduce((a, g) => a + g.attributes[k].array.length, 0));
      let o = 0;
      for (const g of all) { data.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
      fall.setAttribute(k, new THREE.BufferAttribute(data, n));
    }
  }
  const fallMesh = new THREE.Mesh(fall, shader(/* glsl */`
    attribute vec3 info; varying vec2 vUv; varying vec3 vInfo, vP;
    void main() { vUv = uv; vInfo = info; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, /* glsl */`
    
#include <cw_scene>
    uniform float t; varying vec2 vUv; varying vec3 vInfo, vP; ${NOISE}
    void main() {
      float v = vUv.y, x = vUv.x, k = v / vInfo.y;
      float speed = sqrt(max(v, 0.02)) * 1.9;
      float strands = wf(vec2(x * 7.0 + wn(vec2(x * 2.0, v - t * 3.0)) * 0.5, speed - t * 2.6 + vInfo.z));
      float fine = wf(vec2(x * 24.0, speed * 1.6 - t * 4.2));
      float side = fract((x - vInfo.z * 13.0) / vInfo.x);
      float edge = smoothstep(0.0, 0.1, side) * smoothstep(1.0, 0.9, side);
      float a = smoothstep(0.32 + k * 0.1, 0.72, strands * 0.7 + fine * 0.42) * edge;
      float foam = smoothstep(0.55, 0.95, fine + k * 0.35);
      vec3 c = mix(vec3(0.012, 0.024, 0.026), vec3(0.085, 0.108, 0.108), foam * 0.8 + strands * 0.2);
      gl_FragColor = vec4(cwApplyFog(c, vP, 1.0, 0.0), clamp(a * (0.62 + foam * 0.4), 0.0, 0.92) * smoothstep(0.0, 0.5, vInfo.y - v)); ${OUT} }`));
  fallMesh.name = 'falls';
  group.add(fallMesh);

  // Wash spreading over the paving at the foot of the west gate.
  const w = out.falls.find((s) => s.pos.y === 0), wash = new THREE.PlaneGeometry(w.w + 3, 4.6);
  wash.rotateX(-Math.PI / 2); wash.rotateY(w.yaw); wash.translate(w.pos.x + w.in.x * 1.9, 0.035, w.pos.z + w.in.z * 1.9);
  const washMesh = new THREE.Mesh(wash, shader('varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', /* glsl */`
#include <cw_scene>
    uniform float t; varying vec2 vUv; varying vec3 vP; ${NOISE}
    void main() {
      float x = abs(vUv.x - 0.5) * 2.0, y = vUv.y;
      vec2 q = vec2((vUv.x - 0.5) * 6.6, y * 4.6);
      float n = wf(q * vec2(1.6, 1.1) - vec2(sin(q.y) * 0.3, t * 1.1)), fine = wf(q * 6.0 - vec2(0.0, t * 2.2));
      float near = 1.0 - smoothstep(0.0, 0.75 + (n - 0.5) * 0.9, length(vec2(x * 0.8, 1.0 - y)));
      float a = near * (smoothstep(0.42, 0.75, n * 0.6 + fine * 0.5) * 0.7 + 0.12);
      gl_FragColor = vec4(cwApplyFog(mix(vec3(0.02, 0.03, 0.032), vec3(0.1, 0.125, 0.125), fine), vP, 1.0, 0.0), clamp(a, 0.0, 0.8)); ${OUT} }`));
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
        touch = 1.0 - clamp(max(length(bed.xz - p) / 0.3, (vP.y - bed.y) / 0.2), 0.0, 1.0);
      }
      float mirrorA = m.a * (0.16 + 0.74 * pow(1.0 - clamp(dot(-eye, n), 0.0, 1.0), 3.0));
      vec2 q = p + vec2(sin(p.y * 0.7 + t * 0.3) * 0.3, -t * (0.22 + fall * 0.9));
      float patches = wf(q * 0.8 + 9.0), lace = wf(q * 5.0 + patches * 3.0), swell = 0.5 + 0.5 * sin(t * 1.3 + patches * 9.0);
      float foam = smoothstep(0.5, 0.72, lace) * smoothstep(0.56, 0.8, patches + fall * 0.5) * 0.16 + fall * smoothstep(0.35, 0.75, wf(q * 3.0)) * 0.8;
      // A bright broken line at the contact, trailing off in lace.
      foam += smoothstep(0.7 + 0.12 * swell, 1.0, touch + (lace - 0.5) * 0.7) * 0.42 + smoothstep(0.05, 0.8, touch) * smoothstep(0.46, 0.7, lace) * 0.4;
      foam = clamp(foam, 0.0, 0.85);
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
      if (vUv.x > 40.0) {
        float n = wf(vUv * 3.4), seam = 1.0 - smoothstep(0.0, 0.13, abs(n - 0.48));
        heat = 0.34 + seam * 0.75 + 0.22 * wf(vUv * 1.3 + vec2(t * 0.25, -t * 0.4));
      } else {
        float row = floor(vUv.y / 0.17); vec2 f = vec2(fract(vUv.x / 0.36 + 0.5 * mod(row, 2.0)), fract(vUv.y / 0.17));
        vec2 id = vec2(floor(vUv.x / 0.36 + 0.5 * mod(row, 2.0)), row);
        float joint = 1.0 - smoothstep(0.02, 0.06, min(f.x, 1.0 - f.x)) * smoothstep(0.05, 0.14, min(f.y, 1.0 - f.y));
        heat = (0.72 + 0.62 * exp(-vP.y * 0.75)) * (0.7 + 0.5 * lick) * (0.68 + 0.42 * wh(id)) - soot * 0.34;
        heat *= 1.0 - joint * 0.45;
      }
      heat = max(heat, 0.05);
      vec3 c = vec3(1.0, 0.2, 0.028) * pow(heat, 2.3) * 1.35 + vec3(0.9, 0.62, 0.22) * pow(max(heat - 0.6, 0.0), 2.0) * 2.4;
      gl_FragColor = vec4(c, 1.0); ${OUT} }`, { set: { transparent: false, depthWrite: true } });
  // Opaque to the haze pass, which would otherwise wash it out as open sky.
  brick.userData.cwPrepass = true;
  group.add(new THREE.Mesh(merge(out.fires.map(chamber)), brick));
  for (const k of out.fires) {
    emitters.push({ kind: 'ember', pos: k.light.clone(), dir: k.in.clone().add(v3(0, 0.8, 0)).normalize(), radius: 1.2, rate: 1 });
    // Two hearts of flame deep in the chamber, seen through the grate.
    const side = v3(k.in.z, 0, -k.in.x);
    for (const s of [-1, 1]) emitters.push({ kind: 'fire', pos: k.pos.clone().addScaledVector(k.in, -k.depth * 0.45).addScaledVector(side, s * 0.8).setY(0.5), dir: v3(0, 1, 0), radius: 0.75, rate: 0.8, level: 1.7 });
  }

  // ---------------------------------------------------------------- steam

  // Camera-facing puffs animated in the vertex shader: one draw call for the arena.
  const vents = [
    [0, 5.4, 0, 1.5, 7, 1], [-31.1, 3.9, 4.2, 0.35, 5, 0.6], [31, 1.6, 14.4, 0.35, 4, 0.6], [-7.4, 3.3, 22.7, 0.4, 4, 0.5], [18.6, 1.7, 23.2, 0.35, 4, 0.6],
    [-20.6, 0, -10.6, 0.7, 4, 0.55], [4.5, 0, -10.6, 0.7, 4, 0.5], [-5.5, 2.6, 19.6, 0.4, 4, 0.5], [9.8, 0.9, -1, 0.7, 4, 0.5], [24, BED + 0.5, -22.6, 1.8, 2.4, 0.8],
    [-31, 0.3, -10.6, 1.4, 2.4, 0.7], [22.8, 2.6, 20.6, 0.4, 4, 0.5],
  ];
  const PUFFS = 9, puff = new THREE.InstancedBufferGeometry(), count = vents.length * PUFFS;
  puff.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  puff.setIndex([0, 1, 2, 0, 2, 3]);
  const org = new Float32Array(count * 4), par = new Float32Array(count * 3);
  vents.forEach(([x, y, z, r, rise, a], i) => {
    for (let j = 0; j < PUFFS; j++) { org.set([x, y, z, r], (i * PUFFS + j) * 4); par.set([rise, a, j / PUFFS + i * 0.37], (i * PUFFS + j) * 3); }
    emitters.push({ kind: 'steam', pos: v3(x, y, z), dir: v3(0, 1, 0), radius: r, rate: a });
  });
  puff.setAttribute('org', new THREE.InstancedBufferAttribute(org, 4));
  puff.setAttribute('par', new THREE.InstancedBufferAttribute(par, 3));
  puff.instanceCount = count;
  const steam = new THREE.Mesh(puff, shader(/* glsl */`
    attribute vec4 org; attribute vec3 par; uniform float t; varying vec2 vQ; varying float vA; varying float vS; varying vec3 vP; varying float vD;
    void main() {
      float life = fract(t * 0.11 + par.z), s = par.z * 37.0;
      vec3 c = org.xyz + vec3(sin(s) * org.w * 0.5, life * par.x, cos(s * 1.7) * org.w * 0.5);
      c.x += life * life * 1.6 + sin(t * 0.5 + s) * 0.25 * life; c.z += life * life * 0.9;
      float size = org.w * (0.55 + life * 2.1);
      vec4 v = viewMatrix * vec4(c, 1.0);
      float r = s + t * 0.12 * (fract(s) > 0.5 ? 1.0 : -1.0); mat2 R = mat2(cos(r), sin(r), -sin(r), cos(r));
      // Fade close to the lens so nobody walks into a flat card.
      vA = smoothstep(0.0, 0.18, life) * pow(1.0 - life, 1.4) * par.y * smoothstep(0.8, 3.5, -v.z);
      v.xy += R * position.xy * size; vQ = position.xy; vS = s; vP = c; vD = -v.z;
      gl_Position = projectionMatrix * v;
    }`, /* glsl */`

#include <cw_scene>
    uniform float t; varying vec2 vQ; varying float vA; varying float vS; varying vec3 vP; varying float vD; ${NOISE}
    void main() {
      float r = length(vQ), n = wf(vQ * 1.6 + vS + vec2(0.0, -t * 0.25));
      float a = smoothstep(1.0, 0.1, r + (n - 0.5) * 0.9) * (0.4 + n * 0.8) * vA * 0.3 * cwSoft(vD, 0.5);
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
