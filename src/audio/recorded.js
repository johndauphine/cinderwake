/**
 * Sounds built around real recordings. Each entry overrides fields of the synthesised one of the same name in
 * sounds.js; if any bank in `need` is missing, that synthesised sound is used unchanged.
 *   need   recording groups     from   the entry to fall back to, for names that have no synthesised version
 *   tail   a second sound played under the player's own shots; only one tail lives at a time
 * Rule for the guns: the recording leads and is never saturated. Rivet, rail and steam layers sit 20 dB or more
 * below it and start after the first 40 ms, so they colour the shot without softening its edge.
 */
import { SOUNDS } from './sounds.js';

const base = (name) => SOUNDS[name].make;
/** Low push shared by both channels, so it survives mono. */
const thump = (k, f, fTo, d, gain, t = 0) => k.tone({ t, f, fTo, glide: d * 0.45, a: 0.0015, d, gain });
const steam = (k, t, d, gain) => k.burst({ t, hp: 5200, a: 0.012, d, gain });

// ---------------------------------------------------------------- the player's guns

function tidebreaker(k, i) {
  k.clip('shot.carbine', { i, rate: k.vary(1, 0.022) });
  thump(k, k.vary(118, 0.04), 46, 0.12, 0.3);
  k.clip('pull.long', { i, t: 0.055, hp: 500, gain: 0.1 });
  k.modes({ t: 0.05, mat: 'bar', f: k.vary(1480), d: 0.07, bright: 0.7, gain: 0.05 });
  steam(k, 0.05, 0.16, 0.022);
}

function hullgate(k, i) {
  k.clip('shot.shotgun', { i, rate: k.vary(1, 0.02) });
  // The second bore goes 55 ms later, with its flash.
  k.clip('shot.shotgun', { i: i + 2, t: k.vary(0.055, 0.04), rate: 0.96, gain: 0.8 });
  thump(k, k.vary(92, 0.04), 34, 0.26, 0.34);
  k.clip('pumpback', { i, t: 0.3, gain: 0.13 });
  k.clip('pumpforward', { i, t: 0.47, gain: 0.16 });
  steam(k, 0.32, 0.3, 0.02);
}

function deepline(k, i) {
  k.clip('shot.marksman', { i, rate: k.vary(0.95, 0.02) });
  thump(k, k.vary(84, 0.04), 30, 0.3, 0.36);
  // Rail and line: heard as the shot falls away.
  k.tone({ t: 0.03, f: k.vary(2300), fTo: 480, glide: 0.12, a: 0.01, d: 0.22, gain: 0.07, fm: { r: 1.41, i: 1.4, d: 0.15 } });
  k.modes({ t: 0.04, mat: 'tube', f: k.vary(311, 0.02), d: 1.2, bright: 0.7, gain: 0.06 });
  k.pings({ t: 0.18, span: 0.3, n: 10, d: 0.05, fLo: 900, fHi: 2600, mat: 'bar', skew: 1, gain: 0.05 });
  k.clip('boltback', { i, t: 0.42, gain: 0.14 });
  k.clip('boltforward', { i, t: 0.72, gain: 0.16 });
}

/** High-passed so that consecutive tails do not build a low drone under automatic fire. */
const tail = (group, hp) => (k, i) => k.clip(group, { i, hp, a: 0.012, d: 0.4 });

// ---------------------------------------------------------------- everyone else's

const report = (group, rate, low) => (k, i) => {
  k.clip(group, { i, rate: k.vary(rate, 0.03) });
  if (low) thump(k, low, low * 0.4, 0.2, 0.25);
};
const potterShot = (k, i) => {
  k.clip('near.rifle', { i, rate: k.vary(0.97, 0.035) });
  // A clay barrel rings a little after the slug has gone.
  k.modes({ t: 0.03, mat: 'shell', f: k.vary(840, 0.08), d: 0.16, bright: 0.7, gain: 0.09 });
};
const nearMiss = (k, i) => {
  k.clip('whizz', { i, rate: k.vary(0.95, 0.06) });
  if (i > 4) k.clip('crack', { i, t: 0.05, gain: 0.45 });
};

// ---------------------------------------------------------------- handling

