/**
 * The Kilnborn (DESIGN.md sections 1 and 4).
 *
 * Contract:  list, spawn(type, pos, opts), damage(e, hit), clear()
 *   type  shard | potter | bellows | lantern | saint
 *   opts  { spawn | kind, dir, from }   entrance: sluice and kiln walk in along dir, gantry drops from from.y
 *         { hpScale, damageScale, accuracy, aggression }   difficulty, all 1 by default
 *         { puppet: true, yaw }         no mind of its own; used by the bench
 * Also:      stun(e, seconds), lure(e, fort), pin(e, { point, normal, time }), executable(pos, dir, reach), stats
 *
 * An enemy: { type, pos (feet), vel, yaw, hp, maxHp, dead, staggered, radius, height, guard (its Lantern) }.
 * `list` holds only the living. Wrecks cool, burn away and return to the pool by themselves.
 * hit.part: head chest core0..2 body back belly vent hips armL/R legL/R leg0..5 rump crucible tail.
 * Weapon 'splitter' or 'melee' on a staggered enemy is an execution.
 *
 * Events out: hit, kill { enemy, type, pos, part, weak, execution, weapon, source }, boss:core { broken, total }.
 */
import * as THREE from 'three';
import { SPECIES } from './species.js';
import { createSurfaces } from './surface.js';
import { fire } from './foundry.js';
import { Being } from './being.js';
import { createHarm } from './harm.js';
import { createBrain } from './brain.js';
import { createSlag } from './slag.js';
import { loadCapture, bake } from './motion/clips.js';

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

  const env = { clips, ground, step: footfall };
  const crowds = await fire(ctx, surfaces, SPECIES, env);
  const list = [], wrecks = [], pools = Object.fromEntries(Object.keys(SPECIES).map((k) => [k, []]));
  const slag = createSlag(ctx, ground);
  ctx.scene.add(slag.mesh);

  const stats = { think: 0, pose: 0, write: 0, drawn: 0 };
  const api = {
    list, stats, crowds, release: (e) => brain.release(e),
    spawn, clear,
    damage: (e, hit) => harm.damage(e, hit),
    stun(e, dur = 1.5) { if (e && !e.dead && e.type !== 'saint') harm.stagger(e, dur); },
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
    dispose() { clear(); for (const c of Object.values(crowds)) ctx.scene.remove(c.group); ctx.scene.remove(slag.mesh); },
  };
  const harm = (api.harm = createHarm(ctx, api)), brain = createBrain(ctx, api, slag, ground);

  function footfall(e) {
    if (e.puppet && !e.act.name && !e.pace) return;
    const far = e.pos.distanceToSquared(ctx.camera.position);
    if (far > 900 && e.type !== 'saint') return;
    if (e.type === 'saint') {
      S.audio.play?.('saint_slam', { pos: e.pos, gain: 0.35 }); S.render.addShake?.(0.14 / (1 + far * 0.004), 0.25); e.springs[17] -= 1.2;
    } else if (e.type === 'bellows') {
      S.audio.play?.('step_metal', { pos: e.pos, gain: 2.4, rate: 0.55 }); S.render.addShake?.(0.05 / (1 + far * 0.02), 0.16); e.springs[17] -= 1.4;
      S.vfx.footstep?.(e.pos, { strength: 1.7 });
    } else S.audio.play?.('step_stone', { pos: e.pos, gain: e.type === 'shard' ? 0.5 : 0.9, rate: e.type === 'shard' ? 1.6 : 0.85 });
  }

  function spawn(type, pos, o = {}) {
    const spec = SPECIES[type];
    if (!spec) { console.warn(`enemies: no species "${type}"`); return null; }
    const slot = crowds[type].alloc();
    if (slot < 0) return null;
    const e = pools[type].pop() || new Being(type, spec);
    e.slot = slot; e.puppet = !!o.puppet;
    e.goal ||= new THREE.Vector3(); e.lastSeen ||= new THREE.Vector3(); e.jump ||= new THREE.Vector3();
    const p = S.player?.pos, yaw = o.yaw ?? (p ? Math.atan2(p.x - pos.x, p.z - pos.z) : 0);
    e.reset(pos, yaw, o, rng, ground);
    e.pounce = 0; e.freeAt = 0; e.charge = 0; e.friend = null; e.veilFx = null; e.gout = null; e.pourFx = null; e.pickT = 0; e.coverT = 0; e.landed = false;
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
    stats.think = t1 - t0; stats.pose = performance.now() - t1;
  }

  function lateUpdate(dt) {
    const t0 = performance.now(), eyes = ctx.camera.position;
    for (const e of wrecks) {
      if (e.type === 'saint') collapse(e, dt);
      if (harm.rot(e, dt)) e.gone = 1;
    }
    for (let i = wrecks.length - 1; i >= 0; i--) if (wrecks[i].gone) { retire(wrecks[i]); wrecks.splice(i, 1); }
    for (const k in crowds) crowds[k].begin();
    stats.drawn = 0;
    for (const set of [list, wrecks]) for (const e of set) {
      e.glow(dt); e.sync();
      const c = crowds[e.type], d = e.pos.distanceTo(eyes), [near, mid] = e.spec.lod;
      e.pose.write(c.row(e.slot));
      c.draw(e.slot, api.forceLod ?? (d < near ? 0 : d < mid ? 1 : 2));
      stats.drawn++;
    }
    for (const k in crowds) crowds[k].end();
    stats.write = performance.now() - t0;
  }

  /** The Saint is too big to ragdoll: its legs give way in turn, the bell cracks, and the core bursts last. */
  function collapse(e, dt) {
    const k = e.act.name === 'fall' ? e.act.k : 1, was = e.collapse;
    e.collapse = k;
    if (e.act.name === 'fall' || was < 1) {
      e.vel.set(0, 0, 0);
      const drop = Math.min(1, Math.max(0, (k - 0.12) / 0.3));
      e.rise = -1.62 * drop * drop - 0.12 * Math.max(0, Math.sin((k - 0.42) * 22)) * Math.exp(-(k - 0.42) * 9) * (k > 0.42 ? 1 : 0);
      e.springs[0] = 0.24 * drop; e.springs[2] = 0.13 * drop;
      e.animate(dt, env);
    }
    const at = (t) => was < t && k >= t;
    if (at(0.42)) {
      S.render.addShake?.(0.8, 1); S.audio.play?.('saint_slam', { pos: e.pos }); S.vfx.explosion?.(e.pos, { radius: 5, kind: 'debris' });
      for (const p of e.plates) if (rng() < 0.6) harm.shed(e, p, null, 4);
    }
    for (const t of [0.2, 0.55, 0.7]) if (at(t)) { e.bonePos('body', _p); _p.x += rng.range(-0.8, 0.8); _p.y += rng.range(0, 1); S.vfx.shatter?.({ pos: _p, count: 24, scale: 1.7, power: 7 }); }
    if (at(0.92)) { e.bonePos('body', _p); S.vfx.coreBurst?.(_p, { scale: 2.6 }); S.render.addShake?.(1, 1.1); for (const p of e.plates) harm.shed(e, p, null, 8); }
  }
  const _p = new THREE.Vector3();

  await warm();
  return api;

  /** Compiles every shader and uploads every buffer now, so the first wave does not hitch. */
  async function warm() {
    const all = new THREE.Group();
    for (const c of Object.values(crowds)) for (const m of [...c.lods, c.shadow]) m.visible = true;
    if (live(S.render) && S.render.prewarm) { for (const c of Object.values(crowds)) await S.render.prewarm(c.group); await S.render.prewarm(slag.mesh); }
    all.clear();
  }
}
