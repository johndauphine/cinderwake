/**
 * Heat and Vent for one weapon (DESIGN.md section 1). Pure state with no rendering, so it can be tested alone.
 *
 * Vent rhythm: the flare gives one or two dim pulses, then one bright pulse. Pressing during the bright pulse is a
 * Clean Vent. Which slot is bright changes each time, so the player has to watch the gun rather than count.
 */
import { MISS } from './specs.js';

/** A press this long after the flare fades still counts, which covers display and input lag. */
const GRACE = 0.05;

export function createHeat(spec, rng) {
  const h = {
    heat: 0, locked: false, venting: false, missed: false,
    /** 0..1 through the vent; 0 when idle. */
    t: 0,
    a: 0, b: 0, centre: 0.5, dims: 0, idle: 9,

    add(n) {
      h.heat = Math.min(1, h.heat + n);
      h.idle = 0;
      if (h.heat >= 1) h.locked = true;
      return h.locked;
    },
    /** Starts a vent. False when already venting or when there is nothing to dump. */
    start() {
      if (h.venting || h.heat < 0.04) return false;
      const slot = rng.int(0, spec.vent.slots.length - 1);
      h.centre = spec.vent.slots[slot];
      h.dims = slot + 1;
      h.a = h.centre - spec.vent.half;
      h.b = h.centre + spec.vent.half;
      h.venting = true; h.missed = false; h.t = 0; h.from = h.heat;
      return true;
    },
    /** The second press: 'clean', 'miss', or null once the chance is spent. */
    press() {
      if (!h.venting || h.missed) return null;
      // Ignore a double tap on the way in, so an eager thumb is not punished.
      if (h.t < 0.1) return null;
      if (h.t >= h.a && h.t <= h.b + GRACE) { h.finish(); return 'clean'; }
      h.missed = true;
      return 'miss';
    },
    finish() { h.venting = false; h.locked = false; h.missed = false; h.heat = 0; h.t = 0; },
    cancel() { h.venting = false; h.missed = false; h.t = 0; },
    reset() { h.finish(); h.idle = 9; },

    /** Returns 'done' on the step a vent ends on its own, 'cool' when a lockout clears by waiting. */
    update(dt) {
      h.idle += dt;
      if (h.venting) {
        h.t += dt / (spec.vent.time * (h.missed ? MISS.slow : 1));
        h.heat = h.from * Math.max(0, 1 - h.t) ** 1.3;
        if (h.t >= 1) { h.finish(); return 'done'; }
        return null;
      }
      if (h.idle > spec.coolDelay && h.heat > 0) h.heat = Math.max(0, h.heat - spec.cool * (h.locked ? 0.5 : 1) * dt);
      if (h.locked && h.heat < 0.3) { h.locked = false; return 'cool'; }
      return null;
    },

    /** Flare brightness, 0..1. Dim pulses stay under 0.35 and the bright one reaches 1. */
    pulse() { return h.venting && !h.missed ? pulseAt(h.t, h.centre, h.dims, spec.vent.half) : 0; },
  };
  return h;
}

export function pulseAt(t, centre, dims, half) {
  const bump = (c, w) => Math.exp(-(((t - c) / w) ** 2));
  let p = bump(centre, half * 0.95);
  for (let i = 1; i <= dims; i++) p = Math.max(p, 0.3 * bump(centre - i * 0.14, 0.032));
  return p;
}

/** Louvre opening over a vent: a quick throw with a little overshoot, then a spring shut at the end. */
export function openAt(t) {
  if (t <= 0 || t >= 1) return 0;
  if (t < 0.1) { const u = t / 0.1; return 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2; }
  if (t > 0.9) { const u = (t - 0.9) / 0.1; return 1 - u * u; }
  return 1;
}
