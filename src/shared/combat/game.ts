/**
 * A fight in the game: started, played and kept in the game state (ship.combat),
 * so it carries on after a reload and both windows see it.
 *
 * - Pirates start it: a pirate encounter (encounters.ts), or the trap behind a
 *   false distress call.
 * - The game's clock is held while it lasts (any fast-forward stopped), and each
 *   round moves it on six minutes; when the fight is stood down it runs again.
 * - Its outcome is applied when it is stood down (closeCombat): the hull points
 *   lost, critical hits as faults, fuel and cargo lost, and if the pirates won,
 *   the cargo their hold will take and the cash aboard (not the account).
 */
import { findContactId, missionShipOf } from "../contactid";
import { anA, andList, possessive, cr, plural, cap } from "../text";
import { ourShip } from "./ourship";
import { type GameState, type ShipState } from "../game";
import { marqueNow, voidMarque, powers, paidForSunk, PRIZE_SHARE, type PrizeOffer } from "../marque";
import { DESIGNS, SHIP, shipOf } from "../ship";
import { handFor, type CrewMember } from "../crew";
import { hullLost, type Fault, type FaultKind } from "../upkeep";
import { GOODS } from "../trade/tables";
import { act, actions, run, startCombat, outcomeText, boardFightText, playerOpens, cantMove, firepower, theirShips, thrustNow, sheIsBeaten, sheIsDown, weGaveIn, type CombatState, type ShipKind, roundMinutes } from "./engine";
import { wardShip, standsOff, navyWard } from "../escort";
import { foeOf, HEAVY_TEMPER, inDanger, companyOf, PACK_SHIPS, STRIKE_BOAT, type Foe, type FoeId, type PirateDanger } from "./foes";
import { contactShip, mindOf, contactShipOf } from "./targets";
import { callForHelp, callOurselves } from "./distress";
import { wingOf, foeShipName, pirateShip, strengthOf, craftShip, crewedShip, shipCalled, type CombatShip } from "./ships";
import { BAND_KM, type Band, BAND_NAME } from "../distance";
import { goneWith, jumpedOut, shipName, type ContactKind } from "../traffic";
import { dayOf } from "../calendar";
import { freshName, metBefore, raidersOf, remembered, returning } from "./raiders";
import { beatenFind, wreckFind, withFind, type Derelict, type PendingEvent } from "../encounters";
import { fillHold } from "../trade/market";
import { piracyCourt, warningCourt, SEARCH, STOWED_DM } from "../trade/contraband";
import { attackId, honoursLetters, lawNow, noQuarter, powerName, withLaw, nameYieldDM, violenceOf, LAW_TIERS } from "../law";
import { inspection } from "./inspect";
import { hashByChar, mulberry32, shuffled, diceFrom, twoDice } from "../seeded";
import { tenths, type Lot, tonsOf } from "../trade/cargo";
import { shaken } from "../trade/dangers";
import { withHud } from "../hudlines";
import { setPaused, passTime } from "../gameclock";
import { logDate, logged } from "../shiplog";
import { addTask } from "../tasks";
import { spanD } from "../rules";
import { stopFastForward } from "../fastforward";
import { booked } from "../books";

/** A fight's own dice, from where and when it began. */
function seedOf(g: GameState, extra = 0): number {
  return hashByChar(`${g.at}|${g.date}|${g.hour.toFixed(3)}|${extra}`);
}

export interface PirateStart {
  /** The range the hail comes at; else Medium, or (two times in five) Long. */
  range?: Band;
  /** How it began, for the log. */
  cause?: string;
  /** Whether the ship could jump out (a plot ready, clear of the jump shadows, the fuel for it): the caller knows the map. */
  canJump?: boolean;
  /** The fuel that jump would take (tons): what the hits cost must leave enough. */
  jumpFuel?: number;
  /** The pirates caught the ship unawares (the trap behind a false distress call): we can take no actions in the first round (Core p165). */
  surprise?: boolean;
  /** Who they are (foes.ts): pirates if not said. */
  foe?: FoeId;
  /** Goods (D66) aboard that are contraband here: what a patrol's search finds. */
  illegal?: number[];
  /** Whose law it is here (the world, and its Law Level): an arrest goes before its court. */
  law?: CombatState["law"];
  /** Ships for the foe other than its usual ones (law.ts lawShips: heavier ones sent after us), and a temper of their own. */
  ships?: readonly { name: string; weight: number }[];
  temper?: import("./foes").Temper;
  /** Their own words, in place of their kind's usual hail; "" for none (engine.ts startCombat). */
  hail?: string;
  /** The game hour they came (day x 24 + hour), if a fast-forward may have run past it (fastforward.ts stopFastForward). */
  atH?: number;
  /** The name she goes by already, for one we know of (a pirate rival over a find). */
  called?: string;
  /** The very ships, as they are, in place of any rolled: hunters alongside who have found us out. */
  these?: { pirate: CombatShip; wing: CombatShip[] };
  /** Test combat: a group whatever the dice and the budget say (ships.ts wingOf), or none at all. */
  group?: "force" | "none";
  /** How dangerous the pirates are here (corsair.ts pirateDanger), or 2 for a base's own in strength. */
  danger?: PirateDanger;
  /** Met by chance: they size us up first, and may leave us alone (sizedUp). */
  wary?: boolean;
  /** Told what we carry (tipoff.ts): a group as near this strength (strengthOf) as can be got together. */
  want?: number;
  /** Sent after the ship in our charge: it's her they go for. */
  orders?: boolean;
  /** The Gremlin may come in place of the rest, if we are near her match (foes.ts STRIKE_BOAT). */
  strike?: boolean;
  /** A Navy ship near the fight that joins us (fights.ts allyNear: the friendly transponder), and the line that says so. */
  ally?: { ship: CombatShip; line: string };
}

/** What a group comes to, for sizing it against us. */
const strengthOfAll = (ships: readonly CombatShip[]) => ships.reduce((t, x) => t + strengthOf(x), 0);

/** What pirates have to beat: our strength, and a ship's in our charge or the Navy's escort. */
export function defenceOf(g: GameState, crew: readonly CrewMember[]): number {
  // Asked every tick in port (tipoff.ts): worked out once for the ship as she stands.
  const kept = defences.get(g.ship);
  if (kept?.crew === crew) return kept.n;
  const beside = wardShip(g) ?? navyWard(g)?.ship, n = strengthOfAll([ourShip(g, crew), ...(beside ? [beside] : [])]);
  defences.set(g.ship, { crew, n });
  return n;
}
const defences = new WeakMap<GameState["ship"], { crew: readonly CrewMember[]; n: number }>();

/** A Gremlin (foes.ts STRIKE_BOAT), whoever flies her. */
const striker1 = (foe: Foe, r: () => number): CombatShip => pirateShip(r, { ...inDanger(foe, 1), ships: [{ name: STRIKE_BOAT.name, weight: 1 }] });
/** One come for us, if we are near her match and the dice say so; once one is beaten here, there is no other. */
function strikeBoat(g: GameState, foe: Foe, ours: number, r: () => number): CombatShip | null {
  if ((g.ship.raiders ?? []).some((x) => x.type === STRIKE_BOAT.name && x.at === g.at && x.fate !== "at large")) return null;
  const pirate = striker1(foe, r);
  return strengthOf(pirate) <= STRIKE_BOAT.match * ours && r() < STRIKE_BOAT.chance ? pirate : null;
}

/** A corsair base's ships are at most this many times our strength, all together (the user's, 30 December 2026), as pirates met by chance are. */
export const BASE_MOST = 1.5;
/**
 * The ships of the corsair base in this system: at least two where we are a match for two, the same whenever it is asked until some of them are beaten,
 * we are stronger or weaker, or others move in. So a raid can say what will come, and that is what comes (basedefence.ts). `danger`: 2 for a base with a flagship.
 */
export function baseShips(g: GameState, crew: readonly CrewMember[], danger: PirateDanger): { pirate: CombatShip; wing: CombatShip[] } {
  const base = (g.ship.corsairs ?? []).find((c) => c.at === g.at), beaten = (g.ship.raiders ?? []).filter((x) => x.at === g.at && x.fate !== "at large").length;
  const ours = defenceOf(g, crew), foe = foeOf("pirates"), r = mulberry32(hashByChar(`${g.at}|${base?.seed ?? ""}|${base?.back ?? ""}|${beaten}|ships`)), most = BASE_MOST * ours, total = (x: { pirate: CombatShip; wing: CombatShip[] }) => strengthOfAll([x.pirate, ...x.wing]);
  // The strongest of a couple of dozen that keeps within it; or for a ship too weak for any, the weakest alone.
  let best: { pirate: CombatShip; wing: CombatShip[] } | null = null, least: CombatShip | null = null;
  for (let i = 0; i < 24; i++) {
    const pirate = pirateShip(r, inDanger(foe, danger)), x = { pirate, wing: wingOf(r, companyOf(foe, danger), pirate, ours, true) };
    if (!least || strengthOf(pirate) < strengthOf(least)) least = pirate;
    if (total(x) <= most) { best = x; break; }
    if (strengthOf(pirate) <= most) best ??= { pirate, wing: [] };
  }
  const met = best ?? { pirate: least!, wing: [] }, boat = strikeBoat(g, foe, ours, r);
  if (!boat) return met;
  const wing: CombatShip[] = [];
  for (const x of met.wing) if (strengthOfAll([boat, ...wing, x]) <= most) wing.push(x);
  return { pirate: boat, wing };
}
/** Those ships in words, and how they stand to us: "a Corsair and a Far Trader, about 1.4 times our strength". */
export function baseShipsText(g: GameState, crew: readonly CrewMember[], danger: PirateDanger): string {
  const { pirate, wing } = baseShips(g, crew, danger), all = [pirate, ...wing], n = new Map<string, number>(), x = strengthOfAll(all) / Math.max(1, defenceOf(g, crew));
  for (const s of all) n.set(s.type, (n.get(s.type) ?? 0) + 1);
  return `${andList([...n].map(([t, k]) => (k === 1 ? anA(t) : `${k} ${t}s`)))}, ${x < 0.4 ? "far weaker than we are" : x < 0.8 ? "weaker than we are" : x < 1.15 ? "about as strong as we are" : `about ${tenths(x)} times our strength`}`;
}

/** One time in this many, pirates too weak for a ship they met come for her in strength. */
const IN_STRENGTH = 4;

/**
 * Pirates met by chance size us up (the user's, 17 December 2026: most won't attack a strong ship, and those that do are a
 * pack or a heavy ship). A ship more than twice the strength of all of them is left alone; but one time in
 * IN_STRENGTH they come for her in strength, a match for her but not more than three times her strength: half the time a
 * pack of three or four (`pack`), else a heavy ship and consorts. `come` rolls a group at a danger. Null: they shadow us
 * and leave. `strike`: the Gremlin alone in place of those in strength, or null when it isn't to be her.
 */
