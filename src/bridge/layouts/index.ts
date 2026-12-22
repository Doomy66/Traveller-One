import type { BridgeId } from "../../shared/bridges";
import type { BridgeLayout } from "../layout";
import { COCKPIT } from "./cockpit";
import { FLIGHT_DECK } from "./flightdeck";
import { PANORAMA } from "./panorama";
import { COMMAND } from "./command";
import { BATTLE } from "./battle";
import { EXPLORER } from "./explorer";

/** Every bridge, by id. */
export const LAYOUTS: Record<BridgeId, BridgeLayout> = {
  cockpit: COCKPIT,
  flightDeck: FLIGHT_DECK,
  panorama: PANORAMA,
  command: COMMAND,
  battle: BATTLE,
  explorer: EXPLORER,
};
