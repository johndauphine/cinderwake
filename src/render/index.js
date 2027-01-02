/**
 * CINDERWAKE render pipeline (WebGL2). Everything is linear HDR until the last pass, which writes sRGB itself.
 *
 * ORDER EACH FRAME
 *   sun shadow atlas -> prepass (depth, normal, motion) -> AO -> screen buffer (AO, sun shadow, depth) -> haze march
 *   -> main scene [opaque -> sky -> haze composite -> transparent] -> temporal AA -> bloom -> meter
 *   -> depth of field (aiming) -> motion blur -> grade, and out to the canvas.
 *
 * WHAT OTHER SYSTEMS NEED TO KNOW
 * Opaque built-in materials (Standard, Physical, Lambert, Phong, Toon) need nothing. They get filtered sun shadow,
 *   contact shadow, AO on indirect light only, and reflections when roughness < 0.46. No layers to set.
 *   Your own onBeforeCompile hooks still work, chained or not. Reserve 5 of the 16 texture units for render
 *   (screen, previous frame, noise, sun atlas, environment) plus three's own lookup table: use 10 or fewer.
 * Alpha-tested materials work in the prepass through `alphaTest` with `map` or `alphaMap`.
 * Opaque materials that move vertices, and opaque ShaderMaterials, are left out of the prepass unless told otherwise:
 *     material.userData.cwPrepass = true      ShaderMaterial that uses the standard transforms only
 *     material.userData.cwPrepass = material  your own stand-in; write vec4(octNormal.xy, motion.xy) to gl_FragColor.
 *         motion = 0.5 * (now.xy / now.w - was.xy / was.w), where was = cwPrevVP * last frame's world position and
 *         now is this frame's clip position without jitter: gl_Position.xy + cwJitter * gl_Position.w. Declare
 *         `uniform mat4 cwPrevVP; uniform vec2 cwJitter;`, they are filled in for you. Zero motion is acceptable
 *         for slow things; fast ones will smear.
 *     object.userData.cwNoPrepass = true      keep out; the surface falls back to plain shadows and no AO.
 *                                             Set this when onBeforeCompile displaces vertices.
 *   Something left out is fogged as if it were the surface behind it, so prefer a stand-in for large objects.
 * Transparent objects and particles: set `transparent = true` (and `depthWrite = false`). They draw after the haze
 *   composite, sorted by renderOrder then distance. Do not use renderOrder below -1e8. Built-in transparent materials
 *   fog themselves at their own depth; AdditiveBlending ones are dimmed by haze but do not add any.
 *   Output linear HDR colour, no tone mapping: 1 is a lit white wall, 4 to 20 is fire. Values are clamped to 200.
 * Soft particles, in your ShaderMaterial fragment shader:
 *     #include <cw_scene>                       // uniforms are supplied automatically
 *     float viewDepth = -vViewPos.z;            // metres in front of the camera
 *     alpha *= cwSoft(viewDepth, 0.4);          // fades within 0.4 m of the scene
 *     color = cwApplyFog(color, worldPos, 1.0, 0.0); // last argument 1.0 for additive blending
 *     float lit = cwSunAt(worldPos);            // sun shadow at any point
 *     float d = cwSceneDepth(gl_FragCoord.xy);  // raw depth in metres, 10000 for sky
 * The sun is the only directional light that may cast shadows, and it must stay the first one.
 *
 * API beyond DESIGN.md
 *   addVolume({ position:Vector3, color, intensity, radius }) -> { position, color, intensity, radius, remove() }
 *       glow in the haze around a furnace; the nearest six are drawn. It does not light surfaces.
 *   setGrade({ exposure, auto, bloom, saturation, contrast, vignette, grain, sharpen, fringe, shadowTint, highTint,
 *       lift, desaturate, haze, fog:{ density, falloff, base, range, color }, dof, shutter }) merges into the current grade.
 *       haze multiplies the fog density and eases in over a few seconds (wave rules use it).
 *       dof: null follows the camera (on when the field of view narrows below 56 degrees), or 0 to 1 to force it.
 *   prewarm(object3D) compiles an object's materials for this pipeline. Call it while loading for anything that
 *       appears later in play; it does not need to be in the scene.
 *   cut() drops temporal history. Call it on a camera cut or a respawn.
 *   captureSky() rebuilds the environment after moving the sun. Slow (about 10 ms); never call it in play.
 *   stats.gpu holds milliseconds per pass and stats.tris triangles per pass when the page has ?gpu.
 */
