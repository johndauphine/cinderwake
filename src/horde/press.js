/** The Press: the machine where Alloy is spent on the player. Stands on the defended side of the crucible. */
import * as THREE from 'three';
import { Assembly } from './kit.js';
import { model } from './models.js';
import { systemsOf } from './systems.js';

const RAM_TOP = 1.92, STROKE = 0.58, DIE = new THREE.Vector3(0, 1.02, 0.04);

/** Clear floor between the crucible and the player start, used unless the world names its own spot. */
const DEFAULT_SPOT = { pos: { x: 5.1, y: 0, z: 6.6 }, yaw: 0.35 };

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

  const collider = {
    type: 'box', center: new THREE.Vector3(root.position.x, root.position.y + 1.2, root.position.z),
    half: new THREE.Vector3(1.28, 1.2, 0.72), yaw: root.rotation.y, surface: 'metal',
  };
  S.physics.addCollider?.(collider);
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
    pos: root.position, root, collider,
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
      S.physics.removeCollider?.(collider);
      open?.();
      base.release(); ram.release(); wheel.release();
      root.removeFromParent();
    },
  };
}
