/**
 * Render bench: lab.html?sys=render&view=<name>
 *   hall     whole test set against the light (default)
 *   spheres  roughness sweep, metals above dielectrics
 *   floor    grazing view of the wet floor, reflections and their fall-off
 *   shafts   sun through slats, volumetric light
 *   thin     wires and grating for temporal AA
 *   mover    spinning and travelling objects for ghosting
 *   contact  small props close up, contact shadow and AO
 *   sky      towards the sun break;  skyback: away from it
 *   aim      42 degree lens with depth of field
 *   sunside  camera behind the light, front-lit
 * Extra switches: &gpu for pass timings, &pan=<rad/s> to turn the camera, &still to freeze moving objects.
 * window.__lab.check() reads targets back and counts NaN, infinite and negative pixels.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const VIEWS = {
  hall: [[2.2, 1.8, 11], [-0.6, 1.9, -6], 62],
  spheres: [[0.6, 1.5, 4.6], [0.2, 1.0, -1.5], 45],
  floor: [[4.6, 0.7, 8.5], [-2.5, 0.8, -6], 50],
  shafts: [[7.6, 1.7, 3.5], [-6.5, 2.4, -7.5], 58],
  thin: [[5.4, 1.7, 3.2], [7.6, 1.5, -4], 50],
  mover: [[-1.2, 1.7, 5.2], [-5.4, 1.3, -1.0], 50],
  contact: [[-0.2, 1.05, 4.7], [-1.7, 0.25, 2.0], 40],
  sky: [[0, 2, 9], [-6, 8.5, -22], 70],
  skyback: [[0, 2, -4], [7, 9, 22], 70],
  aim: [[1.2, 1.6, 7.2], [-1.2, 1.1, -4], 42],
  sunside: [[-5, 3.2, -9], [1.5, 0.8, 2], 58],
};

/** Tiling height field -> normal and roughness textures, so the bench floor has real puddles and cut stone. */
function stone(rng, repeat, dampness = 1) {
  const n = 512, h = new Float32Array(n * n), wet = new Float32Array(n * n);
  const grid = (cells) => {
    const v = Array.from({ length: cells * cells }, () => rng());
    return (x, y) => {
      const fx = (x / n) * cells, fy = (y / n) * cells, ix = Math.floor(fx), iy = Math.floor(fy);
      const s = (t) => t * t * (3 - 2 * t), u = s(fx - ix), w = s(fy - iy);
      const at = (a, b) => v[(b % cells) * cells + (a % cells)];
      return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - w) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * w;
    };
  };
  const oct = [grid(4), grid(9), grid(23), grid(61), grid(128)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, big = oct[0](x, y) * 0.6 + oct[1](x, y) * 0.4;
    const row = Math.floor(y / 128), gx = Math.abs((((x + row * 64) % 128) - 64)) / 64, gy = Math.abs((y % 128) - 64) / 64;
    const joint = Math.max(0, (Math.max(gx, gy) - 0.95) / 0.05);
    const pit = oct[2](x, y) * 0.35 + oct[3](x, y) * 0.35 + oct[4](x, y) * 0.3;
    const dry = big * 0.6 + pit * 0.4 - joint * 0.5;
    wet[i] = THREE.MathUtils.smoothstep(0.52 - dry, 0, 0.09) * dampness;
    h[i] = Math.max(dry, 0.47 - 0.004) + (dry > 0.47 ? pit * 0.05 : 0);
  }
  const nor = new Uint8Array(n * n * 4), orm = new Uint8Array(n * n * 4), alb = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, at = (a, b) => h[((b + n) % n) * n + ((a + n) % n)];
    const v = new THREE.Vector3((at(x - 1, y) - at(x + 1, y)) * 3.2, (at(x, y - 1) - at(x, y + 1)) * 3.2, 1).normalize();
    nor.set([v.x * 127 + 128, v.y * 127 + 128, v.z * 127 + 128, 255], i * 4);
    const r = THREE.MathUtils.lerp(0.70 + oct[3](x, y) * 0.22, 0.06, wet[i]);
    orm.set([255, r * 255, 0, 255], i * 4);
    const c = (0.62 + oct[2](x, y) * 0.4 + oct[4](x, y) * 0.25) * (1 - wet[i] * 0.42);
    alb.set([88 * c, 97 * c, 102 * c, 255], i * 4);
  }
  const tex = (d, srgb) => {
    const t = new THREE.DataTexture(d, n, n);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { normal: tex(nor), orm: tex(orm), albedo: tex(alb, true) };
}

