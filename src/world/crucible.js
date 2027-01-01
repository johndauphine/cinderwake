/**
 * What stops shots and bodies at the crucible. Both follow the outline the model is turned from (CRUCIBLE in layout.js).
 * Colliders cannot tilt and the bowl does, so it is cut into level slices, and each face of a slice stands where the
 * tilted shell really is in that direction. Shots meet fine slices; bodies, thrown things and the camera meet coarse ones.
 */
import * as THREE from 'three';

const v = (x, y, z) => new THREE.Vector3(x, y, z);

export function crucibleSolids(c) {
  const list = [], frame = new THREE.Matrix4().makeRotationY(c.turn);
  const bowl = frame.clone().multiply(new THREE.Matrix4().compose(v(0, c.lift, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(...c.tilt, 'YXZ')), v(1, 1, 1)));
  const inverse = bowl.clone().invert(), at = v(0, 0, 0), SHOT = { solid: false }, BODY = { bullets: false };

  /** A box from `near` to `far` out from (x, z) along the bearing `yaw`, `wide` across, its middle `side` off the line. */
  const block = (x, z, yaw, near, far, wide, y0, y1, flags, side = 0, surface = 'metal') => {
    const r = (near + far) / 2, s = Math.sin(yaw), q = Math.cos(yaw);
    list.push({ type: 'box', center: v(x + s * r + q * side, (y0 + y1) / 2, z + q * r - s * side), half: v(wide / 2, (y1 - y0) / 2, (far - near) / 2), yaw, surface, ...flags });
  };

  /** Radius of the untilted shell at a height on it, bands included; 0 above the rim and under the foot. */
  const profile = (y) => {
    const p = c.shell;
    if (y < p[0][1] || y > p[p.length - 1][1]) return 0;
    let r = 0;
    for (let i = 1; i < p.length; i++) if (y <= p[i][1]) { r = p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * (y - p[i - 1][1])) / (p[i][1] - p[i - 1][1] || 1); break; }
    for (const [h, b] of c.bands) if (Math.abs(y - h) < 0.12) r = Math.max(r, b + 0.03);
    return r;
  };
  const inside = (x, y, z) => { at.set(x, y, z).applyMatrix4(inverse); return Math.hypot(at.x, at.z) < profile(at.y); };
  /** How far the shell reaches from (x, z) along a bearing, at a world height. */
  const reach = (x, z, yaw, y) => {
    const s = Math.sin(yaw), q = Math.cos(yaw);
    let far = 3.6;
    while (far > 0 && !inside(x + s * far, y, z + q * far)) far -= 0.1;
    if (far <= 0) return 0;
    let out = far + 0.1;
    for (let i = 0; i < 7; i++) { const m = (far + out) / 2; if (inside(x + s * m, y, z + q * m)) far = m; else out = m; }
    return far;
  };
  /** The axis of the bowl at a world height. */
  const axis = (y) => { const o = v(0, 0, 0).applyMatrix4(bowl), d = v(0, 1, 0).transformDirection(bowl); return o.addScaledVector(d, (y - o.y) / d.y); };
  const rim = c.shell[c.shell.length - 1][1];

  /**
   * One slice with `n` pairs of faces. Below the melt it is solid; above it only the wall is, so that what is thrown in
   * lands on the melt. `fit` scales the faces: under 1 for shots, to split the error of the flats, over 1 for bodies.
   */
  const slice = (y0, y1, n, fit, flags) => {
    const open = y0 >= c.melt - 0.01, o = axis((y0 + y1) / 2), step = Math.PI / n, flat = 2 * Math.tan(step / 2);
    let { x, z } = o;
    const mean = (yaw, top = y1) => { const r = [0.12, 0.5, 0.88].map((t) => reach(x, z, yaw, y0 + (top - y0) * t)).filter((q) => q > 0); return r.length ? ((Math.min(...r) + Math.max(...r)) / 2) * fit : 0; };
    if (!open) for (let i = 0; i < 2; i++) { const dx = (mean(Math.PI / 2) - mean(-Math.PI / 2)) / 2, dz = (mean(0) - mean(Math.PI)) / 2; x += dx; z += dz; }
    for (let i = 0; i < (open ? 2 * n : n); i++) {
      const yaw = i * step;
      if (!open) { const r = mean(yaw), back = mean(yaw + Math.PI); block(x, z, yaw, -back, r, (flat * (r + back)) / 2, y0, y1, flags); continue; }
      // The rim is tilted too, so each piece of wall ends at its own height.
      const top = Math.min(y1, v(Math.sin(yaw) * 2.95, 0, Math.cos(yaw) * 2.95).applyMatrix4(inverse).setY(rim).applyMatrix4(bowl).y + 0.02), r = top > y0 + 0.02 ? mean(yaw, top) : 0;
      if (r) block(x, z, yaw, r - 0.36, r, flat * r, y0, top, flags);
    }
  };
  const stack = (levels, n, fit, flags) => { for (let i = 1; i < levels.length; i++) slice(levels[i - 1], levels[i], n, fit, flags); };
  const evenly = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const ring = (n, fit, flags) => { for (let i = 0; i < n; i++) block(0, 0, (i * Math.PI) / n, -c.ring.r * fit, c.ring.r * fit, 2 * c.ring.r * fit * Math.tan(Math.PI / n / 2), c.ring.y0, c.ring.y1, flags); };

  // The plinth is an octagon, so four crossed boxes are exact, for everything that meets it. What stands on it hides a standing body.
  for (let i = 0; i < 4; i++) {
    list.push({ type: 'box', center: v(0, c.top / 2, 0), half: v(c.r, c.top / 2, c.r * Math.tan(Math.PI / 8)), yaw: (i * Math.PI) / 4, surface: 'stone', prop: 'crucible', round: true, cover: 'high' });
  }

  // The hearth between plinth and ring beam, so nobody sees under the bowl to who stands behind it.
  for (let i = 0; i < 4; i++) block(0, 0, (i * Math.PI) / 4, -c.hearth * 0.96, c.hearth * 0.96, 2 * c.hearth * 0.96 * Math.tan(Math.PI / 8), c.top, c.ring.y0, SHOT, 0, 'stone');

  // The foot of the bowl is a shallow cone. It tips below the ring beam on the side the bowl leans to, and is a thin wedge there.
  const up = v(0, 1, 0).transformDirection(bowl), low = Math.atan2(up.x, up.z), lean = Math.hypot(up.x, up.z) / up.y;
  const [[, foot], [heel, lift]] = c.shell, rise = (lift - foot) / heel;
  for (const [y0, y1] of [[1.2, 1.235], [1.235, 1.265], [1.265, c.ring.y0]]) for (let k = -1; k <= 1; k++) {
    const y = (y0 + y1) / 2, near = (c.lift + foot - y) / (lean * Math.cos(k * 0.35) - rise), far = reach(0, 0, low + k * 0.35, y);
    if (far > near + 0.02) block(0, 0, low + k * 0.35, near, far, 0.35 * far, y0, y1, SHOT);
  }
  ring(8, 0.99, SHOT); ring(4, 1, BODY);
  stack([...evenly(c.ring.y1, 2.5, 9), ...evenly(2.5, c.melt, 6).slice(1)], 8, 0.99, SHOT);
  stack([...evenly(c.melt, 4.6, 3), ...evenly(4.6, c.lift + rim + 0.33, 8).slice(1)], 8, 0.99, SHOT);
  stack([c.ring.y1, 2.1, 2.8, c.melt], 4, 1, BODY);
  stack([c.melt, 4.6, c.lift + rim + 0.33], 4, 1, BODY);

  // Legs under the ring beam, and the flanged ribs that stand on it against the shell.
  for (let i = 0; i < 6; i++) {
    const yaw = c.turn + (i * Math.PI) / 3 + 0.3;
    block(0, 0, yaw, 2.79, 3.13, 0.34, 0.95, c.ring.y0, null);
    if (i !== 2) for (const [y0, y1, z] of [[1.64, 2.6, 3.04], [2.6, 3.05, 3.0], [3.05, 3.5, 2.95]]) block(0, 0, yaw, 2.5, z, 0.3, y0, y1, SHOT);
  }
  // Trunnion pedestals and the journals they carry.
  const p = v(0, 0, 0);
  for (const s of [-1, 1]) {
    for (const [y0, y1, w] of [[1.64, 2.25, 1.18], [2.25, 2.85, 1.06], [2.85, 3.27, 0.95], [3.27, 3.57, 1.15]]) block(0, 0, c.turn + (s * Math.PI) / 2, 2.5, y0 > 3.2 ? 3.32 : 3.29, w, y0, y1, null, -s * 0.1);
    for (const [y, w] of [[-0.28, 0.62], [0, 0.82], [0.28, 0.62]]) { p.set(s * 3.02, 2.35 + y, 0.2).applyMatrix4(bowl); block(p.x, p.z, c.turn + (s * Math.PI) / 2, -0.35, 0.35, w, p.y - 0.14, p.y + 0.14, null); }
  }
  // The frozen spill, down over the ring beam to the pool on the plinth.
  const spill = c.turn + Math.PI + 0.12;
  for (const [y0, y1, a, b, w] of [[1.05, 1.17, 2.68, 3.22, 1], [1.17, 1.45, 2.3, 2.74, 0.54], [1.45, 1.82, 2.1, 2.68, 0.54], [1.82, 2.08, 1.9, 2.52, 0.54], [2.08, 2.35, 1.7, 2.24, 0.5]]) block(0, 0, spill, a, b, w, y0, y1, SHOT, 0, 'stone');
  return list;
}
