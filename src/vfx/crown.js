/** Bullet impacts on standing water. One expanding wave, a torn sheet and its collapsing central jet. */
import * as THREE from 'three';
import { jetMesh, beadMesh, breakerMesh } from './splash.js';
import { sceneBridge } from './glsl.js';
import { WATER_LIGHT, WATER_SHADE } from './gates.js';

const CAP = 8, LIFE = 1.16, BREAKERS = 3, BREAK_LIFE = 2.65;
const vert = (b) => /* glsl */`${b.vertex}
${WATER_LIGHT}
attribute vec4 origin;
attribute vec3 form;
attribute vec2 sizeSeed;
attribute vec4 current;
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
  if (vPart < -0.5) {
    // Sweep the collision along the wall in the same direction as the spray.
    // y,z encode the overturned shape at the top of the flight. Unroll the lip
    // on the way up, then peel it off the face into streams under gravity.
    vec2 inland = current.xy, across = vec2(-inland.y, inland.x);
    float u = position.x, x = u * k;
    float age = max(0.0, t - max(u * current.z, 0.0) * 0.6 - 0.055);
    float f = 1.0 - 0.59 * pow(abs(u * 0.91 - current.w), 2.0);
    float speed = 10.23 * seed * sqrt(max(0.18, f)) * (1.0 + 0.078 * sin(x * 6.7));
    float height = max(0.0, age * (speed - 4.905 * age));
    float roll = smoothstep(0.08, 0.68, age);
    float fling = max(0.0, age - 0.62) * smoothstep(0.45, 1.0, h);
    y = form.y * height * 0.25 - 3.8 * fling * fling;
    centre = across * (form.x * k * 0.24 + 0.14 * sin(x * 3.9 + age * 4.0) * h)
      + inland * (form.z * roll + 0.72 * age * h + 1.3 * fling);
    vNormal = vec3(inland.x, normal.y, inland.y);
    fade = smoothstep(0.0, 0.35, height) * (1.0 - smoothstep(1.14, 1.84, age))
      * (1.0 - smoothstep(0.78, 0.99, abs(u)));
    vRadial = vec2(form.x, h);
    t = age;
    k = 1.0;
  } else if (vPart < 0.5) {
    // Only the affected area bends the reflection. Its slope is evaluated per fragment.
    r = min(1.36, t * 1.36 + 0.16) * h;
    float crest = r - 1.21 * t;
    float trail = r - 1.07 * (t - 0.38);
    y += (1.0 - smoothstep(0.43, 1.16, t)) * (0.017 * exp(-350.0 * crest * crest)
      + 0.013 * exp(-260.0 * trail * trail) * smoothstep(0.36, 0.50, t));
    fade = 1.0 - smoothstep(0.43, 1.16, t);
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
  if (vPart >= -0.5) vRadial = offset;
  vShape = vec3(h, t, fade);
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
  if (vPart < -0.5) {
    // The laminar underside reflects a narrow strip of sky. Shear at the
    // outer lip aerates it, breaking the sheet into separated falling ropes.
    float drift = h - t * 0.57;
    vec4 ribs = texture(uNoise, vec3(vRadial.x * 0.65 + n.g * 0.056, drift * 0.82, 0.21 * t));
    float veil = 0.57 * ribs.g + 0.28 * n.r + 0.15 * m.g;
    float breakUp = 0.077 * h + 0.30 * smoothstep(0.44, 1.30, t);
    float film = smoothstep(0.13, 0.39, veil - breakUp);
    float foam = smoothstep(0.46, 0.81, veil + h * h * 0.36 - 0.08 * n.g);
    vec3 face = normalize(cross(dFdx(vW), dFdy(vW)));
    face = normalize(face + (ribs.grb + n.rgb - 1.0) * 0.42);
    vec3 tilt = mat3(viewMatrix) * face;
    vec3 sky = (vAmb * 0.93 + vKey * 0.71);
    col = waterShade(vAmb, vKey, tilt.x, tilt.y, 0.91 - 0.82 * foam);
    col = mix(col * vec3(0.53, 0.81, 0.91), sky * (0.35 + 0.77 * m.r), foam * 0.85);
    col += sky * 0.37 * pow(1.0 - clamp(abs(dot(face, eye)), 0.0, 1.0), 3.0);
    alpha *= film * (0.72 + 0.26 * foam) * smoothstep(0.0, 0.08, h)
      * (1.0 - smoothstep(0.78 + 0.19 * ribs.b, 1.0, h)) * softness(vZ, 0.25);
    ${b.on ? 'col = cwApplyFog(col, vW, 1.0, 0.0);' : ''}
  } else if (vPart > 3.5) {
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
    // Two impulses: excavation, then collapse of the returning column. A shorter
    // capillary train follows each crest. The sign of the slope reverses across it.
    float r = length(vRadial);
    vec2 radial = vRadial / max(0.002, r);
    float d = r - 1.21 * t + (n.r - 0.5) * 0.031;
    float back = r - 1.07 * (t - 0.38) + 0.009 * (m.g - 0.5);
    float lead = exp(-abs(d) * 12.0) * sin(47.0 * d + 0.32)
      + 0.39 * exp(-abs(d + 0.162) * 13.0) * cos(57.0 * d);
    float closure = smoothstep(0.34, 0.48, t) * exp(-abs(back) * 9.0);
    float wake = (lead + 0.81 * closure * sin(48.0 * back - 0.35))
      * (0.37 + 1.05 * n.g) * (1.0 - 0.48 * smoothstep(0.28, 1.04, t));
    float pool = exp(-4.9 * r) * (1.0 - smoothstep(0.30, 0.86, t));
    float churn = smoothstep(0.21, 0.53, t) * (1.0 - smoothstep(0.53, 0.86, t));
    float jetFoot = sin(r * 28.0 - t * 15.0) * exp(-6.0 * r) * churn;
    float fleck = smoothstep(0.60, 0.72, m.g + 0.31 * (n.r - 0.5)) * pool;
    vec2 slope = radial * (wake + jetFoot) + (n.gb - 0.5) * pool * 0.77;
    vec3 waterN = normalize(vec3(slope.x, 1.0, slope.y));
    vec3 ray = reflect(-eye, waterN);
    // Angle the reflected scene through the wave in screen space. At low angles
    // a ripple shows a narrow streak of sky on one face and the dark bed on the other.
    vec3 turn = mat3(viewMatrix) * (ray - vec3(-eye.x, eye.y, -eye.z));
    vec2 bend = vec2(turn.x * 0.074, turn.y * 0.165);
    float sky = max(0.0, ray.y - eye.y) * (0.30 + 0.94 * n.g);
    float sun = pow(max(0.0, dot(ray, normalize(vec3(-0.38, 0.38, -0.97)))), 52.0);
    float fresnel = pow(1.0 - clamp(dot(eye, waterN), 0.0, 1.0), 3.0);
    vec3 light = vAmb + 0.57 * vKey;
    col = behind(bend) * mix(0.35, 1.08, smoothstep(-0.1, 0.65, ray.y));
    col += light * (0.36 * sky + 0.022 * fresnel + 0.39 * fleck + 0.016 * closure + sun * abs(wake) * 1.25);
    alpha *= (1.0 - smoothstep(0.87, 1.0, h)) * min(0.98, abs(wake) * 3.7 + pool * 1.48);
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
    const sections = [[0, 64, 24], [1, 112, 8]];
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
    geo.setAttribute('current', new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4));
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
    // The second pool shares the impact material. It draws only while there is
    // a wave in flight, with a separate instance for each stretch of wall.
    const skin = breakerMesh(), sheet = new THREE.InstancedBufferGeometry();
    const { normal, position, uv } = skin.attributes;
    const path = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
    for (let i = 0; i < uv.count; i++) path.setXYZ(i, uv.getX(i), uv.getY(i), -1);
    sheet.setIndex(skin.index);
    sheet.setAttribute('position', path);
    sheet.setAttribute('form', position);
    sheet.setAttribute('normal', normal);
    for (const [name, n] of [['origin', 4], ['current', 4], ['sizeSeed', 2]]) {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(BREAKERS * n), n);
      sheet.setAttribute(name, attr.setUsage(THREE.DynamicDrawUsage));
    }
    this.wave = new THREE.Mesh(sheet, mat);
    this.wave.name = 'vfx-wall-breaker'; this.wave.renderOrder = 5; this.wave.frustumCulled = false;
    this.core = core; this.clear(); group.add(this.mesh, this.wave);
  }
  clear() { this.mesh.geometry.instanceCount = this.wave.geometry.instanceCount = 0; }
  breaker(p, d, width, force, way, high) {
    const g = this.wave.geometry, a = g.attributes;
    let slot = g.instanceCount;
    if (slot < BREAKERS) g.instanceCount++;
    else {
      slot = 0;
      for (let j = 1; j < BREAKERS; j++) if (a.origin.getW(j) < a.origin.getW(slot)) slot = j;
    }
    a.origin.setXYZW(slot, p.x, p.y, p.z, this.core.now);
    a.current.setXYZW(slot, d.x, d.z, way, high);
    a.sizeSeed.setXY(slot, width, force);
    a.origin.needsUpdate = a.current.needsUpdate = a.sizeSeed.needsUpdate = true;
  }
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
    const sheet = this.wave.geometry, a = sheet.attributes;
    for (let i = sheet.instanceCount - 1; i >= 0; i--) {
      if (this.core.now - a.origin.getW(i) <= BREAK_LIFE) continue;
      const last = --sheet.instanceCount;
      if (i === last) continue;
      a.origin.copyAt(i, a.origin, last); a.current.copyAt(i, a.current, last); a.sizeSeed.copyAt(i, a.sizeSeed, last);
      a.origin.needsUpdate = a.current.needsUpdate = a.sizeSeed.needsUpdate = true;
    }
    const g = this.mesh.geometry;
    for (let i = g.instanceCount - 1; i >= 0; i--) {
      if (this.core.now - this.from.getW(i) <= LIFE) continue;
      const last = --g.instanceCount;
      if (i === last) continue;
      this.from.copyAt(i, this.from, last); this.shape.copyAt(i, this.shape, last);
      this.from.needsUpdate = this.shape.needsUpdate = true;
    }
  }
  dispose() { this.wave.geometry.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
