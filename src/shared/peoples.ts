/**
 * Who lives at a world, as far as a crew goes: the share of Vargr and of Aslan among those looking for a berth there, and
 * in the crew of a game begun there (the user's, 17 December 2026). Char-Gen rolls only those two besides humans.
 */
import { npcSpecies } from "@chargen/engine/npc";
import { randomName } from "@chargen/rules/names";
import { flavourFor, worldNameFor } from "@planethex/gen/settle";
import { dice } from "./seeded";
import type { People } from "./survey";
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

/** Peoples who are human, for all that they are a race of their own: named as humans are. */
const HUMAN = /^(Daryen|Zhodani|Jonkeereen|Luriani|Geonee|Suerrat|Syleans|Floriani|Dynchia|Yileans|Nexxies|Murians|Zhurphani)$/;
/** One of a people: "Droyne", "Dolphin", "Aslan". */
export const oneOf = (name: string): string => (/[^su']s$/.test(name) ? name.slice(0, -1) : name);
/** Somebody of the world's own peoples met there, by their share of it, or for certain (`sure`) if there are any; null for a plain human. */
export function nativeMet(w: World, seed: string, sure = false): { called: string; name?: string } | null {
  const here = (w.peoples ?? []).filter((p) => !p.gone && (!sure || !HUMAN.test(p.name)));
  if (!here.length) return null;
  const d = dice(seed, "people"), x = d.random() * (sure ? here.reduce((n, p) => n + p.share, 0) : 1);
  let sum = 0;
  const p = here.find((q: People) => x < (sum += q.share));
  if (!p) return null;
  const called = p.name === "native" ? `${w.name} native` : oneOf(p.name);
  if (HUMAN.test(p.name)) return { called };
  // Aslan and Vargr as Char-Gen names them; the rest in the sound of their own speech, the same for all of a people.
  const known = p.name.toLowerCase();
  return { called, name: known === "aslan" || known === "vargr" ? randomName(() => d.random(), known) : worldNameFor(`${seed}:native`, flavourFor(`${p.name}:speech`)) };
}

/** One of them, as Char-Gen names the species. */
export function speciesFrom(p: Peoples | null, random: () => number): string {
  if (!p) return npcSpecies("core", random);
  const x = random();
  return x < p.aslan ? "aslan" : x < p.aslan + p.vargr ? "vargr" : "human";
}