function sizedUp<G extends { pirate: CombatShip; wing: CombatShip[] }>(ours: number, first: G, r: () => number, come: (danger: PirateDanger, force: boolean) => G, pack: (ships: number) => G, strike: () => G | null): G | null {
  const total = (x: G) => strengthOfAll([x.pirate, ...x.wing]);
  if (2 * total(first) >= ours) return first;
  if (r() >= 1 / IN_STRENGTH) return null;
  const her = strike();
  if (her) return her;
  const match = (tries: number, roll: (i: number) => G) => { for (let i = 0; i < tries; i++) { const x = roll(i), t = total(x); if (2 * t >= ours && t <= 3 * ours) return x; } return null; };
  return (r() < 0.5 ? match(12, (i) => pack(3 + (i % 2))) : null) ?? match(24, (i) => come(i < 4 ? 1 : 2, true));
}

/** Pirates attack: the fight begins with their hail. The game's clock is held while it lasts. Met by chance (`wary`), they may think better of it: no fight, and a line in the log. */
export function startPirates(g: GameState, crew: readonly CrewMember[], extra = 0, how: PirateStart = {}): GameState {
  if (g.ship.combat) return g;
  const seed = seedOf(g, extra);
  const rnd = mulberry32(seed);
  const player = ourShip(g, crew);
  const kind = foeOf(how.foe), space = kind.space ?? how.law?.space;
  const foe = { ...kind, space, ...(how.ships ? { ships: how.ships } : {}), ...(how.temper ? { temper: how.temper } : {}) };
  // Pirates (raiders.ts): one that got away may be back, under her own name; else no ship is given a name met before.
  // Rolled apart from the fight's own dice, so the fight goes as it would have.
  const isPirates = foe.id === "pirates", pr = mulberry32(seed ^ 0x6a09e667);
  const taken = new Set((g.ship.raiders ?? []).map((x) => x.name));
  // The ship in our charge (escort.ts): in the fight with us, and they size up the pair of us. With none, the Navy's
  // escort or a Navy ship nearby fights beside us (honours.ts, the user's, 18 December 2026): one ship beside us at most.
  const fights = isPirates || foe.id === "raiders", charge = fights ? wardShip(g) : undefined, navy = fights && !charge ? navyWard(g) : undefined;
  const ally = navy ?? (fights && !charge ? how.ally : undefined), ward = charge ?? ally?.ship;
  // They size up the ships flying with us; a Navy ship nearby only comes in once the fight has begun.
  const flying = charge ?? navy?.ship, ours = strengthOfAll(flying ? [player, flying] : [player]);
  // The Gremlin (foes.ts STRIKE_BOAT) only comes for a ship near her match, back again or not.
  const strike = () => (how.strike ? strikeBoat(g, foe, ours, pr) : null), striker = () => striker1(foe, pr), nearHers = (x: CombatShip) => strengthOf(x) <= STRIKE_BOAT.match * ours;
  const about = (g.ship.raiders ?? []).filter((x) => x.type !== STRIKE_BOAT.name || nearHers(striker()));
  const back = isPirates ? returning(about, g.at, dayOf(logDate(g)), pr) : null;
  const backDesign = back ? DESIGNS.find((d) => d.name === back.type) : undefined;
  // One of them and those with her (foes.ts group), who are held to a share of our own strength.
  const come = (danger: PirateDanger, force: boolean) => {
    const rolled = pirateShip(rnd, inDanger(foe, danger));
    return { pirate: rolled, wing: how.group === "none" ? [] : wingOf(rnd, companyOf(foe, danger), rolled, ours, force, player.thrust) };
  };
  const pack = (n: number) => { const [pirate, ...wing] = Array.from({ length: n }, () => pirateShip(rnd, { ...inDanger(foe, 1), ships: PACK_SHIPS })); return { pirate: pirate!, wing }; };
  const first = come(how.danger ?? 0, how.group === "force");
  if (back && backDesign) first.pirate = crewedShip(backDesign.text, back.name, foe, pr, true);
  // After a ship in our charge she comes alone, in place of those in strength (at a corsair base she leads its ships: baseShips).
  const boat = how.wary || how.these ? null : strike();
  if (boat) first.pirate = boat;
  // Told of us, they got together as near the strength wanted as there was time for: the nearest of a couple of dozen groups.
  const gathered = (want: number) => {
    const off = (x: { pirate: CombatShip; wing: CombatShip[] }) => Math.abs(Math.log(strengthOfAll([x.pirate, ...x.wing]) / want));
    let best = first;
    for (let i = 0; i < 24; i++) { const x = i % 4 === 3 ? pack(2 + (i % 3)) : come((i % 3) as PirateDanger, i % 2 === 1); if (off(x) < off(best)) best = x; }
    return best;
  };
  const met = how.these ?? (how.want ? gathered(how.want) : how.wary ? sizedUp(ours, first, pr, come, pack, () => { const pirate = strike(); return pirate && { pirate, wing: [] }; }) : first);
  if (!met) return { ...g, ship: { ...g.ship, log: logged(g, `A ship running without a transponder shadowed us${ward ? ` and the ${ward.name}` : ""} for a while, saw what she was up against, and broke off.`) } };
  const named = (x: CombatShip): CombatShip => {
    if (!isPirates || x.tons < 100 || x.name === back?.name) return x;
    const name = freshName(x.name, taken, pr, space);
    taken.add(name);
    return { ...x, name };
  };
  const pirate = how.called ? { ...met.pirate, name: how.called } : named(met.pirate), wing = met.wing.map(named);
  const range: Band = how.range ?? (rnd() < 0.4 ? "long" : "medium");
  // Jumping out needs a plot ready and the ship clear of the jump shadows.
  const clear = !g.ship.trip && (g.ship.loc.mode === "clear" || g.ship.loc.mode === "space");
  const canJump = how.canJump ?? (clear && !!g.ship.plot && !(g.ship.faults ?? []).some((f) => f.kind === "jdrive"));
  const heldClock = g.ship.pausedAt === undefined;
  // Always named, pirates when none is given (foeOf): an anti-piracy job counts only fights marked as pirates (the
  // user's, 15 December 2026, adventure run 2 Q10: hails, distress-call traps and ambushes went uncounted).
  const combat: CombatState = callOurselves({ ...startCombat({ player, pirate, seed, range, canJump, ...(how.surprise ? { surprise: "pirate" as const } : {}), foe: foe.id, ...(how.hail !== undefined ? { hail: how.hail } : {}), ...(wing.length ? { wing } : {}), ...(ward ? { ward, ...(how.orders ? { orders: true } : {}), ...(ally ? { ally: true } : {}) } : {}) }), ...(how.illegal?.length ? { illegal: how.illegal } : {}), heldClock, ...(how.cause ? { cause: how.cause } : {}),
    ...(how.jumpFuel !== undefined ? { jumpFuel: { need: how.jumpFuel, aboard: g.ship.fuel } } : {}), ...(how.law ? { law: how.law } : {}),
    ...(how.temper ? { temper: how.temper } : {}), ...(foe.take.inspect && how.law?.auth && noQuarter(lawNow(g, how.law.auth)) ? { noQuarter: true as const } : {}) });
  const there = stopFastForward(g, false, how.atH), held = setPaused(there, true);
  const others = wing.length ? `, with ${wing.length === 1 ? `the ${shipCalled(wing[0]!)}` : `${wing.length} more (${wing.map((w) => w.type).join(", ")})`},` : "";
  return { ...held, ship: { ...held.ship, combat, log: logged(there, ...(combat.ourCall ? [combat.ourCall.text] : []), ...(ally ? [ally.line] : []), ...(ward ? [] : standsOff(g)), `${(how.cause ?? foe.label).replace(/^./, (x) => x.toUpperCase())}: the ${shipCalled(pirate)}${others} ${how.hail === "" ? "came at us" : "hailed us"} at ${BAND_NAME[range]} range${how.hail === "" ? ", without a word" : ""}. Red alert.${back && pirate.name === back.name ? ` ${metBefore(back, g.at)}` : ""}`) } };
}

/** Combat training (Sensors): who they are, how it starts, at what range, their ships and their crews. */
export interface Training {
  /** Who they are, and so how they fight (foes.ts). */
  foe: FoeId;
  /** They hail us; they spring a trap (Close, surprised); we call on them to heave to; we open fire without warning. */
  start: "hail" | "trap" | "demand" | "fire";
  range?: Band;
  /** Their ships, chosen by design and number; left out, as they'd come (with their group: foes.ts). */
  ships?: { design: string; count: number }[];
  group?: "force" | "none";
  /** A patrol's or hunters' heavier ships (law.ts LAW_TIERS): 1 to 3. */
  tier?: number;
  /** Their crews' skill, for all of them, in place of the foe's own. */
  skill?: number;
}

/** Ships a merchant is, for training when none are chosen. */
const MERCHANT_SHIPS = [{ name: "Free Trader", weight: 3 }, { name: "Far Trader", weight: 2 }, { name: "Subsidised Merchant", weight: 1 }];

/**
 * Combat training (house rule): a fight, our ship as she is now against whoever is chosen, that touches nothing in
 * the game. The clock is held while it lasts and runs again after; no time passes, and nothing it does (damage,
 * wounds, fuel, ammunition, money, cargo, the law, prizes) is kept. No jumping out of it.
 */
export function startTraining(g: GameState, crew: readonly CrewMember[], t: Training, seed: number): GameState {
  if (g.ship.combat) return g;
  const rnd = mulberry32(seed);
  const player = ourShip(g, crew);
  let foe = foeOf(t.foe);
  if (!foe.ships.length) foe = { ...foe, ships: MERCHANT_SHIPS };
  if (t.tier) foe = { ...foe, ships: LAW_TIERS[t.tier - 1] ?? foe.ships, temper: HEAVY_TEMPER };
  if (t.skill !== undefined) foe = { ...foe, skill: t.skill, better: 0, veterans: 0 };
  const names = new Set<string>(), nameFor = (want?: string) => {
    let n = want || foeShipName(foe, rnd) || shipName(rnd);
    for (let k = 2; names.has(n); k++) n = `${n.replace(/ \d+$/, "")} ${k}`;
    names.add(n);
    return n;
  };
  let ships: CombatShip[] = [];
  if (t.ships?.length) {
    for (const row of t.ships) {
      const d = DESIGNS.find((x) => x.name === row.design);
      if (!d) continue;
      for (let k = 0; k < Math.max(1, Math.min(12, row.count)); k++) {
        const small = d.tons < 100, name = nameFor(small ? `${d.name.split(" ")[0]} ${k + 1}` : undefined);
        ships.push((small ? craftShip(d.text, name, foe, rnd) : null) ?? crewedShip(d.text, name, foe, rnd, false));
      }
    }
    ships = ships.slice(0, 12);
  } else {
    const lead = pirateShip(rnd, foe);
    if (!lead.name) lead.name = nameFor();
    ships = [lead, ...(t.group === "none" ? [] : wingOf(rnd, foe, lead, strengthOf(player), t.group === "force"))];
  }
  const [lead, ...wing] = ships;
  if (!lead) return g;
  const range: Band = t.range ?? (t.start === "trap" ? "close" : "medium");
  const by = t.start === "demand" || t.start === "fire" ? "player" as const : undefined;
  let combat: CombatState = { ...startCombat({ player, pirate: lead, seed, range, canJump: false, foe: t.foe, ...(by ? { by } : {}),
    ...(t.start === "trap" ? { surprise: "pirate" as const } : {}), ...(wing.length ? { wing } : {}) }),
    training: true, heldClock: g.ship.pausedAt === undefined, cause: `Combat training: ${foe.label}`,
    ...(t.foe === "merchant" || t.foe === "patrol" ? { lawful: true } : {}), ...(t.tier ? { temper: foe.temper } : {}) };
  if (!by) callOurselves(combat);
  else combat = playerOpens(combat, by === "player" && t.start === "fire" ? "fire" : "demand", mindOf(combat));
  const held = setPaused(stopFastForward(g), true);
  return { ...held, ship: { ...held.ship, combat } };
}

