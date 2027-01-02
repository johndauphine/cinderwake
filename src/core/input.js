/** Keyboard, mouse and gamepad mapped to named actions. */
export const DEFAULTS = {
  KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right',
  Space: 'evade', ShiftLeft: 'run', KeyR: 'vent', KeyF: 'melee', KeyE: 'use', KeyG: 'throw', KeyC: 'crouch',
  Digit1: 'weapon1', Digit2: 'weapon2', Digit3: 'weapon3', KeyQ: 'swap', Tab: 'scores', Enter: 'skip',
  KeyV: 'shoulder', KeyZ: 'prev', KeyX: 'next',
  Mouse0: 'fire', Mouse1: 'melee', Mouse2: 'aim',
};
const FIXED = { Escape: 'pause' };
/** A, d-pad up and RT do more than one thing and are handled in padButtons(). Left and right also browse an open list. */
const PAD = {
  1: ['melee'], 2: ['use'], 3: ['skip'], 4: ['scores'], 5: ['vent'], 6: ['aim'], 8: ['scores'], 9: ['pause'], 10: ['crouch'], 11: ['shoulder'],
  13: ['weapon3'], 14: ['weapon2', 'prev'], 15: ['weapon1', 'next'],
};
/** Seconds: A held this long with the stick pushed runs; let go before TAP_S, and without having run, it rolls. */
const RUN_S = 0.18, TAP_S = 0.4;
const DEAD = 0.16;

/**
 * Browsers on Windows know some Bluetooth controllers only by their raw order: the Xbox Series pad (product 0b13) is one. There
 * axes 3 and 4 are the triggers, at rest at -1, and the d-pad is an axis that turns clockwise from up in steps of 2/7.
 * This returns any controller in the standard order, in an object it reuses.
 */
function createStandard() {
  const known = new Map(), at = (b) => b?.value || 0;
  const XBOX = { 0: 0, 1: 1, 2: 3, 3: 4, 4: 6, 5: 7, 8: 10, 9: 11, 10: 13, 11: 14, 16: 12 };
  return (p) => {
    if (p.mapping === 'standard') return p;
    let k = known.get(p.index);
    if (!k || k.id !== p.id) {
      // Something else unknown: axes that rest at the end of their travel are triggers, and the next two are the right stick.
      const rest = [...p.axes].map((v, i) => [v, i]).slice(2, 9), low = rest.filter(([v]) => v < -0.9).map(([, i]) => i);
      const stick = rest.filter(([v]) => Math.abs(v) < 0.5).map(([, i]) => i);
      k = { id: p.id, xbox: /xbox|045e/i.test(p.id) && p.axes.length >= 10 && p.buttons.length >= 15, low, stick,
        out: { id: p.id, index: p.index, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) } };
      known.set(p.index, k);
    }
    const { out } = k, set = (i, v) => { out.buttons[i].value = v; out.buttons[i].pressed = v > 0.35; };
    const pull = (v) => (v ? Math.max(0, Math.min(1, (v + 1) / 2)) : 0);   // exactly 0 means it has not reported yet
    out.connected = p.connected;
    const [rx, ry] = k.xbox ? [2, 5] : k.stick;
    out.axes[0] = p.axes[0] || 0; out.axes[1] = p.axes[1] || 0; out.axes[2] = p.axes[rx] || 0; out.axes[3] = p.axes[ry] || 0;
    if (k.xbox) {
      for (const i in XBOX) set(i, at(p.buttons[XBOX[i]]));
      set(6, pull(p.axes[3])); set(7, pull(p.axes[4]));
    } else {
      for (let i = 0; i < 17; i++) set(i, at(p.buttons[i]));
      if (k.low.length > 1) { set(6, pull(p.axes[k.low[0]])); set(7, pull(p.axes[k.low[1]])); }
    }
    if (p.axes.length >= 10) {
      const turn = (p.axes[9] + 1) * 3.5, d = Math.round(turn), on = d >= 0 && d < 8 && Math.abs(turn - d) < 0.1;
      set(12, on && (d === 7 || d < 2) ? 1 : 0); set(15, on && d > 0 && d < 4 ? 1 : 0); set(13, on && d > 2 && d < 6 ? 1 : 0); set(14, on && d > 4 ? 1 : 0);
    }
    return out;
  };
}

