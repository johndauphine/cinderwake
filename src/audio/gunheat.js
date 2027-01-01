/**
 * The sound of the player's gun cooling: louvres, steam for as long as the vent is open, the settle at cold, the
 * lock at full heat and a faint sizzle while heat is banked. Never part of the shot itself.
 *   play(name, options)   now() in audio seconds   weapons() the system, for hud { vent, heat, banked }   body() a position
 */
const LOST = 0.25;    // s without hud.vent before an open vent counts as abandoned, for example by a weapon swap
const QUIET = 0.5;    // s after a shot before banked heat may be heard

/** Steam pressure follows heat: weaker and lower as the gun cools, never quite silent while the vent is open. */
const pressure = (heat) => 0.15 + 0.85 * heat ** 0.8;

export function createGunHeat({ play, now, weapons, body }) {
  const at = { x: 0, y: 0, z: 0 }, offset = { x: 0, y: 1.3, z: 0 };
  let open = false, openedAt = 0, firedAt = -9, opening = null, steam = null, sizzle = null;

  /** Keeps the sound at the gun while the player walks. */
  function carry(pos) {
    const b = body();
    if (pos) for (const k of ['x', 'y', 'z']) { at[k] = pos[k]; if (b) offset[k] = pos[k] - b[k]; }
    else if (b) for (const k of ['x', 'y', 'z']) at[k] = b[k] + offset[k];
  }
  const hush = (fade) => { sizzle?.stop(fade); sizzle = null; };
  const shutOff = (fade) => { steam?.stop(fade); steam = null; };

  function blow(heat, time) {
    steam?.level(pressure(heat), time);
    steam?.rate(0.86 + 0.2 * heat, time);
  }

  const api = {
    start(p) {
      carry(p?.pos);
      hush(0.05);
      shutOff(0.05);
      open = true;
      openedAt = now();
      opening = play('vent_open', { follow: at });
      steam = play('vent_steam', { follow: at, swell: 0.05 });
      blow(p?.heat ?? 1, 0.015);
    },
    end(p) {
      if (!open) return;
      open = false;
      carry(p?.pos);
      shutOff(0.08);
      // A tap shuts the vent before it has finished opening.
      if (now() - openedAt < 0.3) opening?.stop(0.05);
      play('vent_close', { follow: at });
    },
    cold(p) {
      carry(p?.pos);
      shutOff(0.12);
      play('vent_cold', { follow: at });
    },
    /** Held back a moment, so the latch is heard after the shot that caused it. */
    locked(p) { carry(p?.pos); play('overheat', { follow: at, delay: 0.1 }); },
    fired() { firedAt = now(); hush(0.03); },

    update() {
      const hud = weapons()?.hud, banked = hud?.banked ?? 0;
      if (open || sizzle || banked) carry();
      if (open) {
        if (hud && !hud.vent && now() - openedAt > LOST) api.end();
        else if (hud) blow(hud.heat, 0.04);
        return;
      }
      if (banked < 0.02 || now() - firedAt < QUIET) { hush(0.15); return; }
      sizzle ??= play('heat_sizzle', { follow: at, swell: 0.6 });
      sizzle?.level(0.3 + 0.7 * banked, 0.2);
    },
  };
  return api;
}
