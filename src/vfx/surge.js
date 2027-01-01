/**
 * Thrown water as one connected body: the surge through a sluice gate and the sea breaking over the broken wall.
 * Each sheet is a grid of parcels that leave a line, fly on their own arcs, land and run out over the floor. The surface
 * pattern belongs to the parcels, so it stretches with the water, and it tears into cords and then drops as they age.
 */
import * as THREE from 'three';
import { sceneBridge } from './glsl.js';
import { WATER_LIGHT, WATER_SHADE } from './gates.js';

const COUNT = 4, ACROSS = 36, ALONG = 30, SKINS = 4;

const VERT = (b) => /* glsl */`${b.vertex}
${WATER_LIGHT}
attribute vec3 aGrid;                              // across -1..1, age 0..1, skin 0..1 from the lowest to the highest
attribute vec4 sFrom, sAim, sThrow, sTime;         // lip + birth, (dir x, dir z, half width, lip height), (out, up, floor y, seed), (flow, oldest, sweep, air)
uniform float uTime; uniform highp sampler3D uNoise;
varying vec3 vW, vAmb, vKey, vQ; varying vec4 vS; varying float vAir;
void main(){
  float t = uTime - sFrom.w - sTime.z * (aGrid.x * 0.5 + 0.5), tau = aGrid.y * clamp(t, 0.0, sTime.y), left = t - tau, x = aGrid.x * sAim.z;
  vec4 n = textureLod(uNoise, vec3(x * 0.20, left * 0.55, sThrow.w + aGrid.z * 0.31), 0.0), m = textureLod(uNoise, vec3(x * 0.55, left * 1.3, sThrow.w + 0.5), 0.0);
  float push = 0.55 + 0.9 * n.r, out_ = sThrow.x * push * mix(1.0, 0.86, aGrid.z), up = sThrow.y * mix(0.45 + 1.1 * n.g, 0.62 + 0.50 * n.g + 0.28 * m.b, sTime.w) * mix(1.0, 0.55 + 0.45 * aGrid.z, sTime.w);
  // The skins leave the opening at different heights and overlap in the air, so the body has a filled middle. They close
  // at the very front into one blunt nose.
  float y0 = sFrom.y + mix(0.30, aGrid.z, smoothstep(0.0, 0.24, left)) * sAim.w * (0.75 + 0.35 * m.r), rest = sThrow.z + 0.03, drop = max(y0 - rest, 0.0);
  float land = (up + sqrt(up * up + 19.62 * drop)) / 9.81, over = max(tau - land, 0.0), fly = min(tau, land);
  float z = out_ * (fly + (1.0 - exp(-2.6 * over)) / 2.6), y = y0 + up * fly - 4.905 * fly * fly;
  if (over > 0.0) y = rest + (0.05 + 0.32 * m.g) * (1.0 - exp(-14.0 * over)) * exp(-3.2 * over);
  x = x * (1.0 + 0.28 * tau) + (m.b - 0.5) * 1.5 * tau;
  vec3 dir = vec3(sAim.x, 0.0, sAim.y), side = vec3(-sAim.y, 0.0, sAim.x);
  vW = vec3(sFrom.x, y, sFrom.z) + side * x + dir * z;
  vQ = vec3(aGrid.x * sAim.z, left, sThrow.w + aGrid.z * 0.43);
  vS = vec4(tau / sTime.y, sTime.x, 1.0 - abs(aGrid.x), over); vAir = sTime.w;
  waterLight(vW, normalize(dir + vec3(0.0, 0.4, 0.0)), vAmb, vKey);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
  if (t <= 0.0 && sTime.z <= 0.0 || uTime - sFrom.w > sTime.x + sTime.y + sTime.z) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAG = (b) => /* glsl */`
