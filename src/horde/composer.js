/**
 * Wave composition. Pure functions of (wave, rng), so a run can be simulated and inspected without a scene.
 *
 * A wave has a threat budget. It is spent on groups built from role templates, each group arrives through one spawn
 * kind, and groups are released on a timer or when the field thins out, whichever comes first.
 */

const HOT_PAY = 3;
export const ACTIVE_CAP = 24;
export const GOAL_WAVE = 25;

export const FOES = {
  shard: { cost: 1, from: 1, hp: 60, alloy: 10, label: 'Shard', kinds: ['sluice', 'gantry'] },
  potter: { cost: 2.2, from: 1, hp: 140, alloy: 20, label: 'Potter', kinds: ['kiln', 'gantry'] },
  bellows: { cost: 7, from: 4, hp: 700, alloy: 80, label: 'Bellows', kinds: ['kiln', 'sluice'] },
  lantern: { cost: 4, from: 7, hp: 180, alloy: 35, label: 'Lantern', kinds: ['gantry'] },
  saint: { cost: 30, from: 5, hp: 6000, alloy: 500, label: 'Crucible Saint', kinds: ['kiln'] },
};

/** Role templates. `need` is the first wave a template may appear in; weight falls or grows with the wave. */
const TEMPLATES = [
  { name: 'rush', need: 1, weight: (w) => 5 - Math.min(3, w * 0.12), units: { shard: [3, 6] } },
  { name: 'line', need: 1, weight: () => 3, units: { potter: [2, 4] } },
  { name: 'pincer', need: 3, weight: () => 3, units: { potter: [2, 3], shard: [2, 4] } },
  { name: 'siege', need: 4, weight: (w) => 0.8 + w * 0.08, units: { bellows: [1, 1], potter: [1, 3] } },
  { name: 'veil', need: 7, weight: (w) => 0.8 + w * 0.06, units: { lantern: [1, 1], potter: [2, 4] } },
  { name: 'storm', need: 9, weight: (w) => w * 0.09, units: { lantern: [1, 1], shard: [4, 7] } },
  { name: 'furnace', need: 13, weight: (w) => w * 0.07, units: { bellows: [2, 2], lantern: [1, 1] } },
];

/**
 * One rule change per block of five waves, and inside the first block one new idea per wave. Every entry says what the
 * player will feel, and index.js applies it.
 */
export const MODIFIERS = {
  low: { name: 'Low Tide', text: 'Clear air. A kill with a hot gun pays 8 Alloy more, not 3.', hotPay: 8 },
  drop: { name: 'High Gantries', text: 'They drop from the gantries. Look up.' },
  mist: { name: 'Sea Mist', text: 'Short sight, for you and for them. They wade in through the sluices.', accuracy: 0.8, haze: 5.5, air: [0.085, 0.13, 0.138] },
  heavy: { name: 'Open Kilns', text: 'They come through the kilns, led by a Bellows. Its weak spot is the vent on its back.' },
  surge: {
    name: 'Storm Surge', text: 'Sluices run full. Bigger groups by water, and each surge batters your defences.',
    kindBias: { sluice: 3 }, groupScale: 1.3, surgeEvery: 28,
  },
  fog: {
    name: 'Thick Fog', text: 'Short sight. The Kilnborn shoot worse but push closer.',
    accuracy: 0.65, aggression: 1.3, haze: 3.2,
  },
  kilns: {
    name: 'Hot Kilns', text: 'Kilnborn burst when they break. Keep your distance, or use it.',
    kindBias: { kiln: 3 }, burst: true,
  },
  squall: {
    name: 'Black Squall', text: 'Lightning hunts the hall. Watch the floor; it strikes them too.',
    strikeEvery: 9, haze: 1.7,
  },
};
/** Colour of the air unless a rule changes it: the renderer's own. */
export const AIR = [0.036, 0.066, 0.08];
const BLOCKS = ['low', 'surge', 'fog', 'kilns', 'squall'];
/** What waves 2 to 4 add to Low Tide. Wave 1 is the lesson and wave 5 is the Saint. */
const TWISTS = { 2: 'drop', 3: 'mist', 4: 'heavy' };

