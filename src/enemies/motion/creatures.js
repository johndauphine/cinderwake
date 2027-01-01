/** Procedural motion for the three Kilnborn with no human shape: Shard, Lantern and the Crucible Saint. */
import { buckle, clamp, damp, ease, gait, jolted, mix, notch, pulse, spring, wrap, FOOT, LEAP, TAU } from './common.js';
import { DIM as SH, rig as shardRig } from '../models/shard.js';
import { DIM as LA, rig as lanternRig } from '../models/lantern.js';
import { DIM as SA, LEGS, rig as saintRig } from '../models/saint.js';

const facing = (e, height, limit, range) => {
  const dx = e.look.x - e.pos.x, dy = e.look.y - (e.pos.y + height), dz = e.look.z - e.pos.z, d = Math.hypot(dx, dz);
  e.lookYaw = d > 0.3 ? clamp(wrap(Math.atan2(dx, dz) - e.yaw), -limit, limit) : 0;
  e.lookPitch = clamp(Math.atan2(dy, Math.max(0.6, d)), -range, range);
};

// ---- Shard ------------------------------------------------------------------------------------------------------

const SHARD_HOMES = [[SH.foreX, SH.foreZ + 0.1], [-SH.foreX, SH.foreZ + 0.1], [SH.hindX, SH.hindZ - 0.02], [-SH.hindX, SH.hindZ - 0.02]];
const TROT = [0, 0.5, 0.5, 0], GALLOP = [0.52, 0.64, 0, 0.1], off = [0, 0, 0, 0];
const shardGait = { homes: SHARD_HOMES, offsets: off, swing: 0.45, lift: 0.14, hz: 1.4, slack: 0.05 };