export interface AttackStart {
  /** As for a pirate attack: whether the ship could jump out, and the fuel that would take. */
  canJump?: boolean;
  jumpFuel?: number;
  /** Whose law it is here (the world, and its Law Level): a patrol's arrest goes before its court. */
  law?: CombatState["law"];
  /** Where she lies from us (radians, east 0, north a quarter turn), for the plot. */
  bearing?: number;
  /** A letter of marque covers it (marque.ts coverOf): whose, and the enemy's. */
  marque?: { issuer: string; enemy: string };
  /** The power whose official gave us the job she is the target of: its own letter of marque isn't voided by it. */
  orderedBy?: string;
  /** A mission's target (missionplay.ts): ships escorting her, by kind; a renowned pirate keeps company (her group). */
  escort?: ContactKind[];
  /** She is a hijack mission's target: boarded by missionplay.ts missionAfterFight, her cargo left aboard her going with her. */
  hijack?: boolean;
  group?: boolean;
  /** She opens fire on us (a rival searcher threatened, missionplay.ts warnOffRival): her fight, so no crime of ours. */
  theyOpen?: boolean;
  /** What she says as she opens fire. */
  hail?: string;
}

/**
 * We pick a fight (combat/targets.ts): a ship out of the traffic, at the range she is, called on to heave to or
 * fired on without warning. The ship behind the contact is rolled from the contact, so it is the same ship each time.
 */
export function startAttack(g: GameState, crew: readonly CrewMember[], contact: { id: string; name: string; kind: ContactKind; danger?: PirateDanger }, range: Band, how: "demand" | "fire", opts: AttackStart = {}): GameState {
  if (g.ship.combat) return g;
  const h = hashByChar(contact.id);
  const seed = seedOf(g, h);
  const found = contactShipOf(contact);
  // She fights under the name she was seen by: a mission's ship, and a pirate, not one off the pirates' own list (the
  // user's, 6 December 2026: Iron Hound on the Sensors became someone else in the fight).
  // Boarded before (a mission's target, still about): what we left aboard her, and an empty safe (the second outlaw run:
  // one ship paid Cr90,000 from her safe twice).
  const left = g.ship.looted?.[contact.id];
  // Fought before and still about, she is as that fight left her, and remembers us (playtest, 17 December 2026: good as new within the hour).
  const was = g.ship.fought?.[contact.id];
  const target = { ...found, ship: { ...found.ship, name: contact.name, ...(left ? { cargo: left, purse: 0 } : {}),
    ...(was ? { hull: was.hull, crits: { ...was.crits }, mounts: found.ship.mounts.map((m) => ({ ...m, state: was.mounts[m.id] ?? m.state })) } : {}) } };
  const player = ourShip(g, crew);
  const clear = !g.ship.trip && (g.ship.loc.mode === "clear" || g.ship.loc.mode === "space");
  const canJump = opts.canJump ?? (clear && !!g.ship.plot && !(g.ship.faults ?? []).some((f) => f.kind === "jdrive"));
  // A lawful ship attacked under a letter of marque that doesn't cover her: the letter is void (marque.ts). Not one that opened fire on us.
  if (target.lawful && !opts.theyOpen && marqueNow(g) && !opts.marque && marqueNow(g)!.issuer !== opts.orderedBy) g = voidMarque(g, `we attacked the ${shipCalled(target.ship)}, which it doesn't cover`);
  // A mission's target with an escort, or a renowned pirate with her group (missions.ts).
  const wr = mulberry32((h ^ 0x5bd1e995) >>> 0);
  // Each with her own kind (engine.ts ShipKind): an escort is the law (a Police Cutter, the Navy's Patrol Corvette), the
  // pirate's group pirates as she is.
  const escorts = (opts.escort ?? []).map((k, i) => contactShip({ name: `${possessive(contact.name)} escort${(opts.escort?.length ?? 0) > 1 ? ` ${i + 1}` : ""}`, kind: k }, wr));
  const group = opts.group ? wingOf(wr, companyOf({ ...foeOf(target.foe), space: opts.law?.space }, contact.danger), target.ship, strengthOf(player), true) : [];
  const wing: CombatShip[] = [...escorts.map((e) => ({ ...e.ship })), ...group];
  const kinds: ShipKind[] = [...escorts.map((e) => ({ foe: e.foe, lawful: e.lawful })), ...group.map(() => ({ foe: target.foe, lawful: target.lawful }))];
  const theirs = !!opts.theyOpen;
  const begun: CombatState = { ...startCombat({ player, pirate: target.ship, seed, range, canJump, foe: target.foe, ...(theirs ? (opts.hail ? { hail: opts.hail } : {}) : { by: "player" as const }), ...(wing.length ? { wing } : {}) }),
    heldClock: g.ship.pausedAt === undefined, contact: contact.id, lawful: theirs ? false : target.lawful, ...(opts.hijack ? { hijack: true } : {}), ...(was?.knew ? { knewUs: true } : {}),
    ...(opts.marque && target.lawful ? { marque: opts.marque } : {}), ...(opts.orderedBy ? { orderedBy: opts.orderedBy } : {}),
    ...(nameYieldDM(g) ? { nameDM: nameYieldDM(g) } : {}),
    cause: theirs ? `The ${shipCalled(target.ship)} opened fire on us` : `${how === "fire" ? "We opened fire on" : "We called on"} the ${shipCalled(target.ship)}`,
    ...(opts.law ? { law: opts.law } : {}), ...(opts.bearing !== undefined ? { bearing: opts.bearing } : {}), ...(opts.jumpFuel !== undefined ? { jumpFuel: { need: opts.jumpFuel, aboard: g.ship.fuel } } : {}) };
  if (begun.wing) begun.wing = begun.wing.map((p, i) => ({ ...p, kind: theirs ? { foe: target.foe, lawful: false } : kinds[i] ?? { foe: target.foe, lawful: target.lawful } }));
  const combat = theirs ? callOurselves(begun) : playerOpens(begun, how, mindOf(begun), target.lawful ? (s) => callForHelp(s, !!g.ship.dark) : undefined);
  const held = setPaused(stopFastForward(g), true);
  const said = theirs ? `The ${shipCalled(target.ship)} opened fire on us at ${BAND_NAME[range]} range. Red alert.` : `${how === "fire" ? "Opened fire on" : "Called on"} the ${shipCalled(target.ship)} at ${BAND_NAME[range]} range${how === "demand" ? " to heave to" : ""}. Red alert.`;
  return passTime({ ...held, ship: { ...held.ship, combat, log: logged(g, ...standsOff(g), ...[...(combat.call?.lines ?? (combat.ourCall ? [combat.ourCall.text] : []))].reverse(), said) } },
    (combat.minutes - begun.minutes) / 60);
}

/**
 * Who outguns whom two to one at this range, before a shot (a rival threatened, missionplay.ts warnOffRival; the
 * user's, 12 December 2026, as the fight's own test, pirates.ts): 1 we outgun her, −1 she outguns us, 0 neither.
 * Her ship as the fight would build it (the same seed from her id).
 */
export function outgunning(g: GameState, crew: readonly CrewMember[], contact: { id: string; name: string; kind: ContactKind; danger?: PirateDanger }, range: Band): -1 | 0 | 1 {
  const her = contactShipOf(contact).ship;
  const us = ourShip(g, crew);
  const a = firepower(us, range), b = firepower(her, range);
  return a > 2 * b ? 1 : b > 2 * a ? -1 : 0;
}

/** The player's choice in the fight (an id from combatActions), the other side's answer, and on until the player is needed; the clock moves on six minutes a round. */
export function combatAct(g: GameState, id: string): GameState {
  const c0 = g.ship.combat;
  if (!c0) return g;
  const c = act(c0, id, mindOf(c0));
  // Training: no time passes.
  if (c0.training) return { ...g, ship: { ...g.ship, combat: c } };
  return passTime({ ...g, ship: { ...g.ship, combat: c } }, (c.minutes - c0.minutes) / 60);
}

export function combatActions(c: CombatState) { return actions(c); }

/** Bring a saved fight up to the player's next choice (after a reload, or a fight saved by an older version). */
export function resumeCombat(c: CombatState): CombatState {
  const s = structuredClone(c);
  return s.step === "hail" ? s : run(s, mindOf(s));
}

// ---- The outcome ----------------------------------------------------------------------

/**
 * A lot with some of it gone: freight's fee goes down with it, as only what's delivered is paid for (playtest: pirates
 * took 11 t of 32, and the delivery paid for all 32); so do the mail's containers and fee (the corners run: 27 t of
 * mail delivered as all six containers).
 */
const lessOf = (l: Lot, tons: number): Lot => {
  const part = l.tons > 0 ? tons / l.tons : 1;
  return { ...l, tons, ...(l.kind === "freight" ? { fee: Math.round(l.fee * part) } : l.kind === "mail" ? { containers: Math.round(l.containers * part), fee: Math.round(l.fee * part) } : {}) } as Lot;
};

/**
 * What the pirates take, most valuable a ton first, as far as their hold goes: trade goods, then freight. Not the
 * spare parts (the user's, 9 December 2026: they are the ship's stores, not cargo; only the rebels take them, foes.ts),
 * the mail, nor goods in hidden compartments they didn't find (`seen`).
 */
