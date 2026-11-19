/**
 * A fight in the game: started, played and kept in the game state (ship.combat),
 * so it carries on after a reload and both windows see it.
 */
import { readShipChoice } from "../ship";
import type { CrewMember } from "../crew";
import type { GameState } from "../game";
import { hullLost } from "../upkeep";
import { act, actions, run, startCombat, type CombatState } from "./engine";
import { PIRATES } from "./pirates";
import { pirateShip, playerShip, type Band } from "./ships";

/** A fight's own dice, from where and when it began. */
function seedOf(g: GameState, extra = 0): number {
  let h = 2166136261;
  for (const ch of `${g.at}|${g.date}|${g.hour.toFixed(3)}|${extra}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Pirates attack: the fight begins with their hail, at Medium range or (two times in five) Long. */
export function startPirates(g: GameState, crew: readonly CrewMember[], extra = 0): GameState {
  const seed = seedOf(g, extra);
  let r = seed || 1;
  const rnd = () => ((r = Math.imul(r ^ (r >>> 15), 2246822519) ^ (r + 0x6d2b79f5)) >>> 0) / 4294967296;
  const choice = readShipChoice();
  const player = playerShip(choice.design, choice.name, crew, { hullLost: hullLost(g), faults: (g.ship.faults ?? []).map((f) => f.kind) });
  const pirate = pirateShip(rnd);
  const range: Band = rnd() < 0.4 ? "long" : "medium";
  // Jumping out needs a plot ready and the ship clear of the jump shadows.
  const clear = !g.ship.trip && (g.ship.loc.mode === "clear" || g.ship.loc.mode === "space");
  const canJump = clear && !!g.ship.plot?.ok && !(g.ship.faults ?? []).some((f) => f.kind === "jdrive");
  const combat = startCombat({ player, pirate, seed, range, canJump });
  return { ...g, ship: { ...g.ship, combat } };
}

/** The player's choice in the fight (an id from combatActions), the pirates' answer, and on until the player is needed. */
export function combatAct(g: GameState, id: string): GameState {
  if (!g.ship.combat) return g;
  return { ...g, ship: { ...g.ship, combat: act(g.ship.combat, id, PIRATES) } };
}

export function combatActions(c: CombatState) { return actions(c); }

/** Bring a saved fight up to the player's next choice (after a reload). */
export function resumeCombat(c: CombatState): CombatState { return run(structuredClone(c), PIRATES); }

/** The fight over and acknowledged: put away (what it did to the ship is applied with the outcome, later). */
export function closeCombat(g: GameState): GameState {
  const { combat: _done, ...ship } = g.ship;
  return { ...g, ship };
}
