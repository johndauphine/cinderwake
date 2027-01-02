/** Decode a Blender part once. Every caller owns its attributes so it can
 * transform, merge or recolour the part without affecting other instances.
 * Positions and UVs use the full unsigned range of each axis. Split normals
 * are signed. A packed vertex is 16 bytes, followed by the triangle indices.
 */
import * as THREE from 'three';

export function meshFactory(count, low, span, packed) {
  let position, normal, uv, index;
  function unpack() {
    const bytes = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
    const data = new DataView(bytes.buffer);
    position = new Float32Array(count * 3);
    normal = new Float32Array(count * 3);
    uv = new Float32Array(count * 2);
    let offset = 0;
    function word() {
      const v = data.getUint16(offset, true);
      offset += 2;
      return v;
    }
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < 3; j++) position[3 * i + j] = low[j] + word() * span[j] / 65535;
      for (let j = 0; j < 2; j++) uv[2 * i + j] = low[j + 3] + word() * span[j + 3] / 65535;
      for (let j = 0; j < 3; j++) {
        normal[3 * i + j] = data.getInt16(offset, true) / 32767;
        offset += 2;
      }
    }
    index = new Uint16Array((data.byteLength - offset) / 2);
    for (let i = 0; i < index.length; i++) index[i] = word();
    packed = null;
  }
  return () => {
    if (!index) unpack();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position.slice(), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal.slice(), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv.slice(), 2));
    geometry.setIndex(new THREE.BufferAttribute(index.slice(), 1));
    return geometry;
  };
}
