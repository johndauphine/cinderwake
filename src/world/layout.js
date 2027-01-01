/**
 * Level design data for the Tidegate Foundry. This is the only place positions are written down:
 * the art, the colliders, the cover segments and the nav grid are all generated from it.
 *
 *   -Z sea wall (breach)     lanes, west to east:
 *   +Z foundry doors         gantry terrace | casting hall with the crucible | flooded channel and quay
 */
import * as THREE from 'three';
import { crucibleSolids } from './crucible.js';
import { propShots } from './solids.js';

export const HALF_X = 32, HALF_Z = 24, DECK = 2.4, BED = -1.2, WATER = -0.78, WALL_H = 10;
export const BREACH = { x0: -13, x1: 15 };
/** Stretch of the breach that is gone down to the footings: open to the sea, closed to bodies. */
export const GAP = { x0: -3, x1: 7 };

/** Raised terrace and its three ways up. `rise` runs from the low end (h0) to the high end (h1) along `axis`. */
export const TERRACE = { x0: -32, x1: -24, z0: -3, z1: 17 };
export const RAMPS = [
  { id: 'gantryN', kind: 'plate', x0: -28, x1: -25, z0: -7.8, z1: -3, axis: 'z', h0: 0, h1: DECK },
  { id: 'gantryS', kind: 'plate', x0: -28.5, x1: -25.5, z0: 17, z1: 21.8, axis: 'z', h0: DECK, h1: 0 },
  { id: 'gantryE', kind: 'stair', x0: -24, x1: -19.2, z0: 4.5, z1: 7.5, axis: 'x', h0: DECK, h1: 0 },
  { id: 'chanW', kind: 'stone', x0: 20, x1: 23.6, z0: -9, z1: -5, axis: 'x', h0: 0, h1: BED },
  { id: 'chanNE', kind: 'stone', x0: 24.4, x1: 28, z0: -21, z1: -17.5, axis: 'x', h0: BED, h1: 0 },
  { id: 'chanSE', kind: 'stone', x0: 24.4, x1: 28, z0: 5, z1: 8, axis: 'x', h0: BED, h1: 0 },
  { id: 'chanS', kind: 'stone', x0: 20, x1: 28, z0: 12.4, z1: 16, axis: 'z', h0: BED, h1: 0 },
  { id: 'castN', kind: 'stone', x0: -14, x1: -11, z0: 4.9, z1: 8.4, axis: 'z', h0: 0, h1: 1 },
  { id: 'castE', kind: 'stone', x0: -6, x1: -2.5, z0: 10.4, z1: 13.4, axis: 'x', h0: 1, h1: 0 },
  { id: 'castS', kind: 'stone', x0: -13.6, x1: -10.6, z0: 15.6, z1: 19.1, axis: 'z', h0: 1, h1: 0 },
  { id: 'scaleW', kind: 'stone', x0: 1.9, x1: 5.4, z0: -18.6, z1: -15.6, axis: 'x', h0: 0, h1: 1 },
  { id: 'scaleS', kind: 'stone', x0: 9.2, x1: 12.2, z0: -13.6, z1: -10.1, axis: 'z', h0: 1, h1: 0 },
];
/** Half-levels in the hall: chest-high from the floor, so their edges are cover too. */
export const STAGE_H = 1;
export const STAGES = [
  { id: 'casting', x0: -14.4, x1: -6, z0: 8.4, z1: 15.6 },
  { id: 'scales', x0: 5.4, x1: 13, z0: -20.4, z1: -13.6 },
];
export const CHANNEL = { x0: 20, x1: 28, z0: -24, z1: 16 };
export const BRIDGE = { z0: -1, z1: 3 };

/** Openings in the outer walls. `depth` is the recess an enemy walks out of. `no` is painted on the gate and, with its kind, names it in callouts. */
export const GATES = [
  { id: 'kilnN', no: 1, kind: 'kiln', wall: 'N', at: -20.5, w: 3.4, h: 3.5, y: 0, depth: 2.6 },
  { id: 'kilnE', no: 2, kind: 'kiln', wall: 'E', at: 1, w: 3.4, h: 3.5, y: 0, depth: 2.6 },
  { id: 'sluiceW', no: 3, kind: 'sluice', wall: 'W', at: -10.6, w: 3.6, h: 3.2, y: 0, depth: 2.6 },
  { id: 'sluiceE', no: 4, kind: 'sluice', wall: 'N', at: 24, w: 4.4, h: 4.2, y: BED, depth: 2.6 },
];

