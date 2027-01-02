/**
 * Reusable geometry builders. All sizes are metres and all UVs are in metres, so any tiling
 * material keeps one texel density over the whole arena. Every solid has bevelled edges.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- noise

function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise, 0..1. */
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const L = (a, b, t) => a + (b - a) * t;
  return L(
    L(L(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), L(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
    L(L(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), L(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v),
    w);
}

export function fbm3(x, y, z, oct = 3) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z); n += a; a *= 0.5; x *= 2.03; y *= 2.03; z *= 2.03; }
  return s / n;
}

// ---------------------------------------------------------------- helpers

function make(pos, nor, uv, idx, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col) g.setAttribute('shade', new THREE.Float32BufferAttribute(col, 1));
  g.setIndex(idx);
  return g;
}

const triA = new THREE.Vector3(), triB = new THREE.Vector3(), triC = new THREE.Vector3(), triN = new THREE.Vector3();
/** Keeps the triangles for which keep(a, b, c) is true. The corners are shared vectors. */
export function sift(g, keep) {
  const p = g.attributes.position, idx = g.index.array, out = [];
  for (let i = 0; i < idx.length; i += 3) if (keep(triA.fromBufferAttribute(p, idx[i]), triB.fromBufferAttribute(p, idx[i + 1]), triC.fromBufferAttribute(p, idx[i + 2]))) out.push(idx[i], idx[i + 1], idx[i + 2]);
  return g.setIndex(out);
}
/** Whether any eye inside the box lo..hi is in front of the triangle. The corner furthest along its normal decides for all. */
export function faces(a, b, c, lo, hi) {
  const e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z, e2x = c.x - a.x, e2y = c.y - a.y, e2z = c.z - a.z;
  triN.set(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x);
  return triN.x * ((triN.x > 0 ? hi[0] : lo[0]) - a.x) + triN.y * ((triN.y > 0 ? hi[1] : lo[1]) - a.y) + triN.z * ((triN.z > 0 ? hi[2] : lo[2]) - a.z) > 0;
}

/** Upright sheet in the XY plane, facing +Z, with its vertices at the given columns and rows (both ascending). */
export function sheetGrid(xs, ys) {
  const pos = [], nor = [], uv = [], idx = [], w = xs.length;
  for (const y of ys) for (const x of xs) { pos.push(x, y, 0); nor.push(0, 0, 1); uv.push(x, y); }
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
  return make(pos, nor, uv, idx);
}

