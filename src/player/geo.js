/**
 * Modelling kit for the Warden: lofts, lathes, conforming plates, sweeps, hoses and fasteners.
 *
 * Every generator returns a part { p, uv, e, i }: positions, uvs in metres, an edge-wear mask (1 on bevels) and
 * indices. MeshBuilder merges parts into one skinned geometry, welding normals by position so narrow bevels shade
 * like weighted normals. Limb frames run from the far end to the near end: x points outward on the left side of the
 * body, z points forward, so the right side is always a mirror of the left.
 */
import * as THREE from 'three';

const V = THREE.Vector3;
const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export const part = () => ({ p: [], uv: [], e: [], i: [] });

export function join(...parts) {
  const out = part();
  for (const s of parts.flat()) {
    const base = out.p.length / 3;
    for (const v of s.p) out.p.push(v);
    for (const v of s.uv) out.uv.push(v);
    for (const v of s.e) out.e.push(v);
    for (const v of s.i) out.i.push(v + base);
  }
  return out;
}

const tmp = new V();
export function xf(s, m) {
  const out = { p: new Array(s.p.length), uv: s.uv, e: s.e, i: s.i };
  for (let k = 0; k < s.p.length; k += 3) {
    tmp.set(s.p[k], s.p[k + 1], s.p[k + 2]).applyMatrix4(m);
    out.p[k] = tmp.x; out.p[k + 1] = tmp.y; out.p[k + 2] = tmp.z;
  }
  if (m.determinant() < 0) out.i = flip(s.i);
  return out;
}

function flip(i) {
  const o = i.slice();
  for (let k = 0; k < o.length; k += 3) { const t = o[k + 1]; o[k + 1] = o[k + 2]; o[k + 2] = t; }
  return o;
}

const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);
export const mirror = (s) => xf(s, MIRROR);

export function place(pos, rot = [0, 0, 0], scale = 1) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG));
  const s = Array.isArray(scale) ? new V(...scale) : new V(scale, scale, scale);
  return new THREE.Matrix4().compose(new V(...pos), q, s);
}

/** Matrix whose +Y is `up` and +Z is as close to `fwd` as possible. */
export function frameAt(pos, up, fwd = new V(0, 0, 1)) {
  const y = up.clone().normalize();
  let z = fwd.clone().addScaledVector(y, -fwd.dot(y));
  if (z.lengthSq() < 1e-6) z = new V(1, 0, 0).addScaledVector(y, -y.x);
  z.normalize();
  return new THREE.Matrix4().makeBasis(new V().crossVectors(y, z), y, z).setPosition(pos);
}

// ---------------------------------------------------------------- grids

/** fn(u, v) -> [x, y, z, edge?]. `us` run around, `vs` run along. Outward faces need u to turn from x to z. */
export function grid(fn, us, vs, { capStart = false, capEnd = false, inside = false } = {}) {
  const s = part(), nu = us.length, nv = vs.length;
  let along = 0;
  const prev = [];
  for (let j = 0; j < nv; j++) {
    let around = 0, px, py, pz;
    const row = [];
    for (let k = 0; k < nu; k++) {
      const [x, y, z, e = 0] = fn(us[k], vs[j], k, j);
      if (k) around += Math.hypot(x - px, y - py, z - pz);
      px = x; py = y; pz = z;
      row.push(x, y, z);
      s.p.push(x, y, z); s.e.push(e); s.uv.push(around, 0);
    }
    if (j) {
      // Mean ring spacing, so texture scale stays even along the part.
      let d = 0;
      for (let k = 0; k < nu; k++) d += Math.hypot(row[k * 3] - prev[k * 3], row[k * 3 + 1] - prev[k * 3 + 1], row[k * 3 + 2] - prev[k * 3 + 2]);
      along += d / nu;
    }
    for (let k = 0; k < nu; k++) s.uv[(j * nu + k) * 2 + 1] = along;
    prev.length = 0; prev.push(...row);
  }
  for (let j = 0; j < nv - 1; j++) {
    for (let k = 0; k < nu - 1; k++) {
      const a = j * nu + k, b = a + 1, c = a + nu, d = c + 1;
      s.i.push(a, c, b, b, c, d);
    }
  }
  const cap = (j, end) => {
    const c = s.p.length / 3;
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < nu - 1; k++) { const o = (j * nu + k) * 3; x += s.p[o]; y += s.p[o + 1]; z += s.p[o + 2]; }
    s.p.push(x / (nu - 1), y / (nu - 1), z / (nu - 1)); s.e.push(0); s.uv.push(s.uv[j * nu * 2 + (nu >> 1) * 2], s.uv[j * nu * 2 + 1] + 0.03);
    for (let k = 0; k < nu - 1; k++) { const a = j * nu + k; end ? s.i.push(a, c, a + 1) : s.i.push(a, a + 1, c); }
  };
  if (capStart) cap(0, false);
  if (capEnd) cap(nv - 1, true);
  if (inside) s.i = flip(s.i);
  return s;
}

