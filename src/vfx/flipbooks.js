/**
 * Loading and packing of sprite layers.
 *
 * assets/vfx/<clip>.webp holds one simulated clip: a column per frame, eight grey rows (the six light responses, heat,
 * coverage). assets/vfx/motion.bin holds how the gas moves on screen between frames, so playback can blend without ghosting.
 * Both come from tools/bake_vfx.py. LayerPacker turns any layer, simulated or drawn, into BC7 on the GPU at load:
 * a quarter of the memory of plain bytes. Without BC7 the same layers are kept as plain bytes at half the size.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const ROOT = new URL('../../assets/vfx/', import.meta.url);
const VERT = /* glsl */`out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const MIPS = 6;
/** Width in pixels of the pieces in which a sheet is uploaded: about 5 MB each. */
const STRIP = 1536;

/** Picks the eight planes of one frame out of a clip sheet. */
const GATHER = /* glsl */`precision highp float; in vec2 vUv;
layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oB;
uniform sampler2D uSheet; uniform float uFrame, uFrames, uSize, uTile;
vec2 uv; float frame;
float plane(float row){
  vec2 q = clamp(uv, vec2(0.5 / uSize), vec2(1.0 - 0.5 / uSize));
  return texture(uSheet, vec2((frame + q.x) / uFrames, (row + q.y) / 8.0)).r;   // planes are stored bottom row first
}
void main(){
  // A layer holds one frame, or two by two small ones.
  vec2 cell = floor(vUv * uTile); uv = fract(vUv * uTile); frame = min(uFrame + cell.x + cell.y * uTile, uFrames - 1.0);
  oA = vec4(plane(0.0), plane(1.0), plane(2.0), plane(3.0)); oB = vec4(plane(4.0), plane(5.0), plane(6.0), plane(7.0));
  oB.zw = max(oB.zw - 0.012, 0.0) / 0.988;                       // lossy storage leaves a faint veil over empty space
  // Empty texels still take part in filtering: give them a middling light instead of black, or edges turn dark.
  float solid = smoothstep(0.0, 0.05, oB.w); oA = mix(vec4(0.6), oA, solid); oB.xy = mix(vec2(0.6), oB.xy, solid);
}`;

/** BC7 mode 6: one line through RGBA space per 4x4 block, 7-bit ends plus a shared low bit, 16 steps along it. */
const ENCODE = /* glsl */`precision highp float; precision highp int; in vec2 vUv;
layout(location = 0) out uvec4 oA; layout(location = 1) out uvec4 oB;
uniform sampler2D uA, uB; uniform int uMip, uRow;
uvec4 word;
void put(int at, uint v){ int w = at >> 5, s = at & 31; word[w] |= v << s; if (s > 0 && w < 3) word[w + 1] |= v >> (32 - s); }
uvec4 pack(sampler2D src){
  ivec2 size = textureSize(src, uMip), o = ivec2(int(gl_FragCoord.x), int(gl_FragCoord.y) - uRow) * 4;
  vec4 px[16], mean = vec4(0.0);
  for (int i = 0; i < 16; i++) { px[i] = texelFetch(src, min(o + ivec2(i & 3, i >> 2), size - 1), uMip) * 255.0; mean += px[i] / 16.0; }
  mat4 cov = mat4(0.0);
  for (int i = 0; i < 16; i++) { vec4 d = px[i] - mean; cov += mat4(d * d.x, d * d.y, d * d.z, d * d.w); }
  vec4 axis = vec4(1.0, 0.9, 1.1, 1.2);
  for (int k = 0; k < 6; k++) { axis = cov * axis; axis /= max(length(axis), 1e-5); }
  float lo = 1e9, hi = -1e9;
  for (int i = 0; i < 16; i++) { float t = dot(px[i] - mean, axis); lo = min(lo, t); hi = max(hi, t); }
  vec4 e0 = clamp(mean + axis * lo, 0.0, 255.0), e1 = clamp(mean + axis * hi, 0.0, 255.0);
  uint p0 = 0u, p1 = 0u; vec4 b0 = vec4(1e9), b1 = b0; uvec4 q0 = uvec4(0u), q1 = q0;
  for (uint p = 0u; p < 2u; p++) {
    uvec4 a = uvec4(clamp(round((e0 - float(p)) * 0.5), 0.0, 127.0)), b = uvec4(clamp(round((e1 - float(p)) * 0.5), 0.0, 127.0));
    vec4 ra = vec4(a * 2u + p), rb = vec4(b * 2u + p);
    if (distance(ra, e0) < distance(b0, e0)) { b0 = ra; q0 = a; p0 = p; }
    if (distance(rb, e1) < distance(b1, e1)) { b1 = rb; q1 = b; p1 = p; }
  }
  vec4 d = b1 - b0; float inv = 15.0 / max(dot(d, d), 1e-3); int idx[16];
  for (int i = 0; i < 16; i++) idx[i] = int(clamp(round(dot(px[i] - b0, d) * inv), 0.0, 15.0));
  // The first index is stored with one bit less, so its top bit must be clear.
  if (idx[0] > 7) { uvec4 q = q0; q0 = q1; q1 = q; uint p = p0; p0 = p1; p1 = p; for (int i = 0; i < 16; i++) idx[i] = 15 - idx[i]; }
  word = uvec4(0u); put(0, 64u);
  for (int c = 0; c < 4; c++) { put(7 + c * 14, q0[c]); put(14 + c * 14, q1[c]); }
  put(63, p0); put(64, p1); put(65, uint(idx[0]));
  for (int i = 1; i < 16; i++) put(64 + i * 4, uint(idx[i]));
  return word;
}
void main(){ oA = pack(uA); oB = pack(uB); }`;

function pass(fragmentShader, uniforms) {
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
}

/** Fetches every clip in parallel. `clips` is [[name, frames], ...]; a stale bake is reported rather than drawn wrong. */
export async function loadClips(clips) {
  const get = async (file) => { const r = await fetch(new URL(file, ROOT)); if (!r.ok) throw new Error(`assets/vfx/${file}: ${r.status}`); return r; };
  const [info, motion, ...images] = await Promise.all([
    get('clips.json').then((r) => r.json()), get('motion.bin').then((r) => r.arrayBuffer()),
    ...clips.map(([name]) => get(`${name}.webp`).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))),
  ]);
  clips.forEach(([name, frames]) => { if (info.clips[name]?.frames !== frames) throw new Error(`assets/vfx: ${name} should have ${frames} frames, run tools/bake_vfx.py`); });
  return { info, motion: new Int8Array(motion), images };
}

/** Screen motion per layer, two signed bytes, in the order of `clips`. Small frames lie two by two, as their pictures do. */
export function motionTexture({ info, motion }, clips) {
  const n = 48, held = ([, f, tile = 1]) => Math.ceil(f / (tile * tile)), layers = clips.reduce((a, c) => a + held(c), 0), data = new Int8Array(n * n * 2 * layers);
  let base = 0;
  for (const c of clips) {
    const [name, frames, tile = 1] = c, s = n / tile; let from = info.clips[name].motion;
    for (let f = 0; f < frames; f++) {
      const q = f % (tile * tile), to = ((base + Math.floor(f / (tile * tile))) * n + Math.floor(q / tile) * s) * n + (q % tile) * s;
      for (let y = 0; y < s; y++, from += s * 2) data.set(motion.subarray(from, from + s * 2), (to + y * n) * 2);
    }
    base += held(c);
  }
  const t = new THREE.DataArrayTexture(data, n, n, layers);
  Object.assign(t, { format: THREE.RGFormat, type: THREE.ByteType, internalFormat: 'RG8_SNORM', minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true });
  return t;
}

export class LayerPacker {
  // Sprites have two lighting planes. Surface marks only need one RGBA plane.
  constructor(renderer, layers, { size = 384, planes = 2, anisotropy = 1 } = {}) {
    this.renderer = renderer; this.layers = layers; this.quad = new FullScreenQuad();
    this.packed = !!renderer.getContext().getExtension('EXT_texture_compression_bptc');
    this.size = this.packed ? size : size / 2;
    this.anisotropy = anisotropy;
    const mip = { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, count: planes };
    if (this.packed) {
      this.page = new THREE.WebGLRenderTarget(this.size, this.size, mip);
      this.rows = Array.from({ length: MIPS }, (_, i) => { const b = Math.ceil((this.size >> i) / 4); return new THREE.WebGLRenderTarget(b, b * layers, {
        count: planes, depthBuffer: false, format: THREE.RGBAIntegerFormat, type: THREE.UnsignedIntType, internalFormat: 'RGBA32UI', minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); });
      this.encode = pass(ENCODE, { uA: { value: this.page.textures[0] }, uB: { value: this.page.textures[1] || this.page.texture }, uMip: { value: 0 }, uRow: { value: 0 } });
    } else {
      this.array = new THREE.WebGLArrayRenderTarget(this.size, this.size, layers, mip);
      // Three initializes wrapR on the first array attachment only. WebGL checks it on every plane.
      for (const t of this.array.textures) {
        t.wrapR = THREE.ClampToEdgeWrapping;
        t.mipmapsAutoUpdate = false;
        t.anisotropy = anisotropy;
      }
    }
    if (planes === 2) this.gather = pass(GATHER, { uSheet: { value: null }, uFrame: { value: 0 }, uFrames: { value: 1 }, uSize: { value: 1 }, uTile: { value: 1 } });
  }

  /** Its own shaders, for compiling ahead of the first draw. */
  get materials() { return [this.gather, this.encode].filter(Boolean); }

  render(material, target, layer = 0) {
    this.quad.material = material; this.renderer.setRenderTarget(target, layer); this.quad.render(this.renderer);
  }

  /** Draws all the outputs of `material` into one layer. */
  add(material, layer) {
    if (!this.packed) {
      if (layer === this.layers - 1) for (const t of this.array.textures) t.mipmapsAutoUpdate = true;
      this.render(material, this.array, layer); return;
    }
    this.render(material, this.page);
    const u = this.encode.uniforms;
    for (let i = 0; i < MIPS; i++) {
      const t = this.rows[i], b = t.width; u.uMip.value = i; u.uRow.value = b * layer;
      t.viewport.set(0, b * layer, b, b); this.render(this.encode, t);
    }
  }

  /**
   * Packs one sheet. A whole one is up to 75 MB and would hold the page for a second, so it is sent in strips, and only its
   * red channel: the planes are grey. `step` runs each piece of work, because other systems draw in between.
   */
  async addClip(image, frames, base, tile, step) {
    const { width, height } = image, u = this.gather.uniforms, strip = new THREE.Box2(), from = new THREE.Texture(image);
    const sheet = new THREE.WebGLRenderTarget(width, height, { format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.renderer.initRenderTarget(sheet);
    for (let x = 0; x < width; x += STRIP) {
      strip.min.set(x, 0); strip.max.set(Math.min(x + STRIP, width), height);
      step(() => this.renderer.copyTextureToTexture(from, sheet.texture, strip, strip.min));
      await this.renderer.caughtUp();
    }
    image.close();
    for (let f = 0, layer = base; f < frames; f += tile * tile) {
      step(() => {
        u.uSheet.value = sheet.texture; u.uFrames.value = frames; u.uSize.value = height / 8; u.uTile.value = tile; u.uFrame.value = f;
        this.add(this.gather, layer++);
      });
      if (layer % 8 === 0) await this.renderer.caughtUp();
    }
    sheet.dispose();
  }

  /** Returns the array textures and frees everything used on the way. */
  finish() {
    let out;
    if (this.packed) {
      out = this.page.textures.map((_, plane) => {
        const mipmaps = this.rows.map((t, i) => {
          const data = new Uint32Array(t.width * t.height * 4); this.renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, data, undefined, plane);
          return { data: new Uint8Array(data.buffer), width: this.size >> i, height: this.size >> i };
        });
        const tex = new THREE.CompressedArrayTexture(mipmaps, this.size, this.size, this.layers, THREE.RGBA_BPTC_Format, THREE.UnsignedByteType);
        Object.assign(tex, { anisotropy: this.anisotropy, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, needsUpdate: true });
        this.renderer.initTexture(tex);
        for (const m of mipmaps) m.data = null;       // the GPU has it now
        return tex;
      });
      this.page.dispose(); this.rows.forEach((t) => t.dispose()); this.encode.dispose();
    } else out = this.array.textures;
    this.gather?.dispose(); this.quad.dispose();
    return { a: out[0], b: out[1], dispose: () => (this.packed ? out.forEach((t) => t.dispose()) : this.array.dispose()) };
  }
}
