/**
 * Fights we start (docs/design.md, Ship combat: attacking other ships): a ship picked out of the system's
 * traffic at Weapons, called on to heave to or fired on without warning. House rules where the books are silent.
 *
 * - Who she is decides how she fights: merchants and every other civilian craft run, shoot back if armed, and
 *   yield once hurt, crippled or caught; the system's patrol boats and corvettes fight, to disable and arrest
 *   (combat/pirates.ts, with the patrol's temper); a ship running dark with no reason to is a pirate, and fights
 *   as pirates do. Attacking her is lawful; attacking anyone else is piracy.
 * - Her ship is the design for her kind of craft (Ship-Design's catalogue); one merchant in three that has an
 *   empty turret carries a laser and sand in it. Her crew are skill 0 or 1 (merchants) or 2 or 3 (patrols).
 * - Called on to heave to, a merchant yields on 2D 8+: DM+2 if she is unarmed and we are armed, +2 within Short
 *   range, -2 at Long or beyond, +1 if we outgun her two to one, -2 if she outguns us two to one, -1 if she is twice
 *   our tonnage or -2 at four times (the user's, 15 December 2026, design question A-Q7d: an 800 t Swan with four mounts
 *   yielded as readily as an unarmed Free Trader), -2 if her drive is the better, -4 if we are unarmed. Only guns that
 *   reach at the range she is at count, ours and hers (the user's, 17 December 2026: a laser drill good at Adjacent had
 *   three merchants strike at up to 5,000 km); missiles reach at any.
 * - A merchant that runs gets away once she has kept the range at Medium or beyond for half an hour (five rounds)
 *   with a drive as good as ours, making for the jump limit or the starport's protection.
 */
import { parse } from "@shipdesign/io/save";
import { DESIGNS, shipOf } from "../ship";
import { GOODS, randomCargo } from "../trade/tables";
import { KIND, kindAt, type ContactKind, type Role } from "../kinds";
import { FOES, inDanger, type FoeId, type PirateDanger } from "./foes";
import { crewedShip, foeShipName, pirateShip, shipOfDesign, marinesOf, type CombatShip, handsOf, theirPosts } from "./ships";
import {
    pointDefence, thrustNow, canFire, firepower, inRange, bandIndex, sensorReach, check, say, lockOn, warheadIn, cantFire,
    type CombatState, type PirateMind, type Side
} from "./engine";
import { PIRATES, chooseQuarry, gunsUp, readyToFire, reactAs, jamIncoming, fixWorst } from "./pirates";
import { isShadow } from "../contactid";
import { mulberry32, hashByChar, dieOf, twoDice } from "../seeded";

export type { Role } from "../kinds";

/**
 * How a kind of craft answers an attack (kinds.ts). A fleet tanker is a naval auxiliary (the user's pick 4b, 14
 * December 2026): she answers as the Navy's, never heaving to when called on, and an attack on her is one on the Navy.
 */
export const roleOf = (kind: ContactKind): Role => KIND[kind].role;

/** The catalogue entry a kind of craft flies at her size (kinds.ts kindAt), else the Free Trader's. */
function designFor(kind: ContactKind, tons = 0): (typeof DESIGNS)[number] | undefined {
  const want = kindAt(kind, tons).design.toLowerCase();
  return DESIGNS.find((d) => d.name.toLowerCase().includes(want)) ?? DESIGNS.find((d) => /free trader/i.test(d.name));
}

/** What a kind of craft is worth new (Cr), by its design: for a mission's salvage award or a ship delivered (missions.ts). */
export function kindValue(kind: ContactKind): number {
  const entry = designFor(kind);
  try { return entry ? Math.round(shipOf(entry.text, entry.name).cost * 1_000_000) : 40_000_000; } catch { return 40_000_000; }
}

/** A kind of craft's hull tonnage, by its design (missions.ts: a lost or target ship's size). */
export function kindTons(kind: ContactKind): number {
  const entry = designFor(kind);
  try { return entry ? shipOf(entry.text, entry.name).tons : 200; } catch { return 200; }
}

/** A kind of craft's tons, hold and tanks (t), and Cr new, by its design (encounters.ts: a derelict's). */
export function kindStats(kind: ContactKind): { tons: number; hold: number; fuel: number; value: number; rooms: number; low: number } {
  const entry = designFor(kind);
  try {
    const s = shipOf(entry!.text, entry!.name);
    return { tons: s.tons, hold: Math.floor(s.cargoCapacity), fuel: Math.floor(s.fuelCapacity), value: Math.round(s.cost * 1_000_000), rooms: s.staterooms, low: s.lowBerths };
  } catch { return { tons: 200, hold: 60, fuel: 40, value: 40_000_000, rooms: 10, low: 0 }; }
}

