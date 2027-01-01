/**
 * Basalt cliffs round the landward sides. Four crags are modelled as fields of jointed columns, each column a prism
 * standing at its own height, and repeat with turns and scale. Only faces that stand clear of a neighbour exist.
 */
import * as THREE from 'three';
import { noise3 } from './geo.js';
import { M } from './kit.js';
import { NOISE } from './fx.js';

const ease = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

/** Unshared triangles with flat normals; `shade` holds x: how open the point is to the sky, y: the tone of its column. */
function facets() {
  const pos = [], nor = [], sh = [], a = new THREE.Vector3(), b = new THREE.Vector3();
  return {
    /** Corners as [x, y, z, open]; `out` is any direction on the outer side. */
    tri(p, q, r, out, tone) {
      a.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); b.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]); a.cross(b);
      if (a.lengthSq() < 1e-8) return;
      const back = a.x * out[0] + a.y * out[1] + a.z * out[2] < 0;
      a.normalize().multiplyScalar(back ? -1 : 1);
      for (const c of back ? [p, r, q] : [p, q, r]) { pos.push(c[0], c[1], c[2]); nor.push(a.x, a.y, a.z); sh.push(c[3], tone); }
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['shade', sh, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
      g.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i));
      g.computeBoundingSphere();
      return g;
    },
  };
}

/** Plan of one column: the part of the w by d strip nearest to point i, each corner tagged with the neighbour across the edge that starts there. */
function cell(pts, i, w, d) {
  const [x, z] = pts[i];
  let poly = [[-w / 2, 0, -1], [w / 2, 0, -1], [w / 2, d, -2], [-w / 2, d, -1]];
  for (let j = 0; j < pts.length; j++) {
    const nx = pts[j][0] - x, nz = pts[j][1] - z;
    if (j === i || nx * nx + nz * nz > 64) continue;
    const mid = nx * (x + nx / 2) + nz * (z + nz / 2), side = (p) => p[0] * nx + p[1] * nz - mid, next = [];
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k], q = poly[(k + 1) % poly.length], a = side(p), b = side(q), t = a / (a - b), cut = () => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      if (a <= 0) next.push(p);
      if (a <= 0 && b > 0) next.push([...cut(), j]);
      if (a > 0 && b <= 0) next.push([...cut(), p[2]]);
    }
    poly = next;
  }
  return poly;
}

