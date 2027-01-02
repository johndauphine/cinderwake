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
// Paired porcelain cheeks with an exposed molten seam. The seam drains as the plate cracks.
const PLATE = `<svg viewBox="0 0 36 38">
  <path fill="#160f0c" stroke="#050909" stroke-width="2" d="M3 7L12 2H24L33 7L35 19L27 31L18 36L9 31L1 19Z"/>
  <g class="f_"><path fill="#f7591d" d="M9 10L18 4L27 10L28 21L18 34L8 21Z"/>
    <path fill="#ffe397" d="M18 8L23 17L18 28L13 17Z"/><path fill="#fffbe2" d="M17 12L20 17L18 22L16 17Z"/></g>
  <g class="shell">
    <path fill="#8faba9" d="M3 7L12 2H24L33 7L35 19L27 31L18 36L9 31L1 19ZM18 6L11 13L12 22L18 32L24 22L25 13Z" fill-rule="evenodd"/>
    <path fill="#e6e4cd" d="M3 7L12 2H24L33 7L25 13L18 6L11 13L2 17ZM2 20L11 15L11 23L16 32L8 27ZM34 20L25 15L25 23L20 32L28 27Z"/>
    <path fill="none" stroke="#fff8e5" stroke-width="1.7" d="M3 12L4 8L12 3H24L31 7"/>
    <path class="crack" d="M7 5L11 9L7 12L12 17M33 21L28 21L29 25L23 24"/>
  </g>
  <path class="x" d="M6 7L16 17L13 20L26 32M31 7L25 15L26 17L9 32"/>
</svg>`;
const posOf = (e) => e?.pos || e?.position || e?.root?.position || e?.group?.position || null;
const gone = (e) => !!(e.dead || e.dying || e.alive === false || (e.hp !== undefined && e.hp <= 0));

