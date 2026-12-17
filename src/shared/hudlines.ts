/**
 * The notice on the bridge HUD: what has just happened, and which lines of it alert the captain.
 */
import { plural } from "./text";
import type { GameState } from "./game";

/**
 * A line for the HUD, or one the captain should hear of: the bridge pings for it (bridge/ping.ts). Hull points lost,
 * crew hurt or killed, every body in the system scanned or a corsair base found, a mission's target in the system, the
 * annual overhaul soon due.
 */
export type HudLine = string | { alert: string };

/** A mission's line, and a rumour's: the bridge colours them (`kindOfLine`). */
export const missionLine = (text: string): string => `Mission: ${text}`;
export const rumourLine = (where: string, text: string): string => `Rumour (${where}): ${text}`;
export const kindOfLine = (l: string): "mission" | "rumour" | null => (/^Mission\b/.test(l) ? "mission" : /^Rumour\b/.test(l) ? "rumour" : null);

/** A line that is an alert where `when` holds. */
export const alertIf = (when: unknown, line: string): HudLine => (when ? { alert: line } : line);

const textOf = (l: HudLine): string => (typeof l === "string" ? l : l.alert);

/** Lines as the HUD shows them: without the date the log puts first. */
const hudLine = (l: string) => l.replace(/^\d{3}-\d{4} /, "");

/** "3 hull points lost", or "of damage": how every line words a loss, so that the HUD can find it (HULL_LOSS, below). */
export const hullLoss = (n: number, how: "lost" | "of damage" = "lost"): string => `${plural(n, "hull point")} ${how}`;

/** Hull points lost, as hullLoss words it, or a fight's line does ("cost 10 hull points"): the HUD shows them in red. */
export const HULL_LOSS = /\d+ hull points? (?:lost|of damage)|(?<=cost )\d+ hull points?/g;

/**
 * Put outcomes that rest on the crew's skill on the bridge HUD (ship.hud): added to what is there, or, with `fresh`,
 * in place of it (a new action is done: the last one's outcomes go). They stay until the next action is done or the
 * HUD's notice is dismissed.
 */
export function withHud(g: GameState, lines: readonly HudLine[], fresh = false): GameState {
  const was = fresh ? [] : g.ship.hud ?? [];
  const next = [...was, ...lines.map((l) => hudLine(textOf(l))).filter((l) => l && !was.includes(hudLine(l)))].slice(-12);
  const { hudAlerts = [], ...ship } = g.ship;
  if (!next.length) { if (!g.ship.hud) return g; const { hud: _h, ...bare } = ship; return { ...g, ship: bare }; }
  const alerts = [...hudAlerts, ...lines.filter((l) => typeof l !== "string").map((l) => hudLine(textOf(l)))].filter((l) => next.includes(l));
  return { ...g, ship: { ...ship, hud: next, ...(alerts.length ? { hudAlerts: [...new Set(alerts)] } : {}) } };
}