/** Planar UVs from the dominant axis of each vertex normal. */
export function boxUV(g, ox = 0, oy = 0) {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u + ox; uv[i * 2 + 1] = v + oy;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Smooth normals across edges flatter than `angle`, hard ones elsewhere. Returns indexed geometry. */
export function crease(src, angle = 0.7) {
  const g = src.index ? src.toNonIndexed() : src;
  const p = g.attributes.position.array, n = p.length / 9;
  const fn = new Float32Array(n * 3), area = new Float32Array(n), at = new Map();
  const key = (i) => `${Math.round(p[i] * 2000)},${Math.round(p[i + 1] * 2000)},${Math.round(p[i + 2] * 2000)}`;
  const keys = [];
  for (let f = 0; f < n; f++) {
    const o = f * 9;
    const ax = p[o + 3] - p[o], ay = p[o + 4] - p[o + 1], az = p[o + 5] - p[o + 2];
    const bx = p[o + 6] - p[o], by = p[o + 7] - p[o + 1], bz = p[o + 8] - p[o + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const l = Math.hypot(x, y, z) || 1e-9;
    fn[f * 3] = x / l; fn[f * 3 + 1] = y / l; fn[f * 3 + 2] = z / l; area[f] = l;
    for (let k = 0; k < 3; k++) {
      const s = key(o + k * 3); keys.push(s);
      if (!at.has(s)) at.set(s, []);
      at.get(s).push(f);
    }
  }
  const cos = Math.cos(angle), pos = [], nor = [], idx = [], seen = new Map();
  for (let f = 0; f < n; f++) {
    if (area[f] < 1e-8) continue;
    for (let k = 0; k < 3; k++) {
      const s = keys[f * 3 + k];
      let x = 0, y = 0, z = 0;
      for (const o of at.get(s)) {
        const d = fn[o * 3] * fn[f * 3] + fn[o * 3 + 1] * fn[f * 3 + 1] + fn[o * 3 + 2] * fn[f * 3 + 2];
        if (d > cos) { x += fn[o * 3] * area[o]; y += fn[o * 3 + 1] * area[o]; z += fn[o * 3 + 2] * area[o]; }
      }
      const l = Math.hypot(x, y, z) || 1;
      x /= l; y /= l; z /= l;
      const id = `${s}|${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
      let i = seen.get(id);
      if (i === undefined) {
        i = pos.length / 3; seen.set(id, i);
        const o = f * 9 + k * 3;
        pos.push(p[o], p[o + 1], p[o + 2]); nor.push(x, y, z);
      }
      idx.push(i);
    }
  }
  return boxUV(make(pos, nor, new Array((pos.length / 3) * 2).fill(0), idx));
}

// ---------------------------------------------------------------- solids

const boxCache = new Map();

/** Chamfered box centred on the origin. Chamfers use the face normals, so they shade as rounded edges. */
export function chamferBox(w, h, d, c = 0.02) {
  c = Math.min(c, w * 0.45, h * 0.45, d * 0.45);
  const id = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${c.toFixed(3)}`;
  if (boxCache.has(id)) return boxCache.get(id);
  const H = [w / 2, h / 2, d / 2], pos = [], nor = [], uv = [], idx = [];
  // Corner vertex that belongs to the face of `axis`.
  const P = (axis, s) => [0, 1, 2].map((k) => s[k] * (k === axis ? H[k] : H[k] - c));
  const plane = (q, axis) => (axis === 0 ? [q[2], q[1]] : axis === 1 ? [q[0], q[2]] : [q[0], q[1]]);
  function poly(list, uvAxis) {
    const base = pos.length / 3, q = list.map(([axis, s]) => P(axis, s));
    list.forEach(([axis, s], i) => {
      pos.push(...q[i]);
      nor.push(...[0, 1, 2].map((k) => (k === axis ? s[k] : 0)));
      uv.push(...plane(q[i], uvAxis));
    });
    const e1 = [0, 1, 2].map((k) => q[1][k] - q[0][k]), e2 = [0, 1, 2].map((k) => q[2][k] - q[0][k]);
    const m = [0, 1, 2].map((k) => q.reduce((a, v) => a + v[k], 0));
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const out = cr[0] * m[0] + cr[1] * m[1] + cr[2] * m[2] > 0;
    for (let i = 1; i < list.length - 1; i++) idx.push(base, base + (out ? i : i + 1), base + (out ? i + 1 : i));
  }
  const S = [-1, 1];
  for (let ax = 0; ax < 3; ax++) {
    const a = (ax + 1) % 3, b = (ax + 2) % 3;
    const s3 = (x, y, z) => { const r = [0, 0, 0]; r[ax] = x; r[a] = y; r[b] = z; return r; };
    for (const s of S) {
      poly([[ax, s3(s, -1, -1)], [ax, s3(s, 1, -1)], [ax, s3(s, 1, 1)], [ax, s3(s, -1, 1)]], ax);
      // Edges between faces ax and a, running along b.
      for (const t of S) poly([[ax, s3(s, t, -1)], [ax, s3(s, t, 1)], [a, s3(s, t, 1)], [a, s3(s, t, -1)]], ax);
    }
  }
  for (const x of S) for (const y of S) for (const z of S) poly([[0, [x, y, z]], [1, [x, y, z]], [2, [x, y, z]]], 1);
  const g = make(pos, nor, uv, idx);
  boxCache.set(id, g);
  return g;
}

/** How far a point `over` a cutting plane is pushed back. The arris is worn round over a width of 2 * s. */
const worn = (over, s) => (over <= -s ? 0 : over >= s ? over : (over + s) ** 2 / (4 * s));

/** Rough-hewn stone block: worn corners, uneven faces, the odd broken edge. */
export function hewnBlock(w, h, d, rng, { amp = 0.03, round = 0.06, seg = 0.42, chip = 0.5, slant = false, joint = false, open = false, flank = false, seam = null, cuts: broken = 0, wear = 0 } = {}) {
  const n = (v) => Math.max(1, Math.min(6, Math.round(v / seg)));
  const src = new THREE.BoxGeometry(w, h, d, n(w) + 1, n(h) + 1, n(d));
  const p = src.attributes.position, s = rng() * 900;
  const cuts = [];
  if (broken || rng() < chip) {
    const k = broken || (rng() < 0.3 ? 2 : 1);
    for (let i = 0; i < k; i++) {
      const dir = V(rng.pick([-1, 1]) * rng.range(0.4, 1), rng.pick([-1, 1]) * rng.range(0.4, 1), rng.range(0.2, 1) * (broken ? rng.pick([-1, 1]) : 1)).normalize();
      cuts.push({ dir, off: (Math.abs(dir.x) * w + Math.abs(dir.y) * h + Math.abs(dir.z) * d) / 2 - (broken ? rng.range(0.1, 0.26) : rng.range(0.05, 0.16)) });
    }
  }
  // A block sheared through on its way down.
  if (slant) cuts.push({ dir: V(rng.pick([-1, 1]) * rng.range(0.35, 1.1), 1, rng.range(-0.4, 0.4)).normalize(), off: h * rng.range(-0.05, 0.3) });
  const q = V();
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i);
    // Pull corners and edges in.
    const ex = Math.max(0, Math.abs(q.x) - w / 2 + round) / round, ey = Math.max(0, Math.abs(q.y) - h / 2 + round) / round;
    const ez = Math.max(0, Math.abs(q.z) - d / 2 + round) / round;
    let e = Math.max(0, Math.hypot(ex, ey, ez) - 1) * round * 0.75;
    // Arrises are knocked off in bites of different depth.
    if (wear) e += wear * Math.max(Math.min(ex, ey), Math.min(ex, ez), Math.min(ey, ez)) * Math.max(0, noise3(q.x * 5 + s, q.y * 5, q.z * 5) - 0.3);
    const wob = (fbm3(q.x * 1.9 + s, q.y * 1.9, q.z * 1.9 + s, 3) - 0.5) * 2 * amp;
    const l = q.length() || 1;
    q.x -= (q.x / l) * e - Math.sign(q.x) * (ex > 0.99 ? wob : 0);
    q.y -= (q.y / l) * e - Math.sign(q.y) * (ey > 0.99 ? wob * 0.5 : 0);
    q.z -= (q.z / l) * e - Math.sign(q.z) * (ez > 0.99 ? wob * 1.5 : 0);
    for (const c of cuts) {
      const over = q.dot(c.dir) - c.off + (noise3(q.x * 7 + s, q.y * 7, q.z * 7) - 0.5) * 0.05;
      q.addScaledVector(c.dir, -worn(over, broken ? 0.07 : 0.02));
    }
    p.setXYZ(i, q.x, q.y, q.z);
  }
  const g = crease(src, broken ? 0.7 : 0.62);
  if (joint) {
    // Faces inside a wall joint see little light; without this, lamps outline every block.
    const r = g.attributes.position, nr = g.attributes.normal, sh = new Float32Array(r.count);
    for (let i = 0; i < r.count; i++) {
      const side = Math.min(1, Math.max(0, 1.25 - Math.abs(nr.getZ(i)) * 1.8));
      sh[i] = Math.max(0.1, Math.min(1, 1 - (d / 2 - Math.abs(r.getZ(i)) - 0.035) * 9) * (1 - side * 0.62));
    }
    g.setAttribute('shade', new THREE.BufferAttribute(sh, 1));
    // The back half is buried in the wall, except where the top has come off.
    if (open) return g;
    const ix = g.index.array, keep = [];
    for (let i = 0; i < ix.length; i += 3) if (Math.max(r.getZ(ix[i]), r.getZ(ix[i + 1]), r.getZ(ix[i + 2])) > 0.05) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    g.setIndex(keep);
  }
  if (seam !== null) {
    // A stone laid against others: its bed is always hidden, 'x' hides the ends too and 't' the top.
    // Only what lies in the joint itself is dark. A face left open by a chip is weathered stone like the front.
    const r = g.attributes.position, nr = g.attributes.normal, sh = new Float32Array(nr.count), clamp = (v) => Math.min(1, Math.max(0, v));
    const shut = (n, at, half) => clamp((Math.abs(n) - 0.72) * 5) * clamp(1.5 - (half - Math.abs(at)) * 16);
    for (let i = 0; i < nr.count; i++) {
      const y = nr.getY(i);
      sh[i] = 1 - 0.86 * Math.max(seam.includes('x') ? shut(nr.getX(i), r.getX(i), w / 2) : 0, y < 0 || seam.includes('t') ? shut(y, r.getY(i), h / 2) : 0);
    }
    g.setAttribute('shade', new THREE.BufferAttribute(sh, 1));
  }
  if (flank) {
    // Sides and beds of a projecting stone sink into shade towards the wall behind it.
    const r = g.attributes.position, nr = g.attributes.normal, sh = new Float32Array(r.count);
    for (let i = 0; i < r.count; i++) {
      const front = Math.min(1, Math.max(0, r.getZ(i) / d + 0.5)), side = Math.min(1, Math.abs(nr.getX(i)) * 1.2);
      sh[i] = Math.max(0.1, 1 - side * (0.85 - 0.4 * front * front) - Math.min(1, Math.abs(nr.getY(i)) * 1.2) * 0.75);
    }
    g.setAttribute('shade', new THREE.BufferAttribute(sh, 1));
  }
  return g;
}

/** Arch stone filling the ring sector r0..r1, a0..a1: a hewn block bent round the centre, so its joints stay radial. */
export function voussoir(r0, r1, a0, a1, depth, rng) {
  const rm = (r0 + r1) / 2, g = hewnBlock((a1 - a0) * rm - 0.012, r1 - r0, depth, rng, { amp: 0.012, round: 0.035, chip: 0.25, seg: 0.3 });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = (a0 + a1) / 2 - p.getX(i) / rm, r = rm + p.getY(i);
    p.setXYZ(i, Math.cos(a) * r, Math.sin(a) * r, p.getZ(i));
  }
  return crease(g, 0.62);
}

/** Broken stone: an icosphere cut by random planes and roughened. */
export function rock(rng, size = 1, detail = 1, flat = 0.75) {
  const src = detail < 0 ? new THREE.OctahedronGeometry(1) : new THREE.IcosahedronGeometry(1, detail);
  const p = src.attributes.position, s = rng() * 700, cuts = [];
  for (let i = 0; i < 7; i++) {
    cuts.push({ d: V(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(), o: rng.range(0.42, 0.8) });
  }
  const sx = rng.range(0.8, 1.35), sy = flat * rng.range(0.7, 1.1), sz = rng.range(0.7, 1.1), q = V();
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i);
    for (const c of cuts) q.addScaledVector(c.d, -worn(q.dot(c.d) - c.o, 0.16));
    q.multiplyScalar(1 + (fbm3(q.x * 2.3 + s, q.y * 2.3, q.z * 2.3, 2) - 0.5) * 0.28);
    p.setXYZ(i, q.x * sx * size, q.y * sy * size, q.z * sz * size);
  }
  return crease(src, detail < 0 ? 0.5 : 0.72);
}

