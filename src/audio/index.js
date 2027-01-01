/**
 * CINDERWAKE audio. Guns, impacts, blasts and steps are mixed at load from CC0 recordings (samples.js, recorded.js) with
 * layers of our own; the rest, the score included, is synthesised (kit.js, sounds.js, music.js). engine.js mixes it live.
 * If a recording does not load, the synthesised version of the sound is used. Nothing here holds up boot.
 *
 * API
 *   play(name, { pos, gain = 1, rate = 1, follow, fade, delay, own }) -> handle { playing, stop(fade), level(g) } or null.
 *       pos is copied. follow is a Vector3 that is read every frame. No pos means "at the listener".
 *       own marks the player's own gun: heard unplaced and uncompressed, with a tail, while the rest steps back.
 *       Names are the keys of SOUNDS in sounds.js and RECORDED in recorded.js; common short spellings are in ALIASES.
 *   music('menu'|'build'|'combat'|'intense'|'boss'|'clear'|'down')   changes on the next beat
 *   duck(n, dur)      n up to 1 is the share of level removed, above 1 is decibels; dur in seconds
 *   footstep(surface, pos, gain)   surface is stone, metal, grate, water, wood, ceramic; anything else sounds as stone
 *   setVolume(bus, v) bus is master, music, ui, weapons, impacts, enemies, foley or ambience
 *   ready             promise, resolved when every sound is rendered. Sounds become playable one by one before that.
 *
 * Events handled here. Do NOT also call play() for these:
 *   shot            weapon report, near and far, chosen from payload.weapon or the enemy type in payload.source.
 *                   Also a spent rivet for the player, and a near miss when an enemy slug passes the listener
 *   explosion       explosion, plus a duck scaled by distance
 *   hit             impact on payload.surface if given, otherwise ceramic impact or crack by damage; enemy hurt voice
 *   kill            shatter sized by enemy type, and its death voice
 *   melee           splitter
 *   player:damage   hurt                     player:down    down, music 'down', muffled world
 *   vent:start      vent_open, and vent_steam for as long as the vent is open, thinning as weapons.hud.heat falls
 *   vent:end        stops the steam, vent_close              vent:cold      vent_cold
 *   overheat        the gun locking (gunheat.js). heat_sizzle follows weapons.hud.banked while the gun rests
 *   cover:enter     cover_slam
 *   wave:start      wave_start, music 'combat' or 'boss'     wave:clear   wave_clear, music 'clear'
 *   phase           music, from the phase name               fort:built   ui_build
 *   game:over       music 'down'            down:end       if revived, the music from before the fall
 * Also automatic: ambience, low-health heartbeat, idle enemy voices from enemies.list, combat to intense by threat.
 * Call play() yourself for: footsteps, roll, vault, dry_click, weapon_swap, flask_throw, flask_bounce, impacts on the
 * world, bellows_gout, lantern_veil, saint_slam, saint_pour, saint_voice, ui_*, thunder with lightning.
 * If a caller does double an event, the copy is dropped when it lands within 22 ms and 2 m.
 */
import { SR, clamp, db, createMixer, createVoices, renderSounds, renderImpulses } from './engine.js';
import { createScore, renderInstruments, STATES } from './music.js';
import { createLibrary } from './samples.js';
import { createGunHeat } from './gunheat.js';

const KIND = {
  shard: { size: 's', gap: [2.2, 5] }, potter: { size: 'm', gap: [3, 7] }, bellows: { size: 'l', gap: [3.5, 6] },
  lantern: { size: 'm', gap: [4, 8] }, saint: { size: 'l', gap: [6, 11] },
};
const kindOf = (e) => {
  const s = String(e?.type ?? e?.kind ?? e ?? '').toLowerCase();
  return Object.keys(KIND).find((k) => s.includes(k)) || null;
};
const isPoint = (p) => p && typeof p.x === 'number' && typeof p.z === 'number';
/** Payloads come from several systems, so look for a position under any sensible name. */
const pointOf = (p) => {
  if (!p) return null;
  if (isPoint(p)) return p;
  for (const k of ['point', 'pos', 'position', 'origin', 'muzzle', 'from', 'a']) if (isPoint(p[k])) return p[k];
  for (const k of ['enemy', 'target', 'e', 'source']) if (p[k] && typeof p[k] === 'object') { const q = pointOf(p[k]); if (q) return q; }
  return null;
};

