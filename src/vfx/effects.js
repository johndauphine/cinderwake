/**
 * Effect recipes. Each one fills the shared spawn record and emits; nothing here allocates.
 * Rule of thumb for timing: light first (1 to 3 frames), shape second (under 0.1 s), smoke last (seconds). A light never
 * outlives the flame it belongs to.
 * Gas is thrown with plume(): speed rises evenly along it, so it opens up without coming apart.
 */
import { SLAG_POOLS } from './slagpool.js';
import { SPRITE as S } from './atlas.js';
import { FACE, STREAK, AXIS, PLANE } from './particles.js';

const FURNACE = 0xff8a3c, AMBER = 0xffb066;
const SOOT = [0.050, 0.048, 0.047];
const SMOKE = [0.050, 0.048, 0.046], SLATE = [0.145, 0.150, 0.150];
const STEAM = [0.42, 0.44, 0.455];
/** Wind that all standing smoke shares, x and z in m/s. */
const WIND = [0.75, 0.40];
/** Playback exponents that undo the uneven frame spacing of the baked clips. */
const BLAST_PACE = 1 / 1.8, ROLL_PACE = 1 / 1.5, BURST_PACE = 1 / 2;
/** Smoke without fire joins the rolling clip here: before that it is still one tight ball. */
const TORN = 8;
const SPLASHES = [S.splash0, S.splash1, S.splash2, S.splash3], CROWN = 0, SLAP = 2, BURST = 3;
const CERAMIC = [0.80, 0.78, 0.70], CELADON = [0.42, 0.55, 0.45];

