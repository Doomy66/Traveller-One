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
 * - derelicts, junk and dumped cargo: a contact on the sensors where we met it (Derelict), to close in on and
 *   salvage from Sensors (the book's Salvage table, 2D with a DM for the damage, rolled for each find, D3 rolls
 *   on 8+, its fuel and cargo out of her own tanks and hold: salvageFind) or leave be;
 * - collisions with junk or micrometeorites: 1D hull damage;
 * - solar flares, rocks, stations and other ships: logged.
 * Pirates (11, 21, 61) start a fight (combat/game.ts startPirates, passed in by
 * the caller), as does the trap behind a false distress call; hostile ships
 * (24, 51) still only shadow the ship and break off.
 * Rolls are seeded by the system and the day.
 */
import { derelictById, derelictsBut } from "./byid";
import { isBerthed } from "./travel";
import { cr } from "./text";
import { findContactId } from "./contactid";
import { type ShipState } from "./shipstate";
import { type GameState } from "./game";
import { parsecs, type Universe, type World } from "./universe";
import { addDays, dayOf } from "./calendar";
import { spaceOf, KNOWN_KINDS, type ContactKind } from "./traffic";
import { starportOf } from "./starport";
import { SHIP } from "./ship";
import { spanD } from "./rules";
import { GOODS, randomCargo } from "./trade/tables";
import { cargoTons } from "./trade/market";
import { policeBoard } from "./trade/contraband";
import { huntersNear, warningOf } from "./law";
import { PRIZE_SHARE } from "./marque";
import { kindStats } from "./combat/targets";
import { shipCalled } from "./combat/ships";
import { atStarport } from "./bases";
import { rng, diceFrom, dieOf, twoDice } from "./seeded";
import type { Lot } from "./trade/cargo";
import { storyOver } from "./ending";
import { withHud, hullLoss } from "./hudlines";
import { type TaskKind, addTask, doing, paidWhenDone } from "./tasks";
import { logged, loggedOn } from "./shiplog";
import { booked } from "./books";
import { driveOut } from "./upkeep";


/** The chance of an encounter in an hour, at the book's 1 in 6 a day. */
export const HOURLY = 1 - Math.pow(5 / 6, 1 / 24);

/** The most hunters' chance of finding us in an hour, however many tons of them there are (the user's, 30 December 2026: a big hunt was on us within hours, one after another). */
const FOUND_MOST = 0.05;

/** An encounter waiting on the captain: answer a distress call, or salvage a find. */
export type PendingEvent = NonNullable<ShipState["event"]>;

/**
 * Time spent on an encounter: under way, the trip takes that much longer (the
 * ship stopped for it); otherwise it is a task, like any other.
 */
function spend(g: GameState, kind: TaskKind, label: string, hours: number): GameState {
  const t = g.ship.trip;
  if (!t) return addTask(g, { kind, label, hours });
  return { ...g, ship: { ...g.ship, trip: { ...t, hours: t.hours + hours, realMs: t.realMs + hours * 3_600_000, pad: (t.pad ?? 0) + hours } } };
}


/**
 * How damaged a find is, rolled when it's found and told before the captain decides (Core p156: DM 0 to -6 on the
 * Salvage table by the damage; the user's, 6 December 2026). 1D-1, and `worse` more for what's broken already (junk,
 * a stripped wreck). `text` reads after the find's name: "badly damaged (DM-4 on the Salvage table: ...)".
 */
const INTACT = "intact, only cold and dark";
export function damaged(id: string, worse = 0): { dm: number; text: string } {
  const dm = -Math.min(6, dieOf(rng(id, "damage")) - 1 + worse);
  const word = [INTACT, "barely damaged", "lightly damaged", "damaged", "badly damaged", "wrecked", "barely holding together"][-dm]!;
  if (dm === 0) return { dm, text: `${word} (DM+${INTACT_DM} on the Salvage table, and at least ${INTACT_LEAST}: nothing to come apart, and always something worth taking)` };
  return { dm, text: `${word} (${onTable(dm)})` };
}

/** A damaged find's DM in words. */
const onTable = (dm: number) => `DM${dm} on the Salvage table: a Hazard on 2D ${3 - dm} or less`;

/** A ship we shot to pieces, on the Salvage table. */
export const WRECK_DM = -2;
export const WRECK_TEXT = `shot to pieces (${onTable(WRECK_DM)})`;

/**
 * An intact wreck, only cold and dark (house rule, the user's pick 32c, 15 December 2026: an intact scout gave "nothing
 * worth taking"): DM+2 on the Salvage table, and no roll under 5, so no Hazard and never nothing. Her value as a prize
 * (claimWorth) is as before, the DM for damage staying 0.
 */
export const INTACT_DM = 2, INTACT_LEAST = 5;
const intactOf = (d: { dm?: number; hurt?: string; pod?: boolean }) => !d.pod && (d.dm ?? 0) === 0 && !!d.hurt?.startsWith(INTACT);
/** The DM a find rolls at on the Salvage table, and the least it can roll. */
export const salvageDM = (d: { dm?: number; hurt?: string; pod?: boolean }) => (intactOf(d) ? INTACT_DM : d.dm ?? 0);
const salvageRoll = (d: { dm?: number; hurt?: string; pod?: boolean }, r: () => number) => Math.max(intactOf(d) ? INTACT_LEAST : 0, twoDice(r) + salvageDM(d));

