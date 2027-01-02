/**
 * Decisions and movement.
 *
 * Attack tokens keep a fight readable: at most three rifles, two blades and one heavy attack at a time. Whoever holds
 * no token keeps moving, flanks or stays down. Every attack has a wind-up of at least 0.45 s before it can hurt.
 */
import { LIP } from './models/saint.js';
import * as THREE from 'three';
import { clamp, damp, kick, wrap, LEAP } from './motion/common.js';
import { MUZZLE } from './models/potter.js';

const TOKENS = { rifle: 3, blade: 2, heavy: 1 };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Footprints: circles along the body, [distance ahead, radius]. A Shard is far longer than it is wide. */
const PRINT = { shard: [[0.55, 0.36], [-0.4, 0.36]], potter: [[0, 0.45]], bellows: [[0, 0.85]] };
const HERO = 0.42;
/** Free ground round the Saint's middle that its route asks for, in metres: as much as it would like, and what it needs. */
const ROOM = 1.6, GIRTH = 1.25;
/** Seconds between two burns while she stands in the Bellows' fire. */
const BURN = 0.19;

export function createBrain(ctx, api, slag, ground) {
  const S = ctx.systems, rng = ctx.rng.fork(43), list = api.list;
  const held = { rifle: new Set(), blade: new Set(), heavy: new Set() };
  const live = (s) => s && !s.stub;
  const nav = () => (live(S.world) ? S.world.nav : null);
  const target = new THREE.Vector3(), targetVel = new THREE.Vector3(), before = new THREE.Vector3();
  const most = { ...TOKENS };
  let paths = 0, primed = false, lull = 0, bladeT = 0;

  const claim = (e, kind) => { if (held[kind].has(e)) return true; if (held[kind].size >= most[kind] || (kind === 'blade' && ctx.time.t < bladeT)) return false; held[kind].add(e); if (kind === 'blade' && lull) bladeT = ctx.time.t + 6; return true; };
  function release(e) { for (const k in held) held[k].delete(e); }

  // ---- senses ------------------------------------------------------------------------------------------------------

  /** Called once per frame before anyone thinks. */
  function begin(dt) {
    paths = 2;
    // The Saint is the fight. While it lives one Shard cuts at a time, seconds after the last, none begins while it strikes
    // from close by, and only one rifle speaks.
    const boss = list.find((e) => e.type === 'saint' && !e.dead);
    const by = boss && flat(boss.pos, target) < FAR;
    most.blade = !boss ? TOKENS.blade : by && boss.busy() ? 0 : 1;
    most.rifle = !boss ? TOKENS.rifle : by && boss.busy() ? 0 : 1;
    lull = boss ? 2.8 : 0;
    const p = S.player?.pos;
    if (!p) return false;
    if (!primed) { before.copy(p); primed = true; }
    if (dt > 0) targetVel.lerp(_a.subVectors(p, before).divideScalar(dt).clampLength(0, 8), 1 - Math.exp(-8 * dt));
    before.copy(p); target.copy(p);
    return true;
  }
  const chestY = () => target.y + (S.player.crouched || S.player.inCover || S.player.state?.crouched ? 0.85 : 1.25);

  function look(e, dt) {
    if ((e.eyeT -= dt) <= 0) {
      e.eyeT = 0.2 + rng() * 0.12;
      _a.set(e.pos.x, e.pos.y + e.spec.eye, e.pos.z);
      e.sees = live(S.physics) && S.physics.visible ? S.physics.visible(_a, target.x, chestY(), target.z) : true;
      if (e.sees) { e.lastSeen.copy(target); e.blind = 0; }
    }
    if (!e.sees) e.blind += dt;
    // Heads track a remembered place, not the player's true position through a wall.
    const t = e.sees ? target : e.lastSeen;
    _b.set(t.x, e.sees ? chestY() : t.y + 1.2, t.z);
    e.look.lerp(_b, 1 - Math.exp(-7 * dt));
  }

  // ---- movement ----------------------------------------------------------------------------------------------------

  /** Waypoints to a goal. The Saint keeps to ground that is wide enough for its legs, as long as such a way exists. */
  function way(e, goal) {
    if (e.type === 'saint') for (const radius of [ROOM, GIRTH]) { const p = nav().path(e.pos, goal, { radius }); if (p.length && (radius === GIRTH || flat(p[p.length - 1], goal) < 2.5)) return p; }
    return nav().path(e.pos, goal, { radius: Math.min(e.radius, 0.9) });
  }

  function route(e, goal) {
    const n = nav();
    e.goal.copy(goal); e.routeT = 0.9 + rng() * 0.6; e.leg = 0;
    if (!n?.path) { e.path = [goal.clone()]; return; }
    const p = way(e, goal);
    e.path = p.length ? p : n.nearest ? [n.nearest(goal.x, goal.z, e.radius) || goal.clone()] : [goal.clone()];
  }

  /** Metres still to walk along its route. */
  function ahead(e) {
    let l = 0, from = e.pos;
    for (let i = e.leg; i < (e.path?.length || 0); i++) { l += flat(from, e.path[i]); from = e.path[i]; }
    return l;
  }

  /** Head for a goal at a speed; writes e.want. Returns the distance left. */
  function go(e, goal, speed) {
    const n = nav(), left = flat(e.pos, goal);
    if ((flat(e.goal, goal) > 1.4 || e.routeT <= 0 || !e.path) && paths > 0) { paths--; route(e, goal); }
    if (!e.path) { e.want.set(0, 0, 0); return left; }
    while (e.leg < e.path.length - 1 && (flat(e.pos, e.path[e.leg]) < 0.55 || (n?.clearLine && flat(e.pos, e.path[e.leg]) < 3 && n.clearLine(e.pos.x, e.pos.z, e.path[e.leg + 1].x, e.path[e.leg + 1].z, e.radius)))) e.leg++;
    const w = e.path[e.leg], dx = w.x - e.pos.x, dz = w.z - e.pos.z, d = Math.hypot(dx, dz) || 1;
    // Ease into the final point so that feet have time to settle.
    let v = speed * (e.leg === e.path.length - 1 ? clamp(d / (0.35 + speed * 0.16), 0, 1) : 1);
    if (e.type === 'saint' && e.leg < e.path.length - 1) {
      // Five tonnes at a run cannot take a corner: it slows for one in time.
      const q = e.path[e.leg + 1], bend = Math.abs(wrap(Math.atan2(q.x - w.x, q.z - w.z) - Math.atan2(dx, dz))), safe = 1.9 + 3.6 * clamp(1 - bend / 1.1);
      v = Math.min(v, Math.sqrt(safe * safe + 3 * d));
    }
    e.want.set((dx / d) * v, 0, (dz / d) * v);
    return left;
  }

  function face(e, x, z, dt, rate = 1) {
    const a = wrap(Math.atan2(x, z) - e.yaw), max = e.spec.turn * rate;
    const w = clamp(a * 6, -max, max);
    e.turn = damp(e.turn, w, 9, dt);
    e.yaw = wrap(e.yaw + e.turn * dt);
    return Math.abs(a);
  }
  const faceTarget = (e, dt, rate) => face(e, e.look.x - e.pos.x, e.look.z - e.pos.z, dt, rate);

  function separate(e) {
    for (const o of list) {
      if (o === e || o.dead) continue;
      const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, gap = (e.radius + o.radius) * 1.5 + (o.type === e.type && e.type === 'potter' ? 1.3 : 0.25), d2 = dx * dx + dz * dz;
      if (d2 > gap * gap || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), k = ((gap - d) / gap) * 2.6 * Math.min(1.6, o.spec.mass / e.spec.mass);
      // Mostly sideways to the way it is going, so that two in a corridor pass instead of stopping.
      e.want.x += (dx / d) * k - (dz / d) * k * 0.35; e.want.z += (dz / d) * k + (dx / d) * k * 0.35;
    }
    unmask(e);
  }

  /** The nearest open ground to a wanted spot that is clear of the others, and not behind or before one as the player sees it. */
  function berth(pos, radius) {
    const n = nav(), p = S.player?.pos;
    if (!n?.nearest || !p) return pos;
    const clear = (q) => list.every((o) => {
      if (o.dead) return true;
      const r = radius + o.radius, ax = q.x - p.x, az = q.z - p.z, bx = o.pos.x - p.x, bz = o.pos.z - p.z;
      if (flat(q, o.pos) < r * 1.5 + 0.5) return false;
      const apart = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
      return apart > (radius / Math.max(1, flat(q, p)) + o.radius / Math.max(1, flat(o.pos, p))) * 1.4;
    });
    const l = flat(pos, p) || 1, vx = (pos.x - p.x) / l, vz = (pos.z - p.z) / l;
    for (let i = 0; i < 27; i++) {
      const side = Math.ceil((i % 9) / 2) * (i % 2 ? 1 : -1) * 1.1, back = Math.floor(i / 9) * 1.6;
      const q = n.nearest(pos.x + vz * side + vx * back, pos.z - vx * side + vz * back, radius);
      if (q && clear(q)) return q;
    }
    return pos;
  }

  /** The farther of two that line up from the player's side drifts out from behind the nearer one. */
  function unmask(e) {
    if (e.busy() || e.crouchW > 0.1 || e.mood === 'enter') return;
    const l = flat(e.pos, target) || 1, vx = (e.pos.x - target.x) / l, vz = (e.pos.z - target.z) / l;
    for (const o of list) {
      if (o === e || o.dead) continue;
      const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, behind = dx * vx + dz * vz, side = dx * vz - dz * vx, wide = (e.radius + o.radius) * 1.15;
      if (behind <= 0 || behind > 5 || Math.abs(side) >= wide) continue;
      const k = (Math.abs(side) > 0.05 ? Math.sign(side) : e.seed < 0.5 ? -1 : 1) * (1 - Math.abs(side) / wide) * 1.1;
      e.want.x += vz * k; e.want.z -= vx * k;
    }
  }

  function move(e, dt) {
    const s = e.spec, a = (s.accel + e.rush) * dt, dx = e.want.x - e.vel.x, dz = e.want.z - e.vel.z, d = Math.hypot(dx, dz), k = d > a ? a / d : 1;
    e.vel.x += dx * k; e.vel.z += dz * k; e.vel.y = 0;
    const speed = Math.hypot(e.want.x, e.want.z);
    const x = e.pos.x, z = e.pos.z, sh = e.shove, n = nav();
    // A shove carries it to the edge of the open ground and no further.
    if (sh.lengthSq() < 0.02 || (n?.isWalkable && n.isWalkable(x, z) && !n.isWalkable(x + sh.x * (dt + 0.05), z + sh.z * (dt + 0.05)))) sh.set(0, 0, 0);
    if (e.capsule && live(S.physics) && S.physics.moveCapsule && !(e.mood === 'enter' && e.rise > 0)) {
      e.fall = e.capsule.grounded ? 1 : Math.min(25, e.fall + 13 * dt);
      _a.set(e.vel.x + sh.x, -e.fall, e.vel.z + sh.z);
      S.physics.moveCapsule(e.capsule, _a, dt);
      if (e.capsule.wall && dt > 0) { e.vel.x = (e.pos.x - x) / dt; e.vel.z = (e.pos.z - z) / dt; sh.set(0, 0, 0); }
    } else {
      e.pos.x += (e.vel.x + sh.x) * dt; e.pos.z += (e.vel.z + sh.z) * dt;
      e.pos.y = e.capsule ? ground(e.pos.x, e.pos.z) : damp(e.pos.y, ground(e.pos.x, e.pos.z), 3, dt);
    }
    sh.multiplyScalar(Math.exp(-4.5 * dt));
    // Stuck: wants to move and is not. Try another way, then step to the nearest open ground.
    e.stuckT = speed > 0.6 && Math.hypot(e.pos.x - x, e.pos.z - z) < speed * dt * 0.2 ? e.stuckT + dt : Math.max(0, e.stuckT - dt * 2);
    if (e.stuckT > 0.8) {
      e.stuckT = 0; e.path = null; e.stuckN++;
      const free = nav()?.nearest?.(e.pos.x + rng.range(-1, 1), e.pos.z + rng.range(-1, 1), e.radius);
      if (free && e.stuckN > 2 && e.type !== 'saint') { e.pos.set(free.x, ground(free.x, free.z), free.z); e.stuckN = 0; } else if (free) { e.goal.set(1e3, 0, 1e3); e.sidestep = 0.5; e.side = -e.side; }
    }
  }

  /** After everyone has moved: no body may stand in another, nor in the player. */
  function resolve(dt) {
    const n = nav(), most = 8 * dt;
    const shift = (e, x, z) => {
      const l = Math.hypot(x, z), k = l > most ? most / l : 1;
      if (n?.isWalkable && !n.isWalkable(e.pos.x + x * k, e.pos.z + z * k)) return;
      e.pos.x += x * k; e.pos.z += z * k;
    };
    const down = (e) => PRINT[e.type] && !e.dead && !e.puppet && !(e.mood === 'enter' && e.rise > 0);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!down(e)) continue;
      for (const [az, ar] of PRINT[e.type]) {
        const ax = Math.sin(e.yaw) * az, ac = Math.cos(e.yaw) * az;
        for (let j = i + 1; j < list.length; j++) {
          const o = list[j];
          if (!down(o) || Math.abs(o.pos.y - e.pos.y) > 1.2 || flat(o.pos, e.pos) > 3) continue;
          for (const [bz, br] of PRINT[o.type]) {
            let dx = e.pos.x + ax - o.pos.x - Math.sin(o.yaw) * bz, dz = e.pos.z + ac - o.pos.z - Math.cos(o.yaw) * bz;
            let d = Math.hypot(dx, dz);
            const deep = ar + br - d;
            if (deep <= 0) continue;
            // Exactly on top of each other: any direction will do, as long as both agree on it.
            if (d < 1e-3) { dx = 1; dz = 0; d = 1; }
            const share = o.spec.mass / (e.spec.mass + o.spec.mass), k = deep / d;
            shift(e, dx * k * share, dz * k * share); shift(o, -dx * k * (1 - share), -dz * k * (1 - share));
            // Take away the speed at which they close, or they would press together again next frame.
            const nx = dx / d, nz = dz / d, close = (e.vel.x - o.vel.x) * nx + (e.vel.z - o.vel.z) * nz;
            if (close < 0) { e.vel.x -= nx * close * share; e.vel.z -= nz * close * share; o.vel.x += nx * close * (1 - share); o.vel.z += nz * close * (1 - share); }
          }
        }
        if (e.pounce && e.rise > 1) continue;
        const dx = e.pos.x + ax - target.x, dz = e.pos.z + ac - target.z, d = Math.hypot(dx, dz) || 1, deep = ar + HERO - d;
        if (deep > 0 && Math.abs(target.y - e.pos.y) < 1.6) shift(e, (dx / d) * deep, (dz / d) * deep);
      }
    }
  }

  // ---- entrances ---------------------------------------------------------------------------------------------------

  function enter(e, o) {
    const s = o.spawn || o;
    e.eyeT = rng() * 0.2; e.sees = false; e.blind = 0; e.lastSeen.copy(S.player?.pos || e.pos);
    e.path = null; e.goal.set(1e3, 0, 1e3); e.routeT = 0; e.leg = 0; e.stuckT = 0; e.stuckN = 0; e.side = rng() < 0.5 ? -1 : 1; e.sidestep = 0;
    e.mood = 'enter'; e.moodT = 0; e.wait = 0; e.cover = null; e.burst = 0; e.cool = 0.6 + rng() * 1.5; e.focus = 0; e.pressed = 0; e.lured = null;
    e.guard = null; e.wards = []; e.role = rng(); e.cores = e.backed = 0; e.used = {}; e.plan = null; e.spot = null; e.barred = false; e.scanT = 0; e.away = 0; e.surge = 0; e.walked = 0; e.rush = 0; e.thrown = 0; e.sankAt = -99; e.arrived = false; e.going = true; e.prowl = 0; e.burn = 0; e.jet = null;
    e.entry = null;
    if (!s.kind) { e.mood = 'hunt'; return; }
    const d = s.dir || _a.set(Math.sin(e.yaw), 0, Math.cos(e.yaw));
    e.yaw = Math.atan2(d.x, d.z);
    if (s.kind === 'gantry' && !e.spec.flies) {
      e.rise = Math.max(3, ((o.from || s.from)?.y ?? e.pos.y + 6) - e.pos.y); e.drop = 4;
      e.entry = { kind: 'gantry', x: e.pos.x + d.x * 2, z: e.pos.z + d.z * 2, from: e.pos.y + e.rise };
    } else {
      e.entry = { kind: s.kind, x: e.pos.x + d.x * 4.2, z: e.pos.z + d.z * 4.2 };
      if (ctx.time.t - (enter[s.kind] || -9) > 1.2) S.vfx.spawn?.({ kind: s.kind, pos: e.pos, dir: d });
      enter[s.kind] = ctx.time.t;
    }
  }

  function arrive(e, dt) {
    const n = e.entry;
    e.want.set(0, 0, 0);
    if (n.kind === 'gantry' && e.rise > 0) {
      e.drop += 13 * dt; e.rise = Math.max(0, e.rise - e.drop * dt);
      if (e.rise > 0) return;
      const hard = Math.min(1.5, e.drop / 9);
      kick(e, 8, -13 * hard); kick(e, 5, 4 * hard); e.wait = e.type === 'bellows' ? 0.9 : 0.4;
      if (e.type === 'potter') { e.crouchW = 1.1; }
      S.vfx.spawn?.({ kind: 'gantry', pos: e.pos, dir: _a.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)), from: { y: n.from } });
      S.audio.play?.(e.type === 'bellows' ? 'saint_slam' : 'impact_metal', { pos: e.pos, gain: 0.8 });
      S.render.addShake?.(0.05 + 0.1 * hard, 0.25);
      return;
    }
    if ((e.wait -= dt) > 0) return;
    e.crouchW = damp(e.crouchW, 0, 6, dt);
    const dx = n.x - e.pos.x, dz = n.z - e.pos.z, d = Math.hypot(dx, dz), v = e.spec.stroll * 1.6;
    e.want.set((dx / d) * v, 0, (dz / d) * v);
    face(e, dx, dz, dt);
    e.moodT += dt;
    if (d < 0.6 || e.moodT > 5) { e.mood = 'hunt'; e.moodT = 0; }
  }

  // ---- cover -------------------------------------------------------------------------------------------------------

  /** Best free stand point that puts stone between us and the player, at a useful range. */
  function findCover(e) {
    const covers = live(S.world) ? S.world.covers : null;
    if (!covers?.length) return null;
    const flank = e.role > 0.62, bx = e.pos.x - target.x, bz = e.pos.z - target.z, bear = Math.atan2(bx, bz);
    let best = null, score = -1e9;
    for (const c of covers) {
      const mx = (c.a.x + c.b.x) / 2, mz = (c.a.z + c.b.z) / 2;
      const px = target.x - mx, pz = target.z - mz, range = Math.hypot(px, pz);
      if (range < 5.5 || range > 24) continue;
      const block = -(px * c.normal.x + pz * c.normal.z) / range;
      if (block < 0.35) continue;
      for (const t of [0.25, 0.75]) {
        const x = c.a.x + (c.b.x - c.a.x) * t + c.normal.x * 0.62, z = c.a.z + (c.b.z - c.a.z) * t + c.normal.z * 0.62;
        if (list.some((o) => o !== e && !o.dead && (Math.hypot(o.pos.x - x, o.pos.z - z) < 1.3 || (o.cover && Math.hypot(o.cover.x - x, o.cover.z - z) < 1.5)))) continue;
        const walk = Math.hypot(x - e.pos.x, z - e.pos.z), turn = Math.abs(wrap(Math.atan2(x - target.x, z - target.z) - bear));
        const s = block * 5 - walk * 0.42 - Math.abs(range - 12) * 0.35 + (flank ? Math.min(turn, 1.9) * 4 : -turn) + (c.height === 'low' ? 1.5 : 0) + rng() * 2;
        if (s > score) { score = s; best = { x, z, y: c.a.y, high: c.height === 'high', normal: c.normal }; }
      }
    }
    return best;
  }

  // ---- Potter ------------------------------------------------------------------------------------------------------

  function shoot(e, dt) {
    // Wind-up: the rifle is levelled and its throat burns brighter for half a second before the first round.
    e.windup += dt;
    e.primed = Math.max(e.primed, clamp(e.windup / 0.45));
    if (e.windup < 0.5 || (e.gap -= dt) > 0) return e.burst > 0;
    e.gap = 0.135; e.burst--;
    e.point('gun', ...MUZZLE, _a);
    _b.copy(e.look).addScaledVector(targetVel, (flat(_a, e.look) / 70) * 0.55);
    // The first rounds of a burst land beside the player; staying in the open lets the aim close in.
    e.focus = Math.min(1, e.focus + 0.045 * e.accuracy);
    const d = _b.distanceTo(_a), wide = (1.15 - e.focus) * 0.75 * (e.burst > 3 ? 1.5 : 1);
    _b.x += rng.range(-wide, wide); _b.y += rng.range(-wide, wide) * 0.5; _b.z += rng.range(-wide, wide);
    _c.subVectors(_b, _a).divideScalar(d || 1);
    if (S.weapons.enemyShot && live(S.weapons)) S.weapons.enemyShot({ from: _a, dir: _c, damage: 7 * e.damageScale, owner: e, spread: 0.012, weapon: 'potter' });
    else S.vfx.muzzle?.({ pos: _a, dir: _c, weapon: 'potter' });
    kick(e, 4, 30); kick(e, 5, -0.7); kick(e, 7, -0.5); e.primed = 0.45;
    return e.burst > 0;
  }
  const ready = (e) => { e.burst = rng.int(4, 6); e.windup = 0; e.gap = 0; };

  function thinkPotter(e, dt) {
    const s = e.spec, d = flat(e.pos, target);
    e.pressed = Math.max(0, e.pressed - dt * 0.6); e.cool -= dt;
    if (!e.sees) e.focus = Math.max(0, e.focus - dt * 0.35);
    switch (e.mood) {
      case 'hunt': {
        e.crouchW = damp(e.crouchW, 0, 7, dt); e.aimW = e.sees && d < 22 ? 0.75 : 0;
        if ((e.moodT -= dt) <= 0) { e.moodT = 1.2 + rng(); const c = findCover(e); if (c) { e.cover = c; e.mood = 'cover'; e.settled = false; } }
        const left = go(e, target, d > 15 ? s.speed : s.stroll * 1.3);
        if (d < 9 || (e.sees && d < 13)) { strafe(e, d, dt); }
        if (left > 12) face(e, e.vel.x, e.vel.z, dt); else faceTarget(e, dt);
        if (e.sees && e.cool <= 0 && d < 26 && claim(e, 'rifle')) { ready(e); e.back = 'hunt'; e.mood = 'fire'; }
        break;
      }
      case 'cover': {
        const c = e.cover;
        const left = go(e, _c.set(c.x, c.y, c.z), flat(e.pos, c) > 3 ? s.speed : 2.2);
        if (left > 0.45 && !e.settled) {
          e.crouchW = damp(e.crouchW, d < 18 ? 0.35 : 0, 6, dt); e.aimW = 0;
          face(e, e.want.x, e.want.z, dt, 1.4);
          if ((e.coverT = (e.coverT || 0) + dt) > 9) { e.mood = 'hunt'; e.moodT = 1; e.cover = null; e.coverT = 0; }
          break;
        }
        if (!e.settled) { e.settled = true; e.coverT = 0; e.peeks = rng.int(3, 5); e.wait = 0.7 + rng() * 1.2; kick(e, 8, -3); }
        e.want.set(0, 0, 0);
        e.crouchW = damp(e.crouchW, c.high ? 0.25 : 1.1, 7, dt); e.aimW = damp(e.aimW, 0.25, 6, dt);
        faceTarget(e, dt, 0.8);
        // Exposed: the player has come round the side.
        const open = (target.x - c.x) * c.normal.x + (target.z - c.z) * c.normal.z > 0.6;
        if (open || d < 4.5 || e.blind > 7) { e.mood = 'hunt'; e.moodT = open ? 0 : 2.5; e.cover = null; e.role = rng(); break; }
        if ((e.wait -= dt) > 0 || e.pressed > 1.4) break;
        if (e.peeks <= 0) { e.role = rng() * 0.5 + 0.5; const n = findCover(e); if (n) { e.cover = n; e.settled = false; } else e.peeks = 3; break; }
        if (claim(e, 'rifle')) { ready(e); e.peeks--; e.back = 'cover'; e.mood = 'fire'; }
        break;
      }
      case 'fire': {
        e.want.set(0, 0, 0);
        const c = e.cover;
        if (c?.high && e.back === 'cover') { // Lean out round the end of a tall piece.
          const l = Math.abs(e.pos.x - c.x) + Math.abs(e.pos.z - c.z) < 0.75 ? 1.3 : 0;
          e.want.set(-c.normal.z * e.side * l, 0, c.normal.x * e.side * l);
        } else if (!c) strafe(e, d, dt, 0.7);
        e.crouchW = damp(e.crouchW, c && !c.high ? 0.12 : 0, 9, dt); e.aimW = 1;
        const off = faceTarget(e, dt, 1.2);
        if (off > 0.9) break;
        const more = shoot(e, dt);
        if (!more || e.pressed > 2.2 || (e.blind > 1.2 && e.windup > 0.5)) { release(e); e.mood = e.back; e.cool = 1.1 + rng() * 1.8 / e.aggression + lull; e.wait = 0.9 + rng() * 1.6 / e.aggression; e.moodT = 0.6; }
        break;
      }
    }
  }

  /** Sidestep at a comfortable distance. */
  function strafe(e, d, dt, k = 1, keep = 10) {
    if ((e.sideT = (e.sideT || 0) - dt) <= 0) { e.sideT = 1.4 + rng() * 2; e.side = rng() < 0.5 ? -1 : 1; }
    const dx = (target.x - e.pos.x) / d, dz = (target.z - e.pos.z) / d, r = clamp((d - keep) * (keep < 6 ? 0.8 : 0.25), -1, 1), v = e.spec.stroll * k;
    const x = (dx * r - dz * e.side) * v, z = (dz * r + dx * e.side) * v, n = nav();
    if (n?.isWalkable && !n.isWalkable(e.pos.x + x * 0.6, e.pos.z + z * 0.6)) { e.side = -e.side; e.want.set(0, 0, 0); } else e.want.set(x, 0, z);
  }

  // ---- Shard -------------------------------------------------------------------------------------------------------

  const hitPlayer = (e, reach, arc, dmg) => {
    const dx = target.x - e.pos.x, dz = target.z - e.pos.z, d = Math.hypot(dx, dz);
    if (d > reach || Math.abs(target.y - e.pos.y) > 1.6 || Math.abs(wrap(Math.atan2(dx, dz) - e.yaw)) > arc) return false;
    S.player.damage?.(dmg * e.damageScale, e.pos.clone());
    S.render.addShake?.(0.12, 0.2);
    return true;
  };

  /** True while the point of one of its blades is in her. */
  function bitten(e, hands) {
    for (const side of hands) {
      e.point(`blade${side}`, 0, -0.62, 0.02, _a);
      if (Math.hypot(_a.x - target.x, _a.z - target.z) < HERO + 0.06 && _a.y > target.y + 0.1 && _a.y < chestY() + 0.6) return true;
    }
    return false;
  }
  const cut = (e, dmg) => { S.player.damage?.(dmg * e.damageScale, e.pos.clone()); S.render.addShake?.(0.12, 0.2); S.audio.play?.('impact_ceramic', { pos: e.pos, gain: 0.5, rate: 1.5 }); };

  function thinkShard(e, dt) {
    const s = e.spec, d = flat(e.pos, target), a = e.act;
    e.cool -= dt;
    if (a.name === 'leap') {
      if (a.k < LEAP.go) { e.want.set(0, 0, 0); faceTarget(e, dt); e.primed = Math.max(e.primed, clamp(a.k / 0.1)); return; }
      if (!a.fired) {
        a.fired = 1;
        const v = clamp((d - 1.1) / (LEAP.air * a.dur), 2, 12.5), dx = target.x + targetVel.x * 0.25 - e.pos.x, dz = target.z + targetVel.z * 0.25 - e.pos.z, l = Math.hypot(dx, dz) || 1;
        e.jump.set((dx / l) * v, 0, (dz / l) * v); e.yaw = Math.atan2(dx, dz); e.turn = 0;
        S.audio.play?.('shard_voice', { pos: e.pos, rate: 1.25 });
      }
      const f = (a.k - LEAP.go) / LEAP.air, down = (f - 1) * LEAP.air * a.dur;
      // The blow throws it back off her; a miss only lets it slide on a little.
      if (a.fired === 1 && f > 0.35 && down < 0.1 && bitten(e, 'LR')) { a.fired = 2; cut(e, 15); e.jump.multiplyScalar(-0.3); }
      e.want.copy(e.jump).multiplyScalar(f < 1 ? 1 : (a.fired === 2 ? 1 : 0.2) * clamp(1 - down / 0.28)); e.vel.x = e.want.x; e.vel.z = e.want.z;
      e.pounce = Math.sin(clamp(f) * Math.PI) * 0.85;
      if (f >= 1 && !e.touched) { e.touched = true; S.vfx.footstep?.(e.pos, { strength: 1.6 }); }
      return;
    }
    e.pounce = 0; e.touched = false;
    if (a.name === 'slash') {
      e.want.set(0, 0, 0);
      if (a.k < 0.5) faceTarget(e, dt);
      // It steps in under the raised blade, so that the cut reaches her.
      if (a.k > 0.42 && a.k < 0.58) { const v = clamp((d - 1.3) / 0.08, 0, 7); e.want.set(Math.sin(e.yaw) * v, 0, Math.cos(e.yaw) * v); e.vel.copy(e.want); }
      if (a.k > 0.51 && a.k < 0.68 && !a.fired && bitten(e, a.side > 0 ? 'L' : 'R')) { a.fired = 1; cut(e, 12); }
      return;
    }
    if (e.mood === 'away') {
      // After a strike it breaks off to one side, which gives the player a beat.
      const l = d || 1, dx = (e.pos.x - target.x) / l, dz = (e.pos.z - target.z) / l;
      go(e, _c.set(e.pos.x + dx * 3 - dz * e.side * 4, e.pos.y, e.pos.z + dz * 3 + dx * e.side * 4), s.speed * 0.8);
      face(e, e.vel.x, e.vel.z, dt);
      if ((e.moodT -= dt) <= 0) e.mood = 'hunt';
      return;
    }
    // Without a turn to strike, or still recovering, it prowls round the player just out of reach.
    // A couple of seconds of that is enough: then it breaks off and comes in again from the other side. Its rest is not cut short.
    if (e.prowl > 2.5) { e.prowl = 0; e.mood = 'away'; e.moodT = 1 + rng() * 0.8; e.side = -e.side; return; }
    const wary = d < 7 && (e.cool > 0.25 || (!held.blade.has(e) && held.blade.size >= most.blade));
    if (wary) { e.prowl += dt; strafe(e, d, dt, 1.5, 3.9 + e.seed * 1.3); } else if (d < 1.7) e.want.set(0, 0, 0); else {
      // Come in on a curve; a straight charge is easy to read and dull to watch.
      const w = d > 6 ? Math.sin(e.time * 0.9 + e.seed * 6) * Math.min(4, d * 0.3) : 0;
      go(e, _c.set(target.x - ((target.z - e.pos.z) / (d || 1)) * w, target.y, target.z + ((target.x - e.pos.x) / (d || 1)) * w), s.speed);
    }
    if (d > 4 && !wary) face(e, e.vel.x + (target.x - e.pos.x) * 0.05, e.vel.z + (target.z - e.pos.z) * 0.05, dt); else faceTarget(e, dt);
    if (e.cool > 0 || Math.abs(target.y - e.pos.y) > 1.2) return;
    if (d < 2.1 && claim(e, 'blade')) { e.begin('slash', 1.0, rng() < 0.5 ? -1 : 1); done(e, 0.9 + rng()); }
    else if (d > 3 && d < 5.8 && e.sees && claim(e, 'blade')) { e.begin('leap', 1.45); done(e, 1.6 + rng() * 1.2); }
  }
  const done = (e, cool) => { e.prowl = 0; e.cool = e.act.dur + cool / e.aggression + lull; e.mood = 'away'; e.moodT = 0.7 + rng() * 0.7; e.side = rng() < 0.5 ? -1 : 1; e.freeAt = ctx.time.t + e.act.dur; };

  // ---- Bellows -----------------------------------------------------------------------------------------------------

  /**
   * Fire hurts only where it is drawn: the jet itself says whether it touches her, so its front, its bend and its last
   * tongue after the valve has shut all count, and nothing else does.
   */
  function scorch(e, dt) {
    // Emitters are reused: until the effects have run once, a new one still holds the jet of the last user.
    if (e.gout?.jet?.owner === e.gout) e.jet = e.gout.jet;
    if (!e.jet) return;
    const { run, dir, mesh: { position: from } } = e.jet;
    // The height on her body that the cone passes closest to.
    _a.set(target.x, clamp(from.y + dir.y * flat(from, target), target.y + 0.4, chestY()), target.z);
    if ((e.burn -= dt) <= 0 && e.jet.touches(_a, 0.3) && (!live(S.physics) || !S.physics.visible || S.physics.visible(from, _a.x, _a.y, _a.z))) { e.burn = BURN; S.player.damage?.(7 * e.damageScale, e.pos.clone()); }
    if (!e.gout && run.y <= run.x) e.jet = null;
  }

  const quench = (e) => { if (e.gout) { e.gout.release(); e.gout = null; } };

  function thinkBellows(e, dt) {
    const s = e.spec, d = flat(e.pos, target), a = e.act;
    e.cool -= dt;
    if (a.name === 'gout') {
      e.want.set(0, 0, 0); faceTarget(e, dt, a.k > 0.28 ? 0.32 : 0.8);
      const on = a.k > 0.29 && a.k < 0.9;
      if (a.k < 0.32) e.primed = Math.max(e.primed, clamp(a.k / 0.24) ** 2);
      e.point('handR', 0, -0.42, 0, _a); e.dir('handR', 0, -1, 0, _b);
      if (on && !e.gout) { e.gout = S.vfx.emitter?.('gout', { pos: _a, dir: _b, level: 1 }) || null; S.audio.play?.('bellows_gout', { pos: _a, follow: e.pos }); }
      if (e.gout) { e.gout.pos.copy(_a); e.gout.dir.copy(_b); e.gout.on = on; if (!on) { e.gout.release(); e.gout = null; } }
      return;
    }
    quench(e);
    if (a.name === 'slam') {
      e.want.set(0, 0, 0);
      if (a.k < 0.42) faceTarget(e, dt);
      if (a.k > 0.52 && !a.fired) {
        a.fired = 1; e.point('handL', 0, -0.3, 0, _a); _a.y = ground(_a.x, _a.z) + 0.02;
        kick(e, 8, -8); S.vfx.explosion?.(_a, { radius: 2, kind: 'debris' }); S.audio.play?.('saint_slam', { pos: _a, gain: 0.7, rate: 1.25 });
        S.render.addShake?.(0.28 / (1 + d * 0.12), 0.4); hitPlayer(e, 3, 1.1, 30);
      }
      return;
    }
    const left = go(e, target, d > 14 ? s.speed : s.stroll * 1.25);
    if (d < 6.2 && e.sees) e.want.multiplyScalar(0.35);
    if (left > 9 && !e.sees) face(e, e.vel.x, e.vel.z, dt); else faceTarget(e, dt);
    if (e.cool > 0 || Math.abs(e.lookYaw) > 0.7) return;
    if (d < 2.7 && claim(e, 'heavy')) { e.begin('slam', 1.8); e.cool = 3.2 / e.aggression; e.freeAt = ctx.time.t + 1.8; }
    else if (d < 6.8 && e.sees && claim(e, 'heavy')) { e.begin('gout', 3.4); e.cool = 6 / e.aggression; e.freeAt = ctx.time.t + 3.4; }
  }

  // ---- Lantern -----------------------------------------------------------------------------------------------------

  const worth = { bellows: 5, potter: 3, shard: 1, saint: 7, lantern: -1 };
  // Pick a clear shoulder at ward selection. Prefer short paths that do not
  // cross behind the ward as seen by the player. Keep the chosen side
  // between scans so a small orbit change cannot make it reverse course.
  function shoulderCost(e, f, bx, bz, side) {
    const w = (f.radius + 2.2) * side, n = nav();
    const x = f.pos.x + bx * 1.4 - bz * w, z = f.pos.z + bz * 1.4 + bx * w;
    const gap = (e.pos.z - f.pos.z) * bx - (e.pos.x - f.pos.x) * bz;
    let cost = Math.hypot(e.pos.x - x, e.pos.z - z);
    if (side * gap < -0.3) cost += 2.4;
    if (n?.clearance && n.clearance(x, z) < e.radius) cost += 9;
    if (n?.clearLine && !n.clearLine(e.pos.x, e.pos.z, x, z, e.radius)) cost += 2;
    // A high barrier can hide the entire route even when both endpoints
    // are open for movement. Check at flight height, above normal cover.
    if (live(S.physics) && S.physics.visible) {
      const y = f.pos.y + Math.max(2.5, f.height + 0.62);
      if (!S.physics.visible(_a.set(target.x, chestY(), target.z), x, y, z)) cost += 4;
    }
    return cost;
  }

  function thinkLantern(e, dt) {
    const s = e.spec, d = flat(e.pos, target);
    e.cool -= dt;
    if ((e.pickT = (e.pickT || 0) - dt) <= 0) {
      e.pickT = 1.1;
      for (const w of e.wards) if (w.guard === e) w.guard = null;
      e.wards = list.filter((o) => !o.dead && o !== e && worth[o.type] > 0 && (!o.guard || o.guard === e || o.guard.dead) && flat(o.pos, e.pos) < 10)
        .sort((x, y) => worth[y.type] - worth[x.type] || flat(x.pos, e.pos) - flat(y.pos, e.pos)).slice(0, 2);
      if (e.staggered) e.wards.length = 0;
      for (const w of e.wards) if (w.guard !== e) { w.guard = e; S.audio.play?.('lantern_veil', { pos: w.pos }); }
      const prev = e.friend;
      e.friend = e.wards[0] || list.find((o) => !o.dead && worth[o.type] > 1) || null;
      if (e.friend) {
        const f = e.friend, l = flat(f.pos, target) || 1, bx = (f.pos.x - target.x) / l, bz = (f.pos.z - target.z) / l;
        const bias = f === prev ? e.orbit * 2 : e.seed - 0.5;
        e.orbit = shoulderCost(e, f, bx, bz, 1) < shoulderCost(e, f, bx, bz, -1) + bias ? 1 : -1;
      }
    }
    e.veil = e.wards.length ? 1 : 0;
    if (e.friend && !e.friend.dead) {
      // Behind its friend's shoulder and above it, so the two outlines stay apart from the player's side.
      const f = e.friend, l = flat(f.pos, target) || 1, bx = (f.pos.x - target.x) / l, bz = (f.pos.z - target.z) / l;
      const gap = (e.pos.z - f.pos.z) * bx - (e.pos.x - f.pos.x) * bz;
      const overlap = clamp(1 - Math.abs(gap) / (f.radius + 1.1));
      const behind = (e.pos.x - f.pos.x) * bx + (e.pos.z - f.pos.z) * bz;
      const w = e.orbit * (f.radius + 2.2 + 0.7 * overlap);
      // A blocked route can still take it across the silhouette. Rise above
      // the shoulder during the crossing, then sink back into shielding range.
      e.perch = Math.max(0, f.height - 1.9) * 0.9 + 0.2 + (0.72 + 0.55 * clamp(behind / 5)) * overlap;
      go(e, _c.set(f.pos.x + bx * 1.4 - bz * w, f.pos.y, f.pos.z + bz * 1.4 + bx * w), s.speed);
      // Round an obstructed corner wider, instead of hugging the shoulder
      // line while waiting for the path to turn. Retain normal flight speed.
      if (behind > 2 && Math.abs(gap) < f.radius + 2.2 && e.want.lengthSq() > 0.1) {
        const dir = e.orbit, n = nav(), x = e.pos.x - bz * 1.35 * dir, z = e.pos.z + bx * 1.35 * dir;
        if (!n?.clearLine || n.clearLine(e.pos.x, e.pos.z, x, z, e.radius)) {
          const v = e.want.length(), k = v * (0.54 + 0.43 * overlap) * dir;
          e.want.x -= bz * k; e.want.z += bx * k; e.want.setLength(v);
        }
      }
    } else { e.perch = 0; strafe(e, d, dt, 1.3); }
    faceTarget(e, dt);
    // Alone, it spits a slow ember: easy to dodge, enough to stop it being ignored.
    if (!e.wards.length && e.sees && e.cool <= 0 && d < 22 && claim(e, 'rifle')) { e.cool = 3.6; e.charge = 0.7; }
    if (e.charge > 0) {
      e.primed = Math.max(e.primed, 1 - e.charge / 0.7);
      if ((e.charge -= dt) <= 0) { e.point('emitter', 0, -0.02, 0.36, _a); slag.lob(_a, _b.copy(target), clamp(d / 11, 0.6, 1.8), { r: 0.13, dmg: 11 * e.damageScale, pool: 0, blast: 1.1 }); release(e); }
    }
  }

  // ---- Crucible Saint ----------------------------------------------------------------------------------------------

  const NEAR = 7.4;
  /** Metres from her: where it stands to throw, how near it comes to pour and stamp, and from where it does either. */
  const HOLD = 11.5, CLOSE = 7.8, REACH = 9.8;
  /** Further out than FAR it throws once at the gate and once more, STRETCH metres on; then it comes. */
  const FAR = 14, STRETCH = 14;
  /** From further off than this a stamp would fall short of her. */
  const STAMP = 8.2;
  /** Metres a second at full stride, which it keeps up until it is near. */
  const STRIDE = 4.7;
  /** A lost core sends it scrambling back this far, this fast. */
  const SCRAMBLE = { far: 6, speed: 3.8, push: 7, time: 2.6 };
  /** Backs away from the player, or round to one side if there is no room behind. */
  function retreat(e, speed) {
    const n = nav(), away = Math.atan2(e.pos.x - target.x, e.pos.z - target.z);
    e.want.set(0, 0, 0);
    // Straight back if there is room, else ever further to one side; in a corner it takes the narrowest way it can stand in.
    for (const room of [ROOM, GIRTH, 0.9]) for (const turn of [0, 0.7 * e.side, -0.7 * e.side, 1.4 * e.side, -1.4 * e.side]) {
      const x = Math.sin(away + turn), z = Math.cos(away + turn);
      if (n?.clearance && Math.min(n.clearance(e.pos.x + x * 1.4, e.pos.z + z * 1.4), n.clearance(e.pos.x + x * 2.8, e.pos.z + z * 2.8)) < room) continue;
      e.want.set(x * speed, 0, z * speed);
      return;
    }
  }

  /** The nearest open ground that it can walk to and see her from. Spots close to `not` are left out. */
  function vantage(e, not) {
    const n = nav(), spots = [];
    if (!n?.nearest || !live(S.physics)) return null;
    for (const r of [10.5, 13, 16, 19.5]) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, x = target.x + Math.sin(a) * r, z = target.z + Math.cos(a) * r, q = n.nearest(x, z, GIRTH);
      if (q && Math.hypot(q.x - x, q.z - z) < 1.5 && !(not && flat(q, not) < 5)) spots.push({ q, cost: flat(q, e.pos) + r * 0.5 });
    }
    spots.sort((a, b) => a.cost - b.cost);
    let tries = 3;
    for (const { q } of spots) {
      if (!S.physics.visible(_a.set(q.x, q.y + e.spec.eye, q.z), target.x, chestY(), target.z)) continue;
      if (flat(q, e.pos) < 1 || way(e, q).length) return q;
      if (!--tries) break;
    }
    return null;
  }

  /** No stride of an attack or a retreat, which follow no route, may carry it into a wall or to the brink. */
  function footed(e) {
    const n = nav(), v = Math.hypot(e.want.x, e.want.z);
    if (!n?.clearance || v < 0.05) return;
    const ahead = n.clearance(e.pos.x + (e.want.x / v) * 0.8, e.pos.z + (e.want.z / v) * 0.8);
    if (ahead < 1.1 && ahead <= n.clearance(e.pos.x, e.pos.z)) { e.want.set(0, 0, 0); e.vel.multiplyScalar(0.8); }
  }

  /** A great blow spins it half round on its legs, and the flank it shows her is one whose core is still sealed. */
  function spin(e, dt) {
    if (e.pourFx) { e.pourFx.release(); e.pourFx = null; }
    const shut = (k) => e.plates.some((p) => p.part === k && !p.state), left = shut('core1'), right = shut('core2');
    if (!left && !right) return;
    const to = Math.atan2(target.x - e.pos.x, target.z - e.pos.z), side = left && right ? (wrap(to - e.yaw) < 0 ? -1 : 1) : left ? 1 : -1;
    // The side cores sit a third of a turn from the front.
    face(e, Math.sin(to - side * 2), Math.cos(to - side * 2), dt, 2);
    e.cool = Math.max(e.cool, 2.6);
  }

  /** Now and then: can it come to her at all? If not, or if she stays out of sight, it picks a place to throw from. */
  function survey(e, dt) {
    if ((e.scanT -= dt) > 0) return;
    e.scanT = 1.6;
    const p = nav()?.path ? way(e, target) : null;
    e.barred = !!p && (p.length ? flat(p[p.length - 1], target) > HOLD : flat(e.pos, target) > 3);
    if (!e.barred && e.blind < 4) e.spot = null;
    else if (!e.spot || !S.physics.visible?.(_a.set(e.spot.x, e.spot.y + e.spec.eye, e.spot.z), target.x, chestY(), target.z)) e.spot = vantage(e);
  }

  function thinkSaint(e, dt) {
    const s = e.spec, d = flat(e.pos, target), a = e.act, rage = 1 + (e.cores || 0) * 0.1;
    e.cool -= dt * rage;
    if (a.name === 'pour') {
      e.want.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(a.k > 0.3 && a.k < 0.8 ? 0.7 : 0);
      faceTarget(e, dt, a.k > 0.3 ? 0.4 : 0.7);
      if (a.k < 0.8) e.primed = Math.max(e.primed, clamp(a.k / 0.22));
      if (a.k > 0.31 && a.k < 0.82) {
        e.point('crucible', ...LIP, _a);
        _b.set(Math.sin(e.yaw), 0, Math.cos(e.yaw));
        e.pourFx ||= S.vfx.emitter?.('pour', { pos: _a, dir: _b, level: 1, radius: 0.19 }) || null;
        if (e.pourFx) { e.pourFx.pos.copy(_a); e.pourFx.dir.copy(_b); }
        if (!a.fired) { a.fired = 1; e.ran = 0; S.audio.play?.('saint_pour', { pos: _a }); }
        // The slag runs on over the stone from where the stream comes down: each pool lies further out than the last, and
        // far enough from it that the two are drawn as two.
        const fall = e.pourFx?.pour;
        if (fall?.owner === e.pourFx && fall.landed && (e.ran += dt * 3.6) >= (a.fired - 1) * 2.4) {
          const run = (a.fired++ - 1) * 2.4;
          if (!run) { e.spill.copy(fall.land); e.runs.copy(_b); }
          _b.copy(e.spill).addScaledVector(e.runs, run); _b.y = ground(_b.x, _b.z) + 0.02;
          slag.pool(_b, 1.1, 6, 15 * e.damageScale);
        }
      } else if (e.pourFx) { e.pourFx.release(); e.pourFx = null; }
      return;
    }
    if (e.pourFx) { e.pourFx.release(); e.pourFx = null; }
    if (a.name === 'stamp') {
      // It strides in under the raised pair, and only as far as the blow needs; then it draws back behind its own dust.
      const stride = a.k < 0.44 ? clamp((d - 6.2) / ((0.5 - a.k) * a.dur), 0, 2.8) : a.k > 0.7 ? clamp(d - NEAR - 0.3, -2, 0) : 0;
      e.want.set(Math.sin(e.yaw) * stride, 0, Math.cos(e.yaw) * stride);
      e.vel.x = damp(e.vel.x, e.want.x, 5, dt); e.vel.z = damp(e.vel.z, e.want.z, 5, dt);
      if (a.k < 0.4) faceTarget(e, dt);
      if (a.k > 0.58 && !a.fired) {
        a.fired = 1;
        _a.set(e.pos.x + Math.sin(e.yaw) * 2.6, 0, e.pos.z + Math.cos(e.yaw) * 2.6); _a.y = ground(_a.x, _a.z);
        kick(e, 8, -9);
        if (S.vfx.stamp) S.vfx.stamp(_a, { radius: 3.5, strength: 1 });
        else { S.vfx.explosion?.(_a, { radius: 4.6, kind: 'debris' }); S.vfx.spawn?.({ kind: 'gantry', pos: _a, dir: _b.set(0, 0, 1), from: { y: _a.y + 0.4 } }); }
        S.audio.play?.('saint_slam', { pos: _a }); S.render.addShake?.(0.7 / (1 + d * 0.06), 0.8);
        const r = flat(_a, target);
        if (r < 4.4 && Math.abs(target.y - _a.y) < 1) S.player.damage?.(38 * e.damageScale * (1 - r * 0.12), e.pos.clone());
      }
      return;
    }
    if (a.name === 'lob') {
      e.want.set(0, 0, 0); if (a.k < 0.45) faceTarget(e, dt);
      if (a.k < 0.5) e.primed = Math.max(e.primed, clamp(a.k / 0.2));
      const n = 3, next = 0.49 + a.fired * 0.035;
      if (a.fired < n && a.k > next) {
        const i = a.fired++;
        e.point('crucible', 0, LIP[1] + 0.3, 0.4, _a);
        _b.copy(target).addScaledVector(targetVel, 0.7); // From far off it throws beside her first, and nearer to her as it comes on.
        const wide = (i ? 0.6 : 0) + clamp((d - FAR) / 5), off = rng() * 6.283; _b.x += Math.sin(off) * wide * (2.6 + rng()); _b.z += Math.cos(off) * wide * (2.6 + rng()); _b.y = ground(_b.x, _b.z);
        slag.lob(_a, _b, 1.25 + i * 0.12, { r: 0.24, dmg: 17 * e.damageScale, pool: 1.25, blast: 1.7 });
        S.vfx.muzzle?.({ pos: _a, dir: _c.set(0, 1, 0), weapon: 'hullgate', scale: 1.2 });
      }
      return;
    }
    // ---- between attacks it comes on ----
    survey(e, dt);
    if (e.cores > e.backed) { e.backed = e.cores; e.away = SCRAMBLE.time; e.fled = 0; e.plan = null; }
    const near = s.speed * (1 + rage * 0.2), run = clamp((Math.max(d, ahead(e)) - 11) / 7), pace = near + (STRIDE - near) * run, stop = e.plan === 'close' || d < REACH || e.blind > 1 ? CLOSE : HOLD;
    const fleeing = (e.away -= dt) > 0;
    e.rush = fleeing ? SCRAMBLE.push : 1.5 * run;
    // The first time it looms over her it lets her take it in.
    if (!e.arrived && d < FAR) { e.arrived = true; e.cool = Math.max(e.cool, 3.6); }
    if (fleeing) { retreat(e, SCRAMBLE.speed); if ((e.fled += Math.hypot(e.vel.x, e.vel.z) * dt) > SCRAMBLE.far) e.away = 0; }
    else if (e.spot) go(e, e.spot, pace);
    else {
      e.going = d > stop + (e.going ? 0 : 1.2);
      if (e.going) go(e, target, pace); else if (d < 5) retreat(e, s.speed); else e.want.set(0, 0, 0);
    }
    e.walked += Math.hypot(e.vel.x, e.vel.z) * dt;
    // Near her five tonnes turn slower than she can run round them, and hardly at all while it gathers itself after an
    // attack: that is how she gets at the cores in its sides. Each core it loses leaves it slower still.
    faceTarget(e, dt, d > FAR ? 1 : e.cool > 0.8 ? 0.15 : 0.42 - 0.1 * (e.cores || 0));
    if (e.cool > 0 || e.away > 0) return;
    // What it cannot turn to in time it throws at over its shoulder.
    const round = Math.abs(e.lookYaw) > 0.6;
    if (round && (d > FAR || d < 5 || e.cool > -1.8 || Math.abs(e.lookYaw) > 1.9)) return;
    // Close to her it pours and stamps, whichever it has gone longest without, and seldom throws.
    const idle = (k) => ctx.time.t - (e.used[k] ?? -60) + rng() * 4, there = e.spot && flat(e.pos, e.spot) < 1;
    let name = 'lob';
    if (round) e.surge = 0;
    else if (d < REACH && e.sees) {
      name = d < 3.5 || (d < STAMP && idle('stamp') > idle('pour')) ? 'stamp' : 'pour';
      if (d > 5.5 && idle('lob') * 0.35 > idle(name)) name = 'lob';
      e.surge = e.thrown = 0;
    } else {
      // On its way in for a close attack. If she keeps running from it, it throws after all.
      if (e.plan === 'close' && !there && (e.surge += d > FAR ? dt * 0.5 : dt) < 7) return;
      if (!there && e.surge < 7 && e.thrown > 1) { e.plan = 'close'; return; }
      if (!there && d > FAR && e.thrown === 1 && e.walked < STRETCH) return;
      if (there && e.thrown > 1) { e.thrown = 0; e.spot = vantage(e, e.spot); return; }
      // Without a line to her it throws only to drive her out, and only once it has looked for a better place.
      if (!e.sees && !there && e.blind < 6) return;
      // Having just thrown from further out, it comes in to her first.
      if (d <= FAR && !there && idle('lob') < 9) { e.plan = 'close'; return; }
      e.thrown++; e.walked = 0; e.surge = 0;
      if (d <= FAR) e.plan = 'close';
    }
    const haste = Math.max(0.85, 1 / Math.sqrt(rage));
    e.used[name] = ctx.time.t;
    e.begin(name, { stamp: 2.4 * haste, pour: 4.6, lob: 2.6 * haste }[name]);
    e.cool = e.act.dur + 2.9;
    S.audio.play?.('saint_voice', { pos: e.look, gain: 0.8 });
  }

  const think = { potter: thinkPotter, shard: thinkShard, bellows: thinkBellows, lantern: thinkLantern, saint: thinkSaint };

  return {
    berth,
    begin, enter, release, claim, resolve,
    /** Shove an enemy along the ground; `force` is the speed in m/s given to a Potter, which slides about a fifth of that in metres. */
    push(e, dir, force) {
      if (!e || e.dead || e.type === 'saint' || !(force > 0)) return;
      const l = Math.hypot(dir.x, dir.z);
      if (l < 1e-4) return;
      const v = Math.min(8, force * clamp(Math.sqrt(120 / e.spec.mass), 0.45, 1.3)) / l;
      e.shove.set(dir.x * v, 0, dir.z * v);
    },
    lure(e, fort) { if (e && !e.dead && e.type !== 'saint') e.lured = { fort, t: 5 }; },
    /** One enemy, one frame: senses, decision, movement. */
    step(e, dt) {
      e.routeT -= dt;
      if (e.type === 'bellows') scorch(e, dt);
      if (e.mood === 'enter') arrive(e, dt);
      else if (e.busy('reel')) {
        // Rocked by a heavy blow, it gives ground.
        const v = 1.3 * (1 - e.act.k), c = Math.cos(e.yaw), s = Math.sin(e.yaw);
        e.want.set((e.push.x * c + e.push.z * s) * v, 0, (e.push.z * c - e.push.x * s) * v);
      } else if (e.busy('stagger')) {
        e.want.set(0, 0, 0); quench(e);
        if (e.type === 'saint') spin(e, dt);
        // The stagger took its token away, so it has to ask again before it fires or spits.
        if (e.mood === 'fire') { e.mood = e.back; e.burst = 0; e.cool = 1; e.wait = 1; }
        e.charge = 0;
      } else {
        look(e, dt);
        const f = e.lured;
        if (f && ((f.t -= dt) <= 0 || !f.fort?.alive)) e.lured = null;
        if (e.lured && !e.busy()) {
          // The bell draws them to it; the fort system handles the damage they do there.
          const at = f.fort.pos, r = (f.fort.radius || 1) + e.radius + 0.4;
          const left = go(e, at, e.spec.speed * 0.8);
          if (left < r) { e.want.set(0, 0, 0); if (e.type === 'shard') e.begin('slash', 1, -e.act.side || 1); else if (e.type === 'bellows') e.begin('slam', 1.8); }
          face(e, at.x - e.pos.x, at.z - e.pos.z, dt); e.look.set(at.x, at.y + 0.8, at.z); e.aimW = 0; e.crouchW = 0;
        } else think[e.type](e, dt);
      }
      if (e.freeAt && ctx.time.t > e.freeAt) { e.freeAt = 0; release(e); }
      if (e.act.name !== 'leap') separate(e);
      if (e.type === 'saint' && (e.busy() || e.away > 0)) footed(e);
      move(e, dt);
      if (e.mood !== 'enter') e.rise = 0;
      if (e.pounce) e.rise = e.pounce;
    },
  };
}
