/**
 * CC0 recordings from assets/audio (credits in its manifest.json). They are only source material: recorded.js mixes
 * them with our own layers at load, and the decoded banks are dropped afterwards.
 */
import { SR } from './kit.js';

const HOME = new URL('../../assets/audio/', import.meta.url);
const TIMEOUT = 15000;
/** Where the marker click peaks after its nominal time, as the banks were made. */
const MARKER_PEAK = 0.00088;

const bytes = async (file, as) => {
  const r = await fetch(new URL(file, HOME), { signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return r[as]();
};

/** MP3 decoders disagree about their delay, so each bank carries a click to line up on. */
function offset(buffer, marker) {
  if (!marker) return 0;
  const d = buffer.getChannelData(0), n = Math.floor(0.22 * SR);
  let at = 0;
  for (let i = 1; i < n; i++) if (Math.abs(d[i]) > Math.abs(d[at])) at = i;
  return at / SR - marker - MARKER_PEAK;
}

/** Starts loading at once. ready(groups) resolves to true when every group can be used, false if any cannot. */
export function createLibrary() {
  const groups = new Map(), banks = new Map(), failed = [];
  const decoder = new OfflineAudioContext(1, 1, SR);

  async function load(info) {
    const buffer = await decoder.decodeAudioData(await bytes(info.file, 'arrayBuffer'));
    const shift = offset(buffer, info.marker);
    for (const [name, [start, len]] of Object.entries(info.clips)) {
      const at = Math.max(0, start + shift);
      let peak = 1e-4, top = Math.floor(at * SR);
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const d = buffer.getChannelData(c), end = Math.min(d.length, Math.floor((at + len) * SR));
        for (let i = Math.floor(at * SR); i < end; i++) if (Math.abs(d[i]) > peak) { peak = Math.abs(d[i]); top = i; }
      }
      const group = name.replace(/\.\d+$/, '');
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push({ buffer, at, len, peak, peakAt: Math.max(0, top / SR - at) });
    }
  }

  const index = bytes('bank.json', 'json').then((json) => {
    const home = {};
    for (const [name, info] of Object.entries(json)) {
      for (const clip of Object.keys(info.clips)) home[clip.replace(/\.\d+$/, '')] = name;
      banks.set(name, load(info).then(() => true, (e) => { failed.push(name); console.warn(`audio: ${name} not loaded, using synthesis.`, e.message); return false; }));
    }
    return home;
  }).catch((e) => { failed.push('bank.json'); console.warn('audio: no recordings, using synthesis.', e.message); return null; });

  return {
    failed,
    async ready(names) {
      const home = await index;
      if (!home) return false;
      const ok = await Promise.all([...new Set(names.map((n) => home[n]))].map((b) => banks.get(b) || false));
      return ok.every(Boolean);
    },
    count: (group) => groups.get(group).length,
    get: (group, i) => { const g = groups.get(group); return g[i % g.length]; },
    /** Lets the decoded banks go once every sound has been mixed. */
    release() { groups.clear(); },
  };
}
