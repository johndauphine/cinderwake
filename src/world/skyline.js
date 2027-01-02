/**
 * The drowned city. Six ruins stand near enough to be built: a frame that leans over its own fallen floors, a hall of bent
 * steel ribs, a lift house, a split tower of ring floors and two heavy blocks. Everything behind them is painted by code into three layers with haze between.
 */
import * as THREE from 'three';
import { fbm3, noise3 } from './geo.js';
import { M } from './kit.js';

const TAU = Math.PI * 2;

/** Loose flat-shaded faces gathered into one geometry. */
function soup() {
  const pos = [], nor = [], uv = [], idx = [], e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const s = {
    /** Corners run round the face; it is seen from the side they run anticlockwise on. */
    quad(a, b, c, d, u = 1, v = 1) {
      const i = pos.length / 3;
      e1.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); e2.set(d[0] - b[0], d[1] - b[1], d[2] - b[2]); e1.cross(e2).normalize();
      pos.push(...a, ...b, ...c, ...d); uv.push(0, 0, u, 0, u, v, 0, v);
      for (let k = 0; k < 4; k++) nor.push(e1.x, e1.y, e1.z);
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    },
    /** A square bar through the points, w wide and h high, with its ends closed. */
    bar(path, w, h = w) {
      const rings = path.map((p, i) => {
        const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], d = e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        const side = Math.abs(d.y) > 0.8 ? [1, 0, 0] : [d.z / Math.hypot(d.x, d.z), 0, -d.x / Math.hypot(d.x, d.z)], x = e2.set(...side).addScaledVector(d, -(side[0] * d.x + side[2] * d.z)).normalize().toArray();
        const y = [d.y * x[2] - d.z * x[1], d.z * x[0] - d.x * x[2], d.x * x[1] - d.y * x[0]];
        return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([m, n]) => p.map((v, k) => v + (x[k] * m * w + y[k] * n * h) / 2));
      });
      for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < 4; k++) s.quad(rings[i][k], rings[i][(k + 1) % 4], rings[i + 1][(k + 1) % 4], rings[i + 1][k], w, Math.hypot(...path[i].map((v, j) => path[i + 1][j] - v)));
      s.quad(...rings[rings.length - 1], w, h); s.quad(...[...rings[0]].reverse(), w, h);
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      return g.setIndex(idx);
    },
  };
  return s;
}

/** Steel torn out of a floor: it runs out level, droops and curls. */
function whisker(rng, [x, y, z], dir, len) {
  const turn = rng.range(-0.5, 0.5), drop = rng.range(0.1, 0.9), path = [[x - dir[0] * 0.5, y, z - dir[1] * 0.5]];
  for (let k = 1; k < 4; k++) { const t = k / 3, a = Math.atan2(dir[1], dir[0]) + turn * t * t; path.push([x + Math.cos(a) * len * t, y - drop * len * t ** 2.2, z + Math.sin(a) * len * t]); }
  return path;
}

