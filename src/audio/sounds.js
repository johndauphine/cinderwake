/**
 * Every effect as a recipe. Fields:
 *   n      variations rendered at load          dur   render length in seconds (trimmed afterwards)
 *   level  loudness at the reference distance, in dB (loudest 100 ms, K-weighted); the mixer gain is derived from it
 *   pri    0 to 10, used when voices run out    bus   weapons | impacts | enemies | foley | ui | ambience
 *   ref    metres at which level applies        flat  not placed in the world
 *   far    name of the distant version, crossfaded in with range
 *   max    voices of this sound at once         loop  seconds folded into the head, for seamless loops
 *   dense  saturation drive applied to the finished take, for sounds that must be loud without a tall peak
 *   wet    reverb send multiplier (default 1)
 * make(k, i) builds variation i from the layers in kit.js.
 */

// ---------------------------------------------------------------- weapons

function tidebreaker(k) {
  const v = k.vary, m = k.bus({ drive: 2.4, gain: 0.9 });
  // Gas crack.
  k.burst({ hp: 2600, a: 0.0002, d: 0.034, gain: 1.7, to: m });
  k.burst({ bp: v(1500, 0.08), q: 0.6, a: 0.0004, d: 0.08, gain: 3, drive: 4, to: m });
  // Chest.
  k.tone({ f: v(205), fTo: 60, glide: 0.055, a: 0.0015, d: 0.17, gain: 0.72, to: m });
  k.burst({ noise: 'pink', lp: 2100, lpTo: 300, sweep: 0.1, d: 0.14, gain: 1.6, to: m });
  // Rivet breech: strike, seat, hydraulic return.
  k.modes({ t: 0.042, mat: 'bar', f: v(1480, 0.04), d: 0.09, bright: 0.75, gain: 0.42 });
  k.modes({ t: v(0.062, 0.08), mat: 'plate', f: v(690), d: 0.08, gain: 0.26 });
  k.burst({ t: 0.068, hp: 5200, a: 0.005, d: 0.07, gain: 0.1 });
  k.burst({ noise: 'pink', lp: 2600, lpTo: 380, sweep: 0.3, a: 0.012, d: 0.42, gain: 0.2 });
}

function hullgate(k) {
  const v = k.vary, m = k.bus({ drive: 3, gain: 0.9 });
  // Two bores a few milliseconds apart make the front edge ragged and wide.
  for (const [t, g] of [[0, 1], [v(0.0095, 0.2), 0.85]]) {
    k.burst({ t, hp: 1700, a: 0.0002, d: 0.08, gain: 1.7 * g, to: m });
    k.burst({ t, bp: v(820, 0.08), q: 0.5, a: 0.0005, d: 0.17, gain: 3.6 * g, drive: 5, to: m });
    k.tone({ t, f: v(150), fTo: 36, glide: 0.09, a: 0.002, d: 0.36, gain: 0.85 * g, to: m });
  }
  k.burst({ noise: 'pink', lp: 3600, lpTo: 170, sweep: 0.24, d: 0.36, gain: 1.7, to: m });
  k.burst({ noise: 'brown', lp: 150, a: 0.004, d: 0.5, gain: 0.8, to: m });
  // Bore block drops and locks.
  k.modes({ t: 0.24, mat: 'plate', f: v(410), d: 0.14, gain: 0.32 });
  k.modes({ t: v(0.33), mat: 'bar', f: v(980), d: 0.12, bright: 0.7, gain: 0.3 });
  k.burst({ noise: 'pink', lp: 1900, lpTo: 240, sweep: 0.6, a: 0.03, d: 0.95, gain: 0.24 });
}

function deepline(k) {
  const v = k.vary, m = k.bus({ drive: 2.2 });
  // The rail lets go: hard snap, falling zing, then a long steel ring.
  k.burst({ hp: 2800, a: 0.0002, d: 0.05, gain: 1.8, to: m });
  k.tone({ f: v(2600), fTo: 520, glide: 0.09, a: 0.0006, d: 0.2, gain: 0.8, fm: { r: 1.41, i: 1.6, d: 0.12 }, to: m });
  k.tone({ f: v(118), fTo: 33, glide: 0.11, a: 0.002, d: 0.42, gain: 0.9, to: m });
  k.burst({ bp: v(1700), bpTo: 380, sweep: 0.12, q: 0.9, d: 0.16, gain: 1.8, drive: 4, to: m });
  k.modes({ t: 0.004, mat: 'tube', f: v(311, 0.02), d: 1.5, bright: 0.76, gain: 0.32 });
  // Slack line whips back over the reel.
  k.pings({ t: 0.16, span: 0.34, n: 13, d: 0.05, fLo: 900, fHi: 2600, mat: 'bar', skew: 1, fade: 0.8, gain: 0.24 });
  k.burst({ noise: 'pink', lp: 2400, lpTo: 260, sweep: 0.8, a: 0.02, d: 1.3, gain: 0.2 });
}

/** Distant shots: the crack is gone, the low end is soft and the cliffs answer. */
const distant = (f, fTo, lp, d, taps) => (k) => {
  const e = k.echo(taps.map(([t, g, l]) => [k.vary(t, 0.06), g, l]));
  const m = k.bus({ drive: 1.6, lp, to: e });
  k.burst({ noise: 'pink', bp: k.vary(lp * 0.55), q: 0.6, a: 0.004, d: d * 0.4, gain: 1.8, to: m });
  k.tone({ f: k.vary(f), fTo, glide: d * 0.3, a: 0.004, d, gain: 0.8, to: m });
  k.burst({ noise: 'brown', lp: 420, lpTo: 110, sweep: d, a: 0.02, d: d * 2.2, gain: 0.5, to: m });
};

function potterShot(k) {
  // Kiln rifle: a pressurised cork of slag leaving a clay barrel. Hollow, slightly pitched.
  const v = k.vary, m = k.bus({ drive: 2 });
  k.burst({ hp: 1800, a: 0.0003, d: 0.05, gain: 1.3, to: m });
  k.burst({ bp: v(560, 0.08), q: 2.4, a: 0.0006, d: 0.16, gain: 4.2, to: m });
  k.tone({ f: v(265, 0.08), fTo: 92, glide: 0.06, a: 0.002, d: 0.13, gain: 0.5, to: m });
  k.modes({ t: 0.002, mat: 'shell', f: v(840, 0.08), d: 0.16, bright: 0.72, gain: 0.6 });
  k.burst({ t: 0.03, hp: 3000, lp: 9000, a: 0.02, d: 0.22, gain: 0.09, am: { f: 46, depth: 0.7 } });
}

function gout(k) {
  const v = k.vary, m = k.bus({ drive: 1.8 });
  k.burst({ noise: 'pink', lp: 300, lpTo: 2400, sweep: 0.16, a: 0.07, h: 0.75, d: 0.6, gain: 1.4, am: { f: v(17), depth: 0.35 }, to: m });
  k.burst({ noise: 'brown', lp: 190, a: 0.05, h: 0.8, d: 0.7, gain: 1.2, am: { f: v(11), depth: 0.4 }, to: m });
  k.burst({ bp: v(1500), bpTo: 700, sweep: 1.3, q: 0.7, a: 0.09, h: 0.6, d: 0.6, gain: 0.4, am: { f: v(29), fTo: 19, depth: 0.6 }, to: m });
  k.pings({ t: 0.1, span: 1.1, n: 24, d: 0.012, fLo: 1500, fHi: 6000, skew: 1, fade: 0.3, gain: 0.14 });
}

