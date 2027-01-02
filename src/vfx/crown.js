/** Bullet impacts on standing water. One expanding wave, a torn sheet and its collapsing central jet. */
import * as THREE from 'three';
import { jetMesh, beadMesh } from './splash.js';
import { sceneBridge } from './glsl.js';
import { WATER_LIGHT, WATER_SHADE } from './gates.js';

const CAP = 8, LIFE = 1.16;
const vert = (b) => /* glsl */`${b.vertex}
${WATER_LIGHT}
attribute vec4 origin;
attribute vec3 form;
attribute vec2 sizeSeed;
uniform float uTime;
varying vec3 vW, vAmb, vKey, vShape, vNormal;
varying vec2 vRadial;
varying float vZ;
flat varying float vPart;
void main() {
  float t = max(0.0, uTime - origin.w), seed = sizeSeed.y, k = sizeSeed.x;
  float a = position.x + seed, h = position.y;
  vec2 dir = vec2(cos(a), sin(a));
  float r = 0.0, y = 0.004, fade = 1.0;
  vPart = position.z;
  vec2 centre = vec2(0.0);
  vNormal = vec3(dir.x, 0.0, dir.y);
  if (vPart < 0.5) {
    // Only the affected area bends the reflection. Its slope is evaluated per fragment.
    r = min(1.36, t * 1.36 + 0.16) * h;
    fade = 1.0 - smoothstep(0.32, 1.16, t);
  } else if (vPart < 1.5) {
    // A low, spreading film folds back under its rim, then ruptures. Taller
    // ligaments follow the open seams instead of stretching a triangular fan.
    float bulge = sin(4.0 * a + seed) + 0.68 * cos(7.0 * a - 0.3) + 0.42 * sin(10.0 * a);
    float lobe = 0.5 + 0.5 * sin(12.0 * a + bulge);
    float v = 1.49 + 0.22 * bulge + 0.28 * lobe;
    float lift = max(0.0, t * (v - 4.905 * t));
    float flare = 0.39 + 0.22 * sin(6.0 * a + h * 2.0);
    y += lift * h * (1.0 + 0.19 * lobe);
    r = 0.040 + 0.21 * (1.0 - exp(-5.5 * t)) + 0.05 * bulge * t
      + flare * lift * h * h + 0.072 * pow(1.0 - h, 3.0)
      + 0.012 * sin(h * 8.0 + a * 4.0 + seed) * h;
    vNormal.y = (0.216 * (1.0 - h) * (1.0 - h) - 2.0 * h * flare * lift) / max(0.03, lift);
    fade = smoothstep(0.0, 0.07, lift);
  } else if (vPart < 2.5) {
    // Compress the fluted return jet from its base. Its terminal bead
    // separates under inertia as the column withdraws into the pool.
    float age = max(0.0, t - 0.077);
    float lift = max(0.0, age * (2.29 - 4.905 * age));
    float elongation = max(0.04, lift / 0.266);
    float twist = seed + 0.24 * age;
    mat2 turn = mat2(cos(twist), sin(twist), -sin(twist), cos(twist));
    float width = (0.82 + 0.17 * elongation) * (1.0 - smoothstep(0.155, 0.44, age) * 0.78 * h);
    y += form.y * elongation;
    centre = turn * form.xz * width;
    centre += vec2(cos(seed), sin(seed)) * h * (0.16 * age - 0.02);
    vec2 side = turn * normal.xz;
    vNormal = vec3(side.x, normal.y * width / elongation, side.y);
    fade = smoothstep(0.0, 0.083, lift) * (1.0 - smoothstep(0.30, 0.48, age));
  } else {
    // The last two beads separate vertically from the jet. For the others
    // stretching along velocity aligns their tips with their actual paths.
    float id = floor((vPart - 3.0) * 0.5);
    bool head = id >= 14.0;
    float phi = head ? seed : id * 2.399963 + seed;
    float speed = head ? 0.17 : 0.72 + 0.27 * cos(phi * 3.0 + id);
    float up = head ? (id < 14.5 ? 2.65 : 2.32) : 2.27 + 0.50 * sin(id * 11.73 + seed) + 0.14 * cos(phi * 5.0);
    float land = up / 4.905;
    float age = head ? t - 0.077 : t - 0.045 - 0.019 * sin(id * 9.52);
    float root = head ? 0.0 : 0.087;
    vec2 ray = vec2(cos(phi), sin(phi));
    vPart -= 2.0 * id;
    if (vPart < 3.5) {
      float flight = clamp(age, 0.0, land);
      vec3 v = vec3(ray.x * speed, up - 9.81 * flight, ray.y * speed);
      vec3 axis = normalize(v);
      vec3 left = vec3(ray.y, 0.0, -ray.x);
      vec3 across = cross(left, axis);
      mat3 basis = mat3(left, axis, across);
      float radius = head ? (id < 14.5 ? 0.014 : 0.007) : 0.0064 + 0.0028 * sin(7.4 * id);
      float tail = head ? 0.0 : (1.0 - smoothstep(0.08, 0.23, age)) * flight;
      float stretch = 1.0 + 0.23 * dot(v, v) + 38.0 * tail;
      vec3 scale = vec3(inversesqrt(stretch), stretch, inversesqrt(stretch));
      vec3 drop = basis * (form * scale) * radius;
      centre = ray * (root + speed * flight) + drop.xz;
      y += max(0.0, flight * (up - 4.905 * flight)) + drop.y;
      vNormal = basis * (normal / scale);
      fade = (head ? smoothstep(0.069, 0.148, age) : smoothstep(0.0, 0.066, age))
        * (1.0 - smoothstep(land - 0.018, land, age));
    } else {
      float since = max(0.0, age - land);
      centre = ray * (root + speed * land);
      r = (0.011 + since * 0.54) * h;
      fade = smoothstep(0.0, 0.04, since) * (1.0 - smoothstep(0.04, 0.34, since));
    }
    if (fade == 0.0) { r = 0.0; y = 0.0; centre = vec2(0.0); }
  }
  vec2 offset = centre + dir * r;
  vW = origin.xyz + k * vec3(offset.x, y, offset.y);
  vRadial = offset; vShape = vec3(h, t, fade);
  waterLight(vW, normalize(vNormal), vAmb, vKey);
  vec4 eye = viewMatrix * vec4(vW, 1.0);
  vZ = eye.z; gl_Position = projectionMatrix * eye;
}`;