/** A tall frame that has gone over to one side. Its upper floors broke loose and hang from the sound corner. */
function leaningFrame(rng) {
  const body = soup(), steel = soup(), BX = 5.2, BZ = 6, NX = 5, NZ = 2, F = 11, H = 4.1, seed = rng() * 90;
  // The eastern bays dropped as the corner pier failed. Carry the same
  // shear through slabs, surviving columns and the front spandrels.
  const at = (x, y, z) => {
    const slip = ease((x + 7) / 14) * ease((y - 4) / 19) * (0.82 + 0.03 * z);
    return [x + 0.11 * y + 0.0016 * y * y + 1.3 * slip, y * (1 - 0.0012 * y) - 4.8 * slip, z + 0.02 * y + slip];
  };
  /** Storeys still standing on a column line: the seaward corner is gone. */
  const stands = (i, j) => Math.max(2, Math.round(F * (1.02 - 0.15 * i + 0.1 * j) - 3.4 * noise3(i * 0.9 + seed, j, 2)));
  const X = (i) => (i - NX / 2) * BX, Z = (j) => (j - NZ / 2) * BZ;
  for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) {
    const n = stands(i, j), top = n * H + rng.range(0.4, 3);
    const path = [[X(i), -6, Z(j)], [X(i), n * H * 0.5, Z(j)], [X(i), n * H, Z(j)], [X(i) + rng.range(-0.3, 1), top, Z(j) + rng.range(-0.3, 0.3)]].map((p) => at(...p));
    body.bar(path, 1.05, 0.95);
    for (let k = 0; k < 2; k++) { const p = path[3]; steel.bar([p, [p[0] + rng.range(-0.4, 0.8), p[1] + 1.2, p[2]], [p[0] + rng.range(0.4, 2.2), p[1] + rng.range(0.8, 2), p[2] + rng.range(-0.8, 0.8)]], 0.14); }
  }
  for (let f = 1; f < F; f++) for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const reach = Math.min(stands(i, j), stands(i, j + 1)), far = Math.min(stands(i + 1, j), stands(i + 1, j + 1));
    if (f > reach) continue;
    // A bay whose far columns are gone breaks off in the air and sags.
    const cut = f > far, y = f * H, n = 3, out = [];
    for (let k = 0; k <= n; k++) { const z = Z(j) + (k / n) * BZ, r = cut ? rng.range(0.25, 0.95) : 1; out.push([X(i) + BX * r, y - (cut ? 1.5 * r * r : 0), z]); }
    for (let k = 0; k < n; k++) {
      const z0 = Z(j) + (k / n) * BZ, z1 = z0 + BZ / n, a = at(X(i), y, z0), b = at(X(i), y, z1), c = at(...out[k + 1]), d = at(...out[k]), low = (p) => [p[0], p[1] - 0.55, p[2]];
      body.quad(a, b, c, d, BX, BZ / n); body.quad(low(d), low(c), low(b), low(a), BX, BZ / n);
      if (cut) body.quad(d, c, low(c), low(d), BZ / n, 0.55);
      if (j === NZ - 1 && k === n - 1) body.quad(low(b), low(c), c, b, BX, 0.55);
      if (cut && rng() < 0.7) steel.bar(whisker(rng, [d[0], d[1] - 0.3, d[2]], [1, rng.range(-0.3, 0.6)], rng.range(1.5, 4)), 0.13);
    }
    // Here and there the wall between the columns survives, torn along its top.
    if (j === NZ - 1 && !cut && noise3(i * 1.7 + seed, f * 0.8, 5) > 0.52) {
      const tops = Array.from({ length: 5 }, (_, k) => H * (0.1 + 0.8 * noise3(i * 4 + k + seed, f * 3, 8)));
      for (let k = 0; k < 4; k++) {
        const x0 = X(i) + (k / 4) * BX, x1 = x0 + BX / 4, p = (x, h, z) => at(x, y + h, z);
        body.quad(p(x0, 0, Z(NZ)), p(x1, 0, Z(NZ)), p(x1, tops[k + 1], Z(NZ)), p(x0, tops[k], Z(NZ)), BX / 4, H);
      }
    }
  }
  // Fragments of the front spandrels hang by the reinforcement.
  const front = (i, floor) => at(X(i), H * floor - 0.35, Z(NZ) + 0.31);
  for (const [i, level, drop] of [[0, 5, 0.68], [1, 4, 1.16], [2, 3, 0.85]]) {
    const a = front(i, level + 1), b = front(i + 0.58, level + 1 - 0.29 * drop), c = front(i + 0.87, level + 1 - drop);
    body.bar([a, b, c], 1.4, 0.66);
    steel.bar([front(i + 1, level), b, front(i + 0.81, level + 0.31)], 0.21);
    steel.bar([c, [c[0] + 0.6, c[1] - 1.9, c[2] + 1.2], [c[0] + 1.9, c[1] - 2.3, c[2] + 1]], 0.14);
  }
  // Floors that came down whole lie against the foot.
  for (let k = 0; k < 4; k++) body.bar([[X(NX) - 2 + k * 3.2, 7 - k * 1.8, -3 + k], [X(NX) + 7 + k * 3, -5, 1 + k * 1.5]], rng.range(7, 10), 0.6);
  return [body.geometry(), steel.geometry()];
}

/** A long hall: steel ribs over low walls. Half the ribs have bent down or snapped. */
function ribbedHall(rng) {
  const body = soup(), steel = soup(), L = 46, W = 20, N = 9, seed = rng() * 90, ribs = [];
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1) - 0.5) * L, hurt = ease((noise3(i * 0.55 + seed, 1, 4) - 0.28) * 2.4), end = hurt > 0.72 ? rng.range(0.35, 0.6) : 1, path = [];
    for (let k = 0; k <= 15; k++) {
      const t = (k / 15) * end, a = Math.PI * (1 - t), fall = hurt * Math.sin(a) ** 2;
      path.push([x + 7 * fall * (k / 15), 3.4 + 12.5 * Math.sin(a) * (1 - 0.5 * fall) - (end < 1 && k > 11 ? 0.5 * (k - 11) ** 1.6 : 0), (Math.cos(a) * W) / 2]);
    }
    ribs.push(path); steel.bar(path, 0.34, 0.6);
    for (const s of end < 1 ? [-1] : [-1, 1]) body.bar([[x, -6, s * W / 2], [x, 3.8, s * W / 2]], 1.5, 1.7);
  }
  // Purlins tie the ribs that still reach each other; a few hang by one end.
  for (let i = 0; i < N - 1; i++) for (let k = 2; k < 15; k += 2) {
    const a = ribs[i][k], b = ribs[i + 1][k], gap = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (gap < 7.5) steel.bar([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - rng.range(0, 0.7), (a[2] + b[2]) / 2], b], 0.2); else if (rng() < 0.6) steel.bar([a, [a[0] + 1.4, a[1] - 1.5, a[2]], [a[0] + 1.8, a[1] - 4.5, a[2] + 0.4]], 0.24);
  }
  // Side walls, broken down between the piers.
  for (const s of [-1, 1]) for (let i = 0; i < (N - 1) * 3; i++) {
    const x0 = (i / ((N - 1) * 3) - 0.5) * L, x1 = x0 + L / ((N - 1) * 3), top = (x) => 0.4 + 6.5 * fbm3(x * 0.16 + seed, s, 2, 2) * noise3(x * 0.5, s, seed), z = s * W / 2;
    body.quad([x0, -6, z + 0.4], [x1, -6, z + 0.4], [x1, top(x1), z + 0.4], [x0, top(x0), z + 0.4], x1 - x0, 8);
    body.quad([x0, top(x0), z + 0.4], [x1, top(x1), z + 0.4], [x1, top(x1), z - 0.4], [x0, top(x0), z - 0.4], x1 - x0, 0.8);
  }
  return [body.geometry(), steel.geometry()];
}

