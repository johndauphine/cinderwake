/**
 * Interface: the play layer and the menus over it.
 * Contract: toast(t), marker(o), show(b).
 *   toast(text | { title, text, tone: 'info'|'warn'|'bad' })
 *   marker({ pos, kind, label, ttl, id }) -> { remove() }   kinds are listed in markers.js
 * Beyond it: banner(title, text), pause(on), menus, settings, cost (average ms per frame), state (see state.js).
 */
import * as THREE from 'three';
import { CSS } from './style.js';
import { el, setText, setTransform, setOpacity, setClass, play, escapeHtml } from './dom.js';
import { glyph, stamp } from './glyphs.js';
import { OVER_BLACK } from '../horde/index.js';
import { createReader } from './state.js';
import { createSettings } from './settings.js';
import { createDial, createHeatArc, createPressure, createWavePlate, createClock } from './instruments.js';
import { createReticle } from './reticle.js';
import { createMarkers } from './markers.js';
import { createMenus } from './menus.js';
import { createTips } from './tips.js';
import { createBindings } from './bindings.js';

const WEAPON = { tidebreaker: 'Tidebreaker', hullgate: 'Hullgate', deepline: 'Deepline', flask: 'Ember flask' };
/** Order of the weapon keys, if the weapons system does not give one. */
const SLOTS = ['tidebreaker', 'hullgate', 'deepline'];
const PLATE = 'M4 2L30 2L34 14L17 28L0 14z';
const posOf = (e) => e?.pos || e?.position || e?.root?.position || e?.group?.position || null;
const gone = (e) => !!(e.dead || e.dying || e.alive === false || (e.hp !== undefined && e.hp <= 0));

/** Slow camera moves behind the title: from, to, look at, field of view. */
const TITLE_SHOTS = [
  { a: [-1.5, 2, 22.4], b: [-0.9, 2.5, 21.2], look: [-2, 3.2, -16], fov: 52 },
  { a: [15, 6.6, 9.5], b: [9.5, 7.6, 14.5], look: [-1, 1.6, -2], fov: 46 },
  { a: [-12.5, 2.2, 9.5], b: [-10.2, 3.2, 4.8], look: [1.5, 2.6, -3], fov: 50 },
];
const SHOT_S = 13;
/** The Saint's sealed cores: this note belongs under its bar, not in the corner. */
const CORE_NOTE = /core plates/i;

