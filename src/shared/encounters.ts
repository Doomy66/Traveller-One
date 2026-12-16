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
import { booked, logDate, logged, loggedOn } from "./game";
import { LOG_CAP } from "./logarchive";
import { addTask, withHud, storyOver, HULL_LOSS, type GameState, type Lot } from "./game";
import { dayOf, parsecs, type Universe, type World } from "./universe";
import { spaceOf, KNOWN_KINDS } from "./traffic";
import { starportOf } from "./starport";
import { SHIP } from "./ship";
import { spanD } from "./rules";
import { GOODS } from "./trade/tables";
import { cargoTons } from "./trade/market";
import { policeBoard } from "./trade/contraband";
import { huntersNear, warningOf } from "./law";
import { PRIZE_SHARE } from "./marque";
import { kindStats } from "./combat/targets";
import { atStarport } from "./bases";
import type { ContactKind } from "./traffic";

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


/**
 * How damaged a find is, rolled when it's found and told before the captain decides (Core p156: DM 0 to -6 on the
 * Salvage table by the damage; the user's, 6 December 2026). 1D-1, and `worse` more for what's broken already (junk,
 * a stripped wreck). `text` reads after the find's name: "badly damaged (DM-4 on the Salvage table: ...)".
 */
export function damaged(id: string, worse = 0): { dm: number; text: string } {
  const dm = -Math.min(6, d6(rng(id, "damage")) - 1 + worse);
  const word = ["intact, only cold and dark", "barely damaged", "lightly damaged", "damaged", "badly damaged", "wrecked", "barely holding together"][-dm]!;
  if (dm === 0) return { dm, text: `${word} (DM+${INTACT_DM} on the Salvage table, and at least ${INTACT_LEAST}: nothing to come apart, and always something worth taking)` };
  return { dm, text: `${word} (DM${dm} on the Salvage table: a Hazard on 2D ${3 - dm} or less)` };
}

/**
 * An intact wreck, only cold and dark (house rule, the user's pick 32c, 15 December 2026: an intact scout gave "nothing
 * worth taking"): DM+2 on the Salvage table, and no roll under 5, so no Hazard and never nothing. Her value as a prize
 * (claimWorth) is as before, the DM for damage staying 0.
 */
export const INTACT_DM = 2, INTACT_LEAST = 5;
const intactOf = (d: { dm?: number; hurt?: string; pod?: boolean }) => !d.pod && (d.dm ?? 0) === 0 && !!d.hurt?.startsWith("intact");
/** The DM a find rolls at on the Salvage table, and the least it can roll. */
export const salvageDM = (d: { dm?: number; hurt?: string; pod?: boolean }) => (intactOf(d) ? INTACT_DM : d.dm ?? 0);
const salvageRoll = (d: { dm?: number; hurt?: string; pod?: boolean }, r: () => number) => Math.max(intactOf(d) ? INTACT_LEAST : 0, d6(r) + d6(r) + salvageDM(d));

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
 * captain, a fight or an event to answer: game.ts stopFastForward; one that is
 * only logged lets it run on). `stored` is the state as saved, `current` the same
 * with the clock moved on to now (game.ts now()). Hours are dealt with in
 * order, one encounter at a time, and at most the last three days' are caught
 * up after a long gap. Returns the new state and whether an encounter
 * needs the captain (`happened`), or null if nothing changed.
 */
