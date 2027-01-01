/**
 * World bench: lab.html?sys=world&view=<name>
 *   start      gameplay eye behind playerStart (the key frame)   vista      wide, from the foundry doors
 *   crucible   landmark, three quarter                           sluiceW    west sluice and terrace end
 *   channel    flooded lane from the bridge                      quay       east quay and kiln
 *   terrace    along the raised deck                             kiln       north kiln mouth
 *   breach     sea wall and skyline                              back       south wall and doors, from the crucible
 *   sluice     close on the west gate and its water
 *   roof       looking up at trusses and crane                   floor      grazing view of the paving
 *   props      knee-high look along the cover                    overhead   high corner
 *   nav        debug: walkable grid, colliders, covers, spawns, forts (also ?nav=1 on any view)
 * window.__worldCheck holds the measured layout checks.
 */
import * as THREE from 'three';

const VIEWS = {
  start: [[1.9, 1.95, 19], [0.6, 2.2, 0], 62], vista: [[3, 2.6, 21], [-2, 3.2, -24], 58], crucible: [[9, 1.7, 9], [0, 2.2, 0], 50],
  sluiceW: [[-17, 1.8, 2], [-29, 3, -9], 55], channel: [[23.4, 1.7, 0.4], [24.4, -0.6, -24], 62], quay: [[21, 1.8, 11], [31, 2, 0], 60],
  terrace: [[-26.2, 4.2, 15.6], [-28.6, 3.2, -6], 62], kiln: [[-17.6, 1.7, -14.6], [-20.8, 2.5, -24], 58], breach: [[2, 1.9, -15], [2.6, 2.4, -40], 60],
  back: [[-5.4, 1.8, 4.6], [1, 3.4, 24], 62], roof: [[4, 1.6, 12], [-6, 10.5, -10], 66], floor: [[-3.6, 0.5, 9.6], [6, 0.1, 15], 50],
  props: [[7.4, 1.15, 15.4], [2.6, 0.6, 12.6], 50], sluice: [[-23.6, 1.7, -14.4], [-32, 1.9, -10.4], 58], overhead: [[26, 15, 21], [-3, 0, -3], 55], nav: [[0, 62, 0.1], [0, 0, 0], 50],
};

function overlay(ctx, api) {
  const g = new THREE.Group(), v = new THREE.Vector3(), line = (pts, color) => {
    const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true }));
    l.renderOrder = 50; g.add(l);
  };
  const { nav } = api, cells = [];
  for (let i = 0; i < nav.nx * nav.nz; i++) {
    const x = nav.x0 + (i % nav.nx) * nav.cell, z = nav.z0 + Math.floor(i / nav.nx) * nav.cell;
    if (nav.isWalkable(x, z)) cells.push([x, nav.height[i], z, nav.clear[i]]);
  }
  const grid = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthTest: false }), cells.length);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  cells.forEach(([x, y, z, k], i) => { grid.setMatrixAt(i, m.makeTranslation(x, y + 0.05, z)); grid.setColorAt(i, c.setHSL(0.33 * Math.min(1, k / 2), 0.9, 0.4)); });
  grid.renderOrder = 40; g.add(grid);
  const E = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  const solid = [], soft = [];
  for (const b of api.colliders) {
    if (b.ground && b.type === 'box') continue;
    const q = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(i & 1 ? b.half.x : -b.half.x, i & 2 ? b.half.y : -b.half.y, i & 4 ? b.half.z : -b.half.z).applyAxisAngle(v.set(0, 1, 0), b.yaw).add(b.center));
    for (const [i, j] of E) (b.bullets === false ? soft : solid).push(q[i], q[j]);
  }
  line(solid, 0xffffff); line(soft, 0x66aaff);
  const low = [], high = [], up = new THREE.Vector3(0, 0.3, 0);
  for (const k of api.covers) {
    const mid = k.a.clone().lerp(k.b, 0.5).add(up), t = k.height === 'low' ? low : high;
    t.push(k.a.clone().add(up), k.b.clone().add(up), mid, mid.clone().addScaledVector(k.normal, 0.6));
  }
  line(low, 0xffe040); line(high, 0xff50ff);
  const sp = [];
  for (const s of api.spawns) sp.push(s.pos, s.pos.clone().setY(s.pos.y + 5), s.pos.clone().setY(s.pos.y + 0.4), s.pos.clone().addScaledVector(s.dir, 3).setY(s.pos.y + 0.4));
  line(sp, 0xff3010);
  const ft = [];
  for (const s of api.fortSpots) { const d = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw)), r = new THREE.Vector3(d.z, 0, -d.x), p = s.pos.clone().add(up); ft.push(p.clone().addScaledVector(r, 1), p.clone().addScaledVector(r, -1), p, p.clone().addScaledVector(d, 1.2)); }
  line(ft, 0x30ffd0);
  ctx.scene.add(g);
}