/** A round tower, split from the top: curved wall with the windows blown out on one side, ring floors and a stair shaft on the other. */
function splitTower(rng) {
  const body = soup(), steel = soup(), R = 8.5, N = 28, H = 4.4, F = 12, seed = rng() * 90, lean = (x, y, z) => [x - 0.045 * y, y, z + 0.03 * y];
  const radius = (y) => R * (1.12 - 0.3 * ease(y / 50)), wall = (a) => { const open = Math.cos(a - 1.25); return F * H * (1 - 0.68 * ease(open * 1.5 + 0.35)) - 13 * noise3(Math.cos(a) * 3.4 + seed, 3, Math.sin(a) * 3.4); };
  const on = (a, y, r) => lean(Math.cos(a) * r, y, Math.sin(a) * r), turn = (i) => (i / N) * TAU, crown = Array.from({ length: N }, (_, i) => Math.min(Math.round(wall(turn(i - (i % 3))) / H) * H + rng.range(-1.6, 1.9), F * H - 7 - 2 * H * Math.floor(rng() * 2.6) + rng.range(-1, 1))), hole = (i, f) => f > 0 && i % 2 === 0 && noise3(i * 0.7 + seed, f * 0.9, 2) > 0.36;
  const floor = (a, b, y, ra, rb, torn) => {
    const r = radius(y), A = on(a, y, r * ra), B = on(b, y, r * rb), c = on(a, y, 1.2), d = on(b, y, 1.2), dn = (q) => [q[0], q[1] - 0.55, q[2]];
    body.quad(A, c, d, B, 2, 4); body.quad(dn(B), dn(d), dn(c), dn(A), 2, 4); body.quad(B, dn(B), dn(A), A, 2, 0.5);
    if (torn && rng() < 0.35) steel.bar(whisker(rng, dn(A), [Math.cos(a), Math.sin(a)], rng.range(1.5, 4.5)), 0.13);
  };
  for (let i = 0; i < N; i++) {
    const a = turn(i), b = turn(i + 1), ya = crown[i], yb = crown[(i + 1) % N], high = Math.max(ya, yb), last = F * H - 9;
    const sheet = (y0, y1a, y1b, r) => { const p = (c, y) => on(c, y, radius(y) - r); if (r) body.quad(p(a, y0), p(b, y0), p(b, y1b), p(a, y1a), 2, 4); else body.quad(p(b, y0), p(a, y0), p(a, y1a), p(b, y1b), 2, 4); };
    for (let f = -1; f < F; f++) {
      const y = f < 0 ? -6 : f * H, top = (f + 1) * H;
      if (high <= y) break;
      // A storey is a parapet, an opening and a lintel, or plain wall; where it tears off, it ends in a slant.
      if (Math.min(ya, yb) > top && hole(i, f)) {
        for (const r of [0, 0.9]) { sheet(y, y + 1.2, y + 1.2, r); sheet(top - 0.8, top, top, r); }
        const r = radius(y + 1.2); body.quad(on(b, y + 1.2, r), on(a, y + 1.2, r), on(a, y + 1.2, r - 0.9), on(b, y + 1.2, r - 0.9), 2, 0.9);
      } else for (const r of [0, 0.9]) sheet(y, Math.max(y, Math.min(top, ya)), Math.max(y, Math.min(top, yb)), r);
      if (f > 0 && y < last) floor(a, b, y, 1, 1, false);
    }
    // Ring floors reach out past the torn wall.
    for (let f = Math.max(1, Math.ceil(high / H)); f * H <= Math.min(last, high + 15); f++) { const reach = (c) => 0.5 + 0.55 * noise3(Math.cos(c) * 2 + seed, f * 1.3, Math.sin(c) * 2); floor(a, b, f * H, reach(a), reach(b), true); }
    body.quad(on(b, yb, radius(yb)), on(a, ya, radius(ya)), on(a, ya, radius(ya) - 0.9), on(b, yb, radius(yb) - 0.9), 2, 0.9);
  }
  body.bar([lean(0, -6, 0), lean(0, 20, 0), lean(0, F * H - 11, 0), lean(0.5, F * H - 7, 0.3)], 2.6, 2.4);
  for (let n = 0; n < 5; n++) steel.bar([lean(rng.range(-1, 1), F * H - 9, rng.range(-1, 1)), lean(rng.range(-1, 2), F * H - 4, 0), lean(rng.range(1, 5), F * H - rng.range(1, 5), rng.range(-1, 2))], 0.18);
  return [body.geometry(), steel.geometry()];
}

const ease = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

