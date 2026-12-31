/**
 * Credits data. Sources come from the asset manifests at run time, so an asset added there is credited here without a
 * code change. The two sources whose licences require credit are also written down below, so they are shown even if a
 * manifest cannot be read.
 */
const ROOT = new URL('../../assets/', import.meta.url);
const LICENCE_FILE = 'motion/LICENSE-Rocketbox-MIT.md';

const REQUIRED = [
  {
    match: /100style/i, name: '100STYLE dataset', author: 'Ian Mason, Sebastian Starke, Taku Komura', license: 'CC-BY-4.0',
    source: 'https://zenodo.org/records/8127870', note: 'Changes made: the clips were converted and retargeted to our own characters.',
  },
  {
    match: /rocketbox/i, name: 'Rocketbox Avatar Library', author: 'Microsoft', license: 'MIT',
    source: 'https://github.com/microsoft/Microsoft-Rocketbox', note: 'Changes made: the clips were converted and retargeted to our own characters.', text: true,
  },
];
const ENGINE = { name: 'three.js', author: 'three.js authors', license: 'MIT', source: 'https://threejs.org' };

const LICENCES = {
  'CC-BY-4.0': 'Creative Commons Attribution 4.0 (creativecommons.org/licenses/by/4.0)',
  'CC0-1.0': 'CC0 1.0, public domain',
  MIT: 'MIT licence',
};
export const licenceName = (id = '') => LICENCES[id] || LICENCES[id.split(',')[0]] || id;

const title = (key) => {
  const s = key.replace(/\.\w+$/, '').replace(/_/g, ' ');
  return s[0].toUpperCase() + s.slice(1);
};
const clean = (o, name) => ({
  name: o.name || name, author: o.author || (o.authors || []).join(', ') || 'Unknown', license: o.license || o.licence || '',
  source: /^https?:\/\//.test(o.source || '') ? o.source : '',
});

/** Flattens a manifest: entries either describe a source themselves or list several under `sources`. */
function entries(manifest) {
  const out = [];
  for (const [key, o] of Object.entries(manifest || {})) {
    if (!o || typeof o !== 'object') continue;
    if (Array.isArray(o.sources)) o.sources.forEach((s) => out.push(clean(s, title(key))));
    else if (o.author || o.authors) out.push(clean(o, title(key)));
  }
  return out;
}

async function get(path, kind) {
  const r = await fetch(new URL(path, ROOT));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r[kind]();
}

/** @returns {{ groups: { title, items: {name, author, license, source, note?, text?}[] }[], missing: string[] }} */
export async function loadCredits() {
  const [motion, textures, licence] = await Promise.allSettled([
    get('motion/manifest.json', 'json'), get('textures/manifest.json', 'json'), get(LICENCE_FILE, 'text'),
  ]);
  const missing = [];
  if (motion.status === 'rejected') missing.push('motion list');
  if (textures.status === 'rejected') missing.push('surface scan list');
  if (licence.status === 'rejected') missing.push('Rocketbox licence text');

  const moves = entries(motion.value), required = REQUIRED.map((r) => {
    const found = moves.find((m) => r.match.test(m.name));
    return { ...r, ...(found || {}), note: r.note, text: r.text ? licence.value || '' : '' };
  });
  const others = moves.filter((m) => !REQUIRED.some((r) => r.match.test(m.name)));
  const scans = entries(textures.value).sort((a, b) => a.author.localeCompare(b.author) || a.name.localeCompare(b.name));
  return {
    missing,
    groups: [
      { title: 'Motion capture', items: required },
      { title: 'Animation', items: others },
      { title: 'Surface scans from Poly Haven', items: scans },
      { title: 'Engine', items: [ENGINE] },
    ].filter((g) => g.items.length),
  };
}
