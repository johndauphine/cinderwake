/** Canvas-drawn gauge faces. Each redraws only when the value it shows has moved by a visible amount. */
import { el, canvas, setText, setTransform, setOpacity, play } from './dom.js';

const INK = '#e9e5d6', BRASS = '#d9ac5c', EMBER = '#ff8436', HOT = '#ffc36b', GLASS = 'rgba(13,18,20,.62)';
const TAU = Math.PI * 2;

/** Radial tick marks between two angles (0 is up, clockwise), every fifth one long. */
function ticks(g, r, n, a0, a1, short, long, every = 5, lit = -1, on = INK, off = 'rgba(233,229,214,.55)') {
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, s = Math.sin(a), c = -Math.cos(a), l = i % every ? short : long;
    g.strokeStyle = i <= lit ? on : off;
    g.lineWidth = i % every ? 0.05 : 0.085;
    g.beginPath(); g.moveTo(s * r, c * r); g.lineTo(s * (r - l), c * (r - l)); g.stroke();
  }
}
const arc = (g, r, a0, a1, w, style) => {
  g.beginPath(); g.arc(0, 0, r, a0 - Math.PI / 2, a1 - Math.PI / 2); g.lineWidth = w; g.strokeStyle = style; g.stroke();
};
const disc = (g, r) => { g.fillStyle = GLASS; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); };

const A0 = -2.36, A1 = 2.36, angle = (v) => A0 + (A1 - A0) * v;

/**
 * Heat dial. The needle climbs with heat. During a vent it falls back, and the clean window is a bright notch cut
 * into the scale that the needle passes through, so the timing is read off the same instrument.
 */
export function createDial(parent) {
  const root = el('div', 'dial', parent);
  el('div', 'back', root);
  const face = el('div', 'faces', root), c = canvas(face, '', 5.8);
  const needle = el('div', 'needle', face, '<i></i>'), flash = el('div', 'flash', root), cue = el('div', 'cue', root), key = el('b', '', cue);
  let px = 0, shown = '';
  return {
    root,
    scale(p) { px = p; shown = ''; },
    burst(kind, calm) {
      flash.style.borderColor = kind === 'clean' ? HOT : EMBER;
      play(flash, [{ opacity: calm ? 0.5 : 1, transform: 'scale(1)' }, { opacity: 0, transform: `scale(${kind === 'clean' ? 1.45 : 0.85})` }], { duration: 420 });
    },
    /** @param hidden true while something else needs the space */
    update(st, usingPad, hidden = false) {
      setOpacity(root, hidden ? 0 : 1);
      const v = st.vent, pos = v ? v.from * (1 - v.t) : st.heat;
      const inside = v && !v.missed && v.t >= v.a && v.t <= v.b;
      setTransform(needle, `rotate(${angle(pos).toFixed(3)}rad)`);
      // At rest the linework dims, but the dark backing stays, so the dial can always be found.
      setOpacity(face, v || st.heat > 0.02 || st.boost > 0 ? 1 : 0.72);
      setText(key, usingPad ? 'RB' : 'R');
      // Prompt to vent when hot, and again inside the window.
      setOpacity(cue, inside ? 1 : !v && st.heat > 0.72 ? 0.9 : 0);
      const sig = `${Math.round(st.heat * 120)}|${v ? `${v.a}${v.b}${v.from.toFixed(2)}${v.missed}${inside}` : ''}|${Math.round(st.boost * 40)}|${px}`;
      if (sig === shown) return;
      shown = sig;
      const g = c.g;
      c.fit(px); c.clear();
      ticks(g, 2.4, 30, A0, A1, 0.2, 0.36, 5);
      // Red-line sector: the last fifth of the scale.
      arc(g, 2.4, angle(0.8), A1, 0.1, EMBER);
      if (!v && st.heat > 0.005) {
        const grad = g.createLinearGradient(-2, 1.5, 2, 1.5);
        grad.addColorStop(0, '#b9582a'); grad.addColorStop(1, HOT);
        arc(g, 1.86, A0, angle(st.heat), 0.24, grad);
      }
      if (v) {
        const a = angle(v.from * (1 - v.b)), b = angle(v.from * (1 - v.a));
        arc(g, 1.86, A0, angle(v.from), 0.1, 'rgba(233,229,214,.4)');
        if (v.missed) arc(g, 1.86, a, b, 0.14, 'rgba(255,111,60,.55)');
        else {
          arc(g, 1.86, a, b, inside ? 0.62 : 0.4, inside ? '#fff3d6' : HOT);
          for (const t of [a, b]) {
            const s = Math.sin(t), k = -Math.cos(t);
            g.strokeStyle = '#fff3d6'; g.lineWidth = 0.08;
            g.beginPath(); g.moveTo(s * 1.45, k * 1.45); g.lineTo(s * 2.5, k * 2.5); g.stroke();
          }
        }
      }
      // Clean Vent bonus: a thin brass ring that runs out.
      if (st.boost > 0) arc(g, 2.66, 0, TAU * st.boost, 0.11, BRASS);
      g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 0.13, 0, TAU); g.fill();
    },
  };
}

