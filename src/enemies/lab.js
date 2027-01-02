/**
 * Kilnborn bench: lab.html?sys=enemies&view=<name>[&with=physics,vfx][&phase=0..1][&turn=degrees][&lod=0..2]
 *
 *   lineup     all five beside a 2.0 m post
 *   shard, potter, bellows, lantern, saint     one figure; add &from=front|side|back|head|low|far for the camera
 *   shell      close on a Potter's chest plate            damaged    all five with cracked and missing shells
 *   attack     &type=potter|shard|bellows|lantern|saint &act=... held at &phase
 *              acts: aim, fire (0..0.4 charge, then a shot), leap, slash, gout, slam, stamp, pour, lob, stagger, veil
 *   walk       &type=... &speed= metres per second; Saint options &from=tread|stride
 *   port       close on the Saint's exposed furnace with its front plate gone
 *   death      &type=... killed at the start; needs &with=physics
 *   horde      24 live enemies hunting a dummy target; window.__cw.bench.report gives timings
 * window.__cw.bench: look(name), pose(phase), view(name, overrides)
 * window.__cw.bench.cover(types): share of each visible outline that shots register on, standing and walking, from
 *              four sides at 9 m, and the share of the space over 8 cm clear of it that registers as well (spill); needs &with=physics
 */
import * as THREE from 'three';
import { coverage } from './hull.js';
import { MUZZLE } from './models/potter.js';
import { clamp, kick, LEAP } from './motion/common.js';

const ACTS = { shard: 'leap', potter: 'aim', bellows: 'gout', lantern: 'veil', saint: 'pour' };
const _m = new THREE.Vector3(), _d = new THREE.Vector3();
const HEIGHT = { shard: 1.45, potter: 1.9, bellows: 2.6, lantern: 2.9, saint: 5 };
const AHEAD = { shard: [0.6, 0.72], bellows: [0.75, 1.75] }; // where a head sits that is thrust forward: metres ahead, and up