/** A hold two-fifths to full of one to three goods from `goods` and common ones to fill it: a merchant's cargo, or a pirate's plunder. */
function holdOf(hold: number, goods: readonly (typeof GOODS)[number][], r: () => number): NonNullable<CombatShip["cargo"]> {
  const tons = Math.round(hold * (0.4 + 0.6 * r()));
  return randomCargo(tons, goods, 1 + Math.floor(r() * 3), r);
}

/** A trader's safe: 2D x Cr5,000 for each 200 tons of her. */
const safeOf = (tons: number, r: () => number) => (twoDice(r)) * 5_000 * Math.max(1, Math.round(tons / 200));

/**
 * What a pirate carries (house rule, the user's, 15 December 2026: the books are silent). Bound home, to her base's
 * system or inbound to it there, she has her plunder: a hold two-fifths to full of any goods, illegal ones too, and a
 * safe a merchant's size. Hunting or setting out, an empty hold and 1D x Cr1,000.
 */
function pirateHold(ship: CombatShip, mission: string | undefined, r: () => number): void {
  if (mission && /^(inbound to|outbound for) /.test(mission)) {
    ship.cargo = holdOf(ship.hold, GOODS, r);
    ship.purse = safeOf(ship.tons, r);
  } else {
    ship.cargo = [];
    ship.purse = dieOf(r) * 1_000;
  }
}

/** The dearest goods (Cr a ton) a working craft (a shuttle, a tanker) carries about a port: no merchant's riches (the second outlaw run). */
const WORKING_GOODS = 20_000;

/** The ship behind a contact, her crew (`whose`, in the log), and what she carries; who she fights as, and whether attacking her is a crime. */
export function contactShip(c: { name: string; kind: ContactKind; tons?: number; id?: string; mission?: string; danger?: PirateDanger }, r: () => number, whose: "their" | "her" = "their"): { ship: CombatShip; foe: FoeId; lawful: boolean } {
  const role = roleOf(c.kind);
  if (role === "pirate") {
    // Now and then a ship running dark is the FOO3, a stealth ship (the user's, 12 December 2026). Her own dice, from
    // her id, so every other dark ship proves to be the pirate she always was.
    const foo = c.id && (isShadow(c.id) || mulberry32(hashByChar(`${c.id}|rare`))() < 0.08) ? DESIGNS.find((d) => d.name === "FOO3") : undefined;
    const ship = foo ? crewedShip(foo.text, foeShipName(FOES.pirates, r), FOES.pirates, r, false) : pirateShip(r, inDanger(FOES.pirates, c.danger));
    pirateHold(ship, c.mission, r);
    return { ship, foe: "pirates", lawful: false };
  }
  // Miners come in three sizes, yachts in two, each its own design (kinds.ts).
  const entry = designFor(c.kind, c.tons ?? 0)!;
  // Called by her kind, as the traffic lists her, not by her design (the second outlaw run: a Shuttle listed was a Pinnace in the fight).
  const built = shipOfDesign(parse(entry.text)!, c.name, !!KIND[c.kind].mayBeArmed && r() < 1 / 3), base = { ...built, type: c.kind, design: built.type };
  const foe = FOES[role === "patrol" ? "patrol" : "merchant"];
  const hand = handsOf(foe, r);
  const marines = role !== "patrol" ? 0 : KIND[c.kind].working ? 3 + dieOf(r) : marinesOf(parse(entry.text)!);
  const ship: CombatShip = {
    ...base,
    crew: {
      ...theirPosts(base, hand, whose),
      aboard: 3 + base.mounts.length + marines + Math.floor(r() * 4), fighters: marines || 1 + Math.floor(r() * 2), marines, boarders: hand(role === "patrol" ? `${whose} marines` : "her crew"),
    },
  };
  if (role === "merchant") {
    // Her cargo: the hold two-fifths to full, of one to three legal goods; and her safe.
    ship.cargo = holdOf(base.hold, GOODS.filter((g) => !g.illegal && (!KIND[c.kind].working || g.base <= WORKING_GOODS)), r);
    ship.purse = KIND[c.kind].working ? dieOf(r) * 1_000 : safeOf(base.tons, r);
  }
  return { ship, foe: foe.id, lawful: true };
}

/** The ship behind a contact on the sensors: from her id, so the same ship whoever asks (a fight, the sensors, the view outside). */
export const contactShipOf = (c: Parameters<typeof contactShip>[0] & { id: string }): ReturnType<typeof contactShip> => contactShip(c, mulberry32(hashByChar(c.id)));