/**
 * Surface of revolution about Y. `profile` is [[r, y], ...] from bottom to top along the outside.
 * Profile corners sharper than ~35 degrees stay hard, so small chamfers in the profile catch light.
 */
export function lathe(profile, seg = 24, { arc = Math.PI * 2, wobble = 0, seed = 0 } = {}) {
  const pos = [], nor = [], uv = [], idx = [];
  const dirs = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const dr = profile[i + 1][0] - profile[i][0], dy = profile[i + 1][1] - profile[i][1], l = Math.hypot(dr, dy) || 1;
    dirs.push([dy / l, -dr / l, l]);
  }
  const rMax = Math.max(...profile.map((p) => p[0]));
  let v = 0;
  for (let i = 0; i < dirs.length; i++) {
    const blend = (j) => (j < 0 || j >= dirs.length || dirs[i][0] * dirs[j][0] + dirs[i][1] * dirs[j][1] < 0.8
      ? dirs[i] : [dirs[i][0] + dirs[j][0], dirs[i][1] + dirs[j][1]]);
    const ends = [[profile[i], blend(i - 1), v], [profile[i + 1], blend(i + 1), v + dirs[i][2]]];
    v += dirs[i][2];
    const base = pos.length / 3;
    for (const [pt, n, vv] of ends) {
      const nl = Math.hypot(n[0], n[1]) || 1;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * arc, c = Math.cos(a), s = Math.sin(a);
        const r = pt[0] * (1 + (wobble ? (noise3(c * 1.7 + seed, pt[1] * 1.3, s * 1.7) - 0.5) * wobble : 0));
        pos.push(c * r, pt[1], s * r);
        nor.push((c * n[0]) / nl, n[1] / nl, (s * n[0]) / nl);
        uv.push(a * rMax, vv);
      }
    }
    for (let k = 0; k < seg; k++) {
      const a = base + k, b = a + seg + 1;
      if (profile[i][0] > 1e-5) idx.push(a, b, a + 1);
      if (profile[i + 1][0] > 1e-5) idx.push(a + 1, b, b + 1);
    }
  }
  return make(pos, nor, uv, idx);
}

