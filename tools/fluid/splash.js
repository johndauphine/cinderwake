/**
 * Water splashes. Water leaves a hit as ligaments: threads whose parcels share a direction but not a speed, so
 * they stretch, neck and bead, and as plumes of spray. Parcels fly ballistically with drag; their footprints merge into one surface, which is then
 * shaded as clear liquid (dark middle, bright rim opposite the light, small glints) and as white spray where it is thin.
 */
const PARCEL_VERT = `#version 300 es
layout(location = 0) in vec4 aPos; layout(location = 1) in vec4 aVel;   // x, y, radius, weight / vx, vy, spray, -
uniform float uPixels; out vec4 v; out float w;
void main(){ gl_Position = vec4(aPos.x, aPos.y, 0.0, 1.0); gl_PointSize = max(aPos.z * uPixels, 1.5); v = aVel; w = aPos.w * min(1.0, pow(aPos.z * uPixels / 1.5, 2.0)); }`;
const PARCEL_FRAG = `#version 300 es
precision highp float; in vec4 v; in float w; layout(location = 0) out vec4 o; layout(location = 1) out vec4 m;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
  float g = w * (1.0 - r) * (1.0 - r); o = vec4(g * (1.0 - v.z), g * v.z, 0.0, 0.0); m = vec4(v.xy * g, g, 0.0);
}`;
const SCREEN_VERT = `#version 300 es
void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(p, 0.0, 1.0); }`;
const SHADE_FRAG = `#version 300 es
precision highp float; uniform sampler2D uH, uM; uniform vec2 uSize; uniform float uSpan;
layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oB; layout(location = 2) out vec4 oM;
float H(vec2 uv){ float h = texture(uH, uv).r; return sqrt(max(h - 0.16, 0.0)); }
void main(){
  vec2 uv = gl_FragCoord.xy / uSize, e = 1.6 / uSize; float h = H(uv);
  vec2 g = vec2(H(uv + vec2(e.x, 0.0)) - H(uv - vec2(e.x, 0.0)), H(uv + vec2(0.0, e.y)) - H(uv - vec2(0.0, e.y)));
  vec3 n = normalize(vec3(-g * 1.5, 0.34)); float body = smoothstep(0.0, 0.22, h), mist = 1.0 - exp(-texture(uH, uv).g * 0.75), rim = pow(1.0 - n.z, 1.4);
  // Light bends through: each side of the bead glows with what comes from the other side.
  vec4 side = vec4(max(-n.x, 0.0), max(n.x, 0.0), max(-n.y, 0.0), max(n.y, 0.0)) * (0.35 + rim) + vec4(max(n.x, 0.0), max(-n.x, 0.0), max(n.y, 0.0), max(-n.y, 0.0)) * 0.30;
  float glint = smoothstep(0.90, 0.985, dot(n, normalize(vec3(-0.35, 0.62, 0.70)))) + 0.7 * smoothstep(0.93, 0.99, dot(n, normalize(vec3(0.5, 0.45, 0.74))));
  float clear = body * (0.24 + 0.76 * rim + glint), a = 1.0 - (1.0 - min(clear, 1.0)) * (1.0 - mist * 0.8), k = clamp(mist * 0.8 * (1.0 - body * 0.7) / max(a, 1e-3), 0.0, 1.0);
  vec2 b = abs(uv * 2.0 - 1.0); float win = smoothstep(1.0, 0.93, b.x) * smoothstep(1.0, 0.93, uv.y * 2.0 - 1.0);
  oA = mix(side + vec4(0.0, 0.0, glint * 0.8, 0.0), vec4(0.62, 0.62, 0.72, 0.45), k);
  oB = vec4(mix(0.10 + glint * 0.7, 0.55, k), mix(0.35 + rim * 0.6, 0.65, k), 0.0, a * win);
  vec4 m = texture(uM, uv); oM = vec4(m.xy / max(m.z, 1e-3) * uSpan * 0.5, 0.0, a);
}`;

