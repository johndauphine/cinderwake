/**
 * Smoke left along a known path, as one camera-facing strip: debris trails and the Deepline's line of condensate.
 * The path is ballistic and solved in the vertex shader. Each point widens and drifts from the moment the head passed it, and
 * the strip loses thickness evenly with its edge growing softer, so a trail thins into haze and never tears into shreds.
 */
import * as THREE from 'three';
import { RAMP, sceneBridge } from './glsl.js';
import { MAX_GLOWS } from './particles.js';

const COUNT = 40, STEPS = 36;

const VERT = (b) => /* glsl */`
${b.vertex}
attribute vec4 rFrom, rVel, rShape, rLook;   // origin + birth, velocity + gravity, (flight time, width, grown width, life), (shade, opacity, heat, seed)
uniform float uTime; uniform vec3 uSunDir, uSunCol, uSky, uGround;
uniform vec4 uGlowPos[${MAX_GLOWS}]; uniform vec3 uGlowCol[${MAX_GLOWS}];
varying vec2 vQ; varying vec3 vWear, vLitA, vLitB; varying float vViewZ; varying vec4 vFog;
vec3 grey(vec3 c, float keep){ return mix(vec3(dot(c, vec3(0.30, 0.55, 0.15))), c, keep); }
vec3 path(float s){ return rFrom.xyz + rVel.xyz * s - vec3(0.0, 0.5 * rVel.w * s * s, 0.0); }
void main(){
  float t = uTime - rFrom.w, head = clamp(t, 0.0, rShape.x), s = head * position.x, age = max(t - s, 0.0), u = age / rShape.w;
  vec3 vel = rVel.xyz - vec3(0.0, rVel.w * s, 0.0); float pace = length(rVel.xyz);
  float along = s * pace + rLook.w * 13.0;
  vec3 wander = vec3(sin(along * 1.3 + rLook.w * 9.0), sin(along * 0.9 + 2.0), cos(along * 1.1 + rLook.w * 5.0));
  vec3 p = path(s) + wander * 0.30 * (1.0 - exp(-age * 2.4)) * rShape.z / 0.4 + vec3(0.0, 0.10 * age, 0.0);
  vec3 eye = cameraPosition - p; float dist = length(eye); eye /= max(dist, 1e-3);
  vec3 side = cross(normalize(vel + vec3(1e-4)), eye); float sl = length(side); side /= max(sl, 1e-3);
  float w = mix(rShape.y, rShape.z, 1.0 - exp(-u * 3.0)) * (0.85 + 0.22 * sin(along * 1.7 + rLook.w * 20.0) + 0.16 * sin(along * 4.1));
  p += side * position.y * w;
  vQ = vec2(along, position.y);
  // Closed at both ends: soft at the head, and a soft start where it left the ground or the barrel.
  float ends = smoothstep(1.0, 0.94, position.x) * smoothstep(0.0, 0.05, position.x);
  vWear = vec3(u, rLook.y * ends * smoothstep(0.05, 0.35, sl) * smoothstep(0.2, 1.2, dist), rLook.z * exp(-age * 16.0 - t * 1.2) * ends);
  float sun = sunAt(p), back = max(-dot(eye, uSunDir), 0.0), lean = dot(side, uSunDir);
  vec3 amb = grey(mix(uGround, uSky, 0.62), 0.3) * 0.75, key = grey(uSunCol, 0.35) * sun;
  for (int j = 0; j < ${MAX_GLOWS}; j++) {
    if (uGlowPos[j].w <= 0.0) continue;
    vec3 d = uGlowPos[j].xyz - p; float q = dot(d, d), f = max(1.0 - q / (uGlowPos[j].w * uGlowPos[j].w), 0.0);
    vec3 c = grey(uGlowCol[j], 0.5) * f * f / (q + 0.5); amb += c / (1.0 + max(c.r, c.g) * 0.55) * 0.5;
  }
  // Light on either edge of the strip, blended across it in the fragment shader: that is what makes it look round.
  vLitA = rLook.x * (amb + key * (0.25 + 0.75 * max(lean, 0.0) + 0.25 * back));
  vLitB = rLook.x * (amb * 0.8 + key * (0.25 + 0.75 * max(-lean, 0.0) + 0.25 * back));
  vFog = fogAt(p);
  vec4 mv = viewMatrix * vec4(p, 1.0); vViewZ = mv.z; gl_Position = projectionMatrix * mv;
  if (t < 0.0 || t > rShape.x + rShape.w) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAG = (b) => /* glsl */`
