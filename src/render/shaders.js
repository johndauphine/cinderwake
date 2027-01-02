/**
 * Shader programs without waits. The driver compiles on threads of its own, but a question about an unfinished program
 * stops the page until it is done, and so does drawing with one. So: ask for programs early, poll, and draw when ready.
 */
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export function createShaders(renderer, scene) {
  const gl = renderer.getContext(), direct = renderer.renderBufferDirect, settled = new WeakSet();
  const asked = new WeakMap(), drawn = new WeakMap();
  let requests = 0, line = Promise.resolve();
  const compile = renderer.compile;
  renderer.compile = function (...args) { requests++; return compile.apply(this, args); };

  /** True the first time a material meets this kind of geometry: each pair can need its own program or pipeline. */
  function isNew(seen, material, geometry, object, note = true) {
    let kinds = seen.get(material);
    if (!kinds) seen.set(material, kinds = new Set());
    const target = renderer.getRenderTarget();
    const key = `${Object.keys(geometry.attributes)}|${Object.keys(geometry.morphAttributes)}|${material.side}|${!!object.isSkinnedMesh}|${!!object.isInstancedMesh}|${!!object.instanceColor}|${object.receiveShadow}|${target ? target.texture.id : 0}`;
    // Held and stowed meshes use the same program but different vertex and index buffers.
    // Draw both, even though one compile request suffices.
    const variant = seen === drawn && object.isSkinnedMesh ? `${key}|${geometry.id}` : key;
    if (kinds.has(variant)) return false;
    if (note) kinds.add(variant);
    return true;
  }

  /** Runs `draw`, which may render anything, and only requests the programs that it would use. */
  function rehearse(draw) {
    const one = { traverse(f) { f(this.object); }, traverseVisible() {}, object: null };
    renderer.renderBufferDirect = (camera, from, geometry, material, object) => {
      if (!isNew(asked, material, geometry, object)) return;
      const own = object.material;
      object.material = material; one.object = object;
      try { renderer.compile(one, camera, from || scene); } finally { object.material = own; }
    };
    try { draw(); } finally { renderer.renderBufferDirect = direct; }
  }

  /** Runs `draw`, but lets through only what was never drawn before, `most` at a time. Returns how many it left out. */
  function drawSome(draw, most) {
    let left = 0;
    renderer.renderBufferDirect = function (camera, from, geometry, material, object, group) {
      if (most <= 0) { if (isNew(drawn, material, geometry, object, false)) left++; return; }
      if (!isNew(drawn, material, geometry, object)) return;
      most--;
      // Empty enemy and particle batches otherwise never reach the driver. Submit one instance behind the title
      // so that the first spawn does not have to build an input layout or a pipeline.
      const emptyMesh = object.isInstancedMesh && object.count === 0;
      const emptyBatch = geometry.isInstancedBufferGeometry && geometry.instanceCount === 0;
      if (emptyMesh) object.count = 1;
      if (emptyBatch) geometry.instanceCount = 1;
      try { direct.call(renderer, camera, from, geometry, material, object, group); } finally {
        if (emptyMesh) object.count = 0;
        if (emptyBatch) geometry.instanceCount = 0;
      }
    };
    try { draw(); } finally { renderer.renderBufferDirect = direct; }
    return left;
  }

  /**
   * Resolves when the graphics process has worked through everything sent so far. Until then any question would wait for it,
   * and so would reading back a canvas. Callers take turns: each finds the process free, with what the last one sent done.
   */
  const caughtUp = () => (line = line.then(settle));
  async function settle() {
    let before;
    do {
      before = requests;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      do await pause(4); while (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost());
      gl.deleteSync(sync);
      // Programs that another system requested in the meantime would hold up the next question just the same.
    } while (before !== requests);
  }

  /** Resolves when these programs, or all there are, can be used without a wait. `step(done, all)` reports progress. */
  async function ready(programs = renderer.info.programs, step) {
    let waiting = programs.filter((p) => p && !settled.has(p));
    const all = waiting.length;
    while (waiting.length && !gl.isContextLost()) {
      await caughtUp();
      const until = performance.now() + 10;
      waiting = waiting.filter((p) => {
        if (performance.now() > until || !p.isReady()) return true;
        // three reads a program's uniforms once, at its first use; done here it cannot hold up a draw.
        p.getUniforms(); p.getAttributes();
        settled.add(p);
        return false;
      });
      step?.(all - waiting.length, all);
    }
  }

  // Other systems call this before they bake textures. three's own version asks while the graphics process is busy.
  renderer.compileAsync = async (object, camera, target = null) => {
    const materials = [...renderer.compile(object, camera, target)];
    await ready(materials.map((m) => renderer.properties.get(m).currentProgram));
    return object;
  };

  // For loops of draws: the next upload or question waits for everything drawn before it, unless the loop lets it catch up.
  renderer.caughtUp = caughtUp;

  return { rehearse, drawSome, ready, caughtUp };
}
