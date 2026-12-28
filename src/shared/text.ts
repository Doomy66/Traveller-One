/** How the game writes things, one way everywhere: text made safe for a page, credits, DMs, a capital to start. Distances are kmText's (distance.ts). */

/** Text as a page shows it, with nothing in it read as markup. */
export function esc(t: string): string {
  return t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

/** Credits, to the nearest: "Cr12,500", "−Cr300". */
export const cr = (n: number): string => `${Math.round(n) < 0 ? "−" : ""}Cr${Math.abs(Math.round(n)).toLocaleString()}`;

/** So many of a thing: "1 round", "3 rounds". For a word that takes an s. */
export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A DM or a change, with its sign: "+2", "−1", "+0". */
export const signed = (n: number): string => (n >= 0 ? `+${n}` : `−${-n}`);

/** With a capital to start. */
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A list in words: "a", "a and b", "a, b and c". */
export const andList = (xs: readonly string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** "the Imperium's", "the Sword Worlds'". */
/** With its article: "a Vargr", "an Ebokin". */
export const anA = (s: string): string => `${/^[aeiou]/i.test(s) ? "an" : "a"} ${s}`;
export const possessive = (s: string) => (s.endsWith("s") ? `${s}'` : `${s}'s`);

/** A party of people in words: by name, or the first and how many more once there are too many to read (over four). */
export const partyText = (names: readonly string[]): string => (names.length > 4 ? `${names[0]} and ${names.length - 1} others` : andList(names));

/** What went wrong, for the player or the console. */
export const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));