export function createGamepad() {
  // The controller in use. Windows may list it in any slot, next to other devices: stay with one until another is used.
  const standard = createStandard();
  let slot = -1;
  const busy = (p) => p.buttons.some((b) => b.value > 0.35) || p.axes.some((a) => Math.abs(a) > 0.5);
  return function gamepad() {
    let best = null;
    for (const raw of navigator.getGamepads?.() || []) {
      if (!raw || !raw.connected) continue;
      const p = standard(raw), score = (raw.mapping === 'standard' ? 1 : 0) + (busy(p) ? 4 : 0) + (raw.index === slot ? 2 : 0);
      if (!best || score > best.score) best = { p, score };
    }
    slot = best ? best.p.index : -1;
    return best ? best.p : null;
  };
}

export async function create(ctx) {
  const injected = new Set();
  let now = new Set(), prev = new Set();
  const axes = { x: 0, y: 0 }, look = { x: 0, y: 0 }, mouse = { x: 0, y: 0 };
  let injectedMove = null;
  // Codes held now, and codes that went down since the last frame, so a tap shorter than a frame still counts.
  const codes = new Set(), taps = new Set(), bindings = {};

  const press = (code) => { if (!codes.has(code)) taps.add(code); codes.add(code); };
  const clear = () => { codes.clear(); taps.clear(); };
  addEventListener('keydown', (e) => {
    press(e.code);
    if (e.code === 'Tab' || e.code === 'Space' || (api.locked && bindings[e.code])) e.preventDefault();
  });
  addEventListener('keyup', (e) => codes.delete(e.code));
  // The side buttons would otherwise take the browser back a page.
  const onMouse = (e) => {
    const code = `Mouse${e.button}`;
    if (e.type === 'mousedown') press(code); else codes.delete(code);
    if (e.button > 2) e.preventDefault();
  };
  addEventListener('mousedown', onMouse);
  addEventListener('mouseup', onMouse);
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('blur', clear);
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== ctx.canvas) return;
    mouse.x += e.movementX; mouse.y += e.movementY;
  });

  const gamepad = createGamepad();

  // Buttons already down when a menu closes do nothing in the game until they are let go.
  const stale = new Set(), padWas = new Set(), padNow = new Set();
  let inMenu = false, a = '', aT = 0, flask = false, trigger = '';
  ctx.events.on('throw', () => { flask = false; });
  ctx.events.on('weapon:swap', () => { flask = false; });

  function padButtons(pad, push) {
    padWas.clear(); padNow.forEach((i) => padWas.add(i)); padNow.clear();
    pad.buttons.forEach((b, i) => {
      if (b.value <= 0.35) stale.delete(i); else if (inMenu) stale.add(i); else if (!stale.has(i)) padNow.add(i);
    });
    inMenu = false;
    const hit = (i) => padNow.has(i) && !padWas.has(i);
    padNow.forEach((i) => PAD[i]?.forEach((name) => now.add(name)));

    // A: the press takes cover or vaults at once where it can ('grab', see mover.js). Otherwise a tap rolls and a hold runs.
    if (hit(0)) { a = 'wait'; aT = 0; now.add('grab'); } else if (padNow.has(0)) {
      aT += ctx.time.raw;
      if (a === 'wait' && aT > RUN_S && push > 0.35 && !now.has('aim') && !padNow.has(7)) a = 'run';
      if (a === 'run') now.add('run');
    } else { if (a === 'wait' && padWas.has(0) && aT < TAP_S) now.add('evade'); a = ''; }

    // D-pad up readies a flask; RT then shows its arc while held and throws on release. Any gun puts it away.
    const left = ctx.systems.weapons?.flasks || 0, phase = ctx.systems.horde?.phase;
    if (hit(12) && (flask || left)) { flask = !flask; ctx.systems.audio?.play?.('weapon_swap', { gain: 0.5, pos: ctx.systems.player?.pos }); }
    if (hit(13) || hit(14) || hit(15) || !left || phase === 'menu' || phase === 'over') flask = false;
    // What the trigger does is settled when it is pulled, so an empty hand never turns into a burst.
    if (!padNow.has(7)) trigger = ''; else if (!trigger) trigger = flask ? 'throw' : 'fire';
    if (trigger) now.add(trigger);
  }

  const curve = (v) => { const a = Math.abs(v); return a < DEAD ? 0 : Math.sign(v) * ((a - DEAD) / (1 - DEAD)) ** 1.7; };

  const api = {
    /** Stick or WASD, x right and y forward, length at most 1. */
    move: axes,
    /** Radians to turn this frame, x right and y down. */
    look,
    sensitivity: 0.0021,
    usingPad: false,
    /** The Gamepad in use now, or null. The menus read it while the game is paused. */
    gamepad() { inMenu = true; return gamepad(); },
    /** Gamepad: a flask is in hand, and the trigger throws it. */
    get flask() { return api.usingPad && flask; },
    /** The press of A has been used, so letting go of it must not roll as well. */
    spend() { a = 'spent'; },
    /** Live map of KeyboardEvent.code or 'Mouse0'..'Mouse4' to action. Read it; change it with bind(). */
    bindings,
    /** Replaces the whole map and lets go of everything held. bind(null) restores the defaults. Esc stays pause. */
    bind(map) {
      for (const code in bindings) delete bindings[code];
      Object.assign(bindings, map || DEFAULTS, FIXED);
      clear();
    },
    get locked() { return document.pointerLockElement === ctx.canvas; },
    lock() { ctx.canvas.requestPointerLock?.()?.catch?.(() => {}); },
    unlock() { document.exitPointerLock?.(); },
    down: (a) => now.has(a),
    pressed: (a) => now.has(a) && !prev.has(a),
    released: (a) => !now.has(a) && prev.has(a),
    /** Tests: inject({ actions: ['fire'], move: {x,y}, look: {x,y} }); inject(null) clears. */
    inject(o) {
      injected.clear(); injectedMove = null;
      if (!o) return;
      (o.actions || []).forEach((a) => injected.add(a));
      if (o.move) injectedMove = Array.isArray(o.move) ? { x: o.move[0] || 0, y: o.move[1] || 0 } : { x: o.move.x || 0, y: o.move.y || 0 };
      if (o.look) { mouse.x += o.look.x / api.sensitivity; mouse.y += o.look.y / api.sensitivity; }
    },
    update() {
      const swapSet = prev; prev = now; now = swapSet; now.clear();
      for (const set of [codes, taps]) set.forEach((code) => { if (bindings[code]) now.add(bindings[code]); });
      taps.clear();
      injected.forEach((a) => now.add(a));
      let x = (now.has('right') ? 1 : 0) - (now.has('left') ? 1 : 0);
      let y = (now.has('forward') ? 1 : 0) - (now.has('back') ? 1 : 0);
      look.x = mouse.x * api.sensitivity; look.y = mouse.y * api.sensitivity;
      if (mouse.x || mouse.y) api.usingPad = false;
      mouse.x = mouse.y = 0;
      const pad = gamepad();
      if (pad) {
        const px = curve(pad.axes[0]), py = -curve(pad.axes[1]), lx = curve(pad.axes[2]), ly = curve(pad.axes[3]);
        if (px || py || lx || ly || pad.buttons.some((b) => b.pressed)) api.usingPad = true;
        x += px; y += py;
        const turn = ctx.time.raw * api.sensitivity / 0.0021;   // the look sensitivity setting counts for the stick too
        look.x += lx * 3.2 * turn; look.y += ly * 2.2 * turn;
        padButtons(pad, Math.hypot(px, py));
      }
      if (injectedMove) { x = injectedMove.x; y = injectedMove.y; }
      const len = Math.hypot(x, y);
      axes.x = len > 1 ? x / len : x; axes.y = len > 1 ? y / len : y;
    },
  };
  api.bind(null);
  return api;
}
