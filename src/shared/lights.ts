/**
 * The light over each bridge console: what its station is doing, or that it needs somebody.
 */
import { type StationId } from "./stations";
import { STATIONS_OF } from "./tasks";
import type { GameState } from "./game";
import { BAND_NAME } from "./distance";
import { SHIP } from "./ship";
import { periodsDue } from "./calendar";

/** One console's indicator: how full its LED bar is, and what it means. */
export interface Indicator {
  value: number;
  text: string;
  /** The bar in parts, bottom up, each with its own colour (fuel: refined, then unrefined). */
  parts?: { value: number; colour: "level" | string }[];
}

/** In a fight, the bars read the fight's own damage: hull, guns, critical hits, fuel and cargo lost. */
function combatIndicator(station: string, g: GameState): Indicator | null {
  const c = g.ship.combat;
  if (!c) return null;
  const me = c.ships.player, them = c.ships.pirate;
  const crits = Object.entries(me.crits).filter(([, v]) => (v ?? 0) > 0) as [string, number][];
  switch (station) {
    case "piloting":
      return { value: me.hull / me.hullMax, text: `Hull ${me.hull} of ${me.hullMax}${(me.crits.mdrive ?? 0) > 0 ? ", drive hit" : ""}` };
    case "sensors": {
      const worth = (m: (typeof me.mounts)[number]) => (m.state === "ok" ? 1 : m.state === "damaged" ? 0.5 : 0);
      const armed = me.mounts.filter((m) => m.groups.some((x) => !x.sand));
      const value = armed.length ? armed.reduce((t, m) => t + worth(m), 0) / armed.length : 0;
      return { value, text: c.outcome ? "Fight over" : `Red alert: ${them.name} at ${BAND_NAME[c.range]} range` };
    }
    case "engineering": {
      const worst = crits.reduce((t, [, v]) => t + v, 0);
      return { value: 1 - worst / 8, text: crits.length ? `${crits.length} critical hit${crits.length === 1 ? "" : "s"}, Severity ${worst} in all` : "No critical hits" };
    }
    case "astrogation": {
      const left = g.ship.fuel * (1 - me.fuelLost);
      return { value: left / SHIP.fuelCapacity, text: `Fuel ${Math.round(left)} of ${SHIP.fuelCapacity} t${me.fuelLost > 0 ? `, ${Math.round(me.fuelLost * 100)}% lost` : ""}` };
    }
    case "comms": {
      const tons = (g.ship.hold.reduce((t, l) => t + l.tons, 0) + g.ship.spares) * (1 - me.cargoLost);
      return { value: tons / SHIP.cargoCapacity, text: `Cargo ${Math.round(tons)} of ${SHIP.cargoCapacity} t${me.cargoLost > 0 ? `, ${Math.round(me.cargoLost * 100)}% lost` : ""}` };
    }
    default:
      return null;
  }
}

/**
 * The stations busy with something now, whose crew have no time to chat (the bridge's crew turning to talk, the
 * user's, 29 November 2026): in a fight, all of them; under way, Piloting; a jump being plotted, Astrogation; repairs,
 * refuelling, refining or a jump, Engineering; a scan or a search for a landing site, Sensors; a deal, passengers or
 * freight, or asking round, Broker; customs or the police aboard, Admin.
 */
export function busyStations(g: GameState): Set<StationId> {
  const s = g.ship;
  if (s.combat) return new Set(["astrogation", "piloting", "comms", "sensors", "engineering", "admin"]);
  const busy = new Set<StationId>();
  if (s.trip || s.chase) busy.add("piloting");
  if (s.jump) busy.add("engineering");
  for (const t of s.busy?.tasks ?? []) for (const id of STATIONS_OF[t.kind]) busy.add(id);
  return busy;
}

export function indicatorFor(station: string, g: GameState): Indicator {
  const fight = combatIndicator(station, g);
  if (fight) return fight;
  const s = g.ship;
  switch (station) {
    case "astrogation":
    {
      // Refined at the bottom, unrefined (burnt first) above it in orange.
      const raw = Math.min(s.fuel, s.unrefined ?? 0);
      return { value: s.fuel / SHIP.fuelCapacity, text: `Fuel ${Math.round(s.fuel)} of ${SHIP.fuelCapacity} t${raw > 0.5 ? `, ${Math.round(raw)} t unrefined` : ""}`,
        parts: [{ value: (s.fuel - raw) / SHIP.fuelCapacity, colour: "level" }, { value: raw / SHIP.fuelCapacity, colour: "#ff8a1a" }] };
    }
    case "comms":
    {
      const tons = s.hold.reduce((t, l) => t + l.tons, 0) + s.spares;
      return { value: tons / SHIP.cargoCapacity, text: `Cargo ${tons} of ${SHIP.cargoCapacity} t` };
    }
    case "engineering": {
      // Maintenance: full when paid up and nothing broken; down a quarter for each period skipped or fault.
      const skipped = periodsDue(s.maintDue, g.date);
      const faults = s.faults?.length ?? 0;
      return { value: 1 - 0.25 * (skipped + faults), text: faults ? `${faults} fault${faults === 1 ? "" : "s"}` : skipped ? `Maintenance ${skipped} period${skipped === 1 ? "" : "s"} skipped` : "Maintenance up to date" };
    }
    case "piloting":
      return { value: s.condition, text: `Hull ${Math.round(s.condition * 100)}%` };
    case "sensors":
      return SHIP.armed
        ? { value: s.faults?.some((f) => f.kind === "weapon") ? 0.5 : 1, text: s.faults?.some((f) => f.kind === "weapon") ? "A weapon is faulty" : "Weapons ready" }
        : { value: 0, text: "No weapons" };
    case "admin":
      // Funds: a full bar at Cr200,000 or more in the account.
      return { value: s.credits / 200_000, text: `Credits Cr${s.credits.toLocaleString()}` };
    default:
      return { value: 0, text: "" };
  }
}