/** A merchant captain's DMs to yield: called on to heave to, or her power drained by an ion hit. */
function yieldDMs(s: CombatState): { label: string; dm: number }[] {
  const me = s.ships.player, sh = s.ships.pirate;
  const ourGuns = firepower(me, s.range), theirs = firepower(sh, s.range), band = bandIndex(s.range);
  return [
    { label: firepower(sh) > 0 ? "none of her guns reaches, ours do" : "she's unarmed, we're not", dm: ourGuns > 0 && theirs === 0 ? 2 : 0 },
    { label: band <= bandIndex("short") ? "within Short range" : band >= bandIndex("long") ? "Long range or more" : "range", dm: band <= bandIndex("short") ? 2 : band >= bandIndex("long") ? -2 : 0 },
    { label: "we outgun her two to one", dm: theirs > 0 && ourGuns >= 2 * theirs ? 1 : 0 },
    { label: "she outguns us two to one", dm: ourGuns > 0 && theirs >= 2 * ourGuns ? -2 : 0 },
    { label: sh.tons >= 4 * me.tons ? "she's four times our size" : "she's twice our size", dm: sh.tons >= 4 * me.tons ? -2 : sh.tons >= 2 * me.tons ? -1 : 0 },
    { label: "her drive is the better", dm: thrustNow(s, "pirate") > thrustNow(s, "player") ? -2 : 0 },
    { label: firepower(me) > 0 ? "none of our guns reaches her" : "we're unarmed", dm: ourGuns === 0 ? -4 : 0 },
    // Our name as pirates (law.ts nameYieldDM), carried into the fight from the game.
    ...(s.nameDM ? [{ label: s.nameDM > 0 ? "our name for letting crews go" : "our name for violence", dm: s.nameDM }] : []),
  ];
}

/** A merchant runs from the first shot (or a demand refused): said once. */
function run(s: CombatState, text: string): void {
  if (s.fleeing) return;
  s.fleeing = true;
  say(s, "pirate", text, undefined, "move");
}

/** The next of her guns that can fire at what's in front of her, or null. */
export function anyShot(s: CombatState, side: Side): ReturnType<PirateMind["attack"]> {
  for (const m of readyToFire(s, side)) {
    for (const [k, g] of m.groups.entries()) {
      if (g.sand) continue;
      if (g.missile) { if (m.missiles > 0 && !warheadIn(m).antiTorpedo) return { mount: m.id, group: k, called: null, launch: true }; continue; }
      if (inRange(g, s.range) && !cantFire(s, side, m, g) && !g.bombard) return { mount: m.id, group: k, called: null };
    }
  }
  return null;
}

/**
 * The ship we escort, played by her own crew as our side (the user's, 16 December 2026): she runs from them, keeping a point of
 * Thrust to dodge where they're faster or she has it to spare, and shoots at whoever is after her. She doesn't yield
 * while we are there.
 */
const WARD: NonNullable<PirateMind["ward"]> = {
  manoeuvre(s) {
    const thrust = thrustNow(s, "player");
    // A Navy ship beside us of her own accord (Ward.ally) stands and fights; one in our charge runs.
    s.turns.player.intent = { move: s.fleeing || s.ward?.ally ? "hold" : "open", keep: thrust >= 3 || (thrust === 2 && thrustNow(s, "pirate") > thrust) ? 1 : 0, aid: false };
  },
  attack: (s) => anyShot(s, "player"),
  actions(s) {
    if (!jamIncoming(s, "player") && !s.locks.player && gunsUp(s.ships.player) && bandIndex(s.range) <= sensorReach(s.ships.player)) lockOn(s, "player");
    fixWorst(s, "player");
  },
  react: (s, p) => reactAs(s, p, "player"),
};

