/**
 * One Kilnborn: animation state, armour state, and the bridge between our flat pose arrays and the objects that
 * physics wants (hit volumes, ragdoll skeleton, loose plates). Instances are pooled and reset, never rebuilt.
 */
import * as THREE from 'three';
import { Pose } from './pose.js';
import { ease, FOOT, plantAll } from './motion/common.js';
import { tick } from './motion/reactions.js';
import { TIPS } from './wrecks.js';

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _v = new THREE.Vector3();
const HIDDEN = 1e-4;

export class Being {
  constructor(type, spec) {
    this.type = type; this.spec = spec;
    this.pose = new Pose(spec.rig);
    this.springs = new Float32Array(64);
    this.feet = new Float32Array(Math.max(1, spec.homes.length) * FOOT);
    this.spill = new THREE.Vector3(); this.runs = new THREE.Vector3(); // where a pour first struck the floor, and which way it runs
    this.tread = new Float32Array(this.feet.length / FOOT * 3); // where each foot is drawn, lifted or not
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.want = new THREE.Vector3(); this.look = new THREE.Vector3(); this.was = new THREE.Vector3();
    this.radius = spec.radius; this.height = spec.height;
    this.capsule = spec.flies ? null : { pos: this.pos, radius: type === 'saint' ? 1.05 : spec.radius, height: spec.height, stepHeight: type === 'saint' ? 0.7 : 0.4, mass: spec.mass, solid: true };
    this.react = { clip: null, t: 0, rate: 1, gain: 0, last: 0, yaw: 0 };
    this.push = { x: 0, z: -1 };        // which way the last blow sent it, in its own frame
    this.knock = { t: 9, k: 0, x: 0, z: 0, plate: -1 }; // the last hit: time since, strength, direction in its own frame, plate struck
    this.act = { name: '', t: 0, k: 0, dur: 1, side: 1, hold: false, fired: 0 };
    this.plates = [];
    spec.rig.bones.forEach((b, i) => { if (b.plate) this.plates.push({ i, name: b.name, part: b.plate.part, max: b.plate.hp, hp: 0, state: 0, loose: 0, tiltX: 0, tiltZ: 0, node: null, body: null, volumes: [] }); });
    this.plate = Object.fromEntries(this.plates.map((p) => [p.name, p]));
    this.rest = Float32Array.from(spec.rig.bones, (b) => spec.heat[b.name] ?? spec.glow);
    this.fuse = Float32Array.from(spec.rig.bones, (b) => spec.fuse?.[b.name] ?? 0);
    this.melt = Float32Array.from(spec.rig.bones, (b) => spec.melt?.[b.name] ?? 0);
    // Hit volumes read only matrixWorld, so they get bare matrices instead of a scene graph.
    const proxies = {};
    this.volumes = (spec.volumes || []).map(({ bone, part, center, half }) => {
      const node = (proxies[bone] ||= { id: bone, matrixWorld: new THREE.Matrix4(), updateWorldMatrix() {} });
      return { shape: 'box', bone: node, center, half, part, enabled: true };
    });
    for (const p of this.plates) p.volumes = this.volumes.filter((v) => v.bone.id === p.i);
    this.proxies = Object.values(proxies);
    this.nodes = null;
    this.slot = -1;
  }