function plunder(ship: ShipState, room: number, seen: (l: Lot) => boolean): { ship: ShipState; took: string[] } {
  const took: string[] = [];
  let left = Math.max(0, Math.floor(room));
  const value = (l: Lot) => (l.kind === "goods" ? (GOODS.find((x) => x.d66 === l.d66)?.base ?? 10_000) : l.kind === "freight" ? 8_000 : 0);
  // How much of each lot they take, most valuable first; the hold kept in its own order.
  const taken = new Map<Lot, number>();
  for (const l of [...ship.hold].sort((x, y) => value(y) - value(x))) {
    if (l.kind === "mail" || left <= 0 || !seen(l)) continue;
    const t = tenths(Math.min(l.tons, left));
    left = tenths(left - t);
    taken.set(l, t);
    took.push(`${t} t of ${l.kind === "goods" ? l.name : `freight bound for ${l.toName ?? l.to}`}`);
  }
  const hold = ship.hold.flatMap((l) => { const t = taken.get(l) ?? 0; return t >= l.tons ? [] : t ? [lessOf(l, tenths(l.tons - t))] : [l]; });
  return { ship: { ...ship, hold }, took };
}

/** A fraction of the cargo lost to a hit: off each lot, the hold's contents spoilt or blown out; the mail a container at a time. What went, in words. */
function cargoLoss(ship: ShipState, fraction: number): { ship: ShipState; lost: number; what: string[] } {
  if (fraction <= 0) return { ship, lost: 0, what: [] };
  let lost = 0;
  const what: string[] = [];
  const hold = ship.hold.flatMap((l) => {
    const per = l.kind === "mail" && l.containers > 0 ? l.tons / l.containers : 0, boxes = l.kind === "mail" ? Math.round(l.containers * fraction) : 0;
    const t = per ? tenths(per * boxes) : Math.min(l.tons, Math.round(l.tons * fraction));
    if (!t) return [l];
    lost += t;
    what.push(l.kind === "mail" ? plural(boxes, "mail container") : `${t} t of ${l.kind === "goods" ? l.name : "freight"}${l.mission ? " for a job" : ""}`);
    return t >= l.tons ? [] : [lessOf(l, tenths(l.tons - t))];
  });
  return { ship: { ...ship, hold }, lost: tenths(lost), what };
}

const FAULT_FROM_HIT: Partial<Record<string, FaultKind>> = { mdrive: "mdrive", jdrive: "jdrive", power: "power", weapon: "weapon" };
const BATTLE_TEXT: Record<FaultKind, string> = {
  mdrive: "Battle damage to the manoeuvre drive: Thrust −1, Pilot checks DM−1",
  jdrive: "Battle damage to the jump drive: no jumps until it is repaired",
  weapon: "Battle damage to a turret: DM−1 to attacks with it",
  power: "Battle damage to the power plant: power reduced",
};
/** Thrust points a drive hit of this Severity costs: one for each past the first, all of it from 5 (Core p170). */
const driveFaults = (sev: number) => (sev >= 5 ? SHIP.baseThrust : Math.max(0, sev - 1));

/** The critical hits the ship took (unrepaired or patched: a patch holds only hours), as faults to repair after the fight. */
function faultsFrom(c: CombatState, date: string, had: readonly Fault[]): Fault[] {
  const me = c.ships.player, out: Fault[] = [];
  const hits: Record<string, number> = {};
  for (const [k, v] of [...Object.entries(me.patched ?? {}), ...Object.entries(me.crits)]) hits[k] = Math.max(hits[k] ?? 0, v ?? 0);
  // Only what is new: the damage the ship came in with is already among its faults.
  const before = me.atStart?.crits ?? {};
  for (const [loc, sev] of Object.entries(hits)) {
    const kind = FAULT_FROM_HIT[loc];
    if (!kind || sev <= 0 || loc === "weapon") continue;
    const was = (before as Record<string, number>)[loc] ?? 0;
    const id = (i: number | string) => `${date}-combat-${loc}-${i}-${c.seed % 10000}`;
    if (kind === "mdrive") {
      // A drive hit costs a point of Thrust for each Severity past the first; Severity 1 (handling only) is patched up.
      // Never more of them than she has Thrust to lose, with those she came in with.
      const room = SHIP.baseThrust - had.filter((f) => f.kind === "mdrive").length;
      for (let i = driveFaults(was); i < Math.min(driveFaults(sev), driveFaults(was) + room); i++) out.push({ id: id(i), kind, text: BATTLE_TEXT[kind], since: date, severity: sev });
    } else if (kind === "jdrive") {
      // Disabled is a repair; destroyed (Severity 3+) is a new drive from a shipyard.
      if (sev >= 3 && was < 3) out.push({ id: id("x"), kind, since: date, severity: sev, destroyed: true, replaceCost: me.prices?.jump,
        text: "Jump drive destroyed in battle: no jumps until it is replaced at a shipyard" });
      else if (sev === 2 && was < 2) out.push({ id: id(0), kind, text: BATTLE_TEXT[kind], since: date, severity: sev });
    } else if (sev > was) out.push({ id: id(0), kind, text: `${BATTLE_TEXT[kind]}${kind === "power" ? ` (${["10%", "20%", "50%", "to nothing", "to nothing", "to nothing"][sev - 1]})` : ""}`, since: date, severity: sev });
  }
  // Turrets: damaged or knocked out (or patched under fire, which holds only hours) to repair; destroyed to replace.
  for (const m of me.mounts) {
    const now = m.patchedFrom ?? m.state, was = me.atStart?.mounts[m.label] ?? "ok";
    if (now === "ok" || now === was) continue;
    const gone = now === "destroyed";
    out.push({ id: `${date}-combat-${m.id}-${c.seed % 10000}`, kind: "weapon", since: date, mount: m.label, severity: now === "damaged" ? 1 : 2,
      ...(gone ? { destroyed: true, replaceCost: me.prices?.mounts[m.label] } : {}),
      text: gone ? `${m.label} destroyed in battle: to be replaced at a shipyard` : `${BATTLE_TEXT.weapon.replace("a turret", m.label)}${now === "disabled" ? " (knocked out)" : ""}` });
  }
  return out;
}

/** An outcome as the fight's end treats it: a ship taken by our boarders as one disabled with her crew surrendered. */
export const asDisabled = <T extends string | null>(o: T): T | "pirates disabled" => (o === "taken" ? "pirates disabled" : o);

/** What became of one of a group's ships that left the fight before its end, for the log. */
const FELL: Partial<Record<string, string>> = {
  "pirates destroyed": "was destroyed", "pirates disabled": "was disabled and her crew surrendered", "pirates fled": "broke off",
  yielded: "struck", escaped: "lost us", taken: "was boarded and taken",
};

/** The ship's petty cash, Cr10,000, and Cr1,000 of pocket money for each of those aboard: all a boarder can take. */
export const CASH_FLOAT = 10_000, CASH_A_HEAD = 1_000;
export const cashAboard = (aboard: number) => CASH_FLOAT + CASH_A_HEAD * Math.max(0, aboard);

/**
 * Who a fight we started attacked, for the law (law.ts reportAttack) and the court (attackId): the lawful ships among
 * theirs, "Free Trader Kestrel and the Police Cutter Kestrel's escort"; the one in focus if none was lawful. Or only
 * those of them in `keys` (the ones left to report it).
 */
export function victimOf(c: CombatState, keys?: readonly string[]): string {
  const ships = theirShips(c), lawful = ships.filter((x) => x.kind.lawful);
  return (lawful.length ? lawful : ships.filter((x) => x.key === (c.focus ?? "e0"))).filter((x) => !keys || keys.includes(x.key))
    .map((x) => shipCalled(x.ship)).join(" and the ");
}