export async function create(ctx) {
  const { events } = ctx;
  const style = el('style', '', document.head, CSS);
  const root = el('div', 'cw', ctx.ui), layer = el('div', 'cw-play', root);
  const binds = createBindings(ctx), settings = createSettings(ctx), reader = createReader(ctx), staged = ctx.params.has('shot');
  const calm = () => settings.values.reducedFlash;

  // ---------------------------------------------------------------- play layer
  const rim = el('div', 'rim', layer), hurt = el('div', 'hurt', layer), cold = el('div', 'cold', layer);
  const centre = el('div', 'centre', layer), reticle = createReticle(centre), heatArc = createHeatArc(centre);
  const markers = createMarkers(ctx, el('div', 'abs', layer), reticle.crosses);
  const area = el('div', 'cw-safearea', layer);
  const plate = createWavePlate(area), pressure = createPressure(area);
  const clock = createClock(el('div', 'top', area));

  const alloy = el('div', 'alloy', area), av = el('div', 'v', alloy, `${glyph('ingot')}<span></span>`).lastChild, gains = el('div', 'gains', alloy);
  const toasts = el('div', 'toasts', area);

  const arms = el('div', 'arms', area), flasks = el('div', 'fl', arms, `${glyph('flask')}<span></span>`), fn = flasks.lastChild;
  const gun = el('div', 'gun', arms), gunIcon = el('div', '', gun), gunName = el('b', '', gun);
  const rack = el('div', 'rack', area), dial = createDial(area);

  const boss = el('div', 'boss', area), bossName = el('div', 'name', boss, 'Crucible Saint'), bar = el('div', 'bar', boss);
  const lag = el('i', 'lag', bar), fill = el('i', '', bar), under = el('div', 'under', boss);
  el('div', 'what', under, 'Core plates');
  const plates = el('div', 'plates', under);
  const say = el('div', 'say', under);
  const cores = [0, 1, 2].map(() => {
    const s = el('div', '', plates, `<svg viewBox="0 0 34 30"><path class="o" d="${PLATE}"/><path class="f_" d="M7 5L27 5L30 13.500L17 24L4 13.500z"/><path class="x" d="M8 4L16 12L13 17L20 25"/></svg>`);
    return { s, f: s.querySelector('.f_') };
  });

  const banner = el('div', 'banner', layer), bh = el('h2', '', banner);
  el('i', '', banner);
  const bp = el('p', '', banner);

  const prompt = el('div', 'prompt plate', layer), phd = el('div', 'hd', prompt), ptitle = el('span', '', phd), purse = el('span', '', phd);
  const opts = el('div', 'opts', prompt), pinfo = el('div', 'info', prompt), keys = el('div', 'keys', prompt), hold = el('div', 'hold', prompt);

  const cap = (key, pad) => `<i class="key ${pad ? 'pad' : ''}">${key}</i>`;
  const tips = createTips(ctx, layer, settings, (action, button, pad) => cap(pad ? button : binds.name(action), pad));
  binds.watch(() => { promptRev = -1; clock.go._pad = null; rackSig = ''; tips.redraw(); });

  const downed = el('div', 'downed', layer, '<div class="sec"><b></b><span></span></div><div class="say"><b></b><span></span></div><div class="bar"><i></i></div>');
  const [dSec, dTitle] = downed.querySelectorAll('b'), [dUnit, dText] = downed.querySelectorAll('span'), dBar = downed.querySelector('i');
  const scores = el('div', 'scores sum plate', layer), scoreBody = el('div', '', scores);
  const black = el('div', 'black', root);

  // ---------------------------------------------------------------- scale
  let W = 1, H = 1, em = 16;
  function resize() {
    W = innerWidth; H = innerHeight;
    // 16 px at 1920x1080. Never below 13 px, so 1280x720 stays readable; ultrawide follows the height.
    em = Math.max(13, 16 * Math.min(H / 1080, W / 1720));
    root.style.fontSize = `${em}px`;
    for (const g of [dial, heatArc, plate, pressure, clock]) g.scale(em);
  }
  addEventListener('resize', resize);
  resize();

  // ---------------------------------------------------------------- messages
  /** One line for each source of Alloy. Gains from the same source add up while its line is still on screen. */
  const ledger = new Map();
  function enter(amount, why) {
    const key = `${why}${amount < 0}`;
    let l = ledger.get(key);
    if (!l) {
      l = { sum: 0, n: 0, e: el('div', amount < 0 ? 'out' : '', null, '<span></span><b></b>') };
      ledger.set(key, l);
      gains.prepend(l.e);
      if (gains.children.length > 3) for (const [k, o] of ledger) if (o.e === gains.lastChild) { o.e._a?.cancel(); o.e.remove(); ledger.delete(k); }
    }
    l.sum += amount; l.n++;
    l.e.firstChild.textContent = l.n > 1 ? `${why} \u00d7${l.n}` : why;
    l.e.lastChild.textContent = `${amount < 0 ? '\u2212' : '+'}${Math.abs(l.sum)}`;
    const line = l;
    play(l.e, [{ opacity: l.n > 1 ? 1 : 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: 2800 })
      .onfinish = () => { line.e.remove(); if (ledger.get(key) === line) ledger.delete(key); };
  }
  function toast(t) {
    const o = typeof t === 'string' ? { title: t } : t || {};
    const e = el('div', `toast ${o.tone || ''}`, null, `<b>${escapeHtml(o.title)}</b>${o.text ? `<span>${escapeHtml(o.text)}</span>` : ''}`);
    toasts.prepend(e);
    while (toasts.children.length > 4) toasts.lastChild.remove();
    play(e, [{ opacity: 0, transform: 'translateX(1.5em)' }, { opacity: 1, transform: 'none', offset: 0.05 }, { opacity: 1, transform: 'none', offset: 0.92 }, { opacity: 0, transform: 'none' }], { duration: o.ms || 4200 })
      .onfinish = () => e.remove();
  }
  function showBanner(title, text = '', ms = 3400) {
    setText(bh, title); setText(bp, text);
    play(banner, [{ opacity: 0, transform: 'translateY(.6em)' }, { opacity: 1, transform: 'none', offset: 0.09 }, { opacity: 1, transform: 'none', offset: 0.86 }, { opacity: 0, transform: 'none' }], { duration: ms });
  }

  // ---------------------------------------------------------------- menus and pausing
  const playing = () => !['menu', 'over', undefined].includes(ctx.systems.horde?.phase);
  let wasLocked = false, shown = true, shotT = 0;
  const freeze = (on) => { if (ctx.loop) ctx.loop.paused = on; };
  const lock = () => ctx.systems.input?.lock?.();
  const resume = () => { menus.closeAll(); freeze(false); lock(); };
  const clearPlay = () => { fallT = -1; black._a?.cancel(); markers.clear(); tips.begin(); toasts.replaceChildren(); gains.replaceChildren(); ledger.clear(); };

  const menus = createMenus(ctx, root, settings, binds, {
    start() { resume(); clearPlay(); ctx.systems.horde.start(); },
    resume,
    tips: () => tips.again(),
    title() { menus.closeAll(); clearPlay(); freeze(false); ctx.systems.horde.toMenu(); openTitle(); },
    holdOn() { resume(); ctx.systems.horde.holdOn(); },
    perk(i) { resume(); ctx.systems.horde.choosePerk(i); },
  });
  function openTitle() { ctx.systems.input?.unlock?.(); shotT = 0; menus.open('title'); }
  function pause(on) {
    if (on ? menus.open_ || !playing() : !menus.open_) return;
    if (!on) { resume(); return; }
    menus.open('pause');
    ctx.systems.input?.unlock?.();
    freeze(true);
  }
  const onLock = () => {
    const locked = document.pointerLockElement === ctx.canvas;
    // The browser swallows Escape while the pointer is locked, so losing the lock is the pause key.
    if (wasLocked && !locked) pause(true);
    wasLocked = locked;
  };
  const onCanvas = () => { if (playing() && !menus.open_ && !staged) lock(); };
  const onBlur = () => { if (wasLocked && !staged) pause(true); };
  document.addEventListener('pointerlockchange', onLock);
  ctx.canvas.addEventListener('mousedown', onCanvas);
  addEventListener('blur', onBlur);

  // ---------------------------------------------------------------- events
  let callT = 0, fallT = -1, fallen = null, rackT = 0, ruleT = 0;
  const off = [
    events.on('hit', (p = {}) => {
      if (p.source === 'horde' || p.source === 'enemy') return;
      reticle.mark(/vent|core|weak|head|seam/.test(p.part || '') || p.weak ? 'weak' : 'hit');
    }),
    events.on('kill', (p = {}) => { if (p.source !== 'horde') reticle.mark('kill'); }),
    events.on('player:damage', (p = {}) => {
      const from = p.from?.isVector3 ? p.from : posOf(p.from) || posOf(p.source), me = ctx.systems.player?.pos, n = p.amount ?? p.damage ?? 15;
      reticle.struck(from && me ? Math.atan2(from.x - me.x, from.z - me.z) : null, n);
      play(hurt, [{ opacity: Math.min(calm() ? 0.3 : 0.8, 0.25 + n / 60) }, { opacity: 0 }], { duration: 520 });
    }),
    events.on('vent:cold', () => dial.burst('cold', calm())),
    events.on('overheat', () => dial.burst('lock', calm())),
    events.on('alloy', ({ amount, why } = {}) => {
      if (amount) enter(amount, why || 'Alloy');
    }),
    events.on('horde:note', (o) => {
      if (o.tone === 'rule') { ruleT = 5.2; showBanner(o.title, o.text, 5200); }
      else if (CORE_NOTE.test(o.title) && ctx.systems.horde?.boss) callCores(); else toast(o);
    }),
    events.on('horde:deny', () => toast({ title: 'Not enough Alloy', tone: 'bad', ms: 1600 })),
    events.on('wave:start', ({ wave, boss: b, total }) => showBanner(`Wave ${wave}`, b ? 'The Crucible Saint is here' : `${total} Kilnborn`)),
    events.on('wave:clear', ({ wave, pay, goal }) => { if (!goal) showBanner(`Wave ${wave} held`, `${pay} Alloy`); }),
    events.on('game:won', () => { menus.open('won'); ctx.systems.input?.unlock?.(); freeze(true); }),
    events.on('perk:offer', () => { if (menus.open_ !== 'perk') { menus.open('perk'); ctx.systems.input?.unlock?.(); freeze(true); } }),
    events.on('perk:taken', (p) => toast({ title: p.name, text: p.text, ms: 6000 })),
    events.on('game:over', () => {
      ctx.systems.input?.unlock?.();
      // Fade to black, clear the hall behind it, then come up on the fallen Warden with the result beside them.
      fallT = 0; fallen = null;
      play(black, [{ opacity: 0 }, { opacity: 1, offset: 0.34 }, { opacity: 1, offset: 0.46 }, { opacity: 0 }], { duration: OVER_BLACK * 2600, easing: 'linear' });
      setTimeout(() => { if (ctx.systems.horde.phase === 'over') menus.open('over'); }, OVER_BLACK * 1450);
    }),
    events.on('phase', ({ phase, wave }) => {
      if (phase === 'build' && menus.open_ === 'title') menus.closeAll();
      if (phase === 'build' && wave === 1) rackT = 7;
    }),
  ];
  /** Opens the line beside the Saint's three shields, with the number still to break. */
  let sealed = 3;
  function callCores(seconds = 5.5) {
    const n = sealed = reader.st.cores.filter((c) => c > 0).length;
    callT = n ? seconds : 0;
    setText(say, n > 2 ? 'Break all 3 core plates to kill it' : n === 2 ? 'Break the last 2 core plates to kill it' : 'Break the last core plate to kill it');
  }

  // ---------------------------------------------------------------- frame
  const fwd = new THREE.Vector3(), look = new THREE.Vector3(), foes = [];
  let bossLag = 1, bossOn = false, promptRev = -1, padKeys = null, listOpen = false, box = null, threatT = 0, cost = 0, scoresOn = false;

  function drawPrompt(h, pad) {
    const p = h?.prompt, any = !!p?.options.length;
    setOpacity(prompt, any && !scoresOn ? 1 : 0);
    listOpen = any && !p.brief;
    if (!any) return;
    // Nothing is marked when Salvage is all there is, until the player picks it.
    const o = p.options[p.sel];
    setTransform(hold, `scaleX(${p.hold.toFixed(2)})`);
    if (p.rev === promptRev && pad === padKeys) return;
    promptRev = p.rev; padKeys = pad;
    setText(ptitle, p.title);
    setText(purse, `${h.alloy} Alloy`);
    setClass(prompt, 'brief', !!p.brief);
    // Every option is listed. One that would do nothing is greyed and shows no price.
    opts.innerHTML = p.options.map((q, i) => `<div class="opt ${i === p.sel ? 'cur' : ''} ${q.ok ? (q.afford ? '' : 'poor') : 'none'}">${stamp(q.glyph)}<b>${escapeHtml(q.label)}</b><span class="cost">${
      !q.ok ? '' : q.cost < 0 ? `+${-q.cost}` : q.cost === 0 ? 'Free' : q.cost}</span></div>`).join('');
    const buys = o?.ok && o.afford;
    const need = !o ? 'Nothing left to add to this one.' : o.ok && !buys ? `You need ${o.cost - h.alloy} more Alloy.` : '', gains = o?.ok && o.gains;
    pinfo.innerHTML = (need || !gains ? `<span>${escapeHtml(need || o.text)}</span>` : '')
      + (gains ? gains.map(([what, was, then]) => `<span class="gain">${what}<i>${was}</i><em>${then}</em></span>`).join('') : '');
    box = prompt.getBoundingClientRect();
    setClass(pinfo, 'poor', !!o?.ok && !buys);
    const verb = o?.id === 'scrap' ? 'salvage' : o?.id === 'repair' ? 'repair' : p.kind === 'spot' ? 'build' : 'buy';
    keys.innerHTML = `${buys ? `<span>${cap(pad ? 'X' : binds.name('use'), pad)}Hold to ${verb}</span>` : ''}${
      p.options.length > 1 || !o ? `<span>${cap(pad ? '\u25c4' : binds.name('prev'), pad)}${cap(pad ? '\u25ba' : binds.name('next'), pad)}Choose</span>` : ''}`;
  }

  /** Living enemies, nearest first, refreshed ten times a second; positions are read live every frame. */
  function findFoes(dt) {
    if ((threatT -= dt) > 0) return;
    threatT = 0.1;
    foes.length = 0;
    const me = ctx.systems.player?.pos, list = ctx.systems.enemies?.list;
    if (!me || !list) return;
    for (const e of list) {
      const p = posOf(e);
      if (!p || gone(e)) continue;
      e._hudD = p.distanceToSquared(me);
      look.copy(p).project(ctx.camera);
      e._hudIn = look.z < 1 && Math.abs(look.x) < 0.9;
      foes.push(e);
    }
    foes.sort((a, b) => a._hudD - b._hudD);
  }

  /** Marker `lift` metres above a point. With `me` it shows the distance and hides when the player is there. */
  function mark(p, lift, kind, label, me = null, alpha = 1, edge = false) {
    const d = me ? Math.round(Math.hypot(p.x - me.x, p.z - me.z)) : 0;
    if (me && d < 3) return;
    look.set(p.x, p.y + lift, p.z);
    markers.put(look, kind, me ? (label ? `${label}, ${d} m` : `${d} m`) : label, alpha, edge);
  }
  function drawMarkers(h, st, dt) {
    const me = ctx.systems.player?.pos;
    markers.begin(W, H, em, h?.phase === 'over' ? null : me, banner._a?.playState === 'running', h?.prompt?.options.length ? box : null, tips.shown, toasts.childElementCount > 0);
    if (h && !h.stub && me) {
      if (st.phase === 'build') {
        if (h.press?.pos) mark(h.press.pos, 3.1, 'press', 'The Press', me);
        // The nearest empty plate is always marked, others only when close.
        let near = null, nd = Infinity;
        for (const f of h.forts || []) if (f.state === 'empty') { f._hudD = f.pos.distanceToSquared(me); if (f._hudD < nd) { nd = f._hudD; near = f; } }
        for (const f of h.forts || []) if (f.state === 'empty' && (f === near || f._hudD < 13 * 13)) mark(f.pos, 1.1, 'objective', 'Build spot', me);
      } else if (st.phase === 'combat' || st.phase === 'down') {
        findFoes(dt);
        // Off-screen enemies within 20 m get edge markers; the last three are marked wherever they are.
        for (let i = 0; i < foes.length && i < 12; i++) {
          const e = foes[i];
          if (gone(e) || (foes.length > 3 && e._hudD > 20 * 20)) continue;
          mark(posOf(e), e.type === 'saint' ? 5.6 : 2.3, 'foe', '', null, 1, st.remaining > 3);
        }
        for (const f of h.forts || []) {
          if (f.alive && f.flash > 0) f._hudT = 1.6;
          if (f._hudT > 0) { f._hudT -= dt; mark(f.pos, 1.9, 'fort', `${Math.round((f.hp / f.maxHp) * 100)}%`, null, Math.min(1, f._hudT * 2)); }
        }
        const b = h.marked?.();
        if (b && posOf(b)) mark(posOf(b), 2.4, 'brand', '');
      }
    }
    markers.end();
  }

  function update(dt) {
    const t0 = performance.now(), { horde: h, input } = ctx.systems, st = reader.read();
    const live = staged || playing(), on = shown && live && menus.open_ !== 'title';
    setOpacity(layer, on ? 1 : 0);
    if (input?.pressed?.('pause') && !staged) pause(true);
    if (!on) return;
    const pad = !!input?.usingPad;

    ctx.camera.getWorldDirection(fwd);
    const perRad = H / 2 / Math.tan((ctx.camera.fov * Math.PI) / 360);
    ruleT = Math.max(0, ruleT - dt);
    reticle.update(st, dt, perRad, em / 16, Math.atan2(fwd.x, fwd.z), st.phase !== 'clear');
    const vent = pad ? 'RB' : binds.name('vent');
    dial.update(st, vent);
    heatArc.update(st, vent, st.phase === 'clear');
    pressure.update(st, dt);
    plate.update(st, ruleT > 0 ? '' : h?.rules?.name);
    clock.update(st);
    if (st.phase === 'build') {
      const can = !!h?.canBuild, saint = !!h?.next?.boss;
      setText(clock.task, saint ? 'Crucible Saint next' : can ? 'Build defences' : 'Get ready');
      setText(clock.how, can ? (saint ? 'Build defences before it comes.' : 'Go to a build spot.') : 'Take cover.');
      if (clock.go._pad !== pad || clock.go._free !== st.untimed) { clock.go._pad = pad; clock.go._free = st.untimed; clock.go.innerHTML = `${cap(pad ? 'D-pad down' : binds.name('skip'), pad)}${st.untimed ? 'Start the wave when you are ready' : 'Start the wave now'}`; }
    }
    setText(av, `${st.alloy}`);

    setText(gunName, WEAPON[st.weapon] || st.weapon);
    if (gunIcon._g !== st.weapon) { if (gunIcon._g) rackT = 2.8; gunIcon._g = st.weapon; gunIcon.innerHTML = glyph(st.weapon); }
    drawRack(st, dt, pad);
    setOpacity(flasks, st.flasks === null ? 0 : st.flasks ? 1 : 0.4);
    if (st.flasks !== null) setText(fn, `${st.flasks}`);

    const b = !!st.boss;
    callT = Math.max(0, callT - dt);
    setClass(under, 'call', b && callT > 0);
    if (b !== bossOn) {
      bossOn = b; bossLag = 1; callT = 0;
      if (b) { callCores(8); if (st.boss.name) setText(bossName, st.boss.name); }
    }
    setOpacity(boss, b ? 1 : 0);
    if (b) {
      if (st.cores.filter((c) => c > 0).length !== sealed) callCores();
      bossLag += (st.bossHp - bossLag) * (1 - Math.exp(-2.2 * dt));
      setTransform(fill, `scaleX(${st.bossHp.toFixed(3)})`);
      setTransform(lag, `scaleX(${Math.max(bossLag, st.bossHp).toFixed(3)})`);
      cores.forEach((c, i) => { setClass(c.s, 'broken', st.cores[i] <= 0); setTransform(c.f, `scaleY(${st.cores[i].toFixed(2)})`); });
    }

    drawPrompt(h, pad);
    drawMarkers(h, st, dt);

    const down = st.phase === 'down';
    tips.update(st, dt, foes, pad, !!h?.prompt?.options.length || scoresOn || down);
    // The rim closes in below a third of pressure. It beats like a pulse, or holds steady for reduced flashing.
    setOpacity(rim, tips.low ? (0.66 + Math.max(0, 0.34 - st.hp)) * (calm() ? 0.9 : 0.86 + 0.14 * Math.sin(ctx.time.t * 6)) : 0);
    setOpacity(cold, down ? 0.92 - 0.3 * st.down : 0);
    setOpacity(downed, down ? 1 : 0);
    if (down) {
      const s = Math.ceil(st.downLeft);
      setText(dSec, `${s}`);
      setText(dUnit, s === 1 ? 'second' : 'seconds');
      setText(dTitle, st.revive ? 'Kill an enemy to get up' : 'Second Tide');
      setText(dText, st.revive ? 'You can still shoot. The kill has to be yours.' : 'You are getting back up');
      setTransform(dBar, `scaleX(${Math.max(0, st.down).toFixed(3)})`);
    }

    const want = !!input?.down?.('scores');
    if (want !== scoresOn) { scoresOn = want; if (want) drawScores(h); }
    setOpacity(scores, want ? 1 : 0);
    setOpacity(centre, want ? 0 : 1);
    cost += (performance.now() - t0 - cost) * 0.04;
  }

  /** The three guns and the flasks with their keys: shown on a swap, at the start and with the swap tip, then faded out. */
  let rackSig = '';
  function drawRack(st, dt, pad) {
    rackT = Math.max(0, tips.current === 'swap' ? 1 : rackT - dt);
    const show = listOpen ? 0 : Math.min(1, rackT / 0.2);
    setOpacity(rack, show);
    setOpacity(arms, show > 0 ? 0 : 1);
    if (rackT <= 0) return;
    const sig = `${st.weapon}|${st.flasks}|${pad}`;
    if (sig === rackSig) return;
    rackSig = sig;
    const row = (id, key, on, name) => `<div class="${on ? 'on' : ''}">${key ? cap(key, pad) : '<i></i>'}${glyph(id)}<b>${name}</b></div>`;
    rack.innerHTML = (ctx.systems.weapons?.ORDER || SLOTS).map((id, i) => row(id, pad ? ['', '\u25c4', '\u25ba'][i] : binds.name(`weapon${i + 1}`), id === st.weapon, WEAPON[id] || id)).join('')
      + (st.flasks === null ? '' : row('flask', pad ? 'LB' : binds.name('throw'), false, `Ember flasks, ${st.flasks}`));
  }

  function drawScores(h) {
    const s = h?.stats;
    if (!s) return;
    const r = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    scoreBody.innerHTML = `<div class="cols"><dl>${r('Kilnborn broken', s.kills)}${r('Executions', s.executions)}${r('Hot kills', s.hotKills)}${r('Alloy earned', s.earned)}${r('Times down', s.downs)}</dl><div class="took">${
      h.perks.list.length ? h.perks.list.map(({ def }) => `<div>${stamp(def.glyph)}<span>${escapeHtml(def.name)}</span></div>`).join('') : '<div>No perks yet</div>'}</div></div>`;
  }

  /** Runs after the player's camera, so the title view wins while the title is up. */
  const pa = new THREE.Vector3(), pb = new THREE.Vector3();
  let titled = false;

  /** Finds clear air to look at the fallen hero from, facing the crucible if it can. The hero sits left of the middle. */
  function frameFall() {
    const p = ctx.systems.player.pos, from = new THREE.Vector3(p.x, p.y + 0.9, p.z), dir = new THREE.Vector3(), away = Math.atan2(p.x, p.z);
    let best = null, top = -Infinity;
    for (let i = 0; i < 16; i++) {
      const a = away + (i / 16) * Math.PI * 2;
      dir.set(Math.sin(a), 0.05, Math.cos(a)).normalize();
      const hit = ctx.systems.physics?.raycast?.(from, dir, 6.4, 16), d = Math.min(hit ? hit.dist : 6.4, 6.4) + 1.3 * Math.cos(a - away);
      if (d > top) { top = d; best = { a, dist: Math.min(hit ? hit.dist - 0.5 : 5.4, 5.4) }; }
    }
    const { a, dist } = best, s = Math.sin(a), c = Math.cos(a), side = 0.27 * dist;
    return { pos: new THREE.Vector3(p.x + s * dist, p.y + 0.95, p.z + c * dist), look: new THREE.Vector3(p.x + c * side, p.y + 0.95, p.z - s * side), s, c };
  }

  function lateUpdate(dt) {
    if (fallT >= 0 && ctx.systems.horde?.phase === 'over') {
      fallT += dt;
      if (fallT < OVER_BLACK) return;
      const cam = ctx.camera, v = (fallen = fallen || frameFall());
      titled = true;
      cam.position.copy(v.pos);
      // A slow drift sideways keeps the picture alive.
      const k = 0.3 * Math.sin((fallT - OVER_BLACK) * 0.09);
      cam.position.x += v.c * k; cam.position.z -= v.s * k;
      cam.lookAt(v.look);
      if (cam.fov !== 42) { cam.fov = 42; cam.updateProjectionMatrix(); }
      return;
    }
    const cam = ctx.camera, want = !staged && ctx.systems.horde?.phase === 'menu' && menus.open_ !== null;
    if (!want) {
      if (titled) { titled = false; cam.fov = settings.values.fov; cam.updateProjectionMatrix(); setOpacity(menus.cut, 0); }
      return;
    }
    titled = true;
    shotT += dt;
    const k = (shotT % SHOT_S) / SHOT_S, s = TITLE_SHOTS[Math.floor(shotT / SHOT_S) % TITLE_SHOTS.length];
    pa.set(...s.a); pb.set(...s.b);
    cam.position.lerpVectors(pa, pb, k * k * (3 - 2 * k));
    cam.lookAt(look.set(...s.look));
    if (cam.fov !== s.fov) { cam.fov = s.fov; cam.updateProjectionMatrix(); }
    // Dip to black across each cut.
    setOpacity(menus.cut, Math.max(0, 1 - (Math.min(k, 1 - k) * SHOT_S) / 0.7));
  }

  /**
   * Shows every part once, in each state with a look of its own. The browser builds its drawing programs at first use,
   * which takes 100 to 200 ms, so this must happen behind the loading screen and not when the first upgrade is offered.
   */
  async function prepaint() {
    const frames = (n) => new Promise((done) => { const next = () => (n-- ? requestAnimationFrame(next) : done()); next(); });
    const menu = root.classList.contains('menu'), styles = new Map();
    const reveal = (e) => { if (!styles.has(e)) styles.set(e, e.getAttribute('style')); e.style.opacity = 1; };
    root.classList.remove('menu');
    [layer, rim, hurt, cold, boss, prompt, downed, scores, rack, clock.root, ...root.querySelectorAll('.dmg')].forEach(reveal);
    try {
      showBanner('Wave 1 held', '0123456789 Alloy'); enter(10, 'Alloy'); enter(-10, 'Alloy');
      for (const tone of ['', 'bad', 'warn']) toast({ title: 'Surge', text: 'The sea hits your defences', tone });
      const gun = { heat: 0.9, locked: false, banked: 0.5, vent: null };
      for (const [st, kind] of [[gun, 'hit'], [{ ...gun, vent: {} }, 'weak'], [{ ...gun, locked: true }, 'kill']]) {
        dial.update(st, 'R'); heatArc.update(st, 'R', false);
        dial.burst(st.locked ? 'lock' : 'cold', false); reticle.mark(kind);
        play(hurt, [{ opacity: 0.6 }, { opacity: 0 }], { duration: 520 });
        await frames(6);
      }
      root.classList.add('menu');
      await menus.prepaint(frames);
    } finally {
      for (const e of [banner, hurt]) e._a?.cancel();
      toasts.replaceChildren(); gains.replaceChildren(); ledger.clear();
      styles.forEach((v, e) => (v === null ? e.removeAttribute('style') : e.setAttribute('style', v)));
      root.classList.toggle('menu', menu);
    }
  }

  settings.apply();
  // The bench and staged frames choose their own screen.
  if (!staged && !ctx.params.has('autostart') && !ctx.params.has('sys')) openTitle();

  return {
    prepaint, toast, banner: showBanner, pause, menus, settings, markers, reticle, dial, tips, root, reader,
    marker: (o) => markers.add(o),
    show(b) { shown = !!b; root.style.visibility = shown ? '' : 'hidden'; },
    get cost() { return cost; },
    get state() { return reader.st; },
    update, lateUpdate,
    dispose() {
      off.forEach((f) => f());
      black._a?.cancel();
      tips.dispose(); menus.dispose();
      removeEventListener('resize', resize); removeEventListener('blur', onBlur);
      document.removeEventListener('pointerlockchange', onLock);
      ctx.canvas.removeEventListener('mousedown', onCanvas);
      root.remove(); style.remove();
    },
  };
}
