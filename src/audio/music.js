/**
 * The score. Instruments are rendered once; notes are sequenced live on a sixteenth grid, so layers can enter and
 * leave on a beat and no two passes are the same.
 *
 * 84 bpm. Tonal centre D with a flat second and an open fourth. Eight-bar cycle, two bars per root.
 * Motif (organ): G4, D4, E flat 4, falling to A3; answered by F4, D4, B flat 3, A3.
 */
import { renderBank, db } from './engine.js';

export const BPM = 84;
const BEAT = 60 / BPM, STEP = BEAT / 4;
const D2 = 73.42;
const semi = (n) => 2 ** (n / 12);

// ---------------------------------------------------------------- instruments, all tuned to D

const bow = (k, i) => {
  // Bowed sheet metal: slow stick-slip saws through fixed plate resonances, with a shimmer of upper partials.
  const env = { a: 1.5, h: 3.4, d: 3.4 };
  for (const [det, pan] of [[[-8, 3], -0.45], [[5, -4], 0.45]]) {
    k.tone({ ...env, type: 'sawtooth', f: D2, det, lp: 230, lpTo: 620, sweep: 2.6, gain: 0.7, pan, wander: { cents: 9, rate: 2 } });
    k.tone({ ...env, type: 'sawtooth', f: D2, det, bp: k.vary(610, 0.1), q: 7, gain: 0.5, pan: -pan, wander: { cents: 14, rate: 3 }, am: { f: k.vary(4.3, 0.2), depth: 0.4 } });
  }
  for (const [r, g] of [[4.02, 0.07], [5.43, 0.05], [8.97, 0.03]]) {
    k.tone({ ...env, a: 2.1, f: D2 * r, det: [-6, 7], gain: g, pan: i ? 0.5 : -0.5, am: { f: k.vary(0.8, 0.3), depth: 0.8 } });
  }
  k.burst({ ...env, noise: 'pink', bp: 1250, q: 3, gain: 0.035, am: { f: 6.1, depth: 0.7 }, wide: 0.6 });
  k.tone({ ...env, f: D2, gain: 0.35 });
};
const bowHigh = (k) => {
  const f = 587.3, env = { a: 1.3, h: 0.6, d: 2.4 };
  for (const [r, g, pan] of [[1, 0.5, -0.4], [1.503, 0.2, 0.5], [2.756, 0.12, 0.1]]) {
    k.tone({ ...env, f: f * r, det: [-9, 6], gain: g, pan, wander: { cents: 16, rate: 4 }, am: { f: k.vary(5.2, 0.15), depth: 0.35 } });
  }
  k.burst({ ...env, bp: f * 2.756, q: 9, gain: 0.35, wide: 0.7 });
};
const pipe = (k) => {
  k.modes({ mat: 'tube', f: 146.83, d: 2.3, bright: 0.66, jitter: 0.004, gain: 0.6 });
  k.modes({ mat: 'bar', f: 146.83 * 2, d: 1.1, bright: 0.4, jitter: 0.004, gain: 0.25 });
  k.burst({ bp: k.vary(1800, 0.2), q: 0.8, a: 0.0004, d: 0.02, gain: 0.4 });
};
const pipeMute = (k) => {
  k.modes({ mat: 'tube', f: 146.83, d: k.vary(0.24, 0.25), bright: k.vary(0.62, 0.2), jitter: 0.008, gain: 0.8 });
  k.burst({ noise: 'pink', bp: k.vary(900, 0.2), q: 0.8, a: 0.0005, d: 0.03, gain: 0.6 });
};
const sub = (k) => {
  // Driven hard enough to grow harmonics that small speakers can carry.
  const m = k.bus({ drive: 3.2 });
  k.tone({ f: k.vary(98, 0.04), fTo: 36.7, glide: 0.09, a: 0.002, d: 0.9, gain: 0.95, to: m });
  k.burst({ noise: 'pink', lp: 1500, lpTo: 240, sweep: 0.05, d: 0.1, gain: 2, to: m });
};
const boiler = (k) => {
  const m = k.bus({ drive: 2 });
  k.tone({ f: k.vary(168, 0.04), fTo: 82, glide: 0.06, d: 0.42, gain: 0.75, to: m });
  k.modes({ mat: 'plate', f: k.vary(236, 0.05), d: 0.34, bright: 0.72, gain: 0.8, to: m });
  k.burst({ noise: 'pink', bp: 1100, q: 0.7, a: 0.0006, d: 0.09, gain: 1.8, to: m });
};
const chain = (k) => {
  k.pings({ span: 0.03, n: 4, d: 0.05, fLo: 3200, fHi: 6400, mat: 'bar', skew: 1, gain: 0.7 });
  k.burst({ hp: 5200, a: 0.001, d: k.vary(0.05, 0.3), gain: 0.35 });
};
const organ = (k) => {
  // A drowned reed organ: three ranks that no longer agree, tired bellows, wind in the pipes.
  const env = { a: 0.14, h: 1.7, d: 1.5 }, f = 293.66;
  for (const [cents, pan] of [[-13, -0.5], [0, 0], [11, 0.5]]) {
    k.tone({ ...env, f, partials: [1, 0.42, 0.5, 0.16, 0.22, 0.06, 0.1], det: [cents], lp: 2100, gain: 0.32, pan, vib: { f: k.vary(4.6, 0.1), cents: 7 } });
  }
  k.tone({ ...env, a: 0.22, f: f / 2, partials: [1, 0.2, 0.3], det: [6], gain: 0.16 });
  k.burst({ ...env, noise: 'pink', bp: f * 3, q: 1.5, gain: 0.05, wide: 0.6 });
};
const pedal = (k) => {
  const env = { a: 0.3, h: 3.2, d: 2 };
  for (const pan of [-0.4, 0.4]) {
    k.tone({ ...env, f: D2, partials: [1, 0.55, 0.45, 0.3, 0.22, 0.12, 0.1, 0.06], det: [pan * 22], lp: 900, gain: 0.5, pan, am: { f: 5.4, depth: 0.2 } });
  }
};
const swell = (k) => {
  const len = BEAT * 4;
  k.burst({ bp: 300, bpTo: 3400, sweep: len, q: 1.4, a: len * 0.97, d: 0.12, gain: 0.5, wide: 0.7 });
  k.tone({ f: D2 * 2, fTo: D2 * 4.24, glide: len, type: 'sawtooth', det: [-14, 12], lp: 400, lpTo: 2600, sweep: len, a: len * 0.97, d: 0.12, gain: 0.35 });
};
const boom = (k) => {
  const m = k.bus({ drive: 2.4 });
  k.tone({ f: 74, fTo: 24, glide: 0.35, a: 0.002, d: 2.4, gain: 1.3, to: m });
  k.burst({ noise: 'pink', lp: 900, lpTo: 110, sweep: 0.5, d: 0.9, gain: 1, to: m });
  k.modes({ mat: 'plate', f: 110, d: 2.4, bright: 0.76, gain: 0.3 });
};

