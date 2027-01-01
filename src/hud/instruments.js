/** Canvas-drawn gauge faces. Each redraws only when the value it shows has moved by a visible amount. */
import { BANK } from '../weapons/specs.js';
import { el, canvas, setText, setTransform, setOpacity, setClass, play } from './dom.js';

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

/** Pieces of the ring on the overheated face. */
const BLOCKS = 14;

/** Size of the dial's canvas in em, and how much its drawing (made for 5.8) is enlarged to fill it. */
const DIAL_EM = 7.4, DIAL_K = DIAL_EM / 5.8;

/**
 * Heat dial, beside the weapon at the lower right. The needle shows heat. A fixed brass band, thicker toward the top, marks the heat worth keeping: inside it
 * the needle glows and the tag below gives the damage it adds. An overheated gun has a face of its own, a ring of blocks
 * around a shut valve, and the blocks go out one by one as it cools.
 */
export function createDial(parent) {
  const root = el('div', 'dial', parent);
  el('div', 'back', root);
  const face = el('div', 'faces', root), c = canvas(face, '', DIAL_EM);
  const needle = el('div', 'needle', face, '<i></i><i class="glow"></i>'), glow = needle.lastChild;
  const flash = el('div', 'flash', root), cue = el('div', 'cue', root), key = el('b', '', cue), tag = el('div', 'tag', root);
  let px = 0, shown = '';

  function wedge(g, a0, a1, r, w0, w1, style) {
    g.fillStyle = style;
    g.beginPath();
    for (let i = 0; i <= 20; i++) { const a = a0 + ((a1 - a0) * i) / 20; g.lineTo(Math.sin(a) * r, -Math.cos(a) * r); }
    for (let i = 20; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / 20, q = r - w0 - ((w1 - w0) * i) / 20; g.lineTo(Math.sin(a) * q, -Math.cos(a) * q); }
    g.fill();
  }
  function drawLocked(g, lit) {
    g.fillStyle = 'rgba(112,24,4,.86)'; g.beginPath(); g.arc(0, 0, 2.66, 0, TAU); g.fill();
    const step = (A1 - A0) / BLOCKS;
    for (let i = 0; i < BLOCKS; i++) arc(g, 2.1, A0 + step * i + 0.045, A0 + step * (i + 1) - 0.045, 0.66, i < lit ? HOT : 'rgba(12,8,6,.6)');
    g.fillStyle = '#fff3d6'; g.fillRect(-0.95, -0.2, 1.9, 0.4);
  }
  return {
    root,
    scale(p) { px = p; shown = ''; },
    /** `cold` when a hot gun has been vented right down, `lock` when it overheats. */
    burst(kind, calm) {
      flash.style.borderColor = kind === 'cold' ? '#b6d8c2' : EMBER;
      play(flash, [{ opacity: calm ? 0.5 : 1, transform: 'scale(1)' }, { opacity: 0, transform: `scale(${kind === 'cold' ? 1.4 : 1.2})` }], { duration: 420 });
    },
    /** @param cap name of the key that vents */
    update(st, cap) {
      const { heat, locked, banked } = st, open = !!st.vent;
      setTransform(needle, `rotate(${angle(heat).toFixed(3)}rad)`);
      setOpacity(needle, locked ? 0 : 1);
      setOpacity(glow, banked > 0 ? 0.45 + 0.55 * banked : 0);
      // At rest the linework dims, but the dark backing stays, so the dial can always be found.
      setOpacity(face, open || heat > 0.02 ? 1 : 0.72);
      setText(key, cap.length > 3 ? '' : cap);
      setOpacity(cue, !open && (locked || heat > 0.8) ? 1 : 0);
      setText(tag, locked ? 'Overheated' : open ? 'Venting' : banked > 0 ? `Banked +${Math.round(banked * BANK.gain * 100)}%` : '');
      setClass(tag, 'bad', locked);
      setOpacity(tag, locked || open || banked > 0 ? 1 : 0);
      const sig = `${locked ? `L${Math.ceil(heat * BLOCKS)}` : Math.round(heat * 120)}|${open}|${banked > 0}|${px}`;
      if (sig === shown) return;
      shown = sig;
      const g = c.g;
      c.fit(px); c.clear();
      g.scale(DIAL_K, DIAL_K);
      if (locked) { drawLocked(g, Math.ceil(heat * BLOCKS)); return; }
      ticks(g, 2.5, 30, A0, A1, 0.16, 0.3, 5);
      wedge(g, angle(BANK.from), angle(BANK.full), 2.66, 0.1, 0.5, banked > 0 ? '#f0cf8e' : 'rgba(217,172,92,.62)');
      arc(g, 2.4, angle(BANK.full) + 0.05, A1, 0.5, EMBER);
      if (heat > 0.005) {
        const grad = g.createLinearGradient(-2, 1.5, 2, 1.5);
        grad.addColorStop(0, '#b9582a'); grad.addColorStop(1, HOT);
        // Cooling reads in the pale green of the suit, so an open vent never looks like rising heat.
        arc(g, 1.72, A0, angle(heat), 0.24, open ? '#b6d8c2' : grad);
      }
      g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 0.13, 0, TAU); g.fill();
    },
  };
}

