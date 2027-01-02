/**
 * Key bindings: what the Controls screen lists, the player's own map, and the key names shown in every prompt.
 * The map itself lives in the input system (`input.bindings`, `input.bind`). This file saves it and keeps it usable: no
 * action is ever left without a key, and a key that is already taken changes places with the one it replaces.
 */
const KEY = 'cinderwake.keys.v1';

/** Two columns of [action, label, gamepad button, fixed text]. Rows without an action, and Pause, cannot be changed. */
export const COLUMNS = [
  ['Moving and building', [
    ['forward', 'Move forward', 'Left stick'], ['back', 'Move back', ''], ['left', 'Move left', ''], ['right', 'Move right', ''],
    ['run', 'Run', 'Hold A'], ['evade', 'Cover, roll, vault', 'A'], ['crouch', 'Crouch, and stand again', 'Press left stick'],
    ['use', 'Build, buy, repair (hold)', 'X'], ['prev', 'Previous in a list', 'D-pad left'], ['next', 'Next in a list', 'D-pad right'],
    ['skip', 'Start the wave', 'Y'], ['scores', 'Run record', 'LB'], ['pause', 'Pause', 'Menu'],
  ]],
  ['Fighting', [
    ['', 'Look', 'Right stick', 'Mouse'], ['aim', 'Aim', 'LT'], ['fire', 'Fire', 'RT'], ['vent', 'Cool your gun (hold)', 'RB'],
    ['melee', 'Splitter wedge', 'B'], ['throw', 'Ember flask (hold to aim)', 'D-pad up, RT'], ['swap', 'Swap weapon', ''], ['weapon1', 'Tidebreaker', 'D-pad right'],
    ['weapon2', 'Hullgate', 'D-pad left'], ['weapon3', 'Deepline', 'D-pad down'], ['shoulder', 'Swap shoulder', 'Press right stick'],
  ]],
];
export const FIXED = new Set(['', 'pause']);
const LABEL = new Map(COLUMNS.flatMap(([, rows]) => rows.map(([a, label]) => [a, label])));

const NAMES = {
  Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', Escape: 'Esc', Backspace: 'Back',
  ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt',
  ArrowUp: '\u25b2', ArrowDown: '\u25bc', ArrowLeft: '\u25c4', ArrowRight: '\u25ba', CapsLock: 'Caps', PageUp: 'Page up', PageDown: 'Page down',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/',
};
const nameOf = (code) => NAMES[code] || code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
/** Keys the browser or the system keeps for itself. */
const TAKEN = /^(F\d+|Meta.*|OS.*|PrintScreen|ContextMenu|Unidentified|)$/;

export function createBindings(ctx) {
  const input = ctx.systems.input, known = (a) => LABEL.has(a) && !FIXED.has(a), watchers = [];
  const codesOf = (a) => Object.keys(input.bindings).filter((c) => input.bindings[c] === a);
  const changed = () => watchers.forEach((f) => f());

  function load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* unreadable: keep the defaults */ }
    if (!saved || typeof saved !== 'object') return;
    const standard = { ...input.bindings }, map = {};
    for (const code in saved) if (known(saved[code]) && !TAKEN.test(code) && code !== 'Escape') map[code] = saved[code];
    // An action the saved map leaves out gets its usual key back, or the whole map is dropped if that key is in use.
    for (const code in standard) if (known(standard[code]) && !map[code] && !Object.values(map).includes(standard[code])) map[code] = standard[code];
    for (const a of LABEL.keys()) if (known(a) && !Object.values(map).includes(a)) return;
    input.bind(map);
  }
  load();

  return {
    /** Name of the first key for an action, as printed on its cap. */
    name: (a) => nameOf(codesOf(a)[0] || ''),
    names: (a) => codesOf(a).map(nameOf),
    label: (a) => LABEL.get(a),
    watch(fn) { watchers.push(fn); },
    /** Takes over a map made by another copy of this file, which has saved it already. */
    adopt(map) { input.bind(map); changed(); },
    /** Gives an action a new key. Returns null if the key cannot be used, else the action that had it, or ''. */
    set(action, code) {
      if (TAKEN.test(code)) return null;
      const map = { ...input.bindings }, mine = codesOf(action), other = map[code] && map[code] !== action ? map[code] : '';
      for (const c of mine) delete map[c];
      map[code] = action;
      if (other && !Object.values(map).includes(other)) map[mine[0]] = other;
      input.bind(map);
      try { localStorage.setItem(KEY, JSON.stringify(map)); } catch { /* lasts for this session only */ }
      changed();
      return other;
    },
    reset() {
      input.bind(null);
      try { localStorage.removeItem(KEY); } catch { /* nothing was saved */ }
      changed();
    },
  };
}
