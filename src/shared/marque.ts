/**
 * Letters of marque and prizes (house rules after the Drinaxian Companion pp65-66 and 73, which describe commerce
 * raiding, prize crews and letters of marque but give no rules for them).
 *
 * Letters:
 * - The great powers grant letters against their rivals: the Imperium against the Zhodani and the Sword Worlds, the
 *   Sword Worlds against the Imperium and the Darrians, the Darrians against the Sword Worlds, the Zhodani against
 *   the Imperium. A letter is asked for at a class A or B starport of the power (Admin, Law): Cr50,000 on asking, an
 *   Average (8+) Diplomat (SOC or EDU) or Admin (EDU) check, 1D days of seeing the right people. It lasts a year.
 *   The ship needn't wait in port (the user's word, 1 December 2026): the fee is paid on asking, granted or not, and
 *   the answer comes at the end of the 1D days wherever she is (out of Jump Space, if she is in it). Nothing is known
 *   of it until then, and no letter covers anything before it.
 *   A power with a Warning out on the ship won't grant one; refused, the ship can ask again after four weeks.
 * - It covers an attack on a ship whose home is the enemy's (a lane trader's world she comes from, else the world
 *   whose system she is met in), in the enemy's space, with our transponder on (a raider declares herself: p65).
 *   Any other attack on a lawful ship while holding one voids it.
 * - What it gives: prizes
 *   taken in one are bought by the issuer's prize court; and caught by the enemy, its court treats the crew as
 *   raiders rather than pirates, DM-2 on the sentence (the Imperium is unimpressed: p73, none in its courts).
 *
 * Prizes:
 * - A merchant that yields to a covered attack, or is crippled by one, can be taken whole instead of looted. Two of
 *   the crew go aboard her as the prize crew (those not at a bridge console, the least skilled at the posts we need
 *   first): they are off the bridge and out of fights until she is delivered. As many prizes as the crew can spare
 *   (the user's, 15 December 2026, adventure run 2 Q9: two at most until then, even for an 800 t warship), at least two
 *   crew left aboard. She keeps company with the ship wherever it goes.
 * - At a class A or B starport of the issuing power, the prize court condemns her (the lowest of so many 1D days: courtDice): LETTER_SHARE of her value
 *   new for the damage she took, and of what her cargo fetches there. The prize crew come back aboard.
 * - A pirate that surrenders is taken the same way, with no letter (the user's, 15 December 2026: she was paid for on
 *   the spot, with nobody sailing her): handed in at any starport (not a corsair base), the ship condemned there for
 *   the same share. Her crew's bounty (Cr2D x 5,000 a head, on any proven pirate) is paid when she is taken.
 * - A merchant robbed with no letter can be taken whole too (the user's, 16 December 2026), crewed the same way, but no court
 *   would have her: she is sold at a corsair base, for outlawShare of the same values. The attack is on the record as any
 *   robbery is, and a court that tries us for it takes her back (contraband.ts).
 * - The cash in her safe is ours when she is taken, as when she is looted; not part of the award (the user's).
 */
import { derelictById, derelictsBut } from "./byid";
import { cap, signed, possessive, cr, plural, andList } from "./text";
import { logWith } from "./logarchive";
import { moraleDM } from "./payroll";
import type { GameState } from "./game";
import { atStarport, dockedBase, type BaseKind, served, servesIn, SERVICE } from "./bases";
import type { Universe, World } from "./universe";
import { dayOf, addDays, clockHours, dateAfter } from "./calendar";
import { authorityOf, warningOf, type Authority, powerName, lawNow, honourTitle } from "./law";
import { vouchedBy, levelAt, bestAt } from "./honours";
import { starportOf } from "./starport";
import { skillOf, type CrewMember, backAboard } from "./crew";
import { bestHand, canAct } from "./skills";
import { spanD, hoursText } from "./rules";
import { seatsFor } from "./looks";
import { GOODS } from "./trade/tables";
import { rng, diceFrom } from "./seeded";
import { withHud } from "./hudlines";
import { paidWhenDone, courtFirst } from "./tasks";
import { now } from "./gameclock";
import { logged } from "./shiplog";
import { booked } from "./books";
import { contractWith, safeConductAt } from "./missions";
import { atCorsairBase } from "./corsair";
import { corsairsHear, corsairsLike } from "./corsairstanding";
import { ENEMIES } from "./polity";

/** The fee, paid on asking (the user's, 15 December 2026: ten times the Cr50,000 it was). */
export const MARQUE_FEE = 500_000;
/**
 * Standing with the Navy (the user's picks 1a and 2b, 15 December 2026; the books give no rules for granting letters):
 * DM−5 on the check, +1 for each naval mission done for that power, at most +5, so five bring back the plain roll. A
 * mission failed ends that officer's standing as a regular, and their missions stop counting.
 */
