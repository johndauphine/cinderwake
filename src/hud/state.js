/**
 * One place that reads other systems. Everything the HUD draws comes from the flat object returned by `read()`.
 *
 * Weapons may publish `weapons.hud = { id, heat, spread, vent, flasks }`, where vent is null or { t, a, b, missed }:
 * t runs 0 to 1 over the vent and a..b is the clean window on the same scale. Without it, the same facts are taken
 * from common property names and from the vent events.
 */
const num = (...v) => { for (const x of v) if (typeof x === 'number' && Number.isFinite(x)) return x; return undefined; };

export function createReader(ctx) {
  const st = {
    phase: 'menu', wave: 0, remaining: 0, total: 0, alloy: 0, timer: 0, hp: 1, down: 0, downLeft: 0, revive: true,
    weapon: 'tidebreaker', heat: 0, spread: 0.02, flasks: null, aiming: false, boost: 0,
    vent: null, boss: null, bossHp: 0, cores: [1, 1, 1],
  };
  const vent = { t: 0, a: 0.45, b: 0.62, missed: false, from: 1 };
  let running = false, dur = 1.8, boostT = 0, plated = null, plates = [];
  const off = [
    ctx.events.on('vent:start', (p = {}) => {
      running = true;
      dur = num(p?.duration, p?.dur) ?? 1.8;
      const w = p?.window || p?.clean;
      vent.t = 0; vent.missed = false; vent.from = Math.max(0.35, num(p?.heat) ?? st.heat);
      vent.a = num(w?.[0], w?.a) ?? 0.45; vent.b = num(w?.[1], w?.b) ?? 0.62;
    }),
    ctx.events.on('vent:clean', () => { running = false; boostT = 6; }),
    ctx.events.on('vent:miss', () => { vent.missed = true; dur *= 1.5; }),
  ];

  function read(dt) {
    const { horde: h, player: p, weapons: w, input } = ctx.systems;
    if (h && !h.stub) {
      st.phase = h.phase; st.wave = h.wave; st.remaining = h.remaining ?? 0; st.total = h.total ?? 0; st.alloy = h.alloy;
      st.timer = h.timer ?? 0; st.down = h.phase === 'down' ? h.bleed : 0; st.downLeft = st.down ? h.bleedLeft : 0; st.revive = h.canSelfRevive !== false;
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
    boostT = Math.max(0, boostT - dt);
    st.boost = boostT / 6;

    if (live && 'vent' in live) {
      if (live.vent && !st.vent) vent.from = Math.max(0.35, st.heat);
      if (live.vent) { vent.t = live.vent.t; vent.a = live.vent.a; vent.b = live.vent.b; vent.missed = !!live.vent.missed; }
      st.vent = live.vent ? vent : null;
    } else {
      if (running && (vent.t += dt / dur) >= 1) running = false;
      st.vent = running ? vent : null;
    }
    return st;
  }
  return { st, vent, read, dispose() { off.forEach((f) => f()); } };
}