uniform highp sampler3D uNoise; uniform float uTime;
${b.fragment}
${RAMP}
varying vec2 vQ; varying vec3 vWear, vLitA, vLitB; varying float vViewZ; varying vec4 vFog;
void main(){
  vec4 n = texture(uNoise, vec3(vQ.x * 0.16, vQ.y * 0.22 + vWear.x * 0.12, vWear.x * 0.25)), m = texture(uNoise, vec3(vQ.x * 0.52, vQ.y * 0.55, 0.4 + vWear.x * 0.5));
  float y = vQ.y + (n.g - 0.5) * (0.5 + 1.6 * vWear.x), body = 1.0 - 1.15 * abs(y), d = body + (n.r - 0.5) * 1.2 + (m.r - 0.5) * 0.8 - 0.15, rim = 1.0 - vQ.y * vQ.y, left = 1.0 - min(vWear.x, 1.0);
  float a = smoothstep(-0.9 * vWear.x, 0.5 + 0.9 * vWear.x, d) * rim * rim * left * left * vWear.y * softness(vViewZ, 0.12);
  vec3 hot = heatColor(vWear.z * clamp(d + 0.2, 0.0, 1.2)) * smoothstep(1.0, 0.6, abs(vQ.y));
  if (a + hot.r < 0.003) discard;
  vec3 lit = mix(vLitB, vLitA, clamp(0.5 + 0.55 * y, 0.0, 1.0)) * (0.62 + 0.75 * m.g) * mix(1.15, 0.75, smoothstep(0.2, 1.0, d));
  gl_FragColor = vec4((lit * a + hot) * vFog.a + vFog.rgb * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class RibbonPool {
  constructor(core, atlas, group) {
    const geo = this.geometry = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
    for (let i = 0; i <= STEPS; i++) {
      pos.push(i / STEPS, -1, 0, i / STEPS, 1, 0);
      if (i < STEPS) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    this.data = ['rFrom', 'rVel', 'rShape', 'rLook'].map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a;
    });
    this.next = 0; this.core = core; this.data[0].array.fill(-1e4);
    geo.instanceCount = COUNT;
    const b = sceneBridge();
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      name: 'vfx-ribbon', vertexShader: VERT(b), fragmentShader: FRAG(b), uniforms: { ...core.uniforms, uNoise: { value: atlas.noise } },
      side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    mesh.name = 'vfx-ribbon'; mesh.frustumCulled = false; mesh.renderOrder = 17;
    group.add(mesh);
  }

  /** Smoke behind something that leaves (x, y, z) at (vx, vy, vz) and flies for `flight` seconds. Widths are half widths. */
  add(x, y, z, vx, vy, vz, gravity, flight, w0, w1, life, shade, op, heat, seed) {
    const i = this.next++ % COUNT, [a, b, c, d] = this.data;
    a.setXYZW(i, x, y, z, this.core.now); b.setXYZW(i, vx, vy, vz, gravity); c.setXYZW(i, flight, w0, w1, life); d.setXYZW(i, shade, op, heat, seed);
    for (const q of this.data) q.needsUpdate = true;
  }

  clear() { for (let i = 0; i < COUNT; i++) this.data[0].setW(i, -1e4); this.data[0].needsUpdate = true; }
}
