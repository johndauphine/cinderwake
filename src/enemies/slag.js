/** Molten hazards thrown and poured by the Saint and spat by lone Lanterns: clots in flight that shed drips, and pools that burn. */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const MAX = 24, DRIPS = 240, POOLS = 28, G = 9.8;
const _p = new THREE.Vector3(), _n = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3();

/** A clinker: a ball broken flat on many sides, then pitted. About 1 in radius. */
function clot(rng) {
  const geo = new THREE.IcosahedronGeometry(1, 9);
  geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
  const g = mergeVertices(geo, 1e-4), at = g.attributes.position, cuts = Array.from({ length: 17 }, () => ({ n: new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), h: 0.58 + rng() * 0.34 }));
  for (let i = 0; i < at.count; i++) {
    _p.fromBufferAttribute(at, i).normalize();
    let r = 1.06;
    for (const c of cuts) { const d = _p.dot(c.n); if (d > 0.2) r = Math.min(r, c.h / d); }
    const { x, y, z } = _p;
    r += 0.055 * Math.sin(x * 7 + y * 4) * Math.sin(z * 6 - y * 5) + 0.022 * Math.sin(x * 17 - z * 13) * Math.sin(y * 19 + x * 5);
    at.setXYZ(i, x * r * 1.12, y * r * 0.9, z * r);
  }
  g.computeVertexNormals();
  return g;
}

