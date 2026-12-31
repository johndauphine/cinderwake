/**
 * Effect recipes. Each one fills the shared spawn record and emits; nothing here allocates.
 * Rule of thumb for timing: light first (1 to 3 frames), shape second (under 0.1 s), smoke last (seconds).
 * Gas is thrown with plume() or ball(): speed rises evenly along or across it, so it opens up without coming apart.
 */
import { SPRITE as S } from './atlas.js';
import { FACE, STREAK, AXIS, PLANE } from './particles.js';

const FURNACE = 0xff8a3c, AMBER = 0xffb066;
const SOOT = [0.075, 0.072, 0.070];
const CERAMIC = [0.80, 0.78, 0.70], CELADON = [0.42, 0.55, 0.45];

export function createEffects({ camera, core, debris, decals, lights, rng, floorAt, scale }) {
  // Scratch direction frame and cone sample.
  let nx = 0, ny = 1, nz = 0, ax = 1, ay = 0, az = 0, bx = 0, by = 0, bz = 1, cx = 0, cy = 0, cz = 0;
  const r = (a, b) => a + (b - a) * rng();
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
  const go = (P, v) => { P.vx = cx * v; P.vy = cy * v; P.vz = cz * v; return P; };

  // ---- building blocks ------------------------------------------------------------------------------------------

  function sparks(n, x, y, z, spread, v0, v1, life, heat, size = 0.007, floor = floorAt(x, z)) {
    for (let i = some(n); i--;) {
      cone(spread);
      const P = go(at(core.begin(), x, y, z), r(v0, v1) * (0.4 + 0.6 * rng()));
      P.sprite = S.spark; P.mode = STREAK; P.stretch = r(0.012, 0.030); P.life = life * r(0.35, 1); P.op = 0;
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
    P.sprite = S.star; P.variant = (rng() * 4) | 0; P.s0 = size * 0.82; P.s1 = size * 1.1; P.life = life; P.heat = heat; P.op = 0;
    P.fout = 0.45; P.gain = gain; P.soft = 0.06;
    core.emit();
  }
  function jetFlame(x, y, z, dx, dy, dz, len, wide, heat, life) {
    const P = at(core.begin(), x, y, z);
    P.vx = dx; P.vy = dy; P.vz = dz; P.sprite = S.side; P.variant = (rng() * 4) | 0; P.mode = AXIS;
    P.s0 = wide * 0.85; P.s1 = wide * 1.15; P.stretch = len / wide; P.life = life; P.heat = heat; P.op = 0; P.fout = 0.5; P.gain = 1.7; P.soft = 0.05;
    core.emit();
  }
  /** Soft gas. v is along the current cone sample. */
  function puff(sprite, x, y, z, v, s0, s1, life, op, shade, drag = 3.2, rise = 0.5, delay = 0, fin = 0.03) {
    const P = go(at(core.begin(), x, y, z), v);
    P.sprite = sprite; P.s0 = s0; P.s1 = s1; P.grow = 2.6; P.life = life; P.op = op; P.drag = drag; P.grav = -rise; P.turb = s1 * 0.35; P.stretch = 1.6;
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
      P.vx = dx * v + r(-j, j); P.vy = dy * v + r(-j, j); P.vz = dz * v + r(-j, j); P.sprite = sprite; P.stretch = 2.1; P.s0 = size * 0.3; P.s1 = size; P.grow = 4;
      P.life = life * r(0.75, 1.1) * (1 - 0.25 * q); P.op = op * (1 - 0.45 * q); P.drag = drag; P.grav = -rise; P.turb = size * 0.18; P.floor = floor + size * 0.12;
      P.r = shade[0]; P.g = shade[1]; P.b = shade[2]; P.heat = heat * (1 - 0.4 * q); P.cool = 7; P.fin = 0.02; P.fout = 1.4; P.erode = 0.35; P.spin = r(-0.3, 0.3); P.soft = size * 0.35; P.delay = delay;
      core.emit();
    }
    cx = dx; cy = dy; cz = dz;
  }
  /** One connected burst of radius R: a full middle, thinner toward the rim, every sprite overlapping its neighbours. */
  function ball(n, x, y, z, R, heat, life, drag, rise) {
    frame(0, 1, 0);
    for (let i = some(n); i--;) {
      cone(1); if (i % 3 === 0) cy *= -0.6;
      const q = Math.cbrt(rng()), size = R * (1.45 - 0.6 * q) * r(0.85, 1.15), P = go(at(core.begin(), x + cx * R * 0.08, y + cy * R * 0.08, z + cz * R * 0.08), R * q * drag);
      P.sprite = i & 1 ? S.billow : S.billowB; P.stretch = 1.5; P.s0 = size * 0.45; P.s1 = size; P.grow = 8; P.life = life * r(0.7, 1.2); P.drag = drag; P.grav = -rise; P.turb = R * 0.16;
      P.heat = heat * r(0.85, 1.2) * (1.1 - 0.3 * q); P.cool = P.life * r(2.2, 3.6); P.gain = 1.15; P.op = 1; P.fout = 0.9; P.erode = 0.35; P.spin = r(-0.35, 0.35); P.soft = R * 0.3; P.cycles = 1.15;
      P.r = SOOT[0]; P.g = SOOT[1]; P.b = SOOT[2]; core.emit();
    }
  }
  function chips(n, x, y, z, spread, v0, v1, s0, s1, shade, life = 0.9) {
    const f = floorAt(x, z);
    for (let i = some(n); i--;) {
      cone(spread);
      const P = go(at(core.begin(), x, y, z), r(v0, v1)), k = r(0.6, 1.25);
      P.sprite = S.chip; P.variant = (rng() * 4) | 0; P.s0 = P.s1 = r(s0, s1); P.life = life * r(0.6, 1); P.grav = 9.8; P.bounce = 0.3; P.floor = f + 0.006;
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
  function solid(kind, n, x, y, z, spread, v0, v1, s0, s1, shade, life, heat = 0) {
    const f = floorAt(x, z);
    for (let i = some(n); i--;) {
      cone(spread);
      const D = debris.begin(kind), v = r(v0, v1), k = r(0.8, 1.15);
      D.x = x + cx * 0.03; D.y = y + cy * 0.03; D.z = z + cz * 0.03; D.vx = cx * v; D.vy = cy * v; D.vz = cz * v;
      D.size = r(s0, s1); D.floor = f; D.life = life * r(0.7, 1.2); D.spin = r(9, 26); D.bounce = r(0.22, 0.42);
      D.r = shade[0] * k; D.g = shade[1] * k; D.b = shade[2] * k; D.heat = heat * r(0.35, 1.15);
      debris.emit();
    }
  }
  /** Cooling slag on a surface: a crusted splat, raised lumps when it lies on the floor, and its glow on the ground round it. */
  function slagMark(x, y, z, mx, my, mz, size, life, delay = 0, heat = 1.15) {
    const P = at(core.begin(), x + mx * 0.008, y + my * 0.008, z + mz * 0.008);
    P.vx = mx; P.vy = my; P.vz = mz; P.mode = PLANE; P.sprite = S.slag; P.variant = (rng() * 4) | 0; P.delay = delay;
    P.s0 = size * 0.45; P.s1 = size * r(0.9, 1.2); P.grow = 26; P.life = life; P.heat = heat; P.cool = 3.6; P.gain = 1.2; P.fout = 0.45; P.soft = 0.004;
    P.r = P.g = P.b = 0.05; core.emit();
    const G = at(core.begin(), x + mx * 0.012, y + my * 0.012, z + mz * 0.012);
    G.vx = mx; G.vy = my; G.vz = mz; G.mode = PLANE; G.sprite = S.pool; G.delay = delay; G.s0 = size * 2.0; G.s1 = size * 2.5; G.life = life * 0.7; G.heat = 0.74; G.cool = 1.1; G.gain = 0.22; G.op = 0; G.fout = 1.2; G.soft = 0.004;
    core.emit();
    if (my < 0.9) return;
    // Lumps keep their real size: a wide pool gets more of them, not bigger ones.
    for (let i = size > 0.7 ? some(14) : 3; i--;) {
      const a = rng() * 6.2832, w = Math.sqrt(rng()) * size * 0.27, D = debris.begin('lump');
      D.x = x + Math.cos(a) * w; D.z = z + Math.sin(a) * w; D.floor = y - 0.004; D.size = Math.min(size, 0.8) * r(0.12, 0.28); D.y = D.floor + D.size * 0.05;
      D.delay = delay; D.life = life * r(0.8, 1); D.heat = heat * r(0.6, 0.85); D.cool = 0.4; D.r = D.g = D.b = 0.05; debris.emit();
    }
  }
  function ring(x, y, z, mx, my, mz, s0, s1, life, op, heat, shade, delay = 0) {
    const P = at(core.begin(), x, y, z);
    P.vx = mx; P.vy = my; P.vz = mz; P.mode = PLANE; P.sprite = S.ring; P.s0 = s0; P.s1 = s1; P.grow = 2.2; P.life = life; P.op = op; P.heat = heat; P.cool = 2;
    P.gain = 1.2; P.fout = 1.4; P.soft = 0.15; P.delay = delay; P.r = shade[0]; P.g = shade[1]; P.b = shade[2]; core.emit();
  }
  function ripple(x, y, z, size, life, delay = 0) {
    const P = at(core.begin(), x, y + 0.006, z);
    P.vy = 1; P.mode = PLANE; P.sprite = S.ripple; P.s0 = size * 0.12; P.s1 = size; P.grow = 1.4; P.life = life; P.op = 0.28; P.delay = delay; P.soft = 0.004;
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
    tidebreaker: { star: 0.36, len: 0.58, wide: 0.22, heat: 1.55, vents: 0.17, smoke: 2, sparks: 3, light: 54, range: 12 },
    hullgate: { star: 0.66, len: 1.05, wide: 0.50, heat: 1.7, vents: 0.26, smoke: 6, sparks: 18, light: 170, range: 17, spread: 0.32 },
    deepline: { star: 0.42, len: 1.35, wide: 0.26, heat: 1.9, vents: 0.42, smoke: 7, sparks: 10, light: 120, range: 15 },
    potter: { star: 0.36, len: 0.40, wide: 0.26, heat: 1.2, vents: 0, smoke: 2, sparks: 6, light: 45, range: 10 },
    turret: { star: 0.40, len: 0.66, wide: 0.26, heat: 1.55, vents: 0.2, smoke: 2, sparks: 4, light: 70, range: 12 },
  };
  GUNS.longshore = GUNS.deepline; // earlier name, still accepted
  let shot = 0;

  function muzzle(o) {
    const g = GUNS[o.weapon] || GUNS.tidebreaker, k = o.scale || 1, p = o.pos, d = o.dir;
    frame(d.x, d.y, d.z);
    const jx = nx, jy = ny, jz = nz, ux = ax, uy = ay, uz = az, sx = bx, sy = by, sz = bz;
    // The star is the view down the barrel; from the side it must give way to the jet.
    const c = camera.matrixWorld.elements, ex = c[12] - p.x, ey = c[13] - p.y, ez = c[14] - p.z;
    const facing = Math.abs(ex * nx + ey * ny + ez * nz) / (Math.hypot(ex, ey, ez) || 1), face = 0.42 + 0.68 * facing;
    const x = p.x, y = p.y, z = p.z, vary = r(0.75, 1.2) * k;
    star(x + jx * 0.06, y + jy * 0.06, z + jz * 0.06, g.star * vary * face, g.heat, 0.030, 2.2);
    jetFlame(x, y, z, jx, jy, jz, g.len * vary * r(0.8, 1.15), g.wide * k, g.heat, 0.034);
    glow(p.x + jx * 0.1, p.y + jy * 0.1, p.z + jz * 0.1, g.star * 3.0 * k, g.heat * 0.62, 0.045, 0.5);
    // Side vents, canted up and forward.
    if (g.vents) for (let s = -1; s <= 1; s += 2) {
      jetFlame(p.x - jx * 0.02, p.y - jy * 0.02, p.z - jz * 0.02, sx * s + ux * 0.35 + jx * 0.35, sy * s + uy * 0.35 + jy * 0.35, sz * s + uz * 0.35 + jz * 0.35,
        g.vents * k * r(0.8, 1.3), g.vents * 0.5 * k, g.heat * 0.85, 0.028);
      cx = sx * s + ux * 0.4 + jx * 0.4; cy = sy * s + uy * 0.4 + jy * 0.4; cz = sz * s + uz * 0.4 + jz * 0.4;
      if (g.vents > 0.2 || (shot & 1)) puff(S.wisp, p.x, p.y, p.z, r(1.2, 2.2), 0.05, 0.26 * k, r(0.25, 0.45), 0.35, [0.55, 0.55, 0.55], 6, 0.6);
    }
    if (g.star > 0.5 || (shot & 1)) { cone(0.2); plume(S.wisp, g.smoke + 2, p.x + jx * 0.1, p.y + jy * 0.1, p.z + jz * 0.1, g.len * r(0.9, 1.5), 0.38 * k * (g.star > 0.5 ? 1.6 : 1), r(0.6, 1.1), 0.22, [0.42, 0.42, 0.42], 0, 6, 0.5); }
    frame(jx, jy, jz);
    sparks(g.sparks, p.x + jx * 0.1, p.y + jy * 0.1, p.z + jz * 0.1, g.spread || 0.22, 9, 24, 0.22, 1.1, 0.006);
    if (g === GUNS.deepline) {
      // Pressurised rail: a hard ring of condensate and a back-blast from the breech.
      ring(p.x + jx * 0.15, p.y + jy * 0.15, p.z + jz * 0.15, jx, jy, jz, 0.08, 0.75, 0.16, 0.55, 0, [0.8, 0.85, 0.85]);
      frame(-jx, -jy + 0.4, -jz);
      for (let i = some(6); i--;) { cone(0.4); puff(S.wisp, p.x - jx * 1.1, p.y - jy * 1.1, p.z - jz * 1.1, r(2, 5), 0.08, r(0.4, 0.7), r(0.5, 0.9), 0.4, [0.7, 0.72, 0.72], 5); }
    }
    // Held for two frames and gone by about 60 ms; far enough ahead of the bore that the gun itself does not bleach.
    lights.flash(p.x + jx * 0.5, p.y + jy * 0.5 + 0.08, p.z + jz * 0.5, o.weapon === 'potter' ? FURNACE : AMBER, g.light * k * r(0.8, 1.15), g.range, 0.030, 0.012);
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
      const n = Math.min(46, Math.round(dist * 2.4 * scale));
      for (let i = 0; i < n; i++) {
        const k = (i + rng()) / n;
        frame(dx, dy, dz); cone(1);
        puff(S.wisp, a.x + dx * k, a.y + dy * k, a.z + dz * k, r(0.1, 0.5), 0.05, r(0.18, 0.36), r(0.5, 1.3), 0.42 * (1 - k * 0.4), [0.7, 0.73, 0.74], 2.5, 0.12);
      }
    }
  }

  // ---- impacts -------------------------------------------------------------------------------------------------

  const DUST = [0.30, 0.30, 0.29], POWDER = [0.74, 0.72, 0.66], WOODY = [0.34, 0.25, 0.16];

  function dustJet(x, y, z, len, wide, shade, op, life) {
    const P = at(core.begin(), x, y, z);
    cone(0.18);
    P.vx = cx; P.vy = cy; P.vz = cz; P.mode = AXIS; P.sprite = S.jet; P.s0 = wide * 0.55; P.s1 = wide; P.grow = 5; P.stretch = len / wide; P.life = life; P.op = op;
    P.r = shade[0]; P.g = shade[1]; P.b = shade[2]; P.fout = 0.8; P.soft = 0.12; core.emit();
  }

  /** Dust leaves a hit as one ragged cone: a fast jet down the middle and slower plumes fanned round it. */
  function throwDust(x, y, z, k, shade) {
    dustJet(x, y, z, 0.85 * k, 0.5 * k, shade, 0.9, 0.55);
    for (let i = 0; i < 3; i++) { cone(0.6); plume(S.dust, 5, x, y, z, r(0.4, 0.9) * k, 0.55 * k, r(0.7, 1.2), 0.85, shade, 0, 7, 0.02); }
  }

  const IMPACT = {
    stone(x, y, z, k) {
      star(x + nx * 0.02, y + ny * 0.02, z + nz * 0.02, 0.14 * k, 1.2, 0.024);
      throwDust(x, y, z, k, DUST);
      chips(30 * k, x, y, z, 0.85, 2, 7.5, 0.008, 0.028, [0.36, 0.37, 0.37]);
      solid('stone', 5 * k, x, y, z, 0.7, 1.5, 4.5, 0.02, 0.055, [0.20, 0.21, 0.215], 3);
      sparks(6, x, y, z, 0.8, 4, 10, 0.3, 1.5, 0.006);
      decals.add(x, y, z, nx, ny, nz, 'stone', r(0.36, 0.50) * k, 60);
    },
    metal(x, y, z, k) {
      star(x + nx * 0.02, y + ny * 0.02, z + nz * 0.02, r(0.15, 0.24) * k, 1.45, 0.026, 2);
      glow(x + nx * 0.03, y + ny * 0.03, z + nz * 0.03, 0.5 * k, 0.7, 0.05, 0.5);
      sparks(24 * k, x, y, z, 0.88, 3, 11, 0.8, 1.7);
      sparks(7 * k, x, y, z, 0.55, 10, 21, 0.28, 2, 0.007);
      const P = at(core.begin(), x + nx * 0.006, y + ny * 0.006, z + nz * 0.006);
      P.vx = nx; P.vy = ny; P.vz = nz; P.mode = PLANE; P.sprite = S.ember; P.s0 = 0.075 * k; P.s1 = 0.035 * k; P.life = 0.9; P.heat = 1.4; P.cool = 3; P.op = 0; P.soft = 0.003; core.emit();
      cone(0.3); plume(S.wisp, 3, x, y, z, 0.4 * k, 0.3 * k, r(0.5, 0.8), 0.22, [0.34, 0.34, 0.34], 0, 5, 0.4);
      decals.add(x, y, z, nx, ny, nz, 'metal', r(0.17, 0.25) * k, 60);
      lights.flash(x + nx * 0.15, y + ny * 0.15, z + nz * 0.15, AMBER, 5 * k, 4, 0, 1, 1);
    },
    ceramic(x, y, z, k) {
      throwDust(x, y, z, 0.8 * k, POWDER);
      for (let i = 0; i < 2; i++) solid(i ? 'shardB' : 'shardC', 5 * k, x, y, z, 0.75, 1.5, 5, 0.02, 0.07, rng() < 0.3 ? CELADON : CERAMIC, 4);
      chips(16 * k, x, y, z, 0.8, 2, 7, 0.006, 0.022, [0.72, 0.70, 0.62]);
      sparks(2, x, y, z, 0.8, 4, 8, 0.2, 0.9, 0.005);
      decals.add(x, y, z, nx, ny, nz, 'ceramic', r(0.28, 0.40) * k, 60);
    },
    water(x, y, z, k) {
      const P = at(core.begin(), x, y, z);
      P.vx = r(-0.12, 0.12); P.vy = 1; P.vz = r(-0.12, 0.12); P.mode = AXIS; P.sprite = S.jet; P.s0 = 0.16 * k; P.s1 = 0.36 * k; P.grow = 4; P.stretch = r(1.5, 1.9); P.life = 0.36; P.op = 0.5; P.fout = 0.9; P.erode = 0.5; P.soft = 0.05;
      P.r = P.g = P.b = 1.3; core.emit();
      splash(x, y, z, 0.55 * k, 0.46);
      frame(0, 1, 0);
      drops(26 * k, x, y + 0.03, z, 0.55, 1.6, 5.2, 0.015, 0.9);
      cone(0.3); puff(S.wisp, x, y + 0.1, z, 1.2, 0.1, 0.6 * k, 0.7, 0.3, [0.9, 0.95, 0.95], 4, 0);
      ripple(x, y, z, 1.1 * k, 0.9); ripple(x, y, z, 0.8 * k, 1.1, 0.16);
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
      cone(0.4); puff(S.dust, x, y, z, 1.4, 0.12, 0.5 * k, 0.6, 0.5, [0.10, 0.09, 0.09], 4, 1.2);
      lights.flash(x + nx * 0.2, y + ny * 0.2, z + nz * 0.2, FURNACE, 12 * k, 5, 0.02, 0.06);
    },
  };

  function splash(x, y, z, size, life, op = 0.85) {
    if (size > 0.14) {
      const F = at(core.begin(), x, y + 0.008, z);
      F.vy = 1; F.mode = PLANE; F.sprite = S.dust; F.s0 = size * 0.35; F.s1 = size * 1.15; F.grow = 3; F.life = life * 1.7; F.op = op * 0.65; F.fout = 1.2; F.erode = 0.35; F.soft = 0.004;
      F.r = F.g = F.b = 1.1; core.emit();
    }
    const P = at(core.begin(), x, y - size * 0.04, z);
    P.vy = 1; P.mode = AXIS; P.sprite = S.splash; P.s0 = size * 0.75; P.s1 = size; P.grow = 3; P.life = life; P.op = op; P.fout = 0.3; P.soft = 0.03;
    P.r = P.g = P.b = 1.15; core.emit();
  }

  function impact(p, n, surface = 'stone', k = 1) {
    frame(n.x, n.y, n.z);
    (IMPACT[surface] || IMPACT.stone)(p.x, p.y, p.z, k);
  }

  // ---- explosion -----------------------------------------------------------------------------------------------

  /** kind 'debris' is a slam or a collapse, 'heat' a small splash of slag or hot air; anything else is a full blast. */
  function explosion(p, o) {
    const kind = o && o.kind, k = Math.min(Math.max(((o && o.radius) || 4.5) / 4.5, 0.4), 1.7), f = floorAt(p.x, p.z);
    const x = p.x, z = p.z, y = Math.max(p.y, f + 0.25 * k), low = y - f < 1.6 * k;
    if (kind === 'debris') { slam(x, y, z, f, k); return; }
    if (kind === 'heat') { flare(x, y, z, f, k); return; }

    // White-hot core first: for three or four frames it outshines any structure.
    glow(x, y + 0.3 * k, z, 9 * k, 1.5, 0.075, 1.3); glow(x, y + 0.45 * k, z, 4.2 * k, 2.6, 0.10, 1.5);
    star(x, y + 0.25 * k, z, 3.6 * k, 1.9, 0.05, 2.4);
    lights.flash(x, y + 0.8 * k, z, 0xffa050, 900 * k, 24 * k, 0.045, 0.13);
    lights.flash(x, y + 1.3 * k, z, FURNACE, 90 * k, 13 * k, 0.2, 0.32, 0, 0.35);
    if (low) { ring(x, f + 0.12, z, 0, 1, 0, 0.8 * k, 9.5 * k, 0.24, 0.5, 0, [0.5, 0.5, 0.48]); groundDust(x, z, f, k, 12, 3.6, 0.42); }

    // The fireball, then tongues that break its outline.
    ball(20, x, y + 0.5 * k, z, 1.9 * k, 2.3, 2.9, 6.2, 1.5);
    frame(0, 1, 0);
    for (let i = some(6); i--;) { cone(0.95); plume(i & 1 ? S.billow : S.billowB, 4, x, y + 0.3 * k, z, r(2.4, 3.6) * k, 1.5 * k, r(1.3, 2.1), 0.9, SOOT, 2.3, 6, 0.8); }
    for (let i = some(14); i--;) {
      cone(1);
      jetFlame(x + cx * 0.5 * k, y + cy * 0.5 * k, z + cz * 0.5 * k, cx, cy, cz, r(1.2, 2.6) * k, r(0.3, 0.6) * k, 1.7, r(0.035, 0.075));
    }
    // The column that stays behind.
    for (let i = some(8); i--;) {
      cone(0.6);
      puff(i & 1 ? S.billow : S.billowB, x + r(-0.5, 0.5) * k, y + r(0, 0.6) * k, z + r(-0.5, 0.5) * k, r(1, 3.5) * k, 0.9 * k, r(2.4, 4.0) * k, r(3, 5.4), 0.8, [0.12, 0.115, 0.11], 2.2, r(0.5, 1.1), r(0.08, 0.28), 0.1);
    }
    // Trails: chunks on known arcs; their smoke is scheduled along the arc at spawn.
    frame(0, 1, 0);
    for (let i = some(8); i--;) {
      cone(0.85);
      const v = r(6, 12) * Math.sqrt(k), vx = cx * v, vy = cy * v + 1.5, vz = cz * v, D = debris.begin('stone');
      D.x = x; D.y = y; D.z = z; D.vx = vx; D.vy = vy; D.vz = vz; D.size = r(0.045, 0.10); D.floor = f; D.life = r(4, 7); D.spin = r(10, 24); D.r = D.g = D.b = 0.14; D.heat = 1.1; D.cool = 1.6;
      debris.emit();
      const land = (vy + Math.sqrt(vy * vy + 19.6 * (y - f))) / 9.81, end = Math.min(land, 0.75), n = some(20);
      for (let j = 1; j <= n; j++) {
        const t = end * Math.max(j - rng() * 0.9, 0.1) / n, s = 1 - j / (n + 3), P = at(core.begin(), x + vx * t, y + vy * t - 4.905 * t * t, z + vz * t);
        P.sprite = S.dust; P.delay = t; P.vx = vx * 0.08; P.vy = (vy - 9.81 * t) * 0.08; P.vz = vz * 0.08; P.stretch = 2.4; P.drag = 2; P.grav = -0.25; P.turb = 0.12;
        P.s0 = (0.34 * s + 0.14) * r(0.7, 1.3); P.s1 = (0.75 * s * k + 0.24) * r(0.7, 1.3); P.grow = 4; P.life = r(0.8, 1.7) * (0.5 + s * 0.7); P.op = 0.6 * s + 0.1; P.fout = 1.3; P.erode = 0.2; P.soft = 0.15;
        P.heat = 1.9 * s; P.cool = 10; P.r = P.g = P.b = 0.11; core.emit();
      }
    }
    sparks(40, x, y, z, 1, 14, 36, 1.4, 1.8, 0.013, f); sparks(24, x, y, z, 1, 6, 14, 1.8, 1.6, 0.012, f);
    solid('stone', 10 * k, x, y, z, 1, 3, 9, 0.03, 0.09, [0.16, 0.165, 0.17], 5);
    chips(18 * k, x, y, z, 1, 5, 14, 0.012, 0.035, [0.2, 0.2, 0.2], 1.6);
    ember({ pos: p, count: 26, speed: 2.4, spread: 1.4 * k });
    if (low) decals.add(x, f, z, 0, 1, 0, 'scorch', r(3.4, 4.2) * k, 45, 0.95, 0.25);
  }

  /** Dust driven out along the ground in joined runs. It stays about knee high. */
  function groundDust(x, z, f, k, n, reach, op) {
    const m = some(n), turn = rng() * 6.2832;
    for (let i = 0; i < m; i++) {
      const a = turn + (i + r(-0.3, 0.3)) / m * 6.2832; cx = Math.cos(a); cy = r(0.01, 0.05); cz = Math.sin(a);
      plume(i % 3 ? S.dust : S.wisp, 5, x + cx * 0.3 * k, f + 0.12, z + cz * 0.3 * k, reach * r(0.6, 1.1) * k, 1.75 * k, r(0.9, 1.6), op, [0.40, 0.385, 0.36], 0, 5, 0.03);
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
    solid('stone', 24 * k, x, y, z, 0.95, 1.5, 4, 0.03, 0.12, [0.16, 0.165, 0.17], 6);
    solid('scrap', 5 * k, x, y, z, 0.95, 1.5, 4, 0.05, 0.14, [0.20, 0.17, 0.13], 6);
    chips(48 * k, x, y, z, 0.95, 2, 5, 0.014, 0.045, [0.22, 0.22, 0.215], 1.3);
    sparks(6, x, y, z, 0.95, 3, 8, 0.45, 1.0, 0.007, f);
    for (let i = 0; i < 4; i++) { cone(0.8); plume(S.dust, 4, x, f + 0.1, z, r(0.7, 1.1) * k, 0.8 * k, r(0.6, 0.9), 0.7, DUST, 0, 6, 0); }
  }

  /** A splash of slag or scalding air: a ring of short licks, sparks and embers. */
  function flare(x, y, z, f, k) {
    glow(x, y, z, 2.6 * k, 1.1, 0.07, 0.8);
    lights.flash(x, y + 0.4, z, FURNACE, 90 * k, 9 * k + 3, 0.03, 0.09);
    const n = some(9), turn = rng() * 6.2832;
    for (let i = 0; i < n; i++) {
      const a = turn + (i + r(-0.35, 0.35)) / n * 6.2832; cx = Math.cos(a); cy = r(0.10, 0.45); cz = Math.sin(a);
      jetFlame(x, y - 0.15 * k, z, cx, cy, cz, r(0.7, 1.5) * k, r(0.3, 0.5) * k, r(1.2, 1.5), r(0.06, 0.12));
      if (i % 3 === 0) plume(S.billow, 3, x, y - 0.1 * k, z, r(0.8, 1.3) * k, 0.7 * k, r(0.4, 0.7), 0.4, SOOT, 1.5, 6, 0.4);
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
    for (let i = 0; i < 4; i++) { cone(0.85); plume(i & 1 ? S.dust : S.wisp, 5, p.x, p.y, p.z, r(0.4, 0.8) * k, 1.15 * k, r(0.6, 1.1), 0.42, POWDER, 0, 6, 0); }
    if (heat > 0) { star(p.x, p.y, p.z, 0.4 * k, 1.1, 0.03, 1.5); sparks(10 * k, p.x, p.y, p.z, spread, 3, 9, 0.6, 1.15, 0.008); lights.flash(p.x, p.y, p.z, FURNACE, 16 * k, 5, 0.02, 0.07); }
  }

  function coreBurst(p, o) {
    const k = (o && o.scale) || 1, f = floorAt(p.x, p.z);
    frame(0, 1, 0);
    glow(p.x, p.y, p.z, 4.2 * k, 1.35, 0.07, 1.1); star(p.x, p.y, p.z, 1.7 * k, 1.7, 0.045, 2.2);
    lights.flash(p.x, p.y + 0.3, p.z, 0xff9040, 170 * k, 12 * k, 0.03, 0.14);
    for (let i = some(6); i--;) { cone(1); jetFlame(p.x, p.y, p.z, cx, cy, cz, r(0.8, 1.5) * k, r(0.3, 0.5) * k, 1.6, r(0.05, 0.10)); }
    ball(12, p.x, p.y, p.z, 0.62 * k, 2.0, 1.15, 6.5, 1.2);
    frame(0, 1, 0);
    for (let i = 0; i < 6; i++) { cone(1); if (i & 1) cy *= -0.4; plume(i & 1 ? S.dust : S.billow, 4, p.x, p.y, p.z, r(0.9, 1.5) * k, 0.6 * k, r(0.7, 1.2), 0.7, SOOT, 1.8, 6, 0.9); }
    frame(0, 1, 0);
    molten(13 * k, p.x, p.y, p.z, 0.95, 2.5, 6.5, 0.06, 6);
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
      for (let i = some(6); i--;) { cone(0.7); puff(i % 3 ? S.wisp : S.dust, p.x, p.y, p.z, r(0.4, 5.5), 0.16, r(0.5, 1.05), r(0.4, 0.9), 0.34, [0.40, 0.40, 0.39], 6, 0.4); }
    }
    frame(dx, dy + 0.3, dz);
    solid('shardA', 3, p.x, p.y, p.z, 0.7, 3, 7, 0.10, 0.2, CERAMIC, 7, 1.0); solid('shardC', 9, p.x, p.y, p.z, 0.8, 3, 9, 0.03, 0.09, CERAMIC, 5, 0.8);
    chips(14, p.x, p.y, p.z, 0.8, 4, 10, 0.008, 0.026, [0.74, 0.71, 0.63], 1.1);
    molten(5, p.x, p.y, p.z, 0.7, 2, 6, 0.04, 5);
    lights.flash(p.x - dx * 0.3, p.y + 0.2, p.z - dz * 0.3, AMBER, 34, 7, 0.015, 0.05);
  }

  /** Clean Vent: a bright, short, very legible flare, then steam. */
  function ventClean(o) {
    const p = o.pos, d = o.dir;
    frame(d.x, d.y, d.z);
    const ux = ax, uy = ay, uz = az, sx = bx, sy = by, sz = bz;
    glow(p.x, p.y, p.z, 1.5, 1.25, 0.12, 0.8);
    for (let s = -1; s <= 1; s += 2) {
      const vx = sx * s + ux * 0.25, vy = sy * s + uy * 0.25, vz = sz * s + uz * 0.25;
      jetFlame(p.x, p.y, p.z, vx, vy, vz, 0.75, 0.26, 1.7, 0.075); jetFlame(p.x, p.y, p.z, vx, vy, vz, 0.5, 0.16, 2.1, 0.12);
      frame(vx, vy, vz); sparks(9, p.x, p.y, p.z, 0.25, 4, 12, 0.5, 1.5, 0.006);
      // Each vent drives one torn sheet of steam, still rooted at the port as it thins.
      for (let j = 0; j < 2; j++) {
        cone(0.10);
        const J = at(core.begin(), p.x, p.y, p.z); J.vx = cx; J.vy = cy; J.vz = cz; J.mode = AXIS; J.sprite = S.jet; J.s0 = 0.16; J.s1 = r(0.34, 0.48); J.grow = 4; J.stretch = r(2.4, 3.2); J.delay = j * 0.07; J.life = r(0.45, 0.65);
        J.op = 0.42; J.fout = 1.1; J.erode = 0.35; J.soft = 0.08; J.r = 0.62; J.g = 0.66; J.b = 0.68; core.emit();
      }
      cone(0.12); plume(S.wisp, 7, p.x, p.y, p.z, r(1.0, 1.4), 0.55, r(1.3, 1.8), 0.34, [0.62, 0.66, 0.68], 0, 6, 0.5, 0.02);
    }
    lights.flash(p.x, p.y + 0.1, p.z, 0xffc36b, 38, 7, 0.05, 0.09);
  }

  function footstep(p, o) {
    const k = (o && o.strength) || 1;
    frame(0, 1, 0);
    if (o && o.dry) { cone(0.8); puff(S.wisp, p.x, p.y + 0.03, p.z, 0.5, 0.1, 0.42 * k, 0.7, 0.2, DUST, 4, 0); return; }
    for (let i = 0; i < 2; i++) splash(p.x + r(-0.07, 0.07), p.y, p.z + r(-0.09, 0.09), r(0.16, 0.26) * k, r(0.20, 0.28));
    drops(7 * k, p.x, p.y + 0.02, p.z, 0.85, 0.9, 2.6, 0.009, 0.45);
    ripple(p.x, p.y, p.z, 0.5 * k, 0.55); ripple(p.x, p.y, p.z, 0.36 * k, 0.7, 0.1);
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
      splash(p.x, y, p.z, 1.5, 0.42); for (let i = 0; i < 3; i++) { cone(0.98); splash(p.x + cx * 0.9, y, p.z + cz * 0.9, r(0.12, 0.5), r(0.24, 0.42)); }
      drops(20, p.x, y + 0.1, p.z, 0.9, 2.5, 6, 0.016); sparks(16, p.x, y + 0.05, p.z, 0.95, 4, 10, 0.6, 1.15); solid('stone', 7, p.x, y + 0.05, p.z, 0.8, 2, 5, 0.03, 0.07, [0.18, 0.185, 0.19], 5);
      ring(p.x, y + 0.08, p.z, 0, 1, 0, 0.4, 3.4, 0.24, 0.35, 0, [0.6, 0.6, 0.58]); decals.add(p.x, y, p.z, 0, 1, 0, 'crater', 1.3, 45, 0.9, 0.2);
      return;
    }
    frame(d.x, 0.15, d.z);
    const dx = nx, dz = nz, sx = -dz, sz = dx;
    if (o.kind === 'kiln') {
      lights.flash(p.x + dx * 0.6, y + 1.5, p.z + dz * 0.6, FURNACE, 150, 13, 0.35, 0.5, 0, 0.3);
      glow(p.x, y + 1.5, p.z, 4.5, 0.75, 0.35, 0.5);
      for (let i = some(24); i--;) {
        cone(0.38);
        const w = r(-1.1, 1.1), P = go(at(core.begin(), p.x + dx * 0.8 + sx * w, y + r(0.4, 2.4), p.z + dz * 0.8 + sz * w), r(3, 8));
        P.sprite = i % 3 ? S.billow : S.billowB; P.s0 = 0.5; P.s1 = r(1.2, 2.2); P.grow = 4; P.life = r(0.8, 1.7); P.delay = r(0, 0.22); P.drag = 3; P.grav = -2; P.turb = 0.35; P.heat = r(1.4, 1.9); P.cool = P.life * 3.6; P.gain = 1.2;
        P.op = 1; P.fin = 0.05; P.fout = 1.2; P.erode = 0.3; P.soft = 0.3; P.spin = r(-0.4, 0.4); P.r = SOOT[0]; P.g = SOOT[1]; P.b = SOOT[2]; core.emit();
      }
      frame(dx, 0.35, dz); sparks(28, p.x, y + 1.2, p.z, 0.6, 4, 12, 1.2, 1.4, 0.009, f); ember({ pos: _p(p.x + dx, y + 1, p.z + dz), count: 26, speed: 2.4, spread: 1 });
      return;
    }
    // Sluice: a wall of water, then spray and mist. Particle water hugs the floor it lands on.
    for (let i = some(16); i--;) {
      cone(0.22);
      const w = r(-1.4, 1.4), v = r(4, 8.5), P = at(core.begin(), p.x + sx * w, y + r(0.1, 1.9), p.z + sz * w);
      P.vx = cx * v; P.vy = cy * v * 0.6; P.vz = cz * v; P.mode = STREAK; P.stretch = r(0.10, 0.17); P.sprite = S.sheet; P.variant = i & 1; P.s0 = r(0.35, 0.6); P.s1 = r(0.8, 1.3); P.life = r(0.5, 0.95); P.delay = r(0, 0.35);
      P.grav = 9; P.drag = 0.5; P.op = 0.75; P.fin = 0.08; P.fout = 0.9; P.floor = f + 0.12; P.soft = 0.3; P.r = P.g = P.b = 1.15; core.emit();
    }
    // Mist rolls out low over the floor in long joined runs.
    for (let i = some(6); i--;) { frame(dx, 0.04, dz); cone(0.4); const w = r(-1.3, 1.3); plume(S.wisp, 5, p.x + sx * w, f + 0.25, p.z + sz * w, r(2.4, 4.2), 1.5, r(1.4, 2.4), 0.26, [0.62, 0.68, 0.69], 0, 2.6, 0.02, r(0, 0.4)); }
    frame(dx, 0.5, dz); drops(60, p.x, y + 0.8, p.z, 0.65, 3, 9, 0.022, 1.2);
    for (let i = some(7); i--;) { const a = r(0.4, 4), w = r(-1.6, 1.6), x = p.x + dx * a + sx * w, z = p.z + dz * a + sz * w; ripple(x, floorAt(x, z), z, r(0.7, 1.6), r(0.7, 1.3), a * 0.13); }
  }
  const _t = { x: 0, y: 0, z: 0 };
  const _p = (x, y, z) => { _t.x = x; _t.y = y; _t.z = z; return _t; };

  // ---- continuous sources: one small step each, called by the emitter pool ----------------------------------------

  const STREAMS = {
    /** Bellows gout. `level` is throat pressure. */
    gout: {
      rate: 78, light: [FURNACE, 85, 13, 2.4],
      emit(e, i) {
        const p = e.pos, k = e.level; frame(e.dir.x, e.dir.y, e.dir.z);
        if (i % 3 === 0) {
          const P = at(core.begin(), p.x, p.y, p.z); cone(0.05);
          P.vx = cx; P.vy = cy; P.vz = cz; P.mode = AXIS; P.sprite = S.flame; P.s0 = 0.42 * k; P.s1 = 0.7 * k; P.stretch = 3.9; P.life = 0.13; P.cycles = -0.5; P.heat = 1.75; P.op = 0; P.fin = 0.15; P.fout = 0.7; P.gain = 1.1; P.soft = 0.15; core.emit();
        }
        cone(0.13);
        const P = go(at(core.begin(), p.x + cx * 0.3, p.y + cy * 0.3, p.z + cz * 0.3), r(10, 14) * k);
        P.sprite = i & 1 ? S.billow : S.billowB; P.s0 = 0.20; P.s1 = r(1.2, 2.0) * k; P.grow = 1.4; P.life = r(0.55, 0.95); P.drag = 1.9; P.grav = -2.2; P.turb = 0.35; P.heat = r(1.5, 2.0); P.cool = 2.4; P.gain = 1.05;
        P.op = 0.5; P.fin = 0.04; P.fout = 1; P.erode = 0.35; P.soft = 0.4; P.floor = floorAt(p.x + cx * 4, p.z + cz * 4) + 0.25; P.spin = r(-1.5, 1.5); P.r = SOOT[0]; P.g = SOOT[1]; P.b = SOOT[2]; core.emit();
        if (i % 4 === 0) sparks(1, p.x + cx * 0.5, p.y + cy * 0.5, p.z + cz * 0.5, 0.25, 8, 17, 0.9, 1.4, 0.009);
        if (i % 7 === 0) { cone(0.1); puff(S.billow, p.x + cx * 5 * k, p.y + cy * 5 * k + 0.6, p.z + cz * 5 * k, 2.5, 0.9, r(1.8, 2.6), r(1, 1.8), 0.35, [0.1, 0.095, 0.09], 2, 1.4, 0.35, 0.2); }
      },
    },
    /** Pressurised steam vent. */
    steam: {
      rate: 38,
      emit(e, i) {
        const p = e.pos, k = e.level; frame(e.dir.x, e.dir.y, e.dir.z);
        if (i % 4 === 0) {
          const P = at(core.begin(), p.x, p.y, p.z); cone(0.04);
          P.vx = cx; P.vy = cy; P.vz = cz; P.mode = AXIS; P.sprite = S.flame; P.s0 = 0.24 * k; P.s1 = 0.36 * k; P.stretch = 3.4; P.life = 0.36; P.cycles = -1.2; P.op = 0.22; P.fin = 0.25; P.fout = 0.8; P.soft = 0.1; P.r = 0.85; P.g = 0.88; P.b = 0.9; core.emit();
        }
        cone(0.14); puff(i % 3 ? S.dust : S.wisp, p.x + nx * 0.06, p.y + ny * 0.06, p.z + nz * 0.06, r(3.4, 6.2) * k, 0.12, r(0.7, 1.4) * k, r(0.7, 1.5), 0.30, [0.85, 0.88, 0.9], 2.4, 0.9);
      },
    },
    slag: {
      rate: 3.2,
      emit(e) {
        const p = e.pos; frame(0, -1, 0);
        molten(1, p.x + r(-1, 1) * e.radius, p.y, p.z + r(-1, 1) * e.radius, 0.1, 0.1, 0.5, 0.045 * e.level, 4.5);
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
        P.vx = r(-0.12, 0.12); P.vy = 1; P.vz = r(-0.12, 0.12); P.mode = AXIS; P.sprite = S.flame; P.s0 = r(0.55, 0.95) * k; P.s1 = P.s0 * 0.8; P.stretch = r(1.2, 1.9); P.life = r(0.4, 0.75); P.cycles = -1.1; P.heat = r(1.05, 1.4); P.cool = 0.7;
        P.op = 0.12; P.r = P.g = P.b = 0.05; P.fin = 0.25; P.fout = 0.8; P.gain = 1.1; P.soft = 0.15; core.emit();
        if (i % 4 === 0) {
          // Coals under the flames: overlapping glowing crusts that hold the fire to the ground.
          const Q = at(core.begin(), e.pos.x + (x - e.pos.x) * 0.6, e.pos.y - 0.07, e.pos.z + (z - e.pos.z) * 0.6);
          Q.vy = 1; Q.mode = PLANE; Q.sprite = S.slag; Q.variant = (rng() * 4) | 0; Q.s0 = Q.s1 = e.radius * r(0.7, 1.2); Q.life = 2.4; Q.heat = r(1.0, 1.25); Q.gain = 1.2; Q.op = 0.35; Q.fin = 0.2; Q.fout = 0.8; Q.soft = 0.004; Q.r = Q.g = Q.b = 0.05; core.emit();
        }
        if (i % 3 === 0) STREAMS.embers.emit(e);
        if (i % 5 === 0) { frame(0, 1, 0); cone(0.3); puff(S.billow, x, e.pos.y + 0.8 * k, z, r(0.8, 1.6), 0.3 * k, r(0.9, 1.6) * k, r(1.6, 2.8), 0.22, [0.09, 0.09, 0.09], 0.8, 0.8, 0, 0.25); }
      },
    },
    drip: {
      rate: 1.6,
      emit(e) {
        const x = e.pos.x + r(-1, 1) * e.radius, z = e.pos.z + r(-1, 1) * e.radius, f = floorAt(x, z), t = Math.sqrt(Math.max(e.pos.y - f, 0) / 4.9), P = at(core.begin(), x, e.pos.y, z);
        P.sprite = S.drop; P.variant = 0; P.mode = STREAK; P.stretch = 0.02; P.s0 = P.s1 = r(0.008, 0.013); P.grav = 9.8; P.life = t; P.fout = 0; P.soft = 0.01; P.r = P.g = P.b = 1.8; core.emit();
        const size = r(0.07, 0.13), Q = at(core.begin(), x, f, z);
        Q.vy = 1; Q.mode = AXIS; Q.sprite = S.splash; Q.s0 = size * 0.8; Q.s1 = size; Q.life = 0.24; Q.delay = t; Q.op = 0.85; Q.fout = 0.4; Q.soft = 0.01; Q.r = Q.g = Q.b = 1.4; core.emit();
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
        for (let j = 0; j < 2; j++) { cone(0.7); puff(S.dust, ix + e.dir.z * r(-0.3, 0.3), y + 0.05, iz - e.dir.x * r(-0.3, 0.3), r(0.8, 2.6), 0.14, r(0.35, 0.85), r(0.4, 0.8), 0.36, [0.72, 0.78, 0.79], 3, -1.2); }
        if (i % 3 === 0) { cone(0.7); puff(S.wisp, x, y + 0.1, z, r(0.5, 1.6), 0.3, r(1.0, 1.9), r(1.4, 2.8), 0.15, [0.85, 0.92, 0.93], 1.3, 0.05, 0, 0.15); }
        drops(2, ix, y + 0.05, iz, 0.75, 1.5, 4, 0.013, 0.7);
        if (i % 4 === 0) ripple(x + e.dir.x * r(0, 0.9), y, z + e.dir.z * r(0, 0.9), r(0.6, 1.2), 1.0);
      },
    },
    /** Big, faint, slow cards. `radius` is the area they drift in. */
    haze: {
      rate: 1.1,
      emit(e) {
        const a = rng() * 6.2832, w = Math.sqrt(rng()) * e.radius, x = e.pos.x + Math.cos(a) * w, z = e.pos.z + Math.sin(a) * w, P = at(core.begin(), x, floorAt(x, z) + r(0.5, 2.2), z);
        P.sprite = S.wisp; P.s0 = r(4, 6); P.s1 = P.s0 * 1.35; P.vx = r(0.1, 0.35); P.vz = r(0.05, 0.25); P.life = r(9, 15); P.op = 0.085 * e.level; P.fin = 0.35; P.fout = 1; P.spin = r(-0.03, 0.03); P.soft = 2.2; P.r = 0.62; P.g = 0.68; P.b = 0.7; core.emit();
      },
    },
  };

  const warm = () => { for (const s of Object.values(S)) { const P = at(core.begin(), 0, -60, 0); P.sprite = s; P.life = 0.05; core.emit(); } };

  return { muzzle, tracer, impact, explosion, ember, shatter, coreBurst, melee, ventClean, footstep, spawn, slagMark, STREAMS, warm };
}
