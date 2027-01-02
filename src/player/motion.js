/**
 * Motion library. Everything becomes one clip format on the Warden skeleton, whatever it came from:
 *   captured  assets/motion/captured.bin   looped locomotion (motion capture)
 *   shots     assets/motion/ual1, ual2     roll, kneel, throw, hit reactions and stagger
 *   moves     assets/motion/actions.bin    vault, melee, into and out of cover (motion capture, see actions.js)
 *   keyed     poses.js                     held cover poses, and a complete fallback for all of the above
 *
 * A frame is N floats: pelvis xyz, left ankle xyz, right ankle xyz, then one model-space quaternion per bone in BONES,
 * measured from the bind pose. Model-space rotations blend well and make retargeting a single multiply.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { readActions as readMoves } from './actions.js';

const V = THREE.Vector3, Q = THREE.Quaternion;

export const BONES = [
  'hips', 'spine', 'chest', 'head',
  'clavicleL', 'upperArmL', 'lowerArmL', 'handL', 'clavicleR', 'upperArmR', 'lowerArmR', 'handR',
  'upperLegL', 'lowerLegL', 'footL', 'toeL', 'upperLegR', 'lowerLegR', 'footR', 'toeR',
];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
export const PARENT = [-1, 0, 1, 2, 2, 4, 5, 6, 2, 8, 9, 10, 0, 12, 13, 14, 0, 16, 17, 18];
export const N = 9 + BONES.length * 4;
export const HIPS = 0, ANKLE_L = 3, ANKLE_R = 6;
export const quatAt = (bone) => 9 + bone * 4;

/** Direction each limb bone points along, as [bone, child]. */
const AIMED = {
  upperArmL: 'lowerArmL', lowerArmL: 'handL', upperArmR: 'lowerArmR', lowerArmR: 'handR',
  upperLegL: 'lowerLegL', lowerLegL: 'footL', upperLegR: 'lowerLegR', lowerLegR: 'footR',
};

export const createFrame = () => { const f = new Float32Array(N); for (let i = 0; i < BONES.length; i++) f[quatAt(i) + 3] = 1; return f; };

/** out = mix(a, b, w); quaternions take the short way round. */
export function blendFrames(out, a, b, w, from = 0, to = N) {
  const u = 1 - w;
  for (let i = from; i < Math.min(9, to); i++) out[i] = a[i] * u + b[i] * w;
  for (let i = Math.max(9, from); i < to; i += 4) {
    const s = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3] < 0 ? -w : w;
    const x = a[i] * u + b[i] * s, y = a[i + 1] * u + b[i + 1] * s, z = a[i + 2] * u + b[i + 2] * s, q = a[i + 3] * u + b[i + 3] * s;
    const l = 1 / Math.hypot(x, y, z, q);
    out[i] = x * l; out[i + 1] = y * l; out[i + 2] = z * l; out[i + 3] = q * l;
  }
  return out;
}

export class Clip {
  constructor(name, data, frames, fps, { loop = false, speed = 0 } = {}) {
    Object.assign(this, { name, data, frames, fps, loop, speed });
    this.duration = (loop ? frames : frames - 1) / fps;
    this.shift = 0;      // loop position of the left heel strike
    this.half = 0.5;     // distance from there to the right heel strike
  }

  /** Sample at t in 0..1 of the clip. */
  sample(t, out) {
    const f = this.loop ? (((t % 1) + 1) % 1) * this.frames : Math.min(1, Math.max(0, t)) * (this.frames - 1);
    const i = Math.min(this.frames - 1, Math.floor(f)), j = this.loop ? (i + 1) % this.frames : Math.min(this.frames - 1, i + 1);
    const a = i * N, b = j * N, w = f - i, u = 1 - w, d = this.data;
    for (let k = 0; k < 9; k++) out[k] = d[a + k] * u + d[b + k] * w;
    for (let k = 9; k < N; k += 4) {
      const s = d[a + k] * d[b + k] + d[a + k + 1] * d[b + k + 1] + d[a + k + 2] * d[b + k + 2] + d[a + k + 3] * d[b + k + 3] < 0 ? -w : w;
      const x = d[a + k] * u + d[b + k] * s, y = d[a + k + 1] * u + d[b + k + 1] * s, z = d[a + k + 2] * u + d[b + k + 2] * s, q = d[a + k + 3] * u + d[b + k + 3] * s;
      const l = 1 / Math.hypot(x, y, z, q);
      out[k] = x * l; out[k + 1] = y * l; out[k + 2] = z * l; out[k + 3] = q * l;
    }
    return out;
  }

