/**
 * Shoulder camera (DESIGN.md section 2): a boom from the shoulder with aim zoom, shoulder swap, a low swaying run, cover
 * framing and recoil. The view always points where the player looks. Something narrow, or soon passed, does not move the
 * boom: the world thins out in front of her. Anything else is seen a little ahead, and the boom looks for room
 * over the top or a little to either side, then over the other shoulder, and otherwise moves in close, wide of her
 * shoulder, where she thins out and brings the gun up into the picture (`close`).
 */
import * as THREE from 'three';
import { Spring, ease } from './solve.js';
import { HALF_X, HALF_Z } from '../world/layout.js';

const V = THREE.Vector3, DEG = Math.PI / 180;
/** right, up from the feet, back, field of view. Aim stands far enough back to hold her shoulder, both arms and the gun, with the middle of the picture clear. over looks across low cover that stands between the lens and her. */
const FRAMES = {
  walk: [0.74, 1.68, 2.6, 60], aim: [0.94, 2.06, 2.05, 46], crouch: [0.74, 1.26, 2.35, 60], crouchAim: [0.92, 1.6, 2, 46], run: [0.64, 1.2, 2.35, 68], low: [0.8, 1.36, 2.5, 60], lowAim: [0.94, 2.04, 2, 46], over: [0.66, 1.4, 1.9, 64], high: [0.92, 1.64, 2.5, 60], down: [0.3, 1.0, 2.9, 56], downAim: [0.9, 1.52, 2, 46],
  // Out to her right, so the strike is seen past her back.
  melee: [1.16, 1.66, 2.45, 60],
  // Down with her, so she does not roll out under the picture.
  roll: [0.62, 1.22, 2.5, 62],
};
/** The close frame, used in proportion as the boom gets shorter than ROOM. */
const CLOSE = { right: 0.64, aimRight: 0.5, up: 1.52, aim: 1.68, stoop: 1.24, roll: 0.92, rollRight: 0.34, aimFov: 54, fov: 74 };
const RATE = { aim: 15, lowAim: 15, crouchAim: 15, run: 6, melee: 14, roll: 12 }, ROOM = 1.4, RADIUS = 0.16;
/** How far the boom may swing round her. Further than this she would leave the picture, or stand under the right-hand panels of the screen. */
const SWINGS = [5, -5, 10, -10].map((d) => d * DEG), LIFTS = [0.35, 0.7];
/** Seconds the camera looks ahead, and for how long it will look through something in its way. */
const AHEAD = 0.25, PATIENCE = 0.7;

