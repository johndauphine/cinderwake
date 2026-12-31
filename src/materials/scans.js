/** Loads the CC0 photoscans used as base layers. A scan that fails to load is left out and its recipe runs without it. */
import * as THREE from 'three';

const ROOT = new URL('../../assets/textures/', import.meta.url);

async function texture(url, srgb, size) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  // Decoding happens off the main thread. Rows are flipped here so v points up, as the OpenGL normals expect.
  const opts = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  if (size) Object.assign(opts, { resizeWidth: size, resizeHeight: size, resizeQuality: 'medium' });
  const t = new THREE.Texture(await createImageBitmap(await res.blob(), opts));
  t.flipY = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export async function loadScans(ids, { low = false } = {}) {
  const out = {}, size = low ? 1024 : 0;
  await Promise.all(ids.map(async (id) => {
    try {
      const [diff, nor_gl, arm] = await Promise.all(['diff', 'nor_gl', 'arm'].map((k) => texture(new URL(`${id}/${k}.jpg`, ROOT), k === 'diff', size)));
      out[id] = { diff, nor_gl, arm };
    } catch (e) { console.warn(`materials: scan ${id} unavailable, using the procedural version`, e); }
  }));
  return out;
}

export function disposeScans(scans) {
  for (const s of Object.values(scans)) for (const t of Object.values(s)) { t.dispose(); t.image.close?.(); }
}
