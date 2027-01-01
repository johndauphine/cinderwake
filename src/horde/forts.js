/** Fortification spots: building, upgrading, damage, colliders, cover and what each type does in a fight. */
import * as THREE from 'three';
import { Assembly } from './kit.js';
import { model, prepare } from './models.js';
import { systemsOf } from './systems.js';

/** cost, hp and behaviour per level. `half` is the collider, `cover` adds a low cover edge. */
export const FORTS = {
  barricade: {
    name: 'Sluice Barricade', glyph: 'barrier', text: 'Low cover that Kilnborn must break to pass.',
    cost: [120, 180, 260], hp: [420, 760, 1200], half: [1.27, 0.54, 0.2], cover: true,
  },
  turret: {
    name: 'Rivet Turret', glyph: 'turret', text: 'Fires on the nearest target it can see.',
    cost: [300, 340, 480], hp: [260, 420, 640], half: [0.45, 0.6, 0.45], range: [18, 21, 25], rate: [5, 6.5, 9], hit: [9, 12, 15],
  },
  snare: {
    name: 'Arc Snare', glyph: 'bolt', text: 'Shocks and holds what walks over it.',
    cost: [200, 260, 340], hp: [220, 340, 480], reach: [1.9, 2.3, 2.8], hit: [55, 85, 120], every: [1.5, 1.25, 1], hold: [0.5, 0.7, 0.9],
  },
  bell: {
    name: 'Decoy Bell', glyph: 'bell', text: 'Rings out and draws the Kilnborn to it.',
    cost: [160, 200, 280], hp: [520, 900, 1400], half: [0.62, 0.95, 0.42], reach: [13, 17, 22],
  },
  mender: {
    name: 'Mender Post', glyph: 'wrench', text: 'Welds nearby defences back together.',
    cost: [220, 260, 340], hp: [240, 380, 560], half: [0.34, 0.75, 0.34], reach: [8, 11, 15], mend: [12, 20, 32],
  },
};
export const FORT_TYPES = Object.keys(FORTS);
/** What the next level changes: [name, now, then]. */
export function gainsOf(type, level) {
  const d = FORTS[type], out = [], a = level - 1, add = (name, list, unit = '') => { if (list) out.push([name, `${list[a]}${unit}`, `${list[a + 1]}${unit}`]); };
  if (type === 'turret') add('Damage a second', d.hit.map((h, i) => Math.round(h * d.rate[i])));
  else if (type === 'snare') { add('Shock', d.hit); add('Holds for', d.hold, ' s'); } else if (type === 'mender') add('Mends a second', d.mend);
  add('Range', d.range || d.reach, ' m');
  add('Strength', d.hp);
  return out;
}
const BUILD_TIME = 1.3, WRECK_TIME = 1.1;

export const foePos = (e) => e.pos || e.position || e.root?.position || e.group?.position || e.body?.pos || null;
export const foeDead = (e) => !!(e.dead || e.dying || e.alive === false || (e.hp !== undefined && e.hp <= 0));

/** Where steam, fire and sparks come out of a damaged work. */
const VENT = { barricade: [0.35, 0.28, 0.1], turret: [0.05, 0.8, 0], snare: [0, 0.32, 0], bell: [0.62, 0.95, 0], mender: [0, 0.95, 0.05] };

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Euler();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Camera-facing jagged ribbons for the snare. One draw call, fixed buffer. */
function createArcs(ctx, max = 14, segs = 9) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(max * segs * 6 * 3), col = new Float32Array(max * segs * 6 * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  }));
  mesh.frustumCulled = false;
  mesh.name = 'horde:arcs';
  const arcs = Array.from({ length: max }, () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), life: 0, span: 1, w: 0 }));
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), side = new THREE.Vector3(), view = new THREE.Vector3(), dir = new THREE.Vector3();
  let live = false;
  return {
    mesh,
    add(a, b, w = 0.03, life = 0.16) {
      const s = arcs.reduce((m, x) => (x.life < m.life ? x : m));
      s.a.copy(a); s.b.copy(b); s.life = s.span = life; s.w = w;
      live = true;
    },
    update(dt) {
      if (!live) return;
      let n = 0;
      live = false;
      for (const s of arcs) {
        if (s.life <= 0) continue;
        s.life -= dt; live = true;
        const len = s.a.distanceTo(s.b), glow = Math.max(0, s.life / s.span);
        view.subVectors(ctx.camera.position, s.a);
        side.subVectors(s.b, s.a).cross(view).normalize();
        dir.set(0, 1, 0);
        p0.copy(s.a);
        for (let i = 1; i <= segs; i++) {
          const t = i / segs, j = i === segs ? 0 : len * 0.13;
          p1.lerpVectors(s.a, s.b, t).addScaledVector(side, (Math.random() - 0.5) * j).addScaledVector(dir, (Math.random() - 0.5) * j);
          const w = s.w * (0.5 + Math.random() * 0.8);
          for (const [p, k] of [[p0, -w], [p0, w], [p1, -w], [p1, -w], [p0, w], [p1, w]]) {
            pos[n * 3] = p.x + side.x * k; pos[n * 3 + 1] = p.y + side.y * k; pos[n * 3 + 2] = p.z + side.z * k;
            col[n * 3] = 4.5 * glow; col[n * 3 + 1] = 2.6 * glow; col[n * 3 + 2] = 1.1 * glow;
            n++;
          }
          p0.copy(p1);
        }
      }
      g.setDrawRange(0, n);
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
      mesh.visible = n > 0;
    },
    dispose() { g.dispose(); mesh.material.dispose(); },
  };
}