const dryClick = (k, i) => {
  k.clip('dry', { i });
  k.burst({ t: 0.04, bp: 5200, q: 1.2, a: 0.01, d: 0.18, gain: 0.05, am: { f: 38, depth: 0.8 } });
};
const ventOpen = (k, i) => {
  k.clip('magout.long', { i });
  k.clip('boltback', { i, t: 0.09, gain: 0.6 });
  k.burst({ t: 0.1, bp: 900, bpTo: 4200, sweep: 0.09, q: 0.8, a: 0.03, d: 0.35, gain: 0.45 });
};
const ventClose = (k, i) => {
  k.clip('magin.long', { i, gain: 0.8 });
  k.clip('boltforward', { i, t: 0.14 });
};
const ventClean = (k, i) => {
  const f = [392, 392, 440][i];
  k.clip('charge.long', { i, gain: 0.6 });
  k.clip('boltforward', { i, t: 0.07 });
  thump(k, 128, 47, 0.26, 0.5, 0.07);
  k.modes({ t: 0.075, mat: 'bowl', f, d: 1.3, bright: 0.66, jitter: 0.004, gain: 0.26 });
  k.modes({ t: 0.12, mat: 'bowl', f: f * 1.5, d: 1, bright: 0.55, jitter: 0.004, gain: 0.16 });
  steam(k, 0.08, 0.25, 0.1);
};
const ventScald = (k, i) => {
  k.clip('impact.metal', { i, rate: 0.85, gain: 0.8 });
  k.clip('rattle', { i, t: 0.06, gain: 0.6 });
  k.under(base('vent_scald'), i, 0.45);
};
const weaponSwap = (k, i) => {
  k.clip('gear', { i, gain: 0.6 });
  k.clip('aim', { i, t: 0.1, gain: 0.5 });
  k.clip('boltback', { i, t: 0.2, gain: 0.7 });
  k.clip('boltforward', { i: i + 1, t: 0.36, gain: 0.9 });
};
const splitter = (k, i) => {
  const t = 0.12;
  k.tone({ f: 170, fTo: 620, glide: 0.11, type: 'triangle', a: 0.02, h: 0.05, d: 0.07, gain: 0.14 });
  k.clip('melee', { i, t: 0.05, gain: 0.6 });
  k.clip('impact.metal', { i, t, rate: 0.75, gain: 0.8 });
  k.clip('impact.brick', { i, t, rate: 0.8 });
  k.clip('impact.glass', { i, t: t + 0.02, rate: 0.85, gain: 0.5 });
  thump(k, 120, 38, 0.24, 0.6, t);
};
const flaskThrow = (k, i) => {
  k.clip('throw', { i });
  k.clip('cloth', { i, t: 0.02, gain: 0.35 });
};
const flaskBounce = (k, i) => {
  k.clip('bounce', { i, gain: 0.9 });
  k.under(base('flask_bounce'), i, 0.35);
};
const shell = (k, i) => k.clip(['shell.metal', 'shell.hard', 'shell.hull'][i % 3], { i, rate: k.vary(0.9, 0.06) });

// ---------------------------------------------------------------- blasts

const explosion = (k, i) => {
  k.clip('blast.near', { i, rate: k.vary(0.95, 0.03) });
  thump(k, 64, 24, 0.8, 0.3);
  k.clip('impact.glass', { i, t: 0.06, gain: 0.14 });
  k.clip('debris', { i, t: 0.4, gain: 0.3 });
};
const thunder = (k, i) => {
  k.clip('blast.far', { i, rate: k.vary(0.5, 0.1), lp: 1500, a: 0.05, d: 1.5 });
  k.clip('blast.far', { i: i + 1, t: 0.7 + 0.5 * k.r(), rate: 0.42, lp: 700, a: 0.2, d: 2, gain: 0.7 });
  k.under(base('thunder'), i, 0.35);
};
const saintSlam = (k, i) => {
  k.clip('blast.near', { i, rate: 0.8, len: 1, d: 0.6 });
  k.clip('prop.metal', { i, rate: 0.6, gain: 0.5 });
  k.clip('debris', { i, t: 0.12, len: 0.8, d: 0.4, gain: 0.25 });
  thump(k, 74, 24, 0.7, 0.4);
};

// ---------------------------------------------------------------- impacts

