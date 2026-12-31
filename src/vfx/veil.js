/**
 * The Lantern's heat veil: a rippling shell of hot air. It bends the previous frame's picture when the render system
 * provides one, and always adds a thin furnace-coloured rim. Hits send a ring across the surface.
 */
import * as THREE from 'three';
import { RAMP, sceneBridge } from './glsl.js';

const MAX = 12;

const VERT = (b) => /* glsl */`${b.vertex}
attribute vec4 iPlace, iShape, iHit;   // xyz + strength, xyz radii + seed, hit direction + hit time
uniform float uTime;
varying vec3 vN, vW, vO; flat varying vec4 vHit; flat varying vec2 vInfo; flat varying vec4 vFog; varying float vViewZ;
void main(){
  vec3 n = normalize(position);
  float breathe = 1.0 + 0.018 * sin(uTime * 3.1 + iShape.w * 6.0 + n.y * 5.0);
  vec3 wp = iPlace.xyz + n * iShape.xyz * breathe;
  vN = normalize(n / iShape.xyz); vW = wp; vO = n; vHit = vec4(iHit.xyz, uTime - iHit.w); vInfo = vec2(iPlace.w, iShape.w);
  vFog = fogAt(iPlace.xyz);
  vec4 mv = viewMatrix * vec4(wp, 1.0); vViewZ = mv.z;
  gl_Position = iPlace.w < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}`;

const FRAG = (b) => /* glsl */`
uniform sampler3D uNoise; uniform float uTime;
${b.fragment}
${RAMP}
varying vec3 vN, vW, vO; flat varying vec4 vHit; flat varying vec2 vInfo; flat varying vec4 vFog; varying float vViewZ;
void main(){
  vec3 v = normalize(cameraPosition - vW);
  float f = 1.0 - abs(dot(normalize(vN), v));
  // Convection: tall cells sliding upward.
  vec3 q = vec3(vO.x * 0.34, vO.y * 0.20 - uTime * 0.16, vO.z * 0.34) + vInfo.y;
  vec4 n = texture(uNoise, q), m = texture(uNoise, q * 2.6 + n.rgb * 0.12 - vec3(0.0, uTime * 0.12, 0.0));
  float vein = pow(1.0 - abs(m.r * 2.0 - 1.0), 9.0) * smoothstep(0.38, 0.66, n.g);
  float ang = acos(clamp(dot(vO, vHit.xyz), -1.0, 1.0)), age = vHit.w;
  float ring = exp(-pow((ang - age * 5.5) / 0.16, 2.0)) * exp(-age * 5.0) + exp(-ang * ang * 14.0) * exp(-age * 9.0);
  float rim = pow(f, 3.2);
  float soft = softness(vViewZ, 0.25), k = vInfo.x * soft;
  vec3 col = heatColor(0.16 + rim * 0.42 + vein * 0.42 + ring * 0.9) * (rim * 0.55 + vein * (0.10 + 0.5 * f) + ring * 1.1) * k;
  float a = 0.0;
  ${b.on ? /* glsl */`
  if (cwOn > 0.5) {
    // Refraction from last frame; strongest where the shell is seen at a glance.
    vec2 uv = gl_FragCoord.xy * cwRes.zw;
    vec2 bend = (vec2(n.r, n.b) - 0.5) * 0.030 + (vec2(m.r, m.b) - 0.5) * 0.016;
    bend *= (0.35 + f) * (1.0 + ring * 4.0) * 3.0 / max(-vViewZ, 1.5);
    a = k * smoothstep(0.98, 0.70, f) * 0.92;
    col += min(textureLod(cwPrev, clamp(uv + bend, 0.002, 0.998), 0.0).rgb, vec3(24.0)) * a * (1.0 + 0.10 * (n.r - 0.5));
  }` : ''}
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class VeilPool {
  constructor(core, atlas, group) {
    const src = new THREE.IcosahedronGeometry(1, 5), geo = this.geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', src.attributes.position);
    this.attrs = ['iPlace', 'iShape', 'iHit'].map((n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(n, a);
      return a;
    });
    for (let i = 0; i < MAX; i++) { this.attrs[1].setXYZW(i, 1, 1, 1, 0); this.attrs[2].setXYZW(i, 0, 1, 0, -100); }
    geo.instanceCount = 1;
    const b = sceneBridge();
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      name: 'vfx-veil', vertexShader: VERT(b), fragmentShader: FRAG(b),
      uniforms: { uTime: core.uniforms.uTime, uNoise: { value: atlas.noise } },
      transparent: true, depthWrite: false, side: THREE.FrontSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.name = 'vfx-veil'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 16;
    group.add(this.mesh);
    const pool = this;
    this.slots = Array.from({ length: MAX }, (_, i) => ({
      index: i, used: false, level: 0,
      pos: new THREE.Vector3(), radius: new THREE.Vector3(1, 1, 1), strength: 1,
      hit(p) {
        const d = _v.copy(p).sub(this.pos).divide(this.radius).normalize();
        pool.attrs[2].setXYZW(i, d.x, d.y, d.z, core.now); pool.attrs[2].needsUpdate = true;
      },
      release() { this.used = false; },
    }));
  }

  /** A handle: write pos, radius and strength each frame; call hit(point) when struck and release() when done. */
  acquire() {
    for (const s of this.slots) if (!s.used && s.level < 0.01) { s.used = true; s.strength = 1; s.level = 0; return s; }
    return null;
  }

  update(dt) {
    let top = 0;
    const [place, shape] = this.attrs;
    for (const s of this.slots) {
      s.level += ((s.used ? s.strength : 0) - s.level) * Math.min(1, dt * (s.used ? 9 : 5));
      if (s.level < 0.003) s.level = 0;
      place.setXYZW(s.index, s.pos.x, s.pos.y, s.pos.z, s.level);
      shape.setXYZW(s.index, s.radius.x, s.radius.y, s.radius.z, s.index * 0.37);
      if (s.level > 0 || s.used) top = s.index + 1;
    }
    if (top || this.geo.instanceCount > 1) { place.needsUpdate = true; shape.needsUpdate = true; }
    this.geo.instanceCount = Math.max(1, top);
  }

  clear() { for (const s of this.slots) { s.used = false; s.level = 0; } }
}
const _v = new THREE.Vector3();