  /** Sample by gait phase: 0 is the left heel strike and 0.5 the right one in every gait, so gaits can be mixed. */
  sampleGait(phase, out) {
    const p = ((phase % 1) + 1) % 1;
    return this.sample(this.shift + (p < 0.5 ? p * 2 * this.half : this.half + (p - 0.5) * 2 * (1 - this.half)), out);
  }

  /** Find the heel strikes: each foot is furthest ahead of the pelvis there. */
  align() {
    const peak = (o) => {
      let best = -1e9, at = 0;
      for (let f = 0; f < this.frames; f++) { const z = this.data[f * N + o + 2] - this.data[f * N + 2]; if (z > best) { best = z; at = f; } }
      return at / this.frames;
    };
    this.shift = peak(ANKLE_L);
    this.half = (((peak(ANKLE_R) - this.shift) % 1) + 1) % 1;
    if (this.half < 0.3 || this.half > 0.7) this.half = 0.5;
    return this;
  }
}

/** The same clip seen in a mirror: left and right trade places. */
export function mirrorClip(clip) {
  const s = clip.data, d = new Float32Array(s.length), other = BONES.map((n) => B[n.replace(/[LR]$/, (c) => (c === 'L' ? 'R' : 'L'))] ?? B[n]);
  for (let o = 0; o < s.length; o += N) {
    for (const [a, b] of [[HIPS, HIPS], [ANKLE_L, ANKLE_R], [ANKLE_R, ANKLE_L]]) { d[o + a] = -s[o + b]; d[o + a + 1] = s[o + b + 1]; d[o + a + 2] = s[o + b + 2]; }
    BONES.forEach((_, i) => { const a = o + quatAt(i), b = o + quatAt(other[i]); d[a] = s[b]; d[a + 1] = -s[b + 1]; d[a + 2] = -s[b + 2]; d[a + 3] = s[b + 3]; });
  }
  return new Clip(clip.name, d, clip.frames, clip.fps, { loop: clip.loop, speed: clip.speed });
}

/** Forward kinematics of the legs, to store where the ankles are. */
const p0 = new V(), p1 = new V(), q0 = new Q();
export function storeAnkles(data, o, rest) {
  const at = (bone) => { const k = o + quatAt(B[bone]); return q0.set(data[k], data[k + 1], data[k + 2], data[k + 3]); };
  for (const [s, slot] of [['L', ANKLE_L], ['R', ANKLE_R]]) {
    p0.set(data[o], data[o + 1], data[o + 2]);
    p0.add(p1.copy(rest[`upperLeg${s}`]).sub(rest.hips).applyQuaternion(at('hips')));
    p0.add(p1.copy(rest[`lowerLeg${s}`]).sub(rest[`upperLeg${s}`]).applyQuaternion(at(`upperLeg${s}`)));
    p0.add(p1.copy(rest[`foot${s}`]).sub(rest[`lowerLeg${s}`]).applyQuaternion(at(`lowerLeg${s}`)));
    data[o + slot] = p0.x; data[o + slot + 1] = p0.y; data[o + slot + 2] = p0.z;
  }
}

const restDir = (rest, bone, child) => rest[child].clone().sub(rest[bone]).normalize();

// ---------------------------------------------------------------- captured locomotion

