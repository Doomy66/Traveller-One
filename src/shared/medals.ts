/**
 * The crew's side of honours (honours.ts; the user's design, 18 December 2026): a medal owed pinned on a crew member
 * of the captain's choice, and the Scouts' training given to one.
 *
 * - A medal is +1 SOC. One of each medal (by its name) to a person. A characteristic goes no higher than 15, and an
 *   increase past it is lost (Core, characteristics), so a member at 15 may still wear it for no gain.
 * - Scout training is a level of Astrogation, Pilot (spacecraft) or Electronics (sensors), to 4 at most, within the
 *   3 x (INT + EDU) levels a Traveller may hold in all (Char-Gen's raiseSkill, as a term aboard has it).
 *
 * The change is made on their Char-Gen character and the record made again from it (ageing.ts travellerOf, crew.ts
 * withTraveller), so the UPP, the DMs, the sheet (its noble title too) and their history all follow.
 */
import type { GameState } from "./game";
import { raiseSkill, type Traveller } from "@chargen/engine/character";
import { rolesOf, skillOf, statScore, withTraveller, type CrewMember } from "./crew";
import { travellerOf, ageNow } from "./ageing";
import { memberKey, rekeyMember } from "./funds";
import { medalName, type Service } from "./honours";
import { oneWorld, powerName } from "./polity";
import { logged } from "./shiplog";
import { cap } from "./text";
import { servesIn } from "./bases";

type Owed = NonNullable<GameState["ship"]["medalsOwed"]>[number];
type TrainingOwed = NonNullable<GameState["ship"]["trainingOwed"]>[number];

/** A characteristic's most (Core): past it, an increase is lost. */
export const SOC_MAX = 15;
/** A skill's most, as Char-Gen holds them (Core p18). */
export const SKILL_MAX = 4;

/** The skills the Scouts train in (the user's): Pilot as the ship flies, Electronics on the sensors. */
export const TRAINING: readonly { skill: string; spec?: string; label: string }[] = [
  { skill: "Astrogation", label: "Astrogation" },
  { skill: "Pilot", spec: "spacecraft", label: "Pilot (spacecraft)" },
  { skill: "Electronics", spec: "sensors", label: "Electronics (sensors)" },
];

/** A medal owed by its name ("the Imperial Navy Star"). */
export const owedName = (o: Owed): string => medalName(o.auth, o.name, o.service, o.level);

/** Whose base a medal or training is from: the contact's, or the polity's if the contact is no longer ours. */
function placeOf(g: GameState, who: string, service: Service, polity: string | null): string {
  const r = (g.ship.regulars ?? []).find((x) => x.who === who && servesIn(x) === service), base = `${r?.station ?? service} base`;
  return r ? `the ${base} at ${r.where}` : `a ${base}${polity ? ` in ${polity}` : ""}`;
}
export const medalPlace = (g: GameState, o: Owed): string => placeOf(g, o.from, o.service, o.name);
/** The training owed names only the authority: a power's name, else none (a world's own government, "@hex"). */
export const trainingPlace = (g: GameState, o: TrainingOwed): string => placeOf(g, o.from, "scout", o.name ?? (oneWorld(o.auth) ? null : powerName(o.auth)));

/** Those at a ceremony to be chosen: the living crew aboard (not away on a prize), the captain first, by index. */
function present(crew: readonly CrewMember[]): number[] {
  const captain = (m: CrewMember) => (rolesOf(m).some((p) => p.startsWith("captain")) ? 0 : 1);
  return crew.map((_, i) => i).filter((i) => !crew[i]!.dead && !crew[i]!.away).sort((a, b) => captain(crew[a]!) - captain(crew[b]!) || a - b);
}

/** Who may wear a medal: those present not already wearing one of its name, the captain first, by index. */
export function wearersOf(crew: readonly CrewMember[], medal: string): number[] {
  return present(crew).filter((i) => !crew[i]!.medals?.some((x) => x.name === medal));
}

/** Their SOC once a medal is pinned on: one more, to 15. */
export const socAfter = (m: CrewMember): number => Math.min(SOC_MAX, (statScore(m, "SOC") ?? 0) + 1);

/** Their levels in all, as Char-Gen counts them for the 3 x (INT + EDU) limit. */
const levelsHeld = (m: CrewMember): number => Object.values(m.skills).reduce((n, s) => n + s.level + Object.values(s.specs).reduce((a, v) => a + v, 0), 0);

/** A level a crew member could be trained to in one of the Scouts' skills, or null if they can't be (at 4, or at their limit). */
export function trainedTo(m: CrewMember, k: number): number | null {
  const s = TRAINING[k]!, next = Math.max(0, skillOf(m, s.skill, s.spec)) + 1;
  const room = 3 * ((statScore(m, "INT") ?? 0) + (statScore(m, "EDU") ?? 0)) - levelsHeld(m);
  return next <= SKILL_MAX && room >= 1 ? next : null;
}