export const DROPS = [
  { id: 'dropW', x: -16.6, z: -2.2, from: 7.2, dir: [0.75, 0, 0.66] },
  { id: 'dropE', x: 12.6, z: -8.2, from: 8.3, dir: [-0.45, 0, 0.9] },
];

/** Colonnade. `h` below 6 means the column has snapped. */
export const COLUMNS = [
  [-16, -17], [-16, -6], [-16, 5, 3.1], [-16, 16], [16, -17], [16, -6], [16, 5], [16, 16],
].map(([x, z, h = 11]) => ({ x, z, h }));

/** Footprint and height of each prop type; the models are built to fill exactly this box. */
export const PROP = {
  wall: { l: 3.4, d: 0.8, h: 1.05, surface: 'stone' },
  mould: { l: 2.4, d: 1.25, h: 1.05, surface: 'metal' },
  ingots: { l: 2.2, d: 1.4, h: 1.05, surface: 'metal' },
  conveyor: { l: 5.6, d: 1.15, h: 1.05, surface: 'metal' },
  launder: { l: 4.2, d: 1.0, h: 1.05, surface: 'stone' },
  rubble: { l: 2.8, d: 1.3, h: 1.05, surface: 'stone' },
  bulkhead: { l: 2.8, d: 0.35, h: 1.08, surface: 'metal' },
  stack: { l: 2.4, d: 1.4, h: 2.45, surface: 'metal' },
  tank: { l: 3.8, d: 1.8, h: 2.7, surface: 'metal' },
  pier: { l: 2.6, d: 1.2, h: 2.6, surface: 'stone' },
  winch: { l: 2.3, d: 1.8, h: 2.35, surface: 'metal' },
  pot: { l: 2.3, d: 2.3, h: 2.35, surface: 'metal' },
  reel: { l: 2.2, d: 2.2, h: 1.12, surface: 'wood', round: true },
  cart: { l: 2.6, d: 1.3, h: 1.15, surface: 'metal' },
  wreck: { l: 3.6, d: 1, h: 1.08, surface: 'metal' },
  ruin: { l: 3.6, d: 0.85, h: 1.08, tall: 2.5, surface: 'stone' },
  blower: { l: 2.4, d: 1.4, h: 2.5, surface: 'metal' },
};

