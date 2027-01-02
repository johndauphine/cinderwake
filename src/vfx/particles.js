/**
 * Particle core. Spawn data is written once; the vertex shader evaluates motion (drag, gravity, bounces, curl drift)
 * from age. Every frame the CPU depth-sorts the live records with a counting sort and uploads them compacted, so
 * smoke, fire, sparks and water share ONE premultiplied draw call and still layer correctly.
 *
 * Gas plays flipbooks from the fluid solver. Between two frames each is pushed along its own baked motion and the pair is
 * blended. Loose gas (smoke, dust, steam) stores how thick it is, not how opaque: as it spreads, thickness is taken away,
 * so its thin parts open first and the folds come out. One noise field in world space bends and tears all of it, so
 * neighbouring sprites share holes and edges and look like one cloud that never stands still.
 */
import * as THREE from 'three';
import { RAMP, sceneBridge } from './glsl.js';
import { SPRITE, CLIP_LAYERS, GAS } from './atlas.js';

const STRIDE = 36;
const BINS = 1024;
export const MAX_GLOWS = 10;

/** Billboard modes. AXIS and PLANE treat velocity as a direction and do not move. For FACE, `stretch` is pull along motion. */
export const FACE = 0, STREAK = 1, AXIS = 2, PLANE = 3;

/** How strongly a sprite layer is torn. */
const within = (s) => `(l >= ${s.base}.0 && l < ${s.base + s.count}.0)`;
const TEAR = /* glsl */`
float tearing(float l){
  if ${within(GAS)} return 1.0;
  if (${within(SPRITE.blast)} || ${within(SPRITE.blastB)}) return 0.30;
  return 0.0;
}`;
/** Full scale of the baked motion for the clip a layer belongs to; 0 for sprites without motion. */
const REACH = (reach) => /* glsl */`
float reachOf(float l){
  if (l >= ${CLIP_LAYERS}.0) return 0.0;
  ${reach.slice().reverse().map(([base, r]) => `if (l >= ${base}.0) return ${r.toFixed(5)};`).join('\n  ')}
  return 0.0;
}
/** Coloured light greys out a little inside thick gas, and sky blue never tints it. */
vec3 calm(vec3 c, float keep){ return mix(vec3(dot(c, vec3(0.30, 0.55, 0.15))), c, keep); }`;

