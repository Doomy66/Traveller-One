/**
 * The bridges a ship can have. The game picks one by the ship's size and
 * whether it is a warship; the Settings tab can choose another.
 */
import type { Ship } from "./ship";

export type BridgeId = "cockpit" | "flightDeck" | "panorama" | "command";
export type BridgeChoice = "auto" | BridgeId;

export const BRIDGES: readonly { id: BridgeId; label: string; note: string }[] = [
  { id: "cockpit", label: "Cockpit", note: "cramped and workaday: two seats up front, four behind facing each other" },
  { id: "flightDeck", label: "Flight deck", note: "three desks under a glass canopy" },
  { id: "panorama", label: "Panorama bridge", note: "bright and clean, a separate console for each station before a wide window" },
  { id: "command", label: "Command deck", note: "the captain's chair raised in the middle, stations round the walls" },
];

/** Under this many tons, the cockpit. */
export const COCKPIT_BELOW = 200;
/** From this many tons, the panorama bridge, or the command deck for a warship. */
export const LARGE_FROM = 600;

/** The bridge a ship is built with. */
export function bridgeForShip(s: Pick<Ship, "tons" | "military">): BridgeId {
  if (s.tons < COCKPIT_BELOW) return "cockpit";
  if (s.tons < LARGE_FROM) return "flightDeck";
  return s.military ? "command" : "panorama";
}

/** The bridge to show: the Settings tab's choice, or the ship's own. */
export function bridgeOf(s: Pick<Ship, "tons" | "military">, choice: BridgeChoice): BridgeId {
  return choice === "auto" ? bridgeForShip(s) : choice;
}
