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
import { dropOf } from './actions.js';
import { ANKLE_L, ANKLE_R, B, BONES, HIPS, PARENT, blendFrames, createFrame, mirrorClip, quatAt } from './motion.js';
import { limbs } from './poses.js';
import { ARM_MATRIX, FINGERS } from './skeleton.js';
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
 * blade turn removed. + pitch lowers the muzzle, + yaw points it to the character's left. `twist` turns the chest further to
 * the right, which brings the left hand within reach of a gun held out on that side. `aim.p` is the shoulder pocket, where
 * the butt sits: on the chest itself, so it goes back with the shoulder when she turns side-on.
 */
const CARRY = {
  ready: { p: [-0.37, -0.13, 0.15], e: [0.3, -0.48, 0.1], twist: -0.72 },
  run: { p: [-0.39, -0.08, 0.15], e: [-0.2, -0.55, 0], twist: -0.6 },
  aim: { p: [-0.205, 0.17, 0.15], e: [0, 0, 0], twist: -0.36 },
  cover: { p: [-0.14, -0.08, 0.27], e: [-0.2, 0.95, 0.15] },
  wall: { p: [-0.15, -0.06, 0.27], e: [-0.36, 0.92, 0.25] },
  tuck: { p: [-0.22, 0.06, 0.27], e: [-0.12, 1.4, 0.1] },
  roll: { p: [-0.245, 0.02, 0.30], e: [0.18, 1.49, 0.08] },
  low: { p: [-0.24, -0.3, 0.2], e: [0.75, 0.35, 0.2] },
  crouch: { p: [-0.37, -0.06, 0.17], e: [0.1, -0.42, 0.1] },
  brace: { p: [-0.25, -0.16, 0.17], e: [-1.16, 0.12, 0.1] },
};
for (const k of Object.values(CARRY)) { k.p = new V(...k.p); k.q = new Q().setFromEuler(new THREE.Euler(...k.e, 'YXZ')); }

/** Hand frames on the gun as [fingers, thumb]; the palm centre sits on the grip. */
const PALM = 0.082, SKIN = 0.034, FLESH = 0.025;

/**
 * How a hand closes, by what it holds. f and t are finger and thumb directions on the node's own axes (+Z along the
 * barrel, +Y out toward the palm); `at` is how far down the hand the thing lies. Thumb: directions of its three bones in
 * the left hand's space (palm -X, thumb side +Z, fingers -Y).
 */
