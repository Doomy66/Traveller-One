/**
 * Hunters who have only a description of us (foes.ts inspectors; the user's, 17 December 2026). They hold the ship up to the
 * Advisory: Electronics (sensors), 8+, with a DM for how good the description is (+2 from a ship that made us out in full,
 * 0 in part, −2 little but a hull; sensing.ts sightDM), and over our sensor operator's jamming, as anyone working out who
 * we are must beat it (sensing.ts beatsJam; the user's, 18 December 2026: all five inspections fitted). And they look through the hold for what was taken in the attack
 * itself: goods cleaned since can't be told from any others. Either one, and we are arrested for that attack; the goods
 * first, since they prove it (playtest, 17 December 2026: tried for another attack, with nothing to show for it).
 * Our renown in the polity (honours.ts, the user's, 18 December 2026) is in our favour on the jamming side.
 */
import { attacksOf, type Law, type Offence } from "../law";
import { dice } from "../seeded";
import { andList, signed } from "../text";
import type { Lot } from "../trade/cargo";
import type { CombatState } from "./engine";
import { beatsJam, jammingDMs } from "../sensing";
import { totalDM } from "../skills";

const LOOK = (dm: number) => (dm > 0 ? "a good description" : dm < 0 ? "a poor description" : "a fair description");

/** Whether an inspection could turn anything up: an Advisory out (its description), or goods aboard from an attack on record. */
export const inspectionRisk = (law: Law, hold: readonly Lot[]): boolean => !!law.advisory
  || attacksOf(law).some((o) => !o.named && o.fight !== undefined && hold.some((l) => l.kind === "goods" && l.raid === o.fight));

/** What they turn up: the attack they have us for, if any, and what to say of it. `goods`: the stolen goods they found aboard; `renown`: ours with their polity (honours.ts renownAt). */
export function inspection(law: Law, c: CombatState, goods: readonly Lot[], renown = 0): { found?: Offence; text: string } {
  const after = attacksOf(law).filter((o) => !o.named).sort((a, b) => (b.look ?? 0) - (a.look ?? 0)), best = law.advisory ? after[0] : undefined;
  const taken = after.find((o) => o.fight !== undefined && goods.some((l) => l.kind === "goods" && l.raid === o.fight));
  const dm = c.ships.pirate.crew.sensors.dm, look = best?.look ?? 0, roll = dice(c.seed, "inspection").roll(2), total = roll + dm + look;
  const us = c.ships.player, jamDM = totalDM(jammingDMs(us)), jamRoll = dice(c.seed, "inspection jam").roll(2), jam = jamRoll + jamDM + renown;
  const match = best && beatsJam(total, jam) ? best : undefined, found = taken ?? match;
  const said = [...(best ? [`${match ? "we fit" : "we don't fit"} the description on the Advisory (Electronics (sensors), 2D ${roll} ${signed(dm)}, ${LOOK(look)} ${signed(look)} = ${total}; 8+ and over our jamming, ${us.crew.sensors.name}, 2D ${jamRoll} ${signed(jamDM)}${renown ? `, renown ${signed(renown)}` : ""} = ${jam})`] : []),
    taken ? `goods from ${taken.why} were in the hold` : "nothing in the hold came from an attack they know of"];
  return { ...(found ? { found } : {}), text: `The hunters inspected the ship: ${andList(said)}. ${found ? "They have us." : "They let us go, and won't trouble us again unless there's another attack."}` };
}
