/**
 * What the law makes of piracy (docs/design.md, Ship combat: the law), after the Drinaxian Companion pp68-77,
 * with house rules where it leaves things to the Referee.
 *
 * - An attack on a lawful ship becomes known if she survives to report it, gets a distress call off (her
 *   Comms against our jamming), or other ships see it (traffic within Very Long range, not pirates and not berthed;
 *   a highport's traffic control as one onlooker: fights.ts). Known, it is ours if our
 *   transponder was on (named); or somebody worked out who we were (sensing.ts, combat/distress.ts); else only our ship's description goes out.
 * - Named: a Warning on the watch lists (D3+3 months): arrest on arriving at a starport unless an Average (8+)
 *   Deception or Diplomat check at DM-6 talks the crew past it, and patrols that meet the ship try to arrest it.
 *   Described: an Advisory (DM+1 for each, at most +4, for 1D months): police checks and searches go harder.
 * - The response (p69): 2D + the port's DM + the attack's circumstances + the Piracy Response Indicator; on 12+,
 *   the Action table (2D + PRI): bounties, agents, and from 10 ships sent to hunt the pirates for months. PRI goes
 *   down 1 every 2D weeks; an attack 6+ parsecs from the last may persuade them the trouble has moved on (p71).
 * - Hunters search near where they were sent: each hour within 3 parsecs of it, a chance of meeting them. They are the law to
 *   a ship wanted where they find her (wantedLookup); one known only by an Advisory they inspect (combat/inspect.ts), and
 *   having let her go they leave her be until there is another attack (Law cleared). Those who arrest her go home
 *   (huntHome); the rest go on while any attack is on record (the user's, 17 December 2026).
 * - The PRI goes no higher than PRI_TOP, where every answer on the Action table is already its worst (house rule). At it,
 *   the authority has given up on taking the ship alive: its hunters, once sure of her, open fire without a word and take
 *   no surrender (the user's, 17 December 2026). Its ports and patrols still arrest her.
 * - A world with nobody living on it, in no power's space, has no law of its own (lawless): no court, police or lists.
 * - A court tries an attack by the Law Level of the world it was made at, wherever the crew are caught (crimeScene).
 * - The ship's name as a pirate (the Drinaxian Companion pp69-70, house rules on how it is earned): every attack that
 *   becomes known moves it towards that attack's Circumstance DM, 0.7 of the way for one worse than the name and 0.2 for
 *   one better (the user's, 17 December 2026: a massacre was forgotten for the next polite robbery), and it drifts
 *   back towards nothing by a point every 90 days, each step of it held 90 days once reached, and the log says when it
 *   changes (the user's, 18 December 2026); it takes two known attacks to make one. One name for every authority: word of a ship travels. It is the
 *   Circumstance table's DM on the response to each attack: −1 to −4 as "good guys" (from −1 down), +2 for a
 *   reputation for violence (from +2), +4 for an extremely bad one (from +3.5). Merchants called on to heave to
 *   weigh it too (house rule): a lenient name makes yielding the safer course, DM+1 or +2; a violent one makes
 *   running it, DM−2.
 * - Each authority keeps its own (house rule): the Imperium, the Sword Worlds, the Darrians, the Zhodani, other
 *   polities by name, a part of a power that is no one government (an Aslan clan, a Solomani member state) by itself,
 *   and each independent or client world on its own (polity.ts). A crime is theirs whose space it
 *   was committed in, whoever the victim; their watch lists, PRI, bounties, hunters and warships act only in their
 *   own space. Raid in the Sword Worlds and the Imperium has nothing against us.
 * - Beyond it, the Traveller Companion 2024 (pp143-144): a named attack is also a crime on the Crimes table
 *   (piracySeverity), and the government of the world whose system it was in answers it on the Government Response
 *   table: an extradition request to worlds within 2D parsecs, bounties and agents. A world of another authority
 *   within that reach with an extradition treaty (2D + the two worlds' average Law Level - parsecs apart, +4 within one polity, 8+) arrests
 *   the ship on arrival as if the Warning were its own, for the requesting world's court (extraditionAt).
 * - A starport's own Law Level and security (Companion pp140-141, portLawOf, portSecurityOf): the port police check
 *   ships on the port's Law Level, not the world's, and a port without a security force arrests and searches nobody.
 */
import { tonsOf } from "./trade/cargo";
import { logDate, logged, loggedOn } from "./shiplog";
import { cap, signed, andList, possessive, cr, plural } from "./text";
import { type GameState } from "./game";
import { parsecs as parsecsApart, type Universe, type World } from "./universe";
import { dayOf, addDays, PERIOD_DAYS } from "./calendar";
import { SHIP } from "./ship";
import { rng, dieOf, twoDice } from "./seeded";
import { authorityOf, independent, officialName, powerName, type Authority } from "./polity";

// Whose law holds where (polity.ts), for those who read the law.
export { authorityOf, officialName, powerName, type Authority };

/** Our standing with a service at a level, 1 to 3 (honours.ts): "Friend of the Navy", "Honoured by the Scouts", "Hero to the Navy". */
export const honourTitle = (service: "naval" | "scout", level: number): string => `${["", "Friend of", "Honoured by", "Hero to"][level] ?? ""} the ${service === "naval" ? "Navy" : "Scouts"}`;

/** In no power's space, with nobody living there: there is no law to break, nor anyone to keep it (the user's, 17 December 2026). */
export const lawless = (w: World): boolean => !w.profile.population && independent(authorityOf(w).id);

/** Whose law holds at a world, for its page: "none" where nobody lives and no power claims it (lawless). */
export const authorityText = (w: World): string =>
  (lawless(w) ? "none: nobody lives here, and no power claims it" : authorityOf(w).name.replace(/^the /, "The "));

/** The most the PRI comes to, and where an authority's hunters stop taking prisoners (the user's, 17 December 2026). */
export const PRI_TOP = 14;
/** Near enough to it that one more attack may do it, and so worth a warning: an Action roll of 16+ adds 1D (the user's, 18 December 2026). */
const PRI_NEAR = PRI_TOP - 6;
/** Whether an authority's hunters shoot on sight, and take no surrender. */
export const noQuarter = (l: Pick<Law, "pri">): boolean => l.pri >= PRI_TOP;
/** What a PRI near the top, or at it, means for us: for the log and the Law page. "" below that. */
export const quarterText = (l: Pick<Law, "pri">): string => noQuarter(l)
  ? `Its hunters have given up on taking us alive: once they know us they open fire without a word, and they take no surrender until the PRI is under ${PRI_TOP}. Its ports would still only arrest us.`
  : l.pri >= PRI_NEAR ? `One more attack could take its PRI to ${PRI_TOP}, where its hunters stop taking prisoners and open fire on sight.` : "";

/** Days a step of the name holds once reached, and days the name takes to fade a point after (the user's, 18 December 2026). */
const NAME_DAYS = 90;
/** Where the name's DM steps (nameDM), by its size: below nothing at 4, 3, 2 and 1; above it at 3.5 and 2. */
const NAME_STEPS = { below: [4, 3, 2, 1], above: [3.5, 2] };

/**
 * The ship's name as a pirate now: each step held NAME_DAYS once reached, then drifting back towards nothing a point
 * every NAME_DAYS until the next step down, held as long again (the user's, 18 December 2026: "decent robbers" at −1.08
 * lasted seven days).
 */
export function nameNow(g: GameState): number {
  const n = g.ship.pirateName;
  if (!n) return 0;
  const steps = n.value < 0 ? NAME_STEPS.below : NAME_STEPS.above;
  let size = Math.abs(n.value), days = Math.max(0, dayOf(g.date) - dayOf(n.date));
  while (size > 0 && days > NAME_DAYS) {
    days -= NAME_DAYS;
    // Down to the foot of this step; just past it, the next step down is reached.
    const foot = steps.find((s) => s <= size) ?? 0, takes = (size - foot) * NAME_DAYS;
    if (days < takes) return Math.sign(n.value) * (size - days / NAME_DAYS);
    days -= takes;
    size = Math.max(0, foot - 1e-9);
  }
  return Math.sign(n.value) * size;
}

/** The Circumstance table's DM for a name's value (p70): −1 to −4 as "good guys", +2 for violence, +4 extremely bad. Two known attacks make a name. */
const dmOfName = (v: number, count = 0): number => (count < 2 ? 0 : v <= -1 ? -Math.min(4, Math.floor(-v)) : v >= 3.5 ? 4 : v >= 2 ? 2 : 0);

/** The Circumstance table's DM for the ship's name now. */
export const nameDM = (g: GameState): number => dmOfName(nameNow(g), g.ship.pirateName?.count);

/** An attack counts towards the next ones within so many parsecs of it, for so many weeks, at most so much (raidsNear). */
export const RAID_PC = 3, RAID_WEEKS = 26, RAID_TOP = 3;
/**
 * Our attacks on ships in this power's space round a system lately, at most RAID_TOP: on the Response table its PRI there counts
 * as no less (house rule, the user's, 29 December 2026: a pirate robbed fifteen ships in a few systems, nobody hurt, and hardly
 * a hunter came). Every one counts, reported or not: ships that come in empty, or not at all, are missed. As far as its
 * hunters look, and it goes with the crew as the PRI does. Not on top of the PRI: two robberies a month for a year took it to
 * 14, and 20,000 t of warships, every time; this brings about four hunts, where there was hardly one.
 */