export const INSTRUMENTS = {
  bow: { n: 2, ch: 2, dur: 8.8, pri: 5, base: D2, make: bow },
  bow_high: { n: 2, ch: 2, dur: 4.7, pri: 2, base: 587.33, make: bowHigh },
  pipe: { n: 3, dur: 2.8, pri: 4, base: 146.83, make: pipe },
  pipe_mute: { n: 4, dur: 0.4, pri: 3, base: 146.83, make: pipeMute },
  sub: { n: 3, dur: 1.3, pri: 4, base: 36.7, make: sub },
  boiler: { n: 4, dur: 0.6, pri: 3, base: 82, make: boiler },
  chain: { n: 4, dur: 0.2, pri: 2, base: 1, make: chain },
  organ: { n: 2, ch: 2, dur: 3.6, pri: 4, base: 293.66, make: organ },
  pedal: { n: 1, ch: 2, dur: 5.8, pri: 2, base: D2, make: pedal },
  swell: { n: 1, ch: 2, dur: 3.2, pri: 2, base: 1, make: swell },
  boom: { n: 2, dur: 2.8, pri: 2, base: 1, make: boom },
};
export const renderInstruments = (bank, onItem) => renderBank(INSTRUMENTS, bank, onItem);

// ---------------------------------------------------------------- layers: (s sixteenth 0-15, bar, note, rnd)

const ROOTS = [0, 0, -4, -2];
const ROOTS_BOSS = [0, 1, -4, 1];
const MOTIF = [
  [0, 0, 5], [0, 12, 0], [1, 4, 1], [2, 0, -5],
  [4, 0, 3], [4, 8, 0], [5, 4, -4], [6, 0, -5],
];
const OSTINATO = [[0, 0, 1], [3, 0, 0.6], [6, 5, 0.75], [8, 1, 0.9], [11, 0, 0.6], [14, -5, 0.7]];

