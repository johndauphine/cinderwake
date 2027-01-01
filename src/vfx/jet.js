/**
 * The Bellows' flame: one continuous cone of burning gas, marched through as a volume so it has no cards to come apart.
 * Local space: z runs along the jet from the nozzle. A swinging arm bends the cone, because gas keeps the direction it left
 * with. After the throat shuts, the tail runs out along the cone instead of the whole flame blinking off.
 * A camera inside the cone or beside it must see out: there the skin opens into separate licks round the hot core.
 * The meshes are always submitted, collapsed to nothing when idle, so the shader is built at load and never during play.
 */
import * as THREE from 'three';
import { RAMP, sceneBridge } from './glsl.js';

const COUNT = 3, SPEED = 15;
const REACH = 7.2;          // as far as the Bellows' fire bites
const WIDE = 1.9;

const VERT = /* glsl */`
uniform vec4 uRun; varying vec3 vP;
void main(){ vP = position; gl_Position = uRun.y - uRun.x < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FRAG = (b, steps) => /* glsl */`
uniform highp sampler3D uNoise; uniform float uTime;
uniform vec4 uRun;       // tail, head, reach, seed
uniform vec3 uEye, uUp, uBend; uniform mat4 uToWorld;
uniform float uInside;   // 1 with the camera in the flame, 0 from well outside
${b.fragment}
${RAMP}
varying vec3 vP;
/** x: thickness, y: temperature, z: distance from the axis in cone radii. t is the distance from the camera. */
vec3 flame(vec3 p, float t){
  float s = p.z, k = clamp(s / REACH_, 0.0, 1.0);
  p -= uBend * k * k + uUp * (0.55 * k * k);                 // swung by the arm, then lifted by its own heat
  float R = 0.09 + 0.24 * s - 0.008 * s * s, run = uTime * SPEED_;
  R *= 1.0 + 0.8 * smoothstep(uRun.z - 1.1, uRun.z - 0.3, s) * step(uRun.z, REACH_ - 0.2);   // spreads over whatever stops it
  float r = length(p.xy) / R;
  if (r > 1.9 || s > uRun.y + 1.6) return vec3(0.0, 0.0, r);
  vec3 q = vec3(p.xy / (0.55 + 0.20 * s), uRun.w);
  vec4 n = texture(uNoise, vec3(q.xy * 0.34, s * 0.13 - run * 0.10 + uRun.w));
  // Pressed smooth at the nozzle, torn further out.
  float rough = smoothstep(0.02, 0.45, k), f = 1.0 - r + (n.r - 0.5) * 2.1 * mix(0.10, 1.0, rough);
  if (f < -0.55) return vec3(0.0, 0.0, r);                  // the finer noise cannot bring it back
  vec4 m = texture(uNoise, vec3(q.xy * 0.95 + (n.gb - 0.5) * 0.30, s * 0.42 - run * 0.26));
  f += (m.r - 0.5) * 1.3 * mix(0.10, 1.0, rough);
  // Both ends are ragged: the front eats its way forward, and over the last third of the reach the cone breaks into tongues.
  float ragged = (n.g - 0.5) * 1.6 + (m.g - 0.5) * 0.6;
  f -= smoothstep(-1.4, 0.3, s - uRun.y + ragged) * 2.2 + smoothstep(0.9, -0.5, s - uRun.x + ragged) * step(0.01, uRun.x) * 2.2;
  f -= smoothstep(0.66, 1.04, k + ragged * 0.16) * 1.9;
  float open = uInside * mix(1.0, 0.75, smoothstep(3.0, 6.5, t)) * smoothstep(0.10, 0.55, r);
  f -= open * mix(1.6, 0.0, smoothstep(0.44, 0.58, m.g * 0.55 + n.b * 0.45));
  float d = smoothstep(0.0, 0.30, f) * step(0.0, s) * (1.0 - 0.40 * open) * smoothstep(0.8, 2.5, t);
  // White-amber along the axis near the throat, orange skin, dull red where it runs out.
  return vec3(d * mix(1.5, 0.8, k), 0.40 + 0.72 * smoothstep(0.05, 0.95, f) * (1.0 - 0.50 * k) + 0.28 * smoothstep(0.16, 0.0, k) - 0.16 * smoothstep(0.55, 1.0, k) + (m.b - 0.5) * 0.34 * rough - 0.14 * open, r);
}
void main(){
  vec3 dir = normalize(vP - uEye), inv = 1.0 / (dir + vec3(1e-5));
  vec3 lo = vec3(-${WIDE}, -${WIDE}, 0.0), hi = vec3(${WIDE}, ${WIDE}, uRun.z);
  vec3 t0 = (lo - uEye) * inv, t1 = (hi - uEye) * inv, a0 = min(t0, t1), a1 = max(t0, t1);
  float near = max(max(a0.x, max(a0.y, a0.z)), 0.8), far = min(a1.x, min(a1.y, a1.z));
  ${b.on ? /* glsl */`
  if (cwOn > 0.5) { float along = -(viewMatrix * uToWorld * vec4(dir, 0.0)).z; far = min(far, cwSceneDepth(gl_FragCoord.xy) / max(along, 1e-3)); }` : ''}
  // Only the stretch of the ray that passes the widest cone is worth walking.
  float A = dot(dir.xy, dir.xy) + 1e-5, mid = -dot(uEye.xy, dir.xy) / A, miss = dot(uEye.xy, uEye.xy) - mid * mid * A, span = sqrt(max(${WIDE} * ${WIDE} - miss, 0.0) / A);
  near = max(near, mid - span); far = min(far, mid + span);
  if (far <= near) discard;
  // Seen from inside, the flame fills the screen and is mostly gaps: longer steps, smoothed by the jitter.
  float count = mix(${steps}.0, ${steps}.0 * 0.58, uInside), ds = (far - near) / count, t = near + ds * ${b.on ? 'cwBlue(gl_FragCoord.xy, 5.0)' : '0.5'}, keep = 1.0, warm = 0.0;
  vec3 sum = vec3(0.0);
  for (float i = 0.0; i < count; i++) {
    vec3 f = flame(uEye + dir * t, t); warm = max(warm, smoothstep(1.7, 0.9, f.z));
    if (f.x > 0.002) {
      float gone = 1.0 - exp(-f.x * 6.5 * ds);
      sum += keep * gone * heatColor(f.y) * 0.95; keep *= 1.0 - gone;
      if (keep < 0.03) break;
    }
    t += ds;
  }
  float a = (1.0 - keep) * (0.70 + 0.30 * (1.0 - keep));
  ${b.on ? /* glsl */`
  if (cwOn > 0.5 && uInside * warm > 0.02) {
    // Hot air between the licks bends the picture, but never where the player is aiming. Half of last frame, so the
    // bend cannot feed on itself.
    vec2 off = (gl_FragCoord.xy - 0.5 * cwRes.xy) * cwRes.w;
    vec4 h = texture(uNoise, vec3(off * vec2(1.5, 1.1) - vec2(0.0, uTime * 0.7), uTime * 0.25));
    float w = (1.0 - a) * 0.5 * uInside * warm * smoothstep(0.03, 0.14, length(off));
    vec2 uv = clamp(gl_FragCoord.xy * cwRes.zw + (h.rb - 0.5) * vec2(0.012, 0.018), 0.002, 0.998);
    sum += min(textureLod(cwPrev, uv, 0.0).rgb, vec3(24.0)) * w; a += w;
  }` : ''}
  if (a < 0.004) discard;
  gl_FragColor = vec4(sum, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`.replaceAll('SPEED_', SPEED.toFixed(1)).replaceAll('REACH_', REACH.toFixed(1));

const Z = new THREE.Vector3(0, 0, 1), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

/** How far the eye is in the cone: 1 inside, falling to 0 about 2.8 m off its side and 3 m past its front. */
function nearness({ eye: { x, y, z }, run }) {
  const ss = THREE.MathUtils.smoothstep, s = THREE.MathUtils.clamp(z, 0, REACH), off = Math.hypot(x, y) - (0.09 + 0.24 * s - 0.008 * s * s);
  return (1 - ss(off, 0.9, 2.8)) * (1 - ss(z, run.y + 0.5, run.y + 3)) * ss(z, -0.2, 0.8);
}

export class JetPool {
  /** `clear(pos, dir, max)` returns how far the jet can travel before something solid stops it. */
  constructor(core, atlas, group, tier, clear) {
    this.clear = clear;
    const b = sceneBridge(), frag = FRAG(b, { low: 12, high: 26, ultra: 34 }[tier] || 26);
    const geo = new THREE.BoxGeometry(WIDE * 2, WIDE * 2, REACH).translate(0, 0, REACH / 2);
    this.jets = Array.from({ length: COUNT }, (_, i) => {
      const j = { owner: null, held: false, far: REACH, probe: 0, inside: { value: 0 }, run: new THREE.Vector4(0, 0, REACH, i * 0.37), dir: new THREE.Vector3(0, 0, 1), old: new THREE.Vector3(0, 0, 1),
        eye: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), bend: new THREE.Vector3() };
      const toWorld = { value: _m };
      const mesh = j.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        name: 'vfx-jet', vertexShader: VERT, fragmentShader: frag,
        uniforms: { uTime: core.uniforms.uTime, uNoise: { value: atlas.noise }, uRun: { value: j.run }, uEye: { value: j.eye }, uUp: { value: j.up }, uBend: { value: j.bend }, uToWorld: toWorld, uInside: j.inside },
        // Drawn from the inside faces and cut by scene depth in the shader, so standing in the flame still shows it.
        side: THREE.BackSide, depthTest: !b.on, depthWrite: false, transparent: true,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }));
      toWorld.value = mesh.matrixWorld;
      mesh.name = 'vfx-jet'; mesh.frustumCulled = false; mesh.renderOrder = 18;
      const inverse = new THREE.Matrix4();
      mesh.onBeforeRender = (r, s, camera) => { j.eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.copy(mesh.matrixWorld).invert()); j.inside.value = nearness(j); };
      group.add(mesh);
      return j;
    });
  }

  /** Called every frame by the source while its throat is open. Returns the jet, or null when all are busy. */
  hold(owner, pos, dir) {
    let j = this.jets.find((q) => q.owner === owner) || this.jets.find((q) => !q.owner && q.run.y <= q.run.x);
    if (!j) return null;
    if (j.owner !== owner) { j.owner = owner; j.run.x = j.run.y = 0; j.old.copy(dir); j.probe = 0; j.far = REACH; }
    j.held = true; j.dir.copy(dir); j.mesh.position.copy(pos);
    return j;
  }

  update(dt) {
    for (const j of this.jets) {
      const run = j.run;
      if (!j.held && run.y <= run.x) { j.owner = null; run.x = run.y = 0; continue; }
      if ((j.probe -= dt) <= 0) { j.probe = 0.12; j.far = Math.min(this.clear(j.mesh.position, j.dir, REACH) + 0.5, REACH); }
      run.z += (j.far - run.z) * Math.min(1, dt * 9);
      run.y = Math.min(run.y + SPEED * dt * (1 - 0.6 * run.y / REACH), run.z + 0.5);
      if (!j.held) { run.x += SPEED * dt; j.owner = null; }
      j.held = false;
      // Gas already in the air keeps its old heading: the far end trails a turning arm by about a third of a second.
      j.old.lerp(j.dir, Math.min(1, dt * 5)).normalize();
      j.mesh.quaternion.setFromUnitVectors(Z, j.dir); _q.copy(j.mesh.quaternion).invert();
      j.up.set(0, 1, 0).applyQuaternion(_q); j.up.z = 0;
      j.bend.copy(j.old).sub(j.dir).multiplyScalar(run.z).applyQuaternion(_q); j.bend.z = 0; j.bend.clampLength(0, 1.1);
    }
  }

  reset() { for (const j of this.jets) { j.owner = null; j.held = false; j.run.x = j.run.y = 0; } }
}
