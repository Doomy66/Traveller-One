/** Small pictures of the special kit somebody has with them, to spot it in a list (the user's, 27 December 2026): on the Kit page and in a fight on foot. */
import { GRAV_BELT, weaponOf, type Kit } from "../shared/ground/kit";
import { lockerItem } from "../shared/ground/things";
import { esc } from "../shared/text";

const PICTURES = {
  heavy: "M0 4h10V2h2.5v2H16v4h-3.5v1H10l-1 5.5H5.5l1-5.5H5L3.5 13H0z",
  medikit: "M6 2h4v4h4v4h-4v4H6v-4H2V6h4z",
  belt: "M8 1l5 5h-3v4H6V6H3zM2 12h12v2.5H2z",
} as const;
const icon = (what: keyof typeof PICTURES, title: string): string => `<span class="kit-icon ${what}" role="img" aria-label="${esc(title)}" title="${esc(title)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${PICTURES[what]}"/></svg></span>`;
const nameOf = (id: string): string => lockerItem(id)?.name ?? id;

/** A heavy weapon, a medikit and a grav belt, for each of them somebody has. */
export const kitIcons = (kit: Kit): string => [
  ...kit.arms.filter((c) => weaponOf(c.weapon).bulk === "heavy").map((c) => icon("heavy", nameOf(c.weapon))),
  kit.medikit ? icon("medikit", nameOf(kit.medikit)) : "", kit.belt ? icon("belt", nameOf(GRAV_BELT)) : "",
].join("");
