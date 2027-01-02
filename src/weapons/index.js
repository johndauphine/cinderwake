/**
 * Weapons system (DESIGN.md sections 1 and 4).
 *
 * Contract:  current, fire(), vent(), build(name, opts) -> Object3D with `muzzle`, `grip`, `support` nodes
 *
 * current    { id, name, spec, object, heat, spread, ... } for the gun in hand. `object` is the model; its origin is the
 *            firing grip and +Z is forward. The player system parents it to the hand; see also attach(parent).
 * fire()     call every frame the trigger is held. It handles rate, lockout and dry clicks; returns true when a round left.
 * vent()     call every frame the vent is held. The louvres stay open and heat falls until a frame goes by without it.
 * equip(id), swap(), throwHold(), throwRelease(), throwCancel(), addFlasks(n), reset(), attach(parent)
 * carry({ id: node })  hangs the guns not in use on those nodes, where they stay in sight. During a swap the holder then calls
 *            hang(id) as the old gun meets its node and take(id) as the hand closes on the new one; `held` is the gun in the hand.
 *            Two nodes serve three guns: the one put away always gets the place of the one drawn.
 *            Each gun's object.userData.fade.value, 1 to 0, thins it out; take() sets it back to 1.
 * enemyShot({ from, dir, damage, owner, speed, range, spread, weapon, quiet })   blast(point, { radius, damage, ... })
 *
 * HUD state: `hud` { id, heat, banked, locked, spread, vent: { from } | null, flasks }, one reused object. Also on the system itself:
 *            heat, banked (0..1, the share of the full damage bonus), locked, venting, spread, flasks, cooking, blocked (a wall
 *            is in front of the muzzle), aimPoint, aimTarget.
 *            hud.block is null while rounds reach what the reticle points at, or { point, dist }: where something solid stops them
 *            short of it, and how far that is from the muzzle.
 * ventPhase  for the hands: 0 idle, to 0.5 while the vent bar is hauled back, 0.5 while it is held open, to 1 as it slams home.
 *
 * kick       { back, rise, roll } of the gun in hand right now, in metres and radians, 0 at rest. Whoever holds the gun moves
 *            it by this, so that hands and shoulder go with it; the model itself never slides in the grip.
 *
 * Input: this system reads vent, weapon1-3, swap and throw itself. The player system calls fire(), because only it knows
 * whether the character is free to shoot. Set `manual = true` to take over the rest too, or `enabled = false` to block.
 *
 * Player hooks used if present: recoil(pitch, yaw, kick), aiming, throwPoint, maxHp.
 * Events out: shot, hit, overheat, weapon:swap { id, from, object, old, held, time }, throw, explosion, pin, and vent:start, vent:end, vent:cold, which carry
 *            { weapon, pos, dir, heat, from }. shot, hit and kill carry `banked`.
 */
import * as THREE from 'three';
import { createArsenal } from './arsenal.js';
import { ready } from './baked.js';
import { createBallistics, WORLD } from './ballistics.js';
import { createFlasks } from './flasks.js';
import { createHeat } from './heat.js';
import { createMotion, poseHeat, poseVent, poseWedge, SHED } from './motion.js';
import { SPECS, ORDER, FLASK, STEAM } from './specs.js';
import { breath } from '../core/breath.js';

const SWAP_TIME = 0.42;
const SPENT = 40;

