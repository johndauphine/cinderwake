/**
 * Rigid-part skeletons. A Rig is the shared description; a Pose is one enemy's working state.
 * Limb segments hang along -Y with +Z forward. Works on flat arrays: nothing here allocates per frame.
 */
export class Rig {
  constructor() { this.bones = []; this.id = {}; }

  /** plate: { hp, part, group } marks a shell that can be broken off. */
  bone(name, parent, p = [0, 0, 0], plate = null) {
    this.id[name] = this.bones.length;
    this.bones.push({ name, parent: parent === null ? -1 : this.id[parent], p, plate });
    return this;
  }
}

const q = new Float64Array(4);

function basisQuat(out, o, xx, xy, xz, yx, yy, yz, zx, zy, zz) {
  const t = xx + yy + zz;
  let s;
  if (t > 0) { s = 0.5 / Math.sqrt(t + 1); q[3] = 0.25 / s; q[0] = (yz - zy) * s; q[1] = (zx - xz) * s; q[2] = (xy - yx) * s; }
  else if (xx > yy && xx > zz) { s = 2 * Math.sqrt(1 + xx - yy - zz); q[3] = (yz - zy) / s; q[0] = 0.25 * s; q[1] = (yx + xy) / s; q[2] = (zx + xz) / s; }
  else if (yy > zz) { s = 2 * Math.sqrt(1 + yy - xx - zz); q[3] = (zx - xz) / s; q[0] = (yx + xy) / s; q[1] = 0.25 * s; q[2] = (zy + yz) / s; }
  else { s = 2 * Math.sqrt(1 + zz - xx - yy); q[3] = (xy - yx) / s; q[0] = (zx + xz) / s; q[1] = (zy + yz) / s; q[2] = 0.25 * s; }
  out[o] = q[0]; out[o + 1] = q[1]; out[o + 2] = q[2]; out[o + 3] = q[3];
}

export class Pose {
  constructor(rig) {
    this.rig = rig;
    const n = (this.n = rig.bones.length);
    this.parent = Int16Array.from(rig.bones, (b) => b.parent);
    this.rest = new Float32Array(n * 3);
    rig.bones.forEach((b, i) => this.rest.set(b.p, i * 3));
    this.lp = new Float32Array(this.rest);
    this.lq = new Float32Array(n * 4);
    this.wp = new Float32Array(n * 3);
    this.wq = new Float32Array(n * 4);
    this.scale = new Float32Array(n).fill(1);
    this.damage = new Float32Array(n);
    this.heat = new Float32Array(n);
    this.molten = new Float32Array(n);
    this.sink = 0;      // metres that a wreck has gone into the ground
    this.seed = 0;      // sets this one's cracks apart from its neighbours'
    this.done = new Uint8Array(n);
    this.v = new Float32Array(3);
    for (let i = 0; i < n; i++) this.lq[i * 4 + 3] = this.wq[i * 4 + 3] = 1;
  }

  reset() {
    this.lp.set(this.rest); this.lq.fill(0); this.scale.fill(1); this.damage.fill(0); this.molten.fill(0); this.sink = 0;
    for (let i = 0; i < this.n; i++) this.lq[i * 4 + 3] = 1;
  }

  begin() { this.done.fill(0); }

  /** Place a parentless bone: position, then yaw, pitch and roll. */
  root(i, x, y, z, yaw, pitch = 0, roll = 0) {
    this.wp[i * 3] = x; this.wp[i * 3 + 1] = y; this.wp[i * 3 + 2] = z;
    this.setEuler(this.wq, i * 4, pitch, yaw, roll);
    this.done[i] = 1;
  }

  /** Quaternion from Euler angles in YXZ order. */
  setEuler(out, o, x, y, z) {
    const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
    out[o] = s1 * c2 * c3 + c1 * s2 * s3; out[o + 1] = c1 * s2 * c3 - s1 * c2 * s3;
    out[o + 2] = c1 * c2 * s3 - s1 * s2 * c3; out[o + 3] = c1 * c2 * c3 + s1 * s2 * s3;
  }

  rot(i, x, y = 0, z = 0) { this.setEuler(this.lq, i * 4, x, y, z); }
  shift(i, x, y, z) { const o = i * 3; this.lp[o] = this.rest[o] + x; this.lp[o + 1] = this.rest[o + 1] + y; this.lp[o + 2] = this.rest[o + 2] + z; }

