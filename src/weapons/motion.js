/** Moves the parts of a gun: louvres, hammers, drum, needle, wedge, bolt and harpoon. No game rules here. */
import * as THREE from 'three';
import { openAt } from './heat.js';

const SWING = { tidebreaker: 1.15, hullgate: 1.25, deepline: 0.95 };
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Opens the vent louvres. t is 0..1 through a vent, or pass `open` to set the opening directly. */
export function poseVent(gun, t, open = null) {
  const { parts, weapon } = gun.userData, swing = SWING[weapon];
  if (!swing) return;
  // Hatches on the Hullgate hinge at the outside and lift; the others hang from the top and swing out.
  const sign = weapon === 'hullgate' ? -1 : 1;
  for (let i = 0; i < 4; i++) {
    const l = parts[`louvreL${i}`], r = parts[`louvreR${i}`];
    if (!l) break;
    const o = open ?? openAt(clamp01(t * 1.06 - i * 0.02));
    l.rotation.z = sign * swing * o;
    r.rotation.z = -sign * swing * o;
  }
}

/** Shows a heat level on the gun itself: the glow and, on the Tidebreaker, the quadrant pointer. */
export function poseHeat(gun, heat, jitter = 0) {
  const { parts, heat: u } = gun.userData;
  u.x = heat;
  if (parts.needle) parts.needle.rotation.z = THREE.MathUtils.lerp(-1.02, 1.02, clamp01(heat)) + jitter;
}

/** Slides the splitter wedge out on its ram, 0..1. */
export function poseWedge(gun, k) {
  const w = gun.userData.parts.wedge;
  if (w) w.position.z = w.userData.rest.z + 0.15 * k;
}

export function createMotion() {
  const st = { shot: 9, drum: 0, drumTo: 0, needle: 0, strike: 9, bores: [9, 9], spool: 0, wheel: 0, open: 0 };
  return {
    fired(bore = 0) { st.shot = 0; st.drumTo += (Math.PI * 2) / 20; st.bores[bore] = 0; },
    strike() { st.strike = 0; },
    reset() { st.shot = st.strike = 9; st.bores.fill(9); },
    /** heat 0..1, ventT 0..1 or 0 when idle, trigger 0..1. */
    update(gun, dt, heat, ventT, trigger, interval) {
      const { parts, weapon } = gun.userData;
      st.shot += dt; st.strike += dt; st.bores[0] += dt; st.bores[1] += dt;
      // A clean vent ends the count early, so the louvres follow a spring rather than the clock.
      const want = openAt(ventT);
      st.open += (want - st.open) * Math.min(1, dt * (want > st.open ? 60 : 26));
      if (st.open < 0.002) st.open = 0;
      poseVent(gun, ventT, st.open);

      if (parts.trigger) parts.trigger.rotation.x = 0.32 * trigger;
      if (weapon === 'tidebreaker') {
        // Out fast on gas, back slower on the spring.
        const h = st.shot, k = h < 0.02 ? h / 0.02 : 1 - smooth(0.02, 0.085, h);
        parts.hammer.position.z = parts.hammer.userData.rest.z - 0.03 * k;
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
          parts[n].rotation.x = h < 0.018 ? 0.75 * (h / 0.018) : 0.75 - 0.95 * smooth(0.22, 0.5, h);
        });
        const turn = smooth(0.18, 0.6, st.shot) * (Math.PI * 2) / 5;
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