export const STANDING_DM = -5, STANDING_MAX = 5;
const MARQUE_DAYS = 365, RETRY_DAYS = 28;
export const PRIZE_CREW = 2;
/**
 * What handing in a captured pirate pays, or a derelict crewed home: this share of her value new, for her damage, and of
 * what a pirate's cargo fetches (the user's, 15 December 2026: 5% for every prize; a tenth before, half at first).
 */
export const PRIZE_SHARE = 0.05;
/**
 * What a prize court awards for a ship taken under a letter, and her cargo: 2% (the user's, 29 December 2026, after a
 * privateer's year made Cr277m; 5% before).
 */
export const LETTER_SHARE = 0.02;
/**
 * What a corsair base pays for a ship stolen with no letter, and for her cargo: 1%, half a prize court's share (the user's, 29
 * December 2026, after a pirate's year made Cr210m; 2% before, and 3% while the corsairs like us). The
 * books give no figure (the Drinaxian Companion only says stolen ships need a lot of work before they can land openly); the
 * buyer has new papers and a new transponder to find, and nobody else is buying. It should never beat holding a letter.
 */
const OUTLAW_SHARE = 0.01, LIKED_SHARE = 0.015;
/** What it pays us: more while the corsairs like us (corsairstanding.ts). */
export const outlawShare = (g: GameState): number => (corsairsLike(g) ? LIKED_SHARE : OUTLAW_SHARE);
/** The share a prize pays, by what she is. */
export const prizeShare = (g: GameState, p: { outlaw?: boolean; pirates?: number; salvage?: boolean }): number => (p.outlaw ? outlawShare(g) : p.pirates || p.salvage ? PRIZE_SHARE : LETTER_SHARE);
/** A share as the screens show it: "1.5%". */
export const sharePct = (share: number): string => `${Math.round(share * 1000) / 10}%`;
/** The bounty on a proven pirate, a head (the Drinaxian Companion's run Cr2D x 2,000 to x 5,000): Cr2D x 5,000. */
export const pirateBounty = (seed: string) => { const d = dice(seed, "bounty"); return (d() + d()) * 5_000; };
/**
 * Half of it on each of the crew of a pirate we destroy, on our own recordings (the user's, 29 December 2026: she paid nothing).
 */
export const sunkBounty = (n: number, seed: string): number => (n > 0 ? (n * pirateBounty(seed)) / 2 : 0);
/** That paid, and said. The ship's state with it, and the line for the log. */
export function paidForSunk(ship: GameState["ship"], name: string, n: number, seed: string): { ship: GameState["ship"]; line: string } | null {
  const pay = sunkBounty(n, seed);
  return pay ? { ship: { ...ship, credits: ship.credits + pay, books: booked(ship, "bounties", pay) }, line: `Half the bounty on ${n === 1 ? "the one" : `the ${n}`} aboard the ${name}, destroyed: ${cr(pay)}.` } : null;
}
const PRIZE_COURT = "Before the prize court";

