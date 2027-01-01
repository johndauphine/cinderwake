/**
 * Smoke and fire solver for baking the effect flipbooks. Raw WebGL2; nothing here ships with the game.
 *
 * The grid is a 3D field unrolled into one 2D texture (z slices as tiles), so every pass is a single draw.
 *   V  rgb velocity (units/s, the domain is 2 units wide), a expansion rate
 *   S  r soot, g temperature (about 0..1), b fuel, a unused
 * One step: MacCormack advection, combustion and forces, vorticity confinement, pressure projection.
 * Frames are ray-marched straight on into the six-way layout of src/vfx/atlas.js, plus screen motion per frame.
 */
import { NOISE } from '/src/vfx/glsl.js';

const VERT = `#version 300 es
void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(p, 0.0, 1.0); }`;

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
uniform ivec3 N; uniform int C; uniform vec2 uFlat; uniform float uH, uDt, uT, uFloor, uBase;
uniform sampler3D uNoise;
ivec2 at(ivec3 c){ return ivec2(c.x + (c.z % C) * N.x, c.y + (c.z / C) * N.y); }
ivec3 cell(){ ivec2 q = ivec2(gl_FragCoord.xy); return ivec3(q % N.xy, q.x / N.x + (q.y / N.y) * C); }
vec4 get(sampler2D s, ivec3 c){ return texelFetch(s, at(clamp(c, ivec3(0), N - 1)), 0); }
/** p in cells, cell centres at +0.5. */
vec4 tri(sampler2D s, vec3 p){
  p = clamp(p, vec3(0.5), vec3(N) - 0.5);
  float z = p.z - 0.5; int a = int(floor(z)), b = min(a + 1, N.z - 1);
  return mix(texture(s, (p.xy + vec2(at(ivec3(0, 0, a)))) / uFlat), texture(s, (p.xy + vec2(at(ivec3(0, 0, b)))) / uFlat), z - float(a));
}
/** Cell to domain units: x and z centred, y measured from uBase. */
vec3 unit(vec3 c){ return vec3((c.x - 0.5 * float(N.x)) * uH, c.y * uH + uBase, (c.z - 0.5 * float(N.z)) * uH); }
vec3 cells(vec3 p){ return vec3(p.x / uH + 0.5 * float(N.x), (p.y - uBase) / uH, p.z / uH + 0.5 * float(N.z)); }
`;

const ADVECT = `${HEAD}
uniform sampler2D uV, uFieldV, uFieldS; uniform float uSign;
layout(location = 0) out vec4 oV; layout(location = 1) out vec4 oS;
void main(){
  ivec3 c = cell(); if (c.z >= N.z) { oV = oS = vec4(0.0); return; }
  vec3 p = vec3(c) + 0.5, q = p - uSign * get(uV, c).xyz * uDt / uH;
  oV = tri(uFieldV, q); oS = tri(uFieldS, q);
}`;

/** Second-order correction, limited to the values that surrounded the source point so it cannot ring. */
const CORRECT = `${HEAD}
uniform sampler2D uV, uV0, uS0, uV1, uS1, uV2, uS2;
layout(location = 0) out vec4 oV; layout(location = 1) out vec4 oS;
void main(){
  ivec3 c = cell(); if (c.z >= N.z) { oV = oS = vec4(0.0); return; }
  vec3 q = vec3(c) + 0.5 - get(uV, c).xyz * uDt / uH; ivec3 b = ivec3(floor(q - 0.5));
  vec4 lv = vec4(1e9), hv = vec4(-1e9), ls = lv, hs = hv;
  for (int k = 0; k < 8; k++) {
    ivec3 o = b + ivec3(k & 1, (k >> 1) & 1, k >> 2);
    vec4 v = get(uV0, o), s = get(uS0, o); lv = min(lv, v); hv = max(hv, v); ls = min(ls, s); hs = max(hs, s);
  }
  oV = clamp(get(uV1, c) + 0.5 * (get(uV0, c) - get(uV2, c)), lv, hv);
  oS = clamp(get(uS1, c) + 0.5 * (get(uS0, c) - get(uS2, c)), ls, hs);
}`;

const CURL = `${HEAD}
uniform sampler2D uV; out vec4 o;
void main(){
  ivec3 c = cell(); if (c.z >= N.z) { o = vec4(0.0); return; }
  vec3 x = get(uV, c + ivec3(1,0,0)).xyz - get(uV, c - ivec3(1,0,0)).xyz, y = get(uV, c + ivec3(0,1,0)).xyz - get(uV, c - ivec3(0,1,0)).xyz, z = get(uV, c + ivec3(0,0,1)).xyz - get(uV, c - ivec3(0,0,1)).xyz;
  vec3 w = vec3(y.z - z.y, z.x - x.z, x.y - y.x) / (2.0 * uH); o = vec4(w, length(w));
}`;

/** SOURCE is supplied per clip: void source(vec3 p, inout vec3 v, inout vec4 s). */
const FORCES = (source) => `${HEAD}
uniform sampler2D uV, uS, uW;
uniform float uBurn, uHeat, uSoot, uExpand, uCool, uChill, uFade, uLift, uWeight, uSwirl, uTurb, uGrain, uDrag, uSkin;
layout(location = 0) out vec4 oV; layout(location = 1) out vec4 oS;
${NOISE}
vec4 noise(vec3 p){ return texture(uNoise, p); }
${source}
void main(){
  ivec3 c = cell(); if (c.z >= N.z) { oV = oS = vec4(0.0); return; }
  vec3 p = unit(vec3(c) + 0.5), v = get(uV, c).xyz; vec4 s = max(get(uS, c), 0.0);
  source(p, v, s);
  float burn = s.b * (1.0 - exp(-uBurn * uDt)) * smoothstep(0.05, 0.2, s.g);
  s.b -= burn; s.g += burn * uHeat; s.r += burn * uSoot;
  // The skin loses heat to the air around it; the inside keeps glowing until it is turned out.
  float round_ = (get(uS, c + ivec3(1,0,0)).g + get(uS, c - ivec3(1,0,0)).g + get(uS, c + ivec3(0,1,0)).g + get(uS, c - ivec3(0,1,0)).g + get(uS, c + ivec3(0,0,1)).g + get(uS, c - ivec3(0,0,1)).g) / 6.0;
  s.g = mix(s.g, min(s.g, round_), 1.0 - exp(-uSkin * uDt));
  s.g = s.g / (1.0 + uCool * uDt * s.g * s.g * s.g) * exp(-uChill * uDt); s.r *= exp(-uFade * uDt);
  v.y += uDt * (uLift * s.g - uWeight * s.r);
  vec4 w = get(uW, c);
  vec3 g = vec3(get(uW, c + ivec3(1,0,0)).w - get(uW, c - ivec3(1,0,0)).w, get(uW, c + ivec3(0,1,0)).w - get(uW, c - ivec3(0,1,0)).w, get(uW, c + ivec3(0,0,1)).w - get(uW, c - ivec3(0,0,1)).w);
  v += uSwirl * uH * cross(g / (length(g) + 1e-4), w.xyz) * uDt;
  float gas = smoothstep(0.01, 0.2, s.r + s.g + s.b);
  v += (noise(p * uGrain + vec3(0.0, -uT * 0.7, uT * 0.4)).rgb - 0.5) * uTurb * gas * uDt;
  v *= exp(-uDrag * uDt);
  // Gas that reaches an open side leaves instead of piling up there.
  ivec3 e = min(c, N - 1 - c); if (uFloor > 0.5) e.y = N.y - 1 - c.y;
  float edge = smoothstep(0.0, 7.0, float(min(e.x, min(e.y, e.z)))); s *= mix(0.80, 1.0, edge); v *= mix(0.86, 1.0, edge);
  if (uFloor > 0.5 && c.y == 0) v.y = max(v.y, 0.0);
  oV = vec4(v, burn * uExpand / uDt); oS = s;
}`;

const DIVERGE = `${HEAD}
uniform sampler2D uV; out vec4 o;
void main(){
  ivec3 c = cell(); if (c.z >= N.z) { o = vec4(0.0); return; }
  float d = get(uV, c + ivec3(1,0,0)).x - get(uV, c - ivec3(1,0,0)).x + get(uV, c + ivec3(0,1,0)).y - (uFloor > 0.5 && c.y == 0 ? 0.0 : get(uV, c - ivec3(0,1,0)).y) + get(uV, c + ivec3(0,0,1)).z - get(uV, c - ivec3(0,0,1)).z;
  o = vec4(d / (2.0 * uH) - get(uV, c).w);
}`;

const JACOBI = `${HEAD}
uniform sampler2D uP, uD; out vec4 o;
float P(ivec3 c){ if (uFloor > 0.5 && c.y < 0) c.y = 0; if (any(lessThan(c, ivec3(0))) || any(greaterThanEqual(c, N))) return 0.0; return texelFetch(uP, at(c), 0).r; }
void main(){
  ivec3 c = cell(); if (c.z >= N.z) { o = vec4(0.0); return; }
  o = vec4((P(c + ivec3(1,0,0)) + P(c - ivec3(1,0,0)) + P(c + ivec3(0,1,0)) + P(c - ivec3(0,1,0)) + P(c + ivec3(0,0,1)) + P(c - ivec3(0,0,1)) - uH * uH * get(uD, c).r) / 6.0);
}`;

const PROJECT = `${HEAD}
uniform sampler2D uV, uP; out vec4 o;
float P(ivec3 c){ if (uFloor > 0.5 && c.y < 0) c.y = 0; if (any(lessThan(c, ivec3(0))) || any(greaterThanEqual(c, N))) return 0.0; return texelFetch(uP, at(c), 0).r; }
void main(){
  ivec3 c = cell(); if (c.z >= N.z) { o = vec4(0.0); return; }
  vec4 v = get(uV, c);
  v.xyz -= vec3(P(c + ivec3(1,0,0)) - P(c - ivec3(1,0,0)), P(c + ivec3(0,1,0)) - P(c - ivec3(0,1,0)), P(c + ivec3(0,0,1)) - P(c - ivec3(0,0,1))) / (2.0 * uH);
  o = v;
}`;

const MARCH = `${HEAD}
uniform sampler2D uV, uS; uniform vec2 uSize; uniform vec4 uView;   // centre x, centre y, half size, turn
uniform float uSmoke, uFlame, uGlow, uCrisp, uFrame, uTop, uRoot, uDeep;
layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oB; layout(location = 2) out vec4 oM;
mat3 turn;
/** Fine break-up below the grid: the field is read a little off, by noise that rides with the gas. */
vec4 gas(vec3 p){
  vec3 q = turn * p, w = texture(uNoise, q * 1.9 + vec3(0.0, -uT * 0.35, 0.0)).rgb - 0.5, w2 = texture(uNoise, q * 5.3 + vec3(0.2, -uT * 0.5, 0.6)).rgb - 0.5;
  return tri(uS, cells(q + (w * 0.045 + w2 * 0.018) * uCrisp));
}
float dens(vec4 s){ return max(s.r - 0.015, 0.0) * uSmoke + uFlame * smoothstep(0.10, 0.55, s.g); }
float shade(vec3 p, vec3 d){
  float tau = 0.0, s = 0.022;
  for (int i = 0; i < 8; i++) { p += d * s; tau += dens(tri(uS, cells(turn * p))) * s; s *= 1.42; }
  return exp(-tau) * 0.74 + exp(-tau * 0.20) * 0.26;   // the second lobe stands in for light scattered many times
}
void main(){
  float a = uView.w; turn = mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a));
  if (uTop > 0.5) turn = turn * mat3(1.0, 0.0, 0.0, 0.0, 0.0, -1.0, 0.0, 1.0, 0.0);
  vec2 uv = gl_FragCoord.xy / uSize, xy = uView.xy + (uv * 2.0 - 1.0) * uView.z;
  float keep = 1.0, glow = 1.0, heat = 0.0, dz = 2.0 / 128.0; vec3 l1 = vec3(0.0), l2 = vec3(0.0); vec2 mv = vec2(0.0);
  float zc = uTop > 0.5 ? uView.y : 0.0; if (uTop > 0.5) xy.y -= uView.y;
  for (int i = 0; i < 128; i++) {
    vec3 p = vec3(xy, zc + 1.0 - (float(i) + 0.5) * dz);
    vec4 s = gas(p); float d = dens(s);
    if (d < 0.01) continue;
    float al = 1.0 - exp(-d * dz), w = keep * al;
    l1 += w * vec3(shade(p, vec3(1,0,0)), shade(p, vec3(-1,0,0)), shade(p, vec3(0,1,0)));
    l2 += w * vec3(shade(p, vec3(0,-1,0)), shade(p, vec3(0,0,1)), shade(p, vec3(0,0,-1)));
    // Glow comes from deeper in than reflected light does, so hot creases show through a dark skin.
    float ge = 1.0 - exp(-d * uDeep * dz); heat += glow * ge * s.g * uGlow; glow *= 1.0 - ge; mv += w * (transpose(turn) * tri(uV, cells(turn * p)).xyz).xy;
    keep *= 1.0 - al; if (keep < 0.004) break;
  }
  float alpha = 1.0 - keep, inv = 1.0 / max(alpha, 1e-3);
  // Nothing may touch the border of the sprite.
  vec2 e = abs(uv * 2.0 - 1.0); if (uRoot > 0.5) e.y = uv.y * 2.0 - 1.0;   // rooted sprites stand on the lower edge
  float win = smoothstep(1.0, 0.90, e.x) * smoothstep(1.0, 0.90, e.y);
  oA = vec4(l1, l2.x) * vec4(inv); oB = vec4(l2.yz * inv, clamp(heat, 0.0, 1.0) * win, alpha * win);
  oM = vec4(mv * inv * uFrame / (2.0 * uView.z), 0.0, alpha);
}`;

const NOISE_FRAG = `#version 300 es
precision highp float; precision highp int; uniform float uZ; out vec4 o;
${NOISE}
void main(){
  vec3 p = vec3(gl_FragCoord.xy / 64.0, uZ); vec4 s = vec4(0.0); float w = 1.0;
  for (int i = 0; i < 3; i++) {
    int k = 4 << i;
    s += w * vec4(gradNoise(p * float(k), k, 1u + uint(i)), gradNoise(p * float(k), k, 11u + uint(i)), gradNoise(p * float(k), k, 21u + uint(i)), lumps(p * float(k), k, 41u + uint(i)) - 0.5);
    w *= 0.5;
  }
  o = s * 0.62 + 0.5;
}`;

export class Solver {
  constructor(gl) {
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float targets are not available');
    gl.getExtension('OES_texture_float_linear');
    gl.bindVertexArray(gl.createVertexArray());
    this.fixed = {
      advect: this.program(ADVECT), correct: this.program(CORRECT), curl: this.program(CURL), diverge: this.program(DIVERGE),
      jacobi: this.program(JACOBI), project: this.program(PROJECT), march: this.program(MARCH),
    };
    this.makeNoise();
  }

  program(frag) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(p, i); u[a.name] = [gl.getUniformLocation(p, a.name), a.type]; }
    return { p, u };
  }

  /** A framebuffer over one or more new textures. */
  target(w, h, formats) {
    const gl = this.gl, fbo = gl.createFramebuffer(), tex = [];
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    formats.forEach((f, i) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl[f], w, h);
      const filter = f === 'R32F' ? gl.NEAREST : gl.LINEAR;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); tex.push(t);
    });
    gl.drawBuffers(formats.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { fbo, tex, w, h };
  }
  free(t) { if (!t) return; t.tex.forEach((x) => this.gl.deleteTexture(x)); this.gl.deleteFramebuffer(t.fbo); }

  makeNoise() {
    const gl = this.gl, pr = this.program(NOISE_FRAG), fbo = gl.createFramebuffer();
    this.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, this.noise); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, 64, 64, 64);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, 64, 64); gl.useProgram(pr.p);
    for (let z = 0; z < 64; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.noise, 0, z); gl.uniform1f(pr.u.uZ[0], (z + 0.5) / 64); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.deleteFramebuffer(fbo);
  }

  draw(pr, target, values) {
    const gl = this.gl; gl.useProgram(pr.p); gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo); gl.viewport(0, 0, target.w, target.h);
    let unit = 0;
    for (const name in pr.u) {
      const [loc, type] = pr.u[name], v = name in values ? values[name] : this.common[name];
      if (v === undefined) throw new Error(`uniform ${name} is not set`);
      if (type === gl.SAMPLER_2D || type === gl.SAMPLER_3D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(type === gl.SAMPLER_2D ? gl.TEXTURE_2D : gl.TEXTURE_3D, v); gl.uniform1i(loc, unit++); }
      else if (type === gl.FLOAT) gl.uniform1f(loc, v);
      else if (type === gl.INT) gl.uniform1i(loc, v);
      else if (type === gl.INT_VEC3) gl.uniform3iv(loc, v);
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(loc, v);
      else if (type === gl.FLOAT_VEC4) gl.uniform4fv(loc, v);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Allocates the fields for a clip. `n` is the grid, `source` the GLSL emitter, `k` the constants named in FORCES. */
  begin({ n, source, k, floor = false, base = -1, iterations = 44 }) {
    this.end();
    const c = Math.ceil(Math.sqrt((n[2] * n[1]) / n[0])), w = n[0] * c, h = n[1] * Math.ceil(n[2] / c);
    this.vs = [0, 1, 2].map(() => this.target(w, h, ['RGBA16F', 'RGBA16F']));
    this.vel = this.target(w, h, ['RGBA16F']); this.curl = this.target(w, h, ['RGBA16F']);
    this.div = this.target(w, h, ['R32F']); this.p = [0, 1].map(() => this.target(w, h, ['R32F']));
    this.forces = this.program(FORCES(source)); this.k = k; this.iterations = iterations; this.time = 0;
    this.common = { N: n, C: c, uFlat: [w, h], uH: 2 / n[0], uDt: 0, uT: 0, uFloor: floor ? 1 : 0, uBase: base, uNoise: this.noise };
    this.v = this.vs[0].tex[0]; this.s = this.vs[0].tex[1];
  }
  end() { for (const t of [...(this.vs || []), this.vel, this.curl, this.div, ...(this.p || [])]) this.free(t); this.vs = this.p = null; this.vel = this.curl = this.div = null; }

  step(dt) {
    const f = this.fixed, u = this.common, [a, b, c] = this.vs;
    u.uDt = dt; u.uT = this.time;
    // Three states rotate through: a = current scalars, b and c = scratch.
    this.draw(f.advect, b, { uV: this.v, uFieldV: this.v, uFieldS: this.s, uSign: 1 });
    this.draw(f.advect, c, { uV: this.v, uFieldV: b.tex[0], uFieldS: b.tex[1], uSign: -1 });
    this.spare ||= this.target(b.w, b.h, ['RGBA16F', 'RGBA16F']);
    if (this.spare.w !== b.w || this.spare.h !== b.h) { this.free(this.spare); this.spare = this.target(b.w, b.h, ['RGBA16F', 'RGBA16F']); }
    this.draw(f.correct, this.spare, { uV: this.v, uV0: this.v, uS0: this.s, uV1: b.tex[0], uS1: b.tex[1], uV2: c.tex[0], uS2: c.tex[1] });
    this.draw(f.curl, this.curl, { uV: this.spare.tex[0] });
    this.draw(this.forces, a, { uV: this.spare.tex[0], uS: this.spare.tex[1], uW: this.curl.tex[0], ...this.k });
    this.draw(f.diverge, this.div, { uV: a.tex[0] });
    for (let i = 0; i < this.iterations; i++) { this.draw(f.jacobi, this.p[1], { uP: this.p[0].tex[0], uD: this.div.tex[0] }); this.p.reverse(); }
    this.draw(f.project, this.vel, { uV: a.tex[0], uP: this.p[0].tex[0] });
    this.v = this.vel.tex[0]; this.s = a.tex[1];
    this.time += dt;
  }

  /** Renders one frame and reads it back: { a, b } as bytes, m as floats (x, y motion in sprite widths per frame). */
  frame(size, small, view, look, frameTime) {
    const gl = this.gl, u = { uV: this.v, uS: this.s, uView: view, uTop: 0, uRoot: 0, uDeep: 1, uCrisp: 1, uFrame: frameTime, ...look };
    this.out ||= this.target(size, size, ['RGBA8', 'RGBA8', 'RGBA16F']); this.outM ||= this.target(small, small, ['RGBA8', 'RGBA8', 'RGBA16F']);
    this.common.uT = this.time;
    const read = (t, i, type, Arr) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.readBuffer(gl.COLOR_ATTACHMENT0 + i); const d = new Arr(t.w * t.h * 4); gl.readPixels(0, 0, t.w, t.h, gl.RGBA, type, d); return d; };
    this.draw(this.fixed.march, this.out, { ...u, uSize: [size, size] });
    const a = read(this.out, 0, gl.UNSIGNED_BYTE, Uint8Array), b = read(this.out, 1, gl.UNSIGNED_BYTE, Uint8Array);
    this.draw(this.fixed.march, this.outM, { ...u, uSize: [small, small] });
    return { a, b, m: read(this.outM, 2, gl.FLOAT, Float32Array) };
  }
}