export function resolveEncounters(stored: GameState, current: GameState, u: Universe,
  pirates?: (g: GameState, hour: number, kind: "pirates" | "hostile" | "arrest" | "hunters", ship?: string) => GameState,
  portKm?: (g: GameState, atH: number) => number): { state: GameState; happened: boolean; at?: number; notice?: { title: string; lines: string[]; find?: string } } | null {
  const w = u.byHex.get(stored.at);
  // Nothing finds a ship whose story has ended (playtest: destroyed, and a second hunter still hailed).
  if (!w || storyOver(stored)) return null;
  const today = dayOf(current.date), nowH = today * 24 + current.hour, thisHour = Math.floor(nowH);
  const last = stored.ship.encounterHour ?? thisHour - 1;
  const inPort = !stored.ship.trip && (stored.ship.loc.mode === "docked" || stored.ship.loc.mode === "landed");
  // In port, in jump space or with an encounter waiting: nothing new, and the days in between don't count.
  if (inPort || stored.ship.jump || stored.ship.event || stored.ship.court || stored.ship.combat) {
    return stored.ship.encounterHour === thisHour ? null : { state: { ...stored, ship: { ...stored.ship, encounterHour: thisHour } }, happened: false };
  }
  let s: GameState = stored;
  const logAt = (g: GameState, line: string) => loggedOn(g, current.date, line);
  // Hunters sent after us (law.ts), searching within 3 parsecs of where they were sent: their tons.
  const hunting = pirates ? huntersNear(s, w, (hex) => { const h = u.byHex.get(hex); return h ? parsecs(w, h) : 99; }) : 0;
  for (let hour = Math.max(last + 1, thisHour - 72); hour <= thisHour; hour++) {
    // House rule: an hour's chance of their finding us, 1% for each 100 tons of them (a 400-ton corvette: 4% an hour, about 62% a day).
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
      {
        // A Hostile Vessel: roll again for type, with the same DM (Core p155; hostileType above).
        const t = hostileType(Math.max(0, Math.min(9, d6(r) + spaceDM(s, w, at, portKm))) * 10 + d6(r));
        if (!t) break;
        if (pirates) return { state: t.kind === "pirates" ? pirates(s, hour, "pirates") : pirates(s, hour, "hostile", t.ship), happened: true, at };
        s = { ...s, ship: { ...s.ship, log: logAt(s, "A ship running without a transponder shadowed us for a while, then broke off.") } };
        break;
      }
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
        s = { ...s, ship: { ...s.ship, credits: s.ship.credits - fine, books: booked(s.ship, "law", -fine), ...(sos ? { sosIgnored: undefined } : {}),
          log: logAt(s, sos ? `A police vessel stopped us: the distress call we ignored was reported. Fined Cr${fine.toLocaleString()}.` : "A police vessel hailed us, scanned the ship and waved us on.") } };
        break;
      }
      case "distress": {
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
    return { state: s, happened: false };
  }
  return s === stored ? null : { state: s, happened: false };
}

