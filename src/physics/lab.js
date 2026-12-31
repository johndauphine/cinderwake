/**
 * Physics bench: lab.html?sys=physics&view=<name>
 *   pyramid   55 blocks, a heavy ball hits them after 2 s
 *   rubble    260 chunks poured into a pit, then a blast
 *   ragdoll   three mannequins shot at the top of a stair   (&one=1 for a single one, &pose=aim|run|stand)
 *   capsule   obstacle course: steps, stairs, ramps, a corner, a crowd; amber trail shows the path of the feet
 *   raycast   fan of rays over boxes, ramps and a mannequin's hit volumes, with normals
 *   rope      chain, hose and slack cable, with a moving end and a passing ball
 *   test      runs selftest.js and lists the result; also in window.__TEST
 *
 * Frame sequences: `await __sheet({ frames: 12, every: 5, cols: 4, skip: 0 })` pauses the loop, steps the simulation
 * and covers the page with a contact sheet, so one capture shows motion over time.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createDummy, POSES } from './dummy.js';
import { runSelfTest } from './selftest.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);

export async function lab(ctx, api) {
  const view = ctx.params.get('view') || 'pyramid';
  const { scene, camera, controls } = ctx;
  const mat = (color, roughness = 0.75, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const mats = { stone: mat(0x69716f, 0.85), dark: mat(0x3c4446, 0.8), metal: mat(0x8d7a4e, 0.4, 0.8), clay: mat(0xcfcab9, 0.45) };
  // Judge motion in flat, even light. The game's renderer blends frames over time, which smears stepped sequences;
  // add &full=1 to see the bench through it.
  if (!ctx.params.has('full')) {
    for (const o of scene.children) if (o !== camera) o.visible = false;
    const sky = new THREE.Color(0x71818a);
    camera.fov = 42;
    const key = new THREE.DirectionalLight(0xffe6cf, 3.2);
    key.position.set(4, 9, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 30 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64), mat(0x4a5558, 0.9));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0.002;
    ground.receiveShadow = true;
    scene.add(key, new THREE.HemisphereLight(0xcfe0e6, 0x4a4540, 1.6), ground);
    const r = ctx.renderer;
    ctx.systems.render.render = () => {
      r.setRenderTarget(null);
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1;
      r.autoClear = r.shadowMap.enabled = r.shadowMap.autoUpdate = true;
      scene.background = sky;
      scene.fog = null;
      r.render(scene, camera);
    };
  }
  const look = (px, py, pz, tx, ty, tz) => { camera.position.set(px, py, pz); controls.target.set(tx, ty, tz); controls.update(); };

  const block = (x, y, z, hx, hy, hz, yaw = 0, m = mats.stone) => {
    api.addCollider({ type: 'box', center: v(x, y, z), half: v(hx, hy, hz), yaw, surface: 'stone' });
    const o = new THREE.Mesh(new RoundedBoxGeometry(hx * 2, hy * 2, hz * 2, 3, Math.min(0.02, hx, hy, hz)), m);
    o.position.set(x, y, z);
    o.rotation.y = yaw;
    o.castShadow = o.receiveShadow = true;
    scene.add(o);
    return o;
  };
  const ramp = (x, y, z, hx, hy, hz, yaw, rise = hy * 2) => {
    api.addCollider({ type: 'ramp', center: v(x, y, z), half: v(hx, hy, hz), yaw, rise, surface: 'stone' });
    const lo = hy - rise, s = new THREE.Shape([[-hz, -hy], [hz, -hy], [hz, hy], [-hz, lo]].map((p) => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(s, { depth: hx * 2, bevelEnabled: false }).translate(0, 0, -hx).rotateY(-Math.PI / 2);
    const o = new THREE.Mesh(g, mats.stone);
    o.position.set(x, y, z);
    o.rotation.y = yaw;
    o.castShadow = o.receiveShadow = true;
    scene.add(o);
  };
  const prop = (o, mesh) => { mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); return api.addBody({ mesh, ...o }); };
  const timers = [];
  let clock = 0, tick = null;
  const after = (t, fn) => timers.push({ t, fn });

  const VIEWS = {
    pyramid() {
      look(3.4, 2.2, 6.2, 0, 1.3, 0);
      const g = new RoundedBoxGeometry(0.5, 0.5, 0.5, 3, 0.025);
      for (let r = 0; r < 10; r++) {
        for (let i = 0; i < 10 - r; i++) {
          prop({ shape: { type: 'box', half: v(0.25, 0.25, 0.25) }, mass: 20, surface: 'stone', pos: v((i - (9 - r) / 2) * 0.52, 0.25 + r * 0.5, 0) }, new THREE.Mesh(g, (r + i) % 3 ? mats.stone : mats.clay));
        }
      }
      after(2, () => prop({ shape: { type: 'sphere', radius: 0.35 }, mass: 140, surface: 'metal', pos: v(-1.2, 1.6, 7), vel: v(1.4, 2, -13) }, new THREE.Mesh(new THREE.SphereGeometry(0.35, 40, 24), mats.metal)));
    },

    rubble() {
      look(4.6, 3.6, 5.6, 0, 0.5, 0);
      for (const [x, z, hx, hz] of [[0, -2.2, 2.4, 0.2], [0, 2.2, 2.4, 0.2], [-2.2, 0, 0.2, 2], [2.2, 0, 0.2, 2]]) block(x, 0.3, z, hx, 0.3, hz, 0, mats.dark);
      ramp(0.4, 0.35, -0.3, 0.7, 0.35, 0.9, 0.6);
      const geos = Array.from({ length: 6 }, () => {
        const p = [];
        for (let k = 0; k < 14; k++) p.push(v(ctx.rng.range(-1, 1), ctx.rng.range(-0.8, 0.8), ctx.rng.range(-1, 1)).normalize().multiply(v(1, 0.75, 0.85)));
        return hull(p);
      });
      let n = 0;
      tick = () => {
        for (let k = 0; k < 2 && n < 260; k++, n++) {
          const s = ctx.rng.range(0.07, 0.24), scale = v(s, s, s), geometry = geos[n % 6];
          const m = new THREE.Mesh(geometry, n % 4 ? mats.stone : mats.clay);
          m.scale.copy(scale);
          prop({
            shape: { type: 'convex', geometry }, scale, mass: 2400 * s * s * s * 3, surface: 'stone',
            pos: v(ctx.rng.range(-0.7, 0.7), 4.5, ctx.rng.range(-0.7, 0.7)), vel: v(0, -3, 0), angVel: v(ctx.rng.range(-5, 5), ctx.rng.range(-5, 5), ctx.rng.range(-5, 5)),
          }, m);
        }
      };
      after(6, () => api.explode(v(0.2, 0.1, 0.4), 4, 900));
    },

    ragdoll() {
      const one = ctx.params.has('one');
      look(one ? 4.2 : 5.4, 2.3, one ? 3.4 : 5, 0, 0.7, -0.4);
      for (let i = 0; i < 7; i++) block(0, 0.1 * (i + 1), -0.3 * i, 2.4, 0.1 * (i + 1), 0.15);
      block(0, 0.7, -3.45, 2.4, 0.7, 1.5);
      const poses = ctx.params.has('pose') ? [ctx.params.get('pose')] : ['aim', 'run', 'stand'];
      (one ? [0] : [-1.3, 0, 1.3]).forEach((x, i) => {
        const rig = createDummy({ pose: POSES[poses[i % poses.length]], color: [0xcfcab9, 0x9fb8a6, 0xa8803f][i] });
        rig.root.position.set(x, 1.4, -2.15);
        scene.add(rig.root);
        const push = [v(40, 20, 260), v(-60, 60, 330), v(20, 30, 210)][i];
        after(0.25 + i * 0.12, () => api.ragdoll(rig, { impulse: push, point: v(x + 0.05, 2.75, -2.1), velocity: v(0, 0, i === 1 ? 2 : 0.5) }));
      });
    },

    capsule() {
      look(1.5, 7.5, 9.5, 0.5, 0.3, 0);
      block(-6.2, 0.06, 2, 0.5, 0.06, 1); block(-4.6, 0.12, 2, 0.5, 0.12, 1); block(-3, 0.17, 2, 0.5, 0.17, 1);
      for (let i = 0; i < 6; i++) block(-0.6 + i * 0.3, 0.1 * (i + 1), 2, 0.15, 0.1 * (i + 1), 1);
      block(2.1, 0.6, 2, 0.75, 0.6, 1);
      ramp(4.35, 0.6, 2, 1, 0.6, 1.5, -Math.PI / 2);
      block(7.5, 0.75, 0, 0.2, 0.75, 4); block(6.4, 0.75, -2.6, 1.4, 0.75, 0.2, 0.45);
      block(3, 0.75, -1.2, 0.3, 0.75, 0.3, 0.6); block(1, 0.25, -2.4, 1.2, 0.25, 0.4, 0.3);
      const route = [[6.6, 2], [6.6, -1.4], [3, -1.3], [-1.5, -2.4], [-5.5, -2.2], [-7.5, 0.6], [-7.5, 2]];
      const geo = new THREE.CapsuleGeometry(0.38, 1.9 - 0.76, 8, 24).translate(0, 0.95, 0);
      const mk = (pos, m) => { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; scene.add(mesh); return { pos, mesh, vel: v(0, 0, 0), leg: 0 }; };
      const hero = mk(v(-7.5, 0, 2), mats.metal), crowd = [v(-3.4, 0, -2.3), v(-4.2, 0, -2.6), v(-3.9, 0, -1.7)].map((p) => mk(p, mats.dark));
      const trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffa040 })), pts = [];
      trail.frustumCulled = false;
      scene.add(trail);
      for (let i = 0; i < 40; i++) {
        const s = ctx.rng.range(0.05, 0.11);
        prop({ shape: { type: 'box', half: v(s, s, s) }, mass: 3, pos: v(ctx.rng.range(0.5, 5), s, ctx.rng.range(-1.6, -0.2)) }, new THREE.Mesh(new RoundedBoxGeometry(2 * s, 2 * s, 2 * s, 2, 0.01), mats.clay));
      }
      window.__path = { pts, stuck: 0 };
      tick = (dt) => {
        for (const c of [hero, ...crowd]) {
          let dx = 0, dz = 0;
          if (c === hero) {
            const [x, z] = route[c.leg];
            dx = x - c.pos.x; dz = z - c.pos.z;
            const l = Math.hypot(dx, dz);
            if (l < 0.3) c.leg = (c.leg + 1) % route.length;
            dx *= 3.4 / l; dz *= 3.4 / l;
          }
          c.vel.x = dx; c.vel.z = dz;
          c.vel.y -= 13 * dt;
          api.moveCapsule(c, c.vel, dt);
          c.mesh.position.copy(c.pos);
          c.mesh.position.y += c.stepOffset;
        }
        if (pts.length < 1200) pts.push(v(hero.pos.x, hero.pos.y + hero.stepOffset + 0.04, hero.pos.z));
        trail.geometry.dispose();
        trail.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      };
    },

    raycast() {
      look(5, 4.4, 6.5, 0, 0.8, -1.5);
      block(-2.6, 0.7, -3, 0.7, 0.7, 0.4, 0.5); block(-0.6, 0.4, -3.6, 0.5, 0.4, 0.5, 0.2, mats.dark);
      ramp(1.6, 0.6, -3.4, 0.8, 0.6, 1, 2.6, 0.9);
      const rig = createDummy({ pose: POSES.aim });
      rig.root.position.set(0.6, 0, -1.6);
      scene.add(rig.root);
      rig.root.updateMatrixWorld(true);
      const { bones: b } = rig, y = (h) => v(0, h, 0);
      api.registerHitVolumes(rig, api.MASK.ENEMY, [
        { shape: 'box', bone: b.chest, center: v(0, 0.1, 0), half: v(0.21, 0.18, 0.14), part: 'chest' },
        { shape: 'sphere', bone: b.head, center: v(0, 0.13, 0.01), radius: 0.14, part: 'head' },
        { shape: 'capsule', bone: b.hips, a: v(-0.08, 0, 0), b: v(0.08, 0, 0), radius: 0.12, part: 'hips' },
        ...['L', 'R'].flatMap((s) => [
          { shape: 'capsule', bone: b[`upperLeg${s}`], a: y(0), b: y(-0.45), radius: 0.09, part: 'leg' }, { shape: 'capsule', bone: b[`lowerLeg${s}`], a: y(0), b: y(-0.44), radius: 0.07, part: 'leg' },
          { shape: 'capsule', bone: b[`upperArm${s}`], a: y(0), b: y(-0.31), radius: 0.07, part: 'arm' }, { shape: 'capsule', bone: b[`lowerArm${s}`], a: y(0), b: y(-0.4), radius: 0.055, part: 'arm' }])]);
      prop({ shape: { type: 'box', half: v(0.3, 0.3, 0.3) }, mass: 10, pos: v(-1.1, 0.3, -1.2), quat: new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), 0.6) }, new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.6, 0.6, 3, 0.02), mats.clay));
      const seg = [], col = [], color = { 1: [0.4, 0.75, 0.9], 2: [1, 0.45, 0.15], 8: [1, 0.85, 0.4] }, from = v(0.2, 1.5, 3), counts = {};
      after(0.3, () => {
        for (let j = 0; j < 13; j++) {
          for (let i = 0; i < 41; i++) {
            const h = api.raycast(from, v((i - 20) * 0.042, -0.03 - (12 - j) * 0.026, -1), 30);
            if (!h) continue;
            counts[h.part || h.surface] = (counts[h.part || h.surface] || 0) + 1;
            const c = color[h.mask], e = h.point.clone().addScaledVector(h.normal, 0.14);
            seg.push(h.point, e); col.push(...c, ...c);
            if (j % 6 === 0 && i % 5 === 0) { seg.push(from, h.point); col.push(0.1, 0.14, 0.16, ...c); }
          }
        }
        const g = new THREE.BufferGeometry().setFromPoints(seg);
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true })));
        window.__rays = counts;
      });
    },

    rope() {
      look(3.6, 2, 4.6, 0, 1.4, 0);
      block(0.9, 0.4, 0.1, 0.45, 0.4, 0.45, 0.3);
      const line = (a, b, n, sag = 0) => Array.from({ length: n }, (_, i) => a.clone().lerp(b, i / (n - 1)).add(v(0, -sag * Math.sin((Math.PI * i) / (n - 1)), 0)));
      const tube = (r, m) => {
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        scene.add(mesh);
        return (pts) => { mesh.geometry.dispose(); mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 3, r, 10); };
      };
      const links = new THREE.InstancedMesh(new THREE.TorusGeometry(0.045, 0.014, 10, 20).scale(1, 1.5, 1), mats.metal, 25), o = new THREE.Object3D();
      links.castShadow = true;
      links.frustumCulled = false;
      scene.add(links);
      const chain = api.addRope({
        points: line(v(-1.4, 3, 0), v(0.6, 2.9, 0), 26), radius: 0.04, pinned: [0],
        onUpdate(p) {
          for (let i = 0; i < 25; i++) {
            o.position.copy(p[i]).lerp(p[i + 1], 0.5);
            o.quaternion.setFromUnitVectors(v(0, 1, 0), p[i + 1].clone().sub(p[i]).normalize());
            o.rotateY(i % 2 ? Math.PI / 2 : 0);
            o.updateMatrix();
            links.setMatrixAt(i, o.matrix);
          }
          links.instanceMatrix.needsUpdate = true;
        },
      });
      const arm = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 12), mats.dark);
      arm.position.set(1.6, 2, 0.6);
      scene.add(arm);
      api.addRope({ points: line(v(0.2, 1.7, -0.5), v(1.6, 2, 0.6), 22, 0.9), radius: 0.045, pinned: [0, { index: -1, object: arm }], stiffness: 0.35, onUpdate: tube(0.045, mats.dark) });
      const cable = api.addRope({ points: line(v(-2.6, 2.5, -1.2), v(2.6, 2.6, -1.2), 34, 0.7), radius: 0.02, pinned: [0, -1], onUpdate: tube(0.02, mats.dark) });
      after(4, () => { chain.applyImpulse(v(3, 1, 3), chain.points[18], 0.6); cable.unpin(-1); });
      tick = () => { arm.position.x = 1.6 + 0.5 * Math.sin(clock * 1.6); };
    },

    test() {
      look(3, 2, 4, 0, 1, 0);
      const r = (window.__TEST = runSelfTest());
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;inset:0;padding:22px 30px;background:#0d1214;font:14px/1.45 Consolas,monospace;columns:2;column-gap:36px;overflow:hidden';
      const row = (text, color, bold) => { const p = document.createElement('div'); p.textContent = text; p.style.cssText = `color:${color};break-inside:avoid;${bold ? 'font-weight:700;margin-top:8px' : ''}`; el.append(p); };
      row(`${r.pass} passed, ${r.fail} failed`, r.ok ? '#9fd8a8' : '#ff8a5c', true);
      let last = '';
      for (const c of r.checks) {
        if (c.name !== last) row((last = c.name), '#d9d6c8', true);
        row(`${c.good ? 'ok  ' : 'FAIL'} ${c.text}`, c.good ? '#7f9a94' : '#ff8a5c');
      }
      ctx.ui.append(el);
    },
  };
  if (!VIEWS[view]) console.error(`physics lab: unknown view ${view}; have ${Object.keys(VIEWS).join(', ')}`);
  (VIEWS[view] || VIEWS.pyramid)();

  window.__sheet = ({ frames = 12, every = 5, cols = 4, skip = 0 } = {}) => {
    ctx.loop.paused = true;
    if (skip) ctx.loop.step(skip);
    const sheet = document.createElement('canvas'), rows = Math.ceil(frames / cols), w = innerWidth / cols, h = innerHeight / rows;
    sheet.width = innerWidth; sheet.height = innerHeight;
    sheet.style.cssText = 'position:fixed;inset:0;z-index:9;background:#000';
    const c = sheet.getContext('2d'), src = ctx.canvas, a = w / h, sw = Math.min(src.width, src.height * a), sh = sw / a;
    c.font = '15px Consolas,monospace';
    for (let i = 0; i < frames; i++) {
      ctx.loop.step(every);
      const x = (i % cols) * w, y = Math.floor(i / cols) * h;
      c.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, x + 1, y + 1, w - 2, h - 2);
      c.fillStyle = '#ffd9a0';
      c.fillText(`${((skip + (i + 1) * every) / 60).toFixed(2)} s`, x + 10, y + 22);
    }
    document.querySelectorAll('.sheet').forEach((e) => e.remove());
    sheet.className = 'sheet';
    ctx.ui.append(sheet);
  };
  if (ctx.params.has('hold')) setTimeout(() => { ctx.loop.paused = true; });   // start frozen, for __sheet from time 0

  return {
    // Runs on the fixed step count implied by dt, so that sheets are repeatable.
    update(dt) {
      if (!dt) return;
      clock += dt;
      tick?.(dt);
      for (const e of timers) if (!e.done && clock >= e.t) { e.done = true; e.fn(); }
    },
  };
}

/** Faceted convex hull, brute force: fine for the dozen points of a chunk. */
function hull(points) {
  const out = [], n = v(0, 0, 0), e = v(0, 0, 0), N = points.length;
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) for (let k = j + 1; k < N; k++) {
    n.subVectors(points[j], points[i]).cross(e.subVectors(points[k], points[i]));
    let plus = 0, minus = 0;
    for (let m = 0; m < N; m++) if (m !== i && m !== j && m !== k) { if (n.dot(e.subVectors(points[m], points[i])) > 0) plus++; else minus++; }
    if (!plus) out.push(points[i], points[j], points[k]);
    else if (!minus) out.push(points[i], points[k], points[j]);
  }
  const g = new THREE.BufferGeometry().setFromPoints(out);
  g.computeVertexNormals();
  return g;
}
