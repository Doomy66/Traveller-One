/**
 * Ageing, and the terms the crew serve aboard (the user's design, 12 December 2026; picks 1a 2a 3a 4a 5c 6b 7a 8a 9a
 * 10c 11b 12a 13a 14a 15a 16a). Rules as written where the books say:
 *
 * - Every four years aboard, counted from the day they came aboard (taken as the end of their last career term), is a
 *   term: one roll on a skill table of a career that stands for their work aboard, then an advancement roll (a rank,
 *   its bonus skill and another skill roll on a pass), as in a career term (Core p18). No survival roll, events or
 *   mishaps, and no benefit roll: the fifth of their pay put by stands for that (payroll.ts).
 * - From the end of the fourth term in all, the Ageing table (Core p49): 2D minus the terms, physical
 *   characteristics down, a mental one at -6. Each crew member's order of which to lose is chosen beforehand.
 * - An ageing crisis (a characteristic at 0): 1D x Cr10,000 of care, which the ship pays if the account can; else
 *   they die.
 * - Anagathics (Core p115, Central Supply): Cr20,000 a dose, a dose each four weeks pausing ageing for that month.
 *   A term on them, 52 doses, means no ageing roll. One choice for the whole crew: none, each paying from their own
 *   cash (those who can't afford it go without), or the ship paying. No withdrawal (pick 5c).
 * - Skills are held to Char-Gen's limits: none past 4, and no more levels in all than 3 x (INT + EDU) (Core p18).
 *
 * Char-Gen does the term: the crew member made a Char-Gen character (its reader of our saves), its skill roll and
 * advancement run, and the record made again from the character (crew.ts withTraveller).
 */
import { parseImperialDate, dayFromEpoch } from "@planethex/traveller";
import type { CareerRecord, Traveller } from "@chargen/engine/character";
import { Ctx, DEFAULT_SETTINGS, type Answerer, type Ask } from "@chargen/engine/context";
import { advancement } from "@chargen/engine/creation";
import { availableTables, newTermState, skillRoll, type Env } from "@chargen/engine/effects";
import { fromTravellerOne } from "@chargen/engine/travellerone";
import { CAREERS, findCareer } from "@chargen/rules/careers/index";
import { CREW_POSITIONS } from "@chargen/rules/crew";
import { ageingEffect, AGEING_CRISIS_COST } from "@chargen/rules/tables";
import { BELTER, rolesOf, withTraveller, type CrewMember } from "./crew";
import { addDays } from "./game";

/** A term: four Imperial years of 365 days. */
export const TERM_DAYS = 4 * 365;
/** Ageing from the end of the fourth term (Core p48). */
export const AGEING_FROM = 4;
/** Anagathics: Cr20,000 a dose, one each four weeks (Core p115); a term is 52 of them. */
export const DOSE_CR = 20_000;
export const DOSES_A_TERM = 52;
export const ANAGATHICS_CR = DOSE_CR * DOSES_A_TERM;

/** Who pays for anagathics, for the whole crew (pick 6b). */
export type AnagathicsPay = "none" | "own" | "ship";

type Phys = "STR" | "DEX" | "END";
type Mental = "INT" | "EDU";

/** What the player chose for one crew member's terms. */
export interface TermPlan {
  /** "merchant/merchant-marine": the career and assignment the term counts as. */
  career: string;
  /** The skill table's name, or "auto". */
  table: string;
  /** The physical characteristics in the order ageing takes them, the most first. */
  lose: Phys[];
  /** The mental characteristic ageing takes at -6. */
  mental: Mental;
}

const dayOf = (date: string): number => { const d = parseImperialDate(date); return d ? dayFromEpoch(d) : 0; };

/** Career terms on their record ("merchant (free-trader) 4 terms; scout 1 term"), terms aboard included. */
export function careerTerms(m: CrewMember): number {
  return [...m.careers.matchAll(/(\d+) terms?/g)].reduce((n, x) => n + Number(x[1]), 0);
}

/** Their terms in all, as Char-Gen counts them from the record (travellerone.ts): at least one per four years past 18. */
export function termsOf(m: CrewMember): number {
  return Math.max(careerTerms(m), Math.floor((m.age - 18) / 4));
}

