/**
 * Point lights for every lit material, in one uniform block that is written once per frame. three does not see them: it
 * would send each lamp to each program again, and would build other programs for every number of lamps. shared.js makes
 * the shaders read `CwLamps`; three leaves the block alone, and a program's blocks use binding point 0 unless told otherwise.
 */
import * as THREE from 'three';

const MAX = 64;
const at = new THREE.Vector3();

export function createLamps(renderer) {
  const gl = renderer.getContext(), data = new Float32Array(4 + MAX * 8), list = [];
  const buffer = gl.createBuffer();
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buffer);
  gl.bufferData(gl.UNIFORM_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  return {
    /** Visible lamps in scene order, collected anew every frame. */
    list,
    /** Positions are in view space and colours carry the intensity, as in three's own lamps. */
    write(camera) {
      const n = Math.min(list.length, MAX);
      for (let i = 0; i < n; i++) {
        const l = list[i], o = 4 + i * 4, c = o + MAX * 4;
        at.setFromMatrixPosition(l.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        data[o] = at.x; data[o + 1] = at.y; data[o + 2] = at.z; data[o + 3] = l.distance;
        data[c] = l.color.r * l.intensity; data[c + 1] = l.color.g * l.intensity; data[c + 2] = l.color.b * l.intensity; data[c + 3] = l.decay;
      }
      data[0] = n;
      list.length = 0;
      gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data);
    },
    dispose() { gl.deleteBuffer(buffer); },
  };
}

/** The block's GLSL. Its size is fixed, so every program agrees on it however many lamps the scene has. */
export const LAMP_BLOCK = /* glsl */`
layout( std140 ) uniform CwLamps { vec4 cwLampCount; vec4 cwLampAt[ ${MAX} ]; vec4 cwLampCol[ ${MAX} ]; };`;
