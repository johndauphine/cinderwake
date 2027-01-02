/**
 * Hard-surface geometry kit for the weapons.
 *
 * Every solid leaves here with real bevels, flat faces that shade flat, UVs in metres, and an `aFx` attribute
 * (edge wear, cavity, heat glow, lamp) that the finish shader uses for chipped edges, grime and hot metal.
 *
 * Weapon space: +Z forward, +Y up, right-hand side at -X, origin in the middle of the firing grip.
 */
import * as THREE from 'three';
import { stored } from './baked.js';

const TAU = Math.PI * 2;
/** Distance over which edge wear fades across the neighbouring face. */
const FADE = 0.0026;
/** Half the diagonal of the smallest part worth drawing on a gun that hangs on her back, in metres. */
const SMALL = 0.012;
/** True while a lod 2 model is built: the same profiles, but with square edges, few facets and plain tubes. */
let coarse = false;

/** Plane the 2D profile is drawn in. side: (z, y), front: (x, y), top: (z, x). Depth runs along the third axis. */
const BASIS = {
  side: new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)),
  front: new THREE.Matrix4(),
  top: new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)),
};

class Buf {
  constructor() { this.p = []; this.n = []; this.uv = []; this.fx = []; this.mk = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx, ny, nz, u, v, wear = 0, cav = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v);
    this.fx.push(wear, cav, 0, 0); this.mk.push(-9, -9, 0, 0);
    return this.count - 1;
  }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.fx, 4));
    g.setAttribute('aMark', new THREE.Float32BufferAttribute(this.mk, 4));
    g.setIndex(this.i);
    return g;
  }
}

/* ------------------------------------------------------------------ profiles */

export const rect = (x0, y0, x1, y1, r) => [[x0, y0, r], [x1, y0, r], [x1, y1, r], [x0, y1, r]];

export function circle(cx, cy, r, n = 24, phase = 0) {
  if (coarse) n = Math.min(n, 10);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + phase;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  pts.smooth = true;
  return pts;
}

export const ngon = (cx, cy, r, n, phase = 0, round) => {
  const pts = circle(cx, cy, r, n, phase);
  pts.smooth = false;
  return round === undefined ? pts : pts.map((p) => [p[0], p[1], round]);
};

/** Rounded slot between two points. */
export function slot(x0, y0, x1, y1, r, n = 4) {
  if (coarse) n = 2;
  const a = Math.atan2(y1 - y0, x1 - x0), pts = [];
  for (let i = 0; i <= n; i++) { const t = a + Math.PI / 2 + (i / n) * Math.PI; pts.push([x0 + Math.cos(t) * r, y0 + Math.sin(t) * r]); }
  for (let i = 0; i <= n; i++) { const t = a - Math.PI / 2 + (i / n) * Math.PI; pts.push([x1 + Math.cos(t) * r, y1 + Math.sin(t) * r]); }
  pts.smooth = true;
  return pts;
}

/** Leaves out the corners of an open line that lie within tol of the straight run past them. */
function straighten(pts, tol) {
  const a = pts[0], b = pts[pts.length - 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
  let far = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const x = pts[i][0] - a[0], y = pts[i][1] - a[1], d = l < 1e-9 ? Math.hypot(x, y) : Math.abs(x * dy - y * dx) / l;
    if (d > far) { far = d; at = i; }
  }
  return far <= tol ? [a, b] : [...straighten(pts.slice(0, at + 1), tol).slice(0, -1), ...straighten(pts.slice(at), tol)];
}
const extent = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); };
/** A profile without its grooves and teeth, for a coarse model. */
function plain(pts, closed) {
  if (!coarse || pts.smooth) return pts;
  const tol = Math.min(0.005, extent(pts) * 0.07);
  return closed ? straighten([...pts, pts[0]], tol).slice(0, -1) : straighten(pts, tol);
}

const area = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
};

/**
 * Rounds the corners of a polyline and returns points that know how to inset themselves:
 * `at(d)` is the point moved d into the material, and never folds over at tight corners.
 */
