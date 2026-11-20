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
 * - The ship's name as a pirate (the Drinaxian Companion pp69-70, house rules on how it is earned): every attack that
 *   becomes known moves it towards that attack's Circumstance DM (0.6 of the old and 0.4 of the new), and it drifts
 *   back towards nothing by a point every 90 days; it takes two known attacks to make one. One name for every authority: word of a ship travels. It is the
 *   Circumstance table's DM on the response to each attack: −1 to −4 as "good guys" (from −1 down), +2 for a
 *   reputation for violence (from +2), +4 for an extremely bad one (from +3.5). Merchants called on to heave to
 *   weigh it too (house rule): a lenient name makes yielding the safer course, DM+1 or +2; a violent one makes
 *   running it, DM−2.
 * - Each authority keeps its own (house rule): the Imperium, the Sword Worlds, the Darrians, the Zhodani, other
 *   polities by their allegiance, and each independent or client world on its own. A crime is theirs whose space it
 *   was committed in, whoever the victim; their watch lists, PRI, bounties, hunters and warships act only in their
 *   own space. Raid in the Sword Worlds and the Imperium has nothing against us.
 */
import { addDays, type GameState } from "./game";
import { dayOf, type Universe, type World } from "./universe";
import { SHIP } from "./ship";

/** Whose law it is: an authority's key (in ShipState.laws) and what it's called. */
export interface Authority { id: string; name: string }

/** The great powers, by the start of their allegiance codes ("ImDd", "SwCf", "DaCf", "ZhCo" and so on). */
export const POWERS: [string, string][] = [["Im", "the Imperium"], ["Sw", "the Sword Worlds"], ["Da", "the Darrian Confederation"], ["Zh", "the Zhodani Consulate"]];

/** Whose law holds at a world: a great power, another polity by its allegiance, or an independent world its own. */
export function authorityOf(w: World, u?: Universe): Authority {
  const a = w.allegiance ?? "";
  for (const [p, name] of POWERS) if (a.startsWith(p)) return { id: p, name };
  // Non-aligned, client states and the unclaimed: each world answers for itself.
  if (!a || /^(Na|Cs|--|XX)/.test(a)) return { id: `@${w.at}`, name: w.name };
  return { id: a, name: u?.allegianceNames.get(a) ?? a };
}

/** The ship's name as a pirate now, after drifting back towards nothing a point every 90 days. */
export function nameNow(g: GameState): number {
  const n = g.ship.pirateName;
  if (!n) return 0;
  const drift = Math.max(0, dayOf(g.date) - dayOf(n.date)) / 90;
  return Math.sign(n.value) * Math.max(0, Math.abs(n.value) - drift);
}

/** The Circumstance table's DM for it (p70): −1 to −4 as "good guys", +2 for violence, +4 extremely bad. */
export function nameDM(g: GameState): number {
  if ((g.ship.pirateName?.count ?? 0) < 2) return 0;
  const v = nameNow(g);
  return v <= -1 ? -Math.min(4, Math.floor(-v)) : v >= 3.5 ? 4 : v >= 2 ? 2 : 0;
}

/** Words for it. */
export function nameText(g: GameState): string {
  const dm = nameDM(g);
  return dm <= -4 ? "hero-outlaws" : dm <= -2 ? "gentlemen of fortune" : dm === -1 ? "decent robbers" : dm >= 4 ? "butchers" : dm >= 2 ? "violent" : "no name to speak of";
}

/** The DM a merchant called on to heave to takes from it (house rule): a lenient name +1 or +2, a violent one −2. */
export function nameYieldDM(g: GameState): number {
  const dm = nameDM(g);
  return dm < 0 ? Math.min(2, -dm) : dm > 0 ? -2 : 0;
}

/** The ship's record with one authority, as stored (old saves kept a single record: see migrateLaw). */
const stored = (g: GameState, id: string): Law | undefined => g.ship.laws?.[id];

/** The ship's record with one authority replaced. */
export function withLaw(g: GameState, auth: Authority, law: Law): GameState {
  return { ...g, ship: { ...g.ship, laws: { ...(g.ship.laws ?? {}), [auth.id]: { ...law, name: auth.name } } } };
}

/**
 * An old save's single record of the law: it goes to the authority where it began (the last attack, else where
 * hunters were sent, else here).
 */
export function migrateLaw(g: GameState, u: Universe): GameState {
  const old = g.ship.law;
  if (!old) return g;
  const at = old.lastAttack?.at ?? old.hunters?.[0]?.near ?? g.at, w = u.byHex.get(at) ?? u.byHex.get(g.at);
  const { law: _gone, ...ship } = g.ship;
  void _gone;
  const moved = { ...g, ship };
  return w ? withLaw(moved, authorityOf(w, u), { ...old, ...(stored(moved, authorityOf(w, u).id) ?? {}) }) : moved;
}