const P = (type, x, z, yaw = 0, o = {}) => ({ type, x, z, yaw, ...PROP[type], ...o });
/** `load` and `coat` only change what a prop is made of, never its box. Each quarter of the yard keeps to its own. */
export const PROPS = [
  // Casting stage: the raised position west of the doors.
  P('conveyor', -8.5, 9.1, 0, { y: STAGE_H, l: 4.4 }), P('mould', -13.4, 12, 1.57, { y: STAGE_H }), P('ruin', -8, 14.9, 0.03, { y: STAGE_H, l: 3.4 }),
  P('tank', -6.2, 20.4, 0.05, { coat: 'boiler' }),
  // Press court: the defended yard in front of the doors.
  P('cart', 4.4, 13.4, -0.22, { load: 'coke' }), P('ingots', 10.2, 10.6, 0.3, { load: 'bars' }), P('mould', 13, 13.2, 1.35), P('conveyor', 9.6, 17.6, 1.32), P('rubble', -0.9, 13.6, 0.2, { load: 'brick' }),
  // Crucible ring: tight cover round the landmark.
  P('rubble', -4.6, 5.4, 0.7, { load: 'slag' }), P('pier', 9.4, 4.2, -0.3), P('launder', 8.4, -1.4, 1.35), P('reel', 5.6, -5.4, -0.6), P('wreck', -7.4, -5, 0.5),
  P('blower', -12.2, -1.6, 1.4),
  // Scale floor: the raised position over the breach.
  P('stack', 11.4, -18.9, 0.04, { y: STAGE_H }), P('launder', 7.4, -14.4, 0, { y: STAGE_H, l: 3.2 }), P('ingots', 7, -19.3, 0.05, { y: STAGE_H, load: 'plates' }),
  // Breach line: what the wall left behind.
  P('ruin', -3.6, -12.8, 0.2, { d: 1 }), P('rubble', -0.4, -10.6, -0.3, { load: 'wall' }), P('wreck', -8.5, -14.8, -0.7, { l: 4 }), P('cart', -11, -12, 0.5, { load: 'ore' }), P('mould', -9.4, -19.4, 1.18),
  // West lane, below the terrace.
  P('cart', -20.6, -1.6, 0.12, { load: 'slag' }), P('tank', -20.4, -14.4, 0.14, { coat: 'iron' }), P('reel', -26.2, -15.6, -0.3), P('ruin', -20.2, 13, 1.5, { tall: 2.8 }),
  P('wall', -20.9, -7.4, -0.5, { l: 2.9 }), P('rubble', -18.4, 20, 0.2, { load: 'slag' }), P('ingots', -22.6, 17.8, 0.3, { load: 'billets' }), P('launder', -26.8, -20.6, 0.08),
  P('mould', -20.4, 2.4, -0.1), P('tank', -30.2, 19.1, Math.PI / 2, { d: 2.2, coat: 'copper' }), P('ingots', -30, -4.3, 0.02, { l: 2.8, d: 1.5, load: 'plates' }),
  // Terrace.
  P('bulkhead', -24.45, 12.8, Math.PI / 2, { y: DECK }), P('bulkhead', -24.45, 1.2, Math.PI / 2, { y: DECK }),
  P('winch', -29, 8.4, 0, { y: DECK }), P('mould', -28, 2.4, 1.5, { y: DECK }), P('reel', -28.6, 13.6, 0.1, { y: DECK, l: 2, d: 2 }),
  // East strip, channel and quay.
  P('wreck', 18, -12.4, 1.5, { l: 3, d: 0.9 }), P('cart', 17.9, 9.4, 1.35, { load: 'ore' }), P('ingots', 17.6, -1.9, 1.5, { load: 'billets' }),
  P('pier', 24.1, -11.4, 0.34, { y: BED, h: 2.9 }), P('rubble', 22.4, -15.8, 0.1, { y: BED, load: 'wall' }), P('wreck', 25.4, -4.6, 0.25, { y: BED, l: 3 }),
  P('pot', 22.6, 8.8, 0.3, { y: BED }), P('bulkhead', 24, 0.95, 1.5, { l: 2 }), P('blower', 30.6, -6.4, 1.57, { d: 1.2 }), P('ingots', 30.6, 8, 1.5, { d: 1.1, load: 'bars' }),
  P('stack', 30.6, -14.6, 1.55, { d: 1.2 }), P('tank', 22.8, 20.6, 0.08, { coat: 'copper' }), P('wall', 28.4, 17.9, 0.72), P('rubble', 16.6, 21, 0.4, { load: 'brick' }),
];

/** Steps of a ruined wall, from its standing end: [length, height]. */
export const ruinSteps = (p) => [[1.2, p.tall], [0.6, p.h * 1.5], [p.l - 1.8, p.h]];

/** The boxes that stop bodies for one prop, and bullets too unless solids.js has finer shapes for it. Round and stepped props need more than one. */
export function solidsOf(p) {
  if (p.round) return [0, 1, 2, 3].map((i) => ({ ...p, yaw: p.yaw + (i * Math.PI) / 4, d: p.l * Math.tan(Math.PI / 8) }));
  if (p.type !== 'ruin') return [p];
  let u = -p.l / 2;
  return ruinSteps(p).map(([l, h]) => {
    const c = u + l / 2;
    u += l;
    return { ...p, l, h, x: p.x + Math.cos(p.yaw) * c, z: p.z - Math.sin(p.yaw) * c };
  });
}

/**
 * The landmark. Everything above the plinth is turned by `turn`; the bowl stands `lift` up and leans by `tilt` (x, y, z).
 * `shell` is its outer outline [radius, height], `bands` its hoops [height, radius], `melt` the level of the slag in it.
 */
export const CRUCIBLE = {
  x: 0, z: 0, r: 3.55, top: 1.05, turn: -2.86, lift: 1.35, tilt: [-0.1, 0, 0.05], melt: 3.72, ring: { r: 3.17, y0: 1.3, y1: 1.64 }, hearth: 2.3,
  shell: [[0, -0.05], [1.3, 0], [2, 0.3], [2.42, 0.85], [2.62, 1.6], [2.72, 2.6], [2.8, 3.5], [2.95, 3.56], [2.97, 3.78], [2.92, 3.84]],
  bands: [[1.15, 2.56], [2.35, 2.74], [3.25, 2.82]],
};