const vert = (bridge, reach) => /* glsl */`
${bridge.vertex}
${TEAR}
${REACH(reach)}
attribute vec4 iPos, iVel, iSize, iPhys, iCol, iFrame, iMisc, iFade, iExt;
uniform float uTime;
uniform vec3 uSunDir, uSunCol, uSky, uGround, uBeamDir, uBeamCol;
uniform vec4 uGlowPos[${MAX_GLOWS}];
uniform vec3 uGlowCol[${MAX_GLOWS}];
uniform vec2 uRes;
varying vec2 vUv;
flat varying vec3 vL0, vL1, vL2, vL3, vL4, vL5;
flat varying vec4 vFrame;   // layer a, layer b (loose gas: plus a quarter per tile), mix, heat
flat varying vec4 vTint;    // rgb, coverage
flat varying vec3 vFx;      // emission gain, erosion, soft distance
flat varying vec4 vFog;
flat varying vec3 vTear;    // strength, reach of the baked motion, how far the fire has cooled
varying vec3 vGas;
varying float vViewZ, vRise;
flat varying vec4 vCard;   // seed, 1 when it stands on its lower edge, 1 when large enough to blind the camera, age 0..1 of loose gas (else -1)

vec3 drift(vec3 p){
  return vec3(sin(p.y * 1.7 + 0.6) + cos(p.z * 1.3), sin(p.z * 1.9 + 2.1) + cos(p.x * 1.5), sin(p.x * 1.6 + 4.2) + cos(p.y * 1.2)) * 0.5
       + vec3(sin(p.y * 4.1 + p.z * 1.1), sin(p.z * 3.7 + p.x * 1.3), sin(p.x * 4.3 + p.y * 0.9)) * 0.22;
}

/** World position at age t. */
vec3 motion(float t){
  vec3 v = iVel.xyz; float k = iPhys.x, g = iPhys.y;
  float ek = k > 0.001 ? (1.0 - exp(-k * t)) / k : t;
  vec3 p = iPos.xyz;
  p.xz += v.xz * ek;
  if (iPhys.w > 0.0) {
    // Ballistic with restitution: closed form, up to four bounces off the floor plane.
    float h = max(p.y - iMisc.z, 0.0), vi = sqrt(v.y * v.y + 2.0 * g * h), t1 = (v.y + vi) / g;
    if (t < t1) p.y += v.y * t - 0.5 * g * t * t;
    else {
      float tt = t - t1; p.y = iMisc.z;
      vi *= iPhys.w;
      for (int i = 0; i < 4; i++) {
        float T = 2.0 * vi / g;
        if (tt < T) { p.y += vi * tt - 0.5 * g * tt * tt; break; }
        tt -= T; vi *= iPhys.w;
      }
    }
  } else {
    float fall = k > 0.001 ? (t - ek) / k : 0.5 * t * t;
    p.y += v.y * ek - g * fall;
  }
  if (iPhys.z > 0.0) p += drift(iPos.xyz * 0.6 + vec3(iExt.w * 1.7, iPos.w * 0.35 + t * 0.35, iExt.w)) * iPhys.z * (1.0 - exp(-1.6 * t));
  p.y = max(p.y, iMisc.z);
  return p;
}

void main(){
  float t = uTime - iPos.w, u = clamp(t / iVel.w, 0.0, 1.0);
  float mode = iMisc.y;
  float grow = iSize.z > 0.0 ? (1.0 - exp(-iSize.z * u)) / (1.0 - exp(-iSize.z)) : u;
  float size = mix(iSize.x, iSize.y, grow) * 0.5;
  // Loose gas that drifts freely goes on spreading while it dissolves.
  bool loose = iFrame.x >= ${GAS.base}.0 && iFrame.x < ${GAS.base + GAS.count}.0;
  if (loose && iMisc.y < 0.5) size *= 1.0 + 0.35 * smoothstep(0.45, 1.0, u);
  vec2 c = position.xy * 2.0;

  vec3 centre, dir = vec3(0.0, 1.0, 0.0); float halfLen = size;
  if (mode < 0.5) centre = motion(t);
  else if (mode < 1.5) {
    vec3 a = motion(max(t - iFrame.w, 0.0)), b = motion(t);
    vec3 d = b - a; float l = length(d);
    centre = (a + b) * 0.5; halfLen = l * 0.5 + size; dir = l > 1e-5 ? d / l : normalize(iVel.xyz + vec3(0.0, 1e-4, 0.0));
  } else {
    centre = iPos.xyz; dir = normalize(iVel.xyz);
    halfLen = size * iFrame.w;
    if (mode < 2.5) centre += dir * halfLen;   // anchored at the base
  }

  vec3 toCam = cameraPosition - centre; float dist = length(toCam); toCam /= max(dist, 1e-4);
  // Never thinner than about a pixel: widen and dim, so sparks do not shimmer.
  float px = size * projectionMatrix[1][1] * uRes.y / max(dist, 0.05), dim = 1.0;
  if (px < 1.1 && mode > 0.5 && mode < 1.5) { dim = px / 1.1; size /= max(dim, 0.02); }

  vec3 R, U, F = toCam, wp; float endOn = 1.0;
  float a = iSize.w + iExt.x * t;
  if (mode < 0.5) {
    vec3 r0 = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u0 = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    R = r0 * cos(a) + u0 * sin(a); U = u0 * cos(a) - r0 * sin(a);
    vec3 off = (R * c.x + U * c.y) * size; float sp = length(iVel.xyz);
    if (iFrame.w > 1.0 && sp > 0.01) {
      // Pulled out along the motion on the view plane: most while fast, and never quite round again.
      vec3 d = iVel.xyz / sp; d -= toCam * dot(d, toCam);
      off += d * dot(off, d) * (iFrame.w - 1.0) * clamp(sp * exp(-iPhys.x * t) * 0.09 / size, 0.4, 1.0);
    }
    wp = centre + off;
  } else if (mode < 2.5) {
    R = cross(dir, toCam); float rl = length(R);
    R = rl > 0.02 ? R / rl : normalize(cross(vec3(0.0, 1.0, 0.01), toCam));
    U = cross(toCam, R);
    // Seen end on, the length foreshortens to nothing; keep at least a round footprint.
    float slack = mode < 1.5 ? size : size * (1.0 - rl);
    wp = centre + R * c.x * size * (iExt.w > 0.5 ? 1.0 : -1.0) + dir * c.y * (halfLen - (mode < 1.5 ? size : 0.0)) + U * c.y * slack;
    U = dir;
    if (mode > 1.5) endOn = smoothstep(0.15, 0.65, rl);   // a jet aimed at the lens has no side view; the star carries it
  } else {
    vec3 ref = abs(dir.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 r0 = normalize(cross(ref, dir)), u0 = cross(dir, r0);
    R = r0 * cos(a) + u0 * sin(a); U = u0 * cos(a) - r0 * sin(a); F = dir;
    wp = centre + (R * c.x + U * c.y) * size;
  }

  float n = iFrame.y, cyc = iFrame.z, f;
  if (cyc > 0.0) f = pow(u, cyc) * (n - 1.0); else f = fract(iExt.w * 7.31 - u * cyc) * n;
  float f0 = floor(f), f1 = cyc > 0.0 ? min(f0 + 1.0, n - 1.0) : mod(f0 + 1.0, n), base = floor(iFrame.x);
  if (loose) { float skip = round((iFrame.x - base) * 256.0); f0 = (f0 + skip) * 0.25; f1 = (f1 + skip) * 0.25; }   // the start frame travels in the fraction
  vFrame = vec4(base + f0, base + f1, n > 1.5 ? fract(f) : 0.0, iMisc.x * exp(-iExt.y * u));

  float in1 = iFade.x > 0.0 ? smoothstep(0.0, iFade.x, u) : 1.0, out1 = pow(max(1.0 - u, 0.0), iFade.y), fade = in1 * out1, wear = iFade.w * u;
  bool gassy = iFade.w > 0.0 && iCol.a > 0.0;
  float glowFade = fade;
  // Smoke does not turn to glass: it holds for the first third, then its thin parts go first and the thick ones last, with
  // only a short fade at the very end.
  // Pale vapour has no firm edge to lose, so it mostly fades.
  float firm = smoothstep(0.75, 0.30, iCol.g);
  if (gassy) { wear = 1.0 - (1.0 - wear) * mix(1.0, smoothstep(0.0, 0.70, 1.0 - u), 0.80 * firm); fade = in1 * mix(out1, 1.0, 0.65 * firm) * smoothstep(0.0, 0.25, 1.0 - u); }
  // Loose gas is never faded as a picture. It loses thickness, and only the last of it is taken away evenly.
  if (loose) { wear = iFade.w * u; fade = in1 * smoothstep(0.0, 0.45, 1.0 - u); glowFade = fade; }
  // Large soft sprites thin out as they reach the lens; it looks right and saves fill.
  float lens = (mode < 0.5 ? smoothstep(0.12, 0.35 + size * 1.1, dist) : 1.0) * endOn;
  fade *= lens; glowFade *= lens;
  vTint = vec4(iCol.rgb, (loose ? 1.0 : iCol.a) * fade * dim);
  // For loose gas the second value is how much of its thickness is left.
  vFx = vec3(iExt.z * glowFade * dim, loose ? iCol.a * out1 : wear, iFade.z);
  vTear = vec3(loose ? min(iFade.w * 3.0, 1.2) * smoothstep(0.0, 0.7, u) : tearing(iFrame.x) * mix(0.3, 1.0, smoothstep(0.0, 0.6, u)), n > 1.5 ? reachOf(base) : 0.0, 1.0 - exp(-iExt.y * u));
  // Octave steps of the size, so everything thrown by one burst is torn by the same field.
  vGas = wp * 0.62 / exp2(floor(log2(max(iSize.y, 0.05)) + 0.5)) - vec3(0.0, uTime * 0.10, 0.0);
  if (loose) vGas -= vec3(0.10, 0.22, 0.06) * uTime;

  // Five taps spread through the puff give a soft shadow edge instead of a switch. Gas also scatters forward: it glows
  // when the sun stands behind it.
  float shade = iMisc.w;
  if (shade > 0.0 && iCol.a > 0.0) {
    vec3 side = R * size * 0.5, top = U * size * 0.5;
    shade *= (sunAt(centre) + sunAt(centre + side + F * size * 0.2) + sunAt(centre - side - F * size * 0.2) + sunAt(centre + top) + sunAt(centre - top)) * 0.2;
    if (gassy) shade *= 0.9 + 0.7 * pow(max(-dot(toCam, uSunDir), 0.0), 5.0);
  }
  // Loose gas with a known floor thins out toward it, so no hard line shows where the card enters the ground.
  vRise = gassy && abs(mode - 1.0) > 0.5 && iMisc.z > -999.0 ? (wp.y - iMisc.z) / (loose ? min(size, 1.5) : min(size * 0.5, 0.6)) + 0.1 : 1.0;
  vFog = fogAt(centre);

  // Light gathered per sprite axis; the fragment shader weights it with the six baked responses.
  vec3 L[6]; L[0] = L[1] = L[2] = L[3] = L[4] = L[5] = vec3(0.0);
  vec3 ax[3]; ax[0] = R; ax[1] = U; ax[2] = F;
  for (int i = 0; i < 3; i++) {
    float s = dot(ax[i], uSunDir), y = ax[i].y;
    vec3 sun = calm(uSunCol, 0.34) * shade * (gassy ? 1.45 : 1.0);
    float fill = gassy ? 0.30 : 0.40;
    L[i * 2] += sun * max(s, 0.0) + calm(mix(uGround, uSky, 0.5 + 0.5 * y), 0.3) * fill;
    L[i * 2 + 1] += sun * max(-s, 0.0) + calm(mix(uGround, uSky, 0.5 - 0.5 * y), 0.3) * fill;
  }
  for (int j = 0; j < ${MAX_GLOWS}; j++) {
    if (uGlowPos[j].w <= 0.0) continue;
    vec3 d = uGlowPos[j].xyz - centre; float q = dot(d, d), r = uGlowPos[j].w;
    float w = max(1.0 - q / (r * r), 0.0);
    vec3 col = uGlowCol[j] * w * w / (q + 0.25 + size * size * 0.5); d /= sqrt(q + 1e-4);
    // Shoulder: a blast must light its own smoke without bleaching it. Furnace light warms smoke; it must not dye it.
    if (gassy) col = calm(col, loose ? 0.62 : 0.45);
    col /= 1.0 + max(col.r, col.g) * (gassy ? 0.60 : 0.28);
    float wrap = gassy && !loose ? 0.05 : 0.12;
    for (int i = 0; i < 3; i++) { float s = dot(ax[i], d); L[i * 2] += col * (max(s, 0.0) + wrap); L[i * 2 + 1] += col * (max(-s, 0.0) + wrap); }
  }
  // The lighthouse, when it swings over the yard: nothing but mist and smoke is pale enough to show it.
  if (loose) for (int i = 0; i < 3; i++) { float s = dot(ax[i], uBeamDir); L[i * 2] += uBeamCol * (max(s, 0.0) + 0.15); L[i * 2 + 1] += uBeamCol * (max(-s, 0.0) + 0.15); }
  // Thick gas stands in its own shade: whatever faces down is darker, whichever light it is.
  if (loose) for (int i = 0; i < 3; i++) { L[i * 2] *= 1.0 + 0.5 * ax[i].y; L[i * 2 + 1] *= 1.0 - 0.5 * ax[i].y; }
  vL0 = L[0]; vL1 = L[1]; vL2 = L[2]; vL3 = L[3]; vL4 = L[4]; vL5 = L[5];

  vUv = c * 0.5 + 0.5; vCard = vec4(iExt.w, mode > 1.5 && mode < 2.5 && (iMisc.z > -999.0 || iFrame.x >= ${SPRITE.blastB.base + SPRITE.blastB.count}.0) ? 1.0 : 0.0,   // a blast with no floor is in the air
    mode > 0.5 && mode < 1.5 ? 0.0 : smoothstep(0.30, 0.70, max(size, halfLen * 0.7)), loose ? u : -1.0);
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  vViewZ = mv.z;
  gl_Position = projectionMatrix * mv;
  if (vTint.a + vFx.x * step(0.001, iMisc.x) < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const frag = (bridge) => /* glsl */`
