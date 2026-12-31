/**
 * Static colliders: yawed boxes and ramps in a uniform XZ grid.
 *
 * Every moving thing that is round (character capsules, camera sphere, ragdoll and rope particles) is an upright
 * segment with a radius, so one exact distance function, `segDist`, serves them all, and one cast built on it.
 *
 * Ramp: a box whose top face is tilted. `center` and `half` give its bounding box; the top is at full height at
 * local +Z and `rise` lower at local -Z (default: the full height, a pure wedge).
 *
 * Flags: `bullets: false` (railings, invisible bounds) blocks everything that moves but lets shots and sight through;
 * `solid: false` is the reverse, seen by rays only. Other flags are carried along on hit.object and ignored here.
 */
const N = 96, CELL = 2, ORIGIN = (N * CELL) / 2;
const WIDE = 400;            // colliders covering more cells than this skip the grid and are always tested
const TOUCH = 1e-4;

const cellOf = (v) => {
  const i = Math.floor((v + ORIGIN) / CELL);
  return i < 0 ? 0 : i >= N ? N - 1 : i;   // everything outside lands in the border cells, so nothing is lost
};

/** Result of the last segDist / rayStatic call. */
export const D = { d: 0, nx: 0, ny: 0, nz: 0, px: 0, py: 0, pz: 0 };

let nextId = 1;
function makeProxy(ref) {
  const { center, half } = ref, yaw = ref.yaw || 0;
  const p = {
    id: nextId++, ref, stamp: 0, ramp: ref.type === 'ramp', surface: ref.surface || 'stone', solid: ref.solid !== false, shots: ref.bullets !== false,
    cx: center.x, cy: center.y, cz: center.z, hx: half.x, hy: half.y, hz: half.z,
    c: Math.cos(yaw), s: Math.sin(yaw), rise: 0, tny: 1, tnz: 0,
    x0: 0, x1: 0, y0: center.y - half.y, y1: center.y + half.y, z0: 0, z1: 0,
    ix0: 0, ix1: 0, iz0: 0, iz1: 0, wide: false,
  };
  if (p.ramp) {
    p.rise = Math.min(Math.max(ref.rise ?? 2 * half.y, 0), 2 * half.y);
    const l = Math.hypot(p.rise, 2 * half.z);
    p.tny = (2 * half.z) / l;
    p.tnz = -p.rise / l;
  }
  const ex = Math.abs(p.c) * half.x + Math.abs(p.s) * half.z, ez = Math.abs(p.s) * half.x + Math.abs(p.c) * half.z;
  p.x0 = p.cx - ex; p.x1 = p.cx + ex; p.z0 = p.cz - ez; p.z1 = p.cz + ez;
  p.ix0 = cellOf(p.x0); p.ix1 = cellOf(p.x1); p.iz0 = cellOf(p.z0); p.iz1 = cellOf(p.z1);
  p.wide = (p.ix1 - p.ix0 + 1) * (p.iz1 - p.iz0 + 1) > WIDE;
  return p;
}

const rampTop = (p, z) => p.hy - p.rise + (p.rise * (z + p.hz)) / (2 * p.hz);

/**
 * Signed distance from the upright segment (x, y0..y1, z) to a collider. Fills D with the distance, the outward
 * normal and the closest point on the collider. Negative when the segment itself is inside.
 */
