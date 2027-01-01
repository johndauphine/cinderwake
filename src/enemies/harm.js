/** Taking damage: armour plates, weak points, flinches, staggers, executions, and what is left afterwards. */
import * as THREE from 'three';
import { kick } from './motion/common.js';
import { react } from './motion/reactions.js';
import { RAGDOLL, Drum } from './wrecks.js';
import { FALL } from './motion/creatures.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), HUMAN = { potter: 1, bellows: 0.75 }; // playback rate of recorded reactions
const LOOSE = 1, GONE = 2;          // plate states; 0 is attached
/** Seconds a wreck lies cooling. After `unseen` it goes as soon as nobody looks; after `seen`, or `short` when its kind runs out of room, it crumbles. */
const LINGER = { unseen: 6, seen: 11, short: 3 };
const CRUMBLE = 1.5, CRUSH = 0.3;   // seconds over which its pieces give way, and that each of them takes
const HEAVY = 110;                  // damage within a tenth of a second that rocks a Bellows on its feet
const GLAZE = /^(pauldron|tassetR|cheekR|sill|humpR|ridge|core[FLR]|haunch|capL|cuisseL|greave[LR]|sleeveR)$/;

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
    const core = p.part.startsWith('core') && !e.dead;
    if (core && S.vfx.coreBreak) S.vfx.coreBreak({ pos: _a, dir: e.dir(p.name, box.center.x, 0, box.center.z, _b).clone(), radius: p.name === 'coreF' ? 0.46 : 0.385 });
    else S.vfx.shatter?.({ pos: _a, dir, count: Math.round(6 + 7 * k), scale: 0.9 + biggest * 2.2, power, color: GLAZE.test(p.name) ? 'celadon' : 'white', heat: 0.8 });
    e.pose.damage[p.i] = 0.8; p.tries = 0;
    if (!live(S.physics) || !S.physics.addBody || (!e.dead && rng() < 0.3)) { p.state = GONE; return; }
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

  /** Plates are bowls and blades: one left standing on its edge is pushed over on to its broad side. */
  function topple(e) {
    for (const p of e.plates) {
      if (p.state !== LOOSE || !p.body?.alive || p.tries > 6 || p.loose < 0.8 + p.tries * 0.5) continue;
      const { half } = e.spec.rig.bones[p.i].plate.box, thin = half.x <= half.y && half.x <= half.z ? 'x' : half.y <= half.z ? 'y' : 'z';
      _a.set(0, 0, 0)[thin] = 1;
      _a.applyQuaternion(p.body.quaternion(_q));
      if (Math.abs(_a.y) > 0.75) continue;
      p.tries++;
      if (p.tries > 6) {
        S.vfx.shatter?.({ pos: p.body.position(_d), count: 6, scale: 0.7, power: 1.5, color: GLAZE.test(p.name) ? 'celadon' : 'white', heat: 0 });
        p.body.remove(); p.body = null; p.state = GONE;
        continue;
      }
      const long = Math.max(half.x, half.y, half.z), way = (Math.abs(_a.y) > 0.08 ? Math.sign(_a.y) : 1) * (p.tries % 3 ? 1 : -1);
      _b.copy(_a).setY(0).normalize().multiplyScalar(way * p.body.mass * (1.2 + 0.3 * p.tries) * Math.sqrt(long + 0.1));
      p.body.applyImpulse(_b, p.body.position(_d).setY(_d.y + long * 0.9));
    }
  }

  /** One great blow rocks even a Bellows: it gives ground and its shell chips, but it keeps its guard. */
  function rock(e, dir, point, plate) {
    const now = ctx.time.t;
    S.vfx.shatter?.({ pos: point, dir: _b.copy(dir).negate(), count: 7, scale: 0.9, power: 4, color: plate && GLAZE.test(plate.name) ? 'celadon' : 'white', heat: 0.5 });
    if (plate) e.pose.damage[plate.i] = Math.max(e.pose.damage[plate.i], 0.6);
    kick(e, 5, e.push.z * 3.2); kick(e, 6, -e.push.x * 3.2); kick(e, 8, -3);
    // A blow in the middle of an attack does not stop it, and the next one does not rock it again at once.
    if (e.busy() || now - e.rocked < 3) return;
    e.rocked = now;
    e.begin('reel', 0.95);
    react(e, 'death', e.push, 0.62, 0.72, 0.4);
  }

  function stagger(e, dur = e.spec.stagger) {
    if (e.dead) return;
    e.begin('stagger', dur); e.staggered = true; e.poise = e.spec.poise;
    e.flare = 0.6; e.crouchW = 0; e.aimW = 0;
    // The first steps of a collapse, held while it fights for balance, then recovered from.
    if (HUMAN[e.type]) { react(e, 'death', e.push, e.type === 'bellows' ? 0.7 : 0.9, 0.62 / Math.max(0.9, dur * 0.72) * HUMAN[e.type], dur * 0.72); }
    api.release(e);
  }

  /** Shove the springs away from the blow, in the body's own frame. */
  function flinch(e, dir, dmg, at, part, raw, plate) {
    const f = Math.min(1.6, dmg / (e.spec.poise * 0.9)), c = Math.cos(e.yaw), s = Math.sin(e.yaw);
    const l = Math.hypot(dir.x, dir.z) || 1, lx = dir.x * c - dir.z * s, lz = dir.x * s + dir.z * c, high = at ? THREE.MathUtils.clamp((at.y - e.pos.y) / e.spec.height, 0.2, 1) : 0.6;
    e.push.x = lx / l; e.push.z = lz / l;
    // Every hit shows, whatever armour made of it. Under rapid fire the jolt starts again from near its peak.
    const n = e.knock;
    n.t = n.t < 0.1 ? 0.014 : 0; n.k = THREE.MathUtils.clamp(0.55 + raw / 110, 0.6, 1.25); n.x = e.push.x; n.z = e.push.z; n.plate = plate ? plate.i : -1;
    // Recorded flinches for the two that have a body like ours; springs add the shove, and do all of it for the rest.
    const r = e.react, human = HUMAN[e.type], fresh = human && !e.busy('stagger') && (!r.clip || r.t > 0.16);
    if (fresh) react(e, part === 'head' ? 'head' : 'chest', e.push, Math.min(1.25, 0.5 + f), human, 0.22 / human);
    const k = human ? 3.4 : 5.5;
    kick(e, 5, lz * f * k * high); kick(e, 6, -lx * f * k * high);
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
    const blow = dmg; // what it feels, even when it cannot fall yet
    // A boss never drops while a core is still sealed.
    if (e.type === 'saint' && e.plates.some((p) => p.part.startsWith('core') && !p.state)) {
      const spent = e.hp - dmg < 1, now = ctx.time.t;
      if (spent) {
        dmg = Math.max(0, e.hp - 1);
        // All that holds it up is the seal: it sinks down, turns that flank to her and stays so for a while, again and again.
        if (!e.busy('stagger') && !(now - e.sankAt < 11)) { e.sankAt = now; stagger(e, 6.5); }
      }
      // Tell a player who keeps shooting the shell what to aim for, more often once nothing else will hurt it.
      if (!part.startsWith('core') && e.hp < e.maxHp * 0.9 && !(now - e.toldAt < (spent ? 8 : 25))) {
        e.toldAt = now;
        events.emit('horde:note', { title: 'Break the core plates', text: spent ? 'It cannot fall while one is sealed' : 'The shell turns most of your fire', tone: 'warn' });
      }
    }
    e.hp -= dmg;
    e.hurt = 1; e.calm = 0; e.flare = Math.min(1, Math.max(0.24, e.flare + dmg / (e.maxHp * 0.6)));
    e.seen = true; e.pressed = Math.min(3, (e.pressed || 0) + 0.7);

    if (plate) {
      plate.hp -= hit.damage || 0;
      e.pose.damage[plate.i] = Math.min(1, 1 - plate.hp / (plate.max * e.hpScale));
      if (plate.hp <= 0) {
        shed(e, plate, dir, 3.5);
        S.audio.play?.(e.type === 'saint' || e.type === 'bellows' ? 'ceramic_crack_l' : 'ceramic_crack_m', { pos: point });
        if (part.startsWith('core')) { e.cores = (e.cores || 0) + 1; e.hp = Math.max(1, e.hp - e.maxHp * 0.12); stagger(e); events.emit('boss:core', { enemy: e, broken: e.cores, total: 3 }); S.render.addShake?.(0.3, 0.6); S.audio.play?.('saint_hurt', { pos: point }); }
        else e.poise -= e.spec.poise * 0.35;
      }
    }
    flinch(e, dir, dmg, point, part, hit.damage || 0, plate);
    if (e.type === 'bellows' && !e.busy('stagger')) {
      const now = ctx.time.t;
      if (now - e.blowAt > 0.1) { e.blow = 0; e.blowAt = now; }
      e.blow += hit.damage || 0;
      if (e.blow >= HEAVY && e.blow - (hit.damage || 0) < HEAVY) rock(e, dir, point, plate);
    }
    events.emit('hit', { enemy: e, ...hit, damage: dmg, part, point, dir, weak, surface: weak && bare ? 'core' : 'ceramic' });
    if (e.hp <= 0) { die(e, { ...hit, part, point, dir, weak, execution }); return dmg; }
    if (e.type !== 'saint' || part.startsWith('core')) e.poise -= blow;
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
    // Some shells burst with the core, the rest are carried down on the body and shaken off as large pieces when it lands.
    for (const p of e.plates) {
      if (p.state || p.part === 'hoop') continue;
      e.pose.damage[p.i] = Math.max(e.pose.damage[p.i], 0.55);
      if (hit.execution || rng() < (e.type === 'shard' ? 0.5 : 0.35)) shed(e, p, hit.dir, hit.execution ? 6 : 3);
    }
    _a.fromArray(e.pose.wp, (e.type === 'potter' ? e.spec.rig.id.chest : 0) * 3);
    if (hit.execution || e.type === 'bellows' || e.type === 'lantern' || hit.weak) S.vfx.coreBurst?.(_a, { scale: 0.7 * k });
    else S.vfx.ember?.({ pos: _a, count: 12, speed: 2, spread: 0.4 });

    const c = Math.cos(e.yaw), s = Math.sin(e.yaw), l = Math.hypot(hit.dir.x, hit.dir.z) || 1;
    e.push.x = (hit.dir.x * c - hit.dir.z * s) / l; e.push.z = (hit.dir.x * s + hit.dir.z * c) / l;
    e.landed = e.still = e.swept = false;
    if (e.type === 'saint') e.begin('fall', FALL.time);
    else if (e.type !== 'lantern') {
      // Legs fold first and the ragdoll takes over on the way down; a hard enough blow skips that.
      _b.copy(hit.dir).setY(hit.dir.y + 0.25).multiplyScalar(push * (e.type === 'bellows' ? 1.6 : 0.8));
      e.last = { impulse: _b.clone(), point: hit.point.clone(), radius: 0.6 * k + 0.2 };
      const thrown = hit.execution || (hit.damage || 0) > 160 || e.rise > 0.3;
      const human = HUMAN[e.type], taped = human && react(e, 'death', e.push, 1, human * 1.15, Infinity);
      e.begin('buckle', taped ? 1.5 / (human * 1.15) : 1.35 * rng.range(0.85, 1.15));
      e.give = thrown ? 0 : taped ? rng.range(0.5, 0.62) : rng.range(0.3, 0.5);
      if (thrown) drop(e);
    } else if (live(S.physics)) {
      e.doll = new Drum(e, S.physics, ground, new THREE.Vector3(e.vel.x + hit.dir.x * 2.4, 1.4, e.vel.z + hit.dir.z * 2.4), new THREE.Vector3(rng.range(-3, 3), rng.range(-2, 2), rng.range(-3, 3)));
    }
    events.emit('kill', { ...hit, enemy: e, type: e.type, pos: e.pos, weapon: hit.weapon, source: hit.source });
  }

  /** Hands a falling body to the ragdoll. The blow it died of is mostly spent once the legs have given way. */
  function drop(e) {
    if (e.doll || !live(S.physics) || !S.physics.ragdoll) return;
    const k = e.act.k, spent = k > 0.02 ? 0.35 : 1, velocity = new THREE.Vector3(e.vel.x, -e.fall - k * 2.4, e.vel.z);
    const bones = e.skeleton();
    e.doll = S.physics.ragdoll({ bones, owner: e, surface: 'ceramic', mass: e.spec.mass, velocity, ragdollDef: RAGDOLL[e.type] }, { ...e.last, impulse: e.last.impulse.multiplyScalar(spent), velocity });
  }

  /** Deepline bolts carry light machines back and leave them hanging. */
  function pin(e, o) {
    if (!e?.dead || e.type === 'bellows' || e.type === 'saint') return;
    if (e.type !== 'lantern') drop(e);
    if (!e.doll) return;
    const i = e.doll.ids?.indexOf('chest') ?? -1;
    if (i < 0) return;
    const at = e.doll.at(i, new THREE.Vector3());
    e.pinned = { i, from: at, to: o.point.clone().addScaledVector(o.normal, 0.2), time: Math.max(0.05, o.time || 0.1), t: 0 };
  }

  /** Wrecks: legs give way, the ragdoll takes over, plates shake loose, the core cools, and the shell crumbles. True when finished. */
  function rot(e, dt) {
    if (e.act.name === 'buckle' && !e.doll && e.act.k >= e.give) drop(e);
    const d = e.doll;
    if (e.pinned && d?.X) {
      const n = e.pinned, k = Math.min(1, (n.t += dt) / n.time), i = n.i * 3;
      d.wake?.();
      d.X[i] = n.from.x + (n.to.x - n.from.x) * k; d.X[i + 1] = n.from.y + (n.to.y - n.from.y) * k; d.X[i + 2] = n.from.z + (n.to.z - n.from.z) * k;
      d.V[i] = d.V[i + 1] = d.V[i + 2] = 0;
    }
    if (d) {
      e.readDoll(dt);
      if (!e.landed && (d.contact > 0.12 || e.deadT > 2)) {
        e.landed = true;
        for (const p of e.plates) if (!p.state && (e.type === 'lantern' || rng() < 0.6)) shed(e, p, null, e.type === 'lantern' ? 2.6 : 1.8);
        _a.fromArray(e.pose.wp, 0);
        S.audio.play?.(e.type === 'bellows' ? 'ceramic_shatter_m' : 'ceramic_crack_s', { pos: _a, gain: 0.7 });
        if (e.type === 'bellows') S.render.addShake?.(0.12, 0.3);
      }
    }
    topple(e);
    const age = e.deadT - (e.type === 'saint' ? FALL.time : 0);
    if (!e.fading) {
      // The Saint lies where it fell, a trophy, until the next wave comes in.
      if (e.type === 'saint' && !e.swept) return false;
      const seen = inView(e);
      if (age > LINGER.unseen && !seen) return true;
      if (!e.swept && age < (api.crowds[e.type].free.length < 3 ? LINGER.short : LINGER.seen)) return false;
      e.fading = Float32Array.from(e.pose.scale, () => rng() * CRUMBLE); e.faded = 0;
    }
    crumble(e, dt);
    return e.faded > CRUMBLE + CRUSH;
  }

  /** The cold shell falls to pieces: one part after another breaks up, small shards and dust are left. */
  function crumble(e, dt) {
    const was = e.faded, now = (e.faded += dt), { scale } = e.pose;
    for (let i = 0; i < scale.length; i++) {
      const at = e.fading[i], k = (now - at) / CRUSH;
      if (k <= 0 || scale[i] < 0.01) continue;
      scale[i] = Math.max(1e-4, 1 - k * k);
      const { plate } = e.spec.rig.bones[i];
      if (was > at || !(plate ? rng() < 0.6 : rng() < 0.2)) continue;
      const c = plate?.box.center, v = e.pose.point(i, c?.x || 0, c?.y || 0, c?.z || 0);
      _a.set(v[0], Math.max(v[1], ground(v[0], v[2]) + 0.05), v[2]);
      S.vfx.shatter?.({ pos: _a, count: 4, scale: 0.55 + 0.25 * size[e.type], power: 1.2, color: plate && GLAZE.test(plate.name) ? 'celadon' : 'white', heat: 0 });
      if (rng() < 0.4) S.audio.play?.('ceramic_crack_s', { pos: _a.clone(), gain: 0.25, rate: rng.range(0.9, 1.3) });
    }
  }

  /** Could the camera see any of it? A generous ball round the body against the view cone. */
  function inView(e) {
    const c = ctx.camera, r = 1.5 + 1.2 * size[e.type];
    _a.fromArray(e.pose.wp, 0).sub(c.position);
    const deep = _a.dot(c.getWorldDirection(_b)), wide = Math.tan(c.fov * Math.PI / 360) * Math.hypot(1, c.aspect);
    return deep > -r && Math.sqrt(Math.max(0, _a.lengthSq() - deep * deep)) < Math.max(0, deep) * wide + r * 1.5;
  }

  /** Everything a finished wreck borrowed goes back. */
  function bury(e) {
    e.doll?.dispose?.(); e.doll = null;
    for (const p of e.plates) { p.body?.remove?.(); p.body = null; }
    e.veilFx?.release(); e.veilFx = null; e.gout?.release(); e.gout = null; e.pourFx?.release(); e.pourFx = null;
    if (live(S.physics)) { S.physics.unregisterHitVolumes?.(e); if (e.capsule) S.physics.removeCapsule?.(e.capsule); }
  }

  return { damage, stagger, die, shed, pin, rot, bury, topple };
}