/** Slow camera moves behind the title: from, to, look at, field of view. */
export const TITLE_SHOTS = [
  { a: [-1.5, 2, 22.4], b: [-0.9, 2.5, 21.2], look: [-2, 3.2, -16], fov: 52 },
  { a: [15, 6.6, 9.5], b: [9.5, 7.6, 14.5], look: [-1, 1.6, -2], fov: 46 },
  { a: [-12.5, 2.2, 9.5], b: [-10.2, 3.2, 4.8], look: [1.5, 2.6, -3], fov: 50 },
];
const SHOT_S = 13;
/** The Saint's arrival: metres the camera starts from, and its field of view. */
const SAINT_FAR = 12.5, SAINT_FOV = 46;
/** Share of its strength below which a defence under attack calls for help. */
const FORT_LOW = 0.6;
/** Seconds a new kind of wave is announced at the start of a build phase, before the clock and the task come up. */
const RULE_S = 3.8;
/** Enemy actions that hurt. */
const ATTACKS = new Set(['slash', 'leap', 'slam', 'gout']);
/** Seconds a gate is named when a group comes in, and how far from its gate the Saint's marker still names it. */
const GATE_S = 5, GATE_NEAR = 9;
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
  el('div', 'centre ret', layer).append(reticle.stop);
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
  const what = el('div', 'what', under, 'Core plates');
  const plates = el('div', 'plates', under);
  const say = el('div', 'say', under);
  const cores = [0, 1, 2].map(() => {
    const s = el('div', '', plates, PLATE);
    return { s, f: s.querySelector('.f_') };
  });

  const banner = el('div', 'banner', layer), bh = el('h2', '', banner);
  el('i', '', banner);
  const bp = el('p', '', banner);

  const card = el('div', 'arrive', layer, '<h2>The Crucible Saint</h2><i></i><p class="from"></p><p>It cannot die until all three core plates are broken.</p><span>Press any key to skip</span>');

  const prompt = el('div', 'prompt plate', layer), phd = el('div', 'hd', prompt), ptitle = el('span', '', phd);
  el('span', '', phd, 'Alloy');
  const opts = el('div', 'opts', prompt), pinfo = el('div', 'info', prompt), keys = el('div', 'keys', prompt);
  const hold = el('div', 'hold', el('div', 'track', prompt));

  const cap = (key, pad) => `<i class="key ${pad ? 'pad' : ''}">${key}</i>`;
  const tips = createTips(ctx, layer, settings, (action, button, pad) => (pad ? cap(button, pad) : [action].flat().map((a) => cap(binds.name(a), pad)).join('')));
  binds.watch(() => { promptRev = -1; clock.go._pad = null; rackSig = ''; tips.redraw(); });

  const downed = el('div', 'downed', layer, '<div class="sec"><b></b><span></span></div><div class="say"><b></b><span></span></div><div class="bar"><i></i></div>');
  const [dSec, dTitle] = downed.querySelectorAll('b'), [dUnit, dText] = downed.querySelectorAll('span'), dBar = downed.querySelector('i');
  const scores = el('div', 'scores sum plate', layer), scoreBody = el('div', '', scores);
  const claim = el('div', 'claim', layer, 'Click to take control'), black = el('div', 'black', root);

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
    const o = typeof t === 'string' ? { title: t } : t || {}, joined = (o.text || '').replace(/(\d) (?=\w)/g, '$1\u00a0');
    const e = el('div', `toast ${o.tone || ''}`, null, `<b>${escapeHtml(o.title)}</b>${joined ? `<span>${escapeHtml(joined)}</span>` : ''}`);
    toasts.prepend(e);
    while (toasts.children.length > 4) toasts.lastChild.remove();
    play(e, [{ opacity: 0, transform: 'translateX(1.5em)' }, { opacity: 1, transform: 'none', offset: 0.05 }, { opacity: 1, transform: 'none', offset: 0.92 }, { opacity: 0, transform: 'none' }], { duration: o.ms || 4200 })
      .onfinish = () => e.remove();
  }
  function showBanner(title, text = '', ms = 2600) {
    setText(bh, title); setText(bp, text);
    play(banner, [{ opacity: 0, transform: 'translateY(.6em)' }, { opacity: 1, transform: 'none', offset: 0.09 }, { opacity: 1, transform: 'none', offset: 0.86 }, { opacity: 0, transform: 'none' }], { duration: ms });
  }

  // ---------------------------------------------------------------- menus and pausing
  const playing = () => !['menu', 'over', undefined].includes(ctx.systems.horde?.phase);
  let wasLocked = false, shown = true, shotT = 0, dipIn = true, claimT = -1;
  const freeze = (on) => { if (ctx.loop) ctx.loop.paused = on; };
  const lock = () => ctx.systems.input?.lock?.();
  const resume = () => { menus.closeAll(); freeze(false); lock(); };
  function begin() {
    resume(); clearPlay();
    // Keys pressed in a menu never reach the sound system, so the sound is woken here.
    ctx.systems.audio?.context?.resume?.()?.catch(() => {});
    ctx.systems.horde.start();
  }
  const clearPlay = () => { fallT = -1; black._a?.cancel(); markers.clear(); tips.begin(); toasts.replaceChildren(); gains.replaceChildren(); ledger.clear(); };

  const menus = createMenus(ctx, root, settings, binds, {
    start: begin,
    resume,
    tips: () => tips.again(),
    title() { menus.closeAll(); clearPlay(); freeze(false); ctx.systems.horde.toMenu(); openTitle(); },
    holdOn() { resume(); ctx.systems.horde.holdOn(); },
    perk(i) { resume(); ctx.systems.horde.choosePerk(i); },
  });
  function openTitle() { ctx.systems.input?.unlock?.(); shotT = 0; dipIn = true; menus.open('title'); }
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
      reticle.mark(p.weak ? 'weak' : 'hit');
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
      if (o.tone === 'rule') { ruleT = RULE_S; showBanner(o.title, o.text, RULE_S * 1000); }
      else if (CORE_NOTE.test(o.title) && ctx.systems.horde?.boss) callCores(); else toast(o);
    }),
    events.on('horde:gate', ({ name, pos }) => markers.add({ id: name, pos: new THREE.Vector3(pos.x, pos.y + 2.6, pos.z), kind: 'gate', label: name, ttl: GATE_S })),
    events.on('horde:deny', () => toast({ title: 'Not enough Alloy', tone: 'bad', ms: 1600 })),
    // A boss wave has its own opening: see arrive().
    events.on('wave:start', ({ wave, boss: b, total }) => { if (!b) showBanner(`Wave ${wave}`, `${total} Kilnborn`); }),
    events.on('wave:clear', ({ wave, pay, goal }) => { markers.drop('gate'); if (!goal) showBanner(`Wave ${wave} held`, `${pay} Alloy`); }),
    events.on('game:won', () => { menus.open('won'); ctx.systems.input?.unlock?.(); freeze(true); }),
    events.on('perk:offer', () => { if (menus.open_ !== 'perk') { menus.open('perk'); ctx.systems.input?.unlock?.(); freeze(true); } }),
    events.on('game:over', () => {
      ctx.systems.input?.unlock?.();
      // Fade to black, clear the hall behind it, then come up on the fallen Warden with the result beside them.
      fallT = 0; fallen = null;
      play(black, [{ opacity: 0 }, { opacity: 1, offset: 0.34 }, { opacity: 1, offset: 0.46 }, { opacity: 0 }], { duration: OVER_BLACK * 2600, easing: 'linear' });
      setTimeout(() => { if (ctx.systems.horde.phase === 'over') menus.open('over'); }, OVER_BLACK * 1450);
    }),
    events.on('phase', ({ phase, wave }) => {
      threatT = 0;
      if (phase === 'build' && menus.open_ === 'title') menus.closeAll();
      if (phase === 'build' && wave === 1) rackT = 7;
    }),
  ];
  /** Opens the line beside the Saint's three shields, with the number still to break. */
  let sealed = 3;
  function callCores(seconds = 5.5) {
    const n = sealed = reader.st.cores.filter((c) => c > 0).length;
    callT = n ? seconds : 0;
    setText(say, n === 1 ? 'Break last core' : `Break ${n} cores`);
    setText(what, n ? `Cores left  ${n} / 3` : 'Cores broken');
  }

  // ---------------------------------------------------------------- frame
  const fwd = new THREE.Vector3(), look = new THREE.Vector3(), foes = [];
  let bossLag = 1, bossOn = false, promptRev = -1, padKeys = null, listOpen = false, box = null, threatT = 0, cost = 0, scoresOn = false;

  const verbOf = (p, o) => (o.id === 'scrap' ? 'salvage' : o.id === 'repair' ? 'repair' : o.id === 'upgrade' ? 'upgrade' : p.kind === 'spot' ? 'build' : 'buy');
  function drawPrompt(h, pad) {
    const p = h?.prompt, any = !!p?.options.length;
    setOpacity(prompt, any && !scoresOn ? 1 : 0);
    listOpen = any && !p.brief;
    if (!any) return;
    const o = p.options[p.sel];
    setTransform(hold, `scaleX(${p.hold.toFixed(2)})`);
    if (p.rev === promptRev && pad === padKeys) return;
    promptRev = p.rev; padKeys = pad;
    setText(ptitle, p.title);
    setClass(prompt, 'brief', !!p.brief);
    // Every option is listed. One that would do nothing is greyed and shows no price.
    opts.innerHTML = p.options.map((q, i) => `<div class="opt ${i === p.sel ? 'cur' : ''} ${q.ok ? (q.afford ? '' : 'poor') : 'none'}">${stamp(q.glyph)}<b>${escapeHtml(q.label)}</b><span class="cost">${
      !q.ok ? '' : q.cost < 0 ? `+${-q.cost}` : q.cost === 0 ? 'Free' : q.cost}</span></div>`).join('');
    const buys = o.ok && o.afford;
    const need = o.ok && !buys ? `You need ${o.cost - h.alloy} more Alloy.` : '', gains = o.ok && o.gains;
    pinfo.innerHTML = (need || !gains ? `<span>${escapeHtml(need || o.text)}</span>` : '')
      + (gains ? gains.map(([what, was, then]) => `<span class="gain">${what}<i>${was}</i><em>${then}</em></span>`).join('') : '');
    setClass(pinfo, 'poor', o.ok && !buys);
    keys.innerHTML = `${buys ? `<span>${cap(pad ? 'X' : binds.name('use'), pad)}Hold to ${verbOf(p, o)}</span>` : ''}${
      p.options.length > 1 ? pad ? `<span>${cap('◄', true)}Prev</span><span>${cap('►', true)}Next</span>`
        : `<span>${cap(binds.name('prev'), false)}${cap(binds.name('next'), false)}Choose</span>` : ''}`;
    box = prompt.getBoundingClientRect();
  }

  /** True while an enemy is shooting, charging or in the middle of a blow. */
  const attacking = (e) => e.mood === 'fire' || e.charge > 0 || (ATTACKS.has(e.act?.name) && e.act.k < 1);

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
    markers.begin(W, H, em, h?.phase === 'over' ? null : me, h?.prompt?.options.length ? box : null, tips.shown, toasts.childElementCount > 0, heatArc.words, foes.length);
    if (h && !h.stub && me) {
      if (st.phase === 'build') {
        const quiet = st.aiming || listOpen;
        if (h.press?.pos && !(listOpen && h.prompt?.kind === 'press')) mark(h.press.pos, 3.1, 'press', quiet ? '' : 'The Press', quiet ? null : me, quiet ? 0.55 : 1);
        // The nearest empty plate is always marked, others only when close.
        let near = null, nd = Infinity;
        for (const f of h.forts || []) if (f.state === 'empty') { f._hudD = f.pos.distanceToSquared(me); if (f._hudD < nd) { nd = f._hudD; near = f; } }
        if (!listOpen) for (const f of h.forts || []) {
          if (f.state !== 'empty' || (f !== near && f._hudD >= 13 * 13)) continue;
          const named = !st.aiming && f === near;
          mark(f.pos, 1.1, 'objective', named ? 'Build spot' : '', named ? me : null);
        }
      } else if (st.phase === 'combat' || st.phase === 'down') {
        // Off-screen enemies within 20 m get edge markers; the last three are marked wherever they are.
        if (h.boss) {
          const p = posOf(h.boss), near = gate?.name && p.distanceToSquared(gate.pos) < GATE_NEAR * GATE_NEAR;
          mark(p, 2.4, 'saint', near ? `Saint, ${gate.name}` : 'Saint', null, 1, true);
        }
        for (let i = 0; i < foes.length && i < 12; i++) {
          const e = foes[i];
          if (gone(e) || e === h.boss || (foes.length > 3 && e._hudD > 20 * 20)) continue;
          const alpha = i === 0 || attacking(e) ? 1 : Math.max(0.45, 1.05 - Math.sqrt(e._hudD) / 32);
          mark(posOf(e), 2.3, 'foe', '', null, alpha, st.remaining > 3);
        }
        for (const f of h.forts || []) {
          if (f.alive && f.flash > 0 && f.hp < f.maxHp * FORT_LOW) f._hudT = 1.6;
          if (f._hudT > 0) { f._hudT -= dt; mark(f.pos, 1.9, 'fort', `${Math.round((f.hp / f.maxHp) * 100)}%`, null, Math.min(1, f._hudT * 2)); }
        }
        const b = h.marked?.();
        if (b && posOf(b)) mark(posOf(b), 2.4, 'brand', '');
        if (st.phase === 'combat' && !h.boss && h.press?.pos && !h.prompt?.options.length && !st.aiming) mark(h.press.pos, 3.1, 'press', '', null, 0.5);
      }
    }
    markers.end();
  }

  function update(dt) {
    const t0 = performance.now(), { horde: h, input } = ctx.systems, st = reader.read();
    const live = staged || playing(), on = shown && live && menus.open_ !== 'title';
    setOpacity(layer, on ? 1 : 0);
    if (claimT >= 0) claimT = wasLocked || input?.usingPad || !live ? -1 : claimT + dt;
    setOpacity(claim, claimT > 0.3 ? 1 : 0);
    if (input?.pressed?.('pause') && !staged) pause(true);
    if (!on) return;
    const pad = !!input?.usingPad;
    // A live encounter can start outside the wave director. Prefer the actual threats to the
    // next wave's count and instructions, without advancing the director or its timer.
    if (st.phase === 'build' || st.phase === 'combat' || st.phase === 'down') findFoes(dt);
    if (st.phase === 'build' && foes.length) {
      st.phase = 'combat';
      st.remaining = foes.length;
      st.total = Math.max(st.total, st.remaining);
      if (ruleT > 0) { banner._a?.cancel(); ruleT = 0; }
    }

    ctx.camera.getWorldDirection(fwd);
    const perRad = H / 2 / Math.tan((ctx.camera.fov * Math.PI) / 360);
    ruleT = Math.max(0, ruleT - dt);
    reticle.update(st, dt, perRad, em / 16, Math.atan2(fwd.x, fwd.z), st.phase !== 'clear');
    const vent = pad ? 'RB' : binds.name('vent');
    setClass(layer, 'aim', st.aiming);
    dial.update(st, vent);
    heatArc.update(st, vent, st.phase === 'clear');
    pressure.update(st, dt);
    plate.update(st, ruleT > 0 ? '' : h?.rules?.name);
    const announcing = banner._a?.playState === 'running';
    clock.update(st, announcing);
    if (st.phase === 'build') {
      const can = !!h?.canBuild, saint = !!h?.next?.boss;
      setText(clock.task, saint ? 'Crucible Saint next' : can ? 'Build defences' : 'Get ready');
      setText(clock.how, h?.prompt?.options.length ? '' : can ? 'Find a build spot' : 'Take cover');
      if (clock.go._pad !== pad || clock.go._free !== st.untimed) { clock.go._pad = pad; clock.go._free = st.untimed; clock.go.innerHTML = `${cap(pad ? 'Y' : binds.name('skip'), pad)}${st.untimed ? 'Start the wave when you are ready' : 'Start the wave now'}`; }
    }
    setText(av, `${st.alloy}`);

    drawPrompt(h, pad);
    setText(gunName, WEAPON[st.weapon] || st.weapon);
    if (gunIcon._g !== st.weapon) { if (gunIcon._g) rackT = 2.8; gunIcon._g = st.weapon; gunIcon.innerHTML = glyph(st.weapon); }
    drawRack(st, dt, pad);
    setOpacity(flasks, st.flasks === null ? 0 : st.flasks ? 1 : 0.4);
    if (st.flasks !== null) setText(fn, `${st.flasks}`);

    const b = !!st.boss, seen = h?.arrival || null;
    if (!!seen !== arriving) arrive(!!seen);
    if (!seen) callT = Math.max(0, callT - dt);
    setClass(under, 'call', b && callT > 0 && !seen);
    if (b !== bossOn) {
      bossOn = b; bossLag = 1; callT = 0;
      if (b) { callCores(8); if (st.boss.name) setText(bossName, st.boss.name); }
    }
    setOpacity(boss, b ? 1 : 0);
    if (b) {
      if (st.cores.filter((c) => c > 0).length !== sealed) callCores();
      bossLag += (st.bossHp - bossLag) * (1 - Math.exp(-2.2 * dt));
      // While it walks in, its bar fills and then its plates light one after the other.
      const t = seen ? seen.k * 2.2 : 9;
      setTransform(fill, `scaleX(${Math.min(st.bossHp, t).toFixed(3)})`);
      setTransform(lag, `scaleX(${Math.min(t, Math.max(bossLag, st.bossHp)).toFixed(3)})`);
      cores.forEach((c, i) => {
        const strength = st.cores[i];
        setClass(c.s, 'damaged', strength < 0.74);
        setClass(c.s, 'broken', strength <= 0);
        setTransform(c.f, `scaleY(${Math.min(strength, Math.max(0, (t - 1 - i * 0.3) * 4)).toFixed(2)})`);
      });
    }

    drawMarkers(h, st, dt);

    const down = st.phase === 'down';
    tips.update(st, dt, foes, pad, !!h?.prompt?.options.length || scoresOn || down || (announcing && st.phase === 'build'));
    setClass(dial.root, 'lesson', tips.shown && tips.current === 'vent');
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
    // With a flask in hand on a gamepad the list stays up, so it is plain what the trigger will do.
    const ready = !!ctx.systems.input?.flask;
    rackT = Math.max(0, ready || (tips.shown && tips.current === 'swap') ? 1 : rackT - dt);
    const show = listOpen ? 0 : Math.min(1, rackT / 0.2);
    setOpacity(rack, show);
    setOpacity(arms, show > 0 ? 0 : 1);
    if (rackT <= 0) return;
    const sig = `${st.weapon}|${st.flasks}|${pad}|${ready}`;
    if (sig === rackSig) return;
    rackSig = sig;
    const row = (id, key, on, name) => `<div class="${on ? 'on' : ''}">${key ? cap(key, pad) : '<i></i>'}${glyph(id)}<b>${name}</b></div>`;
    rack.innerHTML = (ctx.systems.weapons?.ORDER || SLOTS).map((id, i) => row(id, pad ? ['\u25ba', '\u25c4', '\u25bc'][i] : binds.name(`weapon${i + 1}`), id === st.weapon && !ready, WEAPON[id] || id)).join('')
      + (st.flasks === null ? '' : row('flask', pad ? '\u25b2' : binds.name('throw'), ready, `Ember flasks, ${st.flasks}`));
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
  let titled = false, arriving = false, push = null, gate = null;

  /** Only the boss bar and the title card stay up while the Saint walks in. */
  function arrive(on) {
    arriving = on;
    setClass(layer, 'arrival', on);
    if (on) {
      gate = ctx.systems.horde.arrival.gate;
      setText(card.querySelector('.from'), gate?.name ? `It has come in through ${gate.name}.` : '');
      banner._a?.cancel();
      play(card, [{ opacity: 0, transform: 'translateX(-1.6em)' }, { opacity: 1, transform: 'none' }], { duration: 320 });
      play(boss, [{ transform: 'translateY(-3em)' }, { transform: 'none' }], { duration: 320 });
    }
    else { card._a?.cancel(); boss._a?.cancel(); }
    setOpacity(card, on ? 1 : 0);
  }
  /** The clearest low view of the Saint's front, a little to one side: where to stand first and last. */
  function frameSaint(e) {
    const p = e.pos, from = pa.set(p.x, p.y + 2.4, p.z), dir = pb;
    let top = -Infinity, best = null;
    for (const a of [0.42, -0.42, 0.1, 0.8, -0.8, 1.25, -1.25]) {
      dir.set(Math.sin(e.yaw + a), -0.06, Math.cos(e.yaw + a)).normalize();
      const hit = ctx.systems.physics?.raycast?.(from, dir, SAINT_FAR + 0.6, 17), d = hit ? hit.dist - 0.6 : SAINT_FAR, worth = d - Math.abs(a) * 2.2;
      if (worth > top) { top = worth; best = { d, x: dir.x, z: dir.z }; }
    }
    return { at: p.clone(), ...best };
  }
  function watchSaint({ enemy, k }) {
    const cam = ctx.camera, cut = !push;
    push = push || frameSaint(enemy);
    const d = push.d * (1 - 0.25 * k * (2 - k)), x = push.at.x + push.x * d, z = push.at.z + push.z * d;
    cam.position.set(x, (ctx.systems.world?.heightAt?.(x, z) ?? push.at.y) + 1.25, z);
    // Aimed a little to its left, so that it stands right of the middle and clear of the title, and higher as it nears the bar.
    const p = enemy.pos, aside = 0.23 * d;
    cam.lookAt(look.set(p.x - push.z * aside, p.y + 2.5 + k, p.z + push.x * aside));
    if (cam.fov !== SAINT_FOV) { cam.fov = SAINT_FOV; cam.updateProjectionMatrix(); }
    ctx.systems.player.rig?.setFade?.(1);
    if (cut) ctx.systems.render?.cut?.();
  }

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

  /** After the weapons and the camera have moved, so the mark sits on the point in the picture that is about to be drawn. */
  function markBlock(dt) {
    const b = ctx.systems.weapons?.hud?.block, phase = ctx.systems.horde?.phase;
    const on = !!b && (phase === 'combat' || (phase === 'build' && reader.st.aiming));
    if (on) look.copy(b.point).project(ctx.camera);
    reticle.block(on && look.z < 1, (look.x * W) / 2, (-look.y * H) / 2, dt);
  }

  function lateUpdate(dt) {
    markBlock(dt);
    const seen = ctx.systems.horde?.arrival;
    if (seen) { watchSaint(seen); return; }
    if (push) { push = null; ctx.systems.render?.cut?.(); }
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
    setOpacity(menus.cut, Math.max(0, 1 - ((dipIn || shotT > SHOT_S / 2 ? Math.min(k, 1 - k) : 1) * SHOT_S) / 0.7));
  }

  /**
   * Shows every part once, in each state with a look of its own. The browser builds its drawing programs at first use,
   * which can take half a second, so this must happen behind the loading screen and not when the first shot is fired.
   * Full strength, part strength and a fade each have a program of their own, so each part is shown in all three.
   */
  async function prepaint() {
    const frames = (n) => new Promise((done) => { const next = () => (n-- ? requestAnimationFrame(next) : done()); next(); });
    const menu = root.classList.contains('menu'), styles = new Map();
    const reveal = (e) => { if (!styles.has(e)) styles.set(e, e.getAttribute('style')); e.style.opacity = 1; };
    const tip = root.querySelector('.tip'), glows = [rim, hurt, cold];
    /** Slows whatever moves in the play layer near its end, where it is half faded. A paused animation would be drawn another way. The title has its own fade and is left alone. */
    const fade = () => { for (const a of layer.getAnimations({ subtree: true })) { const end = a.effect.getComputedTiming().endTime; if (Number.isFinite(end)) { a.currentTime = end * 0.94; a.playbackRate = 0.05; } } };
    root.classList.remove('menu');
    const title = menus.screens.title.e;
    title.hidden = true;
    [layer, rack, tip, clock.root].forEach(reveal);
    try {
      // Paint populated frames first. Empty panels skip the glyphs, path masks and canvas draws
      // that the compositor would otherwise create when the first wave starts.
      const preview = { ...reader.read(), wave: 1, phase: 'build', total: 9, remaining: 9, timer: 30 };
      plate.update(preview, ''); clock.update(preview, false);
      setText(clock.task, 'Build defences'); setText(clock.how, 'Go to a build spot.');
      clock.go.innerHTML = cap('Enter', false) + 'Start the wave when you are ready';
      tip.firstChild.innerHTML = '<b>' + cap('R', false) + 'Cool your gun</b>';
      tip.lastChild.textContent = 'Hold to vent';
      setText(av, '100'); setText(fn, '2'); setText(gunName, WEAPON[preview.weapon]);
      gunIcon.innerHTML = glyph(preview.weapon);
      dial.update(preview, 'R'); pressure.update(preview, 0);
      const perRad = H / 2 / Math.tan((ctx.camera.fov * Math.PI) / 360);
      showBanner('Low Tide', 'The sea is low and the air is clear.');
      for (const [i, id] of SLOTS.entries()) {
        preview.weapon = id; preview.aiming = i === 1;
        preview.heat = i * 0.35; preview.banked = i === 2 ? 0.6 : 0;
        preview.phase = i ? 'combat' : 'build';
        plate.update(preview, 'Low Tide'); clock.update(preview, true);
        dial.update(preview, 'R'); heatArc.update(preview, 'R', false);
        reticle.update(preview, 0.1, perRad, em / 16, 0, true);
        rackT = i === 1 ? 0 : 1;
        drawRack(preview, 0, false);
        if (i === 0) {
          drawMarkers(ctx.systems.horde, preview, 0);
        } else {
          // Paint an enemy, a gate, and the first kill notification without the full-screen overlays.
          markers.begin(W, H, em);
          mark({ x: -3, y: 2, z: -5 }, 0, 'gate', 'North gate');
          mark({ x: 12, y: 2, z: 3 }, 0, 'foe', '', null, 0.65);
          markers.end();
          reticle.mark('kill');
          enter(10, 'Shard');
        }
        await frames(4);
      }
      rackT = 0;
      [...glows, boss, card, prompt, downed, scores, claim, ...root.querySelectorAll('.dmg,.stop')].forEach(reveal);
      showBanner('Wave 1 held', '0123456789 Alloy'); enter(10, 'Alloy'); enter(-10, 'Alloy');
      for (const tone of ['', 'bad', 'warn']) toast({ title: 'Surge', text: 'The sea hits your defences', tone });
      const gun = { heat: 0.9, locked: false, banked: 0.5, vent: null };
      for (const [st, kind] of [[gun, 'hit'], [{ ...gun, vent: {} }, 'weak'], [{ ...gun, locked: true }, 'kill']]) {
        dial.update(st, 'R'); heatArc.update(st, 'R', false);
        // The suit dial in danger, just hurt and well; the hint as a warning, a line and a sentence; the offer as a list and a line.
        pressure.update({ hp: kind === 'hit' ? 0.2 : 0.7 }, 0.1);
        tip.className = `tip ${kind === 'hit' ? 'line warn' : kind === 'weak' ? 'line' : ''}`; prompt.classList.toggle('brief', kind === 'weak');
        dial.burst(st.locked ? 'lock' : 'cold', false); reticle.mark(kind);
        play(hurt, [{ opacity: 0.6 }, { opacity: 0 }], { duration: 520 });
        play(tip, [{ transform: 'translateY(.5em)' }, { transform: 'none' }], { duration: 180 });
        for (const g of glows) g.style.opacity = 1;
        await frames(3);
        for (const g of glows) g.style.opacity = 0.7;
        fade();
        await frames(3);
      }
      root.classList.add('menu');
      title.hidden = false;
      await menus.prepaint(frames);
    } finally {
      title.hidden = false;
      for (const a of layer.getAnimations({ subtree: true })) a.cancel();
      toasts.replaceChildren(); gains.replaceChildren(); ledger.clear();
      tip.className = 'tip'; prompt.classList.remove('brief'); tips.redraw();
      styles.forEach((v, e) => {
        if (v === null) e.removeAttribute('style'); else e.setAttribute('style', v);
        delete e._o;
      });
      root.classList.toggle('menu', menu);
    }
  }

  settings.apply();
  // The bench and staged frames choose their own screen.
  if (!staged && !ctx.params.has('autostart') && !ctx.params.has('sys')) openTitle();
  menus.asleep = root.inert = !!window.__cwEarly;

  return {
    prepaint, toast, banner: showBanner, pause, menus, settings, markers, reticle, dial, tips, root, reader,
    marker: (o) => markers.add(o),
    show(b) { shown = !!b; root.style.visibility = shown ? '' : 'hidden'; },
    /**
     * Takes over from the early title (early.js): settings and keys changed there, the screens that are open, and a start
     * that was already asked for. That press is too old for the browser to give us the mouse, so the player is asked for a click.
     */
    adopt({ changed, keys, tipsAgain, place, start }) {
      for (const [k, v] of changed) settings.set(k, v);
      if (keys) binds.adopt(keys);
      if (tipsAgain) tips.again();
      menus.asleep = root.inert = false;
      shotT = 0; dipIn = false;
      if (start) { begin(); claimT = 0; menus.settle(); } else menus.go(place);
    },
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