import * as THREE from 'three';
import { U } from './shared.js';
import { blueNoise, hazeNoise } from './noise.js';
import { createSun, syncSun, proxyLevels } from './sun.js';
import { buildShadowProxies } from './proxy.js';
import { createPrepass, PRE_BIT, LOOSE_BIT, LIGHT_BIT } from './prepass.js';
import { createSky } from './sky.js';
import { createLamps } from './lamps.js';
import { holdStill } from './cull.js';
import { createShaders } from './shaders.js';
import * as P from './passes.js';

const TIERS = {
  // slices 0: no AO. haze: fraction of full size. motion also covers depth of field.
  low: { slices: 0, steps: 0, taps: 4, contact: false, ssr: 0, bloom: 4, motion: false, haze: 4, wide: true },
  high: { slices: 2, steps: 4, taps: 10, contact: true, ssr: 20, bloom: 6, motion: true, haze: 2, wide: false },
  ultra: { slices: 3, steps: 5, taps: 18, contact: true, ssr: 40, bloom: 6, motion: true, haze: 2, wide: false },
};

const GRADE = {
  exposure: 1.12, auto: 0.35, bloom: 0.055, saturation: 1.04, contrast: 1.06, vignette: 0.34, grain: 0.016,
  sharpen: 0.16, fringe: 0.0022, desaturate: 0.7, shutter: 0.32, dof: null, haze: 1,
  shadowTint: [0.86, 1.02, 1.09], highTint: [1.045, 1.0, 0.94], lift: [0.0016, 0.0026, 0.0031],
  fog: { density: 0.013, falloff: 0.19, base: 0, range: 70, color: [0.036, 0.066, 0.080] },
};

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const JITTER = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