export function range(a, b, n) {
  const o = [];
  for (let i = 0; i <= n; i++) o.push(a + ((b - a) * i) / n);
  return o;
}
export const around = (n) => range(0, TAU, n);

function catmull(a, b, c, d, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
}

/**
 * A closed tube described by key sections { t, c:[x,y,z], rx, rf, rb, n }: outer half width, front and back depth and
 * a superellipse exponent. Used both as rendered cloth and as an invisible cage that plates are laid over.
 */
export class Loft {
  constructor(keys, { forward = new V(0, 0, 1) } = {}) {
    this.k = keys.map((k) => ({ ri: k.rx, rf: k.rx, rb: k.rf ?? k.rx, n: 2, tw: 0, ...k }));
    this.forward = forward;
    this.length = 0;
    for (let i = 1; i < keys.length; i++) this.length += Math.hypot(...keys[i].c.map((v, a) => v - keys[i - 1].c[a]));
  }

  section(t) {
    const k = this.k;
    let i = 0;
    while (i < k.length - 2 && t > k[i + 1].t) i++;
    const a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(k.length - 1, i + 2)];
    const f = clamp((t - b.t) / (c.t - b.t));
    const get = (n) => catmull(a[n], b[n], c[n], d[n], f);
    const cc = [0, 1, 2].map((n) => catmull(a.c[n], b.c[n], c.c[n], d.c[n], f));
    return { c: cc, rx: get('rx'), ri: get('ri'), rf: get('rf'), rb: get('rb'), n: get('n'), tw: get('tw') };
  }

  frame(t) {
    const e = 0.01, a = this.section(clamp(t - e)).c, b = this.section(clamp(t + e)).c;
    const y = new V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const z = this.forward.clone().addScaledVector(y, -this.forward.dot(y)).normalize();
    return { x: new V().crossVectors(y, z), y, z };
  }

  raw(th, t) {
    if (this.cacheT !== t) { this.cacheT = t; this.cacheS = this.section(t); this.cacheF = this.frame(t); }
    const s = this.cacheS, f = this.cacheF, a = th + s.tw, co = Math.cos(a), si = Math.sin(a), pw = 2 / s.n;
    const u = Math.sign(co) * Math.abs(co) ** pw * (co > 0 ? s.rx : s.ri);
    const w = Math.sign(si) * Math.abs(si) ** pw * (si > 0 ? s.rf : s.rb);
    const past = t < 0 ? t : t > 1 ? t - 1 : 0; // carry straight on beyond either end
    return new V(s.c[0], s.c[1], s.c[2]).addScaledVector(f.x, u).addScaledVector(f.z, w).addScaledVector(f.y, past * this.length);
  }

  normal(th, t) {
    const e = 0.02, h = 0.01;
    t = clamp(t);
    const a = this.raw(th + e, t).sub(this.raw(th - e, t));
    const t0 = clamp(t - h), t1 = clamp(t + h);
    const b = this.raw(th, t1).sub(this.raw(th, t0));
    return b.cross(a).normalize();
  }

  at(th, t, h = 0) {
    const p = this.raw(th, t);
    return h ? p.addScaledVector(this.normal(th, t), h) : p;
  }

  /** Render the loft itself; disp(theta, t) pushes the surface along its normal. */
  mesh(nu, nv, { disp = null, t0 = 0, t1 = 1, ...o } = {}) {
    return grid((u, v) => {
      const p = this.at(u % TAU, v, disp ? disp(u % TAU, v) : 0);
      return [p.x, p.y, p.z, 0];
    }, around(nu), range(t0, t1, nv), o);
  }

  /** Map for plates: x metres around from angle `deg`, y metres along from t0, h outward. */
  map(deg, t0, { h: base = 0, flat = 0 } = {}) {
    const s = this.section(t0), r = (s.rx + s.ri + s.rf + s.rb) / 4, th0 = deg * DEG, L = this.length;
    const o = this.at(th0, t0), n = this.normal(th0, t0);
    return (x, y, h) => {
      const p = this.at(th0 + x / r, clamp(t0 + y / L, -0.2, 1.2), base + h);
      // `flat` pulls the plate toward its tangent plane, so armour reads as forged and not shrink-wrapped.
      if (flat) { const d = tmp.copy(p).sub(o).dot(n) - base - h; p.addScaledVector(n, -d * flat); }
      return p;
    };
  }
}

