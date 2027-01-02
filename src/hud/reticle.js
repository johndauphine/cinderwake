/**
 * Reticles, hit feedback and damage direction, all around the screen centre.
 *
 * Each weapon has its own figure built from pieces that move outward with spread:
 *   tidebreaker  three open brackets at 90, 210 and 330 degrees around a dot
 *   hullgate     two facing arcs, one per bore, that show the pellet circle at true size
 *   deepline     a hanging plumb line with range notches; it hardly spreads
 * Hits crack a ring rather than drawing a cross: three short cuts for a hit, a lozenge for a weak point, and for a kill
 * five solid splinters flying outward. All have a dark edge, because the enemies are pale.
 */
import { el, setTransform, setOpacity, setClass, play } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
/** Middle radius and half depth of a damage arc with its pointer, in em at size 1. */
const ARC_MID = 15.2, ARC_HALF = 0.9;
/**
 * Seconds a shot must be reported blocked before the mark shows, and the least it then stays, so that it does not flicker past
 * every edge. The weapons go on reporting for 0.1 s after the way is clear, so this asks for a block of 0.1 s.
 */
const STOP_S = 0.2, STOP_LEAST = 0.25;
const RAD = Math.PI / 180;
function svg(parent, cls = '') {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 1 1');
  if (cls) s.setAttribute('class', cls);
  parent.append(s);
  return s;
}
/** Dark underlay plus light stroke, so the figure reads over fire and over shadow. */
function stroke(parent, d) {
  const g = document.createElementNS(NS, 'g');
  for (const c of ['u', 'o']) { const p = document.createElementNS(NS, 'path'); p.setAttribute('class', c); p.setAttribute('d', d); g.append(p); }
  parent.append(g);
  return g;
}
function dot(parent, r = 1.7) {
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('class', 'd');
  p.setAttribute('d', `M0 ${-r}L${r} 0L0 ${r}L${-r} 0z`);
  parent.append(p);
}
const pt = (a, r) => `${(Math.sin(a * RAD) * r).toFixed(2)} ${(-Math.cos(a * RAD) * r).toFixed(2)}`;
const arcPath = (a0, a1, r) => `M${pt(a0, r)}A${r} ${r} 0 0 1 ${pt(a1, r)}`;

const FIGURES = {
  tidebreaker(s) {
    dot(s);
    return [90, 210, 330].map((a) => {
      const g = stroke(s, 'M-6 5L-6 0L6 0L6 5');
      return { g, set: (k) => `rotate(${a}deg) translate(0px,${(-7 - k).toFixed(1)}px)` };
    });
  },
  hullgate(s) {
    dot(s, 1.4);
    return [-1, 1].map((d) => {
      const g = stroke(s, `${arcPath(d < 0 ? 215 : 35, d < 0 ? 325 : 145, 20)}M${d * 20} 0L${d * 26} 0`);
      return { g, set: (k) => `scale(${(Math.max(16, k) / 20).toFixed(3)})` };
    });
  },
  deepline(s) {
    dot(s, 1.4);
    const drop = stroke(s, 'M0 7L0 46M-5 16L5 16M-3.500 27L3.500 27M-2.500 37L2.500 37');
    return [{ g: drop, set: () => 'none' }, ...[-1, 1].map((d) => {
      const g = stroke(s, `M0 0L${d * 15} 0M${d * 15} -4L${d * 15} 4`);
      return { g, set: (k) => `translate(${(d * (9 + k)).toFixed(1)}px,0px)` };
    })];
  },
  flask(s) {
    stroke(s, `${arcPath(300, 420, 15)}M0 15L0 23`);
    dot(s);
    return [];
  },
};