/** Checks the brief's numbers instead of trusting the drawing. */
function check(api) {
  const { nav, covers, spawns, fortSpots, playerStart } = api, V = (x, z) => new THREE.Vector3(x, api.heightAt(x, z), z);
  const r = { walkable: 0, covers: covers.length, low: covers.filter((c) => c.height === 'low').length, problems: [] };
  let sum = 0, worst = 0, worstAt = null, n = 0;
  for (let x = -31; x <= 31; x += 1) for (let z = -23; z <= 23; z += 1) {
    if (!nav.isWalkable(x, z)) continue;
    r.walkable++;
    let d = Infinity;
    const p = V(x, z);
    for (const c of covers) { const s = c.b.clone().sub(c.a), t = Math.max(0, Math.min(1, p.clone().sub(c.a).dot(s) / s.lengthSq())); d = Math.min(d, p.distanceTo(c.a.clone().addScaledVector(s, t))); }
    sum += d; n++;
    if (d > worst) { worst = d; worstAt = [x, z]; }
  }
  r.coverDistance = { mean: +(sum / n).toFixed(2), worst: +worst.toFixed(2), worstAt };
  const solids = api.colliders.filter((c) => !c.ground && c.bullets !== false);
  /** Free eye-level distance from a point along a direction. */
  const sight = (x, z, a) => {
    const y = api.heightAt(x, z) + 1.6, dx = Math.sin(a), dz = Math.cos(a);
    for (let d = 0.5; d < 60; d += 0.5) {
      const px = x + dx * d, pz = z + dz * d;
      if (api.heightAt(px, pz) > y || Math.abs(px) > 32 || Math.abs(pz) > 24) return d;
      for (const c of solids) {
        if (y < c.center.y - c.half.y || y > c.center.y + c.half.y) continue;
        const ox = px - c.center.x, oz = pz - c.center.z, k = Math.cos(c.yaw), s = Math.sin(c.yaw);
        if (Math.abs(ox * k - oz * s) < c.half.x && Math.abs(ox * s + oz * k) < c.half.z) return d;
      }
    }
    return 60;
  };
  const S = [];
  for (let x = -30; x <= 30; x += 3) for (let z = -22; z <= 22; z += 3) if (nav.isWalkable(x, z)) for (let k = 0; k < 16; k++) S.push(sight(x, z, (k / 16) * 6.283));
  S.sort((a, b) => a - b);
  r.sight = { median: S[S.length >> 1], p90: S[Math.floor(S.length * 0.9)], max: S[S.length - 1] };
  for (const s of spawns) {
    if (!nav.isWalkable(s.pos.x, s.pos.z)) r.problems.push(`spawn ${s.id} not walkable`);
    const p = nav.path(s.pos, playerStart.pos), wide = nav.path(s.pos, playerStart.pos, { radius: 0.9 });
    r[`path_${s.id}`] = `${p.length} pts${wide.length ? '' : ', no route for radius 0.9'}`;
    if (!p.length) r.problems.push(`no path from ${s.id}`);
  }
  fortSpots.forEach((f, i) => { if (!nav.isWalkable(f.pos.x, f.pos.z) || nav.clearance(f.pos.x, f.pos.z) < 0.8) r.problems.push(`fort ${i} clearance ${nav.clearance(f.pos.x, f.pos.z).toFixed(2)}`); });
  if (!nav.isWalkable(playerStart.pos.x, playerStart.pos.z)) r.problems.push('playerStart not walkable');
  // Dead ends: cells whose removal (1.1 m disc) cuts the map in two sizeable parts.
  r.chokes = [];
  for (let x = -30; x <= 31; x += 1.5) for (let z = -22; z <= 22; z += 1.5) {
    if (!nav.isWalkable(x, z)) continue;
    const seen = new Set(), key = (i, j) => i + j * nav.nx, blocked = (i, j) => Math.hypot(nav.x0 + i * nav.cell - x, nav.z0 + j * nav.cell - z) < 1.1;
    const at = (px, pz) => [Math.round((px - nav.x0) / nav.cell), Math.round((pz - nav.z0) / nav.cell)];
    const start = Math.hypot(x - playerStart.pos.x, z - playerStart.pos.z) < 3 ? at(-3, -14.5) : at(playerStart.pos.x, playerStart.pos.z), q = [start];
    seen.add(key(...start));
    while (q.length) {
      const [i, j] = q.pop();
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const u = i + a, w = j + b, k = key(u, w);
        if (seen.has(k) || blocked(u, w) || !nav.isWalkable(nav.x0 + u * nav.cell, nav.z0 + w * nav.cell) || Math.abs(nav.height[k] - nav.height[key(i, j)]) > 0.41) continue;
        seen.add(k); q.push([u, w]);
      }
    }
    let cut = 0;
    for (let k = 0; k < nav.nx * nav.nz; k++) {
      const i = k % nav.nx, j = Math.floor(k / nav.nx), px = nav.x0 + i * nav.cell, pz = nav.z0 + j * nav.cell;
      if (Math.abs(px) < 32 && Math.abs(pz) < 24 && nav.isWalkable(px, pz) && !seen.has(k) && !blocked(i, j)) cut++;
    }
    if (cut > 24) r.chokes.push([x, z, cut]);
  }
  return r;
}

export async function lab(ctx, api) {
  const name = ctx.params.get('view') || 'start', [from, to, fov] = VIEWS[name] || VIEWS.start;
  const go = (f, t, a) => {
    ctx.camera.position.set(...f); ctx.camera.fov = a; ctx.camera.updateProjectionMatrix();
    ctx.controls.target.set(...t); ctx.controls.update();
  };
  go(from, to, fov);
  /** Jump to a named view from a capture step. */
  window.__view = (n) => { go(...VIEWS[n]); return n; };
  window.__worldCheck = check(api);
  if (name === 'nav' || ctx.params.has('nav')) overlay(ctx, api);
}
