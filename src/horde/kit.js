/**
 * Hard-surface modelling kit for fortifications and the Press.
 *
 * A Blueprint is a list of parts. Compiling merges them into one geometry per material and remembers the vertex
 * range of each part, so an instance can assemble, buckle and collapse part by part on the CPU. Work happens only
 * while something is moving; a standing fortification costs its draw calls and nothing else.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3(), _n = new THREE.Vector3();
const _pivot = new THREE.Vector3();

/** Small deterministic noise for tint and dents, so every build of a model is identical. */
const hash = (x, y, z) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
};
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - ix), v = f(y - iy), w = f(z - iz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash(ix, iy, iz), hash(ix + 1, iy, iz), u), l(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), u), v),
    l(l(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), u), l(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), u), v), w);
}

const edgeTag = (geo, fn) => {
  const n = geo.attributes.normal, e = new Float32Array(n.count);
  for (let i = 0; i < n.count; i++) e[i] = fn(i, n);
  geo.setAttribute('edge', new THREE.BufferAttribute(e, 1));
  return geo;
};

/** Box with a real chamfer. `edge` marks chamfer vertices, which later become worn bare metal. */
export function box(w, h, d, bevel = 0.012, seg = 1) {
  const b = Math.min(bevel, w * 0.45, h * 0.45, d * 0.45);
  const g = new THREE.BoxGeometry(w, h, d, 2 * seg + 1, 2 * seg + 1, 2 * seg + 1).toNonIndexed();
  const pos = g.attributes.position, nor = g.attributes.normal, half = [w / 2, h / 2, d / 2];
  const lines = half.map((H) => {
    const out = [];
    for (let i = 0; i <= 2 * seg + 1; i++) out.push(i <= seg ? -H + (b * i) / seg : H - (b * (2 * seg + 1 - i)) / seg);
    return out;
  });
  const p = [0, 0, 0], c = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    for (let k = 0; k < 3; k++) {
      const N = 2 * seg + 1, idx = Math.round(((pos.getComponent(i, k) / (half[k] * 2)) + 0.5) * N);
      p[k] = lines[k][idx];
      c[k] = Math.max(-half[k] + b, Math.min(half[k] - b, p[k]));
    }
    _n.set(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
    // Interior face points lie b outside the core along one axis only; edges and corners along two or three.
    if (_n.lengthSq() > 1e-12) _n.normalize(); else _n.fromBufferAttribute(nor, i);
    pos.setXYZ(i, c[0] + _n.x * b, c[1] + _n.y * b, c[2] + _n.z * b);
    nor.setXYZ(i, _n.x, _n.y, _n.z);
  }
  return edgeTag(g, (i, n) => (Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))) < 0.97 ? 1 : 0));
}

/**
 * Lathe from [radius, y] pairs, listed bottom to top along the outside; a third value of 1 marks a worn edge.
 * Gentle bends in the profile shade smoothly and sharp ones (over about 32 degrees) stay crisp. Few-sided lathes
 * are treated as prisms and get flat sides.
 */