/** Apply a finished fight to the ship: damage, faults, losses, and what the pirates took. Returns the new state and the log lines. */
export function applyOutcome(g: GameState, c: CombatState): GameState {
  // A ship our boarders took counts as one disabled whose crew surrendered: looted or a prize, as the foe has it.
  const me = c.ships.player, them = c.ships.pirate, o = asDisabled(c.outcome);
  const lines: string[] = [];
  let hullCost = "";
  let ship: ShipState = { ...g.ship };
  // The hull as it was left, and the critical hits as faults.
  const lostNow = me.hullMax - me.hull, lostBefore = hullLost(g);
  if (lostNow > lostBefore) {
    ship.condition = Math.max(0, me.hull / me.hullMax);
    hullCost = `The fight cost ${plural(lostNow - lostBefore, "hull point")} (${me.hull} of ${me.hullMax} left).`;
    lines.push(hullCost);
  }
  const faults = faultsFrom(c, logDate(g), g.ship.faults ?? []);
  if (faults.length) {
    // A worse hit to the plant or a turret replaces its fault from before (one fault a system, at its Severity now).
    const worse = (old: Fault) => faults.some((f) => f.kind === old.kind && (old.kind === "power" || (old.kind === "weapon" && f.mount === old.mount)));
    ship.faults = [...(ship.faults ?? []).filter((f) => !worse(f)), ...faults];
    lines.push(`Battle damage to repair: ${[...new Set(faults.map((f) => f.kind === "weapon" ? "weapons" : f.kind === "mdrive" ? "manoeuvre drive" : f.kind === "jdrive" ? "jump drive" : "power plant"))].join(", ")}.`);
  }
  if (me.fuelLost > 0) {
    const lost = ship.fuel * Math.min(1, me.fuelLost);
    ship = { ...ship, fuel: ship.fuel - lost, unrefined: Math.max(0, (ship.unrefined ?? 0) * (1 - Math.min(1, me.fuelLost))) };
    if (Math.round(lost)) lines.push(`${Math.round(lost)} t of fuel lost from holed tanks.`);
  }
  if (me.cargoLost > 0) {
    const r = cargoLoss(ship, me.cargoLost);
    ship = r.ship;
    if (r.lost) lines.push(`${r.lost} t of cargo lost to the hits: ${andList(r.what)}.`);
  }
  // What the hits did to dangerous goods (hazards.ts), from the hold as it was.
  if (o !== "destroyed") ship = shaken(ship, g.ship.hold, ...(me.lasered ? ["laser" as const] : []), ...(me.cargoLost > 0 ? ["hold" as const] : []));
  const worst = (l: string) => Math.max((me.crits as Record<string, number>)[l] ?? 0, (me.patched as Record<string, number> | undefined)?.[l] ?? 0);
  const patchedUp = ["sensors", "bridge", "armour", "mdrive", "jdrive", "fuel"].filter((l) => l === "mdrive" || l === "jdrive" ? worst(l) === 1 : l === "fuel" ? worst(l) > 0 && worst(l) < 4 : worst(l) > 0);
  if (patchedUp.length && o !== "destroyed") lines.push(`The crew patched up the ${patchedUp.map((l) => l === "bridge" ? "bridge systems" : l === "mdrive" ? "manoeuvre drive's handling" : l === "jdrive" ? "jump drive" : l === "fuel" ? "fuel leak" : l).join(" and ")} after the fight.`);
  // Everyone wounded, by name, the fight aboard too (the pirate run: "1 aboard hurt" when two were); a fight saved before names were kept: the count.
  const hurt = me.people?.length ? new Set((me.injuries ?? []).map((h) => h.name).filter((n) => !(me.lost ?? []).includes(n))).size : me.hurt;
  if (hurt > 0 && o !== "destroyed") lines.push(`${hurt} aboard hurt in the fight.`);
  // What they take if they won (foes.ts): cargo, supplies, credits; a patrol searches and fines instead.
  const foe = foeOf(c.foe), take = foe.take, they = cap(foe.they);
  // Whoever comes aboard searches for goods in hidden compartments as a port's search does (trade/contraband.ts): one
  // 2D roll for the ship, 8+, DM-4 in a concealed compartment, DM-6 in a fuel tank one (the user's, 7 December 2026).
  // What's in the hold they find. Rolled from the fight's seed, so reloading doesn't roll it again.
  // The law's search, a patrol's in its own space: our renown in that polity is a DM in our favour (honours.ts, the
  // user's, 18 December 2026). A rival power's patrol in another's space owes it nothing.
  const lawsOwn = (take.search || take.arrest) && (!foe.space || foe.space === c.law?.auth?.id);
  const look = diceFrom(mulberry32(c.seed ^ 0x6b1d33c5)).roll(2), renown = lawsOwn ? c.law?.renown ?? 0 : 0;
  const hiddenIn = (l: Lot) => (l.kind === "goods" && l.hidden) || null;
  const seen = (l: Lot) => { const h = hiddenIn(l); return !h || look - renown + STOWED_DM[h] >= SEARCH.target; };
  const rolled = `2D ${look}${renown ? `, our renown DM−${renown}` : ""}`;
  const searched = (lots: readonly Lot[]) => {
    const hid = lots.filter((l) => hiddenIn(l));
    if (!hid.length) return "";
    const found = hid.filter(seen).length;
    return found === hid.length ? `They found the hidden compartments (${rolled}).` : found ? `They found some of what was in the hidden compartments, not all (${rolled}).`
      : `They missed what was stowed in the hidden compartments (${rolled}).`;
  };
  if (weGaveIn(o)) {
    if (take.search) {
      // A patrol's search: contraband seized (Cr1,000 a ton fine); resisting first costs 2D x Cr10,000 more.
      const illegal = ship.hold.filter((l) => l.kind === "goods" && (c.illegal ?? []).includes(l.d66));
      const seized = illegal.filter(seen), looked = searched(illegal);
      const tons = tenths(tonsOf(seized));
      // Rolled from the fight's seed, so reloading a save doesn't roll the fine again.
      const fr = mulberry32(c.seed ^ 0x2f1e5a3d);
      const fine = tons * 1_000 + (o === "complied" ? 0 : (twoDice(fr)) * 10_000);
      ship = { ...ship, hold: ship.hold.filter((l) => !seized.includes(l)), credits: ship.credits - fine, books: booked(ship, "law", -fine) };
      lines.push(tons || fine ? `${they} searched the ship${tons ? `, seized ${tons} t of contraband` : ""}${fine ? ` and fined us ${cr(fine)}` : ""}.` : `${they} searched the ship, found nothing and let us go.`);
      if (looked) lines.push(looked);
    } else if (!take.arrest) {
      const took: string[] = [];
      // A group's holds together: each of theirs still in the fight takes her share.
      const looked = take.cargo ? searched(ship.hold) : "";
      if (take.cargo) { const p = plunder(ship, them.hold + (c.wing ?? []).reduce((t, w) => t + w.ship.hold, 0), seen); ship = p.ship; took.push(...p.took); }
      if (take.spares && (ship.spares ?? 0) > 0) { took.push(`${Math.floor((ship.spares ?? 0) * 10 + 1e-6) / 10} t of spare parts`); ship = { ...ship, spares: 0 }; }
      if (take.fuel && ship.fuel > 0) { const f = Math.round(ship.fuel * take.fuel); took.push(`${f} t of fuel`); ship = { ...ship, fuel: ship.fuel - f, unrefined: Math.min(ship.unrefined ?? 0, ship.fuel - f) }; }
      // The cash aboard, all of it (the user's, 9 December 2026, house rule: the books are silent): the ship's petty cash
      // and the crew's pocket money, never the account, which they can't reach. It used to be a share of the account,
      // up to 24%, and took millions.
      const cash = take.credits ? Math.max(0, Math.min(Math.floor(ship.credits), cashAboard(me.crew.aboard))) : 0;
      if (cash) { took.push(`${cr(cash)} ${foe.id === "terrorists" ? "in cash aboard, in ransom for the hostages" : "in cash aboard"}`); ship = { ...ship, credits: ship.credits - cash, books: booked(ship, "losses", -cash) }; }
      lines.push(`${they} took ${took.join(", ") || "nothing worth having"}.`);
      if (looked) lines.push(looked);
    }
  }
  // Arrested: a patrol that won a fight we started takes the crew before the court (trade/contraband.ts piracyCourt).
  if (weGaveIn(o) && take.arrest && c.law) {
    const fired = firedOn(c);
    // Arrested in a fight we started, or one in which we fired on the law come for us (the user's, 15 December 2026:
    // shooting at the police is an offence, whoever started it): for that. Otherwise for what we are wanted for here (law.ts
    // chargeAt), or what an inspection turns up (combat/inspect.ts).
    const auth = c.law.auth ?? { id: "Im", name: powerName("Im") };
    // A job's own power, in its own space, counts no law for it (fights.ts ownJob): the court tries only what we're wanted for.
    const ours = c.orderedBy !== auth.id && (c.by === "player" || (fired && ofTheLaw(c, { foe: c.foe })));
    const how = foe.id === "patrol" ? "Arrested by the system patrol" : "Arrested by pirate hunters", law = lawNow(g, auth), here = { ...c.law, auth };
    const look = take.inspect && !ours ? inspection(law, c, ship.hold.filter((l) => l.kind === "goods" && l.stolen && seen(l)), c.law.renown ?? 0) : null;
    const charge = look ? (look.found ? { bench: here, warning: look.found } : null) : c.law.charge ?? (law.warning ? { bench: here, warning: law.warning } : null);
    // Found out by hunters who take no prisoners (law.ts noQuarter): they cast off and open fire (fights.ts standDown).
    const doomed = foundOut(c) && noQuarter(law) && !!look?.found;
    if (look) lines.push(look.text);
    // This fight, as the watch lists measure it (fightCircumstance), and proven: we were caught in the act. Its letter of
    // marque counts where the courts honour letters. It is reported once the fight is over (fights.ts).
    if (ours) ship.court = { ...piracyCourt(g, here, `${fired ? "firing on" : "threatening"} the ${victimOf(c)}`, violenceOf(fightCircumstance(c)), how, true, !!c.marque && honoursLetters(auth.id)),
      tried: attackId(logDate(g), victimOf(c), here.where, c.seed) };
    // Only what they saw proves it: goods stowed out of sight that their search missed don't (the pirate run's bug 8).
    else if (charge && !doomed) ship.court = warningCourt(g, charge, how, ship.hold.filter(seen));
    // Taken in under guard once the fight is put away (fights.ts takenIn).
    if (doomed) lines.push("They aren't taking us in: they cast off, and open fire.");
    else if (ship.court) lines.push(`Arrested${ship.loc.mode === "orbit" && ship.loc.body === "main" && !ship.trip ? "" : ", taken in to orbit of the main world,"} and held for ${possessive(ship.court.where)} court.`);
    else if (look) ship = withLaw({ ...g, ship }, auth, { ...law, cleared: true }).ship;
    else lines.push("They had nothing to hold us for, and let us go.");
  }
  // Under a letter of marque, a merchant that yielded (or was crippled) can be taken whole as a prize, or looted: the
  // captain's choice, at Piloting (marque.ts). So can an enemy patrol ship crippled or taken by our boarders (the
  // user's word, 2 December 2026: a warship is a prize too, at the same tenth from the prize court).
  // Left on the sensors where the fight ended, to be dealt with from Sensors alongside her (encounters.ts beatenFind;
  // the user's, 12 December 2026: it was an encounter at Piloting).
  // Still clamped to her (our boarders took her, or hers were thrown back): a kilometre off, not at the range the fight
  // was at before we docked; and targeted, as she is if she was our target (the user's, 13 December 2026: after taking
  // her she was left untargeted at the edge of Short range).
  // The ship we fought is beside us however the fight began: targeted, and we stop there (pursuit.ts placeFinds), not
  // carried on along a course and away from her (the user's playtest, 14 December 2026).
  // The one left to work, whichever of a group she is (playtest, 14 December 2026: a wingman that struck was the prize,
  // and the ship flew on along her course without her): `them` was the only one stopped beside before.
  // One that heaved to and was boarded ("we boarded her") is beside us too, not at the range the fight ended at
  // (playtest, 14 December 2026: "we boarded her", then "alongside, 4,500 km off").
  const kmTo = (w: CombatShip, boarded = false) => {
    // One of a group is where she was when she left the fight, not at the range of whoever was fought last (playtest, 16
    // December 2026: a ship our boarders held was left 36,000 km off).
    const at = (c.fallen ?? []).find((f) => f.ship === w) ?? c;
    return at.docked || boarded ? BAND_KM.adjacent : BAND_KM[at.range ?? c.range];
  };
  const leave = (d: Derelict, w: CombatShip) => { ship = withFind({ ...g, ship }, { ...d, fight: c.seed, aim: true, ...(d.beaten && cantMove(w) ? { crippled: true } : {}) }).ship; };
  // A mission's own ship: still in the traffic, whatever we did to her.
  const missionHers = !!c.contact && !!missionShipOf(c.contact);
  // A job's ship it wants destroyed, not destroyed yet: left on the sensors for that (missionplay.ts sinkBeaten), whether or not she can move.
  const wants = missionHers ? (g.ship.patrons ?? []).find((p) => p.id === missionShipOf(c.contact!)!.job && p.mission.target?.goal !== "pirate" && p.mission.goals?.some((x) => x.id === "destroy" && !x.done)) : undefined;
  // What a beaten ship offers as a prize (marque.ts PrizeOffer): under a letter, or a pirate that surrendered.
  const offerOf = (w: CombatShip, issuer: string, enemy: string): PrizeOffer => ({ name: w.name, type: w.type, ...(w.design ? { design: w.design } : {}), tons: w.tons, value: valueNew(w),
    condition: Math.max(0, w.hull / w.hullMax), cargo: cargoLeft(w), purse: w.purse ?? 0, issuer, enemy, raid: c.seed, ...lostOf(w),
    // No jump drive, or hers destroyed (Severity 3+, Core p170): she can't be sailed to a prize court (year-long
    // pirate run: ships with destroyed drives were sailed two jumps).
    ...(w.jump === 0 || (w.crits.jdrive ?? 0) >= 3 ? { noJump: true } : {}) });
  // The ship to be worked, not always the last of them fought (workedOn).
  const prey = workedOn(c), her = prey.ship, sunk = !!c.scuttled && her === them;
  // Each of a group that struck is there to choose from (there is time for only one of them), not the last of them alone.
  for (const [i, { ship: her, outcome }] of prizesOf(c).entries()) {
    leave(beatenFind(g, { id: `${g.at}|${c.seed}|prize${i ? `|${i}` : ""}`, kind: "salvage", title: `Prize: the ${shipCalled(her)}`,
      text: `The ${her.name} ${outcome === "taken" ? "is held by our boarders" : "has struck to us"} under ${powers(c.marque!.issuer)} letter. Take her whole as a prize (two of the crew sail her to one of ${powers(c.marque!.issuer)} prize courts), or board her and take what our hold will carry.`,
      prizeOffer: offerOf(her, c.marque!.issuer, c.marque!.enemy) }, her, kmTo(her, outcome === "yielded")), her);
    lines.push(`The ${her.name} is ours to take as a prize, or to loot: at Sensors, alongside her.`);
  }
  // A mission's ship spared at the stand-down (spareHer): boarded for what the job wants only.
  if (boardsHer(c) && c.spare) lines.push(`We boarded the ${her.name} for what the job wanted only, and left her cargo and safe aboard${sunk ? "; they went with her" : ""}.`);
  if (boardsHer(c) && !c.spare) {
    const r = boardAndLoot({ ...g, ship }, { name: her.name, type: her.type, design: her.design, cargo: cargoLeft(her), purse: her.purse ?? 0, raid: c.seed, ...lostOf(her) });
    ship = r.ship;
    if (missionHers) ship.looted = { ...ship.looted, [c.contact!]: r.rest };
    lines.push(r.line);
    // She stays alongside: with no drive, for what our hold had no room for (the second outlaw run: she vanished with
    // 187 t); able to fly, to be taken whole if we have the crew for it (marque.ts outlawShare; the user's, 16 December
    // 2026). Not a mission's ship, which is still in the traffic: she goes her way.
    const still = cantMove(her);
    if (sunk) { if (r.rest.length) lines.push("The rest went with her."); }
    else if (!still && foeOf(prey.kind.foe).id === "merchant" && !missionHers) {
      const prize = offerOf({ ...her, cargo: r.rest, cargoLost: 0, purse: 0 }, "", c.law?.auth?.id ?? "");
      leave(beatenFind(g, { id: `${g.at}|${c.seed}|prize`, kind: "salvage", title: `Robbed: the ${shipCalled(her)}`,
        text: `The ${her.name} has struck to us. With no letter of marque no prize court would have her, ${prize.noJump ? "and she can't jump, to be sold at a corsair base" : "but two of the crew can sail her to a corsair base, to be sold there"}.`,
        prizeOffer: { ...prize, outlaw: true, ...(r.rest.length ? {} : { looted: true }) } }, her, kmTo(her, true)), her);
      lines.push(prize.noJump ? `The ${her.name} can't jump, so there's no taking her whole: let her go at Sensors.` : `The ${her.name} is ours to take whole, or to let go: at Sensors, alongside her.`);
    // Emptied too, rather than gone without a word (playtest, 16 December 2026: an X-boat, which has no drive to move her).
    } else if (still && (r.rest.length || !missionHers) && !wants) {
      leave(beatenFind(g, { id: `${g.at}|${c.seed}|prize`, kind: "salvage", title: `Adrift: the ${shipCalled(her)}`,
        text: `The ${her.name} has struck to us, and can't move under her own power. ${r.rest.length ? "What our hold had no room for is still aboard her." : "There's nothing left aboard her to take."}`,
        prizeOffer: { ...offerOf({ ...her, cargo: r.rest, cargoLost: 0, purse: 0 }, "", ""), stranded: true, ...(r.rest.length ? {} : { looted: true }) } }, her, kmTo(her, true)), her);
    // A job's ship: the mission's own line says she goes (missionplay.ts).
    } else if (r.rest.length && !missionHers) lines.push(`The ${her.name} goes on her way with the rest.`);
  }
  if (wants && !sunk && !offered(c) && her.name === wants.mission.target!.name && ["yielded", "pirates disabled"].includes(asDisabled(prey.outcome ?? null) ?? "")) {
    const rest = c.spare ? cargoLeft(her) : ship.looted?.[c.contact!] ?? [], moves = !cantMove(her);
    leave(beatenFind(g, { id: `${g.at}|${c.seed}|prize`, kind: "salvage", title: `${moves ? "Struck" : "Adrift"}: the ${shipCalled(her)}`,
      text: `The ${her.name} has struck to us, and ${moves ? "lies where she is while we are by her" : "can't move under her own power"}. ${wants.who} wants her destroyed. ${rest.length ? (c.spare ? "Her cargo is still aboard her." : "What our hold had no room for is still aboard her.") : "There's nothing left aboard her to take."}`,
      prizeOffer: { ...offerOf({ ...her, cargo: rest, cargoLost: 0, purse: c.spare ? her.purse ?? 0 : 0 }, "", ""), ...(moves ? { wanted: true } : { stranded: true }), ...(rest.length || (c.spare && her.purse) ? {} : { looted: true }) } }, her, kmTo(her, true)), her);
    lines.push(`${wants.who} wants the ${her.name} destroyed: at Sensors, alongside her.`);
  }
  // A group: what became of each of theirs that left the fight before the end, logged before the end itself.
  // A carried craft's name says what she is already ("the Iron Debt's pinnace").
  const called = (w: CombatShip) => `The ${shipCalled(w)}`;
  const fell = (c.fallen ?? []).map((f) => `${called(f.ship)} ${FELL[f.outcome] ?? "left the fight"}.${f.boardFight ? ` ${boardFightText(f.boardFight)}` : ""}`);
  // One boarded, or boarding us, as another of them ended it.
  for (const p of c.wing ?? []) if (p.boardFight) fell.push(`${called(p.ship)}, still there at the end. ${boardFightText(p.boardFight)}`);
  // Beaten ships: a wreck to salvage (encounters.ts wreckFind), or, a pirate disabled and her crew surrendered, a prize.
  // A patrol or merchant disabled is no prize of ours. Of a group's, there's time to work only one, and we pick which at
  // Sensors (encounters.ts pickOne).
  const isPrize = (x: string | null, k: ShipKind) => (x === "pirates disabled" && prizeable(k)) || (x === "yielded" && struckPrize(k));
  const outOf = theirShips(c).filter((b) => b.outcome).map((b) => ({ ship: b.ship, kind: b.kind, held: b.outcome === "taken", o: c.scuttled && b.ship === them ? "pirates destroyed" as const : asDisabled(b.outcome!) }));
  // Nor anything where the rest of them had the better of us, or we jumped or ran away from it.
  const beatenShips = (weGaveIn(o) || o === "jumped" || o === "escaped" ? [] : outOf)
    .filter((b) => b.o === "pirates destroyed" || isPrize(b.o, b.kind)).map((b) => ({ ship: b.ship, prize: isPrize(b.o, b.kind), struck: b.o === "yielded", outlaw: struckPrize(b.kind) }))
    .sort((a, b) => Number(b.prize) - Number(a.prize) || b.ship.tons - a.ship.tons);
  for (const [i, { ship: w, prize, struck, outlaw }] of beatenShips.entries()) {
    const id = `${g.at}|${c.seed}|pirate${i ? `|${i}` : ""}`;
    // A prize: taken as one under a letter is (marque.ts takePrize), a prize crew sailing her to any starport, where
    // her crew are handed over for the bounty and the ship condemned (the user's, 15 December 2026).
    if (prize) leave(beatenFind(g, { id, kind: "salvage", title: `Prize: the ${shipCalled(w)}`,
      prizeOffer: { ...offerOf(w, "", ""), pirates: Math.max(1, w.crew.aboard) },
      text: `The ${w.name} ${struck ? "has struck: her crew have" : "is crippled and her crew have"} surrendered. Take her as a prize (the bounty on each of her crew paid now, and two of ours sail her to any starport, naval base or scout base for ${Math.round(PRIZE_SHARE * 100)}% of her value), or board her and take what she carries.` }, w, kmTo(w, struck)), w);
    else leave(wreckFind(g, id, { ...w, fuel: Math.round(tanksOf(w) * Math.max(0, 1 - w.fuelLost)), hold: Math.floor(w.hold * Math.max(0, 1 - w.cargoLost)) },
      c.marque ? { marque: c.marque.issuer } : { stolen: true, raid: c.seed }, kmTo(w)), w);
    const sunk = prize || !outlaw ? null : paidForSunk(ship, w.name, w.crew.aboard, id);
    if (sunk) { ship = sunk.ship; lines.push(sunk.line); }
    lines.push(prize ? `The ${w.name} is ours to take as a prize: at Sensors, alongside her.` : `What is left of the ${w.name} is ours to salvage: at Sensors, alongside her.`);
  }
  if ((ship.derelicts ?? []).filter((d) => d.fight === c.seed).length > 1) lines.push("There's time to work only one of them: once we start on one, the rest drift away.");
  // A ship of the law's, disabled: no prize of ours without a letter, so say what becomes of her (playtest, 16 December 2026: gone without a word).
  // Each of a group's, not only the last of them (the same run: an escort our boarders had taken).
  if (!c.marque) for (const b of outOf) if ((b.o === "pirates disabled" || b.o === "yielded") && lawShip(b.kind)) lines.push(`The ${b.ship.name} is the law's: with no letter of marque she's no prize of ours, and we ${b.held ? "set her crew loose aboard and leave them" : "leave her and her crew"} for their own side to find.`);
  // The law's own ships beaten are counted once it is known whether the attack named us (fights.ts standDown).
  // A hunter beaten is off the hunt, whoever was in the wrong: her tons come off it (the second outlaw run: 800 t of hunters stayed 800 t).
  let off = outOf.filter((b) => lawShip(b.kind) && b.kind.foe !== "patrol" && sheIsBeaten(b.o)).reduce((t, b) => t + b.ship.tons, 0);
  if (c.law?.auth && off) {
    const auth = c.law.auth, law = lawNow({ ...g, ship }, auth);
    const hunters = (law.hunters ?? []).map((h) => { const t = Math.min(off, h.tons); off -= t; return { ...h, tons: h.tons - t }; }).filter((h) => h.tons > 0);
    if (law.hunters?.length && !hunters.length) lines.push("There is nobody left hunting us.");
    ship = withLaw({ ...g, ship }, auth, { ...law, hunters }).ship;
  }
  // Pirate ships met, and what became of them (raiders.ts): their names never given to another, and those that got away
  // free to come back.
  if (foe.id === "pirates") ship.raiders = remembered(ship.raiders, raidersOf(c, g.at, logDate(g)));
  // A ship we fought is gone from the traffic: run off, taken, or a wreck. A mission's that got away is lost to us for a
  // week only, and then where her route has her (playtest, 17 December 2026: for ever, though Contacts said where she was).
  // So is one that struck, if we jumped away from her or gave in to the rest of them.
  if (c.contact) {
    const hers = theirShips(c).find((x) => x.key === "e0")?.outcome, beaten = c.scuttled || hers === "pirates destroyed" || (sheIsBeaten(hers) && o !== "jumped" && o !== "escaped" && !weGaveIn(o));
    ship.gone = goneWith((ship.gone ?? []).filter((x) => x !== c.contact), missionHers && !beaten ? jumpedOut(c.contact, dayOf(logDate(g))) : c.contact);
    if (ship.target?.id === c.contact) { delete ship.target; delete ship.chase; }
  }
  // A mission's ship, which stays in the traffic: as we left her, and whether she knows who we are.
  const met = missionHers ? theirShips(c).find((x) => x.key === "e0") : undefined;
  if (met && met.outcome !== "pirates destroyed" && !c.scuttled) ship.fought = { ...ship.fought, [c.contact!]: { hull: Math.max(1, met.ship.hull), crits: { ...met.ship.crits },
    mounts: Object.fromEntries(met.ship.mounts.map((m) => [m.id, m.state])), knew: !g.ship.dark || !!c.knewUs || !!c.call?.named } };
  // A crew paid or frightened into silence says nothing of what they see us do after it either (the user's, 17 December 2026).
  if (c.hush?.ok) ship.hushed = [...new Set([...(c.contact ? [c.contact] : []), findContactId(`${g.at}|${c.seed}|prize`), ...(ship.hushed ?? [])])].slice(0, 40);
  // Nor any work under way: the story is over (the pirate run: a jump plot finished, and was logged, after the end).
  if (o === "destroyed") { delete ship.target; delete ship.chase; delete ship.trip; delete ship.busy; }
  if (o === "destroyed") ship.ended = { by: "fight", date: logDate(g), at: g.at, why: foe.id === "pirates" ? `destroyed by pirates (the ${shipCalled(them)})` : `destroyed in a fight with the ${shipCalled(them)}` };
  // Given in, whoever we had taken before that goes back to them (playtest, 29 December 2026: "are our prisoners too" after our surrender).
  const boardText = boardFightText(c.boardFight && weGaveIn(o) ? { ...c.boardFight, held: 0 } : c.boardFight);
  // In a group fight the end is the last ship's doing: named, so it doesn't read as the one that cast off (playtest,
  // 14 December 2026: "had her boarders thrown back" then "fought their way aboard", two ships, neither named).
  const end = o ? outcomeText(c) : "The fight ended.";
  const ended = `${fell.length && end ? `Last, ${end.includes(them.name) ? "" : `the ${shipCalled(them)}: `}${end[0]!.toLowerCase()}${end.slice(1)}` : end}${boardText ? ` ${boardText}` : ""}${c.round ? ` ${plural(c.round, "round")}, ${fightTime(c.minutes + (c.roundTimed ? 0 : c.dogfight?.on ? 0.1 : 6))}.` : ""}`;
  // In the order they happened: the log is newest first, so the last of them goes on top (as patrons.ts and paxevents.ts do).
  ship.log = logged(g, ...[...fell, ended, ...lines].reverse());
  // The hull points lost go on the HUD, in red.
  return hullCost ? withHud({ ...g, ship }, [{ alert: hullCost }]) : { ...g, ship };
}