/**
 * The first five waves are written out, so each one teaches its own thing: [template, entrance, seconds after the last
 * group or the start, units, least seconds before it may come early]. The Saint leads wave 5 and is added by composeWave.
 */
const OPENING = {
  1: [['rush', 'sluice', 1.5, { shard: 3 }], ['line', 'kiln', 24, { potter: 2 }, 16], ['rush', 'sluice', 20, { shard: 3 }, 10]],
  2: [['line', 'gantry', 0, { potter: 2 }], ['rush', 'gantry', 13, { shard: 4 }, 6], ['line', 'gantry', 12, { potter: 2 }], ['rush', 'gantry', 11, { shard: 3 }]],
  3: [['rush', 'sluice', 0, { shard: 5 }], ['line', 'sluice', 12, { potter: 3 }], ['rush', 'sluice', 11, { shard: 5 }], ['line', 'sluice', 11, { potter: 2 }]],
  4: [['line', 'kiln', 0, { potter: 2 }], ['debut', 'kiln', 6, { bellows: 1 }], ['rush', 'kiln', 14, { shard: 4 }, 6], ['line', 'kiln', 12, { potter: 3 }]],
  5: [['rush', 'sluice', 12, { shard: 4 }, 8], ['line', 'gantry', 15, { potter: 2 }, 8], ['rush', 'sluice', 15, { shard: 4 }, 8]],
};

export const isBossWave = (wave) => wave % 5 === 0;

/** Campaign blocks run in order; past the goal two different modifiers stack. */
export function modifiersFor(wave) {
  if (TWISTS[wave]) return ['low', TWISTS[wave]];
  const block = Math.floor((wave - 1) / 5);
  if (block < BLOCKS.length) return [BLOCKS[block]];
  const a = 1 + (block % 4), b = 1 + ((block + 1 + Math.floor(block / 4) % 3) % 4);
  return a === b ? [BLOCKS[a]] : [BLOCKS[a], BLOCKS[b]];
}

/** Merges the active modifiers into one flat rule set. */
export function rulesFor(wave) {
  const keys = modifiersFor(wave), told = TWISTS[wave] ? [TWISTS[wave]] : keys;
  const rules = {
    keys, name: told.map((k) => MODIFIERS[k].name).join(' + '), text: told.map((k) => MODIFIERS[k].text).join(' '),
    hotPay: HOT_PAY, kindBias: { sluice: 1, gantry: 1, kiln: 1 }, groupScale: 1, accuracy: 1, aggression: 1, haze: 1, air: AIR,
    surgeEvery: 0, strikeEvery: 0, burst: false,
  };
  for (const k of keys) {
    const m = MODIFIERS[k];
    rules.hotPay = m.hotPay || rules.hotPay; rules.air = m.air || rules.air;
    for (const p of ['groupScale', 'accuracy', 'aggression', 'haze']) rules[p] *= m[p] || 1;
    for (const p of ['surgeEvery', 'strikeEvery', 'burst']) rules[p] = rules[p] || m[p] || rules[p];
    for (const kind in m.kindBias) rules.kindBias[kind] *= m.kindBias[kind];
  }
  return rules;
}

/** Per-enemy scaling. Health grows without limit; accuracy and aggression flatten so late waves stay fair. */
export function scalingFor(wave, rules = rulesFor(wave)) {
  const w = wave - 1;
  return {
    hp: 1 + 0.055 * w + 0.0012 * w * w,
    damage: w ? 1 + Math.min(1.1, 0.032 * w) : 0.75,
    accuracy: Math.min(0.92, (0.42 + 0.5 * (1 - Math.exp(-w / 11))) * rules.accuracy),
    aggression: Math.min(1, (0.3 + 0.7 * (1 - Math.exp(-w / 9))) * rules.aggression),
  };
}