export function lathe(points, seg = 28, arc = Math.PI * 2) {
  const n = points.length - 1, flat = seg <= 6, pos = [], nor = [], edge = [];
  const N = [];
  for (let i = 0; i < n; i++) {
    const dr = points[i + 1][0] - points[i][0], dy = points[i + 1][1] - points[i][1], l = Math.hypot(dr, dy) || 1;
    N.push([dy / l, -dr / l]);
  }
  const blend = (i, j) => {
    if (j < 0 || j >= n || N[i][0] * N[j][0] + N[i][1] * N[j][1] < 0.85) return N[i];
    const x = N[i][0] + N[j][0], y = N[i][1] + N[j][1], l = Math.hypot(x, y);
    return [x / l, y / l];
  };
  for (let i = 0; i < n; i++) {
    const p = points[i], q = points[i + 1], np = blend(i, i - 1), nq = blend(i, i + 1);
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * arc, a1 = ((k + 1) / seg) * arc, am = (a0 + a1) / 2;
      const put = (pt, nn, a) => {
        const b = flat ? am : a;
        pos.push(pt[0] * Math.sin(a), pt[1], pt[0] * Math.cos(a));
        nor.push(nn[0] * Math.sin(b), nn[1], nn[0] * Math.cos(b));
        edge.push(pt[2] || 0);
      };
      if (p[0] > 1e-6) { put(p, np, a0); put(p, np, a1); put(q, nq, a1); }
      if (q[0] > 1e-6) { put(p, np, a0); put(q, nq, a1); put(q, nq, a0); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1));
  return g;
}
/** Closed cylinder along Y with chamfered rims. */
export const rod = (r, h, seg = 18, b = Math.min(0.01, r * 0.3)) => lathe(
  [[0, -h / 2], [r - b, -h / 2, 1], [r, -h / 2 + b, 1], [r, h / 2 - b, 1], [r - b, h / 2, 1], [0, h / 2]], seg);

export const ringTube = (r, t, seg = 40, side = 10, arc = Math.PI * 2) =>
  edgeTag(new THREE.TorusGeometry(r, t, side, seg, arc).toNonIndexed(), () => 0);

/** Hose, pipe or cable through points. */
export function tube(points, r, seg = 24, side = 9) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return edgeTag(new THREE.TubeGeometry(c, seg, r, side).toNonIndexed(), () => 0);
}

/** Plate cut from an outline of [x, y] points, bevelled, centred on z. `holes` are lists of points. */
export function plate(outline, thick, bevel = 0.008, holes = []) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, thick - bevel * 2), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel,
    bevelSegments: 1, steps: 1, bevelOffset: -bevel,
  });
  g.translate(0, 0, -thick / 2 + bevel);
  return edgeTag(g, (i, n) => { const z = Math.abs(n.getZ(i)); return z > 0.2 && z < 0.95 ? 1 : 0; });
}

/** Rivet or bolt head pointing along +Y, base at y = 0. */
export const rivet = (r = 0.018) => lathe([[r, 0], [r * 0.92, r * 0.35], [r * 0.6, r * 0.7, 1], [0, r * 0.82, 1]], 9);
export const hexBolt = (r = 0.024) => lathe(
  [[r * 1.35, 0], [r * 1.35, r * 0.18, 1], [r, r * 0.18], [r, r * 0.75, 1], [r * 0.8, r * 0.9, 1], [0, r * 0.9]], 6);

/** Filled canvas sack: a box pushed out and sagged with noise. */
export function sack(w, h, d, seed = 0) {
  const g = new THREE.BoxGeometry(w, h, d, 14, 7, 9).toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const u = (_v.x / w) * 2, v = (_v.y / h) * 2, t = (_v.z / d) * 2;
    // Superellipsoid rounding, pinched at the tied ends.
    const k = 1 / (Math.abs(u) ** 4 + Math.abs(v) ** 4 + Math.abs(t) ** 4 + 1e-6) ** 0.25;
    const m = Math.min(1, k), pinch = 1 - 0.22 * Math.abs(u) ** 5;
    const wrinkle = (vnoise(_v.x * 16 + seed, _v.y * 30, _v.z * 14) - 0.5) * 0.026;
    _v.multiplyScalar(m);
    _v.y *= pinch * (1 - 0.1 * t * t);
    _v.z *= pinch;
    _n.copy(_v).normalize();
    _v.addScaledVector(_n, wrinkle);
    _v.y -= 0.02 * (1 - u * u);
    p.setXYZ(i, _v.x, _v.y, _v.z);
  }
  // Smooth normals: average the facets that share a position.
  g.computeVertexNormals();
  const n = g.attributes.normal, sum = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let i = 0; i < p.count; i++) {
    const a = sum.get(key(i)) || sum.set(key(i), new THREE.Vector3()).get(key(i));
    a.add(_n.fromBufferAttribute(n, i));
  }
  for (let i = 0; i < p.count; i++) { _n.copy(sum.get(key(i))).normalize(); n.setXYZ(i, _n.x, _n.y, _n.z); }
  return edgeTag(g, () => 0);
}

