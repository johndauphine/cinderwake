/** Six point lights that always exist, so the lit-material program never changes. Unused ones sit at zero. */
import * as THREE from 'three';

const COUNT = 6;

export class LightPool {
  constructor(group) {
    this.slots = Array.from({ length: COUNT }, (_, i) => {
      const light = new THREE.PointLight(0xffffff, 0, 10, 2);
      light.name = `vfx-light-${i}`;
      light.castShadow = false;
      light.position.set(0, -50, 0);
      group.add(light);
      return { light, peak: 0, age: 0, hold: 0, decay: 1, flicker: 0, frames: 0, haze: 1, owner: null };
    });
  }

  /** The dimmest slot gives way, unless it is brighter than the newcomer. */
  take(peak) {
    let best = null, low = Infinity;
    for (const s of this.slots) {
      const v = s.owner ? s.light.intensity * 1.5 + 1e-3 : s.light.intensity;
      if (v < low) { low = v; best = s; }
    }
    if (low > peak) return null;
    if (best.owner) { best.owner.slot = null; best.owner = null; }
    return best;
  }

  /**
   * One-shot light. `frames` > 0 holds it for exactly that many rendered frames; otherwise it holds for `hold`
   * seconds and then falls off exponentially with time constant `decay`. `haze` is its share of glow in the air.
   */
  flash(x, y, z, color, peak, range, hold, decay, frames = 0, flicker = 0, haze = 1) {
    const s = this.take(peak);
    if (!s) return;
    s.light.position.set(x, y, z);
    s.light.color.setHex(color);
    s.light.distance = range;
    s.light.intensity = s.peak = peak;
    s.age = 0; s.hold = hold; s.decay = decay; s.frames = frames; s.flicker = flicker; s.haze = haze;
  }

  /** Lights held by a running emitter. Returns false when the pool is busy with brighter things. */
  sustain(owner, x, y, z, color, level, range) {
    let s = owner.slot;
    if (!s) {
      s = this.take(level);
      if (!s) return false;
      s.owner = owner; owner.slot = s; s.light.color.setHex(color); s.light.intensity = 0;
    }
    s.light.position.set(x, y, z);
    s.light.distance = range;
    s.peak = level; s.age = 0; s.hold = 0.05; s.decay = 0.08; s.frames = 0; s.flicker = 0; s.haze = 1;
    s.light.intensity += (level - s.light.intensity) * 0.5;
    return true;
  }

  /** Runs at the start of a frame, before anything fires, so a one-frame light is drawn exactly once. */
  update(dt, now) {
    for (const s of this.slots) {
      if (s.light.intensity === 0) continue;
      if (s.frames > 0) { if (--s.frames === 0) s.light.intensity = 0; continue; }
      s.age += dt;
      if (s.owner && s.age <= 0.05) continue;
      if (s.owner) { s.owner.slot = null; s.owner = null; }
      let v = s.age < s.hold ? s.peak : s.peak * Math.exp(-(s.age - s.hold) / s.decay);
      if (s.flicker) v *= 1 - s.flicker * (0.5 + 0.5 * Math.sin(now * 61 + s.peak) * Math.sin(now * 37));
      s.light.intensity = v < 0.05 ? 0 : v;
    }
  }

  clear() {
    for (const s of this.slots) { s.light.intensity = 0; s.frames = 0; if (s.owner) { s.owner.slot = null; s.owner = null; } }
  }
}