/**
 * @param host { palette, group, perks, lastTarget(), onHit(f, d), onLost(f), onBuilt(f), hurt(enemy, n, tag, point, dir) }
 */
export function createForts(ctx, host) {
  const { palette } = host;
  const slots = [], arcs = createArcs(ctx), solid = [];
  host.group.add(arcs.mesh);
  const S = systemsOf(ctx);
  const stat = (f, k) => FORTS[f.type][k]?.[f.level - 1];

  // The preview of a work before it is bought: its solid shape in tinted light, brighter toward the rims. The first pass
  // writes only depth, so the fill shows the near surface and not every layer behind it.
  const ghostDepth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
  const ghostFill = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 vN, vV;
      void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: /* glsl */`
      varying vec3 vN, vV;
      void main() {
        vec3 n = normalize(vN);
        float rim = pow(1.0 - abs(dot(n, normalize(vV))), 2.0), top = 0.5 + 0.5 * n.y;
        gl_FragColor = vec4(mix(vec3(0.24, 0.07, 0.012), vec3(1.0, 0.4, 0.09), max(rim, top * top * 0.6)), 0.16 + 0.55 * rim);
      }`,
  });
  const shapes = new Map();
  /** The whole work as one mesh, without the litter that only shows on a damaged one. */
  function shape(parts, key) {
    if (shapes.has(key)) return shapes.get(key);
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) {
      const kept = [];
      for (const { geo, ranges } of parts) for (const R of ranges) if (!R.shows) kept.push(geo.attributes[name].array.subarray(R.start * 3, (R.start + R.count) * 3));
      const all = new Float32Array(kept.reduce((n, a) => n + a.length, 0));
      kept.reduce((n, a) => { all.set(a, n); return n + a.length; }, 0);
      g.setAttribute(name, new THREE.BufferAttribute(all, 3));
    }
    shapes.set(key, g);
    return g;
  }
  function ghostOf(geo) {
    const g = new THREE.Group();
    [ghostDepth, ghostFill].forEach((m, i) => { const o = new THREE.Mesh(geo, m); o.renderOrder = i + 1; g.add(o); });
    return g;
  }
  // Shaping a model takes up to 45 ms, which would show as a pause when a work is placed or upgraded. Level one is ready
  // when the game has loaded; the others follow in the first build phase, a few milliseconds in each frame.
  for (const type of FORT_TYPES) model(type);
  const higher = [2, 3].flatMap((level) => FORT_TYPES.map((type) => [type, level]));
  let ready = false;
  // Keeps both programs compiled before the first preview.
  const warm = palette.warm();
  warm.add(ghostOf(warm.children[0].geometry));
  host.group.add(warm);

  function addSpot(spot) {
    const y = spot.pos.y ?? 0;
    const f = {
      spot, pos: new THREE.Vector3(spot.pos.x, y, spot.pos.z), yaw: spot.yaw || 0, type: null, level: 0, hp: 0, maxHp: 0,
      state: 'empty', t: 0, flash: 0, root: new THREE.Group(), base: null, head: null, collider: null, cover: null, open: null, radius: 1.1,
      aim: 0, tilt: 0, kick: 0, cool: 0, look: 0, target: null, swing: 0, swingV: 0, shown: -1, barrel: 0, ghost: null, job: null,
      neck: null, lean: new THREE.Quaternion(), tip: new THREE.Vector2(), fume: null, spark: 0,
      get alive() { return f.state === 'up' || f.state === 'building'; },
      damage: (n, from) => damage(f, n, from),
      repair: (frac) => repair(f, frac),
    };
    f.root.position.copy(f.pos);
    f.root.rotation.y = f.yaw;
    f.pad = new Assembly(model('pad').base, palette, { live: false, shadow: false });
    f.root.add(f.pad);
    host.group.add(f.root);
    slots.push(f);
    return f;
  }

  function mount(f) {
    unmount(f);
    const m = model(f.type, f.level);
    f.m = m;
    f.base = new Assembly(m.base, palette);
    f.root.add(f.base);
    if (m.head) {
      // The neck tips with the damaged base; the head turns on it.
      f.neck = new THREE.Group();
      f.head = new THREE.Group();
      f.headAsm = new Assembly(m.head, palette, { floor: -m.headPivot[1] });
      f.neck.add(f.head);
      f.head.add(f.headAsm);
      f.root.add(f.neck);
    }
    // A barricade is pushed over backwards; anything else goes whichever way it was hit from.
    const way = f.pos.x * 1.7 + f.pos.z * 2.3;
    f.tip.set(f.type === 'barricade' ? -0.2 : Math.cos(way) * 0.15, f.type === 'barricade' ? 0.02 : Math.sin(way) * 0.15);
    f.aim = f.tilt = f.swing = f.swingV = 0;
  }
  function unmount(f) {
    f.base?.release(); f.headAsm?.release(); f.neck?.removeFromParent();
    f.base = f.neck = f.head = f.headAsm = null;
    quiet(f);
  }

  function pose(f, build, dmg, wreck = 0) {
    // It stands true down to three quarters, then sags further with every blow. A snare lies flat and cannot.
    const k = f.type === 'snare' ? 0 : Math.min(1, Math.max(0, dmg - 0.2) / 0.7) * (1 - wreck);
    f.lean.setFromEuler(_e.set(f.tip.x * k, 0, f.tip.y * k));
    f.base?.pose(build, dmg, wreck, k > 0 ? f.lean : null);
    if (!f.head) return;
    f.neck.position.set(...f.m.headPivot).applyQuaternion(f.lean);
    f.neck.quaternion.copy(f.lean);
    // The head starts once the base stands, so the build reads from the ground up.
    f.headAsm.pose(Math.max(0, build * 1.5 - 0.5), dmg, wreck);
  }

  /** Steam leaks from a work below 60 percent; below a third it burns. Both spit sparks. */
  function fumes(f, dt) {
    const d = f.hp > 0 ? dmgOf(f) : 1, want = d > 0.68 ? 'fire' : d > 0.4 ? 'steam' : '';
    _a.set(...VENT[f.type]).applyQuaternion(f.lean);
    if (d >= 1) _a.set(0, 0.16, 0);
    f.root.localToWorld(_a);
    // The effects system empties its pool between waves, so a handle may have passed to someone else.
    if (f.fume && (!f.fume.used || f.fume.owner !== f || f.fume.kind !== want)) quiet(f);
    if (want && !f.fume) {
      const fire = want === 'fire', e = S.vfx.emitter?.(want, { pos: _a, level: fire ? 0.3 : 0.17, radius: fire ? 0.13 : 0.05, rate: fire ? 0.8 : 0.45 });
      if (e) { e.owner = f; f.fume = e; }
    }
    if (!want || (f.spark -= dt) > 0) return;
    f.spark = (want === 'fire' ? 0.25 : 0.8) + Math.random() * 0.9;
    S.vfx.ember?.({ pos: _a, count: 5, speed: 2.4 });
    _b.copy(_a); _b.x += Math.random() * 0.4 - 0.2; _b.y += Math.random() * 0.3 - 0.1; _b.z += Math.random() * 0.4 - 0.2;
    if (f.type !== 'barricade') arcs.add(_a, _b, 0.006, 0.09);
  }
  function quiet(f) {
    if (f.fume?.owner === f) { f.fume.owner = null; f.fume.release(); }
    f.fume = null;
  }

  function setSolid(f, on) {
    const { physics, world } = S;
    if (f.collider) {
      if (physics.removeCollider) physics.removeCollider(f.collider);
      const i = solid.indexOf(f.collider);
      if (i >= 0) solid.splice(i, 1);
      f.collider = null;
    }
    f.open?.forEach((free) => free());
    f.open = null;
    if (f.cover) {
      const i = world.covers?.indexOf(f.cover) ?? -1;
      if (i >= 0) world.covers.splice(i, 1);
      f.cover = null;
      ctx.events.emit('cover:changed', null);
    }
    const def = f.type && FORTS[f.type];
    if (!on || !def?.half) return;
    f.collider = {
      type: 'box', center: new THREE.Vector3(f.pos.x, f.pos.y + def.half[1], f.pos.z),
      half: new THREE.Vector3(...def.half), yaw: f.yaw, surface: f.type === 'barricade' ? 'wood' : 'metal', fort: f,
    };
    physics.addCollider?.(f.collider);
    solid.push(f.collider);
    // Walkers route around the footprint: discs along the longer side.
    if (world.nav?.block) {
      const r = def.half[2], n = Math.max(1, Math.round(def.half[0] / 0.55));
      f.open = Array.from({ length: n }, (_, i) => {
        const u = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2 * (def.half[0] - r);
        return world.nav.block(f.pos.x + Math.cos(f.yaw) * u, f.pos.z - Math.sin(f.yaw) * u, r);
      });
    }
    if (def.cover && world.covers) {
      const c = Math.cos(f.yaw), s = Math.sin(f.yaw), w = def.half[0] - 0.1, back = -def.half[2] - 0.12;
      const p = (lx, lz) => new THREE.Vector3(f.pos.x + c * lx + s * lz, f.pos.y, f.pos.z - s * lx + c * lz);
      // `a` is the left end seen from the standing side, as in the world's own covers.
      f.cover = { a: p(w, back), b: p(-w, back), normal: new THREE.Vector3(-s, 0, -c), height: 'low', fort: f };
      world.covers.push(f.cover);
      ctx.events.emit('cover:changed', f.cover);
    }
  }

  const dmgOf = (f) => 1 - f.hp / f.maxHp;

  function build(f, type) {
    if (f.alive || !FORTS[type]) return false;
    f.type = type; f.level = 1;
    f.maxHp = f.hp = stat(f, 'hp');
    raise(f);
    return true;
  }
  function upgrade(f) {
    if (f.state !== 'up' || f.level >= 3) return false;
    const frac = f.hp / f.maxHp;
    f.level++;
    f.maxHp = stat(f, 'hp');
    f.hp = f.maxHp * Math.max(frac, 0.6);
    raise(f);
    return true;
  }
  function raise(f) {
    f.state = 'building'; f.t = 0; f.target = null; f.shown = -1;
    mount(f);
    pose(f, 0, 0);
    setSolid(f, true);
    hideGhost(f);
    ctx.events.emit('fort:built', { fort: f, type: f.type, level: f.level, pos: f.pos });
    host.onBuilt(f);
  }

  function damage(f, n, from) {
    if (!f.alive || !(n > 0)) return;
    f.hp = Math.max(0, f.hp - n);
    f.flash = 1;
    f.swingV += f.type === 'bell' ? 1.4 : 0;
    host.onHit(f, { amount: n, enemy: from?.hp !== undefined ? from : from?.enemy || null });
    if (f.hp > 0) return;
    f.state = 'wreck'; f.t = 0; f.target = null;
    setSolid(f, false);
    _a.copy(f.pos).setY(f.pos.y + 0.6);
    S.vfx.explosion?.(_a, { radius: 1.6, kind: 'debris' });
    S.audio.play?.('explosion', { pos: f.pos, gain: 0.45, rate: 1.2 });
    host.onLost(f);
  }
  function repair(f, frac) {
    if (f.state !== 'up' || f.hp >= f.maxHp) return false;
    f.hp = Math.min(f.maxHp, f.hp + f.maxHp * frac);
    return true;
  }

  function showGhost(f, type) {
    if (f.ghost?.kind === type) return;
    hideGhost(f);
    const m = model(type, 1), g = new THREE.Group();
    g.add(ghostOf(shape(m.base, type)));
    if (m.head) { const h = ghostOf(shape(m.head, `${type}Head`)); h.position.set(...m.headPivot); g.add(h); }
    g.kind = type;
    f.ghost = g;
    f.root.add(g);
  }
  function hideGhost(f) { f.ghost?.removeFromParent(); f.ghost = null; }

  /** Point on the enemy to shoot at. */
  const chest = (e, out) => out.copy(foePos(e)).setY(foePos(e).y + (e.height ? e.height * 0.6 : { shard: 0.5, bellows: 1.4, lantern: 0, saint: 2.6 }[e.type] ?? 1.1));

  function sees(from, to) {
    _d.subVectors(to, from);
    const len = _d.length();
    const h = S.physics.raycast?.(from, _d.divideScalar(len), len, 16);   // MASK.WORLD_SHOT: sees through railings
    return !h || !!h.object?.fort || h.dist > len - 0.4;
  }

  const muzzle = new THREE.Vector3();
  function turretTick(f, dt, foes) {
    const range = stat(f, 'range');
    f.look -= dt;
    if (f.look <= 0) {
      f.look = 0.3;
      f.head.getWorldPosition(muzzle); muzzle.y += 0.15;
      const want = host.perks.has('gunnery') ? host.lastTarget() : null;
      let best = null, bd = range * range;
      for (const e of foes) {
        if (foeDead(e)) continue;
        const d = foePos(e).distanceToSquared(f.pos) * (e === want ? 0.01 : 1);
        if (d < bd && sees(muzzle, chest(e, _b))) { bd = d; best = e; }
      }
      f.target = best;
    }
    if (f.target && foeDead(f.target)) f.target = null;
    let ready = false;
    if (f.target) {
      chest(f.target, _b);
      const dx = _b.x - f.pos.x, dz = _b.z - f.pos.z, flat = Math.hypot(dx, dz);
      const yaw = wrap(Math.atan2(dx, dz) - f.yaw), tilt = Math.atan2(_b.y - f.pos.y - 1.02, flat);
      const err = wrap(yaw - f.aim);
      f.aim += THREE.MathUtils.clamp(err, -3.4 * dt, 3.4 * dt);
      f.tilt = damp(f.tilt, THREE.MathUtils.clamp(tilt, -0.6, 0.7), 9, dt);
      ready = Math.abs(err) < 0.09;
    } else {
      // Idle sweep.
      const hurt = dmgOf(f) > 0.68;
      f.aim = damp(f.aim, Math.sin(ctx.time.t * 0.5 + f.pos.x) * (hurt ? 0.25 : 0.7), 1.2, dt);
      // A failing turret cannot hold its barrels up between shots.
      f.tilt = damp(f.tilt, hurt ? -0.34 : 0, 2, dt);
    }
    f.kick = damp(f.kick, 0, 16, dt);
    f.head.rotation.set(-f.tilt, f.aim, 0, 'YXZ');
    f.headAsm.position.z = -f.kick;
    f.cool -= dt;
    if (!ready || f.cool > 0) return;
    f.cool = 1 / stat(f, 'rate');
    f.kick = 0.035;
    f.barrel = (f.barrel + 1) % f.m.muzzles.length;
    muzzle.set(...f.m.muzzles[f.barrel]);
    f.head.localToWorld(muzzle);
    const vfx = S.vfx;
    _d.subVectors(_b, muzzle).normalize();
    vfx.muzzle?.({ pos: muzzle, dir: _d, scale: 0.7, weapon: 'turret' });
    vfx.tracer?.(muzzle, _b, { color: 0xffb060, width: 0.02, weapon: 'turret' });
    S.audio.play?.('tidebreaker', { pos: f.pos, gain: 0.4, rate: 1.25 + Math.random() * 0.1 });
    const focus = host.perks.has('gunnery') && f.target === host.lastTarget();
    host.hurt(f.target, stat(f, 'hit') * (focus ? 1.5 : 1), 'turret', _b, _d);
  }

  function snareTick(f, dt, foes) {
    f.cool -= dt;
    // Idle crackle between posts keeps it readable as live.
    f.look -= dt;
    if (f.look <= 0) {
      f.look = 0.12 + Math.random() * 0.7;
      const P = f.m.posts, i = Math.floor(Math.random() * P.length);
      f.root.localToWorld(_a.set(...P[i]));
      f.root.localToWorld(_b.set(...(Math.random() < 0.5 ? f.m.hub : P[(i + 1) % P.length])));
      arcs.add(_a, _b, 0.009, 0.1);
    }
    if (f.cool > 0) return;
    const reach = stat(f, 'reach');
    let first = null, bd = reach * reach;
    for (const e of foes) {
      if (foeDead(e)) continue;
      const d = foePos(e).distanceToSquared(f.pos);
      if (d < bd) { bd = d; first = e; }
    }
    if (!first) return;
    f.cool = stat(f, 'every');
    f.root.localToWorld(_a.set(...f.m.hub));
    let from = _a.clone(), chain = 1 + (host.perks.get('livewire') ? 2 : 0), e = first;
    const done = [];
    while (e && chain-- > 0) {
      chest(e, _b);
      for (let k = 0; k < 3; k++) arcs.add(from, _b, 0.034, 0.22);
      done.push(e);
      host.hurt(e, stat(f, 'hit'), 'snare', _b, _d.subVectors(_b, from).normalize());
      S.enemies.stun?.(e, stat(f, 'hold'));
      from = _b.clone();
      e = host.near(from, 6, null).find((n) => !done.includes(n));
    }
    f.hp = Math.max(1, f.hp - 2);
    S.vfx.ember?.({ pos: _a, count: 10, speed: 3 });
    S.audio.play?.('impact_metal', { pos: f.pos, gain: 0.7, rate: 1.8 });
  }

  function bellTick(f, dt, foes) {
    f.cool -= dt;
    // Damped pendulum; the striker kicks it once every few seconds while anything is in earshot.
    f.swingV += (-f.swing * 14 - f.swingV * 0.55) * dt;
    f.swing += f.swingV * dt;
    f.head.rotation.x = f.swing;
    if (f.cool > 0) return;
    const reach = stat(f, 'reach');
    if (!foes.some((e) => !foeDead(e) && foePos(e).distanceToSquared(f.pos) < reach * reach)) { f.cool = 0.5; return; }
    f.cool = 3.2;
    f.swingV += 2.6 * (f.swing >= 0 ? 1 : -1);
    S.audio.play?.('impact_metal', { pos: f.pos, gain: 2, rate: 0.35 });
    for (const e of foes) if (!foeDead(e) && foePos(e).distanceToSquared(f.pos) < reach * reach) S.enemies.lure?.(e, f);
  }

  function menderTick(f, dt) {
    const reach = stat(f, 'reach');
    f.look -= dt;
    if (f.look <= 0 || (f.job && (!f.job.alive || f.job.hp >= f.job.maxHp))) {
      f.look = 0.5;
      f.job = null;
      let worst = 0.999;
      for (const o of slots) {
        if (o.state !== 'up' || o.pos.distanceToSquared(f.pos) > reach * reach) continue;
        const h = o.hp / o.maxHp;
        if (h < worst) { worst = h; f.job = o; }
      }
    }
    const j = f.job, busy = !!j;
    let yaw = Math.sin(ctx.time.t * 0.35) * 0.4;
    if (busy) {
      j.hp = Math.min(j.maxHp, j.hp + stat(f, 'mend') * dt);
      yaw = (j === f ? Math.sin(ctx.time.t * 1.3) * 0.6 : wrap(Math.atan2(j.pos.x - f.pos.x, j.pos.z - f.pos.z) - f.yaw)) + Math.sin(ctx.time.t * 7) * 0.05;
      f.cool -= dt;
      if (f.cool <= 0) {
        f.cool = 0.09 + Math.random() * 0.12;
        f.head.localToWorld(_a.set(...f.m.tip));
        S.vfx.ember?.({ pos: _a, count: 3, speed: 2.2 });
        if (j !== f) { _b.copy(j.pos); _b.y += 0.6; arcs.add(_a, _b, 0.007, 0.08); }
      }
    }
    f.aim += wrap(yaw - f.aim) * (1 - Math.exp(-3 * dt));
    f.head.rotation.y = f.aim;
  }
  const TICK = { turret: turretTick, snare: snareTick, bell: bellTick, mender: menderTick };

  /**
   * Contact damage for enemies pressed against a fortification. The enemies system may take this over by calling
   * fort.damage() itself and setting `attacksForts`.
   */
  const CLAW = { shard: 16, potter: 22, bellows: 95, lantern: 0, saint: 260 };
  function siege(dt, foes) {
    if (S.enemies.attacksForts) return;
    for (const f of slots) {
      if (!f.alive || f.type === 'snare') continue;
      let sum = 0, who = null;
      for (const e of foes) {
        if (foeDead(e)) continue;
        const r = f.radius + 0.9 + (e.radius || 0.4);
        if (foePos(e).distanceToSquared(f.pos) < r * r) { sum += (CLAW[e.type] || 15) * host.damageScale(); who = e; }
      }
      f.claw = (f.claw || 0) + sum * dt;
      f.clawT = (f.clawT || 0) + dt;
      if (f.clawT > 0.55) { if (f.claw > 0) damage(f, f.claw, who); f.claw = 0; f.clawT = 0; }
    }
  }

  return {
    slots, solid, addSpot, build, upgrade, damage, repair, showGhost, hideGhost, pose, fumes, stat,
    arcsTick: (dt) => arcs.update(dt),
    /** Sky-to-ground lightning for the squall. */
    bolt(from, to) { for (let k = 0; k < 4; k++) arcs.add(from, to, 0.12, 0.3); },
    get standing() { return slots.filter((f) => f.alive); },
    refund: (f) => {
      let paid = 0;
      for (let i = 0; i < f.level; i++) paid += FORTS[f.type].cost[i];
      return Math.round((paid * 0.5 * f.hp) / f.maxHp / 5) * 5;
    },
    scrap(f) {
      setSolid(f, false);
      f.state = 'wreck'; f.t = 0;
      S.audio.play?.('impact_metal', { pos: f.pos });
    },
    /** Jumps to a finished state; used by the bench. */
    force(f, type, level, health = 1) {
      f.type = type; f.level = level; f.maxHp = stat(f, 'hp'); f.hp = f.maxHp * health; f.state = 'up'; f.shown = -1;
      mount(f); setSolid(f, true); pose(f, 1, 1 - health);
    },
    reset() {
      for (const f of slots) {
        setSolid(f, false); hideGhost(f); unmount(f);
        f.type = null; f.level = 0; f.hp = f.maxHp = 0; f.state = 'empty'; f.target = f.job = null; f.claw = 0;
      }
    },
    /** Nearest standing decoy bell that can be heard from `pos`, for enemy targeting. */
    lureAt(pos) {
      let best = null, bd = Infinity;
      for (const f of slots) {
        if (f.type !== 'bell' || f.state !== 'up') continue;
        const d = f.pos.distanceToSquared(pos), r = stat(f, 'reach');
        if (d < r * r && d < bd) { bd = d; best = f; }
      }
      return best;
    },
    update(dt, foes) {
      ready = ready || prepare(higher, 3);
      for (const f of slots) {
        if (f.state === 'building') {
          f.t += dt;
          const k = Math.min(1, f.t / BUILD_TIME);
          pose(f, k, 0);
          if (k >= 1) { f.state = 'up'; f.shown = -1; }
        } else if (f.state === 'wreck') {
          f.t += dt;
          pose(f, 1, 1, Math.min(1, f.t / WRECK_TIME));
          if (f.head) { f.head.rotation.x = damp(f.head.rotation.x, 0, 9, dt); f.headAsm.position.z = 0; }
          if (f.t < 3.5) fumes(f, dt); else quiet(f);
          // Wreckage sinks out of sight, then the plate is free again.
          if (f.t > 5) { f.base.position.y = -(f.t - 5) * 0.35; if (f.neck) f.neck.position.y = f.m.headPivot[1] + f.base.position.y; }
          if (f.t > 6.5) { unmount(f); f.state = 'empty'; f.type = null; f.level = 0; }
        } else if (f.state === 'up') {
          const d = Math.round(dmgOf(f) * 20) / 20;
          if (d !== f.shown) { f.shown = d; pose(f, 1, d); }
          fumes(f, dt);
          TICK[f.type]?.(f, dt, foes);
        }
        if (f.flash > 0) {
          f.flash = Math.max(0, f.flash - dt * 5);
          const j = f.flash * 0.014;
          f.base?.position.set((Math.random() - 0.5) * j, 0, (Math.random() - 0.5) * j);
        }
      }
      siege(dt, foes);
      arcs.update(dt);
    },
    dispose() {
      this.reset();
      slots.forEach((f) => { f.pad.release(); f.root.removeFromParent(); });
      slots.length = 0;
      arcs.dispose(); ghostDepth.dispose(); ghostFill.dispose(); shapes.forEach((g) => g.dispose()); warm.removeFromParent();
    },
  };
}