const frag = (b) => /* glsl */`${b.fragment}
${WATER_SHADE(b)}
uniform highp sampler3D uNoise;
varying vec3 vW, vAmb, vKey, vShape, vNormal;
varying vec2 vRadial;
varying float vZ;
flat varying float vPart;
void main() {
  float h = vShape.x, t = vShape.y;
  vec3 N = normalize(vNormal);
  vec3 eye = normalize(cameraPosition - vW);
  vec4 n = texture(uNoise, vec3(vRadial * 2.6, h * 0.29 - t * 0.64));
  vec4 m = texture(uNoise, vec3(vRadial * 8.5 + n.gb * 0.29, h * 0.91 - t));
  vec3 col;
  float alpha = vShape.z;
  if (vPart > 3.5) {
    // Outgoing capillary waves from the larger drops.
    float wave = h + (n.r - 0.5) * 0.12;
    float ripple = sin((wave - 0.61) * 16.0) * smoothstep(0.25, 0.70, wave)
      * (1.0 - smoothstep(0.72, 0.98, h));
    vec2 slope = (mat3(viewMatrix) * N).xy;
    float glint = smoothstep(0.32, 0.85, abs(slope.x + 0.52 * slope.y) + 0.8 * (m.r - 0.5));
    col = behind((slope + vec2(0.0, 0.45)) * ripple * 0.029) * (1.0 + 0.39 * ripple)
      + (vAmb + 0.56 * vKey) * max(0.0, ripple) * (0.017 + 0.21 * glint) * (0.77 + 0.56 * slope.x);
    alpha *= abs(ripple) * (0.39 + 0.53 * glint);
  } else if (vPart > 2.5) {
    float cap = pow(max(dot(N, normalize(eye + vec3(-0.3, 0.95, 0.32))), 0.0), 15.0);
    vec2 slope = (mat3(viewMatrix) * N).xy;
    col = behind(slope * 0.016) * 0.88 + (vAmb + vKey) * (0.20 + cap * 2.5 + max(0.0, -N.y) * 0.42);
    col += vAmb * (0.64 * pow(max(0.0, 1.0 - abs(dot(N, eye))), 2.0));
    alpha *= gl_FrontFacing ? 0.93 : 0.26;
  } else if (vPart < 0.5) {
    float r = length(vRadial), d = r - 1.18 * t + 0.036 * (n.r - 0.5);
    float crest = exp(-abs(d) * 15.0) * sin(37.0 * d) + 0.37 * exp(-abs(d + 0.18) * 14.0) * cos(46.0 * d);
    crest *= (0.72 + 0.53 * n.g) * (1.0 - smoothstep(0.28, 1.05, t) * 0.56);
    float disturbed = exp(-r * 5.2) * (1.0 - smoothstep(0.33, 0.8, t));
    float bubble = smoothstep(0.42, 0.68, m.g + 0.35 * (n.r - 0.5)) * disturbed;
    vec2 slope = vRadial / max(0.01, r) * crest + (n.gb - 0.5) * disturbed;
    vec3 bend = mat3(viewMatrix) * vec3(slope.x, -0.44 * crest, slope.y);
    col = behind(bend.xy * 0.087) * (1.0 + 0.47 * crest);
    // A moving reflection catches the key on one side of a wave. The trough falls into shade.
    vec2 facing = (mat3(viewMatrix) * vec3(slope.x, 0.0, slope.y)).xy;
    float glint = max(0.0, dot(facing, vec2(0.48, -1.35)) + (m.g - 0.5) * abs(crest));
    col += (vAmb + 0.5 * vKey) * (0.47 * glint + 0.038 * abs(crest) + 0.21 * bubble);
    alpha *= min(0.94, 2.0 * abs(crest) + 2.2 * disturbed) * (1.0 - smoothstep(0.87, 1.0, h));
  } else {
    float jet = step(1.5, vPart);
    float torn = n.r * 0.54 + m.g * 0.46 - 0.23 * h - 0.48 * max(0.0, t - 0.13);
    float film = smoothstep(0.21, 0.40, torn + jet * (0.12 + 0.06 * (1.0 - h)));
    film = mix(film, 0.90 + 0.1 * m.r, jet);
    vec3 normal = normalize(N + ((n.rgb - 0.5) * 1.65 + (m.rgb - 0.5) * 0.78) * (1.0 - 0.58 * jet));
    if (dot(normal, eye) < 0.0) normal = -normal;
    float glint = pow(max(0.0, 1.0 - dot(normal, eye)), 3.0);
    float froth = smoothstep(0.34, 0.69, m.r + 0.24 * h - 0.15 * jet);
    vec2 slope = (mat3(viewMatrix) * normal).xy;
    col = waterShade(vAmb, vKey, slope.x, slope.y, 0.94 - 0.52 * froth);
    float cap = pow(max(dot(normal, normalize(eye + vec3(-0.36, 0.82, 0.4))), 0.0), 45.0);
    col = mix(col, behind(slope * 0.037), 0.38 * (1.0 - glint));
    col += (vAmb + 0.58 * vKey) * (0.51 * glint + 0.31 * froth + cap * 2.75) * (0.38 + m.g);
    alpha *= (0.23 + 0.47 * film + 0.2 * glint) * film * softness(vZ, 0.043)
      * mix(1.0 - smoothstep(0.87 + 0.1 * n.g, 1.0, h), gl_FrontFacing ? 1.0 : 0.28, jet);
    ${b.on ? 'col = cwApplyFog(col, vW, 1.0, 0.0);' : ''}
  }
  if (alpha < 0.006) discard;
  gl_FragColor = vec4(col * alpha, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class ImpactWater {
  constructor(core, group) {
    const geo = new THREE.InstancedBufferGeometry(), verts = [], indices = [];
    const sections = [[0, 40, 2], [1, 112, 8]];
    for (let i = 0; i < 16; i++) sections.push([4 + 2 * i, 16, 1]);
    for (const [part, sides, rows] of sections) {
      const start = verts.length / 3;
      for (let j = 0; j <= rows; j++) for (let i = 0; i < sides; i++) {
        verts.push(2 * Math.PI * i / sides, j / rows, part);
        if (j === rows) continue;
        const a = start + j * sides + i, b = start + j * sides + (i + 1) % sides;
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
    // Sheets use polar coordinates. The returning jet and beads also
    // carry their sculpted rest positions and normals in the same draw.
    const forms = new Array(verts.length).fill(0), normals = new Array(verts.length).fill(0);
    function attach(part, mesh) {
      const { position, normal } = mesh.attributes, start = verts.length / 3;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        verts.push(Math.atan2(z, x), part === 2 ? Math.max(0, y / 0.264) : 0, part);
        forms.push(x, y, z);
        normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      }
      for (const i of mesh.index.array) indices.push(start + i);
    }
    const bead = beadMesh(), jet = jetMesh();
    attach(2, jet);
    for (let i = 0; i < 16; i++) attach(3 + 2 * i, bead);
    bead.dispose();
    jet.dispose();
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('form', new THREE.Float32BufferAttribute(forms, 3));
    geo.setIndex(indices);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    this.from = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 2), 2);
    geo.setAttribute('origin', this.from.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('sizeSeed', this.shape.setUsage(THREE.DynamicDrawUsage));
    const b = sceneBridge();
    const mat = new THREE.ShaderMaterial({
      name: 'vfx-impact-water', uniforms: core.uniforms, vertexShader: vert(b), fragmentShader: frag(b),
      transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'vfx-impact-water'; this.mesh.renderOrder = 6; this.mesh.frustumCulled = false;
    this.core = core; this.clear(); group.add(this.mesh);
  }
  clear() { this.mesh.geometry.instanceCount = 0; }
  add(x, y, z, size) {
    const geo = this.mesh.geometry;
    let i = geo.instanceCount;
    if (i === CAP) {
      i = 0;
      for (let j = 1; j < CAP; j++) if (this.from.getW(j) < this.from.getW(i)) i = j;
    } else geo.instanceCount++;
    const t = this.core.now;
    this.from.setXYZW(i, x, y, z, t);
    this.shape.setXY(i, Math.min(1.35, Math.max(0.25, size)), (x * 6.5 + z * 4.3 + t * 5.2) % 6.283);
    this.from.needsUpdate = this.shape.needsUpdate = true;
  }
  update() {
    const g = this.mesh.geometry;
    for (let i = g.instanceCount - 1; i >= 0; i--) {
      if (this.core.now - this.from.getW(i) <= LIFE) continue;
      const last = --g.instanceCount;
      if (i === last) continue;
      this.from.copyAt(i, this.from, last); this.shape.copyAt(i, this.shape, last);
      this.from.needsUpdate = this.shape.needsUpdate = true;
    }
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
