/** Molten hazards thrown and poured by the Saint and spat by lone Lanterns: clots in flight that shed drips, and pools that burn. */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const MAX = 24, DRIPS = 240, POOLS = 28, G = 9.8;
const _p = new THREE.Vector3(), _n = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _dir = new THREE.Vector3(), _turn = new THREE.Quaternion(), _back = new THREE.Matrix4();

/** An uneven gob: a ball pressed in on many sides, with no edge left sharp. About 1 in radius. */
function clot(rng) {
  const geo = new THREE.IcosahedronGeometry(1, 9);
  geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
  const g = mergeVertices(geo, 1e-4), at = g.attributes.position, cuts = Array.from({ length: 17 }, () => ({ n: new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), h: 0.58 + rng() * 0.34 }));
  for (let i = 0; i < at.count; i++) {
    _p.fromBufferAttribute(at, i).normalize();
    let sum = Math.exp(-1.06 / 0.1);
    for (const c of cuts) { const d = _p.dot(c.n); if (d > 0.2) sum += Math.exp(-c.h / d / 0.1); }
    let r = 0.06 - 0.1 * Math.log(sum);
    const { x, y, z } = _p;
    r += 0.055 * Math.sin(x * 7 + y * 4) * Math.sin(z * 6 - y * 5) + 0.022 * Math.sin(x * 17 - z * 13) * Math.sin(y * 19 + x * 5);
    at.setXYZ(i, x * r * 1.12, y * r * 0.9, z * r);
  }
  g.computeVertexNormals();
  return g;
}

