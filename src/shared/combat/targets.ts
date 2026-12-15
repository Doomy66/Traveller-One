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
 *   yielded as readily as an unarmed Free Trader), -2 if her drive is the better, -4 if we are unarmed.
 * - A merchant that runs gets away once she has kept the range at Medium or beyond for half an hour (five rounds)
 *   with a drive as good as ours, making for the jump limit or the starport's protection.
 */
import { parse } from "@shipdesign/io/save";
import { DESIGNS, shipOf } from "../ship";
import { GOODS } from "../trade/tables";
import { KIND, kindAt, type ContactKind, type Role } from "../kinds";
import { FOES, type FoeId } from "./foes";
import { crewedShip, foeShipName, pirateShip, shipOfDesign, type CombatShip, type Hand } from "./ships";
import { randomFrom, seedOfId } from "./random";
import { helpers, pirateActions, pointDefence, type CombatState, type PirateMind } from "./engine";
import { PIRATES } from "./pirates";
import { LOCATIONS, type Location } from "./ships";

const { thrustNow, canFire, inRange, bandIndex, sensorReach, check, say } = helpers;
const { lockOn, fixIt, jamIt } = pirateActions;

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
export function kindStats(kind: ContactKind): { tons: number; hold: number; fuel: number; value: number } {
  const entry = designFor(kind);
  try {
    const s = shipOf(entry!.text, entry!.name);
    return { tons: s.tons, hold: Math.floor(s.cargoCapacity), fuel: Math.floor(s.fuelCapacity), value: Math.round(s.cost * 1_000_000) };
  } catch { return { tons: 200, hold: 60, fuel: 40, value: 40_000_000 }; }
}


/** A hold two-fifths to full of one to three goods, from `goods`: a merchant's cargo, or a pirate's plunder. */
function holdOf(hold: number, goods: readonly (typeof GOODS)[number][], r: () => number): NonNullable<CombatShip["cargo"]> {
  let left = Math.round(hold * (0.4 + 0.6 * r()));
  const lots = 1 + Math.floor(r() * 3), cargo: NonNullable<CombatShip["cargo"]> = [];
  for (let i = 0; i < lots && left > 0; i++) {
    const g = goods[Math.floor(r() * goods.length)]!, tons = i === lots - 1 ? left : Math.max(1, Math.round(left * (0.3 + 0.4 * r())));
    const had = cargo.find((x) => x.d66 === g.d66);
    if (had) had.tons += tons; else cargo.push({ d66: g.d66, name: g.name, tons });
    left -= tons;
  }
  return cargo;
}

/** A trader's safe: 2D x Cr5,000 for each 200 tons of her. */
const safeOf = (tons: number, r: () => number) => (Math.floor(r() * 6) + Math.floor(r() * 6) + 2) * 5_000 * Math.max(1, Math.round(tons / 200));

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
    ship.purse = (Math.floor(r() * 6) + 1) * 1_000;
  }
}

/** The ship behind a contact, her crew, and what she carries; who she fights as, and whether attacking her is a crime. */
export function contactShip(c: { name: string; kind: ContactKind; tons?: number; id?: string; mission?: string }, r: () => number): { ship: CombatShip; foe: FoeId; lawful: boolean } {
  const role = roleOf(c.kind);
  if (role === "pirate") {
    // Now and then a ship running dark is the FOO3, a stealth ship (the user's, 12 December 2026). Her own dice, from
    // her id, so every other dark ship proves to be the pirate she always was.
    const foo = c.id && randomFrom(seedOfId(`${c.id}|rare`))() < 0.08 ? DESIGNS.find((d) => d.name === "FOO3") : undefined;
    const ship = foo ? crewedShip(foo.text, foeShipName(FOES.pirates, r), FOES.pirates, r, false) : pirateShip(r, FOES.pirates);
    pirateHold(ship, c.mission, r);
    return { ship, foe: "pirates", lawful: false };
  }
  // Miners come in three sizes, yachts in two, each its own design (kinds.ts).
  const entry = designFor(c.kind, c.tons ?? 0)!;
  const base = shipOfDesign(parse(entry.text)!, c.name, !!KIND[c.kind].mayBeArmed && r() < 1 / 3);
  const foe = FOES[role === "patrol" ? "patrol" : "merchant"];
  const hand = (name: string): Hand => { const skill = foe.skill + (r() < foe.better ? 1 : 0), dm = skill + (r() < 0.4 ? 1 : 0); return { name, dm, skill }; };
  const marines = role === "patrol" ? 4 + Math.floor(r() * 6) : 0;
  const ship: CombatShip = {
    ...base,
    crew: {
      pilot: hand("their pilot"), gunners: base.mounts.map((_, i) => hand(`their gunner${base.mounts.length > 1 ? ` ${i + 1}` : ""}`)),
      sensors: hand("their sensor operator"), engineer: hand("their engineer"), tactics: hand("their captain"), leadership: hand("their captain"),
      aboard: 3 + base.mounts.length + marines + Math.floor(r() * 4), fighters: marines || 1 + Math.floor(r() * 2), marines, boarders: hand(role === "patrol" ? "their marines" : "her crew"),
    },
  };
  if (role === "merchant") {
    // Her cargo: the hold two-fifths to full, of one to three legal goods; and her safe.
    ship.cargo = holdOf(base.hold, GOODS.filter((g) => !g.illegal), r);
    ship.purse = KIND[c.kind].working ? (Math.floor(r() * 6) + 1) * 1_000 : safeOf(base.tons, r);
  }
  return { ship, foe: foe.id, lawful: true };
}