export function shard(e, dt, env) {
  const p = e.pose, id = shardRig.id, act = e.act, k = act.k;
  facing(e, 0.8, 1.0, 0.7);
  const speed = Math.hypot(e.vel.x, e.vel.z), gallop = ease((speed - 2.4) / 1.6);
  for (let i = 0; i < 4; i++) off[i] = gallop > 0.5 ? GALLOP[i] : TROT[i];
  shardGait.hz = clamp(speed / (1.05 + speed * 0.2), 0.9, 2.8); shardGait.swing = 0.42 + gallop * 0.14; shardGait.lift = 0.11 + gallop * 0.12;
  const air = e.rise > 0.03 || (act.name === 'leap' && k > LEAP.go && k < LEAP.go + LEAP.air + 0.06);
  if (!air) gait(e, dt, shardGait, env.ground, env.step);

  // Leap: drop into a coil with the throat raised and burning, hold it for half a second, then go. Slash: rear up on the hind legs, blade high.
  const coil = act.name === 'leap' ? pulse(k, 0, 0.07, LEAP.go - 0.02, LEAP.go + 0.03) : 0, fly = act.name === 'leap' ? pulse(k, LEAP.go, LEAP.go + 0.07, LEAP.go + LEAP.air, LEAP.go + LEAP.air + 0.12) : 0;
  const rear = act.name === 'slash' ? pulse(k, 0, 0.42, 0.5, 0.6) : 0, cut = act.name === 'slash' ? pulse(k, 0.5, 0.58, 0.68, 0.95) : 0;
  const stun = act.name === 'stagger' ? pulse(k, 0, 0.12, 0.75, 1) : 0;
  const swing = Math.sin(e.phase * TAU + 0.6) * gallop, fx = spring(e, 5, 0, 3.6, 0.3, dt), fz = spring(e, 6, 0, 3.6, 0.3, dt), fy = spring(e, 7, 0, 3.2, 0.3, dt);
  const roll = spring(e, 1, clamp(-e.turn * 0.12 + e.accS * 0.02, -0.4, 0.4), 2.6, 0.5, dt), coilS = spring(e, 0, coil, 4, 0.6, dt), rearS = spring(e, 13, rear - cut * 0.35, 3.4, 0.55, dt);
  const die = buckle(e), hit = jolted(e);
  const breathe = Math.sin(e.time * 2.1 + e.seed * 6) * 0.008 * (1 - gallop);
  const pitch = 0.07 + swing * 0.17 - rearS * 0.62 + coilS * 0.14 - fly * 0.12 + fx * 0.6 + hit.pitch * 0.17 + stun * 0.2 + die.sag * 0.42 - die.tip * 0.3;
  p.root(id.body, e.pos.x + hit.x * 0.09, e.pos.y + e.rise + SH.stand + breathe + Math.cos(e.phase * TAU * (gallop > 0.5 ? 1 : 2)) * mix(0.012, 0.055, gallop) - coilS * 0.3 + rearS * 0.13 - stun * 0.2 - die.sag * 0.34 - die.tip * 0.28, e.pos.z + hit.z * 0.09, e.yaw + fy, pitch, roll + fz + hit.roll * 0.2 + stun * Math.sin(e.time * 9) * 0.1 - die.tip * (die.x < 0 ? -1 : 1) * 1.15 + die.wobble * 0.2);
  // The spine is a loose coupling: chest and rump flex against each other through the stride.
  const flex = swing * 0.24 + coilS * 0.3;
  p.rot(id.chest, -flex * 0.6 + rearS * -0.2, clamp(e.lookYaw * 0.3 + e.turn * 0.05, -0.4, 0.4), 0);
  p.rot(id.rump, flex, clamp(-e.turn * 0.07, -0.35, 0.35), 0);
  const hy = spring(e, 9, notch(e.lookYaw, 0.3, 0.6) * 0.7, 5.5, 0.35, dt), hp = spring(e, 10, -e.lookPitch - pitch * 0.8 + rearS * 0.3, 5.5, 0.35, dt);
  p.rot(id.neck, hp * 0.5 - 0.1 - coilS * 0.55, hy * 0.5, 0);
  p.rot(id.head, hp * 0.5 + 0.12 + coilS * 0.2, hy * 0.5, Math.sin(e.time * 1.7 + e.seed * 4) * 0.12 * (1 - gallop) + stun * 0.5);

  const c = Math.cos(e.yaw), s = Math.sin(e.yaw), f = e.feet, hand = act.side || 1;
  for (let i = 0; i < 4; i++) {
    const o = i * FOOT, fore = i < 2, sign = i % 2 ? -1 : 1, side = sign > 0 ? 'L' : 'R';
    if (air) {
      // In flight the blades reach and the hind legs trail.
      const x = sign * (fore ? 0.24 : 0.13), z = fore ? mix(0.3, 0.85, fly) : -0.62, y = fore ? mix(0.25, 0.5, fly) : 0.3, r = 1 - Math.exp(-13 * dt);
      f[o] = mix(f[o], e.pos.x + x * c + z * s, r); f[o + 2] = mix(f[o + 2], e.pos.z - x * s + z * c, r); f[o + 1] = mix(f[o + 1], e.pos.y + e.rise + y, r); f[o + 6] = -1;
    }
    let x = f[o], y = f[o + 1], z = f[o + 2];
    if (fore && rearS > 0.02) {
      const lead = sign === hand ? 1 : 0.45, w = clamp(rearS * 1.5), lx = sign * 0.42 * lead, lz = 0.36 + 0.1 * lead, ly = 0.75 + 0.95 * lead;
      x = mix(x, e.pos.x + lx * c + lz * s, w); y = mix(y, e.pos.y + ly, w); z = mix(z, e.pos.z - lx * s + lz * c, w);
    }
    if (fore && cut > 0 && sign === hand) {
      const a = mix(0.7, -0.75, ease((k - 0.5) / 0.12)) * sign, w = cut, lx = Math.sin(a) * 0.95, lz = Math.cos(a) * 1.05;
      x = mix(x, e.pos.x + lx * c + lz * s, w); y = mix(y, e.pos.y + 0.62, w); z = mix(z, e.pos.z - lx * s + lz * c, w);
    }
    if (fore) {
      const out = sign * 0.42;
      p.limb(id[`fore${side}`], id[`blade${side}`], SH.upper, SH.blade, x, y, z, out * c - 0.8 * s, 0.75, -out * s - 0.8 * c);
      p.strut(id[`ram${side}`], id[`rod${side}`]);
    } else {
      // Hock held back and up from the hoof; it straightens as the leg pushes off.
      const lift = f[o + 6] >= 0 ? Math.sin(f[o + 6] * Math.PI) : 0, hx = -0.09 - lift * 0.1, hyy = SH.toe * (0.92 - lift * 0.15);
      p.limb(id[`thigh${side}`], id[`shin${side}`], SH.thigh, SH.shin, x + hx * s, y + hyy, z + hx * c, s + sign * c * 0.3, 0.25, c - sign * s * 0.3);
      const t = id[`toe${side}`], w = p.wp;
      p.place(t); p.hang(t, x - w[t * 3], y - w[t * 3 + 1], z - w[t * 3 + 2], s, 0.2, c);
    }
  }
  // Loose shells chatter.
  const rattle = spring(e, 14, swing * 0.1 + fx * 0.3, 5, 0.2, dt);
  p.rot(id.lames, rattle, 0, 0); p.rot(id.haunch, -rattle * 0.8, 0, 0);
}
shard.homes = SHARD_HOMES;