const LAYERS = {
  drone(s, bar, note, rnd, root) {
    if (s === 0 && bar % 2 === 0) note('bow', { n: root, g: 0.34 });
    if (s === 8 && bar % 2 === 1) note('bow', { n: root + 7 - (root + 7 > 5 ? 12 : 0), g: 0.15 });
  },
  high(s, bar, note, rnd) {
    if (s === 0 && bar % 4 === 2) note('bow_high', { n: [0, 1, -2, 1][(bar >> 2) % 4], g: 0.11, pan: rnd() - 0.5 });
  },
  pipes(s, bar, note, rnd) {
    const plan = [[0, -5], [], [6, 0], [12, 5], [], [0, 1], [], [10, -5]][bar % 8];
    if (plan[0] === s) note('pipe', { n: plan[1], g: 0.2, pan: rnd() * 1.2 - 0.6 });
    if (s === 14 && rnd() < 0.12) note('pipe', { n: 7, g: 0.07, pan: rnd() * 1.6 - 0.8 });
  },
  organ(s, bar, note) {
    for (const [b, at, n] of MOTIF) if (bar % 16 === b && s === at) note('organ', { n, g: 0.17 });
  },
  pulse(s, bar, note) {
    if (s === 0) note('sub', { g: 0.22 });
    if (s === 10 && bar % 2) note('sub', { g: 0.12 });
    if (s === 8 && bar % 4 === 3) note('boiler', { g: 0.09, pan: 0.3 });
  },
  drums(s, bar, note) {
    if (s === 0) note('sub', { g: 0.48 });
    if (s === 6) note('sub', { g: 0.26 });
    if (s === 10 && bar % 2 === 0) note('sub', { g: 0.34 });
    if (s === 4 || s === 12) note('boiler', { g: 0.24, pan: s === 4 ? -0.2 : 0.2 });
    if (bar % 8 === 7 && [8, 10, 11, 13, 14, 15].includes(s)) note('boiler', { n: s - 12, g: 0.12 + s * 0.007, pan: (s - 11) / 8 });
  },
  ostinato(s, bar, note, rnd, root) {
    for (const [at, n, g] of OSTINATO) if (s === at) note('pipe_mute', { n: n + root, g: 0.4 * g, pan: at % 2 ? 0.35 : -0.35 });
    if (s === 0 && bar % 8 === 0) note('pipe', { n: root, g: 0.2 });
  },
  ticks(s, bar, note, rnd) {
    if (s % 2 === 0) note('chain', { g: s % 4 === 2 ? 0.075 : 0.035, pan: s % 8 < 4 ? 0.5 : -0.4, rate: 0.95 + rnd() * 0.1 });
    else if (rnd() < 0.3) note('chain', { g: 0.022, pan: rnd() - 0.5 });
  },
  toms(s, bar, note) {
    const hits = bar % 2 ? [2, 3, 7, 10, 11, 15] : [2, 7, 10, 14];
    if (hits.includes(s)) note('boiler', { n: s % 4 === 3 ? -3 : -7, g: 0.16, pan: ((s * 5) % 7) / 5 - 0.6 });
  },
  boom(s, bar, note) {
    if (s === 0 && bar % 2 === 0) note('boom', { g: 0.42 });
  },
  pedal(s, bar, note, rnd, root) {
    if (s === 0 && bar % 2 === 0) note('pedal', { n: root, g: 0.2 });
  },
  heart(s, bar, note) {
    if (s === 0 && bar % 2 === 0) note('sub', { g: 0.34 });
    if (s === 2 && bar % 2 === 0) note('sub', { g: 0.2 });
  },
  resolve(s, bar, note) {
    const at = bar * 16 + s;
    for (const [w, n, g] of [[0, -5, 0.24], [4, 2, 0.2], [8, 7, 0.2], [18, 0, 0.18]]) if (at === w) note('pipe', { n, g, pan: (w % 7) / 7 - 0.4 });
    for (const [w, n, g] of [[8, 0, 0.15], [8, -5, 0.11], [24, 4, 0.13], [24, -5, 0.11]]) if (at === w) note('organ', { n, g });
    if (at === 0) note('sub', { g: 0.4 });
  },
};