export const FORTS = [
  { x: 0.4, z: 10.6, yaw: Math.PI }, { x: -13.2, z: 5.6, yaw: Math.PI }, { x: 13.4, z: 2.4, yaw: Math.PI },
  { x: -21.6, z: 10, yaw: -Math.PI / 2 - 0.5 }, { x: -26.5, z: -1.6, y: DECK, yaw: Math.PI }, { x: 18.4, z: 14.6, yaw: Math.PI / 2 + 0.6 },
  { x: 24, z: 17.3, yaw: Math.PI }, { x: 18.3, z: 3.2, yaw: Math.PI / 2 }, { x: -5.4, z: -1.2, yaw: Math.PI }, { x: 29.8, z: 13.2, yaw: Math.PI },
];

export const PLAYER_START = { x: 1.2, z: 16.4, yaw: Math.PI };

/** Rails that stop bodies but let shots through, as [x0, z0, x1, z1, floor height, top]. */
export const RAILS = [
  [-24.08, -3, -24.08, -0.4, DECK], [-24.08, 2.8, -24.08, 4.42, DECK], [-24.08, 7.58, -24.08, 11.2, DECK], [-24.08, 14.4, -24.08, 17, DECK],
  [-32, -2.92, -28.08, -2.92, DECK], [-24.92, -2.92, -24.08, -2.92, DECK], [-32, 16.92, -28.58, 16.92, DECK], [-25.42, 16.92, -24.08, 16.92, DECK],
  // Stair and ramp sides carry the slope in `ramp`.
  { ramp: 'gantryN', side: 0 }, { ramp: 'gantryN', side: 1 }, { ramp: 'gantryS', side: 0 }, { ramp: 'gantryS', side: 1 },
  { ramp: 'gantryE', side: 0 }, { ramp: 'gantryE', side: 1 },
  // Quay edge and bridge parapets.
  [20.06, -1, 27.94, -1, 0], [20.06, 3, 27.94, 3, 0],
  [28.06, -17.4, 28.06, -9.2, 0], [28.06, -4.6, 28.06, -1, 0], [19.94, -21, 19.94, -15.6, 0], [19.94, 3, 19.94, 6.4, 0],
];

// ---------------------------------------------------------------- terrain

const inside = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

export function rampHeight(r, x, z) {
  const t = r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0);
  return r.h0 + (r.h1 - r.h0) * t;
}

/** Ground height in metres. Single-valued: nothing walkable passes under anything walkable. */
export function heightAt(x, z) {
  for (let i = 0; i < RAMPS.length; i++) if (inside(RAMPS[i], x, z)) return rampHeight(RAMPS[i], x, z);
  if (inside(TERRACE, x, z)) return DECK;
  for (let i = 0; i < STAGES.length; i++) if (inside(STAGES[i], x, z)) return STAGE_H;
  // The channel runs on into the sluice recess behind the north wall.
  if (x >= CHANNEL.x0 && x <= CHANNEL.x1 && z <= CHANNEL.z1 && !(z >= BRIDGE.z0 && z <= BRIDGE.z1)) return BED;
  return 0;
}

// ---------------------------------------------------------------- colliders

const v = (x, y, z) => new THREE.Vector3(x, y, z);

/** World-space frame of an outer wall: `at` runs along it, `out` points away from the arena. */
export const WALL = {
  N: { along: [1, 0], out: [0, -1], edge: HALF_Z, from: -HALF_X, to: HALF_X, yaw: 0 },
  S: { along: [1, 0], out: [0, 1], edge: HALF_Z, from: -HALF_X, to: HALF_X, yaw: Math.PI },
  W: { along: [0, 1], out: [-1, 0], edge: HALF_X, from: -HALF_Z, to: HALF_Z, yaw: Math.PI / 2 },
  E: { along: [0, 1], out: [1, 0], edge: HALF_X, from: -HALF_Z, to: HALF_Z, yaw: -Math.PI / 2 },
};
export const onWall = (w, at, out = 0) => [w.along[0] * at + w.out[0] * (w.edge + out), w.along[1] * at + w.out[1] * (w.edge + out)];

