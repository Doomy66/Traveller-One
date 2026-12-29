/**
 * The company's name for work on foot (the user's, 28 December 2026: a mercenary reputation "that would gate the higher reward
 * missions", that time doesn't take away but deaths and replacements do). Each of the crew has their own record: a job on foot
 * they went on, that came off, and that they came back from is worth 1 to 4 points by its grade. The company's name is the
 * average of those we would send, up to eight; so somebody new brings it down, and a veteran's points go with them.
 */
import type { CrewMember } from "../crew";
import type { GameState } from "../game";
import { dayOf } from "../calendar";
import { andList } from "../text";
import { defenceOf } from "../combat/game";
import { GRADES, type Grade, type Match } from "../sitejobs";
import { ourOwn, type Fight } from "./fight";
import { trained } from "./people";
import { jobLevel, wouldSend } from "./strength";

/** The name from which each grade of job is offered. */
export const NAME_FROM: Readonly<Record<Grade, number>> = [0, 0, 5, 15];
/** The most anybody's record comes to: past it a veteran or two would carry any number of new hands. */
const MOST = 20;
const POINTS = (grade: Grade | undefined): number => (grade ?? 1) + 1;
const withPoints = (m: CrewMember, points: number): CrewMember => ({ ...m, foot: { points: Math.min(MOST, (m.foot?.points ?? 0) + points), jobs: (m.foot?.jobs ?? 0) + 1 } });

/** The crew once a job on foot of that grade has come off: those of ours who went, and are alive, have it on their record. */
export function wentWell(crew: readonly CrewMember[], s: Fight, grade: Grade | undefined): CrewMember[] {
  const went = new Set(ourOwn(s).map((f) => f.name));
  return crew.map((m) => (went.has(m.name) && !m.dead ? withPoints(m, POINTS(grade)) : m));
}
/** The company's name: the average record of those we would send, to one decimal place. */
export function companyName(g: GameState, crew: readonly CrewMember[]): number {
  const sent = wouldSend(g, crew);
  return sent.length ? Math.round((10 * sent.reduce((t, x) => t + (x.m.foot?.points ?? 0), 0)) / sent.length) / 10 : 0;
}
/** The hardest grade of job a name brings. */
export const mostFor = (name: number): Grade => ([3, 2, 1] as const).find((x) => name >= NAME_FROM[x]) ?? 0;
/** What we are offered on foot: what we are a match for, and no harder than our name brings. */
export const jobMatch = (g: GameState, crew: readonly CrewMember[]): Match => ({ level: jobLevel(g, crew), most: mostFor(companyName(g, crew)), guns: defenceOf(g, crew) });

/** Said in the log when a job on foot has come off: what our name is now, and what it newly brings. */
export function nameSaid(g: GameState, before: readonly CrewMember[], after: readonly CrewMember[]): string {
  const name = companyName(g, after), was = companyName(g, before), most = mostFor(name);
  return `Our name for work on foot is ${name === was ? "still " : ""}${name}${name === was ? "" : ` now, ${name > was ? "up" : "down"} from ${was}`}${most > mostFor(was) ? `: we will be offered jobs ${GRADES[most]!.text}` : ""}.${heldBack(g, after)}`;
}

/** Whom a name is the average of, and who of them brings it down: somebody new, as a rule. */
function heldBack(g: GameState, crew: readonly CrewMember[]): string {
  const sent = wouldSend(g, crew).map((x) => x.m), name = companyName(g, crew), new1 = sent.filter((m) => (m.foot?.points ?? 0) <= name - 3);
  return sent.length < 2 ? "" : ` It is the average of the ${sent.length} we would send${new1.length ? `, and ${andList(new1.map((m) => `${m.name} (${m.foot?.points ?? 0})`))} ${new1.length === 1 ? "brings" : "bring"} it down` : ""}.`;
}
/** The company's name in words, and what the next grade of job needs. */
export function companyText(g: GameState, crew: readonly CrewMember[]): string {
  const name = companyName(g, crew), next = ([2, 3] as const).find((x) => name < NAME_FROM[x]);
  return `Our name for work on foot: ${name}.${heldBack(g, crew)} ${next ? `Jobs ${GRADES[next]!.text} are offered from ${NAME_FROM[next]}.` : "It brings us jobs of every kind."}`;
}

/** In ship.repaired once a crew from before there were records has been given theirs. */
export const CREDITED = "jobs on foot credited";
/** Those aboard given the jobs on foot already done, who went on each not being known: everybody who can fight and was aboard by then. */
export function creditedCrew(g: GameState, crew: readonly CrewMember[]): CrewMember[] {
  const done = [...(g.ship.patrons ?? []).flatMap((p) => (p.taken && p.mission.site?.got ? [{ date: p.mission.site.got, grade: p.mission.site.grade }] : [])),
    ...(g.ship.corsairs ?? []).flatMap((c) => (c.back ? [{ date: g.date, grade: undefined }] : []))];
  return crew.map((m) => (m.dead || !trained(m) ? m : done.filter((x) => !m.joined || dayOf(m.joined) <= dayOf(x.date)).reduce((a, x) => withPoints(a, POINTS(x.grade)), m)));
}
