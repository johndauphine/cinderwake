/** Shapes shared by the five Kilnborn, so they read as one foundry's work. */

import { Vector3 } from 'three';

/** Prepare one rigid casting for repeat use in Sculpt.emit, preserving split normals. */
export function cast(g, wear, inside = null) {
  const { position, normal, uv } = g.attributes;
  const pos = [], nor = [], edge = [], back = [];
  for (let i = 0; i < position.count; i++) {
    const p = new Vector3().fromBufferAttribute(position, i), n = new Vector3().fromBufferAttribute(normal, i);
    pos.push(p); nor.push(n); edge.push(wear(p, n));
    if (inside) back.push(inside(p, n));
  }
  return [pos, nor, uv.array, edge, inside ? back : null, g.index.array];
}

export const HALF = Math.PI / 2;

/** Run fn with local +Y pointing along +Z (for things turned about the forward axis). */
export const forward = (s, p, fn) => s.at({ p, r: [HALF, 0, 0] }, fn);

/** Rod end for a piston: polished shaft along -Y with an eye at the origin. */
export function rod(s, r, len) {
  s.use('brass').lathe([[0, -len], [r, -len], [r, 0], [0, 0]], { segs: 10, bevel: r * 0.2, wear: 1 });
  s.use('iron').at({ r: [0, 0, HALF] }, () => s.drum(r * 2.1, -r * 1.5, r * 1.5, { segs: 12, bevel: r * 0.4 }));
}
export function ram(s, r, len) {
  s.use('armature').at({ r: [Math.PI, 0, 0] }, () => s.cylinder(r, len));
  s.at({ r: [0, 0, HALF] }, () => s.drum(r * 1.15, -r * 1.2, r * 1.2, { segs: 12, bevel: r * 0.25 }));
}

/** Welded ear from a member out to a pin, so that nothing bolted on hangs in the air. */
export function lug(s, from, to, r) {
  const mid = from.map((a, i) => (a + to[i]) / 2), up = Math.abs(to[1] - from[1]) > Math.abs(to[2] - from[2]) ? [0, 0, 1] : [0, 1, 0];
  s.use('iron').loft([{ p: from, w: r * 1.15, h: r * 1.25, e: 4 }, { p: mid, w: r * 0.75, h: r * 0.95, e: 4 }, { p: to, w: r * 0.62, h: r * 0.85, e: 4 }], { segs: 9, steps: 2, up });
  s.at({ p: to, r: [0, 0, HALF] }, () => s.drum(r * 0.8, -r * 0.95, r * 0.95, { segs: 10, bevel: r * 0.12 }));
}

/** Hinge barrel across the X axis with bolted brass caps. Leaves iron selected. */
export function hinge(s, r, half, precision = false) {
  s.use('iron').at({ r: [0, 0, HALF] }, () => {
    s.lathe([[0, -half], [r * 0.7, -half], [r * 0.7, -half * 0.8], [r, -half * 0.8], [r, half * 0.8], [r * 0.7, half * 0.8], [r * 0.7, half], [0, half]], { segs: precision && s.fine ? 58 : 34, bevel: r * 0.09 });
    s.use('brass');
    for (const k of [-1, 1]) {
      s.at({ p: [0, half * k, 0], r: [k > 0 ? 0 : Math.PI, 0, 0] }, () => {
        s.lathe([[r * 0.46, 0], [r * 0.46, r * 0.12], [0, r * 0.12]], { segs: precision && s.fine ? 43 : 20, bevel: r * 0.04 });
        s.at({ p: [0, r * 0.12, 0] }, () => s.bolt(r * 0.2));
      });
    }
  });
  s.use('iron');
}

/** Clamped cable with brass ferrules at both ends. */
export function cable(s, pts, r, mat = 'iron') {
  s.use(mat).tube(pts, r, { sides: 7, steps: 4 });
  const ferrule = (a, b) => s.use('brass').aim(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], () => s.lathe(
    [[0, -r], [r * 1.7, -r], [r * 1.7, r * 1.6], [r * 1.35, r * 3], [0, r * 3]], { segs: 9, bevel: r }));
  ferrule(pts[0], pts[1]); ferrule(pts[pts.length - 1], pts[pts.length - 2]);
}
