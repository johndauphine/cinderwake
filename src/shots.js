/** Staged hero frames for critics: index.html?shot=<name>. Owned by the lead. */
import * as THREE from 'three';

const v = (x, y, z) => new THREE.Vector3(x, y, z);

const SHOTS = {
  // Fixed cameras on the arena alone.
  vista: { from: v(3, 2.6, 21), to: v(-2, 3.2, -24), fov: 58 },
  crucible: { from: v(9, 1.7, 9), to: v(0, 2.2, 0), fov: 50 },
  sluice: { from: v(-17, 1.8, 2), to: v(-29, 3, -9), fov: 55 },
  overhead: { from: v(26, 15, 21), to: v(-3, 0, -3), fov: 55 },
  // Gameplay camera.
  shoulder: { play: true },
  aim: { play: true, actions: ['aim'], foes: ['potter', 'potter', 'shard'] },
  combat: { play: true, actions: ['aim', 'fire'], foes: ['potter', 'shard', 'shard', 'bellows', 'potter', 'lantern'], hold: 40 },
  run: { play: true, actions: ['run'], move: { x: 0, y: 1 }, hold: 45 },
  boss: { play: true, actions: ['aim'], foes: ['saint'] },
};

export async function stage(ctx, name) {
  const s = SHOTS[name];
  if (!s) throw new Error(`unknown shot ${name}; have ${Object.keys(SHOTS).join(', ')}`);
  const { player, enemies, input, hud, horde } = ctx.systems;
  // The hero ignores input while the horde menu is up, so gameplay shots need a run in progress.
  if (s.play) { horde.start?.(); ctx.loop.step(2); }
  if (!s.play) {
    hud.show?.(false);
    const cam = ctx.camera;
    const hold = () => {
      cam.position.copy(s.from);
      cam.fov = s.fov;
      cam.updateProjectionMatrix();
      cam.lookAt(s.to);
    };
    // Runs after the player camera, which is why it wraps render.
    const render = ctx.systems.render.render.bind(ctx.systems.render);
    ctx.systems.render.render = (dt) => { hold(); cam.updateMatrixWorld(true); render(dt); };
    return;
  }
  const pos = player.pos || v(0, 0, 14);
  const yaw = player.yaw ?? Math.PI;
  const fwd = v(Math.sin(yaw), 0, Math.cos(yaw)), side = v(fwd.z, 0, -fwd.x);
  (s.foes || []).forEach((type, i) => {
    const d = 8 + i * 2.4, w = ((i % 3) - 1) * 3.4;
    enemies.spawn(type, pos.clone().addScaledVector(fwd, d).addScaledVector(side, w));
  });
  ctx.loop.step(s.hold || 20);
  input.inject({ actions: s.actions || [], move: s.move });
}
