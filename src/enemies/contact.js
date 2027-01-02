/** A soft dark patch under every foot that is near the ground, so that figures stand on the floor in shade as well as in sun. */
import * as THREE from 'three';

const MAX = 184;
const TOES = [0, 2.2, -2.2];
/** Half width and half length of the patch, and how far forward of the foot joint it lies. */
const SOLE = { shard: [0.12, 0.13, 0], potter: [0.17, 0.25, 0.05], bellows: [0.3, 0.4, 0.06], saint: [0.5, 0.5, 0] };

export function createContact(ground) {
  const material = new THREE.ShaderMaterial({
    name: 'kiln-contact',
    vertexShader: 'varying vec2 vAt; varying float vDark; void main() { vAt = position.xz; vDark = instanceMatrix[1][1]; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position.x, 0.0, position.z, 1.0); }',
    fragmentShader: 'varying vec2 vAt; varying float vDark; void main() { float d = 1.0 - clamp(length(vAt), 0.0, 1.0); gl_FragColor = vec4(vec3(1.0 - vDark * d * d * (3.0 - 2.0 * d)), 1.0); }',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), material, MAX);
  mesh.name = material.name; mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.count = 0;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  return {
    mesh,
    /** Call once a frame with everyone who stands on their own feet. */
    update(list, eyes) {
      let n = 0;
      for (const e of list) {
        const sole = SOLE[e.type];
        if (!sole || e.rise > 0.3 || e.pos.distanceToSquared(eyes) > 1600) continue;
        const sin = Math.sin(e.yaw), cos = Math.cos(e.yaw);
        q.setFromAxisAngle(up, e.yaw);
        for (let i = 0; i < e.spec.homes.length && n < MAX; i++) {
          const k = i * 3, x = e.tread[k] + sin * sole[2], z = e.tread[k + 2] + cos * sole[2], y = ground(x, z), off = Math.abs(e.tread[k + 1] - y), dark = 0.72 * Math.max(0, 1 - off / 0.3) ** 1.6;
          if (dark < 0.01) continue;
          const wide = 1 + off * 1.5;
          mesh.setMatrixAt(n++, m.compose(p.set(x, y + 0.012, z), q, s.set(sole[0] * wide, dark, sole[1] * wide)));
          if (e.type === 'saint' && off < 0.12) {
            for (let j = 0; j < TOES.length && n < MAX; j++) {
              const a = e.holds[i].heading + TOES[j], dx = Math.sin(a) * 0.36, dz = Math.cos(a) * 0.36;
              mesh.setMatrixAt(n++, m.compose(p.set(x + dx, y + 0.012, z + dz), q, s.set(0.21, dark * 0.72, 0.21)));
            }
          }
        }
      }
      mesh.count = n;
      if (n) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