/** Buttress positions per wall; [at, half width, projection]. */
export const BUTTRESS = {
  N: [[-29.5, 0.7, 0.8], [-16.2, 0.8, 0.9], [18.6, 0.7, 0.7]],
  S: [[-23, 0.8, 0.9], [-13.5, 0.8, 0.9], [13.5, 0.8, 0.9], [27, 0.8, 0.9]],
  W: [[-19, 0.7, 0.8], [-6, 0.6, 0.6], [20, 0.7, 0.8]],
  E: [[-21.6, 0.6, 0.5], [-11.8, 0.6, 0.5], [12, 0.6, 0.5], [21, 0.7, 0.8]],
};

/** Pipes that come down a wall to the floor: foot, height of the bend, radius. */
export const RISERS = [
  ...[-7.4, -17.6, 8.2, 18.6].map((x) => ({ wall: 'S', x, y: 0, z: 23.5, top: 3.2, r: 0.14 })),
  { wall: 'W', x: -31.1, y: DECK, z: 4.2, top: 5.6, r: 0.12 }, { wall: 'E', x: 31, y: 0, z: 14.4, top: 4.8, r: 0.13 },
];

export function buildColliders() {
  const list = [];
  /** `ground` tops coincide with heightAt; `bullets: false` marks see-through rails and invisible bounds. */
  const box = (x0, x1, y0, y1, z0, z1, surface, extra) => list.push({
    type: 'box', center: v((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
    half: v((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2), yaw: 0, surface, ...extra,
  });
  const G = { ground: true }, C = CHANNEL, X = HALF_X, Z = HALF_Z;
  box(-X - 4, C.x0, -2.4, 0, -Z - 4, Z + 1, 'stone', G);
  box(C.x1, X + 4, -2.4, 0, -Z - 4, Z + 1, 'stone', G);
  box(C.x0, C.x1, -2.4, 0, C.z1, Z + 1, 'stone', G);
  box(C.x0, C.x1, -2.4, 0, BRIDGE.z0, BRIDGE.z1, 'stone', G);
  box(C.x0, C.x1, -2.8, BED, -Z - 4, C.z1, 'stone', G);
  box(-X - 1, TERRACE.x1, 0, DECK, TERRACE.z0, TERRACE.z1, 'metal', G);
  for (const s of STAGES) box(s.x0, s.x1, 0, STAGE_H, s.z0, s.z1, 'stone', G);
  for (const r of RAMPS) {
    // Physics' wedge: full height at local +Z, zero at local -Z.
    const lx = r.x1 - r.x0, lz = r.z1 - r.z0, up = r.h1 > r.h0 ? 1 : -1, y0 = Math.min(r.h0, r.h1), h = Math.abs(r.h1 - r.h0);
    const alongX = r.axis === 'x', yaw = alongX ? (up * Math.PI) / 2 : up > 0 ? 0 : Math.PI;
    list.push({
      type: 'ramp', center: v((r.x0 + r.x1) / 2, y0 + h / 2, (r.z0 + r.z1) / 2), rise: h,
      half: v((alongX ? lz : lx) / 2, h / 2, (alongX ? lx : lz) / 2), yaw, surface: r.kind === 'stone' ? 'stone' : 'metal', ground: true,
    });
  }

  // Outer walls with gate recesses; the breach keeps a low sill and an invisible bound above it.
  for (const [key, w] of Object.entries(WALL)) {
    const holes = GATES.filter((g) => g.wall === key).map((g) => ({ a: g.at - g.w / 2, b: g.at + g.w / 2, g }));
    if (key === 'N') holes.push({ a: BREACH.x0, b: BREACH.x1 });
    holes.sort((p, q) => p.a - q.a);
    const T = 1.4;
    const seg = (a, b, y0, y1, o0 = 0, o1 = T, surface = 'stone', extra) => {
      if (b - a < 0.01) return;
      const p = onWall(w, a, o0), q = onWall(w, b, o1);
      box(Math.min(p[0], q[0]), Math.max(p[0], q[0]), y0, y1, Math.min(p[1], q[1]), Math.max(p[1], q[1]), surface, extra);
    };
    let at = w.from - T;
    for (const h of holes) {
      seg(at, h.a, -2.4, 14);
      if (h.g) {
        const { depth, y, h: gh } = h.g;
        seg(h.a, h.b, y + gh, 14);
        seg(h.a - 0.5, h.a, y, y + gh, T, depth + 0.5); seg(h.b, h.b + 0.5, y, y + gh, T, depth + 0.5);
        seg(h.a, h.b, y, y + gh, depth, depth + 0.5, 'metal');
      } else {
        seg(h.a, GAP.x0, -2.4, 1.25); seg(GAP.x1, h.b, -2.4, 1.25); seg(GAP.x0, GAP.x1, -2.4, 0);
        seg(h.a, h.b, 1.25, 14, 0, T, 'stone', { invisible: true, bullets: false });
        seg(GAP.x0, GAP.x1, 0, 1.25, 0, T, 'stone', { invisible: true, bullets: false });
      }
      at = h.b;
    }
    seg(at, w.to + T, -2.4, 14);
    for (const [pos, hw, proj] of BUTTRESS[key]) seg(pos - hw, pos + hw, -1.3, 7.5, -proj, 0);
  }

  // Jambs of the foundry doors stand proud of the south wall.
  for (const s of [-1, 1]) box(s * 4.15 - 0.17, s * 4.15 + 0.17, 0, 6.8, Z - 0.34, Z, 'metal');
  // Shots meet the leaves, their bands, the lintel and the board over it where they are drawn. Nobody is held off by these.
  for (const [hw, y0, y1, front] of [[3.99, 0, 6.4, 0.1], ...[0.25, 2.1, 4.2, 6.2].map((y) => [3.97, y - 0.13, y + 0.13, 0.17]), [4.45, 6.45, 6.87, 0.39], [4.1, 6.95, 7.65, 0.15]]) box(-hw, hw, y0, y1, Z - front, Z, 'metal', { solid: false });

  // Risers, closed back to the wall so nothing lodges behind them.
  for (const { wall, x, y, z, top, r } of RISERS) {
    const e = r + 0.03;
    if (wall === 'S') box(x - e, x + e, y, top, z - e, Z, 'metal');
    else box(wall === 'W' ? -X : x - e, wall === 'W' ? x + e : X, y, top, z - e, z + e, 'metal');
  }

  const yawBox = (p, l, h, d, surface, extra) => list.push({
    type: 'box', center: v(p.x, (p.y || 0) + h / 2, p.z), half: v(l / 2, h / 2, d / 2), yaw: p.yaw || 0, surface, ...extra,
  });
  for (const p of PROPS) {
    const shots = propShots(p);
    for (const s of solidsOf(p)) yawBox(s, s.l, s.h, s.d, p.surface, { prop: p.type, ...(p.round && { round: true }), ...(shots && { bullets: false }) });
    if (shots) list.push(...shots);
  }
  for (const c of COLUMNS) yawBox(c, 1.3, c.h, 1.3, 'metal', { prop: 'column' });
  list.push(...crucibleSolids(CRUCIBLE));
  for (const s of railSegments()) {
    const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, y0 = Math.min(s.a.y, s.b.y);
    list.push({
      type: 'box', center: v((s.a.x + s.b.x) / 2, (y0 + Math.max(s.a.y, s.b.y) + 1.08) / 2, (s.a.z + s.b.z) / 2),
      half: v(Math.hypot(dx, dz) / 2, (Math.abs(s.a.y - s.b.y) + 1.08) / 2, 0.05), yaw: Math.atan2(-dz, dx), surface: 'metal', bullets: false, prop: 'rail',
    });
  }
  return list;
}

/** Hand-rail runs as world points at foot level, slopes cut into short level pieces for the colliders. */
export function railSegments(pieces = 4) {
  const out = [];
  for (const r of RAILS) {
    if (Array.isArray(r)) { out.push({ a: v(r[0], r[4], r[1]), b: v(r[2], r[4], r[3]) }); continue; }
    const m = RAMPS.find((q) => q.id === r.ramp), e = 0.06;
    for (let i = 0; i < pieces; i++) {
      const t0 = i / pieces, t1 = (i + 1) / pieces, h = (t) => m.h0 + (m.h1 - m.h0) * t;
      if (m.axis === 'x') {
        const z = r.side ? m.z1 - e : m.z0 + e, x = (t) => m.x0 + (m.x1 - m.x0) * t;
        out.push({ a: v(x(t0), h(t0), z), b: v(x(t1), h(t1), z), slope: true });
      } else {
        const x = r.side ? m.x1 - e : m.x0 + e, z = (t) => m.z0 + (m.z1 - m.z0) * t;
        out.push({ a: v(x, h(t0), z(t0)), b: v(x, h(t1), z(t1)), slope: true });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- cover

/** Cover is the part of each face where somebody can actually stand against it. */
export function buildCovers(colliders, nav) {
  const covers = [], STAND = 0.62;
  const face = (ax, az, bx, bz, nx, nz, base, height) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(len / 0.2));
    let run = null, best = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, sx = x + nx * STAND, sz = z + nz * STAND;
      const ok = nav.isWalkable(sx, sz) && Math.abs(heightAt(sx, sz) - base) < 0.25;
      if (ok) { run = run || [t, t]; run[1] = t; if (!best || run[1] - run[0] > best[1] - best[0]) best = [...run]; } else run = null;
    }
    if (!best || (best[1] - best[0]) * len < 0.8) return;
    const p = (t) => v(ax + (bx - ax) * t, base, az + (bz - az) * t);
    covers.push({ a: p(best[0]), b: p(best[1]), normal: v(nx, 0, nz), height });
  };
  for (const c of colliders) {
    if (!c.prop || c.prop === 'rail') continue;
    const base = c.center.y - c.half.y, h = c.half.y * 2;
    const height = c.cover || (h >= 2.2 ? 'high' : h >= 0.95 && h <= 1.3 ? 'low' : null);
    if (!height) continue;
    const cos = Math.cos(c.yaw), sin = Math.sin(c.yaw), { x, z } = c.center, L = c.half.x, D = c.half.z;
    // Local axes for a rotation of `yaw` about +Y.
    const X = [cos, -sin], Z = [sin, cos];
    const at = (u, w) => [x + X[0] * u + Z[0] * w, z + X[1] * u + Z[1] * w];
    const add = (p, q, n) => face(p[0], p[1], q[0], q[1], n[0], n[1], base, height);
    // Seen from the standing side, `a` is the left end.
    // Round props are crossed boxes: only the short ends lie on the outline.
    if (!c.round) {
      add(at(-L, D), at(L, D), Z);
      add(at(L, -D), at(-L, -D), [-Z[0], -Z[1]]);
    }
    if (D > 0.45) {
      add(at(L, D), at(L, -D), X);
      add(at(-L, -D), at(-L, D), [-X[0], -X[1]]);
    }
  }
  // Stage edges are chest high from the floor; `face` drops the stretches where a ramp meets them.
  for (const s of STAGES) {
    for (let x = s.x0; x < s.x1 - 1; x += 2.8) {
      const e = Math.min(x + 2.6, s.x1);
      face(x, s.z1, e, s.z1, 0, 1, 0, 'low'); face(e, s.z0, x, s.z0, 0, -1, 0, 'low');
    }
    for (let z = s.z0; z < s.z1 - 1; z += 2.6) {
      const e = Math.min(z + 2.4, s.z1);
      face(s.x1, e, s.x1, z, 1, 0, 0, 'low'); face(s.x0, z, s.x0, e, -1, 0, 0, 'low');
    }
  }
  // From the channel bed the quay edges are chest high.
  for (const [z0, z1] of [[-22.8, BRIDGE.z0], [BRIDGE.z1, 12.2]]) {
    for (let z = z0; z < z1 - 1; z += 3.4) {
      const e = Math.min(z + 3.2, z1);
      face(CHANNEL.x0, e, CHANNEL.x0, z, 1, 0, BED, 'low');
      face(CHANNEL.x1, z, CHANNEL.x1, e, -1, 0, BED, 'low');
    }
  }
  return covers;
}

export function buildSpawns() {
  const out = GATES.map((g) => {
    const w = WALL[g.wall], [x, z] = onWall(w, g.at, 1.5);
    return { kind: g.kind, id: g.id, name: `${g.kind} ${g.no}`.toUpperCase(), pos: v(x, g.y, z), dir: v(-w.out[0], 0, -w.out[1]) };
  });
  for (const d of DROPS) {
    out.push({ kind: 'gantry', id: d.id, pos: v(d.x, heightAt(d.x, d.z), d.z), dir: v(...d.dir).normalize(), from: v(d.x, d.from, d.z) });
  }
  return out;
}
