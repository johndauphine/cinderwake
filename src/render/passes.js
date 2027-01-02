/** Full-screen passes. Each export is a ShaderMaterial factory; index.js owns the targets and the order. */
import * as THREE from 'three';
import { SKY_DEPTH } from './shared.js';
import { SHADOW_DEPTH } from './sun.js';

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const LIGHTS = 6; // furnace volumes marched at once

export function pass(fragmentShader, uniforms = {}, defines = {}, extra = {}) {
  const u = {};
  for (const k in uniforms) u[k] = { value: uniforms[k] };
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader, uniforms: u, defines,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...extra,
  });
}

const GEO = /* glsl */`
#include <cw_scene>
uniform sampler2D tDepth, tPre;
uniform vec2 uNF;
varying vec2 vUv;
float lin(float z) { return uNF.x * uNF.y / max(uNF.y - z * (uNF.y - uNF.x), 1e-6); }
vec3 vpos(vec2 uv, float d) {
  return vec3((uv * 2.0 - 1.0 + vec2(cwProj[2][0], cwProj[2][1])) * d / vec2(cwProj[0][0], cwProj[1][1]), -d);
}
vec3 unoct(vec2 e) {
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-n.z, 0.0);
  n.xy += vec2(n.x >= 0.0 ? -t : t, n.y >= 0.0 ? -t : t);
  return n / max(length(n), 1e-5);
}
`;

/** Half-size horizon-based ambient occlusion with the cosine-weighted arc integral. */
export const ao = (slices, steps) => pass(/* glsl */`
${GEO}
void main() {
  ivec2 px = min(ivec2(gl_FragCoord.xy) * 2, ivec2(cwRes.xy) - 1);
  float z = texelFetch(tDepth, px, 0).r;
  if (z >= 1.0) { gl_FragColor = vec4(1.0, ${SKY_DEPTH}.0, 0.0, 1.0); return; }
  float d = lin(z);
  vec2 uv = (vec2(px) + 0.5) * cwRes.zw;
  vec3 P = vpos(uv, d) * 0.998, V = normalize(-P), N = unoct(texelFetch(tPre, px, 0).rg);
  // A near floor should pick up tread contact, not a projected silhouette
  // of the entire leg. Keep the broad radius for distant masonry.
  float up = (mat3(cwInvView) * N).y;
  float floorWeight = smoothstep(0.76, 0.98, up) * (1.0 - smoothstep(4.8, 11.0, d));
  float R = mix(1.9, 1.14, floorWeight);
  float rp = min(R * cwProj[1][1] * 0.5 * cwRes.y / d, 0.2 * cwRes.y);
  float vis = 0.0;
  float n1 = cwBlue(gl_FragCoord.xy, 0.0), n2 = cwBlue(gl_FragCoord.xy, 1.0);
  for (int s = 0; s < SLICES; s++) {
    float phi = (float(s) + n1) * 3.14159265 / float(SLICES);
    vec2 om = vec2(cos(phi), sin(phi));
    vec3 D = vec3(om, 0.0), oD = D - dot(D, V) * V;
    vec3 ax = cross(D, V); ax /= max(length(ax), 1e-4);
    vec3 pN = N - ax * dot(N, ax);
    float pl = max(length(pN), 1e-4), cn = clamp(dot(pN, V) / pl, -1.0, 1.0);
    float n = (dot(oD, pN) >= 0.0 ? 1.0 : -1.0) * acos(cn);
    vec2 low = vec2(cos(n + 1.5707963), cos(n - 1.5707963)), h = low;
    for (int j = 0; j < STEPS; j++) {
      float t = (float(j) + n2) / float(STEPS);
      vec2 o = om * (t * t * rp + 1.6) * cwRes.zw;
      for (int k = 0; k < 2; k++) {
        vec2 suv = uv + (k == 0 ? o : -o);
        if (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) continue;
        vec3 dv = vpos(suv, lin(textureLod(tDepth, suv, 0.0).r)) - P;
        float l = max(length(dv), 1e-4), w = clamp(1.6 - 1.6 * l / R, 0.0, 1.0);
        float c = dot(dv, V) / l;
        if (k == 0) h.x = max(h.x, mix(low.x, c, w)); else h.y = max(h.y, mix(low.y, c, w));
      }
    }
    float h0 = -acos(clamp(h.y, -1.0, 1.0)), h1 = acos(clamp(h.x, -1.0, 1.0)), sn = sin(n);
    vis += pl * 0.25 * ((cn + 2.0 * h0 * sn - cos(2.0 * h0 - n)) + (cn + 2.0 * h1 * sn - cos(2.0 * h1 - n)));
  }
  vis = clamp(vis / float(SLICES), 0.0, 1.0);
  gl_FragColor = vec4(pow(vis, 1.7 + 0.18 * floorWeight), d, 0.0, 1.0);
}`, { tDepth: null, tPre: null, uNF: new THREE.Vector2() }, { SLICES: slices, STEPS: steps });

