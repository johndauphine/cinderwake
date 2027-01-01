/**
 * Hand-keyed motion, baked to the clip format of motion.js at load. Covers what no clip provides (vault and the
 * splitter-wedge melee) and a plain version of everything else, so the Warden still moves if the files are missing.
 *
 * Key fields, metres and degrees, in model space (feet at y = 0, facing +Z, left is +X):
 *   h  [x, y, z] pelvis        hr [pitch, yaw, roll] pelvis: + is forward, left, lean right
 *   s, c, n  spine, chest and head turns relative to the part below
 *   fl, fr   [x, y, z, pitch, yaw] ankle and foot        al, ar  [x, y, z] wrist, relative to the pelvis
 *   local: true  feet follow the pelvis rotation too (tucked rolls)
 */
import * as THREE from 'three';
import { B, Clip, N, quatAt } from './motion.js';
import { Limb } from './solve.js';

const V = THREE.Vector3, Q = THREE.Quaternion, D = Math.PI / 180;
const BASE = { h: [0, 0.97, 0], hr: [0, 0, 0], s: [0, 0, 0], c: [0, 0, 0], n: [0, 0, 0], fl: [0.16, 0.1, 0.02, 0, 8], fr: [-0.16, 0.1, -0.02, 0, -8], al: [0.36, 0.02, 0.1], ar: [-0.36, 0.02, 0.1] };
const FIELDS = Object.entries(BASE).map(([k, v]) => [k, v.length]);
const flat = (k) => FIELDS.flatMap(([f, n]) => (k[f] || BASE[f]).slice(0, n));

export function limbs(rest) {
  const back = new V(0, 0, -1), fwd = new V(0, 0, 1), o = {};
  for (const s of ['L', 'R']) {
    o[`arm${s}`] = new Limb(rest[`upperArm${s}`], rest[`lowerArm${s}`], rest[`hand${s}`], back);
    o[`leg${s}`] = new Limb(rest[`upperLeg${s}`], rest[`lowerLeg${s}`], rest[`foot${s}`], fwd);
  }
  return o;
}

