/**
 * Decides which casters matter to each shadow cascade, and which meshes the camera can see. three tests one bounding
 * sphere per mesh; the hall is merged into 34 m sectors, so boxes and the direction of the light reject far more.
 */
import * as THREE from 'three';

const FLOOR = -6; // nothing receives a shadow below this height
const PAD = 0.5; // metres kept around every test, wider than the widest penumbra
const planes = Array.from({ length: 6 }, () => new THREE.Plane());
const vp = new THREE.Matrix4(), view = new THREE.Frustum(), known = new WeakMap(), sphere = new THREE.Sphere();

/** World box (centre c, half size h) and the radius of one part, cached until the object or its vertices change. */
function bounds(o) {
  const g = o.geometry, e = o.matrixWorld.elements, version = g.attributes.position.version;
  let b = known.get(o);
  if (b && b.still) return b;
  if (!b) known.set(o, b = { c: new THREE.Vector3(), h: new THREE.Vector3(), part: 0, at: new Float32Array(16).fill(NaN), g: null, version: -1 });
  let same = b.g === g && b.version === version;
  for (let i = 0; same && i < 16; i++) same = b.at[i] === Math.fround(e[i]);
  if (same) return b;
  if (b.g !== g || b.version !== version) { b.box = null; b.g = g; b.version = version; }
  b.at.set(e);
  if (!g.boundingSphere) g.computeBoundingSphere();
  b.part = g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
  if (o.boundingSphere !== undefined) {
    if (o.boundingSphere === null) o.computeBoundingSphere();
    sphere.copy(o.boundingSphere).applyMatrix4(o.matrixWorld);
    b.c.copy(sphere.center); b.h.setScalar(sphere.radius);
    return b;
  }
  if (!b.box) b.box = new THREE.Box3().setFromBufferAttribute(g.attributes.position);
  const { min, max } = b.box, x = (max.x - min.x) / 2, y = (max.y - min.y) / 2, z = (max.z - min.z) / 2;
  b.c.set(min.x + x, min.y + y, min.z + z).applyMatrix4(o.matrixWorld);
  b.h.set(Math.abs(e[0]) * x + Math.abs(e[4]) * y + Math.abs(e[8]) * z, Math.abs(e[1]) * x + Math.abs(e[5]) * y + Math.abs(e[9]) * z,
    Math.abs(e[2]) * x + Math.abs(e[6]) * y + Math.abs(e[10]) * z);
  return b;
}

const stay = () => {};
/** For pieces that never move or change: their world matrix and bounds are worked out once. */
export function holdStill(o) {
  o.updateMatrixWorld(true);
  bounds(o).still = true;
  o.updateMatrixWorld = stay;
}

const spread = (n, h) => Math.abs(n.x) * h.x + Math.abs(n.y) * h.y + Math.abs(n.z) * h.z;

export function setView(camera) {
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  view.setFromProjectionMatrix(vp, camera.coordinateSystem);
  for (let i = 0; i < 6; i++) planes[i].copy(view.planes[i]);
}

/** Can the camera see the box, or, with `dir`, any air or surface that the box shades? */
function seen(c, h, dir) {
  const len = dir ? Math.min(Math.max(c.y + h.y - FLOOR, 0) / Math.max(dir.y, 0.05), 150) : 0;
  for (let i = 0; i < 6; i++) {
    const n = planes[i].normal, d = planes[i].distanceToPoint(c) + spread(n, h) + PAD;
    if (d < 0 && (!dir || d - n.dot(dir) * len < 0)) return false;
  }
  return true;
}

/** Stands in for the frustum three asks about each caster. */
export class CasterFilter extends THREE.Frustum {
  constructor(cascade, half, smallest) {
    super();
    this.cascade = cascade;
    this.half = half; this.smallest = smallest; this.inner = null; this.reach = 0;
    this.right = new THREE.Vector3(); this.up = new THREE.Vector3(); this.dir = new THREE.Vector3(); this.centre = new THREE.Vector3();
  }

  /** Is the shadow of this box entirely inside the area where the sharp cascade is always used? */
  covers(c, h) {
    const lim = this.half * 0.86 - PAD, x = this.right.dot(c) - this.right.dot(this.centre), y = this.up.dot(c) - this.up.dot(this.centre);
    return Math.abs(x) + spread(this.right, h) < lim && Math.abs(y) + spread(this.up, h) < lim;
  }

  test(c, h) {
    const x = this.right.dot(c) - this.right.dot(this.centre), y = this.up.dot(c) - this.up.dot(this.centre);
    if (Math.abs(x) - spread(this.right, h) > this.half + PAD || Math.abs(y) - spread(this.up, h) > this.half + PAD) return false;
    if (this.inner && this.inner.covers(c, h)) return false;
    return seen(c, h, this.dir);
  }

  intersectsObject(o) {
    const only = o.userData.cwCascade;
    if (only !== undefined && only !== this.cascade) return false;
    const b = bounds(o);
    return b.part >= this.smallest && this.test(b.c, b.h);
  }
}

/** Hides static meshes outside the view for the prepass and main pass. Returns how many went into `out`. */
export function hideUnseen(list, count, out) {
  let n = 0;
  for (let i = 0; i < count; i++) {
    const o = list[i], b = bounds(o);
    if (!seen(b.c, b.h, null)) { o.visible = false; out[n++] = o; }
  }
  return n;
}
