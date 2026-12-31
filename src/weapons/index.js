/**
 * Weapons system (DESIGN.md sections 1 and 4).
 *
 * Contract:  current, fire(), vent(), build(name, opts) -> Object3D with `muzzle`, `grip`, `support` nodes
 *
 * current    { id, name, spec, object, heat, spread, ... } for the gun in hand. `object` is the model; its origin is the
 *            firing grip and +Z is forward. The player system parents it to the hand; see also attach(parent).
 * fire()     call every frame the trigger is held. It handles rate, lockout and dry clicks; returns true when a round left.
 * vent()     first call starts a vent, the next is the Clean Vent attempt. Safe to call twice in one frame.
 * equip(id), swap(), throwHold(), throwRelease(), throwCancel(), addFlasks(n), reset(), attach(parent)
 * enemyShot({ from, dir, damage, owner, speed, range, spread, weapon, quiet })   blast(point, { radius, damage, ... })
 *
 * HUD state: heat, ventPhase (0..1, 0 idle), venting, pulse (0..1 flare), pulseOpen, locked, damageBuff, buffTime, spread,
 *            blocked (a wall is in front of the muzzle), aimPoint, aimTarget, flasks, cooking, and `hud`, which gathers
 *            { id, heat, spread, vent: { t, a, b, missed } | null, flasks } in one reused object.
 *
 * Input: this system reads vent, weapon1-3, swap and throw itself. The player system calls fire(), because only it knows
 * whether the character is free to shoot. Set `manual = true` to take over the rest too, or `enabled = false` to block.
 *
 * Player hooks used if present: recoil(pitch, yaw, kick), aiming, throwPoint, maxHp.
 * Events out: shot, hit, vent:start, vent:clean, vent:miss, vent:end, overheat, weapon:swap, throw, explosion, pin.
 */
import * as THREE from 'three';
import { createArsenal } from './arsenal.js';
import { createBallistics } from './ballistics.js';
import { createFlasks } from './flasks.js';
import { createHeat, pulseAt } from './heat.js';
import { createMotion, poseHeat, poseVent, poseWedge } from './motion.js';
import { SPECS, ORDER, FLASK, CLEAN, MISS } from './specs.js';

const SWAP_TIME = 0.42;
const SPENT = 40;

