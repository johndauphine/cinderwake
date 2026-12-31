/**
 * Weapons bench: lab.html?sys=weapons
 *
 * ?view=   right | left | shoulder | macro | rear | front | top | under | lineup | range
 * ?gun=    tidebreaker (default) | hullgate | longshore | flask | harpoon
 * ?heat=   0..1 holds the heat glow at a level
 * ?phase=  0..1 holds the vent animation at a point (louvres, pulse)
 * ?wedge=  0..1 extends the splitter wedge
 * ?spin=1  slow turntable
 *
 * `range` equips the gun behind the aim camera with targets in front; drive it from the console with
 * __cw.systems.weapons.fire() and vent().
 */
import * as THREE from 'three';

// Camera position and target relative to the gun, and field of view.
const VIEWS = {
  right: { from: [-1.25, 0.32, 0.12], to: [0, 0.06, 0.15], fov: 42 },
  left: { from: [1.25, 0.32, 0.12], to: [0, 0.06, 0.15], fov: 42 },
  // The aim camera sits 1.25 m behind the player's right shoulder; the gun is about 0.85 m from the lens.
  shoulder: { from: [-0.34, 0.33, -0.72], to: [-0.06, 0.12, 0.6], fov: 42 },
  macro: { from: [-0.27, 0.23, -0.06], to: [0, 0.115, 0.09], fov: 42 },
  rear: { from: [-0.2, 0.4, -0.62], to: [0, 0.1, 0.05], fov: 36 },
  front: { from: [-0.5, 0.3, 1.25], to: [0, 0.08, 0.35], fov: 36 },
  top: { from: [-0.12, 1.2, 0.1], to: [0, 0.05, 0.15], fov: 42 },
  under: { from: [-0.7, -0.45, 0.75], to: [0, 0.06, 0.25], fov: 36 },
};

export async function lab(ctx, api) {
  const p = ctx.params, num = (k) => (p.has(k) ? Number(p.get(k)) : null);
  const stand = new THREE.Group();
  stand.position.y = 1.3;
  ctx.scene.add(stand);
  const cam = ctx.camera;
  cam.near = 0.02;

  const bench = {
    guns: [], heat: num('heat'), phase: num('phase'), wedge: num('wedge'), spin: p.has('spin'),
    /** Swaps the gun and camera without reloading: __bench.show('left', 'hullgate'). */
    show(view, name) {
      stand.clear();
      bench.guns = [];
      const add = (n, x, y, z) => { const g = api.build(n); g.position.set(x, y, z); stand.add(g); bench.guns.push(g); };
      let v = VIEWS[view] || VIEWS.right;
      const small = name === 'flask' ? 0.34 : 1;
      if (view === 'lineup') {
        add('longshore', 0, 0.42, 0); add('tidebreaker', 0, 0.09, 0); add('hullgate', 0, -0.24, 0); add('flask', 0, -0.2, 0.75);
        v = { from: [-1.9, 0.12, 0.3], to: [0, 0.1, 0.25], fov: 42 };
      } else add(name, 0, 0, 0);
      cam.position.set(...v.from.map((x) => x * small)).add(stand.position);
      ctx.controls.target.set(...(name === 'flask' ? [0, 0.005, 0] : v.to)).add(stand.position);
      cam.fov = v.fov;
      cam.updateProjectionMatrix();
      ctx.controls.update();
      bench.stats = api.stats();
    },
    update(dt) {
      for (const g of bench.guns) {
        if (bench.heat !== null) g.userData.heat.x = bench.heat;
        if (bench.phase !== null) api.poseVent(g, bench.phase);
        if (bench.wedge !== null) api.poseWedge(g, bench.wedge);
        if (bench.spin) g.rotation.y += dt * 0.5;
      }
    },
  };
  window.__bench = bench;
  bench.show(p.get('view') || 'right', p.get('gun') || 'tidebreaker');
  return bench;
}