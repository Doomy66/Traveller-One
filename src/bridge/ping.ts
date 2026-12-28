import { type GameState } from "../shared/game";
import { fastForwarding } from "../shared/fastforward";
import { soundReady, tone } from "../ui/sound";

if (typeof window !== "undefined") soundReady();

/**
 * The game's first sound (the user's, 23 November 2026): a ping when something on the HUD needs the captain. It
 * plays when a new HUD line is an alert (hudlines.ts HudLine: hull damage, crew hurt, the system all scanned or a corsair base
 * found, a mission's target ship in the system, the annual overhaul 28 days off), or when a fast-forward stops short of where it was going (an
 * encounter, a fight, an ambush), but not when the captain stops it. Two soft sine tones, made here (no sound file; ui/sound.ts, at the volume in Settings).
 */
export function ping(): void {
  for (const [freq, after] of [[1046.5, 0], [1568, 0.1]] as const) tone(freq, freq, 0.7, 0.22, { after, rise: 0.012 });
}

/** Set when the captain stops a fast-forward on the bridge: that stop is expected, so no ping. */
let stoppedByHand = 0;
export const stoppedHere = () => { stoppedByHand = performance.now(); };

/** Whether the change from `prev` to `next` calls for the ping. */
export function pingFor(prev: GameState, next: GameState): boolean {
  const was = new Set(prev.ship.hud ?? []);
  if ((next.ship.hudAlerts ?? []).some((l) => !was.has(l))) return true;
  if (!prev.ship.combat && next.ship.combat && !next.ship.combat.training) return true;
  if (performance.now() - stoppedByHand < 1500) return false;
  // Stopped short: it was running, and what it was running through is still under way.
  const a = fastForwarding(prev), b = fastForwarding(next);
  return (a.trip && !b.trip && !!next.ship.trip) || (a.jump && !b.jump && !!next.ship.jump)
    || (a.busy && !b.busy && !!next.ship.busy && next.ship.busy.ffUntil === undefined);
}
