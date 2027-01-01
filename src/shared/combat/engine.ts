/**
 * Ship combat, turn by turn (docs/combat-research.md; Core Rulebook 2022
 * pp164-177, High Guard 2022). Plain state and plain functions: the Weapons
 * station shows it and the player's choices drive it (act), the pirates
 * play their side (combat/pirates.ts), and every roll is logged with its DMs.
 *
 * - A fight opens with the pirates' hail: comply (they loot, no shots), run, or fight.
 * - Each round is six minutes and three steps (Core p164): Manoeuvre, Attack,
 *   Actions, the ships acting in Initiative order (2D + Pilot + Thrust, and the
 *   captain's Tactics at the start, Leadership during it). The player's part of
 *   a step ends with Done.
 * - Manoeuvre: close, open or hold, keeping Thrust back for evasive action, or
 *   a point for aiding the gunners. Both ships' Thrust is netted and banked
 *   against the band's cost to move (closing adds, a chase is the difference).
 * - Attack: each mount fires once: 2D + Gunner (turret) + DEX, 8+, with the
 *   book's DMs. The target may react (Core p171): evasive action (DM − its
 *   pilot's skill for each Thrust point spent), sand against lasers, or point
 *   defence against missiles. Damage is the dice (+1 a die per extra weapon of
 *   the kind) + Effect − armour (less AP), ×3 for barbettes. Effect 6+ that does
 *   damage is a critical hit (Severity = Effect − 5), as is every further 10%
 *   of hull lost (Severity 1). Called shots at Short or closer, DM−2, choose
 *   where a critical hit lands.
 * - Missiles: a salvo flies by the launch band (Medium or closer: at once;
 *   Long 1 round, Very Long 4, Distant 10), +1 a missile and the Smart DM, one
 *   missile's damage less armour × Effect (at most the missiles left).
 * - Actions: sensor lock (+2 to attacks), breaking the enemy's lock,
 *   electronic warfare against a salvo, a repair to one critical hit, the
 *   captain's Leadership, overloading the drive, reloading a rack, jumping.
 * - It ends when one side is destroyed or disabled, the pirates break off out
 *   of sensor range, the player escapes (out of range, or by jump), surrenders,
 *   or loses a boarding (the Core Rulebook's quick rule, p175).
 * - Several ships on their side (a group, or fighters launched: foes.ts): each has its own range to us, Initiative,
 *   sensor locks, dogfight and boarding, and acts in its own place in the order. The engine fights one of them at a
 *   time (the one "in focus", in ships.pirate and the fields beside it); the others wait in `wing`, swapped in to act,
 *   and the player's target is swapped in for the player's part. Our ship acts once a round for all of them: one
 *   manoeuvre (against them all), each mount firing once, at whichever is targeted. A ship of theirs out of it
 *   (destroyed, disabled, fled, struck, lost) leaves the fight; it ends when the last does. Dogfights only when every
 *   one of them is within Close (house rule: six-second rounds for some and six-minute for others can't be run).
 * - A ship we escort (`ward`, below): hers are every field of ours a fight has, and her own range, locks and boarding with
 *   each of theirs. She stands in ours' place (inWard) for whatever she does and whatever is done to her, so the same
 *   rules play both. Her crew play her (combat/targets.ts WARD); each of theirs is after one of us (`quarry`) each round.
 */
import { signed, andList, cap, possessive, plural } from "../text";
import { foeOf, outcomeWords, type FoeId } from "./foes";
import { LOCATIONS, LOCATION_NAME, computerRuns, counterDM, ewDM, powerDead, sensorsHit, type CombatShip, type Hand, type Location, type Mount, type WeaponGroup } from "./ships";
import { BAND_NAME, type Band, BANDS } from "../distance";
import { afterHit, physDown, type Hit } from "../injury";
import type { Foot } from "../ground/boarding";
import { chainDM } from "../skills";
import { ourDice } from "../rolling";
import { flightRounds, warheadOf, type Warhead } from "./ordnance";

export type Side = "player" | "pirate";
export type Step = "hail" | "manoeuvre" | "dogfight" | "attack" | "actions" | "over";
export const STEP_NAME: Readonly<Record<Step, string>> = { hail: "Hail", manoeuvre: "Manoeuvre", dogfight: "Dogfight", attack: "Attack", actions: "Actions", over: "Over" };

export interface Roll {
  who: string;
  what: string;
  dice: number[];
  dms: { label: string; dm: number }[];
  total: number;
  target?: number;
  effect?: number;
}

/**
 * What is seen of a line of the log: fire (a beam unless it was missiles, and a burst where it struck, bigger for the
 * damage), a critical hit and where, missiles shot down short of the ship, a ship breaking up.
 */
export type Show = { what: "fire"; beam?: true; struck?: true; dmg?: number } | { what: "crit"; at: Location } | { what: "down" } | { what: "wreck" };

export interface LogLine {
  round: number;
  step: Step;
  side: Side | "both";
  /** Which of their ships it concerns (a group: its key), for the plot and the log. */
  foe?: string;
  text: string;
  roll?: Roll;
  /** For the range plot's animations. */
  fx?: "shot" | "hit" | "miss" | "missile" | "crit" | "move" | "sand" | "pd" | "dock" | "end";
  /** What of it is seen outside the bridge (bridge/pirate.ts). */
  show?: Show;
  /** Done by or to the ship we escort, where our side is said. */
  ward?: true;
}

export interface Salvo {
  id: string;
  from: Side;
  missiles: number;
  roundsLeft: number;
  /** Launched at Distant: DM−2 when it strikes. */
  far: boolean;
  tl: number;
  /** The target's crew know it is coming (a Routine (6+) sensor check at launch, Average (8+) each round after): only then can they fight it (Core pp172-173). */
  seen: boolean;
  /** The round it was launched: everything a ship launches at one target in a round is one salvo (Core p172). */
  round?: number;
  /** What it is (ordnance.ts): standard missiles if not said. */
  warhead?: string;
  /** Rounds it has flown: missiles thin out by half every five (High Guard p37); torpedoes and long range missiles don't. */
  flown?: number;
  /** An electronic warfare action has been made against it: only one may be (High Guard p75). */
  jammed?: boolean;
  /** Which of their ships it is from, or aimed at (a group's key); the one in focus if not said. */
  foe?: string;
}

export interface Intent { move: "close" | "open" | "hold"; keep: number; aid: boolean; /** In a dogfight, the side means to clamp on if it wins the round ("gunners": our gunners go across with the marines). */ board?: boolean | "gunners" }

/**
 * A boarding action under way (Core p175): rounds until it is settled, the DM the fighting so far gives (the attackers'
 * view: above 0 theirs, below 0 the defenders'), who is boarding (the pirates if not said), and whether a breaching
 * tube got them in (DM+1, High Guard).
 */
export interface Boarding {
  rounds: number; dm: number; by?: Side; tube?: boolean;
  /** We drew them aboard (lure): our people are where we want them before they come. */
  ready?: true;
  /**
   * Ours who went across, by name (fights saved before it have none: the marines, or the fighters, as then). With
   * marines aboard, the marines, and the gunners who can fight if the captain sent them too; with none, everyone who
   * can fight (the user's, 5 December 2026).
   */
  party?: string[];
  /** The duties as they stood when the party went: given back to those who return (a party with no marines). */
  duties?: Partial<Record<"pilot" | "tactics" | "leadership" | "sensors" | "engineer" | "boarders", Hand>>;
  /**
   * The table's roll, made as the fight aboard begins (the user's, 8 December 2026: the same dice and DMs as at the
   * end, so each round's line can lean towards how it ends). Fights saved before it roll at the end, as then.
   */
  roll?: { a: Roll; d: Roll };
  /** Rounds in this stretch of the fight, and the compartment reached when it began. */
  of?: number; from?: number;
  /** The compartment the fighting has reached (boardingPlaces), for the strip on the fight panel. */
  at?: number;
  /** Wounds to ours still to come in this stretch: dealt as the rounds go, the rest when it's settled. */
  wounds?: number;
  /** The last round's line, so the next is another. */
  said?: number;
  /** The round this stretch began, whose own line gives the rounds to go. */
  since?: number;
  /** Being fought out on foot in place of the table (ground/boarding.ts): the fight as it stands. */
  foot?: Foot;
}

/** What a side has done this round. */
export interface Turn {
  intent: Intent;
  /** Thrust points still kept for evasive action this round. */
  evade: number;
  /** The aid-gunners task chain DM for this round's attacks. */
  aidDM: number;
  /** Fire Control spent this round: its DM goes to the first attack (Core p161). */
  fcUsed?: boolean;
  /**
   * Fire Control's automated attacks this round (Core p161): the computer fires an unmanned turret for each point
   * of its level, and what is left of it can still be a DM to an attack (Fire Control/2: two automated attacks, or
   * DM+2, or one automated attack and DM+1). The mounts it mans this round.
   */
  fcSpent?: number;
  auto?: string[];
  /** Mounts that have fired, launched, reloaded or been used for point defence this round. */
  used: string[];
  /**
   * Mounts whose sandcasters have been used this round. A turret holding different weapons uses only one type
   * a round (Core p169), so a turret that has cast sand can't fire its laser or missiles, and one that has fired
   * can't cast sand. Sand itself may be cast again and again, a canister each time.
   */
  sanded: string[];
  sensors: boolean;
  engineer: boolean;
  captain: boolean;
  /** Screens angled this round (High Guard p41: once a round); point defence batteries' Intercept left this round. */
  screened?: boolean;
  pdPool?: number;
  /** Tried to break a tractor beam this round. */
  pulled?: boolean;
  /** Tried to come alongside and board this round. */
  boarded?: boolean;
}

export type Outcome =
  | "complied" | "surrendered" | "boarded" | "destroyed" | "escaped" | "jumped"
  | "pirates fled" | "pirates disabled" | "pirates destroyed"
  /** A fight we started (combat/targets.ts): the other ship heaved to for us; we called it off. */
  | "yielded" | "called off"
  /** Our boarders took one of theirs (Core p175). */
  | "taken";

/**
 * What an outcome means, asked by the same names everywhere (the review of 17 December 2026: the lists were spelt out
 * in some twenty places). A caller that wants one fewer says so beside it.
 */
export const weGaveIn = (o?: Outcome | null): boolean => o === "complied" || o === "surrendered" || o === "boarded";
/** One of theirs beaten by force: destroyed, crippled, or boarded and taken. */
export const sheIsDown = (o?: Outcome | null): boolean => o === "pirates destroyed" || o === "pirates disabled" || o === "taken";
/** One of theirs beaten: down, or she struck to us. */
export const sheIsBeaten = (o?: Outcome | null): boolean => sheIsDown(o) || o === "yielded";

export const OUTCOME_TEXT: Readonly<Record<Outcome, string>> = {
  complied: "The ship heaved to and let the pirates take what they wanted.",
  surrendered: "The ship surrendered; the pirates docked and took what they wanted.",
  boarded: "The pirates fought their way aboard and took what they wanted.",
  destroyed: "The ship was destroyed.",
  escaped: "The ship got clear, beyond the pirates' sensors.",
  jumped: "The ship jumped out.",
  "pirates fled": "The pirates broke off and ran.",
  "pirates disabled": "The pirate ship was disabled, and her crew surrendered.",
  "pirates destroyed": "The pirate ship was destroyed.",
  yielded: "The pirate ship heaved to; we boarded her.",
  "called off": "We broke off the attack.",
  taken: "Our boarders stormed the pirate ship and took her; her crew surrendered.",
};

/** An outcome as said for who the other ship was (pirates, a patrol, rebels...). */
export function outcomeText(s: CombatState): string {
  const foe = foeOf(s.foe);
  if (s.outcome === "complied" && foe.complied) return foe.complied;
  const own = s.outcome ? foe.outcomes?.[s.outcome] : undefined;
  const after = s.scuttled ? s.crewOff ? " Then we let her crew off in her boats, and destroyed her." : " Then we destroyed her where she lay." : s.outcome === "pirates fled" && s.ward?.fate === "taken" ? ` They have the ${s.ward.ship.name}.` : "";
  if (own) return own.replace(/\{ship\}/g, s.ships.pirate.name) + after;
  return s.outcome ? outcomeWords(OUTCOME_TEXT[s.outcome], foe) + after : "";
}

/** What stands between one of theirs and a ship of ours (`between` in WHOSE): with us, the fight's own fields; with the ship we escort, kept for each of theirs (Ward.meets). */
export type Meet = Pick<CombatState, Between>;

/**
 * A ship we escort, in the fight beside us (the user's, 16 December 2026). `fate`: out of it, and how: destroyed, taken
 * by theirs, clear of them all, or left behind when we got away.
 */
export interface Ward {
  ship: CombatShip;
  turn: Turn; initiative: number; rally: number; overload: CombatState["overload"]["player"]; ew?: number; repairs: Record<string, number>;
  /** Missiles on their way to her, and hers on theirs. */
  salvos: Salvo[];
  /** Her own range and the rest with each of theirs, by key. */
  meets: Record<string, Meet>;
  fate?: "destroyed" | "taken" | "clear" | "left";
  /** A Navy ship fighting beside us of her own accord, not in our charge (escort.ts navyWard, fights.ts allyNear): she stands and fights. */
  ally?: true;
}

/** An attack waiting on the player's reaction: what is coming and what they could do. */
export interface Pending {
  from: Side;
  mount?: string;
  group?: number;
  salvo?: string;
  called?: Location | null;
}

export interface CombatState {
  /** Whether the fight paused the game's clock (and so starts it again when it's over), and how it began. */
  heldClock?: boolean;
  /** Combat training (combat/game.ts startTraining): a simulation; nothing in it touches the game. */
  training?: boolean;
  /** Our name as pirates, as a merchant we call on to heave to weighs it (law.ts nameYieldDM). */
  nameDM?: number;
  /** A fight we started that a letter of marque covers (marque.ts coverOf): whose letter, and the enemy's. */
  marque?: { issuer: string; enemy: string };
  /** The power whose official gave us the job she is the target of (combat/game.ts startAttack): in its own space it counts no law (fights.ts). */
  orderedBy?: string;
  /** The side that caught the other unawares: the other can take no actions in the first round (Core p165). */
  surprise?: Side;
  /** Who the other ship is (foes.ts): pirates if not said. */
  foe?: FoeId;
  /** A temper of their own, other than the foe's usual (heavier law ships sent after us: law.ts lawShips). */
  temper?: import("./foes").Temper;
  /** Goods (D66) in the hold that are contraband where the fight began: what a patrol's search seizes. */
  illegal?: number[];
  /** A fight we started, on a ship out of the traffic (combat/targets.ts): which contact, and whether she was a lawful ship (not a pirate). */
  by?: "player";
  contact?: string;
  lawful?: boolean;
  /** Where the other ship lies from ours (radians, east 0, north a quarter turn): a contact's bearing, for the plot. */
  bearing?: number;
  /** Whose law it was broken under, if a patrol makes an arrest: the world (hex, name), its Law Level and its authority (law.ts), and what we are wanted for there, if we are (law.ts chargeAt). */
  law?: { at: string; where: string; level: number; /** The space it is, by the map's code, for its ships' names (shipnames.ts). */ space?: string; auth?: import("../law").Authority; charge?: import("../law").Charge;
    /** Our renown in its polity (honours.ts renownAt): a DM in our favour on the law's search after the fight. */
    renown?: number };
  /**
   * A dogfight (Core pp173-174): within Close or Adjacent, six-second rounds of opposed Pilot checks instead of
   * the three steps. Who won the last round, and by how much (carried into the next round's check).
   */
  dogfight?: { on: boolean; winner: Side | null; margin: number };
  cause?: string;
  seed: number;
  rolls: number;
  round: number;
  step: Step;
  /** Who is acting in this step (index into order): "player", or one of their ships by its key. */
  order: string[];
  /**
   * Their ships (docs/design.md, fleets). The one in focus (in ships.pirate and the fields that are hers alone: WHOSE,
   * below) and its key ("e0" the first); the others with their own fields, waiting; the player's target; and those out
   * of the fight, and how.
   */
  focus?: string;
  wing?: Pair[];
  target?: string;
  fallen?: { key: string; ship: CombatShip; outcome: Outcome; kind?: ShipKind; boardFight?: CombatState["boardFight"]; /** How far off she was then, and whether docked to us. */ range?: Band; docked?: boolean }[];
  /**
   * The contact fought (`contact`) is a hijack mission's target (missionplay.ts): boarded there, not here, so what's
   * left aboard goes with her. (Saves from before kept her name: a string, true all the same.)
   */
  hijack?: boolean;
  /** We fired or launched at them (combat/game.ts firedOn: shots fired, for the law). */
  fired?: boolean;
  /** Who fired or launched first: in the wrong, where neither side is the law (combat/game.ts ofTheLaw). */
  first?: Side;
  acting: number;
  initiative: Record<Side, number>;
  /** Leadership's Effect, for next round's Initiative. */
  rally: Record<Side, number>;
  range: Band;
  bank: number;
  ships: Record<Side, CombatShip>;
  turns: Record<Side, Turn>;
  /** A side has a sensor lock on the other. */
  locks: Record<Side, boolean>;
  salvos: Salvo[];
  /** Salvos already dealt with in this Attack step. */
  struck: string[];
  pending: Pending | null;
  log: LogLine[];
  /** Pirates breaking off; the player surrendered. */
  fleeing: boolean;
  surrendered: boolean;
  /** The two ships docked (the pirates clamped on, or we did), and a boarding fight under way. */
  docked: boolean;
  /**
   * Our drive cut to draw those after our goods alongside, our people waiting for their boarders (the user's, 28 December 2026):
   * "on" while they believe it, and no Thrust of ours; "off" once it is over or they never did. Once a fight.
   */
  lure?: "on" | "off";
  boarding: Boarding | null;
  /**
   * The boarding fight with her as it last stood (the user's, 13 December 2026: say who led it and how many fought on each side):
   * whose boarding it was, who led ours (across, or holding our ship), and how many each side had.
   */
  boardFight?: { by: Side; lead: string; ours: number; theirs: number; /** Her crew in all, those who can't fight too. */ aboard?: number;
    /** Her boarders aboard us who gave themselves up when their ship went out of the fight (dropFocused): our prisoners. */ gaveUp?: number;
    /** Those taken in earlier boardings between the two of us: our prisoners still. */ held?: number;
    /** Fought out on foot, and in how many of its six-second rounds. */ foot?: number };
  /** Repairs under way: a side's location, and its cumulative DM (Core p172). */
  repairs: Record<string, number>;
  /** Thrust from overloading the drive: this round's, the next round's (gained in this round's Actions step), and the repeat penalty. */
  overload: Record<Side, { thrust: number; next?: number; tries: number }>;
  /** Fuel a jump out would take, and what was aboard when the fight began (less what the hits cost, it must cover the jump). */
  jumpFuel?: { need: number; aboard: number };
  /** The ship can jump: clear of the 100-diameter limit, with a plot and a working drive. */
  canJump: boolean;
  /** Game minutes the fight has taken (six a round). */
  minutes: number;
  /**
   * The round in hand has had its time counted (endRound), and the next not begun: a fight that ends there (pirates
   * gone off the scopes, a boarding settled) took no part of another round (game.ts closeCombat; review, 15 December 2026).
   */
  roundTimed?: boolean;
  /** A tractor beam (a repulsor bay, High Guard p34): the side holding the other, and with which mount. */
  tractor?: { by: Side; mount: string };
  /** The round a side last used electronic warfare (antiradiation torpedoes home on it): theirs, the ship that used it. */
  ew?: Partial<Record<Side, number>>;
  /** The round a jumpbreaker missile hit us: DM-8 to a jump this round or next (High Guard p37). */
  jumpbreaker?: number;
  /** She has met us before and knows who we are, transponder or not (game.ts startAttack). */
  knewUs?: boolean;
  /** Holding fire, how often they have called on us to heave to, and the round of the last; and the round of their warning shot (pirates.ts). */
  calls?: { n: number; round: number };
  warned?: number;
  /** A ship that yielded to us, her crew paid off or threatened into silence (combat/game.ts hushCrew): whether it worked, and what it cost. */
  hush?: { how: "pay" | "threat"; ok: boolean; cost: number };
  /**
   * A mission's ship that struck to us, and the player chose at the stand-down to take only what the job wants, leaving
   * her cargo and safe (game.ts spareHer; the user's, 18 December 2026).
   */
  spare?: true;
  /** Hunters with only a description, sent by a power that takes no prisoners (law.ts noQuarter): a ship that fits is fired on, not arrested (game.ts foundOut). */
  noQuarter?: true;
  /** The call for help of the ship we attacked (distress.ts): whether it got out, whether she knew who we were, what she made of us running dark, and the rolls in words, for the ship's log. */
  call?: { out: boolean; named: boolean; sighting?: string; lines: string[] };
  /** Our own call for help when they came for us (distress.ts callOurselves): whether it got out, and what was said of it. */
  ourCall?: { out: boolean; text: string };
  /**
   * A mission's target that struck to us, then destroyed where she lay because the mission wants her destroyed
   * (missionplay.ts scuttleHer; the user's, 8 December 2026). Her outcome stays "yielded" (she was boarded and looted);
   * for the law and the mission she was destroyed.
   */
  scuttled?: boolean;
  /** Her crew were let off in her boats first (the user's, 30 December 2026): nobody killed by it, and they can tell of it. */
  crewOff?: true;
  /** The ship we escort, in the fight with us. */
  ward?: Ward;
  /** She is standing in our place just now (inWard): `ships.player` and the rest of ours are hers. */
  forWard?: true;
  /** One of theirs is after the ship we escort this round, not us (PirateMind.choose). */
  quarry?: "ward";
  /** One of theirs has lost us past Distant, while she's after the ship we escort. */
  away?: boolean;
  /** What each of ours did to one of theirs, a round: the bigger threat is whoever hurt her most in the last. */
  hurtBy?: { round: number; us: number; ward: number };
  /** Their captain's Tactics (naval) this round: whether they see who the threat is, or just go for her. */
  plan?: { round: number; smart: boolean; roll: Roll };
  /** They were sent after the ship we escort (a rival power's raiders): they go for her. */
  orders?: true;
  /** A round has ended: the pirates look at how it's going before the next. */
  reviewDue: boolean;
  /** The round the range last changed, or the fight began. */
  moved: number;
  /** Rounds the pirates have been running with the player not chasing: two, and they're gone. */
  unchased: number;
  /** Rounds with neither ship gaining on the other and nobody hit: ten with them running, and they slip away; thirty without, and the fight is over. */
  stale?: number;
  outcome: Outcome | null;
}

/**
 * A ship of theirs' own kind (foes.ts), temper and standing (lawful: a crime to attack): each ship's, swapped in with
 * the focus as her other fields are, so a mission target's escort fights as the law and the target as a merchant
 * (review, 15 December 2026). Absent (a save from before): the fight's, as it was.
 */
export interface ShipKind { foe?: FoeId; temper?: import("./foes").Temper; lawful?: boolean }

const kindNow = (s: CombatState): ShipKind => ({ foe: s.foe, temper: s.temper, lawful: s.lawful });

/** Each of their ships, out of the fight, in focus or waiting, with her own kind and, if out of it, how. */
export function theirShips(s: CombatState): { key: string; ship: CombatShip; kind: ShipKind; outcome?: Outcome }[] {
  const now = kindNow(s);
  return [
    ...(s.fallen ?? []).map((f) => ({ key: f.key, ship: f.ship, kind: f.kind ?? now, outcome: f.outcome })),
    { key: s.focus ?? "e0", ship: s.ships.pirate, kind: now, ...(s.outcome ? { outcome: s.outcome } : {}) },
    ...(s.wing ?? []).map((p) => ({ key: p.key, ship: p.ship, kind: p.kind ?? now })),
  ];
}

/** Whether every ship of theirs still in the fight is of a kind (a merchant: there is no letting her "go", only calling it off). */
const allStill = (s: CombatState, foe: FoeId) => [s.foe, ...(s.wing ?? []).map((p) => (p.kind ? p.kind.foe : s.foe))].every((f) => f === foe);

/** Why there is no giving in to them, for the button: ships of theirs come to destroy us (foes.ts KILL_TEMPER). */
const noSurrender = (s: CombatState): { disabled?: string } =>
  (theirShips(s).some((x) => !x.outcome && x.kind.temper?.kill) ? { disabled: `${foeOf(s.foe).they.replace(/^./, (c) => c.toUpperCase())} aren't taking prisoners: fight, run or jump` } : {});

/** Whose terms we give ourselves up on: a ship of the law still in the fight (it arrests the crew), else the one in focus. */
function captorKey(s: CombatState): string {
  if (foeOf(s.foe).take.arrest) return s.focus ?? "e0";
  return (s.wing ?? []).find((p) => foeOf(p.kind ? p.kind.foe : s.foe).take.arrest)?.key ?? s.focus ?? "e0";
}

/**
 * Every field of a fight, and whose it is. Hers alone (`hers`: swapped in and out with the focus, under the name given
 * where it is a value a side and hers is the pirate's half); hers, and between her and one ship of ours (`between`:
 * swapped with the ship we escort as well, changePlaces); part of her kind (ShipKind); the repairs, hers by their
 * key; or the whole fight's. A field added to CombatState doesn't compile until it is in here, so one that is hers
 * can't be left behind with the ship before.
 */
const WHOSE = {
  focus: "key",
  ships: { hers: "ship" }, range: "between", bank: "between", moved: "between", initiative: { hers: "initiative" }, rally: { hers: "rally" }, turns: { hers: "turn" },
  locks: "between", overload: { hers: "overload" }, ew: { hers: "ew" }, fleeing: "hers", unchased: "between", docked: "between", boarding: "between", repairs: "repairs",
  dogfight: "between", tractor: "between", bearing: "hers", stale: "between", boardFight: "between", hush: "hers", spare: "fight", noQuarter: "fight", quarry: "hers", away: "between", hurtBy: "hers",
  foe: "kind", temper: "kind", lawful: "kind",
  heldClock: "fight", training: "fight", nameDM: "fight", marque: "fight", orderedBy: "fight", surprise: "fight", illegal: "fight", by: "fight", contact: "fight", law: "fight",
  cause: "fight", seed: "fight", rolls: "fight", round: "fight", step: "fight", order: "fight", wing: "fight", target: "fight", fallen: "fight",
  hijack: "fight", call: "fight", ourCall: "fight", calls: "fight", warned: "fight", knewUs: "fight", fired: "fight", first: "fight", acting: "fight", salvos: "fight", struck: "fight", pending: "fight", log: "fight", surrendered: "fight", lure: "fight",
  jumpFuel: "fight", canJump: "fight", minutes: "fight", roundTimed: "fight", jumpbreaker: "fight",
  scuttled: "fight", crewOff: "fight", reviewDue: "fight", outcome: "fight", ward: "fight", forWard: "fight", plan: "fight", orders: "fight",
} as const satisfies { [K in keyof CombatState]-?: "fight" | "key" | "kind" | "repairs" | "hers" | "between" | { hers: string } };
type Whose = typeof WHOSE;
type Between = { [K in keyof Whose]: Whose[K] extends "between" ? K : never }[keyof Whose];
type HerOwn = { [K in keyof Whose]: Whose[K] extends "hers" ? K : never }[keyof Whose] | Between;
type HerHalf = { [K in keyof Whose]: Whose[K] extends { hers: string } ? K : never }[keyof Whose];

/** A ship of theirs not in focus, waiting in the wing: everything of hers (WHOSE), and her own kind. */
export type Pair = { key: string; kind?: ShipKind; repairs: Record<string, number> } & Pick<CombatState, HerOwn>
  & { [K in Exclude<HerHalf, "ew"> as Whose[K]["hers"]]: CombatState[K]["pirate"] } & { ew?: number };

/** Thrust to change band from each band (Core p165). */
export const MOVE_COST: Readonly<Record<Band, number>> = { adjacent: 1, close: 1, short: 2, medium: 5, long: 10, veryLong: 25, distant: 50 };
/** Range DMs (Core p167); at Close and Adjacent ships dogfight, and the dogfight's DM stands instead. */
const RANGE_DM: Readonly<Record<Band, number>> = { adjacent: 0, close: 0, short: 1, medium: 0, long: -2, veryLong: -4, distant: -6 };
export const other = (s: Side): Side => (s === "player" ? "pirate" : "player");
export const bandIndex = (b: Band) => BANDS.indexOf(b);

// ---- Dice ----------------------------------------------------------------------

