/**
 * Depth, normal and motion prepass. Every opaque object is drawn once with a small stand-in material that writes
 * octahedral view normals (rg) and screen motion since the last frame (ba), plus a readable depth texture.
 */
import * as THREE from 'three';
import { setView, hideUnseen } from './cull.js';
import { cuts, inTheWay, veil, VEIL } from '../materials/veil.js';

export const PRE_BIT = 1 << 29; // stand-ins that match the real surface exactly, so their depth is reused by the main pass
export const LOOSE_BIT = 1 << 27; // stand-ins that only approximate it: drawn later, and never hide anything
export const LIGHT_BIT = 1 << 28; // all lights, so each pass sees the same light list and programs stay valid

const VERT = /* glsl */`
#include <common>
#include <batching_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
uniform mat4 uPrevMVP;
uniform vec2 uJitter;
varying vec3 vN;
varying vec3 vVp;
varying vec3 vCur, vPrev;
#ifdef CW_CUT
  uniform mat3 uUvM;
  varying vec2 vUvA;
#endif
#ifdef USE_SKINNING
  uniform highp sampler2D uPrevBones;
  mat4 prevBone(const in float i) {
    int size = textureSize(uPrevBones, 0).x, j = int(i) * 4, x = j % size, y = j / size;
    return mat4(texelFetch(uPrevBones, ivec2(x, y), 0), texelFetch(uPrevBones, ivec2(x + 1, y), 0),
      texelFetch(uPrevBones, ivec2(x + 2, y), 0), texelFetch(uPrevBones, ivec2(x + 3, y), 0));
  }
#endif
void main() {
  #include <batching_vertex>
  #include <beginnormal_vertex>
  #include <morphinstance_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  vec4 was = vec4(transformed, 1.0);
  #include <skinning_vertex>
  #include <project_vertex>
  #ifdef USE_SKINNING
    vec4 b = bindMatrix * was;
    was = bindMatrixInverse * (prevBone(skinIndex.x) * b * skinWeight.x + prevBone(skinIndex.y) * b * skinWeight.y
      + prevBone(skinIndex.z) * b * skinWeight.z + prevBone(skinIndex.w) * b * skinWeight.w);
  #endif
  #ifdef USE_BATCHING
    was = batchingMatrix * was;
  #endif
  #ifdef USE_INSTANCING
    was = instanceMatrix * was;
  #endif
  vN = transformedNormal;
  vVp = mvPosition.xyz;
  vCur = vec3(gl_Position.xy - uJitter * gl_Position.w, gl_Position.w);
  vPrev = (uPrevMVP * was).xyw;
  #ifdef CW_CUT
    vUvA = (uUvM * vec3(uv, 1.0)).xy;
  #endif
}`;

const FRAG = /* glsl */`
varying vec3 vN;
varying vec3 vVp;
varying vec3 vCur, vPrev;
#ifdef CW_CUT
  uniform sampler2D uCut;
  uniform float uCutAt, uCutG;
  varying vec2 vUvA;
#endif
#ifdef CW_VEIL
${VEIL}
#endif
vec2 oct(vec3 n) {
  n /= max(abs(n.x) + abs(n.y) + abs(n.z), 1e-5);
  vec2 s = vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * s;
}
void main() {
  #ifdef CW_VEIL
    if (mtVeiled(vVp)) discard;
  #endif
  #ifdef CW_CUT
    vec4 cut = texture2D(uCut, vUvA);
    if (mix(cut.a, cut.g, uCutG) < uCutAt) discard;
  #endif
  vec3 face = cross(dFdx(vVp), dFdy(vVp));
  vec3 n = dot(vN, vN) > 1e-6 ? normalize(vN) : face / max(length(face), 1e-9);
  #ifdef DOUBLE_SIDED
    if (!gl_FrontFacing) n = -n;
  #endif
  vec2 vel = vec2(0.0);
  if (vCur.z > 0.02 && vPrev.z > 0.02) vel = (vCur.xy / vCur.z - vPrev.xy / vPrev.z) * 0.5;
  gl_FragColor = vec4(oct(n), clamp(vel, -1.0, 1.0));
}`;

