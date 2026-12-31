/** A plain jointed mannequin for the lab and the self-test. Not used by the game. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const JOINTS = {
  hips: [null, 0, 1.02, 0], spine: ['hips', 0, 0.14, 0], chest: ['spine', 0, 0.2, 0], head: ['chest', 0, 0.3, 0],
  upperArmL: ['chest', 0.23, 0.2, 0], lowerArmL: ['upperArmL', 0, -0.31, 0], handL: ['lowerArmL', 0, -0.28, 0],
  upperArmR: ['chest', -0.23, 0.2, 0], lowerArmR: ['upperArmR', 0, -0.31, 0], handR: ['lowerArmR', 0, -0.28, 0],
  upperLegL: ['hips', 0.115, -0.04, 0], lowerLegL: ['upperLegL', 0, -0.45, 0], footL: ['lowerLegL', 0, -0.44, 0],
  upperLegR: ['hips', -0.115, -0.04, 0], lowerLegR: ['upperLegR', 0, -0.45, 0], footR: ['lowerLegR', 0, -0.44, 0],
};

/** opts.meshes: false gives bones only. opts.pose: { bone: [x, y, z] } in radians. */
export function createDummy({ meshes = true, pose = {}, color = 0x8f8a7c, dark = 0x2f3537 } = {}) {
  const root = new THREE.Group(), bones = {};
  for (const [name, [parent, x, y, z]] of Object.entries(JOINTS)) {
    const b = (bones[name] = new THREE.Bone());
    b.name = name;
    b.position.set(x, y, z);
    if (pose[name]) b.rotation.set(...pose[name]);
    (parent ? bones[parent] : root).add(b);
  }
  if (meshes) {
    const shell = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1 });
    const core = new THREE.MeshStandardMaterial({ color: dark, roughness: 0.7, metalness: 0.4 });
    const put = (bone, geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      bones[bone].add(m);
    };
    const slab = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 4, r), ball = (r) => new THREE.SphereGeometry(r, 20, 14);
    const limb = (r0, r1, l) => new THREE.LatheGeometry(
      [[0, l], [r1 * 0.7, l - 0.01], [r1, l - 0.05], [r0 * 0.96, l * 0.4], [r0, 0.05], [r0 * 0.7, 0.01], [0, 0]]
        .map((p) => new THREE.Vector2(p[0], -p[1])), 20);
    put('hips', slab(0.3, 0.2, 0.22, 0.07), core, 0, 0, 0);
    put('spine', slab(0.25, 0.22, 0.19, 0.07), core, 0, 0.08, 0);
    put('chest', slab(0.4, 0.34, 0.27, 0.1), shell, 0, 0.1, 0.005);
    put('head', slab(0.19, 0.25, 0.23, 0.08), shell, 0, 0.13, 0.01);
    put('head', new THREE.CylinderGeometry(0.06, 0.07, 0.12, 16), core, 0, 0, 0);
    put('head', slab(0.14, 0.03, 0.05, 0.014), core, 0, 0.15, 0.11);
    for (const s of 'LR') {
      put(`upperArm${s}`, limb(0.07, 0.055, 0.31), shell, 0, 0, 0);
      put(`upperArm${s}`, ball(0.072), core, 0, 0, 0);
      put(`lowerArm${s}`, limb(0.056, 0.042, 0.28), shell, 0, 0, 0);
      put(`lowerArm${s}`, ball(0.052), core, 0, 0, 0);
      put(`hand${s}`, slab(0.05, 0.15, 0.08, 0.02), core, 0, -0.06, 0);
      put(`upperLeg${s}`, limb(0.095, 0.07, 0.45), shell, 0, 0, 0);
      put(`upperLeg${s}`, ball(0.092), core, 0, 0, 0);
      put(`lowerLeg${s}`, limb(0.075, 0.052, 0.44), shell, 0, 0, 0);
      put(`lowerLeg${s}`, ball(0.068), core, 0, 0, 0);
      put(`foot${s}`, slab(0.11, 0.1, 0.28, 0.035), core, 0, -0.04, 0.06);
    }
  }
  return { root, bones, surface: 'ceramic' };
}

export const POSES = {
  aim: {
    spine: [0.1, 0, 0], upperArmL: [-1.25, 0, -0.35], lowerArmL: [-0.5, 0, 0], upperArmR: [-0.9, 0, 0.2],
    lowerArmR: [-1.1, 0, 0], upperLegL: [-0.45, 0, 0.06], lowerLegL: [0.5, 0, 0], upperLegR: [0.2, 0, -0.06], lowerLegR: [0.35, 0, 0],
  },
  run: {
    spine: [0.35, 0, 0], upperArmL: [0.7, 0, 0.1], lowerArmL: [-1.4, 0, 0], upperArmR: [-0.8, 0, -0.1],
    lowerArmR: [-1.5, 0, 0], upperLegL: [-1.0, 0, 0], lowerLegL: [1.2, 0, 0], upperLegR: [0.5, 0, 0], lowerLegR: [0.7, 0, 0],
  },
  stand: { upperArmL: [0, 0, 0.12], upperArmR: [0, 0, -0.12], lowerArmL: [-0.15, 0, 0], lowerArmR: [-0.15, 0, 0] },
};
