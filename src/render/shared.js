/**
 * Uniforms and GLSL shared by every material in the game, plus the patches to three's shader chunks that let
 * ordinary materials read the pre-computed screen data (ambient occlusion, sun visibility, reflections, fog).
 * Importing this module applies the patches, so it must load before any material compiles.
 */
import * as THREE from 'three';
import { LAMP_BLOCK } from './lamps.js';

export const SKY_DEPTH = 10000;

/** One object per uniform, referenced by every material, so a single write per frame reaches all of them. */
export const U = {
  cwOn: { value: 0 }, // 1 only while the main camera draws the main scene
  cwBlast: { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 0, 0)) }, // view-space centre and radius
  cwSsr: { value: 0 }, // march steps, 0 disables reflections
  cwScreen: { value: null }, // r ambient occlusion, g sun visibility, b view depth in metres
  cwPrev: { value: null }, // half-size scene with haze, firelight and mipmaps, without steam
  cwNoise: { value: null }, // 64 px blue noise
  cwSunAtlas: { value: null },
  cwSunMat: { value: [new THREE.Matrix4(), new THREE.Matrix4()] },
  cwSunTexel: { value: new THREE.Vector4() }, // texel size in metres per cascade, then in atlas uv
  cwSunDir: { value: new THREE.Vector3(0, 1, 0) }, // world, towards the sun
  cwSunCol: { value: new THREE.Color() },
  cwRes: { value: new THREE.Vector4(1, 1, 1, 1) },
  cwProj: { value: new THREE.Matrix4() },
  cwInvProj: { value: new THREE.Matrix4() },
  cwInvView: { value: new THREE.Matrix4() },
  cwPrevVP: { value: new THREE.Matrix4() }, // last frame, without jitter
  cwJitter: { value: new THREE.Vector2() }, // add times w to clip xy to remove this frame's jitter
  cwFog: { value: new THREE.Vector4(0.012, 0.16, 0, 70) }, // density, height falloff, base height, march range
  cwFogCol: { value: new THREE.Color() },
  cwTime: { value: 0 },
  cwFrame: { value: 0 },
};

const chunk = THREE.ShaderChunk;

