/** Blue-noise dither texture and a small tiling 3D noise used to break up the haze. */
import * as THREE from 'three';

/** Void-and-cluster ranking: neighbouring pixels get very different values, so error looks like fine grain. */
export function blueNoise(rng, size = 64) {
  const n = size * size, R = 7, sigma2 = 2 * 1.9 * 1.9;
  const kernel = [];
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) kernel.push([x, y, Math.exp(-(x * x + y * y) / sigma2)]);
  const energy = new Float32Array(n), on = new Uint8Array(n), rank = new Int32Array(n);
  const splat = (i, sign) => {
    const px = i % size, py = (i / size) | 0;
    for (const [x, y, w] of kernel) energy[((py + y + size) % size) * size + ((px + x + size) % size)] += sign * w;
  };
  const tightest = () => { let b = -1, e = -Infinity; for (let i = 0; i < n; i++) if (on[i] && energy[i] > e) { e = energy[i]; b = i; } return b; };
  const emptiest = () => { let b = -1, e = Infinity; for (let i = 0; i < n; i++) if (!on[i] && energy[i] < e) { e = energy[i]; b = i; } return b; };

  let count = 0;
  while (count < n / 10) {
    const i = Math.floor(rng() * n);
    if (!on[i]) { on[i] = 1; splat(i, 1); count++; }
  }
  for (let guard = 0; guard < n; guard++) {
    const a = tightest(); on[a] = 0; splat(a, -1);
    const b = emptiest(); on[b] = 1; splat(b, 1);
    if (a === b) break;
  }
  const seedOn = on.slice(), seedEnergy = energy.slice();
  for (let r = count - 1; r >= 0; r--) { const i = tightest(); on[i] = 0; splat(i, -1); rank[i] = r; }
  on.set(seedOn); energy.set(seedEnergy);
  for (let r = count; r < n; r++) { const i = emptiest(); on[i] = 1; splat(i, 1); rank[i] = r; }

  const data = new Float32Array(n);
  for (let i = 0; i < n; i++) data[i] = (rank[i] + 0.5) / n;
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.FloatType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Tiling value noise, two octaves, one byte per voxel. */
export function hazeNoise(rng, size = 32) {
  const lattice = (cells) => {
    const v = new Float32Array(cells ** 3).map(() => rng());
    const at = (x, y, z) => v[((z + cells) % cells) * cells * cells + ((y + cells) % cells) * cells + ((x + cells) % cells)];
    const s = (t) => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
    return (x, y, z) => {
      const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
      const fx = s(x - ix), fy = s(y - iy), fz = s(z - iz);
      const layer = (k) => mix(mix(at(ix, iy, k), at(ix + 1, iy, k), fx), mix(at(ix, iy + 1, k), at(ix + 1, iy + 1, k), fx), fy);
      return mix(layer(iz), layer(iz + 1), fz);
    };
  };
  const a = lattice(4), b = lattice(8);
  const data = new Uint8Array(size ** 3);
  let i = 0;
  for (let z = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, w = z / size;
    data[i++] = Math.round(255 * (a(u * 4, v * 4, w * 4) * 0.66 + b(u * 8, v * 8, w * 8) * 0.34));
  }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RedFormat;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}