/** Terms aboard ended and not yet seen to. */
export function termsDue(m: CrewMember, today: string): number {
  if (!m.joined || m.dead) return 0;
  return Math.max(0, Math.floor((dayOf(today) - dayOf(m.joined)) / TERM_DAYS) - (m.termsAboard ?? 0));
}

/** The day their next term aboard ends. */
export function termEnds(m: CrewMember): string | undefined {
  return m.joined ? addDays(m.joined, ((m.termsAboard ?? 0) + 1) * TERM_DAYS) : undefined;
}

/** Their age today (pick 2a): the age on the record, at the end of the last term seen to, plus the years since. */
export function ageNow(m: CrewMember, today: string): number {
  if (!m.joined) return m.age;
  const from = addDays(m.joined, (m.termsAboard ?? 0) * TERM_DAYS);
  return m.age + Math.max(0, Math.floor((dayOf(today) - dayOf(from)) / 365));
}

/** Of `n` terms due, how many end with an ageing roll (from the fourth term in all). */
export function ageingRolls(m: CrewMember, n: number): number {
  const t = termsOf(m);
  let rolls = 0;
  for (let k = 1; k <= n; k++) if (t + k >= AGEING_FROM) rolls++;
  return rolls;
}

/** Their pension (Char-Gen's, a year) for a term's four years, paid into their own cash as the term is seen to (the user's, 12 December 2026). */
export const termPension = (m: CrewMember): number => Math.max(0, m.benefits?.pension ?? 0) * 4;

/**
 * How many of their next `n` terms' anagathics they can pay for from their own cash, a term at a time while it lasts,
 * each term's pension paid in first.
 */
export function ownAnagathics(m: CrewMember, n: number): number {
  const t = termsOf(m);
  let cash = Math.max(0, m.benefits?.cash ?? 0), paid = 0;
  for (let k = 1; k <= n; k++) {
    cash += termPension(m);
    if (t + k >= AGEING_FROM && cash >= ANAGATHICS_CR) { cash -= ANAGATHICS_CR; paid++; }
  }
  return paid;
}

/** The careers a term can count as: every Core career's assignments but prison and psionics. */
export const CAREER_CHOICES: readonly { value: string; label: string }[] = CAREERS
  .filter((c) => c.setting === "core" && c.id !== "prisoner" && c.id !== "psion")
  .flatMap((c) => c.assignments.map((a) => ({ value: `${c.id}/${a.id}`, label: `${c.name} (${a.name})` })));

/** The career for their work aboard (pick 10c). */
const BY_POST: Readonly<Record<string, string>> = {
  gunner: "navy/line-crew", "sensor-operator": "navy/line-crew", marine: "marine/star-marine",
  medic: "scholar/physician", scientist: "scholar/scientist", maintenance: "drifter/scavenger", belter: "drifter/scavenger",
};
export function careerFor(m: CrewMember): string {
  return BY_POST[m.post] ?? "merchant/merchant-marine";
}

/** The posts they hold, as the crew table has them. */
function positionsOf(m: CrewMember) {
  return rolesOf(m).flatMap((id) => (id === BELTER.id ? [BELTER] : CREW_POSITIONS.filter((p) => p.id === id)));
}

/** The skills of their posts ("Pilot", "Astrogation"), for picking what serves them best. */
function postSkills(m: CrewMember): string[] {
  return [...new Set(positionsOf(m).flatMap((p) => p.skills.map((s) => s.skill)))];
}

/**
 * The order ageing takes their characteristics, the one that hurts their work least first: those their posts don't
 * use before those they do, the highest first (as Char-Gen suggests).
 */
export function defaultPlan(m: CrewMember): TermPlan {
  const used = new Set(positionsOf(m).flatMap((p) => p.stats as string[]));
  const score = (s: string) => parseInt(m.upp[["STR", "DEX", "END", "INT", "EDU"].indexOf(s)] ?? "0", 36);
  const lose = (["STR", "DEX", "END"] as Phys[]).sort((a, b) => Number(used.has(a)) - Number(used.has(b)) || score(b) - score(a));
  const mental: Mental = used.has("EDU") && !used.has("INT") ? "INT" : "EDU";
  return { career: careerFor(m), table: "auto", lose, mental };
}