export function keyedClips(rest) {
  const L = limbs(rest), e = new THREE.Euler(0, 0, 0, 'YXZ');
  const turn = (a, i) => new Q().setFromEuler(e.set(a[i] * D, a[i + 1] * D, a[i + 2] * D, 'YXZ'));
  const up = new Q(), lo = new Q(), jt = new V();

  function write(data, o, a, local) {
    const put = (bone, q) => q.toArray(data, o + quatAt(B[bone]));
    const hips = new V(a[0], a[1], a[2]), hq = turn(a, 3), sq = hq.clone().multiply(turn(a, 6)), cq = sq.clone().multiply(turn(a, 9)), nq = cq.clone().multiply(turn(a, 12));
    put('hips', hq); put('spine', sq); put('chest', cq); put('head', nq); put('clavicleL', cq); put('clavicleR', cq);
    hips.toArray(data, o);
    const spine = rest.spine.clone().sub(rest.hips).applyQuaternion(hq).add(hips), chest = rest.chest.clone().sub(rest.spine).applyQuaternion(sq).add(spine);
    [['L', 15, 25, 3], ['R', 20, 28, 6]].forEach(([s, f, h, slot]) => {
      const side = s === 'L' ? 1 : -1;
      const hip = rest[`upperLeg${s}`].clone().sub(rest.hips).applyQuaternion(hq).add(hips), ankle = new V(a[f], a[f + 1], a[f + 2]);
      const fq = new Q().setFromEuler(e.set(a[f + 3] * D, a[f + 4] * D, 0, 'YXZ')), pole = new V(Math.sin(a[f + 4] * D) + side * 0.12, 0, Math.cos(a[f + 4] * D));
      if (local) { ankle.sub(new V(0, a[1], 0)).applyQuaternion(hq).add(hips); fq.premultiply(hq); pole.applyQuaternion(hq); }
      L[`leg${s}`].solve(hip, ankle, pole, up, lo, jt);
      put(`upperLeg${s}`, up); put(`lowerLeg${s}`, lo); put(`foot${s}`, fq);
      // The toe stays on the ground while the heel lifts.
      put(`toe${s}`, local ? fq : new Q().setFromEuler(e.set(Math.min(0, a[f + 3]) * D, a[f + 4] * D, 0, 'YXZ')));
      ankle.toArray(data, o + slot);
      const sh = rest[`upperArm${s}`].clone().sub(rest.chest).applyQuaternion(cq).add(chest), wrist = new V(a[h], a[h + 1], a[h + 2]).applyQuaternion(hq).add(hips);
      L[`arm${s}`].solve(sh, wrist, new V(side * 0.6, -0.5, -0.8).applyQuaternion(cq), up, lo, jt);
      put(`upperArm${s}`, up); put(`lowerArm${s}`, lo); put(`hand${s}`, lo);
    });
  }

  /** keys: [[time 0..1, pose], ...], joined by a Catmull-Rom curve through every number. */
  function keyed(name, dur, keys, { loop = false, local = false } = {}) {
    const frames = Math.round(dur * 30) + (loop ? 0 : 1), data = new Float32Array(frames * N), K = keys.map(([t, p]) => [t, flat(p)]), n = K.length;
    const at = (i) => (loop ? K[((i % (n - 1)) + n - 1) % (n - 1)] : K[Math.max(0, Math.min(n - 1, i))]);
    for (let f = 0; f < frames; f++) {
      const t = f / (loop ? frames : frames - 1);
      let i = 0;
      while (i < n - 2 && t > K[i + 1][0]) i++;
      const w = (t - K[i][0]) / (K[i + 1][0] - K[i][0]), a = at(i - 1)[1], b = K[i][1], c = K[i + 1][1], d = at(i + 2)[1];
      write(data, f * N, b.map((v, k) => 0.5 * (2 * v + (c[k] - a[k]) * w + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * w * w + (3 * v - a[k] - 3 * c[k] + d[k]) * w ** 3)), local);
    }
    return new Clip(name, data, frames, 30, { loop });
  }

  /** Parametric gait. Phase 0 is the left heel strike, as in Clip.align. */
  function gait(name, speed, T, duty, { hip = 0.95, bob = 0.02, lean = 5, lift = 0.1, swing = 0.18, sway = 0.02, kick = 45 }) {
    const frames = Math.max(12, Math.round(T * 30)), data = new Float32Array(frames * N), S = speed * T * duty;
    const foot = (p) => {
      p = ((p % 1) + 1) % 1;
      if (p < duty) {
        const k = p / duty, off = Math.max(0, (k - 0.62) / 0.38);
        return [S * (0.5 - k), 0.1 + 0.09 * off * off, -14 * Math.max(0, 1 - k * 7) + kick * off * off];
      }
      const k = (p - duty) / (1 - duty), sm = k * k * (3 - 2 * k), up = Math.sin(Math.PI * k ** 0.8);
      return [S * (sm - 0.5), 0.1 + 0.09 * (1 - k) ** 2 + lift * up, kick * (1 - k) ** 1.5 - 14 * k ** 3];
    };
    for (let f = 0; f < frames; f++) {
      const p = f / frames, a = p * Math.PI * 2, [lz, ly, lp] = foot(p), [rz, ry, rp] = foot(p + 0.5), c = Math.cos(a), low = Math.cos(2 * (a - Math.PI * duty));
      write(data, f * N, flat({
        h: [sway * Math.sin(a + 0.5), hip - bob * low, 0], hr: [lean, -6 * c, -3 * Math.sin(a + 0.5)], s: [lean * 0.5, 5 * c, 2 * Math.sin(a)], c: [lean * 0.4, 7 * c, 1.5 * Math.sin(a)], n: [-lean * 1.4, -6 * c, 0],
        fl: [0.12, ly, lz, lp, 5], fr: [-0.12, ry, rz, rp, -5],
        al: [0.33, 0.06 + 0.05 * Math.max(0, -c), 0.08 - swing * c], ar: [-0.33, 0.06 + 0.05 * Math.max(0, c), 0.08 + swing * c],
      }), false);
    }
    return new Clip(name, data, frames, frames / T, { loop: true, speed });
  }

  const still = (name, pose, breath = 0.006) => keyed(name, 3, [[0, pose], [0.45, { ...pose, h: [pose.h[0] + 0.006, pose.h[1] - breath, pose.h[2]], c: [(pose.c || BASE.c)[0] - 1.5, (pose.c || BASE.c)[1], 0] }], [1, pose]], { loop: true });
  const stand = { h: [0, 0.965, 0], fl: [0.17, 0.1, 0.05, 0, 14], fr: [-0.17, 0.1, -0.06, 0, -18], hr: [2, -8, 0], s: [2, 3, 0], c: [2, 4, 0] };
  const squat = { h: [0, 0.52, -0.06], fl: [0.17, 0.1, 0.18, 0, 12], fr: [-0.15, 0.15, -0.2, 34, -12], hr: [16, -8, 0], s: [8, 4, 0], c: [6, 4, 0], n: [-22, 0, 0], al: [0.32, 0.12, 0.26], ar: [-0.32, 0.12, 0.26] };
  const kneel = { h: [0, 0.5, -0.04], hr: [24, -10, 5], s: [14, 0, 4], c: [12, 4, 3], n: [-6, 0, -4], fl: [0.16, 0.1, 0.24, 0, 10], fr: [-0.15, 0.13, -0.42, 62, -8], al: [0.3, -0.05, 0.42], ar: [-0.24, 0.1, 0.34] };
  // Down on the rear knee against the wall: near thigh level with the boot flat, weight on the rear shin, trunk folded so the helmet stays under the coping.
  const brace = { h: [0, 0.28, -0.23], hr: [22, 0, 0], s: [21, 0, 0], c: [20, 0, 0], n: [-48, 0, 0], fl: [0.2, 0.1, 0.26, 0, 14], fr: [-0.17, 0.16, -0.46, 72, -10], al: [0.3, 0.16, 0.26], ar: [-0.3, 0.16, 0.26] };
  const tuck = (pitch, y, z = 0) => ({ h: [0, y, z], hr: [pitch, 0, 0], s: [30, 0, 0], c: [26, 0, 0], n: [28, 0, 0], fl: [0.13, y - 0.42, 0.26, 20, 6], fr: [-0.13, y - 0.4, 0.16, 25, -6], al: [0.3, 0.12, 0.36], ar: [-0.3, 0.12, 0.36] });

  return {
    idle: still('idle', stand), crouch: still('crouch', squat, 0.004), brace: still('brace', brace, 0.004),
    stroll: gait('stroll', 0.9, 1.4, 0.62, { lift: 0.06, swing: 0.1, kick: 30 }), walk: gait('walk', 1.27, 1.2, 0.6, { lift: 0.07, swing: 0.13, kick: 34 }),
    walkfast: gait('walkfast', 1.6, 1.05, 0.58, { lift: 0.08, kick: 38 }), run: gait('run', 3.1, 0.72, 0.42, { hip: 0.91, bob: 0.035, lean: 9, lift: 0.17, swing: 0.24 }),
    sprint: gait('sprint', 6.3, 0.6, 0.27, { hip: 0.87, bob: 0.045, lean: 17, lift: 0.27, swing: 0.32, kick: 60 }),
    crouchwalk: gait('crouchwalk', 0.8, 1.2, 0.62, { hip: 0.66, bob: 0.015, lean: 18, lift: 0.08, swing: 0.06, kick: 30 }),
    roll: keyed('roll', 1.1, [[0, tuck(20, 0.82)], [0.18, tuck(95, 0.5)], [0.4, tuck(190, 0.36)], [0.62, tuck(285, 0.42)], [0.8, tuck(345, 0.55)], [1, tuck(372, 0.8)]], { local: true }),
    kneel: still('kneel', kneel),
    // The fight goes out of her: she sinks on to her heels, folds, catches herself on the left hand and goes down on her side.
    collapse: keyed('collapse', 2.1, [
      [0, kneel],
      [0.2, { h: [0, 0.4, -0.1], hr: [14, -6, 4], s: [18, 0, 3], c: [18, 0, 3], n: [16, 0, 4], fl: [0.18, 0.13, -0.36, 60, 10], fr: [-0.16, 0.13, -0.44, 62, -8], al: [0.34, -0.12, 0.3], ar: [-0.34, -0.1, 0.24] }],
      [0.45, { h: [0.02, 0.4, 0.0], hr: [44, -6, -6], s: [18, 0, -3], c: [14, 0, -3], n: [10, 0, -4], fl: [0.17, 0.12, -0.44, 72, 10], fr: [-0.17, 0.12, -0.5, 72, -8], al: [0.36, 0.28, 0.42], ar: [-0.34, 0.2, 0.34] }],
      [0.68, { h: [0.06, 0.3, 0.06], hr: [68, -4, -30], s: [10, 0, -10], c: [6, 0, -8], n: [8, 0, -8], fl: [0.24, 0.12, -0.56, 80, 14], fr: [-0.1, 0.13, -0.58, 78, -6], al: [0.42, 0.42, 0.24], ar: [-0.3, 0.32, 0.36] }],
      [0.86, { h: [0.1, 0.235, 0.1], hr: [80, -2, -46], s: [5, 0, -8], c: [4, 0, -6], n: [12, 0, -10], fl: [0.3, 0.12, -0.6, 84, 18], fr: [-0.02, 0.16, -0.62, 80, 2], al: [0.4, 0.5, 0.12], ar: [-0.24, 0.36, 0.3] }],
      [1, { h: [0.1, 0.23, 0.1], hr: [81, -2, -48], s: [5, 0, -8], c: [4, 0, -6], n: [15, 0, -10], fl: [0.3, 0.12, -0.6, 85, 18], fr: [-0.01, 0.16, -0.62, 81, 2], al: [0.4, 0.51, 0.11], ar: [-0.23, 0.36, 0.28] }],
    ]),
    // Sink and plant the left hand, drive off the trailing leg, swing both legs over on the right, take the landing.
    vault: keyed('vault', 0.86, [
      [0, { h: [0, 0.86, 0.02], hr: [22, 0, 0], s: [12, 0, 0], c: [10, 0, 0], n: [-24, 0, 0], fl: [0.12, 0.1, 0.24, 0, 4], fr: [-0.13, 0.16, -0.3, 34, -6], al: [0.32, 0.16, 0.5] }],
      [0.12, { h: [0.02, 0.7, 0.1], hr: [38, -6, -4], s: [16, 0, -4], c: [12, 4, -4], n: [-40, 6, 4], fl: [0.12, 0.1, 0.16, 6, 4], fr: [-0.14, 0.1, -0.06, 4, -8], al: [0.28, 0.2, 0.54] }],
      [0.26, { h: [0.02, 1.08, 0.12], hr: [48, -12, -14], s: [14, 0, -6], c: [10, 6, -6], n: [-44, 10, 14], fl: [0.06, 0.78, -0.42, 62, 0], fr: [-0.16, 0.5, -0.56, 68, -10], al: [0.26, -0.1, 0.42] }],
      [0.37, { h: [-0.02, 1.25, 0.06], hr: [40, -24, -32], s: [12, 4, 0], c: [8, 10, 4], n: [-34, 14, 20], fl: [-0.2, 1.18, -0.26, 34, -12], fr: [-0.42, 1.23, -0.2, 28, -18], al: [0.3, -0.24, 0.2] }],
      [0.5, { h: [-0.03, 1.27, 0.0], hr: [22, -28, -36], s: [12, 4, 4], c: [8, 10, 10], n: [-22, 16, 22], fl: [-0.28, 1.17, 0.26, 10, -16], fr: [-0.46, 1.22, 0.36, 4, -20], al: [0.34, -0.3, 0.04] }],
      [0.63, { h: [-0.03, 1.14, 0], hr: [6, -16, -20], s: [10, 2, 4], c: [10, 8, 4], n: [-12, 8, 10], fl: [-0.06, 0.84, 0.46, -10, -6], fr: [-0.24, 0.66, 0.56, -14, -10], al: [0.42, -0.06, -0.2] }],
      [0.76, { h: [0, 0.8, 0], hr: [18, -6, -4], s: [12, 0, 0], c: [10, 2, 0], n: [-26, 0, 0], fl: [0.12, 0.26, 0.08, 14, 4], fr: [-0.15, 0.1, 0.32, 0, -8], al: [0.42, 0.14, 0] }],
      [0.87, { h: [0, 0.62, 0.03], hr: [36, 0, 0], s: [16, 0, 0], c: [14, 0, 0], n: [-42, 0, 0], fl: [0.14, 0.12, -0.08, 24, 6], fr: [-0.15, 0.1, 0.3, 0, -8], al: [0.36, 0.14, 0.22] }],
      [1, { h: [0, 0.82, 0.04], hr: [18, 0, 0], s: [8, 0, 0], c: [6, 0, 0], n: [-18, 0, 0], fl: [0.13, 0.12, -0.14, 16, 6], fr: [-0.14, 0.1, 0.24, 0, -8], al: [0.34, 0.12, 0.22] }],
    ]),
    // Right-handed, like the capture it stands in for: back over the shoulder, then through.
    lob: keyed('lob', 1.3, [
      [0, { ...stand, ar: [-0.36, 0.3, 0.2] }], [0.3, { ...stand, c: [-10, -36, 0], ar: [-0.42, 0.72, -0.3] }],
      [0.48, { ...stand, c: [14, 22, 0], ar: [-0.2, 0.7, 0.5] }], [0.65, { ...stand, c: [22, 34, 0], ar: [0.02, 0.2, 0.5] }], [1, stand],
    ]),
    // Coil, step through, drive the wedge home, wrench it as the ram fires, recover.
    melee: keyed('melee', 0.92, [
      [0, { ...stand, hr: [4, -14, 0] }],
      [0.2, { h: [-0.05, 0.87, -0.13], hr: [6, -34, 4], s: [2, -10, 0], c: [-2, -16, 4], n: [4, 48, 0], fl: [0.16, 0.13, 0.14, 0, 6], fr: [-0.17, 0.1, -0.26, 0, -34] }],
      [0.38, { h: [0.05, 0.83, 0.24], hr: [18, 16, -2], s: [8, 12, 0], c: [6, 14, -3], n: [-20, -26, 0], fl: [0.15, 0.1, 0.5, 0, 6], fr: [-0.17, 0.17, -0.24, 44, -14] }],
      [0.5, { h: [0.05, 0.81, 0.26], hr: [20, 20, -3], s: [8, 12, 0], c: [7, 16, -8], n: [-22, -30, 4], fl: [0.15, 0.1, 0.48, 0, 6], fr: [-0.17, 0.18, -0.26, 48, -14] }],
      [0.64, { h: [0.03, 0.85, 0.16], hr: [10, 8, 0], s: [4, 6, 0], c: [0, 8, -4], n: [-8, -14, 0], fl: [0.15, 0.1, 0.4, 0, 6], fr: [-0.17, 0.14, -0.2, 26, -14] }],
      [1, { ...stand, hr: [4, -10, 0] }],
    ]),
  };
}
