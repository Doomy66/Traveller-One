/**
 * What the sensors make of a ship (Core Rulebook p160, Sensor Target and Sensor Detail; High Guard pp76-77), and what a
 * ship's sensors make of us.
 *
 * Every ship sees with visual, thermal and EM sensors and has radar and lidar (High Guard: even Basic sensors carry
 * lidar and radar); Improved and Advanced suites add a densitometer, and Advanced a neural activity scanner. Radar and
 * lidar are used actively, except while the ship runs dark, when they only listen (house rule: active use would give
 * her away, Core p160). At each range band each kind of sensor gives Full, Limited, Minimal or no detail (Sensor
 * Target); the best of them is what they show with nobody working at it.
 *
 * On top of that (the user's, 17 December 2026: the panel was vague until the fight began), within Very Long range the
 * sensor operator's passive check, High Guard's Average (8+), one roll for each ship: a success shows her one level
 * clearer than the table, an Effect of 6+ two levels and what is inside her, an Effect of -6 or worse one level less. So
 * the roll settles how far off she resolves. A Detailed Scan (scanShip) is another roll, Routine (6+), and a success
 * shows everything outside her at any range, from then on. Her stealth and our sensor suite count on both.
 *
 * What each level shows (Sensor Detail), as the game reads it (house rule: the book describes the picture, the game
 * turns it into what a captain wants to know):
 * - Minimal (a basic outline; hot or cold overall; whether anything is working): her size, and whether her drive is lit.
 * - Limited (shape and structure; hot and cold spots; powerful EM sources): her tonnage, near enough, her drive's
 *   thrust, and whether she carries powered weapons.
 * - Full (fine details; individual heat sources; individual systems): who she is, her class, exact tonnage and weapons.
 * - Inside her: the cargo in her hold, and how many are aboard. A densitometer at Limited or better shows how full her
 *   hold is without it, and a neural activity scanner something of her crew.
 */
import { tonsOf } from "./trade/cargo";
import { type Contact } from "./traffic";
import { KIND } from "./kinds";
import { type Band, type RangeBand, BAND_NAME, VERY_LONG_KM, rangeBand, kmText } from "./distance";
import { contactShipOf } from "./combat/targets";
import { counterDM, ewDM, handWorking, sensorsHit, shipOfDesign, type CombatShip, type Hand } from "./combat/ships";
import type { CrewMember } from "./crew";
import { parse } from "@shipdesign/io/save";
import { skillCheck, type DM, totalDM } from "./skills";
import { check, describeCheck, spanD } from "./rules";
import type { GameState } from "./game";
import { DESIGNS, SHIP } from "./ship";
import { rng, diceFrom } from "./seeded";
import { addTask, carried } from "./tasks";
import { atSensors, quickened } from "./scan";
import { logDate, loggedInOrder } from "./shiplog";
import { signed } from "./text";
import { missionShipOf, findContactId } from "./contactid";
import { nameAttack } from "./law";
import type { Universe } from "./universe";
import type { Derelict } from "./encounters";
import { cargoInHer } from "./missions";

export type Detail = "None" | "Minimal" | "Limited" | "Full";
type SensorKind = "visual" | "thermal" | "em" | "active" | "passive" | "nas" | "densitometer";

const SENSOR_NAME: Readonly<Record<SensorKind, string>> = {
  visual: "visual sensors", thermal: "thermal sensors", em: "EM sensors", active: "active radar and lidar", passive: "passive radar and lidar",
  nas: "neural activity scanner", densitometer: "densitometer",
};

