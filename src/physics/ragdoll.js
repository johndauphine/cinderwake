/**
 * Ragdolls: particles at the joints, held by distances, with cone and hinge limits, driving a named-bone skeleton.
 *
 * Bones are only ever rotated (the root is also moved), so a mesh cannot stretch whatever the particles do. Limb
 * rotations are carried from step to step rather than rebuilt from scratch, which avoids flips at awkward angles.
 *
 * A definition (`rig.ragdollDef`, see HUMANOID for a full example):
 *   particles: { id: { bone | [bone, fallback], along?: [right, up, forward], r, m } }
 *   frames:    { id: { right: [a, b], up: [a, b] } }            orientation of a rigid cluster
 *   drive:     [{ bone, frame } | { bone, from, to, parent } | { bone, between: [boneA, boneB], t }]  root first
 *   links:     [[a, b, min = 1, max = 1]]                       distance limits as ratios of the starting distance
 *   cones:     [{ joint, tip, frame, axis: [right, up, forward], deg }]
 *   hinges:    [{ a, b, c, bone, bend: 1 | -1, frame, max }]     bend +1 folds forwards (elbow), -1 backwards (knee)
 *   apart:     [[a, b, metres]]                                 keeps limbs out of each other
 *   mids:      [[a, b, radius]]                                 extra collision half-way along a bone
 * Without a definition, a rig that lacks the humanoid bones gets one made from its hierarchy.
 */
import { D, segDist } from './statics.js';

export const HUMANOID = {
  particles: {
    hips: { bone: 'hips', r: 0.15, m: 18 },
    chest: { bone: ['chest', 'spine'], r: 0.17, m: 20 },
    neck: { bone: 'head', r: 0.1, m: 6 },
    crown: { bone: 'head', along: [0, 0.22, 0.02], r: 0.12, m: 5 },
    shL: { bone: 'upperArmL', r: 0.1, m: 5 }, shR: { bone: 'upperArmR', r: 0.1, m: 5 },
    elL: { bone: 'lowerArmL', r: 0.065, m: 3 }, elR: { bone: 'lowerArmR', r: 0.065, m: 3 },
    haL: { bone: 'handL', r: 0.06, m: 2 }, haR: { bone: 'handR', r: 0.06, m: 2 },
    hiL: { bone: 'upperLegL', r: 0.11, m: 8 }, hiR: { bone: 'upperLegR', r: 0.11, m: 8 },
    knL: { bone: 'lowerLegL', r: 0.085, m: 5 }, knR: { bone: 'lowerLegR', r: 0.085, m: 5 },
    anL: { bone: 'footL', r: 0.08, m: 3 }, anR: { bone: 'footR', r: 0.08, m: 3 },
    toL: { bone: 'footL', along: [0, -0.03, 0.17], r: 0.05, m: 1.5 }, toR: { bone: 'footR', along: [0, -0.03, 0.17], r: 0.05, m: 1.5 },
  },
  frames: {
    pelvis: { right: ['hiL', 'hiR'], up: ['hips', 'chest'] },
    torso: { right: ['shL', 'shR'], up: ['chest', 'neck'] },
  },
  drive: [
    { bone: 'hips', frame: 'pelvis' },
    { bone: 'chest', frame: 'torso' },
    { bone: 'spine', between: ['hips', 'chest'], t: 0.5 },
    { bone: 'head', from: 'neck', to: 'crown', parent: 'chest' },
    { bone: 'upperArmL', from: 'shL', to: 'elL', parent: 'chest' }, { bone: 'upperArmR', from: 'shR', to: 'elR', parent: 'chest' },
    { bone: 'lowerArmL', from: 'elL', to: 'haL', parent: 'upperArmL' }, { bone: 'lowerArmR', from: 'elR', to: 'haR', parent: 'upperArmR' },
    { bone: 'upperLegL', from: 'hiL', to: 'knL', parent: 'hips' }, { bone: 'upperLegR', from: 'hiR', to: 'knR', parent: 'hips' },
    { bone: 'lowerLegL', from: 'knL', to: 'anL', parent: 'upperLegL' }, { bone: 'lowerLegR', from: 'knR', to: 'anR', parent: 'upperLegR' },
    { bone: 'footL', from: 'anL', to: 'toL', parent: 'lowerLegL' }, { bone: 'footR', from: 'anR', to: 'toR', parent: 'lowerLegR' },
  ],
  links: [
    ['hips', 'hiL'], ['hips', 'hiR'], ['hiL', 'hiR'], ['chest', 'shL'], ['chest', 'shR'], ['shL', 'shR'],
    ['neck', 'chest'], ['neck', 'shL'], ['neck', 'shR'], ['neck', 'crown'],
    ['hips', 'chest', 0.96, 1], ['hiL', 'chest', 0.86, 1.08], ['hiR', 'chest', 0.86, 1.08],
    ['hips', 'neck', 0.84, 1.02], ['hips', 'shL', 0.8, 1.1], ['hips', 'shR', 0.8, 1.1],
    ['hiL', 'shL', 0.78, 1.12], ['hiR', 'shR', 0.78, 1.12], ['hiL', 'shR', 0.84, 1.08], ['hiR', 'shL', 0.84, 1.08],
    ['shL', 'elL'], ['shR', 'elR'], ['elL', 'haL'], ['elR', 'haR'],
    ['hiL', 'knL'], ['hiR', 'knR'], ['knL', 'anL'], ['knR', 'anR'], ['anL', 'toL'], ['anR', 'toR'],
  ],
  cones: [
    { joint: 'neck', tip: 'crown', frame: 'torso', axis: [0, 1, 0.1], deg: 42 },
    { joint: 'shL', tip: 'elL', frame: 'torso', axis: [-0.75, -0.35, 0.55], deg: 88 },
    { joint: 'shR', tip: 'elR', frame: 'torso', axis: [0.75, -0.35, 0.55], deg: 88 },
    { joint: 'hiL', tip: 'knL', frame: 'pelvis', axis: [-0.3, -0.8, 0.55], deg: 58 },
    { joint: 'hiR', tip: 'knR', frame: 'pelvis', axis: [0.3, -0.8, 0.55], deg: 58 },
  ],
  hinges: [
    { a: 'hiL', b: 'knL', c: 'anL', bone: 'upperLegL', bend: -1, frame: 'pelvis', max: 135 },
    { a: 'hiR', b: 'knR', c: 'anR', bone: 'upperLegR', bend: -1, frame: 'pelvis', max: 135 },
    { a: 'shL', b: 'elL', c: 'haL', bone: 'upperArmL', bend: 1, frame: 'torso', max: 135 },
    { a: 'shR', b: 'elR', c: 'haR', bone: 'upperArmR', bend: 1, frame: 'torso', max: 135 },
    { a: 'knL', b: 'anL', c: 'toL', bone: 'lowerLegL', bend: 1, frame: 'pelvis', max: 115 },
    { a: 'knR', b: 'anR', c: 'toR', bone: 'lowerLegR', bend: 1, frame: 'pelvis', max: 115 },
  ],
  apart: [
    ['knL', 'knR', 0.17], ['anL', 'anR', 0.16], ['knL', 'anR', 0.16], ['knR', 'anL', 0.16], ['haL', 'haR', 0.12],
    ['haL', 'hips', 0.21], ['haR', 'hips', 0.21], ['haL', 'chest', 0.23], ['haR', 'chest', 0.23],
    ['elL', 'chest', 0.23], ['elR', 'chest', 0.23], ['elL', 'hips', 0.21], ['elR', 'hips', 0.21],
    ['haL', 'crown', 0.18], ['haR', 'crown', 0.18], ['crown', 'hips', 0.45],
  ],
  mids: [
    ['hiL', 'knL', 0.1], ['hiR', 'knR', 0.1], ['knL', 'anL', 0.075], ['knR', 'anR', 0.075],
    ['shL', 'elL', 0.075], ['shR', 'elR', 0.075], ['elL', 'haL', 0.06], ['elR', 'haR', 0.06],
    ['hips', 'chest', 0.16], ['chest', 'neck', 0.15], ['hiL', 'shL', 0.11], ['hiR', 'shR', 0.11],
  ],
};