function dryClick(k) {
  k.modes({ mat: 'bar', f: k.vary(1850), d: 0.035, bright: 0.7, gain: 0.7 });
  k.modes({ t: k.vary(0.032, 0.1), mat: 'plate', f: k.vary(980), d: 0.05, gain: 0.5 });
  // Heat still in the block.
  k.burst({ t: 0.03, bp: 5200, q: 1.2, a: 0.01, d: 0.2, gain: 0.16, am: { f: 38, depth: 0.8 } });
  k.tone({ f: 140, fTo: 80, d: 0.05, gain: 0.35 });
}

function ventOpen(k) {
  const v = k.vary;
  k.modes({ mat: 'plate', f: v(540), d: 0.12, bright: 0.65, gain: 0.55 });
  k.tone({ f: 150, fTo: 66, d: 0.1, gain: 0.7 });
  k.modes({ t: 0.06, mat: 'bar', f: v(1240), d: 0.09, gain: 0.4 });
  k.burst({ t: 0.07, bp: 900, bpTo: 4200, sweep: 0.09, q: 0.8, a: 0.03, d: 0.35, gain: 0.9 });
}

/** An open vent. Loops for as long as it is held; gunheat.js lets the pressure fall with the heat. */
function ventSteam(k) {
  const v = k.vary, on = { a: 0.01, h: 5.2, d: 0.1 };
  k.burst({ ...on, hp: 2200, lp: 9500, gain: 0.55, am: { f: 17, depth: 0.25 } });
  k.burst({ ...on, bp: v(3300), q: 5, gain: 0.7, am: { f: 5.3, depth: 0.3 } });
  k.burst({ ...on, noise: 'pink', bp: v(620), q: 1.1, gain: 0.5 });
  k.pings({ span: 4.9, n: 26, d: 0.03, fLo: 1700, fHi: 4600, mat: 'bar', skew: 1, fade: 0, gain: 0.07 });
}

function ventClose(k) {
  const v = k.vary;
  k.burst({ bp: 3400, bpTo: 1200, sweep: 0.05, q: 0.9, a: 0.001, d: 0.06, gain: 0.3 });
  k.modes({ t: 0.02, mat: 'plate', f: v(470), d: 0.11, bright: 0.68, gain: 0.6 });
  k.tone({ t: 0.02, f: 140, fTo: 60, a: 0.001, d: 0.1, gain: 0.7 });
  k.modes({ t: 0.06, mat: 'bar', f: v(1180), d: 0.06, gain: 0.35 });
}

/** The gun reaches cold: pressure gone, a soft seat, a low brass note and a few ticks of shrinking metal. */
function ventCold(k, i) {
  const f = [294, 294, 330][i];
  k.tone({ f: 104, fTo: 44, glide: 0.07, a: 0.002, d: 0.24, gain: 0.7 });
  k.burst({ noise: 'pink', lp: 1400, lpTo: 260, sweep: 0.08, d: 0.08, gain: 0.6 });
  k.modes({ t: 0.008, mat: 'bowl', f, d: 0.85, bright: 0.55, jitter: 0.004, gain: 0.34 });
  k.pings({ t: 0.14, span: 0.5, n: 6, d: 0.025, fLo: 1600, fHi: 4000, mat: 'bar', skew: 1.1, gain: 0.13 });
  k.burst({ t: 0.02, hp: 4200, a: 0.03, d: 0.28, gain: 0.07 });
}

/** Overheated: two latches falling a third apart, a heavy stop, and heat spitting behind the shut louvres. */
function overheat(k) {
  const v = k.vary, t = 0.1;
  k.modes({ mat: 'plate', f: v(330), d: 0.12, bright: 0.72, gain: 0.5 });
  k.modes({ t, mat: 'plate', f: v(262), d: 0.3, bright: 0.76, jitter: 0.03, gain: 0.7 });
  k.tone({ t, f: 124, fTo: 42, glide: 0.09, a: 0.0015, d: 0.24, gain: 0.9 });
  k.burst({ t, bp: v(2600), bpTo: 900, sweep: 0.45, q: 0.9, a: 0.004, d: 0.55, gain: 0.7, am: { f: v(31), fTo: 13, depth: 0.95, type: 'square' }, lp: 9000 });
}

/** Banked heat: fine spitting under the idle gun. */
function heatSizzle(k) {
  k.burst({ hp: 3600, lp: 9000, a: 0.01, h: 5.2, d: 0.1, gain: 0.3, am: { f: 11, depth: 0.5 } });
  k.pings({ span: 4.9, n: 70, d: 0.012, fLo: 1900, fHi: 6500, mat: 'bar', skew: 1, fade: 0, gain: 0.5 });
}

function weaponSwap(k) {
  const v = k.vary;
  k.burst({ noise: 'pink', bp: 1300, q: 0.7, a: 0.05, d: 0.16, gain: 0.45 });
  k.modes({ t: 0.09, mat: 'plate', f: v(620), d: 0.08, gain: 0.45 });
  k.modes({ t: v(0.24), mat: 'bar', f: v(1100), d: 0.09, bright: 0.7, gain: 0.5 });
  k.tone({ t: 0.24, f: 130, fTo: 74, d: 0.08, gain: 0.6 });
  k.burst({ t: 0.3, hp: 3600, a: 0.012, d: 0.12, gain: 0.12 });
}

function splitter(k) {
  // Hydraulic wedge: whine up, ram, then the shell gives way.
  const v = k.vary, m = k.bus({ drive: 2.6 });
  k.tone({ f: 170, fTo: 620, glide: 0.11, type: 'triangle', a: 0.02, h: 0.06, d: 0.07, gain: 0.3 });
  k.burst({ bp: 900, bpTo: 3000, sweep: 0.11, q: 1.4, a: 0.05, h: 0.04, d: 0.05, gain: 0.4 });
  const t = 0.13;
  k.tone({ t, f: v(170), fTo: 40, glide: 0.07, a: 0.0008, d: 0.3, gain: 1.3, to: m });
  k.burst({ t, bp: v(1100), q: 0.6, a: 0.0004, d: 0.14, gain: 3.4, drive: 4, to: m });
  k.modes({ t, mat: 'plate', f: v(290), d: 0.4, bright: 0.75, gain: 0.3 });
  k.pings({ t: t + 0.004, span: 0.32, n: 30, d: 0.05, fLo: 1100, fHi: 5200, skew: 2.4, gain: 0.55 });
  k.burst({ t: t + 0.16, hp: 2600, a: 0.02, d: 0.34, gain: 0.16 });
}

const flaskThrow = (k) => {
  k.burst({ noise: 'pink', bp: 420, bpTo: 1500, sweep: 0.13, q: 1.3, a: 0.07, d: 0.17, gain: 1 });
  k.burst({ noise: 'pink', bp: 1900, q: 0.8, a: 0.01, d: 0.09, gain: 0.3 });
  k.modes({ t: 0.02, mat: 'shell', f: k.vary(1900), d: 0.06, gain: 0.25 });
};

const flaskBounce = (k) => {
  k.modes({ mat: 'shell', f: k.vary(1320, 0.08), d: 0.16, bright: 0.65, gain: 0.7 });
  k.tone({ f: k.vary(310), fTo: 170, d: 0.05, gain: 0.45 });
  k.burst({ bp: 2400, q: 0.8, d: 0.02, gain: 0.4 });
  // Molten charge slopping inside.
  k.burst({ t: 0.03, noise: 'pink', bp: 480, q: 3, a: 0.02, d: 0.13, gain: 0.4 });
};