function contour(input, { round, segs, closed = true, hole = false, fade = FADE }) {
  let pts = input;
  if (closed && (area(pts) < 0) !== hole) { pts = [...input].reverse(); pts.smooth = input.smooth; }
  const n = pts.length, out = [];
  const push = (x, y, nx, ny, wear, cav, at) => out.push({ x, y, nx, ny, wear, cav, at: at || ((d) => [x - nx * d, y - ny * d]) });
  const dir = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1e-9; return [x / l, y / l, l]; };

  if (pts.smooth) {
    for (let i = 0; i < n; i++) {
      const d1 = dir(pts[(i + n - 1) % n], pts[i]), d2 = dir(pts[i], pts[(i + 1) % n]);
      const nx = d1[1] + d2[1], ny = -d1[0] - d2[0], l = Math.hypot(nx, ny) || 1;
      push(pts[i][0], pts[i][1], nx / l, ny / l, 0, 0);
    }
    return measure(out, closed);
  }

  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    if (!closed && (i === 0 || i === n - 1)) {
      const d = i === 0 ? dir(cur, pts[1]) : dir(pts[n - 2], cur);
      push(cur[0], cur[1], d[1], -d[0], 0, 0);
      continue;
    }
    const d1 = dir(pts[(i + n - 1) % n], cur), d2 = dir(cur, pts[(i + 1) % n]);
    const turn = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]);
    const n1 = [d1[1], -d1[0]], n2 = [d2[1], -d2[0]];
    if (Math.abs(turn) < 0.03) {
      const mx = n1[0] + n2[0], my = n1[1] + n2[1], l = Math.hypot(mx, my);
      push(cur[0], cur[1], mx / l, my / l, 0, 0);
      continue;
    }
    const half = Math.tan(Math.abs(turn) / 2);
    const t = Math.min((cur[2] ?? round) * half, 0.45 * Math.min(d1[2], d2[2]));
    const r = t / half, convex = turn > 0;
    const p1 = [cur[0] - d1[0] * t, cur[1] - d1[1] * t];
    const s = convex ? 1 : -1;
    const cx = p1[0] - n1[0] * r * s, cy = p1[1] - n1[1] * r * s;
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    const mx = (n1[0] + n2[0]) / Math.max(k, 0.15), my = (n1[1] + n2[1]) / Math.max(k, 0.15);
    // A large sweep is a curved face, not an edge, so it should not wear like one.
    const wear = convex ? Math.min(1, 0.003 / Math.max(r, 1e-5)) : 0;
    const cav = convex ? 0 : Math.min(1, 0.003 / Math.max(r, 1e-5));
    const steps = coarse ? (r > 0.02 ? 2 : 1) : Math.max(1, Math.ceil((Math.abs(turn) / (Math.PI / 2)) * (r > 0.008 ? segs * 1.5 : r < 0.003 ? 1 : segs) - 0.05));
    const a1 = Math.atan2(n1[1], n1[0]);
    // Fade points on the straight run before and after the corner.
    if (fade && d1[2] - t > 5 * fade) push(p1[0] - d1[0] * fade, p1[1] - d1[1] * fade, n1[0], n1[1], 0, 0);
    for (let j = 0; j <= steps; j++) {
      const a = a1 + (turn * j) / steps, nx = Math.cos(a), ny = Math.sin(a);
      push(cx + nx * r * s, cy + ny * r * s, nx, ny, wear, cav, (d) => {
        if (!convex) return [cx - nx * (r + d), cy - ny * (r + d)];
        return r > d ? [cx + nx * (r - d), cy + ny * (r - d)] : [cur[0] - mx * d, cur[1] - my * d];
      });
    }
    if (fade && d2[2] - t > 5 * fade) push(cur[0] + d2[0] * (t + fade), cur[1] + d2[1] * (t + fade), n2[0], n2[1], 0, 0);
  }
  return measure(out, closed);
}

function measure(out, closed) {
  let len = 0;
  out.forEach((p, i) => { if (i) len += Math.hypot(p.x - out[i - 1].x, p.y - out[i - 1].y); p.len = len; });
  out.total = closed ? len + Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) : len;
  return out;
}

/* ------------------------------------------------------------------ solids */

/**
 * Bevelled extrusion. profile and holes are [[a, b, cornerRadius?], ...] in the plane named by `plane`.
 * mark: { cell, a, b, w, h, side } prints an atlas cell on a cap, centred at (a, b) in profile coordinates.
 * seat: true drops the hidden back face of parts that sit on another surface. One bevel ring is enough for most
 * edges, because its normals already turn smoothly from face to face; ask for more on the broad round-overs.
 */
