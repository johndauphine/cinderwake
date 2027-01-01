/**
 * Playback: sound bank, mixer graph and voices. Works on a live AudioContext and, for the lab, on an
 * OfflineAudioContext, so the finished mix can be measured without speakers.
 */
import { Kit, SR, finish, loudness, impulse } from './kit.js';
import { SOUNDS, ALIASES } from './sounds.js';
import { RECORDED } from './recorded.js';

export const MAX_VOICES = 48;
const MAX_HRTF = 14;
const HDR_WINDOW = 30;   // dB below the loudest recent sound at which a new one is not worth a voice
const HDR_FALL = 16;     // dB per second
const db = (v) => 10 ** (v / 20);
const toDb = (v) => 20 * Math.log10(Math.max(v, 1e-6));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** At most n renders at a time. The highest priority waiting goes next, so the guns overtake once their files are in. */
function limiter(n) {
  const waiting = [];
  return async (pri, job) => {
    if (n > 0) n--;
    else {
      await new Promise((go) => {
        const i = waiting.findIndex((w) => w.pri < pri);
        waiting.splice(i < 0 ? waiting.length : i, 0, { pri, go });
      });
    }
    try { return await job(); } finally { if (waiting.length) waiting.shift().go(); else n++; }
  };
}

/** Renders every variation of a table of definitions into `bank`, most important first. */
export async function renderBank(defs, bank, { onItem, lib, recorded = {} } = {}) {
  const slot = limiter(6);
  const entries = Object.entries(defs).sort((a, b) => (b[1].pri || 0) - (a[1].pri || 0));
  for (const [name, def] of entries) bank[name] = { name, def, takes: [], used: [] };
  await Promise.all(entries.map(async ([name, plain]) => {
    const rec = recorded[name];
    const def = rec && lib && await lib.ready(rec.need) ? { ...plain, ...rec } : plain;
    bank[name].def = def;
    if (!def.make) return;
    await Promise.all(Array.from({ length: def.n || 1 }, (_, i) => slot(def.pri || 0, async () => {
      const k = new Kit({ dur: def.dur, ch: def.ch || 1, seed: hash(name) + i * 7919, lib });
      def.make(k, i);
      const buffer = finish(await k.render(), { loop: def.loop, dense: def.dense });
      const lk = loudness(buffer);
      // Gain that puts this take at its designed level; never above unity, so one voice cannot clip.
      const take = { buffer, lk, gain: def.level === undefined ? 1 : Math.min(1, db(def.level - lk)) };
      bank[name].takes.push(take);
      onItem?.(name, i, take);
    })));
  }));
  return bank;
}

/** Synthesised definitions, plus names that exist only as recordings: those borrow a relative or stay silent. */
const DEFS = { ...SOUNDS };
for (const [name, r] of Object.entries(RECORDED)) if (!DEFS[name]) DEFS[name] = r.from ? { ...SOUNDS[r.from] } : { bus: r.bus, pri: r.pri, ref: r.ref };

export const renderSounds = (bank, lib) => renderBank(DEFS, bank, { lib, recorded: RECORDED });
export const renderImpulses = async () => ({ hall: await impulse('hall'), outdoor: await impulse('outdoor') });

// ---------------------------------------------------------------- mixer

/** Chrome adds make-up gain to DynamicsCompressor; `trim` takes it back out so quiet signals pass at unity. */
function compressor(ac, { threshold, ratio, knee, attack, release }) {
  const c = ac.createDynamicsCompressor(), trim = ac.createGain();
  c.threshold.value = threshold;
  c.ratio.value = ratio;
  c.knee.value = knee;
  c.attack.value = attack;
  c.release.value = release;
  trim.gain.value = db(0.6 * (threshold + knee / 2) * (1 - 1 / ratio));
  c.connect(trim);
  return [c, trim];
}

/**
 * duck: share of duck() that applies. bed: share of the loudness-window dip. side: dB given up for a moment under each
 * of the player's own shots. The gun bus has no compressor, so nothing rounds off its attack.
 */
const BUSES = {
  gun: { duck: 0.1, bed: 0 },
  weapons: { comp: { threshold: -13, ratio: 2.5, knee: 8, attack: 0.006, release: 0.14 }, duck: 0.25, bed: 0, side: 2 },
  impacts: { comp: { threshold: -16, ratio: 3, knee: 8, attack: 0.004, release: 0.12 }, duck: 0.5, bed: 0, side: 3 },
  enemies: { comp: { threshold: -18, ratio: 2.5, knee: 10, attack: 0.01, release: 0.2 }, duck: 0.6, bed: 0.3, side: 4 },
  foley: { comp: { threshold: -18, ratio: 3, knee: 10, attack: 0.008, release: 0.15 }, duck: 0.8, bed: 0.6, side: 5 },
  ambience: { duck: 1, bed: 1, side: 6 },
  music: { duck: 0.8, bed: 0.45, side: 3 },
  ui: { duck: 0, bed: 0 },
};

