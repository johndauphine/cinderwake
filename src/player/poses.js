/**
 * Hand-keyed motion, baked to the clip format of motion.js at load. Covers what no clip provides (vault, splitter-wedge
 * melee, wounded kneel) and a plain version of everything else, so the Warden still moves if the files are missing.
 *
 * Key fields, metres and degrees, in model space (feet at y = 0, facing +Z, left is +X):
 *   h  [x, y, z] pelvis        hr [pitch, yaw, roll] pelvis: + is forward, left, lean right
 *   s, c, n  spine, chest and head turns relative to the part below
 *   fl, fr   [x, y, z, pitch, yaw] ankle and foot        al, ar  [x, y, z] wrist, relative to the pelvis
 *   local: true  feet follow the pelvis rotation too (tucked rolls)
 */
import * as THREE from 'three';
import { B, Clip, N, BONES, quatAt } from './motion.js';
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
  const hunch = { h: [0, 0.78, -0.02], hr: [18, 0, 0], s: [10, 0, 0], c: [8, 0, 0], n: [-14, 0, 0], fl: [0.15, 0.1, 0.12, 0, 8], fr: [-0.16, 0.1, -0.12, 0, -12] };
  const prone = { h: [0, 0.17, -0.1], hr: [84, 6, 6], s: [2, 0, 0], c: [2, 0, 0], n: [-10, 24, 0], fl: [0.2, 0.12, -0.92, 80, 20], fr: [-0.22, 0.16, -0.74, 80, -20], al: [0.42, 0.5, -0.02], ar: [-0.4, 0.66, 0] };
  const kneel = { h: [0, 0.5, -0.04], hr: [24, -10, 5], s: [14, 0, 4], c: [12, 4, 3], n: [-6, 0, -4], fl: [0.16, 0.1, 0.24, 0, 10], fr: [-0.15, 0.13, -0.42, 62, -8], al: [0.3, -0.05, 0.42], ar: [-0.24, 0.1, 0.34] };
  const tuck = (pitch, y, z = 0) => ({ h: [0, y, z], hr: [pitch, 0, 0], s: [30, 0, 0], c: [26, 0, 0], n: [28, 0, 0], fl: [0.13, y - 0.42, 0.26, 20, 6], fr: [-0.13, y - 0.4, 0.16, 25, -6], al: [0.3, 0.12, 0.36], ar: [-0.3, 0.12, 0.36] });
  const flinch = (name, dur, c, h) => keyed(name, dur, [[0, stand], [0.22, { ...stand, h: [h[0], 0.92, h[1]], c, s: c.map((q) => q * 0.6), n: c.map((q) => -q * 0.4) }], [0.6, { ...stand, h: [h[0] * 0.3, 0.94, h[1] * 0.3] }], [1, stand]]);

  return {
    idle: still('idle', stand), look: still('look', stand), crouch: still('crouch', squat, 0.004), wounded: still('wounded', kneel, 0.012),
    stroll: gait('stroll', 0.9, 1.4, 0.62, { lift: 0.06, swing: 0.1, kick: 30 }), walk: gait('walk', 1.27, 1.2, 0.6, { lift: 0.07, swing: 0.13, kick: 34 }),
    walkfast: gait('walkfast', 1.6, 1.05, 0.58, { lift: 0.08, kick: 38 }), run: gait('run', 3.1, 0.72, 0.42, { hip: 0.91, bob: 0.035, lean: 9, lift: 0.17, swing: 0.24 }),
    sprint: gait('sprint', 6.3, 0.6, 0.27, { hip: 0.87, bob: 0.045, lean: 17, lift: 0.27, swing: 0.32, kick: 60 }),
    crouchwalk: gait('crouchwalk', 0.8, 1.2, 0.62, { hip: 0.66, bob: 0.015, lean: 18, lift: 0.08, swing: 0.06, kick: 30 }), crouchFwd: gait('crouchFwd', 0.8, 1.2, 0.62, { hip: 0.66, bob: 0.015, lean: 18, lift: 0.08, swing: 0.06, kick: 30 }),
    roll: keyed('roll', 1.1, [[0, tuck(20, 0.82)], [0.18, tuck(95, 0.5)], [0.4, tuck(190, 0.36)], [0.62, tuck(285, 0.42)], [0.8, tuck(345, 0.55)], [1, tuck(372, 0.8)]], { local: true }),
    land: keyed('land', 0.7, [[0, { ...stand, h: [0, 0.98, 0] }], [0.22, squat], [0.5, hunch], [1, stand]]),
    slide: keyed('slide', 0.5, [[0, { ...stand, hr: [12, 0, 0] }], [0.5, { ...squat, hr: [-6, 0, 0], h: [0, 0.6, -0.12] }], [1, squat]]),
    hitChest: flinch('hitChest', 0.4, [-12, 14, 0], [0, -0.07]), hitHead: flinch('hitHead', 0.4, [-9, -10, 5], [0.03, -0.05]), knock: flinch('knock', 0.8, [-22, 10, 0], [0, -0.22]),
    death: keyed('death', 1.6, [[0, stand], [0.2, { ...stand, h: [0, 0.86, -0.06], c: [-14, 10, 0] }], [0.5, kneel], [0.82, prone], [1, prone]]),
    getUp: keyed('getUp', 1.4, [[0, prone], [0.4, kneel], [0.7, hunch], [1, stand]]),
    kneel: still('kneel', kneel), climb: keyed('climb', 0.7, [[0, stand], [0.5, hunch], [1, stand]]),
    throw: keyed('throw', 1.1, [[0, stand], [0.35, { ...stand, h: [-0.04, 0.92, -0.08], hr: [-4, -28, 0], c: [-8, -24, 0], ar: [-0.42, 0.7, -0.3], al: [0.24, 0.5, 0.4] }], [0.52, { ...stand, h: [0.03, 0.92, 0.1], hr: [12, 14, 0], c: [12, 18, 0], ar: [-0.12, 0.72, 0.52], al: [0.34, 0.1, 0] }], [0.75, { ...stand, hr: [10, 16, 0], c: [12, 16, 0], ar: [0.05, 0.2, 0.42] }], [1, stand]]),
    // Left hand on the coping, both legs swung over on the right, landing on the lead foot.
    vault: keyed('vault', 0.86, [
      [0, { h: [0, 0.88, 0.02], hr: [18, 0, 0], s: [8, 0, 0], c: [6, 0, 0], n: [-18, 0, 0], fl: [0.12, 0.1, 0.22, 0, 4], fr: [-0.13, 0.2, -0.3, 40, -6], al: [0.34, 0.22, 0.44] }],
      [0.22, { h: [-0.05, 1.12, 0.02], hr: [30, -14, -16], s: [8, 0, -4], c: [4, 6, -4], n: [-26, 10, 12], fl: [0.02, 0.44, -0.3, 40, 0], fr: [-0.3, 0.82, -0.14, 30, -14], al: [0.36, 0.02, 0.22] }],
      [0.46, { h: [-0.06, 1.34, 0], hr: [14, -26, -30], s: [6, 4, 6], c: [4, 10, 8], n: [-12, 14, 16], fl: [-0.24, 1.14, 0.3, 12, -16], fr: [-0.42, 1.3, 0.46, 0, -20], al: [0.42, -0.12, -0.1] }],
      [0.66, { h: [-0.02, 1.14, 0], hr: [4, -14, -12], s: [8, 2, 2], c: [8, 6, 2], n: [-10, 6, 6], fl: [0.02, 0.6, 0.36, -8, -4], fr: [-0.16, 0.42, 0.44, -10, -8], al: [0.4, 0.14, -0.14] }],
      [0.82, { h: [0, 0.72, 0], hr: [26, -4, 0], s: [12, 0, 0], c: [10, 2, 0], n: [-28, 0, 0], fl: [0.14, 0.24, 0, 20, 6], fr: [-0.15, 0.1, 0.26, 0, -8], al: [0.36, 0.16, 0.12] }],
      [1, { h: [0, 0.86, 0.02], hr: [14, 0, 0], s: [6, 0, 0], c: [4, 0, 0], n: [-14, 0, 0], fl: [0.13, 0.1, 0.2, 0, 6], fr: [-0.14, 0.12, -0.1, 14, -8], al: [0.34, 0.12, 0.2] }],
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

export { BONES };
