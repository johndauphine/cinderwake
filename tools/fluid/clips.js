/**
 * What gets simulated. Each clip gives the grid, the gas source (GLSL), the constants for the solver, when frames are
 * taken and how they are drawn. `loop` clips record past the end and fade the tail into the head, so they repeat.
 */
const LUMPY = /* glsl */`
float lumpy(vec3 p, vec3 c, float r, float seed){ vec3 d = p - c; vec4 n = noise(normalize(d + 1e-4) * 0.42 + seed), m = noise(d * 1.6 + seed * 2.3); return length(d) - r * (0.62 + 0.95 * (n.r - 0.18) + 0.5 * (m.a - 0.5)); }`;

/** Nozzle at the lower edge blowing up. The speed varies across the mouth and with time, which starts the break-up. */
const NOZZLE = (radius, speed, soot, temp, extra = '') => /* glsl */`
void source(vec3 p, inout vec3 v, inout vec4 s){
  float r = length(p.xz), on = smoothstep(${radius}, ${radius} * 0.6, r) * smoothstep(0.10, 0.05, p.y - uBase);
  vec4 n = noise(vec3(p.xz * 3.0, uT * 2.3)); ${extra}
  v = mix(v, vec3((n.rg - 0.5) * 0.35, 1.0 + (n.b - 0.5) * 0.9).xzy * ${speed}, on);
  s.r = mix(s.r, ${soot} * (0.6 + 0.8 * n.a), on); s.g = mix(s.g, ${temp}, on);
}`;

const CALM = { uBurn: 0, uHeat: 0, uSoot: 0, uExpand: 0, uCool: 0, uChill: 0, uFade: 0, uLift: 0, uWeight: 0, uSwirl: 0, uTurb: 0, uGrain: 0.8, uDrag: 0, uSkin: 0 };

/** Flash shapes: [spread of the cone, length of the longest tongue, how many directions it breaks into, lean]. */
const FLASH = [[0.55, 0.95, 1.5, 0.0], [0.85, 0.72, 2.2, 0.15], [0.40, 1.15, 1.2, -0.10], [0.95, 0.85, 2.8, -0.2], [0.65, 1.0, 1.9, 0.22], [0.75, 0.66, 1.3, -0.05]];
const muzzle = (i, side) => {
  const [spread, reach, split, lean] = FLASH[i], seed = (0.13 + i * 0.317).toFixed(3);
  return {
    n: [144, 176, 144], base: -1, dt: 1 / 1500, times: [0.020], source: /* glsl */`${LUMPY}
    void source(vec3 p, inout vec3 v, inout vec4 s){
      if (uT > 0.0) return;
      // Burning gas already thrown clear of the bore: uneven tongues, each flying outward faster the further it is.
      vec3 q = p - vec3(0.0, uBase - 0.03, 0.0); q.x -= ${lean.toFixed(2)} * q.y; float r = length(q); vec3 d = q / max(r, 1e-4);
      vec4 n = noise(d * ${(split * 0.42).toFixed(3)} + ${seed}), m = noise(d * ${(split * 1.1).toFixed(3)} + ${seed} * 2.7), g = noise(q * vec3(2.6, 1.3, 2.6) + ${seed} * 5.0);
      float cone = smoothstep(1.0 - ${spread.toFixed(2)} * 1.15, 1.0, d.y), tongue = smoothstep(0.30, 0.68, n.r * 0.65 + m.g * 0.42);
      float len = ${(reach * 0.52).toFixed(3)} * (0.30 + 0.95 * tongue) * (0.14 + 0.95 * cone), in_ = smoothstep(len, len * 0.6, r + (g.a - 0.5) * 0.16) * smoothstep(0.12, 0.34, g.r + 0.35 * (1.0 - r / len));
      s = vec4(0.3, 1.75 - 0.95 * r / len, 0.35, 0.0) * in_; v = d * r * (26.0 + 34.0 * tongue) * smoothstep(len * 1.25, len * 0.8, r);
    }`,
    k: { ...CALM, uBurn: 60, uHeat: 0.5, uSoot: 0.1, uExpand: 0.5, uCool: 2.5, uChill: 5, uSkin: 90, uSwirl: 14, uTurb: 900, uGrain: 1.3, uDrag: 4 },
    look: { uSmoke: 0.8, uFlame: 13, uGlow: 0.70, uDeep: 1, uRoot: side ? 1 : 0, uTop: side ? 0 : 1, uCrisp: 1.5 },
    view: side ? [0, 0, 1, i * 1.3] : [0, -0.35, 0.80, 0],
  };
};
const blast = (turn) => ({
  n: [176, 176, 176], base: -1, floor: true, dt: 1 / 240, iterations: 70, times: Array.from({ length: 16 }, (_, i) => 0.025 + 1.75 * (i / 15) ** 1.8), power: 1.8,
  source: /* glsl */`${LUMPY}
  void source(vec3 p, inout vec3 v, inout vec4 s){
    if (uT > 0.0) return;
    vec3 c = vec3(0.0, -0.84, 0.0); float d = lumpy(p, c, 0.25, 0.37), in_ = smoothstep(0.03, -0.05, d);
    vec4 n = noise(normalize(p - c) * 0.55 + 0.21);
    s = vec4(0.15 * in_, 1.25 * in_, in_ * (0.6 + 0.9 * n.g), 0.0); v = normalize(p - c) * in_ * (1.0 + 6.0 * smoothstep(0.42, 0.75, n.r));
  }`,
  k: { ...CALM, uBurn: 9, uHeat: 1.7, uSoot: 1.5, uExpand: 2.1, uCool: 0.35, uChill: 0.55, uSkin: 42, uFade: 0.55, uLift: 2.0, uSwirl: 9, uTurb: 9, uGrain: 1.1, uDrag: 0.8 },
  look: { uSmoke: 24, uFlame: 5, uGlow: 0.66, uDeep: 0.30, uRoot: 1, uCrisp: 0.6 }, view: [0, 0, 1, turn],
});