export const raidsNear = (g: GameState, auth: Authority | string, w: World, u: Universe): number =>
  Math.min(RAID_TOP, (lawNow(g, auth).raids ?? []).filter((r) => { const x = u.byHex.get(r.at); return !!x && parsecsApart(x, w) <= RAID_PC; }).length);

/** Words for it. */
export function nameText(g: GameState): string {
  const dm = nameDM(g);
  // One name to a DM (the user's pick 24.2b, 15 December 2026: "gentlemen of fortune" was DM-2 and DM-3).
  return dm <= -4 ? "hero-outlaws" : dm === -3 ? "honest freebooters" : dm === -2 ? "gentlemen of fortune" : dm === -1 ? "decent robbers" : dm >= 4 ? "butchers" : dm >= 2 ? "violent" : "no name to speak of";
}

/** The log's line for the name as it is now, after an attack (`gets about`) or with time (`fades`). */
const nameNews = (g: GameState, how: "gets about" | "fades"): string =>
  `Word of the ship ${how}: ${nameDM(g) ? `her name now is as ${nameText(g)}` : "she has no name to speak of now"} (DM${signed(nameDM(g))} on the authorities' response to an attack).`;

/** The name as last told in the log (nameNews): stored, or for a name from before that was kept, as it was made. */
const nameTold = (n: NonNullable<GameState["ship"]["pirateName"]>): number => n.told ?? dmOfName(n.value, n.count);

/** The DM a merchant called on to heave to takes from it (house rule): a lenient name +1 or +2, a violent one −2. */
export function nameYieldDM(g: GameState): number {
  const dm = nameDM(g);
  return dm < 0 ? Math.min(2, -dm) : dm > 0 ? -2 : 0;
}

/**
 * What of an authority's law follows the crew (the user's, 15 December 2026): its PRI, the date it counts down from, and the
 * last attack; and a world's extradition request, with its bounty on the crew and the agents sent (the user's, 16 December
 * 2026: trading the ship in wiped them).
 */
export interface CrewPri { name?: string; pri: number; since?: string; lastAttack?: { at: string; date: string }; raids?: Law["raids"]; wanted?: Law["wanted"] }
/** What of it stays with the ship (fleet.ts VESSEL_KEYS): everything else. */
export type ShipLaw = Omit<Law, "pri" | "since" | "lastAttack" | "raids" | "wanted">;

/** One authority's law as stored, the ship's record and the crew's PRI joined (old saves kept a single record: see migrateLaw). */
export const stored = (g: GameState, id: string): Law | undefined => {
  const l = g.ship.laws?.[id], c = g.ship.pri?.[id];
  if (!l && !c) return undefined;
  const name = l?.name ?? c?.name;
  return { ...(l ?? {}), pri: c?.pri ?? 0, ...(c?.since ? { since: c.since } : {}), ...(c?.lastAttack ? { lastAttack: c.lastAttack } : {}), ...(c?.raids ? { raids: c.raids } : {}), ...(c?.wanted ? { wanted: c.wanted } : {}), ...(name ? { name } : {}) };
};

/** The extradition requests out for the crew, with the bounties on them, which follow them to another ship: said when they change ships. "" if none. */
export function followsCrew(g: GameState, ship: string): string {
  const out = lawIds(g).flatMap((id) => { const w = lawNow(g, id).wanted; return w ? [`${possessive(w.where)} extradition request${w.bounty ? `, with its ${cr(w.bounty)} bounty,` : ""}`] : []; });
  return out.length ? `${andList(out)} follow${out.length === 1 ? "s" : ""} the crew to another ship. Anything else the law has on the ${ship} stays with her.` : "";
}

/** Every authority with anything on us: on the ship's record or in the crew's PRI. */
export const lawIds = (g: GameState): string[] => [...new Set([...Object.keys(g.ship.laws ?? {}), ...Object.keys(g.ship.pri ?? {})])];

/** One authority's law replaced: the PRI, its dates and the extradition request to the crew's record, the rest to the ship's. */
export function withLaw(g: GameState, auth: Authority | string, law: Law): GameState {
  const id = typeof auth === "string" ? auth : auth.id, name = typeof auth === "string" ? law.name : auth.name;
  const { pri, since, lastAttack, raids, wanted, name: _n, ...rest } = law;
  const laws = { ...(g.ship.laws ?? {}) }, crew = { ...(g.ship.pri ?? {}) };
  if (Object.keys(rest).length) laws[id] = { ...rest, ...(name ? { name } : {}) }; else delete laws[id];
  if (pri > 0 || lastAttack || raids?.length || wanted) crew[id] = { pri, ...(since ? { since } : {}), ...(lastAttack ? { lastAttack } : {}), ...(raids?.length ? { raids } : {}), ...(wanted ? { wanted } : {}), ...(name ? { name } : {}) }; else delete crew[id];
  return { ...g, ship: { ...g.ship, laws, pri: crew } };
}

export interface Law {
  /** Whose law (the authority's name, kept for the watch lists' text). */
  name?: string;
  /** The Piracy Response Indicator, as of `since` (it drops 1 every 2D weeks from there). */
  pri: number;
  since?: string;
  advisory?: { dm: number; until: string };
  /**
   * The Warning: worked out from the named attacks on the record (warningFrom), the latest of them named, running to
   * the last one's end. `id` is that attack's (Offence id); records from before attacks had ids have none.
   */
  warning?: { until: string; why: string; violence: number; /** For an attack a letter of marque covered (marque.ts), and whose letter. */ marque?: boolean; marqueBy?: string; id?: string };
  /** The latest bounty on "any proven pirate", Cr. */
  bounty?: number;
  /** Ships sent to hunt the pirates: how many tons, until when, and from where they search (hex, and its name). */
  hunters?: { tons: number; until: string; near: string; where: string }[];
  lastAttack?: { at: string; date: string };
  /** Our attacks on ships in its space these RAID_WEEKS, reported or not: where and when (raidsNear). */
  raids?: { at: string; date: string }[];
  /** The law's own ships we've destroyed or disabled (patrols, hunters): each brings heavier ones (lawShips). */
  beaten?: number;
  /** When the last of them was beaten, or the count last fell (beatenNow): it falls 1 every 2D months from there. */
  beatenOn?: string;
  /**
   * The world government's answer to a named attack (Companion p144, worldResponse): the world (hex, name, Law
   * Level), how far its extradition request reaches (parsecs), any bounty on the crew and agents sent, and until when
   * (the end of the Warning it was raised with). `attacks`: the attacks it was raised for (the user's, 15 December 2026):
   * an arrest on it tries one of those, and it lapses once all are tried. Kept here as well as on the ship's record
   * (`offences`), since it goes with the crew to another ship. One from before has none, and stands on the Warning.
   */
  wanted?: ExtraditionRequest & { attacks?: (Offence & { /** What was asked for this attack alone. */ request?: ExtraditionRequest })[] };
  /**
   * The attacks on record (named or described), each until its notice lapses, and the mission it was part of if any
   * (missionplay.ts): a pardon wipes the record only when every attack on it was the mission's (docs/missions.md).
   */
  offences?: Offence[];
  /** Its hunters have inspected us and let us go (combat/inspect.ts): they leave us be until another attack. */
  cleared?: boolean;
  /** Pardons given (missionplay.ts): when, by whose mission. */
  pardons?: { date: string; who: string; wiped: string[] }[];
}

/** What a world's government asks for the crew (Law wanted). */
export interface ExtraditionRequest { at: string; where: string; level: number; parsecs: number; bounty?: number; agents?: number; taskForce?: boolean; until: string }

/** An attack on the record with one authority. */
/** A crime done on foot (sitejobs.ts), and what a court calls each: not piracy, which is done to ships. */
export type FootCrime = "theft" | "raid" | "murder" | "sabotage" | "jailbreak" | "poaching";
/** The deed itself, as it is told; anything done with the ship is an attack. */
const DEED: Record<FootCrime, string> = { theft: "break-in", raid: "raid", murder: "killing", sabotage: "sabotage", jailbreak: "breakout", poaching: "poaching" };
export const CRIME_NAME: Record<FootCrime, string> = { theft: "robbery", raid: "an armed raid", murder: "murder", sabotage: "sabotage", jailbreak: "breaking a prisoner out", poaching: "poaching" };
export interface Offence {
  /** Done on foot: which crime. None for an attack on a ship, or on a record from before it was kept. */
  crime?: FootCrime;
  /** Which attack it is (attackId): what a court tries and settles, so the words can change. Old records have none. */
  id?: string;
  why: string;
  until: string;
  mission?: string;
  /** Named by our transponder: on the Warning, not an Advisory. */
  named?: boolean;
  /** Its Circumstance DM (p70), for the court (worstOnRecord). */
  circumstance?: number;
  /** Nobody to say it was us: none of her crew left to testify, and nobody who made us out (unproven). */
  noTestimony?: boolean;
  /** The world whose system it was in, and its Law Level, for the court (crimeScene). Old records have neither. */
  where?: string;
  level?: number;
  /** The fight's own number, for what was taken in it (trade/cargo.ts raid). */
  fight?: number;
  /** What the Response table's roll came to, where nothing came of it: worse done to her afterwards goes on it (worsened). */
  rolled?: number;
  /** Not named: how good a description went out, as a DM to know us by it (sensing.ts sightDM). */
  look?: number;
  /** A letter of marque covered it (marque.ts), and whose. */
  marque?: boolean;
  marqueBy?: string;
  /** A job's: the power whose official gave it. Its own ports don't act on another world's request for it (extraditionAt). */
  jobFor?: string;
}

