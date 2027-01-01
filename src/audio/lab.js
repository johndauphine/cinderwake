/**
 * Audio bench: lab.html?sys=audio&view=<name>
 * Views: weapons, distant, impacts, voices, saint, foley, ui, place, instruments   waveform + spectrogram per sound
 *        takes    every take of six busy sounds, to see that repeats differ
 *        loops    the join of each loop, zoomed
 *        score    eight bars of every music state through the real mixer
 *        mix      a scripted fight, a quiet minute and a worst case through the real mixer
 *        table    all measurements
 *        gun      the Tidebreaker as the player hears it, single, automatic and in a fight, against the raw recording
 *        vent     the gun cooling, driven through gunheat.js: held to cold, tapped, long hold, overheat, banked
 *        duck     the score alone, with and without the player firing
 * Click a cell to hear it. window.__AUDIO holds the full report, window.__AUDIO_DONE is set when it is drawn.
 */
import { SR, createMixer, createVoices, renderImpulses, toDb } from './engine.js';
import { loudness } from './kit.js';
import { createScore, STATES } from './music.js';
import { createLibrary } from './samples.js';
import { createGunHeat } from './gunheat.js';
import { createRng } from '../core/context.js';

const INK = '#d9d6c8', DIM = '#8fa09f', PANEL = '#141b1e', LINE = '#2a3438', WAVE = '#9fb8a6', BAD = '#ff7a5c';

const GROUPS = {
  weapons: ['tidebreaker', 'hullgate', 'deepline', 'potter_shot', 'heavy_shot', 'bellows_gout', 'dry_click', 'vent_open', 'vent_steam', 'vent_close', 'vent_cold', 'overheat', 'heat_sizzle', 'weapon_swap', 'splitter', 'flask_throw', 'flask_bounce', 'explosion'],
  distant: ['tidebreaker_far', 'hullgate_far', 'deepline_far', 'potter_shot_far', 'heavy_shot_far', 'explosion_far', 'thunder', 'tidebreaker_tail', 'hullgate_tail', 'deepline_tail', 'near_miss', 'shell'],
  impacts: ['impact_stone', 'impact_metal', 'impact_ceramic', 'impact_water', 'impact_wood', 'impact_suit', 'ceramic_crack_s', 'ceramic_crack_m', 'ceramic_crack_l', 'ceramic_shatter_s', 'ceramic_shatter_m', 'ceramic_shatter_l'],
  voices: ['shard_voice', 'shard_hurt', 'shard_death', 'potter_voice', 'potter_hurt', 'potter_death', 'bellows_voice', 'bellows_hurt', 'bellows_death', 'lantern_voice', 'lantern_hurt', 'lantern_death'],
  saint: ['lantern_veil', 'saint_voice', 'saint_hurt', 'saint_death', 'saint_slam', 'saint_pour'],
  foley: ['step_stone', 'step_metal', 'step_grate', 'step_water', 'step_wood', 'step_ceramic', 'cover_slam', 'roll', 'vault', 'hurt', 'heartbeat', 'down'],
  ui: ['ui_confirm', 'ui_deny', 'ui_hover', 'ui_build', 'ui_purchase', 'wave_start', 'wave_clear'],
  place: ['rain_loop', 'rain_iron_loop', 'sea_loop', 'furnace_loop', 'drip', 'creak'],
};

// ---------------------------------------------------------------- analysis

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; }
  }
  im.fill(0);
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, half = len >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k);
      for (let i = k; i < n; i += len) {
        const j = i + half, xr = re[j] * c - im[j] * s, xi = re[j] * s + im[j] * c;
        re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi;
      }
    }
  }
}

const mono = (b) => {
  if (b.numberOfChannels === 1) return b.getChannelData(0);
  const l = b.getChannelData(0), r = b.getChannelData(1), o = new Float32Array(l.length);
  for (let i = 0; i < o.length; i++) o[i] = (l[i] + r[i]) / 2;
  return o;
};

