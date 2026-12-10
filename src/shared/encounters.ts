/**
 * Space encounters (Core Rulebook pp155-156).
 *
 * Once a game day, away from port and out of jump, 1D: on a 6 something is
 * met, a D66 on the Space Encounters table with the kind of space's DM on the
 * first die (near a highport +3, otherwise traffic.ts spaceOf). What can be
 * met without a fight is played out:
 * - police hail and scan the ship (a fine if it has ignored a distress call
 *   lately, house rule), and may board and search a ship carrying contraband
 *   (trade/contraband.ts policeBoard);
 * - distress calls and escape pods: answer (time; usually survivors and a
 *   reward, now and then a trap that breaks off, or a wreck to salvage) or
 *   ignore (a crime the police may hear of);
 * - derelicts, junk and dumped cargo: salvage them (the book's Salvage table,
 *   2D with a DM for the damage, rolled for each find, D3 rolls on 8+) or leave them;
 * - collisions with junk or micrometeorites: 1D hull damage;
 * - solar flares, rocks, stations and other ships: logged.
 * Pirates (11, 21, 61) start a fight (combat/game.ts startPirates, passed in by
 * the caller), as does the trap behind a false distress call; hostile ships
 * (24, 51) still only shadow the ship and break off.
 * Rolls are seeded by the system and the day.
 */
import { addTask, withHud, HULL_LOSS, type GameState, type Lot } from "./game";
import { dayOf, parsecs, type Universe, type World } from "./universe";
import { spaceOf } from "./traffic";
import { starportOf } from "./starport";
import { SHIP } from "./ship";
import { spanD } from "./rules";
import { GOODS } from "./trade/tables";
import { cargoTons } from "./trade/market";
import { policeBoard } from "./trade/contraband";
import { huntersNear, warningOf } from "./law";
import { PRIZE_SHARE } from "./marque";

