/**
 * The two guns she is not using, hung muzzle down on either side of the pack frame. Two places serve three guns: the one
 * put away takes the place of the one drawn.
 *
 * createStow(rig) -> bay (what the guns hang in), spots { id: Object3D on the chest }, side(id), assign(held), trade(from, to), settle(...)
 */
import * as THREE from 'three';
import { ease } from './solve.js';

const V = THREE.Vector3, Q = THREE.Quaternion;
/**
 * Where the pistol grip hangs, from the chest joint. `lean` swings the muzzle out from her legs, `back` away from them,
 * `turn` is the way the sights face: 0 forward. With a gun in her hands her chest is turned to the right, and from over her
 * right shoulder anything as far back as the pack would hide the fins. So on that side it lies flat behind her arm.
 * `roll` moves it clear of her shoulder while she is balled up. `drop` is for each gun's own length. `out` is where a gun waits while the other is still in its place.
 */
export const PLACE = {
  L: { at: [0.22, 0.03, -0.42], lean: 0.14, back: 0.06, turn: 0.3, roll: [0.115, -0.4, -0.2] },
  R: { at: [-0.305, -0.01, -0.27], lean: -0.14, back: 0.14, turn: 4.71, roll: [-0.18, 0.1, -0.2] },
  drop: { tidebreaker: 0.05, hullgate: 0.06, deepline: 0.06 },
  // On the left each gun rests against the steel straps of the pack, and they are not equally thick.
  rest: { tidebreaker: 0.035, hullgate: -0.04, deepline: 0 },
  // How far each gives way to her right leg when she folds it under her, as a share of the whole distance.
  give: { tidebreaker: 0, hullgate: 0.9, deepline: 0.65 },
  out: [0.1, 0, -0.17],
};
/** Boxes round the guns, butt to muzzle, as [low, high] corners. */
const SIZE = { tidebreaker: [[-0.06, -0.09, -0.4], [0.1, 0.23, 0.7]], hullgate: [[-0.08, -0.09, -0.34], [0.09, 0.18, 0.58]], deepline: [[-0.1, -0.1, -0.41], [0.1, 0.25, 1.03]] };
const IDS = Object.keys(SIZE), USUAL = { deepline: 'L', hullgate: 'R' };

export function createStow(rig) {
  const bay = new THREE.Group(), nodes = Object.fromEntries(IDS.map((id) => [id, new THREE.Object3D()]));
  bay.name = 'stow'; rig.bones.chest.add(bay, ...Object.values(nodes));
  const sides = {}, out = Object.fromEntries(IDS.map((id) => [id, 0]));
  let hand = null;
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
     * is the gun in her hand or null, `busy` true during a swap, `fade` 1 when she is solid, `roll` 1 when she is balled up.
     */
    settle(dt, guns, held, busy, floor, fade = 1, roll = 0) {
      // Guns can change hands without a swap, as at the start of a run.
      if (!busy && held && held !== hand) { if (sides[held]) { sides[hand] = sides[held]; out[hand] = 0; } hand = held; }
      if (busy && held) hand = held;
      rig.bones.chest.getWorldQuaternion(chestQ);
      // Her elbow, drawn back, pushes the gun behind it out of its way.
      const elbow = Math.max(0, PLACE.R.at[2] + 0.2 - rig.bones.chest.worldToLocal(rig.bones.lowerArmR.getWorldPosition(a)).z);
      for (const id of IDS) {
        const side = sides[id];
        if (!side) continue;
        // It slides home as soon as the other is out of the way.
        const waiting = busy && IDS.some((o) => o !== id && o !== held && sides[o] === side && out[o] < 0.5);
        if (id !== held && !waiting) out[id] += (0 - out[id]) * ease(13, dt);
        const s = side === 'L' ? 1 : -1, k = PLACE[side], n = nodes[id];
        n.position.set(k.at[0] + (s > 0 ? PLACE.rest[id] : 0) + k.roll[0] * roll + s * PLACE.out[0] * out[id], k.at[1] + k.roll[1] * roll + PLACE.drop[id] + PLACE.out[1] * out[id], k.at[2] - (s < 0 ? elbow * (1 - roll) : 0) + k.roll[2] * roll + PLACE.out[2] * out[id]);
        n.quaternion.setFromEuler(e.set(k.back + (s < 0 ? shove(id) * (1 - roll) : 0), k.turn, k.lean)).multiply(down);
        n.updateMatrixWorld(true);
        // Lying, rolling or folded behind cover: whichever end would go through the floor is lifted to it.
        n.matrixWorld.decompose(p, world, scale);
        const [lo, hi] = SIZE[id], long = hi[2] - lo[2];
        let moved = false;
        for (let i = 0; i < 4; i++) {
          const da = under(id, 0, floor), db = under(id, 1, floor);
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
          n.position.copy(rig.bones.chest.worldToLocal(p));
          n.quaternion.copy(chestQ).invert().multiply(world);
          n.updateMatrixWorld(true);
        }
        if (id === held) continue;
        const { object } = guns.get(id);
        object.position.copy(n.position); object.quaternion.copy(n.quaternion); object.updateMatrixWorld(true);
        object.userData.fade.value = fade;
      }
    },
  };
}
