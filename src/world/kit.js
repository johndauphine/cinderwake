/**
 * Collects parts and turns them into few draw calls: static parts merge per material and map sector,
 * small repeated parts (rivets, chain links, debris) become InstancedMesh.
 * Vertex colours carry what a tiling material cannot know: grime near the ground, run-off under
 * ledges and large-scale tone changes.
 */
import * as THREE from 'three';
import { faces, fbm3, merge, noise3, sift } from './geo.js';
import { BED, BRIDGE, CHANNEL, WATER, heightAt } from './layout.js';
import { breath } from '../core/breath.js';

const E = new THREE.Euler(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), T = new THREE.Vector3();

/** Matrix from position, Euler angles (YXZ) and scale. */
export function M(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(T.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz));
}

/** Matrix that takes +Z to the direction a -> b, placed at the midpoint. */
export function along(a, b, roll = 0) {
  const d = new THREE.Vector3().subVectors(b, a), up = Math.abs(d.y) > d.length() * 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const m = new THREE.Matrix4().lookAt(b, a, up);
  if (roll) m.multiply(new THREE.Matrix4().makeRotationZ(roll));
  return m.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/** Matrix that takes +Y to a direction. */
export function facing(p, n, s = 1) {
  return new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), new THREE.Vector3(s, s, s));
}

const SECTOR = 34, GREY = '#6c7472';
/** Tints that mean a coat of paint when used on paintedSteel. */
export const PAINT = new Map();
/** Library options for this scale of building: broad patina on pipes, large slow plates on the slag. */
const TUNE = {
  rubber: { map: 'uv', wear: 0.21, wetness: 0.27 },
  verdigrisCopper: { scale: 1.8, wear: 0.22 }, roofSheet: { map: 'uv' }, moltenSlag: { scale: 2.2, heat: 0.8 }, blackIron: { wear: 0.4 },
  moltenCore: { of: 'moltenSlag', scale: 3, heat: 0.95, glow: 0.014, flow: [0.05, -0.2, 0.025] }, slagCrust: { of: 'moltenSlag', scale: 0.8, heat: 0.45 },
  slagHeart: { of: 'moltenSlag', scale: 1.5, heat: 1, glow: 0.05, flow: [0.05, -0.2, 0.025] },
  // The last of an ochre coat on sooted iron. Iron, because on paint the gloss of the sky hides all dirt on a face in shade.
  blackIronOchre: { of: 'blackIron', tint: '#ffc26a', wetness: 0.04, wear: 0.3 },
};

/** Gives a merged mesh of boards `grainDir`: xyz the world direction of each board's length, w a random 0..1 per board. */
function addGrain(g, parts) {
  const out = new Float32Array(g.attributes.position.count * 4), d = new THREE.Vector3(), size = new THREE.Vector3();
  let o = 0;
  for (const it of parts) {
    if (!it.g.boundingBox) it.g.computeBoundingBox();
    it.g.boundingBox.getSize(size);
    d.set(0, 0, 0).setComponent(size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2, 1).transformDirection(it.m);
    for (let i = it.g.attributes.position.count; i > 0; i--) { out[o++] = d.x; out[o++] = d.y; out[o++] = d.z; out[o++] = it.ou / 7; }
  }
  g.setAttribute('grainDir', new THREE.BufferAttribute(out, 4));
}

/** One random number per part, 0..1, so a material can tell the parts of a merged mesh from each other. */
function addPiece(g, parts) {
  const out = new Float32Array(g.attributes.position.count);
  let o = 0;
  const line = parts.some((it) => it.g.userData.run) && new Float32Array(out.length * 2), point = new THREE.Vector3();
  for (const it of parts) {
    const pos = it.g.attributes.position, n = pos.count, run = it.g.userData.run;
    if (run) for (let i = 0; i < n; i++) {
      line[(o + i) * 2] = point.fromBufferAttribute(pos, i).sub(run.a).dot(run.axis) / run.pitch;
      line[(o + i) * 2 + 1] = run.pitch * (Math.abs(run.axis.y) > 0.8 ? -1 : 1);
    }
    out.fill(it.ou / 7, o, o + n); o += n;
  }
  if (line) g.setAttribute('pipeRun', new THREE.BufferAttribute(line, 2));
  g.setAttribute('piece', new THREE.BufferAttribute(out, 1));
}
const PIECED = /^(rivetPlate|blackIron|verdigrisCopper|brass|paintedSteel)/;

