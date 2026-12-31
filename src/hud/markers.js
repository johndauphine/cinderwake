/**
 * World markers projected to the screen and held inside its edge. Kinds differ by outline as well as colour:
 * objective is a square on its corner, press a hexagon, fort a shield, foe a downward wedge, brand a double lozenge.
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
const _v = new THREE.Vector3();

export function createMarkers(ctx, parent, size = 20) {
  const pool = Array.from({ length: size }, () => {
    const h = el('div', 'mk', parent), arrow = el('div', 'ar', h), inner = el('div', 'in', h);
    arrow.innerHTML = '<svg viewBox="-24 -24 48 48"><path d="M0 -23L6 -15L0 -17.500L-6 -15z"/></svg>';
    const sh = el('div', '', inner), lb = el('div', 'lb', inner);
    return { h, arrow, sh, lb, kind: '', x: -1, y: -1, used: false };
  });
  const custom = new Map();
  let n = 0, W = 1, H = 1, inset = 60, unit = 16, base = 0;

  function put(pos, kind, label, alpha = 1, edgeOnly = false) {
    if (n >= pool.length || !pos) return;
    _v.copy(pos).project(ctx.camera);
    // Behind the camera the projection is mirrored.
    const back = _v.z > 1;
    let x = _v.x * (back ? -1 : 1), y = _v.y * (back ? -1 : 1);
    if (back && Math.abs(y) < 0.3) y = -0.6;
    const hx = W / 2 - inset, hy = H / 2 - inset * 1.15;
    let sx = (x * W) / 2, sy = (-y * H) / 2;
    const out = back || Math.abs(sx) > hx || Math.abs(sy) > hy;
    if (!out && edgeOnly) return;
    if (out) {
      const k = Math.min(hx / Math.max(1e-3, Math.abs(sx)), hy / Math.max(1e-3, Math.abs(sy)));
      sx *= k; sy *= k;
    }
    const m = pool[n++];
    if (m.kind !== kind) {
      m.kind = kind;
      m.sh.innerHTML = `<svg class="sh" viewBox="0 0 24 24">${SHAPES[kind] || SHAPES.objective}</svg>`;
      setClass(m.h, 'foe', FOE.has(kind));
    }
    x = Math.round((W / 2 + sx) * 2) / 2; y = Math.round((H / 2 + sy) * 2) / 2;
    setTransform(m.h, `translate(${x}px,${y}px)`);
    setOpacity(m.h, alpha);
    setOpacity(m.arrow, out ? 1 : 0);
    if (out) setTransform(m.arrow, `rotate(${Math.atan2(sx, -sy).toFixed(2)}rad)`);
    setText(m.lb, out ? '' : label || '');
  }

  return {
    begin(w, h, em) { W = w; H = h; unit = em; inset = 3.4 * unit; n = 0; base = ctx.camera.position.y; },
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
      for (let i = n; i < pool.length; i++) setOpacity(pool[i].h, 0);
    },
    clear() { custom.clear(); },
    get floor() { return base; },
  };
}