/** Full size: denoised AO, filtered sun shadow with contact shadows, and linear depth, in one texture. */
export const screen = ({ taps, slices, contact }) => pass(/* glsl */`
${GEO}
uniform sampler2D tAo;
uniform vec3 uSunV;

float tap(vec2 uv, float z) { return textureGrad(cwSunAtlas, vec3(uv, z), vec2(0.0), vec2(0.0)); }

float sunShadow(vec3 wp, vec3 n, float nl) {
  float dither = cwBlue(gl_FragCoord.xy, 2.0), phi = cwBlue(gl_FragCoord.xy, 3.0) * 6.2831853;
  int c = -1; vec3 s = vec3(0.0); float texel = 0.0, size = 0.0;
  for (int i = 0; i < 2; i++) {
    texel = i == 0 ? cwSunTexel.x : cwSunTexel.y;
    size = texel / cwSunTexel.w;
    vec3 off = wp + n * texel * (1.1 + 2.2 * (1.0 - clamp(nl, 0.0, 1.0)));
    s = (cwSunMat[i] * vec4(off, 1.0)).xyz;
    vec2 e = abs(vec2(s.x * 2.0 - float(i), s.y) * 2.0 - 1.0);
    // The seam between cascades is dithered; the temporal pass turns that into a smooth blend.
    if (max(e.x, e.y) < 0.965 - 0.10 * dither) { c = i; break; }
  }
  if (c < 0) return 1.0;
  float m = 1.0 / ${SHADOW_DEPTH}.0, z = s.z - (0.006 + texel * 0.6) * m;
  vec2 k = vec2(0.5, 1.0) / size;
  // Comparisons at three depths estimate how far away the blocker is, which sets the penumbra width.
  float pen = texel * 1.4;
  #ifdef SOFT
  vec3 o = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    vec2 p = s.xy + cwVogel(i, 5.0, phi) * 0.32 * k;
    o += 1.0 - vec3(tap(p, z), tap(p, z - 1.2 * m), tap(p, z - 5.0 * m));
  }
  float far = o.x > 0.01 ? (o.y * 0.45 + o.z * 0.55) / o.x : 0.0;
  pen = max(mix(0.014, 0.15, far * far), texel * 1.2);
  #endif
  float lit = 0.0;
  for (int i = 0; i < TAPS; i++) lit += tap(s.xy + cwVogel(i, float(TAPS), phi) * pen * k, z);
  return lit / float(TAPS);
}

float contact(vec3 P, vec3 N, float d) {
  float len = clamp(d * 0.05, 0.14, 0.7), j = cwBlue(gl_FragCoord.xy, 4.0);
  vec3 o = P + N * (0.004 + 0.0022 * d);
  for (int i = 0; i < 10; i++) {
    float t = (float(i) + j) * 0.1; t *= t;
    vec3 q = o + uSunV * len * t;
    vec4 c = cwProj * vec4(q, 1.0);
    vec2 uv = c.xy / max(c.w, 1e-3) * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    float gap = -q.z - lin(textureLod(tDepth, uv, 0.0).r);
    if (gap > 0.0015 * d + 0.002 && gap < 0.09 + 0.012 * d) return 0.0;
  }
  return 1.0;
}

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  float z = texelFetch(tDepth, px, 0).r;
  if (z >= 1.0) { gl_FragColor = vec4(1.0, 1.0, ${SKY_DEPTH}.0, 1.0); return; }
  float d = lin(z);
  vec3 P = vpos(vUv, d), N = unoct(texelFetch(tPre, px, 0).rg);

  ivec2 hp = px / 2 - 1 + (px & 1), hs = textureSize(tAo, 0) - 1;
  float sum = 1.0, wsum = 1.0;
  #ifdef AO
  sum = wsum = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 a = texelFetch(tAo, clamp(hp + ivec2(x, y) - 1, ivec2(0), hs), 0).rg;
    float w = exp(-abs(a.g - d) / (0.02 + 0.012 * d)) + 1e-4;
    sum += a.r * w; wsum += w;
  }
  #endif

  float nl = dot(N, uSunV), sun = 0.0;
  if (nl > -0.25) {
    vec3 wp = (cwInvView * vec4(P, 1.0)).xyz, wn = mat3(cwInvView) * N;
    sun = sunShadow(wp, wn, nl);
    #ifdef CONTACT
    if (sun > 0.01 && nl > 0.02 && d < 40.0) sun *= mix(contact(P, N, d), 1.0, smoothstep(26.0, 40.0, d));
    #endif
  }
  gl_FragColor = vec4(sum / wsum, sun, d, 1.0);
}`, { tDepth: null, tPre: null, tAo: null, uNF: new THREE.Vector2(), uSunV: new THREE.Vector3() },
  { TAPS: taps, ...(taps > 4 && { SOFT: 1 }), ...(slices && { AO: 1 }), ...(contact && { CONTACT: 1 }) });

