/**
 * Effects system. Everything lives in one group; a full fight costs about a dozen draw calls.
 *
 * Contract:   muzzle({pos, dir, weapon, scale}), tracer(a, b, {weapon, width, speed}), impact(p, n, surface, scale),
 *             explosion(p, {radius, kind: 'debris' | 'heat'}), shatter({pos, dir, count, scale, power, color, heat}), decal(p, n, kind, size, life),
 *             ember({pos, count, speed, spread}). impact takes the weapon as a fifth argument: each gun leaves its own mark.
 * Also:       coreBurst(p, {scale}), slag(p, n, size), melee({pos, dir}), ventCold({pos, dir}), footstep(p, {dry, strength}),
 *             stamp(p, {radius, strength}) for a great weight coming down; over 1 m it also cracks the paving,
 *             spawn({kind, pos, dir, from}), light(p, color, peak, range, hold, decay)
 * puddleAt(p): above 0 where the floor shows standing water. impact and footstep ask it themselves.
 * Asked by damage: slagAt(p) is true where a floor pool is drawn and still glows; a gout's emitter.jet.touches(p, r) where its fire is drawn.
 * Handles:    emitter(kind, {pos, dir, level, radius, rate}) for gout, flask (glow, sparks, smoke and light of a thrown ember flask), lob (a light that flies with a thrown clot), pour (slag from a lip: dir = heading, level 0..1 = how open), steam, vent (dir = aim, level = heat left), slag, embers, fire, drip, spray, haze:
 *             move pos/dir, toggle `on`, scale `level`, call release(). veil() for the Lantern: pos, radius, strength, hit(p).
 * Gates:      waterfall({pos, yaw, w, h}), furnace({pos, yaw, w, h, front, back}): standing meshes, built once at load.
 *             In the arena they are placed from the level layout.
 * Arena:      world.emitters and world.roofAt are picked up automatically; clear() leaves those sources running.
 * Weather:    rain(amount 0..1), setCover(roof(x, z) => height | null, floor(x, z) => height)
 * Surfaces:   stone, metal, ceramic, water, wood, core. Weapons: tidebreaker, hullgate, deepline, potter, turret.
 */
import * as THREE from 'three';
import { bakeAtlas } from './atlas.js';
import { ParticleCore, MAX_GLOWS } from './particles.js';
import { Debris } from './debris.js';
import { DecalPool } from './decals.js';
import { LightPool } from './lights.js';
import { Rain } from './rain.js';
import { VeilPool } from './veil.js';
import { Shimmer } from './shimmer.js';
import { JetPool } from './jet.js';
import { RibbonPool } from './ribbon.js';
import { ImpactWater } from './crown.js';
import { SurgePool } from './surge.js';
import { SlagPools } from './slagpool.js';
import { PourPool } from './pour.js';
import { EmitterPool } from './emitters.js';
import { createEffects } from './effects.js';
import { readPuddles } from './puddles.js';
import { Gates } from './gates.js';
import { GATES, WALL, onWall } from '../world/layout.js';

/** Middle of the gap in the sea wall. */
const WALL_MIST = new THREE.Vector3(2, 1.5, -25);

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _size = new THREE.Vector2();
const NONE = Object.freeze({});

let atlasDone = null;
/** Starts baking the sprites. Called early, so that their few shaders do not queue behind the world's. */
export const prepare = (ctx) => (atlasDone ||= bakeAtlas(ctx.renderer, (part) => ctx.loading?.(part)));

