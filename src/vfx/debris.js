/**
 * Solid debris: glazed ceramic shards, stone chunks, wood splinters, metal scraps. Real lit geometry, instanced, with
 * closed-form tumbling flight in the vertex shader. The spin angle is measured back from the moment of rest, so every
 * piece lands flat instead of freezing at a random angle.
 */
import * as THREE from 'three';
import { RAMP } from './glsl.js';

const STRIDE = 21;

const MOTION = /* glsl */`
attribute vec4 dPos, dVel, dSpin, dShape, dTint;
attribute float dCool;
attribute vec3 aSurf;             // glaze, bevel wear, random
uniform float uTime;
varying vec3 vSurf; varying vec4 vHot; varying vec3 vObj;
mat3 dRot; vec3 dCentre; float dScale;
mat3 axisAngle(vec3 a, float r){
  float c = cos(r), s = sin(r), k = 1.0 - c;
  return mat3(c + a.x*a.x*k, a.x*a.y*k + a.z*s, a.x*a.z*k - a.y*s,
              a.x*a.y*k - a.z*s, c + a.y*a.y*k, a.y*a.z*k + a.x*s,
              a.x*a.z*k + a.y*s, a.y*a.z*k - a.x*s, c + a.z*a.z*k);
}
void fly(){
  const float g = 9.81;
  float t = uTime - dPos.w, life = dVel.w, e = dShape.z;
  dScale = (t < 0.0 || t >= life) ? 0.0 : dShape.x * smoothstep(life, life - 0.7, t);
  float h = max(dPos.y - dShape.y, 0.0), v = sqrt(dVel.y * dVel.y + 2.0 * g * h);
  float t1 = (dVel.y + v) / g, rest = t1 + 2.0 * v * (e + e*e + e*e*e) / g;
  vec3 p = dPos.xyz;
  // Ground friction takes a bite out of the slide at each touch.
  float run = min(t, t1) + (t > t1 ? (min(t, rest) - t1) * 0.55 : 0.0);
  p.xz += dVel.xz * run;
  if (t < t1) p.y += dVel.y * t - 0.5 * g * t * t;
  else {
    float tt = t - t1; p.y = dShape.y;
    for (int i = 0; i < 3; i++) { v *= e; float T = 2.0 * v / g; if (tt < T) { p.y += v * tt - 0.5 * g * tt * tt; break; } tt -= T; }
  }
  float left = max(rest - t, 0.0);
  float ang = dSpin.w * (left > rest - t1 ? left : left * left / max(rest - t1, 0.05));
  dRot = axisAngle(normalize(dSpin.xyz), ang) * axisAngle(vec3(0.0, 1.0, 0.0), dShape.w);
  dCentre = p;
}`;

const SURFACE_PARS = /* glsl */`
varying vec3 vSurf; varying vec4 vHot; varying vec3 vObj;
${RAMP}
float dh(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(dh(i), dh(i+vec3(1,0,0)), f.x), mix(dh(i+vec3(0,1,0)), dh(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(dh(i+vec3(0,0,1)), dh(i+vec3(1,0,1)), f.x), mix(dh(i+vec3(0,1,1)), dh(i+vec3(1,1,1)), f.x), f.y), f.z); }
float crackle(vec2 p){
  vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y); vec2 r = o + vec2(dh(vec3(i + o, 3.0)), dh(vec3(i + o, 9.0))) - f; float d = length(r);
    if (d < a) { b = a; a = d; } else b = min(b, d);
  }
  return smoothstep(0.0, 0.07, b - a);
}`;