/** The Space Encounters table's D66 (Core p155), by its two dice (first 0-9 after the DM), as what the game does with each. */
type Outcome =
  | { k: "sight"; what: string; /** Met as a Hostile Vessel (hostileType): the design raiders fly, "" for one from their own list. */ hostile?: string } | { k: "dark" } | { k: "collision"; what: string } | { k: "flare" }
  | { k: "salvage"; what: string; worse?: number } | { k: "pod" } | { k: "distress"; what: string } | { k: "police" } | { k: "patron" } | { k: "pirates" } | { k: "hostile" };

function outcome(first: number, second: number): Outcome {
  const T: Record<number, Outcome> = {
    1: { k: "salvage", what: "an alien derelict" }, 2: { k: "flare" }, 3: { k: "sight", what: "an empty rock" },
    4: { k: "sight", what: "an ore-bearing asteroid" }, 5: { k: "sight", what: "an alien vessel on some errand" }, 6: { k: "sight", what: "a rock hermit's home" },
    11: { k: "pirates" }, 12: { k: "salvage", what: "a derelict ship" }, 13: { k: "salvage", what: "an abandoned space station" },
    14: { k: "sight", what: "a comet" }, 15: { k: "sight", what: "an ore-bearing asteroid" }, 16: { k: "distress", what: "a ship in distress" },
    21: { k: "pirates" }, 22: { k: "sight", what: "a free trader", hostile: "Free Trader" }, 23: { k: "collision", what: "a micrometeorite storm" }, 24: { k: "hostile" },
    25: { k: "sight", what: "a mining ship", hostile: "Seeker Mining Ship" }, 26: { k: "sight", what: "a scout ship", hostile: "Scout/Courier" },
    31: { k: "sight", what: "an alien vessel" }, 32: { k: "salvage", what: "drifting space junk", worse: 1 }, 33: { k: "sight", what: "a far trader", hostile: "Far Trader" },
    34: { k: "salvage", what: "a derelict" }, 35: { k: "sight", what: "a safari ship", hostile: "Safari Ship" }, 36: { k: "distress", what: "an escape pod" },
    41: { k: "sight", what: "a passenger liner", hostile: "Subsidised Liner" }, 42: { k: "distress", what: "a ship in distress" }, 43: { k: "sight", what: "a colony ship", hostile: "Subsidised Liner" },
    44: { k: "sight", what: "a scout ship", hostile: "Scout/Courier" }, 45: { k: "sight", what: "a space station" }, 46: { k: "sight", what: "an X-boat courier", hostile: "" },
    51: { k: "hostile" }, 52: { k: "sight", what: "garbage ejected from a ship" }, 53: { k: "sight", what: "a hospital ship", hostile: "" },
    54: { k: "sight", what: "a lab ship", hostile: "Laboratory Ship" }, 55: { k: "patron" }, 56: { k: "police" },
    61: { k: "pirates" }, 62: { k: "sight", what: "a noble's yacht", hostile: "Yacht" }, 63: { k: "sight", what: "a warship" }, 64: { k: "sight", what: "a cargo vessel", hostile: "Subsidised Merchant" },
    65: { k: "sight", what: "a navigation buoy" }, 66: { k: "sight", what: "an unusual ship", hostile: "" },
    71: { k: "collision", what: "space junk" }, 72: { k: "sight", what: "an automated vessel" }, 73: { k: "sight", what: "a free trader", hostile: "Free Trader" },
    74: { k: "pod" }, 75: { k: "police" }, 76: { k: "sight", what: "a cargo hauler", hostile: "Type CT Cargo Carrier" },
    81: { k: "sight", what: "a passenger liner", hostile: "Subsidised Liner" }, 82: { k: "sight", what: "an orbital factory" }, 83: { k: "sight", what: "an orbital habitat" },
    84: { k: "sight", what: "an orbital habitat" }, 85: { k: "sight", what: "a communications satellite" }, 86: { k: "sight", what: "a defence satellite" },
    91: { k: "sight", what: "a pleasure craft", hostile: "Yacht" }, 92: { k: "sight", what: "a space station" }, 93: { k: "police" },
    94: { k: "sight", what: "a cargo hauler", hostile: "Type CT Cargo Carrier" }, 95: { k: "sight", what: "a system defence boat" }, 96: { k: "sight", what: "a Grand Fleet warship" },
  };
  return T[first * 10 + second] ?? { k: "sight", what: "a passing ship" };
}

