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
import { glyph, hasGlyph } from './glyphs.js';
import { createReader } from './state.js';
import { createSettings } from './settings.js';
import { createDial, createPressure, createWavePlate, createClock } from './instruments.js';
import { createReticle } from './reticle.js';
import { createMarkers } from './markers.js';
import { createMenus } from './menus.js';

const WEAPON = { tidebreaker: 'Tidebreaker', hullgate: 'Hullgate', longshore: 'Longshore', flask: 'Ember flask' };
const PLATE = 'M4 2L30 2L34 14L17 28L0 14z';
const posOf = (e) => e?.pos || e?.position || e?.root?.position || e?.group?.position || null;
const gone = (e) => !!(e.dead || e.dying || e.alive === false || (e.hp !== undefined && e.hp <= 0));

/** Slow camera moves behind the title: from, to, look at, field of view. */
const TITLE_SHOTS = [
  { a: [4.2, 2.3, 21], b: [-1.5, 2.9, 19.2], look: [-1.5, 3.4, -16], fov: 52 },
  { a: [15, 6.6, 9.5], b: [9.5, 7.6, 14.5], look: [-1, 1.6, -2], fov: 46 },
  { a: [-12.5, 2.2, 9.5], b: [-10.2, 3.2, 4.8], look: [1.5, 2.6, -3], fov: 50 },
];
const SHOT_S = 13;

