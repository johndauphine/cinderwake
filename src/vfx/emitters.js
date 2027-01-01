/** Fixed pool of continuous sources (flame gouts, steam, drips...). Handles are plain objects the caller moves. */
import * as THREE from 'three';

const MAX = 96;

export class EmitterPool {
  constructor(streams, lights, scale) {
    this.streams = streams; this.lights = lights; this.scale = scale;
    this.list = Array.from({ length: MAX }, () => ({
      used: false, keep: false, kind: '', on: true, level: 1, radius: 0.4, rate: 1,
      pos: new THREE.Vector3(), last: new THREE.Vector3(), dir: new THREE.Vector3(0, 1, 0), dark: false, acc: 0, n: 0, slot: null, ramp: 0, due: -1, told: false,
      release() { this.used = this.keep = false; },
    }));
  }

  acquire(kind, o) {
    if (!this.streams[kind]) { console.error(`vfx: unknown emitter "${kind}"`); return null; }
    const e = this.list.find((s) => !s.used);
    if (!e) return null;
    e.used = true; e.kind = kind; e.on = true; e.level = o.level ?? 1; e.radius = o.radius ?? 0.4; e.rate = o.rate ?? 1; e.dark = false; e.boost = 1; e.acc = 0; e.n = 0; e.ramp = 0; e.due = -1; e.told = false;
    if (o.pos) e.pos.copy(o.pos);
    e.last.copy(e.pos);
    if (o.dir) e.dir.copy(o.dir).normalize(); else e.dir.set(0, 1, 0);
    return e;
  }

  update(dt, camera) {
    for (const e of this.list) {
      if (!e.used || !e.on || e.level <= 0) { e.ramp = 0; continue; }
      const s = this.streams[e.kind];
      if (s.hold) s.hold(e, this.list);
      const far = e.pos.distanceToSquared(camera.position);
      e.ramp = Math.min(1, e.ramp + dt * 8);
      // Distant sources run thinner; past 45 m nobody can count the particles.
      const lod = far > 2025 ? 0.35 : far > 625 ? 0.65 : 1;
      e.acc += dt * s.rate * e.rate * this.scale * lod;
      for (let guard = 0; e.acc >= 1 && guard < 12; guard++) { e.acc -= 1; s.emit(e, e.n++); }
      if (e.acc > 1) e.acc = 0;
      e.last.copy(e.pos);
      if (s.light && !e.dark) {
        const [color, level, range, ahead] = s.light, f = 0.86 + 0.14 * Math.sin(e.n * 0.9) * Math.sin(e.n * 0.37 + 1);
        this.lights.sustain(e, e.pos.x + e.dir.x * ahead, e.pos.y + e.dir.y * ahead + 0.2, e.pos.z + e.dir.z * ahead, color, level * e.level * (e.boost || 1) * e.ramp * f, range);
      }
    }
  }

  /** Between waves everything stops except sources that belong to the arena itself. */
  clear() { for (const e of this.list) if (!e.keep) e.used = false; }
}
