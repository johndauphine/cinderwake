/**
 * Menu screens and the one focus system they share. Mouse, arrow keys or WASD, and stick or d-pad all move the same
 * `cur` item; Enter, Space or the south button activates it; Escape or the east button goes back. The strip along the
 * bottom names those buttons for whichever device was used last.
 *
 * While a screen is open, key and mouse presses are stopped at the window, so a click on a button never also fires
 * the gun. Releases still pass, so nothing stays held.
 */
import { el, setText, setClass, escapeHtml, play } from './dom.js';
import { stamp } from './glyphs.js';
import { etching } from './etchings.js';
import { ROWS } from './settings.js';
import { loadCredits, licenceName } from './credits.js';
import { COLUMNS, FIXED } from './bindings.js';

let logos = 0;
/** The name. Its gradients need ids of their own, because the early title and the game's are on the page together. */
const logo = (n = ++logos) => `<svg class="logo" viewBox="0 0 736 147" role="img" aria-label="CINDERWAKE">
<defs><linearGradient id="cwl${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2eee0"/><stop offset=".62" stop-color="#cfc9b4"/><stop offset="1" stop-color="#8c8a7c"/></linearGradient>
<linearGradient id="cwe${n}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff5a14" stop-opacity="0"/><stop offset=".12" stop-color="#ff8436"/><stop offset=".6" stop-color="#ffc36b"/><stop offset="1" stop-color="#ff5a14" stop-opacity="0"/></linearGradient>
<mask id="cwm${n}"><rect width="736" height="147" fill="#fff"/><path d="M-10 92L96 84L128 95L248 78L300 90L398 74L452 86L560 70L610 80L750 66" stroke="#000" stroke-width="5.500" fill="none"/></mask></defs>
<text x="0" y="112" textLength="730" lengthAdjust="spacingAndGlyphs" font-size="126" font-weight="700" fill="url(#cwl${n})" mask="url(#cwm${n})" style="font-family:Bahnschrift,'DIN Alternate','Segoe UI',sans-serif">CINDERWAKE</text>
<path d="M-10 92L96 84L128 95L248 78L300 90L398 74L452 86L560 70L610 80L750 66" stroke="url(#cwe${n})" stroke-width="2.200" fill="none"/></svg>`;

