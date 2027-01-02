/**
 * The Kilnborn (DESIGN.md sections 1 and 4).
 *
 * Contract:  list, spawn(type, pos, opts), damage(e, hit), clear()
 *   type  shard | potter | bellows | lantern | saint
 *   opts  { spawn | kind, dir, from }   entrance: sluice and kiln walk in along dir, gantry drops from from.y
 *         { hpScale, damageScale, accuracy, aggression }   difficulty, all 1 by default
 *         { puppet: true, yaw }         no mind of its own; used by the bench
 * Also:      stun(e, seconds), push(e, dir, force) (short shove, force in m/s; never the Saint), lure(e, fort), pin(e, { point, normal, time }), executable(pos, dir, reach), stats
 *            harm   weapons look for this and then leave part multipliers to damage(); do not rename or remove it
 *
 * An enemy: { type, pos (feet), vel, yaw, hp, maxHp, dead, staggered, radius, height, guard (its Lantern) }.
 * `list` holds only the living. Wrecks cool, crumble and return to the pool by themselves.
 * hit.part: head chest core0..2 body back belly vent hips armL/R legL/R leg0..5 rump crucible tail.
 * Weapon 'splitter' or 'melee' on a staggered enemy is an execution.
 *
 * Events out: hit, kill { enemy, type, pos, part, weak, execution, weapon, source }, boss:core { broken, total }.
 */
import { LIP, WINDOW } from './models/saint.js';
import * as THREE from 'three';
import { SPECIES } from './species.js';
import { createSurfaces } from './surface.js';
import { fire } from './foundry.js';
import { Being } from './being.js';
import { createHarm } from './harm.js';
import { createBrain } from './brain.js';
import { createSlag } from './slag.js';
import { loadCapture, bake } from './motion/clips.js';
import { loadReactions } from './motion/reactions.js';
import { FOOT, kick } from './motion/common.js';
import { FALL } from './motion/creatures.js';
import { createFooting } from './footing.js';
import { createContact } from './contact.js';

/** Footsteps: how far off they carry (m), loudness, and the time within which two feet count as one landing. */
const STEPS = { shard: { reach: 14, gain: 0.45, pair: 0.075 }, potter: { reach: 24, gain: 0.8, pair: 0 }, bellows: { reach: 38, gain: 1.8, pair: 0 } };
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
/** Half the height of the view one metre away when nobody is aiming. */
const HIP = Math.tan(31 * Math.PI / 180);