function explosion(k) {
  const v = k.vary, m = k.bus({ drive: 3.2, gain: 0.95 });
  k.burst({ hp: 1600, a: 0.0002, d: 0.09, gain: 1.9, to: m });
  k.burst({ bp: v(620), q: 0.4, a: 0.0006, d: 0.4, gain: 3.8, drive: 5, to: m });
  k.tone({ f: v(98), fTo: 25, glide: 0.3, a: 0.002, d: 1.1, gain: 1.5, to: m });
  k.burst({ noise: 'pink', lp: 5200, lpTo: 140, sweep: 0.7, a: 0.002, d: 1.2, gain: 1.8, to: m });
  k.burst({ noise: 'brown', lp: 130, a: 0.02, d: 1.7, gain: 1.1, to: m });
  // Rolling fire, then clay and grit landing.
  k.burst({ t: 0.08, noise: 'pink', bp: 700, bpTo: 260, sweep: 1.2, q: 0.6, a: 0.12, d: 1.3, gain: 0.55, am: { f: v(13), depth: 0.6 } });
  k.pings({ t: 0.12, span: 1.6, n: 58, d: 0.06, fLo: 700, fHi: 5600, skew: 1.5, gain: 0.3 });
  k.burst({ t: 0.35, hp: 1500, lp: 6000, a: 0.25, d: 1.2, gain: 0.05, am: { f: 21, depth: 0.7 } });
}

// ---------------------------------------------------------------- impacts and ceramic

const impactStone = (k) => {
  const v = k.vary;
  k.burst({ bp: v(2500, 0.12), q: 0.7, a: 0.0003, d: 0.035, gain: 1.2, drive: 2 });
  k.tone({ f: v(330), fTo: 120, d: 0.05, gain: 0.6 });
  k.modes({ mat: 'shell', f: v(1500, 0.15), d: 0.03, gain: 0.25 });
  k.pings({ t: 0.02, span: 0.32, n: 13, d: 0.014, fLo: 1800, fHi: 6500, skew: 1.7, gain: 0.28 });
  k.burst({ t: 0.01, noise: 'pink', bp: 1500, q: 0.6, a: 0.01, d: 0.16, gain: 0.2 });
};

const impactMetal = (k) => {
  const v = k.vary;
  k.burst({ hp: 2800, a: 0.0002, d: 0.014, gain: 0.8 });
  k.modes({ mat: 'plate', f: v(430, 0.2), d: 0.55, bright: 0.8, jitter: 0.05, gain: 0.6 });
  k.modes({ mat: 'bar', f: v(1750, 0.2), d: 0.22, bright: 0.6, gain: 0.35 });
  k.tone({ f: v(190), fTo: 85, d: 0.06, gain: 0.5 });
  k.burst({ t: 0.005, bp: v(4300), bpTo: 2100, sweep: 0.2, q: 6, a: 0.004, d: 0.2, gain: 0.3 });
};

const impactCeramic = (k) => {
  const v = k.vary;
  k.burst({ hp: 3000, a: 0.0002, d: 0.01, gain: 0.7 });
  k.modes({ mat: 'shell', f: v(1050, 0.18), d: 0.14, bright: 0.72, gain: 0.7 });
  k.pings({ t: 0.004, span: 0.14, n: 9, d: 0.025, fLo: 2200, fHi: 6800, gain: 0.35 });
  k.tone({ f: v(420), fTo: 210, d: 0.035, gain: 0.35 });
};

/** Air bubbles closing: short rising sines. */
function bubbles(k, t, span, n, gain) {
  for (let i = 0; i < n; i++) {
    const f = 380 + 900 * k.r();
    k.tone({ t: t + span * k.r(), f, fTo: f * 1.8, glide: 0.035, a: 0.003, d: 0.045, gain: gain * (0.4 + 0.6 * k.r()) });
  }
}

const impactWater = (k) => {
  const v = k.vary;
  k.burst({ noise: 'pink', bp: v(900), bpTo: 2600, sweep: 0.08, q: 0.6, a: 0.002, d: 0.2, gain: 1.2 });
  k.burst({ t: 0.03, hp: 3200, a: 0.03, d: 0.25, gain: 0.16 });
  k.tone({ f: v(240), fTo: 90, d: 0.07, gain: 0.5 });
  bubbles(k, 0.04, 0.2, 6, 0.3);
};

const impactWood = (k) => {
  const v = k.vary;
  k.burst({ bp: v(1300), q: 0.8, a: 0.0004, d: 0.025, gain: 1 });
  k.modes({ mat: 'bar', f: v(290, 0.1), d: 0.09, bright: 0.45, gain: 0.8 });
  k.burst({ t: 0.008, bp: 3100, q: 1.2, a: 0.002, d: 0.07, gain: 0.3, am: { f: 90, depth: 0.9 } });
};

const impactSuit = (k) => {
  const v = k.vary;
  k.tone({ f: v(160), fTo: 62, d: 0.11, gain: 1 });
  k.burst({ noise: 'pink', lp: 1700, lpTo: 400, d: 0.07, gain: 0.9 });
  k.modes({ mat: 'plate', f: v(520, 0.1), d: 0.12, bright: 0.6, gain: 0.35 });
};

/** size 0 small, 1 medium, 2 large. A crack is one split and a ring, a shatter is the whole shell coming down. */
const crack = (size) => (k) => {
  const v = k.vary, f = [1750, 1080, 560][size], d = [0.08, 0.15, 0.32][size];
  k.burst({ hp: [3200, 2200, 1400][size], a: 0.0002, d: 0.012 + size * 0.008, gain: 0.9 });
  k.modes({ mat: 'shell', f: v(f, 0.1), d, bright: 0.78, gain: 0.6 });
  // The split runs: a few snaps close together.
  for (let i = 0, t = 0.006; i < 2 + size * 2; i++, t += 0.006 + 0.02 * k.r()) {
    k.burst({ t, bp: v(f * 2.6, 0.25), q: 1.2, a: 0.0003, d: 0.012, gain: 0.8 - i * 0.1 });
  }
  if (size) k.tone({ f: v(300 / size), fTo: 90 / size, d: 0.06 + size * 0.05, gain: 0.55 });
  k.pings({ t: 0.02, span: 0.12 + size * 0.14, n: 6 + size * 7, d: 0.03, fLo: f * 1.6, fHi: 7000, gain: 0.28 });
};

const shatter = (size) => (k) => {
  const v = k.vary, m = k.bus({ drive: 1.6 });
  const f = [1500, 820, 400][size], span = [0.35, 0.7, 1.5][size], n = [26, 60, 120][size];
  k.burst({ hp: [2400, 1600, 900][size], a: 0.0003, d: 0.03 + size * 0.02, gain: 1, to: m });
  k.modes({ mat: 'shell', f: v(f), d: 0.12 + size * 0.12, bright: 0.8, gain: 0.55, to: m });
  k.modes({ t: 0.012, mat: 'shell', f: v(f * 1.37), d: 0.1 + size * 0.09, bright: 0.8, gain: 0.45, to: m });
  k.tone({ f: v([260, 170, 96][size]), fTo: [130, 62, 30][size], d: [0.07, 0.18, 0.5][size], gain: [0.4, 0.8, 1.2][size], to: m });
  if (size) k.burst({ noise: 'pink', lp: 2600, lpTo: 300, sweep: 0.25, d: 0.2 + size * 0.15, gain: 0.8, to: m });
  // Shards: small bright ones first, heavier plates bounce later.
  k.pings({ t: 0.008, span, n, d: 0.045 + size * 0.012, fLo: f * 1.3, fHi: 7600, skew: 2, gain: 0.55 });
  k.pings({ t: 0.09, span: span * 0.9, n: 4 + size * 5, d: 0.09 + size * 0.05, fLo: f * 0.7, fHi: f * 1.8, skew: 1.2, gain: 0.4 });
  k.burst({ t: 0.05, hp: 3500, a: 0.04, d: span * 0.8, gain: 0.05 });
};