const HOLD = {
  handguard: { f: [0.94, 0, 0.34], t: [-0.34, 0, 0.94], at: 0.084, thumb: [[-0.42, -0.5, 0.76], [-0.48, -0.66, 0.58], [-0.18, -0.84, 0.5]] },
  bar: { f: [0.95, 0, 0.3], t: [-0.3, 0, 0.95], at: 0.09, thumb: [[-0.42, -0.5, 0.76], [-0.48, -0.66, 0.58], [-0.18, -0.84, 0.5]] },
  vertical: { f: [0, 0, 1], t: [-1, 0, 0], at: 0.09, thumb: [[-0.62, -0.5, 0.6], [-0.78, -0.6, 0.18], [-0.5, -0.86, -0.08]] },
  pull: { f: [-1, 0, 0], t: [0, 0, -1], at: 0.098, thumb: [[-0.66, -0.55, 0.5], [-0.66, -0.75, 0.05], [-0.3, -0.94, -0.16]] },
  pistol: { thumb: [[-0.66, -0.5, 0.56], [-0.72, -0.68, 0.12], [-0.42, -0.9, -0.08]] },
  loose: { thumb: [[-0.42, -0.76, 0.5], [-0.56, -0.76, 0.32], [-0.66, -0.73, 0.18]] },
  flask: { thumb: [[-0.6, -0.3, 0.74], [-0.86, -0.1, 0.5], [-0.98, 0.04, 0.2]] },
};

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

  let phase = 0, back = false, pelvisYaw = 0, travel = 0, fade = 1, fadeTime = 0.2, action = null, actionW = 0, first = true, time = 0, balled = 0;
  let groundDrop = 0, wasAir = false, idleT = 0;
  const STILL = { back: 0, rise: 0, roll: 0 }, armedNow = (s) => !!s.weapon;
  /** Chest turn asked for beyond the blade, and how much of both is really there this frame. */
  let twist = 0, turned = 0, slip = 0;
  /** How far the left hand is on its way to the vent bar. */
  let bar = 0, venting = false;
  const w = { hip: 1, near: 0, brace: 0, low: 0, run: 0, aim: 0, cover: 0, blind: 0, vent: 0, tuck: 0, left: 1, head: 1, move: 0, press: 0, kneel: 0 };
  const spring = {
    elbow: new Spring(4.8, 0.68),
    dip: new Spring(2.6, 0.62), leanF: new Spring(1.8, 0.8), leanS: new Spring(1.8, 0.8), kick: new Spring(7.5, 0.6), rise: new Spring(6, 0.55), side: new Spring(6, 0.55),
    hitP: new Spring(3.2, 0.5), hitY: new Spring(3.2, 0.5), hitR: new Spring(3.2, 0.5), swayX: new Spring(2.2, 0.55), swayY: new Spring(2.2, 0.55), headY: new Spring(3.4, 0.7), headP: new Spring(3.4, 0.7),
  };
  /** Into and out of low cover, as captured: a drop curve and the trunk's fold. Without the clips she eases down. */
  const moves = clips.coverIn && clips.coverOut ? { down: dropOf(clips.coverIn), up: dropOf(clips.coverOut) } : null;
  let drop = null, behind = false, bow = 0;
  const dropFrame = createFrame();
  const feet = { L: createFoot('L', ANKLE_L), R: createFoot('R', ANKLE_R) };
  const gun = { pos: new V(), quat: new Q() }, lastVel = new V(), acc = new V();
  const last = { pos: new V(), quat: new Q() };
  let swap = null, throwing = null, lastAim = [0, 0], breath = 0, effort = 0, pant = 0, split = 0, shrug = 0;

  // The captured throw is right-handed and she throws with the left. Its wind-up and release are found from the hand.
  const lob = mirrorClip(clips.lob), cue = { wind: 0.3, let: 0.5 };
  {
    const f = createFrame(), z = [], arm = off('upperArmL', 'lowerArmL'), fore = off('lowerArmL', 'handL'), p = new V(), r = new Q();
    for (let i = 0; i <= 60; i++) {
      lob.sample(i / 60, f);
      const at = (b) => { const k = quatAt(B[b]); return r.set(f[k], f[k + 1], f[k + 2], f[k + 3]); };
      z.push(p.copy(arm).applyQuaternion(at('upperArmL')).z + v.copy(fore).applyQuaternion(at('lowerArmL')).z);
    }
    let fast = 0;
    for (let i = 2; i <= 60; i++) if (z[i] - z[i - 2] > fast) { fast = z[i] - z[i - 2]; cue.let = i / 60; }
    let back = Infinity;
    for (let i = 0; i < cue.let * 60; i++) if (z[i] < back) { back = z[i]; cue.wind = i / 60; }
  }

  /** Captured flinches, laid over whatever else she is doing as turns away from their own first frame. */
  let flinch = null, hits = 0;
  const flinchFrame = createFrame(), flinchRest = createFrame(), dq = new Q(), dirQ = new Q();
  function flinchTurn(bone, gain, out) {
    get(flinchRest, bone, dq).invert();
    out.copy(get(flinchFrame, bone, q3)).multiply(dq);
    if (out.w < 0) out.set(-out.x, -out.y, -out.z, -out.w);
    // The capture is struck from the front; swing its axis round to where this blow came from.
    out.premultiply(dirQ).multiply(q3.copy(dirQ).invert());
    const half = Math.acos(clamp(out.w, -1, 1)), sn = Math.sin(half);
    if (sn < 1e-4) return out.identity();
    const a = clamp(half * gain, 0, 0.23), k = Math.sin(a) / sn;
    return out.set(out.x * k, out.y * k, out.z * k, Math.cos(a));
  }

  function createFoot(side, slot) {
    return {
      side, slot, sign: side === 'L' ? 1 : -1, want: new V(), prev: new V(), lock: new V(), off: new V(), at: new V(), pole: new V(), quat: new Q(),
      yaw: 0, lockYaw: 0, offYaw: 0, down: false, step: 1, stepFrom: new V(), stepYaw: 0, ball: off(`foot${side}`, `toe${side}`),
    };
  }

  // ---------------------------------------------------------------- 1. locomotion

  /** How far the stride trails the pelvis on average. Right for a forward lean, wrong once it is turned sideways. */
  const trail = Object.fromEntries([...GAITS, 'crouchwalk'].map((name) => {
    const f = createFrame(); let sum = 0;
    for (let i = 0; i < 24; i++) { clips[name].sampleGait(i / 24, f); sum += (f[ANKLE_L + 2] + f[ANKLE_R + 2]) / 2 - f[HIPS + 2]; }
    return [name, sum / 24];
  }));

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
      if (w.brace > 0.01) { clips.brace.sample(idleT * clips.idle.duration / clips.brace.duration, T2); blendFrames(T1, T1, T2, w.brace); }
      T1[ANKLE_L] += 0.035; T1[ANKLE_R] -= 0.035; T1[HIPS + 1] -= 0.025;
      blendFrames(F, T1, F, w.move);
    }

    // Turn the legs toward the direction of travel, with each foot swinging along it.
    const p = pelvisYaw * w.move, d = mix(p, travel, w.move), sideways = Math.abs(Math.sin(d)) * w.move;
    const under = (mix(mix(trail[GAITS[i]], trail[GAITS[i + 1]], u), trail.crouchwalk, w.low) - 0.05 * (back ? -1 : 1)) * sideways;
    for (const slot of [ANKLE_L, ANKLE_R]) {
      const ax = F[slot], az = F[slot + 2] * reach - under;
      F[slot] = ax * Math.cos(p) + az * Math.sin(d);
      F[slot + 2] = -ax * Math.sin(p) + az * Math.cos(d);
    }
    q.setFromAxisAngle(Y, p);
    for (const b of ['hips', 'upperLegL', 'lowerLegL', 'footL', 'toeL', 'upperLegR', 'lowerLegR', 'footR', 'toeR']) get(F, b, q2).premultiply(q).toArray(F, quatAt(B[b]));
    get(F, 'spine', q2).premultiply(q.setFromAxisAngle(Y, p * 0.45)).toArray(F, quatAt(B.spine));

    split = clamp((F[ANKLE_L + 2] - F[ANKLE_R + 2]) / 0.8, -1, 1) * w.move;

    // Two hundred pounds of suit: she sits into the stride, and the feet clear the ground by less than the capture's do.
    const load = smooth(1.2, 5.5, speed) * w.move * (1 - w.low);
    F[HIPS + 1] -= 0.02 + 0.034 * load + 0.014 * w.run * (1 + Math.cos(phase * Math.PI * 4 - 0.7));
    F[HIPS] += Math.sin(phase * Math.PI * 2 + 0.5) * mix(0.024, 0.016, w.run) * load;
    // Ease out the wider armored stance as the boots come under the hips for the sprint.
    const extraWidth = 0.028 * load * (1 - w.run);
    F[ANKLE_L] += extraWidth; F[ANKLE_R] -= extraWidth;
    for (const slot of [ANKLE_L, ANKLE_R]) F[slot + 1] -= Math.max(0, F[slot + 1] - 0.12) * 0.24 * load;
    // Side-stepping, the foot in the air swings wide of the planted one instead of crossing it.
    const across = sideways, gap = F[ANKLE_L] - F[ANKLE_R];
    if (gap < 0.17 && feet.L.down !== feet.R.down) { const fix = (0.17 - gap) * across; if (feet.R.down) F[ANKLE_L] += fix; else F[ANKLE_R] -= fix; }
    return speed;
  }

  // ---------------------------------------------------------------- 2. actions

  /** Fades from the pose on screen into whatever plays next. */
  function cut(t = 0.18) { from.set(shown); fade = 0; fadeTime = t; }

  /** opts: dur (seconds), blend, hold (stay on the last frame), loop, gun ('hold' | 'tuck' | 'low'), left (keep the left hand on), warp (time in the shot for time elapsed, both 0 to 1). */
  function play(name, { dur = clips[name].duration, blend = 0.12, hold = false, loop = false, gun: carry = 'hold', left = true, start = 0, end = 1, warp = null } = {}) {
    cut(blend);
    action = { name, clip: clips[name], t: 0, at: 0, dur, hold, loop, carry, left, start, end, warp };
  }
  function stop(blend = 0.22) { if (action) { cut(blend); action = null; } }

  // ---------------------------------------------------------------- 3. feet

  /** `landed`: the boot is coming to rest under a moving body, and stays where it first touches. */
  function plant(f, dt, s, speed, free, landed = false) {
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
    const slow = drift < 0.3 + speed * (f.down ? 0.55 : 0.32), down = !free && height < 0.1 && (speed < 0.15 || slow || landed);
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

  /** How far she is past the near face of the wall she is vaulting. */
  const beyond = ({ pos, over: { face, dir } }) => (pos.x - face.x) * dir.x + (pos.z - face.z) * dir.z;
  /**
   * Over the wall she is really crossing, whatever its depth: legs swung out to the right and drawn up, each boot kept
   * short of the near face until it is high enough and past the far one before it comes down. s.over: see mover.js.
   */
  function overWall(s) {
    const { face, depth, top } = s.over, gone = beyond(s), need = face.y + top - s.pos.y + 0.2;
    for (const [f, side, late] of [[feet.R, -0.4, 0], [feet.L, -0.18, 0.09]]) {
      const u = gone - late, up = smooth(-0.42, -0.06, u) * (1 - smooth(depth - 0.1, depth + 0.34, u));
      f.at.x = mix(f.at.x, side, up * 0.8);
      f.at.y = Math.max(f.at.y, mix(0.1, need, up));
      const free = smooth(need - 0.16, need, f.at.y), z = gone < depth / 2 ? Math.min(f.at.z, -0.27 - gone) : Math.max(f.at.z, depth + 0.16 - gone);
      f.at.z = mix(z, f.at.z, free);
      // Knees up, not forward into the wall.
      f.pole.y += 1.4 * smooth(-0.5, -0.2, u) * (1 - smooth(depth - 0.1, depth + 0.34, u));
    }
  }

  /**
   * The strike was captured on the spot and the game carries her forward into it. The left foot steps through with the
   * lunge; the right stays where it stood, heel up, and is brought after her as she recovers.
   */
  function stepThrough(s) {
    const c = Math.cos(s.facing), n = Math.sin(s.facing), t = action.t;
    for (const [f, a, b] of [[feet.L, 0.14, 0.4], [feet.R, 0.56, 0.84]]) {
      const from = (action.stood ??= {})[f.side] ??= new V(s.pos.x + f.at.x * c + f.at.z * n, 0, s.pos.z - f.at.x * n + f.at.z * c), k = smooth(a, b, t);
      const dx = from.x - s.pos.x, dz = from.z - s.pos.z;
      v.set(dx * c - dz * n - f.at.x, 0, dx * n + dz * c - f.at.z).clampLength(0, 0.62).multiplyScalar(1 - k);
      f.at.add(v); f.at.y += 0.08 * Math.sin(Math.PI * k);
      const heel = clamp01(v.length() / 0.5) * smooth(0.2, 0.4, t) * (f.side === 'R' ? 1 : 0);
      if (heel > 0) { f.quat.multiply(q.setFromAxisAngle(X, 0.7 * heel)); f.at.y += 0.07 * heel; }
    }
  }

  // ---------------------------------------------------------------- 5. weapon and hands

  const FR = { f: new V(), t: new V(), p: new V() }, handInv = {};
  for (const s of ['L', 'R']) {
    const f = off(`lowerArm${s}`, `hand${s}`).normalize(), t = new V(0, 0, 1);
    handInv[s] = new Q().setFromRotationMatrix(m4.makeBasis(f, t, new V().crossVectors(f, t))).invert();
  }
  /** Hand rotation from finger and thumb directions in a frame; also returns the wrist for a palm centre. */
  function hand(side, frame, fingers, thumb, centre, outQ, outP, along = PALM, skin = SKIN) {
    FR.f.copy(fingers).normalize(); FR.t.copy(thumb).addScaledVector(FR.f, -thumb.dot(FR.f)).normalize(); FR.p.crossVectors(FR.f, FR.t);
    outQ.setFromRotationMatrix(m4.makeBasis(FR.f, FR.t, FR.p)).multiply(handInv[side]).premultiply(frame);
    // The cross product is the palm on the left hand and the back of the hand on the right.
    outP.copy(FR.f).multiplyScalar(-along).addScaledVector(FR.p, side === 'L' ? -skin : skin).applyQuaternion(frame).add(centre);
  }

  const GRIP = { f: new V(0.16, 0.1, 0.98), t: new V(0.12, 0.98, -0.1) }, FORE = { f: new V(-0.86, 0.04, 0.5), t: new V(0.5, 0.12, 0.86) };
  for (const k of Object.values(HOLD)) if (k.f) { k.f = new V(...k.f); k.t = new V(...k.t); }
  const nodeQ = new Q(), nodeP = new V();
  /** Closes the left hand on a gun node: wrist and hand from its axis, radius and kind. Leaves the palm centre in `centre`. */
  function clasp(node, kind, centre, outQ, outP, slide = 0) {
    const k = HOLD[kind], r = node.userData.radius;
    centre.copy(node.position); centre.z -= slide;
    centre.applyQuaternion(gun.quat).add(gun.pos);
    hand('L', nodeQ.copy(gun.quat).multiply(node.quaternion), k.f, k.t, centre, outQ, outP, k.at, r + FLESH);
  }
  /** The most a gloved wrist bends before the arm has to come round instead. */
  const BEND = 0.62, along = new V(), turnQ = new Q(), unit = new Q(), grips = { L: new V(), R: new V() };
  const support = new V(), wrist = { L: new V(), R: new V() }, handQ = { L: new Q(), R: new Q() }, shoulder = { L: new V(), R: new V() };
  const upQ = new Q(), loQ = new Q(), joint = new V(), pole = new V(), rel = new Q(), axis = new V();

  function arm(side, weight, seated = false) {
    const s = side === 'L' ? 1 : -1, iU = B[`upperArm${side}`], iL = B[`lowerArm${side}`], iH = B[`hand${side}`];
    get(F, `upperArm${side}`, M[iU]); get(F, `lowerArm${side}`, M[iL]); get(F, `hand${side}`, M[iH]);
    if (weight < 0.001) return;
    // Let the firing elbow swing out and recover a beat behind the stock. Only the
    // bend direction changes, so the hand targets stay locked to both grips.
    const lag = clamp(spring.elbow.x, 0, 0.17) * (side === 'R' ? 1 : 0.36);
    pole.set(s * (mix(0.62, 0.42, w.aim) + lag), -0.9 + lag * 0.44, -0.4).applyQuaternion(M[B.chest]);
    // Bent over a blow, the elbow still hangs under the gun and does not ride up in front of it.
    if (side === 'R' && action?.name === 'melee') pole.lerp(v.set(-0.1, -1, 0), smooth(0, 0.2, action.t) * (1 - smooth(0.6, 0.9, action.t)));
    limb[`arm${side}`].solve(shoulder[side], wrist[side], pole, upQ, loQ, joint, 0.02);
    // Turn the hand toward the forearm until the wrist is within reach, pivoting on the palm so it never leaves the grip.
    if (seated) for (let i = 0; i < 2; i++) {
      along.copy(wrist[side]).sub(joint).normalize();
      v.copy(rest[`hand${side}`]).sub(rest[`lowerArm${side}`]).normalize().applyQuaternion(handQ[side]);
      const bend = v.angleTo(along);
      if (bend <= BEND) break;
      turnQ.setFromUnitVectors(v, along);
      q.copy(unit.identity()).slerp(turnQ, 1 - BEND / bend);
      wrist[side].sub(grips[side]).applyQuaternion(q).add(grips[side]);
      handQ[side].premultiply(q);
      limb[`arm${side}`].solve(shoulder[side], wrist[side], pole, upQ, loQ, joint, 0.02);
    }
    // The forearm carries half the turn of the hand, as the two bones in it do.
    axis.copy(rest[`hand${side}`]).sub(rest[`lowerArm${side}`]).normalize();
    rel.copy(loQ).invert().multiply(handQ[side]);
    if (rel.w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w);
    const twist = 2 * Math.atan2(rel.x * axis.x + rel.y * axis.y + rel.z * axis.z, rel.w);
    loQ.multiply(q.setFromAxisAngle(axis, clamp(twist, -2.4, 2.4) * 0.5));
    // And the upper arm half of that, inside its sleeve, so that the elbow is never wrung.
    upQ.multiply(q.setFromAxisAngle(axis, clamp(twist, -2.4, 2.4) * 0.25));
    M[iU].slerp(upQ, weight); M[iL].slerp(loQ, weight); M[iH].slerp(handQ[side], weight);
  }

  /** Rolls the left shoulder toward a grip the arm cannot reach, by as much as it falls short. */
  function protract(weight) {
    const l = limb.armL, i = B.clavicleL, lever = O.L.arm.length(), short = wrist.L.distanceTo(shoulder.L) - (l.a + l.b) * 0.94;
    if (short <= 0 || weight < 0.001) return;
    v.copy(O.L.arm).applyQuaternion(M[i]);
    joint.copy(shoulder.L).sub(v);
    axis.copy(wrist.L).sub(joint).cross(v).negate();
    if (axis.lengthSq() < 1e-8) return;
    M[i].premultiply(q.setFromAxisAngle(axis.normalize(), Math.min(0.62, short / lever) * weight));
    shoulder.L.copy(O.L.arm).applyQuaternion(M[i]).add(joint);
  }

  const LOB = { along: off('lowerArmL', 'handL').normalize(), palm: new V(-1, 0, 0).applyQuaternion(new Q().setFromRotationMatrix(ARM_MATRIX)) };
  const CURL = { index: [0.55, 0.75, 0.45], middle: [0.95, 1.15, 0.7], ring: [1.0, 1.2, 0.75], pinky: [1.05, 1.2, 0.75] };
  const LOOSE = { index: 0.52, middle: 0.64, ring: 0.74, pinky: 0.8 }, REST = [0.2, 0.42, 0.26];
  // Each grip crosses the knuckles at a different angle. Back off the
  // curl where the padded finger would pass through the cylinder, leaving
  // about 2 mm of compression at the pad. Angles in radians at the MCP.
  const CLEARANCE = {
    handguard: { index: 0.19, middle: 0.07, ring: 0.04, pinky: 0.14 },
    bar: { index: 0.29, middle: 0.17, ring: 0.16, pinky: 0.31 },
    vertical: { index: 0.15, middle: 0.16, ring: 0.22, pinky: 0.51 },
    pull: { index: 0.15, middle: 0.07, ring: 0.16, pinky: 0.48 },
  };
  const RELEASE = [1, 0.65, 0.35], shut = [0, 0, 0];
  /** Thumb bones per hold, as rotations from rest. Built in the left hand's space and mirrored for the right. */
  const THUMB = {}, thumbRest = new V(...FINGERS.thumb.dir).normalize(), armTurn = new Q().setFromRotationMatrix(ARM_MATRIX);
  for (const name in HOLD) {
    const turns = HOLD[name].thumb.map((d) => new Q().setFromUnitVectors(thumbRest, v.set(...d).normalize()));
    const local = turns.map((t, i) => { const l = i ? turns[i - 1].clone().invert().multiply(t) : t.clone(); return l.premultiply(armTurn).multiply(q.copy(armTurn).invert()); });
    THUMB[name] = { L: local, R: local.map((l) => new Q(l.x, -l.y, -l.z, l.w)) };
  }
  /** Trigger finger: two straight lengths, the second with a fixed crook in it, bent to put the pad on a point in the hand's space. */
  const TRIG = { root: off('handR', 'indexR1'), dir: off('indexR1', 'indexR2').normalize(), l1: off('indexR1', 'indexR2').length(), crook: 0.5, q: [new Q(), new Q(), new Q()] };
  {
    const b = off('indexR2', 'indexR3').length(), c = FINGERS.index.len[2] - 0.006;
    TRIG.l2 = Math.hypot(b + c * Math.cos(TRIG.crook), c * Math.sin(TRIG.crook)); TRIG.skew = Math.atan2(c * Math.sin(TRIG.crook), b + c * Math.cos(TRIG.crook));
    TRIG.side = new V().crossVectors(Z, TRIG.dir);
  }
  function aimFinger(point) {
    const { root, dir, side, l1, l2, skew, crook } = TRIG, d = v.copy(point).sub(root), flat = Math.hypot(d.x, d.y), far = clamp(d.length(), 0.03, (l1 + l2) * 0.985);
    const a = Math.acos(clamp((l1 * l1 + far * far - l2 * l2) / (2 * l1 * far), -1, 1)), c = Math.acos(clamp((l1 * l1 + l2 * l2 - far * far) / (2 * l1 * l2), -1, 1));
    const bend = clamp(Math.atan2(d.dot(side), d.dot(dir)) - a, -0.35, 1.5);
    axis.set(d.y, -d.x, 0).normalize();
    TRIG.q[0].setFromAxisAngle(axis, clamp(Math.atan2(d.z, flat), -0.5, 0.5)).multiply(q.setFromAxisAngle(Z, bend));
    TRIG.q[1].setFromAxisAngle(Z, clamp(Math.PI - c - skew, 0, 1.9));
    TRIG.q[2].setFromAxisAngle(Z, crook);
  }
  /** kind: an entry of HOLD. `radius` sets how far the fingers close; the pads stop at its surface. */
  function fingers(side, kind, radius, trigger, dt, hook = 0) {
    const s = side === 'L' ? -1 : 1, k = first ? 1 : ease(18, dt);
    const stop = radius < 0.05 ? CLEARANCE[kind] : null;
    shut[0] = 1.44 - 20 * radius; shut[1] = 1.72 - 21 * radius; shut[2] = 1.02 - 10 * radius;
    for (const f in CURL) for (let i = 0; i < 3; i++) {
      // An empty hand closes to a loose fist, tighter toward the little finger; the trigger finger lies along the guard.
      const a = kind === 'loose' ? LOOSE[f] * CURL.middle[i] : kind === 'pistol' ? (f === 'index' ? mix(REST[i], CURL.index[i], trigger) : CURL[f][i]) : shut[i] * (f === 'index' ? 0.95 : f === 'pinky' ? 1.06 : 1);
      const b = bones[`${f}${side}${i + 1}`];
      q.setFromAxisAngle(Z, s * (stop ? a - stop[f] * RELEASE[i] : a));
      if (hook > 0 && f === 'index') q.slerp(TRIG.q[i], hook);
      b.quaternion.slerp(q, f === 'index' && kind === 'pistol' ? 1 : k);
    }
    for (let i = 0; i < 3; i++) bones[`thumb${side}${i + 1}`].quaternion.slerp(THUMB[kind][side][i], k);
  }

  // ---------------------------------------------------------------- 6. loose parts

  const loose = Object.entries({
    hoseA: [[0, 0.02, -0.16], 3.4, 0.34, 0.25], hoseB: [[0, 0.02, -0.16], 3.1, 0.34, 0.25], hoseC: [[0, -0.16, 0], 3, 0.3, 0.3], hoseD: [[0, -0.12, 0.03], 3.6, 0.34, 0.25],
    pouchL: [[0, -0.14, 0], 3.6, 0.3, 0.3], pouchR: [[0, -0.14, 0], 3.4, 0.3, 0.3], pouchSide: [[0, -0.14, 0], 3.2, 0.3, 0.3], flask: [[0, -0.14, 0], 3, 0.26, 0.4],
    fauldL: [[0, -0.2, 0], 3, 0.4, 0.4], fauldR: [[0, -0.2, 0], 3.1, 0.4, 0.4], apron: [[0, -0.18, 0], 2.7, 0.34, 0.5],
    pauldronL: [[0.14, 0, 0], 5, 0.42, 0.16], pauldronR: [[-0.14, 0, 0], 5.3, 0.42, 0.16],
  }).map(([name, [tip, freq, damp, max]]) => ({ bone: bones[name], tip: new V(...tip), dir: new V(...tip).normalize(), s: new Spring3(freq, damp), max, name, lead: new Q() }));

  const hang = { arm: off('chest', 'upperArmL'), hatch: off('chest', 'pauldronL'), lame: off('upperArmR', 'pauldronR'), down: off('upperArmR', 'lowerArmR').normalize() };

  /**
   * Coat tails: three hinged lengths each, hung by weight in the world. They trail her, lie against the backs of her legs
   * and come to rest on the floor. Upright, she never kicks them up past the lean in LIFT: heavy cloth slides off the leg.
   */
  const tails = ['L', 'R'].map((s) => {
    const seg = [off(`flap${s}`, `tail${s}`), off(`tail${s}`, `hem${s}`)];
    seg.push(seg[1].clone().setZ(-0.004));
    return { bones: ['flap', 'tail', 'hem'].map((n) => bones[n + s]), seg, len: seg.map((x) => x.length()), goal: seg.map(() => new V()), p: seg.map(() => new V()), u: seg.map(() => new V()), root: new V() };
  });
  const LIFT = [0.62, 0.86, 1.05], STIFF = [26, 15, 9];
  const LEGS = ['L', 'R'].flatMap((s) => [[`upperLeg${s}`, `lowerLeg${s}`, 0.135], [`lowerLeg${s}`, `foot${s}`, 0.11]]).map(([a, b, r]) => ({ a: bones[a], b: bones[b], r, from: new V(), to: new V() }));
  const hipsQ = new Q(), drag = new V(), rootAt = new V(), was = new V();
  function clear(p, floor) {
    for (const l of LEGS) {
      v.copy(l.to).sub(l.from);
      v2.copy(l.from).addScaledVector(v, clamp01(v3.copy(p).sub(l.from).dot(v) / Math.max(1e-6, v.lengthSq())));
      const d = v3.copy(p).sub(v2).length();
      if (d < l.r) p.addScaledVector(d > 1e-4 ? v3.divideScalar(d) : v3.copy(Z).applyQuaternion(hipsQ).negate(), l.r - d);
    }
    if (p.y < floor + 0.012) p.y = floor + 0.012;
  }
  function hangTails(dt, floor) {
    hipsQ.setFromRotationMatrix(bones.hips.matrixWorld);
    const upright = smooth(0.3, 0.8, v.copy(Y).applyQuaternion(hipsQ).y);
    for (const l of LEGS) { l.from.setFromMatrixPosition(l.a.matrixWorld); l.to.setFromMatrixPosition(l.b.matrixWorld); }
    for (const t of tails) {
      rootAt.setFromMatrixPosition(t.bones[0].matrixWorld);
      const jump = first || rootAt.distanceToSquared(t.root) > 1;
      t.seg.forEach((x, k) => {
        t.goal[k].copy(x).applyQuaternion(hipsQ);
        if (jump) { t.p[k].copy(k ? t.p[k - 1] : rootAt).add(t.goal[k]); t.u[k].set(0, 0, 0); }
      });
      if (jump) t.root.copy(rootAt);
      const n = Math.min(5, Math.ceil(dt * 120)), h = n ? dt / n : 0;
      drag.copy(rootAt).sub(t.root).divideScalar(Math.max(dt, 1e-3));
      for (let i = 1; i <= n; i++) {
        o3.copy(t.root).addScaledVector(drag, h * i);
        for (let k = 0; k < 3; k++) {
          const p = t.p[k], u = t.u[k], up = k ? t.p[k - 1] : o3, len = t.len[k], lean = mix(Math.PI, LIFT[k], upright);
          was.copy(p);
          // Weight, a little stiffness at the seam, the air, and the cloth's own damping against her.
          u.y -= 9.8 * h; u.addScaledVector(v.copy(up).add(t.goal[k]).sub(p), STIFF[k] * h);
          u.multiplyScalar(1 - 2.2 * h).addScaledVector(v.copy(drag).sub(u), 6 * h);
          p.addScaledVector(u, h);
          for (let j = 0; j < 2; j++) {
            clear(p, floor);
            p.sub(up).setLength(len);
            const flat = Math.hypot(p.x, p.z), most = Math.sin(lean) * len;
            if (flat > 1e-4 && -p.y < Math.cos(lean) * len) p.set(p.x / flat * most, -Math.cos(lean) * len, p.z / flat * most);
            p.add(up);
          }
          // Leave room for the width of the hem when she sits back on
          // the coat. Project onto the floor circle of the same radius.
          const edge = floor + 0.034 + (k ? 0.047 : 0.01) * (1 - upright), rise = edge - up.y;
          if (p.y < edge && Math.abs(rise) < len) {
            v.copy(p).sub(up); v.y = 0;
            if (v.lengthSq() < 1e-8) v.set(0, 0, -1);
            v.setLength(Math.sqrt(len * len - rise * rise));
            p.copy(up).add(v); p.y += rise;
          }
          u.copy(p).sub(was).divideScalar(h).clampLength(0, 14);
        }
      }
      t.root.copy(rootAt);
      // Each length turns on from the one above it.
      q.copy(hipsQ);
      t.bones.forEach((b, k) => {
        q2.setFromUnitVectors(v.copy(t.seg[k]).applyQuaternion(q).normalize(), v2.copy(t.p[k]).sub(k ? t.p[k - 1] : rootAt).normalize()).multiply(q);
        b.quaternion.copy(q).invert().multiply(q2);
        q.copy(q2);
      });
    }
  }
  const o3 = new V();
  function settle(dt, beat, pace) {
    for (const l of loose) {
      const parent = l.bone.parent, thigh = /^fauld(.)/.exec(l.name);
      l.lead.identity();
      // Skirts are pushed by the legs under them; pauldrons ride up with the arm.
      if (thigh) {
        v.set(0, -1, 0).applyQuaternion(q.copy(M[B.hips]).invert().multiply(M[B[`upperLeg${thigh[1]}`]]));
        const swing = Math.atan2(v.z, -v.y), out = Math.atan2(v.x, -v.y);
        euler(l.lead, -swing * 0.35, 0, thigh[1] === 'L' ? Math.max(0, out) : Math.min(0, out));
      } else if (l.name === 'apron') {
        let most = 0;
        for (const s of ['L', 'R']) { v.set(0, -1, 0).applyQuaternion(q.copy(M[B.hips]).invert().multiply(M[B[`upperLeg${s}`]])); most = Math.max(most, Math.atan2(v.z, -v.y)); }
        l.lead.setFromAxisAngle(X, -Math.min(1.5, most * 0.8));
      } else if (l.name.startsWith('pauldron')) {
        const s = l.name.slice(-1);
        q.copy(M[B.chest]).invert().multiply(M[B[`upperArm${s}`]]);
        // The hatch is strapped to the arm, so it goes along when that shoulder reaches forward.
        v2.copy(shoulder[s]).sub(P[2]).applyQuaternion(q2.copy(M[B.chest]).invert());
        if (s === 'L') {
          // The heavy hatch continues down after each heel strike and pulls
          // on the retaining straps, with more travel on its own side.
          const load = pace * Math.sin(beat * 2 - 1.72) * (0.8 + 0.2 * Math.cos(beat));
          l.lead.slerp(q, 0.2).multiply(q2.setFromAxisAngle(Z, -0.046 * load));
          l.bone.position.copy(v2).sub(hang.arm).add(hang.hatch);
          l.bone.position.y -= 0.009 * load;
        } else {
          // The lames follow where the arm points but not how it turns, so they stay on the outside of the shoulder.
          q.setFromUnitVectors(hang.down, v3.copy(hang.down).applyQuaternion(q));
          bones.lameR.position.copy(v2); bones.lameR.quaternion.identity().slerp(q, 0.8);
          l.lead.slerp(q, 0.4);
          l.bone.position.copy(hang.lame).applyQuaternion(l.lead).add(v2);
        }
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
   * plant (where a vaulting hand lands, world), braced and wall { point, normal } (run up against something), lean, blind, vent (true while the louvres are held open), weapon (Object3D or null), trigger, onStep(pos, gain)
   */
  function update(dt, s) {
    time += dt;
    const to = (key, goal, rate) => { w[key] += (goal - w[key]) * ease(rate, dt); return w[key]; };
    const low = !!s.cover && !s.cover.high;
    if (moves && low !== behind && !first && !s.aim && !s.blind && !action) drop = { move: low ? moves.down : moves.up, down: low, t: 0, from: w.low };
    behind = low;
    if (drop && (s.aim || s.blind || action || drop.down !== s.low > 0.5)) drop = null;
    if (drop) {
      drop.t = Math.min(1, drop.t + dt / 0.34);
      const at = drop.move.sample(drop.t, dropFrame);
      w.low = drop.down ? mix(drop.from, 1, at.low) : drop.from * at.low;
      bow = at.bow;
    } else to('low', s.low, 11);
    to('run', s.run ? 1 : 0, 7); to('aim', s.aim ? 1 : s.firing ? 0.97 : 0, s.aim ? 28 : s.firing ? 42 : 7);
    to('brace', s.cover && !s.cover.high && s.low > 0.5 && !s.aim && !s.blind ? 1 : 0, 9);
    to('press', s.braced ? 1 : 0, s.braced ? 11 : 9); to('near', s.close > 0.35 && !s.cover && !s.braced && (!action?.carry || (action.name === 'roll' && action.at > 0.46)) ? 1 : 0, 15);
    to('cover', s.cover && !s.aim && !s.blind ? 1 : 0, 10); to('blind', s.blind ? 1 : 0, s.blind ? 26 : 15);
    // The hand gets to the bar in a seventh of a second and is back in a tenth, so a tap reads and the next shot is not
    // kept waiting. The gun follows more slowly on the way up: a tap barely moves it, a long hold brings it to her chest.
    if (!!s.vent !== venting) { venting = !!s.vent; spring.kick.kick(venting ? 0.5 : -0.35); spring.side.kick(venting ? 0.5 : -0.3); }
    bar = clamp01(bar + (s.vent ? dt / 0.14 : -dt / 0.1));
    if (s.vent) to('vent', 1, 9); else w.vent = Math.max(0, w.vent - dt / 0.1);

    const speed = locomotion(dt, s);
    if (action) {
      action.t += dt / action.dur;
      if (action.t >= 1 && !action.hold && !action.loop) stop();
    }
    bow = drop ? bow : 0;
    if (drop) {
      // The trunk follows the capture throughout, the legs as soon as she has stopped sliding.
      const k = 0.85 * Math.sin(Math.PI * drop.t), legs = k * (1 - smooth(1, 4, speed));
      blendFrames(F, F, dropFrame, legs);
      for (const b of ['hips', 'spine', 'chest']) get(F, b, q).slerp(get(dropFrame, b, q2), (k - legs) / (1 - legs)).toArray(F, quatAt(B[b]));
      bow *= 0.6 * k;
      if (drop.t >= 1) drop = null;
    }
    if (action) {
      action.at = action.loop ? action.t : Math.min(1, action.t);
      if (action.warp) action.at = action.warp(action.at);
      action.clip.sample(mix(action.start, action.end, action.at), A); F.set(A);
    }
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
    spring.leanF.step(dt, clamp(aF * 0.02, -0.24, 0.3) * (1 - 0.3 * w.run)); spring.leanS.step(dt, clamp(-aL * 0.015, -0.18, 0.18));
    if (s.grounded && wasAir) spring.dip.kick(-clamp(s.fall || 2, 1, 7) * 0.45);
    wasAir = !s.grounded;
    spring.dip.step(dt, 0);

    if (w.press > 0.01) {
      // Braced on a wall: one foot up to it, the other set back, and her weight between the two.
      const k = w.press * (1 - w.move);
      F[ANKLE_L + 2] += 0.1 * k; F[ANKLE_R + 2] -= 0.3 * k; F[ANKLE_R] -= 0.03 * k; F[HIPS + 1] -= 0.05 * k; F[HIPS + 2] -= 0.1 * k;
    }
    if (throwing) {
      // Back on to the rear leg for the wind-up, then a step through on the right as the arm comes over.
      const go = throwing.release === null ? 0 : smooth(0, 0.16, throwing.release), k = throwing.w * (1 - w.move) * (1 - w.low), sink = throwing.w * (1 - actionW);
      F[HIPS + 2] += mix(-0.1, 0.17, go) * k; F[HIPS] += mix(0.05, -0.03, go) * k; F[HIPS + 1] -= 0.07 * sink * (0.5 + 0.5 * go);
      F[ANKLE_R + 2] += 0.34 * go * k; F[ANKLE_L + 2] -= 0.12 * k;
      get(F, 'hips', q2).premultiply(euler(q, mix(-0.06, 0.16, go) * sink, mix(0.3, -0.26, go) * sink, 0)).toArray(F, quatAt(B.hips));
    }
    // Feet, then the pelvis over them.
    const landed = (action?.name === 'vault' && !!s.over && beyond(s) > s.over.depth + 0.3) || (action?.name === 'roll' && action.at > 0.47), free = (full && !landed) || !s.grounded;
    // She pushes off the left boot, which stands until the leg is straight.
    const push = action?.name === 'vault' && action.t < 0.14;
    const gl = plant(feet.L, dt, s, speed, free && !push, landed || push), gr = plant(feet.R, dt, s, speed, free, landed);
    if (action?.name === 'melee') stepThrough(s);
    if (action?.name === 'vault' && s.over) overWall(s);
    groundDrop += (Math.min(0, gl, gr) - groundDrop) * ease(10, dt);
    const calm = 1 - actionW, hips = P[0].set(F[0], F[1] + groundDrop + spring.dip.x * calm, F[2]);
    hips.x += (s.lean || 0) * 0.1 * calm;
    get(F, 'hips', M[B.hips]).premultiply(euler(q, (spring.leanF.x * 0.5 + 0.27 * w.run) * calm, 0, spring.leanS.x * 0.6 * calm));
    if (!full || action.name === 'melee') for (const f of [feet.L, feet.R]) {
      v.copy(O[f.side].hip).applyQuaternion(M[B.hips]).add(hips);
      const max = (limb[`leg${f.side}`].a + limb[`leg${f.side}`].b) * 0.992, flat = Math.min(max * 0.98, Math.hypot(v.x - f.at.x, v.z - f.at.z)), over = v.y - f.at.y - Math.sqrt(max * max - flat * flat);
      if (over > 0) hips.y -= Math.min(over, 0.22);
    }
    for (const f of [feet.L, feet.R]) {
      v.copy(O[f.side].hip).applyQuaternion(M[B.hips]).add(hips);
      limb[`leg${f.side}`].solve(v, f.at, f.pole, M[B[`upperLeg${f.side}`]], M[B[`lowerLeg${f.side}`]], joint, 0.012);
      M[B[`foot${f.side}`]].copy(f.quat);
    }

    if (throwing) {
      throwing.t += dt;
      if (throwing.release === null) { throwing.w = Math.min(1, throwing.w + dt / 0.2); throwing.at = mix(cue.wind * 0.55, cue.wind, smooth(0, 0.26, throwing.t)); } else {
        // Release is a fixed beat after the button; the follow-through runs on at the captured pace.
        const r = throwing.release += dt, reach = 0.09;
        throwing.at = r < reach ? mix(throwing.from, cue.let, r / reach) : cue.let + (r - reach) / lob.duration;
        throwing.w = 1 - smooth(0.3, 0.62, r);
        if (r > 0.62) throwing = null;
      }
    }

    // Trunk: aim, blade and hit springs over the captured sway.
    const aimYaw = clamp(wrap(s.aimYaw - s.facing), -1.7, 1.7), pitch = s.aimPitch;
    for (const k of ['hitP', 'hitY', 'hitR']) spring[k].step(dt, 0);
    to('hip', armedNow(s) && !s.cover && !action && !throwing && !swap ? 1 - Math.max(w.aim, w.blind) : 0, 9);
    twist = mix(CARRY.ready.twist, CARRY.run.twist, w.run) * w.hip + CARRY.aim.twist * w.aim;
    const jolt = ctx.systems.weapons?.kick || STILL, steer = calm * mix(mix(mix(0.62, 0.5, w.run), 0.84, w.hip), 1, Math.max(w.aim, w.blind * 0.6)) * (1 - 0.35 * w.cover);
    const chest = get(F, 'chest', M[B.chest]);
    const crouchLean = 0.2 * w.low * (1 - w.aim) * (1 - w.brace);
    // Effort climbs over a sprint and takes several seconds to leave; it deepens and quickens the breath.
    effort += ((s.run || full ? 1 : 0) - effort) * ease(s.run || full ? 0.5 : 0.18, dt);
    pant += dt * mix(1.7, 4.6, effort);
    breath = -Math.sin(pant) * mix(0.026, 0.04, effort) * (1 - 0.75 * w.aim);
    turned = BLADE * (1 - 0.35 * w.run) + twist; turned *= steer;
    euler(q, -pitch * mix(0.25, 0.62, w.aim) + 0.09 + crouchLean + 0.24 * w.press + bow + breath, aimYaw * 0.88 + BLADE * (1 - 0.35 * w.run) + twist, (s.lean || 0) * -0.16);
    // The run leans her the way she is going, whichever way her chest is turned for the gun.
    chest.slerp(q.premultiply(q2.setFromAxisAngle(X, 0.5 * w.run)), steer);
    // On her knees the legs are captured and the trunk is hers: bent over between shots, up behind the gun to aim.
    if (to('kneel', action?.name === 'kneel' ? 1 : 0, 7) > 0.001) {
      const side = (BLADE + CARRY.aim.twist) * w.aim;
      euler(q, mix(0.56, 0.2, w.aim) - pitch * 0.55 * w.aim - Math.sin(pant) * mix(0.05, 0.016, w.aim), clamp(aimYaw, -1.2, 1.2) * mix(0.4, 0.88, w.aim) + side, 0.08 * (1 - w.aim));
      chest.slerp(q, w.kneel); turned = mix(turned, side, w.kneel);
    }
    // Two hands on the gun keep her arms from swinging, so the shoulders do that work: they turn against the stride, drop
    // over the standing leg and sink after each footfall. The gun rides along.
    const beat = phase * Math.PI * 2, pace = calm * w.move * smooth(0.4, 4.5, speed) * (1 - 0.8 * w.aim) * (1 - 0.5 * w.cover);
    shrug = clamp(-spring.dip.v * 0.1, -0.1, 0.1) * calm - breath * 1.1 - Math.sin(beat * 2 - 0.9) * mix(0.035, 0.06, w.run) * pace;
    chest.premultiply(euler(q, Math.sin(beat * 2 - 1.3) * mix(0.02, 0.045, w.run) * pace, split * mix(0.13, 0.21, w.run) * calm * (1 - 0.8 * w.aim), -Math.sin(beat - 0.35) * mix(0.055, 0.085, w.run) * pace));
    if (throwing) {
      // Trunk and hips drive the throw; the legs keep doing what they were doing.
      lob.sample(throwing.at, T2);
      q3.setFromAxisAngle(Y, aimYaw);
      chest.slerp(get(T2, 'chest', q2).premultiply(q3), throwing.w * 0.8 * calm);
    }
    if (flinch) {
      flinch.t += dt / flinch.clip.duration;
      if (flinch.t >= 1) flinch = null; else {
        flinch.clip.sample(0, flinchRest); flinch.clip.sample(flinch.t, flinchFrame);
        dirQ.setFromAxisAngle(Y, flinch.yaw);
        chest.premultiply(flinchTurn('chest', flinch.k, q2));
      }
    }
    // The blow comes in at the right shoulder: it goes back, and the trunk rocks after it.
    chest.multiply(euler(q, spring.hitP.x - jolt.back * 0.8 * w.aim, spring.hitY.x - jolt.back * 2.2 * w.aim, spring.hitR.x)).premultiply(euler(q, spring.leanF.x * calm, 0, spring.leanS.x * calm));
    M[B.spine].copy(M[B.hips]).slerp(chest, 0.52);
    if (actionW > 0.01) M[B.spine].slerp(get(F, 'spine', q), actionW * (1 - w.kneel));
    const head = get(F, 'head', M[B.head]), ventLook = w.vent * (1 - w.aim * 0.4);
    to('head', full && action.name !== 'melee' && action.name !== 'kneel' ? 0 : 1, 9);
    // The helmet is heavy: it arrives after the shoulders, dips on each footfall and tips on to the stock to aim.
    const nod = Math.sin(phase * Math.PI * 4 - 0.9) * 0.05 * w.move * smooth(0.6, 5, speed) * (1 - w.aim), tip = Math.sin(phase * Math.PI * 2) * 0.045 * w.move * smooth(0.6, 5, speed) * (1 - w.aim);
    spring.headY.step(dt, clamp(aimYaw, -1.35, 1.35)); spring.headP.step(dt, -pitch * 0.85);
    euler(q, mix(spring.headP.x, -pitch * 0.85, w.aim) + 0.05 + 0.1 * w.run + 0.07 * w.aim + breath * 0.5 + nod + 0.3 * ventLook + 0.2 * w.kneel * (1 - w.aim), mix(spring.headY.x, clamp(aimYaw, -1.35, 1.35), w.aim) + mix(-0.16, 0.1, w.cover) * ventLook, tip - 0.12 * w.aim);
    head.slerp(q, 0.9 * w.head);
    if (flinch) head.premultiply(flinchTurn('head', flinch.k * 0.8, q2));
    head.multiply(euler(q, spring.hitP.x * -0.4, spring.hitY.x * 0.5, spring.hitR.x * 0.6));

    P[1].copy(O.spine).applyQuaternion(M[0]).add(hips);
    P[2].copy(O.chest).applyQuaternion(M[1]).add(P[1]);
    const own = Math.max(calm, w.kneel);
    for (const side of ['L', 'R']) {
      const i = B[`clavicle${side}`], sg = side === 'L' ? 1 : -1;
      get(F, `clavicle${side}`, M[i]).slerp(chest, own);
      // Both shoulders come forward and up around a shouldered gun.
      // The right one further, wrapped round the butt, which also keeps a bend in that elbow.
      // The stock impulse reaches the collar a beat after the elbow. Work upstream of IK so neither grip slips.
      const recoil = clamp(spring.elbow.x, 0, 0.16) * (side === 'R' ? 1.15 : 0.2);
      const reach = mix(0.064, side === 'R' ? 0.36 : 0.16, w.aim) * own - recoil;
      M[i].multiply(euler(q, 0, -sg * reach, sg * ((side === 'R' ? 0.16 : 0.1) * w.aim * own + shrug + recoil * 0.42)));
      shoulder[side].copy(O[side].arm).applyQuaternion(M[i]).add(v.copy(O[side].clav).applyQuaternion(chest)).add(P[2]);
    }

    hold(dt, s, aimYaw, pitch, speed);
    write(dt, s, beat, pace);
    first = false;
  }

  const NO_BUTT = new V(0, 0.01, -0.3), found = new WeakMap(), NONE = {};
  /** The gun's own holding nodes (see src/weapons/arsenal.js), looked up once. Any of them may be missing. */
  function nodes(weapon) {
    if (!weapon) return NONE;
    if (!found.has(weapon)) {
      const on = Object.fromEntries(['butt', 'cheek', 'support', 'ventGrip', 'muzzle'].map((n) => [n, weapon.getObjectByName(n) || null])), t = weapon.userData.parts?.trigger;
      if (t) { weapon.updateMatrixWorld(true); on.trigger = weapon.worldToLocal(t.getWorldPosition(new V())); }
      found.set(weapon, on);
    }
    return found.get(weapon);
  }
  const frameQ = new Q(), levelQ = new Q(), aimQ = new Q(), pivot = new V(), tmpQ = new Q(), tmpP = new V(), via = new V();
  /** Where a place on her back is now, in the model's frame. */
  function spot(node, p, out) { p.copy(node.position).applyQuaternion(M[B.chest]).add(P[2]); out.copy(M[B.chest]).multiply(node.quaternion); }
  /** Takes the gun from a pose toward another, round the outside of her arm. */
  function round(p0, q0, p1, q1, k) {
    const j = 1 - k;
    gun.pos.set(0, 0, 0).addScaledVector(p0, j * j).addScaledVector(via, 2 * j * k).addScaledVector(p1, k * k);
    gun.quat.copy(q2.copy(q0).slerp(q1, k));
  }
  function hold(dt, s, aimYaw, pitch, speed) {
    const chest = M[B.chest], on = nodes(swap ? (swap.t < 0.5 ? swap.old : swap.now) : s.weapon), jolt = ctx.systems.weapons?.kick || STILL;
    frameQ.copy(chest).multiply(q.setFromAxisAngle(Y, -turned));
    // Hung at the side, the gun keeps level with the ground however far the chest folds.
    v.copy(Z).applyQuaternion(frameQ);
    levelQ.setFromAxisAngle(Y, Math.atan2(v.x, v.z));
    const pose = (name, weight) => {
      if (weight < 0.001) return;
      const k = CARRY[name], base = name === 'low' ? levelQ : frameQ;
      tmpP.copy(k.p).applyQuaternion(base).add(P[2]); tmpQ.copy(base).multiply(k.q);
      gun.pos.lerp(tmpP, weight); gun.quat.slerp(tmpQ, weight);
    };
    pose('ready', 1); pose('crouch', w.low * w.hip); pose('run', w.run); pose(s.cover?.high ? 'wall' : 'cover', w.cover); pose('brace', w.press);
    // Coming down off a vault she is already bringing the gun back up; a wanted shot hurries it. On her knees she can still shoot.
    const landing = (action?.name === 'vault' && action.t > 0.66) || (action?.name === 'kneel' && (s.aim || s.firing)), carry = action?.carry;
    to3('tuck', carry && carry !== 'hold' && !landing ? 1 : 0, landing || !(carry || s.aim || s.firing) ? 11 : carry ? 14 : 30, dt);
    pose(carry === 'low' || carry === 'drop' ? 'low' : 'tuck', w.tuck);
    if (action?.name === 'roll') {
      const t = action.at;
      pose('roll', w.tuck * smooth(0.07, 0.27, t) * (1 - smooth(0.6, 0.8, t)));
      // Open the elbows to carry the grip outside the rising knees.
      const over = smooth(0.285, 0.36, t) * (1 - smooth(0.5, 0.6, t));
      gun.pos.add(v.set(0, 0.046, 0.143).applyQuaternion(chest).multiplyScalar(over));
      // Tip the long rail clear on entry while keeping the wrist planted.
      if (on.muzzle) {
        v.copy(on.muzzle.position).applyQuaternion(gun.quat);
        const lift = Math.min(0.3, 0.11 - gun.pos.y - v.y);
        if (lift > 0) {
          v2.copy(v); v2.y += lift;
          gun.quat.premultiply(q.setFromUnitVectors(v.normalize(), v2.normalize()));
        }
      }
    }
    if (throwing) pose('low', throwing.w * 0.85);

    // With the lens close beside her she brings the gun up in front, on that side, so the picture never loses both.
    if (w.near > 0.001) {
      // Set out from the lens itself, as far as her arms allow.
      euler(aimQ, -0.14 - pitch * 0.7, aimYaw + 0.1 * s.shoulder, -0.12 * s.shoulder);
      v.copy(s.lens).applyAxisAngle(Y, -s.facing - aimYaw); v2.copy(P[2]).applyAxisAngle(Y, -aimYaw);
      tmpP.set(clamp(v.x + 0.24 * s.shoulder, v2.x - 0.34, v2.x + 0.16), clamp(v.y - 0.27, v2.y - 0.2, v2.y + 0.22), clamp(v.z + 0.5, v2.z + 0.3, v2.z + 0.46)).applyAxisAngle(Y, aimYaw);
      gun.pos.lerp(tmpP, w.near); gun.quat.slerp(aimQ, w.near);
    }

    // The aim line turns about the shoulder pocket, so the stock stays seated at any pitch.
    const steady = Math.max(w.aim * (1 - w.tuck), w.blind);
    if (steady > 0.001) {
      euler(aimQ, -pitch, aimYaw, 0);
      // The pocket lies between the edge of the breastplate and the shoulder joint. The butt sits there for every gun.
      const b = on.butt?.position || NO_BUTT;
      pivot.copy(CARRY.aim.p).applyQuaternion(chest).add(P[2]);
      tmpP.set(0, -b.y, -b.z).applyQuaternion(aimQ).add(pivot);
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
    gun.pos.add(v); gun.pos.y += shrug * 0.16 * (1 - w.aim);
    gun.quat.multiply(euler(q, spring.swayY.x - spring.rise.x + Math.sin(2 * a) * 0.02 * bob + Math.sin(time * 1.7 + 0.5) * 0.004, spring.swayX.x + spring.side.x + Math.sin(a) * 0.03 * bob, spring.swayX.x * 0.8));

    if (w.vent > 0.001) {
      // Muzzle out to the right and the top tipped back, so the open louvres face the camera; higher when she was aiming.
      // Behind cover it comes across the chest instead and stays under the coping.
      const heat = ctx.systems.weapons?.heat || 0, shake = s.vent ? 0.25 + heat : 0;
      gun.quat.slerp(tmpQ.copy(frameQ).multiply(euler(q, mix(-0.12, 0.02, w.low), mix(-0.62, 0.72, w.cover), -0.5)), w.vent * 0.9);
      gun.pos.lerp(tmpP.set(mix(-0.31, -0.16, w.cover), mix(-0.05, 0.17, w.aim) - 0.06 * w.cover, 0.3).applyQuaternion(frameQ).add(P[2]), w.vent * 0.85);
      gun.pos.y += Math.sin(time * 71) * 0.0026 * shake * w.vent; gun.pos.x += Math.sin(time * 53) * 0.0018 * shake * w.vent;
    }
    // Off the coping the left hand goes straight back to the gun, gathering speed as it goes.
    const regain = action?.name === 'vault' ? 30 * (action.t - 0.5) : 9;
    let left = action && !action.left && regain <= 0 ? 0 : 1;
    if (action?.name === 'melee') {
      // Drawn back to the hip, driven home behind the wedge, wrenched, recovered.
      const t = action.t, pull = smooth(0, 0.2, t) * (1 - smooth(0.24, 0.38, t)), drive = smooth(0.24, 0.38, t) * (1 - smooth(0.56, 0.9, t)), wrench = smooth(0.4, 0.5, t) * (1 - smooth(0.56, 0.8, t)), k = Math.max(pull, drive);
      // Wide on her right, where it is seen past her back from the camera at that shoulder.
      // The muzzle stays outside the line of the lens, so the gun shows its length as it lands.
      euler(aimQ, 0.05 - 0.25 * pull - 0.1 * drive - pitch * 0.4, aimYaw * 0.5 - 0.5 * drive - 0.8 * pull, -0.5 * wrench + 0.2 * pull);
      tmpP.set(-0.42 + 0.04 * drive, 0.04 + 0.16 * drive, 0.14 + 0.3 * drive - 0.1 * pull).applyQuaternion(q.setFromAxisAngle(Y, aimYaw * 0.5)).add(P[2]);
      gun.pos.lerp(tmpP, k); gun.quat.slerp(aimQ, k);
    }
    // Swap: the gun goes round to its place beside the pack, the hand moves over to the other one and brings it forward.
    // The hand on that side does it: the right by the grip, the left by the fore-end.
    let away = 0, rightArm = 1;
    if (swap) {
      const was = swap.t, t = swap.t += dt / 0.42, { begin } = swap;
      via.set(swap.side * 0.6, -0.1, 0.06).applyQuaternion(chest).add(P[2]);
      tmpP.copy(gun.pos); tmpQ.copy(gun.quat);
      if (swap.from) {
        spot(swap.from, v, q);
        if (t < 0.4) round(begin ? begin.pos : tmpP, begin ? begin.quat : tmpQ, v, q, smooth(0, 0.4, t));
        else if (was < 0.6) {
          gun.pos.copy(v); gun.quat.copy(q);
          if (was < 0.4) swap.hang();
          spot(swap.to, v, q);
          const k = smooth(0.4, 0.6, t); gun.pos.lerp(v, k); gun.quat.slerp(q, k);
        }
      }
      if (t >= 0.6) {
        if (was < 0.6) swap.take();
        if (swap.from) spot(swap.to, v, q); else { v.copy(begin.pos); q.copy(begin.quat); }
        round(v, q, tmpP, tmpQ, smooth(0.6, 1, t));
      }
      away = smooth(0, 0.3, t) * (1 - smooth(0.7, 1, t));
      if (swap.side > 0 && swap.from && !throwing) rightArm = 1 - smooth(0, 0.25, t) * (1 - smooth(0.72, 0.96, t));
      last.pos.copy(gun.pos); last.quat.copy(gun.quat);
    }
    spring.elbow.step(dt, Math.max(0, jolt.back + spring.kick.x) * 3.4);
    gun.quat.multiply(euler(q, -jolt.rise, 0, -jolt.roll));
    gun.pos.addScaledVector(v.set(0, 0, 1).applyQuaternion(gun.quat), -spring.kick.x - jolt.back);
    if (on.cheek && w.aim > 0.01 && away < 1) {
      // Cheek weld: with the stock fixed in the shoulder, the head comes over until the jaw is on the comb.
      v.copy(on.cheek.position); v.x += 0.022; v.applyQuaternion(gun.quat).add(gun.pos).sub(P[2]).sub(v2.copy(O.head).applyQuaternion(chest));
      v.applyQuaternion(q.copy(M[B.head]).invert());
      const lean = clamp(Math.atan2(-v.x, Math.max(0.05, v.y)) - Math.atan2(0.094, Math.max(0.05, v.y)), -0.1, 0.44);
      M[B.head].multiply(q.setFromAxisAngle(Z, lean * w.aim * (1 - w.vent) * (1 - away)));
    }

    if (swap?.from) left = swap.side > 0 || swap.t > 0.66 ? 1 : 0;
    if (throwing) left = 0;
    to3('left', left, !left ? 16 : swap ? 20 : Math.min(9, regain), dt);
    if (swap?.t >= 1) swap = null;

    // Let go: it falls beside her, lies on its side and stays there.
    const lost = carry === 'drop' ? smooth(0.1, 0.38, action.t) : 0;
    if (lost > 0) { gun.pos.lerp(tmpP.set(-0.5, 0.06, 0.62), lost); gun.quat.slerp(euler(tmpQ, 0, -0.5, 1.5), lost); }
    rig.socket.position.copy(gun.pos); rig.socket.quaternion.copy(gun.quat);
    const armed = s.weapon && lost < 0.05 ? 1 : 0;
    hand('R', gun.quat, GRIP.f, GRIP.t, gun.pos, handQ.R, wrist.R);
    const node = on.support;
    if (node) support.copy(node.position); else support.set(0, 0.015, 0.31);
    support.applyQuaternion(gun.quat).add(gun.pos);
    // Nodes that say how they are held get the hand that fits; anything else is cradled from below.
    const kind = node?.userData.kind && HOLD[node.userData.kind] ? node.userData.kind : null;
    // Carried low on the right the fore-end is a long way off, so the hand works back along it as far as it has to.
    if (kind) {
      clasp(node, kind, grips.L, handQ.L, wrist.L);
      const far = wrist.L.distanceTo(shoulder.L) - (limb.armL.a + limb.armL.b) - 0.09;
      slip += ((kind === 'vertical' ? 0 : clamp(far * 1.5, 0, 0.11)) - slip) * (first ? 1 : ease(8, dt));
      if (slip > 0.001) clasp(node, kind, grips.L, handQ.L, wrist.L, slip);
    } else { hand('L', gun.quat, FORE.f, FORE.t, support, handQ.L, wrist.L); grips.L.copy(support); }
    grips.R.copy(gun.pos);
    let leftKind = kind || 'handguard', leftRadius = node?.userData.radius ?? 0.036;
    // Vent: the left hand leaves the fore-end for the louvre bar, holds it back as long as it is asked to, and returns.
    if (bar > 0 && on.ventGrip && !throwing) {
      const reach = smooth(0, 1, bar);
      // The bar travels with the louvres, so the hand is taken along by it.
      clasp(on.ventGrip, 'pull', v3, tmpQ, tmpP);
      grips.L.lerp(v3, reach); handQ.L.slerp(tmpQ, reach); wrist.L.lerp(tmpP, reach);
      if (reach > 0.75) { leftKind = 'pull'; leftRadius = on.ventGrip.userData.radius; }
    }
    let leftArm = w.left * armed;
    if (action?.name === 'vault' && s.plant) {
      // The left palm lands on the coping and stays put in the world while the body goes over it.
      const past = s.over ? beyond(s) : 0;
      const k = smooth(0, 0.17, action.t) * (1 - smooth(0.46, 0.66, action.t)) * (1 - smooth(0.2, 0.62, past));
      v.copy(s.plant).sub(s.pos).applyAxisAngle(Y, -s.facing); v.y += 0.03;
      if (k > 0.001) {
        tmpP.copy(v);
        // The fingers turn outward as she passes over the hand, so the wrist is never bent back on itself.
        const out = mix(0.26, 1.7, smooth(-0.15, 0.4, past));
        hand('L', unit.identity(), v2.set(Math.sin(out), -0.1, Math.cos(out)), v3.set(-Math.cos(out), 0, Math.sin(out)), tmpP, tmpQ, v);
        // One solve for both jobs: between the coping and the gun the hand is somewhere between the two.
        leftArm = Math.max(leftArm, k);
        const share = k / (k + w.left * armed * (1 - k));
        grips.L.lerp(tmpP, share); handQ.L.slerp(tmpQ, share); wrist.L.lerp(v, share);
      }
    }
    if (w.press > 0.001 && !throwing) {
      // Run up against a wall, the left palm takes the weight: fingers up on its face, or forward over a low top.
      const wallN = axis.copy(s.wall.normal).applyAxisAngle(Y, -s.facing), flat = wallN.y > 0.5, k = smooth(0, 1, w.press);
      tmpP.copy(s.wall.point).sub(s.pos).applyAxisAngle(Y, -s.facing).addScaledVector(wallN, 0.02);
      v2.set(0.12, flat ? 0 : 1, flat ? 1 : 0); v3.crossVectors(wallN, v2).negate();
      hand('L', unit.identity(), v2, v3, tmpP, tmpQ, v);
      leftArm = Math.max(leftArm, k);
      grips.L.lerp(tmpP, k); handQ.L.slerp(tmpQ, k); wrist.L.lerp(v, k);
    }
    arm('R', armed * rightArm, true); protract(w.left * armed); arm('L', leftArm, true);
    if (throwing) {
      // The captured arm, carried by the trunk: turned with the aim and hung from where her shoulder is now.
      q3.setFromAxisAngle(Y, aimYaw);
      for (const b of ['clavicleL', 'upperArmL', 'lowerArmL', 'handL']) M[B[b]].slerp(get(T2, b, tmpQ).premultiply(q3), throwing.w);
      // Until she lets go the palm is turned up and the flask stands on it. The forearm takes half of the turn.
      const up = throwing.w * (throwing.release === null ? 1 : 1 - smooth(0, 0.08, throwing.release));
      if (up > 0.001) {
        axis.copy(LOB.along).applyQuaternion(M[B.handL]); v.copy(LOB.palm).applyQuaternion(M[B.handL]);
        v2.copy(Y).addScaledVector(axis, -axis.y);
        let a = Math.atan2(v3.crossVectors(v, v2).dot(axis), v.dot(v2));
        if (a > 0.6) a -= Math.PI * 2;
        a = clamp(a, -2.6, 0.6) * up;
        M[B.handL].premultiply(q.setFromAxisAngle(axis, a));
        axis.copy(LOB.along).applyQuaternion(M[B.lowerArmL]);
        M[B.lowerArmL].premultiply(q.setFromAxisAngle(axis, a * 0.5));
      }
    }
    // Aiming or firing, the finger is on the trigger; otherwise it lies along the guard.
    const hook = armed && on.trigger && (!action || action.name === 'kneel') ? Math.max(smooth(0.3, 0.8, Math.max(w.aim, w.blind)), s.trigger || 0) * (1 - w.vent) : 0;
    if (hook > 0) aimFinger(v2.copy(on.trigger).add(v3.set(0, -0.014, 0.018 - 0.007 * (s.trigger || 0))).applyQuaternion(gun.quat).add(gun.pos).sub(wrist.R).applyQuaternion(q3.copy(handQ.R).invert()));
    fingers('R', armed * rightArm > 0.5 ? 'pistol' : 'loose', 0, s.trigger || 0, dt, hook);
    const flask = throwing && !(throwing.release > 0.09), flat = action?.name === 'vault' && s.plant && action.t < 0.6;
    if (flask) fingers('L', 'flask', 0.054, 0, dt); else if (flat || w.press > 0.4) fingers('L', 'handguard', 0.066, 0, dt); else if (w.left * armed > 0.5) fingers('L', leftKind, leftRadius, 0, dt); else fingers('L', 'loose', 0, 0, dt);
  }
  function to3(key, goal, rate, dt) { w[key] += (goal - w[key]) * ease(rate, dt); }

  function write(dt, s, beat, pace) {
    rig.root.position.copy(s.pos); rig.root.rotation.y = s.facing;
    rig.tilt.position.y = 0;
    bones.hips.position.copy(P[0]);
    BONES.forEach((name, i) => {
      const b = bones[name];
      if (PARENT[i] < 0) b.quaternion.copy(M[i]); else b.quaternion.copy(M[PARENT[i]]).invert().multiply(M[i]);
    });
    rig.root.updateMatrixWorld(true);
    settle(dt, beat, pace);
    if (action?.name === 'roll') {
      bones.pouchL.updateMatrixWorld(true);
      bones.pouchR.updateMatrixWorld(true);
      bones.pouchSide.updateMatrixWorld(true);
      bones.pauldronL.updateMatrixWorld(true);
      bones.pauldronR.updateMatrixWorld(true);
      rig.tilt.position.y = rig.rollLift();
      if (rig.tilt.position.y > 0) rig.tilt.updateMatrixWorld(true);
    }
    hangTails(dt, s.pos.y);
    // Cut short, she unfolds no faster than the next pose takes over.
    balled = Math.max(action?.name === 'roll' ? smooth(0, 0.2, action.at) * (1 - smooth(0.6, 0.85, action.at)) : 0, balled - dt / 0.25);
  }

  return {
    clips, update, play, stop, cut, weights: w,
    /** 0..1: how far the gun has come up to the aim line. */
    get raised() { return Math.max(w.aim * (1 - w.tuck), w.blind); },
    /** The carrying poses, live: change a p or q and the next frame shows it. */
    carry: CARRY,
    get phase() { return phase; }, set phase(p) { phase = p; },
    get action() { return action?.name || null; }, get actionTime() { return action ? action.t : 0; },
    /** pitch, yaw in radians on the gun; kick in metres back into the shoulder. */
    recoil(pitch, yaw, kick) { spring.rise.kick(pitch * 30); spring.side.kick(yaw * 30); spring.kick.kick(kick * 34); spring.hitP.kick(-kick * 3); },
    /** Knocks the trunk away from a direction given in model space. */
    hit(x, z, k) {
      const name = k > 0.95 ? 'stagger' : hits++ % 3 === 2 ? 'hitHead' : 'hitChest', clip = clips[name];
      // Struck clips fall straight back (-z); turn that to the way this blow pushes.
      if (clip) flinch = { clip, t: 0, k: 0.6 + 0.4 * k, yaw: Math.atan2(-x, -z) };
      spring.hitP.kick(z * 2.2 * k); spring.hitR.kick(-x * 2.2 * k); spring.hitY.kick((x + 0.3) * 2.4 * k); spring.dip.kick(-0.35 * k);
    },
    dip(k) { spring.dip.kick(-k); },
    /**
     * Trades the gun in the hand, `old`, for `now`. `from` and `to` are their places on her back, `side` +1 left or -1 right;
     * hang() and take() are called as each gun meets its place or the hand. Without `from` the gun in the hand just comes up.
     */
    swap(next) { swap = { ...next, t: next.from ? 0 : 0.6, begin: swap || !next.from ? { pos: last.pos.clone(), quat: last.quat.clone() } : null }; },
    /** 0..1: how far she is balled up in a roll. */
    get balled() { return balled; },
    /** True until the new gun is up. */
    get swapping() { return !!swap; },
    throwHold() { throwing = { t: 0, w: 0, at: 0, from: 0, release: null }; },
    throwRelease() { if (throwing && throwing.release === null) { throwing.release = 0; throwing.from = throwing.at; } },
    throwCancel() { throwing = null; },
    /** True while the flask is still in her hand. */
    get holding() { return !!throwing && (throwing.release === null || throwing.release < 0.05); },
    reset() { first = true; balled = 0; action = drop = swap = null; behind = false; actionW = 0; throwing = flinch = null; pelvisYaw = 0; effort = 0; fade = 1; Object.values(spring).forEach((x) => x.set(0)); w.left = w.head = 1; w.vent = w.press = w.near = w.kneel = bar = 0; venting = false; lastVel.set(0, 0, 0); },
    feet,
  };
}
