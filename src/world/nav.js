/** Grid navigation built from the colliders: 8-way A* with clearance, then string pulling. */
import * as THREE from 'three';
import { heightAt } from './layout.js';

const CELL = 0.5, X0 = -36, Z0 = -28, NX = 144, NZ = 112, N = NX * NZ;
const AGENT = 0.42, STEP_UP = 0.36, BODY = 1.7;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Distance in plan from a point to a yawed box, as left by `plan` below. */
function boxDistance(b, x, z) {
  const dx = x - b.x, dz = z - b.z;
  const u = Math.abs(dx * b.cos - dz * b.sin) - b.hx, w = Math.abs(dx * b.sin + dz * b.cos) - b.hz;
  return Math.hypot(Math.max(u, 0), Math.max(w, 0)) + Math.min(Math.max(u, w), 0);
}

/** What the grid asks of a box, worked out once. `reach` is no less than the distance from its centre to a corner. */
const plan = (c) => ({ x: c.center.x, z: c.center.z, hx: c.half.x, hz: c.half.z, cos: Math.cos(c.yaw), sin: Math.sin(c.yaw),
  low: c.center.y - c.half.y, top: c.center.y + c.half.y, reach: Math.hypot(c.half.x, c.half.z) + 0.01 });

export function buildNav(colliders) {
  const height = new Float32Array(N), clear = new Float32Array(N), blocks = new Uint8Array(N), region = new Int16Array(N).fill(-1);
  const solids = colliders.filter((c) => !c.ground && c.solid !== false).map(plan);
  const cx = (i) => X0 + (i % NX) * CELL, cz = (i) => Z0 + Math.floor(i / NX) * CELL;

  /** Metres of free space around a point for a standing body, capped at 3; also stops at drops. */
  function clearance(x, z) {
    const h = heightAt(x, z);
    let d = 3;
    for (const b of solids) {
      if (b.low > h + BODY || b.top < h + STEP_UP) continue;
      // Too far away to be the nearest, whatever its turn.
      const far = Math.max(d, 0) + b.reach, dx = x - b.x, dz = z - b.z;
      if (dx * dx + dz * dz > far * far) continue;
      d = Math.min(d, boxDistance(b, x, z));
    }
    for (let r = 0.25; r < d && r <= 1.5; r += 0.25) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        if (Math.abs(heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r) - h) > 0.35 + r * 0.55) { d = Math.min(d, r); break; }
      }
    }
    return d;
  }
  for (let i = 0; i < N; i++) { height[i] = heightAt(cx(i), cz(i)); clear[i] = clearance(cx(i), cz(i)); }

  const index = (x, z) => {
    const i = Math.round((x - X0) / CELL), j = Math.round((z - Z0) / CELL);
    return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i;
  };
  const open = (i, r = AGENT) => i >= 0 && clear[i] >= r && !blocks[i];
  const linked = (a, b) => Math.abs(height[a] - height[b]) <= STEP_UP + 0.05;

  // Keep only the main connected region, so sealed pockets never look walkable.
  let main = 0, size = 0, regions = 0;
  const stack = [];
  for (let s = 0; s < N; s++) {
    if (region[s] >= 0 || clear[s] < AGENT) continue;
    let n = 0;
    region[s] = regions; stack.push(s);
    while (stack.length) {
      const c = stack.pop(); n++;
      for (const [dx, dz] of DIRS) {
        const i = (c % NX) + dx, j = Math.floor(c / NX) + dz, t = j * NX + i;
        if (i < 0 || j < 0 || i >= NX || j >= NZ || region[t] >= 0 || clear[t] < AGENT || !linked(c, t)) continue;
        region[t] = regions; stack.push(t);
      }
    }
    if (n > size) { size = n; main = regions; }
    regions++;
  }
  for (let i = 0; i < N; i++) if (region[i] !== main) clear[i] = 0;

  function nearest(x, z, r = AGENT) {
    const c = index(x, z);
    if (open(c, r)) return c;
    const i0 = Math.round((x - X0) / CELL), j0 = Math.round((z - Z0) / CELL);
    let best = -1, bd = Infinity;
    for (let ring = 1; ring < 14 && best < 0; ring++) {
      for (let dj = -ring; dj <= ring; dj++) for (let di = -ring; di <= ring; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== ring) continue;
        const i = i0 + di, j = j0 + dj;
        if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
        const k = j * NX + i, d = di * di + dj * dj;
        if (d < bd && open(k, r)) { bd = d; best = k; }
      }
    }
    return best;
  }

  /** True when a straight walk between two points stays on open, gently sloped ground. */
  function clearLine(ax, az, bx, bz, r = AGENT) {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.5)));
    let prev = -1;
    for (let k = 0; k <= n; k++) {
      const c = index(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
      if (!open(c, r) || (prev >= 0 && !linked(prev, c))) return false;
      prev = c;
    }
    return true;
  }

  // Reused search state; `stamp` avoids clearing the arrays on every call.
  const g = new Float32Array(N), f = new Float32Array(N), from = new Int32Array(N), seen = new Uint32Array(N), done = new Uint32Array(N);
  const heap = new Int32Array(N * 4);
  let stamp = 0, len = 0;
  const push = (i) => {
    let k = len++;
    while (k > 0) { const p = (k - 1) >> 1; if (f[heap[p]] <= f[i]) break; heap[k] = heap[p]; k = p; }
    heap[k] = i;
  };
  const pop = () => {
    const top = heap[0], last = heap[--len];
    let k = 0;
    for (;;) {
      let c = k * 2 + 1;
      if (c >= len) break;
      if (c + 1 < len && f[heap[c + 1]] < f[heap[c]]) c++;
      if (f[heap[c]] >= f[last]) break;
      heap[k] = heap[c]; k = c;
    }
    heap[k] = last;
    return top;
  };

  /** Waypoints from `a` to `b` (Vector3), excluding the start; empty when unreachable. opts: { radius }. */
  function path(a, b, { radius = AGENT } = {}) {
    const s = nearest(a.x, a.z, radius), e = nearest(b.x, b.z, radius);
    if (s < 0 || e < 0) return [];
    stamp++; len = 0;
    const ei = e % NX, ej = Math.floor(e / NX);
    const guess = (i) => { const dx = Math.abs((i % NX) - ei), dz = Math.abs(Math.floor(i / NX) - ej); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    g[s] = 0; f[s] = guess(s); from[s] = -1; seen[s] = stamp; push(s);
    while (len) {
      const c = pop();
      if (c === e) break;
      if (done[c] === stamp) continue;
      done[c] = stamp;
      const ci = c % NX, cj = Math.floor(c / NX);
      for (let d = 0; d < 8; d++) {
        const di = DIRS[d][0], dj = DIRS[d][1], i = ci + di, j = cj + dj, t = j * NX + i;
        if (i < 0 || j < 0 || i >= NX || j >= NZ || done[t] === stamp || !open(t, radius) || !linked(c, t)) continue;
        if (di && dj && !(open(cj * NX + i, radius) && open(j * NX + ci, radius))) continue;
        // Hugging walls costs a little, which keeps routes looking natural.
        const cost = g[c] + (di && dj ? 1.414 : 1) * (1 + Math.max(0, 0.9 - clear[t]) * 0.7);
        if (seen[t] === stamp && cost >= g[t]) continue;
        seen[t] = stamp; g[t] = cost; f[t] = cost + guess(t); from[t] = c;
        if (len < heap.length) push(t);
      }
    }
    if (seen[e] !== stamp) return [];
    const cells = [];
    for (let c = e; c >= 0; c = from[c]) cells.push(c);
    cells.reverse();
    const out = [];
    let i = 0;
    while (i < cells.length - 1) {
      let j = Math.min(cells.length - 1, i + 28);
      while (j > i + 1 && !clearLine(cx(cells[i]), cz(cells[i]), cx(cells[j]), cz(cells[j]), radius)) j--;
      out.push(new THREE.Vector3(cx(cells[j]), height[cells[j]], cz(cells[j])));
      i = j;
    }
    // Finish on the exact goal when it is itself standable.
    if (index(b.x, b.z) === e) {
      const last = out[out.length - 1] || out[out.push(new THREE.Vector3()) - 1];
      last.set(b.x, heightAt(b.x, b.z), b.z);
    }
    return out;
  }

  return {
    cell: CELL, x0: X0, z0: Z0, nx: NX, nz: NZ, height, clear, regions,
    path, clearLine,
    isWalkable: (x, z) => open(index(x, z)),
    clearance: (x, z) => { const i = index(x, z); return i < 0 || blocks[i] ? 0 : clear[i]; },
    nearest(x, z, radius) {
      const i = nearest(x, z, radius);
      return i < 0 ? null : new THREE.Vector3(cx(i), height[i], cz(i));
    },
    /** Marks a disc as blocked (built fortifications); returns a function that frees it again. */
    block(x, z, r) {
      const cells = [];
      for (let i = 0; i < N; i++) if (Math.hypot(cx(i) - x, cz(i) - z) < r + AGENT) { cells.push(i); blocks[i]++; }
      return () => { cells.forEach((i) => { blocks[i]--; }); cells.length = 0; };
    },
  };
}