/**
 * A Hostile Vessel's type (Core p155: "roll again for type"), by the second roll's D66 on the same table, as the user
 * picked on 15 December 2026 (25.4: 1a, 2a, 3c; it was a house rule by region before, Zhodani and Sword Worlds patrols
 * and Vargr among them). A pirate comes up: pirates. A merchant or private ship: raiders flying the design its row
 * names (`hostile`; "" for one from the raiders' own list: an X-boat has no manoeuvre drive to fight with, and a
 * hospital ship or an unusual ship no design here). Anything else (police, warships, an alien vessel, an automated
 * one, rocks, storms) and nothing comes of it.
 */
export function hostileType(d66: number): { kind: "pirates" } | { kind: "hostile"; ship?: string } | null {
  const o = outcome(Math.floor(d66 / 10), d66 % 10);
  if (o.k === "pirates") return { kind: "pirates" };
  return o.k === "sight" && o.hostile !== undefined ? { kind: "hostile", ...(o.hostile ? { ship: o.hostile } : {}) } : null;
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
 * captain, a fight or an event to answer: fastforward.ts stopFastForward; one that is
 * only logged lets it run on). `stored` is the state as saved, `current` the same
 * with the clock moved on to now (gameclock.ts now()). Hours are dealt with in
 * order, one encounter at a time, and at most the last three days' are caught
 * up after a long gap. Returns the new state and whether an encounter
 * needs the captain (`happened`), or null if nothing changed.
 */
