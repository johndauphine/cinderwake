/**
 * First-time hints. In a fight a hint is one short line at the lower edge, shown when it is useful. If the player has not
 * followed it, the next build phase explains it once. A hint that was followed or explained never returns, in this run or
 * a later one. Settings can bring them all back or turn them off.
 *
 * The same card carries the low-pressure warning, which is not a lesson: it shows every time.
 */
import { Vector3 } from 'three';
import { el, setOpacity, setClass, play } from './dom.js';
import { LOW_HP } from './state.js';

const KEY = 'cinderwake.tips.v1';
/** Seconds a line stays up in a fight, how long it then waits, and how often it may come back. */
const LINE_S = 6, REST_S = 30, LINES = 2;
/** Seconds a hint is explained for in a build phase. */
const EXPLAIN_S = 9;
/** Share of full pressure at which the warning goes again. */
const SAFE = 0.45;
/** Share at which cover is the one thing worth teaching, and metres walked that show the player knows how. */
const HURT = 0.5, WALKED = 4;

/** On screen and within 34 m. */
const aimable = (e) => e._hudIn && e._hudD < 34 * 34;

/** True when three living enemies stand within 5 m of each other, on screen and 6 to 26 m from the player. */
function grouped(list, me) {
  for (const a of list) {
    const d = a.pos.distanceTo(me);
    if (!a._hudIn || d < 6 || d > 26) continue;
    let n = 0;
    for (const b of list) if (a.pos.distanceToSquared(b.pos) < 25) n++;
    if (n >= 3) return true;
  }
  return false;
}

/** Distance at which a wall counts as beside the player. */
const BESIDE = 2.6;
/** True when a cover edge on this floor is within reach. */
function coverBeside(list, p) {
  for (const { a, b } of list) {
    if (Math.abs(a.y - p.y) > 0.6) continue;
    const x = b.x - a.x, z = b.z - a.z, k = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z)));
    if (Math.hypot(a.x + x * k - p.x, a.z + z * k - p.z) < BESIDE) return true;
  }
  return false;
}

