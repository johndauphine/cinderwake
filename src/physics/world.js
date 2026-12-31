/** One self-contained simulation. index.js builds the game's; the self-test builds many small ones. */
import * as THREE from 'three';
import { createStatics, segDist, D } from './statics.js';
import { createCharacters } from './character.js';
import { createBodies } from './bodies.js';
import { createRagdolls } from './ragdoll.js';
import { createRopes } from './rope.js';
import { createHitVolumes } from './hitvolumes.js';

/**
 * WORLD is every collider. WORLD_SHOT is the world as a shot meets it: the same without colliders flagged
 * bullets: false. SHOT is the mask for bullets: WORLD_SHOT, enemies, player and debris.
 */
export const MASK = { WORLD: 1, ENEMY: 2, PLAYER: 4, DEBRIS: 8, ALL: 15, WORLD_SHOT: 16, SHOT: 30 };
export const STEP = 1 / 60;
const GRAVITY = 13;        // a little over real: at this camera distance true gravity looks like floating

export function createSimulation({ colliders = [], gravity = GRAVITY } = {}) {
  const grid = createStatics(), hits = createHitVolumes(THREE);
  const chars = createCharacters(grid, THREE), bodies = createBodies(grid, THREE, gravity);
  const dolls = createRagdolls(grid, THREE, gravity), ropes = createRopes(grid, THREE, gravity);
  const v = new THREE.Vector3(), v2 = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  let known = -1;

  const gone = (p) => { if (p) { bodies.wakeBox(p.x0, p.y0, p.z0, p.x1, p.y1, p.z1); stir(p); } };
  /** Corpses and ropes near a collider that came or went must move again. */
  function stir(p) {
    const near = (x, y, z) => x > p.x0 - 0.6 && x < p.x1 + 0.6 && y > p.y0 - 0.6 && y < p.y1 + 0.6 && z > p.z0 - 0.6 && z < p.z1 + 0.6;
    for (const d of dolls.list) for (let i = 0; i < d.n * 3 && d.frozen; i += 3) if (near(d.X[i], d.X[i + 1], d.X[i + 2])) d.wake();
    for (const r of ropes.list) for (let i = 0; i < r.n * 3 && r.asleep; i += 3) if (near(r.X[i], r.X[i + 1], r.X[i + 2])) r.wake();
  }
  function syncColliders() { grid.sync(colliders, gone); known = colliders.length; }
  syncColliders();

  function fill(out, x, y, z, nx, ny, nz, dist, surface, object, part, mask) {
    const o = out || { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0, surface: '', object: null, part: null, mask: 0 };
    o.point.set(x, y, z);
    o.normal.set(nx, ny, nz);
    o.dist = dist; o.surface = surface; o.object = object; o.part = part; o.mask = mask;
    return o;
  }

  /** Ray against loose bodies and ragdolls. Shares hit fields with the caller through `deb`. */
  const deb = { t: 0, nx: 0, ny: 0, nz: 0, object: null, part: null, surface: '' };
  function rayDebris(ox, oy, oz, dx, dy, dz, max, ignore) {
    deb.object = null; deb.t = max;
    const { P, U, H, RAD, BALL, order, handles } = bodies;
    for (let k = 0; k < bodies.sorted; k++) {
      const i = order[k], p = i * 3, u = i * 9, x = ox - P[p], y = oy - P[p + 1], z = oz - P[p + 2];
      const along = -(x * dx + y * dy + z * dz), d2 = x * x + y * y + z * z - along * along, r = RAD[i];
      if (d2 > r * r || along < -r || along - r > deb.t || handles[i] === ignore) continue;
      if (BALL[i]) {
        const t = along - Math.sqrt(r * r - d2);
        if (t < 0 || t >= deb.t) continue;
        deb.t = t; deb.nx = (x + dx * t) / r; deb.ny = (y + dy * t) / r; deb.nz = (z + dz * t) / r;
      } else {
        let t0 = -Infinity, t1 = deb.t, face = 0, sg = 1, miss = false;
        for (let c = 0; c < 3 && !miss; c++) {
          const o = x * U[u + c * 3] + y * U[u + c * 3 + 1] + z * U[u + c * 3 + 2];
          const d = dx * U[u + c * 3] + dy * U[u + c * 3 + 1] + dz * U[u + c * 3 + 2], h = H[p + c];
          if (Math.abs(d) < 1e-9) { miss = Math.abs(o) > h; continue; }
          const g = d < 0 ? 1 : -1, near = (g * h - o) / d, far = (-g * h - o) / d;
          if (near > t0) { t0 = near; face = c; sg = g; }
          if (far < t1) t1 = far;
          miss = t0 > t1;
        }
        if (miss || t0 < 0) continue;
        deb.t = t0; deb.nx = U[u + face * 3] * sg; deb.ny = U[u + face * 3 + 1] * sg; deb.nz = U[u + face * 3 + 2] * sg;
      }
      deb.object = handles[i]; deb.part = null; deb.surface = handles[i].surface;
    }
    for (let k = 0; k < dolls.list.length; k++) {
      const d = dolls.list[k];
      if (d.owner === ignore) continue;
      const X = d.X, x = X[0] - ox, y = X[1] - oy, z = X[2] - oz, along = x * dx + y * dy + z * dz;
      if (x * x + y * y + z * z - along * along > 6 || along < -2.5 || along - 2.5 > deb.t) continue;
      for (let c = 0; c < d.MI.length; c += 2) {
        const i = d.MI[c] * 3, j = d.MI[c + 1] * 3;
        a.set(X[i], X[i + 1], X[i + 2]); b.set(X[j], X[j + 1], X[j + 2]);
        const t = hits.rayCapsule(a, b, d.MR[c / 2] * 1.15, ox, oy, oz, dx, dy, dz);
        if (t < 0 || t >= deb.t) continue;
        hits.normal(v2);
        deb.t = t; deb.nx = v2.x; deb.ny = v2.y; deb.nz = v2.z;
        deb.object = d; deb.part = d.ids[d.MI[c]]; deb.surface = d.surface;
      }
    }
    return deb.object !== null;
  }

  const sim = {
    MASK, colliders, bodies, grid, stats: bodies.stats,
    get ragdolls() { return dolls.list; },
    get ropes() { return ropes.list; },
    get characters() { return chars.list; },

    // -- colliders --
    addCollider(c) {
      if (!colliders.includes(c)) colliders.push(c);
      grid.add(c);
      known = colliders.length;
      return c;
    },
    removeCollider(c) {
      const i = colliders.indexOf(c);
      if (i >= 0) colliders.splice(i, 1);
      gone(grid.remove(c));
      known = colliders.length;
    },
    /** Call after editing world.colliders directly without changing its length. Changes in length are noticed. */
    syncColliders,

    // -- queries --
    /**
     * Nearest hit along a ray, or null. `dir` need not be unit length. `ignore` skips one owner (the shooter).
     * Pass `out` (an earlier result) to reuse it and avoid allocating.
     *
     * The default mask, ALL, stops at every collider, railings and invisible bounds included. For anything that is
     * fired use MASK.SHOT, which passes through those. If a mask has both WORLD and WORLD_SHOT, WORLD wins. World hits
     * report mask 1 either way.
     */
    raycast(origin, dir, max = 200, mask = MASK.ALL, ignore = null, out = null) {
      const l = Math.hypot(dir.x, dir.y, dir.z);
      if (!(l > 0)) return null;
      const ox = origin.x, oy = origin.y, oz = origin.z, dx = dir.x / l, dy = dir.y / l, dz = dir.z / l;
      let t = max, kind = 0;
      if (mask & 17 && grid.ray(ox, oy, oz, dx, dy, dz, t, !(mask & 1))) { t = grid.hit.t; kind = 1; }
      if (mask & 6 && hits.ray(ox, oy, oz, dx, dy, dz, t, mask, ignore)) { t = hits.hit.t; kind = 2; }
      if (mask & 8 && rayDebris(ox, oy, oz, dx, dy, dz, t, ignore)) { t = deb.t; kind = 3; }
      if (!kind) return null;
      const h = kind === 1 ? grid.hit : kind === 2 ? hits.hit : deb;
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      if (kind === 1) return fill(out, x, y, z, h.nx, h.ny, h.nz, t, h.proxy.surface, h.proxy.ref, null, 1);
      if (kind === 2) {
        const d = h.vol.def;
        return fill(out, x, y, z, h.nx, h.ny, h.nz, t, d.surface || h.set.owner?.surface || 'ceramic', h.set.owner, d.part ?? null, h.set.mask);
      }
      return fill(out, x, y, z, h.nx, h.ny, h.nz, t, deb.surface, deb.object, deb.part, 8);
    },

    /**
     * Swept sphere against the world only. `dist` is how far the centre can go; `point` is the contact. Pass
     * MASK.WORLD_SHOT as the mask to go through railings and invisible bounds.
     */
    sphereCast(origin, dir, radius, max = 100, out = null, mask = MASK.WORLD) {
      const l = Math.hypot(dir.x, dir.y, dir.z);
      if (!(l > 0) || !grid.cast(origin.x, origin.y, origin.y, origin.z, radius, dir.x / l, dir.y / l, dir.z / l, max, !(mask & 1))) return null;
      const h = grid.hit;
      return fill(out, h.px, h.py, h.pz, h.nx, h.ny, h.nz, h.t, h.proxy.surface, h.proxy.ref, null, 1);
    },

    /**
     * Everything within a sphere, one entry per owner: { object, part, point, dist, mask, exposed }. `exposed` is
     * false when the world blocks the line from the centre. World colliders are included only with mask 1.
     */
    overlapSphere(center, radius, mask = MASK.ENEMY | MASK.PLAYER, out = []) {
      out.length = 0;
      const { x, y, z } = center;
      const add = (object, part, px, py, pz, dist, m) => {
        out.push({ object, part, point: new THREE.Vector3(px, py, pz), dist, mask: m, exposed: m === 1 || sim.visible(center, px, py, pz) });
      };
      if (mask & 1) {
        const n = grid.query(x - radius, y - radius, z - radius, x + radius, y + radius, z + radius), found = grid.found.slice(0, n);
        for (const p of found) {
          const d = segDist(p, x, y, y, z);
          if (d < radius) add(p.ref, null, D.px, D.py, D.pz, Math.max(0, d), 1);
        }
      }
      if (mask & 6) hits.near(x, y, z, radius, mask, (set, vol, d, p) => add(set.owner, vol.def.part ?? null, p.x, p.y, p.z, d, set.mask));
      if (mask & 8) {
        const { P, RAD, order, handles } = bodies;
        for (let k = 0; k < bodies.sorted; k++) {
          const i = order[k], p = i * 3, d = Math.max(0, Math.hypot(P[p] - x, P[p + 1] - y, P[p + 2] - z) - RAD[i]);
          if (d < radius) add(handles[i], null, P[p], P[p + 1], P[p + 2], d, 8);
        }
      }
      return out;
    },

    /** Line of sight: true if nothing that stops a shot lies between a point and (x, y, z). Railings do not count. */
    visible(from, x, y, z) {
      const dx = x - from.x, dy = y - from.y, dz = z - from.z, l = Math.hypot(dx, dy, dz);
      return l < 0.05 || !grid.ray(from.x, from.y, from.z, dx / l, dy / l, dz / l, l - 0.04, true);
    },

    registerHitVolumes: (owner, mask, volumes) => hits.register(owner, mask, volumes),
    unregisterHitVolumes: (owner) => hits.unregister(owner),

    // -- motion --
    moveCapsule: chars.move,
    removeCapsule: chars.remove,
    addBody: bodies.add,
    addRope: ropes.add,
    ragdoll: dolls.add,

    /**
     * Pushes bodies, ragdolls and ropes away from a point. `force` is the impulse in newton seconds that a one
     * square metre target would take at the centre: about 600 for a grenade, 1500 for a boss slam.
     */
    explode(point, radius, force) {
      const { P, RAD, IM, handles } = bodies, px = point.x, py = point.y, pz = point.z;
      // Seen from slightly above the ground, or a grenade in a dip would throw nothing.
      v.set(px, py + 0.15, pz);
      const falloff = (d) => { const f = Math.max(0, 1 - d / radius); return f * f; };
      const blast = (x, y, z, d) => (sim.visible(v, x, y, z) ? 1 : 0.12) * falloff(d) * force;
      for (let i = 0; i < handles.length; i++) {
        if (!handles[i]) continue;
        const p = i * 3, x = P[p] - px, y = P[p + 1] - py, z = P[p + 2] - pz, d = Math.hypot(x, y, z) || 0.01;
        if (d - RAD[i] > radius) continue;
        let j = blast(P[p], P[p + 1], P[p + 2], Math.max(0, d - RAD[i])) * Math.min(1, 2.5 * RAD[i] * RAD[i]);
        // True masses leave stone inert, so beyond 5 kg the push grows with the square root of the mass.
        j = Math.min(j * Math.max(1, Math.sqrt(0.2 / IM[i])), 17 / IM[i]);
        if (j * IM[i] < 0.05) continue;
        // Upward bias throws rubble into view rather than along the floor.
        const up = 0.45, l = Math.hypot(x / d, y / d + up, z / d);
        v2.set((x / d / l) * j, ((y / d + up) / l) * j, (z / d / l) * j);
        handles[i].applyImpulse(v2);
        const r = RAD[i] * 0.45, s = i * 2.399;       // push off-centre so pieces tumble, each its own way
        bodies.torque(i, r * Math.cos(s), r * Math.sin(s * 1.7), r * Math.sin(s), v2.x, v2.y, v2.z);
      }
      for (const r of dolls.list) {
        const X = r.X, c = r.anchor * 3, d = Math.hypot(X[c] - px, X[c + 1] - py, X[c + 2] - pz);
        if (d > radius + 1) continue;
        r.wake();
        for (let i = 0; i < r.n; i++) {
          const p = i * 3, x = X[p] - px, y = X[p + 1] - py, z = X[p + 2] - pz, l = Math.hypot(x, y, z) || 0.01;
          const w = Math.min(14, (blast(X[p], X[p + 1], X[p + 2], l) * 0.8) / r.mass);
          r.V[p] += (x / l) * w; r.V[p + 1] += (y / l + 0.4) * w; r.V[p + 2] += (z / l) * w;
        }
      }
      for (const r of ropes.list) {
        const X = r.X;
        for (let i = 0; i < r.n; i++) {
          const p = i * 3, x = X[p] - px, y = X[p + 1] - py, z = X[p + 2] - pz, d = Math.hypot(x, y, z) || 0.01;
          if (d > radius || r.fixed[i]) continue;
          const k = Math.min(0.05, blast(X[p], X[p + 1], X[p + 2], d) * 2e-4) / d;
          r.wake();
          r.Y[p] -= x * k; r.Y[p + 1] -= y * k; r.Y[p + 2] -= z * k;
        }
      }
    },

    // -- running --
    /** Marks hit volumes for refresh. Call once per rendered frame. */
    beginFrame() { hits.stale(); },
    step(dt = STEP) {
      if (colliders.length !== known) syncColliders();
      chars.tick(dt);
      kick(dt);
      bodies.step(dt);
      dolls.step(dt);
      ropes.step(dt);
    },
    draw(alpha) { bodies.draw(alpha); dolls.draw(alpha); ropes.draw(alpha); },
    /** Removes every body, ragdoll and rope; keeps colliders, characters and hit volumes. */
    clear() { bodies.clear(); dolls.list.length = 0; ropes.list.length = 0; },
  };

  /** Characters shove loose pieces aside. Nothing pushes back, so debris can never trap a player. */
  function kick(dt) {
    const { P, V, IM, BB, RAD, H, order } = bodies;
    for (let c = 0; c < chars.list.length; c++) {
      const o = chars.list[c], x = o.pos.x, y = o.pos.y, z = o.pos.z, r = o.radius;
      for (let k = 0; k < bodies.sorted; k++) {
        const i = order[k], b6 = i * 6;
        if (BB[b6] > x + r) break;
        if (BB[b6 + 3] < x - r || BB[b6 + 2] > z + r || BB[b6 + 5] < z - r || BB[b6 + 1] > y + o.height || BB[b6 + 4] < y + 0.01) continue;
        const p = i * 3, dx = P[p] - x, dz = P[p + 2] - z, d = Math.hypot(dx, dz) || 0.01;
        const reach = r + Math.min(RAD[i], Math.max(H[p], H[p + 2])) * 0.8;
        if (d > reach) continue;
        const nx = dx / d, nz = dz / d, walk = Math.max(0, (o.moved.x * nx + o.moved.z * nz) / dt);
        const want = Math.min(6, walk * 1.15 + (reach - d) * 6), vn = V[p] * nx + V[p + 2] * nz;
        if (vn >= want || want < 0.05) continue;
        const add = (want - vn) * Math.min(1, 45 * IM[i]);       // heavy blocks give way slowly
        bodies.wake(i);
        V[p] += nx * add; V[p + 2] += nz * add;
        if (IM[i] > 0.05) V[p + 1] += add * 0.18;
      }
    }
  }
  return sim;
}
