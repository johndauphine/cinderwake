/**
 * Warden bench: lab.html?sys=player[&gun=tidebreaker|hullgate|deepline]&view=<name>[&phase=0..1][&bind=1][&from=<camera>]
 *
 * Still views (idle, or the bind pose with bind=1): front, back, left, right, threequarter, rear34, closeup, helmet,
 *   hands, grip, fore, boots, top, play (the walking camera), sight (the aiming camera).
 * Cycles: walk, run, strafe, backward, crouch, idle, aim, aimup, aimdown, cover, coverhigh, blindfire, vault, roll, melee,
 *   vent (held two seconds; also ventwalk, ventcrouch, ventcover), tap (a 0.2 s vent), throw, down, collapse, sneak (crouched, aiming), hit. With phase they freeze there: a fraction of the gait, or of the action's length. Without it
 *   they play, repeating. `from` picks another camera (any still view, or side).
 * __bench.show(name, { phase, from }) does the same without reloading. __bench.slide() reports foot slip in m/s.
 */
import * as THREE from 'three';

const CAMS = {
  front: [[0, 1.2, 4.3], [0, 1.0, 0], 32], back: [[0, 1.4, -4.3], [0, 1.0, 0], 32], right: [[-4.3, 1.2, 0], [0, 1.0, 0], 32], left: [[4.3, 1.2, 0], [0, 1.0, 0], 32],
  threequarter: [[-2.3, 1.55, 3.5], [0, 1.0, 0], 32], rear34: [[-1.9, 1.75, -3.1], [0, 1.08, 0], 34], closeup: [[-0.85, 1.75, -1.35], [-0.05, 1.45, -0.1], 34], helmet: [[-0.42, 1.8, 0.95], [0, 1.69, 0], 32],
  hands: [[-1.0, 1.62, 1.1], [-0.02, 1.36, 0.36], 28], grip: [[-1.25, 1.5, 0.35], [-0.12, 1.42, 0.3], 26], fore: [[1.2, 1.55, 0.9], [0, 1.4, 0.42], 28], boots: [[-0.9, 0.5, 1.2], [0, 0.25, 0], 34], top: [[-0.6, 3.6, -1.9], [0, 1.2, 0], 32], side: [[-4.6, 1.2, 0.6], [0, 0.95, 0], 34],
  play: [[-0.74, 1.68, -2.6], [-0.74, 1.68, 0], 60], sight: [[-0.57, 1.9, -1.22], [-0.57, 1.9, 0], 42],
};

// Movement state for each cycle; `act` starts a clip.
const CYCLES = {
  idle: {}, walk: { vz: 3.4 }, run: { vz: 6.2, run: true }, strafe: { vx: 3.0, firing: true }, backward: { vz: -2.7, firing: true }, crouch: { vz: 1.6, low: 1 },
  aim: { aim: true }, aimup: { aim: true, pitch: 0.6 }, aimdown: { aim: true, pitch: -0.6 },
  cover: { low: 1, cover: {} }, coverhigh: { cover: { high: true } }, blindfire: { low: 1, cover: {}, blind: true, aimTurn: -1.2 },
  vault: { act: ['vault', { dur: 0.84, blend: 0.1, gun: 'tuck', left: false }] }, roll: { act: ['roll', { dur: 0.8, blend: 0.1, gun: 'tuck' }] }, melee: { act: ['melee', { dur: 0.92, blend: 0.08 }] },
  vent: { venting: 2.6, open: 2 }, tap: { venting: 0.9, open: 0.2 }, ventwalk: { vz: 2.7, venting: 2.6, open: 2 }, ventcrouch: { low: 1, venting: 2.6, open: 2 }, ventcover: { low: 1, cover: {}, venting: 2.6, open: 2 }, throw: { throwing: 1.1 }, down: { act: ['kneel', { blend: 0.45, hold: true, gun: 'low', left: false }] },
  collapse: { act: ['collapse', { blend: 0.35, hold: true, gun: 'drop', left: false }] }, sneak: { vz: 1.2, low: 1, aim: true }, hit: { hit: 0.6 },
};
const STEP = 1 / 60, PLANT = new THREE.Vector3(0.22, 1.05, -0.09), OVER = { face: new THREE.Vector3(0, 0, -0.25), dir: new THREE.Vector3(0, 0, 1), depth: 0.5, top: 1.05 };