/** Black crust over white-hot metal. aGlow: x how fresh from the fire, 1..0; y seed. */
function clotMaterial(tCrackle) {
  const mat = new THREE.MeshStandardMaterial({ name: 'kiln_clot', color: 0x0d0a09, roughness: 0.88 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tCrackle = tCrackle;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aGlow; varying vec3 vClot; varying vec3 vFace; varying float vFresh;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvClot = position * 0.36 + aGlow.y * vec3(3.1, 5.3, 7.7); vFace = normal; vFresh = aGlow.x;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vClot; varying vec3 vFace; varying float vFresh; uniform sampler2D tCrackle;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 cw = pow(abs(normalize(vFace)), vec3(5.0)); cw /= cw.x + cw.y + cw.z;
        vec4 ck = texture2D(tCrackle, vClot.zy) * cw.x + texture2D(tCrackle, vClot.xz) * cw.y + texture2D(tCrackle, vClot.xy) * cw.z;
        // Some cracks gape, most are hairlines and a few have closed.
        float cWide = mix(0.012, 0.15, smoothstep(0.42, 0.68, ck.b)) * mix(0.7, 1.35, vFresh), cAA = fwidth(ck.r) * 0.8;
        float cOpen = 1.0 - smoothstep(cWide * 0.4 - cAA, cWide + cAA, ck.r);
        float cHigh = smoothstep(cWide, cWide + 0.16, ck.r) * 0.05 + ck.a * 0.018;
        vec3 cx = dFdx(-vViewPosition), cy = dFdy(-vViewPosition), c1 = cross(cy, normal), c2 = cross(normal, cx);
        float cDet = dot(cx, c1);
        normal = normalize(abs(cDet) * normal - sign(cDet) * (dFdx(cHigh) * c1 + dFdy(cHigh) * c2) * 0.3);`)
      .replace('#include <emissivemap_fragment>', `
        // White at the bottom of a crack, orange up its sides, a dull red stain on the crust beside it.
        float cNear = exp(-max(ck.r - cWide, 0.0) * 11.0) * smoothstep(0.3, 0.65, ck.b), cHair = (1.0 - smoothstep(0.03, 0.1, ck.g)) * smoothstep(0.5, 0.66, ck.b);
        totalEmissiveRadiance = (vec3(7.0, 4.2, 1.7) * cOpen * cOpen * cOpen + vec3(5.0, 1.0, 0.07) * cOpen + vec3(0.85, 0.06, 0.003) * cNear + vec3(1.1, 0.12, 0.006) * cHair) * mix(0.55, 1.1, vFresh);`);
  };
  return mat;
}

/** A drop drawn out behind it into a tail. Shaped here and not in the shader, so that the depth pass agrees with it. */
function tear() {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 3).deleteAttribute('uv')), at = g.attributes.position;
  for (let i = 0; i < at.count; i++) { const w = THREE.MathUtils.smoothstep(at.getY(i), -1.15, 0.5); at.setX(i, at.getX(i) * w); at.setZ(i, at.getZ(i) * w); }
  g.computeVertexNormals();
  return g;
}

/** Bare metal that reddens as it cools. */
function dripMaterial() {
  const mat = new THREE.MeshStandardMaterial({ name: 'kiln_drip', color: 0x120b08, roughness: 0.6 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aGlow; varying float vFresh;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFresh = aGlow.x;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFresh;')
      .replace('#include <emissivemap_fragment>', 'float dCore = vFresh * (0.35 + 0.65 * pow(clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0.0, 1.0), 1.6)); totalEmissiveRadiance = mix(vec3(0.16, 0.006, 0.0005), mix(vec3(2.6, 0.3, 0.016), vec3(6.5, 2.5, 0.5), smoothstep(0.5, 0.95, dCore)), smoothstep(0.05, 0.5, dCore));');
  };
  return mat;
}

export function createSlag(ctx, ground, tCrackle) {
  const S = ctx.systems, rng = ctx.rng.fork(44), group = new THREE.Group();
  group.name = 'kiln-slag';
  const batch = (geo, mat, max) => {
    const m = new THREE.InstancedMesh(geo, mat, max);
    m.userData.glow = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
    geo.setAttribute('aGlow', m.userData.glow);
    m.name = mat.name; m.frustumCulled = false; m.count = 0;
    group.add(m);
    return m;
  };
  const lumps = batch(clot(rng), clotMaterial(tCrackle), MAX), tears = batch(tear(), dripMaterial(), DRIPS);
  const globs = Array.from({ length: MAX }, () => ({ live: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), axis: new THREE.Vector3(), spin: 0, age: 0, seed: 0, r: 0.2, dmg: 0, pool: 0, blast: 0, drip: 0, ember: 0 }));
  const drips = Array.from({ length: DRIPS }, () => ({ live: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), r: 0, t: 0, life: 1 }));
  const pools = Array.from({ length: POOLS }, () => ({ live: false, pos: new THREE.Vector3(), r: 0, t: 0, dps: 0 }));
  let burn = 0, next = 0;

  /** Lob from a to b in `time` seconds. */
  function lob(a, b, time, o) {
    const g = globs.find((x) => !x.live);
    if (!g) return;
    g.live = true; g.pos.copy(a);
    g.vel.set((b.x - a.x) / time, (b.y - a.y) / time + 0.5 * G * time, (b.z - a.z) / time);
    g.axis.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(); g.spin = rng.range(3, 6);
    Object.assign(g, { r: 0.2, dmg: 20, pool: 1.2, blast: 2, age: 0, seed: rng(), drip: 0, ember: 0 }, o);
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

  /** Metal slung off a clot: it keeps part of the speed, so the drips string out into a tail. */
  function shake(g) {
    const d = drips[(next = (next + 1) % DRIPS)];
    d.live = true; d.t = 0; d.life = rng.range(0.25, 0.6); d.r = g.r * (0.03 + 0.11 * rng() ** 2);
    d.pos.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(g.r * 1.1).add(g.pos);
    d.vel.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).addScaledVector(g.vel, rng.range(0.45, 0.8));
  }

  function put(mesh, i, pos, quat, x, y, z, fresh, seed) {
    mesh.setMatrixAt(i, _m.compose(pos, quat, _s.set(x, y, z)));
    mesh.userData.glow.setXY(i, fresh, seed);
  }
  function show(mesh, n) {
    mesh.count = n;
    if (n) mesh.instanceMatrix.needsUpdate = mesh.userData.glow.needsUpdate = true;
  }

  function fly(dt) {
    let n = 0;
    for (const g of globs) {
      if (!g.live) continue;
      g.age += dt; g.vel.y -= G * dt; g.pos.addScaledVector(g.vel, dt);
      if ((g.ember -= dt) <= 0) { g.ember = 0.06; S.vfx.ember?.({ pos: g.pos, count: 2, speed: 0.6, spread: g.r * 0.5 }); }
      for (g.drip += dt; g.drip > 0.016; g.drip -= 0.016) shake(g);
      if (g.pos.y <= ground(g.pos.x, g.pos.z) + g.r * 0.5) { burst(g); continue; }
      put(lumps, n++, g.pos, _q.setFromAxisAngle(g.axis, g.age * g.spin), g.r, g.r, g.r, Math.exp(-g.age * 1.1), g.seed);
    }
    show(lumps, n);
    n = 0;
    for (const d of drips) {
      if (!d.live) continue;
      d.vel.y -= G * dt; d.pos.addScaledVector(d.vel, dt);
      if ((d.t += dt) >= d.life || d.pos.y < ground(d.pos.x, d.pos.z)) { d.live = false; continue; }
      const l = d.vel.length(), k = d.t / d.life, r = d.r * (1 - 0.6 * k);
      put(tears, n++, d.pos, _q.setFromUnitVectors(_n, _v.copy(d.vel).divideScalar(l || 1)), r * 0.6, r * (1.5 + l * 0.5), r * 0.6, 1 - k, 0);
    }
    show(tears, n);
  }

  return {
    mesh: group, lob, pool,
    clear() { for (const set of [globs, drips, pools]) for (const o of set) o.live = false; lumps.count = tears.count = 0; },
    update(dt) {
      fly(dt);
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