const armed = (sh: CombatShip) => sh.mounts.some((m) => canFire(sh, m) && m.groups.some((g) => !g.sand));
const guns = (sh: CombatShip) => sh.mounts.filter((m) => canFire(sh, m)).reduce((t, m) => t + m.groups.reduce((u, g) => u + (g.sand || g.repulsor ? 0 : g.missile ? 4 * g.count : g.dice * g.count * g.multiple), 0), 0);

/** A merchant captain's DMs to yield: called on to heave to, or her power drained by an ion hit. */
function yieldDMs(s: CombatState): { label: string; dm: number }[] {
  const me = s.ships.player, sh = s.ships.pirate;
  const ourGuns = guns(me), theirs = guns(sh), band = bandIndex(s.range);
  return [
    { label: "she's unarmed, we're not", dm: ourGuns > 0 && theirs === 0 ? 2 : 0 },
    { label: band <= bandIndex("short") ? "within Short range" : band >= bandIndex("long") ? "Long range or more" : "range", dm: band <= bandIndex("short") ? 2 : band >= bandIndex("long") ? -2 : 0 },
    { label: "we outgun her two to one", dm: theirs > 0 && ourGuns >= 2 * theirs ? 1 : 0 },
    { label: "she outguns us two to one", dm: ourGuns > 0 && theirs >= 2 * ourGuns ? -2 : 0 },
    { label: sh.tons >= 4 * me.tons ? "she's four times our size" : "she's twice our size", dm: sh.tons >= 4 * me.tons ? -2 : sh.tons >= 2 * me.tons ? -1 : 0 },
    { label: "her drive is the better", dm: thrustNow(s, "pirate") > thrustNow(s, "player") ? -2 : 0 },
    { label: "we're unarmed", dm: ourGuns === 0 ? -4 : 0 },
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

/** How a merchant fights: she runs, shoots back if she can, and yields when hurt, crippled or caught. */
export const MERCHANT: PirateMind = {
  manoeuvre(s) {
    // Trying: whether her call gets out is her Comms against our jamming, told when the fight ends (playtest: "calling
    // for help", then "no distress call got out").
    run(s, "She lights her drive and runs, trying to call for help on every channel.");
    const thrust = thrustNow(s, "pirate");
    if (s.dogfight?.on) { s.turns.pirate.intent = { move: "open", keep: 0, aid: false }; return; }
    s.turns.pirate.intent = { move: "open", keep: bandIndex(s.range) <= bandIndex("long") && thrust >= 2 ? 1 : 0, aid: false };
  },

  attack(s) {
    const sh = s.ships.pirate, { used, sanded } = s.turns.pirate;
    for (const [i, m] of sh.mounts.entries()) {
      if (used.includes(m.id) || sanded.includes(m.id) || !canFire(sh, m) || !sh.crew.gunners[i]) continue;
      if (m.fixed && s.dogfight?.on && !s.dogfight.winner) continue;
      for (const [k, g] of m.groups.entries()) {
        if (g.sand) continue;
        if (g.missile) { if (m.missiles > 0 && !helpers.warheadIn(m).antiTorpedo) return { mount: m.id, group: k, called: null, launch: true }; continue; }
        if (inRange(g, s.range) && !helpers.cantFire(s, "pirate", m, g) && !g.bombard) return { mount: m.id, group: k, called: null };
      }
    }
    return null;
  },

  actions(s) {
    const sh = s.ships.pirate;
    const incoming = s.salvos.find((v) => v.from === "player" && v.seen && !v.jammed && (v.foe ?? s.focus) === s.focus);
    if (incoming) jamIt(s, incoming.id);
    else if (!s.locks.pirate && armed(sh) && bandIndex(s.range) <= sensorReach(sh)) lockOn(s);
    const worst = (LOCATIONS.filter((l) => l !== "hull" && l !== "cargo" && l !== "fuel" && l !== "crew" && l !== "weapon" && !(l === "jdrive" && (sh.crits[l] ?? 0) >= 3) && (sh.crits[l] ?? 0) > 0) as Location[])
      .sort((a, b) => (sh.crits[b] ?? 0) - (sh.crits[a] ?? 0))[0];
    if (worst) fixIt(s, worst);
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
      const m = thrustNow(s, "pirate"), caught = bandIndex(s.range) <= bandIndex("close") && m < ours && !armed(sh);
      return m === 0 || sh.hull < sh.hullMax * 0.75 || (sh.hull < sh.hullMax && !armed(sh)) || caught;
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
    const r = check(s, "her captain", "Heave to? (8+ yields)", yieldDMs(s), 8);
    if (r.effect! >= 0) { say(s, "pirate", `"Don't shoot. We're cutting our drive." The ${sh.name} heaves to.`, r, "end"); return true; }
    say(s, "pirate", "No answer, then her drive lights: she runs, trying to call for help on every channel.", r, "move");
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
  answer: (s) => {
    const m = mindNow(s);
    if (m.answer) return m.answer(s);
    helpers.say(s, "pirate", FOES[s.foe ?? "pirates"].refuse ?? "They refuse.", undefined, "move");
    return false;
  },
};
export const mindOf = (_s?: CombatState): PirateMind => ENEMY;
