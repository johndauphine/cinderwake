/**
 * Slag poured from a lip: one joined stream down to the floor. Every part of it falls from where the lip was when it left,
 * so a swinging trough bends the stream, and after the lip shuts the tail drops away instead of blinking off.
 * The meshes are always submitted, collapsed to nothing when idle, so the shader is built at load and never during play.
 */
import * as THREE from 'three';
import { RAMP, sceneBridge } from './glsl.js';

const COUNT = 2, ROWS = 34, SIDES = 12;
/** Remembered lip positions and the time between two of them. */
const PAST = 26, STEP = 0.045;
const SPEED = 1.1, GRAVITY = 9.81;
/** The stream starts this far inside the mouth, so its rounded end lies in the trough and not beside the lip. */
const BACK = 0.10;

const VERT = /* glsl */`
attribute vec2 aGrid;                     // down the stream 0..1, angle
uniform vec4 uLip[${PAST}];               // where the lip was, how open it was
uniform vec4 uFlow;                       // seconds to the floor, time since the last remembered lip, width, seed
uniform vec3 uAim; uniform float uTime, uFloor; uniform highp sampler3D uNoise;
varying vec3 vN, vW; varying vec4 vQ;     // round the stream (2), when this part left the lip, how long it has fallen
vec4 lipAt(float age){
  if (age < uFlow.y) return mix(uLip[0], uLip[1], age / max(uFlow.y, 1e-4));
  float s = 1.0 + (age - uFlow.y) / ${STEP}; int i = int(min(s, ${PAST - 2}.0));
  return mix(uLip[i], uLip[i + 1], clamp(s - float(i), 0.0, 1.0));
}
vec3 line(float age){ return lipAt(age).xyz + uAim * (${SPEED.toFixed(2)} * age - ${BACK.toFixed(2)}) + vec3(0.0, 0.03 - ${(GRAVITY / 2).toFixed(3)} * age * age, 0.0); }
void main(){
  float age = aGrid.x * uFlow.x, left = uTime - age; vec4 lip = lipAt(age);
  // The cross-section stands square to the stream as it hangs in the air, also while the lip swings.
  vec3 along = normalize(line(age + 0.02) - line(max(age - 0.02, 0.0))), across = normalize(cross(vec3(0.0, 1.0, 0.0), uAim));
  vec3 side = normalize(across - along * dot(across, along) + 0.15 * (uAim - along * dot(uAim, along))), front = cross(along, side);
  vec4 n = textureLod(uNoise, vec3(uFlow.w, left * 0.9, uFlow.w * 2.0), 0.0);
  // It thins as it speeds up, and swells and necks along its length. A closing lip starves it to ragged strings.
  float fall = aGrid.x, R = uFlow.z * 0.5 * mix(1.0, 0.40, smoothstep(0.0, 0.7, fall)) * (0.78 + 0.55 * n.r) * smoothstep(0.05, 0.85, lip.w - 0.35 * n.g * (1.0 - lip.w));
  // The first slag out runs ahead as a tapered tongue.
  R *= sqrt(clamp(0.5 * (lipAt(age + 0.04).w + lipAt(age + 0.11).w), 0.0, 1.0));
  // Further down the necks pull apart into strings and drops.
  float neck = textureLod(uNoise, vec3(uFlow.w * 3.0, left * 2.6, 0.3), 0.0).r; R *= mix(1.0, 1.35 * smoothstep(0.34, 0.58, neck), 0.9 * smoothstep(0.30, 0.90, fall));
  // It leaves the lip with a round end and narrow enough for the mouth (0.13 m to each side on the Saint).
  float nose = 1.0 - min(age / 0.09, 1.0); R *= sqrt(1.0 - nose * nose) * mix(0.42, 1.0, smoothstep(0.03, 0.26, age));
  R *= smoothstep(0.25, 0.0, uFloor - line(age).y);   // what has already landed belongs to the pool
  vec2 c = vec2(cos(aGrid.y), sin(aGrid.y));
  float lump = textureLod(uNoise, vec3(c * 0.22 + uFlow.w, left * 1.9), 0.0).b - 0.5;
  vec2 oval = mix(vec2(1.25, 0.45), vec2(1.0, 0.85), smoothstep(0.0, 0.35, fall));
  vec3 wander = (side * (n.g - 0.5) + front * (n.b - 0.5)) * 0.30 * fall;
  vW = line(age) + wander + (side * c.x * oval.x + front * c.y * oval.y) * R * (1.0 + lump * 0.9);
  // The foot spreads a little where it runs into the pool.
  vW += (side * c.x + uAim * c.y) * R * 0.9 * smoothstep(0.16, 0.0, vW.y - uFloor); vW.y = max(vW.y, uFloor);
  vN = normalize(side * c.x / oval.x + front * c.y / oval.y); vQ = vec4(c, left, age);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);   // a shut lip has no radius, so nothing is drawn
}`;

