/**
 * Bench for the interface: lab.html?sys=hud&view=<name>, or __TEST.view(name) to switch without a reload.
 * The backdrop is a busy mid-grey plate, with a bright band and a dark band to test legibility at both ends.
 *
 * Play: idle, aim, hit, weak, kill, hullgate, deepline, flask, hot, banked, vent, locked, unlocking, cold, hurt, critical,
 *       combat, boss, core, build, saint, first, spot, fort, last, press, brief, rack, tipmove, tipcool, saintedge, arrival, gate, clash, clashgate, stackleft, stackright, aimhurt, lowpurse, tipfire, tipvent, tipbank, tipcover, tipflask, tipswap, poor, pad, down, toasts, banner, markers, safe, wonall (victory with every perk), scores
 * Menus: title, pause, settings, controls, credits, perk, over, won
 */
import * as THREE from 'three';
import { PERKS } from '../horde/perks.js';
import { rulesFor } from '../horde/composer.js';
import { gainsOf } from '../horde/forts.js';

export const VIEWS = ['idle', 'aim', 'hit', 'weak', 'kill', 'hullgate', 'deepline', 'flask', 'hot', 'banked', 'vent', 'locked', 'unlocking', 'cold', 'hurt', 'critical',
  'combat', 'boss', 'core', 'build', 'saint', 'first', 'spot', 'fort', 'last', 'press', 'brief', 'rack', 'tipmove', 'tipcool', 'saintedge', 'arrival', 'gate', 'clash', 'clashgate', 'stackleft', 'stackright', 'aimhurt', 'lowpurse', 'tipfire', 'tipvent', 'tipbank', 'tipcover', 'tipflask', 'tipswap', 'poor', 'pad', 'down', 'toasts', 'banner', 'markers', 'safe', 'wonall', 'scores',
  'title', 'pause', 'settings', 'controls', 'credits', 'perk', 'over', 'won'];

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
    phase: 'combat', wave: 7, alloy: 1240, timer: 21.4, remaining: 14, total: 23, rules: rulesFor(7), boss: null, bleed: 0.6, bleedLeft: 6.4, canBuild: true, untimed: false, next: null,
    canSelfRevive: true, forts: [], prompt: { options: [], sel: 0, hold: 0, rev: 0 }, choices: [PERKS[0], PERKS[9], PERKS[13]], rerollCost: 100, canReroll: true, holdOn() {}, best,
    stats: { kills: 118, executions: 9, hotKills: 41, earned: 3920, downs: 2, built: 7, time: 742 }, perks: { list: perks.map((def) => ({ def })) },
    summary: {
      wave: 12, cleared: 11, goal: false, record: false, best, accuracy: 0.46, perks,
      stats: { kills: 241, executions: 17, hotKills: 88, earned: 7630, built: 12, downs: 3, time: 1488 },
    },
    press: { pos: v3(-6, 0, -9) }, marked: () => null, start() {}, toMenu() {}, choosePerk() {}, reroll: () => false, skip() {}, arrival: null,
  });
  const horde = base(), player = { pos: v3(0, 0, 0), hp: 100, maxHp: 100, inCover: false };
  const weapons = { current: 'tidebreaker', hud: null }, enemies = { list: [] };
  Object.assign(ctx.systems, { horde, player, weapons, enemies, world: { covers: [{ a: v3(-1, 0, 1), b: v3(1, 0, 1) }] } });
  const input = ctx.systems.input;
  let every = null;

  const prompt = (kind, title, options, sel = 0, hold = 0) => ({ kind, title, options: options.map((o) => ({ ok: true, afford: true, ...o })), sel, hold, rev: Math.random() });
  const spots = [
    { id: 'barricade', label: 'Sluice Barricade', text: 'Low cover that Kilnborn must break to pass.', glyph: 'barrier', cost: 120 },
    { id: 'turret', label: 'Rivet Turret', text: 'Fires on the nearest target it can see.', glyph: 'turret', cost: 300 },
    { id: 'snare', label: 'Arc Snare', text: 'Shocks and holds what walks over it.', glyph: 'bolt', cost: 200 },
    { id: 'bell', label: 'Decoy Bell', text: 'Rings out and draws the Kilnborn to it.', glyph: 'bell', cost: 160 },
    { id: 'mender', label: 'Mender Post', text: 'Welds nearby defences back together.', glyph: 'wrench', cost: 220 },
  ];
  const foe = (type, x, z) => ({ type, hp: 50, maxHp: 60, pos: v3(x, 0, z) });
  const repeat = (fn, s = 0.7) => { every = { fn, s, t: 0 }; };

  const heat = (v) => { weapons.hud.heat = v; weapons.hud.banked = v <= 0.4 ? 0 : Math.min(1, (v - 0.4) / 0.55); };
  /** Leaves one lesson to learn and marks the rest as known. */
  function teach(id) {
    hud.tips.again();
    for (const k of ['cover', 'vent', 'move', 'bank', 'fire', 'flask', 'swap']) if (k !== id) hud.tips.learn(k);
  }

  const SET = {
    idle() { weapons.hud.heat = 0; horde.phase = 'build'; horde.timer = 28; },
    aim() { weapons.hud.spread = 0.008; input.inject({ actions: ['aim'] }); },
    hit() { repeat(() => hud.reticle.mark('hit'), 0.2); },
    weak() { repeat(() => hud.reticle.mark('weak'), 0.2); },
    kill() { repeat(() => hud.reticle.mark('kill'), 0.4); },
    hullgate() { weapons.hud.id = 'hullgate'; weapons.hud.spread = 0.06; },
    deepline() { weapons.hud.id = 'deepline'; weapons.hud.spread = 0.006; },
    flask() { weapons.hud.id = 'flask'; },
    hot() { heat(0.9); weapons.hud.spread = 0.045; },
    banked() { heat(0.66); },
    vent() { heat(0.7); weapons.hud.vent = { from: 0.95 }; },
    locked() { heat(1); weapons.hud.locked = true; },
    unlocking() { heat(0.5); weapons.hud.locked = true; weapons.hud.vent = { from: 1 }; },
    cold() { heat(0); repeat(() => ctx.events.emit('vent:cold', { from: 1 }), 0.6); },
    hurt() { player.hp = 62; repeat(() => ctx.events.emit('player:damage', { amount: 18, from: v3(8, 0, -3) }), 0.9); ctx.events.emit('player:damage', { amount: 30, from: v3(-5, 0, 6) }); },
    critical() { player.hp = 14; },
    combat() {
      player.hp = 71; heat(0.55);
      repeat(() => { for (const [amount, why] of [[20, 'Potter'], [20, 'Potter'], [3, 'Hot kill'], [-300, 'Rivet Turret']]) ctx.events.emit('alloy', { amount, why }); }, 3);
    },
    boss() { horde.wave = 10; horde.rules = rulesFor(10); horde.boss = { type: 'saint', hp: 3300, maxHp: 6000, plates: [0, 0.45, 1], pos: v3(0, 0, -12) }; },
    core() { SET.boss(); repeat(() => ctx.events.emit('horde:note', { title: 'Break the core plates', tone: 'warn' }), 3); },
    build() { horde.phase = 'build'; horde.next = { boss: false }; },
    saint() { SET.build(); horde.wave = 5; horde.rules = rulesFor(5); horde.next = { boss: true }; },
    first() { SET.build(); horde.wave = 1; horde.untimed = true; horde.rules = rulesFor(1); ctx.events.emit('phase', { phase: 'build', wave: 1 }); },
    last() { horde.phase = 'build'; horde.prompt = prompt('fort', 'Rivet Turret, level 3', [{ id: 'scrap', label: 'Salvage', text: 'Take it down for half its worth', glyph: 'ingot', cost: -560 }]); },
    rack() { weapons.hud.id = 'hullgate'; },
    tipmove() { teach('move'); SET.first(); },
    tipcool() { teach('vent'); heat(0.7); },
    saintedge() { SET.boss(); horde.remaining = 9; horde.boss.pos = v3(-20, 0, 6); enemies.list = [horde.boss, foe('potter', -14, 5), foe('shard', -12, 8), foe('potter', 12, 9)]; },
    arrival() { SET.boss(); horde.boss.hp = 6000; horde.boss.plates = [1, 1, 1]; horde.arrival = { enemy: { pos: v3(0, 0, -10), yaw: 0 }, gate: { name: 'KILN 1', pos: v3(0, 0, -12) }, k: 0.9 }; },
    gate() { SET.combat(); for (const [name, x, z] of [['KILN 1', -9, -16], ['SLUICE 3', -24, 4]]) ctx.events.emit('horde:gate', { name, pos: v3(x, 0, z) }); },
    /** Markers that would lie on the words under the reticle. */
    clash() { SET.locked(); SET.build(); for (const [kind, label, x] of [['objective', 'Build spot, 6 m', -0.3], ['press', 'The Press: upgrades, 11 m', 0.3]]) hud.marker({ id: kind, kind, label, pos: v3(x, 1.1, -0.3) }); },
    clashgate() { SET.locked(); horde.boss = { type: 'saint', hp: 6000, maxHp: 6000, plates: [1, 1, 1], pos: v3(0.2, 0, 12) }; enemies.list = [horde.boss, foe('potter', -0.3, 11)]; hud.marker({ id: 'gate', kind: 'gate', label: 'SLUICE 3', pos: v3(0.1, 1.1, -0.3) }); },
    /** The Saint, a count, a gate and the Press all off screen on one side. */
    stackleft(side = -1) {
      SET.saintedge(); horde.boss.pos = v3(side * 20, 0, 3.5);
      enemies.list = [horde.boss, foe('potter', side * 14, 3.2), foe('shard', side * 12, 3.4), foe('potter', side * 13, 4)];
      for (const [kind, label, z] of [['gate', 'SLUICE 3', 3.2], ['press', 'The Press: upgrades, 11 m', 3.3]]) hud.marker({ id: kind, kind, label, pos: v3(side * 22, 1, z) });
    },
    stackright() { SET.stackleft(1); },
    aimhurt() { player.hp = 62; player.aiming = true; },
    lowpurse() { horde.alloy = 40; hud.menus.open('perk'); },
    tipfire() { teach('fire'); enemies.list = [foe('potter', 4, -14)]; },
    tipvent() { teach('vent'); SET.locked(); },
    tipbank() { teach('bank'); hud.tips.learn('vent'); SET.banked(); },
    tipcover() { teach('cover'); ctx.events.emit('player:damage', { amount: 12, from: v3(8, 0, -3) }); },
    tipflask() { teach('flask'); enemies.list = [foe('shard', 3, -12), foe('shard', 4, -13), foe('shard', 5, -12)]; },
    tipswap() { teach('swap'); SET.build(); },
    spot() { horde.phase = 'build'; horde.prompt = prompt('spot', 'Build a defence here', spots, 1, 0.55); },
    fort() { horde.prompt = prompt('fort', 'Rivet Turret, level 2', [{ id: 'repair', label: 'Repair', text: 'Good as new', gains: [['Strength', 193, 420]], glyph: 'wrench', cost: 140 }, { id: 'upgrade', label: 'Upgrade to level 3', text: '', gains: gainsOf('turret', 2), glyph: 'turret', cost: 480 }, { id: 'scrap', label: 'Salvage', text: 'Take it down for half its worth', glyph: 'ingot', cost: -145 }], 1); },
    press() {
      horde.phase = 'build';
      horde.prompt = prompt('press', 'The Press', [
        { id: 'patch', label: 'Re-pressurise suit', text: 'Your suit is at full pressure', glyph: 'heart', cost: 90, ok: false }, { id: 'hone', label: 'Hone rounds II', text: 'All your weapons hit 10% harder', glyph: 'rivet', cost: 380 },
        { id: 'flask', label: 'Ember flasks', text: 'Two flasks', glyph: 'flask', cost: 70 }, { id: 'weld', label: 'Master weld', text: 'All your defences back to full', glyph: 'wrench', cost: 1310, afford: false },
      ], 0);
    },
    brief() { player.hp = 40; horde.prompt = { ...prompt('fort', '', [{ id: 'repair', label: 'Repair', text: '46% standing', glyph: 'wrench', cost: 140 }], 0, 0.4), brief: true }; },
    poor() { horde.alloy = 95; horde.canBuild = false; SET.spot(); for (const o of horde.prompt.options) o.afford = o.cost <= horde.alloy; horde.prompt.hold = 0; },
    pad() { input.usingPad = true; weapons.hud.heat = 0.85; SET.spot(); },
    down() { horde.phase = 'down'; player.hp = 0; },
    toasts() { hud.toast({ title: 'Sluice Barricade lost', tone: 'bad' }); hud.toast({ title: 'Surge', text: 'The sea hits your defences', tone: 'warn' }); hud.toast({ title: 'Backdraft', text: PERKS[0].text }); },
    banner() { hud.banner('Wave 7', '23 Kilnborn'); },
    markers() {
      horde.remaining = 3; enemies.list = [foe('potter', 4, -14), foe('shard', -20, 4), foe('potter', 12, 9)];
      horde.forts = [{ pos: v3(-3, 0, -8), alive: true, flash: 1, hp: 180, maxHp: 420 }];
      horde.marked = () => enemies.list[0];
      hud.marker({ pos: v3(1.5, 1, -12), kind: 'objective', label: 'Crucible', ttl: 60, id: 'demo' });
      hud.marker({ pos: v3(-1.5, 0.4, -9), kind: 'strike', label: '', ttl: 60, id: 'demo2' });
    },
    safe() { hud.settings.set('safeMarkers', true); SET.markers(); SET.hurt(); },
    wonall() { horde.summary.perks = PERKS; horde.summary.record = true; hud.menus.open('won'); },
    scores() { input.inject({ actions: ['scores'] }); },
  };

  function view(name) {
    Object.assign(horde, base()); player.hp = 100; player.aiming = undefined; enemies.list = []; every = null; input.usingPad = false; input.inject(null);
    weapons.hud = { id: 'tidebreaker', heat: 0.22, spread: 0.028, vent: null, banked: 0, locked: false, flasks: 3 };
    teach('');
    hud.tips.begin();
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
    /** Every visible text smaller than 22 px at 1080p, or its share of a smaller window. Key caps may be a tenth smaller. */
    small() {
      const least = 22 * Math.min(innerHeight / 1080, 1) - 0.3, out = new Set();
      const walk = document.createTreeWalker(hud.root, NodeFilter.SHOW_TEXT);
      for (let t; (t = walk.nextNode());) {
        const e = t.parentElement;
        if (!t.data.trim() || e.closest('style,svg') || !e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
        const px = parseFloat(getComputedStyle(e).fontSize);
        if (px < least * (e.closest('.key') ? 0.9 : 1)) out.add(`${px.toFixed(1)} ${e.className || e.parentElement.className || e.tagName}: ${t.data.trim().slice(0, 24)}`);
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