export function createReticle(centre) {
  const root = el('div', 'ret', centre), figures = {};
  for (const id in FIGURES) {
    const holder = el('div', id, root), s = svg(holder);
    figures[id] = { holder, parts: FIGURES[id](s) };
    holder.style.opacity = 0;
    holder._o = 0;
  }
  const marks = el('div', '', root);
  const mark = (cls, d) => { const h = el('div', cls, marks); stroke(svg(h), d); h.style.opacity = 0; return h; };
  const hit = mark('hit', [30, 150, 270].map((a) => `M${pt(a, 12)}L${pt(a, 25)}`).join(''));
  const weak = mark('weak', 'M0 -25L18 0L0 25L-18 0z');
  const kill = mark('kill', [0, 72, 144, 216, 288].map((a) => `M${pt(a - 13, 22)}L${pt(a + 3, 41)}L${pt(a + 13, 24)}z`).join(''));

  const arcs = Array.from({ length: 6 }, () => {
    const h = el('div', 'dmg', centre);
    // A single tapering crescent carries the pointer at its peak.
    const d = 'M-34 -113Q-19 -121 -5 -122L0 -128L5 -122Q19 -121 34 -113Q0 -121 -34 -113Z';
    h.innerHTML = `<svg viewBox="-120 -120 240 240"><path class="u" d="${d}"/><path d="${d}"/><path class="c" d="M-20 -117Q0 -122 20 -117"/></svg>`;
    return { h, life: 0, yaw: 0, size: 1, turn: 0, strength: 0 };
  });
  const stop = mark('stop', 'M-15 -15L-5 -5M15 -15L5 -5M-15 15L-5 5M15 15L5 5');
  let spread = 0, last = '', stopT = 0, shownT = 0, stopped = false;

  return {
    root,
    /** The blocked mark, for a layer of its own above the world markers. */
    stop,
    mark(kind) {
      const e = kind === 'kill' ? kill : kind === 'weak' ? weak : hit;
      play(e, [
        { opacity: 1, transform: `scale(${kind === 'kill' ? 0.62 : 1.25})` },
        { opacity: 1, transform: 'scale(1)', offset: 0.35 },
        { opacity: 0, transform: `scale(${kind === 'kill' ? 1.3 : 1})` },
      ], { duration: kind === 'kill' ? 640 : 300 });
    },
    /** @param yaw world direction toward the attacker, or null for damage with no direction */
    struck(yaw, amount) {
      if (yaw === null) return;
      const a = arcs.find((x) => x.life > 0 && Math.cos(x.yaw - yaw) > 0.96)
        || arcs.reduce((m, x) => (x.life < m.life ? x : m));
      a.strength = Math.min(1, Math.max(a.strength * a.life, amount / 32));
      a.life = 1; a.yaw = yaw; a.size = 0.91 + 0.23 * a.strength;
    },
    /** True when a damage arc lies over a marker at this place, in em from the centre. */
    crosses(x, y) {
      const r = Math.hypot(x, y), turn = Math.atan2(x, -y);
      return arcs.some((a) => a.life > 0 && Math.abs(r - ARC_MID * a.size) < ARC_HALF * a.size + 1.5
        && Math.abs(Math.atan2(Math.sin(turn - a.turn), Math.cos(turn - a.turn))) < 0.34 + 1.5 / r);
    },
    /** Marks where something solid stops the shot before it reaches what the reticle points at. @param x, y pixels from the middle @param on false while the way is clear */
    block(on, x, y, dt) {
      stopT = on ? stopT + dt : 0;
      shownT = stopped ? shownT + dt : 0;
      stopped = stopT > STOP_S || (stopped && (on || shownT < STOP_LEAST));
      if (stopped && on) setTransform(stop, `translate(${Math.round(x * 2) / 2}px,${Math.round(y * 2) / 2}px)`);
      setOpacity(stop, stopped ? 1 : 0);
    },
    /** @param pxPerRad pixels for one radian at the screen centre @param unit pixels per drawing unit */
    update(st, dt, pxPerRad, unit, camYaw, visible) {
      const id = figures[st.weapon] ? st.weapon : 'tidebreaker';
      if (id !== last) { if (last) setOpacity(figures[last].holder, 0); last = id; }
      const f = figures[id];
      setOpacity(f.holder, visible ? (stopped ? 0.5 : st.aiming ? 1 : 0.92) : 0);
      const want = Math.min(120, (st.spread * pxPerRad) / unit);
      spread += (want - spread) * (1 - Math.exp(-22 * dt));
      const k = Math.round(spread * 2) / 2;
      if (visible) for (const p of f.parts) setTransform(p.g, p.set(k));
      for (const a of arcs) {
        if (a.life <= 0) continue;
        a.life = Math.max(0, a.life - dt / (0.84 + 0.4 * a.strength));
        // Positive yaw turns left of the camera's forward, screen angles run clockwise.
        a.turn = camYaw - a.yaw;
        setTransform(a.h, `rotate(${a.turn.toFixed(3)}rad) scale(${a.size.toFixed(2)})`);
        setOpacity(a.h, (0.6 + 0.4 * a.strength) * Math.min(1, a.life * 2.2));
      }
      setClass(root, 'idle', !st.aiming);
    },
  };
}