export function resolveEncounters(stored: GameState, current: GameState, u: Universe,
  pirates?: (g: GameState, at: number, kind: "pirates" | "hostile" | "arrest" | "hunters", ship?: string) => GameState,
  portKm?: (g: GameState, atH: number) => number): { state: GameState; happened: boolean; /** Only logged, with hours after it still to look at. */ more?: boolean; at?: number; notice?: { title: string; lines: string[]; find?: string } } | null {
  const w = u.byHex.get(stored.at);
  // Nothing finds a ship whose story has ended (playtest: destroyed, and a second hunter still hailed).
  if (!w || storyOver(stored)) return null;
  const today = dayOf(current.date), nowH = today * 24 + current.hour, thisHour = Math.floor(nowH);
  const last = stored.ship.encounterHour ?? thisHour - 1;
  // Impounded while the crew are in prison counts as in port, though she was arrested in space (playtest, 16 December 2026: hunters caught us in the cells).
  const inPort = (!stored.ship.trip && isBerthed(stored.ship.loc)) || !!doing(stored, "prison");
  // In port, in jump space or with an encounter waiting: nothing new, and the days in between don't count.
  if (inPort || stored.ship.jump || stored.ship.event || stored.ship.court || stored.ship.combat) {
    return stored.ship.encounterHour === thisHour ? null : { state: { ...stored, ship: { ...stored.ship, encounterHour: thisHour } }, happened: false };
  }
  let s: GameState = stored;
  // Dated the hour it happened, not the end of the stretch caught up (N1's playtest: lines dated days ahead).
  let atHour = thisHour;
  const logAt = (g: GameState, line: string) => loggedOn(g, addDays(current.date, Math.floor(atHour / 24) - today), line);
  const shadowed = (g: GameState): GameState => ({ ...g, ship: { ...g.ship, log: logAt(g, "A ship running without a transponder shadowed us for a while, then broke off.") } });
  // Hunters sent after us (law.ts), searching within 3 parsecs of where they were sent: their tons.
  const hunting = pirates ? huntersNear(s, w, (hex) => { const h = u.byHex.get(hex); return h ? parsecs(w, h) : 99; }) : 0;
  for (let hour = Math.max(last + 1, thisHour - 72); hour <= thisHour; hour++) {
    atHour = hour;
    // House rule: an hour's chance of their finding us, 1% for each 100 tons of them, 5% at most (a 400-ton corvette: 4% an hour, about 62% a day; the most, about 71%).
    const hr = rng(stored.at, hour, "hunters");
    // None in the day after a fight with some (fights.ts GRACE_HOURS).
    const found = hunting && hour >= (s.ship.huntersFrom ?? 0) && hr() < Math.min(FOUND_MOST, hunting / 100 * 0.01) ? hour + hr() : Infinity;
    if (found <= nowH) {
      s = { ...s, ship: { ...s.ship, encounterHour: hour } };
      return { state: pirates!(s, found, "hunters"), happened: true, at: found };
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
    const first = Math.max(0, Math.min(9, dieOf(r) + spaceDM(s, w, at, portKm))), second = dieOf(r);
    const o = outcome(first, second);
    const id = `${stored.at}|${hour}`;
    s = { ...s, ship: { ...s.ship, encounterHour: hour } };
    switch (o.k) {
      case "sight": s = { ...s, ship: { ...s.ship, log: logAt(s, `Sighted ${o.what}.`) } }; break;
      case "dark": s = shadowed(s); break;
      case "hostile":
      {
        // A Hostile Vessel: roll again for type, with the same DM (Core p155; hostileType above).
        const t = hostileType(Math.max(0, Math.min(9, dieOf(r) + spaceDM(s, w, at, portKm))) * 10 + dieOf(r));
        if (!t) break;
        s = pirates ? t.kind === "pirates" ? pirates(s, at, "pirates") : pirates(s, at, "hostile", t.ship) : shadowed(s);
        if (s.ship.combat) return { state: s, happened: true, at };
        break;
      }
      case "pirates":
        // A fight, if the caller can start one and they think they can win it (combat/game.ts sizedUp); otherwise they shadow the ship and break off.
        s = pirates ? pirates(s, at, "pirates") : shadowed(s);
        if (s.ship.combat) return { state: s, happened: true, at };
        break;
      case "flare": s = { ...s, ship: { ...s.ship, log: logAt(s, `A solar flare: ${dieOf(r) * 100} rads outside; the hull's shielding took it.`) } }; break;
      case "collision": {
        // Damage done: the fast-forward stops, and Piloting says what happened.
        const dmg = dieOf(r), text = `Collision with ${o.what}: ${hullLoss(dmg, "of damage")}.`;
        s = withHud({ ...s, ship: { ...s.ship, condition: Math.max(0, s.ship.condition - dmg / SHIP.hullPoints), log: logAt(s, text) } }, [{ alert: text }]);
        return { state: s, happened: true, at, notice: { title: "Collision", lines: [text, "The hull can be patched at Engineering, or repaired at a starport's yard."] } };
      }
      case "patron": s = { ...s, ship: { ...s.ship, log: logAt(s, "A ship hailed us with a business proposition; nothing came of it.") } }; break;
      case "police": {
        // Named on the watch lists (law.ts): they come to arrest us, and a fight starts with their hail.
        if (pirates && warningOf(s, w)) return { state: pirates(s, at, "arrest"), happened: true, at };
        // Carrying contraband: they may board and search (contraband.ts); caught, the court's case waits on the captain.
        const boarded = policeBoard(s, w, diceFrom(r), current.date, u);
        if (boarded) { s = boarded; if (boarded.ship.court) return { state: s, happened: true, at }; break; }
        // A fine for an ignored distress call, if the police have heard of it (within four weeks).
        const sos = s.ship.sosIgnored && today - dayOf(s.ship.sosIgnored) <= 28;
        const fine = sos ? dieOf(r) * 5_000 : 0;
        s = { ...s, ship: { ...s.ship, credits: s.ship.credits - fine, books: booked(s.ship, "law", -fine), ...(sos ? { sosIgnored: undefined } : {}),
          log: logAt(s, sos ? `A police vessel stopped us: the distress call we ignored was reported. Fined ${cr(fine)}.` : "A police vessel hailed us, scanned the ship and waved us on.") } };
        break;
      }
      case "distress": {
        // Adrift ourselves, there is nothing we could do, and nobody asks (the user's, 27 December 2026).
        if (driveOut(s)) break;
        s = { ...s, ship: { ...s.ship, event: { id, kind: "distress", title: o.what === "an escape pod" ? "An escape pod" : "A distress call",
          text: o.what === "an escape pod" ? "An escape pod's beacon, close by. The law says any ship that hears an SOS must answer it." : "An SOS from a ship in trouble. The law says any ship that hears an SOS must answer it; now and then it's a trap." } } };
        return { state: s, happened: true, at };
      }
      case "salvage": case "pod": {
        // A contact on the sensors, close by (the user's, 12 December 2026: salvage is done at Sensors, alongside her).
        const d = derelictOf(id, current.date, stored.at, o.k === "pod" ? null : o);
        s = withFind(s, d);
        const line = `On the sensors: ${d.what}, ${d.hurt}.`;
        s = { ...s, ship: { ...s.ship, log: logAt(s, line) } };
        return { state: s, happened: true, at, notice: { title: d.name, find: d.id, lines: [line, d.pod ? "Close in on it to take it aboard, or leave it." : "Close in on her to salvage her, or leave her be. Pirates have been known to use derelicts as bait."] } };
      }
    }
    // Only logged (a sighting, a ship shadowing us, a flare, a hail, the police waving us on): nothing
    // waits on the captain, so a fast-forward goes on; it's in the log.
    return { state: s, happened: false, more: true };
  }
  return s === stored ? null : { state: s, happened: false };
}

/** Leave the encounter: a distress call ignored is remembered (the police may hear of it). */
export function ignoreEvent(g: GameState): GameState {
  const e = g.ship.event;
  if (!e) return g;
  return { ...g, ship: { ...g.ship, event: undefined, ...(e.kind === "distress" ? { sosIgnored: g.date } : {}),
    log: logged(g, e.kind === "distress" ? "Ignored a distress call: a crime, if anyone reports it."
      : e.prizeOffer ? `Let the ${e.prizeOffer.type} ${e.prizeOffer.name} go.` : `Left the ${e.title.replace(/^(Salvage|Robbed|Adrift|Prize): (the )?/i, "")} adrift.`) } };
}

/** Answer a distress call: a few hours; usually survivors and a reward, now and then a trap, sometimes a wreck worth salvaging. */
export function answerDistress(g: GameState, trap?: (g: GameState) => GameState): GameState {
  const e = g.ship.event;
  if (!e || e.kind !== "distress") return g;
  const r = rng(e.id, "answer");
  const roll = dieOf(r), hours = spanD(1, r) + 1, pod = e.title === "An escape pod";
  const sprang = pod ? "Answered the escape pod's beacon: a lure. As we closed, the ships lying in wait by it lit their drives" : "Answered the distress call: a trap. As we closed, the 'wreck' lit its drives";
  if (roll === 1) {
    // A trap: the 'wreck' is a pirate, and springs it once the ship is close (a fight, if the caller can start one).
    const sprung = { ...g, ship: { ...g.ship, event: undefined, log: logged(g, `${sprang}.`) } };
    return trap ? trap(sprung) : spend({ ...sprung, ship: { ...sprung.ship, log: logged(g, `${sprang} and ran.`) } }, "distress", "Answering a distress call", hours);
  }
  const reward = (twoDice(r)) * 1_000;
  const next: GameState = { ...g, ship: { ...g.ship, credits: g.ship.credits + reward, books: booked(g.ship, "salvage", reward),
    log: logged(g, `Answered the distress call: the survivors were taken off safely, and their insurers paid ${cr(reward)} for the rescue.`) } };
  // Now and then the wreck itself can be salvaged afterwards: a find on the sensors, worked at Sensors.
  const cleared: GameState = { ...next, ship: { ...next.ship, event: undefined } };
  // Beside us, as we took the survivors off her: we stop there with her targeted (pursuit.ts placeFinds), as a fight's
  // wreck is (playtest, 14 December 2026: left 746,000 km behind with nothing to act on at Local).
  if (roll !== 6 || pod) return spend(cleared, "distress", "Answering a distress call", hours);
  const wreck = withFind({ ...cleared, ship: { ...cleared.ship, log: logged(cleared, "With the survivors aboard, the wreck herself is ours to salvage: at Sensors, alongside her.") } },
    { ...derelictOf(`${e.id}|wreck`, g.date, g.at, { what: "a derelict ship" }), aim: true, near: 0.3 });
  // Any trip ends beside her, so the hours are a task's, not added to it (playtest, 16 December 2026: no time went by).
  return addTask(wreck, { kind: "distress", label: "Answering a distress call", hours });
}

/**
 * A find out in space to salvage (Core p156; the user's picks 1a and 3a, 12 December 2026): met on the Space
 * Encounters table, or a wreck left after a rescue. She is a contact on the sensors where she was met (traffic.ts),
 * worked from Sensors once alongside her (salvageFind), or left be. Kept while we stay in her system, four weeks.
 */
export interface Derelict {
  id: string;
  /** Her system (hex), and the date she was met. */
  at: string; found: string;
  /** "Derelict Free Trader", "Space junk": her name on the sensors; her kind (a ship's, or Unknown), tons. */
  name: string; kind: ContactKind; tons: number;
  /** A beaten ship's type, for the sensors. */
  design?: string;
  /** What the table met: "a derelict ship". */
  what: string;
  /** The Salvage table's DM for her damage (0 to -6), and the damage in words (damaged()). */
  dm: number; hurt: string;
  /** Her tanks and hold, t: the most the table's fuel and cargo can come to ("not exceeding the derelict's maximum"). */
  fuel: number; hold: number;
  /** Cr new, if she is a ship: a 12 (repairable) makes her a prize worth a share of it. 0: junk, a station, a pod. */
  value: number;
  /** A jettisoned cargo pod: its cargo taken aboard, no roll. */
  pod?: boolean;
  /** Where she drifts: km from a body (the terminal sets it from where we were when she was met). */
  place?: { frame: string; p: [number, number] };
  /** A 12 on the table: she can be crewed home as a prize, or her claim sold at the starport. */
  repairable?: boolean;
  /** Km off us where she is put on the sensors (placeFinds), if not the usual few thousand: a fight's range. */
  near?: number;
  /** Targeted as she is put on the sensors (placeFinds): a ship we were docked to, or had targeted, as the fight ended. */
  aim?: boolean;
  /** A ship that struck to us (combat/game.ts, missionplay.ts): a prize to take or loot, worked from Sensors alongside her. asEvent. */
  beaten?: PendingEvent;
  /** One that struck, too badly hurt to fly; and the game hour she is off at, once we have left her (pursuit.ts struckGo). */
  crippled?: true;
  leaves?: number;
  /** The fight she was beaten in (its seed): there is time to work only one of its ships (pickOne). */
  fight?: number;
  /** What the cargo in her wreck counts as: stolen, or a letter of marque's. */
  loot?: Pick<Extract<Lot, { kind: "goods" }>, "stolen" | "raid" | "marque">;
}

/** A salvage claim, paid on docking or landing at that system's starport (Core p156: registered with the starport). */
export interface Claim { at: string; what: string; cr: number; date: string }

/** The ships a derelict may be, by weight. */
const DERELICT_SHIPS: [ContactKind, number][] = [["Free Trader", 3], ["Far Trader", 2], ["Scout", 2], ["Yacht", 1], ["Safari Ship", 1], ["Lab Ship", 1], ["Mining Ship", 1]];

/** A find (null: a jettisoned cargo pod), her damage rolled now, so it's told before the captain decides. */
export function derelictOf(id: string, date: string, at: string, o: { what: string; worse?: number } | null): Derelict {
  if (!o) return { id, at, found: date, name: "Cargo pod", kind: "Unknown", tons: 10, what: "a jettisoned cargo pod", dm: 0, hurt: "sealed and intact", fuel: 0, hold: 12, value: 0, pod: true };
  const hurt = damaged(id, o.worse), r = rng(id, "derelict");
  const base = { id, at, found: date, what: o.what, dm: hurt.dm, hurt: hurt.text };
  if (/alien/.test(o.what)) return { ...base, name: "Alien derelict", kind: "Unknown", tons: 400, fuel: 60, hold: 80, value: 0 };
  if (/station/.test(o.what)) return { ...base, name: "Abandoned station", kind: "Unknown", tons: 2_000, fuel: 200, hold: 400, value: 0 };
  if (/junk/.test(o.what)) return { ...base, name: "Space junk", kind: "Unknown", tons: 50, fuel: 5, hold: 10, value: 0 };
  let pick = r() * DERELICT_SHIPS.reduce((t, [, w]) => t + w, 0), kind: ContactKind = "Free Trader";
  for (const [k, w] of DERELICT_SHIPS) { if ((pick -= w) < 0) { kind = k; break; } }
  const s = kindStats(kind);
  return { ...base, name: `Derelict ${kind}`, kind, tons: s.tons, fuel: s.fuel, hold: s.hold, value: s.value };
}

/** A ship beaten in a fight. */
interface Beaten { name: string; type: string; design?: string; tons: number }

/** A ship beaten in a fight, as a find on the sensors `km` off, where the fight ended. */
function ofFight(g: GameState, id: string, w: Beaten, km: number): Omit<Derelict, "what"> {
  // One of a kind the sensors don't know (a corsair) shows as Unknown (kinds.ts KNOWN_KINDS).
  // Her type before her name, unless the name says it already ("Crooked Claw's pinnace": combat/ships.ts shipCalled).
  const known = KNOWN_KINDS.has(w.type), kind: ContactKind = known ? (w.type as ContactKind) : "Unknown";
  return { id, at: g.at, found: g.date, name: known ? w.name : shipCalled(w), kind, tons: w.tons, design: w.design ?? w.type, dm: 0, hurt: "", fuel: 0, hold: 0, value: 0, near: Math.max(0.1, km) };
}

/** A ship that struck to us: her prize to deal with. */
export const beatenFind = (g: GameState, ev: PendingEvent, w: Beaten, km: number): Derelict => ({ ...ofFight(g, ev.id, w, km), what: "struck to us", beaten: ev });

/**
 * The wreck of one we destroyed: a derelict like any other, on the book's Salvage table (Core p156) and nothing
 * besides (the user's, 17 December 2026: her turrets were stripped and sold one by one before it). Her cargo was
 * somebody's, so what is found is `loot`.
 */
export const wreckFind = (g: GameState, id: string, w: Beaten & { fuel: number; hold: number }, loot: Derelict["loot"], km: number): Derelict =>
  ({ ...ofFight(g, id, w, km), what: "a wreck", dm: WRECK_DM, hurt: WRECK_TEXT, fuel: w.fuel, hold: w.hold, ...(loot ? { loot } : {}) });

/** Roughly what is left in a wreck's tanks and hold, t, where the fight didn't say. */
export const aboutAboard = (tons: number): { fuel: number; hold: number } => ({ fuel: Math.round(tons / 5), hold: Math.round(tons / 10) });

/** A find's name in a sentence: "derelict Free Trader", "wreck of the Iron Fang". */
export const findName = (d: Derelict): string => (d.what === "a wreck" ? `wreck of the ${d.name}` : d.name.replace(/^./, (x) => x.toLowerCase()));

/** Work begun on one of the ships beaten in a fight: the others drift away (the user's, 17 December 2026: we pick which; it was the biggest, or a prize). */
export function pickOne(g: GameState, id: string): GameState {
  const all = g.ship.derelicts ?? [], d = all.find((x) => x.id === id), others = all.filter((x) => x.id !== id && d?.fight !== undefined && x.fight === d.fight);
  if (!others.length) return g;
  return { ...g, ship: { ...g.ship, derelicts: all.filter((x) => !others.includes(x)), log: logged(g, `While we work on the ${d!.name}, the ${others.map((x) => x.name).join(" and the ")} ${others.length > 1 ? "drift" : "drifts"} away.`) } };
}

/**
 * A beaten ship on the sensors put back as the encounter she was (her prize taken or looted, or
 * left: marque.ts takePrize, combat/game.ts lootPrize, ignoreEvent), and gone from the sensors. Null if not one.
 */
export function asEvent(g: GameState, id: string): GameState | null {
  const d = derelictById(g, id);
  if (!d?.beaten) return null;
  // Our target no longer: a ship taken as a prize and in company was "given up on" at the next course (playtest, 16
  // December 2026). Still there after the work, she is targeted again (placeFinds).
  const { target, chase, ...ship } = g.ship, others = target?.id === findContactId(id) ? {} : { ...(target ? { target } : {}), ...(chase ? { chase } : {}) };
  return { ...g, ship: { ...ship, ...others, event: d.beaten, derelicts: derelictsBut(g, id) } };
}

/** A find added to the ship's list: only this system's, and none four weeks old. */
export function withFind(g: GameState, d: Derelict): GameState {
  const keep = (g.ship.derelicts ?? []).filter((x) => x.at === d.at && x.id !== d.id && dayOf(d.found) - dayOf(x.found) <= 28);
  return { ...g, ship: { ...g.ship, derelicts: [...keep, d] } };
}

/** Leave a find be: gone from the sensors. */
export function leaveFind(g: GameState, id: string): GameState {
  const d = derelictById(g, id);
  if (!d) return g;
  return { ...g, ship: { ...g.ship, derelicts: derelictsBut(g, id), log: logged(g, `Left the ${findName(d)} adrift.`) } };
}

/** How long salvaging her takes, hours: 1D for each 200 tons of her (a pod, an hour). */
export function salvageHours(f: { id: string; tons: number; pod?: boolean }): number {
  return f.pod ? 1 : 1 + spanD(Math.max(1, Math.round(f.tons / 200)), rng(f.id, "hours"));
}

/** The Salvage table, worked on a find (Core p156) by whoever calls: what was found, and how the work ended. */
export interface SalvageResult { g: GameState; lines: string[]; hazard: boolean; repairable: boolean }

/**
 * Salvage a find (Core p156): 2D + her damage's DM on the Salvage table; on 8+, D3 more rolls. Tied to her (the
 * user's pick 3a, 12 December 2026): fuel from her own tanks and cargo from her own hold, no more than they held (and
 * `held`, t already in it, e.g. a lost ship's cargo the patron named, is her own and not the table's); a Hazard ends
 * the work there; a 12 on a ship (`value`) makes her repairable, a prize or a claim, and elsewhere a claim, paid at
 * the starport once registered there. Junk, equipment, artefacts and fittings are sold as before. The hours are the
 * caller's (salvageHours).
 */
export function salvageFind(g: GameState, f: { id: string; name: string; dm: number; hurt?: string; pod?: boolean; fuel: number; hold: number; value: number; loot?: Derelict["loot"] }, held = 0): SalvageResult {
  const r = rng(f.id, "salvage");
  const first = f.pod ? 8 : salvageRoll(f, r);
  const rolls = first >= 8 && !f.pod ? [first, ...Array.from({ length: Math.floor(r() * 3) }, () => salvageRoll(f, r))] : [first];
  let ship = { ...g.ship };
  const found: string[] = [];
  let tanks = f.fuel, hold = Math.max(0, f.hold - held), hazard = false, repairable = false;
  const cargo = (want: number) => {
    const tons = Math.min(want, hold);
    if (tons <= 0) { found.push("her hold, already empty"); return; }
    hold -= tons;
    const room = Math.max(0, SHIP.cargoCapacity - cargoTons({ ...g, ship }));
    let space = Math.floor(room);
    for (const c of randomCargo(tons, GOODS.filter((x) => !x.illegal), 1, r)) {
      const t = Math.min(c.tons, space);
      if (t <= 0) { found.push(`${c.tons} t of ${c.name}, but no room in our hold`); continue; }
      space -= t;
      const lot: Lot = { kind: "goods", d66: c.d66, name: c.name, tons: t, paid: 0, from: g.at, bought: g.date, ...f.loot };
      ship = { ...ship, hold: [...ship.hold, lot] };
      found.push(`${t} t of ${c.name}${t < c.tons ? ` (of ${c.tons}; our hold is full)` : ""}`);
    }
  };
  let shipDone = false;
  for (const n of rolls) {
    if (n <= 3) {
      const dmg = dieOf(r);
      ship = { ...ship, condition: Math.max(0, ship.condition - dmg / SHIP.hullPoints) };
      // The work stops; we stay by her (the corners run, 18 December 2026: "we had to cast off", then took her cargo alongside).
      found.push(`a hazard: she started to break up as we worked, ${hullLoss(dmg, "of damage")}, and the salvage stopped there`);
      hazard = true;
      break;
    }
    if (n === 4) found.push("nothing worth taking");
    else if (n === 5) { const got = dieOf(r) * 500; ship = { ...ship, credits: ship.credits + got, books: booked(ship, "salvage", got) }; found.push(`junk worth ${cr(got)}`); }
    else if (n === 6) {
      const want = Math.min((twoDice(r)) * 10, tanks), room = Math.max(0, SHIP.fuelCapacity - ship.fuel), t = Math.min(want, room);
      tanks -= want;
      if (want <= 0) found.push("her tanks, already dry");
      else { ship = { ...ship, fuel: ship.fuel + t, unrefined: (ship.unrefined ?? 0) + t }; found.push(`${Math.round(t)} t of unrefined fuel from her tanks${t < want ? " (ours are full)" : ""}`); }
    } else if (n === 7) { const got = (twoDice(r)) * 2_000; ship = { ...ship, credits: ship.credits + got, books: booked(ship, "salvage", got) }; found.push(`equipment worth ${cr(got)}`); }
    else if (n === 8) cargo(twoDice(r));
    else if (n === 9) cargo((twoDice(r)) * 10);
    else if (n === 10) { const got = (twoDice(r)) * 10_000; ship = { ...ship, credits: ship.credits + got, books: booked(ship, "salvage", got) }; found.push(`an artefact, sold to a collector for ${cr(got)}`); }
    else if (n === 11) { const got = (twoDice(r)) * 250_000; ship = { ...ship, credits: ship.credits + got, books: booked(ship, "salvage", got) }; found.push(`fittings (turrets, computers, an air/raft) worth ${cr(got)}`); }
    // 12, "Ship: the ship is potentially repairable" (CRB p156), is one ship: rolled again, it adds nothing (the naval
    // rerun, 15 December 2026: two claims, Cr8M and Cr3M, on the one Free Trader).
    else if (shipDone) continue;
    else if ((shipDone = true) && f.value > 0) { repairable = true; found.push("she can be repaired: she can be crewed home as a prize, or her claim sold at the starport"); }
    else {
      const got = (twoDice(r)) * 1_000_000;
      ship = { ...ship, claims: [...(ship.claims ?? []), { at: g.at, what: f.name, cr: got, date: g.date }] };
      found.push(`she's sound enough to be worth a salvage claim of ${cr(got)}, paid once it's registered at the starport here`);
    }
  }
  const lines = [`Salvaged the ${f.name.replace(/^the /i, "")}: ${found.join("; ")}.`];
  return { g: hullHud({ ...g, ship: { ...ship, log: logged(g, ...lines) } }, lines[0]!, g), lines, hazard, repairable };
}

/** Salvage a find on the sensors, alongside her (the caller checks): the work as a task, and she's gone, or (a 12) repairable. */
export function salvageDerelict(g0: GameState, id: string): { g: GameState; text: string; hours: number } {
  const d = derelictById(g0, id);
  if (!d || d.repairable) return { g: g0, text: "", hours: 0 };
  const g1 = pickOne(g0, id), res = salvageFind(g1, { ...d, name: findName(d) }), hours = salvageHours(d);
  const rest = derelictsBut(res.g, id);
  const derelicts = res.repairable ? [...rest, { ...d, repairable: true }] : rest;
  const g2 = paidWhenDone(g1, { ...res.g, ship: { ...res.g.ship, derelicts } }, "salvage", res.lines[0]!, { kind: "salvage", label: d.pod ? "Taking a cargo pod aboard" : "Salvaging", hours, hud: true });
  return { g: g2, text: res.lines[0]!, hours };
}

/** A repairable find's claim sold at the starport: a twentieth of her value new, for her damage (a prize pays twice that). */
export function claimWorth(d: Derelict): number {
  return Math.round((d.value * PRIZE_SHARE * Math.max(0.2, 1 + d.dm / 10)) / 2 / 1000) * 1000;
}

/** Register a repairable find's claim: paid once we dock or land at this system's starport. She's left where she is. */
export function claimFind(g: GameState, id: string): GameState {
  const d = derelictById(g, id);
  if (!d?.repairable) return g;
  const worth = claimWorth(d);
  const line = `Claimed the ${findName(d)} as salvage: ${cr(worth)} once the claim is registered at the starport here.`;
  return { ...g, ship: { ...g.ship, derelicts: derelictsBut(g, id), claims: [...(g.ship.claims ?? []), { at: g.at, what: d.name, cr: worth, date: g.date }], log: logged(g, line) } };
}

/** At a starport: the salvage claims from this system registered and paid. Null if none. */
export function payClaims(g: GameState, u: Universe): GameState | null {
  const due = (g.ship.claims ?? []).filter((c) => c.at === g.at);
  if (!due.length || !atStarport(g.ship.loc)) return null;
  // Not while the port has a Warning out on us: the claim waits (the second outlaw run).
  const w = u.byHex.get(g.at);
  if (w && warningOf(g, w)) return null;
  const paid = due.reduce((t, c) => t + c.cr, 0), here = u.byHex.get(g.at)?.name ?? g.at;
  const line = `Registered our salvage claim${due.length === 1 ? "" : "s"} with ${here} starport (${due.map((c) => c.what).join(", ")}): ${cr(paid)} paid.`;
  return withHud({ ...g, ship: { ...g.ship, credits: g.ship.credits + paid, books: booked(g.ship, "salvage", paid), claims: (g.ship.claims ?? []).filter((c) => c.at !== g.at), log: logged(g, line) } }, [line]);
}

/** Work that cost hull points (the ship as she was `before`) goes on the HUD too, where they show in red. */
function hullHud(g: GameState, line: string, before: GameState): GameState {
  return g.ship.condition < before.ship.condition ? withHud(g, [{ alert: line }]) : g;
}