const TRACK = {
  hips: 'Pelvis', spine: 'Spine1', chest: 'Spine2', head: 'Head',
  clavicleL: 'L Clavicle', upperArmL: 'L UpperArm', lowerArmL: 'L Forearm', handL: 'L Hand',
  clavicleR: 'R Clavicle', upperArmR: 'R UpperArm', lowerArmR: 'R Forearm', handR: 'R Hand',
  upperLegL: 'L Thigh', lowerLegL: 'L Calf', footL: 'L Foot', toeL: 'L Toe0',
  upperLegR: 'R Thigh', lowerLegR: 'R Calf', footR: 'R Foot', toeR: 'R Toe0',
};

/** The source faces -Z and stands in another A-pose. `fix` turns our bind direction on to the source's, per bone. */
function readCaptured(buffer, restJson, rest) {
  const len = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, len)));
  const base = 4 + len, J = {};
  for (const k in restJson.joints) { const p = restJson.joints[k]; J[k] = new V(-p[0], p[1], -p[2]); }
  const track = Object.fromEntries(head.tracks.map((n, i) => [n, i]));
  const fix = BONES.map((name) => {
    const child = AIMED[name];
    if (child) return new Q().setFromUnitVectors(restDir(rest, name, child), J[TRACK[child]].clone().sub(J[TRACK[name]]).normalize());
    if (/^hand/.test(name)) {
      // Rest hand axes: fingers, thumb side, palm. Ours point down the arm, forward, and inward.
      const s = name.slice(-1), h = restJson.hands[s], m = new THREE.Matrix4();
      const src = new Q().setFromRotationMatrix(m.makeBasis(new V(h[0], h[1], h[2]), new V(h[3], h[4], h[5]), new V().crossVectors(new V(h[0], h[1], h[2]), new V(h[3], h[4], h[5]))));
      const f = restDir(rest, `lowerArm${s}`, `hand${s}`), t = new V(0, 0, 1);
      const own = new Q().setFromRotationMatrix(m.makeBasis(f, t, new V().crossVectors(f, t)));
      return src.multiply(own.invert());
    }
    if (/^(foot|toe)/.test(name)) {
      // Only the toe-out differs; both soles are flat at rest.
      const s = name.slice(-1), d = J[`${s} Toe0`].clone().sub(J[`${s} Foot`]);
      return new Q().setFromAxisAngle(new V(0, 1, 0), Math.atan2(d.x, d.z));
    }
    return new Q();
  });
  const scale = rest.upperLegL.y / J['L Thigh'].y, lift = rest.hips.y - rest.upperLegL.y;
  const clips = {}, g = new Q();
  for (const [name, c] of Object.entries(head.clips)) {
    const rot = new Int16Array(buffer.slice(base + c.offset, base + c.offset + c.frames * 176));
    const pel = new Int16Array(buffer.slice(base + c.offset + c.frames * 176, base + c.offset + c.frames * 182));
    const data = new Float32Array(c.frames * N);
    for (let f = 0; f < c.frames; f++) {
      const o = f * N;
      BONES.forEach((bone, i) => {
        const k = (f * 22 + track[TRACK[bone]]) * 4;
        g.set(-rot[k], rot[k + 1], -rot[k + 2], rot[k + 3]).normalize().multiply(fix[i]);
        g.toArray(data, o + quatAt(i));
      });
      data[o] = (-pel[f * 3] / 8192) * scale; data[o + 1] = (pel[f * 3 + 1] / 8192) * scale + lift; data[o + 2] = (-pel[f * 3 + 2] / 8192) * scale;
      storeAnkles(data, o, rest);
    }
    clips[name] = new Clip(name, data, c.frames, c.fps, { loop: true, speed: c.speed * scale });
    if (c.speed) clips[name].align();
  }
  return clips;
}

// ---------------------------------------------------------------- one-shot actions from GLB

const RIG = {
  hips: 'DEF-hips', spine: 'DEF-spine002', chest: 'DEF-spine003', head: 'DEF-head',
  clavicleL: 'DEF-shoulderL', upperArmL: 'DEF-upper_armL', lowerArmL: 'DEF-forearmL', handL: 'DEF-handL',
  upperLegL: 'DEF-thighL', lowerLegL: 'DEF-shinL', footL: 'DEF-footL', toeL: 'DEF-toeL',
};
for (const k of Object.keys(RIG)) if (/L$/.test(k)) RIG[k.replace(/L$/, 'R')] = RIG[k].replace(/L$/, 'R');