/** A gamepad button gets a key cap; a stick or a direction is written out. */
const padName = (s) => (/^(..?|View|Menu)$/.test(s) ? `<i class="key pad">${s}</i>` : s);
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createMenus(ctx, root, settings, binds, hooks) {
  const stack = [], screens = {};
  let cur = null, raf = 0, sound = true;
  const audio = (n) => sound && ctx.systems.audio?.play?.(n);
  const horde = () => ctx.systems.horde;

  // ---------------------------------------------------------------- building blocks
  function screen(name, scrim = true) {
    const e = el('div', `scr ${name}`, root);
    if (scrim) el('div', 'scrim', e);
    screens[name] = { e, name, opened: null, back: () => api.back(), leave: 'Back' };
    return screens[name];
  }
  /** Registers an element as focusable. `act` runs on activation, `turn(dir)` on left and right. */
  function item(e, act, turn) {
    e._item = { act, turn };
    e.addEventListener('mousemove', () => { if (cur !== e && !asking) focus(e, false); });
    e.addEventListener('click', (ev) => { if (e.tagName === 'A') ev.preventDefault(); focus(e, false); activate(e); });
    e.classList.add('f');
    return e;
  }
  const button = (parent, label, act, cls = 'item') => item(el('button', cls, parent, label), act);

  /** A box that scrolls, with a bar of our own that shows how much more there is and can be dragged. */
  const rails = [];
  function scroller(parent, cls = '') {
    const wrap = el('div', 'scrolls', parent), box = el('div', `scroll ${cls}`, wrap), more = el('div', 'fadeout', wrap), rail = el('div', 'rail', wrap), thumb = el('i', '', rail);
    const draw = () => {
      const all = box.scrollHeight, seen = box.clientHeight;
      if (!seen) return;
      setClass(wrap, 'more', all > seen + 4);
      const size = Math.max(0.08, seen / all), room = all - seen;
      thumb.style.height = `${size * 100}%`;
      thumb.style.transform = `translateY(${room > 0 ? ((box.scrollTop / room) * (1 - size) * 100) / size : 0}%)`;
      more.style.opacity = room - box.scrollTop > 4 ? 1 : 0;
    };
    const drag = (e) => { const r = rail.getBoundingClientRect(), half = thumb.offsetHeight / 2; box.scrollTop = ((e.clientY - r.top - half) / (r.height - 2 * half)) * (box.scrollHeight - box.clientHeight); };
    rail.addEventListener('pointerdown', (e) => { rail.setPointerCapture(e.pointerId); drag(e); });
    rail.addEventListener('pointermove', (e) => { if (rail.hasPointerCapture(e.pointerId)) drag(e); });
    box.addEventListener('scroll', draw, { passive: true });
    const watch = new ResizeObserver(draw);
    watch.observe(box);
    rails.push({ draw, watch });
    return box;
  }

  const itemsOf = (s) => [...s.e.querySelectorAll('.f')].filter((e) => !e.hidden);
  const top = () => stack[stack.length - 1];

  function focus(e, scroll = true) {
    if (cur && cur !== e) cur.classList.remove('cur');
    if (cur !== e && cur && e) audio('ui_hover');
    cur = e;
    if (!e) return;
    e.classList.add('cur');
    drawLegend();
    e.focus?.({ preventScroll: true });
    if (scroll) e.scrollIntoView({ block: 'nearest' });
  }

  // ---------------------------------------------------------------- button prompts
  const legend = el('div', 'legend', root);
  let onPad = false;
  function drawLegend() {
    const s = top();
    if (!s) return;
    const cap = (...ks) => ks.map((k) => `<i class="key ${onPad ? 'pad' : ''}">${k}</i>`).join(''), can = cur?._item, parts = [];
    parts.push(`${onPad ? cap('D-pad') : s.side ? cap('\u25c4', '\u25ba') : cap('\u25b2', '\u25bc')}Move`);
    if (can?.turn) parts.push(`${cap('\u25c4', '\u25ba')}Change`);
    const confirm = cap(onPad ? 'A' : 'Enter');
    if (can?.act && cur !== again3) parts.push(`${confirm}${can.turn ? 'Switch' : cur.tagName === 'A' ? 'Open link' : 'Select'}`);
    if (s === perk && !again3.hidden && !again3.classList.contains('off')) {
      const down = cur === again3 ? '' : `${cap(onPad ? 'D-pad ▼' : '▼')}then `;
      parts.push(`${down}${confirm}Reroll`);
    }
    if (s.leave) parts.push(`${cap(onPad ? 'B' : 'Esc')}${s.leave}`);
    const box = s.e.querySelector('.scroll');
    if (box && (s.long || box.scrollHeight > box.clientHeight + 4)) parts.push(`${onPad ? cap('Right stick') : cap('Page down')}Scroll`);
    const html = parts.map((p) => `<span>${p}</span>`).join('');
    if (legend._h !== html) legend.innerHTML = legend._h = html;
  }
  function device(pad) { if (onPad !== pad) { onPad = pad; drawLegend(); } }

  function activate(e) {
    if (!e?._item?.act) return;
    audio('ui_confirm');
    e._item.act();
  }

  /** Nearest item in a direction, by geometry, so grids, rows and lists need no wiring. */
  function step(dx, dy) {
    const s = top();
    if (!s) return;
    if (dx && cur?._item?.turn) { cur._item.turn(dx); audio('ui_hover'); return; }
    const list = itemsOf(s), box = s.e.querySelector('.scroll');
    if (!cur || !s.e.contains(cur)) { focus(list[0]); return; }
    if (s.inOrder && dy) { focus(list[(list.indexOf(cur) + dy + list.length) % list.length]); return; }
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bd = Infinity;
    for (const e of list) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect(), x = b.left + b.width / 2 - ax, y = b.top + b.height / 2 - ay;
      const along = x * dx + y * dy, across = Math.abs(x * dy) + Math.abs(y * dx);
      if (along < 4 || (dx && across > a.height)) continue;
      const d = along + across * 0.4;
      if (d < bd) { bd = d; best = e; }
    }
    if (box && dy && (box.contains(cur) || !best)) {
      // Long text between items is read by scrolling before the focus moves on.
      const v = box.getBoundingClientRect(), b = best?.getBoundingClientRect();
      const more = dy > 0 ? box.scrollTop + box.clientHeight < box.scrollHeight - 2 : box.scrollTop > 2;
      const far = !b || !box.contains(best) || (dy > 0 ? b.top > v.bottom + v.height * 0.3 : b.bottom < v.top - v.height * 0.3);
      if (more && far) { box.scrollTop += dy * v.height * 0.55; return; }
    }
    if (best) focus(best);
    else if (dy) focus(dy > 0 ? list[0] : list[list.length - 1]);
  }

  // ---------------------------------------------------------------- title
  const title = screen('title', false);
  el('div', 'veil', title.e);
  const cut = el('div', 'cut', title.e), col = el('div', 'col', title.e, logo());
  el('p', 'sub', col, 'The sea took Hesper Deep. The kilns kept burning. Hold the Tidegate Foundry for twenty-five waves.');
  const nav = el('nav', 'plate', col);
  button(nav, 'Hold the foundry', () => hooks.start());
  button(nav, 'Settings', () => api.open('settings'));
  button(nav, 'Controls', () => api.open('controls'));
  button(nav, 'Credits', () => api.open('credits'));
  const bestLine = el('div', 'best', title.e);
  title.opened = () => {
    const b = horde()?.best;
    bestLine.innerHTML = b?.wave ? `<b>Best: ${b.wave} ${b.wave === 1 ? 'wave' : 'waves'} held</b><span>${b.kills} Kilnborn broken in ${time(b.time)}</span>` : '';
  };
  title.back = () => {}; title.leave = '';

  // ---------------------------------------------------------------- pause
  const pause = screen('pause'), pp = el('div', 'panel plate slim', pause.e, '<h1>Paused</h1>');
  button(pp, 'Resume', () => hooks.resume());
  button(pp, 'Settings', () => api.open('settings'));
  button(pp, 'Controls', () => api.open('controls'));
  const again = button(pp, 'Restart run', () => confirm(again, 'Restart run', () => hooks.start()));
  const quit = button(pp, 'Leave for the title', () => confirm(quit, 'Leave for the title', () => hooks.title()));
  /** Two presses for anything that throws a run away. */
  function confirm(b, label, act) {
    const sure = b._sure;
    disarm();
    if (sure) { act(); return; }
    b._sure = true;
    setText(b, `${label}? Press again`);
  }
  function disarm() { again._sure = quit._sure = false; setText(again, 'Restart run'); setText(quit, 'Leave for the title'); }
  pause.opened = disarm;
  pause.back = () => hooks.resume(); pause.leave = 'Resume';

  // ---------------------------------------------------------------- settings
  const set = screen('settings'), sp = el('div', 'panel plate', set.e, '<h1>Settings</h1>'), sbox = scroller(sp, 'two'), rows = [], halves = [el('div', '', sbox), el('div', '', sbox)];
  // Left and right change a value here, so up and down walk through both columns.
  set.inOrder = true;
  let groups = 0, into = halves[0];
  for (const r of ROWS) {
    if (r.group) { into = halves[groups++ < 2 ? 0 : 1]; el('div', 'group', into, r.group); continue; }
    const b = el('div', 'row2', into);
    b.tabIndex = -1;
    el('div', '', b, `${r.label}${r.note ? `<small>${r.note}</small>` : ''}`);
    const mid = el('div', '', b), val = el('div', 'val', b), get = () => settings.values[r.key];
    let draw, act, turn;
    if (r.run) {
      const t = el('b', 'run', mid);
      draw = () => setText(t, r.button);
      act = () => { hooks[r.run](); setText(t, r.done); };
    } else if (r.from !== undefined) {
      const s = el('div', 'sl', mid), i = el('i', '', s);
      const put = (v) => settings.set(r.key, +Math.min(r.to, Math.max(r.from, Math.round(v / r.step) * r.step)).toFixed(3));
      draw = () => { i.style.transform = `translateX(${((get() - r.from) / (r.to - r.from)) * 100}%)`; setText(val, r.show(get())); };
      turn = (d) => { put(get() + d * r.step * (r.to - r.from > 20 * r.step ? 2 : 1)); draw(); };
      const drag = (e) => { const q = s.getBoundingClientRect(); put(r.from + ((e.clientX - q.left) / q.width) * (r.to - r.from)); draw(); };
      s.addEventListener('pointerdown', (e) => { s.setPointerCapture(e.pointerId); focus(b, false); drag(e); });
      s.addEventListener('pointermove', (e) => { if (s.hasPointerCapture(e.pointerId)) drag(e); });
    } else {
      const names = r.pick || ['off', 'on'], p = el('div', 'pick', mid), cells = names.map((n) => el('b', '', p, n));
      const idx = () => (r.pick ? names.indexOf(get()) : +get());
      draw = () => cells.forEach((c, k) => setClass(c, 'on', k === idx()));
      turn = (d) => {
        const k = (idx() + d + names.length) % names.length;
        settings.set(r.key, r.pick ? names[k] : !!k);
        draw(); reload.hidden = !settings.needsReload;
      };
      act = () => turn(1);
    }
    b.style.pointerEvents = 'auto';
    item(b, act, turn);
    rows.push(() => draw());
  }
  const sf = el('div', 'foot', sp);
  button(sf, 'Back', () => api.back());
  button(sf, 'Restore defaults', () => { settings.reset(); rows.forEach((d) => d()); reload.hidden = !settings.needsReload; });
  const reload = button(sf, 'Reload with new quality', () => {
    const u = new URL(location.href);
    u.searchParams.set('q', settings.values.quality);
    location.href = u.href;
  });
  set.opened = () => { rows.forEach((d) => d()); reload.hidden = !settings.needsReload; };

  // ---------------------------------------------------------------- controls
  const ctl = screen('controls'), cp = el('div', 'panel plate', ctl.e, '<h1>Controls</h1>'), hint = el('p', 'hint', cp), cbox = scroller(cp, 'two'), binders = [];
  const ASK = 'Choose a row, then press its new key or mouse button.';
  /** The row waiting for its new key, and whether the click that follows belongs to that press. */
  let asking = null, swallow = false;
  for (const [name, list] of COLUMNS) {
    const c = el('div', 'ctl', cbox, `<div class="bind h"><b>${name}</b><span>Key</span><span>Gamepad</span></div>`);
    for (const [action, label, button, fixed] of list) {
      const row = el(FIXED.has(action) ? 'div' : 'button', 'bind', c, `<b>${label}</b><span></span><span>${padName(button)}</span>`), k = row.children[1];
      binders.push(() => { k.innerHTML = asking === row ? 'Press a key' : fixed || binds.names(action).map((n) => `<i class="key">${escapeHtml(n)}</i>`).join(''); });
      row._action = action;
      if (!FIXED.has(action)) item(row, () => ask(row));
    }
  }
  function ask(row, text = row ? `Press the new key for \u201c${binds.label(row._action)}\u201d, or Esc to keep the old one.` : ASK) {
    asking = row; ctl.leave = row ? 'Keep the old key' : 'Back';
    setText(hint, text);
    binders.forEach((d) => d());
    drawLegend();
  }
  function give(code) {
    const a = asking._action, other = code === 'Escape' ? undefined : binds.set(a, code);
    if (other === null) { setText(hint, 'The browser keeps that key for itself. Press another, or Esc.'); return; }
    audio(other === undefined ? 'ui_hover' : 'ui_confirm');
    ask(null, other ? `${binds.label(a)} is now ${binds.name(a)}. ${binds.label(other)} is ${binds.names(other).join(' or ')}.` : ASK);
  }
  const cf = el('div', 'foot', cp);
  button(cf, 'Back', () => api.back());
  button(cf, 'Restore default keys', () => { binds.reset(); ask(null, 'Every key is back to its default.'); });
  ctl.opened = () => ask(null);

  // ---------------------------------------------------------------- credits
  const cred = screen('credits'), crp = el('div', 'panel plate', cred.e, '<h1>Credits</h1>'), crb = scroller(crp);
  button(el('div', 'foot', crp), 'Back', () => api.back());
  let credits = null;
  cred.long = true;
  function link(parent, label, url) {
    const a = el('a', 'ln', parent, `${label ? `${escapeHtml(label)}: ` : ''}${escapeHtml(url)}`);
    a.href = url; a.rel = 'noopener noreferrer';
    item(a, () => window.open(url, '_blank', 'noopener,noreferrer'));
  }
  cred.opened = () => {
    // A failed load is tried again next time the screen opens.
    credits = credits || loadCredits().then((data) => {
      if (data.missing.length) credits = null;
      crb.replaceChildren();
      el('p', 'lic', crb, 'CINDERWAKE is an original game, built with work shared by these people and projects.');
      for (const g of data.groups) {
        el('div', 'group', crb, escapeHtml(g.title));
        for (const it of g.items) {
          const c = el('div', 'cred', crb, `<b>${escapeHtml(it.name)}</b><span>${escapeHtml(it.author)}</span>`), lic = licenceName(it.license);
          if (it.licenseUrl) link(c, lic, it.licenseUrl); else el('span', '', c, escapeHtml(lic));
          if (it.note) el('span', '', c, escapeHtml(it.note));
          if (it.source) link(c, '', it.source);
          if (it.text) el('pre', 'lic', crb, escapeHtml(it.text.trim()));
        }
      }
      if (data.missing.length) el('p', 'lic', crb, `Could not load: ${escapeHtml(data.missing.join(', '))}. The files are in the assets folder.`);
      crb.scrollTop = 0; rails.forEach((r) => r.draw());
      if (top() === cred) focus(itemsOf(cred)[0], false);
      return data;
    });
  };

  // ---------------------------------------------------------------- perk choice
  const perk = screen('perk'), kp = el('div', 'panel plate', perk.e, '<h1>Choose one</h1>');
  const [lead, purse] = el('p', 'lead', kp, '<span></span><b></b>').children, cards = el('div', 'cards', kp), kf = el('div', 'foot', kp);
  const again3 = button(kf, '', () => {
    if (horde().reroll()) { drawPerks(); focus(cards.firstChild); } else audio('ui_deny');
  });
  function drawPerks() {
    const h = horde();
    cards.replaceChildren();
    h.choices.forEach((p, i) => {
      item(el('button', 'card', cards, `${etching(p.group)}${stamp(p.glyph)}<b>${escapeHtml(p.name)}</b><p>${escapeHtml(p.text)}</p><em>${escapeHtml(p.group)}</em>`), () => hooks.perk(i));
    });
    const fresh = h.choices.some((p) => !p.take);
    setText(lead, fresh ? `Wave ${h.wave} is held. Perks last for the rest of the run.` : `Wave ${h.wave} is held. You have every perk, so take supplies.`);
    setText(purse, `${h.alloy} Alloy`);
    setText(again3, h.alloy < h.rerollCost ? `Reroll costs ${h.rerollCost} Alloy. You need ${h.rerollCost - h.alloy} more.` : `Reroll for ${h.rerollCost} Alloy`);
    setClass(again3, 'off', h.alloy < h.rerollCost);
    again3.hidden = !h.canReroll;
  }
  perk.opened = () => {
    drawPerks();
    [...cards.children].forEach((c, i) => play(c, [{ opacity: 0, transform: 'translateY(1.6em)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 70 }));
  };
  perk.back = () => {}; perk.leave = ''; perk.side = true;

  // ---------------------------------------------------------------- run summary
  const over = screen('over'), op = el('div', 'panel plate sum', over.e, '<h1></h1>'), oh = op.firstChild;
  const big = el('p', 'big', op), cols = scroller(op, 'cols'), of = el('div', 'foot', op);
  button(of, 'Hold again', () => hooks.start());
  button(of, 'Leave for the title', () => hooks.title());
  over.opened = () => {
    const s = horde().summary;
    if (!s) return;
    const best = s.best;
    setText(oh, s.goal ? 'The foundry outlasted you' : 'The foundry is lost');
    setText(big, `${s.record ? 'A new best. ' : ''}You held ${s.cleared} ${s.cleared === 1 ? 'wave' : 'waves'} and went down on wave ${s.wave}.${!s.record && best.wave ? ` Your best is ${best.wave}.` : ''}`);
    cols.innerHTML = tally(s);
  };
  function tally(s) {
    const t = s.stats, line = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    return `<dl>${line('Kilnborn broken', t.kills)}${line('Executions', t.executions)}${line('Hot kills', t.hotKills)}${
      s.accuracy === null ? '' : line('Shots on target', `${Math.round(s.accuracy * 100)}%`)}${line('Alloy earned', t.earned)}${line('Defences built', t.built)}${
      line('Times down', t.downs)}${line('Time held', time(t.time))}</dl><div class="took ${s.perks.length > 8 ? 'many' : ''}">${
      s.perks.length ? s.perks.map((p) => `<div>${stamp(p.glyph)}<span>${escapeHtml(p.name)}</span></div>`).join('') : '<div>No perks taken</div>'}</div>`;
  }
  over.back = () => {}; over.leave = ''; over.side = true;

  // ---------------------------------------------------------------- victory: the whole screen, until the player chooses
  const won = screen('won'), wc = el('div', 'col', won.e, '<h1>The foundry holds</h1>');
  const wl = el('p', 'big', wc), wb = el('div', 'sum', wc), ws = scroller(wb, 'cols'), wf = el('div', 'foot', wc);
  button(wf, 'Keep holding', () => hooks.holdOn());
  button(wf, 'Leave for the title', () => hooks.title());
  won.opened = () => {
    const s = horde().summary;
    if (!s) return;
    setText(wl, `Twenty-five waves in ${time(s.stats.time)}.${s.record ? ' A new best.' : ''} The kilns are still burning, and harder waves will come if you stay.`);
    ws.innerHTML = tally(s);
  };
  won.back = () => {}; won.leave = ''; won.side = true;

  // ---------------------------------------------------------------- stack
  function show(s, on) {
    if (on) {
      s.e.classList.add('on');
      play(s.e, [{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
    } else {
      play(s.e, [{ opacity: 1 }, { opacity: 0 }], { duration: 140 }).onfinish = () => { if (top() !== s) s.e.classList.remove('on'); };
    }
  }

  // ---------------------------------------------------------------- input
  const KEY = {
    ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
  };
  function onKey(e) {
    const s = top();
    if (!s || api.asleep) return;
    e.stopPropagation();
    device(false);
    if (asking) { e.preventDefault(); if (!e.repeat) give(e.code); return; }
    if (KEY[e.code]) step(...KEY[e.code]);
    else if (e.code === 'Tab') step(0, e.shiftKey ? -1 : 1);
    else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) activate(cur);
    else if ((e.code === 'Escape' || e.code === 'Backspace') && !e.repeat) s.back();
    else if (e.code === 'PageDown' || e.code === 'PageUp') { const b = s.e.querySelector('.scroll'); if (b) b.scrollTop += (e.code === 'PageDown' ? 0.9 : -0.9) * b.clientHeight; }
    else return;
    e.preventDefault();
  }
  const onMouse = (e) => {
    if (!top() || api.asleep) return;
    e.stopPropagation(); device(false);
    if (asking) { e.preventDefault(); swallow = e.button === 0; give(`Mouse${e.button}`); }
  };
  const onClick = (e) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } };
  addEventListener('keydown', onKey, true);
  addEventListener('mousedown', onMouse, true);
  addEventListener('click', onClick, true);

  // The game loop may be paused behind a menu, so the pad is read on its own frame callback.
  const held = {};
  let next = 0;
  function pad(now) {
    raf = top() ? requestAnimationFrame(pad) : 0;
    const input = ctx.systems.input, s = top();
    const p = input?.gamepad ? input.gamepad() : [...(navigator.getGamepads?.() || [])].find(Boolean);
    if (!p || !s || api.asleep) return;
    const once = (i) => { const d = !!p.buttons[i]?.pressed, was = held[i]; held[i] = d; return d && was === false; };
    const south = once(0), east = once(1), menu = once(9);
    const x = (p.buttons[15]?.pressed ? 1 : 0) - (p.buttons[14]?.pressed ? 1 : 0) || (Math.abs(p.axes[0]) > 0.5 ? Math.sign(p.axes[0]) : 0);
    const y = (p.buttons[13]?.pressed ? 1 : 0) - (p.buttons[12]?.pressed ? 1 : 0) || (Math.abs(p.axes[1]) > 0.5 ? Math.sign(p.axes[1]) : 0);
    if (x || y || south || east) device(true);
    if (asking) { if (east) give('Escape'); return; }
    if (!x && !y) next = 0;
    else if (now > next) { step(y ? 0 : x, y); next = now + (next ? 110 : 340); }
    const box = s.e.querySelector('.scroll');
    if (box && Math.abs(p.axes[3]) > 0.2) box.scrollTop += p.axes[3] * 14;
    if (south) activate(cur);
    else if (east || (menu && s === pause)) s.back();
  }

  const api = {
    screens, cut,
    /** While true, keys, clicks and the gamepad belong to someone else: the early title lies on top. */
    asleep: false,
    /** True while a row waits for its new key. */
    get asking() { return !!asking; },
    /** The open screens from the bottom up, each with the number of its chosen item, and how far the top one is scrolled. */
    get place() {
      return { open: stack.map((s, i) => ({ name: s.name, item: itemsOf(s).indexOf(stack[i + 1] ? stack[i + 1].from : cur) })), scroll: top()?.e.querySelector('.scroll')?.scrollTop || 0 };
    },
    /** Goes to a place read from another menu, at once. */
    go({ open, scroll }) {
      sound = false;
      for (const { name, item } of open) { this.open(name); focus(itemsOf(screens[name])[item] || itemsOf(screens[name])[0], false); }
      sound = true;
      const box = top()?.e.querySelector('.scroll');
      if (box) box.scrollTop = scroll;
      // Credits rebuild their links asynchronously, after the early menu has handed over.
      if (top() === cred) credits?.then(() => {
        if (top() !== cred) return;
        const link = itemsOf(cred)[open[open.length - 1].item];
        if (link) focus(link, false);
        crb.scrollTop = scroll;
      });
      this.settle();
    },
    /** Ends every fade between screens. */
    settle() { for (const s of Object.values(screens)) if (s.e._a?.playState === 'running') s.e._a.finish(); },
    /** Shows each screen for a few frames; see prepaint in index.js. */
    async prepaint(frames) {
      const card = `${stamp('flask')}<b>Backdraft</b><p>0123456789%, a line of text</p><em>Group</em>`;
      for (const s of Object.values(screens)) {
        const was = s.e.getAttribute('style'), on = s.e.classList.contains('on');
        const box = s === perk ? cards : s.e.querySelector('.foot, .col, .panel') || s.e;
        const extra = [0, 1, 2].map((i) => el('button', `card f ${i ? '' : 'cur'}`, box, card));
        s.e.classList.add('on'); s.e.style.opacity = 1;
        try { await frames(4); } finally {
          extra.forEach((e) => e.remove());
          s.e.classList.toggle('on', on);
          if (was === null) s.e.removeAttribute('style'); else s.e.setAttribute('style', was);
        }
      }
    },
    get open_() { return top()?.name || null; },
    get focused() { return cur; },
    open(name) {
      const s = screens[name];
      if (top() === s) return;
      if (top()) show(top(), false);
      s.from = cur;
      stack.push(s);
      root.classList.add('menu');
      show(s, true);
      s.opened?.();
      onPad = !!ctx.systems.input?.usingPad;
      sound = false; focus(itemsOf(s)[0], false); sound = true;
      const b = s.e.querySelector('.scroll');
      if (b) b.scrollTop = 0;
      rails.forEach((r) => r.draw());
      if (!raf) {
        // Buttons already held when a menu opens must be released before they count.
        for (const k in held) held[k] = true;
        raf = requestAnimationFrame(pad);
      }
    },
    back() {
      if (stack.length < 2) return;
      const s = stack.pop();
      show(s, false);
      show(top(), true);
      top().opened?.();
      sound = false; focus(s.from && top().e.contains(s.from) ? s.from : itemsOf(top())[0], false); sound = true;
      audio('ui_hover');
    },
    closeAll() {
      asking = null;
      while (stack.length) show(stack.pop(), false);
      root.classList.remove('menu');
      if (cur) { cur.classList.remove('cur'); cur.blur?.(); cur = null; }
    },
    dispose() {
      cancelAnimationFrame(raf); rails.forEach((r) => r.watch.disconnect());
      removeEventListener('keydown', onKey, true);
      removeEventListener('mousedown', onMouse, true);
      removeEventListener('click', onClick, true);
    },
  };
  return api;
}