/** Core p160, Sensor Target: the detail each kind of sensor gives at each range band. */
const TARGET: Readonly<Record<RangeBand, Readonly<Record<SensorKind, Detail>>>> = {
  Adjacent: { visual: "Full", thermal: "Full", em: "Full", active: "Full", passive: "Limited", nas: "Full", densitometer: "Full" },
  Close: { visual: "Full", thermal: "Full", em: "Full", active: "Full", passive: "Limited", nas: "Limited", densitometer: "Full" },
  Short: { visual: "Limited", thermal: "Full", em: "Limited", active: "Full", passive: "Minimal", nas: "Minimal", densitometer: "Limited" },
  Medium: { visual: "Limited", thermal: "Limited", em: "Limited", active: "Limited", passive: "Minimal", nas: "None", densitometer: "Minimal" },
  Long: { visual: "Minimal", thermal: "Limited", em: "Minimal", active: "Limited", passive: "None", nas: "None", densitometer: "None" },
  "Very Long": { visual: "Minimal", thermal: "Minimal", em: "Minimal", active: "Minimal", passive: "None", nas: "None", densitometer: "None" },
  Distant: { visual: "None", thermal: "Minimal", em: "None", active: "Minimal", passive: "None", nas: "None", densitometer: "None" },
};
const LEVELS: readonly Detail[] = ["None", "Minimal", "Limited", "Full"];
const RANK: Readonly<Record<Detail, number>> = { None: 0, Minimal: 1, Limited: 2, Full: 3 };

/** The kinds of sensor the ship has, by her suite (`grade`: basic to advanced), radar and lidar passive while running dark. */
function sensorKinds(grade: string, dark: boolean): SensorKind[] {
  return ["visual", "thermal", "em", dark ? "passive" : "active",
    ...(grade === "improved" || grade === "advanced" ? ["densitometer" as const] : []), ...(grade === "advanced" ? ["nas" as const] : [])];
}

/** The detail one kind of sensor gives at a range band. */
const detailOf = (kind: SensorKind, band: RangeBand): Detail => TARGET[band][kind];

/**
 * What our suite makes of a place on the ground or a station `band` off, `steps` levels better or worse than the table
 * (ground/shipscan.ts): of what is in the open, of how it is laid out inside (a densitometer), and of who is indoors (a
 * neural activity scanner). What a sensor can't show at that range at all, no roll makes it show.
 */
export function groundDetail(band: RangeBand, steps: number): Record<"open" | "plan" | "minds", Detail> {
  const kinds = sensorKinds(SHIP.sensors, false), of = (k: SensorKind): Detail => { const d = kinds.includes(k) ? RANK[detailOf(k, band)] : 0; return d ? LEVELS[Math.max(0, Math.min(3, d + steps))]! : "None"; };
  return { open: of("thermal"), plan: of("densitometer"), minds: of("nas") };
}

/** The kinds our own ship has and uses now. */
const ourKinds = (g: GameState) => sensorKinds(SHIP.sensors, !!g.ship.dark);

/** A ship as the sensors meet her: a contact, or a target (chase.ts). */
export type Seen = Pick<Contact, "id" | "name" | "kind" | "tons" | "transponder" | "mission" | "derelict" | "design" | "tl" | "danger"> & { thrust?: number };

const sizeOf = (tons: number) => (tons < 100 ? "small craft" : tons < 400 ? "a small ship" : tons < 2_000 ? "a middling ship" : "a big ship");

/** The ship behind a contact, as a fight with her would find her (combat/targets.ts contactShipOf). Kept: the map asks after every ship in every frame. */
const behind = new Map<string, CombatShip>();
function shipBehind(c: Seen): CombatShip {
  const kept = behind.get(c.id);
  if (kept) return kept;
  if (behind.size > 400) behind.clear();
  // A wreck or a prize is the ship she was (playtest, 17 December 2026: a Broadsword struck, and read as a Far Trader).
  const was = c.derelict && DESIGNS.find((d) => d.name === c.design), rolled = contactShipOf(c).ship;
  const sh = was ? { ...rolled, ...shipOfDesign(parse(was.text)!, c.name, false) } : rolled;
  behind.set(c.id, sh);
  return sh;
}