// ---------------------------------------------------------------- profiles

/** Round the corners of a polyline [[a, b, radius?], ...]; returns [a, b, edge]. */
export function bevel(pts, r = 0.002, { closed = false, seg = 2 } = {}) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], rr = p[2] ?? r;
    if ((!closed && (i === 0 || i === n - 1)) || rr <= 0) { out.push([p[0], p[1], 0]); continue; }
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const k = Math.min(rr, la * 0.48, lb * 0.48);
    const A = [p[0] + ((a[0] - p[0]) / la) * k, p[1] + ((a[1] - p[1]) / la) * k];
    const B = [p[0] + ((b[0] - p[0]) / lb) * k, p[1] + ((b[1] - p[1]) / lb) * k];
    for (let s = 0; s <= seg; s++) {
      const t = s / seg, u = 1 - t;
      out.push([u * u * A[0] + 2 * u * t * p[0] + t * t * B[0], u * u * A[1] + 2 * u * t * p[1] + t * t * B[1], 1]);
    }
  }
  return out;
}

/** Turn a profile [[radius, y, bevel?], ...] listed bottom to top around +Y. */
export function lathe(profile, n = 32, { r = 0.002, seg = 1, arc = TAU, wobble = null, ...o } = {}) {
  if (n > 12) n = Math.max(12, Math.round(n * 0.6));
  const pr = bevel(profile, r, { seg });
  return grid((u, j) => {
    const q = pr[j], w = wobble ? wobble(u, q[1]) : 1;
    return [Math.cos(u) * q[0] * w, q[1], Math.sin(u) * q[0] * w, q[2]];
  }, range(0, arc, n), pr.map((_, j) => j), o);
}

/** Rounded polygon outline, long edges subdivided to `step`. Corners may carry their own radius. */
export function outline(pts, r = 0.01, step = 0.022, seg = r < 0.0125 ? 1 : 2) {
  step *= 2.6;
  const c = bevel(pts, r, { closed: true, seg }), out = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d < 1e-6) continue;
    const m = Math.max(1, Math.round(d / step));
    for (let k = 0; k < m; k++) out.push([lerp(a[0], b[0], k / m), lerp(a[1], b[1], k / m)]);
  }
  let area = 0;
  for (let i = 0; i < out.length; i++) { const a = out[i], b = out[(i + 1) % out.length]; area += a[0] * b[1] - b[0] * a[1]; }
  return area < 0 ? out.reverse() : out;
}
export const rect = (w, h, r = 0.008, step) => outline([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], r, step);
export const disc = (r, n = 32) => range(0, TAU, n).slice(0, -1).map((a) => [Math.cos(a) * r, Math.sin(a) * r]);

/**
 * A plate with thickness and bevels, laid over map(x, y, h).
 * `face` is an optional list of [inset, height] steps after the bevel: raised rims, grooves, recessed panels.
 * `crown` domes the middle; `pillow` rounds the whole edge for stuffed or cast shapes.
 */
