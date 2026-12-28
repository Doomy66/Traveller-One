/**
 * Expert programs run in somebody's own head (the user's, 28 December 2026): a wafer jack (Core p106) or a neural jack
 * (Central Supply Catalogue p60), and the programs bought for it, one skill to each. All of it is theirs, bought in
 * Char-Gen, whose list of them this reads; none of it is the ship's.
 *
 * - A program lends its skill at its level less one to somebody without it, or DM+1 to somebody with it (Core p111).
 *   Core lets it be used with no Intellect program, which the Catalogue (p70) asks for: Core's way is taken.
 * - A wafer jack's are for checks made with INT or EDU. A neural jack, or a wafer jack with a neural link, lends physical
 *   skills as well, which come only as Expert/1.
 * - It runs programs up to its Bandwidth at once: 2, or 3 at TL15. Which is the player's to say (CrewMember.programs), else
 *   the first bought that fit. Changing them takes no time, but can't be done in a fight, on foot or in space.
 * - Beside the ship's own Expert software (expert.ts) the better of the two counts, not both.
 */
import { expertCalled, jackAmong, PHYSICAL_EXPERTS } from "@chargen/rules/expert";
import type { CrewMember } from "./crew";

/** Whoever may have a jack: one of the crew, or somebody of whom only the skills are known. */
export type Wired = Pick<CrewMember, "skills"> & Partial<Pick<CrewMember, "benefits" | "programs">>;
export interface Program { skill: string; level: number }
interface Head { jack: ReturnType<typeof jackAmong>; programs: Program[] }

const NONE: Head = { jack: undefined, programs: [] }, heads = new WeakMap<readonly string[], Head>();
/** Their jack, and the programs they own, the best of each skill, in the order they were bought. */
export function headOf(m: Wired): Head {
  const all = m.benefits?.possessions;
  if (!all?.length) return NONE;
  let h = heads.get(all);
  if (!h) {
    const programs: Program[] = [];
    for (const p of all) { const e = expertCalled(p), had = e && programs.find((x) => x.skill === e.skill); if (had) had.level = Math.max(had.level, e.level); else if (e) programs.push({ ...e }); }
    heads.set(all, h = { jack: jackAmong(all), programs });
  }
  return h;
}

/** Whether their jack can run it at all: one for a physical skill only if it reaches the nerves. */
const reaches = (jack: Head["jack"], p: Program): boolean => !!jack && (jack.neural || !PHYSICAL_EXPERTS.includes(p.skill));
const NOTHING: Readonly<Record<string, number>> = {};
/** What runs in it now, by skill ("Engineer (j-drive)" → 2). */
export function runningIn(m: Wired): Readonly<Record<string, number>> {
  const { jack, programs } = headOf(m);
  if (!jack || !programs.length) return NOTHING;
  const out: Record<string, number> = {}, picked = m.programs ? m.programs.flatMap((s) => programs.find((p) => p.skill === s) ?? []) : programs;
  let free = jack.bandwidth;
  for (const p of picked) if (reaches(jack, p) && p.level <= free) { out[p.skill] = p.level; free -= p.level; }
  return out;
}
/** The Bandwidth left in it. */
export const roomIn = (m: Wired): number => (headOf(m).jack?.bandwidth ?? 0) - Object.values(runningIn(m)).reduce((t, l) => t + l, 0);
/** Why a program of theirs can't be set running or stopped now, or null. `fighting`: in a fight, on foot or in space. */
export function cantRun(m: Wired, p: Program, fighting: boolean): string | null {
  const { jack } = headOf(m), room = roomIn(m);
  return !jack ? "No wafer or neural jack to run it" : !reaches(jack, p) ? "A physical skill: it takes a neural jack, or a neural link with the wafer jack" : fighting ? "Not in a fight"
    : !runningIn(m)[p.skill] && p.level > room ? `It needs Bandwidth ${p.level}, and ${room} is free: stop another first` : null;
}
/** `m` with a program of theirs set running, or stopped. */
export function setRunning(m: CrewMember, skill: string, on: boolean): CrewMember {
  const now = Object.keys(runningIn(m)).filter((s) => s !== skill);
  return { ...m, programs: on ? [...now, skill] : now };
}

/** The level of whichever of these programs serves a skill: a speciality's own, or the best of the skill's with none named; 0 for none. */
export function servedBy(programs: Readonly<Record<string, number>>, skill: string, spec?: string): number {
  if (spec) return programs[`${skill} (${spec})`] ?? programs[skill] ?? 0;
  let best = 0;
  for (const k in programs) if (k === skill || k.startsWith(`${skill} (`)) best = Math.max(best, programs[k]!);
  return best;
}
/** "Gun Combat (slug)" as its skill and its speciality. */
export function partsOf(skill: string): { name: string; spec?: string } { const m = /^(.+?) \((.+)\)$/.exec(skill); return m ? { name: m[1]!, spec: m[2]! } : { name: skill }; }
