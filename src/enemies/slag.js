/** Molten hazards thrown and poured by the Saint and spat by lone Lanterns: globs in flight, and pools that burn. */
import * as THREE from 'three';

const MAX = 24, POOLS = 28, G = 9.8;
const _p = new THREE.Vector3(), _n = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3();

export function createSlag(ctx, ground) {
  const S = ctx.systems;
  const geo = new THREE.IcosahedronGeometry(1, 3), mat = new THREE.MeshStandardMaterial({ name: 'kiln_glob', color: 0x120b08, roughness: 0.6 });
  // A skin of dark crust over bright metal, stretched along the flight path.
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlob;').replace('#include <begin_vertex>', `
      vGlob = position + float(gl_InstanceID) * 3.7;
      vec3 transformed = position * (1.0 + 0.16 * sin(vGlob.x * 4.0 + vGlob.y * 3.0) * sin(vGlob.z * 5.0));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlob;').replace('#include <emissivemap_fragment>', `
      float gk = sin(vGlob.x * 5.0 + sin(vGlob.y * 7.0)) * sin(vGlob.y * 6.0 + sin(vGlob.z * 5.0)) * sin(vGlob.z * 6.0 + sin(vGlob.x * 6.0));
      totalEmissiveRadiance = mix(vec3(9.0, 2.4, 0.35), vec3(1.1, 0.07, 0.004), smoothstep(-0.05, 0.4, gk));`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.name = 'kiln-globs'; mesh.frustumCulled = false; mesh.count = 0; mesh.castShadow = false;
  const globs = Array.from({ length: MAX }, () => ({ live: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), r: 0.2, dmg: 0, pool: 0, blast: 0, trail: 0 }));
  const pools = Array.from({ length: POOLS }, () => ({ live: false, pos: new THREE.Vector3(), r: 0, t: 0, dps: 0 }));
  let burn = 0;

  /** Lob from a to b in `time` seconds. */
  function lob(a, b, time, o) {
    const g = globs.find((x) => !x.live);
    if (!g) return;
    g.live = true; g.pos.copy(a);
    g.vel.set((b.x - a.x) / time, (b.y - a.y) / time + 0.5 * G * time, (b.z - a.z) / time);
    Object.assign(g, { r: 0.2, dmg: 20, pool: 1.2, blast: 2, trail: 0 }, o);
  }

  function pool(p, r, time, dps) {
    let s = pools.find((x) => !x.live);
    if (!s) s = pools.reduce((a, b) => (a.t < b.t ? a : b));
    s.live = true; s.pos.copy(p); s.r = r; s.t = time; s.dps = dps;
    S.vfx.slag?.(p, _n, r * 2, time + 2);
  }

  function burst(g) {
    g.live = false;
    _p.set(g.pos.x, ground(g.pos.x, g.pos.z) + 0.02, g.pos.z);
    if (g.pool > 0) pool(_p, g.pool, 4.5, 14);
    S.vfx.explosion?.(_p, { radius: g.blast * 1.3, kind: 'heat' });
    S.audio.play?.('explosion', { pos: _p, gain: 0.45, rate: 1.35 });
    const pl = S.player?.pos;
    if (!pl) return;
    const d = Math.hypot(pl.x - _p.x, pl.z - _p.z);
    if (d < g.blast) S.player.damage?.(g.dmg * (1 - 0.6 * (d / g.blast)), _p.clone());
  }

  return {
    mesh, lob, pool,
    clear() { for (const g of globs) g.live = false; for (const p of pools) p.live = false; mesh.count = 0; },
    update(dt) {
      let n = 0;
      for (const g of globs) {
        if (!g.live) continue;
        g.vel.y -= G * dt; g.pos.addScaledVector(g.vel, dt);
        if ((g.trail -= dt) <= 0) { g.trail = 0.045; S.vfx.ember?.({ pos: g.pos, count: 2, speed: 0.6, spread: g.r * 0.5 }); }
        if (g.pos.y <= ground(g.pos.x, g.pos.z) + g.r * 0.5) { burst(g); continue; }
        const l = g.vel.length(), k = 1 + l * 0.022;
        _q.setFromUnitVectors(_n, _v.copy(g.vel).divideScalar(l || 1));
        mesh.setMatrixAt(n++, _m.compose(g.pos, _q, _s.set(g.r / Math.sqrt(k), g.r * k, g.r / Math.sqrt(k))));
      }
      mesh.count = n;
      if (n) mesh.instanceMatrix.needsUpdate = true;
      const pl = S.player?.pos;
      let hot = null;
      for (const p of pools) {
        if (!p.live) continue;
        if ((p.t -= dt) <= 0) { p.live = false; continue; }
        if (pl && Math.abs(pl.y - p.pos.y) < 0.5 && Math.hypot(pl.x - p.pos.x, pl.z - p.pos.z) < p.r) hot = p;
      }
      // Standing in slag hurts in ticks, so it reads as separate burns.
      burn -= dt;
      if (hot && burn <= 0) { burn = 0.4; S.player.damage?.(hot.dps * 0.4, hot.pos.clone()); }
    },
  };
}
