/**
 * Starts the game behind the title screen, which is part of index.html and needs none of these files.
 * It follows the start through events on window: cw:progress { p }, then once cw:ready or cw:failed { message }.
 * window.__cwLoad holds the latest state, for a listener that comes late.
 */
import { fetchSystem, loadSystem, createLoop, bindResize, watchPerformance } from './core/loop.js';

const SYSTEMS = [
  ['input', './input.js'],
  ['render', '../render/index.js'],
  ['materials', '../materials/index.js'],
  ['world', '../world/index.js'],
  ['physics', '../physics/index.js'],
  ['vfx', '../vfx/index.js'],
  ['audio', '../audio/index.js'],
  ['weapons', '../weapons/index.js'],
  ['player', '../player/index.js'],
  ['enemies', '../enemies/index.js'],
  ['horde', '../horde/index.js'],
  ['hud', '../hud/index.js'],
];

const load = (window.__cwLoad = { p: 0, ready: false, failed: null });
const tell = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));
const progress = (p) => { if (p > load.p) { load.p = p; tell('cw:progress', { p }); } };
function ready() {
  if (load.ready || load.failed) return;
  progress(1);
  load.ready = true;
  tell('cw:ready');
}
function fail(message) {
  if (load.ready || load.failed) return;
  load.failed = message;
  tell('cw:failed', { message });
}
/** When the title screen has really been on screen. A hidden tab shows nothing, and three seconds are enough in any case. */
const seen = () => new Promise((r) => {
  if (document.hidden || performance.getEntriesByName('first-contentful-paint').length) { r(); return; }
  new PerformanceObserver((list, o) => { if (list.getEntriesByName('first-contentful-paint').length) { o.disconnect(); r(); } }).observe({ type: 'paint', buffered: true });
  document.addEventListener('visibilitychange', r, { once: true });
  setTimeout(r, 3000);
});
/** After the next picture, or soon in a hidden tab, which draws none. */
const painted = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 200); });

/** How a first visit divides: building the systems, packing the sprites, and the first picture with everything in it. */
const BUILD = 0.55, SPRITES = 0.25, DRAW = 0.2;

async function start() {
  // Starting the graphics holds the page for about a second, so the title goes on screen first.
  // Fetch modules and start the worker jobs while the browser paints the title. The renderer's
  // shader hooks must be installed before any of the other systems import their materials.
  fetchSystem('../render/index.js').then(() => SYSTEMS.forEach(([, path]) => fetchSystem(path)));
  const [{ createContext }] = await Promise.all([import('./core/context.js'), seen()]);
  const canvas = document.getElementById('view');
  canvas.addEventListener('webglcontextlost', () => fail('The graphics driver stopped (WebGL context lost).'), { once: true });
  const ctx = createContext(canvas);
  window.__cw = ctx;

  const firstLook = SYSTEMS.findIndex(([name]) => name === 'world');
  // Asking for programs waits until the driver is free. The next system is built meanwhile, and one request covers all that is there by then.
  let asking = null;
  const warmUp = (hidden) => (asking ||= (async () => {
    try { await ctx.systems.render.ask(hidden); } catch (e) { console.error('warm-up:', e); } finally { asking = null; }
  })());

  const started = {};
  let built = 0, packed = 0;
  const advance = () => progress(BUILD * built + SPRITES * packed);
  ctx.loading = (part) => { packed = part; advance(); };
  for (let i = 0; i < SYSTEMS.length; i++) {
    const [name, path] = SYSTEMS[i];
    if (name === 'render') {
      started.render = loadSystem(ctx, name, path);
      // render sets the renderer up before its first wait for shaders; materials bakes its textures during those waits.
      const [next, file] = SYSTEMS[i + 1];
      started[next] = fetchSystem(path).then(() => loadSystem(ctx, next, file));
      // The arena builds into a detached group. Only attaching it needs the finished renderer.
      const [world, entry] = SYSTEMS[firstLook];
      started[world] = started[next].then(() => loadSystem(ctx, world, entry));
      // The effects bake their sprites then too, before the world fills the compiler's queue.
      started[next].then(() => import('./vfx/index.js')).then((m) => m.prepare?.(ctx)).catch(() => {});
    }
    if (name === 'vfx') {
      // Packing the sprites is mostly waiting, and no other system needs the effects while it is built.
      started.vfx = loadSystem(ctx, name, path).then(() => warmUp());
      continue;
    }
    const system = await (started[name] || loadSystem(ctx, name, path));
    if (name === 'world' && system.group) {
      if (!system.group.parent) ctx.scene.add(system.group);
      ctx.systems.render.prepareShadows?.(system.group);
    }
    // The driver compiles on its own threads while the next system loads.
    if (i >= firstLook) warmUp();
    built = (i + 1) / SYSTEMS.length;
    advance();
    await new Promise((r) => setTimeout(r));
  }
  // The sprites take longest. Meanwhile the driver can compile what is still hidden.
  await asking;
  warmUp(true);
  await started.vfx;
  await asking;
  // The game runs without most systems, but not without these.
  for (const name of ['horde', 'hud']) if (ctx.systems[name].stub) throw new Error(`The ${name} files did not load.`);

  const loop = createLoop(ctx, SYSTEMS.map((s) => s[0]));
  ctx.loop = loop;
  const fit = bindResize(ctx);
  const shot = ctx.params.get('shot');
  // First uses are slow, so they happen behind the title screen. If one fails the game still starts.
  try {
    await Promise.all([ctx.systems.render.drawAll((part) => progress(1 - DRAW * (1 - part))), shot ? null : ctx.systems.hud.prepaint?.()]);
  } catch (e) { console.error('first draw:', e); }
  if (shot) {
    // Staged frames: no menus, fixed time steps, repeatable output.
    ready();
    try {
      const { stage } = await import('./shots.js');
      await stage(ctx, shot);
    } catch (e) { console.error('shot:', e); }
    loop.step(90);
    loop.start();
    setTimeout(() => { window.__READY = true; }, 1200);
    return;
  }
  loop.start();
  watchPerformance(ctx, fit);
  if (ctx.gpu.integrated) {
    const note = document.createElement('div');
    note.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);max-width:640px;padding:10px 16px;background:#0b0f11e6;border-left:3px solid #ff8a3c;color:#d9d6c8;font-size:15px;line-height:1.4;pointer-events:none;z-index:60';
    note.textContent = `Running on ${ctx.gpu.name}, the slower built-in graphics chip. In Windows, open Settings > System > Display > Graphics, set this browser to High performance, then restart it.`;
    document.body.append(note);
    setTimeout(() => note.remove(), 14000);
  }
  // The live view is on screen before the title picture above it starts to fade.
  await painted();
  await painted();
  ready();
  if (ctx.params.has('autostart')) ctx.systems.horde.start();
  setTimeout(() => { window.__READY = true; }, 600);
}

start().catch((e) => { console.error('start:', e); fail(e.message); });
