/** Bakes each weapon once and hands out light instances that share geometry. */
import * as THREE from 'three';
import { Kit } from './geo.js';
import { createFinisher } from './finish.js';
import { tidebreaker } from './models/tidebreaker.js';
import { hullgate } from './models/hullgate.js';
import { deepline, harpoon } from './models/deepline.js';
import { flask } from './models/flask.js';
import { collar, casing } from './models/spent.js';

const MODELS = { tidebreaker, hullgate, deepline, flask, harpoon, collar, casing };

/** Yard colours, so a gun can be told apart at a glance: harbour green, oxide red and lifeboat blue. */
const PAINT = { tidebreaker: '#3f8a83', hullgate: '#8a2c18', deepline: '#426479' };

export function createArsenal(ctx) {
  const finisher = createFinisher(ctx), baked = new Map();

  function bake(name, lod) {
    const key = `${name}|${lod}`;
    if (!baked.has(key)) {
      if (!MODELS[name]) throw new Error(`unknown weapon ${name}`);
      const kit = new Kit({ lod });
      MODELS[name](kit);
      baked.set(key, { ...kit.bake(), shared: null });
    }
    return baked.get(key);
  }

  /**
   * Returns an Object3D whose origin is the firing grip, +Z forward. Children: `muzzle`, `grip`, `support`, `eject`,
   * `sight`, `vent` and one bone per moving part, all reachable with getObjectByName.
   * For holding it: `butt` (middle of the butt plate), `cheek` (top of the comb), `support` and `ventGrip`. The last two
   * sit on the axis of what the hand closes round, +Z along the barrel and +Y out of the metal towards the palm, with
   * userData { radius, kind: 'bar' | 'handguard' | 'vertical' }. The palm rests at position + Y * radius. All are direct
   * children, so their position and quaternion are in gun space; `ventGrip` slides with its bar as the louvres open.
   * own: true gives the instance its own heat glow; otherwise it shares cold materials with its siblings.
   * lod: 1 leaves out bolts, ribs and other parts too small to see past a few metres. For lod 2 see slim().
   */
  function build(name, { lod = 0, own = true } = {}) {
    const b = bake(name, lod);
    // A flask always holds live slag, so it is never quite dark.
    let heat = { value: new THREE.Vector4(name === 'flask' ? 0.5 : 0, 0, name === 'flask' ? 3 : 2.1, 0), soak: { value: 0 }, lock: { value: 0 }, fade: { value: 1 } }, mats;
    if (own || !b.shared) {
      mats = b.mats.map((m) => finisher.material(m, b.density, heat, PAINT[name], name));
      if (!own) b.shared = { mats, heat };
    } else ({ mats, heat } = b.shared);

    const bones = b.bones.map((d) => Object.assign(new THREE.Bone(), { name: d.name }));
    b.bones.forEach((d, i) => {
      const parent = b.bones[d.parent], p = bones[i].position.set(...d.pos);
      if (parent) { p.x -= parent.pos[0]; p.y -= parent.pos[1]; p.z -= parent.pos[2]; bones[d.parent].add(bones[i]); }
    });
    const mesh = new THREE.SkinnedMesh(b.geometry, mats);
    mesh.name = `${name}:mesh`;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.boundingSphere = b.geometry.boundingSphere.clone();
    mesh.boundingSphere.radius += 0.12;
    mesh.boundingBox = b.geometry.boundingBox;
    mesh.add(bones[0]);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));

    const root = new THREE.Group();
    root.name = name;
    root.add(mesh);
    for (const [k, p] of Object.entries(b.nodes)) {
      const n = new THREE.Object3D();
      n.name = k;
      n.position.set(...p.pos);
      if (p.up) { const y = new THREE.Vector3(...p.up).normalize(), z = new THREE.Vector3(0, 0, 1); n.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z)); }
      Object.assign(n.userData, p.data, { rest: n.position.clone() });
      root.add(n);
    }
    const parts = {};
    bones.forEach((o) => { parts[o.name] = o; o.userData.rest = o.position.clone(); });
    root.userData = { weapon: name, parts, heat: heat.value, soak: heat.soak, lock: heat.lock, fade: heat.fade, tris: b.tris, draws: mats.length, mesh, ventGrip: root.getObjectByName('ventGrip') };
    return root;
  }

  /**
   * The lod 2 geometry of a gun, for when it hangs on her back. Its groups point at the materials of lod 0, so that one
   * instance can wear either.
   */
  const slims = new Map();
  function slim(name) {
    if (!slims.has(name)) {
      const full = bake(name, 0), { geometry, mats } = bake(name, 2);
      for (const q of geometry.groups) q.materialIndex = full.mats.indexOf(mats[q.materialIndex]);
      slims.set(name, geometry);
    }
    return slims.get(name);
  }
  /** Gives a built lod 0 model its light geometry, for when it hangs unused, or its full one again. */
  function setLight(object, on) {
    const { mesh, weapon } = object.userData;
    mesh.geometry = on ? slim(weapon) : bake(weapon, 0).geometry;
    // On her back it lies inside her own shadow.
    mesh.castShadow = !on;
  }

  /** Geometry and materials for instanced use, such as spent rivet collars. */
  function raw(name) {
    const b = bake(name, 0), cold = { value: new THREE.Vector4(), soak: { value: 0 }, lock: { value: 0 }, fade: { value: 1 } };
    return { geometry: b.geometry, materials: b.mats.map((m) => finisher.material(m, b.density, cold)) };
  }

  return {
    build, raw, slim, setLight,
    stats: () => [...baked].map(([name, b]) => ({ name, tris: b.tris, draws: b.mats.length })),
    dispose() { baked.forEach((b) => { b.geometry.dispose(); b.density?.tex.dispose(); }); finisher.dispose(); },
  };
}