uniform highp sampler3D uNoise; uniform float uTime;
${b.fragment}
${b.on ? 'vec3 cwFogOver(vec3 c, vec3 p){ return cwApplyFog(c, p, 1.0, 0.0); }' : 'vec3 cwFogOver(vec3 c, vec3 p){ return c; }'}
${WATER_SHADE(b)}
varying vec3 vW, vAmb, vKey, vQ; varying vec4 vS; varying float vAir;
/** Broad folds while the water is whole, cords across the flow as it stretches, and beads at the end. */
float film(vec2 q, float k, out vec4 n, out vec4 m){
  n = texture(uNoise, vec3(q.x * 0.40, q.y * 1.1, vQ.z)); m = texture(uNoise, vec3(q.x * 1.25 + (n.b - 0.5) * 0.7, q.y * 2.1 + (n.g - 0.5) * 0.5, vQ.z + 0.37 + uTime * 0.05));
  float bead = texture(uNoise, vec3(q.x * 3.6 + m.b * 0.5, q.y * 5.5, vQ.z + 0.7)).r;
  return (n.r - 0.5) * 2.0 + (m.r - 0.5) * 1.3 + (bead - 0.5) * mix(0.3 + 1.5 * vAir, 2.6 + 1.2 * vAir, k * k);
}
void main(){
  float k = clamp(vS.x, 0.0, 1.0); vec2 q = vQ.xy; vec4 n, m, n1, m1;
  float h = film(q, k, n, m), hx = film(q + vec2(0.05, 0.0), k, n1, m1), ht = film(q + vec2(0.0, 0.025), k, n1, m1);
  float tear = mix(-1.35, 0.95, smoothstep(0.10, 1.0, k)), ragged = (n.g - 0.5) * 1.1 + (m.g - 0.5) * 0.5;
  // Torn on every side: the front that left first, the tail that left last, and both flanks.
  tear += 2.4 * (smoothstep(0.09 + 0.20 * vAir, 0.0, q.y + ragged * 0.10) + smoothstep(vS.y - 0.22, vS.y, q.y + ragged * 0.16) + smoothstep(0.24, 0.0, vS.z + ragged * 0.22));
  // Broken sea water is half air: it starts torn, and its edges are spray and not an outline.
  tear += vAir * (0.45 + 0.5 * k);
  float a = smoothstep(tear - 0.05 - 0.45 * vAir, tear + 0.34 + 0.75 * vAir, h) * smoothstep(1.0, 0.86 - 0.35 * vAir, k) * (1.0 - 0.25 * vAir);
  a *= softness((viewMatrix * vec4(vW, 1.0)).z, 0.10);
  if (a < 0.004) discard;
  // Thick water is clear and dark. Thin, torn and landed water is full of air.
  float thick = smoothstep(0.0, 1.5, h - tear), foam = clamp(0.22 + 0.55 * k + (1.0 - thick) * 0.45 + (m.g - 0.5) * 1.2 + smoothstep(0.0, 0.25, vS.w) * 0.3 + vAir * 0.55, 0.0, 1.0);
  float slope = clamp((hx - h) * 1.7, -1.0, 1.0), lift = clamp((ht - h) * 1.7, -1.0, 1.0), clear = 1.0 - foam;
  vec3 col = waterShade(vAmb, vKey, slope, lift, clear);
  gl_FragColor = vec4(mix(cwFogOver(col, vW), col, clear * 0.5) * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class SurgePool {
  constructor(core, atlas, group) {
    const geo = new THREE.InstancedBufferGeometry(), grid = [], idx = [];
    for (let skin = 0; skin < SKINS; skin++) {
      const base = grid.length / 3;
      for (let j = 0; j <= ALONG; j++) for (let i = 0; i <= ACROSS; i++) grid.push((i / ACROSS) * 2 - 1, j / ALONG, skin / (SKINS - 1));
      for (let j = 0; j < ALONG; j++) for (let i = 0; i < ACROSS; i++) { const a = base + j * (ACROSS + 1) + i, c = a + ACROSS + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
    }
    geo.setAttribute('aGrid', new THREE.Float32BufferAttribute(grid, 3)); geo.setIndex(idx);
    this.data = ['sFrom', 'sAim', 'sThrow', 'sTime'].map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a;
    });
    geo.instanceCount = COUNT;
    this.core = core; this.next = 0; this.clear();
    const b = sceneBridge(), mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      name: 'vfx-surge', vertexShader: VERT(b), fragmentShader: FRAG(b), uniforms: { ...core.uniforms, uNoise: { value: atlas.noise } },
      side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    mesh.name = 'vfx-surge'; mesh.frustumCulled = false; mesh.renderOrder = 5;
    group.add(mesh);
  }

  /**
   * Throws a sheet from a line `half` metres either side of (x, y, z), along the level direction (dx, dz).
   * lip: height of the opening it fills; out, up: speeds; flow: seconds it keeps coming; oldest: how long a parcel lasts;
   * sweep: seconds the crest takes to run from one end of the line to the other; air: 0 for solid water, 1 for broken sea.
   */
  add(x, y, z, dx, dz, { half, lip, out, up, floor, flow, oldest, sweep = 0, air = 0, seed }) {
    const i = this.next++ % COUNT, [a, b, c, d] = this.data;
    a.setXYZW(i, x, y, z, this.core.now); b.setXYZW(i, dx, dz, half, lip); c.setXYZW(i, out, up, floor, seed); d.setXYZW(i, flow, oldest, sweep, air);
    for (const q of this.data) q.needsUpdate = true;
  }

  clear() { for (let i = 0; i < COUNT; i++) this.data[0].setW(i, -1e4); this.data[0].needsUpdate = true; }
}