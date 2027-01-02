/**
 * Player system (DESIGN.md sections 2 and 4): the Warden, her movement, camera and health.
 *
 * Contract:  state, rig, pos (feet), yaw, pitch (where she aims; + pitch is up), hp, damage(n, from), cam
 * Also:      maxHp, velocity, facing (body yaw), aiming, running, crouched, inCover, busy, canFire, fighting (down, but still able to shoot), throwPoint, hitVolumes,
 *            hold (true: input is ignored) and safe (true: no damage), both for scenes that take the camera; reset() clears them,
 *            crouch (toggle, action 'crouch'), fov (base field of view, 62), sensitivity, revive(hp), reset(pos, yaw), recoil(pitch, yaw, kick), anim, mover.
 * state      free, run, enter, cover, roll, vault, melee, down
 * Events out: player:damage { amount, from, hp }, player:down, player:revive, cover:enter, cover:exit, melee
 */
import * as THREE from 'three';
import { createAnimator } from './animator.js';
import { createCamera } from './camera.js';
import { loadMotion } from './motion.js';
import { createMover } from './mover.js';
import { keyedClips } from './poses.js';
import { ease, wrap } from './solve.js';
import { createStow } from './stow.js';
import { buildWarden } from './warden.js';

const V = THREE.Vector3;
const HEALTH = { max: 100, delay: 4.2, rate: 26 };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export async function create(ctx) {
  const S = ctx.systems, { events } = ctx;
  const rig = await buildWarden(ctx, { variant: 'voss' });
  ctx.scene.add(rig.root);
  const { clips, sources } = await loadMotion(rig.rest, keyedClips(rig.rest));
  const anim = createAnimator(ctx, rig, clips), mover = createMover(ctx, anim), cam = createCamera(ctx), stow = createStow(rig);

  const draw = new V(), throwPoint = new V(), v = new V(), v2 = new V();
  const spare = [];
  let flask = null, yaw = 0, pitch = 0, hp = HEALTH.max, calm = 99, fireT = 0, owed = 0, owing = null, heat = 0, armed = null, stored = null, wet = 0, thin = 1;
  const idle = { x: 0, y: 0 }, held = { down: () => false, pressed: () => false, move: idle, look: idle };

  const pose = {
    close: 0, shoulder: 1, lens: new V(),
    pos: draw, facing: 0, vel: mover.pace, ground: mover.ground, grounded: true, fall: 0, aimYaw: 0, aimPitch: 0, aim: false, firing: false, run: false, low: 0,
    cover: null, coverSide: 1, lean: 0, blind: false, vent: false, weapon: null, trigger: 0,
    onStep(at, gain) {
      const p = v2.set(at.x, mover.body.pos.y, at.z), surface = mover.body.groundSurface || 'stone';
      S.audio?.footstep?.(surface, p.clone(), 0.55 + 0.45 * gain);
      S.vfx?.footstep?.(p, { strength: gain });
    },
  };

  /** Slows the pad near an enemy, and drifts a little with it. The mouse is left alone. */
  function friction(look, dt) {
    if (!S.input?.usingPad || !S.enemies?.list?.length) return 1;
    let best = 0;
    for (const e of S.enemies.list) {
      if (!e.pos || e.dead || e.hp <= 0) continue;
      v.copy(e.pos).sub(ctx.camera.position); v.y += 1.2;
      const d = v.length();
      if (d > 45 || d < 1.5) continue;
      const a = Math.hypot(wrap(Math.atan2(v.x, v.z) - yaw), Math.asin(clamp(v.y / d, -1, 1)) - pitch), size = Math.atan2(0.85, d) + 0.025;
      best = Math.max(best, 1 - a / size);
    }
    return 1 - 0.45 * clamp(best * 1.6, 0, 1);
  }

  function carry() {
    const w = S.weapons;
    if (!w || w.stub || !w.current?.object) return;
    if (!armed) { w.attach(rig.socket); stow.assign(w.held.id); w.carry(Object.fromEntries([...w.guns.keys()].filter((id) => id !== w.held.id).map((id) => [id, stow.bay]))); }
    // Between two guns the last one still stands for how her hands are set.
    armed = w.held?.object || armed;
    // The flask she is about to throw, stood in her left palm.
    if (!flask && w.build) {
      flask = w.build('flask');
      const f = rig.rest.handL.clone().sub(rig.rest.lowerArmL).normalize(), palm = new V(f.y, -f.x, 0), box = new THREE.Box3().setFromObject(flask);
      flask.quaternion.setFromUnitVectors(v.set(0, 1, 0), palm);
      flask.position.copy(f).multiplyScalar(0.1).addScaledVector(palm, 0.03 - box.min.y);
      rig.bones.handL.add(flask);
    }
    if (flask) flask.visible = anim.holding;
    // The ones still on her belt.
    if (!spare.length && w.build) for (const at of rig.mounts) {
      const o = w.build('flask', { lod: 1, own: false });
      at.decompose(o.position, o.quaternion, o.scale);
      o.position.sub(rig.rest.flask);
      rig.bones.flask.add(o); spare.push(o);
    }
    spare.forEach((o, i) => { o.visible = (w.flasks ?? 2) - (anim.holding ? 1 : 0) > i; });
  }

  events.on('weapon:swap', (p) => {
    const w = S.weapons;
    if (!armed) return;
    // Changed her mind with a gun just put away and none in the hand: she picks that one up again and goes on from there.
    if (!p.held) w.take(stored);
    const from = w.held.id;
    stow.trade(from, p.id);
    if (from === p.id) return anim.swap({ old: p.object, now: p.object, side: -1, take() {} });
    anim.swap({
      old: w.held.object, now: p.object, from: stow.spots[from], to: stow.spots[p.id], side: stow.side(p.id) === 'L' ? 1 : -1,
      hang() { stored = from; w.hang(from); }, take() { w.take(p.id); },
    });
  });
  // Empty: the pressure goes off the gun and her shoulders come down with it.
  events.on('vent:cold', () => { anim.recoil(-0.008, 0.004, 0.05); anim.dip(0.12); });
  events.on('throw', () => anim.throwRelease());
  events.on('explosion', (p) => {
    const d = p?.pos ? p.pos.distanceTo(mover.body.pos) : 99;
    if (d < 9) { v.copy(mover.body.pos).sub(p.pos); const l = toLocal(v); anim.hit(l.x, l.z, 0.9 * (1 - d / 9)); }
  });

  /** World direction to the body's frame, as a unit vector on the ground. */
  function toLocal(d) {
    const c = Math.cos(mover.facing), n = Math.sin(mover.facing), l = Math.max(1e-4, Math.hypot(d.x, d.z));
    return { x: (d.x * c - d.z * n) / l, z: (d.x * n + d.z * c) / l };
  }

  function damage(n, source) {
    if (hp <= 0 || !(n > 0) || api.invulnerable || api.safe) return;
    // The tumble turns blows aside.
    if (mover.state === 'roll' && mover.t < 0.55) n *= 0.3;
    const at = source?.isVector3 ? source : source?.pos?.isVector3 ? source.pos : null;
    hp = Math.max(0, hp - n); calm = 0;
    const k = clamp(n / 34, 0.25, 1.5);
    const l = at ? toLocal(v.copy(mover.body.pos).sub(at)) : { x: 0, z: -1 };
    anim.hit(l.x, l.z, k);
    cam.recoil(-0.012 * k * l.z, 0.016 * k * l.x);
    S.render?.pulse?.({ kind: 'damage', strength: clamp(0.3 + n / 45, 0.3, 1), dur: 0.45 });
    S.render?.addShake?.(0.05 + 0.1 * k, 0.2);
    events.emit('player:damage', { amount: n, from: at ? at.clone() : null, hp });
    if (hp <= 0) goDown();
  }

  function goDown() {
    owed = 0;
    mover.exitCover(true);
    mover.state = 'down'; mover.t = 0; mover.running = mover.crouch = false; mover.low = 0;
    anim.throwCancel();
    S.weapons?.throwCancel?.();
    anim.play('kneel', { dur: clips.kneel.duration, blend: 0.45, loop: clips.kneel.loop, hold: true, gun: 'low', left: false });
    events.emit('player:down', { pos: mover.body.pos.clone() });
  }

  function revive(to = HEALTH.max * 0.4) {
    hp = clamp(to, 1, HEALTH.max); calm = HEALTH.delay;
    if (mover.state === 'down') { mover.state = 'free'; anim.stop(0.55); }
    S.render?.pulse?.({ kind: 'cleanVent', strength: 0.5, dur: 0.6 });
    events.emit('player:revive', { hp });
  }

  function reset(at, to) {
    const start = S.world?.playerStart;
    mover.place(at || start?.pos || v.set(0, 0, 0), to ?? start?.yaw ?? 0);
    yaw = mover.facing; pitch = 0; hp = HEALTH.max; calm = 99; fireT = owed = 0;
    draw.copy(mover.body.pos);
    anim.reset(); cam.snap(); cam.shoulder = 1;
    thin = 1;
    if (armed) stow.assign(S.weapons.guns.keys().next().value);
    api.hold = api.safe = false;
  }

  const api = {
    rig, cam, anim, mover, stow, clips, sources, throwPoint, hitVolumes: true, maxHp: HEALTH.max, fov: 62, sensitivity: 1, invulnerable: false, hold: false, safe: false,
    /** Set false to pose the character from outside, as the bench does. */
    control: true, pose,
    get state() { return mover.state === 'free' && mover.running ? 'run' : mover.state; },
    get pos() { return mover.body.pos; },
    get yaw() { return yaw; }, set yaw(a) { yaw = a; },
    get pitch() { return pitch; }, set pitch(a) { pitch = a; },
    get hp() { return hp; }, set hp(n) { hp = n; },
    get velocity() { return mover.pace; },
    get facing() { return mover.facing; },
    get aiming() { return mover.aiming; },
    get running() { return mover.running; },
    get crouched() { return mover.low > 0.5; },
    get inCover() { return !!mover.cover && !mover.aiming; },
    get busy() { return !['free', 'cover'].includes(mover.state) || mover.running; },
    /** On her knees in a wave she fights on: the kill that gets her up has to be hers. */
    get fighting() { return hp <= 0 && mover.state === 'down' && S.horde?.phase === 'down'; },
    get canFire() { return (hp > 0 ? !api.busy : api.fighting) && !S.weapons?.cooking; },
    damage, revive, reset,
    recoil(p, y, k) {
      // The gun's own jump comes from weapons.kick; this is only its wander.
      anim.recoil(0, y, 0);
      cam.recoil(p, y);
      // Part of the climb is the player's to pull down again.
      pitch = clamp(pitch + p * 0.35, -1.1, 1.1); yaw += y * 0.35;
    },

    update(dt) {
      if (!api.control) return;
      const alive = hp > 0, phase = S.horde?.phase;
      // When the run is lost she goes from her knees to the floor and stays there until the next one.
      if (phase === 'over' && anim.action !== 'collapse') { if (mover.state !== 'down') { mover.exitCover(true); mover.state = 'down'; mover.running = mover.crouch = false; } anim.play('collapse', { blend: 0.35, hold: true, gun: 'drop', left: false }); }
      const i = S.input?.move && (alive || api.fighting) && phase !== 'menu' && phase !== 'over' && !api.hold ? S.input : held;
      const slow = friction(i.look, dt) * (mover.aiming ? 0.62 : 1) * api.sensitivity;
      yaw = wrap(yaw - i.look.x * slow);
      pitch = clamp(pitch - i.look.y * slow, -1.1, 1.0);
      if (i.pressed('shoulder')) cam.shoulder = -cam.shoulder;

      const venting = !!S.weapons?.venting, cooking = !!S.weapons?.cooking;
      // A click always gives its round, although the gun may still be on its way up: the press is kept for that gun for 0.3 s.
      if (i.pressed('fire')) { owed = 0.3; owing = S.weapons?.current; } else owed = i === held || S.weapons?.current !== owing ? 0 : Math.max(0, owed - dt);
      const aim = i.down('aim') && !cooking, fire = i.down('fire') || owed > 0;
      mover.slow = venting ? 0.8 : 1;
      mover.update(dt, { x: i.move.x, y: i.move.y, yaw, aim, fire: fire && !venting, run: i.down('run') && !venting, evade: alive && i.pressed('evade'), grab: alive && i.pressed('grab'), hold: !!i.usingPad, spend: i.spend, melee: alive && i.pressed('melee'), crouch: alive && i.pressed('crouch'), busy: cooking });

      fireT = fire && api.canFire ? 0.9 : Math.max(0, fireT - dt);
      // The gun has to be up before the first round goes, or it would leave the muzzle sideways.
      if (fire && api.canFire && anim.weights.vent < 0.35 && anim.raised > 0.88 && S.weapons?.fire?.()) owed = 0;
      if (cooking !== pose.cooking) { pose.cooking = cooking; if (cooking) anim.throwHold(); else anim.throwRelease(); }

      calm += dt;
      if (alive && calm > HEALTH.delay && hp < HEALTH.max) hp = Math.min(HEALTH.max, hp + HEALTH.rate * dt);
      heat += ((S.weapons?.heat || 0) - heat) * ease(1.6, dt);
      rig.setHeat(heat);
    },

    lateUpdate(dt) {
      carry();
      if (api.control) {
        const b = mover.body;
        draw.copy(b.pos); draw.y += b.stepOffset || 0;
        pose.facing = mover.facing; pose.grounded = b.grounded || mover.state === 'vault'; pose.fall = mover.fall;
        pose.aimYaw = yaw; pose.aimPitch = pitch; pose.aim = mover.aiming; pose.firing = fireT > 0 && !mover.blind; pose.run = mover.running;
        pose.low = mover.low; pose.cover = mover.cover; pose.coverSide = mover.coverSide; pose.plant = mover.plant; pose.over = mover.over; pose.braced = mover.braced; pose.wall = mover.wall; pose.blind = mover.blind; pose.lean = mover.lean;
        pose.vent = !!S.weapons?.venting; pose.trigger = (S.input?.down?.('fire') || owed > 0) && api.canFire ? 1 : 0;
        pose.weapon = armed; pose.close = cam.enabled ? cam.close : 0; pose.shoulder = cam.shoulder; pose.lens.copy(cam.position).sub(draw);
        anim.update(dt, pose);
        if (armed) stow.settle(dt, S.weapons.guns, S.weapons.held?.id || null, anim.swapping, draw.y, cam.enabled ? cam.fade : 1, anim.balled, anim.weights.aim, anim.weights.low);
        const c = mover.cover;
        const frame = hp <= 0 ? (mover.aiming ? 'downAim' : 'down') : mover.state === 'roll' && mover.t < 0.42 ? 'roll' : mover.state === 'melee' && mover.t < 0.62 ? 'melee' : mover.running ? 'run' : mover.crouch ? (mover.aiming ? 'crouchAim' : 'crouch') : c ? (mover.aiming ? (c.high ? 'aim' : 'lowAim') : c.high ? 'high' : Math.sin(yaw) * c.normal.x + Math.cos(yaw) * c.normal.z > 0.3 ? 'over' : 'low') : mover.aiming ? 'aim' : 'walk';
        const engaged = mover.aiming || pose.firing || mover.blind;
        cam.update(dt, { pos: draw, vel: mover.pace, yaw, pitch, frame, engaged, firing: pose.firing, phase: anim.phase, fovScale: api.fov / 62 });
        // World props between the lens and her thin out; the floor, guns and enemies never do.
        ctx.systems.materials.setView?.(ctx.camera, draw);
        if (cam.enabled) rig.setFade(cam.fade);
        // The gun in her hands follows, but never so far that she seems to hold nothing, and not while she aims past the lens.
        const solid = !cam.enabled || (mover.aiming && cam.distance > 0.5) ? 1 : Math.max(0.35, cam.fade);
        thin += (solid - thin) * ease(14, dt);
        if (S.weapons?.held) S.weapons.held.object.userData.fade.value = thin > 0.99 ? 1 : thin;
        // The flasks on her hip share one value.
        if (spare.length) spare[0].userData.fade.value = cam.enabled ? cam.fade : 1;
      }
      throwPoint.setFromMatrixPosition(rig.bones.handL.matrixWorld);
      throwPoint.y -= rig.tilt.position.y;
      const w = S.world?.roofAt ? (S.world.roofAt(draw.x, draw.z) == null ? 1 : 0) : 0.35;
      wet += (w - wet) * ease(0.25, dt);
      rig.setWet(wet);
    },

    dispose() { S.physics?.unregisterHitVolumes?.(api); S.physics?.removeCapsule?.(mover.body); rig.root.removeFromParent(); rig.dispose(); },
  };

  // Keep shots on the original motion path. The clearance of the pack
  // runners belongs to the visible model only.
  const hitBone = (name) => {
    const source = rig.bones[name], poseMatrix = new THREE.Matrix4();
    return {
      name,
      updateWorldMatrix() { source.updateWorldMatrix(true, false); },
      get matrixWorld() {
        const lift = rig.tilt.position.y;
        if (!lift) return source.matrixWorld;
        poseMatrix.copy(source.matrixWorld);
        poseMatrix.elements[13] -= lift;
        return poseMatrix;
      },
    };
  };
  const len = (a, c) => rig.rest[c].clone().sub(rig.rest[a]);
  const cap = (bone, to, radius, part) => ({ shape: 'capsule', bone: hitBone(bone), a: new V(), b: len(bone, to), radius, part });
  S.physics?.registerHitVolumes?.(api, 4, [
    { shape: 'sphere', bone: hitBone('head'), center: new V(0, 0.16, 0.01), radius: 0.17, part: 'head' },
    { shape: 'capsule', bone: hitBone('chest'), a: new V(0, -0.02, 0), b: new V(0, 0.12, -0.04), radius: 0.23, part: 'chest' }, cap('hips', 'spine', 0.2, 'hips'),
    ...['L', 'R'].flatMap((s) => [cap(`upperLeg${s}`, `lowerLeg${s}`, 0.1, `upperLeg${s}`), cap(`lowerLeg${s}`, `foot${s}`, 0.085, `lowerLeg${s}`), cap(`upperArm${s}`, `lowerArm${s}`, 0.085, `upperArm${s}`)]),
  ]);

  reset();
  // Include the hand and belt flasks in the first draw, including the hidden throwing pose.
  carry();
  return api;
}