/** The next number from the fight's own seeded stream: the same choices give the same fight, and a saved fight carries on. */
function draw(s: CombatState): number {
  s.rolls++;
  let h = (s.seed ^ Math.imul(s.rolls, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
/** A die from the stream. */
function d6(s: CombatState): number {
  return draw(s) % 6 + 1;
}
/** One of n at random, each as likely: a die can't choose fairly among more than six. */
function pick(s: CombatState, n: number): number {
  return Math.floor(draw(s) / 4294967296 * n);
}
const roll = (s: CombatState, n: number) => Array.from({ length: n }, () => d6(s));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** What skipping one of our checks in a fight skips (rolling.ts), and what decides the ones a target number doesn't. */
const sortOf = (what: string): string => what.replace(/ at (them|us)$/, "").replace(/^(Engineer: repair) .*/, "$1");
const decidedBy = (what: string): string | undefined => what === "Initiative" ? "The total is our Initiative: the higher the better."
  : /call for help$/.test(what) ? "Needs 8+, and more than their jamming."
  : /dogfight$|the lock$|their lock$|jam the call$|jam her sensors$|tractor beam$|hold the beam$|unwilling ship$|keep them off$|oard(ing|ers)|^Hold /.test(what) && what !== "Gunner (capital): tractor beam" ? "Opposed: the higher total wins." : undefined;
/** Two dice for a check: ours rolled by the player, if they like. */
function twoDice(s: CombatState, who: string, what: string, dms: { label: string; dm: number }[], target: number): number[] {
  const [a, b] = roll(s, 2) as [number, number];
  const ours = !s.forWard && !!s.ships.player.people?.includes(who);
  const kind = / at (them|us)$/.test(what) ? "Gunnery" : sortOf(what);
  return ours ? ourDice({ reason: what, kind, who, dms, target, note: decidedBy(what), dice: [a, b] }) : [a, b];
}
/** A 2D check: who, what, the DMs and the target number; logged by the caller. */
export function check(s: CombatState, who: string, what: string, dms: { label: string; dm: number }[], target: number): Roll {
  const real = dms.filter((d) => d.dm !== 0), dice = twoDice(s, who, what, real, target);
  const total = sum(dice) + sum(real.map((d) => d.dm));
  return { who, what, dice, dms: real, total, target, effect: total - target };
}

/**
 * An opposed check's roll as the log shows it: against the other side's total, not the fixed 8 it was rolled at (a
 * year-long run: "clamps on (6 against 4)" over a roll line "6 against 8, Effect -2").
 */
const vs = (a: Roll, b: Roll): Roll => ({ ...a, target: b.total, effect: a.total - b.total });

export function say(s: CombatState, side: Side | "both", text: string, roll?: Roll, fx?: LogLine["fx"], show?: Show): void {
  const line: LogLine = { round: s.round, step: s.step, side, text: cap(text), ...(roll ? { roll } : {}), ...(fx ? { fx } : {}), ...(show ? { show } : {}), ...(s.focus ? { foe: s.focus } : {}) };
  s.log.push(s.forWard ? { ...line, ward: true, text: cap(ofHer(s, text)), ...(roll ? { roll: { ...roll, what: ofHer(s, roll.what) } } : {}) } : line);
}

/** A line said at most once a round of the ship in focus, whatever comes to it again. */
function sayOnce(s: CombatState, side: Side, text: string, fx: LogLine["fx"], show: Show): void {
  const was = s.log.length;
  say(s, side, text, undefined, fx, show);
  const line = s.log[was]!;
  if (s.log.slice(0, was).some((l) => l.round === line.round && l.side === side && l.foe === line.foe && l.text === line.text)) s.log.pop();
}

/** A line's "our", "us" and "we" said of the ship we escort, who stands in our place: her name the first time, "her" after. */
function ofHer(s: CombatState, text: string): string {
  const name = `the ${s.ships.player.name}`;
  let named = false;
  const first = (full: string, after: string) => { const t = named ? after : full; named = true; return t; };
  return text.replace(/\b(?:[Ww]e can't|[Ww]e (\w+)|[Oo]ur|us)\b/g, (w, does?: string) => {
    const said = /can't$/.test(w) ? `${first(name, "she")} can't` : does ? `${first(name, "she")} ${/(s|sh|ch)$/.test(does) ? `${does}es` : does.replace(/([^aeiou])y$/, "$1ie") + "s"}`
      : w === "us" ? first(name, "her") : first(possessive(name), "her");
    return /^[A-Z]/.test(w) ? cap(said) : said;
  });
}

// ---- The ship we escort --------------------------------------------------------------

/** Whether she is still in the fight. */
export const wardIn = (s: CombatState): boolean => !!s.ward && !s.ward.fate;
/** What stands between the ship of theirs in focus and the other of ours: hers while ours is up, ours while she stands in. */
export const elsewhere = (s: CombatState): Meet | undefined => (wardIn(s) ? s.ward!.meets[s.focus ?? "e0"] : undefined);
/** What giving in costs besides: the ship we escort. */
const herToo = (s: CombatState): string => (wardIn(s) ? `. The ${s.ward!.ship.name} is given up to them too` : "");

/** What heaving to them means, for the buttons: inspectors who take no prisoners fire on a ship that fits instead of arresting her crew. */
const complyText = (s: CombatState): string => {
  const f = foeOf(s.foe);
  // On a job for the power whose law it is, no court tries it (game.ts applyOutcome): only what they already want us for.
  if (s.foe === "patrol" && s.orderedBy && s.orderedBy === s.law?.auth?.id) return `They board and arrest the crew, but no court will try us for a job done for ${s.law.auth.name}${s.law.charge ? ", only for what we are wanted for here already" : ""}`;
  return (s.noQuarter && f.complyNoQuarter) || f.comply;
};

/** How long a round is, minutes: six seconds in a dogfight. */
export const roundMinutes = (s: CombatState): number => (s.dogfight?.on ? 0.1 : 6);

/** Her Thrust as she is, for the screens. */
export function wardThrust(s: CombatState): number {
  if (!wardIn(s)) return 0;
  const w = s.ward!, { tractor: _t, ...rest } = s, held = w.meets[s.focus ?? "e0"]?.tractor;
  return thrustNow({ ...rest, ships: { ...s.ships, player: w.ship }, overload: { ...s.overload, player: w.overload }, ...(held ? { tractor: held } : {}) }, "player");
}
/** Everything our side can bring to bear on one of theirs. */
export const ourFire = (s: CombatState): number => firepower(s.ships.player) + (wardIn(s) ? firepower(s.ward!.ship) : 0);

/** Our ship and the one we escort change places: every field of ours, and what stands between each and the ship in focus. Done again, it is undone. */
function changePlaces(s: CombatState): void {
  const w = s.ward!, key = s.focus ?? "e0", mine = Object.entries(s.repairs).filter(([r]) => !isHers(r));
  const fight = s as unknown as Record<string, unknown>, meet: Record<string, unknown> = {};
  for (const k of MEET) { if (fight[k] !== undefined) meet[k] = fight[k]; }
  const hers = w.meets[key]! as unknown as Record<string, unknown>;
  for (const k of MEET) { if (hers[k] !== undefined) fight[k] = hers[k]; else delete fight[k]; }
  const was = { ship: s.ships.player, turn: s.turns.player, initiative: s.initiative.player, rally: s.rally.player, overload: s.overload.player, ew: s.ew?.player, salvos: s.salvos };
  s.ships.player = w.ship; s.turns.player = w.turn; s.initiative.player = w.initiative; s.rally.player = w.rally; s.overload.player = w.overload; s.salvos = w.salvos;
  if (w.ew !== undefined) (s.ew ??= {}).player = w.ew; else if (s.ew) delete s.ew.player;
  s.repairs = { ...Object.fromEntries(Object.entries(s.repairs).filter(([r]) => isHers(r))), ...w.repairs };
  s.ward = { ...w, ...was, repairs: Object.fromEntries(mine), meets: { ...w.meets, [key]: meet as unknown as Meet } };
  if (was.ew === undefined) delete s.ward.ew;
}

/**
 * What she does, or is done to her, by or to the ship of theirs in focus: she stands in our place for it. What ends the
 * fight for us ends it only for her: destroyed, or boarded and taken.
 */
function inWard(s: CombatState, f: () => void): void {
  if (!wardIn(s) || s.forWard) return;
  changePlaces(s);
  s.forWard = true;
  f();
  delete s.forWard;
  changePlaces(s);
  if (s.outcome !== "destroyed" && s.outcome !== "boarded") return;
  const w = s.ward!, took = s.outcome === "boarded";
  s.outcome = null;
  w.fate = took ? "taken" : "destroyed";
  say(s, "both", took ? `The ${w.ship.name} is taken.` : `The ${w.ship.name} is lost with all hands.`, undefined, "end");
  // They have what they came for: those who took her run with her, unless our own people are aboard them.
  if (took && s.boarding?.by !== "player") breakOff(s, `with the ${w.ship.name} their prize`);
}

/** The part of a ship of theirs, played against whichever of ours she is after (clamped to us, it's us). */
function atQuarry(s: CombatState, f: () => void): void {
  if (s.quarry && !s.docked && wardIn(s)) inWard(s, f); else f();
}

/** Whether one of ours is being left alone this round by the ship of theirs in focus, who is after the other. */
const leftAlone = (s: CombatState): boolean => (s.forWard ? !s.quarry : !!s.quarry && wardIn(s));

/** The movement done: whether she is clear of every one of theirs, or we are and have left her behind. */
function partedNow(s: CombatState): void {
  if (!wardIn(s)) return;
  const w = s.ward!;
  if (enemyKeys(s).every((k) => w.meets[k]?.away)) {
    w.fate = "clear";
    say(s, "both", `The ${w.ship.name} is clear of them all, beyond their sensors.`, undefined, "end");
    return;
  }
  let near = false;
  eachEnemy(s, () => { if (!s.away) near = true; });
  if (near) return;
  w.fate = "left";
  say(s, "both", `We're clear, and the ${w.ship.name} is left behind with them.`, undefined, "end");
  eachEnemy(s, () => { s.outcome = "escaped"; });
}

/** Her crew's part of a step (combat/targets.ts WARD): false once she has done all she will. */
function wardPart(s: CombatState, mind: PirateMind): boolean {
  const her = mind.ward;
  if (!her || surprised(s, "player")) return false;
  const back = s.focus, w = s.ward!;
  // Whoever is after her first, then the nearest.
  const after = new Map<string, number>();
  eachEnemy(s, () => { after.set(s.focus ?? "e0", (s.quarry ? 0 : 10) + bandIndex(w.meets[s.focus ?? "e0"]!.range)); });
  const keys = enemyKeys(s).filter((k) => !w.meets[k]?.away).sort((a, b) => after.get(a)! - after.get(b)! || a.localeCompare(b));
  let fired = false;
  for (const k of keys) {
    focusOn(s, k);
    // Not at one our own people are aboard, or going to be.
    if (s.step === "attack" && (s.docked || s.boarding)) continue;
    inWard(s, () => {
      if (s.step === "manoeuvre") her.manoeuvre(s);
      else if (s.step === "actions") her.actions(s);
      else if (s.step === "attack" && !s.docked) {
        const next = her.attack(s);
        if (!next) return;
        const m = s.ships.player.mounts.find((x) => x.id === next.mount)!;
        fired = true;
        if (next.launch) launch(s, "player", m, mind); else attack(s, "player", m, next.group, next.called, mind);
      }
    });
    if (fired || s.step !== "attack") break;
  }
  if (back && !s.outcome && inFight(s, back)) focusOn(s, back);
  return fired;
}

// ---- Their ships: the one in focus and the rest ---------------------------------------

/** Outcomes that are one of their ships out of the fight (the rest fight on), not the fight's end for us. */
const ENEMY_OUT: ReadonlySet<Outcome> = new Set<Outcome>(["pirates fled", "pirates disabled", "pirates destroyed", "yielded", "escaped", "taken"]);

const FIELDS = Object.entries(WHOSE) as [keyof CombatState, Whose[keyof CombatState]][];
const MEET = FIELDS.filter(([, whose]) => whose === "between").map(([k]) => k);
const isHers = (repair: string) => repair.startsWith("pirate|");

/** The ship in focus, and what is hers alone (WHOSE), as a Pair. */
function pairOf(s: CombatState): Pair {
  const p: Record<string, unknown> = {};
  for (const [k, whose] of FIELDS) {
    if (whose === "key") p.key = s.focus ?? "e0";
    else if (whose === "hers" || whose === "between") { if (s[k] !== undefined) p[k] = s[k]; }
    else if (whose === "repairs") p.repairs = Object.fromEntries(Object.entries(s.repairs).filter(([r]) => isHers(r)));
    else if (typeof whose === "object") { const v = (s[k] as Record<Side, unknown> | undefined)?.pirate; if (v !== undefined) p[whose.hers] = v; }
  }
  p.kind = kindNow(s);
  return p as Pair;
}

/** A ship of theirs put in focus. */
function applyPair(s: CombatState, p: Pair): void {
  const fight = s as unknown as Record<string, unknown>, hers = p as unknown as Record<string, unknown>, kind = p.kind as Record<string, unknown> | undefined;
  const set = (k: string, v: unknown) => { if (v !== undefined) fight[k] = v; else delete fight[k]; };
  for (const [k, whose] of FIELDS) {
    if (whose === "key") s.focus = p.key;
    else if (whose === "hers" || whose === "between") set(k, hers[k]);
    else if (whose === "kind") { if (kind) set(k, kind[k]); }
    else if (whose === "repairs") s.repairs = { ...Object.fromEntries(Object.entries(s.repairs).filter(([r]) => !isHers(r))), ...p.repairs };
    else if (typeof whose === "object") {
      const v = hers[whose.hers], half = fight[k] as Record<Side, unknown> | undefined;
      if (v !== undefined) (half ?? (fight[k] = {} as Record<Side, unknown>) as Record<Side, unknown>).pirate = v; else if (half) delete (half as Partial<Record<Side, unknown>>).pirate;
    }
  }
}

/**
 * The fight as one of theirs waiting in the wing has it, to ask something of her (pirates.ts: whether she can clamp on).
 * A copy, with her in focus: the fight itself is left as it is, and nothing is to be done to the copy.
 */
export function asSeenBy(s: CombatState, p: Pair): CombatState {
  const v = { ...s }, fight = v as unknown as Record<string, unknown>;
  for (const [k, whose] of FIELDS) if (typeof whose === "object" && fight[k]) fight[k] = { ...(fight[k] as object) };
  applyPair(v, p);
  return v;
}

/**
 * Her boarders aboard us as their own ship goes out of the fight (destroyed, crippled, struck or gone): with nothing to go
 * back to, they give themselves up, as those aboard the ship in our charge do (house rule: the book is silent; the Navy
 * run: nine boarders vanished with their ship). Noted on the fight aboard, for the log and any job wanting captives.
 */
function boardersGiveUp(s: CombatState): void {
  const b = s.boarding;
  if (!b || b.by === "player" || b.rounds <= 0) return;
  const n = s.ships.pirate.crew.fighters, f = s.boardFight ?? noteBoardFight(s);
  s.boardFight = { ...f, gaveUp: n };
  s.boarding = null; s.docked = false;
  if (n > 0) say(s, "player", `With their own ship out of it, ${n === 1 ? "the boarder aboard us gives" : `the ${n} boarders aboard us give`} up: our prisoners.`, undefined, "dock");
}

/** Whether a ship of theirs (by key) is still in the fight. */
export const inFight = (s: CombatState, key: string) => key === (s.focus ?? "e0") || (s.wing ?? []).some((p) => p.key === key);

/** Their ships still in the fight, by key, in order. */
export const enemyKeys = (s: CombatState): string[] => [s.focus ?? "e0", ...(s.wing ?? []).map((p) => p.key)].sort();

/** Put one of their ships in focus (the one in focus now waits in the wing). */
export function focusOn(s: CombatState, key: string): void {
  if (key === s.focus) return;
  const i = (s.wing ?? []).findIndex((p) => p.key === key);
  if (i < 0) return;
  const now = pairOf(s), next = s.wing![i]!;
  s.wing![i] = now;
  applyPair(s, next);
}

/** The ship in focus is out of the fight (its outcome in s.outcome): kept among the fallen, and the next put in focus. False if she was the last. */
function dropFocused(s: CombatState): boolean {
  if (s.outcome) boardersGiveUp(s);
  if (!s.wing?.length || !s.outcome) return false;
  const gone = s.focus ?? "e0";
  // Our own people who went across to her are back at their posts for the rest of it.
  if (s.boarding?.by === "player") boardersBack(s);
  (s.fallen ??= []).push({ key: gone, ship: s.ships.pirate, outcome: s.outcome, kind: kindNow(s), range: s.range, docked: s.docked, ...(s.boardFight ? { boardFight: s.boardFight } : {}) });
  // Missiles to and from her are lost with her (house rule: nobody is guiding them).
  s.salvos = s.salvos.filter((v) => (v.foe ?? gone) !== gone);
  if (wardIn(s)) {
    const w = s.ward!, had = w.meets[gone];
    w.salvos = w.salvos.filter((v) => (v.foe ?? gone) !== gone);
    if (had?.boarding) say(s, "both", `With their own ship out of it, the boarders aboard the ${w.ship.name} give themselves up.`, undefined, "dock");
    delete w.meets[gone];
  }
  const next = s.wing.shift()!;
  applyPair(s, next);
  if (s.target === gone) s.target = next.key;
  s.outcome = null;
  const n = 1 + s.wing.length;
  say(s, "both", n === 1 ? `One of them left: the ${s.ships.pirate.name}.` : `${n} of them left.`);
  return true;
}

/** Each of their ships in turn, in focus: what is done to or by her. One out of it is dropped; the fight over, it stops. The focus is put back. */
function eachEnemy(s: CombatState, f: () => void): void {
  const back = s.focus;
  for (const key of enemyKeys(s)) {
    if (!inFight(s, key)) continue;
    focusOn(s, key);
    f();
    if (s.outcome) { if (ENEMY_OUT.has(s.outcome) && dropFocused(s)) continue; return; }
  }
  if (back && inFight(s, back)) focusOn(s, back);
}

/** For the player's part: the ship they are targeting in focus. */
function aim(s: CombatState): void {
  if (!s.target || !inFight(s, s.target)) s.target = s.focus;
  focusOn(s, s.target!);
}

/** Whether any of their ships is running. */
const anyFleeing = (s: CombatState) => s.fleeing || (s.wing ?? []).some((p) => p.fleeing);

// ---- The ships' state ---------------------------------------------------------

/** The Thrust a ship's drive can still give: one less for each Severity past the first, none from 5 (Core p170). */
const thrustLeft = (sh: CombatShip): number => { const m = sh.crits.mdrive ?? 0; return m >= 5 ? 0 : Math.max(0, sh.thrust - Math.max(0, Math.min(3, m - 1))); };

/** What a ship's computer is running this round (ships.ts). */
const runs = (s: CombatState, sh: CombatShip) => computerRuns(sh, s.round);

/** Whether a beaten ship can't move under her own power: no drive, hers badly hit, or no power to run it (the third outlaw run: one adrift without power was sailed off as a prize). */
export const cantMove = (sh: CombatShip): boolean => thrustLeft(sh) === 0 || (sh.crits.mdrive ?? 0) >= 3 || powerDead(sh);

/**
 * Power left for the drive and the weapons while an ion drain holds (High Guard p30): the plant's output (less for
 * a damaged plant) less the drain and the basic systems, which the crew halve in the emergency (High Guard p17). The
 * book leaves to the crew where the rest goes: a ship fighting keeps her guns first, one running her drive (`ionKeep`;
 * the user's, 18 December 2026). Null when nothing is drained: power isn't counted otherwise.
 */
function ionPower(sh: CombatShip): { drive: number; weapons: number } | null {
  if (!sh.power || !sh.ionDrain) return null;
  const p = sh.crits.power ?? 0, out = sh.power.available * (p >= 4 ? 0 : p === 3 ? 0.5 : p === 2 ? 0.8 : p === 1 ? 0.9 : 1);
  const left = Math.max(0, out - sh.ionDrain - sh.power.basic / 2);
  if (sh.ionKeep === "guns") {
    // The guns take what they need first, and the drive what they leave.
    const guns = sh.power.rest > 0 ? Math.max(0, Math.min(1, left / sh.power.rest)) : 1, over = guns >= 1 ? left - sh.power.rest : 0;
    return { drive: sh.power.perThrust > 0 ? Math.min(sh.thrust, Math.floor(over / sh.power.perThrust)) : 99, weapons: guns };
  }
  const drive = sh.power.perThrust > 0 ? Math.floor(left / sh.power.perThrust) : 99;
  // The weapons get what the drive leaves, mount by mount: a share of them stays powered. Only once the drive has its
  // full Thrust: short of it, the guns get nothing (before, the part of a point of Thrust the drive couldn't use went
  // to them, so a bigger drain could leave more guns working than a smaller one: the user's, 9 December 2026).
  const spare = drive >= sh.thrust ? left - sh.thrust * sh.power.perThrust : 0;
  return { drive, weapons: sh.power.rest > 0 ? Math.max(0, Math.min(1, spare / sh.power.rest)) : 1 };
}

/**
 * An ion hit's drain on side `tgt`'s ship, for `rounds` of her turns. Each hit's drain is kept apart and wears off on its
 * own (High Guard p30: until she has taken her next actions); before, they were added up and cleared only when the
 * last ended, so a ship hit every round stayed dark for good (the user's, 9 December 2026).
 */
function drainIon(s: CombatState, tgt: Side, drain: number, rounds: number, called: Location | null = null): void {
  // Until she has finished her next actions (High Guard p30): this round's, if her turn in it is still to come, else the
  // next round's. Her crew put what Power is left into the guns while she fights, the drive while she runs; a shot
  // aimed at her drive or her weapons drains that first (the user's, 18 December 2026).
  const sh = s.ships[tgt], acted = s.order.indexOf(tgt !== "player" ? s.focus ?? "" : s.forWard ? WARD_KEY : "player") < s.acting;
  const until = s.round + rounds - (acted ? 0 : 1);
  const running = tgt === "player" ? s.turns.player.intent.move === "open" : s.fleeing || s.turns.pirate.intent.move === "open";
  sh.ionKeep = called === "mdrive" ? "guns" : called === "weapon" ? "drive" : running ? "drive" : "guns";
  const ions = [...(sh.ions ?? (sh.ionDrain ? [{ drain: sh.ionDrain, until: sh.ionUntil ?? 0 }] : [])), { drain, until }];
  sh.ions = ions;
  sh.ionDrain = ions.reduce((t, d) => t + d.drain, 0);
  sh.ionUntil = Math.max(...ions.map((d) => d.until));
  sh.ionHits = (sh.ionHits ?? 0) + 1;
}

/**
 * Thrust a ship has now: less for a damaged drive or power plant, or power drained by an ion hit (unless `ion` is
 * false: what she'd have with her power back); more for an overloaded drive.
 */
export function thrustNow(s: CombatState, side: Side, ion = true): number {
  const sh = s.ships[side];
  if (powerDead(sh) || (sh.crits.mdrive ?? 0) >= 5) return 0;
  // Held in a tractor beam: no Thrust of its own to spend (High Guard p34).
  if (s.tractor && s.tractor.by !== side) return 0;
  if (side === "player" && s.lure === "on") return 0;
  // A black globe flickering costs Thrust; full on, the ship can't manoeuvre at all (High Guard p43).
  const globe = sh.globe?.flicker ?? 0;
  if (globe >= 6) return 0;
  const t = Math.max(0, thrustLeft(sh) - globe) + s.overload[side].thrust;
  const drained = ion ? ionPower(sh) : null;
  return drained ? Math.min(t, drained.drive) : t;
}

/** DM-1 to everything a ship's crew do for every 10% of its hull lost to radiation weapons (40% shielded): High Guard p31. */
export const radDM = (sh: CombatShip): { label: string; dm: number } => ({ label: "radiation sickness", dm: -Math.floor(sh.radLost ?? 0) });

/** A black globe's DM to the ship's sensors while it flickers (High Guard p43). */
const globeSensorDM = (sh: CombatShip) => ({ label: "black globe", dm: -Math.min(5, sh.globe?.flicker ?? 0) });

/** What size of target a heavy weapon struggles with (High Guard pp32, 34), and a spinal mount up close. */
function heavyDMs(s: CombatState, side: Side, m: Mount, g: WeaponGroup): { label: string; dm: number }[] {
  const me = s.ships[side], tons = s.ships[other(side)].tons, out: { label: string; dm: number }[] = [];
  if (m.bay && !g.missile) out.push({ label: "bay weapon on a small target", dm: tons <= 100 ? -4 : tons <= 2000 ? -2 : 0 });
  if (m.spinal) {
    out.push({ label: "spinal mount on a small target", dm: tons <= 5000 ? -8 : tons <= 10000 ? -4 : 0 });
    const row = me.tons < 10000 ? 0 : me.tons < 50000 ? 1 : me.tons < 250000 ? 2 : 3;
    const near = s.range === "adjacent" ? [-4, -6, -8, -10] : s.range === "close" ? [-2, -4, -6, -8] : s.range === "short" ? [-1, -2, -4, -6] : [0, 0, 0, 0];
    out.push({ label: `spinal mount at ${BAND_NAME[s.range]}`, dm: near[row]! });
  }
  if (g.bombard && thrustNow(s, other(side)) > 0) out.push({ label: g.bombard <= -12 ? "Orbital Bombardment against a ship" : "Orbital Strike against a ship", dm: g.bombard });
  return out;
}

/** Why a weapon can't be fired at the enemy now, if it can't: out of rounds, a spinal mount at a small, moving ship, a repulsor (which holds, not fires). */
export function cantFire(s: CombatState, side: Side, m: Mount, g: WeaponGroup): string | null {
  if (m.shots !== undefined && m.shots <= 0) return "Out of ammunition";
  if (g.repulsor) return "A repulsor: it deflects salvos or holds a ship";
  if ((s.ships[side].globe?.flicker ?? 0) >= 6) return "The black globe is full on";
  if (m.spinal && s.ships[other(side)].tons < 2000 && thrustNow(s, other(side)) > 0) return "A spinal mount can't hit a manoeuvring ship under 2,000 tons";
  return null;
}

/** The furthest band a ship's sensors can still see (Sensors critical hits, Core p170). */
export function sensorReach(sh: CombatShip): number {
  const v = sh.crits.sensors ?? 0;
  return v >= 6 ? -1 : v >= 2 ? Math.max(0, 5 - v) : 6;
}

/** Whether a mount can do point defence: a turret with a laser in it, not a barbette or a fixed mount (Core p171; High Guard p31). */
export const pointDefence = (m: Mount) => !m.fixed && m.groups.some((g) => g.laser && g.kind !== "barbette");

/** Whether a turret holds a weapon besides sand. */
const hasGuns = (m: Mount) => m.groups.some((g) => !g.sand);
const gunsOf = (m: Mount) => m.groups.filter((g) => !g.sand).map((g) => g.label.toLowerCase()).join(" and ");

export function canFire(sh: CombatShip, m: Mount): boolean {
  const share = ionPower(sh)?.weapons ?? 1;
  return m.state !== "disabled" && m.state !== "destroyed" && !powerDead(sh) && sh.mounts.indexOf(m) < Math.round(share * sh.mounts.length);
}

/** A mount's weapon groups that can reach the target at this range (missiles and sand aside). */
export function inRange(g: WeaponGroup, range: Band): boolean {
  return g.range !== null && bandIndex(range) <= bandIndex(g.range);
}

/** What a ship's guns are worth: dice a round, as a rough measure of who outguns whom. With a range, only those that reach there (missiles reach at any). */
export function firepower(sh: CombatShip, range?: Band): number {
  return sh.mounts.filter((m) => canFire(sh, m)).reduce((t, m) => t + m.groups.reduce((u, g) => u
    + (g.missile ? 4 * g.count : g.range !== null && (range === undefined || inRange(g, range)) ? g.dice * g.count * g.multiple : 0), 0), 0);
}

function freshTurn(keep = 0): Turn {
  return { intent: { move: "hold", keep, aid: false }, evade: 0, aidDM: 0, used: [], sanded: [], sensors: false, engineer: false, captain: false };
}

// ---- Starting ---------------------------------------------------------------------

export interface Start {
  player: CombatShip;
  pirate: CombatShip;
  seed: number;
  range: Band;
  canJump: boolean;
  /** A side that has caught the other unawares (a ship pretending to be harmless, Core p165): a big lead on Initiative. */
  surprise?: Side;
  /** Who the other ship is (foes.ts): pirates if not said. */
  foe?: FoeId;
  /** We start it (a ship picked out of the traffic): no hail from them; playerOpens() makes the opening. */
  by?: "player";
  /** Their own words as it begins, in place of their kind's usual hail (a rival searcher threatened, missionplay.ts); "" for none: they just come. */
  hail?: string;
  /** More ships on their side (ships.ts wingOf): another of the band, or fighters launched. At the same range. */
  wing?: CombatShip[];
  /** Where the first lies from us (radians), for the plot; the others spread round it. */
  bearing?: number;
  /** A ship we escort, close beside us as it begins; and whether they were sent after her. */
  ward?: CombatShip;
  orders?: boolean;
  /** The ward is a Navy ship fighting beside us, not one in our charge (Ward.ally). */
  ally?: boolean;
}

/** A fight, at its hail: the pirates call on the ship to heave to. */
export function startCombat(st: Start): CombatState {
  const s: CombatState = {
    seed: st.seed >>> 0, rolls: 0, round: 0, step: "hail", order: ["player", "e0"], acting: 0, focus: "e0",
    initiative: { player: 0, pirate: 0 }, rally: { player: 0, pirate: 0 },
    range: st.range, bank: 0, ships: { player: st.player, pirate: st.pirate },
    turns: { player: freshTurn(), pirate: freshTurn() }, locks: { player: false, pirate: false },
    salvos: [], struck: [], pending: null, log: [], fleeing: false, surrendered: false, docked: false, boarding: null,
    repairs: {}, overload: { player: { thrust: 0, tries: 0 }, pirate: { thrust: 0, tries: 0 } }, canJump: st.canJump, minutes: 0, reviewDue: false, moved: 0, unchased: 0, outcome: null,
    ...(st.surprise ? { surprise: st.surprise } : {}), ...(st.foe ? { foe: st.foe } : {}), ...(st.by ? { by: st.by } : {}),
    ...(st.bearing !== undefined ? { bearing: st.bearing } : {}),
  };
  if (st.wing?.length) {
    const b0 = st.bearing ?? ((s.seed % 360) * Math.PI) / 180;
    s.wing = st.wing.map((ship, i) => ({ key: `e${i + 1}`, ship, range: st.range, bank: 0, moved: 0, initiative: 0, rally: 0, turn: freshTurn(),
      locks: { player: false, pirate: false }, overload: { thrust: 0, tries: 0 }, fleeing: false, unchased: 0, docked: false, boarding: null, repairs: {},
      bearing: b0 + (i % 2 ? -1 : 1) * 0.22 * Math.ceil((i + 1) / 2) }));
    s.order = ["player", "e0", ...s.wing.map((p) => p.key)];
    s.bearing = b0;
  }
  if (st.ward) {
    const meet = (): Meet => ({ range: st.range, bank: 0, moved: 0, locks: { player: false, pirate: false }, docked: false, boarding: null, unchased: 0 });
    s.ward = { ship: st.ward, turn: freshTurn(), initiative: 0, rally: 0, overload: { thrust: 0, tries: 0 }, repairs: {}, salvos: [], meets: Object.fromEntries(enemyKeys(s).map((k) => [k, meet()])), ...(st.ally ? { ally: true as const } : {}) };
    if (st.orders) s.orders = true;
  }
  if (st.by === "player") return s;
  const more = st.wing?.length ? ` With her: ${st.wing.map((w) => `${w.name} (${w.type}, ${w.tons} t)`).join(", ")}.` : "";
  say(s, "pirate", `A ship at ${BAND_NAME[st.range]} range, ${st.pirate.name} (${st.pirate.type}, ${st.pirate.tons} t), ${st.hail === "" ? "runs out her guns and comes for us, without a word." : `hails: "${st.hail ?? foeOf(st.foe).hail}"`}${more}`, undefined, "move");
  return s;
}

/** Initiative for both, at the first round: 2D + Pilot + Thrust, and the captain's Tactics (naval) Effect (Core p165). */
function rollInitiative(s: CombatState): void {
  initiativeFor(s, "player");
  eachEnemy(s, () => initiativeFor(s, "pirate"));
  inWard(s, () => initiativeFor(s, "player"));
  orderBy(s);
}

function initiativeFor(s: CombatState, side: Side): void {
  {
    const sh = s.ships[side], c = sh.crew;
    // The captain may make a Tactics (naval) check (Core p165): one who has the skill does, and its Effect counts in full.
    const battle = runs(s, sh).battle ?? 0;
    const tDM = c.tactics.skill >= 0 || battle ? check(s, c.tactics.name, "Tactics (naval)", [{ label: "Tactics + INT", dm: c.tactics.dm }, ...(battle ? [{ label: `Battle System/${battle}`, dm: battle }] : [])], 8).effect! : 0;
    const r = check(s, c.pilot.name, "Initiative", [{ label: "Pilot", dm: Math.max(-3, c.pilot.skill) }, { label: "Thrust", dm: thrustNow(s, side) }, { label: "Tactics Effect", dm: tDM },
    ], 0);
    s.initiative[side] = r.total;
    say(s, side, `${side === "player" ? "Our" : s.wing?.length ? `The ${possessive(sh.name)}` : "Their"} Initiative: ${r.total}.`, r);
  }
}

/** Her place in the order. */
export const WARD_KEY = "ward";

/** Who acts when: by Initiative (and Leadership's rally), us first on a tie. */
function orderBy(s: CombatState): void {
  const list = [{ key: "player", v: s.initiative.player + s.rally.player, us: 1 }, { key: s.focus ?? "e0", v: s.initiative.pirate + s.rally.pirate, us: 0 },
    ...(s.wing ?? []).map((p) => ({ key: p.key, v: p.initiative + p.rally, us: 0 })),
    ...(wardIn(s) ? [{ key: WARD_KEY, v: s.ward!.initiative + s.ward!.rally, us: 1 }] : [])];
  list.sort((a, b) => b.v - a.v || b.us - a.us || a.key.localeCompare(b.key));
  s.order = list.map((x) => x.key);
}

// ---- What the player can do ------------------------------------------------------

export interface Action {
  id: string;
  label: string;
  detail?: string;
  /** Grouped in the panel: the step's own, reactions, always there, or another of their ships to target. */
  group: "step" | "react" | "always" | "target";
  disabled?: string;
}

/** Everything open to the player now: a reaction if one is waiting, else the current step's actions and Done. */
export function actions(s: CombatState): Action[] {
  if (s.outcome) return [];
  const me = s.ships.player, turn = s.turns.player, out: Action[] = [];
  if (s.pending) {
    const p = s.pending;
    const missile = !!p.salvo, grp = !missile && p.mount ? groupOf(s, p) : undefined;
    const w = missile ? warheadOf(s.salvos.find((v) => v.id === p.salvo)?.warhead) : undefined;
    const laser = grp?.laser || !!w?.laser;
    // Screens (High Guard p41): meson screens against a meson gun, nuclear dampers against fusion weapons and nuclear warheads.
    const screen = grp?.meson ? "meson" : grp?.fusion || w?.nuclear ? "damper" : null;
    if (screen && (me.screens?.[screen] ?? 0) > 0) {
      const sc = me.crew.screens ?? me.crew.gunners.find((x) => !!x) ?? me.crew.pilot, dd = !!w?.dd;
      out.push({ id: "react:screen", label: `Angle the ${screen === "meson" ? "meson screens" : "nuclear dampers"}`, detail: `${sc.name}: Gunner (screen) 8+; ${screen === "meson" ? "2D × 10 a screen" : dd ? "1DD for every five dampers" : "2D a damper"} × Effect off the damage, and no radiation`, group: "react",
        ...(turn.screened ? { disabled: "The screens have been angled this round" } : dd && (me.screens?.damper ?? 0) < 5 ? { disabled: "Against a Destructive warhead it takes five dampers" } : {}) });
    }
    if (turn.evade > 0) out.push({ id: "react:evade", label: `Evasive action (${turn.evade} Thrust kept)`, detail: `Their attack takes DM−${Math.max(0, me.crew.pilot.skill)} (${possessive(me.crew.pilot.name)} Pilot)`, group: "react" });
    for (const [i, m] of me.mounts.entries()) {
      if (!canFire(me, m)) continue;
      const g = me.crew.gunners[i];
      if (!g) continue;
      if (laser && m.groups.some((x) => x.sand)) {
        const why = m.sand <= 0 ? "No sand left" : (me.noSandUntil ?? 0) >= s.round ? "A shockwave scattered the sand" : turn.used.includes(m.id) ? "The turret has already fired this round: one weapon type a round" : null;
        out.push({ id: `react:sand:${m.id}`, label: `Sand from ${m.label}`, detail: `${g.name}: Gunner check; 1D + Effect more armour against this laser (${m.sand} canisters)${hasGuns(m) && !turn.sanded.includes(m.id) ? `. The turret's ${gunsOf(m)} can't fire this round` : ""}`, group: "react", ...(why ? { disabled: why } : {}) });
      }
      // Anti-torpedo missiles, in the Reaction step against torpedoes (High Guard p36): 1D + Effect of them gone.
      if (missile && w?.torpedo && m.groups.some((x) => x.missile) && warheadIn(m).antiTorpedo && m.missiles > 0) {
        out.push({ id: `react:antitorp:${m.id}`, label: `Anti-torpedo missiles: ${m.label}`, detail: `${g.name}; 1D + Effect torpedoes taken out (${m.missiles} left)`, group: "react", ...(turn.used.includes(m.id) ? { disabled: "The launcher has been used this round" } : {}) });
      }
      if (missile && m.groups.some((x) => x.repulsor)) {
        out.push({ id: `react:repulse:${m.id}`, label: `Repulsor: ${m.label}`, detail: `${g.name}: Gunner (capital) 8+; 1D × Effect${m.groups[0]!.repulsor!.mult > 1 ? ` × ${m.groups[0]!.repulsor!.mult}` : ""} of the salvo pushed away`, group: "react", ...(turn.used.includes(m.id) ? { disabled: "The repulsor has been used this round" } : {}) });
      }
      if (missile && pointDefence(m)) {
        const why = turn.used.includes(m.id) ? "The turret has already been used this round" : turn.sanded.includes(m.id) ? "The turret has cast sand this round: one weapon type a round" : null;
        out.push({ id: `react:pd:${m.id}`, label: `Point defence: ${m.label}`, detail: `${g.name}: Gunner check; Effect missiles shot down (that turret can't fire this round)`, group: "react", ...(why ? { disabled: why } : {}) });
      }
    }
    out.push({ id: "react:none", label: "Take it", group: "react" });
    return out;
  }
  if (s.step === "hail") {
    out.push({ id: "hail:comply", label: "Give in: heave to", detail: complyText(s) + herToo(s), group: "step", ...noSurrender(s) });
    out.push({ id: "hail:run", label: "Run", detail: "Open the range and try to lose them", group: "step" });
    out.push({ id: "hail:fight", label: "Fight", detail: foeOf(s.foe).take.inspect ? "Stand and fight. They have only a description: firing on them first is a crime" : "Stand and fight", group: "step" });
    if (canLure(s)) out.push({ id: "hail:lure", ...lureText(s), group: "step" });
    return out;
  }
  if (s.order[s.acting] !== "player") return [];
  const thrust = thrustNow(s, "player");
  if ((s.step === "manoeuvre" || s.step === "dogfight") && s.tractor?.by === "pirate") {
    out.push({ id: "breakfree", label: "Break free of the tractor beam", detail: `${me.crew.pilot.name}: Pilot, opposed by their beam's operator`, group: "step", ...(turn.pulled ? { disabled: "Tried this round" } : {}) });
  }
  if (s.step === "manoeuvre" && s.lure === "on") out.push({ id: "lure:off", label: "Start the drive again", detail: "They'll see we were never giving in, and the fight goes on", group: "step" });
  else if (s.step === "manoeuvre") {
    if (canLure(s) && !anyFleeing(s)) out.push({ id: "lure:on", ...lureText(s), group: "step" });
    const t = turn.intent, moving = Math.max(0, thrust - t.keep - (t.aid ? 1 : 0));
    const mv = (m: Intent["move"], label: string, detail: string) => out.push({ id: `move:${m}`, label: `${t.move === m ? "● " : ""}${label}`, detail, group: "step" });
    mv("close", "Close in", `${moving} Thrust towards them`);
    mv("open", "Pull away", `${moving} Thrust away from them`);
    mv("hold", "Hold the range", "No Thrust on movement");
    out.push({ id: "keep:more", label: `Keep Thrust for evasive action: ${t.keep}`, detail: "One more point held back to dodge an attack", group: "step", ...(t.keep + (t.aid ? 1 : 0) >= thrust ? { disabled: "No Thrust left" } : {}) });
    if (t.keep > 0) out.push({ id: "keep:less", label: "Keep one point less", group: "step" });
    out.push({ id: "aid", label: `${t.aid ? "● " : ""}Aid the gunners (1 Thrust)`, detail: `${me.crew.pilot.name}: a Pilot check that steadies this round's shots (task chain)`, group: "step", ...(!t.aid && t.keep >= thrust ? { disabled: "No Thrust left" } : {}) });
  }
  if (s.step === "dogfight") {
    const t = turn.intent, kept = Math.min(t.keep, thrust), theirs = thrustNow(s, "pirate");
    const mv = (m: Intent["move"], label: string, detail: string) => out.push({ id: `move:${m}`, label: `${t.move === m ? "● " : ""}${label}`, detail, group: "step" });
    mv("close", s.range === "adjacent" ? "Stay tight" : "Press in", s.range === "adjacent" ? "Win the round to keep it at Adjacent" : "Win the round to close to Adjacent");
    mv("hold", "Hold this range", "Fight it out where we are");
    mv("open", "Break away", `Out to Short: needs more Thrust than theirs (${thrust} against ${theirs}), or them letting us go`);
    out.push({ id: "keep:more", label: `Thrust kept for evasive action: ${kept}`, detail: `The rest, ${thrust - kept}, goes into the dogfight: +1 each to the Pilot check`, group: "step", ...(kept >= thrust ? { disabled: "No Thrust left" } : {}) });
    if (kept > 0) out.push({ id: "keep:less", label: "Keep one point less", group: "step" });
    // Clamping on in a dogfight (High Guard p125): win the round alongside with more Thrust than hers, and the boarders go across.
    const why = clampBlocked(s);
    // A marine at a gun leaves it to go across, as a gunner does: the gun fires at DM-2 (the user's, 11 December 2026).
    const solo = pickParty(me, false), all = solo.marines ? pickParty(me, true) : solo, more = all.n > solo.n;
    const gunsLeft = solo.gunners.length ? `. ${andList(solo.gunners)} ${solo.gunners.length === 1 ? "leaves a gun, which fires" : "leave the guns, which fire"} at DM−2 until they're back` : "";
    out.push({ id: "clamp", label: `${t.board === true ? "● " : ""}Clamp on and board her${more ? " with the marines" : ""}`, detail: `If ${me.crew.pilot.name} wins the round at Adjacent, we dock and ${partyText(me)} go across${gunsLeft}`, group: "step", ...(why ? { disabled: why } : {}) });
    // The gunners with them, as boarding in the Actions step offers (the user's, 6 December 2026: only the marines went).
    if (more) out.push({ id: "clamp:gunners", label: `${t.board === "gunners" ? "● " : ""}Clamp on and board her with the marines and gunners`,
      detail: `If ${me.crew.pilot.name} wins the round at Adjacent, we dock and ${partyText(me, true)} go across. The guns they leave fire at DM−2 until they're back`, group: "step", ...(why ? { disabled: why } : {}) });
  }
  if (s.step === "attack" && !s.docked) {
    if (powerDead(me) && me.mounts.length) out.push({ id: "none:power", label: "No power for the weapons", detail: "The power plant is out: they can't fire until it is patched", group: "step", disabled: "The power plant is out" });
    for (const [i, m] of me.mounts.entries()) {
      const g = me.crew.gunners[i];
      if (turn.used.includes(m.id)) continue;
      if (!canFire(me, m)) continue;
      if (m.fixed && s.dogfight?.on && !s.dogfight.winner) { out.push({ id: `none:${m.id}`, label: `${m.label}: can't bear`, detail: "A drawn dogfight: fixed mounts can't be brought to bear", group: "step", disabled: "No angle" }); continue; }
      const fcLeft = turn.fcUsed ? 0 : runs(s, me).fireControl - (turn.fcSpent ?? 0);
      if (!g && fcLeft <= 0) { out.push({ id: `none:${m.id}`, label: `${m.label}: nobody to man it`, group: "step", disabled: runs(s, me).fireControl ? "No gunner, and Fire Control has nothing left this round" : "No gunner" }); continue; }
      const g0 = g ?? autoHand(me);
      if (turn.sanded.includes(m.id) && hasGuns(m)) { out.push({ id: `none:${m.id}`, label: `${m.label}: cast sand this round`, detail: "A turret uses one weapon type a round", group: "step", disabled: "Sand used" }); continue; }
      for (const [k, grp] of m.groups.entries()) {
        if (grp.sand) continue;
        if (grp.missile) {
          const wh = warheadIn(m), flight = flightRounds(wh.thrust, s.range), kind = wh.torpedo ? "torpedoes" : "missiles";
          const why = m.missiles <= 0 ? "Empty: reload in the Actions step" : (me.globe?.flicker ?? 0) >= 6 ? "The black globe is full on" : null;
          out.push({ id: `launch:${m.id}:${k}`, label: `${m.label}: launch ${wh.key === "standard" || wh.key === "t:standard" ? kind : `${wh.label.toLowerCase()}s`}`, detail: `${g0.name}${g ? "" : " (automated)"}; ${m.missiles} left; ${flight ? `${plural(flight, "round")} to arrive` : "strikes at once"}`, group: "step", ...(why ? { disabled: why } : {}) });
          // Fragmentation missiles at an incoming missile salvo (High Guard p37).
          if (wh.frag && !why) for (const v of s.salvos.filter((x) => x.from === "pirate" && x.seen && !warheadOf(x.warhead).torpedo))
            out.push({ id: `launch:${m.id}:${k}:${v.id}`, label: `${m.label}: ${wh.label.toLowerCase()}s at the incoming salvo (${v.missiles})`, detail: wh.antiTorpedo ? "1D + Effect torpedoes taken out" : "A missile taken out for each of ours", group: "step" });
          continue;
        }
        if (grp.repulsor) {
          // The repulsor as a tractor beam (High Guard p34): a hit holds a ship up to its size; she can't use her Thrust.
          const them = s.ships.pirate, why = s.tractor ? "Already holding them" : bandIndex(s.range) > bandIndex("short") ? "Out of range (Short at most)" : them.tons > Math.min(grp.repulsor.holds, me.tons) ? `She's too big to hold (${Math.min(grp.repulsor.holds, me.tons)} t at most)` : null;
          out.push({ id: `tractor:${m.id}:${k}`, label: `${m.label}: tractor beam`, detail: `${g0.name}: an attack that does no damage; she's held, unable to use her Thrust, until she breaks free`, group: "step", ...(why ? { disabled: why } : {}) });
          continue;
        }
        const reach = inRange(grp, s.range), why = cantFire(s, "player", m, grp);
        out.push({ id: `fire:${m.id}:${k}`, label: `${m.label}: fire ${grp.count > 1 ? `${grp.count} ` : ""}${grp.label}${grp.count > 1 ? "s" : ""}`, detail: `${g ? `${g.name}, Gunner ${signed(g.dm)}` : `${g0.name}, automated (a point of it)`}; ${grp.dice}D damage${grp.multiple > 1 ? ` ×${grp.multiple}` : ""}${m.shots !== undefined ? `; ${m.shots} rounds left` : ""}`, group: "step", ...(why ? { disabled: why } : reach ? {} : { disabled: `Out of range (${BAND_NAME[grp.range!]} at most)` }) });
        if (reach && !why && !m.spinal && !m.bay && bandIndex(s.range) <= bandIndex("short")) {
          out.push({ id: `called:${m.id}:${k}:mdrive`, label: `${m.label}: aim at their drive`, detail: grp.ion ? "Called shot, DM−2: the drain takes her drive's Power first" : "Called shot, DM−2: a critical hit lands on the manoeuvre drive", group: "step" });
          out.push({ id: `called:${m.id}:${k}:weapon`, label: `${m.label}: aim at their weapons`, detail: grp.ion ? "Called shot, DM−2: the drain takes her weapons' Power first" : "Called shot, DM−2: a critical hit lands on a weapon", group: "step" });
        }
      }
    }
  }
  if (s.step === "actions") {
    const c = me.crew;
    // One action each a round (Core p171): whoever is both engineer and sensor operator does one or the other.
    const both = c.engineer.name === c.sensors.name;
    if (!turn.sensors && !(both && turn.engineer) && !powerDead(me)) {
      if (!s.locks.player) out.push({ id: "lock", label: "Sensor lock", detail: `${c.sensors.name}: Electronics (sensors) 8+; DM+2 to our attacks while it holds`, group: "step", ...((me.globe?.flicker ?? 0) >= 6 ? { disabled: "Blind inside the black globe" } : bandIndex(s.range) > sensorReach(me) ? { disabled: "The sensors can't see that far" } : {}) });
      if (s.locks.pirate) out.push({ id: "breaklock", label: "Break their lock", detail: `${c.sensors.name}: opposed Electronics (sensors)`, group: "step" });
      for (const v of s.salvos.filter((x) => x.from === "pirate" && x.seen && !x.jammed)) out.push({ id: `ew:${v.id}`, label: `Jam the ${possessive(salvoFrom(s, v))} missiles (${v.missiles}, ${v.roundsLeft <= 1 ? "here next round" : `${v.roundsLeft} rounds off`})`, detail: `${c.sensors.name}: Electronics (sensors) 10+; Effect missiles lost`, group: "step" });
    }
    if (!turn.engineer && !(both && turn.sensors)) {
      for (const loc of LOCATIONS) {
        const sev = me.crits[loc] ?? 0;
        if (sev > 0 && repairable(loc, sev)) out.push({ id: `repair:${loc}`, label: `Repair: ${LOCATION_NAME[loc]} (Severity ${sev})`, detail: `${c.engineer.name}: Engineer 8+ at DM−${sev}${s.repairs[`player|${loc}`] ? `, +${s.repairs[`player|${loc}`]} for the work so far` : ""}`, group: "step" });
      }
      for (const m of me.mounts.filter((x) => x.state === "damaged" || x.state === "disabled")) out.push({ id: `fixmount:${m.id}`, label: `Repair ${m.label}`, detail: `${c.engineer.name}: Engineer 8+ at DM−${m.state === "damaged" ? 1 : 2}${s.repairs[`player|mount ${m.id}`] ? `, +${s.repairs[`player|mount ${m.id}`]} for the work so far` : ""}`, group: "step" });
      if (thrust > 0) out.push({ id: "overload", label: "Overload the drive", detail: `${c.engineer.name}: Engineer (m-drive) 10+; +1 Thrust next round, a risk to the drive`, group: "step" });
    }
    if (me.globe) {
      const f = me.globe.flicker, rate = (n: number) => (n === 0 ? "off" : n === 6 ? "full on" : `flicker ${n}`);
      for (const n of [0, 1, 2, 3, 4, 5, 6]) if (n !== f) out.push({ id: `globe:${n}`, label: `Black globe: ${rate(n)}`, detail: n === 0 ? `The capacitors discharge ${me.globe.discharge} a round (${me.globe.stored} of ${me.globe.capacity} held)` : `${n === 6 ? "Every attack absorbed; no manoeuvring, sensors or attacks" : `Attacks absorbed on ${7 - n}+; Thrust and sensors −${n}`}. The capacitors hold ${me.globe.stored} of ${me.globe.capacity}: ${me.globe.capacity - me.globe.stored + 1} damage more blows the ship apart`, group: "step" });
    }
    if (!turn.captain) out.push({ id: "rally", label: "Rally the crew", detail: `${c.leadership.name}: Leadership; its Effect adds to next round's Initiative`, group: "step" });
    // Our boarders across: they can be called back, the fight aboard her given up (the user's, 8 December 2026).
    if (s.boarding?.by === "player") out.push({ id: "pullback", label: "Pull the boarders back", detail: `They come back across and we cast off from the ${s.ships.pirate.name}: the fight aboard her is given up`, group: "step" });
    // A boarding action of ours (Core p175): alongside, docked by a Pilot check, the boarders across.
    if (!s.boarding) {
      const why = boardBlocked(s), inert = thrustNow(s, "pirate") === 0;
      const come = `${c.pilot.name}: ${inert ? "Pilot 6+ to come alongside" : "Pilot at DM−2, opposed by hers, to clamp on"}`, tubeText = inert && me.breachingTube ? " through the breaching tube (DM+1)" : "";
      const solo = pickParty(me, false), all = solo.marines ? pickParty(me, true) : solo, more = all.n > solo.n;
      const leave = (who: string[], what: string) => (who.length ? `; ${andList(who)} ${who.length === 1 ? "leaves" : "leave"} ${what}` : "");
      out.push({ id: "board", label: `Board the ${s.ships.pirate.name}${more ? " with the marines" : ""}`,
        detail: `${come}; then ${partyText(me)} go across${tubeText}, settled in 2D rounds${leave(solo.gunners, "the guns, which fire at DM−2 until they're back")}${solo.marines ? "" : leave(solo.away, "their posts to whoever stays")}`,
        group: "step", ...(why ? { disabled: why } : {}) });
      // With marines aboard, the gunners who can fight may go across with them (the user's, 5 December 2026).
      if (more) out.push({ id: "board:gunners", label: `Board the ${s.ships.pirate.name} with the marines and gunners`,
        detail: `${come}; then ${partyText(me, true)} go across${tubeText}, settled in 2D rounds. The guns they leave fire at DM−2 until they're back`,
        group: "step", ...(why ? { disabled: why } : {}) });
    }
    for (const m of me.mounts.filter((x) => x.state !== "destroyed" && x.reloading !== s.round + 1)) {
      for (const key of reloadsFor(me, m)) {
        const st = me.stores ?? { sand: 0, missiles: 0 }, what = key === "sand" ? `${st.sand} sand canisters` : `${storeOf(me, key)} ${warheadOf(key).label.toLowerCase()}s`;
        out.push({ id: `reload:${m.id}:${key}`, label: `Reload ${m.label}${key === "sand" ? " with sand" : key === "standard" || key === "t:standard" ? "" : ` with ${warheadOf(key).label.toLowerCase()}s`}`, detail: `From the magazine (${what}); it can't fire or react next round`, group: "step" });
      }
    }
  }
  out.push({ id: "done", label: "Done", detail: `End the ${STEP_NAME[s.step]} step`, group: "step" });
  // Another of their ships to aim at: our attacks, lock and called shots go at the one targeted.
  for (const p of s.wing ?? []) out.push({ id: `target:${p.key}`, label: `Target the ${p.ship.name}`,
    detail: `${p.ship.type}, ${BAND_NAME[p.range]}${p.docked ? ", docked" : ""}; hull ${p.ship.hull} of ${p.ship.hullMax}${p.fleeing ? "; running" : ""}${p.locks.player ? "; locked on" : ""}`, group: "target" });
  // Jump out (Core p171, the engineer's action in the Actions step): shown with Surrender all through the fight, not among
  // the engineer's actions where it was missed (the user's, 9 December 2026); greyed outside the Actions step.
  if (s.canJump && !s.outcome) {
    // A dogfight round has no Actions step (below): say so, not "wait for it" (the user's playtest, 14 December 2026).
    const why = jumpBlocked(s) ?? (s.dogfight?.on ? "Not in a dogfight: a dogfight round has no Actions step. Break away to Short range first, or surrender" : null) ?? (s.step !== "actions" || s.order[s.acting] !== "player" ? "In our part of the Actions step" : s.turns.player.engineer ? "The engineer has acted this round" : null);
    const across = s.boarding?.by === "player" || (s.wing ?? []).some((p) => p.boarding?.by === "player");
    out.push({ id: "jump", label: "Jump out", detail: `${me.crew.engineer.name}: the jump in a hurry, a level harder (DM−2) than usual, with the risk of a misjump; the fight ends${across ? ". Our boarders across are left behind" : ""}`, group: "always", ...(why ? { disabled: why } : {}) });
  }
  // A fight we started on a ship that only wants to get away: we can let her go. Anyone else we can only surrender to.
  // They're running: we can stop chasing (a chase at equal Thrust goes on for ever otherwise).
  // Worded for who came after whom: pirates who came for us and now break off aren't being chased (playtest: "Stop the
  // chase: they get away" read as if we'd been the chasers).
  if (anyFleeing(s) && !(s.by === "player" && allStill(s, "merchant"))) out.push({ id: "letgo", label: s.wing?.length ? "Let those running go" : "Let them go",
    detail: s.by === "player" ? "Stop the chase: they get away" : `They're breaking off: no pursuit${(!s.fleeing || (s.wing ?? []).some((p) => !p.fleeing)) ? ". The others fight on" : ", and the fight ends here"}`, group: "always" });
  if (s.by === "player" && allStill(s, "merchant")) out.push({ id: "calloff", label: "Break off the attack", detail: `Let the ${s.ships.pirate.name} go`, group: "always" });
  else if (!s.surrendered) out.push({ id: "surrender", label: "Surrender", detail: theirShips(s).some((x) => x.key === captorKey(s) && foeOf(x.kind.foe).take.arrest) ? `Cut the drive. ${complyText(s)}` : `Heave to: they board and take what they want${herToo(s)}`, group: "always", ...noSurrender(s) });
  return out;
}

/**
 * Whether a hit can be patched under fire (Core p172): only its effects, never what is destroyed (a jump drive
 * from Severity 3, the sensors at 6, the computer at Bridge 5, a fuel tank from 4). Weapons are mended mount by
 * mount; the hull, cargo and crew not at all.
 */
export function repairable(loc: Location, sev: number): boolean {
  if (loc === "hull" || loc === "cargo" || loc === "crew" || loc === "weapon") return false;
  if (loc === "jdrive") return sev < 3;
  if (loc === "sensors") return sev < 6;
  if (loc === "bridge") return sev < 5;
  if (loc === "fuel") return sev < 4;
  return true;
}

function groupOf(s: CombatState, p: Pending): WeaponGroup | undefined {
  const m = s.ships[p.from].mounts.find((x) => x.id === p.mount);
  return m && p.group !== undefined ? m.groups[p.group] : undefined;
}

// ---- Acting ------------------------------------------------------------------------

/** Apply one of the player's actions (an id from actions()), then let the fight run on until the player is needed again. */
export function act(s0: CombatState, id: string, pirates: PirateMind): CombatState {
  // Only what's on offer now: a second click on a mount that has fired, or a stale button, does nothing.
  const offered = actions(s0).find((x) => x.id === id);
  if (!offered || offered.disabled) return s0;
  const s = structuredClone(s0) as CombatState;
  if (s.outcome) return s;
  const turn = s.turns.player, me = s.ships.player;
  const [kind, a, b, c] = id.split(":");
  if (s.pending) {
    resolvePending(s, kind === "react" ? { how: a as Reaction["how"], mount: b } : { how: "none" });
    return run(s, pirates);
  }
  switch (kind) {
    case "hail":
      if (a === "comply") { say(s, "player", "We heave to.", undefined, "end"); s.outcome = "complied"; return s; }
      if (a !== "lure") say(s, "player", a === "run" ? "We run for it." : "We stand and fight.");
      s.turns.player.intent.move = a === "run" ? "open" : a === "lure" ? "hold" : "close";
      if (a === "lure") playDead(s);
      beginRound(s);
      return run(s, pirates);
    case "surrender":
      // To the law, if a ship of the law is in the fight: it boards and arrests the crew (applyOutcome, on its terms).
      focusOn(s, captorKey(s));
      s.surrendered = true;
      say(s, "player", "We signal our surrender and cut the drive.", undefined, "end");
      s.outcome = "surrendered";
      return s;
    case "letgo":
      say(s, "player", s.wing?.length ? "We let those running go." : "We let them go.", undefined, "end");
      eachEnemy(s, () => { if (s.fleeing) s.outcome = "pirates fled"; });
      return run(s, pirates);
    case "target":
      focusOn(s, a!);
      s.target = a;
      say(s, "player", `We target the ${s.ships.pirate.name}.`);
      return s;
    case "calloff":
      say(s, "player", "We break off the attack.", undefined, "end");
      s.outcome = "called off";
      return s;
    case "lure": if (a === "off") endLure(s, "We start the drive again."); else playDead(s); return s;
    case "move": turn.intent.move = a as Intent["move"]; return s;
    case "keep": turn.intent.keep = Math.max(0, turn.intent.keep + (a === "more" ? 1 : -1)); return s;
    case "aid": turn.intent.aid = !turn.intent.aid; return s;
    case "clamp": { const want = a === "gunners" ? "gunners" as const : true; turn.intent.board = turn.intent.board === want ? false : want; return s; }
    case "board": boardThem(s, a === "gunners"); return s;
    case "pullback": pullBack(s); return s;
    case "fire": case "called": {
      const m = me.mounts.find((x) => x.id === a)!;
      automate(s, "player", m);
      attack(s, "player", m, Number(b), kind === "called" ? (c as Location) : null, pirates);
      return run(s, pirates);
    }
    case "launch": {
      const m = me.mounts.find((x) => x.id === a)!;
      automate(s, "player", m);
      launch(s, "player", m, pirates, c);
      return run(s, pirates);
    }
    case "tractor": {
      const m = me.mounts.find((x) => x.id === a)!;
      automate(s, "player", m);
      tractorBeam(s, "player", m);
      return run(s, pirates);
    }
    case "breakfree": breakFree(s, "player"); return s;
    case "globe": if (me.globe!.flicker === 6 && Number(a) < 6) me.globe!.offRound = s.round + 1; me.globe!.flicker = Number(a); say(s, "player", Number(a) === 0 ? "We switch the black globe off." : Number(a) === 6 ? "We switch the black globe full on." : `The black globe flickers at rate ${a}.`); return s;
    case "lock": sensorLock(s, "player"); return s;
    case "breaklock": breakLock(s, "player"); return s;
    case "ew": jam(s, "player", a!); return s;
    case "repair": repair(s, "player", a as Location); return s;
    case "fixmount": fixMount(s, "player", a!); return s;
    case "overload": overload(s, "player"); return s;
    case "jump": jump(s); return s;
    case "rally": rally(s, "player"); return s;
    case "reload": reload(s, "player", a!, id.split(":").slice(2).join(":") || undefined); return s; // A torpedo's type has a colon of its own.
    case "done": finishPart(s); return run(s, pirates);
    default: return s;
  }
}

/** The pirates' side, played by combat/pirates.ts: called for their part of each step, and to react to attacks. */
export interface PirateMind {
  manoeuvre(s: CombatState): void;
  /** Their next attack this step, or null when they have finished firing. */
  attack(s: CombatState): { mount: string; group: number; called: Location | null; launch?: boolean; tractor?: boolean } | null;
  actions(s: CombatState): void;
  react(s: CombatState, p: Pending): Reaction;
  /** At the end of each round: whether they break off. */
  review(s: CombatState): void;
  /** Which of ours she goes for this round, where we have a ship in our charge (quarry). */
  choose?(s: CombatState): void;
  /** The ship we escort, played by her own crew (combat/targets.ts WARD) as our side. */
  ward?: Pick<PirateMind, "manoeuvre" | "attack" | "actions" | "react">;
  /** A ship we called on to heave to: whether she does (true), having said so in the log. */
  answer?(s: CombatState): boolean;
}

/**
 * A fight we start (combat/targets.ts), on a ship out of the traffic: we call on her to heave to, or open fire
 * without a word, catching her unawares: she can take no actions in the first round (Core p165). `told` is what she does
 * at that (her call for help: distress.ts). Then the rounds run as any fight's.
 */
export function playerOpens(s0: CombatState, how: "demand" | "fire", mind: PirateMind, told?: (s: CombatState) => void): CombatState {
  const s = structuredClone(s0) as CombatState;
  const them = s.ships.pirate;
  if (how === "fire") {
    say(s, "player", `We open fire on the ${them.name} without warning, at ${BAND_NAME[s.range]} range.`, undefined, "shot");
    s.surprise = "player";
    told?.(s);
  } else {
    say(s, "player", `We call on the ${them.name} (${them.type}, ${them.tons} t) to heave to, at ${BAND_NAME[s.range]} range.`, undefined, "move");
    told?.(s);
    // She heaves to; in a group, the others fight on.
    if (mind.answer) { if (mind.answer(s)) { s.outcome = "yielded"; if (!dropFocused(s)) return s; } }
    else say(s, "pirate", foeOf(s.foe).refuse ?? "They refuse.", undefined, "move");
  }
  s.turns.player.intent.move = "close";
  beginRound(s);
  return run(s, mind);
}

/** Run the fight on: the pirates' turns, salvos striking, steps ending, until the player has a choice to make. */
export function run(s: CombatState, pirates: PirateMind): CombatState {
  for (let guard = 0; guard < 1000; guard++) {
    // One of theirs out of it, with others left: she leaves the fight, and it goes on.
    if (s.outcome) { if (ENEMY_OUT.has(s.outcome) && dropFocused(s)) continue; break; }
    if (s.pending || s.step === "hail") break;
    if (s.reviewDue) { s.reviewDue = false; eachEnemy(s, () => atQuarry(s, () => pirates.review(s))); continue; }
    // Salvos that arrive this round strike at the start of the Attack step.
    if (s.step === "attack") {
      const due = s.salvos.find((v) => v.roundsLeft <= 0 && !s.struck.includes(v.id));
      if (due) {
        const k = due.foe ?? s.focus ?? "e0";
        if (!inFight(s, k)) { s.salvos = s.salvos.filter((v) => v !== due); continue; }
        focusOn(s, k);
        strike(s, due, pirates);
        continue;
      }
      const hers = wardIn(s) ? s.ward!.salvos.find((v) => v.roundsLeft <= 0 && !s.struck.includes(v.id)) : undefined;
      if (hers) {
        if (!inFight(s, hers.foe ?? "e0")) { s.ward!.salvos = s.ward!.salvos.filter((v) => v !== hers); continue; }
        focusOn(s, hers.foe ?? "e0");
        inWard(s, () => strike(s, hers, pirates));
        continue;
      }
    }
    const side = s.order[s.acting]!;
    // Caught unawares (Core p165): no actions in the first round; the part is passed over.
    if (side === "player") { if (surprised(s, "player")) { finishPart(s); continue; } aim(s); return s; }
    if (side === WARD_KEY) { if (!wardIn(s) || !wardPart(s, pirates)) finishPart(s); continue; }
    // One of theirs gone since the order was set: her part is skipped.
    if (!inFight(s, side)) { finishPart(s); continue; }
    focusOn(s, side);
    if (surprised(s, "pirate")) { finishPart(s); continue; }
    if (s.step === "manoeuvre" || s.step === "dogfight") { if (s.tractor?.by === "player") breakFree(s, "pirate"); if (wardIn(s)) pirates.choose?.(s); atQuarry(s, () => pirates.manoeuvre(s)); }
    else if (s.step === "attack") {
      let fired = false;
      atQuarry(s, () => {
        const next = s.docked || s.surrendered ? null : pirates.attack(s);
        if (!next) return;
        const m = s.ships.pirate.mounts.find((x) => x.id === next.mount)!;
        if (next.tractor) tractorBeam(s, "pirate", m);
        else if (next.launch) launch(s, "pirate", m, pirates); else attack(s, "pirate", m, next.group, next.called, pirates);
        fired = true;
      });
      if (fired) continue;
    } else if (s.step === "actions") atQuarry(s, () => pirates.actions(s));
    finishPart(s);
  }
  return s;
}

/** The side acting has finished its part of the step: on to the other, or the next step. */
function finishPart(s: CombatState): void {
  if (s.acting < s.order.length - 1) { s.acting++; return; }
  s.acting = 0;
  if (s.step === "manoeuvre" || s.step === "dogfight") {
    // Each of theirs against us: our movement counts against each (our own part, the aid to the gunners, once).
    let first = true;
    const dog = s.step === "dogfight";
    eachEnemy(s, () => { if (dog) resolveDogfight(s); else resolveMovement(s, first); first = false; });
    if (s.outcome) return;
    // And each of theirs against the ship we escort.
    first = true;
    if (wardIn(s)) eachEnemy(s, () => inWard(s, () => { resolveMovement(s, first); first = false; }));
    partedNow(s);
    if (s.outcome) return;
    s.step = "attack"; s.struck = [];
  }
  // A dogfight round has no Actions step: six seconds is no time for repairs, locks or a jump.
  else if (s.step === "attack") { if (s.dogfight?.on) endRound(s); else s.step = "actions"; }
  else if (s.step === "actions") endRound(s);
}

/** Missiles not yet seen may be picked up at the start of each round: Average (8+) Electronics (sensors) (Core p173). */
function spot(s: CombatState): void {
  for (const v of s.salvos.filter((x) => !x.seen && (x.foe ?? s.focus) === s.focus)) {
    const tgt = s.ships[other(v.from)], c = tgt.crew.sensors;
    const r = check(s, c.name, "Electronics (sensors): spot incoming missiles", [{ label: "Electronics + INT", dm: c.dm }, { label: "sensor suite", dm: tgt.sensorDM }, sensorsHit(tgt)], 8);
    if (r.effect! >= 0) { v.seen = true; say(s, other(v.from), `${c.name} picks up ${plural(v.missiles, "missile")} inbound.`, r, "missile"); }
  }
}

function beginRound(s: CombatState): void {
  delete s.roundTimed;
  s.round++;
  if (s.round === 1) rollInitiative(s);
  else orderBy(s);
  if (s.round === 1 && s.surprise) say(s, "both", s.surprise === "pirate" ? "Caught unawares: we can take no actions this round." : "Caught unawares: they can take no actions this round.", undefined, "move");
  const keep = s.turns.player.intent;
  s.turns.player = freshTurn();
  // A turret reloaded in the last Actions step is busy this round: no attacks, no reactions (Core p172).
  for (const m of s.ships.player.mounts) if (m.reloading === s.round) s.turns.player.used.push(m.id);
  // The player's last choice of movement carries over (Done keeps it), with the Thrust held back clipped to what there is;
  // caught unawares, the ship does nothing this round.
  s.turns.player.intent = surprised(s, "player") ? { move: "hold", keep: 0, aid: false }
    : { move: keep.move, keep: Math.min(keep.keep, thrustNow(s, "player")), aid: false, ...(keep.board ? { board: keep.board } : {}) };
  // Within Close or Adjacent, ships that can both manoeuvre dogfight (Core pp173-174): all of theirs, or none.
  if (wardIn(s)) inWard(s, () => { s.turns.player = freshTurn(); for (const m of s.ships.player.mounts) if (m.reloading === s.round) s.turns.player.used.push(m.id); });
  const was = !!s.dogfight?.on;
  let on = true;
  eachEnemy(s, () => {
    s.turns.pirate = freshTurn();
    spot(s);
    inWard(s, () => spot(s));
    // Their black globe, if they have one: flickering at rate 3 while the capacitors have room, else off (house rule).
    const pg = s.ships.pirate.globe;
    if (pg) pg.flicker = pg.stored < pg.capacity * 0.5 ? 3 : 0;
    for (const m of s.ships.pirate.mounts) if (m.reloading === s.round) s.turns.pirate.used.push(m.id);
    if (!inDogfight(s)) on = false;
  });
  if (on && !was) say(s, "both", s.wing?.length ? "All of them inside 10 km: a dogfight, in six-second rounds, pilot against pilot." : "Inside 10 km: a dogfight, in six-second rounds, pilot against pilot.", undefined, "move");
  if (!on && was) say(s, "both", "Out of the dogfight: back to six-minute rounds.", undefined, "move");
  eachEnemy(s, () => {
    const had = s.dogfight?.on ? s.dogfight : null;
    s.dogfight = on ? { on: true, winner: had ? had.winner : null, margin: had ? had.margin : 0 } : { on: false, winner: null, margin: 0 };
  });
  s.step = on ? "dogfight" : "manoeuvre";
  s.acting = 0;
}

/** Whether the ships are dogfighting: not while a ship in our charge is in it, minutes away from us (house rule); within Close or Adjacent, not docked, and both still able and willing to manoeuvre. */
function inDogfight(s: CombatState): boolean {
  return !wardIn(s) && (s.range === "close" || s.range === "adjacent") && !s.docked && !s.surrendered && thrustNow(s, "player") > 0 && thrustNow(s, "pirate") > 0;
}

/** Dogfighting DMs for a ship's size (Core p174): -1 from 50 tons, -2 from 100, and -1 more for every 100 tons beyond. */
function sizeDM(tons: number): number {
  return tons >= 100 ? -2 - Math.floor((tons - 100) / 100) : tons >= 50 ? -1 : 0;
}

/**
 * A dogfight round (Core p174): opposed Pilot checks, +1 for each point of Thrust put into the dogfight (what
 * isn't kept back for evasive action), the size DMs, and last round's winner adding their margin. The winner
 * gets DM+2 to attacks this round and the loser DM-2; on a draw fixed mounts can't bear. Breaking away (to Short)
 * needs more Thrust than the enemy, or the enemy letting you go. The winner chooses Close or Adjacent, and pirates
 * who win with more Thrust than their target clamp on (High Guard p125).
 */
function resolveDogfight(s: CombatState): void {
  const df = s.dogfight!;
  const T = { player: thrustNow(s, "player"), pirate: thrustNow(s, "pirate") };
  /** The Thrust a side keeps back for evasion this round (its intent, as far as its Thrust allows), set on its turn. */
  const keepEvade = (side: Side): number => (s.turns[side].evade = Math.min(s.turns[side].intent.keep, T[side]));
  const dms = (side: Side) => {
    const kept = keepEvade(side);
    return [
      { label: "Pilot + DEX", dm: s.ships[side].crew.pilot.dm },
      { label: `${s.ships[side].tons} tons`, dm: sizeDM(s.ships[side].tons) },
      { label: "Thrust put in", dm: T[side] - kept },
      { label: "last round's lead", dm: df.winner === side ? df.margin : 0 },
      // Several of theirs in the dogfight (they all are, or none is): DM-1 to ours for each after the first (Core p174).
      { label: "more enemies in the dogfight", dm: side === "player" ? -(s.wing?.length ?? 0) : 0 },
      ...mdriveDM(s.ships[side]), radDM(s.ships[side]),
    ];
  };
  // Caught unawares in the first round, a side takes no actions or reactions (Core p165): it doesn't contest the
  // dogfight, so the other side has the edge this round, with no lead carried on, and it can't break away.
  const caught: Side | null = surprised(s, "player") ? "player" : surprised(s, "pirate") ? "pirate" : null;
  const intent = { player: s.turns.player.intent, pirate: s.turns.pirate.intent };
  if (caught) {
    const w = other(caught);
    keepEvade(w); s.turns[caught].evade = 0;
    df.winner = w; df.margin = 0;
    say(s, "both", `${caught === "player" ? "Caught unawares, we can't contest it" : "Caught unawares, they can't contest it"}: ${w === "player" ? `${s.ships.player.crew.pilot.name} has the edge` : "they have the edge"} this round, DM+2 to the winner's attacks, DM−2 to the loser's.`, undefined, "move");
  } else {
  const a = check(s, s.ships.player.crew.pilot.name, "Pilot: dogfight", dms("player"), 8);
  const b = check(s, s.ships.pirate.crew.pilot.name, "Pilot: dogfight", dms("pirate"), 8);
  const diff = a.total - b.total;
  // The lead carried into the next round is this round's own difference, without the lead it was given (it doesn't snowball).
  const lead = df.winner === "player" ? df.margin : df.winner === "pirate" ? -df.margin : 0, own = diff - lead;
  df.winner = diff > 0 ? "player" : diff < 0 ? "pirate" : null;
  df.margin = df.winner === "player" ? Math.max(0, own) : df.winner === "pirate" ? Math.max(0, -own) : 0;
  // Whose total is whose: the roll shown under it is ours against the 8 the check needs (the user's playtest, 14 December
  // 2026: "7 against 6" over "6 against 8").
  say(s, "both", df.winner ? `${df.winner === "player" ? `${s.ships.player.crew.pilot.name} outflies them` : "They outfly us"} (ours ${a.total}, theirs ${b.total}): DM+2 to the winner's attacks, DM−2 to the loser's.` : `Neither pilot gains the edge (${a.total} each): fixed mounts can't bear this round.`, a, "move");
  }
  // Breaking away: more Thrust than the other, or the other letting you go (as one with no gun left to hold you with does).
  const armed = (side: Side) => s.ships[side].mounts.some((m) => canFire(s.ships[side], m) && m.groups.some((g) => !g.sand));
  for (const side of ["player", "pirate"] as Side[]) {
    if (intent[side].move !== "open" || side === caught) continue;
    const o = other(side);
    if (T[side] > T[o] || intent[o].move === "open" || !armed(o)) {
      s.range = "short"; s.bank = 0; s.moved = s.minutes;
      say(s, side, `${side === "player" ? "We break" : "They break"} out of the dogfight: the range opens to Short.`, undefined, "move");
      return;
    }
    say(s, side, `${side === "player" ? "We try" : "They try"} to break away but can't outrun ${side === "player" ? "them" : "us"}.`, undefined, "move");
  }
  if (!df.winner) return;
  const w = intent[df.winner], was = s.range;
  if (w.move === "close" && s.range === "close") s.range = "adjacent";
  else if (w.move === "open" && s.range === "adjacent") s.range = "close";
  if (s.range !== was) { s.moved = s.minutes; say(s, df.winner, `${df.winner === "player" ? "We take" : "They take"} it to ${BAND_NAME[s.range]}.`, undefined, "move"); }
  // Pirates who win alongside, with more Thrust than their target, clamp on: one ship at a time, as dock() has it.
  if (df.winner === "pirate" && intent.pirate.board && s.range === "adjacent" && T.pirate > T.player && !(s.wing ?? []).some((p) => p.docked)) {
    s.docked = true; s.moved = s.minutes;
    say(s, "pirate", "They match every turn and clamp on.", undefined, "dock");
  }
  // Ours the same (High Guard p125): the boarders go across at once, the fight aboard settled in 2D rounds.
  if (df.winner === "player" && intent.player.board && s.range === "adjacent" && !clampBlocked(s)) {
    const gunners = intent.player.board === "gunners";
    s.docked = true; s.moved = s.minutes;
    s.turns.player.intent.board = false;
    say(s, "player", `${s.ships.player.crew.pilot.name} matches every turn and clamps on to the ${s.ships.pirate.name}.`, undefined, "dock");
    launchBoarders(s, false, gunners);
  }
}

function endRound(s: CombatState): void {
  // Six minutes a round, or six seconds in a dogfight (Core p174).
  const length = roundMinutes(s);
  s.minutes = Math.round((s.minutes + length) * 10) / 10;
  s.roundTimed = true;
  sideTick(s, "player", length);
  inWard(s, () => sideTick(s, "player", length));
  fly(s);
  inWard(s, () => fly(s));
  // Each of theirs: her own round's end, against us.
  eachEnemy(s, () => {
    sideTick(s, "pirate", length);
    clinch(s);
    if (s.outcome) return;
    inWard(s, () => clinch(s));
    if (s.outcome) return;
    // A ship with no thrust can't run: she drifts where she is until she's dealt with (playtest, 14 December 2026: a
    // corsair at Thrust 0, her jump drive out, "ran" and got away, twice).
    const adrift = thrustNow(s, "pirate") <= 0;
    // Pirates on the run with nobody after them are soon gone (the fight needn't wait for Distant).
    if (s.fleeing && !s.docked && !s.dogfight?.on && !adrift) {
      s.unchased = s.turns.player.intent.move === "close" ? 0 : s.unchased + 1;
      if (s.unchased >= 2) { say(s, "pirate", "They run, and nobody follows: they're soon off the scopes.", undefined, "end"); s.outcome = "pirates fled"; return; }
    }
    // Running, chased by a ship as fast as she is, with nobody landing a hit: the chase can't end, so after ten rounds she
    // slips away (house rule: a stalemate would otherwise last for ever).
    const gained = Math.max(s.moved, elsewhere(s)?.moved ?? 0) >= s.minutes - length - 1e-9;
    // A hit the armour stops altogether is logged as a miss, and gets nobody anywhere.
    const struck = s.log.some((l) => l.round === s.round && (l.fx === "hit" || l.fx === "crit") && (l.foe ?? s.focus) === s.focus);
    s.stale = gained || s.docked || elsewhere(s)?.docked || struck || (!s.fleeing && s.foe === "merchant") ? 0 : (s.stale ?? 0) + 1;
    // Thirty rounds with nobody hurt and nobody moving in: two wrecks neither of which can reach the other, or a gun that
    // can't get through the armour. They drift apart (house rule, as below; not from a merchant, who is ours to deal with).
    if (!s.fleeing && s.stale >= 30) { say(s, "pirate", "Nobody can finish it: the ships drift apart, and they're lost to the scopes.", undefined, "end"); s.outcome = "pirates fled"; return; }
    if (s.fleeing && !s.docked && !adrift) {
      if (s.stale >= 10) { say(s, "pirate", "Neither ship gains on the other, and nobody lands a hit: in the end they slip away.", undefined, "end"); s.outcome = "pirates fled"; return; }
    }
    checkEnd(s);
  });
  if (s.outcome) return;
  beginRound(s);
  s.rally.player = 0;
  eachEnemy(s, () => { s.rally.pirate = 0; });
  inWard(s, () => { s.rally.player = 0; });
  s.reviewDue = true;
}

/**
 * Missiles in flight, a round nearer. They are minutes away: a six-second round doesn't bring them nearer. Every five
 * rounds of flight a missile salvo thins to half (High Guard p37); torpedoes and long range missiles don't.
 */
function fly(s: CombatState): void {
  if (!s.dogfight?.on) for (const v of s.salvos) {
    v.roundsLeft--;
    v.flown = (v.flown ?? 0) + 1;
    const w = warheadOf(v.warhead);
    if (v.flown % 5 === 0 && !w.torpedo && !w.longRange && v.missiles > 1) { v.missiles = Math.floor(v.missiles / 2); say(s, v.from, `Five rounds out, guidance fails on half the salvo: ${v.missiles} left.`, undefined, "missile"); }
  }
  s.salvos = s.salvos.filter((v) => v.missiles > 0 && v.roundsLeft > -1);
}

/** Held together at the round's end, by a tractor beam or a boarding: what comes of it. */
function clinch(s: CombatState): void {
  // A tractor beam lets go when its bay can't hold any longer, or the range opens past Short.
  if (s.tractor) {
    const h = s.ships[s.tractor.by], m = h.mounts.find((x) => x.id === s.tractor!.mount);
    if (!m || !canFire(h, m) || bandIndex(s.range) > bandIndex("short")) { say(s, s.tractor.by, "The tractor beam lets go.", undefined, "move"); s.tractor = undefined; }
  }
  // Boarding under way: a round nearer the fight being settled.
  if (s.boarding && --s.boarding.rounds <= 0) settleBoarding(s);
  // A countdown each round after the one it began in (that round's line already gives the count).
  else if (s.boarding && s.boarding.since !== s.round) {
    boardingBeat(s);
  }
}

/** A side's own end of the round: an ion drain clearing, an overload's Thrust, patches giving way, fuel leaking, a black globe discharging. */
function sideTick(s: CombatState, side: Side, length: number): void {
  {
    // An ion drain wears off once its round is done (High Guard p30).
    const sh0 = s.ships[side];
    if (sh0.ionDrain) {
      const all = sh0.ions ?? [{ drain: sh0.ionDrain, until: sh0.ionUntil ?? 0 }], live = all.filter((d) => d.until > s.round);
      if (!live.length) {
        delete sh0.ionDrain; delete sh0.ionUntil; delete sh0.ions; delete sh0.ionKeep;
        say(s, side, `${side === "player" ? "Our" : "Their"} power comes back as the ion surge clears.`);
      } else if (live.length < all.length) {
        sh0.ions = live;
        sh0.ionDrain = live.reduce((t, d) => t + d.drain, 0);
        sh0.ionUntil = Math.max(...live.map((d) => d.until));
        say(s, side, `Some of ${side === "player" ? "our" : "their"} power comes back as an ion surge clears: ${sh0.ionDrain} still drained.`);
      }
    }
    // An overloaded drive gives its Thrust in the round after the check (Core p171).
    const o = s.overload[side];
    o.thrust = o.next ?? 0;
    o.next = 0;
    // Patches made under fire give way after 1D hours (Core p172): the hit is back.
    const sh = s.ships[side];
    for (const m of sh.mounts) {
      if (m.patchUntil === undefined || m.patchUntil > s.minutes || !m.patchedFrom) continue;
      m.state = m.patchedFrom; delete m.patchedFrom; delete m.patchUntil;
      say(s, side, `${side === "player" ? "Our" : "Their"} patch on ${m.label} gives way: ${m.state === "damaged" ? "damaged" : "out"} again.`, undefined, "crit");
    }
    // Fuel leaking (Core p170): Severity 1, 1D tons an hour (a tenth of that a round); Severity 2, 1D tons a round.
    const leak = sh.crits.fuel ?? 0;
    if (sh.fuelTons && (leak === 1 || leak === 2)) {
      const tons = (leak === 1 ? d6(s) / 10 : d6(s)) * (length / 6);
      sh.fuelLost = Math.min(1, sh.fuelLost + tons / sh.fuelTons);
    }
    for (const [loc, until] of Object.entries(sh.patchUntil ?? {}) as [Location, number][]) {
      if (until > s.minutes) continue;
      delete sh.patchUntil![loc];
      if (loc === "armour") armourPatchGone(sh);
      sh.crits[loc] = Math.max(sh.crits[loc] ?? 0, sh.patched?.[loc] ?? 1);
      if (loc === "sensors" && sh.crits[loc]! >= 2) s.locks[side] = false;
      say(s, side, `${side === "player" ? "Our" : "Their"} patch on the ${LOCATION_NAME[loc].toLowerCase()} gives way: Severity ${sh.crits[loc]} again.`, undefined, "crit");
    }
  }
  // A black globe switched off discharges its capacitors (High Guard p43).
  const g = s.ships[side].globe;
  if (g && g.flicker === 0 && g.stored > 0) g.stored = Math.max(0, g.stored - g.discharge);
}

// ---- Manoeuvre --------------------------------------------------------------------

/** Both ships' Thrust on movement, netted and banked against the band's cost (Core p165). */
function resolveMovement(s: CombatState, first = true): void {
  // One of theirs clamped to the other of ours, or held by her beam, goes nowhere.
  const held = elsewhere(s), stuck = !!held && (held.docked || held.tractor?.by === "player");
  const thrust = { player: thrustNow(s, "player"), pirate: stuck ? 0 : thrustNow(s, "pirate") };
  // She's after the other of ours: she comes on towards this one too, beside her, but doesn't follow if this one runs.
  const follows = !(leftAlone(s) && s.turns.player.intent.move === "open");
  let net = 0, tow = 0;
  for (const side of ["player", "pirate"] as Side[]) {
    const t = s.turns[side].intent, spend = Math.max(0, thrust[side] - t.keep - (t.aid ? 1 : 0));
    // Any Thrust not spent on movement or aiding the gunners can dodge (Core pp166, 171). Ours is worked out once, against the first of theirs.
    if (side === "pirate" || first) s.turns[side].evade = Math.max(0, thrust[side] - (t.move === "hold" ? 0 : spend) - (t.aid ? 1 : 0));
    net += t.move === "close" ? (side === "player" || follows ? spend : 0) : t.move === "open" ? -spend : 0;
    // Holding the other in a tractor beam: she moves as the holder wants, as if with Thrust 1 (High Guard p34).
    if (s.tractor?.by === side) tow = t.move === "close" ? 1 : t.move === "open" ? -1 : 0;
    if (t.aid && thrust[side] > 0 && (side === "pirate" || first)) {
      const c = s.ships[side].crew.pilot;
      const r = check(s, c.name, "Pilot: aid the gunners", [{ label: "Pilot + DEX", dm: c.dm }, ...mdriveDM(s.ships[side])], 8);
      s.turns[side].aidDM = chainDM(r.effect!);
      say(s, side, `${c.name} steadies the ship for the gunners: DM${signed(s.turns[side].aidDM)} to this round's attacks.`, r);
    }
  }
  if (s.docked) { s.bank = 0; return; }
  // The two held together by a tractor beam: the range changes only as the holder tows her, at Thrust 1.
  if (s.tractor) net = tow;
  // Thrust builds up over rounds (Core p166); it is lost only when the movement turns the other way.
  if (net !== 0) s.bank = Math.sign(net) !== Math.sign(s.bank) ? net : s.bank + net;
  const was = s.range;
  for (;;) {
    const cost = MOVE_COST[s.range];
    if (s.bank > 0 && s.range !== "adjacent" && s.bank >= cost) { s.bank -= cost; s.range = BANDS[bandIndex(s.range) - 1]!; continue; }
    if (s.bank < 0 && -s.bank >= cost) {
      if (s.range === "distant") { lostContact(s); return; }
      s.bank += cost; s.range = BANDS[bandIndex(s.range) + 1]!; continue;
    }
    break;
  }
  // Alongside, there's nowhere closer to go: Thrust spent closing in only holds the range.
  if (s.range === "adjacent" && s.bank > 0) s.bank = 0;
  // Thrust gained on a ship is getting nearer to her, though the next band is rounds off (playtest, 17 December 2026: a
  // slower ship at Very Long range always slipped away, "neither gaining", at 11 of 25).
  if (net > 0 && s.bank > 0) s.moved = s.minutes;
  if (s.range !== was) s.moved = s.minutes;
  if (s.range !== was && bandIndex(s.range) < bandIndex(was)) delete s.away;
  if (s.forWard) { if (s.range !== was) say(s, "both", `The ${s.ships.pirate.name} and the ${s.ships.player.name} are ${bandIndex(s.range) < bandIndex(was) ? "closer" : "further apart"}: ${BAND_NAME[s.range]}.`, undefined, "move"); }
  else if (s.range !== was) say(s, "both", `The range ${bandIndex(s.range) < bandIndex(was) ? "closes" : "opens"} to ${BAND_NAME[s.range]}.`, undefined, "move");
  else if (net && s.bank) say(s, "both", `${net > 0 ? "Closing" : "Opening"}: ${Math.abs(s.bank)} of ${MOVE_COST[s.range]} Thrust to the next band.`, undefined, "move");
  // Locks lost when the range opens past what a damaged sensor suite can see.
  for (const side of ["player", "pirate"] as Side[]) if (s.locks[side] && bandIndex(s.range) > sensorReach(s.ships[side])) { s.locks[side] = false; say(s, side, `${side === "player" ? "Our" : "Their"} sensor lock is lost at this range.`); }
}

function lostContact(s: CombatState): void {
  // With a ship in our charge, one of ours out of sight isn't the end of it: it is when every one of theirs has lost her (partedNow).
  if (s.forWard || (wardIn(s) && !s.fleeing)) { s.away = true; s.bank = 0; return; }
  say(s, "both", "The range opens beyond Distant: contact is lost.", undefined, "end");
  s.outcome = s.fleeing ? "pirates fled" : "escaped";
}

/** A damaged manoeuvre drive's DM−1 to every check to control the ship (Core p170). */
const mdriveDM = (sh: CombatShip) => ((sh.crits.mdrive ?? 0) >= 1 ? [{ label: "drive damaged", dm: -1 }] : []);

// ---- Attacks ----------------------------------------------------------------------

export interface Reaction { how: "none" | "evade" | "sand" | "pd" | "repulse" | "screen" | "antitorp"; mount?: string }

/** Declare an attack by a mount: the target reacts (the player is asked; the pirates decide), then it is rolled. */
function attack(s: CombatState, side: Side, m: Mount, group: number, called: Location | null, pirates: PirateMind): void {
  s.turns[side].used.push(m.id);
  if (side === "player" && !s.forWard) { s.fired = true; endLure(s, "Our guns give us away."); }
  s.first ??= side;
  if (m.shots !== undefined) m.shots = Math.max(0, m.shots - 1);
  const p: Pending = { from: side, mount: m.id, group, called };
  // The player reacts first (actions() offers the choices); caught unawares, nobody reacts in the first round.
  if (side === "pirate") {
    if (surprised(s, "player")) resolvePending(s, { how: "none" }, p);
    else if (s.forWard) resolvePending(s, pirates.ward?.react(s, p) ?? { how: "none" }, p);
    else s.pending = p;
    return;
  }
  resolvePending(s, surprised(s, "pirate") ? { how: "none" } : pirates.react(s, p), p);
}

/** A side caught unawares, in the first round: it takes no actions, and doesn't react (Core p165). */
function surprised(s: CombatState, side: Side): boolean {
  return s.round === 1 && !!s.surprise && s.surprise !== side;
}

/** Roll an attack, the target's reaction applied: hit, damage, critical hits. */
function resolvePending(s: CombatState, re: Reaction, p0?: Pending): void {
  const p = p0 ?? s.pending!;
  s.pending = null;
  if (p.salvo) { strikeResolve(s, s.salvos.find((v) => v.id === p.salvo)!, re); return; }
  const side = p.from, tgt = other(side), sh = s.ships[side], target = s.ships[tgt], evade = runs(s, target).evade;
  const m = sh.mounts.find((x) => x.id === p.mount)!, g = m.groups[p.group!]!;
  const gunner = gunnerOf(s, side, m);
  const dms = [
    { label: "Gunner + DEX", dm: gunner.dm },
    ...acrossDM(s, side, gunner),
    { label: `${BAND_NAME[s.range]} range`, dm: RANGE_DM[s.range] },
    { label: g.label, dm: g.hitDM },
    { label: "target's size", dm: Math.min(6, Math.floor(target.tons / 1000)) },
    { label: "sensor lock", dm: s.locks[side] ? 2 : 0 },
    { label: "pilot's aid", dm: s.turns[side].aidDM },
    { label: "called shot", dm: p.called ? -2 : 0 },
    { label: "weapon damaged", dm: m.state === "damaged" ? -1 : 0 },
    { label: "dogfight", dm: s.dogfight?.on && s.dogfight.winner ? (s.dogfight.winner === side ? 2 : -2) : 0 },
    // Ship software (softwareDMs); the target's Evade against it.
    ...softwareDMs(s, side, m),
    ...(evade ? [{ label: `target's Evade/${evade}`, dm: -evade }] : []),
    ...heavyDMs(s, side, m, g), radDM(sh),
    ...(target.globe?.offRound === s.round ? [{ label: "her vector tracked under the globe", dm: 2 }] : []),
  ];
  let sandArmour = 0;
  if (re.how === "evade" && s.turns[tgt].evade > 0) {
    s.turns[tgt].evade--;
    dms.push({ label: "evasive action", dm: -Math.max(0, target.crew.pilot.skill) });
    say(s, tgt, `${target.crew.pilot.name} throws the ship into evasive action.`);
  }
  if (re.how === "sand" && g.laser && !s.turns[tgt].used.includes(re.mount!) && (target.noSandUntil ?? 0) < s.round) sandArmour = sand(s, tgt, re.mount!);
  const r = check(s, gunner.name, `${g.label} at ${tgt === "player" ? "us" : "them"}`, dms, 8);
  if (r.effect! < 0) { say(s, side, `${sh.name === s.ships.player.name ? "Our" : "Their"} ${g.label.toLowerCase()} misses.`, r, "miss", { what: "fire", beam: true }); return; }
  const dice = roll(s, g.dice), extra = (g.count - 1) * g.dice;
  // A black globe takes the whole blow into its capacitors (High Guard p42).
  if (absorbed(s, tgt, (sum(dice) + extra + r.effect!) * g.multiple, `${side === "player" ? "our" : "their"} ${g.label.toLowerCase()}`)) return;
  if (g.ion) {
    // Ion (High Guard p30): armour ignored, the damage taken off the target's Power until she has finished her next
    // actions (drainIon), or for D3 rounds on an Effect of 6+.
    const drain = (sum(dice) + extra + r.effect!) * g.multiple;
    const rounds = r.effect! >= 6 ? Math.ceil(d6(s) / 2) : 1;
    drainIon(s, tgt, drain, rounds, p.called ?? null);
    const left = ionPower(target);
    const dark = left ? target.mounts.length - Math.round(left.weapons * target.mounts.length) : 0;
    say(s, side, `${side === "player" ? "Our" : "Their"} ion cannon hits: ${drain} Power drained${target.power ? ` of ${Math.round(target.power.available)}` : ""}${rounds > 1 ? `, for ${rounds} rounds` : ""}.${left ? ` ${tgt === "player" ? "Our" : "Their"} ${left.drive <= 0 ? "drive goes dead" : left.drive < target.thrust ? `drive drops to Thrust ${left.drive}` : "drive holds"}${dark >= target.mounts.length ? " and the guns go dark" : dark ? `, and ${dark} of ${target.mounts.length} mounts lose power` : ""}.` : ""}`, r, "hit", { what: "fire", beam: true, struck: true });
    return;
  }
  // Armour: a meson gun ignores it; a spinal particle or railgun loses a share of its damage a point instead (High Guard p36).
  const raw = sum(dice) + extra + r.effect!;
  const armour = g.meson || g.armourPct ? 0 : Math.max(0, target.armour + sandArmour - g.ap);
  const pct = g.armourPct ? Math.min(100, g.armourPct * (target.armour + sandArmour)) : 0;
  let before = pct ? Math.round(raw * (1 - pct / 100)) : Math.max(0, raw - armour);
  // Screens angled against it (High Guard p41): a meson screen against a meson gun, a nuclear damper against a fusion weapon.
  const screen = re.how === "screen" ? screenOff(s, tgt, g.meson ? "meson" : g.fusion ? "damper" : null) : null;
  if (screen) before = Math.max(0, before - screen.cut);
  const dmg = before * g.multiple;
  say(s, side, `${side === "player" ? "Our" : "Their"} ${g.label.toLowerCase()} hits: ${sum(dice)}${extra ? ` + ${extra}` : ""} + ${r.effect} Effect${g.meson ? " (armour no use against it)" : pct ? ` − ${pct}% for armour` : ` − ${armour} armour${sandArmour ? ` (${target.armour} + ${sandArmour} sand${g.ap ? `, less ${g.ap} AP` : ""})` : ""}`}${screen ? ` − ${screen.cut} screened` : ""} = ${dmg} damage${g.multiple > 1 ? ` (×${g.multiple})` : ""}.`, r, dmg ? "hit" : "miss", { what: "fire", beam: true, ...(dmg ? { struck: true, dmg } : {}) });
  if (g.laser && dmg > 0) target.lasered = true;
  damage(s, tgt, dmg, r.effect! >= 6 && dmg > 0 ? r.effect! - 5 : 0, p.called ?? null, g.radiation && !screen?.clean ? (g.meson ? "meson" : "radiation") : undefined);
}

/**
 * Screens angled against an attack (High Guard p41): a Gunner (screen) check, once a round; on success the damage
 * after armour is cut by the screens' dice × the Effect (meson screens 2D × 10 each, nuclear dampers 2D each), and
 * the Radiation trait goes. Null if the ship has none of the right kind, or has angled them already.
 */
function screenOff(s: CombatState, side: Side, kind: "meson" | "damper" | null, destructive = false): { cut: number; clean: boolean } | null {
  const sh = s.ships[side], n = kind ? sh.screens?.[kind] ?? 0 : 0;
  if (!kind || !n || s.turns[side].screened) return null;
  // Against Destructive warheads, nuclear dampers count in fives: 1DD each five (High Guard p41).
  if (destructive && n < 5) return null;
  s.turns[side].screened = true;
  const c = sh.crew.screens ?? sh.crew.gunners.find((x) => !!x) ?? sh.crew.pilot;
  const r = check(s, c.name, "Gunner (screen): angle the screens", [{ label: "Gunner + DEX", dm: c.dm }, ...acrossDM(s, side, c), radDM(sh)], 8);
  if (r.effect! < 0) { say(s, side, `${c.name} can't bring the ${kind === "meson" ? "meson screens" : "nuclear dampers"} to bear.`, r); return null; }
  const cut = (destructive ? sum(roll(s, Math.floor(n / 5))) * 10 : sum(roll(s, 2 * n)) * (kind === "meson" ? 10 : 1)) * r.effect!;
  say(s, side, `${c.name} angles the ${kind === "meson" ? "meson screen" : "nuclear damper"}${n > 1 ? "s" : ""}: ${cut} damage stopped, and no radiation.`, r);
  return { cut, clean: true };
}

/**
 * A black globe (High Guard pp42-43): full on, it takes every attack; flickering, an attack on 1D at or over 7 −
 * the flicker rate. What it takes goes into the capacitors, the whole of it; past what they hold, the ship explodes.
 */
function absorbed(s: CombatState, side: Side, dmg: number, what: string): boolean {
  const g = s.ships[side].globe;
  if (!g || g.flicker <= 0) return false;
  if (g.flicker < 6 && d6(s) < 7 - g.flicker) return false;
  g.stored += dmg;
  if (g.stored > g.capacity) {
    say(s, side, `The black globe takes ${what} (${dmg}), past what the capacitors hold: ${side === "player" ? "our" : "their"} ship blows apart.`, undefined, "end", { what: "wreck" });
    s.ships[side].hull = 0;
    s.outcome = side === "player" ? "destroyed" : "pirates destroyed";
    if (side === "pirate") strandBoarders(s, "lost with her");
    return true;
  }
  say(s, side, `The black globe swallows ${what}: ${dmg} into the capacitors (${g.stored} of ${g.capacity}).`, undefined, "miss");
  return true;
}

/** Sand against a laser (Core p171): a Gunner check; 1D + Effect more armour against this attack. */
function sand(s: CombatState, side: Side, mountId: string): number {
  const sh = s.ships[side], m = sh.mounts.find((x) => x.id === mountId)!;
  const g = gunnerOf(s, side, m);
  if (!s.turns[side].sanded.includes(m.id)) s.turns[side].sanded.push(m.id);
  m.sand--;
  const r = check(s, g.name, "Gunner: sand", [{ label: "Gunner + DEX", dm: g.dm }, ...acrossDM(s, side, g)], 8);
  if (r.effect! < 0) { say(s, side, `${possessive(g.name)} sand cloud goes wide.`, r, "sand"); return 0; }
  const add = d6(s) + r.effect!;
  say(s, side, `${g.name} fills the path with sand: +${add} armour against this shot.`, r, "sand");
  return add;
}

// ---- Missiles ----------------------------------------------------------------------

/** What a mount has loaded, said briefly: sand, its missiles or torpedoes (and their type), rounds left. */
export function ammoText(m: Mount): string {
  const parts: string[] = [];
  if (m.groups.some((g) => g.sand)) parts.push(`sand ${m.sand}`);
  if (m.groups.some((g) => g.missile)) {
    const w = warheadIn(m), plain = w.key === "standard" || w.key === "t:standard";
    parts.push(`${plain ? (w.torpedo ? "torpedoes" : "missiles") : `${w.label.toLowerCase()}s`} ${m.missiles}`);
  }
  if (m.shots !== undefined) parts.push(`rounds ${m.shots}`);
  return parts.join(", ");
}

/** The ship's defences beyond its mounts, said briefly: point defence batteries, screens, a black globe. */
export function defencesText(sh: CombatShip): string {
  const parts: string[] = [];
  for (const b of sh.batteries ?? []) parts.push(`${b.label}${b.gauss ? ` (${b.rounds ?? 12} rounds)` : ""}`);
  if (sh.screens?.meson) parts.push(`${sh.screens.meson} meson screen${sh.screens.meson > 1 ? "s" : ""}`);
  if (sh.screens?.damper) parts.push(`${sh.screens.damper} nuclear damper${sh.screens.damper > 1 ? "s" : ""}`);
  if (sh.globe) parts.push(`black globe ${sh.globe.flicker === 0 ? "off" : sh.globe.flicker === 6 ? "full on" : `flicker ${sh.globe.flicker}`}, ${sh.globe.stored} of ${sh.globe.capacity} in the capacitors`);
  return parts.join("; ");
}

/** What a launcher holds: its own load's type (standard missiles, or torpedoes for a torpedo launcher). */
export const warheadIn = (m: Mount): Warhead => warheadOf(m.warhead ?? (m.groups.some((g) => g.torpedo) ? "t:standard" : m.groups.some((g) => g.kinetic) ? "kinetic" : "standard"));

/**
 * A launch (Core p172; High Guard pp36-40): everything a ship launches at one target in a round is one salvo, of one
 * type. A salvo takes rounds to arrive by its Thrust and the range. Anti-torpedo and fragmentation missiles may be
 * fired at an incoming salvo instead (`at`): they meet it at once.
 */
function launch(s: CombatState, side: Side, m: Mount, pirates: PirateMind, at?: string): void {
  s.turns[side].used.push(m.id);
  // Not at a salvo of theirs, any more than a laser on point defence: that is no attack on them.
  if (side === "player" && !s.forWard && !at) { s.fired = true; endLure(s, "Our launch gives us away."); }
  s.first ??= side;
  const sh = s.ships[side], n = Math.min(m.missiles, m.groups.filter((g) => g.missile).reduce((t, g) => t + g.count, 0));
  const w = warheadIn(m), what = w.torpedo ? "torpedo" : "missile", launched = (k: number) => `${k} ${w.key === "standard" || w.key === "t:standard" ? "" : `${w.label.replace(/ (Missile|Torpedo)$/, "").toLowerCase()} `}${what}${k === 1 ? "" : w.torpedo ? "es" : "s"}`;
  m.missiles -= n;
  if (at) { interceptSalvo(s, side, w, n, at); return; }
  const rounds = flightRounds(w.thrust, s.range);
  const same = s.salvos.find((x) => x.from === side && x.round === s.round && x.roundsLeft === rounds && (x.warhead ?? "standard") === w.key && (x.foe ?? s.focus) === s.focus);
  if (same) { same.missiles += n; say(s, side, `${launched(n)} more join the salvo: ${same.missiles} in all.`, undefined, "missile"); return; }
  const v: Salvo = { id: `v${s.rolls}${side[1]}`, from: side, missiles: n, roundsLeft: rounds, far: s.range === "distant", tl: sh.tl, seen: false, round: s.round, ...(w.key !== "standard" ? { warhead: w.key } : {}), ...(s.focus ? { foe: s.focus } : {}) };
  // The target's sensors: Routine (6+) to see the launch (Core p173).
  const tgt = s.ships[other(side)].crew.sensors;
  const seen = check(s, tgt.name, "Electronics (sensors): detect the launch", [{ label: "Electronics + INT", dm: tgt.dm }, { label: "sensor suite", dm: s.ships[other(side)].sensorDM }, sensorsHit(s.ships[other(side)]),
    ...(n >= 10 ? [{ label: "size of the salvo", dm: Math.min(6, Math.floor(n / 10)) }] : [])], 6);
  v.seen = seen.effect! >= 0;
  s.salvos.push(v);
  say(s, side, `${side === "player" ? "We" : "They"} launch ${launched(n)}${v.roundsLeft ? `: ${plural(v.roundsLeft, "round")} to impact` : ""}.${v.seen ? "" : " The launch goes unseen."}`, seen, "missile");
  if (v.roundsLeft <= 0) strike(s, v, pirates);
}

/** Anti-torpedo missiles take 1D + Effect torpedoes out of a salvo; fragmentation missiles a missile each (High Guard pp36-37). */
function interceptSalvo(s: CombatState, side: Side, w: Warhead, n: number, salvoId: string): void {
  const v = s.salvos.find((x) => x.id === salvoId);
  if (!v) return;
  const r = check(s, `${side === "player" ? "our" : "their"} ${w.label.toLowerCase()}s`, "Intercept the salvo", [{ label: `${n} missiles`, dm: n }], 8);
  if (r.effect! < 0) { say(s, side, `The ${w.label.toLowerCase()}s miss the incoming salvo.`, r, "pd"); return; }
  const down = Math.min(v.missiles, w.antiTorpedo ? d6(s) + r.effect! : n);
  v.missiles -= down;
  say(s, side, `The ${w.label.toLowerCase()}s break up the incoming salvo: ${down} gone, ${v.missiles} left.`, r, "pd", { what: "down" });
  if (v.missiles <= 0) s.salvos = s.salvos.filter((x) => x !== v);
}

/** A salvo arrives: the target may fight it with point defence or dodge (the player is asked). */
function strike(s: CombatState, v: Salvo, pirates: PirateMind): void {
  s.struck.push(v.id);
  const p: Pending = { from: v.from, salvo: v.id };
  // Missiles nobody saw coming can't be shot down or dodged (Core pp172-173).
  if (!v.seen) { say(s, "both", `Missiles out of nowhere: ${v.missiles} strike ${v.from === "pirate" ? "us" : "them"} unseen.`, undefined, "missile"); strikeResolve(s, v, { how: "none" }); return; }
  if (v.from === "pirate") {
    if (surprised(s, "player")) strikeResolve(s, v, { how: "none" });
    else if (s.forWard) strikeResolve(s, v, pirates.ward?.react(s, p) ?? { how: "none" });
    else s.pending = p;
    return;
  }
  strikeResolve(s, v, surprised(s, "pirate") ? { how: "none" } : pirates.react(s, p));
}

/**
 * Point defence batteries (High Guard p41): their Intercept is rolled once a round and spent on the salvos that
 * reach the ship, a missile apiece; gauss batteries at DM-2 against Thrust 12-14 and DM-6 against 15+, and 12
 * rounds of fire each. A torpedo takes two; decoys, multiple warheads and bomb-pumped torpedoes DM-2 a battery.
 */
function batteries(s: CombatState, side: Side, v: Salvo, w: Warhead): void {
  const sh = s.ships[side], list = (sh.batteries ?? []).filter((b) => !b.gauss || (b.rounds ?? 0) > 0);
  if (!list.length || powerDead(sh) || (sh.globe?.flicker ?? 0) >= 6) return;
  const turn = s.turns[side];
  if (turn.pdPool === undefined) {
    turn.pdPool = 0;
    for (const b of list) {
      const dm = b.gauss ? (w.thrust >= 15 ? -6 : w.thrust >= 12 ? -2 : 0) : 0;
      turn.pdPool += Math.max(0, sum(roll(s, b.dice)) + dm);
      if (b.gauss) b.rounds = (b.rounds ?? 12) - 1;
    }
  }
  const pool = Math.max(0, turn.pdPool + (w.pdDM ?? 0) * list.length);
  const down = Math.min(v.missiles, w.torpedo ? Math.floor(pool / 2) : pool);
  if (down <= 0) return;
  v.missiles -= down;
  turn.pdPool = Math.max(0, turn.pdPool - down * (w.torpedo ? 2 : 1));
  say(s, side, `${side === "player" ? "Our" : "Their"} point defence batteries shoot down ${down} ${down === 1 ? (w.torpedo ? "torpedo" : "missile") : w.torpedo ? "torpedoes" : "missiles"}.`, undefined, "pd", { what: "down" });
}

function strikeResolve(s: CombatState, v: Salvo, re: Reaction): void {
  const tgt = other(v.from), target = s.ships[tgt], w = warheadOf(v.warhead);
  // Broad Spectrum EW (High Guard p74): the target's computer jams any salvo within Long range not already jammed, by
  // itself: Electronics (sensors) 10+ with no crew skill, the sensors' DMs only; its Effect is missiles lost.
  if (runs(s, target).bsew && !v.jammed && bandIndex(s.range) <= bandIndex("long") && v.missiles > 0) {
    v.jammed = true;
    (s.ew ??= {})[tgt] = s.round;
    const r = check(s, "the computer", "Broad Spectrum EW: jam missiles", [{ label: "sensor suite", dm: target.sensorDM }, sensorsHit(target), globeSensorDM(target), radDM(target), ...counterDM(target)], 10);
    const lost = Math.max(0, Math.min(v.missiles, r.effect!));
    v.missiles -= lost;
    say(s, tgt, lost ? `${tgt === "player" ? "Our" : "Their"} Broad Spectrum EW jams ${lost} of the missiles.` : `${tgt === "player" ? "Our" : "Their"} Broad Spectrum EW can't jam the missiles.`, r);
    if (v.missiles <= 0) { say(s, "both", "The salvo is gone."); s.salvos = s.salvos.filter((x) => x !== v); return; }
  }
  const halve = (n: number) => (w.torpedo ? Math.floor(n / 2) : n);
  if (re.how === "pd" && re.mount && !s.turns[tgt].used.includes(re.mount) && !s.turns[tgt].sanded.includes(re.mount)) {
    const m = target.mounts.find((x) => x.id === re.mount)!, g = target.crew.gunners[target.mounts.indexOf(m)] ?? target.crew.pilot;
    s.turns[tgt].used.push(m.id);
    const lasers = m.groups.filter((x) => x.laser).reduce((t, x) => t + x.count, 0);
    const r = check(s, g.name, "Gunner: point defence", [{ label: "Gunner + DEX", dm: g.dm }, ...acrossDM(s, tgt, g), { label: "lasers in the turret", dm: lasers - 1 }, ...(w.pdDM ? [{ label: w.label, dm: w.pdDM }] : []), radDM(target)], 8);
    // Torpedoes are tougher: half the Effect (High Guard p39).
    const down = Math.max(0, Math.min(v.missiles, halve(r.effect!)));
    v.missiles -= down;
    say(s, tgt, down ? `${possessive(g.name)} point defence shoots down ${down} ${down === 1 ? (w.torpedo ? "torpedo" : "missile") : w.torpedo ? "torpedoes" : "missiles"}.` : `${possessive(g.name)} point defence ${r.effect! >= 0 ? "stops none of them" : "misses"}.`, r, "pd");
  }
  // A repulsor bay pushes the salvo away: 1D × Effect, ×2 for a medium bay, ×5 for a large (High Guard p34).
  if (re.how === "repulse" && re.mount && !s.turns[tgt].used.includes(re.mount)) {
    const m = target.mounts.find((x) => x.id === re.mount)!, g = target.crew.gunners[target.mounts.indexOf(m)] ?? target.crew.pilot, rep = m.groups[0]!.repulsor!;
    s.turns[tgt].used.push(m.id);
    const r = check(s, g.name, "Gunner (capital): repulsor", [{ label: "Gunner + DEX", dm: g.dm }, ...acrossDM(s, tgt, g), radDM(target)], 8);
    const down = r.effect! >= 0 ? Math.min(v.missiles, halve(d6(s) * r.effect! * rep.mult)) : 0;
    v.missiles -= down;
    say(s, tgt, down ? `${possessive(g.name)} repulsor flings away ${down} of the salvo.` : `${possessive(g.name)} repulsor can't get a grip on the salvo.`, r, "pd", down ? { what: "down" } : undefined);
  }
  if (re.how === "antitorp" && re.mount && w.torpedo && !s.turns[tgt].used.includes(re.mount)) {
    const m = target.mounts.find((x) => x.id === re.mount)!, n = Math.min(m.missiles, m.groups.filter((g) => g.missile).reduce((t, g) => t + g.count, 0));
    s.turns[tgt].used.push(m.id); m.missiles -= n;
    interceptSalvo(s, tgt, warheadIn(m), n, v.id);
  }
  // Batteries act on an attack once it is detected (High Guard p41): not on missiles nobody saw coming.
  if (v.missiles > 0 && s.salvos.includes(v) && v.seen) batteries(s, tgt, v, w);
  if (v.missiles <= 0 || !s.salvos.includes(v)) { say(s, "both", "The salvo is gone."); s.salvos = s.salvos.filter((x) => x !== v); return; }
  // Antiradiation torpedoes home on electronic warfare: only a ship that used it this round or last can be hit (p39).
  const ewNow = (s.ew?.[tgt] ?? -9) >= s.round - 1;
  if (w.antirad && !ewNow) { say(s, v.from, "The antiradiation torpedoes find no emissions to home on, and go wide.", undefined, "miss"); s.salvos = s.salvos.filter((x) => x !== v); return; }
  const count = v.missiles * (w.multi ? 3 : 1), launch = runs(s, s.ships[v.from]).launch, evade = runs(s, target).evade;
  const dms = [
    { label: `${count} ${w.multi ? "warheads" : w.torpedo ? "torpedoes" : "missiles"}`, dm: count },
    { label: "Smart", dm: w.bombard ? 0 : Math.max(1, Math.min(6, v.tl - target.tl)) * (bandIndex(s.range) <= bandIndex("close") ? 0 : 1) },
    { label: "launched at Distant", dm: v.far ? -2 : 0 },
    ...(launch ? [{ label: `Launch Solution/${launch}`, dm: launch }] : []),
    ...(evade ? [{ label: `Evade/${evade}`, dm: -evade }] : []),
    // Torpedoes are made for big ships (p39); ortillery for ground targets (p30); antiradiation homes hard (p39).
    ...(w.torpedo && target.tons < 2000 ? [{ label: "torpedoes on a small ship", dm: -2 }] : []),
    ...(w.bombard && thrustNow(s, tgt) > 0 ? [{ label: "Orbital Strike against a ship", dm: w.bombard }] : []),
    ...(w.antirad ? [{ label: "homing on our emissions", dm: 6 }] : []),
  ];
  if (re.how === "evade" && s.turns[tgt].evade > 0) {
    s.turns[tgt].evade--;
    dms.push({ label: "evasive action", dm: -Math.max(0, target.crew.pilot.skill) });
  }
  // Sand against a bomb-pumped torpedo's laser (p39).
  const sandArmour = re.how === "sand" && w.laser && re.mount && (target.noSandUntil ?? 0) < s.round ? sand(s, tgt, re.mount) : 0;
  const r = check(s, "the salvo", `${w.torpedo ? "Torpedoes" : "Missiles"} strike`, dms, 8);
  s.salvos = s.salvos.filter((x) => x !== v);
  if (r.effect! < 0) { say(s, v.from, `The ${w.torpedo ? "torpedoes" : "missiles"} miss.`, r, "miss"); return; }
  const hits = Math.min(count, Math.max(1, r.effect!));
  // Ion warheads drain Power instead (pp37, 39): 2D × 5 (torpedoes 4D × 10) × the Effect.
  if (w.ion) {
    const drain = sum(roll(s, w.ion.dice)) * w.ion.times * r.effect!, rounds = r.effect! >= 6 ? Math.ceil(d6(s) / 2) : 1;
    if (absorbed(s, tgt, drain, "the ion warheads")) return;
    drainIon(s, tgt, drain, rounds);
    say(s, v.from, `The ion warheads burst: ${drain} Power drained, for ${plural(rounds, "round")}.`, r, "hit", { what: "fire", struck: true });
    return;
  }
  // Jumpbreakers and shockwaves do no damage: DM-8 to a jump this round or next; no sand this round or next.
  if (w.jumpbreaker) { if (tgt === "player") s.jumpbreaker = s.round; say(s, v.from, "The jumpbreakers burst: space twists round the ship, DM−8 to any jump this round or next.", r, "hit", { what: "fire", struck: true }); return; }
  if (w.shockwave) { target.noSandUntil = s.round + 1; say(s, v.from, "The shockwave warheads burst: the sand clouds are scattered, no use this round or next.", r, "hit", { what: "fire", struck: true }); return; }
  const one = sum(roll(s, w.dice)) * (w.dd ? 10 : 1);
  if (absorbed(s, tgt, one * hits, `the ${w.torpedo ? "torpedoes" : "missiles"}`)) return;
  // A nuclear damper angled at nuclear warheads: 2D × the Effect a damper (every five, 1DD against Destructive ones).
  const screen = re.how === "screen" && w.nuclear ? screenOff(s, tgt, "damper", !!w.dd) : null;
  const armour = Math.max(0, target.armour + sandArmour - (w.ap ?? 0));
  const each = Math.max(0, one - armour - (screen ? Math.ceil(screen.cut / hits) : 0));
  const dmg = each * hits;
  say(s, v.from, `The ${w.torpedo ? "torpedoes" : "missiles"} strike: ${dmg} damage.`, r, dmg ? "hit" : "miss", dmg ? { what: "fire", struck: true, dmg } : undefined);
  // Effect 6+ with damage done is a critical hit, as for any attack (Core p168).
  damage(s, tgt, dmg, r.effect! >= 6 && dmg > 0 ? r.effect! - 5 : 0, null, w.radiation && !screen ? "radiation" : undefined);
}

// ---- Damage -----------------------------------------------------------------------

/** Hull damage, and the critical hits it brings: one of `severity` (or none), and Severity 1 for every further 10% lost. */
function damage(s: CombatState, side: Side, dmg: number, severity: number, called: Location | null, rad?: "radiation" | "meson"): void {
  const sh = s.ships[side];
  // A wreck takes no more.
  if (sh.hull <= 0) return;
  if (dmg <= 0 && !severity) return;
  // Radiation (High Guard p31): the hull it takes counts against the crew, a tenth at a time (shielded, 40%, but not against mesons).
  if (rad && dmg > 0) {
    const was = Math.floor(sh.radLost ?? 0);
    sh.radLost = (sh.radLost ?? 0) + Math.min(dmg, sh.hull) / (sh.hullMax * (sh.shielded && rad !== "meson" ? 0.4 : 0.1));
    if (Math.floor(sh.radLost) > was) say(s, side, `Radiation floods ${side === "player" ? "our" : "their"} ship: the crew sicken (DM−${Math.floor(sh.radLost)} to everything).`, undefined, "crit");
  }
  if (side === "pirate" && wardIn(s)) {
    if (s.hurtBy?.round !== s.round) s.hurtBy = { round: s.round, us: 0, ward: 0 };
    s.hurtBy[s.forWard ? "ward" : "us"] += dmg;
  }
  const tenthsBefore = Math.floor(((sh.hullMax - sh.hull) / sh.hullMax) * 10);
  sh.hull = Math.max(0, sh.hull - dmg);
  const tenthsAfter = Math.floor(((sh.hullMax - sh.hull) / sh.hullMax) * 10);
  if (severity) critical(s, side, severity, called);
  for (let t = tenthsBefore; t < tenthsAfter && sh.hull > 0; t++) critical(s, side, 1, null);
  if (sh.hull <= 0) {
    // Once: a critical's own damage, nested here, can reach this again (year-long runs, 15 December 2026: logged twice).
    const gone = `${side === "player" ? "Our" : "Their"} hull is gone: the ship is a wreck.`;
    sayOnce(s, side, gone, "end", { what: "wreck" });
    s.outcome = side === "player" ? "destroyed" : "pirates destroyed";
    if (side === "pirate" && s.boarding?.by === "player") fightInTheDark(s);
  }
}

/**
 * People hurt by a hit (the player's ship, whose crew have names): n of them at random, `dice` D each, or 1D x 1D
 * for the occupant of a bridge station destroyed (Core p170). Ordinary personal damage (Core p78), landed on them
 * after the fight (injury.ts). Their names, for the log.
 */
function hurtPeople(s: CombatState, sh: CombatShip, n: number, dice: number | "1Dx1D"): string {
  if (!sh.people?.length || n <= 0) return "";
  // Nor those aboard the other ship at the time.
  const across = sh === s.ships.player ? acrossNow(s) : [];
  return wound(s, sh, sh.people.filter((p) => !sh.lost?.includes(p) && !across.includes(p)), n, () => (dice === "1Dx1D" ? d6(s) * d6(s) : sum(roll(s, dice)))).join(", ");
}

/** n of these people picked at random and wounded, by what `dmg` rolls for each: "Name (7)". */
function wound(s: CombatState, sh: CombatShip, names: readonly string[], n: number, dmg: () => number): string[] {
  const pool = [...names], hit: string[] = [];
  for (let k = 0; k < n && pool.length; k++) {
    const name = pool.splice(pick(s, pool.length), 1)[0]!, d = dmg();
    (sh.injuries ??= []).push({ name, dmg: d });
    hit.push(`${name} (${d})`);
  }
  return hit;
}

const NOBODY: Hand = { name: "nobody", dm: -3, skill: -3 };

/**
 * Whoever the fight's wounds, with any they came in with, have left unconscious or dead (STR or DEX at 0: Core
 * p78) is out of the fight at once, not when it ends; each duty they held goes to the next best still standing,
 * and the log says who. House rule: the crew-hit table (Core p170) says who is hurt but not who takes over, so
 * the next best for the duty does. The player's ship only (its people have names); a fight saved before the
 * roster was kept has none, and nobody hands over.
 */
function knockOut(s: CombatState, side: Side): void {
  const sh = s.ships[side], r = sh.roster;
  if (!r || !sh.injuries?.length) return;
  const down = (sh.down ??= []);
  // In the order they were first hurt, which is near enough the order they fell.
  for (const name of new Set(sh.injuries.map((h) => h.name))) {
    const start = r.phys[name];
    if (!start || down.includes(name)) continue;
    // Hit by hit, as injury.ts lands them after the fight, so the two agree on who went down.
    const left = sh.injuries.filter((h) => h.name === name).reduce((p, h) => afterHit(p, h), start);
    if (!physDown(left)) continue;
    down.push(name);
    const handed = handOver(sh, name);
    say(s, side, `${name} is down${handed ? `: ${handed}` : ""}.`, undefined, "crit");
  }
}

/** A fallen person's duties given to the next in each duty's list still standing: who takes what, in words, or "". */
function handOver(sh: CombatShip, name: string): string {
  const r = sh.roster!, c = sh.crew, down = sh.down ?? [], away = sh.away ?? [];
  // Those across with the boarders can't take a duty here.
  const standing = (h: Hand) => !down.includes(h.name) && !away.includes(h.name);
  const next = (list: readonly Hand[]) => list.find(standing) ?? NOBODY;
  // Who takes what, in the order the duties are handed on.
  const took = new Map<string, string[]>();
  const give = (who: string, what: string) => { const l = took.get(who) ?? []; if (!l.includes(what)) l.push(what); took.set(who, l); };
  if (c.pilot.name === name) { c.pilot = next(r.duties.pilot); give(c.pilot.name, "the helm"); }
  if (c.tactics.name === name) { c.tactics = next(r.duties.tactics); give(c.tactics.name, "command"); }
  if (c.leadership.name === name) { c.leadership = next(r.duties.leadership); give(c.leadership.name, "command"); }
  if (c.sensors.name === name) { c.sensors = next(r.duties.sensors); give(c.sensors.name, "the sensors"); }
  if (c.engineer.name === name) { c.engineer = next(r.duties.engineer); give(c.engineer.name, "engineering"); }
  c.gunners.forEach((g, i) => {
    if (g?.name !== name) return;
    // One gunner to a mount: someone not already on another, or nobody (the mount can't fire).
    const manned = new Set(c.gunners.map((x) => x?.name));
    const h = r.duties.gunners.find((x) => standing(x) && !manned.has(x.name)) ?? null;
    c.gunners[i] = h;
    give(h?.name ?? NOBODY.name, sh.mounts[i]?.label ?? `mount ${i + 1}`);
  });
  if (c.boarders.name === name) { c.boarders = next(r.duties.boarders); give(c.boarders.name, "the defence against boarders"); }
  // No longer among those who can fight off boarders.
  if (r.fighters.includes(name)) c.fighters = Math.max(0, c.fighters - 1);
  if (r.marines.includes(name)) c.marines = Math.max(0, (c.marines ?? 0) - 1);
  return [...took].map(([who, what]) => (who === NOBODY.name ? `nobody is left for ${andList(what)}` : `${who} takes ${andList(what)}`)).join("; ");
}

/** What a critical hit at each Severity leaves standing (Core pp169-170), for the damage report. */
const STANDING: Readonly<Record<Location, readonly string[]>> = {
  sensors: ["DM−2 to sensor checks", "blind beyond Medium", "blind beyond Short", "blind beyond Close", "blind beyond Adjacent", "destroyed"],
  power: ["output down 10%", "output down 20%", "output halved", "no power: drives and weapons dead", "no power", "wrecked"],
  fuel: ["leaking 1D tons an hour", "leaking 1D tons a round", "a tenth or more lost", "a tank destroyed", "a tank destroyed", "a tank destroyed"],
  weapon: ["a weapon damaged", "a weapon knocked out", "a weapon destroyed", "a weapon blown apart", "a weapon blown apart", "a weapon blown apart"],
  armour: ["holed", "holed", "torn", "torn", "torn away in places", "torn away in places"],
  hull: ["strained", "buckled", "buckled", "broken in places", "broken in places", "broken in places"],
  mdrive: ["DM−1 to handling", "Thrust −1, DM−1 to handling", "Thrust −2, DM−1 to handling", "Thrust −3, DM−1 to handling", "out: Thrust 0", "wrecked"],
  cargo: ["some cargo spoilt", "cargo spoilt", "cargo wrecked", "the hold wrecked", "the hold wrecked", "the hold wrecked"],
  jdrive: ["DM−2 to jump", "disabled", "destroyed", "destroyed", "destroyed", "destroyed"],
  crew: ["one aboard hurt", "life support failing", "several aboard hurt", "life support failing", "everyone aboard hurt", "life support failed"],
  bridge: ["a station knocked out", "the computer rebooting", "computer bandwidth halved", "a station destroyed", "the computer destroyed", "a station destroyed"],
};
export const critEffect = (loc: Location, severity: number): string => STANDING[loc][Math.max(1, Math.min(6, severity)) - 1]!;

/**
 * A critical hit (Core pp168-170): where (2D, or the called shot's choice), and its effects at that Severity. Its line
 * goes in the log ahead of what it sets off (its own damage, and any more critical hits that brings), though its words
 * are only known once that is worked out (playtest, 16 December 2026: the ship a wreck, then the hit that wrecked her).
 */
function critical(s: CombatState, side: Side, severity: number, called: Location | null): void {
  const line = s.log.length;
  const sh = s.ships[side];
  if (sh.hull <= 0) return;
  let loc: Location = called ?? LOCATIONS[sum(roll(s, 2)) - 2]!;
  // A location this ship doesn't have: roll again (Core p169, "If a particular location does not apply to this
  // spacecraft, roll again"): no weapon left to hit, no armour as built, no jump drive, no hold (playtest, 14 December
  // 2026: "armour down 6 (now 0)" on a ship with none).
  const absent = (l: Location) => (l === "weapon" && !sh.mounts.some((m) => m.state !== "destroyed")) || (l === "armour" && (sh.armourMax ?? sh.armour) <= 0)
    || (l === "jdrive" && sh.jump === 0) || (l === "cargo" && sh.hold <= 0);
  if (!called) for (let k = 0; k < 20 && absent(loc); k++) loc = LOCATIONS[sum(roll(s, 2)) - 2]!;
  if (absent(loc)) loc = "hull";
  // A location patched up and holding is still as damaged underneath: a new hit carries on from there, and blows the patch.
  const held = sh.patchUntil?.[loc] !== undefined ? sh.patched?.[loc] ?? 0 : 0;
  if (sh.patchUntil?.[loc] !== undefined) { delete sh.patchUntil[loc]; if (loc === "armour") armourPatchGone(sh); }
  const before = Math.max(sh.crits[loc] ?? 0, held);
  if (before >= 6) { const extra = sum(roll(s, 6)); say(s, side, `${side === "player" ? "Our" : "Their"} ${LOCATION_NAME[loc].toLowerCase()} is already at Severity 6: ${extra} more damage.`, undefined, "crit"); damage(s, side, extra, 0, null); return; }
  const sev = Math.min(6, Math.max(severity, before + 1));
  sh.crits[loc] = sev;
  delete s.repairs[`${side}|${loc}`];
  const who = side === "player" ? "Our" : "Their";
  // "Hull Severity increased by +n" (Core p170): the Hull location's Severity goes up, and a Hull hit does that many dice.
  const hullSev = (n: number) => { if (!s.outcome) critical(s, side, Math.min(6, Math.max(sh.crits.hull ?? 0, sh.patched?.hull ?? 0) + n), "hull"); };
  let text = "";
  switch (loc) {
    case "sensors": text = ["DM−2 to sensor checks", "blind beyond Medium", "blind beyond Short", "blind beyond Close", "blind beyond Adjacent", "sensors destroyed"][sev - 1]!; if (bandIndex(s.range) > sensorReach(sh)) s.locks[side] = false; break;
    case "power": text = ["power down 10%", "power down 20%", "power halved", "no power: drives and weapons dead", "no power, and the hull hit", "no power, and the hull hit hard"][sev - 1]!; if (sev >= 5) hullSev(sev === 5 ? 1 : d6(s)); break;
    case "fuel": {
      // Severity 1 leaks 1D tons an hour and 2 a round, until mended (endRound); 3 loses 1D x 10% at once; 4+ a tank.
      const once = sev === 3 ? d6(s) * 0.1 : sev >= 4 ? 1 : 0;
      sh.fuelLost = Math.min(1, sh.fuelLost + once);
      text = sev === 1 ? "a leak: 1D tons an hour" : sev === 2 ? "a bad leak: 1D tons a round" : sev === 3 ? `${Math.round(once * 100)}% of the fuel lost` : "a fuel tank destroyed";
      if (sev >= 5) hullSev(sev === 5 ? 1 : d6(s));
      break;
    }
    case "weapon": {
      // A random weapon each: damaged, disabled, destroyed; from Severity 4 one explodes, at 5 D3 of them, at 6 1D (Core p170).
      const n = sev === 5 ? Math.ceil(d6(s) / 2) : sev === 6 ? d6(s) : 1, hit: string[] = [];
      for (let k = 0; k < n; k++) {
        const live = sh.mounts.filter((m) => m.state !== "destroyed");
        if (!live.length) break;
        const m = live[pick(s, live.length)]!;
        m.state = sev === 1 ? (m.state === "ok" ? "damaged" : m.state) : sev === 2 ? "disabled" : "destroyed";
        delete m.patchedFrom; delete m.patchUntil; delete s.repairs[`${side}|mount ${m.id}`];
        hit.push(`${m.label} ${m.state === "damaged" ? "damaged (DM−1)" : m.state === "disabled" ? "knocked out" : sev >= 4 ? "explodes" : "destroyed"}`);
      }
      text = hit.join(", ");
      if (sev >= 4) hullSev(1);
      break;
    }
    case "armour": { const lose = [1, Math.ceil(d6(s) / 2), d6(s), d6(s), sum(roll(s, 2)), sum(roll(s, 2))][sev - 1]!; sh.armour = Math.max(0, sh.armour - lose); text = `armour down ${lose} (now ${sh.armour})`; if (sev >= 5) hullSev(1); break; }
    case "hull": { const extra = sum(roll(s, sev)); text = `the structure buckles: ${extra} more damage`; damage(s, side, extra, 0, null); break; }
    case "mdrive": text = sev === 1 ? "DM−1 to handling" : sev <= 4 ? `Thrust down to ${thrustNow(s, side)}` : sev === 5 ? "the drive is out: Thrust 0" : "the drive is out, and the hull hit"; if (sev === 6) hullSev(1); break;
    case "cargo": { const lost = [0.1, d6(s) * 0.1, sum(roll(s, 2)) * 0.1, 1, 1, 1][sev - 1]!; sh.cargoLost = Math.min(1, sh.cargoLost + lost); text = lost >= 1 ? "the cargo is lost" : `${Math.round(lost * 100)}% of the cargo lost`; if (sev >= 5) hullSev(1); break; }
    case "jdrive": text = ["DM−2 to jump", "jump drive disabled", "jump drive destroyed", "jump drive destroyed, the hull hit", "jump drive destroyed, the hull hit", "jump drive destroyed, the hull hit"][sev - 1]!; if (sev >= 4) hullSev(1); break;
    case "crew": {
      // Core p170: Severity 1, one occupant 1D; 3, 1D occupants 2D each; 5, everyone 3D; 2, 4, 6, life support failing.
      const n = sev === 1 ? 1 : sev === 3 ? d6(s) : sev === 5 ? sh.crew.aboard : 0, dice = sev === 1 ? 1 : sev === 3 ? 2 : 3;
      sh.hurt += n;
      const who = hurtPeople(s, sh, n, dice);
      text = n ? `${who || (n >= sh.crew.aboard ? "everyone aboard" : `${n} aboard`)} hurt` : "life support failing";
      break;
    }
    case "bridge": if (sev === 2) sh.reboot = s.round + 1; text = ["a bridge station knocked out", "the computer reboots", "computer bandwidth halved", "a station destroyed, its operator hurt", "the computer destroyed", "a station destroyed, hull damage"][sev - 1]!; if (sev === 4 || sev === 6) { sh.hurt++; const w = hurtPeople(s, sh, 1, "1Dx1D"); if (w) text += ` (${w})`; } if (sev === 6) hullSev(1); break;
  }
  // Seen on the hull where a hit this bad goes on to it.
  const hullToo = (loc === "mdrive" && sev === 6) || (loc === "jdrive" && sev >= 4) || (loc === "bridge" && sev === 6);
  say(s, side, `Critical hit! ${who} ${LOCATION_NAME[loc].toLowerCase()}, Severity ${sev}: ${text}.`, undefined, "crit", { what: "crit", at: hullToo ? "hull" : loc });
  s.log.splice(line, 0, s.log.pop()!);
  if (loc === "crew" || loc === "bridge") knockOut(s, side);
  // Once: a critical hit's own hull damage can set off more critical hits, each ending here (the year-long legal run,
  // 15 December 2026: "breaks up" logged twice for one ship).
  const broke = `${who} ship breaks up.`;
  if (s.outcome === (side === "player" ? "destroyed" : "pirates destroyed")) sayOnce(s, side, broke, "end", { what: "wreck" });
}

// ---- Actions ----------------------------------------------------------------------

/**
 * Ship software at an attack: Fire Control's DM to the round's first gunner to attack, skilled or not (Core p164:
 * what is left of it after any automated attacks; the computer's own shots take none), or Advanced Fire Control's to
 * every attack (High Guard p73), whichever is the better (they don't stack). Attacks only, as written: point defence,
 * sand and a repulsor are Gunner checks against incoming fire, not attack rolls (checked 5 December 2026).
 */
function softwareDMs(s: CombatState, side: Side, m: Mount): { label: string; dm: number }[] {
  const has = runs(s, s.ships[side]), fc = has.fireControl, t = s.turns[side];
  const fcLeft = fc ? fc - (t.fcSpent ?? 0) : 0;
  const automated = (t.auto ?? []).includes(m.id);
  const afc = has.afc ?? 0, useFC = !automated && fcLeft > 0 && !t.fcUsed && fcLeft > afc;
  if (useFC) { t.fcUsed = true; return [{ label: `Fire Control/${fc}${fcLeft < fc ? ` (${fcLeft} left)` : ""}`, dm: fcLeft }]; }
  return afc ? [{ label: `Advanced Fire Control/${afc}`, dm: afc }] : [];
}

/** Fire Control manning a turret (Core p161): the computer, firing with no skill of its own. */
const autoHand = (sh: CombatShip) => ({ name: `Fire Control/${sh.fireControl ?? 0}`, dm: 0, skill: 0 });

/** Who fires a mount this round: its gunner; Fire Control if it manned it; else the pilot (an unmanned mount the other side fires). */
function gunnerOf(s: CombatState, side: Side, m: Mount) {
  const sh = s.ships[side];
  return sh.crew.gunners[sh.mounts.indexOf(m)] ?? ((s.turns[side].auto ?? []).includes(m.id) ? autoHand(sh) : sh.crew.pilot);
}

/** A mount nobody mans, fired this round by Fire Control: a point of it spent (Core p161). */
function automate(s: CombatState, side: Side, m: Mount): void {
  const sh = s.ships[side], t = s.turns[side];
  if (sh.crew.gunners[sh.mounts.indexOf(m)] || (t.auto ?? []).includes(m.id)) return;
  if (t.fcUsed || runs(s, sh).fireControl - (t.fcSpent ?? 0) <= 0) return;
  t.fcSpent = (t.fcSpent ?? 0) + 1;
  t.auto = [...(t.auto ?? []), m.id];
  say(s, side, `Fire Control takes ${m.label}, with nobody to man it.`);
}

function sensorLock(s: CombatState, side: Side): void {
  s.turns[side].sensors = true;
  const sh = s.ships[side], c = sh.crew.sensors, them = s.ships[other(side)];
  const r = check(s, c.name, "Electronics (sensors): sensor lock", [{ label: "Electronics + INT", dm: c.dm }, { label: "sensor suite", dm: sh.sensorDM }, sensorsHit(sh),
    { label: "their stealth", dm: them.stealthDM ?? 0 }, globeSensorDM(sh), radDM(sh)], 8);
  // A ship inside a black globe full on gives sensors nothing to lock on to (High Guard p43).
  s.locks[side] = r.effect! >= 0 && (them.globe?.flicker ?? 0) < 6;
  // Her crew busy with our boarders: only a lock won is worth a line (the user's, 8 December 2026).
  if (!s.locks[side] && side === "pirate" && s.boarding?.by === "player") return;
  say(s, side, s.locks[side] ? `${c.name} has a lock: DM+2 to ${side === "player" ? "our" : "their"} attacks.` : `${c.name} can't hold a lock.`, r);
}

function breakLock(s: CombatState, side: Side): void {
  s.turns[side].sensors = true;
  const me = s.ships[side].crew.sensors, them = s.ships[other(side)].crew.sensors;
  const a = check(s, me.name, "Electronics (sensors): break their lock", [{ label: "Electronics + INT", dm: me.dm }, { label: "sensor suite", dm: s.ships[side].sensorDM }, sensorsHit(s.ships[side]), ewDM(s.ships[side], s.round), ...counterDM(s.ships[side])], 8);
  const b = check(s, them.name, "Electronics (sensors): hold the lock", [{ label: "Electronics + INT", dm: them.dm }, { label: "sensor suite", dm: s.ships[other(side)].sensorDM }, sensorsHit(s.ships[other(side)]), ewDM(s.ships[other(side)], s.round)], 8);
  const broke = a.total > b.total;
  if (broke) s.locks[other(side)] = false;
  if (!broke && side === "pirate" && s.boarding?.by === "player") return;
  say(s, side, broke ? `${me.name} breaks their lock (${a.total} against ${b.total}).` : `${me.name} can't shake their lock (${a.total} against ${b.total}).`, vs(a, b));
}

/** The name of the ship of theirs a salvo is from. */
const salvoFrom = (s: CombatState, v: Salvo): string => (theirShips(s).find((x) => x.key === v.foe)?.ship ?? s.ships.pirate).name;

function jam(s: CombatState, side: Side, salvoId: string): void {
  s.turns[side].sensors = true;
  const v = s.salvos.find((x) => x.id === salvoId);
  if (!v) return;
  const c = s.ships[side].crew.sensors;
  (s.ew ??= {})[side] = s.round;
  v.jammed = true;
  const r = check(s, c.name, "Electronics (sensors): jam missiles", [{ label: "Electronics + INT", dm: c.dm }, { label: "sensor suite", dm: s.ships[side].sensorDM }, sensorsHit(s.ships[side]), globeSensorDM(s.ships[side]), radDM(s.ships[side]), ewDM(s.ships[side], s.round), ...counterDM(s.ships[side])], 10);
  const lost = Math.max(0, Math.min(v.missiles, r.effect!));
  v.missiles -= lost;
  const whose = side === "player" ? `the ${possessive(salvoFrom(s, v))}` : "the";
  say(s, side, lost ? `${c.name} jams ${lost} of ${whose} missiles.` : `${c.name} can't jam ${whose} missiles.`, r);
  // Under the ship that launched them, not the one in focus.
  if (v.foe) s.log.at(-1)!.foe = v.foe;
  if (v.missiles <= 0) s.salvos = s.salvos.filter((x) => x !== v);
}

/** A repair under fire (Core p172): Engineer 8+ at DM − Severity, +1 for each round already spent on it; it holds for 1D hours. */
function repair(s: CombatState, side: Side, loc: Location): void {
  s.turns[side].engineer = true;
  const sh = s.ships[side], c = sh.crew.engineer, sev = sh.crits[loc] ?? 0, key = `${side}|${loc}`, auto = runs(s, sh).autoRepair;
  const r = check(s, c.name, `Engineer: repair the ${LOCATION_NAME[loc].toLowerCase()}`, [{ label: "Engineer + INT", dm: c.dm }, { label: `Severity ${sev}`, dm: -sev }, { label: "work so far", dm: s.repairs[key] ?? 0 }, radDM(sh),
    ...(auto ? [{ label: `Auto-Repair/${auto} and the drones`, dm: auto }] : [])], 8);
  if (r.effect! >= 0) {
    sh.patched = { ...sh.patched, [loc]: Math.max(sev, sh.patched?.[loc] ?? 0) };
    // It holds for 1D hours (Core p172), and then the hit is back (endRound).
    sh.patchUntil = { ...sh.patchUntil, [loc]: s.minutes + d6(s) * 60 };
    delete sh.crits[loc];
    // The plates back over it, until the patch gives way.
    if (loc === "armour" && sh.armourMax !== undefined) { sh.armourOff = sh.armourMax - sh.armour; sh.armour = sh.armourMax; }
    delete s.repairs[key];
    say(s, side, `${c.name} patches the ${LOCATION_NAME[loc].toLowerCase()}: working again, for now.`, r);
  } else {
    s.repairs[key] = (s.repairs[key] ?? 0) + 1;
    say(s, side, `${c.name} works on the ${LOCATION_NAME[loc].toLowerCase()}; not yet.`, r);
  }
}

/** The patch over her armour gives way: what the hits took is gone again. */
function armourPatchGone(sh: CombatShip): void { sh.armour = Math.max(0, sh.armour - (sh.armourOff ?? 0)); delete sh.armourOff; }

function fixMount(s: CombatState, side: Side, mountId: string): void {
  s.turns[side].engineer = true;
  const sh = s.ships[side], m = sh.mounts.find((x) => x.id === mountId)!, c = sh.crew.engineer;
  const key = `${side}|mount ${m.id}`, auto = runs(s, sh).autoRepair;
  const r = check(s, c.name, `Engineer: repair ${m.label}`, [{ label: "Engineer + INT", dm: c.dm }, { label: "damage", dm: m.state === "damaged" ? -1 : -2 }, { label: "work so far", dm: s.repairs[key] ?? 0 }, radDM(sh),
    ...(auto ? [{ label: `Auto-Repair/${auto} and the drones`, dm: auto }] : [])], 8);
  if (r.effect! >= 0) delete s.repairs[key]; else s.repairs[key] = (s.repairs[key] ?? 0) + 1;
  if (r.effect! >= 0 && (m.state === "damaged" || m.state === "disabled")) { m.patchedFrom = m.state; m.patchUntil = s.minutes + d6(s) * 60; m.state = "ok"; }
  say(s, side, r.effect! >= 0 ? `${c.name} gets ${m.label} working, for now.` : `${c.name} can't fix ${m.label} yet.`, r);
}

function overload(s: CombatState, side: Side): void {
  s.turns[side].engineer = true;
  const sh = s.ships[side], c = sh.crew.engineer, o = s.overload[side];
  const r = check(s, c.name, "Engineer (m-drive): overload the drive", [{ label: "Engineer + INT", dm: c.dm }, { label: "tried before", dm: -2 * o.tries }], 10);
  o.tries++;
  if (r.effect! >= 0) { o.next = 1; say(s, side, `${c.name} pushes the drive past its rating: +1 Thrust next round.`, r); }
  else if (r.effect! <= -6) { say(s, side, `${c.name} pushes the drive too far.`, r); critical(s, side, 1, "mdrive"); }
  else say(s, side, `${c.name} can't get more out of the drive.`, r);
}

function rally(s: CombatState, side: Side): void {
  s.turns[side].captain = true;
  const c = s.ships[side].crew.leadership;
  const r = check(s, c.name, "Leadership", [{ label: "Leadership + SOC", dm: c.dm }, radDM(s.ships[side])], 8);
  s.rally[side] = r.effect!;
  say(s, side, `${c.name} rallies the crew: Initiative ${signed(r.effect!)} next round.`, r);
}

/** What a mount holds full: its missiles or torpedoes (12 a rack, or its own magazine), 20 sand canisters (Core p168; High Guard p28). */
const fullOf = (m: Mount) => ({ missiles: m.cap ?? 12 * m.groups.filter((g) => g.missile).reduce((t, g) => t + g.count, 0), sand: m.groups.some((g) => g.sand) ? 20 : 0 });

/** How many of a type the magazine holds (ordnance.ts keys; standard missiles are counted apart). */
export function storeOf(sh: CombatShip, key: string): number {
  const st = sh.stores ?? { sand: 0, missiles: 0 };
  return key === "sand" ? st.sand : key === "standard" ? st.missiles : st.ord?.[key] ?? 0;
}
function storeAdd(sh: CombatShip, key: string, n: number): void {
  const st = (sh.stores ??= { sand: 0, missiles: 0 });
  if (key === "sand") st.sand += n;
  else if (key === "standard") st.missiles += n;
  else st.ord = { ...(st.ord ?? {}), [key]: (st.ord?.[key] ?? 0) + n };
}

/**
 * What a mount could be reloaded with now: sand, and the missiles (or torpedoes, for a torpedo launcher) in the
 * magazine; the type already in it, or, empty, any. A different type swaps out what's left.
 */
function reloadsFor(sh: CombatShip, m: Mount): string[] {
  if (m.state === "destroyed") return [];
  const out: string[] = [], full = fullOf(m);
  if (m.sand < full.sand && storeOf(sh, "sand") > 0) out.push("sand");
  const launcher = m.groups.find((g) => g.missile);
  if (launcher && !launcher.kinetic) {
    const have = warheadIn(m).key;
    const keys = ["standard", ...Object.keys(sh.stores?.ord ?? {})].filter((k) => storeOf(sh, k) > 0 && !!warheadOf(k).torpedo === !!launcher.torpedo && k !== "kinetic");
    for (const k of keys) if (k !== have || m.missiles < full.missiles) out.push(k);
  }
  return out;
}

/** Reload a mount from the magazine (Core p172): it can't fire or react next round. */
function reload(s: CombatState, side: Side, mountId: string, key?: string): void {
  const sh = s.ships[side], m = sh.mounts.find((x) => x.id === mountId)!, full = fullOf(m);
  const k = key ?? reloadsFor(sh, m)[0];
  if (!k) return;
  if (k === "sand") {
    const n = Math.min(full.sand - m.sand, storeOf(sh, "sand"));
    m.sand += n; storeAdd(sh, "sand", -n);
    say(s, side, `${m.label} reloaded: ${m.sand} sand canisters. It's busy next round.`);
  } else {
    // Another type: what's left of the old goes back to the magazine.
    if (warheadIn(m).key !== k && m.missiles > 0) { storeAdd(sh, warheadIn(m).key, m.missiles); m.missiles = 0; }
    const n = Math.min(full.missiles - m.missiles, storeOf(sh, k));
    m.missiles += n; storeAdd(sh, k, -n);
    m.warhead = k;
    say(s, side, `${m.label} reloaded: ${m.missiles} ${warheadOf(k).label.toLowerCase()}s. It's busy next round.`);
  }
  m.reloading = s.round + 1;
}

/**
 * The tractor beam (a repulsor bay, High Guard p34): an attack roll that does no damage; on a hit the target is
 * held, unable to spend her Thrust, and the holder may move her as if with Thrust 1.
 */
function tractorBeam(s: CombatState, side: Side, m: Mount): void {
  s.turns[side].used.push(m.id);
  const sh = s.ships[side], gunner = gunnerOf(s, side, m), them = s.ships[other(side)];
  const r = check(s, gunner.name, "Gunner (capital): tractor beam", [{ label: "Gunner + DEX", dm: gunner.dm }, ...acrossDM(s, side, gunner), { label: `${BAND_NAME[s.range]} range`, dm: RANGE_DM[s.range] },
    { label: "target's evade", dm: -runs(s, them).evade }, radDM(sh)], 8);
  if (r.effect! < 0) { say(s, side, `${side === "player" ? "Our" : "Their"} tractor beam slides off.`, r, "miss"); return; }
  s.tractor = { by: side, mount: m.id };
  if (s.dogfight) s.dogfight.on = false;
  say(s, side, `${side === "player" ? "Our tractor beam locks on to them" : "Their tractor beam locks on to us"}: ${side === "player" ? "they" : "we"} can't manoeuvre.`, r, "hit");
}

/** Breaking a tractor beam's hold (High Guard p34): Pilot against the operator's Gunner (capital), DM-2 for a large bay. */
function breakFree(s: CombatState, side: Side): void {
  const t = s.tractor;
  if (!t || t.by === side || s.turns[side].pulled) return;
  s.turns[side].pulled = true;
  const holder = s.ships[t.by], m = holder.mounts.find((x) => x.id === t.mount), op = (m && holder.crew.gunners[holder.mounts.indexOf(m)]) ?? holder.crew.pilot;
  const me = s.ships[side].crew.pilot;
  const a = check(s, me.name, "Pilot: break the tractor beam", [{ label: "Pilot + DEX", dm: me.dm }, { label: "a large bay's beam", dm: (m?.groups[0]?.repulsor?.mult ?? 1) >= 5 ? -2 : 0 }, ...mdriveDM(s.ships[side]), radDM(s.ships[side])], 8);
  const b = check(s, op.name, "Gunner (capital): hold the beam", [{ label: "Gunner + DEX", dm: op.dm }, ...acrossDM(s, t.by, op), radDM(holder)], 8);
  if (a.total > b.total) { s.tractor = undefined; say(s, side, `${side === "player" ? "We tear" : "They tear"} free of the tractor beam (${a.total} against ${b.total}).`, vs(a, b), "move"); }
  else say(s, side, `${side === "player" ? "We can't" : "They can't"} break the tractor beam (${a.total} against ${b.total}).`, vs(a, b), "move");
}

/** Why the ship can't jump out now, if it can't: the jump drive out, no power to divert to it, or the fuel gone (Core pp157, 170). */
function jumpBlocked(s: CombatState): string | null {
  const me = s.ships.player;
  if ((me.crits.jdrive ?? 0) >= 2) return "The jump drive is out";
  if ((me.globe?.flicker ?? 0) >= 6) return "No jumping inside the black globe";
  if (powerDead(me)) return "No power for the jump drive";
  if (enemiesOf(s).some((x) => x.boarding && x.boarding.by !== "player")) return "Their ship is clamped to us, and their boarders are aboard";
  if (s.jumpFuel && s.jumpFuel.aboard * (1 - me.fuelLost) < s.jumpFuel.need) return `Not enough fuel left for the jump (${s.jumpFuel.need} t)`;
  return null;
}

/**
 * Jumping out (Core p171): as in normal conditions, but in a hurry, a level harder on the checks (DM-2), within
 * the round. The drive fires and the fight is over; how the jump goes (and any misjump) is rolled as the jump
 * is made (combat/game.ts, jumping.ts engageJump), with the hurry and any damage to the drive against it.
 */
function jump(s: CombatState): void {
  if (jumpBlocked(s)) return;
  s.turns.player.engineer = true;
  say(s, "player", `${s.ships.player.crew.engineer.name} fires the jump drive in a hurry: we're gone.`, undefined, "end");
  s.outcome = "jumped";
  strandBoarders(s, "left aboard her as we jumped: killed or captured", true);
}

// ---- Boarding and the end ---------------------------------------------------------

/**
 * The pirates dock (combat/pirates.ts decides when). A willing or helpless ship: a Routine (6+) Pilot check
 * (Core p152). One still under power: they need more Thrust than it has (High Guard p125), then opposed Pilot
 * checks, theirs at DM-2 (Core p166); or, with grapples (High Guard p57) and at least half its size, at the DM of their make
 * and +1 for each point of Thrust kept back, and then a gunner's shot with them, 8+. Docking is a manoeuvre and costs them a point of Thrust. The boarders go
 * across in the Actions step (Core p175: board()).
 */
export function dock(s: CombatState): void {
  if (s.docked) return;
  // One ship at a time alongside: another of theirs is docked already.
  if (s.forWard ? Object.entries(s.ward!.meets).some(([k, m]) => k !== (s.focus ?? "e0") && m.docked) : (s.wing ?? []).some((p) => p.docked)) return;
  const me = s.ships.player.crew.pilot, them = s.ships.pirate.crew.pilot;
  const theirs = thrustNow(s, "pirate"), ours = thrustNow(s, "player");
  if (theirs < 1) return;
  s.turns.pirate.evade = Math.max(0, s.turns.pirate.evade - 1);
  const willing = s.surrendered || ours === 0;
  if (willing) {
    const r = check(s, them.name, "Pilot: dock", [{ label: "Pilot + DEX", dm: them.dm }, ...mdriveDM(s.ships.pirate)], 6);
    if (r.effect! < 0) { say(s, "pirate", "They try to come alongside and miss the mate.", r, "dock"); return; }
    say(s, "pirate", "They come alongside and clamp on.", r, "dock");
  } else {
    if (theirs <= ours) { say(s, "pirate", "They try to close and clamp on, but can't match our manoeuvres.", undefined, "dock"); return; }
    const her = s.ships.pirate, grapple = her.grapple !== undefined && her.tons * 2 >= s.ships.player.tons ? her.grapple : null;
    const a = check(s, them.name, "Pilot: dock with an unwilling ship", [{ label: "Pilot + DEX", dm: them.dm }, ...(grapple === null ? [{ label: "unwilling target", dm: -2 }] : [{ label: "grapples", dm: grapple }, { label: "Thrust kept back", dm: s.turns.pirate.evade }]), ...mdriveDM(her)], 8);
    const b = check(s, me.name, "Pilot: keep them off", [{ label: "Pilot + DEX", dm: me.dm }, ...mdriveDM(s.ships.player)], 8);
    if (a.total <= b.total) { say(s, "pirate", `They try to dock; ${me.name} keeps them off (${b.total} against ${a.total}).`, vs(a, b), "dock"); return; }
    if (grapple === null) say(s, "pirate", `They match our course and clamp on (${a.total} against ${b.total}).`, vs(a, b), "dock");
    else {
      const g = her.crew.gunners.find((x) => !!x) ?? them;
      const shot = check(s, g.name, "Gunner (turret): the grapples", [{ label: "Gunner + DEX", dm: g.dm }, { label: "the pilot's lead (task chain)", dm: chainDM(a.total - b.total) }], 8);
      if (shot.effect! < 0) { say(s, "pirate", `They match our course and fire grapples, which find no hold (${a.total} against ${b.total}).`, shot, "dock"); return; }
      say(s, "pirate", `They match our course, and their grapples bite: they haul themselves in and clamp on (${a.total} against ${b.total}).`, shot, "dock");
    }
  }
  s.docked = true;
}

/** Whether we could draw them alongside: all of them after our goods, somebody of theirs to send across and of ours to meet them, and the drive still ours to cut. */
function canLure(s: CombatState): boolean {
  return !s.lure && s.by !== "player" && !s.ward && !s.docked && !s.boarding && !(s.wing ?? []).some((p) => p.docked || p.boarding) && thrustNow(s, "player") > 0 && fightersAtHome(s) > 0
    && theirShips(s).every((x) => !!foeOf(x.kind.foe).take.cargo) && !(s.temper ?? foeOf(s.foe).temper).kill && theirShips(s).some((x) => !x.outcome && x.ship.crew.fighters > 0);
}
const liarOf = (s: CombatState): Hand => s.ships.player.crew.liar ?? s.ships.player.crew.leadership;
const lureText = (s: CombatState) => ({ label: "Cut the drive and wait for them",
  detail: `${liarOf(s).name}: Deception, 8+${s.fired ? ", DM−2 as we have fired on them" : ""}. If they believe we are giving in, they hold their fire and come alongside to board, and ${fightersAtHome(s)} of ours will be waiting. If not, the fight goes on` });
/** The drive cut, and the word sent that we give in (Core's Deception, Average (8+), INT or SOC; house rule): whether they believe it. */
function playDead(s: CombatState): void {
  const h = liarOf(s), r = check(s, h.name, "Deception: play at giving in", [{ label: "Deception", dm: h.dm }, { label: "we have fired on them", dm: s.fired ? -2 : 0 }], 8);
  s.lure = r.effect! >= 0 ? "on" : "off";
  if (s.lure === "on") s.turns.player.intent = { move: "hold", keep: 0, aid: false };
  say(s, "player", s.lure === "on" ? "We cut the drive and signal that we give in. They hold their fire and come on to board us." : "We cut the drive and signal that we give in. They don't believe a word of it.", r, "move");
}
/** They know better now. */
function endLure(s: CombatState, why: string): void {
  if (s.lure !== "on") return;
  s.lure = "off";
  say(s, "player", why, undefined, "move");
}

/** Boarders go across, in the Actions step (Core p175): the fight aboard is settled 2D rounds later. */
export function board(s: CombatState): void {
  if (!s.docked || s.boarding) return;
  // A breaching tube can only be fixed to a ship that can't manoeuvre (High Guard): one that gave in, or is dead in space.
  const tube = !!s.ships.pirate.breachingTube && (s.surrendered || thrustNow(s, "player") === 0);
  s.boarding = { since: s.round, rounds: sum(roll(s, 2)), dm: 0, ...(tube ? { tube: true } : {}), ...(s.lure === "on" ? { ready: true as const } : {}) };
  if (s.lure === "on") s.lure = "off";
  lockBoarding(s);
  const f = noteBoardFight(s);
  say(s, "pirate", `Boarders cutting in${tube ? " through a breaching tube" : ""}, ${f.theirs} of them against our ${f.ours} (${ALL_HANDS}), ${f.lead} leading our defence: the fight aboard is settled in ${plural(s.boarding.rounds, "round")}.`);
}

/**
 * Our boarding party (Core p175, "any marines on board"): the marines, or, with none aboard, everyone who can fight
 * (house rule: the book is silent on a crew with no marines). How many, and the best of them at a boarding fight.
 */
export function boardingParty(sh: CombatShip): { n: number; hand: Hand; marines: boolean } {
  const p = pickParty(sh, false);
  return { n: p.n, hand: p.hand, marines: p.marines };
}

/**
 * Who would go across now (the user's, 5 December 2026). With marines aboard: the marines, and with `gunners` the
 * gunners at the mounts who can fight (Gun Combat or Melee) as well; they add to the numbers, the skill DM staying
 * the marines' best. With no marines: everyone who can fight, the gunners among them; the rest of those leave their
 * posts to whoever stays. Led by the best boarding fighter among them. `gunners` lists the mounts' gunners going
 * (their guns fire at DM-2 while they're away), `away` the others leaving a post.
 */
function pickParty(sh: CombatShip, gunners: boolean): { names: string[]; n: number; hand: Hand; marines: boolean; gunners: string[]; away: string[] } {
  const c = sh.crew, r = sh.roster, gone = new Set([...(sh.down ?? []), ...(sh.lost ?? [])]);
  const marines = (c.marines ?? 0) > 0;
  if (!r) return { names: [], n: marines ? c.marines! : c.fighters, hand: c.boarders, marines, gunners: [], away: [] };
  const atGuns = c.gunners.filter((g): g is Hand => !!g).map((g) => g.name);
  const fight = r.fighters.filter((n) => !gone.has(n));
  const names = marines
    ? [...r.marines.filter((n) => !gone.has(n)), ...(gunners ? fight.filter((n) => atGuns.includes(n) && !r.marines.includes(n)) : [])]
    : fight;
  const hand = (marines ? r.duties.boarders.find((h) => r.marines.includes(h.name) && names.includes(h.name)) : undefined)
    ?? r.duties.boarders.find((h) => names.includes(h.name)) ?? c.boarders;
  // Marines at a gun leave it too (the user's, 11 December 2026: they were left out of the guns' DM-2 in the words).
  const going = atGuns.filter((n) => names.includes(n));
  const posts = [c.pilot, c.sensors, c.engineer, c.tactics, c.leadership].map((h) => h.name);
  const away = marines ? [] : names.filter((n) => posts.includes(n) && !atGuns.includes(n));
  return { names, n: names.length, hand, marines, gunners: [...new Set(going)], away: [...new Set(away)] };
}

/** Who goes across, in words. */
function partyText(sh: CombatShip, gunners = false): string {
  const p = pickParty(sh, gunners);
  if (!p.marines) return `${p.n} of the crew`;
  const r = sh.roster, m = r ? p.names.filter((n) => r.marines.includes(n)).length : p.n, rest = p.n - m;
  return `our ${plural(m, "marine")}${rest ? ` and ${plural(rest, "gunner")}` : ""}`;
}

/**
 * A side's marines on duty (Core p164, p175: DM-2 to a defender with none): ours aboard and standing, not at a gun
 * (the user's, 11 December 2026) nor across; theirs, all their marines.
 */
function marinesHome(s: CombatState, side: Side): number {
  const sh = s.ships[side], r = sh.roster;
  if (side !== "player" || !r) return sh.crew.marines ?? 0;
  const gone = new Set([...(sh.down ?? []), ...(sh.lost ?? []), ...acrossNow(s)]);
  const atGuns = sh.crew.gunners.filter((g): g is Hand => !!g).map((g) => g.name);
  return r.marines.filter((n) => !gone.has(n) && !atGuns.includes(n)).length;
}

/** Our boarding party across now: those who went and are still standing (a fight saved before names were kept: as then). */
function acrossNow(s: CombatState): string[] {
  const sh = s.ships.player, gone = new Set([...(sh.down ?? []), ...(sh.lost ?? [])]);
  const b = s.boarding?.by === "player" ? s.boarding : (s.wing ?? []).find((p) => p.boarding?.by === "player")?.boarding;
  if (!b) return [];
  return b.party ? b.party.filter((n) => !gone.has(n)) : ourPeople(sh, true);
}

/** DM-2 to a mount whose gunner is across with our boarders: crewed by whoever is left (the user's, 5 December 2026). */
function acrossDM(s: CombatState, side: Side, g: Hand | null | undefined): { label: string; dm: number }[] {
  return side === "player" && g && acrossNow(s).includes(g.name) ? [{ label: `${g.name} across with the boarders`, dm: -2 }] : [];
}

/** Why we can't clamp on in a dogfight (High Guard p125: only with more Thrust than hers), or null. */
function clampBlocked(s: CombatState): string | null {
  const ours = thrustNow(s, "player"), theirs = thrustNow(s, "pirate");
  if (s.docked) return "Already docked";
  if ((s.wing ?? []).some((p) => p.docked)) return "Another of theirs is alongside us";
  if (boardingParty(s.ships.player).n <= 0) return "Nobody to send: no marines, and nobody who can fight";
  if (ours <= theirs) return `She has at least as much Thrust as we do (${theirs} against our ${ours}): she can't be clamped on to`;
  return null;
}

/** Why we can't board her in this Actions step, or null. */
function boardBlocked(s: CombatState): string | null {
  const ours = thrustNow(s, "player"), theirs = thrustNow(s, "pirate");
  if (s.turns.player.boarded) return "Tried this round";
  if (s.boarding) return "A boarding fight is under way";
  // Said before we close, not once alongside and in a dogfight (the second outlaw run).
  const nimble = !s.docked && theirs > 0 && ours <= theirs ? `She can still manoeuvre, with at least as much Thrust as we have (${theirs} against our ${ours}): she can't be clamped on to` : null;
  if (s.range !== "adjacent") return nimble ?? "Alongside only: close to Adjacent first";
  if ((s.wing ?? []).some((p) => p.docked)) return "Another of theirs is alongside us";
  if (boardingParty(s.ships.player).n <= 0) return "Nobody to send: no marines, and nobody who can fight";
  if (s.docked) return null;
  if (ours < 1) return "No Thrust to come alongside";
  return nimble;
}

/**
 * We board her, in the Actions step (Core p175). Docked already (they clamped on to us), the boarders just go. A ship
 * that can't manoeuvre (drive out, or held in our tractor beam): a Routine (6+) Pilot check to come alongside, and the
 * breaching tube if we have one (High Guard: DM+1). One still under power: we need more Thrust than hers (High Guard
 * p125), then opposed Pilot checks, ours at DM-2 (Core p166).
 */
function boardThem(s: CombatState, gunners = false): void {
  if (boardBlocked(s)) return;
  s.turns.player.boarded = true;
  const us = s.ships.player, them = s.ships.pirate, me = us.crew.pilot;
  const inert = thrustNow(s, "pirate") === 0, tube = inert && !!us.breachingTube;
  if (!s.docked) {
    if (inert) {
      const r = check(s, me.name, "Pilot: come alongside", [{ label: "Pilot + DEX", dm: me.dm }, ...mdriveDM(us)], 6);
      if (r.effect! < 0) { say(s, "player", `${me.name} brings us in but misses the mate: no boarding this round.`, r, "dock"); return; }
      say(s, "player", `${me.name} brings us alongside the ${them.name}${tube ? ", and the breaching tube burns through her hull" : " and clamps on"}.`, r, "dock");
    } else {
      const a = check(s, me.name, "Pilot: clamp on to an unwilling ship", [{ label: "Pilot + DEX", dm: me.dm }, { label: "unwilling target", dm: -2 }, ...mdriveDM(us)], 8);
      const b = check(s, them.crew.pilot.name, "Pilot: keep them off", [{ label: "Pilot + DEX", dm: them.crew.pilot.dm }, ...mdriveDM(them)], 8);
      if (a.total <= b.total) { say(s, "player", `${me.name} tries to clamp on; the ${them.name} slips away (${b.total} against ${a.total}).`, vs(a, b), "dock"); return; }
      say(s, "player", `${me.name} matches her course and clamps on (${a.total} against ${b.total}).`, vs(a, b), "dock");
    }
    s.docked = true; s.moved = s.minutes;
  }
  launchBoarders(s, tube, gunners);
}

/** Our boarders go across: the fight aboard her is settled in 2D rounds (Core p175). */
function launchBoarders(s: CombatState, tube: boolean, gunners = false): void {
  const sh = s.ships.player, c = sh.crew, p = pickParty(sh, gunners);
  const duties = { pilot: c.pilot, tactics: c.tactics, leadership: c.leadership, sensors: c.sensors, engineer: c.engineer, boarders: c.boarders };
  s.boarding = { since: s.round, rounds: sum(roll(s, 2)), dm: 0, by: "player", ...(tube ? { tube: true } : {}), ...(p.names.length ? { party: p.names } : {}), ...(!p.marines && p.names.length ? { duties } : {}) };
  lockBoarding(s);
  const who = partyText(sh, gunners), f = noteBoardFight(s);
  say(s, "player", `${who[0]!.toUpperCase()}${who.slice(1)}, led by ${f.lead}, ${p.n === 1 ? "goes" : "go"} across${tube ? " through the breaching tube" : ""}, ${f.ours} against her ${f.theirs}: the fight aboard her is settled in ${plural(s.boarding.rounds, "round")}.`, undefined, "dock");
  if (p.gunners.length) say(s, "player", `${andList(p.gunners)} ${p.gunners.length === 1 ? "leaves a gun, which fires" : "leave the guns, which fire"} at DM−2 until the boarders are back.`);
  // With no marines, everyone who can fight goes: their posts (all but the guns) pass to whoever stays.
  if (!p.marines && p.names.length) {
    sh.away = [...p.names];
    const handed: string[] = [];
    for (const name of p.away) { const t = handOver(sh, name); if (t) handed.push(t); }
    // handOver counts them out of the fighters: those across still fight, so put them back.
    c.fighters += p.away.filter((n) => sh.roster!.fighters.includes(n)).length;
    if (handed.length) say(s, "player", `With them across: ${handed.join("; ")}.`);
  }
}

/** Our boarders called back (Pull the boarders back): across again, and we cast off. */
function pullBack(s: CombatState): void {
  if (s.boarding?.by !== "player") return;
  const n = acrossNow(s).length;
  say(s, "player", `We call the boarders back: ${n === 1 ? "our one boarder comes" : `all ${n} come`} back across, and we cast off from the ${s.ships.pirate.name}.`, undefined, "dock");
  castOff(s);
}

/** The boarding over and neither ship taken: our people back across, the two ships apart, and the fight goes on. */
function castOff(s: CombatState): void {
  boardersBack(s);
  s.docked = false; s.boarding = null; s.moved = s.minutes;
}

/**
 * The compartments a fight aboard goes through, from the way in to the bridge (the strip on the fight panel and each
 * round's line). A small craft has few.
 */
export function boardingPlaces(tons: number): string[] {
  if (tons < 100) return ["the airlock", "the cabin", "the cockpit"];
  if (tons < 400) return ["the airlock", "the corridors", "the hold", "engineering", "the bridge"];
  return ["the airlock", "the corridors", "the hold", "the staterooms", "engineering", "the bridge"];
}

/** How the table's roll will read (Core p175), from the boarders' side. */
type Swing = "storm" | "in" | "on" | "back" | "rout";
const swingOf = (diff: number): Swing => (diff >= 7 ? "storm" : diff >= 4 ? "in" : diff >= -3 ? "on" : diff >= -6 ? "back" : "rout");

/**
 * The fight aboard begun, or begun again: the table's dice rolled now with the DMs as they stand (the user's, 8
 * December 2026), and the wounds to ours that roll brings planned (the same as before, dealt as the rounds go).
 */
function lockBoarding(s: CombatState): void {
  const b = s.boarding;
  if (!b) return;
  const { by, atk, defence, party } = boardingDMs(s);
  const us = s.ships.player.crew;
  const a = by === "player" ? check(s, party.hand.name, "Boarding action", atk, 0) : check(s, "the boarders", "Boarding action", atk, 0);
  const d = by === "player" ? check(s, "her crew", "Repel boarders", defence, 0) : check(s, us.boarders.name, "Repel boarders", defence, 0);
  const sw = swingOf(a.total - d.total);
  const wounds = by === "player"
    ? (sw === "storm" || sw === "in" ? 1 : sw === "back" ? d3(s) : 0)
    : (sw === "back" || sw === "rout" ? 1 : sw === "in" ? d3(s) : 0);
  b.roll = { a, d }; b.of = b.rounds; b.from = b.at ?? 0; b.at = b.from; b.wounds = wounds;
}

const BEATS: Record<"ours" | "theirs", Record<Swing, string[]>> = {
  ours: {
    storm: ["{who} leads the rush into {place}: her crew are falling back.", "{place} taken almost without a shot: her crew are giving ground everywhere.", "Her crew are throwing down their weapons in {place}."],
    in: ["{who}'s team clears {place} after a sharp firefight.", "Slow going, a hatch at a time, but {place} {is} ours.", "{who} reports {place} secure; the next hatch is sealed, and they're cutting through."],
    on: ["A firefight in {place}: neither side gives ground.", "{who} is pinned down in {place}, behind a barricade of crates.", "Gunfire in {place}; {who} calls for more charges for the hatches."],
    back: ["Her crew have {place} covered: our boarders can't get past.", "{who} is taking heavy fire in {place}.", "Our boarders hold {place}, just: her crew keep coming."],
    rout: ["Her crew counter-attack in {place}; our boarders give ground.", "{who} reports her crew everywhere: our boarders are pushed back to {place}.", "It's going badly in {place}: our boarders are cut off from each other."],
  },
  theirs: {
    storm: ["The boarders are through {place}; {who} falls back to the next hatch.", "They're everywhere: {place} {is} lost.", "{place} {is} gone: the boarders are pushing on."],
    in: ["The boarders take {place} after a hard fight; {who} holds the next hatch.", "{who} is driven out of {place}.", "Slowly, the boarders work their way through {place}."],
    on: ["A firefight in {place}: {who} holds them there.", "Neither side gives ground in {place}.", "{who} keeps the boarders pinned in {place}."],
    back: ["{who} pins the boarders down in {place}.", "The boarders can't get past {place}: {who} has it covered.", "The boarders are taking heavy fire in {place}."],
    rout: ["{who} leads a counter-attack in {place}: the boarders fall back.", "The boarders give up {place}, back towards their own ship.", "The boarders are breaking: {who} drives them out of {place}."],
  },
};

/**
 * A round of the fight aboard (the user's, 8 December 2026): where it has got to, and a line leaning towards how
 * it will end; one of the wounds to ours that ending brings, now and then; and the rounds left.
 */
function boardingBeat(s: CombatState): void {
  const b = s.boarding!, ours = b.by === "player", n = b.rounds;
  const tail = ` ${plural(n, "round")} to go.`;
  if (!b.roll) { say(s, b.by ?? "pirate", `The fight aboard ${ours ? "her" : "us"} goes on: settled in ${plural(n, "more round")}.`, undefined, "dock"); return; }
  const places = boardingPlaces(s.ships[ours ? "pirate" : "player"].tons), last = places.length - 1;
  const sw = swingOf(b.roll.a.total - b.roll.d.total), from = b.from ?? 0, of = Math.max(1, b.of ?? n), t = Math.min(1, (of - n) / Math.max(1, of - 1));
  // Storming: right through to the bridge; in: most of the way; going on: halfway; beaten back: held near the way in.
  const reach = Math.max(from, sw === "storm" ? last : sw === "in" ? last - 1 : sw === "on" ? Math.floor(last / 2) : 1);
  b.at = sw === "back" ? (t < 0.5 ? Math.max(from, 1) : Math.max(0, Math.max(from, 1) - 1))
    : sw === "rout" ? (t < 0.4 ? Math.max(from, 1) : 0)
    : Math.min(last, from + Math.round(t * (reach - from)));
  const people = ours ? acrossNow(s) : ourPeople(s.ships.player, false);
  const who = people.length ? people[pick(s, people.length)]! : ours ? "Our boarders" : "Our crew";
  const pool = BEATS[ours ? "ours" : "theirs"][sw], place = places[b.at]!;
  let k = b.said === undefined ? pick(s, pool.length) : pick(s, pool.length - 1);
  if (b.said !== undefined && k >= b.said) k++;
  b.said = k;
  const text = pool[k]!.replace("{who}", who).replace("{place}", place).replace("{is}", place.endsWith("s") ? "are" : "is");
  // Coloured for the side it favours: the boarders' when they gain, the defenders' when they hold.
  const gaining = sw === "storm" || sw === "in", favours: Side | "both" = sw === "on" ? "both" : gaining === ours ? "player" : "pirate";
  say(s, favours, `${text[0]!.toUpperCase()}${text.slice(1)}${tail}`, undefined, "dock");
  // One of the wounds this stretch brings, now and then: the rest when it's settled.
  const w = b.wounds ?? 0;
  if (w > 0 && people.length && pick(s, n + 1) < w) {
    b.wounds = w - 1;
    woundOurs(s, people, 1, `In ${place}`);
  }
}

/** The fight aboard as the fight panel shows it: who is boarding whom, the compartments, how far, the rounds left. */
export function boardingView(s: CombatState): { ours: boolean; places: string[]; at: number; rounds: number } | null {
  const b = s.boarding;
  if (!b) return null;
  const ours = b.by === "player";
  return { ours, places: boardingPlaces(s.ships[ours ? "pirate" : "player"].tons), at: b.at ?? 0, rounds: b.rounds };
}

/** Our boarders back across (or the fight over): any posts they left given back to those still standing. */
function boardersBack(s: CombatState): void {
  const sh = s.ships.player, b = s.boarding?.by === "player" ? s.boarding : null;
  if (!sh.away) return;
  delete sh.away;
  const c = sh.crew, gone = new Set([...(sh.down ?? []), ...(sh.lost ?? [])]);
  for (const [k, h] of Object.entries(b?.duties ?? {}) as [keyof NonNullable<Boarding["duties"]>, Hand][]) if (h && !gone.has(h.name)) c[k] = h;
}

/**
 * Boarding losses (house rule, the user's choice 2026-12-02: the Core Rulebook's quick rule, p175, counts none, and
 * only has the attackers killed or captured when they can't get back to their ship). Their boarders thrown back lose
 * as ours do, D3 out of the fight or 1D (loseTheirs), so they can't come again for ever. From our side, attacking or defending: beaten by 7 or more, 1D of ours killed or captured (defending,
 * killed); beaten by 4 to 6, D3 of ours wounded; winning by 4 or more, one wounded. A wound is 3D (a gunshot); the
 * fighting going on costs nobody. Boarders still aboard her when we jump, she breaks off or she blows apart are lost (a wreck still docked to us,
 * they come back across).
 */
const BOARD_WOUND_DICE = 3;
const d3 = (s: CombatState) => Math.ceil(d6(s) / 2);

/** The boarding fight as it stands now (boardFight), noted on the fight: who leads ours, and how many on each side. */
function noteBoardFight(s: CombatState): NonNullable<CombatState["boardFight"]> {
  const { by, party, held } = boardingDMs(s), before = prisonersOf(s.boardFight);
  const f = by === "player" ? { by, lead: party.hand.name, ours: party.n, theirs: held.n, aboard: s.ships.pirate.crew.aboard } : { by, lead: held.hand.name, ours: held.n, theirs: party.n };
  return s.boardFight = { ...f, ...(before ? { held: before } : {}) };
}
/** Those of hers in our hands from the fights aboard. */
export const prisonersOf = (f: CombatState["boardFight"]): number => (f?.gaveUp ?? 0) + (f?.held ?? 0);

/** Those who fought of all her crew, where some couldn't (playtest: "3 of ours against 7 of hers", then a bounty on "her 11 crew"). */
const hersOf = (f: NonNullable<CombatState["boardFight"]>) => (f.aboard && f.aboard > f.theirs ? `, the fighters among her ${f.aboard} crew` : "");

/**
 * Who defends against boarders: every hand fit to fight, the gunners too (Core p175 counts the crew; the Navy run read
 * "9 of them against our 34" as the guns left unmanned).
 */
const ALL_HANDS = "every hand fit to fight, the gunners too";

/** The boarding fight in a few words for the ship's log (boardFight), or "" if there was none. */
export function boardFightText(f: CombatState["boardFight"]): string {
  if (!f) return "";
  const { held = 0, ...last } = f;
  if (held) return `${boardFightText(last)} ${held} of them, taken before that, ${held === 1 ? "is" : "are"} our ${held === 1 ? "prisoner" : "prisoners"} too.`;
  if (f.foot) return `${f.by === "player" ? `Led by ${f.lead}, ${f.ours} of ours fought it out aboard her against ${f.theirs} of hers` : `Their boarders, ${f.theirs} of them, fought it out aboard us against ${f.ours} of ours, ${f.lead} leading`}, in ${plural(f.foot, "round")} of six seconds.${f.gaveUp ? ` ${f.gaveUp} of them ${f.gaveUp === 1 ? "is our prisoner" : "are our prisoners"}.` : ""}`;
  return f.by === "player" ? `Led by ${f.lead}, ${f.ours} of ours against ${f.theirs} of hers${hersOf(f)}.`
    : `Their boarders ${f.theirs} against our ${f.ours} (${ALL_HANDS}), ${f.lead} leading our defence.${f.gaveUp ? ` With their ship out of it, ${f.gaveUp === 1 ? "the one aboard us" : `the ${f.gaveUp} aboard us`} gave up.` : ""}`;
}

/** Ours who would be in a boarding fight, still standing: the marines going across (or the fighters), or the defenders. */
function ourPeople(sh: CombatShip, across: boolean): string[] {
  const r = sh.roster;
  if (!r) return [];
  const gone = new Set([...(sh.down ?? []), ...(sh.lost ?? [])]);
  return (across && (sh.crew.marines ?? 0) > 0 ? r.marines : r.fighters).filter((n) => !gone.has(n));
}

/** Those still aboard our ship who can fight while a party of ours is across. */
export function fightersAtHome(s: CombatState): number {
  const sh = s.ships.player, r = sh.roster, gone = acrossNow(s);
  return r ? Math.max(0, sh.crew.fighters - gone.filter((n) => r.fighters.includes(n)).length) : sh.crew.fighters;
}

/** n of them wounded (3D each, landed after the fight like any other wound); those it drops are out at once. */
function woundOurs(s: CombatState, names: readonly string[], n: number, what: string): void {
  const hit = wound(s, s.ships.player, names, n, () => sum(roll(s, BOARD_WOUND_DICE)));
  if (!hit.length) return;
  say(s, "player", `${what}: ${andList(hit)} ${hit.length === 1 ? "is" : "are"} hurt.`, undefined, "crit");
  knockOut(s, "player");
}

/** n of them lost (killed, or captured and gone with her), never the last aboard; their duties handed on. */
function loseOurs(s: CombatState, names: readonly string[], n: number, how: string): void {
  const sh = s.ships.player, lost = (sh.lost ??= []), down = (sh.down ??= []);
  const aboard = (sh.people ?? []).filter((p) => !lost.includes(p)).length;
  const pool = [...names], gone: string[] = [], handed: string[] = [];
  for (let k = 0; k < Math.min(n, aboard - 1) && pool.length; k++) gone.push(pool.splice(pick(s, pool.length), 1)[0]!);
  // All of them out before their duties are handed on, so none goes to another of the lost.
  const fresh = gone.filter((who) => !down.includes(who));
  lost.push(...gone); down.push(...fresh);
  for (const who of fresh) { const t = handOver(sh, who); if (t) handed.push(t); }
  if (gone.length) say(s, "player", `${andList(gone)} ${gone.length === 1 ? "is" : "are"} ${how}.${handed.length ? ` ${handed.map((t) => t[0]!.toUpperCase() + t.slice(1)).join(". ")}.` : ""}`, undefined, "crit");
}

/** Our boarders still aboard one of theirs as the two part for good (she runs, breaks up, or we jump): all lost. */
function strandBoarders(s: CombatState, how: string, any = false): void {
  const aboard = s.boarding?.by === "player" || (any && (s.wing ?? []).some((p) => p.boarding?.by === "player"));
  if (aboard) { const sh = s.ships.player; loseOurs(s, acrossNow(s), sh.people?.length ?? 0, how); delete sh.away; }
}

/**
 * The Core Rulebook's quick boarding rule (p175): both sides 2D + DMs, the defender's total off the attacker's.
 * Superior Skills and Tactics (+2) to the side whose best fighter is the better; Superior Numbers (+1) or Vastly
 * Superior (+3, twice as many) to the bigger side; DM-2 to a defender with no marines on duty; DM+1 to boarders who
 * came through a breaching tube (High Guard). Personal armour and weapons aren't modelled, so an armoury aboard
 * stands for them (house reading): Superior Armour and Superior Weaponry (+1 each) against a ship with none.
 */
function settleBoarding(s: CombatState): void {
  const { by, atk, defence, party, held } = boardingDMs(s), dfn = s.ships[other(by)];
  if (by === "player") { settleOurs(s, atk, defence, party, held); return; }
  settleTheirs(s, atk, defence, dfn);
}

/** Both sides' DMs for the fight aboard now (Core p175, as above). */
function boardingDMs(s: CombatState) {
  const b = s.boarding!, by: Side = b.by ?? "pirate", def: Side = other(by);
  const att = s.ships[by], dfn = s.ships[def];
  const across = by === "player" ? acrossNow(s) : [];
  const lead = (marine: boolean) => att.roster?.duties.boarders.find((h) => across.includes(h.name) && (!marine || att.roster!.marines.includes(h.name)));
  const party = by === "player"
    ? (b.party ? { n: across.length, hand: lead(true) ?? lead(false) ?? att.crew.boarders } : boardingParty(att))
    : { n: att.crew.fighters, hand: att.crew.boarders };
  const held = { n: dfn.crew.fighters, hand: dfn.crew.boarders };
  const { atk, defence } = sidesDMs(s, by, party, held);
  atk.push({ label: "breaching tube", dm: b.tube ? 1 : 0 }, { label: "the fight so far", dm: b.dm > 0 ? 2 : 0 });
  defence.push({ label: "the fight so far", dm: b.dm < 0 ? 2 : 0 });
  return { by, atk, defence, party, held };
}

/** The DMs of `by` boarding the other side with `party` against `held`, whoever started it (Core p175). */
function sidesDMs(s: CombatState, by: Side, party: { n: number; hand: Hand }, held: { n: number; hand: Hand }) {
  const att = s.ships[by], dfn = s.ships[other(by)];
  const numbers = (x: number, y: number) => (x >= 2 * Math.max(1, y) ? 3 : x > y ? 1 : 0);
  const kit = (x: CombatShip, y: CombatShip) => (x.armoury && !y.armoury ? 1 : 0);
  return {
    atk: [
      { label: "boarders' skill", dm: party.hand.dm > held.hand.dm ? 2 : 0 },
      { label: "numbers", dm: numbers(party.n, held.n) },
      { label: "armour from the armoury", dm: kit(att, dfn) },
      { label: "weapons from the armoury", dm: kit(att, dfn) },
    ],
    defence: [
      { label: "defenders' skill", dm: held.hand.dm > party.hand.dm ? 2 : 0 },
      { label: "numbers", dm: numbers(held.n, party.n) },
      { label: "armour from the armoury", dm: kit(dfn, att) },
      { label: "weapons from the armoury", dm: kit(dfn, att) },
      { label: "no marines on duty", dm: marinesHome(s, other(by)) === 0 ? -2 : 0 },
    ],
  };
}

/**
 * The boarders routed, those they came for go after them across the tube (Core p175: a boarding of their own at DM+4).
 * The same DMs whichever side it is (the user's, 17 December 2026: theirs had none when we went after them).
 */
function counterBoard(s: CombatState, by: Side, party: { n: number; hand: Hand }, held: { n: number; hand: Hand }): { won: boolean; a: Roll; d: Roll } {
  const { atk, defence } = sidesDMs(s, by, party, held), ours = by === "player";
  const a = check(s, ours ? party.hand.name : "her crew", "Counter-boarding", [...atk, { label: "they were routed", dm: 4 }], 0);
  const d = check(s, ours ? "their crew" : held.hand.name, ours ? "Hold their ship" : "Hold the ship", defence, 0);
  return { won: a.total - d.total >= 4, a, d };
}

/** Our people after routed boarders, into their ship: true if she is taken. */
function goAfter(s: CombatState, party: { n: number; hand: Hand }): boolean {
  const them = s.ships.pirate.crew, c = counterBoard(s, "player", party, { n: them.fighters, hand: them.boarders });
  if (c.won) { say(s, "player", `We take their ship: her crew surrender (${c.a.total} against ${c.d.total}).`, vs(c.a, c.d), "end"); s.outcome = "pirates disabled"; }
  else say(s, "player", `Her crew hold their ship (${c.d.total} against ${c.a.total}), and both ships cast off.`, vs(c.a, c.d), "dock");
  return c.won;
}

/** n of theirs out of the fight, beaten aboard our ship: killed, hurt or ours to hold until it's over. */
function loseTheirs(s: CombatState, n: number, how: string): void {
  const c = s.ships.pirate.crew, gone = Math.min(n, c.fighters);
  if (!gone) return;
  c.fighters -= gone; c.marines = Math.max(0, (c.marines ?? 0) - gone);
  s.ships.pirate.repelled = true;
  say(s, "pirate", `${gone} of their boarders ${gone === 1 ? "is" : "are"} ${how}.`, undefined, "crit");
}

/** Their boarding of us settled (Core p175). */
function settleTheirs(s: CombatState, atk: { label: string; dm: number }[], defence: { label: string; dm: number }[], dfn: CombatShip): void {
  const b = s.boarding!;
  const us = dfn.crew;
  const a = b.roll?.a ?? check(s, "the boarders", "Boarding action", atk, 0), d = b.roll?.d ?? check(s, us.boarders.name, "Repel boarders", defence, 0);
  const diff = a.total - d.total, f = noteBoardFight(s);
  say(s, "both", `The fight aboard, ${f.theirs} of them against our ${f.ours}: their boarders roll ${a.total}, our defence ${d.total}.`, a);
  const ours = ourPeople(dfn, false), left = (n: number) => (b.roll ? b.wounds ?? 0 : n);
  if (diff <= -4) woundOurs(s, ours, left(1), "Throwing them back");
  else if (diff >= 7) loseOurs(s, ours, d6(s), "killed holding the ship");
  else if (diff >= 4) woundOurs(s, ours, left(d3(s)), "The boarders fight their way in");
  if (diff <= -7) {
    // Soundly beaten, with their ship docked to ours: we may board them in turn at DM+4.
    loseTheirs(s, d6(s), "killed or captured");
    say(s, "player", "The boarders are routed, and our people go after them across the docking tube.", undefined, "dock");
    if (!goAfter(s, { n: us.fighters, hand: us.boarders })) castOff(s);
    return;
  }
  if (diff <= -4) {
    say(s, "player", "The boarders are thrown back to their ship, and both ships cast off.", undefined, "dock");
    loseTheirs(s, d3(s), "left hurt or dead behind them");
    castOff(s);
    return;
  }
  if (diff >= 7) { say(s, "pirate", "The boarders storm the ship and take it at once.", undefined, "end"); s.outcome = "boarded"; return; }
  if (diff >= 4) {
    // In, at 1D damage ignoring armour; the ship is theirs after 2D rounds of pacification.
    const pacify = sum(roll(s, 2));
    say(s, "pirate", `The boarders are in: ${pacify} rounds of fighting through the ship before it's theirs.`, undefined, "end");
    damage(s, "player", d6(s), 0, null);
    s.minutes += pacify * 6;
    if (!s.outcome) s.outcome = "boarded";
    return;
  }
  const loss = diff !== 0 ? sum(roll(s, 2)) : 0;
  s.boarding = { ...b, since: s.round, rounds: d6(s), dm: diff };
  lockBoarding(s);
  say(s, "both", `The fighting goes on${loss ? `, the ship taking ${loss} damage` : ""}: settled again in ${plural(s.boarding.rounds, "round")}.`);
  if (loss) damage(s, "player", loss, 0, null);
}

/**
 * Our boarding settled (Core p175's table, from our side). 7+: she is ours at once. 4 to 6: in, 1D damage to her
 * ignoring armour, and ours after 2D rounds of pacifying. 1 to 3 and -1 to -3: the fighting goes on 1D rounds, the
 * side ahead DM+2 next time, her hull 2D the worse. -4 to -6: our boarders fall back across the tube, and we cast off.
 * -7 or worse: routed, and her crew may come after them at DM+4 (pirates and the law; a merchant's crew cut the tube
 * and run instead: house rule, they want only to get away). They take our ship on 4 or more over our defence.
 */
function settleOurs(s: CombatState, atk: { label: string; dm: number }[], defence: { label: string; dm: number }[],
  party: { n: number; hand: Hand }, held: { n: number; hand: Hand }): void {
  const b = s.boarding!, them = s.ships.pirate;
  const a = b.roll?.a ?? check(s, party.hand.name, "Boarding action", atk, 0), d = b.roll?.d ?? check(s, "her crew", "Repel boarders", defence, 0);
  const diff = a.total - d.total, left = (n: number) => (b.roll ? b.wounds ?? 0 : n), f = noteBoardFight(s);
  say(s, "both", `The fight aboard the ${them.name}, ${f.ours} of ours against ${f.theirs} of hers${hersOf(f)}: our boarders roll ${a.total}, her crew ${d.total}.`, vs(a, d));
  const party0 = acrossNow(s);
  if (diff >= 7) { say(s, "player", `Our boarders storm the ${them.name} and take her at once: her crew surrender.`, undefined, "end"); woundOurs(s, party0, left(1), "Storming her"); boardersBack(s); s.outcome = "taken"; return; }
  if (diff >= 4) {
    const pacify = sum(roll(s, 2));
    say(s, "player", `Our boarders are in: ${pacify} rounds of fighting through her before she's ours.`, undefined, "end");
    woundOurs(s, party0, left(1), "Fighting through her");
    // In already: if the 1D wrecks her, there's no fight left to go on in the dark.
    boardersBack(s);
    s.boarding = null;
    damage(s, "pirate", d6(s), 0, null);
    s.minutes += pacify * 6;
    if (!s.outcome) s.outcome = "taken";
    return;
  }
  if (diff <= -7) {
    loseOurs(s, party0, d6(s), `killed or captured aboard the ${them.name}`);
    // Everyone back aboard to hold her: those who stayed and those who got back across.
    const ours0 = fightersAtHome(s) + acrossNow(s).filter((n) => s.ships.player.roster?.fighters.includes(n) ?? true).length;
    boardersBack(s);
    if (s.foe === "merchant") { say(s, "pirate", "Our boarders are routed back across the tube, and her crew cut it loose.", undefined, "dock"); castOff(s); return; }
    say(s, "pirate", "Our boarders are routed, and her crew come after them across the tube.", undefined, "dock");
    const c = counterBoard(s, "pirate", held, { n: ours0, hand: s.ships.player.crew.boarders });
    if (c.won) { say(s, "pirate", `They fight their way aboard and take the ship (${c.a.total} against ${c.d.total}).`, vs(c.a, c.d), "end"); s.outcome = "boarded"; return; }
    say(s, "player", `They're thrown back (${c.d.total} against ${c.a.total}), and both ships cast off.`, vs(c.a, c.d), "dock");
    castOff(s);
    return;
  }
  if (diff <= -4) { say(s, "pirate", "Our boarders are beaten back across the tube, and we cast off.", undefined, "dock"); woundOurs(s, party0, left(d3(s)), "Falling back"); castOff(s); return; }
  const loss = diff !== 0 ? sum(roll(s, 2)) : 0;
  s.boarding = { ...b, since: s.round, rounds: d6(s), dm: diff };
  lockBoarding(s);
  say(s, "both", `The fighting aboard her goes on${loss ? `, her hull taking ${loss} damage` : ""}: settled again in ${plural(s.boarding.rounds, "round")}.`);
  if (loss) {
    // The book's 2D Hull for a fight going on (Core p175) can wreck her: said so, before the wreck's own line.
    if (loss >= them.hull) say(s, "both", `The firefight in her corridors has torn the ${them.name} apart.`, undefined, "crit");
    damage(s, "pirate", loss, 0, null);
  }
}

/**
 * Her hull gone with our boarders still aboard (house rule, the user's choice 2026-12-04: the rules don't say). A
 * wreck has no power or life support (Core p171), but she is still docked to us, so the fight goes on in the dark
 * until it's settled, the Core's table read again each 1D rounds as before (her hull past caring); then whoever of
 * ours is left comes back across. 4+: her crew give in. -4 to -6: beaten back, D3 wounded. -7 or worse: 1D of them
 * killed or captured, the rest back across (her crew can't follow from a dead ship).
 */
function fightInTheDark(s: CombatState): void {
  const them = s.ships.pirate;
  say(s, "both", `Our boarders are still aboard the wreck: the fight goes on in the dark, without power or air.`, undefined, "dock");
  const party0 = acrossNow(s);
  if (s.boarding) { delete s.boarding.roll; delete s.boarding.wounds; }
  for (let k = 0; k < 30 && s.boarding; k++) {
    const b: Boarding = s.boarding;
    s.minutes = Math.round((s.minutes + Math.max(1, b.rounds) * 6) * 10) / 10;
    const { atk, defence, party } = boardingDMs(s);
    const a = check(s, party.hand.name, "Boarding action (in the dark)", atk, 0), d = check(s, "her crew", "Repel boarders", defence, 0);
    const diff = a.total - d.total;
    say(s, "both", `In the dark aboard the ${them.name}: our boarders roll ${a.total}, her crew ${d.total}.`, vs(a, d));
    if (diff >= 4) { say(s, "player", "Her crew give in; our boarders come back across.", undefined, "dock"); if (diff < 7) woundOurs(s, party0, 1, "The last of the fighting"); break; }
    if (diff <= -7) { loseOurs(s, party0, d6(s), `killed or captured aboard the wreck of the ${them.name}`); say(s, "player", "The rest of our boarders get back across.", undefined, "dock"); break; }
    if (diff <= -4) { woundOurs(s, party0, d3(s), "Falling back"); say(s, "player", "Our boarders are beaten back across the tube.", undefined, "dock"); break; }
    s.boarding = { ...b, since: s.round, rounds: d6(s), dm: diff };
    if (k === 29) say(s, "both", "The fighting dies away in the dark; our boarders come back across.", undefined, "dock");
  }
  boardersBack(s);
  s.boarding = null;
}

/** The fight aboard, whichever of theirs it is with, if it has only just begun and so can be fought out on foot instead (the user's, 25 December 2026). */
export function boardingBegun(s: CombatState): { key: string; ours: boolean; ship: CombatShip; kind: ShipKind; party: string[]; tube: boolean; ready: boolean; foot?: Foot } | null {
  if (s.outcome || s.pending) return null;
  const p = enemiesOf(s).find((x) => x.boarding), b = p?.boarding;
  if (!p || !b || (!b.foot && (b.said !== undefined || b.dm !== 0))) return null;
  const ours = b.by === "player";
  return { key: p.key, ours, ship: p.ship, kind: p.kind ?? kindNow(s), party: ours ? acrossNow(s) : ourPeople(s.ships.player, false), tube: !!b.tube, ready: !!b.ready, ...(b.foot ? { foot: b.foot } : {}) };
}

/** What a fight aboard fought out on foot came to (ground/boarding.ts). */
export interface FootOutcome {
  won: boolean; rounds: number; lead: string;
  /** Ours who were in it: their wounds from it, and how it left them ("back": across again by the way they came). */
  ours: { name: string; hit: Hit | null; fate: "up" | "out" | "dead" | "taken" | "back" }[];
  /** Theirs: in it, killed, and down or taken. */
  theirs: { n: number; dead: number; held: number };
  /** What stray shots did to the ship it was fought in (High Guard p133). */
  hits: { at: Location; severity: number }[];
}

/**
 * The fight aboard settled by the fight on foot instead of the table (Core p175), with real wounds and losses in place
 * of the table's. Ours across and winning, she is taken; beaten, those who didn't get back are lost, and any but a
 * merchant's crew come after them if nobody did. Theirs across and winning, we are boarded; beaten, those who didn't get
 * back are our prisoners, and if nobody did we go after them as when the table has them routed.
 */
export function settleOnFoot(s: CombatState, key: string, r: FootOutcome): void {
  focusOn(s, key);
  const b = s.boarding, us = s.ships.player, them = s.ships.pirate;
  if (!b) return;
  const ours = b.by === "player", side: Side = ours ? "pirate" : "player", n = r.ours.length, of = (...f: string[]) => r.ours.filter((x) => f.includes(x.fate)).map((x) => x.name);
  const beaten = r.theirs.dead + r.theirs.held;
  // Settled: none of them left aboard to give themselves up with their ship (boardersGiveUp).
  delete b.foot; b.rounds = 0;
  const before = prisonersOf(s.boardFight);
  s.boardFight = { ...(before ? { held: before } : {}), by: b.by ?? "pirate", lead: r.lead, ours: n, theirs: r.theirs.n, foot: r.rounds, ...(ours ? { aboard: them.crew.aboard } : r.theirs.held ? { gaveUp: r.theirs.held } : {}) };
  // The ships wait while it lasts: only what runs past the round in hand is more time (house rule 7).
  s.minutes = Math.round((s.minutes + Math.max(0, r.rounds / 10 - 6)) * 10) / 10;
  say(s, "both", `Fought out on foot aboard ${ours ? `the ${them.name}` : "us"}, ${n} of ours against ${r.theirs.n} of ${ours ? "hers" : "theirs"}, in ${plural(r.rounds, "round")} of six seconds. Of theirs, ${r.theirs.dead} dead and ${r.theirs.held} down or taken.`, undefined, "dock");
  them.crew.fighters = Math.max(0, them.crew.fighters - beaten);
  if (them.crew.marines) them.crew.marines = Math.max(0, them.crew.marines - beaten);
  them.crew.aboard = Math.max(0, them.crew.aboard - r.theirs.dead);
  if (r.theirs.dead) them.crew.slain = (them.crew.slain ?? 0) + r.theirs.dead;
  if (!ours && beaten) them.repelled = true;
  // The wounds of those who are ours still; then those who are not.
  const left = ours && !r.won ? of("dead", "out", "taken") : [], hurt = (names: readonly string[]) => { for (const x of r.ours) if (x.hit && names.includes(x.name)) (us.injuries ??= []).push(x.hit); };
  const back = r.ours.map((x) => x.name).filter((x) => !left.includes(x));
  hurt(back); knockOut(s, "player");
  if (left.length) {
    const dead = of("dead"), held = of("out", "taken");
    if (dead.length) loseOurs(s, dead, dead.length, `killed aboard the ${them.name}`);
    if (held.length) loseOurs(s, held, held.length, `captured aboard the ${them.name}`);
    // The last of us alive is never lost (loseOurs): back aboard, as hurt as they were.
    hurt(left.filter((x) => !us.lost?.includes(x))); knockOut(s, "player");
  }
  if (ours) boardersBack(s);
  // The fight aboard is over: a stray shot that finishes her doesn't start it again in the dark.
  s.boarding = null;
  for (const h of r.hits) if (!s.outcome) { say(s, side, "Stray shots have holed something that matters.", undefined, "crit"); critical(s, side, h.severity, h.at); }
  if (s.outcome) return;
  s.boarding = b;
  if (ours && r.won) { say(s, "player", `Her bridge is ours, and the ${them.name} with it: what is left of her crew surrender.`, undefined, "end"); s.boarding = null; s.outcome = "taken"; return; }
  if (ours) {
    const next = !back.length && s.foe !== "merchant" && them.crew.fighters > 0;
    say(s, "pirate", back.length ? "Those of our boarders who can get back across, and we cast off." : next ? "None of our boarders come back, and her crew come after them across the tube." : "None of our boarders come back, and her crew cut the tube loose.", undefined, "dock");
    if (next) { s.boarding = null; board(s); } else castOff(s);
    return;
  }
  if (!r.won) { say(s, "pirate", "The boarders have the bridge, and the ship with it.", undefined, "end"); s.boarding = null; s.outcome = "boarded"; return; }
  const fit = of("up").length;
  if (beaten >= r.theirs.n && fit) {
    say(s, "player", "None of the boarders get back, and our people go after them across the docking tube.", undefined, "dock");
    if (goAfter(s, { n: fit, hand: us.crew.boarders })) { s.boarding = null; return; }
  } else say(s, "player", "The boarders are thrown back, and both ships cast off.", undefined, "dock");
  castOff(s);
}

/** Whether a side is out of it: no hull, or no drive and no weapons. */
function checkEnd(s: CombatState): void {
  const p = s.ships.pirate;
  // Dead in space for a round from an ion hit isn't disabled: it passes (a merchant gives up meanwhile: targets.ts).
  if (p.ionDrain) return;
  // Nor a ship built with no drive and no guns, until she is hit (playtest, 17 December 2026: an X-boat "crippled" without a shot).
  if (p.hull >= p.hullMax && !p.dry) return;
  // Our boarders are across: the fight aboard settles who has her (playtest, 16 December 2026: it ended the same round, with them aboard).
  if (s.boarding?.by === "player") return;
  const armed = p.mounts.some((m) => canFire(p, m) && m.groups.some((g) => !g.sand));
  if (thrustNow(s, "pirate") === 0 && !armed) { say(s, "pirate", `The ${p.name} drifts, drive and guns dead.`, undefined, "end"); s.outcome = "pirates disabled"; }
}

/** The pirates break off: they run from here on (combat/pirates.ts decides). */
export function breakOff(s: CombatState, why: string): void {
  // Not at Thrust 0: she can't run, so she fights on, or drifts once her guns are gone too (checkEnd). The year-long
  // legal run: "They break off with their drive damaged" for a ship that couldn't move.
  if (s.fleeing || thrustNow(s, "pirate") === 0) return;
  s.fleeing = true;
  if (s.docked) { strandBoarders(s, "carried off aboard her: killed or captured"); s.docked = false; s.boarding = null; }
  say(s, "pirate", `They break off ${why}.`);
}

/** The pirates' crew at their actions (or the ship's we escort, as our side): the same checks as the player's. */
export const lockOn = (s: CombatState, side: Side = "pirate") => sensorLock(s, side);
export const breakOurs = (s: CombatState) => breakLock(s, "pirate");
export const fixIt = (s: CombatState, loc: Location, side: Side = "pirate") => repair(s, side, loc);
export const jamIt = (s: CombatState, salvoId: string, side: Side = "pirate") => jam(s, side, salvoId);

/** Their ships in the fight, each with her own range and state (the one in focus from the fight's own fields), for the screen. */
export function enemiesOf(s: CombatState): Pair[] {
  return [pairOf(s), ...(s.wing ?? [])].sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * The best reaction for the other side to an attack on it (combat/pirates.ts, targets.ts), beyond point defence,
 * sand and dodging: screens against a meson gun, a fusion weapon or nuclear warheads; a repulsor or anti-torpedo
 * missiles against a salvo. Null if none applies.
 */
export function heavyReaction(s: CombatState, p: Pending, side: Side = "pirate"): Reaction | null {
  const me = s.ships[side], turn = s.turns[side];
  const manned = me.mounts.filter((m, i) => canFire(me, m) && me.crew.gunners[i] && !turn.used.includes(m.id));
  if (p.salvo) {
    const w = warheadOf(s.salvos.find((v) => v.id === p.salvo)?.warhead);
    const rep = manned.find((m) => m.groups.some((g) => g.repulsor));
    if (rep) return { how: "repulse", mount: rep.id };
    const at = w.torpedo ? manned.find((m) => m.missiles > 0 && warheadIn(m).antiTorpedo) : undefined;
    if (at) return { how: "antitorp", mount: at.id };
    if (w.nuclear && (me.screens?.damper ?? 0) >= (w.dd ? 5 : 1) && !turn.screened) return { how: "screen" };
    return null;
  }
  const g = s.ships[other(side)].mounts.find((m) => m.id === p.mount)?.groups[p.group ?? 0];
  if (!turn.screened && ((g?.meson && (me.screens?.meson ?? 0) > 0) || (g?.fusion && (me.screens?.damper ?? 0) > 0))) return { how: "screen" };
  return null;
}
export type { Hand };