export interface Marque { issuer: string; name: string; against: string[]; granted: string; until: string }
/** A letter asked for, the answer to come: the check is made on asking, and its outcome kept until the game hour `dueH`. */
export interface MarqueAsk {
  issuer: string; name: string; against: string[];
  /** Where and when it was asked, and the day the answer comes. */
  at: string; asked: string; due: string; dueH: number;
  ok: boolean;
  /** The line for the log and the HUD when it comes. */
  line: string;
}
export interface Prize {
  id: string; name: string; type: string; tons: number;
  /** Cr new, and her hull left (0 to 1). */
  value: number; condition: number;
  cargo: { d66: number; name: string; tons: number }[];
  /** Whose letter she was taken under, and whose she was. */
  issuer: string; enemy: string;
  taken: string;
  /** The prize crew aboard her (crew names). */
  crew: string[];
  /** A hijack for a patron (missionplay.ts): handed in at the world the patron named, not before a prize court. */
  mission?: string;
  /** A derelict found repairable (encounters.ts, a 12 on the Salvage table): sold for salvage at any starport. */
  salvage?: boolean;
  /** A pirate taken (no letter): her crew, handed over for the bounty when she was taken; she goes to any starport. */
  pirates?: number;
  /** A merchant taken with no letter: stolen, and sold at a corsair base. */
  outlaw?: boolean;
  /** The fight she was taken in (its seed): having her proves the attack (trade/contraband.ts warningCourt). */
  raid?: number;
}
/** What a fight leaves to take as a prize (combat/game.ts closeCombat). */
export interface PrizeOffer { name: string; type: string;
  /** Her design, where her type is her kind in the traffic (combat/targets.ts contactShip). */
  design?: string; tons: number; value: number; condition: number;
  cargo: { d66: number; name: string; tons: number }[]; purse: number; issuer: string; enemy: string; mission?: string;
  /** Looted already (combat/game.ts lootPrize): what's left aboard her is all a prize court gets. */
  looted?: boolean;
  /** The fight she was beaten in (its seed), for what is taken off her (trade/cargo.ts raid). */
  raid?: number;
  /** The share of her cargo the fight cost her (1: all of it). */
  lost?: number;
  /** Her manoeuvre drive or her power gone: she can't be sailed anywhere, but what is left aboard can be fetched. */
  stranded?: boolean;
  /** A job wants her destroyed (missionplay.ts sinkBeaten), and she could get away: not one to sail off in. */
  wanted?: boolean;
  /** A merchant robbed with no letter: she can be taken whole, and sold at a corsair base. */
  outlaw?: boolean;
  /** A pirate that surrendered (combat/game.ts): her crew, for the bounty; `issuer` and `enemy` are empty. */
  pirates?: number;
  /** Of `pirates`, those already aboard us as captives for a job (missionplay.ts takeCaptives): no bounty for them. */
  held?: number;
  /** She has no jump drive: no prize court can be reached in her, so she can only be looted (the user's, 14 December 2026). */
  noJump?: boolean }

/** "the Imperium's", "the Sword Worlds'". */
export const powers = (id: string) => possessive(powerName(id));

/** D6 rolls for one purpose. */
const dice = (...parts: (string | number)[]) => diceFrom(rng(...parts)).d6;

/** The letter in force, if any. */
export function marqueNow(g: GameState): Marque | null {
  const m = g.ship.marque;
  return m && dayOf(g.date) < dayOf(m.until) ? m : null;
}

/**
 * Whether the letter held covers a job's target at a stop on her route (the user's, 15 December 2026, design question
 * A-Q4c: the job card says so). She has no home world, so she is the power's whose system she is met in (ownerOf).
 * "lapsed" if she is in the enemy's space but the letter runs out before she arrives; null with no letter. Running
 * dark voids it on the day, as ever.
 */
export function letterCoversStop(g: GameState, w: World, date: string): "covers" | "lapsed" | "no" | null {
  const m = marqueNow(g);
  if (!m) return null;
  return !m.against.includes(authorityOf(w).id) ? "no" : dayOf(date) < dayOf(m.until) ? "covers" : "lapsed";
}

/** The letters a world's power grants, and why the ship can't have one here now (null: it can ask). */
export function marqueHere(g: GameState, w: World, u?: Universe): { issuer: string; name: string; against: string[]; why: string | null; missions: number } | null {
  const auth = authorityOf(w), against = ENEMIES[auth.id];
  if (!against) return null;
  const cls = starportOf(w.uwp, w.seed).cls;
  const tried = g.ship.marqueTried?.[auth.id];
  // The Navy grants them, at a naval base by a class A or B starport (the user's picks, 15 December 2026).
  const why = dockedBase(g) !== "naval" ? "Letters are granted by the Navy: ask at one of its naval bases"
    : cls !== "A" && cls !== "B" ? "Letters are granted at naval bases by class A and B starports"
    : marqueNow(g) ? `We hold a letter already, from ${marqueNow(g)!.name}`
    : g.ship.marqueAsked ? `We have asked ${g.ship.marqueAsked.name} for one already: the answer comes by ${g.ship.marqueAsked.due}`
    : warningOf(g, w) ? `${cap(auth.name)} has a Warning out on us: no letter while it stands`
    : tried && dayOf(g.date) < dayOf(tried) + RETRY_DAYS ? `Refused on ${tried}: ask again from ${addDays(tried, RETRY_DAYS)}`
    : g.ship.credits < MARQUE_FEE ? "Not enough credits for the fee"
    : null;
  return { issuer: auth.id, name: auth.name, against: [...against], why, missions: navalMissions(g, auth.id, u) };
}

/** The naval missions done for a power: those of officers who have dropped us, and its naval regulars' (a world's own power needs the universe to tell). */
export function navalMissions(g: GameState, auth: string, u?: Universe): number {
  return (g.ship.regulars ?? []).filter((r) => servesIn(r) === "naval" && (() => { const w = u?.byHex.get(r.at); return w ? authorityOf(w).id === auth : false; })())
    .reduce((t, r) => t + r.done, g.ship.navyServed?.[auth] ?? 0);
}