/** One take in five skips off instead of biting. */
const strike = (layers, skips) => (k, i) => {
  for (const [group, gain, rate = 1, t = 0] of layers) k.clip(group, { i, t, gain, rate: k.vary(rate, 0.06) });
  if (skips && i % 5 === 4) k.clip('ricochet', { t: 0.012, gain: 0.45 });
};
/** Fired clay: glass for the ring, brick for the weight, a little of our own shell modes for the glaze. */
const ceramic = (name, { brick, glass, rate, low, spill = 0, dust = 0 }) => (k, i) => {
  k.clip('impact.brick', { i, rate: k.vary(rate, 0.06), gain: brick });
  k.clip('impact.glass', { i, rate: k.vary(rate * 1.05, 0.08), gain: glass });
  for (let n = 1; n <= spill; n++) {
    k.clip('impact.glass', { i: i + n, t: 0.05 * n + 0.11 * n * k.r(), rate: k.vary(rate * (0.8 + 0.12 * n), 0.1), gain: (glass * 0.7) / n });
  }
  if (dust) k.clip('debris', { i, t: 0.08, gain: dust, len: 1.4, d: 0.5 });
  if (low) thump(k, low, low * 0.36, 0.1 + dust * 0.4, 0.45);
  k.under(base(name), i, 0.22);
};

// ---------------------------------------------------------------- movement

const step = (group, extra) => (k, i) => {
  k.clip(group, { i, rate: k.vary(0.92, 0.05) });
  if (extra) k.clip(extra, { i, t: 0.02, gain: 0.3 });
  // Two metres of plate and wet canvas.
  thump(k, k.vary(92, 0.06), 46, 0.08, 0.22, 0.004);
  k.clip('gear', { i, t: 0.03, gain: 0.16 });
  k.clip('cloth', { i, t: 0.05, gain: 0.14 });
};
const coverSlam = (k, i) => {
  k.clip('prop.hard', { i, rate: 0.82 });
  k.clip('impact.concrete', { i, rate: 0.8, lp: 3200, gain: 0.5 });
  k.clip('gear', { i, t: 0.02, gain: 0.6 });
  k.clip('cloth', { i, t: 0.04, gain: 0.4 });
  thump(k, 112, 44, 0.16, 0.5);
};
const roll = (k, i) => {
  k.clip('cloth', { i, gain: 0.7 });
  k.clip('slide', { i, t: 0.05, len: 0.6, a: 0.05, d: 0.25, gain: 0.45 });
  k.clip('gear', { i, t: 0.17, gain: 0.6 });
  k.clip('land', { i, t: 0.33, gain: 0.8 });
  k.clip('gear', { i: i + 2, t: 0.38, gain: 0.45 });
};
const vault = (k, i) => {
  k.clip('jump', { i, gain: 0.7 });
  k.clip('cloth', { i, t: 0.08, gain: 0.5 });
  k.clip('land', { i, t: 0.4 });
  k.clip('gear', { i, t: 0.43, gain: 0.5 });
  thump(k, 98, 46, 0.12, 0.35, 0.4);
};
const hurt = (k, i) => {
  k.clip('impact.fabric', { i, rate: 0.8 });
  k.clip('impact.metal', { i, rate: k.vary(0.9, 0.08), lp: 4200, len: 0.4, gain: 0.6 });
  thump(k, 130, 45, 0.18, 0.55);
  k.burst({ t: 0.07, hp: 2700, lp: 7600, a: 0.01, d: 0.26, gain: 0.05 }); // seal leaking
};
const down = (k, i) => {
  k.clip('land', { rate: 0.75 });
  k.clip('prop.metal', { t: 0.1, rate: 0.65, gain: 0.7 });
  k.clip('gear', { t: 0.22, gain: 0.4 });
  k.under(base('down'), i, 0.4);
};

// ---------------------------------------------------------------- interface, kiln voices and the place

const uiConfirm = (k, i) => { k.clip('mode', { i, gain: 0.7 }); k.under(base('ui_confirm'), i, 0.5); };
const uiBuild = (k, i) => {
  k.clip('prop.metal', { i, gain: 0.7 });
  k.clip('impact.metal', { i, t: 0.18, len: 0.4, gain: 0.6 });
  k.clip('boltforward', { i, t: 0.38 });
  k.under(base('ui_build'), i, 0.3);
};
const uiPurchase = (k, i) => { k.under(base('ui_purchase'), i, 0.6); k.clip('insert', { i, t: 0.17, gain: 0.8 }); };

/** Real dragging friction, slowed down and heard through ceramic resonances, under the synthesised groan. */
const dragged = (name, { res, t = 0, len, rate, gain }) => (k, i) => {
  k.under(base(name), i, 0.75);
  res.forEach((f, n) => {
    k.clip('slide', { i: i + n, t, rate: k.vary(rate, 0.12), bp: k.vary(f, 0.05), q: 8, a: len * 0.25, h: len * 0.3, d: len * 0.5, gain: gain * 0.82 ** n });
  });
};

