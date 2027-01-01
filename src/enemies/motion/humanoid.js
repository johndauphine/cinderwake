/**
 * Potter and Bellows. Legs and carriage come from captured walking (or a procedural gait when no clips are loaded);
 * aim, weapon handling, attacks, flinches and staggers are layered on top. Joints lag and overshoot like machinery.
 */
import { BONES, sampler } from './clips.js';
import { reaction, sway as carried } from './reactions.js';
import { buckle, clamp, ease, gait, jolted, mix, notch, pulse, spring, wrap, FOOT } from './common.js';

const GAITS = ['stroll', 'walk', 'walkfast', 'run', 'sprint'];
const out = { root: null, back: false };

/** Advances the walk cycle and leaves a blended sample in the sampler. Returns null without clips. */
function carriage(e, dt, clips, o) {
  const speed = Math.hypot(e.vel.x, e.vel.z), c = Math.cos(e.yaw), s = Math.sin(e.yaw);
  const lx = e.vel.x * c - e.vel.z * s, lz = e.vel.x * s + e.vel.z * c;
  if (speed > 0.15) {
    const a = Math.atan2(lx, lz), back = Math.abs(a) > (e.backwards ? 1.45 : 1.85);
    e.backwards = back;
    e.travel += wrap((back ? wrap(a + Math.PI) : a) - e.travel) * (1 - Math.exp(-9 * dt));
  }
  if (!clips) return null;
  const sc = o.stride, first = clips.stroll, move = ease(speed / (first.speed * sc * 0.8));
  let i = 0;
  while (i < GAITS.length - 2 && clips[GAITS[i + 1]].speed * sc < speed) i++;
  const a = clips[GAITS[i]], b = clips[GAITS[i + 1]], t = clamp((speed - a.speed * sc) / ((b.speed - a.speed) * sc));
  // No two walk at quite the same beat, so a group never falls into step.
  const beat = o.cadence * (0.92 + 0.16 * e.seed), pace = mix(a.speed, b.speed, t) * sc, dur = mix(a.dur, b.dur, t) * beat;
  // Stride length absorbs part of any mismatch, cadence the rest.
  const want = speed / Math.max(0.2, pace), k = clamp(Math.sqrt(want), 0.55, 1.35);
  e.phase = (e.phase + ((e.backwards ? -1 : 1) * dt * move * (want / k)) / dur + 1) % 1;
  e.idleT += dt / clips.idle.dur * o.idleRate;
  const S = sampler.begin().add(clips.idle, e.idleT, 1 - move).add(a, e.phase, move * (1 - t)).add(b, e.phase, move * t).end();
  e.stride = k * beat * move;
  e.moving = move;
  return S;
}

