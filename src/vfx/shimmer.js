/**
 * Hot air over a gun that holds banked heat: one small upright card above the bore that bends last frame's picture.
 * It is always submitted, collapsed to nothing when cold, so its shader is built at load and never during play.
 */
import * as THREE from 'three';
import { sceneBridge } from './glsl.js';

const VERT = /* glsl */`
uniform vec4 uPlace;   // bore, strength
varying vec2 vQ;
void main(){
  vQ = position.xy * 2.0;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 p = uPlace.xyz + right * vQ.x * 0.13 + vec3(0.0, 0.13 + vQ.y * 0.19, 0.0);
  gl_Position = uPlace.w < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAG = (b) => /* glsl */`
uniform highp sampler3D uNoise; uniform float uTime; uniform vec4 uPlace;
${b.fragment}
varying vec2 vQ;
void main(){
  float a = 0.0; vec3 col = vec3(0.0);
  ${b.on ? /* glsl */`
  if (cwOn > 0.5) {
    vec4 n = texture(uNoise, vec3(vQ.x * 0.35, vQ.y * 0.28 - uTime * 0.55, uTime * 0.22));
    float body = smoothstep(1.0, 0.25, length(vQ * vec2(1.0, 0.9)) + (n.g - 0.5) * 0.5);
    // Nothing bends right where the player is aiming.
    body *= smoothstep(0.02, 0.09, length((gl_FragCoord.xy - 0.5 * cwRes.xy) * cwRes.w));
    vec2 uv = gl_FragCoord.xy * cwRes.zw + (n.rb - 0.5) * vec2(0.010, 0.016) * body * uPlace.w;
    a = body * uPlace.w * 0.5;      // half of last frame: the bend cannot feed on itself
    col = min(textureLod(cwPrev, clamp(uv, 0.002, 0.998), 0.0).rgb, vec3(24.0)) * a;
  }` : ''}
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Shimmer {
  constructor(core, atlas, group) {
    this.place = new THREE.Vector4(0, -50, 0, 0);
    this.level = 0;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      name: 'vfx-shimmer', vertexShader: VERT, fragmentShader: FRAG(sceneBridge()),
      uniforms: { uTime: core.uniforms.uTime, uNoise: { value: atlas.noise }, uPlace: { value: this.place } },
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.name = 'vfx-shimmer'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 15;
    group.add(this.mesh);
  }

  /** `level` 0..1 eases in and out, so a vent or a weapon swap never makes it pop. */
  update(dt) { this.place.w += (this.level - this.place.w) * Math.min(1, dt * 4); }
}
