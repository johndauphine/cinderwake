/**
 * Storm-dusk sky. Cloud shapes come from one tiling noise texture baked on the GPU at start-up, so the visible sky
 * costs about twenty texture reads per pixel. The same shader, with foundry walls painted over the lower band,
 * is captured once for the image-based lighting.
 */
import * as THREE from 'three';
import { pass } from './passes.js';

const bake = () => pass(/* glsl */`
varying vec2 vUv;
vec2 h2(vec2 p) { uvec2 q = uvec2(ivec2(p) + 4096); q = q * 1664525u + 1013904223u; q.x += q.y * 1664525u; q.y += q.x * 1664525u;
  q ^= q >> 16u; q.x += q.y * 1664525u; q.y += q.x * 1664525u; q ^= q >> 16u; return vec2(q & 65535u) / 65535.0; }
float grad(vec2 p, float per, float k) {
  vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float r[4];
  for (int n = 0; n < 4; n++) { vec2 o = vec2(n & 1, n >> 1);
    float a = h2(mod(i + o, per) + k * 57.0).x * 6.2831853; r[n] = dot(vec2(cos(a), sin(a)), f - o); }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y);
}
float cell(vec2 p, float per, float k) {
  vec2 i = floor(p), f = p - i; float d = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), g = o + h2(mod(i + o, per) + k * 31.0) - f; d = min(d, dot(g, g)); }
  return 1.0 - sqrt(d);
}
float fbm(vec2 p, float per, float k) { float s = 0.0, a = 0.5; for (int i = 0; i < 7; i++) { s += a * grad(p * per, per, k + float(i)); per *= 2.0; a *= 0.53; } return s; }
float billow(vec2 p, float per, float k) { float s = 0.0, a = 0.5, w = 0.0; for (int i = 0; i < 5; i++) { s += a * cell(p * per, per, k + float(i)); w += a; per *= 2.0; a *= 0.5; } return s / w; }
void main() {
  gl_FragColor = vec4(fbm(vUv, 4.0, 1.0) * 0.9 + 0.5, billow(vUv, 5.0, 3.0), fbm(vUv, 6.0, 9.0) * 0.9 + 0.5, fbm(vUv, 9.0, 17.0) * 0.9 + 0.5);
}`);

// The arena's stone reflects only about 3% of the light, so shaded cover needs a strong fill to keep its shape.
const FILL = 2.1;

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = (modelMatrix * vec4(position, 0.0)).xyz;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * vDir, 1.0);
  gl_Position = p.xyww;
}`;

const FRAG = /* glsl */`
uniform sampler2D tCloud;
uniform vec3 uSun, uSunCol;
uniform float uT, uWalls, uStorm;
varying vec3 vDir;
const vec3 ZENITH = vec3(0.034, 0.060, 0.074), MID = vec3(0.080, 0.128, 0.148), PEACH = vec3(1.05, 0.46, 0.20);