/** Feet from ankle paths, locked to the ground while they carry weight, then legs by IK. */
function legs(e, dt, S, o, ground, onStep) {
  const p = e.pose, id = o.id, D = o.dim, c = Math.cos(e.yaw), s = Math.sin(e.yaw), f = e.feet;
  const tc = Math.cos(e.travel), ts = Math.sin(e.travel);
  const air = e.rise > 0.05, landed = e.airborne && !air;
  e.airborne = air;
  if (!S && !air) gait(e, dt, { homes: o.homes, offsets: [0, 0.5], swing: 0.42, lift: 0.09 * o.size, hz: clamp(Math.hypot(e.vel.x, e.vel.z) / (0.9 * o.size), 0.7, 2.6), slack: 0.06 * o.size }, ground, onStep);
  for (let n = 0; n < 2; n++) {
    const k = n * FOOT, sign = n ? -1 : 1, side = n ? 'R' : 'L';
    let x, y, z, toe = 0;
    if (landed) { f[k + 1] = ground(f[k], f[k + 2]); f[k + 6] = -1; onStep?.(e, n); }
    if (air) {
      // Dropping from the gantry: knees drawn up, one foot ahead of the other, ready for the ground.
      const hx = o.homes[n][0], hz = (n ? 0.2 : -0.12) * o.size;
      f[k] = e.pos.x + hx * c + hz * s; f[k + 2] = e.pos.z - hx * s + hz * c; f[k + 1] = e.pos.y + e.rise + (n ? 0.3 : 0.16) * o.size; f[k + 6] = -1; toe = 0.4;
    } else if (S) {
      const ax = S.ankle[n * 4], ay = S.ankle[n * 4 + 1], az = S.ankle[n * 4 + 2] * e.stride + (1 - e.moving) * o.homes[n][1] + o.ahead * e.moving * (e.backwards ? -1 : 1), on = S.ankle[n * 4 + 3];
      // Braced to fire, it stands wider, with the back foot further behind.
      const set = e.brace * (1 - e.moving), rear = o.homes[n][1] < 0;
      const hx = o.homes[n][0] * (1 + 0.3 * set) + sign * ax * 0.6 * e.moving + az * ts * e.moving, hz = az * mix(1, tc, e.moving) + (rear ? -0.2 : 0.05) * o.size * set;
      const wx = e.pos.x + hx * c + hz * s, wz = e.pos.z - hx * s + hz * c, g = ground(wx, wz);
      if (f[k + 6] === -1) {
        const off = Math.hypot(wx - f[k], wz - f[k + 2]);
        if (on < 0.5) { f[k + 6] = -2; f[k + 3] = f[k] - wx; f[k + 4] = f[k + 1] - g - ay; f[k + 5] = f[k + 2] - wz; }
        // Only a standing figure shuffles, and only with its other foot down; a walking one waits for the next step.
        else if (off > o.slack * (1 + 4 * e.moving) && f[(1 - n) * FOOT + 6] === -1) { f[k + 6] = 0; f[k + 3] = f[k]; f[k + 4] = f[k + 1]; f[k + 5] = f[k + 2]; }
      }
      if (f[k + 6] >= 0) {
        // Shuffle step: used when turning or settling on the spot.
        const t = (f[k + 6] = Math.min(1, f[k + 6] + dt / o.shuffle)), h = ease(t);
        f[k] = mix(f[k + 3], wx, h); f[k + 2] = mix(f[k + 5], wz, h); f[k + 1] = mix(f[k + 4], g, h) + Math.sin(Math.PI * t) * 0.085 * o.size;
        if (t >= 1) { f[k + 6] = -1; f[k + 1] = g; onStep?.(e, n); }
      } else if (f[k + 6] === -1) { if (rear) toe = e.heel; } else if (f[k + 6] === -2) {
        const d = Math.exp(-11 * dt);
        f[k + 3] *= d; f[k + 4] *= d; f[k + 5] *= d;
        f[k] = wx + f[k + 3]; f[k + 1] = Math.max(g, g + ay * o.lift + f[k + 4]); f[k + 2] = wz + f[k + 5];
        toe = clamp(ay * 3.4, 0, 0.8) * (az < 0 ? 1 : -0.55) * (e.backwards ? -0.5 : 1);
        if (on >= 0.5) { f[k + 6] = -1; f[k + 1] = g; onStep?.(e, n); }
      }
    } else if (f[k + 6] >= 0) toe = Math.sin(f[k + 6] * Math.PI * 2) * 0.5;
    x = f[k]; y = f[k + 1] + D.ankle; z = f[k + 2];
    e.tread[n * 3] = x; e.tread[n * 3 + 1] = f[k + 1]; e.tread[n * 3 + 2] = z;
    const turn = e.yaw + sign * 0.14 + e.travel * 0.25 * e.moving, fx = Math.sin(turn), fz = Math.cos(turn);
    p.limb(id[`upperLeg${side}`], id[`lowerLeg${side}`], D.thigh, D.shin, x, y, z, fx + sign * c * 0.12, 0.12, fz - sign * s * 0.12);
    const i = id[`foot${side}`], ct = Math.cos(toe), st = Math.sin(toe);
    p.place(i);
    p.hang(i, -fx * st, -ct, -fz * st, fx * ct, -st, fz * ct);
    p.strut(id[`ram${side}`], id[`rod${side}`]);
  }
}

