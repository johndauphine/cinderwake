/**
 * CINDERWAKE material library.
 *
 *   get(name, opts) -> shared, cached MeshStandard/PhysicalMaterial. Equal opts return the same object.
 *     map      'uv' (UVs in metres) | 'object' (projected in the rest pose) | 'world' (projected in world space)
 *              | 'board' (UVs in metres, u along the part: the default for timber)
 *     tint     colour multiplied into the surface layer; for paintedSteel it is the paint colour
 *     color    paintedSteel only: 'ochre' | 'teal'
 *     scale    1 = true size, 2 = features twice as large
 *     wear     0..1, 0.5 = as designed          wetness  0..1, how much rain takes hold
 *     heat     0..1, molten seams and slag      flow     [x, y, speed] for water and moltenSlag
 *     opacity  water only                       side     a THREE side constant
 *     unique   true for an uncached copy, for values animated per object
 *   material.mt.uniforms holds the live values: heat(v), wear(v) and wetness(v) on material.mt set the common ones.
 *   applyWet(mat, amount) adds rain response in place and returns mat. setRain(0..1) drives every wet surface.
 *   setWaterline(y, band) keeps stone and metal soaked up to `band` metres above water at height y. Off until called.
 *   setView(camera, feet) each frame lets the hero show through world props and defences that stand in front of her.
 *   noise: value, worley, curl (half float, tileable), blue (64 px dither mask).
 */
import * as THREE from 'three';
import { createBaker } from './bake.js';
import { RECIPES } from './recipes.js';
import { loadScans, disposeScans } from './scans.js';
import { patchSurface, patchWetOnly, TANKS } from './surface.js';
import { cuts, liftVeil, setVeil, veil } from './veil.js';
import { PROPS } from '../world/layout.js';

const col = (hex) => new THREE.Color(hex);

const BASE = {
  map: 'object', tint: '#ffffff', scale: 1, wear: 0.5, wetness: 0, heat: 0, flow: [0, 1, 0], opacity: 1,
  under: ['#7c7f7e', 0.34, 0.95], edge: 0.4, soft: 0.05, macro: [0.22, 0.1, 0.3, 0], det: [3, 0.18, 0.3, 0.12], normal: 1,
  porous: 0.3, flags: {}, physical: null, patina: null, grain: 'metal', fine: [8, 0.4, 0.2, 0.03],
};
const STONE = { under: ['#5d676d', 0.88, 0], edge: 0.3, soft: 0.14, porous: 1, det: [2.2, 0.9, 0.85, 0.14], grain: 'stone', fine: [7.3, 2.0, 0.75, 0.03] };