function random(seed) { let s = seed * 2654435761 >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Four different events, not four seeds of one. Speeds are in sprite half-widths per second; the water line is y = -0.86. */
const KINDS = [
  { name: 'crown', plumes: 22, threads: 26, up: [1.6, 4.9], out: [0.6, 1.9], lean: 0.25, ring: 0.20, wall: 11000, wallUp: 3.4, wallOut: 1.2, spray: 900 },
  { name: 'spout', plumes: 12, threads: 16, up: [1.8, 6.2], out: [0.05, 1.3], lean: 0.1, ring: 0.07, wall: 11000, wallUp: 5.4, wallOut: 0.45, spray: 1500 },
  { name: 'slap', plumes: 16, threads: 24, up: [1.0, 4.4], out: [0.4, 1.6], lean: 1.2, ring: 0.14, wall: 10000, wallUp: 2.9, wallOut: 1.0, spray: 1100 },
  { name: 'burst', plumes: 30, threads: 34, up: [0.9, 5.2], out: [0.4, 2.6], lean: -0.5, ring: 0.10, wall: 12000, wallUp: 3.6, wallOut: 2.0, spray: 2000 },
];
const LINE = -0.86, GRAVITY = 8.6, DRAG = 0.9;

export function parcels(kind) {
  const k = KINDS[kind], r = random(kind * 7 + 3), out = [], span = (a, b, q = r()) => a + (b - a) * q;
  const add = (x, y, vx, vy, vx2, size, neck, spray, gap = 1) => out.push({ x, y, vx: vx + vx2, vy, size, neck, spray, gap });
  for (let i = 0; i < k.threads; i++) {
    const a = (i + r()) / k.threads * 6.2832, up = span(...k.up, r() ** 2.2), side = Math.cos(a) * span(...k.out), x = Math.cos(a) * k.ring, y = LINE + Math.sin(a) * k.ring * 0.22;
    const lean = k.lean * span(0.4, 1.1), n = 160 + r() * 200, size = span(0.010, 0.036, r() ** 2.4), phase = r() * 6.28, beads = span(2.5, 7), curl = span(-0.6, 0.6), bend = span(3, 9), sway = span(0.05, 0.28);
    for (let j = 0; j < n; j++) {
      const q = j / n, v = 0.16 + 0.84 * q, wave = 0.5 + 0.5 * Math.cos(q * beads * 6.2832 + phase);
      add(x + (r() - 0.5) * 0.008, y, side * v + curl * q * q * 0.5, up * v, lean * v + Math.sin(q * bend + phase) * sway * q, size * (1 - 0.45 * q) * (j > n - 4 ? 1.7 : 1), wave, 0, up * 0.84 / n);
    }
  }
  // Most of the water is already broken up: feathery plumes of fine spray, thrown in uneven lobes.
  const lobes = Array.from({ length: k.plumes }, () => ({ a: r() * 6.2832, up: span(0.35, 1.1, r() ** 1.4) * k.wallUp, out: span(0.2, 1.2) * k.wallOut, wide: span(0.05, 0.20) }));
  for (let i = 0; i < k.wall; i++) {
    const l = lobes[(r() * lobes.length) | 0], q = r() ** 0.6, j = () => (r() + r() + r() - 1.5) * l.wide, fine = r() < 0.75;
    add(Math.cos(l.a) * k.ring * r(), LINE + 0.01, (Math.cos(l.a) * l.out + j() * 2.2) * q, l.up * q * span(0.75, 1.1), k.lean * q * 0.9 + j(), fine ? span(0.004, 0.009) : span(0.018, 0.045), fine ? 0.55 : 0.035, 1);
  }
  for (let i = 0; i < k.spray; i++) { const a = r() * 6.2832, up = span(0.4, 1.15) * k.up[1] * r() ** 0.5; add(Math.cos(a) * k.ring, LINE, Math.cos(a) * k.out[1] * span(0.2, 1.5), up, k.lean * r(), span(0.004, 0.011, r() ** 3), 0.5, r() < 0.3 ? 1 : 0); }
  // Mist at the foot: many wide, faint parcels that hide where the water meets the surface.
  for (let i = 0; i < 700; i++) { const a = r() * 6.2832; add(Math.cos(a) * k.ring * r() * 1.3, LINE + 0.02, Math.cos(a) * k.out[1] * r() * 0.9, k.up[1] * 0.45 * r() ** 2, k.lean * 0.5 * r(), span(0.05, 0.13), 0.020, 1); }
  return out;
}

export class Splashes {
  constructor(solver) { this.solver = solver; this.gl = solver.gl; this.parcel = this.link(PARCEL_VERT, PARCEL_FRAG); this.shade = this.link(SCREEN_VERT, SHADE_FRAG); this.vao = this.gl.createVertexArray(); this.buffer = this.gl.createBuffer(); }

  link(v, f) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  frame(list, t, span, size, small) {
    const gl = this.gl, S = this.solver, big = 768, data = new Float32Array(list.length * 8), ek = (1 - Math.exp(-DRAG * t)) / DRAG, stretch = Math.min(t / 0.30, 1);
    list.forEach((p, i) => {
      const x = p.x + p.vx * ek, y = p.y + p.vy * ek - GRAVITY * (t - ek) / DRAG, e = Math.exp(-DRAG * t), under = y < LINE - 0.05;
      // Threads neck between the beads as they stretch; sheets thin and open into holes.
      const neck = 1 - stretch * 0.85 * (1 - p.neck), radius = p.size * (0.55 + 0.45 * neck) * (1 + 0.25 * stretch);
      // Parcels of a thread overlap; weighing each by its spacing keeps the thread's thickness honest as it stretches.
      const fill = Math.min(1, (p.gap * ek * 1.5) / radius), foot = Math.min(1, Math.max(0, (y - LINE + 0.02) / 0.10));
      data.set([x, y, under ? 0 : radius * (p.spray ? 1 + 1.5 * t : 1), under ? 0 : (p.spray ? p.neck : 1.5 * neck * neck * fill * (0.25 + 0.75 * foot)), p.vx * e, p.vy * e - GRAVITY * ek, p.spray, 0], i * 8);
    });
    this.field ||= S.target(big, big, ['RGBA16F', 'RGBA16F']);
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.field.fbo); gl.viewport(0, 0, big, big); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(this.parcel); gl.uniform1f(gl.getUniformLocation(this.parcel, 'uPixels'), big);
    gl.drawArrays(gl.POINTS, 0, list.length); gl.disable(gl.BLEND);
    S.out ||= S.target(size, size, ['RGBA8', 'RGBA8', 'RGBA16F']); S.outM ||= S.target(small, small, ['RGBA8', 'RGBA8', 'RGBA16F']);
    const read = (o, i, type, Arr) => { gl.readBuffer(gl.COLOR_ATTACHMENT0 + i); const d = new Arr(o.w * o.h * 4); gl.readPixels(0, 0, o.w, o.h, gl.RGBA, type, d); return d; };
    const draw = (o) => {
      gl.useProgram(this.shade); gl.bindFramebuffer(gl.FRAMEBUFFER, o.fbo); gl.viewport(0, 0, o.w, o.h);
      this.field.tex.forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(gl.getUniformLocation(this.shade, i ? 'uM' : 'uH'), i); });
      gl.uniform2f(gl.getUniformLocation(this.shade, 'uSize'), o.w, o.h); gl.uniform1f(gl.getUniformLocation(this.shade, 'uSpan'), span); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    draw(S.out); const a = read(S.out, 0, gl.UNSIGNED_BYTE, Uint8Array), b = read(S.out, 1, gl.UNSIGNED_BYTE, Uint8Array);
    draw(S.outM); return { a, b, m: read(S.outM, 2, gl.FLOAT, Float32Array) };
  }
}