const RIG2 = {
  hips: 'pelvis', spine: 'spine_02', chest: 'spine_03', head: 'Head',
  clavicleL: 'clavicle_l', upperArmL: 'upperarm_l', lowerArmL: 'lowerarm_l', handL: 'hand_l',
  upperLegL: 'thigh_l', lowerLegL: 'calf_l', footL: 'foot_l', toeL: 'ball_l',
};
for (const k of Object.keys(RIG2)) if (/L$/.test(k)) RIG2[k.replace(/L$/, 'R')] = RIG2[k].replace(/_l$/, '_r');

const WANT = {
  'ual1.glb': [RIG, { roll: 'Roll', kneel: 'Fixing_Kneeling', hitChest: 'Hit_Chest', hitHead: 'Hit_Head' }],
  'ual2.glb': [RIG2, { lob: 'OverhandThrow', stagger: 'Hit_Knockback' }],
};

function readActions(gltf, [map, want], rest) {
  const scene = gltf.scene, clips = {};
  scene.updateMatrixWorld(true);
  const nodes = BONES.map((b) => scene.getObjectByName(map[b]));
  if (nodes.some((n) => !n)) throw new Error('unexpected skeleton');
  const inv = nodes.map((n) => n.getWorldQuaternion(new Q()).invert());
  const at = (b) => nodes[B[b]].getWorldPosition(new V());
  const fix = BONES.map((name) => {
    const child = AIMED[name];
    if (child) return new Q().setFromUnitVectors(restDir(rest, name, child), at(child).sub(at(name)).normalize());
    // Hands follow the straight T-pose arm.
    if (/^hand/.test(name)) { const s = name.slice(-1); return new Q().setFromUnitVectors(restDir(rest, `lowerArm${s}`, name), at(name).sub(at(`lowerArm${s}`)).normalize()); }
    return new Q();
  });
  const hip0 = at('hips'), scale = rest.upperLegL.y / at('upperLegL').y;
  const mixer = new THREE.AnimationMixer(scene), q = new Q(), p = new V();
  for (const [name, src] of Object.entries(want)) {
    const anim = gltf.animations.find((a) => a.name === src);
    if (!anim) { console.warn(`motion: no clip ${src}`); continue; }
    const fps = 30, frames = Math.max(2, Math.round(anim.duration * fps) + 1), data = new Float32Array(frames * N);
    const action = mixer.clipAction(anim).play();
    for (let f = 0; f < frames; f++) {
      // Just short of the end, or the mixer wraps to the first frame.
      mixer.setTime(Math.min(f / fps, anim.duration - 1e-4));
      scene.updateMatrixWorld(true);
      const o = f * N;
      nodes.forEach((n, i) => n.getWorldQuaternion(q).multiply(inv[i]).multiply(fix[i]).toArray(data, o + quatAt(i)));
      nodes[0].getWorldPosition(p).sub(hip0).multiplyScalar(scale);
      data[o] = p.x; data[o + 1] = p.y + rest.hips.y; data[o + 2] = p.z;
      storeAnkles(data, o, rest);
    }
    action.stop();
    mixer.uncacheClip(anim);
    clips[name] = new Clip(name, data, frames, fps);
  }
  scene.traverse((n) => { if (n.isMesh) { n.geometry.dispose(); [n.material].flat().forEach((m) => m.dispose()); } });
  return clips;
}

/**
 * The captured roll is an acrobat's dive. In this suit it has to be a tumble: knees in, spine and neck rounded, and some
 * part of her on the floor throughout. Heights come from the joints, padded by the armour over each.
 */