const FRAG = (b) => /* glsl */`
uniform highp sampler3D uNoise; uniform vec4 uFlow;
${b.fragment}
${RAMP}
varying vec3 vN, vW; varying vec4 vQ;
void main(){
  // The skin travels with the slag: long streaks of cooler scum over a bright body.
  vec4 n = texture(uNoise, vec3(vQ.xy * 0.45 + uFlow.w, vQ.z * 1.3)), m = texture(uNoise, vec3(vQ.xy * 1.1 + n.rg * 0.3, vQ.z * 3.4));
  float face = abs(dot(normalize(vN), normalize(cameraPosition - vW))), scum = smoothstep(0.40, 0.58, n.g * 0.5 + m.r * 0.5);
  float heat = mix(0.34, 1.05, smoothstep(0.10, 0.95, face)) - scum * (0.34 + 0.30 * vQ.w) + (m.b - 0.5) * 0.40;
  gl_FragColor = vec4(heatColor(max(heat, 0.25)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class PourPool {
  constructor(core, atlas, group, floorAt) {
    this.floorAt = floorAt;
    const geo = new THREE.BufferGeometry(), grid = [], idx = [], row = SIDES + 1;
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= SIDES; i++) grid.push((j / ROWS) ** 1.4, (i / SIDES) * Math.PI * 2);   // closer rows at the lip
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < SIDES; i++) { const a = j * row + i, c = a + row; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    geo.setAttribute('aGrid', new THREE.Float32BufferAttribute(grid, 2)); geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((grid.length / 2) * 3), 3)); geo.setIndex(idx);
    const fragmentShader = FRAG(sceneBridge());
    this.pours = Array.from({ length: COUNT }, (_, k) => {
      const q = { owner: null, held: false, open: 0, want: 0, age: 0, idle: 1e3, lip: Array.from({ length: PAST }, () => new THREE.Vector4(0, 0, 0, 0)), flow: new THREE.Vector4(0.6, 0, 0.3, 0.3 + k * 0.41), aim: new THREE.Vector3(0, 0, 1), floor: { value: 0 }, land: new THREE.Vector3(), landed: false, marked: false };
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        name: 'vfx-pour', vertexShader: VERT, fragmentShader, side: THREE.DoubleSide, forceSinglePass: true, transparent: true,
        uniforms: { uTime: core.uniforms.uTime, uNoise: { value: atlas.noise }, uLip: { value: q.lip }, uFlow: { value: q.flow }, uAim: { value: q.aim }, uFloor: q.floor },
      }));
      mesh.name = 'vfx-pour'; mesh.frustumCulled = false; mesh.renderOrder = 7;
      group.add(mesh);
      return q;
    });
  }

  /** Called every frame by the source while it pours. Returns the stream, or null when all are busy. */
  hold(owner, pos, dir, level, width) {
    const q = this.pours.find((p) => p.owner === owner) || this.pours.find((p) => !p.owner && p.idle > PAST * STEP);
    if (!q) return null;
    if (q.owner !== owner) { q.owner = owner; q.open = q.age = 0; q.landed = q.marked = false; for (const l of q.lip) l.set(pos.x, pos.y, pos.z, 0); }
    q.held = true; q.want = level; q.flow.z = width; q.lip[0].set(pos.x, pos.y, pos.z, q.open);
    // Only the heading counts: gravity sees to the rest.
    q.aim.set(dir.x, 0, dir.z); if (q.aim.lengthSq() < 1e-4) q.aim.set(0, 0, 1); q.aim.normalize();
    return q;
  }

  update(dt) {
    for (const q of this.pours) {
      const { lip, flow } = q;
      if (!q.held) { q.owner = null; q.want = 0; q.idle += dt; } else q.idle = 0;
      if (q.idle > PAST * STEP) { for (const l of lip) l.w = 0; continue; }
      q.held = false; q.age += dt; q.open += (q.want - q.open) * Math.min(1, dt * 10); lip[0].w = q.open;
      flow.y += dt;
      while (flow.y >= STEP) { flow.y -= STEP; for (let i = PAST - 1; i > 0; i--) lip[i].copy(lip[i - 1]); }
      const out = SPEED * flow.x - BACK, x = lip[0].x + q.aim.x * out, z = lip[0].z + q.aim.z * out;
      q.floor.value = this.floorAt(x, z) + 0.01; q.land.set(x, q.floor.value, z);
      // What is in the air left a lip that may have sunk since: the highest one still pouring sets how long the fall takes.
      let top = lip[0].y; for (const l of lip) if (l.w > 0.05 && l.y > top) top = l.y;
      flow.x = Math.min(Math.sqrt((2 * Math.max(top - q.floor.value, 0.05)) / GRAVITY), (PAST - 2) * STEP);
      q.landed = q.age >= flow.x + 0.05;
    }
  }

  clear() { for (const q of this.pours) { q.owner = null; q.held = false; q.idle = 1e3; for (const l of q.lip) l.w = 0; } }
}