export async function create(ctx) {
  const scale = ctx.q.particles ?? 1, rng = ctx.rng.fork(77);
  const atlas = await prepare(ctx);
  const group = new THREE.Group();
  group.name = 'vfx';
  ctx.scene.add(group);

  const core = new ParticleCore(ctx, atlas, rng, Math.round(7000 * Math.max(scale, 0.75)));
  group.add(core.mesh);
  const debris = new Debris(rng, group, scale);
  const decals = new DecalPool(atlas, core.uniforms, rng, group);
  const lights = new LightPool(group);
  const rain = new Rain(core, atlas, rng, group, scale);
  const veils = new VeilPool(core, atlas, group), shimmer = new Shimmer(core, atlas, group);
  const gates = new Gates(core, atlas, group, ctx.q.tier);
  const floorAt = (x, z) => ctx.systems.world?.heightAt?.(x, z) ?? 0;
  // How far a flame gets. It rolls over low cover, so only what also blocks a second, higher and level ray stops it.
  const over = new THREE.Vector3(), level = new THREE.Vector3();
  const jets = new JetPool(core, atlas, group, ctx.q.tier, (pos, dir, max) => {
    const phys = ctx.systems.physics; if (!phys?.raycast || phys.stub) return max;
    const low = phys.raycast(pos, dir, max, 16);   // 16: the world as a shot meets it
    if (!low) return max;
    const near = low.dist, high = phys.raycast(over.copy(pos).setY(pos.y + 0.35), level.copy(dir).setY(Math.max(dir.y, 0)), max, 16);
    return high ? Math.max(near, high.dist) : max;
  });
  const ribbons = new RibbonPool(core, atlas, group), surges = new SurgePool(core, atlas, group), slag = new SlagPools(core, atlas, group), pours = new PourPool(core, atlas, group, floorAt);
  // The materials draw their noise in the background, and nobody asks for a puddle before the first wave.
  const { noise, baked } = ctx.systems.materials ?? {}; let puddles = () => 0;
  if (noise?.value) Promise.resolve(baked).then(() => readPuddles(ctx.renderer, noise.value)).then((read) => { puddles = read; }, (e) => console.error('vfx: puddles:', e));
  const puddleAt = (p) => puddles(p);
  const water = new ImpactWater(core, group);
  const fx = createEffects({ water, camera: ctx.camera, jets, ribbons, surges, slag, pours, core, debris, decals, lights, rng, floorAt, puddleAt, swell: (x, z, s) => ctx.systems.world?.swell?.(x, z, s), scale });
  const emitters = new EmitterPool(fx.STREAMS, lights, scale);

  // Nearby permanent lights also colour the smoke. The list refreshes slowly; choosing the nearest is per frame.
  const fixed = [], own = new Set(lights.slots.map((s) => s.light));
  let scan = 0;
  const collect = (o) => { if (o.isPointLight && !own.has(o) && fixed.length < 64) fixed.push(o); };

  // The brightest effect light also glows in the volumetric haze.
  const halo = ctx.systems.render?.addVolume && !ctx.systems.render.stub
    ? ctx.systems.render.addVolume({ position: new THREE.Vector3(0, -50, 0), color: new THREE.Color(1, 0.4, 0.12), intensity: 0, radius: 6 }) : null;

  function gatherLight(camera) {
    if (halo) {
      let best = lights.slots[0];
      for (const s of lights.slots) if (s.light.intensity * s.haze > best.light.intensity * best.haze) best = s;
      const top = best.light;
      halo.position.copy(top.position); halo.color.copy(top.color); halo.radius = Math.max(top.distance * 0.7, 2); halo.intensity = Math.min(top.intensity * best.haze * 0.02, 3);
    }
    const u = core.uniforms, pos = u.uGlowPos.value, col = u.uGlowCol.value;
    let n = 0;
    for (const s of lights.slots) {
      const l = s.light;
      pos[n].set(l.position.x, l.position.y, l.position.z, l.intensity > 0 ? l.distance : 0);
      col[n++].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity / Math.PI);
    }
    for (; n < MAX_GLOWS; n++) {
      let best = null, near = 900;
      for (const l of fixed) {
        if (!l.visible || l.intensity <= 0 || l.userData.vfxPicked === core.now) continue;
        const d = _w.setFromMatrixPosition(l.matrixWorld).distanceToSquared(camera.position);
        if (d < near) { near = d; best = l; }
      }
      if (!best) { pos[n].w = 0; continue; }
      best.userData.vfxPicked = core.now;
      _w.setFromMatrixPosition(best.matrixWorld);
      pos[n].set(_w.x, _w.y, _w.z, best.distance || 12);
      col[n].set(best.color.r, best.color.g, best.color.b).multiplyScalar(best.intensity / Math.PI);
    }
    const sun = ctx.systems.render?.sun;
    if (sun) {
      u.uSunDir.value.setFromMatrixPosition(sun.matrixWorld).sub(_v.setFromMatrixPosition(sun.target.matrixWorld)).normalize();
      u.uSunCol.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    }
    // How fully the lighthouse looks at the sea wall, which is where the mist stands.
    const world = ctx.systems.world, beam = world?.beamAt?.(WALL_MIST.x, WALL_MIST.z) ?? 0;
    if (beam > 0) u.uBeamDir.value.subVectors(world.lighthouse, WALL_MIST).normalize();
    u.uBeamCol.value.set(1.0, 0.78, 0.50).multiplyScalar(1.3 * beam);
  }

  let flushed = -1;
  function flush() {
    const camera = ctx.camera;
    camera.updateMatrixWorld();
    ctx.renderer.getDrawingBufferSize(_size);
    core.uniforms.uRes.value.copy(_size);
    gatherLight(camera);
    const bore = ctx.systems.weapons?.current?.muzzle;
    if (bore && shimmer.place.w > 0.01) { bore.getWorldPosition(_v); shimmer.place.x = _v.x; shimmer.place.y = _v.y; shimmer.place.z = _v.z; }
    core.flush(camera);
    debris.flush(core.now);
    decals.flush(core.now);
  }
  // The renderer updates world matrices at the start of a frame, after every system has run and before it reads any
  // buffer. Uploading there means a shot fired late in the frame is still visible in that same frame.
  const base = group.updateMatrixWorld;
  group.updateMatrixWorld = function updateMatrixWorld(force) {
    if (flushed !== api.frame) { flushed = api.frame; flush(); }
    base.call(this, force);
  };

  const api = {
    group, atlas, frame: 0,
    muzzle: fx.muzzle,
    tracer: fx.tracer,
    impact: fx.impact,
    explosion: fx.explosion,
    fireBounds: fx.fireBounds,
    shatter: fx.shatter,
    ember: fx.ember,
    decal(p, n, kind = 'stone', size = 0.18, life = 30) { decals.add(p.x, p.y, p.z, n.x, n.y, n.z, kind, size, life, 1, Math.max(0.1, size * 0.08)); },
    coreBurst: fx.coreBurst,
    slag(p, n, size = 0.4, life = 7) { fx.slagMark(p.x, p.y, p.z, n.x, n.y, n.z, size, life); },
    slagAt: fx.slagAt, puddleAt,
    melee: fx.melee,
    ventCold: fx.ventCold,
    shimmer,
    footstep: fx.footstep, stamp: fx.stamp,
    spawn: fx.spawn,
    light(p, color, peak, range = 8, hold = 0.03, decay = 0.1) { lights.flash(p.x, p.y, p.z, color, peak, range, hold, decay); },
    emitter(kind, o = NONE) { return emitters.acquire(kind, o); },
    veil() { return veils.acquire(); },
    waterfall(o) { return gates.water(o); },
    furnace(o) { return gates.fire(o); },
    rain(amount) { rain.target = amount; },
    setCover(roof, floor = floorAt) { rain.setCover(roof, floor); },
    get stats() { return { particles: core.drawn, live: core.count, capacity: core.cap }; },
    clear() { core.clear(); debris.clear(); decals.clear(); lights.clear(); veils.clear(); emitters.clear(); jets.reset(); ribbons.clear(); surges.clear(); water.clear(); slag.clear(); pours.clear(); fx.reset(); },
    update(dt) {
      api.frame++;
      // Kept in float precision: birth times are stored as floats, and a rounding gap would hide an effect's first frame.
      core.now = Math.fround(core.now + dt);
      debris.now = decals.now = core.now;
      if ((scan -= dt) <= 0) { scan = 3; fixed.length = 0; ctx.scene.traverseVisible(collect); }
      lights.update(dt, core.now);
      emitters.update(dt, ctx.camera);
      const her = ctx.systems.player;
      core.uniforms.uClear.value = her?.pos ? (her.aiming ? 1 : 0.6) : 0;
      if (her?.pos) jets.body.set(her.pos.x, her.pos.y, her.pos.z, her.crouched ? 1.05 : 1.7);
      jets.update(dt); pours.update(dt); water.update();
      rain.update(dt, ctx.camera);
      veils.update(dt);
      const arms = ctx.systems.weapons;
      if (arms?.hud) shimmer.level = arms.hud.banked || 0;
      shimmer.update(dt);
    },
    dispose() { ctx.scene.remove(group); water.dispose(); atlas.dispose(); },
  };

  const world = ctx.systems.world;
  if (world && !world.stub) {
    const up = new THREE.Vector3(0, 1, 0), cast = ctx.systems.physics?.raycast && !ctx.systems.physics.stub ? ctx.systems.physics : null;
    api.setCover(world.roofAt ? (x, z) => world.roofAt(x, z) : cast ? (x, z) => {
      const hit = cast.raycast(_v.set(x, floorAt(x, z) + 2.6, z), up, 30, 1);
      return hit ? (hit.point ? hit.point.y : 9) : null;
    } : null);
    gates.adopt(GATES, WALL, onWall);
    const KIND = { ember: 'embers' };
    for (const s of world.emitters || []) {
      const e = emitters.acquire(KIND[s.kind] || s.kind, s);
      if (e) e.keep = true;
    }
    const haze = emitters.acquire('haze', { pos: up.clone().setY(0), radius: 26 });
    if (haze) haze.keep = true;
    api.rain(1);
    rain.amount = 1;
  } else api.setCover(null);
  fx.warm();
  return api;
}