/** An attack's id: the day, the victim and where (one fight's, so a court can name it before it is reported). */
export const attackId = (date: string, victim: string, where: string, fight: number) => `${date} ${victim} at ${where} #${fight}`;

/** Whether an offence is the one a court names (by id, or by its words for a case or record from before ids). */
export const isOffence = (o: Offence, key: string) => o.id === key || o.why === key;

/**
 * The Warning the named attacks still on the record add up to (pp76-77): the latest named, until the last of them
 * lapses, as violent as the worst, under a letter only if every one was. A Warning from before the attacks were kept
 * (`old`, without an id) stands beside them. Undefined if nothing named is left.
 */
export function warningFrom(offences: readonly Offence[], today: string, old?: Law["warning"]): Law["warning"] {
  const named = offences.filter((o) => o.named && dayOf(o.until) >= dayOf(today)), legacy = old && !old.id && dayOf(old.until) >= dayOf(today) ? old : undefined;
  if (!named.length) return legacy;
  const last = named.at(-1)!, until = named.reduce((u, o) => later(u, o.until), legacy?.until ?? last.until);
  const violence = Math.max(legacy?.violence ?? -4, ...named.map((o) => o.circumstance ?? legacy?.violence ?? 0));
  const marque = named.every((o) => o.marque) && (!legacy || !!legacy.marque);
  return { until, why: last.why, violence, ...(last.id ? { id: last.id } : {}), ...(marque ? { marque: true, ...(last.marqueBy ? { marqueBy: last.marqueBy } : {}) } : {}) };
}


/** The later of two dates: a notice renewed runs to whichever end is later. */
const later = (kept: string | undefined, until: string) => (kept && dayOf(kept) > dayOf(until) ? kept : until);

/** How long a notice now runs, for the log: this time's months, or the earlier end it keeps (playtest: "5 months", "3 months", "1 month" while the lists kept one date). */
const runsText = (end: string, until: string, months: number) => (end === until ? `for ${plural(months, "month")}, until ${until}` : `still until ${end}`);

/** The Advisory raised a point (at most +4) for `months` more, keeping its end if that is later. */
export function raisedAdvisory(law: Law, date: string, months: number): NonNullable<Law["advisory"]> {
  return { dm: Math.min(4, (law.advisory?.dm ?? 0) + 1), until: later(law.advisory?.until, addDays(date, months * PERIOD_DAYS)) };
}

/** Whether an authority's courts try a letter of marque's raiders as raiders, DM-2: the Imperium is unimpressed (Drinaxian Companion p73). */
export const honoursLetters = (auth: string) => auth !== "Im";

const d3 = (r: () => number) => Math.floor(r() * 3) + 1;

/**
 * The law's ships beaten as the count stands on a day (house rule, the user's, 9 December 2026): it falls by 1 every
 * 2D months (of 28 days) without another of theirs beaten, as the PRI runs down by weeks (p71), so a fight years ago
 * doesn't bring a cruiser now. A count kept before it was dated runs from the last attack in their space. With the
 * day it next falls.
 */
function beatenNow(l: Law, date: string): { beaten: number; on?: string; next?: string } {
  let beaten = l.beaten ?? 0;
  if (!beaten) return { beaten: 0 };
  const from = l.beatenOn ?? l.lastAttack?.date ?? l.since ?? date, today = dayOf(date);
  let on = from;
  for (let k = 0; ; k++) {
    const r = rng(from, k, "beaten"), next = addDays(on, (twoDice(r)) * PERIOD_DAYS);
    if (dayOf(next) > today) return { beaten, on, next };
    on = next;
    if (--beaten === 0) return { beaten: 0 };
  }
}

/** When the law's count of its ships beaten next falls by 1, if it has any. */
export function beatenFalls(g: GameState, id: string): string | undefined {
  const l = stored(g, id);
  return l ? beatenNow(l, g.date).next : undefined;
}

/** One authority's law as it stands on the game's date: PRI run down, lapsed notices and hunters gone. */
export function lawNow(g: GameState, auth: Authority | string): Law {
  const l = stored(g, typeof auth === "string" ? auth : auth.id);
  if (!l) return { pri: 0 };
  const today = dayOf(g.date);
  let pri = Math.min(PRI_TOP, l.pri), since = l.since ?? g.date;
  // PRI drops by 1 every 2D weeks without an attack (p71).
  for (let k = 0; pri > 0; k++) {
    const r = rng(l.since ?? "", k, "pri"), next = addDays(since, (twoDice(r)) * 7);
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
    ...((() => { const raids = (l.raids ?? []).filter((r) => today - dayOf(r.date) <= RAID_WEEKS * 7); return raids.length ? { raids } : {}; })()),
    ...((() => { const b = beatenNow(l, g.date); return b.beaten ? { beaten: b.beaten, beatenOn: b.on } : {}; })()),
    ...(l.wanted && live(l.wanted.until) ? { wanted: l.wanted } : {}),
    ...(l.offences?.some((o) => live(o.until)) ? { offences: l.offences.filter((o) => live(o.until)) } : {}),
    ...(l.pardons?.length ? { pardons: l.pardons } : {}), ...(l.cleared ? { cleared: true } : {}),
  };
}

/** Warnings, Advisories and extradition requests whose time has run out: said in the log, and taken off the record. Null if none has. */
export function noticesLapsed(g: GameState): GameState | null {
  const today = dayOf(g.date), lines: { date: string; text: string }[] = [];
  let laws = g.ship.laws;
  let crew = g.ship.pri;
  for (const id of lawIds(g)) {
    const l = stored(g, id)!;
    const over = (x: { until: string } | undefined) => !!x && dayOf(x.until) < today;
    const gone = [over(l.warning) ? { what: "the Warning", until: l.warning!.until } : null, over(l.advisory) ? { what: "the Advisory", until: l.advisory!.until } : null,
      over(l.wanted) ? { what: `${possessive(l.wanted!.where)} extradition request`, until: l.wanted!.until } : null].filter((x) => !!x);
    if (!gone.length) continue;
    const next = { ...l };
    if (over(l.warning)) delete next.warning;
    if (over(l.advisory)) delete next.advisory;
    if (over(l.wanted)) delete next.wanted;
    ({ laws, pri: crew } = withLaw({ ...g, ship: { ...g.ship, laws, pri: crew } }, id, next).ship);
    // Each on the day after its last, not the day we noticed (playtest, 18 December 2026: ones that ran out in Jump Space
    // were logged on the day we came out).
    for (const until of new Set(gone.map((x) => x.until))) {
      const these = gone.filter((x) => x.until === until).map((x) => x.what);
      lines.push({ date: addDays(until, 1), text: `${cap(andList(these))} from ${l.name ?? "the authorities"} ${these.length === 1 ? "has" : "have"} run out.` });
    }
  }
  // The ship's name, faded a step (nameNow): said once (the user's, 18 December 2026), on the day it did.
  const n = g.ship.pirateName, dm = nameDM(g), faded = !!n && dm !== nameTold(n);
  if (faded) {
    let back = 0;
    while (dayOf(addDays(g.date, -back - 1)) > dayOf(n.date) && nameDM({ ...g, date: addDays(g.date, -back - 1) }) === dm) back++;
    lines.push({ date: addDays(g.date, -back), text: nameNews(g, "fades") });
  }
  if (!lines.length) return null;
  const pirateName = n && faded ? { ...n, told: dm } : n;
  // Oldest first, so the newest is on top.
  const log = lines.sort((a, b) => dayOf(a.date) - dayOf(b.date)).reduce((log, x) => loggedOn({ ...g, ship: { ...g.ship, log } }, x.date, x.text), g.ship.log);
  return { ...g, ship: { ...g.ship, laws, pri: crew, ...(pirateName ? { pirateName } : {}), log } };
}

/** The attacks an authority has against us: the ship's record, and those an extradition request was raised for, which go with the crew. */
export const attacksOf = (law: Law): Offence[] => [...(law.offences ?? []), ...(law.wanted?.attacks ?? []).filter((a) => !law.offences?.some((o) => isOffence(o, a.id ?? a.why)))];

