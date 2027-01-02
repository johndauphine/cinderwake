/**
 * The two guns she is not using, hung muzzle down on either side of the pack frame. Two places serve three guns: the one
 * put away takes the place of the one drawn.
 *
 * createStow(rig) -> bay (what the guns hang in), spots { id: Object3D on the chest }, side(id), assign(held), trade(from, to), settle(...)
 */
import * as THREE from 'three';
import { ease } from './solve.js';

const V = THREE.Vector3, Q = THREE.Quaternion;
const mix = (a, b, t) => a + (b - a) * t;
/**
 * Where the pistol grip hangs, from the chest joint: one on each side of the pack and against it, muzzle down, sights to the
 * rear. `lean` swings the muzzle out from her legs, `back` away from them, `turn` is the way the sights face: 0 forward.
 * While she is balled up `roll` moves the grip and `balled` takes the place of back, turn and lean. `drop` is for each gun's
 * own length and keeps the longest rail up over her knee. `out` is where a gun waits while the other is still in its place.
 */
export const PLACE = {
  L: { at: [0.278, 0.017, -0.257], lean: -0.07, back: 0.02, turn: 2.97, roll: [-0.02, 0.078, 0.043], balled: [0.055, 1.51, 0.09] },
  R: { at: [-0.276, -0.057, -0.26], lean: 0.045, back: 0.015, turn: 3.34, roll: [0.003, 0.137, 0.047], balled: [0.055, 4.77, -0.09] },
  drop: { tidebreaker: -0.134, hullgate: -0.158, deepline: -0.118 },
  // How far each gives way to her right leg when she folds it under her, as a share of the whole distance.
  give: { tidebreaker: 0, hullgate: 0.9, deepline: 0.65 },
  out: [0.1, 0, -0.17],
  // While she aims they are drawn down, so that no stock stands between the lens and her shoulder.
  aim: { L: [0.016, -0.073, 0], R: [0, -0.009, 0] },
  // Crouched or folded behind cover, her hips and pouches come out past the pack: the muzzles swing out and back.
  fold: [0.13, 0.06],
};
/** How a hung gun moves: its swing back and outward, and its slide along its own length, each as frequency, damping and limits. Inward it strikes the pack and bounces. */
const SWING = { back: [3.2, 0.49, -0.024, 0.075], out: [3.4, 0.43, -0.015, 0.064], slide: [5.5, 0.36, -0.014, 0.019] };
/** Boxes round the guns, butt to muzzle, as [low, high] corners. */
const SIZE = { tidebreaker: [[-0.06, -0.09, -0.4], [0.1, 0.23, 0.7]], hullgate: [[-0.08, -0.09, -0.34], [0.09, 0.18, 0.58]], deepline: [[-0.1, -0.1, -0.31], [0.1, 0.25, 0.705]] };
const IDS = Object.keys(SIZE), USUAL = { deepline: 'L', hullgate: 'R' };

// The back detail level is used exclusively while latched. Collapse the
// lattice into the breech, slide the shaft back through the receiver and
// close the butt. The full mesh, sockets and projectile keep their lengths.
const latched = new WeakSet();
function retractRail(mesh) {
  if (!mesh || mesh.castShadow || latched.has(mesh.geometry)) return;
  const g = mesh.geometry, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const jib = Math.max(0, Math.min(1, (z - 0.465) / 0.37));
    const butt = Math.max(0, Math.min(1, (-z - 0.215) / 0.165));
    p.setZ(i, z - jib * 0.325 + butt * 0.102);
  }
  p.needsUpdate = true;
  latched.add(g);
}