export async function create(ctx) {
  const { events } = ctx;
  const style = el('style', '', document.head, CSS);
  const root = el('div', 'cw', ctx.ui), layer = el('div', 'cw-play', root);
  const settings = createSettings(ctx), reader = createReader(ctx), staged = ctx.params.has('shot');
  const calm = () => settings.values.reducedFlash;

  // ---------------------------------------------------------------- play layer
  const hurt = el('div', 'hurt', layer), cold = el('div', 'cold', layer);
  const markers = createMarkers(ctx, el('div', 'abs', layer));
  const centre = el('div', 'centre', layer), reticle = createReticle(centre), dial = createDial(centre);
  const area = el('div', 'cw-safearea', layer);
  const plate = createWavePlate(area), pressure = createPressure(area);
  const top = el('div', 'top', area), clock = createClock(top);

  const alloy = el('div', 'alloy', area), av = el('div', 'v', alloy, `${glyph('ingot')}<span></span>`).lastChild, gain = el('div', 'gain', alloy);
  const toasts = el('div', 'toasts', area);

  const arms = el('div', 'arms', area), flasks = el('div', 'fl', arms, `${glyph('flask')}<span></span>`), fn = flasks.lastChild;
  const gun = el('div', 'gun', arms), gunIcon = el('div', '', gun), gunName = el('b', '', gun);

  const boss = el('div', 'boss', area), bossName = el('div', 'name', boss, 'Crucible Saint'), bar = el('div', 'bar', boss);
  const lag = el('i', 'lag', bar), fill = el('i', '', bar), plates = el('div', 'plates', boss);
  const cores = [0, 1, 2].map(() => {
    const s = el('div', '', plates, `<svg viewBox="0 0 34 30"><path class="o" d="${PLATE}"/><path class="f" d="M7 5L27 5L30 13.500L17 24L4 13.500z"/><path class="x" d="M8 4L16 12L13 17L20 25"/></svg>`);
    return { s, f: s.querySelector('.f') };
  });

  const banner = el('div', 'banner', layer), bh = el('h2', '', banner), bi = el('i', '', banner), bp = el('p', '', banner);
  bi.hidden = false;

  const prompt = el('div', 'prompt', layer), phd = el('div', 'hd', prompt), ptitle = el('span', '', phd), pcount = el('span', '', phd);
  const prow = el('div', 'row', prompt), picon = el('div', '', prow), ptext = el('div', '', prow), pname = el('b', '', ptext), pinfo = el('span', '', ptext), pcost = el('div', 'cost', prow);
  const pips = el('div', 'pips', prompt), keys = el('div', 'keys', prompt), hold = el('div', 'hold', prompt);

  const downed = el('div', 'downed', layer, '<b></b><span></span><div class="bar"><i></i></div>'), dTitle = downed.children[0], dText = downed.children[1], dBar = downed.querySelector('i');
  const scores = el('div', 'scores sum', layer), scoreBody = el('div', '', scores);

  // ---------------------------------------------------------------- scale
  let W = 1, H = 1, em = 16;
  function resize() {
    W = innerWidth; H = innerHeight;
    // 16 px at 1920x1080. Never below 12.5 px, so 1280x720 stays readable; ultrawide follows the height.
    em = Math.max(12.5, 16 * Math.min(H / 1080, W / 1720));
    root.style.fontSize = `${em}px`;
    for (const g of [dial, plate, pressure, clock]) g.scale(em);
  }
  addEventListener('resize', resize);
  resize();

  // ---------------------------------------------------------------- messages
  let gainSum = 0, gainT = 0;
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
  let wasLocked = false, shown = true;
  const freeze = (on) => { if (ctx.loop) ctx.loop.paused = on; };
  const lock = () => ctx.systems.input?.lock?.();

  const menus = createMenus(ctx, root, settings, {
    start() { menus.closeAll(); freeze(false); lock(); markers.clear(); toasts.replaceChildren(); ctx.systems.horde.start(); },
    resume() { menus.closeAll(); freeze(false); lock(); },
    title() { menus.closeAll(); freeze(false); ctx.systems.horde.toMenu(); openTitle(); },
    perk(i) { menus.closeAll(); freeze(false); lock(); ctx.systems.horde.choosePerk(i); },
  });
  function openTitle() { ctx.systems.input?.unlock?.(); shotT = 0; menus.open('title'); }
  function pause(on) {
    if (on === (menus.open_ !== null) || (on && !playing())) return;
    if (on) { menus.open('pause'); ctx.systems.input?.unlock?.(); freeze(true); } else { menus.closeAll(); freeze(false); lock(); }
  }
  const onLock = () => {
    const locked = document.pointerLockElement === ctx.canvas;
    // The browser swallows Escape while the pointer is locked, so losing the lock is the pause key.
    if (wasLocked && !locked && playing() && !menus.open_) pause(true);
    wasLocked = locked;
  };
  const onCanvas = () => { if (playing() && !menus.open_ && !staged) lock(); };
  const onBlur = () => { if (playing() && !staged && wasLocked) pause(true); };
  document.addEventListener('pointerlockchange', onLock);
  ctx.canvas.addEventListener('mousedown', onCanvas);
  addEventListener('blur', onBlur);

  // ---------------------------------------------------------------- events
  const off = [
    events.on('hit', (p = {}) => {
      if (p.source === 'horde' || p.source === 'enemy') return;
      reticle.mark(/vent|core|weak|head|seam/.test(p.part || '') || p.weak ? 'weak' : 'hit');
    }),
    events.on('kill', (p = {}) => { if (p.source !== 'horde') reticle.mark('kill'); }),
    events.on('player:damage', (p = {}) => {
      const from = p.from?.isVector3 ? p.from : posOf(p.from) || posOf(p.source), me = ctx.systems.player?.pos, n = p.amount ?? p.damage ?? 15;
      reticle.struck(from && me ? Math.atan2(from.x - me.x, from.z - me.z) : null, n);
      play(hurt, [{ opacity: Math.min(calm() ? 0.3 : 0.8, 0.25 + n / 60) }, { opacity: lowGlow }], { duration: 520 });
    }),
    events.on('vent:clean', () => dial.burst('clean', calm())),
    events.on('vent:miss', () => dial.burst('miss', calm())),
    events.on('alloy', ({ amount, why } = {}) => {
      if (!(amount > 0)) return;
      gainSum = gainT > 0 ? gainSum + amount : amount;
      gainT = 1.4;
      gain.innerHTML = `${escapeHtml(why || '')}<b>+${gainSum}</b>`;
      play(gain, [{ opacity: 0, transform: 'translateY(.5em)' }, { opacity: 1, transform: 'none', offset: 0.08 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 1900 });
    }),
    events.on('horde:note', (o) => { if (o.tone === 'rule') showBanner(o.title, o.text, 5200); else toast(o); }),
    events.on('horde:deny', () => toast({ title: 'Not enough Alloy', tone: 'bad', ms: 1600 })),
    events.on('wave:start', ({ wave, boss: b, total }) => showBanner(`Wave ${wave}`, b ? 'A Crucible Saint walks out of the kilns' : `${total} Kilnborn`)),
    events.on('wave:clear', ({ wave, pay, goal }) => showBanner(goal ? 'The foundry holds' : `Wave ${wave} held`, goal ? 'Twenty-five waves. Stay as long as you can.' : `${pay} Alloy`)),
    events.on('perk:offer', () => { if (menus.open_ !== 'perk') { ctx.systems.input?.unlock?.(); menus.open('perk'); freeze(true); } }),
    events.on('perk:taken', (p) => toast({ title: p.name, text: p.text, ms: 6000 })),
    events.on('game:over', () => { ctx.systems.input?.unlock?.(); setTimeout(() => { if (ctx.systems.horde.phase === 'over') menus.open('over'); }, 900); }),
    events.on('phase', ({ phase }) => { if (phase === 'build' && menus.open_ === 'title') menus.closeAll(); }),
  ];

  // ---------------------------------------------------------------- frame
  const fwd = new THREE.Vector3(), look = new THREE.Vector3();
  let lowGlow = 0, bossLag = 1, bossOn = false, promptRev = -1, padKeys = null, threatT = 0, shotT = 0, cost = 0, scoresOn = false;
  const threats = [];

  const cap = (k, p, pad) => `<i class="key ${pad ? 'pad' : ''}" style="font-style:normal">${pad ? p : k}</i>`;

  function drawPrompt(h, pad) {
    const p = h?.prompt, o = p?.options[p.sel];
    setOpacity(prompt, o ? 1 : 0);
    if (!o) return;
    setTransform(hold, `scaleX(${p.hold.toFixed(2)})`);
    if (p.rev === promptRev && pad === padKeys) return;
    promptRev = p.rev; padKeys = pad;
    setText(ptitle, p.title);
    setText(pcount, p.options.length > 1 ? `${p.sel + 1} of ${p.options.length}` : '');
    const g = hasGlyph(o.glyph) ? o.glyph : { patch: 'heart', hone: 'rivet', flask: 'flask', weld: 'wrench' }[o.id] || 'press';
    if (picon._g !== g) { picon._g = g; picon.innerHTML = glyph(g); }
    setText(pname, o.label);
    setText(pinfo, o.ok ? o.text : 'Nothing to do here');
    setText(pcost, o.cost < 0 ? `+${-o.cost}` : o.cost === 0 ? 'Free' : `${o.cost}`);
    setClass(pcost, 'poor', !o.afford);
    if (pips.children.length !== p.options.length) pips.innerHTML = '<i></i>'.repeat(p.options.length);
    [...pips.children].forEach((e, i) => setClass(e, 'on', i === p.sel));
    pips.hidden = p.options.length < 2;
    keys.innerHTML = `<span>${cap('E', 'X', pad)}Hold to ${o.cost < 0 ? 'salvage' : o.id === 'repair' ? 'repair' : 'buy'}</span>${p.options.length > 1 ? `<span>${cap('E', 'X', pad)}Tap for the next</span>` : ''}`;
  }

  /** The nearest off-screen enemies, refreshed ten times a second; positions are read live every frame. */
  function findThreats(dt) {
    if ((threatT -= dt) > 0) return;
    threatT = 0.1;
    threats.length = 0;
    const me = ctx.systems.player?.pos, list = ctx.systems.enemies?.list;
    if (!me || !list) return;
    for (const e of list) {
      const p = posOf(e);
      if (!p || gone(e)) continue;
      e._hudD = p.distanceToSquared(me);
      if (list.length <= 3 || e._hudD < 20 * 20) threats.push(e);
    }
    threats.sort((a, b) => a._hudD - b._hudD);
    if (threats.length > 6) threats.length = 6;
  }

  function drawMarkers(h, st, dt) {
    markers.begin(W, H, em);
    if (h && !h.stub && ctx.systems.player?.pos) {
      const me = ctx.systems.player.pos;
      if (st.phase === 'build') {
        if (h.press?.pos) mk(h.press.pos, 2.9, 'press', 'The Press', me);
        for (const f of h.forts || []) if (f.state === 'empty' && f.pos.distanceToSquared(me) < 13 * 13) mk(f.pos, 1.1, 'objective', '', me);
      } else if (st.phase === 'combat' || st.phase === 'down') {
        findThreats(dt);
        const few = st.remaining <= 3;
        for (const e of threats) if (!gone(e)) mk(posOf(e), e.type === 'saint' ? 5.6 : 2.3, 'foe', '', null, 1, !few);
        for (const f of h.forts || []) if (f.alive && f.flash > 0) f._hudT = 1.6;
        for (const f of h.forts || []) if (f._hudT > 0) { f._hudT -= dt; mk(f.pos, 1.9, 'fort', `${Math.round((f.hp / f.maxHp) * 100)}%`, null, Math.min(1, f._hudT * 2)); }
        const b = h.marked?.();
        if (b && posOf(b)) mk(posOf(b), 2.4, 'brand', '');
      }
    }
    markers.end();
  }
  function mk(p, lift, kind, label, me, alpha = 1, edge = false) {
    look.set(p.x, p.y + lift, p.z);
    const d = me ? Math.round(Math.hypot(p.x - me.x, p.z - me.z)) : 0;
    if (me && d < 3) return;
    markers.put(look, kind, me ? (label ? `${label}, ${d} m` : `${d} m`) : label, alpha, edge);
  }

  function update(dt) {
    const t0 = performance.now(), { horde: h, input } = ctx.systems, st = reader.read(dt);
    const live = staged || playing(), on = shown && live && menus.open_ !== 'title';
    setOpacity(layer, on ? 1 : 0);
    if (input?.pressed?.('pause') && live && !staged) pause(true);
    if (!on) return;
    const pad = !!input?.usingPad;

    ctx.camera.getWorldDirection(fwd);
    const perRad = H / 2 / Math.tan((ctx.camera.fov * Math.PI) / 360), fight = st.phase !== 'over' && st.phase !== 'clear';
    reticle.update(st, dt, perRad, em / 16, Math.atan2(fwd.x, fwd.z), fight);
    dial.update(st, pad);
    pressure.update(st, dt);
    plate.update(st, h?.rules?.name);
    clock.update(st);
    if (st.phase === 'build') {
      const n = h?.next;
      const text = `${n?.boss ? 'Crucible Saint next.' : `Wave ${st.wave} next.`} ${pad ? 'Build while you can' : 'Enter to start now'}`;
      setText(clock.label, text);
    }
    if (av._t !== st.alloy) setText(av, st.alloy);
    gainT = Math.max(0, gainT - dt);

    setText(gunName, WEAPON[st.weapon] || st.weapon);
    if (gunIcon._g !== st.weapon) { gunIcon._g = st.weapon; gunIcon.innerHTML = glyph(st.weapon); }
    setOpacity(flasks, st.flasks === null ? 0 : st.flasks ? 1 : 0.4);
    if (st.flasks !== null) setText(fn, st.flasks);

    const b = !!st.boss;
    if (b !== bossOn) { bossOn = b; bossLag = 1; if (b && st.boss.name) setText(bossName, st.boss.name); }
    setOpacity(boss, b ? 1 : 0);
    if (b) {
      bossLag += (st.bossHp - bossLag) * (1 - Math.exp(-2.2 * dt));
      setTransform(fill, `scaleX(${st.bossHp.toFixed(3)})`);
      setTransform(lag, `scaleX(${Math.max(bossLag, st.bossHp).toFixed(3)})`);
      cores.forEach((c, i) => { setClass(c.s, 'broken', st.cores[i] <= 0); setTransform(c.f, `scaleY(${st.cores[i].toFixed(2)})`); });
    }

    drawPrompt(h, pad);
    drawMarkers(h, st, dt);

    // The rim darkens below a third of pressure; its pulse is held steady for reduced flashing.
    lowGlow = st.hp < 0.34 && st.phase !== 'down' ? (0.34 - st.hp) * 1.9 * (calm() ? 0.8 : 0.8 + 0.2 * Math.sin(ctx.time.t * 5)) : 0;
    if (hurt._a?.playState !== 'running') { hurt._a?.cancel(); setOpacity(hurt, lowGlow); }
    const down = st.phase === 'down';
    setOpacity(cold, down ? 0.92 - 0.3 * st.down : 0);
    setOpacity(downed, down ? 1 : 0);
    if (down) {
      setText(dTitle, st.revive ? 'Break one to get back up' : 'Second Tide');
      setText(dText, st.revive ? 'Any kill restores your suit' : 'You are getting back up');
      setTransform(dBar, `scaleX(${Math.max(0, st.down).toFixed(3)})`);
    }

    const want = !!input?.down?.('scores');
    if (want !== scoresOn) { scoresOn = want; if (want) drawScores(h); }
    setOpacity(scores, want ? 1 : 0);
    cost += (performance.now() - t0 - cost) * 0.04;
  }

  function drawScores(h) {
    const s = h?.stats;
    if (!s) return;
    const r = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    scoreBody.innerHTML = `<div class="cols"><dl>${r('Kilnborn broken', s.kills)}${r('Executions', s.executions)}${r('Clean Vents', s.cleanVents)}${r('Alloy earned', s.earned)}${r('Times down', s.downs)}</dl><div class="took">${
      h.perks.list.length ? h.perks.list.map(({ def }) => `<div>${glyph(def.glyph)}<span>${escapeHtml(def.name)}</span></div>`).join('') : '<div>No perks yet</div>'}</div></div>`;
  }

  /** Runs after the player's camera, so the title view wins while the title is up. */
  const pa = new THREE.Vector3(), pb = new THREE.Vector3();
  let titled = false;
  function lateUpdate(dt) {
    const phase = ctx.systems.horde?.phase, want = !staged && phase === 'menu' && menus.open_ !== null;
    const cam = ctx.camera;
    if (!want) {
      if (titled) { titled = false; cam.fov = settings.values.fov; cam.updateProjectionMatrix(); setOpacity(menus.cut, 0); }
      return;
    }
    titled = true;
    shotT += dt;
    const i = Math.floor(shotT / SHOT_S) % TITLE_SHOTS.length, k = (shotT % SHOT_S) / SHOT_S, s = TITLE_SHOTS[i];
    pa.set(...s.a); pb.set(...s.b);
    cam.position.lerpVectors(pa, pb, k * k * (3 - 2 * k));
    cam.lookAt(look.set(...s.look));
    if (cam.fov !== s.fov) { cam.fov = s.fov; cam.updateProjectionMatrix(); }
    // Dip to black across each cut.
    setOpacity(menus.cut, Math.max(0, 1 - Math.min(k, 1 - k) * SHOT_S / 0.7));
  }

  const api = {
    toast, banner: showBanner, pause, menus, settings, markers, reticle, dial, root, layer, reader,
    marker: (o) => markers.add(o),
    show(b) { shown = !!b; root.style.visibility = shown ? '' : 'hidden'; },
    get cost() { return cost; },
    get state() { return reader.st; },
    update, lateUpdate,
    dispose() {
      off.forEach((f) => f());
      reader.dispose(); menus.dispose();
      removeEventListener('resize', resize); removeEventListener('blur', onBlur);
      document.removeEventListener('pointerlockchange', onLock);
      ctx.canvas.removeEventListener('mousedown', onCanvas);
      root.remove(); style.remove();
    },
  };
  settings.apply();
  if (!staged && !ctx.params.has('autostart') && !ctx.params.has('sys')) openTitle();
  return api;
}
