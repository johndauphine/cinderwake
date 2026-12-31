/**
 * Shoulder camera (DESIGN.md section 2): a boom from the shoulder, pulled in by a swept sphere, with aim zoom, shoulder
 * swap, a low swaying run, cover framing and recoil. The view direction is always exactly yaw and pitch plus recoil and
 * sway, so the reticle never drifts from where the player points.
 */
import * as THREE from 'three';
import { Spring, ease } from './solve.js';

const V = THREE.Vector3;
/** right, up from the feet, back, field of view. Aim sits wide and high, so the receiver shows over the shoulder. */
const FRAMES = {
  walk: [0.62, 1.66, 2.6, 62], aim: [0.95, 1.86, 1.38, 42], run: [0.42, 1.18, 2.35, 68], low: [0.7, 1.32, 2.5, 60], lowAim: [0.93, 1.82, 1.42, 42], high: [0.86, 1.62, 2.5, 60], down: [0.3, 1.0, 2.9, 56],
};
const RATE = { aim: 15, lowAim: 15, run: 6 };

export function createCamera(ctx) {
  const cur = [...FRAMES.walk], pivot = new V(), want = new V(), dir = new V(), fwd = new V(), right = new V(), at = new V(), o = new V(), out = { point: new V(), normal: new V() };
  const kickP = new Spring(4.2, 0.72), kickY = new Spring(4.2, 0.72), roll = new Spring(2.2, 0.7);
  let side = 1, sideGoal = 1, dist = 2.6, first = true, sway = 0, swayK = 0;
  const cam = {
    enabled: true, fov: FRAMES.walk[3], fade: 1, distance: 2.6, position: new V(),
    get shoulder() { return sideGoal; }, set shoulder(s) { sideGoal = s < 0 ? -1 : 1; },
    recoil(p, y) { kickP.kick(p * 22); kickY.kick(y * 22); },
    snap() { first = true; },
  };

  const cast = (from, d, max) => {
    const ph = ctx.systems.physics;
    if (!ph || ph.stub || !ph.sphereCast || max <= 0.001) return max;
    const h = ph.sphereCast(from, d, 0.16, max, out);
    return h ? h.dist : max;
  };

  /** s: { pos, yaw, pitch, frame, speed, phase, fovScale } */
  cam.update = (dt, s) => {
    const goal = FRAMES[s.frame] || FRAMES.walk, r = first ? 1 : ease(RATE[s.frame] || 9, dt);
    for (let i = 0; i < 4; i++) cur[i] += (goal[i] - cur[i]) * r;
    side += (sideGoal - side) * (first ? 1 : ease(10, dt));
    // The feet jump on steps and vaults; the pivot does not.
    if (first) pivot.copy(s.pos); else { pivot.x = s.pos.x; pivot.z = s.pos.z; pivot.y += (s.pos.y - pivot.y) * ease(12, dt); }

    const run = s.frame === 'run' ? 1 : 0;
    swayK += (run - swayK) * ease(6, dt);
    sway = s.phase * Math.PI * 2;
    const pitch = s.pitch + kickP.step(dt, 0) + Math.sin(2 * sway + 0.4) * 0.007 * swayK, yaw = s.yaw + kickY.step(dt, 0) + Math.sin(sway) * 0.009 * swayK;
    roll.step(dt, Math.sin(sway) * 0.014 * swayK);
    fwd.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    right.set(-Math.cos(yaw), 0, Math.sin(yaw));

    // Out to the shoulder first, then back, so a wall on the right never puts the lens inside it.
    o.copy(pivot); o.y += cur[1] + Math.sin(2 * sway) * 0.028 * swayK;
    dir.copy(right).multiplyScalar(Math.sign(side) || 1);
    const reach = cast(o, dir, Math.abs(side) * cur[0]);
    want.copy(o).addScaledVector(dir, reach);
    dir.copy(fwd).negate();
    // Looking up swings the boom toward the floor; shorten it a little rather than scrape along.
    const len = cur[2] * (1 - 0.22 * Math.max(0, pitch)), clear = cast(want, dir, len);
    // In at once, out gently.
    dist = first || clear < dist ? clear : dist + (Math.min(clear, len) - dist) * ease(7, dt);
    at.copy(want).addScaledVector(dir, dist);
    cam.position.copy(at); cam.distance = dist;
    cam.fade = Math.min(1, Math.max(0.12, (dist - 0.32) / 0.5));
    first = false;
    if (!cam.enabled) return;
    const c = ctx.camera, fov = cur[3] * s.fovScale;
    c.position.copy(at);
    c.up.set(0, 1, 0);
    c.lookAt(o.copy(at).add(fwd));
    c.rotateZ(roll.x);
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    cam.fov = fov;
  };
  return cam;
}
