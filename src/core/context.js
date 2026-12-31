import * as THREE from 'three';

export function createEvents() {
  const map = new Map();
  return {
    on(name, fn) {
      if (!map.has(name)) map.set(name, new Set());
      map.get(name).add(fn);
      return () => map.get(name).delete(fn);
    },
    emit(name, payload) {
      const set = map.get(name);
      if (!set) return;
      for (const fn of set) {
        try { fn(payload); } catch (e) { console.error(`event ${name}:`, e); }
      }
    },
  };
}

/** Seeded generator (mulberry32), so layouts and captures are repeatable. */
export function createRng(seed = 1) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.range = (lo, hi) => lo + (hi - lo) * rng();
  rng.int = (lo, hi) => Math.floor(rng.range(lo, hi + 1));
  rng.pick = (arr) => arr[Math.floor(rng() * arr.length)];
  rng.fork = (n) => createRng((seed * 7919 + n * 104729) >>> 0);
  return rng;
}

const TIERS = {
  low: { tier: 'low', pixelRatio: 0.75, shadowSize: 1024, volumetricSteps: 12, ssr: false, particles: 0.5 },
  high: { tier: 'high', pixelRatio: 1, shadowSize: 2048, volumetricSteps: 24, ssr: true, particles: 1 },
  ultra: { tier: 'ultra', pixelRatio: 1.25, shadowSize: 4096, volumetricSteps: 40, ssr: true, particles: 1.5 },
};

function describeGpu(gl) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const full = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const name = (full.match(/ANGLE \([^,]+, (.+?)(?: \(0x| Direct3D|,|\)$)/) || [null, full])[1].replace(/\((R|TM)\)/g, '');
  return { name, integrated: /Intel|UHD|Iris|Radeon\(TM\) Graphics|SwiftShader|Basic Render/i.test(full) && !/Arc\(TM\) [AB]\d/i.test(full) };
}

export function createContext(canvas) {
  const params = new URLSearchParams(location.search);
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, powerPreference: params.get('power') || 'high-performance', stencil: false,
  });
  const gpu = describeGpu(renderer.getContext());
  // Laptops often give the browser their slower built-in chip, so start low there unless a tier was chosen.
  const q = { ...(TIERS[params.get('q')] || (gpu.integrated ? TIERS.low : TIERS.high)) };
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.08, 900);
  scene.add(camera);
  return {
    THREE, renderer, scene, camera, canvas, q, params, gpu,
    ui: document.getElementById('ui'),
    time: { t: 0, dt: 0, raw: 0, scale: 1, frame: 0 },
    events: createEvents(),
    rng: createRng(Number(params.get('seed')) || 20771),
    systems: {},
  };
}