export async function create(ctx) {
  const { renderer, scene, camera, q } = ctx, shaders = createShaders(renderer, scene);
  const tier = TIERS[q.tier] || TIERS.high;

  // The last pass encodes sRGB, so three must never add a transfer curve. This also makes programs compiled by
  // renderer.compileAsync() identical to the ones used when drawing into the HDR target.
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0);

  const tri = new THREE.Mesh(new THREE.BufferGeometry());
  tri.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  tri.frustumCulled = false;
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  function blit(material, target) {
    tri.material = material;
    renderer.setRenderTarget(target);
    renderer.render(tri, flat);
  }

  U.cwNoise.value = blueNoise(ctx.rng.fork(11));
  // A breath between long steps, so that the loading screen keeps moving.
  await shaders.caughtUp();
  const haze = hazeNoise(ctx.rng.fork(12));
  const sun = createSun(ctx, tier.wide);
  const sky = await createSky(ctx, (m, t) => { renderer.autoClear = false; blit(m, t); renderer.autoClear = true; }, shaders);
  const pre = createPrepass(ctx), lamps = createLamps(renderer);
  const timer = createTimer(renderer, ctx.params.has('gpu'));

  // ---- targets
  const color = (o = {}) => new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o,
  });
  const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  const T = {
    pre: color({ ...nearest, depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) }),
    ao: color({ ...nearest, format: THREE.RGFormat }),
    screen: color(nearest),
    vol: [color(), color()],
    hdr: color({ depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) }),
    hist: [color(), color()],
    post: [color(), color()],
    half: color(),
    reflection: color({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }),
    down: Array.from({ length: tier.bloom - 1 }, () => color()),
    up: Array.from({ length: tier.bloom - 1 }, () => color()),
    meter: [color(nearest), color(nearest)],
    tiny: color(),
  };
  for (const t of [T.pre, T.hdr]) t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter;

  // ---- passes
  const ao = tier.slices ? P.ao(tier.slices, tier.steps) : null, screen = P.screen(tier), vol = P.volume(Math.round((q.volumetricSteps || 24) * 0.75), tier.haze);
  const fog = P.fogQuad(tier.haze), taa = P.taa(), down = P.down(), up = P.up(), meter = P.meter();
  const dof = P.dof(), motion = P.motion(), final = P.final(), copy = P.copy();
  vol.uniforms.tHaze.value = haze;
  const reflection = P.reflection();
  reflection.uniforms.tOpaque.value = T.half.texture;
  reflection.uniforms.tLit.value = T.hdr.texture;
  dof.uniforms.tLit.value = T.hdr.texture;
  U.cwPrev.value = T.reflection.texture;
  U.cwScreen.value = T.screen.texture;
  const ssr = q.ssr ? tier.ssr : 0;

  const fogMesh = new THREE.Mesh(tri.geometry, fog);
  fogMesh.name = 'haze';
  fogMesh.frustumCulled = false;
  fogMesh.renderOrder = -1e9;
  fogMesh.visible = false;
  // Borrow the half-size bloom target until the transparent pass finishes. Save the scene
  // just after haze, before smoke and steam cover the surfaces that should be reflected.
  fogMesh.onAfterRender = () => {
    copy.uniforms.tSrc.value = T.hdr.texture;
    blit(copy, T.half);
    renderer.setRenderTarget(T.hdr);
  };
  scene.add(fogMesh);

  // ---- state
  const grade = { ...GRADE, fog: { ...GRADE.fog } };
  const volumes = [];
  const pulses = { damage: pulse(), explosion: pulse(), cleanVent: pulse(), lowHealth: pulse() };
  const shakes = Array.from({ length: 8 }, () => ({ amp: 0, dur: 1, t: 1 }));
  const viewProj = new THREE.Matrix4(), invViewProj = new THREE.Matrix4(), sunView = new THREE.Vector3();
  const keepPos = new THREE.Vector3(), keepQuat = new THREE.Quaternion(), twist = new THREE.Quaternion(), euler = new THREE.Euler();
  const axis = new THREE.Vector3(), size = new THREE.Vector2();
  let frame = 0, reset = true, resized = false, drawn = false, clock = 0, aim = 0, hazeNow = 1, width = 0, height = 0;

  /** Safe to call at any time and as often as needed: the picture and the exposure carry over to the new size. */
  function setSize(w, h) {
    renderer.setSize(w, h, false);
    renderer.getDrawingBufferSize(size);
    if (size.x !== width || size.y !== height) resize();
    // Touching the canvas size blanks it, so draw again before the browser shows it.
    if (drawn) render(0);
  }

  function resize() {
    const last = frame & 1, old = T.hist[last];
    width = Math.max(size.x, 8); height = Math.max(size.y, 8);
    const hw = Math.ceil(width / 2), hh = Math.ceil(height / 2);
    if (drawn) T.hist[last] = color();
    for (const t of [T.pre, T.screen, T.hdr, ...T.hist, ...T.post]) t.setSize(width, height);
    for (const t of [T.ao, T.half, T.reflection]) t.setSize(hw, hh);
    for (const t of T.vol) t.setSize(Math.ceil(width / tier.haze), Math.ceil(height / tier.haze));
    for (let i = 0; i < T.down.length; i++) {
      const dw = Math.max(1, hw >> (i + 1)), dh = Math.max(1, hh >> (i + 1));
      T.down[i].setSize(dw, dh);
      T.up[i].setSize(Math.max(1, hw >> i), Math.max(1, hh >> i));
    }
    T.meter.forEach((t) => t.setSize(1, 1));
    U.cwRes.value.set(width, height, 1 / width, 1 / height);
    // The main pass receives the prepass depth by copy, which needs both to exist on the GPU.
    renderer.initRenderTarget(T.pre);
    renderer.initRenderTarget(T.hdr);
    if (drawn) {
      copy.uniforms.tSrc.value = old.texture;
      blit(copy, T.hist[last]);
      old.dispose();
    }
    resized = true;
  }

  function applyGrade() {
    const g = grade, u = final.uniforms;
    u.uAuto.value = g.auto; u.uBloom.value = g.bloom; u.uSharp.value = g.sharpen; u.uFringe.value = g.fringe;
    u.uVignette.value = g.vignette; u.uGrain.value = g.grain; u.uDesat.value = g.desaturate;
    u.uSat.value = g.saturation; u.uContrast.value = g.contrast; u.uExposure.value = g.exposure;
    vec(u.uShadow.value, g.shadowTint); vec(u.uHigh.value, g.highTint); vec(u.uLift.value, g.lift);
    U.cwFog.value.set(g.fog.density * hazeNow, g.fog.falloff, g.fog.base, g.fog.range);
    col(U.cwFogCol.value, g.fog.color);
  }
  filmCurve(final.uniforms.uCurve.value);
  applyGrade();

  function shake(dt) {
    let rot = 0;
    for (const s of shakes) {
      if (s.t >= s.dur) continue;
      s.t += dt;
      const k = Math.max(0, 1 - s.t / s.dur);
      rot += s.amp * k * k;
    }
    if (rot < 1e-4) return false;
    rot = Math.min(rot, 2);
    const t = clock * 31, n = (a, b) => Math.sin(t * a + b) * 0.6 + Math.sin(t * a * 1.73 + b * 2.1) * 0.4;
    euler.set(n(1.0, 0.3) * 0.016 * rot, n(0.87, 2.2) * 0.013 * rot, n(0.71, 4.1) * 0.020 * rot);
    camera.quaternion.multiply(twist.setFromEuler(euler));
    axis.set(n(0.93, 5.0), n(1.11, 1.2), 0).multiplyScalar(0.022 * rot).applyQuaternion(camera.quaternion);
    camera.position.add(axis);
    return true;
  }

  function sortVolumes() {
    // Insertion sort: the list is short and nearly sorted from the last frame.
    for (const v of volumes) v.far = v.position.distanceToSquared(camera.position);
    for (let i = 1; i < volumes.length; i++) {
      const v = volumes[i]; let j = i - 1;
      while (j >= 0 && volumes[j].far > v.far) { volumes[j + 1] = volumes[j]; j--; }
      volumes[j + 1] = v;
    }
    const uL = vol.uniforms.uL.value, uC = vol.uniforms.uC.value;
    for (let i = 0; i < P.LIGHTS; i++) {
      const v = volumes[i];
      if (!v) { uL[i].w = 0; continue; }
      uL[i].set(v.position.x, v.position.y, v.position.z, v.radius);
      uC[i].set(v.color.r, v.color.g, v.color.b).multiplyScalar(v.intensity);
    }
  }

  // The prepass measures travel between draws, which can span several simulation ticks.
  let lastDraw = -1, lastTime = 0;
  function render(dt = 0) {
    if (!width) setSize(innerWidth, innerHeight);
    const raw = ctx.time.raw || dt;
    const elapsed = ctx.time.frame - lastDraw > 1 ? Math.max(raw, ctx.time.t - lastTime) : raw;
    lastDraw = ctx.time.frame;
    lastTime = ctx.time.t;
    clock += raw; frame++;
    // Reflections read last frame's half-size picture, which a resize has just thrown away.
    U.cwSsr.value = reset || resized ? 0 : ssr;

    // ---- camera: shake, jitter, matrices
    keepPos.copy(camera.position); keepQuat.copy(camera.quaternion);
    const shaken = shake(raw);
    scene.updateMatrixWorld();
    const auto = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    invViewProj.copy(viewProj).invert();
    if (reset) pre.prevVP.copy(viewProj);
    U.cwPrevVP.value.copy(pre.prevVP);
    const [jx, jy] = JITTER[frame % JITTER.length];
    const pe = camera.projectionMatrix.elements, p8 = pe[8], p9 = pe[9];
    pe[8] += (2 * jx) / width; pe[9] += (2 * jy) / height;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // Perspective divides by -z, so the picture moves opposite to the change in the matrix.
    pre.jitter.set((-2 * jx) / width, (-2 * jy) / height);
    U.cwJitter.value.set((2 * jx) / width, (2 * jy) / height);
    taa.uniforms.uJit.value.set(jx, jy);

    U.cwProj.value.copy(camera.projectionMatrix);
    U.cwInvProj.value.copy(camera.projectionMatrixInverse);
    U.cwInvView.value.copy(camera.matrixWorld);
    U.cwTime.value = ctx.time.t;
    const bounds = U.cwBlast.value;
    for (const b of bounds) b.w = 0;
    ctx.systems.vfx?.fireBounds?.(bounds);
    for (const b of bounds) {
      if (b.w <= 0) break;
      const radius = b.w;
      b.w = 1;
      b.applyMatrix4(camera.matrixWorldInverse);
      b.w = radius;
    }
    U.cwFrame.value = frame % 64;
    // Wave rules thicken the haze; it rolls in over a few seconds.
    hazeNow += (THREE.MathUtils.clamp(grade.haze, 0, 6) - hazeNow) * (1 - Math.exp(-raw * 0.8));
    U.cwFog.value.x = grade.fog.density * hazeNow;
    syncSun(sun);
    sky.sync(U.cwSunDir.value, ctx.time.t);
    sunView.copy(U.cwSunDir.value).transformDirection(camera.matrixWorldInverse);
    sortVolumes();

    const mask = camera.layers.mask, background = scene.background;
    const cur = frame & 1, old = cur ^ 1;

    // ---- shadows: an empty view that only triggers three's shadow pass
    timer.begin('shadow');
    pre.tagLights(sun.shadow.figures, lamps.list);
    fogMesh.visible = false;
    camera.layers.mask = LIGHT_BIT;
    renderer.setRenderTarget(T.tiny);
    renderer.shadowMap.autoUpdate = true;
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = false;
    sun.shadow.release();
    syncSun(sun);
    timer.end();

    // ---- prepass
    timer.begin('prepass');
    scene.background = null;
    camera.layers.mask = PRE_BIT | LIGHT_BIT;
    pre.begin(frame, camera);
    try {
      renderer.setRenderTarget(T.pre);
      renderer.render(scene, camera);
      // The main pass starts from this depth, so hidden surfaces are never shaded.
      renderer.copyTextureToTexture(T.pre.depthTexture, T.hdr.depthTexture);
      camera.layers.mask = LOOSE_BIT | LIGHT_BIT;
      renderer.autoClear = false;
      renderer.setRenderTarget(T.pre);
      renderer.render(scene, camera);
    } finally {
      pre.end();
      camera.layers.mask = mask;
      scene.background = background;
    }
    timer.end();

    renderer.autoClear = false;
    if (ao) {
      timer.begin('ao');
      link(ao); blit(ao, T.ao);
      timer.end();
    }
    timer.begin('screen');
    link(screen); screen.uniforms.tAo.value = T.ao.texture; screen.uniforms.uSunV.value.copy(sunView);
    blit(screen, T.screen);
    timer.end();
    timer.begin('haze');
    vol.uniforms.tHist.value = T.vol[old].texture;
    vol.uniforms.uKeep.value = reset || resized ? 0 : 0.9;
    vol.uniforms.uJitUv.value.set(-jx / width, -jy / height);
    // Full-screen passes use their own camera, so the eye position has to be put back for them.
    flat.position.setFromMatrixPosition(camera.matrixWorld);
    flat.updateMatrixWorld();
    blit(vol, T.vol[cur]);
    timer.end();
    renderer.autoClear = true;
    renderer.autoClearDepth = false;

    // ---- main scene
    timer.begin('scene');
    lamps.write(camera);
    fog.uniforms.tVol.value = T.vol[cur].texture;
    fogMesh.visible = true;
    U.cwOn.value = 1;
    try {
      renderer.setRenderTarget(T.hdr);
      renderer.render(scene, camera);
    } finally {
      U.cwOn.value = 0;
      renderer.autoClearDepth = true;
      pre.show();
      fogMesh.visible = false;
      scene.matrixWorldAutoUpdate = auto;
      renderer.shadowMap.autoUpdate = true;
    }
    timer.end();

    // Complete the reflection for the next frame before bloom reuses T.half.
    renderer.autoClear = false;
    blit(reflection, T.reflection);

    // ---- temporal resolve
    timer.begin('taa');
    taa.uniforms.tNow.value = T.hdr.texture;
    taa.uniforms.tHist.value = T.hist[old].texture;
    taa.uniforms.tPre.value = T.pre.texture;
    taa.uniforms.uReset.value = reset ? 1 : 0;
    taa.uniforms.uInvVP.value.copy(invViewProj);
    blit(taa, T.hist[cur]);
    timer.end();
    let image = T.hist[cur].texture;

    // ---- bloom chain
    timer.begin('bloom');
    down.uniforms.tSrc.value = image; down.uniforms.uFirst.value = 1;
    down.uniforms.uPx.value.set(1 / width, 1 / height);
    blit(down, T.half);
    down.uniforms.uFirst.value = 0;
    let from = T.half;
    for (const t of T.down) {
      down.uniforms.tSrc.value = from.texture;
      down.uniforms.uPx.value.set(1 / from.width, 1 / from.height);
      blit(down, t);
      from = t;
    }
    for (let i = T.up.length - 1; i >= 0; i--) {
      up.uniforms.tSrc.value = from.texture;
      up.uniforms.tBase.value = i === 0 ? T.half.texture : T.down[i - 1].texture;
      up.uniforms.uPx.value.set(1 / from.width, 1 / from.height);
      up.uniforms.uMix.value = 0.62;
      blit(up, T.up[i]);
      from = T.up[i];
    }
    timer.end();

    timer.begin('meter');
    meter.uniforms.tSmall.value = T.down[T.down.length - 1].texture;
    meter.uniforms.tLast.value = T.meter[old].texture;
    meter.uniforms.uRate.value = 1 - Math.exp(-raw * 1.6);
    meter.uniforms.uFocusRate.value = 1 - Math.exp(-raw * 9);
    meter.uniforms.uReset.value = reset ? 1 : 0;
    blit(meter, T.meter[cur]);
    timer.end();

    // ---- lens
    for (const k in pulses) step(pulses[k], raw);
    const wantAim = grade.dof ?? THREE.MathUtils.clamp((56 - camera.fov) / 12, 0, 1);
    aim += (wantAim - aim) * (reset ? 1 : 1 - Math.exp(-raw * 12));
    let next = 0;
    if (aim > 0.02 && tier.motion) {
      timer.begin('dof');
      dof.uniforms.tSrc.value = image; dof.uniforms.tMeter.value = T.meter[cur].texture; dof.uniforms.uAmount.value = aim;
      blit(dof, T.post[0]);
      image = T.post[0].texture; next = 1;
      timer.end();
    }
    if (tier.motion && !reset) {
      timer.begin('motion');
      motion.uniforms.tSrc.value = image; motion.uniforms.tPre.value = T.pre.texture;
      motion.uniforms.uInvVP.value.copy(invViewProj);
      // The shutter is a share of a 60 Hz frame, so blur length does not depend on the frame rate.
      motion.uniforms.uShutter.value = grade.shutter * THREE.MathUtils.clamp(1 / 60 / Math.max(elapsed, 1e-3), 0.06, 2);
      const hero = ctx.systems.player?.pos;
      if (hero) motion.uniforms.uHero.value.set(hero.x, hero.y, hero.z, 1);
      else motion.uniforms.uHero.value.w = 0;
      motion.uniforms.uRadial.value = pulses.explosion.v * 0.10 + pulses.damage.v * 0.02;
      blit(motion, T.post[next]);
      image = T.post[next].texture;
      timer.end();
    }

    timer.begin('grade');
    const f = final.uniforms;
    f.tSrc.value = image; f.tBloom.value = T.up[0].texture; f.tMeter.value = T.meter[cur].texture;
    f.uFlash.value = pulses.explosion.v; f.uHurt.value = pulses.damage.v;
    f.uLow.value = pulses.lowHealth.v; f.uVent.value = pulses.cleanVent.v;
    blit(final, null);
    timer.end();

    renderer.autoClear = true;
    pe[8] = p8; pe[9] = p9;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    pre.prevVP.copy(viewProj);
    if (shaken) { camera.position.copy(keepPos); camera.quaternion.copy(keepQuat); }
    reset = resized = false;
    drawn = true;
    timer.poll();
  }

  function link(m) {
    m.uniforms.tDepth.value = T.pre.depthTexture;
    m.uniforms.tPre.value = T.pre.texture;
    m.uniforms.uNF.value.set(camera.near, camera.far);
  }

  /** Asks for every program that the scene needs so far, in every pass, without waiting for any. `hidden` takes in what is not visible yet. */
  async function ask(hidden = false) {
    await shaders.caughtUp();
    const cover = hidden ? uncover() : null;
    try { shaders.rehearse(hidden ? everyPass : () => render(0)); } finally { cover?.(); unseen(); }
  }

  /** Nothing drawn so far is worth keeping, so a resize must not show it and the next frame starts afresh. */
  function unseen() { drawn = false; reset = true; }

  function prewarm(object) {
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(T.hdr);
    renderer.compile(object, camera, scene);
    renderer.setRenderTarget(target);
  }

  /** Two frames: the second has a history, which brings in the motion blur. */
  function everyPass() {
    blit(copy, T.tiny);
    const draw = () => render(1 / 60);
    draw();
    const weapons = ctx.systems.weapons;
    if (weapons?.drawAlternates && !weapons.stub) weapons.drawAlternates(draw);
    else draw();
    unseen();
  }

  let extra = null;
  /** Shows everything there is, and one object of each kind. Returns what puts it back. */
  function uncover() {
    const undo = [], holdsLight = (o) => { let f = false; o.traverse((c) => { f = f || c.isLight; }); return f; };
    extra ||= kinds(); // its programs live as long as its materials, so it stays until everything has been drawn
    scene.add(extra);
    scene.traverse((o) => {
      // A lamp that is off must stay off.
      if (!o.visible && !holdsLight(o) && o !== fogMesh) { o.visible = true; undo.push(() => { o.visible = false; }); }
      if (o.geometry && o.frustumCulled) { o.frustumCulled = false; undo.push(() => { o.frustumCulled = true; }); }
    });
    grade.dof = 1;
    return () => { undo.forEach((f) => f()); grade.dof = null; scene.remove(extra); };
  }

  /** One small object of each kind, for the prepass and shadow programs that play will need. The main pass leaves them out. */
  function kinds() {
    const g = new THREE.Group(), geo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const n = geo.attributes.position.count;
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
    for (const side of [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide]) {
      const m = new THREE.MeshBasicMaterial({ side });
      const skin = new THREE.SkinnedMesh(geo, m), bone = new THREE.Bone();
      skin.add(bone); skin.bind(new THREE.Skeleton([bone]));
      const inst = new THREE.InstancedMesh(geo, m, 1), tinted = new THREE.InstancedMesh(geo, m, 1);
      inst.setMatrixAt(0, new THREE.Matrix4()); tinted.setMatrixAt(0, new THREE.Matrix4());
      tinted.setColorAt(0, new THREE.Color(1, 1, 1));
      g.add(new THREE.Mesh(geo, m), skin, inst, tinted);
    }
    g.traverse((o) => { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (o.isMesh) o.layers.mask = 1 << 30; });
    g.position.set(0, 0, -3).applyMatrix4(camera.matrixWorld);
    return g;
  }

  /**
   * The first picture, with everything in it: what is hidden, and what is behind the camera. The driver finishes a program
   * only when it is first drawn with a given vertex layout, so guns and effects that appear later must be drawn here. A few
   * at a time, so that the loading screen keeps moving. `step(part)` reports progress from 0 to 1.
   */
  async function drawAll(step) {
    const arena = ctx.systems.world.group;
    await prepareShadows(arena);
    // The merged pieces hang directly under the arena, have a fixed matrix, and only shadow proxies under them.
    for (const o of arena.children) if (o.isMesh && !o.matrixAutoUpdate && o.children.every((c) => !c.matrixAutoUpdate)) { o.children.forEach(holdStill); holdStill(o); }
    const cover = uncover();
    try {
      await ctx.systems.materials.baked;
      const skins = new Set();
      scene.traverse((o) => { if (o.isSkinnedMesh && o.parent !== extra) skins.add(o.skeleton); });
      for (const skeleton of skins) pre.prepareSkin(skeleton);
      await shaders.caughtUp();
      shaders.rehearse(everyPass);
      await shaders.ready(undefined, (done, of) => step?.(0.7 * done / of));
      for (let left = Infinity, most = 0; left > 0;) {
        left = shaders.drawSome(everyPass, 20);
        most = Math.max(most, left);
        await shaders.caughtUp();
        step?.(1 - 0.3 * (most ? left / most : 0));
      }
    } finally {
      cover();
      extra.traverse((o) => { o.material?.dispose?.(); o.skeleton?.dispose?.(); o.geometry?.dispose(); });
      extra = null;
      timer.clear();
      unseen();
    }
  }

  // Start as soon as the arena exists. Work on one caster at a time, between sprite uploads.
  let shadows;
  function prepareShadows(arena) {
    return shadows ||= buildShadowProxies(arena, proxyLevels(sun));
  }

  const api = {
    sun, sky, grade, targets: T, stats: { gpu: timer.ms, tris: timer.tris },
    render, drawAll, setSize, prewarm, ask, prepareShadows,
    cut() { reset = true; },
    captureSky() { syncSunNow(); return sky.capture(); },
    addShake(amp = 0.5, dur = 0.4) {
      let s = shakes[0];
      for (const c of shakes) if (c.dur - c.t < s.dur - s.t) s = c;
      s.amp = amp; s.dur = Math.max(dur, 0.01); s.t = 0;
    },
    pulse({ kind, strength = 1, dur = 0.5 } = {}) {
      const p = pulses[kind];
      if (!p) return;
      if (strength >= p.v) { p.peak = Math.min(strength, 1.5); p.dur = Math.max(dur, 0.01); p.t = 0; }
    },
    setGrade(o = {}) {
      const { fog: f, ...rest } = o;
      Object.assign(grade, rest);
      if (f) Object.assign(grade.fog, f);
      applyGrade();
    },
    addVolume({ position, color: c = 0xff7a2e, intensity = 6, radius = 6 }) {
      const v = {
        position: position.clone(), color: new THREE.Color(c), intensity, radius, far: 0,
        remove() { const i = volumes.indexOf(v); if (i >= 0) volumes.splice(i, 1); },
      };
      volumes.push(v);
      return v;
    },
    dispose() {
      Object.values(T).flat().forEach((t) => { t.depthTexture?.dispose(); t.dispose(); });
      [ao, screen, vol, fog, taa, down, up, meter, dof, motion, final, copy, reflection].forEach((m) => m?.dispose());
      scene.remove(fogMesh, sky.mesh, sun, sun.target);
      lamps.dispose();
    },
  };

  function syncSunNow() {
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    syncSun(sun);
    sky.sync(U.cwSunDir.value, ctx.time.t);
  }

  setSize(innerWidth, innerHeight);
  syncSunNow();
  await sky.capture();
  camera.position.set(0, 2, 6);
  return api;
}