/** A heavy block of storeys, W by D on plan and F high: whole at one end, broken down in steps to the other, with deep dark windows. */
function massif(rng, W, D, F) {
  const body = soup(), steel = soup(), dark = soup(), H = 4.5, nx = Math.round(W / 2.7), nz = Math.round(D / 2.7), seed = rng() * 90, lean = rng.range(-0.05, 0.05), side = rng.pick([-1, 1]), plan = [];
  for (let i = 0; i < nz; i++) plan.push([W / 2, (i / nz - 0.5) * D]);
  for (let i = 0; i < nx; i++) plan.push([(0.5 - i / nx) * W, D / 2]);
  for (let i = 0; i < nz; i++) plan.push([-W / 2, (0.5 - i / nz) * D]);
  for (let i = 0; i < nx; i++) plan.push([(i / nx - 0.5) * W, -D / 2]);
  const N = plan.length, on = ([x, z], y, k = 0) => [x * (1 - (2 * k) / W) + lean * y, y, z * (1 - (2 * k) / D)];
  // The break keeps to whole storeys for two or three bays at a time.
  const crown = plan.map((_, i) => { const x = (plan[i][0] + plan[(i + 1) % N][0]) / 2, z = (plan[i][1] + plan[(i + 1) % N][1]) / 2; const u = 0.5 + (side * x) / W; return Math.max(1.3 * H, H * Math.round(F * (1 - 0.62 * ease(u * 1.5 - 0.42)) - 2.6 * noise3(Math.floor(i / 2.5) * 0.9 + seed, z * 0.05, 2)) + rng.range(-1.5, 1.2)); });
  const deck = Math.min(...crown) - 1;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, a = plan[i], b = plan[j], ya = crown[i], yb = ya + 1.1 * (noise3(i * 2.3, seed, 6) - 0.5), next = crown[j], mix = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const sheet = (s, t, y0, y1, y2 = y1) => body.quad(on(mix(t), y0), on(mix(s), y0), on(mix(s), y1), on(mix(t), y2), 2.7, H);
    for (let f = -1; f < F; f++) {
      const y = f < 0 ? -6 : f * H, top = (f + 1) * H;
      if (Math.max(ya, yb) <= y) break;
      if (f < 0 || Math.min(ya, yb) < top || noise3(i * 0.8 + seed, f * 1.1, 4) < 0.44) { sheet(0, 1, y, Math.max(y, Math.min(top, ya)), Math.max(y, Math.min(top, yb))); continue; }
      const burst = noise3(i * 1.3, f, seed) > 0.62;
      const s = burst ? 0.045 : 0.24, t = burst ? 0.97 : 0.78, y0 = y + (burst ? 0.42 : 1.2), y1 = y + (burst ? 4 : 3.1);
      sheet(0, 1, y, y0); sheet(0, 1, y1, top); sheet(0, s, y0, y1); sheet(t, 1, y0, y1);
      // Recess the bays so the jambs and underside of the lintel catch
      // light separately. The outer sill remains on the smaller windows.
      const corner = (a, b, d = 0) => on(mix(a), b, d);
      dark.quad(corner(t, y0, 1.2), corner(s, y0, 1.2), corner(s, y1, 1.2), corner(t, y1, 1.2));
      body.quad(corner(t, y0), corner(t, y0, 1.2), corner(t, y1, 1.2), corner(t, y1));
      body.quad(corner(s, y0, 1.2), corner(s, y0), corner(s, y1), corner(s, y1, 1.2));
      body.quad(corner(t, y1), corner(t, y1, 1.2), corner(s, y1, 1.2), corner(s, y1));
      if (!burst) body.quad(corner(t, y0 - 0.16, -0.15), corner(s, y0 - 0.16, -0.15), corner(s, y0), corner(t, y0));
    }
    // Where the break drops to the next bay, the sheer end of the wall shows.
    const [lo, hi] = yb < next ? [yb, next] : [next, yb], o = on(b, lo), q = on(b, lo, 1.3), r = on(b, hi, 1.3), u = on(b, hi);
    if (yb < next) body.quad(o, q, r, u, 1.3, hi - lo); else body.quad(q, o, u, r, 1.3, hi - lo);
    // Thickness of the wall, its inner face and the floor that lies open inside.
    body.quad(on(b, yb), on(a, ya), on(a, ya, 1.3), on(b, yb, 1.3), 2.7, 1.3);
    body.quad(on(a, deck, 1.3), on(b, deck, 1.3), on(b, yb, 1.3), on(a, ya, 1.3), 2.7, H);
    body.quad(on(b, deck, 1.3), on(a, deck, 1.3), on([0, 0], deck + 2.5), on([0, 0], deck + 2.5), 2.7, 4);
    if (rng() < 0.3) { const p = on(a, ya - 0.4, 0.5), l = Math.hypot(...a); steel.bar(whisker(rng, p, [a[0] / l, a[1] / l], rng.range(1.2, 3)), 0.16); }
  }
  // The stair core outlived the floors round it.
  body.bar([on([side * W * 0.16, 0], 0), on([side * W * 0.16, 0], F * H * 0.66), on([side * W * 0.16 + 0.6, 0.3], F * H * 0.72)], 4.4, 4);
  return [body.geometry(), steel.geometry(), dark.geometry()];
}

/** A cargo lift on the old quays. The shaft remains, but the freight decks
 * have ripped away from its face, taking the outer right pier with them. */