/** The six orders of the physical characteristics, for the screen. */
export const LOSE_ORDERS: readonly Phys[][] = [
  ["STR", "DEX", "END"], ["STR", "END", "DEX"], ["DEX", "STR", "END"], ["DEX", "END", "STR"], ["END", "STR", "DEX"], ["END", "DEX", "STR"],
];

/** The crew member as a Char-Gen character (its reader of our saves), without the notes about the import. */
function travellerOf(m: CrewMember): Traveller {
  const { wounds: _wounds, ...plain } = m;
  const save = {
    format: "travellerone-save",
    data: { "traveller1.game": JSON.stringify({ date: "", ship: { credits: 0 } }), "traveller1.crew.v3": JSON.stringify({ crew: [plain] }) },
  };
  const { t } = fromTravellerOne(save, 0);
  t.history = t.history.filter((h) => !h.text.startsWith("Imported from TravellerOne"));
  delete t.pooled;
  return t;
}

/** The career record the term goes on: the last one if it is the same, else a new one with the rank they had in the career. */
function recFor(t: Traveller, careerId: string, assignmentId: string): CareerRecord {
  const last = t.careers[t.careers.length - 1];
  if (last && last.careerId === careerId && last.assignmentId === assignmentId) return last;
  const prev = [...t.careers].reverse().find((c) => c.careerId === careerId);
  const rec: CareerRecord = {
    careerId, assignmentId, assignments: [assignmentId], terms: 0,
    rank: prev?.rank ?? 0, officer: prev?.officer ?? false, highestRank: prev?.highestRank ?? 0,
    benefitRolls: 0, benefitDMs: [], benefitDMAll: 0, survivalDM: 0, ended: true, mustered: true,
  };
  t.careers.push(rec);
  return rec;
}

/** The career and assignment of a plan, or the default's if the plan names one that isn't there. */
function careerOf(plan: TermPlan) {
  const [cid, aid] = plan.career.split("/");
  const career = CAREERS.some((c) => c.id === cid) ? findCareer(cid!) : findCareer("merchant");
  const asg = career.assignments.find((a) => a.id === aid) ?? career.assignments[0]!;
  return { career, asg };
}

/** The skill tables open to them in a career, by name. */
export function tablesFor(m: CrewMember, careerId: string): string[] {
  const t = travellerOf(m);
  const { career, asg } = careerOf({ career: careerId, table: "auto", lose: [], mental: "EDU" });
  return availableTables(t, career, recFor(t, career.id, asg.id)).map((x) => x.name);
}