/**
 * An authority's law with some attacks taken off it, tried (contraband.ts settleWarning) or pardoned: off the record, and off
 * the extradition request, which goes once none of its attacks is left. The Warning is worked out again from the named
 * attacks left (warningFrom); with none, it goes. The hunters go on while any attack at all is left, named or not (the
 * user's, 17 December 2026: one fine called off every one of them). The PRI and any Advisory stay.
 */
export function withoutAttacks(law: Law, date: string, gone: (o: Offence) => boolean): Law {
  const { warning: old, wanted, hunters, offences: had, ...rest } = law;
  const offences = (had ?? []).filter((o) => !gone(o));
  // A Warning from before attacks had ids, unless it's the one that has gone.
  const legacy = old && !old.id && !gone({ why: old.why, until: old.until }) && !(had ?? []).some((o) => o.why === old.why) ? old : undefined;
  const warning = warningFrom(offences, date, legacy);
  const attacks = wanted?.attacks?.filter((o) => !gone(o));
  // What is asked is for the attacks left alone, not the bounty and agents sent for one just tried (the corners run, C39).
  // A request from before each attack kept its own stands as it was.
  const asked = attacks?.flatMap((a) => (a.request ? [{ ...a.request, attacks: [a] }] : []));
  const left = asked?.length && asked.length === attacks?.length ? asked.reduce<NonNullable<Law["wanted"]>>((a, b) => mergedWanted(a, b, date), asked[0]!) : wanted;
  return { ...rest, ...(offences.length ? { offences } : {}), ...(warning ? { warning } : {}),
    ...(hunters && (offences.length || warning || attacks?.length) ? { hunters } : {}),
    ...(left && (attacks ? attacks.length : warning) ? { wanted: { ...left, ...(attacks ? { attacks } : {}) } } : {}) };
}

/** The same attacks taken off the record of any ship laid up, so she isn't wanted for them when she flies again. */
export function laidUpWithout(g: GameState, id: string, gone: (o: Offence) => boolean): GameState {
  if (!g.ship.laidUp?.some((p) => p.vessel.laws?.[id])) return g;
  return { ...g, ship: { ...g.ship, laidUp: g.ship.laidUp.map((p) => {
    const l = p.vessel.laws?.[id];
    if (!l) return p;
    const { pri: _p, ...left } = withoutAttacks({ ...l, pri: 0 }, g.date, gone);
    return { ...p, vessel: { ...p.vessel, laws: { ...p.vessel.laws, [id]: left } } };
  }) } };
}

/**
 * A pardon (docs/missions.md, the user's): the attacks done as part of a mission forgiven by the power whose official gave
 * it, and only those: no sprees on the side. With nothing else on the record, the Warning, the Advisory, any extradition
 * request and the hunters are wiped. Otherwise the mission's attacks come off it and the rest stands, the Warning worked out
 * again from what is left (the user's, 16 December 2026: it went on naming the attack just pardoned). The PRI and the
 * ship's name run on. Lines for the log.
 */
export function pardon(g: GameState, auth: Authority, mission: string, who: string): { g: GameState; lines: string[] } {
  const law = lawNow(g, auth), all = attacksOf(law), mine = (o: Offence) => o.mission === mission;
  const ours = all.filter(mine), others = all.filter((o) => !mine(o)), whose = cap(possessive(auth.name));
  const onLists = (l: Law) => [l.warning ? "the Warning" : "", l.advisory ? "the Advisory" : "", l.wanted ? `${possessive(l.wanted.where)} extradition request` : ""];
  const had = onLists(law).filter(Boolean);
  // The mission's attacks on other powers' records: no pardon of this one's reaches them (playtest, 18 December 2026).
  const away = [...new Set(lawIds(g).filter((id) => id !== auth.id).flatMap((id) => attacksOf(lawNow(g, id)).filter(mine).map((o) => o.where ?? o.why)))];
  const also = away.length ? [`It doesn't reach ${andList(away)}: the mission's attacks there stay on that record.`] : [];
  if (!had.length) return { g, lines: [`${whose} pardon was offered, but there was nothing on its record to wipe.`, ...also] };
  const on = `${others.map((o) => o.why).join("; ")} stand${others.length === 1 ? "s" : ""}`;
  if (others.length && !ours.length) return { g, lines: [`${whose} pardon covers only the mission's own attacks, and none is on the record: ${on}, and the record with it.`, ...also] };
  let left: Law;
  if (others.length) {
    left = withoutAttacks(law, g.date, mine);
    // The Advisory goes too if only the mission's attacks were ones nobody could name us for.
    // With others of that sort left, it loses the point each forgiven one gave it, and runs as long as they do.
    const unnamed = ours.filter((o) => !o.named).length, dark = others.filter((o) => !o.named);
    if (unnamed && !dark.length) delete left.advisory;
    else if (unnamed && left.advisory) left.advisory = { dm: Math.max(1, left.advisory.dm - unnamed), until: dark.map((o) => o.until).reduce((a, b) => later(a, b)) };
  } else {
    // Its hunters are called off too: they would have us tried for what has just been pardoned (the second naval run).
    const { warning: _w, advisory: _a, wanted: _x, offences: _o, hunters: _h, ...rest } = law;
    void _w; void _a; void _x; void _o; void _h;
    left = rest;
  }
  const still = onLists(left), wiped = onLists(law).filter((x, i) => x && !still[i]);
  const after = laidUpWithout(withLaw(g, auth, { ...left, ...(wiped.length ? { pardons: [...(law.pardons ?? []), { date: g.date, who, wiped }] } : {}) }), auth.id, mine);
  const hunters = law.hunters?.length && !left.hunters ? ", and the hunters sent after us are called off" : "";
  if (!others.length) return { g: after, lines: [`Pardoned by ${auth.name} for the mission: ${andList(wiped)} wiped${hunters}.`, ...also] };
  return { g: after, lines: [`Pardoned by ${auth.name} for the mission's own attacks and no others: ${ours.map((o) => o.why).join("; ")} forgiven${wiped.length ? `, ${andList(wiped)} wiped` : ""}${hunters}. ${cap(on)}${left.warning ? `, with a Warning until ${left.warning.until}` : ""}.`, ...also] };
}

/**
 * `lost` of the law's own ships beaten, held against us: only where it can name us (the user's, 16 December 2026: a ship
 * known by her description has no record to put them on). Dated, for the count to wear off (beatenNow).
 */
export function countBeaten(g: GameState, auth: Authority, lost: number): GameState {
  const law = lawNow(g, auth), was = law.beaten ?? 0, beaten = was + lost, crossed = (n: number) => was < n && beaten >= n;
  const next = withLaw(g, auth, { ...law, beaten, beatenOn: g.date });
  return { ...next, ship: { ...next.ship, log: logged(next, crossed(5) ? "The law has lost five ships to us: a light cruiser is coming."
    : crossed(3) ? "The law has lost three ships to us: frigates and battle cruisers will be next."
    : crossed(1) ? "The law has lost a ship to us: next time it will send warships, not patrol boats."
    : `The law has lost ${beaten} ships to us.`) } };
}

/**
 * The ships the law sends when its usual ones won't do (house rule): kept back, not in the traffic, and brought
 * in as we beat its patrols and hunters, or as the hunt it sends grows. Null for the usual ships. From the
 * designer's catalogue: escorts and a hired mercenary cruiser first, then frigates, a battle cruiser and the
 * Gremlin Strike Boat (the user's own warship, a privateer for hire: 12 December 2026), last a light cruiser.
 */
export function lawShips(g: GameState, w: World): readonly { name: string; weight: number }[] | null {
  return heavierShips(lawNow(g, authorityOf(w)));
}

/** The same, by what an authority has on us: how many of its ships we've beaten, and the tonnage of its hunters. */
export function heavierShips(l: Pick<ShipLaw, "beaten" | "hunters">): readonly { name: string; weight: number }[] | null {
  const tons = tonsOf(l.hunters ?? []), b = l.beaten ?? 0;
  const tier = Math.max(b >= 5 ? 3 : b >= 3 ? 2 : b >= 1 ? 1 : 0, tons >= 3000 ? 2 : tons >= 1000 ? 1 : 0);
  return tier === 0 ? null : LAW_TIERS[tier - 1]!;
}

/** The heavier ships by tier (lawShips): one, three and five of the law's ships beaten (or the hunters' tonnage). */
export const LAW_TIERS: readonly { name: string; weight: number }[][] = [
  [{ name: "Gazelle Close Escort", weight: 3 }, { name: "Destroyer Escort", weight: 2 }, { name: "Broadsword Mercenary Cruiser", weight: 1 }],
  [{ name: "Kinunir Battle Cruiser", weight: 2 }, { name: "Musuna Frigate", weight: 2 }, { name: "Destroyer Escort", weight: 1 }, { name: "Gremlin Strike Boat", weight: 1 }],
  [{ name: "Shibash Light Cruiser", weight: 1 }, { name: "Kinunir Battle Cruiser", weight: 1 }],
];

