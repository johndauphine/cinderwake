/**
 * Synthesis kit: small layers (noise bursts, tones, modal banks, debris) rendered through an OfflineAudioContext.
 * Recipes in sounds.js and instruments.js describe a sound as a stack of these layers.
 */
import { createRng } from '../core/context.js';

export const SR = 48000;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- shared noise

let beds = null;
/** Three seconds of each colour, shared by every render; layers start at random offsets. */
function noiseBeds() {
  if (beds) return beds;
  const n = SR * 3, r = createRng(90210);
  const white = new Float32Array(n), pink = new Float32Array(n), brown = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, br = 0;
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1;
    white[i] = w;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    pink[i] = b0 + b1 + b2 + w * 0.1848;
    br = br * 0.996 + w * 0.06;
    brown[i] = br;
  }
  const toBuffer = (d) => {
    let mean = 0, sq = 0;
    for (const v of d) mean += v;
    mean /= n;
    for (let i = 0; i < n; i++) { d[i] -= mean; sq += d[i] * d[i]; }
    const g = 0.4 / Math.sqrt(sq / n);
    // The bed itself loops, so its ends are blended to keep long layers free of ticks.
    const x = 2400, out = new Float32Array(n - x);
    for (let i = 0; i < n - x; i++) out[i] = d[i] * g;
    for (let i = 0; i < x; i++) {
      const p = (i / x) * Math.PI / 2;
      out[i] = (d[i] * Math.sin(p) + d[n - x + i] * Math.cos(p)) * g;
    }
    const b = new AudioBuffer({ length: out.length, numberOfChannels: 1, sampleRate: SR });
    b.copyToChannel(out, 0);
    return b;
  };
  beds = { white: toBuffer(white), pink: toBuffer(pink), brown: toBuffer(brown) };
  return beds;
}

const curves = new Map();
/** Odd saturation curve, so it adds no DC. */
function curve(drive) {
  const key = Math.round(drive * 10);
  if (!curves.has(key)) {
    const c = new Float32Array(2049), n = Math.tanh(drive);
    for (let i = 0; i < 2049; i++) c[i] = Math.tanh((i / 1024 - 1) * drive) / n;
    curves.set(key, c);
  }
  return curves.get(key);
}

// ---------------------------------------------------------------- modal banks

/** Partial ratios. `damp` is how much faster high partials die; `split` detunes doublets so tubes beat. */
const MATERIAL = {
  bar: { ratios: [1, 2.756, 5.404, 8.933, 13.34], damp: 0.55, split: 0 },
  tube: { ratios: [1, 2.74, 5.31, 8.61, 12.6, 17.1], damp: 0.6, split: 0.0035 },
  plate: { ratios: [1, 1.72, 2.45, 3.08, 3.66, 4.41, 5.2, 6.07, 7.13, 8.4, 9.9, 11.7], damp: 0.5, split: 0 },
  shell: { ratios: [1, 1.47, 2.09, 2.56, 3.39, 4.11, 4.86, 6.02, 7.3], damp: 0.75, split: 0 },
  bowl: { ratios: [1, 2.01, 2.83, 4.22, 5.9, 8.1], damp: 0.7, split: 0.0022 },
};

function addMode(out, at, f, amp, decay) {
  if (f > SR * 0.43 || f < 15) return;
  const w = (TAU * f) / SR, rr = Math.exp(-6.9 / (decay * SR));
  const c = 2 * rr * Math.cos(w), d = rr * rr;
  const n = Math.min(out.length - at, Math.ceil(decay * SR * 1.15));
  let y2 = 0, y1 = amp * rr * Math.sin(w);
  for (let i = 1; i < n; i++) {
    out[at + i] += y1;
    const y = c * y1 - d * y2;
    y2 = y1; y1 = y;
  }
}

