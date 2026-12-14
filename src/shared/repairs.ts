/**
 * Saves put right on load, after a bug left them wrong.
 *
 * Patrons sharing an id (fixed 28 November 2026): two asks round started in the same game hour had the same seed, so
 * their patrons had the same id, and taking one took the first with that id. Exact copies are dropped and the others
 * renamed `<id>#2` and on, as game.ts heardAfter now does as they are met.
 *
 * At Nyma on 139-1111 that took Corin Dellacroix's job (10 t to Escobarre, 10 days) when the captain took Rhea
 * Strand's (12 t to Terdis, 50 days): the user's word, 28 November 2026. Her job is put in its place, taken on
 * 140-1111, her goods in the hold; his goes back to being offered, his goods out of the hold.
 */
import { LOG_CAP } from "./logarchive";
import type { ShipState } from "./game";
import type { Patron } from "./patrons";

/**
 * The patrons with their ids made unique, and the Nyma job swapped back, noted in the log on `today`. Unchanged (the
 * same object) if nothing was wrong. `addDays` is game.ts's, passed in so this needn't import it back.
 */
export function repairJobs(ship: ShipState, today: string, addDays: (date: string, days: number) => string): ShipState {
  const list = ship.patrons ?? [];
  if (new Set(list.map((p) => p.id)).size === list.length) return ship;
  const seen = new Map<string, string[]>(), ids = new Set<string>(), patrons: Patron[] = [];
  for (const p of list) {
    const copies = seen.get(p.id) ?? [];
    const text = JSON.stringify(p);
    if (copies.includes(text)) continue;
    seen.set(p.id, [...copies, text]);
    let id = p.id;
    for (let n = 2; ids.has(id); n++) id = `${p.id}#${n}`;
    ids.add(id);
    patrons.push(id === p.id ? p : { ...p, id });
  }
  let hold = ship.hold, log = ship.log ?? [];
  const NYMA = "1105|Beyo 2107|139-1111|10.998|ask|p";
  const corin = patrons.find((p) => p.id === NYMA && p.who === "Corin Dellacroix");
  const rhea = patrons.find((p) => p.id.startsWith(`${NYMA}#`) && p.who === "Rhea Strand");
  if (corin?.taken && rhea?.taken && !corin.done && !rhea.done && hold.some((l) => l.kind === "freight" && l.mission === NYMA)) {
    const taken = rhea.taken, due = addDays(taken, rhea.mission.days);
    const { taken: _t, due: _d, ...offered } = corin;
    patrons.splice(patrons.indexOf(corin), 1, offered);
    patrons.splice(patrons.indexOf(rhea), 1, { ...rhea, taken, due });
    hold = [...hold.filter((l) => !(l.kind === "freight" && l.mission === NYMA)),
      { kind: "freight", id: `${rhea.id}|lot`, tons: rhea.mission.tons ?? 0, from: rhea.at, to: rhea.mission.to, fee: 0, due, mission: rhea.id }];
    log = [`${today} Put right: the job taken at Nyma was Rhea Strand's, ${rhea.mission.tons} t to ${rhea.mission.toName} by ${due}, not Corin Dellacroix's (still on offer until ${corin.until}).`, ...log].slice(0, LOG_CAP);
  }
  return { ...ship, patrons, hold, log };
}
