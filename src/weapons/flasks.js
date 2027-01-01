/**
 * Ember flask: hold to open the valve and show the arc, release to throw. The fuse runs from the moment the valve
 * opens, so holding cooks it. The preview uses the same integrator as the throw, so the arc never lies.
 */
import * as THREE from 'three';
import { FLASK } from './specs.js';

const STEP = 1 / 60, POINTS = 60;

export function createFlasks(ctx, arsenal, ballistics) {
  const S = ctx.systems, group = new THREE.Group();
  group.name = 'flasks';
  ctx.scene.add(group);
  const v = new THREE.Vector3(), n = new THREE.Vector3(), start = new THREE.Vector3(), launch = new THREE.Vector3(), q = new THREE.Quaternion();
  const hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dist: 0, surface: '', object: null, part: null, mask: 0 };
  const Y = new THREE.Vector3(0, 1, 0);

  const pool = Array.from({ length: 4 }, () => {
    const mesh = arsenal.build('flask');
    mesh.visible = false;
    group.add(mesh);
    return { mesh, live: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), fuse: 0, rest: false, trail: null };
  });

  function dropTrail(b) { b.trail?.release(); b.trail = null; }

  /** One fixed step of flight. Returns the speed of an impact, or 0. */
  function integrate(b, dt) {
    b.vel.y -= FLASK.gravity * dt;
    let left = dt, struck = 0;
    for (let i = 0; i < 3 && left > 1e-5; i++) {
      const speed = b.vel.length();
      if (speed < 1e-4) break;
      n.copy(b.vel).divideScalar(speed);
      const h = ballistics.sweep(b.pos, n, FLASK.radius, speed * left, hit);
      if (!h || h.dist >= speed * left) { b.pos.addScaledVector(n, speed * left); break; }
      b.pos.addScaledVector(n, Math.max(0, h.dist - 0.002));
      left -= h.dist / speed;
      const into = -b.vel.dot(h.normal);
      struck = Math.max(struck, into);
      b.vel.addScaledVector(h.normal, into);
      b.vel.multiplyScalar(FLASK.grip + (1 - FLASK.grip) * Math.max(0, 1 - into * 0.25));
      if (into > 0.9) b.vel.addScaledVector(h.normal, into * FLASK.bounce);
      b.surface = h.surface;
    }
    return struck;
  }

  /* Arc ribbon: a strip facing the camera from the hand to the ground, and there a ring as wide as the blast. Both are drawn
     twice, the second time faintly where something stands in front, so her own head and back do not cut them in pieces. */
  const pos = new Float32Array(POINTS * 2 * 3), along = new Float32Array(POINTS * 2 * 2), index = [];
  for (let i = 0; i < POINTS; i++) { along.set([i / (POINTS - 1), 0, i / (POINTS - 1), 1], i * 4); if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(along, 2));
  geo.setIndex(index);
  const uniforms = { uT: { value: 0 }, uLen: { value: 1 }, uHot: { value: 0 } };
  const common = { transparent: true, depthWrite: false, side: THREE.DoubleSide };
  const seen = { ...uniforms, uSeen: { value: 1 } }, hidden = { ...uniforms, uSeen: { value: 0.3 } };
  const both = (geometry, fragmentShader) => [[seen, THREE.LessEqualDepth], [hidden, THREE.GreaterDepth]].map(([u, depthFunc]) => new THREE.Mesh(geometry, new THREE.ShaderMaterial({ ...common, uniforms: u, depthFunc, vertexShader, fragmentShader })));
  const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const arcs = both(geo, `
    varying vec2 vUv; uniform float uT, uLen, uHot, uSeen;
    void main() {
      /* A bright core in a dark edge, which keeps it readable on sky, fire and wet stone alike. Pulses run along it to the ground. */
      float s = fract(vUv.x * uLen * 1.1 - uT * 2.2), pulse = smoothstep(0.0, 0.5, s) * smoothstep(1.0, 0.8, s);
      float across = 1.0 - abs(vUv.y * 2.0 - 1.0), aa = fwidth(across), core = smoothstep(0.42 - aa, 0.42 + aa, across);
      vec3 hot = mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.13, 0.015), uHot);
      gl_FragColor = vec4(mix(vec3(0.02, 0.008, 0.004), hot * mix(1.5, 3.4, pulse), core), mix(0.5, 0.95, core) * smoothstep(0.0, aa + 0.12, across) * uSeen);
    }`);
  const disc = new THREE.PlaneGeometry(FLASK.blast * 2.1, FLASK.blast * 2.1);
  const rings = both(disc, `
    varying vec2 vUv; uniform float uT, uHot, uSeen;
    void main() {
      /* r in metres from the landing point: a mark there, and the edge of the blast with teeth that point in. */
      const float R = BLAST;
      vec2 p = (vUv - 0.5) * R * 2.1; float r = length(p), w = fwidth(r), a = atan(p.y, p.x);
      float edge = smoothstep(0.05 + w, 0.03, abs(r - R)), tooth = step(0.82, fract(a * 5.7296 + uT * 0.12)) * smoothstep(R - 0.34 - w, R - 0.34, r) * step(r, R);
      float spot = max(smoothstep(0.045 + w, 0.02, abs(r - 0.34)), smoothstep(0.1 + w, 0.07, r)), k = fract(uT * 0.8);
      /* The wash over the ground stays on the ground: nothing that stands in front is tinted. */
      float wash = (smoothstep(0.1, 0.0, abs(r - k * R)) * (1.0 - k) * 0.22 + 0.035 * smoothstep(0.3 * R, R, r)) * step(r, R) * step(0.5, uSeen);
      vec3 hot = mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.13, 0.015), uHot);
      float a2 = clamp(max(max(edge, spot), tooth * 0.6) + wash, 0.0, 1.0);
      if (a2 < 0.004) discard;
      gl_FragColor = vec4(hot * 1.9, a2 * 0.9 * uSeen);
    }`.replace('BLAST', FLASK.blast.toFixed(2)));
  const guide = [...arcs, ...rings];
  guide.forEach((m) => { m.frustumCulled = m.visible = false; m.renderOrder = 20; });
  group.add(...guide);

  const probe = { pos: new THREE.Vector3(), vel: new THREE.Vector3() }, path = Array.from({ length: POINTS }, () => new THREE.Vector3());

  function throwFrom() {
    ctx.camera.updateWorldMatrix(true, false);
    n.setFromMatrixColumn(ctx.camera.matrixWorld, 2).negate();
    const hand = S.player?.throwPoint || S.player?.rig?.handL;
    if (hand?.isObject3D) hand.getWorldPosition(start);
    else if (hand?.isVector3) start.copy(hand);
    else if (S.player?.pos) start.copy(S.player.pos).addScaledVector(Y, 1.62).addScaledVector(n, 0.35);
    else start.setFromMatrixPosition(ctx.camera.matrixWorld).addScaledVector(n, 0.5);
    launch.copy(n);
    launch.y += FLASK.lift;
    launch.normalize().multiplyScalar(FLASK.speed);
  }

  function preview() {
    throwFrom();
    probe.pos.copy(start); probe.vel.copy(launch);
    let count = 0, len = 0, landed = false;
    path[count++].copy(start);
    // Off walls it bounces on; the first floor it meets is where the blast is drawn.
    for (let i = 0; i < 170 && count < POINTS && !landed; i++) {
      const struck = integrate(probe, STEP);
      if (struck > 0 && hit.normal.y > 0.6) {
        landed = true;
        for (const ring of rings) { ring.position.copy(hit.point).addScaledVector(hit.normal, 0.05); ring.quaternion.setFromUnitVectors(Z, hit.normal); }
      }
      if (i % 3 === 2 || struck > 0.9 || landed) { len += path[count - 1].distanceTo(probe.pos); path[count++].copy(probe.pos); }
    }
    for (let i = count; i < POINTS; i++) path[i].copy(path[count - 1]);
    const cam = v.setFromMatrixPosition(ctx.camera.matrixWorld);
    for (let i = 0; i < POINTS; i++) {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(count - 1, i + 1)];
      side.copy(b).sub(a).cross(eye.copy(cam).sub(path[i])).normalize();
      // Constant size on screen, so the far end stays readable.
      const w = 0.0052 * eye.length();
      for (let k = 0; k < 2; k++) pos.set([path[i].x + side.x * w * (k * 2 - 1), path[i].y + side.y * w * (k * 2 - 1), path[i].z + side.z * w * (k * 2 - 1)], (i * 2 + k) * 3);
    }
    geo.attributes.position.needsUpdate = true;
    uniforms.uLen.value = Math.max(1, len);
    for (const m of arcs) m.visible = true;
    for (const m of rings) m.visible = landed;
  }
  const hide = () => guide.forEach((m) => { m.visible = false; });
  const side = new THREE.Vector3(), eye = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);

  const api = {
    count: FLASK.start,
    /** Seconds left on a flask in the hand, or null. */
    held: null,
    get aiming() { return api.held !== null; },
    live: pool,
    /** Opens the valve. Returns false with none left. */
    hold() {
      if (api.held !== null) return true;
      if (api.count <= 0) return false;
      api.held = FLASK.fuse;
      S.audio?.play?.('vent_open', { gain: 0.4, rate: 1.5 });
      return true;
    },
    release() {
      if (api.held === null) return false;
      const b = pool.find((p) => !p.live);
      const fuse = api.held;
      api.held = null;
      hide();
      if (!b) return false;
      api.count--;
      throwFrom();
      b.pos.copy(start); b.vel.copy(launch); b.fuse = fuse; b.live = true; b.rest = false;
      b.spin.set(-9, 2.5, -3);
      b.mesh.visible = true;
      b.mesh.position.copy(start);
      b.trail = S.vfx?.emitter?.('flask', { pos: start }) || null;
      S.audio?.play?.('flask_throw', { pos: start });
      ctx.events.emit('throw', { weapon: 'flask', pos: start.clone(), fuse });
      return true;
    },
    cancel() { api.held = null; hide(); },
    reset() { api.cancel(); api.count = FLASK.start; pool.forEach((b) => { b.live = false; b.mesh.visible = false; dropTrail(b); }); },

    fixedUpdate(dt) {
      for (const b of pool) {
        if (!b.live) continue;
        if (b.rest) continue;
        const struck = integrate(b, dt);
        if (struck > 1.2) {
          S.audio?.play?.('flask_bounce', { pos: b.pos, gain: Math.min(1, struck / 7) });
          b.spin.set(-b.vel.z * 5, b.spin.y * 0.4, b.vel.x * 5);
        }
        if (struck > 0 && b.vel.lengthSq() < 0.05) { b.rest = true; b.spin.set(0, 0, 0); }
      }
    },
    update(dt) {
      uniforms.uT.value += dt;
      if (api.held !== null) {
        api.held -= dt;
        uniforms.uHot.value = 1 - api.held / FLASK.fuse;
        if (api.held <= 0) {
          // Cooked too long.
          throwFrom();
          api.cancel();
          api.count--;
          ballistics.blast(start, { radius: FLASK.blast, damage: FLASK.damage, selfDamage: FLASK.selfDamage });
        } else preview();
      }
      for (const b of pool) {
        if (!b.live) continue;
        b.fuse -= dt;
        const age = 1 - Math.max(0, b.fuse) / FLASK.fuse, beat = Math.max(0, Math.sin(b.fuse * (9 + 26 * age * age)));
        const u = b.mesh.userData;
        u.heat.x = 0.55 + 0.35 * age + 0.2 * beat;
        u.heat.w += dt * (0.02 + 0.1 * age);
        u.parts.lever.rotation.y = Math.PI / 2;
        b.mesh.position.copy(b.pos);
        b.trail?.pos.copy(b.pos);
        const w = b.spin.length();
        if (w > 0.01) b.mesh.quaternion.premultiply(q.setFromAxisAngle(n.copy(b.spin).divideScalar(w), w * dt));
        if (b.fuse <= 0) {
          b.live = false;
          b.mesh.visible = false;
          dropTrail(b);
          ballistics.blast(b.pos, { radius: FLASK.blast, damage: FLASK.damage, selfDamage: FLASK.selfDamage });
        }
      }
    },
    dispose() { pool.forEach(dropTrail); ctx.scene.remove(group); geo.dispose(); disc.dispose(); guide.forEach((m) => m.material.dispose()); },
  };
  return api;
}
