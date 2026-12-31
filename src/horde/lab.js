/**
 * Bench for fortifications, the Press and the wave composer: lab.html?sys=horde&view=<name>
 *
 *   overview                      every type at every level
 *   barricade turret snare bell mender
 *                                 levels 1 to 3 side by side; add &back=1 to see them from behind
 *   <type>-damage                 level 3 at 100, 55, 20 percent and wrecked; &level=1..3 to change, &with=vfx for smoke
 *   <type>-ghost                  the preview shown before a work is bought
 *   <type>-build                  level 3 caught at 25, 50, 75 and 100 percent of the build
 *   press, press-back             the Press; __TEST.stamp() plays a stroke
 *   sim                           table of a simulated 25-wave run, also in __TEST.sim (needs no scene)
 *
 * window.__TEST: { sim, stamp(), info() }
 * The set is turned half a circle, so the default camera sees the side the low sun lights.
 */
import * as THREE from 'three';
import { createRng } from '../core/context.js';
import { FORT_TYPES } from './forts.js';
import { simulateRun } from './sim.js';

export async function lab(ctx, horde) {
  const view = ctx.params.get('view') || 'overview', back = ctx.params.has('back') ? -1 : 1;
  const forts = horde.fortSystem, cam = ctx.camera, target = ctx.controls.target;
  const [type, mode] = view.split('-');
  const level = Number(ctx.params.get('level')) || 3;
  horde.press.root.visible = false;
  const spot = (x, z, yaw = 0) => forts.addSpot({ pos: new THREE.Vector3(-x, 0, -z), yaw: yaw + Math.PI });
  const look = (from, to, fov = 34) => {
    cam.position.set(-from[0], from[1], -from[2] * back); target.set(-to[0], to[1], -to[2]);
    cam.fov = fov; cam.updateProjectionMatrix();
  };
  let tick = null;

  const TEST = (window.__TEST = {
    sim: simulateRun(createRng(20771), 25),
    stamp: () => horde.press.stamp(),
    info: () => ({ calls: ctx.renderer.info.render.calls, triangles: ctx.renderer.info.render.triangles }),
  });

  if (view === 'sim') return simTable(ctx, TEST.sim);

  if (type === 'press') {
    horde.press.root.visible = true;
    horde.press.root.position.set(0, 0, 0);
    horde.press.root.rotation.y = Math.PI;
    look(mode === 'back' ? [-2.8, 2, -5.6] : [2.9, 2, 6], [0, 1.45, 0]);
  } else if (FORT_TYPES.includes(type)) {
    const wide = type === 'barricade' ? 3.1 : 2.3;
    if (mode === 'damage') {
      const set = [1, 0.55, 0.2, 0].map((hp, i) => {
        const f = spot((i - 1.5) * wide, 0, 0);
        forts.force(f, type, level, Math.max(hp, 0.001));
        if (!hp) { forts.pose(f, 1, 1, 1); f.hp = 0; }
        f.state = 'bench';
        return f;
      });
      look([1.6, 2.5, wide * 3.4], [0, 0.65, 0]);
      tick = (dt) => { set.forEach((f) => forts.fumes(f, dt)); forts.arcsTick(dt); };
    } else if (mode === 'ghost') {
      const f = spot(0, 0, 0.35);
      forts.showGhost(f, type);
      look([1.2, 1.9, wide * 2], [0, 0.72, 0], 34);
    } else if (mode === 'build') {
      [0.25, 0.5, 0.75, 1].forEach((k, i) => {
        const f = spot((i - 1.5) * wide, 0, 0);
        forts.force(f, type, level);
        forts.pose(f, k, 0);
        f.state = 'bench';
      });
      look([1.6, 2.5, wide * 3.4], [0, 0.65, 0]);
    } else {
      [1, 2, 3].forEach((l, i) => forts.force(spot((i - 1) * wide, 0, 0.35), type, l));
      look([1.2, 1.9, wide * 2.75], [0, 0.72, 0], 34);
      tick = (dt) => forts.update(dt, []);
    }
  } else {
    FORT_TYPES.forEach((t, r) => [1, 2, 3].forEach((l, c) => forts.force(spot((r - 2) * 3, (1 - c) * 2.8, 0.3), t, l)));
    look([0, 6.4, 15.5], [0, 0.2, 0], 38);
    tick = (dt) => forts.update(dt, []);
  }
  return { update(dt) { tick?.(dt); } };
}

function simTable(ctx, rows) {
  const el = document.createElement('pre');
  el.style.cssText = 'position:absolute;inset:0;margin:0;padding:28px 36px;background:#12181b;color:#d9d6c8;font:15px/1.75 Consolas,monospace;overflow:auto';
  const pad = (s, n) => String(s).padStart(n), cell = (r, t) => pad(r.counts[t] || '', 6);
  const head = '  wave  shard potter bellow lantrn saint  total groups  hp x   acc   agg   income  spent upkeep  alloy works/lvl  modifier';
  el.textContent = [head, ...rows.map((r) => [
    pad(r.wave + (r.boss ? '*' : ' '), 6), cell(r, 'shard'), cell(r, 'potter'), cell(r, 'bellows'), cell(r, 'lantern'), cell(r, 'saint'),
    pad(r.total, 6), pad(r.groups, 6), pad(r.hpScale.toFixed(2), 6), pad(r.accuracy.toFixed(2), 5), pad(r.aggression.toFixed(2), 5),
    pad(r.income, 7), pad(r.spent, 6), pad(r.upkeep, 6), pad(r.alloy, 6), pad(`${r.works}/${r.levels}`, 8), ` ${r.modifier}`,
  ].join(' '))].join('\n');
  ctx.ui.append(el);
  return {};
}
