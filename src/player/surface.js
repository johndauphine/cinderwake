/**
 * One material for the whole suit. Each vertex carries its base colour, roughness, metalness, a detail layer and masks
 * for edge wear, occlusion, paint and patina, so steel, brass, canvas and rubber share a single draw call.
 * Detail comes from one texture array (a single sampler) and one tiling noise map, both generated here.
 */
import * as THREE from 'three';
import { aside } from '../core/aside.js';
import { LAYER } from './layers.js';

export { LAYER };

/** tile: metres covered by one repeat of the detail layer. wear: how readily edges chip to bare metal or thread. */
export const SURF = {
  plate: { color: 0x343b41, rough: 0.405, metal: 0.84, layer: LAYER.steel, tile: 0.42, wear: 0.8 },
  plateDark: { color: 0x232932, rough: 0.45, metal: 0.8, layer: LAYER.steel, tile: 0.36, wear: 0.65 },
  /** Faded hull paint on the salvaged hatch cover: the palest large shape on her. */
  hatch: { color: 0x64776d, rough: 0.46, metal: 0.12, layer: LAYER.steel, tile: 0.34, wear: 0.95 },
  steel: { color: 0x8b8a86, rough: 0.36, metal: 1, layer: LAYER.turned, tile: 0.16, wear: 0.3 },
  iron: { color: 0x55555a, rough: 0.52, metal: 0.95, layer: LAYER.cast, tile: 0.2, wear: 0.6 },
  brass: { color: 0x7c6440, rough: 0.46, metal: 1, layer: LAYER.cast, tile: 0.22, wear: 0.5, patina: 0.5 },
  copper: { color: 0xc67a52, rough: 0.42, metal: 1, layer: LAYER.turned, tile: 0.12, wear: 0.4, patina: 0.8 },
  quilt: { color: 0x625b4b, rough: 0.94, metal: 0, layer: LAYER.quilt, tile: 0.22, wear: 0.1 },
  canvas: { color: 0x5f5848, rough: 0.92, metal: 0, layer: LAYER.canvas, tile: 0.11, wear: 0.3 },
  /** Trousers: a darker, heavier cloth than the jacket, so the legs part from the trunk and the boots from the legs. */
  drill: { color: 0x45413a, rough: 0.96, metal: 0, layer: LAYER.canvas, tile: 0.14, wear: 0.2 },
  rubber: { color: 0x15181b, rough: 0.46, metal: 0, layer: LAYER.rubber, tile: 0.1, wear: 0.2 },
  web: { color: 0x463c2c, rough: 0.88, metal: 0, layer: LAYER.web, tile: 0.05, wear: 0.35 },
  hide: { color: 0x4a2e1c, rough: 0.6, metal: 0, layer: LAYER.hide, tile: 0.09, wear: 0.4 },
  hideDark: { color: 0x231914, rough: 0.56, metal: 0, layer: LAYER.hide, tile: 0.08, wear: 0.35 },
};

/** Start with the first import, long before the player is created. */
const N = 512, M = 256, LAYERS = new URL('./layers.js', import.meta.url).href;
const layers = aside(LAYERS, 'buildLayers', N), noises = aside(LAYERS, 'buildNoise', M);

let shared = null;
/** Must be done before the first suitMaterial(). */
export async function loadTextures(renderer) {
  if (shared) return;
  const detail = new THREE.DataArrayTexture(await layers, N, N, 8), noise = new THREE.DataTexture(await noises, M, M);
  for (const t of [detail, noise]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
  }
  shared = { detail, noise };
}

/** Body parts that shade one another, as capsules. Filled in by the rig before each draw. */
export const SHADES = 11;

const VERT_HEAD = /* glsl */`
attribute vec4 aSurf; attribute vec4 aMask;
varying vec4 vSurf; varying vec4 vMask; varying vec3 vBind; varying vec3 vBindN; varying vec2 vDUv;
`;
const VERT_BODY = /* glsl */`
vSurf = aSurf; vMask = aMask; vBind = position; vBindN = normal; vDUv = uv;
`;

