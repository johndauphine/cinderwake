import { createContext } from './core/context.js';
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

const boot = document.getElementById('boot');
const ctx = createContext(document.getElementById('view'));
window.__cw = ctx;

// render patches three's shaders when its files run, so they go first; the rest can arrive while it starts.
fetchSystem('../render/index.js').then(() => SYSTEMS.forEach(([, path]) => fetchSystem(path)));

const lampsDone = SYSTEMS.findIndex(([name]) => name === 'vfx');
const warmUp = () => { try { ctx.systems.render.ask(); } catch (e) { console.error('warm-up:', e); } };

const started = {};
for (let i = 0; i < SYSTEMS.length; i++) {
  const [name, path] = SYSTEMS[i];
  if (name === 'render') {
    started.render = loadSystem(ctx, name, path);
    // render sets the renderer up before its first wait for shaders; materials bakes its textures during those waits.
    const [next, file] = SYSTEMS[i + 1];
    started[next] = fetchSystem(path).then(() => loadSystem(ctx, next, file));
  }
  const system = await (started[name] || loadSystem(ctx, name, path));
  // Shaders depend on the number of lamps, so the world's must be in the scene before anything compiles for it.
  if (name === 'world' && system.group && !system.group.parent) ctx.scene.add(system.group);
  // The driver compiles on its own threads while the next system loads.
  if (i >= lampsDone) warmUp();
  boot.querySelector('b').style.width = `${((i + 1) / (SYSTEMS.length + 1)) * 100}%`;
  await new Promise((r) => setTimeout(r));
}

const loop = createLoop(ctx, SYSTEMS.map((s) => s[0]));
ctx.loop = loop;
const fit = bindResize(ctx);
await ctx.systems.render.compiled();
const shot = ctx.params.get('shot');
// First uses are slow, so they happen behind the loading screen. If one fails the game still starts.
try {
  ctx.systems.render.drawAll();
  // Almost opaque: the browser does not draw what is fully covered.
  boot.style.opacity = 0.995;
  if (!shot) await ctx.systems.hud.prepaint?.();
} catch (e) { console.error('first draw:', e); }
if (shot) {
  // Staged frames: no menus, fixed time steps, repeatable output.
  boot.remove();
  try {
    const { stage } = await import('./shots.js');
    await stage(ctx, shot);
  } catch (e) { console.error('shot:', e); }
  loop.step(90);
  loop.start();
  setTimeout(() => { window.__READY = true; }, 1200);
} else {
  loop.start();
  watchPerformance(ctx, fit);
  if (ctx.gpu.integrated) {
    const note = document.createElement('div');
    note.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);max-width:640px;padding:10px 16px;background:#0b0f11e6;border-left:3px solid #ff8a3c;color:#d9d6c8;font-size:15px;line-height:1.4;pointer-events:none;z-index:60';
    note.textContent = `Running on ${ctx.gpu.name}, the slower built-in graphics chip. In Windows, open Settings > System > Display > Graphics, set this browser to High performance, then restart it.`;
    document.body.append(note);
    setTimeout(() => note.remove(), 14000);
  }
  boot.style.opacity = 0;
  setTimeout(() => boot.remove(), 900);
  if (ctx.params.has('autostart')) ctx.systems.horde.start();
  setTimeout(() => { window.__READY = true; }, 600);
}
