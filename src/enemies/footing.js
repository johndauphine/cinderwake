/**
 * Footholds for the Crucible Saint. Its legs come down like posts, so each landing spot is tested from above: clear
 * ground if there is any within the leg's reach, otherwise the top of whatever stands there.
 */
import * as THREE from 'three';

const DOWN = new THREE.Vector3(0, -1, 0);
const HIGH = 3.2, WIDE = 0.3;            // how far up the leg is tested, and its half thickness
const CLEAR = 0.15, STEP_UP = 1.45;      // a floor may be this uneven; a prop may be this tall and still be stood on
const NEAR = 0.8, FAR = 2.5, SWING = 0.6; // reach from the hip in metres, and from the leg's own bearing in radians

export function createFooting(ctx, ground) {
  const S = ctx.systems, from = new THREE.Vector3(), found = { top: 0, floor: 0 };

  /** Height of the first thing a leg would meet on its way down at (x, z). */
  function probe(x, z) {
    found.floor = found.top = ground(x, z);
    if (!S.physics || S.physics.stub || !S.physics.sphereCast) return found;
    const hit = S.physics.sphereCast(from.set(x, found.floor + HIGH, z), DOWN, WIDE, HIGH);
    if (hit) found.top = Math.max(found.floor, found.floor + HIGH - hit.dist - WIDE);
    return found;
  }

  /**
   * Where leg i should land when it wants (x, z). bodyX, bodyZ: where the body will be; bearing: the leg's own, in
   * world space; hip: distance of the hip from the middle. Writes { x, y, z, over }; over is what the swing must clear.
   */
  return function foothold(e, i, x, z, bodyX, bodyZ, bearing, hip, out) {
    let p = probe(x, z);
    out.x = x; out.z = z; out.y = p.floor;
    if (p.top - p.floor > CLEAR) {
      let best = Infinity;
      const lone = p.top - p.floor <= STEP_UP ? p.top : p.floor, hx = bodyX + Math.sin(bearing) * hip, hz = bodyZ + Math.cos(bearing) * hip;
      for (let r = 0.4; r < 2.5 && best === Infinity; r += 0.4) for (let k = 0; k < 14; k++) {
        const a = bearing + (k / 14) * Math.PI * 2, tx = x + Math.sin(a) * r, tz = z + Math.cos(a) * r, d = Math.hypot(tx - hx, tz - hz);
        if (d < NEAR || d > FAR) continue;
        let off = Math.atan2(tx - bodyX, tz - bodyZ) - bearing;
        off = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
        if (off > SWING || off >= best) continue;
        let crossed = false;
        for (let n = 0; n < 6; n++) if (n !== i && Math.hypot(e.feet[n * 8] - tx, e.feet[n * 8 + 2] - tz) < 0.7) crossed = true;
        if (crossed) continue;
        p = probe(tx, tz);
        if (p.top - p.floor < CLEAR) { best = off; out.x = tx; out.z = tz; out.y = p.floor; }
      }
      if (best === Infinity) out.y = lone;
    }
    const f = i * 8;
    p = probe((e.feet[f] + out.x) / 2, (e.feet[f + 2] + out.z) / 2);
    out.over = Math.min(STEP_UP, Math.max(0, p.top - Math.max(out.y, e.feet[f + 1])));
    return out;
  };
}