/** One crag, w wide and d deep, its front at z = 0 facing -Z. `steps` are [depth 0..1, rise in metres]; `size` is the column width. */
function crag(rng, extra, { w, d, size, steps, broken, rough, ridge = false }) {
  const pts = [], seed = rng() * 90, out = facets();
  for (let i = 0; i < 2600; i++) {
    // Columns come in bundles of finer and coarser ones.
    const x = rng.range(-0.5, 0.5) * w, z = rng() * d, r = size * (0.6 + 1.1 * noise3(x * 0.16, seed, z * 0.2));
    if (pts.every((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 > r * r)) pts.push([x, z]);
  }
  const tops = pts.map(([x, z]) => {
    const t = z / d + 0.34 * (noise3(x * 0.13, seed, 3) - 0.5) + 0.2 * (noise3(x * 0.4, seed, z * 0.3) - 0.5), scree = t < steps[0][0];
    let y = z * 0.62 + rng.range(-0.5, 0.5);
    for (const [at, rise] of steps) if (t > at) y += rise;
    if (!scree) y += rng.range(-0.35, 0.35) + 3.2 * rough * (noise3(x * 0.3, seed + 7, z * 0.3) - 0.5) - (rng() < broken ? rng.range(1, 4.5) : 0);
    // Shoulders fall away to both sides in the same kind of steps; a ridge runs on into the next one.
    if (!ridge) y *= 0.16 + 0.84 * ease((w / 2 - Math.abs(x + 3 * (noise3(seed, z * 0.2, 1) - 0.5)) + 7 * (noise3(z * 0.3, seed, x * 0.25) - 0.5)) / (w * 0.4)) ** 0.8;
    const lean = scree ? 0.55 : rng() < 0.35 ? 0.6 : 0.24;
    return { x, z, y: Math.max(0.2, y), a: rng.range(-lean, lean), b: rng.range(-lean, lean * 0.4), tone: rng() };
  });
  // The whole crag leans and fans a little. Straight in y, so neighbouring faces stay closed.
  const fan = (x, z) => [0.16 * (noise3(x * 0.09, seed, z * 0.09) - 0.5), 0.1 + 0.12 * (noise3(x * 0.07, seed + 4, 1) - 0.5)];
  const put = (x, y, z, open) => { const [fx, fz] = fan(x, z); return [x + y * fx, y, z + y * fz, open]; };
  const level = (c, p) => Math.max(0, c.y + (p[0] - c.x) * c.a + (p[1] - c.z) * c.b);
  tops.forEach((c, i) => {
    const poly = cell(pts, i, w, d);
    if (poly.length < 3) return;
    let over = 0;
    poly.forEach((p, k) => {
      const q = poly[(k + 1) % poly.length], n = tops[p[2]], y0 = level(c, p), y1 = level(c, q), l0 = n ? level(n, p) : 0, l1 = n ? level(n, q) : 0;
      if (n && n.y > c.y + 1) over++;
      if (p[2] === -2 || y0 + y1 <= l0 + l1) return;
      const tall = (y0 + y1 - l0 - l1) / 2, face = [(p[0] + q[0]) / 2 - c.x, 0, (p[1] + q[1]) / 2 - c.z], foot = tall > 0.6 ? 0.3 : 0.65;
      const a = put(p[0], Math.min(l0, y0), p[1], foot), b = put(q[0], Math.min(l1, y1), q[1], foot), e = put(q[0], y1, q[1], 1), f = put(p[0], y0, p[1], 1);
      if (tall > 3) {
        // The dark at the foot of a tall face stays at its foot.
        const t = 1.7 / tall, mix = (u, v) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t, 0.8], g = mix(a, f), h = mix(b, e);
        out.tri(a, b, h, face, c.tone); out.tri(a, h, g, face, c.tone); out.tri(g, h, e, face, c.tone); out.tri(g, e, f, face, c.tone);
      } else { out.tri(a, b, e, face, c.tone); out.tri(a, e, f, face, c.tone); }
    });
    const lid = poly.map((p) => put(p[0], level(c, p), p[1], 1 - 0.6 * (over / poly.length)));
    for (let k = 1; k < lid.length - 1; k++) out.tri(lid[0], lid[k], lid[k + 1], [0, 1, 0], c.tone);
  });
  // Columns that came loose lean back on the step behind.
  const high = tops.filter((c) => c.y > 7 && c.z < d * 0.75);
  for (let n = ridge ? 3 : 7; n > 0 && high.length; n--) {
    const c = extra.pick(high), r = size * extra.range(0.38, 0.6), len = extra.range(3.5, 8), tip = extra.range(0.14, 0.42), yaw = extra.range(-0.7, 0.7), tone = extra();
    const D = new THREE.Vector3(Math.sin(yaw) * Math.sin(tip), Math.cos(tip), Math.cos(yaw) * Math.sin(tip)), U = new THREE.Vector3(1, 0, 0).addScaledVector(D, -D.x).normalize(), W = new THREE.Vector3().crossVectors(D, U);
    const at = (k, t) => { const p = new THREE.Vector3(c.x, c.y - 0.6, c.z).addScaledVector(D, t * len).addScaledVector(U, Math.cos(k * 1.0472) * r).addScaledVector(W, Math.sin(k * 1.0472) * r); return put(p.x, p.y, p.z, t ? 1 : 0.35); };
    for (let k = 0; k < 6; k++) {
      const o = new THREE.Vector3().addScaledVector(U, Math.cos((k + 0.5) * 1.0472)).addScaledVector(W, Math.sin((k + 0.5) * 1.0472)).toArray();
      out.tri(at(k, 0), at(k + 1, 0), at(k + 1, 1), o, tone); out.tri(at(k, 0), at(k + 1, 1), at(k, 1), o, tone);
      if (k > 0 && k < 5) out.tri(at(0, 1), at(k, 1), at(k + 1, 1), D.toArray(), tone);
    }
  }
  return out.geometry();
}

const KINDS = [
  // Colonnade, massive blocks, stepped buttress, collapsed bay.
  { w: 30, d: 15, size: 1.75, broken: 0.12, rough: 0.7, steps: [[0.2, 11], [0.4, 9], [0.68, 6]] },
  { w: 27, d: 14, size: 2.7, broken: 0.2, rough: 1.1, steps: [[0.16, 8], [0.34, 6], [0.5, 7], [0.76, 7]] },
  { w: 22, d: 16, size: 1.9, broken: 0.16, rough: 1, steps: [[0.12, 9], [0.27, 7], [0.46, 8], [0.66, 7]] },
  { w: 30, d: 16, size: 2.2, broken: 0.3, rough: 1.3, steps: [[0.36, 8], [0.56, 7], [0.78, 5]] },
];

