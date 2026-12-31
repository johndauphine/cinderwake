/** Springs, easing and foot planting shared by every Kilnborn. State lives in arrays on the enemy. */

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** 0..1..0 window: rises over [a, b], falls over [c, d]. */
export const pulse = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));
export const wrap = (a) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

/** Damped spring number i of an enemy. ratio < 1 overshoots, which is what makes a joint read as machinery. */
export function spring(e, i, target, hz, ratio, dt) {
  const s = e.springs, w = hz * TAU, k = i * 2;
  // Two half steps keep stiff springs stable at low frame rates.
  for (let n = 0; n < 2; n++) {
    const h = dt / 2;
    s[k + 1] = (s[k + 1] + w * w * h * (target - s[k])) / (1 + 2 * ratio * w * h + w * w * h * h);
    s[k] += s[k + 1] * h;
  }
  return s[k];
}
export const kick = (e, i, v) => { e.springs[i * 2 + 1] += v; };
export const settle = (e, i, v) => { e.springs[i * 2] = v; e.springs[i * 2 + 1] = 0; };

/** Small ratcheting of slow movement, as if the joint advanced a tooth at a time. */
export const notch = (x, step, amount) => { const r = x / step, f = Math.floor(r); return mix(x, (f + ease((r - f - 0.35) / 0.3)) * step, amount); };

export const FOOT = 8; // floats per foot: planted xyz, lift-off xyz, swing clock (-1 planted), spare

export function plantAll(e, homes, ground) {
  const c = Math.cos(e.yaw), s = Math.sin(e.yaw);
  for (let i = 0; i < homes.length; i++) {
    const o = i * FOOT, [hx, hz] = homes[i], f = e.feet;
    f[o] = e.pos.x + hx * c + hz * s; f[o + 2] = e.pos.z - hx * s + hz * c; f[o + 1] = ground(f[o], f[o + 2]); f[o + 6] = -1;
  }
}

/**
 * Procedural gait. Each foot has an offset in the cycle; it lifts when its turn comes and it has fallen behind,
 * swings to where the body will be, and is fixed to the ground until next time.
 * o: { homes, offsets, swing: fraction of the cycle in the air, lift, hz, slack, scale }
 * Calls onStep(i) as each foot lands.
 */
export function gait(e, dt, o, ground, onStep) {
  const c = Math.cos(e.yaw), s = Math.sin(e.yaw), f = e.feet, sc = o.scale || 1;
  const stance = (1 - o.swing) / o.hz;
  e.phase = (e.phase + dt * o.hz) % 1;
  for (let i = 0; i < o.homes.length; i++) {
    const k = i * FOOT, hx = o.homes[i][0] * sc, hz = o.homes[i][1] * sc;
    const x = e.pos.x + hx * c + hz * s + e.vel.x * stance * 0.5, z = e.pos.z - hx * s + hz * c + e.vel.z * stance * 0.5;
    const p = (e.phase + o.offsets[i]) % 1;
    if (f[k + 6] < 0) {
      const err = Math.hypot(x - f[k], z - f[k + 2]);
      if ((p < o.swing && err > o.slack) || err > o.slack * 4 + 0.3) { f[k + 3] = f[k]; f[k + 4] = f[k + 1]; f[k + 5] = f[k + 2]; f[k + 6] = 0; }
      continue;
    }
    f[k + 6] += (dt * o.hz) / o.swing;
    const t = Math.min(1, f[k + 6]), h = ease(t), lead = e.vel.x * (1 - t) * (o.swing / o.hz), leadZ = e.vel.z * (1 - t) * (o.swing / o.hz);
    const tx = x + lead, tz = z + leadZ, ty = ground(tx, tz);
    f[k] = mix(f[k + 3], tx, h); f[k + 2] = mix(f[k + 5], tz, h);
    // Lift quickly, hang, then drop: heavy feet fall.
    f[k + 1] = mix(f[k + 4], ty, h) + o.lift * Math.sin(Math.PI * Math.min(1, t ** 0.8));
    if (t >= 1) { f[k] = tx; f[k + 1] = ty; f[k + 2] = tz; f[k + 6] = -1; onStep?.(e, i); }
  }
}