/** The table that does most for their posts: the most rows naming a post skill, the assignment's on a tie. */
function autoTable(options: Ask["options"], words: string[]): number {
  let best = -1, bestScore = -1;
  options.forEach((o, i) => {
    if (o.disabled) return;
    const score = words.filter((w) => (o.detail ?? "").includes(w)).length * 2 + (o.label.endsWith("(assignment)") ? 1 : 0);
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return Math.max(0, best);
}

/**
 * Char-Gen's questions answered: the table as the player chose (or the best for their posts), Char-Gen's own
 * suggestion where it has one, else whatever names a skill of their posts, else any that gives something.
 */
function answererFor(m: CrewMember, table: string, random: () => number): Answerer {
  const words = postSkills(m);
  return {
    async ask(a: Ask): Promise<number[]> {
      if (a.kind === "number") return [a.hint?.[0] ?? a.min ?? 0];
      const enabled = a.options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
      if (a.kind === "one" && /roll on which table\?$/.test(a.prompt)) {
        const i = table === "auto" ? -1 : a.options.findIndex((o) => o.label === table && !o.disabled);
        return [i >= 0 ? i : autoTable(a.options, words)];
      }
      const fresh = enabled.filter((i) => !a.options[i]!.faded);
      // A skill's speciality (the user's, 12 December 2026): Gunner is always turret, the ship's guns; otherwise the
      // best one they hold is raised before another is begun, while that gains them something.
      const spec = a.kind === "one" ? /^Which speciality of (.+)\?$/.exec(a.prompt)?.[1] : undefined;
      if (spec) {
        const turret = spec === "Gunner" ? fresh.find((i) => a.options[i]!.label === "Gunner (turret)") : undefined;
        if (turret !== undefined) return [turret];
        const level = (i: number) => Number(/^now (\d+)/.exec(a.options[i]!.detail ?? "")?.[1] ?? -1);
        const best = fresh.filter((i) => level(i) >= 0).sort((x, y) => level(y) - level(x))[0];
        if (best !== undefined) return [best];
      }
      const useful = fresh.filter((i) => words.some((w) => a.options[i]!.label.includes(w)));
      if (a.kind === "many") return [...new Set([...(a.hint ?? []), ...useful, ...fresh, ...enabled])].slice(0, a.count ?? 1);
      if (a.hint?.length && fresh.includes(a.hint[0]!)) return [a.hint[0]!];
      if (useful.length) return [useful[0]!];
      const pool = fresh.length ? fresh : enabled;
      return [pool[Math.floor(random() * pool.length)]!];
    },
  };
}

/** The Ageing table (Core p49) for `t` at the end of a term, losses as planned. The crisis care's cost, or 0. */
async function ageingRoll(ctx: Ctx, t: Traveller, plan: TermPlan): Promise<number> {
  const r = (await ctx.roll("2D", "Ageing")).total, dm = -t.terms, total = r + dm;
  const eff = ageingEffect(total);
  const none = !eff.physical.length && !eff.mental.length;
  ctx.log(`Ageing: rolled ${r} DM−${-dm} = ${total}${none ? ", no effect" : ""}.`, "info");
  const amounts = [...eff.physical].sort((a, b) => b - a);
  amounts.forEach((n, i) => {
    const s = plan.lose[i] ?? (["STR", "DEX", "END"] as Phys[])[i]!;
    t.stats[s] = Math.max(0, (t.stats[s] ?? 0) - n);
    ctx.log(`Ageing: ${s} -${n} (now ${t.stats[s]}).`, "warn");
  });
  for (const n of eff.mental) {
    t.stats[plan.mental] = Math.max(0, (t.stats[plan.mental] ?? 0) - n);
    ctx.log(`Ageing: ${plan.mental} -${n} (now ${t.stats[plan.mental]}).`, "warn");
  }
  const zero = (["STR", "DEX", "END", "INT", "EDU", "SOC"] as const).filter((s) => t.stats[s] === 0);
  if (none || !zero.length) return 0;
  const cost = (await ctx.roll("1D", "Ageing crisis care")).total * AGEING_CRISIS_COST;
  for (const s of zero) t.stats[s] = 1;
  t.ageingCrisis = true;
  ctx.log(`Ageing crisis: ${zero.join(", ")} at 0. Care costs Cr${cost.toLocaleString()} and brings ${zero.length > 1 ? "them" : "it"} back to 1.`, "warn");
  return cost;
}

/** One term served aboard. */
export interface TermDone {
  m: CrewMember;
  /** What happened, as Char-Gen logged it. */
  lines: string[];
  /** An ageing crisis: what the care costs (the caller sees it is paid, or they die). */
  crisisCr: number;
}

/** One term aboard for `m`, as planned. `anagathics`: on them for the term, so no ageing roll. */
export async function serveTerm(m: CrewMember, plan: TermPlan, o: { ship: string; anagathics: boolean; random?: () => number }): Promise<TermDone> {
  const random = o.random ?? Math.random;
  const t = travellerOf(m);
  const from = t.history.length;
  const { career, asg } = careerOf(plan);
  const rec = recFor(t, career.id, asg.id);
  const ctx = new Ctx(t, { ...DEFAULT_SETTINGS }, answererFor(m, plan.table, random), random);
  t.terms++;
  rec.terms++;
  ctx.log(`Term ${t.terms} (age ${t.age}): four years aboard the ${o.ship}${m.postName ? ` as ${m.postName.toLowerCase()}` : ""}, served as ${career.name} (${asg.name}).`, "career");
  const env: Env = { career, rec, term: newTermState(), where: career.name };
  await skillRoll(ctx, env, "Term aboard");
  await advancement(ctx, env, asg);
  t.age += 4;
  let crisisCr = 0;
  if (t.terms >= AGEING_FROM) {
    if (o.anagathics) ctx.log(`On anagathics for the term (${DOSES_A_TERM} doses): no ageing roll.`, "info");
    else crisisCr = await ageingRoll(ctx, t, plan);
  }
  const lines = t.history.slice(from).map((h) => h.text);
  return { m: withTraveller({ ...m, termsAboard: (m.termsAboard ?? 0) + 1 }, t), lines, crisisCr };
}