export function segDist(p, x, y0, y1, z) {
  const ox = x - p.cx, oz = z - p.cz, a0 = y0 - p.cy, a1 = y1 - p.cy;
  const lx = p.c * ox - p.s * oz, lz = p.s * ox + p.c * oz;
  const { hx, hy, hz } = p;
  const qx = lx < -hx ? -hx : lx > hx ? hx : lx;
  const ex = lx - qx;
  let qy, qz, ey = 0, ez = 0;
  let nx = 0, ny = 0, nz = 0, d;

  if (!p.ramp) {
    qz = lz < -hz ? -hz : lz > hz ? hz : lz;
    ez = lz - qz;
    if (a0 > hy) { ey = a0 - hy; qy = hy; }
    else if (a1 < -hy) { ey = a1 + hy; qy = -hy; }
    else qy = 0.5 * (Math.max(a0, -hy) + Math.min(a1, hy));
  } else {
    const inZ = lz >= -hz && lz <= hz;
    if (inZ && a0 <= rampTop(p, lz) && a1 >= -hy) {
      qz = lz;
      qy = 0.5 * (Math.max(a0, -hy) + Math.min(a1, rampTop(p, lz)));
    } else {
      // Nearest of: lower end to the sloped top, upper end to the base, and the two upright sides.
      const lo = hy - p.rise, dz = 2 * hz;
      let t = ((lz + hz) * dz + (a0 - lo) * p.rise) / (dz * dz + p.rise * p.rise);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      qz = -hz + t * dz; qy = lo + t * p.rise;
      ez = lz - qz; ey = a0 - qy;
      let best = ey * ey + ez * ez;
      const bz = lz < -hz ? -hz : lz > hz ? hz : lz;
      let gz = lz - bz, gy = a1 + hy;
      if (gy < 0 && gy * gy + gz * gz < best) { best = gy * gy + gz * gz; qz = bz; qy = -hy; ez = gz; ey = gy; }
      if (!inZ) {
        const top = lz < 0 ? lo : hy;
        gy = a0 > top ? a0 - top : a1 < -hy ? a1 + hy : 0;
        if (gy * gy + gz * gz < best) {
          qz = bz; ez = gz; ey = gy;
          qy = gy > 0 ? top : gy < 0 ? -hy : 0.5 * (Math.max(a0, -hy) + Math.min(a1, top));
        }
      }
    }
  }

  const d2 = ex * ex + ey * ey + ez * ez;
  if (d2 > 1e-16) {
    d = Math.sqrt(d2);
    nx = ex / d; ny = ey / d; nz = ez / d;
  } else {
    // Inside: leave through the nearest face.
    d = hx - Math.abs(lx); nx = lx < 0 ? -1 : 1;
    let q = hz - lz;
    if (q < d) { d = q; nx = 0; nz = 1; }
    q = lz + hz;
    if (q < d && 2 * hy - p.rise > 1e-3) { d = q; nx = 0; nz = -1; }
    q = a1 + hy;
    if (q < d) { d = q; nx = nz = 0; ny = -1; }
    q = p.ramp ? (rampTop(p, lz) - a0) * p.tny : hy - a0;
    if (q < d) { d = q; nx = 0; ny = p.tny; nz = p.tnz; }
    d = -d;
  }
  D.d = d;
  D.nx = p.c * nx + p.s * nz; D.ny = ny; D.nz = -p.s * nx + p.c * nz;
  D.px = p.cx + p.c * qx + p.s * qz; D.py = p.cy + qy; D.pz = p.cz - p.s * qx + p.c * qz;
  return d;
}

/** Ray against one collider. Returns the distance or -1, and fills D's normal. Rays that start inside miss. */
export function rayStatic(p, ox, oy, oz, dx, dy, dz, max) {
  const rx = ox - p.cx, rz = oz - p.cz, ly = oy - p.cy;
  const lx = p.c * rx - p.s * rz, lz = p.s * rx + p.c * rz;
  const vx = p.c * dx - p.s * dz, vz = p.s * dx + p.c * dz;
  let t0 = -Infinity, t1 = max, nx = 0, ny = 0, nz = 0;
  for (let k = 0; k < 6; k++) {
    // Outward plane k: a is the distance outside it, b the speed towards the outside.
    let a, b;
    if (k === 0) { a = lx - p.hx; b = vx; }
    else if (k === 1) { a = -lx - p.hx; b = -vx; }
    else if (k === 2) { a = lz - p.hz; b = vz; }
    else if (k === 3) { a = -lz - p.hz; b = -vz; }
    else if (k === 4) { a = -ly - p.hy; b = -dy; }
    else { a = (ly - p.hy) * p.tny + (lz - p.hz) * p.tnz; b = dy * p.tny + vz * p.tnz; }
    if (b > -1e-12 && b < 1e-12) { if (a > 0) return -1; continue; }
    const t = -a / b;
    if (b < 0) {
      if (t > t0) {
        t0 = t;
        nx = k === 0 ? 1 : k === 1 ? -1 : 0;
        ny = k === 4 ? -1 : k === 5 ? p.tny : 0;
        nz = k === 2 ? 1 : k === 3 ? -1 : k === 5 ? p.tnz : 0;
      }
    } else if (t < t1) t1 = t;
    if (t0 > t1) return -1;
  }
  if (t0 < 0) return -1;
  D.nx = p.c * nx + p.s * nz; D.ny = ny; D.nz = -p.s * nx + p.c * nz;
  return t0;
}

