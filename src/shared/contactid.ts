/**
 * A contact's id, made and read here and nowhere else (the review of 17 December 2026: some twenty places took one
 * apart to see whose ship she was). The text is kept in the save (the ship targeted, the ships gone, a fight's contact),
 * so its form can't change:
 *   "m|<job>|t"            a mission's target
 *   "m|<job>|w"            the lost ship of a search
 *   "m|<job>|r"            a rival searching for her too
 *   "m|<job>|p<n>|<stay>"  one of an area's pirates, and which of her stays it is
 *   "d|<find>"             a find on the sensors (encounters.ts Derelict)
 *   "s|<ruin or job>"      the ship that follows us for what we took out of a ruin (shadow.ts)
 * Anything else is ordinary traffic. A job's own id has bars in it, so a part is read from the end.
 */

/** What a mission's ship is to it. */
export type MissionPart = "target" | "lost" | "rival" | "pirate";

const LETTER = { target: "t", lost: "w", rival: "r" } as const;
const PART: Readonly<Record<string, MissionPart>> = { t: "target", w: "lost", r: "rival" };

/** The id of a mission's target, lost ship or rival. */
export const missionShipId = (job: string, part: keyof typeof LETTER): string => `m|${job}|${LETTER[part]}`;
/** The id of the `n`th of an area's pirates, on the stay numbered. */
export const areaPirateId = (job: string, n: number, stay: number): string => `m|${job}|p${n}|${stay}`;
/** The id of a find, as a contact. */
export const findContactId = (find: string): string => `d|${find}`;

/** The mission a contact belongs to and what she is to it, running or not; null if she is nobody's. */
export function missionShipOf(id: string): { job: string; part: MissionPart } | null {
  const m = /^m\|(.+)\|(?:([twr])|p\d+\|[^|]*)$/.exec(id);
  return m ? { job: m[1]!, part: m[2] ? PART[m[2]]! : "pirate" } : null;
}

/** The id of the ship that follows us, and whether a contact is her. */
export const shadowShipId = (thing: string): string => `s|${thing}`;
export const isShadow = (id: string | undefined): boolean => !!id?.startsWith("s|");

/** The find a contact is, by its own id; null if she isn't one. */
export const findOf = (id: string): string | null => (id.startsWith("d|") ? id.slice(2) : null);