uniform sampler2DArray uA, uB, uM;
uniform highp sampler3D uNoise;
${bridge.fragment}
${RAMP}
varying vec2 vUv;
flat varying vec3 vL0, vL1, vL2, vL3, vL4, vL5;
flat varying vec4 vFrame, vTint;
flat varying vec3 vFx;
flat varying vec4 vFog;
flat varying vec3 vTear;
varying vec3 vGas;
varying float vViewZ, vRise;
flat varying vec4 vCard;   // seed, 1 when it stands on its lower edge, 1 when large enough to blind the camera, age of loose gas
/**
 * The big blast clips draw every billow as a ball with its own hot shell and dark outline. While such a blast still burns,
 * its fire is therefore carved anew: the clip only says where the mass is (a coarse mip), and rolling noise, drawn
 * out a little from the foot of the blast, folds it, eats its edges and lets soot in between. Returns fold depth 0..1; bend shifts the lookup.
 */
float folds(out vec2 bend, out float away){
  vec2 q = vUv - vec2(0.5, 0.06); away = length(q);
  // A buoyant cell rises faster at the centre. Its shoulders curl out, then
  // fold back under the cooling rim as the pressure front expands.
  float run = vTear.z, seed = vCard.x * 4.5;
  vec2 roll = q / (0.64 + 0.53 * run);
  roll.y -= run * (0.28 - 0.16 * smoothstep(0.02, 0.26, abs(q.x)));
  vec4 large = texture(uNoise, vec3(roll * 1.21, seed - run * 0.21));
  vec2 surge = roll + vec2(large.b - 0.5, 0.5 - large.g) * 0.092;
  vec4 billow = texture(uNoise, vec3(surge * 2.53, seed + 0.71 - run * 0.41));
  vec2 flow = surge + (billow.gb - 0.5) * 0.040;
  vec4 curl = texture(uNoise, vec3(flow * 6.1, seed - run * 0.53));
  vec4 lace = texture(uNoise, vec3(flow * 13.2 + (curl.gb - 0.5) * 0.13, seed + 0.36 - run * 0.75));
  bend = (large.gb - 0.5) * 0.076 + (billow.gb - 0.5) * 0.035 + (curl.rg - 0.5) * 0.014;
  return 0.5 + (large.r - 0.5) * 0.43 + (billow.r - 0.5) * 0.49
    + (curl.b - 0.5) * 0.36 + (lace.r - 0.5) * 0.24;
}
/** Where a frame of loose gas lies: layer in z, its quarter of the picture in xy. The inset keeps neighbours out of the small mips. */
vec3 tile(vec2 uv, float at){
  float l = floor(at), q = floor((at - l) * 4.0 + 0.5);
  return vec3((clamp(uv, 0.012, 0.988) + vec2(mod(q, 2.0), floor(q * 0.5))) * 0.5, l);
}
/** Smoke, dust and steam: two frames pushed along their motion, then thinned and torn by thickness. */
void looseGas(){
  vec4 n = texture(uNoise, vGas);
  // The gas is stirred on top of what was baked, more as it ages, so no two cards and no two moments match.
  vec2 uv = vUv + (n.gb - 0.5) * (0.15 + 0.09 * smoothstep(0.0, 0.5, vCard.w)) * mix(1.0, smoothstep(0.0, 0.25, vUv.y), vCard.y);
  vec2 push = texture(uM, tile(uv, vFrame.x)).rg * vTear.y;
  vec3 t0 = tile(uv - push * vFrame.z, vFrame.x), t1 = tile(uv + push * (1.0 - vFrame.z), vFrame.y);
  vec2 dx = dFdx(vUv) * 0.5, dy = dFdy(vUv) * 0.5;
  vec4 b = mix(textureGrad(uB, t0, dx, dy), textureGrad(uB, t1, dx, dy), vFrame.z);
  float rim = min(min(vUv.x, 1.0 - vUv.x), min(1.0 - vUv.y, vUv.y + vCard.y)), edge = smoothstep(0.0, 0.08 + 0.10 * n.b, rim);
  // Anchored steam is narrower at its source. Feather the short end so a jet seen from
  // the side never exposes the rectangular base of its atlas tile.
  edge *= mix(1.0, smoothstep(0.0, 0.075, vUv.y), vCard.y);
  float deep = -log(1.0 - min(b.a, 0.985)) * ${(1 / 0.35).toFixed(3)} * edge, keep = n.r * 0.55 + n.b * 0.45;
  // Thickness is scaled down with age, then cut into where the noise says so: holes grow from the thin parts inwards.
  float cut = vTear.x * (0.25 + 1.3 * smoothstep(0.62, 0.36, keep)); deep *= vFx.y * mix(1.0, 0.25 + 1.5 * smoothstep(0.30, 0.70, keep), min(vTear.x * 1.6, 1.0));
  // Young gas tears with an edge. Old or thin gas would leave hard flakes that way, so there the cut eases in and the rest dissolves.
  deep = mix(max(deep - cut, 0.0), deep * deep / (deep + cut + 1e-4), max(smoothstep(0.25, 0.65, vCard.w), smoothstep(0.35, 0.12, vFx.y)));
  float cover = 1.0 - exp(-deep), hot = b.b * edge * step(0.02, vFrame.w);
  if (hot > 0.0) { hot *= mix(1.0, smoothstep(0.66, 0.40, keep), vTear.z); cover = max(cover, 0.92 * smoothstep(0.06, 0.45, hot)); }
  float soft = softness(vViewZ, vFx.z) * smoothstep(0.0, 1.0, vRise) * mix(1.0, smoothstep(0.8, 2.5, -vViewZ) * aimed(), vCard.z);
  float alpha = cover * vTint.a * soft;
  if (alpha + hot * soft < 0.003) discard;
  vec4 a = mix(textureGrad(uA, t0, dx, dy), textureGrad(uA, t1, dx, dy), vFrame.z);
  vec3 lit = vL0 * a.r + vL1 * a.g + vL2 * a.b + vL3 * a.a + vL4 * b.r + vL5 * b.g;
  // Condensate transmits skylight through the fine outer spray.
  float mist = smoothstep(0.52, 0.72, vTint.g) * (1.0 - smoothstep(0.55, 2.5, deep));
  lit += mist * vec3(0.24, 0.27, 0.29) * (0.82 + n.b * 0.44);
  vec3 col = lit * (0.78 + 0.44 * n.g) * mix(1.15, 0.58, smoothstep(0.5, 5.0, deep)) * vTint.rgb * alpha + heatColor(hot * vFrame.w) * vFx.x * soft;
  gl_FragColor = vec4(col * vFog.a + vFog.rgb * alpha, alpha);
}
void main(){
  if (vCard.w >= 0.0) {
    looseGas();
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  vec2 uv0 = vUv, uv1 = vUv, bend; float fold = 0.5, away = 0.0;
  // The carving fades out with the fire, and the smoke that is left costs nothing extra.
  float young = vFrame.x < ${SPRITE.blastB.base + SPRITE.blastB.count}.0 ? 1.0 - smoothstep(0.45, 0.88, vTear.z) : 0.0; bool blaze = young > 0.0;
  float coarse = blaze ? log2(float(textureSize(uB, 0).x)) - 4.4 : 0.0;
  // Most of a blast's card is empty while the fire is small: nothing to carve there.
  if (blaze) { vec2 near = textureLod(uB, vec3(vUv, vFrame.x), coarse + 0.6).ba; if (near.x + near.y < 0.02) discard; }
  if (blaze) { fold = mix(0.5, folds(bend, away), young); bend *= young; uv0 += bend; uv1 += bend; }
  if (vTear.y > 0.0) {
    vec2 push = texture(uM, vec3(uv0, vFrame.x)).rg * vTear.y;
    uv0 -= push * vFrame.z; uv1 += push * (1.0 - vFrame.z);
  }
  vec4 a = texture(uA, vec3(uv0, vFrame.x)), b = texture(uB, vec3(uv0, vFrame.x));
  if (vFrame.z > 0.004) {
    a = mix(a, texture(uA, vec3(uv1, vFrame.y)), vFrame.z);
    b = mix(b, texture(uB, vec3(uv1, vFrame.y)), vFrame.z);
  }
  if (blaze) {
    vec2 mass = mix(textureLod(uB, vec3(uv0, vFrame.x), coarse).ba,
      textureLod(uB, vec3(uv1, vFrame.y), coarse).ba, vFrame.z);
    // The hot front rolls up through a slower, cooler layer. The large lobes set
    // the temperature first, so fine wrinkles cannot heat a whole smoke pocket.
    vec3 cloud = texture(uNoise, vGas * 1.55 + vec3(0.0, -0.25 * vTear.z, vCard.x)).rgb;
    float pocket = 0.71 * cloud.r + 0.29 * cloud.g;
    float heart = 1.0 - smoothstep(0.09, 0.43, away + (0.53 - pocket) * 0.32);
    float body = smoothstep(0.02, 0.58, mass.x + (fold - 0.5) * 0.79);
    float soot = (1.0 - smoothstep(0.39, 0.64, 0.61 * pocket + 0.39 * fold))
      * smoothstep(0.05, 0.33, vTear.z) * (1.0 - heart * 0.59);
    float fire = body * mix(0.31, 1.03, smoothstep(0.24, 0.69, fold))
      * (0.44 + 0.75 * heart) * (1.0 - 0.94 * soot);
    b.b = mix(b.b * mix(0.55, 1.0, fold), fire, young);
    float density = smoothstep(0.04, 0.63, mass.y + (fold - 0.5) * 0.86);
    b.a = mix(b.a, density * mix(0.45, 1.0, max(soot, body)), young);
    a *= 1.0 - 0.36 * soot;
  }
  vec4 n = vec4(0.5);
  if (vTear.x > 0.0 && b.a + b.b > 0.004) n = texture(uNoise, vGas);
  float wear = clamp(vFx.y * (vTear.x > 0.0 ? 0.55 + 0.9 * n.g : 1.0), 0.0, 0.97);
  float cover = clamp((b.a - wear) / (1.0 - wear), 0.0, 1.0);
  float hot = b.b, tone = 1.0;
  if (vFrame.x < ${CLIP_LAYERS}.0) {
    // A clip may run into the border of its card; it is gone before it gets there. A standing clip keeps its foot.
    float rim = min(min(vUv.x, 1.0 - vUv.x), min(1.0 - vUv.y, vUv.y + vCard.y)), edge = smoothstep(0.0, 0.07 + 0.10 * n.b, rim);
    cover *= edge; hot *= edge;
  }
  cover = max(cover, 0.92 * smoothstep(0.06, 0.45, hot));   // burning gas hides what is behind it, soot or not
  if (vTear.x > 0.0 && cover + hot > 0.004) {
    float left = 1.0 - vTear.x * smoothstep(0.66, 0.34, n.r * 0.55 + n.b * 0.45);
    cover = clamp(cover - (1.0 - left) * mix(1.0, 0.55, cover), 0.0, 1.0) * mix(left, 1.0, 0.3);
    // Fire goes out in pockets, so soot opens up inside it while the rest still burns.
    hot *= mix(left, 1.0, 0.25) * (1.0 - smoothstep(0.25, 0.85, vTear.z) * smoothstep(0.60, 0.40, n.g * 0.6 + n.r * 0.4));
    tone = (0.70 + 0.62 * n.g) * mix(1.10, 0.68, smoothstep(0.25, 1.0, cover));   // bright rims, dark heart
  }
  float soft = softness(vViewZ, vFx.z) * smoothstep(0.0, 1.0, blaze ? vRise + (fold - 0.55) * 1.23 + (n.b - 0.5) * 0.7 : vRise) * mix(1.0, smoothstep(0.8, 2.5, -vViewZ), vCard.z);
  vec3 lit = vL0 * a.r + vL1 * a.g + vL2 * a.b + vL3 * a.a + vL4 * b.r + vL5 * b.g;
  if (vCard.z > 0.0 && vTear.x > 0.0) soft *= mix(1.0, aimed(), vCard.z);
  float alpha = cover * vTint.a * soft;
  vec3 col = lit * tone * vTint.rgb * alpha + heatColor(hot * vFrame.w) * vFx.x * soft;
  if (alpha + col.r < 0.0015) discard;
  gl_FragColor = vec4(col * vFog.a + vFog.rgb * alpha, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const DEFAULTS = {
  x: 0, y: 0, z: 0, delay: 0, vx: 0, vy: 0, vz: 0, life: 1,
  s0: 0.1, s1: 0.1, grow: 0, rot: 0, drag: 0, grav: 0, turb: 0, bounce: 0,
  r: 1, g: 1, b: 1, op: 1, sprite: SPRITE.roll, first: 0, variant: -1, cycles: 1, stretch: 1,
  phase: -1, heat: 0, mode: FACE, floor: -1000, sun: 1, fin: 0, fout: 1, soft: 0.3, erode: 0, spin: 0, cool: 0, gain: 1,
};
const KEYS = Object.keys(DEFAULTS);

export class ParticleCore {
  constructor(ctx, atlas, rng, capacity) {
    this.cap = capacity;
    this.rng = rng;
    this.now = 0;
    this.src = new Float32Array(capacity * STRIDE);
    this.live = new Uint32Array(capacity);
    this.free = new Uint32Array(capacity);
    for (let i = 0; i < capacity; i++) this.free[i] = capacity - 1 - i;
    this.freeCount = capacity;
    this.count = 0;
    this.drawn = 0;
    this.bin = new Uint16Array(capacity);
    this.heads = new Uint32Array(BINS + 1);
    this.P = { ...DEFAULTS };

    const geo = this.geometry = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * STRIDE), STRIDE, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    ['iPos', 'iVel', 'iSize', 'iPhys', 'iCol', 'iFrame', 'iMisc', 'iFade', 'iExt'].forEach((n, i) =>
      geo.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    geo.instanceCount = 0;
    this.range = { start: 0, count: 0 };   // reused: addUpdateRange would allocate

    this.uniforms = {
      uA: { value: atlas.a }, uB: { value: atlas.b }, uM: { value: atlas.motion }, uNoise: { value: atlas.noise }, uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.6).normalize() }, uSunCol: { value: new THREE.Color(1, 0.82, 0.66) },
      uSky: { value: new THREE.Color(0.20, 0.29, 0.33) }, uGround: { value: new THREE.Color(0.055, 0.06, 0.06) },
      uBeamDir: { value: new THREE.Vector3(0, 0.2, -1).normalize() }, uBeamCol: { value: new THREE.Vector3() },
      uRes: { value: new THREE.Vector2(1920, 1080) }, uClear: { value: 0 },
      uGlowPos: { value: Array.from({ length: MAX_GLOWS }, () => new THREE.Vector4()) },
      uGlowCol: { value: Array.from({ length: MAX_GLOWS }, () => new THREE.Vector3()) },
    };
    const bridge = sceneBridge();
    this.material = new THREE.ShaderMaterial({
      name: 'vfx-particles', vertexShader: vert(bridge, atlas.reach), fragmentShader: frag(bridge), uniforms: this.uniforms,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      // Keep the transmitted background fraction in HDR alpha. RGB stays premultiplied.
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'vfx-particles';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  /** Shared spawn record, reset to defaults. Fill it in, then call emit(). Reuse avoids garbage. */
  begin() {
    const P = this.P;
    for (let i = 0; i < KEYS.length; i++) P[KEYS[i]] = DEFAULTS[KEYS[i]];
    P.rot = this.rng() * 6.2831853;
    return P;
  }

  emit() {
    if (!this.freeCount) return -1;
    const P = this.P, i = this.free[--this.freeCount], d = this.src, sp = P.sprite;
    this.live[this.count++] = i;
    let o = i * STRIDE;
    let base = sp.base, n = sp.frames;
    // Flat shapes with several layers are variants, not frames.
    if (P.variant >= 0) { base += P.variant % n; n = 1; } else { base += base >= GAS.base && base < GAS.base + GAS.count ? P.first / 256 : P.first; n -= P.first; }
    d[o++] = P.x; d[o++] = P.y; d[o++] = P.z; d[o++] = this.now + P.delay;
    d[o++] = P.vx; d[o++] = P.vy; d[o++] = P.vz; d[o++] = P.life;
    d[o++] = P.s0; d[o++] = P.s1; d[o++] = P.grow; d[o++] = P.rot;
    d[o++] = P.drag; d[o++] = P.grav; d[o++] = P.turb; d[o++] = P.bounce;
    d[o++] = P.r; d[o++] = P.g; d[o++] = P.b; d[o++] = P.op;
    d[o++] = base; d[o++] = n; d[o++] = P.cycles; d[o++] = P.stretch;
    d[o++] = P.heat; d[o++] = P.mode; d[o++] = P.floor; d[o++] = P.sun;
    d[o++] = P.fin; d[o++] = P.fout; d[o++] = P.soft; d[o++] = P.erode;
    d[o++] = P.spin; d[o++] = P.cool; d[o++] = P.gain;
    // A looping clip starts anywhere, unless the caller says where: sprites that relay one jet must stay in step.
    d[o++] = P.phase >= 0 ? P.phase / 7.31 : this.rng();
    return i;
  }

  /** Retire dead records, sort the rest far to near, upload. Called once per frame just before drawing. */
  flush(camera) {
    const { src, live, free, bin, heads, now } = this;
    const e = camera.matrixWorldInverse.elements, zx = e[2], zy = e[6], zz = e[10], zw = e[14];
    heads.fill(0);
    let n = this.count, drawn = 0;
    for (let k = 0; k < n;) {
      const i = live[k], o = i * STRIDE, t = now - src[o + 3];
      if (t >= src[o + 7]) { live[k] = live[--n]; free[this.freeCount++] = i; continue; }
      let b = BINS;                                  // not born yet, or behind the camera
      if (t >= 0) {
        // Turbulence and bounces are ignored here: ordering only needs an approximate centre.
        const drag = src[o + 12], ek = src[o + 25] > 1.5 ? 0 : drag > 0.001 ? (1 - Math.exp(-drag * t)) / drag : t;
        const fall = drag > 0.001 ? (t - ek) / drag : 0.5 * t * t;
        const y = Math.max(src[o + 1] + src[o + 5] * ek - (src[o + 25] > 1.5 ? 0 : src[o + 13] * fall), src[o + 26]);
        const depth = -(zx * (src[o] + src[o + 4] * ek) + zy * y + zz * (src[o + 2] + src[o + 6] * ek) + zw);
        const reach = Math.max(src[o + 8], src[o + 9]) * Math.max(1, src[o + 25] > 1.5 && src[o + 25] < 2.5 ? src[o + 23] : 1) + 1;
        if (depth > -reach) { b = Math.max(0, BINS - 1 - ((Math.log2(1 + Math.max(depth, 0)) * 148) | 0)); drawn++; }
      }
      bin[i] = b;
      heads[b]++;
      k++;
    }
    this.count = n;
    this.drawn = drawn;
    for (let b = 0, sum = 0; b <= BINS; b++) { const c = heads[b]; heads[b] = sum; sum += c; }
    const dst = this.buffer.array;
    for (let k = 0; k < n; k++) {
      const i = live[k], b = bin[i];
      if (b === BINS) continue;
      let o = i * STRIDE, w = heads[b]++ * STRIDE;
      for (const end = o + STRIDE; o < end;) dst[w++] = src[o++];
    }
    this.geometry.instanceCount = drawn;
    this.uniforms.uTime.value = now;
    if (drawn) {
      this.range.start = 0; this.range.count = drawn * STRIDE;
      const ranges = this.buffer.updateRanges;
      if (!ranges.length) ranges.push(this.range);
      this.buffer.needsUpdate = true;
    }
  }

  clear() {
    while (this.count) this.free[this.freeCount++] = this.live[--this.count];
  }
}