export function plate(profile, depth, o = {}) {
  const { plane = 'side', mark, seat = false } = o;
  profile = plain(profile, true);
  const holes = (o.holes || []).filter((q) => !coarse || extent(q) > 0.03).map((q) => plain(q, true));
  const xs = profile.map((p) => p[0]), ys = profile.map((p) => p[1]);
  const lo = coarse || (o.lo ?? Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 0.052);
  const bevelSegs = lo ? 1 : o.bevelSegs ?? 1, segs = lo ? 1 : o.segs ?? 2, fade = lo ? 0 : FADE;
  let b = Math.min(o.bevel ?? 0.0014, depth * 0.45);
  const round = o.round ?? Math.max(b, 0.0012);
  const buf = new Buf(), h = depth / 2;
  const loops = [contour(profile, { round, segs, fade }), ...holes.map((q) => contour(q, { round: Math.min(round, 0.002), segs, hole: true, fade }))];
  b = coarse ? 0 : safeInset(loops, 0, b);
  const rim = lo ? 0 : safeInset(loops, b, o.rim ?? FADE);
  // A broad round-over is a curved face, not an edge, so only its tightest part may chip.
  const chip = Math.min(1, 0.0032 / Math.max(b, 1e-5));
  const caps = [[], []];
  // Cross-section of the wall, back to front: [inset, z, wallNormal, depthNormal, wear]
  const rows = [];
  if (coarse) rows.push([0, -h, 1, 0, 0]);
  else for (let k = 0; k <= bevelSegs; k++) {
    const a = (k / bevelSegs) * Math.PI / 2;
    rows.push([b * (1 - Math.sin(a)), -h + b * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a), chip]);
  }
  const front = rows.map((r) => [r[0], -r[1], r[2], -r[3], r[4]]).reverse();
  if (seat) rows.splice(0, rows.length, [0, -h, 1, 0, 0.3]);
  if (!lo && depth - 2 * b > 5 * FADE) rows.push(...(seat ? [] : [[0, -h + b + FADE, 1, 0, 0]]), [0, h - b - FADE, 1, 0, 0]);
  rows.push(...front);

  for (const loop of loops) {
    const n = loop.length, base = buf.count;
    for (const [inset, z, wn, dn, wear] of rows) {
      for (let i = 0; i <= n; i++) {
        const q = loop[i % n], [x, y] = q.at(inset);
        buf.v(x, y, z, q.nx * wn, q.ny * wn, dn, i === n ? loop.total : q.len, z, Math.max(wear, q.wear), q.cav);
      }
    }
    for (let r = 0; r < rows.length - 1; r++) {
      for (let i = 0; i < n; i++) {
        const a = base + r * (n + 1) + i;
        buf.quad(a, a + 1, a + n + 2, a + n + 1);
      }
    }
    // Rim of each cap: a worn outer ring and a clean inner one, which the fill below starts from.
    [-1, 1].forEach((s, side) => {
      if (seat && side === 0) return;
      const ring = buf.count;
      if (!rim) {
        for (let i = 0; i < n; i++) { const [x, y] = loop[i].at(b); buf.v(x, y, s * h, 0, 0, s, x, y, coarse ? 0 : 0.3); }
        caps[side].push(ring);
        return;
      }
      for (const [inset, wear] of [[b, chip], [b + rim, 0]]) {
        for (let i = 0; i < n; i++) { const [x, y] = loop[i].at(inset); buf.v(x, y, s * h, 0, 0, s, x, y, wear); }
      }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; buf.quad(ring + i, ring + j, ring + n + j, ring + n + i); }
      caps[side].push(ring + n);
    });
  }

  caps.forEach((starts, side) => {
    if (!starts.length) return;
    const rings = starts.map((s, l) => {
      const ids = [], pts = [];
      for (let i = 0; i < loops[l].length; i++) {
        const x = buf.p[(s + i) * 3], y = buf.p[(s + i) * 3 + 1], last = pts[pts.length - 1];
        // Corners collapse to one point once inset, and repeated points upset the triangulator.
        if (last && Math.hypot(last.x - x, last.y - y) < 1e-6) continue;
        ids.push(s + i); pts.push(new THREE.Vector2(x, y));
      }
      while (pts.length > 3 && pts[0].distanceTo(pts[pts.length - 1]) < 1e-6) { pts.pop(); ids.pop(); }
      return { ids, pts };
    });
    const flat = rings.flatMap((r) => r.ids);
    for (const f of THREE.ShapeUtils.triangulateShape(rings[0].pts, rings.slice(1).map((r) => r.pts))) buf.i.push(flat[f[0]], flat[f[1]], flat[f[2]]);
    if (!mark || (mark.side !== undefined && mark.side !== side)) return;
    starts.forEach((s, l) => {
      const n = loops[l].length;
      for (let i = rim ? s - n : s; i < s + n; i++) {
        const u = (buf.p[i * 3] - mark.a) / mark.w, v = (buf.p[i * 3 + 1] - mark.b) / mark.h;
        // Seen from behind, the profile's horizontal axis is mirrored, so flip it to keep text readable.
        buf.mk[i * 4] = (side ? u : -u) * (mark.flip ? -1 : 1) + 0.5;
        buf.mk[i * 4 + 1] = v + 0.5;
        buf.mk[i * 4 + 2] = mark.cell + 1;
      }
    });
  });
  return finish(buf.geometry(), BASIS[plane]);
}

/**
 * Largest extra inset, up to want, at which no two walls meet. Both sides of a thin wall move inwards, so an opposite
 * wall needs twice the room; without that the rings cross and the triangulator fills the opening.
 */
function safeInset(loops, from, want) {
  const clear = (d) => {
    for (const loop of loops) for (const p of loop) {
      const [x, y] = p.at(d);
      for (const other of loops) for (let i = 0; i < other.length; i++) {
        const a = other[i], c = other[(i + 1) % other.length], ex = c.x - a.x, ey = c.y - a.y;
        const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1)));
        const opposite = other !== loop || p.nx * ey - p.ny * ex < -0.3 * Math.hypot(ex, ey);
        if (Math.hypot(x - a.x - ex * t, y - a.y - ey * t) < d * (opposite ? 1.12 : 0.8)) return false;
      }
    }
    return true;
  };
  let k = want;
  for (let i = 0; i < 7; i++, k *= 0.62) if (clear(from + k)) return k;
  return from ? 0 : k;
}

/**
 * Turned part around the Z axis. profile is [[z, radius, cornerRadius?], ...]; walk the outside from back to front,
 * then the face, then back down the bore for a hollow part. fade: false leaves out the strips that keep edge wear narrow,
 * which small stacked parts do not need.
 */
export function turn(profile, o = {}) {
  profile = plain(profile, false);
  const { round = 0.0012, arc = TAU } = o, rMax = Math.max(...profile.map((p) => p[1]));
  // Facets are judged by their size on screen, so thin parts need fewer. `fine` is for parts held up to the lens.
  const segs = coarse ? Math.min(o.segs ?? 28, Math.round(6 + rMax * 260)) : o.fine ? o.segs : Math.min(o.segs ?? 28, Math.round(12 + rMax * 780));
  const c = contour(profile, { round, segs: o.fine ? 5 : 2, closed: false, fade: coarse || o.fade === false || segs <= 16 ? 0 : FADE });
  const buf = new Buf();
  // contour() normals are right-handed to travel; outside faces of a back-to-front walk need the left-hand one.
  c.forEach((p) => { p.nx = -p.nx; p.ny = -p.ny; const w = p.wear; p.wear = p.cav; p.cav = w; });
  for (const p of c) {
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * arc, s = Math.sin(a), k = Math.cos(a);
      buf.v(k * p.y, s * p.y, p.x, k * p.ny, s * p.ny, p.nx, a * rMax, p.len, p.wear, p.cav);
    }
  }
  for (let i = 0; i < c.length - 1; i++) {
    for (let j = 0; j < segs; j++) { const a = i * (segs + 1) + j; buf.quad(a, a + 1, a + segs + 2, a + segs + 1); }
  }
  return finish(buf.geometry());
}