export function plate(map, line, { t = 0.006, b = 0.0018, face = [], crown = 0, loops = 4, back = false, pillow = 0 } = {}) {
  const n = line.length, s = part();
  const nrm = line.map((p, i) => {
    const a = line[(i + n - 1) % n], c = line[(i + 1) % n];
    const dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  let cx = 0, cy = 0;
  for (const p of line) { cx += p[0] / n; cy += p[1] / n; }
  const inset = (i, d) => [line[i][0] + nrm[i][0] * d, line[i][1] + nrm[i][1] * d];
  // Insets may not cross the middle of a small plate.
  let room = Infinity;
  for (let i = 0; i < n; i++) room = Math.min(room, Math.abs((cx - line[i][0]) * nrm[i][0] + (cy - line[i][1]) * nrm[i][1]));
  const rings = [];
  const add = (d, h, e, k = 0) => rings.push({ d: Math.min(d, room * 0.6), h, e, k });
  loops = Math.max(1, Math.round(loops * 0.55));
  if (back) add(0.004, -t, 0, 0.98);
  add(back ? b : Math.min(0.012, t * 2), -t, 0.2);
  add(0, -t + b, 0.7);
  if (pillow) {
    for (let k = 0; k <= 3; k++) { const a = (k / 3) * Math.PI * 0.5; add(pillow * (1 - Math.cos(a)), -pillow * (1 - Math.sin(a)), 0.35 * Math.sin(a * 2)); }
  } else {
    add(0, -b, 1); add(b, 0, 1); add(b + 0.005, 0, 0);
  }
  let last = [pillow || b + 0.005, 0];
  for (const f of face) {
    const step = Math.abs(f[1] - last[1]) > 1e-5;
    add(f[0], f[1], step || f[2] ? 0.8 : 0);
    if (step) add(f[0] + 0.003, f[1], 0);
    last = [step ? f[0] + 0.003 : f[0], f[1]];
  }
  const h0 = last[1];
  for (let k = 1; k <= loops; k++) add(last[0], h0, 0, k / loops);
  const pt = (x, y, h, k) => {
    const c = crown ? crown * (1 - (1 - k) * (1 - k)) : 0;
    const q = map(x, y, h + c);
    s.p.push(q.x, q.y, q.z);
  };
  rings.forEach((g, j) => {
    const on = g.h > -t + 1e-6 || !back;
    for (let i = 0; i <= n; i++) {
      const q = inset(i % n, g.d), x = lerp(q[0], cx, g.k), y = lerp(q[1], cy, g.k);
      pt(x, y, g.h, on ? g.k : 0);
      s.uv.push(x, y + g.h); s.e.push(g.e);
    }
    if (!j) return;
    for (let i = 0; i < n; i++) {
      const a = (j - 1) * (n + 1) + i, c = a + n + 1;
      s.i.push(a, a + 1, c, a + 1, c + 1, c);
    }
  });
  // Limb maps are left handed and flat maps are right handed; face outward either way.
  const o = map(cx, cy, 0), ax = map(cx + 0.002, cy, 0).sub(o), ay = map(cx, cy + 0.002, 0).sub(o);
  if (ax.cross(ay).dot(map(cx, cy, 0.002).sub(o)) < 0) s.i = flip(s.i);
  return s;
}

/** Flat map on a matrix: x and y on the plane, h along local +Z. */
export const flatMap = (m, curve = null) => (x, y, h) => new V(x, y, h + (curve ? curve(x, y) : 0)).applyMatrix4(m);

/** Block with bevelled edges. The outer face is at z = 0 and the body runs back to z = -d. */
export const block = (m, w, h, d, o = {}) => plate(flatMap(m, null), rect(w, h, o.r ?? 0.006, o.step ?? 0.05),
  { t: d, b: 0.002, loops: 1, ...o, face: o.face || [] });

// ---------------------------------------------------------------- sweeps

export class Path {
  constructor(pts, { up = null, closed = false } = {}) {
    this.c = new THREE.CatmullRomCurve3(pts.map((p) => (p.isVector3 ? p : new V(...p))), closed, 'centripetal');
    this.length = this.c.getLength();
    this.up = up;
    this.closed = closed;
  }

  frames(n) {
    const out = [];
    let y = null;
    for (let i = 0; i <= n; i++) {
      const p = this.c.getPointAt(i / n), w = this.c.getTangentAt(i / n);
      if (this.up) y = (typeof this.up === 'function' ? this.up(p, i / n) : this.up).clone();
      else if (!y) y = Math.abs(w.y) < 0.9 ? new V(0, 1, 0) : new V(0, 0, 1);
      // Parallel transport keeps hoses from twisting.
      y = y.clone().addScaledVector(w, -y.dot(w)).normalize();
      out.push({ p, w, y, x: new V().crossVectors(y, w) });
    }
    return out;
  }
}

/** Sweep a closed 2D profile [[x, y, edge]] along a path; y follows the path's up vector. */
export function sweep(path, profile, n, { scale = null, caps = true } = {}) {
  const f = path.frames(n), pr = [...profile, profile[0]];
  return grid((k, j) => {
    const q = pr[k], g = f[j], s = scale ? scale(j / n) : 1;
    const v = g.p.clone().addScaledVector(g.x, q[0] * s).addScaledVector(g.y, q[1] * s);
    return [v.x, v.y, v.z, q[2] || 0];
  }, pr.map((_, k) => k), range(0, n, n), { capStart: caps && !path.closed, capEnd: caps && !path.closed });
}

/** Strap cross section: flat, soft edged. */
export const strapProfile = (w, t) => bevel([[-w / 2, 0], [-w / 2, t], [w / 2, t], [w / 2, 0]], t * 0.45, { closed: true, seg: 1 })
  .map((q) => [q[0], q[1], q[2] * 0.4]);

/** Corrugated or plain hose. `rib` is ridge depth, `pitch` ridge spacing in metres. */
export function hose(path, r, { rib = 0, pitch = 0.012, seg = 10, step = 0.012, taper = null } = {}) {
  const prof = [0, 0.72, 1, 0.72], n = rib ? Math.round(path.length / pitch) * prof.length : Math.max(4, Math.round(path.length / step));
  const f = path.frames(n);
  return grid((u, j) => {
    const g = f[j], k = rib ? prof[j % prof.length] : 1;
    const R = (r + rib * k) * (taper ? taper(j / n) : 1);
    const p = g.p.clone().addScaledVector(g.x, Math.cos(u) * R).addScaledVector(g.y, -Math.sin(u) * R);
    return [p.x, p.y, p.z, rib ? (k === 1 ? 0.5 : 0) : 0];
  }, around(seg), range(0, n, n), { capStart: true, capEnd: true });
}

/** Hose clamp and threaded collar for a path end; +Y looks along the hose. */
export function fitting(r, len = 0.03, n = 18) {
  return join(
    lathe([[r * 0.9, 0], [r * 1.42, 0], [r * 1.42, len * 0.42], [r * 1.16, len * 0.46], [r * 1.16, len * 0.62], [r * 1.3, len * 0.66], [r * 1.3, len], [r * 0.9, len]], 6, { r: 0.0012 }),
    lathe([[r * 1.12, len * 0.9], [r * 1.24, len], [r * 1.24, len * 1.3], [r * 0.95, len * 1.36]], n, { r: 0.001 }),
  );
}

// ---------------------------------------------------------------- fasteners, all +Y up, base at y = 0

export const rivet = (r = 0.005, h = 0.6) => lathe([[r * 1.15, -0.001, 0], [r, r * h * 0.45, 0], [r * 0.55, r * h, 0], [0.0001, r * h * 1.08, 0]], 6, { r: 0 });

export const bolt = (r = 0.008, h = 0.006) => join(
  lathe([[r * 1.5, -0.001, 0], [r * 1.45, h * 0.24, 0], [r * 1.05, h * 0.26, 0]], 9, { r: 0 }),
  lathe([[r, h * 0.2, 0], [r, h, 0], [r * 0.8, h * 1.12, 0], [0.0001, h * 1.12, 0]], 6, { r: 0 }),
);

/** Ring of `n` parts on a circle of radius r in the local xz plane. */
export function ringOf(s, n, r, { y = 0, from = 0, to = TAU, face = false } = {}) {
  const out = [], full = Math.abs(to - from - TAU) < 1e-6;
  for (let k = 0; k < n; k++) {
    const a = from + ((to - from) * k) / (full ? n : n - 1);
    const m = new THREE.Matrix4().makeRotationY(-a).multiply(new THREE.Matrix4().makeTranslation(r, y, 0));
    if (face) m.multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2));
    out.push(xf(s, m));
  }
  return join(out);
}