/** What Scout training could give: each present member (the captain first) with the skills they could gain a level in. */
export function trainees(crew: readonly CrewMember[]): { i: number; skills: { k: number; to: number }[] }[] {
  return present(crew)
    .map((i) => ({ i, skills: TRAINING.map((_, k) => ({ k, to: trainedTo(crew[i]!, k) })).filter((x): x is { k: number; to: number } => x.to !== null) }))
    .filter((x) => x.skills.length);
}

/**
 * A crew member's record changed through their Char-Gen character, a line put in their history, the game's money and
 * stake rekeyed to them (their UPP may change: funds.ts memberKey). Their pay never falls for it: someone paid for
 * several roles (crew.ts rollCrew) would otherwise be paid for their main one alone.
 */
function changed(g: GameState, crew: readonly CrewMember[], i: number, change: (t: Traveller) => boolean, history: string): { g: GameState; crew: CrewMember[] } | null {
  const was = crew[i]!, t = travellerOf(was);
  if (!change(t)) return null;
  t.history.push({ term: t.terms, age: ageNow(was, g.date), text: history, kind: "info" });
  const f = withTraveller(was, t), now = { ...f, salary: Math.max(was.salary, f.salary) };
  return { g: rekeyMember(g, memberKey(was), memberKey(now)), crew: crew.map((m, k) => (k === i ? now : m)) };
}

/**
 * Medal `o` (an index into ship.medalsOwed) pinned on crew member `i` (the user's, 18 December 2026): SOC +1 to 15,
 * the medal on their record, the medal no longer owed, and the log. Null if there is no such medal, or they may not
 * wear it (wearersOf).
 */
export function pinMedal(g0: GameState, crew: readonly CrewMember[], o: number, i: number): { g: GameState; crew: CrewMember[]; line: string } | null {
  const owed = g0.ship.medalsOwed?.[o], m = crew[i];
  if (!owed || !m) return null;
  const name = owedName(owed);
  if (!wearersOf(crew, name).includes(i)) return null;
  const place = medalPlace(g0, owed), soc = socAfter(m), gain = soc > (statScore(m, "SOC") ?? 0);
  const r = changed(g0, crew, i, (t) => { t.stats.SOC = soc; return true; }, `Awarded ${name} by ${owed.from} of ${place}.`);
  if (!r) return null;
  const medal = { name, date: g0.date, from: `${owed.from}, ${place}` };
  // SOC is no post's skill: their level and pay stay as the record had them, whatever Char-Gen makes of them now.
  const out = r.crew.map((x, k) => (k === i ? { ...x, level: m.level, salary: m.salary, medals: [...(x.medals ?? []), medal] } : x));
  const line = `${cap(name)} pinned on ${m.name}, from ${owed.from} of ${place}: ${gain ? `SOC now ${soc}` : `SOC stays at ${SOC_MAX}, the most it can be`}.`;
  const medalsOwed = (g0.ship.medalsOwed ?? []).filter((_, k) => k !== o);
  return { g: { ...r.g, ship: { ...r.g.ship, medalsOwed, log: logged(r.g, line) } }, crew: out, line };
}

/**
 * Scout training `o` (an index into ship.trainingOwed) given to crew member `i` in TRAINING[k] (the user's, 18
 * December 2026): a level, to 4 at most; the training no longer owed, and the log. Null if there is no such training,
 * or they can't gain the level (trainedTo).
 */
export function giveTraining(g0: GameState, crew: readonly CrewMember[], o: number, i: number, k: number): { g: GameState; crew: CrewMember[]; line: string } | null {
  const owed = g0.ship.trainingOwed?.[o], m = crew[i], s = TRAINING[k];
  if (!owed || !m || !s || !present(crew).includes(i)) return null;
  const to = trainedTo(m, k);
  if (to === null) return null;
  const place = trainingPlace(g0, owed);
  const r = changed(g0, crew, i, (t) => raiseSkill(t, s.skill, s.spec, SKILL_MAX).ok, `Scout training from ${owed.from} of ${place}: ${s.label} ${to}.`);
  if (!r) return null;
  const line = `Scout training from ${owed.from} of ${place}: ${m.name} now has ${s.label} ${to}.`;
  const trainingOwed = (g0.ship.trainingOwed ?? []).filter((_, x) => x !== o);
  return { g: { ...r.g, ship: { ...r.g.ship, trainingOwed, log: logged(r.g, line) } }, crew: r.crew, line };
}
