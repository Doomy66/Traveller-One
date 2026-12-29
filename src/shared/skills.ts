/**
 * Skill checks (Core Rulebook 2022 pp58-63), in one place: who makes a check, what they bring to it, the check
 * itself with every DM named, and its odds for the screens.
 *
 * - Who: the crew member best at it (the first of them on a tie), any of its ways (a check that can be made with one
 *   skill or another, each with the characteristics the book allows); for a post's work, the best of its post
 *   holders, else of anyone (crew.ts handAt). Who sits at which console is for show. Nobody aboard: DM-3.
 * - What they bring: the skill's level (a speciality's if one is named, else their best; -3 untrained) and the better
 *   of the characteristics' DMs.
 * - The check: 2D + the DMs against the target; its Effect is the total less the target. Each caller rolls its own
 *   2D and passes it in (most are seeded, so a market or a voyage rolls the same however often it is asked): this
 *   only adds up, so moving a check here never changes what it rolls.
 * - The odds: the chance 2D + a DM reaches a target, for the screens, from the same numbers the check adds up.
 *
 * Ship combat keeps its own checks (combat/engine.ts): its dice are the fight's own stream, and it logs every roll.
 */
import { signed } from "./text";
import type { CrewMember } from "./crew";
import { headOf, partsOf, runningIn, servedBy, type Wired } from "./jacks";
import { checkStats, findSkill } from "@chargen/rules/skills";
import { findPosition } from "@chargen/rules/crew";

export type Stat = keyof CrewMember["dm"];
const STATS: readonly string[] = ["STR", "DEX", "END", "INT", "EDU", "SOC"];

/**
 * The characteristics the Core Rulebook's own example checks use for a skill or speciality (Char-Gen's checkStats,
 * CRB pp64-72): the most used, or all of those tied. Empty for Jack-of-all-Trades and Profession, which have no
 * examples, and for psionic talents (PSI, which the crew don't carry).
 */
export function bookStats(skill: string, spec?: string): Stat[] {
  return checkStats(skill, spec).filter((s): s is Stat => STATS.includes(s));
}

/**
 * The characteristics a check may use (the user's, 10 December 2026: the best available): its task's own, as the
 * books give that task, and the ones the book's examples use for the skill (bookStats). A check with none (a level
 * alone, such as the Steward level that sets how many passengers a ship takes) stays without.
 */
export function checkStatsFor(way: Pick<Way, "skill" | "spec" | "stats">): readonly Stat[] {
  return way.stats.length ? [...new Set([...way.stats, ...bookStats(way.skill, way.spec)])] : way.stats;
}
/** DMs added up. */
export const totalDM = (dms: readonly { dm: number }[]): number => dms.reduce((t, d) => t + d.dm, 0);
export interface DM { label: string; dm: number; /** Written out in a check even at 0 (the skill itself). */ show?: boolean }

/** Untrained, or nobody to do it (Core p59). */
export const UNTRAINED = -3;


/** Anyone with skills as Char-Gen keeps them: one of the crew, or somebody in a fight on the ground (ground/fight.ts). */
export type Skilled = Pick<CrewMember, "skills">;

/** A crew member's Jack-of-all-Trades level (Char-Gen saves it as "Jack-of-all-Trades"; any spelling of it), or 0. */
export function jackOf(m: Skilled | undefined): number {
  if (!m) return 0;
  for (const [k, s] of Object.entries(m.skills)) if (/^jack[\s-]*of[\s-]*all[\s-]*trades$/i.test(k)) return Math.max(0, s.level);
  return 0;
}

/**
 * The DM for a check made without the skill (Core p69): -3, less one for each level of Jack-of-all-Trades, never
 * above 0.
 */
export const untrainedDM = (m: Skilled | undefined): number => Math.min(0, UNTRAINED + jackOf(m));

/**
 * A crew member's level in a skill (a speciality if named, else their best), or -3 if untrained. Whether they have
 * the skill, for posts and the like: Jack-of-all-Trades counts only at a check (handOf, untrainedDM).
 */
export function skillOf(m: Skilled | undefined, name: string, spec?: string): number {
  const s = m?.skills[name];
  if (!s) return UNTRAINED;
  // Profession is the exception (Core p70): its levels give no other speciality at 0, each is learnt on its own, and
  // Profession 0 alone is "a general grasp of working for a living", no speciality.
  if (spec !== undefined) return s.specs[spec] ?? (name === "Profession" ? UNTRAINED : s.level);
  return Math.max(s.level, ...Object.values(s.specs));
}