/** Torus-like ring with any closed profile [[radial, y]], for clamps and handwheels. */
export function ring(R, profile, n = 32, r = 0.0015) {
  n = Math.max(12, Math.round(n * 0.7));
  const pr = bevel(profile, r, { closed: true, seg: 1 });
  pr.push(pr[0]);
  return grid((u, j) => [Math.cos(u) * (R + pr[j][0]), pr[j][1], Math.sin(u) * (R + pr[j][0]), pr[j][2]], around(n), pr.map((_, j) => j));
}

/** Sit a fastener on a plate map at (x, y), standing on height h. */
export function seat(map, s, x, y, h = 0) {
  const e = 0.004, p = map(x, y, h);
  const dx = map(x + e, y, h).sub(map(x - e, y, h)), dy = map(x, y + e, h).sub(map(x, y - e, h));
  const n = map(x, y, h + 0.01).sub(p).normalize(), c = dx.cross(dy).normalize();
  if (c.dot(n) < 0) c.negate();
  return xf(s, frameAt(p, c, dy));
}

// ---------------------------------------------------------------- merge

/** Collects parts with a surface and a skin rule, then bakes them into skinned geometry: { under, armour }. */
export class MeshBuilder {
  constructor(boneIndex) {
    this.bones = boneIndex;
    this.chunks = [];
    this.count = 0;
  }