export const budgetFor = (wave) => 9 + wave * 3.4 + 0.075 * wave * wave;

function weighted(rng, items, weightOf) {
  let total = 0;
  for (const it of items) total += weightOf(it);
  let r = rng() * total;
  for (const it of items) { r -= weightOf(it); if (r <= 0) return it; }
  return items[items.length - 1];
}

/**
 * @returns {{ wave, boss, rules, scaling, budget, total, counts, groups: {template, kind, units: string[], delay, least}[] }}
 * `delay` is seconds after the previous release; the director may release earlier when the field is thin, but not before
 * `least` seconds.
 */
export function composeWave(wave, rng) {
  const rules = rulesFor(wave), boss = isBossWave(wave);
  const written = OPENING[wave];
  const groups = [], counts = {};
  let budget = budgetFor(wave) * (boss ? 0.55 : 1), left = written ? 0 : budget, last = '';

  const add = (template, units, kind, delay, least = 0) => {
    for (const u of units) counts[u] = (counts[u] || 0) + 1;
    groups.push({ template, kind, units, delay, least });
  };

  if (boss) add('saint', ['saint'], 'kiln', 0);
  for (const [template, kind, delay, units, least] of written || []) {
    add(template, Object.entries(units).flatMap(([type, n]) => Array(n).fill(type)), kind, delay, least);
  }
  if (written) budget = groups.reduce((s, g) => s + g.units.reduce((n, u) => n + (u === 'saint' ? 0 : FOES[u].cost), 0), 0);
  // First sight of a new type: one alone, near the start, so the player can read it.
  else if (FOES.lantern.from === wave) { add('debut', ['lantern'], FOES.lantern.kinds[0], 6); left -= FOES.lantern.cost; }

  while (left >= 1) {
    const open = TEMPLATES.filter((t) => t.need <= wave && !(t.name === last && wave > 2));
    const t = weighted(rng, open, (o) => o.weight(wave));
    const units = [];
    for (const type in t.units) {
      const [lo, hi] = t.units[type];
      let n = rng.int(lo, hi);
      if (type === 'shard' || type === 'potter') n = Math.round(n * rules.groupScale + Math.min(2, wave * 0.05));
      while (n-- > 0 && left >= FOES[type].cost * 0.6) { units.push(type); left -= FOES[type].cost; }
    }
    if (!units.length) {
      // Too little left for this template: spend the change on Shards.
      const n = Math.max(1, Math.floor(left));
      for (let i = 0; i < n; i++) units.push('shard');
      left = 0;
    }
    // A group uses a door that suits its slowest member.
    const lead = units.reduce((a, b) => (FOES[b].cost > FOES[a].cost ? b : a));
    const kind = weighted(rng, FOES[lead].kinds, (k) => rules.kindBias[k]);
    add(t.name, units, kind, groups.length === 0 ? 0 : Math.max(5, 13 - wave * 0.25) + rng.range(-1.5, 2.5));
    last = t.name;
  }

  let total = 0;
  for (const type in counts) total += counts[type];
  return { wave, boss, rules, scaling: scalingFor(wave, rules), budget: Math.round(budget), total, counts, groups };
}

/** Share of a kill's listed Alloy that is paid. Crowds grow faster than prices, so late kills are worth less each. */
export const payScale = (wave) => 1 / (1 + 0.06 * Math.max(0, wave - 4));

/** Extra Alloy for a kill made with banked heat. A Saint takes a whole wave to bring down, so it counts for ten. */
export const hotPayFor = (type, rules) => (rules?.hotPay || HOT_PAY) * (type === 'saint' ? 10 : 1);

/** Alloy paid for clearing a wave. */
export const clearPay = (wave) => 90 + wave * 14 + (isBossWave(wave) ? 200 : 0);
