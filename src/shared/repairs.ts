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
import { logDate, type GameState, type ShipState } from "./game";
import type { Patron } from "./patrons";
import { payUnsalaried, type CrewMember } from "./crew";
import { memberKey } from "./funds";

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

/**
 * A one-off repair to the player's save (the user's request, 2026-11-25): pooled credits turned off there before
 * cashing out was recorded (funds.ts syncPooled) left the account, Cr97,111,784 in all, and went on no one's record.
 * What each took, worked out from the ledger (the account at Cr242,108,254 before, Cr144,996,471 after, to the
 * credit), becomes their own cash, so pooling again buys them in with it. Only that crew (seed 1105), only those
 * whose record still shows what they mustered out with and who have nothing pooled now, and only once.
 */
const CASH_OUT_REPAIR = "cash-out 216-1108";
const CASH_OUT_1105: [string, number, number][] = [
  ["Niael Forrwick", 21000, 30_449_259], ["Rzuknaz", 20000, 28_999_294], ["Hwokho'ryu", 41000, 18_909_875], ["Dava Elmford", 12500, 18_124_559],
  ["Maro Hartan", 10000, 203_176], ["Garan Brannton", 10000, 203_176], ["Corel Elmwick", 27500, 98_008], ["Unaon Kellwick", 35000, 63_291], ["Ftahftahiyryu", 30000, 61_146],
];
export function repairCashOut(g: GameState, crew: CrewMember[]): { g: GameState; crew: CrewMember[] } | null {
  if (g.ship.crewSeed !== 1105 || g.ship.repaired?.includes(CASH_OUT_REPAIR)) return null;
  const pooled = g.ship.pooled ?? {}, lines: string[] = [];
  const after = crew.map((m) => {
    const row = CASH_OUT_1105.find(([name, was]) => name === m.name && m.benefits?.cash === was);
    if (!row || !m.benefits || (pooled[memberKey(m)]?.units ?? 0) > 0) return m;
    lines.push(`${logDate(g)} ${m.name}'s record put right: Cr${row[2].toLocaleString()}, what they took from the ship's account when pooled credits were turned off on 216-1108.`);
    return { ...m, benefits: { ...m.benefits, cash: row[2] } };
  });
  return { crew: lines.length ? after : crew,
    g: { ...g, ship: { ...g.ship, repaired: [...(g.ship.repaired ?? []), CASH_OUT_REPAIR], ...(lines.length ? { log: [...lines, ...(g.ship.log ?? [])].slice(0, LOG_CAP) } : {}) } } };
}

/**
 * Crew on Cr0 in a post the crew table now pays (crew.ts payUnsalaried: a scientist, before the house rule of
 * 2026-11-27 gave them Cr4,000) are put on their post's salary, and the log says so.
 */
export function paySalaried(g: GameState, crew: CrewMember[]): { g: GameState; crew: CrewMember[] } | null {
  const r = payUnsalaried(crew);
  if (!r) return null;
  const lines = r.who.map((w) => `${logDate(g)} ${w.name} now draws Cr${w.salary.toLocaleString()} every four weeks as ${w.post}: the post had no salary before.`);
  return { crew: r.crew, g: { ...g, ship: { ...g.ship, log: [...lines, ...(g.ship.log ?? [])].slice(0, LOG_CAP) } } };
}
