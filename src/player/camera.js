/**
 * Shoulder camera (DESIGN.md section 2): a boom from the shoulder with aim zoom, shoulder swap, a low swaying run, cover
 * framing and recoil. When something blocks the boom, it looks for room in this order: over the top, round to either
 * side, then a close frame over the shoulder. Swinging far round has to turn the view as well, or she would leave the
 * picture. That turn is an offset on top of the player's yaw: moving ignores it, and aiming or firing takes it over
 * through `claim()`, so the reticle never jumps.
 */
import * as THREE from 'three';
import { Spring, ease } from './solve.js';

const V = THREE.Vector3, DEG = Math.PI / 180;
/** right, up from the feet, back, field of view. Aim sits wide, high and far enough back that the gun is seen in the shoulder, with the left of the picture clear. over looks across low cover that stands between the lens and her. */
const FRAMES = {
  walk: [0.74, 1.68, 2.6, 60], aim: [0.84, 1.98, 1.68, 42], crouch: [0.74, 1.26, 2.35, 60], crouchAim: [0.82, 1.5, 1.68, 42], run: [0.64, 1.2, 2.35, 68], low: [0.8, 1.36, 2.5, 60], lowAim: [0.84, 1.94, 1.68, 42], over: [0.7, 1.78, 1.5, 64], high: [0.92, 1.64, 2.5, 60], down: [0.3, 1.0, 2.9, 56],
};
/** The close frame, used in proportion as the boom gets shorter than ROOM. */
const CLOSE = { right: 0.42, up: 1.84, stoop: 1.45, aimFov: 54, fov: 74 };
const RATE = { aim: 15, lowAim: 15, crouchAim: 15, run: 6 }, ROOM = 1.4, RADIUS = 0.16;
/** How far the boom may swing without turning the view. The near side carries her toward the middle and no further: past
 * it she would stand under the right-hand panels of the screen. */
const FREE = { near: 13 * DEG, far: 10 * DEG };
const SWINGS = [12, 24, 36, 48, 60, 72, 84].flatMap((d) => [d * DEG, -d * DEG]), LIFTS = [0.35, 0.7];