/** The standing DM for that many naval missions done. */
export const standingDM = (missions: number) => STANDING_DM + Math.min(STANDING_MAX, missions);

/** Who asks: the best at Diplomat (SOC or EDU) or Admin (EDU); their DM with the unpaid crew's (payroll.ts moraleDM). */
export function marqueHand(g: GameState, crew: readonly CrewMember[]): { who?: CrewMember; skill: string; dm: number } {
  const h = bestHand(crew, [{ skill: "Diplomat", stats: ["SOC", "EDU"] }, { skill: "Admin", stats: ["EDU"] }]);
  return { ...(h.m ? { who: h.m } : {}), skill: h.skill, dm: h.dm + moraleDM(g) };
}

/** Ask for a letter of marque here: the fee paid and the check made now, the answer kept for 1D days (marqueAnswer). */
export function applyForMarque(g: GameState, w: World, crew: readonly CrewMember[], u?: Universe): GameState | string {
  const h = marqueHere(g, w, u);
  if (!h || h.why) return h?.why ?? `${possessive(w.name)} government grants no letters of marque.`;
  // By the clock as it runs: a long job holds the game's own date still, and the answer came that much early.
  const t0 = now(g), d = dice(w.at, t0.date, t0.hour.toFixed(3), "marque"), hand = marqueHand(g, crew);
  const standing = standingDM(h.missions), dm = hand.dm + standing;
  const a = d(), b = d(), total = a + b + dm, days = spanD(1, rng(w.at, t0.date, t0.hour.toFixed(3), "marque days"));
  const against = h.against.map(powerName).join(" and ");
  const ok = total >= 8;
  const line = ok
    ? `${cap(h.name)} granted us a letter of marque against ${against}, for a year (${possessive(hand.who?.name ?? "the captain")} ${hand.skill} ${signed(hand.dm)}, standing with the Navy ${signed(standing)} for ${plural(h.missions, "naval mission")}: 2D ${a + b} = ${total} vs 8+).`
    : `${cap(h.name)} refused us a letter of marque (${possessive(hand.who?.name ?? "the captain")} ${hand.skill} ${signed(hand.dm)}, standing with the Navy ${signed(standing)} for ${plural(h.missions, "naval mission")}: 2D ${a + b} = ${total} vs 8+): we may ask again in four weeks.`;
  const dueH = clockHours(t0) + days * 24, due = dateAfter(t0, days);
  const asked = `${hand.who?.name ?? "The captain"} asked ${h.name} for a letter of marque against ${against}, ${cr(MARQUE_FEE)} paid: the answer comes in ${hoursText(days * 24)}, by ${due}, wherever we are.`;
  const marqueAsked: MarqueAsk = { issuer: h.issuer, name: h.name, against: h.against, at: w.at, asked: t0.date, due, dueH, ok, line };
  return withHud({ ...g, ship: { ...g.ship, credits: g.ship.credits - MARQUE_FEE, books: booked(g.ship, "law", -MARQUE_FEE), marqueAsked, log: logged(g, asked) } }, [asked], true);
}

/**
 * The answer to a letter asked for, once its time has come (out of Jump Space: nothing reaches a ship in it):
 * granted, the letter from that day; refused, the fee kept and no asking that power again for four weeks. Null if
 * none is waiting, or not yet.
 */
export function marqueAnswer(g: GameState): GameState | null {
  const a = g.ship.marqueAsked;
  if (!a || g.ship.jump) return null;
  const n = now(g);
  if (clockHours(n) < a.dueH) return null;
  // Due while we were in Jump Space: it reached us as we came out.
  const day = g.ship.cameIn && dayOf(g.ship.cameIn) > dayOf(a.due) ? g.ship.cameIn : a.due;
  const { marqueAsked: _a, ...ship } = g.ship;
  const next: GameState = a.ok
    ? { ...g, ship: { ...ship, marque: { issuer: a.issuer, name: a.name, against: a.against, granted: day, until: addDays(day, MARQUE_DAYS) } } }
    : { ...g, ship: { ...ship, marqueTried: { ...ship.marqueTried, [a.issuer]: day } } };
  const line = a.line;
  return withHud({ ...next, ship: { ...next.ship, log: logWith(next.ship.log, `${day} ${line}`) } }, [line], true);
}

/** The game hours until a letter asked for is answered (0 if it is due, held back by Jump Space), or null if none is. */
export function marqueWait(g: GameState): number | null {
  const a = g.ship.marqueAsked;
  if (!a) return null;
  const n = now(g);
  return Math.max(0, a.dueH - clockHours(n));
}