/** Raymarched haze at 1/scale size: shadowed sun, sky fill and unshadowed furnace volumes. a = light kept. */
export const volume = (steps, scale) => pass(/* glsl */`
precision highp sampler3D;
#include <cw_scene>
uniform sampler2D tHist;
uniform sampler3D tHaze;
uniform vec4 uL[${LIGHTS}];
uniform vec3 uC[${LIGHTS}];
uniform float uKeep; uniform vec2 uJitUv;
varying vec2 vUv;
void main() {
  ivec2 px = min(ivec2(gl_FragCoord.xy) * SCALE, ivec2(cwRes.xy) - 1);
  float d = texelFetch(cwScreen, px, 0).b;
  vec2 uv = (vec2(px) + 0.5) * cwRes.zw;
  vec4 far = cwInvProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 vd = far.xyz / (abs(far.w) < 1e-7 ? 1e-7 : far.w);
  vd /= max(-vd.z, 1e-5);
  float slope = length(vd), dist = d * slope;
  vec3 rd = normalize(mat3(cwInvView) * vd), ro = cameraPosition;
  float end = min(dist, cwFog.w), j = cwBlue(gl_FragCoord.xy, 5.0);
  float mu = dot(rd, cwSunDir);
  // A narrow lobe keeps the glow close to the sun. A broad one would lay a flat sheet over half the view.
  vec3 sun = cwSunCol * (cwPhase(mu, 0.74) * 0.085 + cwPhase(mu, 0.35) * 0.030);
  // Each step looks up the shadow a little to one side of the ray, round in a spiral, so shafts get soft edges. The
  // offsets are the same for every pixel: neighbours then read neighbouring shadow texels, which is what keeps it cheap.
  vec3 side = normalize(cross(cwSunDir, vec3(0.0, 1.0, 0.0))), rise = cross(side, cwSunDir);
  vec2 o = vec2(0.45, 0.0);
  vec3 sum = vec3(0.0); float T = 1.0, t = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float a = (float(i) + 1.0) / float(STEPS), t1 = end * a * (0.35 + 0.65 * a), ds = t1 - t;
    vec3 p = ro + rd * (t + ds * j);
    float n = textureLod(tHaze, p * vec3(0.071, 0.11, 0.071) + vec3(cwTime * 0.011, -cwTime * 0.006, cwTime * 0.016), 0.0).r;
    float s = cwFog.x * exp(clamp(-(p.y - cwFog.z) * cwFog.y, -6.0, 2.0)) * cwFogLow(p.y) * (0.15 + 3.4 * n * n);
    float k = exp(-s * ds);
    // Light scattered more than once still reaches shaded haze, so a shaft's shadow is dim, never empty.
    float open = mix(0.10, 1.0, cwSunAt(p + (side * o.x + rise * o.y) * (0.3 + a)));
    o = mat2(-0.737, 0.675, -0.675, -0.737) * o;
    sum += T * (1.0 - k) * (cwFogCol + sun * open);
    T *= k; t = t1;
  }
  vec4 beyond = cwFogAnalytic(ro, rd, end, min(dist, 170.0));
  sum += beyond.rgb * T; T *= beyond.a;

  for (int i = 0; i < ${LIGHTS}; i++) {
    if (uL[i].w <= 0.0) continue;
    vec3 l = uL[i].xyz - ro;
    float tc = dot(l, rd), D = sqrt(max(dot(l, l) - tc * tc, 0.09));
    float w = clamp(1.0 - D / uL[i].w, 0.0, 1.0);
    if (w <= 0.0) continue;
    float reach = (atan((dist - tc) / D) + atan(tc / D)) / D;
    sum += uC[i] * w * w * max(reach, 0.0) * cwFog.x * 0.9;
  }
  vec4 now = vec4(clamp(sum, vec3(0.0), vec3(60.0)), clamp(T, 0.0, 1.0));

  // Reproject at the depth where most of the haze lies, and drop history from a different depth.
  vec3 wp = ro + rd * min(dist, 30.0);
  vec4 pc = cwPrevVP * vec4(wp, 1.0);
  vec2 puv = pc.xy / max(pc.w, 1e-3) * 0.5 + 0.5;
  // Offset from this texel's own centre, so a still camera reads back exactly the same texel.
  puv = vUv + (puv - (uv - uJitUv));
  float keep = (pc.w > 0.05 && puv.x > 0.0 && puv.y > 0.0 && puv.x < 1.0 && puv.y < 1.0) ? uKeep : 0.0;
  if (keep > 0.0) {
    vec4 h = textureLod(tHist, puv, 0.0);
    if (!any(isnan(h)) && !any(isinf(h))) {
      float moved = length((puv - vUv) * cwRes.xy);
      // How much light the haze lets through tells near from far. Without this test a figure that stays put on screen
      // while the view turns wears the bright haze of whatever was behind it a moment ago.
      float other = smoothstep(0.03, 0.12, abs(h.a - now.a) / max(max(h.a, now.a), 0.05));
      now = mix(now, h, keep * (1.0 - 0.35 * smoothstep(2.0, 40.0, moved)) * (1.0 - other));
    }
  }
  gl_FragColor = now;
}`, { tHist: null, tHaze: null, uKeep: 0.9, uJitUv: new THREE.Vector2(),
  uL: Array.from({ length: LIGHTS }, () => new THREE.Vector4()), uC: Array.from({ length: LIGHTS }, () => new THREE.Vector3()),
}, { STEPS: steps, SCALE: scale });