function strike(out, at, o, r) {
  const m = MATERIAL[o.mat || 'bar'], bright = o.bright ?? 0.6, jitter = o.jitter ?? 0.015;
  m.ratios.forEach((ratio, i) => {
    const f = o.f * ratio * (1 + (r() * 2 - 1) * jitter);
    const amp = (o.amp ?? 1) * bright ** i * (0.65 + 0.35 * r());
    const dec = Math.max(0.004, o.d * ratio ** -m.damp);
    if (m.split) {
      addMode(out, at, f * (1 - m.split), amp * 0.55, dec);
      addMode(out, at, f * (1 + m.split), amp * 0.55, dec * 0.92);
    } else addMode(out, at, f, amp, dec);
  });
}

// ---------------------------------------------------------------- the kit

export class Kit {
  constructor({ dur, ch = 1, seed = 1, lib = null }) {
    this.lib = lib;
    this.dur = dur;
    this.ch = ch;
    this.r = createRng(seed);
    this.ac = new OfflineAudioContext(ch, Math.ceil(dur * SR), SR);
    this.out = this.filter('highpass', 22, 0.7);
    this.out.connect(this.ac.destination);
  }

  /** v, moved by up to +-pct. */
  vary = (v, pct = 0.05) => v * (1 + (this.r() * 2 - 1) * pct);

  filter(type, f, q = 0.7) {
    const b = this.ac.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }

  /** Filters and drive from the options, in series. Returns [first, last]. */
  colour(o, t) {
    const chain = [];
    const add = (type, key, q) => {
      if (!o[key]) return;
      const f = this.filter(type, o[key], q);
      const to = o[`${key}To`];
      if (to) {
        f.frequency.setValueAtTime(o[key], t);
        f.frequency.exponentialRampToValueAtTime(to, t + (o.sweep ?? o.d ?? 0.1));
      }
      chain.push(f);
    };
    add('highpass', 'hp', 0.7);
    add('lowpass', 'lp', o.lpq ?? 0.7);
    add('bandpass', 'bp', o.q ?? 1);
    if (o.drive) {
      const s = this.ac.createWaveShaper();
      s.curve = curve(o.drive);
      s.oversample = '2x';
      chain.push(s);
    }
    if (!chain.length) chain.push(this.ac.createGain());
    for (let i = 1; i < chain.length; i++) chain[i - 1].connect(chain[i]);
    return [chain[0], chain.at(-1)];
  }

  life(o) { return (o.a ?? 0.001) + (o.h ?? 0) + (o.d ?? 0.1) * 1.12; }

  /** Colour, then attack / hold / decay (d is the time to -60 dB), then pan. Returns the input node. */
  strip(o, t) {
    const { ac } = this, [first, last] = this.colour(o, t);
    const amp = ac.createGain(), a = o.a ?? 0.001, h = o.h ?? 0, peak = o.gain ?? 1;
    amp.gain.setValueAtTime(0, 0);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(peak, t + a);
    amp.gain.setTargetAtTime(0, t + a + h, (o.d ?? 0.1) / 6.9);
    last.connect(amp);
    let tail = amp;
    if (o.am) {
      const g = ac.createGain(), lfo = ac.createOscillator(), depth = ac.createGain();
      g.gain.value = 1 - o.am.depth / 2;
      depth.gain.value = o.am.depth / 2;
      lfo.type = o.am.type || 'sine';
      lfo.frequency.setValueAtTime(o.am.f, t);
      if (o.am.fTo) lfo.frequency.exponentialRampToValueAtTime(o.am.fTo, t + this.life(o));
      lfo.connect(depth).connect(g.gain);
      lfo.start(t);
      tail.connect(g);
      tail = g;
    }
    if (o.pan && this.ch === 2) {
      const p = ac.createStereoPanner();
      p.pan.value = o.pan;
      tail.connect(p);
      tail = p;
    }
    tail.connect(o.to || this.out);
    return first;
  }

  /** Shaped noise. `wide` plays two decorrelated copies left and right. */
  burst(o) {
    if (o.wide && this.ch === 2) {
      const w = o.wide;
      this.burst({ ...o, wide: 0, pan: -w });
      this.burst({ ...o, wide: 0, pan: w });
      return;
    }
    const t = o.t ?? 0, s = this.ac.createBufferSource(), bed = noiseBeds()[o.noise || 'white'];
    s.buffer = bed;
    s.loop = true;
    s.playbackRate.value = o.rate ?? 1;
    s.connect(this.strip(o, t));
    s.start(t, this.r() * (bed.duration - 0.1));
    s.stop(t + this.life(o));
  }

