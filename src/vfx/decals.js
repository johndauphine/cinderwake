/**
 * Decals as "2x modulate": the framebuffer is multiplied by 0..2, so a mark can darken or brighten and keeps the
 * lighting, shadows and wetness already on the surface. Relief comes from comparing the sun on the dented normal with
 * the sun on the flat one. With scene depth they are true box projections; without it, flat quads.
 */
import * as THREE from 'three';
import { sceneBridge } from './glsl.js';
import { DECAL } from './atlas.js';

const STRIDE = 16;

const VERT = /* glsl */`
attribute vec4 cPos, cNrm, cLife, cMisc;
uniform float uTime;
flat varying vec3 vC, vT, vB, vN;
flat varying vec4 vInfo;   // size, depth, layer, fade
varying vec2 vUv;
void main(){
  float t = uTime - cLife.x;
  float fade = t < 0.0 ? 0.0 : 1.0 - smoothstep(cLife.y - cLife.z, cLife.y, t);
  vec3 n = cNrm.xyz, ref = abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 t0 = normalize(cross(ref, n)), b0 = cross(n, t0);
  float c = cos(cMisc.y), s = sin(cMisc.y);
  vC = cPos.xyz; vN = n; vT = t0 * c + b0 * s; vB = b0 * c - t0 * s;
  // Fresh marks pop to size in two frames.
  float size = cPos.w * mix(0.6, 1.0, smoothstep(0.0, 0.033, t + 0.01));
  vInfo = vec4(size, cNrm.w, cMisc.x, fade * cMisc.z);
  vUv = position.xy + 0.5;
  #ifdef BOXED
  float z = position.z * 2.0 * cNrm.w;
  #else
  float z = 0.012;
  #endif
  vec3 wp = cPos.xyz + (vT * position.x + vB * position.y) * size + n * z;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  if (fade <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const frag = (bridge) => /* glsl */`
uniform sampler2DArray uTex;
uniform vec3 uSunDir; uniform float uSunRatio;
${bridge.fragment}
flat varying vec3 vC, vT, vB, vN;
flat varying vec4 vInfo;
varying vec2 vUv;
void main(){
  vec2 uv = vUv; float edge = 1.0;
  #ifdef BOXED
    vec3 ray = cwViewPos(vec4(gl_FragCoord.xy, 0.5, 1.0));
    vec3 wp = (cwInvView * vec4(ray * (cwSceneDepth(gl_FragCoord.xy) / -ray.z), 1.0)).xyz;
    vec3 d = wp - vC;
    vec3 q = vec3(dot(d, vT) / vInfo.x, dot(d, vB) / vInfo.x, dot(d, vN));
    // Only surfaces that face the same way: stops marks smearing over anything standing in the box.
    vec3 gn = normalize(cross(dFdx(wp), dFdy(wp)));
    if (abs(q.x) > 0.5 || abs(q.y) > 0.5 || abs(q.z) > vInfo.y) discard;
    edge = smoothstep(0.45, 0.7, abs(dot(gn, vN))) * smoothstep(vInfo.y, vInfo.y * 0.6, abs(q.z));
    uv = q.xy + 0.5;
  #endif
  vec4 m = texture(uTex, vec3(uv, vInfo.z));
  vec2 g = (m.rg - 0.5) * 6.0;
  vec3 n = normalize(vN - (vT * -g.x + vB * -g.y));
  float flatL = 0.55 + uSunRatio * max(dot(vN, uSunDir), 0.0) + 0.35 * vN.y;
  float bentL = 0.55 + uSunRatio * max(dot(n, uSunDir), 0.0) + 0.35 * n.y;
  float relief = clamp(bentL / max(flatL, 0.2), 0.35, 1.9);
  float k = clamp(m.b * 2.0 * relief, 0.03, 2.0);
  gl_FragColor = vec4(vec3(mix(1.0, k, m.a * vInfo.w * edge) * 0.5), 1.0);
}`;

export class DecalPool {
  constructor(atlas, shared, rng, group, capacity = 160) {
    this.cap = capacity; this.head = 0; this.rng = rng; this.now = 0; this.until = 0;
    this.lo = Infinity; this.hi = -1; this.range = { start: 0, count: 0 };
    const box = sceneBridge().on ? new THREE.BoxGeometry(1, 1, 1) : new THREE.PlaneGeometry(1, 1), geo = this.geo = new THREE.InstancedBufferGeometry();
    geo.index = box.index; geo.setAttribute('position', box.attributes.position);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * STRIDE), STRIDE, 1);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    ['cPos', 'cNrm', 'cLife', 'cMisc'].forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    geo.instanceCount = 1;
    this.uniforms = {
      uTex: { value: atlas.decals }, uTime: { value: 0 }, uSunDir: shared.uSunDir, uSunRatio: { value: 1.6 },
    };
    const bridge = sceneBridge();
    // Boxes draw their back faces with the depth test off, so they still work with the camera inside.
    this.material = new THREE.ShaderMaterial({
      defines: bridge.on ? { BOXED: 1 } : {},
      name: 'vfx-decals', vertexShader: VERT, fragmentShader: frag(bridge), uniforms: this.uniforms,
      transparent: true, depthWrite: false, depthTest: !bridge.on, side: bridge.on ? THREE.BackSide : THREE.FrontSide,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'vfx-decals';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    group.add(this.mesh);
  }

  add(x, y, z, nx, ny, nz, kind, size, life = 25, strength = 1, depth = 0.12) {
    const spec = DECAL[kind] || DECAL.stone, a = this.buf.array, R = this.rng;
    // A caller may report the hit and ask for its mark separately; the second request replaces the first
    // but never shrinks it.
    const prev = ((this.head + this.cap - 1) % this.cap) * STRIDE;
    const again = a[prev + 8] === Math.fround(this.now) && Math.abs(a[prev] - x) + Math.abs(a[prev + 1] - y) + Math.abs(a[prev + 2] - z) < 0.02;
    const i = again ? prev / STRIDE : this.head;
    if (!again) this.head = (i + 1) % this.cap;
    if (again) { size = Math.max(size, a[prev + 3]); life = Math.max(life, a[prev + 9]); }
    let o = i * STRIDE;
    a[o++] = x; a[o++] = y; a[o++] = z; a[o++] = size;
    a[o++] = nx; a[o++] = ny; a[o++] = nz; a[o++] = depth;
    a[o++] = this.now; a[o++] = life; a[o++] = Math.min(4, life * 0.4); a[o++] = 0;
    a[o++] = spec.base + Math.floor(R() * spec.count); a[o++] = R() * 6.2832; a[o++] = strength; a[o++] = 0;
    if (i < this.lo) this.lo = i;
    if (i > this.hi) this.hi = i;
    if (this.geo.instanceCount < i + 1) this.geo.instanceCount = i + 1;
    this.until = Math.max(this.until, this.now + life);
  }

  flush(now) {
    this.now = now;
    this.uniforms.uTime.value = now;
    if (now > this.until && this.head) { this.head = 0; this.geo.instanceCount = 1; }
    if (this.hi < 0) return;
    this.range.start = this.lo * STRIDE; this.range.count = (this.hi - this.lo + 1) * STRIDE;
    if (!this.buf.updateRanges.length) this.buf.updateRanges.push(this.range);
    this.buf.needsUpdate = true;
    this.lo = Infinity; this.hi = -1;
  }

  clear() {
    for (let i = 0; i < this.cap; i++) this.buf.array[i * STRIDE + 9] = 0;
    this.lo = 0; this.hi = this.cap - 1;
  }
}