export function createPrepass(ctx) {
  const { scene } = ctx;
  const jitter = { value: new THREE.Vector2() };
  const prevVP = new THREE.Matrix4(), mvp = new THREE.Matrix4();
  const cutouts = new WeakMap(), bones = new WeakMap();
  const objects = [], originals = [], solids = [], hidden = [];
  let count = 0, nSolid = 0, nHidden = 0, frame = 0, noBones = null;

  function motion(renderer, _scene, camera, geometry, object) {
    // `object.cwWas` is last frame's world matrix; a gap means the object was culled or has only just appeared.
    // Bones already carry an attached skin into the world, and its bind matrix takes out where the mesh is now: last
    // frame's bones go with this frame's matrix.
    const attached = object.isSkinnedMesh && object.bindMode === THREE.AttachedBindMode;
    let was = object.cwWas;
    if (!was) { was = object.cwWas = object.matrixWorld.clone(); object.cwSeen = frame; }
    if (object.cwSeen !== frame && object.cwSeen !== frame - 1) was.copy(object.matrixWorld);
    if (object.cwSeen !== frame) {
      if (!object.cwMvp) object.cwMvp = new THREE.Matrix4();
      object.cwMvp.multiplyMatrices(prevVP, attached ? object.matrixWorld : was);
      was.copy(object.matrixWorld);
      object.cwSeen = frame;
    } else if (!object.cwMvp) object.cwMvp = new THREE.Matrix4().multiplyMatrices(prevVP, was);
    this.uniforms.uPrevMVP.value = object.cwMvp;
    if (object.isSkinnedMesh) this.uniforms.uPrevBones.value = previousBones(object.skeleton);
    this.uniformsNeedUpdate = true;
  }

  /** Two copies of the bone matrices, swapped every frame, give last frame's pose without touching the skeleton. */
  function previousBones(skeleton) {
    let b = bones.get(skeleton);
    const src = skeleton.boneTexture;
    if (!src) return noBones;
    if (!b || b.size !== src.image.width) {
      const size = src.image.width;
      const make = () => {
        const t = new THREE.DataTexture(new Float32Array(skeleton.boneMatrices), size, size, THREE.RGBAFormat, THREE.FloatType);
        t.needsUpdate = true;
        return t;
      };
      b = { size, tex: [make(), make()], seen: frame, i: 0 };
      bones.set(skeleton, b);
    }
    if (b.seen !== frame) {
      const stale = b.seen !== frame - 1;
      b.i ^= 1;
      b.tex[b.i].image.data.set(skeleton.boneMatrices);
      b.tex[b.i].needsUpdate = true;
      if (stale) { b.tex[b.i ^ 1].image.data.set(skeleton.boneMatrices); b.tex[b.i ^ 1].needsUpdate = true; }
      b.seen = frame;
    }
    return b.tex[b.i ^ 1];
  }

  function make(side, cut, veiled) {
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side, blending: THREE.NoBlending,
      // A hair further away than the real surface, so rounding can never make a surface hide itself.
      polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 32,
      uniforms: { uPrevMVP: { value: mvp }, uJitter: jitter, uPrevBones: { value: null }, ...(veiled && veil) },
      defines: cut ? { CW_CUT: 1 } : veiled ? { CW_VEIL: 1 } : {},
    });
    if (cut) {
      Object.assign(m.uniforms, { uCut: { value: null }, uCutAt: { value: 0.5 }, uCutG: { value: 0 }, uUvM: { value: new THREE.Matrix3() } });
    }
    m.onBeforeRender = motion;
    return m;
  }
  const sides = () => [make(THREE.FrontSide), make(THREE.BackSide), make(THREE.DoubleSide)];
  // Geometry without normals needs another program, but three does not notice that when it shares a material. With its
  // own stand-in the program is made on the first frame, not in play when the draw order happens to expose it.
  const solid = sides(), bare = sides(), veiled = [0, 1, 2].map((side) => make(side, false, true));

  function standIn(material, geometry) {
    const tex = material.alphaMap || material.map;
    if (!(material.alphaTest > 0) || !tex) return (geometry.attributes.normal ? solid : bare)[material.side];
    let m = cutouts.get(material);
    if (!m) { m = make(material.side, true); cutouts.set(material, m); }
    m.uniforms.uCut.value = tex;
    m.uniforms.uCutAt.value = material.alphaTest;
    m.uniforms.uCutG.value = material.alphaMap ? 1 : 0;
    m.uniforms.uUvM.value = tex.matrix;
    return m;
  }

  /** Which stand-in an object gets, or null when it stays out of the prepass. */
  function pick(object) {
    const list = object.material, m = Array.isArray(list) ? list[0] : list;
    if (!m || !m.visible || object.userData.cwNoPrepass || flush(object)) return null;
    const own = m.userData.cwPrepass;
    if (own && own.isMaterial) return own;
    if (m.transparent || !(m.depthWrite || cuts(m)) || !m.colorWrite || m.transmission > 0) return null;
    if (m.isShaderMaterial && own !== true) return null;
    if (!cuts(m) || m.alphaTest > 0 || !object.geometry.attributes.normal) return standIn(m, object.geometry);
    m.onBeforeRender = reuseDepth;
    return (inTheWay(object) ? veiled : solid)[m.side];
  }

  function visit(object) {
    if (!object.visible) return;
    if (object.isMesh) {
      if (object.frustumCulled && (object.userData.cwProxied || object.children.length === 0)) solids[nSolid++] = object;
      const m = pick(object);
      if (m) {
        object.layers.mask = (object.layers.mask & ~(PRE_BIT | LOOSE_BIT)) | (exact(object, m) ? PRE_BIT : LOOSE_BIT);
        objects[count] = object; originals[count] = object.material; count++;
        object.material = m;
      } else object.layers.mask &= ~(PRE_BIT | LOOSE_BIT);
    } else if (object.isPointLight) object.layers.mask = 0;
    else if (object.isLight) {
      object.layers.mask |= LIGHT_BIT;
      if (object.castShadow && object.shadow) object.shadow.camera.layers.mask |= 1 << 30;
    }
    const c = object.children;
    for (let i = 0; i < c.length; i++) visit(c[i]);
  }

  return {
    /** Load the current and two history poses for hidden props before their first use. */
    prepareSkin(skeleton) {
      if (!skeleton.boneTexture) skeleton.computeBoneTexture();
      ctx.renderer.initTexture(skeleton.boneTexture);
      previousBones(skeleton);
      for (const texture of bones.get(skeleton).tex) ctx.renderer.initTexture(texture);
    },
    jitter: jitter.value,
    prevVP,
    /** Tag lights so the shadow-only render sees the same list as the main one; collect skinned casters and lamps. */
    tagLights(list, points) { figures = list; lamps = points; lamps.length = 0; scene.traverseVisible(tag); },
    /** Swap in the stand-ins and hide what the camera cannot see. The hiding lasts until show(). */
    begin(n, camera) {
      frame = n; count = 0; nSolid = 0;
      visit(scene);
      setView(camera);
      nHidden = hideUnseen(solids, nSolid, hidden);
    },
    end() {
      for (let i = 0; i < count; i++) { objects[i].material = originals[i]; originals[i] = null; objects[i] = null; }
      count = 0;
    },
    show() {
      for (let i = 0; i < nHidden; i++) { hidden[i].visible = true; hidden[i] = null; }
      nHidden = 0;
    },
  };
}

