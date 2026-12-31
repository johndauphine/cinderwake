/** Shapes shared by the five Kilnborn, so they read as one foundry's work. */
import { fracture, smooth } from '../kit.js';

export const HALF = Math.PI / 2;

/** Run fn with local +Y pointing along +Z (for things turned about the forward axis). */
export const forward = (s, p, fn) => s.at({ p, r: [HALF, 0, 0] }, fn);

/** Kiln-mouth opening: straight sides under a round arch. Negative inside. */
export const arch = (uc, vc, hw, hh) => (u, v) => {
  const x = (u - uc) / hw, y = (v - vc) / hh;
  return y < 0 ? Math.max(Math.abs(x), -y) - 1 : Math.hypot(x, y) - 1;
};
export const oval = (uc, vc, hw, hh) => (u, v) => Math.hypot((u - uc) / hw, (v - vc) / hh) - 1;
export const cuts = (...f) => (u, v) => { let m = 9; for (const c of f) m = Math.min(m, c(u, v)); return m; };

/** Upper or lower limit of a shell that has snapped. depth is how far breaks reach into the piece. */
export const snapped = (at, depth, freq, seed, dir = -1) => (u) => at + dir * depth * Math.max(0, fracture(u * freq, seed) * 0.75 + 0.42);

/** Rod end for a piston: polished shaft along -Y with an eye at the origin. */
export function rod(s, r, len) {
  s.use('brass').lathe([[0, -len], [r, -len], [r, 0], [0, 0]], { segs: 10, bevel: r * 0.2, wear: 1 });
  s.use('iron').at({ r: [0, 0, HALF] }, () => s.drum(r * 2.1, -r * 1.5, r * 1.5, { segs: 12, bevel: r * 0.4 }));
}
export function ram(s, r, len) {
  s.use('armature').at({ r: [Math.PI, 0, 0] }, () => s.cylinder(r, len));
  s.at({ r: [0, 0, HALF] }, () => s.drum(r * 1.15, -r * 1.2, r * 1.2, { segs: 12, bevel: r * 0.25 }));
}

/** Hinge barrel across the X axis with bolted brass caps. */
export function hinge(s, r, half) {
  s.use('iron').at({ r: [0, 0, HALF] }, () => {
    s.lathe([[0, -half], [r * 0.7, -half], [r * 0.7, -half * 0.8], [r, -half * 0.8], [r, -half * 0.25], [r * 0.82, -half * 0.2], [r * 0.82, half * 0.2],
      [r, half * 0.25], [r, half * 0.8], [r * 0.7, half * 0.8], [r * 0.7, half], [0, half]], { segs: 18, bevel: r * 0.09 });
    s.use('brass');
    for (const k of [-1, 1]) {
      s.at({ p: [0, half * k, 0], r: [k > 0 ? 0 : Math.PI, 0, 0] }, () => {
        s.drum(r * 0.46, 0, r * 0.12, { segs: 14, bevel: r * 0.04 });
        s.at({ p: [0, r * 0.12, 0] }, () => s.bolt(r * 0.2));
      });
    }
  });
}

/** Clamped cable with brass ferrules at both ends. */
export function cable(s, pts, r, mat = 'iron') {
  s.use(mat).tube(pts, r, { sides: 7, steps: 4 });
  const ferrule = (a, b) => s.use('brass').aim(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], () => s.lathe(
    [[0, -r], [r * 1.7, -r], [r * 1.7, r * 1.6], [r * 1.35, r * 3], [0, r * 3]], { segs: 9, bevel: r }));
  ferrule(pts[0], pts[1]); ferrule(pts[pts.length - 1], pts[pts.length - 2]);
}

/** Upright bars across an opening in the Z plane, following its arched top. */
export function grate(s, w, h, bars, r) {
  s.use('iron');
  for (let i = 0; i < bars; i++) {
    const x = ((i + 0.5) / bars - 0.5) * 2 * w, y = h * Math.sqrt(Math.max(0.05, 1 - (x / w) ** 2 * 0.8));
    s.loft([{ p: [x, -h, 0], w: r, h: r * 1.5, e: 3 }, { p: [x, 0, 0.004], w: r * 0.9, h: r * 1.4, e: 3 }, { p: [x, y, 0], w: r, h: r * 1.5, e: 3 }], { segs: 8, steps: 2 });
  }
}

/** Shallow pressed thumb marks along a band: a potter's join. */
export const thumbed = (count, at, width, depth) => (u, v) =>
  -depth * Math.pow(Math.abs(Math.cos(u * count * Math.PI)), 3) * (1 - smooth(0, width, Math.abs(v - at)));
