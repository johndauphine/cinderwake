/**
 * Horde mode director: phases, wave release, economy, perks, fortifications, the down state and the run record.
 *
 * Phases: menu > build > combat > clear > build ..., with down as a branch of combat and over at the end.
 * Contract: phase, wave, alloy, start(), skip(), buildFort(spot, type).
 * Beyond it, for the HUD and other systems:
 *   timer, untimed (the first build waits for the player), remaining, total, rules, boss, prompt, choices, choosePerk(i), rerollCost, reroll(), perks, stats, best,
 *   bleed (0..1 of the down window), bleedLeft (seconds), canBuild, summary, forts (each with pos, hp, damage(n, from)), lureAt(pos), marked(),
 *   toMenu(), holdOn(), canReroll, GOAL
 *   arrival (null, or { enemy, gate, k: 0..1 } while the Saint walks in: nothing else happens and nothing can hurt the player)
 * Extra events: game:won (the goal is held; the run waits for holdOn or toMenu), perk:offer, perk:taken, horde:note { title, text, tone }, horde:gate { name, pos } (a group is coming in through a named gate), down:end, cover:changed, strike.
 */
import * as THREE from 'three';
import { composeWave, rulesFor, clearPay, payScale, isBossWave, FOES, ACTIVE_CAP, GOAL_WAVE, hotPayFor, AIR } from './composer.js';
import { createPerkSet } from './perks.js';
import { breath } from '../core/breath.js';
import { prepare } from './models.js';
import { createForts, gainsOf, FORTS, FORT_TYPES, foePos, foeDead } from './forts.js';
import { FLASK } from '../weapons/specs.js';
import { createPress } from './press.js';
import { createPalette } from './kit.js';
import { loadBest, saveBest } from './records.js';
import { systemsOf } from './systems.js';

const BUILD_S = 30, CLEAR_S = 3.6, GOAL_S = 2.2, HOLD_S = 0.45, SALVAGE_S = 1, START_ALLOY = 320;
/** The Saint's arrival: how long it is watched, from when a key may cut it short, and the protection after it. */
const ARRIVE_S = 2, SKIP_S = 0.3, SAFE_S = 0.6;
const REACH = 2.5;
/** The opening banner. Low Tide's own rule is about banked heat, which a new player has not met yet. */
const OPENING = 'The sea is out and the air is clear.';
/** Heat from which a vent down to cold counts as coming off the red line. */
const RED_LINE = 0.8;
/** Seconds after the last breath at which the HUD has faded to black. */
export const OVER_BLACK = 0.9;

