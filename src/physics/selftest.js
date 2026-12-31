/** Physics self-test: lab.html?sys=physics&view=test. Pure simulation, no rendering. Result in window.__TEST. */
import * as THREE from 'three';
import { createSimulation, STEP } from './world.js';
import { segDist } from './statics.js';
import { createRng } from '../core/context.js';
import { createDummy, POSES } from './dummy.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (x, y, z, hx, hy, hz, yaw = 0, surface = 'stone') => ({ type: 'box', center: v(x, y, z), half: v(hx, hy, hz), yaw, surface });
const floor = () => box(0, -0.5, 0, 60, 0.5, 60);
const cube = (h) => ({ type: 'box', half: v(h, h, h) });
const range = (n) => Array.from({ length: n }, (_, i) => i);
const down = v(0, -1, 0), G = 13 / 60;
const rad = (deg) => (deg * Math.PI) / 180;

const TESTS = {
  'ray: known distances'(ok) {
    const s = createSimulation({ colliders: [floor(), box(0, 1, -10, 2, 1, 0.5, 0, 'metal')] });
    let h = s.raycast(v(0, 1, 0), v(0, 0, -3), 50);
    ok(h && Math.abs(h.dist - 9.5) < 1e-9 && h.normal.z === 1 && h.surface === 'metal', `wall at ${h?.dist}`);
    h = s.raycast(v(3, 5, 3), down, 50);
    ok(h && Math.abs(h.dist - 5) < 1e-9 && h.normal.y === 1, `floor at ${h?.dist}`);
    ok(s.raycast(v(0, 1, 0), v(0, 1, 0), 50) === null, 'sky returns null');
    ok(s.raycast(v(0, 1, 0), v(0, 0, -1), 9.4) === null, 'max distance respected');
  },

  'ray: random rays agree with marching the distance function'(ok) {
    const rng = createRng(7), list = [floor()];
    for (let i = 0; i < 60; i++) {
      const c = box(rng.range(-20, 20), rng.range(0, 3), rng.range(-20, 20), rng.range(0.2, 2), rng.range(0.2, 2), rng.range(0.2, 2), rng.range(0, 6.3));
      if (i % 4 === 0) { c.type = 'ramp'; c.rise = rng.range(0.1, 2) * c.half.y; }
      list.push(c);
    }
    const s = createSimulation({ colliders: list }), o = v(0, 0, 0), d = v(0, 0, 0), p = v(0, 0, 0);
    const dist = (q) => {
      s.grid.query(q.x - 6, q.y - 6, q.z - 6, q.x + 6, q.y + 6, q.z + 6);
      let m = 6;
      for (let i = 0; i < s.grid.count; i++) m = Math.min(m, segDist(s.grid.found[i], q.x, q.y, q.y, q.z));
      return m;
    };
    let bad = 0, hits = 0, rays = 0;
    for (let i = 0; i < 2000; i++) {
      o.set(rng.range(-22, 22), rng.range(0.1, 6), rng.range(-22, 22));
      d.set(rng.range(-1, 1), rng.range(-0.6, 0.6), rng.range(-1, 1)).normalize();
      if (dist(o) <= 0) continue;
      rays++;
      const h = s.raycast(o, d, 40, 1);
      if (h) hits++;
      let t = 0, stop = false;
      for (let k = 0; k < 600 && t < 40 && !stop; k++) {
        const g = dist(p.copy(o).addScaledVector(d, t));
        stop = g < 1e-5;
        t += stop ? 0 : Math.max(g, 2e-5);
      }
      if (h ? Math.abs(h.dist - t) > 0.01 : stop) bad++;
    }
    ok(hits > 600, `${hits} of ${rays} rays hit`);
    ok(bad <= 4, `${bad} disagreements (rays that graze an edge may differ)`);
  },

  'ray: hit volumes, parts, masks, ignore'(ok) {
    const s = createSimulation({ colliders: [floor()] }), bone = new THREE.Object3D(), foe = { surface: 'ceramic' };
    bone.position.set(0, 1, -5);
    bone.rotation.y = 0.7;
    s.registerHitVolumes(foe, 2, [
      { shape: 'capsule', bone, a: v(0, -0.5, 0), b: v(0, 0.4, 0), radius: 0.25, part: 'torso' },
      { shape: 'sphere', bone, center: v(0, 0.8, 0), radius: 0.15, part: 'head' },
      { shape: 'box', bone, center: v(0, 0, -0.4), half: v(0.2, 0.2, 0.05), part: 'vent' }]);
    let h = s.raycast(v(0, 1, 0), v(0, 0, -1), 50);
    ok(h?.part === 'vent' || h?.part === 'torso', `front hit ${h?.part}`);
    ok(h?.part === 'torso' && Math.abs(h.dist - 4.75) < 1e-6 && h.object === foe, `torso at ${h?.dist}`);
    h = s.raycast(v(0, 1.8, 0), v(0, 0, -1), 50);
    ok(h?.part === 'head' && Math.abs(h.dist - 4.85) < 1e-6, `head at ${h?.dist}`);
    const back = v(0, 0, -0.4).applyAxisAngle(v(0, 1, 0), 0.7), from = bone.position.clone().addScaledVector(back, 8);
    h = s.raycast(from, back.clone().negate(), 50);
    ok(h?.part === 'vent' && Math.abs(h.dist - 2.75) < 1e-6, `vent at ${h?.dist}`);
    ok(s.raycast(v(0, 1, 0), v(0, 0, -1), 50, 4) === null, 'mask filters');
    ok(s.raycast(v(0, 1, 0), v(0, 0, -1), 50, 2, foe) === null, 'ignore filters');
    const near = s.overlapSphere(v(0, 1, -4), 2, 2);
    ok(near.length === 1 && near[0].exposed && Math.abs(near[0].dist - 0.75) < 1e-6, `overlap at ${near[0]?.dist}`);
    s.unregisterHitVolumes(foe);
    ok(s.raycast(v(0, 1, 0), v(0, 0, -1), 50, 2) === null, 'unregister');
  },

  'colliders: add and remove at run time'(ok) {
    const s = createSimulation({ colliders: [floor()] }), fort = box(0, 0.5, 0, 1, 0.5, 1), p = v(0, 0, 0);
    s.addCollider(fort);
    const b = s.addBody({ shape: cube(0.2), mass: 5, pos: v(0, 1.21, 0) });
    for (let i = 0; i < 90; i++) s.step();
    ok(b.sleeping && b.position(p).y > 1.1, 'body sleeps on the fortification');
    s.removeCollider(fort);
    for (let i = 0; i < 90; i++) s.step();
    ok(Math.abs(b.position(p).y - 0.2) < 0.02, `falls when it goes: y ${b.position(p).y.toFixed(3)}`);
    s.colliders.push(fort);
    s.step();
    ok(!!s.raycast(v(0, 3, 0), down, 2.5, 1), 'direct edits to the list are noticed');
  },

  'railing: stops a capsule, a body and a ragdoll, lets a shot through'(ok) {
    const rail = { ...box(0, 0.54, -3, 3, 0.54, 0.05, 0, 'metal'), bullets: false, prop: 'rail' };
    const bound = { ...box(0, 5, -8, 6, 5, 0.1), bullets: false, invisible: true };
    const s = createSimulation({ colliders: [floor(), rail, bound, box(0, 1, -12, 6, 1, 0.5)] }), M = s.MASK, o = v(0, 0.8, 0), d = v(0, 0, -1);
    const bone = new THREE.Object3D(), foe = {}, p = v(0, 0, 0);
    bone.position.set(0, 0.8, -6);
    s.registerHitVolumes(foe, M.ENEMY, [{ shape: 'sphere', bone, center: v(0, 0, 0), radius: 0.3, part: 'chest' }]);
    let h = s.raycast(o, d, 50, M.SHOT);
    ok(h?.object === foe && Math.abs(h.dist - 5.7) < 1e-6, `shot through the railing hits the enemy at ${h?.dist.toFixed(2)}`);
    h = s.raycast(o, d, 50, M.WORLD_SHOT);
    ok(h && Math.abs(h.dist - 11.5) < 1e-6 && h.mask === M.WORLD, `world-only shot passes rail and bound, stops at the wall at ${h?.dist.toFixed(2)}`);
    h = s.raycast(o, d, 50);
    ok(h?.object === rail && h.object.prop === 'rail' && Math.abs(h.dist - 2.95) < 1e-6, `default ray stops at the railing at ${h?.dist.toFixed(2)}`);
    ok(s.visible(o, 0, 0.8, -6) && !s.visible(o, 0, 0.8, -14), 'sight goes through the railing, not the wall');
    ok(s.sphereCast(o, d, 0.1, 50).object === rail && s.sphereCast(o, d, 0.1, 50, null, M.WORLD_SHOT).object !== rail, 'sphere cast follows its mask');

    const b = { pos: v(0, 0, 0) }, vel = v(0, 0, -6);
    for (let i = 0; i < 120; i++) { vel.y -= G; s.moveCapsule(b, vel, STEP); }
    ok(Math.abs(b.pos.z + 2.57) < 2e-3, `capsule stopped at z ${b.pos.z.toFixed(3)}`);
    s.removeCapsule(b);
    const crate = s.addBody({ shape: cube(0.15), mass: 5, pos: v(1.5, 0.5, 0), vel: v(0, 0, -25) });
    const rig = createDummy({ meshes: false, pose: POSES.stand });
    rig.root.position.set(-1.5, 0, -2.3);
    const doll = s.ragdoll(rig, { impulse: v(0, 0, -120), point: v(-1.5, 0.9, -2.3) });
    let far = 0;
    for (let i = 0; i < 180; i++) { s.step(); far = Math.min(far, crate.position(p).z); }
    ok(far > -2.9, `crate thrown at 25 m/s got no further than z ${far.toFixed(2)}`);
    ok(doll.at('hips', p).z > -3, `ragdoll's hips stay on this side: z ${p.z.toFixed(2)}`);
  },

  'bodies: nothing tunnels at 20 to 120 m/s'(ok) {
    const rng = createRng(3), all = [], p = v(0, 0, 0);
    const s = createSimulation({
      colliders: [floor(), box(0, 5, -6, 10, 5, 0.05), box(0, 5, 6, 10, 5, 0.05), box(-6, 5, 0, 0.05, 5, 10), box(6, 5, 0, 0.05, 5, 10), box(0, 10, 0, 10, 0.05, 10)],
    });
    for (let i = 0; i < 240; i++) {
      const vel = v(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize().multiplyScalar(rng.range(20, 120)), h = rng.range(0.01, 0.2);
      all.push(s.addBody({
        shape: i % 3 ? cube(h) : { type: 'sphere', radius: h }, mass: 1, vel, angVel: vel,
        pos: v(rng.range(-3, 3), rng.range(2, 7), rng.range(-3, 3)),
      }));
    }
    for (let i = 0; i < 240; i++) s.step();
    const out = all.filter((b) => { b.position(p); return Math.abs(p.x) > 6.02 || Math.abs(p.z) > 6.02 || p.y < -0.02 || p.y > 10; }).length;
    ok(out === 0, `${out} of 240 escaped 10 cm walls`);
  },

  'bodies: pyramid stands and sleeps'(ok) {
    const s = createSimulation({ colliders: [floor()] }), all = [], p = v(0, 0, 0);
    for (let r = 0; r < 10; r++) {
      for (let i = 0; i < 10 - r; i++) {
        const at = v((i - (9 - r) / 2) * 0.52, 0.25 + r * 0.5, 0);
        all.push({ at, body: s.addBody({ shape: cube(0.25), mass: 20, pos: at }) });
      }
    }
    for (let i = 0; i < 300; i++) s.step();
    const drift = Math.max(...all.map((e) => e.body.position(p).distanceTo(e.at)));
    ok(drift < 0.03, `largest drift in 5 s ${(drift * 1000).toFixed(1)} mm`);
    ok(all.every((e) => e.body.sleeping), 'all asleep');
    all[0].body.applyImpulse(v(-400, 0, 0));
    ok(all.every((e) => !e.body.sleeping), 'a hit wakes the whole pile');
  },

  'bodies: box holds on 20 degrees, slides on 50'(ok) {
    for (const [deg, holds] of [[20, true], [50, false]]) {
      const rise = Math.tan(rad(deg)) * 8, a = v(0, 0, 0), b = v(0, 0, 0);
      const s = createSimulation({ colliders: [floor(), { type: 'ramp', center: v(0, rise / 2, 0), half: v(2, rise / 2, 4), yaw: 0, rise, surface: 'stone' }] });
      const quat = new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), -rad(deg)), n = v(0, 1, 0).applyQuaternion(quat);
      const body = s.addBody({ shape: { type: 'box', half: v(0.3, 0.2, 0.3) }, mass: 10, pos: v(0, rise / 2, 0).addScaledVector(n, 0.2), quat });
      body.position(a);
      for (let i = 0; i < 60; i++) s.step();
      const moved = body.position(b).distanceTo(a);
      ok(holds ? moved < 0.02 : moved > 0.5, `${deg} degrees: moved ${moved.toFixed(3)} m`);
    }
  },

  'bodies: energy never grows'(ok) {
    const s = createSimulation({ colliders: [floor(), box(0, 1, 3, 4, 1, 0.3, 0.4)] }), rng = createRng(11);
    for (let i = 0; i < 160; i++) {
      s.addBody({
        shape: i % 5 ? { type: 'box', half: v(rng.range(0.06, 0.25), rng.range(0.06, 0.25), rng.range(0.06, 0.25)) } : { type: 'sphere', radius: 0.15 },
        mass: rng.range(2, 20), angVel: v(rng.range(-4, 4), rng.range(-4, 4), rng.range(-4, 4)),
        pos: v(((i % 6) - 2.5) * 0.6, 1 + Math.floor(i / 36) * 0.6, ((Math.floor(i / 6) % 6) - 2.5) * 0.6),
      });
    }
    const e0 = s.bodies.energy();
    let e = e0, rise = 0, total = 0;
    for (let i = 0; i < 360; i++) {
      s.step();
      const n = s.bodies.energy();
      rise = Math.max(rise, n - e);
      total += Math.max(0, n - e);
      e = n;
    }
    ok(e < e0, `fell from ${e0.toFixed(0)} J to ${e.toFixed(0)} J`);
    ok(rise < e0 * 1e-3 && total < e0 * 5e-3, `largest rise in one step ${rise.toFixed(3)} J, all rises ${total.toFixed(3)} J`);
    const deep = range(300).filter((i) => s.bodies.ALIVE[i] && s.bodies.P[i * 3 + 1] < 0.03).length;
    ok(deep === 0, `${deep} sunk into the floor`);
  },

  'bodies: a heap does not interpenetrate'(ok) {
    const s = createSimulation({ colliders: [floor(), box(0, 1, -1.3, 2, 1, 0.3), box(0, 1, 1.3, 2, 1, 0.3), box(1.3, 1, 0, 0.3, 1, 2), box(-1.3, 1, 0, 0.3, 1, 2)] }), rng = createRng(9);
    const all = [];
    for (let i = 0; i < 120; i++) {
      const half = v(rng.range(0.08, 0.2), rng.range(0.08, 0.2), rng.range(0.08, 0.2));
      all.push({ half, b: s.addBody({ shape: { type: 'box', half }, mass: 5, pos: v(((i % 4) - 1.5) * 0.44, 0.3 + Math.floor(i / 16) * 0.45, ((Math.floor(i / 4) % 4) - 1.5) * 0.44) }) });
    }
    for (let i = 0; i < 360; i++) s.step();
    // Independent of the solver: how far is any corner of one box inside another?
    const p = v(0, 0, 0), q = new THREE.Quaternion(), o = v(0, 0, 0), w = v(0, 0, 0), r = new THREE.Quaternion();
    let deepest = 0;
    for (const a of all) for (const c of all) {
      if (a === c) continue;
      a.b.position(p); a.b.quaternion(q); c.b.position(o); c.b.quaternion(r).invert();
      if (p.distanceTo(o) > a.half.length() + c.half.length()) continue;
      for (let k = 0; k < 8; k++) {
        w.set(k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1).multiply(a.half).applyQuaternion(q).add(p).sub(o).applyQuaternion(r);
        deepest = Math.max(deepest, Math.min(c.half.x - Math.abs(w.x), c.half.y - Math.abs(w.y), c.half.z - Math.abs(w.z)));
      }
    }
    const top = Math.max(...all.map((e) => e.b.position(p).y));
    ok(deepest < 0.012, `deepest corner ${(deepest * 1000).toFixed(1)} mm inside a neighbour`);
    ok(top > 0.9, `heap stands ${top.toFixed(2)} m high, ${s.stats.manifolds} contact patches, ${s.stats.active} awake`);
  },

  'bodies: cap recycles and life expires'(ok) {
    const s = createSimulation({ colliders: [floor()] });
    let gone = 0;
    for (let i = 0; i < 340; i++) {
      s.addBody({ shape: cube(0.05), mass: 1, pos: v((i % 20) - 10, 0.05, Math.floor(i / 20) - 8), life: 1, onExpire: () => gone++ });
    }
    ok(s.bodies.count === 300 && gone === 40, `${s.bodies.count} alive, ${gone} recycled`);
    for (let i = 0; i < 70; i++) s.step();
    ok(s.bodies.count === 0 && gone === 340, `${gone} expired`);
  },

  'character: 30 m/s into thin walls and corners'(ok) {
    const s = createSimulation({ colliders: [floor(), box(0, 1.5, -5, 8, 1.5, 0.04), box(5, 1.5, 0, 0.04, 1.5, 8, 0.2), box(-4, 1.5, -3, 0.04, 1.5, 4, -0.6)] });
    let through = 0;
    for (const k of range(24)) {
      const a = (k / 24) * Math.PI * 2, b = { pos: v(0, 0, 0) }, vel = v(Math.sin(a) * 30, 0, Math.cos(a) * 30), from = v(0, 1, 0);
      for (let i = 0; i < 60; i++) {
        vel.y -= G;
        s.moveCapsule(b, vel, STEP);
        // Checked step by step, because sliding round the end of a wall is allowed.
        const to = v(b.pos.x, 1, b.pos.z), step = to.clone().sub(from);
        if (step.length() > 1e-6 && s.raycast(from, step, step.length(), 1)) through++;
        from.copy(to);
      }
      s.removeCapsule(b);
    }
    ok(through === 0, `${through} crossings in 24 directions`);
    const c = createSimulation({ colliders: [floor(), box(0, 1.5, -2, 4, 1.5, 0.2), box(2, 1.5, 0, 0.2, 1.5, 4, 0.5)] });
    const b = { pos: v(0, 0, 0) }, vel = v(5, 0, -5), q = v(0, 0, 0);
    let shake = 0;
    for (let i = 0; i < 300; i++) {
      vel.y -= G;
      c.moveCapsule(b, vel, STEP);
      if (i > 150) shake = Math.max(shake, b.pos.distanceTo(q));
      q.copy(b.pos);
    }
    ok(shake < 1e-3, `largest move per step held in a corner ${(shake * 1000).toFixed(3)} mm`);
  },

  'character: steps, slopes, ledges and jumps'(ok) {
    const walk = (list, n = 120, vx = 3) => {
      const s = createSimulation({ colliders: [floor(), ...list] }), b = { pos: v(-2, 0, 0) }, vel = v(vx, 0, 0);
      let air = 0, top = 0;
      for (let i = 0; i < n; i++) {
        vel.y -= G;
        s.moveCapsule(b, vel, STEP);
        if (i > 2 && !b.grounded) air++;
        top = Math.max(top, b.pos.y);
      }
      return { b, air, top };
    };
    const ramp = (deg) => ({ type: 'ramp', center: v(2, Math.tan(rad(deg)) * 2, 0), half: v(2, Math.tan(rad(deg)) * 2, 2), yaw: Math.PI / 2, surface: 'stone' });

    let r = walk([box(3, 0.17, 0, 3, 0.17, 2)]);
    ok(Math.abs(r.b.pos.y - 0.34) < 2e-3 && r.air === 0, `climbs 0.34 m: y ${r.b.pos.y.toFixed(3)}, airborne ${r.air}`);
    r = walk([box(3, 0.2, 0, 3, 0.2, 2)]);
    ok(r.b.pos.y < 1e-3 && r.b.pos.x < 0, `stopped by 0.40 m: x ${r.b.pos.x.toFixed(3)}, y ${r.b.pos.y.toFixed(3)}`);
    r = walk(range(8).map((i) => box(0.3 * i + 3, 0.1 * (i + 1), 0, 3, 0.1 * (i + 1), 2)), 150);
    ok(Math.abs(r.top - 1.6) < 5e-3 && r.air === 0, `climbs a stair: top ${r.top.toFixed(3)}, airborne ${r.air}`);
    r = walk([ramp(35)], 85);
    ok(r.b.pos.y > 1 && r.air === 0, `walks up 35 degrees: x ${r.b.pos.x.toFixed(2)} y ${r.b.pos.y.toFixed(2)}, airborne ${r.air}`);
    r = walk([ramp(60)]);
    ok(r.b.pos.y < 0.36, `refused by 60 degrees: y ${r.b.pos.y.toFixed(3)}`);

    const s = createSimulation({ colliders: [floor(), ramp(30)] }), b = { pos: v(3.4, 3, 0) }, vel = v(0, 0, 0), p = v(0, 0, 0);
    const run = (n) => { let air = 0; for (let i = 0; i < n; i++) { vel.y -= G; s.moveCapsule(b, vel, STEP); if (!b.grounded) air++; } return air; };
    run(60);
    p.copy(b.pos);
    run(60);
    ok(b.grounded && b.pos.distanceTo(p) < 1e-6, 'stands still on a slope');
    vel.x = -5;
    const air = run(50);
    ok(air === 0 && b.pos.y < 0.01, `runs down at 5 m/s: airborne ${air}, y ${b.pos.y.toFixed(3)}`);
    vel.set(0, 5, 0);
    let peak = 0;
    for (let i = 0; i < 80; i++) { run(1); peak = Math.max(peak, b.pos.y); }
    ok(b.grounded && Math.abs(peak - 25 / 26) < 0.08, `jump peaks at ${peak.toFixed(2)} m and lands`);
  },

  'character: crowd separates'(ok) {
    const s = createSimulation({ colliders: [floor()] }), vel = v(0, 0, 0);
    const list = range(8).map((i) => ({ pos: v(i * 0.05, 0, (i % 3) * 0.05) }));
    for (let k = 0; k < 120; k++) for (const b of list) { vel.set(0, -0.2, 0); s.moveCapsule(b, vel, STEP); }
    let near = 9;
    for (const a of list) for (const b of list) if (a !== b) near = Math.min(near, a.pos.distanceTo(b.pos));
    ok(near > 0.72, `closest pair ${near.toFixed(2)} m of 0.76`);
  },

  'camera: sphere cast stops short of walls'(ok) {
    const s = createSimulation({ colliders: [floor(), box(0, 1.5, -3, 4, 1.5, 0.1)] }), h = s.sphereCast(v(0, 1.5, 0), v(0, 0, -1), 0.2, 5);
    ok(h && Math.abs(h.dist - 2.7) < 1e-3, `stops at ${h?.dist.toFixed(4)}, expected 2.7`);
    ok(s.sphereCast(v(0, 1.5, 0), v(0, 0, 1), 0.2, 5) === null, 'clear path is null');
  },

  'ragdoll: settles, freezes, does not stretch, stays above ground'(ok) {
    const stairs = [...range(7).map((i) => box(0, 0.1 * (i + 1), -0.3 * i, 1.5, 0.1 * (i + 1), 0.15)), box(0, 0.7, -3.45, 1.5, 0.7, 1.5)];
    const pushes = [v(60, 40, -160), v(-90, 40, 220), v(20, 40, 260)];
    let turn = 0;
    for (const pose of ['aim', 'run', 'stand']) {
      for (const [place, y, z] of [['flat', 0, 8], ['stairs', 1.4, -2.2]]) {
        const s = createSimulation({ colliders: [floor(), ...stairs] }), rig = createDummy({ meshes: false, pose: POSES[pose] });
        rig.root.position.set(0, y, z);
        const doll = s.ragdoll(rig, { impulse: pushes[turn++ % 3], point: v(0.1, y + 1.3, z), velocity: v(0, 0, 1) });
        const prev = new Float64Array(doll.X.length);
        let t = 0, stretch = 0, low = 1, last = 0;
        for (; t < 300 && !doll.frozen; t++) {
          prev.set(doll.X);
          s.step();
          for (let c = 0; c < doll.LI.length; c += 2) {
            const l = doll.dist(doll.LI[c], doll.LI[c + 1]);
            stretch = Math.max(stretch, l - doll.LD[c + 1], doll.LD[c] - l);
          }
          for (let k = 0; k < doll.n; k++) low = Math.min(low, doll.X[k * 3 + 1] - doll.R[k]);
          last = 0;
          for (let k = 0; k < prev.length; k++) last = Math.max(last, Math.abs(prev[k] - doll.X[k]));
        }
        ok(doll.frozen && t < (place === 'flat' ? 150 : 200), `${pose}, ${place}: froze after ${(t / 60).toFixed(2)} s`);
        ok(stretch < 0.05 && low > -0.03 && last < 0.003,
          `${pose}, ${place}: worst stretch ${(stretch * 100).toFixed(1)} cm, lowest ${(low * 100).toFixed(1)} cm, last move ${(last * 1000).toFixed(2)} mm`);
      }
    }
  },

  'ragdoll: cannot spin or throw itself in free flight'(ok) {
    for (const pose of ['aim', 'run', 'stand']) {
      const s = createSimulation({ colliders: [] }), rig = createDummy({ meshes: false, pose: POSES[pose] });
      rig.root.position.set(0, 30, 0);
      const d = s.ragdoll(rig, { impulse: v(60, 0, -160), point: v(0.1, 31.3, 0) });
      const spin = () => {
        const c = [0, 0, 0], u = [0, 0, 0], l = v(0, 0, 0), r = v(0, 0, 0), w = v(0, 0, 0);
        for (let i = 0; i < d.n; i++) for (let k = 0; k < 3; k++) { c[k] += d.X[i * 3 + k] / d.M[i] / d.mass; u[k] += d.V[i * 3 + k] / d.M[i] / d.mass; }
        for (let i = 0; i < d.n; i++) {
          r.set(d.X[i * 3] - c[0], d.X[i * 3 + 1] - c[1], d.X[i * 3 + 2] - c[2]);
          w.set(d.V[i * 3] - u[0], d.V[i * 3 + 1] - u[1], d.V[i * 3 + 2] - u[2]).divideScalar(d.M[i]);
          l.add(r.cross(w));
        }
        return l.length();
      };
      const a = spin();
      let most = 0;
      for (let i = 0; i < 80; i++) { s.step(); most = Math.max(most, spin()); }
      ok(most < a * 1.1 + 1, `${pose}: angular momentum starts at ${a.toFixed(1)}, never above ${most.toFixed(1)}`);
    }
  },

  'ragdoll: works on an unknown skeleton'(ok) {
    const s = createSimulation({ colliders: [floor()] }), root = new THREE.Group(), bones = {};
    const bone = (n, p, x, y, z) => { const b = (bones[n] = new THREE.Bone()); b.position.set(x, y, z); (p ? bones[p] : root).add(b); };
    bone('body', null, 0, 0.7, 0);
    bone('skull', 'body', 0, 0.15, 0.5);
    for (const [n, x, z] of [['fl', 0.2, 0.35], ['fr', -0.2, 0.35], ['bl', 0.2, -0.35], ['br', -0.2, -0.35]]) {
      bone(n, 'body', x, 0, z);
      bone(`${n}2`, n, 0, -0.35, 0.05);
      bone(`${n}3`, `${n}2`, 0, -0.3, 0);
    }
    const d = s.ragdoll({ bones }, v(120, 60, 0));
    let t = 0;
    for (; t < 300 && !d.frozen; t++) s.step();
    s.draw(1);
    ok(d.frozen && Array.from(d.X).every(Number.isFinite) && bones.body.quaternion.toArray().every(Number.isFinite), `froze after ${(t / 60).toFixed(2)} s`);
  },

  'rope: keeps its length and comes to rest'(ok) {
    const s = createSimulation({ colliders: [floor()] });
    const r = s.addRope({ points: range(20).map((i) => v(i * 0.1, 2.5, 0)), radius: 0.03, pinned: [0] });
    let t = 0;
    for (; t < 1800 && !r.asleep; t++) s.step();
    s.draw(1);
    let len = 0;
    for (let i = 1; i < 20; i++) len += r.points[i].distanceTo(r.points[i - 1]);
    ok(Math.abs(len - 1.9) < 0.06, `length ${len.toFixed(3)} m of 1.9`);
    ok(r.asleep && Math.abs(r.points[19].x) < 0.05, `hangs straight and sleeps after ${(t / 60).toFixed(1)} s`);
  },

  'explosion: throws what it can see, spares what is behind a wall'(ok) {
    const s = createSimulation({ colliders: [floor(), box(-1.5, 1, 0, 0.1, 1, 3)] }), p = v(0, 0, 0);
    const open = s.addBody({ shape: cube(0.2), mass: 8, pos: v(2.5, 0.2, 0) }), shut = s.addBody({ shape: cube(0.2), mass: 8, pos: v(-2.5, 0.2, 0) });
    s.explode(v(0, 0.1, 0), 6, 600);
    const a = open.velocity(p).length(), b = shut.velocity(p).length();
    ok(a > 3 && a < 18 && b < a * 0.2, `open ${a.toFixed(1)} m/s, covered ${b.toFixed(1)} m/s`);
  },

  'cost: 300 active bodies and 10 ragdolls'(ok, note) {
    const s = createSimulation({ colliders: [floor(), box(0, 1, -1.8, 2, 1, 0.3), box(0, 1, 1.8, 2, 1, 0.3), box(1.8, 1, 0, 0.3, 1, 2), box(-1.8, 1, 0, 0.3, 1, 2)] }), rng = createRng(5);
    s.stats.insomnia = true;
    const fill = () => {
      for (let i = 0; i < 300; i++) {
        s.addBody({
          shape: { type: 'box', half: v(rng.range(0.08, 0.22), rng.range(0.08, 0.22), rng.range(0.08, 0.22)) }, mass: 5,
          pos: v(((i % 6) - 2.5) * 0.46, 0.3 + Math.floor(i / 36) * 0.42, ((Math.floor(i / 6) % 6) - 2.5) * 0.46),
        });
      }
      for (let i = 0; i < 10; i++) {
        const rig = createDummy({ meshes: false, pose: POSES.aim });
        rig.root.position.set(i - 5, 0, 8 + (i % 2));
        s.ragdoll(rig, v(0, 50, 150));
      }
    };
    fill();                       // one run to warm the compiler, then a measured one
    for (let i = 0; i < 240; i++) s.step();
    s.clear();
    fill();
    const times = [];
    let patches = 0, active = 300;
    for (let i = 0; i < 200; i++) {
      const t = performance.now();
      s.step();
      times.push(performance.now() - t);
      patches = Math.max(patches, s.stats.manifolds);
      active = Math.min(active, s.stats.active);
    }
    const mean = times.reduce((a, b) => a + b) / times.length;
    times.sort((a, b) => a - b);
    note.cost = { mean: +mean.toFixed(2), p95: +times[190].toFixed(2), max: +times[199].toFixed(2), patches, active };
    ok(mean < 2 && active === 300, `mean ${mean.toFixed(2)} ms, 95th percentile ${times[190].toFixed(2)} ms, ${patches} contact patches, at least ${active} active`);
  },
};

export function runSelfTest() {
  const result = { ok: false, pass: 0, fail: 0, failures: [], checks: [] };
  for (const [name, fn] of Object.entries(TESTS)) {
    const ok = (good, text) => {
      result[good ? 'pass' : 'fail']++;
      result.checks.push({ name, good: !!good, text });
      if (!good) result.failures.push(`${name}: ${text}`);
    };
    try { fn(ok, result); } catch (e) { ok(false, `threw ${e.stack}`); }
  }
  result.ok = result.fail === 0;
  return result;
}
