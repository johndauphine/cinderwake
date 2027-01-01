/**
 * Rain that wraps around the camera, plus floor splashes. Both are evaluated entirely in the vertex shader. A small
 * float map of the arena (r = roof height, g = floor height) keeps sheltered ground dry.
 */
import * as THREE from 'three';
import { sceneBridge } from './glsl.js';
import { SPRITE } from './atlas.js';

const W = 96, H = 72, X0 = -40, Z0 = -30, CELL = 80 / W;
const OPEN = -1000;

const COMMON = /* glsl */`
attribute vec4 iSeed;
uniform float uTime, uAmount;
uniform sampler2D uCover;
uniform vec3 uSunDir, uSunCol, uSky, uWind, uCentre;
uniform vec2 uRes;
uniform vec4 uGlowPos[10]; uniform vec3 uGlowCol[10];
vec2 coverAt(vec2 xz){ return texture(uCover, (xz - vec2(${X0}.0, ${Z0}.0)) / vec2(80.0, 60.0)).rg; }
vec3 glowAt(vec3 p){
  vec3 c = vec3(0.0);
  for (int j = 0; j < 10; j++) { if (uGlowPos[j].w <= 0.0) continue; vec3 d = uGlowPos[j].xyz - p; float q = dot(d, d), w = max(1.0 - q / (uGlowPos[j].w * uGlowPos[j].w), 0.0); c += uGlowCol[j] * w * w / (q + 0.4); }
  return c;
}
/** Water is seen mostly by what is behind it, so it lights up looking toward the sun. */
vec3 waterLight(vec3 p, vec3 toCam){
  float f = max(dot(-toCam, uSunDir), 0.0);
  vec3 glint = glowAt(p); glint = mix(vec3(dot(glint, vec3(0.3, 0.5, 0.2))), glint, 0.55);
  return uSky * 0.55 + uSunCol * sunAt(p) * (0.05 + 0.55 * pow(f, 6.0)) + glint * 0.10 / (1.0 + dot(glint, vec3(0.05)));
}`;

const RAIN_VERT = (b) => /* glsl */`${b.vertex}
${COMMON}
varying vec2 vUv; flat varying vec4 vCol; flat varying vec4 vFog; varying float vViewZ;
void main(){
  vec3 box = vec3(24.0, 12.0, 24.0);
  float speed = 8.2 + 2.2 * iSeed.w;
  vec3 fall = vec3(uWind.x, -speed, uWind.z);
  vec3 q = iSeed.xyz * box + fall * uTime - uCentre;
  vec3 p = mod(q, box) - box * 0.5 + uCentre + vec3(0.0, 2.4, 0.0);
  vec2 cov = coverAt(p.xz);
  vec3 toCam = cameraPosition - p; float dist = length(toCam); toCam /= dist;
  vec3 dir = normalize(fall), side = normalize(cross(dir, toCam));
  float w = 0.0016 + 0.0010 * iSeed.w, px = w * projectionMatrix[1][1] * uRes.y / dist, dim = 1.0;
  if (px < 1.0) { dim = sqrt(px); w /= max(px, 0.05); }
  float len = speed * 0.021;
  vec3 wp = p + side * position.x * 2.0 * w + dir * position.y * len;
  float a = 0.60 * dim * smoothstep(0.5, 1.8, dist) * smoothstep(12.5, 8.0, dist);
  bool dry = p.y < cov.r || p.y < cov.g || iSeed.w > uAmount;
  vCol = vec4(waterLight(p, toCam), a);
  vFog = fogAt(p); vUv = position.xy + 0.5;
  vec4 mv = viewMatrix * vec4(wp, 1.0); vViewZ = mv.z;
  gl_Position = dry || a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}`;

const RAIN_FRAG = (b) => /* glsl */`${b.fragment}
varying vec2 vUv; flat varying vec4 vCol; flat varying vec4 vFog; varying float vViewZ;
void main(){
  float x = vUv.x * 2.0 - 1.0;
  float a = (1.0 - x * x) * smoothstep(0.0, 0.5, vUv.y) * smoothstep(1.0, 0.85, vUv.y) * vCol.a * softness(vViewZ, 0.08);
  gl_FragColor = vec4((vCol.rgb * vFog.a + vFog.rgb) * a, a * 0.45);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SPLASH_VERT = (b) => /* glsl */`${b.vertex}
