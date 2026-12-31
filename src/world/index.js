/** The Tidegate Foundry arena. Layout data lives in layout.js; everything here is generated from it. */
import * as THREE from 'three';
import { createKit } from './kit.js';
import { createFittings } from './fittings.js';
import { createProps } from './props.js';
import { buildShell } from './shell.js';
import { createFx } from './fx.js';
import { createSea } from './sea.js';
import { createSigns } from './signs.js';
import { buildNav } from './nav.js';
import { FORTS, PLAYER_START, buildColliders, buildCovers, buildSpawns, heightAt } from './layout.js';

export async function create(ctx) {
  const group = new THREE.Group();
  group.name = 'world';

  const colliders = buildColliders(), nav = buildNav(colliders);
  const covers = buildCovers(colliders, nav), spawns = buildSpawns();

  const kit = createKit(ctx, group), fittings = createFittings(kit), props = createProps(kit, fittings);
  const out = { fires: [], falls: [], lamps: [], hangs: [], sheets: [] };
  buildShell(kit, fittings, props, out);
  kit.build();
  createSigns(ctx, group);
  const fx = createFx(ctx, group, kit, fittings, props, out);
  // Moving props add instanced rivets of their own only through merged parts, but flush whatever is left.
  kit.build();
  const sea = createSea(ctx, group);
  group.updateMatrixWorld(true);

  return {
    group, colliders, covers, spawns, heightAt, nav,
    fortSpots: FORTS.map((f) => ({ pos: new THREE.Vector3(f.x, heightAt(f.x, f.z), f.z), yaw: f.yaw })),
    playerStart: { pos: new THREE.Vector3(PLAYER_START.x, 0, PLAYER_START.z), yaw: PLAYER_START.yaw },
    /** Continuous effect sources for vfx and audio: { kind: 'steam' | 'spray' | 'ember', pos, dir, radius, rate }. */
    emitters: fx.emitters, lights: fx.lights, lighthouse: sea.lighthouse, stats: kit.stats,
    /** Height of surviving roof sheeting over a point, or null: keeps rain off sheltered ground. */
    roofAt(x, z) {
      for (const s of out.sheets) if (Math.abs(s.x - x) < 2 && Math.abs(s.z - z) < 0.95) return s.y;
      return null;
    },
    update() { fx.update(); sea.update(); },
  };
}