/** Everything a custom ShaderMaterial needs: `#include <cw_scene>` in the fragment shader. */
chunk.cw_scene = /* glsl */`
#ifndef CW_SCENE
#define CW_SCENE
uniform float cwOn, cwSsr, cwTime, cwFrame, cwAdditive;
uniform sampler2D cwScreen, cwPrev, cwNoise;
uniform sampler2DShadow cwSunAtlas;
uniform mat4 cwSunMat[2];
uniform vec4 cwSunTexel, cwRes, cwFog;
uniform vec3 cwSunDir, cwSunCol, cwFogCol;
uniform mat4 cwProj, cwInvProj, cwInvView, cwPrevVP;

float cwBlue(vec2 px, float k) {
  float n = texelFetch(cwNoise, ivec2(mod(px + vec2(17.0, 43.0) * k, 64.0)), 0).r;
  return fract(n + 0.61803399 * mod(cwFrame, 64.0));
}
vec3 cwViewPos(vec4 fragCoord) {
  vec4 p = cwInvProj * vec4(fragCoord.xy * cwRes.zw * 2.0 - 1.0, fragCoord.z * 2.0 - 1.0, 1.0);
  return p.xyz / (abs(p.w) < 1e-7 ? 1e-7 : p.w);
}
/* View depth in metres of the opaque scene behind this fragment. */
float cwSceneDepth(vec2 fragCoord) { return texelFetch(cwScreen, ivec2(fragCoord), 0).b; }
/* 0 where a particle touches the scene, 1 once it is 'range' metres clear of it. */
float cwSoft(float viewDepth, float range) {
  if (cwOn < 0.5) return 1.0;
  return clamp((cwSceneDepth(gl_FragCoord.xy) - viewDepth) / max(range, 1e-3), 0.0, 1.0);
}
vec2 cwVogel(int i, float n, float phi) {
  float a = float(i) * 2.39996323 + phi;
  return vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / n);
}
/* Cheap sun shadow at any world position, for transparent surfaces and unprepared opaque ones. */
float cwSunAt(vec3 wp) {
  for (int c = 0; c < 2; c++) {
    vec3 s = (cwSunMat[c] * vec4(wp, 1.0)).xyz;
    float x0 = float(c) * 0.5;
    if (s.x > x0 + 0.002 && s.x < x0 + 0.498 && s.y > 0.004 && s.y < 0.996 && s.z < 1.0) {
      // Zero gradients, not textureLod: ANGLE turns that into a lookup with screen derivatives, which compiles slowly.
      return textureGrad(cwSunAtlas, vec3(s.xy, s.z - 0.0004), vec2(0.0), vec2(0.0));
    }
  }
  return 1.0;
}
/* The same with a soft edge, for surfaces that fill much of the screen, such as the channel. One lookup shows the
   shadow map's texels as a sawtooth; the noise turns with every frame and the temporal pass evens it out. */
float cwSunSoft(vec3 wp) {
  for (int c = 0; c < 2; c++) {
    vec3 s = (cwSunMat[c] * vec4(wp, 1.0)).xyz;
    float x0 = float(c) * 0.5;
    if (s.x > x0 + 0.004 && s.x < x0 + 0.496 && s.y > 0.008 && s.y < 0.992 && s.z < 1.0) {
      float texel = c == 0 ? cwSunTexel.x : cwSunTexel.y, phi = cwBlue(gl_FragCoord.xy, 5.0) * 6.2831853, sum = 0.0;
      vec2 k = vec2(0.5, 1.0) * max(0.07, texel * 1.8) * cwSunTexel.w / texel;
      for (int i = 0; i < 8; i++) sum += textureGrad(cwSunAtlas, vec3(s.xy + cwVogel(i, 8.0, phi) * k, s.z - 0.0004), vec2(0.0), vec2(0.0));
      return sum / 8.0;
    }
  }
  return 1.0;
}
float cwPhase(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (12.566 * pow(max(1.0 + g2 - 2.0 * g * c, 1e-3), 1.5));
}
/* The haze hangs above the fight: half as dense below 3 m, so figures and the feet of walls stay dark and clear. */
float cwFogLow(float y) { return mix(0.5, 1.0, smoothstep(2.0, 5.0, y)); }
/* Height fog without shadows. rgb: light added, a: light kept. rd is a unit vector from the camera. */
vec4 cwFogAnalytic(vec3 ro, vec3 rd, float from, float to) {
  float k = max(cwFog.y, 1e-3);
  float a = exp(clamp(-(ro.y + rd.y * from - cwFog.z) * k, -6.0, 2.0));
  float len = max(to - from, 0.0), e = rd.y * k * len;
  float od = cwFog.x * a * len * 0.5 * (cwFogLow(ro.y + rd.y * from) + cwFogLow(ro.y + rd.y * to)) * (abs(e) < 1e-3 ? 1.0 : (1.0 - exp(-clamp(e, -20.0, 20.0))) / e);
  float t = exp(-clamp(od, 0.0, 12.0));
  vec3 s = cwFogCol + cwSunCol * (cwPhase(dot(rd, cwSunDir), 0.68) * 0.050 + 0.002);
  return vec4(s * (1.0 - t), t);
}
/* Fog for something at world position wp. Additive effects only lose light; they must not add haze. */
vec3 cwApplyFog(vec3 color, vec3 wp, float alpha, float additive) {
  vec3 d = wp - cameraPosition;
  float l = max(length(d), 1e-3);
  vec4 f = cwFogAnalytic(cameraPosition, d / l, 0.0, l);
  return color * f.a + f.rgb * alpha * (1.0 - additive);
}
#endif
`;