/**
 * The ship behind a contact, with what is in her: a lost ship a search found (missions.ts Rescue) has her own people
 * and cargo, as the job has them, not those of a ship rolled for her (the corners run, 18 December 2026: 5 aboard and
 * 42 t, where the job said 6 and 40 t, and still 42 t once we had taken it off).
 */
function shipWithin(c: Seen, g: GameState): CombatShip {
  const sh = shipBehind(c), m = missionShipOf(c.id), r = m?.part === "lost" ? (g.ship.patrons ?? []).find((p) => p.id === m.job)?.mission.rescue : undefined;
  return r ? { ...sh, cargo: cargoInHer(r) ? r.ship.cargo : [], crew: { ...sh.crew, aboard: r.found?.dead ? 0 : Math.max(0, r.ship.crew - (r.crewOff ?? 0)) } } : sh;
}

/** The DMs to make a ship out: the operator's, our suite's, and High Guard's for her (p76: her Thrust, her power plant, our TL over hers, her stealth). */
function sightDMs(c: Seen, g: GameState, crew: readonly CrewMember[], stats: ("INT" | "EDU")[]): { who: string; dms: DM[] } {
  const us = atSensors(g, crew, stats, `${SHIP.sensors} sensors`);
  return { who: us.who, dms: [...us.dms,
    { label: "her drive", dm: c.thrust ?? KIND[c.kind].thrust }, { label: "her power plant", dm: c.derelict ? 0 : 1 },
    { label: "our TL", dm: Math.max(0, SHIP.tl - (c.tl ?? SHIP.tl)) }, { label: "her stealth", dm: shipBehind(c).stealthDM ?? 0 }] };
}

/** An Effect this good sees inside her: her cargo and her crew. */
const INSIDE_EFFECT = 6;

/** What the sensors show of a ship: the detail, what gave it, and whether it reaches inside her. */
interface Look { level: Detail; by: string; inside: boolean }

function look(c: Seen, km: number, g: GameState, crew: readonly CrewMember[]): Look {
  const scanned = (g.ship.scanned ?? []).find((x) => x.id === c.id);
  if (scanned) return { level: "Full", by: "from our detailed scan", inside: scanned.inside };
  const band = rangeBand(km);
  let level: Detail = "None", kind: SensorKind | null = null;
  for (const k of ourKinds(g)) { const d = detailOf(k, band); if (RANK[d] > RANK[level]) { level = d; kind = k; } }
  const by = kind ? `from the ${SENSOR_NAME[kind]}${g.ship.dark ? " (radar and lidar passive while running dark)" : ""}` : "";
  if (km > VERY_LONG_KM) return { level, by, inside: false };
  // High Guard p77, Average (8+), EDU. Her own dice, the same however often she is looked at.
  const { who, dms } = sightDMs(c, g, crew, ["EDU"]), r = rng(c.id, "identify"), die = diceFrom(r).d6;
  const x = skillCheck(`Making her out (${who})`, die() + die(), 8, dms), steps = x.effect >= INSIDE_EFFECT ? 2 : x.success ? 1 : x.effect <= -6 ? -1 : 0;
  return { level: LEVELS[Math.max(1, Math.min(3, RANK[level] + steps))]!, by: `${by}. ${describeCheck(x)}`, inside: x.effect >= INSIDE_EFFECT };
}

/** Whether we know who a ship is: her transponder, a hail or a find names her, else the sensors have to see her in Full. */
export const identified = (c: Seen, km: number, g: GameState, crew: readonly CrewMember[]): boolean =>
  c.transponder || !!c.derelict || (g.ship.hailed ?? []).includes(c.id) || look(c, km, g, crew).level === "Full";

export interface Picture { level: Detail; by: string; lines: { label: string; text: string }[] }