/** The Advisory DM against the ship at a world's ports (0 to 4): what our attacks there earned, and +1 for a design built for piracy (p76). */
export const advisoryDM = (g: GameState, w: World) => Math.min(4, (lawNow(g, authorityOf(w)).advisory?.dm ?? 0) + (SHIP.piratical ? 1 : 0));
/** A Warning naming the ship from the authority at a world, if one is out. */
export const warningOf = (g: GameState, w: World) => lawNow(g, authorityOf(w)).warning;

/**
 * Where the ship is wanted (the user's, 13 December 2026, for the star map's mark): a lookup from a world to why, or
 * null. A Warning out from the world's own authority, or an extradition request reaching it (extraditionAt).
 * The live Warnings and requests are found once, so the map can ask of every world it draws.
 */
export function wantedLookup(g: GameState, u: Universe): (w: World) => string | null {
  const ids = lawIds(g).filter((id) => lawNow(g, id).warning), extradite = lawIds(g).some((id) => lawNow(g, id).wanted);
  if (!ids.length && !extradite) return () => null;
  return (w) => {
    const a = authorityOf(w), l = ids.includes(a.id) ? lawNow(g, a.id).warning : undefined;
    if (l) return `a Warning out on us from ${a.name}, until ${l.until}`;
    const x = extradite ? extraditionAt(g, w, u) : null;
    return x ? `wanted by ${x.from.name} (extradition), until ${x.warning.until}` : null;
  };
}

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
  /** Those of the victims left to report it, where not all of them are. */
  reporters?: string;
  /** The fight's own number (its seed): two on one ship in a day are two offences. */
  fight: number;
  distress: boolean;
  witnesses: number;
  /** The highport's traffic control saw it (the user's, 18 December 2026: it watches as one onlooker; ships berthed there don't). */
  tower?: boolean;
  /** The ship is named, not just described: our transponder was on, or, running dark, somebody worked out who we were. */
  named: boolean;
  /** Running dark: who had the best look at us, and what she made of it (sensing.ts recognised). */
  sighting?: string;
  /** How well the best placed of those who tell of it saw us (sensing.ts sightDM). */
  look?: number;
  /** The Circumstance DM (p70): -4 nobody harmed, only cargo taken, up to +4 significant casualties. */
  circumstance: number;
  /** On the law's own ship (a patrol): +2 on the response roll only (house rule; the record and the court weigh what was done). */
  onLaw?: boolean;
  /** A letter of marque covered it (marque.ts): the Warning says so, for the court; and whose letter it was. */
  marque?: boolean;
  marqueBy?: string;
  /** How many ships we have attacked round there lately (raidsNear), this one not counted. */
  raids?: number;
  /** Parsecs from the last attack, if there was one. */
  parsecs?: number;
  /** The Law Level of the world whose system it was in, for its government's response (Companion p144). */
  lawLevel?: number;
  /** How it is known, where nobody there is left to report it. */
  how?: string;
  /** Part of a mission (missionplay.ts): its patron's id, for a pardon; and the power whose official gave it. */
  mission?: string;
  jobFor?: string;
  /** Where there is no law to report it to (lawless). */
  lawless?: boolean;
  /** Done on foot (ground/siteraid.ts), and which crime: our transponder had nothing to do with it. */
  crime?: FootCrime;
  /** Nobody living saw who did it, and nobody of ours was left there: there is nobody to describe. */
  unseen?: true;
}

/** An attack reported (or not) to the authority whose space it was in: the watch lists, the response roll, and what comes of it. Lines for the log. */
export function reportAttack(g: GameState, a: Attack): { g: GameState; lines: string[]; known: boolean } {
  // The day it happened: the stored date is the day a trip under way began (logDate).
  const today = logDate(g);
  const { cleared: _c, ...law }: Law = lawNow(g, a.auth), lines: string[] = [], their = possessive(a.auth.name);
  const r = rng(a.at, today, g.hour.toFixed(3), a.victim, "law");
  if (a.lawless) return { g, known: false, lines: [`Nobody lives at ${a.where}, and no power claims it: there is no law to report the attack on the ${a.victim} to.`] };
  const known = a.survived || a.distress || a.witnesses > 0 || !!a.tower;
  // One more ship attacked round there (a crime on foot is none), whoever knows of it.
  const area = a.crime ? 0 : Math.max(0, Math.min(RAID_TOP, a.raids ?? 0) - law.pri), raids = a.crime ? law.raids : [...(law.raids ?? []), { at: a.at, date: today }];
  if (!known) {
    lines.push(`Nobody saw the attack on the ${a.victim}, and no distress call got out: no report reached ${their} authorities.${a.crime ? "" : ` But ships that come to harm round ${a.where} are missed: their response to the next attack they hear of near there will be the stronger for it.`}`);
    return { g: raids ? withLaw(g, a.auth, { ...lawNow(g, a.auth), raids }) : g, lines, known };
  }
  if (raids) law.raids = raids;
  const how = a.how ?? [a.survived ? `the ${a.reporters || a.victim} reported it` : "", a.distress ? "her distress call got out" : "", a.witnesses ? `${plural(a.witnesses, "other ship")} saw it` : "", a.tower ? "the highport's traffic control saw it" : ""].filter(Boolean).join(", ");
  const deed = a.crime ? DEED[a.crime] : "attack";
  // Nobody to describe, so nothing to put on a watch list, and nobody to send ships after (the user's, 27 December 2026).
  if (a.unseen) return { g, known, lines: [`The ${deed} at the ${a.victim} is known (${how}), but nobody can say who did it: there is nothing against us.`] };
  // On the record until its notice lapses, with the mission it was part of (a pardon covers only those).
  const offence: Offence = { id: attackId(today, a.victim, a.where, a.fight), why: `the attack on the ${a.victim} at ${a.where}`, until: today,
    ...(a.mission ? { mission: a.mission } : {}), ...(a.jobFor ? { jobFor: a.jobFor } : {}), ...(a.crime ? { crime: a.crime } : {}), ...(a.named ? { named: true } : {}), circumstance: a.circumstance, where: a.where, ...(a.lawLevel !== undefined ? { level: a.lawLevel } : {}), fight: a.fight,
    // Named, somebody who knew us told of it, and that proves it whatever became of her crew (the user's, 17 December 2026).
    ...(a.survived || a.named ? {} : { noTestimony: true }), ...(a.named || a.look === undefined ? {} : { look: a.look }),
    ...(a.marque ? { marque: true, ...(a.marqueBy ? { marqueBy: a.marqueBy } : {}) } : {}) };
  const record = (until: string) => { law.offences = [...(law.offences ?? []), { ...offence, until }]; };
  // The watch lists (pp76-77).
  if (a.named) lines.push(...onWarning(g, law, a, offence, today, r, `The ${deed} is known (${how}), and ${a.sighting ?? "our transponder named us"}`));
  else {
    const months = dieOf(r), until = addDays(today, months * PERIOD_DAYS);
    law.advisory = raisedAdvisory(law, today, months);
    const dm = law.advisory.dm;
    record(law.advisory.until);
    const till = runsText(law.advisory.until, until, months);
    lines.push(`The ${deed} is known (${how}). ${a.crime ? "We" : "Running dark, we"} weren't named${a.sighting ? `: ${a.sighting}` : ""}. A ship of our description is on ${their} watch lists: Advisory DM+${dm}, ${till}.`);
  }
  // Moving on: an attack far from the last may convince them the trouble has gone elsewhere (p71).
  if (a.parsecs !== undefined && a.parsecs >= 6 && law.pri > 0 && twoDice(r) + a.parsecs >= 12) {
    const drop = Math.min(law.pri, d3(r));
    law.pri -= drop;
    lines.push(`Far from our last attack: ${their} authorities think the trouble has moved on (PRI −${drop}).`);
  }
  // The attack, known, moves the ship's name, if they can name us.
  if (a.named) g = nameMoved(g, a.circumstance, today, lines);
  // The response (pp69-70), with the name as this attack leaves it (the user's pick 24.1b, 15 December 2026: the roll
  // used the name from before, so it didn't match the DM the log had just given).
  const name = nameDM(g);
  const onLaw = a.onLaw ? 2 : 0, dice = twoDice(r), total = dice + portDM(a.port) + a.circumstance + onLaw + name + area + law.pri;
  // The Response table's roll, its parts given whatever it comes to (playtest, 18 December 2026).
  const response = `2D ${dice} + port ${portDM(a.port)} + circumstances ${a.circumstance}${onLaw ? ` + the law's own ship ${onLaw}` : ""}${name ? ` + our name ${name}` : ""}${area ? ` + ships attacked round there lately ${area}` : ""} + PRI ${law.pri} = ${total}; 12+ provokes one`;
  law.lastAttack = { at: a.at, date: today };
  law.since = today;
  if (total < 12) {
    law.offences = law.offences!.map((x) => (x.id === offence.id ? { ...x, rolled: total } : x));
    lines.push(`No hunters sent and ${law.advisory || law.warning ? "nothing more" : "no Advisory"} posted: ${their} authorities go no further (${response}).`);
    return { g: withLaw(g, a.auth, law), lines, known };
  }
  lines.push(...answered(law, a, today, r, response));
  return { g: withLaw(g, a.auth, law), lines, known };
}