function patch(material, uniforms) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${MOTION}`)
      .replace('#include <beginnormal_vertex>', 'fly(); vec3 objectNormal = dRot * normal;')
      .replace('#include <begin_vertex>', /* glsl */`
        vec3 transformed = dCentre + dRot * (position * dScale);
        vSurf = aSurf; vObj = position * dShape.x + dShape.w;
        vHot = vec4(dTint.rgb, dTint.w * exp(-dCool * max(uTime - dPos.w, 0.0)));`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURFACE_PARS}`)
      .replace('#include <color_fragment>', /* glsl */`
        float grit = vn(vObj * 160.0) * 0.6 + vn(vObj * 420.0) * 0.4, blot = vn(vObj * 34.0);
        float net = vSurf.x > 0.5 ? crackle(vObj.xz * 62.0) : 1.0;
        vec3 biscuit = vec3(0.42, 0.29, 0.20) * (0.65 + 0.6 * grit);
        vec3 glaze = vHot.rgb * (0.80 + 0.28 * blot) * mix(0.62, 1.0, net);
        // Glaze flag 0 = bare broken body, 0.25 = plain stone, wood or metal using the tint directly.
        diffuseColor.rgb = vSurf.x > 0.5 ? glaze : vSurf.x > 0.1 ? vHot.rgb * (0.5 + 0.75 * grit) * (0.75 + 0.5 * blot) : biscuit;`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        float roughnessFactor = vSurf.x > 0.5 ? 0.14 + 0.16 * blot + 0.4 * (1.0 - net) : roughness * (0.72 + 0.4 * grit);`)
      .replace('#include <emissivemap_fragment>', /* glsl */`
        totalEmissiveRadiance += heatColor(vHot.w * (vSurf.x > 0.5 ? (1.0 - net) * 0.45 * smoothstep(0.55, 0.85, vn(vObj * 13.0))
          : vSurf.x > 0.1 ? 0.12 + 1.05 * pow(1.0 - abs(vn(vObj * 22.0) * 2.0 - 1.0), 3.0) * (0.5 + 0.7 * grit)
          : mix(0.05 + 0.75 * blot * blot, 1.2 * smoothstep(0.38, 0.82, vn(vObj * 26.0) * 0.7 + grit * 0.3), vSurf.y))) * step(0.01, vHot.w);`);
  };
  material.customProgramCacheKey = () => 'vfx-debris';
  return material;
}

/** Stand-in for the render system's depth and normal prepass: same flight, octahedral view normal out. */
function prepassMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    name: 'vfx-debris-prepass', uniforms: { uTime: uniforms.uTime }, blending: THREE.NoBlending,
    vertexShader: `${MOTION}
      varying vec3 vN;
      void main(){ fly(); vN = mat3(viewMatrix) * (dRot * normal); gl_Position = projectionMatrix * viewMatrix * vec4(dCentre + dRot * (position * dScale), 1.0); }`,
    fragmentShader: /* glsl */`varying vec3 vN;
      void main(){ vec3 n = normalize(vN); n /= abs(n.x) + abs(n.y) + abs(n.z);
        vec2 s = vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
        gl_FragColor = vec4(n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * s, 0.0, 0.0); }`,
  });
}

/** Builds a closed slab from an outline: top and bottom surfaces with a bevel ring, bent by `warp`. */
function slab(outline, thick, bevel, warp, surf) {
  const n = outline.length, pos = [], idx = [], tag = [];
  const push = (x, y, z, s) => { const v = warp(x, y, z); pos.push(v[0], v[1], v[2]); tag.push(...s); return pos.length / 3 - 1; };
  const tri = (a, b, c) => idx.push(a, b, c);
  // Vertices are not shared between top, rim and bottom, so edges stay crisp under smooth shading.
  const cap = (y, s, flip) => {
    const c = push(0, y, 0, s), mid = [], rim = [];
    for (const [x, z] of outline) { mid.push(push(x * 0.55, y, z * 0.55, s)); }
    for (const [x, z] of outline) { rim.push(push(x * (1 - bevel), y, z * (1 - bevel), s)); }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const f = flip ? (a, b, d) => tri(a, d, b) : tri;
      f(c, mid[j], mid[i]); f(mid[i], mid[j], rim[j]); f(mid[i], rim[j], rim[i]);
    }
  };
  cap(thick / 2, surf.top, false);
  cap(-thick / 2, surf.bottom, true);
  const rings = [[1 - bevel, 0.5], [1, 0.18], [1.0, -0.22], [1 - bevel, -0.5]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = outline[i], B = outline[j];
    for (let r = 0; r < 3; r++) {
      const [s0, y0] = rings[r], [s1, y1] = rings[r + 1];
      const a = push(A[0] * s0, y0 * thick, A[1] * s0, surf.rim), b = push(B[0] * s0, y0 * thick, B[1] * s0, surf.rim);
      const c = push(B[0] * s1, y1 * thick, B[1] * s1, surf.rim), d = push(A[0] * s1, y1 * thick, A[1] * s1, surf.rim);
      tri(a, b, c); tri(a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSurf', new THREE.Float32BufferAttribute(tag, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function outline(rng, points, jag, sx, sz) {
  const out = [];
  for (let i = 0; i < points; i++) {
    const a = ((i + rng.range(-0.3, 0.3)) / points) * Math.PI * 2, r = 0.5 * rng.range(1 - jag, 1);
    out.push([Math.cos(a) * r * sx, Math.sin(a) * r * sz]);
  }
  return out;
}

function shardGeo(rng, points, curve) {
  // A piece of a thrown vessel: bent around one axis strongly, the other weakly.
  const warp = (x, y, z) => { const R = curve + y, a = x / curve; return [Math.sin(a) * R, Math.cos(a) * R - curve - z * z * 0.25, z]; };
  return slab(outline(rng, points, 0.55, 1, rng.range(0.75, 1.25)), 0.085, 0.07, warp,
    { top: [1, 0, rng()], bottom: [0, 0, rng()], rim: [0, 1, rng()] });
}

function chunkGeo(rng, sy, sx = 1, sz = 1) {
  const pts = outline(rng, 7, 0.45, sx, sz), k = [rng.range(-0.3, 0.3), rng.range(-0.3, 0.3)];
  const warp = (x, y, z) => [x * (1 - y * 0.5) + y * k[0], y * (1 + x * 0.5 - z * 0.35), z * (1 + y * 0.4) + y * k[1]];
  const s = [0.25, 0, rng()];
  return slab(pts, sy, 0.2, warp, { top: s, bottom: s, rim: s }).toNonIndexed();
}

/** Cooled slag: a low, lumpy dome. */
function lumpGeo(rng) {
  const g = new THREE.IcosahedronGeometry(0.5, 3), p = g.attributes.position, tag = new Float32Array(p.count * 3), k = [rng() * 6, rng() * 6, rng() * 6];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const s = 1 + 0.22 * Math.sin(x * 9 + k[0]) * Math.sin(z * 8 + k[1]) + 0.12 * Math.sin(y * 13 + x * 11 + k[2]);
    p.setXYZ(i, x * s * 1.15, y * s * 0.42, z * s * 0.9); tag[i * 3] = 0.25;
  }
  g.setAttribute('aSurf', new THREE.BufferAttribute(tag, 3));
  // The triangles share no vertices, so computed normals would facet it; a dome's own normal is smooth.
  const N = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.set(p.getX(i) / 1.3, p.getY(i) / 0.18, p.getZ(i) / 0.8).normalize(); N.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

const KINDS = ['shardA', 'shardB', 'shardC', 'stone', 'splinter', 'scrap', 'lump'];

export class Debris {
  constructor(rng, group, scale) {
    this.rng = rng;
    this.uniforms = { uTime: { value: 0 } };
    this.sets = {};
    this.D = { kind: 'stone', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, delay: 0, life: 5, size: 0.1, floor: 0, bounce: 0.35, spin: 12, r: 0.3, g: 0.3, b: 0.3, heat: 0, cool: 3.4 };
    const g = rng.fork ? rng.fork(5) : rng;
    const geos = {
      shardA: shardGeo(g, 6, 0.75), shardB: shardGeo(g, 8, 0.6), shardC: shardGeo(g, 5, 1.1),
      stone: chunkGeo(g, 0.62), splinter: chunkGeo(g, 0.07, 0.16, 1.6), scrap: chunkGeo(g, 0.10, 1.0, 0.6), lump: lumpGeo(g),
    };
    geos.stone.computeVertexNormals(); geos.splinter.computeVertexNormals(); geos.scrap.computeVertexNormals();
    const mats = {
      ceramic: patch(new THREE.MeshStandardMaterial({ name: 'vfx-debris', roughness: 0.92, metalness: 0 }), this.uniforms),
      metal: patch(new THREE.MeshStandardMaterial({ name: 'vfx-debris-metal', roughness: 0.5, metalness: 0.85 }), this.uniforms),
    };
    mats.ceramic.userData.cwPrepass = mats.metal.userData.cwPrepass = prepassMaterial(this.uniforms);
    for (const kind of KINDS) {
      const cap = Math.max(48, Math.round((kind === 'stone' ? 256 : 192) * scale));
      const src = geos[kind], geo = new THREE.InstancedBufferGeometry();
      geo.index = src.index;
      for (const n of ['position', 'normal', 'aSurf']) geo.setAttribute(n, src.attributes[n]);
      const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE).fill(-1e4), STRIDE, 1);
      buf.setUsage(THREE.DynamicDrawUsage);
      ['dPos', 'dVel', 'dSpin', 'dShape', 'dTint'].forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
      geo.setAttribute('dCool', new THREE.InterleavedBufferAttribute(buf, 1, 20));
      for (let i = 0; i < cap; i++) buf.array[i * STRIDE + 7] = 0.001;
      geo.instanceCount = 1;
      const mesh = new THREE.Mesh(geo, kind === 'scrap' ? mats.metal : mats.ceramic);
      mesh.name = `vfx-${kind}`;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      group.add(mesh);
      this.sets[kind] = { mesh, geo, buf, cap, head: 0, until: 0, range: { start: 0, count: 0 }, dirtyLo: Infinity, dirtyHi: -1 };
    }
    this.now = 0;
  }

  begin(kind) {
    const D = this.D;
    D.kind = kind; D.delay = 0; D.life = 5; D.size = 0.1; D.floor = 0; D.bounce = 0.35; D.spin = 12; D.heat = 0; D.cool = 3.4;
    D.r = D.g = D.b = 0.3; D.vx = D.vy = D.vz = 0;
    return D;
  }

  emit() {
    const D = this.D, s = this.sets[D.kind], a = s.buf.array, i = s.head, R = this.rng;
    s.head = (i + 1) % s.cap;
    let o = i * STRIDE;
    a[o++] = D.x; a[o++] = D.y; a[o++] = D.z; a[o++] = this.now + D.delay;
    a[o++] = D.vx; a[o++] = D.vy; a[o++] = D.vz; a[o++] = D.life;
    a[o++] = R() - 0.5; a[o++] = (R() - 0.5) * 0.5; a[o++] = R() - 0.5; a[o++] = D.spin * (0.5 + R());
    a[o++] = D.size; a[o++] = D.floor + D.size * 0.05; a[o++] = D.bounce; a[o++] = R() * 6.28;
    a[o++] = D.r; a[o++] = D.g; a[o++] = D.b; a[o++] = D.heat; a[o++] = D.cool;
    if (i < s.dirtyLo) s.dirtyLo = i;
    if (i > s.dirtyHi) s.dirtyHi = i;
    if (s.geo.instanceCount < i + 1) s.geo.instanceCount = i + 1;
    s.until = Math.max(s.until, this.now + D.delay + D.life);
  }

  flush(now) {
    this.now = now;
    this.uniforms.uTime.value = now;
    for (const kind of KINDS) {
      const s = this.sets[kind];
      // Nothing alive: shrink back to a single dead instance so the mesh stays compiled but costs nothing.
      if (now > s.until && s.head) { s.head = 0; s.geo.instanceCount = 1; }
      if (s.dirtyHi < 0) continue;
      s.range.start = s.dirtyLo * STRIDE; s.range.count = (s.dirtyHi - s.dirtyLo + 1) * STRIDE;
      if (!s.buf.updateRanges.length) s.buf.updateRanges.push(s.range);
      s.buf.needsUpdate = true;
      s.dirtyLo = Infinity; s.dirtyHi = -1;
    }
  }

  clear() {
    for (const kind of KINDS) {
      const s = this.sets[kind];
      for (let i = 0; i < s.cap; i++) s.buf.array[i * STRIDE + 7] = 0.001;
      s.dirtyLo = 0; s.dirtyHi = s.cap - 1; s.until = 0;
    }
  }
}