/** Drawn inside the main scene, after opaque surfaces and before the first transparent one. */
export const fogQuad = (scale) => pass(/* glsl */`
#include <cw_scene>
uniform sampler2D tVol;
void main() {
  float d = cwSceneDepth(gl_FragCoord.xy);
  vec2 h = gl_FragCoord.xy / float(SCALE) - 0.5;
  ivec2 b = ivec2(floor(h)), hs = textureSize(tVol, 0) - 1; vec2 f = fract(h);
  vec4 sum = vec4(0.0); float ws = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1), p = clamp(b + o, ivec2(0), hs);
    float pd = texelFetch(cwScreen, min(p * SCALE, ivec2(cwRes.xy) - 1), 0).b;
    float w = (o.x == 0 ? 1.0 - f.x : f.x) * (o.y == 0 ? 1.0 - f.y : f.y);
    w = (w + 0.02) / (0.02 + abs(pd - d) / max(d, 0.1));
    sum += texelFetch(tVol, p, 0) * w; ws += w;
  }
  gl_FragColor = sum / max(ws, 1e-5);
}`, { tVol: null }, { SCALE: scale }, {
  transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
});

/**
 * Temporal anti-aliasing. The history's alpha holds how many frames a pixel has gathered (0..7, whole part) and its
 * depth (log scale, fraction). Ground that a moving figure has just uncovered starts again from a soft average and
 * then counts every frame alike, so it settles in a few frames instead of trailing ghosts and raw steps.
 */