const lit = /* glsl */`
#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) || defined( TOON )
float cwSunVisibility(vec3 vp) {
  vec4 s = texelFetch(cwScreen, ivec2(gl_FragCoord.xy), 0);
  float lit = s.g;
  if (cwOn < 0.5 || abs(s.b + vp.z) >= 0.03 + 0.012 * s.b) lit = cwSunSoft(transpose(mat3(viewMatrix)) * (vp - viewMatrix[3].xyz));
  return lit;
}
float cwAmbient(vec3 vp) {
  if (cwOn < 0.5) return 1.0;
  vec4 s = texelFetch(cwScreen, ivec2(gl_FragCoord.xy), 0);
  return abs(s.b + vp.z) < 0.03 + 0.012 * s.b ? s.r : 1.0;
}
/* Lamps have no shadow maps, so they would light the inside of every joint. Where the AO finds a narrow gap, only light
   from straight ahead gets in; open surfaces (AO above 0.8) are not touched. */
float cwGap(float ao, float nl) {
  return clamp(abs(nl) + 2.0 * ao * ao * ao - 1.0, 0.0, 1.0);
}
/* Low sun bounces little light into a corner, so it fades there too. This is what seats a sunlit wall on the ground. */
float cwCorner(float ao) { return mix(0.35, 1.0, smoothstep(0.2, 0.75, ao)); }
#endif
#if defined( STANDARD )
/* The environment is boosted to fill the shade, and its walls are brighter than the real ones. Paving and puddles would
   mirror both as white patches beside puddles that found the real scene, so they see sky and walls as bright as they look. */
float cwFloorEnv(vec3 N, vec3 V) {
  vec3 R = reflect(-V, N);
  float y = dot(R, viewMatrix[1].xyz), sea = smoothstep(0.35, 0.8, -dot(R, viewMatrix[2].xyz));
  return mix(1.0, mix(0.3, 0.48, max(sea, smoothstep(0.12, 0.4, y))), smoothstep(0.7, 0.95, dot(N, viewMatrix[1].xyz)));
}
/* Overcast light skimming wet upper edges. Only surfaces clear of the ground get it: it parts cover from the wall behind. */
vec3 cwTopRim(vec3 vp, vec3 N, vec3 V, float ao) {
  float y = dot(vp - viewMatrix[3].xyz, viewMatrix[1].xyz), e = 1.0 - saturate(dot(N, V));
  return vec3(0.040, 0.054, 0.062) * (smoothstep(0.35, 0.9, dot(N, viewMatrix[1].xyz)) * smoothstep(0.35, 0.9, y) * e * e * ao);
}
#endif
#if defined( STANDARD ) && defined( OPAQUE )
uniform vec4 cwBlast[3];
/* Marches the depth buffer and samples last frame. rgb: radiance, a: confidence. */
vec4 cwReflect(vec3 P, vec3 N, vec3 V, float rough) {
  float fade = 1.0 - smoothstep(0.28, 0.46, rough);
  if (cwOn < 0.5 || cwSsr < 1.0 || fade <= 0.0) return vec4(0.0);
  float j = cwBlue(gl_FragCoord.xy, 0.0), j2 = cwBlue(gl_FragCoord.xy, 1.0) * 6.2831853;
  float a2 = rough * rough, spread = a2 * sqrt(j / max(1.0 - j * 0.9, 0.02)) * 0.22;
  vec3 T = normalize(abs(N.y) < 0.9 ? cross(N, vec3(0.0, 1.0, 0.0)) : cross(N, vec3(1.0, 0.0, 0.0)));
  vec3 H = normalize(N + (T * cos(j2) + cross(N, T) * sin(j2)) * spread);
  vec3 R = reflect(-V, H);
  if (dot(R, N) < 0.01) return vec4(0.0);
  fade *= 1.0 - smoothstep(0.35, 0.75, R.z);
  if (fade <= 0.0) return vec4(0.0);
  vec3 o = P + N * (0.012 - P.z * 0.0015);
  float t = 0.0, dt = 0.05 - P.z * 0.006, prevT = 0.0;
  t = dt * (0.3 + j);
  float hit = 0.0, hidA = -1.0, hidB = 0.0; vec2 uv = vec2(0.0);
  int n = int(cwSsr);
  for (int i = 0; i < 48; i++) {
    if (i >= n) break;
    vec3 q = o + R * t;
    if (q.z > -0.1) break;
    vec4 c = cwProj * vec4(q, 1.0);
    uv = c.xy / max(c.w, 1e-4) * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
    float d = -q.z - textureLod(cwScreen, uv, 0.0).b;
    if (d > 0.0) {
      if (d < 0.06 + (t - prevT) * (abs(R.z) * 1.3 + 0.25)) { hit = 1.0; break; }
      // The ray is behind something. If it never hits, this is a better guess than open sky.
      if (hidA < 0.0) { hidA = prevT; hidB = t; }
    }
    prevT = t; dt *= cwSsr > 30.0 ? 1.17 : 1.23; t += dt;
  }
  // Transparent fire can lie in front of the surface we just found.
  // Project the closest point of the reflected ray into the previous
  // frame and use the plume only where that texture recorded emission.
  vec4 hot = vec4(0.0);
  if (cwBlast[0].w > 0.0) {
    float limit = t;
    for (int i = 0; i < 3; i++) {
      vec4 bound = cwBlast[i];
      if (bound.w <= 0.0) break;
      vec3 toFire = bound.xyz - o;
      float reach = dot(toFire, R);
      float dist = length(toFire - reach * R);
      if (reach <= 0.0 || dist >= bound.w || reach > limit + 0.15 * bound.w) continue;
      vec4 src = cwPrevVP * (cwInvView * vec4(o + R * reach, 1.0));
      vec2 st = src.xy / max(src.w, 1e-4) * 0.5 + 0.5;
      float edge = max(abs(st.x - 0.5), abs(st.y - 0.5));
      if (src.w <= 0.05 || edge >= 0.5) continue;
      vec4 plume = textureLod(cwPrev, st, 0.6 + rough * 6.0);
      float w = plume.a * (1.0 - smoothstep(0.44, 0.5, edge))
        * (1.0 - smoothstep(0.65, 1.0, dist / bound.w));
      if (w > 0.01) {
        hot = vec4(min(plume.rgb, vec3(32.0)), w);
        limit = reach;
      }
    }
  }
  if (hit < 0.5) {
    if (hidA < 0.0) return vec4(hot.rgb, hot.a * fade);
    prevT = hidA; t = hidB; fade *= 0.8;
  }
  float lo = prevT, hi = t;
  for (int i = 0; i < 5; i++) {
    float m = 0.5 * (lo + hi);
    vec3 q = o + R * m;
    vec4 c = cwProj * vec4(q, 1.0);
    uv = c.xy / max(c.w, 1e-4) * 0.5 + 0.5;
    if (-q.z - textureLod(cwScreen, uv, 0.0).b > 0.0) hi = m; else lo = m;
  }
  vec4 pc = cwPrevVP * (cwInvView * vec4(o + R * hi, 1.0));
  if (pc.w < 0.05) return vec4(hot.rgb, hot.a * fade);
  vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
  vec2 e = smoothstep(vec2(0.0), vec2(0.07, 0.1), puv) * smoothstep(vec2(0.0), vec2(0.07, 0.1), 1.0 - puv);
  float lod = clamp(log2(1.0 + a2 * hi / max(-P.z + hi, 0.1) * cwRes.y * 0.55), 0.0, 5.5);
  vec3 col = min(textureLod(cwPrev, puv, lod).rgb, vec3(24.0));
  return vec4(mix(max(col, vec3(0.0)), hot.rgb, hot.a), fade * mix(e.x * e.y, 1.0, hot.a));
}
#endif
`;

