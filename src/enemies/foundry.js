/** Fires every Kilnborn once at load: sculpts each level of detail, bakes occlusion, and sets up its crowd. */
import * as THREE from 'three';
import { Sculpt, bakeAO } from './kit.js';
import { Pose } from './pose.js';
import { Crowd } from './crowd.js';

const LODS = [0.6, 0.38, 0.22];

/** Bone matrices of a pose, for the bake. */
function matrices(pose) {
  const out = [], p = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < pose.n; i++) out.push(new THREE.Matrix4().compose(p.fromArray(pose.wp, i * 3), q.fromArray(pose.wq, i * 4), one));
  return out;
}

export async function fire(ctx, surfaces, species, max) {
  const out = {};
  for (const [type, spec] of Object.entries(species)) {
    const pose = new Pose(spec.rig);
    pose.begin();
    spec.stand(pose);
    pose.finish();
    const rest = matrices(pose);
    const lods = LODS.map((d) => { const s = new Sculpt(d); spec.sculpt(s); const g = s.build(); bakeAO(g, rest, d === LODS[0] ? 84 : 56); return g; });
    out[type] = new Crowd(ctx, surfaces, lods, spec.rig.bones.length, max[type]);
    ctx.scene.add(out[type].group);
    // Let the page breathe between species.
    await new Promise((r) => setTimeout(r));
  }
  return out;
}
