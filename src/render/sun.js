/**
 * The sun and its two-cascade shadow atlas. three renders the casters (so customDepthMaterial, skinning, instancing
 * and alpha test all work); this class only decides where the two shadow cameras look.
 */
import * as THREE from 'three';
import { U } from './shared.js';
import { CasterFilter, setView } from './cull.js';

const WIDE = [{ half: 34, ahead: 20, smallest: 0.05 }]; // low tier: one cascade for everything
const CASCADES = [
  { half: 13, ahead: 9, smallest: 0 }, // sharp, around the player
  { half: 46, ahead: 20, smallest: 0.09 }, // the rest of the arena; parts under two texels wide leave no shadow here
];
const REACH = 95; // metres towards the sun that can still cast
const DEPTH = 150;

const FIGURE = new THREE.Vector3(2, 2.4, 2); // half size of a generous box around any skinned figure
const at = new THREE.Vector3();
const right = new THREE.Vector3(), up = new THREE.Vector3(), dir = new THREE.Vector3();
const eye = new THREE.Vector3(), fwd = new THREE.Vector3(), centre = new THREE.Vector3(), look = new THREE.Vector3();

class SunShadow extends THREE.LightShadow {
  constructor(size, cascades) {
    super(new THREE.OrthographicCamera(-1, 1, 1, -1, 0, DEPTH));
    this.mapSize.set(size, size);
    this._frameExtents.set(2, 1);
    this.cascades = cascades;
    this._viewportCount = cascades.length;
    this._viewports = [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(1, 0, 1, 1)];
    // A second bit makes three honour these layers instead of the view camera's.
    this.camera.layers.mask = 1 | (1 << 30);
    this.figures = []; // skinned casters, which three never culls
    this.views = cascades.map(({ half, smallest }, i) => {
      const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0, DEPTH);
      camera.updateProjectionMatrix();
      return { camera, frustum: new CasterFilter(i, half, smallest) };
    });
    if (cascades.length > 1) this.views[1].frustum.inner = this.views[0].frustum;
    // A second cascade that is never drawn must also never be sampled.
    else U.cwSunMat.value[1].makeScale(0, 0, 0).setPosition(9, 9, 9);
  }

  getCamera(i) { return this.views[i].camera; }

  /** three calls this right before it draws cascade i, so skinned figures can be switched per cascade here. */
  getFrustum(i = 0) {
    const f = this.views[i].frustum;
    for (const o of this.figures) {
      at.setFromMatrixPosition(o.skeleton.bones[0].matrixWorld);
      o.castShadow = f.test(at, FIGURE);
    }
    return f;
  }

  /** Call after the shadow pass. */
  release() {
    for (const o of this.figures) o.castShadow = true;
    this.figures.length = 0;
  }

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

    setView(camera);
    const list = this.cascades, last = list.length - 1;
    for (let i = 0; i <= last; i++) {
      const { half, ahead } = list[i];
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
      const f = this.views[i].frustum;
      f.right.copy(right); f.up.copy(up); f.dir.copy(dir); f.centre.copy(centre);
      this._updateMatrix(cam, U.cwSunMat.value[i], this.views[i].frustum, this._viewports[i]);
    }
    U.cwSunTexel.value.set((2 * list[0].half) / this.mapSize.x, (2 * list[last].half) / this.mapSize.x,
      0.5 / this.mapSize.x, 1 / this.mapSize.y);
    this.matrix.copy(U.cwSunMat.value[last]);
  }
}

export const SHADOW_DEPTH = DEPTH;
/** How coarse a static caster may be in each cascade: about two texels of a 2048 map. */
const PROXY_LEVELS = [{ cell: 0.05, smallest: 0.018 }, { cell: 0.14, smallest: CASCADES[1].smallest }];
export const proxyLevels = (sun) => (sun.shadow.cascades.length > 1 ? PROXY_LEVELS : [{ cell: 0.1, smallest: WIDE[0].smallest }]);

export function createSun(ctx, wide) {
  const sun = new THREE.DirectionalLight(0xffa56b, 7.5);
  sun.name = 'sun';
  // Low over the seaward wall at -Z and a little to the left, so shadows rake across the hall.
  sun.position.set(-24, 19, -62);
  sun.castShadow = true;
  sun.shadow = new SunShadow(ctx.q.shadowSize, wide ? WIDE : CASCADES);
  ctx.scene.add(sun, sun.target);
  return sun;
}

export function syncSun(sun) {
  U.cwSunDir.value.copy(dir.setFromMatrixPosition(sun.matrixWorld)
    .sub(look.setFromMatrixPosition(sun.target.matrixWorld))).normalize();
  U.cwSunCol.value.copy(sun.color).multiplyScalar(sun.visible ? sun.intensity : 0);
  if (sun.shadow.map) U.cwSunAtlas.value = sun.shadow.map.depthTexture;
}
