/**
 * World markers projected to the screen and held inside the same margin as the rest of the HUD. Kinds differ by outline
 * as well as colour: objective is a square on its corner, press a hexagon, fort a shield, foe a downward wedge, brand a
 * double lozenge.
 *
 * Off-screen markers run along a frame that stays clear of the corner instruments, and those that would stack become one
 * with a count. On screen, a marker never sits on the header, the reticle, an instrument or an open panel: goals step
 * aside so that their label can be read, the rest are dropped.
 */
import * as THREE from 'three';
import { el, setText, setTransform, setOpacity, setClass } from './dom.js';

const SHAPES = {
  objective: '<path d="M12 2L22 12L12 22L2 12z"/><path class="solid" d="M12 8.500L15.500 12L12 15.500L8.500 12z"/>',
  press: '<path d="M7 3h10l5 9-5 9H7l-5-9z"/><path class="solid" d="M7 15h10v2.500H7zM10.500 7h3v6h-3z"/>',
  fort: '<path d="M3 4h18v9l-9 8-9-8z"/><path class="solid" d="M11 7h2v5h-2zM11 14h2v2h-2z"/>',
  foe: '<path d="M3 5h18L12 21z"/><path class="solid" d="M9 8.500h6L12 14z"/>',
  brand: '<path d="M12 1L20 12L12 23L4 12z"/><path d="M12 6.500L16 12L12 17.500L8 12z"/>',
  strike: '<path d="M12 2L22 20H2z"/><path class="solid" d="M11 8h2v6h-2zM11 15.500h2v2h-2z"/>',
};
const FOE = new Set(['foe', 'brand', 'strike', 'fort']);
/** Kinds that tell the player where to go: these step aside rather than vanish. */
const GOAL = new Set(['objective', 'press']);
/** Corners the instruments own, in em: [side (-1 left, 1 right), end (-1 top, 1 bottom), width, height]. */
const KEEP = [[-1, -1, 24, 8], [1, -1, 17, 9], [-1, 1, 11, 10], [1, 1, 27, 10]];
/** Half width of the header and its depth from the top of the screen, and the clear space round the reticle, in em. */
const HEADER_X = 21, HEADER_Y = 13.6, RING = 5.2;
/** Where a first-time prompt sits, in em: left and right of the middle, top and bottom above the lower edge. */
const TIP = [4.5, 31.5, 20.8, 8.6];
/** The notices at the right: width, and top and bottom below the upper edge. */
const NOTE = [29, 11, 21];
const SAFE_EM = 116, MARGIN_EM = 4.6;
const _v = new THREE.Vector3();

/** @param crosses (x, y) => true when a damage arc lies over that place, in em from the centre */
export function createMarkers(ctx, parent, crosses = () => false, size = 20) {
  const pool = Array.from({ length: size }, () => {
    const h = el('div', 'mk', parent), arrow = el('div', 'ar', h), inner = el('div', 'in', h);
    arrow.innerHTML = '<svg viewBox="-24 -24 48 48"><path d="M0 -23L7 -14L0 -17L-7 -14z"/></svg>';
    const sh = el('div', '', inner), lb = el('div', 'lb', inner);
    return { h, arrow, sh, lb, kind: '', out: false, x: 0, y: 0, count: 1, label: '' };
  });
  const custom = new Map(), hero = { on: false, x0: 0, x1: 0, y0: 0, y1: 0 };
  let n = 0, W = 1, H = 1, em = 16, half = 1, titled = false, panel = null, tip = false, noted = false;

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
  /**
   * Finds a free place near `at` for a marker and its label. Goals move below the header and off the reticle; anything
   * else there is dropped. Returns the share of opacity to keep.
   */
  function place(kind, label) {
    const goal = GOAL.has(kind), side = label ? 0.31 * label.length + 0.5 : 1.4, below = label ? 3.4 : 1.4, low = H / 2 / em;
    const veiled = behindHero(at.x * em, at.y * em);
    if (goal && veiled) at.x = at.x * em > (hero.x0 + hero.x1) / 2 ? hero.x1 / em + side : hero.x0 / em - side;
    if (goal && meets(at.x, at.y, side, below, -RING, RING, -RING, RING)) at.y = at.y < -1 ? -RING - below : RING + 1.4;
    if (!goal && kind !== 'strike' && Math.hypot(at.x, at.y) < RING) return 0;
    if (meets(at.x, at.y, side, below, -HEADER_X, HEADER_X, -low, HEADER_Y - low)) { if (goal) at.y = HEADER_Y - low + 1.5; else return 0; }
    // The banner's band starts 27% down the screen.
    if (titled && meets(at.x, at.y, side, below, -24, 24, -0.46 * low, 10 - 0.46 * low)) return 0;
    for (const [s, end, w, h] of KEEP) if (s * at.x + side > half / em - w && end * at.y + (end > 0 ? below : 1.4) > low - h - 2.1) return 0;
    if (covered(side, below)) return 0;
    return !goal && veiled ? 0.22 : 1;
  }

  function put(pos, kind, label, alpha = 1, edgeOnly = false) {
    if (n >= pool.length || !pos) return;
    _v.copy(pos).project(ctx.camera);
    // Behind the camera the projection is mirrored.
    const back = _v.z > 1, px = _v.x * (back ? -1 : 1);
    let py = _v.y * (back ? -1 : 1);
    if (back && Math.abs(py) < 0.3) py = -0.6;
    const hx = half - 2.4 * em;
    let sx = (px * W) / 2, sy = (-py * H) / 2;
    const out = back || Math.abs(sx) > hx || Math.abs(sy) > H / 2 - 2.4 * em;
    if (!out && edgeOnly) return;
    if (out) {
      const hy = H / 2 - (sy < 0 ? 13 : 14.5) * em, k = Math.min(hx / Math.max(1e-3, Math.abs(sx)), hy / Math.max(1e-3, Math.abs(sy)));
      sx *= k; sy *= k;
      at.x = sx / em; at.y = sy / em;
      if (covered(1.4, 1.4)) return;
      for (let i = 0; i < n; i++) {
        const o = pool[i];
        if (o.out && o.kind === kind && Math.hypot(o.x - sx, o.y - sy) < 4.2 * em) { o.count++; return; }
      }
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
      m.sh.innerHTML = `<svg class="sh" viewBox="0 0 24 24"><g class="u">${d}</g>${d}</svg>`;
      setClass(m.h, 'foe', FOE.has(kind));
    }
    setTransform(m.h, `translate(${Math.round((W / 2 + sx) * 2) / 2}px,${Math.round((H / 2 + sy) * 2) / 2}px)`);
    setOpacity(m.h, alpha);
    setOpacity(m.arrow, out ? 1 : 0);
    if (out) setTransform(m.arrow, `rotate(${Math.atan2(sx, -sy).toFixed(2)}rad)`);
    m.out = out; m.x = sx; m.y = sy; m.count = 1; m.label = out ? '' : label || '';
  }

  return {
    /** Call first each frame with the window size, the interface scale in pixels per em, the hero's feet or null, and what is open: a banner, the rectangle of a panel, a tip, notices. */
    begin(w, h, scale, feet = null, banner = false, rect = null, tipped = false, notices = false) {
      W = w; H = h; em = scale; n = 0; titled = banner; panel = rect; tip = tipped; noted = notices;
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
      for (let i = n; i < pool.length; i++) setOpacity(pool[i].h, 0);
    },
    clear() { custom.clear(); },
  };
}