const SUB = 4, ITER = 2;
const TONE = 0.13;          // seconds for muscle tension to fade: a body buckles, it does not switch off
const CALM_V = 0.11, CALM_T = 0.2, MAX_V = 16;
const EASE_OUT = 0.3 / (60 * SUB);      // metres per substep that a contact may leave behind as outward motion
const FADE = 0.45;                      // seconds for a body that is down and slow to come to a complete rest

/** One particle per bone, a rod to each parent, loose ties between neighbours, and a cone round the starting pose. */
function fromHierarchy(bones) {
  const names = Object.keys(bones), byBone = new Map(names.map((n) => [bones[n], n]));
  const parent = {}, def = { particles: {}, frames: {}, drive: [], links: [], cones: [], hinges: [], apart: [], mids: [] };
  for (const n of names) {
    let b = bones[n].parent;
    while (b && !byBone.has(b)) b = b.parent;
    parent[n] = b ? byBone.get(b) : null;
  }
  const depth = (n) => (parent[n] ? depth(parent[n]) + 1 : 0);
  names.sort((a, b) => depth(a) - depth(b));
  const kids = (n) => names.filter((k) => parent[k] === n);
  for (const n of names) {
    const leaf = !kids(n).length;
    def.particles[n] = { bone: n, r: leaf ? 0.05 : 0.08, m: parent[n] ? (leaf ? 2 : 5) : 20 };
    if (!parent[n]) continue;
    def.links.push([parent[n], n]);
    def.mids.push([parent[n], n, 0.05]);
    const up = parent[parent[n]];
    // Bones on the root keep its shape; further out they may fold.
    for (const s of kids(parent[n])) if (s > n) def.links.push(up ? [n, s, 0.7, 1.25] : [n, s, 0.94, 1.06]);
    if (up) def.links.push([up, n, 0.55, 1.02]);
  }
  const top = names[0], arms = kids(top);
  if (arms.length > 1) {
    def.frames.root = { right: [arms[0], arms[1]], up: [top, arms[2] || arms[0]] };
    def.drive.push({ bone: top, frame: 'root' });
  } else if (arms.length) def.drive.push({ bone: top, from: top, to: arms[0], parent: null });
  for (const n of names.slice(1)) {
    const k = kids(n);
    if (k.length) def.drive.push({ bone: n, from: n, to: k[0], parent: parent[n] });
  }
  return def;
}

// ---- small quaternion helpers on flat arrays ---------------------------------------------------------------------

function qMul(o, i, ax, ay, az, aw, bx, by, bz, bw) {
  o[i] = aw * bx + ax * bw + ay * bz - az * by;
  o[i + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[i + 2] = aw * bz + ax * by - ay * bx + az * bw;
  o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
const T = new Float64Array(16), B = new Float64Array(9), O = new Float64Array(3);
function rot(q, i, x, y, z) {
  const a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3];
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  O[0] = x + w * tx + b * tz - c * ty; O[1] = y + w * ty + c * tx - a * tz; O[2] = z + w * tz + a * ty - b * tx;
}
/** Shortest rotation from unit u to unit v, into T[k..]. */
function arc(k, ux, uy, uz, vx, vy, vz) {
  const w = 1 + ux * vx + uy * vy + uz * vz;
  if (w < 1e-4) { T[k] = 0; T[k + 1] = 0; T[k + 2] = 0; T[k + 3] = 1; return; }
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  T[k] = x * l; T[k + 1] = y * l; T[k + 2] = z * l; T[k + 3] = w * l;
}
function mix(o, i, a, ai, b, bi, t) {
  const s = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3] < 0 ? -t : t, u = 1 - t;
  const x = a[ai] * u + b[bi] * s, y = a[ai + 1] * u + b[bi + 1] * s, z = a[ai + 2] * u + b[bi + 2] * s, w = a[ai + 3] * u + b[bi + 3] * s;
  const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l;
}
/** Quaternion of the rotation whose columns are right, up and back = right x up, from the rows in B. */
function basisQuat(o, i) {
  const a = B[0], d = B[1], g = B[2], b = B[3], e = B[4], h = B[5], c = d * h - g * e, f = g * b - a * h, k = a * e - d * b;
  const tr = a + e + k;
  let x, y, z, w;
  if (tr > 0) { const s = 2 * Math.sqrt(tr + 1); w = s / 4; x = (h - f) / s; y = (c - g) / s; z = (d - b) / s; }
  else if (a > e && a > k) { const s = 2 * Math.sqrt(1 + a - e - k); w = (h - f) / s; x = s / 4; y = (b + d) / s; z = (c + g) / s; }
  else if (e > k) { const s = 2 * Math.sqrt(1 + e - a - k); w = (c - g) / s; x = (b + d) / s; y = s / 4; z = (f + h) / s; }
  else { const s = 2 * Math.sqrt(1 + k - a - e); w = (d - b) / s; x = (c + g) / s; y = (f + h) / s; z = s / 4; }
  o[i] = x; o[i + 1] = y; o[i + 2] = z; o[i + 3] = w;
}