/** Chain of links between two points with sag. */
export function chain(a, b, sag = 0.1, link = 0.05) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), n = Math.max(3, Math.round(A.distanceTo(B) / (link * 1.35)));
  const parts = [], prev = new THREE.Vector3(), at = new THREE.Vector3(), dir = new THREE.Vector3();
  const pt = (t, o) => o.lerpVectors(A, B, t).setY(A.y + (B.y - A.y) * t - sag * 4 * t * (1 - t));
  for (let i = 0; i < n; i++) {
    pt(i / n, prev); pt((i + 1) / n, at);
    dir.subVectors(at, prev).normalize();
    const g = ringTube(link * 0.5, link * 0.13, 12, 6);
    g.scale(1.45, 1, 1);
    g.rotateX(i % 2 ? Math.PI / 2 : 0);
    _q.setFromUnitVectors(_v.set(1, 0, 0), dir);
    g.applyQuaternion(_q);
    g.translate((prev.x + at.x) / 2, (prev.y + at.y) / 2, (prev.z + at.z) / 2);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

const at = (geo, pos, rot, scale) => {
  _e.set(...(rot || [0, 0, 0]));
  _m.compose(_p.set(...(pos || [0, 0, 0])), _q.setFromEuler(_e), scale ? _s.set(...scale) : _s.set(1, 1, 1));
  _s.set(1, 1, 1);
  return geo.applyMatrix4(_m);
};

/**
 * Collects parts. Options for each part:
 *   at, rot, scale   placement
 *   step             0 to 1, when it lands during the build animation
 *   from             offset it flies in from (default: drops from above)
 *   breaks           damage fraction (0 to 1) at which it comes loose; omit for parts that hold until the end
 *   shows            damage fraction at which a piece of litter or a crack appears; it is hidden before that
 *   grain            true for timber: the texture's grain follows the part's length along x
 *   wear             0 to 1 edge wear, tint multiplier `tint` [r, g, b]
 *
 * `turns` marks a model whose group rotates in play. Its broken parts vanish, because debris must not turn with it.
 */
export class Blueprint {
  constructor(name, { turns = false } = {}) { this.name = name; this.turns = turns; this.parts = []; }

  add(mat, geo, o = {}) {
    const g = at(Array.isArray(geo) ? mergeGeometries(geo) : geo, o.at, o.rot, o.scale);
    this.parts.push({
      mat, geo: g, step: o.step ?? 0.3, from: o.from || [0, 0.7, 0], breaks: o.breaks ?? 2, shows: o.shows || 0, turns: this.turns,
      wear: o.wear ?? 0.7, tint: o.tint || [1, 1, 1], grain: !!o.grain,
    });
    return this;
  }

  /** A row of fasteners at the points in `list`, all turned by `rot`. Each is a part of its own, so each falls alone. */
  bolts(mat, list, rot, o = {}, make = rivet, r = 0.018) {
    for (const p of list) this.add(mat, make(r), { step: 0.75, from: [0, 0.12, 0.25], ...o, at: p, rot });
    return this;
  }

  /** Pauses after each part, so a long compile can be spread over frames. */
  *compile() {
    const by = new Map();
    this.parts.forEach((p, i) => { if (!by.has(p.mat)) by.set(p.mat, []); by.get(p.mat).push([p, i]); });
    const out = [];
    for (const [mat, list] of by) {
      const ranges = [];
      let start = 0;
      for (const [p, i] of list) {
        finish(p);
        const count = p.geo.attributes.position.count;
        p.geo.computeBoundingBox();
        const bb = p.geo.boundingBox, size = bb.getSize(new THREE.Vector3());
        ranges.push({ start, count, i, pivot: bb.getCenter(new THREE.Vector3()), size, foot: bb.max.y < 0.09, small: size.length() < 0.16, rest: null, ...p, geo: undefined });
        start += count;
        yield;
      }
      out.push({ mat, geo: mergeGeometries(list.map(([p]) => p.geo)), ranges });
    }
    this.parts.length = 0;
    return out;
  }
}

/** Box-projected UVs in metres, and vertex colour for wear, grime and height-based damp. */
function finish(p) {
  const g = p.geo, pos = g.attributes.position, nor = g.attributes.normal, edge = g.attributes.edge;
  const uv = g.attributes.uv ? g.attributes.uv : new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    // Timber is drawn out along the board, so its char checks read as long splits in the grain.
    if (p.grain) uv.setXY(i, ay >= ax && ay >= az ? z : y, (ax > ay && ax > az ? z : x) * 0.3 + p.tint[0] * 3);
    else if (ay >= ax && ay >= az) uv.setXY(i, x, z); else if (ax >= az) uv.setXY(i, z, y); else uv.setXY(i, x, y);
    const macro = 0.78 + 0.34 * vnoise(x * 2.3 + 9, y * 2.3, z * 2.3);
    const damp = 0.62 + 0.38 * Math.min(1, Math.max(0, y) / 0.35);
    const under = nor.getY(i) < -0.4 ? 0.7 : 1;
    const chip = edge && edge.getX(i) > 0 ? 1 + 1.1 * p.wear * (0.35 + 0.65 * vnoise(x * 19, y * 19, z * 19)) : 1;
    const k = macro * damp * under * chip;
    col[i * 3] = k * p.tint[0]; col[i * 3 + 1] = k * p.tint[1]; col[i * 3 + 2] = k * p.tint[2];
  }
  g.setAttribute('uv', uv);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('edge');
  for (const name of ['uv1', 'tangent']) if (g.attributes[name]) g.deleteAttribute(name);
}