// ---- Lantern ----------------------------------------------------------------------------------------------------

export function lantern(e, dt, env) {
  const p = e.pose, id = lanternRig.id, act = e.act;
  facing(e, LA.hover, 3.2, 1);
  const c = Math.cos(e.yaw), s = Math.sin(e.yaw);
  const fwd = e.vel.x * s + e.vel.z * c, side = e.vel.x * c - e.vel.z * s;
  const px = spring(e, 0, clamp(fwd * 0.09 + e.accF * 0.02, -0.4, 0.4), 1.1, 0.4, dt), pz = spring(e, 1, clamp(-side * 0.09 - e.accS * 0.02, -0.4, 0.4), 1.1, 0.4, dt);
  const fx = spring(e, 5, 0, 1.6, 0.25, dt), fz = spring(e, 6, 0, 1.6, 0.25, dt), stun = act.name === 'stagger' ? pulse(act.k, 0, 0.15, 0.75, 1) : 0;
  const bob = Math.sin(e.time * 1.5 + e.seed * 6) * 0.075 + Math.sin(e.time * 2.63 + e.seed * 3) * 0.028;
  const lift = spring(e, 8, e.perch - stun * 0.9, 0.9, 0.5, dt);
  const hit = jolted(e);
  p.root(id.core, e.pos.x + hit.x * 0.17, e.pos.y + e.rise + LA.hover + bob + lift, e.pos.z + hit.z * 0.17, e.yaw, px + fx + hit.pitch * 0.3, pz + fz + hit.roll * 0.3);
  // Hoops free-wheel against each other; holding a veil brakes them into line and draws them up behind the prow.
  const hold = spring(e, 11, e.veil || 0, 1.5, 0.55, dt), spin = (1 - clamp(hold)) * (1 + stun * 3), held = clamp(hold);
  e.ringA += dt * 0.9 * spin; e.ringB += dt * 1.5 * spin;
  const lock = (a) => mix(a, Math.round(a / (Math.PI * 2)) * Math.PI * 2, held), loose = 0.16 * (1 - held);
  p.rot(id.ringA, Math.sin(e.time * 0.8 + e.seed * 5) * loose - fwd * 0.04, Math.cos(e.time * 0.6 + e.seed * 3) * loose, lock(e.ringA)); p.shift(id.ringA, 0, 0, held * 0.08);
  p.rot(id.ringB, 0, 0, -lock(e.ringA) - lock(e.ringB));
  p.rot(id.emitter, clamp(-e.lookPitch - px - fx, -0.7, 0.7), clamp(e.lookYaw, -0.5, 0.5), 0);
  p.rot(id.crest, spring(e, 9, fx * -0.6 - fwd * 0.03, 2.4, 0.2, dt), 0, spring(e, 10, fz * -0.6, 2.4, 0.2, dt));
  // Tail: each link chases the one above.
  let ax = -px, az = -pz;
  for (let i = 0; i < 5; i++) {
    const sway = Math.sin(e.time * 1.9 - i * 0.7 + e.seed * 5) * 0.035;
    const x = spring(e, 16 + i, ax + sway, 1.5 - i * 0.13, 0.22, dt), z = spring(e, 21 + i, az + sway * 0.7, 1.5 - i * 0.13, 0.22, dt);
    p.rot(id[`tail${i}`], x * (i ? 0.45 : 1), 0, z * (i ? 0.45 : 1));
    ax = x + e.accF * 0.012; az = z - e.accS * 0.012;
  }
}
lantern.homes = [];

