/**
 * Where water stands on the yard floor. The floor shader decides that from two taps of the shared noise (MT_PUDDLE in
 * materials/surface.js); the same sum is drawn once at load into a small map and read back, so a shot, a step or a clot
 * of slag can ask the floor what the player sees there.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HALF_X, HALF_Z } from '../world/layout.js';

const CELL = 0.125, WET = 0.75;   // metres per texel; the floor's share of the rain (basaltFloor in materials/index.js)
const W = Math.round(2 * HALF_X / CELL), H = Math.round(2 * HALF_Z / CELL);

/** Resolves to depth(point): above 0 in a puddle, rising to 1 well inside it; 0 on wet stone. Needs the materials' value noise. */
export async function readPuddles(renderer, noise) {
  const target = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false });
  const material = new THREE.ShaderMaterial({
    uniforms: { uNoise: { value: noise } }, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D uNoise; varying vec2 vUv;
      void main(){
        vec2 p = (vUv * 2.0 - 1.0) * vec2(${HALF_X.toFixed(1)}, ${HALF_Z.toFixed(1)});
        float bowl = textureLod(uNoise, p * 0.071, 0.0).a + textureLod(uNoise, p * 0.43 + 0.2, 0.0).a * 0.16 - mix(0.9, -0.02, ${WET});
        gl_FragColor = vec4(clamp(bowl * 4.0, 0.0, 1.0));
      }`,
  });
  const quad = new FullScreenQuad(material), before = renderer.getRenderTarget(), raw = new Uint8Array(W * H * 4), depth = new Uint8Array(W * H);
  renderer.setRenderTarget(target); quad.render(renderer); renderer.setRenderTarget(before);
  await renderer.readRenderTargetPixelsAsync(target, 0, 0, W, H, raw);
  for (let i = 0; i < depth.length; i++) depth[i] = raw[i * 4];
  quad.dispose(); material.dispose(); target.dispose();
  // The shader skews the plan by the height, so the noise differs from deck to deck.
  return (p) => {
    const i = Math.floor((p.x + p.y * 0.37 + HALF_X) / CELL), j = Math.floor((p.z + p.y * 0.71 + HALF_Z) / CELL);
    return i < 0 || j < 0 || i >= W || j >= H ? 0 : depth[j * W + i] / 255;
  };
}