/** Transparent to about -2 dBFS, then bends so nothing leaves above -0.3 dBFS. */
function safetyCurve() {
  const c = new Float32Array(4097);
  for (let i = 0; i < c.length; i++) {
    const x = (i / 2048 - 1) * 2, a = Math.abs(x), k = 0.79;
    c[i] = Math.sign(x) * (a < k ? a : k + (0.966 - k) * Math.tanh((a - k) / (0.966 - k)));
  }
  return c;
}

export function createMixer(ac, irs) {
  const gain = (v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; };
  const master = gain(), world = gain(), muffle = ac.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = 20000;
  world.connect(muffle).connect(master);
  const [lim, limTrim] = compressor(ac, { threshold: -1.5, ratio: 20, knee: 0, attack: 0.001, release: 0.11 });
  const pre = gain(0.5), clip = ac.createWaveShaper();
  clip.curve = safetyCurve();
  master.connect(lim);
  limTrim.connect(pre).connect(clip).connect(ac.destination);

  const buses = {};
  for (const [name, o] of Object.entries(BUSES)) {
    const input = gain(), volume = gain(), duck = gain(), bed = gain(), side = gain();
    let node = input;
    if (o.comp) { const [c, trim] = compressor(ac, o.comp); input.connect(c); node = trim; }
    node.connect(volume).connect(duck).connect(bed).connect(side).connect(name === 'ui' ? master : world);
    buses[name] = { input, volume, duck, bed, side, o };
  }
  const verb = {};
  for (const [name, level] of [['hall', 0.9], ['outdoor', 0.75]]) {
    const input = gain(), conv = ac.createConvolver(), ret = gain(level);
    conv.buffer = irs[name];
    input.connect(conv).connect(ret).connect(world);
    verb[name] = { input, ret };
  }
  /** The player fired at time t: everything else steps back, then returns within about a third of a second. */
  function yieldToGun(t) {
    for (const b of Object.values(buses)) {
      if (!b.o.side) continue;
      b.side.gain.cancelScheduledValues(t);
      b.side.gain.setTargetAtTime(db(-b.o.side), t, 0.004);
      b.side.gain.setTargetAtTime(1, t + 0.07, 0.1);
    }
  }
  return { ac, buses, verb, master, muffle, yieldToGun };
}

// ---------------------------------------------------------------- voices