/** How a merchant fights: she runs, shoots back if she can, and yields when hurt, crippled or caught. */
export const MERCHANT: PirateMind = {
  manoeuvre(s) {
    run(s, "She lights her drive and runs.");
    const thrust = thrustNow(s, "pirate");
    if (s.dogfight?.on) { s.turns.pirate.intent = { move: "open", keep: 0, aid: false }; return; }
    s.turns.pirate.intent = { move: "open", keep: bandIndex(s.range) <= bandIndex("long") && thrust >= 2 ? 1 : 0, aid: false };
  },

  attack: (s) => anyShot(s, "pirate"),

  actions(s) {
    const sh = s.ships.pirate;
    if (!jamIncoming(s) && !s.locks.pirate && gunsUp(sh) && bandIndex(s.range) <= sensorReach(sh)) lockOn(s);
    fixWorst(s);
  },

  react(s, p) {
    // Point defence if there's a laser free; otherwise as pirates do (sand, evasive action).
    if (p.salvo) {
      const me = s.ships.pirate, turn = s.turns.pirate;
      const pd = me.mounts.find((m, i) => canFire(me, m) && me.crew.gunners[i] && !turn.used.includes(m.id) && !turn.sanded.includes(m.id) && pointDefence(m));
      if (pd) return { how: "pd", mount: pd.id };
    }
    return PIRATES.react(s, p);
  },

  review(s) {
    if (s.outcome) return;
    const sh = s.ships.pirate, mine = thrustNow(s, "pirate"), ours = thrustNow(s, "player");
    const beaten = () => {
      const m = thrustNow(s, "pirate"), caught = bandIndex(s.range) <= bandIndex("close") && m < ours && !gunsUp(sh);
      return m === 0 || sh.hull < sh.hullMax * 0.75 || (sh.hull < sh.hullMax && !gunsUp(sh)) || caught;
    };
    // What she'd yield to with her power back. Dead or dark only from an ion drain, she decides each new ion hit whether
    // to yield or ride it out (the user's, 9 December 2026): the drain passes in a round or so.
    // Her DMs are as with her power back (her guns count): the drain itself is the DM+2.
    const drain = sh.ionDrain;
    sh.ionDrain = 0;
    const really = beaten(), dms = yieldDMs(s);
    sh.ionDrain = drain;
    if (!really && drain && beaten() && (sh.ionHits ?? 0) > (sh.ionAsked ?? 0)) {
      sh.ionAsked = sh.ionHits;
      const r = check(s, "her captain", "Yield? (8+)", [...dms, { label: "her power drained", dm: 2 }], 8);
      if (r.effect! >= 0) { say(s, "pirate", `Her power gone, the ${sh.name} signals that she yields.`, r, "end"); s.outcome = "yielded"; return; }
      say(s, "pirate", `The ${sh.name} rides out the ion surge, waiting for her power to come back.`, r, "move");
    }
    if (really) {
      say(s, "pirate", `The ${sh.name} cuts her drive and signals that she yields.`, undefined, "end");
      s.outcome = "yielded";
      return;
    }
    if (!s.dogfight?.on && bandIndex(s.range) >= bandIndex("medium") && s.minutes - s.moved >= 30 && mine >= ours) {
      say(s, "pirate", `The ${sh.name} keeps her lead and gets clear, making for safety.`, undefined, "end");
      s.outcome = "pirates fled";
    }
  },

  answer(s) {
    const sh = s.ships.pirate;
    // An X-boat: she can neither run nor fight (playtest, 17 December 2026: "she runs", and lay "crippled" without a shot).
    if (sh.thrust === 0 && !sh.mounts.some((m) => canFire(sh, m))) { say(s, "pirate", `With no drive to run on and no guns, the ${sh.name} signals that she yields.`, undefined, "end"); return true; }
    const r = check(s, "her captain", "Heave to? (8+ yields)", yieldDMs(s), 8);
    if (r.effect! >= 0) { say(s, "pirate", `"Don't shoot. We're cutting our drive." The ${sh.name} heaves to.`, r, "end"); return true; }
    say(s, "pirate", "No answer, then her drive lights: she runs.", r, "move");
    s.fleeing = true;
    return false;
  },
};

/** The mind of the ship of theirs in focus: a merchant's, or the pirates' (pirates, hostiles and patrols, each with their temper). */
const mindNow = (s: CombatState): PirateMind => (s.foe === "merchant" ? MERCHANT : PIRATES);

/**
 * The mind for a fight: each of their ships by her own kind (engine.ts ShipKind), as she comes into focus, so a
 * mission target runs as a merchant while her escort fights as the law. A ship with no answer to a demand refuses it.
 */
const ENEMY: PirateMind = {
  manoeuvre: (s) => mindNow(s).manoeuvre(s),
  attack: (s) => mindNow(s).attack(s),
  actions: (s) => mindNow(s).actions(s),
  react: (s, p) => mindNow(s).react(s, p),
  review: (s) => mindNow(s).review(s),
  choose: chooseQuarry,
  ward: WARD,
  answer: (s) => {
    const m = mindNow(s);
    if (m.answer) return m.answer(s);
    say(s, "pirate", FOES[s.foe ?? "pirates"].refuse ?? "They refuse.", undefined, "move");
    return false;
  },
};
export const mindOf = (_s?: CombatState): PirateMind => ENEMY;
