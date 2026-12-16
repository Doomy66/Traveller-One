/**
 * Numbers that fall the same way every time, from a text or a seed: the dice of anything that must come out alike
 * wherever and whenever it is asked for (a port's market, a contact's ship, who is looking for work). Every one of
 * these is in saved games or in what the player has already seen, so none may change: a new use takes one as it is.
 */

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
