/**
 * Slag lying on the floor, as a low swollen body with its own rim instead of a mark painted on the stone. The edge cools and
 * crusts first and the crust closes inward; the heart stays hot longest and glows through the cracks. One draw call.
 */
import * as THREE from 'three';
import { RAMP, sceneBridge } from './glsl.js';
import { WATER_LIGHT } from './gates.js';

export const SLAG_POOLS = 12;
const RINGS = 11, SIDES = 44;

const VERT = (b) => /* glsl */`${b.vertex}
${WATER_LIGHT}
attribute vec2 aDisc;                     // how far out 0..1, angle
attribute vec4 lPos, lSize, lHeat;        // centre + birth, (width before, width after, when it grows, seconds to grow), (life, heat, seed, -)
uniform float uTime; uniform highp sampler3D uNoise;
varying vec3 vW, vAmb, vKey; varying vec4 vP; flat varying vec2 vLook;   // heat, seed
/** Height of the slag over the floor at a place on the disc. Lobed outline, thick rolled rim, slack middle. */
vec3 body(vec2 d, float width, float seed){
  vec2 ring = vec2(cos(d.y), sin(d.y));
  float lobe = textureLod(uNoise, vec3(ring * 0.24 + seed, seed * 1.7), 0.0).r + 0.5 * textureLod(uNoise, vec3(ring * 0.62 + seed, seed * 2.3), 0.0).g;
  float R = width * 0.5 * (0.45 + 0.72 * lobe); vec2 p = ring * d.x * R;
  float lump = textureLod(uNoise, vec3(p * 1.5 + seed, seed), 0.0).b - 0.5, thick = min(0.040 + 0.060 * width, 0.13);
  float h = thick * ((0.62 + 0.38 * smoothstep(0.35, 0.82, d.x)) * sqrt(max(1.0 - pow(d.x, 7.0), 0.0)) + lump * 0.9 * (1.0 - d.x * d.x));
  return vec3(p.x, max(h, 0.0), p.y);
}
void main(){
  float t = uTime - lPos.w, seed = lHeat.z, width = mix(lSize.x, lSize.y, 1.0 - exp(-4.0 * max(uTime - lSize.z, 0.0) / max(lSize.w, 0.01)));
  vec3 p = body(aDisc, width, seed), q = body(aDisc + vec2(-0.06, 0.0), width, seed), r = body(aDisc + vec2(0.0, 0.10), width, seed);
  vec3 n = normalize(cross(r - p, p - q) + vec3(0.0, 1e-6, 0.0)); if (n.y < 0.0) n = -n; if (aDisc.x < 0.07) n = vec3(0.0, 1.0, 0.0);
  vW = lPos.xyz + p; vP = vec4(p.xz, aDisc.x, t / lHeat.x);
  vLook = lHeat.yz;
  waterLight(vW, n, vAmb, vKey);
  vKey *= 0.25 + 1.1 * max(dot(n, uSunDir), 0.0); vAmb *= 0.55 + 0.45 * n.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
  if (t < 0.0 || t > lHeat.x) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAG = (b) => /* glsl */`