export function createEffects({ water, camera, jets, ribbons, surges, slag, pours, core, debris, decals, lights, rng, floorAt, puddleAt, swell, scale }) {
  // Scratch direction frame and cone sample.
  let nx = 0, ny = 1, nz = 0, ax = 1, ay = 0, az = 0, bx = 0, by = 0, bz = 1, cx = 0, cy = 0, cz = 0;
  const r = (a, b) => a + (b - a) * rng(), chest = { x: 0, y: 0, z: 0 };
  const some = (n) => Math.max(1, Math.round(n * scale));

  function frame(x, y, z) {
    const l = Math.hypot(x, y, z) || 1;
    nx = x / l; ny = y / l; nz = z / l;
    if (Math.abs(ny) > 0.9) { ax = 1; ay = 0; az = 0; } else { ax = 0; ay = 1; az = 0; }
    const d = ax * nx + ay * ny + az * nz;
    ax -= nx * d; ay -= ny * d; az -= nz * d;
    const m = Math.hypot(ax, ay, az); ax /= m; ay /= m; az /= m;
    bx = ny * az - nz * ay; by = nz * ax - nx * az; bz = nx * ay - ny * ax;
  }
  /** Unit vector inside a cone around the frame axis; spread 1 covers the hemisphere. */
  function cone(spread) {
    const u = Math.sqrt(rng()) * spread, a = rng() * 6.2832, h = Math.sqrt(Math.max(1 - u * u, 0)), c = Math.cos(a) * u, s = Math.sin(a) * u;
    cx = nx * h + ax * c + bx * s; cy = ny * h + ay * c + by * s; cz = nz * h + az * c + bz * s;
  }
  const at = (P, x, y, z) => { P.x = x; P.y = y; P.z = z; return P; };
  /** Cold rolling smoke, each from its own moment of the clip. */
  const roll = (P) => { P.sprite = S.roll; P.cycles = ROLL_PACE; P.first = TORN + ((rng() * 15) | 0); return P; };
  const go = (P, v) => { P.vx = cx * v; P.vy = cy * v; P.vz = cz * v; return P; };

  // ---- building blocks ------------------------------------------------------------------------------------------

  function sparks(n, x, y, z, spread, v0, v1, life, heat, size = 0.007, floor = floorAt(x, z), long = 1) {
    for (let i = some(n); i--;) {
      cone(spread);
      const P = go(at(core.begin(), x, y, z), r(v0, v1) * (0.4 + 0.6 * rng()));
      P.sprite = S.spark; P.mode = STREAK; P.stretch = r(0.012, 0.030) * long; P.life = life * r(0.35, 1); P.op = 0;
      P.s0 = size * r(0.9, 2.3); P.s1 = size * 0.6; P.heat = heat * r(0.8, 1.2); P.cool = 1.5; P.fout = 0.5; P.gain = 3.4;
      P.drag = 1.1; P.grav = 9.8; P.bounce = 0.42; P.floor = floor + 0.006; P.soft = 0.02;
      core.emit();
    }
  }
  function glow(x, y, z, size, heat, life, gain = 1) {
    const P = at(core.begin(), x, y, z);
    P.sprite = S.glow; P.s0 = size; P.s1 = size * 0.8; P.life = life; P.heat = heat; P.op = 0; P.fout = 1.2; P.gain = gain; P.soft = 0.25;
    core.emit();
  }
  function star(x, y, z, size, heat, life, gain = 1.6) {
    const P = at(core.begin(), x, y, z);
    P.sprite = S.star; P.variant = (rng() * 6) | 0; P.s0 = size * 1.5; P.s1 = size * 1.9; P.life = life; P.heat = heat; P.op = 0;
    P.fout = 0.45; P.gain = gain; P.soft = 0.06;
    core.emit();
  }
  function jetFlame(x, y, z, dx, dy, dz, len, wide, heat, life) {
    const P = at(core.begin(), x, y, z);
    P.vx = dx; P.vy = dy; P.vz = dz; P.sprite = S.muzzle; P.variant = (rng() * 6) | 0; P.mode = AXIS;
    P.s0 = wide * 2.3; P.s1 = wide * 2.9; P.stretch = len * 1.8 / (wide * 2.6); P.life = life; P.heat = heat; P.op = 0; P.fout = 0.5; P.gain = 1.7; P.soft = 0.05;
    core.emit();
  }
  /** Soft gas. v is along the current cone sample. */
  function puff(sprite, x, y, z, v, s0, s1, life, op, shade, drag = 3.2, rise = 0.5, delay = 0, fin = 0.03) {
    const P = go(at(core.begin(), x, y, z), v);
    P.sprite = sprite; if (sprite === S.roll) roll(P); P.s0 = s0; P.s1 = s1; P.grow = 2.6; P.life = life; P.op = op; P.drag = drag; P.grav = -rise; P.turb = s1 * 0.35; P.stretch = 1.6;
    P.r = shade[0]; P.g = shade[1]; P.b = shade[2]; P.fin = fin; P.fout = 1.3; P.erode = 0.22; P.spin = r(-0.5, 0.5); P.soft = s1 * 0.4; P.delay = delay;
    core.emit();
  }
  /**
   * A run of overlapping gas from (x, y, z) along the current cone sample. Speed grows evenly from the root to the tip, so
   * the run stretches as one piece and stays attached to where it came from.
   */
  function plume(sprite, n, x, y, z, reach, wide, life, op, shade, heat = 0, drag = 6, rise = 0.12, delay = 0) {
    const dx = cx, dy = cy, dz = cz, m = Math.max(3, some(n)), floor = floorAt(x, z);
    for (let i = 0; i < m; i++) {
      const q = (i + r(0.2, 0.8)) / m, v = reach * q * drag, j = v * 0.10, size = wide * (0.45 + 0.75 * q) * r(0.85, 1.15), P = at(core.begin(), x, y, z);
      P.vx = dx * v + r(-j, j); P.vy = dy * v + r(-j, j); P.vz = dz * v + r(-j, j); P.sprite = sprite; if (sprite === S.roll) roll(P); P.stretch = 1.7; P.s0 = size * 0.3; P.s1 = size; P.grow = 4;
      P.life = life * r(0.75, 1.1) * (1 - 0.25 * q); P.op = op * (1 - 0.45 * q); P.drag = drag; P.grav = -rise; P.turb = size * 0.18; P.floor = floor + size * 0.12;
      P.r = shade[0]; P.g = shade[1]; P.b = shade[2]; P.heat = heat * (1 - 0.4 * q); P.cool = 7; P.fin = 0.02; P.fout = 1.4; P.erode = 0.35; P.spin = r(-0.3, 0.3); P.soft = size * 0.35; P.delay = delay;
      core.emit();
    }
    cx = dx; cy = dy; cz = dz;
  }
  /**
   * Smoke left by a blast: separate billows that climb at different speeds and share one wind, so the cloud keeps rolling
   * and its parts shade each other. Whatever stays low is short-lived: after two seconds a fighter behind it shows again at
   * chest height, while the head of the column stands for several seconds more.
   * Blasts close together in time share one budget.
   */
  let crowd = 0, crowdAt = 0;
  function column(x, y, z, f, k, n, delay = 0.10, fire = 1.7) {
    // Young billows of a full blast burn inside for about 0.6 s, those of a small furnace for 0.2 s, whatever their life is.
    const kindle = (P, heat) => { P.heat = heat * r(0.8, 1.15); P.cool = P.life * (fire > 1.5 ? 1.9 : 4.5); P.gain = 1.1; };
    crowd = Math.max(crowd - Math.max(core.now - crowdAt, 0) / 2.5, 0); crowdAt = core.now;
    // The stem: thin, slow billows strung from the burnt spot up to the cloud. Each climbs in proportion to its place, so
    // the string stretches with the cloud and leans with the same wind. It is narrow, so a fighter beside it still shows.
    const links = Math.max(5, Math.round(11 / (1 + 0.6 * crowd)));
    for (let i = 0; i < links; i++) {
      const h = (i + r(0.42, 0.58)) / links, P = at(core.begin(), x + r(-0.2, 0.2) * k, f + (0.25 + h * 1.3) * k, z + r(-0.2, 0.2) * k);
      P.vx = WIND[0] * h; P.vz = WIND[1] * h; P.vy = (0.15 + 2.5 * h) * Math.sqrt(k); P.drag = 1.1 * h; P.grav = -0.35 * h; P.turb = 0.16 * k; P.stretch = 2.4;
      roll(P); P.s0 = r(0.8, 1.1) * k; P.s1 = r(1.8, 2.2) * (0.8 + 0.6 * h) * k; P.grow = 1.8; P.life = r(6.4, 7.8) * Math.sqrt(k);
      kindle(P, fire * 0.7); P.r = SMOKE[0] * 0.8; P.g = SMOKE[1] * 0.8; P.b = SMOKE[2] * 0.8; P.op = r(0.10, 0.18) + 0.16 * h; P.fin = 0.06; P.fout = 1.1; P.erode = 0.30; P.spin = r(-0.1, 0.1); P.soft = 0.6 * k; P.floor = f; P.delay = delay + 0.2 + 0.2 * rng();
      core.emit();
    }
    // The scorch mark smoulders on for about four seconds.
    for (let i = 0; i < 7; i++) {
      const s = r(0.40, 0.55) * k, P = at(core.begin(), x + r(-0.45, 0.45) * k, f + 0.1, z + r(-0.45, 0.45) * k);
      P.vx = WIND[0] * 0.35; P.vz = WIND[1] * 0.35; P.vy = r(0.45, 0.7); P.drag = 0.3; P.turb = 0.15; P.stretch = 1.8; roll(P); P.s0 = s; P.s1 = s * 2.6; P.grow = 1.4; P.life = r(1.5, 2.1);
      P.r = SLATE[0] * 0.4; P.g = SLATE[1] * 0.4; P.b = SLATE[2] * 0.4; P.op = 0.3; P.fin = 0.2; P.fout = 1.0; P.erode = 0.2; P.soft = 0.25; P.delay = delay + 0.4 + i * 0.45; core.emit();
    }
    const m = Math.max(5, Math.round(some(n * 0.8) / (1 + 0.6 * crowd))); crowd += Math.min(n / 20, 1);
    for (let i = 0; i < m; i++) {
      const h = (i + rng()) / m, a = rng() * 6.2832, w = Math.sqrt(rng()) * 0.75 * k, s = r(0.75, 1.15) * (0.55 + 0.45 * h), P = at(core.begin(), x + Math.cos(a) * w, y + (0.5 + h * 1.5) * k, z + Math.sin(a) * w);
      P.vx = WIND[0] + Math.cos(a) * 0.5 * k; P.vz = WIND[1] + Math.sin(a) * 0.5 * k; P.vy = (2.4 + h * 1.7) * Math.sqrt(k); P.drag = 1.1; P.grav = -0.35; P.turb = 0.30 * k;
      roll(P); P.s0 = r(1.2, 1.8) * k; P.s1 = r(3.0, 4.4) * k; P.grow = 2.2; P.life = (h < 0.28 ? 1.5 : 6.6 + 3.2 * h) * r(0.9, 1.2) * Math.sqrt(k);
      // Soot only, darkest at the foot where the cloud shades itself: floor dust in here would stand before the fire as one pale ball.
      kindle(P, fire > 1.5 ? fire * (0.76 - 0.44 * h) : fire); P.r = SMOKE[0] * s * 1.3; P.g = SMOKE[1] * s * 1.3; P.b = SMOKE[2] * s * 1.3;
      P.op = r(0.70, 0.94) * (0.32 + 0.62 * h); P.fin = h < 0.28 ? 0.10 : 0.03; P.fout = 0.7; P.erode = 0.23;
      // Shear the upper billows in the wind as their buoyancy falls off.
      P.stretch = 1.0 + h * (0.25 + 0.17 * Math.cos(a));
      P.vx += h * h * k * 0.85;
      P.turb += h * 0.18 * k;
      // The few billows of a small furnace would stand apart as balls: wide, thin and torn they merge into one wisp.
      if (fire < 1.5) { P.s1 *= 1.5; P.stretch = 2.4; P.op *= 0.30; P.erode = 0.15; P.fout = 1.2; P.life *= 0.45; } P.spin = r(-0.14, 0.14); P.soft = 0.9 * k; P.floor = f; P.delay = delay + 0.25 * rng();
      core.emit();
    }
  }
  function chips(n, x, y, z, spread, v0, v1, s0, s1, shade, life = 0.9) {
    const f = floorAt(x, z);
    for (let i = some(n); i--;) {
      cone(spread);
      const P = go(at(core.begin(), x, y, z), r(v0, v1)), k = r(0.6, 1.25);
      P.sprite = S.chip; P.variant = (rng() * 4) | 0; P.s0 = P.s1 = s0 + (s1 - s0) * rng() ** 2.2; P.life = life * r(0.6, 1); P.grav = 9.8; P.bounce = 0.3; P.floor = f + 0.006;
      P.drag = 0.4; P.spin = r(-22, 22); P.fout = 0.25; P.soft = 0.01; P.r = shade[0] * k; P.g = shade[1] * k; P.b = shade[2] * k;
      core.emit();
    }
  }
  function drops(n, x, y, z, spread, v0, v1, size, life = 0.8) {
    const f = floorAt(x, z);
    for (let i = some(n); i--;) {
      cone(spread);
      const P = go(at(core.begin(), x, y, z), r(v0, v1));
      P.sprite = S.drop; P.variant = (rng() * 2) | 0; P.mode = STREAK; P.stretch = 0.014; P.s0 = size * (0.35 + 0.9 * rng() * rng()); P.s1 = P.s0 * 0.6; P.life = life * r(0.6, 1);
      P.grav = 9.8; P.drag = 0.5; P.floor = f; P.fout = 0.4; P.soft = 0.02; P.r = P.g = P.b = 1.5;
      core.emit();
    }
  }
  /** Solid pieces. Most are small and a few large, as rubble breaks. */
  function solid(kind, n, x, y, z, spread, v0, v1, s0, s1, shade, life, heat = 0) {
    const f = floorAt(x, z);
    for (let i = some(n); i--;) {
      cone(spread);
      const D = debris.begin(kind), v = r(v0, v1), k = r(0.8, 1.15);
      D.x = x + cx * 0.03; D.y = y + cy * 0.03; D.z = z + cz * 0.03; D.vx = cx * v; D.vy = cy * v; D.vz = cz * v;
      D.size = s0 + (s1 - s0) * rng() ** 2.2; D.floor = f; D.life = life * r(0.7, 1.2); D.spin = r(9, 26); D.bounce = r(0.22, 0.42);
      D.r = shade[0] * k; D.g = shade[1] * k; D.b = shade[2] * k; D.heat = heat * r(0.35, 1.15);
      debris.emit();
    }
  }
  /** A simulated clip standing on (x, y, z) and pointing along the current cone sample. `size` is the width of its frame. */
  function stand(sprite, x, y, z, size, stretch, life, op, shade, pace = 1, delay = 0) {
    const P = at(core.begin(), x, y, z);
    P.vx = cx; P.vy = cy; P.vz = cz; P.mode = AXIS; P.sprite = sprite; P.s0 = P.s1 = size; P.stretch = stretch; P.life = life; P.op = op; P.cycles = pace; P.delay = delay;
    P.r = shade[0]; P.g = shade[1]; P.b = shade[2]; P.fout = 1; P.soft = size * 0.06;
    return P;
  }
  /** Slag lands on slag: drops close to a live pool feed it, so it grows as one piece instead of leaving a pile of coins. */
  const pools = Array.from({ length: SLAG_POOLS }, () => ({ x: 0, y: 0, z: 0, size: 0, seed: 0, born: 0, until: -1, from: 0, when: 0, grow: 1, life: 1 }));
  let nextPool = 0;
  /** True when a floor pool is drawn under p and still glows there. Width and crust follow slagpool.js. */
  function slagAt(p) {
    const now = core.now;
    for (const q of pools) {
      const u = (now - q.born) / q.life;
      if (q.until < 0 || now < q.born || u >= 1 || Math.abs(p.y - q.y) > 0.3) continue;
      const width = q.from + (q.size - q.from) * (1 - Math.exp(-4 * Math.max(now - q.when, 0) / q.grow)), out = Math.hypot(p.x - q.x, p.z - q.z) / (width * 0.5);
      if (out < 1 && u * 1.5 - (1 - out) * 0.85 < 0.2) return true;
    }
    return false;
  }
  /** Wet stone boils along the rim of fresh slag. */
  function rimSteam(x, y, z, size, n, delay, spell) {
    for (let i = some(n); i--;) {
      const a = rng() * 6.2832, d = size * r(0.42, 0.56), P = at(core.begin(), x + Math.cos(a) * d, y + 0.05, z + Math.sin(a) * d);
      P.vx = Math.cos(a) * 0.35 + WIND[0] * 0.3; P.vz = Math.sin(a) * 0.35 + WIND[1] * 0.3; P.vy = r(0.5, 1.1); P.drag = 0.9; P.grav = -0.2; P.turb = 0.12; P.stretch = 2.2; roll(P);
      P.s0 = r(0.10, 0.18); P.s1 = r(0.45, 0.75); P.grow = 1.8; P.life = r(0.7, 1.3); P.op = 0.30; P.r = STEAM[0]; P.g = STEAM[1]; P.b = STEAM[2]; P.fin = 0.15; P.fout = 1.2; P.erode = 0.25; P.spin = r(-0.5, 0.5); P.soft = 0.15; P.delay = delay + rng() * spell; core.emit();
    }
  }
  function feedPool(x, y, z, size, life, delay, heat) {
    const now = core.now, when = now + delay;
    for (let i = 0; i < SLAG_POOLS; i++) {
      const q = pools[i];
      if (q.until <= now || Math.abs(q.y - y) > 0.1 || Math.hypot(q.x - x, q.z - z) > Math.max(0.6, (q.size + size) * 0.5)) continue;
      const before = q.size; q.size = Math.min(Math.hypot(before, size * 0.8), Math.max(size, before, 1.1));
      // Fresh slag also keeps the heart young, so a pool that is being poured into never crusts over.
      q.born = Math.min(Math.max(q.born, when - life * 0.2), now); q.until = Math.max(q.until, when + life * 0.8);
      q.from = before; q.when = when; q.grow = 0.5; q.life = q.until - q.born + life * 0.2;
      slag.set(i, q.x, q.y, q.z, q.born, before, q.size, when, 0.5, q.life, heat, q.seed);
      return true;
    }
    const i = nextPool++ % SLAG_POOLS, q = pools[i];
    q.x = x; q.y = y; q.z = z; q.size = size; q.seed = rng(); q.born = q.when = when; q.until = when + life * 0.8; q.from = size * 0.35; q.grow = 0.35; q.life = life;
    slag.set(i, x, y, z, when, size * 0.35, size, when, 0.35, life, heat, q.seed);
    if (size > 0.7) lights.flash(x, y + 0.45, z, FURNACE, 16, 4.5, delay + life * 0.3, life * 0.25, 0, 0.12);
    if (size > 0.6) rimSteam(x, y, z, size, Math.round(7 * size), delay, life * 0.3);
    if (size > 1.2) { frame(0, 1, 0); molten(5, x, y + 0.1, z, 0.9, 1.2, 3.0, 0.035, 3.5); }
    return false;
  }
  /** Cooling slag on a surface: a body on the floor, a crusted splat on anything steeper, and its glow on the stone round it. */
  function slagMark(x, y, z, mx, my, mz, size, life, delay = 0, heat = 1.15) {
    if (my > 0.9) { if (feedPool(x, y, z, size, life, delay, heat)) return; } else {
      const P = at(core.begin(), x + mx * 0.008, y + my * 0.008, z + mz * 0.008);
      P.vx = mx; P.vy = my; P.vz = mz; P.mode = PLANE; P.sprite = S.slag; P.variant = (rng() * 4) | 0; P.delay = delay;
      P.s0 = size * 0.45; P.s1 = size * r(0.9, 1.2); P.grow = 26; P.life = life; P.heat = heat; P.cool = 3.6; P.gain = 1.2; P.fout = 0.45; P.soft = 0.004;
      P.r = P.g = P.b = 0.05; core.emit();
    }
    const G = at(core.begin(), x + mx * 0.012, y + my * 0.012, z + mz * 0.012);
    G.vx = mx; G.vy = my; G.vz = mz; G.mode = PLANE; G.sprite = S.pool; G.delay = delay; G.s0 = size * 2.0; G.s1 = size * 2.5; G.life = life * 0.7; G.heat = 0.74; G.cool = 1.1; G.gain = 0.22; G.op = 0; G.fout = 1.2; G.soft = 0.004;
    core.emit();
  }
  function ring(x, y, z, mx, my, mz, s0, s1, life, op, heat, shade, delay = 0) {
    const P = at(core.begin(), x, y, z);
    P.vx = mx; P.vy = my; P.vz = mz; P.mode = PLANE; P.sprite = S.ring; P.s0 = s0; P.s1 = s1; P.grow = 2.2; P.life = life; P.op = op; P.heat = heat; P.cool = 2;
    P.gain = 1.2; P.fout = 1.4; P.soft = 0.15; P.delay = delay; P.r = shade[0]; P.g = shade[1]; P.b = shade[2]; core.emit();
  }
  function ripple(x, y, z, size, life, delay = 0, op = 0.28) {
    const P = at(core.begin(), x, y + 0.006, z);
    P.vy = 1; P.mode = PLANE; P.sprite = S.ripple; P.s0 = size * 0.12; P.s1 = size; P.grow = 1.4; P.life = life; P.op = op; P.delay = delay; P.soft = 0.004;
    P.r = P.g = P.b = 1.2; core.emit();
  }
  /** Molten blobs whose landing spots are solved up front, so the splat is scheduled at spawn. */
  function molten(n, x, y, z, spread, v0, v1, size, splat) {
    const f = floorAt(x, z);
    for (let i = some(n); i--;) {
      cone(spread);
      const v = r(v0, v1), s = size * r(0.5, 1.3), vy = cy * v, t = (vy + Math.sqrt(vy * vy + 19.6 * Math.max(y - f, 0))) / 9.8;
      const P = go(at(core.begin(), x, y, z), v);
      P.sprite = S.melt; P.variant = i & 1; P.mode = STREAK; P.stretch = r(0.016, 0.034); P.s0 = Math.min(s, 0.06) * r(0.8, 1.5); P.s1 = P.s0 * 0.8; P.life = Math.max(t, 0.05); P.grav = 9.8; P.heat = r(1.0, 1.35); P.cool = 0.6; P.gain = 1.5;
      P.fout = 0; P.op = 0; P.floor = f; P.soft = 0.03; core.emit();
      const lx = x + cx * v * t, lz = z + cz * v * t, ly = floorAt(lx, lz);
      if (Math.abs(ly - f) < 0.05) slagMark(lx, ly, lz, 0, 1, 0, s * splat, r(4, 7), t);
    }
  }

  // ---- weapons -------------------------------------------------------------------------------------------------

  const GUNS = {
    tidebreaker: { star: 0.36, len: 0.58, wide: 0.22, heat: 1.55, vents: 0.17, smoke: 2, sparks: 3, light: 46, range: 7 },
    hullgate: { star: 0.66, len: 1.05, wide: 0.50, heat: 1.7, vents: 0.26, smoke: 6, sparks: 18, light: 84, range: 7, spread: 0.32 },
    deepline: { star: 0.42, len: 1.35, wide: 0.26, heat: 1.9, vents: 0.42, smoke: 5, haze: 0.5, sparks: 10, light: 72, range: 7 },
    potter: { star: 0.36, len: 0.40, wide: 0.26, heat: 1.2, vents: 0, smoke: 2, sparks: 6, light: 45, range: 10 },
    turret: { star: 0.40, len: 0.66, wide: 0.26, heat: 1.55, vents: 0.2, smoke: 2, sparks: 4, light: 70, range: 12 },
  };
  GUNS.longshore = GUNS.deepline; // earlier name, still accepted
  /** What each gun does to a surface: marks and sizes for stone and metal, amount of rubble and sparks, size of the hot dent. */
  const HITS = {
    tidebreaker: { stone: 'stone', pit: 0.44, metal: 'metal', dent: 0.30, rock: 1, sparks: 1, hot: 1 },
    hullgate: { stone: 'pock', pit: 0.38, metal: 'metal', dent: 0.24, rock: 0.5, sparks: 0.5, hot: 0.8 },
    deepline: { stone: 'bore', pit: 0.80, metal: 'punch', dent: 0.44, rock: 1.8, sparks: 2, hot: 1.8 },
  };
  const PAVING = [0.190, 0.176, 0.152], TRODDEN = [0.36, 0.34, 0.30], SPALL = [0.040, 0.041, 0.043], ROCK = [0.085, 0.090, 0.094], GRIT = [0.12, 0.125, 0.125];
  let shot = 0, boom = -1;

  function muzzle(o) {
    const g = GUNS[o.weapon] || GUNS.tidebreaker, k = o.scale || 1, p = o.pos, d = o.dir;
    frame(d.x, d.y, d.z);
    const jx = nx, jy = ny, jz = nz, ux = ax, uy = ay, uz = az, sx = bx, sy = by, sz = bz;
    // The star is the view down the barrel; from the side it must give way to the jet.
    const c = camera.matrixWorld.elements, ex = c[12] - p.x, ey = c[13] - p.y, ez = c[14] - p.z;
    const facing = Math.abs(ex * nx + ey * ny + ez * nz) / (Math.hypot(ex, ey, ez) || 1), face = 0.42 + 0.68 * facing;
    const x = p.x, y = p.y, z = p.z, vary = r(0.75, 1.2) * k;
    star(x + jx * 0.06, y + jy * 0.06, z + jz * 0.06, g.star * vary * face * 0.64, g.heat, 0.024, 1.6);
    // A second, smaller one fills the gaps between the tongues, so the middle is a round body of fire.
    star(x + jx * 0.10, y + jy * 0.10, z + jz * 0.10, g.star * vary * face * 0.38, g.heat * 1.08, 0.020, 2.2);
    jetFlame(x, y, z, jx, jy, jz, g.len * vary * r(0.72, 1.04), g.wide * k, g.heat, 0.026);
    glow(p.x + jx * 0.1, p.y + jy * 0.1, p.z + jz * 0.1, g.star * 1.8 * k, g.heat * 0.59, 0.032, 0.46);
    // Side vents, canted up and forward.
    if (g.vents) for (let s = -1; s <= 1; s += 2) {
      jetFlame(p.x - jx * 0.02, p.y - jy * 0.02, p.z - jz * 0.02, sx * s + ux * 0.35 + jx * 0.35, sy * s + uy * 0.35 + jy * 0.35, sz * s + uz * 0.35 + jz * 0.35,
        g.vents * k * r(0.8, 1.3), g.vents * 0.5 * k, g.heat * 0.85, 0.028);
    }
    // Gas peels up and sideways, revealing the target between shots.
    cone(0.12);
    cx += sx * 0.32 + ux * 0.41; cy += sy * 0.32 + uy * 0.41; cz += sz * 0.32 + uz * 0.41;
    plume(S.roll, g.smoke + 1, x, y, z, g.len * r(1.0, 1.5), 0.35 * k * (g.star > 0.5 ? 1.6 : 1), r(0.65, 1.1), 0.20 * (g.haze || 1), [0.29, 0.30, 0.31], 0, 7, 0.82, 0.02);
    if ((shot & 1) || g.star > 0.5) { cx = jx * 0.5 + r(-0.15, 0.15); cy = 1; cz = jz * 0.5 + r(-0.15, 0.15); const T = stand(S.jet, x, y, z, 0.20 * k, 1.7, r(0.57, 0.91), 0.19 * (g.haze || 1), [0.42, 0.42, 0.42], -0.7, 0.03); T.s0 = 0.12 * k; T.s1 = 0.34 * k; T.fin = 0.2; T.soft = 0.03; core.emit(); }
    frame(jx, jy, jz);
    sparks(g.sparks, p.x + jx * 0.1, p.y + jy * 0.1, p.z + jz * 0.1, g.spread || 0.22, 9, 24, 0.22, 1.1, 0.006);
    if (g === GUNS.deepline) {
      // Pressurised rail: a hard ring of condensate, and a breath out of either side of the breech. It leaves sideways, most of
      // it away from the shooter's head, because the camera looks straight down the gun.
      ring(p.x + jx * 0.15, p.y + jy * 0.15, p.z + jz * 0.15, jx, jy, jz, 0.08, 0.75, 0.16, 0.55, 0, [0.8, 0.85, 0.85]);
      for (let s = -1; s <= 1; s += 2) {
        const right = s > 0; frame(sx * s - jx * 0.25, sy * s - jy * 0.25 + 0.22, sz * s - jz * 0.25); cone(0.12);
        plume(S.roll, right ? 5 : 3, p.x - jx * 0.95 + sx * s * 0.08, p.y - jy * 0.95 + sy * s * 0.08, p.z - jz * 0.95 + sz * s * 0.08, right ? r(0.8, 1.1) : r(0.45, 0.6), right ? 0.42 : 0.28, r(0.35, 0.55), right ? 0.15 : 0.09, [0.62, 0.64, 0.64], 0, 7, 0.3);
      }
    }
    // Falls with the flash and is gone by 50 ms; far enough ahead of the bore that the gun itself does not bleach.
    // Hardly any of it goes into the haze, or a shot would tint the whole yard. The second bore of a pair adds little.
    const pair = g === GUNS.hullgate && core.now - boom < 0.12 ? 0.35 : 1; if (g === GUNS.hullgate) boom = core.now;
    lights.flash(p.x + jx * 0.5, p.y + jy * 0.5 + 0.08, p.z + jz * 0.5, o.weapon === 'potter' ? FURNACE : AMBER, g.light * k * pair * r(0.64, 1.0), g.range, 0.015, 0.006, 0, 0, 0.08);
    shot++;
  }

  function tracer(a, b, o) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, dist = Math.hypot(dx, dy, dz);
    if (dist < 0.5) return;
    const rail = o && GUNS[o.weapon] === GUNS.deepline, speed = (o && o.speed) || (rail ? 420 : 230), w = (o && o.width) || 0.022;
    frame(dx, dy, dz);
    const P = at(core.begin(), a.x, a.y, a.z);
    P.vx = nx * speed; P.vy = ny * speed; P.vz = nz * speed; P.sprite = S.tracer; P.mode = STREAK;
    // Born slightly in the past, so the first frame already shows a streak rather than a dot.
    P.life = dist / speed + 0.004; P.delay = -Math.min(0.009, P.life * 0.4); P.stretch = o && o.weapon === 'hullgate' ? 0.009 : 0.018;
    P.s0 = P.s1 = w * 3.4; P.heat = o && o.weapon === 'potter' ? 0.95 : 1.35; P.gain = 2.4; P.op = 0; P.fout = 0; P.soft = 0.05;
    core.emit();
    if (rail) {
      const B = at(core.begin(), a.x, a.y, a.z);
      B.vx = nx; B.vy = ny; B.vz = nz; B.mode = AXIS; B.sprite = S.streak; B.s0 = 0.05; B.s1 = 0.02; B.stretch = dist / 0.05; B.life = 0.10; B.heat = 0; B.op = 0.7;
      B.r = B.g = B.b = 2.2; B.fout = 1.5; core.emit();
      ribbons.add(a.x, a.y, a.z, nx * speed, ny * speed, nz * speed, 0, dist / speed, 0.03, 0.15, 1.5, 0.72, 0.62, 0, rng());
    }
  }

  // ---- impacts -------------------------------------------------------------------------------------------------

  const DUST = [0.135, 0.120, 0.098], POWDER = [0.74, 0.72, 0.66], WOODY = [0.34, 0.25, 0.16];

  /**
   * Powder thrown off a surface. It reaches most of its size in the first 80 ms, brakes, curls and thins. The clip exists
   * from the side and from ahead; where the camera stands decides how much each one shows.
   */
  function dustJet(x, y, z, len, wide, shade, op, life) {
    const c = camera.matrixWorld.elements, ex = c[12] - x, ey = c[13] - y, ez = c[14] - z, facing = Math.abs(ex * nx + ey * ny + ez * nz) / (Math.hypot(ex, ey, ez) || 1);
    const ahead = Math.min(Math.max((facing - 0.35) / 0.40, 0), 1), side = Math.min(Math.max((0.92 - facing) / 0.35, 0), 1);
    for (let i = 0; i < 2; i++) {
      const show = i ? ahead : side; if (show < 0.05) continue;
      cone(0.18); const P = at(core.begin(), x, y, z);
      if (i) { P.x += nx * 0.10 * len; P.y += ny * 0.10 * len; P.z += nz * 0.10 * len; P.vx = nx * 0.9 * len; P.vy = ny * 0.9 * len; P.vz = nz * 0.9 * len; P.drag = 5; P.grav = 0.12; P.sprite = S.burstF; P.s1 = wide * 1.05; P.spin = r(-0.12, 0.12); P.turb = 0.06 * wide; }
      else { P.vx = cx; P.vy = cy; P.vz = cz; P.mode = AXIS; P.sprite = S.burst; P.s1 = wide; P.stretch = len / wide; }
      P.s0 = P.s1 * 0.42; P.grow = 11; P.cycles = BURST_PACE; P.life = life; P.op = 0.34 * op * show;   // powder is thin: light passes through its edges
      P.r = shade[0]; P.g = shade[1]; P.b = shade[2]; P.fout = 1.3; P.erode = 0.13; P.soft = 0.10; core.emit();
    }
  }

  /**
   * A shot breaks stone: one hard spurt straight off the wall, others splayed round it so the hit is ragged from any side,
   * and dark pieces that fly and fall. All dust is out of the way after about half a second.
   */
  function breakOff(x, y, z, k, shade, far) {
    const turn = rng() * 6.2832;
    for (let i = 0; i < 5; i++) {
      const a = turn + i * 1.5708 + r(-0.5, 0.5), lean = i ? r(0.7, 1.5) : 0.1, u = Math.cos(a) * lean, v = Math.sin(a) * lean, l = Math.hypot(1, lean);
      const P = at(core.begin(), x, y, z), w = (i ? r(0.80, 1.15) : 1.0) * k;
      P.vx = (nx + ax * u + bx * v) / l; P.vy = (ny + ay * u + by * v) / l; P.vz = (nz + az * u + bz * v) / l; P.mode = AXIS; P.sprite = S.burst; P.cycles = BURST_PACE; P.s0 = w * 0.55; P.s1 = w; P.grow = 16;
      P.stretch = i ? r(1.3, 2.0) : 2.6; P.life = r(0.42, 0.62); P.op = i ? 0.75 : 1.0; P.r = shade[0]; P.g = shade[1]; P.b = shade[2]; P.fout = 1.2; P.erode = 0.22; P.soft = 0.05; core.emit();
    }
    solid('stone', r(5, 8), x, y, z, 0.8, 2.2, 5.5, 0.07 * Math.sqrt(far), 0.12 * Math.sqrt(far), SPALL, 14);
  }
  /** Dust leaves a hit as one ragged burst; a little of it stays in the air, sinks and drifts off with the wind. */
  function throwDust(x, y, z, k, shade, op = 0.8, loose = 0.48) {
    dustJet(x, y, z, r(1.25, 1.6) * k, r(1.45, 1.75) * k, shade, op, r(0.75, 1.05));
    for (let i = 0; i < 2; i++) {
      cone(0.7); const P = go(at(core.begin(), x, y, z), r(2.2, 4.0) * k); roll(P); P.s0 = 0.16 * k; P.s1 = r(0.6, 0.9) * k; P.grow = 7; P.life = r(1.1, 1.8); P.op = 0.45 * op * loose; P.drag = 7; P.grav = 0.25; P.turb = 0.16 * k; P.stretch = 1.5;
      P.vx += WIND[0] * 0.5; P.vz += WIND[1] * 0.5; P.r = shade[0]; P.g = shade[1]; P.b = shade[2]; P.fin = 0.03; P.fout = 1.5; P.erode = 0.12; P.spin = r(-0.5, 0.5); P.soft = 0.2 * k; core.emit();
    }
  }
  /** The floor and walls are always wet, so a hit also throws a little water. */
  function wetSpray(x, y, z, k) {
    cone(0.35); const P = stand(SPLASHES[BURST], x, y, z, 0.62 * k, 0.9, 0.34, 0.5, [0.52, 0.60, 0.64]); P.erode = 0.12; P.fout = 0.7; core.emit();
    drops(10 * k, x, y, z, 0.8, 1.5, 5, 0.010, 0.6);
  }

  /** Thin and small things on a hit grow with distance, or they would fall between the pixels: 1 up to 5 m, 2.6 from 13 m. */
  function farness(x, y, z) { const c = camera.matrixWorld.elements; return Math.min(Math.max(Math.hypot(c[12] - x, c[13] - y, c[14] - z) / 5, 1), 2.6); }

  const IMPACT = {
    stone(x, y, z, k, g) {
      const m = k * g.rock, far = farness(x, y, z);
      star(x + nx * 0.02, y + ny * 0.02, z + nz * 0.02, 0.14 * k * far, 1.2, 0.024);
      // Soaked floor holds its powder down and throws water instead.
      const floor = ny > 0.8, size = k * Math.sqrt(g.rock); throwDust(x, y, z, (floor ? 0.5 : 0.8) * size, DUST, 0.45, 0.3); wetSpray(x, y, z, k); breakOff(x, y, z, (floor ? 0.7 : 1) * size, DUST, far);
      if (floor) { drops(12 * k, x, y + 0.02, z, 0.6, 1.5, 4, 0.010, 0.7); decals.add(x, y, z, nx, ny, nz, 'damp', r(0.5, 0.8) * k, 14, 0.8); }
      chips(38 * m, x, y, z, 0.9, 2, 8, 0.006 * far, 0.042 * Math.sqrt(far), GRIT);
      solid('stone', 8 * m, x, y, z, 0.8, 1.2, 4.5, 0.012, 0.06 * Math.sqrt(g.rock), ROCK, 12); solid('splinter', 3 * m, x, y, z, 0.8, 1.8, 5, 0.02, 0.07, ROCK, 12);
      sparks(6, x, y, z, 0.8, 4, 10, 0.3, 1.5, 0.006 * far);
      decals.add(x, y, z, nx, ny, nz, g.stone, g.pit * r(0.72, 1.28) * k, 60);
    },
    metal(x, y, z, k, g) {
      const m = k * g.sparks, hot = k * g.hot, far = farness(x, y, z), wide = Math.sqrt(far);
      star(x + nx * 0.02, y + ny * 0.02, z + nz * 0.02, r(0.28, 0.42) * hot * wide, 1.5, 0.034, 2);
      glow(x + nx * 0.03, y + ny * 0.03, z + nz * 0.03, 0.7 * hot * wide, 0.8, 0.06, 0.6);
      // A fan that falls and skips on the floor, and a few long fast ones that ricochet.
      const f = floorAt(x, z); sparks(24 * m, x, y, z, 0.9, 4, 13, 1.1, 1.9, 0.010 * far, f, 1.4); sparks(12 * m, x, y, z, 0.8, 14, 27, 0.6, 2.2, 0.011 * far, f, 2);
      const P = at(core.begin(), x + nx * 0.006, y + ny * 0.006, z + nz * 0.006);
      // The dent glows and cools from the rim inwards, with a faint bloom on the plate round it.
      P.vx = nx; P.vy = ny; P.vz = nz; P.mode = PLANE; P.sprite = S.ember; P.s0 = 0.125 * hot * wide; P.s1 = 0.035 * hot * wide; P.life = 2.8; P.heat = 1.45; P.cool = 1.5; P.op = 0; P.gain = 1.0; P.fout = 1.4; P.soft = 0.003; core.emit();
      const H = at(core.begin(), x + nx * 0.008, y + ny * 0.008, z + nz * 0.008);
      H.vx = nx; H.vy = ny; H.vz = nz; H.mode = PLANE; H.sprite = S.glow; H.s0 = 0.42 * hot; H.s1 = 0.25 * hot; H.life = 1.1; H.heat = 0.9; H.cool = 1.6; H.op = 0; H.gain = 0.5; H.fout = 1; H.soft = 0.003; core.emit();
      cone(0.3); plume(S.roll, 3, x, y, z, 0.4 * k, 0.3 * k, r(0.5, 0.8), 0.22, [0.34, 0.34, 0.34], 0, 5, 0.4);
      decals.add(x, y, z, nx, ny, nz, g.metal, g.dent * r(0.85, 1.15) * k, 60);
      lights.flash(x + nx * 0.15, y + ny * 0.15, z + nz * 0.15, AMBER, 7 * hot, 4, 0, 1, 1);
    },
    ceramic(x, y, z, k) {
      // Kilnborn armour: shards and sparks carry the hit. The powder stays small, so the target is never hidden.
      star(x + nx * 0.03, y + ny * 0.03, z + nz * 0.03, 0.16 * k, 1.3, 0.026, 1.8); sparks(14 * k, x, y, z, 0.85, 4, 13, 0.5, 1.5, 0.007);
      throwDust(x, y, z, 0.34 * k, POWDER, 0.34, 0.14);
      for (let i = 0; i < 2; i++) solid(i ? 'shardB' : 'shardC', 5 * k, x, y, z, 0.75, 1.5, 5, 0.02, 0.07, rng() < 0.3 ? CELADON : CERAMIC, 4);
      chips(26 * k, x, y, z, 0.85, 2, 8, 0.007, 0.026, [0.72, 0.70, 0.62]);
      decals.add(x, y, z, nx, ny, nz, 'ceramic', r(0.28, 0.40) * k, 60);
    },
    water(x, y, z, k) {
      // A crown opens, a jet springs up out of it as it falls shut, and the rings run on after both are gone.
      water.add(x, y, z, k);
      frame(0, 1, 0);
      drops(34 * k, x, y + 0.03, z, 0.62, 1.8, 4.0, 0.017, 0.9); drops(14 * k, x, y + 0.05, z, 0.18, 2.6, 4.4, 0.022, 0.9);
      drops(21 * k, x, y + 0.03, z, 0.77, 1.0, 3.0, 0.010, 0.65);
      // The rim sheds beads before it collapses. Start them around the lip, not at its centre.
      for (let i = some(31); i--;) {
        const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a), v = r(0.45, 1.23) * k;
        const P = at(core.begin(), x + 0.055 * dx * k, y + 0.025, z + 0.055 * dz * k);
        P.vx = v * dx; P.vz = v * dz; P.vy = r(1.86, 3.18) * Math.sqrt(k);
        P.sprite = S.drop; P.variant = i & 1; P.mode = STREAK; P.stretch = r(0.002, 0.009);
        P.s0 = r(0.009, 0.028) * k; P.s1 = P.s0 * 0.65; P.delay = r(0.012, 0.068);
        P.grav = 9.8; P.life = P.vy / 4.9; P.fout = 0.13; P.soft = 0.016;
        P.r = 0.99 + 0.28 * Math.sin(a); P.g = 1.14; P.b = 1.28; core.emit();
      }
      decals.add(x, y, z, 0, 1, 0, 'damp', r(0.96, 1.32) * k, 6, 0.34);
    },
    wood(x, y, z, k) {
      throwDust(x, y, z, 0.6 * k, WOODY);
      solid('splinter', 8 * k, x, y, z, 0.75, 1.5, 5.5, 0.04, 0.12, [0.30, 0.19, 0.10], 3.5);
      chips(6 * k, x, y, z, 0.8, 1.5, 5, 0.006, 0.02, [0.42, 0.29, 0.17]);
      decals.add(x, y, z, nx, ny, nz, 'wood', r(0.18, 0.26) * k, 60);
    },
    /** Exposed Kilnborn core: molten spatter. */
    core(x, y, z, k) {
      star(x + nx * 0.03, y + ny * 0.03, z + nz * 0.03, 0.26 * k, 1.35, 0.03, 1.8);
      sparks(14 * k, x, y, z, 0.8, 3, 9, 0.6, 1.3, 0.008);
      molten(4 * k, x, y, z, 0.7, 2, 5, 0.035, 5);
      cone(0.5); jetFlame(x, y, z, cx, cy, cz, 0.5 * k, 0.16 * k, 1.3, 0.05); cone(0.5); jetFlame(x, y, z, cx, cy, cz, 0.35 * k, 0.14 * k, 1.5, 0.07);
      cone(0.4); puff(S.roll, x, y, z, 1.4, 0.12, 0.5 * k, 0.8, 0.5, [0.10, 0.10, 0.10], 4, 1.2);
      lights.flash(x + nx * 0.2, y + ny * 0.2, z + nz * 0.2, FURNACE, 12 * k, 5, 0.02, 0.03);
    },
  };

  function splash(x, y, z, size, life, op = 0.85, kind = (rng() * 4) | 0, delay = 0) {
    if (size > 0.14) {
      const F = at(core.begin(), x, y + 0.008, z);
      F.vy = 1; F.mode = PLANE; F.sprite = S.roll; F.first = 6; F.s0 = size * 0.35; F.s1 = size * 1.0; F.grow = 3; F.life = life * 1.7; F.op = op * 0.30; F.fout = 1.2; F.erode = 0.35; F.soft = 0.004; F.delay = delay;
      F.r = 0.34; F.g = 0.40; F.b = 0.43; core.emit();
    }
    const P = at(core.begin(), x, y - size * 0.07, z);
    P.vx = r(-0.08, 0.08); P.vy = 1; P.vz = r(-0.08, 0.08); P.mode = AXIS; P.sprite = SPLASHES[kind]; P.cycles = 0.75; P.s0 = size * 0.75; P.s1 = size; P.grow = 3; P.life = life; P.op = op * 0.72; P.fout = 0.8; P.erode = 0.12; P.soft = 0.03; P.delay = delay;
    P.r = 0.52; P.g = 0.60; P.b = 0.64; core.emit();
  }

  function impact(p, n, surface = 'stone', k = 1, weapon = 'tidebreaker') {
    frame(n.x, n.y, n.z);
    if (surface === 'stone' && n.y > 0.9 && puddleAt(p) > 0) surface = 'water';
    (IMPACT[surface] || IMPACT.stone)(p.x, p.y, p.z, k, HITS[weapon] || HITS.tidebreaker);
  }

  // ---- explosion -----------------------------------------------------------------------------------------------

  // Opaque depth cannot represent hot gas. A short-lived bound lets rays
  // test the current blast before they reach the wall behind the plume.
  const plumes = Array.from({ length: 3 }, () => ({ x: 0, y: 0, z: 0, k: 0, start: 0 }));
  let nextPlume = 0;
  function fireBounds(out) {
    let used = 0;
    for (const p of plumes) {
      const age = core.now - p.start;
      if (!p.k || age < 0 || age > 0.97) continue;
      const radius = p.k * (0.34 + 2.5 * (1 - Math.exp(-age * 6.3)));
      out[used++].set(p.x, p.y + p.k * (0.7 + age * 1.6), p.z, radius);
    }
  }

  /** kind 'debris' is a slam or a collapse, 'heat' a small splash of slag or hot air; anything else is a full blast. */
  function explosion(p, o) {
    const kind = o && o.kind, k = Math.min(Math.max(((o && o.radius) || 4.5) / 4.5, 0.4), 1.7), f = floorAt(p.x, p.z);
    const x = p.x, z = p.z, y = Math.max(p.y, f + 0.25 * k), low = y - f < 1.6 * k;
    if (kind === 'debris') { slam(x, y, z, f, k); return; }
    if (kind === 'heat') { flare(x, y, z, f, k); return; }

    const plumeHit = plumes[nextPlume];
    nextPlume = (nextPlume + 1) % plumes.length;
    plumeHit.x = x; plumeHit.y = y; plumeHit.z = z;
    plumeHit.k = k; plumeHit.start = core.now;
    // The flash is small and very short: it must not wash out the fire that follows.
    glow(x, y + 0.4 * k, z, 4.6 * k, 1.5, 0.05, 0.8); star(x, y + 0.25 * k, z, 2.4 * k, 1.8, 0.045, 2);
    // Two lights set well above the floor and apart, so wet stone shows a broad sheen and not one hot dot.
    lights.flash(x + 0.5 * k, y + 1.5 * k, z + 0.4 * k, 0xffa050, 330 * k, 24 * k, 0.05, 0.10);
    lights.flash(x - 0.6 * k, y + 1.9 * k, z - 0.3 * k, FURNACE, 80 * k, 14 * k, 0.45, 0.45, 0, 0.25);
    if (low) { ring(x, f + 0.12, z, 0, 1, 0, 0.8 * k, 9.5 * k, 0.24, 0.45, 0, [0.5, 0.5, 0.48]); skirt(x, z, f, k, 20); }

    // Three large simulated blasts of different size, lean and age make the fireball. Each burns out into its own soot.
    const turn = rng() * 6.2832, root = low ? f - 0.4 * k : y - 2.2 * k;
    for (let i = 0; i < 3; i++) {
      const a = turn + i * 2.6, w = i ? r(0.48, 0.98) * k : 0, lean = i ? 0.23 : 0.05;
      cx = Math.cos(a) * lean; cy = 1; cz = Math.sin(a) * lean;
      const P = stand(i & 1 ? S.blastB : S.blast, x + Math.cos(a) * w, root, z + Math.sin(a) * w, (i ? r(5.8, 7.2) : 8.0) * k, r(0.94, 1.12), i ? r(1.6, 2.1) : 2.3, 1, SOOT, BLAST_PACE, i && 0.02 + i * 0.03);
      P.heat = i ? r(1.5, 1.85) : 2.0; P.cool = i ? 3.0 : 3.5; P.gain = 1.1; P.fout = 1.0; P.erode = 0.45; P.soft = 0.97 * k; if (low) P.floor = f; core.emit();
    }
    column(x, y, z, f, k, 16, 0.03);
    // A crown of wet grit goes up with it.
    if (low) for (let i = 0; i < 5; i++) { frame(r(-0.7, 0.7), 1, r(-0.7, 0.7)); dustJet(x, f, z, r(2.4, 3.6) * k, r(1.3, 1.8) * k, SLATE, 0.85, r(0.8, 1.15)); }
    // Licks along the floor hide the straight line where the fireball meets it.
    for (let i = some(9), a0 = rng() * 6.28; i--;) { const a = a0 + i * 0.7; cx = Math.cos(a); cy = r(0.15, 0.5); cz = Math.sin(a); const L = stand(S.flame, x + cx * r(0.8, 2.2) * k, f - 0.035, z + cz * r(0.8, 2.2) * k, r(1.2, 2.0) * k, 1.1, r(0.45, 0.8), 0.3, SOOT, -1.2, r(0.02, 0.12)); L.heat = 1.90; L.cool = 1.25; L.gain = 1.06; L.fin = 0.10; L.soft = 0.46 * k; L.floor = f; core.emit(); }
    frame(0, 1, 0);
    for (let i = some(10); i--;) {
      cone(1);
      jetFlame(x + cx * 0.4 * k, y + cy * 0.4 * k, z + cz * 0.4 * k, cx, cy, cz, r(1.3, 2.6) * k, r(0.4, 0.8) * k, 1.7, r(0.035, 0.075));
    }
    // Trails: chunks on known arcs; their smoke is scheduled along the arc at spawn.
    frame(0, 1, 0);
    for (let i = some(8); i--;) {
      cone(0.85);
      const v = r(6, 12) * Math.sqrt(k), vx = cx * v, vy = cy * v + 1.5, vz = cz * v, D = debris.begin('stone');
      D.x = x; D.y = y; D.z = z; D.vx = vx; D.vy = vy; D.vz = vz; D.size = r(0.065, 0.15); D.floor = f; D.life = r(4, 7); D.spin = r(10, 24); D.r = D.g = D.b = 0.14; D.heat = i % 3 ? 0.42 : 1.13; D.cool = 1.9;
      debris.emit();
      const land = (vy + Math.sqrt(vy * vy + 19.6 * (y - f))) / 9.81;
      // The strip starts inside the fireball and ends at the chunk, so nothing hangs in the air by itself.
      ribbons.add(x, y, z, vx, vy, vz, 9.81, Math.min(land, 0.95), 0.025 * k, r(0.20, 0.34) * k, r(0.45, 0.62), 0.075, 0.8, r(1.3, 1.7), rng());
    }
    sparks(40, x, y, z, 1, 14, 36, 1.4, 1.8, 0.013, f); sparks(24, x, y, z, 1, 6, 14, 1.8, 1.6, 0.012, f);
    // Rubble that comes to rest and stays for a while.
    solid('stone', 26 * k, x, y, z, 1, 2.5, 8, 0.03, 0.19, ROCK, 14); solid('scrap', 5 * k, x, y, z, 1, 2, 7, 0.05, 0.14, [0.20, 0.17, 0.13], 14);
    chips(18 * k, x, y, z, 1, 5, 14, 0.010, 0.050, GRIT, 1.6);
    ember({ pos: p, count: 26, speed: 2.4, spread: 1.4 * k });
    if (low) decals.add(x, f, z, 0, 1, 0, 'scorch', r(3.4, 4.2) * k, 45, 0.95, 0.25);
  }

  /** The shock of a blast drives a skirt of wet dust out along the floor. */
  function skirt(x, z, f, k, n) {
    const m = some(n), turn = rng() * 6.2832;
    for (let i = 0; i < m; i++) {
      const a = turn + (i + r(-0.4, 0.4)) / m * 6.2832, c = Math.cos(a), d = Math.sin(a), v = r(8, 14) * k, P = at(core.begin(), x + c * 0.4 * k, f + r(0.12, 0.32) * k, z + d * 0.4 * k);
      P.vx = c * v; P.vz = d * v; P.vy = r(0, 0.6); P.drag = 3.6; P.turb = 0.25; roll(P); P.stretch = 1.6;
      P.s0 = 0.5 * k; P.s1 = r(1.3, 2.1) * k; P.grow = 3; P.life = r(1.1, 2.1); P.op = r(0.45, 0.72); P.r = SLATE[0]; P.g = SLATE[1]; P.b = SLATE[2];
      P.fin = 0.02; P.fout = 1.2; P.erode = 0.3; P.spin = r(-0.4, 0.4); P.soft = 0.5; P.floor = f; core.emit();
    }
  }
  /** Dust driven out along the ground in joined runs. It stays about knee high. */
  function groundDust(x, z, f, k, n, reach, op, shade = [0.26, 0.26, 0.255]) {
    const m = some(n), turn = rng() * 6.2832;
    for (let i = 0; i < m; i++) {
      const a = turn + (i + r(-0.3, 0.3)) / m * 6.2832; cx = Math.cos(a); cy = r(0.01, 0.05); cz = Math.sin(a);
      plume(S.roll, 5, x + cx * 0.3 * k, f + 0.12, z + cz * 0.3 * k, reach * r(0.6, 1.1) * k, 1.75 * k, r(0.9, 1.6), op, shade, 0, 5, 0.03);
    }
  }

  /** Something heavy meets the floor: shock, dust and stone, no flame. Kept low so whoever struck stays in plain sight. */
  function slam(x, y, z, f, k) {
    if (y - f < 1.6 * k) {
      ring(x, f + 0.06, z, 0, 1, 0, 0.6 * k, 7.5 * k, 0.26, 0.55, 0, [0.5, 0.49, 0.46]);
      groundDust(x, z, f, k, 14, 2.9, 0.85);
      decals.add(x, f, z, 0, 1, 0, 'crater', r(1.7, 2.1) * k, 45, 0.9, 0.25);
    }
    // Stone thrown in a low crown, mostly under waist height.
    frame(0, 1, 0);
    solid('stone', 24 * k, x, y, z, 0.95, 1.5, 4, 0.03, 0.17, ROCK, 6);
    solid('scrap', 5 * k, x, y, z, 0.95, 1.5, 4, 0.05, 0.14, [0.20, 0.17, 0.13], 6);
    chips(48 * k, x, y, z, 0.95, 2, 5, 0.010, 0.060, GRIT, 1.3);
    sparks(6, x, y, z, 0.95, 3, 8, 0.45, 1.0, 0.007, f);
    for (let i = 0; i < 4; i++) { cone(0.8); plume(S.roll, 4, x, f + 0.1, z, r(0.7, 1.1) * k, 0.8 * k, r(0.6, 0.9), 0.6, DUST, 0, 6, 0); }
  }

  /** A splash of slag or scalding air: a ring of short licks, sparks and embers. */
  function flare(x, y, z, f, k) {
    glow(x, y, z, 2.6 * k, 1.1, 0.07, 0.8);
    lights.flash(x, y + 0.9, z, FURNACE, 90 * k, 9 * k + 3, 0.05, 0.05);
    const n = some(9), turn = rng() * 6.2832;
    for (let i = 0; i < n; i++) {
      const a = turn + (i + r(-0.35, 0.35)) / n * 6.2832; cx = Math.cos(a); cy = r(0.10, 0.45); cz = Math.sin(a);
      jetFlame(x, y - 0.15 * k, z, cx, cy, cz, r(0.7, 1.5) * k, r(0.3, 0.5) * k, r(1.2, 1.5), r(0.06, 0.12));
      if (i % 3 === 0) plume(S.roll, 3, x, y - 0.1 * k, z, r(0.8, 1.3) * k, 0.7 * k, r(0.4, 0.7), 0.4, SOOT, 1.5, 6, 0.4);
    }
    frame(0, 1, 0);
    sparks(22 * k, x, y, z, 0.95, 4, 12, 0.8, 1.4, 0.009, f); molten(5 * k, x, y, z, 0.9, 2, 5, 0.04, 5);
    ember({ pos: _p(x, y, z), count: 12, speed: 1.8, spread: 0.4 * k });
    if (y - f < 1) decals.add(x, f, z, 0, 1, 0, 'scorch', 1.5 * k, 30, 0.7, 0.2);
  }

  function ember(o) {
    const p = o.pos, n = some(o.count || 8), v = o.speed || 1.2, w = o.spread || 0.15;
    frame(0, 1, 0);
    for (let i = n; i--;) {
      cone(0.9);
      const P = go(at(core.begin(), p.x + r(-w, w), p.y + r(0, w), p.z + r(-w, w)), v * r(0.4, 1.2)), s = r(0.008, 0.022);
      P.sprite = S.ember; P.mode = STREAK; P.stretch = 0.016; P.s0 = s; P.s1 = s * 0.4; P.life = r(1.2, 3.4); P.drag = 1.3; P.grav = -0.45; P.turb = r(0.3, 0.9); P.heat = r(0.8, 1.35); P.cool = 1.5;
      P.gain = 2; P.op = 0; P.fout = 0.7; P.soft = 0.03; core.emit();
    }
  }

  // ---- Kilnborn ------------------------------------------------------------------------------------------------

  function shatter(o) {
    const p = o.pos, d = o.dir, k = o.scale || 1, n = o.count || 16, v = o.power || 5, heat = o.heat === undefined ? 0.9 : o.heat;
    if (d) frame(d.x, d.y + 0.25, d.z); else frame(0, 1, 0);
    const spread = d ? 0.85 : 1, glaze = o.color === 'celadon' ? CELADON : CERAMIC;
    solid('shardA', n * 0.3, p.x, p.y, p.z, spread, v * 0.4, v, 0.12 * k, 0.24 * k, glaze, 7, heat);
    solid('shardB', n * 0.35, p.x, p.y, p.z, spread, v * 0.5, v * 1.3, 0.07 * k, 0.15 * k, glaze, 6, heat * 0.8);
    solid('shardC', n * 0.9, p.x, p.y, p.z, spread, v * 0.6, v * 1.6, 0.025 * k, 0.08 * k, glaze, 5, heat * 0.6);
    chips(n * 1.2, p.x, p.y, p.z, spread, v * 0.6, v * 1.8, 0.008, 0.028, [0.74, 0.71, 0.63], 1.2);
    // A single plate (few shards) must not hide whoever wore it: only a whole body coming apart raises a cloud.
    const body = Math.min(Math.max((n - 8) / 12, 0), 1);
    for (let i = body < 1 ? 1 : 4; i--;) { cone(0.85); plume(S.roll, 5, p.x, p.y, p.z, r(0.4, 0.8) * k, (0.35 + 0.65 * body) * k, r(0.6, 1.1), 0.12 + 0.18 * body, POWDER, 0, 6, 0); }
    if (heat > 0) { star(p.x, p.y, p.z, 0.4 * k, 1.1, 0.03, 1.5); sparks(10 * k, p.x, p.y, p.z, spread, 3, 9, 0.6, 1.15, 0.008); // Held off the surface along the blow, or the piece next to it bleaches white.
      lights.flash(p.x + nx * 0.45, p.y + ny * 0.45 + 0.2, p.z + nz * 0.45, FURNACE, (3 + 22 * body) * k, 5 + 2 * body, 0.02 + 0.08 * body, 0.025 + 0.18 * body); }
    // A whole body was a small kiln: its heart flares up through the powder before it goes out.
    if (heat > 0.6 && body > 0.2) {
      const w = Math.min(k, 1.6);
      for (let i = 0; i < 3; i++) {
        frame(0, 1, 0); cone(0.9); const P = stand(i & 1 ? S.blastB : S.blast, p.x - cx * 0.2 * w, p.y - cy * 0.2 * w, p.z - cz * 0.2 * w, r(0.75, 1.0) * w, r(0.9, 1.05), r(0.40, 0.55), 0.4, SOOT, BLAST_PACE, i * 0.02);
        P.heat = r(1.7, 2.0); P.cool = 1.7; P.gain = 1.1; P.erode = 0.6; P.soft = 0.2; core.emit();
      }
      frame(0, 1, 0); molten(6, p.x, p.y, p.z, 0.9, 1.5, 4.5, 0.035, 5);
      lights.flash(p.x, p.y + 0.5, p.z, AMBER, 30 * w, 7, 0.12, 0.26, 0, 0.2);
    }
  }

  function coreBurst(p, o) {
    const k = (o && o.scale) || 1, f = floorAt(p.x, p.z);
    frame(0, 1, 0);
    glow(p.x, p.y, p.z, 4.2 * k, 1.35, 0.07, 1.1); star(p.x, p.y, p.z, 1.7 * k, 1.7, 0.045, 2.2);
    lights.flash(p.x, p.y + 0.7, p.z, 0xff9040, 170 * k, 12 * k, 0.05, 0.10); lights.flash(p.x, p.y + 0.4, p.z, FURNACE, 42 * k, 9 * k, 0.16, 0.30, 0, 0.2, 0.3);
    for (let i = some(6); i--;) { cone(1); jetFlame(p.x, p.y, p.z, cx, cy, cz, r(0.8, 1.5) * k, r(0.3, 0.5) * k, 1.6, r(0.05, 0.10)); }
    // One fireball: simulated blasts that all start in the core and open away from each other, so no foot and no flat side shows.
    for (let i = 0, turn = rng() * 6.2832; i < 4; i++) {
      const a = turn + i * 2.4, up = [0.75, 0.25, -0.45, 1.6][i]; cx = Math.cos(a); cy = up; cz = Math.sin(a); const l = Math.hypot(cx, cy, cz); cx /= l; cy /= l; cz /= l;
      const P = stand(i & 1 ? S.blastB : S.blast, p.x - cx * 0.42 * k, p.y - cy * 0.42 * k, p.z - cz * 0.42 * k, r(2.2, 2.9) * k, r(0.9, 1.05), r(0.85, 1.15) * Math.sqrt(k), 1, SOOT, BLAST_PACE, i * 0.012);
      P.heat = r(1.7, 2.0); P.cool = 2.8; P.gain = 1.1; P.erode = 0.5; P.soft = 0.3 * k; core.emit();
    }
    // A Bellows or anything larger goes up like a flask; a small core only coughs, so a close kill does not blind the player.
    const big = Math.min(Math.max((k - 0.72) / 0.18, 0), 1);
    column(p.x, p.y - 0.3 * k, p.z, f, Math.min((0.55 + 0.45 * big) * k, 1.5), 8 + 14 * big, 0.16, 1.15);
    frame(0, 1, 0);
    for (let i = 0; i < 6; i++) { cone(1); if (i & 1) cy *= -0.4; plume(S.roll, 4, p.x, p.y, p.z, r(0.9, 1.5) * k, 0.6 * k, r(0.7, 1.2), 0.7, SOOT, 2.0, 6, 0.9); }
    frame(0, 1, 0);
    molten(13 * k, p.x, p.y, p.z, 0.95, 2.5, 6.5, 0.06, 6);
    // A furnace on legs does not go out, it ruptures: a third of a second of open flame, and its charge runs out on the floor.
    if (big > 0.5) {
      cx = r(-0.4, 0.4); cy = 1; cz = r(-0.4, 0.4); chest.x = cx; chest.y = cy; chest.z = cz; jets.burst(p, chest, 0.32);
      lights.flash(p.x, p.y + 1.6, p.z, 0xff9a48, 120 * k, 14 * k, 0.30, 0.30, 0, 0.3, 0.3);
      if (p.y - f < 2.5) { feedPool(p.x, f + 0.01, p.z, 1.5 * k, 9, 0.12, 1.2); feedPool(p.x + r(0.7, 1) * k, f + 0.01, p.z + r(-0.8, 0.8) * k, 0.8 * k, 8, 0.3, 1.15); }
    }
    sparks(34 * k, p.x, p.y, p.z, 1, 4, 14, 1.1, 1.5, 0.009, f);
    ember({ pos: p, count: 16, speed: 1.8, spread: 0.3 });
    if (p.y - f < 2.2) decals.add(p.x, f, p.z, 0, 1, 0, 'scorch', 1.7 * k, 35, 0.8, 0.2);
  }

  // ---- player actions ------------------------------------------------------------------------------------------

  /** The splitter wedge going home: a hammer of steam, then ceramic and slag thrown out along the blow. */
  function melee(o) {
    const p = o.pos, d = o.dir;
    frame(d.x, d.y, d.z);
    const dx = nx, dy = ny, dz = nz, sx = bx, sy = by, sz = bz;
    star(p.x, p.y, p.z, 0.75, 1.6, 0.036, 2.2); glow(p.x, p.y, p.z, 1.8, 0.95, 0.06, 0.7);
    // Two flat sheets of sparks leave either side of the wedge.
    for (let s = -1; s <= 1; s += 2) {
      jetFlame(p.x, p.y, p.z, sx * s - dx * 0.35, sy * s - dy * 0.35 + 0.15, sz * s - dz * 0.35, r(0.8, 1.2), 0.24, 1.5, 0.06);
      frame(sx * s - dx * 0.3, sy * s - dy * 0.3 + 0.25, sz * s - dz * 0.3); sparks(26, p.x, p.y, p.z, 0.45, 5, 18, 0.8, 1.8, 0.010);
      for (let i = some(6); i--;) { cone(0.7); puff(S.roll, p.x, p.y, p.z, r(0.4, 5.5), 0.16, r(0.5, 1.05), r(0.4, 0.9), 0.34, [0.40, 0.40, 0.39], 6, 0.4); }
    }
    frame(dx, dy + 0.3, dz);
    solid('shardA', 3, p.x, p.y, p.z, 0.7, 3, 7, 0.10, 0.2, CERAMIC, 7, 1.0); solid('shardC', 9, p.x, p.y, p.z, 0.8, 3, 9, 0.03, 0.09, CERAMIC, 5, 0.8);
    chips(14, p.x, p.y, p.z, 0.8, 4, 10, 0.008, 0.026, [0.74, 0.71, 0.63], 1.1);
    molten(5, p.x, p.y, p.z, 0.7, 2, 6, 0.04, 5);
    lights.flash(p.x - dx * 0.3, p.y + 0.2, p.z - dz * 0.3, AMBER, 34, 7, 0.025, 0.02);
  }

  /** The gun has gone cold: the louvres breathe out one last small cloud. */
  function ventCold(o) {
    const p = o.pos;
    frame(0, 1, 0);
    for (let i = 0; i < 4; i++) { cone(0.7); puff(S.roll, p.x, p.y, p.z, r(0.5, 1.1), 0.06, r(0.28, 0.45), r(0.7, 1.1), 0.26, STEAM, 4, 0.5); }
    drops(4, p.x, p.y, p.z, 0.8, 0.5, 1.4, 0.007, 0.6);
  }
  /** A great weight comes down at p: dust rolls out low over the floor, chips jump, and a wide stamp cracks the paving. */
  function stamp(p, o) {
    const R = (o && o.radius) || 3, s = Math.min(Math.max((o && o.strength) ?? 1, 0), 1), x = p.x, z = p.z, f = floorAt(x, z), wide = R > 1, k = Math.sqrt(R / 3.5) * (0.6 + 0.4 * s), far = Math.sqrt(farness(x, f, z));
    frame(0, 1, 0);
    if (puddleAt(p) > 0) { splash(x, f, z, (0.5 + 0.5 * R) * s, 0.42, 0.9, CROWN); drops(40 * k, x, f + 0.03, z, 0.85, 1.5, 5, 0.016, 0.9); for (let i = 0; i < 2; i++) ripple(x, f, z, (0.8 + 0.9 * R) * s, 1.1, 0.14 * i, 0.5); if (!wide) return; }
    const m = some(wide ? 11 : 7), turn = rng() * 6.2832, len = (wide ? 0.35 + 0.42 * R : 0.70 + 0.7 * R) * (wide ? 1 : far);
    for (let i = 0; i < m; i++) {
      const a = turn + (i + r(-0.3, 0.3)) / m * 6.2832, c = Math.cos(a), d = Math.sin(a);
      frame(c, wide ? 0.16 : 0.55, d); dustJet(x + c * 0.28 * R, f + 0.04, z + d * 0.28 * R, len * r(0.85, 1.2), len * r(0.75, 0.95), wide ? PAVING : TRODDEN, (wide ? 2.4 : 3.4) * (0.4 + 0.6 * s), wide ? r(1.1, 1.7) : r(0.8, 1.1));
    }
    if (wide) { ring(x, f + 0.06, z, 0, 1, 0, 0.3 * R, 1.9 * R, 0.24, 0.45 * s, 0, [0.5, 0.49, 0.46]); groundDust(x, z, f, R / 3.5, 10, 2.8, 0.9 * s); decals.add(x, f, z, 0, 1, 0, 'cracks', R * r(1.25, 1.45), 45, 1, 0.25); }
    else groundDust(x, z, f, 0.5 * far, 7, 1.5, 0.55 * (0.4 + 0.6 * s), TRODDEN);
    frame(0, 1, 0);
    solid('stone', 22 * k, x, f + 0.05, z, 0.9, 1.5, 4.5, 0.03 * far, 0.14 * k * far, ROCK, 10); chips(44 * k, x, f + 0.05, z, 0.9, 1.5, 5, 0.008, 0.045, GRIT, 1.2);
  }
  function footstep(p, o) {
    const k = (o && o.strength) || 1;
    frame(0, 1, 0);
    if (o && o.dry) { cone(0.8); puff(S.roll, p.x, p.y + 0.03, p.z, 0.5, 0.1, 0.42 * k, 0.7, 0.2, DUST, 4, 0); return; }
    // On stone that is only wet, a boot lifts a little spray; in a puddle it slaps the water apart.
    if (puddleAt(p) <= 0) { drops(6 * k, p.x, p.y + 0.02, p.z, 0.85, 0.7, 2.0, 0.008, 0.4); return; }
    for (let i = 0; i < 2; i++) splash(p.x + r(-0.07, 0.07), p.y, p.z + r(-0.09, 0.09), r(0.26, 0.38) * k, r(0.24, 0.32), 0.75, i ? BURST : SLAP);
    drops(10 * k, p.x, p.y + 0.02, p.z, 0.85, 0.9, 2.8, 0.010, 0.5);
    ripple(p.x, p.y, p.z, 0.5 * k, 0.55); ripple(p.x, p.y, p.z, 0.36 * k, 0.7, 0.1);
  }

  const FOAM = [0.47, 0.545, 0.575];
  /** One heavy drop on its own arc. It is thrown from below the floor, so it needs no floor of its own. */
  function spray(x, y, z, vx, vy, vz, delay, s, more) {
    const P = at(core.begin(), x, y, z);
    P.vx = vx; P.vy = vy; P.vz = vz; P.grav = 9.8; P.drag = 0.15; P.sprite = S.drop; P.variant = (rng() * 2) | 0; P.mode = STREAK; P.stretch = r(0.015, 0.04);
    P.s0 = s + more * rng() ** 2; P.s1 = P.s0 * 0.7; P.life = vy / 4.9 * r(0.9, 1.1); P.fout = 0.3; P.soft = 0.03; P.delay = delay; P.r = P.g = P.b = 2.0; core.emit();
  }
  /** One wave against the sea wall. p is on the outer face at the height of the water, d points inland, R is half the width. */
  function breaker(p, d, R) {
    const px = -d.z, pz = d.x, k = Math.sqrt(R / 4) * r(0.85, 1.15), run = 1.2, way = rng() < 0.5 ? -1 : 1, high = r(-0.35, 0.35);
    // Most waves are spent low; one in seven comes over at full height.
    const force = rng() < 0.15 ? 1.08 : r(0.80, 0.93);
    water.breaker(p, d, R, force, way, high);
    /** Where along the gap the crest is at share h of its run, when, and how high it throws there. Half the run strikes at once. */
    const crest = (h) => { const w = (h * 2 - 1) * way; return { w: w * R * 0.92, t: Math.max(h - 0.5, 0) * run + r(0, 0.12), tall: k * Math.max(1 - 0.75 * (w * 0.9 - high) ** 2, 0.25) }; };
    // First a low, ragged curtain along the edge: torn lumps thrown up side by side, none of them much higher than the next.
    for (let n = some(38), i = 0; i < n; i++) {
      const c = crest((i + rng()) / n), up = r(7.6, 9.3) * Math.max(force, 0.92), lean = r(-0.35, 0.35), out = r(-0.05, 0.22), tint = r(0.55, 1.0), P = at(core.begin(), p.x + px * c.w, p.y, p.z + pz * c.w);
      P.vx = (px * lean + d.x * out) * up; P.vy = up; P.vz = (pz * lean + d.z * out) * up; P.grav = 9.8; P.drag = 0.1; P.turb = 0.1; P.stretch = r(1.2, 2.2); roll(P);
      P.s1 = r(1.3, 2.3) * k; P.s0 = P.s1 * 0.45; P.grow = 2.5; P.life = up / 9.8 * r(1.5, 1.9); P.op = r(0.115, 0.23); P.fin = 0.02; P.fout = 1.4; P.erode = 0.14; P.soft = 0.3; P.spin = r(-0.6, 0.6);
      P.delay = c.t; P.r = FOAM[0] * tint; P.g = FOAM[1] * tint; P.b = FOAM[2] * tint;
      const { vx, vy, vz, delay } = P; core.emit();
      for (let m = 0; m < 3; m++) spray(p.x + px * c.w, p.y, p.z + pz * c.w, vx + r(-1.2, 1.2), vy * r(0.95, 1.15), vz + r(-0.8, 0.8), delay, 0.012, 0.026);
    }
    // Then fingers of broken water climb out of it. All lumps of one finger leave together at different speeds, so it is drawn out as it climbs,
    // comes apart at the top and falls back on its own arc. Nothing in it floats.
    for (let n = some(12), i = 0; i < n; i++) {
      const c = crest((i + rng()) / n), late = r(0.10, 0.38), lean = r(-0.24, 0.24), out = r(-0.02, 0.24), top = r(9, 12) * Math.sqrt(c.tall) * force, fat = r(0.7, 1.3) * k, dim = r(0.45, 1.0);
      for (let j = 0; j < 13; j++) {
        const q = (j + rng()) / 13, up = top * (0.30 + 0.70 * q), P = at(core.begin(), p.x + px * (c.w + r(-0.2, 0.2)), p.y, p.z + pz * (c.w + r(-0.2, 0.2))), tint = dim * r(0.8, 1.15);
        P.vx = (px * lean + d.x * out) * up + r(-0.25, 0.25); P.vy = up; P.vz = (pz * lean + d.z * out) * up + r(-0.25, 0.25); P.grav = 9.8; P.drag = 0.12; P.turb = 0.05; P.stretch = 3.2; roll(P);
        P.s1 = fat * r(1.3, 2.3) * (1.15 - 0.25 * q); P.s0 = P.s1 * 0.28; P.grow = 1.8; P.life = up / 9.8 * r(1.6, 2.0) + 0.1; P.op = r(0.13, 0.26) * (1 - 0.35 * q); P.fin = 0.02; P.fout = 1.5; P.erode = 0.10; P.soft = 0.25; P.spin = r(-0.4, 0.4);
        P.delay = c.t + late + 0.1 * (1 - q); P.r = FOAM[0] * tint; P.g = FOAM[1] * tint; P.b = FOAM[2] * tint;
        const { vx, vy, vz, delay } = P; core.emit();
        // Fine drops ride with every lump and outlast it: they are what is left at the top of the arc.
        for (let m = 0; m < 3; m++) spray(p.x + px * c.w, p.y, p.z + pz * c.w, vx + r(-0.7, 0.7), vy * r(0.92, 1.12), vz + r(-0.7, 0.7), delay, 0.012, 0.026);
      }
    }
    // Some drops fly farther than the white water, over the edge and on to the slabs.
    for (let n = some(90); n--;) { const c = crest(rng()), out = r(0, 4.2); spray(p.x + px * c.w, p.y, p.z + pz * c.w, px * r(-1.8, 1.8) + d.x * out, r(7.5, 13) * Math.sqrt(c.tall) * force, pz * r(-1.8, 1.8) + d.z * out, c.t + r(0, 0.15), 0.018, 0.05); }
    // What came over the edge lands.
    for (let n = some(16), i = 0; i < n; i++) {
      const c = crest(rng()), a = r(0.5, 4.2), x = p.x + px * c.w + d.x * a, z = p.z + pz * c.w + d.z * a, f = floorAt(x, z), late = c.t + r(1.5, 2.2);
      splash(x, f, z, r(0.16, 0.42), r(0.24, 0.36), 0.8, (rng() * 4) | 0, late); if (i & 1) ripple(x, f, z, r(0.5, 1.2), 1.0, late);
    }
    // Mist hangs over the wall and drifts in with the wind, thin enough to be seen only where light comes through it.
    for (let n = some(10), i = 0; i < n; i++) {
      const c = crest(rng()), s = r(4.2, 6.5) * k, P = at(core.begin(), p.x + px * c.w, r(0.6, 2.6) * k, p.z + pz * c.w);
      P.vx = d.x * r(0.7, 1.5) + WIND[0]; P.vy = r(0.1, 0.5); P.vz = d.z * r(0.7, 1.5) + WIND[1]; P.drag = 0.12; P.turb = 0.5; P.stretch = 1.3; roll(P); P.s0 = s * 0.4; P.s1 = s; P.grow = 1.6;
      P.life = r(4.5, 7); P.op = r(0.016, 0.030); P.fin = 0.3; P.fout = 1.2; P.erode = 0.012; P.soft = 1.2; P.spin = r(-0.08, 0.08); P.delay = c.t + r(0.9, 1.7); P.r = FOAM[0]; P.g = FOAM[1]; P.b = FOAM[2]; core.emit();
    }
  }

  /** `dir` points into the arena. */
  function spawn(o) {
    const p = o.pos, d = o.dir, f = floorAt(p.x, p.z), y = Math.max(p.y, f);
    if (o.kind === 'gantry') {
      // Something heavy has dropped: rust knocked loose above, then the landing.
      const top = (o.from && o.from.y) || y + 6;
      frame(0, -1, 0); chips(16, p.x, top, p.z, 0.6, 0.5, 3, 0.01, 0.035, [0.30, 0.17, 0.10], 1.8); sparks(10, p.x, top, p.z, 0.7, 1, 5, 1.1, 1.1, 0.007, f);
      frame(0, 1, 0); star(p.x, y + 0.1, p.z, 0.7, 0.9, 0.03);
      groundDust(p.x, p.z, y, 0.7, 8, 2.6, 0.36);
      splash(p.x, y, p.z, 1.5, 0.42, 0.85, CROWN); for (let i = 0; i < 3; i++) { cone(0.98); splash(p.x + cx * 0.9, y, p.z + cz * 0.9, r(0.12, 0.5), r(0.24, 0.42)); }
      drops(20, p.x, y + 0.1, p.z, 0.9, 2.5, 6, 0.016); sparks(16, p.x, y + 0.05, p.z, 0.95, 4, 10, 0.6, 1.15); solid('stone', 7, p.x, y + 0.05, p.z, 0.8, 2, 5, 0.03, 0.07, [0.18, 0.185, 0.19], 5);
      ring(p.x, y + 0.08, p.z, 0, 1, 0, 0.4, 3.4, 0.24, 0.35, 0, [0.6, 0.6, 0.58]); decals.add(p.x, y, p.z, 0, 1, 0, 'crater', 1.3, 45, 0.9, 0.2);
      return;
    }
    frame(d.x, 0.15, d.z);
    const dx = nx, dz = nz, sx = -dz, sz = dx;
    if (o.kind === 'kiln') {
      lights.flash(p.x + dx * 0.6, y + 1.5, p.z + dz * 0.6, FURNACE, 150, 13, 0.35, 0.20, 0, 0.3);
      glow(p.x, y + 1.5, p.z, 4.5, 0.75, 0.35, 0.5);
      for (let i = some(24); i--;) {
        cone(0.38);
        const w = r(-1.1, 1.1), P = go(at(core.begin(), p.x + dx * 0.8 + sx * w, y + r(0.4, 2.4), p.z + dz * 0.8 + sz * w), r(3, 8));
        P.sprite = S.roll; P.cycles = ROLL_PACE; P.s0 = 0.7; P.s1 = r(1.2, 2.2); P.grow = 4; P.life = r(0.8, 1.7); P.delay = r(0, 0.22); P.drag = 3; P.grav = -2; P.turb = 0.35; P.heat = r(1.4, 1.9); P.cool = P.life * 3.6; P.gain = 1.2;
        P.op = 1; P.fin = 0.05; P.fout = 1.2; P.erode = 0.3; P.soft = 0.3; P.spin = r(-0.4, 0.4); P.r = SOOT[0]; P.g = SOOT[1]; P.b = SOOT[2]; core.emit();
      }
      frame(dx, 0.35, dz); sparks(28, p.x, y + 1.2, p.z, 0.6, 4, 12, 1.2, 1.4, 0.009, f); ember({ pos: _p(p.x + dx, y + 1, p.z + dz), count: 26, speed: 2.4, spread: 1 });
      return;
    }
    // Sluice: one wall of water that lands, runs out over the floor and breaks into drops, with spray where it strikes.
    surges.add(p.x, y, p.z, dx, dz, { half: 1.45, lip: 1.9, out: 6.4, up: 0.7, floor: f, flow: 0.75, oldest: 1.25, seed: rng() });
    frame(dx, 0.35, dz); drops(46, p.x + dx * 0.5, y + 1.2, p.z + dz * 0.5, 0.55, 3, 9, 0.020, 1.2);
    for (let i = some(5); i--;) {
      // Thrown up where the sheet meets the floor, a quarter of a second after it leaves the gate.
      const w = r(-1.3, 1.3), a = r(1.6, 2.8), x = p.x + dx * a + sx * w, z = p.z + dz * a + sz * w, t = r(0.35, 0.8);
      splash(x, floorAt(x, z), z, r(0.4, 0.8), r(0.3, 0.45), 0.7, BURST, t); ripple(x, floorAt(x, z), z, r(0.9, 1.8), r(0.8, 1.3), t);
    }
    // A cool breath of mist, ankle high and wide, that spreads and thins.
    for (let i = some(5); i--;) { frame(dx, 0.01, dz); cone(0.55); cy = 0.01; const w = r(-1.4, 1.4); plume(S.roll, 5, p.x + sx * w + dx * 0.8, f + 0.12, p.z + sz * w + dz * 0.8, r(2.6, 4.6), 1.3, r(1.6, 2.6), 0.15, [0.40, 0.47, 0.49], 0, 2.2, -0.03, r(0.2, 0.7)); }
  }
  const _t = { x: 0, y: 0, z: 0 };
  const _p = (x, y, z) => { _t.x = x; _t.y = y; _t.z = z; return _t; };

  // ---- continuous sources: one small step each, called by the emitter pool ----------------------------------------

  const STREAMS = {
    /** Bellows gout. The cone itself is a volume (jet.js); sprites only add what it leaves on the floor and off its tip. */
    gout: {
      rate: 46, light: [FURNACE, 105, 15, 3.0],
      hold(e) { e.jet = jets.hold(e, e.pos, e.dir); },
      emit(e, i) {
        const p = e.pos, d = e.dir, j = e.jet;
        if (!j) return;
        const out = Math.min(j.run.y, j.run.z), f = floorAt(p.x + d.x * out * 0.6, p.z + d.z * out * 0.6);
        // Where the underside of the cone reaches the floor, fire runs over the wet stone and licks up.
        const s = r(0.25, 1) * out, half = 0.10 + 0.20 * s, h = p.y + d.y * s - f;
        if (i % 2 === 0 && s > 1.2 && h < half * 1.15 + 0.25) {
          // Every other lick stands on the edge of the cone, so the ground it covers can be read from any side.
          const w = (i % 4 === 0 ? r(0.85, 1.05) * (rng() < 0.5 ? -1 : 1) : r(-0.8, 0.8)) * half; cx = d.x * 0.7; cy = 0.75; cz = d.z * 0.7;
          const L = stand(S.flame, p.x + d.x * s - d.z * w, f - 0.05, p.z + d.z * s + d.x * w, r(0.5, 0.95), 1.15, r(0.35, 0.6), 0.25, SOOT, -1.3);
          L.heat = 1.75; L.cool = 1.3; L.gain = 1.15; L.fin = 0.2; L.soft = 0.2; core.emit();
        }
        if (i % 6 === 0) { frame(d.x, d.y, d.z); sparks(1, p.x + d.x * 0.5, p.y + d.y * 0.5, p.z + d.z * 0.5, 0.25, 8, 17, 0.9, 1.4, 0.009); }
        // While it plays on her, licks stand on her armour, mostly on the struck side.
        const b = jets.body;
        chest.x = b.x; chest.y = b.y + b.w * 0.6; chest.z = b.z;
        if (b.w && i % 3 === 0 && j.touches(chest, 0.3)) {
          const a = Math.atan2(-d.z, -d.x) + r(-1.9, 1.9), up = r(0.15, 0.85) * b.w; cx = d.x * 0.55 + Math.cos(a) * 0.25; cy = 0.8; cz = d.z * 0.55 + Math.sin(a) * 0.25;
          const L = stand(S.flame, b.x + Math.cos(a) * 0.27, b.y + up, b.z + Math.sin(a) * 0.27, r(0.30, 0.55), 1.2, r(0.22, 0.38), 0.25, SOOT, -1.3);
          L.heat = 1.9; L.cool = 1.2; L.gain = 1.2; L.fin = 0.15; L.soft = 0.06; core.emit();
        }
        // Smoke belongs to the tip alone: it rolls up where the fire runs out.
        if (i % 5 === 0 && out > j.run.z * 0.8) { frame(d.x * 0.4, 1, d.z * 0.4); cone(0.4); const t = out * r(0.82, 1.0); puff(S.roll, p.x + d.x * t, p.y + d.y * t + 0.7, p.z + d.z * t, r(0.8, 1.8), 1.0, r(1.9, 2.7), r(1.1, 1.8), 0.55, SOOT, 1.6, 1.1, 0, 0.25); }
      },
    },
    /** An ember flask in flight and on the floor: move pos every frame, release() at the burst. */
    flask: {
      rate: 90, light: [FURNACE, 15, 5, 0],
      hold(e) {
        // The hot band, redrawn each frame along the way it came, so it reads as a short burning streak at any speed.
        const q = e.last, p = e.pos, G = at(core.begin(), p.x, p.y, p.z), pulse = 0.85 + 0.15 * Math.sin(core.now * 31);
        G.sprite = S.glow; G.s0 = G.s1 = 0.42 * pulse; G.life = 0.03; G.heat = 1.25; G.op = 0; G.gain = 0.9; G.fout = 0; G.soft = 0.1; core.emit();
        if (q.distanceToSquared(p) < 1e-5) return;
        const B = at(core.begin(), p.x, p.y, p.z), dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z, l = Math.hypot(dx, dy, dz);
        B.vx = -dx / l; B.vy = -dy / l; B.vz = -dz / l; B.mode = AXIS; B.sprite = S.tracer; B.s0 = B.s1 = 0.13; B.stretch = 4; B.life = 0.03; B.heat = 1.35; B.op = 0; B.gain = 1.6; B.fout = 0; B.soft = 0.03; core.emit();
      },
      emit(e, i) {
        // Anywhere on the stretch flown since the last frame, so the trail has no beads.
        const p = e.pos, q = e.last, w = rng(), x = p.x + (q.x - p.x) * w, y = p.y + (q.y - p.y) * w, z = p.z + (q.z - p.z) * w, flying = q.distanceToSquared(p) > 1e-4;
        frame(0, 1, 0);
        if (i % 3 === 0) sparks(1, x, y, z, 1, 0.6, 2.4, 0.7, 1.5, 0.007);
        if (!flying && i % 3) return;
        const P = at(core.begin(), x, y, z);
        P.vx = WIND[0] * 0.3 + r(-0.12, 0.12); P.vy = r(0.05, 0.3); P.vz = WIND[1] * 0.3 + r(-0.12, 0.12); roll(P); P.s0 = 0.07; P.s1 = r(0.22, 0.34); P.grow = 1.6; P.life = r(0.6, 1.1);
        P.op = 0.34; P.r = P.g = P.b = 0.16; P.fin = 0.05; P.fout = 1; P.erode = 0.2; P.turb = 0.12; P.spin = r(-1, 1); P.soft = 0.05; core.emit();
      },
    },
    /** The light of a clot of slag in flight; the clot itself belongs to whoever threw it. At most two lobs hold a light. */
    lob: {
      rate: 0, light: [FURNACE, 60, 7, 0],
      hold(e, all) {
        let lit = 0, near = 1; e.dark = false;
        for (const o of all) if (o !== e && o.used && o.kind === 'lob' && o.level > 0) {
          if (o.slot) lit++;
          if (o.pos.distanceToSquared(e.pos) < 4) { near++; if (o.slot && !e.slot) e.dark = true; }
        }
        if (!e.slot && lit >= 2) e.dark = true;
        // A tight volley shares one light, stronger for every clot in it.
        e.boost = (e.radius / 0.24) * Math.min(1 + 0.3 * (near - 1), 1.8);
      },
      emit() {},
    },
    /** A boss's pour: the stream is a body of its own (pour.js); this feeds the pool under it and throws the splash. */
    pour: {
      rate: 16, light: [FURNACE, 75, 9, 0],
      hold(e) { e.pour = pours.hold(e, e.pos, e.dir, e.level, e.radius * 2); },
      emit(e, i) {
        const q = e.pour;
        if (!q) return;
        const { x, y, z } = q.land;
        // Until it lands there is only a dim scorch where it will strike.
        if (!q.landed) { if (!q.marked) { q.marked = true; decals.add(x, y, z, 0, 1, 0, 'scorch', 1.5, 12, 0.7, 0.2); } return; }
        if (i % 4 === 0) feedPool(x + r(-0.1, 0.1), y, z + r(-0.1, 0.1), r(0.7, 0.95), 7, 0, 1.15);
        rimSteam(x, y, z, 1.1, 1, 0, 0.06);
        frame(0, 1, 0);
        if (i % 2 === 0) { sparks(2, x, y + 0.05, z, 0.9, 1.5, 4.5, 0.6, 1.3, 0.007, y); molten(1, x, y + 0.08, z, 0.8, 1.0, 2.4, r(0.014, 0.04), 3); }
        // Thin strings part from the lip and fall beside the stream.
        if (i % 3 === 0) { frame(e.dir.x, 0.1, e.dir.z); molten(1, e.pos.x + r(-1, 1) * e.radius, e.pos.y, e.pos.z + r(-1, 1) * e.radius, 0.3, 0.7, 1.3, r(0.012, 0.03), 5); }
      },
    },
    /** Pressurised steam vent. */
    steam: {
      rate: 38,
      emit(e, i) {
        const p = e.pos, k = e.level; frame(e.dir.x, e.dir.y, e.dir.z);
        // The jet itself is one looping clip, handed over before it ends; loose clouds drift off its tip.
        if (i % 12 === 0) { cone(0.02); const J = stand(S.jet, p.x, p.y, p.z, 2.4 * k, 1.15, 1.5, 0.75, STEAM, -1.5 / 0.5); J.phase = (core.now / 0.5) % 1; J.fin = 0.35; J.fout = 0.6; core.emit(); }
        if (i % 4 === 0) { cone(0.10); const Q = go(at(core.begin(), p.x + cx * 0.9 * k, p.y + cy * 0.9 * k, p.z + cz * 0.9 * k), r(1.5, 2.4) * k); roll(Q); Q.s0 = 0.55 * k; Q.s1 = r(1.5, 2.3) * k; Q.grow = 1.8; Q.life = r(1.3, 2.0); Q.op = r(0.06, 0.11); Q.drag = 1.6; Q.grav = -0.5; Q.turb = 0.3 * k; Q.stretch = 1.8; Q.fin = 0.25; Q.fout = 1.3; Q.erode = 0.07; Q.soft = 0.5; Q.spin = r(-0.4, 0.4); Q.r = STEAM[0]; Q.g = STEAM[1]; Q.b = STEAM[2]; core.emit(); }
      },
    },
    /**
     * A held vent. dir is where the gun points and level the heat left, 0..1. Two low jets fork round the line of aim and
     * break up 2 m out, which is as far as the steam bites; the middle stays open for the reticle.
     */
    vent: {
      rate: 120, light: [AMBER, 0.63, 1.4, -0.22],
      emit(e, i) {
        const p = e.pos, k = Math.min(e.level, 1), s = i & 1 ? 1 : -1;
        const surge = 0.70 + 0.19 * Math.sin(core.now * 34 + s) + 0.11 * Math.sin(core.now * 18.3);
        const reach = (1.44 + 0.72 * k) * (0.68 + 0.46 * surge), thick = (0.38 + 0.62 * k) * e.ramp;
        frame(e.dir.x, e.dir.y, e.dir.z);
        // Separate exhaust ports flank the bore. Clear steam becomes visible just downstream.
        const x = p.x + bx * s * 0.056, y = p.y + by * s * 0.056, z = p.z + bz * s * 0.056;
        const dx = nx + bx * s * 0.62 - ax * 0.20, dy = ny + by * s * 0.62 - ay * 0.20, dz = nz + bz * s * 0.62 - az * 0.20;
        frame(dx, dy, dz);
        // The nozzle flows continuously. Pair the two outlets even during pressure troughs.
        if (i % 8 < 2) {
          cx = nx; cy = ny; cz = nz;
          const J = stand(S.jet, x, y, z, 1.15, reach * 1.38 / 1.15, 0.18, 0.56 * thick * surge, STEAM, -0.18 / 0.36);
          J.phase = (core.now / 0.36) % 1; J.fin = 0.13; J.fout = 0.85; J.soft = 0.08;
          J.r = 0.63; J.g = 0.72; J.b = 0.77; core.emit();
        }
        // Fast, narrow parcels join the root to a slower rolling outer layer. Only the latter rises.
        const inner = i % 4 < 2;
        cone(inner ? 0.052 : 0.137);
        // Vapour entrains air at the outside of each stream and rolls upward as it slows.
        // Neighbouring exhaust parcels roll together. The shear layer at each
        // port peels off on its own pressure cycle as the central jet slows.
        const curl = 0.5 + 0.5 * Math.sin(core.now * (21.5 + 2 * s) + 1.6 * s);
        if (!inner) {
          const lift = 0.024 + 0.29 * curl, side = s * (0.24 - 0.39 * curl);
          cx += ax * lift + bx * side; cy += ay * lift + by * side; cz += az * lift + bz * side;
        }
        const P = roll(go(at(core.begin(), x, y, z), inner ? reach * 6.5 : reach * r(3.6, 6.0)));
        P.life = inner ? 0.18 : r(0.32, 0.52);
        P.stretch = inner ? 4.0 : 1.5 + 0.72 * curl; P.s0 = inner ? 0.068 : 0.105;
        P.s1 = inner ? 0.35 : r(0.65, 0.97); P.grow = inner ? 1.1 : 1.8;
        P.drag = inner ? 3.7 : 4.15 + 1.56 * curl; P.grav = inner ? -0.2 : -3.75 - 2.25 * curl;
        P.turb = inner ? 0.034 : 0.19; P.delay = -rng() * 0.012;
        P.floor = floorAt(x, z) + 0.10;
        P.op = thick * (inner ? 0.56 * surge : 0.28 * surge); P.fin = inner ? 0.09 : 0.08;
        P.fout = 1.4; P.erode = inner ? 0.12 : 0.24; P.spin = s * r(0.4, 2.5); P.soft = 0.11;
        P.r = 0.73; P.g = 0.80; P.b = 0.86; core.emit();
        if (i % 6 < 2) {
          // Condensation becomes visible just beyond the mouth of the vent.
          cone(0.10);
          const C = roll(go(at(core.begin(), x + cx * 0.065, y + cy * 0.065, z + cz * 0.065), 4.3));
          C.s0 = 0.071; C.s1 = 0.31; C.stretch = 3.1; C.grow = 1.8;
          C.life = 0.12; C.fout = 0.7; C.op = 0.56 * thick * surge; C.erode = 0.16; C.soft = 0.06;
          C.r = 0.77; C.g = 0.86; C.b = 0.91; core.emit();
          // Small pressure changes send waves of vapour out through the cooler edges.
          cone(0.16);
          const mist = roll(go(at(core.begin(), x, y, z), reach * (3.2 + surge)));
          mist.vy += 0.68 + 0.44 * curl; mist.s0 = 0.097; mist.s1 = 0.66; mist.stretch = 2.8;
          mist.life = 0.46; mist.op = 0.25 * thick; mist.grow = 2.2; mist.drag = 5.25;
          mist.grav = -3.7; mist.spin = -s * 1.45; mist.erode = 0.21; mist.fin = 0.11; mist.fout = 1.1;
          mist.r = 0.7; mist.g = 0.78; mist.b = 0.82; mist.soft = 0.095; core.emit();
          drops(2, x, y, z, 0.28, 4, 8, 0.009, 0.39);
        }
      },
    },
    slag: {
      rate: 3.2,
      emit(e) {
        const p = e.pos; frame(0, -1, 0);
        molten(1, p.x + r(-1, 1) * e.radius, p.y, p.z + r(-1, 1) * e.radius, 0.1, 0.1, 0.5, (0.018 + 0.055 * rng() * rng()) * e.level, 7);
        const f = floorAt(p.x, p.z), t = Math.sqrt(Math.max(p.y - f, 0) / 4.9);
        frame(0, 1, 0);
        for (let i = some(4); i--;) { cone(0.9); const P = go(at(core.begin(), p.x, f + 0.02, p.z), r(1, 3.5)); P.sprite = S.spark; P.mode = STREAK; P.stretch = 0.02; P.s0 = 0.007; P.s1 = 0.003; P.life = r(0.2, 0.5); P.delay = t; P.heat = 1.3; P.cool = 1.6; P.gain = 2.4; P.op = 0; P.grav = 9.8; P.bounce = 0.4; P.floor = f + 0.006; P.soft = 0.02; core.emit(); }
      },
    },
    embers: {
      rate: 11,
      emit(e) {
        const a = rng() * 6.2832, w = Math.sqrt(rng()) * e.radius, s = r(0.007, 0.02), P = at(core.begin(), e.pos.x + Math.cos(a) * w, e.pos.y + r(0, 0.3), e.pos.z + Math.sin(a) * w);
        P.sprite = S.ember; P.mode = STREAK; P.stretch = 0.02; P.s0 = s; P.s1 = s * 0.4; P.vx = r(-0.3, 0.3); P.vy = r(0.7, 1.9); P.vz = r(-0.3, 0.3); P.life = r(2, 5); P.drag = 0.5; P.grav = -0.35; P.turb = r(0.5, 1.4);
        P.heat = r(0.8, 1.35); P.cool = 1.4; P.gain = 1.9; P.op = 0; P.fin = 0.05; P.fout = 0.7; P.soft = 0.05; core.emit();
      },
    },
    /** Open furnace or crucible mouth: licking flame, a little smoke, embers. */
    fire: {
      rate: 30, light: [FURNACE, 34, 9, 0.6],
      emit(e, i) {
        const a = rng() * 6.2832, w = rng() * e.radius, x = e.pos.x + Math.cos(a) * w, z = e.pos.z + Math.sin(a) * w, k = e.level * (1.25 - 0.6 * w / Math.max(e.radius, 0.05));
        const P = at(core.begin(), x, e.pos.y - 0.05 - 0.14 * k, z);
        P.vx = r(-0.10, 0.10); P.vy = 1; P.vz = r(-0.10, 0.10); P.mode = AXIS; P.sprite = S.flame; P.s0 = r(1.3, 2.0) * k; P.s1 = P.s0 * 0.95; P.stretch = r(1.0, 1.35); P.life = r(0.9, 1.3); P.cycles = -P.life / 0.62; P.heat = r(1.6, 1.95);
        P.op = 0.75; P.r = P.g = P.b = 0.03; P.fin = 0.25; P.fout = 0.6; P.gain = 1.3; P.soft = 0.12; if (i % 4 === 0) core.emit();
        if (i % 4 === 0) {
          // Coals under the flames: overlapping glowing crusts that hold the fire to the ground.
          const Q = at(core.begin(), e.pos.x + (x - e.pos.x) * 0.6, e.pos.y - 0.07, e.pos.z + (z - e.pos.z) * 0.6);
          Q.vy = 1; Q.mode = PLANE; Q.sprite = S.slag; Q.variant = (rng() * 4) | 0; Q.s0 = Q.s1 = e.radius * r(0.7, 1.2); Q.life = 2.4; Q.heat = r(1.0, 1.25); Q.gain = 1.2; Q.op = 0.35; Q.fin = 0.2; Q.fout = 0.8; Q.soft = 0.004; Q.r = Q.g = Q.b = 0.05; core.emit();
        }
        if (i % 3 === 0) STREAMS.embers.emit(e);
        if (i % 5 === 0) { frame(0, 1, 0); cone(0.3); puff(S.roll, x, e.pos.y + 0.8 * k, z, r(0.8, 1.6), 0.3 * k, r(0.9, 1.6) * k, r(1.6, 2.8), 0.22, [0.09, 0.09, 0.09], 0.8, 0.8, 0, 0.25); }
      },
    },
    drip: {
      rate: 1.6,
      emit(e) {
        const x = e.pos.x + r(-1, 1) * e.radius, z = e.pos.z + r(-1, 1) * e.radius, f = floorAt(x, z), t = Math.sqrt(Math.max(e.pos.y - f, 0) / 4.9), P = at(core.begin(), x, e.pos.y, z);
        P.sprite = S.drop; P.variant = 0; P.mode = STREAK; P.stretch = 0.02; P.s0 = P.s1 = r(0.008, 0.013); P.grav = 9.8; P.life = t; P.fout = 0; P.soft = 0.01; P.r = P.g = P.b = 1.8; core.emit();
        const size = r(0.07, 0.13), Q = at(core.begin(), x, f, z);
        Q.vy = 1; Q.mode = AXIS; Q.sprite = SPLASHES[(rng() * 4) | 0]; Q.s0 = size * 0.8; Q.s1 = size; Q.life = 0.24; Q.delay = t; Q.op = 0.85; Q.fout = 0.4; Q.soft = 0.01; Q.r = Q.g = Q.b = 1.4; core.emit();
        ripple(x, f, z, size * 3, 0.7, t);
      },
    },
    /** Foot of a fall whose water sheet is drawn elsewhere: churned foam, mist and rings only. */
    spray: {
      rate: 26,
      emit(e, i) {
        const w = r(-1, 1) * e.radius, x = e.pos.x - e.dir.z * w + e.dir.x * r(-0.2, 0.3), z = e.pos.z + e.dir.x * w + e.dir.z * r(-0.2, 0.3), y = e.pos.y - 0.12;
        // Most of the water lands about half a metre behind the source point; a few throws reach past it.
        const back = r(0.15, 0.75), ix = x - e.dir.x * back, iz = z - e.dir.z * back;
        if (i % 6 === 0) splash(ix, y, iz, r(0.14, 0.26), r(0.2, 0.3), 0.3);
        frame(e.dir.x * 0.7, 1, e.dir.z * 0.7);
        for (let j = 0; j < 2; j++) { cone(0.7); puff(S.roll, ix + e.dir.z * r(-0.3, 0.3), y + 0.05, iz - e.dir.x * r(-0.3, 0.3), r(1.0, 3.2), 0.22, r(0.5, 0.95), r(0.5, 1.0), 0.24, [0.72, 0.78, 0.79], 3, -1.0); }
        if (i % 3 === 0) { cone(0.7); puff(S.roll, x, y + 0.1, z, r(0.6, 1.9), 0.35, r(1.6, 2.6), r(1.6, 3.0), 0.11, [0.60, 0.68, 0.70], 1.3, 0.05, 0, 0.15); }
        drops(2, ix, y + 0.05, iz, 0.75, 1.5, 4, 0.013, 0.7);
        if (i % 4 === 0) ripple(x + e.dir.x * r(0, 0.9), y, z + e.dir.z * r(0, 0.9), r(0.6, 1.2), 1.0);
      },
    },
    /**
     * Sea breaking on the broken wall, every 8 to 25 s. A swell is ordered four seconds ahead; then a crest runs along the gap and
     * throws white water up the outer face. It stands for a moment, falls back in pieces, and the fine part drifts inland.
     */
    breaker: {
      rate: 20,
      emit(e) {
        if (e.due < 0) e.due = core.now + r(5, 12);
        if (!e.told && core.now > e.due - 4) { e.told = true; swell(e.pos.x, e.pos.z, e.due - core.now); }
        if (core.now >= e.due) { e.due = core.now + r(8, 25); e.told = false; breaker(e.pos, e.dir, e.radius); }
      },
    },
    /** Big, faint, slow cards. `radius` is the area they drift in. */
    haze: {
      rate: 1.1,
      emit(e) {
        const a = rng() * 6.2832, w = Math.sqrt(rng()) * e.radius, x = e.pos.x + Math.cos(a) * w, z = e.pos.z + Math.sin(a) * w, P = at(core.begin(), x, floorAt(x, z) + r(0.5, 2.2), z);
        roll(P); P.s0 = r(4, 6); P.s1 = P.s0 * 1.35; P.stretch = 2; P.vx = r(0.1, 0.35); P.vz = r(0.05, 0.25); P.life = r(9, 15); P.op = 0.009 * e.level; P.fin = 0.35; P.fout = 1; P.erode = 0.004; P.floor = floorAt(x, z); P.spin = r(-0.03, 0.03); P.soft = 2.2; P.r = 0.62; P.g = 0.68; P.b = 0.7; core.emit();
      },
    },
  };

  const warm = () => { for (const s of Object.values(S)) { const P = at(core.begin(), 0, -60, 0); P.sprite = s; P.life = 0.05; core.emit(); } };

  /** Forgets earlier blasts and pools, after everything on screen has been cleared. */
  function reset() {
    crowd = nextPlume = 0;
    for (const p of plumes) p.k = 0;
    for (const q of pools) q.until = -1;
  }

  return { reset, fireBounds, muzzle, tracer, impact, explosion, ember, shatter, coreBurst, melee, ventCold, footstep, stamp, spawn, slagMark, slagAt, STREAMS, warm };
}