vec4 cl(vec2 p) { return texture2D(tCloud, p); }
float deck(vec2 p, float bias) {
  vec2 q = p + (cl(p * 0.43 + 0.31).rb - 0.5) * 0.16;
  float a = cl(q).r, b = cl(q * 2.3 + 0.17).g, c = cl(q * 5.1 + 0.6).b;
  return a * 0.95 + (b - 0.45) * 0.42 + (c - 0.5) * 0.16 + bias;
}
void main() {
  vec3 d = normalize(vDir);
  float y = d.y, up = max(y, 0.0), toSun = max(dot(d, uSun), 0.0);
  vec2 sh = normalize(uSun.xz + 1e-5), dh = normalize(d.xz + 1e-5);
  float az = dot(sh, dh) * 0.5 + 0.5, az2 = az * az;

  // Clear air behind the storm: a warm break low towards the sun, cold teal everywhere else.
  vec3 air = mix(MID, ZENITH, smoothstep(0.0, 0.55, up));
  float band = exp(-up * 13.0) * (0.10 + 0.90 * az2 * az2 * az);
  air = mix(air, PEACH, clamp(band, 0.0, 1.0) * 0.92);
  air += vec3(1.0, 0.72, 0.42) * exp(-up * 26.0) * az2 * az2 * az * 0.85;
  air += uSunCol * (pow(toSun, 900.0) * 3.0 + pow(toSun, 90.0) * 0.12 + pow(toSun, 12.0) * 0.025);
  vec3 col = air;

  float fadeH = smoothstep(0.005, 0.07, y);
  if (y > 0.002) {
    vec2 wind = vec2(0.0011, 0.0006) * uT;
    // High veil, lit from below by the break.
    vec2 ph = d.xz / (y + 0.16) * 0.10 + wind * 0.5;
    float veil = smoothstep(0.42, 0.86, deck(ph, 0.02)) * fadeH;
    vec3 veilCol = mix(vec3(0.14, 0.19, 0.21), vec3(1.0, 0.50, 0.27), clamp(az2 * az2 * exp(-up * 7.0), 0.0, 1.0));
    col = mix(col, veilCol, veil * 0.55);

    // Main storm deck. A second density sample towards the sun gives each mass a lit and a dark side.
    vec2 p = d.xz / (y + 0.075) * 0.115 + wind;
    float open = 0.30 * az2 * az2 * exp(-up * 9.0); // the break
    float n = deck(p, uStorm - open), t = smoothstep(0.38, 0.62, n);
    vec2 ls = sh * 0.020;
    float n1 = deck(p + ls, uStorm - open), n2 = deck(p + ls * 2.8, uStorm - open);
    float lit = clamp(0.5 + (n - n1) * 3.2 + (n - n2) * 1.7, 0.0, 1.0);
    float thick = smoothstep(0.45, 0.98, n);
    float warm = clamp(az2 * az * (0.05 + 0.95 * exp(-up * 7.5)), 0.0, 1.0);
    vec3 shade = mix(vec3(0.052, 0.078, 0.092), vec3(0.020, 0.031, 0.040), thick);
    vec3 glow = mix(vec3(0.150, 0.205, 0.225), vec3(1.25, 0.53, 0.25), warm);
    vec3 body = shade + glow * lit * lit * mix(0.95, 0.40, thick);
    body += uSunCol * pow(toSun, 7.0) * (1.0 - thick) * t * 0.05; // silver lining
    col = mix(col, body, t * fadeH);

    // Rain curtains hang under the deck away from the break.
    float ang = atan(d.z, d.x);
    float curtain = smoothstep(0.50, 0.78, cl(vec2(ang * 0.55, 0.31 + uT * 0.0004)).r) * smoothstep(0.34, 0.05, y);
    float streak = 0.72 + 0.56 * cl(vec2(ang * 5.0 + y * 0.35, y * 0.22 + uT * 0.002)).b;
    col = mix(col, mix(vec3(0.050, 0.076, 0.088), vec3(0.42, 0.24, 0.16), az2 * az) * streak, curtain * 0.62 * (1.0 - 0.65 * az2));

    // Low scud, darker and faster.
    vec2 s = d.xz / (y + 0.045) * 0.21 + wind * 3.5;
    float scud = smoothstep(0.58, 0.88, deck(s, -0.02)) * smoothstep(0.015, 0.16, y);
    col = mix(col, vec3(0.027, 0.040, 0.050) + glow * 0.06, scud * 0.66);
  }

  // Sea below the horizon for anyone who looks past the world mesh.
  vec3 sea = mix(vec3(0.018, 0.030, 0.036), PEACH * 0.30, az2 * az2 * exp(y * 7.0));
  col = mix(sea, col, smoothstep(-0.012, 0.004, y));

  if (uWalls > 0.5) {
    // Lighting capture only: basalt walls close off the horizon except at the broken seaward side.
    float gap = smoothstep(0.35, 0.8, -dh.y);
    float wall = (1.0 - gap) * (1.0 - smoothstep(0.16, 0.34, y));
    // Brighter than bare stone: they stand for wet walls and paving passing on light from the sky and the sunlit floor.
    vec3 stone = vec3(0.112, 0.120, 0.124) + vec3(0.30, 0.095, 0.022) * pow(max(sin(atan(d.z, d.x) * 3.0 + 0.7), 0.0), 6.0) * smoothstep(-0.15, 0.05, y) * smoothstep(0.28, 0.05, y);
    // Walls and paving opposite the sun stand in full light and throw it back. That is what models the near side of cover.
    float facing = smoothstep(-0.1, 0.9, -dot(sh, dh));
    stone += vec3(0.34, 0.245, 0.170) * facing;
    col = mix(col, stone, wall);
    col = mix(col, vec3(0.130, 0.106, 0.086) + vec3(0.130, 0.095, 0.066) * facing + sea * 0.35, smoothstep(0.02, -0.12, y));
    // The overcast itself fills the shade from above, which is what gives unlit shapes their form.
    col += vec3(0.080, 0.102, 0.114) * smoothstep(0.15, 0.75, y);
  }
  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(60.0)), 1.0);
}`;

export async function createSky(ctx, blit, shaders) {
  const { renderer, scene } = ctx;
  const rt = new THREE.WebGLRenderTarget(1024, 1024, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
  });
  rt.texture.anisotropy = 8;
  const b = bake();
  const clouds = () => blit(b, rt);
  shaders.rehearse(clouds);
  await shaders.ready();
  clouds();
  b.dispose();

  const uniforms = {
    tCloud: { value: rt.texture }, uSun: { value: new THREE.Vector3(0, 0.3, -1).normalize() },
    uSunCol: { value: new THREE.Color(1, 0.62, 0.36) }, uT: { value: 0 }, uWalls: { value: 0 }, uStorm: { value: 0.035 },
  };
  const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.BackSide, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1e6; // after every other opaque surface, so hidden sky costs nothing
  mesh.userData.cwNoPrepass = true;
  scene.add(mesh);
  // Systems that look for a background find one; it is only the clear colour.
  scene.background = new THREE.Color(0x0b1114);

  let env = null;
  async function capture() {
    const pm = new THREE.PMREMGenerator(renderer);
    const s = new THREE.Scene();
    const m = new THREE.Mesh(mesh.geometry, material);
    m.frustumCulled = false;
    s.add(m);
    const shoot = () => {
      uniforms.uWalls.value = 1;
      try { return pm.fromScene(s, 0, 0.1, 10, { size: 256 }); } finally { uniforms.uWalls.value = 0; }
    };
    let next = null;
    shaders.rehearse(() => shoot().dispose());
    await shaders.ready();
    next = shoot();
    scene.environment = next.texture;
    scene.environmentIntensity = FILL;
    env?.dispose();
    env = next;
    pm.dispose();
  }
  return {
    mesh, uniforms, capture,
    sync(sun, t) {
      uniforms.uSun.value.copy(sun);
      uniforms.uT.value = t;
    },
  };
}