export const taa = () => pass(/* glsl */`
#include <cw_scene>
uniform sampler2D tNow, tHist, tPre;
uniform vec2 uJit; uniform float uReset; uniform mat4 uInvVP;
varying vec2 vUv;
vec3 enc(vec3 c) { c = clamp(c, vec3(0.0), vec3(200.0)); c /= 1.0 + max(c.r, max(c.g, c.b));
  return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 dec(vec3 y) { vec3 c = max(vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z), vec3(0.0));
  return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.004); }
vec3 fetchHist(vec2 uv) {
  vec2 p = uv * cwRes.xy, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
  vec2 t0 = (c - 1.0) * cwRes.zw, t3 = (c + 2.0) * cwRes.zw, t12 = (c + w2 / w12) * cwRes.zw;
  vec4 s = vec4(textureLod(tHist, vec2(t12.x, t0.y), 0.0).rgb, 1.0) * w12.x * w0.y
    + vec4(textureLod(tHist, vec2(t0.x, t12.y), 0.0).rgb, 1.0) * w0.x * w12.y
    + vec4(textureLod(tHist, t12, 0.0).rgb, 1.0) * w12.x * w12.y
    + vec4(textureLod(tHist, vec2(t3.x, t12.y), 0.0).rgb, 1.0) * w3.x * w12.y
    + vec4(textureLod(tHist, vec2(t12.x, t3.y), 0.0).rgb, 1.0) * w12.x * w3.y;
  return s.rgb / max(s.a, 1e-3);
}
float note(float age, float d) { return age + clamp(log2(1.0 + d) / 14.0, 0.0, 0.96); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy), mx = ivec2(cwRes.xy) - 1, near = px;
  float nd = 1e9;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0), sum = vec3(0.0), wide = vec3(0.0); float ws = 0.0, ww = 0.0;
  vec3 lo = vec3(9.0), hi = vec3(-9.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(px + ivec2(x, y), ivec2(0), mx);
    vec3 c = enc(texelFetch(tNow, q, 0).rgb);
    float d = texelFetch(cwScreen, q, 0).b;
    if (d < nd) { nd = d; near = q; }
    m1 += c; m2 += c * c; lo = min(lo, c); hi = max(hi, c);
    vec2 o = vec2(x, y) + uJit; float w = exp(-2.1 * dot(o, o));
    sum += c * w; ws += w;
    w = exp(-0.7 * dot(o, o)); wide += c * w; ww += w;
  }
  vec3 cur = sum / ws;
  vec2 vel;
  if (nd > 5000.0) {
    vec4 far = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec4 pc = cwPrevVP * vec4(far.xyz / far.w, 1.0);
    vel = vUv - (pc.xy / max(pc.w, 1e-3) * 0.5 + 0.5);
  } else vel = texelFetch(tPre, near, 0).ba;
  vec2 huv = vUv - vel;
  if (uReset > 0.5 || huv.x < 0.0 || huv.y < 0.0 || huv.x > 1.0 || huv.y > 1.0) {
    gl_FragColor = vec4(dec(cur), note(0.0, nd)); return;
  }
  vec3 hraw = fetchHist(huv);
  if (any(isnan(hraw)) || any(isinf(hraw))) { gl_FragColor = vec4(dec(cur), note(0.0, nd)); return; }
  vec3 h = enc(hraw), mean = m1 / 9.0, dev = sqrt(max(m2 / 9.0 - mean * mean, vec3(0.0)));
  float speed = length(vel * cwRes.xy);
  float g = mix(1.35, 0.9, clamp(speed * 0.1, 0.0, 1.0));
  vec3 a = max(mean - g * dev, lo), b = min(mean + g * dev, hi);
  vec3 half_ = max((b - a) * 0.5, vec3(1e-4)), mid = (a + b) * 0.5, off = h - mid;
  float over = max(abs(off.x) / half_.x, max(abs(off.y) / half_.y, abs(off.z) / half_.z));
  if (over > 1.0) h = mid + off / over;
  float k = mix(0.055, 0.14, clamp(speed * 0.06, 0.0, 1.0));
  k = clamp(k + 0.16 * clamp(over * 0.5 - 1.0, 0.0, 1.0), 0.0, 0.3);
  float last = texelFetch(tHist, clamp(ivec2(huv * cwRes.xy), ivec2(0), mx), 0).a, age = min(floor(last), 7.0);
  float was = exp2(fract(last) * 14.0) - 1.0;
  if (over > 1.0 && was < nd * 0.85 - 0.3) { age = 0.0; cur = wide / ww; }
  if (age < 7.0) k = max(k, 1.0 / (age + 1.0));
  gl_FragColor = vec4(clamp(dec(mix(h, cur, k)), vec3(0.0), vec3(200.0)), note(min(age + 1.0, 7.0), nd));
}`, { tNow: null, tHist: null, tPre: null, uJit: new THREE.Vector2(), uReset: 1, uInvVP: new THREE.Matrix4() });

/** 13-tap downsample. The first step weights by brightness so single hot pixels cannot flicker in the bloom. */
export const down = () => pass(/* glsl */`
uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst;
varying vec2 vUv;
vec3 s(float x, float y) {
  vec3 c = textureLod(tSrc, vUv + vec2(x, y) * uPx, 0.0).rgb;
  return any(isnan(c)) ? vec3(0.0) : clamp(c, vec3(0.0), vec3(200.0));
}
vec3 box(vec3 a, vec3 b, vec3 c, vec3 d, inout float w) {
  vec3 m = (a + b + c + d) * 0.25;
  float k = uFirst > 0.5 ? 1.0 / (1.0 + dot(m, vec3(0.2126, 0.7152, 0.0722)) * 0.35) : 1.0;
  w = k; return m * k;
}
void main() {
  vec3 e = s(0., 0.), n = s(0., 2.), so = s(0., -2.), we = s(-2., 0.), ea = s(2., 0.);
  float w0, w1, w2, w3, w4;
  vec3 c = box(s(-1., 1.), s(1., 1.), s(-1., -1.), s(1., -1.), w0) * 0.5;
  c += box(s(-2., 2.), n, we, e, w1) * 0.125 + box(n, s(2., 2.), e, ea, w2) * 0.125;
  c += box(we, e, s(-2., -2.), so, w3) * 0.125 + box(e, ea, so, s(2., -2.), w4) * 0.125;
  gl_FragColor = vec4(c / (w0 * 0.5 + (w1 + w2 + w3 + w4) * 0.125), 1.0);
}`, { tSrc: null, uPx: new THREE.Vector2(), uFirst: 0 });

/** Tent upsample. The weights sum to one at every level, so bloom spreads light without adding any. */
export const up = () => pass(/* glsl */`
uniform sampler2D tSrc, tBase; uniform vec2 uPx; uniform float uMix;
varying vec2 vUv;
void main() {
  vec3 c = textureLod(tSrc, vUv, 0.0).rgb * 4.0; vec2 p = uPx;
  c += (textureLod(tSrc, vUv + vec2(p.x, 0.), 0.0).rgb + textureLod(tSrc, vUv - vec2(p.x, 0.), 0.0).rgb
    + textureLod(tSrc, vUv + vec2(0., p.y), 0.0).rgb + textureLod(tSrc, vUv - vec2(0., p.y), 0.0).rgb) * 2.0;
  c += textureLod(tSrc, vUv + p, 0.0).rgb + textureLod(tSrc, vUv - p, 0.0).rgb
    + textureLod(tSrc, vUv + vec2(p.x, -p.y), 0.0).rgb + textureLod(tSrc, vUv + vec2(-p.x, p.y), 0.0).rgb;
  gl_FragColor = vec4(mix(textureLod(tBase, vUv, 0.0).rgb, c / 16.0, uMix), 1.0);
}`, { tSrc: null, tBase: null, uPx: new THREE.Vector2(), uMix: 0.6 });

