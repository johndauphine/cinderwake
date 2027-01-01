/**
 * Credits data. Sources come from the asset manifests at run time, so an asset added there is credited here without a
 * code change. A manifest that is absent or empty is skipped. The motion sources whose licences require credit are
 * also written down below, so they are still shown if the motion manifest is there but fails to load.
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
  {
    match: /cmu graphics lab/i, name: 'CMU Graphics Lab Motion Capture Database', author: 'Carnegie Mellon University, mocap.cs.cmu.edu', license: 'CMU-mocap',
    source: 'http://mocap.cs.cmu.edu', note: 'Created with funding from NSF EIA-0196217. The data may be copied, modified and redistributed, but not resold by itself, even in converted form. Changes made: the clips were cut and retargeted to our own character.',
  },
];
const ENGINE = { name: 'three.js', author: 'three.js authors', license: 'MIT', source: 'https://threejs.org' };

const LICENCE_URLS = { 'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/', 'CMU-mocap': 'http://mocap.cs.cmu.edu/faqs.php' };
const LICENCES = {
  'CC-BY-4.0': 'Creative Commons Attribution 4.0 (CC BY 4.0)',
  'CC0-1.0': 'CC0 1.0, public domain',
  MIT: 'MIT licence',
  'CMU-mocap': 'CMU terms of use',
};
export const licenceName = (id = '') => LICENCES[id] || LICENCES[id.split(',')[0]] || id;

const title = (key) => {
  const s = key.replace(/\.\w+$/, '').replace(/_/g, ' ');
  return s[0].toUpperCase() + s.slice(1);
};
const web = (u) => (/^https?:\/\//.test(u || '') ? u : '');
const clean = (o, name) => {
  const license = o.license || o.licence || '';
  return {
    name: o.title || o.name || name, author: o.author || (o.authors || []).join(', ') || 'Unknown', license,
    licenseUrl: web(o.licenseUrl) || LICENCE_URLS[license] || '', source: web(o.source), note: o.changes ? `Changes made: ${o.changes}.` : '',
  };
};

/** Flattens a manifest: entries either describe a source themselves or list several under `sources`. */
function entries(manifest) {
  const out = [];
  for (const [key, o] of Object.entries(manifest || {})) {
    if (!o || typeof o !== 'object' || o.used === false) continue;
    if (Array.isArray(o.sources)) o.sources.forEach((s) => out.push(clean(s, title(key))));
    else if (o.author || o.authors) out.push(clean(o, title(key)));
  }
  return out;
}

/** The file's text, or '' if there is no such file. */
async function get(path) {
  const r = await fetch(new URL(path, ROOT));
  if (r.status === 404) return '';
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.text()).trim();
}
const list = async (path) => entries(JSON.parse((await get(path)) || '{}'));

/** @returns {{ groups: { title, items: {name, author, license, licenseUrl, source, note, text?}[] }[], missing: string[] }} */
export async function loadCredits() {
  const [motion, textures, models, licence, audio] = await Promise.allSettled([
    list('motion/manifest.json'), list('textures/manifest.json'), list('models/manifest.json'), get(LICENCE_FILE),
    list('audio/manifest.json'),
  ]);
  const missing = [];
  if (motion.status === 'rejected') missing.push('motion list');
  if (textures.status === 'rejected') missing.push('surface scan list');
  if (models.status === 'rejected') missing.push('model list');
  if (audio.status === 'rejected') missing.push('sound list');

  const moves = motion.value || REQUIRED.map((r) => clean(r));
  const required = REQUIRED.flatMap((r) => {
    const found = moves.find((m) => r.match.test(m.name));
    return found ? [{ ...found, note: r.note, text: r.text ? licence.value : '' }] : [];
  });
  if (required.some((r) => r.text === undefined || (/^MIT/.test(r.license) && !r.text))) missing.push('Rocketbox licence text');
  const others = moves.filter((m) => !REQUIRED.some((r) => r.match.test(m.name)));
  const scans = (textures.value || []).sort((a, b) => a.author.localeCompare(b.author) || a.name.localeCompare(b.name));
  return {
    missing,
    groups: [
      { title: 'Models', items: models.value || [] },
      { title: 'Motion capture', items: required },
      { title: 'Animation', items: others },
      { title: 'Sound recordings', items: audio.value || [] },
      { title: 'Surface scans from Poly Haven', items: scans },
      { title: 'Engine', items: [ENGINE] },
    ].filter((g) => g.items.length),
  };
}
