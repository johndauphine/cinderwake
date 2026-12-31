/**
 * Shapes that follow bones, for aiming and explosions.
 *
 * volume: { shape: 'capsule', bone, a, b, radius, part }
 *       | { shape: 'sphere', bone, center, radius, part }
 *       | { shape: 'box', bone, center, half, quat?, part }        all in the bone's own space
 * Optional on any volume: `surface` (default: the owner's, else 'ceramic') and `enabled`.
 * World transforms are refreshed at most once per frame, on the first query, from bone.matrixWorld.
 */
export function createHitVolumes(THREE) {
  const sets = [], byOwner = new Map(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1), zero = new THREE.Vector3(), none = new THREE.Quaternion();
  let frame = 1;

  /** Result of the last ray(). */
  const hit = { t: 0, nx: 0, ny: 0, nz: 0, set: null, vol: null };
  let nx = 0, ny = 0, nz = 0;

  function refresh(set) {
    if (set.frame === frame) return;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < set.vols.length; i++) {
      const w = set.vols[i], o = w.def;
      if (set.frame === 0) o.bone.updateWorldMatrix(true, false);      // first use may come before the first render
      const e = o.bone.matrixWorld.elements;
      const k = Math.sqrt(Math.max(e[0] ** 2 + e[1] ** 2 + e[2] ** 2, e[4] ** 2 + e[5] ** 2 + e[6] ** 2, e[8] ** 2 + e[9] ** 2 + e[10] ** 2));
      if (w.kind === 2) {
        m.compose(o.center || zero, o.quat || none, one).premultiply(o.bone.matrixWorld).decompose(p, q, s);
        w.a.copy(p);
        m.makeRotationFromQuaternion(q);
        w.x.setFromMatrixColumn(m, 0); w.y.setFromMatrixColumn(m, 1); w.z.setFromMatrixColumn(m, 2);
        w.h.copy(o.half).multiply(s);
        w.r = w.h.length();
        w.b.copy(w.a);
      } else {
        w.a.copy(w.kind ? o.center || zero : o.a).applyMatrix4(o.bone.matrixWorld);
        if (w.kind) w.b.copy(w.a); else w.b.copy(o.b).applyMatrix4(o.bone.matrixWorld);
        w.r = o.radius * k;
      }
      x0 = Math.min(x0, w.a.x - w.r, w.b.x - w.r); x1 = Math.max(x1, w.a.x + w.r, w.b.x + w.r);
      y0 = Math.min(y0, w.a.y - w.r, w.b.y - w.r); y1 = Math.max(y1, w.a.y + w.r, w.b.y + w.r);
      z0 = Math.min(z0, w.a.z - w.r, w.b.z - w.r); z1 = Math.max(z1, w.a.z + w.r, w.b.z + w.r);
    }
    set.x = (x0 + x1) / 2; set.y = (y0 + y1) / 2; set.z = (z0 + z1) / 2;
    set.r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
    set.frame = frame;
  }

  function rayBall(c, r, ox, oy, oz, dx, dy, dz) {
    const x = ox - c.x, y = oy - c.y, z = oz - c.z, b = x * dx + y * dy + z * dz, h = b * b - (x * x + y * y + z * z - r * r);
    if (h < 0) return -1;
    const t = -b - Math.sqrt(h);
    nx = (x + dx * t) / r; ny = (y + dy * t) / r; nz = (z + dz * t) / r;
    return t;
  }

  function rayCapsule(a, b, r, ox, oy, oz, dx, dy, dz) {
    const ex = b.x - a.x, ey = b.y - a.y, ez = b.z - a.z, x = ox - a.x, y = oy - a.y, z = oz - a.z;
    const ee = ex * ex + ey * ey + ez * ez, ed = ex * dx + ey * dy + ez * dz, eo = ex * x + ey * y + ez * z;
    const xd = x * dx + y * dy + z * dz, xx = x * x + y * y + z * z, k2 = ee - ed * ed;
    let end = eo;
    if (k2 > 1e-9 * ee) {
      const k1 = ee * xd - eo * ed, k0 = ee * xx - eo * eo - r * r * ee, h = k1 * k1 - k2 * k0;
      if (h < 0) return -1;
      const t = (-k1 - Math.sqrt(h)) / k2;
      end = eo + t * ed;
      if (end > 0 && end < ee) {
        const f = end / ee;
        nx = (x + dx * t - ex * f) / r; ny = (y + dy * t - ey * f) / r; nz = (z + dz * t - ez * f) / r;
        return t;
      }
    } else end = ed > 0 ? 0 : ee;
    return rayBall(end <= 0 ? a : b, r, ox, oy, oz, dx, dy, dz);
  }

  function rayBox(w, ox, oy, oz, dx, dy, dz) {
    const x = ox - w.a.x, y = oy - w.a.y, z = oz - w.a.z;
    let t0 = -Infinity, t1 = Infinity;
    for (let k = 0; k < 3; k++) {
      const u = k === 0 ? w.x : k === 1 ? w.y : w.z, h = k === 0 ? w.h.x : k === 1 ? w.h.y : w.h.z;
      const o = x * u.x + y * u.y + z * u.z, d = dx * u.x + dy * u.y + dz * u.z;
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) return -1; continue; }
      const near = (-Math.sign(d) * h - o) / d, far = (Math.sign(d) * h - o) / d, g = -Math.sign(d);
      if (near > t0) { t0 = near; nx = u.x * g; ny = u.y * g; nz = u.z * g; }
      if (far < t1) t1 = far;
    }
    return t0 > t1 ? -1 : t0;
  }

  return {
    hit, sets, rayCapsule, rayBall,
    normal: (out) => out.set(nx, ny, nz),
    stale() { frame++; },

    register(owner, mask, volumes) {
      this.unregister(owner);
      const v3 = () => new THREE.Vector3();
      const set = {
        owner, mask, enabled: true, frame: 0, x: 0, y: 0, z: 0, r: 0, remove: () => this.unregister(owner),
        vols: volumes.map((def) => ({ def, kind: def.shape === 'capsule' ? 0 : def.shape === 'sphere' ? 1 : 2, a: v3(), b: v3(), x: v3(), y: v3(), z: v3(), h: v3(), r: 0 })),
      };
      sets.push(set);
      byOwner.set(owner, set);
      return set;
    },
    unregister(owner) {
      const set = byOwner.get(owner);
      if (!set) return;
      byOwner.delete(owner);
      sets.splice(sets.indexOf(set), 1);
    },

    ray(ox, oy, oz, dx, dy, dz, max, mask, ignore) {
      hit.set = null; hit.t = max;
      for (let i = 0; i < sets.length; i++) {
        const c = sets[i];
        if (!c.enabled || !(c.mask & mask) || c.owner === ignore) continue;
        refresh(c);
        const x = c.x - ox, y = c.y - oy, z = c.z - oz, b = x * dx + y * dy + z * dz;
        if (b < -c.r || b - c.r > hit.t || x * x + y * y + z * z - b * b > c.r * c.r) continue;
        for (let k = 0; k < c.vols.length; k++) {
          const w = c.vols[k];
          if (w.def.enabled === false) continue;
          const t = w.kind === 0 ? rayCapsule(w.a, w.b, w.r, ox, oy, oz, dx, dy, dz)
            : w.kind === 1 ? rayBall(w.a, w.r, ox, oy, oz, dx, dy, dz) : rayBox(w, ox, oy, oz, dx, dy, dz);
          if (t < 0 || t >= hit.t) continue;
          hit.t = t; hit.set = c; hit.vol = w; hit.nx = nx; hit.ny = ny; hit.nz = nz;
        }
      }
      return hit.set !== null;
    },

    /** Calls fn(set, volume, distance, closest point) for the nearest volume of each owner within reach. */
    near(x, y, z, r, mask, fn) {
      for (let i = 0; i < sets.length; i++) {
        const c = sets[i];
        if (!c.enabled || !(c.mask & mask)) continue;
        refresh(c);
        if (Math.hypot(c.x - x, c.y - y, c.z - z) > c.r + r) continue;
        let best = r, vol = null;
        for (let k = 0; k < c.vols.length; k++) {
          const w = c.vols[k];
          if (w.def.enabled === false) continue;
          p.set(x, y, z);
          let d;
          if (w.kind === 2) {
            p.sub(w.a);
            const u = THREE.MathUtils.clamp(p.dot(w.x), -w.h.x, w.h.x), v = THREE.MathUtils.clamp(p.dot(w.y), -w.h.y, w.h.y);
            const t = THREE.MathUtils.clamp(p.dot(w.z), -w.h.z, w.h.z);
            p.copy(w.a).addScaledVector(w.x, u).addScaledVector(w.y, v).addScaledVector(w.z, t);
            d = Math.hypot(p.x - x, p.y - y, p.z - z);
          } else {
            const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y, ez = w.b.z - w.a.z, l = ex * ex + ey * ey + ez * ez;
            const t = l > 0 ? THREE.MathUtils.clamp(((x - w.a.x) * ex + (y - w.a.y) * ey + (z - w.a.z) * ez) / l, 0, 1) : 0;
            p.set(w.a.x + ex * t, w.a.y + ey * t, w.a.z + ez * t);
            d = Math.max(0, Math.hypot(p.x - x, p.y - y, p.z - z) - w.r);
          }
          if (d < best) { best = d; vol = w; s.copy(p); }
        }
        if (vol) fn(c, vol, best, s);
      }
    },
  };
}