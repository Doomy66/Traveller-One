/**
 * What the law makes of piracy (docs/design.md, Ship combat: the law), after the Drinaxian Companion pp68-77,
 * with house rules where it leaves things to the Referee.
 *
 * - An attack on a lawful ship becomes known if she survives to report it, gets a distress call off (her
 *   Comms against our jamming), or other ships see it (traffic within Very Long range). Known, it is ours if our
 *   transponder was on (named); running dark, only our ship's description goes out.
 * - Named: a Warning on the watch lists (D3+3 months): arrest on arriving at a starport unless an Average (8+)
 *   Deception or Diplomat check at DM-6 talks the crew past it, and patrols that meet the ship try to arrest it.
 *   Described: an Advisory (DM+1 for each, at most +4, for 1D months): police checks and searches go harder.
 * - The response (p69): 2D + the port's DM + the attack's circumstances + the Piracy Response Indicator; on 12+,
 *   the Action table (2D + PRI): bounties, agents, and from 10 ships sent to hunt the pirates for months. PRI goes
 *   down 1 every 2D weeks; an attack 6+ parsecs from the last may persuade them the trouble has moved on (p71).
 * - Hunters search near where they were sent: each hour within 3 parsecs of it, a chance of meeting them.
 */
import { addDays, type GameState } from "./game";
import { dayOf } from "./universe";
import { SHIP } from "./ship";

export interface Law {
  /** The Piracy Response Indicator, as of `since` (it drops 1 every 2D weeks from there). */
  pri: number;
  since?: string;
  advisory?: { dm: number; until: string };
  warning?: { until: string; why: string; violence: number };
  /** The latest bounty on "any proven pirate", Cr. */
  bounty?: number;
  /** Ships sent to hunt the pirates: how many tons, until when, and from where they search (hex, and its name). */
  hunters?: { tons: number; until: string; near: string; where: string }[];
  lastAttack?: { at: string; date: string };
  /** The law's own ships we've destroyed or disabled (patrols, hunters): each brings heavier ones (lawShips). */
  beaten?: number;
}

const MONTH = 28;