/** An attack that provokes a response (p69): the Action table's roll, and what comes of it. Lines for the log; `law` is changed. */
function answered(law: Law, a: Pick<Attack, "at" | "where" | "auth">, today: string, r: ReturnType<typeof rng>, response: string): string[] {
  const lines: string[] = [], priWas = law.pri, act = twoDice(r) + priWas;
  const hunt = (tons: number, months: number) => {
    law.hunters = [...(law.hunters ?? []), { tons, until: addDays(today, months * PERIOD_DAYS), near: a.at, where: a.where }];
  };
  const wasHunted = noQuarter(law), raise = (n: number) => { law.pri = Math.min(PRI_TOP, law.pri + n); };
  let what: string;
  if (act <= 3) { raise(1); what = "a statement of condemnation, nothing more"; }
  else if (act <= 5) { raise(1); law.bounty = (twoDice(r)) * 2_000; what = `a bounty of ${cr(law.bounty)} on any proven pirate`; }
  else if (act <= 7) { raise(1); law.bounty = (twoDice(r)) * 5_000; what = `a bounty of ${cr(law.bounty)} on any proven pirate`; }
  else if (act <= 9) {
    raise(d3(r));
    const was = law.advisory?.dm ?? 0;
    law.advisory = raisedAdvisory(law, today, dieOf(r));
    what = `loud condemnation, and agents sent to the nearby worlds asking questions (the Advisory ${law.advisory.dm > was ? "goes up by one" : `stays at its top, DM+${was}`})`;
  }
  else if (act <= 11) { raise(d3(r)); const m = twoDice(r); hunt(400, m); what = `${heavierShips(law) ? "warships" : "a patrol corvette"} sent to hunt the pirates for ${m} months`; }
  else {
    const per = act <= 13 ? 100 : act <= 15 ? 200 : 500, tons = (twoDice(r)) * per, m = twoDice(r) + twoDice(r);
    raise(act >= 16 ? dieOf(r) : d3(r));
    hunt(tons, m);
    what = `${tons.toLocaleString()} tons of warships assigned to hunt the pirates for ${m} months`;
  }
  // The roll that decided it is the Action table's; the Response table's only says there is one (playtest, 17 December 2026).
  lines.push(`${cap(possessive(a.auth.name))} response (2D ${act - priWas} + PRI ${priWas} = ${act} on the Action table; on the Response table ${response}): ${what}. Its PRI is now ${law.pri}.`);
  const quarter = quarterText(law);
  if (quarter && !wasHunted) lines.push(quarter);
  return lines;
}

/**
 * A named attack on the Warning (pp76-77): on the record as long as the Warning it joins, D3+3 months from today, and the
 * world's own government's answer (Companion p144), its reach past this authority's space. `said`: how it is known and who
 * named us. Lines for the log; `law` is changed.
 */
function onWarning(g: GameState, law: Law, a: Attack, offence: Offence, today: string, r: ReturnType<typeof rng>, said: string): string[] {
  const months = d3(r) + 3, until = addDays(today, months * PERIOD_DAYS);
  // Each named attack runs as long as the Warning it joins (the lists keep one date for it).
  law.offences = [...(law.offences ?? []), { ...offence, named: true, until: later(law.warning?.until, until) }];
  law.warning = warningFrom(law.offences, today, law.warning)!;
  const lines = [`${said}: a Warning on ${possessive(a.auth.name)} watch lists, ${runsText(law.warning.until, until, months)}. Its ports will try to arrest us; its patrols will try to stop us.`];
  const wr = worldResponse(g, a, law);
  if (wr.wanted) law.wanted = mergedWanted(law.wanted, wr.wanted, today);
  if (wr.line) lines.push(wr.line);
  return lines;
}

/**
 * A named attack, known, moves the ship's name towards its Circumstance DM: 0.7 of the way for one worse than the name, 0.2
 * for one better. Only a ship they can name: one that ran dark is a description, no more (the second outlaw run). The log's
 * line, if the name changes, goes on `lines`.
 */
function nameMoved(g: GameState, circumstance: number, today: string, lines: string[]): GameState {
  const before = nameText(g), was = nameNow(g), value = Math.max(-4, Math.min(8, was + (circumstance - was) * (circumstance > was ? 0.7 : 0.2)));
  const count = (g.ship.pirateName?.count ?? 0) + 1;
  const after: GameState = { ...g, ship: { ...g.ship, pirateName: { value, date: today, count, told: dmOfName(value, count) } } };
  if (nameText(after) !== before) lines.push(nameNews(after, "gets about"));
  return after;
}

/** Worse than the fight itself that can be done to a ship that struck to us, as the Circumstance table has it (p70). */
const AFTERWARDS = { destroyed: { dm: 4, said: "destroyed" }, emptied: { dm: 2, said: "destroyed, her crew let off first" }, stolen: { dm: 2, said: "taken" } } as const;
/** The attack on her on an authority's record that it would make worse: a ship taken under a letter of marque is what the letter is for. */
const madeWorse = (law: Law, fight: number, what: keyof typeof AFTERWARDS): Offence | undefined =>
  law.offences?.find((x) => x.fight === fight && (x.circumstance ?? 0) < AFTERWARDS[what].dm && !(what === "stolen" && x.marque));
/** Whether any record would be the worse for it. */
export const worseFor = (g: GameState, fight: number | undefined, what: keyof typeof AFTERWARDS): boolean => fight !== undefined && lawIds(g).some((id) => madeWorse(lawNow(g, id), fight, what));
/**
 * A ship we fought and left struck, destroyed by us afterwards (missionplay.ts sinkBeaten), or stolen (takeBeaten; the
 * user's, 30 December 2026: the law had one that gave in politely as "nobody harmed, only cargo taken", DM-4, and never
 * sent anybody). The attack on her, where it is on record, counts as one that did it, on the Warning it is part of and to
 * our name; and the Response table's roll for it, if nothing came of it, is answered if that takes it to 12. Nobody new
 * hears of us by it.
 */
export function worsened(g0: GameState, fight: number | undefined, what: keyof typeof AFTERWARDS): { g: GameState; lines: string[] } {
  let g = g0; const lines: string[] = [], { dm, said } = AFTERWARDS[what];
  for (const id of fight === undefined ? [] : lawIds(g)) {
    const { cleared: _c, ...law }: Law = lawNow(g, id), o = madeWorse(law, fight!, what);
    if (!o) continue;
    const auth = { id, name: law.name ?? powerName(id) }, today = logDate(g), more = dm - (o.circumstance ?? 0), total = o.rolled === undefined ? 0 : o.rolled + more;
    const { rolled: _r, ...was } = o;
    law.offences = law.offences!.map((x) => (x === o ? { ...was, circumstance: dm, ...(total && total < 12 ? { rolled: total } : {}) } : x));
    if (law.warning && o.named) law.warning = { ...law.warning, violence: Math.max(law.warning.violence, dm) };
    lines.push(`${cap(possessive(auth.name))} record has her ${said} now: circumstances ${dm > 0 ? "+" : ""}${dm}.`);
    if (total >= 12) lines.push(...answered(law, { at: g.at, where: o.where ?? "", auth }, today, rng(o.id ?? o.why, what, "response"), `the ${o.rolled} it was + ${more} for a ship ${said} = ${total}; 12+ provokes one`));
    g = withLaw(g, auth, law);
    if (o.named) g = nameMoved(g, dm, today, lines);
  }
  return { g, lines };
}

/**
 * Our transponder switched on near a ship we robbed running dark (playtest, 18 December 2026: it named nobody, a few
 * hundred metres off): she reads our name off it, and the attack on her goes on the Warning as if we had been named then,
 * with the world's government's answer and our name moved; the Advisory it raised runs its course. Nothing if no record
 * has it, or it was named already. The response roll was made when it became known, and isn't made again.
 */
export function nameAttack(g: GameState, u: Universe, fight: number, victim: string): { g: GameState; lines: string[] } {
  const id = lawIds(g).find((k) => lawNow(g, k).offences?.some((o) => o.fight === fight && !o.named)), w = u.byHex.get(g.at);
  if (!id || !w) return { g, lines: [] };
  const { cleared: _c, ...law }: Law = lawNow(g, id), o = law.offences!.find((x) => x.fight === fight && !x.named)!, today = logDate(g);
  const { noTestimony: _n, look: _l, ...offence } = o;
  law.offences = law.offences!.filter((x) => x !== o);
  const auth = { id, name: law.name ?? powerName(id) };
  const a: Attack = { auth, at: w.at, where: o.where ?? w.name, port: "", victim, fight, survived: true, distress: false, witnesses: 0, named: true,
    circumstance: o.circumstance ?? 0, ...(o.level !== undefined ? { lawLevel: o.level } : {}) };
  const lines = onWarning(g, law, a, offence, today, rng(w.at, today, g.hour.toFixed(3), victim, "named"), `The ${victim} read our transponder as it came back on, and knows us now for the attack on her`);
  return { g: nameMoved(withLaw(g, auth, law), a.circumstance, today, lines), lines };
}