/** Let aboard by hunters with only a description of us, for them to see who we are. */
export const foundOut = (c: CombatState): boolean => !!foeOf(c.foe).take.inspect && weGaveIn(c.outcome) && c.outcome !== "boarded";

/** A patrol ship or a pirate hunter: the law's own ship. */
const lawShip = (k: ShipKind): boolean => !!foeOf(k.foe).take.arrest;

/** A ship of a kind (engine.ts ShipKind) that is a prize when beaten: a mission target's escort is the law, the target a merchant, and neither is. */
const prizeable = (k: ShipKind) => foeOf(k.foe).id !== "merchant" && !lawShip(k);
/**
 * An outlaw that struck to us (heaved to, and we boarded her) is a prize as much as one crippled: her crew for the bounty
 * and the ship for the prize court (the user's report, 9 December 2026: struck pirates paid nothing). Not the law's
 * hunters, nor a lawful ship we attacked.
 */
const struckPrize = (k: ShipKind) => prizeable(k) && !k.lawful;

/**
 * The ship of theirs there is to board and rob, or to take under a letter: the one we attacked, where she struck or was
 * crippled before her escort was beaten and the last of them is no such prize; else the last one fought.
 */
function workedOn(c: CombatState): ReturnType<typeof theirShips>[number] {
  const all = theirShips(c), last = all.find((x) => x.ship === c.ships.pirate)!, first = all.find((x) => x.key === "e0");
  if (!first || first === last || !c.outcome || weGaveIn(c.outcome) || c.outcome === "jumped" || c.outcome === "escaped" || c.outcome === "destroyed") return last;
  const worth = (x: typeof last) => { const o = asDisabled(x.outcome ?? null); return (x.kind.foe === "merchant" || (!!c.marque && x.kind.foe === "patrol")) && (o === "yielded" || o === "pirates disabled"); };
  return worth(first) && !worth(last) ? first : last;
}

