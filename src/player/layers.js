/** The detail of the suit as plain numbers: surface.js has it computed on a second thread, so no three in here. */

export const LAYER = { steel: 0, quilt: 1, rubber: 2, web: 3, hide: 4, cast: 5, turned: 6, canvas: 7 };

const mod = (a, n) => ((a % n) + n) % n;
const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483647 - 58);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Tiling value noise with `cells` lattice cells across the image. */
function valueNoise(N, cx, cy, seed) {
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const fy = (y / N) * cy, iy = Math.floor(fy), ty = fy - iy, wy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < N; x++) {
      const fx = (x / N) * cx, ix = Math.floor(fx), tx = fx - ix, wx = tx * tx * (3 - 2 * tx);
      const a = hash(ix % cx, iy % cy, seed), b = hash((ix + 1) % cx, iy % cy, seed);
      const c = hash(ix % cx, (iy + 1) % cy, seed), d = hash((ix + 1) % cx, (iy + 1) % cy, seed);
      out[y * N + x] = a + (b - a) * wx + (c - a + (a - b - c + d) * wx) * wy;
    }
  }
  return out;
}

export function fbm(N, cx, cy, oct, seed, gain = 0.5) {
  const out = new Float32Array(N * N);
  let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++) {
    const n = valueNoise(N, cx << o, cy << o, seed + o * 17);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    sum += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

/** Tiling cell noise: distance to the nearest point and the gap to the second nearest. */
function cells(N, c, seed) {
  const near = new Float32Array(N * N), gap = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = (x / N) * c, fy = (y / N) * c, ix = Math.floor(fx), iy = Math.floor(fy);
    let a = 9, b = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = mod(ix + i, c), gy = mod(iy + j, c);
      const d = Math.hypot(ix + i + hash(gx, gy, seed) - fx, iy + j + hash(gx, gy, seed + 5) - fy);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    near[y * N + x] = a; gap[y * N + x] = b - a;
  }
  return { near, gap };
}

export const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Straight tiling scratches drawn into a height field. */
function scratches(h, N, count, seed, depth, long = 0.35) {
  for (let k = 0; k < count; k++) {
    let x = hash(k, 1, seed) * N, y = hash(k, 2, seed) * N;
    const a = hash(k, 3, seed) * Math.PI * 2, len = (0.05 + hash(k, 4, seed) * long) * N, d = depth * (0.3 + hash(k, 5, seed));
    const bend = (hash(k, 6, seed) - 0.5) * 0.004;
    for (let s = 0; s < len; s++) {
      const q = a + bend * s, fade = Math.sin((s / len) * Math.PI);
      x += Math.cos(q); y += Math.sin(q);
      h[mod(Math.round(y), N) * N + mod(Math.round(x), N)] -= d * fade;
    }
  }
}

