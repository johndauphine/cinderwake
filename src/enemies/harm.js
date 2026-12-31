/** Taking damage: armour plates, weak points, flinches, staggers, executions, and what is left afterwards. */
import * as THREE from 'three';
import { kick } from './motion/common.js';
import { RAGDOLL, Drum } from './wrecks.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const LOOSE = 1, GONE = 2;          // plate states; 0 is attached
const LINGER = 5, FADE = 1.7;       // seconds a wreck lies there, then how long it takes to burn away
const GLAZE = /^(dish|jar|bowl|core[FLR]|greave[LR]|hoop\d|capL|padL|sleeveR)$/;

/** Damage multiplier with the shell on, and once the core is bare. */
const SHELL = { head: 1.5, vent: 2.4, belly: 0.5, back: 0.8, body: 1, tail: 0.6, crucible: 0.25 };
const BARE = 1.9;

export function createHarm(ctx, api, ground) {
  const S = ctx.systems, { events } = ctx, rng = ctx.rng.fork(41);
  const live = (s) => s && !s.stub;
  const size = { shard: 0.75, potter: 1, bellows: 1.6, lantern: 0.9, saint: 2.6 };

  /** The attached plate of this part nearest to where the round landed. */
  function plateAt(e, part, point) {
    let best = null, near = Infinity;
    for (const p of e.plates) {
      if (p.state || p.part !== part) continue;
      const c = e.spec.rig.bones[p.i].plate.box.center, v = e.pose.point(p.i, c.x, c.y, c.z);
      const d = (v[0] - point.x) ** 2 + (v[1] - point.y) ** 2 + (v[2] - point.z) ** 2;
      if (d < near) { near = d; best = p; }
    }
    return best;
  }

  /** Throw a plate clear, or burst it. Exposes whatever it was covering. */
  function shed(e, p, dir, power = 3) {
    if (p.state) return;
    const { box } = e.spec.rig.bones[p.i].plate, k = size[e.type];
    const at = e.pose.point(p.i, box.center.x, box.center.y, box.center.z);
    _a.set(at[0], at[1], at[2]);
    const biggest = Math.max(box.half.x, box.half.y, box.half.z);
    S.vfx.shatter?.({ pos: _a, dir, count: Math.round(7 + 9 * k), scale: 0.6 + biggest * 1.1, power, color: GLAZE.test(p.name) ? 'celadon' : 'white', heat: 0.8 });
    e.pose.damage[p.i] = 0.8;
    if (!live(S.physics) || !S.physics.addBody || rng() < 0.3) { p.state = GONE; return; }
    p.node ||= new THREE.Object3D();
    p.state = LOOSE;
    _q.fromArray(e.pose.wq, p.i * 4);
    p.node.position.fromArray(e.pose.wp, p.i * 3); p.node.quaternion.copy(_q);
    _b.fromArray(e.pose.wp, 0);
    _d.subVectors(_a, _b).setY(0).normalize();
    if (dir) _d.multiplyScalar(0.7).addScaledVector(dir, 0.6);
    p.offset ||= box.center.clone().negate();
    p.body = S.physics.addBody({
      shape: { type: 'box', half: box.half }, pos: _a, quat: _q, offset: p.offset, mesh: p.node, removeMesh: false,
      vel: { x: e.vel.x + _d.x * power * rng.range(0.5, 1), y: rng.range(1.2, 3) * Math.min(1, power / 3), z: e.vel.z + _d.z * power * rng.range(0.5, 1) },
      angVel: { x: rng.range(-7, 7), y: rng.range(-5, 5), z: rng.range(-7, 7) }, mass: 4 + 60 * biggest * biggest, surface: 'ceramic', life: 60,
    });
  }

  function stagger(e, dur = e.spec.stagger) {
    if (e.dead) return;
    e.begin('stagger', dur); e.staggered = true; e.poise = e.spec.poise;
    e.flare = 0.6; e.crouchW = 0; e.aimW = 0;
    api.release(e);
  }

  /** Shove the springs away from the blow, in the body's own frame. */
  function flinch(e, dir, dmg, at) {
    const f = Math.min(1.6, dmg / (e.spec.poise * 0.9)), c = Math.cos(e.yaw), s = Math.sin(e.yaw);
    const lx = dir.x * c - dir.z * s, lz = dir.x * s + dir.z * c, high = at ? THREE.MathUtils.clamp((at.y - e.pos.y) / e.spec.height, 0.2, 1) : 0.6;
    kick(e, 5, lz * f * 5.5 * high); kick(e, 6, -lx * f * 5.5 * high);
    if (at) { const ox = at.x - e.pos.x, oz = at.z - e.pos.z; kick(e, 7, (oz * dir.x - ox * dir.z) * f * 11); }
    kick(e, 8, -f * 1.6);
  }

  function damage(e, hit) {
    if (!e || e.dead || e.slot < 0) return 0;
    const part = hit.part || 'body', blade = hit.weapon === 'splitter' || hit.weapon === 'melee';
    const dir = _d.copy(hit.dir && hit.dir.lengthSq() > 0 ? hit.dir : UP).normalize().clone(), point = hit.point || _a.copy(e.pos).setY(e.pos.y + e.spec.height * 0.6).clone();
    let dmg = hit.damage || 0;

    const guard = e.guard;
    if (guard && !guard.dead && !blade) { dmg *= 0.25; e.veilFx?.hit(point); }

    const plate = plateAt(e, part, point), cover = e.spec.core[part], bare = cover !== undefined && (cover === null || !plate);
    let gain = SHELL[part] ?? 1;
    if (bare && part !== 'vent') gain = BARE;
    if (e.type === 'saint') {
      const shut = e.plates.some((p) => p.part.startsWith('core') && !p.state);
      gain = part.startsWith('core') ? 1 : shut ? 0.3 : part === 'head' ? 1.4 : 0.85;
      if (part.startsWith('core') && !plate) gain = shut ? 1.3 : 2;
    }
    const weak = part.startsWith('core') || part === 'head' || part === 'vent' || (bare && gain > 1);
    dmg *= gain;

    const execution = blade && (e.staggered || dmg >= e.hp) && e.type !== 'saint';
    if (execution) dmg = Math.max(dmg, e.hp);
    // A boss never drops while a core is still sealed.
    if (e.type === 'saint' && e.plates.some((p) => p.part.startsWith('core') && !p.state)) {
      const spent = e.hp - dmg < 1, now = ctx.time.t;
      if (spent) dmg = Math.max(0, e.hp - 1);
      // Tell a player who keeps shooting the shell what to aim for, more often once nothing else will hurt it.
      if (!part.startsWith('core') && e.hp < e.maxHp * 0.9 && !(now - e.toldAt < (spent ? 8 : 25))) {
        e.toldAt = now;
        events.emit('horde:note', { title: 'Break the core plates', text: spent ? 'It cannot fall while one is sealed' : 'The shell turns most of your fire', tone: 'warn' });
      }
    }
    e.hp -= dmg;
    e.hurt = 1; e.calm = 0; e.flare = Math.min(1, e.flare + dmg / (e.maxHp * 0.6));
    e.seen = true; e.pressed = Math.min(3, (e.pressed || 0) + 0.7);

    if (plate) {
      plate.hp -= hit.damage || 0;
      e.pose.damage[plate.i] = Math.min(1, 1 - plate.hp / (plate.max * e.hpScale));
      if (plate.hp <= 0) {
        shed(e, plate, dir, 3.5);
        S.audio.play?.(e.type === 'saint' || e.type === 'bellows' ? 'ceramic_crack_l' : 'ceramic_crack_m', { pos: point });
        if (part.startsWith('core')) { e.cores = (e.cores || 0) + 1; stagger(e); events.emit('boss:core', { enemy: e, broken: e.cores, total: 3 }); S.render.addShake?.(0.3, 0.6); S.audio.play?.('saint_hurt', { pos: point }); }
        else e.poise -= e.spec.poise * 0.35;
      }
    }
    flinch(e, dir, dmg, point);
    events.emit('hit', { enemy: e, ...hit, damage: dmg, part, point, dir, weak, surface: weak && bare ? 'core' : 'ceramic' });
    if (e.hp <= 0) { die(e, { ...hit, part, point, dir, weak, execution }); return dmg; }
    if (e.type !== 'saint' || part.startsWith('core')) e.poise -= dmg;
    if (e.poise <= 0 && !e.busy('stagger')) stagger(e);
    return dmg;
  }

  function die(e, hit) {
    e.hp = 0; e.dead = true; e.staggered = false; e.deadT = 0; e.flare = 0;
    api.release(e);
    e.veilFx?.release(); e.veilFx = null; e.gout?.release(); e.gout = null; e.pourFx?.release(); e.pourFx = null;
    const k = size[e.type], push = Math.min(420, 90 + (hit.damage || 30) * 1.6 + (hit.impulse || 0) * 0.4);
    if (live(S.physics)) {
      S.physics.unregisterHitVolumes?.(e);
      if (e.capsule) S.physics.removeCapsule?.(e.capsule);
    }
    // Some shells burst with the core, the rest are carried down on the body and shaken off when it lands.
    for (const p of e.plates) {
      if (p.state) continue;
      e.pose.damage[p.i] = Math.max(e.pose.damage[p.i], 0.55);
      if (hit.execution || rng() < (e.type === 'shard' ? 0.5 : 0.35)) shed(e, p, hit.dir, hit.execution ? 6 : 3);
    }
    _a.fromArray(e.pose.wp, (e.type === 'potter' ? e.spec.rig.id.chest : 0) * 3);
    if (hit.execution || e.type === 'bellows' || e.type === 'lantern' || hit.weak) S.vfx.coreBurst?.(_a, { scale: 0.7 * k });
    else S.vfx.ember?.({ pos: _a, count: 12, speed: 2, spread: 0.4 });

    if (e.type === 'saint') e.begin('fall', 4.2);
    else if (live(S.physics) && e.type === 'lantern') {
      e.doll = new Drum(e, S.physics, ground, new THREE.Vector3(e.vel.x + hit.dir.x * 2.4, 1.4, e.vel.z + hit.dir.z * 2.4), new THREE.Vector3(rng.range(-3, 3), rng.range(-2, 2), rng.range(-3, 3)));
      e.landed = false;
    } else if (live(S.physics) && S.physics.ragdoll) {
      const bones = e.skeleton();
      _b.copy(hit.dir).setY(hit.dir.y + 0.25).multiplyScalar(push * (e.type === 'bellows' ? 1.6 : 0.8));
      const top = new THREE.Vector3(e.vel.x, -e.fall, e.vel.z);
      e.doll = S.physics.ragdoll({ bones, owner: e, surface: 'ceramic', mass: e.spec.mass, velocity: top, ragdollDef: RAGDOLL[e.type] }, { impulse: _b.clone(), point: hit.point, radius: 0.6 * k + 0.2, velocity: top });
      e.still = false; e.landed = false;
    }
    events.emit('kill', { ...hit, enemy: e, type: e.type, pos: e.pos, weapon: hit.weapon, source: hit.source });
  }

  /** Deepline bolts carry light machines back and leave them hanging. */
  function pin(e, o) {
    if (!e?.dead || !e.doll || e.type === 'bellows' || e.type === 'saint') return;
    const i = e.doll.ids?.indexOf('chest') ?? -1;
    if (i < 0) return;
    const at = e.doll.at(i, new THREE.Vector3());
    e.pinned = { i, from: at, to: o.point.clone().addScaledVector(o.normal, 0.2), time: Math.max(0.05, o.time || 0.1), t: 0 };
  }

  /** Wrecks: ragdoll read-back, plates shaken loose on landing, cooling, burning away. Returns true when finished. */
  function rot(e, dt) {
    const d = e.doll;
    if (e.pinned && d?.X) {
      const n = e.pinned, k = Math.min(1, (n.t += dt) / n.time), i = n.i * 3;
      d.wake?.();
      d.X[i] = n.from.x + (n.to.x - n.from.x) * k; d.X[i + 1] = n.from.y + (n.to.y - n.from.y) * k; d.X[i + 2] = n.from.z + (n.to.z - n.from.z) * k;
      d.V[i] = d.V[i + 1] = d.V[i + 2] = 0;
    }
    if (d) {
      e.readDoll(dt);
      if (!e.landed && (d.contact > 0.12 || e.deadT > 1.2)) {
        e.landed = true;
        for (const p of e.plates) if (!p.state && rng() < 0.55) shed(e, p, null, 1.6);
        _a.fromArray(e.pose.wp, 0);
        S.audio.play?.(e.type === 'bellows' ? 'ceramic_shatter_m' : 'ceramic_crack_s', { pos: _a, gain: 0.7 });
        if (e.type === 'bellows') S.render.addShake?.(0.12, 0.3);
      }
    }
    if (e.deadT > LINGER) e.pose.dissolve = Math.min(1, e.pose.dissolve + dt / FADE);
    return e.pose.dissolve >= 1;
  }

  /** Everything a finished wreck borrowed goes back. */
  function bury(e) {
    e.doll?.dispose?.(); e.doll = null;
    for (const p of e.plates) { p.body?.remove?.(); p.body = null; }
    e.veilFx?.release(); e.veilFx = null; e.gout?.release(); e.gout = null; e.pourFx?.release(); e.pourFx = null;
    if (live(S.physics)) { S.physics.unregisterHitVolumes?.(e); if (e.capsule) S.physics.removeCapsule?.(e.capsule); }
  }

  return { damage, stagger, die, shed, pin, rot, bury };
}
