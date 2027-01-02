/** Moves the parts of a gun: louvres, pull-bar, hammers, slide, charges, drum, needle, wedge, springs, bolt and harpoon. No game rules here. */
import * as THREE from 'three';
import { bankOf } from './heat.js';

const SWING = { tidebreaker: 1.15, hullgate: 1.25, deepline: 0.95 };
/** Seconds after the pull at which the Hullgate throws out its two spent charges. */
export const SHED = 0.335;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function swingLouvres({ parts, weapon }, open) {
  const swing = SWING[weapon];
  // Hatches on the Hullgate hinge at the outside and lift; the others hang from the top and swing out.
  const sign = weapon === 'hullgate' ? -1 : 1;
  for (let i = 0; i < 4 && parts[`louvreL${i}`]; i++) {
    parts[`louvreL${i}`].rotation.z = sign * swing * open;
    parts[`louvreR${i}`].rotation.z = -sign * swing * open;
  }
}

/** Opens the vent louvres, 0..1. */
export function poseVent(gun, open) {
  const { parts, weapon, ventGrip } = gun.userData;
  if (!SWING[weapon]) return;
  swingLouvres(gun.userData, open);
  // The pull-bar is hauled back to throw the louvres open, and takes the hand's node with it.
  parts.ventBar.position.z = parts.ventBar.userData.rest.z - 0.045 * open;
  ventGrip.position.z = ventGrip.userData.rest.z - 0.045 * open;
}

/** Shows a heat level on the gun itself: the glow and, on the Tidebreaker, the quadrant pointer. */
export function poseHeat(gun, heat, jitter = 0, soak = heat) {
  const { parts, heat: u } = gun.userData;
  u.x = heat; u.y = bankOf(heat); gun.userData.soak.value = soak;
  if (parts.needle) parts.needle.rotation.z = THREE.MathUtils.lerp(-1.02, 1.02, clamp01(heat)) + jitter;
}

/** Slides the splitter wedge out on its ram, 0..1. */
export function poseWedge(gun, k) {
  const w = gun.userData.parts.wedge;
  if (w) w.position.z = w.userData.rest.z + 0.17 * k;
}

/** Rate at which a shot throws the gun back, per second: near its peak within two frames. */
const SNAP = 90;

/**
 * The Hullgate's breech, in seconds after the pull: back from `open`, home at `shut`. These are the moments at which its
 * recorded shot has the two strokes, so a change here needs the same change in audio/recorded.js.
 */
const BREECH = { open: 0.3, shut: 0.47 };

