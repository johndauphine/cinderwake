/**
 * What each Kilnborn is made of: model, motion, numbers and hit volumes.
 *
 * parts:   the part name for hits on a bone and on everything that hangs from it. Plates carry their own.
 * pad:     metres added all round the hit volumes, which are fitted to the shapes at load (hull.js)
 * extra:   further volumes for weak points that must win over the armour round them: [bone, part, centre, half size]
 * core:    parts that show the molten core, and the plate that covers each (null if always open).
 * heat:    resting glow per bone, 0..1; anything not listed gets `glow`.
 * fuse:    how much hotter a bone gets as an attack is prepared.
 * melt:    0..1, how far the crust on a bone's slag has melted away, leaving it evenly bright.
 */
import * as potterModel from './models/potter.js';
import * as shardModel from './models/shard.js';
import * as bellowsModel from './models/bellows.js';
import * as lanternModel from './models/lantern.js';
import * as saintModel from './models/saint.js';
import { createHumanoid, potter, bellows } from './motion/humanoid.js';
import { shard, lantern, saint } from './motion/creatures.js';

const potterBody = createHumanoid(potterModel.rig, { dim: potterModel.DIM, homes: [[0.21, 0.17], [-0.21, -0.17]], stride: 1, cadence: 1.1, idleRate: 0.8, slack: 0.13, shuffle: 0.34, lift: 1, ahead: 0.1, size: 1 });
const bellowsBody = createHumanoid(bellowsModel.rig, { dim: bellowsModel.DIM, homes: [[0.4, 0.14], [-0.4, -0.12]], stride: 1.12, cadence: 1.55, idleRate: 0.5, slack: 0.22, shuffle: 0.6, lift: 1.35, ahead: 0.04, size: 1.5 });

const pair = (f) => [...f('L', 1), ...f('R', -1)];
/** { upperArm: 'arm' } becomes { upperArmL: 'armL', upperArmR: 'armR' }. */
const limbs = (o) => Object.fromEntries(Object.entries(o).flatMap(([bone, part]) => pair((k) => [[bone + k, part + k]])));

export const SPECIES = {
  shard: {
    ...shardModel, animate: shard, homes: shard.homes, max: 24, detail: 0.205, lod: [8, 18],
    hp: 60, radius: 0.42, height: 1.15, eye: 0.9, mass: 60, speed: 6.4, stroll: 2.2, accel: 20, turn: 7.5, poise: 30, stagger: 1.0, glow: 0.12,
    heat: { chest: 1.35, lames: 1, body: 1.3, neck: 0.3, head: 1, mask: 0.8, rump: 1.3 }, fuse: { neck: 1.3, head: 0.85 }, melt: { chest: 0.5, body: 0.5, rump: 0.5, neck: 0.5 }, core: { chest: 'lames', rump: 'haunch', head: 'mask', body: null },
    parts: { body: 'body', chest: 'chest', rump: 'rump', neck: 'head', ...limbs({ fore: 'arm', thigh: 'leg' }) }, pad: 0.045,
    doll: ['body', 'chest', 'rump', 'neck', 'head', ...pair((k) => [`fore${k}`, `blade${k}`, `thigh${k}`, `shin${k}`, `toe${k}`])],
  },
  potter: {
    ...potterModel, animate: potter(potterBody), homes: potterBody.o.homes, max: 24, detail: 0.47, lod: [9, 21],
    hp: 140, radius: 0.4, height: 1.9, eye: 1.6, mass: 120, speed: 3.9, stroll: 1.5, accel: 9, turn: 5, poise: 55, stagger: 1.5, glow: 0.1,
    heat: { chest: 1, chestPlate: 1, backPlate: 0.7, head: 1, mask: 1, gun: 0.3, throat: 0.35, spine: 0.7 }, fuse: { throat: 1.3, gun: 0.25 }, core: { chest: 'chestPlate', head: 'mask', back: 'backPlate' },
    parts: { hips: 'hips', spine: 'chest', neck: 'head', ...limbs({ upperArm: 'arm', upperLeg: 'leg' }) }, pad: 0.045,
  },
  bellows: {
    ...bellowsModel, animate: bellows(bellowsBody), homes: bellowsBody.o.homes, max: 8, lod: [13, 28],
    hp: 700, radius: 0.72, height: 2.5, eye: 1.9, mass: 520, speed: 1.75, stroll: 1.1, accel: 3.2, turn: 1.35, poise: 230, stagger: 1.9, glow: 0.1,
    heat: { spine: 1, apron: 1, apronL: 1, sill: 1, flankL: 0.8, flankR: 0.8, bars: 1, chest: 0.8, vent: 1.15, head: 0.6, mask: 0.6, brow: 0.6, handR: 0.9 }, fuse: { spine: 0.6, bars: 0.5, sill: 0.5, apron: 0.5, apronL: 0.5, flankL: 0.4, flankR: 0.4, handR: 0.6 }, core: { belly: 'apron', vent: null },
    parts: { hips: 'hips', spine: 'body', chest: 'back', vent: 'vent', neck: 'head', ...limbs({ upperArm: 'arm', upperLeg: 'leg' }) }, pad: 0.045,
    extra: [['vent', 'vent', [0, 0, -0.06], [0.17, 0.17, 0.14]]],
  },
  lantern: {
    ...lanternModel, animate: lantern, homes: [], max: 8, lod: [10, 22],
    hp: 180, radius: 0.5, height: 1, eye: 2.3, mass: 70, speed: 3.6, stroll: 1.6, accel: 4.5, turn: 2.4, poise: 70, stagger: 1.7, glow: 0.12, flies: true,
    heat: { core: 1.1, cheekL: 1, cheekR: 1, crest: 0.6, emitter: 0.9 }, fuse: { emitter: 1.1, core: 0.3 }, core: { body: 'cheekL' },
    parts: { core: 'body', tail0: 'tail' }, pad: 0.045,
  },
  saint: {
    ...saintModel, animate: saint, homes: saint.homes, max: 1, detail: 0.437, lod: [30, 60],
    hp: 4400, radius: 1.6, height: 5.7, eye: 4.8, mass: 5200, speed: 1.5, stroll: 1.2, accel: 1.4, turn: 0.55, poise: 1000, stagger: 4, glow: 0.12,
    heat: { body: 0.4, hornL: 0.4, hornR: 0.4, hood: 0.5, crucible: 0.85, halo: 0.25, coreF: 1.45, coreL: 1.45, coreR: 1.45, pit0: 1.47, pit1: 1.47, pit2: 1.47, ...Object.fromEntries(saintModel.LEGS.map((_, i) => [`limb${i}`, 0.6])) }, fuse: { crucible: 0.7 }, melt: { coreF: 1, coreL: 1, coreR: 1, pit0: 0.9, pit1: 0.9, pit2: 0.9 }, core: {},
    parts: { body: 'body', hood: 'head', crucible: 'crucible', ...Object.fromEntries(saintModel.LEGS.map((_, i) => [`hip${i}`, `leg${i}`])) }, pad: 0.05,
    // The box round the column reaches as far forward as the widest skirt slab, which would bury the front plate.
    extra: [['coreF', 'core0', [0, 0.53, 1.35], [0.5, 0.62, 0.3]]],
  },
};