  reset(pos, yaw, o, rng, ground) {
    const s = this.spec;
    this.hpScale = o.hpScale ?? 1; this.damageScale = o.damageScale ?? 1; this.accuracy = o.accuracy ?? 1; this.aggression = o.aggression ?? 1;
    this.maxHp = this.hp = s.hp * this.hpScale;
    this.pos.copy(pos); this.was.copy(pos); this.vel.set(0, 0, 0); this.want.set(0, 0, 0);
    this.yaw = yaw; this.turn = 0; this.fall = 0; this.rise = 0; this.accF = this.accS = 0;
    this.look.set(pos.x + Math.sin(yaw) * 9, pos.y + s.eye, pos.z + Math.cos(yaw) * 9);
    this.seed = rng(); this.phase = rng(); this.idleT = rng(); this.time = rng() * 20;
    this.travel = 0; this.stride = 0; this.moving = 0; this.pace = 0; this.backwards = false; this.level = undefined;
    this.aimW = 0; this.crouchW = 0; this.brace = 0; this.heel = 0; this.falls = null; this.veil = 0; this.puff = 0; this.primed = 0; this.perch = 0; this.lookYaw = this.lookPitch = 0;
    this.ringA = rng() * 6; this.ringB = rng() * 6;
    this.springs.fill(0);
    this.knock.t = 9;
    this.act.name = ''; this.act.hold = false; this.react.clip = null;
    this.dead = false; this.staggered = false; this.poise = s.poise; this.calm = 0; this.deadT = 0; this.gone = 0; this.lag = 0; this.fading = null; this.rocked = -9; this.blow = 0; this.blowAt = -9;
    this.holds = null; this.doll = null; this.pinned = null; this.collapse = 0; this.flare = 0; this.hurt = 0;
    this.pose.reset();
    this.pose.heat.set(this.rest); this.pose.molten.set(this.melt); this.pose.seed = this.seed;
    for (const p of this.plates) { p.hp = p.max * this.hpScale; p.state = 0; p.loose = p.tiltX = p.tiltZ = 0; p.body = null; }
    plantAll(this, s.homes, ground);
  }

  begin(name, dur, side = 1) { const a = this.act; a.name = name; a.t = 0; a.k = 0; a.dur = dur; a.side = side; a.fired = 0; }
  busy(name) { return name ? this.act.name === name : this.act.name !== ''; }