export function createCamera(ctx) {
  const cur = [...FRAMES.walk], pivot = new V(), dir = new V(), fwd = new V(), side3 = new V(), at = new V(), o = new V(), p = new V(), line = new V(), lens = new V(), out = { point: new V(), normal: new V() };
  const kickP = new Spring(4.2, 0.72), kickY = new Spring(4.2, 0.72), roll = new Spring(2.2, 0.7);
  let side = 1, sideGoal = 1, dist = 2.6, first = true, sway = 0, swayK = 0, swing = 0, lift = 0, tight = 0, goalSwing = 0, goalLift = 0, turn = 0, pull = 1;
  const cam = {
    enabled: true, fov: FRAMES.walk[3], fade: 1, distance: 2.6, position: new V(),
    /** The framings, live. */
    frames: FRAMES,
    get shoulder() { return sideGoal; }, set shoulder(s) { sideGoal = s < 0 ? -1 : 1; },
    /** Radians the view is turned from the player's yaw to keep her in frame. */
    get turn() { return turn; },
    /** Hands that turn to the caller, who adds it to the yaw. The picture does not move. */
    claim() { const t = turn; swing -= t; goalSwing -= t; turn = 0; return t; },
    recoil(a, b) { kickP.kick(a * 22); kickY.kick(b * 22); },
    snap() { first = true; },
  };

  const cast = (from, d, max) => {
    const ph = ctx.systems.physics;
    if (!ph || ph.stub || !ph.sphereCast || max <= 0.001) return max;
    const h = ph.sphereCast(from, d, RADIUS, max, out);
    return h ? h.dist : max;
  };

  const turnFor = (a) => { const free = a * side > 0 ? FREE.far : FREE.near; return Math.sign(a) * Math.max(0, Math.abs(a) - free); };

  /** Clear boom length with the shoulder at `yaw`, raised by `up`. Leaves the shoulder in `p` and the boom in `dir`. */
  function probe(yaw, pitch, right, up, len) {
    o.copy(pivot); o.y += up;
    side3.set(-Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(Math.sign(side) || 1);
    p.copy(o).addScaledVector(side3, cast(o, side3, Math.abs(side) * right));
    dir.set(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    return cast(p, dir, len);
  }

  /** Share of the straight line from her to a lens position that is clear, so no corner can come between them. */
  function sight(lens) {
    line.copy(lens).sub(o);
    const d = line.length();
    return d < 0.05 ? 1 : cast(o, line.divideScalar(d), d) / d;
  }

  /** Cheapest place for the boom: turning the view costs most, then being short, then height. */
  function search(yaw, pitch, right, up, len, held) {
    const cost = (a, u) => {
      const clear = probe(yaw + a, pitch, right, up + u, len), seen = sight(lens.copy(p).addScaledVector(dir, clear)), kept = Math.abs(a - goalSwing) < 0.01 && Math.abs(u - goalLift) < 0.01;
      return Math.abs(turnFor(a)) * 0.9 + Math.abs(a) * 0.12 + u * 0.35 + Math.max(0, ROOM + 0.15 - clear) * 2.2 + 0.25 * (1 - clear / len) + (1 - seen) * 2.5 - (kept ? 0.14 : 0);
    };
    let best = cost(0, 0), a1 = 0, u1 = 0;
    if (best > 0.2) {
      const test = (a, u) => { const c = cost(a, u); if (c < best) { best = c; a1 = a; u1 = u; } };
      for (const u of LIFTS) test(0, u);
      for (const a of SWINGS) if (!held || turnFor(a) === 0) { test(a, 0); if (Math.abs(a) < 0.7) test(a, LIFTS[0]); }
    }
    goalSwing = a1; goalLift = u1;
  }

  /** s: { pos, yaw, pitch, frame, engaged, phase, fovScale } */
  cam.update = (dt, s) => {
    const goal = FRAMES[s.frame] || FRAMES.walk, r = first ? 1 : ease(RATE[s.frame] || 9, dt), aiming = goal[3] < 50;
    for (let i = 0; i < 4; i++) cur[i] += (goal[i] - cur[i]) * r;
    side += (sideGoal - side) * (first ? 1 : ease(10, dt));
    // The feet jump on steps and vaults; the pivot does not.
    if (first) pivot.copy(s.pos); else { pivot.x = s.pos.x; pivot.z = s.pos.z; pivot.y += (s.pos.y - pivot.y) * ease(12, dt); }

    const run = s.frame === 'run' ? 1 : 0;
    swayK += (run - swayK) * ease(6, dt);
    sway = s.phase * Math.PI * 2;
    // Looking up swings the boom toward the floor; shorten it a little rather than scrape along.
    const len = cur[2] * (1 - 0.22 * Math.max(0, s.pitch));

    if (first) { swing = lift = tight = goalSwing = goalLift = 0; }
    search(s.yaw, s.pitch, cur[0], cur[1], len, s.engaged);
    const k = first ? 1 : ease(s.engaged ? 11 : 5.5, dt);
    swing += (goalSwing - swing) * k; lift += (goalLift - lift) * k;
    // Someone who is aiming keeps the reticle: the boom may swing, but the view stays where it points.
    turn = s.engaged ? 0 : turnFor(swing);

    const pitch = s.pitch + kickP.step(dt, 0) + Math.sin(2 * sway + 0.4) * 0.007 * swayK, yaw = s.yaw + turn + kickY.step(dt, 0) + Math.sin(sway) * 0.009 * swayK;
    roll.step(dt, Math.sin(sway) * 0.014 * swayK);
    fwd.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

    // Out to the shoulder first, then back, so a wall on the right never puts the lens inside it.
    const bob = Math.sin(2 * sway) * 0.028 * swayK, right = cur[0] + (Math.min(CLOSE.right, cur[0]) - cur[0]) * tight, up = cur[1] + lift + (Math.max(s.frame.startsWith('crouch') ? CLOSE.stoop : CLOSE.up, cur[1]) - cur[1]) * tight * (s.frame === 'down' ? 0 : 1) + bob;
    const clear = probe(s.yaw + swing, pitch, right, up, len);
    // In at once, out gently.
    dist = first || clear < dist ? clear : dist + (clear - dist) * ease(7, dt);
    const squeeze = Math.min(1, Math.max(0, (ROOM * Math.min(1, len / 1.6) - dist) / 0.8));
    tight += (squeeze - tight) * (first ? 1 : ease(10, dt));
    at.copy(p).addScaledVector(dir, dist);
    const open = sight(at);
    pull = first || open < pull ? open : pull + (open - pull) * ease(7, dt);
    at.sub(o).multiplyScalar(pull).add(o);
    cam.position.copy(at); cam.distance = at.distanceTo(o);
    // She only thins out when the lens is nearly inside her.
    const near = Math.hypot(at.x - s.pos.x, at.z - s.pos.z), above = at.y - s.pos.y - 2;
    cam.fade = Math.min(1, Math.max(0.12, (Math.max(near, above) - 0.24) / 0.16));
    first = false;
    if (!cam.enabled) return;
    const c = ctx.camera, wide = aiming ? CLOSE.aimFov : CLOSE.fov, fov = (cur[3] + (Math.max(wide, cur[3]) - cur[3]) * tight) * s.fovScale;
    c.position.copy(at);
    c.up.set(0, 1, 0);
    c.lookAt(o.copy(at).add(fwd));
    c.rotateZ(roll.x);
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    cam.fov = fov;
  };
  return cam;
}