export async function lab(ctx, api) {
  const S = ctx.systems, bench = (ctx.bench = { look, pose, view, cover, report: null });
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  // The shared sun sits behind anything facing +Z, so figures turn to stand in three-quarter light.
  const SUNNY = 2.65;
  let opt = {}, cast = [], post = null, samples = [], cycle = 0;

  // Systems the bench was not asked to load are absent here, whereas the game puts stubs in their place.
  for (const name of ['physics', 'vfx', 'audio', 'weapons', 'world']) S[name] ||= { stub: true };
  // The bench uses long lenses, which would otherwise count as aiming and blur whatever is not at the centre.
  S.render.setGrade?.({ dof: 0 });

  function shoot(from, to, fov = 34) {
    ctx.camera.position.copy(from); ctx.camera.fov = fov; ctx.camera.updateProjectionMatrix();
    ctx.controls.target.copy(to); ctx.controls.update(); S.render.cut?.();
  }

  /** Cameras relative to the figure's own front, scaled to its height. */
  function look(name = 'front', type = opt.type || 'potter', at = v(0, 0, 0)) {
    const h = HEIGHT[type], yaw = cast[0]?.yaw ?? SUNNY;
    if (name === 'tread' && type === 'saint') {
      const [x, z] = cast[0].spec.homes[0], c = Math.cos(yaw), s = Math.sin(yaw);
      const leg = v(at.x + x * c + z * s, 0.68, at.z - x * s + z * c);
      shoot(v(leg.x + 3.9 * s, 0.64, leg.z + 3.9 * c), leg, 33);
      return;
    }
    const [a, r, y, ty, fov] = {
      stride: [0.36, 2.64, 0.46, 0.61, 35], tread: [0.4, 1.0, 0.1, 0.13, 25],
      front: [0.45, 2.1, 0.62, 0.5, 34], side: [1.5, 2.1, 0.55, 0.5, 34], back: [2.75, 2.1, 0.7, 0.5, 34],
      head: [0.4, 0.75, 0.92, 0.84, 30], low: [0.3, 1.5, 0.1, 0.55, 45], far: [0.4, 15, 1.2, 0.5, 24], close: [0.3, 0.55, 0.72, 0.68, 30],
    }[name];
    const d = Math.max(r * h, 0.9);
    if (name === 'head' && AHEAD[type]) { const [fwd, up] = AHEAD[type]; shoot(v(at.x + Math.sin(yaw) * fwd + Math.sin(yaw + a) * d, up + 0.15, at.z + Math.cos(yaw) * fwd + Math.cos(yaw + a) * d), v(at.x + Math.sin(yaw) * fwd, up, at.z + Math.cos(yaw) * fwd), fov); return; }
    shoot(v(at.x + Math.sin(yaw + a) * d, y * h, at.z + Math.cos(yaw + a) * d), v(at.x, ty * h, at.z), fov);
  }

  const put = (type, x, z = 0, yaw = SUNNY) => {
    const e = api.spawn(type, v(x, 0, z), { puppet: true, yaw });
    e.look.set(x + Math.sin(yaw) * 9, 1.4, z + Math.cos(yaw) * 9);
    cast.push(e);
    return e;
  };

  function hurt(e, seed) {
    const r = ctx.rng.fork(seed);
    e.plates.forEach((p, i) => { e.pose.damage[p.i] = r.range(0.35, 0.95); if (i % 3 === seed % 3) p.state = 2; });
  }

  function pose(k = 0) {
    for (const e of cast) {
      const act = opt.act || ACTS[e.type];
      if (act === 'aim' || act === 'fire') e.aimW = 1;
      else if (act === 'veil') e.veil = 1;
      else { e.begin(act, 1); e.act.k = k; e.act.hold = true; }
      if (act === 'leap') e.rise = Math.max(0, Math.sin(Math.min(1, Math.max(0, (k - LEAP.go) / LEAP.air)) * Math.PI)) * 0.85;
      if (act === 'stagger') e.staggered = true;
      e.hot = (act === 'leap' && k < LEAP.go) || (act === 'lob' && k < 0.5) || (act === 'pour' && k < 0.8) ? clamp(k / 0.15) : 0;
    }
  }

  function view(name, o = {}) {
    api.clear(); cast = []; samples = [];
    opt = { ...Object.fromEntries(ctx.params), ...o };
    api.forceLod = opt.lod === undefined ? undefined : Number(opt.lod);
    const yaw = SUNNY + (Number(opt.turn) || 0) * (Math.PI / 180);
    if (post) post.visible = name === 'lineup';
    if (name === 'lineup' || name === 'damaged') {
      const row = [['shard', -5.2], ['potter', -3.3], ['bellows', -0.9], ['lantern', 1.5], ['saint', 5.2]], c = Math.cos(SUNNY), s = Math.sin(SUNNY);
      row.forEach(([t, x], i) => { const e = put(t, x * c, -x * s, yaw); if (name === 'damaged') hurt(e, i + 3); });
      shoot(v(Math.sin(SUNNY) * 17 + 0.3 * c, 2.6, Math.cos(SUNNY) * 17 - 0.3 * s), v(0.6 * c, 2.3, -0.6 * s), 42);
    } else if (name === 'port') {
      opt.type = 'saint';
      const e = put(opt.type, 0, 0, yaw);
      e.plate.coreF.state = 2;
      shoot(v(Math.sin(yaw + 0.07) * 4.8, 2.25, Math.cos(yaw + 0.07) * 4.8), v(0, 3.06, 0), 32);
    } else if (name === 'horde') {
      const kinds = ['potter', 'shard', 'potter', 'shard', 'bellows', 'potter', 'lantern', 'shard'];
      for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.28, r = 9 + (i % 3) * 3; api.spawn(kinds[i % 8], v(Math.sin(a) * r, 0, Math.cos(a) * r), {}); }
      shoot(v(0, 6, 19), v(0, 0.8, 0), 55);
    } else if (name === 'attack') { opt.type ||= 'potter'; put(opt.type, 0, 0, yaw); pose(Number(opt.phase) || 0); look(opt.from || 'side', opt.type); }
    else if (name === 'walk') {
      opt.type ||= 'potter'; const e = put(opt.type, 0, 0, yaw), sp = Number(opt.speed) || 1.4;
      e.vel.set(Math.sin(yaw) * sp, 0, Math.cos(yaw) * sp); e.was.copy(e.vel); look(opt.from || 'side', opt.type);
    } else if (name === 'death') {
      opt.type ||= 'potter'; const e = put(opt.type, 0, 0, yaw); look(opt.from || 'front', opt.type);
      if (opt.type !== 'saint') e.hp = 1;
      const kill = (part) => api.damage(e, { point: v(0, HEIGHT[opt.type] * 0.65, 0), normal: v(0, 0, 1), dir: v(-Math.sin(yaw), 0.1, -Math.cos(yaw)), damage: opt.type === 'saint' ? 1e5 : 150, part, weapon: 'tidebreaker', source: 'player' });
      // The Saint only falls once its three cores are broken.
      setTimeout(() => (opt.type === 'saint' ? ['core0', 'core1', 'core2', 'body'] : ['chest']).forEach(kill), Number(opt.delay) || 1500);
    } else {
      const type = name === 'shell' ? 'potter' : HEIGHT[name] ? name : 'potter';
      opt.type = type; put(type, 0, 0, yaw); look(name === 'shell' ? 'close' : opt.from || 'front', type);
    }
  }

  async function cover(types = Object.keys(HEIGHT)) {
    const out = {}, frame = () => new Promise((r) => requestAnimationFrame(r));
    for (const type of types) for (const speed of [0, 1]) {
      view(speed ? 'walk' : type, { type, speed: type === 'shard' ? 4 : 1.4 });
      const e = cast[0], sum = { points: 0, hits: 0, spill: 0, worst: 1, parts: {}, volumes: e.volumes.length };
      for (let i = 0; i < 12; i++) {
        const a = i * 1.571 + 0.35;
        shoot(v(e.pos.x + Math.sin(a) * 9, 1.7, e.pos.z + Math.cos(a) * 9), v(e.pos.x, HEIGHT[type] * 0.5, e.pos.z), 45);
        for (let k = 0; k < 7; k++) await frame();
        const r = coverage(ctx, e, api.crowds[type].lods[0].geometry);
        sum.points += r.points; sum.hits += r.hits; sum.spill += r.spill / 12; sum.worst = Math.min(sum.worst, r.share);
        for (const [p, n] of Object.entries(r.parts)) sum.parts[p] = (sum.parts[p] || 0) + n;
      }
      out[`${type} ${speed ? 'walking' : 'standing'}`] = { share: +((sum.hits / sum.points) * 100).toFixed(2), worst: +(sum.worst * 100).toFixed(2), spill: +(sum.spill * 100).toFixed(1), points: sum.points, volumes: sum.volumes, parts: sum.parts };
    }
    return out;
  }

  // Two metre reference post for the line-up.
  post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2, 0.06), new THREE.MeshStandardMaterial({ color: 0xb5a78a, roughness: 0.8 }));
  post.position.set(-4.3 * Math.cos(SUNNY), 1, 4.3 * Math.sin(SUNNY)); post.castShadow = true;
  ctx.scene.add(post);
  if (!S.player) S.player = { stub: true, pos: v(0, 0, 0), hp: 100, damage() {} };

  view(ctx.params.get('view') || 'lineup');
  return {
    update() {
      for (const e of cast) if (e.hot) e.primed = e.hot;
      if (opt.act === 'fire') {
        // Charge for half a second, then five rounds, over and over.
        const was = cycle, e = cast[0];
        cycle = (cycle + ctx.time.dt) % 2.4;
        if (e && !e.dead) {
          if (cycle < 0.5) e.primed = Math.max(e.primed, cycle / 0.45);
          for (let i = 0; i < 5; i++) if (was < 0.5 + i * 0.135 && cycle >= 0.5 + i * 0.135) { kick(e, 4, 30); kick(e, 5, -0.7); kick(e, 7, -0.5); e.primed = 0.45; e.point('gun', ...MUZZLE, _m); S.vfx.muzzle?.({ pos: _m, dir: e.dir('gun', 0, 0, 1, _d), weapon: 'potter' }); }
        }
      }
      if ((opt.view || '') === 'walk' || cast.some((e) => e.puppet && e.vel.lengthSq() > 0)) {
        // Track the moving figure so planted feet can be checked against a fixed floor.
        for (const e of cast) {
          if (e.dead) continue;
          const dt = ctx.time.dt, w = e.vel.length();
          e.pos.addScaledVector(e.vel, dt); ctx.camera.position.addScaledVector(e.vel, dt); ctx.controls.target.addScaledVector(e.vel, dt);
          e.look.set(e.pos.x + e.vel.x * 5 / w, 1.4, e.pos.z + e.vel.z * 5 / w);
        }
      }
      const t = api.stats, total = t.think + t.pose + t.write;
      samples.push(total); if (samples.length > 240) samples.shift();
      const sorted = [...samples].sort((a, b) => a - b), pick = (q) => +sorted[Math.floor((sorted.length - 1) * q)].toFixed(3);
      bench.report = {
        load: t.load, alive: api.list.length, drawn: t.drawn, ms: { median: pick(0.5), p95: pick(0.95), max: pick(1) }, last: { think: +t.think.toFixed(3), pose: +t.pose.toFixed(3), write: +t.write.toFixed(3) },
        tris: Object.fromEntries(Object.entries(api.crowds).map(([k, c]) => [k, c.lods.map((m) => m.userData.tris)])), calls: ctx.renderer.info.render.calls,
      };
    },
  };
}
