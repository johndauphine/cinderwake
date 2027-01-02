/** Secondary detail shared by props and architecture: rivets, bolts, pipes, valves, chains, rails, ladders, rubble. */
import * as THREE from 'three';
import {
  angleBar, bendPath, chainLink, chamferBox, crease, drum, flange, hewnBlock, hexBolt, iBeam, lathe, rivetHead, rock, sagPath, tube,
} from './geo.js';
import { M, PAINT, along, facing } from './kit.js';
import { heightAt } from './layout.js';

export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0);

export const IRON = [0.92, 0.95, 1], RUST = [1, 0.74, 0.56], SOOT = [0.5, 0.5, 0.52], OCHRE = [1, 0.78, 0.42], TEAL = [0.62, 0.86, 0.86], PALE = [1, 0.98, 0.94], RED = [1, 0.5, 0.38], WORN = [0.7, 0.62, 0.45], BONE = [1, 0.97, 0.88];
PAINT.set(OCHRE, '#a87428').set(TEAL, '#4d7f7c').set(RUST, '#7a4230').set(PALE, '#8b918d').set(RED, '#8a3526').set(WORN, '#6b5836').set(BONE, '#bdb499');

export function createFittings(kit) {
  const { rng } = kit;
  const rocks = Array.from({ length: 9 }, (_, i) => rock(rng, 1, i < 5 ? 1 : 2));
  const pebbles = rocks.slice(0, 5);
  const shards = Array.from({ length: 5 }, () => rock(rng, 1, -1, 0.45));
  const hewn = new Map();

  const f = {
    /** A hewn block from a small pool, so hundreds of blocks stay cheap to generate. */
    block(w, h, d, o = {}) {
      const q = (x) => Math.max(0.15, Math.round(x / 0.15) * 0.15), id = `${q(w).toFixed(2)},${q(h).toFixed(2)},${q(d).toFixed(2)},${o.amp || 0},${o.chip ?? 0},${o.slant ? 1 : 0}${o.joint ? 1 : 0}${o.open ? 1 : 0}${o.flank ? 1 : 0}${o.seam ?? '-'}${o.seg ?? ''}/${o.cuts ?? ''}/${o.wear ?? ''}`;
      if (!hewn.has(id)) hewn.set(id, []);
      const pool = hewn.get(id);
      if (pool.length < 4) { pool.push(hewnBlock(q(w), q(h), q(d), rng, o)); return { g: pool[pool.length - 1], s: [w / q(w), h / q(h), d / q(d)] }; }
      return { g: rng.pick(pool), s: [w / q(w), h / q(h), d / q(d)] };
    },
    stone(w, h, d, x, y, z, ry = 0, o = {}) {
      // Turning a block round doubles the variety; its tilt has to turn with it.
      const b = f.block(w, h, d, o), turn = rng() < 0.5, fixed = o.joint || o.flank, k = turn && !fixed ? -1 : 1;
      // Stones with a back to the wall are mirrored instead.
      if (fixed && turn) b.s[0] *= -1;
      kit.add(o.mat || 'rubble', b.g, M(x, y, z, ry + (k < 0 ? Math.PI : 0), (o.rx || 0) * k, (o.rz || 0) * k, ...b.s), o);
    },
    box(mat, w, h, d, x, y, z, o = {}) { kit.add(mat, chamferBox(w, h, d, o.c ?? 0.015), M(x, y, z, o.ry || 0, o.rx || 0, o.rz || 0), o); },

    rivets(a, b, n, normal, r = 0.024, mat = 'blackIron') {
      // Five and six sided rivets each share a die. Scale the instance for
      // different diameters instead of splitting them into separate draws.
      const p = v3(), die = r < 0.03 ? 0.024 : 0.036;
      for (let i = 0; i < n; i++) {
        p.lerpVectors(a, b, n === 1 ? 0 : i / (n - 1));
        kit.inst(`rivet${die}`, () => rivetHead(die), mat, facing(p, normal, r / die));
      }
    },
    boltRing(c, axis, R, n, r = 0.026, mat = 'blackIron') {
      const q = new THREE.Quaternion().setFromUnitVectors(UP, axis), p = v3(), die = r < 0.02 ? 0.018 : 0.024;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        p.set(Math.cos(a) * R, 0, Math.sin(a) * R).applyQuaternion(q).add(c);
        kit.inst(`bolt${die}`, () => hexBolt(die), mat, facing(p, axis, r / die));
      }
    },

    /** Riveted pipe: swept elbows, flanged joints every few metres, brackets back to `wall` (a direction). */
    pipe(points, r, { mat = 'verdigrisCopper', bend = r * 2.2, wall = null, gap = 0.3, joint = 3, ends = true, tint, seg = r > 0.2 ? 14 : 12 } = {}) {
      const path = bendPath(points, bend);
      const body = tube(path, r, seg);
      if (mat === 'verdigrisCopper' && r >= 0.1) {
        // Carry the actual flange spacing into the copper shader. Project the
        // longest run onto its axis so even a two-ring tube has discrete joints.
        let length = 0;
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1], b = points[i], span = a.distanceTo(b);
          if (span <= length || span < 2) continue;
          length = span;
          body.userData.run = { a, axis: b.clone().sub(a).normalize(), pitch: span / Math.max(1, Math.round(span / joint)) };
        }
      }
      kit.add(mat, body, null, { tint, grime: 0.6 });
      const n = v3(), c = v3();
      const joinAt = (p, d) => {
        kit.add(mat, flange(r), facing(p, d), { tint });
        f.boltRing(c.copy(p).addScaledVector(d, 0.045), d, r * 1.34 + 0.012, 6, 0.018);
      };
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i], b = points[i + 1], len = a.distanceTo(b);
        n.subVectors(b, a).normalize();
        const k = Math.max(1, Math.round(len / joint));
        for (let j = 0; j <= k; j++) {
          const end = (i === 0 && j === 0) || (i === points.length - 2 && j === k);
          if ((j === 0 || j === k) && !(end && ends)) continue;
          const p = a.clone().lerp(b, j / k);
          joinAt(p, n.clone());
          if (wall && !end) f.bracket(p.addScaledVector(n, joint * 0.35 * (j < k ? 1 : -1)), n.clone(), wall, r, gap);
        }
        if (len > 1.5 && r > 0.1) {
          // Lapped seam strap with rivets halfway along.
          const p = a.clone().lerp(b, 0.5 / k + 0.02);
          kit.add(mat, lathe([[r, -0.05], [r + 0.012, -0.042], [r + 0.012, 0.042], [r, 0.05]], seg), facing(p, n), { tint });
        }
      }
    },
    bracket(p, dir, wall, r, gap) {
      kit.add('blackIron', lathe([[r, -0.035], [r + 0.02, -0.03], [r + 0.02, 0.03], [r, 0.035]], 14), facing(p, dir));
      const root = p.clone().addScaledVector(wall, gap);
      kit.add('blackIron', chamferBox(0.05, 0.08, Math.max(0.05, gap - r), 0.008), along(p.clone().addScaledVector(wall, r), root));
      const side = v3().crossVectors(dir, wall);
      kit.add('blackIron', chamferBox(0.26, 0.2, 0.025, 0.006), along(root.clone().addScaledVector(wall, -0.012), root.clone().addScaledVector(wall, 0.012)));
      for (const s of [-1, 1]) f.rivets(root.clone().addScaledVector(side, s * 0.09).addScaledVector(wall, -0.024), root, 1, wall.clone().negate(), 0.022);
    },

    /** Gate valve on a pipe: bonnet, stem and spoked hand wheel along `axis`. */
    valve(p, axis, s = 1, wheelMat = 'paintedSteel', tint = RED) {
      kit.in(facing(p, axis, s), () => {
        kit.add('brass', lathe([[0.13, -0.12], [0.17, -0.06], [0.17, 0.06], [0.12, 0.13], [0.09, 0.15], [0.09, 0.22], [0.13, 0.225], [0.13, 0.255], [0.06, 0.26], [0.05, 0.36], [0.022, 0.37], [0.022, 0.52], [0, 0.52]], 14));
        kit.add(wheelMat, new THREE.TorusGeometry(0.17, 0.018, 5, 18), M(0, 0.47, 0, 0, Math.PI / 2), { tint });
        for (let i = 0; i < 5; i++) kit.add(wheelMat, chamferBox(0.16, 0.014, 0.022, 0.004), M(Math.cos(i * 1.2566) * 0.085, 0.47, Math.sin(i * 1.2566) * 0.085, -i * 1.2566), { tint });
        kit.add('blackIron', drum(0.035, 0.05, 6), M(0, 0.485, 0));
      });
    },
    gauge(p, n, r = 0.11) {
      kit.in(facing(p, n), () => {
        kit.add('brass', lathe([[r * 0.9, -0.05], [r, -0.04], [r * 1.05, 0], [r * 1.05, 0.03], [r * 0.95, 0.045], [r * 0.88, 0.03], [r * 0.86, 0.012]], 32));
        kit.add('paintedSteel', drum(r * 0.87, 0.01, 32), M(0, 0.01, 0), { tint: PALE, grime: 0 });
        kit.add('blackIron', chamferBox(r * 0.9, 0.006, 0.008, 0.002), M(0.02, 0.022, 0.01, 0.7));
        kit.add('brass', drum(0.022, 0.12, 8), M(0, -0.1, 0));
      });
    },

    chain(a, b, s = 1, mat = 'blackIron') {
      const n = Math.max(2, Math.round(a.distanceTo(b) / (0.124 * s)));
      const d = v3().subVectors(b, a).normalize(), q = new THREE.Matrix4();
      for (let i = 0; i < n; i++) {
        const p = a.clone().lerp(b, (i + 0.5) / n);
        q.makeRotationY(i % 2 ? Math.PI / 2 : 0);
        kit.inst('link', () => chainLink(), mat, facing(p, d, s).multiply(q));
      }
    },
    /** Same chain as plain merged parts, for use inside kit.moving(). */
    chainParts(a, b, s = 1) {
      const n = Math.max(2, Math.round(a.distanceTo(b) / (0.118 * s))), d = v3().subVectors(b, a).normalize(), g = chainLink();
      for (let i = 0; i < n; i++) kit.add('blackIron', g, facing(a.clone().lerp(b, (i + 0.5) / n), d, s).multiply(new THREE.Matrix4().makeRotationY(i % 2 ? Math.PI / 2 : 0)));
    },
    hook(p, s = 1) {
      const path = bendPath([v3(0, 0.3, 0), v3(0, 0.05, 0), v3(0.13, -0.05, 0), v3(0.13, -0.24, 0), v3(-0.13, -0.24, 0), v3(-0.13, -0.08, 0)], 0.12);
      kit.add('blackIron', tube(path, (t) => 0.036 * (1 - 0.55 * Math.max(0, t - 0.55)), 8), M(p.x, p.y, p.z, 0, 0, 0, s));
      kit.add('paintedSteel', chamferBox(0.2, 0.26, 0.14, 0.02), M(p.x, p.y + 0.36 * s, p.z, 0, 0, 0, s), { tint: OCHRE });
    },
    cable(a, b, sag, r = 0.022, mat = 'rope', tint = SOOT) { kit.add(mat, tube(sagPath(a, b, sag), r, 6, false), null, { tint, grime: 0 }); },

    /** Tubular guard rail between two foot points, following any slope. */
    handrail(a, b, { h = 1.05, mat = 'paintedSteel', tint = OCHRE } = {}) {
      const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(len / 1.35));
      const lift = (p, y) => v3(p.x, p.y + y, p.z);
      for (const [y, r] of [[h, 0.026], [h * 0.55, 0.018]]) kit.add(mat, tube([lift(a, y), lift(b, y)], r, 8), null, { tint });
      const kick = v3().subVectors(b, a).length();
      kit.add('blackIron', chamferBox(0.008, 0.1, kick, 0.003), along(lift(a, 0.07), lift(b, 0.07)));
      for (let i = 0; i <= n; i++) {
        const p = a.clone().lerp(b, i / n);
        kit.add(mat, tube([p, lift(p, h)], 0.022, 7), null, { tint });
        kit.add('blackIron', lathe([[0.05, 0], [0.05, 0.012], [0.028, 0.02], [0.028, 0.07], [0.022, 0.075]], 8), M(p.x, p.y, p.z));
        kit.add(mat, new THREE.SphereGeometry(0.034, 8, 6), M(p.x, p.y + h, p.z), { tint });
      }
    },
    /** Rung ladder with stand-offs; `out` points away from the wall. */
    ladder(x, y0, y1, z, out, cage = false) {
      const side = v3(-out.z, 0, out.x), at = (s, y, o) => v3(x, y, z).addScaledVector(side, s).addScaledVector(out, o);
      for (const s of [-0.23, 0.23]) {
        kit.add('blackIron', chamferBox(0.014, 0.06, y1 - y0, 0.004), along(at(s, y0, 0.2), at(s, y1, 0.2), out.x ? 0 : Math.PI / 2));
        for (let y = y0 + 0.6; y < y1; y += 2.1) kit.add('blackIron', chamferBox(0.03, 0.03, 0.2, 0.005), along(at(s, y, 0), at(s, y, 0.2)));
      }
      for (let y = y0 + 0.3; y < y1; y += 0.3) kit.add('blackIron', tube([at(-0.23, y, 0.2), at(0.23, y, 0.2)], 0.014, 6), null, { tint: RUST });
      if (cage) for (let y = y0 + 2.4; y < y1; y += 0.9) {
        const path = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI; return at(-Math.cos(a) * 0.34, y, 0.2 + Math.sin(a) * 0.62); });
        kit.add('blackIron', tube(path, 0.016, 5), null);
      }
    },

    /** I-beam between two points with end plates. */
    beam(a, b, h = 0.4, w = 0.22, { mat = 'blackIron', roll = 0, tint, plate = true } = {}) {
      const len = a.distanceTo(b), m = along(a, b, roll);
      kit.add(mat, iBeam(len, h, w, h * 0.06, h * 0.08), m, { tint });
      if (plate) kit.in(m, () => {
        for (const s of [-1, 1]) {
          f.box(mat, w * 1.25, h * 1.15, 0.03, 0, 0, s * (len / 2 - 0.015), { tint });
          for (const i of [-1, 1]) for (const j of [-1, 1]) f.rivets(v3(i * w * 0.42, j * h * 0.38, s * (len / 2 - 0.03)), v3(), 1, v3(0, 0, -s));
        }
      });
    },
    /** Back-to-back angles: a truss member. */
    strut(a, b, w = 0.09, tint) {
      const g = angleBar(a.distanceTo(b), w), m = along(a, b);
      kit.in(m, () => {
        kit.add('blackIron', g, M(0.008, 0, 0), { tint });
        kit.add('blackIron', g, M(-0.008, 0, 0, 0, 0, Math.PI / 2), { tint });
      });
    },
    gusset(p, s, normalZ = 1, tint) {
      f.box('rivetPlate', s, s * 0.8, 0.02, p.x, p.y, p.z, { tint });
      for (let i = 0; i < 6; i++) {
        const q = v3(p.x + ((i % 3) - 1) * s * 0.32, p.y + (i < 3 ? 0.25 : -0.25) * s, p.z + 0.01 * normalZ);
        f.rivets(q, q, 1, v3(0, 0, normalZ), 0.026);
      }
    },

    /** Loose rubble inside a disc; big pieces near the middle. */
    rubble(x, z, r, n, y = 0, size = 0.16, mat = 'rubble', heap = 0) {
      for (let i = 0; i < n; i++) {
        const t = Math.sqrt(rng()), a = rng() * 6.283, s = size * (0.35 + rng() ** 2 * 1.1) * (1.2 - t * 0.6);
        const g = rng.pick(s < 0.4 ? pebbles : rocks);
        const at = y + heap * (1 - t) ** 1.2 * rng.range(0.5, 1) + s * 0.25;
        const px = x + Math.cos(a) * t * r, pz = z + Math.sin(a) * t * r, m = M(px, at, pz, a * 3, rng() * 3, rng() * 3, s);
        if (y || heap || f.grounded(px, pz)) kit.add(mat, g, m, { vary: 0.35, shadow: s > 0.15 && at > -1.3 });
      }
    },
    /** Whether the floor lies right under a point of the current frame's ground plane. */
    grounded(x, z) { const p = v3(x, 0, z).applyMatrix4(kit.top); return p.y - heightAt(p.x, p.z) < 0.1; },
    /** Fine chips, instanced. `y` may be a function of x and z. */
    chips(x, z, r, n, y = 0, size = 0.03, mat = 'rubble', tint = 1) {
      for (let i = 0; i < n; i++) {
        // The small iron filings use just two profiles shared by the whole floor.
        const t = rng(), a = rng() * 6.283, k = rng.int(0, mat === 'blackIron' ? 1 : 4), s = size * (0.5 + rng() * 1.4);
        const px = x + Math.cos(a) * t * r, pz = z + Math.sin(a) * t * r, h = typeof y === 'function' ? y(px, pz) : y;
        if (typeof y !== 'function' && y < 0.1 && !f.grounded(px, pz)) continue;
        kit.inst(`chip${k}`, () => shards[k].clone(), mat, M(px, h + s * 0.2, pz, a * 5, 0, 0, s), tint);
      }
    },
    /** One instanced stone chip. */
    chip(m, mat = 'rubble', tint = 1) { const k = rng.int(0, 4); kit.inst(`chip${k}`, () => shards[k].clone(), mat, m, tint); },
    rock: () => rng.pick(pebbles),

    /** Caged bulkhead lamp; returns the lamp position for the light list. */
    lamp(p, out, lit = true) {
      kit.in(facing(p, out), () => {
        kit.add('blackIron', lathe([[0.15, 0], [0.15, 0.03], [0.11, 0.05], [0.11, 0.09], [0.09, 0.1]], 14));
        kit.add(lit ? 'bulb' : 'brass', lathe([[0.075, 0.08], [0.085, 0.14], [0.07, 0.22], [0.03, 0.26], [0, 0.265]], 12), null, { grime: 0, streak: 0, vary: 0, shadow: false });
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
          kit.add('blackIron', tube(bendPath([v3(c * 0.12, 0.05, s * 0.12), v3(c * 0.12, 0.28, s * 0.12), v3(0, 0.31, 0)], 0.09, 4), 0.009, 5), null);
        }
        kit.add('blackIron', new THREE.TorusGeometry(0.118, 0.009, 5, 16), M(0, 0.17, 0, 0, Math.PI / 2));
      });
      return p.clone().addScaledVector(out, 0.35);
    },
    creased: (g, a) => crease(g, a),
  };
  return f;
}