export async function create(ctx) {
  await ready();
  const S = ctx.systems, { events } = ctx, rng = ctx.rng.fork(17);
  const arsenal = createArsenal(ctx);
  await breath();
  const ballistics = createBallistics(ctx, arsenal), flasks = createFlasks(ctx, arsenal, ballistics);
  const v = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3(), q = new THREE.Quaternion();
  const wall = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0 };

  const guns = new Map();
  for (const id of ORDER) {
    await breath();
    const spec = SPECS[id], object = arsenal.build(id), heat = createHeat(spec);
    object.visible = false;
    // Baked now, because it takes too long to do at the first swap.
    await breath();
    arsenal.slim(id);
    ctx.scene.add(object);
    const node = (n) => object.getObjectByName(n);
    guns.set(id, {
      id, name: id, label: spec.label, spec, object, state: heat, motion: createMotion(),
      muzzle: node('muzzle'), bores: spec.bores.map(node), ventNode: node('vent'), ejectNode: node('eject'),
      interval: 60 / spec.rpm, shown: false, shed: 0, shedT: 0, wait: 0, bloom: 0, step: 0, calm: 9, steam: null,
      get heat() { return heat.heat; },
      get spread() { return cone(this); },
    });
  }

  // `cur` is the gun chosen; `held` is the one really in the hand, which during a swap may be another or none.
  let cur = guns.get(ORDER[0]), held = cur, socket = null, stows = null;
  let last = ORDER[1], swapT = 0, trigger = 0, firedFrame = -9, ventFrame = -9, ventGun = null, swapFrame = -9, dryT = 0;
  const queue = [];      // second bore of the Hullgate
  const hudVent = { from: 0 }, hud = { id: cur.id, heat: 0, banked: 0, locked: false, spread: 0, vent: null, block: null, flasks: flasks.count };

  const aiming = () => !!(S.player?.aiming ?? S.player?.state?.aiming ?? S.input?.down?.('aim'));
  function cone(g) {
    const s = g.spec.spread, vel = S.player?.velocity || S.player?.vel;
    const moving = vel ? Math.min(1, Math.hypot(vel.x, vel.z) / 4) : 0;
    return (aiming() ? s.aim : s.hip) * (1 + 0.5 * moving) + g.bloom;
  }
  const worldPos = (node, out) => { node.updateWorldMatrix(true, false); return out.setFromMatrixPosition(node.matrixWorld); };
  const worldDir = (node, axis, out) => out.setFromMatrixColumn(node.matrixWorld, axis).normalize();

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

  /** aside: metres to the left of the port's middle. */
  function eject(gun, aside = 0) {
    const s = spent[gun.spec.eject], ph = S.physics;
    if (!s || !ph?.addBody || ph.stub) return;
    worldPos(gun.ejectNode, v).addScaledVector(worldDir(gun.ejectNode, 0, d), aside);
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

  function discharge(gun, bore, banked) {
    const { spec } = gun;
    worldPos(gun.bores[bore], v);
    const shot = ballistics.solve(v, spec.range), spreadNow = cone(gun);
    if (spec.projectile) ballistics.launch(gun.id, spec, spreadNow, banked);
    else ballistics.shoot(gun.id, spec, spreadNow, banked);
    // The renderer's effect already draws both bores, so each Hullgate barrel asks for a smaller flash.
    S.vfx?.muzzle?.({ pos: v, dir: shot.dir, weapon: gun.id, scale: spec.bores.length > 1 ? 0.8 : spec.flash });
    // The Hullgate keeps its spent charges until the breech opens.
    if (spec.bores.length > 1) { gun.shed++; gun.shedT = SHED - spec.boreDelay * bore; } else if (spec.eject) eject(gun);
    gun.motion.fired(bore);
    gun.motion.jump(spec.kick, bore);

    const r = spec.recoil, [pitch, yaw] = r.steps[gun.step], steady = aiming() ? 1 : 1.25;
    gun.step = gun.step + 1 < r.steps.length ? gun.step + 1 : r.loop;
    S.player?.recoil?.(pitch * steady + rng.range(-0.3, 0.3) * r.noise, yaw * steady + rng.range(-1, 1) * r.noise, r.kick);
    S.render?.addShake?.(spec.shake[0], spec.shake[1]);
    gun.bloom = Math.min(spec.spread.max, gun.bloom + spec.spread.bloom);
    gun.calm = 0;
    if (bore === 0) events.emit('shot', { weapon: gun.id, source: 'player', pos: v.clone(), dir: shot.dir.clone(), heat: gun.state.heat, banked });
  }

  function fire() {
    const frame = ctx.time.frame, held = frame - firedFrame <= 1;
    if (frame === firedFrame) return false;
    firedFrame = frame;
    trigger = 1;
    if (!api.enabled || swapT > 0 || flasks.aiming || cur.wait > 0) return false;
    if (!cur.state.ready) {
      if (!held && dryT <= 0) { dryT = 0.2; S.audio?.play?.('dry_click', { pos: worldPos(cur.muzzle, v) }); }
      return false;
    }
    cur.wait += cur.interval;
    // Both bores go on the heat there was when the trigger was pulled.
    const { banked } = cur.state;
    discharge(cur, 0, banked);
    for (let i = 1; i < cur.spec.bores.length; i++) queue.push({ gun: cur, bore: i, banked, t: cur.spec.boreDelay * i });
    if (cur.state.add(cur.spec.heat)) emitVent('overheat', cur);
    return true;
  }

  /* ---------------------------------------------------------------- venting */

  /** Which way the steam goes: where the player is aiming, or along the barrel when nobody holds the gun. */
  const blastDir = (g, out) => (S.player?.pos ? out.copy(ballistics.aim.dir) : worldDir(g.ventNode, 2, out));

  function emitVent(name, g) {
    events.emit(name, { weapon: g.id, pos: worldPos(g.ventNode, v).clone(), dir: blastDir(g, d).clone(), heat: g.state.heat, from: g.state.from });
  }

  function vent() {
    if (!api.enabled) return false;
    // One hold belongs to one gun, so a swap does not carry it over to the next.
    if (ctx.time.frame - ventFrame > 1) ventGun = null;
    ventFrame = ctx.time.frame;
    if (cur.state.venting) return true;
    // A second bore still to fire goes first; the hold is asked again next frame.
    if (swapT > 0 || queue.length || (ventGun && ventGun !== cur) || !cur.state.open()) return false;
    ventGun = cur;
    cur.steam = S.vfx?.emitter?.('vent', { pos: worldPos(cur.ventNode, v), dir: blastDir(cur, d), level: cur.state.heat }) || null;
    emitVent('vent:start', cur);
    return true;
  }

  function shutVent(g) {
    if (!g.state.close()) return;
    g.steam?.release();
    g.steam = null;
    emitVent('vent:end', g);
  }

  const scalded = new WeakMap(); // enemy -> when steam last caught it
  /** Steam staggers and shoves back whatever stands close in front of an open vent, unless there is a wall between. */
  function scald(g) {
    const from = S.player?.pos, now = ctx.time.t;
    if (!from || g.state.heat <= 0 || !S.enemies?.stun) return;
    blastDir(g, d).setY(0).normalize();
    for (const foe of S.enemies.list) {
      if (foe.dead || foe.type === 'saint' || now - (scalded.get(foe) ?? -9) < STEAM.every) continue;
      e.subVectors(foe.pos, from);
      const dist = Math.hypot(e.x, e.z), body = foe.radius || 0.4;
      if (dist > STEAM.reach + body || Math.abs(e.y) > 1.5 || e.x * d.x + e.z * d.z < dist * 0.5) continue;
      e.setY(0).divideScalar(dist || 1);
      v.copy(from).y += 1.2;
      if (ballistics.cast(v, e, Math.max(0.01, dist - body), WORLD, wall)) continue;
      scalded.set(foe, now);
      S.enemies.stun(foe, STEAM.stun);
      S.enemies.push?.(foe, e.clone(), STEAM.force);
    }
  }

  /* ---------------------------------------------------------------- carrying */

  function place(g, node) {
    node.add(g.object);
    g.object.position.set(0, 0, 0); g.object.quaternion.identity(); g.object.scale.setScalar(1);
    g.object.visible = g.shown = true;
    // On her back nobody can make out a bolt, and three full guns would cost more than the frame can spare.
    arsenal.setLight(g.object, node !== socket);
  }
  /** Hangs g where the gun with the id `drawn` hangs, or hung until now. */
  function putAway(g, drawn) {
    stows[g.id] = stows[drawn] || stows[g.id];
    place(g, stows[g.id]);
  }
  function hang(id) {
    const g = guns.get(id);
    if (!stows || !g) return;
    putAway(g, cur.id);
    if (held === g) held = null;
  }
  function take(id) {
    if (!stows || !socket || !guns.has(id)) return;
    if (held && held.id !== id) putAway(held, id);
    held = guns.get(id);
    place(held, socket);
    held.object.userData.fade.value = 1;
  }

  function equip(id) {
    if (!guns.has(id) || id === cur.id || ctx.time.frame === swapFrame) return false;
    swapFrame = ctx.time.frame;
    shutVent(cur);
    queue.length = cur.shed = 0;
    flasks.cancel();
    const from = cur;
    last = from.id;
    cur = guns.get(id);
    cur.motion.reset();
    cur.wait = 0;
    if (!stows) {
      // All of them: a swap cut short by another would leave its first gun showing in the hand.
      guns.forEach((g) => { g.object.visible = false; });
      if (from.object.parent) { from.object.parent.add(cur.object); cur.object.position.copy(from.object.position); cur.object.quaternion.copy(from.object.quaternion); cur.object.scale.copy(from.object.scale); }
      cur.object.visible = cur.shown = from.shown;
      held = cur;
    }
    swapT = SWAP_TIME;
    S.audio?.play?.('weapon_swap', { pos: S.player?.pos });
    events.emit('weapon:swap', { id, from: from.id, object: cur.object, old: stows ? held?.object || null : from.object, held: stows ? held?.id || null : from.id, time: SWAP_TIME });
    return true;
  }

  function readInput() {
    const i = S.input;
    if (!i?.pressed || api.manual || !api.enabled) return;
    if (i.down('vent')) vent(); else if (i.released('vent')) shutVent(cur);
    ORDER.forEach((id, n) => { if (i.pressed(`weapon${n + 1}`)) equip(id); });
    if (i.pressed('swap')) equip(last);
    if (i.pressed('throw')) api.throwHold();
    if (i.released('throw')) api.throwRelease();
  }

  /** Cooling, blooming and glowing, for every gun, so one in the holster cools too. */
  function tend(g, dt) {
    const h = g.state, s = g.spec.spread;
    if (h.update(dt)) { S.vfx?.ventCold?.({ pos: worldPos(g.ventNode, v) }); emitVent('vent:cold', g); }
    g.wait = Math.max(g === cur && trigger > 0 ? -dt : 0, g.wait - dt);
    g.bloom = Math.max(0, g.bloom - s.settle * dt * (g.calm < 0.09 ? 0.25 : 1));
    if ((g.calm += dt) > 0.3) g.step = 0;
    if (g !== cur && !stows) return;
    const u = g.object.userData.heat;
    // Metal lags the number a little, so glow swells and fades instead of stepping.
    u.x += (h.heat - u.x) * Math.min(1, dt * (h.heat > u.x ? 9 : 5));
    u.y += (h.banked - u.y) * Math.min(1, dt * 7);
    // Thick metal is slower still, both ways, which is what leaves the last patches glowing.
    const deep = g.object.userData.soak;
    deep.value += (h.heat - deep.value) * Math.min(1, dt * (h.heat > deep.value ? 3.5 : 1.3));
    // A locked gun flares and beats slowly until it is cold, so the lock can be read from the metal alone.
    const { lock } = g.object.userData;
    lock.value += ((h.locked ? 0.8 + 0.2 * Math.cos(ctx.time.t * 8) : 0) - lock.value) * Math.min(1, dt * 14);
    if (g.shed > 0 && (g.shedT -= dt) <= 0) while (g.shed > 0) { eject(g, g.shed > 1 ? 0.016 : -0.016); g.shed--; }
    g.motion.settle(dt, g.spec.kick.settle);
    g.motion.update(g.object, dt, h.heat, h.venting, g === cur ? trigger : 0, g.interval);
    if (!h.venting) return;
    if (g.steam) { worldPos(g.ventNode, g.steam.pos); blastDir(g, g.steam.dir); g.steam.level = h.heat; }
    scald(g);
  }

  const api = {
    enabled: true, manual: false, hud, SPECS, ORDER, FLASK,
    get current() { return cur; },
    get heat() { return cur.state.heat; },
    get banked() { return cur.state.banked; },
    get ventPhase() { return cur.state.phase; },
    get venting() { return cur.state.venting; },
    get locked() { return cur.state.locked; },
    get spread() { return cone(cur); },
    get kick() { return cur.motion.kick; },
    get swapping() { return swapT > 0; },
    get blocked() { return ballistics.aim.blocked; },
    get aimPoint() { return ballistics.aim.point; },
    get aimTarget() { return ballistics.aim.target; },
    get flasks() { return flasks.count; },
    get cooking() { return flasks.held; },
    /** Rehearse the other detail level too, without equipping anything or moving a socket. */
    drawAlternates(draw) {
      const saved = [];
      try {
        for (const { id, object } of guns.values()) {
          const { mesh } = object.userData;
          saved.push([mesh, mesh.geometry, mesh.castShadow]);
          arsenal.setLight(object, mesh.geometry !== arsenal.slim(id));
        }
        draw();
      } finally {
        for (const [mesh, geometry, shadow] of saved) {
          mesh.geometry = geometry;
          mesh.castShadow = shadow;
        }
      }
    },
    guns, build: arsenal.build, stats: arsenal.stats, poseHeat, poseVent, poseWedge,
    fire, vent, equip,
    swap: () => equip(last),
    /** Puts the gun in hand under a node, such as the rig's right-hand socket, and shows it. */
    attach(node) { socket = node; node.add(cur.object); cur.object.visible = cur.shown = true; held = cur; return cur.object; },
    carry(nodes) { stows = { ...nodes }; guns.forEach((g) => { if (g !== held) place(g, stows[g.id]); }); },
    hang, take,
    get held() { return held; },
    throwHold() { return api.enabled && !cur.state.venting && flasks.hold(); },
    throwRelease: () => flasks.release(),
    throwCancel: () => flasks.cancel(),
    addFlasks(n = 1) { flasks.count = Math.max(0, Math.min(FLASK.max, flasks.count + n)); return flasks.count; },
    enemyShot: ballistics.enemyShot,
    blast: ballistics.blast,
    hitStop: ballistics.hitStop,
    reset() {
      guns.forEach((g) => { shutVent(g); g.state.reset(); g.motion.reset(); g.wait = g.bloom = g.shed = 0; g.object.userData.heat.x = g.object.userData.heat.y = g.object.userData.soak.value = g.object.userData.lock.value = 0; });
      queue.length = 0; swapT = 0;
      flasks.reset();
      ballistics.clear();
      // A reset is not a swap: it must work in the same frame as one, and leave the next swap free.
      swapFrame = -9;
      if (stows) { cur = guns.get(ORDER[0]); last = ORDER[1]; take(cur.id); } else equip(ORDER[0]);
      swapT = 0; swapFrame = -9;
    },

    update(dt) {
      trigger = Math.max(0, trigger - (ctx.time.frame - firedFrame > 1 ? dt * 14 : 0));
      swapT = Math.max(0, swapT - dt);
      // Nothing may be fired from a gun that is still on her back, whatever became of the animation.
      if (swapT <= 0 && held !== cur) take(cur.id);
      dryT = Math.max(0, dryT - dt);
      readInput();
      // Whoever was holding it open has let go, or may no longer hold it.
      if (ctx.time.frame - ventFrame > 1) shutVent(cur);
      for (let i = queue.length - 1; i >= 0; i--) if ((queue[i].t -= dt) <= 0) { const s = queue.splice(i, 1)[0]; discharge(s.gun, s.bore, s.banked); }
      guns.forEach((g) => tend(g, dt));
      ballistics.update(dt);
      flasks.update(dt);
      const h = cur.state;
      hud.id = cur.id; hud.heat = h.heat; hud.banked = h.banked; hud.locked = h.locked; hud.spread = cone(cur); hud.flasks = flasks.count;
      hudVent.from = h.from; hud.vent = h.venting ? hudVent : null;
    },
    fixedUpdate(dt) { flasks.fixedUpdate(dt); },
    lateUpdate() {
      // Keep the reticle's wall warning live even when not shooting.
      const ready = S.player?.pos && cur.object.visible && held === cur;
      if (ready) ballistics.solve(worldPos(cur.muzzle, v), cur.spec.range);
      hud.block = ready ? ballistics.obstacle() : null;
    },
    dispose() {
      ballistics.clear(); flasks.dispose();
      guns.forEach((g) => { g.steam?.release(); g.object.removeFromParent(); });
      Object.values(spent).forEach((s) => s.mesh.removeFromParent());
      arsenal.dispose();
    },
  };

  ballistics.warm();
  events.on('melee', () => cur.motion.strike());
  events.on('game:over', () => { shutVent(cur); flasks.cancel(); ballistics.releaseStop(); });
  return api;
}
