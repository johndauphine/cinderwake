/**
 * Weapons bench: lab.html?sys=weapons   (add &with=physics,vfx for the range)
 *
 * ?view=   right | left | shoulder | macro | rear | front | top | under | lineup | range
 * ?gun=    tidebreaker (default) | hullgate | deepline | flask | harpoon
 * ?heat=   0..1 holds the heat glow at a level (1 is glowing hot)
 * ?vent=   0..1 holds the louvres open
 * ?wedge=  0..1 extends the splitter wedge
 * ?spin=1  slow turntable
 *
 * `range` puts the gun in a stand-in shooter's hands behind the aim camera, facing a wall and a row of targets. Drive
 * it with __cw.systems.weapons (fire, vent, equip, throwHold, throwRelease) or set __bench.trigger or
 * __bench.vent to true to hold them down.
 * __bench.hits collects what was struck.
 */
import * as THREE from 'three';

// Camera position and target relative to the gun, and field of view.
const VIEWS = {
  right: { from: [-1.02, 0.26, 0.12], to: [0, 0.07, 0.15], fov: 42 },
  left: { from: [1.02, 0.26, 0.12], to: [0, 0.07, 0.15], fov: 42 },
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
  // The bench has nothing behind the gun to aim at, so aim focus would blur the subject.
  ctx.systems.render.setGrade({ dof: 0 });

  const bench = {
    guns: [], hits: [], trigger: false, heat: num('heat'), open: num('vent'), vent: false, wedge: num('wedge'), spin: p.has('spin'),
    /** Swaps the gun and camera without reloading: __bench.show('left', 'hullgate'). */
    show(view, name) {
      stand.clear();
      bench.guns = [];
      if (view === 'range') { range(name); return; }
      const add = (n, x, y, z) => { const g = api.build(n); g.position.set(x, y, z); stand.add(g); bench.guns.push(g); };
      let v = VIEWS[view] || VIEWS.right;
      const small = name === 'flask' ? 0.34 : 1;
      if (view === 'lineup') {
        add('deepline', 0, 0.42, 0); add('tidebreaker', 0, 0.09, 0); add('hullgate', 0, -0.24, 0); add('flask', 0, -0.2, 0.75);
        v = { from: [-1.9, 0.12, 0.3], to: [0, 0.1, 0.25], fov: 42 };
      } else add(name, 0, 0, 0);
      // The Deepline is half as long again, so its profile views step back and centre further forward.
      const side = (view === 'left' || view === 'right') && name === 'deepline';
      cam.position.set(...v.from.map((x) => x * (side ? 1.28 : small))).add(stand.position);
      ctx.controls.target.set(...(name === 'flask' ? [0, 0.005, 0] : side ? [0, 0.07, 0.26] : v.to)).add(stand.position);
      cam.fov = v.fov;
      cam.updateProjectionMatrix();
      if (side) cam.position.z += 0.1;
      ctx.controls.update();
    },
    get stats() { return api.stats(); },
    update(dt) {
      if (bench.trigger) api.fire();
      if (bench.vent) api.vent();
      for (const g of bench.guns) {
        if (bench.open !== null) api.poseVent(g, bench.open);
        if (bench.heat !== null) api.poseHeat(g, bench.heat);
        if (bench.wedge !== null) api.poseWedge(g, bench.wedge);
        if (g.name === 'flask') g.userData.heat.w += dt * 0.03;
        if (bench.spin) g.rotation.y += dt * 0.5;
      }
    },
  };

  let ready = false;
  /** A shooter at the origin facing +Z, crates to shoot at and past, and dummies that take damage. */
  function range(name) {
    if (!ready) {
      ready = true;
      const S = ctx.systems, wall = S.materials.get('basalt'), boxes = [];
      const box = (x, y, z, w, h, d) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall);
        m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
        ctx.scene.add(m);
        const c = { center: m.position.clone(), half: new THREE.Vector3(w / 2, h / 2, d / 2), yaw: 0, surface: 'stone' };
        boxes.push(c); S.physics?.addCollider?.(c);
      };
      box(0, 2, 16, 14, 4, 0.6); box(-2.6, 0.6, 5, 1.6, 1.2, 0.5); box(2.4, 0.6, 7, 1.6, 1.2, 0.5);
      const dummies = [[-1, 8], [0.6, 11], [0.6, 12.5]].map(([x, z]) => {
        const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1.1, 6, 18), S.materials.get('ceramic'));
        mesh.position.set(x, 0.95, z); mesh.castShadow = true;
        ctx.scene.add(mesh);
        const e = { type: 'potter', pos: new THREE.Vector3(x, 0, z), hp: 160, mesh };
        S.physics?.registerHitVolumes?.(e, 2, [{ shape: 'capsule', bone: mesh, a: new THREE.Vector3(0, -0.55, 0), b: new THREE.Vector3(0, 0.55, 0), radius: 0.4, part: 'chest' }]);
        return e;
      });
      if (!S.world) S.world = { colliders: boxes };
      if (!S.enemies) S.enemies = { list: dummies, damage(e, hit) { e.hp -= hit.damage; if (e.hp <= 0) e.mesh.rotation.x = 1.2; } };
      if (!S.player) S.player = { pos: new THREE.Vector3(), hp: 100, aiming: true, recoil() {}, damage(n) { this.hp -= n; } };
      ctx.events.on('hit', (h) => bench.hits.push({ weapon: h.weapon, damage: Math.round(h.damage), hp: Math.round(h.enemy.hp) }));
      ctx.controls.enabled = false;
    }
    stand.position.set(-0.2, 1.38, 0.25);
    api.equip(name);
    api.attach(stand);
    cam.position.set(-0.62, 1.72, -1.05);
    cam.fov = 42;
    cam.lookAt(0, 1.2, 12);
    cam.updateProjectionMatrix();
  }

  window.__bench = bench;
  bench.show(p.get('view') || 'right', p.get('gun') || 'tidebreaker');
  return bench;
}