export function createStow(rig) {
  const bay = new THREE.Group(), nodes = Object.fromEntries(IDS.map((id) => [id, new THREE.Object3D()]));
  bay.name = 'stow'; rig.bones.chest.add(bay, ...Object.values(nodes));
  const sides = {}, out = Object.fromEntries(IDS.map((id) => [id, 0]));
  const sway = Object.fromEntries(IDS.map((id) => [id, { at: new V(), vel: new V(), acc: new V(), back: [0, 0], out: [0, 0], slide: [0, 0], fresh: true }]));
  let hand = null, quiet = 1;
  const e = new THREE.Euler(0, 0, 0, 'ZXY'), down = new Q().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), world = new Q(), chestQ = new Q(), turn = new Q(), scale = new V();
  const p = new V(), a = new V(), b = new V(), c = new V(), dir = new V(), to = new V();

  /** How far the lowest corner of one end is under `floor`. */
  function under(id, end, floor) {
    const [lo, hi] = SIZE[id];
    let low = 1e9;
    for (let i = 0; i < 4; i++) low = Math.min(low, c.set(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], end ? hi[2] : lo[2]).applyQuaternion(world).y);
    return Math.max(0, floor - low - p.y);
  }

  /** How much further back the muzzle on her right must swing so that her folded leg does not meet it. */
  function shove(id) {
    const { at, back } = PLACE.R, { upperLegR, lowerLegR, footR, chest } = rig.bones;
    let most = 0;
    for (const [from, end] of [[upperLegR, lowerLegR], [lowerLegR, footR]]) {
      chest.worldToLocal(from.getWorldPosition(a)); chest.worldToLocal(end.getWorldPosition(b));
      for (let i = 0; i <= 4; i++) {
        c.lerpVectors(a, b, i / 4);
        const along = at[1] + PLACE.drop[id] - c.y;
        if (along < 0.15 || along > SIZE[id][1][2] + 0.05) continue;
        const aside = Math.abs(c.x - (at[0] + Math.tan(PLACE.R.lean) * along)), near = Math.min(1, Math.max(0, (0.36 - aside) / 0.1));
        most = Math.max(most, near * (Math.atan2(at[2] - c.z + 0.2, along) - back));
      }
    }
    return Math.min(0.6, most) * PLACE.give[id];
  }

  /** Swings a gun about its grip after the ride her back gives it. `place` is a point halfway down it, in the chest's space. */
  function ride(id, s, place, dt) {
    const w = sway[id];
    rig.bones.chest.localToWorld(a.copy(place));
    b.copy(a).sub(w.at).divideScalar(Math.max(dt, 1e-3));
    if (w.fresh || b.length() > 30) { w.fresh = false; w.acc.set(0, 0, 0); b.set(0, 0, 0); for (const k in SWING) w[k][0] = w[k][1] = 0; } else {
      c.copy(b).sub(w.vel).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 60);
      w.acc.lerp(c, ease(28, dt));
    }
    w.at.copy(a); w.vel.copy(b);
    c.copy(w.acc).applyQuaternion(turn.copy(chestQ).invert());
    const pull = { back: c.z * 1.7, out: -s * c.x * 1.7, slide: -c.y };
    const n = Math.ceil(dt / 0.008), h = dt / n;
    for (const k in SWING) {
      const [freq, damp, low, high] = SWING[k], f = freq * Math.PI * 2, x = w[k];
      for (let i = 0; i < n; i++) {
        x[1] += (pull[k] - f * f * x[0] - 2 * damp * f * x[1]) * h; x[0] += x[1] * h;
        if (x[0] < low) { x[0] = low; if (x[1] < 0) x[1] *= -0.35; } else if (x[0] > high) { x[0] = high; if (x[1] > 0) x[1] *= -0.2; }
      }
    }
    return w;
  }

  return {
    bay, spots: nodes,
    side: (id) => sides[id],
    /** Everything in its usual place, with this gun in her hand. */
    assign(held) {
      hand = held; delete sides[held];
      const rest = IDS.filter((id) => id !== held);
      for (const id of rest) { const other = rest.find((o) => o !== id); sides[id] = USUAL[id] || (USUAL[other] === 'L' ? 'R' : 'L'); out[id] = 0; }
    },
    /** The gun in her hand will take the place of the one she is about to draw. */
    trade(from, id) { if (from !== id) { sides[from] = sides[id]; out[from] = 1; } },
    /**
     * After the pose: finds each place on the chest, keeps both ends of its gun off the floor and hangs the gun there. `held`
     * is the gun in her hand or null, `busy` true during a swap, `fade` 1 when she is solid, `roll` 1 when she is balled up,
     * `aim` 1 when the gun is at her shoulder, `fold` 1 when she is down behind low cover.
     */
    settle(dt, guns, held, busy, floor, fade = 1, roll = 0, aim = 0, fold = 0) {
      // Guns can change hands without a swap, as at the start of a run.
      if (!busy && held && held !== hand) { if (sides[held]) { sides[hand] = sides[held]; out[hand] = 0; } hand = held; }
      if (busy && held) hand = held;
      // A hand on them holds them still, and so does her own weight in a roll.
      quiet += ((busy || roll > 0.05 ? 0 : 1) - quiet) * ease(12, dt);
      rig.bones.chest.getWorldQuaternion(chestQ);
      // The stowed weapons pivot clear of the floor while the pack carries
      // her weight. The long rail needs room at both ends of the stroke.
      const stop = floor + 0.138 * roll;
      // Her elbow, drawn back, pushes the gun behind it out of its way.
      const elbow = Math.max(0, PLACE.R.at[2] + 0.2 - rig.bones.chest.worldToLocal(rig.bones.lowerArmR.getWorldPosition(a)).z);
      for (const id of IDS) {
        const side = sides[id];
        if (!side) continue;
        // It slides home as soon as the other is out of the way.
        const waiting = busy && IDS.some((o) => o !== id && o !== held && sides[o] === side && out[o] < 0.5);
        if (id !== held && !waiting) out[id] += (0 - out[id]) * ease(13, dt);
        const s = side === 'L' ? 1 : -1, k = PLACE[side], n = nodes[id], low = PLACE.aim[side];
        const r = ride(id, s, to.set(k.at[0], k.at[1] - 0.45, k.at[2]), dt), slide = r.slide[0] * quiet;
        n.position.set(k.at[0] + k.roll[0] * roll + s * PLACE.out[0] * out[id] + low[0] * aim, k.at[1] + slide + low[1] * aim + k.roll[1] * roll + PLACE.drop[id] + PLACE.out[1] * out[id], k.at[2] - (s < 0 ? elbow * (1 - roll) : 0) + k.roll[2] * roll + PLACE.out[2] * out[id] + low[2] * aim);
        n.quaternion.setFromEuler(e.set(mix(k.back, k.balled[0], roll) + PLACE.fold[1] * fold * (1 - roll) + r.back[0] * quiet + (s < 0 ? shove(id) * (1 - roll) : 0), mix(k.turn, k.balled[1], roll), mix(k.lean, k.balled[2], roll) + s * (PLACE.fold[0] * fold * (1 - roll) + r.out[0] * quiet))).multiply(down);
        n.updateMatrixWorld(true);
        // Lying, rolling or folded behind cover: whichever end would go through the floor is lifted to it.
        n.matrixWorld.decompose(p, world, scale);
        const [lo, hi] = SIZE[id], long = hi[2] - lo[2];
        let moved = false;
        for (let i = 0; i < 4; i++) {
          const da = under(id, 0, stop), db = under(id, 1, stop);
          if (da + db < 1e-3) break;
          moved = true;
          dir.set(0, 0, 1).applyQuaternion(world);
          a.copy(p).addScaledVector(dir, lo[2]); b.copy(p).addScaledVector(dir, hi[2]);
          a.y += da; b.y += db;
          to.copy(b).sub(a).normalize();
          world.premultiply(turn.setFromUnitVectors(dir, to));
          p.lerpVectors(a, b, -lo[2] / long);
        }
        if (moved) {
          // When a barrel points straight down, pivoting cannot clear the
          // muzzle. Let the weapon slide up the rail for the last few cm.
          if (roll > 0) p.y += Math.max(under(id, 0, stop), under(id, 1, stop));
          n.position.copy(rig.bones.chest.worldToLocal(p));
          n.quaternion.copy(chestQ).invert().multiply(world);
          n.updateMatrixWorld(true);
        }
        if (id === held) continue;
        const { object } = guns.get(id);
        if (id === 'deepline' && object.parent === bay) retractRail(object.userData.mesh);
        object.position.copy(n.position); object.quaternion.copy(n.quaternion); object.updateMatrixWorld(true);
        object.userData.fade.value = fade;
      }
    },
  };
}