export function createMotion() {
  const goal = { back: 0, rise: 0, roll: 0 }, quick = { back: 0, rise: 0, roll: 0 }, kick = { back: 0, rise: 0, roll: 0 };
  const st = { climb: 0, shot: 9, drum: 0, drumTo: 0, needle: 0, strike: 9, bores: [9, 9], spool: 0, wheel: 0, open: 0 };
  return {
    /** Live jump of the gun: metres back along its barrel, radians of muzzle rise and of roll (+ tips its top to the left). */
    kick,
    jump(k, bore) {
      // Lost while the snap is still arriving, so a spec's numbers are the peaks actually reached.
      const reach = (k.settle / SNAP) ** (k.settle / (SNAP - k.settle));
      goal.back += k.back / reach; goal.rise += k.rise / reach; goal.roll += (k.roll / reach) * (bore ? -1 : 1);
      // In a long burst she loses ground to the muzzle, less with every shot, until she holds it at `climb`.
      if (k.climb) st.climb += (k.climb - st.climb) * 0.15;
    },
    settle(dt, rate) {
      const a = 1 - Math.exp(-SNAP * dt), b = Math.exp(-rate * dt);
      for (const n in quick) { quick[n] += (goal[n] - quick[n]) * a; goal[n] *= b; }
      if (st.shot > 0.14) st.climb *= Math.exp(-6 * dt);
      kick.back = quick.back; kick.rise = quick.rise + st.climb; kick.roll = quick.roll;
    },
    fired(bore = 0) { if (bore === 0) st.shot = 0; st.drumTo += (Math.PI * 2) / 20; st.bores[bore] = 0; },
    strike() { st.strike = 0; },
    reset() { st.shot = st.strike = 9; st.climb = 0; st.bores.fill(9); for (const n in kick) kick[n] = quick[n] = goal[n] = 0; },
    /** heat 0..1, venting true while the louvres are held open, trigger 0..1. */
    update(gun, dt, heat, venting, trigger, interval) {
      const { parts, weapon } = gun.userData;
      st.shot += dt; st.strike += dt; st.bores[0] += dt; st.bores[1] += dt;
      // Negative w is reflected muzzle light. Positive values are reserved for the flask's moving slag.
      const flash = Math.max(0, 1 - Math.min(st.bores[0], st.bores[1]) / 0.072);
      gun.userData.heat.w = -flash * flash;
      st.open += ((venting ? 1 : 0) - st.open) * Math.min(1, dt * 50);
      if (st.open < 0.002) st.open = 0;
      // They tremble in the blast, less and less as the pressure goes.
      poseVent(gun, st.open * (1 + 0.06 * heat * Math.sin(st.shot * 83)));

      if (parts.trigger) parts.trigger.rotation.x = 0.32 * trigger;
      if (weapon === 'tidebreaker') {
        // Out fast on gas, back slower on the spring, which bunches up as the hammer comes.
        const h = st.shot, k = smooth(0, 0.017, h) * (1 - smooth(0.039, 0.092, h));
        // The retention springs flex in sequence as the gas front passes.
        // This small motion never moves the vent handle or changes cooling.
        if (h < 0.13 && !venting && st.open < 0.01) {
          for (let i = 0; i < 4; i++) {
            const age = h - 0.009 * i;
            const angle = (0.105 + 0.135 * heat) * smooth(0, 0.022, age) * (1 - smooth(0.035, 0.093, age));
            parts[`louvreL${i}`].rotation.z += angle;
            parts[`louvreR${i}`].rotation.z -= angle;
          }
        }
        // The carrier releases the pawl first. Its heel seats on the return stroke.
        if (parts.pawl) parts.pawl.rotation.x = 0.82 * smooth(0, 0.021, h) * (1 - smooth(0.041, 0.082, h))
          + 0.067 * smooth(0.082, 0.09, h) * (1 - smooth(0.09, 0.1, h));
        // The slide hits its stop before the stock loads her shoulder. The lighter
        // spring leads the butt, and the muzzle dips slightly as the bolt seats.
        const push = smooth(0.014, 0.05, h), tip = smooth(0.019, 0.055, h);
        const lift = tip * (1 - smooth(0.059, 0.11, h));
        const settle = smooth(0.088, 0.123, h) * (1 - smooth(0.123, 0.196, h));
        kick.back = push * (quick.back + 0.041 * (1 - smooth(0.053, 0.111, h))) - 0.006 * settle;
        kick.rise = tip * quick.rise + st.climb + 0.083 * lift - 0.013 * settle;
        kick.roll = tip * quick.roll + 0.028 * lift - 0.005 * settle;
        parts.hammer.position.z = parts.hammer.userData.rest.z - 0.046 * k;
        // The carrier drives the front spring seat 46 mm along the rod.
        // The rear seat stays anchored. The disc stack rings as it reseats.
        const recoil = smooth(0.004, 0.03, h) * (1 - smooth(0.043, 0.091, h));
        const rebound = smooth(0.084, 0.093, h) * (1 - smooth(0.093, 0.104, h));
        parts.recoilSpring.scale.z = 1 - 0.285 * recoil + 0.018 * rebound;
        // The butt plate stays nearer to the shoulder than the gun does, and its coils take up the difference.
        const give = Math.min(0.018, Math.max(0, kick.back) * 0.38);
        parts.buttPlate.position.z = parts.buttPlate.userData.rest.z + give;
        parts.buttSpring.scale.z = 1 - give / 0.027;
        st.drum += (st.drumTo - st.drum) * Math.min(1, dt * 40);
        parts.drum.rotation.x = st.drum;
        const jitter = heat > 0.75 ? Math.sin(st.shot * 90 + heat * 40) * 0.03 * (heat - 0.75) * 4 : 0;
        st.needle += (heat - st.needle) * Math.min(1, dt * 14);
        parts.needle.rotation.z = THREE.MathUtils.lerp(-1.02, 1.02, clamp01(st.needle)) + jitter;
        const s = st.strike;
        poseWedge(gun, s < 0.07 ? (s / 0.07) ** 2 : 1 - smooth(0.2, 0.62, s));
      } else if (weapon === 'hullgate') {
        ['hammerL', 'hammerR'].forEach((n, i) => {
          const h = st.bores[i];
          // The slide cocks them both on its way back.
          parts[n].rotation.x = h < 0.018 ? 0.75 * (h / 0.018) : 0.75 - 0.95 * smooth(BREECH.open, BREECH.open + 0.05, st.shot);
        });
        // It starts back with each bore and is caught again; then it runs the whole way, stands open and slams home.
        const b = Math.min(st.bores[0], st.bores[1]), { open, shut } = BREECH, t = st.shot;
        const wide = smooth(open - 0.02, open + 0.045, t) * (1 - smooth(shut - 0.045, shut, t));
        parts.slide.position.z = parts.slide.userData.rest.z - 0.014 * (b < 0.024 ? b / 0.024 : 1 - smooth(0.04, 0.14, b)) - 0.058 * wide;
        // The spent pair lifts and is thrown out (index.js drops the real casings then); a fresh pair rises in its place.
        const gone = t > SHED && t < SHED + 0.05;
        parts.charges.scale.setScalar(gone ? 0.0001 : 1);
        parts.charges.position.y = parts.charges.userData.rest.y + (t <= SHED ? 0.012 * smooth(open, SHED, t) : -0.012 * (1 - smooth(SHED + 0.05, shut - 0.03, t)));
        // The hatches jump with the gas that follows the charges out.
        swingLouvres(gun.userData, Math.max(st.open, 0.34 * smooth(open, open + 0.04, t) * (1 - smooth(shut - 0.03, shut + 0.07, t))));
        if (t >= open && t - dt < open) { goal.back += 0.012; goal.rise += 0.02; }
        if (t >= shut && t - dt < shut) { goal.back -= 0.016; goal.rise -= 0.026; }
        const turn = smooth(open, shut, t) * (Math.PI * 2) / 5;
        parts.wheel.rotation.x = -turn - st.open * 1.8;
      } else if (weapon === 'deepline') {
        const u = clamp01(st.shot / interval), b = parts.bolt, hp = parts.harpoon;
        b.position.z = b.userData.rest.z - 0.055 * (smooth(0.12, 0.28, u) - smooth(0.72, 0.86, u));
        b.rotation.z = -0.9 * (smooth(0.05, 0.12, u) - smooth(0.88, 0.96, u));
        // The next harpoon rides up from the tray once the bolt is back.
        const load = smooth(0.34, 0.7, u);
        hp.scale.setScalar(u < 0.3 ? 0.0001 : 1);
        hp.position.z = hp.userData.rest.z - 0.16 * (1 - load);
        hp.position.y = hp.userData.rest.y;
        st.spool += dt * 34 * Math.max(0, 1 - u * 2.2);
        parts.spool.rotation.x = -st.spool;
      }
    },
  };
}