/** Leave the encounter: a distress call ignored is remembered (the police may hear of it). */
export function ignoreEvent(g: GameState): GameState {
  const e = g.ship.event;
  if (!e) return g;
  return { ...g, ship: { ...g.ship, event: undefined, ...(e.kind === "distress" ? { sosIgnored: g.date } : {}),
    log: logged(g, e.kind === "distress" ? "Ignored a distress call: a crime, if anyone reports it."
      : e.prizeOffer || e.pirate?.prize ? `Let the ${e.title.replace(/^Prize: (the )?/i, "")} go.` : `Left the ${e.title.replace(/^Salvage: (the )?/i, "")} adrift.`) } };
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
  const next: GameState = { ...g, ship: { ...g.ship, credits: g.ship.credits + reward, books: booked(g.ship, "salvage", reward),
    log: logged(g, `Answered the distress call: the survivors are safe aboard, and their insurers paid Cr${reward.toLocaleString()} for the rescue.`) } };
  // Now and then the wreck itself can be salvaged afterwards: a find on the sensors, worked at Sensors.
  const cleared: GameState = { ...next, ship: { ...next.ship, event: undefined } };
  // Beside us, as we took the survivors off her: we stop there with her targeted (pursuit.ts placeFinds), as a fight's
  // wreck is (playtest, 14 December 2026: left 746,000 km behind with nothing to act on at Local).
  const wreck: GameState = roll === 6 ? withFind({ ...cleared, ship: { ...cleared.ship, log: logged(cleared, "With the survivors aboard, the wreck herself is ours to salvage: at Sensors, alongside her.") } },
    { ...derelictOf(`${e.id}|wreck`, g.date, g.at, { what: "a derelict ship" }), aim: true }) : cleared;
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
  const first = e.pod ? 8 : salvageRoll(e, r);
  const rolls = first >= 8 && !e.pod ? [first, ...Array.from({ length: Math.floor(r() * 3) }, () => salvageRoll(e, r))] : [first];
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
  // The ship result (12) is one ship, however often it is rolled (CRB p156).
  let shipSold = false;
  for (const n of rolls) {
    if (n <= 3) {
      const dmg = d6(r);
      ship = { ...ship, condition: Math.max(0, ship.condition - dmg / SHIP.hullPoints) };
      found.push(`a hazard: the wreck broke up as we worked, ${dmg} hull point${dmg === 1 ? "" : "s"} of damage`);
    } else if (n === 4) found.push("nothing worth taking");
    else if (n === 5) { const cr = d6(r) * 500; ship = { ...ship, credits: ship.credits + cr, books: booked(ship, "salvage", cr) }; found.push(`junk worth Cr${cr.toLocaleString()}`); }
    else if (n === 6) {
      const tons = (d6(r) + d6(r)) * 10, room = Math.max(0, SHIP.fuelCapacity - ship.fuel), t = Math.min(tons, room);
      ship = { ...ship, fuel: ship.fuel + t, unrefined: (ship.unrefined ?? 0) + t };
      found.push(`${Math.round(t)} t of unrefined fuel${t < tons ? " (the tanks are full)" : ""}`);
    } else if (n === 7) { const cr = (d6(r) + d6(r)) * 2_000; ship = { ...ship, credits: ship.credits + cr, books: booked(ship, "salvage", cr) }; found.push(`equipment worth Cr${cr.toLocaleString()}`); }
    else if (n === 8) cargo(d6(r) + d6(r));
    else if (n === 9) cargo((d6(r) + d6(r)) * 10);
    else if (n === 10) { const cr = (d6(r) + d6(r)) * 10_000; ship = { ...ship, credits: ship.credits + cr, books: booked(ship, "salvage", cr) }; found.push(`an artefact, sold to a collector for Cr${cr.toLocaleString()}`); }
    else if (n === 11) { const cr = (d6(r) + d6(r)) * 250_000; ship = { ...ship, credits: ship.credits + cr, books: booked(ship, "salvage", cr) }; found.push(`fittings (turrets, computers, an air/raft) worth Cr${cr.toLocaleString()}`); }
    else if (shipSold) continue;
    else { shipSold = true; const cr = (d6(r) + d6(r)) * 1_000_000; ship = { ...ship, credits: ship.credits + cr, books: booked(ship, "salvage", cr) }; found.push(`a repairable ship: the salvage claim sold for Cr${cr.toLocaleString()}`); }
  }
  const line = `Salvaged ${e.title.replace(/^Salvage: /, "").replace(/^A /, "the ").toLowerCase()}: ${found.join("; ")}. Claim registered with ${here} starport.`;
  return spend(hullHud({ ...g, ship: { ...ship, log: logged(g, line) } }, line), "Salvaging", spanD(1, r) + 1);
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
  /**
   * A ship beaten in a fight (combat/game.ts, missionplay.ts): a wreck to strip, or a prize to take or loot, worked
   * from Sensors alongside her as the encounter it was at Piloting (the user's, 12 December 2026). asEvent.
   */
  beaten?: PendingEvent;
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

/** A ship beaten in a fight, left on the sensors `km` off, where the fight ended: her wreck or prize to deal with. */
export function beatenFind(g: GameState, ev: PendingEvent, w: { name: string; type: string; tons: number }, km: number): Derelict {
  // A beaten ship of a kind the sensors don't know (a corsair) shows as Unknown (kinds.ts KNOWN_KINDS).
  const kind: ContactKind = KNOWN_KINDS.has(w.type) ? (w.type as ContactKind) : "Unknown";
  const prize = !!ev.prizeOffer || !!ev.pirate?.prize;
  return { id: ev.id, at: g.at, found: g.date, name: `${w.type} ${w.name}`, kind, tons: w.tons, what: prize ? "struck to us" : "a wreck",
    dm: 0, hurt: "", fuel: 0, hold: 0, value: 0, near: Math.max(0.1, km), beaten: ev };
}

/**
 * A beaten ship on the sensors put back as the encounter she was (her wreck salvaged, her prize taken or looted, or
 * left: salvage, marque.ts takePrize, combat/game.ts lootPrize, ignoreEvent), and gone from the sensors. Null if not one.
 */
export function asEvent(g: GameState, id: string): GameState | null {
  const d = (g.ship.derelicts ?? []).find((x) => x.id === id);
  if (!d?.beaten) return null;
  return { ...g, ship: { ...g.ship, event: d.beaten, derelicts: (g.ship.derelicts ?? []).filter((x) => x.id !== id) } };
}

/** A find added to the ship's list: only this system's, and none four weeks old. */
export function withFind(g: GameState, d: Derelict): GameState {
  const keep = (g.ship.derelicts ?? []).filter((x) => x.at === d.at && x.id !== d.id && dayOf(d.found) - dayOf(x.found) <= 28);
  return { ...g, ship: { ...g.ship, derelicts: [...keep, d] } };
}

/** Leave a find be: gone from the sensors. */
export function leaveFind(g: GameState, id: string): GameState {
  const d = (g.ship.derelicts ?? []).find((x) => x.id === id);
  if (!d) return g;
  return { ...g, ship: { ...g.ship, derelicts: (g.ship.derelicts ?? []).filter((x) => x.id !== id), log: logged(g, `Left the ${d.name.toLowerCase()} adrift.`) } };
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
export function salvageFind(g: GameState, f: { id: string; name: string; dm: number; hurt?: string; pod?: boolean; fuel: number; hold: number; value: number }, held = 0): SalvageResult {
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
    const t = Math.min(tons, Math.floor(room));
    const legal = GOODS.filter((x) => !x.illegal);
    const good = legal[Math.floor(r() * legal.length)]!;
    if (t <= 0) { found.push(`${tons} t of ${good.name}, but no room in our hold`); return; }
    const lot: Lot = { kind: "goods", d66: good.d66, name: good.name, tons: t, paid: 0, from: g.at, bought: g.date };
    ship = { ...ship, hold: [...ship.hold, lot] };
    found.push(`${t} t of ${good.name}${t < tons ? ` (of ${tons}; our hold is full)` : ""}`);
  };
  let shipDone = false;
  for (const n of rolls) {
    if (n <= 3) {
      const dmg = d6(r);
      ship = { ...ship, condition: Math.max(0, ship.condition - dmg / SHIP.hullPoints) };
      found.push(`a hazard: she started to break up as we worked, ${dmg} hull point${dmg === 1 ? "" : "s"} of damage, and we had to cast off`);
      hazard = true;
      break;
    }
    if (n === 4) found.push("nothing worth taking");
    else if (n === 5) { const cr = d6(r) * 500; ship = { ...ship, credits: ship.credits + cr, books: booked(ship, "salvage", cr) }; found.push(`junk worth Cr${cr.toLocaleString()}`); }
    else if (n === 6) {
      const want = Math.min((d6(r) + d6(r)) * 10, tanks), room = Math.max(0, SHIP.fuelCapacity - ship.fuel), t = Math.min(want, room);
      tanks -= want;
      if (want <= 0) found.push("her tanks, already dry");
      else { ship = { ...ship, fuel: ship.fuel + t, unrefined: (ship.unrefined ?? 0) + t }; found.push(`${Math.round(t)} t of unrefined fuel from her tanks${t < want ? " (ours are full)" : ""}`); }
    } else if (n === 7) { const cr = (d6(r) + d6(r)) * 2_000; ship = { ...ship, credits: ship.credits + cr, books: booked(ship, "salvage", cr) }; found.push(`equipment worth Cr${cr.toLocaleString()}`); }
    else if (n === 8) cargo(d6(r) + d6(r));
    else if (n === 9) cargo((d6(r) + d6(r)) * 10);
    else if (n === 10) { const cr = (d6(r) + d6(r)) * 10_000; ship = { ...ship, credits: ship.credits + cr, books: booked(ship, "salvage", cr) }; found.push(`an artefact, sold to a collector for Cr${cr.toLocaleString()}`); }
    else if (n === 11) { const cr = (d6(r) + d6(r)) * 250_000; ship = { ...ship, credits: ship.credits + cr, books: booked(ship, "salvage", cr) }; found.push(`fittings (turrets, computers, an air/raft) worth Cr${cr.toLocaleString()}`); }
    // 12, "Ship: the ship is potentially repairable" (CRB p156), is one ship: rolled again, it adds nothing (the naval
    // rerun, 15 December 2026: two claims, Cr8M and Cr3M, on the one Free Trader).
    else if (shipDone) continue;
    else if ((shipDone = true) && f.value > 0) { repairable = true; found.push("she can be repaired: she can be crewed home as a prize, or her claim sold at the starport"); }
    else {
      const cr = (d6(r) + d6(r)) * 1_000_000;
      ship = { ...ship, claims: [...(ship.claims ?? []), { at: g.at, what: f.name, cr, date: g.date }] };
      found.push(`she's sound enough to be worth a salvage claim of Cr${cr.toLocaleString()}, paid once it's registered at the starport here`);
    }
  }
  const lines = [`Salvaged the ${f.name.replace(/^the /i, "")}: ${found.join("; ")}.`];
  return { g: hullHud({ ...g, ship: { ...ship, log: [...lines.map((l) => `${logDate(g)} ${l}`), ...(g.ship.log ?? [])].slice(0, LOG_CAP) } }, lines[0]!), lines, hazard, repairable };
}

/** Salvage a find on the sensors, alongside her (the caller checks): the work as a task, and she's gone, or (a 12) repairable. */
export function salvageDerelict(g: GameState, id: string): { g: GameState; text: string; hours: number } {
  const d = (g.ship.derelicts ?? []).find((x) => x.id === id);
  if (!d || d.repairable) return { g, text: "", hours: 0 };
  const res = salvageFind(g, { ...d, name: d.kind === "Unknown" ? d.name.toLowerCase() : d.name.replace(/^Derelict/, "derelict") }), hours = salvageHours(d);
  const rest = (res.g.ship.derelicts ?? []).filter((x) => x.id !== id);
  const derelicts = res.repairable ? [...rest, { ...d, repairable: true }] : rest;
  const g2 = addTask({ ...res.g, ship: { ...res.g.ship, derelicts } }, { label: d.pod ? "Taking a cargo pod aboard" : "Salvaging", hours, hud: true });
  return { g: g2, text: res.lines[0]!, hours };
}

/** A repairable find's claim sold at the starport: a twentieth of her value new, for her damage (a prize pays twice that). */
export function claimWorth(d: Derelict): number {
  return Math.round((d.value * PRIZE_SHARE * Math.max(0.2, 1 + d.dm / 10)) / 2 / 1000) * 1000;
}

/** Register a repairable find's claim: paid once we dock or land at this system's starport. She's left where she is. */
export function claimFind(g: GameState, id: string): GameState {
  const d = (g.ship.derelicts ?? []).find((x) => x.id === id);
  if (!d?.repairable) return g;
  const cr = claimWorth(d);
  const line = `Claimed the ${d.name.toLowerCase()} as salvage: Cr${cr.toLocaleString()} once the claim is registered at the starport here.`;
  return { ...g, ship: { ...g.ship, derelicts: (g.ship.derelicts ?? []).filter((x) => x.id !== id), claims: [...(g.ship.claims ?? []), { at: g.at, what: d.name, cr, date: g.date }], log: logged(g, line) } };
}

/** At a starport: the salvage claims from this system registered and paid. Null if none. */
export function payClaims(g: GameState, u: Universe): GameState | null {
  const due = (g.ship.claims ?? []).filter((c) => c.at === g.at);
  if (!due.length || !atStarport(g.ship.loc)) return null;
  const cr = due.reduce((t, c) => t + c.cr, 0), here = u.byHex.get(g.at)?.name ?? g.at;
  const line = `Registered our salvage claim${due.length === 1 ? "" : "s"} with ${here} starport (${due.map((c) => c.what.toLowerCase()).join(", ")}): Cr${cr.toLocaleString()} paid.`;
  return withHud({ ...g, ship: { ...g.ship, credits: g.ship.credits + cr, books: booked(g.ship, "salvage", cr), claims: (g.ship.claims ?? []).filter((c) => c.at !== g.at), log: logged(g, line) } }, [line]);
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
    ship = { ...ship, credits: ship.credits + bounty + claim, books: booked({ ...ship, books: booked(ship, "bounties", bounty) }, "prizes", claim) };
    found.push(crew > 1 ? `her ${crew} crew handed over for the bounty, ${cr(each)} a head, ${cr(bounty)}` : `her crew handed over for the bounty, ${cr(bounty)}`,
      p.value ? `the ${p.ship} herself condemned, our share ${Math.round(PRIZE_SHARE * 100)}% of her value${sound < 1 ? ` (${Math.round(sound * 100)}% sound)` : ""}, ${cr(claim)}` : `the ${p.ship} herself impounded, our finder's share ${cr(claim)}`);
    const line = `Took the ${p.ship} as a prize: ${found.join("; ")}. Claim registered with ${here} starport.`;
    return spend({ ...g, ship: { ...ship, log: logged(g, line) } }, "Securing the prize", spanD(1, r) + 2);
  }
  for (const t of p.turrets) {
    if (t.state === "destroyed") continue;
    const share = (d6(r) + d6(r)) * 0.05 * (t.state === "damaged" ? 0.75 : t.state === "disabled" ? 0.5 : 1);
    const worth = Math.round(t.value * share / 1000) * 1000;
    ship = { ...ship, credits: ship.credits + worth, books: booked(ship, "salvage", worth) };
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
  else if (n <= 6) { const c = (d6(r) + d6(r)) * 2_000; ship = { ...ship, credits: ship.credits + c, books: booked(ship, "salvage", c) }; found.push(`equipment worth ${cr(c)}`); }
  else if (n <= 9) { const sp = Math.min(d6(r), Math.max(0, Math.floor(SHIP.cargoCapacity - cargoTons({ ...g, ship })))); if (sp > 0) { ship = { ...ship, spares: (ship.spares ?? 0) + sp }; found.push(`${sp} t of spare parts`); } }
  else { const c = (d6(r) + d6(r)) * 250_000; ship = { ...ship, credits: ship.credits + c, books: booked(ship, "salvage", c) }; found.push(`fittings (computers, an air/raft) worth ${cr(c)}`); }
  const line = `Salvaged the wreck of the ${p.ship}: ${found.join("; ") || "nothing worth taking"}.${p.victim ? "" : ` Claim registered with ${here} starport.`}`;
  return spend(hullHud({ ...g, ship: { ...ship, log: logged(g, line) } }, line), "Salvaging", spanD(1, r) + 1);
}

/** A line that reports hull points lost goes on the HUD too, where they show in red. */
function hullHud(g: GameState, line: string): GameState {
  return line.match(HULL_LOSS) ? withHud(g, [line]) : g;
}
