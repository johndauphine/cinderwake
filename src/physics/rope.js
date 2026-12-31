/**
 * Hoses, cables and hanging chains: Verlet points held at fixed spacing, colliding with the static world.
 *
 * add({ points: [Vector3], radius = 0.03, pinned = [0], slack = 1, stiffness = 0, mass = 1 per point, onUpdate })
 * `pinned` entries are point indices, or { index, object, offset } to follow an Object3D (offset in its space).
 * Read `rope.points` (interpolated Vector3s) each frame, or use onUpdate(points). `stiffness` 0..1 resists bending:
 * about 0 for chain, 0.3 for hose.
 */
import { D, segDist } from './statics.js';

const SUB = 3, ITER = 5;

export function createRopes(grid, THREE, gravity) {
  const list = [], v = new THREE.Vector3();

  class Rope {
    constructor(o) {
      const n = (this.n = o.points.length);
      this.radius = o.radius ?? 0.03;
      this.stiffness = o.stiffness ?? 0;
      this.im = 1 / (o.mass ?? 1);
      this.onUpdate = o.onUpdate || null;
      this.X = new Float64Array(n * 3); this.Y = new Float64Array(n * 3); this.P = new Float64Array(n * 3);
      o.points.forEach((p, i) => { this.X[i * 3] = p.x; this.X[i * 3 + 1] = p.y; this.X[i * 3 + 2] = p.z; });
      this.Y.set(this.X); this.P.set(this.X);
      this.L = new Float64Array(n - 1);
      for (let i = 0; i < n - 1; i++) this.L[i] = o.points[i].distanceTo(o.points[i + 1]) * (o.slack ?? 1);
      this.fixed = new Uint8Array(n);
      this.pins = [];
      for (const p of o.pinned ?? [0]) this.pin(p);
      this.points = o.points.map((p) => p.clone());
      this.near = new Array(32).fill(null);
      this.calm = 0; this.asleep = false; this.drawn = false; this.alive = true;
    }

    pin(p) {
      const e = typeof p === 'number' ? { index: p } : { ...p };
      if (e.index < 0) e.index += this.n;
      const i = e.index * 3;
      e.at = new THREE.Vector3(this.X[i], this.X[i + 1], this.X[i + 2]);
      this.fixed[e.index] = 1;
      this.pins.push(e);
      this.wake?.();
      return e;
    }

    /** Lets a point go: a cut hose, a snapped chain. */
    unpin(index) {
      if (index < 0) index += this.n;
      this.fixed[index] = 0;
      this.pins = this.pins.filter((p) => p.index !== index);
      this.wake();
    }

    wake() { this.asleep = false; this.drawn = false; this.calm = 0; }

    /** Impulse in newton seconds on the points within radius of a world point. */
    applyImpulse(j, point, radius = 0.4) {
      const { X, Y } = this;
      this.wake();
      for (let i = 0; i < this.n; i++) {
        if (this.fixed[i]) continue;
        const p = i * 3, w = 1 - Math.hypot(X[p] - point.x, X[p + 1] - point.y, X[p + 2] - point.z) / radius;
        if (w <= 0) continue;
        const k = (w * this.im) / (60 * SUB);
        Y[p] -= j.x * k; Y[p + 1] -= j.y * k; Y[p + 2] -= j.z * k;
      }
    }

    step(dt) {
      const { X, Y, P, L, n, fixed, radius: r } = this, h = dt / SUB;
      for (let i = 0; i < this.pins.length; i++) {
        const p = this.pins[i], q = p.index * 3;
        if (p.object) {
          // Matrices are otherwise only as fresh as the last drawn frame, and the end would trail behind its anchor.
          p.object.updateWorldMatrix(true, false);
          if (p.offset) v.copy(p.offset); else v.set(0, 0, 0);
          v.applyMatrix4(p.object.matrixWorld);
        } else v.copy(p.at);
        const mx = v.x - X[q], my = v.y - X[q + 1], mz = v.z - X[q + 2];
        if (mx * mx + my * my + mz * mz > 1e-8) this.wake();
        p.vx = mx / SUB; p.vy = my / SUB; p.vz = mz / SUB;
      }
      if (this.asleep) return;
      P.set(X);
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let p = 0; p < n * 3; p += 3) {
        x0 = Math.min(x0, X[p]); x1 = Math.max(x1, X[p]); y0 = Math.min(y0, X[p + 1]); y1 = Math.max(y1, X[p + 1]);
        z0 = Math.min(z0, X[p + 2]); z1 = Math.max(z1, X[p + 2]);
      }
      const e = r + 0.2, near = Math.min(32, grid.query(x0 - e, y0 - e, z0 - e, x1 + e, y1 + e, z1 + e));
      for (let i = 0; i < near; i++) this.near[i] = grid.found[i];
      const keep = Math.exp(-0.9 * h), g = gravity * h * h, cap = 0.12;

      for (let s = 0; s < SUB; s++) {
        for (let i = 0; i < n; i++) {
          const p = i * 3;
          if (fixed[i]) continue;
          let mx = (X[p] - Y[p]) * keep, my = (X[p + 1] - Y[p + 1]) * keep - g, mz = (X[p + 2] - Y[p + 2]) * keep;
          const l = Math.sqrt(mx * mx + my * my + mz * mz);
          if (l > cap) { mx *= cap / l; my *= cap / l; mz *= cap / l; }
          Y[p] = X[p]; Y[p + 1] = X[p + 1]; Y[p + 2] = X[p + 2];
          X[p] += mx; X[p + 1] += my; X[p + 2] += mz;
        }
        for (let i = 0; i < this.pins.length; i++) {
          const p = this.pins[i], q = p.index * 3;
          X[q] += p.vx; X[q + 1] += p.vy; X[q + 2] += p.vz;
          Y[q] = X[q]; Y[q + 1] = X[q + 1]; Y[q + 2] = X[q + 2];
        }
        for (let it = 0; it < ITER; it++) {
          // Alternate the direction so that neither end is favoured.
          for (let c = 0; c < n - 1; c++) { const i = it & 1 ? n - 2 - c : c; this.hold(i, i + 1, L[i], 1); }
          if (this.stiffness > 0) for (let i = 0; i < n - 2; i++) this.hold(i, i + 2, L[i] + L[i + 1], this.stiffness * 0.5);
        }
        for (let i = 0; i < n; i++) {
          if (fixed[i]) continue;
          const p = i * 3;
          for (let k = 0; k < near; k++) {
            const d = segDist(this.near[k], X[p], X[p + 1], X[p + 1], X[p + 2]) - r;
            if (d >= 0) continue;
            X[p] -= D.nx * d; X[p + 1] -= D.ny * d; X[p + 2] -= D.nz * d;
            // Friction: lose most of the slide along the surface.
            const mx = X[p] - Y[p], my = X[p + 1] - Y[p + 1], mz = X[p + 2] - Y[p + 2], vn = mx * D.nx + my * D.ny + mz * D.nz;
            const tx = mx - D.nx * vn, ty = my - D.ny * vn, tz = mz - D.nz * vn, l = Math.sqrt(tx * tx + ty * ty + tz * tz);
            const f = l > 1e-9 ? Math.min(1, (-d * 0.8 + 2e-5) / l) : 0;
            X[p] -= tx * f; X[p + 1] -= ty * f; X[p + 2] -= tz * f;
          }
        }
      }
      let move = 0;
      for (let p = 0; p < n * 3; p++) move = Math.max(move, Math.abs(X[p] - P[p]));
      this.calm = move < 4e-4 ? this.calm + dt : 0;
      if (this.calm > 0.5) { this.asleep = true; Y.set(X); }
    }

    hold(a, b, len, k) {
      const X = this.X, wa = this.fixed[a] ? 0 : 1, wb = this.fixed[b] ? 0 : 1;
      if (wa + wb === 0) return;
      a *= 3; b *= 3;
      const x = X[b] - X[a], y = X[b + 1] - X[a + 1], z = X[b + 2] - X[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6;
      const s = (k * (l - len)) / (l * (wa + wb));
      X[a] += x * s * wa; X[a + 1] += y * s * wa; X[a + 2] += z * s * wa;
      X[b] -= x * s * wb; X[b + 1] -= y * s * wb; X[b + 2] -= z * s * wb;
    }

    draw(alpha) {
      if (this.drawn) return;
      this.drawn = this.asleep;
      const { X, P } = this, t = this.asleep ? 1 : alpha;
      for (let i = 0; i < this.n; i++) {
        const p = i * 3;
        this.points[i].set(P[p] + (X[p] - P[p]) * t, P[p + 1] + (X[p + 1] - P[p + 1]) * t, P[p + 2] + (X[p + 2] - P[p + 2]) * t);
      }
      this.onUpdate?.(this.points);
    }

    remove() { this.alive = false; const i = list.indexOf(this); if (i >= 0) list.splice(i, 1); }
  }

  return {
    list,
    add(o) { const r = new Rope(o); list.push(r); return r; },
    step(dt) { for (let i = 0; i < list.length; i++) list[i].step(dt); },
    draw(alpha) { for (let i = 0; i < list.length; i++) list[i].draw(alpha); },
  };
}