/**
 * The sun and its two-cascade shadow atlas. three renders the casters (so customDepthMaterial, skinning, instancing
 * and alpha test all work); this class only decides where the two shadow cameras look.
 */
import * as THREE from 'three';
import { U } from './shared.js';

const CASCADES = [
  { half: 13, ahead: 9 }, // sharp, around the player
  { half: 46, ahead: 20 }, // the rest of the arena
];
const REACH = 95; // metres towards the sun that can still cast
const DEPTH = 150;

const right = new THREE.Vector3(), up = new THREE.Vector3(), dir = new THREE.Vector3();
const eye = new THREE.Vector3(), fwd = new THREE.Vector3(), centre = new THREE.Vector3(), look = new THREE.Vector3();

class SunShadow extends THREE.LightShadow {
  constructor(size) {
    super(new THREE.OrthographicCamera(-1, 1, 1, -1, 0, DEPTH));
    this.mapSize.set(size, size);
    this._frameExtents.set(2, 1);
    this._viewportCount = 2;
    this._viewports = [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(1, 0, 1, 1)];
    // A second bit makes three honour these layers instead of the view camera's.
    this.camera.layers.mask = 1 | (1 << 30);
    this.views = CASCADES.map(({ half }) => {
      const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0, DEPTH);
      camera.updateProjectionMatrix();
      return { camera, frustum: new THREE.Frustum() };
    });
  }

  getCamera(i) { return this.views[i].camera; }

  getFrustum(i = 0) { return this.views[i].frustum; }

  updateMatrices(light, camera) {
    dir.setFromMatrixPosition(light.matrixWorld).sub(look.setFromMatrixPosition(light.target.matrixWorld));
    if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
    dir.normalize();
    right.set(0, 1, 0).cross(dir);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    right.normalize();
    up.crossVectors(dir, right);

    eye.setFromMatrixPosition(camera.matrixWorld);
    fwd.set(0, 0, -1).transformDirection(camera.matrixWorld);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
    fwd.normalize();

    for (let i = 0; i < CASCADES.length; i++) {
      const { half, ahead } = CASCADES[i];
      const cam = this.views[i].camera;
      centre.copy(eye).addScaledVector(fwd, ahead);
      centre.y = Math.min(centre.y, 4) * 0.5;
      // Move in whole texels, otherwise shadow edges crawl as the camera moves.
      const texel = (2 * half) / this.mapSize.x;
      const x = centre.dot(right), y = centre.dot(up);
      centre.addScaledVector(right, Math.round(x / texel) * texel - x);
      centre.addScaledVector(up, Math.round(y / texel) * texel - y);
      const z = centre.dot(dir);
      centre.addScaledVector(dir, Math.round(z) - z + REACH);
      cam.matrixAutoUpdate = false;
      cam.matrix.makeBasis(right, up, dir).setPosition(centre);
      cam.matrix.decompose(cam.position, cam.quaternion, cam.scale);
      cam.updateMatrixWorld(true);
      this._updateMatrix(cam, U.cwSunMat.value[i], this.views[i].frustum, this._viewports[i]);
    }
    U.cwSunTexel.value.set((2 * CASCADES[0].half) / this.mapSize.x, (2 * CASCADES[1].half) / this.mapSize.x,
      0.5 / this.mapSize.x, 1 / this.mapSize.y);
    this.matrix.copy(U.cwSunMat.value[1]);
  }
}

export const SHADOW_DEPTH = DEPTH;

export function createSun(ctx) {
  const sun = new THREE.DirectionalLight(0xffa56b, 7.5);
  sun.name = 'sun';
  // Low over the seaward wall at -Z and a little to the left, so shadows rake across the hall.
  sun.position.set(-24, 19, -62);
  sun.castShadow = true;
  sun.shadow = new SunShadow(ctx.q.shadowSize);
  ctx.scene.add(sun, sun.target);
  return sun;
}

export function syncSun(sun) {
  U.cwSunDir.value.copy(dir.setFromMatrixPosition(sun.matrixWorld)
    .sub(look.setFromMatrixPosition(sun.target.matrixWorld))).normalize();
  U.cwSunCol.value.copy(sun.color).multiplyScalar(sun.visible ? sun.intensity : 0);
  if (sun.shadow.map) U.cwSunAtlas.value = sun.shadow.map.depthTexture;
}
