/**
 * Motion clips for the two humanoid Kilnborn.
 *
 * Source: global rotations relative to an A-pose, facing -Z. They are turned to face +Z, corrected for the difference
 * between that A-pose and our hanging-limb bind pose, and baked per species into:
 *   rot    local quaternions for the upper body
 *   root   hip offset and height, scaled to the species' legs
 *   ankle  ankle paths in root space, plus how firmly each foot is on the ground
 * Legs are then solved by IK from the ankle paths, which is what lets one forward clip serve strafing, backing up,
 * slopes and any stride length. Everything is in place; the AI owns the movement.
 */
import * as THREE from 'three';

const MAP = {
  spine: 'Spine', chest: 'Spine2', neck: 'Neck', head: 'Head',
  upperArmL: 'L UpperArm', lowerArmL: 'L Forearm', handL: 'L Hand', upperArmR: 'R UpperArm', lowerArmR: 'R Forearm', handR: 'R Hand',
};
export const BONES = Object.keys(MAP);
const PARENT = { spine: null, chest: 'spine', neck: 'chest', head: 'neck', upperArmL: 'chest', lowerArmL: 'upperArmL', handL: 'lowerArmL', upperArmR: 'chest', lowerArmR: 'upperArmR', handR: 'lowerArmR' };
/** Our straight-down limbs against the source's A-pose: the joint each source bone points at. */
const TOWARDS = { upperArmL: ['L UpperArm', 'L Forearm'], lowerArmL: ['L Forearm', 'L Hand'], handL: ['L Forearm', 'L Hand'], upperArmR: ['R UpperArm', 'R Forearm'], lowerArmR: ['R Forearm', 'R Hand'], handR: ['R Forearm', 'R Hand'] };

export async function loadCapture(base = 'assets/motion/') {
  const [bin, rest] = await Promise.all([
    fetch(`${base}captured.bin`).then((r) => { if (!r.ok) throw new Error(`motion ${r.status}`); return r.arrayBuffer(); }),
    fetch(`${base}captured_rest.json`).then((r) => r.json()),
  ]);
  const n = new DataView(bin).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, n)));
  return { head, rest: rest.joints, data: bin.slice(4 + n) };
}