/** Whose a contact is: a lane trader's home world's power (not where she is met: the play-tests, 29 December 2026), else the power whose system she is met in. */
export function ownerOf(c: { fleet?: { from: string; home?: string } }, here: World, u: Universe): Authority {
  const home = c.fleet ? u.byHex.get(c.fleet.home ?? c.fleet.from) : undefined;
  return authorityOf(home ?? here);
}

/** Whether a letter covers an attack on a contact here, now: whose letter and against whom, or null. */
export function coverOf(g: GameState, u: Universe, here: World, c: { fleet?: { from: string; home?: string } }): { issuer: string; enemy: string } | null {
  const m = marqueNow(g);
  if (!m || g.ship.dark) return null;
  const space = authorityOf(here).id, owner = ownerOf(c, here, u).id;
  return m.against.includes(space) && m.against.includes(owner) ? { issuer: m.issuer, enemy: owner } : null;
}

/**
 * What the letter held makes of a contact, for Sensors: whether it covers an attack on her, and why or why not. Null
 * with no letter.
 */
export function coverText(g: GameState, u: Universe, here: World, c: { fleet?: { from: string; home?: string }; kind: string; derelict?: string; job?: string }): { covered: boolean; text: string } | null {
  const m = marqueNow(g);
  // Nothing to say of a wreck, a pirate (nobody's law protects her), or a ship a job sends us after (playtest, 17 December 2026).
  if (!m || c.derelict || c.kind === "Unknown" || c.job) return null;
  const space = authorityOf(here), owner = ownerOf(c, here, u);
  if (coverOf(g, u, here, c)) return { covered: true, text: `${cap(powers(m.issuer))} letter covers her: she is ${possessive(owner.name)}, in their space.` };
  const why = g.ship.dark ? "not while we run dark: a raider declares herself"
    : !m.against.includes(owner.id) ? `she is ${possessive(owner.name)}, and the letter is against ${m.against.map(powerName).join(" and ")}`
    : `she is ${possessive(owner.name)}, but this is ${possessive(space.name)} space, not theirs`;
  return { covered: false, text: `Not covered: ${why}. Attacking a lawful ship the letter doesn't cover voids it.` };
}

/** An attack the letter doesn't cover, on a lawful ship: the letter is void. */
export function voidMarque(g: GameState, why: string): GameState {
  const m = marqueNow(g);
  if (!m) return g;
  const { marque: _m, ...ship } = g.ship;
  return { ...g, ship: { ...ship, log: logged(g, `${cap(powers(m.issuer))} letter of marque is void: ${why}.`) } };
}

/**
 * Two crew for a prize: not at a console the ship needs, the least skilled at the posts first, and never the last of us
 * who can fly her; null if too few would be left to fly ours. Only those who can work count: not the dead, anyone out
 * cold, or anyone refusing duty (the user's, 16 December 2026).
 */
export function prizeCrewFrom(crew: readonly CrewMember[]): CrewMember[] | null {
  const aboard = crew.filter(canAct);
  if (aboard.length - PRIZE_CREW < 2) return null;
  const seat = new Map(Object.entries(seatsFor(aboard)).map(([s, k]) => [aboard[k!]!, s]));
  // Those the ship can best spare: not at a console she needs to fly, jump and see (playtest, 18 December 2026: four
  // aboard, all at consoles, and it sent the only pilot and the sensors hand), holding no post it can't do without, the
  // least skilled (the sensors with them: the user's, 17 December 2026).
  const needed = new Set(["piloting", "astrogation", "engineering", "sensors"]);
  const vital = new Set(["sensor-operator", "captain", "pilot", "astrogator", "engineer", "medic", "steward", "pilot-astrogator", "astrogator-engineer", "captain-pilot"]);
  const posts = (m: CrewMember) => [m.post, ...(m.posts ?? [])];
  const worth = (m: CrewMember) => (needed.has(seat.get(m) ?? "") ? 100 : seat.has(m) ? 10 : 0) + (posts(m).some((p) => vital.has(p)) ? 20 : 0)
    + Math.max(0, skillOf(m, "Pilot")) + Math.max(0, skillOf(m, "Engineer")) + Math.max(0, skillOf(m, "Gunner")) + Math.max(0, skillOf(m, "Electronics"));
  // Who can fly her: Pilot 0 or better, else whoever is at the helm. The last of them stays.
  const pilots = aboard.filter((m) => skillOf(m, "Pilot", "spacecraft") >= 0), flyers = pilots.length ? pilots : aboard.filter((m) => seat.get(m) === "piloting");
  const party: CrewMember[] = [];
  for (const m of [...aboard].sort((a, b) => worth(a) - worth(b))) {
    if (party.length === PRIZE_CREW) break;
    if (!flyers.includes(m) || flyers.some((f) => f !== m && !party.includes(f))) party.push(m);
  }
  return party.length === PRIZE_CREW ? party : null;
}