function patch(name, find, replace) {
  const src = chunk[name];
  if (!src || !src.includes(find)) throw new Error(`render: three chunk ${name} changed, cannot patch "${find.slice(0, 40)}"`);
  chunk[name] = src.replace(find, () => replace);
}

// Every built-in surface shader includes the fog declarations, so the shared code travels with them.
chunk.fog_pars_fragment += '\n#include <cw_scene>\n';
chunk.shadowmap_pars_fragment += lit;

// The first directional light is the sun; its shadow comes from the screen buffer.
{
  const src = chunk.lights_fragment_begin;
  const m = src.match(/getShadow\( directionalShadowMap\[ i \][^;]*?vDirectionalShadowCoord\[ i \] \)/);
  if (!m) throw new Error('render: three light chunk changed');
  const line = src.split('\n').find((l) => l.includes(m[0]));
  chunk.lights_fragment_begin = src.replace(line, () => `
    #if UNROLLED_LOOP_INDEX == 0
      directLight.color *= receiveShadow ? cwSunVisibility( geometryPosition ) : 1.0;
    #else
${line}
    #endif`);
}

// A light that does not reach this pixel, or is switched off, should not cost a full shading evaluation.
{
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const src = chunk.lights_fragment_begin, at = src.indexOf(call, src.indexOf('getPointLightInfo( pointLight'));
  if (at < 0) throw new Error('render: three point light loop changed');
  let out = `${src.slice(0, at)}if ( directLight.visible ) { directLight.color *= cwGap( cwAo, dot( geometryNormal, directLight.direction ) ); ${call} }${src.slice(at + call.length)}`;
  const sun = out.indexOf(call, out.indexOf('getDirectionalLightInfo( directionalLight'));
  out = `${out.slice(0, sun)}if ( directLight.color.r > 0.0 ) { directLight.color *= cwCorner( cwAo ); ${call} }${out.slice(sun + call.length)}`;
  chunk.lights_fragment_begin = out;
}

