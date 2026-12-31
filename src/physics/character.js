/**
 * Character movement: an upright capsule swept against the static grid.
 *
 * body: { pos: Vector3 at the feet, radius = 0.38, height = 1.9, stepHeight = 0.35, mass = 100, solid = true }
 * Written back: grounded, groundNormal, groundSurface, wall (bool) and wallNormal, moved (actual displacement),
 * and stepOffset, which eases to 0 after a step. Draw the character at pos.y + stepOffset to hide the snap.
 */
import { D, segDist } from './statics.js';

const WALK = 0.64;       // cos of the steepest walkable slope, about 50 degrees
const STALE = 30;        // calls to tick() after which a body that stopped moving no longer blocks others
const PUSH_SPEED = 3;    // metres per second, cap on separation between characters

export function createCharacters(grid, THREE) {
  const bodies = [];
  let clock = 0;
  const px = new Float64Array(12);   // planes met during one slide

  function adopt(body) {
    body.radius ??= 0.38;
    body.height ??= 1.9;
    body.stepHeight ??= 0.35;
    body.mass ??= 100;
    body.solid ??= true;
    body.grounded ??= false;
    body.groundNormal ??= new THREE.Vector3(0, 1, 0);
    body.groundSurface ??= 'stone';
    body.wall = false;
    body.wallNormal ??= new THREE.Vector3();
    body.moved ??= new THREE.Vector3();
    body.stepOffset ??= 0;
    bodies.push(body);
  }

  const cast = (b, dx, dy, dz, max) =>
    grid.cast(b.pos.x, b.pos.y + b.radius, b.pos.y + b.height - b.radius, b.pos.z, b.radius, dx, dy, dz, max);

  /** Can the contact in grid.hit carry a character whose feet were at `feet`? Ledge edges count as their top face. */
  function carries(b, feet) {
    const h = grid.hit, p = h.proxy;
    if (h.ny >= WALK) return true;
    if (h.py - feet > b.stepHeight + 0.01 || p.tny < WALK) return false;
    if (!p.ramp) return h.py > p.y1 - 1e-3;
    const lz = p.s * (h.px - p.cx) + p.c * (h.pz - p.cz);
    return h.py - p.cy > p.hy - p.rise + (p.rise * (lz + p.hz)) / (2 * p.hz) - 1e-3;
  }

  function stand(b) {
    const h = grid.hit, p = h.proxy;
    b.grounded = true;
    b.groundSurface = p.surface;
    if (p.tny >= WALK) b.groundNormal.set(p.s * p.tnz, p.tny, p.c * p.tnz);
    if (h.ny >= WALK && Math.abs(h.ny - p.tny) > 0.02 && h.py < p.y1 - 0.02) b.groundNormal.set(h.nx, h.ny, h.nz);
  }

  function depenetrate(b) {
    const r = b.radius, pos = b.pos;
    for (let pass = 0; pass < 6; pass++) {
      const n = grid.query(pos.x - r, pos.y, pos.z - r, pos.x + r, pos.y + b.height, pos.z + r);
      let worst = -1e-3, nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < n; i++) {
        const gap = segDist(grid.found[i], pos.x, pos.y + r, pos.y + b.height - r, pos.z) - r;
        if (gap < worst) { worst = gap; nx = D.nx; ny = D.ny; nz = D.nz; }
      }
      if (worst === -1e-3) return;
      pos.x -= nx * worst; pos.y -= ny * worst; pos.z -= nz * worst;
    }
  }

  /** Up, over and down. Leaves the body on the step and returns true, or restores it. */
  function tryStep(b, mx, mz) {
    const pos = b.pos, x = pos.x, y = pos.y, z = pos.z, len = Math.hypot(mx, mz);
    if (len < 1e-5) return false;
    const up = cast(b, 0, 1, 0, b.stepHeight) ? grid.hit.t : b.stepHeight;
    pos.y += up;
    const go = cast(b, mx / len, 0, mz / len, len) ? grid.hit.t : len;
    pos.x += (mx / len) * go; pos.z += (mz / len) * go;
    if (up > 0.01 && go > 1e-4 && cast(b, 0, -1, 0, up + 0.01) && carries(b, y)) {
      pos.y -= grid.hit.t;
      if (pos.y > y + 1e-4) { stand(b); return true; }
    }
    pos.x = x; pos.y = y; pos.z = z;
    return false;
  }

  function slide(b, mx, my, mz, walking) {
    const pos = b.pos;
    const wx0 = mx, wy0 = my, wz0 = mz;
    let planes = 0, landed = false;
    for (let it = 0; it < 4; it++) {
      const len = Math.hypot(mx, my, mz);
      if (len < 1e-7) break;
      const dx = mx / len, dy = my / len, dz = mz / len;
      const blocked = cast(b, dx, dy, dz, len);
      const h = grid.hit, go = blocked ? h.t : len;
      pos.x += dx * go; pos.y += dy * go; pos.z += dz * go;
      if (!blocked) break;
      const left = 1 - go / len;
      mx *= left; my *= left; mz *= left;
      let nx = h.nx, ny = h.ny, nz = h.nz;
      if (ny >= WALK) {
        if (!walking && my < 0) { stand(b); landed = true; my = 0; }
      } else if (Math.abs(ny) < 0.98) {
        const wx = nx, wz = nz;
        if (walking) {
          if (tryStep(b, mx, mz)) break;
          // Steep faces act as upright walls while walking, so nobody creeps up them.
          const l = Math.hypot(nx, nz);
          nx /= l; nz /= l; ny = 0;
        }
        b.wall = true;
        b.wallNormal.set(wx, 0, wz).normalize();
      }
      let into = mx * nx + my * ny + mz * nz;
      if (into < 0) { mx -= nx * into; my -= ny * into; mz -= nz * into; }
      // In a corner, follow the crease between two planes; with a third plane, stop. This is what prevents jitter.
      for (let k = 0; k < planes; k++) {
        const ax = px[k * 3], ay = px[k * 3 + 1], az = px[k * 3 + 2];
        if (mx * ax + my * ay + mz * az >= -1e-9) continue;
        const cx = ay * nz - az * ny, cy = az * nx - ax * nz, cz = ax * ny - ay * nx, cc = cx * cx + cy * cy + cz * cz;
        into = cc > 1e-8 ? (mx * cx + my * cy + mz * cz) / cc : 0;
        mx = cx * into; my = cy * into; mz = cz * into;
        for (let q = 0; q < planes; q++) {
          if (q !== k && mx * px[q * 3] + my * px[q * 3 + 1] + mz * px[q * 3 + 2] < -1e-9) mx = my = mz = 0;
        }
        break;
      }
      // Never let a wall turn the move back on itself: that is how a body rattles in an open corner.
      if (mx * wx0 + my * wy0 + mz * wz0 <= 0) break;
      px[planes * 3] = nx; px[planes * 3 + 1] = ny; px[planes * 3 + 2] = nz;
      planes++;
    }
    return landed;
  }

  return {
    list: bodies,

    tick(dt) {
      clock++;
      for (let i = bodies.length - 1; i >= 0; i--) {
        const b = bodies[i];
        if (clock - b._seen > STALE) { bodies[i] = bodies[bodies.length - 1]; bodies.pop(); }
      }
    },

    remove(body) {
      const i = bodies.indexOf(body);
      if (i >= 0) bodies.splice(i, 1);
    },

    /**
     * Moves the body by vel * dt. The caller owns gravity (subtract it from vel.y each step). vel.y is zeroed on
     * landing, on the ground and against ceilings; horizontal velocity is left alone.
     */
    move(body, vel, dt) {
      if (!bodies.includes(body)) adopt(body);
      body._seen = clock;
      const pos = body.pos, x0 = pos.x, y0 = pos.y, z0 = pos.z;
      const was = body.grounded && vel.y <= 0;
      body.wall = false;
      depenetrate(body);

      let mx = vel.x * dt, mz = vel.z * dt;
      if (body.solid) {
        let sx = 0, sz = 0;
        for (let i = 0; i < bodies.length; i++) {
          const o = bodies[i];
          if (o === body || !o.solid || o.pos.y > pos.y + body.height || o.pos.y + o.height < pos.y) continue;
          let dx = pos.x - o.pos.x, dz = pos.z - o.pos.z, d = Math.hypot(dx, dz);
          const gap = d - body.radius - o.radius;
          if (gap >= 0) continue;
          if (d < 1e-4) { dx = i & 1 ? 1 : -1; dz = 0; d = 1; }
          const k = (-gap / d) * (o.mass / (o.mass + body.mass)) * 0.5;
          sx += dx * k; sz += dz * k;
        }
        const s = Math.hypot(sx, sz), cap = PUSH_SPEED * dt;
        if (s > cap) { sx *= cap / s; sz *= cap / s; }
        mx += sx; mz += sz;
      }

      if (was) {
        const g = body.groundNormal;
        body.grounded = false;
        slide(body, mx, -(g.x * mx + g.z * mz) / g.y, mz, true);
        const from = pos.y;
        if (body.grounded) vel.y = 0;             // a step already put it on its feet
        else if (cast(body, 0, -1, 0, body.stepHeight + 0.02) && carries(body, pos.y - grid.hit.t)) {
          pos.y -= grid.hit.t;
          stand(body);
          vel.y = 0;
        }
        // Only sudden changes are eased; slopes already move smoothly.
        const jump = pos.y - y0, slope = Math.hypot(mx, mz) * 1.2 + 0.004;
        if (Math.abs(jump) > slope || Math.abs(from - pos.y) > slope) body.stepOffset -= jump;
      } else {
        body.grounded = false;
        const landed = slide(body, mx, vel.y * dt, mz, false);
        const fell = (pos.y - y0) / dt;
        if (landed) vel.y = 0;
        else if (vel.y > 0) vel.y = Math.min(vel.y, Math.max(0, fell));
        else {
          // Wedged between steep faces: treat it as ground so nobody is stuck falling on the spot.
          if (vel.y < -1.5 && fell > -0.02) { body.grounded = true; body.groundNormal.set(0, 1, 0); vel.y = 0; }
          else vel.y = Math.max(vel.y, fell - 0.5);
        }
      }
      const lim = body.stepHeight;
      body.stepOffset = Math.min(lim, Math.max(-lim, body.stepOffset)) * Math.exp(-14 * dt);
      body.moved.set(pos.x - x0, pos.y - y0, pos.z - z0);
      return body;
    },
  };
}