/** Whether a program ("Gun Combat (slug)") lends them a skill they haven't, or else adds DM+1 to theirs. */
export const lends = (m: Skilled, program: string): boolean => { const x = partsOf(program); return skillOf(m, x.name, x.spec) <= UNTRAINED; };
/** Their skills with those the programs in their jack lend them (jacks.ts), each at the program's level less one, where they haven't the skill. */
export function skillsNow(m: Wired): CrewMember["skills"] {
  let out = m.skills;
  const on = runningIn(m);
  for (const k in on) if (lends(m, k)) {
    const { name, spec } = partsOf(k), had = out[name] ?? { level: UNTRAINED, specs: {} };
    out = { ...out, [name]: spec ? { ...had, specs: { ...had.specs, [spec]: on[k]! - 1 } } : { ...had, level: on[k]! - 1 } };
  }
  return out;
}
/** skillOf, with what the programs in their jack lend them. For what they can do, not for what they know: posts, pay and training go by skillOf. */
export const skillNow = (m: Wired, name: string, spec?: string): number => skillOf({ skills: skillsNow(m) }, name, spec);

/**
 * A way to make a check: a skill (and a speciality, if the check names one) and the characteristics it may be made
 * with; or the skill's level worked out another way (a repair counting Engineer in another speciality as 0, say).
 */
export interface Way { skill: string; stats: readonly Stat[]; spec?: string; level?: (m: CrewMember) => number }

/**
 * Someone at a check: who, the skill, its level (for the check: untrained, -3 softened by Jack-of-all-Trades), the
 * characteristic and its DM, and the two added up. `untrained`: they don't have the skill; `jack`: the
 * Jack-of-all-Trades level that softened it.
 */
export interface Hand {
  m?: CrewMember; name: string; skill: string; spec?: string; level: number; stat?: Stat; statDM: number; dm: number;
  untrained?: true; jack?: number;
  /** An Expert package helped (Core p110), the ship's or one in their own jack: its level; `byExpert`, they lack the skill and check at the package's level less one, else it is DM+1. */
  expert?: number; byExpert?: true;
  /** A Skill Augmentation implant serves this skill (augmentedSkill): DM+1, in `dm`. */
  implant?: true;
}

/**
 * The skill a crew member's Skill Augmentation serves (Core p106: DM+1 with one specific skill, which they must hold
 * at 0 or better; one to a Traveller), or null without one. The skill named on it, "Skill Augmentation (Pilot)", as
 * Char-Gen is to record it; with none named, as older records have it, their post's (the user's, 10 December 2026):
 * of the post's own skills, the one they are best at.
 */