// ---------------------------------------------------------------- the Kilnborn

/**
 * A kiln under load: rough stick-slip friction driving a bank of ceramic resonances.
 * res is a list of resonances in Hz; they do not follow the pitch, which keeps it an object and not a throat.
 */
function groan(k, o) {
  const t = o.t ?? 0, sum = k.bus({ drive: o.drive ?? 1.5, gain: o.gain ?? 1 });
  for (const [i, f] of o.res.entries()) {
    const c = k.vary(f, 0.05), env = { t, a: o.a ?? 0.12, h: o.h ?? 0.2, d: o.d ?? 0.6 };
    k.tone({
      ...env, type: 'sawtooth', f: o.f, fTo: o.fTo, glide: env.a + env.h + env.d * 0.6, bp: c, q: 9 + i * 3,
      gain: 1.6 * (o.tilt ?? 0.8) ** i, wander: { cents: o.rough ?? 160, rate: 11 }, am: { f: k.vary(o.f * 0.31, 0.1), depth: 0.55 }, to: sum,
    });
    k.burst({ ...env, noise: 'pink', bp: c, q: 14, gain: (o.grit ?? 0.8) * (o.tilt ?? 0.8) ** i, am: { f: k.vary(27, 0.2), depth: 0.9 }, to: sum });
  }
}

/** Air through a clay throat: a filtered breath with a slow valve at each end. */
const breath = (k, t, len, f, fTo, gain) => {
  k.burst({ t, noise: 'pink', bp: f, bpTo: fTo, sweep: len, q: 1.1, a: len * 0.4, h: len * 0.15, d: len * 0.6, gain });
  k.burst({ t: t + len * 0.05, bp: f * 3.1, bpTo: fTo * 3.1, sweep: len, q: 2.2, a: len * 0.45, d: len * 0.6, gain: gain * 0.22 });
};

/** Quick run of ceramic taps, the Shard's chitter. */
const chitter = (k, t, n, rate, f, slope, gain) => {
  for (let i = 0; i < n; i++) {
    k.modes({ t: t + (i + k.r() * 0.35) / rate, mat: 'shell', f: f * slope ** i * k.vary(1, 0.06), d: 0.05, bright: 0.65, gain: gain * (0.6 + 0.4 * k.r()) });
  }
};

const shardVoice = (k) => {
  chitter(k, 0, 6 + Math.floor(k.r() * 4), k.vary(21, 0.15), k.vary(980), k.vary(1.05, 0.05), 0.6);
  groan(k, { t: 0.04, f: k.vary(210), fTo: 300, res: [920, 1640, 2870], a: 0.05, h: 0.06, d: 0.28, rough: 260, gain: 0.7 });
};
const shardHurt = (k) => {
  k.modes({ mat: 'shell', f: k.vary(1450), d: 0.09, gain: 0.6 });
  groan(k, { f: k.vary(420), fTo: 250, res: [1180, 2050, 3300], a: 0.008, h: 0.03, d: 0.2, rough: 320 });
};
const shardDeath = (k) => {
  groan(k, { f: k.vary(380), fTo: 105, res: [1050, 1800, 2900], a: 0.01, h: 0.08, d: 0.55, rough: 300 });
  chitter(k, 0.1, 9, 24, k.vary(1500), 0.93, 0.4);
};
const potterVoice = (k) => {
  groan(k, { f: k.vary(88), fTo: k.vary(72, 0.2), res: [340, 720, 1190, 2150], a: 0.1, h: 0.16, d: 0.6, gain: 1 });
  k.modes({ t: k.vary(0.03, 0.4), mat: 'shell', f: k.vary(610), d: 0.4, bright: 0.6, gain: 0.25 });
  breath(k, 0.36, 0.35, 700, 420, 0.4);
};
const potterHurt = (k) => {
  k.modes({ mat: 'shell', f: k.vary(760), d: 0.16, bright: 0.75, gain: 0.55 });
  groan(k, { f: k.vary(150), fTo: 95, res: [430, 900, 1500], a: 0.008, h: 0.06, d: 0.3, rough: 260 });
};
const potterDeath = (k) => {
  groan(k, { f: k.vary(125), fTo: 38, res: [380, 760, 1240, 1900], a: 0.02, h: 0.2, d: 1, rough: 220 });
  breath(k, 0.45, 0.8, 900, 240, 0.7);
  k.modes({ t: 0.05, mat: 'shell', f: k.vary(480), d: 0.7, gain: 0.25 });
};
const bellowsVoice = (k) => {
  breath(k, 0, 0.75, 260, 820, 1);
  breath(k, 0.82, 1.15, 780, 190, 1.4);
  groan(k, { t: 0.85, f: k.vary(43), fTo: 34, res: [150, 310, 590, 980], a: 0.18, h: 0.3, d: 0.8, gain: 0.9 });
  k.burst({ t: 0.85, noise: 'brown', lp: 210, a: 0.2, h: 0.2, d: 0.9, gain: 0.8, am: { f: 9, depth: 0.5 } });
};
const bellowsHurt = (k) => {
  k.modes({ mat: 'plate', f: k.vary(210), d: 0.4, bright: 0.7, gain: 0.5 });
  groan(k, { f: k.vary(72), fTo: 48, res: [210, 430, 860], a: 0.012, h: 0.12, d: 0.45, rough: 240 });
  breath(k, 0.1, 0.35, 1100, 500, 0.8);
};
const bellowsDeath = (k) => {
  groan(k, { f: k.vary(66), fTo: 21, res: [170, 330, 640, 1050], a: 0.04, h: 0.5, d: 1.5, rough: 260 });
  breath(k, 0.5, 1.7, 1000, 130, 1.5);
  k.modes({ t: 0.02, mat: 'tube', f: k.vary(118), d: 1.6, bright: 0.7, gain: 0.35 });
};
const lanternVoice = (k) => {
  // Rubbed rims: close pairs that beat against each other.
  const f = k.vary(523, 0.03);
  for (const [r, g] of [[1, 0.6], [1.497, 0.4], [2.76, 0.18]]) {
    k.tone({ f: f * r, det: [-7, 8], a: 0.35, h: 0.25, d: 1, gain: g, wander: { cents: 22, rate: 5 } });
  }
  k.burst({ bp: f * 2.76, q: 18, a: 0.4, h: 0.1, d: 0.8, gain: 0.5 });
};
const lanternHurt = (k) => {
  k.modes({ mat: 'shell', f: k.vary(1240), d: 0.3, bright: 0.7, gain: 0.6 });
  k.tone({ f: k.vary(1050), fTo: 610, det: [-14, 16], a: 0.006, d: 0.35, gain: 0.45 });
};
const lanternDeath = (k) => {
  k.tone({ f: k.vary(980), fTo: 130, glide: 0.95, det: [-20, 0, 23], a: 0.01, h: 0.3, d: 0.8, gain: 0.6, wander: { cents: 90, rate: 9 } });
  k.modes({ mat: 'shell', f: 900, d: 0.6, bright: 0.7, gain: 0.4 });
  k.burst({ t: 0.2, bp: 2400, bpTo: 400, sweep: 0.8, q: 3, a: 0.1, d: 0.8, gain: 0.6 });
};
const lanternVeil = (k) => {
  const f = k.vary(294, 0.03);
  for (const [i, r] of [1, 1.5, 2.25, 3.37].entries()) {
    k.tone({ t: i * 0.06, f: f * r * 0.94, fTo: f * r, glide: 0.4, det: [-6, 7], a: 0.12, h: 0.1, d: 0.9, gain: 0.45 * 0.75 ** i });
  }
  k.burst({ bp: 1200, bpTo: 5200, sweep: 0.5, q: 1.5, a: 0.25, d: 0.6, gain: 0.35 });
};
const saintVoice = (k) => {
  groan(k, { f: k.vary(31), fTo: 24, res: [96, 187, 305, 520, 870], a: 0.4, h: 0.9, d: 1.8, rough: 180, drive: 2.2, tilt: 0.9 });
  k.modes({ t: 0.15, mat: 'bowl', f: k.vary(92), d: 2.8, bright: 0.75, gain: 0.5 });
  breath(k, 1.3, 1.6, 640, 130, 1.1);
  k.pings({ t: 0.5, span: 1.8, n: 14, d: 0.06, fLo: 900, fHi: 3400, skew: 1, gain: 0.12 });
};
const saintHurt = (k) => {
  k.modes({ mat: 'bowl', f: k.vary(138), d: 1.5, bright: 0.8, gain: 0.6 });
  k.tone({ f: 88, fTo: 31, d: 0.6, gain: 0.8 });
  groan(k, { f: k.vary(58), fTo: 33, res: [160, 340, 690, 1300], a: 0.02, h: 0.3, d: 0.9, rough: 260, drive: 2 });
};
const saintDeath = (k) => {
  groan(k, { f: 64, fTo: 16, res: [92, 180, 330, 610, 1100], a: 0.05, h: 1.4, d: 2.6, rough: 280, drive: 2.4, tilt: 0.9 });
  for (const t of [0, 0.62, 1.05, 1.7]) {
    k.modes({ t, mat: 'bowl', f: k.vary(104, 0.12), d: 2.2, bright: 0.78, gain: 0.5 });
    k.tone({ t, f: 92, fTo: 26, d: 0.7, gain: 0.8 });
    k.pings({ t, span: 0.6, n: 22, d: 0.07, fLo: 600, fHi: 4600, gain: 0.35 });
  }
  breath(k, 1.6, 2.2, 1100, 90, 1.6);
};
const saintSlam = (k) => {
  const m = k.bus({ drive: 2.8 });
  k.tone({ f: k.vary(84), fTo: 23, glide: 0.18, d: 0.9, gain: 1.05, to: m });
  k.burst({ bp: 720, q: 0.5, a: 0.0006, d: 0.26, gain: 3.4, to: m });
  k.burst({ noise: 'pink', lp: 1800, lpTo: 130, sweep: 0.4, d: 0.7, gain: 1.3, to: m });
  k.modes({ mat: 'plate', f: k.vary(130), d: 0.9, bright: 0.84, gain: 0.7 });
  k.pings({ t: 0.05, span: 0.7, n: 30, d: 0.04, fLo: 1200, fHi: 5200, gain: 0.25 });
};
const saintPour = (k) => {
  k.burst({ noise: 'brown', lp: 420, a: 0.3, h: 1.2, d: 0.9, gain: 1.2, am: { f: 7, depth: 0.5 } });
  k.burst({ noise: 'pink', bp: 900, bpTo: 420, sweep: 2, q: 0.8, a: 0.25, h: 1.1, d: 0.9, gain: 0.7, am: { f: 17, depth: 0.6 } });
  k.burst({ hp: 3000, a: 0.4, h: 0.9, d: 0.8, gain: 0.16, am: { f: 33, depth: 0.8 } });
  for (let i = 0; i < 26; i++) {
    const f = 90 + 190 * k.r();
    k.tone({ t: 0.1 + 1.9 * k.r(), f, fTo: f * 1.7, glide: 0.09, a: 0.012, d: 0.12, gain: 0.35 });
  }
};