  /** World position of a point given in bone space, written to this.v. */
  point(i, x, y, z) {
    this.ensure(i);
    const w = this.wq, o = i * 4, a = w[o], b = w[o + 1], c = w[o + 2], d = w[o + 3];
    const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x), v = this.v, p = i * 3;
    v[0] = this.wp[p] + x + d * tx + b * tz - c * ty;
    v[1] = this.wp[p + 1] + y + d * ty + c * tx - a * tz;
    v[2] = this.wp[p + 2] + z + d * tz + a * ty - b * tx;
    return v;
  }

  /** Direction from bone space to world, written to this.v. */
  dir(i, x, y, z) {
    const v = this.point(i, x, y, z), p = i * 3;
    v[0] -= this.wp[p]; v[1] -= this.wp[p + 1]; v[2] -= this.wp[p + 2];
    return v;
  }

  ensure(i) {
    if (this.done[i]) return;
    this.done[i] = 1;
    const p = this.parent[i];
    if (p < 0) return;
    this.ensure(p);
    const l = i * 3, v = this.point(p, this.lp[l], this.lp[l + 1], this.lp[l + 2]);
    this.wp[l] = v[0]; this.wp[l + 1] = v[1]; this.wp[l + 2] = v[2];
    const w = this.wq, a = p * 4, b = i * 4, L = this.lq;
    const ax = w[a], ay = w[a + 1], az = w[a + 2], aw = w[a + 3], bx = L[b], by = L[b + 1], bz = L[b + 2], bw = L[b + 3];
    w[b] = ax * bw + aw * bx + ay * bz - az * by; w[b + 1] = ay * bw + aw * by + az * bx - ax * bz;
    w[b + 2] = az * bw + aw * bz + ax * by - ay * bx; w[b + 3] = aw * bw - ax * bx - ay * by - az * bz;
  }

  /** Orient a placed bone: its -Y runs along (dx,dy,dz) and its +Z leans towards (fx,fy,fz). */
  hang(i, dx, dy, dz, fx, fy, fz) {
    let l = Math.hypot(dx, dy, dz) || 1;
    const yx = -dx / l, yy = -dy / l, yz = -dz / l;
    let xx = yy * fz - yz * fy, xy = yz * fx - yx * fz, xz = yx * fy - yy * fx;
    l = Math.hypot(xx, xy, xz);
    if (l < 1e-5) { xx = 1; xy = 0; xz = 0; l = 1; }
    xx /= l; xy /= l; xz /= l;
    basisQuat(this.wq, i * 4, xx, xy, xz, yx, yy, yz, xy * yz - xz * yy, xz * yx - xx * yz, xx * yy - xy * yx);
    this.done[i] = 1;
  }

  /** Two-bone IK. Bone b hangs from the end of a; the joint bends towards the pole direction. */
  limb(a, b, la, lb, tx, ty, tz, px, py, pz) {
    const wp = this.wp;
    this.place(a);
    const ax = wp[a * 3], ay = wp[a * 3 + 1], az = wp[a * 3 + 2];
    let dx = tx - ax, dy = ty - ay, dz = tz - az, d = Math.hypot(dx, dy, dz) || 1e-4;
    dx /= d; dy /= d; dz /= d;
    d = Math.min(Math.max(d, Math.abs(la - lb) + 1e-3), (la + lb) * 0.9995);
    const k = px * dx + py * dy + pz * dz;
    let nx = px - k * dx, ny = py - k * dy, nz = pz - k * dz;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const c = (la * la + d * d - lb * lb) / (2 * la * d), s = Math.sqrt(Math.max(0, 1 - c * c));
    const kx = ax + (dx * c + nx * s) * la, ky = ay + (dy * c + ny * s) * la, kz = az + (dz * c + nz * s) * la;
    this.hang(a, kx - ax, ky - ay, kz - az, nx, ny, nz);
    wp[b * 3] = kx; wp[b * 3 + 1] = ky; wp[b * 3 + 2] = kz;
    this.hang(b, ax + dx * d - kx, ay + dy * d - ky, az + dz * d - kz, nx, ny, nz);
  }

  /** World position from the parent, leaving rotation to the caller. */
  place(i) {
    const p = this.parent[i], l = i * 3;
    if (p < 0) return;
    const v = this.point(p, this.lp[l], this.lp[l + 1], this.lp[l + 2]);
    this.wp[l] = v[0]; this.wp[l + 1] = v[1]; this.wp[l + 2] = v[2];
  }

  /** Piston: cylinder c is pinned to its parent, rod r to its own; each points at the other. */
  strut(c, r) {
    this.place(c); this.place(r);
    const w = this.wp, a = c * 3, b = r * 3, dx = w[b] - w[a], dy = w[b + 1] - w[a + 1], dz = w[b + 2] - w[a + 2];
    this.hang(c, dx, dy, dz, 0.13, 0.02, 1); this.hang(r, -dx, -dy, -dz, 0.13, 0.02, 1);
  }

  finish() { for (let i = 0; i < this.n; i++) if (!this.done[i]) this.ensure(i); }

  /** Write 3x4 matrices and state for the vertex shader. */
  write(out) {
    const { wp, wq, scale, damage, heat, molten, sink, seed } = this;
    for (let i = 0, o = 0; i < this.n; i++, o += 16) {
      const k = i * 4, x = wq[k], y = wq[k + 1], z = wq[k + 2], w = wq[k + 3], s = scale[i], p = i * 3;
      out[o] = (1 - 2 * (y * y + z * z)) * s; out[o + 1] = 2 * (x * y - z * w) * s; out[o + 2] = 2 * (x * z + y * w) * s; out[o + 3] = wp[p];
      out[o + 4] = 2 * (x * y + z * w) * s; out[o + 5] = (1 - 2 * (x * x + z * z)) * s; out[o + 6] = 2 * (y * z - x * w) * s; out[o + 7] = wp[p + 1] - sink;
      out[o + 8] = 2 * (x * z - y * w) * s; out[o + 9] = 2 * (y * z + x * w) * s; out[o + 10] = (1 - 2 * (x * x + y * y)) * s; out[o + 11] = wp[p + 2];
      out[o + 12] = damage[i]; out[o + 13] = heat[i]; out[o + 14] = seed; out[o + 15] = molten[i];
    }
  }
}
