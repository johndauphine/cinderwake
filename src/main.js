import { createContext } from './core/context.js';
import { loadSystem, createLoop, bindResize } from './core/loop.js';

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
bindResize(ctx);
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
  boot.style.opacity = 0;
  setTimeout(() => boot.remove(), 900);
  if (ctx.params.has('autostart')) ctx.systems.horde.start();
  setTimeout(() => { window.__READY = true; }, 600);
}