export async function lab(ctx, api) {
  const { anim, rig, pose, stow } = api, params = ctx.params, lens = new THREE.Vector3();
  api.control = false; api.cam.enabled = false;
  // She is always judged armed. Opened without the weapons system, the bench brings it in itself.
  if (!ctx.systems.weapons) {
    const { loadSystem } = await import('../core/loop.js');
    for (const n of ['physics', 'vfx', 'weapons']) if (!ctx.systems[n]) await loadSystem(ctx, n, `../${n}/index.js`);
  }
  ctx.systems.weapons.manual = true;
  if (params.get('gun')) ctx.systems.weapons.equip?.(params.get('gun'));

  // Fair light: the sky's sun is low and behind her in half the views, so a soft key and fill ride with the camera.
  const key = new THREE.DirectionalLight(0xfff1e0, 1.5), fill = new THREE.HemisphereLight(0xb9cad2, 0x4a4038, 0.8);
  ctx.scene.add(key, key.target, fill);

  // A slab for the cover and vault views, standing where the mover would find it.
  const slab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.05, 0.5), new THREE.MeshStandardMaterial({ color: 0x55524c, roughness: 0.9 }));
  slab.castShadow = slab.receiveShadow = true; slab.visible = false;
  ctx.scene.add(slab);

  let cyc = CYCLES.idle, frozen = false, t = 0, clock = 0, slipSum = 0, slipN = 0;
  const prev = { L: new THREE.Vector3(), R: new THREE.Vector3() }, now = new THREE.Vector3();

  function advance(dt) {
    t += dt; clock += dt;
    const c = cyc;
    pose.vel.set(c.vx || 0, 0, c.vz || 0);
    // A treadmill: the floor is even, so she can wrap round to the middle without anyone noticing.
    pose.pos.addScaledVector(pose.vel, dt);
    const vaulting = anim.action === 'vault', wall = !!c.cover;
    slab.visible = vaulting || wall; slab.scale.y = c.cover?.high ? 2.3 : 1;
    if (vaulting) {
      const k = anim.actionTime;
      pose.pos.z = -0.71 + 1.9 * (0.5 * k + 0.5 * k * k * (3 - 2 * k));
      slab.position.set(0, 0.525, 0); slab.rotation.y = 0; pose.plant = PLANT; pose.over = OVER;
    } else if (wall) { slab.position.set(pose.pos.x - 0.71, 0.525 * slab.scale.y, pose.pos.z); slab.rotation.y = Math.PI / 2; }
    pose.facing = 0; pose.grounded = true; pose.aim = !!c.aim; pose.firing = !!c.firing; pose.run = !!c.run; pose.low = c.low || 0; pose.cover = c.cover || null; pose.coverSide = 1; pose.blind = !!c.blind;
    pose.aimPitch = c.pitch || 0; pose.aimYaw = c.aimTurn || 0; pose.weapon = (ctx.systems.weapons?.held || ctx.systems.weapons?.current)?.object || null;
    pose.vent = !!c.venting && t % c.venting < c.open;
    if (c.act && !anim.action && !frozen) { t = 0; anim.play(...c.act); }
    if (c.throwing) { const k = t % c.throwing; if (k <= dt * 1.01) anim.throwHold(); if (k >= 0.45 && k - dt < 0.45) anim.throwRelease(); }
    if (c.hit) { const k = t % c.hit; if (k <= dt * 1.01) anim.hit(0.4, -0.9, 1.1); }
    anim.update(dt, pose);
    if (pose.weapon && stow.bay.children.length) stow.settle(dt, ctx.systems.weapons.guns, ctx.systems.weapons.held?.id || null, anim.swapping, pose.pos.y, 1, anim.balled);
    for (const s of ['L', 'R']) {
      now.setFromMatrixPosition(rig.bones[`toe${s}`].matrixWorld);
      if (anim.feet[s].down && now.y < 0.07) { slipSum += Math.hypot(now.x - prev[s].x, now.z - prev[s].z) / dt; slipN++; }
      prev[s].copy(now);
    }
  }

  const bench = {
    show(name, { phase = null, from = null } = {}) {
      const cycle = CYCLES[name], cam = CAMS[from] || CAMS[cycle ? 'side' : name] || CAMS.threequarter;
      cyc = cycle || CYCLES.idle; frozen = phase !== null; t = 0;
      anim.reset(); pose.pos.set(0, 0, 0);
      if (params.get('bind')) { rig.skeleton.pose(); rig.root.position.set(0, 0, 0); bench.still = true; } else {
        bench.still = false;
        const warm = { ...cyc, act: null, throwing: null, venting: cyc.venting };
        const full = cyc; cyc = { ...warm, venting: null, hit: null };
        for (let i = 0; i < 100; i++) advance(STEP);
        cyc = full; t = 0; slipSum = slipN = 0;
        if (frozen) {
          if (cyc.act) { anim.play(...cyc.act); const n = Math.round((cyc.act[1].dur || anim.clips[cyc.act[0]].duration) * phase / STEP); for (let i = 0; i < n; i++) advance(STEP); }
          else if (cyc.throwing || cyc.venting || cyc.hit) { const n = Math.round((cyc.throwing || cyc.venting || cyc.hit) * phase / STEP); for (let i = 0; i < n; i++) advance(STEP); }
          else for (let i = 0; i < 240 && Math.abs(((anim.phase - phase + 1.5) % 1) - 0.5) > 0.02; i++) advance(STEP);
        }
      }
      bench.cam = cam;
      ctx.camera.fov = cam[2]; ctx.camera.near = 0.02; ctx.camera.updateProjectionMatrix();
      follow(true);
    },
    slide: () => +(slipSum / Math.max(1, slipN)).toFixed(3),
    update(dt) { if (!frozen && !bench.still && dt > 0) advance(dt); follow(false); },
  };

  function follow(place) {
    const p = pose.pos, [from, to] = bench.cam;
    lens.set(to[0] + p.x, to[1], to[2] + p.z);
    if (place) ctx.camera.position.set(from[0] + p.x, from[1], from[2] + p.z);
    else ctx.camera.position.add(lens).sub(ctx.controls.target);
    ctx.controls.target.copy(lens);
    ctx.controls.update();
    key.target.position.copy(lens);
    key.position.copy(ctx.camera.position).add(lens.set(0, 2.2, 0)).addScaledVector(lens.set(1, 0, 0).applyQuaternion(ctx.camera.quaternion), -2);
  }

  window.__bench = bench;
  bench.show(params.get('view') || 'threequarter', { phase: params.has('phase') ? Number(params.get('phase')) : null, from: params.get('from') });
  return bench;
}