const ease = (t) => { const u = 1 - t; return 1 - u * u * u; };
const sat = (v) => Math.min(1, Math.max(0, v));
const UP = new THREE.Vector3(0, 1, 0);
const _r = new THREE.Quaternion(), _hinge = new THREE.Vector3();

/** How a dropped part lies: the turn that makes it flattest, and the height of its centre above the floor then. */
function restOf(P, R) {
  if (R.rest) return R.rest;
  const step = Math.max(1, Math.floor(R.count / 48));
  const span = (q, stride) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = R.start; i < R.start + R.count; i += stride) {
      const y = _v.set(P[i * 3] - R.pivot.x, P[i * 3 + 1] - R.pivot.y, P[i * 3 + 2] - R.pivot.z).applyQuaternion(q).y;
      if (y < lo) lo = y; if (y > hi) hi = y;
    }
    return [lo, hi];
  };
  const best = new THREE.Quaternion(), q = new THREE.Quaternion();
  let flat = Infinity;
  for (let a = 0; a < 12; a++) for (let c = 0; c < 12; c++) {
    q.setFromEuler(_e.set((a * Math.PI) / 12, 0, (c * Math.PI) / 12));
    const [lo, hi] = span(q, step);
    if (hi - lo < flat - 1e-4) { flat = hi - lo; best.copy(q); }
  }
  // A few long pieces end up propped on the heap, with one end on the floor.
  if (R.size.length() > 0.45 && hash(R.i, 3, 4) > 0.6) best.premultiply(q.setFromEuler(_e.set(0.16, 0, 0.2)));
  return (R.rest = { q: best, y: -span(best, 1)[0] });
}