uniform highp sampler3D uNoise; uniform float uTime;
${b.fragment}
${RAMP}
flat varying vec2 vLook;                  // heat, seed
varying vec3 vW, vAmb, vKey; varying vec4 vP;
void main(){
  vec2 q = vP.xy; float u = vP.w, out_ = vP.z;
  vec4 n = texture(uNoise, vec3(q * 0.9 + vLook.y, vLook.y * 3.0 + uTime * 0.012)), m = texture(uNoise, vec3(q * 3.1 + (n.rg - 0.5) * 0.5, vLook.y));
  // The skin is carried away from where the slag strikes: two copies of it slide outward in turn, so neither stretches.
  float run = uTime * 0.45 * (1.0 - u), pa = fract(run), pb = fract(run + 0.5); vec2 away = q / (length(q) + 0.15) * 0.42;
  vec4 fa = texture(uNoise, vec3((q - away * pa) * 1.5 + (n.rg - 0.5) * 0.35, vLook.y + 0.3)), fb = texture(uNoise, vec3((q - away * pb) * 1.5 + (n.rg - 0.5) * 0.35, vLook.y + 0.7));
  float plates = smoothstep(0.40, 0.60, mix(fa.r * 0.6 + fa.b * 0.4, fb.r * 0.6 + fb.b * 0.4, abs(pa * 2.0 - 1.0)) + 0.24 * out_ - 0.05 + 0.25 * u);
  // How far the crust has closed here: from the rim inward, in ragged tongues.
  // The rolled rim touches cold wet stone and is black almost at once.
  float closed = max(smoothstep(-0.10, 0.22, u * 1.5 - (1.0 - out_) * 0.85 - 0.04 + (n.r - 0.5) * 0.75), 0.95 * smoothstep(0.70, 0.90, out_ + (m.r - 0.5) * 0.36));
  float crack = smoothstep(0.10, 0.0, abs(m.r - 0.5)) * smoothstep(0.35, 0.60, n.g);
  // Cooler plates drift over the melt from the start; the white-hot body shows in the seams between them.
  float heat = vLook.x * mix(mix(1.0, 0.20, plates) + (m.g - 0.5) * 0.26, 0.18 + crack * 0.62, closed) * (1.0 - 0.72 * smoothstep(0.25, 1.0, u)) * (1.0 - 0.45 * out_ * out_);
  // Crust: near black, a little glassy, wrinkled where it has been pushed along.
  float wrinkle = 0.7 + 0.9 * (m.g - 0.25);
  vec3 crust = vec3(0.060, 0.056, 0.054) * (vAmb * 0.8 + vKey) * wrinkle + (vAmb * 0.5 + vKey * 0.6) * pow(clamp(m.b + 0.12, 0.0, 1.0), 8.0) * 0.25;
  vec3 col = crust * mix(0.25, 1.0, max(closed, plates * 0.8)) + heatColor(heat) * 1.05;
  float a = smoothstep(1.0, 0.97, out_) * smoothstep(1.0, 0.86, u);
  if (a < 0.004) discard;
  gl_FragColor = vec4(col * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class SlagPools {
  constructor(core, atlas, group) {
    const geo = new THREE.InstancedBufferGeometry(), disc = [], idx = [];
    for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= SIDES; i++) disc.push(1 - Math.pow(1 - j / RINGS, 1.5), (i / SIDES) * Math.PI * 2);
    for (let j = 0; j < RINGS; j++) for (let i = 0; i < SIDES; i++) { const a = j * (SIDES + 1) + i, c = a + SIDES + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    geo.setAttribute('aDisc', new THREE.Float32BufferAttribute(disc, 2)); geo.setIndex(idx);
    this.data = ['lPos', 'lSize', 'lHeat'].map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(SLAG_POOLS * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a;
    });
    geo.instanceCount = SLAG_POOLS; this.clear();
    const b = sceneBridge(), mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      name: 'vfx-slagpool', vertexShader: VERT(b), fragmentShader: FRAG(b), uniforms: { ...core.uniforms, uNoise: { value: atlas.noise } },
      side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    mesh.name = 'vfx-slagpool'; mesh.frustumCulled = false; mesh.renderOrder = 6;
    group.add(mesh);
  }

  /** Lays or feeds pool `i`: it grows from width w0 to w1 over `grow` seconds, starting at `when`. */
  set(i, x, y, z, born, w0, w1, when, grow, life, heat, seed) {
    const [a, b, c] = this.data;
    a.setXYZW(i, x, y, z, born); b.setXYZW(i, w0, w1, when, grow); c.setXYZW(i, life, heat, seed, 0);
    for (const q of this.data) q.needsUpdate = true;
  }

  clear() { for (let i = 0; i < SLAG_POOLS; i++) this.data[0].setW(i, -1e4); this.data[0].needsUpdate = true; }
}