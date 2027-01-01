/**
 * Decals as "2x modulate": the framebuffer is multiplied by 0..2, so a mark can darken or brighten and keeps the
 * lighting, shadows and wetness already on the surface. Relief comes from comparing the sun on the dented normal with
 * the sun on the flat one. With scene depth they are true box projections; without it, flat quads.
 * Overlapping marks would multiply without limit, so where n of them share a place each one counts as its nth root:
 * together they stay close to what one mark does alone. A hit close to a live mark wears that mark further.
 */
import * as THREE from 'three';
import { sceneBridge } from './glsl.js';
import { DECAL } from './atlas.js';

const STRIDE = 16;
const REACH = 0.28;   // marks closer than this share of both their sizes overlap

const VERT = /* glsl */`
attribute vec4 cPos, cNrm, cLife, cMisc;
uniform float uTime;
flat varying vec3 vC, vT, vB, vN;
flat varying vec4 vInfo;   // size, depth, layer, fade
flat varying float vShare; // 1 / marks that overlap here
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
  vShare = 1.0 / max(cMisc.w, 1.0);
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
flat varying float vShare;
varying vec2 vUv;
void main(){
  vec2 uv = vUv; float edge = 1.0, sun = smoothstep(0.0, 0.25, dot(vN, uSunDir));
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
    sun *= cwSunAt(wp + vN * 0.04);
  #endif
  vec4 m = texture(uTex, vec3(uv, vInfo.z));
  vec2 g = (m.rg - 0.5) * 6.0;
  vec3 n = normalize(vN - (vT * -g.x + vB * -g.y));
  float flatL = 0.55 + uSunRatio * sun * max(dot(vN, uSunDir), 0.0) + 0.35 * vN.y;
  float bentL = 0.55 + uSunRatio * sun * max(dot(n, uSunDir), 0.0) + 0.35 * n.y;
  // Out of the sun there is only soft light, so the relief is shallow too.
  float relief = clamp(bentL / max(flatL, 0.2), 0.35, mix(1.25, 1.9, sun));
  float k = clamp(m.b * 2.0 * relief, 0.03, 2.0);
  // Marks in a crowd keep more of their depth than of their pale rims: pits lie apart, dust piles up.
  float mark = mix(1.0, k, m.a * vInfo.w * edge);
  gl_FragColor = vec4(vec3(pow(mark, pow(vShare, mark < 1.0 ? 0.35 : 0.55)) * 0.5), 1.0);
}`;

export class DecalPool {
  constructor(atlas, shared, rng, group, capacity = 160) {
    this.cap = capacity; this.head = 0; this.rng = rng; this.now = 0; this.until = 0;
    this.last = { x: 0, y: 0, z: 0, at: -1, i: 0 };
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
    const spec = DECAL[kind] || DECAL.stone, a = this.buf.array, R = this.rng, L = this.last, now = this.now, slot = this.head;
    // A caller may report the hit and ask for its mark separately; the second request joins the first.
    if (L.at === now && Math.abs(L.x - x) + Math.abs(L.y - y) + Math.abs(L.z - z) < 0.02) { this.wear(L.i, size, life); return; }
    L.x = x; L.y = y; L.z = z; L.at = now;
    // Bullet pits may lie 12 cm apart, so a wall under fire is chewed up; dents, pellets and blast marks keep apart.
    let near = -1, best = Math.max(size < 0.4 ? 0.5 * size : 0.12, 0.45 * (size - 0.7)), beside = false;
    for (let i = 0, o = 0; i < this.geo.instanceCount; i++, o += STRIDE) {
      if (!this.shares(o, x, y, z, nx, ny, nz)) continue;
      const other = a[o + 3], d = Math.hypot(a[o] - x, a[o + 1] - y, a[o + 2] - z), big = Math.max(size, other);
      if (big > 1 && big > 1.8 * Math.min(size, other)) continue;
      if (d < best) { best = d; near = i; }
      if (d < 0.45 * big) beside = true;
    }
    if (near >= 0) { L.i = near; this.wear(near, Math.min(a[near * STRIDE + 3] * 1.03, size * 1.25), life); return; }
    if (beside && size > 0.4 && size < 1) size *= 0.32 + 0.3 * R();   // stone already broken loses smaller pieces, with pale edges between
    // Everything that overlaps the new mark now shares its place with one more. Small marks leave a large one as it is.
    let crowd = 1;
    for (let i = 0, o = 0; i < this.geo.instanceCount; i++, o += STRIDE) {
      if (i === slot || !this.shares(o, x, y, z, nx, ny, nz)) continue;
      const other = a[o + 3];
      if (Math.hypot(a[o] - x, a[o + 1] - y, a[o + 2] - z) > REACH * (size + other)) continue;
      if (other * 3 > size) crowd++;
      if (size * 3 > other) { a[o + 15]++; this.touch(i); }
    }
    this.head = (slot + 1) % this.cap; L.i = slot;
    let o = slot * STRIDE;
    a[o++] = x; a[o++] = y; a[o++] = z; a[o++] = size;
    a[o++] = nx; a[o++] = ny; a[o++] = nz; a[o++] = depth;
    a[o++] = now; a[o++] = life; a[o++] = Math.min(4, life * 0.4); a[o++] = 0;
    a[o++] = spec.base + Math.floor(R() * spec.count); a[o++] = R() * 6.2832; a[o++] = strength; a[o++] = crowd;
    if (this.geo.instanceCount < slot + 1) this.geo.instanceCount = slot + 1;
    this.touch(slot);
    this.until = Math.max(this.until, now + life);
  }

  /** True when the mark stored at offset o is still there and lies on the same face as this point. */
  shares(o, x, y, z, nx, ny, nz) {
    const a = this.buf.array;
    return a[o + 8] + a[o + 9] > this.now && a[o + 4] * nx + a[o + 5] * ny + a[o + 6] * nz > 0.9
      && Math.abs((a[o] - x) * nx + (a[o + 1] - y) * ny + (a[o + 2] - z) * nz) < a[o + 7];
  }

  /** Another hit on mark i: it never shrinks, and it lasts as long as a new one would. */
  wear(i, size, life) {
    const a = this.buf.array, o = i * STRIDE;
    a[o + 3] = Math.max(a[o + 3], size); a[o + 9] = Math.max(a[o + 9], this.now - a[o + 8] + life);
    this.touch(i);
    this.until = Math.max(this.until, this.now + life);
  }

  touch(i) { if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i; }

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

