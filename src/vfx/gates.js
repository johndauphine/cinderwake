/**
 * The two big standing effects of the arena: water falling through a sluice gate and the flames in a kiln chamber.
 * One draw call per gate, culled like any mesh. Local space: x across the opening, y up from its sill, +z into the arena.
 */
import * as THREE from 'three';
import { RAMP, sceneBridge } from './glsl.js';
import { MAX_GLOWS } from './particles.js';

// ---- falling water -------------------------------------------------------------------------------------------------

const WATER_VERT = (b) => /* glsl */`${b.vertex}
attribute vec4 aLayer;            // start depth, outward speed, seed, half width; half width < 0 marks the foam at the foot
uniform float uTime, uDrop;
uniform vec3 uSunDir, uSunCol, uSky, uGround;
uniform vec4 uGlowPos[${MAX_GLOWS}]; uniform vec3 uGlowCol[${MAX_GLOWS}];
uniform highp sampler3D uNoise;
varying vec3 vW, vAmb, vKey; varying vec2 vX; varying float vTau, vRise; flat varying vec4 vLayer;
void main(){
  vec3 p; float w = abs(aLayer.w);
  if (aLayer.w > 0.0) {
    // Ballistic sheet. tau is the moment this parcel left the lip, so any pattern in tau falls and stretches as water does.
    float d = uv.y * uDrop, tf = (sqrt(0.36 + 19.62 * d) - 0.6) / 9.81;
    vTau = uTime - tf; vRise = 0.0;
    float sway = textureLod(uNoise, vec3(uv.x * w * 0.22, vTau * 0.35, aLayer.z), 0.0).r - 0.5;
    p = vec3(uv.x * w * (1.0 + 0.05 * tf), uDrop - d, aLayer.x + (aLayer.y + sway * 0.9) * tf);
  } else {
    // Churned ridge where it lands: heaves and collapses, spreading outward.
    float s = uv.y, x = uv.x * w;
    vec4 n = textureLod(uNoise, vec3(x * 0.42, s * 0.40 - uTime * 0.32, uTime * 0.21 + aLayer.z), 0.0);
    float swell = smoothstep(0.0, 0.22, s) * pow(1.0 - s, 1.5) * smoothstep(1.0, 0.8, abs(uv.x));
    vTau = uTime; vRise = swell * (0.35 + 1.5 * n.g);
    p = vec3(x, 0.03 + vRise * 0.21, aLayer.x + s * aLayer.y + (n.r - 0.5) * 0.3);
  }
  vX = vec2(uv.x * w, uv.y); vLayer = aLayer;
  vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz;
  vAmb = mix(uGround, uSky, 0.72);
  vKey = uSunCol * sunAt(wp.xyz) * (0.35 + 0.4 * abs(dot(normalize(mat3(modelMatrix) * vec3(0.0, 0.3, 1.0)), uSunDir)));
  for (int j = 0; j < ${MAX_GLOWS}; j++) {
    if (uGlowPos[j].w <= 0.0) continue;
    vec3 d = uGlowPos[j].xyz - vW; float q = dot(d, d), r = uGlowPos[j].w, f = max(1.0 - q / (r * r), 0.0);
    vec3 c = uGlowCol[j] * f * f / (q + 0.6);
    vKey += c / (1.0 + max(c.r, c.g) * 0.5) * 0.5;
  }
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FRAG = (b) => /* glsl */`
uniform highp sampler3D uNoise; uniform float uTime, uDrop;
${b.fragment}
varying vec3 vW, vAmb, vKey; varying vec2 vX; varying float vTau, vRise; flat varying vec4 vLayer;
float film(vec2 q, out vec4 n, out vec4 m){
  n = texture(uNoise, vec3(q.x * 1.05, q.y * 1.15, vLayer.z));
  m = texture(uNoise, vec3(q.x * 3.9 + n.b * 0.16, q.y * 2.3, vLayer.z + 0.37));
  return (n.r - 0.5) * 1.5 + (m.r - 0.5) * 0.8;
}
void main(){
  vec4 n, m, n1, m1; float a, foam, slope, lift;
  if (vLayer.w > 0.0) {
    float k = vX.y; vec2 q = vec2(vX.x, vTau);
    float h = film(q, n, m), hx = film(q + vec2(0.022, 0.0), n1, m1), ht = film(q + vec2(0.0, 0.012), n1, m1);
    // Slow surges: whole armfuls of water arrive together, then the sheet thins.
    float surge = texture(uNoise, vec3(q.x * 0.24, q.y * 0.55, vLayer.z + 0.7)).r - 0.5;
    h += surge * 1.9;
    // A solid lip that tears into ropes and gaps on the way down.
    float tear = mix(-1.0, -0.40, smoothstep(0.0, 0.9, k)) + (vLayer.y - 0.45) * mix(0.15, 1.05, k);
    a = smoothstep(tear - 0.05, tear + 0.20, h);
    float rag = vLayer.w - abs(vX.x) + (n.g - 0.66) * (0.20 + 0.95 * k) + (m.g - 0.5) * 0.12 * k;
    a *= smoothstep(0.0, 0.07, rag);
    a *= 1.0 - smoothstep(0.92 + (m.r - 0.5) * 0.25, 1.02, k + (n.g - 0.5) * 0.10);
    foam = clamp(smoothstep(0.05, 0.9, k) * 0.50 + smoothstep(0.54, 0.80, m.g) * (0.25 + 0.6 * k) + smoothstep(0.22, 0.0, h - tear) * 0.35, 0.0, 1.0);
    slope = clamp((hx - h + surge * 1.9) * 3.2, -1.0, 1.0); lift = clamp((ht - h + surge * 1.9) * 2.4, -1.0, 1.0);
    a *= mix(0.70, 0.96, foam);
  } else {
    float s = vX.y; vec2 q = vec2(vX.x, s * abs(vLayer.y) - uTime * 0.55);
    n = texture(uNoise, vec3(q * 0.55, uTime * 0.30)); m = texture(uNoise, vec3(q * 2.3 + n.rb * 0.45, uTime * 0.60));
    n1 = texture(uNoise, vec3((q + vec2(0.03, 0.0)) * 2.3 + n.rb * 0.45, uTime * 0.60));
    float body = m.b * 0.75 + n.r * 0.55 + vRise * 0.45;
    float edge = smoothstep(0.0, 0.16, s) * (1.0 - s) * smoothstep(0.0, 0.35, -vLayer.w - abs(vX.x));
    a = smoothstep(0.92 - edge * 0.75, 1.18 - edge * 0.55, body + 0.18) * smoothstep(0.0, 0.12, edge) * 0.92;
    foam = clamp(0.70 + (m.b - 0.5) * 1.4 + (n.r - 0.5) * 0.8, 0.0, 1.0);
    slope = clamp((n1.b - m.b) * 4.0, -1.0, 1.0); lift = (m.b - 0.5) * 1.6;
  }
  a *= softness((viewMatrix * vec4(vW, 1.0)).z, 0.10);
  if (a < 0.004) discard;
  // Aerated water scatters like milk; clear water is dark with a tight highlight off its ribs.
  float shade = 0.62 + 0.38 * slope + 0.30 * lift;
  vec3 lit = vAmb * (0.55 + 0.25 * lift) + vKey * max(shade, 0.08);
  vec3 col = mix(vec3(0.05, 0.085, 0.085), vec3(0.82, 0.88, 0.87), foam * (0.35 + 0.65 * foam)) * lit;
  col += (vKey * 0.9 + vAmb * 0.7) * pow(clamp(0.5 + 0.5 * slope + 0.25 * lift, 0.0, 1.0), 7.0) * (1.0 - foam * 0.7) * 0.6;
  gl_FragColor = vec4(cwFogOver(col, vW) * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Sheets from back to front, then the foam ridge: index order is draw order for anyone standing in the arena. */
function waterGeometry(half) {
  const uv = [], layer = [], idx = [];
  const grid = (nx, ny, l) => {
    const base = uv.length / 2;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { uv.push((i / nx) * 2 - 1, j / ny); layer.push(...l); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, c = a + nx + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  };
  grid(20, 14, [-0.62, 0.45, 0.13, half]);
  grid(20, 14, [-0.28, 0.70, 0.49, half * 0.97]);
  grid(20, 14, [0.02, 0.95, 0.83, half * 0.92]);
  grid(40, 12, [-0.15, 1.7, 0.29, -half * 1.04]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((uv.length / 2) * 3), 3));   // built in the shader
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aLayer', new THREE.Float32BufferAttribute(layer, 4));
  g.setIndex(idx);
  return g;
}

// ---- kiln fire -------------------------------------------------------------------------------------------------------

const FIRE_VERT = /* glsl */`
varying vec3 vP;
void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FIRE_FRAG = (b, steps) => /* glsl */`
uniform highp sampler3D uNoise; uniform float uTime; uniform vec3 uMin, uMax, uEye; uniform float uSeed;
${b.fragment}
${RAMP}
varying vec3 vP;
/** x: how much flame, y: temperature. */
vec2 flame(vec3 p){
  float deep = (uMax.z - p.z) / (uMax.z - uMin.z);
  p.y -= 0.12 + 0.42 * deep;            // the coals are banked up towards the back
  if (p.y < 0.0) return vec2(0.0);
  float t = uTime + uSeed * 7.0;
  vec3 warp = texture(uNoise, vec3(p.x * 0.16, p.y * 0.13 - t * 0.20, p.z * 0.16 + uSeed)).rgb - 0.5;
  vec3 q = p + warp * vec3(0.9, 0.3, 0.9) * (0.25 + p.y * 0.5);
  vec4 n = texture(uNoise, vec3(q.x * 0.52, q.y * 0.20 - t * 0.50, q.z * 0.52 + uSeed));
  vec4 m = texture(uNoise, vec3(q.x * 1.35, q.y * 0.55 - t * 1.15, q.z * 1.35));
  // Each patch of the bed burns to its own height.
  float tall = 1.1 + 3.0 * texture(uNoise, vec3(p.x * 0.21, t * 0.045, p.z * 0.21 + 0.5)).g;
  float h = p.y / tall, wall = smoothstep(0.0, 0.30, min(p.x - uMin.x, uMax.x - p.x));
  float f = (n.r - 0.5) * 2.7 + (m.r - 0.5) * 1.1 + 0.24 - h * 0.90 - (1.0 - wall) * 0.4 - smoothstep(0.16, 0.0, deep) * 0.5;
  // Clear just above the bed, hottest a little higher, dull red at the torn tips.
  float d = smoothstep(0.0, 0.30, f) * smoothstep(0.02, 0.35, p.y);
  // Only the thick heart of a tongue runs amber; its skin and tip stay deep orange to red.
  return vec2(d, 0.42 + 0.52 * smoothstep(0.10, 0.95, f) - 0.16 * smoothstep(0.2, 0.9, h) + (m.b - 0.5) * 0.30);
}
void main(){
  vec3 dir = vP - uEye; float len = length(dir); dir /= len;
  vec3 inv = 1.0 / (dir + vec3(1e-5)), t0 = (uMin - uEye) * inv, t1 = (uMax - uEye) * inv, hi = max(t0, t1);
  float near = len, far = min(hi.x, min(hi.y, hi.z));
  ${b.on ? /* glsl */`
  if (cwOn > 0.5) {
    // The scene clips the fire, so it fills whatever chamber is built behind the bars.
    float along = -(viewMatrix * modelMatrixF * vec4(dir, 0.0)).z;
    far = min(far, cwSceneDepth(gl_FragCoord.xy) / max(along, 1e-3));
  }` : ''}
  if (far <= near) discard;

  float ds = (far - near) / float(${steps}), t = near + ds * ${b.on ? 'cwBlue(gl_FragCoord.xy, 3.0)' : '0.5'}, keep = 1.0;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${steps}; i++) {
    vec2 f = flame(uEye + dir * t);
    if (f.x > 0.002) {
      // Thick enough that near tongues hide far ones: that occlusion is what gives the fire its depth.
      float gone = 1.0 - exp(-f.x * 2.8 * ds);
      sum += keep * gone * heatColor(f.y) * 0.85; keep *= 1.0 - gone;
      if (keep < 0.03) break;
    }
    t += ds;
  }
  // Flame gives light more than it blocks it, so it never reads as smoke against hot brick.
  float a = (1.0 - keep) * 0.6;
  if (a < 0.004) discard;
  gl_FragColor = vec4(sum, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- assembly ----------------------------------------------------------------------------------------------------------

export class Gates {
  constructor(core, atlas, group, tier) {
    this.group = group;
    this.spots = [];
    this.shared = { ...core.uniforms, uNoise: { value: atlas.noise } };
    const b = this.bridge = sceneBridge();
    this.fogOver = b.on ? 'vec3 cwFogOver(vec3 c, vec3 p){ return cwApplyFog(c, p, 1.0, 0.0); }' : 'vec3 cwFogOver(vec3 c, vec3 p){ return c; }';
    this.steps = { low: 10, high: 26, ultra: 34 }[tier] || 26;
  }

  material(name, vertexShader, fragmentShader, uniforms, side) {
    return new THREE.ShaderMaterial({
      name, vertexShader, fragmentShader, uniforms: { ...this.shared, ...uniforms }, side, forceSinglePass: true,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
  }

  place(mesh, o, order) {
    mesh.position.copy(o.pos); mesh.rotation.y = o.yaw || 0; mesh.renderOrder = order;
    this.group.add(mesh);
    return mesh;
  }

  /** Water dropping `h` metres through an opening `w` wide. `pos` is the middle of the sill. */
  water({ pos, yaw, w, h }) {
    const g = waterGeometry(w / 2);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h / 2, 0.4), Math.hypot(w / 2 + 0.4, h / 2 + 0.4, 1.6));
    const mesh = new THREE.Mesh(g, this.material('vfx-water', WATER_VERT(this.bridge), WATER_FRAG({ ...this.bridge, fragment: `${this.bridge.fragment}\n${this.fogOver}` }),
      { uDrop: { value: h } }, THREE.DoubleSide));
    mesh.name = 'vfx-water';
    return this.place(mesh, { pos, yaw }, 4);
  }

  /** Fire bed `w` wide and `h` tall, from `front` back to `back` (local z). */
  fire({ pos, yaw, w, h, front, back, seed = 0 }) {
    const min = new THREE.Vector3(-w / 2, 0, back), max = new THREE.Vector3(w / 2, h, front), size = max.clone().sub(min);
    const g = new THREE.BoxGeometry(size.x, size.y, size.z).translate(0, h / 2, (front + back) / 2);
    const eye = new THREE.Vector3(), toWorld = { value: new THREE.Matrix4() };
    const frag = FIRE_FRAG(this.bridge, this.steps).replace('uniform float uSeed;', 'uniform float uSeed; uniform mat4 modelMatrixF;');
    const mesh = new THREE.Mesh(g, this.material('vfx-kilnfire', FIRE_VERT, frag,
      { uMin: { value: min }, uMax: { value: max }, uEye: { value: eye }, uSeed: { value: seed }, modelMatrixF: toWorld }, THREE.FrontSide));
    mesh.name = 'vfx-kilnfire';
    const inverse = new THREE.Matrix4();
    mesh.onBeforeRender = (r, s, camera) => {
      toWorld.value.copy(mesh.matrixWorld);
      eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
    };
    return this.place(mesh, { pos, yaw }, 3);
  }

  /** Fills the gates of the arena. The world's own water cards are switched off; its kiln chambers are kept. */
  adopt(world, list, wall, onWall) {
    const falls = world.group.getObjectByName('falls');
    if (falls) falls.visible = false;
    list.forEach((g, i) => {
      const w = wall[g.wall], [x, z] = onWall(w, g.at, 0), pos = new THREE.Vector3(x, g.y, z);
      this.spots.push(pos);
      // The gate leaf hides the top 0.6 m of a sluice opening; a kiln's fire stays behind the mouth of its chamber, which is wider than the opening.
      if (g.kind === 'sluice') this.water({ pos, yaw: w.yaw, w: g.w - 0.12, h: g.h - 0.45 });
      else this.fire({ pos, yaw: w.yaw, w: g.w + 0.8, h: g.h + 0.4, front: -g.depth - 0.04, back: -g.depth - 2.45, seed: 0.31 * i });
    });
  }

  /** True for fire and steam sources standing in a gate, where these meshes and the spray already do the job. */
  covers(source) {
    if (source.kind !== 'fire' && source.kind !== 'steam') return false;
    return this.spots.some((p) => Math.hypot(p.x - source.pos.x, p.z - source.pos.z) < 5 && (source.kind === 'fire' || Math.hypot(p.x - source.pos.x, p.z - source.pos.z) < 2.2));
  }
}