/** Radius of the arc at the reticle, in em. The damage arcs stay outside it. */
const ARC_R = 4.3;
/**
 * The hot part of the dial, drawn as a hairline round the reticle at the same angles, so heat can be read without looking
 * away. It has no backing and is gone below the Banked band. An overheated gun says under the reticle how to cool it; the word itself is on the dial.
 */
export function createHeatArc(parent) {
  const root = el('div', 'heat', parent), c = canvas(root, '', 10), warn = el('div', 'hot', parent, '<b>Hold</b><i class="key"></i><b>to cool</b>'), key = warn.children[1];
  let px = 0, sig = '', said = '', half = 0, telling = false;
  return {
    /** Half the width of the words under the reticle, in em, or 0 while there are none. */
    get words() { return telling ? half : 0; },
    scale(p) { px = p; sig = said = ''; },
    update(st, cap, hidden) {
      const on = !hidden && st.heat > BANK.from;
      setOpacity(root, on ? 1 : 0);
      setOpacity(warn, st.locked && !hidden ? 1 : 0);
      setText(key, cap);
      setText(warn.firstChild, st.vent ? 'Cooling' : 'Hold'); setClass(warn, 'venting', !!st.vent);
      telling = st.locked && !hidden;
      const now = `${cap}|${!!st.vent}`;
      if (telling && now !== said) { said = now; half = warn.offsetWidth / 2 / px; }
      if (!on) return;
      const s = `${Math.round(st.heat * 160)}|${st.locked}|${!!st.vent}|${px}`;
      if (s === sig) return;
      sig = s;
      const g = c.g, a0 = angle(BANK.from), a1 = angle(BANK.full), a = angle(st.heat), tone = st.vent ? '#b6d8c2' : st.locked || st.heat > BANK.full ? EMBER : HOT;
      c.fit(px); c.clear();
      arc(g, ARC_R, a0 - 0.02, A1 + 0.02, 0.36, 'rgba(6,9,10,.78)');
      arc(g, ARC_R, a0, a1, 0.09, 'rgba(240,207,142,.85)');
      arc(g, ARC_R, a1 + 0.03, A1, 0.16, EMBER);
      arc(g, ARC_R, a0, a, 0.18, tone);
      // The hand: a short stroke across the line.
      const s1 = Math.sin(a), c1 = -Math.cos(a);
      for (const [w, style, q] of [[0.36, 'rgba(6,9,10,.9)', 0.46], [0.18, '#fff3d6', 0.36]]) {
        g.lineWidth = w; g.strokeStyle = style;
        g.beginPath(); g.moveTo(s1 * (ARC_R - q), c1 * (ARC_R - q)); g.lineTo(s1 * (ARC_R + q * 0.5), c1 * (ARC_R + q * 0.5)); g.stroke();
      }
    },
  };
}

const H0 = -1.95, H1 = 1.95;
/** Suit pressure. Its linework is quiet at full and bright when hurt; the backing never fades. */
export function createPressure(parent) {
  const root = el('div', 'hp', parent);
  el('div', 'back', root);
  const face = el('div', 'faces', root), c = canvas(face, '', 9);
  const n = el('b', '', el('div', 'num', root));
  let px = 0, sig = '', shown = 1, last = 1, awake = 0;
  return {
    root,
    scale(p) { px = p; sig = ''; },
    update(st, dt) {
      if (Math.abs(st.hp - last) > 0.001) { awake = 3; last = st.hp; }
      awake = Math.max(0, awake - dt);
      shown += (st.hp - shown) * (1 - Math.exp(-9 * dt));
      if (Math.abs(st.hp - shown) < 0.002) shown = st.hp;
      setOpacity(face, st.hp > 0.98 && awake <= 0 ? 0.72 : 1);
      setText(n, `${Math.round(st.hp * 100)}`);
      setClass(root, 'low', st.hp < 0.34 && st.hp > 0); setClass(root, 'full', st.hp > 0.98 && awake <= 0);
      const s = `${st.hp < 0.34}|${Math.round(shown * 400)}|${px}`;
      if (s === sig) return;
      sig = s;
      const g = c.g;
      c.fit(px); c.clear();
      ticks(g, 3.95, 40, H0, H1, 0.28, 0.54, 5);
      const low = H0 + (H1 - H0) * 0.34;
      arc(g, 3.95, H0, low, 0.14, EMBER);
      if (shown > 0) arc(g, 3.05, H0, H0 + (H1 - H0) * shown, st.hp < 0.34 ? 0.6 : 0.32, st.hp < 0.34 ? EMBER : '#b6d8c2');
      g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 0.2, 0, TAU); g.fill();
      // The needle is part of the drawing: the dial shrinks while aiming, and a clipped element on that moving layer froze the first fight.
      g.rotate(H0 + (H1 - H0) * shown);
      g.beginPath(); g.moveTo(0, -3.3);
      for (const [x, y] of [[0.07, -2.85], [0.07, 0.45], [-0.07, 0.45], [-0.07, -2.85]]) g.lineTo(x, y);
      g.fill();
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

/** Build-phase clock at the top centre, with what to do next written under it. The untimed first build has no face. */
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
      setClass(root, 'free', st.untimed);
      if (st.untimed) return;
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
