/**
 * Movement and cover. One state at a time: free, enter (sliding to cover), cover, roll, vault, melee, down.
 *
 * The evade button does one thing in each situation, checked in this order:
 *   in cover, stick toward low cover          vault
 *   in cover, stick away or along             roll that way
 *   free, cover within reach ahead            slam into it
 *   otherwise                                 roll along the stick, or forward
 *
 * Crouch toggles a low stance while free. Running, evading, vaulting or striking ends it, unless there is no headroom.
 */
import * as THREE from 'three';
import { ease, wrap } from './solve.js';

const V = THREE.Vector3;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const TUNE = {
  walk: 3.4, aimWalk: 1.9, crouch: 1.9, tall: 1.9, short: 1.3, run: 6.2, cover: 2.1, accel: 34, brake: 26, runTurn: 2.7, gravity: 22,
  roll: { time: 0.8, speed: 7.2, feet: 0.67 }, vault: { time: 0.84 }, melee: { time: 0.92, hit: 0.36, reach: 1.5, damage: 190 },
  coverReach: 2.3, stand: 0.46, edge: 0.55, step: 0.62,
};

export function createMover(ctx, anim) {
  const S = ctx.systems;
  const body = { pos: new V(), radius: 0.38, height: TUNE.tall, stepHeight: 0.35, mass: 140, solid: true, grounded: true, stepOffset: 0 };
  const vel = new V(), wish = new V(), fwd = new V(), right = new V(), v = new V(), v2 = new V(), dir = new V(), start = new V(), goal = new V();
  const m = {
    body, vel, state: 'free', t: 0, facing: 0, running: false, cover: null, aiming: false, blind: false, turning: false, low: 0, crouch: false, lean: 0, coverSide: 1, fall: 0, slow: 1, plant: null, over: null,
    /** How she really moved, which is less than `vel` wherever something holds her. */
    pace: new V(),
    /** Run into something: braced against it, with the wall's `point` and `normal` where her left hand goes. */
    braced: false, wall: { point: new V(), normal: new V() },
  };
  let leave = 0, struck = false, out = 0, runT = 0, buffered = 0, stuck = 0, braceYaw = 0;
  const live = () => S.physics && !S.physics.stub && S.physics.moveCapsule;

  function ground(x, z) {
    const y = m.body.pos.y;
    if (live()) {
      const h = S.physics.raycast(v2.set(x, y + 0.6, z), DOWN, 1.4, 1, null, hit);
      return h ? h.point.y : y;
    }
    return S.world?.heightAt ? S.world.heightAt(x, z) : 0;
  }
  const DOWN = new V(0, -1, 0), hit = { point: new V(), normal: new V() };

  /** Capsule movement, or a circle against the world's boxes when physics is a stub. */
  function travel(dt) {
    if (live()) {
      vel.y -= TUNE.gravity * dt;
      const before = vel.y;
      S.physics.moveCapsule(body, vel, dt);
      m.fall = -before;
      return;
    }
    body.pos.x += vel.x * dt; body.pos.z += vel.z * dt;
    for (const c of S.world?.colliders || []) {
      if (c.type !== 'box' || c.center.y + c.half.y < body.pos.y + 0.35 || c.center.y - c.half.y > body.pos.y + 1.8) continue;
      const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0), dx = body.pos.x - c.center.x, dz = body.pos.z - c.center.z;
      const x = dx * cs - dz * sn, z = dx * sn + dz * cs, qx = clamp(x, -c.half.x, c.half.x), qz = clamp(z, -c.half.z, c.half.z);
      let ox = x - qx, oz = z - qz; const d = Math.hypot(ox, oz);
      if (d >= body.radius || d < 1e-6) continue;
      ox *= (body.radius - d) / d; oz *= (body.radius - d) / d;
      body.pos.x += ox * cs + oz * sn; body.pos.z += -ox * sn + oz * cs;
    }
    body.pos.y = S.world?.heightAt ? S.world.heightAt(body.pos.x, body.pos.z) : 0;
    body.grounded = true;
  }

  /** Room to stand at full height here. */
  function headroom() {
    if (!live()) return true;
    const r = 0.3;
    return !S.physics.overlapSphere(v2.set(body.pos.x, body.pos.y + TUNE.tall - r, body.pos.z), r, 1, found).length;
  }
  /** The capsule is short while she is down, and only grows back where it fits. */
  function stature() {
    const short = m.state === 'free' ? m.crouch : m.state === 'roll' && m.stooped;
    if (short) { body.height = TUNE.short; return; }
    if (body.height === TUNE.tall) return;
    if (m.state !== 'free' || headroom()) { body.height = TUNE.tall; m.stooped = false; } else m.crouch = true;
  }

  /** True when something stands right in front of her along `yaw`. Leaves the place for her left hand in m.wall. */
  function against(yaw) {
    if (!live()) return false;
    dir.set(Math.sin(yaw), 0, Math.cos(yaw));
    const near = S.physics.sphereCast(v.copy(body.pos).setY(body.pos.y + 0.75), dir, 0.2, body.radius + 0.1, hit);
    if (!near || Math.abs(near.normal.y) > 0.5) return false;
    const { point, normal } = m.wall;
    normal.copy(near.normal).setY(0).normalize();
    m.square = -normal.dot(dir);
    // Palm flat on a wall, or on top of something lower. Her left is 90 degrees on from where she faces.
    v.copy(body.pos).addScaledVector(v2.set(-normal.z, 0, normal.x), 0.2);
    const high = S.physics.raycast(v.setY(body.pos.y + 1.36), dir.copy(normal).negate(), 0.9, 1, null, hit);
    if (high) { point.copy(high.point); return true; }
    v.addScaledVector(dir, body.radius + 0.14).setY(body.pos.y + 1.5);
    const top = S.physics.raycast(v, DOWN, 0.8, 1, null, hit);
    if (top) { point.copy(top.point); normal.set(0, 1, 0); } else point.copy(near.point).setY(body.pos.y + 1);
    return true;
  }

  function turn(to, rate, dt) { m.facing += wrap(to - m.facing) * ease(rate, dt); }
  function toward(x, z, rate, dt) {
    const dx = x - vel.x, dz = z - vel.z, l = Math.hypot(dx, dz), k = l > 1e-5 ? Math.min(1, (rate * dt) / l) : 0;
    vel.x += dx * k; vel.z += dz * k;
  }

  // ---------------------------------------------------------------- cover

  /** Best cover near a point, preferring what lies along `ahead`. */
  function findCover(ahead, reach) {
    let best = null, score = Infinity;
    for (const c of S.world?.covers || []) {
      if (Math.abs(c.a.y - body.pos.y) > 0.6) continue;
      const along = v.copy(c.b).sub(c.a), len = along.length();
      along.divideScalar(len);
      const s = clamp(v2.copy(body.pos).sub(c.a).dot(along), 0.3, Math.max(0.3, len - 0.3));
      const px = c.a.x + along.x * s, pz = c.a.z + along.z * s, dx = px - body.pos.x, dz = pz - body.pos.z, d = Math.hypot(dx, dz);
      if (d > reach || dx * c.normal.x + dz * c.normal.z > -0.05) continue;
      const face = d > 0.05 ? (dx * ahead.x + dz * ahead.z) / d : 1;
      if (face < 0.25) continue;
      const q = d + (1 - face) * 1.6;
      if (q < score) { score = q; best = { ref: c, len, along: along.clone(), normal: c.normal, high: c.height === 'high', s }; }
    }
    return best;
  }

  function enter(c) {
    m.crouch = false; m.cover = c; m.state = 'enter'; m.t = 0; out = 0; leave = 0;
    start.copy(body.pos);
    stand(goal, c, c.s, 0);
    c.time = clamp(start.distanceTo(goal) / 9.5, 0.12, 0.3);
    const drift = vel.x * c.along.x + vel.z * c.along.z;
    if (Math.abs(drift) > 0.4) m.coverSide = Math.sign(drift);
    else m.coverSide = c.s > c.len / 2 ? 1 : -1;
    anim.cut(0.2);
  }
  const stand = (o, c, s, away) => o.copy(c.ref.a).addScaledVector(c.along, s).addScaledVector(c.normal, TUNE.stand + away);

  function exit(quiet) {
    if (!m.cover) return;
    m.cover = null; m.low = 0; m.lean = 0; m.blind = false; m.state = 'free'; leave = 0;
    ctx.events.emit('cover:exit', { pos: body.pos.clone() });
    if (!quiet) anim.cut(0.22);
  }

  function inCover(dt, i) {
    const c = m.cover, side = wish.x * c.along.x + wish.z * c.along.z, away = wish.x * c.normal.x + wish.z * c.normal.z;
    const aim = i.aim, nearEnd = c.s < TUNE.edge + 0.25 ? -1 : c.s > c.len - TUNE.edge - 0.25 ? 1 : 0;
    // Pushing the stick off the wall leaves after a beat, so brushing it does not.
    leave = away > 0.62 && !aim ? leave + dt : 0;
    if (leave > 0.16 || (i.run && away > 0.3)) { exit(); return; }
    if (Math.abs(side) > 0.3) m.coverSide = Math.sign(side);

    // High cover is only open at its ends: aiming there steps out, aiming elsewhere steps back off the wall.
    const wantOut = aim && c.high ? 1 : 0;
    out += (wantOut - out) * ease(13, dt);
    const speed = aim ? (c.high ? 0 : TUNE.aimWalk * 0.8) : TUNE.cover;
    c.v = (c.v || 0) + (side * speed - (c.v || 0)) * ease(12, dt);
    c.s = clamp(c.s + c.v * dt, 0.22, Math.max(0.22, c.len - 0.22));
    if (c.s <= 0.221 || c.s >= c.len - 0.221) c.v *= 0.5;
    const end = nearEnd || 0;
    stand(goal, c, c.s + end * out * (TUNE.step + (end > 0 ? c.len - c.s : c.s) * 0.6), end ? 0.02 : out * 0.55);
    v.copy(goal).sub(body.pos); v.y = 0;
    const l = v.length();
    v.multiplyScalar(l > 1e-4 ? Math.min(1 / Math.max(dt, 1 / 240), 7 / l) : 0);
    vel.x = v.x; vel.z = v.z;
    m.blind = !aim && i.fire && (!c.high || !!nearEnd);
    // Lean out round the end being used. The body's left is (cos, -sin) of its facing.
    m.lean = end * out * (c.along.x * Math.cos(m.facing) - c.along.z * Math.sin(m.facing));
    m.low = c.high || aim ? 0 : 1;
    const wall = Math.atan2(c.along.x * m.coverSide, c.along.z * m.coverSide), inward = Math.atan2(-c.normal.x, -c.normal.z);
    if (aim || m.blind) turn(i.yaw, 15, dt); else turn(wall + wrap(inward - wall) * (c.high ? -0.35 : 0.3), 11, dt);
  }

  // ---------------------------------------------------------------- vault and roll

  /** Clear floor on the far side of low cover, or null. */
  function landing(c) {
    for (let d = 1.35; d <= 2.7; d += 0.15) {
      v.copy(body.pos).addScaledVector(c.normal, -d);
      const y = ground(v.x, v.z);
      if (Math.abs(y - body.pos.y) > 0.5) continue;
      v.y = y;
      if (live()) {
        v2.set(v.x, y + 0.85, v.z);
        if (S.physics.overlapSphere(v2, 0.42, 1, found).length) continue;
      }
      return v.clone();
    }
    return null;
  }
  const found = [];

  function vault() {
    const to = landing(m.cover);
    if (!to) return false;
    dir.copy(m.cover.normal).negate();
    start.copy(body.pos); goal.copy(to);
    // The left hand goes on the coping, a little ahead of the wall face.
    m.plant = null;
    v.copy(body.pos).addScaledVector(dir, TUNE.stand + 0.16); v.x += dir.z * 0.22; v.z -= dir.x * 0.22; v.y += 1.7;
    const top = live() ? S.physics.raycast(v, DOWN, 1.5, 1, null, hit) : null;
    if (top) m.plant = top.point.clone();
    // The wall itself, for the legs: a point at the foot of its near face, the way over, its depth and its height.
    m.over = { face: body.pos.clone().addScaledVector(dir, TUNE.stand), dir: dir.clone(), depth: 0.5, top: top ? top.point.y - body.pos.y : 1.05 };
    if (top) for (let d = 0.1; d < 2; d += 0.08) {
      v.copy(m.over.face).addScaledVector(dir, d); v.y += 1.7;
      const h = S.physics.raycast(v, DOWN, 1.5, 1, null, hit);
      if (!h || h.point.y < body.pos.y + 0.5) { m.over.depth = d; break; }
      m.over.top = Math.max(m.over.top, h.point.y - body.pos.y);
    }
    exit(true);
    m.state = 'vault'; m.t = 0;
    anim.play('vault', { dur: TUNE.vault.time, blend: 0.19, gun: 'tuck', left: false });
    S.audio?.play?.('vault', { pos: body.pos });
    return true;
  }

  /** The captured roll has its feet down half way through and is slow to rise. Hers tumbles longer and comes up faster. */
  const settled = (t) => (t < 0.64 ? t * 0.49 / 0.64 : 0.49 + (t - 0.64) * 0.51 / 0.36);
  function roll(x, z) {
    dir.set(x, 0, z).normalize();
    exit(true);
    m.stooped = body.height < TUNE.tall; m.crouch = false;
    m.state = 'roll'; m.t = 0; m.running = false;
    anim.play('roll', { dur: TUNE.roll.time, blend: 0.1, gun: 'tuck', warp: settled });
    S.audio?.play?.('roll', { pos: body.pos });
    return true;
  }

  function evade(i) {
    const push = Math.hypot(wish.x, wish.z);
    if (m.state === 'cover') {
      const c = m.cover, into = -(wish.x * c.normal.x + wish.z * c.normal.z);
      if (!c.high && into > 0.45 * push && push > 0.3 && vault()) return true;
      if (push > 0.3 && into < 0.3) return roll(wish.x, wish.z);
      if (push > 0.3) return false;
      return roll(c.normal.x, c.normal.z);
    }
    const ahead = push > 0.3 ? v.copy(wish).normalize() : v.copy(fwd), c = findCover(ahead.clone(), TUNE.coverReach + (m.running ? 0.8 : 0));
    if (c) { enter(c); return true; }
    return push > 0.3 ? roll(wish.x, wish.z) : roll(fwd.x, fwd.z);
  }

  /** Gamepad: what the press of A can do before it is known to be a tap or a hold. Taking cover and vaulting do not wait. */
  function grab() {
    const push = Math.hypot(wish.x, wish.z);
    if (m.state === 'cover') {
      const c = m.cover, into = -(wish.x * c.normal.x + wish.z * c.normal.z);
      return !c.high && push > 0.3 && into > 0.45 * push && vault();
    }
    const ahead = push > 0.3 ? wish.clone().normalize() : fwd.clone(), c = findCover(ahead, TUNE.coverReach);
    // Heading past the wall rather than at it, she may be about to run: only a tap takes that cover.
    if (!c || -(ahead.x * c.normal.x + ahead.z * c.normal.z) < 0.5) return false;
    enter(c);
    return true;
  }
  /** Gamepad: running straight at cover slides into it. Running past it does not. */
  function slam() {
    const c = m.running && runT > 0.2 && findCover(wish.clone().normalize(), 1.5);
    if (!c || -(wish.x * c.normal.x + wish.z * c.normal.z) < 0.7 * wish.length()) return false;
    enter(c);
    return true;
  }

  function strike() {
    exit(true);
    m.crouch = false;
    m.state = 'melee'; m.t = 0; struck = false; m.running = false;
    // Square up to the nearest enemy in front.
    let best = null, d = 3.2;
    for (const e of S.enemies?.list || []) {
      if (!e.pos || e.dead || e.hp <= 0) continue;
      v.copy(e.pos).sub(body.pos); const l = Math.hypot(v.x, v.z);
      if (l < d && (v.x * fwd.x + v.z * fwd.z) / Math.max(l, 0.01) > 0.35) { d = l; best = e; }
    }
    if (best) dir.copy(best.pos).sub(body.pos).setY(0).normalize(); else dir.copy(fwd);
    m.lunge = best ? clamp(d - 1.15, 0, 1.3) : 0.6;
    anim.play('melee', { dur: TUNE.melee.time, blend: 0.08 });
    const at = body.pos.clone().addScaledVector(dir, 0.7).setY(body.pos.y + 1.2);
    // The wedge ram runs on this event, and its stroke has to land with the arm.
    m.strikeAt = { pos: at, dir: dir.clone() };
  }

  function land() {
    struck = true;
    ctx.events.emit('melee', m.strikeAt);
    const at = v.copy(body.pos).addScaledVector(dir, 1.05); at.y += 1.15;
    const seen = new Set();
    const give = (e, part, point) => {
      if (!e || seen.has(e)) return;
      seen.add(e);
      const h = { point: point.clone(), normal: dir.clone().negate(), dir: dir.clone(), damage: TUNE.melee.damage, part, weapon: 'splitter', source: 'player' };
      S.vfx?.impact?.(h.point, h.normal, 'ceramic', 1.6);
      S.enemies?.damage?.(e, h);
    };
    if (live() && S.physics.overlapSphere) for (const n of S.physics.overlapSphere(at, TUNE.melee.reach * 0.7, 2, [])) give(n.object, n.part, n.point);
    else for (const e of S.enemies?.list || []) if (e.pos && v2.copy(e.pos).setY(at.y).distanceTo(at) < TUNE.melee.reach) give(e, 'chest', v2);
    S.vfx?.melee?.({ pos: at.clone(), dir: dir.clone() });
    S.render?.addShake?.(seen.size ? 0.14 : 0.05, 0.18);
    if (seen.size) S.weapons?.hitStop?.(0.05, 0.07);
  }

  // ---------------------------------------------------------------- frame

  /** i: { x, y, yaw, aim, fire, run, evade, melee, busy } for this frame, and from a gamepad { grab, hold, spend() }. */
  const trace = new V();
  m.update = (dt, i) => {
    step(dt, i);
    if (dt > 0) m.pace.lerp(v.copy(body.pos).sub(trace).divideScalar(dt).setY(0), ease(60, dt));
  };
  function step(dt, i) {
    fwd.set(Math.sin(i.yaw), 0, Math.cos(i.yaw)); right.set(-fwd.z, 0, fwd.x);
    wish.copy(right).multiplyScalar(i.x).addScaledVector(fwd, i.y);
    if (wish.lengthSq() > 1) wish.normalize();
    m.t += dt; m.aiming = false;
    trace.copy(body.pos);
    // A press during the tail of an action counts when the action ends.
    if (i.evade) buffered = 0.22; else buffered = Math.max(0, buffered - dt);
    const push = wish.length(), can = m.state === 'free' || m.state === 'cover';

    if (can && i.melee && !i.busy) strike();
    else if (can && i.grab && grab()) { buffered = 0; i.spend?.(); }
    else if (can && buffered > 0 && evade(i)) buffered = 0;
    else if (i.hold && i.run && m.state === 'free' && slam()) i.spend?.();

    if (m.state === 'free') {
      if (i.crouch) m.crouch = !m.crouch;
      const run = i.run && push > 0.4 && !i.aim && !i.fire && (m.running || m.braced || i.y > -0.2);
      if (run) m.crouch = false;
      // Running at a wall, she catches herself on it and stands braced until she is turned somewhere else.
      const to = Math.atan2(wish.x, wish.z);
      stuck = m.running && runT > 0.1 && m.pace.length() < 1.2 ? stuck + dt : 0;
      if (m.braced) m.braced = run && Math.abs(wrap(to - braceYaw)) < 0.45 && against(braceYaw);
      else if (run && m.running && against(to) && (m.square > 0.8 || stuck > 0.12)) {
        const hard = clamp(m.pace.length() / TUNE.run, 0, 1);
        m.braced = true; braceYaw = to;
        anim.dip(0.5 * hard); anim.hit(0, -0.7, 0.5 * hard);
        if (hard > 0.4) S.render?.addShake?.(0.05 * hard, 0.14);
      }
      stature();
      m.running = run && !m.crouch && !m.braced;
      runT = m.running ? runT + dt : 0;
      m.aiming = i.aim; m.low = m.crouch ? 1 : 0;
      if (m.braced) {
        toward(0, 0, 60, dt);
        turn(braceYaw, 10, dt);
      } else if (m.running) {
        // A heavy body at speed: heading swings at a fixed rate and pace builds over half a second.
        const h = Math.atan2(vel.x, vel.z), moving = Math.hypot(vel.x, vel.z) > 1, want = Math.atan2(wish.x, wish.z);
        const head = moving ? h + clamp(wrap(want - h), -TUNE.runTurn * dt, TUNE.runTurn * dt) : want;
        const top = TUNE.run * (0.62 + 0.38 * Math.min(1, runT / 0.5)) * m.slow;
        toward(Math.sin(head) * top, Math.cos(head) * top, TUNE.accel, dt);
        // Scraping along a wall, she faces the way she really goes.
        turn(m.pace.length() > 1.5 ? head + clamp(wrap(Math.atan2(m.pace.x, m.pace.z) - head), -0.9, 0.9) : head, 10, dt);
      } else {
        const top = (i.aim ? TUNE.aimWalk * (m.crouch ? 0.8 : 1) : m.crouch ? TUNE.crouch : TUNE.walk * (i.y < -0.3 ? 0.82 : 1)) * m.slow;
        toward(wish.x * top, wish.z * top, push > 0.05 ? TUNE.accel : TUNE.brake, dt);
        // Standing still, the body only follows once the aim has moved well to one side.
        const gap = wrap(i.yaw - m.facing);
        if (i.aim || i.fire || push > 0.05) turn(i.yaw, i.aim ? 14 : 9, dt); else if (Math.abs(gap) > 0.9 || m.turning) { m.turning = Math.abs(gap) > 0.12; turn(i.yaw, 7, dt); }
      }
    } else if (m.state === 'enter') {
      const k = Math.min(1, m.t / m.cover.time), e = 1 - (1 - k) ** 2;
      v.copy(start).lerp(goal, e).sub(body.pos).divideScalar(Math.max(dt, 1 / 240)).clampLength(0, 14);
      vel.x = v.x; vel.z = v.z; m.low = m.cover.high ? 0 : 1;
      const c = m.cover, wall = Math.atan2(c.along.x * m.coverSide, c.along.z * m.coverSide);
      turn(wall, 13, dt);
      if (k >= 1) {
        m.state = 'cover'; m.t = 0; vel.x = vel.z = 0;
        ctx.events.emit('cover:enter', { pos: body.pos.clone(), height: c.ref.height, normal: c.normal });
        S.render?.addShake?.(0.05, 0.14);
        anim.hit(m.coverSide * 0.5, 0.2, 0.9);
        S.vfx?.impact?.(v2.copy(goal).addScaledVector(c.normal, -TUNE.stand).setY(goal.y + 0.9), c.normal, 'stone', 0.5);
      }
    } else if (m.state === 'cover') {
      m.aiming = i.aim;
      inCover(dt, i);
    } else if (m.state === 'roll') {
      // By `feet` both boots are down and she has come to rest. Pushed on, she goes into her stride as the first one touches.
      const k = m.t / TUNE.roll.time, on = push > 0.3 && !i.aim && !i.fire, u = clamp((k - 0.53) / (TUNE.roll.feet - 0.53), 0, 1), s = TUNE.roll.speed * (on ? 1 - 0.3 * u : 1 - u * u * (3 - 2 * u)) * m.slow;
      vel.x = dir.x * s; vel.z = dir.z * s;
      // Out of a roll away from what she is looking at, she comes up already turning back to it.
      if (k > 0.58 && Math.cos(i.yaw - Math.atan2(dir.x, dir.z)) < -0.3) turn(i.yaw, 10, dt); else turn(Math.atan2(dir.x, dir.z), 22, dt);
      // Up on her feet again, she may bring the gun to bear before the tumble has quite run out.
      if (k >= 1 || (k > 0.86 && (i.aim || i.fire)) || (k > TUNE.roll.feet && on)) { m.state = 'free'; anim.stop(0.2); }
    } else if (m.state === 'vault') {
      // Half linear, half eased: a push off the coping, not a slide over it.
      const k = Math.min(1, m.t / TUNE.vault.time), e = 0.5 * k + 0.5 * k * k * (3 - 2 * k), x = body.pos.x, z = body.pos.z;
      body.pos.lerpVectors(start, goal, e);
      vel.set((body.pos.x - x) / Math.max(dt, 1e-3), 0, (body.pos.z - z) / Math.max(dt, 1e-3));
      turn(Math.atan2(dir.x, dir.z), 18, dt);
      if (k >= 1) { m.state = 'free'; anim.stop(0.18); anim.dip(0.5); S.render?.addShake?.(0.04, 0.12); }
      return;
    } else if (m.state === 'melee') {
      const k = m.t / TUNE.melee.time, push2 = k > 0.18 && k < 0.42 ? m.lunge / (0.24 * TUNE.melee.time) : 0;
      toward(dir.x * push2, dir.z * push2, 60, dt);
      turn(Math.atan2(dir.x, dir.z), 20, dt);
      if (!struck && m.t >= TUNE.melee.hit) land();
      if (k >= 0.92) { m.state = 'free'; anim.stop(0.2); }
    } else if (m.state === 'down') {
      toward(0, 0, 20, dt);
      m.aiming = i.aim;
      // On her knees she only comes round when the aim has gone past what her back can turn.
      const gap = wrap(i.yaw - m.facing);
      if (Math.abs(gap) > 1) turn(i.yaw - Math.sign(gap) * 0.9, 5, dt);
    }
    if (m.state !== 'free') { stature(); m.braced = false; }

    if (dt > 0) travel(dt);
  }

  m.ground = ground;
  m.exitCover = exit;
  m.enterCover = enter;
  m.findCover = findCover;
  m.place = (pos, yaw) => { exit(true); m.crouch = m.stooped = false; body.height = TUNE.tall; body.pos.copy(pos); body.stepOffset = 0; vel.set(0, 0, 0); m.pace.set(0, 0, 0); m.braced = false; m.facing = yaw; m.state = 'free'; m.running = false; m.low = 0; };
  return m;
}
