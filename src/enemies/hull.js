/**
 * Hit volumes fitted to the sculpted shapes, so whatever can be seen can be shot and a redesign needs no new numbers.
 * Each rigid part becomes one or more padded boxes in its bone's space. A part is split while that saves enough empty
 * room: openings, gaps between legs and the hollow of a bent plate stay open.
 */
import * as THREE from 'three';

const KEEP = 0.93;      // split only if the two halves together take up less than this share of the whole
const NEAR = 0.08;
const LEAST = 0.05;     // metres; boxes smaller than this in every direction are not worth splitting

/** Part names come from the plate, else from spec.parts, else from the nearest parent that has one. */
export function partOf(spec, i) {
  for (let k = i; k >= 0; k = spec.rig.bones[k].parent) {
    const b = spec.rig.bones[k], name = b.plate?.part || spec.parts[b.name];
    if (name) return name;
  }
  return 'body';
}

/** Returns [{ bone: index, part, center, half }]. geo is any level of detail; pad is in metres. */
export function fitHull(geo, spec) {
  const pos = geo.attributes.position.array, bone = geo.attributes.aBone.array, index = geo.index.array, pad = spec.pad;
  const tris = spec.rig.bones.map(() => []), out = [];
  for (let i = 0; i < index.length; i += 3) tris[Math.round(bone[index[i]])].push(i);

  const bounds = (list) => {
    const b = new THREE.Box3(), v = new THREE.Vector3();
    for (const t of list) for (let k = 0; k < 3; k++) b.expandByPoint(v.fromArray(pos, index[t + k] * 3));
    return b;
  };
  const room = (b) => { const s = b.getSize(new THREE.Vector3()).addScalar(pad * 2); return s.x * s.y * s.z; };
  const middle = (t, axis) => (pos[index[t] * 3 + axis] + pos[index[t + 1] * 3 + axis] + pos[index[t + 2] * 3 + axis]) / 3;

  function split(list, box, depth, emit) {
    const size = box.getSize(new THREE.Vector3());
    let best = null;
    if (depth > 0 && Math.max(size.x, size.y, size.z) > LEAST) {
      for (let axis = 0; axis < 3; axis++) for (const at of [0.33, 0.5, 0.67]) {
        const cut = box.min.getComponent(axis) + size.getComponent(axis) * at, a = [], b = [];
        for (const t of list) (middle(t, axis) < cut ? a : b).push(t);
        if (!a.length || !b.length) continue;
        const ba = bounds(a), bb = bounds(b), cost = room(ba) + room(bb);
        if (!best || cost < best.cost) best = { cost, a, b, ba, bb };
      }
    }
    if (!best || best.cost > room(box) * KEEP) { emit(box); return; }
    split(best.a, best.ba, depth - 1, emit); split(best.b, best.bb, depth - 1, emit);
  }

  tris.forEach((list, i) => {
    // Pistons lie within the padding of the limb they drive.
    if (!list.length || /^(ram|rod|armRam|armRod)/.test(spec.rig.bones[i].name)) return;
    const part = partOf(spec, i);
    split(list, bounds(list), 5, (b) => out.push({ bone: i, part, center: b.getCenter(new THREE.Vector3()), half: b.getSize(new THREE.Vector3()).multiplyScalar(0.5).addScalar(pad) }));
  });
  return out;
}

/**
 * Share of the visible figure that a shot would register on. Rasterises the skinned mesh as the camera sees it on a
 * cols x rows grid laid over its outline, then casts one ray through every covered cell. spill is the
 * share of the empty cells more than NEAR metres clear of the figure that register too: shots that ought to miss.
 */
export function coverage(ctx, e, geo, cols = 90, rows = 120) {
  const cam = ctx.camera, pos = geo.attributes.position, bone = geo.attributes.aBone, index = geo.index.array, n = pos.count;
  const sx = new Float32Array(n), sy = new Float32Array(n), v = new THREE.Vector3(), seen = new Uint8Array(cols * rows);
  cam.updateMatrixWorld();
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (let i = 0; i < n; i++) {
    const b = Math.round(bone.getX(i)), k = e.pose.scale[b], p = e.pose.point(b, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k);
    v.set(p[0], p[1], p[2]).project(cam);
    sx[i] = v.x; sy[i] = v.y; x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
  }
  const gx = (x) => ((x - x0) / (x1 - x0)) * cols, gy = (y) => ((y - y0) / (y1 - y0)) * rows;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]], ax = gx(sx[a]), ay = gy(sy[a]), bx = gx(sx[b]), by = gy(sy[b]), cx = gx(sx[c]), cy = gy(sy[c]);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)); y + 0.5 <= Math.max(ay, by, cy) && y < rows; y++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)); x + 0.5 <= Math.max(ax, bx, cx) && x < cols; x++) {
      const px = x + 0.5, py = y + 0.5, u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, w = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
      if (u >= 0 && w >= 0 && u + w <= 1) seen[y * cols + x] = 1;
    }
  }
  const from = cam.getWorldPosition(new THREE.Vector3()), tall = 2 * Math.tan((cam.fov * Math.PI) / 360) * from.distanceTo(e.pos);
  const ry = Math.ceil(NEAR / ((tall * (y1 - y0)) / 2 / rows)), rx = Math.ceil(NEAR / ((tall * cam.aspect * (x1 - x0)) / 2 / cols));
  const close = (x, y) => {
    for (let j = Math.max(0, y - ry); j <= Math.min(rows - 1, y + ry); j++) for (let i = Math.max(0, x - rx); i <= Math.min(cols - 1, x + rx); i++) if (seen[j * cols + i]) return true;
    return false;
  };
  const out = { points: 0, hits: 0, empty: 0, stray: 0, parts: {} };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    v.set(x0 + ((x + 0.5) / cols) * (x1 - x0), y0 + ((y + 0.5) / rows) * (y1 - y0), 0.5).unproject(cam).sub(from).normalize();
    const h = ctx.systems.physics.raycast(from, v, 200, 2);
    const hit = h?.object === e;
    if (!seen[y * cols + x]) { if (!close(x, y)) { out.empty++; if (hit) out.stray++; } continue; }
    out.points++;
    if (hit) { out.hits++; out.parts[h.part] = (out.parts[h.part] || 0) + 1; }
  }
  out.share = out.hits / Math.max(1, out.points); out.spill = out.stray / Math.max(1, out.empty);
  return out;
}
