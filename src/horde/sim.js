/**
 * Paper run: composes waves and plays a simple economy over them, with no scene. It answers two questions, whether
 * each wave is made of what it should be, and whether Alloy keeps pace with what there is to buy.
 */
import { composeWave, clearPay, FOES, ACTIVE_CAP } from './composer.js';
import { FORTS, FORT_TYPES } from './forts.js';

/** @param skill share of kills that are executions, and Clean Vents per minute */
export function simulateRun(rng, waves = 25, skill = { executions: 0.12, vents: 3 }) {
  const rows = [], works = [];
  let alloy = 320;
  for (let w = 1; w <= waves; w++) {
    // Spend: fill ten plates cheapest first, then raise levels.
    let spent = 0;
    for (;;) {
      const next = works.length < 10 ? { cost: FORTS[FORT_TYPES[works.length % 5]].cost[0], add: true }
        : works.filter((f) => f.level < 3).map((f) => ({ cost: FORTS[f.type].cost[f.level], f })).sort((a, b) => a.cost - b.cost)[0];
      if (!next || next.cost > alloy) break;
      alloy -= next.cost; spent += next.cost;
      if (next.add) works.push({ type: FORT_TYPES[works.length % 5], level: 1 }); else next.f.level++;
    }
    const p = composeWave(w, rng.fork(w * 31 + 7));
    let kills = 0, health = 0, peak = 0;
    for (const t in p.counts) { kills += p.counts[t] * FOES[t].alloy; health += p.counts[t] * FOES[t].hp * p.scaling.hp; }
    for (const g of p.groups) peak = Math.max(peak, g.units.length);
    const minutes = p.total * 0.055 + (p.boss ? 1.2 : 0.4);
    const income = Math.round(kills * (1 + skill.executions * 0.5) + clearPay(w) + skill.vents * minutes * 6 * p.rules.cleanPay);
    alloy += income;
    rows.push({
      wave: w, boss: p.boss, modifier: p.rules.name, budget: p.budget, total: p.total, counts: p.counts, groups: p.groups.length,
      templates: p.groups.map((g) => `${g.template}@${g.kind}:${g.units.length}`), largestGroup: peak, underCap: peak <= ACTIVE_CAP,
      hpScale: +p.scaling.hp.toFixed(2), accuracy: +p.scaling.accuracy.toFixed(2), aggression: +p.scaling.aggression.toFixed(2),
      health: Math.round(health), income, spent, alloy, works: works.length, levels: works.reduce((s, f) => s + f.level, 0),
    });
  }
  return rows;
}