/** One pixel that remembers exposure (r) and focus distance (g). */
export const meter = () => pass(/* glsl */`
#include <cw_scene>
uniform sampler2D tSmall, tLast; uniform float uRate, uFocusRate, uReset;
void main() {
  float sum = 0.0, ws = 0.0;
  for (int y = 0; y < 5; y++) for (int x = 0; x < 7; x++) {
    vec2 uv = (vec2(x, y) + 0.5) / vec2(7.0, 5.0), c = uv - 0.5;
    float w = exp(-3.0 * dot(c, c));
    vec3 s = textureLod(tSmall, uv, 0.0).rgb;
    float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
    if (!(l >= 0.0)) l = 0.18;
    sum += log2(clamp(l, 0.003, 30.0)) * w; ws += w;
  }
  float d = 1e4;
  for (int i = 0; i < 9; i++) {
    vec2 o = cwVogel(i, 9.0, 0.0) * 0.03 * vec2(cwRes.y * cwRes.z, 1.0);
    float s = textureLod(cwScreen, vec2(0.5) + o, 0.0).b;
    if (s > 2.6) d = min(d, s); // never focus on the hero or the weapon in hand
  }
  vec2 now = vec2(sum / max(ws, 1e-4), log2(clamp(d, 0.5, 120.0)));
  vec2 last = texelFetch(tLast, ivec2(0), 0).rg;
  if (uReset > 0.5 || any(isnan(last)) || any(isinf(last))) last = now;
  gl_FragColor = vec4(mix(last, now, vec2(uRate, uFocusRate)), 0.0, 1.0);
}`, { tSmall: null, tLast: null, uRate: 0, uFocusRate: 0, uReset: 1 });

/**
 * Aim depth of field: a gentle gather that never pulls sharp foreground into the blur. The near limit is in metres,
 * not a share of the focus distance: the weapon sits 1.8 to 2.5 m from the aiming lens and stays sharp from
 * stock to muzzle, while a shoulder closer than 1.7 m softens by at most 2.5 pixels at 1080p.
 */
export const dof = () => pass(/* glsl */`
#include <cw_scene>
uniform sampler2D tSrc, tMeter, tLit; uniform float uAmount;
varying vec2 vUv;
float coc(float d, float f) {
  float px = cwRes.y / 1080.0, far = smoothstep(1.7, 5.5, d / (f + 2.0)) * 6.0, near = (1.0 - smoothstep(1.1, 1.7, d)) * 2.5;
  return max(far, near) * px * uAmount;
}
void main() {
  float f = exp2(clamp(texelFetch(tMeter, ivec2(0), 0).g, -1.0, 7.0)), d = cwSceneDepth(gl_FragCoord.xy);
  float r = coc(d, f), big = max(r, 5.0 * uAmount * cwRes.y / 1080.0);
  // The depth buffer sees the opaque surface behind a plume. Only blur the portion
  // transmitted by the particles, so the same flame stays in focus as it crosses the sky.
  vec3 sharp = textureLod(tSrc, vUv, 0.0).rgb;
  float transmission = smoothstep(0.35, 0.99, textureLod(tLit, vUv, 0.0).a);
  vec3 c = sharp; float w = 1.0;
  for (int i = 0; i < 22; i++) {
    vec2 o = cwVogel(i, 22.0, 0.0) * big, uv = vUv + o * cwRes.zw;
    float sd = textureLod(cwScreen, uv, 0.0).b, sr = coc(sd, f);
    if (sd > d) sr = min(sr, r);
    float k = clamp(sr - length(o) + 1.0, 0.0, 1.0) * smoothstep(0.5, 1.5, sr);
    c += textureLod(tSrc, uv, 0.0).rgb * k; w += k;
  }
  gl_FragColor = vec4(mix(sharp, c / w, transmission), 1.0);
}`, { tSrc: null, tMeter: null, tLit: null, uAmount: 0 });