  /**
   * surf: { color, rough, metal, layer, tile, wear, patina }; skin: bone name or fn(x,y,z) -> [[bone, weight], ...];
   * paint: optional fn(x,y,z) -> signed distance to the stripe centre in half-widths (inside when |d| < 1).
   */
  add(s, surf, skin, { paint = null, uv = [1, 1], tint = 1, under = false } = {}) {
    if (!s.p.length) return this;
    this.chunks.push({ s, surf, skin, paint, uv, tint, under });
    this.count += s.p.length / 3;
    return this;
  }

  /** Same part on both sides; skin names ending in L become R on the mirrored copy. */
  both(s, surf, skin, o = {}) {
    this.add(s, surf, skin, o);
    const swap = (n) => n.replace(/L(\d?)$/, 'R$1');
    const other = typeof skin === 'string' ? swap(skin) : (x, y, z) => skin(-x, y, z).map(([n, w]) => [swap(n), w]);
    return this.add(mirror(s), surf, other, o);
  }

  build({ ao = true } = {}) {
    const n = this.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    const col = new Float32Array(n * 3), surfA = new Float32Array(n * 4), mask = new Float32Array(n * 4);
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), idx = [];
    let o = 0, split = 0;
    const c = new THREE.Color();
    this.chunks.sort((p, q) => q.under - p.under);
    for (const { s, surf, skin, paint, uv: us, tint, under } of this.chunks) {
      const m = s.p.length / 3;
      weldedNormals(s, nor, o);
      c.set(surf.color).multiplyScalar(tint);
      const rigid = typeof skin === 'string' ? this.boneOf(skin) : -1;
      for (let k = 0; k < m; k++) {
        const v = o + k, x = s.p[k * 3], y = s.p[k * 3 + 1], z = s.p[k * 3 + 2];
        pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
        uv[v * 2] = s.uv[k * 2] * us[0] / surf.tile; uv[v * 2 + 1] = s.uv[k * 2 + 1] * us[1] / surf.tile;
        col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
        surfA[v * 4] = surf.rough; surfA[v * 4 + 1] = surf.metal; surfA[v * 4 + 2] = surf.layer; surfA[v * 4 + 3] = surf.wear;
        mask[v * 4] = s.e[k]; mask[v * 4 + 1] = 1; mask[v * 4 + 2] = paint ? paint(x, y, z) : 9; mask[v * 4 + 3] = surf.patina || 0;
        if (rigid >= 0) { si[v * 4] = rigid; sw[v * 4] = 1; continue; }
        const w = skin(x, y, z);
        let sum = 0;
        for (const q of w) sum += q[1];
        for (let b = 0; b < Math.min(4, w.length); b++) { si[v * 4 + b] = this.boneOf(w[b][0]); sw[v * 4 + b] = w[b][1] / sum; }
      }
      for (const k of s.i) idx.push(k + o);
      if (under) split = idx.length;
      o += m;
    }
    if (ao) bakeOcclusion(pos, nor, idx, mask);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSurf', new THREE.BufferAttribute(surfA, 4));
    g.setAttribute('aMask', new THREE.BufferAttribute(mask, 4));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    // Undersuit and armour share vertex buffers and differ only in their index.
    const under = new THREE.BufferGeometry(), all = new Uint32Array(idx);
    for (const k in g.attributes) under.setAttribute(k, g.attributes[k]);
    under.setIndex(new THREE.BufferAttribute(all.slice(0, split), 1));
    g.setIndex(new THREE.BufferAttribute(all.slice(split), 1));
    this.chunks = [];
    return { under, armour: g };
  }

  boneOf(name) {
    const b = this.bones[name];
    if (b === undefined) throw new Error(`no bone ${name}`);
    return b;
  }
}