/** Bake the capture for one species. dim: { hip, thigh, shin, ankle }. */
export function bake(src, dim) {
  const { tracks, clips } = src.head, at = Object.fromEntries(tracks.map((t, i) => [t, i]));
  const joint = (n) => new THREE.Vector3(-src.rest[n][0], src.rest[n][1], -src.rest[n][2]);
  const down = new THREE.Vector3(0, -1, 0), fix = {};
  for (const [b, [a, c]] of Object.entries(TOWARDS)) fix[b] = new THREE.Quaternion().setFromUnitVectors(down, joint(c).sub(joint(a)).normalize());
  const srcLeg = joint('L Thigh').distanceTo(joint('L Calf')) + joint('L Calf').distanceTo(joint('L Foot'));
  const leg = dim.thigh + dim.shin, k = leg / srcLeg, srcAnkle = src.rest['L Foot'][1];
  const thighDir = { L: joint('L Calf').sub(joint('L Thigh')), R: joint('R Calf').sub(joint('R Thigh')) };
  const shinDir = { L: joint('L Foot').sub(joint('L Calf')), R: joint('R Foot').sub(joint('R Calf')) };

  const out = {};
  for (const [name, c] of Object.entries(clips)) {
    const N = c.frames, q16 = new Int16Array(src.data, c.offset, N * tracks.length * 4), p16 = new Int16Array(src.data, c.offset + N * tracks.length * 8, N * 3);
    const G = (f, t, q) => { const o = (f * tracks.length + at[t]) * 4; return q.set(-q16[o] / 32767, q16[o + 1] / 32767, -q16[o + 2] / 32767, q16[o + 3] / 32767).normalize(); };
    const rot = new Float32Array(N * BONES.length * 4), root = new Float32Array(N * 4), ankle = new Float32Array(N * 8);
    const q = new THREE.Quaternion(), hipQ = new THREE.Quaternion(), v = new THREE.Vector3(), w = new THREE.Vector3(), glob = {};
    for (let f = 0; f < N; f++) {
      G(f, 'Pelvis', hipQ);
      BONES.forEach((b, i) => {
        glob[b] = G(f, MAP[b], new THREE.Quaternion());
        if (fix[b]) glob[b].multiply(fix[b]);
        const parent = PARENT[b] ? glob[PARENT[b]] : hipQ;
        q.copy(parent).invert().multiply(glob[b]);
        if (f) { const o = ((f - 1) * BONES.length + i) * 4; if (q.x * rot[o] + q.y * rot[o + 1] + q.z * rot[o + 2] + q.w * rot[o + 3] < 0) q.set(-q.x, -q.y, -q.z, -q.w); }
        q.toArray(rot, (f * BONES.length + i) * 4);
      });
      const px = -p16[f * 3] / 8192, py = p16[f * 3 + 1] / 8192, pz = -p16[f * 3 + 2] / 8192;
      const e = new THREE.Euler().setFromQuaternion(hipQ, 'YXZ');
      root.set([(py - srcAnkle) * k + dim.ankle, e.x, e.y, e.z], f * 4);
      for (const [s, side] of [[0, 'L'], [1, 'R']]) {
        v.set(px, py, pz).add(w.subVectors(joint(`${side} Thigh`), joint('Pelvis')).applyQuaternion(hipQ));
        v.add(w.copy(thighDir[side]).applyQuaternion(G(f, `${side} Thigh`, q))).add(w.copy(shinDir[side]).applyQuaternion(G(f, `${side} Calf`, q)));
        const o = f * 8 + s * 4, sign = s ? -1 : 1;
        ankle[o] = (v.x * sign - 0.105) * k; ankle[o + 1] = Math.max(0, (v.y - srcAnkle) * k); ankle[o + 2] = v.z * k;
      }
    }
    // Contact: low and moving backwards with the ground. Idle clips stand on both feet throughout.
    let low = 9;
    for (let f = 0; f < N; f++) low = Math.min(low, ankle[f * 8 + 1], ankle[f * 8 + 5]);
    for (let s = 0; s < 2; s++) for (let f = 0; f < N; f++) {
      const o = f * 8 + s * 4, n = ((f + 1) % N) * 8 + s * 4;
      const back = (ankle[o + 2] - ankle[n + 2]) * c.fps;
      ankle[o + 3] = c.speed < 0.1 ? 1 : ankle[o + 1] - low < 0.035 + c.speed * 0.012 && back > c.speed * 0.35 ? 1 : 0;
      ankle[o + 1] = Math.max(0, ankle[o + 1] - low);
    }
    // Phase zero is the left foot furthest forward, so different gaits can be mixed.
    let start = 0;
    if (c.speed > 0.1) for (let f = 1; f < N; f++) if (ankle[f * 8 + 2] > ankle[start * 8 + 2]) start = f;
    out[name] = { frames: N, dur: N / c.fps, speed: c.speed * k, rot, root, ankle, start };
  }
  return out;
}

const A = new Float32Array(BONES.length * 4), S = { rot: A, root: new Float32Array(4), ankle: new Float32Array(8) };

/** Accumulates weighted clips into a shared sample; call end() before reading it. */
export const sampler = {
  begin() { A.fill(0); S.root.fill(0); S.ankle.fill(0); return this; },
  add(clip, phase, weight) {
    if (weight < 1e-3) return this;
    const x = (((phase % 1) + 1) % 1) * clip.frames + clip.start, i = Math.floor(x) % clip.frames, j = (i + 1) % clip.frames, t = x - Math.floor(x), u = weight * (1 - t), w = weight * t;
    const R = clip.rot, n = BONES.length * 4, a = i * n, b = j * n;
    for (let k = 0; k < n; k += 4) {
      const s = A[k] * R[a + k] + A[k + 1] * R[a + k + 1] + A[k + 2] * R[a + k + 2] + A[k + 3] * R[a + k + 3] < 0 ? -1 : 1;
      for (let c = 0; c < 4; c++) A[k + c] += s * (R[a + k + c] * u + R[b + k + c] * w);
    }
    for (let k = 0; k < 4; k++) S.root[k] += clip.root[i * 4 + k] * u + clip.root[j * 4 + k] * w;
    for (let k = 0; k < 8; k++) S.ankle[k] += clip.ankle[i * 8 + k] * u + clip.ankle[j * 8 + k] * w;
    return this;
  },
  end() {
    for (let k = 0; k < A.length; k += 4) { const l = 1 / (Math.hypot(A[k], A[k + 1], A[k + 2], A[k + 3]) || 1); A[k] *= l; A[k + 1] *= l; A[k + 2] *= l; A[k + 3] *= l; }
    return S;
  },
};
