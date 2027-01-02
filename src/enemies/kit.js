/**
 * Sculpting kit for the Kilnborn: broken slabs of fired armour, turned metal, cast struts and cables.
 * Every primitive is written in the local space of the bone it belongs to, so a bone's world matrix is all the
 * vertex shader needs. Vertex data:
 *   aPaint  x edge wear (on slag: how far its rim has cooled), y ambient occlusion, z per-part seed in 0..1 plus the piece's ware (0 clean glaze, 1 smoked, +2 on furnace walls, 4 fractured lip, 6 open bath, 8 Lantern rail), w inside face (1), or up to 0.5 how hard escaping heat has scorched it
 *   aBone   bone index
 *   aMark   coordinates inside a maker's mark (0..1), or -9 where there is none
 */
import * as THREE from 'three';

export const MATS = ['white', 'celadon', 'armature', 'iron', 'brass', 'molten'];

const TAU = Math.PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Straight-segmented jagged line in -1..1: how fired clay breaks. */
const jag1 = (x, seed) => {
  const i = Math.floor(x), f = x - i;
  return mix(hash(i + seed * 91.7), hash(i + 1 + seed * 91.7), f) * 2 - 1;
};
/** The same line with its corners melted away. */
const melt1 = (x, seed) => {
  const i = Math.floor(x), f = x - i;
  return mix(hash(i + seed * 91.7), hash(i + 1 + seed * 91.7), f * f * (3 - 2 * f)) * 2 - 1;
};
export const fracture = (x, seed) => jag1(x, seed) * 0.62 + jag1(x * 2.7 + 5, seed + 1) * 0.27 + jag1(x * 7.1, seed + 2) * 0.11;

/** A function of one number that remembers its answers. On a grid the same few numbers are asked again and again. */
const remember = (f) => { const seen = new Map(); return (x) => { let y = seen.get(x); if (y === undefined) seen.set(x, (y = f(x))); return y; }; };

/** Smooth curve through points of any dimension; returns f(t) for t in 0..1. */
export function curve(pts) {
  const n = pts.length - 1, dim = pts[0].length;
  return (t, out = []) => {
    const x = clamp(t) * n, i = Math.min(Math.floor(x), n - 1), f = x - i;
    const a = pts[Math.max(i - 1, 0)], b = pts[i], c = pts[i + 1], d = pts[Math.min(i + 2, n)];
    for (let k = 0; k < dim; k++) {
      const m0 = (c[k] - a[k]) / 2, m1 = (d[k] - b[k]) / 2, f2 = f * f, f3 = f2 * f;
      out[k] = (2 * f3 - 3 * f2 + 1) * b[k] + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * c[k] + (f3 - f2) * m1;
    }
    return out;
  };
}

export class Sculpt {
  /** detail scales every segment count; fine keeps bevels, bolts and edge lines whatever the count. */
  constructor(detail, fine) {
    this.detail = detail; this.fine = fine;
    this.pos = []; this.nor = []; this.uv = []; this.paint = []; this.bone = []; this.mark = [];
    this.idx = MATS.map(() => []);
    this.m = new THREE.Matrix4();
    this.stack = [];
    this.curBone = 0;
    this.curMat = 0;
    this.seed = 1;
    this.ware = 0;
  }

  segs(n, min = 3) { return Math.max(min, Math.round(n * this.detail)); }
  on(bone, mat) { this.curBone = bone; if (mat) this.use(mat); return this; }
  use(mat) { this.curMat = MATS.indexOf(mat); if (this.curMat < 0) throw new Error(`unknown material ${mat}`); return this; }

