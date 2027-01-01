/**
 * Perks. Each one changes a rule of play. They act only through the `api` handed over by index.js, so a perk never
 * reaches into another system directly.
 *
 * api: { t, burst(pos, radius, damage, tag), hurt(enemy, amount, tag), near(pos, radius, skip), heal(n), hpFrac(),
 *        pay(n, why), nearestFort(pos, radius), inCover(), slow(scale, seconds), playerPos(), flasks(n), temper(), refit() }
 * hooks: kill(k), hit(h), cold() after a vent from the red line to cold, struck(d), tick(dt), wave(), fortHit(f, d), fortLost(f), turretHit(e)
 * `k` and `h` are normalised by index.js: { enemy, type, pos, weak, execution, banked, distance, damage }.
 * `glyph` names a drawing in src/hud/glyphs.js.
 */
export const PERKS = [
  {
    id: 'backdraft', name: 'Backdraft', glyph: 'ring', group: 'Heat',
    text: 'Vent your gun from the red line right down to cold and the heat scorches every enemy within 6 m.',
    cold(s, api) { api.burst(api.playerPos(), 6, 70, 'heat'); },
  },
  {
    id: 'twelfth', name: 'Twelfth Rivet', glyph: 'rivet', group: 'Heat',
    text: 'Land twelve hits without a miss longer than two seconds and the last one detonates.',
    hit(s, api, h) {
      s.n = api.t() - (s.at ?? -9) < 2 ? (s.n || 0) + 1 : 1;
      s.at = api.t();
      if (s.n >= 12) { s.n = 0; api.burst(h.pos, 3.2, 90, 'blast'); }
    },
  },
  {
    id: 'wages', name: 'Hot Wages', glyph: 'ingot', group: 'Alloy',
    text: 'Kills with the needle in the upper half of the Banked band pay double Alloy.',
    kill(s, api, k) { if (k.banked >= 0.5) api.pay(k.pay, 'Hot Wages'); },
  },
  {
    id: 'shardwork', name: 'Shardwork', glyph: 'shards', group: 'Close work',
    text: 'Executed Kilnborn explode. Their shell cuts down whatever stands next to them.',
    kill(s, api, k) { if (k.execution) api.burst(k.pos, 4.5, 160, 'shard'); },
  },
  {
    id: 'undertow', name: 'Undertow', glyph: 'wave', group: 'Close work',
    text: 'Executions return a fifth of your suit pressure.',
    kill(s, api, k) { if (k.execution) api.heal(0.2); },
  },
  {
    id: 'bedrock', name: 'Bedrock', glyph: 'anchor', group: 'Suit',
    text: 'Hold cover for two seconds and your suit slowly re-pressurises, even under fire.',
    tick(s, api, dt) {
      s.held = api.inCover() ? (s.held || 0) + dt : 0;
      if (s.held > 2) api.heal(0.05 * dt);
    },
  },
  {
    id: 'secondtide', name: 'Second Tide', glyph: 'heart', group: 'Suit',
    text: 'The first time you go down each wave you get back up on your own.',
    wave(s) { s.spent = false; },
    down(s) { if (s.spent) return false; s.spent = true; return true; },
  },
  {
    id: 'lastair', name: 'Last Air', glyph: 'lung', group: 'Suit',
    text: 'You bleed out half as fast, and a revive kill bursts the enemy that gave it to you.',
    downTime: 2,
    revive(s, api, pos) { api.burst(pos, 5, 200, 'blast'); },
  },
  {
    id: 'slowwater', name: 'Slow Water', glyph: 'hourglass', group: 'Suit',
    text: 'Dropping below a quarter pressure drags time to a crawl for three seconds. Recharges in 25 s.',
    struck(s, api) {
      if (api.hpFrac() > 0.25 || api.t() < (s.ready || 0)) return;
      s.ready = api.t() + 25;
      api.slow(0.4, 3);
    },
  },
  {
    id: 'brand', name: 'Passing Brand', glyph: 'brand', group: 'Mark',
    text: 'The first enemy you wound is branded and takes half again as much damage. On its death the brand jumps on.',
    hit(s, api, h) {
      if (!s.on || s.on.dead) s.on = h.enemy;
      if (s.on === h.enemy && !h.bonus) api.hurt(h.enemy, h.damage * 0.5, 'brand');
    },
    kill(s, api, k) { if (k.enemy === s.on) s.on = api.near(k.pos, 14, k.enemy)[0] || null; },
    marked: (s) => s.on,
  },
  {
    id: 'longwatch', name: 'Long Watch', glyph: 'lens', group: 'Mark',
    text: 'Weak-point kills from beyond 20 m crack the shell of everything near the target.',
    kill(s, api, k) { if (k.weak && k.distance > 20) api.burst(k.pos, 5, 110, 'shard'); },
  },
  {
    id: 'thorns', name: 'Hooked Iron', glyph: 'barb', group: 'Defences',
    text: 'Barricades cut back. Anything that strikes one is hurt twice as badly as the barricade.',
    fortHit(s, api, f, d) { if (f.type === 'barricade' && d.enemy) api.hurt(d.enemy, d.amount * 2, 'shard'); },
  },
  {
    id: 'livewire', name: 'Live Wire', glyph: 'bolt', group: 'Defences',
    text: 'Arc snares jump from the first enemy caught to two more behind it.',
    chain: 2,
  },
  {
    id: 'lasttoll', name: 'Last Toll', glyph: 'bell', group: 'Defences',
    text: 'A decoy bell that breaks goes off like a bomb among the crowd it gathered.',
    fortLost(s, api, f) { if (f.type === 'bell') api.burst(f.pos, 7, 320, 'blast'); },
  },
  {
    id: 'gunnery', name: 'Gun Captain', glyph: 'turret', group: 'Defences',
    text: 'Rivet turrets drop their own target and fire on whatever you hit last, for half again as much damage.',
    focus: true,
  },
  {
    id: 'salvage', name: 'Working Salvage', glyph: 'wrench', group: 'Defences',
    text: 'Every weak-point kill rivets the pieces onto your nearest damaged defence.',
    kill(s, api, k) { if (k.weak) api.nearestFort(k.pos, 30)?.repair(0.18); },
  },
  {
    id: 'firstfree', name: 'Foreman', glyph: 'press', group: 'Alloy',
    text: 'The first defence or upgrade of every build phase costs nothing.',
    build(s) { s.free = true; },
    price(s, cost) { return s.free ? 0 : cost; },
    paid(s) { s.free = false; },
  },
  {
    id: 'ballast', name: 'Hot Ballast', glyph: 'flame', group: 'Suit',
    text: 'Enemies that wound you from within 4 m catch the blowback: a burst of steam on a four-second fuse.',
    struck(s, api, d) {
      if (!d.enemy || d.distance > 4 || api.t() < (s.ready || 0)) return;
      s.ready = api.t() + 4;
      api.burst(api.playerPos(), 4.5, 85, 'heat');
    },
  },
];