const H0 = -1.95, H1 = 1.95;
/** Suit pressure. Its linework is quiet at full and bright when hurt; the backing never fades. */
export function createPressure(parent) {
  const root = el('div', 'hp', parent);
  el('div', 'back', root);
  const face = el('div', 'faces', root), c = canvas(face, '', 9);
  const needle = el('div', 'needle', face, '<i></i>'), n = el('b', '', el('div', 'num', root));
  let px = 0, sig = '', shown = 1, last = 1, awake = 0;
  return {
    root,
    scale(p) { px = p; sig = ''; },
    update(st, dt) {
      if (Math.abs(st.hp - last) > 0.001) { awake = 3; last = st.hp; }
      awake = Math.max(0, awake - dt);
      shown += (st.hp - shown) * (1 - Math.exp(-9 * dt));
      if (Math.abs(st.hp - shown) < 0.002) shown = st.hp;
      setTransform(needle, `rotate(${(H0 + (H1 - H0) * shown).toFixed(3)}rad)`);
      setOpacity(face, st.hp > 0.98 && awake <= 0 ? 0.72 : 1);
      setText(n, `${Math.round(st.hp * 100)}`);
      const s = `${st.hp < 0.3}|${Math.round(shown * 60)}|${px}`;
      if (s === sig) return;
      sig = s;
      const g = c.g;
      c.fit(px); c.clear();
      ticks(g, 3.95, 40, H0, H1, 0.28, 0.54, 5);
      const low = H0 + (H1 - H0) * 0.3;
      arc(g, 3.95, H0, low, 0.14, EMBER);
      if (shown > 0) arc(g, 3.05, H0, H0 + (H1 - H0) * shown, 0.32, st.hp < 0.3 ? EMBER : '#b6d8c2');
      g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 0.2, 0, TAU); g.fill();
    },
  };
}

/** Wave plate: a ring with one notch per enemy still to come, up to sixty. */
export function createWavePlate(parent) {
  const root = el('div', 'wave', parent), face = el('div', 'face', root), c = canvas(face, '', 6), n = el('div', 'n', face);
  const t = el('div', 't', root), a = el('b', '', t), b = el('span', '', t);
  let px = 0, sig = '';
  return {
    root,
    scale(p) { px = p; sig = ''; },
    update(st, rules) {
      setText(n, String(st.wave || ''));
      const fight = st.phase === 'combat' || st.phase === 'down';
      setText(a, fight ? `${st.remaining} Kilnborn left` : st.phase === 'clear' ? 'Wave held' : 'Before the wave');
      setText(b, rules || '');
      const s = `${st.phase}|${fight ? st.remaining : st.total}|${st.total}|${st.wave}|${px}`;
      if (s === sig) return;
      sig = s;
      const g = c.g, total = Math.min(60, Math.max(1, st.total)), k = fight ? st.remaining / Math.max(1, st.total) : st.phase === 'clear' ? 0 : 1;
      c.fit(px); c.clear();
      g.scale(1.1, 1.1);
      disc(g, 2.62);
      for (let i = 0; i < total; i++) {
        const q = (i / total) * TAU, x = Math.sin(q), y = -Math.cos(q), on = i < Math.ceil(k * total);
        g.strokeStyle = on ? EMBER : 'rgba(233,229,214,.28)';
        g.lineWidth = Math.min(0.16, (TAU * 2.4) / total / 2);
        g.beginPath(); g.moveTo(x * 2.48, y * 2.48); g.lineTo(x * (on ? 2.02 : 2.2), y * (on ? 2.02 : 2.2)); g.stroke();
      }
      arc(g, 1.84, 0, TAU, 0.05, 'rgba(233,229,214,.5)');
      // Five marks inside show the place in the block; the fifth is the boss.
      const block = ((st.wave - 1) % 5) + 1;
      for (let i = 1; i <= 5; i++) {
        const x = (i - 3) * 0.42, y = 1.24, r = i === 5 ? 0.16 : 0.1;
        g.fillStyle = i <= block ? BRASS : 'rgba(233,229,214,.3)';
        g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.fill();
      }
    },
  };
}

/** Build-phase clock at the top centre, with what to do next written under it. */
export function createClock(parent, span = 30) {
  const root = el('div', 'clock', parent), face = el('div', 'face', root), c = canvas(face, '', 5.6), n = el('div', 'n', face), t = el('div', 't', root);
  let px = 0, sig = '';
  return {
    root, task: el('b', '', t), how: el('span', '', t), go: el('span', 'go', t),
    scale(p) { px = p; sig = ''; },
    update(st) {
      const on = st.phase === 'build';
      setOpacity(root, on ? 1 : 0);
      if (!on) return;
      setText(n, String(Math.ceil(st.timer)));
      const s = `${Math.round(st.timer * 4)}|${px}`;
      if (s === sig) return;
      sig = s;
      const g = c.g, k = st.timer / span;
      c.fit(px); c.clear();
      disc(g, 2.7);
      ticks(g, 2.56, 60, 0, TAU, 0.2, 0.36, 5);
      arc(g, 2.02, TAU * (1 - k), TAU, 0.16, st.timer <= 5 ? EMBER : BRASS);
    },
  };
}