const G = { bus: 'weapons', pri: 10, ref: 3, ch: 2, dense: 0, level: undefined, max: 8 };
const T = { bus: 'weapons', pri: 6, ref: 6, ch: 2, n: 3, dur: 2.35, max: 1, wet: 0, steal: 0.09, layer: true };
const STEP = ['gear', 'cloth'];

export const RECORDED = {
  tidebreaker: { ...G, n: 10, dur: 0.46, need: ['shot.carbine', 'pull.long'], tail: 'tidebreaker_tail', make: tidebreaker },
  hullgate: { ...G, n: 5, dur: 0.95, need: ['shot.shotgun', 'pumpback', 'pumpforward'], tail: 'hullgate_tail', make: hullgate },
  deepline: { ...G, n: 5, dur: 1.4, need: ['shot.marksman', 'boltback', 'boltforward'], tail: 'deepline_tail', make: deepline },
  tidebreaker_tail: { ...T, level: -21, need: ['tail.carbine'], make: tail('tail.carbine', 130) },
  hullgate_tail: { ...T, level: -17, need: ['tail.shotgun'], make: tail('tail.shotgun', 70) },
  deepline_tail: { ...T, level: -17, need: ['tail.marksman'], make: tail('tail.marksman', 70) },
  tidebreaker_far: { ref: 10, dur: 1.95, level: -20, need: ['far.rifle'], make: report('far.rifle', 1.04) },
  hullgate_far: { n: 3, ref: 10, dur: 1.95, level: -18, need: ['far.shotgun'], make: report('far.shotgun', 1) },
  deepline_far: { n: 3, ref: 10, dur: 2.1, level: -18, need: ['far.marksman'], make: report('far.marksman', 0.95) },
  potter_shot: { n: 8, ref: 5, dur: 0.62, level: -18.5, need: ['near.rifle'], make: potterShot },
  potter_shot_far: { ref: 10, dur: 2, level: -21, need: ['far.rifle'], make: report('far.rifle', 0.96) },
  heavy_shot: { from: 'potter_shot', n: 6, ref: 7, dur: 0.75, level: -16, pri: 7, far: 'heavy_shot_far', max: 4, need: ['near.lmg'], make: report('near.lmg', 0.86, 90) },
  heavy_shot_far: { from: 'potter_shot_far', ref: 12, dur: 2.3, level: -18, need: ['far.lmg'], make: report('far.lmg', 0.88) },
  near_miss: { bus: 'enemies', pri: 8, ref: 2.5, n: 8, dur: 0.5, level: -19, max: 3, wet: 0.3, need: ['whizz', 'crack'], make: nearMiss },

  dry_click: { level: -22, need: ['dry'], make: dryClick },
  vent_open: { dur: 0.65, level: -20, need: ['magout.long', 'boltback'], make: ventOpen },
  vent_close: { bus: 'weapons', pri: 8, ref: 3, n: 3, dur: 0.65, level: -21, need: ['magin.long', 'boltforward'], make: ventClose },
  vent_clean: { level: -16, need: ['charge.long', 'boltforward'], make: ventClean },
  vent_scald: { level: -18, need: ['impact.metal', 'rattle'], make: ventScald },
  weapon_swap: { dur: 0.8, level: -23, need: ['gear', 'aim', 'boltback', 'boltforward'], make: weaponSwap },
  splitter: { dense: 1.2, level: -15, need: ['melee', 'impact.metal', 'impact.brick', 'impact.glass'], make: splitter },
  flask_throw: { level: -25, need: ['throw', 'cloth'], make: flaskThrow },
  flask_bounce: { level: -21, need: ['bounce'], make: flaskBounce },
  shell: { bus: 'foley', pri: 2, ref: 2, n: 9, dur: 0.85, level: -34, max: 5, need: ['shell.metal'], make: shell },

  explosion: { dense: 0, dur: 3.6, level: -12.5, need: ['blast.near', 'impact.glass', 'debris'], make: explosion },
  explosion_far: { n: 3, dur: 3.6, level: -15, need: ['blast.far'], make: report('blast.far', 1) },
  saint_slam: { dense: 0, n: 4, level: -13, need: ['blast.near', 'prop.metal', 'debris'], make: saintSlam },
  thunder: { dur: 8, need: ['blast.far'], make: thunder },

  impact_stone: { n: 10, dur: 0.9, level: -24, need: ['impact.concrete'], make: strike([['impact.concrete', 1], ['impact.brick', 0.4, 1.1]], true) },
  impact_metal: { n: 10, dur: 0.9, level: -23, need: ['impact.metal'], make: strike([['impact.metal', 1]], true) },
  impact_ceramic: { n: 8, dur: 0.8, level: -23, need: ['impact.glass'], make: ceramic('impact_ceramic', { brick: 0.8, glass: 0.55, rate: 1.15 }) },
  impact_water: { level: -26, need: ['impact.water'], make: strike([['impact.water', 1]]) },
  impact_wood: { level: -24, need: ['impact.wood'], make: strike([['impact.wood', 1]]) },
  impact_suit: { n: 5, level: -20, need: ['impact.fabric', 'impact.metal'], make: strike([['impact.fabric', 1, 0.85], ['impact.metal', 0.45, 1.2]]) },
  ceramic_crack_s: { dur: 0.8, level: -22, need: ['impact.glass'], make: ceramic('ceramic_crack_s', { brick: 0.6, glass: 0.8, rate: 1.25 }) },
  ceramic_crack_m: { dense: 0, dur: 0.9, level: -20, need: ['impact.glass'], make: ceramic('ceramic_crack_m', { brick: 1, glass: 0.7, rate: 1, low: 130 }) },
  ceramic_crack_l: { dense: 0, dur: 1.2, level: -18, need: ['impact.glass', 'debris'], make: ceramic('ceramic_crack_l', { brick: 1, glass: 0.6, rate: 0.72, low: 98, spill: 1 }) },
  ceramic_shatter_s: { level: -20, need: ['impact.glass'], make: ceramic('ceramic_shatter_s', { brick: 0.7, glass: 0.9, rate: 1.15, spill: 2 }) },
  ceramic_shatter_m: { dur: 1.7, level: -17, need: ['impact.glass', 'debris'], make: ceramic('ceramic_shatter_m', { brick: 1, glass: 0.85, rate: 0.95, low: 120, spill: 3, dust: 0.25 }) },
  ceramic_shatter_l: { dense: 0, level: -14.5, need: ['impact.glass', 'debris'], make: ceramic('ceramic_shatter_l', { brick: 1, glass: 0.8, rate: 0.68, low: 84, spill: 5, dust: 0.45 }) },

  step_stone: { dur: 0.5, level: -31, need: ['step.concrete', ...STEP], make: step('step.concrete') },
  step_metal: { dur: 0.5, level: -30, need: ['step.metal', ...STEP], make: step('step.metal') },
  step_grate: { dur: 0.5, level: -30, need: ['step.metal', 'rattle', ...STEP], make: step('step.metal', 'rattle') },
  step_water: { dur: 0.5, level: -30, need: ['step.water', ...STEP], make: step('step.water') },
  step_wood: { from: 'step_stone', dur: 0.5, level: -31, need: ['step.wood', ...STEP], make: step('step.wood') },
  step_ceramic: { from: 'step_stone', dur: 0.5, level: -30, need: ['step.glass', ...STEP], make: step('step.glass') },
  cover_slam: { dur: 0.75, level: -19, need: ['prop.hard', 'impact.concrete', ...STEP], make: coverSlam },
  roll: { dur: 0.95, level: -24, need: ['slide', 'land', ...STEP], make: roll },
  vault: { dur: 1, level: -23, need: ['jump', 'land', ...STEP], make: vault },
  hurt: { level: -16, need: ['impact.fabric', 'impact.metal'], make: hurt },
  down: { level: -14, need: ['land', 'prop.metal', 'gear'], make: down },

  ui_confirm: { need: ['mode'], make: uiConfirm },
  ui_build: { level: -20, need: ['prop.metal', 'impact.metal', 'boltforward'], make: uiBuild },
  ui_purchase: { level: -22, need: ['insert'], make: uiPurchase },

  potter_voice: { need: ['slide'], make: dragged('potter_voice', { res: [340, 720, 1190], len: 0.8, rate: 0.55, gain: 1.6 }) },
  potter_death: { need: ['slide'], make: dragged('potter_death', { res: [380, 760, 1240], len: 1.2, rate: 0.45, gain: 1.6 }) },
  bellows_voice: { need: ['slide'], make: dragged('bellows_voice', { t: 0.8, res: [150, 310, 590, 980], len: 1.3, rate: 0.38, gain: 2 }) },
  saint_voice: { level: -15, need: ['slide'], make: dragged('saint_voice', { res: [187, 305, 520, 870], len: 2.4, rate: 0.3, gain: 2.2 }) },
  creak: { need: ['slide'], make: dragged('creak', { res: [230, 415, 760], len: 1.6, rate: 0.35, gain: 1.8 }) },
};