/** Supplies fill the offer once the perks run low. They act at once and can be taken again and again. */
export const SUPPLIES = [
  { id: 'temper', name: 'Tempered Rounds', glyph: 'rivet', group: 'Supplies', text: 'Your weapons hit 5% harder for the rest of the run. Take it again to add more.', take: (api) => api.temper() },
  { id: 'refit', name: 'Night Shift', glyph: 'wrench', group: 'Supplies', text: 'Every defence is mended, and the lowest one goes up a level.', take: (api) => api.refit() },
  { id: 'chest', name: 'Pay Chest', glyph: 'ingot', group: 'Supplies', text: '350 Alloy and two ember flasks, now.', take(api) { api.pay(350, 'Pay Chest'); api.flasks(2); } },
];

/** Holds the perks taken this run and fans hooks out to them. */
export function createPerkSet(rng, api) {
  let taken = [];
  const set = {
    get list() { return taken; },
    has: (id) => taken.some((p) => p.def.id === id),
    get: (id) => taken.find((p) => p.def.id === id) || null,
    reset() { taken = []; },
    add(id) {
      const supply = SUPPLIES.find((p) => p.id === id);
      if (supply) { supply.take(api); return supply; }
      const def = PERKS.find((p) => p.id === id);
      if (!def || set.has(id)) return null;
      const p = { def, s: {} };
      taken.push(p);
      return p;
    },
    /** Perks neither taken nor in `avoid`. */
    left: (avoid = []) => PERKS.reduce((n, p) => n + (!set.has(p.id) && !avoid.includes(p.id) ? 1 : 0), 0),
    /** Three perks not yet taken, from different groups where possible, made up with supplies when there are too few. */
    offer(n = 3, avoid = []) {
      const pool = PERKS.filter((p) => !set.has(p.id) && !avoid.includes(p.id));
      const out = [];
      while (out.length < n && pool.length) {
        const fresh = pool.filter((p) => !out.some((o) => o.group === p.group));
        const pick = rng.pick(fresh.length ? fresh : pool);
        out.push(pick);
        pool.splice(pool.indexOf(pick), 1);
      }
      return out.concat(SUPPLIES.slice(0, n - out.length));
    },
    run(hook, a, b) {
      for (let i = 0; i < taken.length; i++) {
        const p = taken[i];
        if (p.def[hook]) p.def[hook](p.s, api, a, b);
      }
    },
    /** True when a perk picks the player up without a kill. */
    catchDown() {
      for (const p of taken) if (p.def.down?.(p.s)) return true;
      return false;
    },
    get downScale() { return taken.reduce((m, p) => m * (p.def.downTime || 1), 1); },
    price(cost) { return taken.reduce((c, p) => (p.def.price ? p.def.price(p.s, c) : c), cost); },
    marked() {
      for (const p of taken) { const m = p.def.marked?.(p.s); if (m) return m; }
      return null;
    },
  };
  return set;
}
