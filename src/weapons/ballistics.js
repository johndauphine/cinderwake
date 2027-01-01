/**
 * Everything between the trigger and the target: aim correction, traces, damage, projectiles, blasts and hit-stop.
 *
 * Aim: the camera ray decides what the player means to hit; the round then flies from the muzzle to that point. If a
 * wall stands between the shooter's body and the muzzle, or between the muzzle and the target, the wall takes the round.
 */
import * as THREE from 'three';
import { HARPOON, TAIL } from './models/deepline.js';
import { BANK, partScale, falloff } from './specs.js';

// WORLD is physics.MASK.WORLD_SHOT: solid to bullets, so railings and invisible bounds are left out.
export const WORLD = 16;
const ENEMY = 2, PLAYER = 4;
const MAX_PIN = 7;
const LIGHT = new Set(['shard', 'potter', 'lantern']);

export function createBallistics(ctx, arsenal) {
  const S = ctx.systems, rng = ctx.rng.fork(63);
  const camPos = new THREE.Vector3(), fwd = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3();
  const right = new THREE.Vector3(), up = new THREE.Vector3(), chest = new THREE.Vector3(), quat = new THREE.Quaternion();
  const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);
  const slot = () => ({ point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0, surface: '', object: null, part: null, mask: 0 });
  const hitA = slot(), hitB = slot(), hitC = slot();

  /* ---------------------------------------------------------------- rays */

  /** Used only while the physics system is missing: a flat floor, the world's boxes, and an upright capsule per enemy. */
  function plainRay(o, d, max, mask, out) {
    let t = max, found = false;
    const take = (dist, n, surface, object, m) => { t = dist; found = true; out.normal.copy(n); out.surface = surface; out.object = object; out.mask = m; out.part = null; };
    if (mask & WORLD) {
      if (d.y < -1e-5 && o.y > 0 && -o.y / d.y < t) take(-o.y / d.y, Y, 'stone', null, WORLD);
      for (const c of S.world?.colliders || []) {
        if (c.bullets === false) continue;
        const cs = Math.cos(c.yaw || 0), sn = Math.sin(c.yaw || 0), x = o.x - c.center.x, z = o.z - c.center.z;
        const p = [x * cs - z * sn, o.y - c.center.y, x * sn + z * cs], q = [d.x * cs - d.z * sn, d.y, d.x * sn + d.z * cs], h = [c.half.x, c.half.y, c.half.z];
        let a = -Infinity, b = t, axis = 0;
        for (let i = 0; i < 3; i++) {
          const inv = 1 / (q[i] || 1e-9), n = (-Math.sign(inv) * h[i] - p[i]) * inv, f = (Math.sign(inv) * h[i] - p[i]) * inv;
          if (n > a) { a = n; axis = i; }
          b = Math.min(b, f);
        }
        if (a < 0 || a > b) continue;
        const s = -Math.sign(q[axis]);
        take(a, axis === 1 ? w.set(0, s, 0) : axis === 0 ? w.set(cs * s, 0, -sn * s) : w.set(sn * s, 0, cs * s), c.surface || 'stone', c, WORLD);
      }
    }
    if (mask & ENEMY) for (const e of S.enemies?.list || []) {
      const p = e.pos || e.position;
      if (!p || e.hp <= 0) continue;
      const r = 0.45, x = o.x - p.x, z = o.z - p.z, a = d.x * d.x + d.z * d.z, b = x * d.x + z * d.z, q = b * b - a * (x * x + z * z - r * r);
      if (q < 0 || a < 1e-6) continue;
      const dist = (-b - Math.sqrt(q)) / a, y = o.y + d.y * dist - p.y;
      if (dist > 0 && dist < t && y > 0 && y < 2) take(dist, w.set((x + d.x * dist) / r, 0, (z + d.z * dist) / r), 'ceramic', e, ENEMY);
    }
    if (!found) return null;
    out.dist = t;
    out.point.copy(o).addScaledVector(d, t);
    return out;
  }

  function cast(o, d, max, mask, out) {
    const p = S.physics;
    return p && !p.stub && p.raycast ? p.raycast(o, d, max, mask, S.player, out) : plainRay(o, d, max, mask, out);
  }

  /* ---------------------------------------------------------------- hit-stop */

  const stop = { on: false, left: 0, rest: 0, before: 1, mine: 0 };
  function hitStop(scale, dur) {
    const time = ctx.time;
    if (stop.on) { stop.left = Math.max(stop.left, dur); return; }
    // Leave someone else's slow motion alone, and keep a gap so automatic fire never turns to treacle.
    if (time.scale < 0.6 || stop.rest > 0) return;
    stop.before = time.scale; stop.mine = time.scale = scale; stop.left = dur; stop.on = true;
  }
  function releaseStop() {
    if (!stop.on) return;
    // If another system has changed the scale since, the newer value wins.
    if (ctx.time.scale === stop.mine) ctx.time.scale = stop.before;
    stop.on = false; stop.rest = 0.12;
  }

  /* ---------------------------------------------------------------- damage */

  /** Pellets landing on one enemy from one bore are added up and delivered as a single hit. */
  const tally = [];
  function score(e, part, dmg, point, normal, dir) {
    let t = tally.find((q) => q.enemy === e);
    if (!t) { t = { enemy: e, dmg: 0, best: -1, part: null, point: new THREE.Vector3(), normal: new THREE.Vector3(), dir: new THREE.Vector3() }; tally.push(t); }
    t.dmg += dmg;
    if (dmg > t.best) { t.best = dmg; t.part = part; t.point.copy(point); t.normal.copy(normal); t.dir.copy(dir); }
  }

  /** The Kilnborn know their own armour and weak points; the table in specs.js only serves targets that do not. */
  const partGain = (part) => (S.enemies?.harm ? 1 : partScale(part));

  let announced = false;
  ctx.events.on('hit', () => { announced = true; });

  function deliver(e, dmg, part, point, normal, dir, weapon, spec, source = 'player', banked = 0) {
    const before = e.hp, hit = { point: point.clone(), normal: normal.clone(), dir: dir.clone(), damage: dmg, part, weapon, source, banked, impulse: spec?.push || 0 };
    announced = false;
    S.enemies?.damage?.(e, hit);
    // The enemy system may report the hit itself; say it only once.
    if (!announced) ctx.events.emit('hit', { enemy: e, ...hit, surface: 'ceramic' });
    const killed = before > 0 && (e.hp <= 0 || e.dead === true);
    if (source === 'player') {
      if (killed) hitStop(0.06, dmg > 120 ? 0.075 : 0.05);
      else if (spec && dmg >= spec.heavy) hitStop(0.12, 0.035);
    }
    return killed;
  }

  function flushTally(weapon, spec, banked) {
    for (const t of tally) deliver(t.enemy, t.dmg, t.part, t.point, t.normal, t.dir, weapon, spec, 'player', banked);
    tally.length = 0;
  }

  /* ---------------------------------------------------------------- aiming */

  const aim = { point: new THREE.Vector3(), from: new THREE.Vector3(), dir: new THREE.Vector3(), blocked: false, target: null };

  /** Fills `aim` for a muzzle position: where the reticle points, and what the round can actually reach. */
  function solve(muzzle, range) {
    ctx.camera.updateWorldMatrix(true, false);
    camPos.setFromMatrixPosition(ctx.camera.matrixWorld);
    fwd.setFromMatrixColumn(ctx.camera.matrixWorld, 2).negate().normalize();
    // Start level with the muzzle, so scenery between the camera and the player is never "the target".
    const skip = Math.max(0, v.copy(muzzle).sub(camPos).dot(fwd));
    v.copy(camPos).addScaledVector(fwd, skip);
    const h = cast(v, fwd, range, WORLD | ENEMY, hitA);
    aim.target = h && h.mask === ENEMY ? h.object : null;
    if (h) aim.point.copy(h.point); else aim.point.copy(v).addScaledVector(fwd, range);
    aim.from.copy(muzzle);
    aim.dir.copy(aim.point).sub(muzzle).normalize();
    // A target nearly touching the muzzle would bend the shot sideways; fire straight instead.
    if (aim.dir.dot(fwd) < 0.75) aim.dir.copy(fwd);
    aim.blocked = false;
    const p = S.player?.pos;
    if (p) {
      // A barrel pushed through a wall must not shoot from the far side of it.
      chest.set(p.x, Math.max(p.y + 0.6, muzzle.y), p.z);
      v.copy(muzzle).sub(chest);
      const len = v.length();
      if (len > 0.05 && len < 3) {
        const wall = cast(chest, v.divideScalar(len), len, WORLD, hitB);
        if (wall) { aim.blocked = true; aim.from.copy(wall.point).addScaledVector(v, -0.05); aim.dir.copy(v); }
      }
    }
    return aim;
  }

  /* What takes the round before it gets where the reticle points. */
  const block = { point: new THREE.Vector3(), dist: 0 }, short = slot();
  let blockedUntil = -9;
  /** For the last solve(): `block`, or null if the way is clear. Kept a moment after it clears, so an edge does not make it flicker. */
  function obstacle() {
    const now = ctx.time.t, reach = aim.point.distanceTo(aim.from);
    if (aim.blocked) { block.point.copy(aim.from); block.dist = 0; blockedUntil = now + 0.1; return block; }
    const h = reach > 0.3 ? cast(aim.from, aim.dir, reach, WORLD, short) : null;
    // A step or a pebble beside the target is not worth a warning.
    if (h && reach - h.dist > 0.5 + reach * 0.04) { block.point.copy(h.point); block.dist = h.dist; blockedUntil = now + 0.1; }
    return now < blockedUntil ? block : null;
  }

  function scatter(dir, cone, out) {
    if (cone <= 0) return out.copy(dir);
    right.crossVectors(dir, Math.abs(dir.y) > 0.95 ? Z : Y).normalize();
    up.crossVectors(right, dir);
    // Square root keeps pellets even across the disc; the power pulls them a little towards the middle.
    const a = rng() * Math.PI * 2, r = Math.tan(cone) * rng() ** 0.62;
    return out.copy(dir).addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
  }

  /* ---------------------------------------------------------------- hitscan */

  const pellet = new THREE.Vector3(), end = new THREE.Vector3();

  function worldImpact(h, weapon, k, loud) {
    S.vfx?.impact?.(h.point, h.normal, h.surface, k, weapon);
    S.vfx?.decal?.(h.point, h.normal, h.surface, weapon === 'deepline' ? 0.34 : 0.12 + rng() * 0.07);
    if (loud) S.audio?.play?.(`impact_${h.surface === 'core' ? 'metal' : h.surface}`, { pos: h.point, gain: weapon === 'hullgate' ? 0.6 : 1 });
    if (weapon !== 'tidebreaker') return;
    // Rivets that strike at a shallow angle skip away.
    const graze = -pellet.dot(h.normal);
    if (graze < 0.32 && h.surface !== 'water') {
      v.copy(pellet).addScaledVector(h.normal, 2 * graze).normalize();
      w.copy(h.point).addScaledVector(v, 4 + rng() * 5);
      S.vfx?.tracer?.(h.point, w, { weapon, width: 0.01, speed: 120 });
    }
  }

  const bankGain = (banked) => 1 + BANK.gain * banked;

  /** One bore's worth of rounds, fired with this much banked heat (0..1). */
  function shoot(name, spec, cone, banked) {
    for (let i = 0; i < spec.pellets; i++) {
      scatter(aim.dir, cone, pellet);
      const h = cast(aim.from, pellet, spec.range, WORLD | ENEMY, hitB);
      if (h) end.copy(h.point); else end.copy(aim.from).addScaledVector(pellet, spec.range);
      if (spec.pellets === 1 || i % 2 === 0) S.vfx?.tracer?.(aim.from, end, { weapon: name });
      if (!h) continue;
      if (h.mask === ENEMY && h.object) {
        score(h.object, h.part, spec.damage * bankGain(banked) * partGain(h.part) * falloff(spec.falloff, h.dist), h.point, h.normal, pellet);
        if (i < 5) S.vfx?.impact?.(h.point, h.normal, h.surface || 'ceramic', spec.pellets > 1 ? 0.8 : 1, name);
      } else worldImpact(h, name, spec.pellets > 1 ? 0.75 : 1, i === 0);
    }
    flushTally(name, spec, banked);
  }

  /* ---------------------------------------------------------------- harpoons */

  const bolts = Array.from({ length: 6 }, () => ({ live: false, stuck: 0, pos: new THREE.Vector3(), dir: new THREE.Vector3(), left: 0, flown: 0, pierced: 0, mult: 1, spec: null, banked: 0, struck: [], pin: null, mesh: null, entry: new THREE.Vector3(), depth: 0, sag: 0 }));

  function boltMesh(b) {
    if (!b.mesh) {
      b.mesh = arsenal.build('harpoon', { own: false });
      b.mesh.visible = false;
      ctx.scene.add(b.mesh);
    }
    return b.mesh;
  }

  function launch(name, spec, cone, banked) {
    // Reuse a spare one first, then whichever has been stuck in a wall longest.
    const b = bolts.find((q) => !q.live && q.stuck <= 0) || bolts.filter((q) => !q.live).sort((p, q) => p.stuck - q.stuck)[0];
    if (!b) return;
    scatter(aim.dir, cone, b.dir);
    b.pos.copy(aim.from);
    b.live = true; b.stuck = 0; b.left = spec.range; b.flown = 0; b.pierced = 0; b.mult = 1; b.spec = spec; b.banked = banked; b.struck.length = 0; b.pin = null;
    boltMesh(b).visible = true;
    b.mesh.userData.parts.line.scale.setScalar(0.0001);
    b.mesh.quaternion.setFromUnitVectors(Z, b.dir);
    const h = cast(b.pos, b.dir, spec.range, WORLD, hitC);
    S.vfx?.tracer?.(b.pos, h ? h.point : end.copy(b.pos).addScaledVector(b.dir, spec.range), { weapon: name, speed: spec.speed });
    // The first stretch happens now, so a point-blank shot lands in the frame it was fired.
    advance(b, spec.speed / 60);
  }

  function advance(b, dist) {
    let todo = Math.min(dist, b.left);
    b.left -= todo;
    for (let guard = 0; todo > 1e-4 && guard < 8; guard++) {
      const wall = cast(b.pos, b.dir, todo, WORLD, hitB), reach = wall ? wall.dist : todo;
      // Enemies are found one at a time; those already struck are stepped over.
      const foe = nextFoe(b, reach);
      if (foe) {
        const e = foe.object, step = foe.dist + 0.02;
        const dmg = b.spec.damage * bankGain(b.banked) * b.mult * partGain(foe.part) * falloff(b.spec.falloff, b.flown + foe.dist);
        S.vfx?.impact?.(foe.point, foe.normal, foe.surface || 'ceramic', 1.8, 'deepline');
        b.pos.copy(foe.point); b.flown += foe.dist; todo -= step;
        b.struck.push(e);
        const killed = deliver(e, dmg, foe.part, foe.point, foe.normal, b.dir, 'deepline', b.spec, 'player', b.banked);
        if (killed && !b.pin && LIGHT.has(e.type)) pinBehind(b, e, foe.point);
        b.mult *= 0.78;
        if (++b.pierced >= b.spec.pierce) { retire(b); return; }
        continue;
      }
      b.pos.addScaledVector(b.dir, reach); b.flown += reach;
      if (wall) { stick(b, wall); return; }
      break;
    }
    if (b.left <= 0) retire(b);
  }

  function nextFoe(b, reach) {
    let start = 0;
    for (let i = 0; i < 12 && start < reach; i++) {
      v.copy(b.pos).addScaledVector(b.dir, start);
      const h = cast(v, b.dir, reach - start, ENEMY, hitC);
      if (!h) return null;
      if (!b.struck.includes(h.object)) { h.dist += start; return h; }
      start += h.dist + 0.12;
    }
    return null;
  }

  /** A light machine killed near a wall is carried back and nailed to it. The enemy system does the carrying. */
  function pinBehind(b, e, from) {
    const wall = cast(v.copy(from), b.dir, MAX_PIN, WORLD, hitC);
    if (!wall || Math.abs(wall.normal.y) > 0.6) return;
    const pin = { enemy: e, point: wall.point.clone(), normal: wall.normal.clone(), dir: b.dir.clone(), from: from.clone(), time: wall.dist / b.spec.speed };
    b.pin = pin;
    S.enemies?.pin?.(e, pin);
    ctx.events.emit('pin', pin);
  }

  /** Poses a harpoon that has struck: pivoting where it went in, humming and then hanging still. */
  function rest(b) {
    const { line } = b.mesh.userData.parts, settled = 1 - b.wobble ** 3;
    right.crossVectors(b.dir, Y);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    v.copy(b.dir).applyAxisAngle(right.normalize(), b.sag * settled + Math.sin(b.stuck * 95) * 0.03 * b.wobble ** 2);
    b.mesh.quaternion.setFromUnitVectors(Z, v);
    b.mesh.position.copy(b.entry).addScaledVector(v, -b.depth);
    line.quaternion.copy(b.mesh.quaternion).invert().multiply(quat.setFromAxisAngle(right, Math.sin(b.stuck * 7) * 0.35 * b.wobble));
  }

  function stick(b, wall) {
    b.live = false; b.stuck = 14;
    // Leave the shaft standing out of the wall, further out when there is a body on it.
    b.depth = HARPOON - (b.pin ? 0.12 : 0.2);
    b.entry.copy(wall.point);
    // The shooter looks straight along the shaft and would see only its end, so its weight bends it down and a cut line hangs
    // from it. A body holds it straighter. In a floor it rears up instead, or its tail would go through the ground.
    b.sag = (b.pin ? 0.12 : wall.normal.y > 0.5 ? -0.45 : 0.55) * Math.hypot(b.dir.x, b.dir.z);
    // Posed at rest first, since the line is cut to reach the ground from where the tail ends up.
    b.wobble = 0;
    rest(b);
    const floor = cast(b.mesh.position, v.set(0, -1, 0), TAIL, WORLD, hitC);
    b.mesh.userData.parts.line.scale.set(1, floor ? Math.max(0.05, floor.dist / TAIL) : 1, 1);
    b.wobble = 1;
    rest(b);
    pellet.copy(b.dir);
    worldImpact(wall, 'deepline', 2, true);
    S.render?.addShake?.(0.05 / (1 + b.flown * 0.08), 0.18);
    if (wall.surface === 'water') retire(b);
  }
  function retire(b) { b.live = false; b.stuck = 0; if (b.mesh) b.mesh.visible = false; }

  /* ---------------------------------------------------------------- enemy fire */

  const shots = Array.from({ length: 48 }, () => ({ live: false, pos: new THREE.Vector3(), dir: new THREE.Vector3(), left: 0, speed: 0, damage: 0, owner: null }));

  /**
   * enemyShot({ from, dir, damage, owner, speed = 70, range = 80, spread = 0, weapon = 'potter', quiet }).
   * A glowing slug that can be seen coming and sidestepped. Aim and difficulty belong to the caller.
   */
  function enemyShot(o) {
    const s = shots.find((q) => !q.live) || shots[0];
    s.pos.copy(o.from);
    scatter(v.copy(o.dir).normalize(), o.spread || 0, s.dir);
    s.speed = o.speed || 70; s.left = o.range || 80; s.damage = o.damage ?? 8; s.owner = o.owner || null; s.live = true;
    const wall = cast(s.pos, s.dir, s.left, WORLD, hitC);
    S.vfx?.muzzle?.({ pos: s.pos, dir: s.dir, weapon: o.weapon || 'potter', scale: 1 });
    S.vfx?.tracer?.(s.pos, wall ? wall.point : end.copy(s.pos).addScaledVector(s.dir, s.left), { weapon: o.weapon || 'potter', speed: s.speed, width: 0.032 });
    if (!o.quiet) ctx.events.emit('shot', { weapon: o.weapon || 'potter', source: o.owner || 'enemy', pos: s.pos.clone(), dir: s.dir.clone() });
    return s;
  }

  /** Distance along a step at which it meets the player, or -1. Uses real hit volumes when the player registers them. */
  function meetsPlayer(pos, dir, reach) {
    const pl = S.player, ph = S.physics;
    if (!pl?.pos) return -1;
    if (ph && !ph.stub && ph.raycast) {
      const h = ph.raycast(pos, dir, reach, PLAYER, null, hitC);
      if (h) return h.dist;
      if (pl.hitVolumes) return -1;
    }
    const low = pl.crouched || pl.inCover ? 1.15 : 1.9, r = 0.36, x = pos.x - pl.pos.x, z = pos.z - pl.pos.z;
    const a = dir.x * dir.x + dir.z * dir.z, b = x * dir.x + z * dir.z, q = b * b - a * (x * x + z * z - r * r);
    if (q < 0 || a < 1e-6) return -1;
    const t = (-b - Math.sqrt(q)) / a, y = pos.y + dir.y * t - pl.pos.y;
    return t >= 0 && t <= reach && y > 0 && y < low ? t : -1;
  }

  function stepShots(dt) {
    for (const s of shots) {
      if (!s.live) continue;
      const step = Math.min(s.left, s.speed * dt), wall = cast(s.pos, s.dir, step, WORLD, hitB), reach = wall ? wall.dist : step;
      const t = meetsPlayer(s.pos, s.dir, reach);
      if (t >= 0) {
        s.live = false;
        v.copy(s.pos).addScaledVector(s.dir, t);
        S.player.damage?.(s.damage, s.owner?.pos || w.copy(s.pos).addScaledVector(s.dir, -6).clone());
        S.vfx?.impact?.(v, w.copy(s.dir).negate(), 'metal', 0.7, 'potter');
        S.audio?.play?.('impact_suit', { pos: v });
        continue;
      }
      if (wall) { s.live = false; worldImpact(wall, 'potter', 0.9, true); continue; }
      s.pos.addScaledVector(s.dir, step);
      if ((s.left -= step) <= 0) s.live = false;
    }
  }

  /* ---------------------------------------------------------------- blasts */

  const near = [];
  /** Explosion with cover: anything the blast cannot see takes a fraction. */
  function blast(point, { radius, damage, selfDamage = 0, weapon = 'flask', source = 'player' }) {
    const ph = S.physics, origin = point.clone(); origin.y += 0.2;
    const reach = (d) => { const k = Math.max(0, 1 - d / radius); return k * (2 - k); };
    if (ph && !ph.stub && ph.overlapSphere) {
      for (const n of ph.overlapSphere(origin, radius, ENEMY, near)) hurt(n.object, n.part, n.point, n.dist, n.exposed);
    } else for (const e of [...(S.enemies?.list || [])]) {
      const p = e.pos || e.position;
      if (p) { v.copy(p); v.y += 1; const d = v.distanceTo(origin); if (d < radius) hurt(e, null, v.clone(), d, true); }
    }
    function hurt(e, part, at, d, open) {
      const dir = at.clone().sub(origin).normalize(), dmg = damage * reach(d) * (open ? 1 : 0.15);
      if (dmg > 1) deliver(e, dmg, part, at, dir.clone().negate(), dir, weapon, { push: 420, heavy: 160 }, source);
    }
    const pl = S.player?.pos;
    if (pl) {
      v.copy(pl); v.y += 1;
      const d = v.distanceTo(origin);
      if (d < radius && selfDamage) S.player.damage?.(selfDamage * reach(d) * (!ph?.visible || ph.visible(origin, v.x, v.y, v.z) ? 1 : 0.1), point);
      S.render?.addShake?.(0.42 / (1 + d * d * 0.012), 0.55);
    }
    ph?.explode?.(point, radius, 620);
    S.vfx?.explosion?.(point, { radius });
    ctx.events.emit('explosion', { pos: origin, point: origin, radius, damage, source, weapon });
  }

  return {
    aim, solve, obstacle, shoot, launch, scatter, cast, enemyShot, blast, hitStop, deliver, releaseStop,
    /** Sphere sweep against the world for thrown things; falls back to a ray. */
    sweep(o, d, r, max, out) {
      const ph = S.physics;
      if (ph && !ph.stub && ph.sphereCast) return ph.sphereCast(o, d, r, max, out);
      const h = cast(o, d, max + r, WORLD, out);
      if (h) h.dist = Math.max(0, h.dist - r);
      return h;
    },
    /** Builds the harpoon meshes ahead of time so their shaders compile during loading. */
    warm() { bolts.forEach(boltMesh); },
    update(dt) {
      const raw = ctx.time.raw;
      stop.rest = Math.max(0, stop.rest - raw);
      if (stop.on && (stop.left -= raw) <= 0) releaseStop();
      for (const b of bolts) {
        if (b.live) {
          advance(b, b.spec.speed * dt);
          if (b.live) b.mesh.position.copy(b.pos).addScaledVector(b.dir, -HARPOON);
        } else if (b.stuck > 0) {
          // The shaft hums for a moment after it bites.
          if (b.wobble > 0) { b.wobble = Math.max(0, b.wobble - dt * 2.2); rest(b); }
          if ((b.stuck -= dt) <= 0) retire(b);
        }
      }
      stepShots(dt);
    },
    clear() { bolts.forEach(retire); shots.forEach((s) => { s.live = false; }); releaseStop(); },
  };
}
