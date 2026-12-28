/**
 * Pirate ships met (the user's, 14 December 2026, design question 6: the Cutthroat Bargain was met twice in 14 days,
 * the second time after we had taken her as a prize). Every pirate ship we fight is remembered with what became of her:
 *
 * - Her name is never given to another ship. A pirate's name is rolled again until it is one not met (shipnames.ts
 *   pirateName, 1,600 of them); if every one has been met, names repeat again (the user's 1a).
 * - One that got away (she ran, or we did, or we gave in to her) may come back: a pirate hail within RETURN_PC parsecs
 *   of where she was last met, a fortnight or more later, is hers one time in RETURN_ODDS, under her own name and in
 *   her own design, and the log says when and where she got away (house rule: the books give no figures).
 */
import { hexDistance, parseSectorHex } from "@planethex/location";
import { pirateName } from "../shipnames";
import { sheIsBeaten, weGaveIn, type Outcome, type CombatState } from "./engine";
import type { CombatShip } from "./ships";
import { dayOf } from "../calendar";

export interface Raider {
  name: string;
  /** Her design (ship.ts DESIGNS), to come back in. */
  type: string;
  /** Where (a world's key) and when she was last met. */
  at: string;
  date: string;
  /** Still out there, or done with: destroyed, or disabled and taken or left. */
  fate: "at large" | "destroyed" | "disabled";
  /** How it was left, for one at large: we gave in to her, or it was we who got away. */
  how?: "robbed us" | "lost us";
}

/** How far from where she was last met a raider that got away may turn up again, in parsecs. */
export const RETURN_PC = 4;
/** One pirate hail in this many, where one that got away is about, is hers. */
export const RETURN_ODDS = 4;
/** How soon she may come back, in days: she has to lick her wounds, or spend what she took. */
export const RETURN_DAYS = 14;
/** How many to remember: far more than the names there are, so none is forgotten in practice. */
const KEEP = 2000;

/** Her fate, from how the fight ended for her. */
export function fateOf(o: Outcome | null): Raider["fate"] {
  return o === "pirates destroyed" ? "destroyed" : sheIsBeaten(o) ? "disabled" : "at large";
}

/** Each pirate ship in a fight that has ended, with what became of her. */
export function raidersOf(c: CombatState, at: string, date: string): Raider[] {
  const out: Raider[] = [], seen = new Set<string>();
  const add = (sh: CombatShip, o: Outcome | null) => {
    // A small craft (a pinnace off her) goes with her mother ship: not a raider of its own.
    if (seen.has(sh.name) || sh.tons < 100) return;
    seen.add(sh.name);
    const fate = fateOf(o), how = weGaveIn(c.outcome) ? "robbed us" as const : c.outcome === "escaped" || c.outcome === "jumped" ? "lost us" as const : undefined;
    out.push({ name: sh.name, type: sh.type, at, date, fate, ...(fate === "at large" && how ? { how } : {}) });
  };
  for (const f of c.fallen ?? []) add(f.ship, f.outcome);
  add(c.ships.pirate, c.scuttled ? "pirates destroyed" : c.outcome);
  // Those still with her when it ended (we ran, or gave in): at large.
  for (const w of c.wing ?? []) add(w.ship, null);
  return out;
}

/** The raiders remembered, with these met: newest first, each once. */
export function remembered(old: readonly Raider[] | undefined, met: readonly Raider[]): Raider[] {
  const names = new Set(met.map((r) => r.name));
  return [...met, ...(old ?? []).filter((r) => !names.has(r.name))].slice(0, KEEP);
}

/** A name for a new pirate ship: as rolled, unless that one has been met, when rolled again from `r` until it is new. */
export function freshName(name: string, taken: ReadonlySet<string>, r: () => number, space?: string): string {
  if (!taken.has(name)) return name;
  let n = name;
  for (let i = 0; i < 200 && taken.has(n); i++) n = pirateName(r, space);
  return n;
}

const hexOf = (key: string): { sector: string; hex: ReturnType<typeof parseSectorHex> } | null => {
  const m = /^(?:(\S+) )?(\d{4})$/.exec(key);
  return m ? { sector: m[1] ?? "", hex: parseSectorHex(m[2]!) } : null;
};

/** Parsecs between two worlds' keys; Infinity if they can't be compared (different sectors). */
export function apart(a: string, b: string): number {
  if (a === b) return 0;
  const x = hexOf(a), y = hexOf(b);
  return x && y && x.hex && y.hex && x.sector === y.sector ? hexDistance(x.hex, y.hex) : Infinity;
}

/** A raider that got away, come back for this hail (one time in RETURN_ODDS when one is about), or null. */
export function returning(raiders: readonly Raider[] | undefined, at: string, today: number, r: () => number): Raider | null {
  const about = (raiders ?? []).filter((x) => x.fate === "at large" && apart(x.at, at) <= RETURN_PC && today - dayOf(x.date) >= RETURN_DAYS);
  if (!about.length || r() >= 1 / RETURN_ODDS) return null;
  return about[Math.floor(r() * about.length)]!;
}

/** What the log says of one met before. */
export function metBefore(x: Raider, here: string): string {
  const d = apart(x.at, here);
  const where = d === 0 ? "in this system" : `${d === 1 ? "a parsec" : `${d} parsecs`} from here`;
  return `We have met her before: ${x.how === "robbed us" ? "we gave in to her" : x.how === "lost us" ? "we got away from her" : "she got away from us"} on ${x.date}, ${where}.`;
}
