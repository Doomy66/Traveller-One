/**
 * Asking round for work and rumours (patrons.ts), at a port or a base: one roll for the 1D hours it takes.
 */
import { type GameState } from "./game";
import type { CrewMember } from "./crew";
import type { Universe, World } from "./universe";
import { jobMatch } from "./ground/company";
import { workHand, workTries, WORK_TARGET, rumourAt, navalPatronAt, servicePatronAt, corsairPatronAt, patronAt, workKey, rumourHud } from "./patrons";
import { inPort } from "./ashore";
import { baseWorkDM, scoutsAtNaval, stationHere } from "./bases";
import { dice } from "./seeded";
import { andList } from "./text";
import { check, describeCheck, spanD } from "./rules";
import { handDMs } from "./skills";
import { moraleDM } from "./payroll";
import { routeStopsOf } from "./route";
import { addTask } from "./tasks";
import { logDate } from "./shiplog";
import { heroAt } from "./honours";
import { corsairsShun } from "./corsairstanding";

/** The task's label. */
const ASKING = "Asking round for work and rumours";

/** Whether there is anybody here to ask: not on a world where nobody lives, but for a base (playtest, 27 December 2026). */
export const nobodyToAsk = (g: GameState, here: World): boolean => !here.profile.population && !stationHere(g);
/**
 * Asking round here: rolled now, known when the 1D hours are up; a rumour heard goes up on the HUD. `picked`: the
 * destination chosen at Astrogation, for the jobs on our way.
 */
export function askRound(g0: GameState, crew: readonly CrewMember[], u: Universe, here: World, picked: string | null): GameState {
  if (nobodyToAsk(g0, here)) return g0;
  const hand = workHand(inPort(g0, crew)), tries = workTries(g0, here);
  // The tries this month in the seed: two asks queued at the same hour (the clock not yet moved on) gave the same
  // seed, and two patrons the same id, so taking one took the other's job (Rhea Strand's for Corin Dellacroix's).
  const seed = `${g0.ship.crewSeed}|${here.at}|${g0.date}|${g0.hour.toFixed(3)}|ask${tries ? `|${tries}` : ""}`;
  const bdm = baseWorkDM(g0, crew), station = stationHere(g0);
  // A hero in the news here (honours.ts heroAt; the user's, 18 December 2026): patrons seek the ship out, DM+1.
  const hero = heroAt(g0, u, here) ? [{ label: "a hero in the news here", dm: 1 }] : [];
  const c = check(`Asking round at ${here.name}${station ? ` ${station} base` : ""} (${hand.name})`, WORK_TARGET, [...handDMs(hand), { label: "tries here this month", dm: -tries }, { label: "crew unpaid", dm: moraleDM(g0) }, ...(bdm.dm ? [{ label: bdm.why, dm: bdm.dm }] : []), ...hero], "Asking round");
  const r = c.success ? rumourAt(u, g0, here, seed) : null;
  // At a naval base, Naval Intelligence; at a scout base, a Scout Service survey; at a corsair base, work for those
  // outside the law; else the startown's patrons.
  // Half their jobs go somewhere on the route plotted, if there is one (patrons.ts onRoute).
  const route = c.success && c.effect >= 2 ? routeStopsOf(u, g0, picked) : [];
  // At a naval base of a power with no scout bases, one or the other, evenly (bases.ts scoutsAtNaval).
  const scout = station === "scout" || (station === "naval" && scoutsAtNaval(u, here) && dice(seed, "which service").d6() <= 3);
  const level = jobMatch(g0, crew);
  const met = (from: string) => (scout ? servicePatronAt("scout", u, g0, here, from, crew, route, undefined, c.effect, level)
    : station === "naval" ? navalPatronAt(u, g0, here, from, crew, route, undefined, c.effect, level)
    : station === "corsair" ? (corsairsShun(g0) ? "nobody here will hire a ship the corsairs dislike" : corsairPatronAt(u, g0, here, from, route)) : patronAt(u, g0, here, from, false, route, undefined, level));
  const asked = c.success && c.effect >= 2, p0 = asked ? met(seed) : null;
  // Naval Intelligence's officer may have a job we're not up to (patrons.ts navalPatronAt): said, but no job.
  const p = typeof p0 === "string" ? null : p0;
  // Work on foot comes up twice as often as the tables have it (the user's, 29 December 2026): somebody else here, whose job
  // counts only if it is on foot, beside the first's and not in its place.
  const q0 = asked ? met(`${seed}|on foot`) : null, q = q0 && typeof q0 !== "string" && q0.mission.kind === "site" && q0.who !== p?.who ? q0 : null;
  const key = workKey(g0, here), jobs = [p, q].filter((x) => !!x);
  const line = `${describeCheck(c)}: ${!c.success ? "nothing worth hearing" : [r ? "a rumour" : "nothing new", jobs.length ? `and ${andList(jobs.map((x) => `${x.who} (${x.title})`))} ${jobs.length > 1 ? "each have" : "has"} a job for us (Contacts)` : typeof p0 === "string" ? `and ${p0}` : ""].filter(Boolean).join(" ")}.`;
  return addTask({ ...g0, ship: { ...g0.ship, workTries: { ...(g0.ship.workTries ?? {}), [key]: tries + 1 } } },
    { kind: "ask", label: ASKING, hours: spanD(1), hud: true, log: `${logDate(g0)} ${line}`, heard: { ...(r ? { rumour: r, hud: rumourHud(r) } : {}), ...(jobs[0] ? { patron: jobs[0] } : {}), ...(jobs[1] ? { also: jobs[1] } : {}) } });
}