export async function create(ctx) {
  const S = ctx.systems, { events } = ctx, rng = ctx.rng.fork(17);
  const arsenal = createArsenal(ctx), ballistics = createBallistics(ctx, arsenal), flasks = createFlasks(ctx, arsenal, ballistics);
  const v = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3(), q = new THREE.Quaternion();

  const guns = new Map(ORDER.map((id) => {
    const spec = SPECS[id], object = arsenal.build(id), heat = createHeat(spec, rng);
    object.visible = false;
    ctx.scene.add(object);
    const node = (n) => object.getObjectByName(n);
    return [id, {
      id, name: id, label: spec.label, spec, object, state: heat, motion: createMotion(),
      muzzle: node('muzzle'), bores: spec.bores.map(node), ventNode: node('vent'), ejectNode: node('eject'),
      interval: 60 / spec.rpm, shown: false, wait: 0, bloom: 0, step: 0, calm: 9, steam: [],
      get heat() { return heat.heat; },
      get spread() { return cone(this); },
    }];
  }));

  let cur = guns.get(ORDER[0]), last = ORDER[1], swapT = 0, buffT = 0, trigger = 0, firedFrame = -9, ventFrame = -9, swapFrame = -9, dryT = 0;
  const queue = [];      // second bore of the Hullgate
  const hudVent = { t: 0, a: 0, b: 0, missed: false }, hud = { id: cur.id, heat: 0, spread: 0, vent: null, flasks: flasks.count };

  const aiming = () => !!(S.player?.aiming ?? S.player?.state?.aiming ?? S.input?.down?.('aim'));
  function cone(g) {
    const s = g.spec.spread, vel = S.player?.velocity || S.player?.vel;
    const moving = vel ? Math.min(1, Math.hypot(vel.x, vel.z) / 4) : 0;
    return (aiming() ? s.aim : s.hip) * (1 + 0.5 * moving) + g.bloom;
  }
  const worldPos = (node, out) => { node.updateWorldMatrix(true, false); return out.setFromMatrixPosition(node.matrixWorld); };
  const worldDir = (node, axis, out) => out.setFromMatrixColumn(node.matrixWorld, axis).normalize();

  /* ---------------------------------------------------------------- vent flare */

  // The hands may turn the louvres away from the camera, so the pulse is also shown as a flare that always faces it.
  const flare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { uLevel: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec2 vP; uniform float uLevel;
      void main() {
        float r = length(vP), edge = smoothstep(1.0, 0.55, r);
        float glow = exp(-r * r * 9.0) + 0.5 * exp(-abs(vP.y) * 26.0 - abs(vP.x) * 2.6);
        gl_FragColor = vec4(mix(vec3(1.0, 0.3, 0.05), vec3(1.0, 0.62, 0.24), glow) * glow * uLevel, edge);
      }`,
  }));
  flare.name = 'vent flare';
  flare.renderOrder = 21;
  flare.frustumCulled = false;
  ctx.scene.add(flare);

  /** A gun held mid-vent by poseVent gets the same steam and flare as a live one, until it is no longer posed. */
  let posed = null;
  function pose(object, t, pulse) {
    if (posed?.object !== object) { if (posed) steam(posed, false); posed = { object, ventNode: object.getObjectByName('vent'), steam: [] }; }
    posed.pulse = pulse; posed.frame = ctx.time.frame;
    steam(posed, t > 0.04 && t < 0.9);
    aimSteam(posed);
  }

  function showFlare() {
    if (posed && ctx.time.frame - posed.frame > 2) { steam(posed, false); posed = null; }
    const p = posed ? posed.pulse : cur.object.visible ? cur.state.pulse() : 0;
    flare.visible = p > 0.02;
    if (!flare.visible) return;
    worldPos((posed || cur).ventNode, flare.position);
    flare.quaternion.setFromRotationMatrix(ctx.camera.matrixWorld);
    flare.scale.setScalar(0.16 + 0.2 * p);
    flare.material.uniforms.uLevel.value = 0.55 * p * p;
  }

  /* ---------------------------------------------------------------- spent collars and casings */

  const spent = Object.fromEntries(['collar', 'casing'].map((name) => {
    const { geometry, materials } = arsenal.raw(name), mesh = new THREE.InstancedMesh(geometry, materials, SPENT);
    mesh.name = `spent:${name}`;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < SPENT; i++) mesh.setMatrixAt(i, zero);
    ctx.scene.add(mesh);
    return [name, { mesh, next: 0, bodies: new Array(SPENT).fill(null) }];
  }));

  function eject(gun) {
    const s = spent[gun.spec.eject], ph = S.physics;
    if (!s || !ph?.addBody || ph.stub) return;
    worldPos(gun.ejectNode, v);
    const i = s.next;
    s.next = (i + 1) % SPENT;
    s.bodies[i]?.remove?.();
    // Right, up and slightly back, like a real port. The gun's right side is its -X.
    worldDir(gun.ejectNode, 0, d).multiplyScalar(-rng.range(1.7, 2.7));
    d.addScaledVector(worldDir(gun.ejectNode, 1, e), rng.range(1.2, 2.2)).addScaledVector(worldDir(gun.ejectNode, 2, e), -rng.range(0, 0.7));
    gun.ejectNode.getWorldQuaternion(q);
    const big = gun.spec.eject === 'casing';
    s.bodies[i] = ph.addBody({
      shape: { type: 'cylinder', radius: big ? 0.012 : 0.01, half: big ? 0.024 : 0.006 }, mass: big ? 0.05 : 0.02, surface: 'metal', pos: v, quat: q, vel: d,
      angVel: e.set(rng.range(-18, 18), rng.range(-18, 18), rng.range(-18, 18)), life: 9, mesh: { mesh: s.mesh, index: i },
    });
  }

  /* ---------------------------------------------------------------- firing */

  function discharge(gun, bore) {
    const { spec } = gun;
    worldPos(gun.bores[bore], v);
    const shot = ballistics.solve(v, spec.range), spreadNow = cone(gun), buff = buffT > 0 ? CLEAN.buff : 1;
    if (spec.projectile) ballistics.launch(gun.id, spec, spreadNow, buff);
    else ballistics.shoot(gun.id, spec, spreadNow, buff);
    // The renderer's effect already draws both bores, so each Hullgate barrel asks for a smaller flash.
    S.vfx?.muzzle?.({ pos: v, dir: shot.dir, weapon: gun.id, scale: spec.bores.length > 1 ? 0.8 : spec.flash });
    if (spec.eject) eject(gun);
    gun.motion.fired(bore);

    const r = spec.recoil, [pitch, yaw] = r.steps[gun.step], steady = aiming() ? 1 : 1.25;
    gun.step = gun.step + 1 < r.steps.length ? gun.step + 1 : r.loop;
    S.player?.recoil?.(pitch * steady + rng.range(-0.3, 0.3) * r.noise, yaw * steady + rng.range(-1, 1) * r.noise, r.kick);
    S.render?.addShake?.(spec.shake[0], spec.shake[1]);
    gun.bloom = Math.min(spec.spread.max, gun.bloom + spec.spread.bloom);
    gun.calm = 0;
    if (bore === 0) events.emit('shot', { weapon: gun.id, source: 'player', pos: v.clone(), dir: shot.dir.clone(), heat: gun.state.heat });
  }

  function fire() {
    const frame = ctx.time.frame, held = frame - firedFrame <= 1;
    if (frame === firedFrame) return false;
    firedFrame = frame;
    trigger = 1;
    if (!api.enabled || swapT > 0 || flasks.aiming || cur.wait > 0) return false;
    if (cur.state.locked || cur.state.venting) {
      if (!held && dryT <= 0) { dryT = 0.2; S.audio?.play?.('dry_click', { pos: worldPos(cur.muzzle, v) }); }
      return false;
    }
    cur.wait += cur.interval;
    discharge(cur, 0);
    for (let i = 1; i < cur.spec.bores.length; i++) queue.push({ gun: cur, bore: i, t: cur.spec.boreDelay * i });
    if (cur.state.add(cur.spec.heat)) events.emit('overheat', { weapon: cur.id, pos: worldPos(cur.ventNode, v).clone() });
    return true;
  }

  /* ---------------------------------------------------------------- venting */

  function steam(gun, on) {
    if (!on) { gun.steam.forEach((s) => s.release()); gun.steam.length = 0; return; }
    if (gun.steam.length || !S.vfx?.emitter) return;
    for (let i = 0; i < 2; i++) { const s = S.vfx.emitter('steam', { level: 0.28 }); if (s?.release) gun.steam.push(s); }
  }

  /** One jet out of each side, canted up so it clears the reticle. */
  function aimSteam(gun) {
    if (!gun.steam.length) return;
    worldPos(gun.ventNode, v);
    worldDir(gun.ventNode, 1, e);
    gun.steam.forEach((s, i) => {
      worldDir(gun.ventNode, 0, d).multiplyScalar(i ? -1 : 1);
      s.pos.copy(v).addScaledVector(d, 0.05);
      s.dir.copy(d).addScaledVector(e, 1.2).normalize();
    });
  }

  function vent() {
    if (ctx.time.frame === ventFrame || !api.enabled || swapT > 0) return false;
    ventFrame = ctx.time.frame;
    const g = cur, h = g.state, pos = worldPos(g.ventNode, v).clone(), dir = worldDir(g.ventNode, 1, d).clone();
    if (!h.venting) {
      const from = h.heat;
      if (!h.start()) return false;
      queue.length = 0;
      steam(g, true);
      events.emit('vent:start', { weapon: g.id, pos, dir, heat: from, duration: g.spec.vent.time, window: [h.a, h.b] });
      return true;
    }
    const result = h.press();
    if (result === 'clean') {
      buffT = CLEAN.time;
      steam(g, false);
      S.vfx?.ventClean?.({ pos, dir });
      S.render?.addShake?.(0.03, 0.12);
      events.emit('vent:clean', { weapon: g.id, pos, dir, buff: CLEAN.buff, duration: CLEAN.time });
    } else if (result === 'miss') {
      g.steam.forEach((s) => { s.level = 0.6; });
      S.render?.addShake?.(0.05, 0.2);
      // A scald stings but never kills.
      if ((S.player?.hp ?? 0) > MISS.scald * 2) S.player.damage?.(MISS.scald, pos);
      events.emit('vent:miss', { weapon: g.id, pos, dir, slow: MISS.slow });
    }
    return result === 'clean';
  }

  /* ---------------------------------------------------------------- carrying */

  function equip(id) {
    if (!guns.has(id) || id === cur.id || ctx.time.frame === swapFrame) return false;
    swapFrame = ctx.time.frame;
    // Walking away from a vent abandons it; the heat already dumped stays dumped.
    cur.state.cancel();
    steam(cur, false);
    queue.length = 0;
    flasks.cancel();
    const from = cur;
    // All of them: a swap cut short by another would leave its first gun showing in the hand.
    guns.forEach((g) => { g.object.visible = false; });
    last = from.id;
    cur = guns.get(id);
    cur.motion.reset();
    cur.wait = 0;
    if (from.object.parent) { from.object.parent.add(cur.object); cur.object.position.copy(from.object.position); cur.object.quaternion.copy(from.object.quaternion); cur.object.scale.copy(from.object.scale); }
    cur.object.visible = from.shown;
    cur.shown = from.shown;
    swapT = SWAP_TIME;
    S.audio?.play?.('weapon_swap', { pos: S.player?.pos });
    events.emit('weapon:swap', { id, from: from.id, object: cur.object, time: SWAP_TIME });
    return true;
  }

  function readInput() {
    const i = S.input;
    if (!i?.pressed || api.manual || !api.enabled) return;
    if (i.pressed('vent')) vent();
    ORDER.forEach((id, n) => { if (i.pressed(`weapon${n + 1}`)) equip(id); });
    if (i.pressed('swap')) equip(last);
    if (i.pressed('throw')) api.throwHold();
    if (i.released('throw')) api.throwRelease();
  }

  /** Cooling, blooming and glowing, for every gun, so one in the holster cools too. */
  function tend(g, dt) {
    const h = g.state, s = g.spec.spread;
    const before = h.t, event = h.update(dt);
    if (g === cur && h.venting && !h.missed && before < h.a && h.t >= h.a) S.vfx?.light?.(worldPos(g.ventNode, v), 0xffa040, 5, 4, g.spec.vent.time * g.spec.vent.half, 0.12);
    if (event === 'done') { steam(g, false); events.emit('vent:end', { weapon: g.id }); }
    g.wait = Math.max(g === cur && trigger > 0 ? -dt : 0, g.wait - dt);
    g.bloom = Math.max(0, g.bloom - s.settle * dt * (g.calm < 0.09 ? 0.25 : 1));
    if ((g.calm += dt) > 0.3) g.step = 0;
    if (g !== cur) return;
    const u = g.object.userData.heat;
    // Metal lags the number a little, so glow swells and fades instead of stepping.
    u.x += (h.heat - u.x) * Math.min(1, dt * (h.heat > u.x ? 9 : 5));
    u.y = h.pulse() * 3.6;
    g.motion.update(g.object, dt, h.heat, h.venting ? h.t : 0, trigger, g.interval);
    aimSteam(g);
    for (const s of g.steam) s.on = h.t < 0.9;
  }

  const api = {
    enabled: true, manual: false, hud, SPECS, ORDER, FLASK,
    get current() { return cur; },
    get heat() { return cur.state.heat; },
    get ventPhase() { return cur.state.venting ? cur.state.t : 0; },
    get venting() { return cur.state.venting; },
    get pulse() { return cur.state.pulse(); },
    get pulseOpen() { const h = cur.state; return h.venting && !h.missed && h.t >= h.a && h.t <= h.b; },
    get locked() { return cur.state.locked; },
    get damageBuff() { return buffT > 0 ? CLEAN.buff : 1; },
    get buffTime() { return buffT; },
    get spread() { return cone(cur); },
    get swapping() { return swapT > 0; },
    get blocked() { return ballistics.aim.blocked; },
    get aimPoint() { return ballistics.aim.point; },
    get aimTarget() { return ballistics.aim.target; },
    get flasks() { return flasks.count; },
    get cooking() { return flasks.held; },
    guns, build: arsenal.build, stats: arsenal.stats, poseHeat, poseWedge,
    /** Bench and photo use: holds a gun at a point of its vent, with the bright pulse in the middle slot. */
    poseVent(gun, t) {
      const spec = SPECS[gun.userData.weapon];
      if (!spec) return;
      poseVent(gun, t);
      poseHeat(gun, Math.max(0, 1 - t) ** 1.3);
      const pulse = pulseAt(t, spec.vent.slots[1], 2, spec.vent.half);
      gun.userData.heat.y = pulse * 3.6;
      pose(gun, t, pulse);
    },
    fire, vent, equip,
    swap: () => equip(last),
    /** Puts the gun in hand under a node, such as the rig's right-hand socket, and shows it. */
    attach(node) { node.add(cur.object); cur.object.visible = cur.shown = true; return cur.object; },
    throwHold() { return api.enabled && !cur.state.venting && flasks.hold(); },
    throwRelease: () => flasks.release(),
    throwCancel: () => flasks.cancel(),
    addFlasks(n = 1) { flasks.count = Math.max(0, Math.min(FLASK.max, flasks.count + n)); return flasks.count; },
    enemyShot: ballistics.enemyShot,
    blast: ballistics.blast,
    hitStop: ballistics.hitStop,
    reset() {
      guns.forEach((g) => { steam(g, false); g.state.reset(); g.motion.reset(); g.wait = g.bloom = 0; });
      queue.length = 0; buffT = 0; swapT = 0;
      flasks.reset();
      ballistics.clear();
      // A reset is not a swap: it must work in the same frame as one, and leave the next swap free.
      swapFrame = -9;
      equip(ORDER[0]);
      swapT = 0; swapFrame = -9;
    },

    update(dt) {
      trigger = Math.max(0, trigger - (ctx.time.frame - firedFrame > 1 ? dt * 14 : 0));
      swapT = Math.max(0, swapT - dt);
      buffT = Math.max(0, buffT - dt);
      dryT = Math.max(0, dryT - dt);
      readInput();
      for (let i = queue.length - 1; i >= 0; i--) if ((queue[i].t -= dt) <= 0) { const s = queue.splice(i, 1)[0]; discharge(s.gun, s.bore); }
      guns.forEach((g) => tend(g, dt));
      ballistics.update(dt);
      flasks.update(dt);
      hud.id = cur.id; hud.heat = cur.state.heat; hud.spread = cone(cur); hud.flasks = flasks.count;
      if (cur.state.venting) { const h = cur.state; hudVent.t = h.t; hudVent.a = h.a; hudVent.b = h.b; hudVent.missed = h.missed; hud.vent = hudVent; } else hud.vent = null;
    },
    fixedUpdate(dt) { flasks.fixedUpdate(dt); },
    lateUpdate() {
      showFlare();
      // Keep the reticle's wall warning live even when not shooting.
      if (S.player?.pos && cur.object.visible) ballistics.solve(worldPos(cur.muzzle, v), cur.spec.range);
    },
    dispose() {
      ballistics.clear(); flasks.dispose();
      flare.removeFromParent(); flare.geometry.dispose(); flare.material.dispose();
      guns.forEach((g) => { steam(g, false); g.object.removeFromParent(); });
      Object.values(spent).forEach((s) => s.mesh.removeFromParent());
      arsenal.dispose();
    },
  };

  ballistics.warm();
  events.on('melee', () => cur.motion.strike());
  events.on('game:over', () => { flasks.cancel(); ballistics.releaseStop(); });
  return api;
}
