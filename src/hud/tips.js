/**
 * First-time prompts. Each lesson waits until it is useful, stays until the player has done it, and is then never shown
 * again, in this run or a later one. Settings can bring them all back or turn them off.
 *
 * The same card carries the low-pressure warning, which is not a lesson: it shows every time.
 */
import { Vector3 } from 'three';
import { el, setOpacity, setClass, play } from './dom.js';

const KEY = 'cinderwake.tips.v1';
/** Seconds a lesson stays up if the player does nothing, how long it then waits, and how often it may come back. */
const STAY = 16, REST = 25, SHOWINGS = 3;
/** Share of full pressure at which the warning comes up, and at which it goes. */
const LOW = 0.34, SAFE = 0.45;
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

  let hits = 0, struckT = 0, bankT = 0, nearCover = false, lookT = 0, walked = 0;
  const last = new Vector3();
  const fighting = (st) => st.phase === 'combat';
  /** In order of urgency. `keys` holds [action, pad button, what it does]; `pad` is the text for a gamepad, and `stay` overrides STAY. */
  const LESSONS = [
    {
      id: 'cover', keys: [['evade', 'A', 'Take cover']], text: 'Press it beside a low wall. Aim to lean out and fire.',
      when: (st) => fighting(st) && !ctx.systems.player.inCover && (st.hp <= HURT || (struckT > 0 && nearCover)),
    },
    {
      id: 'vent', keys: [['vent', 'RB', 'Hold to cool your gun']], text: 'It cannot fire while the vents are open. Let go to shut them.',
      // An overheated gun says what to do under the reticle, so the tip stays out of it.
      when: (st) => fighting(st) && !st.locked && (st.heat > 0.62 || !!st.vent),
    },
    {
      id: 'bank', keys: [['', '', 'A hot gun hits harder']], text: 'In the Banked band each shot does up to 25% more, and a kill pays extra Alloy. Full heat locks the gun.',
      when: (st) => fighting(st) && seen.has('vent') && st.banked > 0 && !st.locked && !st.vent,
    },
    {
      id: 'fire', keys: [['aim', 'LT', 'Aim'], ['fire', 'RT', 'Fire']], text: 'Glowing seams and cores take the most damage.',
      when: (st, foes) => fighting(st) && foes.some(aimable),
    },
    {
      id: 'flask', keys: [['throw', 'LB', 'Throw an ember flask']], text: 'Hold to see its arc, then let go. Best on a group.',
      when: (st, foes) => fighting(st) && seen.has('fire') && st.flasks > 0 && grouped(foes, ctx.systems.player.pos),
    },
    {
      id: 'move', keys: [[['forward', 'left', 'back', 'right'], 'Left stick', 'Move'], ['run', 'Press left stick', 'Hold to run']], stay: Infinity,
      text: 'Turn with the mouse.', pad: 'Turn with the right stick.', when: (st) => st.phase === 'build' || fighting(st),
    },
    {
      id: 'swap', keys: [['swap', 'Y', 'Swap weapon']], text: 'The Hullgate breaks anything close. The Deepline reaches across the hall.',
      when: (st) => st.phase === 'build' && st.wave > 1,
    },
  ];
  for (const l of LESSONS) { l.up = l.rest = l.shown = 0; }

  function learn(id) {
    if (seen.has(id)) return;
    seen.add(id);
    try { localStorage.setItem(KEY, JSON.stringify([...seen])); } catch { /* remembered for this session only */ }
  }
  const off = [
    ctx.events.on('hit', (p = {}) => { if (p.source !== 'horde' && p.source !== 'enemy' && ++hits >= 4) learn('fire'); }),
    ctx.events.on('kill', (p = {}) => { if (p.banked > 0 && seen.has('vent')) learn('bank'); }),
    // The sting of a small scrape is not the moment for a lesson.
    ctx.events.on('player:damage', (p = {}) => { if (p.amount > 4) struckT = 10; }),
    ctx.events.on('cover:enter', () => { if (struckT > 0) learn('cover'); }),
    ctx.events.on('vent:end', (p = {}) => { if ((p.from ?? 0) - (p.heat ?? 0) > 0.2) learn('vent'); }),
    ctx.events.on('vent:cold', () => learn('vent')),
    ctx.events.on('throw', () => learn('flask')),
    ctx.events.on('weapon:swap', () => learn('swap')),
  ];

  let low = false, drawn = '', now = null;
  function draw(sig, keys, text, warn, pad) {
    if (sig === drawn) return;
    drawn = sig;
    head.innerHTML = keys.map(([k, p, what]) => `<b>${k ? key(k, p, pad) : ''}${what}</b>`).join('');
    body.textContent = text;
    setClass(card, 'warn', warn);
    play(card, [{ transform: 'translateY(.5em)' }, { transform: 'none' }], { duration: 180 });
  }

  return {
    /** The lesson on screen, for the weapon list and the bench. */
    get current() { return now?.id || null; },
    get low() { return low; },
    /** True while the card is on screen. */
    get shown() { return !!card._o; },
    /** @param foes living enemies, nearest first, with `_hudD` (distance squared) and `_hudIn` (on screen) set @param hidden true while something else needs the space @param busy true while the weapon list is open: only tips about it, or about moving, show */
    update(st, dt, foes, pad, hidden, busy) {
      struckT = Math.max(0, struckT - dt);
      const at = ctx.systems.player.pos, step = at.distanceTo(last);
      last.copy(at);
      // A longer step is a respawn.
      if (!seen.has('move') && step < 1 && (walked += step) > WALKED) learn('move');
      if ((lookT -= dt) <= 0) { lookT = 0.2; nearCover = coverBeside(ctx.systems.world?.covers || [], ctx.systems.player.pos); }
      const alive = fighting(st) || st.phase === 'clear';
      low = alive && st.hp > 0 && st.hp < (low ? SAFE : LOW);
      now = null;
      const held = () => busy && now && now.id !== 'swap' && now.id !== 'move';
      if (settings.values.tips && !low) {
        for (const l of LESSONS) {
          l.rest = Math.max(0, l.rest - dt);
          if (now || seen.has(l.id) || l.rest > 0 || !l.when(st, foes)) continue;
          now = l;
          if (hidden || held()) continue;
          if (l.id === 'bank' && (bankT += dt) > 9) learn('bank');
          if ((l.up += dt) > (l.stay || STAY)) { l.up = 0; l.rest = REST; if (++l.shown >= SHOWINGS) learn(l.id); }
        }
      }
      if (low) {
        const safe = ctx.systems.player.inCover;
        draw(`low${safe}${nearCover}${pad}`, safe ? [['', '', 'Stay down']] : [nearCover ? ['evade', 'A', 'Take cover'] : ['', '', 'Find cover']],
          safe ? 'Your suit refills once nothing has hit you for four seconds.' : 'Suit pressure is low. One more burst will put you down.', true, pad);
      } else if (now) {
        const text = (pad && now.pad) || now.text;
        draw(text + pad, now.keys, text, false, pad);
      }
      setOpacity(card, (low || now) && !hidden && (low || !held()) ? 1 : 0);
    },
    /** A new run keeps what was learnt and forgets what was happening. */
    begin() { hits = struckT = walked = 0; low = false; for (const l of LESSONS) l.up = l.rest = 0; },
    /** Shows every lesson again from the start. */
    again() {
      seen.clear(); bankT = hits = walked = 0;
      for (const l of LESSONS) l.up = l.rest = l.shown = 0;
      try { localStorage.removeItem(KEY); } catch { /* nothing was saved */ }
    },
    learn, seen,
    /** Draws the card again, after a key has changed. */
    redraw() { drawn = ''; },
    dispose() { off.forEach((f) => f()); },
  };
}
