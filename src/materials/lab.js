/**
 * Material bench: lab.html?sys=materials&view=<view>[&opts={"wear":0.8}]
 *
 * Views:
 *   overview          every material on a sphere
 *   <name>            sphere, bevelled block and 6 m wall, seen from the front
 *   <name>.graze      along the wall at a low angle, where tiling and weak normals show
 *   <name>.close      the block from 0.7 m
 *   <name>.floor      the material laid flat, 24 m, seen from standing height
 *   grate, instanced, skinned   cut-out shadows, an instanced field, a bending skinned bar
 *   flat              every material on geometry without normals, which three compiles as flat shaded
 * From a console or capture step: __lab.go('blackIron.graze', { wear: 0.9 }).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** UVs in metres from the dominant axis, the convention used by the world geometry. */
function metreUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    const a = x > y && x > z ? [p.getZ(i), p.getY(i)] : y > z ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    uv.set(a, i * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export async function lab(ctx, api) {
  const { scene, camera, controls } = ctx;
  const shell = Object.keys(await import('./recipes.js').then((m) => m.RECIPES));
  const mesh = (g, x, y, z, parent) => {
    const m = new THREE.Mesh(metreUV(g));
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const bay = new THREE.Group(), grid = new THREE.Group(), flat = new THREE.Group(), extra = new THREE.Group();
  const root = new THREE.Group();
  root.rotation.y = Math.PI; // the sun stands at -Z, so the bench faces it
  root.add(bay, grid, extra);
  scene.add(root, flat);
  const parts = [
    mesh(new RoundedBoxGeometry(6, 3.2, 0.4, 3, 0.03), 0, 1.6, -1.4, bay),
    mesh(new THREE.SphereGeometry(0.6, 96, 64), -0.95, 0.62, 0.2, bay),
    mesh(new RoundedBoxGeometry(1, 1, 1, 4, 0.022), 0.75, 0.5, 0.2, bay),
  ];
  parts[2].rotation.y = 0.5;
  // The rope needs a real rope, and pipes are what the copper is mostly used on.
  const tube = new THREE.CylinderGeometry(0.11, 0.11, 2.6, 40, 1);
  tube.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? 2.6 : 0.691); });
  const pipe = new THREE.Mesh(tube);
  pipe.position.set(1.95, 1.3, -0.3);
  pipe.castShadow = pipe.receiveShadow = true;
  bay.add(pipe);
  parts.push(pipe);
  const slab = mesh(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2), 0, 0.02, 0, flat);

  shell.forEach((n, i) => {
    const m = mesh(new THREE.SphereGeometry(0.46, 64, 48), ((i % 7) - 3) * 1.12, 3.9 - Math.floor(i / 7) * 1.08, 0, grid);
    m.material = api.get(n, n === 'gantryGrate' ? { map: 'object' } : n.startsWith('ceramic') ? { heat: i % 2 ? 0.75 : 0 } : {});
  });

  const bare = new THREE.Group(), bareGeo = metreUV(new THREE.IcosahedronGeometry(0.46, 2));
  bareGeo.deleteAttribute('normal');
  // Own copies: three keeps one program per material, so a material must not mix geometry with and without normals.
  [...shell.map((n) => api.get(n, { unique: true })), api.applyWet(new THREE.MeshStandardMaterial({ color: 0x777777 }))].forEach((mat, i) => {
    const m = new THREE.Mesh(bareGeo, mat);
    m.position.set(((i % 7) - 3) * 1.12, 3.9 - Math.floor(i / 7) * 1.08, 0);
    bare.add(m);
  });

  const inst = new THREE.InstancedMesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 3, 0.015), api.get('basaltBlock', { map: 'object' }), 24);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), rng = ctx.rng.fork(3);
  for (let i = 0; i < 24; i++) {
    Q.setFromEuler(new THREE.Euler(0, rng() * 6, 0));
    const s = rng.range(0.7, 1.5);
    inst.setMatrixAt(i, M.compose(new THREE.Vector3(((i % 8) - 3.5) * 0.85, s * 0.25, -Math.floor(i / 8) * 0.9), Q, new THREE.Vector3(s, s, s)));
  }
  inst.castShadow = inst.receiveShadow = true;

  const barGeo = new THREE.CylinderGeometry(0.22, 0.22, 2, 32, 24).translate(0, 1, 0), n = barGeo.attributes.position.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const w = THREE.MathUtils.smoothstep(barGeo.attributes.position.getY(i), 0.6, 1.4); si.set([0, 1, 0, 0], i * 4); sw.set([1 - w, w, 0, 0], i * 4); }
  barGeo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  barGeo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  const b0 = new THREE.Bone(), b1 = new THREE.Bone();
  b1.position.y = 1;
  b0.add(b1);
  const bar = new THREE.SkinnedMesh(barGeo, api.get('suitPlate'));
  bar.add(b0);
  bar.bind(new THREE.Skeleton([b0, b1]));
  bar.castShadow = true;

  const deck = mesh(new RoundedBoxGeometry(6, 0.04, 6, 1, 0.004), 0, 1.9, -1, new THREE.Group());

  const look = (p, t, fov = 45, turn = -1) => {
    camera.position.set(p[0] * turn, p[1], p[2] * turn); controls.target.set(t[0] * turn, t[1], t[2] * turn);
    camera.fov = fov; camera.updateProjectionMatrix(); controls.update();
  };

  function go(view, opts = {}) {
    const [name, cam] = view.split('.');
    bay.visible = grid.visible = flat.visible = false;
    extra.clear();
    if (view === 'overview') { grid.visible = true; look([0, 2.3, 7.4], [0, 2.2, 0], 40); return view; }
    if (view === 'flat') { extra.add(bare); look([0, 2.3, 7.4], [0, 2.2, 0], 40); return view; }
    if (view === 'instanced') { extra.add(inst); look([1.6, 1.5, 3.4], [0, 0.3, -0.6]); return view; }
    if (view === 'skinned') { extra.add(bar); look([1.4, 1.3, 2.6], [0, 0.9, 0]); return view; }
    if (view === 'grate') { deck.material = api.get('gantryGrate', opts); extra.add(deck); look([1.7, 2.75, 2.7], [0.2, 1.3, 0.6]); return view; }
    const mat = api.get(name, opts);
    if (cam === 'floor') { flat.visible = true; slab.material = mat; look([0, 1.7, 9], [0, 0.4, 2], 60, 1); return view; }
    bay.visible = true;
    for (const m of parts) m.material = mat;
    if (cam === 'graze') look([-3.3, 1.6, -0.55], [2.6, 1.35, -1.28], 58);
    else if (cam === 'close') look([1.05, 1.05, 1.35], [0.7, 0.78, 0.4], 42);
    else look([0.35, 1.75, 4.9], [0.1, 1.15, -0.6], 45);
    return view;
  }

  window.__lab = { go, api, names: shell };
  let opts = {};
  try { opts = JSON.parse(ctx.params.get('opts') || '{}'); } catch { console.warn('lab: opts is not valid JSON'); }
  go(ctx.params.get('view') || 'basaltBlock', opts);

  return { update() { if (bar.parent) b1.rotation.z = Math.sin(ctx.time.t) * 0.9; } };
}