/**
 * A Warning's Circumstance DM as a measure of what was done: a ship destroyed 4, harm done 3, shots fired 1, none 0
 * (the courts, contraband.ts piracyCourt, and the Crimes table, piracySeverity).
 */
export const violenceOf = (circumstance: number) => (circumstance >= 4 ? 4 : circumstance >= 0 ? 3 : circumstance >= -2 ? 1 : 0);

/**
 * The Circumstance DM of one attack on an authority's record (`key`: its id, or its words for one from before ids):
 * its own, or the Warning's for a record that carries none. Undefined if it isn't there.
 */
export function circumstanceOf(g: GameState, auth: Authority | string, key: string | undefined): number | undefined {
  const law = lawNow(g, auth), o = onRecord(g, auth, key);
  return o?.circumstance ?? (o || (key && (law.warning?.id === key || law.warning?.why === key)) ? law.warning?.violence : undefined);
}

/**
 * How violent the attack a court tries was, as violenceOf: only that one, since the sentence settles only that one
 * (the user's, 15 December 2026, year-long pirate run; it was the worst on the record, bug 3.4a, so one mass murder
 * made every later case "Appalling").
 */
export function attackViolence(g: GameState, auth: Authority | string, key: string | undefined): number {
  const dm = circumstanceOf(g, auth, key);
  return dm === undefined ? 0 : violenceOf(dm);
}

/**
 * Whether the attack a court tries is "not proven", DM-4 at trial (contraband.ts piracyCourt): nobody who knew us told of it
 * (her call for help got out, or an onlooker's word), and nobody aboard the victim testifies, lost with all hands or her crew
 * paid off or threatened into silence (combat/game.ts hushCrew) (the user's, 15 and 17 December 2026). A house rule: the
 * books leave the evidence to the Referee (Drinaxian Companion p76).
 */
export const unproven = (g: GameState, auth: Authority | string, key?: string) => !!onRecord(g, auth, key)?.noTestimony;

/** One attack on an authority's record, by its id (or its words, for one from before ids). */
export const onRecord = (g: GameState, auth: Authority | string, key?: string) => (key ? attacksOf(lawNow(g, auth)).find((o) => isOffence(o, key)) : undefined);

/** Where an attack was made and the Law Level it is tried by (the user's, 17 December 2026: it was the arresting world's). Undefined for an old record. */
export function crimeScene(g: GameState, auth: Authority | string, key?: string): { where: string; level: number } | undefined {
  const o = onRecord(g, auth, key);
  return o?.level === undefined ? undefined : { where: o.where ?? "", level: o.level };
}

/**
 * Piracy on the Crimes table (Traveller Companion 2024 p143): armed robbery is Moderate (Law Level -2). A crime can be
 * moved one category, or in extreme cases two, for aggravating circumstances: shots fired make it Serious (-1), harm
 * done to the ship and her people Very Serious (+0, two steps: the extreme case). A crewed ship destroyed is mass
 * murder, Appalling (+2). `violence` as violenceOf. The DM is added to the Law Level.
 */
export function piracySeverity(violence: number, crime?: FootCrime): { name: string; dm: number; what: string } {
  // The same steps, in the crime's own words.
  if (crime) { const s = piracySeverity(violence); return crime === "theft" && violence < 4 ? s : { ...s, what: violence >= 4 ? "mass murder" : `${CRIME_NAME[crime]}${violence >= 3 && crime !== "murder" ? ", with harm done" : ""}` }; }
  if (violence >= 4) return { name: "Appalling", dm: 2, what: "mass murder, a crewed ship destroyed" };
  if (violence >= 3) return { name: "Very Serious", dm: 0, what: "armed robbery with harm done or the ship taken, two steps worse than plain robbery" };
  if (violence >= 1) return { name: "Serious", dm: -1, what: "armed robbery with shots fired, a step worse than plain robbery" };
  return { name: "Moderate", dm: -2, what: "armed robbery" };
}

/**
 * The world government's response to a crime whose perpetrators got away (Companion p144): 2D + its Law Level + the
 * severity's DM. 6 or less, the warrant stands and nobody pursues; 7-9, an extradition request to worlds within 2D
 * parsecs; 10-12 a bounty, Cr1,000 x (2D + the severity's DM); 13-15 a Large one (x5) and D3 agents; 16-18 a Huge one
 * (x25) and agents; 19+ a Huge one and a special task force of 2D agents. House reading: each higher response
 * includes the extradition request. The agents are recorded and shown; they don't yet come after the ship.
 */
function governmentResponse(r: () => number, level: number, violence: number): { text: string; wanted?: { parsecs: number; bounty?: number; agents?: number; taskForce?: boolean } } {
  const sev = piracySeverity(violence), dice = twoDice(r), total = dice + level + sev.dm;
  const sum = `2D ${dice} + Law Level ${level} ${sev.dm < 0 ? `− ${-sev.dm}` : `+ ${sev.dm}`} (${sev.name}: ${sev.what}) = ${total}`;
  if (total <= 6) return { text: `no pursuit (${sum}); the warrant stands if we go back` };
  const parsecs = twoDice(r);
  if (total <= 9) return { text: `an extradition request to the worlds within ${parsecs} parsecs (${sum})`, wanted: { parsecs } };
  const bounty = 1_000 * Math.max(1, twoDice(r) + sev.dm) * (total <= 12 ? 1 : total <= 15 ? 5 : 25);
  const agents = total <= 12 ? 0 : total >= 19 ? twoDice(r) : d3(r);
  const more = total <= 12 ? "" : total >= 19 ? `, a special task force of ${agents} agents` : `, ${plural(agents, "agent")} sent after us`;
  return { text: `a bounty of ${cr(bounty)} on the crew${more}, and an extradition request to the worlds within ${parsecs} parsecs (${sum})`,
    wanted: { parsecs, bounty, ...(agents ? { agents } : {}), ...(total >= 19 ? { taskForce: true } : {}) } };
}

/**
 * A new extradition request beside one still standing (the year-long pirate run, 15 December 2026: a later, smaller
 * request wiped a Cr45,000 bounty and its agents). Neither is withdrawn: the further-reaching request's world, the
 * bigger bounty, the more agents, a task force if either sent one, and the later date.
 */
export function mergedWanted(old: Law["wanted"], next: NonNullable<Law["wanted"]>, today: string): NonNullable<Law["wanted"]> {
  if (!old || dayOf(old.until) < dayOf(today)) return next;
  const base = old.parsecs > next.parsecs ? old : next;
  const bounty = Math.max(old.bounty ?? 0, next.bounty ?? 0), agents = Math.max(old.agents ?? 0, next.agents ?? 0);
  const { bounty: _b, agents: _a, taskForce: _t, ...rest } = base;
  const attacks = [...(old.attacks ?? []), ...(next.attacks ?? []).filter((a) => !old.attacks?.some((o) => isOffence(o, a.id ?? a.why)))];
  return { ...rest, until: later(old.until, next.until), ...(bounty ? { bounty } : {}), ...(agents ? { agents } : {}),
    ...(old.taskForce || next.taskForce ? { taskForce: true } : {}), ...(attacks.length ? { attacks } : {}) };
}

/**
 * A named attack answered by the government of the world whose system it was in (Companion p144), as well as by its
 * authority's response (reportAttack). Only for a Warning (the ship named), with the attack on the record last. What it
 * wants, and a line for the log.
 */
export function worldResponse(g: GameState, a: Attack, law: Law): { wanted?: NonNullable<Law["wanted"]>; line?: string } {
  if (!a.named || a.lawLevel === undefined || !law.warning) return {};
  const r = rng(a.at, g.date, g.hour.toFixed(3), a.victim, "government");
  const resp = governmentResponse(r, a.lawLevel, violenceOf(a.circumstance));
  // Asked for as much or more already: the heavier request is the one that stands (mergedWanted), so say so (playtest, 16 December 2026).
  const old = law.wanted && dayOf(law.wanted.until) >= dayOf(logDate(g)) ? law.wanted : undefined, w = resp.wanted;
  const adds = !old || !w || w.parsecs > old.parsecs || (w.bounty ?? 0) > (old.bounty ?? 0) || (w.agents ?? 0) > (old.agents ?? 0);
  const line = `${possessive(cap(a.where))} government: ${resp.text}.${adds ? "" : ` ${possessive(old!.where)} earlier request asks as much or more, and stands.`}`;
  if (!resp.wanted) return { line };
  const request: ExtraditionRequest = { at: a.at, where: a.where, level: a.lawLevel, until: law.warning.until, ...resp.wanted };
  return { line, wanted: { ...request, ...(law.offences?.length ? { attacks: [{ ...law.offences.at(-1)!, request }] } : {}) } };
}

/** An extradition treaty between two worlds (Companion p144): 2D + their average Law Level - parsecs apart, +4 within one polity, 8+. Seeded by the pair: it stays put. */
export function treatyBetween(a: World, b: World): boolean {
  const [x, y] = [a.at, b.at].sort();
  const r = rng(x!, y!, "extradition treaty");
  // Within a multiworld polity such as the Imperium, DM+4 (Companion p144; the user's pick 25.3b, 15 December 2026).
  const polity = authorityOf(a).id === authorityOf(b).id && !independent(authorityOf(a).id) ? 4 : 0;
  return twoDice(r) + Math.floor((a.profile.law + b.profile.law) / 2) - parsecsApart(a, b) + polity >= 8;
}