/** cols power spectra in dB across the sound. */
function spectra(x, cols, N = 1024) {
  const re = new Float64Array(N), im = new Float64Array(N), out = [];
  for (let c = 0; c < cols; c++) {
    const mid = Math.floor(((c + 0.5) / cols) * x.length);
    for (let i = 0; i < N; i++) re[i] = (x[mid - N / 2 + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    const p = new Float32Array(N / 2);
    for (let i = 0; i < N / 2; i++) p[i] = (re[i] ** 2 + im[i] ** 2) / (N * N / 16);
    out.push(p);
  }
  return out;
}

function analyse(buf, def, take) {
  const n = buf.length, loop = !!def.loop, fails = [];
  let peak = 0, dc = 0, edge = 0, nan = false;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    let sum = 0;
    for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; sum += d[i]; if (d[i] !== d[i]) nan = true; }
    dc = Math.max(dc, Math.abs(sum / n));
    if (!loop) edge = Math.max(edge, Math.abs(d[0]), Math.abs(d[n - 1]), Math.abs(d[n - 24]));
  }
  const x = mono(buf);
  let at = 0, m = 0;
  for (let i = 0; i < n; i++) if (Math.abs(x[i]) > m) { m = Math.abs(x[i]); at = i; }
  let start = 0;
  while (start < at && Math.abs(x[start]) < m * 0.05) start++;
  // Length to -40 dB, from 5 ms blocks.
  let len = 0, best = 0;
  const block = 240, env = [];
  for (let i = 0; i + block <= n; i += block) { let s = 0; for (let j = 0; j < block; j++) s += x[i + j] ** 2; env.push(s); best = Math.max(best, s); }
  env.forEach((e, i) => { if (e > best * 1e-4) len = ((i + 1) * block) / SR; });
  let num = 0, den = 0;
  for (const p of spectra(x, 24)) for (let i = 1; i < p.length; i++) { num += p[i] * i; den += p[i]; }
  const centroid = ((num / den) * SR) / 1024;
  const level = take.lk + toDb(take.gain);
  let join = null;
  if (loop) {
    // The step across the join against the ordinary sample-to-sample steps, and the level either side.
    const steps = new Float32Array(n - 1);
    for (let i = 1; i < n; i++) steps[i - 1] = Math.abs(x[i] - x[i - 1]);
    const p999 = steps.slice().sort()[Math.floor(steps.length * 0.999)];
    const rms = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] ** 2; return Math.sqrt(s / (b - a)); };
    join = { step: Math.abs(x[0] - x[n - 1]) / p999, diff: toDb(rms(0, 7200) / rms(n - 7200, n)) };
    if (join.step > 1) fails.push('loop step');
    if (Math.abs(join.diff) > 5) fails.push('loop level');
  }
  if (nan) fails.push('NaN');
  if (peak > 0.9) fails.push('clip');
  if (dc > 0.002) fails.push('DC');
  if (edge > 0.004) fails.push('edge');
  if (def.level !== undefined && Math.abs(level - def.level) > 1.5) fails.push('level');
  return { peak, dc, edge, attack: ((at - start) / SR) * 1000, len, centroid, lk: take.lk, level, join, fails };
}

/** Loudness lost, in dB, on a speaker that rolls off below 250 Hz (fourth order), as laptops do. */
function speakerLoss(buf) {
  const w = Math.tan((Math.PI * 250) / SR), out = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: SR });
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c).slice();
    for (const q of [0.541, 1.307]) {
      const n = 1 / (1 + w / q + w * w), a1 = 2 * (w * w - 1) * n, a2 = (1 - w / q + w * w) * n;
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < d.length; i++) { const x = d[i], y = n * (x - 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; }
    }
    out.copyToChannel(d, c);
  }
  return loudness(buf) - loudness(out);
}

/** Normalised difference between two takes: 0 identical, about 1.4 unrelated. */
function difference(a, b) {
  const x = mono(a), y = mono(b), n = Math.min(x.length, y.length);
  let d = 0, s = 0;
  for (let i = 0; i < n; i++) { d += (x[i] - y[i]) ** 2; s += (x[i] ** 2 + y[i] ** 2) / 2; }
  return Math.sqrt(d / s);
}

/** Pairs that must keep this order in the finished mix, louder first. */
const ORDER = [
  ['hullgate', 'tidebreaker'], ['deepline', 'tidebreaker'], ['tidebreaker', 'explosion'], ['tidebreaker', 'potter_shot'], ['explosion', 'heavy_shot'],
  ['tidebreaker', 'ceramic_crack_m'], ['ceramic_shatter_l', 'ceramic_shatter_m'], ['ceramic_shatter_m', 'ceramic_shatter_s'],
  ['ceramic_shatter_s', 'impact_stone'], ['vent_cold', 'vent_steam'], ['overheat', 'vent_cold'], ['vent_steam', 'heat_sizzle'], ['cover_slam', 'step_stone'], ['impact_stone', 'step_metal'],
  ['step_stone', 'rain_loop'], ['potter_voice', 'step_stone'], ['saint_voice', 'bellows_voice'], ['bellows_voice', 'shard_voice'],
];

// ---------------------------------------------------------------- drawing

const heat = (v) => {
  // One hue, dark to light.
  const t = Math.max(0, Math.min(1, v));
  return [16 + 239 * t ** 0.9, 22 + 190 * t ** 1.5, 26 + 130 * t ** 2.4];
};

function wave(g, x, X, Y, W, H, colour = WAVE) {
  g.fillStyle = LINE;
  g.fillRect(X, Y + H / 2, W, 1);
  g.fillStyle = colour;
  for (let c = 0; c < W; c++) {
    let lo = 1, hi = -1;
    const a = Math.floor((c / W) * x.length), b = Math.max(a + 1, Math.floor(((c + 1) / W) * x.length));
    for (let i = a; i < b; i++) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; }
    g.fillRect(X + c, Y + H / 2 - hi * H / 2, 1, Math.max(1, (hi - lo) * H / 2));
  }
}

