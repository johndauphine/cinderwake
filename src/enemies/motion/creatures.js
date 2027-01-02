/** Procedural motion for the three Kilnborn with no human shape: Shard, Lantern and the Crucible Saint. */
import { buckle, clamp, damp, ease, gait, jolted, mix, notch, pulse, spring, wrap, FOOT, LEAP, TAU } from './common.js';
import { DIM as SH, rig as shardRig } from '../models/shard.js';
import { DIM as LA, rig as lanternRig } from '../models/lantern.js';
import { APRON, DIM as SA, LEAN, LEGS, rig as saintRig } from '../models/saint.js';

const facing = (e, height, limit, range) => {
  const dx = e.look.x - e.pos.x, dy = e.look.y - (e.pos.y + height), dz = e.look.z - e.pos.z, d = Math.hypot(dx, dz);
  e.lookYaw = d > 0.3 ? clamp(wrap(Math.atan2(dx, dz) - e.yaw), -limit, limit) : 0;
  e.lookPitch = clamp(Math.atan2(dy, Math.max(0.6, d)), -range, range);
};

// ---- Shard ------------------------------------------------------------------------------------------------------

const SHARD_HOMES = [[SH.foreX, SH.foreZ + 0.1], [-SH.foreX, SH.foreZ + 0.1], [SH.hindX, SH.hindZ - 0.02], [-SH.hindX, SH.hindZ - 0.02]];
const TROT = [0, 0.5, 0.5, 0], GALLOP = [0, 0.5, 0.57, 0.07], off = [0, 0, 0, 0];
const shardGait = { homes: SHARD_HOMES.map((h) => [...h]), offsets: off, swing: 0.45, lift: 0.14, hz: 1.4, slack: 0.05 };