function liftHouse(rng) {
  const body = soup(), steel = soup(), dark = soup();
  const at = (x, y, z) => [x - 0.048 * y, y, z + 0.034 * y];
  const pier = (x, z, y, width, depth) => body.bar([at(x, -5, z), at(x, y, z)], width, depth);
  pier(-2, -3, 39, 8.6, 8.8);
  pier(2.1, -4, 41, 2.4, 4);
  pier(-8, -2, 29, 3.5, 8);
  pier(7.6, -3, 21, 3.1, 9.5);
  for (const [x, top] of [[-8, 28.6], [-3, 34.3], [2.1, 30.8], [7.7, 19.3]]) {
    pier(x, 5, top, 1.3, 1.6);
    steel.bar([at(x, top - 0.2, 5), at(x, top + 1.1, 5), at(x - rng.range(0.4, 2.1), top + 2.5, 4.8)], 0.19);
  }
  for (let j = 0; j < 8; j++) {
    const y = 2 + j * 4.52, left = j > 5 ? -6 : -9.4;
    const x = [9.1, 8.6, 9.1, 8.25, 6.34, 5.2, 4.3, 0.8][j];
    const fall = j < 4 ? 0 : rng.range(0.26, 2.3);
    body.bar([at(left, y, 1.3), at(x - 2.9, y, 1.3), at(x, y - fall, 1.3)], 10.6, 0.64);
    dark.quad(at(left, y, 2), at(x - 1.2, y, 2), at(x - 1.2, y + 3.2, 2), at(left, y + 3.2, 2));
    if (j < 6) body.bar([at(left, y + 0.6, 5), at(j % 2 ? -3 : 2, y + 0.6, 5)], 0.93, 1.3);
    if (j >= 4) steel.bar(whisker(rng, at(x - 0.25, y - fall, 5), [1, 0.25], rng.range(1.1, 4)), 0.18);
  }
  // A bent jib and the surviving half of its tie rod.
  steel.bar([at(-1, 38, 0), at(-8, 41, 0), at(-12.2, 40.5, 0), at(-13.9, 38.3, 0)], 0.7, 0.83);
  steel.bar([at(-3, 38.4, -2), at(-3, 44, -2), at(-6, 46.3, -2)], 0.43);
  steel.bar([at(-3, 43.9, -2), at(-11.9, 40.5, 0)], 0.2);
  steel.bar([at(-3.3, 44, -2), at(3, 40.2, -2)], 0.24);
  return [body.geometry(), steel.geometry(), dark.geometry()];
}

/** The built ruins as [geometry, matrix, part]: part 0 is concrete, 1 steel, 2 the dark behind the windows. */
export function heroRuins(rng, seaY) {
  const low = (r) => massif(r, 27, 15, 9), broad = (r) => massif(r, 30, 17, 10);
  // The two heavy blocks carry the skyline between the yard's walls, either side of the crucible; the one on the right stands clear of the lighthouse.
  const ruins = [[leaningFrame, -66, -132, 0.35], [ribbedHall, 20, -116, -0.42], [splitTower, 84, -104, 0.3],
    [low, -54, -168, 0.22], [broad, 76, -196, -0.3], [liftHouse, 67, -137, -0.16]];
  return ruins.flatMap(([build, x, z, yaw]) => build(rng).map((g, i) => [g, M(x, seaY, z, yaw), i]));
}

// ---------------------------------------------------------------- painted layers

const SHEET_W = 4096, SHEET_H = 512;
/** Radius, arc and number of buildings of each layer, near to far. */
const LAYERS = [{ r: 185, n: 15, h: [14, 40] }, { r: 285, n: 21, h: [22, 66] }, { r: 430, n: 30, h: [34, 104] }], ARC = 2.5;

/** Breaks a line into a ragged one by moving midpoints; the ends stay. */
function ragged(rng, a, b, rough, depth = 4) {
  if (!depth) return [a];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = [(a[0] + b[0]) / 2 + rng.range(-1, 1) * rough * l * 0.4, (a[1] + b[1]) / 2 + rng.range(-1, 1) * rough * l];
  return [...ragged(rng, a, m, rough, depth - 1), ...ragged(rng, m, b, rough, depth - 1)];
}