function sonogram(g, x, X, Y, W, H) {
  const cols = Math.min(W, 420), sp = spectra(x, cols, 2048), img = g.createImageData(W, H);
  let max = 1e-12;
  for (const p of sp) for (const v of p) if (v > max) max = v;
  for (let r = 0; r < H; r++) {
    const f = 30 * (20000 / 30) ** (1 - r / H), f2 = 30 * (20000 / 30) ** (1 - (r - 1) / H);
    const a = Math.max(1, Math.floor((f * 2048) / SR)), b = Math.max(a + 1, Math.ceil((f2 * 2048) / SR));
    for (let c = 0; c < W; c++) {
      const p = sp[Math.floor((c / W) * cols)];
      let v = 0;
      for (let i = a; i < b && i < 1024; i++) if (p[i] > v) v = p[i];
      const [R, G, B] = heat((10 * Math.log10(v / max + 1e-12) + 78) / 78), o = (r * W + c) * 4;
      img.data[o] = R; img.data[o + 1] = G; img.data[o + 2] = B; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, X, Y);
  g.font = '10px "Segoe UI"';
  g.fillStyle = DIM;
  for (const f of [100, 1000, 10000]) {
    const y = Y + H * (1 - Math.log(f / 30) / Math.log(20000 / 30));
    g.fillRect(X, y, 5, 1);
    g.fillText(f >= 1000 ? `${f / 1000}k` : f, X + 8, y + 3);
  }
}

const f1 = (v) => v.toFixed(1);

/** Punch figures from the onset (5% of peak): crest, attack, level against time and energy by band. */
function punch(x, span = 0.4) {
  let at = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > Math.abs(x[at])) at = i;
  const peak = Math.abs(x[at]);
  let on = Math.max(0, at - 720);
  while (on < at && Math.abs(x[on]) < peak * 0.05) on++;
  const rms = (a, b) => { let s = 0; const i0 = on + Math.floor(a * SR), i1 = Math.min(x.length, on + Math.floor(b * SR)); for (let i = i0; i < i1; i++) s += x[i] ** 2; return 10 * Math.log10(s / Math.max(1, i1 - i0) + 1e-12); };
  let half = on;
  while (Math.abs(x[half]) < peak * 0.5) half++;
  const N = 32768, re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = i < span * SR ? x[on + i] || 0 : 0;
  fft(re, im);
  const edges = [0, 120, 500, 2000, 6000, 24000], e = [0, 0, 0, 0, 0];
  for (let i = 1; i < N / 2; i++) { const f = (i * SR) / N; e[edges.findIndex((v) => v > f) - 1] += re[i] ** 2 + im[i] ** 2; }
  const all = e.reduce((s, v) => s + v, 0), r1 = (v) => +v.toFixed(1);
  return {
    peak: r1(toDb(peak)), crest: r1(toDb(peak) - rms(0, span)), crest50: r1(toDb(peak) - rms(0, 0.05)),
    half: +(((half - on) / SR) * 1000).toFixed(2), attack: +(((at - on) / SR) * 1000).toFixed(2),
    decay: [0, 0.02, 0.05, 0.1, 0.2, 0.28].map((t) => r1(rms(t, t + 0.02) - toDb(peak))),
    bands: e.map((v) => r1(10 * Math.log10(v / all))),
  };
}