/** Cuts the legs of a polyline into pieces no longer than `step`; corners stay. */
export function subdivide(line, step) {
  const out = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/**
 * Cast vessel split open: outer and inner wall over an arc, with the full thickness showing in two torn lips.
 * Both profiles run bottom to top as [r, y]. Edges wander by height and bulge mid-wall, so each lip has broken bevels.
 */
export function splitShell(outer, inner, arc, { seg = 50, seed = 4, wobble = 0.035, reach = 0.3, amp = 0.2, fracture = null } = {}) {
  const o = subdivide(outer, 0.19), n = subdivide(inner, 0.19), line = [...o, ...n.slice().reverse()], pos = [], idx = [];
  const drift = (y, s) => (noise3(y * 1.6 + s, s, 1) + 0.38 * noise3(y * 5.1, s, 3) + 0.31 * noise3(y * 17, s, 5) - 0.845) * amp;
  const at = (r, y, a, push = 0) => {
    const c = Math.cos(a), s = Math.sin(a), k = r * (1 + (noise3(c * 1.7 + seed, y * 1.3, s * 1.7) - 0.5) * wobble);
    const b = a + Math.max(0, 1 - a / reach) * (fracture ? fracture(y, 1) : drift(y, seed))
      - Math.max(0, 1 - (arc - a) / reach) * (fracture ? fracture(y, -1) : -drift(y, seed + 9)) + push;
    const chip = Math.max(0, 1 - Math.min(a, arc - a) * 18);
    const radius = k * (1 - chip * 0.045 * noise3(y * 15, r * 7.3, a));
    pos.push(Math.cos(b) * radius, y + chip * (noise3(y * 9.4, a, r * 5) - 0.5) * 0.074, Math.sin(b) * radius);
  };
  const grid = (rows, cols, base, flip) => {
    for (let j = 0; j < rows - 1; j++) for (let k = 0; k < cols - 1; k++) {
      const a = base + j * cols + k, b = a + cols;
      if (flip) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  };
  // Spend extra sections only at the fracture, so the lip can crumble independently of the casting.
  const angles = [0, 0.018, 0.049, ...Array.from({ length: seg - 1 }, (_, i) => ((i + 1) / seg) * arc), arc - 0.049, arc - 0.018, arc];
  for (const [r, y] of line) for (const angle of angles) at(r, y, angle);
  grid(line.length, angles.length, 0, false);
  for (const end of [0, arc]) {
    const base = pos.length / 3, out = end ? 1 : -1;
    o.forEach(([r, y], j) => {
      const t = (j / (o.length - 1)) * (n.length - 1), i = Math.min(n.length - 2, Math.floor(t)), q = [n[i][0] + (n[i + 1][0] - n[i][0]) * (t - i), n[i][1] + (n[i + 1][1] - n[i][1]) * (t - i)];
      [0, 0.2, 0.5, 0.8, 1].forEach((u, k) => {
        const R = r + (q[0] - r) * u, bulge = k % 4 ? (0.05 + 0.13 * noise3(y * 6.5, k * 1.7, seed + end)) * (k === 2 ? 1 : 0.62) : 0;
        at(R, y + (q[1] - y) * u, end, (out * bulge) / Math.max(0.6, R));
      });
    });
    grid(o.length, 5, base, !end);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return crease(g, 0.55);
}

/** Closed cylinder with chamfered rims, along Y, centred. */
export function drum(r, h, seg = 20, c = 0.015) {
  c = Math.min(c, r * 0.4, h * 0.4);
  return lathe([[0, -h / 2], [r - c, -h / 2], [r, -h / 2 + c], [r, h / 2 - c], [r - c, h / 2], [0, h / 2]], seg);
}

/** Extrude a closed counter-clockwise 2D outline along Z, centred, with flat sides and caps. */
export function extrude(pts, len, holes = []) {
  const pos = [], nor = [], uv = [], idx = [];
  const side = (loop) => {
    let u = 0;
    for (let i = 0; i < loop.length; i++) {
      const [x0, y0] = loop[i], [x1, y1] = loop[(i + 1) % loop.length];
      const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy);
      if (l < 1e-6) continue;
      const b = pos.length / 3;
      for (const [x, y, z, uu] of [[x0, y0, -len / 2, u], [x1, y1, -len / 2, u + l], [x1, y1, len / 2, u + l], [x0, y0, len / 2, u]]) {
        pos.push(x, y, z); nor.push(dy / l, -dx / l, 0); uv.push(z, uu);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      u += l;
    }
  };
  side(pts); holes.forEach(side);
  const v2 = (l) => l.map(([x, y]) => new THREE.Vector2(x, y));
  const tris = THREE.ShapeUtils.triangulateShape(v2(pts), holes.map(v2)), all = [pts, ...holes].flat();
  for (const s of [-1, 1]) {
    const b = pos.length / 3;
    all.forEach(([x, y]) => { pos.push(x, y, (s * len) / 2); nor.push(0, 0, s); uv.push(x, y); });
    tris.forEach(([a, c, d]) => (s > 0 ? idx.push(b + a, b + c, b + d) : idx.push(b + a, b + d, b + c)));
  }
  return make(pos, nor, uv, idx);
}

/** Rolled I-section along Z: depth h, flange width w. */
export function iBeam(len, h = 0.4, w = 0.22, tw = 0.03, tf = 0.04) {
  const a = w / 2, b = h / 2, t = tw / 2, c = Math.min(0.012, tf * 0.3), f = Math.min(0.03, w * 0.12);
  return extrude([
    [-a + c, -b], [a - c, -b], [a, -b + c], [a, -b + tf], [t + f, -b + tf], [t, -b + tf + f],
    [t, b - tf - f], [t + f, b - tf], [a, b - tf], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, b - tf],
    [-t - f, b - tf], [-t, b - tf - f], [-t, -b + tf + f], [-t - f, -b + tf], [-a, -b + tf], [-a, -b + c],
  ], len);
}

/** Rolled channel (C-section) along Z, open towards +X. */
export function cBeam(len, h = 0.24, w = 0.09, t = 0.02) {
  const b = h / 2, c = t * 0.4;
  return extrude([[c, -b], [w - c, -b], [w, -b + c], [w, -b + t], [t, -b + t], [t, b - t], [w, b - t], [w, b - c],
    [w - c, b], [c, b], [0, b - c], [0, -b + c]], len);
}

/** Angle section along Z. */
export function angleBar(len, w = 0.09, t = 0.012) {
  return extrude([[0, 0], [w, 0], [w, t], [t, t], [t, w], [0, w]], len);
}

/** Bullhead rail along Z, base at y = 0. */
export function railBar(len, s = 1) {
  return extrude([[-0.06, 0], [0.06, 0], [0.06, 0.012], [0.012, 0.03], [0.012, 0.085], [0.034, 0.1], [0.034, 0.128],
    [0.026, 0.138], [-0.026, 0.138], [-0.034, 0.128], [-0.034, 0.1], [-0.012, 0.085], [-0.012, 0.03], [-0.06, 0.012],
  ].map(([x, y]) => [x * s, y * s]), len);
}

// ---------------------------------------------------------------- swept shapes

/** Rounds the corners of a polyline with arcs of radius `bend`. */
export function bendPath(points, bend = 0.3, steps = 6) {
  const out = [points[0].clone()];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], a = V().subVectors(points[i - 1], p), b = V().subVectors(points[i + 1], p);
    const la = a.length(), lb = b.length();
    a.normalize(); b.normalize();
    const ang = a.angleTo(b);
    if (ang > 3.1) { out.push(p.clone()); continue; }
    const cut = Math.min(bend / Math.tan(ang / 2), la * 0.49, lb * 0.49);
    const s = p.clone().addScaledVector(a, cut), e = p.clone().addScaledVector(b, cut);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, u = 1 - t;
      // Rational quadratic, which is an exact arc for this weight.
      const w = Math.sin(ang / 2), den = u * u + 2 * u * t * w + t * t;
      out.push(V().addScaledVector(s, u * u / den).addScaledVector(p, (2 * u * t * w) / den).addScaledVector(e, (t * t) / den));
    }
  }
  out.push(points[points.length - 1].clone());
  return out;
}

