/** Shared GLSL snippets. */
import * as THREE from 'three';

/** Integer-hash noise that tiles with period `per` (in cells). */
export const NOISE = /* glsl */`
uvec3 pcg3d(uvec3 v){
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash3(ivec3 p, int per, uint s){
  p = ((p % per) + per) % per;
  return vec3(pcg3d(uvec3(p) + uvec3(s * 37u, s * 113u, s * 71u))) / 4294967295.0;
}
vec3 hash1(int i, uint s){ return hash3(ivec3(i, 7, 3), 4096, s); }
float gradNoise(vec3 p, int per, uint s){
  ivec3 i = ivec3(floor(p)); vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n[8];
  for (int k = 0; k < 8; k++) {
    ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2);
    n[k] = dot(hash3(i + o, per, s) * 2.0 - 1.0, f - vec3(o));
  }
  return mix(mix(mix(n[0], n[1], u.x), mix(n[2], n[3], u.x), u.y),
             mix(mix(n[4], n[5], u.x), mix(n[6], n[7], u.x), u.y), u.z);
}
/** 1 at a cell centre, 0 far away: rounded lumps. */
float lumps(vec3 p, int per, uint s){
  ivec3 i = ivec3(floor(p)); vec3 f = fract(p);
  float d = 1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 o = ivec3(x, y, z);
    vec3 r = vec3(o) + hash3(i + o, per, s) - f;
    d = min(d, dot(r, r));
  }
  return 1.0 - sqrt(d);
}
`;

/** Furnace-range emission: dull orange near 0.3, amber at 1, white hot past 2. Below 0.1 it is simply dark, not red. */
export const RAMP = /* glsl */`
vec3 heatColor(float t){
  t = max(t - 0.09, 0.0);
  return vec3(2.9 * pow(t, 1.45), 1.06 * pow(t, 1.95), 0.15 * pow(t, 3.1));
}
`;

/**
 * Bridge to the render system. Its `cw_scene` chunk supplies scene depth, sun shadows and fog; when that chunk is not
 * registered these fall back to "nothing behind, full sun, no fog". Call after the render system has loaded.
 */
export function sceneBridge() {
  const on = !!THREE.ShaderChunk.cw_scene;
  return {
    on,
    vertex: on ? /* glsl */`
      #define gl_FragCoord vec4(0.0)
      #include <cw_scene>
      #undef gl_FragCoord
      // cwSunAt() is written for fragment shaders. A vertex shader has no gradients, so plain texture() is safe here.
      // The shadow map stores faces turned away from the sun, so step back from it: a puff touching a shaded wall
      // must not test as if it were inside the wall.
      float sunAt(vec3 p){
        p -= cwSunDir * 0.09;
        for (int c = 0; c < 2; c++) {
          vec3 s = (cwSunMat[c] * vec4(p, 1.0)).xyz; float x0 = float(c) * 0.5;
          if (s.x > x0 + 0.002 && s.x < x0 + 0.498 && s.y > 0.004 && s.y < 0.996 && s.z < 1.0) return texture(cwSunAtlas, vec3(s.xy, s.z - 0.0004));
        }
        return 1.0;
      }
      vec4 fogAt(vec3 p){ vec3 d = p - cameraPosition; float l = max(length(d), 1e-3); return cwFogAnalytic(cameraPosition, d / l, 0.0, l); }
    ` : /* glsl */`
      float sunAt(vec3 p){ return 1.0; }
      vec4 fogAt(vec3 p){ return vec4(0.0, 0.0, 0.0, 1.0); }
    `,
    fragment: on ? /* glsl */`
      #include <cw_scene>
      float softness(float viewZ, float range){ return cwSoft(-viewZ, range); }
      uniform float uClear;   // how far to clear the line of aim, 0..1
      /** Gas thins out round the reticle, so the player can shoot what stands behind it. */
      float aimed(){ return 1.0 - 0.60 * uClear * smoothstep(0.20, 0.04, length((gl_FragCoord.xy - 0.5 * cwRes.xy) * cwRes.w)); }
    ` : /* glsl */`
      float softness(float viewZ, float range){ return 1.0; }
      float aimed(){ return 1.0; }
    `,
  };
}