/** Runtime defaults per material, merged over BASE and under the caller's opts. */
const SPEC = {
  basaltBlock: { ...STONE, map: 'world', wetness: 0.55, macro: [0.34, 0.06, 0.1, 0.42], flags: { MT_BLOCKS: 1, MT_ROWS: 1 }, rows: [8, 0] },
  basaltFloor: { ...STONE, map: 'world', wetness: 0.75, macro: [0.34, 0.06, 0.1, 0], flags: { MT_PUDDLE: 1 } },
  wetConcrete: { ...STONE, map: 'world', wetness: 0.7, macro: [0.36, 0.06, 0.12, 0], flags: { MT_ROWS: 1, MT_PUDDLE: 1 }, rows: [1, 0] },
  rubble: { ...STONE, wetness: 0.6, macro: [0.4, 0.06, 0.12, 0], flags: { MT_STOCH: 1, MT_BEDS: 1 } },
  blackIron: { under: ['#5d6164', 0.4, 0.96], edge: 0.36, wetness: 0.5, flags: { MT_STOCH: 1, MT_EDGE: 1 }, macro: [0.28, 0.1, 0.2, 0], fine: [7.7, 0.9, 0.35, 0.014], patina: ['#40291c', 0.63, 0.25, 0.07, 0.9, 0.75, 0.0018, 1, 0.12] },
  rivetPlate: { under: ['#8a9399', 0.28, 0.97], wetness: 0.5, flags: { MT_ROWS: 1, MT_EDGE: 1 }, rows: [2, 0], macro: [0.3, 0.12, 0.3, 0], fine: [7.7, 0.7, 0.3, 0.016], patina: ['#46301f', 0.56, 0.2, 0.08, 0.9, 0.65, 0.0015, 1, 0.12] },
  verdigrisCopper: { under: ['#c98560', 0.27, 0.97], edge: 0.62, wetness: 0.45, flags: { MT_ROWS: 1, MT_EDGE: 1 }, rows: [2, 0.5], macro: [0.26, 0.1, 0.1, 0], fine: [7.9, 0.55, 0.25, 0.018], patina: ['#33626a', 1.16, 0.7, 0.04, 0.82, 0.6, 0.0007, 0.55, 0.5, 1] },
  brass: { under: ['#cdb07a', 0.2, 1], edge: 0.5, soft: 0.12, flags: { MT_STOCH: 1, MT_EDGE: 1 }, macro: [0.16, 0.08, 0.04, 0], det: [5, 0.06, 0.16, 0.14], fine: [9, 0.1, 0.1, 0.007], patina: ['#30281e', 0.9, 0.0, 0.2, 0.5, 0.5, 0.0003, 0.6, 0.4] },
  gantryGrate: { map: 'uv', under: ['#868a89', 0.3, 0.96], edge: 0, wetness: 0.4, flags: { MT_CUTOUT: 1 }, side: THREE.DoubleSide, macro: [0.3, 0.1, 0.4, 0] },
  roofSheet: { under: ['#8b9190', 0.4, 0.9], wetness: 0.6, macro: [0.34, 0.12, 0.3, 0], patina: ['#5b3f2c', 0.86, 0.9, 0.2, 0.88, 0.5] },
  paintedSteel: { tint: '#7d6a3c', under: ['#7b7e7d', 0.36, 0.95], edge: 0.3, soft: 0.03, wetness: 0.5, macro: [0.24, 0.12, 0.1, 0], flags: { MT_CHIP: 1, MT_EDGE: 1 }, fine: [8.3, 0.2, 0.12, 0.03], patina: ['#46301f', 1.01, 0, 0.012, 0, 0] },
  suitPlate: { under: ['#8f9391', 0.27, 0.97], edge: 0.62, soft: 0.05, wetness: 0.35, flags: { MT_STOCH: 1 }, macro: [0.22, 0.16, 0.1, 0], det: [5, 0.07, 0.14, 0.2] },
  canvas: { under: ['#8f866d', 0.95, 0], edge: 0.12, soft: 0.2, porous: 0.9, wetness: 0.3, det: [9, 0.05, 0.1, 0.05] },
  gloves: { under: ['#75614a', 0.8, 0], edge: 0.25, soft: 0.2, porous: 0.6, wetness: 0.3, flags: { MT_STOCH: 1 }, det: [9, 0.05, 0.1, 0.05] },
  straps: { under: ['#8c6b48', 0.75, 0], edge: 0.3, soft: 0.2, porous: 0.6, wetness: 0.3, flags: { MT_STOCH: 1 }, det: [9, 0.05, 0.1, 0.05] },
  rubber: { under: ['#4a4b49', 0.8, 0], edge: 0.3, soft: 0.2, wetness: 0.35, flags: { MT_STOCH: 1 }, det: [7, 0.06, 0.1, 0.06] },
  visorGlass: { under: ['#2e1f0d', 0.1, 0], edge: 0, wear: 0, opacity: 0.4, macro: [0.06, 0.02, 0, 0], det: [4, 0, 0, 0], fine: [6, 0, 0, 0], flags: { MT_STOCH: 1, MT_GLASS: 1 },
    physical: { ior: 1.52 } },
  ceramicWhite: { under: ['#8d7a64', 0.88, 0], edge: 0.5, soft: 0.03, flags: { MT_SEAMS: 1 }, macro: [0.1, 0.05, 0.25, 0], det: [6, 0.02, 0.04, 0.03],
    physical: { clearcoat: 0.8, clearcoatRoughness: 0.1 } },
  ceramicCeladon: { under: ['#87735f', 0.88, 0], edge: 0.5, soft: 0.03, flags: { MT_SEAMS: 1 }, macro: [0.12, 0.05, 0.2, 0], det: [6, 0.02, 0.04, 0.03], fractureOffset: [0.48, 0.73, 0.27],
    physical: { clearcoat: 0.9, clearcoatRoughness: 0.08 } },
  darkArmature: { under: ['#85868a', 0.28, 1], edge: 0.44, flags: { MT_STOCH: 1 }, macro: [0.24, 0.1, 0.1, 0], det: [6, 0.1, 0.16, 0.12], patina: ['#1d1a18', 0.85, 0.35, 0.4, 0.78, 0.3] },
  moltenSlag: { edge: 0, grain: 'stone', det: [3.2, 0.35, 0.4, 0.08], heat: 0.7, flow: [0.25, 0.1, 0.06], under: ['#4a4340', 0.8, 0], flags: { MT_SLAG: 1 }, wear: 0, macro: [0.2, 0.05, 0, 0] },
  charredWood: { map: 'board', under: ['#6b5741', 0.8, 0], edge: 0.35, soft: 0.14, porous: 0.9, wetness: 0.5, macro: [0.26, 0.08, 0.3, 0], det: [3, 0.1, 0.2, 0.1], fine: [11, 0.8, 0.4, 0.012], flags: { MT_BOARDS: 1, MT_EDGE: 1 }, rows: [4, 0] },
  rope: { map: 'uv', under: ['#a8946a', 0.95, 0], edge: 0, porous: 0.9, wetness: 0.5, det: [12, 0.08, 0.2, 0.04], fine: [19, 0.5, 0.35, 0], macro: [0.3, 0.05, 0.4, 0] },
  water: { map: 'world', tint: '#0a1718', wetness: 1, opacity: 0.86, edge: 0, normal: 0.55, wear: 0.3, flags: { MT_WATER: 1 }, macro: [0, 0, 0, 0], det: [0.9, 0, 0, 0], grain: 'foam', porous: 0,
    physical: { ior: 1.33 } },
};