/** Tube swept along a polyline with a rotation-minimising frame. */
export function tube(path, r, seg = 12, caps = true) {
  const pos = [], nor = [], uv = [], idx = [];
  const tan = path.map((p, i) => V().subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize());
  let n = Math.abs(tan[0].y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
  n.addScaledVector(tan[0], -n.dot(tan[0])).normalize();
  let len = 0;
  const b = V(), d = V(), rad = (i) => (typeof r === 'function' ? r(i / (path.length - 1)) : r);
  path.forEach((p, i) => {
    if (i) {
      len += p.distanceTo(path[i - 1]);
      n.addScaledVector(tan[i], -n.dot(tan[i])).normalize();
    }
    b.crossVectors(tan[i], n);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      d.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(b, Math.sin(a));
      pos.push(p.x + d.x * rad(i), p.y + d.y * rad(i), p.z + d.z * rad(i));
      nor.push(d.x, d.y, d.z); uv.push(a * rad(0), len);
    }
  });
  const w = seg + 1;
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < seg; k++) {
    const a = i * w + k;
    idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
  }
  if (caps) for (const e of [0, path.length - 1]) {
    const s = e ? 1 : -1, c = pos.length / 3;
    pos.push(path[e].x, path[e].y, path[e].z); nor.push(tan[e].x * s, tan[e].y * s, tan[e].z * s); uv.push(0, 0);
    for (let k = 0; k <= seg; k++) {
      const o = (e * w + k) * 3;
      pos.push(pos[o], pos[o + 1], pos[o + 2]); nor.push(tan[e].x * s, tan[e].y * s, tan[e].z * s);
      uv.push(Math.cos((k / seg) * 6.283) * rad(0), Math.sin((k / seg) * 6.283) * rad(0));
    }
    for (let k = 0; k < seg; k++) s > 0 ? idx.push(c, c + 1 + k, c + 2 + k) : idx.push(c, c + 2 + k, c + 1 + k);
  }
  return make(pos, nor, uv, idx);
}

