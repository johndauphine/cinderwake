/**
 * The Lantern's heat veil: a rippling shell of hot air. It bends the previous frame's picture when the render system
 * provides one, and always adds a thin furnace-coloured rim. Hits send a torn ripple across the surface. It thins out
 * round the middle of the screen, so it never hides what the player is aiming at.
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
  // Hot air has no outline: everything fades out again before the silhouette, so the shell is never seen as a shape.
  float body = smoothstep(0.92, 0.40, f), rim = pow(f, 1.6) * body;
  // Convection: tall cells sliding upward.
  vec3 q = vec3(vO.x * 0.62, vO.y * 0.34 - uTime * 0.30, vO.z * 0.62) + vInfo.y;
  vec4 n = texture(uNoise, q), m = texture(uNoise, q * 2.6 + n.rgb * 0.12 - vec3(0.0, uTime * 0.12, 0.0));
  float vein = pow(1.0 - abs(m.r * 2.0 - 1.0), 16.0) * smoothstep(0.44, 0.70, n.g) * body * smoothstep(0.18, 0.62, f);   // threads gather toward the limb
  // A hit runs outward as torn filaments: noise bends the front and eats most of it, so it never closes into a hoop.
  float ang = acos(clamp(dot(vO, vHit.xyz), -1.0, 1.0)) + (n.r - 0.5) * 0.9 + (m.g - 0.5) * 0.35, age = vHit.w;
  float torn = smoothstep(0.42, 0.72, m.b * 0.6 + n.g * 0.4) * 0.35 + pow(1.0 - abs(m.r * 2.0 - 1.0), 6.0) * 0.65;
  float ring = (exp(-pow((ang - age * 5.5) / 0.22, 2.0)) * exp(-age * 5.0) + exp(-ang * ang * 14.0) * exp(-age * 9.0)) * torn;
  float soft = softness(vViewZ, 0.25), k = vInfo.x * soft * smoothstep(0.8, 2.5, -vViewZ);
  ${b.on ? /* glsl */`
  if (cwOn > 0.5) k *= mix(0.12, 1.0, smoothstep(0.03, 0.20, length((gl_FragCoord.xy - 0.5 * cwRes.xy) * cwRes.w)));` : ''}
  vec3 col = heatColor(0.34 + rim * 0.5 + vein * 0.35 + ring * 0.8) * (rim * 0.34 * smoothstep(0.30, 0.7, n.g) + vein * 0.26 + ring * body * 0.8) * k;
  float a = 0.0;
  ${b.on ? /* glsl */`
  if (cwOn > 0.5) {
    // Refraction from last frame; strongest where the shell is seen at a glance.
    vec2 uv = gl_FragCoord.xy * cwRes.zw;
    vec2 bend = (vec2(n.r, n.b) - 0.5) * 0.016 + (vec2(m.r, m.b) - 0.5) * 0.007;
    bend *= body * (1.0 + ring * 4.0) * 3.0 / max(-vViewZ, 1.5);   // no shift at the silhouette, so no seam there
    a = k * body * 0.5;      // last frame already holds the veil: blending half of it keeps the bend from feeding on itself
    col += min(textureLod(cwPrev, clamp(uv + bend, 0.002, 0.998), 0.0).rgb, vec3(24.0)) * a * (1.0 + 0.10 * (n.r - 0.5));
  }` : ''}
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class VeilPool {
  constructor(core, atlas, group) {
    const src = new THREE.IcosahedronGeometry(1, 11), geo = this.geo = new THREE.InstancedBufferGeometry();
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
    this.shown = 0;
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
    if (top || this.shown) { place.needsUpdate = true; shape.needsUpdate = true; }
    this.shown = top;          // one more upload after the last veil goes, to clear its slot
    this.geo.instanceCount = Math.max(1, top);
  }

  clear() { for (const s of this.slots) { s.used = false; s.level = 0; } }
}
const _v = new THREE.Vector3();
