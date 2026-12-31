/**
 * Warden bench: lab.html?sys=player&view=<name>
 * Views: front, back, threequarter, closeup, helmet, hands, right, left, rear34, boots, top.
 */
const VIEWS = {
  front: { from: [0, 1.25, 4.1], to: [0, 1.0, 0], fov: 32 },
  back: { from: [0, 1.35, -4.1], to: [0, 1.0, 0], fov: 32 },
  right: { from: [-4.1, 1.25, 0], to: [0, 1.0, 0], fov: 32 },
  left: { from: [4.1, 1.25, 0], to: [0, 1.0, 0], fov: 32 },
  threequarter: { from: [-2.2, 1.6, 3.2], to: [0, 1.02, 0], fov: 32 },
  rear34: { from: [-1.7, 1.75, -2.5], to: [0, 1.2, 0], fov: 34 },
  closeup: { from: [-0.85, 1.75, -1.35], to: [-0.05, 1.45, -0.1], fov: 34 },
  helmet: { from: [-0.42, 1.86, 0.95], to: [0, 1.74, 0], fov: 32 },
  hands: { from: [-1.05, 1.15, 0.55], to: [-0.62, 1.02, 0], fov: 30 },
  boots: { from: [-0.9, 0.5, 1.2], to: [0, 0.25, 0], fov: 34 },
  top: { from: [-0.6, 3.6, -1.9], to: [0, 1.2, 0], fov: 32 },
};

export async function lab(ctx, api) {
  const bench = {
    show(name) {
      const s = VIEWS[name] || VIEWS.threequarter;
      ctx.camera.position.set(...s.from);
      ctx.camera.fov = s.fov;
      ctx.camera.near = 0.02;
      ctx.camera.updateProjectionMatrix();
      ctx.controls.target.set(...s.to);
      ctx.controls.update();
    },
  };
  window.__bench = bench;
  bench.show(ctx.params.get('view') || 'threequarter');
  return bench;
}