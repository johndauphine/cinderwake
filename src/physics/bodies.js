/**
 * Rigid bodies for debris, shells and loose props: boxes and spheres in fixed typed arrays.
 *
 * Each step finds contacts once, then runs four substeps. A substep warm starts, solves with a soft push out of
 * overlap, moves the bodies, and solves again without the push, so correcting overlap adds no speed. Friction is
 * solved per contact patch (two directions plus twist), which costs a third of per-point friction.
 */
import { D, segDist } from './statics.js';

export const CAP = 300;
const ST = CAP;                       // solver slot for anything that does not move
const MAXM = 2600, HASH = 8192;
const SUB = 4, MARGIN = 0.02, SLOP = 0.0008, PUSH_OUT = 3;
const SLEEP_V = 0.09, SLEEP_W = 0.35, SLEEP_T = 0.45;
const F = 38, C = 20;                 // numbers per manifold and per contact point

export const SURFACE = {
  stone: { mu: 0.72, e: 0.12 }, metal: { mu: 0.5, e: 0.24 }, ceramic: { mu: 0.55, e: 0.2 },
  wood: { mu: 0.62, e: 0.18 }, water: { mu: 0.3, e: 0 },
};

export function createBodies(grid, THREE, gravity) {
  const n3 = () => new Float64Array((CAP + 1) * 3);
  const P = n3(), P0 = n3(), V = n3(), W = n3(), H = n3(), DP = n3(), DT = n3(), II = n3();
  const Q = new Float64Array((CAP + 1) * 4), Q0 = new Float64Array((CAP + 1) * 4);
  const U = new Float64Array((CAP + 1) * 9);      // rows are the body's local axes in world space
  const IW = new Float64Array((CAP + 1) * 9);     // world inverse inertia
  const BB = new Float64Array((CAP + 1) * 6);
  const IM = new Float64Array(CAP + 1), MU = new Float64Array(CAP + 1), RE = new Float64Array(CAP + 1);
  const RAD = new Float64Array(CAP + 1), MINH = new Float64Array(CAP + 1), LIFE = new Float64Array(CAP + 1);
  const REST = new Float64Array(CAP + 1), HUSH = new Float64Array(CAP + 1);
  const ALIVE = new Uint8Array(CAP + 1), AWAKE = new Uint8Array(CAP + 1), BALL = new Uint8Array(CAP + 1);
  const PAIRS = new Uint8Array(CAP + 1), DIRTY = new Uint8Array(CAP + 1);
  const ISLE = new Int32Array(CAP + 1), ROOT = new Int32Array(CAP + 1), CALM = new Float64Array(CAP + 1);
  const handles = new Array(CAP).fill(null);
  const order = new Int32Array(CAP), stack = new Int32Array(CAP * 4);
  let count = 0, sorted = 0, isleId = 1, born = 0;

  let nm = 0;
  const mA = new Int32Array(MAXM), mB = new Int32Array(MAXM), mKey = new Int32Array(MAXM), mCnt = new Int32Array(MAXM);
  const REm = new Float64Array(MAXM);             // restitution, 0 for contacts too slow to bounce
  const MF = new Float64Array(MAXM * F), MC = new Float64Array(MAXM * 4 * C);
  let no = 0;
  const oCnt = new Int32Array(MAXM), oPt = new Float64Array(MAXM * 16), oFr = new Float64Array(MAXM * 3);
  const hKey = new Int32Array(HASH).fill(-1), hVal = new Int32Array(HASH);
  const pairs = new Int32Array(MAXM * 2);

  // Narrowphase output: normal from A to B, then up to 8 points of (x, y, z, separation).
  const cp = new Float64Array(16 * 4), poly = new Float64Array(16 * 3), tmp = new Float64Array(16 * 3);
  let cn = 0, cnx = 0, cny = 0, cnz = 0;

  // Impacts found during a step, reported after it so that callbacks may add or remove bodies.
  const MAXHIT = 64, hits = new Float64Array(MAXHIT * 7), hitId = new Int32Array(MAXHIT), hitSurf = new Array(MAXHIT).fill('');
  let nh = 0;
  const report = { body: null, point: new THREE.Vector3(), normal: new THREE.Vector3(), speed: 0, surface: '' };
  const stats = { active: 0, manifolds: 0, insomnia: false };       // insomnia keeps everything awake, for timing

  Q[ST * 4 + 3] = 1;

  function noteImpact(i, x, y, z, nx, ny, nz, speed, surf) {
    if (nh >= MAXHIT || speed < 0.7 || HUSH[i] > 0 || !handles[i]?.onImpact) return;
    HUSH[i] = 0.09;
    const o = nh * 7;
    hits[o] = x; hits[o + 1] = y; hits[o + 2] = z; hits[o + 3] = nx; hits[o + 4] = ny; hits[o + 5] = nz; hits[o + 6] = speed;
    hitId[nh] = i;
    hitSurf[nh++] = surf;
  }

  function refresh(i) {
    const q = i * 4, u = i * 9, x = Q[q], y = Q[q + 1], z = Q[q + 2], w = Q[q + 3];
    U[u] = 1 - 2 * (y * y + z * z); U[u + 1] = 2 * (x * y + w * z); U[u + 2] = 2 * (x * z - w * y);
    U[u + 3] = 2 * (x * y - w * z); U[u + 4] = 1 - 2 * (x * x + z * z); U[u + 5] = 2 * (y * z + w * x);
    U[u + 6] = 2 * (x * z + w * y); U[u + 7] = 2 * (y * z - w * x); U[u + 8] = 1 - 2 * (x * x + y * y);
    const a = II[i * 3], b = II[i * 3 + 1], c = II[i * 3 + 2];
    for (let r = 0; r < 3; r++) {
      for (let s = r; s < 3; s++) {
        IW[u + r * 3 + s] = IW[u + s * 3 + r] =
          a * U[u + r] * U[u + s] + b * U[u + 3 + r] * U[u + 3 + s] + c * U[u + 6 + r] * U[u + 6 + s];
      }
    }
    for (let k = 0; k < 3; k++) {
      const e = MARGIN * 0.5 + (BALL[i] ? H[i * 3]
        : Math.abs(U[u + k]) * H[i * 3] + Math.abs(U[u + 3 + k]) * H[i * 3 + 1] + Math.abs(U[u + 6 + k]) * H[i * 3 + 2]);
      BB[i * 6 + k] = P[i * 3 + k] - e;
      BB[i * 6 + 3 + k] = P[i * 3 + k] + e;
    }
  }

  const overlap = (a, b) => {
    a *= 6; b *= 6;
    return BB[a] <= BB[b + 3] && BB[a + 3] >= BB[b] && BB[a + 1] <= BB[b + 4] && BB[a + 4] >= BB[b + 1]
      && BB[a + 2] <= BB[b + 5] && BB[a + 5] >= BB[b + 2];
  };

  /** Wakes a body, everything that fell asleep with it, and whatever rests against those. */
  function wake(i) {
    REST[i] = 0;
    if (AWAKE[i] || !ALIVE[i]) return;
    let top = 0;
    stack[top++] = i;
    AWAKE[i] = 1;
    while (top) {
      const a = stack[--top];
      REST[a] = 0;
      for (let k = 0; k < sorted; k++) {
        const b = order[k];
        if (AWAKE[b] || !ALIVE[b] || (ISLE[b] !== ISLE[a] && !overlap(a, b))) continue;
        AWAKE[b] = 1;
        stack[top++] = b;
      }
    }
  }

  function wakeBox(x0, y0, z0, x1, y1, z1) {
    const e = 0.05;
    for (let k = 0; k < sorted; k++) {
      const i = order[k], b = i * 6;
      if (!AWAKE[i] && BB[b] <= x1 + e && BB[b + 3] >= x0 - e && BB[b + 1] <= y1 + e && BB[b + 4] >= y0 - e
        && BB[b + 2] <= z1 + e && BB[b + 5] >= z0 - e) wake(i);
    }
  }

  // ---- narrowphase -------------------------------------------------------------------------------------------

  /** Keeps the four points that best span the patch: deepest, farthest from it, then the widest on each side. */
  function reduce() {
    if (cn <= 4) return;
    let a = 0;
    for (let i = 1; i < cn; i++) if (cp[i * 4 + 3] < cp[a * 4 + 3]) a = i;
    swap(0, a);
    let best = -1; a = 1;
    for (let i = 1; i < cn; i++) {
      const x = cp[i * 4] - cp[0], y = cp[i * 4 + 1] - cp[1], z = cp[i * 4 + 2] - cp[2], d = x * x + y * y + z * z;
      if (d > best) { best = d; a = i; }
    }
    swap(1, a);
    const ex = cp[4] - cp[0], ey = cp[5] - cp[1], ez = cp[6] - cp[2];
    let hi = 0, lo = 0, ih = 2, il = 3;
    for (let i = 2; i < cn; i++) {
      const x = cp[i * 4] - cp[0], y = cp[i * 4 + 1] - cp[1], z = cp[i * 4 + 2] - cp[2];
      const s = (ey * z - ez * y) * cnx + (ez * x - ex * z) * cny + (ex * y - ey * x) * cnz;
      if (s > hi) { hi = s; ih = i; }
      if (s < lo) { lo = s; il = i; }
    }
    if (hi === 0) { swap(2, il); cn = 3; return; }
    if (lo === 0) { swap(2, ih); cn = 3; return; }
    swap(2, ih);
    if (il === 2) il = ih;
    swap(3, il);
    cn = 4;
  }
  function swap(i, j) {
    if (i === j) return;
    for (let k = 0; k < 4; k++) { const t = cp[i * 4 + k]; cp[i * 4 + k] = cp[j * 4 + k]; cp[j * 4 + k] = t; }
  }

  const cc = new Float64Array(9), ac = new Float64Array(9), da = new Float64Array(3), db = new Float64Array(3);

  function boxBox(a, b) {
    const pa = a * 3, pb = b * 3, ua = a * 9, ub = b * 9;
    const dx = P[pb] - P[pa], dy = P[pb + 1] - P[pa + 1], dz = P[pb + 2] - P[pa + 2];
    for (let i = 0; i < 3; i++) {
      const x = U[ua + i * 3], y = U[ua + i * 3 + 1], z = U[ua + i * 3 + 2];
      da[i] = dx * x + dy * y + dz * z;
      for (let j = 0; j < 3; j++) {
        const v = x * U[ub + j * 3] + y * U[ub + j * 3 + 1] + z * U[ub + j * 3 + 2];
        cc[i * 3 + j] = v;
        ac[i * 3 + j] = Math.abs(v) + 1e-9;
      }
    }
    let best = -Infinity, axis = -1;
    for (let i = 0; i < 3; i++) {
      const s = Math.abs(da[i]) - H[pa + i] - H[pb] * ac[i * 3] - H[pb + 1] * ac[i * 3 + 1] - H[pb + 2] * ac[i * 3 + 2];
      if (s > MARGIN) return;
      if (s > best) { best = s; axis = i; }
    }
    // Small preferences for A's faces, and for faces over edges, stop the contact from flipping between equals.
    for (let j = 0; j < 3; j++) {
      db[j] = dx * U[ub + j * 3] + dy * U[ub + j * 3 + 1] + dz * U[ub + j * 3 + 2];
      const s = Math.abs(db[j]) - H[pb + j] - H[pa] * ac[j] - H[pa + 1] * ac[3 + j] - H[pa + 2] * ac[6 + j];
      if (s > MARGIN) return;
      if (s > best + 0.001) { best = s; axis = 3 + j; }
    }
    const lead = 0.002 + 0.04 * Math.min(MINH[a], MINH[b]);
    let ei = -1, ej = 0, edge = best + lead;
    for (let i = 0; i < 3; i++) {
      const i1 = (i + 1) % 3, i2 = (i + 2) % 3;
      for (let j = 0; j < 3; j++) {
        const c = cc[i * 3 + j], l2 = 1 - c * c;
        if (l2 < 1e-3) continue;
        const j1 = (j + 1) % 3, j2 = (j + 2) % 3;
        const s = (Math.abs(da[i2] * cc[i1 * 3 + j] - da[i1] * cc[i2 * 3 + j])
          - H[pa + i1] * ac[i2 * 3 + j] - H[pa + i2] * ac[i1 * 3 + j]
          - H[pb + j1] * ac[i * 3 + j2] - H[pb + j2] * ac[i * 3 + j1]) / Math.sqrt(l2);
        if (s > MARGIN) return;
        if (s > edge) { edge = s; ei = i; ej = j; }
      }
    }
    if (ei >= 0) { edgeContact(a, b, ei, ej, dx, dy, dz, edge); return; }

    // Face contact: clip the facing side of the other box against the reference face.
    const flip = axis > 2, r = flip ? b : a, o = flip ? a : b, k = flip ? axis - 3 : axis;
    const ur = r * 9, uo = o * 9, pr = r * 3, po = o * 3;
    const sg = (flip ? -db[k] : da[k]) < 0 ? -1 : 1;
    const nx = U[ur + k * 3] * sg, ny = U[ur + k * 3 + 1] * sg, nz = U[ur + k * 3 + 2] * sg;
    let j = 0, dot = 0;
    for (let q = 0; q < 3; q++) {
      const v = nx * U[uo + q * 3] + ny * U[uo + q * 3 + 1] + nz * U[uo + q * 3 + 2];
      if (Math.abs(v) > Math.abs(dot)) { dot = v; j = q; }
    }
    const k1 = (k + 1) % 3, k2 = (k + 2) % 3, j1 = (j + 1) % 3, j2 = (j + 2) % 3, so = dot > 0 ? -1 : 1;
    let np = 4;
    for (let c = 0; c < 4; c++) {
      const s1 = (c === 1 || c === 2 ? 1 : -1) * H[po + j1], s2 = (c > 1 ? 1 : -1) * H[po + j2], s0 = so * H[po + j];
      const x = P[po] + U[uo + j * 3] * s0 + U[uo + j1 * 3] * s1 + U[uo + j2 * 3] * s2 - P[pr];
      const y = P[po + 1] + U[uo + j * 3 + 1] * s0 + U[uo + j1 * 3 + 1] * s1 + U[uo + j2 * 3 + 1] * s2 - P[pr + 1];
      const z = P[po + 2] + U[uo + j * 3 + 2] * s0 + U[uo + j1 * 3 + 2] * s1 + U[uo + j2 * 3 + 2] * s2 - P[pr + 2];
      poly[c * 3] = x * U[ur + k1 * 3] + y * U[ur + k1 * 3 + 1] + z * U[ur + k1 * 3 + 2];
      poly[c * 3 + 1] = x * U[ur + k2 * 3] + y * U[ur + k2 * 3 + 1] + z * U[ur + k2 * 3 + 2];
      poly[c * 3 + 2] = x * nx + y * ny + z * nz - H[pr + k];
    }
    np = clip(np, 0, 1, H[pr + k1]); np = clip(np, 0, -1, H[pr + k1]);
    np = clip(np, 1, 1, H[pr + k2]); np = clip(np, 1, -1, H[pr + k2]);
    for (let c = 0; c < np; c++) {
      const u = poly[c * 3], v = poly[c * 3 + 1], s = poly[c * 3 + 2];
      if (s > MARGIN) continue;
      const w = H[pr + k] + s * 0.5, e = cn++ * 4;
      cp[e] = P[pr] + U[ur + k1 * 3] * u + U[ur + k2 * 3] * v + nx * w;
      cp[e + 1] = P[pr + 1] + U[ur + k1 * 3 + 1] * u + U[ur + k2 * 3 + 1] * v + ny * w;
      cp[e + 2] = P[pr + 2] + U[ur + k1 * 3 + 2] * u + U[ur + k2 * 3 + 2] * v + nz * w;
      cp[e + 3] = s;
    }
    const f = flip ? -1 : 1;
    cnx = nx * f; cny = ny * f; cnz = nz * f;
    reduce();
  }

  /** Cuts the polygon to sign * coord <= lim. */
  function clip(np, k, sign, lim) {
    let m = 0;
    for (let i = 0; i < np; i++) {
      const j = i + 1 === np ? 0 : i + 1, a = sign * poly[i * 3 + k] - lim, b = sign * poly[j * 3 + k] - lim;
      if (a <= 0) { tmp[m * 3] = poly[i * 3]; tmp[m * 3 + 1] = poly[i * 3 + 1]; tmp[m++ * 3 + 2] = poly[i * 3 + 2]; }
      if (a * b < 0) {
        const t = a / (a - b);
        for (let q = 0; q < 3; q++) tmp[m * 3 + q] = poly[i * 3 + q] + (poly[j * 3 + q] - poly[i * 3 + q]) * t;
        m++;
      }
    }
    for (let i = 0; i < m * 3; i++) poly[i] = tmp[i];
    return m;
  }

  function edgeContact(a, b, i, j, dx, dy, dz, sep) {
    const pa = a * 3, pb = b * 3, ua = a * 9 + i * 3, ub = b * 9 + j * 3;
    let nx = U[ua + 1] * U[ub + 2] - U[ua + 2] * U[ub + 1];
    let ny = U[ua + 2] * U[ub] - U[ua] * U[ub + 2];
    let nz = U[ua] * U[ub + 1] - U[ua + 1] * U[ub];
    const l = Math.hypot(nx, ny, nz) * (nx * dx + ny * dy + nz * dz < 0 ? -1 : 1);
    nx /= l; ny /= l; nz /= l;
    let ax = P[pa], ay = P[pa + 1], az = P[pa + 2], bx = P[pb], by = P[pb + 1], bz = P[pb + 2];
    for (let k = 0; k < 3; k++) {
      if (k !== i) {
        const u = a * 9 + k * 3, h = H[pa + k] * (U[u] * nx + U[u + 1] * ny + U[u + 2] * nz < 0 ? -1 : 1);
        ax += U[u] * h; ay += U[u + 1] * h; az += U[u + 2] * h;
      }
      if (k !== j) {
        const u = b * 9 + k * 3, h = H[pb + k] * (U[u] * nx + U[u + 1] * ny + U[u + 2] * nz < 0 ? 1 : -1);
        bx += U[u] * h; by += U[u + 1] * h; bz += U[u + 2] * h;
      }
    }
    const c = cc[i * 3 + j], rx = bx - ax, ry = by - ay, rz = bz - az;
    const p = rx * U[ua] + ry * U[ua + 1] + rz * U[ua + 2], q = rx * U[ub] + ry * U[ub + 1] + rz * U[ub + 2];
    const s = (p - c * q) / (1 - c * c), t = (c * p - q) / (1 - c * c);
    cp[0] = 0.5 * (ax + U[ua] * s + bx + U[ub] * t);
    cp[1] = 0.5 * (ay + U[ua + 1] * s + by + U[ub + 1] * t);
    cp[2] = 0.5 * (az + U[ua + 2] * s + bz + U[ub + 2] * t);
    cp[3] = sep;
    cn = 1; cnx = nx; cny = ny; cnz = nz;
  }

  function ballBall(a, b) {
    const pa = a * 3, pb = b * 3, dx = P[pb] - P[pa], dy = P[pb + 1] - P[pa + 1], dz = P[pb + 2] - P[pa + 2];
    const d = Math.hypot(dx, dy, dz) || 1e-6, s = d - H[pa] - H[pb];
    if (s > MARGIN) return;
    cnx = dx / d; cny = dy / d; cnz = dz / d;
    const w = H[pa] + s * 0.5;
    cp[0] = P[pa] + cnx * w; cp[1] = P[pa + 1] + cny * w; cp[2] = P[pa + 2] + cnz * w; cp[3] = s; cn = 1;
  }

  function boxBall(a, b) {
    const pa = a * 3, pb = b * 3, u = a * 9, dx = P[pb] - P[pa], dy = P[pb + 1] - P[pa + 1], dz = P[pb + 2] - P[pa + 2];
    let nx = 0, ny = 0, nz = 0, deep = Infinity, face = 0, side = 1, d2 = 0;
    for (let k = 0; k < 3; k++) {
      const v = dx * U[u + k * 3] + dy * U[u + k * 3 + 1] + dz * U[u + k * 3 + 2], h = H[pa + k];
      const e = v - Math.max(-h, Math.min(h, v));
      nx += U[u + k * 3] * e; ny += U[u + k * 3 + 1] * e; nz += U[u + k * 3 + 2] * e;
      d2 += e * e;
      if (h - Math.abs(v) < deep) { deep = h - Math.abs(v); face = k; side = v < 0 ? -1 : 1; }
    }
    let d = Math.sqrt(d2);
    if (d > 1e-7) { nx /= d; ny /= d; nz /= d; } else {
      d = -deep;
      nx = U[u + face * 3] * side; ny = U[u + face * 3 + 1] * side; nz = U[u + face * 3 + 2] * side;
    }
    const s = d - H[pb];
    if (s > MARGIN) return;
    const w = H[pb] + s * 0.5;
    cnx = nx; cny = ny; cnz = nz;
    cp[0] = P[pb] - nx * w; cp[1] = P[pb + 1] - ny * w; cp[2] = P[pb + 2] - nz * w; cp[3] = s; cn = 1;
  }

  /** Box against a ramp: least overlapping face, then the box corners that are under that face. */
  function boxRamp(a, p) {
    const pa = a * 3, u = a * 9, x = P[pa] - p.cx, z = P[pa + 2] - p.cz, ly = P[pa + 1] - p.cy;
    const lx = p.c * x - p.s * z, lz = p.s * x + p.c * z;
    let best = -Infinity, bx = 0, by = 0, bz = 0, off = 0;
    for (let f = 0; f < 6; f++) {
      const fx = f === 0 ? 1 : f === 1 ? -1 : 0, fy = f === 4 ? -1 : f === 5 ? p.tny : 0;
      const fz = f === 2 ? 1 : f === 3 ? -1 : f === 5 ? p.tnz : 0;
      const plane = f < 2 ? p.hx : f < 4 ? p.hz : f === 4 ? p.hy : p.hy * p.tny + p.hz * p.tnz;
      const wx = p.c * fx + p.s * fz, wz = -p.s * fx + p.c * fz;
      const c = lx * fx + ly * fy + lz * fz - plane;
      const s = c - H[pa] * Math.abs(wx * U[u] + fy * U[u + 1] + wz * U[u + 2])
        - H[pa + 1] * Math.abs(wx * U[u + 3] + fy * U[u + 4] + wz * U[u + 5])
        - H[pa + 2] * Math.abs(wx * U[u + 6] + fy * U[u + 7] + wz * U[u + 8]);
      if (s > MARGIN) return;
      if (s > best) { best = s; bx = wx; by = fy; bz = wz; off = c; }
    }
    for (let k = 0; k < 8; k++) {
      const h0 = k & 1 ? H[pa] : -H[pa], h1 = k & 2 ? H[pa + 1] : -H[pa + 1], h2 = k & 4 ? H[pa + 2] : -H[pa + 2];
      const ox = U[u] * h0 + U[u + 3] * h1 + U[u + 6] * h2, oy = U[u + 1] * h0 + U[u + 4] * h1 + U[u + 7] * h2;
      const oz = U[u + 2] * h0 + U[u + 5] * h1 + U[u + 8] * h2;
      const s = off + ox * bx + oy * by + oz * bz;
      if (s > MARGIN || segDist(p, P[pa] + ox, P[pa + 1] + oy, P[pa + 1] + oy, P[pa + 2] + oz) > MARGIN) continue;
      const e = cn++ * 4;
      cp[e] = P[pa] + ox - bx * s * 0.5; cp[e + 1] = P[pa + 1] + oy - by * s * 0.5; cp[e + 2] = P[pa + 2] + oz - bz * s * 0.5;
      cp[e + 3] = s;
    }
    cnx = -bx; cny = -by; cnz = -bz;
    reduce();
  }

  function ballStatic(a, p) {
    const pa = a * 3, s = segDist(p, P[pa], P[pa + 1], P[pa + 1], P[pa + 2]) - H[pa];
    if (s > MARGIN) return;
    const w = H[pa] + s * 0.5;
    cnx = -D.nx; cny = -D.ny; cnz = -D.nz;
    cp[0] = P[pa] + cnx * w; cp[1] = P[pa + 1] + cny * w; cp[2] = P[pa + 2] + cnz * w; cp[3] = s; cn = 1;
  }

  function loadStatic(p) {
    const i = ST * 3, u = ST * 9;
    P[i] = p.cx; P[i + 1] = p.cy; P[i + 2] = p.cz;
    H[i] = p.hx; H[i + 1] = p.hy; H[i + 2] = p.hz;
    MINH[ST] = Math.min(p.hx, p.hy, p.hz);
    U[u] = p.c; U[u + 1] = 0; U[u + 2] = -p.s;
    U[u + 3] = 0; U[u + 4] = 1; U[u + 5] = 0;
    U[u + 6] = p.s; U[u + 7] = 0; U[u + 8] = p.c;
  }

  // ---- contact set-up ----------------------------------------------------------------------------------------

  function findOld(key) {
    for (let h = (key * 40503) & (HASH - 1); hKey[h] !== -1; h = (h + 1) & (HASH - 1)) if (hKey[h] === key) return hVal[h];
    return -1;
  }

  /** Stores r x n for both bodies, times inverse inertia, at MF/MC offset o. Returns the inverse effective mass. */
  function row(M, o, a, b, ax, ay, az, bx, by, bz, nx, ny, nz) {
    let x = ay * nz - az * ny, y = az * nx - ax * nz, z = ax * ny - ay * nx, u = a * 9;
    const ix = IW[u] * x + IW[u + 1] * y + IW[u + 2] * z, iy = IW[u + 3] * x + IW[u + 4] * y + IW[u + 5] * z;
    const iz = IW[u + 6] * x + IW[u + 7] * y + IW[u + 8] * z;
    M[o] = x; M[o + 1] = y; M[o + 2] = z; M[o + 3] = ix; M[o + 4] = iy; M[o + 5] = iz;
    let k = IM[a] + IM[b] + x * ix + y * iy + z * iz;
    x = by * nz - bz * ny; y = bz * nx - bx * nz; z = bx * ny - by * nx; u = b * 9;
    const jx = IW[u] * x + IW[u + 1] * y + IW[u + 2] * z, jy = IW[u + 3] * x + IW[u + 4] * y + IW[u + 5] * z;
    const jz = IW[u + 6] * x + IW[u + 7] * y + IW[u + 8] * z;
    M[o + 6] = x; M[o + 7] = y; M[o + 8] = z; M[o + 9] = jx; M[o + 10] = jy; M[o + 11] = jz;
    k += x * jx + y * jy + z * jz;
    return k;
  }

  function addManifold(ia, ib, key, mu, e, surf) {
    if (nm >= MAXM) { cn = 0; return; }
    const m = nm++, a = AWAKE[ia] ? ia : ST, b = ib !== ST && AWAKE[ib] ? ib : ST, f = m * F;
    mA[m] = a; mB[m] = b; mKey[m] = key; mCnt[m] = cn;
    const nx = cnx, ny = cny, nz = cnz;
    MF[f] = nx; MF[f + 1] = ny; MF[f + 2] = nz;
    const old = findOld(key), a3 = ia * 3, b3 = ib * 3, tol = 0.09 * MINH[ia] * MINH[ia] + 1e-5;
    let gx = 0, gy = 0, gz = 0, fastest = 0;
    for (let k = 0; k < cn; k++) {
      const c = (m * 4 + k) * C, x = cp[k * 4], y = cp[k * 4 + 1], z = cp[k * 4 + 2];
      const ax = x - P[a3], ay = y - P[a3 + 1], az = z - P[a3 + 2], bx = x - P[b3], by = y - P[b3 + 1], bz = z - P[b3 + 2];
      gx += x; gy += y; gz += z;
      MC[c + 12] = 1 / row(MC, c, a, b, ax, ay, az, bx, by, bz, nx, ny, nz);
      MC[c + 13] = cp[k * 4 + 3];
      const vn = nx * (V[b * 3] - V[a * 3]) + ny * (V[b * 3 + 1] - V[a * 3 + 1]) + nz * (V[b * 3 + 2] - V[a * 3 + 2])
        + MC[c + 6] * W[b * 3] + MC[c + 7] * W[b * 3 + 1] + MC[c + 8] * W[b * 3 + 2]
        - MC[c] * W[a * 3] - MC[c + 1] * W[a * 3 + 1] - MC[c + 2] * W[a * 3 + 2];
      MC[c + 15] = vn;
      if (-vn > fastest) fastest = -vn;
      MC[c + 14] = 0; MC[c + 19] = 0;
      MC[c + 16] = ax; MC[c + 17] = ay; MC[c + 18] = az;
      if (old >= 0) {
        let near = tol, hit = -1;
        for (let q = 0; q < oCnt[old]; q++) {
          const o = old * 16 + q * 4, u = oPt[o] - ax, v = oPt[o + 1] - ay, w = oPt[o + 2] - az, d = u * u + v * v + w * w;
          if (d < near) { near = d; hit = o; }
        }
        if (hit >= 0) MC[c + 14] = oPt[hit + 3];
      }
    }
    gx /= cn; gy /= cn; gz /= cn;
    // Tangents built the same way every time, so last step's friction still applies.
    let tx, ty, tz;
    if (Math.abs(ny) < 0.8) { const l = Math.hypot(nx, nz); tx = nz / l; ty = 0; tz = -nx / l; }
    else { const l = Math.hypot(ny, nz); tx = 0; ty = nz / l; tz = -ny / l; }
    const sx = ny * tz - nz * ty, sy = nz * tx - nx * tz, sz = nx * ty - ny * tx;
    MF[f + 3] = tx; MF[f + 4] = ty; MF[f + 5] = tz;
    const ax = gx - P[a3], ay = gy - P[a3 + 1], az = gz - P[a3 + 2], bx = gx - P[b3], by = gy - P[b3 + 1], bz = gz - P[b3 + 2];
    MF[f + 30] = 1 / row(MF, f + 6, a, b, ax, ay, az, bx, by, bz, tx, ty, tz);
    MF[f + 31] = 1 / row(MF, f + 18, a, b, ax, ay, az, bx, by, bz, sx, sy, sz);
    let kt = 0;
    for (let s = 0; s < 2; s++) {
      const u = (s ? b : a) * 9;
      kt += nx * (IW[u] * nx + IW[u + 1] * ny + IW[u + 2] * nz) + ny * (IW[u + 3] * nx + IW[u + 4] * ny + IW[u + 5] * nz)
        + nz * (IW[u + 6] * nx + IW[u + 7] * ny + IW[u + 8] * nz);
    }
    MF[f + 32] = kt > 1e-12 ? 1 / kt : 0;
    let arm = 0;
    for (let k = 0; k < cn; k++) arm += Math.hypot(cp[k * 4] - gx, cp[k * 4 + 1] - gy, cp[k * 4 + 2] - gz);
    MF[f + 33] = mu;
    MF[f + 34] = mu * Math.max(arm / cn, 0.1 * MINH[ia]);
    for (let k = 0; k < 3; k++) MF[f + 35 + k] = old >= 0 ? oFr[old * 3 + k] : 0;
    REm[m] = fastest > 1 ? e : 0;
    if (old < 0 && fastest > 0.7) {
      noteImpact(ia, gx, gy, gz, -nx, -ny, -nz, fastest, surf);
      if (ib !== ST) noteImpact(ib, gx, gy, gz, nx, ny, nz, fastest, handles[ia].surface);
    }
    cn = 0;
  }
  // ---- solver ------------------------------------------------------------------------------------------------

  function push(M, o, a, b, nx, ny, nz, j) {
    const ia = IM[a / 3] * j, ib = IM[b / 3] * j;
    V[a] -= nx * ia; V[a + 1] -= ny * ia; V[a + 2] -= nz * ia;
    W[a] -= M[o + 3] * j; W[a + 1] -= M[o + 4] * j; W[a + 2] -= M[o + 5] * j;
    V[b] += nx * ib; V[b + 1] += ny * ib; V[b + 2] += nz * ib;
    W[b] += M[o + 9] * j; W[b + 1] += M[o + 10] * j; W[b + 2] += M[o + 11] * j;
  }

  function twist(m, f, j) {
    const nx = MF[f], ny = MF[f + 1], nz = MF[f + 2];
    let u = mA[m] * 9, w = mA[m] * 3;
    W[w] -= (IW[u] * nx + IW[u + 1] * ny + IW[u + 2] * nz) * j;
    W[w + 1] -= (IW[u + 3] * nx + IW[u + 4] * ny + IW[u + 5] * nz) * j;
    W[w + 2] -= (IW[u + 6] * nx + IW[u + 7] * ny + IW[u + 8] * nz) * j;
    u = mB[m] * 9; w = mB[m] * 3;
    W[w] += (IW[u] * nx + IW[u + 1] * ny + IW[u + 2] * nz) * j;
    W[w + 1] += (IW[u + 3] * nx + IW[u + 4] * ny + IW[u + 5] * nz) * j;
    W[w + 2] += (IW[u + 6] * nx + IW[u + 7] * ny + IW[u + 8] * nz) * j;
  }

  function warm() {
    for (let m = 0; m < nm; m++) {
      const f = m * F, a = mA[m] * 3, b = mB[m] * 3, nx = MF[f], ny = MF[f + 1], nz = MF[f + 2];
      const tx = MF[f + 3], ty = MF[f + 4], tz = MF[f + 5];
      for (let k = 0; k < mCnt[m]; k++) { const c = (m * 4 + k) * C; push(MC, c, a, b, nx, ny, nz, MC[c + 14]); }
      push(MF, f + 6, a, b, tx, ty, tz, MF[f + 35]);
      push(MF, f + 18, a, b, ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx, MF[f + 36]);
      twist(m, f, MF[f + 37]);
    }
  }

  function solve(h, soft) {
    const omega = 2 * Math.PI * Math.min(30, 0.25 / h), s1 = 20 + h * omega, s2 = h * omega * s1, s3 = 1 / (1 + s2);
    const rate = omega / s1, sm = s2 * s3, si = s3;
    for (let m = 0; m < nm; m++) {
      const f = m * F, a = mA[m] * 3, b = mB[m] * 3, ia = IM[mA[m]], ib = IM[mB[m]];
      const nx = MF[f], ny = MF[f + 1], nz = MF[f + 2];
      let vax = V[a], vay = V[a + 1], vaz = V[a + 2], wax = W[a], way = W[a + 1], waz = W[a + 2];
      let vbx = V[b], vby = V[b + 1], vbz = V[b + 2], wbx = W[b], wby = W[b + 1], wbz = W[b + 2];
      const dx = DP[b] - DP[a], dy = DP[b + 1] - DP[a + 1], dz = DP[b + 2] - DP[a + 2];
      let total = 0;
      for (let k = 0, c = m * 4 * C; k < mCnt[m]; k++, c += C) {
        const x = MC[c], y = MC[c + 1], z = MC[c + 2], u = MC[c + 6], v = MC[c + 7], w = MC[c + 8];
        const sep = MC[c + 13] + SLOP + nx * dx + ny * dy + nz * dz + u * DT[b] + v * DT[b + 1] + w * DT[b + 2]
          - x * DT[a] - y * DT[a + 1] - z * DT[a + 2];
        const vn = nx * (vbx - vax) + ny * (vby - vay) + nz * (vbz - vaz) + u * wbx + v * wby + w * wbz - x * wax - y * way - z * waz;
        const was = MC[c + 14];
        let j;
        if (sep > 0) j = -MC[c + 12] * (vn + sep / h);
        else if (soft) j = -MC[c + 12] * sm * (vn + Math.max(rate * sep, -PUSH_OUT)) - si * was;
        else j = -MC[c + 12] * vn;
        const now = Math.max(was + j, 0);
        j = now - was;
        MC[c + 14] = now;
        if (now > MC[c + 19]) MC[c + 19] = now;
        total += now;
        const ja = ia * j, jb = ib * j;
        vax -= nx * ja; vay -= ny * ja; vaz -= nz * ja; wax -= MC[c + 3] * j; way -= MC[c + 4] * j; waz -= MC[c + 5] * j;
        vbx += nx * jb; vby += ny * jb; vbz += nz * jb; wbx += MC[c + 9] * j; wby += MC[c + 10] * j; wbz += MC[c + 11] * j;
      }
      // Friction for the whole patch, limited by the total load: twist first, then slide along both tangents.
      const lt = MF[f + 34] * total;
      let was = MF[f + 37], now = was - MF[f + 32] * (nx * (wbx - wax) + ny * (wby - way) + nz * (wbz - waz));
      now = now > lt ? lt : now < -lt ? -lt : now;
      MF[f + 37] = now;
      const jt = now - was;
      if (jt !== 0) {
        let u = mA[m] * 9;
        wax -= (IW[u] * nx + IW[u + 1] * ny + IW[u + 2] * nz) * jt;
        way -= (IW[u + 3] * nx + IW[u + 4] * ny + IW[u + 5] * nz) * jt;
        waz -= (IW[u + 6] * nx + IW[u + 7] * ny + IW[u + 8] * nz) * jt;
        u = mB[m] * 9;
        wbx += (IW[u] * nx + IW[u + 1] * ny + IW[u + 2] * nz) * jt;
        wby += (IW[u + 3] * nx + IW[u + 4] * ny + IW[u + 5] * nz) * jt;
        wbz += (IW[u + 6] * nx + IW[u + 7] * ny + IW[u + 8] * nz) * jt;
      }
      const tx = MF[f + 3], ty = MF[f + 4], tz = MF[f + 5];
      const sx = ny * tz - nz * ty, sy = nz * tx - nx * tz, sz = nx * ty - ny * tx;
      const o = f + 6, q = f + 18;
      const v1 = tx * (vbx - vax) + ty * (vby - vay) + tz * (vbz - vaz)
        + MF[o + 6] * wbx + MF[o + 7] * wby + MF[o + 8] * wbz - MF[o] * wax - MF[o + 1] * way - MF[o + 2] * waz;
      const v2 = sx * (vbx - vax) + sy * (vby - vay) + sz * (vbz - vaz)
        + MF[q + 6] * wbx + MF[q + 7] * wby + MF[q + 8] * wbz - MF[q] * wax - MF[q + 1] * way - MF[q + 2] * waz;
      let j1 = MF[f + 35] - MF[f + 30] * v1, j2 = MF[f + 36] - MF[f + 31] * v2;
      const lim = MF[f + 33] * total, len = Math.sqrt(j1 * j1 + j2 * j2);
      if (len > lim) { const s = lim / len; j1 *= s; j2 *= s; }
      was = MF[f + 35]; MF[f + 35] = j1; j1 -= was;
      was = MF[f + 36]; MF[f + 36] = j2; j2 -= was;
      const fx = tx * j1 + sx * j2, fy = ty * j1 + sy * j2, fz = tz * j1 + sz * j2;
      V[a] = vax - fx * ia; V[a + 1] = vay - fy * ia; V[a + 2] = vaz - fz * ia;
      V[b] = vbx + fx * ib; V[b + 1] = vby + fy * ib; V[b + 2] = vbz + fz * ib;
      W[a] = wax - MF[o + 3] * j1 - MF[q + 3] * j2; W[a + 1] = way - MF[o + 4] * j1 - MF[q + 4] * j2; W[a + 2] = waz - MF[o + 5] * j1 - MF[q + 5] * j2;
      W[b] = wbx + MF[o + 9] * j1 + MF[q + 9] * j2; W[b + 1] = wby + MF[o + 10] * j1 + MF[q + 10] * j2; W[b + 2] = wbz + MF[o + 11] * j1 + MF[q + 11] * j2;
    }
  }

  function bounce() {
    for (let m = 0; m < nm; m++) {
      if (!REm[m]) continue;
      const a = mA[m] * 3, b = mB[m] * 3, f = m * F, nx = MF[f], ny = MF[f + 1], nz = MF[f + 2];
      for (let k = 0; k < mCnt[m]; k++) {
        const c = (m * 4 + k) * C;
        if (MC[c + 15] > -1 || MC[c + 19] === 0) continue;
        const vn = nx * (V[b] - V[a]) + ny * (V[b + 1] - V[a + 1]) + nz * (V[b + 2] - V[a + 2])
          + MC[c + 6] * W[b] + MC[c + 7] * W[b + 1] + MC[c + 8] * W[b + 2] - MC[c] * W[a] - MC[c + 1] * W[a + 1] - MC[c + 2] * W[a + 2];
        const j = Math.max(-MC[c + 12] * (vn + REm[m] * MC[c + 15]), -MC[c + 14]);
        MC[c + 14] += j;
        push(MC, c, a, b, nx, ny, nz, j);
      }
    }
  }

  // ---- step --------------------------------------------------------------------------------------------------

  /** Moves a fast body to its first hit and reflects it there, so thin walls hold against any speed. */
  function sweep(i, dt) {
    const p = i * 3, r = 0.6 * MINH[i];
    for (let k = 0; k < 3; k++) {
      const sp = Math.hypot(V[p], V[p + 1], V[p + 2]);
      if (sp * dt < 0.6 * MINH[i]) return;
      const dx = V[p] / sp, dy = V[p + 1] / sp, dz = V[p + 2] / sp;
      if (!grid.cast(P[p], P[p + 1], P[p + 1], P[p + 2], r, dx, dy, dz, sp * dt + 0.4 * MINH[i])) return;
      const h = grid.hit, go = Math.max(0, h.t - 0.01);
      if (k === 2) { V[p] = V[p + 1] = V[p + 2] = 0; return; }
      P[p] += dx * go; P[p + 1] += dy * go; P[p + 2] += dz * go;
      const vn = V[p] * h.nx + V[p + 1] * h.ny + V[p + 2] * h.nz, e = RE[i];
      noteImpact(i, h.px, h.py, h.pz, h.nx, h.ny, h.nz, -vn, h.proxy.surface);
      const tx = V[p] - vn * h.nx, ty = V[p + 1] - vn * h.ny, tz = V[p + 2] - vn * h.nz;
      const grip = Math.min(0.5, (MU[i] * (1 + e) * -vn) / (Math.hypot(tx, ty, tz) + 1e-6));
      // Friction at the hit turns part of the slide into tumble.
      const spin = (grip * 0.8) / Math.max(RAD[i], 0.03);
      W[p] += (h.ny * tz - h.nz * ty) * spin; W[p + 1] += (h.nz * tx - h.nx * tz) * spin; W[p + 2] += (h.nx * ty - h.ny * tx) * spin;
      const w = Math.hypot(W[p], W[p + 1], W[p + 2]);
      if (w > 30) { W[p] *= 30 / w; W[p + 1] *= 30 / w; W[p + 2] *= 30 / w; }
      V[p] = tx * (1 - grip) - e * vn * h.nx; V[p + 1] = ty * (1 - grip) - e * vn * h.ny; V[p + 2] = tz * (1 - grip) - e * vn * h.nz;
    }
  }

  const root = (i) => { while (ROOT[i] !== i) i = ROOT[i] = ROOT[ROOT[i]]; return i; };

  function collide() {
    nm = 0; cn = 0;
    for (let k = 1; k < sorted; k++) {
      const i = order[k], x = BB[i * 6];
      let j = k - 1;
      while (j >= 0 && BB[order[j] * 6] > x) { order[j + 1] = order[j]; j--; }
      order[j + 1] = i;
    }
    let np = 0;
    for (let k = 0; k < sorted; k++) {
      const a = order[k], end = BB[a * 6 + 3];
      if (!PAIRS[a]) continue;
      for (let l = k + 1; l < sorted; l++) {
        const b = order[l];
        if (BB[b * 6] > end) break;
        if (!PAIRS[b] || !(AWAKE[a] | AWAKE[b]) || !overlap(a, b) || np >= MAXM) continue;
        if (AWAKE[a] !== AWAKE[b]) {
          // Only something with real momentum disturbs a settled pile.
          const s = AWAKE[a] ? b : a, m = AWAKE[a] ? a : b, v = m * 3;
          const speed = Math.hypot(V[v], V[v + 1], V[v + 2]);
          if (speed > 0.4 && speed * IM[s] > 0.06 * IM[m]) wake(s);
        }
        pairs[np * 2] = Math.min(a, b);
        pairs[np++ * 2 + 1] = Math.max(a, b);
      }
    }
    for (let k = 0; k < np; k++) {
      let a = pairs[k * 2], b = pairs[k * 2 + 1];
      if (BALL[a] && !BALL[b]) { const t = a; a = b; b = t; }
      if (BALL[a]) ballBall(a, b); else if (BALL[b]) boxBall(a, b); else boxBox(a, b);
      if (cn) addManifold(a, b, a * 1048576 + b, Math.sqrt(MU[a] * MU[b]), Math.max(RE[a], RE[b]), handles[b].surface);
    }
    for (let k = 0; k < sorted; k++) {
      const i = order[k], b = i * 6;
      if (!AWAKE[i]) continue;
      const n = grid.query(BB[b], BB[b + 1], BB[b + 2], BB[b + 3], BB[b + 4], BB[b + 5]);
      for (let q = 0; q < n; q++) {
        const p = grid.found[q];
        if (BALL[i]) ballStatic(i, p); else if (p.ramp) boxRamp(i, p); else { loadStatic(p); boxBox(i, ST); }
        if (cn) addManifold(i, ST, i * 1048576 + 524288 + (p.id & 0x7ffff), Math.sqrt(MU[i] * (SURFACE[p.surface]?.mu ?? 0.6)), RE[i], p.surface);
      }
    }
  }

  function remember() {
    hKey.fill(-1);
    no = nm;
    for (let m = 0; m < nm; m++) {
      let h = (mKey[m] * 40503) & (HASH - 1);
      while (hKey[h] !== -1) h = (h + 1) & (HASH - 1);
      hKey[h] = mKey[m]; hVal[h] = m;
      oCnt[m] = mCnt[m];
      for (let k = 0; k < mCnt[m]; k++) {
        const c = (m * 4 + k) * C, o = m * 16 + k * 4;
        oPt[o] = MC[c + 16]; oPt[o + 1] = MC[c + 17]; oPt[o + 2] = MC[c + 18]; oPt[o + 3] = MC[c + 14];
      }
      for (let k = 0; k < 3; k++) oFr[m * 3 + k] = MF[m * F + 35 + k];
    }
  }

  function settle(dt) {
    for (let k = 0; k < sorted; k++) { const i = order[k]; ROOT[i] = i; CALM[i] = Infinity; }
    for (let m = 0; m < nm; m++) {
      if (mA[m] === ST || mB[m] === ST) continue;
      const a = root(mA[m]), b = root(mB[m]);
      if (a !== b) ROOT[a] = b;
    }
    for (let k = 0; k < sorted; k++) {
      const i = order[k], p = i * 3;
      if (!AWAKE[i]) continue;
      const v = V[p] * V[p] + V[p + 1] * V[p + 1] + V[p + 2] * V[p + 2], w = W[p] * W[p] + W[p + 1] * W[p + 1] + W[p + 2] * W[p + 2];
      REST[i] = v < SLEEP_V * SLEEP_V && w < SLEEP_W * SLEEP_W ? REST[i] + dt : 0;
      const r = root(i);
      if (REST[i] < CALM[r]) CALM[r] = REST[i];
    }
    const base = isleId;
    isleId += CAP;
    for (let k = 0; k < sorted; k++) {
      const i = order[k], p = i * 3;
      if (!AWAKE[i] || CALM[root(i)] < SLEEP_T || stats.insomnia) continue;
      AWAKE[i] = 0;
      ISLE[i] = base + root(i);
      V[p] = V[p + 1] = V[p + 2] = W[p] = W[p + 1] = W[p + 2] = 0;
    }
    if (isleId > 1e9) isleId = 1;
  }

  function free(i) {
    if (!ALIVE[i]) return;
    const h = handles[i];
    AWAKE[i] = 1;                                  // so wake() below only spreads to the neighbours
    for (let k = 0; k < sorted; k++) { const b = order[k]; if (b !== i && !AWAKE[b] && overlap(i, b)) wake(b); }
    ALIVE[i] = AWAKE[i] = 0;
    handles[i] = null;
    let j = 0;
    for (let k = 0; k < sorted; k++) if (order[k] !== i) order[j++] = order[k];
    sorted = j;
    count--;
    h.alive = false;
    if (h.instanced) { hideM.makeScale(0, 0, 0); h.mesh.setMatrixAt(h.index, hideM); h.mesh.instanceMatrix.needsUpdate = true; }
    else if (h.mesh && h.ownsMesh) h.mesh.removeFromParent();
    h.onExpire?.(h);
  }

  const hideM = new THREE.Matrix4(), dm = new THREE.Matrix4(), dp = new THREE.Vector3(), dq = new THREE.Quaternion(), ds = new THREE.Vector3();

  class Body {
    constructor(o, i) {
      Object.assign(this, {
        id: i, alive: true, mesh: null, index: -1, instanced: false, ownsMesh: true, offset: null, scale: null,
        surface: o.surface || 'stone', onImpact: o.onImpact || null, onExpire: o.onExpire || null, user: o.user,
      });
    }
    get sleeping() { return !AWAKE[this.id]; }
    get mass() { return 1 / IM[this.id]; }
    position(out) { const p = this.id * 3; return out.set(P[p], P[p + 1], P[p + 2]); }
    quaternion(out) { const q = this.id * 4; return out.set(Q[q], Q[q + 1], Q[q + 2], Q[q + 3]); }
    velocity(out) { const p = this.id * 3; return out.set(V[p], V[p + 1], V[p + 2]); }
    angularVelocity(out) { const p = this.id * 3; return out.set(W[p], W[p + 1], W[p + 2]); }
    /** Impulse in newton seconds, at a world point (default: the centre). */
    applyImpulse(j, point) {
      if (!this.alive) return;
      const i = this.id, p = i * 3;
      wake(i);
      V[p] += j.x * IM[i]; V[p + 1] += j.y * IM[i]; V[p + 2] += j.z * IM[i];
      if (point) torque(i, point.x - P[p], point.y - P[p + 1], point.z - P[p + 2], j.x, j.y, j.z);
    }
    remove() { if (this.alive) free(this.id); }
  }

  function torque(i, rx, ry, rz, jx, jy, jz) {
    const x = ry * jz - rz * jy, y = rz * jx - rx * jz, z = rx * jy - ry * jx, u = i * 9, p = i * 3;
    W[p] += IW[u] * x + IW[u + 1] * y + IW[u + 2] * z;
    W[p + 1] += IW[u + 3] * x + IW[u + 4] * y + IW[u + 5] * z;
    W[p + 2] += IW[u + 6] * x + IW[u + 7] * y + IW[u + 8] * z;
    const w = Math.hypot(W[p], W[p + 1], W[p + 2]);
    if (w > 30) { W[p] *= 30 / w; W[p + 1] *= 30 / w; W[p + 2] *= 30 / w; }
  }

  return {
    handles, stats, P, V, W, Q, U, H, IM, BALL, ALIVE, AWAKE, BB, RAD, order, wake, wakeBox, torque,
    get count() { return count; },
    get sorted() { return sorted; },

    add(o) {
      let i = -1;
      if (count < CAP) { for (i = 0; ALIVE[i]; i++); } else {
        // Full: reuse the oldest body, asleep ones first.
        let best = Infinity;
        for (let k = 0; k < CAP; k++) {
          const score = handles[k].born + (AWAKE[k] ? 1e9 : 0);
          if (score < best) { best = score; i = k; }
        }
        free(i);
      }
      const h = new Body(o, i), p = i * 3, q = i * 4, sh = o.shape || {}, surf = SURFACE[h.surface] || SURFACE.stone;
      h.born = born++;
      BALL[i] = sh.type === 'sphere' ? 1 : 0;
      let hx, hy, hz;
      h.offset = o.offset || null;
      if (BALL[i]) hx = hy = hz = Math.max(sh.radius, 0.01);
      else if (sh.type === 'capsule' || sh.type === 'cylinder') { hx = hz = sh.radius * 0.88; hy = sh.half + (sh.type === 'capsule' ? sh.radius : 0); }
      else if (sh.type === 'convex') {
        const g = sh.geometry, box = g ? (g.boundingBox || (g.computeBoundingBox(), g.boundingBox)) : new THREE.Box3().setFromPoints(sh.points);
        const s = o.scale || { x: 1, y: 1, z: 1 }, fit = 0.44;     // a little inside the bounds, as chunks are not full boxes
        hx = (box.max.x - box.min.x) * fit * s.x; hy = (box.max.y - box.min.y) * fit * s.y; hz = (box.max.z - box.min.z) * fit * s.z;
        if (!h.offset) h.offset = box.getCenter(new THREE.Vector3()).multiply(s).negate();
      } else { const b = sh.half || { x: 0.1, y: 0.1, z: 0.1 }; hx = b.x ?? b[0]; hy = b.y ?? b[1]; hz = b.z ?? b[2]; }
      hx = Math.max(hx, 0.008); hy = Math.max(hy, 0.008); hz = Math.max(hz, 0.008);
      H[p] = hx; H[p + 1] = hy; H[p + 2] = hz;
      MINH[i] = Math.min(hx, hy, hz);
      RAD[i] = BALL[i] ? hx : Math.hypot(hx, hy, hz);
      const mass = o.mass || 1;
      IM[i] = 1 / mass;
      // Slivers get the inertia of something thicker; real values make them spin out of control.
      const lo = 0.35 * Math.max(hx, hy, hz), ix = Math.max(hx, lo), iy = Math.max(hy, lo), iz = Math.max(hz, lo);
      II[p] = BALL[i] ? 2.5 / (mass * hx * hx) : 3 / (mass * (iy * iy + iz * iz));
      II[p + 1] = BALL[i] ? II[p] : 3 / (mass * (ix * ix + iz * iz));
      II[p + 2] = BALL[i] ? II[p] : 3 / (mass * (ix * ix + iy * iy));
      MU[i] = o.friction ?? surf.mu; RE[i] = o.restitution ?? surf.e;
      P[p] = o.pos.x; P[p + 1] = o.pos.y; P[p + 2] = o.pos.z;
      Q[q] = o.quat?.x ?? 0; Q[q + 1] = o.quat?.y ?? 0; Q[q + 2] = o.quat?.z ?? 0; Q[q + 3] = o.quat?.w ?? 1;
      V[p] = o.vel?.x ?? 0; V[p + 1] = o.vel?.y ?? 0; V[p + 2] = o.vel?.z ?? 0;
      W[p] = o.angVel?.x ?? 0; W[p + 1] = o.angVel?.y ?? 0; W[p + 2] = o.angVel?.z ?? 0;
      for (let k = 0; k < 3; k++) P0[p + k] = P[p + k];
      for (let k = 0; k < 4; k++) Q0[q + k] = Q[q + k];
      LIFE[i] = o.life > 0 ? o.life : Infinity;
      PAIRS[i] = (o.collideBodies ?? MINH[i] > 0.02) ? 1 : 0;       // shells ignore each other unless asked
      ALIVE[i] = AWAKE[i] = DIRTY[i] = 1;
      REST[i] = HUSH[i] = 0;
      ISLE[i] = -i - 1;
      const t = o.mesh;
      if (t) {
        h.instanced = !t.isObject3D && !!t.mesh;
        h.mesh = h.instanced ? t.mesh : t;
        h.index = h.instanced ? t.index : -1;
        h.ownsMesh = o.removeMesh !== false;
        h.scale = o.scale ? new THREE.Vector3(o.scale.x, o.scale.y, o.scale.z) : h.instanced ? new THREE.Vector3(1, 1, 1) : h.mesh.scale.clone();
      }
      handles[i] = h;
      refresh(i);
      order[sorted++] = i;
      count++;
      return h;
    },

    clear() { for (let i = 0; i < CAP; i++) if (ALIVE[i]) { handles[i].onExpire = null; free(i); } },

    step(dt) {
      const h = dt / SUB;
      nh = 0;
      stats.active = 0;
      for (let i = 0; i < CAP; i++) {
        if (!ALIVE[i]) continue;
        if ((LIFE[i] -= dt) <= 0 || P[i * 3 + 1] < -40) { free(i); continue; }
        if (HUSH[i] > 0) HUSH[i] -= dt;
        if (!AWAKE[i]) continue;
        stats.active++;
        const p = i * 3, q = i * 4;
        P0[p] = P[p]; P0[p + 1] = P[p + 1]; P0[p + 2] = P[p + 2];
        Q0[q] = Q[q]; Q0[q + 1] = Q[q + 1]; Q0[q + 2] = Q[q + 2]; Q0[q + 3] = Q[q + 3];
        DP[p] = DP[p + 1] = DP[p + 2] = DT[p] = DT[p + 1] = DT[p + 2] = 0;
        sweep(i, dt);
        refresh(i);
        DIRTY[i] = 1;
      }
      collide();
      const dv = Math.exp(-0.06 * h), dw = Math.exp(-0.7 * h);
      for (let s = 0; s < SUB; s++) {
        for (let k = 0; k < sorted; k++) {
          const i = order[k], p = i * 3;
          if (!AWAKE[i]) continue;
          V[p] *= dv; V[p + 1] = V[p + 1] * dv - gravity * h; V[p + 2] *= dv;
          W[p] *= dw; W[p + 1] *= dw; W[p + 2] *= dw;
        }
        warm();
        solve(h, true);
        for (let k = 0; k < sorted; k++) {
          const i = order[k], p = i * 3, q = i * 4;
          if (!AWAKE[i]) continue;
          for (let c = 0; c < 3; c++) {
            const mv = V[p + c] * h;
            P[p + c] += mv; DP[p + c] += mv; DT[p + c] += W[p + c] * h;
          }
          const x = Q[q], y = Q[q + 1], z = Q[q + 2], w = Q[q + 3], e = 0.5 * h, a = W[p] * e, b = W[p + 1] * e, c = W[p + 2] * e;
          const nx = x + a * w + b * z - c * y, ny = y + b * w + c * x - a * z, nz = z + c * w + a * y - b * x, nw = w - a * x - b * y - c * z;
          const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
          Q[q] = nx * l; Q[q + 1] = ny * l; Q[q + 2] = nz * l; Q[q + 3] = nw * l;
        }
        solve(h, false);
      }
      bounce();
      remember();
      settle(dt);
      stats.manifolds = nm;
      for (let k = 0; k < nh; k++) {
        const b = handles[hitId[k]], o = k * 7;
        if (!b) continue;
        report.body = b; report.speed = hits[o + 6]; report.surface = hitSurf[k];
        report.point.set(hits[o], hits[o + 1], hits[o + 2]);
        report.normal.set(hits[o + 3], hits[o + 4], hits[o + 5]);
        b.onImpact(report);
      }
    },

    /** Writes interpolated transforms. Sleeping bodies are written once and then left alone. */
    draw(alpha) {
      for (let i = 0; i < CAP; i++) {
        const fading = LIFE[i] < 0.5;
        if (!ALIVE[i] || !(DIRTY[i] || fading)) continue;
        const b = handles[i], p = i * 3, q = i * 4;
        const t = AWAKE[i] ? alpha : 1;
        if (!AWAKE[i]) DIRTY[i] = 0;
        if (!b.mesh) continue;
        const s = Q0[q] * Q[q] + Q0[q + 1] * Q[q + 1] + Q0[q + 2] * Q[q + 2] + Q0[q + 3] * Q[q + 3] < 0 ? -1 : 1, u = 1 - t;
        dq.set(Q0[q] * u + Q[q] * t * s, Q0[q + 1] * u + Q[q + 1] * t * s, Q0[q + 2] * u + Q[q + 2] * t * s, Q0[q + 3] * u + Q[q + 3] * t * s).normalize();
        ds.copy(b.scale);
        const k = fading ? Math.max(LIFE[i] * 2, 0.001) : 1;
        if (fading) ds.multiplyScalar(k);
        if (b.offset) dp.copy(b.offset).multiplyScalar(k).applyQuaternion(dq); else dp.set(0, 0, 0);
        dp.x += P0[p] * u + P[p] * t; dp.y += P0[p + 1] * u + P[p + 1] * t - (1 - k) * MINH[i]; dp.z += P0[p + 2] * u + P[p + 2] * t;
        if (b.instanced) {
          b.mesh.setMatrixAt(b.index, dm.compose(dp, dq, ds));
          b.mesh.instanceMatrix.needsUpdate = true;
        } else { b.mesh.position.copy(dp); b.mesh.quaternion.copy(dq); b.mesh.scale.copy(ds); }
      }
    },

    /** Kinetic plus potential energy, for tests. */
    energy() {
      let e = 0;
      for (let i = 0; i < CAP; i++) {
        if (!ALIVE[i]) continue;
        const p = i * 3, u = i * 9, m = 1 / IM[i];
        e += m * (gravity * P[p + 1] + 0.5 * (V[p] ** 2 + V[p + 1] ** 2 + V[p + 2] ** 2));
        for (let k = 0; k < 3; k++) {
          const w = W[p] * U[u + k * 3] + W[p + 1] * U[u + k * 3 + 1] + W[p + 2] * U[u + k * 3 + 2];
          e += (0.5 * w * w) / II[p + k];
        }
      }
      return e;
    },
  };
}