/** Other words builders use for the same surfaces. */
const ALIAS = {
  basalt: ['basaltBlock'], stone: ['basaltBlock', { map: 'object' }], iron: ['blackIron'], copper: ['verdigrisCopper'],
  verdigris: ['verdigrisCopper'], wood: ['charredWood'], timber: ['charredWood'], ceramic: ['ceramicWhite'],
  steel: ['darkArmature', { tint: '#ffffff', wear: 0.72 }], bronze: ['brass', { tint: '#c99a78', wear: 0.35 }],
};
const PAINT = { ochre: '#7d6a3c', teal: '#4a6a69' };
const MODE = { world: 0, object: 1, uv: 2, board: 2 };
/** Where the painted and the copper tanks stand, so that rust can start at their bands, seams and fittings. Sizes as in world/props.js. */
const VESSELS = PROPS.filter((p) => p.type === 'tank' && p.coat !== 'iron').slice(0, TANKS).map(({ x, y = 0, z, yaw, l, d, h, coat }) => {
  const r = d / 2 - 0.05;
  return { at: new THREE.Vector4(x, y + h - r - 0.06, z, Math.sin(yaw)), size: new THREE.Vector3((l - 0.1) / 2, r, coat === 'copper' ? 0.36 : 0.07) };
});
while (VESSELS.length < TANKS) VESSELS.push({ at: new THREE.Vector4(), size: new THREE.Vector3(-1, -1, 0) });

const DETAIL = /* glsl */`
uniform sampler2D nA, nB; out vec4 o;
// What a surface shows at arm's length. KIND 0 metal: fine tooth and hairlines. 1 stone: grit and pores. 2 water: foam lace.
vec2 warp(vec2 p, float a) { return p + a * texture(nA, p * 3.0).rg; }
// Grains of pale and dark mineral, two or three millimetres wide. -0.5..0.5, zero for everything but stone.
float speck(vec2 p) {
#if KIND == 1
  vec2 q = warp(p, 0.004); vec4 a = texture(nB, q * 5.0 + 0.3), b = texture(nB, q * 2.0);
  float fine = smoothstep(0.5, 0.3, a.x) * (step(0.82, a.z) * 0.5 - step(a.z, 0.28) * 0.5), broad = smoothstep(0.5, 0.35, b.x) * (step(0.93, b.z) * 0.45 - step(b.z, 0.06) * 0.5);
  return clamp(fine + broad + texture(nA, p * 37.0).r * 0.2, -0.5, 0.5);
#else
  return 0.0;
#endif
}
float H(vec2 p) {
#if KIND == 0
  float s = 1.0 - smoothstep(0.0, 0.03, abs(texture(nA, p * vec2(2.0, 7.0)).r));
  return texture(nA, p * 9.0).r * 0.4 + texture(nA, p * 29.0 + 0.3).g * 0.4 - s * 0.12;
#elif KIND == 1
  float pore = smoothstep(0.2, 0.05, texture(nB, warp(p, 0.02) * 2.0).w) * smoothstep(-0.1, 0.3, texture(nA, p * 2.0).g);
  return (texture(nA, p * 5.0).b - 0.5) * 0.4 + texture(nA, p * 19.0 + 0.3).g * 0.4 + (texture(nB, p * 5.0).w - 0.4) * 0.3 + min(speck(p), 0.0) * 0.5 - pore * 0.45;
#else
  vec2 q = warp(p, 0.035); vec4 a = texture(nB, q), b = texture(nB, warp(q * 2.0 + 0.4, 0.02));
  return 1.0 - 1.6 * min(smoothstep(0.0, 0.3, a.y), 0.25 + smoothstep(0.0, 0.3, b.y)) + texture(nA, p * 13.0).r * 0.35;
#endif
}
void main() {
  float e = 1.0 / 1024.0; vec2 p = vUv;
  vec2 g = vec2(H(p + vec2(e, 0)) - H(p - vec2(e, 0)), H(p + vec2(0, e)) - H(p - vec2(0, e))) * 1.6;
  o = vec4(g / sqrt(1.0 + dot(g, g)) * 0.5 + 0.5, clamp(0.55 + H(p) * 0.5, 0.0, 1.0), 0.5 + speck(p));
}`;