// ---- Crucible Saint -----------------------------------------------------------------------------------------------

const SAINT_HOMES = LEGS.map((a) => [Math.sin(a) * SA.reach, Math.cos(a) * SA.reach * 1.06]);
const saintGait = { homes: SAINT_HOMES, offsets: [0, 0.34, 0.67, 0.5, 0.84, 0.17], swing: 0.3, lift: 0.62, hz: 0.42, slack: 0.22 };

export function saint(e, dt, env) {
  const p = e.pose, id = saintRig.id, act = e.act, k = act.k;
  facing(e, 3.6, 0.8, 0.6);
  const speed = Math.hypot(e.vel.x, e.vel.z);
  saintGait.hz = clamp(speed / 1.9 + Math.abs(e.turn) * 0.35, 0.3, 0.85);
  const stance = (1 - saintGait.swing) / saintGait.hz;
  saintGait.choose = (i, x, z, T, out) => env.footing.choose(e, i, x, z, e.pos.x + e.vel.x * T, e.pos.z + e.vel.z * T, e.vel.x * stance, e.vel.z * stance, e.yaw + LEGS[i], SA, out);
  if (!e.holds) {
    // First pose: stand it on footholds rather than on the plan.
    e.holds = LEGS.map(() => ({ x: 0, y: 0, z: 0, atX: 0, atZ: 0, dx: 0, dz: 0, over: 0, again: false, rest: 0 }));
    e.holds.forEach((h, i) => { const o = i * FOOT, x = e.feet[o], z = e.feet[o + 2]; saintGait.choose(i, x, z, 0, h); e.feet[o] = h.x; e.feet[o + 1] = h.y; e.feet[o + 2] = h.z; h.dx = h.x -= x; h.dz = h.z -= z; });
  } else if (act.name !== 'stamp') {
    // One planted leg a frame: if turning has dragged its shin into something, it steps again.
    e.checked = ((e.checked || 0) + 1) % 6;
    const h = e.holds[e.checked], o = e.checked * FOOT, w = p.wp, n = id[`limb${e.checked}`] * 3, F = e.feet;
    let up = 0;
    for (let i = 0; i < 6; i++) if (F[i * FOOT + 6] >= 0) up++;
    if (up < 2 && F[o + 6] < 0 && e.time > h.rest && env.footing.blocked(w[n], w[n + 1], w[n + 2], F[o], F[o + 1], F[o + 2])) { h.again = true; h.rest = e.time + 1; }
  }
  gait(e, dt, saintGait, env.ground, env.step);
  // Pour: lift, tilt, hold the stream, settle. Stamp: front pair up, long hang, down together. Lob: crouch, sink the bowl, fling.
  const pour = act.name === 'pour' ? pulse(k, 0, 0.24, 0.8, 1) : 0, tip = act.name === 'pour' ? pulse(k, 0.22, 0.36, 0.78, 0.9) : 0;
  const rise = act.name === 'stamp' ? pulse(k, 0, 0.42, 0.52, 0.6) : 0, land = act.name === 'stamp' ? pulse(k, 0.53, 0.6, 0.72, 1) : 0;
  const load = act.name === 'lob' ? pulse(k, 0, 0.15, 0.44, 0.5) : 0, fling = act.name === 'lob' ? pulse(k, 0.45, 0.52, 0.6, 0.9) : 0;
  const stun = act.name === 'stagger' ? pulse(k, 0, 0.1, 0.82, 1) : 0;
  const fx = spring(e, 5, 0, 1.2, 0.3, dt), fz = spring(e, 6, 0, 1.2, 0.3, dt), jolt = spring(e, 8, 0, 2.2, 0.26, dt);
  const lean = spring(e, 0, clamp(e.accF * 0.03, -0.08, 0.08) + rise * -0.24 + land * 0.13 + pour * 0.09 + load * 0.15 - fling * 0.14 + stun * 0.2, 0.9, 0.5, dt), roll = spring(e, 1, clamp(e.accS * 0.03, -0.07, 0.07), 0.9, 0.45, dt);
  let mean = 0;
  for (let i = 0; i < 6; i++) mean += e.feet[i * FOOT + 1] / 6;
  e.level = damp(e.level ?? mean, Math.min(mean, e.pos.y + 0.6), 4, dt);
  const sway = Math.sin(e.phase * TAU), y = e.level + e.rise + SA.stand + Math.sin(e.time * 0.8) * 0.035 + jolt * 0.07 + rise * 0.3 - land * 0.42 - spring(e, 23, load, 1.9, 0.6, dt) * 0.46 + fling * 0.16 - stun * 0.85, hit = jolted(e);
  p.root(id.body, e.pos.x + hit.x * 0.05 + Math.cos(e.yaw) * sway * 0.07 * e.pace, y, e.pos.z + hit.z * 0.05 - Math.sin(e.yaw) * sway * 0.07 * e.pace, e.yaw, lean + fx + hit.pitch * 0.025, roll + fz + hit.roll * 0.025 + sway * 0.025 * e.pace);

  const hy = spring(e, 9, notch(e.lookYaw, 0.2, 0.5) * 0.8, 1.7, 0.42, dt), hp = spring(e, 10, -e.lookPitch * 0.7 - lean * 0.6 + stun * 0.45, 1.7, 0.42, dt);
  p.rot(id.hood, hp + 0.06, hy, Math.sin(e.time * 0.5) * 0.03);
  e.haloA = (e.haloA || 0) + dt * (0.12 + rise * 1.6 + pour * 0.9);
  p.rot(id.halo, -0.16 + lean * -0.5, hy * 0.25, e.haloA);
  const raise = spring(e, 13, 0.28 + pour * 0.35 - load * 0.66 + fling * 0.82 - stun * 0.45, 1.7, 0.5, dt);
  p.rot(id.yoke, -raise, hy * 0.22, 0);
  // Slung on trunnions: stays level unless driven.
  const slosh = spring(e, 14, -e.accF * 0.03 - fx, 1.1, 0.14, dt);
  p.rot(id.crucible, raise - lean + slosh * 0.5 + spring(e, 15, tip * 1.28 + fling * 0.9 - load * 0.3, 1.8, 0.6, dt), 0, 0);
  p.strut(id.yokeRam, id.yokeRod);

  const c = Math.cos(e.yaw), s = Math.sin(e.yaw), f = e.feet;
  for (let i = 0; i < 6; i++) {
    const o = i * FOOT, a = LEGS[i], ox = Math.sin(a), oz = Math.cos(a), wx = ox * c + oz * s, wz = -ox * s + oz * c;
    let x = f[o], y2 = f[o + 1], z = f[o + 2];
    if ((i === 0 || i === 3) && (rise > 0 || land > 0)) {
      const up = rise * 2.5, r = 2.9;
      if (rise > 0) { const hx = ox * 1.2, hz = oz * r * 0.86; x = mix(x, e.pos.x + hx * c + hz * s, rise); z = mix(z, e.pos.z - hx * s + hz * c, rise); }
      y2 += up;
    }
    p.limb(id[`hip${i}`], id[`limb${i}`], SA.upper, SA.lower, x, y2, z, wx * 0.35, 1, wz * 0.35);
    p.strut(id[`ram${i}`], id[`rod${i}`]);
    p.rot(id[`tile${i}`], spring(e, 16 + i, (f[o + 6] >= 0 ? 0.16 : 0) + jolt * 0.12, 1.3, 0.16, dt) * Math.cos(a), 0, -e.springs[(16 + i) * 2] * Math.sin(a));
  }
}
saint.homes = SAINT_HOMES;