/** A posed copy of a compiled blueprint. `floor` is the height of the ground in this group's own space. */
export class Assembly extends THREE.Group {
  constructor(compiled, materials, { live = true, shadow = true, floor = 0 } = {}) {
    super();
    this.floor = floor;
    this.scar = 0;
    this.layers_ = compiled.map(({ mat, geo, ranges }) => {
      const g = new THREE.BufferGeometry();
      for (const k of ['uv', 'color']) g.setAttribute(k, geo.attributes[k]);
      // Only position and normal change per instance; the rest is shared with the template.
      for (const k of ['position', 'normal']) g.setAttribute(k, live ? geo.attributes[k].clone() : geo.attributes[k]);
      // How burnt and battered it is, read by the material patch in createPalette.
      if (live) g.setAttribute('scar', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));
      g.boundingSphere = (geo.boundingSphere || (geo.computeBoundingSphere(), geo.boundingSphere)).clone();
      g.boundingSphere.radius += live ? 1.2 : 0;
      const mesh = new THREE.Mesh(g, materials(mat));
      mesh.castShadow = shadow && mat !== 'hot' && mat !== 'glass';
      mesh.receiveShadow = true;
      this.add(mesh);
      return { mesh, g, base: geo, ranges, lit: mat === 'hot' || mat === 'glass', pose: ranges.map(() => -1) };
    });
  }

  /**
   * @param build  0 to 1 assembly progress
   * @param damage 0 to 1; a part swings from one corner once its `breaks` is passed, and drops off a quarter later
   * @param wreck  0 to 1 collapse to the floor
   * @param lean   quaternion that tips the whole work about its foot, or null
   */
  pose(build, damage = 0, wreck = 0, lean = null) {
    const scar = wreck > 0 ? 1 : Math.round(damage * 20) / 20;
    if (scar !== this.scar) {
      this.scar = scar;
      for (const L of this.layers_) if (L.g.attributes.scar) { L.g.attributes.scar.array.fill(scar); L.g.attributes.scar.needsUpdate = true; }
    }
    for (const L of this.layers_) {
      // Lamps and hot tips go out with the wreck.
      if (L.lit) L.mesh.visible = wreck <= 0;
      let dirty = false;
      for (let r = 0; r < L.ranges.length; r++) {
        const R = L.ranges[r];
        const t = R.shows ? (damage >= R.shows && !(R.turns && wreck > 0) ? 1 : 0) : sat((build * 1.35 - R.step) / 0.35);
        const loose = sat((damage - R.breaks) / 0.08), drop = R.small ? loose : sat((damage - R.breaks - 0.25) / 0.08);
        const key = t + loose * 7 + drop * 50 + wreck * 400 + (lean ? scar * 60000 : 0);
        if (L.pose[r] === key) continue;
        L.pose[r] = key;
        dirty = true;
        this.#write(L, R, t, loose, drop, R.shows ? 0 : wreck, lean);
      }
      if (dirty) { L.g.attributes.position.needsUpdate = true; L.g.attributes.normal.needsUpdate = true; }
    }
  }

  #write(L, R, t, loose, drop, wreck, lean) {
    const src = L.base.attributes, dst = L.g.attributes, k = 1 - ease(t);
    const P = src.position.array, N = src.normal.array, p = dst.position.array, n = dst.normal.array;
    const a = hash(R.i, 1, 2) - 0.5, b = hash(R.i, 5, 3) - 0.5, c = hash(R.i, 7, 9) - 0.5;
    _pivot.set(R.pivot.x + R.from[0] * k, R.pivot.y + R.from[1] * k, R.pivot.z + R.from[2] * k);
    _q.setFromEuler(_e.set(a * 0.5 * k, b * 0.6 * k, c * 0.5 * k));
    if (loose > 0 && !R.small) {
      // Swings from one top corner.
      const side = c < 0 ? -1 : 1;
      _hinge.set(_pivot.x + side * R.size.x * 0.45, _pivot.y + R.size.y * 0.45, _pivot.z);
      _r.setFromEuler(_e.set(a * 0.5 * loose, b * 0.3 * loose, side * (0.16 + 0.5 * Math.abs(c)) * loose));
      _pivot.sub(_hinge).applyQuaternion(_r).add(_hinge);
      _q.premultiply(_r);
    }
    if (lean && !R.foot && !R.shows) { _pivot.applyQuaternion(lean); _q.premultiply(lean); }
    // Falling: parts let go one after another and speed up on the way down.
    const w = sat(wreck * 1.4 - 0.4 * (a + 0.5)), down = Math.max(R.turns ? 0 : drop * drop, w * w);
    if (down > 0) {
      const rest = restOf(P, R), dir = Math.atan2(R.pivot.z, R.pivot.x) + b * 1.4, far = (R.small ? 0.12 + 0.5 * (a + 0.5) : 0.08 + 0.34 * (a + 0.5)) * Math.sqrt(down);
      _pivot.x += Math.cos(dir) * far; _pivot.z += Math.sin(dir) * far;
      _pivot.y += (this.floor + rest.y - _pivot.y) * down;
      _q.slerp(_r.setFromAxisAngle(UP, b * 5).multiply(rest.q), Math.min(1, down * 1.3));
    }
    // Zero scale hides parts that have not arrived yet, and those that broke off a turning head.
    const s = t <= 0 || (R.turns && drop > 0) ? 0 : Math.min(1, 0.6 + t * 0.8);
    for (let i = R.start, e = R.start + R.count; i < e; i++) {
      const j = i * 3;
      _v.set(P[j] - R.pivot.x, P[j + 1] - R.pivot.y, P[j + 2] - R.pivot.z).multiplyScalar(s).applyQuaternion(_q).add(_pivot);
      _n.set(N[j], N[j + 1], N[j + 2]).applyQuaternion(_q);
      p[j] = _v.x; p[j + 1] = _v.y; p[j + 2] = _v.z;
      n[j] = _n.x; n[j + 1] = _n.y; n[j + 2] = _n.z;
    }
  }

  get triangles() { return this.layers_.reduce((s, L) => s + L.base.attributes.position.count / 3, 0); }

  release() {
    for (const L of this.layers_) L.g.dispose();
    this.removeFromParent();
  }
}