/** Points of a hanging cable. */
export function sagPath(a, b, sag, n = 14) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, p = a.clone().lerp(b, t);
    p.y -= sag * 4 * t * (1 - t);
    return p;
  });
}

/** One stadium-shaped chain link along Y, pitch = 2 * half. */
export function chainLink(half = 0.075, w = 0.045, r = 0.016) {
  const path = [], n = 3, s = half - w + r * 0.9;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; path.push(V(Math.cos(a) * w, s + Math.sin(a) * w, 0)); }
  for (let i = 0; i <= n; i++) { const a = Math.PI + (i / n) * Math.PI; path.push(V(Math.cos(a) * w, -s + Math.sin(a) * w, 0)); }
  path.push(path[0].clone());
  return tube(path, r, 4, false);
}

/** Domed rivet head on +Y. */
export const rivetHead = (r = 0.022) => lathe([[r * 1.1, 0], [r * 0.88, r * 0.5], [0, r * 0.82]], r < 0.03 ? 5 : 6);

/** Hex nut with a stud end on +Y; the smallest go without the stud. */
export function hexBolt(r = 0.03) {
  const nut = crease(lathe([[r, 0], [r, r * 0.9], [0, r * 0.9]], 6), 0.3);
  return r < 0.02 ? nut : merge([nut, lathe([[r * 0.52, r * 0.9], [r * 0.5, r * 1.45], [0, r * 1.45]], 5)]);
}