const FRAG_HEAD = /* glsl */`
uniform mediump sampler2DArray tDetail; uniform sampler2D tSuit;
uniform float uWet, uFade, uHeat; uniform vec3 uStripe, uRim;
uniform vec4 uOccA[${SHADES}], uOccB[${SHADES}], uFloor;
varying vec4 vSurf; varying vec4 vMask; varying vec3 vBind; varying vec3 vBindN; varying vec2 vDUv;
vec3 suitAlb; vec4 suitDet; float suitRough, suitMetal, suitCav, suitHot, suitBead, suitOcc, suitFold;
// Two planar lookups in the bind pose, blended by facing: never swims and has no seams at uv edges.
vec4 suitNoise(float s) {
  vec3 w = abs(vBindN); w.xz += 0.001; float k = smoothstep(0.35, 0.65, w.x / (w.x + w.z));
  return mix(texture2D(tSuit, vBind.xy * s), texture2D(tSuit, vBind.zy * s + 0.37), k);
}
// Light the rest of her body keeps off this point: the pack off the back, the skirt and trunk off the thighs, arms off the
// flanks. Each part is a capsule in view space; the ground takes what would come from below.
float suitShade(vec3 P, vec3 N) {
  float o = 1.0;
  for (int i = 0; i < ${SHADES}; i++) {
    vec3 a = uOccA[i].xyz, ab = uOccB[i].xyz - a;
    vec3 d = a + ab * clamp(dot(P - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0) - P;
    float l2 = max(dot(d, d), 1e-5), r = uOccA[i].w;
    o *= 1.0 - 0.88 * clamp(dot(N, d) * inversesqrt(l2) * 0.9 + 0.1, 0.0, 1.0) * min(1.0, r * r / l2);
  }
  float h = max(0.0, dot(uFloor.xyz, P) + uFloor.w);
  return o * (1.0 - 0.7 * (0.5 - 0.5 * dot(N, uFloor.xyz)) * exp(-h * 24.0));
}
// How much the cloth is pulled into folds here: shoulder, elbow, waist, fork and knee, in the bind pose.
float suitPull() {
  vec3 p = vec3(abs(vBind.x), vBind.yz);
  float d = min(min(distance(p, vec3(0.31, 1.45, 0.0)) / 0.15, distance(p, vec3(0.513, 1.274, -0.015)) / 0.16), min(distance(p, vec3(0.15, 0.55, 0.0)) / 0.2, distance(p, vec3(0.12, 0.9, 0.02)) / 0.17));
  return 1.0 - smoothstep(0.45, 1.0, min(d, abs(p.y - 1.13) / 0.12 + step(0.3, p.x)));
}
float suitDither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
`;