/** @param key (action, pad button, usingPad) => markup for one key cap, or for several if `action` is a list */
export function createTips(ctx, parent, settings, key) {
  const card = el('div', 'tip', parent), head = el('div', 'do', card), body = el('span', '', card);
  const seen = new Set();
  try { for (const id of JSON.parse(localStorage.getItem(KEY)) || []) seen.add(id); } catch { /* nothing saved yet */ }

  let hits = 0, shots = 0, struckT = 0, nearCover = false, lookT = 0, walked = 0;
  const last = new Vector3();
  const fighting = (st) => st.phase === 'combat';
  /**
   * In order of urgency. `keys` holds [action, pad button, what it does] and `pad` is the text for a gamepad. `fight` says
   * when it is useful in a fight; one that is `quiet` needs more than a line, so it waits for the build phase. `build` is for
   * hints that belong there from the start, and `stay` overrides EXPLAIN_S.
   */
  const LESSONS = [
    {
      id: 'cover', keys: [['evade', 'A', 'Take cover']], text: 'Press it beside a low wall. Aim to lean out and fire.',
      fight: (st) => !ctx.systems.player.inCover && (st.hp <= HURT || (struckT > 0 && nearCover)),
    },
    {
      id: 'vent', keys: [['vent', 'RB', 'Hold to cool your gun']], text: 'It cannot fire while the vents are open. Let go to shut them.',
      // The small label accompanies the dial. Reserve the centre for a lock.
      fight: (st) => !st.locked && st.heat > 0.62 && !st.vent,
    },
    {
      id: 'bank', keys: [['', '', 'A hot gun hits harder']], text: 'In the Banked band each shot does up to 25% more, and a kill pays extra Alloy. Full heat locks the gun.',
      quiet: true, fight: (st) => seen.has('vent') && st.banked > 0 && !st.locked && !st.vent,
    },
    {
      id: 'fire', keys: [['aim', 'LT', 'Aim'], ['fire', 'RT', 'Fire']], text: 'Glowing seams and cores take the most damage.',
      fight: (st, foes) => foes.some(aimable),
    },
    {
      id: 'flask', keys: [['throw', 'LB', 'Throw an ember flask']], text: 'Hold to see its arc, then let go. Best on a group.',
      padKeys: [['throw', 'D-pad up', 'Ready an ember flask']], pad: 'Then hold RT to see its arc, and let go to throw. Best on a group.',
      fight: (st, foes) => seen.has('fire') && st.flasks > 0 && grouped(foes, ctx.systems.player.pos),
    },
    {
      id: 'move', keys: [[['forward', 'left', 'back', 'right'], 'Left stick', 'Move'], ['run', 'A', 'Hold to run']], stay: 20,
      text: 'Turn with the mouse.', pad: 'Turn with the right stick.', build: (st) => st.wave === 1,
    },
    {
      id: 'swap', keys: [['swap', 'D-pad', 'Swap weapon']], text: 'The Hullgate breaks anything close. The Deepline reaches across the hall.',
      build: (st) => st.wave > 1,
    },
  ];
  /** `met` once its moment has come in a fight, `lines` shown so far, and how long the line and the explanation have been up. */
  const fresh = () => { for (const l of LESSONS) { l.met = false; l.lines = l.rest = l.lineT = l.toldT = 0; } };
  fresh();

  function learn(id) {
    if (seen.has(id)) return;
    seen.add(id);
    try { localStorage.setItem(KEY, JSON.stringify([...seen])); } catch { /* remembered for this session only */ }
  }
  const off = [
    ctx.events.on('hit', (p = {}) => { if (p.source !== 'horde' && p.source !== 'enemy' && ++hits >= 2) learn('fire'); }),
    ctx.events.on('shot', (p) => { if ((!p || p.source === undefined || p.source === 'player') && ++shots >= 6) learn('fire'); }),
    ctx.events.on('kill', (p = {}) => { if (p.banked > 0 && seen.has('vent')) learn('bank'); }),
    // The sting of a small scrape is not the moment for a lesson.
    ctx.events.on('player:damage', (p = {}) => { if (p.amount > 4) struckT = 10; }),
    ctx.events.on('cover:enter', () => learn('cover')),
    ctx.events.on('vent:end', () => learn('vent')),
    ctx.events.on('vent:cold', () => learn('vent')),
    ctx.events.on('throw', () => learn('flask')),
    ctx.events.on('weapon:swap', () => learn('swap')),
  ];

  let low = false, drawn = '', now = null;
  function draw(sig, keys, text, warn, pad, line) {
    if (sig === drawn) return;
    drawn = sig;
    const vent = line && now?.id === 'vent';
    setClass(card, 'vent', vent);
    head.innerHTML = vent ? `<b>Hold ${key('vent', 'RB', pad)}<br>to vent</b>`
      : keys.map(([k, p, what]) => `<b>${k ? key(k, p, pad) : ''}${what}</b>`).join('');
    setClass(card, 'wide', vent && head.querySelector('.key').textContent.length > 3);
    body.textContent = text;
    setClass(card, 'warn', warn); setClass(card, 'line', line);
    play(card, [{ transform: 'translateY(.5em)' }, { transform: 'none' }], { duration: 180 });
  }

  return {
    /** The lesson on screen, for the weapon list and the bench. */
    get current() { return now?.id || null; },
    get low() { return low; },
    /** True while the card is on screen. */
    get shown() { return !!card._o; },
    /** @param foes living enemies, nearest first, with `_hudD` (distance squared) and `_hudIn` (on screen) set @param hidden true while something else needs the place */
    update(st, dt, foes, pad, hidden) {
      struckT = Math.max(0, struckT - dt);
      const at = ctx.systems.player.pos, step = at.distanceTo(last);
      last.copy(at);
      // A longer step is a respawn.
      if (!seen.has('move') && step < 1 && (walked += step) > WALKED) learn('move');
      if ((lookT -= dt) <= 0) { lookT = 0.2; nearCover = coverBeside(ctx.systems.world?.covers || [], ctx.systems.player.pos); }
      const fight = fighting(st);
      low = (fight || st.phase === 'clear') && st.hp > 0 && st.hp < (low ? SAFE : LOW_HP);
      now = null;
      if (settings.values.tips && !low) {
        for (const l of LESSONS) {
          l.rest = Math.max(0, l.rest - dt);
          if (seen.has(l.id)) continue;
          if (fight) {
            if (!l.fight?.(st, foes)) continue;
            l.met = true;
            if (now || l.quiet || l.rest > 0 || l.lines >= LINES) continue;
            now = l;
            if (!hidden && (l.lineT += dt) > LINE_S) { l.lineT = 0; l.rest = REST_S; l.lines++; }
          } else if (!now && st.phase === 'build' && (l.build ? l.build(st) : l.met)) {
            now = l;
            if (!hidden && (l.toldT += dt) > (l.stay || EXPLAIN_S)) learn(l.id);
          }
        }
      }
      if (low) {
        const safe = ctx.systems.player.inCover;
        draw(`low${safe}${nearCover}${pad}`, [safe ? ['', '', 'Stay down while your suit refills'] : nearCover ? ['evade', 'A', 'Take cover'] : ['', '', 'Suit pressure low: find cover']], '', true, pad, true);
      } else if (now) {
        const text = (pad && now.pad) || now.text;
        draw(text + pad + fight, (pad && now.padKeys) || now.keys, text, false, pad, fight);
      }
      setOpacity(card, (low || now) && !hidden ? 1 : 0);
    },
    /** A new run keeps what was learnt and forgets what was happening. */
    begin() { hits = shots = struckT = walked = 0; low = false; for (const l of LESSONS) l.rest = l.lineT = 0; },
    /** Shows every lesson again from the start. */
    again() {
      seen.clear(); hits = shots = walked = 0;
      fresh();
      try { localStorage.removeItem(KEY); } catch { /* nothing was saved */ }
    },
    learn, seen,
    /** Draws the card again, after a key has changed. */
    redraw() { drawn = ''; },
    dispose() { off.forEach((f) => f()); },
  };
}