  /** Pitched layer: f slides to fTo over glide; det is a list of cents for stacked ranks. */
  tone(o) {
    const { ac } = this, t = o.t ?? 0, end = t + this.life(o), input = this.strip(o, t);
    const ranks = o.det || [0];
    const mix = ac.createGain();
    mix.gain.value = 1 / Math.sqrt(ranks.length);
    mix.connect(input);
    for (const cents of ranks) {
      const osc = ac.createOscillator();
      if (o.partials) {
        const im = new Float32Array(o.partials.length + 1);
        im.set(o.partials, 1);
        osc.setPeriodicWave(ac.createPeriodicWave(new Float32Array(im.length), im));
      } else osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.f, t);
      if (o.fTo) osc.frequency.exponentialRampToValueAtTime(o.fTo, t + (o.glide ?? o.d ?? 0.1));
      osc.detune.value = cents;
      if (o.wander) this.wander(osc.detune, t, end - t, o.wander.cents, o.wander.rate, cents);
      if (o.vib) {
        const l = ac.createOscillator(), g = ac.createGain();
        l.frequency.value = o.vib.f;
        g.gain.value = o.vib.cents;
        l.connect(g).connect(osc.detune);
        l.start(t);
      }
      if (o.fm) {
        const m = ac.createOscillator(), g = ac.createGain();
        m.frequency.value = o.f * o.fm.r;
        g.gain.setValueAtTime(o.f * o.fm.i, t);
        g.gain.setTargetAtTime(0, t, (o.fm.d ?? 0.1) / 4);
        m.connect(g).connect(osc.frequency);
        m.start(t);
      }
      osc.connect(mix);
      osc.start(t);
      osc.stop(end);
    }
  }

  /** Smooth random walk on a parameter, for anything that should feel stressed or alive. */
  wander(param, t, dur, depth, rate = 6, base = 0) {
    const n = Math.max(3, Math.ceil(dur * rate) + 1), pts = new Float32Array(n);
    let v = 0;
    for (let i = 0; i < n; i++) {
      v = v * 0.6 + (this.r() * 2 - 1) * depth * 0.8;
      pts[i] = base + v;
    }
    const steps = n * 12, c = new Float32Array(steps);
    for (let i = 0; i < steps; i++) {
      const x = (i / (steps - 1)) * (n - 1), k = Math.min(n - 2, Math.floor(x)), u = x - k, s = u * u * (3 - 2 * u);
      c[i] = pts[k] * (1 - s) + pts[k + 1] * s;
    }
    param.setValueCurveAtTime(c, t, dur);
  }

  /** Plays samples made in JS through a strip. */
  data(samples, o) {
    const b = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate: SR });
    b.copyToChannel(samples, 0);
    const s = this.ac.createBufferSource();
    s.buffer = b;
    s.connect(this.strip({ a: 0.0002, h: samples.length / SR, d: 0.02, ...o }, o.t ?? 0));
    s.start(o.t ?? 0);
  }

  /**
   * A recording from the library, scaled so that gain 1 means a peak of 1. i picks the take (random if left out),
   * skip and len trim it in seconds, lead starts it that long before its loudest moment; the rest are strip options.
   */
  clip(group, o = {}) {
    const c = this.lib.get(group, o.i ?? Math.floor(this.r() * this.lib.count(group)));
    const t = o.t ?? 0, rate = o.rate ?? 1, skip = o.lead === undefined ? o.skip ?? 0 : Math.max(0, c.peakAt - o.lead), used = Math.min(o.len ?? 99, c.len - skip), span = used / rate;
    const a = o.a ?? 0.0003, d = o.d ?? Math.min(0.08, span * 0.3), h = o.h ?? Math.max(0, span - a - d);
    const s = this.ac.createBufferSource();
    s.buffer = c.buffer;
    s.playbackRate.value = rate;
    s.connect(this.strip({ ...o, a, h, d, gain: (o.gain ?? 1) / c.peak }, t));
    s.start(t, c.at + skip, used);
  }

  /** Runs another recipe at a lower level beneath this one. */
  under(make, i, level) {
    const g = this.ac.createGain(), out = this.out;
    g.gain.value = level;
    g.connect(out);
    this.out = g;
    make(this, i);
    this.out = out;
  }

  /** One struck object. mat, f (lowest partial), d (decay to -60 dB), bright (level ratio between partials). */
  modes(o) {
    const len = Math.min(this.dur - (o.t ?? 0), o.d * 1.2 + 0.01);
    if (len <= 0.002) return;
    const s = new Float32Array(Math.ceil(len * SR));
    strike(s, 0, o, this.r);
    this.data(s, { t: o.t, gain: o.gain, hp: o.hp, lp: o.lp, drive: o.drive, pan: o.pan, to: o.to });
  }

  /**
   * A scatter of small strikes: debris, chain, rattles. Times cluster at the start when `skew` is above 1.
   * fLo..fHi are picked on a log scale and later pieces are quieter.
   */
  pings(o) {
    const t = o.t ?? 0, len = Math.min(this.dur - t, o.span + o.d * 1.5);
    const s = new Float32Array(Math.ceil(len * SR)), r = this.r;
    for (let i = 0; i < o.n; i++) {
      const u = r() ** (o.skew ?? 1.8);
      strike(s, Math.floor(u * o.span * SR), {
        mat: o.mat || 'shell', bright: o.bright ?? 0.55, jitter: 0.05,
        f: o.fLo * (o.fHi / o.fLo) ** r(),
        d: o.d * (0.4 + r()),
        amp: (0.25 + 0.75 * r() * r()) * (1 - u * (o.fade ?? 0.75)),
      }, r);
    }
    this.data(s, { t, gain: o.gain, hp: o.hp, lp: o.lp, drive: o.drive, pan: o.pan, to: o.to });
  }

  /** Shared colour for several layers. Returns the node to use as `to`. */
  bus(o = {}) {
    const [first, last] = this.colour(o, 0), g = this.ac.createGain();
    g.gain.value = o.gain ?? 1;
    last.connect(g).connect(o.to || this.out);
    return first;
  }

  /** Discrete echoes of a bus: [[delay s, gain, low-pass Hz], ...]. Returns a node that feeds dry and echoes. */
  echo(taps, to = this.out) {
    const input = this.ac.createGain();
    input.connect(to);
    for (const [t, g, lp] of taps) {
      const d = this.ac.createDelay(2), v = this.ac.createGain(), f = this.filter('lowpass', lp);
      d.delayTime.value = t;
      v.gain.value = g;
      input.connect(d).connect(f).connect(v).connect(to);
    }
    return input;
  }

  render() { return this.ac.startRendering(); }
}

