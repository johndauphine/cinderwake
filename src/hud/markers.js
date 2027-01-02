/**
 * World markers projected to the screen and held inside the same margin as the rest of the HUD. Kinds differ by outline
 * as well as colour: objective is a square on its corner, press a hexagon, fort a shield, foe a downward wedge, brand a
 * double lozenge, gate an arch, and the Saint a cracked core with a directional pointer. The last two keep their names at the edge.
 *
 * Off-screen markers run along a frame that stays clear of the corner instruments, and those that would stack become one
 * with a count. On screen, a marker never sits on the header, the reticle, an instrument or an open panel: goals step
 * aside so that their label can be read, the rest are dropped.
 */
import * as THREE from 'three';
import { PLATE } from './glyphs.js';
import { el, setText, setTransform, setOpacity, setClass } from './dom.js';

const SHAPES = {
  objective: '<path d="M12 2L22 12L12 22L2 12z"/><path class="solid" d="M12 8.500L15.500 12L12 15.500L8.500 12z"/>',
  press: '<path d="M7 3h10l5 9-5 9H7l-5-9z"/><path class="solid" d="M7 15h10v2.500H7zM10.500 7h3v6h-3z"/>',
  fort: '<path d="M3 4h18v9l-9 8-9-8z"/><path class="solid" d="M11 7h2v5h-2zM11 14h2v2h-2z"/>',
  foe: '<path d="M3 5h18L12 21z"/><path class="solid" d="M9 8.500h6L12 14z"/>',
  brand: '<path d="M12 1L20 12L12 23L4 12z"/><path d="M12 6.500L16 12L12 17.500L8 12z"/>',
  gate: '<path d="M3 22V11a9 9 0 0 1 18 0v11z"/><path class="solid" d="M7 11h2v7H7zM11 8h2v10h-2zM15 11h2v7h-2z"/>',
  strike: '<path d="M12 2L22 20H2z"/><path class="solid" d="M11 8h2v6h-2zM11 15.500h2v2h-2z"/>',
};
/** Threats, drawn in the colour of danger. */
const FOE = new Set(['foe', 'brand', 'strike', 'fort', 'saint']);
/** Kinds that tell the player where to go: these step aside rather than vanish. */
const GOAL = new Set(['objective', 'press']);
/** Corners the instruments own, in em: [side (-1 left, 1 right), end (-1 top, 1 bottom), width, height]. */
const KEEP = [[-1, -1, 24, 8], [1, -1, 17, 9], [-1, 1, 11, 10], [1, 1, 27, 10]];
/** Half width of the header and its depth from the top of the screen, and the clear space round the reticle, in em. */
const HEADER_X = 21, HEADER_Y = 13.6, RING = 5.2;
/** Where a hint sits, in em: left and right of the middle, top and bottom above the lower edge. */
const TIP = [-19, 19, 8.5, 0];
/** Top and bottom of the words under the reticle, in em below the middle. They come first: no marker covers them. */
const WORDS = [10.1, 13.6];
/** The notices at the right: width, and top and bottom below the upper edge. */
const NOTE = [29, 11, 21];
const SAFE_EM = 116, MARGIN_EM = 4.6;
/** From this many enemies on, their edge markers are grouped by direction, each group this wide in radians. */
const CROWD = 6, SECTOR = 0.8;
/** Half the width and height a marker takes up at the edge of the screen, in em, and the gap left between two. */
const SIZE = { saint: [3.2, 3.3], gate: [3.4, 2.3] }, PLAIN = [2.3, 2.3], GAP = 0.5;
const _v = new THREE.Vector3();