/** What the sensors show of a ship `km` off, for the screens. */
export function pictureOf(c: Seen, km: number, g: GameState, crew: readonly CrewMember[]): Picture {
  const { level, by, inside } = look(c, km, g, crew), lines: Picture["lines"] = [];
  if (level === "None") return { level, by, lines };
  const sh = shipWithin(c, g), guns = gunsOf(sh), band = rangeBand(km), kinds = ourKinds(g);
  if (level === "Minimal") {
    lines.push({ label: "Size", text: sizeOf(c.tons) });
    lines.push({ label: "Drive", text: c.thrust ? "lit" : "cold" });
  } else {
    lines.push({ label: "Tonnage", text: level === "Full" ? `${c.tons.toLocaleString()} t` : `about ${(Math.round(c.tons / 100) * 100 || c.tons).toLocaleString()} t` });
    lines.push({ label: "Drive", text: c.thrust ? `lit, ${c.thrust} G` : "cold" });
    // A ship running dark is listed as Unknown: seen in Full, her design shows.
    if (level === "Full") lines.push({ label: "Class", text: classOf(c, sh) }, { label: "Weapons", text: gunsOf(sh, true) || "none" });
    else lines.push({ label: "Weapons", text: guns ? "powered weapons aboard" : "no powered weapons seen" });
  }
  // A wreck or a find has her own account of what is left in her (encounters.ts), not the ship's she was.
  if (c.derelict) return { level, by, lines };
  if (inside) return { level, by, lines: [...lines, { label: "Cargo", text: cargoText(sh) }, { label: "Aboard", text: peopleText(sh) }] };
  // A densitometer sees how full her hold is (internal structure, Limited or better).
  if (kinds.includes("densitometer") && RANK[detailOf("densitometer", band)] >= RANK.Limited && sh.hold > 0) {
    const carriedTons = tonsOf(sh.cargo ?? []);
    lines.push({ label: "Hold", text: `${sh.hold.toLocaleString()} t, ${carriedTons ? `about ${Math.round((carriedTons / sh.hold) * 10) * 10}% full` : "empty"}` });
  }
  // A neural activity scanner: who is aboard (Full: each mind; Limited: how busy; Minimal: whether anyone is).
  if (kinds.includes("nas")) {
    const d = detailOf("nas", band), n = sh.crew.aboard;
    if (d === "Full") lines.push({ label: "Aboard", text: peopleText(sh) });
    else if (d === "Limited") lines.push({ label: "Aboard", text: n > 12 ? "a large crew" : n > 5 ? "a crew of several" : "a few people" });
    else if (d === "Minimal") lines.push({ label: "Aboard", text: n ? "people aboard" : "nobody" });
  }
  return { level, by, lines };
}

/** Her class: a wreck's or a prize's is the ship she was, or what it is if it was never one (an abandoned station, a cargo pod); one listed as Unknown, the ship behind her. */
export const classOf = (c: Seen, sh = shipBehind(c)) => (c.derelict && c.design ? c.design : c.kind !== "Unknown" ? c.kind : c.derelict ? c.name : sh.type);
/** Whether her name says her class already ("Derelict Free Trader", "Crooked Claw's pinnace"): not to be said twice. */
export const classInName = (c: Seen): boolean => c.name.toLowerCase().endsWith(classOf(c).toLowerCase());
/** Her class and name, as the log calls a ship it knows: "the Free Trader Fair Wind", but "the Derelict Free Trader". */
export const classAndName = (c: Seen): string => (classInName(c) ? c.name : `${classOf(c)} ${c.name}`);
/** Her weapons by mount; with `sand`, her sandcasters too, seen in full (the corners run, 18 December 2026: a raider wants to know). */
const gunsOf = (sh: CombatShip, sand = false) => sh.mounts.map((m) => ({ m, guns: m.groups.filter((x) => (sand || !x.sand) && !x.repulsor) })).filter((x) => x.guns.length)
  .map(({ m, guns }) => `${m.label}: ${guns.map((x) => x.label).join(", ")}`).join("; ");
const cargoText = (sh: CombatShip) => `${tonsOf(sh.cargo ?? []).toLocaleString()} t in a hold of ${sh.hold.toLocaleString()} t`;
const peopleText = (sh: CombatShip) => `${sh.crew.aboard} ${sh.crew.aboard === 1 ? "person" : "people"}${/Liner/.test(sh.type) ? ", besides her passengers" : ""}`;

