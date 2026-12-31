/**
 * Isolated test bench: lab.html?sys=weapons[&with=vfx,physics]
 * Loads input, render and materials, then any `with` systems, then the one under test and its lab.js.
 * src/<sys>/lab.js exports `async function lab(ctx, api)` and may return { update(dt) }.
 * Without a world, a neutral stage (floor, sun, sky fill) is added so assets are judged in fair light.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createContext } from './core/context.js';
import { loadSystem, createLoop, bindResize } from './core/loop.js';

const ctx = createContext(document.getElementById('view'));
window.__cw = ctx;
const sys = ctx.params.get('sys') || 'materials';
const extra = (ctx.params.get('with') || '').split(',').filter(Boolean);
const names = [...new Set(['input', 'render', 'materials', ...extra, sys])];
for (const n of names) await loadSystem(ctx, n, n === 'input' ? './input.js' : `../${n}/index.js`);

if (names.includes('world')) {
  const g = ctx.systems.world.group;
  if (g && !g.parent) ctx.scene.add(g);
} else {
  if (!ctx.scene.environment) {
    const pm = new THREE.PMREMGenerator(ctx.renderer);
    ctx.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    ctx.scene.environmentIntensity = 0.5;
    pm.dispose();
  }
  if (!ctx.scene.background) ctx.scene.background = new THREE.Color(0x2b3336);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64),
    new THREE.MeshStandardMaterial({ color: 0x3b4245, roughness: 0.62 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  ctx.scene.add(floor);
  if (!ctx.systems.render.sun) {
    const sun = new THREE.DirectionalLight(0xffd9b8, 3.2);
    sun.position.set(5, 8, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, far: 30 });
    sun.shadow.bias = -0.0004;
    ctx.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x7fb4c8, 1.4);
    rim.position.set(-6, 5, -7);
    ctx.scene.add(rim);
  }
}

ctx.camera.position.set(2.4, 1.7, 3.6);
ctx.controls = new OrbitControls(ctx.camera, ctx.canvas);
ctx.controls.target.set(0, 1, 0);

let bench = null;
try {
  const mod = await import(`./${sys}/lab.js`);
  bench = await mod.lab(ctx, ctx.systems[sys]);
} catch (e) { console.error(`lab ${sys}:`, e); }

ctx.systems.bench = {
  update(dt) { if (ctx.controls.enabled) ctx.controls.update(); bench?.update?.(dt); },
};
const loop = createLoop(ctx, [...names, 'bench']);
ctx.loop = loop;
bindResize(ctx);
try { await ctx.renderer.compileAsync(ctx.scene, ctx.camera); } catch (e) { console.error('warm-up:', e); }
loop.start();
setTimeout(() => { window.__READY = true; }, 1000);
