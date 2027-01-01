/**
 * Warden skeleton. Bones carry no rest rotation: at bind every bone is aligned with the model, so a model-space
 * rotation of a limb is simply the turn from its rest direction. Left is +X (characters face +Z).
 */
import * as THREE from 'three';

const V = THREE.Vector3;

export const ARM_ANGLE = 42 * Math.PI / 180;
export const UPPER_ARM = 0.30, FOREARM = 0.275;
export const SHOULDER = new V(0.312, 1.497, -0.015);
const armDir = new V(Math.sin(ARM_ANGLE), -Math.cos(ARM_ANGLE), 0);
/** Left arm hanging straight down from the origin -> bind pose. Arm parts are modelled in that simpler space. */
export const ARM_MATRIX = new THREE.Matrix4().makeRotationZ(ARM_ANGLE).setPosition(SHOULDER);
const onArm = (x, y, z) => new V(x, y, z).applyMatrix4(ARM_MATRIX);

/** Finger roots and phalanx lengths in hanging-arm space, relative to the wrist. Thumb side is +Z, palm is -X. */
export const FINGERS = {
  thumb: { root: [-0.012, -0.028, 0.04], dir: [-0.24, -0.76, 0.6], len: [0.043, 0.034, 0.028], r: 0.0165 },
  index: { root: [0, -0.102, 0.0355], dir: [0, -1, 0.05], len: [0.046, 0.030, 0.027], r: 0.0138 },
  middle: { root: [0.002, -0.106, 0.0105], dir: [0, -1, 0.01], len: [0.050, 0.033, 0.028], r: 0.0141 },
  ring: { root: [0.001, -0.103, -0.015], dir: [0, -1, -0.03], len: [0.047, 0.031, 0.027], r: 0.0136 },
  pinky: { root: [-0.002, -0.096, -0.0395], dir: [0, -1, -0.08], len: [0.038, 0.025, 0.024], r: 0.0126 },
};
export const WRIST = -(UPPER_ARM + FOREARM);

/** name -> [parent, position]; every "L" entry gets a mirrored "R" twin. */
const DEFS = [
  ['hips', null, new V(0, 1.0, 0)],
  ['spine', 'hips', new V(0, 1.15, -0.005)],
  ['chest', 'spine', new V(0, 1.33, -0.01)],
  ['head', 'chest', new V(0, 1.615, 0.005)],
  ['clavicleL', 'chest', new V(0.06, 1.49, -0.01)],
  ['upperArmL', 'clavicleL', SHOULDER.clone()],
  ['lowerArmL', 'upperArmL', onArm(0, -UPPER_ARM, 0)],
  ['handL', 'lowerArmL', onArm(0, WRIST, 0)],
  ['upperLegL', 'hips', new V(0.128, 0.97, 0)],
  ['lowerLegL', 'upperLegL', new V(0.15, 0.53, 0.012)],
  ['footL', 'lowerLegL', new V(0.166, 0.1, -0.012)],
  ['toeL', 'footL', new V(0.166, 0.04, 0.095)],
  // Helpers driven by the animator, not by the physics rig.
  ['pauldronL', 'chest', new V(0.254, 1.502, -0.01)],
  ['fauldL', 'hips', new V(0.2, 1.0, 0)],
  ['flapL', 'hips', new V(0.085, 0.985, -0.14)],
  ['tailL', 'flapL', new V(0.096, 0.9, -0.182)],
  ['hemL', 'tailL', new V(0.101, 0.813, -0.2)],
  ['pouchL', 'hips', new V(0.1, 1.0, -0.14)],
];
const SINGLE = [
  ['lameR', 'chest', new V(-SHOULDER.x, SHOULDER.y, SHOULDER.z)],
  ['pouchSide', 'hips', new V(-0.18, 1.0, -0.05)],
  ['flask', 'hips', new V(-0.14, 1.0, 0.1)],
  ['apron', 'hips', new V(0, 0.97, 0.14)],
  ['hoseA', 'chest', new V(-0.15, 1.66, -0.2)],
  ['hoseB', 'chest', new V(0.15, 1.66, -0.2)],
  ['hoseC', 'chest', new V(-0.23, 1.2, -0.04)],
  ['hoseD', 'chest', new V(0.1, 1.57, 0.2)],
];

export function createBones() {
  const bones = {}, order = [], rest = {};
  const add = (name, parent, p) => {
    const b = new THREE.Bone();
    b.name = name;
    rest[name] = p.clone();
    bones[name] = b;
    order.push(b);
    if (parent) { bones[parent].add(b); b.position.copy(p).sub(rest[parent]); } else b.position.copy(p);
  };
  const right = (n) => n && n.replace(/L(\d?)$/, 'R$1');
  for (const [n, parent, p] of DEFS) {
    add(n, parent, p);
    if (/L$/.test(n)) add(right(n), right(parent), new V(-p.x, p.y, p.z));
  }
  for (const d of SINGLE) add(...d);
  for (const [f, d] of Object.entries(FINGERS)) {
    const dir = new V(...d.dir).normalize();
    let parent = 'handL', along = 0;
    for (let i = 0; i < 3; i++) {
      const q = onArm(d.root[0] + dir.x * along, WRIST + d.root[1] + dir.y * along, d.root[2] + dir.z * along);
      const name = `${f}L${i + 1}`;
      add(name, parent, q);
      add(right(name), right(parent), new V(-q.x, q.y, q.z));
      parent = name;
      along += d.len[i];
    }
  }
  return { bones, order, rest, index: Object.fromEntries(order.map((b, i) => [b.name, i])) };
}