/** Cut-outs, other systems' stand-ins and anything dithering away can leave holes the stand-in does not have. */
function exact(object, standIn) {
  const m = Array.isArray(object.material) ? object.material[0] : object.material, fade = m.userData.uniforms?.uFade;
  return !m.userData.cwPrepass && !standIn.defines.CW_CUT && !(fade && fade.value < 0.999);
}

/** The veil can discard, and the early depth test survives that only where no depth is written. */
function reuseDepth(renderer, scene, camera, geometry, object) { this.depthWrite = !(object.layers.mask & PRE_BIT); }

/** Rivets and the like sit so close to the surface behind them that its depth, AO and shadow serve for both. */
function flush(object) {
  if (!object.isInstancedMesh) return false;
  const g = object.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  return g.boundingSphere.radius < 0.035;
}

let figures = null, lamps = null;
function tag(object) {
  if (object.isSkinnedMesh && object.castShadow && !object.frustumCulled) figures.push(object);
  if (!object.isLight) return;
  // Lamps go to the shaders by way of lamps.js, so no camera may see them as three's own.
  if (object.isPointLight) { object.layers.mask = 0; lamps.push(object); return; }
  object.layers.mask |= LIGHT_BIT;
  if (object.castShadow && object.shadow) object.shadow.camera.layers.mask |= 1 << 30;
}
