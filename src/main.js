import { createContext } from './core/context.js';
import { loadSystem, createLoop, bindResize, watchPerformance } from './core/loop.js';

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

for (let i = 0; i < SYSTEMS.length; i++) {
  await loadSystem(ctx, ...SYSTEMS[i]);
  boot.querySelector('b').style.width = `${((i + 1) / (SYSTEMS.length + 1)) * 100}%`;
  await new Promise((r) => setTimeout(r));
}
if (ctx.systems.world.group && !ctx.systems.world.group.parent) ctx.scene.add(ctx.systems.world.group);

const loop = createLoop(ctx, SYSTEMS.map((s) => s[0]));
ctx.loop = loop;
const fit = bindResize(ctx);
try { await ctx.renderer.compileAsync(ctx.scene, ctx.camera); } catch (e) { console.error('warm-up:', e); }

const shot = ctx.params.get('shot');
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