export async function lab(ctx, api) {
  ctx.controls.enabled = false;
  const W = innerWidth, H = innerHeight, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  cv.style.cssText = 'position:fixed;inset:0;pointer-events:auto;cursor:pointer';
  ctx.ui.appendChild(cv);
  const g = cv.getContext('2d');
  const clear = () => { g.fillStyle = '#0b0f11'; g.fillRect(0, 0, W, H); };
  clear();
  g.fillStyle = INK; g.font = '20px "Segoe UI"'; g.fillText('Rendering', 40, 50);

  await api.ready;
  const view = ctx.params.get('view') || 'weapons', all = { ...api.bank, ...api.instruments };
  const report = { loadMs: api.loadMs, missing: api.missing, sounds: {}, fails: [], order: [], seconds: 0, megabytes: 0 };
  for (const [name, e] of Object.entries(all)) {
    const rows = e.takes.map((t) => analyse(t.buffer, e.def, t));
    for (const t of e.takes) { report.seconds += t.buffer.duration; report.megabytes += (t.buffer.length * t.buffer.numberOfChannels * 4) / 1048576; }
    let same = 9;
    for (let i = 1; i < e.takes.length; i++) same = Math.min(same, difference(e.takes[i - 1].buffer, e.takes[i].buffer));
    if (same < 0.12 && e.def.bus !== 'ui') report.fails.push(`${name}: takes nearly identical (${same.toFixed(2)})`);
    rows.forEach((r, i) => r.fails.forEach((f) => report.fails.push(`${name}#${i}: ${f}`)));
    const mean = (k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
    report.sounds[name] = {
      takes: rows.length, peak: Math.max(...rows.map((r) => r.peak)), dc: Math.max(...rows.map((r) => r.dc)), edge: Math.max(...rows.map((r) => r.edge)),
      attack: mean('attack'), len: mean('len'), centroid: mean('centroid'), lk: mean('lk'), level: mean('level'), want: e.def.level, differ: same === 9 ? null : same,
      join: rows[0].join, small: speakerLoss(e.takes[0].buffer),
    };
    // Anything the player must notice has to survive small speakers. Distant and bed sounds may be all low end.
    if (['weapons', 'impacts', 'enemies', 'foley'].includes(e.def.bus) && !/_far|heartbeat/.test(name) && report.sounds[name].small > 9) report.fails.push(`${name}: lost on small speakers (${f1(report.sounds[name].small)} dB)`);
  }
  for (const [a, b] of ORDER) {
    const gap = report.sounds[a].level - report.sounds[b].level;
    if (gap < 0.5) { report.fails.push(`order: ${a} should be louder than ${b}`); }
    report.order.push([a, b, +gap.toFixed(1)]);
  }

  const cells = [];
  function header(title) {
    clear();
    g.fillStyle = INK; g.font = '600 20px "Segoe UI"';
    g.fillText(title, 20, 30);
    const n = report.fails.length;
    g.font = '14px "Segoe UI"';
    g.fillStyle = n ? BAD : INK;
    g.fillText(n ? `\u2715 ${n} failed: ${report.fails.slice(0, 7).join('; ')}` : '\u2713 all checks pass', 320, 29);
    g.fillStyle = DIM;
    g.fillText(`${report.seconds.toFixed(0)} s of audio, ${report.megabytes.toFixed(0)} MB, rendered in ${report.loadMs} ms`, W - 420, 29);
  }
  /** items: [title, samples, caption, onclick, colour] */
  function grid(items, cols) {
    const rows = Math.ceil(items.length / cols), cw = Math.floor((W - 20) / cols), ch = Math.floor((H - 56) / rows);
    items.forEach(([title, x, caption, click, bad], i) => {
      const X = 14 + (i % cols) * cw, Y = 48 + Math.floor(i / cols) * ch, w = cw - 10, h = ch - 8;
      g.fillStyle = PANEL; g.fillRect(X, Y, w, h);
      g.fillStyle = bad ? BAD : INK; g.font = '600 14px "Segoe UI"'; g.fillText(title, X + 8, Y + 18);
      g.fillStyle = DIM; g.font = '12px "Segoe UI"'; g.fillText(caption, X + 8, Y + 35);
      const wh = Math.floor((h - 48) * 0.34);
      wave(g, x, X + 8, Y + 42, w - 16, wh);
      sonogram(g, x, X + 8, Y + 46 + wh, w - 16, h - 54 - wh);
      cells.push([X, Y, w, h, click]);
    });
  }
  cv.addEventListener('click', (e) => {
    for (const [X, Y, w, h, click] of cells) if (e.clientX > X && e.clientX < X + w && e.clientY > Y && e.clientY < Y + h) click?.();
  });

  const cell = (name) => {
    const s = report.sounds[name], e = all[name], b = e.takes[0].buffer;
    const caption = `peak ${f1(toDb(s.peak))}  loud ${f1(s.lk)}  in mix ${f1(s.level)} dB  attack ${f1(s.attack)} ms  centroid ${(s.centroid / 1000).toFixed(2)} kHz  ${s.len.toFixed(2)} s`;
    return [`${name}  \u00d7${s.takes}`, mono(b), caption, () => api.play(name), report.fails.some((f) => f.startsWith(`${name}#`) || f.startsWith(`${name}:`))];
  };

  // The finished mix, measured offline through the same mixer and voices as the game.
  async function through(seconds, script, master = 1) {
    const ac = new OfflineAudioContext(2, seconds * SR, SR);
    const mixer = createMixer(ac, irs);
    mixer.master.gain.value = master;
    const voices = createVoices(mixer, api.bank);
    script({ ac, mixer, voices, score: createScore(ac, api.instruments, mixer.buses.music.input, createRng(7)) });
    const b = await ac.startRendering();
    let peak = 0, sq = 0;
    for (let c = 0; c < 2; c++) for (const v of b.getChannelData(c)) { peak = Math.max(peak, Math.abs(v)); sq += v * v; }
    const res = { peak: toDb(peak), rms: 10 * Math.log10(sq / b.length / 2), loud: loudness(b), stats: voices.stats };
    if (peak > 0.97) report.fails.push('mix over -0.3 dBFS');
    return [b, res];
  }
  const say = (r) => `peak ${f1(r.peak)} dBFS  loudest 100 ms ${f1(r.loud)}  rms ${f1(r.rms)} dB  voices ${r.stats.peak}  played ${r.stats.played}  stolen ${r.stats.stolen}  culled ${r.stats.culled}`;
  const beds = (v) => {
    v.play('rain_loop', { at: 0 });
    v.play('rain_iron_loop', { at: 0, pos: { x: -15, y: 7, z: 4 } });
    v.play('sea_loop', { at: 0, pos: { x: 0, y: 1, z: -34 } });
    v.play('furnace_loop', { at: 0, pos: { x: 0, y: 1.4, z: -8 } });
  };
  let irs = null;
  if (['score', 'mix', 'gun', 'duck', 'vent'].includes(view)) irs = await renderImpulses();

  if (GROUPS[view] || view === 'instruments') {
    const names = GROUPS[view] || Object.keys(api.instruments);
    header(view);
    grid(names.map(cell), names.length > 12 ? 4 : 3);
  } else if (view === 'takes') {
    header('takes');
    const list = ['tidebreaker', 'step_stone', 'impact_stone', 'ceramic_shatter_m', 'potter_voice', 'cover_slam'];
    grid(list.flatMap((n) => [0, 1, 2, 3].map((i) => {
      const r = analyse(all[n].takes[i].buffer, all[n].def, all[n].takes[i]);
      return [`${n} #${i}`, mono(all[n].takes[i].buffer), `centroid ${(r.centroid / 1000).toFixed(2)} kHz  attack ${f1(r.attack)} ms  ${r.len.toFixed(2)} s`];
    })), 4);
  } else if (view === 'loops') {
    header('loop joins (join at centre)');
    grid([...GROUPS.place.slice(0, 4), 'vent_steam', 'heat_sizzle'].flatMap((n) => [2, 0.02].map((s) => {
      const x = mono(all[n].takes[0].buffer), h = Math.floor((s * SR) / 2), o = new Float32Array(h * 2);
      o.set(x.subarray(x.length - h)); o.set(x.subarray(0, h), h);
      const j = report.sounds[n].join;
      return [`${n}, ${s * 1000} ms around the join`, o, `step ${j.step.toFixed(2)} of the 99.9th percentile step, level change ${f1(j.diff)} dB`];
    })), 4);
  } else if (view === 'score') {
    const items = [];
    report.score = {};
    for (const s of Object.keys(STATES)) {
      const [b, r] = await through(23, ({ score }) => { score.set(s); score.schedule(22); });
      report.score[s] = { peak: r.peak, rms: r.rms, loud: r.loud };
      items.push([`music: ${s}, 8 bars`, mono(b), `peak ${f1(r.peak)}  loudest 100 ms ${f1(r.loud)}  rms ${f1(r.rms)} dB`, () => api.music(s)]);
    }
    header('score');
    grid(items, 2);
  } else if (view === 'mix') {
    const gun = { x: 0.5, y: 1.5, z: -2 };
    const shots = (v, name, t0, n, gap, pos) => { for (let i = 0; i < n; i++) v.play(name, { at: t0 + i * gap, pos, own: pos === gun }); };
    const quiet = await through(12, ({ voices, score }) => {
      beds(voices); score.set('build'); score.schedule(12);
      for (let i = 0; i < 16; i++) voices.play('step_stone', { at: 1 + i * 0.52, pos: { x: 0, y: 0, z: -2.4 } });
      voices.play('ui_purchase', { at: 4 }); voices.play('ui_build', { at: 7 });
    });
    const fight = await through(12, ({ voices, score }) => {
      beds(voices); score.set('combat'); score.schedule(12);
      for (let i = 0; i < 18; i++) {
        const at = 0.5 + i * 0.6, p = { x: Math.sin(i * 2.1) * 12, y: 1.4, z: -12 - (i % 5) * 5 };
        voices.play('potter_shot', { at, pos: p });
        voices.play('potter_shot', { at: at + 0.12, pos: p });
        voices.play('potter_voice', { at: at + 0.3, pos: p });
      }
      shots(voices, 'tidebreaker', 1, 12, 0.1, gun);
      shots(voices, 'impact_ceramic', 1.04, 12, 0.1, { x: 2, y: 1.3, z: -14 });
      voices.play('ceramic_shatter_m', { at: 2.3, pos: { x: 2, y: 1, z: -14 } });
      voices.play('vent_open', { at: 2.8, pos: gun }); voices.play('overheat', { at: 3.1, pos: gun }); voices.play('vent_cold', { at: 3.7, pos: gun });
      shots(voices, 'hullgate', 4.5, 3, 0.8, gun);
      voices.play('explosion', { at: 7.2, pos: { x: -4, y: 0.2, z: -11 } });
      voices.play('ceramic_shatter_l', { at: 7.3, pos: { x: -5, y: 1, z: -12 } });
      shots(voices, 'tidebreaker', 9, 14, 0.1, gun);
    });
    const worst = await through(6, ({ voices, score }) => {
      beds(voices); score.set('boss'); score.schedule(6);
      for (let t = 0.5; t < 5; t += 0.05) {
        const a = t * 9, p = { x: Math.cos(a) * 8, y: 1, z: Math.sin(a) * 8 };
        for (const n of ['tidebreaker', 'potter_shot', 'impact_metal', 'ceramic_shatter_l', 'step_metal', 'hullgate']) voices.play(n, { at: t, pos: p });
        if (Math.round(t * 20) % 8 === 0) { voices.play('explosion', { at: t, pos: p }); voices.play('saint_slam', { at: t, pos: p }); }
      }
    });
    report.mix = { quiet: quiet[1], fight: fight[1], worst: worst[1] };
    // Small signals must come through the limiter unchanged.
    const probe = new OfflineAudioContext(2, SR, SR), pm = createMixer(probe, irs), osc = probe.createOscillator(), og = probe.createGain();
    osc.frequency.value = 1000; og.gain.value = 0.03; osc.connect(og).connect(pm.buses.weapons.input); osc.start();
    const pb = (await probe.startRendering()).getChannelData(0).subarray(SR / 2);
    let pk = 0;
    for (const v of pb) pk = Math.max(pk, Math.abs(v));
    report.unity = toDb(pk / 0.03);
    if (Math.abs(report.unity) > 1.5) report.fails.push(`mixer gain ${f1(report.unity)} dB at low level`);
    // Cost of one play() on the live context.
    await api.context.resume();
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) api.voices.play('impact_stone', { pos: { x: i * 3 % 40, y: 1, z: -i % 37 }, gain: 0.0001 + i % 2 * 0.2 });
    report.playMicros = Math.round(((performance.now() - t0) / 200) * 1000);
    header('mix');
    grid([['quiet: build phase, walking', mono(quiet[0]), say(quiet[1])], ['fight: carbine, vent, shotgun, flask', mono(fight[0]), say(fight[1])], ['worst case: 120 loud requests a second', mono(worst[0]), say(worst[1])]], 1);
  } else if (view === 'gun') {
    const MASTER = 0.81; // the game's default master volume
    const lib = createLibrary();
    if (!await lib.ready(['shot.carbine'])) throw new Error('recordings missing');
    const raws = [0, 1, 2, 3, 4].map((i) => {
      const c = lib.get('shot.carbine', i), from = Math.floor(c.at * SR);
      return mono(c.buffer).slice(from, from + Math.floor(c.len * SR));
    });
    const cut = (b, t, len = 0.42) => mono(b).slice(Math.floor((t - 0.005) * SR), Math.floor((t + len) * SR));
    const average = (list) => {
      const o = {};
      for (const k of Object.keys(list[0])) {
        const mean = (f) => +(list.reduce((s, r) => s + f(r), 0) / list.length).toFixed(2);
        o[k] = Array.isArray(list[0][k]) ? list[0][k].map((_, i) => mean((r) => r[k][i])) : mean((r) => r[k]);
      }
      return o;
    };
    const one = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => 0.5 + i * 2.6), rapid = Array.from({ length: 30 }, (_, i) => 0.5 + i * 0.1);
    const fire = (times) => ({ voices }) => times.forEach((at) => voices.play('tidebreaker', { at, own: true }));
    const [single, sr] = await through(21.5, fire(one), MASTER), [auto, ar] = await through(6, fire(rapid), MASTER);
    // Voices expect their events in time order, as in play.
    const war = (mine) => ({ voices, score }) => {
      beds(voices); score.set('combat'); score.schedule(21);
      const list = mine.map((at) => ['tidebreaker', { at, own: true }]);
      for (let i = 0; i < 60; i++) list.push(['potter_shot', { at: 0.4 + i * 0.33, pos: { x: Math.sin(i * 2.1) * 12, y: 1.4, z: -12 - (i % 5) * 5 } }]);
      for (let i = 0; i < 6; i++) list.push(['potter_voice', { at: 1 + i * 3, pos: { x: 4 - i, y: 1.4, z: -14 } }]);
      list.sort((a, b) => a[1].at - b[1].at).forEach(([name, o]) => voices.play(name, o));
    };
    const [rest] = await through(21.5, war([]), MASTER);
    const [fight, fr] = await through(21.5, war(one), MASTER);
    const loud = (b, a, z) => { const x = mono(b), i0 = Math.floor(a * SR), i1 = Math.floor(z * SR); let q = 0; for (let i = i0; i < i1; i++) q += x[i] ** 2; return 10 * Math.log10(q / (i1 - i0) + 1e-12); };
    const peaks = rapid.map((t) => punch(cut(auto, t, 0.09), 0.08).peak);
    const l = single.getChannelData(0), r = single.getChannelData(1), folded = new AudioBuffer({ length: l.length, numberOfChannels: 2, sampleRate: SR });
    folded.copyToChannel(mono(single), 0); folded.copyToChannel(mono(single), 1);
    report.gun = {
      raw: average(raws.map((x) => punch(x))), take: average(all.tidebreaker.takes.map((t) => punch(mono(t.buffer)))),
      single: average(one.map((t) => punch(cut(single, t)))), fight: average(one.map((t) => punch(cut(fight, t)))),
      overFight: +average(one.map((t) => ({ d: loud(fight, t, t + 0.1) - loud(rest, t, t + 0.1) }))).d.toFixed(1),
      auto: { peakSpread: +(Math.max(...peaks) - Math.min(...peaks)).toFixed(1), gapFirst: +loud(auto, 0.67, 0.695).toFixed(1), gapMid: +loud(auto, 1.97, 1.995).toFixed(1), gapLast: +loud(auto, 3.27, 3.295).toFixed(1) },
      mono: +(loudness(folded) - loudness(single)).toFixed(1), peaks: [sr.peak, ar.peak, fr.peak],
    };
    header('gun');
    const tell = (p) => `peak ${p.peak}  crest ${p.crest} / ${p.crest50} (50 ms)  attack ${p.half} ms to half, ${p.attack} ms to peak  decay ${p.decay.map((v) => Math.round(v)).join(' ')}  bands ${p.bands.map((v) => Math.round(v)).join(' ')}`;
    grid([
      ['raw shot.carbine', raws[0], tell(report.gun.raw)], ['Tidebreaker in the finished mix', cut(single, one[0]), tell(report.gun.single)],
      ['raw shot.carbine, first 30 ms', raws[0].slice(0, 1440), 'one recording'], ['Tidebreaker, first 30 ms', cut(single, one[0], 0.025), 'one shot'],
      ['30 rounds at 600 rpm', mono(auto), `peaks within ${report.gun.auto.peakSpread} dB, level between shots ${report.gun.auto.gapFirst}, ${report.gun.auto.gapMid}, ${report.gun.auto.gapLast} dB`],
      ['same gun in a fight', mono(fight), `${tell(report.gun.fight)}`],
    ], 2);
  } else if (view === 'vent') {
    /**
     * Runs gunheat.js at 60 frames a second against a stand-in gun, on a clock of its own, before rendering starts.
     * script: [[time, step(heat, gun, play)], ...]; only keeps one sound.
     */
    const cool = (seconds, heat0, script, { fall = 1 / 1.6, only } = {}) => {
      const gun = { hud: { heat: heat0, banked: 0, vent: null } };
      return through(seconds, ({ ac, mixer }) => {
        let clock = 0;
        const timed = new Proxy(ac, { get: (o, k) => (k === 'currentTime' ? clock : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) });
        const voices = createVoices({ ...mixer, ac: timed }, api.bank);
        const play = (name, o) => (only && name !== only ? null : voices.play(name, o));
        const heat = createGunHeat({ play, now: () => clock, weapons: () => gun, body: () => null });
        const todo = script.slice();
        for (let n = 1; n < seconds * 60; n++) {
          clock = n / 60;
          if (gun.hud.vent && gun.hud.heat > 0) { gun.hud.heat = Math.max(0, gun.hud.heat - fall / 60); if (!gun.hud.heat) heat.cold({}); }
          while (todo.length && todo[0][0] <= clock) todo.shift()[1](heat, gun, play);
          heat.update();
          voices.update();
        }
      }, 0.81);
    };
    const near = { x: 0.3, y: 1.4, z: -2.2 };
    const open = (h, g) => { g.hud.vent = { from: g.hud.heat }; h.start({ pos: near, heat: g.hud.heat }); };
    const shut = (h, g) => { g.hud.vent = null; h.end({ pos: near, heat: g.hud.heat }); };
    const shot = (h, g, play) => { play('tidebreaker', { own: true }); h.fired(); };
    const db10 = (b, a, z) => { let q = 0; const x = mono(b), i0 = Math.floor(a * SR), i1 = Math.floor(z * SR); for (let i = i0; i < i1; i++) q += x[i] ** 2; return +(10 * Math.log10(q / (i1 - i0) + 1e-12)).toFixed(1); };
    /** Seconds after t until 10 ms blocks stay `down` dB under the level just before t. */
    const gone = (b, t, down) => { const from = db10(b, t - 0.06, t); let last = 0; for (let u = 0; u < 1; u += 0.01) if (db10(b, t + u, t + u + 0.01) > from - down) last = u + 0.01; return +last.toFixed(2); };
    const held = [[0.5, open], [2.4, shut]], tapped = [[0.5, open], [0.58, shut]], part = [[0.5, open], [1.2, shut]];
    const [full] = await cool(4, 1, held), [steamed] = await cool(4, 1, held, { only: 'vent_steam' });
    const [tap] = await cool(2, 0.7, tapped), [tapSteam] = await cool(2, 0.7, tapped, { only: 'vent_steam' });
    const [partial] = await cool(3, 1, part), [partSteam] = await cool(3, 1, part, { only: 'vent_steam' });
    const [long] = await cool(15, 1, [[0.5, open]], { only: 'vent_steam', fall: 1e-6 });
    const [swapped] = await cool(3, 1, [[0.5, open], [1, (h, g) => { g.hud.vent = null; }]], { only: 'vent_steam' });
    const burst = Array.from({ length: 6 }, (_, i) => [0.5 + i * 0.1, shot]);
    const [jam] = await cool(3, 1, [...burst, [1.0, (h) => h.locked({ pos: near })]]);
    const bank = [[0.1, (h, g) => { g.hud.banked = 1; }], ...Array.from({ length: 6 }, (_, i) => [2.5 + i * 0.1, shot])];
    const [rest] = await cool(6, 0.95, bank), [sizzle] = await cool(6, 0.95, bank, { only: 'heat_sizzle' });
    const blocks = Array.from({ length: 130 }, (_, i) => db10(long, 1.5 + i * 0.1, 1.6 + i * 0.1));
    report.vent = {
      steamByTime: [0.6, 0.9, 1.2, 1.5, 1.8, 2].map((t) => db10(steamed, t, t + 0.08)),
      offAfterRelease: gone(partSteam, 1.2, 25), offAfterTap: gone(tapSteam, 0.58, 25), offAfterCold: db10(steamed, 2.5, 2.6),
      steadyFor13s: +(Math.max(...blocks) - Math.min(...blocks)).toFixed(1), afterSwap: db10(swapped, 1.6, 1.8),
      /** First 60 ms against the settled level: a swell must not start with a burst. */
      burst: { steam: +(db10(long, 0.5, 0.56) - db10(long, 2, 3)).toFixed(1), sizzle: +(db10(sizzle, 0.1, 0.16) - db10(sizzle, 1.5, 2.4)).toFixed(1) },
      shutPeakAfter: +(punch(mono(partial).slice(Math.floor(1.2 * SR), Math.floor(1.45 * SR)), 0.2).attack).toFixed(0),
      lock: { lastShot: db10(jam, 1, 1.05), between: db10(jam, 1.08, 1.1), latch: Math.max(db10(jam, 1.11, 1.16), db10(jam, 1.2, 1.25)), later: db10(jam, 2, 2.1) },
      sizzle: { rest: db10(sizzle, 1.5, 2.4), firing: db10(sizzle, 2.6, 3.1), back: db10(sizzle, 4.6, 5.6) },
    };
    if (report.vent.offAfterRelease > 0.12 || report.vent.offAfterTap > 0.12) report.fails.push('steam hangs on after release');
    if (Math.max(report.vent.burst.steam, report.vent.burst.sizzle) > 2) report.fails.push('a swell starts with a burst');
    if (report.vent.steadyFor13s > 4) report.fails.push('held steam is uneven');
    if (report.vent.sizzle.firing > -80) report.fails.push('sizzle heard during fire');
    header('vent');
    const V = report.vent;
    grid([
      ['held from red line to cold, then released', mono(full), `steam ${V.steamByTime.join(', ')} dB over the vent`], ['released part way', mono(partial), `steam down 25 dB after ${V.offAfterRelease} s`],
      ['80 ms tap', mono(tap), `steam down 25 dB after ${V.offAfterTap} s`], ['steam alone, held 14 s', mono(long), `100 ms levels within ${V.steadyFor13s} dB`],
      ['six rounds, then the lock', mono(jam), `last shot ${V.lock.lastShot}, gap ${V.lock.between}, latch ${V.lock.latch} dB`], ['banked heat at rest, six rounds, rest', mono(rest), `sizzle ${V.sizzle.rest}, firing ${V.sizzle.firing}, back ${V.sizzle.back} dB`],
    ], 2);
  } else if (view === 'duck') {
    // The score alone, then the same bars with 12 rounds' worth of side-dip. Outside the dip they must be the same samples.
    const first = 4, last = 5.1, bars = (dip) => through(12, ({ mixer, score }) => {
      // Instruments remember their last take; both renders have to start from the same memory.
      for (const e of Object.values(api.instruments)) e.last = -1;
      score.set('combat'); score.schedule(12);
      if (dip) for (let i = 0; i < 12; i++) mixer.yieldToGun(first + i * 0.1);
    });
    const [plain] = await bars(false), [dipped] = await bars(true), a = mono(plain), b = mono(dipped);
    const ratio = (t) => { let x = 0, y = 0; for (let i = Math.floor(t * SR); i < (t + 0.02) * SR; i++) { x += a[i] ** 2; y += b[i] ** 2; } return 10 * Math.log10((y + 1e-14) / (x + 1e-14)); };
    let before = 0, deepest = 0, back = null;
    for (let i = 0; i < first * SR; i++) before = Math.max(before, Math.abs(a[i] - b[i]));
    for (let t = first; t < 11; t += 0.02) { const d = ratio(t); deepest = Math.min(deepest, d); if (Math.abs(d) > 0.1) back = t + 0.02 - last; }
    let after = 0;
    for (let i = Math.floor(8 * SR); i < b.length; i++) after = Math.max(after, Math.abs(a[i] - b[i]));
    report.duck = { before, deepest: +deepest.toFixed(1), backWithin: +back.toFixed(2), after };
    if (before > 1e-6 || after > 1e-5) report.fails.push('score changed outside the dip');
    header('duck');
    grid([['score alone', a, 'combat'], ['score under 12 rounds', b, `deepest ${f1(deepest)} dB, within 0.1 dB of normal ${back.toFixed(2)} s after the last round`]], 1);
  } else {
    header('table');
    const names = Object.keys(report.sounds), per = Math.ceil(names.length / 2);
    g.font = '13px Consolas';
    g.fillStyle = INK;
    for (const c of [0, 1]) g.fillText('sound                n   peak   loud  inmix   want  attack  centroid   len  differ  small', 20 + c * (W / 2), 62);
    names.forEach((n, i) => {
      const s = report.sounds[n];
      g.fillStyle = report.fails.some((f) => f.startsWith(`${n}#`) || f.startsWith(`${n}:`)) ? BAD : DIM;
      g.fillText(`${n.padEnd(19)}${String(s.takes).padStart(3)}${f1(toDb(s.peak)).padStart(7)}${f1(s.lk).padStart(7)}${f1(s.level).padStart(7)}${String(s.want ?? '').padStart(7)}${f1(s.attack).padStart(8)}${String(Math.round(s.centroid)).padStart(10)}${s.len.toFixed(2).padStart(6)}${(s.differ === null ? '' : s.differ.toFixed(2)).padStart(8)}${f1(s.small).padStart(7)}`,
        20 + Math.floor(i / per) * (W / 2), 84 + (i % per) * Math.min(21, (H - 100) / per));
    });
  }
  window.__AUDIO = report;
  window.__AUDIO_DONE = true;
}