const RIPPLE = /* glsl */`
uniform float t; out vec4 o;
// Slope of rings spreading from random drops, on a tile that wraps.
void main() {
  vec2 s = vec2(0.0);
  for (int l = 0; l < 3; l++) {
    float k = 5.0 + float(l) * 2.0; vec2 p = vUv * k, i = floor(p);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = i + vec2(x, y), id = mod(c, k) + float(l) * 31.0;
      float ph = t * (0.9 + 0.5 * h2(id + 3.0)) + h2(id + 11.0), age = fract(ph);
      vec2 d = p - c - 0.2 - 0.6 * h22(id + floor(ph) * 7.0);
      float r = length(d), q = (r - age * 1.05) * 22.0;
      s += d / max(r, 1e-3) * sin(q) * exp(-q * q * 0.09) * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.08, age);
    }
  }
  o = vec4(s, 0.0, 1.0);
}`;

export async function create(ctx) {
  const { renderer } = ctx, low = ctx.q?.tier === 'low';
  const baker = createBaker(renderer);

  const ids = ctx.params?.has('noscans') ? [] : [...new Set(Object.values(RECIPES).flatMap((r) => r.scans || []))];
  const { out: noise, done: noiseDone } = baker.noise(), scansDone = loadScans(ids, { low });
  const recipes = low ? Object.fromEntries(Object.entries(RECIPES).map(([k, r]) => [k, { ...r, res: Math.max(512, r.res / 2) }])) : RECIPES;
  const { sets, bytes, draw: drawSets } = baker.bake(recipes, noise);

  const detail = {}, details = [], ripple = baker.target(256, { type: THREE.HalfFloatType, aniso: 4 });
  for (const [i, kind] of ['metal', 'stone', 'foam'].entries()) {
    const m = baker.material(DETAIL, { nA: { value: noise.value }, nB: { value: noise.worley } }, `#define KIND ${i}\n`);
    detail[kind] = { value: baker.target(1024, { aniso: 8 }) };
    details.push([m, detail[kind].value]);
    detail[kind].value = detail[kind].value.texture;
  }
  const rippleMat = baker.material(RIPPLE, { t: { value: 0 } });
  // The other systems only need the textures to exist. Their pictures are drawn while those load.
  const baked = (async () => {
    const [scans] = await Promise.all([scansDone, noiseDone]);
    await drawSets(scans);
    disposeScans(scans);
    await baker.warm([...details.map(([m]) => m), rippleMat], ripple);
    for (const [m, rt] of details) { baker.draw(m, rt); m.dispose(); }
    baker.draw(rippleMat, ripple);
  })();

  /** Uniforms every material shares by reference. */
  const shared = {
    mtNoise: { value: noise.value }, mtRipple: { value: ripple.texture }, mtRain: { value: 1 }, mtTime: { value: 0 },
    mtShore: { value: new THREE.Vector2(-1e4, 0) },
    mtYard: { value: new THREE.Vector3(32, 24, 9) }, mtGap: { value: new THREE.Vector3(-13, 15, 1.3) },
    mtRidge: { value: new THREE.Vector2(40, 24) },
    mtTankAt: { value: VESSELS.map((v) => v.at) }, mtTankBy: { value: VESSELS.map((v) => v.size) },
  };
  const stats = {
    wantedScans: ids.length,
    textureMB: Math.round((bytes + 1024 * 1024 * 8 * 2 * 4 / 3 + 512 * 512 * 8 * 4 / 3 + 3 * 1024 * 1024 * 4 * 4 / 3 + 256 * 256 * 8 * 4 / 3) / 1e5) / 10,
  };

  const cache = new Map();

  function build(name, opts) {
    const spec = { ...BASE, ...SPEC[name], ...opts }, set = sets[name], size = RECIPES[name].size * spec.scale;
    if (opts.color && PAINT[opts.color]) spec.tint = PAINT[opts.color];
    const tint = col(spec.tint);
    // Oxide red goes dull under soot where the other coats keep their gloss, and it keeps its hue: faded, it would turn pink.
    const oxide = name === 'paintedSteel' && tint.g < tint.r * 0.2;
    if (oxide) { spec.patina = [...spec.patina.slice(0, 6), 0, 1, 0, 1]; spec.wetness *= 0.6; }
    // Weathered paint: callers name the hue, sun and salt have taken a quarter of its strength.
    if (name === 'paintedSteel') { const l = tint.r * 0.2126 + tint.g * 0.7152 + tint.b * 0.0722; tint.lerp(col(0).setRGB(l * 0.92, l, l * 1.12), oxide ? 0.04 : 0.2).multiplyScalar(1 / (1 + l * 2.2)); }
    const flags = { MT_MAP: MODE[spec.map] ?? 1, ...spec.flags };
    // Wrapped rubber takes its ribbing along a measured tube, sharing
    // the UV shader with rope. Suit rubber keeps its rest-space mapping.
    const hose = name === 'rubber' && spec.map === 'uv';
    if (hose) delete flags.MT_STOCH;
    if (spec.wetness > 0) flags.MT_WET = 1;
    if (spec.map === 'board') flags.MT_ALONG = 1;
    if (spec.patina && !flags.MT_CHIP) flags.MT_PATINA = 1;
    const u = {
      ...shared, mtDetail: detail[spec.grain],
      mtA: { value: set.a }, mtB: { value: set.n }, mtM: { value: set.m },
      mtTile: { value: new THREE.Vector4(1 / size, size, ...(spec.rows || [1, 0])) },
      mtTint: { value: tint },
      mtWearC: { value: new THREE.Vector4(...col(spec.under[0]).toArray(), spec.wear) },
      mtWearP: { value: new THREE.Vector4(spec.under[1], spec.under[2], spec.edge, spec.soft) },
      mtMacro: { value: new THREE.Vector4(...spec.macro) },
      mtDet: { value: new THREE.Vector4(...spec.det) },
      mtFine: { value: new THREE.Vector4(...spec.fine) },
      mtMisc: { value: new THREE.Vector4(spec.normal, spec.heat, spec.porous, spec.wetness) },
      mtFlow: { value: new THREE.Vector4(...spec.flow, spec.opacity) },
    };
    if (flags.MT_MAP === 2) u.mtHose = { value: Number(hose) };
    if (flags.MT_SEAMS) u.mtFractureOffset = { value: new THREE.Vector3(...(spec.fractureOffset || [0, 0, 0])) };
    if (spec.patina) {
      const [c, amount, streak, soft, rough, stain, lift = 0.0004, broad = 1, rub = 0, weather = 0] = spec.patina;
      u.mtPat = { value: new THREE.Vector4(...col(c).toArray(), amount) };
      u.mtPatB = { value: new THREE.Vector4(streak, soft, rough, stain) };
      u.mtPatC = { value: new THREE.Vector4(lift, broad, rub, weather) };
    }
    const m = spec.physical ? new THREE.MeshPhysicalMaterial(spec.physical) : new THREE.MeshStandardMaterial();
    m.roughness = 1; m.metalness = 1;
    m.name = name;
    if (spec.side !== undefined) m.side = spec.side;
    if (spec.flags.MT_CUTOUT) {
      // `map` is only there so shadow and depth passes cut the same holes. It needs metre UVs, like the surface.
      // It must be the baked texture itself: a clone of a render target's texture has no pixels. So all scales share one repeat.
      set.a.repeat.setScalar(1 / size);
      m.map = set.a;
      m.alphaTest = 0.38; // below the mean coverage, so the coarse mips used for shadows stay solid
    }
    if (spec.flags.MT_WATER || spec.flags.MT_GLASS) { m.transparent = true; m.depthWrite = false; }
    m.premultipliedAlpha = !!spec.flags.MT_GLASS;
    return dress(m, { name, opts, flags, uniforms: u });
  }

  /** Attaches the shader patch. Clones share the same live state, and keep working if their hooks are copied by hand. */
  function dress(m, state) {
    Object.defineProperty(m, 'mt', { configurable: true, value: state.api || (state.api = {
      name: state.name, uniforms: state.uniforms, flags: state.flags,
      heat(v) { state.uniforms.mtMisc.value.y = v; },
      wear(v) { state.uniforms.mtWearC.value.w = v; },
      wetness(v) { state.uniforms.mtMisc.value.w = v; },
    }) });
    m.onBeforeCompile = function hook(shader) {
      patchSurface(shader, state.flags, { ...state.uniforms, ...veil }, cuts(this));
      // Glass blends as reflections plus what comes through, so its highlights must not fade with its opacity.
      if (state.flags.MT_GLASS) shader.fragmentShader = shader.fragmentShader.replace('#include <premultiplied_alpha_fragment>', '');
      if (state.flags.MT_CUTOUT) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '');
    };
    m.customProgramCacheKey = function key() { return `mt:${Object.entries(state.flags).sort().join()}${cuts(this) ? ' veil' : ''}`; };
    m.clone = function clone() { return dress(new this.constructor().copy(this), state); };
    return m;
  }

  function get(name, opts = {}) {
    if (ALIAS[name]) { const [real, more] = ALIAS[name]; name = real; opts = { ...more, ...opts }; }
    if (!RECIPES[name]) {
      console.warn(`materials: no "${name}", using blackIron`);
      name = 'blackIron';
    }
    const o = {};
    for (const k of ['map', 'tint', 'color', 'scale', 'wear', 'wetness', 'heat', 'flow', 'opacity', 'side', 'normal']) if (opts[k] !== undefined) o[k] = opts[k];
    if (o.tint !== undefined) o.tint = `#${col(o.tint).getHexString()}`;
    if (opts.unique) return build(name, o);
    const key = `${name}|${JSON.stringify(o)}`;
    if (!cache.has(key)) cache.set(key, build(name, o));
    return cache.get(key);
  }

  function applyWet(mat, amount = 0.8) {
    if (!mat || mat.isShaderMaterial) return mat;
    if (mat.mt) {
      mat.mt.wetness(Math.max(amount, mat.mt.uniforms.mtMisc.value.w));
      if (!mat.mt.flags.MT_WET) { mat.mt.flags.MT_WET = 1; mat.needsUpdate = true; }
      return mat;
    }
    if (mat.mtWet) { mat.mtWet.value = amount; return mat; }
    const wet = { value: amount }, prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    Object.defineProperty(mat, 'mtWet', { value: wet });
    mat.onBeforeCompile = function hook(shader, r) {
      prev.call(this, shader, r);
      patchWetOnly(shader, { mtNoise: shared.mtNoise, mtRipple: shared.mtRipple, mtRain: shared.mtRain, mtTime: shared.mtTime, mtWetAmt: wet });
    };
    mat.customProgramCacheKey = () => `mtwet:${key}`;
    mat.needsUpdate = true;
    return mat;
  }

  return {
    get, applyWet, noise, stats,
    names: [...Object.keys(RECIPES), ...Object.keys(ALIAS)],
    paints: PAINT,
    /** Resolves when every texture has its picture; nothing may be drawn with them before. */
    baked,
    /** 0 dry .. 1 downpour. */
    setRain(v) { shared.mtRain.value = v; },
    get rain() { return shared.mtRain.value; },
    setWaterline(y, band = 0.35) { shared.mtShore.value.set(y, band); },
    /** What puddles mirror beyond the screen: half sizes and height of the walls, the breach in the north one, and the cliffs behind the others. */
    setYard(x, z, top, gap0, gap1, sill, back = 40, crest = 24) {
      shared.mtYard.value.set(x, z, top); shared.mtGap.value.set(gap0, gap1, sill); shared.mtRidge.value.set(back, crest);
    },
    /** feet: world position of the hero's feet. Call it every frame, after update(): without a call the veil is off. */
    setView: setVeil,
    update(dt) {
      liftVeil();
      shared.mtTime.value = (shared.mtTime.value + dt) % 3600;
      if (shared.mtRain.value > 0) {
        rippleMat.uniforms.t.value = shared.mtTime.value;
        baker.draw(rippleMat, ripple);
      }
    },
    dispose() { cache.forEach((m) => m.dispose()); cache.clear(); },
  };
}
