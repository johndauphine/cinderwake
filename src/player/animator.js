/**
 * Turns movement state into a pose. From the bottom up:
 *   1. locomotion   captured gaits mixed by speed at a shared phase; the pelvis turns toward the direction of travel
 *   2. actions      full-body clips (roll, vault, melee, down) over the locomotion
 *   3. feet         planted feet are held in the world, everything else is solved from the ankles up
 *   4. torso        looks and leans where the player aims, with hit and landing springs
 *   5. weapon       floats between carrying poses and the aim line; both hands are solved on to it
 *   6. loose parts  hoses, pouches, skirts and pauldrons trail on springs
 * Changes of source fade from the last pose shown, so nothing pops. All rotations are in model space until the end.
 */
import * as THREE from 'three';
import { ANKLE_L, ANKLE_R, B, BONES, HIPS, PARENT, blendFrames, createFrame, quatAt } from './motion.js';
import { limbs } from './poses.js';
import { Spring, Spring3, ease, wrap } from './solve.js';

const V = THREE.Vector3, Q = THREE.Quaternion;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), clamp01 = (x) => clamp(x, 0, 1);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);

const GAITS = ['stroll', 'walk', 'walkfast', 'run', 'sprint'];
/** Quarter turn of the chest away from the lead hand, as a rifle is held. */
const BLADE = -0.42;

/**
 * Where the gun is carried: grip position from the chest joint and [pitch, yaw, roll], in the chest frame with the
 * blade turn removed. + pitch lowers the muzzle, + yaw points it to the character's left.
 */
const CARRY = {
  ready: { p: [-0.13, 0.03, 0.31], e: [0.42, 0.55, 0.12] },
  run: { p: [-0.15, -0.03, 0.25], e: [-0.42, 0.95, 0.3] },
  cover: { p: [-0.13, 0.08, 0.25], e: [-1.0, 0.25, 0.1] },
  tuck: { p: [-0.1, -0.02, 0.24], e: [-0.5, 0.9, 0.2] },
  low: { p: [-0.24, -0.3, 0.2], e: [0.75, 0.35, 0.2] },
};
for (const k of Object.values(CARRY)) { k.p = new V(...k.p); k.q = new Q().setFromEuler(new THREE.Euler(...k.e, 'YXZ')); }

/** Hand frames on the gun as [fingers, thumb]; the palm centre sits on the grip. */
const PALM = 0.082, SKIN = 0.034;