export function createStatics() {
  const cells = Array.from({ length: N * N }, () => []);
  const wide = [], byRef = new Map();
  let stamp = 0;

  function rayList(list, ox, oy, oz, dx, dy, dz, shot) {
    const hit = grid.hit;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p.stamp === stamp) continue;
      p.stamp = stamp;
      if (shot && !p.shots) continue;
      const t = rayStatic(p, ox, oy, oz, dx, dy, dz, hit.t);
      if (t >= 0 && t < hit.t) { hit.t = t; hit.proxy = p; hit.nx = D.nx; hit.ny = D.ny; hit.nz = D.nz; }
    }
  }

  const grid = {
    /** Filled by query(); valid until the next query. */
    found: [], count: 0,
    /** Filled by cast(): distance, normal, contact point, collider. */
    hit: { t: 0, nx: 0, ny: 0, nz: 0, px: 0, py: 0, pz: 0, proxy: null },
    get size() { return byRef.size; },
    has: (ref) => byRef.has(ref),

    add(ref) {
      if (byRef.has(ref)) return;
      const p = makeProxy(ref);
      byRef.set(ref, p);
      if (p.wide) { wide.push(p); return; }
      for (let z = p.iz0; z <= p.iz1; z++) for (let x = p.ix0; x <= p.ix1; x++) cells[z * N + x].push(p);
    },

    /** Returns the removed proxy (its bounds tell the caller what to wake), or null. */
    remove(ref) {
      const p = byRef.get(ref);
      if (!p) return null;
      byRef.delete(ref);
      if (p.wide) wide.splice(wide.indexOf(p), 1);
      else {
        for (let z = p.iz0; z <= p.iz1; z++) {
          for (let x = p.ix0; x <= p.ix1; x++) {
            const list = cells[z * N + x];
            list[list.indexOf(p)] = list[list.length - 1];
            list.pop();
          }
        }
      }
      return p;
    },

    /** Matches the grid to a list that others may have edited directly. onRemove gets each dropped proxy. */
    sync(list, onRemove) {
      const keep = new Set(list);
      for (const ref of [...byRef.keys()]) if (!keep.has(ref)) onRemove?.(grid.remove(ref));
      for (const ref of list) grid.add(ref);
    },

    query(x0, y0, z0, x1, y1, z1) {
      const out = grid.found;
      let n = 0;
      stamp++;
      for (let i = 0; i < wide.length; i++) {
        const p = wide[i];
        if (p.solid && p.x0 <= x1 && p.x1 >= x0 && p.y0 <= y1 && p.y1 >= y0 && p.z0 <= z1 && p.z1 >= z0) out[n++] = p;
      }
      const ix0 = cellOf(x0), ix1 = cellOf(x1), iz0 = cellOf(z0), iz1 = cellOf(z1);
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const list = cells[iz * N + ix];
          for (let i = 0; i < list.length; i++) {
            const p = list[i];
            if (p.stamp === stamp) continue;
            p.stamp = stamp;
            if (p.solid && p.x0 <= x1 && p.x1 >= x0 && p.y0 <= y1 && p.y1 >= y0 && p.z0 <= z1 && p.z1 >= z0) out[n++] = p;
          }
        }
      }
      return (grid.count = n);
    },

    /**
     * Sweeps an upright capsule (a sphere when y0 === y1) along a unit direction. At each step the closest feature
     * gives a plane that separates the shapes, so advancing to that plane can never pass through anything.
     */
    cast(x, y0, y1, z, r, dx, dy, dz, max, shot = false) {
      const hit = grid.hit;
      hit.proxy = null;
      hit.t = max;
      let facing = 0;
      // Long casts go in pieces so that a diagonal does not gather half of the arena.
      for (let from = 0; from < max && !hit.proxy; from += 8) {
        const to = Math.min(from + 8, max), e = r + 0.01;
        const ax = x + dx * from, bx = x + dx * to, ay = dy * from, by = dy * to, az = z + dz * from, bz = z + dz * to;
        const n = grid.query(Math.min(ax, bx) - e, y0 + Math.min(ay, by) - e, Math.min(az, bz) - e,
          Math.max(ax, bx) + e, y1 + Math.max(ay, by) + e, Math.max(az, bz) + e);
        for (let i = 0; i < n; i++) {
          const p = grid.found[i];
          if (shot && !p.shots) continue;
          let t = 0;
          for (let k = 0; k < 32; k++) {
            const gap = segDist(p, x + dx * t, y0 + dy * t, y1 + dy * t, z + dz * t) - r;
            const vn = D.nx * dx + D.ny * dy + D.nz * dz;
            if (vn > -1e-5) break;
            if (gap < TOUCH) {
              // On a tie the surface met most squarely wins: the floor beats the wall beside it.
              if (t < hit.t - 1e-5 || (hit.proxy && t <= hit.t + 1e-5 && vn < facing)) {
                hit.t = t; hit.proxy = p; facing = vn;
                hit.nx = D.nx; hit.ny = D.ny; hit.nz = D.nz; hit.px = D.px; hit.py = D.py; hit.pz = D.pz;
              }
              break;
            }
            t -= gap / vn;
            if (t > hit.t + 1e-5) break;
          }
        }
      }
      return hit.proxy !== null;
    },

    /**
     * Nearest collider along a ray. Fills `hit` (point included) and returns true if there is one. With `shot` it
     * passes through colliders flagged bullets: false.
     */
    ray(ox, oy, oz, dx, dy, dz, max, shot = false) {
      const hit = grid.hit;
      hit.proxy = null;
      hit.t = max;
      stamp++;
      rayList(wide, ox, oy, oz, dx, dy, dz, shot);
      let ix = Math.floor((ox + ORIGIN) / CELL), iz = Math.floor((oz + ORIGIN) / CELL);
      const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
      const tx = Math.abs(dx) > 1e-9 ? CELL / Math.abs(dx) : Infinity, tz = Math.abs(dz) > 1e-9 ? CELL / Math.abs(dz) : Infinity;
      let nx = tx === Infinity ? Infinity : ((ix + (dx > 0 ? 1 : 0)) * CELL - ORIGIN - ox) / dx;
      let nz = tz === Infinity ? Infinity : ((iz + (dz > 0 ? 1 : 0)) * CELL - ORIGIN - oz) / dz;
      for (let enter = 0; enter <= hit.t;) {
        const cx = ix < 0 ? 0 : ix >= N ? N - 1 : ix, cz = iz < 0 ? 0 : iz >= N ? N - 1 : iz;
        rayList(cells[cz * N + cx], ox, oy, oz, dx, dy, dz, shot);
        if (nx < nz) { enter = nx; nx += tx; ix += sx; } else { enter = nz; nz += tz; iz += sz; }
        if (enter === Infinity) break;
      }
      if (!hit.proxy) return false;
      hit.px = ox + dx * hit.t; hit.py = oy + dy * hit.t; hit.pz = oz + dz * hit.t;
      return true;
    },
  };
  return grid;
}
