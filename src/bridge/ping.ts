import { fastForwarding, HULL_LOSS, ALL_SCANNED, BASE_FOUND, TARGET_IN, type GameState } from "../shared/game";
import { OVERHAUL_SOON } from "../shared/upkeep";

/**
 * The game's first sound (the user's, 23 November 2026): a ping when something on the HUD needs the captain. It
 * plays when a new HUD line brings hull damage or hurts the crew or says every body in the system is scanned or a corsair base found or a
 * mission's target ship is in the system or the annual overhaul is 28 days off, or when a fast-forward stops short of where it was going (an
 * encounter, a fight, an ambush), but not when the captain stops it. Two soft sine tones, made here (no sound file).
 */
let ctx: AudioContext | null = null;

export function ping(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime;
    for (const [freq, at] of [[1046.5, 0], [1568, 0.1]] as const) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t + at);
      gain.gain.exponentialRampToValueAtTime(0.22, t + at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.7);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + at);
      osc.stop(t + at + 0.75);
    }
  } catch { /* no sound to be had */ }
}

/** Set when the captain stops a fast-forward on the bridge: that stop is expected, so no ping. */
let stoppedByHand = 0;
export const stoppedHere = () => { stoppedByHand = performance.now(); };

/** A HUD line hurting the crew (injury.ts applyWounds): "took 3 damage", "was killed", "was all but killed". */
const CREW_HURT = /\btook \d+ damage\b|\bwas (?:all but )?killed\b/;

/** Whether the change from `prev` to `next` calls for the ping. */
export function pingFor(prev: GameState, next: GameState): boolean {
  const was = new Set(prev.ship.hud ?? []);
  const damage = (next.ship.hud ?? []).some((l) => !was.has(l) && ((HULL_LOSS.lastIndex = 0, HULL_LOSS.test(l)) || CREW_HURT.test(l) || ALL_SCANNED.test(l) || BASE_FOUND.test(l) || TARGET_IN.test(l) || OVERHAUL_SOON.test(l)));
  if (damage) return true;
  if (!prev.ship.combat && next.ship.combat && !next.ship.combat.training) return true;
  if (performance.now() - stoppedByHand < 1500) return false;
  // Stopped short: it was running, and what it was running through is still under way.
  const a = fastForwarding(prev), b = fastForwarding(next);
  return (a.trip && !b.trip && !!next.ship.trip) || (a.jump && !b.jump && !!next.ship.jump)
    || (a.busy && !b.busy && !!next.ship.busy && next.ship.busy.ffUntil === undefined);
}
