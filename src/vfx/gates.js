/**
 * The two big standing effects of the arena: water falling through a sluice gate and the flames in a kiln chamber.
 * One draw call per gate, culled like any mesh. Local space: x across the opening, y up from its sill, +z into the arena.
 */
import * as THREE from 'three';
import { RAMP, sceneBridge } from './glsl.js';
import { MAX_GLOWS } from './particles.js';

// ---- falling water -------------------------------------------------------------------------------------------------

/** Light on water, per vertex. Needs the bridge's vertex code and the shared uniforms. */
export const WATER_LIGHT = /* glsl */`
uniform vec3 uSunDir, uSunCol, uSky, uGround;
uniform vec4 uGlowPos[${MAX_GLOWS}]; uniform vec3 uGlowCol[${MAX_GLOWS}];
void waterLight(vec3 p, vec3 normal, out vec3 amb, out vec3 key){
  amb = mix(uGround, uSky, 0.72); key = uSunCol * sunAt(p) * (0.35 + 0.4 * abs(dot(normal, uSunDir)));
  for (int j = 0; j < ${MAX_GLOWS}; j++) {
    if (uGlowPos[j].w <= 0.0) continue;
    vec3 d = uGlowPos[j].xyz - p; float q = dot(d, d), r = uGlowPos[j].w, f = max(1.0 - q / (r * r), 0.0);
    vec3 c = uGlowCol[j] * f * f / (q + 0.6);
    key += c / (1.0 + max(c.r, c.g) * 0.5) * 0.5;
  }
}`;
/** Aerated water scatters like milk. Clear water shows what is behind it, bent and darkened, under a tight highlight. */
export const WATER_SHADE = (b) => /* glsl */`
/** What lies behind, bent by the surface: last frame at half size, which is blurred enough to hide that it is a frame old. */
vec3 behind(vec2 bend){
  vec3 seen = vec3(0.02, 0.03, 0.03);
  ${b.on ? 'if (cwOn > 0.5) { vec2 uv = clamp(gl_FragCoord.xy * cwRes.zw + bend, vec2(0.004), vec2(0.996)); seen = min(textureLod(cwPrev, uv, 1.0).rgb, vec3(4.0)); }' : ''}
  return seen;
}
vec3 waterShade(vec3 amb, vec3 key, float slope, float lift, float clear){
  vec3 sun = mix(vec3(dot(key, vec3(0.3, 0.55, 0.15))), key, 0.55), sky = mix(vec3(dot(amb, vec3(0.3, 0.55, 0.15))), amb, 0.5);
  float shade = 0.60 + 0.34 * slope + 0.30 * lift, edgeOn = pow(clamp(0.18 + 0.8 * abs(slope) + 0.25 * abs(lift), 0.0, 1.0), 1.6);
  vec3 white = vec3(0.60, 0.66, 0.66) * (sky * (0.70 + 0.5 * lift) + sun * max(shade, 0.08) * 0.7);
  vec3 glass = behind(vec2(slope, lift) * 0.028) * vec3(0.46, 0.58, 0.57) + sky * (0.04 + 0.55 * edgeOn);
  glass += (sun * 1.1 + sky * 0.8) * pow(clamp(0.5 + 0.5 * slope + 0.30 * lift, 0.0, 1.0), 6.0) * 0.42;
  return mix(white, glass, clear);
}`;

const WATER_VERT = (b) => /* glsl */`${b.vertex}
${WATER_LIGHT}
attribute vec4 aLayer;            // start depth, outward speed, seed, half width; half width < 0 marks the foam at the foot
uniform float uTime, uDrop;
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
  waterLight(vW, normalize(mat3(modelMatrix) * vec3(0.0, 0.3, 1.0)), vAmb, vKey);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FRAG = (b) => /* glsl */`
uniform highp sampler3D uNoise; uniform float uTime, uDrop;
${b.fragment}
${WATER_SHADE(b)}
varying vec3 vW, vAmb, vKey; varying vec2 vX; varying float vTau, vRise; flat varying vec4 vLayer;
/** Two scales of surface. The broad one left the lip with the water and stretches as it falls; the finer one scrolls at the
 *  mean speed of the fall, skewed by the first, so the sheet folds and clumps instead of combing into straight lines. */
