/**
 * The game's real-time clock: the wall clock, except while the game is paused,
 * when it stands still at the moment of pausing. Everything that plays out in
 * real time (trips, jumps, tasks, the idle clock) reads it, so pausing stops
 * them all at once; resuming moves their start times on by the pause
 * (gameclock.ts setPaused), so they carry on where they were.
 *
 * Which moment it stands at comes from the game state (ShipState.pausedAt),
 * kept in step by store.ts whenever a state is read or written, so both windows
 * agree.
 */
let pausedAt: number | null = null;
/** How long this window has stood waiting for the player's dice (rolling.ts) since the game was last kept, ms. */
let held = 0;

/** Now, in ms, as the game's real-time clock has it. */
export function gameNow(): number {
  return pausedAt ?? wallNow();
}

/** The wall clock, less the time spent waiting for dice: what is under way moves on by that as the game is kept (gameclock.ts dropHeld). */
export const wallNow = (): number => Date.now() - held;
export function holdClock(ms: number): void { held += ms; }
/** The time held, which starts again from nothing. */
export function takeHeld(): number { const ms = held; held = 0; return ms; }

/** Set from the game state: the moment it was paused, or null while running. */
export function syncPause(at: number | null | undefined): void {
  pausedAt = at ?? null;
}