${COMMON}
varying vec2 vUv; flat varying vec4 vCol; flat varying vec4 vFog; flat varying float vLayer; varying float vViewZ;
float h1(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  bool ring = iSeed.w > 0.62;
  float period = ring ? 0.55 : 0.30, k = uTime / period + iSeed.z * 17.0, id = floor(k), u = fract(k);
  vec2 h = vec2(h1(id * 1.37 + iSeed.x * 311.7), h1(id * 2.11 + iSeed.y * 571.3));
  // Denser near the camera, where they can be seen.
  float r = 11.0 * pow(h.x, 0.75), th = h.y * 6.2831853;
  vec3 p = vec3(uCentre.x + cos(th) * r, 0.0, uCentre.z + sin(th) * r);
  vec2 cov = coverAt(p.xz); p.y = cov.g + 0.004;
  float s = (ring ? mix(0.015, 0.10, sqrt(u)) : 0.034) * (0.45 + 0.9 * iSeed.y * iSeed.y);
  vec3 toCam = cameraPosition - p; float dist = length(toCam); toCam /= dist;
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  vec3 wp = ring ? p + vec3(position.x, 0.0, position.y) * 2.0 * s : p + side * position.x * 2.0 * s + vec3(0.0, (position.y + 0.44) * 2.0 * s, 0.0);
  float a = (ring ? 0.20 * (1.0 - u) : 0.42) * smoothstep(12.0, 5.0, dist) * smoothstep(0.3, 0.9, dist);
  bool dry = cov.r > p.y + 0.5 || iSeed.z > uAmount;
  vLayer = ring ? ${SPRITE.ripple.base}.0 : ${SPRITE.splash0.base}.0 + floor(iSeed.x * 4.0) * ${SPRITE.splash0.count}.0 + floor(u * ${SPRITE.splash0.count}.0);
  vCol = vec4(waterLight(p, toCam) * 1.3, a); vFog = fogAt(p); vUv = position.xy + 0.5;
  vec4 mv = viewMatrix * vec4(wp, 1.0); vViewZ = mv.z;
  gl_Position = dry || a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
}`;

const SPLASH_FRAG = /* glsl */`
uniform sampler2DArray uB;
varying vec2 vUv; flat varying vec4 vCol; flat varying vec4 vFog; flat varying float vLayer;
void main(){
  float a = texture(uB, vec3(vUv, vLayer)).a * vCol.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4((vCol.rgb * vFog.a + vFog.rgb) * a, a * 0.5);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Rain {
  constructor(core, atlas, rng, group, scale) {
    this.amount = 0;
    this.target = 0;
    this.data = new Float32Array(W * H * 4);
    for (let i = 0; i < W * H; i++) this.data[i * 4] = OPEN;
    this.map = new THREE.DataTexture(this.data, W, H, THREE.RGBAFormat, THREE.FloatType);
    this.map.minFilter = this.map.magFilter = THREE.NearestFilter;   // a blended roof edge would leak rain at half height
    this.map.needsUpdate = true;
    const u = core.uniforms, b = sceneBridge();
    this.uniforms = {
      uTime: u.uTime, uSunDir: u.uSunDir, uSunCol: u.uSunCol, uSky: u.uSky, uRes: u.uRes, uGlowPos: u.uGlowPos, uGlowCol: u.uGlowCol,
      uAmount: { value: 0 }, uCover: { value: this.map }, uWind: { value: new THREE.Vector3(1.5, 0, 0.9) }, uCentre: { value: new THREE.Vector3() },
      uB: { value: atlas.b },
    };
    const make = (name, count, vertexShader, fragmentShader) => {
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      const seeds = new Float32Array(count * 4);
      for (let i = 0; i < seeds.length; i++) seeds[i] = rng();
      geo.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seeds, 4));
      geo.instanceCount = 1;
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        name, vertexShader, fragmentShader, uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }));
      mesh.name = name; mesh.frustumCulled = false; mesh.renderOrder = 18; mesh.userData.full = count;
      group.add(mesh);
      return mesh;
    };
    this.streaks = make('vfx-rain', Math.round(15000 * scale), RAIN_VERT(b), RAIN_FRAG(b));
    this.splashes = make('vfx-splashes', Math.round(2200 * scale), SPLASH_VERT(b), SPLASH_FRAG);
  }

  /** roof(x, z) -> underside height, or null for open sky. floor(x, z) -> ground height. */
  setCover(roof, floor) {
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = X0 + (i + 0.5) * CELL, z = Z0 + (j + 0.5) * CELL, o = (j * W + i) * 4;
      const r = roof ? roof(x, z) : null;
      this.data[o] = r === null || r === undefined || r === false ? OPEN : r === true ? 9 : r;
      this.data[o + 1] = floor ? floor(x, z) || 0 : 0;
    }
    this.map.needsUpdate = true;
  }

  roofAt(x, z) {
    const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL);
    return i < 0 || j < 0 || i >= W || j >= H ? OPEN : this.data[(j * W + i) * 4];
  }

  update(dt, camera) {
    this.amount += (this.target - this.amount) * Math.min(1, dt * 0.8);
    this.uniforms.uAmount.value = this.amount;
    this.uniforms.uCentre.value.setFromMatrixPosition(camera.matrixWorld);
    const on = this.amount > 0.01;
    this.streaks.geometry.instanceCount = on ? this.streaks.userData.full : 1;
    this.splashes.geometry.instanceCount = on ? this.splashes.userData.full : 1;
  }
}