/** @param crosses (x, y) => true when a damage arc lies over that place, in em from the centre */
export function createMarkers(ctx, parent, crosses = () => false, size = 20) {
  const pool = Array.from({ length: size }, () => {
    const h = el('div', 'mk', parent), arrow = el('div', 'ar', h), inner = el('div', 'in', h);
    arrow.innerHTML = '<svg viewBox="-24 -24 48 48"><path d="M0 -23L7 -14L0 -17L-7 -14z"/></svg>';
    const sh = el('div', '', inner), lb = el('div', 'lb', inner);
    return { h, arrow, sh, lb, kind: '', out: false, x: 0, y: 0, alpha: 0, count: 1, label: '' };
  });
  const custom = new Map(), hero = { on: false, x0: 0, x1: 0, y0: 0, y1: 0 };
  let n = 0, W = 1, H = 1, em = 16, half = 1, panel = null, tip = false, noted = false, words = 0, crowded = false;

  const behindHero = (x, y) => hero.on && x > hero.x0 && x < hero.x1 && y > hero.y0 && y < hero.y1;

  /** Whether a box round a place, `side` wide each way and `below` deep, meets a rectangle. All in em. */
  const meets = (x, y, side, below, x0, x1, y0, y1) => x + side > x0 && x - side < x1 && y + below > y0 && y - 1.4 < y1;
  const at = { x: 0, y: 0 };
  function covered(side, below) {
    const low = H / 2 / em;
    return (panel && meets(at.x, at.y, side, below, (panel.left - W / 2) / em, (panel.right - W / 2) / em, (panel.top - H / 2) / em, (panel.bottom - H / 2) / em))
      || (tip && meets(at.x, at.y, side, below, TIP[0], TIP[1], low - TIP[2], low - TIP[3]))
      || (noted && meets(at.x, at.y, side, below, half / em - NOTE[0], half / em + 3, NOTE[1] - low, NOTE[2] - low));
  }
  /** Whether a place on the frame lies in the direction of `at`, with the frame's sides counted as equally long. */
  const sameWay = (x, y, hx, hy) => { const a = Math.atan2(x / hx, y / hy) - Math.atan2(at.x / hx, at.y / hy); return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < SECTOR; };
  /**
   * Stacks an edge marker clear of those already there, along the side it is on. Threats are put first and go to the nearer
   * side of each other; gates and goals go under them, or above where there is no more room below. Markers of one kind that
   * meet become one with a count, but a gate keeps its name. Returns false when it was counted in or nothing is free.
   */
  function stack(kind, hx, top, bottom, alpha) {
    const [w, h] = SIZE[kind] || PLAIN, under = kind === 'gate' || GOAL.has(kind), upright = Math.abs(at.x) > hx - 2, x0 = at.x, y0 = at.y;
    for (const turn of [1, -1]) {
      let way = 0;
      at.x = x0; at.y = y0;
      for (let tries = 0; tries <= n; tries++) {
        let hit = null;
        for (let i = 0; i < n && !hit; i++) {
          const o = pool[i], ox = o.x / em, oy = o.y / em, [ow, oh] = SIZE[o.kind] || PLAIN;
          if (!o.out) continue;
          if (o.kind === kind && kind !== 'gate' && (Math.hypot(ox - at.x, oy - at.y) < 4.2 || (crowded && kind === 'foe' && sameWay(ox, oy, hx, bottom)))) {
            o.count++;
            if (alpha > o.alpha) setOpacity(o.h, o.alpha = alpha);
            return false;
          }
          if (Math.abs(ox - at.x) < w + ow + GAP - 0.01 && Math.abs(oy - at.y) < h + oh + GAP - 0.01) hit = { x: ox, y: oy, w: ow, h: oh };
        }
        if (!hit) return true;
        way = way || turn * (upright ? (under || at.y >= hit.y ? 1 : -1) : at.x < hit.x ? -1 : 1);
        if (upright) at.y = hit.y + way * (h + hit.h + GAP); else at.x = hit.x + way * (w + hit.w + GAP);
        if (upright ? at.y > bottom || at.y < top : Math.abs(at.x) > hx) break;
      }
    }
    return false;
  }
  const overWords = (side, below) => words > 0 && meets(at.x, at.y, side, below, -words, words, WORDS[0], WORDS[1]);
  /** Moves `at` to the nearer free side of the words, never behind the hero or onto a marker. False when there is no room. */
  function beside(side) {
    const x = (words + side + 0.5) * (at.x < 0 ? -1 : 1);
    for (const to of [x, -x]) {
      if (behindHero(to * em, at.y * em) || pool.some((o, i) => i < n && Math.abs(o.x / em - to) < 2 * side && Math.abs(o.y / em - at.y) < (SIZE[o.kind] || PLAIN)[1] + PLAIN[1] + GAP)) continue;
      at.x = to;
      return true;
    }
    return false;
  }
  /**
   * Finds a free place near `at` for a marker and its label. Goals move below the header and off the reticle; anything
   * else there is dropped. Returns the share of opacity to keep.
   */
  function place(kind, label) {
    const goal = GOAL.has(kind), side = label ? 0.31 * label.length + 0.5 : 1.4, below = label ? 3.4 : 1.4, low = H / 2 / em;
    let veiled = behindHero(at.x * em, at.y * em);
    if (goal && veiled) at.x = at.x * em > (hero.x0 + hero.x1) / 2 ? hero.x1 / em + side : hero.x0 / em - side;
    if (goal && meets(at.x, at.y, side, below, -RING, RING, -RING, RING)) at.y = at.y < -1 ? -RING - below : RING + 1.4;
    if (!goal && kind !== 'strike' && Math.hypot(at.x, at.y) < RING) return 0;
    if (overWords(side, below)) {
      if (!(goal || kind === 'gate') || !beside(side)) return 0;
      veiled = false;
    }
    if (meets(at.x, at.y, side, below, -HEADER_X, HEADER_X, -low, HEADER_Y - low)) { if (goal) at.y = HEADER_Y - low + 1.5; else return 0; }
    for (const [s, end, w, h] of KEEP) if (s * at.x + side > half / em - w && end * at.y + (end > 0 ? below : 1.4) > low - h - 2.1) return 0;
    if (covered(side, below)) return 0;
    return !goal && veiled ? 0.22 : 1;
  }

  function put(pos, kind, label, alpha = 1, edgeOnly = false) {
    if (n >= pool.length || !pos) return;
    _v.copy(pos).project(ctx.camera);
    // Exactly level with the camera there is no direction to show.
    if (!Number.isFinite(_v.x + _v.y)) return;
    // Behind the camera the projection is mirrored.
    const back = _v.z > 1, px = _v.x * (back ? -1 : 1);
    let py = _v.y * (back ? -1 : 1);
    if (back && Math.abs(py) < 0.3) py = -0.6;
    const big = kind === 'saint', named = big || kind === 'gate', hx = half - (named ? 3.4 : 2.4) * em;
    let sx = (px * W) / 2, sy = (-py * H) / 2;
    const out = back || Math.abs(sx) > hx || Math.abs(sy) > H / 2 - 2.4 * em;
    if (!out && edgeOnly) return;
    // Preserve the projected bearing even when the icon must move to clear a neighbour.
    const turn = out ? Math.atan2(sx, -sy) : 0;
    if (out) {
      const hy = H / 2 - (sy < 0 ? 13 : 14.5) * em, k = Math.min(hx / Math.max(1e-3, Math.abs(sx)), hy / Math.max(1e-3, Math.abs(sy)));
      sx *= k; sy *= k;
      at.x = sx / em; at.y = sy / em;
      if (covered(1.4, 1.4)) return;
      const side = big ? SIZE.saint[0] : named ? 3 : 1.4;
      if (overWords(side, named ? 4.6 : 1.4)) { if (!beside(side)) return; sx = at.x * em; }
      if (!stack(kind, hx / em, 13 - H / 2 / em, H / 2 / em - 14.5, alpha) || covered(1.4, 1.4)) return;
      sx = at.x * em; sy = at.y * em;
    } else {
      at.x = sx / em; at.y = sy / em;
      const keep = place(kind, label);
      if (!keep) return;
      if (keep < 1) { alpha *= keep; label = ''; }
      sx = at.x * em; sy = at.y * em;
    }
    if (crosses(sx / em, sy / em) || (label && !out && crosses(sx / em, sy / em + 2.4))) { alpha *= 0.15; label = ''; }
    const m = pool[n++];
    if (m.kind !== kind) {
      m.kind = kind;
      const d = SHAPES[kind] || SHAPES.objective;
      m.sh.innerHTML = big ? PLATE : `<svg class="sh" viewBox="0 0 24 24"><g class="u">${d}</g>${d}</svg>`;
      setClass(m.h, 'foe', FOE.has(kind)); setClass(m.h, 'saint', big);
    }
    setTransform(m.h, `translate(${Math.round((W / 2 + sx) * 2) / 2}px,${Math.round((H / 2 + sy) * 2) / 2}px)`);
    setOpacity(m.h, alpha);
    // The wedge itself points at the threat. Leave names and grouped counts level.
    const wedge = kind === 'foe';
    setTransform(m.sh, out && wedge ? `rotate(${(turn + Math.PI).toFixed(2)}rad)` : 'none');
    // Keep the name on the inward side so it never covers a pointer aimed down.
    setClass(m.h, 'below', big && out && Math.abs(turn) > Math.PI / 2);
    setOpacity(m.arrow, out && !wedge ? 1 : 0);
    if (out && !wedge) setTransform(m.arrow, `rotate(${turn.toFixed(2)}rad)`);
    m.out = out; m.x = sx; m.y = sy; m.alpha = alpha; m.count = 1; m.label = out && !named ? '' : label || '';
  }

  return {
    /** Call first each frame with the window size, the interface scale in pixels per em, the hero's feet or null, and what is open: the rectangle of a panel, a tip, notices, half the width in em of the words under the reticle, and how many enemies will be marked. */
    begin(w, h, scale, feet = null, rect = null, tipped = false, notices = false, telling = 0, enemies = 0) {
      W = w; H = h; em = scale; n = 0; panel = rect; tip = tipped; noted = notices; words = telling; crowded = enemies >= CROWD;
      half = Math.min(W - MARGIN_EM * em, SAFE_EM * em) / 2;
      hero.on = false;
      if (!feet) return;
      _v.copy(feet).project(ctx.camera);
      if (_v.z > 1) return;
      const x = (_v.x * W) / 2, y1 = (-_v.y * H) / 2;
      _v.copy(feet); _v.y += 2;
      const y0 = (-_v.project(ctx.camera).y * H) / 2, wide = (y1 - y0) * 0.27;
      hero.on = true; hero.x0 = x - wide; hero.x1 = x + wide; hero.y0 = y0; hero.y1 = y1;
    },
    put,
    /** Contract: hud.marker({ pos, kind, label, ttl, id }) returns { remove() }. `pos` is read live. */
    add(o) {
      const id = o.id ?? Symbol('marker');
      custom.set(id, { ...o, until: o.ttl ? ctx.time.t + o.ttl : Infinity });
      return { remove: () => custom.delete(id) };
    },
    end() {
      for (const [id, o] of custom) {
        if (ctx.time.t > o.until) { custom.delete(id); continue; }
        put(o.pos, o.kind || 'objective', o.label);
      }
      for (let i = 0; i < n; i++) { const m = pool[i]; setText(m.lb, m.count > 1 ? `${m.count}` : m.label); }
      for (let i = 0; i < pool.length; i++) setClass(pool[i].h, 'off', i >= n);
      for (let i = n; i < pool.length; i++) setOpacity(pool[i].h, 0);
    },
    clear() { custom.clear(); },
    /** Removes every lasting marker of one kind. */
    drop(kind) { for (const [id, o] of custom) if (o.kind === kind) custom.delete(id); },
  };
}