/** Plain cylinder around Z, which stands in for a spring or a knurl when coarse. */
const rod = (r, len) => turn([[-len / 2, 0], [-len / 2, r], [len / 2, r], [len / 2, 0]], { round: 0 });

/** Diamond-knurled sleeve around Z, cut as real geometry. */
export function knurl(r, len, { n = 36, rows = 14, depth = 0.0008 } = {}) {
  if (coarse) return rod(r, len);
  const buf = new Buf(), nu = n * 2, nv = rows * 2;
  const rad = (i, j) => r + (((i + j) & 1) ? -depth : depth * 0.6) * (j === 0 || j === nv ? 0 : 1);
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const a = (i / nu) * TAU, q = rad(i % nu, j), z = (j / nv - 0.5) * len;
      buf.v(Math.cos(a) * q, Math.sin(a) * q, z, Math.cos(a), Math.sin(a), 0, a * r, z, ((i + j) & 1) ? 0 : 0.75, ((i + j) & 1) ? 0.8 : 0);
    }
  }
  // Split each cell along its valley, or the diamonds turn into a one-way thread.
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1;
    if ((i + j) & 1) buf.quad(a, b, c, d); else buf.quad(b, c, d, a);
  }
  const g = buf.geometry();
  // Facet it: each little pyramid needs its own flat sides to catch light.
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  f.setIndex([...Array(f.attributes.position.count).keys()]);
  return finish(f);
}

/**
 * Tube along a smooth path. radius may be a function of (t, distance), which makes ribbed hose, weld beads and boots.
 */
export function tube(points, radius, o = {}) {
  const pts = points.map((p) => new THREE.Vector3(...p));
  const curve = o.linear ? new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.02) : new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  curve.arcLengthDivisions = Math.max(200, (o.rows ?? 0) * 3);
  const len = curve.getLength(), full = o.rows ?? Math.max(8, Math.round(len / 0.006));
  const rows = coarse ? Math.min(full, 12) : full, n = coarse ? 5 : o.segs ?? 12;
  const frames = curve.computeFrenetFrames(rows, false), buf = new Buf(), p = new THREE.Vector3(), d = new THREE.Vector3();
  let R = typeof radius === 'function' ? radius : () => radius, mean = 0;
  for (let i = 0; i <= full; i++) mean += R(i / full, (i / full) * len) / (full + 1);
  // A few rows cannot follow ribs, and would only catch some of them.
  if (coarse) { const r = mean; R = () => r; }
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, e = 0.5 / rows, r = R(t, t * len);
    const slope = (R(Math.min(1, t + e), Math.min(1, t + e) * len) - R(Math.max(0, t - e), Math.max(0, t - e) * len)) / (len * 2 * e);
    curve.getPointAt(t, p);
    for (let j = 0; j <= n; j++) {
      const a = (j / n) * TAU;
      d.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      const T = frames.tangents[i], k = 1 / Math.hypot(1, slope);
      buf.v(p.x + d.x * r, p.y + d.y * r, p.z + d.z * r, (d.x - T.x * slope) * k, (d.y - T.y * slope) * k, (d.z - T.z * slope) * k,
        a * mean, t * len, THREE.MathUtils.clamp((r / mean - 1) * 6, 0, 0.6), THREE.MathUtils.clamp((1 - r / mean) * 9, 0, 1));
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j; buf.quad(a, a + 1, a + n + 2, a + n + 1); }
  return finish(buf.geometry());
}

export const ribbed = (r, pitch = 0.0055, depth = 0.12) => (t, s) => r * (1 + depth * (Math.abs(((s / pitch) % 1) * 2 - 1) - 0.5));
/** Uneven overlapping puddles, as a hand-run weld leaves. */
export const bead = (r) => (t, s) => r * (0.86 + 0.24 * Math.abs(Math.sin(s * 620)) + 0.08 * Math.sin(s * 173));

export function spring(r, wire, len, turns, segs = 10) {
  if (coarse) return rod(r, len);
  const pts = [];
  const n = turns * segs;
  for (let i = 0; i <= n; i++) { const a = (i / segs) * TAU; pts.push([Math.cos(a) * r, Math.sin(a) * r, (i / n - 0.5) * len]); }
  return tube(pts, wire, { rows: n, segs: 5 });
}

/** Deforms a finished solid. Normals go through the numeric Jacobian, so bevels stay crisp. */
export function warp(g, fn) {
  const P = g.attributes.position, N = g.attributes.normal, e = 1e-4;
  const p = new THREE.Vector3(), a = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  const n = new THREE.Vector3(), c = new THREE.Vector3();
  const f = (v, dx, dy, dz) => { v.set(p.x + dx, p.y + dy, p.z + dz); fn(v); return v; };
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i);
    f(a, 0, 0, 0); f(x, e, 0, 0).sub(a); f(y, 0, e, 0).sub(a); f(z, 0, 0, e).sub(a);
    // The cofactor matrix is the inverse transpose up to scale.
    const nx = n.x, ny = n.y, nz = n.z;
    n.set(0, 0, 0).addScaledVector(c.crossVectors(y, z), nx).addScaledVector(c.crossVectors(z, x), ny).addScaledVector(c.crossVectors(x, y), nz).normalize();
    P.setXYZ(i, a.x, a.y, a.z); N.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