const PAD = { head: 0.2, chest: 0.3, spine: 0.24, hips: 0.2, lowerArmL: 0.08, lowerArmR: 0.08, lowerLegL: 0.1, lowerLegR: 0.1, footL: 0.1, footR: 0.1 };
function tumble(clip, rest) {
  const d = clip.data, q = new Q(), h = new Q(), bend = (deg) => new Q().setFromAxisAngle(new V(1, 0, 0), (deg * Math.PI) / 180), P = {}, R = {};
  const put = (o, b, to, k) => { const i = o + quatAt(B[b]); q.set(d[i], d[i + 1], d[i + 2], d[i + 3]).slerp(to, k).toArray(d, i); };
  for (let f = 0; f < clip.frames; f++) {
    const o = f * N, t = f / (clip.frames - 1), s = (a, b) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
    const k = s(0.02, 0.2) * (1 - s(0.62, 0.86));
    const i = o + quatAt(B.hips);
    h.set(d[i], d[i + 1], d[i + 2], d[i + 3]);
    const spine = h.clone().multiply(bend(24)), chest = spine.clone().multiply(bend(30));
    put(o, 'spine', spine, k * 0.85); put(o, 'chest', chest, k * 0.85); put(o, 'head', chest.clone().multiply(bend(42)), k * 0.9);
    // Dive over the left hatch. Roll the upper body onto the runners
    // while the hips carry on along the original line of travel.
    const shoulder = s(0.185, 0.32) * (1 - s(0.335, 0.435));
    const bank = new Q(), forward = new V(0, 0, 1);
    for (const b of ['spine', 'chest', 'head', 'clavicleL', 'clavicleR']) {
      const angle = b === 'spine' ? -0.29 : b === 'head' ? -0.46 : -0.68;
      const at = o + quatAt(B[b]);
      q.fromArray(d, at).premultiply(bank.setFromAxisAngle(forward, angle * shoulder)).toArray(d, at);
    }
    // The outside knee stays tucked as the lead boot comes round to plant.
    const split = s(0.24, 0.36) * (1 - s(0.435, 0.515));
    for (const [side, thigh, shin] of [['L', -98 + 5 * split, 24 + 16 * split], ['R', -112 - 6 * split, 6 - 17 * split]]) {
      put(o, `upperLeg${side}`, h.clone().multiply(bend(thigh)), k * 0.88); put(o, `lowerLeg${side}`, h.clone().multiply(bend(shin)), k * 0.88);
      put(o, `foot${side}`, h.clone().multiply(bend(shin + 12)), k * 0.88); put(o, `toe${side}`, h.clone().multiply(bend(shin + 12)), k * 0.88);
    }
    BONES.forEach((b, n) => {
      R[b] = new Q().fromArray(d, o + quatAt(n));
      const up = BONES[PARENT[n]];
      P[b] = up ? rest[b].clone().sub(rest[up]).applyQuaternion(R[up]).add(P[up]) : new V(d[o], d[o + 1], d[o + 2]);
    });
    let low = Infinity;
    for (const b in PAD) low = Math.min(low, P[b].y - PAD[b]);
    d[o + 1] -= low * Math.max(k, s(0, 0.1) * (low > 0 ? 1 : 0));
    storeAnkles(d, o, rest);
  }
  return clip;
}

/** Loads whatever is available. `keyed` supplies the complete fallback set; files replace entries in it. */
export async function loadMotion(rest, keyed, base = new URL('../../assets/motion/', import.meta.url)) {
  const lib = { clips: { ...keyed }, sources: [] };
  const get = async (name, type) => {
    const r = await fetch(new URL(name, base));
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r[type]();
  };
  const attempt = async (label, fn) => {
    try { Object.assign(lib.clips, await fn()); lib.sources.push(label); } catch (e) { console.warn(`motion: ${label} unavailable, using keyed poses (${e.message})`); }
  };
  await attempt('captured', async () => readCaptured(await get('captured.bin', 'arrayBuffer'), await get('captured_rest.json', 'json'), rest));
  await attempt('actions.bin', async () => readMoves(await get('actions.bin', 'arrayBuffer'), rest));
  await Promise.all(Object.entries(WANT).map(([file, spec]) => attempt(file, async () => {
    const gltf = await new GLTFLoader().parseAsync(await get(file, 'arrayBuffer'), '');
    const got = readActions(gltf, spec, rest);
    if (got.roll) tumble(got.roll, rest);
    return got;
  })));
  return lib;
}