function rng(...parts: (string | number)[]): () => number {
  let h = 2166136261;
  for (const c of parts.join("|")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
const d6 = (r: () => number) => Math.floor(r() * 6) + 1;

/** The chance of an encounter in an hour, at the book's 1 in 6 a day. */
export const HOURLY = 1 - Math.pow(5 / 6, 1 / 24);

/** An encounter waiting on the captain: answer a distress call, or salvage a find. */
export interface PendingEvent {
  id: string;
  kind: "distress" | "salvage";
  title: string;
  text: string;
  /** For salvage: the Salvage table's DM (0 to -6 by the damage); a cargo pod goes straight to cargo. */
  dm?: number;
  pod?: boolean;
  /** A beaten pirate ship: a wreck to strip, or (disabled, her crew surrendered) a prize; her turrets and what they're worth new (Cr). */
  pirate?: { prize: boolean; ship: string; turrets: { label: string; value: number; state: string }[]; crew?: number; value?: number; condition?: number; victim?: boolean };
  prizeOffer?: import("./marque").PrizeOffer;
}

/**
 * Time spent on an encounter: under way, the trip takes that much longer (the
 * ship stopped for it); otherwise it is a task, like any other.
 */
function spend(g: GameState, label: string, hours: number): GameState {
  const t = g.ship.trip;
  if (!t) return addTask(g, { label, hours });
  return { ...g, ship: { ...g.ship, trip: { ...t, hours: t.hours + hours, realMs: t.realMs + hours * 3_600_000 } } };
}

function logged(g: GameState, line: string): string[] {
  return [`${g.date} ${line}`, ...(g.ship.log ?? [])].slice(0, 500);
}

/**
 * How damaged a find is, rolled when it's found and told before the captain decides (Core p156: DM 0 to -6 on the
 * Salvage table by the damage; the user's, 6 December 2026). 1D-1, and `worse` more for what's broken already (junk,
 * a stripped wreck). `text` reads after the find's name: "badly damaged (DM-4 on the Salvage table: ...)".
 */
export function damaged(id: string, worse = 0): { dm: number; text: string } {
  const dm = -Math.min(6, d6(rng(id, "damage")) - 1 + worse);
  const word = ["intact, only cold and dark", "barely damaged", "lightly damaged", "damaged", "badly damaged", "wrecked", "barely holding together"][-dm]!;
  return { dm, text: `${word} (DM${dm === 0 ? "+0" : dm} on the Salvage table: a Hazard on 2D ${3 - dm} or less)` };
}

/** The Space Encounters table's D66 (Core p155), by its two dice (first 0-9 after the DM), as what the game does with each. */
type Outcome =
  | { k: "sight"; what: string } | { k: "dark" } | { k: "collision"; what: string } | { k: "flare" }
  | { k: "salvage"; what: string; worse?: number } | { k: "pod" } | { k: "distress"; what: string } | { k: "police" } | { k: "patron" } | { k: "pirates" } | { k: "hostile" };

function outcome(first: number, second: number): Outcome {
  const T: Record<number, Outcome> = {
    1: { k: "salvage", what: "an alien derelict" }, 2: { k: "flare" }, 3: { k: "sight", what: "an empty rock" },
    4: { k: "sight", what: "an ore-bearing asteroid" }, 5: { k: "sight", what: "an alien vessel on some errand" }, 6: { k: "sight", what: "a rock hermit's home" },
    11: { k: "pirates" }, 12: { k: "salvage", what: "a derelict ship" }, 13: { k: "salvage", what: "an abandoned space station" },
    14: { k: "sight", what: "a comet" }, 15: { k: "sight", what: "an ore-bearing asteroid" }, 16: { k: "distress", what: "a ship in distress" },
    21: { k: "pirates" }, 22: { k: "sight", what: "a free trader" }, 23: { k: "collision", what: "a micrometeorite storm" }, 24: { k: "hostile" },
    25: { k: "sight", what: "a mining ship" }, 26: { k: "sight", what: "a scout ship" },
    31: { k: "sight", what: "an alien vessel" }, 32: { k: "salvage", what: "drifting space junk", worse: 1 }, 33: { k: "sight", what: "a far trader" },
    34: { k: "salvage", what: "a derelict" }, 35: { k: "sight", what: "a safari ship" }, 36: { k: "distress", what: "an escape pod" },
    41: { k: "sight", what: "a passenger liner" }, 42: { k: "distress", what: "a ship in distress" }, 43: { k: "sight", what: "a colony ship" },
    44: { k: "sight", what: "a scout ship" }, 45: { k: "sight", what: "a space station" }, 46: { k: "sight", what: "an X-boat courier" },
    51: { k: "hostile" }, 52: { k: "sight", what: "garbage ejected from a ship" }, 53: { k: "sight", what: "a hospital ship" },
    54: { k: "sight", what: "a lab ship" }, 55: { k: "patron" }, 56: { k: "police" },
    61: { k: "pirates" }, 62: { k: "sight", what: "a noble's yacht" }, 63: { k: "sight", what: "a warship" }, 64: { k: "sight", what: "a cargo vessel" },
    65: { k: "sight", what: "a navigation buoy" }, 66: { k: "sight", what: "an unusual ship" },
    71: { k: "collision", what: "space junk" }, 72: { k: "sight", what: "an automated vessel" }, 73: { k: "sight", what: "a free trader" },
    74: { k: "pod" }, 75: { k: "police" }, 76: { k: "sight", what: "a cargo hauler" },
    81: { k: "sight", what: "a passenger liner" }, 82: { k: "sight", what: "an orbital factory" }, 83: { k: "sight", what: "an orbital habitat" },
    84: { k: "sight", what: "an orbital habitat" }, 85: { k: "sight", what: "a communications satellite" }, 86: { k: "sight", what: "a defence satellite" },
    91: { k: "sight", what: "a pleasure craft" }, 92: { k: "sight", what: "a space station" }, 93: { k: "police" },
    94: { k: "sight", what: "a cargo hauler" }, 95: { k: "sight", what: "a system defence boat" }, 96: { k: "sight", what: "a Grand Fleet warship" },
  };
  return T[first * 10 + second] ?? { k: "sight", what: "a passing ship" };
}

/**
 * Near the port, km: the highport's DM+3 counts within this of the main world (the user's, 10 December 2026), so a
 * ship out at a belt's sites or crossing the system meets what the system's own kind of space brings.
 */
export const NEAR_PORT_KM = 1_000_000;

/**
 * The DM for where the ship is: near the main world's highport +3, else the system's kind of space. `portKm`: how far
 * the ship was from the main world at game hour `atH` (the encounter's), km, where the caller knows the system; without
 * it, as before, by her place.
 */
function spaceDM(g: GameState, w: World, atH: number, portKm?: (g: GameState, atH: number) => number): number {
  const atMain = portKm ? portKm(g, atH) <= NEAR_PORT_KM : g.ship.loc.body === "main" || g.ship.loc.body === "highport" || g.ship.loc.mode === "docked";
  return atMain && starportOf(w.uwp, w.seed).highport && g.ship.loc.mode !== "clear" ? 3 : spaceOf(w).dm;
}

/**
 * The book's chance of an encounter is 1 in 6 a day (1D, a 6). The game rolls
 * it hour by hour instead, at the same rate (1 - (5/6)^(1/24), about 0.76% an
 * hour), so a few hours in space count as much as they should: each game hour
 * away from port and out of jump may bring one, at a moment of its own within
 * the hour, when the game clock gets there, whether time is passing live or
 * being fast-forwarded (the caller stops a fast-forward when one needs the
 * captain, a fight or an event to answer: game.ts stopFastForward; one that is
 * only logged lets it run on). `stored` is the state as saved, `current` the same
 * with the clock moved on to now (game.ts now()). Hours are dealt with in
 * order, one encounter at a time, and at most the last three days' are caught
 * up after a long gap. Returns the new state and whether an encounter
 * needs the captain (`happened`), or null if nothing changed.
 */
export function resolveEncounters(stored: GameState, current: GameState, u: Universe,
  pirates?: (g: GameState, hour: number, kind: "pirates" | "hostile" | "arrest" | "hunters") => GameState,
  portKm?: (g: GameState, atH: number) => number): { state: GameState; happened: boolean; at?: number; notice?: { title: string; lines: string[] } } | null {
  const w = u.byHex.get(stored.at);
  if (!w) return null;
  const today = dayOf(current.date), nowH = today * 24 + current.hour, thisHour = Math.floor(nowH);
  const last = stored.ship.encounterHour ?? thisHour - 1;
  const inPort = !stored.ship.trip && (stored.ship.loc.mode === "docked" || stored.ship.loc.mode === "landed");
  // In port, in jump space or with an encounter waiting: nothing new, and the days in between don't count.
  if (inPort || stored.ship.jump || stored.ship.event || stored.ship.court || stored.ship.combat) {
    return stored.ship.encounterHour === thisHour ? null : { state: { ...stored, ship: { ...stored.ship, encounterHour: thisHour } }, happened: false };
  }
  let s: GameState = stored;
  const logAt = (g: GameState, line: string) => [`${current.date} ${line}`, ...(g.ship.log ?? [])].slice(0, 500);
  // Hunters sent after us (law.ts), searching within 3 parsecs of where they were sent: their tons.
  const hunting = pirates ? huntersNear(s, w, (hex) => { const h = u.byHex.get(hex); return h ? parsecs(w, h) : 99; }) : 0;
  for (let hour = Math.max(last + 1, thisHour - 72); hour <= thisHour; hour++) {
    // House rule: an hour's chance of their finding us, 1% for each 100 tons of them (a corvette: about one day in four).
    const hr = rng(stored.at, hour, "hunters");
    const found = hunting && hr() < hunting / 100 * 0.01 ? hour + hr() : Infinity;
    if (found <= nowH) {
      s = { ...s, ship: { ...s.ship, encounterHour: hour } };
      return { state: pirates!(s, hour, "hunters"), happened: true, at: found };
    }
    // They find us later this hour: wait for the clock, as an encounter does, so the hour isn't marked done without them.
    if (found !== Infinity) break;
    const r = rng(stored.at, hour, "encounter");
    if (r() >= HOURLY) {
      // Nothing that hour: it is done with (this hour's too, as nothing will come of it).
      s = { ...s, ship: { ...s.ship, encounterHour: hour } };
      continue;
    }
    // Something, at a moment of its own within the hour: not yet, if the clock hasn't got there.
    const at = hour + r();
    if (at > nowH) break;
    const first = Math.max(0, Math.min(9, d6(r) + spaceDM(s, w, at, portKm))), second = d6(r);
    const o = outcome(first, second);
    const id = `${stored.at}|${hour}`;
    s = { ...s, ship: { ...s.ship, encounterHour: hour } };
    switch (o.k) {
      case "sight": s = { ...s, ship: { ...s.ship, log: logAt(s, `Sighted ${o.what}.`) } }; break;
      case "dark": s = { ...s, ship: { ...s.ship, log: logAt(s, "A ship running without a transponder shadowed us for a while, then broke off.") } }; break;
      case "hostile":
        // A Hostile Vessel (roll again for type, Core p155): who, by where the ship is (combat/foes.ts).
        if (pirates) return { state: pirates(s, hour, "hostile"), happened: true, at };
        s = { ...s, ship: { ...s.ship, log: logAt(s, "A ship running without a transponder shadowed us for a while, then broke off.") } };
        break;
      case "pirates":
        // A fight, if the caller can start one; otherwise they shadow the ship and break off as before.
        if (pirates) return { state: pirates(s, hour, "pirates"), happened: true, at };
        s = { ...s, ship: { ...s.ship, log: logAt(s, "A ship running without a transponder shadowed us for a while, then broke off.") } };
        break;
      case "flare": s = { ...s, ship: { ...s.ship, log: logAt(s, `A solar flare: ${d6(r) * 100} rads outside; the hull's shielding took it.`) } }; break;
      case "collision": {
        // Damage done: the fast-forward stops, and Piloting says what happened.
        const dmg = d6(r), text = `Collision with ${o.what}: ${dmg} hull point${dmg === 1 ? "" : "s"} of damage.`;
        s = withHud({ ...s, ship: { ...s.ship, condition: Math.max(0, s.ship.condition - dmg / SHIP.hullPoints), log: logAt(s, text) } }, [text]);
        return { state: s, happened: true, at, notice: { title: "Collision", lines: [text, "The hull can be patched at Engineering, or repaired at a starport's yard."] } };
      }
      case "patron": s = { ...s, ship: { ...s.ship, log: logAt(s, "A ship hailed us with a business proposition; nothing came of it.") } }; break;
      case "police": {
        // Named on the watch lists (law.ts): they come to arrest us, and a fight starts with their hail.
        if (pirates && warningOf(s, w)) return { state: pirates(s, hour, "arrest"), happened: true, at };
        // Carrying contraband: they may board and search (contraband.ts); caught, the court's case waits on the captain.
        const boarded = policeBoard(s, w, { d6: () => d6(r), roll: (n) => Array.from({ length: n }, () => d6(r)).reduce((a, b) => a + b, 0) }, current.date);
        if (boarded) { s = boarded; if (boarded.ship.court) return { state: s, happened: true, at }; break; }
        // A fine for an ignored distress call, if the police have heard of it (within four weeks).
        const sos = s.ship.sosIgnored && today - dayOf(s.ship.sosIgnored) <= 28;
        const fine = sos ? d6(r) * 5_000 : 0;
        s = { ...s, ship: { ...s.ship, credits: s.ship.credits - fine, ...(sos ? { sosIgnored: undefined } : {}),
          log: logAt(s, sos ? `A police vessel stopped us: the distress call we ignored was reported. Fined Cr${fine.toLocaleString()}.` : "A police vessel hailed us, scanned the ship and waved us on.") } };
        break;
      }
      case "distress": {
        s = { ...s, ship: { ...s.ship, event: { id, kind: "distress", title: o.what === "an escape pod" ? "An escape pod" : "A distress call",
          text: o.what === "an escape pod" ? "An escape pod's beacon, close by. The law says any ship that hears an SOS must answer it." : "An SOS from a ship in trouble. The law says any ship that hears an SOS must answer it; now and then it's a trap." } } };
        return { state: s, happened: true, at };
      }
      case "salvage": {
        const hurt = damaged(id, o.worse);
        s = { ...s, ship: { ...s.ship, event: { id, kind: "salvage", title: `Salvage: ${o.what}`, dm: hurt.dm,
          text: `We've found ${o.what}, ${hurt.text}. Salvage is lawful once the claim is registered with the starport. Pirates have been known to use derelicts as bait.` } } };
        return { state: s, happened: true, at };
      }
      case "pod": {
        s = { ...s, ship: { ...s.ship, event: { id, kind: "salvage", title: "A dumped cargo pod", pod: true, dm: 0,
          text: "A cargo pod someone jettisoned, drifting. It can be taken aboard if there is room in the hold." } } };
        return { state: s, happened: true, at };
      }
    }
    // Only logged (a sighting, a ship shadowing us, a flare, a hail, the police waving us on): nothing
    // waits on the captain, so a fast-forward goes on; it's in the log.
    return { state: s, happened: false };
  }
  return s === stored ? null : { state: s, happened: false };
}

/** Leave the encounter: a distress call ignored is remembered (the police may hear of it). */
export function ignoreEvent(g: GameState): GameState {
  const e = g.ship.event;
  if (!e) return g;
  return { ...g, ship: { ...g.ship, event: undefined, ...(e.kind === "distress" ? { sosIgnored: g.date } : {}),
    log: logged(g, e.kind === "distress" ? "Ignored a distress call: a crime, if anyone reports it." : `Left the ${e.title.replace(/^Salvage: /, "").toLowerCase()} alone.`) } };
}

/** Answer a distress call: a few hours; usually survivors and a reward, now and then a trap, sometimes a wreck worth salvaging. */
export function answerDistress(g: GameState, trap?: (g: GameState) => GameState): GameState {
  const e = g.ship.event;
  if (!e || e.kind !== "distress") return g;
  const r = rng(e.id, "answer");
  const roll = d6(r), hours = spanD(1, r) + 1;
  if (roll === 1) {
    // A trap: the 'wreck' is a pirate, and springs it once the ship is close (a fight, if the caller can start one).
    const sprung = { ...g, ship: { ...g.ship, event: undefined, log: logged(g, "Answered the distress call: a trap. As we closed, the 'wreck' lit its drives.") } };
    return trap ? trap(sprung) : spend({ ...sprung, ship: { ...sprung.ship, log: logged(g, "Answered the distress call: a trap. As we closed, the 'wreck' lit its drives and ran.") } }, "Answering a distress call", hours);
  }
  const reward = (d6(r) + d6(r)) * 1_000;
  const next: GameState = { ...g, ship: { ...g.ship, credits: g.ship.credits + reward,
    log: logged(g, `Answered the distress call: the survivors are safe aboard, and their insurers paid Cr${reward.toLocaleString()} for the rescue.`) } };
  // Now and then the wreck itself can be salvaged afterwards.
  const hurt = damaged(`${e.id}|wreck`);
  const wreck: GameState = roll === 6 ? { ...next, ship: { ...next.ship, event: { id: `${e.id}|wreck`, kind: "salvage", title: "Salvage: the wreck", dm: hurt.dm,
    text: `With the survivors aboard, the wreck itself is ours to salvage, once the claim is registered with the starport. She is ${hurt.text}.` } } }
    : { ...next, ship: { ...next.ship, event: undefined } };
  return spend(wreck, "Answering a distress call", hours);
}

/**
 * Salvage the find (Core p156): 2D + the DM for the damage on the Salvage
 * table; on 8+, D3 rolls on it. Hours of work; what is found goes aboard (fuel
 * to the tanks, cargo to the hold as far as there is room) or is sold for its
 * value; the claim is registered with the starport.
 */
export function salvage(g: GameState, u: Universe): GameState {
  const e = g.ship.event;
  if (!e || e.kind !== "salvage") return g;
  if (e.pirate) return pirateSalvage(g, u, e, e.pirate);
  const r = rng(e.id, "salvage");
  const here = u.byHex.get(g.at)?.name ?? g.at;
  const first = e.pod ? 8 : d6(r) + d6(r) + (e.dm ?? 0);
  const rolls = first >= 8 && !e.pod ? [first, ...Array.from({ length: Math.floor(r() * 3) }, () => d6(r) + d6(r) + (e.dm ?? 0))] : [first];
  let ship = { ...g.ship, event: undefined };
  const found: string[] = [];
  const cargo = (tons: number) => {
    const room = Math.max(0, SHIP.cargoCapacity - cargoTons({ ...g, ship }));
    const t = Math.min(tons, Math.floor(room));
    const legal = GOODS.filter((x) => !x.illegal);
    const good = legal[Math.floor(r() * legal.length)]!;
    if (t <= 0) { found.push(`${tons} t of ${good.name}, but no room in the hold`); return; }
    const lot: Lot = { kind: "goods", d66: good.d66, name: good.name, tons: t, paid: 0, from: g.at, bought: g.date };
    ship = { ...ship, hold: [...ship.hold, lot] };
    found.push(`${t} t of ${good.name}${t < tons ? ` (of ${tons}; the hold is full)` : ""}`);
  };
  for (const n of rolls) {
    if (n <= 3) {
      const dmg = d6(r);
      ship = { ...ship, condition: Math.max(0, ship.condition - dmg / SHIP.hullPoints) };
      found.push(`a hazard: the wreck broke up as we worked, ${dmg} hull point${dmg === 1 ? "" : "s"} of damage`);
    } else if (n === 4) found.push("nothing worth taking");
    else if (n === 5) { const cr = d6(r) * 500; ship = { ...ship, credits: ship.credits + cr }; found.push(`junk worth Cr${cr.toLocaleString()}`); }
    else if (n === 6) {
      const tons = (d6(r) + d6(r)) * 10, room = Math.max(0, SHIP.fuelCapacity - ship.fuel), t = Math.min(tons, room);
      ship = { ...ship, fuel: ship.fuel + t, unrefined: (ship.unrefined ?? 0) + t };
      found.push(`${Math.round(t)} t of unrefined fuel${t < tons ? " (the tanks are full)" : ""}`);
    } else if (n === 7) { const cr = (d6(r) + d6(r)) * 2_000; ship = { ...ship, credits: ship.credits + cr }; found.push(`equipment worth Cr${cr.toLocaleString()}`); }
    else if (n === 8) cargo(d6(r) + d6(r));
    else if (n === 9) cargo((d6(r) + d6(r)) * 10);
    else if (n === 10) { const cr = (d6(r) + d6(r)) * 10_000; ship = { ...ship, credits: ship.credits + cr }; found.push(`an artefact, sold to a collector for Cr${cr.toLocaleString()}`); }
    else if (n === 11) { const cr = (d6(r) + d6(r)) * 250_000; ship = { ...ship, credits: ship.credits + cr }; found.push(`fittings (turrets, computers, an air/raft) worth Cr${cr.toLocaleString()}`); }
    else { const cr = (d6(r) + d6(r)) * 1_000_000; ship = { ...ship, credits: ship.credits + cr }; found.push(`a repairable ship: the salvage claim sold for Cr${cr.toLocaleString()}`); }
  }
  const line = `Salvaged ${e.title.replace(/^Salvage: /, "").replace(/^A /, "the ").toLowerCase()}: ${found.join("; ")}. Claim registered with ${here} starport.`;
  return spend(hullHud({ ...g, ship: { ...ship, log: logged(g, line) } }, line), "Salvaging", spanD(1, r) + 1);
}

/**
 * A beaten pirate ship (combat/game.ts). Not on the book's Salvage table as such: house rules built on it.
 * - A wreck: each turret that came through is stripped and sold for 2D x 5% of its price new (less for
 *   damage), what is left in her tanks is pumped across as unrefined fuel, and the rest of the wreck is
 *   searched with a roll on the Salvage table at DM-2.
 * - A prize (disabled, her crew surrendered): the crew are handed over for the bounty on "any proven pirate", Cr2D x
 *   5,000 each (the Drinaxian Companion's bounties run Cr2D x 2,000 to x 5,000 a head), and the ship herself is condemned
 *   by the authorities, the captors getting a tenth of her value new for her damage, as a prize court pays under a
 *   letter of marque (marque.ts PRIZE_SHARE; the user's ruling, 5 December 2026: a prize must pay better than a wreck).
 *   Prizes saved before the crew and value were kept: one pirate, and the old Cr1D x 100,000 finder's share.
 */
function pirateSalvage(g: GameState, u: Universe, e: PendingEvent, p: NonNullable<PendingEvent["pirate"]>): GameState {
  const r = rng(e.id, "salvage");
  const here = u.byHex.get(g.at)?.name ?? g.at;
  let ship = { ...g.ship, event: undefined };
  const found: string[] = [];
  const cr = (n: number) => `Cr${Math.round(n).toLocaleString()}`;
  if (p.prize) {
    const each = (d6(r) + d6(r)) * 5_000, crew = p.crew ?? 1, bounty = each * crew;
    const sound = Math.max(0.2, p.condition ?? 1);
    const claim = p.value ? Math.round(p.value * PRIZE_SHARE * sound / 1000) * 1000 : d6(r) * 100_000;
    ship = { ...ship, credits: ship.credits + bounty + claim };
    found.push(crew > 1 ? `her ${crew} crew handed over for the bounty, ${cr(each)} a head, ${cr(bounty)}` : `her crew handed over for the bounty, ${cr(bounty)}`,
      p.value ? `the ${p.ship} herself condemned, our share a tenth of her value${sound < 1 ? ` (${Math.round(sound * 100)}% sound)` : ""}, ${cr(claim)}` : `the ${p.ship} herself impounded, our finder's share ${cr(claim)}`);
    const line = `Took the ${p.ship} as a prize: ${found.join("; ")}. Claim registered with ${here} starport.`;
    return spend({ ...g, ship: { ...ship, log: logged(g, line) } }, "Securing the prize", spanD(1, r) + 2);
  }
  for (const t of p.turrets) {
    if (t.state === "destroyed") continue;
    const share = (d6(r) + d6(r)) * 0.05 * (t.state === "damaged" ? 0.75 : t.state === "disabled" ? 0.5 : 1);
    const worth = Math.round(t.value * share / 1000) * 1000;
    ship = { ...ship, credits: ship.credits + worth };
    found.push(`${t.label}${t.state === "ok" ? "" : ` (${t.state})`} stripped and sold for ${cr(worth)}`);
  }
  const tons = (d6(r) + d6(r)) * 2, room = Math.max(0, Math.floor(SHIP.fuelCapacity - ship.fuel)), fuel = Math.min(tons, room);
  if (fuel >= 1) {
    ship = { ...ship, fuel: ship.fuel + fuel, unrefined: (ship.unrefined ?? 0) + fuel };
    found.push(`${Math.round(fuel)} t of fuel pumped from her tanks${fuel < tons ? " (ours are full)" : ""}`);
  }
  // The rest of the wreck, by the book's Salvage table.
  const n = d6(r) + d6(r) - 2;
  if (n <= 3) { const dmg = d6(r); ship = { ...ship, condition: Math.max(0, ship.condition - dmg / SHIP.hullPoints) }; found.push(`${found.length ? "then " : ""}the wreck broke up as we worked, ${dmg} hull point${dmg === 1 ? "" : "s"} of damage`); }
  else if (n <= 6) { const c = (d6(r) + d6(r)) * 2_000; ship = { ...ship, credits: ship.credits + c }; found.push(`equipment worth ${cr(c)}`); }
  else if (n <= 9) { const sp = Math.min(d6(r), Math.max(0, Math.floor(SHIP.cargoCapacity - cargoTons({ ...g, ship })))); if (sp > 0) { ship = { ...ship, spares: (ship.spares ?? 0) + sp }; found.push(`${sp} t of spare parts`); } }
  else { const c = (d6(r) + d6(r)) * 250_000; ship = { ...ship, credits: ship.credits + c }; found.push(`fittings (computers, an air/raft) worth ${cr(c)}`); }
  const line = `Salvaged the wreck of the ${p.ship}: ${found.join("; ") || "nothing worth taking"}.${p.victim ? "" : ` Claim registered with ${here} starport.`}`;
  return spend(hullHud({ ...g, ship: { ...ship, log: logged(g, line) } }, line), "Salvaging", spanD(1, r) + 1);
}

/** A line that reports hull points lost goes on the HUD too, where they show in red. */
function hullHud(g: GameState, line: string): GameState {
  return line.match(HULL_LOSS) ? withHud(g, [line]) : g;
}
