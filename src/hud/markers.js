/**
 * World markers projected to the screen and held inside the same margin as the rest of the HUD. Kinds differ by outline
 * as well as colour: objective is a square on its corner, press a hexagon, fort a shield, foe a downward wedge, brand a
 * double lozenge.
 *
 * Off-screen markers run along a frame that stays clear of the corner instruments. Markers that would cover the hero or
 * a corner instrument fade, and edge markers that would stack become one with a count. The exception is an objective, which steps out from behind the hero so its label can be read.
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
/** Areas the instruments own, in em: [side (-1 left, 0 middle, 1 right), end (-1 top, 1 bottom), width, height]. */
const KEEP = [[-1, -1, 24, 8], [1, -1, 17, 9], [0, -1, 42, 11], [-1, 1, 11, 10], [1, 1, 17, 8]];
/** The heat dial, and the tag below it, in em from the screen centre: left, right, top, bottom. */
const DIAL = [[5.9, 11.9, 4.5, 10.5], [4.7, 13.1, 10.2, 12.6]];
const SAFE_EM = 116, MARGIN_EM = 4.6;
const _v = new THREE.Vector3();

export function createMarkers(ctx, parent, size = 20) {
  const pool = Array.from({ length: size }, () => {
    const h = el('div', 'mk', parent), arrow = el('div', 'ar', h), inner = el('div', 'in', h);
    arrow.innerHTML = '<svg viewBox="-24 -24 48 48"><path d="M0 -23L7 -14L0 -17L-7 -14z"/></svg>';
    const sh = el('div', '', inner), lb = el('div', 'lb', inner);
    return { h, arrow, sh, lb, kind: '', out: false, x: 0, y: 0, count: 1, label: '' };
  });
  const custom = new Map(), hero = { on: false, x0: 0, x1: 0, y0: 0, y1: 0 };
  let n = 0, W = 1, H = 1, em = 16, half = 1, titled = false;

  const behindHero = (x, y) => hero.on && x > hero.x0 && x < hero.x1 && y > hero.y0 && y < hero.y1;

  /** Whether a box round the marker, `side` wide each way and `below` deep (em), meets the heat dial. */
  function onDial(x, y, side, below) {
    for (const [l, r, t, b] of DIAL) if (x / em + side > l && x / em - side < r && y / em + below > t && y / em - 1.3 < b) return true;
    return false;
  }

  /** 1 where a marker is free to sit, less where it would cover the hero or an instrument. Origin at the screen centre. */
  function room(x, y) {
    if (behindHero(x, y)) return 0.22;
    if (onDial(x, y, 1.3, 1.3)) return 0.15;
    // The banner's band, which starts 27% down the screen.
    if (titled && Math.abs(x) < 24 * em && y > -0.25 * H && y < -0.23 * H + 11 * em) return 0;
    for (const [side, end, w, h] of KEEP) {
      const inX = side ? side * x > half - w * em : Math.abs(x) < (w * em) / 2;
      if (inX && end * y > H / 2 - (h + 2.1) * em) return 0.15;
    }
    return 1;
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
      for (let i = 0; i < n; i++) {
        const o = pool[i];
        if (o.out && o.kind === kind && Math.hypot(o.x - sx, o.y - sy) < 4.2 * em) { o.count++; return; }
      }
    } else {
      if (kind === 'objective' && behindHero(sx, sy)) sx = sx > (hero.x0 + hero.x1) / 2 ? hero.x1 + 4.6 * em : hero.x0 - 4.6 * em;
      const r = room(sx, sy);
      if (r < 1) { alpha *= r; label = ''; }
      else if (label && onDial(sx, sy, 0.29 * label.length + 0.4, 3.3)) label = '';
    }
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
    /** Call first each frame with the window size, the interface scale in pixels per em, the hero's feet or null, and whether a banner is up. */
    begin(w, h, scale, feet = null, banner = false) {
      W = w; H = h; em = scale; n = 0; titled = banner;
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