/** Applies a transform, then makes every triangle agree with its normals (mirrors and walks can flip them). */
function finish(g, m) {
  if (m) g.applyMatrix4(m);
  const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index.array;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const d = (uy * vz - uz * vy) * (N[a] + N[b] + N[c]) + (uz * vx - ux * vz) * (N[a + 1] + N[b + 1] + N[c + 1])
      + (ux * vy - uy * vx) * (N[a + 2] + N[b + 2] + N[c + 2]);
    if (d < 0) { const s = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = s; }
  }
  return g;
}

/* ------------------------------------------------------------------ fasteners (axis +Z, seated at z = 0) */

const cache = new Map();
const once = (name, make) => { const key = name + coarse; if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

export const rivet = (r) => once(`rv${r}`, () => turn([[0, r], [r * 0.34, r * 0.86, r * 0.5], [r * 0.62, r * 0.4], [r * 0.64, 0]], { segs: 8, round: 0 }));
/** Sides of a round fastener: large ones sit where the camera gets close, small ones never cover many pixels. */
const sides = (r) => (r > 0.0041 ? 24 : 12);
export const washer = (r, n = 12) => turn([[0, r], [r * 0.16, r], [r * 0.16, 0]], { segs: n, round: 0, fine: true });
export const hexBolt = (r) => once(`hx${r}`, () => join([
  washer(r * 1.42, sides(r)),
  plate(ngon(0, 0, r * 1.08, 6, 0.3), r * 0.8, { plane: 'front', bevel: r * 0.13, seat: true }).translate(0, 0, r * 0.56),
]));
export const socketBolt = (r) => once(`sk${r}`, () => join([
  plate(circle(0, 0, r, sides(r)), r * 0.8, { plane: 'front', holes: [ngon(0, 0, r * 0.52, 6)], bevel: r * 0.14, seat: true }).translate(0, 0, r * 0.4),
  turn([[r * 0.15, r * 0.56], [r * 0.16, 0]], { segs: 6, round: 0, fine: true }),
]));
export const slotScrew = (r) => once(`sl${r}`, () => join([
  plate(circle(0, 0, r, sides(r)), r * 0.5, { plane: 'front', holes: [rect(-r * 0.78, -r * 0.13, r * 0.78, r * 0.13, 0.0001)], bevel: r * 0.1, seat: true }).translate(0, 0, r * 0.25),
  turn([[r * 0.12, r * 0.85], [r * 0.13, 0]], { segs: 6, round: 0, fine: true }),
]));
/** Hydraulic union: hex nut between two collars. */
export const fitting = (r) => once(`ft${r}`, () => join([
  turn([[0, 0], [0, r * 1.15], [r * 0.5, r * 1.15], [r * 0.5, r]], { segs: 14, round: r * 0.1 }),
  plate(ngon(0, 0, r * 1.5, 6), r * 1.1, { plane: 'front', bevel: r * 0.16, lo: true }).translate(0, 0, r * 1.05),
  turn([[r * 1.6, r * 1.2], [r * 2.5, r * 1.2], [r * 2.7, r * 0.9], [r * 2.7, 0]], { segs: 14, round: r * 0.12 }),
]));

/** Concatenates indexed geometries that share this kit's attributes. */
export function join(list) {
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['aFx', 4], ['aMark', 4]]) {
    const total = list.reduce((s, g) => s + g.attributes[name].array.length, 0), a = new Float32Array(total);
    let o = 0;
    for (const g of list) { a.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  const idx = new Uint32Array(list.reduce((s, g) => s + g.index.count, 0));
  let o = 0, base = 0;
  for (const g of list) { const I = g.index.array; for (let i = 0; i < I.length; i++) idx[o++] = I[i] + base; base += g.attributes.position.count; }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/* ------------------------------------------------------------------ assembly */

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

/** Give a machined part from Blender the same wear and stamp channels as a yard casting. */
export function tooling(factory) {
  const g = factory(), n = g.attributes.position.count;
  g.setAttribute('aFx', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  g.setAttribute('aMark', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  return g;
}

/**
 * Collects parts by material and bone, then bakes one skinned geometry with one group per material.
 * Rigid skinning is what lets louvres, wedge, trigger and needle move without costing extra draw calls.
 */
export class Kit {
  constructor({ lod = 0 } = {}) {
    this.lod = lod;
    coarse = lod === 2;
    this.buckets = new Map();
    this.bones = [{ name: 'body', pos: [0, 0, 0], parent: -1 }];
    this.nodes = {};
    this.seed = 1;
    this.contacts = [];
  }

  /** Marks a place that hands, holsters or cover keep rubbing. Call before adding parts: edges chip there and nowhere else. */
  contact(pos, radius, amount = 1) { this.contacts.push([...pos, radius, amount]); }

  rub(x, y, z) {
    let w = 0.2;
    for (const [cx, cy, cz, r, k] of this.contacts) w += k * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / (r * r));
    return Math.min(1.1, w);
  }

  bone(name, pos, parent = 'body') {
    this.bones.push({ name, pos, parent: this.bones.findIndex((b) => b.name === parent) });
    return name;
  }

  /** o: up (its +Y, with +Z always along the barrel), and data copied to the node's userData, such as { radius, kind }. */
  node(name, pos, o = {}) { this.nodes[name] = { pos, ...o }; }

  /**
   * o: at, rot (XYZ radians), dir (points +Z that way), scale, mirror (x), bone, glow, lamp, tone, wear, micro, look.
   * glow is 0..1 or a function of the final position, and says how near the heart of the heat a point is. lamp is always lit.
   * wear overrides the contact map. look picks a special surface from LOOK in finish.js.
   */
  add(geo, mat, o = {}) {
    if (o.micro && this.lod) return this;
    if (o.dir) _q.setFromUnitVectors(Z, _v.set(...o.dir).normalize());
    else _q.setFromEuler(_e.set(...(o.rot || [0, 0, 0])));
    if (o.spin) _q.multiply(new THREE.Quaternion().setFromAxisAngle(Z, o.spin));
    const s = o.scale ?? 1;
    _m.compose(_v.set(...(o.at || [0, 0, 0])), _q, Array.isArray(s) ? _s.set(...s) : _s.setScalar(s));
    this.push(geo.clone(), _m, mat, o);
    if (o.both) this.push(geo.clone(), new THREE.Matrix4().makeScale(-1, 1, 1).multiply(_m), mat, { ...o, bone: o.boneR || o.bone });
    return this;
  }

  push(g, m, mat, o) {
    g.applyMatrix4(m);
    if (coarse) { g.computeBoundingBox(); if (g.boundingBox.getSize(_v).length() < SMALL * 2) return; }
    // applyMatrix4 keeps normals correct under a mirror but leaves the winding inside out.
    if (m.determinant() < 0) { const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } }
    if (m.determinant() < 0) { const M = g.attributes.aMark; for (let i = 0; i < M.count; i++) if (M.getZ(i) > 0) M.setX(i, 1 - M.getX(i)); }
    this.seed = (this.seed * 16807) % 2147483647;
    const tone = o.tone ?? this.seed / 2147483647, P = g.attributes.position, F = g.attributes.aFx, M = g.attributes.aMark;
    const val = (f, i) => (typeof f === 'function' ? f(P.getX(i), P.getY(i), P.getZ(i)) : f);
    for (let i = 0; i < P.count; i++) {
      F.setX(i, F.getX(i) * (o.wear ?? this.rub(P.getX(i), P.getY(i), P.getZ(i))));
      if (o.glow) F.setZ(i, val(o.glow, i));
      if (o.lamp) F.setW(i, val(o.lamp, i));
      if (o.look && !M.getZ(i)) M.setZ(i, o.look);
      M.setW(i, tone);
    }
    // Offsetting the texture per part stops neighbouring pieces from sharing one continuous pattern.
    const U = g.attributes.uv;
    for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) + tone * 3.7, U.getY(i) + tone * 1.9);
    // BufferGeometry.clone shares userData. A later use of a cached screw
    // on the grip must not reassign the pivot screw to the stationary body.
    g.userData = { ...g.userData };
    g.userData.bone = this.bones.findIndex((b) => b.name === (o.bone || 'body'));
    g.userData.squeezed = !!o.squeezed;
    g.userData.deep = !!o.deep;
    if (g.userData.bone < 0) throw new Error(`unknown bone ${o.bone}`);
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(g);
  }

  /** Brass bar the left hand hauls back to vent: `at` is the middle of the bar, `up` points out of the gun, `reach` down to its rail. */
  ventBar(at, up, reach) {
    this.bone('ventBar', at);
    const [ux, uy] = up, l = Math.hypot(ux, uy), foot = (z) => [at[0] - (ux / l) * reach, at[1] - (uy / l) * reach, at[2] + z], roll = Math.atan2(-ux, uy);
    const ends = [[-0.05, 0], [-0.05, 0.0058], [-0.044, 0.0072], [0.044, 0.0072], [0.05, 0.0058], [0.05, 0]];
    this.add(turn(ends, { segs: 24, fine: true, round: 0.0008 }), 'brass', { at, bone: 'ventBar', tone: 0.8, wear: 0.9 });
    for (const z of [-0.034, 0.034]) {
      const arm = plate([[-0.006, -reach, 0.002], [0.006, -reach, 0.002], [0.0098, 0, 0.004], [0.006, 0.0092, 0.004], [-0.006, 0.0092, 0.004], [-0.0098, 0, 0.004]], 0.008, { plane: 'front', bevel: 0.0014 });
      this.add(arm, 'blackIron', { at: [at[0], at[1], at[2] + z], rot: [0, 0, roll], bone: 'ventBar', tone: 0.6 });
      // Dovetail rail that the foot of each arm slides along.
      this.add(plate(rect(-0.0075, -0.0035, 0.0075, 0.0035, 0.001), 0.074, { plane: 'front', bevel: 0.0014 }), 'blackIron', { at: foot(z - 0.022), rot: [0, 0, roll], tone: 0.3 });
    }
    this.node('ventGrip', at, { up, data: { radius: 0.0072, kind: 'bar' } });
  }

  /** Bolt-type fastener: seated at `at`, pointing along `dir`. */
  fasten(geo, mat, list, dir, o = {}) {
    list.forEach((at, i) => this.add(geo, mat, { at, dir, spin: i * 1.7, micro: true, ...o }));
    return this;
  }

  bake() {
    const mats = [...this.buckets.keys()], all = [], groups = [];
    let start = 0;
    mats.forEach((mat, mi) => {
      const list = this.buckets.get(mat), count = list.reduce((s, g) => s + g.index.count, 0);
      groups.push([start, count, mi]); start += count;
      all.push(...list);
    });
    const g = join(all), n = g.attributes.position.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), moves = new Uint16Array(n * 4);
    let o = 0;
    for (const part of all) {
      // A deep bore is only visible through a narrow cone. Keep its full
      // interior even if none of the bake views happen to line up with it.
      const { bone, squeezed, deep } = part.userData, keep = deep ? 1 : squeezed ? 0 : bone;
      for (let i = 0; i < part.attributes.position.count; i++, o++) {
        si[o * 4] = bone; sw[o * 4] = 1; moves[o * 4] = keep;
      }
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    groups.forEach((q) => g.addGroup(...q));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const density = coarse ? null : voxelDensity(g);
    cullHidden(g, moves);
    coarse = false;
    return { geometry: g, mats, bones: this.bones, nodes: this.nodes, density, tris: g.index.count / 3 };
  }
}

