/**
 * What each Kilnborn is made of: model, motion, numbers and hit volumes.
 *
 * volumes: [bone, part, radius, a, b?]; one point makes a sphere, two make a capsule. Points are in bone space.
 * core:    parts that show the molten core, and the plate that covers each (null if always open).
 * heat:    resting glow per bone, 0..1; anything not listed gets `glow`.
 */
import * as potterModel from './models/potter.js';
import * as shardModel from './models/shard.js';
import * as bellowsModel from './models/bellows.js';
import * as lanternModel from './models/lantern.js';
import * as saintModel from './models/saint.js';
import { createHumanoid, potter, bellows } from './motion/humanoid.js';
import { shard, lantern, saint } from './motion/creatures.js';

const potterBody = createHumanoid(potterModel.rig, { dim: potterModel.DIM, homes: [[0.17, 0.09], [-0.17, -0.1]], stride: 1, cadence: 1.1, idleRate: 0.8, slack: 0.13, shuffle: 0.34, lift: 1, ahead: 0.1, size: 1 });
const bellowsBody = createHumanoid(bellowsModel.rig, { dim: bellowsModel.DIM, homes: [[0.4, 0.14], [-0.4, -0.12]], stride: 1.12, cadence: 1.55, idleRate: 0.5, slack: 0.22, shuffle: 0.6, lift: 1.35, ahead: 0.04, size: 1.5 });

const pair = (f) => [...f('L', 1), ...f('R', -1)];
const S = shardModel.DIM, P = potterModel.DIM, B = bellowsModel.DIM, T = saintModel.DIM;