/** The ridge that joins the crags low down. */
const RIDGES = [
  { w: 34, d: 11, size: 2.6, broken: 0.25, rough: 1.7, ridge: true, steps: [[0.05, 8], [0.24, 6], [0.5, 4]] },
  { w: 34, d: 11, size: 3.1, broken: 0.2, rough: 2, ridge: true, steps: [[0.05, 7], [0.2, 5], [0.6, 7]] },
];

export function createCliffs(ctx, group, { uniforms, haze, seaY, scan }) {
  const rng = ctx.rng.fork(31), extra = ctx.rng.fork(32), flat = (...c) => { const t = new THREE.DataTexture(new Uint8Array(c), 1, 1); t.needsUpdate = true; return t; };
  const maps = scan || { diff: flat(90, 90, 90, 255), nor_gl: flat(128, 128, 255, 255), arm: flat(255, 160, 0, 255) };
  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, rockD: { value: maps.diff }, rockN: { value: maps.nor_gl }, rockA: { value: maps.arm } },
    vertexShader: /* glsl */`
    attribute vec2 shade; varying vec3 vP, vN; varying vec2 vS;
    void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; vN = mat3(modelMatrix) * normal; vS = shade; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`,
    fragmentShader: /* glsl */`
    varying vec3 vP, vN; varying vec2 vS; uniform sampler2D rockD, rockN, rockA; uniform float t; ${NOISE} ${haze}
    void main() {
      vec3 V = vP - cameraPosition, N = normalize(vN), G = N; float d = length(V); V /= d;
      // The scan lies flat on each face: along it and up it on the walls, from above on the ledges. Every face gets its own piece.
      bool ledge = N.y > 0.72;
      vec3 T = ledge ? normalize(vec3(N.y, -N.x, 0.0)) : normalize(vec3(N.z, 0.0, -N.x)), B = cross(N, T);
      vec2 uv = vec2(dot(vP, T), ledge ? dot(vP, B) : vP.y), at = ledge ? vec2(0.0) : vec2(vS.y * 7.3, vS.y * 3.1 + floor(N.x * 3.0) * 0.37);
      float len = 2.2 + 3.4 * vS.y, piece = ledge ? 0.0 : wh(vec2(floor(vP.y / len + vS.y * 9.0 + 0.16 * dot(vP, T)), vS.y * 53.0));
      at += piece * vec2(3.7, 5.3);
      vec2 wide = uv / 8.5 + at, near = uv / 2.4 + at * 2.3;
      vec3 a = texture2D(rockD, wide).rgb / max(textureLod(rockD, vec2(0.5), 10.0).rgb, 0.002), b = texture2D(rockD, near).rgb / max(textureLod(rockD, vec2(0.5), 10.0).rgb, 0.002);
      vec3 armA = texture2D(rockA, wide).rgb, armB = texture2D(rockA, near).rgb;
      vec2 bump = (texture2D(rockN, wide).xy * 2.0 - 1.0) * 1.3 + (texture2D(rockN, near).xy * 2.0 - 1.0) * 0.8;
      N = normalize(N + T * bump.x + B * bump.y);
      // The scan's pale veins would draw a net at this distance, so they count as open cracks instead.
      vec2 lum = vec2(dot(a, vec3(0.333)), dot(b, vec3(0.333)));
      lum = mix(lum, vec2(0.55), smoothstep(1.35, 2.2, lum));
      float open = vS.x * mix(1.0, armA.r * armB.r, 0.8), broad = wf(vec2(vP.x + vP.z, vP.y * 1.7) * 0.045);
      vec3 rock = vec3(0.027, 0.0285, 0.029) * (0.56 + 0.4 * vS.y + 0.3 * piece) * (0.45 + 0.55 * lum.x) * (0.4 + 0.6 * lum.y) * (0.55 + 0.9 * broad);
      rock *= mix(vec3(1.0), vec3(1.3, 0.98, 0.72), smoothstep(0.5, 0.75, wf(vec2(vP.x - vP.z, vP.y) * 0.11 + 5.0)) * 0.6);
      // Water runs down from the ledges: darker, and it catches the sky.
      float run = ledge ? 0.25 : smoothstep(0.46, 0.66, wf(vec2(dot(vP, normalize(vec3(G.z, 0.0, -G.x))) * 0.55, vP.y * 0.035 + vS.y)));
      rock *= 1.0 - 0.5 * run;
      vec3 sunSide = normalize(vec3(sunDir.x, 0.0, sunDir.z));
      float up = 0.5 + 0.5 * N.y, side = 0.5 + 0.5 * dot(N, sunSide), lit = max(dot(N, sunDir), 0.0) * smoothstep(-0.05, 0.2, dot(G, sunDir));
      vec3 c = rock * (vec3(0.84, 0.97, 1.1) * (0.2 + 0.95 * up * up + 0.35 * side * side + 0.5 * (1.0 - side) * (1.0 - side)) * open + hazeWarm * lit * 3.2 * mix(open, 1.0, 0.3));
      float gloss = mix(0.03, 0.14, run) * (1.0 - 0.6 * armB.g);
      c += gloss * open * (hazeCool * pow(1.0 - max(dot(N, -V), 0.0), 4.0) + hazeWarm * pow(max(dot(N, normalize(sunDir - V)), 0.0), 24.0));
      // Mist lies at the foot and thins with height.
      float mist = 1.0 - exp(-max(d - 38.0, 0.0) * 0.011 * exp(-max(vP.y - ${seaY.toFixed(1)}, 0.0) * 0.062) * (0.6 + 0.8 * wn(vP.xz * 0.03 + t * 0.02)));
      gl_FragColor = vec4(mix(c, hazeColor(V), max(mist, hazeAmount(d, vP.y))), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  material.userData.cwPrepass = true;

  const crags = KINDS.map((k) => crag(rng, extra, k)), far = KINDS.map((k) => crag(rng, extra, { ...k, size: k.size * 0.66 })), ridges = RIDGES.map((k) => crag(extra, extra, k)), sweep = Math.PI * 2 - 1.84, from = -Math.PI / 2 + 0.92;
  function place(g, a, r, y, size, tall, turn, tilt) {
    const m = new THREE.Mesh(g, material);
    m.name = 'cliff'; m.matrixAutoUpdate = false;
    // Local +Z runs away from the arena.
    m.matrix.copy(M(Math.cos(a) * r, y, Math.sin(a) * r, Math.PI / 2 - a + turn, tilt(), tilt(), size, size * tall, size));
    group.add(m);
  }
  /** 3 to 8 degrees either way; the foot is sunk far enough to stay buried. */
  const tilted = () => extra.pick([-1, 1]) * extra.range(0.052, 0.14) * 0.75, level = () => 0;
  // Two rings. The far one is the same rock, larger, and shows between and above the crags of the near one.
  for (const [set, r0, count, size, off] of [[crags, 62, 17, 1.05, 0], [far, 90, 16, 1.8, 2]]) {
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count, end = ease(Math.min(t, 1 - t) / 0.2), a = from + t * sweep + rng.range(-0.02, 0.02);
      place(set[(i * 3 + off + (i >> 2)) % 4], a, r0 + rng.range(-3, 5), seaY - 2.5, size * rng.range(0.88, 1.15), (0.4 + 0.6 * end) * rng.range(0.74, 1.12), rng.range(-0.3, 0.3), tilted);
    }
  }
  for (let i = 0; i < 15; i++) {
    const t = (i + 0.5) / 15, end = ease(Math.min(t, 1 - t) / 0.16);
    place(ridges[i % 2], from + t * sweep, 79 + extra.range(-2, 2), seaY - 1, 1, (0.3 + 0.7 * end) * extra.range(0.9, 1.12), extra.range(-0.08, 0.08), level);
  }
  // Scree from the foot of the crags to the back of the foundry walls.
  const apron = facets(), N = 110, R = [50, 55, 60, 66, 73], at = (i, k) => {
    const a = from - 0.1 + (i / N) * (sweep + 0.2), x = Math.cos(a) * R[k], z = Math.sin(a) * R[k];
    return [x, seaY - 0.5 + k * 1.5 + 2.6 * (noise3(x * 0.14, k, z * 0.14) - 0.3) * (k ? 1 : 0), z, 0.75];
  };
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
    const tone = noise3(i * 0.7, k, 3);
    apron.tri(at(i, k), at(i + 1, k), at(i + 1, k + 1), [0, 1, 0], tone); apron.tri(at(i, k), at(i + 1, k + 1), at(i, k + 1), [0, 1, 0], tone);
  }
  const ground = new THREE.Mesh(apron.geometry(), material);
  ground.name = 'cliff'; ground.matrixAutoUpdate = false;
  group.add(ground);
}
