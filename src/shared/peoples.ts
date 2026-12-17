/**
 * Who lives at a world, as far as a crew goes: the share of Vargr and of Aslan among those looking for a berth there, and
 * in the crew of a game begun there (the user's, 17 December 2026). Char-Gen rolls only those two besides humans.
 */
import { npcSpecies } from "@chargen/engine/npc";
import { remarksOf, type Universe, type World } from "./universe";

/** The chance of each, 0 to 1: the rest are human. */
export interface Peoples { aslan: number; vargr: number }

/** Their share in their own powers' space: a house figure, as the books give none (Char-Gen's for the Aslan of the Glorious Empire). */
const AT_HOME = 0.7;

/** A published share: tenths, or "W" for the whole world ("Varg8", "AslaW"). Not "0", some but under a tenth: Char-Gen's own mix has that many. */
const shareOf = (remarks: readonly string[], people: string): number | undefined => {
  const digit = remarks.map((r) => new RegExp(`^${people}([1-9W])$`).exec(r)?.[1]).find((x) => x !== undefined);
  return digit === undefined ? undefined : digit === "W" ? 1 : Number(digit) / 10;
};

/** The shares at a world: as published, else by whose space it is. Null anywhere else: Char-Gen's own mix (85% human). */
export function peoplesAt(u: Universe, w: World): Peoples | null {
  const remarks = remarksOf(u, w), aslan = shareOf(remarks, "Asla"), vargr = shareOf(remarks, "Varg");
  if (aslan !== undefined || vargr !== undefined) return { aslan: aslan ?? 0, vargr: vargr ?? 0 };
  if (/^(V|NaVa)/.test(w.allegiance)) return { aslan: 0, vargr: AT_HOME };
  if (/^(As|GlEm|NaAs)/.test(w.allegiance)) return { aslan: AT_HOME, vargr: 0 };
  return null;
}

/** One of them, as Char-Gen names the species. */
export function speciesFrom(p: Peoples | null, random: () => number): string {
  if (!p) return npcSpecies("core", random);
  const x = random();
  return x < p.aslan ? "aslan" : x < p.aslan + p.vargr ? "vargr" : "human";
}
