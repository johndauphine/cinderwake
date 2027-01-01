/**
 * Heat and venting for one weapon (DESIGN.md section 1). Pure state with no rendering, so it can be tested alone.
 *
 * Heat falls for as long as the vent is held open, and whatever is left in the gun when it shuts is banked as damage.
 * At 1 the gun locks, and stays locked until it is stone cold.
 */
import { BANK } from './specs.js';

/** Seconds from letting go to the gun firing again. */
const SHUT = 0.1;
/** Seconds the hand takes to haul the vent bar back. The gun cools from the first instant; this only paces the pose. */
const HAUL = 0.45;
/** Below this there is nothing worth opening the louvres for. */
const TRACE = 0.04;
/** A gun left alone cools this many times slower than one being vented. */
const REST = 3;
/**
 * The hottest metal gives its heat up slowest: this much slower than average at the red line, this much faster when nearly
 * cold. It is the price of staying hot, and what keeps banking from always beating cool shooting.
 */
const SKEW = 0.5;

/** Banked heat, 0..1, for a heat level. */
export const bankOf = (heat) => Math.max(0, Math.min(1, (heat - BANK.from) / (BANK.full - BANK.from)));

export function createHeat(spec) {
  const { time, jam } = spec.vent;
  const h = {
    heat: 0, locked: false, venting: false,
    /** Heat when the current vent opened. */
    from: 0,
    /** Seconds since the last shot, since the vent opened, and until a shut vent lets the gun fire. */
    idle: 9, age: 0, shut: 0,

    get banked() { return bankOf(h.heat); },
    get ready() { return !h.locked && !h.venting && h.shut <= 0; },
    /** For the hands: 0 idle, up to 0.5 as the bar is hauled back, held there while open, then on to 1 as it slams home. */
    get phase() { return h.venting ? 0.01 + 0.49 * Math.min(1, h.age / HAUL) : h.shut > 0 ? 1 - 0.5 * (h.shut / SHUT) : 0; },

    /** Takes the heat of one trigger pull. True when that locks the gun. */
    add(n) {
      h.heat = Math.min(1, h.heat + n);
      h.idle = 0;
      if (h.heat >= 1) h.locked = true;
      return h.locked;
    },
    open() {
      if (h.venting || h.heat < TRACE) return false;
      h.venting = true; h.from = h.heat; h.age = 0;
      return true;
    },
    close() {
      if (!h.venting) return false;
      h.venting = false; h.shut = SHUT;
      return true;
    },
    reset() { h.heat = h.from = h.age = h.shut = 0; h.locked = h.venting = false; h.idle = 9; },

    /** True on the step that a vent reaches zero heat. */
    update(dt) {
      h.idle += dt;
      h.shut = Math.max(0, h.shut - dt);
      if (h.venting) h.age += dt;
      if (h.heat <= 0 || (!h.venting && h.idle < spec.coolDelay)) return false;
      const pace = (h.venting ? 1 : 1 / REST) * (h.locked ? jam : 1);
      h.heat = Math.max(0, h.heat - (dt * pace) / (time * (1 + SKEW * (2 * h.heat - 1))));
      if (h.heat > 0) return false;
      h.locked = false;
      return h.venting;
    },
  };
  return h;
}