/** Blend a clip rotation (toned down) with an added Euler rotation and, from R, bone n of a reaction; the joint lags behind. */
function joint(p, i, S, b, amount, x, y, z, k, R = null, n = 0) {
  const o = i * 4, L = p.lq, t = q0;
  if (S) {
    const a = b * 4;
    t[0] = S.rot[a] * amount; t[1] = S.rot[a + 1] * amount; t[2] = S.rot[a + 2] * amount; t[3] = 1 + (S.rot[a + 3] - 1) * amount;
    const l = 1 / Math.hypot(t[0], t[1], t[2], t[3]); t[0] *= l; t[1] *= l; t[2] *= l; t[3] *= l;
  } else { t[0] = t[1] = t[2] = 0; t[3] = 1; }
  p.setEuler(q1, 0, x, y, z);
  const ax = q1[0], ay = q1[1], az = q1[2], aw = q1[3];
  let rx = ax * t[3] + aw * t[0] + ay * t[2] - az * t[1], ry = ay * t[3] + aw * t[1] + az * t[0] - ax * t[2];
  let rz = az * t[3] + aw * t[2] + ax * t[1] - ay * t[0], rw = aw * t[3] - ax * t[0] - ay * t[1] - az * t[2];
  if (R) {
    const m = n * 4, bx = R.q[m], by = R.q[m + 1], bz = R.q[m + 2], bw = R.q[m + 3], cx = rx, cy = ry, cz = rz;
    rx = bw * cx + bx * rw + by * cz - bz * cy; ry = bw * cy - bx * cz + by * rw + bz * cx; rz = bw * cz + bx * cy - by * cx + bz * rw; rw = bw * rw - bx * cx - by * cy - bz * cz;
  }
  if (rx * L[o] + ry * L[o + 1] + rz * L[o + 2] + rw * L[o + 3] < 0) { rx = -rx; ry = -ry; rz = -rz; rw = -rw; }
  rx = mix(L[o], rx, k); ry = mix(L[o + 1], ry, k); rz = mix(L[o + 2], rz, k); rw = mix(L[o + 3], rw, k);
  const l = 1 / Math.hypot(rx, ry, rz, rw);
  L[o] = rx * l; L[o + 1] = ry * l; L[o + 2] = rz * l; L[o + 3] = rw * l;
}
const q0 = new Float32Array(4), q1 = new Float32Array(4), B = Object.fromEntries(BONES.map((b, i) => [b, i]));

/** Heading and pitch from the enemy to what it is looking at, relative to its body. */
function regard(e, height, limit) {
  const dx = e.look.x - e.pos.x, dy = e.look.y - (e.pos.y + height), dz = e.look.z - e.pos.z, d = Math.hypot(dx, dz);
  e.lookYaw = d > 0.3 ? clamp(wrap(Math.atan2(dx, dz) - e.yaw), -limit, limit) : 0;
  e.lookPitch = clamp(Math.atan2(dy, Math.max(0.5, d)), -0.7, 0.8);
}

/** Bones a reaction moves, in the order it lists them. */
const R_SPINE = 1, R_CHEST = 2, R_NECK = 3, R_HEAD = 4;

export function createHumanoid(rig, o) {
  o.id = rig.id;
  return { o, carriage: (e, dt, clips) => carriage(e, dt, clips, o), legs: (e, dt, S, ground, onStep) => legs(e, dt, S, o, ground, onStep) };
}

// ---- Potter -----------------------------------------------------------------------------------------------------

/** How far the Potter stoops, in radians, shared between spine and chest. */
const HUNCH = 0.42;

