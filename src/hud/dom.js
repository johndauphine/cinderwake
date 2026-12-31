/** Small DOM helpers. Every setter remembers its last value, so an unchanged frame touches nothing. */
export function el(tag, cls, parent, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  parent?.append(e);
  return e;
}

export function setText(e, v) {
  if (e._t === v) return false;
  e._t = v;
  e.textContent = v;
  return true;
}
export function setTransform(e, v) { if (e._x !== v) { e._x = v; e.style.transform = v; } }
export function setOpacity(e, v) {
  v = Math.round(v * 50) / 50;
  if (e._o !== v) { e._o = v; e.style.opacity = v; }
}
export function setClass(e, name, on) {
  on = !!on;
  const k = `_c${name}`;
  if (e[k] !== on) { e[k] = on; e.classList.toggle(name, on); }
}

/** Restarts a one-shot animation made of transform and opacity keyframes. */
export function play(e, frames, opts) {
  e._a?.cancel();
  e._a = e.animate(frames, { easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both', ...opts });
  return e._a;
}

/** Canvas sized in em so that it follows the interface scale. */
export function canvas(parent, cls, em) {
  const c = el('canvas', cls, parent), g = c.getContext('2d');
  c.style.width = c.style.height = `${em}em`;
  return {
    el: c, g, em,
    /** Resizes to the current scale and returns pixels per em; the drawing origin is the centre. */
    fit(px) {
      const r = Math.min(2, devicePixelRatio || 1), n = Math.round(em * px * r);
      if (c.width !== n) c.width = c.height = n;
      g.setTransform(px * r, 0, 0, px * r, n / 2, n / 2);
      return px * r;
    },
    clear() { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.restore(); },
  };
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