export function augmentedSkill(m: CrewMember): string | null {
  const implant = m.benefits?.possessions?.find((p) => /^skill augmentation\b/i.test(p));
  if (!implant) return null;
  const named = /^skill augmentation\s*\(([^()]+?)\s*(?:\(|\))/i.exec(implant)?.[1];
  const def = named ? findSkill(named) : undefined;
  if (def) return def.name;
  let skills: { skill: string; spec?: string }[] = [];
  try { skills = findPosition(m.post).skills; } catch { return null; }
  const best = skills.map((s) => ({ s, lv: skillOf(m, s.skill, s.spec) })).reduce<{ s: { skill: string }; lv: number } | null>((a, b) => (!a || b.lv > a.lv ? b : a), null);
  return best && best.lv >= 0 ? best.s.skill : null;
}

/**
 * The Expert packages the ship's computer runs now (expert.ts expertsRunning), by skill: "Engineer (j-drive)" → 2.
 * Set by store.ts whenever a game is read or written, as the pause is.
 */
let experts: Readonly<Record<string, number>> = {};
export function setExperts(e: Readonly<Record<string, number>>): void { experts = e; }

/** The Expert level running for a skill (a speciality's; with none named, the best of the skill's), or 0. */
export const expertFor = (skill: string, spec?: string): number => servedBy(experts, skill, spec);

/** The Expert level the programs in their own jack give a check: with INT or EDU, or with anything where the jack reaches the nerves. */
export const ownExpert = (m: Wired, skill: string, spec: string | undefined, stat: Stat | undefined): number => (stat && (stat === "INT" || stat === "EDU" || headOf(m).jack?.neural) ? servedBy(runningIn(m), skill, spec) : 0);

/**
 * A crew member's hand at a check made one way: the better of its characteristics (the first on a tie). An Expert
 * package (Core p110) counts only with INT or EDU: without the skill they check as if they had it at the package's
 * level less one; with it, DM+1. Each characteristic is weighed with and without it, and the best taken. One in their own
 * jack (jacks.ts) is as good as the ship's, and with a neural jack counts with any characteristic; the better of the two is used.
 */
export function handOf(m: CrewMember, way: Way): Hand {
  const known = way.level ? way.level(m) : skillOf(m, way.skill, way.spec);
  // Without the skill, Jack-of-all-Trades softens the DM-3 (Core p69).
  const untrained = known <= UNTRAINED;
  const ships = expertFor(way.skill, way.spec);
  const stats = checkStatsFor(way);
  const tries = (stats.length ? stats : [undefined]).map((stat) => {
    const statDM = stat ? m.dm[stat] : 0, ex = Math.max(stat === "INT" || stat === "EDU" ? ships : 0, ownExpert(m, way.skill, way.spec, stat)), mind = ex > 0;
    const via = mind && untrained && ex - 1 > untrainedDM(m), bonus = mind && !untrained ? 1 : 0;
    const level = untrained ? (via ? ex - 1 : untrainedDM(m)) : known;
    return { stat, statDM, level, via, bonus, ex, dm: level + statDM + bonus };
  });
  const t = tries.reduce((a, b) => (b.dm > a.dm ? b : a));
  const still = untrained && !t.via, jack = still ? jackOf(m) : 0;
  // A Skill Augmentation for this skill, held at 0 or better (augmentedSkill): DM+1.
  const implant = !untrained && known >= 0 && augmentedSkill(m) === way.skill;
  return {
    m, name: m.name, skill: way.skill, ...(way.spec ? { spec: way.spec } : {}), level: t.level, ...(t.stat ? { stat: t.stat } : {}), statDM: t.statDM, dm: t.dm + (implant ? 1 : 0),
    ...(still ? { untrained: true as const } : {}), ...(jack ? { jack } : {}), ...(t.via || t.bonus ? { expert: t.ex, ...(t.via ? { byExpert: true as const } : {}) } : {}),
    ...(implant ? { implant: true as const } : {}),
  };
}

/** "untrained (−3)"; "untrained, Jack-of-all-Trades 2 (−1)". */
export const untrainedText = (h: Pick<Hand, "jack" | "level">) =>
  h.jack ? `untrained, Jack-of-all-Trades ${h.jack} (${signed(h.level)})` : `untrained (${signed(h.level)})`;

/** Nobody to make it: DM-3. */
export const nobody = (skill: string): Hand => ({ name: "nobody", skill, level: UNTRAINED, statDM: 0, dm: UNTRAINED, untrained: true });

/**
 * Which of two hands is better, for sorting (best first): the higher DM, and on a tie the higher skill (the user's, 10
 * December 2026: Profession (belter) 2 with EDU +0 over Profession 0 with EDU +2); then neither, the first kept.
 */
export const byHand = (a: { dm: number; level: number }, b: { dm: number; level: number }): number => b.dm - a.dm || b.level - a.level;

/** The eHex digits (0-9, then A on for 10 and up, skipping I and O): characteristics, UWPs and tech levels. */
export const EHEX = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** An eHex digit's value; a missing or unknown one counts as 0. */
export const ehexDigit = (c: string | undefined): number => Math.max(0, EHEX.indexOf((c ?? "0").toUpperCase()));
/**
 * Out cold: STR or DEX down to 0 from their wounds (Core p78; injury.ts unconscious, kept here so the checks can use it
 * without importing the wounds). They make no checks and sit at no console until brought round (the user's, 14
 * December 2026).
 */
export function outCold(m: { upp: string; wounds?: { STR: number; DEX: number } }): boolean {
  if (!m.wounds) return false;
  const at = (i: number) => ehexDigit(m.upp[i]);
  return at(0) - m.wounds.STR <= 0 || at(1) - m.wounds.DEX <= 0;
}

/**
 * Whether a crew member can make checks for the ship: aboard (not away on a prize, marque.ts), alive, conscious and
 * not refusing duty (crew.ts refusing: a shareholder who can't be paid out).
 */
export const canAct = (m: CrewMember): boolean => !m.away && !m.refusing && !m.dead && !outCold(m);

/** The crew member best at a check, each with their best way of making it: on a tie the higher skill, then the first. */
export function bestHand(crew: readonly CrewMember[], ways: Way | readonly Way[]): Hand {
  const list: readonly Way[] = Array.isArray(ways) ? ways : [ways as Way];
  let best: Hand | null = null;
  for (const m of crew) if (canAct(m)) for (const w of list) { const h = handOf(m, w); if (!best || byHand(best, h) > 0) best = h; }
  return best ?? nobody(list[0]!.skill);
}

/** The most skilled at something, whatever their characteristics add, for what goes by the skill alone (a price roll, Core p243): on a tie the better hand, then the first. */
export function mostSkilled(crew: readonly CrewMember[], way: Way): Hand {
  return crew.filter(canAct).map((m) => handOf(m, way)).sort((a, b) => b.level - a.level || byHand(a, b))[0] ?? nobody(way.skill);
}

/** The best of several hands (one skill's best against another's): on a tie the higher skill, then the first. */
export function better(...hands: Hand[]): Hand {
  return hands.reduce((a, b) => (byHand(a, b) > 0 ? b : a));
}

/** "Engineer (j-drive)", "Persuade". */
export const skillName = (h: Pick<Hand, "skill" | "spec">) => (h.spec ? `${h.skill} (${h.spec})` : h.skill);

/** For the screens: "Fenus Ashham: Persuade 2, SOC +1 (+3)"; "nobody aboard (−3)". */
export function handText(h: Hand): string {
  if (!h.m) return "nobody aboard (−3)";
  return `${h.name}: ${skillName(h)} ${h.untrained ? untrainedText(h) : h.level}${h.byExpert ? ` by Expert/${h.expert}` : h.expert ? `, Expert/${h.expert} +1` : ""}${h.implant ? ", Skill Augmentation +1" : ""}${h.stat ? `, ${h.stat} ${signed(h.statDM)}` : ""} (${signed(h.dm)})`;
}

/**
 * A hand's DMs, named, for a check's working: "Astrogation 2", "EDU +1"; "Electronics (remote ops) untrained,
 * Jack-of-all-Trades 2"; "nobody to do it −3".
 */
export function handDMs(h: Hand): DM[] {
  if (!h.m) return [{ label: "nobody to do it", dm: h.dm }];
  const label = h.untrained ? `${skillName(h)} untrained${h.jack ? `, Jack-of-all-Trades ${h.jack}` : ""}` : h.byExpert ? `${skillName(h)} by Expert/${h.expert}` : skillName(h);
  // The skill always shown, at 0 too: "+0 Medic" says why there's no DM−3 for having none (playtest: a first aid
  // by someone with Medic 0 read "2D 4 +1 EDU", as if the untrained DM had been forgotten).
  return [{ label, dm: h.level, show: true }, ...(h.expert && !h.byExpert ? [{ label: `Expert/${h.expert}`, dm: 1 }] : []), ...(h.implant ? [{ label: "Skill Augmentation", dm: 1 }] : []), ...(h.stat ? [{ label: h.stat, dm: h.statDM }] : [])];
}

export interface Check {
  /** What was rolled, e.g. "Astrogation (Niael Forrwick)". */
  name: string;
  roll: number;
  dms: DM[];
  total: number;
  target: number;
  effect: number;
  success: boolean;
}

/** A 2D check, the dice rolled by the caller: the DMs added up against the target. */
export function skillCheck(name: string, roll: number, target: number, dms: DM[]): Check {
  const total = roll + dms.reduce((s, d) => s + d.dm, 0);
  return { name, roll, dms, total, target, effect: total - target, success: total >= target };
}

/** "Astrogation (Niael Forrwick): 2D 7 +2 Astrogation +1 EDU −2 parsecs = 8 vs 4+, success (Effect +4)" */
export function checkText(c: Check): string {
  const dms = c.dms.filter((d) => d.dm !== 0 || d.show).map((d) => `${signed(d.dm)} ${d.label}`).join(" ");
  return `${c.name}: 2D ${c.roll}${dms ? " " + dms : ""} = ${c.total} vs ${c.target}+, ${c.success ? "success" : "failure"} (Effect ${signed(c.effect)})`;
}

/** The DM a check's Effect passes to the next in a task chain (Core p63). */
export const chainDM = (effect: number) => (effect <= -6 ? -3 : effect <= -2 ? -2 : effect === -1 ? -1 : effect === 0 ? 1 : effect <= 5 ? 2 : 3);

/** The chance (0 to 1) 2D + dm comes to at least `target`. */
export function chance(dm: number, target: number): number {
  let n = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b + dm >= target) n++;
  return n / 36;
}