export function createCamera(ctx) {
  const cur = [...FRAMES.walk], pivot = new V(), dir = new V(), fwd = new V(), side3 = new V(), at = new V(), o = new V(), p = new V(), line = new V(), lens = new V(), lead = new V(), found = [], out = { point: new V(), normal: new V() };
  const kickP = new Spring(4.2, 0.72), kickY = new Spring(4.2, 0.72), roll = new Spring(2.2, 0.7);
  // The boom, the way out to the shoulder and the line of sight: each comes in over a quarter of a second and goes out slowly, without a first jerk.
  const boom = new Spring(1, 1, 2.6), width = new Spring(1, 1, 1), clearLine = new Spring(1, 1, 1);
  let quick = 15;
  const glide = (spring, goal, dt) => { spring.w = goal < spring.x ? quick : 5; return spring.step(dt, goal); };
  let side = 1, sideGoal = 1, dist = 2.6, first = true, sway = 0, swayK = 0, swing = 0, lift = 0, tight = 0, goalSwing = 0, goalLift = 0, pull = 1, other = 1, since = 0, waited = 0, held = 0, aimT = 0, pressed = 0, span = 1;
  const cam = {
    enabled: true, fov: FRAMES.walk[3], fade: 1, distance: 2.6, position: new V(),
    /** The framings, live. */
    frames: FRAMES,
    /** The shoulder in use. For want of room it can be the other one for a while; setting it always wins. */
    get shoulder() { return sideGoal * other; }, set shoulder(s) { sideGoal = s < 0 ? -1 : 1; other = 1; since = -1; },
    /** 0 to 1: how far the lens has had to come in beside her. */
    close: 0,
    recoil(a, b) { kickP.kick(a * 22); kickY.kick(b * 22); },
    snap() { first = true; },
  };

  const cast = (from, d, max) => {
    const ph = ctx.systems.physics;
    if (!ph || ph.stub || !ph.sphereCast || max <= 0.001) return max;
    const h = ph.sphereCast(from, d, RADIUS, max, out);
    return h ? h.dist : max;
  };

  /** The last cast met something that never thins out: the floor under her or the outer wall. */
  const firm = () => (out.normal.y > 0.5 && out.point.y < pivot.y + 0.25) || Math.abs(out.point.x) > HALF_X - 0.5 || Math.abs(out.point.z) > HALF_Z - 0.5;

  /** Clear boom length with the shoulder at `yaw`, raised by `up`. Leaves the shoulder in `p` and the boom in `dir`. `reach` is the share of the way out to the shoulder to use; without it, as much as is free. */
  let free = 1;
  function probe(yaw, pitch, right, up, len, s = side, reach = -1) {
    o.copy(pivot).add(lead); o.y += up;
    side3.set(-Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(Math.sign(s) || 1);
    const full = Math.abs(s) * right;
    free = reach < 0 ? cast(o, side3, full) / Math.max(full, 1e-3) : reach;
    p.copy(o).addScaledVector(side3, full * free);
    dir.set(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    return cast(p, dir, len);
  }

  /** Share of the straight line from her to a lens position that is clear, so no corner can come between them. */
  function sight(lens) {
    line.copy(lens).sub(o);
    const d = line.length();
    return d < 0.05 ? 1 : cast(o, line.divideScalar(d), d) / d;
  }

  /** How cramped the plain view over shoulder `s` is: 0 with room to spare, 1 with none. */
  function cramped(yaw, pitch, right, up, len, s) {
    const clear = probe(yaw, pitch, right, up, len, s), seen = sight(lens.copy(p).addScaledVector(dir, clear));
    // A wall right beside the lens fills half the picture, even where the boom itself is free.
    const beside = cast(lens, side3, 0.55) / 0.55;
    return 1 - Math.min(1, clear / ROOM) * seen * (0.45 + 0.55 * beside);
  }

  /** What is in the way is only a post, or behind her in a moment, and the lens would stand in the open beyond it. */
  function passing(yaw, pitch, right, up, len, vel) {
    lens.copy(p).addScaledVector(dir, len);
    if (Math.abs(lens.x) > HALF_X - 0.5 || Math.abs(lens.z) > HALF_Z - 0.5 || firm()) return false;
    if (ctx.systems.physics.overlapSphere(lens, RADIUS, 1, found).length) return false;
    lead.copy(vel).multiplyScalar(AHEAD * 2);
    let clear = vel.lengthSq() > 1 && probe(yaw, pitch, right, up, len) > len * 0.9;
    if (!clear) {
      clear = true;
      for (const s of [0.45, -0.45]) { lead.set(-Math.cos(yaw) * s, 0, Math.sin(yaw) * s); clear &&= probe(yaw, pitch, right, up, len) > len * 0.9; }
    }
    lead.set(0, 0, 0);
    return clear;
  }

  /** Cheapest place for the boom: being short costs most, then height, then standing off to one side. */
  function search(yaw, pitch, right, up, len, vel, low) {
    const moving = !low && vel.lengthSq() > 1;
    const cost = (a, u) => {
      let clear = probe(yaw + a, pitch, right, up + u, len);
      const seen = sight(lens.copy(p).addScaledVector(dir, clear));
      // On the move, room there is worth nothing if it is gone by the time the lens arrives.
      if (moving) { lead.copy(vel).multiplyScalar(AHEAD * 1.4); clear = Math.min(clear, probe(yaw + a, pitch, right, up + u, len)); lead.set(0, 0, 0); }
      const kept = Math.abs(a - goalSwing) < 0.01 && Math.abs(u - goalLift) < 0.01;
      return Math.abs(a) * 0.3 + u * 0.35 + Math.max(0, ROOM + 0.15 - clear) * 2.2 + 0.25 * (1 - clear / len) + (1 - seen) * 2.5 + (u > 0 && clear < ROOM * 0.75 ? 1.5 : 0) - (kept ? 0.14 : 0);
    };
    let best = cost(0, 0), a1 = 0, u1 = 0;
    if (best > 0.2) {
      const test = (a, u) => { const c = cost(a, u); if (c < best) { best = c; a1 = a; u1 = u; } };
      // A tumble goes under a lens that climbs.
      if (!low) for (const u of LIFTS) test(0, u);
      for (const a of SWINGS) { test(a, 0); if (!low) test(a, LIFTS[0]); }
    }
    goalSwing = a1; goalLift = u1;
  }

  /** s: { pos, vel, yaw, pitch, frame, engaged, firing, phase, fovScale }. fade is how solid she is drawn. */
  cam.update = (dt, s) => {
    const goal = FRAMES[s.frame] || FRAMES.walk, r = first ? 1 : ease(RATE[s.frame] || 9, dt), aiming = goal[3] < 50;
    for (let i = 0; i < 4; i++) cur[i] += (goal[i] - cur[i]) * r;
    if (first) { other = 1; since = 0; }
    side += (sideGoal * other - side) * (first ? 1 : ease(10, dt));
    // The feet jump on steps and vaults; the pivot does not.
    if (first) pivot.copy(s.pos); else { pivot.x = s.pos.x; pivot.z = s.pos.z; pivot.y += (s.pos.y - pivot.y) * ease(12, dt); }

    const run = s.frame === 'run' ? 1 : 0;
    swayK += (run - swayK) * ease(6, dt);
    sway = s.phase * Math.PI * 2;
    // Looking up swings the boom toward the floor; shorten it a little rather than scrape along.
    const len = cur[2] * (1 - 0.22 * Math.max(0, s.pitch));

    if (first) { swing = lift = tight = goalSwing = goalLift = 0; }
    const plain = probe(s.yaw, s.pitch, cur[0], cur[1], len), through = plain < len - 0.05 && waited < PATIENCE && !first && passing(s.yaw, s.pitch, cur[0], cur[1], len, s.vel);
    waited = plain >= len - 0.05 ? 0 : waited + dt;
    if (through) goalSwing = goalLift = 0; else search(s.yaw, s.pitch, cur[0], cur[1], len, s.vel, s.frame === 'roll');
    // The other shoulder, when this one has no room and that one does; back again once there is room here. On the run only
    // if the view stays blocked. Aiming, it is chosen as the gun comes up. After that it changes only when a wall has
    // stood beside the lens for a while and she is not firing.
    since += dt; aimT = aiming ? aimT + dt : 0;
    held = !through && (tight > 0.05 || dist < ROOM) ? held + dt : 0;
    if (!s.frame.startsWith('down') && since > (other < 0 ? 0.6 : 0.1) && (aiming || (!s.engaged && (s.frame !== 'run' || held > 0.7) && (other < 0 || held > 0)))) {
      const here = cramped(s.yaw, s.pitch, goal[0], goal[1], len, sideGoal * other), there = cramped(s.yaw, s.pitch, goal[0], goal[1], len, -sideGoal * other);
      const better = there < here - 0.3 || (other < 0 && !aiming && there < 0.1);
      pressed = better ? pressed + dt : 0;
      if (better && (!aiming || aimT < 0.12 || (pressed > 0.35 && !s.firing))) { other = -other; since = pressed = 0; }
    } else pressed = 0;
    const k = first ? 1 : ease(s.engaged || s.frame === 'run' ? 11 : 5.5, dt);
    swing += (goalSwing - swing) * k; lift += (goalLift - lift) * k;

    const pitch = s.pitch + kickP.step(dt, 0) + Math.sin(2 * sway + 0.4) * 0.007 * swayK, yaw = s.yaw + kickY.step(dt, 0) + Math.sin(sway) * 0.009 * swayK;
    roll.step(dt, Math.sin(sway) * 0.014 * swayK);
    fwd.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

    // Out to the shoulder first, then back, so a wall on the right never puts the lens inside it. The narrow aiming view
    // needs a short boom nearer to her, or she would leave the picture.
    const near = s.frame === 'down' ? 0 : 1, bob = Math.sin(2 * sway) * 0.028 * swayK, wide = aiming ? Math.min(cur[0], Math.max(0.5, 0.12 + dist * 0.42)) : cur[0], right = wide + ((s.frame === 'roll' ? CLOSE.rollRight : aiming ? CLOSE.aimRight : CLOSE.right) - wide) * tight * near, up = cur[1] + lift + ((s.frame === 'roll' ? CLOSE.roll : s.frame.startsWith('crouch') ? CLOSE.stoop : aiming ? CLOSE.aim : CLOSE.up) - cur[1]) * tight * near + bob;
    // Where she will be in a moment counts as much as where she is, so the lens is already on its way in when it has to be.
    let goalDist = len, goalSpan = 1;
    // A roll back at the lens passes under it and is soon over. Chased, the lens would end up inside her.
    quick = s.frame === 'roll' ? 10 : 15;
    if (!through) {
      lead.copy(s.vel).multiplyScalar(AHEAD); goalDist = probe(s.yaw + swing, pitch, right, up, len); goalSpan = free; lead.set(0, 0, 0);
      goalDist = Math.min(goalDist, probe(s.yaw + swing, pitch, right, up, len)); goalSpan = Math.min(goalSpan, free);
    }
    span = first ? width.set(goalSpan) : Math.max(0, glide(width, goalSpan, dt));
    const clear = probe(s.yaw + swing, pitch, right, up, len, side, span);
    // Floors and the outer wall never give way. Anything else thins out for as long as the lens needs to come in.
    const solid = clear < dist && firm();
    dist = first || solid ? boom.set(clear) : Math.max(0.05, glide(boom, goalDist, dt));
    const squeeze = Math.min(1, Math.max(0, (ROOM * Math.min(1, len / 1.6) - (s.frame === 'roll' ? Math.min(dist, goalDist) : dist)) / 0.8));
    tight += (squeeze - tight) * (first ? 1 : ease(10, dt));
    at.copy(p).addScaledVector(dir, dist);
    const open = through ? 1 : sight(at);
    pull = first ? clearLine.set(open) : Math.max(0.05, glide(clearLine, open, dt));
    at.sub(o).multiplyScalar(pull).add(o);
    cam.position.copy(at); cam.distance = at.distanceTo(o);
    cam.close = near * Math.max(tight, Math.min(1, Math.max(0, (1.1 - cam.distance) / 0.5)));
    // Close in, the lens stands out to her side, clear of the shoulder, and she stays whole. Only where there is no room for that
    // either does she thin out, before the helmet can fill the picture.
    const apart = Math.hypot(at.x - s.pos.x, at.z - s.pos.z), above = at.y - s.pos.y - 1.9;
    cam.fade = Math.min(1, Math.max(0.16, (Math.max(apart, above) - 0.33) / 0.28));
    first = false;
    if (!cam.enabled) return;
    const c = ctx.camera, most = aiming ? CLOSE.aimFov : CLOSE.fov, fov = (cur[3] + (Math.max(most, cur[3]) - cur[3]) * tight) * s.fovScale;
    c.position.copy(at);
    c.up.set(0, 1, 0);
    c.lookAt(o.copy(at).add(fwd));
    c.rotateZ(roll.x);
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    cam.fov = fov;
  };
  return cam;
}
