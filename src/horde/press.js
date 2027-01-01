/** The Press: the machine where Alloy is spent on the player. Stands on the defended side of the crucible. */
import * as THREE from 'three';
import { Assembly } from './kit.js';
import { model } from './models.js';
import { systemsOf } from './systems.js';

const RAM_TOP = 1.92, STROKE = 0.58, DIE = new THREE.Vector3(0, 1.02, 0.04);

/** Clear floor between the crucible and the player start, used unless the world names its own spot. */
const DEFAULT_SPOT = { pos: { x: 5.1, y: 0, z: 6.6 }, yaw: 0.35 };

/**
 * What stops a shot, part by part, measured on the model: [x from, x to, y from, y to, z from, z to] in its own axes. Over
 * the table the box runs on to 1.2 m, so that whoever crouches behind the Press stays hidden.
 */
const PARTS = [
  [-0.95, 0.95, 0, 0.22, -0.75, 0.75], [-0.72, 0.72, 0.22, 0.72, -0.5, 0.5], [-0.75, 0.75, 0.72, 1.2, -0.53, 0.53],   // plinth, bed, table
  [-1.25, -0.72, 0, 1.44, -0.55, -0.01], [-1.05, -0.9, 1.44, 2.1, -0.37, -0.21],                                      // boiler, stack and pipe
  [0.8, 1.22, 0.22, 0.78, -0.41, -0.31], [0.73, 1.27, 0.78, 1.28, -0.47, 0.07],                                       // hopper legs, hopper
  [-0.62, -0.42, 1.2, 2.1, -0.22, -0.02], [0.42, 0.62, 1.2, 2.1, -0.22, -0.02],                                       // columns
  [-0.21, 0.21, 1.6, 1.83, -0.22, 0.14], [-0.43, 0.43, 1.82, 2, -0.22, -0.02],                                        // die, slide
  [-0.76, 0.76, 2.11, 2.4, -0.36, 0.09], [-0.3, 0.3, 2.02, 2.49, -0.36, 0.09],                                        // crosshead
  [-0.08, 0.08, 2.49, 2.86, -0.2, -0.04], [-0.67, 0.67, 2.86, 3.01, -0.17, -0.07], [-0.05, 0.05, 2.86, 3.01, -0.79, 0.55],   // screw, capstan
];
/** What stops people: one plain block up to the same height. Shots and sight pass through it. */
const WALK = [-1.28, 1.28, 0, 1.2, -0.72, 0.72];

export function createPress(ctx, { palette, group }) {
  const S = systemsOf(ctx);
  const spot = S.world.pressSpot || DEFAULT_SPOT;
  const root = new THREE.Group(), m = model('press');
  root.name = 'press';
  root.position.set(spot.pos.x, spot.pos.y || 0, spot.pos.z);
  root.rotation.y = spot.yaw || 0;
  const base = new Assembly(m.base, palette, { live: false });
  const ram = new Assembly(m.ram, palette, { live: false });
  const wheel = new Assembly(m.wheel, palette, { live: false });
  ram.position.set(0, RAM_TOP, -0.12);
  wheel.position.set(0, 2.86, -0.12);
  root.add(base, ram, wheel);
  group.add(root);

  root.updateMatrixWorld();
  const block = ([x0, x1, y0, y1, z0, z1], more) => ({
    type: 'box', center: root.localToWorld(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)),
    half: new THREE.Vector3((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2), yaw: root.rotation.y, surface: 'metal', ...more,
  });
  const colliders = [block(WALK, { bullets: false }), ...PARTS.map((p, i) => block(p, i ? null : { surface: 'stone' }))];
  for (const c of colliders) S.physics.addCollider?.(c);
  const open = S.world.nav?.block?.(root.position.x, root.position.z, 1.05);

  // One stroke: slow lift, hard drop, long press, release.
  let t = 10, struck = true;
  const at = new THREE.Vector3();
  const stroke = (s) => {
    if (s < 0.28) return -0.06 * Math.sin((s / 0.28) * Math.PI * 0.5);
    if (s < 0.38) return -0.06 + (STROKE + 0.06) * ((s - 0.28) / 0.1) ** 2;
    if (s < 0.95) return STROKE;
    if (s < 2.3) { const k = (s - 0.95) / 1.35; return STROKE * (1 - k * k * (3 - 2 * k)); }
    return 0;
  };

  return {
    pos: root.position, root, colliders,
    stamp() { t = 0; struck = false; },
    update(dt) {
      if (t > 2.4) return;
      t += dt;
      const y = stroke(t);
      ram.position.y = RAM_TOP - y;
      // The screw turns the capstan as it drives.
      wheel.rotation.y = -y * 9;
      wheel.position.y = 2.86 - y;
      if (!struck && t >= 0.38) {
        struck = true;
        root.localToWorld(at.copy(DIE));
        S.vfx.ember?.({ pos: at, count: 26, speed: 4 });
        S.render.addShake?.(0.06, 0.18);
        S.audio.play?.('saint_slam', { pos: at, gain: 0.5, rate: 1.5 });
      }
    },
    dispose() {
      for (const c of colliders) S.physics.removeCollider?.(c);
      open?.();
      base.release(); ram.release(); wheel.release();
      root.removeFromParent();
    },
  };
}
