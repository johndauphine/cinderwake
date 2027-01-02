/**
 * The title screen while the game loads. index.html shows its picture, logo and menu before any script runs; this file
 * then makes that menu work, with the real screens for settings, keys and credits, and hands over when the game is ready.
 * It must never import three, or a file that does: the order in which the game loads depends on that.
 */
import { CSS } from './style.js';
import { el } from './dom.js';
import { createMenus } from './menus.js';
import { createSettings } from './settings.js';
import { createBindings } from './bindings.js';
import { loadBest } from '../horde/records.js';
import { DEFAULTS, createGamepad } from '../core/input.js';

/** The title fades over the live view, or into a run through dark: first out, then in. index.html has the same times. */
const FADE_MS = 600, OUT_MS = 250, IN_MS = 400;
const SETTINGS_KEY = 'cinderwake.settings.v1', TIPS_KEY = 'cinderwake.tips.v1';
/** The first live pictures come unevenly, which would show in the fade. It waits for this many even ones, up to a limit. */
const EVEN = 15, EVEN_MS = 45, WAIT_MS = 1500;
// Tests and staged frames have a plain loading bar instead.
if (window.cwTitle && document.getElementById('early')) begin(document.getElementById('early'), window.cwTitle);

function whenEven(go) {
  let last = performance.now(), even = 0;
  const end = last + WAIT_MS;
  requestAnimationFrame(function look() {
    const now = performance.now();
    even = now - last < EVEN_MS ? even + 1 : 0;
    last = now;
    if (even >= EVEN || now > end) go(); else requestAnimationFrame(look);
  });
}

function begin(root, page) {
  const style = el('style', '', document.head, CSS), game = () => window.__cw, params = new URLSearchParams(location.search);
  // Even before WebGL starts, the title needs the same Bluetooth mapping and active-device selection as play.
  const earlyPad = createGamepad();
  const input = {
    gamepad() {
      const live = game()?.systems.input;
      return live?.gamepad ? live.gamepad() : earlyPad();
    },
    bindings: {},
    bind(map) { for (const k in input.bindings) delete input.bindings[k]; Object.assign(input.bindings, map || DEFAULTS, { Escape: 'pause' }); },
  };
  input.bind(null);
  // What the menus ask of the game. Sound and the chosen quality come from the real one as soon as it has them.
  const ctx = {
    params, events: { emit() {} }, q: { get tier() { return game()?.q?.tier || params.get('q') || 'high'; } },
    systems: { input, horde: { best: loadBest() }, get audio() { return game()?.systems.audio; } },
  };
  const changed = new Map(), settings = createSettings(ctx), set = settings.set, binds = createBindings(ctx);
  settings.set = (k, v) => { changed.set(k, v); set.call(settings, k, v); };
  let saved = false, keys = false, tipsAgain = false, pressed = false, done = false;
  try { saved = localStorage.getItem(SETTINGS_KEY) !== null; } catch { /* blocked: nothing is saved */ }
  // The game starts low on a slow graphics chip, which is known only once it has one.
  const tier = () => { if (!saved && !changed.has('quality') && game()) settings.values.quality = ctx.q.tier; };
  binds.watch(() => { keys = true; });

  const menus = createMenus(ctx, root, settings, binds, {
    start: () => page.ask(),
    tips() { tipsAgain = true; try { localStorage.removeItem(TIPS_KEY); } catch { /* nothing was saved */ } },
  });
  settings.apply();
  menus.screens.title.e.querySelector('.col').append(root.querySelector('.load'));
  menus.open('title');
  menus.settle();
  root.querySelectorAll('.static').forEach((e) => e.remove());
  page.live = true;
  const first = menus.screens.title.e.querySelectorAll('.item')[page.chosen];
  if (first) first.click();

  const down = () => { pressed = true; }, up = () => { pressed = false; };
  addEventListener('pointerdown', down, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  window.__cwEarly = true;

  function close() {
    done = true;
    removeEventListener('pointerdown', down, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
    removeEventListener('cw:progress', tier);
    menus.dispose();
    root.inert = true;
  }
  /** Hands over between two actions, never in the middle of a drag or while a row waits for its key. */
  function hand() {
    if (done) return;
    if (pressed || menus.asking) { requestAnimationFrame(hand); return; }
    const place = menus.place, start = page.want && place.open.length === 1;
    close();
    game().systems.hud.adopt({ changed, keys: keys ? { ...input.bindings } : null, tipsAgain, place, start });
    const fade = (ms) => { root.classList.add('gone'); setTimeout(() => { root.remove(); style.remove(); }, ms + 60); };
    root.style.pointerEvents = 'none';
    // A run brings its own first pictures, and they too come before the title goes.
    if (start) whenEven(() => { root.classList.add('out'); setTimeout(fade, OUT_MS, IN_MS); }); else fade(FADE_MS);
  }
  addEventListener('cw:progress', tier);
  const onReady = () => { removeEventListener('cw:failed', onFail); whenEven(hand); };
  const onFail = () => { removeEventListener('cw:ready', onReady); close(); };
  if (window.__cwLoad?.failed) close();
  else if (window.__cwLoad?.ready) hand();
  else {
    addEventListener('cw:failed', onFail, { once: true });
    addEventListener('cw:ready', onReady, { once: true });
  }
}