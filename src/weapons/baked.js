/**
 * Results of the slow steps in geo.js, computed ahead by tools/bake_guns.py and kept in assets/weapons/baked.bin.
 *
 * Each result is found by a hash of everything it depends on: the input arrays and the source of the function that
 * computes it. After any change to a model or to that function the hash differs, so an old file is never used for a new
 * gun: the result is computed as if there were no file, and one warning says to run the tool.
 *
 * The file is gzip, whose checksum also catches damage. Inside, as little-endian uint32: the number of results, then two
 * hash words and a length for each. The results follow in that order, as differences between neighbouring bytes.
 */
const FILE = new URL('../../assets/weapons/baked.bin', import.meta.url);
/** After this many ms of waiting, computing would have been as quick. */
const PATIENCE = 2500;

// Starts with the first import, long before the weapons are created. Low priority lets the textures go ahead of it.
const loading = fetch(FILE, { priority: 'low' }).then(async (r) => {
  if (!r.ok) throw new Error(`status ${r.status}`);
  const all = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const n = new Uint32Array(all.buffer, 0, 1)[0], head = new Uint32Array(all.buffer, 4, n * 3), found = new Map();
  let at = 4 + n * 12;
  for (let i = 0; i < head.length; i += 3) {
    found.set(`${head[i]},${head[i + 1]}`, all.subarray(at, at + head[i + 2]));
    at += head[i + 2];
  }
  return found;
});
// A failure is reported by ready(); this only keeps it from counting as unhandled until then.
loading.catch(() => {});

let results = new Map(), tape = null, warned = false;

function warn(why) {
  if (!warned) console.warn(`assets/weapons/baked.bin: ${why}. The guns are computed instead, which takes about 2 s. Run tools/bake_guns.py`);
  warned = true;
}

/** Waits for the file, but never fails. Call before the first bake. */
export async function ready() {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(no, PATIENCE, new Error('too slow to arrive')); });
  try { results = await Promise.race([loading, late]); } catch (e) { warn(e.message); }
  clearTimeout(timer);
}

/** For the tool: from now on everything is computed, and the returned Map collects hash -> bytes. */
export const record = () => (tape = new Map());

/** Two FNV-1a hashes side by side over the source of `work` and the raw words of its input arrays. */
function hash(work, inputs) {
  // Without white space, so that line endings do not matter.
  const code = Uint32Array.from(work.toString().replace(/\s+/g, ''), (c) => c.charCodeAt(0));
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (const list of [code, ...inputs]) {
    const words = new Uint32Array(list.buffer, list.byteOffset, list.byteLength >> 2);
    a = Math.imul(a ^ words.length, 0x01000193); b = Math.imul(b ^ words.length, 0x85ebca6b);
    for (let i = 0; i < words.length; i++) {
      a = Math.imul(a ^ words[i], 0x01000193);
      // The shift brings high bits down, which a product alone never does.
      b = Math.imul(b ^ (b >>> 15) ^ words[i], 0x85ebca6b);
    }
  }
  return `${a >>> 0},${b >>> 0}`;
}

/** Returns work(...inputs), a Uint8Array of `size` bytes, from the file when it holds exactly this case. */
export function stored(work, inputs, size) {
  const key = hash(work, inputs), hit = tape ? null : results.get(key);
  if (hit?.length === size) {
    const out = new Uint8Array(size);
    for (let i = 0, sum = 0; i < size; i++) { sum = (sum + hit[i]) & 255; out[i] = sum; }
    // arsenal.js keeps what it bakes, so nobody asks twice and the memory can go.
    results.delete(key);
    return out;
  }
  const out = work(...inputs);
  if (tape) tape.set(key, out); else warn('does not match the guns');
  return out;
}