export async function create(ctx) {
  const { events, rng } = ctx;
  const S = systemsOf(ctx);
  const group = new THREE.Group();
  group.name = 'horde';
  ctx.scene.add(group);
  const palette = createPalette(ctx);

  const off = [], timers = [], arrival = { enemy: null, gate: null, k: 0, t: 0 };
  let safeT = 0, struck = false;
  const on = (name, fn) => off.push(events.on(name, fn));
  const later = (t, fn) => timers.push({ t, fn });
  const _v = new THREE.Vector3(), _w = new THREE.Vector3();

  // ---------------------------------------------------------------- state
  let phase = 'menu', wave = 0, alloy = 0, timer = 0, plan = null, queue = [], nextGroup = 0, trickle = [], trickleT = 0;
  let foes = [], paid = new WeakSet(), depth = 0, lastHit = null, cover = false, downs = 0, bleed = 0, bleedMax = 1, autoUp = false;
  let choices = [], rerolls = 0, slowT = 0, hone = 0, temper = 0, summary = null, strikeT = 0, surgeT = 0, bossFoe = null, waveT = 0, openT = 0, sinceT = 0;
  let stats = freshStats();
  let best = loadBest();

  function freshStats() {
    return { kills: 0, byType: {}, executions: 0, hotKills: 0, earned: 0, spent: 0, built: 0, downs: 0, time: 0, shots: 0, hits: 0, bosses: 0 };
  }

  const alive = () => {
    foes.length = 0;
    const list = S.enemies?.list;
    if (list) for (let i = 0; i < list.length; i++) if (!foeDead(list[i]) && foePos(list[i])) foes.push(list[i]);
    return foes;
  };
  const playerPos = () => S.player?.pos || _w.set(0, 0, 14);
  const maxHp = () => S.player?.maxHp || 100;

  function setPhase(next) {
    if (next === phase) return;
    const prev = phase;
    phase = next;
    events.emit('phase', { phase, prev, wave });
  }
  const note = (title, text = '', tone = 'info') => events.emit('horde:note', { title, text, tone });

  function pay(n, why) {
    n = Math.round(n);
    if (!n) return;
    alloy += n;
    if (n > 0) stats.earned += n; else stats.spent -= n;
    events.emit('alloy', { amount: n, total: alloy, why });
  }

  // ---------------------------------------------------------------- damage helpers shared by perks, forts and hazards
  /** `depth` stops chains of effects that trigger each other. */
  function hurt(e, damage, tag, point, dir) {
    if (!e || foeDead(e) || depth > 3) return;
    depth++;
    try {
      const p = foePos(e);
      S.enemies.damage?.(e, {
        point: (point || _v.copy(p).setY(p.y + 0.9)).clone(), normal: new THREE.Vector3(0, 1, 0),
        dir: dir ? dir.clone() : new THREE.Vector3(0, 0, 1), damage, part: 'body', weapon: tag, source: 'horde',
      });
    } finally { depth--; }
  }
  function near(pos, radius, skip) {
    return alive().filter((e) => e !== skip && foePos(e).distanceToSquared(pos) < radius * radius)
      .sort((a, b) => foePos(a).distanceToSquared(pos) - foePos(b).distanceToSquared(pos));
  }
  function burst(pos, radius, damage, tag) {
    const at = pos.clone();
    S.vfx.explosion?.(_v.copy(at).setY(at.y + 0.7), { radius, kind: tag });
    S.physics.explode?.(at, radius, Math.min(700, damage * 4));   // N·s; a flask is about 620
    S.render.addShake?.(0.12, 0.25);
    S.audio.play?.(tag === 'heat' ? 'vent_steam' : 'explosion', { pos: at, gain: 0.7 });
    for (const e of near(at, radius)) {
      const d = foePos(e).distanceTo(at), dir = _w.subVectors(foePos(e), at).normalize();
      hurt(e, damage * (1 - 0.55 * (d / radius)), tag, null, dir);
    }
  }
  function heal(frac) {
    const p = S.player;
    if (!p || p.stub || !(p.hp > 0)) return;
    if (p.heal) p.heal(frac * maxHp()); else p.hp = Math.min(maxHp(), p.hp + frac * maxHp());
  }

  const perks = createPerkSet(rng.fork(5), {
    t: () => ctx.time.t, burst, hurt, near, heal, pay,
    hpFrac: () => (S.player?.hp ?? 100) / maxHp(),
    inCover: () => cover,
    playerPos,
    flasks: (n) => S.weapons?.addFlasks?.(n),
    temper() { temper += 0.05; },
    /** Mends every defence and raises the lowest one a level. */
    refit() {
      const up = forts.slots.filter((f) => f.state === 'up');
      for (const f of up) forts.repair(f, 1);
      const low = up.filter((f) => f.level < 3).sort((a, b) => a.level - b.level)[0];
      if (low) forts.upgrade(low);
    },
    slow(scale, seconds) { slowT = seconds; ctx.time.scale = scale; S.render.pulse?.({ kind: 'cleanVent', strength: 0.6, dur: seconds }); },
    nearestFort(pos, r) {
      let hit = null, bd = r * r;
      for (const f of forts.slots) {
        if (f.state !== 'up' || f.hp >= f.maxHp) continue;
        const d = f.pos.distanceToSquared(pos);
        if (d < bd) { bd = d; hit = f; }
      }
      return hit;
    },
  });

  // ---------------------------------------------------------------- fortifications and the Press
  // Shaping the first models takes about 150 ms in all, so the page gets a turn in between.
  const first = FORT_TYPES.map((type) => [type, 1]);
  while (!prepare(first, 50)) await breath();
  await breath();
  const forts = createForts(ctx, {
    palette, group, perks, near, hurt,
    lastTarget: () => (lastHit && !foeDead(lastHit) ? lastHit : null),
    damageScale: () => plan?.scaling.damage || 1,
    onHit: (f, d) => perks.run('fortHit', f, d),
    onLost: (f) => { perks.run('fortLost', f); note(`${FORTS[f.type].name} lost`, '', 'bad'); },
    onBuilt: () => { stats.built++; },
  });
  for (const s of S.world?.fortSpots || []) forts.addSpot(s);
  await breath();
  const press = createPress(ctx, { palette, group });

  // Warning ring for lightning, kept in the scene so its program is compiled up front.
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 72), new THREE.MeshBasicMaterial({
    color: 0xffa552, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  ring.rotation.x = -Math.PI / 2;
  ring.frustumCulled = false;
  group.add(ring);
  const strike = { t: -1, pos: new THREE.Vector3() };

  // ---------------------------------------------------------------- interaction prompts
  /** `brief` marks the one-line offer shown in a fight, in place of the full list. */
  const prompt = { id: '', kind: '', title: '', options: [], sel: 0, hold: 0, rev: 0, brief: false };
  let near_ = null, listed = '', holdArmed = false, lastSel = 0, turn = 0;

  // Previous and next: their keys, the wheel, or left and right on the d-pad. While a list is open the d-pad belongs to it,
  // so browsing does not also change the weapon.
  const browsing = () => prompt.options.length > 1 && !ctx.loop?.paused;
  const onWheel = (e) => { if (browsing() && e.deltaY) turn = Math.sign(e.deltaY); };
  addEventListener('wheel', onWheel, { passive: true });
  const input = ctx.systems.input, pressed = input?.pressed;
  if (pressed) input.pressed = (a) => !((a === 'weapon1' || a === 'weapon2') && input.usingPad && browsing()) && pressed(a);
  function takeTurn() {
    const by = (a, b) => (pressed?.(a) ? 1 : 0) - (pressed?.(b) ? 1 : 0), d = turn || by('next', 'prev');
    turn = 0;
    return d;
  }

  const invested = (f) => FORTS[f.type].cost.slice(0, f.level).reduce((a, b) => a + b, 0);
  const repairCost = (f) => Math.ceil((invested(f) * 0.4 * (1 - f.hp / f.maxHp)) / 5) * 5;

  function optionsFor(target) {
    if (target === press) {
      const w = S.weapons, list = [];
      list.push({ id: 'patch', glyph: 'heart', label: 'Re-pressurise suit', text: 'Back to full pressure', gains: [['Suit pressure', Math.round(S.player?.hp ?? 0), maxHp()]], none: 'Your suit is at full pressure', cost: 90, ok: (S.player?.hp ?? 0) < maxHp() - 0.5 });
      list.push({ id: 'hone', glyph: 'rivet', label: `Hone rounds ${['I', 'II', 'III', 'IV', 'V'][hone] || ''}`, text: 'All your weapons hit harder', gains: [['Weapon damage', `+${Math.round((hone * 0.1 + temper) * 100)}%`, `+${Math.round((hone * 0.1 + 0.1 + temper) * 100)}%`]], none: 'Honed as far as they go', cost: 220 + hone * 160, ok: hone < 5 });
      if (!w?.stub && w?.addFlasks) {
        const n = w.hud?.flasks ?? 0;
        list.push({ id: 'flask', glyph: 'flask', label: 'Ember flasks', text: 'Two flasks', gains: [['Flasks carried', n, Math.min(FLASK.max, n + 2)]], none: 'You carry as many as you can', cost: 70, ok: n < FLASK.max });
      }
      const broken = forts.slots.filter((f) => f.state === 'up' && f.hp < f.maxHp);
      list.push({ id: 'weld', glyph: 'wrench', label: 'Master weld', text: 'All your defences back to full', none: 'None of your defences needs mending', cost: Math.max(50, Math.round(broken.reduce((s, f) => s + repairCost(f), 0) * 0.8 / 5) * 5), ok: broken.length > 0 });
      return list;
    }
    const f = target;
    if (f.state === 'empty') {
      return FORT_TYPES.map((t) => ({ id: t, label: FORTS[t].name, text: FORTS[t].text, glyph: FORTS[t].glyph, cost: perks.price(FORTS[t].cost[0]), ok: true }));
    }
    const list = [];
    if (f.hp < f.maxHp) list.push({ id: 'repair', label: 'Repair', text: 'Good as new', gains: [['Strength', Math.round(f.hp), f.maxHp]], glyph: 'wrench', cost: repairCost(f), ok: true });
    if (f.level < 3) list.push({ id: 'upgrade', label: `Upgrade to level ${f.level + 1}`, text: FORTS[f.type].text, gains: gainsOf(f.type, f.level), glyph: FORTS[f.type].glyph, cost: perks.price(FORTS[f.type].cost[f.level]), ok: true });
    list.push({ id: 'scrap', label: 'Salvage', text: 'Take it down for half its worth', glyph: 'ingot', cost: -forts.refund(f), ok: true });
    return list;
  }

  function act(target, opt) {
    if (!opt.ok || opt.cost > alloy) {
      S.audio.play?.('ui_deny');
      if (opt.ok) events.emit('horde:deny', { cost: opt.cost });
      return false;
    }
    if (target === press) {
      if (opt.id === 'patch') heal(1);
      else if (opt.id === 'hone') hone++;
      else if (opt.id === 'flask') S.weapons.addFlasks(2);
      else for (const f of forts.slots) forts.repair(f, 1);
      press.stamp();
    } else if (opt.id === 'repair') forts.repair(target, 1);
    else if (opt.id === 'upgrade') { forts.upgrade(target); perks.run('paid'); }
    else if (opt.id === 'scrap') forts.scrap(target);
    else { forts.build(target, opt.id); perks.run('paid'); }
    pay(-opt.cost, opt.label);
    S.audio.play?.('ui_purchase');
    return true;
  }

  function findTarget() {
    if (!['build', 'combat', 'clear'].includes(phase) || !S.player?.pos) return null;
    const p = S.player.pos;
    let hit = null, bd = REACH * REACH;
    for (const f of forts.slots) {
      if ((f.state !== 'empty' && f.state !== 'up') || Math.abs(f.pos.y - p.y) > 1.2) continue;
      if (f.state === 'empty' && phase !== 'build') continue;
      const d = (f.pos.x - p.x) ** 2 + (f.pos.z - p.z) ** 2;
      if (d < bd) { bd = d; hit = f; }
    }
    if ((press.pos.x - p.x) ** 2 + (press.pos.z - p.z) ** 2 < Math.min(bd, 2.9 * 2.9)) hit = press;
    return hit;
  }

  /** In a fight only what cannot wait is offered: a holed suit at the Press, or a defence that is failing. */
  const urgent = (t) => optionsFor(t).filter((o) => o.ok && (o.id === 'patch' ? S.player.hp < maxHp() * 0.7 : o.id === 'repair' && t.hp < t.maxHp * 0.85));

  function closePrompt() {
    if (near_ && near_ !== press) forts.hideGhost(near_);
    near_ = null; holdArmed = false; turn = 0;
    prompt.id = ''; prompt.options = []; prompt.hold = 0; prompt.rev++;
  }

  /** The line marked when a list opens: one the player can pay for, else one they could. Salvage only if it is all there is. */
  function firstPick(t, opts) {
    if (t !== press && t.state === 'empty') return lastSel;
    const buys = (o) => o.ok && o.id !== 'scrap', now = opts.findIndex((o) => buys(o) && o.cost <= alloy);
    return Math.max(0, now >= 0 ? now : opts.findIndex(buys));
  }

  /** Hold `use` to buy the marked option. */
  function interact(raw) {
    const t = findTarget(), opts = !t ? [] : phase === 'combat' ? urgent(t) : optionsFor(t), dir = takeTurn();
    if (near_ && near_ !== t && near_ !== press) forts.hideGhost(near_);
    if (!opts.length) { if (near_) closePrompt(); return; }
    // A list that gains or loses a line starts again, so the mark never slides onto something else.
    const kinds = opts.map((o) => o.id).join();
    if (t !== near_ || kinds !== listed) {
      near_ = t; listed = kinds; holdArmed = false; prompt.hold = 0;
      prompt.sel = firstPick(t, opts);
    }
    if (dir && opts.length > 1) {
      prompt.sel = (prompt.sel + dir + opts.length) % opts.length;
      holdArmed = false; prompt.hold = 0;
      S.audio.play?.('ui_hover');
      if (t !== press && t.state === 'empty') lastSel = prompt.sel;
    }
    const pick = opts[prompt.sel];
    if (S.input.pressed?.('use')) { if (pick.ok && pick.cost <= alloy) holdArmed = true; else act(t, pick); }
    if (holdArmed && S.input.down?.('use')) {
      prompt.hold += raw / (pick.id === 'scrap' ? SALVAGE_S : HOLD_S);
      if (prompt.hold >= 1) { act(t, pick); holdArmed = false; prompt.hold = 0; prompt.rev++; return; }
    } else { holdArmed = false; prompt.hold = 0; }
    const id = `${phase}|${t === press ? 'press' : forts.slots.indexOf(t)}|${prompt.sel}|${alloy}|${opts.map((o) => `${o.id}${o.cost}${o.ok}${o.gains?.[0][1] ?? ''}`).join()}`;
    if (id !== prompt.id) {
      prompt.id = id; prompt.rev++;
      prompt.kind = t === press ? 'press' : t.state === 'empty' ? 'spot' : 'fort';
      prompt.title = t === press ? 'The Press' : t.state === 'empty' ? 'Build a defence here' : `${FORTS[t.type].name}, level ${t.level}`;
      prompt.brief = phase === 'combat';
      prompt.options = opts.map((o) => ({ ...o, text: o.ok ? o.text : o.none, afford: o.cost <= alloy }));
    }
    if (t !== press && t.state === 'empty') forts.showGhost(t, opts[prompt.sel].id);
  }

  // ---------------------------------------------------------------- the Saint's arrival
  /** Any key, button or click that goes down. Bound ones, the gamepad's included, come through the input system. */
  const onPress = (e) => { if (!e.repeat) struck = true; };
  addEventListener('keydown', onPress);
  addEventListener('mousedown', onPress);
  function beginArrival(e, gate) {
    arrival.enemy = e; arrival.gate = gate; arrival.k = arrival.t = 0; struck = false;
    S.player.hold = S.player.safe = true;
    S.audio.play?.('saint_voice', { pos: e.pos, gain: 1 });
  }
  function endArrival() {
    if (!arrival.enemy) return;
    arrival.enemy = null;
    S.player.hold = false; safeT = SAFE_S;
  }
  function watchArrival(raw) {
    arrival.t += raw; arrival.k = Math.min(1, arrival.t / ARRIVE_S);
    const skip = struck || Object.values(input?.bindings || {}).some((a) => pressed(a));
    struck = false;
    if (arrival.k >= 1 || (skip && arrival.t > SKIP_S) || foeDead(arrival.enemy)) endArrival();
  }

  // ---------------------------------------------------------------- waves
  function beginBuild() {
    const was = wave ? plan.rules.name : '';
    wave++;
    plan = composeWave(wave, rng.fork(wave * 31 + 7));
    timer = BUILD_S; openT = 0;
    perks.run('build');
    S.render.setGrade?.({ haze: plan.rules.haze, fog: { color: plan.rules.air } });
    setPhase('build');
    if (plan.rules.name !== was) note(plan.rules.name, wave === 1 ? OPENING : plan.rules.text, 'rule');
  }

  function beginCombat() {
    closePrompt();
    queue = [...plan.groups];
    trickle = []; nextGroup = queue[0]?.delay ?? 0; trickleT = 0; waveT = sinceT = 0; bossFoe = null;
    strikeT = plan.rules.strikeEvery; surgeT = plan.rules.surgeEvery;
    perks.run('wave');
    setPhase('combat');
    events.emit('wave:start', { wave, boss: plan.boss, total: plan.total, counts: plan.counts, rules: plan.rules });
  }

  function pickSpawn(kind) {
    const all = S.world?.spawns || [];
    let list = all.filter((s) => s.kind === kind);
    if (!list.length) list = all;
    if (!list.length) {
      const a = rng.range(0, Math.PI * 2);
      return { kind, pos: new THREE.Vector3(Math.sin(a) * 18, 0, Math.cos(a) * 18), dir: new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)) };
    }
    // Never on top of the player when there is another way in.
    const p = playerPos(), far = list.filter((s) => s.pos.distanceToSquared(p) > 100);
    return rng.pick(far.length ? far : list);
  }

  function spawn(u) {
    const { scaling } = plan, s = u.spawn, side = u.side;
    const pos = new THREE.Vector3(s.pos.x + s.dir.z * side, s.pos.y, s.pos.z - s.dir.x * side);
    const e = S.enemies.spawn?.(u.type, pos, {
      spawn: s, kind: s.kind, dir: s.dir, from: s.from, wave,
      hpScale: scaling.hp, damageScale: scaling.damage, accuracy: scaling.accuracy, aggression: scaling.aggression,
    });
    if (!e || typeof e !== 'object') return;
    // Enemies are pooled, so this object may have been paid for in an earlier life.
    paid.delete(e);
    // Systems that do not know the options still get tougher enemies.
    if (e.hpScale === undefined && e.hp > 0) { e.hpScale = scaling.hp; e.hp *= scaling.hp; if (e.maxHp) e.maxHp *= scaling.hp; }
    if (u.type === 'saint') { bossFoe = e; beginArrival(e, s); }
  }

  function release(dt) {
    const active = foes.length;
    nextGroup -= dt; sinceT += dt;
    if (queue.length && (nextGroup <= 0 || (active + trickle.length <= 2 + wave * 0.15 && waveT > 2 && sinceT >= queue[0].least))) {
      const g = queue[0];
      if (active + trickle.length + g.units.length <= ACTIVE_CAP || active + trickle.length === 0) {
        queue.shift();
        const spawnAt = pickSpawn(g.kind);
        // A pincer splits over two entrances.
        const other = g.template === 'pincer' ? pickSpawn(rng.pick(['sluice', 'gantry', 'kiln'])) : spawnAt;
        g.units.forEach((type, i) => trickle.push({ type, spawn: i % 2 ? other : spawnAt, side: ((i % 3) - 1) * 0.85 }));
        // The Saint has its own arrival.
        if (!g.units.includes('saint')) for (const s of new Set([spawnAt, other])) if (s.name) events.emit('horde:gate', { name: s.name, pos: s.pos });
        nextGroup = queue[0]?.delay ?? 0; sinceT = 0;
      }
    }
    trickleT -= dt;
    if (trickle.length && trickleT <= 0 && active < ACTIVE_CAP) { spawn(trickle.shift()); trickleT = 0.5; }
  }

  function hazards(dt) {
    const r = plan.rules;
    if (r.surgeEvery && (surgeT -= dt) <= 0) {
      surgeT = r.surgeEvery;
      note('Surge', 'The sea hits your defences', 'warn');
      S.render.addShake?.(0.35, 1.1);
      S.audio.play?.('impact_water', { gain: 1.4 });
      for (const f of forts.slots) if (f.alive && f.pos.y < 0.5) forts.damage(f, f.maxHp * 0.07, null);
    }
    if (r.strikeEvery && strike.t < 0 && (strikeT -= dt) <= 0) {
      strikeT = r.strikeEvery * rng.range(0.8, 1.25);
      const mark = rng() < 0.6 || !foes.length ? playerPos() : foePos(rng.pick(foes));
      strike.pos.set(mark.x + rng.range(-2.5, 2.5), 0, mark.z + rng.range(-2.5, 2.5));
      strike.pos.y = S.world?.heightAt?.(strike.pos.x, strike.pos.z) ?? 0;
      strike.t = 1.7;
      ring.position.copy(strike.pos).setY(strike.pos.y + 0.05);
    }
    if (strike.t >= 0) {
      strike.t -= dt;
      const k = 1 - Math.max(0, strike.t) / 1.7;
      ring.scale.setScalar(3.2 * (1.7 - 0.7 * k));
      ring.material.opacity = 0.25 + 0.75 * k;
      if (strike.t < 0) {
        ring.material.opacity = 0;
        const p = playerPos(), d = Math.hypot(p.x - strike.pos.x, p.z - strike.pos.z);
        forts.bolt(_w.copy(strike.pos).setY(strike.pos.y + 26), strike.pos);
        events.emit('strike', { pos: strike.pos });
        S.audio.play?.('thunder', { pos: strike.pos, gain: 1.6 });
        S.render.pulse?.({ kind: 'explosion', strength: 0.6, dur: 0.3 });
        burst(strike.pos, 3.4, 240, 'storm');
        if (d < 3.2 && phase === 'combat') S.player.damage?.(32, strike.pos.clone());
      }
    }
  }

  function clearWave() {
    const n = clearPay(wave);
    if (plan.boss) stats.bosses++;
    setPhase('clear');
    const goal = wave === GOAL_WAVE;
    timer = goal ? GOAL_S : CLEAR_S;
    pay(n, `Wave ${wave} cleared`);
    events.emit('wave:clear', { wave, pay: n, boss: plan.boss, goal });
    ring.material.opacity = 0; strike.t = -1;
    const record = keepBest();
    if (goal) summary = sumUp(wave, record);
  }

  /** The goal is held: the run waits here until holdOn() or toMenu(). */
  function win() {
    events.emit('game:won', summary);
    if (S.hud?.stub) offer();
  }

  function offer() {
    choices = perks.offer(3);
    rerolls = 0;
    events.emit('perk:offer', { choices });
    // Without a HUD nobody can choose, so take the first one.
    if (S.hud?.stub) api.choosePerk(0);
  }

  // ---------------------------------------------------------------- down, over, restart
  function goDown() {
    if (phase === 'down' || phase === 'over' || phase === 'menu') return;
    if (phase !== 'combat') { revive(0.5); return; }
    downs++; stats.downs++;
    autoUp = perks.catchDown();
    bleed = bleedMax = autoUp ? 1.6 : Math.max(6, 13 - 1.5 * downs) * perks.downScale;
    setPhase('down');
    S.audio.duck?.(0.4, bleedMax);
  }
  function revive(frac = 0.4) {
    const p = S.player;
    if (!p) return;
    if (!p.stub && p.revive) p.revive(frac * maxHp());
    if (!(p.hp > 0)) p.hp = frac * maxHp();
  }
  function getUp(pos) {
    revive(0.4);
    setPhase('combat');
    if (api.boss) S.audio.music?.('boss');
    events.emit('down:end', { revived: true });
    if (pos) perks.run('revive', pos);
  }

  function keepBest() {
    const run = { wave: phase === 'clear' ? wave : wave - 1, kills: stats.kills, earned: stats.earned, time: Math.floor(stats.time) };
    const was = best;
    best = saveBest(run, best);
    return best !== was;
  }
  const sumUp = (cleared, record) => ({
    wave, cleared, goal: cleared >= GOAL_WAVE, record: record && cleared > 0, best, stats: { ...stats, byType: { ...stats.byType } },
    perks: perks.list.map((p) => p.def), accuracy: stats.shots ? Math.min(1, stats.hits / stats.shots) : null,
  });
  function gameOver() {
    summary = sumUp(wave - 1, keepBest());
    setPhase('over');
    closePrompt();
    // The screen is black by now; the hall behind the result belongs to the fallen player alone.
    later(OVER_BLACK, () => { S.enemies.clear?.(); S.vfx.clear?.(); });
    events.emit('down:end', { revived: false });
    events.emit('game:over', summary);
  }

  /** Puts every system back to its first frame. Nothing is rebuilt, so nothing leaks between runs. */
  function resetRun() {
    timers.length = 0; queue = []; trickle = []; choices = [];
    endArrival(); safeT = 0; S.player.safe = false;
    S.enemies.clear?.();
    forts.reset(); perks.reset();
    foes.length = 0; paid = new WeakSet(); lastHit = null; bossFoe = null;
    closePrompt();
    strike.t = -1; ring.material.opacity = 0;
    if (slowT > 0) { slowT = 0; ctx.time.scale = 1; }
    wave = 0; alloy = 0; downs = 0; hone = 0; temper = 0; lastSel = 0; summary = null; plan = null; cover = false;
    stats = freshStats();
    const st = S.world?.playerStart;
    S.player.reset?.(st?.pos, st?.yaw);
    S.weapons.reset?.();
    S.vfx.clear?.();
    S.render.setGrade?.({ haze: 1, fog: { color: AIR } });
  }

  // ---------------------------------------------------------------- events from the fight
  on('kill', (p = {}) => {
    const e = p.enemy || p.e || p.target;
    if (!e || paid.has(e) || phase === 'menu' || phase === 'over') return;
    paid.add(e);
    const type = p.type || e.type, base = FOES[type]?.alloy || 10, pos = (p.pos || p.point || foePos(e) || playerPos()).clone();
    const byPlayer = depth === 0 && p.source !== 'horde';
    const execution = !!(p.execution || p.weapon === 'splitter' || p.weapon === 'melee'), banked = (byPlayer && p.banked) || 0;
    stats.kills++;
    stats.byType[type] = (stats.byType[type] || 0) + 1;
    if (execution) stats.executions++;
    const gain = Math.max(1, Math.round(base * payScale(wave) * (execution ? 1.5 : 1)));
    pay(gain, execution ? 'Execution' : FOES[type]?.label);
    if (banked > 0) { stats.hotKills++; pay(hotPayFor(type, plan?.rules), 'Hot kill'); }
    perks.run('kill', {
      enemy: e, type, pos, execution, banked, pay: gain, byPlayer, distance: pos.distanceTo(playerPos()),
      weak: byPlayer && !!(p.weak || /vent|core|weak|head|seam/.test(p.part || '')),
    });
    if (plan?.rules.burst) {
      later(0.45, () => {
        burst(pos, 2.8, 55, 'kiln');
        if (pos.distanceTo(playerPos()) < 2.6 && phase === 'combat') S.player.damage?.(14, pos);
      });
    }
    // The player has to earn it: a turret or snare finishing something off does not count.
    if (phase === 'down' && !autoUp && p.weapon !== 'turret' && p.weapon !== 'snare') getUp(pos);
  });
  on('hit', (p = {}) => {
    const e = p.enemy || p.e || p.target;
    if (depth > 0 || p.source === 'horde' || !e || foeDead(e) || !foePos(e)) return;
    lastHit = e;
    stats.hits++;
    const damage = p.damage ?? p.hit?.damage ?? 0;
    perks.run('hit', { enemy: e, pos: (p.point || p.hit?.point || foePos(e)).clone(), damage });
    const more = 0.1 * hone + temper;
    if (more && damage) hurt(e, damage * more, 'hone');
  });
  on('shot', (p) => { if (!p || p.source === undefined || p.source === 'player' || p.source === S.player) stats.shots++; });
  on('vent:cold', ({ from = 0 } = {}) => { if (from >= RED_LINE && (phase === 'combat' || phase === 'down')) perks.run('cold'); });
  on('player:damage', (p = {}) => {
    const from = p.from || p.source, enemy = from && from.hp !== undefined ? from : null;
    const at = enemy ? foePos(enemy) : from?.isVector3 ? from : null;
    perks.run('struck', { enemy, distance: at ? at.distanceTo(playerPos()) : Infinity });
  });
  on('player:down', goDown);
  on('cover:enter', () => { cover = true; });
  on('cover:exit', () => { cover = false; });

  // ---------------------------------------------------------------- frame
  let countT = 0;
  function update(dt) {
    const raw = ctx.time.raw;
    press.update(dt);
    if (phase === 'menu') return;
    for (let i = timers.length - 1; i >= 0; i--) if ((timers[i].t -= dt) <= 0) timers.splice(i, 1)[0].fn();
    if (slowT > 0 && (slowT -= raw) <= 0) ctx.time.scale = 1;
    alive();
    forts.update(dt, foes);
    if (phase === 'over') return;
    if (safeT > 0 && (safeT -= raw) <= 0) S.player.safe = false;
    if (arrival.enemy) { watchArrival(raw); return; }
    if (!api.untimed) stats.time += dt;
    interact(raw);
    perks.run('tick', dt);

    if (phase === 'build') {
      if (!api.untimed) timer -= dt;
      // The press that chose a menu item must not also skip the build it opened.
      if ((openT += dt) > 0.4 && S.input.pressed?.('skip')) timer = 0;
      const s = Math.ceil(timer);
      if (s !== countT && s <= 5 && s > 0) S.audio.play?.('ui_hover');
      countT = s;
      if (timer <= 0) beginCombat();
    } else if (phase === 'clear') {
      if (timer > 0 && (timer -= dt) <= 0) { if (wave === GOAL_WAVE) win(); else offer(); }
    } else {
      waveT += dt;
      release(dt);
      alive(); // Count whoever just walked in, or a lone last arrival would clear the wave.
      hazards(dt);
      if (phase === 'down') {
        bleed -= dt;
        if (bleed <= 0) { if (autoUp) getUp(null); else gameOver(); }
      } else if (S.player && !S.player.stub && S.player.hp <= 0) goDown();
      if ((phase === 'combat') && !queue.length && !trickle.length && !foes.length && waveT > 1.5) clearWave();
      else if (phase === 'down' && !queue.length && !trickle.length && !foes.length) { getUp(null); clearWave(); }
    }
  }

  const api = {
    get phase() { return phase; },
    get wave() { return wave; },
    get alloy() { return alloy; },
    get timer() { return Math.max(0, timer); },
    get untimed() { return phase === 'build' && wave === 1; },
    get remaining() { return foes.length + trickle.length + queue.reduce((n, g) => n + g.units.length, 0); },
    get total() { return plan?.total || 0; },
    get rules() { return plan?.rules || rulesFor(1); },
    get next() { return plan; },
    get boss() { return bossFoe && !foeDead(bossFoe) ? bossFoe : null; },
    get arrival() { return arrival.enemy ? arrival : null; },
    get bleed() { return bleed / bleedMax; },
    get bleedLeft() { return Math.max(0, bleed); },
    /** True while an empty mounting plate and the Alloy for the cheapest defence are both at hand. */
    get canBuild() { return forts.slots.some((f) => f.state === 'empty') && FORT_TYPES.some((t) => perks.price(FORTS[t].cost[0]) <= alloy); },
    get canSelfRevive() { return !autoUp; },
    get choices() { return choices; },
    get rerollCost() { return 100 + rerolls * 100; },
    /** False once every perk left to take is already on offer. */
    get canReroll() { return choices.length > 0 && perks.left(choices.map((c) => c.id)) > 0; },
    get stats() { return stats; },
    get best() { return best; },
    get summary() { return summary; },
    get forts() { return forts.slots; },
    get hone() { return hone; },
    prompt, perks, press, group, GOAL: GOAL_WAVE, FORTS, isBossWave,

    start() {
      resetRun();
      phase = 'menu';
      alloy = START_ALLOY;
      beginBuild();
    },
    skip() { if (phase === 'build') timer = 0; },
    toMenu() { resetRun(); setPhase('menu'); },
    /** Carries on past the goal, from the victory screen. */
    holdOn() { if (phase === 'clear' && wave === GOAL_WAVE && timer <= 0 && !choices.length) offer(); },
    /** Free placement for tests and scripts; play goes through the prompt, which charges for it. */
    buildFort(spot, type) {
      const f = typeof spot === 'number' ? forts.slots[spot] : forts.slots.find((s) => s === spot || s.spot === spot);
      return !!f && forts.build(f, type);
    },
    choosePerk(i) {
      const def = choices[i];
      if (!def) return false;
      choices = [];
      perks.add(def.id);
      events.emit('perk:taken', def);
      beginBuild();
      return true;
    },
    reroll() {
      const cost = api.rerollCost;
      if (!api.canReroll || cost > alloy) return false;
      const next = perks.offer(3, choices.map((c) => c.id));
      pay(-cost, 'New offer');
      rerolls++;
      choices = next;
      events.emit('perk:offer', { choices });
      return true;
    },
    /** For enemy targeting: the decoy bell that owns this position, or null. */
    lureAt: (pos) => forts.lureAt(pos),
    /** Enemy carrying the Passing Brand, or null. */
    marked: () => perks.marked(),
    fortSystem: forts,
    update,
    dispose() {
      off.forEach((f) => f());
      removeEventListener('wheel', onWheel);
      removeEventListener('keydown', onPress); removeEventListener('mousedown', onPress);
      if (pressed) input.pressed = pressed;
      forts.dispose(); press.dispose(); palette.dispose();
      ring.geometry.dispose(); ring.material.dispose();
      group.removeFromParent();
    },
  };
  return api;
}