export function potter(body) {
  const { id, dim: D } = body.o;
  const g = [0, 0, 0], a = [0, 0, 0], up = [0, 0, 0];
  return function animate(e, dt, env) {
    const p = e.pose, act = e.act, S = body.carriage(e, dt, env.clips.potter), root = S ? S.root : null;
    regard(e, 1.45, 1.15);
    const run = clamp((Math.hypot(e.vel.x, e.vel.z) - 2.4) / 1.2), stun = act.name === 'stagger' ? pulse(act.k, 0, 0.12, 0.78, 1) : 0;
    const aim = clamp(spring(e, 11, e.dead ? 0 : e.aimW * (1 - stun), 2.6, 0.8, dt), 0, 1.06), low = spring(e, 12, e.crouchW, 1.9, 0.72, dt);
    const ay = notch(spring(e, 2, e.lookYaw, 3.2, 0.58, dt), 0.12, 0.35 * (1 - e.moving)), ap = spring(e, 3, e.lookPitch * aim, 3.2, 0.62, dt);
    const hit = jolted(e), recoil = spring(e, 4, 0, 6, 0.4, dt), jolt = spring(e, 8, 0, 3.4, 0.32, dt), fx = spring(e, 5, 0, 3.1, 0.34, dt) + hit.pitch * 0.3, fz = spring(e, 6, 0, 3.1, 0.34, dt) + hit.roll * 0.3, fy = spring(e, 7, 0, 2.7, 0.34, dt);
    const lean = spring(e, 0, clamp(e.accF * 0.03, -0.16, 0.2), 2.2, 0.5, dt), roll = spring(e, 1, clamp(e.accS * 0.03, -0.14, 0.14), 2.2, 0.5, dt);
    e.brace = spring(e, 16, e.dead || e.aimW < 0.9 ? 0 : 1, 2.2, 0.8, dt); e.heel = clamp(recoil * 0.45, 0, 0.5);
    // Each round drives the hips back over the rear foot; the chest and rifle follow.
    const knocked = recoil * 0.075, sy = Math.sin(e.yaw), cy = Math.cos(e.yaw);
    const blade = aim * (1 - run) * 0.5, R = reaction(e), die = buckle(e), limp = e.dead ? ease(act.k / 0.4) : 0;
    // Which foot leads, -1..1. Hips follow it, chest and rifle answer the other way.
    const f = e.feet, lead = spring(e, 15, clamp(((f[0] - f[FOOT]) * Math.sin(e.yaw) + (f[2] - f[FOOT + 2]) * Math.cos(e.yaw)) / 0.62, -1, 1) * e.moving, 4, 0.55, dt);

    const stand = root ? root[0] : D.stand - 0.02 + Math.sin(e.phase * Math.PI * 4) * 0.018 * e.moving;
    const sag = 0.045 + low * 0.34 + stun * (R ? 0.04 : 0.16) + die.sag * 0.4 + die.tip * 0.36 - jolt * 0.05 + Math.abs(lead) * 0.018;
    const tx = die.tip * die.x * 0.5, tz = die.tip * die.z * 0.5, c0 = Math.cos(e.yaw), s0 = Math.sin(e.yaw);
    p.root(id.hips, e.pos.x + tx * c0 + tz * s0 + hit.x * 0.055 - sy * knocked, e.pos.y + e.rise + stand - 0.012 - sag - Math.abs(recoil) * 0.035 - e.brace * 0.03, e.pos.z - tx * s0 + tz * c0 + hit.z * 0.055 - cy * knocked, e.yaw - blade * 0.45 + (root ? root[2] * 0.7 : 0) - lead * 0.12,
      (root ? root[1] * 0.55 : 0) + low * 0.2 + lean - recoil * 0.09 + stun * 0.25 + die.tip * die.z * 1.35 + die.sag * 0.12, (root ? root[3] : 0) + roll - die.tip * die.x * 1.35 + die.wobble * 0.12);
    carried(e, id.hips, R, D.thigh + D.shin);
    body.legs(e, dt, S, env.ground, env.step);

    const k = 1 - Math.exp(-22 * dt), away = stun * Math.sin(e.time * 7 + e.seed) * 0.12;
    const loose = 0.85 - aim * 0.35, turn = lead * (0.13 - aim * 0.05);
    joint(p, id.spine, S, B.spine, loose, HUNCH * 0.45 + lean + ap * -0.2 + low * 0.14 + fx * 0.6 + stun * 0.35 + limp * 0.3 - jolt * 0.05, ay * 0.3 - blade * 0.3 + fy * 0.5 + turn, fz * 0.6 + away + lead * 0.035 + die.wobble * 0.2, k, R, R_SPINE);
    joint(p, id.chest, S, B.chest, loose, HUNCH * 0.55 + ap * -0.5 + low * 0.1 + fx * 0.7 + stun * 0.3 - recoil * 0.2 + limp * 0.4 - jolt * 0.07, ay * 0.55 - blade * 0.75 + fy * 0.7 + turn * 1.3 - recoil * 0.12, fz * 0.7 - lead * 0.05 + 0.09 * (1 - low), k, R, R_CHEST);
    const hy = spring(e, 9, clamp(e.lookYaw - ay * 0.85, -0.9, 0.9) + blade * 1.4, 4.2, 0.42, dt), hp = spring(e, 10, -e.lookPitch * 0.7 - stun * 0.5, 4.2, 0.42, dt);
    joint(p, id.neck, S, B.neck, 0.3, HUNCH * -0.4 + hp * 0.4 - low * 0.12, hy * 0.45, fz * -0.5, k, R, R_NECK);
    joint(p, id.head, S, B.head, 0.25, HUNCH * -0.5 + hp * 0.6 - low * 0.12 + fx * 0.5 + limp * 0.55 + recoil * 0.12, hy * 0.55 - turn * 1.6, 0.05 + Math.sin(e.time * 0.7 + e.seed * 9) * 0.03 + aim * 0.1 + fz * 0.8, k, R, R_HEAD);

    // The rifle: a point and direction in the chest's frame, blended between carry, run and aim.
    const swing = S ? Math.sin(e.phase * Math.PI * 2) * run : 0, idle = Math.sin(e.time * 1.1 + e.seed * 5) * 0.008;
    const w = clamp(aim), r = run * (1 - w), c = 1 - w - r;
    const gx = -0.14 * w - 0.11 * r - 0.13 * c, gy = 0.27 * w + 0.1 * r + 0.08 * c + idle, gz = 0.24 * w + 0.25 * r + 0.27 * c - recoil * 0.17;
    let v = p.point(id.chest, gx + swing * 0.02 - lead * 0.022 * c, gy - stun * 0.12 - limp * 0.16 + jolt * 0.03, gz); g[0] = v[0]; g[1] = v[1]; g[2] = v[2];
    v = p.dir(id.chest, 0.62 * r + 0.5 * c + lead * 0.07 * c, 0.62 * r - 0.16 * c - stun * 0.5 - limp * 0.7 + jolt * 0.06, 0.55 * r + 0.72 * c); a[0] = v[0]; a[1] = v[1]; a[2] = v[2];
    const yaw = e.yaw + ay, cp = Math.cos(ap + recoil * 0.28), sp = Math.sin(ap + recoil * 0.28);
    a[0] = a[0] * (1 - w) + Math.sin(yaw) * cp * w; a[1] = a[1] * (1 - w) + sp * w; a[2] = a[2] * (1 - w) + Math.cos(yaw) * cp * w;
    const l = 1 / Math.hypot(a[0], a[1], a[2]); a[0] *= l; a[1] *= l; a[2] *= l;
    v = p.dir(id.chest, 0.1 * (1 - w), 1, 0.12 * (1 - w)); up[0] = v[0] * (1 - w * 0.7); up[1] = mix(v[1], 1, w * 0.7); up[2] = v[2] * (1 - w * 0.7);
    p.wp[id.gun * 3] = g[0]; p.wp[id.gun * 3 + 1] = g[1]; p.wp[id.gun * 3 + 2] = g[2];
    // hang() wants the down axis square to the barrel.
    const d = up[0] * a[0] + up[1] * a[1] + up[2] * a[2];
    up[0] -= a[0] * d; up[1] -= a[1] * d; up[2] -= a[2] * d;
    p.hang(id.gun, -up[0], -up[1], -up[2], a[0], a[1], a[2]);

    grip(p, 'R', 0.0, 0.035, -0.045, -1);
    // The left hand lets go for a moment when the figure is thrown about.
    grip(p, 'L', 0.0, 0.075, 0.27 - stun * 0.03, 1);

    const kl = knee(p, 'L', e), kr = knee(p, 'R', e), sway = spring(e, 13, lean * -1.5 + fx, 2.4, 0.3, dt);
    p.rot(id.tassetL, -Math.max(0, kl) * 0.62 + sway * 0.4, 0, Math.max(0, -kl) * 0.1);
    p.rot(id.tassetR, -Math.max(0, kr) * 0.62 + sway * 0.4, 0, -Math.max(0, -kr) * 0.1);
    p.rot(id.tail, Math.max(0, -Math.min(kl, kr)) * 0.45 + sway * 0.3, 0, 0);
    p.rot(id.pauldron, sway * 0.3, 0, spring(e, 14, roll * 1.4 + fz, 3.4, 0.25, dt) * 0.5);
  };

  /** Puts a hand on the rifle at a point in the gun's frame, palm towards it. */
  function grip(p, side, x, y, z, sign) {
    let v = p.point(id.gun, x, y, z); const hx = v[0], hy = v[1], hz = v[2];
    v = p.dir(id.gun, -0.35 * sign, -0.8, side === 'R' ? 0.75 : 0.35); const dx = v[0], dy = v[1], dz = v[2];
    v = p.dir(id.gun, 0, 0.3, 1); const ux = v[0], uy = v[1], uz = v[2], q = 0.08 / Math.hypot(dx, dy, dz);
    v = p.dir(id.chest, 0.62 * sign, -0.85, side === 'R' ? -0.55 : -0.1);
    p.limb(id[`upperArm${side}`], id[`lowerArm${side}`], D.upper, D.fore, hx - dx * q, hy - dy * q, hz - dz * q, v[0], v[1], v[2]);
    const i = id[`hand${side}`];
    p.place(i); p.hang(i, dx, dy, dz, ux, uy, uz);
  }

  /** How far forward the knee is, as a sine of the thigh's angle in the hips' frame. */
  function knee(p, side) {
    const v = p.dir(id.hips, 0, 0, 1), k = id[`lowerLeg${side}`] * 3, h = id[`upperLeg${side}`] * 3, w = p.wp;
    return ((w[k] - w[h]) * v[0] + (w[k + 1] - w[h + 1]) * v[1] + (w[k + 2] - w[h + 2]) * v[2]) / D.thigh;
  }
}