/** Under plain paving, clear of the channel, the stages and the edge over the sea, where nothing is ever seen. */
const paved = (p) => Math.abs(p.x) < 31 && Math.abs(p.z) < 22.5 && heightAt(p.x, p.z) === 0 && !nearChannel(p);
const nearChannel = (p) => p.x > CHANNEL.x0 - 3 && p.x < CHANNEL.x1 + 3 && p.z < CHANNEL.z1 + 3;
const LOW = [-60, 0.1, -60], WADING = [-60, BED, -60], HIGH = [60, 60, 60];
/** What can be seen of a merged mesh. Shadow maps are drawn from back faces, so a caster loses only what is buried. */
const visible = (shadow) => (a, b, c) => !(Math.max(a.y, b.y, c.y) < -0.15 && paved(a) && paved(b) && paved(c)) && (shadow || faces(a, b, c, nearChannel(a) ? WADING : LOW, HIGH));

export function createKit(ctx, group) {
  const batches = new Map(), instances = new Map(), stack = [new THREE.Matrix4()], tinted = new Map();
  const rng = ctx.rng.fork(11);
  const stats = { tris: 0, meshes: 0 }, loose = new Map();
  let moving = false;

  /** The shared material with vertex colours switched on. 'paintedSteel:#8a3526' asks for a paint colour. */
  function material(name) {
    if (!tinted.has(name)) {
      const [base, paint] = name.split(':'), { of = base, glow = 0, ...tune } = TUNE[base] || {};
      const m = name === 'bulb' ? new THREE.MeshStandardMaterial({ color: 0x2a1c0c, emissive: 0xffa54a, emissiveIntensity: 14, roughness: 0.35 }) : ctx.systems.materials.get(of, paint ? { tint: paint } : tune).clone();
      m.vertexColors = true;
      if (glow) m.emissive.setRGB(1, 0.07, 0.005).multiplyScalar(glow); // crust between the veins stays dull red, never black
      m.name = `world:${name}`;
      tinted.set(name, m);
    }
    return tinted.get(name);
  }

  function shader(tint, grime, streak, wash) {
    return (p, n, shade, out) => {
      let k = shade * (0.8 + 0.34 * noise3(p.x * 0.33, p.y * 0.33, p.z * 0.33));
      const above = p.y - heightAt(p.x, p.z);
      // Splash-back and shade where things meet the floor.
      if (above < 0.9 && above > -0.1) k *= 1 - grime * 0.5 * (1 - above / 0.9) ** 2;
      if (streak && Math.abs(n.y) < 0.6) {
        const s = fbm3(p.x * 2.1 + p.z * 2.1, p.y * 0.12, p.z * 1.3 - p.x * 1.3, 2);
        k *= 1 - streak * Math.max(0, s - 0.45) * 1.5;
      }
      if (n.y < -0.5) k *= 0.72;
      // Weed and wet stone around the waterline of the channel.
      let wet = 0;
      if (p.y < WATER + 0.34 && p.x > CHANNEL.x0 - 0.4 && p.x < CHANNEL.x1 + 0.4 && p.z < CHANNEL.z1 && (p.z < BRIDGE.z0 + 0.4 || p.z > BRIDGE.z1 - 0.4)) wet = Math.min(1, (WATER + 0.34 - p.y) / 0.2);
      k *= 1 - wet * 0.6;
      out[0] = Math.min(1, tint[0] * k * (1 - wet * 0.25)); out[1] = Math.min(1, tint[1] * k); out[2] = Math.min(1, tint[2] * k * (1 - wet * 0.12));
      if (wash) wash(p, out);
    };
  }

  const kit = {
    rng, stack, material,
    get top() { return stack[stack.length - 1]; },
    push(m) { stack.push(kit.top.clone().multiply(m)); return kit; },
    pop() { stack.pop(); return kit; },
    in(m, fn) { kit.push(m); fn(); kit.pop(); },

    /** o: { tint:[r,g,b], grime, streak, vary, shadow, wash(p, rgb): weathering of one's own, still: takes no random numbers } */
    add(mat, g, m, o = {}) {
      if (mat === 'paintedSteel') { mat = `paintedSteel:${PAINT.get(o.tint) || GREY}`; o = { ...o, tint: undefined }; }
      const world = m ? kit.top.clone().multiply(m) : kit.top.clone(), e = world.elements;
      if (!g.boundingSphere) g.computeBoundingSphere();
      // Iron and stone parts under 9 cm leave no shadow worth a copy.
      const shadow = o.shadow !== false && !((mat === 'blackIron' || mat === 'rubble') && g.boundingSphere.radius * world.getMaxScaleOnAxis() < 0.09);
      const key = `${mat}|${Math.floor((e[12] + 44) / SECTOR)}|${Math.floor((e[14] + 33) / SECTOR)}|${shadow ? 1 : 0}`;
      if (!batches.has(key)) batches.set(key, { mat, shadow, parts: [] });
      const roll = o.still ? () => 0.5 : rng, v = 1 - roll() * (o.vary ?? 0.16), t = o.tint || [1, 1, 1];
      batches.get(key).parts.push({
        g, m: world, ou: roll() * 7, ov: roll() * 7, f: shader([t[0] * v, t[1] * v, t[2] * v], o.grime ?? 1, o.streak ?? 0.6, o.wash),
      });
    },

    /** One instance of a small shared shape. `make` is only called the first time. */
    inst(name, make, mat, m, tint = 1, shadow = false) {
      if (moving) {
        // Instances cannot follow a swinging group, so they merge into it instead.
        if (!loose.has(name)) loose.set(name, make());
        kit.add(mat, loose.get(name), m, { grime: 0 });
        return;
      }
      const world = kit.top.clone().multiply(m), key = `${name}|${mat}`;
      if (!instances.has(key)) instances.set(key, { name, make, mat, shadow, list: [] });
      instances.get(key).list.push({ m: world, c: tint * (0.78 + rng() * 0.22) });
    },

    /** Merges everything added so far into meshes under `group`. Nothing may be added until it is done. */
    async build() {
      const shapes = new Map(), white = new THREE.Color();
      for (const b of batches.values()) {
        await breath();
        const g = merge(b.parts, true);
        g.computeBoundingSphere();
        if (b.mat === 'charredWood') addGrain(g, b.parts); else if (PIECED.test(b.mat)) addPiece(g, b.parts);
        const look = material(b.mat);
        if (look.side === THREE.FrontSide) sift(g, visible(b.shadow));
        const mesh = new THREE.Mesh(g, look);
        mesh.castShadow = b.shadow; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
        group.add(mesh);
        stats.tris += g.index.count / 3; stats.meshes++;
      }
      for (const { name, make, mat, shadow, list } of instances.values()) {
        if (!shapes.has(name)) {
          const g = make();
          g.deleteAttribute('shade');
          g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
          shapes.set(name, g);
        }
        const mesh = new THREE.InstancedMesh(shapes.get(name), material(mat), list.length);
        list.forEach((it, i) => { mesh.setMatrixAt(i, it.m); mesh.setColorAt(i, white.setScalar(it.c)); });
        mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
        mesh.computeBoundingSphere();
        group.add(mesh);
        stats.tris += (shapes.get(name).index.count / 3) * list.length; stats.meshes++;
      }
      batches.clear(); instances.clear();
      return stats;
    },

    /** Merges the parts added inside `fn` into separate meshes under a new group (for moving props). */
    moving(pivot, fn) {
      const saved = [...batches.entries()], at = new THREE.Group();
      batches.clear();
      stack.push(new THREE.Matrix4());
      moving = true;
      fn();
      moving = false;
      stack.pop();
      const byMat = new Map();
      for (const b of batches.values()) { if (!byMat.has(b.mat)) byMat.set(b.mat, []); byMat.get(b.mat).push(...b.parts); }
      for (const [mat, parts] of byMat) {
        const mesh = new THREE.Mesh(merge(parts, true), material(mat));
        mesh.castShadow = mesh.receiveShadow = true;
        at.add(mesh);
        stats.tris += mesh.geometry.index.count / 3; stats.meshes++;
      }
      batches.clear();
      saved.forEach(([k, v]) => batches.set(k, v));
      at.position.copy(pivot);
      group.add(at);
      return at;
    },
    stats,
  };
  return kit;
}
