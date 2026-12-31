export async function lab(ctx, api) {
  const views = { front: [[0.9, 1.5, 2.9], [0, 1.0, 0]], back: [[-1.4, 1.6, -2.6], [0, 1.0, 0]], head: [[0.35, 1.75, 0.95], [0, 1.6, 0]], close: [[0.35, 1.35, 0.6], [0.02, 1.3, 0.1]] };
  ctx.look = (n) => { const [p, t] = views[n]; ctx.camera.position.set(...p); ctx.controls.target.set(...t); ctx.camera.fov = 40; ctx.camera.updateProjectionMatrix(); ctx.controls.update(); };
  ctx.look(ctx.params.get('view') || 'front');
}
