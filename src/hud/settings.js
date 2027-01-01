/**
 * Player settings, shared as `ctx.settings` and saved in localStorage. Changes are pushed to the systems that expose
 * a control for them and announced as `settings`, so others can read `ctx.settings` instead.
 */
const KEY = 'cinderwake.settings.v1';

export const DEFAULTS = {
  sensitivity: 1, invertY: false, fov: 62, quality: 'high', master: 0.9, music: 0.8, effects: 1,
  shake: 1, safeMarkers: false, reducedFlash: false, tips: true,
};

/** Rows for the settings screen. `from` and `to` make a slider, `pick` a choice, `run` a button, none of them a switch. */
export const ROWS = [
  { group: 'Aim' },
  { key: 'sensitivity', label: 'Look sensitivity', from: 0.2, to: 3, step: 0.05, show: (v) => v.toFixed(2) },
  { key: 'invertY', label: 'Invert vertical look' },
  { key: 'fov', label: 'Field of view', from: 55, to: 85, step: 1, show: (v) => `${v}\u00b0` },
  { group: 'Picture' },
  { key: 'quality', label: 'Quality', pick: ['low', 'high', 'ultra'], note: 'Shadows and lighting change after a reload.' },
  { key: 'shake', label: 'Screen shake', from: 0, to: 1, step: 0.05, show: (v) => `${Math.round(v * 100)}%` },
  { key: 'reducedFlash', label: 'Reduced flashing' },
  { key: 'safeMarkers', label: 'Colour-blind-safe markers' },
  { group: 'Help' },
  { key: 'tips', label: 'Tips while you play' },
  { run: 'tips', label: 'Show every tip again', button: 'Show again', done: 'They will show' },
  { group: 'Sound' },
  { key: 'master', label: 'Master volume', from: 0, to: 1, step: 0.05, show: (v) => `${Math.round(v * 100)}%` },
  { key: 'music', label: 'Music', from: 0, to: 1, step: 0.05, show: (v) => `${Math.round(v * 100)}%` },
  { key: 'effects', label: 'Effects', from: 0, to: 1, step: 0.05, show: (v) => `${Math.round(v * 100)}%` },
];

const PIXEL_RATIO = { low: 0.75, high: 1, ultra: 1.25 };
const BASE_SENSITIVITY = 0.0021;

export function createSettings(ctx) {
  const s = { ...DEFAULTS, quality: ctx.q.tier || 'high' };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const k in DEFAULTS) if (typeof saved[k] === typeof DEFAULTS[k]) s[k] = saved[k];
  } catch { /* blocked or damaged storage: use defaults */ }
  // The address bar wins, because that is what the renderer was started with.
  if (ctx.params.has('q')) s.quality = ctx.q.tier;
  ctx.settings = s;

  // Render and input have no control for these yet, so scale the one call and flip the one axis from outside.
  const { render: R, input: I } = ctx.systems;
  if (R?.addShake && !R.stub) { const shake = R.addShake; R.addShake = (amp = 0.5, dur) => { if (s.shake > 0) shake.call(R, amp * s.shake, dur); }; }
  if (I?.update) { const step = I.update; I.update = (dt) => { step.call(I, dt); if (s.invertY) I.look.y = -I.look.y; }; }

  function apply(key) {
    const { input, audio, player } = ctx.systems, all = key === undefined;
    if (input && (all || key === 'sensitivity')) input.sensitivity = BASE_SENSITIVITY * s.sensitivity;
    if (player && !player.stub && (all || key === 'fov')) player.fov = s.fov;
    if (audio?.setVolume) {
      if (all || key === 'master') audio.setVolume('master', s.master);
      if (all || key === 'music') audio.setVolume('music', s.music);
      if (all || key === 'effects') for (const bus of ['ui', 'weapons', 'impacts', 'enemies', 'foley', 'ambience']) audio.setVolume(bus, s.effects);
    }
    if (key === 'quality') { ctx.q.pixelRatio = PIXEL_RATIO[s.quality]; dispatchEvent(new Event('resize')); }
    document.documentElement.classList.toggle('cw-safe', s.safeMarkers);
    document.documentElement.classList.toggle('cw-calm', s.reducedFlash);
    ctx.events.emit('settings', { key, settings: s });
  }

  return {
    values: s,
    set(key, v) {
      if (s[key] === v) return;
      s[key] = v;
      apply(key);
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* lasts for this session only */ }
    },
    reset() { for (const k in DEFAULTS) this.set(k, DEFAULTS[k]); },
    /** True when the chosen tier differs from the one the renderer was built with. */
    get needsReload() { return s.quality !== ctx.q.tier; },
    apply,
  };
}