float film(vec2 q, float down, out vec4 n, out vec4 m){
  n = texture(uNoise, vec3(q.x * 0.62, q.y * 0.50, vLayer.z));
  m = texture(uNoise, vec3(q.x * 1.45 + (n.b - 0.5) * 0.60, down * 0.30 - uTime * 1.15 + (n.g - 0.5) * 0.35, vLayer.z + 0.37));
  return (n.r - 0.5) * 1.5 + (m.r - 0.5) * 1.1;
}
void main(){
  vec4 n, m, n1, m1; float a, foam, slope, lift, clear = 0.0;
  if (vLayer.w > 0.0) {
    float k = vX.y, down = k * uDrop; vec2 q = vec2(vX.x, vTau);
    float h = film(q, down, n, m), hx = film(q + vec2(0.05, 0.0), down, n1, m1), ht = film(q + vec2(0.0, 0.03), down - 0.10, n1, m1);
    // Slow surges: whole armfuls of water arrive together, then the sheet thins.
    float surge = texture(uNoise, vec3(q.x * 0.24, q.y * 0.55, vLayer.z + 0.7)).r - 0.5, lip = smoothstep(0.34, 0.04, k);
    // An unbroken lip that tears into folds and gaps on the way down.
    float body = h + surge * 1.9, tear = mix(-1.6, -0.42, smoothstep(0.05, 0.9, k)) + (vLayer.y - 0.45) * mix(0.0, 1.05, k);
    a = smoothstep(tear - 0.05, tear + 0.30, body);
    float rag = vLayer.w - abs(vX.x) + (n.g - 0.66) * (0.10 + 0.95 * k) + (m.g - 0.5) * 0.16 * k;
    a *= smoothstep(0.0, 0.10, rag);
    a *= 1.0 - smoothstep(0.92 + (m.r - 0.5) * 0.25, 1.02, k + (n.g - 0.5) * 0.10);
    // Air gets in where the sheet is torn or folded, in clumps that grow on the way down.
    float clump = smoothstep(0.58, 0.80, n.g * 0.50 + m.g * 0.60 + 0.16 * k);
    foam = clamp((clump * (0.20 + 0.70 * k) + smoothstep(0.30, 0.0, body - tear) * 0.30 * k + smoothstep(0.78, 1.0, k) * 0.40) * (1.0 - lip), 0.0, 1.0);
    slope = clamp((hx - h) * 2.2 * (1.0 - 0.6 * lip), -1.0, 1.0); lift = clamp((ht - h) * 2.0, -1.0, 1.0);
    clear = 1.0 - foam;
  } else {
    float s = vX.y; vec2 q = vec2(vX.x, s * abs(vLayer.y) - uTime * 0.55);
    n = texture(uNoise, vec3(q * 0.55, uTime * 0.30)); m = texture(uNoise, vec3(q * 1.7 + n.rb * 0.55, uTime * 0.60));
    n1 = texture(uNoise, vec3((q + vec2(0.04, 0.0)) * 1.7 + n.rb * 0.55, uTime * 0.60));
    float body = m.b * 0.95 + n.r * 0.80 - 0.26 + vRise * 0.30;
    float edge = smoothstep(0.0, 0.16, s) * (1.0 - s) * smoothstep(0.0, 0.8, -vLayer.w - abs(vX.x) + (n.g - 0.5) * 0.9);
    a = smoothstep(0.92 - edge * 0.75, 1.18 - edge * 0.55, body + 0.18) * smoothstep(0.0, 0.35, edge) * 0.72;
    foam = clamp(0.70 + (m.b - 0.5) * 1.4 + (n.r - 0.5) * 0.8, 0.0, 1.0);
    slope = clamp((n1.b - m.b) * 4.0, -1.0, 1.0); lift = (m.b - 0.5) * 1.6;
  }
  a *= softness((viewMatrix * vec4(vW, 1.0)).z, 0.10);
  if (a < 0.004) discard;
  vec3 col = waterShade(vAmb, vKey, slope, lift, clear);
  gl_FragColor = vec4(mix(cwFogOver(col, vW), col, clear * 0.5) * a, a);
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
  float f = (n.r - 0.5) * 2.7 + (m.r - 0.5) * 1.1 + 0.40 - h * 0.95 - (1.0 - wall) * 0.4 - smoothstep(0.16, 0.0, deep) * 0.5;
  // Every tongue starts in the coals: a continuous skirt of flame at the bed, torn only higher up.
  float foot = smoothstep(0.40, 0.0, p.y); f += foot * 0.55;
  float d = smoothstep(0.0, 0.24, f) * smoothstep(0.0, 0.05, p.y);
  // White-amber heart low in the tongue, deep orange skin, dull red tips.
  return vec2(d, 0.44 + 0.66 * smoothstep(0.10, 0.90, f) * (1.0 - 0.45 * smoothstep(0.1, 0.8, h)) + 0.16 * foot - 0.18 * smoothstep(0.3, 0.9, h) + (m.b - 0.5) * 0.30);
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
      float gone = 1.0 - exp(-f.x * 7.0 * ds);
      sum += keep * gone * heatColor(f.y) * 0.85; keep *= 1.0 - gone;
      if (keep < 0.03) break;
    }
    t += ds;
  }
  // Thick fire hides the wall behind it; only its thin edges let brick through.
  float a = (1.0 - keep) * (0.75 + 0.25 * (1.0 - keep));
  if (a < 0.004) discard;
  gl_FragColor = vec4(sum, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- assembly ----------------------------------------------------------------------------------------------------------

export class Gates {
  constructor(core, atlas, group, tier) {
    this.group = group;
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

  /** Fills the gates of the arena: water in the sluices, fire in the kiln chambers the world has built. */
  adopt(list, wall, onWall) {
    list.forEach((g, i) => {
      const w = wall[g.wall], [x, z] = onWall(w, g.at, 0), pos = new THREE.Vector3(x, g.y, z);
      // The gate leaf hides the top 0.6 m of a sluice opening; a kiln's fire stays behind the mouth of its chamber, which is wider than the opening.
      if (g.kind === 'sluice') this.water({ pos, yaw: w.yaw, w: g.w - 0.12, h: g.h - 0.45 });
      else this.fire({ pos, yaw: w.yaw, w: g.w + 0.8, h: g.h + 0.4, front: -g.depth - 0.04, back: -g.depth - 2.45, seed: 0.31 * i });
    });
  }
}