export async function create(ctx) {
  const S = ctx.systems, rng = ctx.rng.fork(40), live = (s) => s && !s.stub;
  const ground = (x, z) => (live(S.world) ? S.world.heightAt(x, z) : 0);
  const surfaces = createSurfaces(ctx);

  const clips = {};
  try {
    const src = await loadCapture();
    clips.potter = bake(src, SPECIES.potter.DIM);
    clips.bellows = bake(src, SPECIES.bellows.DIM);
  } catch (e) { console.warn('enemies: no captured motion, using the procedural gait:', e.message); }

  try { await loadReactions(); } catch (e) { console.warn('enemies: no recorded reactions, using springs alone:', e.message); }

  const env = { clips, ground, step: footfall, footing: createFooting(ctx, ground) };
  const { crowds, ms } = await fire(ctx, surfaces, SPECIES, env);
  const list = [], wrecks = [], pools = Object.fromEntries(Object.keys(SPECIES).map((k) => [k, []]));
  const slag = createSlag(ctx, ground, surfaces.shared.tCrackle);
  const contact = createContact(ground);
  ctx.scene.add(slag.mesh, contact.mesh);

  const stats = { load: ms, think: 0, pose: 0, write: 0, drawn: 0 };
  const api = {
    list, stats, crowds, release: (e) => brain.release(e),
    spawn, clear,
    damage: (e, hit) => harm.damage(e, hit),
    stun(e, dur = 1.5) { if (e && !e.dead && e.type !== 'saint') harm.stagger(e, dur); },
    push: (e, dir, force) => brain.push(e, dir, force),
    lure: (e, fort) => brain.lure(e, fort),
    pin: (e, o) => harm.pin(e, o),
    /** The staggered enemy in front of `pos`, if any, for the player's splitter. */
    executable(pos, dir, reach = 2.4) {
      let best = null, near = reach;
      for (const e of list) {
        const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.hypot(dx, dz);
        if (e.staggered && e.type !== 'saint' && d < near + e.radius && (dx * dir.x + dz * dir.z) / (d || 1) > 0.4) { near = d; best = e; }
      }
      return best;
    },
    get puppets() { return list.filter((e) => e.puppet); },
    harm: null, update, lateUpdate,
    dispose() { clear(); unsweep(); for (const c of Object.values(crowds)) ctx.scene.remove(c.group); ctx.scene.remove(slag.mesh, contact.mesh); },
  };
  const harm = (api.harm = createHarm(ctx, api, ground)), brain = createBrain(ctx, api, slag, ground);

  /** Foot i of an enemy has just landed. Called once per plant by the gaits. */
  function footfall(e, i) {
    if (e.puppet && !e.act.name && !e.pace) return;
    const k = i * FOOT, f = e.feet, now = ctx.time.t, chatter = now - f[k + 7] < 0.18;
    f[k + 7] = now;
    // A foot that lifts and lands again at once is settling, not stepping.
    if (chatter) return;
    _foot.set(f[k], f[k + 1], f[k + 2]);
    const far = _foot.distanceToSquared(ctx.camera.position);
    if (e.type === 'saint') {
      // Felt from about 15 m, and more with every step nearer.
      e.holds[i].struck = e.time;
      const close = Math.max(0, 1 - Math.sqrt(far) / 18), pace = Math.min(1, Math.hypot(e.vel.x, e.vel.z) / 5);
      S.audio.play?.('saint_slam', { pos: _foot.clone(), gain: 0.35 + 0.15 * pace }); if (close) S.render.addShake?.(0.04 + 0.12 * close, 0.28); kick(e, 8, -1.2); kick(e, 24, -0.55 - 0.35 * pace);
      const wet = S.vfx.puddleAt?.(_foot) > 0;
      // Only the pair carrying the bowl dislodge paving on every step.
      if (S.vfx.stamp && (wet || i % 3 === 0)) S.vfx.stamp(_foot, { radius: 0.72, strength: 0.7 + 0.3 * pace });
      else S.vfx.footstep?.(_foot, { strength: 1.35 + pace, dry: true });
      // The impact makes its own crown in deep water. On damp paving,
      // throw out the film caught under the three treads instead.
      if (close && !wet) {
        const a = e.yaw + e.spec.LEGS[i];
        _p.set(_foot.x + 0.4 * Math.sin(a), _foot.y, _foot.z + 0.4 * Math.cos(a));
        S.vfx.footstep?.(_p, { strength: 2.5 + pace });
      }
      if (live(S.physics)) S.physics.explode?.(_foot, 1.3, 90);
      return;
    }
    const o = STEPS[e.type];
    if (e.type === 'bellows') e.springs[17] -= 1.4;
    else if (e.type === 'potter') e.springs[17] -= 2 + 5 * e.pace;
    if (far > o.reach * o.reach || now - e.stepAt < o.pair) return;
    e.stepAt = now;
    if (e.type === 'bellows') { S.render.addShake?.(0.05 / (1 + far * 0.02), 0.16); S.vfx.footstep?.(_foot, { strength: 1.7 }); }
    _foot.y += 0.4;
    const floor = live(S.physics) ? S.physics.raycast(_foot, DOWN, 1, 1) : null;
    _foot.y -= 0.4;
    S.audio.footstep?.(floor?.surface || 'stone', _foot.clone(), o.gain);
  }

  function spawn(type, pos, o = {}) {
    const spec = SPECIES[type];
    if (!spec) { console.warn(`enemies: no species "${type}"`); return null; }
    const slot = crowds[type].alloc();
    if (slot < 0) return null;
    const e = pools[type].pop() || new Being(type, spec);
    e.slot = slot; e.puppet = !!o.puppet;
    e.goal ||= new THREE.Vector3(); e.lastSeen ||= new THREE.Vector3(); e.jump ||= new THREE.Vector3(); (e.shove ||= new THREE.Vector3()).set(0, 0, 0);
    // Away from an entrance nobody has cleared the ground, so find some. The Saint is wider than any door and always needs it.
    if (!e.puppet && (type === 'saint' || !(o.spawn || o).kind)) pos = brain.berth(pos, type === 'saint' ? 2.2 : spec.radius);
    const p = S.player?.pos, yaw = o.yaw ?? (p ? Math.atan2(p.x - pos.x, p.z - pos.z) : 0);
    e.reset(pos, yaw, o, rng, ground);
    e.pounce = 0; e.freeAt = 0; e.charge = 0; e.friend = null; e.veilFx = null; e.gout = null; e.pourFx = null; e.fed = 0; e.pickT = 0; e.coverT = 0; e.landed = false; e.stepAt = -1; e.spilt = 0;
    if (!e.puppet) brain.enter(e, o);
    // Settle into the pose before it is seen, and give motion vectors a sensible last frame.
    for (let i = 0; i < 4; i++) e.animate(1 / 60, { ...env, step: null });
    e.glow(0); e.sync();
    e.pose.write(crowds[type].row(slot)); e.pose.write(crowds[type].row(slot, true));
    if (live(S.physics)) S.physics.registerHitVolumes?.(e, 2, e.volumes);
    list.push(e);
    return e;
  }

  function retire(e) {
    harm.bury(e);
    crowds[e.type].release(e.slot);
    e.slot = -1;
    pools[e.type].push(e);
  }
  function clear() {
    for (const e of list) { brain.release(e); retire(e); }
    for (const e of wrecks) retire(e);
    list.length = wrecks.length = 0;
    slag.clear();
  }

  /** Veils sit on whoever a living Lantern has chosen. */
  function veil(e) {
    const on = e.guard && !e.guard.dead && !e.dead;
    if (on && !e.veilFx) e.veilFx = S.vfx.veil?.() || null;
    if (!e.veilFx) return;
    if (!on) { e.veilFx.release(); e.veilFx = null; return; }
    const h = e.spec.height * 0.5;
    e.veilFx.pos.set(e.pos.x, e.pos.y + e.rise + h, e.pos.z); e.veilFx.radius.set(e.radius * 1.9 + 0.15, h * 1.2 + 0.1, e.radius * 1.9 + 0.15); e.veilFx.strength = 0.85;
  }

  function update(dt) {
    surfaces.update(ctx.time.t);
    const t0 = performance.now(), eyes = ctx.camera.position, active = brain.begin(dt);
    for (const e of list) {
      e.calm += dt;
      if (e.calm > 2.5 && e.poise < e.spec.poise) e.poise = Math.min(e.spec.poise, e.poise + e.spec.poise * 0.5 * dt);
      if (!e.puppet && active) brain.step(e, dt);
      veil(e);
    }
    if (active) brain.resolve(dt);
    for (let i = list.length - 1; i >= 0; i--) if (list[i].dead) { wrecks.push(list[i]); list.splice(i, 1); }
    slag.update(dt);
    const t1 = performance.now();
    for (const e of list) {
      // Far away, every other frame is enough; the skipped time is caught up on the next one.
      e.lag += dt;
      const far = e.pos.distanceToSquared(eyes) > 800 && e.type !== 'saint';
      if (far && (ctx.time.frame + e.slot) & 1) continue;
      e.animate(e.lag, env); e.lag = 0;
    }
    for (const e of wrecks) if (e.act.name === 'buckle' && !e.doll && e.act.k < 1) e.animate(dt, env);
    stats.think = t1 - t0; stats.pose = performance.now() - t1;
  }

  function lateUpdate(dt) {
    // Aiming magnifies, so what the sights bring close is drawn as if it were close.
    const t0 = performance.now(), eyes = ctx.camera.position, zoom = Math.min(1, Math.tan(ctx.camera.fov * Math.PI / 360) / HIP);
    for (const e of list) harm.topple(e);
    for (const e of wrecks) {
      if (e.type === 'saint') collapse(e, dt);
      if (harm.rot(e, dt)) e.gone = 1;
    }
    for (let i = wrecks.length - 1; i >= 0; i--) if (wrecks[i].gone) { retire(wrecks[i]); wrecks.splice(i, 1); }
    for (const k in crowds) crowds[k].begin();
    stats.drawn = 0;
    for (const set of [list, wrecks]) for (const e of set) {
      e.glow(dt); e.sync();
      const c = crowds[e.type], d = e.pos.distanceTo(eyes) * zoom, [near, mid] = e.spec.lod;
      e.pose.write(c.row(e.slot));
      c.draw(e.slot, api.forceLod ?? (d < near ? 0 : d < mid ? 1 : 2));
      stats.drawn++;
    }
    for (const k in crowds) crowds[k].end();
    contact.update(list, eyes);
    stats.write = performance.now() - t0;
  }

  /** The Saint is too big to ragdoll: see FALL for the order in which it comes apart. */
  function collapse(e, dt) {
    const k = e.act.k, was = e.collapse, at = (t) => was < t && k >= t;
    e.collapse = k;
    if (was < 1) { e.vel.set(0, 0, 0); e.animate(dt, env); }
    e.falls?.forEach((leg, n) => {
      if (!at(FALL.first + n * FALL.gap + FALL.leg * 0.65)) return;
      e.bonePos(`limb${leg}`, _p);
      S.audio.play?.(n % 2 ? 'impact_metal' : 'ceramic_crack_l', { pos: _p.clone(), gain: 1, rate: 0.8 }); S.render.addShake?.(0.24, 0.35);
      e.springs[17] -= 2.5;
      harm.shed(e, e.plate[`guard${leg}`], null, 3);
    });
    if (k > FALL.spill && k < FALL.dry) {
      e.point('crucible', ...LIP, _p);
      _ahead.set(Math.sin(e.yaw), 0, Math.cos(e.yaw));
      e.pourFx ||= S.vfx.emitter?.('pour', { pos: _p, dir: _ahead, level: 1, radius: 0.22 }) || null;
      if (e.pourFx) { e.pourFx.pos.copy(_p); e.pourFx.dir.copy(_ahead); }
      // The puddle starts small where the stream strikes and is fed from there.
      const fall = e.pourFx?.pour;
      if (fall?.owner === e.pourFx && fall.landed && !(e.spilt > k)) { e.spilt = k + 0.035; e.fed = Math.min(2.3, (e.fed || 0.5) + 0.4); S.vfx.slag?.(_p.copy(fall.land), UP, e.fed, 9); }
      if (at(FALL.spill + 0.02)) S.audio.play?.('saint_pour', { pos: _p.clone() });
    } else if (e.pourFx) { e.pourFx.release(); e.pourFx = null; }
    const c = Math.cos(e.yaw), s = Math.sin(e.yaw), ahead = _ahead.set(e.push.x * c + e.push.z * s, 0.25, e.push.z * c - e.push.x * s);
    if (at(FALL.halo)) { e.bonePos('halo', _p); S.audio.play?.('impact_metal', { pos: _p.clone(), rate: 0.6 }); harm.shed(e, e.plate.halo, ahead, 3.5); }
    if (at(FALL.down)) {
      e.bonePos('body', _p); _p.y = ground(_p.x, _p.z);
      S.render.addShake?.(0.9, 1); S.audio.play?.('saint_slam', { pos: _p.clone() }); S.vfx.explosion?.(_p, { radius: 5, kind: 'debris' });
      for (const p of e.plates) if (rng() < 0.35) harm.shed(e, p, null, 4);
    }
    FALL.windows.forEach((t, i) => {
      if (!at(t)) return;
      const a = (i * Math.PI * 2) / 3;
      e.point(`pit${i}`, Math.sin(a) * WINDOW[0], WINDOW[1], Math.cos(a) * WINDOW[0], _p); _p.y = Math.max(_p.y, ground(_p.x, _p.z) + 0.3);
      e.flare = 1;
      S.vfx.coreBurst?.(_p, { scale: 1.3 }); S.vfx.shatter?.({ pos: _p, count: 20, scale: 1.6, power: 6 }); S.render.addShake?.(0.45, 0.5);
      S.audio.play?.('ceramic_shatter_m', { pos: _p.clone(), gain: 1, rate: 0.9 - i * 0.07 });
      for (const p of e.plates) if (!p.state && rng() < 0.3) harm.shed(e, p, null, 5);
    });
    if (at(FALL.last)) { e.flare = 1; e.bonePos('body', _p); S.vfx.coreBurst?.(_p, { scale: 2.6 }); S.render.addShake?.(1, 1.1); for (const p of e.plates) harm.shed(e, p, null, 8); }
  }
  const unsweep = ctx.events.on('wave:start', () => { for (const e of wrecks) if (e.type === 'saint') e.swept = true; });
  const _p = new THREE.Vector3(), _foot = new THREE.Vector3(), _ahead = new THREE.Vector3();

  await warm();
  return api;

  /** Compiles every shader now, so the first wave does not hitch. */
  async function warm() {
    if (!live(S.render) || !S.render.prewarm) return;
    for (const c of Object.values(crowds)) await S.render.prewarm(c.group);
    await S.render.prewarm(slag.mesh);
    await S.render.prewarm(contact.mesh);
  }
}