/** Pipe flange about Y: two bolted plates with a gasket gap. */
export function flange(r, w = 0.09, seg = r > 0.15 ? 16 : r > 0.09 ? 14 : 10) {
  const R = r * 1.5 + 0.025, h = w / 2, g = 0.006;
  return lathe([[r, -h - 0.03], [r * 1.18, -h], [R - 0.008, -h], [R, -h + 0.008], [R, -g - 0.004], [R - 0.012, -g],
    [R - 0.012, g], [R, g + 0.004], [R, h - 0.008], [R - 0.008, h], [r * 1.18, h], [r, h + 0.03]], seg);
}

/** Convex polygon slab with its top at y = 0; edges are darkened through the `shade` attribute. */
export function slab(poly, thick, c = 0.025, skirt = 0.16) {
  const pos = [], nor = [], uv = [], idx = [], sh = [], n = poly.length;
  const mx = poly.reduce((a, p) => a + p[0], 0) / n, mz = poly.reduce((a, p) => a + p[1], 0) / n;
  const inset = (dist) => poly.map((p, i) => {
    const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n];
    const e1 = norm2(p[0] - a[0], p[1] - a[1]), e2 = norm2(b[0] - p[0], b[1] - p[1]);
    let n1 = [-e1[1], e1[0]], n2 = [-e2[1], e2[0]];
    if (n1[0] * (mx - p[0]) + n1[1] * (mz - p[1]) < 0) n1 = [-n1[0], -n1[1]];
    if (n2[0] * (mx - p[0]) + n2[1] * (mz - p[1]) < 0) n2 = [-n2[0], -n2[1]];
    const m = norm2(n1[0] + n2[0], n1[1] + n2[1]), k = Math.max(0.35, m[0] * n1[0] + m[1] * n1[1]);
    // Never cross the centroid on slivers.
    const lim = Math.hypot(mx - p[0], mz - p[1]) * 0.7;
    return [p[0] + m[0] * Math.min(dist / k, lim), p[1] + m[1] * Math.min(dist / k, lim)];
  });
  const ring = (pts, y, s, up) => {
    const b = pos.length / 3;
    pts.forEach((p, i) => {
      const o = norm2(poly[i][0] - mx, poly[i][1] - mz);
      pos.push(p[0], y, p[1]);
      nor.push(...(up ? [0, 1, 0] : [o[0], 0, o[1]])); uv.push(p[0], p[1] + (up ? 0 : y)); sh.push(s);
    });
    return b;
  };
  const cw = poly.reduce((a, p, i) => { const q = poly[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) > 0;
  const quad = (a, b) => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (cw) idx.push(a + i, b + i, a + j, a + j, b + i, b + j); else idx.push(a + i, a + j, b + i, a + j, b + j, b + i);
    }
  };
  const low = ring(poly, -thick, 0.3, false), edge = ring(poly, -c, 0.5, false), top = ring(inset(c), 0, 0.72, true);
  const mid = ring(inset(skirt), 0, 1, true);
  quad(low, edge); quad(edge, top); quad(top, mid);
  for (let i = 1; i < n - 1; i++) cw ? idx.push(mid, mid + i + 1, mid + i) : idx.push(mid, mid + i, mid + i + 1);
  return make(pos, nor, uv, idx, sh);
}
const norm2 = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

/** Splits a convex polygon by a line through p with direction d. */
export function splitPoly(poly, p, d) {
  const side = (q) => (q[0] - p[0]) * d[1] - (q[1] - p[1]) * d[0];
  const A = [], B = [];
  poly.forEach((q, i) => {
    const r = poly[(i + 1) % poly.length], a = side(q), b = side(r);
    (a >= 0 ? A : B).push(q);
    if ((a >= 0) !== (b >= 0)) {
      const t = a / (a - b), m = [q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t];
      A.push(m); B.push(m);
    }
  });
  return [A, B].filter((x) => x.length > 2);
}

/**
 * Rigid corrugated panel in XZ, ribs along X; the material supplies the corrugation. It only bends along straight
 * creases across the ribs, peels at a corner and tears off rib by rib. Both faces are modelled.
 */