/** Why a prize can't be taken now, or null. */
export function prizeBar(g: GameState, crew: readonly CrewMember[], offer?: PrizeOffer): string | null {
  // Held for a court, nobody goes anywhere (playtest, 18 December 2026: two of the crew sailed off in a prize).
  const court = courtFirst(g);
  if (court) return court;
  if (offer?.stranded) return "She can't move under her own power, so she can't be sailed anywhere";
  if (offer?.wanted) return "A job of ours wants her destroyed, not taken";
  if (offer?.noJump) return `She can't jump (no jump drive, or hers destroyed), so she can't be sailed ${offer.outlaw ? "to a corsair base" : "to a prize court"}`;
  if (!prizeCrewFrom(crew)) return "Too few crew fit and willing to spare a prize crew of two";
  return null;
}

/** Take the offered ship as a prize: her prize crew sent aboard (the crew returned, to be saved by the caller). */
export function takePrize(g: GameState, crew: readonly CrewMember[]): { g: GameState; crew: CrewMember[] } | string {
  const ev = g.ship.event, o = ev?.prizeOffer;
  if (!ev || !o) return { g, crew: [...crew] };
  const why = prizeBar(g, crew, o);
  if (why) return why;
  const party = prizeCrewFrom(crew)!;
  const prize: Prize = { id: `${ev.id}|prize`, name: o.name, type: o.type, tons: o.tons, value: o.value, condition: o.condition, cargo: o.cargo,
    issuer: o.issuer, enemy: o.enemy, taken: g.date, crew: party.map((m) => m.name), ...(o.mission ? { mission: o.mission } : {}), ...(o.pirates ? { pirates: o.pirates } : {}), ...(o.outlaw ? { outlaw: true } : {}), ...(o.raid !== undefined ? { raid: o.raid } : {}) };
  const nextCrew = crew.map((m) => (party.includes(m) ? { ...m, away: o.name } : m));
  // Paid now, not by the court (the user's): her safe, as plunder, and a pirate crew's bounty.
  const forBounty = (o.pirates ?? 0) - (o.held ?? 0), bounty = forBounty > 0 ? forBounty * pirateBounty(ev.id) : 0;
  const paid = [o.purse ? `${cr(o.purse)} from her safe` : "", bounty ? `${o.held ? `the other ${forBounty === 1 ? "one" : forBounty} of her crew` : `her crew of ${forBounty}`} handed over for the bounty, ${cr(bounty)}` : ""].filter(Boolean).join("; ");
  const books = booked({ ...g.ship, books: booked(g.ship, "plunder", o.purse) }, "bounties", bounty);
  const line = o.mission ? `Took the ${o.type} ${o.name}: ${andList(party.map((m) => m.name))} go aboard her as the prize crew. She keeps company with us until she is handed in where the patron said.`
    : o.pirates ? `Took the ${o.type} ${o.name} as a prize: ${andList(party.map((m) => m.name))} go aboard her as the prize crew. She keeps company with us until she is handed in at a starport for her share.`
    : o.outlaw ? `Took the ${o.type} ${o.name}, with no letter of marque: her own people put off in her boats, and ${andList(party.map((m) => m.name))} go aboard her as the prize crew. She keeps company with us until she is sold at a corsair base.`
    : `Took the ${o.type} ${o.name} as a prize under ${powers(o.issuer)} letter: ${andList(party.map((m) => m.name))} go aboard her as the prize crew. She keeps company with us until one of ${powers(o.issuer)} prize courts condemns her.`;
  const said = paid ? `${line} ${cap(paid)}.` : line;
  return { g: withHud({ ...g, ship: { ...g.ship, event: undefined, credits: g.ship.credits + o.purse + bounty, books, prizes: [...(g.ship.prizes ?? []), prize], log: logged(g, said) } }, [said]), crew: nextCrew };
}

/**
 * A repairable derelict (encounters.ts, a 12 on the Salvage table) crewed home: a prize crew of two aboard her, sold
 * for salvage at any starport for a share of her value as a prize is (the user's pick 3a, 12 December 2026).
 */
