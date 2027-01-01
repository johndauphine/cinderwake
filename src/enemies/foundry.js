/** Fires every Kilnborn once at load: sculpts each level of detail, bakes occlusion, and sets up its crowd. */
import * as THREE from 'three';
import { Sculpt, bakeAO } from './kit.js';
import { Crowd } from './crowd.js';
import { Being } from './being.js';
import { fitHull } from './hull.js';

const LODS = [0.6, 0.3, 0.16];
/** Lets the page breathe between two long steps. */
const breath = () => new Promise((r) => setTimeout(r));

/** Bone matrices of a pose, for the bake. */
function matrices(pose) {
  const out = [], p = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < pose.n; i++) out.push(new THREE.Matrix4().compose(p.fromArray(pose.wp, i * 3), q.fromArray(pose.wq, i * 4), one));
  return out;
}

/** Bounds of the vertices that belong to each breakable plate, for its rigid body. Hoops get a thin one, so they cannot stand on edge. */
function plateBoxes(geo, rig) {
  const p = geo.attributes.position, b = geo.attributes.aBone, boxes = rig.bones.map(() => new THREE.Box3()), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) boxes[Math.round(b.getX(i))].expandByPoint(v.fromBufferAttribute(p, i));
  rig.bones.forEach((x, i) => {
    if (!x.plate) return;
    const box = x.plate.box = { center: boxes[i].getCenter(new THREE.Vector3()), half: boxes[i].getSize(new THREE.Vector3()).multiplyScalar(0.44) };
    if (x.plate.part === 'hoop') { box.center.z = 0; box.half.z = 0.03; }
  });
}

export async function fire(ctx, surfaces, species, env) {
  const out = {}, ms = {};
  for (const [type, spec] of Object.entries(species)) {
    const t0 = performance.now();
    // Occlusion is baked in the standing pose, so let the figure settle into it first.
    const model = new Being(type, spec), flat = { ...env, ground: () => 0, step: null };
    model.reset(new THREE.Vector3(), 0, {}, () => 0.5, flat.ground);
    for (let i = 0; i < 40; i++) model.animate(1 / 30, flat);
    const rest = matrices(model.pose);
    const lods = [];
    for (const [i, d] of [spec.detail || LODS[0], LODS[1], LODS[2]].entries()) {
      const s = new Sculpt(d, i === 0);
      spec.sculpt(s);
      const g = s.build();
      await breath();
      bakeAO(g, rest, i ? 56 : 84);
      lods.push(g);
      await breath();
    }
    plateBoxes(lods[2], spec.rig);
    const extra = (spec.extra || []).map(([bone, part, c, h]) => ({ bone: spec.rig.id[bone], part, center: new THREE.Vector3(...c), half: new THREE.Vector3(...h) }));
    spec.volumes = [...extra, ...fitHull(lods[1], spec)];
    out[type] = new Crowd(ctx, surfaces, lods, spec.rig.bones.length, spec.max);
    ctx.scene.add(out[type].group);
    ms[type] = Math.round(performance.now() - t0);
    await breath();
  }
  return { crowds: out, ms };
}
