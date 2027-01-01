/**
 * Weapon tuning. Angles in radians, distances in metres, times in seconds.
 *
 * heat: added per trigger pull (1 is overheated). A gun left alone starts to cool after `coolDelay`.
 * vent: `time` from the red line to cold with the vent held open; `jam` is how much of that pace is left once it has overheated.
 * spread: cone half-angle. bloom is added per shot, up to max, and recovers at `settle` per second.
 * falloff: full damage up to [0], down to fraction [2] at [1].
 * recoil: [pitch, yaw] per shot, walked in order and then repeated from `loop`. Learnable, with a little noise on top.
 * kick: how the gun itself jumps for each bore fired. `back` metres into the shoulder, `rise` and `roll` radians, `settle` per second.
 *       climb: how far the muzzle has crept up, in radians, by the end of a long burst. Only the picture: rounds still go to the reticle.
 */
export const SPECS = {
  tidebreaker: {
    label: 'Tidebreaker', rpm: 600, damage: 26, pellets: 1, bores: ['muzzle'], range: 140,
    heat: 0.03, coolDelay: 0.42, vent: { time: 1.6, jam: 0.7 },
    spread: { hip: 0.02, aim: 0.0045, bloom: 0.0021, max: 0.02, settle: 0.055 }, falloff: [20, 55, 0.55],
    recoil: { steps: [[0.0058, 0], [0.0072, 0.0012], [0.0074, 0.0022], [0.0066, 0.0026], [0.0056, 0.0008], [0.005, -0.0024], [0.0046, -0.0034], [0.0044, -0.0018], [0.0042, 0.0016], [0.0042, 0.003]], loop: 4, noise: 0.0012, kick: 0.3 },
    kick: { back: 0.03, rise: 0.017, roll: 0.012, settle: 24, climb: 0.062 },
    shake: [0.018, 0.07], heavy: 90, push: 26, eject: 'collar', flash: 1,
  },
  hullgate: {
    // Each pull fires both bores a heartbeat apart: 2 x 10 pellets.
    label: 'Hullgate', rpm: 72, damage: 16, pellets: 10, bores: ['muzzleL', 'muzzleR'], boreDelay: 0.055, range: 45,
    heat: 0.17, coolDelay: 0.7, vent: { time: 1.6, jam: 0.5 },
    spread: { hip: 0.062, aim: 0.044, bloom: 0.012, max: 0.02, settle: 0.05 }, falloff: [7, 18, 0.12],
    recoil: { steps: [[0.03, 0.004], [0.036, -0.005]], loop: 0, noise: 0.003, kick: 1 },
    kick: { back: 0.064, rise: 0.11, roll: 0.05, settle: 13 },
    shake: [0.085, 0.16], heavy: 70, push: 95, eject: 'casing', flash: 1,
  },
  deepline: {
    label: 'Deepline', rpm: 46, damage: 370, pellets: 1, bores: ['muzzle'], range: 220, projectile: 'harpoon', speed: 260, pierce: 4,
    heat: 0.2, coolDelay: 0.9, vent: { time: 1.7, jam: 0.5 },
    spread: { hip: 0.03, aim: 0.0008, bloom: 0, max: 0, settle: 1 }, falloff: [80, 200, 0.8],
    recoil: { steps: [[0.05, 0.006]], loop: 0, noise: 0.004, kick: 1.3 },
    kick: { back: 0.074, rise: 0.085, roll: 0.012, settle: 6.5 },
    shake: [0.12, 0.22], heavy: 1, push: 260, flash: 1,
  },
};

export const ORDER = ['tidebreaker', 'hullgate', 'deepline'];

export const FLASK = { fuse: 4, speed: 14.5, lift: 0.2, gravity: 13, radius: 0.05, bounce: 0.36, grip: 0.62, blast: 5.6, damage: 280, selfDamage: 55, start: 2, max: 4 };

/** Heat left in the gun adds damage: nothing at `from`, rising evenly to `gain` more at `full`. */
export const BANK = { from: 0.4, full: 0.95, gain: 0.25 };

/** What an open vent does to the Kilnborn in front of it: metres, seconds staggered, seconds before it can again, and m/s of shove. */
export const STEAM = { reach: 2, stun: 0.5, every: 1, force: 3.2 };

/** Damage multiplier for a named hit volume. Weak points first, because names such as "chestCore" carry both. */
export function partScale(part) {
  if (!part) return 1;
  const p = String(part).toLowerCase();
  if (/vent|core|weak|seam/.test(p)) return 2.2;
  if (/head|mask|visor|eye/.test(p)) return 1.8;
  if (/shield|veil/.test(p)) return 0.25;
  if (/arm|leg|hand|foot|shin|thigh|blade|limb/.test(p)) return 0.75;
  return 1;
}

export function falloff([near, far, floor], d) {
  if (d <= near) return 1;
  if (d >= far) return floor;
  const t = (d - near) / (far - near);
  return 1 + (floor - 1) * t * t * (3 - 2 * t);
}