export async function create(ctx) {
  const ac = new AudioContext({ sampleRate: SR, latencyHint: 'interactive' });
  const { THREE, events } = ctx;
  const bank = {}, instruments = {};
  const fwd = new THREE.Vector3(), up = new THREE.Vector3(), eye = new THREE.Vector3();
  const rayO = new THREE.Vector3(), rayD = new THREE.Vector3();
  let rayHit = null, mixer = null, voices = null, score = null, wanted = null, base = null, disposed = false;
  let beforeDown = 'combat', bedOn = false, muffled = false, threat = 0, heart = 0, maxHp = 0, paused = false;
  const next = { drip: 2, creak: 6, thunder: 9, voice: 1.5 };
  const hurtAt = new WeakMap();

  // ------------------------------------------------------------ autoplay rules

  const wake = () => { if (ac.state === 'suspended' && !document.hidden) ac.resume().catch(() => {}); };
  const GESTURES = ['pointerdown', 'keydown', 'touchend'];
  for (const g of GESTURES) addEventListener(g, wake, { passive: true });
  const visibility = () => {
    if (document.hidden) { if (ac.state === 'running') ac.suspend().catch(() => {}); } else if (navigator.userActivation?.hasBeenActive) wake();
  };
  document.addEventListener('visibilitychange', visibility);
  /** Nothing is queued while the context sleeps, or it would all sound at once on the first click. */
  const awake = () => voices && ac.state === 'running';

  // ------------------------------------------------------------ loading, off the main thread for the most part

  const env = {
    rate: () => (ctx.time.scale < 0.95 ? 0.65 + 0.35 * ctx.time.scale : 1),
    raycast(ear, pos, d) {
      const cast = ctx.systems.physics?.raycast;
      if (!cast) return false;
      rayO.set(ear.x, ear.y, ear.z);
      rayD.set(pos.x - ear.x, pos.y - ear.y, pos.z - ear.z).divideScalar(d);
      const h = ctx.systems.physics.raycast(rayO, rayD, d, 1, null, rayHit);
      if (!h) return false;
      rayHit = h;
      return (h.dist ?? h.point.distanceTo(rayO)) < d - 0.6;
    },
  };
  const ready = (async () => {
    const t0 = performance.now();
    const lib = createLibrary();
    const irs = await renderImpulses();
    if (disposed) return;
    mixer = createMixer(ac, irs);
    voices = createVoices(mixer, bank, env);
    api.mixer = mixer;
    api.voices = voices;
    applyVolumes();
    const sounds = renderSounds(bank, lib);
    score = createScore(ac, instruments, mixer.buses.music.input);
    api.score = score;
    await Promise.all([sounds, renderInstruments(instruments)]);
    lib.release();
    api.missing = lib.failed;
    api.loadMs = Math.round(performance.now() - t0);
  })();
  ready.catch((e) => console.error('audio render:', e));

  // ------------------------------------------------------------ API

  const volume = { master: 0.9, music: 1, ui: 1, weapons: 1, impacts: 1, enemies: 1, foley: 1, ambience: 1 };
  function applyVolumes() {
    if (!mixer) return;
    const set = (node, v) => node.gain.setTargetAtTime(v * v, ac.currentTime, 0.03);
    for (const [k, v] of Object.entries(volume)) set(k === 'master' ? mixer.master : mixer.buses[k].volume, v);
    set(mixer.buses.gun.volume, volume.weapons);
  }

  function play(name, o) {
    return awake() ? voices.play(name, o) : null;
  }

  function duck(n = 0.5, dur = 0.4) {
    if (!awake()) return;
    const t = ac.currentTime, keep = n <= 1 ? 1 - clamp(n, 0, 0.98) : db(-n);
    for (const b of Object.values(mixer.buses)) {
      if (!b.o.duck) continue;
      const g = b.duck.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(keep ** b.o.duck, t, 0.012);
      g.setTargetAtTime(1, t + dur, 0.09 + dur * 0.35);
    }
  }

  function music(state) {
    if (!STATES[state]) { console.warn(`audio: no music state "${state}"`); return; }
    if (state === 'down' && base && base !== 'down') beforeDown = base;
    base = wanted = state;
    muffle(state === 'down');
  }

  /** The world closes in when the player goes down. */
  function muffle(on) {
    if (on === muffled || !mixer) return;
    muffled = on;
    mixer.muffle.frequency.setTargetAtTime(on ? 620 : 20000, ac.currentTime, on ? 0.25 : 0.5);
  }

  const footstep = (surface, pos, gain = 1) => play(bank[`step_${surface}`] ? `step_${surface}` : 'step_stone', { pos, gain });

  // ------------------------------------------------------------ events

  const earDistance = (p) => (p ? eye.distanceTo(p) : 0);
  const crackBy = (dmg) => (dmg >= 160 ? 'ceramic_crack_l' : dmg >= 70 ? 'ceramic_crack_m' : dmg >= 34 ? 'ceramic_crack_s' : 'impact_ceramic');

  const SLUG = 70; // m/s, the usual speed of an enemy slug
  /** An enemy slug that will pass within 1.6 m of the ear is heard going by. */
  function passBy(from, dir) {
    if (!from || !isPoint(dir)) return;
    const along = (eye.x - from.x) * dir.x + (eye.y - from.y) * dir.y + (eye.z - from.z) * dir.z;
    if (along < 4 || along > 60) return;
    const at = { x: from.x + dir.x * along, y: from.y + dir.y * along, z: from.z + dir.z * along };
    if (eye.distanceTo(at) < 1.6 && !env.raycast(at, from, along)) play('near_miss', { pos: at, delay: along / SLUG });
  }

  const gunHeat = createGunHeat({ play, now: () => ac.currentTime, weapons: () => ctx.systems.weapons, body: () => ctx.systems.player?.pos });

  const on = {
    shot(p) {
      const foe = kindOf(p?.enemy ?? p?.source ?? p?.owner), pos = pointOf(p);
      const w = String(p?.weapon?.name ?? p?.weapon?.id ?? p?.weapon ?? p?.name ?? '').toLowerCase();
      if (foe || w.includes('potter') || p?.source === 'enemy') {
        play(foe === 'bellows' || foe === 'saint' ? 'heavy_shot' : 'potter_shot', { pos });
        passBy(pos, p?.dir);
        return;
      }
      const own = p?.source === 'player' || p?.source === ctx.systems.player;
      if (own) gunHeat.fired();
      play(w.includes('hull') ? 'hullgate' : /deep|long/.test(w) ? 'deepline' : 'tidebreaker', { pos, own });
      // The Tidebreaker throws its spent rivets clear; some are heard landing.
      if (own && pos && w.includes('tide') && Math.random() < 0.45) {
        const at = { x: pos.x + Math.random() - 0.5, y: pos.y - 1.3, z: pos.z + Math.random() - 0.5 };
        play('shell', { pos: at, delay: 0.38 + Math.random() * 0.2 });
      }
    },
    explosion(p) {
      const pos = pointOf(p);
      play('explosion', { pos });
      const near = clamp(1 - earDistance(pos) / 34, 0, 1);
      if (near > 0.05) duck(0.75 * near, 0.25 + 0.35 * near);
    },
    hit(p) {
      const pos = pointOf(p), surface = typeof p?.surface === 'string' ? p.surface : null;
      const target = p?.enemy ?? p?.target;
      if (target === ctx.systems.player || target === 'player' || surface === 'suit') return;
      if (surface && surface !== 'ceramic') { play(bank[`impact_${surface}`] ? `impact_${surface}` : 'impact_stone', { pos }); return; }
      play(crackBy(p?.damage ?? 20), { pos });
      const kind = kindOf(target);
      if (!kind || typeof target !== 'object') return;
      if (ac.currentTime - (hurtAt.get(target) ?? -9) > (kind === 'saint' ? 4 : 1.1) && Math.random() < 0.4) {
        hurtAt.set(target, ac.currentTime);
        play(`${kind}_hurt`, { pos });
      }
    },
    kill(p) {
      const kind = kindOf(p?.enemy ?? p?.target ?? p?.e ?? p?.type ?? p) || 'potter', pos = pointOf(p);
      play(`ceramic_shatter_${KIND[kind].size}`, { pos });
      play(`${kind}_death`, { pos });
      if (kind === 'saint') duck(0.6, 1.4);
    },
    melee: (p) => play('splitter', { pos: pointOf(p) }),
    'player:damage': (p) => play('hurt', { gain: clamp(0.6 + (p?.amount ?? p?.damage ?? 20) / 60, 0.6, 1.1) }),
    'player:down'() { play('down'); music('down'); },
    'vent:start': (p) => gunHeat.start(p),
    'vent:end': (p) => gunHeat.end(p),
    'vent:cold': (p) => gunHeat.cold(p),
    overheat: (p) => gunHeat.locked(p),
    'cover:enter': (p) => play('cover_slam', { pos: pointOf(p) }),
    'wave:start'(p) {
      const wave = p?.wave ?? p?.n ?? (typeof p === 'number' ? p : ctx.systems.horde?.wave) ?? 1;
      play('wave_start');
      music(p?.boss || (wave > 0 && wave % 5 === 0) ? 'boss' : 'combat');
    },
    'wave:clear'() { play('wave_clear'); music('clear'); },
    phase(p) {
      const s = String(p?.phase ?? p?.to ?? p?.name ?? p ?? '').toLowerCase();
      if (/menu|title/.test(s)) music('menu');
      else if (/build|prep|fort|break|shop/.test(s)) music('build');
      else if (/boss/.test(s)) music('boss');
      else if (/over|dead|down|defeat/.test(s)) music('down');
      else if (/combat|wave|fight|assault/.test(s) && base !== 'boss') music('combat');
    },
    'fort:built': () => play('ui_build'),
    'game:over': () => music('down'),
    'down:end'(p) { if (p?.revived && base === 'down') music(beforeDown); },
  };
  const offs = Object.entries(on).map(([name, fn]) => events.on(name, fn));

  // ------------------------------------------------------------ the place, and the player's condition

  const around = (r, y) => ({ x: eye.x + (Math.random() * 2 - 1) * r, y, z: eye.z + (Math.random() * 2 - 1) * r });

  function startBeds() {
    if (bedOn || !['rain_loop', 'rain_iron_loop', 'sea_loop', 'furnace_loop'].every((n) => bank[n]?.takes.length)) return;
    bedOn = true;
    const fade = 2.5;
    play('rain_loop', { fade });
    play('rain_iron_loop', { fade, pos: { x: -15, y: 7, z: 4 } });
    play('rain_iron_loop', { fade, rate: 0.93, pos: { x: 15, y: 7, z: -6 } });
    play('sea_loop', { fade, pos: { x: 0, y: 1, z: -34 } });
    play('furnace_loop', { fade, pos: { x: 0, y: 1.4, z: 0 } });
    const kilns = (ctx.systems.world?.spawns || []).filter((s) => s.kind === 'kiln' && isPoint(s.pos)).slice(0, 2);
    kilns.forEach((s, i) => play('furnace_loop', { fade, gain: 0.7, rate: 0.9 + 0.17 * i, pos: s.pos }));
  }

  function placeLife(dt) {
    if ((next.drip -= dt) < 0) { next.drip = 0.5 + Math.random() * 2.2; play('drip', { pos: around(11, 0.1) }); }
    if ((next.creak -= dt) < 0) { next.creak = 9 + Math.random() * 16; play('creak', { pos: around(18, 9) }); }
    if ((next.thunder -= dt) < 0) {
      next.thunder = 22 + Math.random() * 34;
      play('thunder', { pos: { x: eye.x + (Math.random() * 2 - 1) * 70, y: 40, z: -80 }, gain: 0.6 + Math.random() * 0.5 });
    }
  }

  function enemyVoices(dt) {
    const list = ctx.systems.enemies?.list;
    if (!Array.isArray(list) || !list.length || (next.voice -= dt) > 0) return;
    const e = list[Math.floor(Math.random() * list.length)], kind = kindOf(e), pos = pointOf(e);
    next.voice = 0.8 + (Math.random() * 3.4) / Math.sqrt(list.length);
    if (!kind || !pos || e.dead || e.hp <= 0 || earDistance(pos) > 40) return;
    const [lo, hi] = KIND[kind].gap;
    if (ac.currentTime < (e.audioNext ?? 0)) return;
    e.audioNext = ac.currentTime + lo + Math.random() * (hi - lo);
    play(`${kind}_voice`, { pos });
  }

  function condition(dt) {
    const p = ctx.systems.player, hp = typeof p?.hp === 'number' ? p.hp : null;
    let share = 1;
    if (hp !== null) {
      maxHp = p.maxHp ?? Math.max(maxHp, hp);
      share = maxHp > 0 ? hp / maxHp : 1;
      if (share > 0 && share < 0.35) {
        heart -= dt;
        if (heart <= 0) { heart = 0.62 + share * 1.1; play('heartbeat', { gain: 1.15 - share * 1.4 }); }
      } else heart = 0;
    }
    // Pressure rises quickly and falls slowly, so the score does not flap.
    if (base === 'combat') {
      const n = ctx.systems.enemies?.list?.length || 0, hot = n >= 8 || share < 0.35;
      threat = clamp(threat + (hot ? dt / 2 : -dt / 7), 0, 1);
      wanted = threat > 0.95 ? 'intense' : threat < 0.05 ? 'combat' : wanted;
    } else threat = 0;
  }

  // The score runs on its own timer, so a slow frame cannot starve it.
  const timer = setInterval(() => {
    if (!score || ac.state !== 'running') return;
    if (wanted && wanted !== score.state) score.set(wanted);
    score.schedule(ac.currentTime + 0.32);
    const p = !!ctx.loop?.paused;
    if (p !== paused) {
      paused = p;
      mixer.muffle.frequency.setTargetAtTime(p ? 480 : muffled ? 620 : 20000, ac.currentTime, 0.12);
    }
  }, 90);

  const api = {
    play, music, duck, footstep, ready, bank, instruments, context: ac,
    setVolume(bus, v) {
      if (!(bus in volume)) return;
      volume[bus] = clamp(v, 0, 1.2);
      applyVolumes();
    },
    get state() { return score?.state ?? null; },
    lateUpdate() {
      const { matrixWorld: m, position } = ctx.camera;
      if (ctx.camera.parent) eye.setFromMatrixPosition(m); else eye.copy(position);
      if (!awake()) return;
      const e = m.elements, dt = ctx.time.raw;
      fwd.set(-e[8], -e[9], -e[10]).normalize();
      up.set(e[4], e[5], e[6]).normalize();
      voices.listen(eye, fwd, up);
      voices.update();
      if (base === null && typeof ctx.systems.horde?.phase === 'string') on.phase(ctx.systems.horde.phase);
      startBeds();
      placeLife(dt);
      enemyVoices(dt);
      condition(dt);
      gunHeat.update();
    },
    dispose() {
      disposed = true;
      clearInterval(timer);
      offs.forEach((f) => f());
      for (const g of GESTURES) removeEventListener(g, wake);
      document.removeEventListener('visibilitychange', visibility);
      ac.close().catch(() => {});
    },
  };
  return api;
}