/**
 * Drops triangles that no outside view can reach: buried ends, the insides of stacked plates, backs of seated parts.
 * Views the still parts from all round into small depth buffers. Moving parts never hide anything and are always kept,
 * so opening a louvre cannot reveal a hole. Parts marked `squeezed` only ever close up on what is next to them, so they count as still.
 */
function cullHidden(g, moves) {
  const P = g.attributes.position.array, I = g.index.array, tris = I.length / 3, verts = P.length / 3;
  const seen = stored(findSeen, [P, moves, I], Math.ceil(tris / 8));

  // Rebuild the index and drop the vertices nothing uses any more.
  const map = new Int32Array(verts).fill(-1), order = [], out = [], groups = g.groups.map((q) => ({ ...q }));
  g.clearGroups();
  for (const q of groups) {
    const start = out.length;
    for (let t = q.start / 3; t < (q.start + q.count) / 3; t++) {
      if (!(seen[t >> 3] >> (t & 7) & 1)) continue;
      for (let c = 0; c < 3; c++) { const v = I[t * 3 + c]; if (map[v] < 0) { map[v] = order.length; order.push(v); } out.push(map[v]); }
    }
    g.addGroup(start, out.length - start, q.materialIndex);
  }
  for (const [name, attr] of Object.entries(g.attributes)) {
    const n = attr.itemSize, src = attr.array, dst = new src.constructor(order.length * n);
    order.forEach((v, i) => { for (let c = 0; c < n; c++) dst[i * n + c] = src[v * n + c]; });
    g.setAttribute(name, new THREE.BufferAttribute(dst, n));
  }
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(out), 1));
}

