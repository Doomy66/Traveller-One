/**
 * Being inspected on coming in (High Guard pp125-128): 2D, 8+, with the book's DMs for the world, rolled once a visit as
 * the ship arrives at a starport with a security force, or at a naval base's station, where the Navy does it. The user's
 * pick (23 December 2026) in place of the game's own customs roll of 11+, which took no account of the world.
 *
 * The book has no table for how long one takes: "a few minutes", "hours or even an entire day", most of them superficial,
 * a high-tech world only scanning the ship unless something looks wrong. So (house rule, the user's, the same day): a scan
 * and no delay at TL12 or more, 1D x 10 minutes aboard at TL8 to 11, 1D hours at TL7 or less, and a thorough search of 4D
 * hours when something is wrong: contraband found, an Advisory out on us, a black-listed ship, or a Red Zone.
 */
import type { GameState } from "../game";
import type { Universe, World } from "../universe";
import type { CrewMember } from "../crew";
import type { Dice } from "../seeded";
import { hasNavalBase } from "../bases";
import { authorityOf, lawNow } from "../law";
import { renownAt } from "../honours";
import { byHand, bestHand, chance, handDMs, type DM } from "../skills";
import { rollFor } from "../rolling";
import { spanD } from "../rules";
import { possessive, signed } from "../text";

/** Inspected on this or more. */
export const INSPECTED = 8;
/** A world of this TL only scans the ship; one of the lower goes through her faster than by hand. */
const SCAN_TL = 12, INSTRUMENT_TL = 8;
/** Pulling rank (p128): Difficult (10+) Diplomat on EDU or Average (8+) on SOC, so EDU is two worse against the 8. */
const RANK = 8, RANK_EDU = -2;

const blacklisted = (g: GameState): boolean => (g.ship.quirks ?? []).includes("blacklisted");

/** The book's DMs for a world (p127). War and the like (+1) isn't something the game keeps. */
export function inspectionDMs(w: World): DM[] {
  const { population: pop, law, government: gov } = w.profile;
  return [
    { label: "few people", dm: pop <= 5 ? -2 : 0 },
    { label: `Law Level ${law}`, dm: law <= 2 ? -2 : law <= 5 ? -1 : law <= 9 ? 0 : 2 },
    { label: "its government", dm: gov === 7 || gov >= 10 ? 1 : 0 },
    { label: "naval base", dm: hasNavalBase(w) ? 1 : 0 },
    { label: w.zone === "R" ? "Red Zone" : "Amber Zone", dm: w.zone === "R" ? 4 : w.zone === "A" ? 2 : 0 },
  ].filter((d) => d.dm);
}

/** Those and our own: a black-listed ship (+2, house rule), and our renown in the polity in our favour (honours.ts). */
function ourDMs(g: GameState, u: Universe | undefined, w: World): DM[] {
  return [...inspectionDMs(w), { label: "black-listed", dm: blacklisted(g) ? 2 : 0 }, { label: "renown", dm: -renownAt(g, u, w) }].filter((d) => d.dm);
}

const sum = (dms: readonly DM[]): number => dms.reduce((t, d) => t + d.dm, 0);

/** The chance (0 to 1) of being inspected on arriving here, where there is anybody to do it. */
export const inspectionChance = (g: GameState, w: World, u?: Universe): number => chance(sum(ourDMs(g, u, w)), INSPECTED);

/** What is wrong before they look at her, for a thorough search from the start; null if nothing. An Advisory issued on us: a hull built for piracy alone only makes the search harder (law.ts advisoryDM). */
export function suspectFor(g: GameState, w: World): string | null {
  return lawNow(g, authorityOf(w)).advisory ? "the Advisory out on us" : blacklisted(g) ? "the ship is black-listed" : w.zone === "R" ? "this is a Red Zone" : null;
}

/** An inspection called: the roll in words, how it is done, and its hours aboard (none for a scan). `more`: the hours of the thorough search that follows if it finds something. */
export interface Inspection { roll: string; kind: "scan" | "routine" | "thorough"; hours: number; more: number; why?: string }

/** Whether she is inspected on arriving, and how. Null: they let her by. */
export function inspectionOf(g: GameState, u: Universe, w: World, d: Dice): Inspection | null {
  const dms = ourDMs(g, u, w), rolled = d.roll(2), total = rolled + sum(dms);
  if (total < INSPECTED) return null;
  const thorough = spanD(4, d.random), why = suspectFor(g, w), tl = w.profile.tech;
  const roll = `2D ${rolled}${dms.map((m) => ` ${signed(m.dm)} ${m.label}`).join("")}${dms.length ? ` = ${total}` : ""} against ${INSPECTED}+`;
  if (why) return { roll, kind: "thorough", hours: thorough, more: 0, why };
  if (tl >= SCAN_TL) return { roll, kind: "scan", hours: 0, more: thorough };
  return { roll, kind: "routine", hours: spanD(1, d.random) * (tl >= INSTRUMENT_TL ? 1 / 6 : 1), more: thorough };
}

/** Our best Diplomat pulls rank to keep a routine inspection off the ship (p128): what came of it, for the log. */
export function pullRank(crew: readonly CrewMember[], who: string, d: Dice): { ok: boolean; text: string } {
  const soc = bestHand(crew, { skill: "Diplomat", stats: ["SOC"] }), edu = bestHand(crew, { skill: "Diplomat", stats: ["EDU"] });
  const byEdu = byHand({ dm: soc.dm, level: soc.level }, { dm: edu.dm + RANK_EDU, level: edu.level }) > 0, h = byEdu ? edu : soc, target = byEdu ? RANK - RANK_EDU : RANK;
  const total = rollFor(`Pulling rank to keep ${who} off the ship (${h.name})`, target, handDMs(h), d.roll(2), "Pulling rank") + h.dm, ok = total >= target;
  const name = h.name === "nobody" ? "the captain" : h.name;
  return { ok, text: `${possessive(name)} Diplomat (${byEdu ? "EDU" : "SOC"}, ${total} against ${target}+) ${ok ? `kept ${who} off the ship` : `didn't keep ${who} off the ship`}` };
}
