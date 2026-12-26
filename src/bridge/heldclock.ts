/**
 * The time outside, for what moves there by the clock on the wall and not by the game's: it stands still while the
 * game's clock is held, so nothing goes on moving that the HUD says has stopped.
 */
let held = false, lost = 0, since = 0;

/** The game's clock held, or running again. */
export function holdOutside(on: boolean): void {
  if (on === held) return;
  held = on;
  if (on) since = performance.now(); else lost += performance.now() - since;
}
export const outsideHeld = (): boolean => held;
/** Milliseconds, less all the time spent held. */
export const outsideMs = (): number => (held ? since : performance.now()) - lost;