// ---------------------------------------------------------------- foley

/** Canvas, rubber and a loose buckle, under every heavy movement. */
const suit = (k, t, gain) => {
  k.burst({ t, noise: 'pink', bp: k.vary(1700, 0.15), q: 0.7, a: 0.03, d: 0.1, gain: gain * 0.9 });
  k.modes({ t: t + 0.03 + 0.03 * k.r(), mat: 'bar', f: k.vary(2500, 0.15), d: 0.05, gain: gain * 0.18 });
};
const heel = (k, t, gain) => {
  k.tone({ t, f: k.vary(98, 0.08), fTo: 47, glide: 0.04, a: 0.002, d: 0.09, gain: gain * 0.7 });
  k.burst({ t, noise: 'pink', lp: 1100, a: 0.001, d: 0.05, gain: gain * 1.3 });
};
const STEPS = {
  stone(k, t, g) {
    k.burst({ t, bp: k.vary(2300, 0.15), q: 0.7, a: 0.001, d: 0.045, gain: 1.1 * g });
    k.pings({ t: t + 0.004, span: 0.07, n: 6, d: 0.008, fLo: 2200, fHi: 6000, skew: 1, gain: 0.45 * g });
  },
  metal(k, t, g) {
    k.modes({ t, mat: 'plate', f: k.vary(196, 0.08), d: 0.3, bright: 0.76, jitter: 0.04, gain: 0.75 * g });
    k.burst({ t, bp: 1900, q: 0.9, a: 0.0006, d: 0.02, gain: 0.45 * g });
  },
  grate(k, t, g) {
    k.modes({ t, mat: 'bar', f: k.vary(520, 0.08), d: 0.22, bright: 0.8, jitter: 0.06, gain: 0.35 * g });
    k.pings({ t: t + 0.006, span: 0.09, n: 7, d: 0.05, fLo: 1100, fHi: 3400, mat: 'bar', skew: 1.2, gain: 0.3 * g });
    k.burst({ t, hp: 2600, a: 0.0006, d: 0.015, gain: 0.3 * g });
  },
  water(k, t, g) {
    k.burst({ t, noise: 'pink', bp: k.vary(800), bpTo: 2400, sweep: 0.1, q: 0.6, a: 0.006, d: 0.17, gain: 0.9 * g });
    k.burst({ t: t + 0.03, hp: 3400, a: 0.02, d: 0.16, gain: 0.12 * g });
    bubbles(k, t + 0.03, 0.12, 3, 0.2 * g);
  },
};
const step = (kind) => (k) => {
  const toe = k.vary(0.095, 0.15);
  heel(k, 0.002, 0.9);
  STEPS[kind](k, 0.002, 1);
  STEPS[kind](k, toe, 0.55);
  heel(k, toe, 0.35);
  suit(k, 0.02, 0.3);
};