export function createRagdolls(grid, THREE, gravity) {
  const list = [];
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), im = new THREE.Matrix4();

  class Ragdoll {
    constructor(rig) {
      this.rig = rig;
      this.owner = rig.owner || rig;
      this.surface = rig.surface || 'metal';
      const bones = rig.bones, has = (b) => (Array.isArray(b) ? b.find((k) => bones[k]) : bones[b] ? b : undefined);
      const human = ['hips', 'head', 'upperArmL', 'upperArmR', 'upperLegL', 'upperLegR'].every((b) => bones[b]);
      const def = rig.ragdollDef || (human ? HUMANOID : fromHierarchy(bones));

      // Particles, placed at the bones as they are posed right now.
      const ids = Object.keys(def.particles).filter((k) => has(def.particles[k].bone)), at = {};
      ids.forEach((k, i) => { at[k] = i; });
      const n = (this.n = ids.length), known = (...a) => a.every((k) => at[k] !== undefined);
      this.ids = ids;
      this.X = new Float64Array(n * 3); this.Y = new Float64Array(n * 3); this.V = new Float64Array(n * 3);
      this.S = new Float64Array(n * 3);      // positions when the step began
      this.Z = new Float64Array(n * 3);      // positions before the internal constraints of an iteration
      this.R = new Float64Array(n); this.M = new Float64Array(n); this.touch = new Uint8Array(n);
      const X = this.X;
      const root = Object.values(bones)[0];
      let top = root;
      while (top.parent) top = top.parent;
      top.updateWorldMatrix(false, true);
      const put = (i, name, dx = 0, dy = 0, dz = 0) => {
        v.setFromMatrixPosition(bones[name].matrixWorld);
        X[i * 3] = v.x + dx; X[i * 3 + 1] = v.y + dy; X[i * 3 + 2] = v.z + dz;
      };
      ids.forEach((k, i) => { put(i, has(def.particles[k].bone)); });
      let size = rig.ragdollScale || 1;
      if (!rig.ragdollScale && known('hiL', 'knL', 'anL')) size = Math.min(3, Math.max(0.4, (this.dist(at.hiL, at.knL) + this.dist(at.knL, at.anL)) / 0.9));
      const mass = rig.mass ? rig.mass / ids.reduce((a, k) => a + def.particles[k].m, 0) : 1;
      this.frames = Object.entries(def.frames || {}).filter(([, f]) => known(...f.right, ...f.up))
        .map(([id, f]) => ({ id, a: at[f.right[0]], b: at[f.right[1]], c: at[f.up[0]], d: at[f.up[1]], i: 0 }));
      this.frames.forEach((f, i) => { f.i = i; });
      this.FB = new Float64Array(this.frames.length * 9);   // rows: right, up, forward
      this.basis();
      const fi = (id) => this.frames.findIndex((f) => f.id === id);
      ids.forEach((k, i) => {
        const p = def.particles[k];
        this.R[i] = p.r * size; this.M[i] = 1 / (p.m * mass);
        if (!p.along || !this.frames.length) return;
        const f = 0, F = this.FB, [a, b, c] = p.along;
        put(i, has(p.bone), size * (a * F[f] + b * F[3] + c * F[6]), size * (a * F[1] + b * F[4] + c * F[7]), size * (a * F[2] + b * F[5] + c * F[8]));
      });
      this.Y.set(X);
      this.mass = this.M.reduce((a, m) => a + 1 / m, 0);

      // Constraints as flat numbers.
      const links = def.links.filter((l) => known(l[0], l[1]));
      this.LI = Int32Array.from(links.flatMap((l) => [at[l[0]], at[l[1]]]));
      this.LD = Float64Array.from(links.flatMap((l) => { const d = this.dist(at[l[0]], at[l[1]]); return [d * (l[2] ?? 1), d * (l[3] ?? 1)]; }));
      const apart = (def.apart || []).filter((l) => known(l[0], l[1]));
      this.AI = Int32Array.from(apart.flatMap((l) => [at[l[0]], at[l[1]]]));
      this.AD = Float64Array.from(apart.map((l) => Math.min(l[2] * size, this.dist(at[l[0]], at[l[1]]))));
      const mids = (def.mids || []).filter((l) => known(l[0], l[1]));
      this.MI = Int32Array.from(mids.flatMap((l) => [at[l[0]], at[l[1]]]));
      this.MR = Float64Array.from(mids.map((l) => l[2] * size));
      const hinges = (def.hinges || []).filter((h) => known(h.a, h.b, h.c));
      // Tension that briefly holds the pose it died in: hip to ankle, shoulder to hand, and so on.
      this.TI = Int32Array.from(hinges.flatMap((h) => [at[h.a], at[h.c]]));
      this.TD = Float64Array.from(hinges.map((h) => this.dist(at[h.a], at[h.c])));

      // Drivers: which particles turn which bone.
      this.root = null;
      const drive = def.drive.filter((d) => bones[d.bone] && (d.frame ? fi(d.frame) >= 0 : d.between ? d.between.every((b) => bones[b]) : known(d.from, d.to)));
      const di = (b) => drive.findIndex((d) => d.bone === b);
      const m = (this.m = drive.length);
      this.QW = new Float64Array(m * 4); this.QP = new Float64Array(m * 4); this.QO = new Float64Array(m * 4); this.QA = new Float64Array(m * 4);
      this.drive = drive.map((d, i) => {
        bones[d.bone].matrixWorld.decompose(v, q, s);
        q.toArray(this.QW, i * 4);
        return {
          bone: bones[d.bone], kind: d.frame ? 0 : d.between ? 2 : 1, frame: d.frame ? fi(d.frame) : -1,
          from: at[d.from], to: at[d.to], up: d.parent ? di(d.parent) : -1, t: d.t ?? 0.5,
          a: d.between ? di(d.between[0]) : -1, b: d.between ? di(d.between[1]) : -1,
          rx: 0, ry: 0, rz: 0, dx: 0, dy: 0, dz: 0, hinge: -1, over: -1, chain: [], depth: 0,
        };
      });
      const QW = this.QW, QO = this.QO, inv = (i) => [-QW[i * 4], -QW[i * 4 + 1], -QW[i * 4 + 2], QW[i * 4 + 3]];
      this.drive.forEach((d, i) => {
        const o = i * 4;
        if (d.kind === 0) {
          for (let k = 0; k < 6; k++) B[k] = this.FB[d.frame * 9 + k];
          basisQuat(T, 0);
          qMul(QO, o, -T[0], -T[1], -T[2], T[3], QW[o], QW[o + 1], QW[o + 2], QW[o + 3]);
        } else if (d.kind === 1) {
          this.dir(d);
          if (d.up >= 0) {
            const p = inv(d.up);
            qMul(QO, o, ...p, QW[o], QW[o + 1], QW[o + 2], QW[o + 3]);
            rot(p, 0, d.dx, d.dy, d.dz);
            d.rx = O[0]; d.ry = O[1]; d.rz = O[2];
          }
        } else {
          qMul(QO, o, ...inv(d.a), QW[o], QW[o + 1], QW[o + 2], QW[o + 3]);
          qMul(this.QA, o, ...inv(d.b), QW[o], QW[o + 1], QW[o + 2], QW[o + 3]);
        }
        // Nearest driven bone above this one, and the undriven bones between them.
        for (let b = d.bone.parent; b; b = b.parent) {
          const j = this.drive.findIndex((e) => e.bone === b);
          if (j >= 0) { d.over = j; break; }
          d.chain.unshift(b);
        }
        if (d.over < 0) d.chain.length = 0;
      });
      const depth = (d) => (d.over < 0 ? 0 : depth(this.drive[d.over]) + 1);
      this.writeOrder = this.drive.map((d, i) => { d.depth = depth(d); return i; }).sort((a, b) => this.drive[a].depth - this.drive[b].depth);
      this.QP.set(QW);
      this.rootDrive = this.drive[this.writeOrder[0]];
      this.anchor = Math.max(0, ids.findIndex((k) => bones[has(def.particles[k].bone)] === this.rootDrive.bone));

      this.cones = (def.cones || []).filter((c) => known(c.joint, c.tip) && fi(c.frame) >= 0).map((c) => {
        const l = Math.hypot(...c.axis), a = c.axis.map((x) => x / l), f = fi(c.frame) * 9, F = this.FB, j = at[c.joint] * 3, t = at[c.tip] * 3;
        let cos = 0, len = 0;
        for (let k = 0; k < 3; k++) { const d = X[t + k] - X[j + k]; cos += d * (a[0] * F[f + k] + a[1] * F[f + 3 + k] + a[2] * F[f + 6 + k]); len += d * d; }
        // A pose already past the limit is allowed to stay there, not snapped back.
        const lim = Math.min(Math.cos((c.deg * Math.PI) / 180), cos / Math.sqrt(len));
        return { joint: at[c.joint], tip: at[c.tip], frame: fi(c.frame), a, cos: lim, sin: Math.sqrt(Math.max(0, 1 - lim * lim)) };
      });

      this.hinges = hinges.map((h) => {
        const o = { a: at[h.a], b: at[h.b], c: at[h.c], d: di(h.bone), gx: 0, gy: 0, gz: 0, lx: 0, ly: 0, lz: 0, min: 0, slack: 0 };
        const A = o.a * 3, Bp = o.b * 3, Cp = o.c * 3;
        const u = [0, 1, 2].map((k) => X[Bp + k] - X[A + k]), w = [0, 1, 2].map((k) => X[Cp + k] - X[Bp + k]);
        const lu = Math.hypot(...u), lw = Math.hypot(...w), ortho = (g) => {
          const d = (g[0] * u[0] + g[1] * u[1] + g[2] * u[2]) / (lu * lu);
          const r = g.map((x, k) => x - u[k] * d), l = Math.hypot(...r);
          return l > 1e-5 ? r.map((x) => x / l) : null;
        };
        const f = Math.max(0, fi(h.frame)) * 9, F = this.FB, fwd = [F[f + 6], F[f + 7], F[f + 8]].map((x) => x * h.bend);
        let g = ortho(fwd) || ortho([F[f + 3], F[f + 4], F[f + 5]].map((x) => -x * h.bend)) || [1, 0, 0];
        // A joint that is already well bent shows its own plane; trust it unless it points the wrong way.
        const plane = ortho(w), out = w[0] * g[0] + w[1] * g[1] + w[2] * g[2];
        if (plane && Math.abs((w[0] * u[0] + w[1] * u[1] + w[2] * u[2]) / (lu * lw)) < 0.94 && out > 0) g = plane;
        const p = inv(o.d);
        rot(p, 0, ...g);
        o.lx = O[0]; o.ly = O[1]; o.lz = O[2];
        o.slack = Math.min(0, w[0] * g[0] + w[1] * g[1] + w[2] * g[2]);
        const c = Math.cos((h.max * Math.PI) / 180);
        o.min = Math.min(Math.sqrt(lu * lu + lw * lw + 2 * lu * lw * c), this.dist(o.a, o.c));
        // Knees and elbows folded past about 75 degrees open again, weakly, so no foot is left hanging over the hips.
        o.soft = h.max > 120 ? Math.sqrt(lu * lu + lw * lw + 2 * lu * lw * Math.cos(1.3)) : 0;
        this.drive[o.d].hinge = o;
        return o;
      });

      this.near = new Array(64).fill(null);
      this.nNear = 0;
      this.age = 0; this.calm = 0; this.fade = 1; this.frozen = false; this.drawn = false; this.alive = true; this.contact = 0;
    }

    dist(a, b) { const X = this.X; a *= 3; b *= 3; return Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]); }

    dir(d) {
      const X = this.X, a = d.from * 3, b = d.to * 3, x = X[b] - X[a], y = X[b + 1] - X[a + 1], z = X[b + 2] - X[a + 2];
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      d.dx = x / l; d.dy = y / l; d.dz = z / l;
    }

    /** Right, up and forward of each rigid cluster. */
    basis() {
      const X = this.X, F = this.FB;
      for (let i = 0; i < this.frames.length; i++) {
        const f = this.frames[i], a = f.a * 3, b = f.b * 3, c = f.c * 3, d = f.d * 3, o = i * 9;
        let rx = X[b] - X[a], ry = X[b + 1] - X[a + 1], rz = X[b + 2] - X[a + 2], l = 1 / (Math.sqrt(rx * rx + ry * ry + rz * rz) || 1);
        rx *= l; ry *= l; rz *= l;
        let ux = X[d] - X[c], uy = X[d + 1] - X[c + 1], uz = X[d + 2] - X[c + 2];
        const k = ux * rx + uy * ry + uz * rz;
        ux -= rx * k; uy -= ry * k; uz -= rz * k;
        l = 1 / (Math.sqrt(ux * ux + uy * uy + uz * uz) || 1);
        ux *= l; uy *= l; uz *= l;
        F[o] = rx; F[o + 1] = ry; F[o + 2] = rz; F[o + 3] = ux; F[o + 4] = uy; F[o + 5] = uz;
        F[o + 6] = uy * rz - uz * ry; F[o + 7] = uz * rx - ux * rz; F[o + 8] = ux * ry - uy * rx;
      }
    }

    wake() {
      if (!this.frozen) return;
      this.frozen = false; this.drawn = false; this.age = 0.6; this.calm = 0; this.fade = 1;
      this.Y.set(this.X); this.V.fill(0);
    }

    /** Impulse in newton seconds at a world point, spread over the particles near it. No point: the whole body. */
    applyImpulse(j, point, radius = 0.45) {
      this.wake();
      const X = this.X, V = this.V, M = this.M, n = this.n;
      let total = 0;
      for (let i = 0; i < n; i++) {
        const d = point ? Math.hypot(X[i * 3] - point.x, X[i * 3 + 1] - point.y, X[i * 3 + 2] - point.z) : 0;
        const w = point ? Math.max(0, 1 - d / radius) : 1;
        this.touch[i] = w > 0 ? 1 : 0;
        total += w / M[i];
      }
      if (total < 1e-6) { this.applyImpulse(j); return; }
      for (let i = 0; i < n; i++) {
        const d = point ? Math.hypot(X[i * 3] - point.x, X[i * 3 + 1] - point.y, X[i * 3 + 2] - point.z) : 0;
        const w = (point ? Math.max(0, 1 - d / radius) : 1) / total;
        V[i * 3] += j.x * w; V[i * 3 + 1] += j.y * w; V[i * 3 + 2] += j.z * w;
      }
    }

    collideSphere(x, y, z, r) {
      // Deepest overlap only: averaging several would make it buzz in corners.
      let best = 0, k = -1;
      for (let i = 0; i < this.nNear; i++) {
        const d = segDist(this.near[i], x, y, y, z) - r;
        if (d < best) { best = d; k = i; this.cx = D.nx; this.cy = D.ny; this.cz = D.nz; this.mu = this.near[i].surface === 'metal' ? 0.55 : 0.75; }
      }
      this.cd = -best;
      return k >= 0;
    }

    step(dt) {
      if (this.frozen) return;
      const { n, X, Y, V, R, M, LI, LD, AI, AD, MI, MR, TI, TD, FB } = this, h = dt / SUB;
      this.age += dt;
      this.S.set(X);
      this.QP.set(this.QW);
      this.px = X[this.anchor * 3]; this.py = X[this.anchor * 3 + 1]; this.pz = X[this.anchor * 3 + 2];

      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < n * 3; i += 3) {
        x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, X[i + 1]); y1 = Math.max(y1, X[i + 1]);
        z0 = Math.min(z0, X[i + 2]); z1 = Math.max(z1, X[i + 2]);
      }
      const e = 0.55;
      this.nNear = Math.min(64, grid.query(x0 - e, y0 - e, z0 - e, x1 + e, y1 + e, z1 + e));
      for (let i = 0; i < this.nNear; i++) this.near[i] = grid.found[i];

      const tone = 0.25 * Math.exp(-this.age / TONE);
      // Once it is down and slow, resistance climbs so that it comes to rest instead of twitching.
      const late = this.contact > 0.25 ? Math.min(1, Math.max(0, (this.age - 0.9) / 0.9)) : 0;
      const drag = Math.exp(-(0.25 + 7 * late * late) * h), link = 1 - Math.exp(-(7 + 26 * late) * h);
      let touching = 0;

      for (let sub = 0; sub < SUB; sub++) {
        // Relative motion along the skeleton is damped, which reads as mass; falling is not.
        for (let c = 0; c < LI.length; c += 2) {
          const a = LI[c], b = LI[c + 1], k = link / (M[a] + M[b]), A = a * 3, Bq = b * 3;
          for (let q3 = 0; q3 < 3; q3++) {
            const d = (V[Bq + q3] - V[A + q3]) * k;
            V[A + q3] += d * M[a] * 0.5; V[Bq + q3] -= d * M[b] * 0.5;
          }
        }
        for (let i = 0; i < n; i++) {
          const p = i * 3;
          V[p + 1] -= gravity * h;
          const sp = Math.sqrt(V[p] * V[p] + V[p + 1] * V[p + 1] + V[p + 2] * V[p + 2]), k = drag * (sp > MAX_V ? MAX_V / sp : 1);
          for (let c = 0; c < 3; c++) { V[p + c] *= k; Y[p + c] = X[p + c]; X[p + c] += V[p + c] * h; }
          this.touch[i] = 0;
        }
        this.basis();
        for (let it = 0; it < ITER; it++) {
          this.Z.set(X);
          for (let c = 0; c < TI.length && tone > 0.004; c += 2) this.span(TI[c], TI[c + 1], TD[c / 2], TD[c / 2], tone);
          for (let c = 0; c < this.cones.length; c++) this.cone(this.cones[c], FB);
          for (let c = 0; c < this.hinges.length; c++) this.hinge(this.hinges[c]);
          for (let c = 0; c < AI.length; c += 2) this.span(AI[c], AI[c + 1], AD[c / 2], Infinity, 0.5);
          for (let c = 0; c < LI.length; c += 2) this.span(LI[c], LI[c + 1], LD[c], LD[c + 1], 1);
          this.balance();
          // Contacts last, so nothing ends a step inside the ground.
          for (let c = 0; c < MI.length; c += 2) {
            const a = MI[c] * 3, b = MI[c + 1] * 3;
            if (!this.collideSphere((X[a] + X[b]) / 2, (X[a + 1] + X[b + 1]) / 2, (X[a + 2] + X[b + 2]) / 2, MR[c / 2])) continue;
            const { cx, cy, cz, cd } = this;
            X[a] += cx * cd; X[a + 1] += cy * cd; X[a + 2] += cz * cd; X[b] += cx * cd; X[b + 1] += cy * cd; X[b + 2] += cz * cd;
            this.grip(a, cd); this.grip(b, cd);
            this.touch[MI[c]] = this.touch[MI[c + 1]] = 1;
          }
          for (let i = 0; i < n; i++) {
            const p = i * 3;
            if (!this.collideSphere(X[p], X[p + 1], X[p + 2], R[i])) continue;
            X[p] += this.cx * this.cd; X[p + 1] += this.cy * this.cd; X[p + 2] += this.cz * this.cd;
            this.grip(p, this.cd);
            this.touch[i] = 1;
          }
        }
        for (let p = 0; p < n * 3; p++) V[p] = (X[p] - Y[p]) / h;
      }

      let fast = 0, mean = 0;
      for (let i = 0; i < n; i++) {
        const p = i * 3, sp = V[p] * V[p] + V[p + 1] * V[p + 1] + V[p + 2] * V[p + 2];
        if (sp > fast) fast = sp;
        mean += Math.sqrt(sp) / n;
        touching += this.touch[i];
      }
      this.contact = touching / n;
      // Down and nearly still: let time run out for it, so the last small movements die away instead of being cut off.
      if (this.contact > 0.3 && this.age > 0.8 && mean < 0.4) this.fade -= dt / FADE;
      else if (mean > 0.7) this.fade = 1;
      if (this.fade < 1) {
        const f = Math.max(0, this.fade), S = this.S;
        for (let p = 0; p < n * 3; p++) { X[p] = S[p] + (X[p] - S[p]) * f; V[p] *= 0.5 + 0.5 * f; }
      }
      this.turn();
      this.calm = this.contact > 0.15 && fast < CALM_V * CALM_V ? this.calm + dt : 0;
      if (this.calm > CALM_T || this.fade <= 0 || X[1] < -40) this.frozen = true;
    }

    /**
     * Joint limits turn a limb without turning the torso back, which on its own would let a body spin itself up in
     * mid-air. This finds the rotation the internal constraints have added since Z was stored and takes it out.
     */
    balance() {
      const { X, Z, M, n } = this;
      let m = 0, cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < n; i++) { const w = 1 / M[i], p = i * 3; m += w; cx += Z[p] * w; cy += Z[p + 1] * w; cz += Z[p + 2] * w; }
      cx /= m; cy /= m; cz /= m;
      let lx = 0, ly = 0, lz = 0, xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0;
      for (let i = 0; i < n; i++) {
        const w = 1 / M[i], p = i * 3, x = Z[p] - cx, y = Z[p + 1] - cy, z = Z[p + 2] - cz;
        const dx = X[p] - Z[p], dy = X[p + 1] - Z[p + 1], dz = X[p + 2] - Z[p + 2];
        lx += w * (y * dz - z * dy); ly += w * (z * dx - x * dz); lz += w * (x * dy - y * dx);
        xx += w * (y * y + z * z); yy += w * (x * x + z * z); zz += w * (x * x + y * y);
        xy -= w * x * y; xz -= w * x * z; yz -= w * y * z;
      }
      const a = yy * zz - yz * yz, b = xz * yz - xy * zz, c = xy * yz - xz * yy, det = xx * a + xy * b + xz * c;
      if (det < 1e-9) return;
      const tx = (a * lx + b * ly + c * lz) / det, ty = (b * lx + (xx * zz - xz * xz) * ly + (xy * xz - xx * yz) * lz) / det;
      const tz = (c * lx + (xy * xz - xx * yz) * ly + (xx * yy - xy * xy) * lz) / det;
      for (let p = 0; p < n * 3; p += 3) {
        const x = Z[p] - cx, y = Z[p + 1] - cy, z = Z[p + 2] - cz;
        X[p] -= ty * z - tz * y; X[p + 1] -= tz * x - tx * z; X[p + 2] -= tx * y - ty * x;
      }
    }

    /** Coulomb friction on the particle at offset p for a push of depth d. */
    grip(p, d) {
      const X = this.X, Y = this.Y, { cx, cy, cz } = this;
      let x = X[p] - Y[p], y = X[p + 1] - Y[p + 1], z = X[p + 2] - Y[p + 2];
      const vn = x * cx + y * cy + z * cz, out = vn - EASE_OUT;
      // Being pushed out of a surface must not become speed, or a pose that starts with a foot in the floor takes off.
      if (out > 0) { Y[p] += cx * out; Y[p + 1] += cy * out; Y[p + 2] += cz * out; }
      x -= cx * vn; y -= cy * vn; z -= cz * vn;
      const l = Math.sqrt(x * x + y * y + z * z);
      if (l < 1e-9) return;
      const k = Math.min(1, (this.mu * d) / l);
      X[p] -= x * k; X[p + 1] -= y * k; X[p + 2] -= z * k;
    }

    span(a, b, lo, hi, k) {
      const X = this.X, ma = this.M[a], mb = this.M[b];
      a *= 3; b *= 3;
      const x = X[b] - X[a], y = X[b + 1] - X[a + 1], z = X[b + 2] - X[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6;
      const c = l < lo ? l - lo : l > hi ? l - hi : 0;
      if (c === 0) return;
      const s0 = (k * c) / (l * (ma + mb)), sa = s0 * ma, sb = s0 * mb;
      X[a] += x * sa; X[a + 1] += y * sa; X[a + 2] += z * sa; X[b] -= x * sb; X[b + 1] -= y * sb; X[b + 2] -= z * sb;
    }

    cone(c, F) {
      const X = this.X, j = c.joint * 3, t = c.tip * 3, f = c.frame * 9, a = c.a;
      const ax = a[0] * F[f] + a[1] * F[f + 3] + a[2] * F[f + 6], ay = a[0] * F[f + 1] + a[1] * F[f + 4] + a[2] * F[f + 7];
      const az = a[0] * F[f + 2] + a[1] * F[f + 5] + a[2] * F[f + 8];
      const x = X[t] - X[j], y = X[t + 1] - X[j + 1], z = X[t + 2] - X[j + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6;
      const along = (x * ax + y * ay + z * az) / l;
      if (along >= c.cos) return;
      let sx = x / l - ax * along, sy = y / l - ay * along, sz = z / l - az * along;
      const sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
      if (sl < 1e-5) return;
      sx /= sl; sy /= sl; sz /= sl;
      this.nudge(c.joint, c.tip, (ax * c.cos + sx * c.sin) * l - x, (ay * c.cos + sy * c.sin) * l - y, (az * c.cos + sz * c.sin) * l - z, 0.35);
    }

    /** Moves b by d relative to a, shared by mass. */
    nudge(a, b, dx, dy, dz, k) {
      const X = this.X, w = k / (this.M[a] + this.M[b]), wa = this.M[a] * w, wb = this.M[b] * w;
      a *= 3; b *= 3;
      X[a] -= dx * wa; X[a + 1] -= dy * wa; X[a + 2] -= dz * wa; X[b] += dx * wb; X[b + 1] += dy * wb; X[b + 2] += dz * wb;
    }

    hinge(o) {
      const X = this.X, a = o.a * 3, b = o.b * 3, c = o.c * 3;
      let ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], l = 1 / (Math.sqrt(ux * ux + uy * uy + uz * uz) || 1);
      ux *= l; uy *= l; uz *= l;
      const k = o.gx * ux + o.gy * uy + o.gz * uz;
      let gx = o.gx - ux * k, gy = o.gy - uy * k, gz = o.gz - uz * k;
      l = 1 / (Math.sqrt(gx * gx + gy * gy + gz * gz) || 1);
      gx *= l; gy *= l; gz *= l;
      const sx = uy * gz - uz * gy, sy = uz * gx - ux * gz, sz = ux * gy - uy * gx;
      const wx = X[c] - X[b], wy = X[c + 1] - X[b + 1], wz = X[c + 2] - X[b + 2];
      const len = Math.sqrt(wx * wx + wy * wy + wz * wz), out = wx * gx + wy * gy + wz * gz, side = wx * sx + wy * sy + wz * sz;
      if (out < o.slack) { const d = o.slack - out; this.nudge(o.b, o.c, gx * d, gy * d, gz * d, 0.5); }
      const lim = 0.12 * len, over = side > lim ? lim - side : side < -lim ? -lim - side : 0;
      if (over !== 0) this.nudge(o.b, o.c, sx * over, sy * over, sz * over, 0.3);
      this.span(o.a, o.c, o.min, Infinity, 0.5);
      if (o.soft > 0 && this.age > 0.35) this.span(o.a, o.c, o.soft, Infinity, 0.004);
    }

    /** Bone rotations from the particles. */
    turn() {
      const { QW, QO, QA, FB } = this;
      this.basis();
      for (let i = 0; i < this.m; i++) {
        const d = this.drive[i], o = i * 4;
        if (d.kind === 0) {
          for (let k = 0; k < 6; k++) B[k] = FB[d.frame * 9 + k];
          basisQuat(T, 0);
          qMul(QW, o, T[0], T[1], T[2], T[3], QO[o], QO[o + 1], QO[o + 2], QO[o + 3]);
        } else if (d.kind === 1) {
          const px = d.dx, py = d.dy, pz = d.dz;
          this.dir(d);
          arc(0, px, py, pz, d.dx, d.dy, d.dz);
          qMul(QW, o, T[0], T[1], T[2], T[3], QW[o], QW[o + 1], QW[o + 2], QW[o + 3]);
          if (d.up >= 0) {
            // Ease towards the untwisted pose under the parent, less so when the limb points far from where it began.
            const u = d.up * 4;
            rot(QW, u, d.rx, d.ry, d.rz);
            const near = O[0] * d.dx + O[1] * d.dy + O[2] * d.dz;
            if (near > -0.4) {
              arc(4, O[0], O[1], O[2], d.dx, d.dy, d.dz);
              qMul(T, 8, QW[u], QW[u + 1], QW[u + 2], QW[u + 3], QO[o], QO[o + 1], QO[o + 2], QO[o + 3]);
              qMul(T, 12, T[4], T[5], T[6], T[7], T[8], T[9], T[10], T[11]);
              mix(QW, o, QW, o, T, 12, 0.08 * Math.min(1, near + 0.4));
            }
          }
          const h = d.hinge;
          if (h !== -1) this.follow(h, d, o);
        }
      }
      for (let i = 0; i < this.m; i++) {
        const d = this.drive[i], o = i * 4, a = d.a * 4, b = d.b * 4;
        if (d.kind !== 2) continue;
        qMul(T, 0, QW[a], QW[a + 1], QW[a + 2], QW[a + 3], QO[o], QO[o + 1], QO[o + 2], QO[o + 3]);
        qMul(T, 4, QW[b], QW[b + 1], QW[b + 2], QW[b + 3], QA[o], QA[o + 1], QA[o + 2], QA[o + 3]);
        mix(QW, o, T, 0, T, 4, d.t);
      }
    }

    /** Rolls the upper bone of a hinge towards the plane its lower bone bends in, then stores that plane. */
    follow(h, d, o) {
      const X = this.X, Q = this.QW, b = h.b * 3, c = h.c * 3;
      rot(Q, o, h.lx, h.ly, h.lz);
      let gx = O[0], gy = O[1], gz = O[2];
      const wx = X[c] - X[b], wy = X[c + 1] - X[b + 1], wz = X[c + 2] - X[b + 2], len = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1;
      const { dx, dy, dz } = d;
      const out = (wx * gx + wy * gy + wz * gz) / len;
      const side = (wx * (dy * gz - dz * gy) + wy * (dz * gx - dx * gz) + wz * (dx * gy - dy * gx)) / len;
      if (out > 0.2) {
        const a = Math.max(-0.12, Math.min(0.12, Math.atan2(side, out) * 0.35)) * 0.5, sn = Math.sin(a);
        qMul(Q, o, dx * sn, dy * sn, dz * sn, Math.cos(a), Q[o], Q[o + 1], Q[o + 2], Q[o + 3]);
        rot(Q, o, h.lx, h.ly, h.lz);
        gx = O[0]; gy = O[1]; gz = O[2];
      }
      h.gx = gx; h.gy = gy; h.gz = gz;
    }

    start() {
      for (const h of this.hinges) { rot(this.QW, h.d * 4, h.lx, h.ly, h.lz); h.gx = O[0]; h.gy = O[1]; h.gz = O[2]; }
      const a = this.anchor * 3;
      this.px = this.X[a]; this.py = this.X[a + 1]; this.pz = this.X[a + 2];
    }

    draw(alpha) {
      if (this.drawn) return;
      const t = this.frozen ? 1 : alpha;
      this.drawn = this.frozen;
      const { QW, QP, X } = this, DQ = drawQ;
      for (let i = 0; i < this.m; i++) mix(DQ, i * 4, QP, i * 4, QW, i * 4, t);
      for (let k = 0; k < this.writeOrder.length; k++) {
        const i = this.writeOrder[k], d = this.drive[i], o = i * 4, b = d.bone;
        if (d.over >= 0) {
          const p = d.over * 4;
          T[0] = DQ[p]; T[1] = DQ[p + 1]; T[2] = DQ[p + 2]; T[3] = DQ[p + 3];
          for (let c = 0; c < d.chain.length; c++) { const l = d.chain[c].quaternion; qMul(T, 0, T[0], T[1], T[2], T[3], l.x, l.y, l.z, l.w); }
        } else {
          q.identity();
          if (b.parent) { b.parent.updateWorldMatrix(true, false); b.parent.matrixWorld.decompose(v, q, s); }
          T[0] = q.x; T[1] = q.y; T[2] = q.z; T[3] = q.w;
          if (d === this.rootDrive) {
            const a = this.anchor * 3;
            v.set(this.px + (X[a] - this.px) * t, this.py + (X[a + 1] - this.py) * t, this.pz + (X[a + 2] - this.pz) * t);
            if (b.parent) v.applyMatrix4(im.copy(b.parent.matrixWorld).invert());
            b.position.copy(v);
          }
        }
        qMul(T, 4, -T[0], -T[1], -T[2], T[3], DQ[o], DQ[o + 1], DQ[o + 2], DQ[o + 3]);
        b.quaternion.set(T[4], T[5], T[6], T[7]);
      }
    }

    /** World position of a particle, by id ('hips', 'crown', ...) or index. */
    at(id, out) { const p = (typeof id === 'number' ? id : Math.max(0, this.ids.indexOf(id))) * 3; return out.set(this.X[p], this.X[p + 1], this.X[p + 2]); }

    dispose() { this.alive = false; const i = list.indexOf(this); if (i >= 0) list.splice(i, 1); }
  }
  const drawQ = new Float64Array(4 * 128);

  return {
    list,
    /**
     * impulse: a Vector3 in newton seconds for the whole body, or { impulse, point, radius, velocity }, where
     * velocity is what the character was moving at.
     */
    add(rig, impulse) {
      const r = new Ragdoll(rig);
      r.start();
      const o = impulse?.isVector3 ? { impulse } : impulse || {}, vel = o.velocity || rig.velocity;
      if (vel) for (let i = 0; i < r.n; i++) { r.V[i * 3] = vel.x; r.V[i * 3 + 1] = vel.y; r.V[i * 3 + 2] = vel.z; }
      if (o.impulse) r.applyImpulse(o.impulse, o.point, o.radius);
      list.push(r);
      return r;
    },
    step(dt) { for (let i = 0; i < list.length; i++) list[i].step(dt); },
    draw(alpha) { for (let i = 0; i < list.length; i++) list[i].draw(alpha); },
  };
}