/** Under a letter of marque, the ship in focus that yielded (or a merchant or patrol crippled): a prize to take whole or loot at Sensors. */
const underLetter = (x: ReturnType<typeof theirShips>[number]): boolean => {
  const o = asDisabled(x.outcome ?? null), id = foeOf(x.kind.foe).id;
  return o === "yielded" || (o === "pirates disabled" && (id === "merchant" || id === "patrol"));
};
/** All there are of those, the one to be worked first. Not a hijack's target: the job has her whole (missionplay.ts), and had she been a prize here too, her hold was had twice. */
function prizesOf(c: CombatState): ReturnType<typeof theirShips> {
  const prey = workedOn(c);
  if (!c.marque || !underLetter(prey)) return [];
  return [prey, ...theirShips(c).filter((x) => x.ship !== prey.ship && underLetter(x))].filter((x) => !(c.hijack && x.key === "e0"));
}
const offered = (c: CombatState): boolean => { const { ship } = workedOn(c); return prizesOf(c).some((x) => x.ship === ship); };

/**
 * Whether standing down boards the ship in focus that yielded to us (or a merchant crippled and given up) to take what our
 * hold will carry and her safe. Not one that is a prize to take or loot at Sensors: her cargo and safe were had twice (the
 * user's, 17 December 2026). Nor a hijack's target, taken whole.
 */
const boardsHer = (c: CombatState): boolean => !c.hijack && struckToUs(c);
/** Whether the ship in focus gave in to us with something aboard to take, and is no prize to take or loot at Sensors. */
function struckToUs(c: CombatState): boolean {
  const { ship: them, kind: hers, outcome } = workedOn(c), o = asDisabled(outcome ?? null);
  const toWork = o === "yielded" && !(c.scuttled && them === c.ships.pirate) && struckPrize(hers);
  return !offered(c) && !toWork && (o === "yielded" || (o === "pirates disabled" && foeOf(hers.foe).id === "merchant")) && !!them.cargo;
}

/** A mission's ship boarded at the stand-down: the player may loot her, or take only what the job wants (the user's, 18 December 2026). */
export const canSpare = (c: CombatState): boolean => !c.training && !!c.contact && !!missionShipOf(c.contact) && (boardsHer(c) || (!!c.hijack && workedOn(c).key === "e0" && struckToUs(c)));

/** The choice at the stand-down (canSpare): her cargo and safe left aboard (true), or taken. */
export function spareHer(g: GameState, spare: boolean): GameState {
  const c = g.ship.combat;
  if (!c || !canSpare(c)) return g;
  const { spare: _s, ...rest } = c;
  return { ...g, ship: { ...g.ship, combat: spare ? { ...rest, spare: true } : rest } };
}
/**
 * Whether firing on her is firing on the law, an offence whoever started it: a patrol, or hunters where we are wanted. Hunters
 * with no more than a description have no right to assault us, so it is an offence only if we fired first (the user's, 17
 * December 2026).
 */
export const ofTheLaw = (c: CombatState, k: ShipKind): boolean => lawShip(k) && (!foeOf(k.foe).take.inspect || c.first === "player");
/** How many of the law's own ships this fight destroyed or disabled (one that only struck to us goes home: the user's rule, docs/design.md). */
export const lawLost = (c: CombatState): number =>
  theirShips(c).filter((b) => ofTheLaw(c, b.kind) && sheIsDown(b.outcome)).length;

/** What is left of her cargo after the hits on her hold, to the tenth of a ton where there is so little of it as Radioactives (the second outlaw run: "the cargo is lost", and we took 31 t of it). */
export const cargoLeft = (w: CombatShip): { d66: number; name: string; tons: number }[] =>
  (w.cargo ?? []).map((l) => ({ ...l, tons: l.tons < 2 ? tenths(l.tons * (1 - w.cargoLost)) : Math.floor(l.tons * (1 - w.cargoLost) + 1e-6) })).filter((l) => l.tons > 0);

/**
 * Board a ship that struck to us and take what our hold will carry, the most valuable first, and her safe. Under a
 * letter of marque the goods are its issuer's prize goods, and ours; otherwise they are stolen (trade/stolen.ts).
 */
export function boardAndLoot(g: GameState, them: { name: string; type?: string; design?: string; cargo: readonly { d66: number; name: string; tons: number }[]; purse: number; raid?: number; lost?: number }, marque?: string): { ship: GameState["ship"]; line: string; rest: { d66: number; name: string; tons: number }[]; nothing: boolean } {
  const { hold, took, rest, room } = fillHold(g, them.cargo,
    (l, tons) => ({ kind: "goods", d66: l.d66, name: l.name, tons, paid: 0, from: g.at, bought: logDate(g), ...(marque ? { marque } : { stolen: true, ...(them.raid !== undefined ? { raid: them.raid } : {}) }) }));
  const carried = tonsOf(them.cargo);
  if (them.purse) took.push(`${cr(them.purse)} from her safe`);
  // A tanker's load is fuel, refined aboard her (the Fuel Skimmer's purification plant): pumped across to top up our
  // tanks (the year-long pirate run: looting a tanker took none of it). Her tanks taken as full.
  const hers = them.type && /Tanker|Skimmer/.test(them.design ?? them.type) ? tanksOf({ ...them, type: them.type }) : 0;
  const fuel = Math.max(0, Math.min(hers, Math.floor(SHIP.fuelCapacity - g.ship.fuel)));
  if (fuel) took.push(`${fuel} t of refined fuel pumped from her tanks to ours`);
  const list = andList(took) || "nothing", nothing = !took.length;
  // Her safe is plunder, not a prize court's award (the user's pick 17b, 14 December 2026).
  return { rest, nothing, ship: { ...g.ship, hold, fuel: g.ship.fuel + fuel, credits: g.ship.credits + them.purse, books: booked(g.ship, "plunder", them.purse) },
    line: `We boarded the ${them.name} and took ${list}${carried > room ? `; our hold had room for ${room} t of her ${carried} t` : ""}.${lostText(them.lost)}` };
}