export interface Law {
  /** Whose law (the authority's name, kept for the watch lists' text). */
  name?: string;
  /** The Piracy Response Indicator, as of `since` (it drops 1 every 2D weeks from there). */
  pri: number;
  since?: string;
  advisory?: { dm: number; until: string };
  warning?: { until: string; why: string; violence: number; /** For an attack a letter of marque covered (marque.ts). */ marque?: boolean };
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

/** One authority's law as it stands on the game's date: PRI run down, lapsed notices and hunters gone. */
export function lawNow(g: GameState, auth: Authority | string): Law {
  const l = stored(g, typeof auth === "string" ? auth : auth.id);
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
    pri, since, ...(l.name ? { name: l.name } : {}),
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
export function lawShips(g: GameState, w: World): { name: string; weight: number }[] | null {
  const l = lawNow(g, authorityOf(w)), tons = (l.hunters ?? []).reduce((t, h) => t + h.tons, 0);
  const b = l.beaten ?? 0;
  const tier = Math.max(b >= 5 ? 3 : b >= 3 ? 2 : b >= 1 ? 1 : 0, tons >= 3000 ? 2 : tons >= 1000 ? 1 : 0);
  return tier === 0 ? null : LAW_TIERS[tier - 1]!;
}

/** The heavier ships by tier (lawShips): one, three and five of the law's ships beaten (or the hunters' tonnage). */
export const LAW_TIERS: readonly { name: string; weight: number }[][] = [
  [{ name: "Gazelle Close Escort", weight: 3 }, { name: "Destroyer Escort", weight: 2 }, { name: "Broadsword Mercenary Cruiser", weight: 1 }],
  [{ name: "Kinunir Battle Cruiser", weight: 2 }, { name: "Musuna Frigate", weight: 2 }, { name: "Destroyer Escort", weight: 1 }],
  [{ name: "Shibash Light Cruiser", weight: 1 }, { name: "Kinunir Battle Cruiser", weight: 1 }],
];

/** The Advisory DM against the ship at a world's ports (0 to 4): what our attacks there earned, and +1 for a design built for piracy (p76). */
export const advisoryDM = (g: GameState, w: World) => Math.min(4, (lawNow(g, authorityOf(w)).advisory?.dm ?? 0) + (SHIP.piratical ? 1 : 0));
/** A Warning naming the ship from the authority at a world, if one is out. */
export const warningOf = (g: GameState, w: World) => lawNow(g, authorityOf(w)).warning;

/** A starport's DM on the Response table (p70). */
export function portDM(cls: string): number {
  return ({ A: 6, B: 4, C: 2, D: 0, E: -2, X: -4 } as Record<string, number>)[cls] ?? 0;
}

/** An attack of ours on a lawful ship, as the law could come to know of it. */
export interface Attack {
  /** Whose space it happened in: theirs is the report, the watch lists and the response. */
  auth: Authority;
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
  /** A letter of marque covered it (marque.ts): the Warning says so, for the court. */
  marque?: boolean;
  /** Parsecs from the last attack, if there was one. */
  parsecs?: number;
}

/** An attack reported (or not) to the authority whose space it was in: the watch lists, the response roll, and what comes of it. Lines for the log. */
export function reportAttack(g: GameState, a: Attack): { g: GameState; lines: string[] } {
  const law = lawNow(g, a.auth), lines: string[] = [], their = possessive(a.auth.name), who = cap(their);
  const r = rng(a.at, g.date, g.hour.toFixed(3), a.victim, "law");
  const known = a.survived || a.distress || a.witnesses > 0;
  if (!known) {
    lines.push(`Nobody saw the attack on the ${a.victim}, and no distress call got out: no report reached ${their} authorities.`);
    return { g: withLaw(g, a.auth, { ...law, lastAttack: { at: a.at, date: g.date } }), lines };
  }
  const how = [a.survived ? `the ${a.victim} reported it` : "", a.distress ? "her distress call got out" : "", a.witnesses ? `${a.witnesses} other ship${a.witnesses === 1 ? "" : "s"} saw it` : ""].filter(Boolean).join(", ");
  // The watch lists (pp76-77).
  if (a.named) {
    const months = d3(r) + 3, until = addDays(g.date, months * MONTH);
    const violence = Math.max(law.warning?.violence ?? -4, a.circumstance);
    law.warning = { until: law.warning && dayOf(law.warning.until) > dayOf(until) ? law.warning.until : until, why: `the attack on the ${a.victim} at ${a.where}`, violence,
      ...((a.marque && (law.warning?.marque ?? true)) ? { marque: true } : {}) };
    lines.push(`The attack is known (${how}), and our transponder named us: a Warning on ${their} watch lists, for ${months} months. Its ports will try to arrest us; its patrols will try to stop us.`);
  } else {
    const dm = Math.min(4, (law.advisory?.dm ?? 0) + 1), months = d6(r), until = addDays(g.date, months * MONTH);
    law.advisory = { dm, until: law.advisory && dayOf(law.advisory.until) > dayOf(until) ? law.advisory.until : until };
    lines.push(`The attack is known (${how}). Running dark, we weren't named, but a ship of our description is on ${their} watch lists: Advisory DM+${dm}, for ${months} month${months === 1 ? "" : "s"}.`);
  }
  // Moving on: an attack far from the last may convince them the trouble has gone elsewhere (p71).
  if (a.parsecs !== undefined && a.parsecs >= 6 && law.pri > 0 && d6(r) + d6(r) + a.parsecs >= 12) {
    const drop = Math.min(law.pri, d3(r));
    law.pri -= drop;
    lines.push(`Far from our last attack: ${their} authorities think the trouble has moved on (PRI −${drop}).`);
  }
  // The response (pp69-70), with the name the ship had made before this attack (the Circumstance table's last rows).
  const name = nameDM(g);
  const dice = d6(r) + d6(r), total = dice + portDM(a.port) + a.circumstance + name + law.pri;
  // The attack, known, moves the ship's name.
  const before = nameText(g), value = Math.max(-4, Math.min(8, nameNow(g) * 0.6 + a.circumstance * 0.4));
  g = { ...g, ship: { ...g.ship, pirateName: { value, date: g.date, count: (g.ship.pirateName?.count ?? 0) + 1 } } };
  if (nameText(g) !== before) lines.push(`Word of the ship gets about: ${nameText(g) === "no name to speak of" ? "she has no name to speak of now" : `her name now is as ${nameText(g)}`} (DM${nameDM(g) >= 0 ? "+" : "−"}${Math.abs(nameDM(g))} on the authorities' response to an attack).`);
  law.lastAttack = { at: a.at, date: g.date };
  law.since = g.date;
  if (total < 12) {
    lines.push(`No response: ${their} authorities let it pass (2D ${dice} + port ${portDM(a.port)} + circumstances ${a.circumstance}${name ? ` + our name ${name}` : ""} + PRI ${law.pri} = ${total}; 12+ provokes one).`);
    return { g: withLaw(g, a.auth, law), lines };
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
  lines.push(`${who} response (${total} on the Response table): ${what}. Its PRI is now ${law.pri}.`);
  return { g: withLaw(g, a.auth, law), lines };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "the Imperium's", "the Sword Worlds'". */
const possessive = (s: string) => (s.endsWith("s") ? `${s}'` : `${s}'s`);

/** Hunters searching near a world (within 3 parsecs of where they were sent), sent by its own authority: their tons, or 0. */
export function huntersNear(g: GameState, w: World, parsecsTo: (hex: string) => number): number {
  return (lawNow(g, authorityOf(w)).hunters ?? []).filter((h) => parsecsTo(h.near) <= 3).reduce((t, h) => t + h.tons, 0);
}

/** One authority's watch lists, said briefly. */
function watchOf(l: Law): string[] {
  const parts: string[] = [];
  if (l.warning) parts.push(`Warning, until ${l.warning.until}, for ${l.warning.why}`);
  if (l.advisory) parts.push(`Advisory DM+${l.advisory.dm}, until ${l.advisory.until}`);
  if (l.hunters?.length) parts.push(`hunters out: ${l.hunters.map((h) => `${h.tons.toLocaleString()} t near ${h.where} until ${h.until}`).join("; ")}`);
  if (l.pri) parts.push(`PRI ${l.pri}`);
  return parts;
}

/** The watch lists of the authority at a world, said briefly, or null if the ship is on none of theirs. */
export function watchText(g: GameState, w: World): string | null {
  const parts = watchOf(lawNow(g, authorityOf(w)));
  if (SHIP.piratical) parts.push(`a standing Advisory, DM+1: the ship is ${SHIP.piratical}`);
  return parts.length ? parts.join(" · ") : null;
}

/** Every other authority whose lists we're on: its name and what it has against us. */
export function watchElsewhere(g: GameState, w: World): { name: string; text: string }[] {
  const here = authorityOf(w).id;
  return Object.keys(g.ship.laws ?? {}).filter((id) => id !== here).map((id) => {
    const l = lawNow(g, id), parts = watchOf(l);
    return parts.length ? { name: l.name ?? id, text: parts.join(" · ") } : null;
  }).filter((x): x is { name: string; text: string } => !!x);
}