export function shard(e, dt, env) {
  const p = e.pose, id = shardRig.id, act = e.act, k = act.k;
  facing(e, 0.8, 1.0, 0.7);
  const speed = Math.hypot(e.vel.x, e.vel.z), gallop = ease((speed - 2.4) / 1.6);
  for (let i = 0; i < 4; i++) off[i] = gallop > 0.5 ? GALLOP[i] : TROT[i];
  shardGait.hz = clamp(speed / (1.05 + speed * 0.2), 0.9, 2.8); shardGait.swing = 0.42 + gallop * 0.04; shardGait.lift = 0.11 + gallop * 0.12;
  // At speed the blades pull through under the chest instead of pecking ahead of it.
  shardGait.homes[0][1] = shardGait.homes[1][1] = SHARD_HOMES[0][1] - gallop * 0.26;
  // The leap in shares of its flight, 0 as it goes and 1 as it lands, and the seconds since.
  const leap = act.name === 'leap', f01 = leap ? (k - LEAP.go) / LEAP.air : 0, down = leap ? (f01 - 1) * LEAP.air * act.dur : 0;
  const air = e.rise > 0.03 || (f01 > 0 && down < 0.075);
  if (air) e.aloft = true;
  else {
    if (e.aloft) { e.aloft = false; for (let i = 0; i < 4; i++) { const o = i * FOOT; e.feet[o + 1] = env.ground(e.feet[o], e.feet[o + 2]); e.feet[o + 6] = -1; } }
    gait(e, dt, shardGait, env.ground, env.step);
  }

  // Leap: drop into a coil with the throat raised and burning, hold it for half a second, then go. Slash: rear up on the hind legs, blade high.
  const coil = act.name === 'leap' ? pulse(k, 0, 0.07, LEAP.go - 0.02, LEAP.go + 0.03) : 0;
  // In flight it throws its head and both blades up, cuts down with them over the last half, and folds on to its feet.
  const soar = leap ? pulse(f01, 0, 0.22, 0.45, 0.8) : 0, chop = leap ? ease((f01 - 0.5) / 0.3) : 0, crash = leap ? pulse(down, -0.02, 0.06, 0.13, 0.4) : 0;
  const rear = act.name === 'slash' ? pulse(k, 0, 0.42, 0.5, 0.6) : 0, cut = act.name === 'slash' ? pulse(k, 0.5, 0.58, 0.68, 0.95) : 0;
  const stun = act.name === 'stagger' ? pulse(k, 0, 0.12, 0.75, 1) : 0;
  // At a run the blades strike in turn, so it bounds twice a cycle and swings its shoulders from one to the other.
  const swing = Math.sin(e.phase * TAU * 2 + 0.6) * gallop * 0.55, reach = Math.cos(e.phase * TAU) * gallop, fx = spring(e, 5, 0, 3.6, 0.3, dt), fz = spring(e, 6, 0, 3.6, 0.3, dt), fy = spring(e, 7, 0, 3.2, 0.3, dt);
  const roll = spring(e, 1, clamp(-e.turn * 0.12 + e.accS * 0.02, -0.4, 0.4), 2.6, 0.5, dt), coilS = spring(e, 0, coil, 4, 0.6, dt), rearS = spring(e, 13, rear - cut * 0.35, 3.4, 0.55, dt);
  const die = buckle(e), hit = jolted(e);
  const breathe = Math.sin(e.time * 2.1 + e.seed * 6) * 0.008 * (1 - gallop);
  const pitch = 0.07 + swing * 0.17 - rearS * 0.62 + coilS * 0.14 - soar * 0.34 + chop * (1 - ease(down / 0.3)) * 0.2 + fx * 0.6 + hit.pitch * 0.17 + stun * 0.2 + die.sag * 0.42 - die.tip * 0.3;
  p.root(id.body, e.pos.x + hit.x * 0.09, e.pos.y + e.rise + SH.stand + breathe + Math.cos(e.phase * TAU * 2) * mix(0.012, 0.04, gallop) - coilS * 0.3 - crash * 0.26 + rearS * 0.13 - stun * 0.2 - die.sag * 0.34 - die.tip * 0.28, e.pos.z + hit.z * 0.09, e.yaw + fy, pitch, roll + fz + reach * 0.07 + hit.roll * 0.2 + stun * Math.sin(e.time * 9) * 0.1 - die.tip * (die.x < 0 ? -1 : 1) * 1.15 + die.wobble * 0.2);
  // The spine is a loose coupling: chest and rump flex against each other through the stride.
  const flex = swing * 0.24 + coilS * 0.3;
  p.rot(id.chest, -flex * 0.6 + rearS * -0.2, clamp(e.lookYaw * 0.3 + e.turn * 0.05, -0.4, 0.4) + reach * 0.16, 0);
  p.rot(id.rump, flex, clamp(-e.turn * 0.07, -0.35, 0.35), 0);
  const hy = spring(e, 9, notch(e.lookYaw, 0.3, 0.6) * 0.7, 5.5, 0.35, dt), hp = spring(e, 10, -e.lookPitch - pitch * 0.8 + rearS * 0.3, 5.5, 0.35, dt);
  p.rot(id.neck, hp * 0.5 - 0.1 - coilS * 0.55, hy * 0.5, 0);
  p.rot(id.head, hp * 0.5 + 0.12 + coilS * 0.2, hy * 0.5, Math.sin(e.time * 1.7 + e.seed * 4) * 0.12 * (1 - gallop) + stun * 0.5);

  const c = Math.cos(e.yaw), s = Math.sin(e.yaw), f = e.feet, hand = act.side || 1;
  for (let i = 0; i < 4; i++) {
    const o = i * FOOT, fore = i < 2, sign = i % 2 ? -1 : 1, side = sign > 0 ? 'L' : 'R';
    if (air) {
      // The blades go up and come down in front; the hind legs trail, then swing under to take the landing.
      const plant = ease(down / 0.07), tuck = ease((f01 - 0.4) / 0.5), low = clamp(e.rise / 0.4), r = 1 - Math.exp(-(leap ? 32 : 13) * dt);
      let x = sign * (fore ? 0.24 : 0.13), z = fore ? 0.3 : -0.62, y = (fore ? 0.25 : 0.3) * low;
      if (leap && fore) { x = sign * mix(mix(0.5, 0.13, chop), SH.foreX + 0.06, plant); z = mix(mix(0.42, 1.14, chop), SH.foreZ + 0.22, plant); y = mix(mix(1.75, 0.55, chop), 0, plant); }
      else if (leap) { x = sign * mix(0.13, 0.2, tuck); z = mix(-0.72, SH.hindZ + 0.1, tuck); y = mix(0.3, 0, tuck); }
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
    e.tread[i * 3] = x; e.tread[i * 3 + 1] = y; e.tread[i * 3 + 2] = z;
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

/**
 * The Saint's fall: seconds in all, then shares of that. The legs fail one by one while the bowl spills, the halo snaps off
 * its post, the body goes over, and the three burnt-out windows blow before the furnace behind them does.
 */
export const FALL = { time: 4.9, first: 0.02, gap: 0.07, leg: 0.085, spill: 0.13, dry: 0.4, halo: 0.42, down: 0.58, windows: [0.68, 0.77, 0.86], last: 0.96 };
const ruin = { give: [0, 0, 0, 0, 0, 0], y: 0, tip: 0, slide: 0, over: 0, flop: 0, leanX: 0, leanZ: 0, spill: 0 };
/** Legs on the side it was struck towards fail first, one after another; then the column goes over on to them. */
function topple(e, k) {
  e.falls ||= LEGS.map((a, i) => [Math.sin(a) * e.push.x + Math.cos(a) * e.push.z, i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  const start = FALL.down - 0.2, over = clamp((k - start) / 0.2) ** 2.2, after = Math.max(0, k - FALL.down), rock = after ? Math.sin(after * 46) * Math.exp(-after * 25) : 0;
  let mean = 0, x = 0, z = 0;
  e.falls.forEach((leg, n) => {
    const g = ruin.give[leg] = ease((k - FALL.first - n * FALL.gap) / FALL.leg);
    mean += g / 6; x += Math.sin(LEGS[leg]) * g; z += Math.cos(LEGS[leg]) * g;
  });
  // It lurches towards whichever corner has just gone, and the legs still standing catch it.
  ruin.leanX = x * 0.1 * (1 - over); ruin.leanZ = z * 0.1 * (1 - over);
  ruin.over = over; ruin.flop = ease((k - FALL.down + 0.07) / 0.11); ruin.spill = pulse(k, FALL.spill - 0.06, FALL.spill + 0.05, FALL.dry, FALL.dry + 0.12);
  ruin.tip = mean * 0.12 * (1 - over) + over * 1.28 - rock * 0.07; ruin.y = mix(SA.stand - mean * 0.85, 1.4, over) + Math.max(0, rock) * 0.07; ruin.slide = over * 1.15;
  return ruin;
}

const SPAN = (SA.upper + SA.lower) * 0.975; // how far from its hip a foot may be
const SAINT_HOMES = LEGS.map((a) => [Math.sin(a) * SA.reach, Math.cos(a) * SA.reach * 1.06]);
/** Three legs at a time, the hindmost first: two heavy beats to a cycle, each of them rolled from back to front. */
const saintGait = { homes: SAINT_HOMES, offsets: [0, 0.56, 0.12, 0.5, 0.06, 0.62], swing: 0.34, lift: 0.62, hz: 0.42, slack: 0.22, maxUp: 3 };
/** Share of the cycle before it lifts over which a leg takes up load. */
const PRELOAD = 0.16;
// A laden bowl hangs ahead of the carriage. Its front pair take most
// of the load. Each suspended plate answers the closest leg first.
const WEIGHT = [1.7, 0.72, 0.8];
const HINGES = APRON.map((bearing) => {
  let leg = 0;
  for (let j = 1; j < LEGS.length; j++) if (Math.cos(bearing - LEGS[j]) > Math.cos(bearing - LEGS[leg])) leg = j;
  return { leg, delay: 0.018 + 0.15 * Math.abs(wrap(bearing - LEGS[leg])), x: Math.sin(bearing), z: Math.cos(bearing) };
});

export function saint(e, dt, env) {
  const p = e.pose, id = saintRig.id, act = e.act, k = act.k;
  facing(e, 3.6, 0.8, 0.6);
  const speed = Math.hypot(e.vel.x, e.vel.z);
  // At a run the steps grow longer and higher, hardly quicker, and the body sinks to give the legs their reach.
  const run = e.run = damp(e.run || 0, clamp((speed - 2.4) / 2.8), 3, dt);
  const hurry = e.hurry = damp(e.hurry || 0, e.away > 0 ? 1 : 0, 6, dt); // scrambling back: short steps, one on top of the other
  saintGait.hz = clamp(speed / 1.9 + Math.abs(e.turn) * 0.35, 0.3, 0.85) + 0.22 * run + 0.55 * hurry; saintGait.swing = 0.34 + 0.05 * run; saintGait.lift = 0.62 + 0.3 * run;
  const stance = (1 - saintGait.swing) / saintGait.hz;
  saintGait.late = 0.9 + speed * stance; // a full stride is no reason to hurry
  saintGait.choose = (i, x, z, T, out) => env.footing.choose(e, i, x, z, e.pos.x + e.vel.x * T, e.pos.z + e.vel.z * T, e.vel.x * stance, e.vel.z * stance, e.yaw + LEGS[i], SA, out);
  // The body may have turned or slowed since the spot was chosen: the foot comes down where the leg can still stand.
  saintGait.within = (i, h) => {
    const a = e.yaw + LEGS[i], hx = e.pos.x + Math.sin(a) * SA.hipR, hz = e.pos.z + Math.cos(a) * SA.hipR, out = Math.hypot(h.atX - hx, h.atZ - hz), room = Math.sqrt(Math.max(0.04, SPAN * SPAN - (SA.stand + e.pos.y - h.y) ** 2)) * 0.92;
    if (out > room) { h.atX = hx + ((h.atX - hx) * room) / out; h.atZ = hz + ((h.atZ - hz) * room) / out; }
  };
  const down = act.name === 'fall' ? topple(e, k) : null;
  if (!e.holds) {
    // First pose: stand it on footholds rather than on the plan.
    e.holds = LEGS.map((a) => ({ heading: e.yaw + a, x: 0, y: 0, z: 0, atX: 0, atZ: 0, dx: 0, dz: 0, over: 0, again: false, rest: 0, struck: -1 }));
    e.holds.forEach((h, i) => { const o = i * FOOT, x = e.feet[o], z = e.feet[o + 2]; saintGait.choose(i, x, z, 0, h); e.feet[o] = h.x; e.feet[o + 1] = h.y; e.feet[o + 2] = h.z; h.dx = h.x -= x; h.dz = h.z -= z; });
  } else if (act.name !== 'stamp' && !down) {
    // One planted leg a frame: if turning has dragged its shin into something, it steps again.
    e.checked = ((e.checked || 0) + 1) % 6;
    const h = e.holds[e.checked], o = e.checked * FOOT, w = p.wp, n = id[`limb${e.checked}`] * 3, F = e.feet;
    let up = 0;
    for (let i = 0; i < 6; i++) if (F[i * FOOT + 6] >= 0) up++;
    if (up < 2 && F[o + 6] < 0 && e.time > h.rest && env.footing.blocked(w[n], w[n + 1], w[n + 2], F[o], F[o + 1], F[o + 2])) { h.again = true; h.rest = e.time + 1; }
  }
  if (!down) gait(e, dt, saintGait, env.ground, env.step);
  // Pour: lift, tilt, hold the stream, settle. Lob: crouch, sink the bowl, fling.
  const pour = act.name === 'pour' ? pulse(k, 0, 0.24, 0.8, 1) : 0, tip = act.name === 'pour' ? pulse(k, 0.22, 0.36, 0.78, 0.9) : 0;
  const load = act.name === 'lob' ? pulse(k, 0, 0.15, 0.44, 0.5) : 0, fling = act.name === 'lob' ? pulse(k, 0.45, 0.52, 0.6, 0.9) : 0;
  // Stamp: it gathers, rears back on its hind legs with the front pair high, hangs, and comes down with all its weight. The
  // drop gathers speed and is stopped dead by the ground, so none of it goes through a spring.
  const stamp = act.name === 'stamp', gather = stamp ? pulse(k, 0, 0.08, 0.1, 0.24) : 0, drop = stamp ? clamp((k - 0.52) / 0.06) ** 2 : 0, rise = stamp ? ease((k - 0.1) / 0.3) * (1 - drop) : 0;
  const since = Math.max(0, k - 0.58) * act.dur, land = stamp ? drop * (1 - ease((k - 0.7) / 0.3)) : 0, ring = stamp && since ? Math.sin(since * 30) * Math.exp(-since * 8) : 0;
  const stun = act.name === 'stagger' ? pulse(k, 0, 0.1, 0.82, 1) : 0;
  // Transfer weight before the shoe lifts, then take the load back as it
  // falls. A foot passing over an obstacle must never raise the carriage.
  let sagX = 0, sagZ = 0, press = 0, standing = 0, floor = 0;
  if (!down) for (let i = 0; i < 6; i++) {
    const o = i * FOOT, t = e.feet[o + 6];
    const soon = e.pace * ease(((e.phase + saintGait.offsets[i]) % 1 - 1 + PRELOAD) / PRELOAD);
    const w = t < 0 ? soon : 1 - ease((t - 0.56) / 0.44);
    sagX += Math.sin(LEGS[i]) * w * WEIGHT[i % 3];
    sagZ += Math.cos(LEGS[i]) * w;
    if (t < 0) {
      press += soon;
      floor += e.feet[o + 1] * (1 - 0.75 * soon);
      standing += 1 - 0.75 * soon;
    }
  }
  // Within ten metres it straightens its legs and stands over her.
  const loom = e.loom = damp(e.loom || 0, down || stun || e.away > 0 ? 0 : clamp((11 - Math.hypot(e.look.x - e.pos.x, e.look.z - e.pos.z)) / 2), 1.6, dt);
  const heave = spring(e, 24, -0.035 * press, 1.65, 0.52, dt);
  const sideways = spring(e, 25, clamp(sagX, -1.18, 1.18), 1.8, 0.66, dt);
  const nod = spring(e, 26, clamp(sagZ, -1, 1), 1.75, 0.62, dt);
  const fx = spring(e, 5, 0, 1.2, 0.3, dt), fz = spring(e, 6, 0, 1.2, 0.3, dt), jolt = spring(e, 8, 0, 2.2, 0.26, dt);
  const lean = spring(e, 0, clamp(e.accF * 0.04, -0.12, 0.12) + pour * 0.09 + load * 0.15 - fling * 0.14 + stun * 0.2, 0.9, 0.5, dt) - rise * 0.44 + gather * 0.1 + land * 0.2 + ring * 0.03 + nod * 0.045 - loom * 0.07;
  const roll = spring(e, 1, clamp(e.accS * 0.04, -0.1, 0.1), 0.9, 0.45, dt) + sideways * 0.054;
  const mean = standing ? floor / standing : e.level ?? e.pos.y;
  e.level = damp(e.level ?? mean, Math.min(mean, e.pos.y + 0.6), 4, dt);
  const y = e.level + e.rise + (down ? down.y : SA.stand + loom * 0.5 - run * 0.2 + Math.sin(e.time * 0.8) * 0.035) + jolt * 0.07 + heave + rise * 0.5 - gather * 0.24 - land * 0.6 + ring * 0.07 - spring(e, 23, load, 1.9, 0.6, dt) * 0.46 + fling * 0.16 - stun * 0.85, hit = jolted(e);
  const lie = down ? down.tip : 0, sx = down ? down.slide * e.push.x : -sideways * 0.193, sz = down ? down.slide * e.push.z : -rise * 0.4 + land * 0.3 - nod * 0.115, cb = Math.cos(e.yaw), sb = Math.sin(e.yaw);
  p.root(id.body, e.pos.x + hit.x * 0.05 + sx * cb + sz * sb, y, e.pos.z + hit.z * 0.05 - sx * sb + sz * cb, e.yaw, LEAN + lean + fx + hit.pitch * 0.025 + lie * e.push.z + (down ? down.leanZ : 0), roll + fz + hit.roll * 0.025 - lie * e.push.x - (down ? down.leanX : 0));

  const hy = spring(e, 9, notch(e.lookYaw, 0.2, 0.5) * 0.8, 1.7, 0.42, dt), hp = spring(e, 10, -e.lookPitch * 0.7 - lean * 0.6 + stun * 0.45, 1.7, 0.42, dt);
  p.rot(id.hood, hp + 0.06 - LEAN * 0.55, hy, Math.sin(e.time * 0.5) * 0.03);
  e.haloA = (e.haloA || 0) + dt * (0.12 + rise * 1.6 + pour * 0.9);
  p.rot(id.halo, -0.16 - (LEAN + lean) * 0.5, hy * 0.25, e.haloA);
  const raise = spring(e, 13, 0.36 + pour * 0.35 - load * 0.66 + fling * 0.82 - stun * 0.45, 1.7, 0.5, dt);
  // On its back the bowl rolls off to one side and comes to rest on the ground; face down it is pushed up ahead.
  const flop = down ? down.flop : 0, spill = down ? down.spill : 0, side = e.seed > 0.5 ? 1 : -1;
  p.rot(id.yoke, -raise + spill * 0.4 - flop * Math.max(0, e.push.z) * 1.1, hy * 0.22 + side * flop * Math.max(0, -e.push.z) * 1.85, 0);
  // Slung on trunnions: stays level unless driven.
  const slosh = spring(e, 14, -e.accF * 0.03 - fx, 1.1, 0.14, dt);
  p.rot(id.crucible, raise - lean - LEAN + spill * 1.05 + slosh * 0.5 + spring(e, 15, tip * 1.28 + fling * 0.9 - load * 0.3, 1.8, 0.6, dt), 0, 0);
  p.strut(id.yokeRam, id.yokeRod);

  const c = Math.cos(e.yaw), s = Math.sin(e.yaw), f = e.feet;
  for (let i = 0; i < 6; i++) {
    const o = i * FOOT, a = LEGS[i], ox = Math.sin(a), oz = Math.cos(a), wx = ox * c + oz * s, wz = -ox * s + oz * c;
    let x = f[o], y2 = f[o + 1], z = f[o + 2];
    if ((i === 0 || i === 3) && (rise > 0 || land > 0)) {
      // Raised wide of the bowl, knees out to either side.
      const up = rise * 2.3;
      if (rise > 0) { const hx = ox * 4.1, hz = oz * 1.9; x = mix(x, e.pos.x + hx * c + hz * s, rise); z = mix(z, e.pos.z - hx * s + hz * c, rise); }
      y2 += up;
    }
    else if (!down) {
      // A foot is never drawn short of where it stands: one the body leaves behind steps again, one in the air is drawn in.
      const hx = e.pos.x + wx * SA.hipR, hz = e.pos.z + wz * SA.hipR, out = Math.hypot(x - hx, z - hz), room = Math.sqrt(Math.max(0.04, SPAN * SPAN - (y + SA.hipY - y2) ** 2));
      if (f[o + 6] < 0) { if (out > room * 0.95) e.holds[i].again = true; } else if (out > room) { x = hx + ((x - hx) * room) / out; z = hz + ((z - hz) * room) / out; }
    }
    let px = wx * 0.35, py = 1, pz = wz * 0.35;
    if ((i === 0 || i === 3) && rise > 0) { const side = i ? -1 : 1, k = rise * 1.3; px += side * c * k; pz -= side * s * k; }
    if (down) {
      // A leg that gives slides out from under it and folds over to one side, and the body drags it along.
      const g = down.give[i], fold = i % 2 ? 1 : -1, drag = down.over * down.slide * 0.9;
      x += wx * g * 1.5 + (e.push.x * c + e.push.z * s) * drag; z += wz * g * 1.5 + (e.push.z * c - e.push.x * s) * drag;
      px = mix(px, wx * 0.5 + wz * fold, g); py = mix(1, mix(0.5, 0.04, down.over), g); pz = mix(pz, wz * 0.5 - wx * fold, g);
    }
    e.tread[i * 3] = x; e.tread[i * 3 + 1] = y2; e.tread[i * 3 + 2] = z;
    p.limb(id[`hip${i}`], id[`limb${i}`], SA.upper, SA.lower, x, y2, z, px, py, pz);
    p.strut(id[`ram${i}`], id[`rod${i}`]);
    const swing = f[o + 6], lift = swing >= 0 ? Math.sin(swing * Math.PI) : 0;
    const preload = e.pace * ease(((e.phase + saintGait.offsets[i]) % 1 - 1 + PRELOAD) / PRELOAD);
    const thrust = (i === 0 || i === 3) ? rise : 0;
    // With the sole planted, let the knee settle into the socket before the next step.
    // Roll the shoe in the air, then square it up again for contact.
    const shoe = id[`shoe${i}`], shin = id[`limb${i}`];
    if (!down) {
      const age = e.time - e.holds[i].struck;
      const impact = age < 0.26 ? pulse(age, 0, 0.046, 0.06, 0.26) : 0;
      const compression = 0.056 * preload + 0.073 * impact + 0.06 * (i % 3 === 0 ? land : 0);
      const joint = p.point(shin, 0, -SA.lower + 0.39, 0);
      const tilt = lift * (0.25 - swing * 0.54) + thrust * 0.38;
      const h = e.holds[i];
      // A planted cleat stays fixed as the chassis turns. Reorient it
      // during the swing while the toe clears the floor.
      if (swing >= 0 || thrust > 0) h.heading += wrap(e.yaw + a - h.heading) * ease(Math.max(swing, thrust) / 0.8);
      p.root(shoe, mix(x, joint[0], lift), y2, mix(z, joint[2], lift), h.heading, tilt);
      p.shift(id[`axle${i}`], 0, -compression, 0);
    }
    // On collapse the shoe follows the flailing shin via its normal parent.
    const tile = id[`tile${i}`], angle = a + 0.5;
    // The sprung pin responds first. The clay kicks out a beat later,
    // then rebounds against the seat. Shorter plates settle sooner.
    const hinge = HINGES[i], age = e.time - e.holds[hinge.leg].struck - hinge.delay;
    const recoil = age > 0 && age < 1.1 ? 0.41 * Math.sin(age * (12 + i % 3)) * Math.exp(-age * 3.7) : 0;
    const sway = (hinge.x * sideways + hinge.z * nod) * 0.17;
    const motion = spring(e, 16 + i, sway + lift * 0.16 + preload * 0.07 - heave + land * 0.24,
      1.08 + 0.18 * (i % 3), 0.38, dt);
    // The back of the casting stops against the jaw before the clay
    // can meet the skirt. The axle stays seated even through a stamp.
    const swingOut = clamp(0.11 + motion + recoil + 0.13 * ring, 0.026, 0.56);
    p.rot(id[`pendant${i}`], -swingOut, APRON[i]);
    p.rot(tile, -swingOut * Math.cos(angle) - LEAN, 0, swingOut * Math.sin(angle));
  }
}
saint.homes = SAINT_HOMES;
