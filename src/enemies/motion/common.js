/** Springs, easing and foot planting shared by every Kilnborn. State lives in arrays on the enemy. */

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** 0..1..0 window: rises over [a, b], falls over [c, d]. */
export const pulse = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));
export const wrap = (a) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

const fall = { sag: 0, tip: 0, x: 0, z: 0, wobble: 0 };
/**
 * A body giving way: how far the legs have folded, then how far it has tipped towards (x, z) in its own frame. A
 * ragdoll normally takes over part of the way through; without physics the figure lies down by itself. Stays at zero
 * while a recorded collapse is playing.
 */
export function buckle(e) {
  const on = e.act.name === 'buckle' && !e.react.clip, k = e.act.k;
  fall.sag = on ? ease(k / 0.42) * 0.62 + ease((k - 0.35) / 0.5) * 0.38 : 0;
  fall.tip = on ? ease((k - 0.2) / 0.68) : 0;
  fall.wobble = on ? Math.sin(k * 11) * (1 - k) * Math.min(1, k * 5) : 0;
  fall.x = e.push.x; fall.z = e.push.z;
  return fall;
}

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
/** Shares of the Shard's leap: coiled until `go`, then in the air for `air`. */
export const LEAP = { go: 0.4, air: 0.26 };

const shock = { x: 0, z: 0, pitch: 0, roll: 0 };
/** What the last hit adds to the pose for 0.15 s: a unit shove away from the shot, in the world (x, z) and as a tilt. */
export function jolted(e) {
  const h = e.knock, k = h.t < 0.025 ? h.t / 0.025 : Math.max(0, 1 - (h.t - 0.025) / 0.125), w = ease(k) * h.k, c = Math.cos(e.yaw), s = Math.sin(e.yaw);
  shock.x = (h.x * c + h.z * s) * w; shock.z = (h.z * c - h.x * s) * w; shock.pitch = h.z * w; shock.roll = -h.x * w;
  return shock;
}
export const kick = (e, i, v) => { e.springs[i * 2 + 1] += v; };
export const settle = (e, i, v) => { e.springs[i * 2] = v; e.springs[i * 2 + 1] = 0; };

/** Small ratcheting of slow movement, as if the joint advanced a tooth at a time. */
export const notch = (x, step, amount) => { const r = x / step, f = Math.floor(r); return mix(x, (f + ease((r - f - 0.35) / 0.3)) * step, amount); };

export const FOOT = 8; // floats per foot: planted xyz, lift-off xyz, swing clock (-1 planted), time of last landing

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
 * o: { homes, offsets, swing: fraction of the cycle in the air, lift, hz, slack, scale, late: metres behind at which a foot steps out of turn }
 * Calls onStep(e, i) as each foot lands. choose(i, x, z, time) may name a better spot { x, y, z, over } as a foot lifts and again halfway;
 * setting e.holds[i].again makes a planted foot step at once. within(i, hold) may draw the spot in while the foot comes down on it.
 */
export function gait(e, dt, o, ground, onStep) {
  const c = Math.cos(e.yaw), s = Math.sin(e.yaw), f = e.feet, sc = o.scale || 1;
  const stance = (1 - o.swing) / o.hz;
  // A step requested by a blocked foot must also wait for enough support.
  let up = 0;
  if (o.maxUp) for (let i = 6; i < f.length; i += FOOT) if (f[i] >= 0) up++;
  e.phase = (e.phase + dt * o.hz) % 1;
  const aim = (i, x, z, left) => {
    const T = left * (o.swing / o.hz), h = e.holds[i], wx = x + e.vel.x * T, wz = z + e.vel.z * T;
    o.choose(i, wx, wz, T, h);
    h.atX = h.x; h.atZ = h.z; h.x -= wx; h.z -= wz;
  };
  for (let i = 0; i < o.homes.length; i++) {
    const k = i * FOOT, hx = o.homes[i][0] * sc, hz = o.homes[i][1] * sc;
    let x = e.pos.x + hx * c + hz * s + e.vel.x * stance * 0.5, z = e.pos.z - hx * s + hz * c + e.vel.z * stance * 0.5;
    const hold = e.holds?.[i], rawX = x, rawZ = z;
    if (hold) { const k = 1 - Math.exp(-14 * dt); hold.dx += (hold.x - hold.dx) * k; hold.dz += (hold.z - hold.dz) * k; x += hold.dx; z += hold.dz; }
    const p = (e.phase + o.offsets[i]) % 1;
    if (f[k + 6] < 0) {
      const err = Math.hypot(x - f[k], z - f[k + 2]);
      if (o.maxUp && up >= o.maxUp) continue;
      if ((p < o.swing && err > o.slack) || err > (o.late ?? o.slack * 4 + 0.3) || hold?.again) {
        up++;
        if (hold) hold.again = false;
        f[k + 3] = f[k]; f[k + 4] = f[k + 1]; f[k + 5] = f[k + 2]; f[k + 6] = 0;
        if (hold) aim(i, rawX, rawZ, 1);
      }
      continue;
    }
    const before = f[k + 6];
    f[k + 6] += (dt * o.hz) / o.swing;
    if (hold && before < 0.4 && f[k + 6] >= 0.4) aim(i, rawX, rawZ, 0.6);
    if (hold && o.within && f[k + 6] >= 0.4) o.within(i, hold);
    const t = Math.min(1, f[k + 6]), h = ease(t), lead = e.vel.x * (1 - t) * (o.swing / o.hz), leadZ = e.vel.z * (1 - t) * (o.swing / o.hz);
    // A chosen spot is steered for relative to the body at first, then as a fixed place, so the foot lands just there.
    const fix = hold ? ease((t - 0.4) / 0.5) : 0, tx = hold ? mix(x + lead, hold.atX, fix) : x + lead, tz = hold ? mix(z + leadZ, hold.atZ, fix) : z + leadZ, ty = hold ? hold.y : ground(tx, tz);
    f[k] = mix(f[k + 3], tx, h); f[k + 2] = mix(f[k + 5], tz, h);
    // Lift quickly, hang, then drop: heavy feet fall.
    f[k + 1] = mix(f[k + 4], ty, h) + (o.lift + (hold ? hold.over : 0)) * Math.sin(Math.PI * Math.min(1, t ** 0.8));
    if (t >= 1) { f[k] = tx; f[k + 1] = ty; f[k + 2] = tz; f[k + 6] = -1; onStep?.(e, i); }
  }
}