export function createAnimator(ctx, rig, clips) {
  const { bones, rest } = rig, limb = limbs(rest);
  const off = (a, b) => rest[b].clone().sub(rest[a]);
  const O = {
    spine: off('hips', 'spine'), chest: off('spine', 'chest'), head: off('chest', 'head'),
    L: { hip: off('hips', 'upperLegL'), clav: off('chest', 'clavicleL'), arm: off('clavicleL', 'upperArmL') },
    R: { hip: off('hips', 'upperLegR'), clav: off('chest', 'clavicleR'), arm: off('clavicleR', 'upperArmR') },
  };

  const F = createFrame(), T1 = createFrame(), T2 = createFrame(), A = createFrame(), from = createFrame(), shown = createFrame();
  const M = BONES.map(() => new Q()), P = BONES.map(() => new V());
  const v = new V(), v2 = new V(), v3 = new V(), q = new Q(), q2 = new Q(), q3 = new Q(), e = new THREE.Euler(0, 0, 0, 'YXZ'), m4 = new THREE.Matrix4();
  const euler = (out, pitch, yaw, roll) => out.setFromEuler(e.set(pitch, yaw, roll, 'YXZ'));
  const get = (f, bone, out) => { const k = quatAt(B[bone]); return out.set(f[k], f[k + 1], f[k + 2], f[k + 3]); };

  let phase = 0, back = false, pelvisYaw = 0, travel = 0, fade = 1, fadeTime = 0.2, action = null, actionW = 0, first = true, time = 0;
  let groundDrop = 0, wasAir = false, idleT = 0;
  const w = { low: 0, run: 0, aim: 0, cover: 0, blind: 0, vent: 0, tuck: 0, left: 1, head: 1, move: 0 };
  const spring = {
    dip: new Spring(2.6, 0.62), leanF: new Spring(1.8, 0.8), leanS: new Spring(1.8, 0.8), kick: new Spring(7.5, 0.6), rise: new Spring(6, 0.55), side: new Spring(6, 0.55),
    hitP: new Spring(3.2, 0.5), hitY: new Spring(3.2, 0.5), hitR: new Spring(3.2, 0.5), swayX: new Spring(2.2, 0.55), swayY: new Spring(2.2, 0.55),
  };
  const feet = { L: createFoot('L', ANKLE_L), R: createFoot('R', ANKLE_R) };
  const gun = { pos: new V(), quat: new Q() }, lastVel = new V(), acc = new V();
  let swap = null, throwing = null, lastAim = [0, 0];

  function createFoot(side, slot) {
    return {
      side, slot, sign: side === 'L' ? 1 : -1, want: new V(), prev: new V(), lock: new V(), off: new V(), at: new V(), pole: new V(), quat: new Q(),
      yaw: 0, lockYaw: 0, offYaw: 0, down: false, step: 1, stepFrom: new V(), stepYaw: 0, ball: off(`foot${side}`, `toe${side}`),
    };
  }

  // ---------------------------------------------------------------- 1. locomotion

  function locomotion(dt, s) {
    const c = Math.cos(s.facing), n = Math.sin(s.facing);
    const left = s.vel.x * c - s.vel.z * n, fwd = s.vel.x * n + s.vel.z * c, speed = Math.hypot(left, fwd);
    if (speed > 0.15) {
      const a = Math.atan2(left, fwd), was = back;
      if (Math.abs(a) > 1.95) back = true; else if (Math.abs(a) < 1.35) back = false;
      if (was !== back) cut(0.22);
      const t = back ? wrap(a + Math.PI) : a;
      travel += wrap(t - travel) * ease(14, dt);
      pelvisYaw += (clamp(t, -0.8, 0.8) - pelvisYaw) * ease(9, dt);
    } else pelvisYaw += -pelvisYaw * ease(6, dt);
    w.move += (smooth(0.05, 0.8, speed) - w.move) * ease(12, dt);

    // Neighbouring gaits at the same phase; the mixed stride sets the cadence, so feet cover the ground travelled.
    let i = 0;
    while (i < GAITS.length - 2 && speed > clips[GAITS[i + 1]].speed) i++;
    const g0 = clips[GAITS[i]], g1 = clips[GAITS[i + 1]], u = clamp01((speed - g0.speed) / (g1.speed - g0.speed));
    let stride = mix(g0.speed * g0.duration, g1.speed * g1.duration, u), reach = 1;
    g0.sampleGait(phase, F); g1.sampleGait(phase, T1);
    blendFrames(F, F, T1, u);
    if (w.low > 0.01) {
      const cw = clips.crouchwalk, k = clamp(Math.sqrt(speed / cw.speed), 1, 1.65);
      cw.sampleGait(phase, T1);
      // The captured crouch walk keeps a tall pelvis; the hips come down here and the legs are solved to suit.
      T1[HIPS + 1] -= 0.25;
      blendFrames(F, F, T1, w.low);
      stride = mix(stride, cw.speed * cw.duration, w.low);
      reach = mix(1, k, w.low);
      stride *= reach;
    }
    phase = (((phase + (back ? -1 : 1) * dt * Math.max(speed, g0.speed * 0.9) / stride * (speed > 0.05 ? 1 : 0)) % 1) + 1) % 1;

    if (w.move < 0.999) {
      idleT += dt / clips.idle.duration;
      clips.idle.sample(idleT, T1);
      if (w.low > 0.01) { clips.crouch.sample(idleT * clips.idle.duration / clips.crouch.duration, T2); blendFrames(T1, T1, T2, w.low); }
      // Heavier stance than the capture: wider, and sunk into the knees.
      T1[ANKLE_L] += 0.035; T1[ANKLE_R] -= 0.035; T1[HIPS + 1] -= 0.025;
      blendFrames(F, T1, F, w.move);
    }

    // Turn the legs toward the direction of travel, with each foot swinging along it.
    const p = pelvisYaw * w.move, d = mix(p, travel, w.move);
    for (const slot of [ANKLE_L, ANKLE_R]) {
      const ax = F[slot], az = F[slot + 2] * reach;
      F[slot] = ax * Math.cos(p) + az * Math.sin(d);
      F[slot + 2] = -ax * Math.sin(p) + az * Math.cos(d);
    }
    q.setFromAxisAngle(Y, p);
    for (const b of ['hips', 'upperLegL', 'lowerLegL', 'footL', 'toeL', 'upperLegR', 'lowerLegR', 'footR', 'toeR']) get(F, b, q2).premultiply(q).toArray(F, quatAt(B[b]));
    get(F, 'spine', q2).premultiply(q.setFromAxisAngle(Y, p * 0.45)).toArray(F, quatAt(B.spine));

    F[HIPS + 1] -= 0.018 + 0.03 * w.run;
    return speed;
  }

  // ---------------------------------------------------------------- 2. actions

  /** Fades from the pose on screen into whatever plays next. */
  function cut(t = 0.18) { from.set(shown); fade = 0; fadeTime = t; }

  /** opts: dur (seconds), blend, hold (stay on the last frame), loop, gun ('hold' | 'tuck' | 'low'), left (keep the left hand on). */
  function play(name, { dur = clips[name].duration, blend = 0.12, hold = false, loop = false, gun: carry = 'hold', left = true, start = 0, end = 1 } = {}) {
    cut(blend);
    action = { name, clip: clips[name], t: 0, dur, hold, loop, carry, left, start, end };
  }
  function stop(blend = 0.22) { if (action) { cut(blend); action = null; } }

  // ---------------------------------------------------------------- 3. feet

  function plant(f, dt, s, speed, free) {
    const o = f.slot, c = Math.cos(s.facing), n = Math.sin(s.facing);
    f.pole.copy(Z).applyQuaternion(get(F, `upperLeg${f.side}`, q));
    get(F, `foot${f.side}`, f.quat);
    // The ball of the foot is what stays put: the ankle travels as the heel comes up.
    const ball = v.copy(f.ball).applyQuaternion(f.quat), bx = F[o] + ball.x, bz = F[o + 2] + ball.z, height = F[o + 1] + ball.y;
    f.want.set(s.pos.x + bx * c + bz * n, 0, s.pos.z - bx * n + bz * c);
    v.copy(Z).applyQuaternion(f.quat);
    const yaw = s.facing + Math.atan2(v.x, v.z);
    const drift = dt > 0 ? Math.hypot(f.want.x - f.prev.x, f.want.z - f.prev.z) / dt : 0;
    f.prev.copy(f.want);
    if (first) { f.lock.copy(f.want); f.lockYaw = yaw; f.off.set(0, 0, 0); f.offYaw = 0; }

    // In stance the clip carries the foot backward exactly as fast as the body moves on, so it stands still.
    const slow = drift < 0.3 + speed * (f.down ? 0.55 : 0.32), down = !free && height < 0.1 && (speed < 0.15 || slow);
    if (down && !f.down) {
      f.lock.copy(f.want).add(f.off); f.lockYaw = yaw + f.offYaw;
      if (speed > 0.4 && !first) s.onStep?.(f.lock, clamp(speed / 5, 0.35, 1));
    }
    f.down = down;
    let lift = 0;
    if (down) {
      f.off.copy(f.lock).sub(f.want); f.offYaw = wrap(f.lockYaw - yaw);
      const err = f.off.length(), other = feet[f.side === 'L' ? 'R' : 'L'];
      if (speed < 0.15) {
        if (f.step >= 1 && other.step >= 1 && (err > 0.12 || Math.abs(f.offYaw) > 0.5)) { f.step = 0; f.stepFrom.copy(f.off); f.stepYaw = f.offYaw; }
      } else if (err > 0.26) { f.down = false; }
      if (f.step < 1) {
        f.step = Math.min(1, f.step + dt / 0.3);
        const k = 1 - smooth(0, 1, f.step);
        f.off.copy(f.stepFrom).multiplyScalar(k); f.offYaw = f.stepYaw * k;
        f.lock.copy(f.want).add(f.off); f.lockYaw = yaw + f.offYaw;
        lift = 0.07 * Math.sin(Math.PI * f.step);
        if (f.step >= 1) s.onStep?.(f.lock, 0.5);
      }
    } else {
      f.step = 1;
      const k = Math.exp(-dt * (free ? 20 : 11));
      f.off.multiplyScalar(k); f.offYaw *= k;
    }
    const g = free ? 0 : clamp(s.ground(f.want.x + f.off.x, f.want.z + f.off.z) - s.pos.y, -0.4, 0.4);
    f.at.set(F[o] + f.off.x * c - f.off.z * n, F[o + 1] + lift + g, F[o + 2] + f.off.x * n + f.off.z * c);
    q.setFromAxisAngle(Y, f.offYaw);
    f.quat.premultiply(q); f.pole.applyQuaternion(q);
    get(F, `toe${f.side}`, M[B[`toe${f.side}`]]).premultiply(q);
    return g;
  }

  // ---------------------------------------------------------------- 5. weapon and hands

  const FR = { f: new V(), t: new V(), p: new V() }, handInv = {};
  for (const s of ['L', 'R']) {
    const f = off(`lowerArm${s}`, `hand${s}`).normalize(), t = new V(0, 0, 1);
    handInv[s] = new Q().setFromRotationMatrix(m4.makeBasis(f, t, new V().crossVectors(f, t))).invert();
  }
  /** Hand rotation from finger and thumb directions in a frame; also returns the wrist for a palm centre. */
  function hand(side, frame, fingers, thumb, centre, outQ, outP) {
    FR.f.copy(fingers).normalize(); FR.t.copy(thumb).addScaledVector(FR.f, -thumb.dot(FR.f)).normalize(); FR.p.crossVectors(FR.f, FR.t);
    outQ.setFromRotationMatrix(m4.makeBasis(FR.f, FR.t, FR.p)).multiply(handInv[side]).premultiply(frame);
    // The cross product is the palm on the left hand and the back of the hand on the right.
    outP.copy(FR.f).multiplyScalar(-PALM).addScaledVector(FR.p, side === 'L' ? -SKIN : SKIN).applyQuaternion(frame).add(centre);
  }

  const GRIP = { f: new V(0.12, -0.38, 0.9), t: new V(0.1, 0.9, 0.4) }, FORE = { f: new V(-0.72, 0.16, 0.66), t: new V(0.66, 0.1, 0.72) };
  const support = new V(), wrist = { L: new V(), R: new V() }, handQ = { L: new Q(), R: new Q() }, shoulder = { L: new V(), R: new V() };
  const upQ = new Q(), loQ = new Q(), joint = new V(), pole = new V(), rel = new Q(), axis = new V();

  function arm(side, weight) {
    const s = side === 'L' ? 1 : -1, iU = B[`upperArm${side}`], iL = B[`lowerArm${side}`], iH = B[`hand${side}`];
    get(F, `upperArm${side}`, M[iU]); get(F, `lowerArm${side}`, M[iL]); get(F, `hand${side}`, M[iH]);
    if (weight < 0.001) return;
    pole.set(s * 0.75, -0.8, -0.45).applyQuaternion(M[B.chest]);
    limb[`arm${side}`].solve(shoulder[side], wrist[side], pole, upQ, loQ, joint, 0.02);
    // The forearm carries half the turn of the hand, as the two bones in it do.
    axis.copy(rest[`hand${side}`]).sub(rest[`lowerArm${side}`]).normalize();
    rel.copy(loQ).invert().multiply(handQ[side]);
    if (rel.w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w);
    const twist = 2 * Math.atan2(rel.x * axis.x + rel.y * axis.y + rel.z * axis.z, rel.w);
    loQ.multiply(q.setFromAxisAngle(axis, clamp(twist, -2.4, 2.4) * 0.5));
    M[iU].slerp(upQ, weight); M[iL].slerp(loQ, weight); M[iH].slerp(handQ[side], weight);
  }

  const CURL = { index: [0.55, 0.75, 0.45], middle: [0.95, 1.15, 0.7], ring: [1.0, 1.2, 0.75], pinky: [1.05, 1.2, 0.75] };
  function fingers(side, grip, trigger) {
    const s = side === 'L' ? -1 : 1;
    for (const f in CURL) for (let i = 0; i < 3; i++) {
      const relaxed = 0.22 + 0.08 * i, held = side === 'L' ? CURL.middle[i] * 0.72 : CURL[f][i] + (f === 'index' ? trigger * 0.22 : 0);
      bones[`${f}${side}${i + 1}`].quaternion.setFromAxisAngle(Z, s * mix(relaxed, held, grip));
    }
    for (let i = 0; i < 3; i++) bones[`thumb${side}${i + 1}`].quaternion.setFromEuler(e.set(-0.18 * grip, 0, s * mix(0.08, 0.36, grip) * (i ? 1 : 0.6), 'YXZ'));
  }

  // ---------------------------------------------------------------- 6. loose parts

  const loose = Object.entries({
    hoseA: [[0, 0.02, -0.16], 3.4, 0.34, 0.25], hoseB: [[0, 0.02, -0.16], 3.1, 0.34, 0.25], hoseC: [[0, -0.16, 0], 3, 0.3, 0.3], hoseD: [[0, -0.12, 0.03], 3.6, 0.34, 0.25],
    pouchL: [[0, -0.14, 0], 3.6, 0.3, 0.3], pouchR: [[0, -0.14, 0], 3.4, 0.3, 0.3], pouchSide: [[0, -0.14, 0], 3.2, 0.3, 0.3], flask: [[0, -0.14, 0], 3, 0.26, 0.4],
    flapL: [[0, -0.2, 0], 2.4, 0.34, 0.6], flapR: [[0, -0.2, 0], 2.5, 0.34, 0.6], fauldL: [[0, -0.2, 0], 3, 0.4, 0.4], fauldR: [[0, -0.2, 0], 3.1, 0.4, 0.4], apron: [[0, -0.18, 0], 2.7, 0.34, 0.5],
    pauldronL: [[0.14, 0, 0], 5, 0.42, 0.16], pauldronR: [[-0.14, 0, 0], 5.3, 0.42, 0.16],
  }).map(([name, [tip, freq, damp, max]]) => ({ bone: bones[name], tip: new V(...tip), dir: new V(...tip).normalize(), s: new Spring3(freq, damp), max, name, lead: new Q() }));

  function settle(dt) {
    for (const l of loose) {
      const parent = l.bone.parent, thigh = /^(flap|fauld)(.)/.exec(l.name);
      l.lead.identity();
      // Skirts are pushed by the legs under them; pauldrons ride up with the arm.
      if (thigh) {
        v.set(0, -1, 0).applyQuaternion(q.copy(M[B.hips]).invert().multiply(M[B[`upperLeg${thigh[2]}`]]));
        const swing = Math.atan2(v.z, -v.y), out = Math.atan2(v.x, -v.y);
        if (thigh[1] === 'flap') l.lead.setFromAxisAngle(X, Math.max(0, -swing) * 0.85 + 0.75 * w.low); else euler(l.lead, -swing * 0.35, 0, thigh[2] === 'L' ? Math.max(0, out) : Math.min(0, out));
      } else if (l.name === 'apron') {
        let most = 0;
        for (const s of ['L', 'R']) { v.set(0, -1, 0).applyQuaternion(q.copy(M[B.hips]).invert().multiply(M[B[`upperLeg${s}`]])); most = Math.max(most, Math.atan2(v.z, -v.y)); }
        l.lead.setFromAxisAngle(X, -Math.min(1.5, most * 0.8));
      } else if (l.name.startsWith('pauldron')) {
        const s = l.name.slice(-1);
        q.copy(M[B.chest]).invert().multiply(M[B[`upperArm${s}`]]);
        l.lead.slerp(q, 0.2);
      }
      v.copy(l.tip).applyQuaternion(l.lead).add(l.bone.position).applyMatrix4(parent.matrixWorld);
      if (first || l.s.x.distanceToSquared(v) > 4) l.s.set(v);
      l.s.step(dt, v);
      v2.copy(l.s.x).applyMatrix4(m4.copy(parent.matrixWorld).invert()).sub(l.bone.position).normalize();
      v3.copy(l.dir).applyQuaternion(l.lead);
      const a = v3.angleTo(v2);
      q.setFromUnitVectors(v3, v2);
      if (a > l.max) { q2.identity(); q.copy(q2.slerp(q, l.max / a)); }
      l.bone.quaternion.copy(q).multiply(l.lead);
    }
  }

  // ---------------------------------------------------------------- frame

  /**
   * s: pos (feet, drawn), facing, vel, ground(x, z), grounded, aimYaw, aimPitch, aim, firing, run, low, cover, coverSide,
   * lean, blind, vent (0..1), weapon (Object3D or null), trigger, onStep(pos, gain)
   */
  function update(dt, s) {
    time += dt;
    const to = (key, goal, rate) => { w[key] += (goal - w[key]) * ease(rate, dt); return w[key]; };
    to('low', s.low, 11); to('run', s.run ? 1 : 0, 7); to('aim', s.aim ? 1 : s.firing ? 0.92 : 0, s.aim || s.firing ? 16 : 7);
    to('cover', s.cover && !s.aim && !s.blind ? 1 : 0, 10); to('blind', s.blind ? 1 : 0, 15); to('vent', s.vent > 0 ? 1 : 0, 10);

    const speed = locomotion(dt, s);
    if (action) {
      action.t += dt / action.dur;
      if (action.t >= 1 && !action.hold && !action.loop) stop();
    }
    if (action) { action.clip.sample(mix(action.start, action.end, action.loop ? action.t : Math.min(1, action.t)), A); F.set(A); }
    const full = !!action;
    actionW += ((full ? 1 : 0) - actionW) * ease(14, dt);
    if (fade < 1) {
      fade = Math.min(1, fade + dt / fadeTime);
      blendFrames(F, from, F, smooth(0, 1, fade));
    }
    shown.set(F);

    // Weight: the trunk trails changes of speed, and landings and starts load the knees.
    acc.copy(s.vel).sub(lastVel).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 16); lastVel.copy(s.vel);
    const c = Math.cos(s.facing), n = Math.sin(s.facing);
    const aL = acc.x * c - acc.z * n, aF = acc.x * n + acc.z * c;
    spring.leanF.step(dt, clamp(aF * 0.014, -0.16, 0.2)); spring.leanS.step(dt, clamp(-aL * 0.012, -0.14, 0.14));
    if (s.grounded && wasAir) spring.dip.kick(-clamp(s.fall || 2, 1, 7) * 0.45);
    wasAir = !s.grounded;
    spring.dip.step(dt, 0);

    // Feet, then the pelvis over them.
    const gl = plant(feet.L, dt, s, speed, full || !s.grounded), gr = plant(feet.R, dt, s, speed, full || !s.grounded);
    groundDrop += (Math.min(0, gl, gr) - groundDrop) * ease(10, dt);
    const calm = 1 - actionW, hips = P[0].set(F[0], F[1] + groundDrop + spring.dip.x * calm, F[2]);
    hips.x += (s.lean || 0) * 0.1 * calm;
    get(F, 'hips', M[B.hips]).premultiply(euler(q, spring.leanF.x * 0.5 * calm, 0, spring.leanS.x * 0.6 * calm));
    if (!full) for (const f of [feet.L, feet.R]) {
      v.copy(O[f.side].hip).applyQuaternion(M[B.hips]).add(hips);
      const max = (limb[`leg${f.side}`].a + limb[`leg${f.side}`].b) * 0.992, flat = Math.min(max * 0.98, Math.hypot(v.x - f.at.x, v.z - f.at.z)), over = v.y - f.at.y - Math.sqrt(max * max - flat * flat);
      if (over > 0) hips.y -= Math.min(over, 0.22);
    }
    for (const f of [feet.L, feet.R]) {
      v.copy(O[f.side].hip).applyQuaternion(M[B.hips]).add(hips);
      limb[`leg${f.side}`].solve(v, f.at, f.pole, M[B[`upperLeg${f.side}`]], M[B[`lowerLeg${f.side}`]], joint, 0.012);
      M[B[`foot${f.side}`]].copy(f.quat);
    }

    // Trunk: aim, blade and hit springs over the captured sway.
    const aimYaw = clamp(wrap(s.aimYaw - s.facing), -1.7, 1.7), pitch = s.aimPitch;
    for (const k of ['hitP', 'hitY', 'hitR']) spring[k].step(dt, 0);
    const steer = calm * mix(mix(0.62, 0.22, w.run), 1, Math.max(w.aim, w.blind * 0.6)) * (1 - 0.35 * w.cover);
    const chest = get(F, 'chest', M[B.chest]);
    const crouchLean = 0.2 * w.low * (1 - w.aim);
    euler(q, -pitch * mix(0.25, 0.62, w.aim) + 0.09 + 0.2 * w.run + crouchLean, aimYaw * 0.88 + BLADE * (1 - 0.35 * w.run), (s.lean || 0) * -0.16);
    chest.slerp(q, steer);
    chest.multiply(euler(q, spring.hitP.x + spring.leanF.x * calm, spring.hitY.x, spring.hitR.x + spring.leanS.x * calm));
    M[B.spine].copy(M[B.hips]).slerp(chest, 0.52);
    if (actionW > 0.01) M[B.spine].slerp(get(F, 'spine', q), actionW);
    const head = get(F, 'head', M[B.head]);
    to('head', full && action.name !== 'melee' ? 0 : 1, 9);
    euler(q, -pitch * 0.85 + 0.04 + 0.05 * w.aim, clamp(aimYaw, -1.35, 1.35), -0.07 * w.aim);
    head.slerp(q, 0.9 * w.head);
    head.multiply(euler(q, spring.hitP.x * -0.4, spring.hitY.x * 0.5, spring.hitR.x * 0.6));

    P[1].copy(O.spine).applyQuaternion(M[0]).add(hips);
    P[2].copy(O.chest).applyQuaternion(M[1]).add(P[1]);
    for (const side of ['L', 'R']) {
      const i = B[`clavicle${side}`], sg = side === 'L' ? 1 : -1;
      get(F, `clavicle${side}`, M[i]).slerp(chest, calm);
      // Both shoulders come forward and up around a shouldered gun.
      M[i].multiply(euler(q, 0, -sg * 0.16 * Math.max(w.aim, 0.4) * calm, sg * 0.1 * w.aim * calm));
      shoulder[side].copy(O[side].arm).applyQuaternion(M[i]).add(v.copy(O[side].clav).applyQuaternion(chest)).add(P[2]);
    }

    hold(dt, s, aimYaw, pitch, speed);
    write(dt, s);
    first = false;
  }

  const frameQ = new Q(), levelQ = new Q(), aimQ = new Q(), pivot = new V(), tmpQ = new Q(), tmpP = new V(), clipWrist = new V();
  function hold(dt, s, aimYaw, pitch, speed) {
    const chest = M[B.chest];
    frameQ.copy(chest).multiply(q.setFromAxisAngle(Y, -BLADE));
    // Hung at the side, the gun keeps level with the ground however far the chest folds.
    v.copy(Z).applyQuaternion(frameQ);
    levelQ.setFromAxisAngle(Y, Math.atan2(v.x, v.z));
    const pose = (name, weight) => {
      if (weight < 0.001) return;
      const k = CARRY[name], base = name === 'low' ? levelQ : frameQ;
      tmpP.copy(k.p).applyQuaternion(base).add(P[2]); tmpQ.copy(base).multiply(k.q);
      gun.pos.lerp(tmpP, weight); gun.quat.slerp(tmpQ, weight);
    };
    pose('ready', 1); pose('run', w.run); pose('cover', w.cover);
    const carry = action?.carry;
    to3('tuck', carry === 'tuck' || carry === 'low' ? 1 : 0, 14, dt);
    pose(carry === 'low' ? 'low' : 'tuck', w.tuck);

    // The aim line turns about the shoulder pocket, so the stock stays seated at any pitch.
    const steady = Math.max(w.aim * (1 - w.tuck), w.blind);
    if (steady > 0.001) {
      euler(aimQ, -pitch, aimYaw, 0);
      pivot.set(-0.135, 0.17, 0.05).applyQuaternion(frameQ).add(P[2]);
      tmpP.set(0, 0.015, 0.33).applyQuaternion(aimQ).add(pivot);
      if (w.blind > 0.001) {
        // Over the top of low cover, or round the side of high cover, with the head kept down.
        v.set(s.cover?.high ? s.coverSide * 0.34 : -0.06, s.cover?.high ? 0.12 : 0.47, 0.3).applyQuaternion(q.setFromAxisAngle(Y, aimYaw)).add(P[2]);
        tmpP.lerp(v, w.blind);
      }
      gun.pos.lerp(tmpP, steady); gun.quat.slerp(aimQ, steady);
    }

    // Breath, footfall and turn lag. Aiming calms all three.
    const a = phase * Math.PI * 2, loose_ = 1 - 0.8 * w.aim, bob = Math.min(1, speed / 4) * w.move * loose_;
    const dy = clamp(wrap(s.aimYaw - lastAim[0]) / Math.max(dt, 1e-3), -7, 7), dp = clamp((pitch - lastAim[1]) / Math.max(dt, 1e-3), -7, 7);
    lastAim = [s.aimYaw, pitch];
    spring.swayX.step(dt, -dy * 0.012); spring.swayY.step(dt, dp * 0.01);
    spring.kick.step(dt, 0); spring.rise.step(dt, 0); spring.side.step(dt, 0);
    v.set(Math.sin(a) * 0.014 * bob, Math.sin(2 * a + 0.6) * 0.012 * bob + Math.sin(time * 1.7) * 0.003, 0).applyQuaternion(frameQ);
    gun.pos.add(v);
    gun.quat.multiply(euler(q, spring.swayY.x - spring.rise.x + Math.sin(2 * a) * 0.02 * bob + Math.sin(time * 1.7 + 0.5) * 0.004, spring.swayX.x + spring.side.x + Math.sin(a) * 0.03 * bob, spring.swayX.x * 0.8));

    // Vent: rolled open and drawn in, with a shake while the pressure drops.
    if (w.vent > 0.001) {
      gun.quat.multiply(euler(q, -0.3 * w.vent, 0.16 * w.vent, 0.62 * w.vent));
      gun.pos.add(v.set(0.03, 0.04, -0.05).multiplyScalar(w.vent).applyQuaternion(frameQ));
      if (s.vent > 0.05 && s.vent < 0.75) gun.pos.y += Math.sin(time * 71) * 0.0016;
    }
    let left = action && !action.left ? 0 : 1;
    if (action?.name === 'melee') {
      // Drawn back to the hip, driven home behind the wedge, wrenched, recovered.
      const t = action.t, pull = smooth(0, 0.2, t) * (1 - smooth(0.24, 0.38, t)), drive = smooth(0.24, 0.38, t) * (1 - smooth(0.56, 0.9, t)), wrench = smooth(0.4, 0.5, t) * (1 - smooth(0.56, 0.8, t)), k = Math.max(pull, drive);
      euler(aimQ, 0.05 - 0.2 * pull - pitch * 0.4, aimYaw * 0.5, -0.5 * wrench + 0.2 * pull);
      tmpP.set(-0.16 + 0.1 * drive, 0.0 + 0.1 * drive, 0.16 + 0.34 * drive - 0.06 * pull).applyQuaternion(q.setFromAxisAngle(Y, aimYaw * 0.5)).add(P[2]);
      gun.pos.lerp(tmpP, k); gun.quat.slerp(aimQ, k);
    }
    // Swap: the old gun drops to the hip, the new one comes up from there.
    if (swap) {
      swap.t += dt / 0.42;
      const k = swap.t < 0.45 ? smooth(0, 0.45, swap.t) : 1 - smooth(0.45, 1, swap.t), show = swap.t >= 0.45;
      if (swap.old) swap.old.visible = !show;
      if (swap.now) swap.now.visible = show;
      pose('low', k);
      if (swap.t >= 1) swap = null;
    }
    gun.pos.addScaledVector(v.set(0, 0, 1).applyQuaternion(gun.quat), -spring.kick.x);

    if (throwing) {
      throwing.t += dt;
      const t = throwing.t;
      if (throwing.release === null) throwing.k = Math.min(1, throwing.k + dt / 0.22);
      else { throwing.release += dt; if (throwing.release > 0.55) throwing = null; }
      if (throwing || t < 0) left = 0;
    }
    to3('left', left, left ? 9 : 16, dt);

    rig.socket.position.copy(gun.pos); rig.socket.quaternion.copy(gun.quat);
    const armed = s.weapon ? 1 : 0;
    hand('R', gun.quat, GRIP.f, GRIP.t, gun.pos, handQ.R, wrist.R);
    const node = s.weapon?.userData.supportNode ?? (s.weapon ? (s.weapon.userData.supportNode = s.weapon.getObjectByName('support')) : null);
    if (node) support.copy(node.position); else support.set(0, 0.015, 0.31);
    support.applyQuaternion(gun.quat).add(gun.pos);
    hand('L', gun.quat, FORE.f, FORE.t, support, handQ.L, wrist.L);
    let holdL = w.left * armed;
    if (throwing) {
      // Wound up behind the helmet, then over the top.
      const r = throwing.release === null ? 0 : smooth(0, 0.16, throwing.release), out = throwing.release === null ? 0 : smooth(0.2, 0.55, throwing.release);
      q3.setFromAxisAngle(Y, aimYaw);
      v.set(mix(0.4, 0.16, r), mix(0.42, 0.32, r) + 0.3 * Math.sin(Math.PI * r), mix(-0.14, 0.56, r)).applyQuaternion(q3).add(P[2]);
      const k = smooth(0, 1, throwing.k) * (1 - out);
      wrist.L.lerp(v, k);
      hand('L', q3, v.set(0.1, mix(0.9, -0.2, r), mix(-0.3, 0.9, r)), v2.set(-0.8, 0.3, 0.2), P[2], tmpQ, clipWrist);
      handQ.L.slerp(tmpQ, k);
      holdL = 1;
    }
    arm('R', armed); arm('L', holdL);
    fingers('R', armed, s.trigger || 0); fingers('L', throwing ? (throwing.release > 0.1 ? 0 : 1) : w.left * armed, 0);
  }
  function to3(key, goal, rate, dt) { w[key] += (goal - w[key]) * ease(rate, dt); }

  function write(dt, s) {
    rig.root.position.copy(s.pos); rig.root.rotation.y = s.facing;
    bones.hips.position.copy(P[0]);
    BONES.forEach((name, i) => {
      const b = bones[name];
      if (PARENT[i] < 0) b.quaternion.copy(M[i]); else b.quaternion.copy(M[PARENT[i]]).invert().multiply(M[i]);
    });
    rig.root.updateMatrixWorld(true);
    settle(dt);
  }

  return {
    clips, update, play, stop, cut, weights: w,
    get phase() { return phase; }, set phase(p) { phase = p; },
    get action() { return action?.name || null; }, get actionTime() { return action ? action.t : 0; },
    /** pitch, yaw in radians on the gun; kick in metres back into the shoulder. */
    recoil(pitch, yaw, kick) { spring.rise.kick(pitch * 30); spring.side.kick(yaw * 30); spring.kick.kick(kick * 34); spring.hitP.kick(-kick * 3); },
    /** Knocks the trunk away from a direction given in model space. */
    hit(x, z, k) { spring.hitP.kick(-z * 3.4 * k); spring.hitR.kick(x * 2.6 * k); spring.hitY.kick((x + 0.3) * 2.2 * k); spring.dip.kick(-0.35 * k); },
    dip(k) { spring.dip.kick(-k); },
    swap(old, now) { swap = { t: 0, old, now }; },
    throwHold() { throwing = { t: 0, k: 0, release: null }; },
    throwRelease() { if (throwing) throwing.release = 0; },
    throwCancel() { throwing = null; },
    reset() { first = true; action = null; actionW = 0; throwing = null; pelvisYaw = 0; fade = 1; Object.values(spring).forEach((x) => x.set(0)); w.left = w.head = 1; lastVel.set(0, 0, 0); },
    feet,
  };
}
