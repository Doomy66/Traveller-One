/** Our ship as she'd fight now. */
import type { CrewMember } from "../crew";
import type { GameState } from "../game";
import { readShipChoice } from "../ship";
import { runningSoftware } from "../software";
import { hullLost, unpowered } from "../upkeep";
import { playerShip, type CombatShip } from "./ships";

/** Our ship with her damage, her faults, the crew at their posts and the programs running. */
export function ourShip(g: GameState, crew: readonly CrewMember[]): CombatShip {
  const choice = readShipChoice();
  const ship = playerShip(choice.design, choice.name, crew, { hullLost: hullLost(g), faults: g.ship.faults ?? [], software: runningSoftware(g) });
  ship.fuelTons = g.ship.fuel;
  return unpowered(g) === "fuel" ? { ...ship, dry: true } : ship;
}
