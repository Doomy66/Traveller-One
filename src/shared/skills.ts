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
import type { CrewMember } from "./crew";

export type Stat = keyof CrewMember["dm"];
export interface DM { label: string; dm: number }

/** Untrained, or nobody to do it (Core p59). */
export const UNTRAINED = -3;

const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);

/** A crew member's Jack-of-all-Trades level (Char-Gen saves it as "Jack-of-all-Trades"; any spelling of it), or 0. */
export function jackOf(m: CrewMember | undefined): number {
  if (!m) return 0;
  for (const [k, s] of Object.entries(m.skills)) if (/^jack[\s-]*of[\s-]*all[\s-]*trades$/i.test(k)) return Math.max(0, s.level);
  return 0;
}

/**
 * The DM for a check made without the skill (Core p69): -3, less one for each level of Jack-of-all-Trades, never
 * above 0.
 */
export const untrainedDM = (m: CrewMember | undefined): number => Math.min(0, UNTRAINED + jackOf(m));

/**
 * A crew member's level in a skill (a speciality if named, else their best), or -3 if untrained. Whether they have
 * the skill, for posts and the like: Jack-of-all-Trades counts only at a check (handOf, untrainedDM).
 */
export function skillOf(m: CrewMember | undefined, name: string, spec?: string): number {
  const s = m?.skills[name];
  if (!s) return UNTRAINED;
  if (spec !== undefined) return s.specs[spec] ?? s.level;
  return Math.max(s.level, ...Object.values(s.specs));
}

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
}

/** A crew member's hand at a check made one way: the better of its characteristics (the first on a tie). */
export function handOf(m: CrewMember, way: Way): Hand {
  const known = way.level ? way.level(m) : skillOf(m, way.skill, way.spec);
  // Without the skill, Jack-of-all-Trades softens the DM-3 (Core p69).
  const untrained = known <= UNTRAINED, jack = untrained ? jackOf(m) : 0;
  const level = untrained ? untrainedDM(m) : known;
  const stat = way.stats.length ? way.stats.reduce((a, b) => (m.dm[b] > m.dm[a] ? b : a)) : undefined;
  const statDM = stat ? m.dm[stat] : 0;
  return {
    m, name: m.name, skill: way.skill, ...(way.spec ? { spec: way.spec } : {}), level, ...(stat ? { stat } : {}), statDM, dm: level + statDM,
    ...(untrained ? { untrained: true as const } : {}), ...(jack ? { jack } : {}),
  };
}

/** "untrained (−3)"; "untrained, Jack-of-all-Trades 2 (−1)". */
export const untrainedText = (h: Pick<Hand, "jack" | "level">) =>
  h.jack ? `untrained, Jack-of-all-Trades ${h.jack} (${sign(h.level)})` : `untrained (${sign(h.level)})`;

/** Nobody to make it: DM-3. */
export const nobody = (skill: string): Hand => ({ name: "nobody", skill, level: UNTRAINED, statDM: 0, dm: UNTRAINED, untrained: true });

/** The crew member best at a check, each with their best way of making it: the first of them on a tie. */
export function bestHand(crew: readonly CrewMember[], ways: Way | readonly Way[]): Hand {
  const list: readonly Way[] = Array.isArray(ways) ? ways : [ways as Way];
  let best: Hand | null = null;
  // Anyone refusing duty (crew.ts refusing: a shareholder who can't be paid out) makes no checks for the ship.
  for (const m of crew) if (!m.refusing) for (const w of list) { const h = handOf(m, w); if (!best || h.dm > best.dm) best = h; }
  return best ?? nobody(list[0]!.skill);
}

/** The best of several hands (one skill's best against another's): the first of them on a tie. */
export function better(...hands: Hand[]): Hand {
  return hands.reduce((a, b) => (b.dm > a.dm ? b : a));
}

/** "Engineer (j-drive)", "Persuade". */
export const skillName = (h: Pick<Hand, "skill" | "spec">) => (h.spec ? `${h.skill} (${h.spec})` : h.skill);

/** For the screens: "Fenus Ashham: Persuade 2, SOC +1 (+3)"; "nobody aboard (−3)". */
export function handText(h: Hand): string {
  if (!h.m) return "nobody aboard (−3)";
  return `${h.name}: ${skillName(h)} ${h.untrained ? untrainedText(h) : h.level}${h.stat ? `, ${h.stat} ${sign(h.statDM)}` : ""} (${sign(h.dm)})`;
}

/**
 * A hand's DMs, named, for a check's working: "Astrogation 2", "EDU +1"; "Electronics (remote ops) untrained,
 * Jack-of-all-Trades 2"; "nobody to do it −3".
 */
export function handDMs(h: Hand): DM[] {
  if (!h.m) return [{ label: "nobody to do it", dm: h.dm }];
  const label = h.untrained ? `${skillName(h)} untrained${h.jack ? `, Jack-of-all-Trades ${h.jack}` : ""}` : skillName(h);
  return [{ label, dm: h.level }, ...(h.stat ? [{ label: h.stat, dm: h.statDM }] : [])];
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
  const dms = c.dms.filter((d) => d.dm !== 0).map((d) => `${d.dm >= 0 ? "+" : ""}${d.dm} ${d.label}`).join(" ");
  return `${c.name}: 2D ${c.roll}${dms ? " " + dms : ""} = ${c.total} vs ${c.target}+, ${c.success ? "success" : "failure"} (Effect ${c.effect >= 0 ? "+" : ""}${c.effect})`;
}

/** The DM a check's Effect passes to the next in a task chain (Core p63). */
export const chainDM = (effect: number) => (effect <= -6 ? -3 : effect <= -2 ? -2 : effect === -1 ? -1 : effect === 0 ? 1 : effect <= 5 ? 2 : 3);

/** The chance (0 to 1) 2D + dm comes to at least `target`. */
export function chance(dm: number, target: number): number {
  let n = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b + dm >= target) n++;
  return n / 36;
}
