/**
 * Physics system (DESIGN.md section 4). See world.js for the full API; shapes and options are described at the top
 * of character.js, bodies.js, ragdoll.js, rope.js, hitvolumes.js and statics.js.
 *
 * Beyond the contract: MASK, addCollider, removeCollider, syncColliders, sphereCast, overlapSphere, visible,
 * registerHitVolumes, unregisterHitVolumes, removeCapsule, addRope, clear.
 */
import { createSimulation, STEP } from './world.js';

export async function create(ctx) {
  const world = ctx.systems.world;
  const colliders = Array.isArray(world?.colliders) ? world.colliders : [];
  const sim = createSimulation({ colliders });

  // Without a floor under the start point (no world yet, or a stub) everything would fall for ever.
  const start = world?.playerStart?.pos || { x: 0, y: 0, z: 0 };
  if (!sim.raycast({ x: start.x, y: (start.y || 0) + 1, z: start.z }, { x: 0, y: -1, z: 0 }, 6, 1)) {
    const { Vector3 } = ctx.THREE;
    sim.addCollider({ type: 'box', center: new Vector3(0, -1, 0), half: new Vector3(200, 1, 200), yaw: 0, surface: 'stone' });
  }

  // The same accumulator as the main loop, to know how far each frame lies between two steps.
  let acc = 0;
  return Object.assign(sim, {
    update(dt) { acc = Math.min(acc + dt, 0.1); sim.beginFrame(); },
    fixedUpdate(dt) { sim.step(dt); acc -= STEP; },
    lateUpdate() { sim.draw(Math.min(1, Math.max(0, acc / STEP))); },
    dispose() { sim.clear(); },
  });
}