// ---------------------------------------------------------------- finishing and measuring

const PEAK = 0.891; // -1 dBFS

/** Trims, removes DC, fades the ends (or folds the loop) and normalises to -1 dBFS. */
export function finish(buf, { loop = 0, dense = 0 } = {}) {
  const ch = buf.numberOfChannels;
  let data = [];
  for (let c = 0; c < ch; c++) data.push(buf.getChannelData(c));
  if (loop) {
    const x = Math.floor(loop * SR), len = buf.length - x;
    data = data.map((d) => {
      const o = d.slice(0, len);
      for (let i = 0; i < x; i++) {
        const p = (i / x) * Math.PI / 2;
        o[i] = d[i] * Math.sin(p) + d[len + i] * Math.cos(p);
      }
      return o;
    });
  } else {
    let peak = 0, end = 0;
    for (const d of data) for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    const floor = peak * 0.0003;
    for (const d of data) for (let i = d.length - 1; i > end; i--) if (Math.abs(d[i]) > floor) { end = i; break; }
    data = data.map((d) => d.slice(0, Math.min(d.length, end + 480)));
  }
  if (dense) {
    let top = 1e-9;
    for (const d of data) for (let i = 0; i < d.length; i++) top = Math.max(top, Math.abs(d[i]));
    for (const d of data) for (let i = 0; i < d.length; i++) d[i] = Math.tanh((d[i] / top) * dense);
  }
  let peak = 1e-9;
  for (const d of data) {
    let mean = 0;
    for (let i = 0; i < d.length; i++) mean += d[i];
    mean /= d.length;
    for (let i = 0; i < d.length; i++) d[i] -= mean;
    if (!loop) {
      const fin = 16, fout = Math.min(Math.floor(d.length * 0.12), 2400);
      for (let i = 0; i < fin; i++) d[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fin);
      for (let i = 0; i < fout; i++) d[d.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fout);
    }
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  }
  const g = PEAK / peak;
  const out = new AudioBuffer({ length: data[0].length, numberOfChannels: ch, sampleRate: SR });
  data.forEach((d, c) => {
    for (let i = 0; i < d.length; i++) d[i] *= g;
    out.copyToChannel(d, c);
  });
  return out;
}