/** One bit per triangle: set when an outside view reaches it, or when it moves. Slow, so baked.js keeps the results; use nothing but the arguments. */
function findSeen(P, B, I) {
  const tris = I.length / 3, verts = P.length / 3;
  const VIEWS = 56, CELL = 0.002, BIAS = 0.003;
  const keep = new Uint8Array(tris), sx = new Float32Array(verts), sy = new Float32Array(verts), sz = new Float32Array(verts);
  for (let t = 0; t < tris; t++) if (B[I[t * 3] * 4]) keep[t] = 1;
  const f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(), up = new THREE.Vector3(0.13, 1, 0.07).normalize();
  let depth = new Float32Array(0);
  for (let k = 0; k < VIEWS; k++) {
    const y = 1 - (2 * k + 1) / VIEWS, a = k * 2.399963, q = Math.sqrt(1 - y * y);
    f.set(Math.cos(a) * q, y, Math.sin(a) * q); r.crossVectors(up, f).normalize(); u.crossVectors(f, r);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < verts; i++) {
      const x = P[i * 3], Y = P[i * 3 + 1], z = P[i * 3 + 2];
      sx[i] = (x * r.x + Y * r.y + z * r.z) / CELL; sy[i] = (x * u.x + Y * u.y + z * u.z) / CELL; sz[i] = x * f.x + Y * f.y + z * f.z;
      x0 = Math.min(x0, sx[i]); x1 = Math.max(x1, sx[i]); y0 = Math.min(y0, sy[i]); y1 = Math.max(y1, sy[i]);
    }
    x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1;
    const w = Math.ceil(x1) - x0 + 2, h = Math.ceil(y1) - y0 + 2;
    if (depth.length < w * h) depth = new Float32Array(w * h);
    depth.fill(-Infinity);
    // Pass 0 writes the depth of the still parts, pass 1 asks which triangles can be seen.
    for (let pass = 0; pass < 2; pass++) for (let t = 0; t < tris; t++) {
      const i = I[t * 3], j = I[t * 3 + 1], l = I[t * 3 + 2];
      if (pass ? keep[t] : B[i * 4]) continue;
      const ax = sx[i] - x0, ay = sy[i] - y0, bx = sx[j] - x0, by = sy[j] - y0, cx = sx[l] - x0, cy = sy[l] - y0;
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (area <= 0) continue;
      const X1 = Math.floor(Math.max(ax, bx, cx) - 0.5), Y1 = Math.floor(Math.max(ay, by, cy) - 0.5);
      for (let Y = Math.ceil(Math.min(ay, by, cy) - 0.5); Y <= Y1 && !(pass && keep[t]); Y++) for (let X = Math.ceil(Math.min(ax, bx, cx) - 0.5); X <= X1; X++) {
        const px = X + 0.5, py = Y + 0.5;
        const e1 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area, e2 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area, e3 = 1 - e1 - e2;
        if (e1 < 0 || e2 < 0 || e3 < 0) continue;
        const z = sz[i] * e1 + sz[j] * e2 + sz[l] * e3, c = Y * w + X;
        if (!pass) { if (z > depth[c]) depth[c] = z; } else if (z >= depth[c] - BIAS) { keep[t] = 1; break; }
      }
      // Slivers can miss every pixel centre, so test their middle as well.
      if (pass && !keep[t] && (sz[i] + sz[j] + sz[l]) / 3 >= depth[Math.floor((ay + by + cy) / 3) * w + Math.floor((ax + bx + cx) / 3)] - BIAS) keep[t] = 1;
    }
  }
  const bits = new Uint8Array(Math.ceil(tris / 8));
  for (let t = 0; t < tris; t++) if (keep[t]) bits[t >> 3] |= 1 << (t & 7);
  return bits;
}

