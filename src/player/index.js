import { buildWarden } from './warden.js';
export async function create(ctx) {
  const rig = buildWarden(ctx, { variant: 'voss' });
  ctx.scene.add(rig.root);
  return { rig };
}