/** Area-weighted normals, shared by every vertex at the same place within a part. */
function weldedNormals(s, out, offset) {
  const m = s.p.length / 3, ids = new Uint32Array(m), map = new Map();
  let next = 0;
  for (let k = 0; k < m; k++) {
    const key = `${Math.round(s.p[k * 3] * 2e4)},${Math.round(s.p[k * 3 + 1] * 2e4)},${Math.round(s.p[k * 3 + 2] * 2e4)}`;
    let id = map.get(key);
    if (id === undefined) { id = next++; map.set(key, id); }
    ids[k] = id;
  }
  const acc = new Float64Array(next * 3), p = s.p;
  for (let k = 0; k < s.i.length; k += 3) {
    const a = s.i[k] * 3, b = s.i[k + 1] * 3, c = s.i[k + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const q of [s.i[k], s.i[k + 1], s.i[k + 2]]) { const d = ids[q] * 3; acc[d] += nx; acc[d + 1] += ny; acc[d + 2] += nz; }
  }
  for (let k = 0; k < m; k++) {
    const d = ids[k] * 3, l = Math.hypot(acc[d], acc[d + 1], acc[d + 2]) || 1;
    out[(offset + k) * 3] = acc[d] / l; out[(offset + k) * 3 + 1] = acc[d + 1] / l; out[(offset + k) * 3 + 2] = acc[d + 2] / l;
  }
}

/**
 * Bind-pose ambient occlusion by marching short rays through a voxel copy of the model. Accurate enough for dirt and
 * contact darkening under plates, and takes a fraction of a second where ray casting would take many.
 */
function bakeOcclusion(pos, nor, idx, mask) {
  const S = 0.009, n = pos.length / 3;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let k = 0; k < pos.length; k++) { const a = k % 3; lo[a] = Math.min(lo[a], pos[k]); hi[a] = Math.max(hi[a], pos[k]); }
  const d = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / S) + 3);
  const vox = new Uint8Array(d[0] * d[1] * d[2]);
  const cell = (x, y, z) => {
    const i = Math.floor((x - lo[0]) / S) + 1, j = Math.floor((y - lo[1]) / S) + 1, k = Math.floor((z - lo[2]) / S) + 1;
    return i < 0 || j < 0 || k < 0 || i >= d[0] || j >= d[1] || k >= d[2] ? -1 : i + d[0] * (j + d[1] * k);
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const L = Math.max(Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]), Math.hypot(pos[a] - pos[c], pos[a + 1] - pos[c + 1], pos[a + 2] - pos[c + 2]));
    const m = Math.min(12, Math.ceil(L / (S * 0.8)));
    for (let u = 0; u <= m; u++) for (let v = 0; v <= m - u; v++) {
      const p = u / m, q = v / m, r = 1 - p - q;
      const at = cell(pos[a] * r + pos[b] * p + pos[c] * q, pos[a + 1] * r + pos[b + 1] * p + pos[c + 1] * q, pos[a + 2] * r + pos[b + 2] * p + pos[c + 2] * q);
      if (at >= 0) vox[at] = 1;
    }
  }
  const dirs = [];
  for (let k = 0; k < 26; k++) { const y = 1 - (2 * (k + 0.5)) / 26, r = Math.sqrt(1 - y * y), a = k * 2.39996; dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  for (let v = 0; v < n; v++) {
    const nx = nor[v * 3], ny = nor[v * 3 + 1], nz = nor[v * 3 + 2];
    const x = pos[v * 3] + nx * S * 1.7, y = pos[v * 3 + 1] + ny * S * 1.7, z = pos[v * 3 + 2] + nz * S * 1.7;
    let open = 0, sum = 0;
    for (const q of dirs) {
      const w = q[0] * nx + q[1] * ny + q[2] * nz;
      if (w < 0.15) continue;
      sum += w;
      let hit = 0;
      for (let s = 1; s <= 9; s++) {
        const r = S * (0.4 + s * 1.15), at = cell(x + q[0] * r, y + q[1] * r, z + q[2] * r);
        if (at >= 0 && vox[at]) { hit = 1 - (s - 1) / 12; break; }
      }
      open += w * (1 - hit);
    }
    mask[v * 4 + 1] = sum ? open / sum : 1;
  }
}
