/**
 * The ships laid up at a yard (fleet.ts), as the save keeps them.
 */
import type { ShipState } from "./shipstate";

export type ParkedShip = import("./fleet").ParkedShip;

/** The ships laid up (fleet.ts). */
export const laidUp = (s: ShipState): readonly ParkedShip[] => s.laidUp ?? [];

/** The laid-up ship carrying the mortgage, if one does (only one ship ever does). */
export const loanParked = (s: ShipState): ParkedShip | undefined => laidUp(s).find((p) => p.loan);

/** The list with one laid-up ship replaced (null drops her), for the field: undefined once none are left. */
export function replaceLaidUp(s: ShipState, id: string, p: ParkedShip | null): ParkedShip[] | undefined {
  const list = laidUp(s).flatMap((x) => (x.id !== id ? [x] : p ? [p] : []));
  return list.length ? list : undefined;
}
