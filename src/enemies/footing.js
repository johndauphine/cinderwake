/**
 * Footholds for the Crucible Saint. A landing spot must be clear for the foot coming down on it and for the whole
 * shin, from the knee, both when the foot lands and at the end of the stance, when the body has moved on. Clear
 * ground is best, the top of something low is next. Failing both the foot stays where it was, or comes in under its hip
 * if the body has left it too far behind.
 */
import * as THREE from 'three';

const DOWN = new THREE.Vector3(0, -1, 0);
const HIGH = 3.2, WIDE = 0.3;            // how far up a landing foot is tested, and its half thickness with some room
const SHIN = 0.24, SOLE = 0.45;            // half thickness of the shin, and how far above the foot its test ends
const CLEAR = 0.15, STEP_UP = 1.45, STEP_DOWN = 0.6; // a floor may be this uneven; a prop may be this tall and still be stood on; no leg reaches lower
/** Reach from the hip in metres, turn from the leg's own bearing in radians, and room to leave the other feet. */
const REACH = [{ near: 1.3, far: 3, swing: 0.6, apart: 0.7 }, { near: 0.6, far: 3.2, swing: 1.15, apart: 0.5 }, { near: 0.1, far: 3.2, swing: 1.8, apart: 0.35 }];

export function createFooting(ctx, ground) {
  const S = ctx.systems, from = new THREE.Vector3(), dir = new THREE.Vector3(), knee = new THREE.Vector3(), found = { top: 0, floor: 0 };
  const live = () => S.physics && !S.physics.stub && S.physics.sphereCast;

  /** Height of the first thing a foot would meet on its way down at (x, z). */
  function probe(x, z) {
    found.floor = found.top = ground(x, z);
    if (!live()) return found;
    const hit = S.physics.sphereCast(from.set(x, found.floor + HIGH, z), DOWN, WIDE, HIGH);
    if (hit) found.top = Math.max(found.floor, found.floor + HIGH - hit.dist - WIDE);
    return found;
  }

  /**
   * True when something stands between the foot at (x, y, z) and its knee. Cast upwards, as the knee may be in a wall;
   * a sweep ignores whatever it starts inside, so the ankle is tested by itself.
   */
  function blocked(kx, ky, kz, x, y, z) {
    if (!live()) return false;
    dir.set(kx - x, ky - y, kz - z);
    const l = dir.length() - SOLE;
    dir.normalize();
    from.set(x, y, z).addScaledVector(dir, SOLE);
    return l > 0 && (S.physics.overlapSphere(from, SHIN * 0.6, 1).length > 0 || !!S.physics.sphereCast(from, dir, SHIN, l));
  }

  /** The knee of a leg standing at (x, y, z), by the same two-bone solution the pose uses. */
  function bend(leg, bodyX, bodyZ, bearing, x, y, z) {
    const sx = Math.sin(bearing), cz = Math.cos(bearing), ax = bodyX + sx * leg.hipR, az = bodyZ + cz * leg.hipR, ay = ground(bodyX, bodyZ) + leg.stand + leg.hipY;
    let dx = x - ax, dy = y - ay, dz = z - az, d = Math.hypot(dx, dy, dz);
    dx /= d; dy /= d; dz /= d;
    d = Math.min(Math.max(d, Math.abs(leg.upper - leg.lower) + 1e-3), leg.upper + leg.lower);
    const k = sx * 0.35 * dx + dy + cz * 0.35 * dz, nx = sx * 0.35 - k * dx, ny = 1 - k * dy, nz = cz * 0.35 - k * dz, n = Math.hypot(nx, ny, nz) || 1;
    const c = (leg.upper ** 2 + d * d - leg.lower ** 2) / (2 * leg.upper * d), s = Math.sqrt(Math.max(0, 1 - c * c)) / n;
    return knee.set(ax + (dx * c + nx * s) * leg.upper, ay + (dy * c + ny * s) * leg.upper, az + (dz * c + nz * s) * leg.upper);
  }

  /**
   * Where leg i should land when it wants (x, z). leg: the rig's dimensions; bodyX, bodyZ: where the body will be;
   * goX, goZ: how far it travels while the foot stands; bearing: the leg's own, in world space. Writes
   * { x, y, z, over }; over is what the swing must clear.
   */
  function choose(e, i, x, z, bodyX, bodyZ, goX, goZ, bearing, leg, out) {
    const f = i * 8, hx = bodyX + Math.sin(bearing) * leg.hipR, hz = bodyZ + Math.cos(bearing) * leg.hipR, level = ground(bodyX, bodyZ);
    /** 0 for clear ground, 1 for a low top, 2 for neither; leaves the height in found.y. */
    const rate = (tx, tz) => {
      const p = probe(tx, tz), up = p.top - p.floor;
      p.y = up > CLEAR ? p.top : p.floor;
      if (up > STEP_UP || p.y - level > STEP_UP || level - p.y > STEP_DOWN) return 2;
      for (const t of [0, 1]) { const k = bend(leg, bodyX + goX * t, bodyZ + goZ * t, bearing, tx, p.y, tz); if (blocked(k.x, k.y, k.z, tx, p.y, tz)) return 2; }
      return up > CLEAR ? 1 : 0;
    };
    const out0 = Math.hypot(x - hx, z - hz), far = REACH[2].far + 0.1;
    if (out0 > far) { x = hx + ((x - hx) * far) / out0; z = hz + ((z - hz) * far) / out0; }
    let best = rate(x, z);
    out.x = x; out.z = z; out.y = found.y;
    if (best) {
      let cost = best === 1 ? 2 : Infinity;
      REACH.forEach((o, tier) => {
        for (let r = 0.4; r < 2.5 && cost >= 1 + tier; r += 0.4) for (let k = 0; k < 14; k++) {
          const a = bearing + (k / 14) * Math.PI * 2, tx = x + Math.sin(a) * r, tz = z + Math.cos(a) * r, d = Math.hypot(tx - hx, tz - hz);
          if (d < o.near || d > o.far) continue;
          let off = Math.atan2(tx - bodyX, tz - bodyZ) - bearing;
          off = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
          if (off > o.swing || off * 0.5 + tier >= cost) continue;
          let crossed = false;
          for (let n = 0; n < 6; n++) if (n !== i && Math.hypot(e.feet[n * 8] - tx, e.feet[n * 8 + 2] - tz) < o.apart) crossed = true;
          if (crossed) continue;
          const kind = rate(tx, tz), c = off * 0.5 + tier + kind * 2;
          if (kind < 2 && c < cost) { cost = c; best = kind; out.x = tx; out.z = tz; out.y = found.y; }
        }
      });
      if (cost === Infinity) {
        if (Math.hypot(e.feet[f] - hx, e.feet[f + 2] - hz) < 1.6) { out.x = e.feet[f]; out.z = e.feet[f + 2]; out.y = e.feet[f + 1]; } else { out.x = hx; out.z = hz; out.y = ground(hx, hz); }
      }
    }
    const p = probe((e.feet[f] + out.x) / 2, (e.feet[f + 2] + out.z) / 2);
    out.over = Math.min(STEP_UP, Math.max(0, p.top - Math.max(out.y, e.feet[f + 1])));
    return out;
  }

  return { choose, blocked };
}
