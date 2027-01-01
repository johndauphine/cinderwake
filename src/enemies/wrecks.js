/**
 * How each body falls. Shard and Bellows need their own ragdoll definitions (format: src/physics/ragdoll.js); the
 * Potter uses the standard humanoid. The Lantern is a rigid drum that drags its chain until it strikes the ground, when
 * the chain tears loose and lies where it drops.
 */
import * as THREE from 'three';
import { HUMANOID } from '../physics/ragdoll.js';

/** End points of bones that have no child to mark them: name -> [bone, point in bone space]. */
export const TIPS = {
  shard: { nose: ['head', [0, -0.06, 0.27]], tipL: ['bladeL', [0, -0.6, 0.02]], tipR: ['bladeR', [0, -0.6, 0.02]], hoofL: ['toeL', [0, -0.21, 0]], hoofR: ['toeR', [0, -0.21, 0]] },
};

const both = (f) => [...f('L', -1), ...f('R', 1)];

const SHARD = {
  particles: {
    body: { bone: 'body', r: 0.1, m: 9 }, chest: { bone: 'chest', r: 0.15, m: 12 }, rump: { bone: 'rump', r: 0.12, m: 9 },
    neck: { bone: 'neck', r: 0.07, m: 3 }, head: { bone: 'head', r: 0.07, m: 3 }, nose: { bone: 'nose', r: 0.035, m: 1 },
    ...Object.fromEntries(both((k) => [
      [`fore${k}`, { bone: `fore${k}`, r: 0.07, m: 3 }], [`blade${k}`, { bone: `blade${k}`, r: 0.05, m: 2.5 }], [`tip${k}`, { bone: `tip${k}`, r: 0.03, m: 1 }],
      [`thigh${k}`, { bone: `thigh${k}`, r: 0.07, m: 3 }], [`shin${k}`, { bone: `shin${k}`, r: 0.05, m: 2 }], [`toe${k}`, { bone: `toe${k}`, r: 0.04, m: 1.5 }], [`hoof${k}`, { bone: `hoof${k}`, r: 0.035, m: 1 }],
    ])),
  },
  // The spine lies along Z, so "up" in these frames is the way the animal faces and "forward" is down.
  frames: { torso: { right: ['foreL', 'foreR'], up: ['body', 'chest'] }, pelvis: { right: ['thighL', 'thighR'], up: ['rump', 'body'] } },
  drive: [
    { bone: 'body', frame: 'torso' }, { bone: 'chest', frame: 'torso' }, { bone: 'rump', frame: 'pelvis' },
    { bone: 'neck', from: 'neck', to: 'head', parent: 'chest' }, { bone: 'head', from: 'head', to: 'nose', parent: 'neck' },
    ...both((k) => [
      { bone: `fore${k}`, from: `fore${k}`, to: `blade${k}`, parent: 'chest' }, { bone: `blade${k}`, from: `blade${k}`, to: `tip${k}`, parent: `fore${k}` },
      { bone: `thigh${k}`, from: `thigh${k}`, to: `shin${k}`, parent: 'rump' }, { bone: `shin${k}`, from: `shin${k}`, to: `toe${k}`, parent: `thigh${k}` }, { bone: `toe${k}`, from: `toe${k}`, to: `hoof${k}`, parent: `shin${k}` },
    ]),
  ],
  links: [
    ['body', 'chest'], ['body', 'rump'], ['chest', 'rump', 0.86, 1], ['foreL', 'foreR'], ['thighL', 'thighR'],
    ['chest', 'neck'], ['neck', 'head'], ['head', 'nose'], ['chest', 'head', 0.7, 1], ['neck', 'nose', 0.7, 1],
    ...both((k) => [
      ['chest', `fore${k}`], ['body', `fore${k}`], ['neck', `fore${k}`, 0.9, 1.1], ['rump', `thigh${k}`], ['body', `thigh${k}`], ['chest', `thigh${k}`, 0.88, 1.06],
      [`fore${k}`, `blade${k}`], [`blade${k}`, `tip${k}`], [`fore${k}`, `tip${k}`, 0.62, 1], [`thigh${k}`, `shin${k}`], [`shin${k}`, `toe${k}`], [`toe${k}`, `hoof${k}`],
      [`thigh${k}`, `toe${k}`, 0.6, 1], [`shin${k}`, `hoof${k}`, 0.6, 1],
    ]),
  ],
  cones: both((k, x) => [
    { joint: `fore${k}`, tip: `blade${k}`, frame: 'torso', axis: [0.55 * x, 0.1, 0.8], deg: 72 },
    { joint: `thigh${k}`, tip: `shin${k}`, frame: 'pelvis', axis: [0.3 * x, 0.2, 0.9], deg: 66 },
  ]),
  hinges: [],
  apart: [['tipL', 'tipR', 0.1], ['toeL', 'toeR', 0.1], ['bladeL', 'chest', 0.16], ['bladeR', 'chest', 0.16], ['shinL', 'rump', 0.14], ['shinR', 'rump', 0.14]],
  mids: [['body', 'chest', 0.12], ['body', 'rump', 0.1], ['foreL', 'bladeL', 0.055], ['foreR', 'bladeR', 0.055], ['bladeL', 'tipL', 0.04], ['bladeR', 'tipR', 0.04], ['thighL', 'shinL', 0.05], ['thighR', 'shinR', 0.05]],
};