// Let transparent fire light up wet ground without copying pale steam into the reflections.
// Test the light added over the opaque scene, so a grey wall behind steam stays unaltered.
export const reflection = () => pass(/* glsl */`
uniform sampler2D tOpaque, tLit;
varying vec2 vUv;
void main() {
  vec3 base = textureLod(tOpaque, vUv, 0.0).rgb;
  vec3 added = max(textureLod(tLit, vUv, 0.0).rgb - base, vec3(0.0));
  float warmth = (added.r - added.b) / max(added.r, 0.01);
  float fire = smoothstep(0.33, 0.67, warmth) * smoothstep(0.13, 0.85, added.r);
  // The mip chain also carries hot coverage. Steam and smoke stay out.
  gl_FragColor = vec4(base + fire * added, fire);
}`, { tOpaque: null, tLit: null });

/** Plain copy, used to carry the picture over to targets of another size. */
export const copy = () => pass('uniform sampler2D tSrc; varying vec2 vUv; void main() { gl_FragColor = textureLod(tSrc, vUv, 0.0); }', { tSrc: null });

/**
 * Motion blur along the prepass velocity, plus a radial push for explosions. The player's own body and gun get none:
 * she is always close and in focus, and any blur turns a swinging boot into a smear. uHero is her feet, in world space.
 */
export const motion = () => pass(/* glsl */`
#include <cw_scene>
uniform sampler2D tSrc, tPre; uniform mat4 uInvVP; uniform float uShutter; uniform float uRadial; uniform vec4 uHero;
varying vec2 vUv;
void main() {
  float d = cwSceneDepth(gl_FragCoord.xy); vec2 v;
  if (d > 5000.0) {
    vec4 far = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec4 pc = cwPrevVP * vec4(far.xyz / far.w, 1.0);
    v = vUv - (pc.xy / max(pc.w, 1e-3) * 0.5 + 0.5);
  } else v = texelFetch(tPre, ivec2(gl_FragCoord.xy), 0).ba;
  vec2 c = vUv - 0.5;
  v *= uShutter;
  if (uHero.w > 0.5 && d < 12.0) {
    vec3 ray = (cwInvProj * vec4(c * 2.0, 1.0, 1.0)).xyz;
    vec3 h = (cwInvView * vec4(ray * (d / -ray.z), 1.0)).xyz - uHero.xyz;
    float torso = (1.0 - smoothstep(1.13, 1.53, length(h.xz))) * smoothstep(-0.01, 0.036, h.y);
    v *= 1.0 - torso * (1.0 - smoothstep(2.2, 2.6, h.y));
  }
  v += c * dot(c, c) * uRadial;
  float len = length(v * cwRes.xy), cap = cwRes.y * mix(0.010, 0.023, smoothstep(3.5, 16.0, d));
  vec3 col = textureLod(tSrc, vUv, 0.0).rgb;
  if (len < 0.75) { gl_FragColor = vec4(col, 1.0); return; }
  // A pixel beside something nearer already holds a share of it. Averaging that away would leave a stair-stepped outline.
  vec2 p = gl_FragCoord.xy;
  float by = min(min(cwSceneDepth(p + vec2(1, 0)), cwSceneDepth(p - vec2(1, 0))), min(cwSceneDepth(p + vec2(0, 1)), cwSceneDepth(p - vec2(0, 1))));
  if (by < d - 0.25 - d * 0.1) { gl_FragColor = vec4(col, 1.0); return; }
  if (len > cap) v *= cap / len;
  float j = cwBlue(gl_FragCoord.xy, 7.0) - 0.5, w = 1.0;
  for (int i = 0; i < 9; i++) {
    vec2 uv = vUv + v * ((float(i) + j) / 8.0 - 0.5);
    float sd = textureLod(cwScreen, uv, 0.0).b;
    // A moving limb must not pull the sky forwards, nor leak into its surroundings.
    float gate = 0.053 + 0.034 * d;
    float k = 1.0 - smoothstep(gate, gate * 2.4, abs(sd - d));
    col += textureLod(tSrc, clamp(uv, vec2(0.001), vec2(0.999)), 0.0).rgb * k; w += k;
  }
  gl_FragColor = vec4(col / w, 1.0);
}`, { tSrc: null, tPre: null, uInvVP: new THREE.Matrix4(), uShutter: 0.35, uRadial: 0, uHero: new THREE.Vector4() });