export async function lab(ctx, api) {
  const { scene, camera, params } = ctx;
  ctx.controls.enabled = false;
  scene.children.filter((o) => o.geometry?.type === 'CircleGeometry').forEach((o) => scene.remove(o));

  const root = new THREE.Group();
  scene.add(root);
  const tex = stone(ctx.rng.fork(3), 7), wallTex = stone(ctx.rng.fork(4), 1.6, 0.4);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    floor: std({ map: tex.albedo, normalMap: tex.normal, roughnessMap: tex.orm, roughness: 1, normalScale: new THREE.Vector2(0.8, 0.8) }),
    wall: std({ color: 0xb4bcc0, map: wallTex.albedo, normalMap: wallTex.normal, roughnessMap: wallTex.orm }),
    iron: std({ color: 0x24272a, roughness: 0.48, metalness: 0.9 }),
    brass: std({ color: 0xa8803f, roughness: 0.3, metalness: 1 }),
    glaze: new THREE.MeshPhysicalMaterial({ color: 0xd9d6c8, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.08 }),
    verdigris: std({ color: 0x4f8a7c, roughness: 0.6, metalness: 0.35 }),
    hot: std({ color: 0x140803, emissive: 0xff5a14, emissiveIntensity: 9, roughness: 0.8 }),
  };
  const add = (geo, mat, x, y, z, parent = root) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));

  const floor = add(new THREE.PlaneGeometry(44, 44), M.floor, 0, 0, 0);
  floor.rotation.x = -Math.PI / 2;

  // Seaward wall with a breach on the left and slatted opening on the right.
  add(box(7, 7, 0.9, 0.08), M.wall, -13.5, 3.5, -11);
  add(box(3.4, 4.2, 0.9, 0.08), M.wall, 0.9, 2.1, -11);
  add(box(8, 1.0, 0.9, 0.08), M.wall, 6.4, 0.5, -11);
  add(box(8, 1.2, 0.9, 0.08), M.wall, 6.4, 5.6, -11);
  for (let i = 0; i < 9; i++) add(box(0.34, 4.2, 0.5, 0.04), M.iron, 3.0 + i * 0.85, 3.0, -11);
  add(box(3, 7, 0.9, 0.08), M.wall, 12, 3.5, -11);

  // Roughness sweep.
  const ball = new THREE.SphereGeometry(0.3, 48, 32);
  for (let i = 0; i < 6; i++) {
    const r = 0.04 + i * 0.17;
    add(ball, std({ color: 0xb08a58, metalness: 1, roughness: r }), -1.9 + i * 0.74, 1.42, -1.6);
    add(ball, std({ color: 0x74302a, metalness: 0, roughness: r }), -1.9 + i * 0.74, 0.62, -1.2);
  }
  add(box(4.7, 0.16, 0.5), M.iron, -0.05, 1.02, -1.65);
  add(box(4.7, 0.3, 0.6), M.wall, -0.05, 0.16, -1.2);
  add(box(0.12, 1.02, 0.12), M.iron, -2.3, 0.51, -1.65);
  add(box(0.12, 1.02, 0.12), M.iron, 2.2, 0.51, -1.65);

  // Hero shapes: glazed urn, brass coil, crates.
  const urn = new THREE.LatheGeometry(new THREE.SplineCurve([[0, 0], [0.34, 0.02], [0.4, 0.1], [0.56, 0.5], [0.58, 0.8], [0.44, 1.15], [0.25, 1.35], [0.24, 1.46], [0.33, 1.55], [0.3, 1.58], [0.2, 1.47]]
    .map(([x, y]) => new THREE.Vector2(x, y))).getPoints(80), 96);
  add(urn, M.glaze, -3.7, 0, -3.4);
  add(new THREE.TorusKnotGeometry(0.42, 0.13, 180, 24, 2, 5), M.brass, 3.9, 0.78, -3.8);
  add(box(1.5, 1.05, 1.0, 0.05), M.verdigris, 5.4, 0.53, -6.0).rotation.y = 0.35;
  add(box(0.8, 0.7, 0.8, 0.05), M.wall, 5.3, 1.41, -6.0).rotation.y = -0.2;

  // Furnace mouth.
  add(box(1.9, 2.4, 1.2, 0.08), M.wall, -7.6, 1.2, -5.2);
  add(box(1.05, 0.95, 0.1, 0.05), M.hot, -7.6, 0.95, -4.62);
  for (let i = 0; i < 4; i++) add(box(0.07, 1.08, 0.08, 0.02), M.iron, -7.99 + i * 0.26, 0.95, -4.5);
  const fire = new THREE.PointLight(0xff6a22, 34, 12, 2);
  fire.position.set(-7.6, 1.0, -3.9);
  root.add(fire);
  api.addVolume?.({ position: fire.position, color: 0xff6a22, intensity: 5, radius: 4.5 });

  // Thin geometry.
  const wire = new THREE.CylinderGeometry(0.008, 0.008, 5, 6);
  for (let i = 0; i < 12; i++) { const w = add(wire, M.iron, 7.4 + i * 0.16, 2.0, -4.2 + i * 0.09); w.rotation.z = 0.10 + i * 0.05; }
  const bars = new THREE.InstancedMesh(box(0.02, 1.4, 0.03, 0.006), M.iron, 40);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 40; i++) bars.setMatrixAt(i, m4.makeTranslation(5.9 + i * 0.075, 0.75, -2.7));
  bars.castShadow = bars.receiveShadow = true;
  root.add(bars);

  // Small props for contact shadow.
  const bolt = new THREE.CylinderGeometry(0.07, 0.07, 0.05, 6), pipe = new THREE.CylinderGeometry(0.05, 0.05, 0.9, 20);
  for (let i = 0; i < 14; i++) {
    const b = add(bolt, i % 3 ? M.brass : M.iron, -2.7 + ctx.rng.range(0, 2.2), 0.026, 1.3 + ctx.rng.range(0, 1.6));
    b.rotation.y = i;
  }
  const lying = add(pipe, M.verdigris, -1.5, 0.05, 2.5); lying.rotation.set(Math.PI / 2, 0, 0.7);
  add(box(0.42, 0.3, 0.3, 0.03), M.wall, -2.3, 0.15, 2.5).rotation.y = 0.5;

  // Moving things: a rotor, a shuttle, a skinned-free swinging arm.
  const rotor = new THREE.Group(); rotor.position.set(-5.2, 1.5, -1.6); root.add(rotor);
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 24).rotateX(Math.PI / 2), M.brass, 0, 0, 0, rotor);
  for (let i = 0; i < 4; i++) { const b = add(box(1.0, 0.14, 0.05), M.iron, 0, 0, 0, rotor); b.geometry.translate(0.58, 0, 0); b.rotation.z = (i * Math.PI) / 2; }
  add(box(0.14, 1.5, 0.14), M.iron, -5.2, 0.75, -1.85);
  const shuttle = add(new THREE.CapsuleGeometry(0.22, 0.9, 8, 24), M.glaze, -4, 0.75, 0.6);

  // Transparent surfaces: smoked glass and an additive soft particle that uses the documented hooks.
  const glass = add(box(0.9, 1.3, 0.04, 0.02), new THREE.MeshPhysicalMaterial({ color: 0x8a5a22, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }), 2.7, 0.9, 0.4);
  glass.castShadow = false;
  const puff = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; varying vec3 vP; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 p=viewMatrix*w; vP=p.xyz; gl_Position=projectionMatrix*p; }',
    fragmentShader: '#include <cw_scene>\nvarying vec2 vUv; varying vec3 vP; varying vec3 vW; void main(){ vec2 c=vUv*2.-1.; float a=max(0.,1.-dot(c,c)); a*=a*cwSoft(-vP.z,.5); gl_FragColor=vec4(cwApplyFog(vec3(1.6,.42,.09),vW,1.,1.)*a,1.); }',
  }));
  puff.position.set(-6.6, 0.5, -3.4);
  root.add(puff);

  const name = VIEWS[params.get('view')] ? params.get('view') : 'hall';
  const target = new THREE.Vector3();
  function look(key) {
    const [p, t, fov] = VIEWS[key];
    camera.position.fromArray(p); target.fromArray(t); camera.lookAt(target);
    camera.fov = fov; camera.updateProjectionMatrix();
    api.cut?.();
  }
  look(name);
  const pan = Number(params.get('pan')) || 0, still = params.has('still');

  function check() {
    const out = {}, { renderer } = ctx, half = THREE.DataUtils.fromHalfFloat;
    const read = (label, rt) => {
      const { width: w, height: h } = rt, buf = new Uint16Array(w * h * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
      let bad = 0, neg = 0, max = 0, sum = 0;
      for (let i = 0; i < buf.length; i++) {
        if (i % 4 === 3) continue;
        const v = half(buf[i]);
        if (!Number.isFinite(v)) bad++; else { if (v < 0) neg++; if (v > max) max = v; sum += v; }
      }
      out[label] = { bad, neg, max: +max.toFixed(2), mean: +(sum / (w * h * 3)).toFixed(4) };
    };
    const T = api.targets;
    read('hdr', T.hdr); read('hist0', T.hist[0]); read('hist1', T.hist[1]); read('vol', T.vol[0]); read('screen', T.screen); read('bloom', T.up[0]);
    renderer.setRenderTarget(null);
    return out;
  }
  window.__lab = { look, check, views: Object.keys(VIEWS), stats: () => ({ gpu: { ...api.stats.gpu }, calls: ctx.renderer.info.render.calls, tris: ctx.renderer.info.render.triangles, programs: ctx.renderer.info.programs.length }) };

  let t = 0;
  return {
    update(dt) {
      if (!still) t += dt;
      rotor.rotation.z = t * 3.2;
      shuttle.position.x = -4.1 + Math.sin(t * 1.7) * 1.5;
      if (pan) camera.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP, pan * dt);
    },
  };
}
