/**
 * Numbers that fall the same way every time, from a text or a seed: the dice of anything that must come out alike
 * wherever and whenever it is asked for (a port's market, a contact's ship, who is looking for work). Every one of
 * these is in saved games or in what the player has already seen, so none may change: a new use takes one as it is.
 */
import { seededRandom } from "@chargen/engine/dice";

/** A text as a whole number from 0 to 2^32 (FNV-1a), by its UTF-16 units. `from`: another start, for another number. */
export function hashOf(text: string, from = 2166136261): number {
  let h = from;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The same by characters: it parts from hashOf only in a text with a character outside the common ones (an emoji). */
export function hashByChar(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** A text as a whole number, times 31 and on, from `from`. */
export function times31(text: string, from = 0): number {
  let h = from;
  for (const c of text) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  return h;
}

/** A number from 0 to 1 from a text. Texts that differ only at the end give numbers close together: see mixedUnit. */
export const unitOf = (text: string): number => hashOf(text) / 4294967296;

/** A number from 0 to 1 from a text, well mixed: texts alike but for a letter give numbers nothing alike. */
export function mixedUnit(text: string): number {
  let h = hashOf(text);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A run of numbers from 0 to 1 for one purpose: the same parts give the same run. */
export function rng(...parts: (string | number)[]): () => number {
  let h = hashByChar(parts.join("|"));
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** A run from a whole number (mulberry32): close seeds still give runs nothing alike. */
export function mulberry32(seed: number): () => number {
  seed |= 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A run from a whole number, another way: a jump's hazards, customs' hours, the dice after a fight. */
export function shuffled(seed: number): () => number {
  let x = seed >>> 0;
  return () => { x = (Math.imul(x ^ (x >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; return x / 4294967296; };
}

/** A run from a whole number, another way (a linear congruential one): people's looks, and the ships seen outside. */
export function stepped(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/** A whole number from 0 to 2^31 from any number, by its sine: the seeds of those looking for work. */
export const sineSeed = (x: number): number => Math.floor(Math.abs(Math.sin(x)) * 2 ** 31);

/** A run from a whole number, another way (Park and Miller's): where stars, grit and screens fall on the bridge. */
export function scattered(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

// ---- Dice ------------------------------------------------------------------------
//
// Two kinds of roll. What is there in the world (a port's market, a ship's crew, a find's damage, who is looking for
// work) falls from a seed, so it is the same each time it is looked at. What somebody tries (a skill check, the hours
// a job takes) is thrown live, by rules.ts `check`, `spanD` and `d6`, and is kept in the save once made. A fight has
// its own run, kept with it (combat/engine.ts), so a fight loaded again goes on as it would have.

/** One die from a run of numbers. */
export const dieOf = (random: () => number): number => Math.floor(random() * 6) + 1;
/** Two dice from a run. */
export const twoDice = (r: () => number): number => dieOf(r) + dieOf(r);

/** A run of numbers thrown as dice. */
export interface Dice { d6(): number; roll(n: number): number; random(): number }

export const diceFrom = (random: () => number): Dice => {
  const d6 = () => dieOf(random);
  return { d6, random, roll: (n) => Array.from({ length: n }, d6).reduce((a, b) => a + b, 0) };
};

/** Dice for one purpose: the same parts give the same rolls. */
export const dice = (...parts: (string | number)[]): Dice => diceFrom(seededRandom(hashOf(parts.join("|"))));

/** One of a list, by three dice read as a number from 0 to 215 (even enough for short lists). */
export const pickOf = <T>(d: Dice, list: readonly T[]): T => list[((d.d6() - 1) * 36 + (d.d6() - 1) * 6 + d.d6() - 1) % list.length]!;

/** One of several by weight, from one number of a run. */
export function weighted<T>(r: () => number, ...opts: [T, number][]): T {
  let x = r() * opts.reduce((t, [, w]) => t + w, 0);
  for (const [o, w] of opts) if ((x -= w) <= 0) return o;
  return opts[0]![0];
}