export function crewFind(g: GameState, crew: readonly CrewMember[], id: string): { g: GameState; crew: CrewMember[] } | string {
  const d = derelictById(g, id);
  if (!d?.repairable) return { g, crew: [...crew] };
  const why = prizeBar(g, crew);
  if (why) return why;
  const party = prizeCrewFrom(crew)!;
  const prize: Prize = { id: `${d.id}|prize`, name: "derelict", type: d.kind, tons: d.tons, value: d.value, condition: Math.max(0.2, 1 + d.dm / 10), cargo: [],
    issuer: "salvage", enemy: "", taken: g.date, crew: party.map((m) => m.name), salvage: true };
  const nextCrew = crew.map((m) => (party.includes(m) ? { ...m, away: `the derelict ${d.kind}` } : m));
  const line = `${andList(party.map((m) => m.name))} go aboard the derelict ${d.kind} to bring her in: she keeps company with us until she's sold for salvage at a starport.`;
  return { g: withHud({ ...g, ship: { ...g.ship, derelicts: derelictsBut(g, id), prizes: [...(g.ship.prizes ?? []), prize], log: logged(g, line) } }, [line]), crew: nextCrew };
}

/** Whether the job a prize was hijacked for is over, so that nobody is waiting for her. */
export const jobOver = (g: GameState, p: Prize): boolean => !!p.mission && !(g.ship.patrons ?? []).some((x) => x.id === p.mission && x.taken && !x.done);

/** A prize let go: her prize crew back aboard, and she goes her way. */
export function letPrizeGo(g: GameState, crew: readonly CrewMember[], id: string): { g: GameState; crew: CrewMember[] } {
  const p = (g.ship.prizes ?? []).find((x) => x.id === id);
  if (!p) return { g, crew: [...crew] };
  return { g: { ...g, ship: { ...g.ship, prizes: (g.ship.prizes ?? []).filter((x) => x !== p), log: logged(g, `Let the ${p.type} ${p.name} go: ${andList(p.crew)} are back aboard.`) } }, crew: backAboard(crew, p.crew) };
}

/** Whether a prize court sits here for a prize: a class A or B starport of the power whose letter she was taken under. */
export function prizeCourtHere(g: GameState, w: World, p: Prize): string | null {
  if (p.mission) return jobOver(g, p) ? "The job she was taken for is over: let her go" : "Handed in where the patron said, not before a prize court";
  if (p.outlaw) return atCorsairBase(g) ? null : "Stolen: only a corsair base will buy her. Land at one";
  // At the starport, or docked at the system's naval or scout base: the authorities are there too (the user's, 15
  // December 2026). A corsair base is no court.
  const port = atStarport(g.ship.loc) || dockedBase(g) !== null;
  if (p.salvage || p.pirates) return port ? null : "Dock or land at a starport, or dock at a naval or scout base, first (not a corsair base)";
  if (authorityOf(w).id !== p.issuer) return `Only ${powers(p.issuer)} prize courts condemn her`;
  const cls = starportOf(w.uwp, w.seed).cls;
  if (cls !== "A" && cls !== "B") return "Prize courts sit at class A and B starports";
  if (!port) return "Dock or land at the starport, or dock at a naval or scout base, first";
  return null;
}

/** What a prize court (or a yard, for a derelict crewed home; or a corsair base, at its own share) pays for a ship: a share of her value by her condition, at least a fifth. */
export const prizeWorth = (value: number, condition: number, share = PRIZE_SHARE) => Math.round(value * share * Math.max(0.2, condition) / 1000) * 1000;

export function prizeAward(g: GameState, p: Prize, cargoValue: (c: Prize["cargo"][number]) => number): { ship: number; cargo: number; total: number } {
  const pays = prizeShare(g, p), ship = prizeWorth(p.value, p.condition, pays);
  // A prize's cargo at the court's share too (the user's, 15 December 2026: the pirate run was paid Cr493M in a year,
  // her cargo in full). A derelict's, crewed home, is ours whole, as salvage taken off her is.
  const share = p.salvage ? 1 : pays;
  const cargo = Math.round(p.cargo.reduce((t, c) => t + cargoValue(c), 0) * share / 1000) * 1000;
  return { ship, cargo, total: ship + cargo };
}

/**
 * How many 1D the court rolls for her, taking the lowest, in days: one; another at a naval or scout base (the user's,
 * 15 December 2026); another for each level of our standing with the world's power (honours.ts bestAt, the user's pick
 * 4a, 21 December 2026), not for a ship sold as salvage or to corsairs.
 */
export const courtDice = (g: GameState, u: Universe, w: World, p: Prize): number =>
  1 + (dockedBase(g) ? 1 : 0) + (p.salvage || p.outlaw ? 0 : bestAt(g, u, w));
/** The court's time as a button shows it. */
export const courtTime = (n: number): string => (n === 1 ? "1D days" : `1D days, the lowest of ${n}`);