/** Exposure, bloom, sharpening, film curve, grade, vignette, grain, and the sRGB transfer. */
export const final = () => pass(/* glsl */`
#include <cw_scene>
uniform sampler2D tSrc, tBloom, tMeter;
uniform float uExposure, uAuto, uBloom, uSharp, uFringe, uVignette, uGrain, uSat, uContrast, uDesat, uFlash, uLow, uHurt, uVent;
uniform vec4 uCurve; uniform vec3 uShadow, uHigh, uLift;
varying vec2 vUv;
float curve(float x) { x = max(x, 0.0); return pow(x, uCurve.x) / max(pow(x, uCurve.x * uCurve.y) * uCurve.z + uCurve.w, 1e-5); }
vec3 src(vec2 uv) { vec3 c = textureLod(tSrc, uv, 0.0).rgb; return any(isnan(c)) ? vec3(0.0) : c; }
vec3 film(vec3 c) {
  float peak = max(max(c.r, max(c.g, c.b)), 1e-5), t = curve(peak);
  // Hue-preserving path: very bright colours lose saturation on their way to white instead of clipping.
  vec3 ratio = c / peak;
  ratio = mix(ratio, vec3(1.0), smoothstep(0.55, 1.05, t) * uDesat);
  vec3 kept = ratio * t, each = vec3(curve(c.r), curve(c.g), curve(c.b));
  return clamp(mix(kept, each, 0.55), 0.0, 1.0);
}
void main() {
  vec2 c = vUv - 0.5; float asp = cwRes.x * cwRes.w, r2 = dot(c * vec2(min(asp, 1.8) / 1.78, 1.0), c * vec2(min(asp, 1.8) / 1.78, 1.0));
  vec3 m = src(vUv);
  vec3 n = src(vUv + vec2(0.0, cwRes.w)), s = src(vUv - vec2(0.0, cwRes.w));
  vec3 e = src(vUv + vec2(cwRes.z, 0.0)), w = src(vUv - vec2(cwRes.z, 0.0));
  // Sharpen in a compressed range, limited by the local minimum and maximum so edges never ring.
  vec3 tm = m / (1.0 + m), tn = n / (1.0 + n), ts = s / (1.0 + s), te = e / (1.0 + e), tw = w / (1.0 + w);
  vec3 lo = min(tm, min(min(tn, ts), min(te, tw))), hi = max(tm, max(max(tn, ts), max(te, tw)));
  vec3 sh = clamp(tm + (tm * 4.0 - tn - ts - te - tw) * uSharp, lo, hi);
  vec3 col = sh / max(1.0 - sh, 1e-3);
  float fr = (uFringe + uFlash * 0.004 + uHurt * 0.003) * smoothstep(0.10, 0.42, r2);
  if (fr > 1e-5) {
    col.r = mix(col.r, src(vUv - c * fr).r, 0.85);
    col.b = mix(col.b, src(vUv + c * fr).b, 0.85);
  }
  vec3 bl = textureLod(tBloom, vUv, 0.0).rgb;
  col = mix(col, any(isnan(bl)) ? vec3(0.0) : bl, uBloom);
  float metered = exp2(clamp((-3.1 - texelFetch(tMeter, ivec2(0), 0).r) * uAuto, -0.7, 0.8));
  col *= uExposure * metered * (1.0 + uFlash * 0.7);
  col *= 1.0 - uVignette * smoothstep(0.06, 0.52, r2);
  col = film(col);

  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float dark = 1.0 - smoothstep(0.0, 0.30, l), light = smoothstep(0.22, 0.85, l);
  col *= mix(vec3(1.0), uShadow, dark) * mix(vec3(1.0), uHigh, light);
  col = mix(vec3(l), col, uSat * (1.0 - 0.6 * uLow));
  col = 0.18 * pow(max(col, vec3(0.0)) / 0.18, vec3(uContrast));
  col = col * (1.0 - uLift) + uLift;

  float edge = smoothstep(0.13, 0.50, r2);
  float beat = 0.75 + 0.25 * sin(cwTime * 6.5);
  col = mix(col, col * vec3(0.50, 0.13, 0.09) + vec3(0.035, 0.002, 0.001), clamp(edge * (uHurt * 1.1 + uLow * 0.7 * beat), 0.0, 0.88));
  col = mix(col, l * vec3(2.0, 1.12, 0.42) + vec3(0.030, 0.014, 0.002), clamp(uVent * edge * 0.6, 0.0, 0.7));

  col = clamp(col, 0.0, 1.0);
  col = mix(1.055 * pow(col, vec3(0.41666)) - 0.055, col * 12.92, vec3(lessThanEqual(col, vec3(0.0031308))));
  float g = cwBlue(gl_FragCoord.xy, 8.0) + cwBlue(gl_FragCoord.xy, 9.0) - 1.0;
  col += g * (uGrain * (1.0 - 0.6 * l) + 0.6 / 255.0);
  gl_FragColor = vec4(col, 1.0);
}`, {
  tSrc: null, tBloom: null, tMeter: null, uExposure: 1, uAuto: 0.35, uBloom: 0.05, uSharp: 0.2, uFringe: 0.002, uVignette: 0.35,
  uGrain: 0.018, uSat: 1, uContrast: 1, uDesat: 0.65, uFlash: 0, uLow: 0, uHurt: 0, uVent: 0,
  uCurve: new THREE.Vector4(), uShadow: new THREE.Vector3(1, 1, 1), uHigh: new THREE.Vector3(1, 1, 1), uLift: new THREE.Vector3(),
});