const coverSlam = (k) => {
  const v = k.vary, m = k.bus({ drive: 2 });
  k.tone({ f: v(118), fTo: 44, glide: 0.06, a: 0.0012, d: 0.2, gain: 0.95, to: m });
  k.burst({ noise: 'pink', lp: 1500, lpTo: 260, sweep: 0.1, d: 0.12, gain: 1.4, to: m });
  k.burst({ bp: v(1250), q: 0.7, a: 0.0006, d: 0.09, gain: 1.9, to: m });
  k.modes({ t: 0.004, mat: 'plate', f: v(265), d: 0.24, bright: 0.74, gain: 0.7 });
  k.pings({ t: 0.03, span: 0.24, n: 10, d: 0.012, fLo: 1700, fHi: 5200, gain: 0.2 });
  suit(k, 0.05, 0.6);
};
const roll = (k) => {
  k.burst({ noise: 'pink', bp: 900, q: 0.6, a: 0.08, d: 0.3, gain: 0.7 });
  for (const [t, g] of [[0.1, 0.8], [0.24, 1], [0.37, 0.6]]) {
    heel(k, k.vary(t, 0.06), g);
    k.modes({ t: k.vary(t, 0.06), mat: 'plate', f: k.vary(430, 0.2), d: 0.09, gain: 0.25 * g });
    suit(k, t, 0.5 * g);
  }
  k.pings({ t: 0.12, span: 0.4, n: 12, d: 0.012, fLo: 1500, fHi: 5000, skew: 1, gain: 0.14 });
};
const vault = (k) => {
  k.burst({ noise: 'pink', bp: 1500, q: 0.7, a: 0.03, d: 0.12, gain: 0.7 });
  k.modes({ t: 0.03, mat: 'plate', f: k.vary(560), d: 0.08, gain: 0.3 });
  k.burst({ t: 0.12, noise: 'pink', bp: 600, bpTo: 1300, sweep: 0.2, q: 0.9, a: 0.1, d: 0.2, gain: 0.5 });
  heel(k, 0.42, 1.2);
  k.modes({ t: 0.42, mat: 'plate', f: k.vary(240), d: 0.16, gain: 0.35 });
  suit(k, 0.44, 0.6);
};
const hurt = (k) => {
  const v = k.vary, m = k.bus({ drive: 2.2 });
  k.tone({ f: v(142), fTo: 45, glide: 0.06, d: 0.24, gain: 0.85, to: m });
  k.burst({ noise: 'pink', lp: 3000, lpTo: 400, sweep: 0.1, d: 0.14, gain: 2, to: m });
  k.modes({ mat: 'plate', f: v(350, 0.12), d: 0.32, bright: 0.78, gain: 0.85 });
  k.burst({ t: 0.07, hp: 2700, lp: 7600, a: 0.01, d: 0.26, gain: 0.16 }); // seal leaking
};
const heartbeat = (k) => {
  for (const [t, g, f] of [[0, 1, 60], [0.17, 0.72, 52]]) {
    k.tone({ t, f, fTo: f * 0.62, glide: 0.09, a: 0.008, d: 0.17, gain: g, drive: 2 });
    k.burst({ t, noise: 'brown', lp: 170, a: 0.006, d: 0.09, gain: 0.5 * g });
    k.burst({ t, noise: 'pink', bp: 420, q: 1.2, a: 0.006, d: 0.07, gain: 1.1 * g }); // the part a laptop can play
  }
};
const down = (k) => {
  const m = k.bus({ drive: 1.8 });
  k.tone({ f: 110, fTo: 27, glide: 0.5, d: 1.4, gain: 0.85, to: m });
  k.burst({ noise: 'pink', lp: 3000, lpTo: 220, sweep: 0.5, d: 0.6, gain: 2, to: m });
  k.modes({ mat: 'plate', f: 172, d: 1.4, bright: 0.82, gain: 0.75 });
  k.tone({ t: 0.12, f: 233, fTo: 98, glide: 1.4, det: [-18, 0, 15], type: 'triangle', lp: 1400, a: 0.2, d: 1.8, gain: 0.7 });
  k.burst({ t: 0.35, hp: 2400, lp: 6500, a: 0.2, d: 1.4, gain: 0.12, am: { f: 6, depth: 0.7 } });
};

// ---------------------------------------------------------------- interface: valves, levers and scales

const uiConfirm = (k) => {
  k.modes({ mat: 'bowl', f: k.vary(660, 0.01), d: 0.22, bright: 0.4, jitter: 0.002, gain: 0.5 });
  k.tone({ f: 190, fTo: 120, d: 0.05, gain: 0.5 });
};
const uiDeny = (k) => {
  for (const t of [0, 0.095]) {
    k.modes({ t, mat: 'plate', f: 205, d: 0.07, bright: 0.5, gain: 0.5 });
    k.tone({ t, f: 128, fTo: 96, d: 0.09, gain: 0.7, type: 'triangle' });
  }
};
const uiHover = (k) => {
  k.modes({ mat: 'bar', f: k.vary(1350, 0.02), d: 0.03, bright: 0.4, gain: 0.5 });
};
const uiBuild = (k) => {
  for (const [t, f, g] of [[0, 300, 0.7], [0.17, 340, 0.8], [0.36, 226, 1]]) {
    k.modes({ t, mat: 'plate', f: k.vary(f, 0.03), d: 0.2, bright: 0.7, gain: 0.45 * g });
    k.tone({ t, f: 140, fTo: 58, d: 0.12, gain: g });
    k.burst({ t, bp: 2200, q: 0.8, a: 0.0005, d: 0.02, gain: 0.5 * g });
  }
  k.burst({ t: 0.42, hp: 2800, a: 0.03, d: 0.4, gain: 0.14 });
};
const uiPurchase = (k) => {
  // Alloy ingots on a scale pan, then the latch.
  k.modes({ mat: 'bowl', f: k.vary(523, 0.01), d: 0.5, bright: 0.5, gain: 0.35 });
  k.modes({ t: 0.08, mat: 'bowl', f: k.vary(698, 0.01), d: 0.6, bright: 0.5, gain: 0.35 });
  k.pings({ span: 0.15, n: 7, d: 0.05, fLo: 1500, fHi: 3600, mat: 'bar', skew: 1, gain: 0.2 });
  k.tone({ t: 0.19, f: 150, fTo: 70, d: 0.12, gain: 0.8 });
  k.modes({ t: 0.19, mat: 'plate', f: 480, d: 0.07, gain: 0.3 });
};
const waveStart = (k) => {
  // Sluice horn: three stacked pipes a rough fourth apart, opened by a boiler hit.
  const m = k.bus({ drive: 2 });
  k.tone({ f: 82, fTo: 27, glide: 0.25, d: 1.3, gain: 0.8, to: m });
  k.burst({ noise: 'pink', lp: 2200, lpTo: 200, sweep: 0.4, d: 0.6, gain: 0.8, wide: 0.7 });
  for (const [f, pan, g] of [[73.4, 0, 0.8], [98, -0.4, 0.55], [155.6, 0.4, 0.4]]) {
    k.tone({ t: 0.05, f: f * 0.96, fTo: f, glide: 0.35, type: 'sawtooth', det: [-9, 0, 8], lp: 260, lpTo: 1300, sweep: 0.9, a: 0.3, h: 0.9, d: 1.5, gain: g * 1.3, pan });
  }
  for (const [t, f, pan] of [[0, 146.8, -0.5], [0.9, 155.6, 0.5], [1.35, 110, 0]]) k.modes({ t, mat: 'tube', f, d: 1.7, bright: 0.72, gain: 0.3, pan });
};
const waveClear = (k) => {
  // The valves let go: falling steam and an open fifth in brass.
  k.tone({ f: 98, fTo: 36.7, glide: 0.3, d: 1.4, gain: 0.8 });
  k.burst({ hp: 1600, lp: 9000, lpTo: 2200, sweep: 1.6, a: 0.05, h: 0.2, d: 1.8, gain: 0.2, wide: 0.8 });
  for (const [t, f, pan] of [[0, 146.8, -0.35], [0.36, 220, 0.35], [0.72, 293.7, 0], [0.74, 440, -0.2]]) {
    k.modes({ t, mat: 'bowl', f, d: 2.2, bright: 0.52, jitter: 0.002, gain: 0.4, pan });
  }
};

// ---------------------------------------------------------------- the place