const FRAG_COLOR = /* glsl */`
if (uFade < 0.999 && suitDither() > uFade) discard;
{
  int layer = int(vSurf.z + 0.5);
  bool cloth = layer == 1 || layer == 3 || layer == 7;
  suitDet = texture(tDetail, vec3(vDUv, float(layer)));
  if (layer == 1) {
    vec4 weave = texture(tDetail, vec3(vDUv * 2.0, 7.0));
    suitDet.xy += (weave.xy - 0.5) * 1.2;
    suitDet.z += (weave.z - 0.5) * 0.16;
  }
  vec4 n1 = suitNoise(0.9), n2 = suitNoise(3.1), n3 = suitNoise(9.0);
  float ao = vMask.y, edge = vMask.x, hgt = suitDet.z;
  suitAlb = diffuseColor.rgb;
  suitMetal = vSurf.y;
  suitRough = vSurf.x + (suitDet.w - 0.5) * 0.34 + (n1.x - 0.5) * 0.2;
  // Broad tonal drift so large plates never read as one flat value.
  suitAlb *= cloth ? 0.93 + 0.14 * n1.x : 0.82 + 0.36 * n1.x + (n2.y - 0.5) * 0.14;
  // Folds run round the limb, across the pull, each dying out somewhere else. vDUv.y counts along it, in repeats of the layer.
  suitFold = 0.0;
  if (layer == 1 || layer == 7) {
    float ph = vDUv.y * (layer == 1 ? 21.0 : 13.0) + vDUv.x * 1.6 + (n1.y - 0.5) * 9.0;
    float pull = suitPull() * (0.45 + 0.55 * smoothstep(0.3, 0.7, n1.z));
    suitFold = cos(ph) * 0.5 * pull;
    suitAlb *= mix(1.0, 0.68 + 0.36 * smoothstep(-0.95, 0.4, sin(ph)), pull);
  }

  // Painted stripe with chipped borders.
  float band = 1.0 - smoothstep(0.93, 1.0, abs(vMask.z) + (n3.y - 0.5) * 0.1);
  float chips = smoothstep(0.55, 0.62, n3.y * 0.62 + n2.w * 0.22 + (1.0 - hgt) * 0.3 + edge * 0.35);
  float paint = band * (1.0 - chips);
  suitAlb = mix(suitAlb, uStripe * (0.78 + 0.4 * n2.x), paint);
  suitMetal = mix(suitMetal, 0.0, paint);
  suitRough = mix(suitRough, 0.5 + (n2.x - 0.5) * 0.35, paint);

  if (vSurf.y > 0.5) {
    // Edges rub to bright metal with a thin dark halo of old oxide around the break.
    // Bare metal needs contact: edges that stand proud, in the patches that get knocked. Every other edge stays black.
    float use = smoothstep(0.52, 0.7, n1.x * 0.55 + n2.x * 0.5) * smoothstep(0.6, 0.92, ao);
    float w = edge * 0.78 * use + (n3.y - 0.5) * 0.9 + (n2.x - 0.5) * 0.55 - (1.0 - ao) * 0.4 - 0.06;
    float bare = smoothstep(0.42, 0.62, w) * vSurf.w * (1.0 - paint * 0.4) * (0.35 + 0.65 * use);
    float halo = smoothstep(0.24, 0.42, w) * vSurf.w * (1.0 - bare);
    vec3 bright = suitAlb.r > suitAlb.b * 1.5 ? min(suitAlb * 1.5, vec3(0.8)) : vec3(0.3, 0.29, 0.27);
    suitAlb = mix(suitAlb, vec3(0.075, 0.05, 0.036), halo * 0.42);
    suitAlb = mix(suitAlb, bright, bare * 0.85);
    suitMetal = mix(suitMetal, 1.0, bare);
    suitRough = mix(suitRough, 0.36 + n3.x * 0.18, bare);
    // Scraped oxide on steel. Favour raised margins, then let rain polish a
    // few long, narrow tracks down the plate. Brass keeps its own cast grain.
    if (layer == 0) {
      float rub = smoothstep(0.46, 0.77, n1.x * 0.4 + n2.y * 0.46 + n3.y * 0.33);
      float score = (1.0 - smoothstep(0.40, 0.52, hgt)) * (0.28 + 0.72 * rub);
      float exposed = smoothstep(0.43, 0.91, edge + 0.28 * (n3.y - 0.5)) * smoothstep(0.36, 0.86, ao);
      float cut = clamp(score * 1.45 + exposed * smoothstep(0.38, 0.54, n3.y + (rub - 0.5) * 0.31), 0.0, 1.0);
      float brushed = smoothstep(0.56, 0.74, n2.z + 0.24 * (n3.x - 0.5));
      suitAlb = mix(suitAlb, vec3(0.255, 0.244, 0.22), cut * (1.0 - paint) * (0.22 + rub * 0.22));
      suitAlb *= 0.93 + 0.14 * rub;
      suitRough += (n2.y - 0.5) * 0.25 + (rub - 0.5) * 0.06 - cut * 0.16 - brushed * 0.085;
    }
    // Rust bleeding down from sheltered seams.
    float rust = smoothstep(0.5, 0.78, n2.z * 0.75 + (1.0 - ao) * 0.62 - 0.1) * (1.0 - bare) * step(vMask.w, 0.01);
    suitAlb = mix(suitAlb, vec3(0.115, 0.05, 0.024) * (0.6 + n3.y), rust * 0.6);
    suitMetal = mix(suitMetal, 0.15, rust * 0.7);
    suitRough = mix(suitRough, 0.86, rust * 0.7);
    // Verdigris in the recesses of brass and copper.
    float green = vMask.w * smoothstep(0.42, 0.72, (1.0 - ao) * 0.85 + n2.x * 0.42 + n1.y * 0.3 - edge * 0.45);
    suitAlb = mix(suitAlb, vec3(0.07, 0.16, 0.135) * (0.75 + 0.5 * n3.x), green * 0.85);
    suitMetal = mix(suitMetal, 0.08, green * 0.9);
    suitRough = mix(suitRough, 0.84, green * 0.9);
  } else {
    // Cloth and rubber fade and fray where they stand proud.
    float worn = smoothstep(0.55, 0.95, hgt * 0.55 + edge * 0.5 + (n2.y - 0.4) * 0.7) * vSurf.w * 2.0;
    suitAlb = mix(suitAlb, suitAlb * 1.65 + 0.012, clamp(worn, 0.0, 1.0));
    suitAlb *= cloth ? mix(layer == 1 ? 0.36 : 0.5, 1.08, layer == 1 ? smoothstep(0.15, 0.66, hgt) : smoothstep(0.15, 0.72, hgt)) : 0.8 + 0.3 * hgt;
    // Binding and raised pick stitches along the grain of each webbing strip.
    if (layer == 3) {
      vec2 seam = vDUv * vec2(2.45, 6.0);
      vec2 span = max(fwidth(seam), vec2(0.001));
      float ridge = abs(fract(seam.x + 0.13) - 0.5);
      float cord = 1.0 - smoothstep(0.038, 0.06 + span.x * 0.5, ridge);
      float thread = cord * (1.0 - smoothstep(0.22, 0.31 + span.y * 0.4, abs(fract(seam.y) - 0.5)));
      suitAlb += vec3(0.14, 0.112, 0.076) * (thread + cord * 0.12) * (1.0 - smoothstep(0.24, 0.85, span.y));
    }
    // Salt bloom where sea water has dried.
    suitAlb = mix(suitAlb, vec3(0.3, 0.29, 0.26), smoothstep(0.6, 0.85, n2.x * 0.6 + n1.y * 0.4) * 0.07 * float(cloth));
  }
  // Soot and grease collect where the voxel occlusion is low, silt near the boots.
  float grime = smoothstep(0.62, 0.12, ao + (n2.x - 0.5) * 0.45);
  suitAlb = mix(suitAlb, vec3(0.03, 0.029, 0.027), grime * 0.62);
  suitRough = mix(suitRough, 0.88, grime * 0.55);
  suitMetal *= 1.0 - grime * 0.55;
  float silt = smoothstep(0.24, 0.0, vBind.y + (n2.y - 0.5) * 0.4) * (0.35 + 0.65 * n3.y);
  suitAlb = mix(suitAlb, vec3(0.13, 0.115, 0.09), silt * 0.4);
  suitRough = mix(suitRough, 0.8, silt * 0.5);
  suitCav = mix(0.16, 1.0, smoothstep(0.05, 0.95, ao));

  // Rain. Cloth soaks it up and darkens; hard parts carry a film on top, runs down the sides, and beads between them.
  float upF = clamp(vBindN.y * 0.6 + 0.4, 0.0, 1.0);
  float runs = smoothstep(0.52, 0.62, n2.z) * smoothstep(0.3, 0.6, n1.y + 0.1);
  float wet = uWet * mix(0.5, 1.0, ao);
  suitBead = 0.0;
  if (cloth) {
    // Shoulders and whatever faces the sky are soaked through, with an edge where the water has crept to.
    float soak = wet * smoothstep(0.42, 0.56, upF * 0.72 + runs * 0.3 + (n2.x - 0.5) * 0.45);
    suitAlb *= 1.0 - soak * 0.46;
    suitRough = mix(suitRough, 0.52, soak * 0.75);
  } else {
    float film = wet * clamp(upF * upF * 0.8 + runs, 0.0, 1.0);
    suitAlb *= 1.0 - film * 0.22 * (1.0 - suitMetal);
    suitRough = mix(suitRough, 0.12, film * 0.85);
    // Beads in two sizes, thinned out so they cluster; a run wipes the ones in its path.
    float big = suitNoise(5.0).w, small = suitNoise(11.0).w, some = smoothstep(0.42, 0.6, n3.x * 0.5 + n2.y * 0.5);
    suitBead = max(smoothstep(0.3, 0.08, big), smoothstep(0.34, 0.12, small) * 0.55) * some * (1.0 - runs) * wet;
    // Too small to resolve at a distance: let them go before they shimmer.
    suitBead *= smoothstep(0.0035, 0.0012, length(fwidth(vBind)));
    suitRough = mix(suitRough, 0.07, clamp(suitBead * 1.6, 0.0, 1.0));
  }
  suitRough = clamp(suitRough, 0.07, 1.0);
  suitHot = uHeat * step(0.7, vMask.w) * smoothstep(0.95, 0.25, ao);
  diffuseColor.rgb = suitAlb;
}
`;