export function roofSheet(w, len, rng, tear = 0.4, formed = null) {
  const nz = Math.round(len / 0.15), pos = [], idx = [], ends = [];
  // Creases: position along the ribs, skew across them and the change of slope.
  const folds = Array.from({ length: rng() < 0.35 + tear * 0.4 ? rng.int(1, 2) : 0 }, () => [rng.range(-0.3, 0.3) * w, rng.range(-0.3, 0.3), rng.range(-0.22, 0.12) * tear]);
  const peel = rng() < tear * 0.7 ? { x: rng.pick([-1, 1]), z: rng.pick([-1, 1]), at: rng.range(0.62, 0.85), k: rng.range(0.35, 1.1) * rng.pick([1, 1, -1]) } : null;
  const lift = (x, z) => {
    let y = 0;
    for (const [c, skew, k] of folds) y += Math.max(0, (x - c - skew * z) * Math.sign(c || 1)) * k;
    if (peel) y += Math.max(0, ((x * peel.x) / (w / 2)) * 0.62 + ((z * peel.z) / (len / 2)) * 0.62 - peel.at) * peel.k;
    return y;
  };
  // Each end is a factory edge with a few rips in it: slanted runs that start and finish on the edge.
  for (const s of [-1, 1]) {
    const back = new Float32Array(nz + 1);
    for (let n = rng() < tear ? rng.int(1, 2) : 0; n > 0; n--) {
      const mid = rng.range(0, nz), wide = rng.range(0.12, 0.4) * nz, deep = rng.range(0.1, 0.42) * w * tear, lean = rng.range(0.15, 0.85);
      for (let j = 0; j <= nz; j++) {
        const t = (j - mid) / wide + lean;
        if (t > 0 && t < 1) back[j] = Math.max(back[j], deep * Math.min(t / lean, (1 - t) / (1 - lean)) * rng.range(0.86, 1));
      }
    }
    ends.push(Array.from({ length: nz }, (_, j) => [s * (w / 2 - back[j]), s * (w / 2 - back[j + 1])]));
  }
  // The same pattern of surviving fasteners also applies to the folded
  // panels. On those, the free edge has torn clear of the fasteners.
  const at = (x, z) => {
    const v = (z / len + 0.5) * nz, j = Math.min(nz - 1, Math.max(0, Math.floor(v))), [a, b] = ends.map((e) => e[j][0] + (e[j][1] - e[j][0]) * (v - j));
    return x > a + 0.04 && x < b - 0.04 ? lift(x, z) : null;
  };
  if (formed) return { g: formed(), at };
  // A flat panel needs no cuts along the ribs.
  const nx = folds.length || peel ? 5 : 1;
  for (let j = 0; j < nz; j++) for (let k = 0; k < 2; k++) {
    const z0 = (j / nz - 0.5) * len, z1 = ((j + 1) / nz - 0.5) * len, b = pos.length / 3;
    for (const [z, e] of [[z0, 0], [z1, 1]]) for (let i = 0; i <= nx; i++) {
      const x = ends[0][j][e] + (ends[1][j][e] - ends[0][j][e]) * (i / nx);
      pos.push(x, lift(x, z) - k * 0.006, z);
    }
    for (let i = 0; i < nx; i++) {
      const p = b + i, q = p + 1, r = p + nx + 1, t = r + 1;
      if (k) idx.push(p, q, r, q, t, r); else idx.push(p, r, q, q, r, t);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const out = crease(g, 0.12), p = out.attributes.position, n = out.attributes.normal, uv = out.attributes.uv, sh = new Float32Array(p.count);
  // The ribs of the material run along v, and so does the rust: down the slope. Little light reaches the underside.
  for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getZ(i), p.getX(i)); sh[i] = n.getY(i) < 0 ? 0.6 : 1; }
  out.setAttribute('shade', new THREE.BufferAttribute(sh, 1));
  return { g: out, at };
}

// ---------------------------------------------------------------- merging

const _p = V(), _n = V(), _nm = new THREE.Matrix3();

/** Merges geometries, each optionally { g, m, f } with a matrix and a colour function f(pos, normal, shade, out). */
export function merge(parts, withColor = false) {
  let nv = 0, ni = 0;
  for (const it of parts) { const g = it.g || it; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const col = withColor ? new Float32Array(nv * 3) : null, idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, o = 0;
  const rgb = [1, 1, 1];
  for (const it of parts) {
    const g = it.g || it, m = it.m || null, a = g.attributes, n = a.position.count;
    const flip = m && m.determinant() < 0;
    if (m) _nm.getNormalMatrix(m);
    for (let i = 0; i < n; i++) {
      _p.fromBufferAttribute(a.position, i); _n.fromBufferAttribute(a.normal, i);
      if (m) { _p.applyMatrix4(m); _n.applyMatrix3(_nm).normalize(); }
      const k = v + i;
      pos[k * 3] = _p.x; pos[k * 3 + 1] = _p.y; pos[k * 3 + 2] = _p.z;
      nor[k * 3] = _n.x; nor[k * 3 + 1] = _n.y; nor[k * 3 + 2] = _n.z;
      uv[k * 2] = a.uv.getX(i) + (it.ou || 0); uv[k * 2 + 1] = a.uv.getY(i) + (it.ov || 0);
      if (col) {
        it.f(_p, _n, a.shade ? a.shade.getX(i) : 1, rgb);
        col[k * 3] = rgb[0]; col[k * 3 + 1] = rgb[1]; col[k * 3 + 2] = rgb[2];
      }
    }
    const c = g.index ? g.index.count : n;
    for (let i = 0; i < c; i += 3) {
      const at = (j) => v + (g.index ? g.index.getX(i + j) : i + j);
      idx[o++] = at(0); idx[o++] = at(flip ? 2 : 1); idx[o++] = at(flip ? 1 : 2);
    }
    v += n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