/** Why a ship can't be given a Detailed Scan now, or null. */
export function shipScanBlock(g: GameState, c: Seen, km: number): string | null {
  if (g.ship.jump) return "In Jump Space";
  if (g.ship.combat) return "Not in a fight";
  const held = carried(g);
  if (held) return held;
  if (c.derelict) return (g.ship.derelicts ?? []).some((d) => d.id === c.derelict && d.beaten?.prizeOffer) ? "She has struck to us, and we know what she is" : "She's adrift, and we know what she is";
  if ((g.ship.busy?.tasks ?? []).some((k) => k.shipScan?.id === c.id)) return "We're scanning her now";
  if ((g.ship.scanned ?? []).some((x) => x.id === c.id && x.inside)) return "The sensors have shown all they can of her";
  return km > VERY_LONG_KM ? `Beyond sensor range: within ${kmText(VERY_LONG_KM)} of her` : null;
}

/**
 * A Detailed Scan of a ship (the user's, 17 December 2026), as of a world (Core p67: Routine (6+) Electronics (sensors),
 * INT or EDU, 1D x 10 minutes): another roll to make her out, rolled now and known when it is done. A failure can be
 * tried again, for the time it takes.
 */
export function scanShip(g: GameState, crew: readonly CrewMember[], c: Seen, km: number): GameState | string {
  const why = shipScanBlock(g, c, km);
  if (why) return why;
  const { who, dms } = sightDMs(c, g, crew, ["INT", "EDU"]), known = identified(c, km, g, crew), her = known ? `the ${c.name}` : "an unidentified ship";
  const x = check(`Detailed scan of ${her} (${who})`, 6, dms, "Detailed scans"), inside = x.effect >= INSIDE_EFFECT, sh = shipWithin(c, g);
  const found = [`${classOf(c, sh)}, ${c.tons.toLocaleString()} t`, gunsOf(sh, true) || "no weapons", ...(inside ? [`cargo ${cargoText(sh)}`, `${peopleText(sh)} aboard`] : [])].join("; ");
  return quickened(addTask(g, { kind: "scan", label: `Scanning ${her}`, hours: (spanD(1) * 10) / 60, onTheWay: true, hud: true,
    ...(x.success ? { shipScan: { id: c.id, inside } } : {}), log: `${logDate(g)} ${describeCheck(x)}: ${x.success ? `${known ? "" : `she's the ${c.name}. `}${found}` : "nothing more to be made of her"}.` }));
}

/** The kinds of sensor every ship has, for what others make of us. */
const ANY_SHIP = sensorKinds("basic", false);
/** How well we show at a range, as a DM to work out who we are (house rule, on the Sensor Target table); none if nothing shows. */
const SIGHT_DM: Readonly<Record<Detail, number | null>> = { None: null, Minimal: -2, Limited: 0, Full: 2 };

/** A ship that saw what we did: what she is called, the ship herself, and how far off. */
export interface Witness { name: string; ship: CombatShip; band: Band }

/** How good a look a ship gets of us at a range, as a DM: +2 made out in full, 0 in part, −2 little but a hull; null if nothing shows. */
export const sightDM = (band: Band): number | null =>
  SIGHT_DM[ANY_SHIP.map((k) => detailOf(k, BAND_NAME[band])).reduce((a, b) => (RANK[b] > RANK[a] ? b : a))];

/** A witness's DMs to work out who we are: her sensor operator, her suite, her TL over ours, the range, and our stealth. Null if nothing of us shows. */
export function witnessDMs(ours: CombatShip, w: Witness): DM[] | null {
  const range = sightDM(w.band);
  return range === null ? null : [{ label: "Electronics", dm: w.ship.crew.sensors.dm }, { label: "sensor suite", dm: w.ship.sensorDM }, sensorsHit(w.ship),
    { label: "her TL over ours", dm: Math.max(0, w.ship.tl - ours.tl) }, { label: `${BAND_NAME[w.band]} range`, dm: range }, { label: "our stealth", dm: ours.stealthDM ?? 0 }];
}