const rainBed = (k) => {
  // Two bands breathing at unrelated rates, so gusts pass instead of a flat hiss.
  k.burst({ hp: 900, lp: 7800, a: 0.001, h: 40, gain: 0.24, wide: 0.9, am: { f: 0.19, depth: 0.45 } });
  k.burst({ noise: 'pink', hp: 260, bp: 620, q: 0.5, a: 0.001, h: 40, gain: 0.26, wide: 0.7, am: { f: 0.31, depth: 0.5 } });
  for (const pan of [-0.7, 0.1, 0.8]) {
    k.pings({ span: k.dur, n: 420, d: 0.014, fLo: 1300, fHi: 6500, skew: 1, fade: 0, gain: 0.34, pan });
  }
};
const rainIron = (k) => {
  k.burst({ bp: 1900, q: 0.6, a: 0.001, h: 40, gain: 0.22 });
  k.pings({ span: k.dur, n: 420, d: 0.05, fLo: 480, fHi: 3400, mat: 'plate', skew: 1, fade: 0, bright: 0.6, gain: 0.5 });
  for (let i = 0; i < 16; i++) k.modes({ t: k.r() * k.dur * 0.96, mat: 'plate', f: 190 + 260 * k.r(), d: 0.35, bright: 0.6, gain: 0.16 + 0.12 * k.r() });
};
const sea = (k) => {
  k.burst({ noise: 'brown', lp: 260, a: 0.001, h: 40, gain: 0.9 });
  for (let t = -1; t < k.dur; t += 3.6) {
    const at = Math.max(0, k.vary(t + 1, 0.1));
    k.burst({ t: at, noise: 'pink', lp: 340, lpTo: 1250, sweep: 1.7, a: 1.5, h: 0.2, d: 4, gain: 0.8 });
    k.burst({ t: at + 1.4, bp: 1700, bpTo: 900, sweep: 2, q: 0.5, a: 0.5, d: 2.6, gain: 0.1 });
  }
};
const furnace = (k) => {
  k.burst({ noise: 'brown', lp: 170, a: 0.001, h: 40, gain: 1.4 });
  k.burst({ noise: 'pink', bp: 340, q: 0.8, a: 0.001, h: 40, gain: 0.45, am: { f: 1.0, depth: 0.45 } });
  k.tone({ f: 47, det: [-8, 9], a: 0.001, h: 40, gain: 0.22 });
  k.pings({ span: k.dur, n: 46, d: 0.01, fLo: 900, fHi: 4200, skew: 1, fade: 0, gain: 0.3 });
};
const drip = (k) => {
  const f = k.vary(1050, 0.35);
  k.tone({ f, fTo: f * 1.9, glide: 0.03, a: 0.002, d: 0.06, gain: 0.8 });
  k.tone({ t: 0.05, f: f * 0.7, fTo: f * 1.2, glide: 0.04, a: 0.003, d: 0.06, gain: 0.35 });
  k.burst({ hp: 3000, a: 0.0005, d: 0.01, gain: 0.25 });
};
const creak = (k) => {
  // Truss under wind load: slow stick-slip into long iron modes.
  const f = k.vary(58, 0.2);
  groan(k, { f, fTo: f * k.vary(1.25, 0.15), res: [230, 415, 760, 1480], a: 0.35, h: 0.4, d: 1.1, rough: 380, grit: 0.25, drive: 1.2 });
  k.modes({ t: k.vary(0.9, 0.2), mat: 'tube', f: k.vary(142, 0.15), d: 1.8, bright: 0.6, gain: 0.25 });
};
const thunder = (k, i) => {
  const m = k.bus({ drive: 1.8, lp: [900, 500, 1500][i] });
  for (let n = 0, t = 0.02; n < 7; n++, t += 0.18 + 0.55 * k.r()) {
    k.burst({ t, noise: 'brown', lp: k.vary(260, 0.3), a: 0.06 + 0.12 * k.r(), d: 1.4 + k.r(), gain: 1.3 * 0.82 ** n, to: m });
    k.burst({ t, noise: 'pink', bp: k.vary(420, 0.4), q: 0.6, a: 0.03, d: 0.5, gain: 0.6 * 0.7 ** n, to: m });
  }
  k.tone({ f: 46, fTo: 24, glide: 2, a: 0.1, d: 3.4, gain: 0.7, to: m });
};

const W = { bus: 'weapons', pri: 8, ref: 3 };
const I = { bus: 'impacts', pri: 4, ref: 3, n: 5, dur: 0.8 };
const V = { bus: 'enemies', pri: 5, ref: 5 };
const F = { bus: 'foley', pri: 4, ref: 2 };
const U = { bus: 'ui', pri: 9, flat: true, n: 2, wet: 0 };
const A = { bus: 'ambience', pri: 1, ref: 6 };