function rng(...parts: (string | number)[]): () => number {
  let h = 2166136261;
  for (const c of parts.join("|")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
const d6 = (r: () => number) => Math.floor(r() * 6) + 1;
const d3 = (r: () => number) => Math.floor(r() * 3) + 1;

/** The law as it stands on the game's date: PRI run down, lapsed notices and hunters gone. */
export function lawNow(g: GameState): Law {
  const l = g.ship.law;
  if (!l) return { pri: 0 };
  const today = dayOf(g.date);
  let pri = l.pri, since = l.since ?? g.date;
  // PRI drops by 1 every 2D weeks without an attack (p71).
  for (let k = 0; pri > 0; k++) {
    const r = rng(l.since ?? "", k, "pri"), next = addDays(since, (d6(r) + d6(r)) * 7);
    if (dayOf(next) > today) break;
    pri--; since = next;
  }
  const live = (until: string) => dayOf(until) >= today;
  return {
    pri, since,
    ...(l.advisory && live(l.advisory.until) ? { advisory: l.advisory } : {}),
    ...(l.warning && live(l.warning.until) ? { warning: l.warning } : {}),
    ...(l.bounty ? { bounty: l.bounty } : {}),
    ...(l.hunters?.some((h) => live(h.until)) ? { hunters: l.hunters.filter((h) => live(h.until)) } : {}),
    ...(l.lastAttack ? { lastAttack: l.lastAttack } : {}),
    ...(l.beaten ? { beaten: l.beaten } : {}),
  };
}

/**
 * The ships the law sends when its usual ones won't do (house rule): kept back, not in the traffic, and brought
 * in as we beat its patrols and hunters, or as the hunt it sends grows. Null for the usual ships. From the
 * designer's catalogue: escorts and a hired mercenary cruiser first, then frigates and a battle cruiser, last a
 * light cruiser.
 */
export function lawShips(g: GameState): { name: string; weight: number }[] | null {
  const l = lawNow(g), tons = (l.hunters ?? []).reduce((t, h) => t + h.tons, 0);
  const b = l.beaten ?? 0;
  const tier = Math.max(b >= 5 ? 3 : b >= 3 ? 2 : b >= 1 ? 1 : 0, tons >= 3000 ? 2 : tons >= 1000 ? 1 : 0);
  if (tier === 0) return null;
  if (tier === 1) return [{ name: "Gazelle Close Escort", weight: 3 }, { name: "Destroyer Escort", weight: 2 }, { name: "Broadsword Mercenary Cruiser", weight: 1 }];
  if (tier === 2) return [{ name: "Kinunir Battle Cruiser", weight: 2 }, { name: "Musuna Frigate", weight: 2 }, { name: "Destroyer Escort", weight: 1 }];
  return [{ name: "Shibash Light Cruiser", weight: 1 }, { name: "Kinunir Battle Cruiser", weight: 1 }];
}

/** The Advisory DM against the ship at ports (0 to 4): what our attacks earned, and +1 for a design built for piracy (p76). */
export const advisoryDM = (g: GameState) => Math.min(4, (lawNow(g).advisory?.dm ?? 0) + (SHIP.piratical ? 1 : 0));
/** A Warning naming the ship, if one is out. */
export const warningOf = (g: GameState) => lawNow(g).warning;

/** A starport's DM on the Response table (p70). */
export function portDM(cls: string): number {
  return ({ A: 6, B: 4, C: 2, D: 0, E: -2, X: -4 } as Record<string, number>)[cls] ?? 0;
}

/** An attack of ours on a lawful ship, as the law could come to know of it. */
export interface Attack {
  at: string;
  where: string;
  /** The starport class of the system it happened in. */
  port: string;
  victim: string;
  /** Who saw: she survived to report it, got a distress call off, other ships in range (how many). */
  survived: boolean;
  distress: boolean;
  witnesses: number;
  /** Our transponder was on: the ship is named, not just described. */
  named: boolean;
  /** The Circumstance DM (p70): -4 nobody harmed, only cargo taken, up to +4 significant casualties. */
  circumstance: number;
  /** Parsecs from the last attack, if there was one. */
  parsecs?: number;
}

/** An attack reported (or not): the watch lists, the response roll, and what comes of it. Lines for the log. */
export function reportAttack(g: GameState, a: Attack): { g: GameState; lines: string[] } {
  const law = lawNow(g), lines: string[] = [];
  const r = rng(a.at, g.date, g.hour.toFixed(3), a.victim, "law");
  const known = a.survived || a.distress || a.witnesses > 0;
  if (!known) {
    lines.push(`Nobody saw the attack on the ${a.victim}, and no distress call got out: no report reached the authorities.`);
    return { g: { ...g, ship: { ...g.ship, law: { ...law, lastAttack: { at: a.at, date: g.date } } } }, lines };
  }
  const how = [a.survived ? `the ${a.victim} reported it` : "", a.distress ? "her distress call got out" : "", a.witnesses ? `${a.witnesses} other ship${a.witnesses === 1 ? "" : "s"} saw it` : ""].filter(Boolean).join(", ");
  // The watch lists (pp76-77).
  if (a.named) {
    const months = d3(r) + 3, until = addDays(g.date, months * MONTH);
    const violence = Math.max(law.warning?.violence ?? -4, a.circumstance);
    law.warning = { until: law.warning && dayOf(law.warning.until) > dayOf(until) ? law.warning.until : until, why: `the attack on the ${a.victim} at ${a.where}`, violence };
    lines.push(`The attack is known (${how}), and our transponder named us: a Warning on the watch lists, for ${months} months. Ports will try to arrest us; patrols will try to stop us.`);
  } else {
    const dm = Math.min(4, (law.advisory?.dm ?? 0) + 1), months = d6(r), until = addDays(g.date, months * MONTH);
    law.advisory = { dm, until: law.advisory && dayOf(law.advisory.until) > dayOf(until) ? law.advisory.until : until };
    lines.push(`The attack is known (${how}). Running dark, we weren't named, but a ship of our description is on the watch lists: Advisory DM+${dm}, for ${months} month${months === 1 ? "" : "s"}.`);
  }
  // Moving on: an attack far from the last may convince them the trouble has gone elsewhere (p71).
  if (a.parsecs !== undefined && a.parsecs >= 6 && law.pri > 0 && d6(r) + d6(r) + a.parsecs >= 12) {
    const drop = Math.min(law.pri, d3(r));
    law.pri -= drop;
    lines.push(`Far from our last attack: the authorities think the trouble has moved on (PRI −${drop}).`);
  }
  // The response (pp69-70).
  const dice = d6(r) + d6(r), total = dice + portDM(a.port) + a.circumstance + law.pri;
  law.lastAttack = { at: a.at, date: g.date };
  law.since = g.date;
  if (total < 12) {
    lines.push(`No response: the authorities let it pass (2D ${dice} + port ${portDM(a.port)} + circumstances ${a.circumstance} + PRI ${law.pri} = ${total}; 12+ provokes one).`);
    return { g: { ...g, ship: { ...g.ship, law } }, lines };
  }
  const act = d6(r) + d6(r) + law.pri;
  const hunt = (tons: number, months: number) => {
    law.hunters = [...(law.hunters ?? []), { tons, until: addDays(g.date, months * MONTH), near: a.at, where: a.where }];
  };
  let what: string;
  if (act <= 3) { law.pri += 1; what = "a statement of condemnation, nothing more"; }
  else if (act <= 5) { law.pri += 1; law.bounty = (d6(r) + d6(r)) * 2_000; what = `a bounty of Cr${law.bounty.toLocaleString()} on any proven pirate`; }
  else if (act <= 7) { law.pri += 1; law.bounty = (d6(r) + d6(r)) * 5_000; what = `a bounty of Cr${law.bounty.toLocaleString()} on any proven pirate`; }
  else if (act <= 9) {
    law.pri += d3(r);
    law.advisory = { dm: Math.min(4, (law.advisory?.dm ?? 0) + 1), until: addDays(g.date, d6(r) * MONTH) };
    what = "loud condemnation, and agents sent to the nearby worlds asking questions (the Advisory goes up by one)";
  }
  else if (act <= 11) { law.pri += d3(r); const m = d6(r) + d6(r); hunt(400, m); what = `a patrol corvette sent to hunt the pirates for ${m} months`; }
  else {
    const per = act <= 13 ? 100 : act <= 15 ? 200 : 500, tons = (d6(r) + d6(r)) * per, m = d6(r) + d6(r) + d6(r) + d6(r);
    law.pri += act >= 16 ? d6(r) : d3(r);
    hunt(tons, m);
    what = `${tons.toLocaleString()} tons of warships assigned to hunt the pirates for ${m} months`;
  }
  lines.push(`A response (${total} on the Response table): ${what}. PRI is now ${law.pri}.`);
  return { g: { ...g, ship: { ...g.ship, law } }, lines };
}

/** Hunters searching near here (within 3 parsecs of where they were sent): their tons, or 0. */
export function huntersNear(g: GameState, parsecsTo: (hex: string) => number): number {
  return (lawNow(g).hunters ?? []).filter((h) => parsecsTo(h.near) <= 3).reduce((t, h) => t + h.tons, 0);
}

/** The watch lists, said briefly (for Piloting and Admin), or null if the ship is on none. */
export function watchText(g: GameState): string | null {
  const l = lawNow(g), parts: string[] = [];
  if (l.warning) parts.push(`Warning, until ${l.warning.until}, for ${l.warning.why}`);
  if (l.advisory) parts.push(`Advisory DM+${l.advisory.dm}, until ${l.advisory.until}`);
  if (SHIP.piratical) parts.push(`a standing Advisory, DM+1: the ship is ${SHIP.piratical}`);
  if (l.hunters?.length) parts.push(`hunters out: ${l.hunters.map((h) => `${h.tons.toLocaleString()} t near ${h.where} until ${h.until}`).join("; ")}`);
  if (l.pri) parts.push(`PRI ${l.pri}`);
  return parts.length ? parts.join(" · ") : null;
}