export const SPECIES = {
  shard: {
    ...shardModel, animate: shard, homes: shard.homes, max: 24, detail: 0.46, lod: [8, 18],
    hp: 60, radius: 0.42, height: 1.15, eye: 0.9, mass: 60, speed: 6.4, stroll: 2.2, accel: 20, turn: 7.5, poise: 30, stagger: 1.0, glow: 0.12,
    heat: { chest: 1, ribs: 1, body: 0.9, head: 1, mask: 0.9, rump: 0.6 }, core: { rump: 'bowl', body: null },
    volumes: [
      ['head', 'head', 0.1, [0, 0, 0], [0, -0.05, 0.22]], ['chest', 'chest', 0.17, [0, 0, -0.12], [0, 0, 0.14]],
      ['body', 'body', 0.1, [0, 0, -0.1], [0, 0, 0.1]], ['rump', 'rump', 0.13, [0, 0, -0.18], [0, 0, 0.02]],
      ...pair((k) => [[`fore${k}`, `arm${k}`, 0.07, [0, 0, 0], [0, -S.upper, 0]], [`blade${k}`, `arm${k}`, 0.055, [0, 0.12, 0], [0, -0.55, 0]],
        [`thigh${k}`, `leg${k}`, 0.065, [0, 0, 0], [0, -S.thigh, 0]], [`shin${k}`, `leg${k}`, 0.05, [0, 0, 0], [0, -S.shin, 0]]]),
    ],
    doll: ['body', 'chest', 'rump', 'neck', 'head', ...pair((k) => [`fore${k}`, `blade${k}`, `thigh${k}`, `shin${k}`, `toe${k}`])],
  },
  potter: {
    ...potterModel, animate: potter(potterBody), homes: potterBody.o.homes, max: 24, detail: 0.47, lod: [9, 21],
    hp: 140, radius: 0.4, height: 1.9, eye: 1.6, mass: 120, speed: 3.9, stroll: 1.5, accel: 9, turn: 5, poise: 55, stagger: 1.5, glow: 0.1,
    heat: { chest: 1, chestPlate: 1, backPlate: 0.7, head: 1, mask: 1, gun: 1, spine: 0.7 }, core: { chest: 'chestPlate', head: 'mask', back: 'backPlate' },
    volumes: [
      ['head', 'head', 0.145, [0, 0.11, 0.01]], ['chest', 'chest', 0.19, [0, 0.04, 0], [0, 0.24, 0]], ['spine', 'chest', 0.15, [0, 0, 0]],
      ['hips', 'hips', 0.17, [-0.06, 0, 0], [0.06, 0, 0]],
      ...pair((k) => [[`upperArm${k}`, `arm${k}`, 0.1, [0, 0, 0], [0, -P.upper, 0]], [`lowerArm${k}`, `arm${k}`, 0.075, [0, 0, 0], [0, -P.fore, 0]],
        [`upperLeg${k}`, `leg${k}`, 0.1, [0, -0.03, 0], [0, -P.thigh, 0]], [`lowerLeg${k}`, `leg${k}`, 0.085, [0, 0, 0], [0, -P.shin, 0]]]),
    ],
  },
  bellows: {
    ...bellowsModel, animate: bellows(bellowsBody), homes: bellowsBody.o.homes, max: 8, lod: [13, 28],
    hp: 700, radius: 0.72, height: 2.5, eye: 1.9, mass: 520, speed: 1.75, stroll: 1.1, accel: 3.2, turn: 1.35, poise: 230, stagger: 1.9, glow: 0.1,
    heat: { spine: 1, bowl: 1, hoop1: 0.8, hoop2: 0.8, hoop3: 0.8, vent: 1.15, head: 1, mask: 1, handR: 0.9 }, core: { belly: 'bowl', vent: null },
    volumes: [
      ['vent', 'vent', 0.2, [0, 0, -0.02]], ['head', 'head', 0.19, [0, 0.12, 0]], ['chest', 'back', 0.42, [-0.22, 0.24, -0.08], [0.22, 0.24, -0.08]],
      ['bowl', 'belly', 0.52, [0, 0, 0]], ['spine', 'body', 0.46, [0, 0.16, -0.12]], ['hips', 'hips', 0.26, [-0.2, 0, 0], [0.2, 0, 0]],
      ...pair((k) => [[`upperArm${k}`, `arm${k}`, 0.24, [0, 0, 0], [0, -0.14, 0]], [`lowerArm${k}`, `arm${k}`, 0.15, [0, 0.05, 0], [0, -B.fore, 0]],
        [`upperLeg${k}`, `leg${k}`, 0.2, [0, -0.05, 0], [0, -B.thigh, 0]], [`lowerLeg${k}`, `leg${k}`, 0.2, [0, -0.08, 0], [0, -B.shin, 0]]]),
    ],
  },
  lantern: {
    ...lanternModel, animate: lantern, homes: [], max: 8, lod: [10, 22],
    hp: 180, radius: 0.5, height: 1, eye: 2.3, mass: 70, speed: 3.6, stroll: 1.6, accel: 4.5, turn: 2.4, poise: 70, stagger: 1.7, glow: 0.12, flies: true,
    heat: { core: 1.1, jar: 1, cowl: 0.6 }, core: { body: 'jar' },
    volumes: [['core', 'body', 0.29, [0, -0.1, 0], [0, 0.1, 0]], ['cowl', 'head', 0.2, [0, 0, 0]], ['tail1', 'tail', 0.08, [0, 0.1, 0], [0, -0.3, 0]]],
  },
  saint: {
    ...saintModel, animate: saint, homes: saint.homes, max: 1, lod: [30, 60],
    hp: 6000, radius: 1.35, height: 4.4, eye: 3.9, mass: 5200, speed: 1.5, stroll: 1.2, accel: 1.4, turn: 0.55, poise: 1500, stagger: 3.2, glow: 0.12,
    heat: { body: 1.1, hood: 1.15, crucible: 1.3, halo: 0.5, coreF: 0.9, coreL: 0.9, coreR: 0.9 }, core: {},
    volumes: [
      ['coreF', 'core0', 0.3, [0, 0.375, 0.6]], ['coreL', 'core1', 0.3, [Math.sin(2.094) * 0.6, 0.375, Math.cos(2.094) * 0.6]], ['coreR', 'core2', 0.3, [Math.sin(4.189) * 0.6, 0.375, Math.cos(4.189) * 0.6]],
      ['body', 'body', 0.68, [0, -0.15, 0], [0, 0.55, 0]], ['hood', 'head', 0.3, [0, 0.35, 0], [0, 0.65, 0.05]], ['crucible', 'crucible', 0.46, [0, -0.08, 0]],
      ...saintModel.LEGS.flatMap((_, i) => [[`hip${i}`, `leg${i}`, 0.24, [0, -0.15, 0], [0, -T.upper + 0.2, 0]], [`limb${i}`, `leg${i}`, 0.15, [0, 0, 0], [0, -T.lower + 0.3, 0]]]),
    ],
  },
};