export function buildLayers(N) {
  const data = new Uint8Array(N * N * 4 * 8);
  const fine = fbm(N, 64, 64, 3, 11), mid = fbm(N, 12, 12, 4, 23), broad = fbm(N, 4, 4, 4, 31);
  const grit = valueNoise(N, 256, 256, 71);
  const brush = fbm(N, 4, 160, 2, 41), pores = cells(N, 34, 7), grain = cells(N, 26, 13);

  /** height in arbitrary units, rough as an offset around 0.5, normal strength k. */
  const write = (layer, height, rough, k) => {
    const o = layer * N * N * 4;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const dx = (height[y * N + mod(x + 1, N)] - height[y * N + mod(x - 1, N)]) * k;
      const dy = (height[mod(y + 1, N) * N + x] - height[mod(y - 1, N) * N + x]) * k;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1), q = o + i * 4;
      data[q] = (-dx * l * 0.5 + 0.5) * 255; data[q + 1] = (-dy * l * 0.5 + 0.5) * 255;
      data[q + 2] = Math.min(1, Math.max(0, height[i])) * 255;
      data[q + 3] = Math.min(1, Math.max(0, rough[i])) * 255;
    }
  };
  const make = (fn) => {
    const h = new Float32Array(N * N), r = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, v = fn(x / N, y / N, i); h[i] = v[0]; r[i] = v[1]; }
    return [h, r];
  };
  const tri = (v) => Math.abs(((v % 1) + 1) % 1 - 0.5) * 2;

  // Rolled plate, dressed with a grinder: long low waves, a faint one-way grain and a few scratches. No cell noise here,
  // because any pebbling reads as leather.
  {
    const [h, r] = make((u, v, i) => [0.62 + (broad[i] - 0.5) * 0.34 + (brush[i] - 0.5) * 0.022, 0.5 + (broad[i] - 0.5) * 0.75 + (brush[i] - 0.5) * 0.2 + (mid[i] - 0.5) * 0.3]);
    // Long scores cut through the oxide. The warm lip of a score stays polished
    // where the rough surrounding scale has dulled.
    scratches(h, N, 65, 5, 0.26, 0.42);
    scratches(h, N, 155, 38, 0.16, 0.10);
    for (let i = 0; i < h.length; i++) {
      const cut = sstep(0.53, 0.38, h[i]);
      h[i] += (fine[i] - 0.5) * 0.043;
      r[i] += (mid[i] - 0.5) * 0.56 - cut * 0.29;
    }
    write(LAYER.steel, h, r, 2.1);
  }
  // Padded canvas: stitched diamonds, full in the middle and drawn tight at the thread, with short puckers running off it.
  // The rows wander a little, as hand-guided work does. Its weave is laid over it in the shader, at the scale of the thread.
  {
    const [h, r] = make((u, v, i) => {
      const wu = u + (broad[i] - 0.5) * 0.03, wv = v + (broad[mod(i + (N >> 1) * N, N * N)] - 0.5) * 0.03;
      const a = (wu + wv) * 2, b = (wu - wv) * 2, da = tri(a + 0.5), db = tri(b + 0.5);
      const ch = Math.min(da, db), run = da < db ? b : a, fill = 0.85 + 0.3 * broad[i];
      const puff = (1 - Math.exp(-ch * 8.2)) * 0.48 * fill + 0.24 * Math.sqrt(da * db);
      const pucker = Math.sin((run * 6 + broad[i] * 2) * Math.PI * 2) * sstep(0.34, 0.025, ch) * sstep(0, 0.08, ch) * 0.046;
      const stitch = sstep(0.028, 0.009, ch) * sstep(0.27, 0.49, tri(run * 14));
      return [0.09 + puff + pucker + stitch * 0.48, 0.56 + (broad[i] - 0.5) * 0.45 - stitch * 0.29];
    });
    write(LAYER.quilt, h, r, 16);
  }
  // Moulded rubber: fine grain, scuffs.
  {
    const [h, r] = make((u, v, i) => [0.6 + (grit[i] - 0.5) * 0.09 + (fine[i] - 0.5) * 0.1, 0.48 + (mid[i] - 0.5) * 0.85]);
    scratches(h, N, 40, 77, 0.1, 0.12);
    write(LAYER.rubber, h, r, 2.6);
  }
  // Webbing: herringbone with raised selvedges.
  {
    const [h, r] = make((u, v, i) => {
      const z = tri(u * 4) * 0.5, rib = Math.sin((v * 22 + z * 5) * Math.PI * 2);
      return [0.5 + rib * 0.15 + Math.sin(u * Math.PI * 2 * 44) * 0.05 + (grit[i] - 0.5) * 0.1, 0.55 + (mid[i] - 0.5) * 0.5];
    });
    write(LAYER.web, h, r, 3.4);
  }
  // Waxed hide: pebbled grain and creases.
  {
    const [h, r] = make((u, v, i) => {
      const g = sstep(0, 0.35, grain.gap[i]), cr = sstep(0.06, 0, Math.abs(mid[i] - 0.5)) * 0.25;
      return [0.45 + g * 0.22 - cr + (fine[i] - 0.5) * 0.12, 0.42 + (broad[i] - 0.5) * 0.7 + (1 - g) * 0.15 + cr * 0.4];
    });
    write(LAYER.hide, h, r, 3);
  }
  // Sand-cast brass and iron.
  {
    const [h, r] = make((u, v, i) => {
      const pit = sstep(0.24, 0.04, pores.near[i]);
      return [0.6 + (fine[i] - 0.5) * 0.2 + (grit[i] - 0.5) * 0.07 - pit * 0.22, 0.45 + (mid[i] - 0.5) * 0.9 + pit * 0.25];
    });
    scratches(h, N, 50, 19, 0.12);
    write(LAYER.cast, h, r, 1.25);
  }
  // Machined and drawn metal: fine directional lines.
  {
    const [h, r] = make((u, v, i) => [0.6 + (brush[i] - 0.5) * 0.12, 0.5 + (brush[i] - 0.5) * 0.7 + (mid[i] - 0.5) * 0.6]);
    scratches(h, N, 60, 43, 0.12);
    write(LAYER.turned, h, r, 1.6);
  }
  // Waxed canvas: plain weave with slubs and fold lines.
  {
    const [h, r] = make((u, v, i) => {
      // Each thread passes over one neighbour and under the next; some are thicker than others.
      const a = u * 40, b = v * 40, ia = Math.floor(a), ib = Math.floor(b), ca = Math.cos((a - ia - 0.5) * Math.PI), cb = Math.cos((b - ib - 0.5) * Math.PI);
      const w = (ia + ib) & 1 ? ca * (0.55 + 0.45 * cb) * (0.8 + 0.4 * hash(ia, 3, 61)) : cb * (0.55 + 0.45 * ca) * (0.8 + 0.4 * hash(5, ib, 67));
      return [0.3 + w * 0.34 + (mid[i] - 0.5) * 0.16 + (broad[i] - 0.5) * 0.24, 0.62 - w * 0.14 + (mid[i] - 0.5) * 0.4];
    });
    write(LAYER.canvas, h, r, 2.6);
  }
  return data;
}

/** Four tiling noises side by side: broad, middling, streaked and cells. */
export function buildNoise(M) {
  const a = fbm(M, 4, 4, 5, 101), b = fbm(M, 16, 16, 4, 202, 0.62), c = fbm(M, 40, 3, 3, 303), d = cells(M, 14, 404);
  const nd = new Uint8Array(M * M * 4);
  for (let i = 0; i < M * M; i++) {
    nd[i * 4] = a[i] * 255; nd[i * 4 + 1] = b[i] * 255; nd[i * 4 + 2] = c[i] * 255; nd[i * 4 + 3] = Math.min(1, d.near[i]) * 255;
  }
  return nd;
}