  /** Run fn with a nested transform: { p, r (Euler), s (number or [x,y,z]) }. Negative scale mirrors. */
  at(o, fn) {
    const m = new THREE.Matrix4().compose(
      V(...(o.p || [0, 0, 0])),
      o.q || new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r || [0, 0, 0]), 'YXZ')),
      Array.isArray(o.s) ? V(...o.s) : V(o.s ?? 1, o.s ?? 1, o.s ?? 1));
    this.stack.push(this.m.clone());
    this.m.multiply(m);
    fn();
    this.m.copy(this.stack.pop());
    return this;
  }

  /** Orient local +Y along a direction and run fn there. */
  aim(p, dir, fn) {
    return this.at({ p, q: new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(...dir).normalize()) }, fn);
  }

  ring(n, radius, fn, { start = 0, arc = TAU } = {}) {
    const closed = Math.abs(arc - TAU) < 1e-4;
    for (let i = 0; i < n; i++) {
      const a = start + (arc * i) / (closed ? n : Math.max(1, n - 1));
      this.at({ p: [Math.sin(a) * radius, 0, Math.cos(a) * radius], r: [0, a, 0] }, () => fn(i, a));
    }
    return this;
  }

  /** Append raw vertices: P, N are Vector3 arrays, UV flat pairs, E edge wear, I inside flags, T triangle indices, H how open each point is (1 if missing). */
  emit(P, N, UV, E, I, T, M, H) {
    const base = this.pos.length / 3, nm = new THREE.Matrix3().getNormalMatrix(this.m), v = V();
    const flip = this.m.determinant() < 0, seed = hash(this.seed++) + this.ware;
    for (let i = 0; i < P.length; i++) {
      v.copy(P[i]).applyMatrix4(this.m); this.pos.push(v.x, v.y, v.z);
      v.copy(N[i]).applyMatrix3(nm).normalize(); this.nor.push(v.x, v.y, v.z);
      this.uv.push(UV[i * 2], UV[i * 2 + 1]);
      this.paint.push(E ? E[i] : 0, H ? H[i] : 1, seed, I ? I[i] : 0);
      this.bone.push(this.curBone);
      if (M) this.mark.push(M[i * 2], M[i * 2 + 1]); else this.mark.push(-9, -9);
    }
    const out = this.idx[this.curMat];
    for (let i = 0; i < T.length; i += 3) {
      if (flip) out.push(base + T[i], base + T[i + 2], base + T[i + 1]);
      else out.push(base + T[i], base + T[i + 1], base + T[i + 2]);
    }
  }

  /**
   * A thick piece of pottery. surf(u, v, out) gives the outer face; the inner face, wall and rounded lip follow.
   *   u, v ranges; closed: u wraps; nu, nv: grid; t: wall thickness (number or fn(u, v))
   *   disp(u, v, p): offset along the normal; cut(u, v) < 0 removes clay (openings follow the zero line)
   *   lip: 1 rolled rim, 0 raw break; mark: { u, v, size } stamps a maker's mark of that size in metres
   *   focus: [u, half width, v, half height, loops] adds grid lines around an opening so its outline is smooth;
   *          a half width of 0 leaves u alone
   *   gu, gv: explicit grid lines in 0..1 instead of an even spread
   *   raw(u, v): 0..1, how far the nearest edge is broken clay rather than glazed rim
   *   cooled(u, v): for slag, 0..1, how far it has chilled there
   *   open(u, v): 0..1, less in hollows too fine for the occlusion bake, where glaze pools
   */
  shell(surf, o = {}) {
    const { u0 = 0, u1 = 1, v0 = 0, v1 = 1, closed = false, t = 0.02, disp, cut, lip = 1, mark, wear = 1, flip = false } = o;
    const F = o.focus;
    const spread = (count, ends, at, half, loops) => {
      // One extra loop just inside each free edge keeps rim wear narrow however coarse the grid is.
      const a = Array.from({ length: count + 1 }, (_, i) => i / count);
      if (ends > 0 && ends < 0.7 / count && this.fine) { a.splice(1, 0, ends); a.splice(a.length - 1, 0, 1 - ends); }
      if (loops && half && this.detail > 0.3) {
        const m = this.segs(loops, 4), lo = at - half, hi = at + half, rest = a.filter((x) => x === 0 || x === 1 || x < lo - 0.2 * half || x > hi + 0.2 * half);
        for (let i = 0; i <= m; i++) rest.push(lo + ((hi - lo) * i) / m);
        return rest.filter((x) => x >= 0 && x <= 1).sort((x, y) => x - y);
      }
      return a;
    };
    const mid = typeof v0 === 'function' ? v0(u0) : v0, top = typeof v1 === 'function' ? v1(u0) : v1, uc = (u0 + u1) / 2, vc = (mid + top) / 2;
    const span = (a, b) => { let l = 0; for (let i = 0; i < 6; i++) { const p = V(...surf(a(i / 6), b(i / 6), [0, 0, 0])); l += p.distanceTo(V(...surf(a((i + 1) / 6), b((i + 1) / 6), [0, 0, 0]))); } return l || 1; };
    const pu = o.gu || spread(this.segs(o.nu || 24, closed ? 8 : 3), closed ? 0 : 0.007 / span((t2) => mix(u0, u1, t2), () => vc),
      ...(F ? [(F[0] - u0) / (u1 - u0), F[1] / (u1 - u0), F[4]] : []));
    const pv = o.gv || spread(this.segs(o.nv || 12, 3), 0.007 / span(() => uc, (t2) => mix(mid, top, t2)),
      ...(F ? [(F[2] - mid) / (top - mid), F[3] / (top - mid), F[4]] : []));
    const nu = pu.length - 1, nv = pv.length - 1, W = nu + 1;
    const n = W * (nv + 1), us = new Float32Array(n), vs = new Float32Array(n), keep = new Uint8Array(n).fill(1);
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const k = j * W + i;
        us[k] = mix(u0, u1, pu[i]);
        const lo = typeof v0 === 'function' ? v0(us[k]) : v0, hi = typeof v1 === 'function' ? v1(us[k]) : v1;
        vs[k] = mix(lo, hi, pv[j]);
      }
    }
    if (cut) {
      // Vertices just inside the opening slide along a grid line to its edge, so cut-outs are smooth, not stepped.
      const f = new Float32Array(n), turn = u1 - u0;
      for (let k = 0; k < n; k++) f[k] = cut(us[k], vs[k]);
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const k = j * W + i;
        if (f[k] >= 0) continue;
        keep[k] = 0;
        let near = Infinity, bu = 0, bv = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
          const jj = j + b, ii = closed ? (i + a + nu) % nu : i + a;
          if (jj < 0 || jj > nv || ii < 0 || ii > nu || f[jj * W + ii] < 0) continue;
          const q = jj * W + ii, ku = us[k], kv = vs[k];
          let du = us[q] - ku;
          if (closed) du -= Math.round(du / turn) * turn;
          let lo = 0, hi = 1;
          for (let it = 0; it < 9; it++) { const m = (lo + hi) / 2; if (cut(ku + du * m, kv + (vs[q] - kv) * m) < 0) lo = m; else hi = m; }
          const far = hi * Math.hypot(a, b);
          if (far < near) { near = far; bu = ku + du * hi; bv = kv + (vs[q] - kv) * hi; }
        }
        if (near < Infinity) { us[k] = bu; vs[k] = bv; keep[k] = 2; }
      }
    }
    const P = [], tmp = [0, 0, 0];
    for (let k = 0; k < n; k++) { surf(us[k], vs[k], tmp); P.push(V(tmp[0], tmp[1], tmp[2])); }
    const T = [], cells = [];
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
        const solid = (keep[a] === 1) + (keep[b] === 1) + (keep[c] === 1) + (keep[d] === 1);
        if (!keep[a] || !keep[b] || !keep[c] || !keep[d] || !solid) continue;
        cells.push(a);
        if (flip) T.push(a, c, b, b, c, d); else T.push(a, b, c, b, d, c);
      }
    }
    const weld = (k) => (closed && k % W === nu ? k - nu : k);
    let N = this.normals(P, T, weld);
    if (disp) {
      for (let k = 0; k < n; k++) if (keep[k]) P[k].addScaledVector(N[k], disp(us[k], vs[k], P[k]));
      if (closed) for (let j = 0; j <= nv; j++) P[j * W + nu].copy(P[j * W]);
      N = this.normals(P, T, weld);
    }

    // Border edges are those used by one triangle; each gets a wall from the outer to the inner face.
    const edges = new Map();
    for (let i = 0; i < T.length; i += 3) for (let e = 0; e < 3; e++) {
      const a = weld(T[i + e]), b = weld(T[i + (e + 1) % 3]);
      if (edges.has(`${b}_${a}`)) edges.delete(`${b}_${a}`); else edges.set(`${a}_${b}`, [a, b]);
    }
    const out = new Map();
    for (const [a, b] of edges.values()) {
      for (const k of [a, b]) {
        if (!out.has(k)) out.set(k, V());
        out.get(k).add(V().subVectors(P[b], P[a]).cross(N[k]));
      }
    }
    out.forEach((d) => d.normalize());

    const border = [...out.keys()], thick = (k) => (typeof t === 'function' ? t(us[k], vs[k]) : t);
    const E = new Float32Array(n), inside = new Float32Array(n);
    // Snapped edges are raw clay; thrown and cut ones keep their glaze and only wear thin.
    const rawAt = (k) => (o.raw ? 0.24 + 0.76 * o.raw(us[k], vs[k]) : lip < 0.5 || (typeof v0 === 'function' && k < W) || (typeof v1 === 'function' && k >= n - W) ? 1 : 0.42);
    // Border points are hashed into cells the size of the wear band, so each vertex looks only at its neighbours.
    const reach = 0.0075, cell = 0.04, bins = new Map(), key = (x, y, z) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
    const bin = (p) => [Math.floor(p.x / cell), Math.floor(p.y / cell), Math.floor(p.z / cell)];
    for (const k of border) { const h = key(...bin(P[k])); if (bins.has(h)) bins.get(h).push(k); else bins.set(h, [k]); }
    for (let k = 0; k < n; k++) {
      if (!keep[k]) continue;
      const [bx, by, bz] = bin(P[k]);
      let e = 0;
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
        for (const q of bins.get(key(bx + x, by + y, bz + z)) || []) {
          const d2 = P[k].distanceToSquared(P[q]);
          if (d2 < cell * cell) e = Math.max(e, Math.exp(-Math.sqrt(d2) / reach) * rawAt(q));
        }
      }
      E[k] = o.cooled ? o.cooled(us[k], vs[k]) : wear * e * 0.85;
    }
    // Maker's marks need texture space: metres from the mark centre, measured on the surface.
    let M = null;
    if (mark) {
      const c = V(...surf(mark.u, mark.v, [0, 0, 0]));
      const tu = V(...surf(mark.u + 0.004, mark.v, [0, 0, 0])).sub(c).normalize();
      const tv = V(...surf(mark.u, mark.v + 0.004, [0, 0, 0])).sub(c).normalize();
      M = new Float32Array(n * 2);
      const q = V();
      for (let k = 0; k < n; k++) {
        q.subVectors(P[k], c);
        M[k * 2] = q.dot(tu) / mark.size + 0.5; M[k * 2 + 1] = q.dot(tv) / mark.size + 0.5;
        if (q.lengthSq() > mark.size * mark.size * 4) M[k * 2] = M[k * 2 + 1] = -9;
      }
    }
    const UV = new Float32Array(n * 2);
    for (let j = 0; j <= nv; j++) for (let i = 1; i <= nu; i++) {
      const k = j * W + i;
      UV[k * 2] = UV[(k - 1) * 2] + (keep[k] && keep[k - 1] ? P[k].distanceTo(P[k - 1]) : 0);
    }
    for (let j = 1; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const k = j * W + i;
      UV[k * 2 + 1] = UV[(k - W) * 2 + 1] + (keep[k] && keep[k - W] ? P[k].distanceTo(P[k - W]) : 0);
    }
    this.emitUsed(P, N, UV, E, inside, T, M, o.open ? Array.from(us, (u, k) => o.open(u, vs[k])) : null);

    const Q = P.map((p, k) => p.clone().addScaledVector(N[k], -thick(k)));
    const Tin = [];
    // Nobody studies the inside: pairs of rows and columns merge, except next to an edge, where the lip must meet it.
    const whole = new Set();
    for (let j = 1; j + 2 < nv; j += 2) for (let i = closed ? 0 : 1; closed ? i + 2 <= nu : i + 2 < nu; i += 2) {
      const a = j * W + i;
      let all = true;
      for (let b = 0; b < 3 && all; b++) for (let c = 0; c < 3; c++) if (keep[a + b * W + c] !== 1) { all = false; break; }
      if (!all) continue;
      if (flip) Tin.push(a, a + 2, a + 2 * W, a + 2, a + 2 * W + 2, a + 2 * W); else Tin.push(a, a + 2 * W, a + 2, a + 2, a + 2 * W, a + 2 * W + 2);
      whole.add(a).add(a + 1).add(a + W).add(a + W + 1);
    }
    cells.forEach((a, i) => { if (!whole.has(a)) for (let k = i * 6; k < i * 6 + 6; k += 3) Tin.push(T[k], T[k + 2], T[k + 1]); });
    this.emitUsed(Q, N.map((x) => x.clone().negate()), UV, E, inside.map(() => 1), Tin);

    // The rim itself: a half-round for thrown lips, a flat raw face with a chipped arris for breaks.
    const rows = this.detail < 0.2 ? 2 : 3, id = new Map(), RP = [], RN = [], RU = [], RE = [], RI = [], RT = [];
    for (const k of border) {
      id.set(k, RP.length);
      const h = thick(k) / 2, c = V().addVectors(P[k], Q[k]).multiplyScalar(0.5);
      for (let r = 0; r < rows; r++) {
        const a = (r / (rows - 1)) * Math.PI, raw = rawAt(k) > 0.5, bulge = raw ? 0.18 + 0.3 * hash(k * 1.7) : 1;
        const nn = V().addScaledVector(N[k], Math.cos(a)).addScaledVector(out.get(k), Math.sin(a) * (raw ? 2.5 : 1)).normalize();
        RP.push(V().copy(c).addScaledVector(N[k], Math.cos(a) * h).addScaledVector(out.get(k), Math.sin(a) * h * bulge));
        RN.push(nn);
        RU.push(UV[k * 2] + UV[k * 2 + 1], (r / (rows - 1)) * h * 3);
        RE.push(wear * rawAt(k)); RI.push(0);
      }
    }
    for (const [a, b] of edges.values()) {
      const x = id.get(a), y = id.get(b);
      for (let r = 0; r < rows - 1; r++) RT.push(x + r, x + r + 1, y + r, y + r, x + r + 1, y + r + 1);
    }
    this.emit(RP, RN, RU, RE, RI, RT);
    return this;
  }

  emitUsed(P, N, UV, E, I, T, M, H) {
    const map = new Int32Array(P.length).fill(-1), p = [], nn = [], uv = [], e = [], ins = [], m = M ? [] : null, h = H ? [] : null, t = [];
    for (const k of T) {
      if (map[k] < 0) {
        map[k] = p.length; p.push(P[k]); nn.push(N[k]); uv.push(UV[k * 2], UV[k * 2 + 1]); e.push(E[k]); ins.push(I[k]);
        if (m) m.push(M[k * 2], M[k * 2 + 1]);
        if (h) h.push(H[k]);
      }
      t.push(map[k]);
    }
    this.emit(p, nn, uv, e, ins, t, m, h);
  }

  normals(P, T, weld = (k) => k) {
    const N = P.map(() => V()), a = V(), b = V();
    for (let i = 0; i < T.length; i += 3) {
      const [x, y, z] = [T[i], T[i + 1], T[i + 2]];
      a.subVectors(P[y], P[x]).cross(b.subVectors(P[z], P[x]));
      N[weld(x)].add(a); N[weld(y)].add(a); N[weld(z)].add(a);
    }
    for (let k = 0; k < P.length; k++) {
      const w = weld(k);
      if (w !== k) continue;
      if (N[k].lengthSq() < 1e-20) N[k].set(0, 1, 0); else N[k].normalize();
    }
    for (let k = 0; k < P.length; k++) if (weld(k) !== k) N[k].copy(N[weld(k)]);
    return N;
  }

  /**
   * A slab of fired armour, folded along straight creases and broken at its edges.
   * rows: control points [x, y, z], bottom row first, each row left to right as seen from outside.
   *   soft   0 keeps the panels flat, 1 rounds them into one sweep
   *   crown  how far the face swells, as a share of its shorter side
   *   chip   metres that small breaks bite into every edge
   *   snap   { l, r, b, t }: metres that a large break reaches into that side
   *   pitch  size of a grid cell in metres before detail is applied
   *   ware   0 clean glaze, 1 smoked dark
   *   soot(v) 0..1, how black it has been smoked at that height, 0 at the bottom row
   *   melted the breaks were licked smooth by fire: long swells in place of struck runs, glazed all round
   */
  slab(rows, o = {}) {
    const { crown = 0.06, chip = 0.006, snap = {}, pitch = 0.018, seed = this.seed * 1.37, wear = 1 } = o;
    // Clay slumps in the kiln: even the sharpest fold comes out as a tight curve.
    const R = rows.length - 1, C = rows[0].length - 1, fine = this.fine, t = (o.t ?? 0.016) * 1.35, soft = mix(o.soft ?? 0.9, 1, 0.65);
    const lines = rows.map((r) => curve(r)), column = curve(rows.map((r) => r.flat())), tmp = [], flat = [];
    const place = (u, v, out) => {
      u = clamp(u); v = clamp(v);
      const y = v * R, j = Math.min(Math.floor(y), R - 1), b = y - j, x = u * C, i = Math.min(Math.floor(x), C - 1), a = x - i;
      for (let k = 0; k < 3; k++) flat[k] = mix(mix(rows[j][i][k], rows[j][i + 1][k], a), mix(rows[j + 1][i][k], rows[j + 1][i + 1][k], a), b);
      if (soft) {
        column(v, tmp);
        const l = Math.max(i - 1, 0) * 3, m = i * 3, n = (i + 1) * 3, q = Math.min(i + 2, C) * 3, a2 = a * a, a3 = a2 * a;
        for (let k = 0; k < 3; k++) {
          const m0 = (tmp[n + k] - tmp[l + k]) / 2, m1 = (tmp[q + k] - tmp[m + k]) / 2;
          flat[k] = mix(flat[k], (2 * a3 - 3 * a2 + 1) * tmp[m + k] + (a3 - 2 * a2 + a) * m0 + (3 * a2 - 2 * a3) * tmp[n + k] + (a3 - a2) * m1, soft);
        }
      }
      out[0] = flat[0]; out[1] = flat[1]; out[2] = flat[2];
      return out;
    };
    const p = [0, 0, 0], q = [0, 0, 0];
    const length = (along) => { let l = 0; for (let i = 0; i < 8; i++) { along(i / 8, p); along((i + 1) / 8, q); l += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } return l; };
    const w = length((k, out) => place(k, 0.5, out)), h = length((k, out) => place(0.5, k, out));
    // A whole edge runs smooth, with a nick here and there. A broken one is struck in straight runs between random points.
    const nick = (side, len) => remember((k) => Math.max(0, fracture(k * (len / 0.045), seed + side * 3.1) - 0.3) * 1.5);
    const gash = (side, len) => remember((k) => (snap['lrbt'[side]] ? o.melted ? melt1(k * (len / 0.3) + side, seed + side * 5.3) * 0.5 + 0.5 : Math.max(0, fracture(k * (len / 0.16) + side, seed + side * 5.3) * 0.7 + 0.45 + fracture(k * (len / 0.055) + side, seed + side * 7.7) * 0.16) : 0));
    // Lines stand closer where a break crosses them. Every edge is averaged over one cell, so none ends in a splinter of a single point.
    const crossed = (a, b) => (fine && (snap[a] || snap[b]) ? (o.melted ? 0.26 : 0.62) : 1), [cellU, cellV] = [[w, crossed('b', 't')], [h, crossed('l', 'r')]].map(([len, c]) => Math.min(0.2, (pitch * c) / Math.max(this.detail, 0.1) / len));
    const even = (f, cell) => remember((k) => (f(k - cell * 0.5) + f(k - cell * 0.25) + f(k) + f(k + cell * 0.25) + f(k + cell * 0.5)) / 5);
    const bite = (side, len, across) => { const small = nick(side, len), large = gash(side, len); return even((k) => (chip * small(k) + (snap['lrbt'[side]] || 0) * large(k)) / across, side < 2 ? cellV : cellU); };
    const [bl, br, bb, bt] = [bite(0, h, w), bite(1, h, w), bite(2, w, h), bite(3, w, h)];
    const pull = (k, lo, hi) => k + Math.min(lo, 0.3) * Math.max(0, 1 - k / 0.34) - Math.min(hi, 0.3) * Math.max(0, (k - 0.66) / 0.34);
    // Corners are thumbed round before firing; one beside a break is nearly sharp.
    const bend = (o.corner ?? 0.24) * Math.min(w, h), arc = (d, r) => (d < r ? r - Math.sqrt(r * r - (r - d) ** 2) : 0);
    const round = (side) => { const a = snap[side] ? 0.3 : 1, b = bend * (snap.b && !o.melted ? 0.3 : a), c = bend * (snap.t && !o.melted ? 0.3 : a); return (v) => (arc(v * h, b) + arc((1 - v) * h, c)) / w; };
    const [rl, rr] = [round('l'), round('r')];
    const surf = (u, v, out) => place(pull(u + rl(v) * Math.max(0, 1 - 2 * u) - rr(v) * Math.max(0, 2 * u - 1), bl(v), br(v)), pull(v, bb(u), bt(u)), out);
    // Close up, lines follow the rim so that its bead is round and its corners are arcs.
    const rim = Math.min(t * 0.9, 0.1 * Math.min(w, h));
    const grid = (panels, len, close, turn = 0) => {
      const n = panels * Math.max(fine ? 3 : this.detail < 0.2 ? 1 : 2, Math.round((len / panels / (pitch * close)) * this.detail)), edge = (fine ? [0.38 * rim, rim, 1.9 * rim, ...[0.3, 0.48, 0.72, 1].map((x) => x * turn).filter((x) => x > 2.3 * rim)] : turn > 0.02 && this.detail > 0.2 ? [turn * 0.3, turn] : []).map((d) => d / len), from = fine ? edge[edge.length - 1] + 0.35 / n : 0;
      const a = [0, ...edge, ...edge.map((x) => 1 - x), 1];
      for (let i = 1; i < n; i++) if (i / n > from && i / n < 1 - from) a.push(i / n);
      return a.sort((x, y) => x - y);
    };
    // Clay shows only where a piece really came away; every other edge is a thin glazed lip.
    const torn = [h, h, w, w].map((len, i) => { const small = nick(i, len), large = gash(i, len); return remember((q) => o.melted ? 0 : Math.max(smooth(0.3, 0.55, large(q)), 0.8 * smooth(0.5, 0.9, small(q)))); });
    const raw = (u, v) => {
      let s = 0, sum = 0;
      [u * w, (1 - u) * w, v * h, (1 - v) * h].forEach((d, i) => { const near = 1 / (d + 0.004) ** 2; s += near * torn[i](i < 2 ? v : u); sum += near; });
      return s / sum;
    };
    const inset = (u, v) => Math.min(u * w, (1 - u) * w, v * h, (1 - v) * h);
    const thick = (u, v) => mix(t * mix(0.72, 1.05, raw(u, v)), t, smooth(0, 0.02, inset(u, v)));
    // The rim is turned over into a bead with a shallow groove behind it, where the glaze collects. A break has neither.
    const bead = (u, v) => {
      if (!fine) return 0;
      const x = inset(u, v) / rim, whole = 1 - raw(u, v);
      return x > 4 ? 0 : t * (whole * Math.min(1, 0.024 / t) * (0.34 * Math.exp(-(((x - 0.55) / 0.42) ** 2)) - 0.1 * Math.exp(-(((x - 1.8) / 0.7) ** 2))) - 0.42 * Math.max(0, 1 - x / 0.38) ** 2);
    };
    const open = (u, v) => { const x = inset(u, v) / rim; return x > 5 ? 1 : 1 - 0.5 * (1 - raw(u, v)) * Math.exp(-(((x - 1.7) / 0.9) ** 2)); };
    const swell = crown * Math.min(w, h), clean = (v) => 1 - 0.8 * (o.soot ? o.soot(v) : 0);
    this.ware = o.ware || 0;
    this.shell(surf, { ...o, t: thick, wear, u0: 0, u1: 1, v0: 0, v1: 1, gu: grid(C, w, crossed('b', 't')), gv: grid(R, h, crossed('l', 'r'), bend), raw, open: fine || o.soot ? (u, v) => (fine ? open(u, v) : 1) * clean(v) : null,
      disp: (u, v) => swell * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2) + bead(u, v) });
    this.ware = 0;
    return this;
  }

  /** Sides a circle needs so that close up its outline is never seen as a polygon; `off` is how far a side may cut inside it. */
  sides(asked, r, off) { return Math.max(this.segs(asked, 6), this.fine ? Math.min(64, Math.ceil(Math.PI * Math.sqrt(r / off))) : 0); }

  /** Turned metal. Hard corners in the profile are bevelled so edges catch light. Points are [radius, y, cooled]; the last is for slag only. */
  lathe(profile, o = {}) {
    const { segs = 18, bevel = 0.004 } = o, hot = this.curMat === MATS.indexOf('molten'), wear = hot ? 0 : o.wear ?? 1;
    const n = o.flat ? (this.fine ? segs : this.segs(segs, 6)) : this.sides(segs, Math.max(...profile.map((p) => p[0])), 0.0012);
    const pts = profile.map(([r, y]) => new THREE.Vector2(r, y)), rows = [];
    const dir = (a, b) => new THREE.Vector2().subVectors(b, a).normalize(), perp = (d) => new THREE.Vector2(d.y, -d.x);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], a = pts[i - 1], b = pts[i + 1], cold = profile[i][2] || 0;
      if (!a) { rows.push({ p, n: perp(dir(p, b)), e: cold }); continue; }
      if (!b) { rows.push({ p, n: perp(dir(a, p)), e: cold }); continue; }
      const d0 = dir(a, p), d1 = dir(p, b);
      const room = Math.min(a.distanceTo(p), p.distanceTo(b));
      if (hot || d0.dot(d1) > 0.88 || !this.fine || room < bevel * 1.6) {
        const nn = perp(d0).add(perp(d1)).normalize();
        rows.push({ p, n: nn, e: cold });
        continue;
      }
      const w = Math.min(bevel, a.distanceTo(p) * 0.35, p.distanceTo(b) * 0.35);
      const q0 = p.clone().addScaledVector(d0, -w), q1 = p.clone().addScaledVector(d1, w), n0 = perp(d0), n1 = perp(d1);
      rows.push({ p: q0, n: n0, e: 0, end: true }, { p: q0, n: n0, e: wear }, { p: q1, n: n1, e: wear, end: true }, { p: q1, n: n1, e: 0 });
    }
    const P = [], N = [], UV = [], E = [], T = [];
    let len = 0;
    rows.forEach((r, j) => {
      if (j) len += r.p.distanceTo(rows[j - 1].p);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU, s = Math.sin(a), c = Math.cos(a);
        P.push(V(s * r.p.x, r.p.y, c * r.p.x)); N.push(V(s * r.n.x, r.n.y, c * r.n.x));
        UV.push((i / n) * TAU * Math.max(0.02, r.p.x), len); E.push(r.e);
      }
    });
    for (let j = 0; j < rows.length - 1; j++) {
      if (rows[j].end) continue;
      if (rows[j].p.distanceToSquared(rows[j + 1].p) < 1e-12) continue;
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
        if (rows[j].p.x > 1e-6) T.push(a, b, c);
        if (rows[j + 1].p.x > 1e-6) T.push(b, d, c);
      }
    }
    this.emit(P, N, UV, E, null, T);
    return this;
  }

  /** Closed cylinder between y0 and y1 with bevelled rims. */
  drum(r, y0, y1, o = {}) { return this.lathe([[0, y0], [r, y0], [r, y1], [0, y1]], o); }

  /** Machined ring with a rectangular section. */
  hoop(r0, r1, y0, y1, o = {}) { return this.lathe([[r0, y0], [r1, y0], [r1, y1], [r0, y1], [r0, y0]], o); }

  /** Hex-headed bolt standing on y = 0. */
  bolt(r = 0.012, h = r * 0.9) {
    if (!this.fine) return this;
    return this.lathe([[r * 1.45, 0], [r * 1.45, h * 0.25], [r, h * 0.25], [r, h], [0, h * 1.08]], { segs: 6, flat: true, bevel: r, wear: 0.8 });
  }
  bolts(n, radius, r, y = 0, o) { return this.ring(n, radius, () => this.at({ p: [0, y, 0] }, () => this.bolt(r)), o); }

  /**
   * Cast member lofted through sections { p: [x,y,z], w, h, e } along a smooth spine. e is the superellipse
   * exponent: 2 round, 5 boxy with soft corners. up fixes the section's h axis.
   */
  loft(sections, o = {}) {
    const { segs = 16, steps = 5, up = [0, 0, 1], cap = true, disp, wear = 0.7 } = o;
    const f = curve(sections.map((s) => [...s.p, s.w, s.h, s.e || 3])), n = this.sides(segs, Math.max(...sections.map((s) => Math.max(s.w, s.h))), 0.0035);
    const m = Math.max(2, Math.round((sections.length - 1) * steps * Math.max(0.5, this.detail)));
    const rows = [], a = [], b = [], c = [], U = V(...up);
    const frame = (t, scale, shift) => {
      f(t, a); f(Math.max(0, t - 0.01), b); f(Math.min(1, t + 0.01), c);
      const d = V(c[0] - b[0], c[1] - b[1], c[2] - b[2]).normalize();
      const side = V().crossVectors(d, U).normalize(), h = V().crossVectors(side, d);
      rows.push({ c: V(a[0], a[1], a[2]).addScaledVector(d, shift), side, h, w: a[3] * scale, hh: a[4] * scale, e: a[5], d, t });
    };
    if (cap) { const r = Math.min(sections[0].w, sections[0].h) * 0.35; frame(0, 0.001, -r); frame(0, 0.74, -r * 0.85); }
    for (let j = 0; j <= m; j++) frame(j / m, 1, 0);
    if (cap) { const s = sections[sections.length - 1], r = Math.min(s.w, s.h) * 0.35; frame(1, 0.74, r * 0.85); frame(1, 0.001, r); }
    const P = [], UV = [], E = [], T = [], W = n + 1;
    let len = 0;
    rows.forEach((r, j) => {
      if (j) len += r.c.distanceTo(rows[j - 1].c);
      for (let i = 0; i <= n; i++) {
        const th = (i / n) * TAU, ct = Math.cos(th), st = Math.sin(th), k = 2 / r.e;
        const x = Math.sign(ct) * Math.abs(ct) ** k, y = Math.sign(st) * Math.abs(st) ** k;
        const p = V().copy(r.c).addScaledVector(r.side, x * r.w).addScaledVector(r.h, y * r.hh);
        if (disp) p.addScaledVector(V().subVectors(p, r.c).normalize(), disp(i / n, r.t, p));
        P.push(p); UV.push((i / n) * 3 * (r.w + r.hh), len);
        // Corners of a boxy section wear first.
        E.push(r.e > 2.6 ? wear * smooth(0.62, 0.95, Math.min(Math.abs(x), Math.abs(y))) : 0);
      }
    });
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) {
      const p = j * W + i;
      T.push(p, p + W, p + 1, p + 1, p + W, p + W + 1);
    }
    this.emit(P, this.normals(P, T, (k) => (k % W === n ? k - n : k)), UV, E, null, T);
    return this;
  }

  /** Pipe or cable through points; r may be a function of t. */
  tube(points, r, o = {}) {
    const rr = typeof r === 'function' ? r : () => r;
    const s = points.map((p, i) => { const q = rr(i / (points.length - 1)); return { p, w: q, h: q, e: 2 }; });
    const d = V(...points[points.length - 1]).sub(V(...points[0])).normalize();
    const up = Math.abs(d.y) > 0.8 ? [0, 0, 1] : [0, 1, 0];
    return this.loft(s, { segs: o.sides || 8, steps: o.steps || 4, up: o.up || up, cap: o.cap ?? true, ...o });
  }

  /** Hydraulic cylinder body from the origin along +Y. */
  cylinder(r, len, o = {}) {
    this.lathe([[0, 0], [r * 0.8, 0], [r * 0.8, len * 0.04], [r, len * 0.04], [r, len * 0.16], [r * 0.86, len * 0.18], [r * 0.86, len * 0.82],
      [r * 1.06, len * 0.84], [r * 1.06, len * 0.96], [r * 0.6, len], [0, len]], { segs: 14, bevel: r * 0.08, ...o });
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    const index = [];
    MATS.forEach((_, m) => {
      if (!this.idx[m].length) return;
      g.addGroup(index.length, this.idx[m].length, m);
      for (const i of this.idx[m]) index.push(i);
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aPaint', new THREE.Float32BufferAttribute(this.paint, 4));
    g.setAttribute('aBone', new THREE.Float32BufferAttribute(this.bone, 1));
    g.setAttribute('aMark', new THREE.Float32BufferAttribute(this.mark, 2));
    g.setIndex(index);
    return g;
  }
}

const SOLID = 1, HOT = 2;

/**
 * Ambient occlusion and scorching from a voxel copy of the posed figure. bones: Matrix4[] for the rest pose.
 * Cheap enough to run at load, and it is what seats the shells on the armature.
 */
export function bakeAO(g, bones, res = 72) {
  const pos = g.attributes.position, nor = g.attributes.normal, bone = g.attributes.aBone, paint = g.attributes.aPaint;
  const n = pos.count, W = new Float32Array(n * 3), D = new Float32Array(n * 3), v = V(), box = new THREE.Box3();
  for (let i = 0; i < n; i++) {
    const m = bones[bone.getX(i)];
    v.fromBufferAttribute(pos, i).applyMatrix4(m); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; box.expandByPoint(v);
    v.fromBufferAttribute(nor, i).transformDirection(m); D[i * 3] = v.x; D[i * 3 + 1] = v.y; D[i * 3 + 2] = v.z;
  }
  const size = box.getSize(V()), cell = Math.max(size.x, size.y, size.z) / res;
  const nx = Math.ceil(size.x / cell) + 2, ny = Math.ceil(size.y / cell) + 2, nz = Math.ceil(size.z / cell) + 2;
  const grid = new Uint8Array(nx * ny * nz);
  const at = (x, y, z) => (Math.floor((x - box.min.x) / cell) + 1) + nx * ((Math.floor((y - box.min.y) / cell) + 1) + ny * (Math.floor((z - box.min.z) / cell) + 1));
  const put = (x, y, z, what) => { const c = at(x, y, z); if (grid[c] !== SOLID) grid[c] = what; };
  const index = g.index.array, slag = g.groups.find((q) => q.materialIndex === MATS.indexOf('molten'));
  for (let i = 0; i < index.length; i += 3) {
    const what = slag && i >= slag.start && i < slag.start + slag.count ? HOT : SOLID;
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const e = Math.max(Math.abs(W[a] - W[b]) + Math.abs(W[a + 1] - W[b + 1]) + Math.abs(W[a + 2] - W[b + 2]),
      Math.abs(W[a] - W[c]) + Math.abs(W[a + 1] - W[c + 1]) + Math.abs(W[a + 2] - W[c + 2]));
    const s = Math.min(12, Math.ceil(e / cell) + 1);
    for (let p = 0; p <= s; p++) for (let q = 0; q <= s - p; q++) {
      const x = p / s, y = q / s, z = 1 - x - y;
      put(W[a] * z + W[b] * x + W[c] * y, W[a + 1] * z + W[b + 1] * x + W[c + 1] * y, W[a + 2] * z + W[b + 2] * x + W[c + 2] * y, what);
    }
  }
  // Heat leaves the core through whatever gaps the armour has, rising more readily than it sinks.
  const heat = new Float32Array(grid.length), ways = [[1, 0.84], [-1, 0.84], [nx, 0.92], [-nx, 0.68], [nx * ny, 0.84], [-nx * ny, 0.84]];
  let front = [];
  for (let c = 0; c < grid.length; c++) if (grid[c] === HOT) { heat[c] = 1; front.push(c); }
  while (front.length) {
    const next = [];
    for (const c of front) for (const [step, keep] of ways) {
      const o = c + step, t = heat[c] * keep;
      if (t > 0.1 && grid[o] === 0 && t > heat[o] + 0.03) { heat[o] = t; next.push(o); }
    }
    front = next;
  }
  const dirs = [], count = 20;
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * i + 1) / count, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    dirs.push(Math.cos(a) * r, y, Math.sin(a) * r);
  }
  const steps = 9;
  for (let i = 0; i < n; i++) {
    const nxv = D[i * 3], nyv = D[i * 3 + 1], nzv = D[i * 3 + 2];
    let sum = 0, hit = 0;
    for (let d = 0; d < count; d++) {
      const dx = dirs[d * 3], dy = dirs[d * 3 + 1], dz = dirs[d * 3 + 2], c = dx * nxv + dy * nyv + dz * nzv;
      if (c <= 0.12) continue;
      sum += c;
      for (let s = 0; s < steps; s++) {
        const r = cell * (1.9 + s * 1.05);
        const x = Math.floor((W[i * 3] + nxv * cell * 0.6 + dx * r - box.min.x) / cell) + 1;
        const y = Math.floor((W[i * 3 + 1] + nyv * cell * 0.6 + dy * r - box.min.y) / cell) + 1;
        const z = Math.floor((W[i * 3 + 2] + nzv * cell * 0.6 + dz * r - box.min.z) / cell) + 1;
        if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) break;
        if (grid[x + nx * (y + ny * z)]) { hit += c * (1 - s / steps); break; }
      }
    }
    paint.setY(i, paint.getY(i) * (1 - 0.92 * (hit / (sum || 1))));
    if (paint.getW(i) >= 0.5) continue;
    // The nearest cells may belong to the plate itself, so look a little further out as well.
    let lick = 0;
    for (const r of [1.2, 2, 2.8]) lick = Math.max(lick, heat[at(W[i * 3] + nxv * cell * r, W[i * 3 + 1] + nyv * cell * r, W[i * 3 + 2] + nzv * cell * r)] || 0);
    paint.setW(i, 0.5 * lick);
  }
}
