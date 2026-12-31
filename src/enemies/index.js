import { createSurfaces } from './surface.js';
import { fire } from './foundry.js';
import { Pose } from './pose.js';
import * as potter from './models/potter.js';

export async function create(ctx) {
  const surfaces = createSurfaces(ctx);
  const species = { potter: { rig: potter.rig, sculpt: potter.sculpt, stand: (p) => p.root(0, 0, potter.DIM.stand, 0, 0) } };
  const crowds = await fire(ctx, surfaces, species, { potter: 24 });
  const pose = new Pose(potter.rig), c = crowds.potter, slot = c.alloc();
  return {
    list: [], crowds, pose,
    update() {
      surfaces.update(ctx.time.t);
      pose.begin(); pose.root(0, 0, potter.DIM.stand, 0, 0); pose.heat.fill(0.12); for (const k of ['chest','head','gun','chestPlate','backPlate','mask']) pose.heat[potter.rig.id[k]] = 1; pose.finish(); c.begin(); pose.write(c.row(slot)); c.draw(slot, Number(ctx.params.get('lod') || 0)); c.end();
    },
  };
}