// Lamps come from one block for all programs; see lamps.js.
patch('lights_pars_begin', 'uniform PointLight pointLights[ NUM_POINT_LIGHTS ];', LAMP_BLOCK);
patch('lights_fragment_begin', 'pointLight = pointLights[ i ];', 'pointLight = PointLight( cwLampAt[ i ].xyz, cwLampCol[ i ].rgb, cwLampAt[ i ].w, cwLampCol[ i ].w );');

// three writes out one copy of the shading code per lamp. Ours cast no shadows, so a real loop gives the same light and
// compiles in less than half the time.
{
  const src = chunk.lights_fragment_begin, from = src.indexOf('#if ( NUM_POINT_LIGHTS > 0 )'), to = src.indexOf('#if ( NUM_SPOT_LIGHTS > 0 )');
  const loop = src.slice(from, to).replace(/#pragma unroll_loop_(start|end)/g, '').replace(/#if defined\( USE_SHADOWMAP \) && \( UNROLLED_LOOP_INDEX[^]*?#endif/, '');
  if (from < 0 || to < 0 || loop.includes('UNROLLED_LOOP_INDEX')) throw new Error('render: three point light loop changed');
  chunk.lights_fragment_begin = src.slice(0, from) + loop + src.slice(to);
}
patch('lights_fragment_begin', '#if ( NUM_POINT_LIGHTS > 0 )', '#if 1');
patch('lights_fragment_begin', 'i < NUM_POINT_LIGHTS', 'i < int( cwLampCount.x )');
patch('lights_pars_begin', '#if NUM_POINT_LIGHTS > 0', '#if 1');

// Read once here; every light below and the ambient term further down use it.
patch('lights_fragment_begin', 'vec3 geometryPosition = - vViewPosition;', `vec3 geometryPosition = - vViewPosition;
float cwAo = cwAmbient( geometryPosition );`);

// Reflections replace the environment only where the march found something.
patch('lights_fragment_maps', 'radiance += iblRadiance;', `
  #if defined( STANDARD )
    iblRadiance *= cwFloorEnv( geometryNormal, geometryViewDir );
  #endif
  #if defined( STANDARD ) && defined( OPAQUE ) && defined( ENVMAP_TYPE_PMREM )
    #ifndef USE_CLEARCOAT
      vec4 cwHit = cwReflect( geometryPosition, geometryNormal, geometryViewDir, material.roughness );
      iblRadiance = mix( iblRadiance, cwHit.rgb, cwHit.a );
    #endif
  #endif
  radiance += iblRadiance;`);
patch('lights_fragment_maps',
  'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );', `
    vec3 cwCoat = getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
    #if defined( STANDARD ) && defined( OPAQUE )
      vec4 cwHit = cwReflect( geometryPosition, geometryClearcoatNormal, geometryViewDir, material.clearcoatRoughness );
      cwCoat = mix( cwCoat, cwHit.rgb, cwHit.a );
    #endif
    clearcoatRadiance += cwCoat;`);

// Screen AO joins any baked AO map and only darkens indirect light.
chunk.aomap_fragment = /* glsl */`
float ambientOcclusion = 1.0;
#ifdef USE_AOMAP
  ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
#endif
#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) || defined( TOON )
  ambientOcclusion = min( ambientOcclusion, cwAo ) * mix( 1.0, max( ambientOcclusion, cwAo ), 0.4 );
#endif
#if defined( STANDARD )
  reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion( ambientOcclusion, material.diffuseContribution );
  float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
  float specularOcclusion = computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
  reflectedLight.indirectSpecular *= computeMultiBounceOcclusion( specularOcclusion, material.specularColorBlended );
  reflectedLight.indirectSpecular += cwTopRim( geometryPosition, geometryNormal, geometryViewDir, ambientOcclusion );
  #if defined( USE_CLEARCOAT )
    clearcoatSpecularIndirect *= computeSpecularOcclusion( saturate( dot( geometryClearcoatNormal, geometryViewDir ) ), ambientOcclusion, material.clearcoatRoughness );
  #endif
  #if defined( USE_SHEEN )
    sheenSpecularIndirect *= ambientOcclusion;
  #endif
#elif defined( LAMBERT ) || defined( PHONG ) || defined( TOON ) || defined( USE_AOMAP )
  reflectedLight.indirectDiffuse *= ambientOcclusion;
#endif
`;

// Normal-map detail smaller than a pixel becomes roughness, which stops wet surfaces from sparkling.
chunk.lights_physical_fragment += /* glsl */`
{
  vec3 cwDx = dFdx( normal ), cwDy = dFdy( normal );
  float cwA = pow2( material.roughness );
  cwA = sqrt( pow2( cwA ) + min( 0.35 * ( dot( cwDx, cwDx ) + dot( cwDy, cwDy ) ), 0.16 ) );
  material.roughness = clamp( sqrt( cwA ), 0.045, 1.0 );
}
`;

// A single NaN or infinity would spread through bloom and the temporal history, so clamp at the source.
patch('opaque_fragment', 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `
if ( any( isnan( outgoingLight ) ) ) outgoingLight = vec3( 0.0 );
gl_FragColor = vec4( clamp( outgoingLight, vec3( 0.0 ), vec3( 200.0 ) ), diffuseColor.a );`);

// Opaque surfaces are fogged in screen space; transparent ones fog themselves at their own depth.
chunk.fog_fragment += /* glsl */`
#ifndef OPAQUE
  if ( cwOn > 0.5 ) {
    vec3 cwWp = ( cwInvView * vec4( cwViewPos( gl_FragCoord ), 1.0 ) ).xyz;
    gl_FragColor.rgb = cwApplyFog( gl_FragColor.rgb, cwWp, 1.0, cwAdditive );
  }
#endif
`;

/**
 * Hands the shared uniforms to every material. three calls material.onBeforeCompile for each new program; wrapping
 * the property keeps other systems' hooks working, including hooks that call the previous one.
 */
const USER = Symbol('cwHook');
const SOURCE = Symbol('cwSource');

function share(material, shader) {
  Object.assign(shader.uniforms, U);
  if (!shader.uniforms.cwAdditive) shader.uniforms.cwAdditive = { value: 0 };
  if (material) shader.uniforms.cwAdditive.value = material.blending === THREE.AdditiveBlending ? 1 : 0;
}
function plain(shader) { share(this, shader); }
plain[SOURCE] = '';

const accessor = {
  configurable: true,
  enumerable: true,
  get() { return this[USER] || plain; },
  set(fn) {
    if (typeof fn !== 'function') { this[USER] = undefined; return; }
    // Other systems test Object.hasOwn(material, 'onBeforeCompile') before chaining, so it must be an own property.
    if (!Object.hasOwn(this, 'onBeforeCompile')) Object.defineProperty(this, 'onBeforeCompile', accessor);
    const wrapped = function hook(shader, renderer) {
      fn.call(this, shader, renderer);
      share(this, shader);
    };
    wrapped[SOURCE] = fn[SOURCE] || fn.toString();
    this[USER] = wrapped;
  },
};
Object.defineProperty(THREE.Material.prototype, 'onBeforeCompile', { ...accessor, enumerable: false });
THREE.Material.prototype.customProgramCacheKey = function key() { return this.onBeforeCompile[SOURCE]; };