/** Fire and claw damage, drawn per pixel over any palette material from the `scar` attribute (0 sound, 1 wrecked). */
const SCAR_HEAD = /* glsl */`
varying float vScar; varying vec3 vScarP;
float scarH(vec3 p) { p = fract(p * 0.3183099 + 0.1) * 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float scarN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(scarH(i), scarH(i + vec3(1, 0, 0)), f.x), mix(scarH(i + vec3(0, 1, 0)), scarH(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(scarH(i + vec3(0, 0, 1)), scarH(i + vec3(1, 0, 1)), f.x), mix(scarH(i + vec3(0, 1, 1)), scarH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;
const SCAR_BODY = /* glsl */`
if (vScar > 0.01) {
  float fine = scarN(vScarP * 61.0), sn = scarN(vScarP * 3.4) * 0.5 + scarN(vScarP * 11.0) * 0.26 + scarN(vScarP * 31.0) * 0.14 + fine * 0.1;
  float sx = vScar * 0.66 + 0.1 - sn, soot = smoothstep(0.0, 0.1, sx), rim = smoothstep(-0.028, 0.0, sx) * (1.0 - soot);
  // Dents: broad hammered hollows, bumped from screen-space slopes.
  float dent = smoothstep(0.42, 0.75, scarN(vScarP * 8.0 + 5.0)) * smoothstep(0.1, 0.6, vScar) * 0.016;
  vec3 pX = dFdx(-vViewPosition), pY = dFdy(-vViewPosition), rX = cross(pY, normal), rY = cross(normal, pX);
  float det = dot(pX, rX) * faceDirection;
  normal = normalize(abs(det) * normal + sign(det) * (dFdx(dent) * rX + dFdy(dent) * rY));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.032, 0.016), rim * 0.65);
  // Soot darkens what is under it instead of hiding it, and is scratched through here and there.
  soot *= 1.0 - 0.55 * smoothstep(0.62, 0.8, scarN(vScarP * vec3(9.0, 70.0, 9.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.07 + vec3(0.0035) * (0.4 + fine), soot);
  roughnessFactor = mix(roughnessFactor, 0.78 + 0.2 * fine, max(soot, rim * 0.7));
  metalnessFactor *= 1.0 - 0.45 * soot;
  // The worst burns still glow along their edge.
  totalEmissiveRadiance += vec3(1.0, 0.2, 0.03) * rim * smoothstep(0.68, 0.9, vScar) * smoothstep(0.5, 0.7, scarN(vScarP * 5.0 + 9.0)) * 1.6;
}`;
function scarred(m) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = function hook(shader, r) {
    prev?.call(this, shader, r);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float scar; varying float vScar; varying vec3 vScarP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvScar = scar; vScarP = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${SCAR_HEAD}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SCAR_BODY}`);
  };
  m.customProgramCacheKey = () => `horde:${key}`;
  return m;
}

