/**
 * One place that reads other systems. Everything the HUD draws comes from the flat object returned by `read()`.
 *
 * Weapons publish `weapons.hud = { id, heat, spread, flasks, banked, locked, vent }`: `banked` is 0 to 1, `locked` is
 * true while the gun is overheated, and `vent` is null or an object while the louvres are open.
 */
const num = (...v) => { for (const x of v) if (typeof x === 'number' && Number.isFinite(x)) return x; return undefined; };

/** Share of full pressure below which the suit is in danger: the dial, the screen's rim and the warning all change there. */
export const LOW_HP = 0.35;

export function createReader(ctx) {
  const st = {
    phase: 'menu', wave: 0, remaining: 0, total: 0, alloy: 0, timer: 0, untimed: false, hp: 1, down: 0, downLeft: 0, revive: true,
    weapon: 'tidebreaker', heat: 0, spread: 0.02, flasks: null, aiming: false,
    banked: 0, locked: false, vent: null, boss: null, bossHp: 0, cores: [1, 1, 1],
  };
  let plated = null, plates = [];

  function read() {
    const { horde: h, player: p, weapons: w, input } = ctx.systems;
    if (h && !h.stub) {
      st.phase = h.phase; st.wave = h.wave; st.remaining = h.remaining ?? 0; st.total = h.total ?? 0; st.alloy = h.alloy;
      st.timer = h.timer ?? 0; st.untimed = !!h.untimed; st.down = h.phase === 'down' ? h.bleed : 0; st.downLeft = st.down ? h.bleedLeft : 0; st.revive = h.canSelfRevive !== false;
      st.boss = h.boss || null;
      if (st.boss) {
        const b = st.boss;
        // The Saint's list holds all its armour; the bar shows only the plates over its cores. Bare numbers are 0 to 1.
        if (b !== plated) { plated = b; plates = (b.plates || []).filter((q) => typeof q === 'number' || q.part?.startsWith('core')); }
        st.bossHp = b.hp / (b.maxHp || b.hp);
        for (let i = 0; i < 3; i++) {
          const q = plates[i];
          // Without plate data the bar still shows three stages of the fight.
          st.cores[i] = q === undefined ? Math.max(0, Math.min(1, st.bossHp * 3 - (2 - i))) : typeof q === 'number' ? q : q.state ? 0 : Math.max(0, q.hp / q.max);
        }
      }
    }
    const hp = num(p?.hp);
    st.hp = hp === undefined ? 1 : Math.max(0, Math.min(1, hp / (num(p.maxHp) || 100)));
    st.aiming = !!(p?.aiming ?? p?.state?.aiming ?? input?.down?.('aim'));

    const live = w?.hud, cur = w?.current;
    const id = live?.id ?? (typeof cur === 'string' ? cur : cur?.id ?? cur?.name);
    if (typeof id === 'string') st.weapon = id;
    st.heat = Math.max(0, Math.min(1, num(live?.heat, w?.heat, cur?.heat) ?? 0));
    st.spread = num(live?.spread, w?.spread, cur?.spread) ?? (st.aiming ? 0.008 : 0.028);
    st.flasks = num(live?.flasks, w?.flasks) ?? null;
    st.banked = num(live?.banked) ?? 0;
    st.locked = !!live?.locked;
    st.vent = live?.vent || null;
    return st;
  }
  return { st, read };
}