/** The humanoid with a boiler for a torso and drums for limbs. */
const girth = { hips: 0.3, chest: 0.42, neck: 0.16, crown: 0.16, shL: 0.22, shR: 0.22, elL: 0.13, elR: 0.13, haL: 0.16, haR: 0.16, hiL: 0.18, hiR: 0.18, knL: 0.17, knR: 0.17, anL: 0.15, anR: 0.15, toL: 0.1, toR: 0.1 };
const BELLOWS = {
  ...HUMANOID,
  particles: Object.fromEntries(Object.entries(HUMANOID.particles).map(([k, p]) => [k, { ...p, r: girth[k] }])),
  mids: [...HUMANOID.mids.map(([a, b, r]) => [a, b, a === 'hips' || a === 'chest' ? 0.46 : r * 1.9]), ['hiL', 'shL', 0.3], ['hiR', 'shR', 0.3]],
  apart: HUMANOID.apart.map(([a, b, d]) => [a, b, d * 2]),
};

export const RAGDOLL = { shard: SHARD, bellows: BELLOWS };

/** Stand-in for a ragdoll: one rigid body, five links of chain, the same few members the caller reads. */
export class Drum {
  constructor(e, physics, ground, vel, spin) {
    const p = e.pose, id = e.spec.rig.id;
    this.e = e; this.ground = ground; this.node = new THREE.Object3D(); this.contact = 0; this.frozen = false;
    this.links = Array.from({ length: 6 }, (_, i) => {
      const at = i < 5 ? new THREE.Vector3().fromArray(p.wp, id[`tail${i}`] * 3) : e.point('tail4', 0, -0.2, 0, new THREE.Vector3());
      return { at, was: at.clone().addScaledVector(vel, -1 / 60) };
    });
    this.long = this.links.slice(1).map((l, i) => l.at.distanceTo(this.links[i].at));
    this.body = physics.addBody({
      shape: { type: 'box', half: new THREE.Vector3(0.3, 0.3, 0.3) }, pos: new THREE.Vector3().fromArray(p.wp, 0), quat: new THREE.Quaternion().fromArray(p.wq, 0),
      mesh: this.node, removeMesh: false, vel, angVel: spin, mass: e.spec.mass, surface: 'ceramic', life: 60, onImpact: () => { this.contact = 1; },
    });
    this.node.position.fromArray(p.wp, 0); this.node.quaternion.fromArray(p.wq, 0);
  }

  read(dt) {
    const { e, links, long } = this, p = e.pose, id = e.spec.rig.id;
    p.begin();
    this.node.position.toArray(p.wp, 0); this.node.quaternion.toArray(p.wq, 0); p.done[0] = 1;
    const h = Math.min(dt, 1 / 30);
    links.forEach((l, i) => {
      if (!i && !this.contact) { const v = p.point(0, 0, -0.4, 0); l.was.copy(l.at); l.at.set(v[0], v[1], v[2]); return; }
      const { at, was } = l, x = at.x, y = at.y, z = at.z, floor = this.ground(x, z) + 0.045, rub = at.y <= floor + 0.01 ? 0.7 : 0.985;
      at.x += (x - was.x) * rub; at.y += (y - was.y) * 0.985 - 13 * h * h; at.z += (z - was.z) * rub;
      was.set(x, y, z);
      if (at.y < floor) at.y = floor;
    });
    for (let it = 0; it < 5; it++) for (let i = 1; i < 6; i++) {
      const a = links[i - 1].at, b = links[i].at, d = Math.max(1e-4, a.distanceTo(b)), k = (d - long[i - 1]) / d, w = i === 1 && !this.contact ? 0 : 0.5;
      const dx = (b.x - a.x) * k, dy = (b.y - a.y) * k, dz = (b.z - a.z) * k;
      a.x += dx * w; a.y += dy * w; a.z += dz * w; b.x -= dx * (1 - w); b.y -= dy * (1 - w); b.z -= dz * (1 - w);
    }
    for (let i = 0; i < 5; i++) {
      const a = links[i].at, b = links[i + 1].at, t = id[`tail${i}`];
      a.toArray(p.wp, t * 3); p.hang(t, b.x - a.x, b.y - a.y, b.z - a.z, 0.2, 0.1, 1);
    }
    p.finish();
  }

  dispose() { this.body.remove?.(); }
}
