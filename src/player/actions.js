/**
 * Captured one-shot moves, packed in assets/motion/actions.bin: vault, melee, and going down into cover and up out of it.
 * The pieces were cut and retargeted to this skeleton beforehand. Here they are fitted to the game, whose durations,
 * distances and hit timing do not change. The animator puts the hand on the coping and keeps the boots off the wall.
 *
 * File: uint32 header length, JSON { fps, bones, clips: { name: { offset, frames } } }, then for each frame one int16
 * quaternion per bone and the pelvis in 1/8192 m.
 */
import * as THREE from 'three';
import { B, BONES, Clip, HIPS, N, quatAt, storeAnkles } from './motion.js';

const Q = THREE.Quaternion, D = Math.PI / 180;
const clamp01 = (x) => Math.min(1, Math.max(0, x)), smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function readActions(buffer, rest) {
  const len = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, len)));
  const wide = BONES.length * 4 + 3, clips = {}, q = new Q();
  if (head.bones.join() !== BONES.join()) throw new Error('unexpected bones');
  for (const [name, c] of Object.entries(head.clips)) {
    const raw = new Int16Array(buffer, 4 + len + c.offset, c.frames * wide), data = new Float32Array(c.frames * N);
    for (let f = 0; f < c.frames; f++) {
      const o = f * N, r = f * wide;
      BONES.forEach((_, i) => q.set(raw[r + i * 4], raw[r + i * 4 + 1], raw[r + i * 4 + 2], raw[r + i * 4 + 3]).normalize().toArray(data, o + quatAt(i)));
      for (let k = 0; k < 3; k++) data[o + k] = raw[r + wide - 3 + k] / 8192;
      storeAnkles(data, o, rest);
    }
    clips[name] = new Clip(name, data, c.frames, head.fps);
  }
  vaulting(clips.vault, rest);
  rising(clips.melee, rest);
  return clips;
}

const e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new Q(), q2 = new Q();
/** Turns some bones of one frame about the model's axes, in degrees. */
function turn(d, o, bones, pitch, yaw, roll) {
  q2.setFromEuler(e.set(pitch * D, yaw * D, roll * D));
  for (const b of bones) { const k = o + quatAt(B[b]); q.set(d[k], d[k + 1], d[k + 2], d[k + 3]).premultiply(q2).toArray(d, k); }
}
const UPPER = BONES.filter((b) => !/hips|Leg|foot|toe/.test(b)), BODY = BONES.filter((b) => b !== 'head');

/** The capture is a running leap. She leans on to the left hand as she goes over, and keeps looking where she will land. */
function vaulting(clip, rest) {
  const d = clip.data, last = (clip.frames - 1) * N, run = d[last + HIPS + 2], low = d[HIPS + 1];
  for (let f = 0; f < clip.frames; f++) {
    const o = f * N, t = f / (clip.frames - 1), go = 0.5 * t + 0.5 * t * t * (3 - 2 * t), on = smooth(0.03, 0.24, t) * (1 - smooth(0.5, 0.74, t));
    // The mover carries her across; the clip keeps only what the body does about that path.
    d[o + HIPS] = d[o + HIPS] * 0.5 - 0.06 * on;
    d[o + HIPS + 1] = low + (d[o + HIPS + 1] - low) * 0.86;
    d[o + HIPS + 2] = (d[o + HIPS + 2] / run - go) * 1.9 - 0.13 * (1 - smooth(0.08, 0.3, t));
    turn(d, o, BODY, 12 * on, -10 * on, -24 * on);
    turn(d, o, ['head'], 6 * on, 0, -8 * on);
    storeAnkles(d, o, rest);
  }
}

/** The capture keeps a boxer's crouch throughout. She strikes from it and then stands up out of it. */
function rising(clip, rest) {
  const d = clip.data;
  for (let f = 0; f < clip.frames; f++) { const t = f / (clip.frames - 1); turn(d, f * N, UPPER, -6 - 20 * smooth(0.5, 0.78, t), 0, 0); storeAnkles(d, f * N, rest); }
}

/** A move into or out of cover: where in the clip she is at t, how far down that is (1 crouched), and the bow of her trunk. */
export function dropOf(clip) {
  const h = (f) => clip.data[f * N + HIPS + 1], a = h(0), z = h(clip.frames - 1), tall = Math.max(a, z), short = Math.min(a, z), v = new THREE.Vector3();
  return {
    /** Writes the captured frame to `out`. The slow first quarter of the clip is left out. */
    sample(t, out) {
      clip.sample(0.25 + 0.75 * t ** 0.7, out);
      const k = quatAt(B.chest);
      v.set(0, 1, 0).applyQuaternion(q.set(out[k], out[k + 1], out[k + 2], out[k + 3]));
      return { low: clamp01((tall - out[HIPS + 1]) / (tall - short)), bow: Math.atan2(v.z, v.y) };
    },
  };
}