const FRAG_NORMAL = /* glsl */`
{
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 s0 = dFdx(vDUv), s1 = dFdy(vDUv);
  vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
  vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
  float det = max(dot(T, T), dot(B, B)), k = det == 0.0 ? 0.0 : inversesqrt(det);
  vec2 d = suitDet.xy * 2.0 - 1.0 - vec2(0.0, suitFold);
  normal = normalize(normal + (T * d.x + B * d.y) * k * (abs(vSurf.z - 1.0) < 0.1 ? 1.52 : 0.95));
  // Beads stand up from the plate: bump from the screen-space slope of their height, 1.4 mm at most.
  vec3 r1 = cross(q1, normal), r2 = cross(normal, q0);
  float dt = dot(q0, r1), hs = 0.0014;
  if (abs(dt) > 1e-12) normal = normalize(normal - clamp(vec3((r1 * dFdx(suitBead) + r2 * dFdy(suitBead)) * hs / dt), -0.9, 0.9));
}
`;

/** Compile-stable material: every variant shares one program. */
export function suitMaterial(ctx, { stripe = 0xc58a2a, wet = 0.75 } = {}) {
  const { detail, noise } = shared;
  const u = {
    tDetail: { value: detail }, tSuit: { value: noise }, uWet: { value: wet }, uFade: { value: 1 },
    uHeat: { value: 0 }, uFloor: { value: new THREE.Vector4(0, 1, 0, 0) },
    uOccA: { value: Array.from({ length: SHADES }, () => new THREE.Vector4()) }, uOccB: { value: Array.from({ length: SHADES }, () => new THREE.Vector4()) }, uRim: { value: new THREE.Color(0.36, 0.36, 0.35) }, uStripe: { value: new THREE.Color(stripe) },
  };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.name = 'warden-suit';
  m.userData.uniforms = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = VERT_HEAD + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
    s.fragmentShader = FRAG_HEAD + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = suitRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = suitMetal;')
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += vec3(1.0, 0.24, 0.04) * suitHot * suitHot * 2.2;
        // A trace of cool light from above, enough to find her outline in the dark and no more: shade has to stay shade.
        suitOcc = suitShade(-vViewPosition, normal);
        {
          vec3 vd = normalize(vViewPosition);
          float up = dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), sky = 0.12 + 0.88 * clamp(up * 0.5 + 0.5, 0.0, 1.0);
          float rim = pow(1.0 - clamp(dot(normal, vd), 0.0, 1.0), 3.5) * smoothstep(-0.1, 0.6, up);
          // Cool from the sky, warmer where the floor sends it back; where she touches cover or herself there is none.
          vec3 tone = mix(vec3(1.0, 0.82, 0.66), vec3(0.94, 1.0, 1.06), clamp(up * 0.5 + 0.5, 0.0, 1.0));
          totalEmissiveRadiance += uRim * tone * suitCav * suitOcc * cwAmbient(-vViewPosition) * sky * (suitAlb * 0.08 + rim * 0.018);
        }`)
      .replace('#include <aomap_fragment>', `
        // Beside a furnace the lamp light would burn her out to one flat colour: roll the top off and keep the shape.
        {
          float lit = max(max(reflectedLight.directDiffuse.r, reflectedLight.directDiffuse.g), reflectedLight.directDiffuse.b), over = max(0.0, lit - 0.42);
          reflectedLight.directDiffuse *= lit > 0.42 ? (0.42 + over / (1.0 + over * 1.9)) / lit : 1.0;
          float glint = max(max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.g), reflectedLight.directSpecular.b), hotter = max(0.0, glint - 1.1);
          reflectedLight.directSpecular *= glint > 1.1 ? (1.1 + hotter / (1.0 + hotter * 0.7)) / glint : 1.0;
        }
        reflectedLight.indirectDiffuse *= suitCav * suitOcc;
        reflectedLight.directDiffuse *= mix(0.6, 1.0, suitOcc);
        reflectedLight.indirectSpecular *= clamp(pow(suitCav, 1.4) + 0.05, 0.0, 1.0) * mix(0.25, 1.0, suitOcc);
        reflectedLight.directSpecular *= mix(0.55, 1.0, suitCav);`);
  };
  m.customProgramCacheKey = () => 'warden-suit-16';
  return m;
}

/** Smoked amber glass: dark at the rim, a warm depth gradient behind it, and a sharp wet reflection. */
export function visorMaterial() {
  const u = { uFade: { value: 1 }, uGlow: { value: 1 } };
  const m = new THREE.MeshPhysicalMaterial({ color: 0x1a0d04, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 1, ior: 1.7 });
  m.name = 'warden-visor';
  m.userData.uniforms = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = `varying vec2 vV;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvV = uv;')}`;
    s.fragmentShader = `uniform float uFade, uGlow; varying vec2 vV;\n${s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFade) discard;`)
      .replace('#include <opaque_fragment>', `
        // The clear outer pane picks up the break in the storm clouds.
        // Keep the reflected horizon fixed in the world as her head turns.
        vec3 eye = normalize(vViewPosition);
        vec3 ray = transpose(mat3(viewMatrix)) * reflect(-eye, normal);
        vec2 pane = abs(vV * 2.0 - 1.0);
        float seal = (1.0 - smoothstep(0.30, 0.81, pane.y)) * (1.0 - smoothstep(0.33, 0.85, pane.x));
        float az = ray.x * 3.1 - ray.z * 2.7;
        float rift = ray.y - 0.046 + 0.018 * sin(az * 4.6) + 0.011 * sin(az * 9.2);
        float overcast = smoothstep(-0.03, 0.11, rift) * (1.0 - smoothstep(0.16, 0.64, rift));
        float dawn = exp(-abs(rift) * 31.0) * (0.36 + 0.64 * smoothstep(-0.65, 0.8, -ray.z));
        float cloud = sin(az * 3.1 + rift * 27.0) + sin(az * 11.9 + rift * 48.0);
        float cut = smoothstep(-0.12, 0.08, sin(az * 12.0) + 0.76 + rift * 3.1);
        vec3 sky = vec3(0.052, 0.098, 0.13) * overcast * (1.0 + 0.21 * cloud)
                 + vec3(1.0, 0.59, 0.23) * dawn * (0.32 + 0.68 * cut);
        float path = clamp(dot(normal, eye), 0.0, 1.0);
        vec3 amber = vec3(0.15, 0.038, 0.003) * path * (1.0 - smoothstep(0.22, 0.61, vV.y));
        outgoingLight = outgoingLight * (0.045 + seal * 0.31) + seal * (sky + amber * uGlow);
        #include <opaque_fragment>`)}`;
  };
  m.customProgramCacheKey = () => 'warden-visor-3';
  return m;
}

/** Stencilled markings on a transparent sheet, one draw call for all decals. Cells are listed in DECALS. */
export const DECALS = { name: [0, 0, 0.5, 0.25], number: [0.5, 0, 0.5, 0.5], depth: [0, 0.25, 0.5, 0.25], warn: [0, 0.5, 0.5, 0.25], arrow: [0.5, 0.5, 0.25, 0.25], lot: [0, 0.75, 0.5, 0.25] };

/** The sheet with a name and a number; it may take a while, so ask early. */
export const paintDecals = ({ name = 'VOSS', number = '07' } = {}) => aside(new URL('./decals.js', import.meta.url).href, 'decals', name, number);

export function decalMaterial(sheet) {
  const t = new THREE.Texture(sheet);
  t.needsUpdate = true;
  t.flipY = false; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ color: 0xb9b29c, alphaMap: null, map: t, transparent: true, depthWrite: false, roughness: 0.75, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.name = 'warden-decal';
  return m;
}