/** The prize court condemns her: the award paid, her prize crew back aboard (the crew returned, to be saved by the caller). */
export function condemnPrize(g: GameState, u: Universe, w: World, crew: readonly CrewMember[], id: string, cargoValue: (c: Prize["cargo"][number]) => number): { g: GameState; crew: CrewMember[] } | string {
  const p = (g.ship.prizes ?? []).find((x) => x.id === id);
  if (!p) return { g, crew: [...crew] };
  const why = prizeCourtHere(g, w, p);
  if (why) return why;
  const a = prizeAward(g, p, cargoValue);
  const back = backAboard(crew, p.crew);
  const line = p.salvage ? `Sold the salvaged ${p.type} at ${w.name}: ${cr(a.ship)} for her (${Math.round(p.condition * 100)}% sound)${a.cargo ? ` and ${cr(a.cargo)} for her cargo` : ""}.`
    : `${p.outlaw ? `The corsairs at ${w.name} bought` : `${possessive(w.name)} ${p.pirates ? "authorities" : "prize court"} condemned`} the ${p.type} ${p.name}: ${cr(a.ship)} for the ship${p.condition < 1 ? ` (${Math.round(p.condition * 100)}% sound)` : ""}${a.cargo ? ` and ${cr(a.cargo)} for her cargo` : ""}, ${cr(a.total)} in all. Her prize crew are back aboard.`;
  const sold = { ...g, ship: { ...g.ship, credits: g.ship.credits + a.total, prizes: (g.ship.prizes ?? []).filter((x) => x !== p) } }, next = p.outlaw ? corsairsHear(sold, "ship") : sold;
  // The lowest of so many 1D, in days (courtDice).
  const days = Math.min(...Array.from({ length: courtDice(g, u, w, p) }, (_, i) => spanD(1, i ? rng(p.id, "court", i + 1) : rng(p.id, "court"))));
  return { g: paidWhenDone(g, next, "prizes", line, { kind: "prizeCourt", label: p.outlaw ? "Selling the stolen ship" : PRIZE_COURT, hours: days * 24 }), crew: back };
}

/** A cargo's worth at base price, for a prize's list (the court pays what it fetches at the port). */
export const cargoBase = (c: { d66: number; tons: number }) => (GOODS.find((x) => x.d66 === c.d66)?.base ?? 0) * c.tons;

export { powerName };

/**
 * Whether the ship may dock at a world's base, and on whose word (house rule, the user's): someone aboard who served
 * in that service (any navy's: the crew's records don't say whose), or a letter of marque from the world's power. With
 * the universe, our honours with the service in the polity open its bases too (honours.ts, the user's, 18 December 2026), and with the
 * Scouts the naval bases they work out of (the user's, 26 December 2026).
 */
export function baseAccess(g: GameState, w: World, kind: BaseKind, crew: readonly CrewMember[], u?: Universe): { ok: true; by: string } | { ok: false; why: string } {
  // A Navy job let down no longer closes a base to us: it counts against us on Naval Intelligence's table instead
  // (patrons.ts navalStanding; the user's, 16 December 2026).
  // The contract given here first, as its safe conduct goes by (missions.ts safeConductAt).
  const auth = authorityOf(w), contract = safeConductAt(g, w.at, kind) ?? contractWith(g, auth.id);
  // Clean to start with (house rule, the user's, 4 December 2026): a Warning or an extradition request with this
  // power keeps the ship out of its bases, unless she holds its contract.
  const law = lawNow(g, auth);
  if ((law.warning || law.wanted) && !contract) return { ok: false, why: `Closed to us: ${auth.name} has ${law.warning ? "a Warning" : "an extradition request"} out on us` };
  if (contract) return { ok: true, by: `our contract with ${contract.who} (${contract.title})` };
  const by = u && vouchedBy(g, u, w, kind);
  if (by) return { ok: true, by: `our name as ${honourTitle(by, levelAt(g, u, w, by))} in ${auth.name}` };
  const vet = crew.find((c) => served(c, SERVICE[kind]));
  if (vet) return { ok: true, by: `${vet.name}, ex-${kind === "naval" ? (served(vet, ["marine"]) && !served(vet, ["navy"]) ? "Marines" : "Navy") : "Scouts"}` };
  const m = marqueNow(g);
  if (m && m.issuer === authorityOf(w).id) return { ok: true, by: `our letter of marque from ${m.name}` };
  return { ok: false, why: `Restricted: only for those who served in the ${kind === "naval" ? "Navy or the Marines" : "Scouts"}, a ship in good standing with them (ten jobs for one of their contacts, or twenty among them all), or one holding ${possessive(authorityOf(w).name)} letter of marque` };
}