/** How much of a ship's cargo the fight cost her, for what is said of her hold. */
export const lostOf = (w: CombatShip): { lost?: number } => (w.cargo?.length && w.cargoLost > 0 ? { lost: w.cargoLost } : {});
export const lostText = (lost?: number): string => (!lost ? "" : lost >= 1 ? " Her cargo was lost in the fight." : ` ${Math.round(lost * 100)}% of her cargo was lost in the fight.`);

/** What a ship's tanks hold, t, from her design (0 if it isn't known). */
function tanksOf(s: { name: string; type: string; design?: string }): number {
  const entry = DESIGNS.find((d) => d.name === (s.design ?? s.type));
  return entry ? Math.floor(shipOf(entry.text, s.name).fuelCapacity) : 0;
}

/** A ship's value new, from her design (a ship of no known design at Cr100,000 a ton). */
function valueNew(s: CombatShip): number {
  const entry = DESIGNS.find((d) => d.name === (s.design ?? s.type));
  return entry ? Math.round(shipOf(entry.text, s.name).cost * 1_000_000) : s.tons * 100_000;
}

/** Another ship's cargo brought across to ours: 1D hours' work (house rule, 17 December 2026: it took no time at all). */
export const transferring = (g: GameState): GameState => addTask(g, { kind: "transfer", label: "Bringing her cargo across", hours: spanD(1), hud: true });

/** The prize offered, looted instead (marque.ts): her cargo and safe, marked as the issuer's prize goods. */
export function lootPrize(g: GameState): GameState {
  const o = g.ship.event?.prizeOffer;
  if (!o) return g;
  const ev = g.ship.event!, r = boardAndLoot(g, o, o.issuer || undefined);
  // Looted, she is still there to take as a prize, with what's left aboard her (the user's, 15 December 2026: she
  // vanished): back on the sensors alongside us, emptied, her safe with her.
  const left: PendingEvent = { ...ev, prizeOffer: { ...o, cargo: r.rest, purse: 0, ...(r.rest.length ? {} : { looted: true }) } };
  const back = withFind({ ...g, ship: r.ship }, { ...beatenFind(g, left, o, BAND_KM.adjacent), aim: true }).ship;
  const done: GameState = { ...g, ship: { ...back, event: undefined, log: logged({ ...g, ship: back }, r.line) } };
  return r.nothing ? done : transferring(done);
}

/** What paying off the crews of the ships that struck to us costs: Cr2,000 a head. */
export const hushCost = (c: CombatState) => 2_000 * struckTo(c).reduce((t, x) => t + x.ship.crew.aboard, 0);

/** Who talks to a yielded crew: our best at Persuade, with INT or SOC to pay them, STR or SOC to threaten them. */
export const hushHand = (crew: readonly CrewMember[], how: "pay" | "threat") => handFor(crew, "Persuade", how === "pay" ? ["INT", "SOC"] : ["STR", "SOC"]);

/** The lawful ships we attacked that are in our hands (struck, taken, or a merchant crippled and heaved to): the last one fought, or before the end (playtest, 17 December 2026). */
export const struckTo = (c: CombatState): ReturnType<typeof theirShips> => c.training || c.by !== "player" || !c.outcome || c.outcome === "destroyed" || c.outcome === "jumped" || (weGaveIn(c.outcome) && c.outcome !== "complied") ? []
  : theirShips(c).filter((x) => x.kind.lawful && (x.outcome === "yielded" || x.outcome === "taken" || (x.outcome === "pirates disabled" && foeOf(x.kind.foe).id === "merchant")));

/** Whether there is a crew to be silenced. */
export const canHush = (c: CombatState): boolean => struckTo(c).length > 0;

/**
 * "You didn't see us" (house rule; the Drinaxian Companion p77 speaks of intimidation and bribery of this sort): a
 * ship that yielded to us, her crew paid off (DM+2) or threatened, so she doesn't report the attack. Our best at
 * Persuade (INT or SOC to pay, STR or SOC to threaten) against her captain's 2D+1; ours must be higher. Paid only if
 * they agree. Her distress call, and other ships that saw, still count (law.ts).
 */
export function hushCrew(g: GameState, how: "pay" | "threat", crew: readonly CrewMember[]): GameState {
  const c = g.ship.combat;
  if (!c || !canHush(c) || c.hush) return g;
  const cost = how === "pay" ? hushCost(c) : 0;
  if (cost > g.ship.credits) return g;
  const best = hushHand(crew, how) ?? { name: "Nobody", dm: -3 };
  const { d6 } = diceFrom(shuffled(c.seed ^ 0x5bd1e995 ^ (how === "pay" ? 1 : 2)));
  const ours = [d6(), d6()], theirs = [d6(), d6()];
  const us = ours[0]! + ours[1]! + best.dm + (how === "pay" ? 2 : 0), them = theirs[0]! + theirs[1]! + 1, ok = us > them;
  const name = struckTo(c).map((x) => x.ship.name).join(" and the ");
  const text = how === "pay"
    ? ok ? `${best.name} pays the ${possessive(name)} crew ${cr(cost)} to forget they ever saw us (${us} against ${them}): she won't report it.`
      : `${best.name} offers the ${possessive(name)} crew money to keep quiet; her captain won't take it (${us} against ${them}).`
    : ok ? `${best.name} makes it plain what happens to crews who talk (${us} against ${them}): the ${name} won't report it.`
      : `${best.name} threatens the ${possessive(name)} crew; her captain isn't cowed (${us} against ${them}).`;
  const roll = { who: best.name, what: how === "pay" ? "Persuade: pay them off" : "Persuade: threaten them", dice: ours,
    dms: [{ label: "Persuade", dm: best.dm }, ...(how === "pay" ? [{ label: "paying", dm: 2 }] : [])], total: us, target: them, effect: us - them };
  const next: CombatState = { ...c, hush: { how, ok, cost: ok ? cost : 0 }, log: [...c.log, { round: c.round, step: c.step, side: "player", text, roll }] };
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - (ok ? cost : 0), books: booked(g.ship, "law", -(ok ? cost : 0)), combat: next,
    log: logged(g, hushLine(name, how, ok, cost, `${us} against ${them}`, best.name)) } };
}

/** A try at silencing a crew, for the ship's log, whichever way it went (the Navy run: a refused pay-off was only in the fight's log, and it put us on the watch lists). */
function hushLine(name: string, how: "pay" | "threat", ok: boolean, cost: number, vs: string, who: string): string {
  const her = `With the ${name} struck to us, ${who}`;
  return how === "pay" ? ok ? `${her} paid her crew ${cr(cost)} to say nothing of the attack.` : `${her} offered her crew money to say nothing of the attack; her captain wouldn't take it (${vs}).`
    : ok ? `${her} threatened her crew into saying nothing of the attack (${vs}).` : `${her} threatened her crew to keep them quiet; her captain wasn't cowed (${vs}).`;
}

/** Whether we fired on them: a shot, a hit or a missile away, or an attack roll of ours that missed or did no damage. */
export function firedOn(c: CombatState): boolean {
  // The engine marks it (engine.ts fired); a fight saved before that is read from the log, but not its "missile" lines,
  // which our sensors spotting theirs and our point defence write too.
  return !!c.fired || c.log.some((l) => l.side === "player" && (l.fx === "shot" || l.fx === "hit" || (l.fx === "miss" && !!l.roll)));
}

/** How bad so many killed makes it (Companion p70): up to +2. */
export const forTheDead = (n: number): number => Math.min(2, Math.floor((n - 1) / 2));
/**
 * The Circumstance DM (Drinaxian Companion p70) for what this fight did, by the worst-treated of the ships we fought,
 * the lead and any of her group that left it before the end (the user's, 15 December 2026, review 4.1a): destroyed or
 * scuttled +4 (significant casualties), or +2 with her crew let off first, as a ship taken; taken by our boarders +2 ("ship taken", 4.4b); disabled or below half her hull
 * +1 (badly damaged); damaged 0 (some violence); shots that missed −2 (minimal force); none −4 (very polite). The one
 * measure for the watch lists and the courts (law.ts violenceOf).
 */
export function fightCircumstance(c: CombatState): number {
  const fired = firedOn(c);
  // And those killed aboard her on foot, as a job on foot counts them (ground/siteraid.ts).
  const of = (ship: CombatShip, outcome: string | null, scuttled: boolean, empty = false) => Math.max(ship.crew.slain ? forTheDead(ship.crew.slain) : -4,
    outcome === "pirates destroyed" || (scuttled && !empty) ? 4 : scuttled ? 2 : outcome === "taken" ? 2 : outcome === "pirates disabled" || ship.hull < ship.hullMax / 2 ? 1
      : ship.hull < ship.hullMax ? 0 : fired ? -2 : -4);
  return Math.max(of(c.ships.pirate, c.outcome, !!c.scuttled, !!c.crewOff), ...(c.fallen ?? []).map((f) => of(f.ship, f.outcome, false)));
}



/**
 * The time to come alongside a ship that heaved to where the fight ended, to board her: accelerate, turn over and brake
 * at our Thrust (2 x sqrt(d / a)). The year-long pirate run: hailed at Very Long range, up to 50,000 km, and boarded
 * at once.
 */
export function closingHours(c: CombatState): number {
  // The one we board may have struck before the last of them was dealt with, and lies where she did.
  const her = workedOn(c), then = c.fallen?.find((f) => f.key === her.key && f.ship === her.ship), { range = c.range, docked = false } = then ?? c;
  if (her.outcome !== "yielded" || docked || range === "adjacent") return 0;
  const g = thrustNow(c, "player");
  return g > 0 ? (2 * Math.sqrt((BAND_KM[range] * 1000) / (g * 9.81))) / 3600 : 0;
}

/** How long a fight took, for the log: minutes, or minutes and seconds. */
export function fightTime(minutes: number): string {
  const secs = Math.round(minutes * 60), m = Math.floor(secs / 60), sec = secs % 60;
  return sec ? `${m ? `${plural(m, "minute")} ` : ""}${sec} seconds` : `${plural(m, "minute")}`;
}

/** The fight over and stood down: its outcome applied, the fight put away, and the clock running again. */
export function closeCombat(g: GameState): GameState {
  const c = g.ship.combat;
  if (!c) return g;
  // Training: put away, and nothing else; the clock runs again as it was.
  if (c.training) {
    const { combat: _t, ...rest } = g.ship;
    const after: GameState = { ...g, ship: rest };
    return c.heldClock ? setPaused(after, false) : after;
  }
  // A round cut short still took its time: six minutes, or six seconds in a dogfight. One ended at its end has had
  // its time already (engine.ts endRound).
  const applied = passTime(c.outcome ? applyOutcome(g, c) : g, (c.round && !c.roundTimed ? roundMinutes(c) : 0) / 60 + closingHours(c));
  const { combat: _done, ...ship } = applied.ship;
  const after: GameState = { ...applied, ship };
  return c.heldClock ? setPaused(after, false) : after;
}