/** Paints one layer; the pen works in metres with y upwards and its zero on the sea. */
function paint(pen, rng, width, { n, h: [h0, h1] }, low) {
  const tone = (v) => `rgb(${v},${v},${v})`, trace = (pts) => { pen.beginPath(); pts.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y))); };
  const line = (w, ...pts) => { pen.lineWidth = w; trace(pts); pen.stroke(); };
  const cut = (pts) => { pen.globalCompositeOperation = 'destination-out'; trace(pts); pen.fill(); pen.globalCompositeOperation = 'source-over'; };
  /** Weather inside the last outline: streaks, soot and paler stone where the skin came off. */
  const weather = (pts, x0, x1, top) => {
    pen.save(); trace(pts); pen.clip();
    for (let i = 0; i < 26; i++) {
      const x = rng.range(x0, x1), y = rng.range(0, top), dark = rng() < 0.6;
      pen.fillStyle = dark ? `rgba(20,20,20,${rng.range(0.08, 0.3)})` : `rgba(235,235,235,${rng.range(0.05, 0.2)})`;
      trace([...ragged(rng, [x, y], [x + rng.range(0.8, 5), y], 0.3, 2), ...ragged(rng, [x + rng.range(0.8, 5), y], [x + rng.range(0, 2), y - rng.range(4, 18)], 0.2, 2)]); pen.fill();
    }
    pen.restore();
  };
  const kinds = {
    /** Masonry block under one broken roofline: whole at its peak, one corner fallen most of the way, nothing overhanging. */
    block(x, w, h) {
      const lean = rng.range(-0.05, 0.05), seed = rng() * 90, N = 46, peak = rng.range(0.2, 0.8), fall = [rng.range(0.1, 0.5), rng.range(0.1, 0.5)], worst = rng.int(0, 1), storey = rng.range(3.4, 5), bay = rng.range(2.4, 4);
      fall[worst] = rng.range(0.55, 0.85);
      // The break follows floors and piers for a stretch, then drops; loose teeth stand on it.
      const roof = (u) => { const s = u < peak ? (peak - u) / peak : (u - peak) / (1 - peak), y = h * (1 - fall[u < peak ? 0 : 1] * ease(s * 1.25 - 0.12 + 0.34 * (noise3(u * 5 + seed, 1, 1) - 0.5))); return Math.max(3, y - storey * 1.3 * noise3(u * 11 + seed, 2, 2) - 1.6 * noise3(u * 37, seed, 3)); };
      const at = (u, y) => [x + (u - 0.5) * w + lean * y, y], pts = [at(0, -8), ...Array.from({ length: N + 1 }, (_, i) => at(i / N, roof(i / N))), at(1, -8)];
      pen.fillStyle = tone(rng.int(96, 150)); trace(pts); pen.fill(); weather(pts, x - w / 2, x + w / 2, h);
      for (let y = storey * 0.8, row = 0; y < h; y += storey, row++) {
        // Storeys do not line up: each has its own rhythm, and some are blind.
        if (noise3(row * 1.3, seed, 7) < 0.3) continue;
        const step = bay * (0.8 + 0.9 * noise3(row * 1.7, seed, 5)), high = storey * (0.3 + 0.35 * noise3(row * 2.3, seed, 9)), wide = step * (0.28 + 0.3 * noise3(row * 2.9, seed, 4));
        for (let d = bay * (0.5 + noise3(row * 3.1, seed, 1)); d < w - bay; d += step) {
          const u = d / w, t = noise3(d * 0.13 + seed, y * 0.1, 2) + rng.range(-0.1, 0.1);
          if (t < 0.5 || y + storey > roof(u + wide / w / 2)) continue;
          // Where the skin failed, two bays gape as one under a ragged lintel.
          const big = t > 0.74 && d + step + wide < w - 1, over = big ? step + wide : wide, top = y + high * (big ? 1.35 : 1), n = big ? 6 : 1;
          const q = [at(u, y), at(u + over / w, y), ...Array.from({ length: n + 1 }, (_, i) => at(u + (over / w) * (1 - i / n), top - (big ? rng.range(0, high * 0.4) : 0)))];
          const open = y / h > 0.4 + 0.45 * noise3(d * 0.07, seed, 3);
          if (open) cut(q); else { pen.fillStyle = tone(rng.int(22, 62)); trace(q); pen.fill(); }
          // The back wall has lost different bays. Only part of the sky shows through both walls.
          pen.save(); trace(q); pen.clip();
          const shade = noise3(d * 0.22, seed, row), inset = over * (0.16 + 0.53 * shade);
          pen.fillStyle = tone(29);
          pen.fillRect(q[0][0] - 0.4, y, inset + 0.4, top - y);
          pen.fillRect(q[0][0] - 0.4, top - 0.4, over + 1, 0.52);
          if (big || shade > 0.64) {
            pen.strokeStyle = tone(48);
            line(0.26, [q[0][0] + inset * 0.5, y], [q[1][0] - 0.22, top]);
          }
          pen.fillStyle = tone(199);
          pen.fillRect(q[0][0], y, over, 0.19);
          pen.restore();
        }
      }
      // Bent steel stands out of the break.
      pen.strokeStyle = tone(60);
      for (let n = 0; n < 7; n++) { const u = rng.range(0.04, 0.96), [a, b] = at(u, roof(u)), d = rng.range(-2, 2); line(0.16, [a, b - 1], [a + d * 0.2, b + rng.range(0.8, 2)], [a + d, b + rng.range(1, 2.6)]); }
    },
    /** Bare frame: leaning posts, sagging floors, slabs on end. */
    frame(x, w, h) {
      const posts = Math.max(3, Math.round(w / 4.5)), storey = rng.range(3.6, 4.8), lean = rng.range(-0.13, 0.13), seed = rng() * 90, top = (u) => h * (0.35 + 0.75 * noise3(u * 2.6 + seed, 1, 1)), X = (u, y) => x + (u - 0.5) * w + lean * y * (0.6 + 0.4 * (y / h));
      pen.strokeStyle = tone(rng.int(78, 120));
      for (let i = 0; i <= posts; i++) { const u = i / posts, t = top(u); line(0.95, [X(u, -8), -8], [X(u, t * 0.6), t * 0.6], [X(u, t) + rng.range(-0.6, 0.6), t]); }
      for (let y = storey; y < h; y += storey) for (let i = 0; i < posts; i++) {
        const a = i / posts, b = (i + 1) / posts, ta = top(a) > y, tb = top(b) > y;
        if (ta && tb) line(0.7, [X(a, y), y], [X((a + b) / 2, y), y - rng.range(0, 0.5)], [X(b, y), y]);
        else if (ta || tb) { const u = ta ? a : b, d = ta ? 1 : -1; line(0.6, [X(u, y), y], [X(u, y) + d * rng.range(1, 3), y - rng.range(0.4, 1.4)], [X(u, y) + d * rng.range(1.5, 4), y - rng.range(1.5, 5)]); }
        if (ta && tb && noise3(i * 1.3 + seed, y * 0.2, 6) > 0.56) { pen.fillStyle = tone(rng.int(62, 104)); trace([[X(a, y), y], [X(b, y), y], ...ragged(rng, [X(b, y), y + storey * rng.range(0.2, 1)], [X(a, y), y + storey * rng.range(0.2, 1)], 0.25, 3), [X(a, y), y]]); pen.fill(); }
      }
    },
    /** Drawn-in cooling shaft with a broken rim and a hole through its flank. */
    shaft(x, w, h) {
      const side = (s) => Array.from({ length: 12 }, (_, k) => { const t = k / 11; return [x + s * w * (0.5 - 0.2 * Math.sin(t * 2.5)), t * h * (s < 0 ? 1 : 0.82)]; }), l = side(-1), r = side(1).reverse(), pts = [[x - w / 2, -8], ...l, ...ragged(rng, l[11], r[0], 0.22, 5), ...r, [x + w / 2, -8]];
      pen.fillStyle = tone(rng.int(104, 150)); trace(pts); pen.fill(); weather(pts, x - w / 2, x + w / 2, h);
      const y = h * rng.range(0.35, 0.65), q = w * 0.14; cut([...ragged(rng, [x - q, y], [x + q * 0.4, y + q * 2], 0.3, 3), ...ragged(rng, [x + q * 0.4, y + q * 2], [x + q, y - q], 0.3, 3), ...ragged(rng, [x + q, y - q], [x - q, y], 0.3, 3)]);
    },
    /** Ribs of a roof, some down. */
    ribs(x, w, h) {
      const k = rng.int(4, 7), high = Math.min(h * 0.45, w * 0.55); pen.strokeStyle = tone(rng.int(70, 110));
      for (let i = 0; i < k; i++) { const c = x + (i / (k - 1) - 0.5) * w * 0.8, half = w * 0.24, end = rng() < 0.4 ? rng.range(0.3, 0.6) : 1; line(0.55, [c - half, -8], ...Array.from({ length: 13 }, (_, j) => { const a = Math.PI * (1 - (j / 12) * end); return [c + Math.cos(a) * half, 2 + Math.sin(a) * high]; }), ...(end === 1 ? [[c + half, -8]] : [])); }
      const wall = [[x - w / 2, -8], ...ragged(rng, [x - w / 2, high * 0.5], [x + w / 2, high * 0.3], 0.16, 5), [x + w / 2, -8]]; pen.fillStyle = tone(104); trace(wall); pen.fill();
    },
    /** Lattice mast, buckled part of the way up, with the stump of its jib. */
    mast(x, w, h) {
      const bend = rng.range(0.55, 0.8) * h, d = rng.pick([-1, 1]), off = (y) => (y > bend ? d * (y - bend) * 0.7 : 0), foot = Math.max(2.2, h * 0.06), side = (s, y) => [x + off(y) + s * foot * (1 - (0.75 * y) / h), y > bend ? bend + (y - bend) * 0.75 : y];
      pen.strokeStyle = tone(rng.int(56, 90));
      for (const s of [-1, 1]) line(0.5, side(s, -8), side(s, bend), side(s, h));
      for (let y = 0, s = 1; y < h - 3; y += 3.4, s = -s) { line(0.28, side(-s, y), side(s, y + 3.4)); line(0.24, side(-1, y), side(1, y)); }
      line(0.45, side(0, bend), [x - d * h * 0.28, bend + 2], [x - d * h * 0.34, bend - 5]); line(0.18, side(0, Math.min(h, bend + 5)), [x - d * h * 0.28, bend + 2]);
    },
    /** Upright drum on legs, its cap slipped and one leg buckled. */
    tank(x, w, h) {
      const r = Math.min(w * 0.24, h * 0.17), y = h * 0.62, d = rng.pick([-1, 1]), tip = d * rng.range(0.06, 0.2), at = (u, v) => [x + u * r - v * tip, y + v + u * r * tip]; pen.strokeStyle = pen.fillStyle = tone(rng.int(70, 112));
      for (const s of [-0.85, -0.3, 0.3, 0.85]) line(0.5, [x + s * r * 1.5, -8], [x + s * r * 1.2 + (s === d * 0.85 ? d * 1.4 : 0), y * 0.5], at(s, 0));
      line(0.28, [x - r, y * 0.3], [x + r * 0.9, y * 0.66]); line(0.28, [x + r, y * 0.3], [x - r * 0.9, y * 0.66]);
      const tall = h - y, drum = [at(-1, 0), at(1, 0), at(1, tall * 0.62), ...ragged(rng, at(1.2, tall * 0.66), at(0.15 * d, tall), 0.16, 3), at(-1.1, tall * 0.7), at(-1, tall * 0.62)]; trace(drum); pen.fill(); weather(drum, x - r, x + r, h);
    },
  };
  const order = ['block', 'frame', 'block', 'mast', 'shaft', 'block', 'ribs', 'block', 'tank', 'block', 'frame'], shift = rng.int(0, 10);
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5 + rng.range(-0.3, 0.3)) * (width / n), kind = order[(i + shift) % order.length], h = Math.min(h1 * 1.1, (h0 + (h1 - h0) * rng() ** 1.7) * low((x / width - 0.5) * ARC));
    kinds[kind](x, (width / n) * rng.range(0.55, 1.15), Math.max(6, kind === 'mast' ? h * 1.2 : h));
  }
  // Rubble and sunken roofs close the waterline.
  const seed = rng() * 90, heap = [[0, -9]];
  for (let x = 0; x <= width; x += 0.9) heap.push([x, 0.5 + 9 * fbm3(x * 0.045 + seed, 1, 1, 4) ** 2 + 1.2 * noise3(x * 0.8, seed, 1)]);
  pen.fillStyle = tone(84); trace([...heap, [width, -9]]); pen.fill();
}