function pulse() { return { v: 0, peak: 0, dur: 1, t: 1 }; }
function step(p, dt) {
  if (p.t >= p.dur) { p.v = 0; return; }
  p.t += dt;
  const k = Math.max(0, 1 - p.t / p.dur);
  p.v = p.peak * k * k * (3 - 2 * k);
}
function vec(out, v) { if (Array.isArray(v)) out.fromArray(v); else if (v.isColor) out.set(v.r, v.g, v.b); else out.copy(v); }
function col(out, v) { if (Array.isArray(v)) out.setRGB(v[0], v[1], v[2]); else out.set(v); }

/** Solve the film curve so that middle grey lands where we want it and `white` maps exactly to 1. */
function filmCurve(out) {
  const a = 1.22, d = 0.97, midIn = 0.18, midOut = 0.185, white = 14;
  const wa = white ** a, wad = white ** (a * d), ma = midIn ** a, mad = midIn ** (a * d), den = (wad - mad) * midOut;
  out.set(a, d, (-ma + wa * midOut) / den, (wad * ma - wa * mad * midOut) / den);
}

/** GPU time per pass, smoothed. Does nothing unless enabled, because queries cost a little. */
function createTimer(renderer, on) {
  const gl = renderer.getContext(), ext = on ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  const ms = {}, tris = {};
  if (!ext) return { ms, tris, begin() {}, end() {}, poll() {}, clear() {} };
  const free = [], live = [];
  let open = null, from = 0, pass = '';
  return {
    ms, tris,
    begin(name) {
      pass = name; from = renderer.info.render.triangles;
      if (live.length > 200) return;
      const query = free.pop() || gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      open = { name, query };
    },
    end() {
      tris[pass] = renderer.info.render.triangles - from;
      if (!open) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      live.push(open);
      open = null;
    },
    poll() {
      const bad = gl.getParameter(ext.GPU_DISJOINT_EXT);
      while (live.length && gl.getQueryParameter(live[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const { name, query } = live.shift();
        const t = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        if (!bad && name) ms[name] = ms[name] === undefined ? t : ms[name] * 0.9 + t * 0.1;
        free.push(query);
      }
    },
    /** Forget everything so far, including results still on their way. */
    clear() {
      for (const l of live) l.name = '';
      for (const k in ms) delete ms[k];
    },
  };
}