/** Loudest 100 ms, K-weighted (BS.1770 filters at 48 kHz), in dB. The mix is levelled from this. */
export function loudness(buf) {
  const win = Math.min(4800, buf.length), hop = Math.max(1, win >> 2), n = Math.floor((buf.length - win) / hop) + 1;
  const sums = new Float64Array(Math.ceil(buf.length / hop) + 1);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0;
    for (let i = 0; i < d.length; i++) {
      const x = d[i];
      const y = 1.53512486 * x - 2.69169619 * x1 + 1.19839281 * x2 + 1.69065929 * y1 - 0.73248077 * y2;
      const u = y - 2 * y1 + y2 + 1.99004745 * u1 - 0.99007225 * u2;
      x2 = x1; x1 = x; y2 = y1; y1 = y; u2 = u1; u1 = u;
      sums[(i / hop) | 0] += u * u;
    }
  }
  let best = 1e-12;
  for (let i = 0; i < n; i++) best = Math.max(best, sums[i] + sums[i + 1] + sums[i + 2] + sums[i + 3]);
  return 10 * Math.log10(best / win) - 0.691;
}

// ---------------------------------------------------------------- impulse responses

/**
 * Convolution responses, stereo.
 * hall: roofless basalt casting hall. Early slaps from walls 24 to 32 m apart, dark dense tail, iron flutter.
 * outdoor: cliffs and open water. Few late, dull echoes over a thin tail.
 */
export async function impulse(kind) {
  const hall = kind === 'hall', k = new Kit({ dur: hall ? 2.4 : 3.6, ch: 2, seed: hall ? 501 : 502 });
  const spec = hall
    ? { bands: [[120, 2.1, 0.5], [420, 1.9, 0.62], [1300, 1.45, 0.5], [3600, 0.8, 0.32], [8200, 0.38, 0.16]], start: 0.018, rise: 0.03 }
    : { bands: [[100, 3.2, 0.3], [330, 2.8, 0.26], [900, 1.9, 0.14], [2600, 0.9, 0.05]], start: 0.09, rise: 0.22 };
  for (const [f, d, g] of spec.bands) {
    k.burst({ t: spec.start, bp: f, q: 0.75, a: spec.rise, d, gain: g, wide: 1 });
  }
  const taps = hall
    ? [[0.011, 0.9, 7000], [0.023, 0.75, 6200], [0.037, 0.8, 5200], [0.052, 0.55, 4600], [0.071, 0.6, 4200], [0.094, 0.45, 3600], [0.128, 0.36, 3000], [0.171, 0.3, 2600]]
    : [[0.16, 0.8, 2600], [0.29, 0.5, 2000], [0.47, 0.62, 1500], [0.74, 0.36, 1100], [1.08, 0.26, 800]];
  taps.forEach(([t, g, lp], i) => {
    k.burst({ t: k.vary(t, 0.06), lp, a: 0.0004, d: hall ? 0.012 : 0.07, gain: g * 1.6, pan: (i % 2 ? 1 : -1) * (0.35 + 0.5 * k.r()) });
  });
  if (hall) k.modes({ t: 0.03, mat: 'plate', f: 230, d: 0.9, bright: 0.8, gain: 0.03 });
  return finish(await k.render());
}
