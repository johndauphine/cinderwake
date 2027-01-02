/**
 * Shadow-only stand-ins for heavy static casters. Bevels and mortar chips are finer than a shadow texel, so vertices
 * that share a cell of about two texels are merged and the triangles that collapse are dropped. Only the index is new;
 * vertices are shared with the original. Slim parts merge on a finer grid, sheets keep every
 * triangle, and parts too small to leave a mark are left out.
 */
import * as THREE from 'three';

const SHADOW_ONLY = 1 << 30;
const HEAVY = 1200; // triangles below which a mesh is not worth splitting

function table(n) {
  let size = 1024;
  while (size < n * 2) size *= 2;
  return new Int32Array(size).fill(-1);
}
const mix = (a, b, c, d) => {
  let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791) ^ Math.imul(d, 40503);
  h ^= h >>> 15;
  return Math.imul(h, 0x2c1b3c6d) >>> 0;
};

/** Finds the separate closed parts of a merged mesh, with the thickness and radius of each. */
function analyse(g) {
  const p = g.attributes.position.array, bits = new Int32Array(p.buffer, p.byteOffset, p.length), index = g.index.array;
  const n = p.length / 3, weld = new Int32Array(n), root = new Int32Array(n), slots = table(n), wrap = slots.length - 1;
  for (let v = 0; v < n; v++) {
    const a = bits[v * 3], b = bits[v * 3 + 1], c = bits[v * 3 + 2];
    let s = mix(a, b, c, 0) & wrap, o;
    while ((o = slots[s]) >= 0 && (bits[o * 3] !== a || bits[o * 3 + 1] !== b || bits[o * 3 + 2] !== c)) s = (s + 1) & wrap;
    if (o < 0) slots[s] = v;
    weld[v] = o < 0 ? v : o;
    root[v] = v;
  }
  const find = (v) => { while (root[v] !== v) { root[v] = root[root[v]]; v = root[v]; } return v; };
  for (let i = 0; i < index.length; i += 3) {
    const a = find(weld[index[i]]);
    root[find(weld[index[i + 1]])] = a;
    root[find(weld[index[i + 2]])] = a;
  }
  const part = new Int32Array(n), volume = new Float64Array(n), area = new Float64Array(n), radius = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const r = part[v] = find(weld[v]);
    radius[r] = Math.max(radius[r], Math.hypot(p[v * 3] - p[r * 3], p[v * 3 + 1] - p[r * 3 + 1], p[v * 3 + 2] - p[r * 3 + 2]));
  }
  for (let i = 0; i < index.length; i += 3) {
    const r = part[index[i]], o = r * 3, a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const ax = p[a] - p[o], ay = p[a + 1] - p[o + 1], az = p[a + 2] - p[o + 2];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    volume[r] += (ax * nx + ay * ny + az * nz) / 6;
    area[r] += Math.hypot(nx, ny, nz) / 2;
  }
  return { p, index, part, radius, thick: (r) => (area[r] > 0 ? (2 * Math.abs(volume[r])) / area[r] : 0) };
}

/** `cell`: merge distance in metres. `smallest`: parts whose radius is below this are dropped. */
function reduce({ p, index, part, radius, thick }, cell, smallest) {
  const n = p.length / 3, to = new Int32Array(n), slots = table(n), wrap = slots.length - 1;
  // Small or slim parts get a finer grid of their own, so a pebble or a chain link is simplified but never collapses.
  const size = new Float32Array(n), q = (v, k) => Math.floor(p[v * 3 + k] / size[v]);
  for (let v = 0; v < n; v++) {
    const r = part[v];
    // `radius` is measured from a corner, so it is up to twice the real one.
    if (radius[r] < smallest * 2) { to[v] = -1; continue; }
    size[v] = Math.min(cell, thick(r));
    if (size[v] < 0.004) { to[v] = v; continue; } // sheets
    const a = q(v, 0), b = q(v, 1), c = q(v, 2);
    let s = mix(a, b, c, r) & wrap, o;
    while ((o = slots[s]) >= 0 && (part[o] !== r || q(o, 0) !== a || q(o, 1) !== b || q(o, 2) !== c)) s = (s + 1) & wrap;
    if (o < 0) slots[s] = v;
    to[v] = o < 0 ? v : o;
  }
  const out = new Uint32Array(index.length);
  let k = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = to[index[i]], b = to[index[i + 1]], c = to[index[i + 2]];
    if (a < 0 || a === b || b === c || a === c) continue;
    out[k++] = a; out[k++] = b; out[k++] = c;
  }
  return out.slice(0, k);
}

/** Replaces the heavy casters under `root`, one after another with a pause between. `levels`: one { cell, smallest } per cascade. */
export async function buildShadowProxies(root, levels) {
  const jobs = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.castShadow || o.customDepthMaterial || Array.isArray(o.material)) return;
    const g = o.geometry, p = g.attributes.position;
    if (!g.index || g.index.count < HEAVY * 3 || p.isInterleavedBufferAttribute || !(p.array instanceof Float32Array)) return;
    if (g.morphAttributes.position || o.material.alphaTest > 0 || g.drawRange.count !== Infinity) return;
    jobs.push(o);
  });
  for (const o of jobs) {
    const parts = analyse(o.geometry);
    levels.forEach(({ cell, smallest }, i) => {
      const g = new THREE.BufferGeometry();
      // The depth pass reads positions only, but compile() visits every mesh whatever its layers. With the same
      // attributes a proxy asks for exactly the program its original already uses.
      for (const k in o.geometry.attributes) g.setAttribute(k, o.geometry.attributes[k]);
      g.setIndex(new THREE.BufferAttribute(reduce(parts, cell, smallest), 1));
      g.boundingSphere = o.geometry.boundingSphere;
      const m = new THREE.Mesh(g, o.material);
      m.name = 'shadow-proxy';
      m.castShadow = true;
      m.matrixAutoUpdate = false;
      m.layers.mask = SHADOW_ONLY;
      m.userData.cwCascade = i;
      m.userData.cwNoPrepass = true;
      m.raycast = () => {};
      o.add(m);
      m.updateMatrixWorld(true);
    });
    o.castShadow = false;
    o.userData.cwProxied = true;
    await new Promise((r) => setTimeout(r));
  }
}