/** Layer levels per state. Fights leave room for weapons, so their sums sit well under the menu's. */
export const STATES = {
  menu: { drone: 0.7, high: 0.8, pipes: 1.2, organ: 0.9 },
  build: { drone: 0.36, pipes: 0.8, pulse: 0.5, organ: 0.38 },
  combat: { drone: 0.26, drums: 0.5, ostinato: 0.62, ticks: 0.7 },
  intense: { drone: 0.26, drums: 0.52, ostinato: 0.68, ticks: 0.8, toms: 0.65, high: 0.7 },
  boss: { drone: 0.28, drums: 0.46, ostinato: 0.55, ticks: 0.65, toms: 0.55, high: 0.6, boom: 0.42, pedal: 0.5 },
  clear: { drone: 0.45, resolve: 0.85 },
  down: { drone: 0.55, high: 0.9, heart: 0.8 },
};
const FIGHT = new Set(['combat', 'intense', 'boss']);

/** Sequencer over an AudioContext clock. Call schedule(t) with a horizon a little ahead of now. */
export function createScore(ac, bank, out, seedRandom = Math.random) {
  const layers = {};
  for (const name of Object.keys(LAYERS)) {
    const g = ac.createGain();
    g.gain.value = 0;
    g.connect(out);
    layers[name] = { g, until: -1, on: false };
  }
  let state = null, step = 0, next = 0, live = 0;

  function emit(layer, t, inst, { n = 0, g = 1, pan = 0, rate = 1 }) {
    const entry = bank[inst];
    if (!entry?.takes.length) return;
    let i = Math.floor(seedRandom() * entry.takes.length);
    if (entry.takes.length > 1 && i === entry.last) i = (i + 1) % entry.takes.length;
    entry.last = i;
    const s = ac.createBufferSource(), a = ac.createGain();
    s.buffer = entry.takes[i].buffer;
    s.playbackRate.value = semi(n) * rate;
    a.gain.value = g * db((seedRandom() * 2 - 1) * 1.2);
    s.connect(a);
    let node = a;
    if (pan) {
      const p = ac.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      a.connect(p);
      node = p;
    }
    node.connect(layers[layer].g);
    live++;
    s.onended = () => { live--; node.disconnect(); };
    s.start(Math.max(t, ac.currentTime));
  }

  function set(to) {
    if (!STATES[to] || to === state) return;
    const from = state, now = ac.currentTime;
    state = to;
    if (from === null) { next = now + 0.1; step = 0; }
    // First beat that has not been scheduled yet.
    const wait = (4 - (step % 4)) % 4;
    const beat = Math.max(next, now) + wait * STEP;
    // Fights share one grid. Any other change starts a new bar on that beat.
    if (from !== null && !(FIGHT.has(from) && FIGHT.has(to))) { step = 0; next = beat; }
    const fall = to === 'down' ? 0.12 : 0.45, rise = to === 'clear' || to === 'down' ? 0.05 : 0.25;
    for (const [name, l] of Object.entries(layers)) {
      const v = STATES[to][name] || 0;
      if (v > 0) l.on = true;
      else if (l.on) { l.on = false; l.until = beat + fall * 4; }
      l.g.gain.setTargetAtTime(v, beat, v > 0 ? rise : fall);
    }
    if (FIGHT.has(to) && from !== null && from !== 'combat') emit('drums', beat, 'boom', { g: 0.3 });
  }

  function schedule(horizon) {
    if (state === null) return;
    // After a stall, drop the missed steps instead of playing them all at once.
    if (next < ac.currentTime - 0.05) {
      const missed = Math.ceil((ac.currentTime - next) / STEP);
      step += missed;
      next += missed * STEP;
    }
    while (next < horizon) {
      const s = step % 16, bar = Math.floor(step / 16), roots = state === 'boss' ? ROOTS_BOSS : ROOTS;
      const root = roots[(bar >> 1) % 4];
      for (const name in layers) {
        const l = layers[name];
        if (!l.on && next > l.until) continue;
        LAYERS[name](s, bar, (inst, o) => emit(name, next + seedRandom() * 0.006, inst, o), seedRandom, root);
      }
      if (FIGHT.has(state) && s === 0 && bar % 8 === 7) emit('drums', next, 'swell', { g: 0.07 });
      step++;
      next += STEP;
    }
  }

  return { set, schedule, get state() { return state; }, get voices() { return live; } };
}