  /** Advance the action clock, derive accelerations for the springs, then pose. */
  animate(dt, env) {
    const a = this.act;
    this.time += dt;
    if (a.name && !a.hold) { a.t += dt; a.k = Math.min(1, a.t / a.dur); if (a.t >= a.dur && !this.dead) { a.name = ''; this.staggered = false; } }
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), h = 1 / Math.max(dt, 1e-3), ax = (this.vel.x - this.was.x) * h, az = (this.vel.z - this.was.z) * h, k = 1 - Math.exp(-9 * dt);
    this.accF += (Math.max(-22, Math.min(22, ax * s + az * c)) - this.accF) * k; this.accS += (Math.max(-22, Math.min(22, ax * c - az * s)) - this.accS) * k;
    this.was.copy(this.vel);
    this.pace += (Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 0.8) - this.pace) * k;
    const p = this.pose;
    tick(this, dt);
    this.unrattle(p);
    this.knock.t += dt;
    p.begin();
    this.spec.animate(this, dt, env);
    if (this.knock.t < 0.3 && !this.dead) this.rattle(p);
    p.finish();
  }

  /** A hit shakes every plate on its mounts, the one it struck most of all. */
  rattle(p) {
    const h = this.knock, w = (1 - h.t / 0.3) * h.k;
    for (const s of this.plates) {
      if (s.state || p.done[s.i]) continue;
      const o = s.i * 4, a = w * (s.i === h.plate ? 0.1 : 0.04);
      s.tiltX = Math.sin(h.t * 88 + s.i * 2.3) * a; s.tiltZ = Math.sin(h.t * 71 + s.i * 4.1) * a * 0.7;
      p.lq[o] += s.tiltX; p.lq[o + 2] += s.tiltZ;
    }
  }
  /** Takes last frame's rattle off again; joints that the motion sets itself are overwritten anyway. */
  unrattle(p) {
    for (const s of this.plates) if (s.tiltX || s.tiltZ) { p.lq[s.i * 4] -= s.tiltX; p.lq[s.i * 4 + 2] -= s.tiltZ; s.tiltX = s.tiltZ = 0; }
  }

  /** Heat follows the core: flares when hurt, gathers in the weapon before it fires, and dies away after death. */
  glow(dt) {
    const p = this.pose, boss = this.type === 'saint', cool = this.dead ? (boss ? 1.5 * Math.exp(-this.deadT / 24) : 1 - ease(this.deadT / 5)) * (0.9 + 0.1 * Math.sin(this.time * 23 + this.seed * 9)) : 1;
    this.flare *= Math.exp(-4 * dt);
    this.primed *= Math.exp(-6 * dt);
    if (this.dead) this.deadT += dt;
    const charge = (this.dead ? 0 : Math.max(0, this.puff) * 1.8) + this.flare;
    for (let i = 0; i < p.n; i++) p.heat[i] = Math.min(1.6, (this.rest[i] + charge * Math.min(1, this.rest[i] * 1.2) + this.primed * this.fuse[i]) * cool);
    if (this.spec.flies) {
      const id = this.spec.rig.id;
      p.heat[id.ringA] = p.heat[id.ringB] = (0.37 + 0.91 * this.veil) * cool;
    }
    for (const s of this.plates) if (s.state === 1) { s.loose += dt; p.heat[s.i] *= Math.exp(-1.6 * s.loose); }
  }

  /** Loose plates ride their rigid bodies; hit volumes follow the pose. */
  sync() {
    const p = this.pose;
    for (const s of this.plates) {
      for (const v of s.volumes) v.enabled = s.state === 0;
      if (s.state === 2) p.scale[s.i] = HIDDEN;
      if (s.state !== 1) continue;
      s.node.position.toArray(p.wp, s.i * 3); s.node.quaternion.toArray(p.wq, s.i * 4);
    }
    if (this.dead) return;
    for (const b of this.proxies) b.matrixWorld.compose(_p.fromArray(p.wp, b.id * 3), _q.fromArray(p.wq, b.id * 4), _v.setScalar(p.scale[b.id]));
  }

  bonePos(name, out) { return out.fromArray(this.pose.wp, this.spec.rig.id[name] * 3); }
  point(name, x, y, z, out) { const v = this.pose.point(this.spec.rig.id[name], x, y, z); return out.set(v[0], v[1], v[2]); }
  dir(name, x, y, z, out) { const v = this.pose.dir(this.spec.rig.id[name], x, y, z); return out.set(v[0], v[1], v[2]).normalize(); }

  /** Real skeleton for the ragdoll, built the first time this instance dies, set to the current pose. */
  skeleton() {
    const { bones } = this.spec.rig, p = this.pose;
    if (!this.nodes) {
      this.nodes = bones.map((b) => { const n = new THREE.Bone(); n.name = b.name; return n; });
      bones.forEach((b, i) => { if (b.parent >= 0) this.nodes[b.parent].add(this.nodes[i]); });
      this.tips = Object.entries(TIPS[this.type] || {}).map(([name, [bone, p]]) => {
        const n = new THREE.Object3D(); n.name = name; n.position.set(...p); this.nodes[this.spec.rig.id[bone]].add(n);
        return [name, n];
      });
    }
    bones.forEach((b, i) => {
      const n = this.nodes[i];
      n.position.fromArray(p.wp, i * 3); n.quaternion.fromArray(p.wq, i * 4);
      if (b.parent < 0) return;
      _r.fromArray(p.wq, b.parent * 4).invert();
      n.position.sub(_p.fromArray(p.wp, b.parent * 3)).applyQuaternion(_r); n.quaternion.premultiply(_r);
    });
    this.nodes[0].updateMatrixWorld(true);
    const names = this.spec.doll || bones.map((b) => b.name).filter((n) => /^(hips|spine|chest|head|(upper|lower)(Arm|Leg)[LR]|(hand|foot)[LR])$/.test(n));
    return Object.fromEntries([...names.map((n) => [n, this.nodes[this.spec.rig.id[n]]]), ...this.tips]);
  }

  /** Copies the ragdoll back into the pose. */
  readDoll(dt) {
    if (this.doll.read) { this.doll.read(dt); return; }
    if (this.doll.frozen && this.still) return;
    this.still = this.doll.frozen;
    this.nodes[0].updateMatrixWorld(true);
    this.nodes.forEach((n, i) => {
      n.matrixWorld.decompose(_p, _q, _v);
      _p.toArray(this.pose.wp, i * 3); _q.toArray(this.pose.wq, i * 4);
    });
  }
}
