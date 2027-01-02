/**
 * Effects bench: lab.html?sys=vfx&view=<name>[&t=<seconds>]
 * With t the effect is fired, stepped to that age at 60 Hz and frozen. Without it, it repeats in real time.
 *
 *   muzzle  muzzleside  hullgate  deepline  potter  tracer
 *   stone  metal  ceramic  water  wood  core  decals  marks (every gun on stone and metal)
 *   explosion  explosionwide  threeblasts  trails  debris  flare  shatter  coreburst  slag  melee  vent  ventlow  ventcold  shimmer
 *   gout  goutside  steam  fire  drip  veil  footstep  sluice  gantry  kiln
 *   waterfall  furnace  breaker   the standing arena effects
 *   rain  ambient  heavy     (stress; `heavy` keeps a full fight going)
 *   atlas   the sprite sheets themselves (&page=0..9)
 *
 * From the console: __fx(view, t) restages, __gpu(seconds) resolves to measured GPU cost of the effects alone.
 */
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), OUT = V(0, 0, 1);
const WALL = { stone: -3, metal: -1, ceramic: 1, wood: 3 };

export async function lab(ctx, api) {
  const { scene, camera, controls, params, rng } = ctx;
  const mats = ctx.systems.materials;
  const box = (w, h, d, x, y, z, color, rough, metal = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m;
  };
  box(1.9, 2.4, 0.3, WALL.stone, 1.2, -2, 0x3a4043, 0.75);
  box(1.9, 2.4, 0.3, WALL.metal, 1.2, -2, 0x4a4540, 0.42, 0.9);
  box(1.9, 2.4, 0.3, WALL.ceramic, 1.2, -2, 0xcfccbe, 0.2);
  box(1.9, 2.4, 0.3, WALL.wood, 1.2, -2, 0x59442f, 0.8);
  box(1, 1, 1, 6.5, 0.5, -3, 0x33393b, 0.7);
  box(0.55, 1.95, 0.4, -6.2, 0.975, -3, 0x4a4b48, 0.6);     // person-sized post, for scale
  const pool = box(3.2, 0.04, 2.4, 0, 0.0, 3.2, 0x10181a, 0.06);
  pool.castShadow = false;

  const gun = V(0, 1.35, 0.8);
  const fire = (weapon, dir = V(1, 0, 0), k = 1) => { api.muzzle({ pos: gun, dir, weapon, scale: k }); };
  const hit = (s, n = 1) => () => { for (let i = 0; i < n; i++) api.impact(V(WALL[s] + (i ? rng.range(-0.7, 0.7) : 0), 1.3 + (i ? rng.range(-0.7, 0.7) : 0), -1.85), OUT, s); };
  const stream = (kind, o) => () => { api.emitter(kind, o); };
  let mover = null;
  const built = {};
  const standing = (name, make) => { (built[name] ||= make()).visible = true; };

  const VIEWS = {
    muzzle: { cam: [[-1.5, 1.75, 2.6], [0.5, 1.3, 0.3], 50], go: () => fire('tidebreaker', V(0.55, 0, -1).normalize()), every: 0.1 },
    muzzleside: { cam: [[0.3, 1.45, 2.9], [0.3, 1.35, 0], 40], go: () => fire('tidebreaker'), every: 0.1 },
    hullgate: { cam: [[0.3, 1.55, 3.6], [0.5, 1.35, 0], 42], go: () => fire('hullgate'), every: 1 },
    deepline: { cam: [[-1.6, 1.8, 3.6], [1.2, 1.3, -0.4], 50], go: () => { fire('deepline', V(0.8, 0, -0.6)); api.tracer(gun, V(24.8, 1.35, -17.8), { weapon: 'deepline' }); }, every: 1.6 },
    potter: { cam: [[2.6, 1.5, 2.8], [0, 1.35, 0.8], 45], go: () => fire('potter', V(0.9, 0, 0.44)), every: 0.4 },
    tracer: { cam: [[-0.6, 1.7, 4.2], [1, 1.4, -3], 60], go: () => { api.tracer(V(0.4, 1.4, 2.6), V(1.4, 1.5, -16)); api.tracer(V(3.6, 1.7, -14), V(-1, 1.5, 3), { weapon: 'potter' }); }, every: 0.2 },
    stone: { cam: [[-2.1, 1.5, -0.2], [-3, 1.25, -1.9], 45], go: hit('stone'), every: 1.2 },
    metal: { cam: [[-0.1, 1.5, -0.2], [-1, 1.2, -1.9], 48], go: hit('metal'), every: 1 },
    ceramic: { cam: [[1.9, 1.5, -0.2], [1, 1.2, -1.9], 45], go: hit('ceramic'), every: 1.2 },
    wood: { cam: [[3.9, 1.5, -0.2], [3, 1.2, -1.9], 45], go: hit('wood'), every: 1.2 },
    water: { cam: [[0.7, 0.9, 5.1], [0, 0.3, 3.2], 42], go: () => api.impact(V(0, 0.02, 3.2), UP, 'water'), every: 1.2 },
    core: { cam: [[0.6, 1.5, 2.4], [0, 1.0, 0], 50], go: () => api.impact(V(0, 1.2, 0), OUT, 'core'), every: 1 },
    decals: { cam: [[0, 1.5, 3.0], [0, 1.1, -2], 60], go: () => { for (const s in WALL) hit(s, 9)(); api.decal(V(0, 0, 0.4), UP, 'scorch', 2.4); api.decal(V(1.9, 0, 0.6), UP, 'crater', 0.9); api.decal(V(-1.9, 0, 0.6), UP, 'gouge', 0.6); }, every: 9 },
    marks: { cam: [[-2, 1.5, 1.7], [-2, 1.15, -2], 50], go: () => ['tidebreaker', 'hullgate', 'deepline'].forEach((w, i) => { for (const s of ['stone', 'metal']) for (let n = w === 'hullgate' ? 6 : 1; n--;) api.impact(V(WALL[s] - 0.55 + i * 0.55 + (w === 'hullgate' ? rng.range(-0.2, 0.2) : 0), 1.3 + (w === 'hullgate' ? rng.range(-0.25, 0.25) : 0), -1.85), OUT, s, w === 'hullgate' ? 0.75 : 1, w); }), every: 4 },
    explosion: { cam: [[2.4, 1.9, 9.5], [0, 1.5, 0.4], 50], go: () => api.explosion(V(0, 0.2, 0.8), { radius: 4.5 }), every: 4 },
    explosionwide: { cam: [[-7, 2.2, 14], [0, 2, 0.4], 58], go: () => api.explosion(V(0, 0.2, 0.8), { radius: 4.5 }), every: 4 },
    threeblasts: { cam: [[2.4, 1.9, 9.5], [0, 1.5, 0.4], 62], go: () => { for (const x of [-3, 0, 3]) api.explosion(V(x, 0.2, 0.8 - Math.abs(x) * 0.4), { radius: 4.5 }); }, every: 4 },
    trails: { cam: [[0, 1.0, 7], [0, 2.3, 0.4], 60], go: () => api.explosion(V(0, 0.2, 0.8), { radius: 4.5 }), every: 4 },
    debris: { cam: [[1.8, 1.6, 5.4], [0, 0.8, 0.4], 50], go: () => api.explosion(V(0, 0.3, 0.8), { radius: 1.8, kind: 'debris' }), every: 3 },
    flare: { cam: [[1.8, 1.6, 5.4], [0, 0.8, 0.4], 50], go: () => api.explosion(V(0, 0.1, 0.8), { radius: 3, kind: 'heat' }), every: 2 },
    shatter: { cam: [[1.2, 1.5, 3.4], [0, 0.8, 0.4], 48], go: () => api.shatter({ pos: V(0, 1.3, 0.4), dir: V(0.3, 0.2, 1), count: 18, color: rng() < 0.4 ? 'celadon' : 'white' }), every: 2.4 },
    coreburst: { cam: [[1.4, 1.6, 4.6], [0, 1.0, 0.4], 50], go: () => api.coreBurst(V(0, 1.2, 0.4), { scale: 1 }), every: 3 },
    slag: { cam: [[0.7, 1.0, 2.4], [0, 0.3, 0.4], 48], go: stream('slag', { pos: V(0, 2.2, 0.4), radius: 0.25, rate: 2 }), stream: true },
    melee: { cam: [[-1.5, 1.7, 2.6], [0, 1.2, 0], 50], go: () => api.melee({ pos: V(0, 1.25, 0), dir: V(0.25, 0, -1) }), every: 1.4 },
    vent: { cam: [[0.55, 1.70, 3.3], [0.35, 1.45, -4], 62], go: stream('vent', { pos: gun, dir: V(0, 0, -1), level: 1 }), stream: true },
    ventlow: { cam: [[2.6, 1.9, 2.4], [0, 1.1, -0.2], 55], go: stream('vent', { pos: gun, dir: V(0, 0, -1), level: 0.25 }), stream: true },
    ventcold: { cam: [[-0.9, 1.75, 2.8], [0, 1.35, 0.6], 46], go: () => api.ventCold({ pos: gun }), every: 1.2 },
    shimmer: { cam: [[0.55, 1.70, 2.8], [0.1, 1.5, 0], 42], go: () => { api.shimmer.place.set(0, 1.35, 0.8, 0); api.shimmer.level = 1; }, stream: true },
    gout: { cam: [[-2.2, 1.8, 5.8], [2.2, 1.1, -0.4], 60], go: stream('gout', { pos: V(-2.4, 1.35, 0.4), dir: V(1, -0.05, 0.05) }), stream: true },
    goutside: { cam: [[7.6, 1.6, 3.4], [-1, 1.2, 0.2], 55], go: stream('gout', { pos: V(-2.4, 1.35, 0.4), dir: V(1, -0.05, 0.05) }), stream: true },
    steam: { cam: [[0.6, 1.5, 4.4], [0, 1.3, 0.4], 50], go: stream('steam', { pos: V(-0.9, 0.5, 0.4), dir: V(0.6, 1, 0) }), stream: true },
    fire: { cam: [[0.4, 1.4, 4], [0, 1, 0.4], 50], go: stream('fire', { pos: V(0, 0.1, 0.4), radius: 0.45, level: 1.2 }), stream: true },
    drip: { cam: [[0.4, 0.6, 4.6], [0, 0.35, 3.2], 38], go: stream('drip', { pos: V(0, 1.6, 3.2), radius: 0.35, rate: 3 }), stream: true },
    veil: { cam: [[0.6, 1.6, 4.4], [0, 1.2, 0], 45], stream: true, go: () => { mover = api.veil(); mover.pos.set(0, 1.1, 0.2); mover.radius.set(0.85, 1.25, 0.85); } },
    footstep: { cam: [[0.6, 0.75, 4.7], [0, 0.12, 3.2], 38], go: () => api.footstep(V(0, 0.02, 3.2), {}), every: 0.5 },
    sluice: { cam: [[4.2, 1.8, 5], [0, 1, -1], 56], go: () => { VIEWS.waterfall.go(); api.spawn({ kind: 'sluice', pos: V(0, 0, 0.8), dir: OUT }); }, every: 3 },
    waterfall: { cam: [[1.6, 1.7, 6], [0, 1.1, 0], 48], stream: true, go: () => {
      standing('water', () => api.waterfall({ pos: V(0, 0, 0.6), w: 3.4, h: 2.8 })); api.emitter('spray', { pos: V(0, 0.13, 1.6), dir: OUT, radius: 1.6 });
    } },
    furnace: { cam: [[1.4, 1.7, 5.4], [0, 1.4, 0], 48], stream: true, go: () => standing('fire', () => api.furnace({ pos: V(0, 0, 0.8), w: 3.4, h: 3.3, front: 0.4, back: -2.2 })) },
    gantry: { cam: [[2, 1.7, 5.4], [0, 1, 0.4], 56], go: () => api.spawn({ kind: 'gantry', pos: V(0, 0, 0.6), dir: OUT, from: V(0, 5, 0.6) }), every: 2.4 },
    kiln: { cam: [[3.2, 1.8, 6], [0, 1.3, -0.6], 56], go: () => api.spawn({ kind: 'kiln', pos: V(0, 0, -1.6), dir: OUT }), every: 3 },
    rain: { cam: [[0.8, 1.7, 6.4], [0, 1.2, -3], 62], go: () => api.rain(1), stream: true },
    ambient: { cam: [[2.8, 1.7, 8], [0, 1.5, -2], 62], stream: true, go: () => {
      api.rain(0.8);
      api.emitter('fire', { pos: V(-3.4, 0.1, 0.8), radius: 0.5, level: 1.3 }); api.emitter('embers', { pos: V(-3.4, 0.6, 0.8), radius: 0.8 });
      api.emitter('steam', { pos: V(3.8, 0.4, -1), dir: V(-0.3, 1, 0.3) }); api.emitter('drip', { pos: V(1, 3, 3.2), radius: 1 });
      api.emitter('spray', { pos: V(0, 0.15, -1), dir: OUT, radius: 0.8 }); api.emitter('haze', { pos: V(0, 0, 0), radius: 10 });
    } },
    heavy: { cam: [[2.4, 1.8, 10], [0, 1.5, -2], 62], stream: true, go: () => { VIEWS.ambient.go(); api.emitter('gout', { pos: V(-5, 1.4, -0.5), dir: V(1, -0.05, 0.25) }); battle = 1; } },
    breaker: { cam: [[0, 1.8, 9], [0, 1.2, -1], 56], stream: true, go: () => {
      // Stage the first crest immediately. The emitter schedules subsequent waves as in play.
      const wave = api.emitter('breaker', { pos: V(0, -0.1, -2), dir: OUT, radius: 4 });
      if (wave) { wave.due = 0; wave.told = true; }
    } },
    atlas: { cam: [[0, 1.5, 6], [0, 1.5, 0], 45], go: () => {} },
  };

  let battle = 0, beat = 0;
  function fight(dt) {
    beat += dt;
    if (beat < 0.1) return;
    beat = 0; battle++;
    const kinds = Object.keys(WALL), s = kinds[battle % 4], p = V(WALL[s] + rng.range(-0.8, 0.8), rng.range(0.4, 2.1), -1.85);
    fire('tidebreaker', V(0.2, 0, -1).normalize()); api.tracer(gun, p); api.impact(p, OUT, s);
    if (battle % 3 === 0) { const g = V(rng.range(-4, 4), 1.4, -6); api.muzzle({ pos: g, dir: OUT, weapon: 'potter' }); api.tracer(g, V(rng.range(-2, 2), 1.4, 8), { weapon: 'potter' }); }
    if (battle % 25 === 5) api.explosion(V(rng.range(-3, 3), 0.2, rng.range(-1, 2)), { radius: 4.5 });
    if (battle % 11 === 4) api.shatter({ pos: V(rng.range(-3, 3), 1.2, 0), dir: V(0, 0.2, 1) });
    if (battle % 31 === 9) api.coreBurst(V(rng.range(-3, 3), 1.2, 0));
  }

  const step = api.update;
  let view = params.get('view') || 'explosion', since = 0;
  const setCamera = ([from, to, fov]) => {
    camera.position.set(...from); controls.target.set(...to); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(controls.target);
    ctx.systems.render.cut?.();
  };
  const tick = (dt) => { if (battle) fight(dt); step.call(api, dt); };

  function stage(name, t) {
    view = VIEWS[name] ? name : 'explosion';
    battle = 0; mover = null; api.shimmer.level = 0; api.rain(0); api.clear();
    for (const k in built) built[k].visible = false;
    setCamera(VIEWS[view].cam);
    VIEWS[view].go();
    since = 0;
    if (t === undefined || t === null || Number.isNaN(t)) { api.update = tick; return; }
    // The first displayed frame has age zero, exactly as in play.
    const n = Math.round(t * 60);
    api.frame++;
    for (let i = 0; i < n; i++) tick(1 / 60);
    api.update = () => {};
  }
  window.__fx = stage;

  if (view === 'atlas') {
    const page = Number(params.get('page')) || 0;
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
        uniforms: { uA: { value: api.atlas.a }, uB: { value: api.atlas.b }, uL: { value: page * 16 + i } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2DArray uA, uB; uniform float uL; varying vec2 vUv;
          void main(){ vec4 a = texture(uA, vec3(vUv, uL)), b = texture(uB, vec3(vUv, uL));
          vec3 lit = vec3(1.0, 0.85, 0.7) * (a.r * 0.5 + a.b * 0.7) + vec3(0.2, 0.3, 0.4) * (a.g + b.r) * 0.5;
          vec3 c = lit * b.a + vec3(0.05, 0.07, 0.08) * (1.0 - b.a) + vec3(3.0, 1.1, 0.25) * b.b * 0.5; gl_FragColor = vec4(c, 1.0); }`,
      }));
      m.position.set(-2.85 + (i % 8) * 1.02 * 0.8, 2.6 - Math.floor(i / 8) * 1.1, 1.5); m.scale.setScalar(0.8);
      m.material.userData.cwPrepass = true; scene.add(m);
    }
  }

  /** Average GPU time of the effect draws alone, from timer queries wrapped around each vfx mesh. */
  window.__gpu = async (seconds = 3) => {
    const gl = ctx.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return 'no timer queries';
    const meshes = api.group.children.filter((o) => o.isMesh), undo = [], sum = {}, pending = [];
    let frames = 0, calls = 0, peak = 0;
    for (const m of meshes) {
      const before = m.onBeforeRender, after = m.onAfterRender;
      let q = null;
      m.onBeforeRender = () => { calls++; if (!gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); } };
      m.onAfterRender = () => { if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push([m.name, q, frames]); q = null; } };
      undo.push(() => { m.onBeforeRender = before; m.onAfterRender = after; });
    }
    let cpu = 0; const u = api.update;
    api.update = (dt) => { const t = performance.now(); u(dt); cpu += performance.now() - t; frames++; peak = Math.max(peak, api.stats.particles); };
    await new Promise((r) => setTimeout(r, seconds * 1000));
    undo.forEach((f) => f()); api.update = u;
    await new Promise((r) => setTimeout(r, 400));
    const perFrame = {};
    for (const [name, q, f] of pending) {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) continue;
      const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      sum[name] = (sum[name] || 0) + ms; perFrame[f] = (perFrame[f] || 0) + ms;
    }
    const v = Object.values(perFrame).sort((a, b) => a - b), total = v.reduce((a, b) => a + b, 0);
    for (const k in sum) sum[k] = +(sum[k] / frames).toFixed(3);
    return { frames, meanMs: +(total / frames).toFixed(3), p95: +(v[Math.floor(v.length * 0.95)] || 0).toFixed(3), callsPerFrame: +(calls / frames).toFixed(1), updateCpuMs: +(cpu / frames).toFixed(3), peakParticles: peak, sum };
  };

  stage(view, params.has('t') ? parseFloat(params.get('t')) : undefined);

  return {
    update(dt) {
      if (mover) { since += dt; if (since > 1.6) { since = 0; mover.hit?.(V(0.4, 1.5, 1)); } return; }
      const v = VIEWS[view];
      if (v.stream || api.update !== tick) return;
      since += dt;
      if (since >= v.every) { since = 0; v.go(); }
    },
  };
}

