/** Keyboard, mouse and gamepad mapped to named actions. */
const KEYS = {
  Space: 'evade', ShiftLeft: 'run', KeyR: 'vent', KeyF: 'melee', KeyE: 'use', KeyG: 'throw', KeyC: 'crouch',
  Digit1: 'weapon1', Digit2: 'weapon2', Digit3: 'weapon3', KeyQ: 'swap', Tab: 'scores', Enter: 'skip', Escape: 'pause',
  KeyV: 'shoulder',
};
const MOUSE = { 0: 'fire', 2: 'aim', 1: 'melee' };
const PAD = { 0: 'evade', 1: 'melee', 2: 'use', 3: 'swap', 4: 'throw', 5: 'vent', 6: 'aim', 7: 'fire', 8: 'scores', 9: 'pause', 10: 'run', 11: 'shoulder', 12: 'weapon1', 13: 'skip', 14: 'weapon2', 15: 'weapon3' };
const DEAD = 0.16;

export async function create(ctx) {
  const held = new Set(), injected = new Set();
  let now = new Set(), prev = new Set();
  const axes = { x: 0, y: 0 }, look = { x: 0, y: 0 }, mouse = { x: 0, y: 0 };
  let injectedMove = null;
  const codes = new Set();

  addEventListener('keydown', (e) => {
    codes.add(e.code);
    if (KEYS[e.code]) held.add(KEYS[e.code]);
    if (['Tab', 'Space'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => { codes.delete(e.code); held.delete(KEYS[e.code]); });
  addEventListener('mousedown', (e) => { if (MOUSE[e.button]) held.add(MOUSE[e.button]); });
  addEventListener('mouseup', (e) => held.delete(MOUSE[e.button]));
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('blur', () => { held.clear(); codes.clear(); });
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== ctx.canvas) return;
    mouse.x += e.movementX; mouse.y += e.movementY;
  });

  const curve = (v) => { const a = Math.abs(v); return a < DEAD ? 0 : Math.sign(v) * ((a - DEAD) / (1 - DEAD)) ** 1.7; };

  const api = {
    /** Stick or WASD, x right and y forward, length at most 1. */
    move: axes,
    /** Radians to turn this frame, x right and y down. */
    look,
    sensitivity: 0.0021,
    usingPad: false,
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
      held.forEach((a) => now.add(a));
      injected.forEach((a) => now.add(a));
      let x = (codes.has('KeyD') ? 1 : 0) - (codes.has('KeyA') ? 1 : 0);
      let y = (codes.has('KeyW') ? 1 : 0) - (codes.has('KeyS') ? 1 : 0);
      look.x = mouse.x * api.sensitivity; look.y = mouse.y * api.sensitivity;
      if (mouse.x || mouse.y) api.usingPad = false;
      mouse.x = mouse.y = 0;
      const pad = navigator.getGamepads?.()[0];
      if (pad) {
        const px = curve(pad.axes[0]), py = -curve(pad.axes[1]), lx = curve(pad.axes[2]), ly = curve(pad.axes[3]);
        if (px || py || lx || ly || pad.buttons.some((b) => b.pressed)) api.usingPad = true;
        x += px; y += py;
        look.x += lx * 3.2 * ctx.time.raw; look.y += ly * 2.2 * ctx.time.raw;
        pad.buttons.forEach((b, i) => { if (b.value > 0.35 && PAD[i]) now.add(PAD[i]); });
      }
      if (injectedMove) { x = injectedMove.x; y = injectedMove.y; }
      const len = Math.hypot(x, y);
      axes.x = len > 1 ? x / len : x; axes.y = len > 1 ? y / len : y;
    },
  };
  return api;
}
