/**
 * How the corsairs take to us (the user's, 24 December 2026, after the Drinaxian Companion's faction table, p17, which
 * runs from -6 to +6 with what each step means left to the Referee; the figures here are house rules). One standing with
 * all of them: word gets round between the bases. It belongs to the crew, so it stays with them in another ship.
 *
 * Up: a job done for a base (+2), a stolen ship sold to one (+2), stolen goods sold to one (+1, once in four weeks), and
 * while a Warning is out on us anywhere, +2 (p76: a Warning "may actually open doors" among pirates). Down: a fight won
 * against pirates (-1, however many ships), and a job done against them (-2). It fades a point every 90 days, as the
 * ship's name as a pirate does (law.ts).
 *
 * - Well liked (+5): 1.5% for a stolen ship rather than 1% (marque.ts), and DM+2 asking round at a base (bases.ts).
 * - Disliked (-3): a toll to land, and no work (askround.ts, missionplay.ts callBlock).
 * - Hated (-8): no landing, and a base we have found sends its ships out for us (basedefence.ts).
 */
import { addDays, dayOf, periodOf } from "./calendar";
import type { GameState } from "./game";
import { lawIds, lawNow } from "./law";
import { SHIP } from "./ship";
import { loggedOn } from "./shiplog";
import { signed } from "./text";

export interface CorsairName {
  value: number;
  /** When its next 90 days began. */
  date: string;
  /** The last thing they heard of us. */
  last: string;
  /** The step as the log last told it. */
  told?: CorsairStep;
  /** The four weeks stolen goods last counted in. */
  goods?: number;
}
export type CorsairStep = "liked" | "known" | "disliked" | "hated";

const FADE_DAYS = 90, MOST = 10, WARNING = 2;
export const LIKED = 5, DISLIKED = -3, HATED = -8;
/** What each thing we do is worth with them. */
const WORTH = { job: 2, ship: 2, goods: 1, beaten: -1, against: -2, raid: -4 } as const;

/** What we have earned with them, as it stands today, faded; and when its next 90 days began. */
function earned(g: GameState): { value: number; date: string } {
  const n = g.ship.corsairName;
  if (!n) return { value: 0, date: g.date };
  const steps = Math.max(0, Math.floor((dayOf(g.date) - dayOf(n.date)) / FADE_DAYS)), size = Math.max(0, Math.abs(n.value) - steps);
  return size ? { value: Math.sign(n.value) * size, date: addDays(n.date, steps * FADE_DAYS) } : { value: 0, date: g.date };
}

/** A Warning out on us, with any power. */
const warned = (g: GameState): boolean => lawIds(g).some((id) => !!lawNow(g, id).warning);

/** Our standing with the corsairs now. */
export const corsairStanding = (g: GameState): number => earned(g).value + (warned(g) ? WARNING : 0);

export function corsairStep(g: GameState): CorsairStep {
  const v = corsairStanding(g);
  return v >= LIKED ? "liked" : v <= HATED ? "hated" : v <= DISLIKED ? "disliked" : "known";
}
export const corsairsLike = (g: GameState): boolean => corsairStep(g) === "liked";
export const corsairsHate = (g: GameState): boolean => corsairStep(g) === "hated";
/** Disliked or worse: no work for us. */
export const corsairsShun = (g: GameState): boolean => corsairStanding(g) <= DISLIKED;

/** Something done that the corsairs hear of. */
export function corsairsHear(g: GameState, what: keyof typeof WORTH): GameState {
  const n = g.ship.corsairName, period = periodOf(g.date);
  if (what === "goods" && n?.goods === period) return g;
  const was = earned(g), value = Math.max(-MOST, Math.min(MOST, was.value + WORTH[what]));
  return { ...g, ship: { ...g.ship, corsairName: { ...n, value, date: was.value ? was.date : g.date, last: g.date, ...(what === "goods" ? { goods: period } : {}) } } };
}

/** What a job done does to it: one for a corsair base, or one against pirates; nothing for any other. */
export function corsairsHearJob(g: GameState, p: { station?: string; mission: { kind: string; target?: { goal: string } } }): GameState {
  if (p.station === "corsair") return corsairsHear(g, "job");
  const { kind, target } = p.mission;
  return kind === "anti" || kind === "hunt" || target?.goal === "pirate" ? corsairsHear(g, "against") : g;
}

/** The toll to land at a base while they dislike us, Cr5,000 for each 100 tons of the ship; 0 otherwise. */
export const corsairToll = (g: GameState): number => (corsairStep(g) === "disliked" ? Math.ceil(SHIP.tons / 100) * 5_000 : 0);

export const STEP_TEXT: Readonly<Record<CorsairStep, { name: string; means: string }>> = {
  liked: { name: "well liked", means: "1.5% for a stolen ship and her cargo rather than 1%, and DM+2 asking round for work at their bases" },
  known: { name: "neither liked nor disliked", means: "their bases deal with us as with anyone" },
  disliked: { name: "disliked", means: "a toll to land at their bases, and no work there" },
  hated: { name: "hated", means: "no landing at their bases, and a base we have found sends its ships out for us" },
};

/** The log's line when the step has changed since it last told it, on the day it did; null if it hasn't. */
export function corsairNews(g: GameState): GameState | null {
  const step = corsairStep(g), n = g.ship.corsairName, told = n?.told ?? "known";
  // A Warning alone never makes a step: nothing to tell without something done.
  if (!n || step === told) return null;
  let back = 0;
  while (dayOf(g.date) - back > dayOf(n.last) && corsairStep({ ...g, date: addDays(g.date, -back - 1) }) === step) back++;
  const { name, means } = STEP_TEXT[step];
  const line = `Word among the corsairs: we are ${name} (${signed(corsairStanding(g))}). ${means.charAt(0).toUpperCase()}${means.slice(1)}.`;
  return { ...g, ship: { ...g.ship, corsairName: { ...n, told: step }, log: loggedOn(g, addDays(g.date, -back), line) } };
}