/**
 * Wanted at a world by an extradition request (Companion p144): it reaches this far, with a treaty between the two worlds.
 * In the space of the power it was made in, the Warning does the arresting while it stands; the crew in another ship, with
 * no Warning on her, are wanted there by the request itself: at the world that made it, and at the power's own worlds
 * within its reach, one law needing no treaty (the user's, 16 December 2026). The world whose court asks for us, its Law
 * Level, and what for, as a Warning. Null if not. A power never gives up a ship for an attack its own letter of marque
 * covered (marque.ts), nor for a job its own official gave us.
 */
export function extraditionAt(g: GameState, w: World, u: Universe): { from: World; level: number; warning: NonNullable<Law["warning"]> } | null {
  const here = authorityOf(w).id;
  for (const id of lawIds(g)) {
    const l = lawNow(g, id), want = l.wanted, from = want ? u.byHex.get(want.at) : undefined;
    if (!want || !from || (id === here && l.warning)) continue;
    if (from.at !== w.at && (parsecsApart(from, w) > want.parsecs || (id !== here && !treatyBetween(from, w)))) continue;
    // The request is for its own attacks (the user's, 15 December 2026: Margesi's, raised for an attack there, was used
    // to try one at Vilis): the latest of them, tried as the Warning's would be. One from before requests kept their
    // attacks stands on the Warning.
    const o = want.attacks?.at(-1);
    if (want.attacks ? !o : !l.warning) continue;
    const warning = o ? { until: want.until, why: o.why, violence: o.circumstance ?? l.warning?.violence ?? 0, ...(o.id ? { id: o.id } : {}), ...(o.marque ? { marque: true, ...(o.marqueBy ? { marqueBy: o.marqueBy } : {}) } : {}) } : l.warning!;
    if (warning.marque && here === (warning.marqueBy ?? g.ship.marque?.issuer)) continue;
    // Nor for a job its own official gave us (the user's, 18 December 2026: the Consulate's port held us on Whenge's request
    // for the Consulate's own Navy job).
    if (o?.jobFor === here) continue;
    return { from, level: want.level, warning };
  }
  return null;
}

/** What the crew are arrested on at a world: the Warning or request, and the court that tries it. `asked`: on an extradition request. */
export interface Charge { bench: { at: string; where: string; level: number; auth: Authority; /** Our renown with the court's polity (honours.ts), off its total. */ renown?: number }; warning: NonNullable<Law["warning"]>; asked?: boolean }

/** What the law at a world can arrest us for: its own Warning, or else an extradition request reaching it, tried by the court that asked. Null if we aren't wanted there. */
export function chargeAt(g: GameState, w: World, u: Universe): Charge | null {
  const own = warningOf(g, w), ext = own ? null : extraditionAt(g, w, u), from = ext?.from ?? w, warning = own ?? ext?.warning;
  return warning ? { bench: { at: from.at, where: from.name, level: ext?.level ?? w.profile.law, auth: authorityOf(from) }, warning, ...(ext ? { asked: true } : {}) } : null;
}

// ---- The starport's own law (Traveller Companion 2024 pp140-141) ----------------------

const PORT_LAW_DM: Record<string, number> = { A: 7, B: 5, F: 5, C: 3, G: 3, D: 1, H: 1, E: 0 };
export const PORT_FORCE_DM: Record<string, number> = { A: 6, B: 3, F: 3, C: 0, G: 0, D: -3, H: -3, E: -6 };

/**
 * A starport's own Law Level (p140): the book rolls the world's Law Level - 2D + the class's DM (A +7, B +5, C +3,
 * D +1, E 0). House rule (the user's, 2026-11-23): the port stays within 2 of its world's, so the roll's difference
 * is halved and held to -2..+2 (a class A port as often stricter as laxer, a class E one always a little laxer), at
 * least 0. Most ports in the Imperium are run apart from the world's government and set their own laws; the game
 * rolls it for every port (house reading of "most"). Seeded by the world, so a port keeps it. No starport (X): the
 * world's own.
 */
export const PORT_LAW_SPREAD = 2;
export function portLawOf(w: World): number {
  const dm = PORT_LAW_DM[w.uwp.charAt(0).toUpperCase()];
  if (dm === undefined) return w.profile.law;
  const r = rng(w.seed, "port law");
  const off = Math.max(-PORT_LAW_SPREAD, Math.min(PORT_LAW_SPREAD, Math.round((dm - (twoDice(r))) / 2)));
  return Math.max(0, w.profile.law + off);
}

/** An authority's hunters have inspected us and let us go, and nothing has named us since: they leave us be. */
export const letGo = (l: Law): boolean => !!l.cleared && !l.warning && !l.wanted;

/** Hunters searching near a world (within 3 parsecs of where they were sent), sent by its own authority: their tons, or 0. None once they have inspected us and let us go. */
export function huntersNear(g: GameState, w: World, parsecsTo: (hex: string) => number): number {
  const law = lawNow(g, authorityOf(w));
  if (letGo(law)) return 0;
  return tonsOf((law.hunters ?? []).filter((h) => parsecsTo(h.near) <= 3));
}

/** The hunt that caught us goes home: the nearest of those searching near a world (huntersNear). */
export function huntHome(g: GameState, w: World, parsecsTo: (hex: string) => number): GameState {
  const auth = authorityOf(w), law = lawNow(g, auth);
  const caught = [...(law.hunters ?? [])].sort((a, b) => parsecsTo(a.near) - parsecsTo(b.near))[0];
  return caught ? withLaw(g, auth, { ...law, hunters: law.hunters!.filter((h) => h !== caught) }) : g;
}

/** One authority's watch lists, said briefly. */
function watchOf(l: Law): string[] {
  const parts: string[] = [];
  if (l.warning) parts.push(`Warning, until ${l.warning.until}, for ${l.warning.why}`);
  if (l.advisory) parts.push(`Advisory DM+${l.advisory.dm}, until ${l.advisory.until}`);
  if (l.hunters?.length) parts.push(`hunters out: ${l.hunters.map((h) => `${h.tons.toLocaleString()} t near ${h.where} until ${h.until}`).join("; ")}`);
  if (l.pri) parts.push(`PRI ${l.pri}`);
  if (l.wanted) parts.push(`wanted by ${l.wanted.where}: extradition within ${l.wanted.parsecs} parsecs${l.wanted.bounty ? `, a ${cr(l.wanted.bounty)} bounty` : ""}${l.wanted.agents ? `, ${plural(l.wanted.agents, "agent")}${l.wanted.taskForce ? " (a task force)" : ""}` : ""}, until ${l.wanted.until}`);
  return parts;
}

/** The watch lists of the authority at a world, said briefly, or null if the ship is on none of theirs. */
export function watchText(g: GameState, w: World): string | null {
  if (lawless(w)) return null;
  const parts = watchOf(lawNow(g, authorityOf(w)));
  if (SHIP.piratical) parts.push(`a standing Advisory, DM+1: the ship is ${SHIP.piratical}`);
  return parts.length ? parts.join(" · ") : null;
}

/** Every other authority whose lists we're on: its name and what it has against us. */
export function watchElsewhere(g: GameState, w: World): { name: string; text: string }[] {
  const here = authorityOf(w).id;
  return lawIds(g).filter((id) => id !== here).map((id) => {
    const l = lawNow(g, id), parts = watchOf(l);
    return parts.length ? { name: l.name ?? id, text: parts.join(" · ") } : null;
  }).filter((x): x is { name: string; text: string } => !!x);
}

/** A sentence the court can pass (trade/contraband.ts): the book's table, CRB p257. */
export type Sentence =
  | { k: "dismissed" } | { k: "fine"; cr: number } | { k: "exile" } | { k: "prison"; months: number }
  | { k: "years"; years: number } | { k: "life" } | { k: "death" };

/** Whether it tries an attack on our record, on foot or in space; else smuggling. */
export const triesAttack = (c: Pick<Court, "id">): boolean => c.id.endsWith("|piracy");
/** Caught with contraband: the case, waiting on the captain to hear the sentence (and choose, where the court allows). */
export interface Court {
  id: string;
  /** The world whose court it is (hex), and its name. */
  at: string;
  where: string;
  /** What was found and seized. */
  what: string;
  tons: number;
  /** How it was found, and how the sentence roll went. */
  how: string;
  roll: string;
  /** The sentences the court offers: one, or a choice. */
  options: Sentence[];
  /** A piracy case: whose law (an authority's key, law.ts) has the Warning it settles, cleared once it is heard. */
  auth?: string;
  /** What it is called, where it isn't piracy: a crime done on foot. */
  crime?: string;
  /** The attack it tries (an offence's id, law.ts attackId; its words in old saves): only that one is settled once it is heard. */
  tried?: string;
}
