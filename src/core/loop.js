/** System loading, fault isolation and the frame loop. */

const STUBS = {
  materials: (ctx) => {
    const cache = new Map();
    return {
      stub: true, noise: {}, applyWet: (m) => m,
      get(name) {
        if (!cache.has(name)) cache.set(name, new ctx.THREE.MeshStandardMaterial({ color: 0x6d7674, roughness: 0.7 }));
        return cache.get(name);
      },
    };
  },
  render: (ctx) => ({
    stub: true, sun: null, addShake() {}, pulse() {}, setGrade() {},
    setSize(w, h) { ctx.renderer.setSize(w, h, false); },
    render() { ctx.renderer.render(ctx.scene, ctx.camera); },
  }),
  world: (ctx) => ({
    stub: true, group: new ctx.THREE.Group(), colliders: [], covers: [], spawns: [], fortSpots: [],
    heightAt: () => 0, nav: null, playerStart: { pos: new ctx.THREE.Vector3(0, 0, 14), yaw: Math.PI },
  }),
};

/** Any method called on a missing system does nothing, so one failure cannot take the game down. */
function noop(name) {
  return new Proxy({ stub: true }, {
    get(o, k) {
      if (k in o) return o[k];
      if (typeof k === 'symbol' || k === 'then') return undefined;
      if (['update', 'fixedUpdate', 'lateUpdate', 'dispose'].includes(k)) return undefined;
      if (['list', 'colliders'].includes(k)) return (o[k] = []);
      if (['rig', 'pos', 'state', 'current', 'hp', 'phase', 'wave', 'alloy', 'cam'].includes(k)) return undefined;
      return (o[k] = () => undefined);
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}

export async function loadSystem(ctx, name, path) {
  try {
    const mod = await import(path);
    ctx.systems[name] = await mod.create(ctx);
  } catch (e) {
    console.error(`system ${name} failed to load:`, e);
    ctx.systems[name] = STUBS[name] ? STUBS[name](ctx) : noop(name);
  }
  return ctx.systems[name];
}

const STEP = 1 / 60;

export function createLoop(ctx, order) {
  let last = 0, acc = 0, running = false;
  const failures = new Map();

  function run(phase, dt) {
    for (const name of order) {
      const s = ctx.systems[name];
      if (!s || typeof s[phase] !== 'function' || (failures.get(name) || 0) > 20) continue;
      try { s[phase](dt); } catch (e) {
        const n = (failures.get(name) || 0) + 1;
        failures.set(name, n);
        if (n <= 3) console.error(`${name}.${phase}:`, e);
        if (n === 21) console.error(`${name} disabled after repeated errors`);
      }
    }
  }

  function advance(raw) {
    const time = ctx.time;
    time.raw = raw;
    time.dt = raw * time.scale;
    time.t += time.dt;
    time.frame++;
    acc = Math.min(acc + time.dt, 0.1);
    run('update', time.dt);
    while (acc >= STEP) { run('fixedUpdate', STEP); acc -= STEP; }
    run('lateUpdate', time.dt);
  }

  function draw() {
    ctx.renderer.info.reset();
    ctx.systems.render.render(ctx.time.dt);
  }

  return {
    paused: false,
    start() {
      if (running) return;
      running = true;
      ctx.renderer.setAnimationLoop((now) => {
        const raw = Math.min((now - (last || now)) / 1000, 0.1);
        last = now;
        if (this.paused) return;
        advance(raw);
        draw();
      });
    },
    /** Deterministic stepping for captures: advance n frames of 1/60 s, then draw once. */
    step(n = 1) {
      for (let i = 0; i < n; i++) advance(STEP);
      draw();
    },
  };
}

export function bindResize(ctx) {
  const fit = () => {
    ctx.camera.aspect = innerWidth / innerHeight;
    ctx.camera.updateProjectionMatrix();
    ctx.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * ctx.q.pixelRatio);
    ctx.systems.render.setSize(innerWidth, innerHeight);
  };
  addEventListener('resize', fit);
  fit();
}
