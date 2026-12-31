/**
 * Draws every live enemy of one type together: one instanced mesh per level of detail, one draw per material.
 * Poses live in a float texture, one row per enemy and four texels per bone (3x4 matrix, then state), so cost does
 * not grow with the number of enemies. Shadows use a single merged draw of the light mesh.
 */
import * as THREE from 'three';

export class Crowd {
  constructor(ctx, surfaces, lods, bones, max) {
    this.max = max;
    this.bones = bones;
    // Two textures take turns, so last frame's pose is always at hand for motion vectors.
    this.tex = [0, 1].map(() => { const t = new THREE.DataTexture(new Float32Array(bones * 16 * max), bones * 4, max, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; });
    this.turn = 0;
    this.age = 0;
    this.uBones = { value: this.tex[0] };
    this.uPrev = { value: this.tex[1] };
    this.free = Array.from({ length: max }, (_, i) => max - 1 - i);
    const mats = surfaces.set(this.uBones, this.uPrev);
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    this.lods = lods.map((geo) => this.mesh(geo, mats));
    this.shadow = this.mesh(lods[lods.length - 1], new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), false);
    this.shadow.customDepthMaterial = surfaces.depth(this.uBones);
    this.shadow.customDistanceMaterial = surfaces.depth(this.uBones, true);
    this.shadow.castShadow = true;
  }

  mesh(src, material, grouped = true) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = src.index;
    for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]);
    if (grouped) src.groups.forEach((x) => g.addGroup(x.start, x.count, x.materialIndex));
    const rows = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1);
    rows.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aRow', rows);
    g.instanceCount = 0;
    const m = new THREE.Mesh(g, material);
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.receiveShadow = grouped;
    m.userData = { rows, count: 0, tris: src.index.count / 3 };
    // Override passes know nothing about the bone texture and would draw the figures unposed at the origin.
    m.onBeforeRender = (r, s, c, geo, mat) => { geo.instanceCount = grouped && mat.userData.kiln ? m.userData.count : 0; };
    if (!grouped) m.onBeforeShadow = (r, o, c, sc, geo) => { geo.instanceCount = m.userData.count; };
    this.group.add(m);
    return m;
  }

  alloc() { return this.free.pop() ?? -1; }
  release(slot) { this.free.push(slot); }
  row(slot, was = false) { const n = this.bones * 16; return this.tex[this.turn ^ (was ? 1 : 0)].image.data.subarray(slot * n, slot * n + n); }

  /** Every live enemy must write its row between begin and end. */
  begin() {
    this.turn ^= 1;
    this.uBones.value = this.tex[this.turn]; this.uPrev.value = this.tex[this.turn ^ 1];
    for (const m of this.lods) m.userData.count = 0;
    this.shadow.userData.count = 0;
  }
  draw(slot, lod, shadow = true) {
    const u = this.lods[lod].userData;
    u.rows.array[u.count++] = slot;
    if (shadow) { const s = this.shadow.userData; s.rows.array[s.count++] = slot; }
  }
  end() {
    let any = false;
    this.age++;
    for (const m of [...this.lods, this.shadow]) {
      const u = m.userData;
      // Kept visible (with nothing in them) for the first frames so that buffers upload during loading, not in play.
      m.visible = u.count > 0 || this.age < 4;
      if (u.count) { u.rows.needsUpdate = true; any = true; }
    }
    if (any) this.tex[this.turn].needsUpdate = true;
  }
}
