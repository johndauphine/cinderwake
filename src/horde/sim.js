/**
 * Paper run: composes waves and plays a simple economy over them, with no scene. It answers two questions, whether
 * each wave is made of what it should be, and whether Alloy keeps pace with what there is to buy.
 * Damage to works and visits to the Press are assumed rates, not measured ones.
 */
import { composeWave, clearPay, payScale, FOES, ACTIVE_CAP, hotPayFor } from './composer.js';
import { FORTS, FORT_TYPES } from './forts.js';

/** @param skill share of kills that are executions, and share made with banked heat */
export function simulateRun(rng, waves = 25, skill = { executions: 0.12, hot: 0.4 }) {
  const rows = [], works = [];
  let alloy = 320, hone = 0;
  for (let w = 1; w <= waves; w++) {
    // Spend: fill ten plates cheapest first, then raise levels.
    let spent = 0, upkeep = 0;
    // Upkeep first: repairs at the game's 40% rate for the share of the works lost last wave, one suit patch, two flasks.
    if (w > 1) {
      const value = works.reduce((s, f) => s + FORTS[f.type].cost.slice(0, f.level).reduce((a, b) => a + b, 0), 0);
      upkeep = Math.min(alloy, Math.round(value * 0.4 * Math.min(0.45, 0.12 + 0.015 * w)) + 90 + 70);
      alloy -= upkeep;
    }
    // One hone every third wave once the plates are filled.
    if (works.length === 10 && w % 3 === 0 && hone < 5 && alloy >= 220 + hone * 160) { const c = 220 + hone++ * 160; alloy -= c; spent += c; }
    for (;;) {
      const next = works.length < 10 ? { cost: FORTS[FORT_TYPES[works.length % 5]].cost[0], add: true }
        : works.filter((f) => f.level < 3).map((f) => ({ cost: FORTS[f.type].cost[f.level], f })).sort((a, b) => a.cost - b.cost)[0];
      if (!next || next.cost > alloy) break;
      alloy -= next.cost; spent += next.cost;
      if (next.add) works.push({ type: FORT_TYPES[works.length % 5], level: 1 }); else next.f.level++;
    }
    const p = composeWave(w, rng.fork(w * 31 + 7));
    let kills = 0, health = 0, peak = 0, hot = 0;
    for (const t in p.counts) { kills += p.counts[t] * FOES[t].alloy; health += p.counts[t] * FOES[t].hp * p.scaling.hp; hot += p.counts[t] * hotPayFor(t, p.rules) * skill.hot; }
    for (const g of p.groups) peak = Math.max(peak, g.units.length);
    const income = Math.round(kills * payScale(w) * (1 + skill.executions * 0.5) + clearPay(w) + hot);
    alloy += income;
    rows.push({
      wave: w, boss: p.boss, modifier: p.rules.name, budget: p.budget, total: p.total, counts: p.counts, groups: p.groups.length,
      templates: p.groups.map((g) => `${g.template}@${g.kind}:${g.units.length}`), hot: Math.round(hot), largestGroup: peak, underCap: peak <= ACTIVE_CAP,
      hpScale: +p.scaling.hp.toFixed(2), accuracy: +p.scaling.accuracy.toFixed(2), aggression: +p.scaling.aggression.toFixed(2),
      health: Math.round(health), income, spent, upkeep, alloy, works: works.length, levels: works.reduce((s, f) => s + f.level, 0),
    });
  }
  return rows;
}
