/**
 * Bench for the interface: lab.html?sys=hud&view=<name>, or __TEST.view(name) to switch without a reload.
 * The backdrop is a busy mid-grey plate, with a bright band and a dark band to test legibility at both ends.
 *
 * Play: idle, aim, hit, weak, kill, hullgate, deepline, flask, hot, vent, window, missed, clean, hurt, critical,
 *       combat, boss, core, build, spot, fort, press, brief, poor, pad, down, toasts, banner, markers, safe, scores
 * Menus: title, pause, settings, controls, credits, perk, over
 */
import * as THREE from 'three';
import { PERKS } from '../horde/perks.js';
import { rulesFor } from '../horde/composer.js';

export const VIEWS = ['idle', 'aim', 'hit', 'weak', 'kill', 'hullgate', 'deepline', 'flask', 'hot', 'vent', 'window', 'missed', 'clean', 'hurt', 'critical',
  'combat', 'boss', 'core', 'build', 'spot', 'fort', 'press', 'brief', 'poor', 'pad', 'down', 'toasts', 'banner', 'markers', 'safe', 'scores',
  'title', 'pause', 'settings', 'controls', 'credits', 'perk', 'over'];

function backdrop() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 576;
  const g = c.getContext('2d');
  let a = 7;
  const r = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#6f7675'; g.fillRect(0, 0, 1024, 576);
  for (let i = 0; i < 900; i++) {
    const v = 60 + r() * 130;
    g.fillStyle = `rgba(${v},${v * 1.02},${v},${0.12 + r() * 0.4})`;
    g.fillRect(r() * 1024 - 40, r() * 576 - 20, 8 + r() * 120, 4 + r() * 60);
  }
  g.fillStyle = 'rgba(255,196,120,.75)'; g.fillRect(560, 130, 190, 150);
  g.fillStyle = 'rgba(12,16,18,.8)'; g.fillRect(250, 210, 210, 250);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function lab(ctx, hud) {
  ctx.scene.traverse((o) => { if (o.isMesh) o.visible = false; });
  ctx.scene.background = backdrop();
  ctx.controls.enabled = false;
  ctx.camera.position.set(0, 1.7, 3); ctx.camera.lookAt(0, 1.7, -10);
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

  const perks = PERKS.slice(0, 5);
  const best = { wave: 14, kills: 302, earned: 8410, time: 1922 };
  const base = () => ({
    phase: 'combat', wave: 7, alloy: 1240, timer: 21.4, remaining: 14, total: 23, rules: rulesFor(7), boss: null, bleed: 0.6, bleedLeft: 6.4, canBuild: true,
    canSelfRevive: true, forts: [], prompt: { options: [], sel: 0, hold: 0, rev: 0 }, choices: [PERKS[0], PERKS[9], PERKS[13]], rerollCost: 100, best,
    stats: { kills: 118, executions: 9, cleanVents: 23, earned: 3920, downs: 2, built: 7, time: 742 }, perks: { list: perks.map((def) => ({ def })) },
    summary: {
      wave: 12, cleared: 11, goal: false, record: false, best, accuracy: 0.46, perks,
      stats: { kills: 241, executions: 17, cleanVents: 52, earned: 7630, built: 12, downs: 3, time: 1488 },
    },
    press: { pos: v3(-6, 0, -9) }, marked: () => null, start() {}, toMenu() {}, choosePerk() {}, reroll: () => false, skip() {},
  });
  const horde = base(), player = { pos: v3(0, 0, 0), hp: 100, maxHp: 100 };
  const weapons = { current: 'tidebreaker', hud: { id: 'tidebreaker', heat: 0.22, spread: 0.028, vent: null, flasks: 3 } }, enemies = { list: [] };
  Object.assign(ctx.systems, { horde, player, weapons, enemies });
  const input = ctx.systems.input;
  let every = null;

  const prompt = (kind, title, options, sel = 0, hold = 0) => ({ kind, title, options: options.map((o) => ({ ok: true, afford: true, ...o })), sel, hold, rev: Math.random() });
  const spots = [
    { id: 'barricade', label: 'Sluice Barricade', text: 'Low cover that Kilnborn must break to pass.', glyph: 'barrier', cost: 120 },
    { id: 'turret', label: 'Rivet Turret', text: 'Fires on the nearest target it can see.', glyph: 'turret', cost: 300 },
    { id: 'snare', label: 'Arc Snare', text: 'Shocks and holds what walks over it.', glyph: 'bolt', cost: 200 },
    { id: 'bell', label: 'Decoy Bell', text: 'Rings out and draws the Kilnborn to it.', glyph: 'bell', cost: 160 },
    { id: 'mender', label: 'Mender Post', text: 'Welds nearby works back together.', glyph: 'wrench', cost: 220 },
  ];
  const foe = (type, x, z) => ({ type, hp: 50, maxHp: 60, pos: v3(x, 0, z) });
  const repeat = (fn, s = 0.7) => { every = { fn, s, t: 0 }; };

  const SET = {
    idle() { weapons.hud.heat = 0; horde.phase = 'build'; horde.timer = 28; },
    aim() { weapons.hud.spread = 0.008; input.inject({ actions: ['aim'] }); },
    hit() { repeat(() => hud.reticle.mark('hit'), 0.2); },
    weak() { repeat(() => hud.reticle.mark('weak'), 0.2); },
    kill() { repeat(() => hud.reticle.mark('kill'), 0.4); },
    hullgate() { weapons.hud.id = 'hullgate'; weapons.hud.spread = 0.06; },
    deepline() { weapons.hud.id = 'deepline'; weapons.hud.spread = 0.006; },
    flask() { weapons.hud.id = 'flask'; },
    hot() { weapons.hud.heat = 0.88; weapons.hud.spread = 0.045; },
    vent() { weapons.hud.vent = { t: 0.2, a: 0.45, b: 0.62 }; weapons.hud.heat = 0.9; },
    window() { weapons.hud.vent = { t: 0.53, a: 0.45, b: 0.62 }; weapons.hud.heat = 0.9; },
    missed() { weapons.hud.vent = { t: 0.35, a: 0.45, b: 0.62, missed: true }; weapons.hud.heat = 0.9; },
    clean() { weapons.hud.heat = 0; repeat(() => ctx.events.emit('vent:clean'), 0.6); },
    hurt() { player.hp = 62; repeat(() => ctx.events.emit('player:damage', { amount: 18, from: v3(8, 0, -3) }), 0.9); ctx.events.emit('player:damage', { amount: 30, from: v3(-5, 0, 6) }); },
    critical() { player.hp = 14; },
    combat() { player.hp = 71; weapons.hud.heat = 0.55; ctx.events.emit('alloy', { amount: 20, why: 'Potter' }); },
    boss() { horde.wave = 10; horde.rules = rulesFor(10); horde.boss = { type: 'saint', hp: 3300, maxHp: 6000, plates: [0, 0.45, 1] }; },
    core() { SET.boss(); ctx.events.emit('horde:note', { title: 'Break the core plates', text: 'It cannot fall while one is sealed', tone: 'warn' }); },
    build() { horde.phase = 'build'; horde.next = { boss: false }; },
    spot() { horde.phase = 'build'; horde.prompt = prompt('spot', 'Build a defence here', spots, 1, 0.55); },
    fort() { horde.prompt = prompt('fort', 'Rivet Turret, level 2', [{ id: 'repair', label: 'Repair', text: '46% standing', glyph: 'wrench', cost: 140 }, { id: 'upgrade', label: 'Upgrade to level 3', text: 'Fires on the nearest target it can see.', glyph: 'turret', cost: 480 }, { id: 'scrap', label: 'Salvage', text: 'Take it down for half its worth', glyph: 'ingot', cost: -145 }], 0); },
    press() {
      horde.phase = 'build';
      horde.prompt = prompt('press', 'The Press', [
        { id: 'patch', label: 'Re-pressurise suit', text: 'Your suit is at full pressure', glyph: 'heart', cost: 90, ok: false }, { id: 'hone', label: 'Hone rounds II', text: 'All your weapons hit 10% harder', glyph: 'rivet', cost: 380 },
        { id: 'flask', label: 'Ember flasks', text: 'Two flasks', glyph: 'flask', cost: 70 }, { id: 'weld', label: 'Master weld', text: 'All your works back to full', glyph: 'wrench', cost: 1310, afford: false },
      ], 0);
    },
    brief() { player.hp = 40; horde.prompt = { ...prompt('fort', '', [{ id: 'repair', label: 'Repair', text: '46% standing', glyph: 'wrench', cost: 140 }], 0, 0.4), brief: true }; },
    poor() { horde.alloy = 95; horde.canBuild = false; SET.spot(); horde.prompt.options[1].afford = false; horde.prompt.hold = 0; },
    pad() { input.usingPad = true; weapons.hud.heat = 0.85; SET.spot(); },
    down() { horde.phase = 'down'; player.hp = 0; },
    toasts() { hud.toast({ title: 'Sluice Barricade lost', tone: 'bad' }); hud.toast({ title: 'Surge', text: 'The sea hits the works', tone: 'warn' }); hud.toast({ title: 'Backdraft', text: PERKS[0].text }); },
    banner() { hud.banner('Wave 7', '23 Kilnborn'); },
    markers() {
      horde.remaining = 3; enemies.list = [foe('potter', 4, -14), foe('shard', -20, 4), foe('potter', 12, 9)];
      horde.forts = [{ pos: v3(-3, 0, -8), alive: true, flash: 1, hp: 180, maxHp: 420 }];
      horde.marked = () => enemies.list[0];
      hud.marker({ pos: v3(1.5, 1, -12), kind: 'objective', label: 'Crucible', ttl: 60, id: 'demo' });
      hud.marker({ pos: v3(-1.5, 0.4, -9), kind: 'strike', label: '', ttl: 60, id: 'demo2' });
    },
    safe() { hud.settings.set('safeMarkers', true); SET.markers(); SET.hurt(); },
    scores() { input.inject({ actions: ['scores'] }); },
  };

  function view(name) {
    Object.assign(horde, base()); player.hp = 100; enemies.list = []; every = null; input.usingPad = false; input.inject(null);
    weapons.hud = { id: 'tidebreaker', heat: 0.22, spread: 0.028, vent: null, flasks: 3 };
    hud.settings.set('safeMarkers', false);
    hud.markers.clear(); hud.menus.closeAll();
    hud.banner('', '', 1);
    if (hud.menus.screens[name]) hud.menus.open(name); else SET[name]?.();
  }

  const TEST = (window.__TEST = {
    views: VIEWS, view, horde, player, weapons,
    key: (code) => dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })),
    focused: () => hud.menus.focused?.textContent.slice(0, 60) || null,
    cost: () => hud.cost,
    /** Every visible text smaller than 22 px at 1080p, or its share of a smaller window. */
    small() {
      const least = 22 * Math.min(innerHeight / 1080, 1) - 0.3, out = new Set();
      const walk = document.createTreeWalker(hud.root, NodeFilter.SHOW_TEXT);
      for (let t; (t = walk.nextNode());) {
        const e = t.parentElement;
        if (!t.data.trim() || e.closest('style,.key,svg') || !e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
        const px = parseFloat(getComputedStyle(e).fontSize);
        if (px < least) out.add(`${px.toFixed(1)} ${e.className || e.parentElement.className || e.tagName}: ${t.data.trim().slice(0, 24)}`);
      }
      return [...out];
    },
    /** Every text element that is cut off or leaves the window. */
    clipped() {
      const out = [];
      for (const e of hud.root.querySelectorAll('*')) {
        if (e.children.length || !e.textContent.trim() || !e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) || e.closest('.scroll')) continue;
        const b = e.getBoundingClientRect();
        if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) out.push(`${e.className || e.tagName}: ${e.textContent.slice(0, 30)}`);
      }
      return out;
    },
  });
  TEST.view(ctx.params.get('view') || 'combat');
  return {
    update(dt) {
      if (every && (every.t -= dt) <= 0) { every.t = every.s; every.fn(); }
    },
  };
}