/** Liquid metal with rafts of dark crust afloat on it. aGlow: x how fresh from the fire, 1..0; y seed. */
function clotMaterial(tCrackle) {
  const mat = new THREE.MeshStandardMaterial({ name: 'kiln_clot', color: 0x0d0a09, roughness: 0.7 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tCrackle = tCrackle;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aGlow; varying vec3 vClot; varying vec3 vFace; varying float vFresh;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvClot = position * 0.36 + aGlow.y * vec3(3.1, 5.3, 7.7); vFace = normal; vFresh = aGlow.x;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vClot; varying vec3 vFace; varying float vFresh; uniform sampler2D tCrackle;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 cw = pow(abs(normalize(vFace)), vec3(5.0)); cw /= cw.x + cw.y + cw.z;
        vec4 ck = texture2D(tCrackle, vClot.zy) * cw.x + texture2D(tCrackle, vClot.xz) * cw.y + texture2D(tCrackle, vClot.xy) * cw.z;
        // The rafts spread as it cools; cracks run through them and eat into their edges.
        float cEdge = ck.b + (ck.a - 0.5) * 0.12 - mix(0.4, 0.5, vFresh), cAA = fwidth(cEdge) + 0.006;
        float cCrust = smoothstep(-cAA, cAA, cEdge) * smoothstep(0.03, 0.07, ck.r);
        float cHigh = cCrust * 0.06 + ck.a * 0.012;
        vec3 cx = dFdx(-vViewPosition), cy = dFdy(-vViewPosition), c1 = cross(cy, normal), c2 = cross(normal, cx);
        float cDet = dot(cx, c1);
        normal = normalize(abs(cDet) * normal - sign(cDet) * (dFdx(cHigh) * c1 + dFdy(cHigh) * c2) * 0.3);`)
      .replace('#include <emissivemap_fragment>', `
        // Yellow-white where the metal is deep, orange where it thins towards the outline and beside the crust.
        float cDeep = clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0.0, 1.0) * smoothstep(0.02, -0.16, cEdge) * mix(0.75, 1.15, ck.a);
        vec3 cMetal = mix(vec3(1.25, 0.12, 0.005), vec3(3.9, 1.15, 0.11), smoothstep(0.15, 0.95, cDeep)) * mix(0.55, 1.0, vFresh);
        totalEmissiveRadiance = mix(cMetal, vec3(0.5, 0.03, 0.002) * exp(-max(cEdge, 0.0) * 30.0), cCrust);`);
  };
  return mat;
}

/** A drop drawn out behind it into a crooked tail with a bead on it. Shaped here and not in the shader, so that the depth pass agrees with it. */
function tear() {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 4).deleteAttribute('uv')), at = g.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i), w = THREE.MathUtils.smoothstep(y, -1.15, 0.5) * (1 + 0.3 * Math.sin(y * 8.5)), back = Math.max(0, 0.4 - y);
    at.setX(i, at.getX(i) * w * 1.15 + 0.55 * back * back); at.setZ(i, at.getZ(i) * w * 0.85 + 0.3 * Math.sin(back * 4.2) * back);
  }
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
      .replace('#include <emissivemap_fragment>', 'float dCore = vFresh * (0.35 + 0.65 * pow(clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0.0, 1.0), 1.6)); totalEmissiveRadiance = mix(vec3(0.16, 0.006, 0.0005), mix(vec3(1.5, 0.14, 0.006), vec3(3.6, 1.0, 0.1), smoothstep(0.5, 0.95, dCore)), smoothstep(0.05, 0.5, dCore));');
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
  const globs = Array.from({ length: MAX }, () => ({ live: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), axis: new THREE.Vector3(), spin: 0, age: 0, seed: 0, r: 0.2, dmg: 0, pool: 0, blast: 0, drip: 0, ember: 0, fx: null }));
  const drips = Array.from({ length: DRIPS }, () => ({ live: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), r: 0, t: 0, life: 1, roll: 0, long: 1, hot: 1 }));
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
    g.fx = S.vfx.emitter?.('lob', { pos: g.pos, level: 1, radius: g.r }) || null; // a moving light
  }

  function pool(p, r, time, dps) {
    let s = pools.find((x) => !x.live);
    if (!s) s = pools.reduce((a, b) => (a.t < b.t ? a : b));
    s.live = true; s.pos.copy(p); s.r = r; s.t = time; s.dps = dps;
    S.vfx.slag?.(p, _n, r * 2, time + 2);
  }

  /** The clot is gone; its light goes with it. */
  function end(g) { g.live = false; g.fx?.release(); g.fx = null; }

  function burst(g) {
    end(g);
    _p.set(g.pos.x, ground(g.pos.x, g.pos.z) + 0.02, g.pos.z);
    if (g.pool > 0) pool(_p, g.pool, 4.5, 14);
    S.vfx.explosion?.(_p, { radius: g.blast * 3, kind: 'heat' });   // at this size its licks reach as far as it hurts
    S.audio.play?.('explosion', { pos: _p, gain: 0.45, rate: 1.35 });
    const pl = S.player?.pos;
    if (!pl) return;
    const d = Math.hypot(pl.x - _p.x, pl.z - _p.z);
    if (d < g.blast && Math.abs(pl.y - _p.y) < 1.2 && inSight(pl)) S.player.damage?.(g.dmg * (1 - 0.6 * (d / g.blast)), _p.clone());
  }

  /** No stone between the burst at _p and her: a wall stops the splash as it stops the picture of it. */
  function inSight(pl) {
    const ph = S.physics;
    return !ph || ph.stub || !ph.visible || ph.visible(_v.set(_p.x, _p.y + 0.5, _p.z), pl.x, pl.y + 0.8, pl.z);
  }

  const heat = (g) => Math.exp(-g.age * 0.45);

  /** Metal torn off the back of a clot. It is slower than the clot from the start, so it only ever trails. */
  function shake(g) {
    const d = drips[(next = (next + 1) % DRIPS)], big = rng() ** 3;
    d.live = true; d.t = 0; d.life = rng.range(0.3, 0.55) + big * 0.5; d.r = g.r * (0.04 + 0.13 * big); d.roll = rng() * 6.28; d.long = rng.range(0.6, 1.6); d.hot = heat(g);
    _dir.copy(g.vel).normalize();
    d.pos.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(g.r * 0.9).addScaledVector(_dir, -g.r * rng.range(0.9, 1.3)).add(g.pos);
    d.vel.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(2.6).addScaledVector(g.vel, rng.range(0.35, 0.8));
  }

  /** Drawn out along its flight and wobbling about that shape, while the gob itself tumbles inside it. */
  function stretch(g, i) {
    const l = g.vel.length(), ring = Math.sin(g.age * 13 + g.seed * 6.28), long = 1 + Math.min(0.55, l * 0.04) + 0.16 * ring, flat = 0.13 * Math.sin(g.age * 9.5 + g.seed * 20), thin = 1 / Math.sqrt(long);
    _q.setFromUnitVectors(_n, _dir.copy(g.vel).divideScalar(l || 1));
    _m.compose(g.pos, _q, _s.set(g.r * thin * (1 + flat), g.r * long, g.r * thin * (1 - flat)));
    _m.multiply(_back.makeRotationFromQuaternion(_turn.setFromAxisAngle(g.axis, g.age * g.spin).premultiply(_q.invert())));
    lumps.setMatrixAt(i, _m);
    lumps.userData.glow.setXY(i, heat(g), g.seed);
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
      if (g.fx) { g.fx.pos.copy(g.pos); g.fx.level = heat(g); }
      stretch(g, n++);
    }
    show(lumps, n);
    n = 0;
    for (const d of drips) {
      if (!d.live) continue;
      d.vel.y -= G * dt; d.pos.addScaledVector(d.vel, dt);
      if ((d.t += dt) >= d.life || d.pos.y < ground(d.pos.x, d.pos.z)) { d.live = false; continue; }
      const l = d.vel.length(), k = d.t / d.life, r = d.r * (1 - 0.6 * k);
      _q.setFromUnitVectors(_n, _v.copy(d.vel).divideScalar(l || 1)).multiply(_turn.setFromAxisAngle(_n, d.roll));
      tears.setMatrixAt(n, _m.compose(d.pos, _q, _s.set(r * 0.7, r * (1 + l * 0.16 * d.long), r * 0.7)));
      tears.userData.glow.setXY(n++, d.hot * (1 - k) ** 1.3, 0);
    }
    show(tears, n);
  }

  return {
    mesh: group, lob, pool,
    clear() { globs.forEach(end); for (const set of [drips, pools]) for (const o of set) o.live = false; lumps.count = tears.count = 0; },
    update(dt) {
      fly(dt);
      const pl = S.player?.pos;
      let hot = null;
      for (const p of pools) {
        if (!p.live) continue;
        if ((p.t -= dt) <= 0) { p.live = false; continue; }
        if (pl && Math.abs(pl.y - p.pos.y) < 0.5 && Math.hypot(pl.x - p.pos.x, pl.z - p.pos.z) < p.r) hot = p;
      }
      // Standing in slag hurts in ticks, so it reads as separate burns, and only where glowing slag is drawn under her.
      burn -= dt;
      if (hot && burn <= 0 && (S.vfx.slagAt?.(pl) ?? true)) { burn = 0.4; S.player.damage?.(hot.dps * 0.4, hot.pos.clone()); }
    },
  };
}
