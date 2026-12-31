/** Two-bone IK and springs. Nothing here allocates after construction. */
import * as THREE from 'three';

const V = THREE.Vector3, Q = THREE.Quaternion;
const x = new V(), y = new V(), z = new V(), m = new THREE.Matrix4();
const dir = new V(), bend = new V(), mid = new V(), low = new V();

/** Rotation whose X axis is `a` and whose Y axis leans toward `b`. */
export function basis(out, a, b) {
  x.copy(a).normalize();
  y.copy(b).addScaledVector(x, -b.dot(x));
  if (y.lengthSq() < 1e-8) y.set(x.y, -x.x, 0.01).addScaledVector(x, -(x.y * x.x - x.x * x.y + 0.01 * x.z));
  y.normalize();
  z.crossVectors(x, y);
  return out.setFromRotationMatrix(m.makeBasis(x, y, z));
}

/** One limb: rest directions and the way its middle joint points, from which any pose can be built. */
export class Limb {
  constructor(root, joint, end, pole) {
    this.a = root.distanceTo(joint);
    this.b = joint.distanceTo(end);
    this.upInv = basis(new Q(), joint.clone().sub(root), pole).invert();
    this.loInv = basis(new Q(), end.clone().sub(joint), pole).invert();
  }

  /**
   * Bend so the end reaches `target` with the joint toward `pole` (a direction). Writes the upper and lower
   * rotations, and leaves the joint in `joint`. `soft` starts easing off before full stretch, so knees never snap.
   */
  solve(root, target, pole, upper, lower, joint, soft = 0.03) {
    dir.copy(target).sub(root);
    const L = this.a + this.b;
    let d = Math.max(1e-4, dir.length());
    dir.divideScalar(d);
    const s = L * soft;
    if (d > L - s) d = L - s * Math.exp(-(d - (L - s)) / s);
    d = Math.max(d, Math.abs(this.a - this.b) + 0.02);
    const c = (this.a * this.a + d * d - this.b * this.b) / (2 * d), h = Math.sqrt(Math.max(0, this.a * this.a - c * c));
    bend.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (bend.lengthSq() < 1e-8) bend.set(0, 0, 1);
    bend.normalize();
    joint.copy(root).addScaledVector(dir, c).addScaledVector(bend, h);
    mid.copy(joint).sub(root);
    low.copy(root).addScaledVector(dir, d).sub(joint);
    basis(upper, mid, bend).multiply(this.upInv);
    basis(lower, low, bend).multiply(this.loInv);
    return d;
  }
}

/** Damped spring on a number. */
export class Spring {
  constructor(freq = 6, damp = 1, v = 0) { this.w = freq * Math.PI * 2; this.d = damp; this.x = v; this.v = 0; this.goal = v; }
  step(dt, goal = this.goal) {
    this.goal = goal;
    // Semi-implicit steps stay stable for the stiff recoil springs at low frame rates.
    const n = Math.ceil(dt / 0.008), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (this.w * this.w * (goal - this.x) - 2 * this.d * this.w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  kick(v) { this.v += v; }
  set(v) { this.x = this.goal = v; this.v = 0; return v; }
}

export class Spring3 {
  constructor(freq = 6, damp = 1) { this.w = freq * Math.PI * 2; this.d = damp; this.x = new V(); this.v = new V(); }
  step(dt, goal) {
    const n = Math.ceil(dt / 0.008), h = dt / n, k = this.w * this.w * h, c = 2 * this.d * this.w * h;
    for (let i = 0; i < n; i++) {
      this.v.x += k * (goal.x - this.x.x) - c * this.v.x; this.v.y += k * (goal.y - this.x.y) - c * this.v.y; this.v.z += k * (goal.z - this.x.z) - c * this.v.z;
      this.x.addScaledVector(this.v, h);
    }
    return this.x;
  }
  set(v) { this.x.copy(v); this.v.set(0, 0, 0); return this.x; }
}

/** Frame-rate independent approach factor: `rate` is the share of the gap closed per second, exponentially. */
export const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
export const wrap = (a) => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };
