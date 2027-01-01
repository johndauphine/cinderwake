/**
 * What shots meet at the open-framed props: tank, winch, pot, cable drum, tram and blower. Bodies, thrown things and the
 * camera meet the plain box of the layout entry, so nobody can climb into a frame or snag on it; shots and sight go by
 * the shapes here, which follow the models in props.js in the same local frame (base centre at the origin, length along X).
 * Colliders only turn about Y, so round and sloping parts are cut into level bands.
 */
import * as THREE from 'three';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const TURN = Math.PI / 4, EIGHTH = Math.tan(Math.PI / 8);

/** Shaft of a blower. */
export const BLOWER = { cx: -0.12, cy: 1.33 };
/** Outline of its scroll as [x, y]. It grows from the cut-off under the outlet all the way round to the throat. */
export function blowerScroll({ l, h }) {
  const { cx, cy } = BLOWER, pts = [], n = 44;
  for (let i = 0; i <= n; i++) { const t = i / n, a = 0.12 - t * Math.PI * 1.88, r = 0.8 + 0.27 * t; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  pts.push([cx + 0.62, h - 0.1], [l / 2 - 0.04, h - 0.1], [l / 2 - 0.04, cy + 0.42]);
  return pts.reverse();
}

/** Radius of the rope on a cable drum, `t` of the way up between its cheeks. */
export const ropeFill = (p, t) => 0.76 + 0.09 * Math.sin(t * 5 + p.x);

/** Where the plate under a tank's belly hangs, and how high it reaches. It closes the gap for whoever stands behind the tank. */
export function tankKeel({ l, h, d }) {
  const r = d / 2 - 0.05, z = 0.22, top = h - r - 0.06 - Math.sqrt(r * r - z * z) + 0.03;
  return top > 0.65 ? { half: l / 2 - 0.3, z, y0: 0.5, y1: top } : null;
}

const SHAPES = {
  tank({ l, h, d, coat }, s) {
    const r = d / 2 - 0.05, cy = h - r - 0.06, half = (l - 0.1) / 2, dome = { copper: 0.36, iron: 0.2 }[coat] || 0.07, keel = tankKeel({ l, h, d });
    // The stones of the base are crowned, with an open joint in the middle.
    s.span(0, 0, 0.47, 0, l / 2, d / 2, 'stone');
    for (const e of [-1, 1]) s.span(e * 0.81, 0.47, 0.505, 0, 0.79, 0.5, 'stone');
    s.round([0, 25, 43, 58, 74, 90], r, (w, k, mid) => {
      if (dome > 0.3 && mid > 0.6) {
        s.box(0, cy, 0, half - dome * 0.55, k, w);
        s.box(0, cy, 0, half - dome * (1 - mid) - 0.04, k, w * 0.6);
      } else s.box(0, cy, 0, half - dome * (1 - mid * 0.7), k, w);
    });
    for (const x of [-l * 0.3, l * 0.3]) s.span(x, 0.48, cy - 0.21, 0, 0.1, d / 2 - 0.05);
    for (const z of [-0.45, 0, 0.45]) s.box(0, 0.66, z, l / 2 - 0.3, 0.07, 0.07);
    // A tank without a keel lies so low that it covers its own corners.
    if (keel) { s.span(0, keel.y0 - 0.02, keel.y1, keel.z, keel.half, 0.015); s.corners(0.48, 1.9); }
    if (coat === 'boiler') for (const e of [-1, 1]) s.box(e * (half + 0.03), cy - 0.16, 0, 0.035, 0.33, 0.33);
    else if (coat === 'iron') s.span(-l * 0.26, 0.25, cy + 0.07, d / 2 + 0.02, 0.07, 0.07);
    else {
      s.span(l * 0.12, 0.67, cy + 0.05, d / 2 + 0.02, 0.05, 0.05);
      s.box(l * 0.26, 0.72, d / 2 + 0.02, l * 0.14, 0.05, 0.05);
    }
  },

  winch({ l, h, d }, s) {
    const side = [[-d / 2 + 0.05, 0.16], [d / 2 - 0.05, 0.16], [d / 2 - 0.12, 1.5], [0.35, h - 0.03], [-0.35, h - 0.03], [-d / 2 + 0.12, 1.5]];
    s.box(0, 0.08, 0, l / 2, 0.08, d / 2);
    s.bands(side, [0.16, 1.5, 1.77, 2.04, h - 0.03], (a, b, y0, y1) => { for (const e of [-1, 1]) s.span(e * (l / 2 - 0.14), y0, y1, (a + b) / 2, 0.035, (b - a) / 2); });
    for (const e of [-1, 1]) s.box(e * (l / 2 - 0.07), 1.15, 0, 0.05, 0.16, 0.16);
    s.round([0, 28, 50, 70, 90], 0.602, (w, k) => s.box(0, 1.15, 0, 0.8, k, w));
    // The cheeks reach the side plates, so there is no slit to be seen through beside them.
    s.round([0, 25, 45, 67, 90], 0.74, (w, k) => { for (const e of [-1, 1]) s.box(e * 0.89, 1.15, 0, 0.09, k, w); });
    for (const y of [-0.3, 0, 0.3]) s.box(0, h - 0.5 + y, -d / 2 + 0.32 + y * 0.255, l / 2 - 0.18, 0.15, 0.05);
    s.box(0, h - 0.04, 0, l / 2 - 0.15, 0.035, 0.38);
    s.box(0, 0.42, d / 2 - 0.12, l / 2 - 0.18, 0.275, 0.025);
  },

  pot({ l, h }, s) {
    const r = l / 2 - 0.12, H = h - 0.06, melt = H * 0.72, wall = (y) => r * (0.886 + (0.123 * (y - 0.16)) / (H - 0.3));
    s.lean(0, 0.05, -0.06);
    s.disc(0, 0.16, r * 0.84);
    for (const [y0, y1] of [[0.16, 0.9], [0.9, melt]]) s.disc(y0, y1, wall((y0 + y1) / 2) + 0.03);
    // Above the slag only the wall is solid, so a shot from the quay goes in over the rim.
    for (const [y0, y1, R] of [[melt, H - 0.14, wall(H - 0.3)], [H - 0.14, H, r * 1.04]]) {
      // The rim dips at the pouring lip.
      for (let i = 0; i < 8; i++) { const a = i * TURN, c = R * 0.96 - 0.09, top = i || y1 < H ? y1 : H - 0.12; s.box(Math.sin(a) * c, (y0 + top) / 2, Math.cos(a) * c, R * 0.96 * EIGHTH, (top - y0) / 2, 0.09, 'metal', a); }
    }
    s.span(0, H - 0.35, H - 0.12, r * 1.12, 0.16, 0.12);
    for (const e of [-1, 1]) s.box(e * (r + 0.06), H * 0.62, 0, 0.13, r * 0.12, r * 0.12);
  },

  reel(p, s) {
    const { l, h } = p, R = l / 2, y0 = 0.11, step = (h - 0.22) / 2;
    s.disc(0, y0, R, 'wood'); s.disc(h - 0.11, h, R, 'wood');
    for (let i = 0; i < 2; i++) s.disc(y0 + step * i, y0 + step * (i + 1), R * ropeFill(p, (i + 0.5) / 2) + 0.02, 'metal');
  },

  cart({ l, h, d }, s) {
    const w = d / 2 - 0.02, top = h - 0.04, L = (l - 0.44) / 2;
    s.lean(0.02, 0.085, 0.03);
    for (const e of [-1, 1]) {
      s.box(0, 0.34, e * 0.36, l / 2 - 0.05, 0.08, 0.04);
      // Each wheel is a cross of two boxes; the wider one takes in the axle box.
      for (const x of [-0.78, 0.78]) { s.box(x, 0.27, e * 0.49, 0.28, 0.13, 0.09); s.box(x, 0.27, e * 0.46, 0.15, 0.28, 0.06); }
      s.box(e * (l / 2 - 0.06), 0.36, 0, 0.05, 0.1, d / 2 - 0.175);
      for (const [y0, y1, z] of [[0.4, 0.69, 0.225], [0.69, 0.98, 0.155]]) s.span(e * (l / 2 - 0.16), y0, y1, 0, 0.025, z);
    }
    s.bands([[-0.2, 0.44], [0.2, 0.44], [w - 0.04, top - 0.16], [w, top - 0.03], [w, top], [-w, top], [-w, top - 0.03], [-w + 0.04, top - 0.16]],
      [0.44, 0.57, 0.7, 0.83, top - 0.16, top], (a, b, y0, y1) => s.span(0, y0, y1, 0, L + 0.0175, (b - a) / 2));
    for (const e of [-1, 1]) s.span(0, 0.27, 0.95, e * 0.45, 0.02, 0.17);
    s.lean(0, 0, 0);
    s.corners(0.3, h);
  },

  blower(p, s) {
    const { l, h, d } = p, { cx, cy } = BLOWER, w = d * 0.52, o = d / 2 - w / 2, back = -(d / 2 + w / 2) / 2;
    s.box(0, 0.1, 0, l / 2, 0.1, d / 2);
    for (const x of [-0.82, 0.62]) for (const e of [-1, 1]) s.span(x, 0.2, 0.72, e * w * 0.42, 0.16, 0.035);
    s.bands(blowerScroll(p), [0.3, 0.45, 0.55, 0.68, 0.88, 1.43, 1.6, 1.75, 1.95, 2.13, 2.25, h - 0.1], (a, b, y0, y1) => s.span((a + b) / 2, y0, y1, 0, (b - a) / 2 + 0.01, w / 2 + 0.015));
    s.box(l / 2 - 0.32, h - 0.05, 0, 0.31, 0.035, w / 2 + 0.08);
    // The intake is open down to the vanes.
    for (const e of [-1, 1]) {
      s.box(cx, cy + e * 0.44, w / 2 + o / 2, 0.26, 0.05, o / 2);
      s.box(cx + e * 0.43, cy, w / 2 + o / 2, 0.05, 0.2, o / 2);
      for (const k of [-1, 1]) s.box(cx + e * 0.33, cy + k * 0.3, w / 2 + o / 2, 0.06, 0.1, o / 2);
    }
    s.box(cx, cy, w / 2 + 0.05, 0.28, 0.28, 0.05); s.box(cx, cy, w / 2 + 0.1, 0.09, 0.09, 0.09);
    s.round([0, 30, 58, 90], 0.34, (k, y) => s.box(cx, cy, back, k, y, 0.25 * (d - w)));
    s.span(cx, 0.18, cy - 0.22, back + 0.02, 0.31, (d - w) / 4 - 0.03);
  },
};

/** The shot shapes of one prop in world space, or null where its plain box is already what you see. */
export function propShots(p) {
  const shape = SHAPES[p.type];
  if (!shape) return null;
  const list = [], at = v(0, 0, 0), up = v(0, 1, 0), lean = new THREE.Matrix4();
  const s = {
    /** The model's own tilt. Boxes stay level; their centres go where the tilt takes them. */
    lean(y, rx, rz) { lean.compose(v(0, y, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz, 'YXZ')), v(1, 1, 1)); },
    box(x, y, z, hx, hy, hz, surface = 'metal', yaw = 0) {
      at.set(x, y, z).applyMatrix4(lean);
      // Nothing stands higher than the box bodies meet, or a vault would measure the wrong top.
      const y0 = Math.max(0, at.y - hy), y1 = Math.min(p.h, at.y + hy);
      if (y1 - y0 < 0.005) return;
      at.y = (y0 + y1) / 2;
      at.applyAxisAngle(up, p.yaw);
      list.push({ type: 'box', center: v(at.x + p.x, at.y + (p.y || 0), at.z + p.z), half: v(hx, (y1 - y0) / 2, hz), yaw: p.yaw + yaw, surface, solid: false });
    },
    /** The same from a bottom and a top height. */
    span(x, y0, y1, z, hx, hz, surface) { s.box(x, (y0 + y1) / 2, z, hx, (y1 - y0) / 2, hz, surface); },
    /**
     * A thin pane across each corner of the box. Trams and tanks taper there, and whoever takes cover near the end of one
     * would be seen past it.
     */
    corners(y0, y1) {
      for (const a of [-1, 1]) for (const b of [-1, 1]) s.box(a * (p.l / 2 - 0.15), (y0 + y1) / 2, b * (p.d / 2 - 0.15), 0.21, (y1 - y0) / 2, 0.006, 'metal', a * b * TURN);
    },
    /** An upright disc as four crossed boxes, sized between the circle in the octagon and the one round it. */
    disc(y0, y1, r, surface) { for (let i = 0; i < 4; i++) s.box(0, (y0 + y1) / 2, 0, r * 0.96, (y1 - y0) / 2, r * 0.96 * EIGHTH, surface, i * TURN); },
    /** A lying cylinder as nested boxes, one per band between `angles` (degrees from level): put(half width, half height, width share). */
    round(angles, r, put) {
      for (let i = 1; i < angles.length; i++) {
        const a = THREE.MathUtils.degToRad(angles[i - 1]), b = THREE.MathUtils.degToRad(angles[i]), mid = (Math.cos(a) + Math.cos(b)) / 2;
        put(r * mid, r * Math.sin(b), mid);
      }
    },
    /** Level bands through an outline of [across, height]: put(from, to, y0, y1) with the mean width of each. */
    bands(outline, levels, put) {
      for (let i = 1; i < levels.length; i++) {
        let from = 0, to = 0;
        for (const t of [0.1, 0.5, 0.9]) {
          const y = levels[i - 1] + (levels[i] - levels[i - 1]) * t;
          let lo = Infinity, hi = -Infinity;
          outline.forEach(([x1, y1], k) => {
            const [x0, y0] = outline[(k || outline.length) - 1];
            if (y0 > y === y1 > y) return;
            const x = x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
            lo = Math.min(lo, x); hi = Math.max(hi, x);
          });
          from += lo / 3; to += hi / 3;
        }
        put(from, to, levels[i - 1], levels[i]);
      }
    },
  };
  shape(p, s);
  return list;
}