/** Painted city behind the ruins: shade in red, cover in green. Nearer layers are drawn over farther ones. */
export function createSkyline(rng, { uniforms, haze, seaY, out }) {
  const canvas = document.createElement('canvas'); canvas.width = SHEET_W; canvas.height = SHEET_H;
  const pen = canvas.getContext('2d', { willReadFrequently: true }), data = new Uint8Array(SHEET_W * SHEET_H * LAYERS.length * 2), pos = [], uv = [], layer = [], idx = [];
  // Low on the bearings of the sun and of the lighthouse, and massed either side of them, where the yard looks out between its walls.
  const near = (a, at, wide) => Math.exp(-(((a - at) / wide) ** 2)), low = (a) => 1 - 0.62 * near(a, -0.25, 0.1) - 0.5 * near(a, 0.27, 0.05) + 0.9 * near(a, 0.39, 0.08) + 0.8 * near(a, -0.43, 0.09);
  LAYERS.forEach((l, k) => {
    const width = l.r * ARC, s = SHEET_W / width, base = 8 * s, high = SHEET_H / s - 8;
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, SHEET_W, SHEET_H); pen.setTransform(s, 0, 0, -s, 0, SHEET_H - base); pen.lineJoin = 'round';
    paint(pen, rng, width, { ...l, h: l.h.map((h) => Math.min(h, high * 0.8)) }, low);
    const px = pen.getImageData(0, 0, SHEET_W, SHEET_H).data;
    for (let y = 0; y < SHEET_H; y++) for (let x = 0; x < SHEET_W; x++) { const f = (y * SHEET_W + x) * 4, t = ((k * SHEET_H + SHEET_H - 1 - y) * SHEET_W + x) * 2; data[t] = px[f]; data[t + 1] = px[f + 3]; }
  });
  const sheet = new THREE.DataTexture(data, SHEET_W, SHEET_H * LAYERS.length, THREE.RGFormat);
  sheet.magFilter = THREE.LinearFilter; sheet.minFilter = THREE.LinearMipmapLinearFilter; sheet.generateMipmaps = true; sheet.anisotropy = 4; sheet.needsUpdate = true;
  [...LAYERS].reverse().forEach((l, n) => {
    const k = LAYERS.length - 1 - n, high = (SHEET_H * l.r * ARC) / SHEET_W, B = 12, o = pos.length / 3;
    for (let i = 0; i <= B; i++) { const a = (i / B - 0.5) * ARC; for (const v of [0, 1]) { pos.push(Math.sin(a) * l.r, seaY - 8 + v * high, -24 - Math.cos(a) * l.r); uv.push(i / B, (k + 0.004 + v * 0.992) / LAYERS.length); layer.push(k); } }
    for (let i = 0; i < B; i++) { const a = o + i * 2; idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('layer', new THREE.Float32BufferAttribute(layer, 1)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...uniforms, sheet: { value: sheet } },
    vertexShader: 'attribute float layer; varying vec3 vP; varying vec2 vUv; varying float vL; void main() { vP = position; vUv = uv; vL = layer; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: /* glsl */`
    uniform sampler2D sheet; uniform float t; varying vec3 vP; varying vec2 vUv; varying float vL; ${haze}
    void main() {
      vec2 s = texture2D(sheet, vUv).rg;
      if (s.g < 0.01) discard;
      vec3 V = normalize(vP - cameraPosition); float y = vP.y - ${seaY.toFixed(1)}, sun = max(dot(normalize(vec3(V.x, 0.0, V.z)), normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0);
      // Light creeps round the edges that stand against the sun.
      float rim = clamp(1.0 - textureLod(sheet, vUv, 3.0).g, 0.0, 1.0), shade = s.r / max(s.g, 0.2);
      vec3 c = vec3(0.021, 0.026, 0.029) * (0.13 + 2.3 * shade) + hazeWarm * rim * (0.02 + 0.19 * pow(sun, 6.0));
      float veil = 1.0 - (1.0 - hazeAmount(distance(vP, cameraPosition), vP.y)) * (1.0 - 0.1 * vL);
      // A bank of mist lies between one layer and the next.
      veil = max(veil, exp(-max(y, 0.0) * (0.1 - 0.022 * vL)) * 0.96);
      gl_FragColor = vec4(mix(c, hazeColor(V), veil), s.g); ${out} }`,
  }));
  mesh.name = 'city'; mesh.frustumCulled = false; mesh.renderOrder = -5;
  return mesh;
}
