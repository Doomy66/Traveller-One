/**
 * Expert software (Core p110): a package that mimics one skill. Someone using it checks as if they had the skill at
 * the package's level less one, or with DM+1 if they have it already; only checks made with INT or EDU (skills.ts
 * handOf). It needs an Intelligent Interface: on a ship, the design's Intellect package. Expert/1, /2 and /3 cost
 * Cr1,000, Cr10,000 and Cr100,000, need TL11, 12 and 13, and take 1, 2 and 3 of the computer's bandwidth.
 *
 * Sold beside the ship software, at class A and B starports (Engineering's Refits and software tab). Bought, they are
 * the crew's, as the other software bought is. They run after the ship software, in the order listed, each if the
 * computer has the bandwidth left for it. Core p110's limit on the hardest check an Expert can attempt (Difficult 10+
 * at Expert/1) is not applied: the ship's checks that use these skills are Average (8+).
 *
 * The skills are those the game's checks make with INT or EDU.
 */
import { cr } from "./text";
import { type GameState } from "./game";
import { SHIP } from "./ship";
import { bandwidthUsed } from "./software";
import { logged } from "./shiplog";
import { booked } from "./books";
import { courtFirst } from "./tasks";

export const EXPERT_SKILLS: readonly string[] = [
  "Admin", "Advocate", "Astrogation", "Broker", "Diplomat",
  "Electronics (comms)", "Electronics (computers)", "Electronics (sensors)",
  "Engineer (j-drive)", "Engineer (life support)", "Engineer (m-drive)", "Engineer (power)",
  "Mechanic", "Medic", "Profession (belter)", "Science (planetology)", "Streetwise",
];

const RULE = [undefined, { tl: 11, cost: 1_000 }, { tl: 12, cost: 10_000 }, { tl: 13, cost: 100_000 }] as const;
export const EXPERT_LEVELS = [1, 2, 3] as const;

/** Whether the ship's computer can run Expert software: it needs the Intellect package (an Intelligent Interface), which costs nothing and takes no bandwidth from TL11 (Core p110), so any ship built at that has it. */
export const canRunExperts = (): boolean => SHIP.tl >= 11 || SHIP.software.some((x) => x.software === "intellect");

/** The Expert packages owned, by skill. */
export const expertsOwned = (g: GameState): Record<string, number> => g.ship.experts ?? {};

/** The computer's bandwidth left beside the ship software running. */
const roomBeside = (g: GameState) => SHIP.processing - bandwidthUsed(g);

/** What runs now, by skill: each package owned, in the list's order, while the computer has the bandwidth for it. */
export function expertsRunning(g: GameState): Record<string, number> {
  if (!canRunExperts()) return {};
  const owned = expertsOwned(g), out: Record<string, number> = {};
  let free = roomBeside(g);
  for (const s of EXPERT_SKILLS) {
    const l = owned[s];
    if (l && l <= free) { out[s] = l; free -= l; }
  }
  return out;
}

/** The bandwidth the Expert packages running take. */
export const expertBandwidth = (g: GameState): number => Object.values(expertsRunning(g)).reduce((t, l) => t + l, 0);

export interface ExpertOffer { skill: string; level: number; label: string; tl: number; bandwidth: number; cost: number; why?: string; owned?: boolean }

/** Every Expert package for sale here, each with its price and why it can't be had, if it can't. */
export function expertOffers(g: GameState, tl: number, surcharge = 1): ExpertOffer[] {
  const owned = expertsOwned(g), running = expertsRunning(g);
  const free = roomBeside(g) - expertBandwidth(g);
  return EXPERT_SKILLS.flatMap((skill) => EXPERT_LEVELS.map((level) => {
    const r = RULE[level]!, cost = Math.round(r.cost * surcharge), have = owned[skill] ?? 0;
    const label = `Expert ${skill}/${level}`;
    if (have >= level) return { skill, level, label, tl: r.tl, bandwidth: level, cost, owned: have === level, why: have === level ? "In the list aboard" : `Expert ${skill}/${have} owned` };
    const more = level - (running[skill] ?? 0);
    const why = !canRunExperts() ? "The ship's computer has no Intellect package to run it"
      : r.tl > tl ? `Needs TL${r.tl}; this world is TL${tl}`
      : more > free ? `Needs ${level} bandwidth; the computer (Processing ${SHIP.processing}) has ${Math.max(0, free)} left beside what runs: switch a package off to make room`
      : cost > g.ship.credits ? "Not enough credits" : undefined;
    return { skill, level, label, tl: r.tl, bandwidth: level, cost, ...(why ? { why } : {}) };
  }));
}

/** Buy an Expert package: it replaces a lower level of the same skill. */
export function buyExpert(g: GameState, skill: string, level: number, tl: number, surcharge = 1): GameState | string {
  const o = expertOffers(g, tl, surcharge).find((x) => x.skill === skill && x.level === level), court = courtFirst(g);
  if (court) return `${court}.`;
  if (!o || o.why) return `${o?.why ?? "That isn't sold here"}.`;
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - o.cost, books: booked(g.ship, "software", -o.cost), experts: { ...expertsOwned(g), [skill]: level },
    log: logged(g, `Bought ${o.label} for the ship's computer: ${cr(o.cost)}.`) } };
}

/** What a package does, for the shop: "Medic checks with INT or EDU: as Medic 1 without the skill, DM+1 with it". */
export const expertDoes = (skill: string, level: number): string =>
  `${skill} checks with INT or EDU: as ${skill} ${level - 1} without the skill, DM+1 with it`;