export const CLIPS = {
  blast: blast(0.4), blastB: blast(2.3),
  /** A loose ball of burning gas that rolls up into smoke. The view climbs with it. */
  puff: {
    n: [160, 232, 160], base: -1.3, dt: 1 / 160, times: Array.from({ length: 14 }, (_, i) => 0.05 + 1.5 * (i / 13) ** 1.4), power: 1.4,
    source: /* glsl */`${LUMPY}
    void source(vec3 p, inout vec3 v, inout vec4 s){
      if (uT > 0.0) return;
      float d = lumpy(p, vec3(0.0, -0.42, 0.0), 0.34, 0.71), in_ = smoothstep(0.03, -0.08, d); vec4 n = noise(p * 0.9 + 0.3);
      s = vec4(0.35 * in_, 1.0 * in_, in_ * 0.8 * n.g, 0.0); v = (p - vec3(0.0, -0.42, 0.0)) * in_ * 3.5 * n.r + (n.rgb - 0.5) * 2.5 * in_;
    }`,
    k: { ...CALM, uBurn: 7, uHeat: 0.9, uSoot: 1.4, uExpand: 1.7, uCool: 0.4, uChill: 0.8, uSkin: 40, uFade: 0.7, uLift: 2.1, uSwirl: 9, uTurb: 12, uGrain: 1.5, uDrag: 0.4 },
    look: { uSmoke: 17, uFlame: 4, uGlow: 0.66, uDeep: 0.32, uCrisp: 0.7 }, view: (t) => [0, -0.34 + 0.55 * Math.min(t / 1.3, 1), 0.86, 0.9],
  },
  /** Standing plume of soot over something that keeps burning. */
  column: {
    n: [128, 224, 128], base: -1, dt: 1 / 120, warm: 3.4, loop: 10, blend: 4, every: 0.075, source: NOZZLE('0.15', '1.5', '1.0', '0.9', 'on *= 0.3 + 1.3 * n.g;'),
    k: { ...CALM, uChill: 0.18, uFade: 0.30, uLift: 4.2, uSwirl: 6, uTurb: 5, uGrain: 1.0, uDrag: 0.15 },
    look: { uSmoke: 11, uFlame: 0, uGlow: 0, uRoot: 1, uCrisp: 0.6 }, view: [0, 0.2, 1.2, 0],
  },
  /** Pressurised steam: fast, white, widening evenly from the port. */
  steam: {
    n: [128, 224, 128], base: -1, dt: 1 / 420, warm: 0.62, loop: 10, blend: 4, every: 0.017, source: NOZZLE('0.055', '17.0', '1.35', '0.0', 'on = smoothstep(0.055, 0.03, r) * smoothstep(0.14, 0.08, p.y - uBase); v.xz += on * p.xz * 60.0;'),
    k: { ...CALM, uFade: 2.2, uSwirl: 4, uTurb: 40, uGrain: 1.2, uDrag: 0.1 },
    look: { uSmoke: 8, uFlame: 0, uGlow: 0, uRoot: 1, uCrisp: 0.8 }, view: [0, 0.2, 1.2, 0],
  },
  /** Open fire standing on its fuel. */
  flame: {
    n: [144, 208, 144], base: -1, dt: 1 / 170, warm: 1.5, loop: 14, blend: 5, every: 0.040,
    source: /* glsl */`void source(vec3 p, inout vec3 v, inout vec4 s){
      vec4 n = noise(vec3(p.xz * 0.6, uT * 0.40)), m = noise(vec3(p.xz * 1.4, uT * 0.9 + 0.4));
      float r = length(p.xz), on = smoothstep(0.46, 0.20, r + (n.r - 0.5) * 0.7) * smoothstep(0.10, 0.03, p.y - uBase) * smoothstep(0.38, 0.58, n.g * 0.75 + m.r * 0.3);
      s.b = max(s.b, on * 1.1); s.g = max(s.g, on * 0.75); v.y = mix(v.y, 0.9, on * 0.5);
    }`,
    k: { ...CALM, uBurn: 5.0, uHeat: 1.7, uSoot: 0.10, uExpand: 0.35, uCool: 2.0, uChill: 1.9, uSkin: 8, uFade: 2.0, uLift: 9.5, uSwirl: 3.5, uTurb: 9, uGrain: 0.8, uDrag: 0.1 },
    look: { uSmoke: 0.5, uFlame: 11, uGlow: 0.66, uRoot: 1, uCrisp: 0.4 }, view: [0, 0.02, 1, 0.5],
  },
  /** Grit and powder knocked out of a surface: fast fingers first, then a low cloud that sinks. */
  dust: {
    n: [160, 160, 160], base: -1, floor: true, dt: 1 / 260, times: Array.from({ length: 12 }, (_, i) => 0.012 + 0.85 * (i / 11) ** 1.8), power: 1.8,
    source: /* glsl */`void source(vec3 p, inout vec3 v, inout vec4 s){
      if (uT > 0.0) return;
      // Thrown all at once in a wide low cone: uneven fingers, each faster the further out it starts.
      vec3 q = p - vec3(0.0, uBase - 0.02, 0.0); float r = length(q); vec3 d = q / max(r, 1e-4);
      vec4 n = noise(d * 0.75 + 0.17), m = noise(d * 2.1 + 0.5), g = noise(q * 2.4 + 0.3);
      float finger = smoothstep(0.34, 0.70, n.r * 0.6 + m.g * 0.45), len = 0.30 * (0.35 + 0.95 * finger) * (0.55 + 0.45 * smoothstep(0.0, 0.5, d.y));
      float in_ = smoothstep(len, len * 0.5, r + (g.a - 0.5) * 0.14);
      s.r = in_ * (0.35 + 1.0 * g.r) * (1.0 - 0.5 * r / len); v = d * vec3(1.15, 0.9, 1.15) * r * (26.0 + 30.0 * finger) * smoothstep(len * 1.3, len * 0.8, r);
    }`,
    k: { ...CALM, uFade: 1.5, uWeight: 1.4, uSwirl: 9, uTurb: 40, uGrain: 1.3, uDrag: 4.5 },
    look: { uSmoke: 9, uFlame: 0, uGlow: 0, uRoot: 1, uCrisp: 1.6 }, view: [0, 0, 1, 0.3],
  },
};
for (let i = 0; i < 6; i++) { CLIPS[`muzzle${i}`] = muzzle(i, true); CLIPS[`star${i}`] = muzzle(i, false); }
for (let i = 0; i < 4; i++) CLIPS[`splash${i}`] = { water: i, times: [0.045, 0.12, 0.22, 0.35, 0.52] };