/** The best placed of those looking at us to work out who we are, and her DMs; undefined if nothing of us shows to any. */
export function bestPlaced<W extends Witness>(ours: CombatShip, saw: readonly W[]): { w: W; dms: DM[]; dm: number } | undefined {
  return saw.flatMap((w) => { const dms = witnessDMs(ours, w); return dms ? [{ w, dms, dm: totalDM(dms) }] : []; }).sort((a, b) => b.dm - a.dm)[0];
}
/** Whether a ship gets through our jamming, by both totals: she needs 8+, and to beat us. */
export const beatsJam = (hers: number, ours: number): boolean => hers >= 8 && hers > ours;

/** A ship's hand at the radio: Electronics (comms), or her sensor operator's. */
export const radioOf = (s: CombatShip): Hand => s.crew.comms ?? s.crew.sensors;

/**
 * Our DMs to jam them (our sensor operator their sensors; `by` our radio hand, their call for help): an electronic
 * warfare check like any other in a fight (High Guard p74), in this round of it. A countermeasures suite adds its DM+4
 * (a military one's +6) to all jamming, whatever the sensor suite's (High Guard p54).
 */
export const jammingDMs = (ours: CombatShip, round = Infinity, by: Hand = ours.crew.sensors): DM[] =>
  // The hand's skill and characteristic apart (combat/ships.ts handWorking), as the other checks show them.
  [...handWorking(by, `Electronics (${by === ours.crew.sensors ? "sensors" : "comms"})`), { label: "sensor suite", dm: ours.sensorDM }, sensorsHit(ours), ewDM(ours, round), ...counterDM(ours)].filter((d, i) => i < 3 || d.dm);

/**
 * Whether anyone looking on as we ran dark works out who we are (the user's, 17 December 2026: switching the transponder
 * off isn't enough by itself). The best placed of them needs 8+ on Electronics (sensors), and to beat our sensor
 * operator's jamming. With what to say of it. (The ship we attack rolls as the fight begins: combat/distress.ts.)
 */
export function recognised(ours: CombatShip, saw: readonly Witness[], random: () => number): { named: boolean; text: string } | null {
  const best = bestPlaced(ours, saw);
  if (!best) return null;
  const d = diceFrom(random), a = d.roll(2), b = d.roll(2), jam = totalDM(jammingDMs(ours));
  const hers = a + best.dm, named = beatsJam(hers, b + jam);
  return { named, text: `the ${best.w.name}, looking on, ${named ? "worked out who we were" : "couldn't tell who we were"} (2D ${a} DM${signed(best.dm)} = ${hers}; she needed 8+ and over our jamming, 2D ${b} DM${signed(jam)} = ${b + jam})` };
}

/**
 * The transponder switched off, to run dark, or back on. Back on, the ships that struck to us near enough to read it
 * (`near`: pursuit.ts struckNear) know who robbed them, unless their crews were paid or frightened into silence: each
 * attack goes on the Warning (law.ts nameAttack; playtest, 18 December 2026: it named nobody).
 */
export function switchTransponder(g: GameState, u?: Universe, near: readonly Derelict[] = []): GameState {
  const dark = !g.ship.dark, lines: string[] = [];
  let next: GameState = { ...g, ship: { ...g.ship, dark } };
  if (!dark && u) for (const d of near) {
    if (d.fight === undefined || g.ship.hushed?.includes(findContactId(d.id))) continue;
    const r = nameAttack(next, u, d.fight, d.name);
    next = r.g; lines.push(...r.lines);
  }
  return { ...next, ship: { ...next.ship, log: loggedInOrder(next, dark ? "Transponder off: running dark." : "Transponder back on.", ...lines) } };
}
