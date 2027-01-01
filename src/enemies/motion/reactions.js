/**
 * Being hit, staggering and collapsing, for the two humanoid Kilnborn.
 *
 * The motion comes from the Universal Animation Library by Quaternius (CC0): Hit_Chest, Hit_Head and Death01. Only the
 * change since each clip's first frame is kept, so a reaction is added to walking or aiming instead of replacing it:
 *   five rotations (hips, spine, chest, neck, head) as seen from the parent, and the hips' travel per metre of leg.
 * Clips were recorded for a blow from the front; turning their axes makes them fit a blow from any side.
 */
import { clamp, ease } from './common.js';

const STRIDE = 23, OUT = { q: new Float32Array(20), move: new Float32Array(3) };
let clips = null;

export async function loadReactions() {
  const r = await fetch(new URL('./reactions.json', import.meta.url));
  if (!r.ok) throw new Error(`reactions ${r.status}`);
  clips = (await r.json()).clips;
  for (const c of Object.values(clips)) c.data = Float32Array.from(c.data);
}

/**
 * Start a reaction. name: chest | head | death; push: { x, z } in the body's own frame; rate: playback speed.
 * last: seconds until it begins to let go (Infinity keeps the final pose). Returns false when no clips are loaded.
 */
export function react(e, name, push, gain = 1, rate = 1, last = 0.2) {
  const r = e.react;
  r.clip = clips?.[name] || null; r.t = 0; r.rate = rate; r.gain = gain; r.last = last; r.yaw = Math.atan2(-push.x, -push.z);
  return !!r.clip;
}

export function tick(e, dt) {
  const r = e.react;
  if (!r.clip) return;
  r.t += dt;
  if (r.t > r.last + 0.4) r.clip = null;
}

/** This frame's rotations (four numbers per bone) and hip travel, or null. The result is shared: use it at once. */
export function reaction(e) {
  const r = e.react, c = r.clip;
  if (!c) return null;
  const x = Math.min(r.t * r.rate * c.fps, c.frames - 1.001), i = Math.floor(x), u = x - i, a = i * STRIDE, b = a + STRIDE, d = c.data;
  const w = r.gain * (1 - ease((r.t - r.last) / 0.4)), cos = Math.cos(r.yaw), sin = Math.sin(r.yaw), q = OUT.q;
  for (let k = 0; k < 20; k += 4) {
    const px = (d[a + k] * (1 - u) + d[b + k] * u) * w, pz = (d[a + k + 2] * (1 - u) + d[b + k + 2] * u) * w;
    q[k] = px * cos + pz * sin; q[k + 1] = (d[a + k + 1] * (1 - u) + d[b + k + 1] * u) * w; q[k + 2] = pz * cos - px * sin;
    q[k + 3] = 1 + (d[a + k + 3] * (1 - u) + d[b + k + 3] * u - 1) * clamp(w);
    const l = 1 / Math.hypot(q[k], q[k + 1], q[k + 2], q[k + 3]);
    q[k] *= l; q[k + 1] *= l; q[k + 2] *= l; q[k + 3] *= l;
  }
  const mx = (d[a + 20] * (1 - u) + d[b + 20] * u) * w, mz = (d[a + 22] * (1 - u) + d[b + 22] * u) * w;
  OUT.move[0] = mx * cos + mz * sin; OUT.move[1] = (d[a + 21] * (1 - u) + d[b + 21] * u) * w; OUT.move[2] = mz * cos - mx * sin;
  return OUT;
}

/** Adds the hips' share to a root bone that has just been placed. leg: metres from hip to ankle. */
export function sway(e, i, R, leg) {
  if (!R) return;
  const p = e.pose, c = Math.cos(e.yaw), s = Math.sin(e.yaw), w = p.wq, o = i * 4, m = R.move;
  p.wp[i * 3] += (m[0] * c + m[2] * s) * leg; p.wp[i * 3 + 1] += m[1] * leg; p.wp[i * 3 + 2] += (m[2] * c - m[0] * s) * leg;
  const ax = R.q[0] * c + R.q[2] * s, ay = R.q[1], az = R.q[2] * c - R.q[0] * s, aw = R.q[3], bx = w[o], by = w[o + 1], bz = w[o + 2], bw = w[o + 3];
  w[o] = aw * bx + ax * bw + ay * bz - az * by; w[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
  w[o + 2] = aw * bz + ax * by - ay * bx + az * bw; w[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
