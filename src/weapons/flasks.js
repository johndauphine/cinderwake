/**
 * Ember flask: hold to open the valve and show the arc, release to throw. The fuse runs from the moment the valve
 * opens, so holding cooks it. The preview uses the same integrator as the throw, so the arc never lies.
 */
import * as THREE from 'three';
import { FLASK } from './specs.js';

const STEP = 1 / 60, POINTS = 56;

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

  /* Arc ribbon: a dashed strip facing the camera, with a ring where the flask will first land. */
  const pos = new Float32Array(POINTS * 2 * 3), along = new Float32Array(POINTS * 2 * 2), index = [];
  for (let i = 0; i < POINTS; i++) { along.set([i / (POINTS - 1), 0, i / (POINTS - 1), 1], i * 4); if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(along, 2));
  geo.setIndex(index);
  const uniforms = { uT: { value: 0 }, uLen: { value: 1 }, uHot: { value: 0 } };
  const common = { uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: true };
  const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const arc = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...common, vertexShader, fragmentShader: `
    varying vec2 vUv; uniform float uT, uLen, uHot;
    void main() {
      float s = fract(vUv.x * uLen * 4.2 - uT * 1.4), dash = smoothstep(0.0, 0.08, s) * smoothstep(0.62, 0.5, s);
      float across = 1.0 - abs(vUv.y * 2.0 - 1.0), a = dash * smoothstep(0.0, 0.5, across) * smoothstep(0.02, 0.16, vUv.x) * mix(1.0, 0.45, vUv.x);
      gl_FragColor = vec4(mix(vec3(1.0, 0.3, 0.05), vec3(1.0, 0.1, 0.01), uHot) * 1.1, a * 0.85);
    }` }));
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...common, vertexShader, fragmentShader: `
    varying vec2 vUv; uniform float uT, uHot;
    void main() {
      vec2 p = vUv * 2.0 - 1.0; float r = length(p), w = fwidth(r), a = atan(p.y, p.x);
      float edge = smoothstep(0.03 + w, 0.012, abs(r - 0.92)), ticks = step(0.5, fract(a * 1.9099 + uT * 0.3)) * smoothstep(0.03 + w, 0.012, abs(r - 0.8));
      float pulse = smoothstep(0.08, 0.0, abs(r - fract(uT * 0.9) * 0.9)) * (1.0 - fract(uT * 0.9)) * 0.5;
      gl_FragColor = vec4(mix(vec3(1.0, 0.3, 0.05), vec3(1.0, 0.1, 0.01), uHot) * 1.1, (edge + ticks * 0.6 + pulse) * 0.8);
    }` }));
  arc.frustumCulled = ring.frustumCulled = false;
  arc.visible = ring.visible = false;
  arc.renderOrder = ring.renderOrder = 20;
  group.add(arc, ring);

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
    let count = 0, bounces = 0, len = 0, landed = false;
    path[count++].copy(start);
    for (let i = 0; i < 150 && count < POINTS && bounces < 2; i++) {
      const struck = integrate(probe, STEP);
      if (struck > 0.9) {
        bounces++;
        if (!landed) { landed = true; ring.position.copy(hit.point).addScaledVector(hit.normal, 0.03); ring.quaternion.setFromUnitVectors(Z, n.copy(hit.normal)); }
      }
      if (i % 3 === 2 || struck > 0.9) { len += path[count - 1].distanceTo(probe.pos); path[count++].copy(probe.pos); }
    }
    for (let i = count; i < POINTS; i++) path[i].copy(path[count - 1]);
    const cam = v.setFromMatrixPosition(ctx.camera.matrixWorld);
    for (let i = 0; i < POINTS; i++) {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(count - 1, i + 1)];
      side.copy(b).sub(a).cross(eye.copy(cam).sub(path[i])).normalize();
      // Constant size on screen, so the far end stays readable.
      const w = 0.0032 * eye.length();
      for (let k = 0; k < 2; k++) pos.set([path[i].x + side.x * w * (k * 2 - 1), path[i].y + side.y * w * (k * 2 - 1), path[i].z + side.z * w * (k * 2 - 1)], (i * 2 + k) * 3);
    }
    geo.attributes.position.needsUpdate = true;
    uniforms.uLen.value = Math.max(1, len);
    ring.scale.setScalar(1.1);
    ring.visible = landed;
  }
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
      arc.visible = ring.visible = false;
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
    cancel() { api.held = null; arc.visible = ring.visible = false; },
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
        } else { preview(); arc.visible = true; }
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
    dispose() { pool.forEach(dropTrail); ctx.scene.remove(group); geo.dispose(); arc.material.dispose(); ring.geometry.dispose(); ring.material.dispose(); },
  };
  return api;
}