/**
 * Materials for the kit. Uses the shared library and adds vertex colour for wear. The copies share the library's
 * textures, so this costs a few programs and no texture memory.
 */
export function createPalette(ctx) {
  const lib = ctx.systems.materials, cache = new Map();
  const NAMES = {
    iron: ['blackIron'], steel: ['suitPlate', { tint: '#e4e8e6', wear: 0.8 }], copper: ['verdigrisCopper'], brass: ['brass'],
    bronze: ['brass', { tint: '#b98f62' }], wood: ['charredWood', { wear: 0.8 }], canvas: ['canvas'], rubber: ['rubber'],
    ceramic: ['ceramicWhite'], stone: ['wetConcrete', { tint: '#8f999b' }],
  };
  const FALLBACK = {
    iron: [0x3a4043, 0.62, 0.85], steel: [0x8a9092, 0.42, 0.95], copper: [0x5f8f80, 0.66, 0.55], brass: [0xb08a46, 0.38, 0.95],
    bronze: [0x8d6a3a, 0.42, 0.95], wood: [0x5a4a3a, 0.85, 0], canvas: [0x77705c, 0.95, 0], rubber: [0x23272a, 0.75, 0],
    ceramic: [0xd2cfc0, 0.3, 0], stone: [0x40474a, 0.85, 0],
  };
  const known = lib.names ? new Set(typeof lib.names === 'function' ? lib.names() : lib.names) : null;

  function make(key) {
    if (key === 'hot') {
      return new THREE.MeshStandardMaterial({ color: 0x2a0f05, emissive: 0xff6a1e, emissiveIntensity: 5, roughness: 0.8, vertexColors: false });
    }
    if (key === 'glass') {
      return new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa24a, emissiveIntensity: 2.2, roughness: 0.15 });
    }
    const [name, opts] = NAMES[key];
    let m;
    if (known?.has(name)) {
      // A private copy, because the shared one must not gain vertex colours. UVs here are in metres.
      m = lib.get(name, { ...opts, map: 'uv', unique: true });
    } else {
      const [color, roughness, metalness] = FALLBACK[key];
      m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    }
    m.vertexColors = true;
    m.name = `horde:${key}`;
    return scarred(m);
  }
  const get = (key) => cache.get(key) || cache.set(key, make(key)).get(key);
  /** Every palette material on an empty hidden mesh, so all programs compile while the game loads. */
  get.warm = () => {
    const g = new THREE.BufferGeometry(), v = new THREE.BufferAttribute(new Float32Array(9), 3), warm = new THREE.Group();
    for (const k of ['position', 'normal', 'color']) g.setAttribute(k, v);
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
    for (const k in NAMES) { const m = new THREE.Mesh(g, get(k)); m.receiveShadow = true; warm.add(m); }
    warm.visible = false;
    return warm;
  };
  get.dispose = () => { cache.forEach((m) => m.dispose()); cache.clear(); };
  return get;
}