/**
 * Blurred surface density of the whole weapon as a small 3D texture. The finish shader reads it just above each
 * surface to get per-pixel contact shadow and grime where parts meet, however coarse the mesh is there. The second
 * channel is the heat glow of nearby parts spread a few centimetres, so hot metal lights whatever sits beside it.
 */
function voxelDensity(g) {
  const cell = 0.004, box = g.boundingBox.clone().expandByScalar(0.02), size = box.getSize(new THREE.Vector3());
  const nx = Math.ceil(size.x / cell), ny = Math.ceil(size.y / cell), nz = Math.ceil(size.z / cell), count = nx * ny * nz;
  const grid = new Float64Array([...box.min, cell, nx, ny, nz]), { position, aFx } = g.attributes;
  const planes = stored(fillVoxels, [position.array, g.index.array, aFx.array, grid], count * 2);
  const data = new Uint8Array(count * 2);
  for (let i = 0; i < count; i++) { data[i * 2] = planes[i]; data[i * 2 + 1] = planes[count + i]; }
  const tex = new THREE.Data3DTexture(data, nx, ny, nz);
  tex.format = THREE.RGFormat;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return { tex, min: box.min, size: new THREE.Vector3(nx, ny, nz).multiplyScalar(cell) };
}

/** The density of every cell, then the heat of every cell. Slow, so baked.js keeps the results; use nothing but the arguments. */
function fillVoxels(P, I, F, [minX, minY, minZ, cell, nx, ny, nz]) {
  let a = new Float32Array(nx * ny * nz), b = new Float32Array(a.length), hot = new Float32Array(a.length);
  for (let t = 0; t < I.length; t += 3) {
    const i = I[t] * 3, j = I[t + 1] * 3, k = I[t + 2] * 3;
    const l1 = Math.hypot(P[j] - P[i], P[j + 1] - P[i + 1], P[j + 2] - P[i + 2]), l2 = Math.hypot(P[k] - P[i], P[k + 1] - P[i + 1], P[k + 2] - P[i + 2]);
    const s = Math.max(1, Math.ceil(Math.max(l1, l2) / (cell * 0.7)));
    for (let u = 0; u <= s; u++) for (let v = 0; v <= s - u; v++) {
      const p = u / s, q = v / s, r = 1 - p - q;
      const x = Math.floor((P[i] * r + P[j] * p + P[k] * q - minX) / cell);
      const y = Math.floor((P[i + 1] * r + P[j + 1] * p + P[k + 1] * q - minY) / cell);
      const z = Math.floor((P[i + 2] * r + P[j + 2] * p + P[k + 2] * q - minZ) / cell);
      const c = x + nx * (y + ny * z);
      a[c] = 1;
      hot[c] = Math.max(hot[c], F[I[t] * 4 + 2] * r + F[I[t + 1] * 4 + 2] * p + F[I[t + 2] * 4 + 2] * q);
    }
  }
  const strides = [[1, nx], [nx, ny], [nx * ny, nz]];
  for (let pass = 0; pass < 2; pass++) for (const [st, n] of strides) {
    for (let i = 0; i < a.length; i++) {
      const c = Math.floor(i / st) % n;
      b[i] = (a[i] * 2 + (c > 0 ? a[i - st] : 0) + (c < n - 1 ? a[i + st] : 0) + (c > 1 ? a[i - 2 * st] : 0) + (c < n - 2 ? a[i + 2 * st] : 0)) / 6;
    }
    [a, b] = [b, a];
  }
  // Running box sums keep the wide spread cheap.
  const R = 5;
  for (let pass = 0; pass < 2; pass++) for (const [st, n] of strides) {
    for (let i = 0; i < hot.length; i++) {
      if (Math.floor(i / st) % n) continue;
      let sum = 0;
      for (let c = 0; c < Math.min(R, n); c++) sum += hot[i + c * st];
      for (let c = 0; c < n; c++) {
        if (c + R < n) sum += hot[i + (c + R) * st];
        if (c > R) sum -= hot[i + (c - R - 1) * st];
        b[i + c * st] = sum / (2 * R + 1);
      }
    }
    [hot, b] = [b, hot];
  }
  const n = a.length, out = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { out[i] = Math.min(255, a[i] * 255); out[n + i] = Math.min(255, hot[i] * 900); }
  return out;
}
