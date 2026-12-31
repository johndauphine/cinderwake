/** Everything in the arena that moves: falling and pooled water, steam, kiln fire, hanging loads and local lights. */
import * as THREE from 'three';
import { drum, merge } from './geo.js';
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

  const pools = [];
  for (const [z0, z1] of [[CHANNEL.z0 - 2.5, BRIDGE.z0], [BRIDGE.z1, 13.8]]) {
    const g = new THREE.PlaneGeometry(CHANNEL.x1 - CHANNEL.x0, z1 - z0, 32, Math.round((z1 - z0) * 4));
    g.rotateX(-Math.PI / 2); g.translate((CHANNEL.x0 + CHANNEL.x1) / 2, WATER, (z0 + z1) / 2);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    const uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
    pools.push(g);
  }
  const water = new THREE.Mesh(merge(pools), ctx.systems.materials.get('water'));
  water.receiveShadow = true; water.name = 'channel';
  group.add(water);

  // Foam gathers under the falls and along the quay stones.
  const foam = new THREE.Mesh(merge(pools), shader(/* glsl */`
    varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0, 0.012, 0), 1.0); }`, /* glsl */`

#include <cw_scene>
    uniform float t; varying vec3 vP; ${NOISE}
    void main() {
      vec2 p = vP.xz; float fall = exp(-max(0.0, p.y + 23.6) * 0.42);
      float bank = min(p.x - ${CHANNEL.x0.toFixed(1)}, ${CHANNEL.x1.toFixed(1)} - p.x);
      vec2 q = p + vec2(sin(p.y * 0.7 + t * 0.3) * 0.3, -t * (0.22 + fall * 0.9));
      float n = wf(q * 0.8 + 9.0), lace = wf(q * 5.0 + n * 3.0);
      float a = smoothstep(0.5, 0.72, lace) * smoothstep(0.56, 0.8, n + fall * 0.5) * 0.18 + fall * smoothstep(0.35, 0.75, wf(q * 3.0)) * 0.8;
      a += smoothstep(0.3, 0.0, bank + (n - 0.5) * 0.4) * lace * 0.4;
      gl_FragColor = vec4(cwApplyFog(vec3(0.1, 0.13, 0.13), vP, 1.0, 0.0), clamp(a, 0.0, 0.8)); ${OUT} }`));
  foam.renderOrder = 2;
  group.add(foam);

  // ---------------------------------------------------------------- kiln fire

  const fireMat = shader(/* glsl */`
    varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, /* glsl */`
    uniform float t; varying vec2 vUv; ${NOISE}
    void main() {
      vec2 p = vec2((vUv.x - 0.5) * 3.4, vUv.y * 3.4);
      float warp = wf(p * vec2(1.4, 0.8) - vec2(0.0, t * 1.3));
      float n = wf(vec2(p.x * 2.3 + warp * 1.1, p.y * 1.3 - t * 2.4));
      float heat = n * 1.35 + 0.5 - vUv.y * 0.95 - abs(vUv.x - 0.5) * 0.5;
      float core = smoothstep(0.35, 1.05, heat);
      vec3 c = mix(vec3(0.05, 0.008, 0.002), vec3(1.0, 0.16, 0.015), smoothstep(0.15, 0.6, heat));
      c = mix(c, vec3(1.0, 0.52, 0.14), core) * (0.3 + core * 1.5);
      gl_FragColor = vec4(c, 1.0); ${OUT} }`, { set: { transparent: false, depthWrite: true } });
  // Without this the haze pass treats the fire as open sky and washes it out.
  fireMat.userData.cwPrepass = true;
  const fires = out.fires.map((k) => {
    const g = new THREE.PlaneGeometry(k.w + 0.3, k.h + 0.2);
    g.translate(0, k.h / 2, 0); g.rotateY(k.yaw); g.translate(k.pos.x, 0, k.pos.z);
    emitters.push({ kind: 'ember', pos: k.light.clone(), dir: k.in.clone().add(v3(0, 0.8, 0)).normalize(), radius: 1.2, rate: 1 });
    return g;
  });
  group.add(new THREE.Mesh(merge(fires), fireMat));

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
  // Lamps nearest to play; the rest are only emissive.
  for (const p of out.lamps.slice(0, 5)) add(p, 0xffb068, 18, 10, 0.03);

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