export const SOUNDS = {
  tidebreaker: { ...W, n: 6, dur: 0.6, level: -13, far: 'tidebreaker_far', max: 8, make: tidebreaker },
  tidebreaker_far: { ...W, ref: 8, n: 3, dur: 1.5, level: -17, pri: 6, max: 5, make: distant(150, 58, 1500, 0.2, [[0.12, 0.4, 1200], [0.27, 0.26, 800], [0.46, 0.14, 600]]) },
  hullgate: { ...W, n: 4, dur: 1.3, dense: 1.4, level: -9.5, far: 'hullgate_far', max: 4, make: hullgate },
  hullgate_far: { ...W, ref: 8, n: 2, dur: 2.2, level: -14, pri: 6, max: 3, make: distant(112, 38, 1100, 0.36, [[0.16, 0.45, 900], [0.35, 0.3, 650], [0.6, 0.18, 480]]) },
  deepline: { ...W, n: 4, dur: 1.9, level: -10, far: 'deepline_far', max: 3, make: deepline },
  deepline_far: { ...W, ref: 8, n: 2, dur: 2.4, level: -14.5, pri: 6, max: 3, make: distant(96, 34, 1700, 0.42, [[0.14, 0.42, 1300], [0.33, 0.3, 900], [0.62, 0.2, 600]]) },
  potter_shot: { ...W, n: 5, dur: 0.5, level: -16, pri: 6, far: 'potter_shot_far', max: 7, make: potterShot },
  potter_shot_far: { ...W, ref: 8, n: 3, dur: 1.4, level: -20, pri: 5, max: 5, make: distant(190, 84, 1300, 0.18, [[0.13, 0.4, 1000], [0.3, 0.25, 700]]) },
  bellows_gout: { ...W, n: 2, dur: 1.9, level: -15, pri: 7, max: 3, make: gout },
  dry_click: { ...W, n: 3, dur: 0.35, level: -23, pri: 9, make: dryClick },
  vent_open: { ...W, n: 3, dur: 0.6, level: -19, make: ventOpen },
  vent_steam: { ...W, n: 1, dur: 5, loop: 1, level: -23, pri: 6, max: 1, wet: 0.08, make: ventSteam },
  vent_close: { ...W, n: 3, dur: 0.35, level: -21, make: ventClose },
  vent_cold: { ...W, n: 3, dur: 1, level: -18, pri: 9, make: ventCold },
  overheat: { ...W, n: 2, dur: 0.9, level: -15, pri: 9, max: 1, make: overheat },
  heat_sizzle: { ...F, n: 1, dur: 5, loop: 1, level: -37, pri: 3, max: 1, wet: 0, make: heatSizzle },
  weapon_swap: { ...W, n: 3, dur: 0.6, level: -23, make: weaponSwap },
  splitter: { ...W, n: 3, dur: 1, dense: 1.6, level: -12, pri: 9, make: splitter },
  flask_throw: { ...W, n: 3, dur: 0.5, level: -24, make: flaskThrow },
  flask_bounce: { ...W, n: 4, dur: 0.4, level: -20, make: flaskBounce },
  explosion: { ...W, n: 4, dur: 2.8, dense: 2.6, level: -7, pri: 10, ref: 8, far: 'explosion_far', max: 5, wet: 1.3, make: explosion },
  explosion_far: { ...W, n: 2, dur: 3.4, level: -12, pri: 8, ref: 14, max: 3, make: distant(74, 25, 800, 0.95, [[0.2, 0.45, 600], [0.45, 0.32, 420], [0.8, 0.2, 320]]) },

  impact_stone: { ...I, level: -22, max: 6, make: impactStone },
  impact_metal: { ...I, level: -21, max: 6, make: impactMetal },
  impact_ceramic: { ...I, level: -20, max: 6, make: impactCeramic },
  impact_water: { ...I, level: -24, max: 4, make: impactWater },
  impact_wood: { ...I, level: -22, max: 4, make: impactWood },
  impact_suit: { ...I, n: 3, level: -19, max: 3, make: impactSuit },
  ceramic_crack_s: { ...I, n: 5, level: -21, pri: 5, max: 6, make: crack(0) },
  ceramic_crack_m: { ...I, n: 4, dense: 1.8, level: -18, pri: 5, max: 5, make: crack(1) },
  ceramic_crack_l: { ...I, n: 3, dur: 1.1, dense: 2.4, level: -15, pri: 7, max: 3, make: crack(2) },
  ceramic_shatter_s: { ...I, n: 4, dur: 1, level: -18, pri: 6, max: 5, make: shatter(0) },
  ceramic_shatter_m: { ...I, n: 4, dur: 1.6, level: -15, pri: 7, max: 5, make: shatter(1) },
  ceramic_shatter_l: { ...I, n: 3, dur: 2.8, dense: 2, level: -11.5, pri: 8, max: 3, make: shatter(2) },

  shard_voice: { ...V, n: 5, dur: 0.8, level: -22, max: 4, make: shardVoice },
  shard_hurt: { ...V, n: 3, dur: 0.5, level: -21, max: 3, make: shardHurt },
  shard_death: { ...V, n: 3, dur: 1, level: -19, max: 3, make: shardDeath },
  potter_voice: { ...V, n: 5, dur: 1.4, level: -21, max: 4, make: potterVoice },
  potter_hurt: { ...V, n: 3, dur: 0.7, level: -20, max: 3, make: potterHurt },
  potter_death: { ...V, n: 3, dur: 1.8, level: -18, max: 3, make: potterDeath },
  bellows_voice: { ...V, n: 4, dur: 2.8, level: -18, pri: 6, max: 3, make: bellowsVoice },
  bellows_hurt: { ...V, n: 2, dur: 1, level: -17, pri: 6, max: 2, make: bellowsHurt },
  bellows_death: { ...V, n: 2, dur: 3, level: -14, pri: 7, max: 2, make: bellowsDeath },
  lantern_voice: { ...V, n: 3, dur: 1.9, level: -23, max: 3, make: lanternVoice },
  lantern_hurt: { ...V, n: 2, dur: 0.7, level: -21, max: 2, make: lanternHurt },
  lantern_death: { ...V, n: 2, dur: 1.5, level: -18, max: 2, make: lanternDeath },
  lantern_veil: { ...V, n: 2, dur: 1.6, level: -21, max: 2, make: lanternVeil },
  saint_voice: { ...V, n: 3, dur: 4, level: -13, pri: 9, ref: 8, max: 2, make: saintVoice },
  saint_hurt: { ...V, n: 2, dur: 1.9, level: -13, pri: 8, ref: 8, max: 2, make: saintHurt },
  saint_death: { ...V, n: 1, dur: 5.4, dense: 2.6, level: -11, pri: 10, ref: 8, max: 1, make: saintDeath },
  saint_slam: { ...V, n: 3, dur: 1.6, dense: 1.6, level: -9.5, pri: 9, ref: 6, max: 4, make: saintSlam },
  saint_pour: { ...V, n: 2, dur: 3, level: -15, pri: 8, ref: 6, max: 2, make: saintPour },

  step_stone: { ...F, n: 6, dur: 0.35, level: -31, pri: 3, max: 6, make: step('stone') },
  step_metal: { ...F, n: 6, dur: 0.5, level: -29, pri: 3, max: 6, make: step('metal') },
  step_grate: { ...F, n: 6, dur: 0.5, level: -29, pri: 3, max: 6, make: step('grate') },
  step_water: { ...F, n: 6, dur: 0.5, level: -29, pri: 3, max: 6, make: step('water') },
  cover_slam: { ...F, n: 4, dur: 0.6, level: -17, pri: 7, make: coverSlam },
  roll: { ...F, n: 3, dur: 0.9, level: -23, pri: 6, make: roll },
  vault: { ...F, n: 3, dur: 0.9, level: -22, pri: 6, make: vault },
  hurt: { ...F, n: 4, dur: 0.6, level: -15, pri: 9, flat: true, max: 3, make: hurt },
  heartbeat: { ...F, n: 1, dur: 0.5, level: -22, pri: 9, flat: true, wet: 0, max: 1, make: heartbeat },
  down: { ...F, n: 1, dur: 3, level: -13, pri: 10, flat: true, max: 1, make: down },

  ui_confirm: { ...U, dur: 0.4, level: -25, make: uiConfirm },
  ui_deny: { ...U, dur: 0.35, level: -24, make: uiDeny },
  ui_hover: { ...U, dur: 0.12, level: -33, make: uiHover },
  ui_build: { ...U, dur: 1, level: -18, make: uiBuild },
  ui_purchase: { ...U, dur: 0.9, level: -21, make: uiPurchase },
  wave_start: { ...U, n: 1, ch: 2, dur: 3.4, level: -13, pri: 10, max: 1, make: waveStart },
  wave_clear: { ...U, n: 1, ch: 2, dur: 3.6, level: -16, pri: 10, max: 1, make: waveClear },

  drip: { ...A, n: 6, dur: 0.2, level: -36, max: 4, make: drip },
  creak: { ...A, n: 4, dur: 3, level: -30, ref: 10, max: 2, make: creak },
  thunder: { ...A, n: 3, dur: 6, level: -20, pri: 3, ref: 60, max: 2, make: thunder },
  rain_loop: { ...A, n: 1, ch: 2, dur: 9, loop: 1, level: -35, flat: true, make: rainBed },
  rain_iron_loop: { ...A, n: 1, dur: 7, loop: 1, level: -33, ref: 7, make: rainIron },
  sea_loop: { ...A, n: 1, dur: 16, loop: 2, level: -31, ref: 14, make: sea },
  furnace_loop: { ...A, n: 1, dur: 8, loop: 1, level: -27, ref: 4, make: furnace },
};

/** Other spellings that callers may reach for. */
export const ALIASES = {
  shot: 'tidebreaker', shoot: 'tidebreaker', longshore: 'deepline', longshore_far: 'deepline_far', dry: 'dry_click', vent: 'vent_open',
  swap: 'weapon_swap', melee: 'splitter', throw: 'flask_throw', bounce: 'flask_bounce', explode: 'explosion',
  impact: 'impact_stone', crack: 'ceramic_crack_m', shatter: 'ceramic_shatter_m',
  step: 'step_stone', footstep: 'step_stone', cover: 'cover_slam', slam: 'saint_slam', pour: 'saint_pour', gout: 'bellows_gout',
  confirm: 'ui_confirm', deny: 'ui_deny', hover: 'ui_hover', build: 'ui_build', purchase: 'ui_purchase',
};