export function createVoices(mixer, bank, env = {}) {
  const { ac, buses, verb } = mixer;
  const ear = { x: 0, y: 1.7, z: 0 };
  const voices = [];
  const recent = new Map(), warned = new Set();
  const stats = { played: 0, culled: 0, stolen: 0, deduped: 0, peak: 0 };
  let top = -60, topT = 0, rays = 0;

  /** Loudest recent level at time t; it falls steadily so quiet detail returns after a blast. */
  function window(t) {
    if (t > topT) { top = Math.max(-60, top - HDR_FALL * (t - topT)); topT = t; }
    return top;
  }

  function blocked(pos, d) {
    if (!env.raycast || d < 2 || rays >= 8) return false;
    rays++;
    return env.raycast(ear, pos, d);
  }

  const air = (d) => clamp(19000 * Math.exp(-d / 40), 700, 19000);
  const fall = (def, d) => (d <= def.ref ? 1 : (def.ref / d) ** 0.8);

  function release(v, fade = 0.012, t = ac.currentTime) {
    if (v.dead) return;
    v.dead = true;
    if (v.swell) t = Math.max(t, v.start);
    v.amp.gain.cancelScheduledValues(t);
    v.amp.gain.setTargetAtTime(0, t, fade / 4);
    try { v.src.stop(t + fade * 2); } catch { /* already stopped */ }
    const i = voices.indexOf(v);
    if (i >= 0) voices.splice(i, 1);
  }

  const score = (v, t) => v.pri * 6 + v.eff - (v.loop ? -999 : 12 * clamp((t - v.start) / v.len, 0, 1));

  /** Makes room for a voice of this score. Returns false when everything playing matters more. */
  function room(name, def, mine, t) {
    for (let i = voices.length - 1; i >= 0; i--) if (!voices[i].loop && t > voices[i].start + voices[i].len) voices.splice(i, 1);
    let same = 0, oldest = null;
    for (const v of voices) if (v.name === name) { same++; if (!oldest || v.start < oldest.start) oldest = v; }
    if (def.max && same >= def.max) { release(oldest, def.steal || 0.03, t); stats.stolen++; }
    if (voices.length < MAX_VOICES) return true;
    let worst = voices[0];
    for (const v of voices) if (score(v, t) < score(worst, t)) worst = v;
    if (score(worst, t) > mine) return false;
    release(worst, 0.012, t);
    stats.stolen++;
    return true;
  }

  /** A random take, never one of the last few. */
  function pick(entry) {
    const { takes, used } = entry, n = takes.length;
    let i;
    do i = Math.floor(Math.random() * n); while (used.includes(i));
    used.push(i);
    if (used.length > (n > 2 ? n >> 1 : n - 1)) used.shift();
    return takes[i];
  }

  function play(rawName, o = {}) {
    const name = bank[rawName] ? rawName : ALIASES[rawName];
    const entry = bank[name];
    if (!entry) {
      if (!warned.has(rawName)) { warned.add(rawName); console.warn(`audio: no sound called "${rawName}"`); }
      return null;
    }
    if (!entry.takes.length) return null;
    const { def } = entry, now = o.at ?? ac.currentTime;
    // The player's own gun is not placed: positional filtering would dull it, and it is always right here.
    const own = !!o.own, pos = def.flat || own ? null : o.follow || o.pos || null, key = own ? `own ${name}` : name;
    const d = pos ? Math.hypot(pos.x - ear.x, pos.y - ear.y, pos.z - ear.z) : 0;

    // The same sound twice at one place in one instant is a pellet spread or a double trigger.
    const prev = recent.get(key);
    if (prev && !def.loop && !o.layer && now - prev.t < 0.022 && now >= prev.t
      && (!pos || Math.hypot(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z) < 2)) { stats.deduped++; return null; }
    if (prev) { prev.t = now; if (pos) { prev.x = pos.x; prev.y = pos.y; prev.z = pos.z; } }
    else recent.set(key, { t: now, x: pos?.x ?? 0, y: pos?.y ?? 0, z: pos?.z ?? 0 });

    if (own && !o.layer) {
      mixer.yieldToGun(now);
      if (def.tail) play(def.tail, { own, at: o.at, gain: o.gain, fade: 0.012, layer: true });
    }

    // Crossfade to the distant recording between 14 and 45 m.
    let near = 1;
    if (def.far && d > 14) {
      const p = clamp((d - 14) / 31, 0, 1);
      near = Math.cos((p * Math.PI) / 2);
      play(def.far, { ...o, gain: (o.gain ?? 1) * Math.sin((p * Math.PI) / 2), layer: true });
      if (near < 0.05) return null;
    }

    const occluded = pos && !def.loop ? blocked(pos, d) : false;
    const att = pos ? fall(def, d) * (occluded ? 0.5 : 1) : 1;
    const take = pick(entry), jitter = def.loop || def.bus === 'ui' ? 0 : 1;
    const level = take.gain * (o.gain ?? 1) * near * db((Math.random() * 2 - 1) * (own ? 0.5 : 1.2) * jitter);
    const eff = take.lk + toDb(level * att);
    if (!def.loop && def.bus !== 'ui') {
      if (eff < Math.max(window(now) - HDR_WINDOW, -66)) { stats.culled++; return null; }
      // The guns hold the window where it was before they had recordings, so music and beds dip no longer than then.
      top = Math.max(top, own ? Math.min(eff, -13) : eff);
    }
    if (!room(name, def, def.pri * 6 + eff, now)) { stats.culled++; return null; }

    const src = ac.createBufferSource(), amp = ac.createGain();
    src.buffer = take.buffer;
    src.loop = !!def.loop;
    const rate = (o.rate ?? 1) * 2 ** (((Math.random() * 2 - 1) * (own ? 0.3 : 0.55) * jitter) / 12) * (def.bus === 'ui' ? 1 : env.rate?.() ?? 1);
    src.playbackRate.value = rate;
    // Sound is late from far away. Kept under a tenth of a second so fights stay readable.
    const start = now + (o.delay || 0) + (d > 20 ? Math.min((d - 20) / 343, 0.09) : 0);
    const v = { name, def, src, amp, pos: pos && { x: pos.x, y: pos.y, z: pos.z }, follow: o.follow || null, pri: def.pri, eff, start,
      len: take.buffer.duration / rate, loop: !!def.loop, gain: level, occluded, dead: false, check: now + 0.2 };
    src.connect(amp);
    const bus = buses[own ? 'gun' : def.bus];
    if (pos) {
      v.tone = ac.createBiquadFilter();
      v.tone.type = 'lowpass';
      v.tone.frequency.value = occluded ? 1000 : air(d);
      v.dist = ac.createGain();
      v.dist.gain.value = att;
      v.pan = ac.createPanner();
      // Distance is handled here, so the panner only places the sound.
      v.pan.rolloffFactor = 0;
      v.hrtf = d < 28 && voices.reduce((n, x) => n + (x.hrtf ? 1 : 0), 0) < MAX_HRTF;
      v.pan.panningModel = v.hrtf ? 'HRTF' : 'equalpower';
      place(v.pan, pos);
      amp.connect(v.tone).connect(v.dist).connect(v.pan).connect(bus.input);
    } else amp.connect(bus.input);
    const wet = def.wet ?? 1;
    if (wet && def.bus !== 'ui' && !(def.loop && !pos)) {
      // The room hears more of a far sound than the ear does directly.
      const send = wet * (pos ? 0.2 * Math.sqrt(fall(def, d)) * (1 + Math.min(d / 25, 1.5)) : own ? 0.05 : 0.1);
      v.hall = ac.createGain();
      v.hall.gain.value = send;
      amp.connect(v.hall).connect(verb.hall.input);
      if (def.bus === 'weapons' || take.lk + toDb(level) > -16) {
        const out = ac.createGain();
        out.gain.value = send * 0.8;
        amp.connect(out).connect(verb.outdoor.input);
      }
    }
    amp.gain.setValueAtTime(o.fade || o.swell ? 0 : level, start);
    if (o.fade) amp.gain.linearRampToValueAtTime(level, start + o.fade);
    if (o.swell) {
      // Can be cut short or re-levelled at any moment without a jump. The zero above needs a moment of its own: Chrome
      // skips an event that shares its time with the next one.
      v.swell = true;
      v.start = start + 0.006;
      amp.gain.setTargetAtTime(level, v.start, o.swell / 3);
      src.start(v.start, Math.random() * take.buffer.duration);
    } else src.start(start);
    voices.push(v);
    stats.played++;
    stats.peak = Math.max(stats.peak, voices.length);
    return {
      get playing() { return !v.dead && (v.loop || ac.currentTime < v.start + v.len); },
      stop: (fade = 0.05) => release(v, fade),
      rate: (r, time = 0.05) => { if (!v.dead) src.playbackRate.setTargetAtTime(rate * r, ac.currentTime, time); },
      level: (g, time = 0.05) => { if (!v.dead) amp.gain.setTargetAtTime(level * g, v.swell ? Math.max(ac.currentTime, v.start) : ac.currentTime, time); },
    };
  }

  function place(p, pos) {
    if (p.positionX) {
      p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
    } else p.setPosition(pos.x, pos.y, pos.z);
  }

  /** Ear position and facing. f and u are unit vectors. */
  function listen(p, f, u) {
    ear.x = p.x; ear.y = p.y; ear.z = p.z;
    const l = ac.listener;
    if (l.positionX) {
      l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
      l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z;
      l.upX.value = u.x; l.upY.value = u.y; l.upZ.value = u.z;
    } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
  }

  /** Once per frame: moving sources, occlusion refresh and the loudness window. */
  function update() {
    const t = ac.currentTime;
    rays = 0;
    for (let i = voices.length - 1; i >= 0; i--) {
      const v = voices[i];
      if (!v.loop && t > v.start + v.len) { voices.splice(i, 1); continue; }
      if (!v.pos) continue;
      if (v.follow) { v.pos.x = v.follow.x; v.pos.y = v.follow.y; v.pos.z = v.follow.z; place(v.pan, v.pos); }
      const d = Math.hypot(v.pos.x - ear.x, v.pos.y - ear.y, v.pos.z - ear.z);
      if (t > v.check) {
        v.check = t + 0.22;
        if (v.def.bus !== 'ambience') v.occluded = blocked(v.pos, d);
      }
      v.dist.gain.setTargetAtTime(fall(v.def, d) * (v.occluded ? 0.5 : 1), t, 0.06);
      v.tone.frequency.setTargetAtTime(v.occluded ? 1000 : air(d), t, 0.06);
    }
    const cut = clamp((window(t) + 24) * 0.5, 0, 8);
    for (const k in buses) {
      const b = buses[k];
      if (b.o.bed) b.bed.gain.setTargetAtTime(db(-cut * b.o.bed), t, cut > 2 ? 0.03 : 0.25);
    }
  }

  return { play, listen, update, voices, stats, release };
}

export { SR, db, toDb, clamp };