// ---- Bellows ----------------------------------------------------------------------------------------------------

export function bellows(body) {
  const { id, dim: D } = body.o;
  const t = [0, 0, 0], h = [0, 0, 0];
  return function animate(e, dt, env) {
    const p = e.pose, act = e.act, k = act.k, S = body.carriage(e, dt, env.clips.bellows), root = S ? S.root : null;
    regard(e, 1.7, 0.95);
    const stun = act.name === 'stagger' ? pulse(k, 0, 0.1, 0.8, 1) : act.name === 'reel' ? pulse(k, 0, 0.14, 0.3, 1) * 0.6 : 0;
    // Gout: a full breath, a held beat, then the long pour of flame. Slam: rear up, hang, drop.
    const gout = act.name === 'gout', inhale = gout ? ease(k / 0.2) * (1 - ease((k - 0.3) / 0.62)) : 0, blow = gout ? pulse(k, 0.26, 0.31, 0.88, 0.96) : 0;
    const slam = act.name === 'slam', rear = slam ? pulse(k, 0, 0.36, 0.44, 0.52) : 0, drop = slam ? pulse(k, 0.44, 0.52, 0.72, 1) : 0;
    const ay = spring(e, 2, e.lookYaw, 1.9, 0.55, dt), ap = spring(e, 3, e.lookPitch, 1.9, 0.6, dt);
    const hit = jolted(e), fx = spring(e, 5, 0, 2.0, 0.32, dt) + hit.pitch * 0.26, fz = spring(e, 6, 0, 2.0, 0.32, dt) + hit.roll * 0.26, fy = spring(e, 7, 0, 1.8, 0.32, dt);
    const lean = spring(e, 0, clamp(e.accF * 0.03, -0.1, 0.14), 1.5, 0.45, dt), roll = spring(e, 1, clamp(e.accS * 0.03, -0.1, 0.1), 1.5, 0.45, dt);
    const jolt = spring(e, 8, 0, 3.4, 0.28, dt), R = reaction(e), die = buckle(e), tx = die.tip * die.x * 0.7, tz = die.tip * die.z * 0.7, c0 = Math.cos(e.yaw), s0 = Math.sin(e.yaw);

    // The gout pushes back: it leans into the flame, is driven on to its rear foot in surges, and wrestles the burner.
    e.brace = spring(e, 4, gout || slam ? 1 : 0, 1.5, 0.8, dt);
    const surge = blow * (0.65 + 0.35 * Math.sin(e.time * 8.3) * Math.sin(e.time * 3.1 + 1)), back = surge * 0.13, sweep = blow * Math.sin(e.time * 2.3 + e.seed * 6);
    e.heel = clamp(surge * 0.3, 0, 0.3);
    const stand = (root ? root[0] : D.stand - 0.03) - 0.03 - e.brace * 0.05 - surge * 0.03 + jolt * 0.05 - drop * 0.2 - rear * -0.02 - stun * 0.2 - blow * 0.05 - die.sag * 0.42 - die.tip * 0.22;
    p.root(id.hips, e.pos.x + tx * c0 + tz * s0 + hit.x * 0.07 - s0 * back + c0 * sweep * 0.04, e.pos.y + e.rise + stand, e.pos.z - tx * s0 + tz * c0 + hit.z * 0.07 - c0 * back - s0 * sweep * 0.04, e.yaw + (root ? root[2] * 0.5 : 0) + sweep * 0.07,
      (root ? root[1] * 0.4 : 0) + lean + drop * 0.25 - inhale * 0.1 + blow * 0.13 - surge * 0.09 + stun * 0.2 + die.tip * die.z * 1.2 + die.sag * 0.1, (root ? root[3] * 1.5 : 0) + roll - sweep * 0.04 - die.tip * die.x * 1.2 + die.wobble * 0.09);
    carried(e, id.hips, R, D.thigh + D.shin);
    body.legs(e, dt, S, env.ground, env.step);

    const q = 1 - Math.exp(-13 * dt), shiver = blow * Math.sin(e.time * 61) * 0.007;
    joint(p, id.spine, S, B.spine, 0.45, 0.06 + lean + fx * 0.6 - inhale * 0.16 + drop * 0.3 - rear * 0.18 + stun * 0.3 + blow * 0.1, ay * 0.35 + fy * 0.6 + rear * 0.2, fz * 0.6 + shiver, q, R, R_SPINE);
    joint(p, id.chest, S, B.chest, 0.4, 0.04 + fx * 0.5 - inhale * 0.14 + drop * 0.4 - rear * 0.2 + stun * 0.25 + blow * 0.12 + die.sag * 0.3, ay * 0.45 + fy * 0.5 + rear * 0.3 - drop * 0.25, fz * 0.5, q, R, R_CHEST);
    const hy = spring(e, 9, clamp(e.lookYaw - ay * 0.8, -0.7, 0.7), 2.8, 0.4, dt), hp = spring(e, 10, -e.lookPitch + 0.1 - stun * 0.4, 2.8, 0.4, dt);
    joint(p, id.neck, S, B.neck, 0.2, hp * 0.4, hy * 0.5, 0, q, R, R_NECK);
    joint(p, id.head, S, B.head, 0.2, hp * 0.5 + fx * 0.5, hy * 0.5, fz * 0.7 + Math.sin(e.time * 0.6 + e.seed * 7) * 0.02, q, R, R_HEAD);
    // Pressure lifts the brow off the fire behind it and makes it chatter.
    const press = Math.max(inhale * ease(k / 0.12), blow * 0.6);
    p.shift(id.brow, 0, press * 0.03 + Math.max(0, jolt) * 0.02, 0);
    p.rot(id.brow, -press * 0.3 + Math.sin(e.time * 31) * 0.05 * press, 0, Math.sin(e.time * 23 + 1) * 0.04 * press);

    const breath = Math.sin(e.time * 1.25 + e.seed * 6) * 0.018, puff = spring(e, 15, inhale * 0.17 - blow * 0.04 + breath, 3.2, 0.42, dt);
    e.puff = puff;
    // Drawing breath: the breastplate slides forward, the sill drops, the flanks open like gills and the bars rise.
    const wide = Math.max(0, puff);
    for (const n of [id.apron, id.apronL]) { p.shift(n, 0, puff * 0.12, puff * 0.6); p.rot(n, -wide * 0.5, 0, 0); }
    p.shift(id.sill, 0, -wide * 0.3, wide * 0.2); p.rot(id.sill, wide * 0.5, 0, 0);
    p.shift(id.flankL, wide * 0.35, 0, 0); p.rot(id.flankL, 0, 0, wide * 1.5);
    p.shift(id.flankR, -wide * 0.35, 0, 0); p.rot(id.flankR, 0, 0, -wide * 1.5);
    p.shift(id.bars, 0, wide * 0.3, puff * 0.3);

    // Burner arm: swings at the walk, then levels along the aim. Crusher: overhead and down.
    const level = spring(e, 11, gout && k < 0.93 ? 1 : 0, 2.3, 0.62, dt);
    arm(e, p, S, 'R', q, (sh) => {
      const yaw = e.yaw + ay, cp = Math.cos(ap - 0.06), w = clamp(level);
      t[0] = Math.sin(yaw) * cp; t[1] = Math.sin(ap - 0.06) + Math.sin(e.time * 47) * 0.012 * blow; t[2] = Math.cos(yaw) * cp;
      // Hand well forward and a little inside the shoulder, burner continuing the forearm.
      const reach = 0.84 - blow * 0.05, s = Math.sin(e.yaw), c = Math.cos(e.yaw);
      h[0] = mix(h[0], sh[0] + t[0] * reach + c * 0.2, w); h[1] = mix(h[1], sh[1] - 0.34 + t[1] * reach, w); h[2] = mix(h[2], sh[2] + t[2] * reach - s * 0.2, w);
      return w;
    });
    const up = spring(e, 13, rear * 1 - drop * 1, 3.0, 0.5, dt);
    arm(e, p, S, 'L', q, (sh) => {
      const s = Math.sin(e.yaw), c = Math.cos(e.yaw), w = clamp(Math.abs(up) * 1.4), r = up > 0;
      const f = r ? 0.12 : 0.62, y = r ? 0.86 : -0.86, x = r ? 0.1 : -0.12;
      t[0] = s * (r ? -0.3 : 0.35); t[1] = r ? 1 : -1; t[2] = c * (r ? -0.3 : 0.35);
      h[0] = mix(h[0], sh[0] + s * f + c * x, w); h[1] = mix(h[1], sh[1] + y, w); h[2] = mix(h[2], sh[2] + c * f - s * x, w);
      return w;
    });
  };

  /** Clip-driven hand position, adjusted by the caller, then solved by IK so the elbow stays believable. */
  function arm(e, p, S, side, q, adjust) {
    const s = side === 'R' ? -1 : 1, U = id[`upperArm${side}`], F = id[`lowerArm${side}`], H = id[`hand${side}`];
    joint(p, U, S, B[`upperArm${side}`], S ? 0.75 : 0, -0.1, 0, 0.2 * s, q);
    joint(p, F, S, B[`lowerArm${side}`], S ? 0.75 : 0, -0.4, 0, 0, q);
    let v = p.point(F, 0, -D.fore, 0); h[0] = v[0]; h[1] = v[1]; h[2] = v[2];
    v = p.dir(F, 0, -1, 0); const dx = v[0], dy = v[1], dz = v[2];
    const sh = [p.wp[U * 3], p.wp[U * 3 + 1], p.wp[U * 3 + 2]], w = adjust(sh);
    v = p.dir(id.chest, 0.75 * s, -0.5, -0.7);
    p.limb(U, F, D.upper, D.fore, h[0], h[1], h[2], v[0], v[1], v[2]);
    p.place(H);
    v = p.dir(id.chest, 0, 0.35, 1);
    p.hang(H, mix(dx, t[0], w), mix(dy, t[1], w), mix(dz, t[2], w), v[0], v[1], v[2]);
    p.strut(id[`armRam${side}`], id[`armRod${side}`]);
  }
}
