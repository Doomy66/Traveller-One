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
 */
import { foeOf, outcomeWords, type FoeId } from "./foes";
import { BANDS, BAND_NAME, LOCATIONS, LOCATION_NAME, type Band, type CombatShip, type Hand, type Location, type Mount, type WeaponGroup } from "./ships";
import { hurtPhys, physDown } from "../injury";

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

export interface LogLine {
  round: number;
  step: Step;
  side: Side | "both";
  text: string;
  roll?: Roll;
  /** For the range plot's animations. */
  fx?: "shot" | "hit" | "miss" | "missile" | "crit" | "move" | "sand" | "pd" | "dock" | "end";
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
}

export interface Intent { move: "close" | "open" | "hold"; keep: number; aid: boolean; /** In a dogfight, the pirates mean to clamp on if they win the round. */ board?: boolean }

/** What a side has done this round. */
export interface Turn {
  intent: Intent;
  /** Thrust points still kept for evasive action this round. */
  evade: number;
  /** The aid-gunners task chain DM for this round's attacks. */
  aidDM: number;
  /** Fire Control spent this round: its DM goes to the first attack (Core p161). */
  fcUsed?: boolean;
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
}

export type Outcome =
  | "complied" | "surrendered" | "boarded" | "destroyed" | "escaped" | "jumped"
  | "pirates fled" | "pirates disabled" | "pirates destroyed" | "boarders repelled"
  /** A fight we started (combat/targets.ts): the other ship heaved to for us; we called it off. */
  | "yielded" | "called off";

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
  "boarders repelled": "The boarders were thrown back; the pirates cast off and ran.",
  yielded: "The pirate ship heaved to; we boarded her.",
  "called off": "We broke off the attack.",
};

/** An outcome as said for who the other ship was (pirates, a patrol, rebels...). */
export function outcomeText(s: CombatState): string {
  const foe = foeOf(s.foe);
  if (s.outcome === "complied" && foe.complied) return foe.complied;
  const own = s.outcome ? foe.outcomes?.[s.outcome] : undefined;
  if (own) return own.replace(/\{ship\}/g, s.ships.pirate.name);
  return s.outcome ? outcomeWords(OUTCOME_TEXT[s.outcome], foe) : "";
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
  /** The side that caught the other unawares: DM+6 to its first Initiative (house rule on Core p165's surprise). */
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
  /** Whose law it was broken under, if a patrol makes an arrest: the world (hex, name), its Law Level and its authority (law.ts). */
  law?: { at: string; where: string; level: number; auth?: import("../law").Authority };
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
  /** Who is acting in this step (index into order), and who has finished it. */
  order: Side[];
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
  /** Docked by the pirates, and the boarding fight's rounds to go and its DM to the boarders. */
  docked: boolean;
  boarding: { rounds: number; dm: number } | null;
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
  /** A round has ended: the pirates look at how it's going before the next. */
  reviewDue: boolean;
  /** The round the range last changed, or the fight began. */
  moved: number;
  /** Rounds the pirates have been running with the player not chasing: two, and they're gone. */
  unchased: number;
  outcome: Outcome | null;
}

/** Thrust to change band from each band (Core p165). */
export const MOVE_COST: Readonly<Record<Band, number>> = { adjacent: 1, close: 1, short: 2, medium: 5, long: 10, veryLong: 25, distant: 50 };
/** Range DMs (Core p167); at Close and Adjacent ships dogfight, and the dogfight's DM stands instead. */
const RANGE_DM: Readonly<Record<Band, number>> = { adjacent: 0, close: 0, short: 1, medium: 0, long: -2, veryLong: -4, distant: -6 };
const MISSILE_FLIGHT: Readonly<Record<Band, number>> = { adjacent: 0, close: 0, short: 0, medium: 0, long: 1, veryLong: 4, distant: 10 };
export const other = (s: Side): Side => (s === "player" ? "pirate" : "player");
const bandIndex = (b: Band) => BANDS.indexOf(b);

// ---- Dice ----------------------------------------------------------------------

/** A die from the fight's own seeded stream: the same choices give the same fight, and a saved fight carries on. */
function d6(s: CombatState): number {
  s.rolls++;
  let h = (s.seed ^ Math.imul(s.rolls, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) % 6 + 1;
}
const roll = (s: CombatState, n: number) => Array.from({ length: n }, () => d6(s));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** A 2D check: who, what, the DMs and the target number; logged by the caller. */
function check(s: CombatState, who: string, what: string, dms: { label: string; dm: number }[], target: number): Roll {
  const dice = roll(s, 2), real = dms.filter((d) => d.dm !== 0);
  const total = sum(dice) + sum(real.map((d) => d.dm));
  return { who, what, dice, dms: real, total, target, effect: total - target };
}

function say(s: CombatState, side: Side | "both", text: string, roll?: Roll, fx?: LogLine["fx"]): void {
  s.log.push({ round: s.round, step: s.step, side, text, ...(roll ? { roll } : {}), ...(fx ? { fx } : {}) });
}

// ---- The ships' state ---------------------------------------------------------

/**
 * Power left for the drive and the weapons while an ion drain holds (High Guard p30): the plant's output (less for
 * a damaged plant) less the drain and the basic systems. The crew keep the drive going before the weapons (house
 * rule: the book leaves the choice to them). Null when nothing is drained: power isn't counted otherwise.
 */
function ionPower(sh: CombatShip): { drive: number; weapons: number } | null {
  if (!sh.power || !sh.ionDrain) return null;
  const p = sh.crits.power ?? 0, out = sh.power.available * (p >= 4 ? 0 : p === 3 ? 0.5 : p === 2 ? 0.8 : p === 1 ? 0.9 : 1);
  const left = Math.max(0, out - sh.ionDrain - sh.power.basic);
  const drive = sh.power.perThrust > 0 ? Math.floor(left / sh.power.perThrust) : 99;
  // The weapons get what the drive leaves, mount by mount: a share of them stays powered.
  const spare = left - Math.min(sh.thrust, drive) * sh.power.perThrust;
  return { drive, weapons: sh.power.rest > 0 ? Math.max(0, Math.min(1, spare / sh.power.rest)) : 1 };
}

/** Thrust a ship has now: less for a damaged drive or power plant, or power drained by an ion hit; more for an overloaded drive. */
export function thrustNow(s: CombatState, side: Side): number {
  const sh = s.ships[side], m = sh.crits.mdrive ?? 0, p = sh.crits.power ?? 0;
  if (m >= 5 || p >= 4) return 0;
  const t = Math.max(0, sh.thrust - Math.max(0, Math.min(3, m - 1))) + s.overload[side].thrust;
  const ion = ionPower(sh);
  return ion ? Math.min(t, ion.drive) : t;
}

/** The furthest band a ship's sensors can still see (Sensors critical hits, Core p170). */
function sensorReach(sh: CombatShip): number {
  const v = sh.crits.sensors ?? 0;
  return v >= 6 ? -1 : v >= 2 ? Math.max(0, 5 - v) : 6;
}

/** Whether a mount can do point defence: a turret with a laser in it, not a barbette or a fixed mount (Core p171; High Guard p31). */
export const pointDefence = (m: Mount) => !m.fixed && m.groups.some((g) => g.laser && g.kind !== "barbette");

/** Whether a turret holds a weapon besides sand. */
const hasGuns = (m: Mount) => m.groups.some((g) => !g.sand);
const gunsOf = (m: Mount) => m.groups.filter((g) => !g.sand).map((g) => g.label.toLowerCase()).join(" and ");

function canFire(sh: CombatShip, m: Mount): boolean {
  const share = ionPower(sh)?.weapons ?? 1;
  return m.state !== "disabled" && m.state !== "destroyed" && (sh.crits.power ?? 0) < 4 && sh.mounts.indexOf(m) < Math.round(share * sh.mounts.length);
}

/** A mount's weapon groups that can reach the target at this range (missiles and sand aside). */
function inRange(g: WeaponGroup, range: Band): boolean {
  return g.range !== null && bandIndex(range) <= bandIndex(g.range);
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
}

/** A fight, at its hail: the pirates call on the ship to heave to. */
export function startCombat(st: Start): CombatState {
  const s: CombatState = {
    seed: st.seed >>> 0, rolls: 0, round: 0, step: "hail", order: ["player", "pirate"], acting: 0,
    initiative: { player: 0, pirate: 0 }, rally: { player: 0, pirate: 0 },
    range: st.range, bank: 0, ships: { player: st.player, pirate: st.pirate },
    turns: { player: freshTurn(), pirate: freshTurn() }, locks: { player: false, pirate: false },
    salvos: [], struck: [], pending: null, log: [], fleeing: false, surrendered: false, docked: false, boarding: null,
    repairs: {}, overload: { player: { thrust: 0, tries: 0 }, pirate: { thrust: 0, tries: 0 } }, canJump: st.canJump, minutes: 0, reviewDue: false, moved: 0, unchased: 0, outcome: null,
    ...(st.surprise ? { surprise: st.surprise } : {}), ...(st.foe ? { foe: st.foe } : {}), ...(st.by ? { by: st.by } : {}),
  };
  if (st.by === "player") return s;
  say(s, "pirate", `A ship at ${BAND_NAME[st.range]} range, ${st.pirate.name} (${st.pirate.type}, ${st.pirate.tons} t), hails: "${foeOf(st.foe).hail}"`, undefined, "move");
  return s;
}

/** Initiative for both, at the first round: 2D + Pilot + Thrust, and the captain's Tactics (naval) Effect (Core p165). */
function rollInitiative(s: CombatState): void {
  for (const side of ["player", "pirate"] as Side[]) {
    const sh = s.ships[side], c = sh.crew;
    // The captain may make a Tactics (naval) check (Core p165): one who has the skill does, and its Effect counts in full.
    const tDM = c.tactics.skill >= 0 ? check(s, c.tactics.name, "Tactics (naval)", [{ label: "Tactics + INT", dm: c.tactics.dm }], 8).effect! : 0;
    const r = check(s, c.pilot.name, "Initiative", [{ label: "Pilot", dm: Math.max(-3, c.pilot.skill) }, { label: "Thrust", dm: thrustNow(s, side) }, { label: "Tactics Effect", dm: tDM },
      { label: "surprise", dm: s.surprise === side ? 6 : 0 }], 0);
    s.initiative[side] = r.total;
    say(s, side, `${side === "player" ? "Our" : "Their"} Initiative: ${r.total}.`, r);
  }
  orderBy(s);
}

function orderBy(s: CombatState): void {
  const p = s.initiative.player + s.rally.player, q = s.initiative.pirate + s.rally.pirate;
  s.order = p >= q ? ["player", "pirate"] : ["pirate", "player"];
}

// ---- What the player can do ------------------------------------------------------

export interface Action {
  id: string;
  label: string;
  detail?: string;
  /** Grouped in the panel: the step's own, reactions, or always there. */
  group: "step" | "react" | "always";
  disabled?: string;
}

/** Everything open to the player now: a reaction if one is waiting, else the current step's actions and Done. */
export function actions(s: CombatState): Action[] {
  if (s.outcome) return [];
  const me = s.ships.player, turn = s.turns.player, out: Action[] = [];
  if (s.pending) {
    const p = s.pending;
    const missile = !!p.salvo, laser = !missile && p.mount ? groupOf(s, p) ?.laser : false;
    if (turn.evade > 0) out.push({ id: "react:evade", label: `Evasive action (${turn.evade} Thrust kept)`, detail: `Their attack takes DM−${Math.max(0, me.crew.pilot.skill)} (${me.crew.pilot.name}'s Pilot)`, group: "react" });
    for (const [i, m] of me.mounts.entries()) {
      if (!canFire(me, m)) continue;
      const g = me.crew.gunners[i];
      if (!g) continue;
      if (laser && m.groups.some((x) => x.sand)) {
        const why = m.sand <= 0 ? "No sand left" : turn.used.includes(m.id) ? "The turret has already fired this round: one weapon type a round" : null;
        out.push({ id: `react:sand:${m.id}`, label: `Sand from ${m.label}`, detail: `${g.name}: Gunner check; 1D + Effect more armour against this laser (${m.sand} canisters)${hasGuns(m) && !turn.sanded.includes(m.id) ? `. The turret's ${gunsOf(m)} can't fire this round` : ""}`, group: "react", ...(why ? { disabled: why } : {}) });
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
    out.push({ id: "hail:comply", label: "Heave to", detail: foeOf(s.foe).comply, group: "step" });
    out.push({ id: "hail:run", label: "Run", detail: "Open the range and try to lose them", group: "step" });
    out.push({ id: "hail:fight", label: "Fight", detail: "Stand and fight", group: "step" });
    return out;
  }
  if (s.order[s.acting] !== "player") return [];
  const thrust = thrustNow(s, "player");
  if (s.step === "manoeuvre") {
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
  }
  if (s.step === "attack" && !s.docked) {
    for (const [i, m] of me.mounts.entries()) {
      const g = me.crew.gunners[i];
      if (turn.used.includes(m.id)) continue;
      if (!canFire(me, m)) continue;
      if (m.fixed && s.dogfight?.on && !s.dogfight.winner) { out.push({ id: `none:${m.id}`, label: `${m.label}: can't bear`, detail: "A drawn dogfight: fixed mounts can't be brought to bear", group: "step", disabled: "No angle" }); continue; }
      if (!g) { out.push({ id: `none:${m.id}`, label: `${m.label}: nobody to man it`, group: "step", disabled: "No gunner" }); continue; }
      if (turn.sanded.includes(m.id) && hasGuns(m)) { out.push({ id: `none:${m.id}`, label: `${m.label}: cast sand this round`, detail: "A turret uses one weapon type a round", group: "step", disabled: "Sand used" }); continue; }
      for (const [k, grp] of m.groups.entries()) {
        if (grp.sand) continue;
        if (grp.missile) {
          out.push({ id: `launch:${m.id}:${k}`, label: `${m.label}: launch missiles`, detail: `${g.name}; ${m.missiles} left; ${MISSILE_FLIGHT[s.range] ? `${MISSILE_FLIGHT[s.range]} round${MISSILE_FLIGHT[s.range] === 1 ? "" : "s"} to arrive` : "strikes at once"}`, group: "step", ...(m.missiles <= 0 ? { disabled: "Empty: reload in the Actions step" } : {}) });
          continue;
        }
        const reach = inRange(grp, s.range);
        out.push({ id: `fire:${m.id}:${k}`, label: `${m.label}: fire ${grp.count > 1 ? `${grp.count} ` : ""}${grp.label}${grp.count > 1 ? "s" : ""}`, detail: `${g.name}, Gunner ${g.dm >= 0 ? "+" : ""}${g.dm}; ${grp.dice}D damage`, group: "step", ...(reach ? {} : { disabled: `Out of range (${BAND_NAME[grp.range!]} at most)` }) });
        if (reach && bandIndex(s.range) <= bandIndex("short")) {
          out.push({ id: `called:${m.id}:${k}:mdrive`, label: `${m.label}: aim at their drive`, detail: "Called shot, DM−2: a critical hit lands on the manoeuvre drive", group: "step" });
          out.push({ id: `called:${m.id}:${k}:weapon`, label: `${m.label}: aim at their weapons`, detail: "Called shot, DM−2: a critical hit lands on a weapon", group: "step" });
        }
      }
    }
  }
  if (s.step === "actions") {
    const c = me.crew;
    if (!turn.sensors && (me.crits.power ?? 0) < 4) {
      if (!s.locks.player) out.push({ id: "lock", label: "Sensor lock", detail: `${c.sensors.name}: Electronics (sensors) 8+; DM+2 to our attacks while it holds`, group: "step", ...(bandIndex(s.range) > sensorReach(me) ? { disabled: "The sensors can't see that far" } : {}) });
      if (s.locks.pirate) out.push({ id: "breaklock", label: "Break their lock", detail: `${c.sensors.name}: opposed Electronics (sensors)`, group: "step" });
      for (const v of s.salvos.filter((x) => x.from === "pirate" && x.seen)) out.push({ id: `ew:${v.id}`, label: `Jam the incoming missiles (${v.missiles})`, detail: `${c.sensors.name}: Electronics (sensors) 10+; Effect missiles lost`, group: "step" });
    }
    if (!turn.engineer) {
      for (const loc of LOCATIONS) {
        const sev = me.crits[loc] ?? 0;
        if (sev > 0 && repairable(loc, sev)) out.push({ id: `repair:${loc}`, label: `Repair: ${LOCATION_NAME[loc]} (Severity ${sev})`, detail: `${c.engineer.name}: Engineer 8+ at DM−${sev}${s.repairs[`player|${loc}`] ? `, +${s.repairs[`player|${loc}`]} for the work so far` : ""}`, group: "step" });
      }
      for (const m of me.mounts.filter((x) => x.state === "damaged" || x.state === "disabled")) out.push({ id: `fixmount:${m.id}`, label: `Repair ${m.label}`, detail: `${c.engineer.name}: Engineer 8+ at DM−${m.state === "damaged" ? 1 : 2}`, group: "step" });
      if (thrust > 0) out.push({ id: "overload", label: "Overload the drive", detail: `${c.engineer.name}: Engineer (m-drive) 10+; +1 Thrust next round, a risk to the drive`, group: "step" });
      if (s.canJump) {
        const why = jumpBlocked(s);
        out.push({ id: "jump", label: "Jump out", detail: "The jump in a hurry: a level harder (DM−2) than usual, with the risk of a misjump; the fight ends", group: "step", ...(why ? { disabled: why } : {}) });
      }
    }
    if (!turn.captain) out.push({ id: "rally", label: "Rally the crew", detail: `${c.leadership.name}: Leadership; its Effect adds to next round's Initiative`, group: "step" });
    for (const m of me.mounts.filter((x) => reloadable(me, x) && x.reloading !== s.round + 1)) {
      const st = me.stores ?? { sand: 0, missiles: 0 };
      out.push({ id: `reload:${m.id}`, label: `Reload ${m.label}`, detail: `From the magazine (${[m.groups.some((g) => g.missile) ? `${st.missiles} missiles` : "", m.groups.some((g) => g.sand) ? `${st.sand} sand canisters` : ""].filter(Boolean).join(", ")}); it can't fire or react next round`, group: "step" });
    }
  }
  out.push({ id: "done", label: "Done", detail: `End the ${STEP_NAME[s.step]} step`, group: "step" });
  // A fight we started on a ship that only wants to get away: we can let her go. Anyone else we can only surrender to.
  // They're running: we can stop chasing (a chase at equal Thrust goes on for ever otherwise).
  if (s.fleeing && !(s.by === "player" && s.foe === "merchant")) out.push({ id: "letgo", label: "Let them go", detail: "Stop the chase: they get away", group: "always" });
  if (s.by === "player" && s.foe === "merchant") out.push({ id: "calloff", label: "Break off the attack", detail: `Let the ${s.ships.pirate.name} go`, group: "always" });
  else if (!s.surrendered) out.push({ id: "surrender", label: "Surrender", detail: foeOf(s.foe).take.arrest ? "Cut the drive: they board and arrest the crew" : "Heave to: they board and take what they want", group: "always" });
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
  if (actions(s0).find((x) => x.id === id)?.disabled) return s0;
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
      say(s, "player", a === "run" ? "We run for it." : "We stand and fight.");
      s.turns.player.intent.move = a === "run" ? "open" : "close";
      beginRound(s);
      return run(s, pirates);
    case "surrender":
      s.surrendered = true;
      say(s, "player", "We signal our surrender and cut the drive.", undefined, "end");
      s.outcome = "surrendered";
      return s;
    case "letgo":
      say(s, "player", "We let them go.", undefined, "end");
      s.outcome = "pirates fled";
      return s;
    case "calloff":
      say(s, "player", "We break off the attack.", undefined, "end");
      s.outcome = "called off";
      return s;
    case "move": turn.intent.move = a as Intent["move"]; return s;
    case "keep": turn.intent.keep = Math.max(0, turn.intent.keep + (a === "more" ? 1 : -1)); return s;
    case "aid": turn.intent.aid = !turn.intent.aid; return s;
    case "fire": case "called": {
      const m = me.mounts.find((x) => x.id === a)!;
      attack(s, "player", m, Number(b), kind === "called" ? (c as Location) : null, pirates);
      return run(s, pirates);
    }
    case "launch": {
      const m = me.mounts.find((x) => x.id === a)!;
      launch(s, "player", m, pirates);
      return run(s, pirates);
    }
    case "lock": sensorLock(s, "player"); return s;
    case "breaklock": breakLock(s, "player"); return s;
    case "ew": jam(s, "player", a!); return s;
    case "repair": repair(s, "player", a as Location); return s;
    case "fixmount": fixMount(s, "player", a!); return s;
    case "overload": overload(s, "player"); return s;
    case "jump": jump(s); return s;
    case "rally": rally(s, "player"); return s;
    case "reload": reload(s, "player", a!); return s;
    case "done": finishPart(s); return run(s, pirates);
    default: return s;
  }
}

/** The pirates' side, played by combat/pirates.ts: called for their part of each step, and to react to attacks. */
export interface PirateMind {
  manoeuvre(s: CombatState): void;
  /** Their next attack this step, or null when they have finished firing. */
  attack(s: CombatState): { mount: string; group: number; called: Location | null; launch?: boolean } | null;
  actions(s: CombatState): void;
  react(s: CombatState, p: Pending): Reaction;
  /** At the end of each round: whether they break off. */
  review(s: CombatState): void;
  /** A ship we called on to heave to: whether she does (true), having said so in the log. */
  answer?(s: CombatState): boolean;
}

/**
 * A fight we start (combat/targets.ts), on a ship out of the traffic: we call on her to heave to, or open fire
 * without a word, catching her unawares (DM+6 to our first Initiative). Then the rounds run as any fight's.
 */
export function playerOpens(s0: CombatState, how: "demand" | "fire", mind: PirateMind): CombatState {
  const s = structuredClone(s0) as CombatState;
  const them = s.ships.pirate;
  if (how === "fire") {
    say(s, "player", `We open fire on the ${them.name} without warning, at ${BAND_NAME[s.range]} range.`, undefined, "shot");
    s.surprise = "player";
  } else {
    say(s, "player", `We call on the ${them.name} (${them.type}, ${them.tons} t) to heave to, at ${BAND_NAME[s.range]} range.`, undefined, "move");
    if (mind.answer) { if (mind.answer(s)) { s.outcome = "yielded"; return s; } }
    else say(s, "pirate", foeOf(s.foe).refuse ?? "They refuse.", undefined, "move");
  }
  s.turns.player.intent.move = "close";
  beginRound(s);
  return run(s, mind);
}

/** Run the fight on: the pirates' turns, salvos striking, steps ending, until the player has a choice to make. */
export function run(s: CombatState, pirates: PirateMind): CombatState {
  for (let guard = 0; guard < 200 && !s.outcome && !s.pending && s.step !== "hail"; guard++) {
    if (s.reviewDue) { s.reviewDue = false; pirates.review(s); continue; }
    // Salvos that arrive this round strike at the start of the Attack step.
    if (s.step === "attack") {
      const due = s.salvos.find((v) => v.roundsLeft <= 0 && !s.struck.includes(v.id));
      if (due) { strike(s, due, pirates); continue; }
    }
    const side = s.order[s.acting];
    if (side === "player") return s;
    if (s.step === "manoeuvre" || s.step === "dogfight") pirates.manoeuvre(s);
    else if (s.step === "attack") {
      const next = s.docked || s.surrendered ? null : pirates.attack(s);
      if (next) {
        const m = s.ships.pirate.mounts.find((x) => x.id === next.mount)!;
        if (next.launch) launch(s, "pirate", m, pirates); else attack(s, "pirate", m, next.group, next.called, pirates);
        continue;
      }
    } else if (s.step === "actions") pirates.actions(s);
    finishPart(s);
  }
  return s;
}

/** The side acting has finished its part of the step: on to the other, or the next step. */
function finishPart(s: CombatState): void {
  if (s.acting < s.order.length - 1) { s.acting++; return; }
  s.acting = 0;
  if (s.step === "manoeuvre") { resolveMovement(s); s.step = "attack"; s.struck = []; }
  else if (s.step === "dogfight") { resolveDogfight(s); s.step = "attack"; s.struck = []; }
  // A dogfight round has no Actions step: six seconds is no time for repairs, locks or a jump.
  else if (s.step === "attack") { if (s.dogfight?.on) endRound(s); else s.step = "actions"; }
  else if (s.step === "actions") endRound(s);
}

function beginRound(s: CombatState): void {
  s.round++;
  if (s.round === 1) rollInitiative(s);
  else orderBy(s);
  const keep = s.turns.player.intent;
  s.turns = { player: freshTurn(), pirate: freshTurn() };
  // Missiles not yet seen may be picked up at the start of each round: Average (8+) Electronics (sensors) (Core p173).
  for (const v of s.salvos.filter((x) => !x.seen)) {
    const tgt = s.ships[other(v.from)], c = tgt.crew.sensors;
    const r = check(s, c.name, "Electronics (sensors): spot incoming missiles", [{ label: "Electronics + INT", dm: c.dm }, { label: "sensor suite", dm: tgt.sensorDM }, sensorsHit(tgt)], 8);
    if (r.effect! >= 0) { v.seen = true; say(s, other(v.from), `${c.name} picks up ${v.missiles} missile${v.missiles === 1 ? "" : "s"} inbound.`, r, "missile"); }
  }
  // A turret reloaded in the last Actions step is busy this round: no attacks, no reactions (Core p172).
  for (const side of ["player", "pirate"] as Side[]) for (const m of s.ships[side].mounts) if (m.reloading === s.round) s.turns[side].used.push(m.id);
  // The player's last choice of movement carries over (Done keeps it), with the Thrust held back clipped to what there is.
  s.turns.player.intent = { move: keep.move, keep: Math.min(keep.keep, thrustNow(s, "player")), aid: false };
  // Within Close or Adjacent, ships that can both manoeuvre dogfight (Core pp173-174).
  const was = !!s.dogfight?.on, on = inDogfight(s);
  if (on && !was) say(s, "both", "Inside 10 km: a dogfight, in six-second rounds, pilot against pilot.", undefined, "move");
  if (!on && was) say(s, "both", "Out of the dogfight: back to six-minute rounds.", undefined, "move");
  s.dogfight = on ? { on: true, winner: was ? s.dogfight!.winner : null, margin: was ? s.dogfight!.margin : 0 } : { on: false, winner: null, margin: 0 };
  s.step = on ? "dogfight" : "manoeuvre";
  s.acting = 0;
}

/** Whether the ships are dogfighting: within Close or Adjacent, not docked, and both still able and willing to manoeuvre. */
function inDogfight(s: CombatState): boolean {
  return (s.range === "close" || s.range === "adjacent") && !s.docked && !s.surrendered && thrustNow(s, "player") > 0 && thrustNow(s, "pirate") > 0;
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
  const dms = (side: Side) => {
    const t = s.turns[side].intent, kept = Math.min(t.keep, T[side]);
    s.turns[side].evade = kept;
    return [
      { label: "Pilot + DEX", dm: s.ships[side].crew.pilot.dm },
      { label: `${s.ships[side].tons} tons`, dm: sizeDM(s.ships[side].tons) },
      { label: "Thrust put in", dm: T[side] - kept },
      { label: "last round's lead", dm: df.winner === side ? df.margin : 0 },
      ...mdriveDM(s.ships[side]),
    ];
  };
  const a = check(s, s.ships.player.crew.pilot.name, "Pilot: dogfight", dms("player"), 8);
  const b = check(s, s.ships.pirate.crew.pilot.name, "Pilot: dogfight", dms("pirate"), 8);
  const diff = a.total - b.total;
  // The lead carried into the next round is this round's own difference, without the lead it was given (it doesn't snowball).
  const lead = df.winner === "player" ? df.margin : df.winner === "pirate" ? -df.margin : 0, own = diff - lead;
  df.winner = diff > 0 ? "player" : diff < 0 ? "pirate" : null;
  df.margin = df.winner === "player" ? Math.max(0, own) : df.winner === "pirate" ? Math.max(0, -own) : 0;
  say(s, "both", df.winner ? `${df.winner === "player" ? `${s.ships.player.crew.pilot.name} outflies them` : "They outfly us"} (${Math.max(a.total, b.total)} against ${Math.min(a.total, b.total)}): DM+2 to the winner's attacks, DM−2 to the loser's.` : `Neither pilot gains the edge (${a.total} each): fixed mounts can't bear this round.`, a, "move");
  // Breaking away: more Thrust than the other, or the other letting you go (as one with no gun left to hold you with does).
  const intent = { player: s.turns.player.intent, pirate: s.turns.pirate.intent };
  const armed = (side: Side) => s.ships[side].mounts.some((m) => canFire(s.ships[side], m) && m.groups.some((g) => !g.sand));
  for (const side of ["player", "pirate"] as Side[]) {
    if (intent[side].move !== "open") continue;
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
  // Pirates who win alongside, with more Thrust than their target, clamp on.
  if (df.winner === "pirate" && intent.pirate.board && s.range === "adjacent" && T.pirate > T.player) {
    s.docked = true; s.moved = s.minutes;
    say(s, "pirate", "They match every turn and clamp on.", undefined, "dock");
  }
}

function endRound(s: CombatState): void {
  // Six minutes a round, or six seconds in a dogfight (Core p174).
  const length = s.dogfight?.on ? 0.1 : 6;
  s.minutes = Math.round((s.minutes + length) * 10) / 10;
  for (const side of ["player", "pirate"] as Side[]) {
    // An ion drain wears off once its round is done (High Guard p30).
    const sh0 = s.ships[side];
    if (sh0.ionDrain && (sh0.ionUntil ?? 0) <= s.round) {
      delete sh0.ionDrain; delete sh0.ionUntil;
      say(s, side, `${side === "player" ? "Our" : "Their"} power comes back as the ion surge clears.`);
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
      sh.crits[loc] = Math.max(sh.crits[loc] ?? 0, sh.patched?.[loc] ?? 1);
      if (loc === "sensors" && sh.crits[loc]! >= 2) s.locks[side] = false;
      say(s, side, `${side === "player" ? "Our" : "Their"} patch on the ${LOCATION_NAME[loc].toLowerCase()} gives way: Severity ${sh.crits[loc]} again.`, undefined, "crit");
    }
  }
  // Missiles in flight are minutes away: a six-second round doesn't bring them nearer.
  if (!s.dogfight?.on) for (const v of s.salvos) v.roundsLeft--;
  s.salvos = s.salvos.filter((v) => v.missiles > 0 && v.roundsLeft > -1);
  // Boarding under way: a round nearer the fight being settled.
  if (s.boarding && --s.boarding.rounds <= 0) settleBoarding(s);
  if (s.outcome) return;
  // Pirates on the run with nobody after them are soon gone (the fight needn't wait for Distant).
  if (s.fleeing && !s.docked && !s.dogfight?.on) {
    s.unchased = s.turns.player.intent.move === "close" ? 0 : s.unchased + 1;
    if (s.unchased >= 2) { say(s, "pirate", "They run, and nobody follows: they're soon off the scopes.", undefined, "end"); s.outcome = "pirates fled"; return; }
  }
  checkEnd(s);
  if (s.outcome) return;
  beginRound(s);
  s.rally = { player: 0, pirate: 0 };
  s.reviewDue = true;
}

// ---- Manoeuvre --------------------------------------------------------------------

/** Both ships' Thrust on movement, netted and banked against the band's cost (Core p165). */
function resolveMovement(s: CombatState): void {
  const thrust = { player: thrustNow(s, "player"), pirate: thrustNow(s, "pirate") };
  let net = 0;
  for (const side of ["player", "pirate"] as Side[]) {
    const t = s.turns[side].intent, spend = Math.max(0, thrust[side] - t.keep - (t.aid ? 1 : 0));
    // Any Thrust not spent on movement or aiding the gunners can dodge (Core pp166, 171).
    s.turns[side].evade = Math.max(0, thrust[side] - (t.move === "hold" ? 0 : spend) - (t.aid ? 1 : 0));
    net += t.move === "close" ? spend : t.move === "open" ? -spend : 0;
    if (t.aid && thrust[side] > 0) {
      const c = s.ships[side].crew.pilot;
      const r = check(s, c.name, "Pilot: aid the gunners", [{ label: "Pilot + DEX", dm: c.dm }, ...mdriveDM(s.ships[side])], 8);
      s.turns[side].aidDM = chainDM(r.effect!);
      say(s, side, `${c.name} steadies the ship for the gunners: DM${sign(s.turns[side].aidDM)} to this round's attacks.`, r);
    }
  }
  if (s.docked) { s.bank = 0; return; }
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
  if (s.range !== was) s.moved = s.minutes;
  if (s.range !== was) say(s, "both", `The range ${bandIndex(s.range) < bandIndex(was) ? "closes" : "opens"} to ${BAND_NAME[s.range]}.`, undefined, "move");
  else if (net && s.bank) say(s, "both", `${net > 0 ? "Closing" : "Opening"}: ${Math.abs(s.bank)} of ${MOVE_COST[s.range]} Thrust to the next band.`, undefined, "move");
  // Locks lost when the range opens past what a damaged sensor suite can see.
  for (const side of ["player", "pirate"] as Side[]) if (s.locks[side] && bandIndex(s.range) > sensorReach(s.ships[side])) { s.locks[side] = false; say(s, side, `${side === "player" ? "Our" : "Their"} sensor lock is lost at this range.`); }
}

function lostContact(s: CombatState): void {
  say(s, "both", "The range opens beyond Distant: contact is lost.", undefined, "end");
  s.outcome = s.fleeing ? "pirates fled" : "escaped";
}

const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
/** The task chain DM a check's Effect passes on (Core p63). */
const chainDM = (e: number) => (e <= -6 ? -3 : e <= -2 ? -2 : e === -1 ? -1 : e === 0 ? 1 : e <= 5 ? 2 : 3);
/** A damaged manoeuvre drive's DM−1 to every check to control the ship (Core p170). */
const mdriveDM = (sh: CombatShip) => ((sh.crits.mdrive ?? 0) >= 1 ? [{ label: "drive damaged", dm: -1 }] : []);

// ---- Attacks ----------------------------------------------------------------------

export interface Reaction { how: "none" | "evade" | "sand" | "pd"; mount?: string }

/** Declare an attack by a mount: the target reacts (the player is asked; the pirates decide), then it is rolled. */
function attack(s: CombatState, side: Side, m: Mount, group: number, called: Location | null, pirates: PirateMind): void {
  s.turns[side].used.push(m.id);
  const p: Pending = { from: side, mount: m.id, group, called };
  if (side === "pirate") { s.pending = p; return; } // the player reacts first (actions() offers the choices)
  resolvePending(s, pirates.react(s, p), p);
}

/** Roll an attack, the target's reaction applied: hit, damage, critical hits. */
function resolvePending(s: CombatState, re: Reaction, p0?: Pending): void {
  const p = p0 ?? s.pending!;
  s.pending = null;
  if (p.salvo) { strikeResolve(s, s.salvos.find((v) => v.id === p.salvo)!, re); return; }
  const side = p.from, tgt = other(side), sh = s.ships[side], target = s.ships[tgt];
  const m = sh.mounts.find((x) => x.id === p.mount)!, g = m.groups[p.group!]!;
  const gunner = sh.crew.gunners[sh.mounts.indexOf(m)] ?? sh.crew.pilot;
  const dms = [
    { label: "Gunner + DEX", dm: gunner.dm },
    { label: `${BAND_NAME[s.range]} range`, dm: RANGE_DM[s.range] },
    { label: g.label, dm: g.hitDM },
    { label: "target's size", dm: Math.min(6, Math.floor(target.tons / 1000)) },
    { label: "sensor lock", dm: s.locks[side] ? 2 : 0 },
    { label: "pilot's aid", dm: s.turns[side].aidDM },
    { label: "called shot", dm: p.called ? -2 : 0 },
    { label: "weapon damaged", dm: m.state === "damaged" ? -1 : 0 },
    { label: "dogfight", dm: s.dogfight?.on && s.dogfight.winner ? (s.dogfight.winner === side ? 2 : -2) : 0 },
    // Ship software (Core p161): Fire Control's DM to a gunner's attack (the round's first), the target's Evade against it.
    ...(sh.fireControl && !s.turns[side].fcUsed ? [{ label: `Fire Control/${sh.fireControl}`, dm: sh.fireControl }] : []),
    ...(target.evade ? [{ label: `target's Evade/${target.evade}`, dm: -target.evade }] : []),
  ];
  if (sh.fireControl) s.turns[side].fcUsed = true;
  let sandArmour = 0;
  if (re.how === "evade" && s.turns[tgt].evade > 0) {
    s.turns[tgt].evade--;
    dms.push({ label: "evasive action", dm: -Math.max(0, target.crew.pilot.skill) });
    say(s, tgt, `${target.crew.pilot.name} throws the ship into evasive action.`);
  }
  if (re.how === "sand" && g.laser && !s.turns[tgt].used.includes(re.mount!)) sandArmour = sand(s, tgt, re.mount!);
  const r = check(s, gunner.name, `${g.label} at ${tgt === "player" ? "us" : "them"}`, dms, 8);
  if (r.effect! < 0) { say(s, side, `${sh.name === s.ships.player.name ? "Our" : "Their"} ${g.label.toLowerCase()} misses.`, r, "miss"); return; }
  const dice = roll(s, g.dice), extra = (g.count - 1) * g.dice;
  if (g.ion) {
    // Ion (High Guard p30): armour ignored, the damage taken off the target's Power until she has finished her next
    // actions (the end of next round, here), or for D3 rounds on an Effect of 6+.
    const drain = (sum(dice) + extra + r.effect!) * g.multiple;
    const rounds = r.effect! >= 6 ? Math.ceil(d6(s) / 2) : 1;
    target.ionDrain = (target.ionDrain ?? 0) + drain;
    target.ionUntil = Math.max(target.ionUntil ?? 0, s.round + rounds);
    const left = ionPower(target);
    const dark = left ? target.mounts.length - Math.round(left.weapons * target.mounts.length) : 0;
    say(s, side, `${side === "player" ? "Our" : "Their"} ion cannon hits: ${drain} Power drained${target.power ? ` of ${Math.round(target.power.available)}` : ""}${rounds > 1 ? `, for ${rounds} rounds` : ""}.${left ? ` ${tgt === "player" ? "Our" : "Their"} ${left.drive <= 0 ? "drive goes dead" : left.drive < target.thrust ? `drive drops to Thrust ${left.drive}` : "drive holds"}${dark >= target.mounts.length ? " and the guns go dark" : dark ? `, and ${dark} of ${target.mounts.length} mounts lose power` : ""}.` : ""}`, r, "hit");
    return;
  }
  const armour = Math.max(0, target.armour + sandArmour - g.ap);
  const raw = sum(dice) + extra + r.effect!;
  const dmg = Math.max(0, raw - armour) * g.multiple;
  say(s, side, `${side === "player" ? "Our" : "Their"} ${g.label.toLowerCase()} hits: ${sum(dice)}${extra ? ` + ${extra}` : ""} + ${r.effect} Effect − ${armour} armour = ${dmg} damage${g.multiple > 1 ? ` (×${g.multiple})` : ""}.`, r, dmg ? "hit" : "miss");
  damage(s, tgt, dmg, r.effect! >= 6 && dmg > 0 ? r.effect! - 5 : 0, p.called ?? null);
}

/** Sand against a laser (Core p171): a Gunner check; 1D + Effect more armour against this attack. */
function sand(s: CombatState, side: Side, mountId: string): number {
  const sh = s.ships[side], m = sh.mounts.find((x) => x.id === mountId)!;
  const g = sh.crew.gunners[sh.mounts.indexOf(m)] ?? sh.crew.pilot;
  if (!s.turns[side].sanded.includes(m.id)) s.turns[side].sanded.push(m.id);
  m.sand--;
  const r = check(s, g.name, "Gunner: sand", [{ label: "Gunner + DEX", dm: g.dm }], 8);
  if (r.effect! < 0) { say(s, side, `${g.name}'s sand cloud goes wide.`, r, "sand"); return 0; }
  const add = d6(s) + r.effect!;
  say(s, side, `${g.name} fills the path with sand: +${add} armour against this shot.`, r, "sand");
  return add;
}

// ---- Missiles ----------------------------------------------------------------------

function launch(s: CombatState, side: Side, m: Mount, pirates: PirateMind): void {
  s.turns[side].used.push(m.id);
  const sh = s.ships[side], n = Math.min(m.missiles, m.groups.filter((g) => g.missile).reduce((t, g) => t + g.count, 0));
  m.missiles -= n;
  // Everything a ship launches at one target in a round is one salvo (Core p172).
  const same = s.salvos.find((x) => x.from === side && x.round === s.round && x.roundsLeft === MISSILE_FLIGHT[s.range]);
  if (same) { same.missiles += n; say(s, side, `${n} more missile${n === 1 ? "" : "s"} join the salvo: ${same.missiles} in all.`, undefined, "missile"); return; }
  const v: Salvo = { id: `v${s.rolls}${side[1]}`, from: side, missiles: n, roundsLeft: MISSILE_FLIGHT[s.range], far: s.range === "distant", tl: sh.tl, seen: false, round: s.round };
  // The target's sensors: Routine (6+) to see the launch (Core p173).
  const tgt = s.ships[other(side)].crew.sensors;
  const seen = check(s, tgt.name, "Electronics (sensors): detect the launch", [{ label: "Electronics + INT", dm: tgt.dm }, { label: "sensor suite", dm: s.ships[other(side)].sensorDM }, sensorsHit(s.ships[other(side)])], 6);
  v.seen = seen.effect! >= 0;
  s.salvos.push(v);
  say(s, side, `${side === "player" ? "We" : "They"} launch ${n} missile${n === 1 ? "" : "s"}${v.roundsLeft ? `: ${v.roundsLeft} round${v.roundsLeft === 1 ? "" : "s"} to impact` : ""}.${v.seen ? "" : " The launch goes unseen."}`, seen, "missile");
  if (v.roundsLeft <= 0) strike(s, v, pirates);
}

/** A salvo arrives: the target may fight it with point defence or dodge (the player is asked). */
function strike(s: CombatState, v: Salvo, pirates: PirateMind): void {
  s.struck.push(v.id);
  const p: Pending = { from: v.from, salvo: v.id };
  // Missiles nobody saw coming can't be shot down or dodged (Core pp172-173).
  if (!v.seen) { say(s, "both", `Missiles out of nowhere: ${v.missiles} strike ${v.from === "pirate" ? "us" : "them"} unseen.`, undefined, "missile"); strikeResolve(s, v, { how: "none" }); return; }
  if (v.from === "pirate") { s.pending = p; return; }
  strikeResolve(s, v, pirates.react(s, p));
}

function strikeResolve(s: CombatState, v: Salvo, re: Reaction): void {
  const tgt = other(v.from), target = s.ships[tgt];
  if (re.how === "pd" && re.mount && !s.turns[tgt].used.includes(re.mount) && !s.turns[tgt].sanded.includes(re.mount)) {
    const m = target.mounts.find((x) => x.id === re.mount)!, g = target.crew.gunners[target.mounts.indexOf(m)] ?? target.crew.pilot;
    s.turns[tgt].used.push(m.id);
    const lasers = m.groups.filter((x) => x.laser).reduce((t, x) => t + x.count, 0);
    const r = check(s, g.name, "Gunner: point defence", [{ label: "Gunner + DEX", dm: g.dm }, { label: "lasers in the turret", dm: lasers - 1 }], 8);
    const down = Math.max(0, Math.min(v.missiles, r.effect!));
    v.missiles -= down;
    say(s, tgt, down ? `${g.name}'s point defence shoots down ${down} missile${down === 1 ? "" : "s"}.` : `${g.name}'s point defence misses.`, r, "pd");
  }
  if (v.missiles <= 0) { say(s, "both", "The salvo is gone."); s.salvos = s.salvos.filter((x) => x !== v); return; }
  const dms = [
    { label: `${v.missiles} missile${v.missiles === 1 ? "" : "s"}`, dm: v.missiles },
    { label: "Smart", dm: Math.max(1, Math.min(6, v.tl - target.tl)) * (bandIndex(s.range) <= bandIndex("close") ? 0 : 1) },
    { label: "launched at Distant", dm: v.far ? -2 : 0 },
    ...(target.evade ? [{ label: `Evade/${target.evade}`, dm: -target.evade }] : []),
  ];
  if (re.how === "evade" && s.turns[tgt].evade > 0) {
    s.turns[tgt].evade--;
    dms.push({ label: "evasive action", dm: -Math.max(0, target.crew.pilot.skill) });
  }
  const r = check(s, "the salvo", "Missiles strike", dms, 8);
  s.salvos = s.salvos.filter((x) => x !== v);
  if (r.effect! < 0) { say(s, v.from, "The missiles miss.", r, "miss"); return; }
  const dmg = Math.max(0, sum(roll(s, 4)) - target.armour) * Math.min(v.missiles, Math.max(1, r.effect!));
  say(s, v.from, `The missiles strike: ${dmg} damage.`, r, dmg ? "hit" : "miss");
  // Effect 6+ with damage done is a critical hit, as for any attack (Core p168).
  damage(s, tgt, dmg, r.effect! >= 6 && dmg > 0 ? r.effect! - 5 : 0, null);
}

// ---- Damage -----------------------------------------------------------------------

/** Hull damage, and the critical hits it brings: one of `severity` (or none), and Severity 1 for every further 10% lost. */
function damage(s: CombatState, side: Side, dmg: number, severity: number, called: Location | null): void {
  const sh = s.ships[side];
  // A wreck takes no more.
  if (sh.hull <= 0) return;
  if (dmg <= 0 && !severity) return;
  const tenthsBefore = Math.floor(((sh.hullMax - sh.hull) / sh.hullMax) * 10);
  sh.hull = Math.max(0, sh.hull - dmg);
  const tenthsAfter = Math.floor(((sh.hullMax - sh.hull) / sh.hullMax) * 10);
  if (severity) critical(s, side, severity, called);
  for (let t = tenthsBefore; t < tenthsAfter && sh.hull > 0; t++) critical(s, side, 1, null);
  if (sh.hull <= 0) {
    say(s, side, `${side === "player" ? "Our" : "Their"} hull is gone: the ship is a wreck.`, undefined, "end");
    s.outcome = side === "player" ? "destroyed" : "pirates destroyed";
  }
}

/**
 * People hurt by a hit (the player's ship, whose crew have names): n of them at random, `dice` D each, or 1D x 1D
 * for the occupant of a bridge station destroyed (Core p170). Ordinary personal damage (Core p78), landed on them
 * after the fight (injury.ts). Their names, for the log.
 */
function hurtPeople(s: CombatState, sh: CombatShip, n: number, dice: number | "1Dx1D"): string {
  if (!sh.people?.length || n <= 0) return "";
  const pool = [...sh.people], hit: string[] = [];
  for (let k = 0; k < n && pool.length; k++) {
    const who = pool.splice(Math.floor((d6(s) - 1) * pool.length / 6), 1)[0]!;
    const dmg = dice === "1Dx1D" ? d6(s) * d6(s) : sum(roll(s, dice));
    (sh.injuries ??= []).push({ name: who, dmg });
    hit.push(`${who} (${dmg})`);
  }
  return hit.join(", ");
}

const NOBODY: Hand = { name: "nobody", dm: -3, skill: -3 };

/** "a", "a and b", "a, b and c". */
const andList = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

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
    const left = sh.injuries.filter((h) => h.name === name).reduce((p, h) => hurtPhys(p, h.dmg), start);
    if (!physDown(left)) continue;
    down.push(name);
    say(s, side, handOver(sh, name), undefined, "crit");
  }
}

/** A fallen person's duties given to the next in each duty's list still standing; the line for the log. */
function handOver(sh: CombatShip, name: string): string {
  const r = sh.roster!, c = sh.crew, down = sh.down ?? [];
  const standing = (h: Hand) => !down.includes(h.name);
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
  const parts = [...took].map(([who, what]) => (who === NOBODY.name ? `nobody is left for ${andList(what)}` : `${who} takes ${andList(what)}`));
  return `${name} is down${parts.length ? `: ${parts.join("; ")}` : ""}.`;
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

/** A critical hit (Core pp168-170): where (2D, or the called shot's choice), and its effects at that Severity. */
function critical(s: CombatState, side: Side, severity: number, called: Location | null): void {
  const sh = s.ships[side];
  if (sh.hull <= 0) return;
  let loc: Location = called ?? LOCATIONS[sum(roll(s, 2)) - 2]!;
  // No weapon left to hit: roll the location again (Core p169).
  for (let k = 0; k < 20 && loc === "weapon" && !sh.mounts.some((m) => m.state !== "destroyed"); k++) loc = LOCATIONS[sum(roll(s, 2)) - 2]!;
  if (loc === "weapon" && !sh.mounts.some((m) => m.state !== "destroyed")) loc = "hull";
  // A location patched up and holding is still as damaged underneath: a new hit carries on from there, and blows the patch.
  const held = sh.patchUntil?.[loc] !== undefined ? sh.patched?.[loc] ?? 0 : 0;
  if (sh.patchUntil?.[loc] !== undefined) delete sh.patchUntil[loc];
  const before = Math.max(sh.crits[loc] ?? 0, held);
  if (before >= 6) { const extra = sum(roll(s, 6)); say(s, side, `${LOCATION_NAME[loc]} is already wrecked: ${extra} more damage.`, undefined, "crit"); damage(s, side, extra, 0, null); return; }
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
        const m = live[Math.floor((d6(s) - 1) * live.length / 6)]!;
        m.state = sev === 1 ? (m.state === "ok" ? "damaged" : m.state) : sev === 2 ? "disabled" : "destroyed";
        delete m.patchedFrom; delete m.patchUntil;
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
    case "bridge": text = ["a bridge station knocked out", "the computer reboots", "computer bandwidth halved", "a station destroyed, its operator hurt", "the computer destroyed", "a station destroyed, hull damage"][sev - 1]!; if (sev === 4 || sev === 6) { sh.hurt++; const w = hurtPeople(s, sh, 1, "1Dx1D"); if (w) text += ` (${w})`; } if (sev === 6) hullSev(1); break;
  }
  say(s, side, `Critical hit! ${who} ${LOCATION_NAME[loc].toLowerCase()}, Severity ${sev}: ${text}.`, undefined, "crit");
  if (loc === "crew" || loc === "bridge") knockOut(s, side);
  if (s.outcome === (side === "player" ? "destroyed" : "pirates destroyed")) say(s, side, `${who} ship breaks up.`, undefined, "end");
}

// ---- Actions ----------------------------------------------------------------------

/** Sensors hit (Core p170): DM-2 to every check that uses them. */
const sensorsHit = (sh: CombatShip) => ({ label: "sensors damaged", dm: (sh.crits.sensors ?? 0) >= 1 ? -2 : 0 });

function sensorLock(s: CombatState, side: Side): void {
  s.turns[side].sensors = true;
  const sh = s.ships[side], c = sh.crew.sensors;
  const r = check(s, c.name, "Electronics (sensors): sensor lock", [{ label: "Electronics + INT", dm: c.dm }, { label: "sensor suite", dm: sh.sensorDM }, sensorsHit(sh)], 8);
  s.locks[side] = r.effect! >= 0;
  say(s, side, s.locks[side] ? `${c.name} has a lock: DM+2 to ${side === "player" ? "our" : "their"} attacks.` : `${c.name} can't hold a lock.`, r);
}

function breakLock(s: CombatState, side: Side): void {
  s.turns[side].sensors = true;
  const me = s.ships[side].crew.sensors, them = s.ships[other(side)].crew.sensors;
  const a = check(s, me.name, "Electronics (sensors): break their lock", [{ label: "Electronics + INT", dm: me.dm }, { label: "sensor suite", dm: s.ships[side].sensorDM }, sensorsHit(s.ships[side])], 8);
  const b = check(s, them.name, "Electronics (sensors): hold the lock", [{ label: "Electronics + INT", dm: them.dm }, { label: "sensor suite", dm: s.ships[other(side)].sensorDM }, sensorsHit(s.ships[other(side)])], 8);
  const broke = a.total > b.total;
  if (broke) s.locks[other(side)] = false;
  say(s, side, broke ? `${me.name} breaks their lock (${a.total} against ${b.total}).` : `${me.name} can't shake their lock (${a.total} against ${b.total}).`, a);
}

function jam(s: CombatState, side: Side, salvoId: string): void {
  s.turns[side].sensors = true;
  const v = s.salvos.find((x) => x.id === salvoId);
  if (!v) return;
  const c = s.ships[side].crew.sensors;
  const r = check(s, c.name, "Electronics (sensors): jam missiles", [{ label: "Electronics + INT", dm: c.dm }, { label: "sensor suite", dm: s.ships[side].sensorDM }, sensorsHit(s.ships[side])], 10);
  const lost = Math.max(0, Math.min(v.missiles, r.effect!));
  v.missiles -= lost;
  say(s, side, lost ? `${c.name} jams ${lost} of the missiles.` : `${c.name} can't jam the missiles.`, r);
  if (v.missiles <= 0) s.salvos = s.salvos.filter((x) => x !== v);
}

/** A repair under fire (Core p172): Engineer 8+ at DM − Severity, +1 for each round already spent on it; it holds for 1D hours. */
function repair(s: CombatState, side: Side, loc: Location): void {
  s.turns[side].engineer = true;
  const sh = s.ships[side], c = sh.crew.engineer, sev = sh.crits[loc] ?? 0, key = `${side}|${loc}`;
  const r = check(s, c.name, `Engineer: repair the ${LOCATION_NAME[loc].toLowerCase()}`, [{ label: "Engineer + INT", dm: c.dm }, { label: `Severity ${sev}`, dm: -sev }, { label: "work so far", dm: s.repairs[key] ?? 0 }], 8);
  if (r.effect! >= 0) {
    sh.patched = { ...sh.patched, [loc]: Math.max(sev, sh.patched?.[loc] ?? 0) };
    // It holds for 1D hours (Core p172), and then the hit is back (endRound).
    sh.patchUntil = { ...sh.patchUntil, [loc]: s.minutes + d6(s) * 60 };
    delete sh.crits[loc];
    delete s.repairs[key];
    say(s, side, `${c.name} patches the ${LOCATION_NAME[loc].toLowerCase()}: working again, for now.`, r);
  } else {
    s.repairs[key] = (s.repairs[key] ?? 0) + 1;
    say(s, side, `${c.name} works on the ${LOCATION_NAME[loc].toLowerCase()}; not yet.`, r);
  }
}

function fixMount(s: CombatState, side: Side, mountId: string): void {
  s.turns[side].engineer = true;
  const sh = s.ships[side], m = sh.mounts.find((x) => x.id === mountId)!, c = sh.crew.engineer;
  const r = check(s, c.name, `Engineer: repair ${m.label}`, [{ label: "Engineer + INT", dm: c.dm }, { label: "damage", dm: m.state === "damaged" ? -1 : -2 }], 8);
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
  const r = check(s, c.name, "Leadership", [{ label: "Leadership + SOC", dm: c.dm }], 8);
  s.rally[side] = r.effect!;
  say(s, side, `${c.name} rallies the crew: Initiative ${sign(r.effect!)} next round.`, r);
}

/** What a turret holds full: 12 missiles a rack, 20 sand canisters (Core p168; High Guard p28). */
const fullOf = (m: Mount) => ({ missiles: 12 * m.groups.filter((g) => g.missile).reduce((t, g) => t + g.count, 0), sand: m.groups.some((g) => g.sand) ? 20 : 0 });

/** Whether a turret could be reloaded now: below full, and something in the magazine to load. */
function reloadable(sh: CombatShip, m: Mount): boolean {
  const full = fullOf(m), st = sh.stores ?? { sand: 0, missiles: 0 };
  return m.state !== "destroyed" && ((m.missiles < full.missiles && st.missiles > 0) || (m.sand < full.sand && st.sand > 0));
}

/** Reload a turret from the magazine (Core p172): it can't fire or react next round. */
function reload(s: CombatState, side: Side, mountId: string): void {
  const sh = s.ships[side], m = sh.mounts.find((x) => x.id === mountId)!, full = fullOf(m);
  const st = sh.stores ?? { sand: 0, missiles: 0 };
  const missiles = Math.min(full.missiles - m.missiles, st.missiles), sand = Math.min(full.sand - m.sand, st.sand);
  m.missiles += Math.max(0, missiles); m.sand += Math.max(0, sand);
  sh.stores = { missiles: st.missiles - Math.max(0, missiles), sand: st.sand - Math.max(0, sand) };
  m.reloading = s.round + 1;
  say(s, side, `${m.label} reloaded${missiles > 0 ? `: ${m.missiles} missiles` : ""}${sand > 0 ? `${missiles > 0 ? "," : ":"} ${m.sand} sand canisters` : ""}. It's busy next round.`);
}

/** Why the ship can't jump out now, if it can't: the jump drive out, no power to divert to it, or the fuel gone (Core pp157, 170). */
function jumpBlocked(s: CombatState): string | null {
  const me = s.ships.player;
  if ((me.crits.jdrive ?? 0) >= 2) return "The jump drive is out";
  if ((me.crits.power ?? 0) >= 4) return "No power for the jump drive";
  if (s.jumpFuel && s.jumpFuel.aboard * (1 - me.fuelLost) < s.jumpFuel.need) return `Not enough fuel left for the jump (${s.jumpFuel.need} t)`;
  return null;
}

/**
 * Jumping out (Core p171): as in normal conditions, but in a hurry, a level harder on the checks (DM-2), within
 * the round. The drive fires and the fight is over; how the jump goes (and any misjump) is rolled as the jump
 * is made (combat/game.ts, the terminal's engageJump), with the hurry and any damage to the drive against it.
 */
function jump(s: CombatState): void {
  if (jumpBlocked(s)) return;
  s.turns.player.engineer = true;
  say(s, "player", `${s.ships.player.crew.engineer.name} fires the jump drive in a hurry: we're gone.`, undefined, "end");
  s.outcome = "jumped";
}

// ---- Boarding and the end ---------------------------------------------------------

/**
 * The pirates dock (combat/pirates.ts decides when). A willing or helpless ship: a Routine (6+) Pilot check
 * (Core p152). One still under power: they need more Thrust than it has (High Guard p125), then opposed Pilot
 * checks, theirs at DM-2 (Core p166). Docking is a manoeuvre and costs them a point of Thrust. The boarders go
 * across in the Actions step (Core p175: board()).
 */
export function dock(s: CombatState): void {
  if (s.docked) return;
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
    const a = check(s, them.name, "Pilot: dock with an unwilling ship", [{ label: "Pilot + DEX", dm: them.dm }, { label: "unwilling target", dm: -2 }, ...mdriveDM(s.ships.pirate)], 8);
    const b = check(s, me.name, "Pilot: keep them off", [{ label: "Pilot + DEX", dm: me.dm }, ...mdriveDM(s.ships.player)], 8);
    if (a.total <= b.total) { say(s, "pirate", `They try to dock; ${me.name} keeps them off (${b.total} against ${a.total}).`, a, "dock"); return; }
    say(s, "pirate", `They match our course and clamp on (${a.total} against ${b.total}).`, a, "dock");
  }
  s.docked = true;
}

/** Boarders go across, in the Actions step (Core p175): the fight aboard is settled 2D rounds later. */
export function board(s: CombatState): void {
  if (!s.docked || s.boarding) return;
  s.boarding = { rounds: sum(roll(s, 2)), dm: 0 };
  say(s, "pirate", `Boarders cutting in: the fight aboard is settled in ${s.boarding.rounds} rounds.`);
}

/**
 * The Core Rulebook's quick boarding rule (p175): both sides 2D + DMs, the defender's total off the attacker's.
 * Personal armour and weapons aren't modelled, so their DMs (Superior Armour, Superior Weaponry) never apply.
 */
function settleBoarding(s: CombatState): void {
  const us = s.ships.player.crew, them = s.ships.pirate.crew;
  const ourMarines = us.marines ?? 0;
  const atk = [
    { label: "boarders' skill", dm: them.boarders.dm > us.boarders.dm ? 2 : 0 },
    { label: "numbers", dm: them.fighters >= 2 * Math.max(1, us.fighters) ? 3 : them.fighters > us.fighters ? 1 : 0 },
    { label: "the fight so far", dm: s.boarding!.dm > 0 ? 2 : 0 },
  ];
  const def = [
    { label: "defenders' skill", dm: us.boarders.dm > them.boarders.dm ? 2 : 0 },
    { label: "numbers", dm: us.fighters >= 2 * Math.max(1, them.fighters) ? 3 : us.fighters > them.fighters ? 1 : 0 },
    { label: "no marines on duty", dm: ourMarines === 0 ? -2 : 0 },
    { label: "the fight so far", dm: s.boarding!.dm < 0 ? 2 : 0 },
  ];
  const a = check(s, "the boarders", "Boarding action", atk, 0), d = check(s, us.boarders.name, "Repel boarders", def, 0);
  const diff = a.total - d.total;
  say(s, "both", `The fight aboard: boarders ${a.total} against our ${d.total}.`, a);
  if (diff <= -7) {
    // Soundly beaten, with their ship docked to ours: we may board them in turn at DM+4.
    say(s, "player", "The boarders are routed, and our people go after them across the docking tube.", undefined, "end");
    const ours = check(s, us.boarders.name, "Counter-boarding", [...def.slice(0, 2), { label: "they were routed", dm: 4 }], 0);
    const theirs = check(s, "their crew", "Hold their ship", [{ label: "numbers", dm: 0 }], 0);
    if (ours.total - theirs.total >= 4) { say(s, "player", "We take their ship: her crew surrender.", ours, "end"); s.outcome = "pirates disabled"; }
    else { say(s, "player", "They cut the docking tube and run.", ours, "end"); s.outcome = "boarders repelled"; }
    return;
  }
  if (diff <= -4) { say(s, "player", "The boarders are thrown back to their ship; they cast off and run.", undefined, "end"); s.outcome = "boarders repelled"; return; }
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
  s.boarding = { rounds: d6(s), dm: diff };
  say(s, "both", `The fighting goes on${loss ? `, the ship taking ${loss} damage` : ""}: settled again in ${s.boarding.rounds} rounds.`);
  if (loss) damage(s, "player", loss, 0, null);
}

/** Whether a side is out of it: no hull, or no drive and no weapons. */
function checkEnd(s: CombatState): void {
  const p = s.ships.pirate;
  // Dead in space for a round from an ion hit isn't disabled: it passes (a merchant gives up meanwhile: targets.ts).
  if (p.ionDrain) return;
  const armed = p.mounts.some((m) => canFire(p, m) && m.groups.some((g) => !g.sand));
  if (thrustNow(s, "pirate") === 0 && !armed) { say(s, "pirate", `The ${p.name} drifts, drive and guns dead.`, undefined, "end"); s.outcome = "pirates disabled"; }
}

/** The pirates break off: they run from here on (combat/pirates.ts decides). */
export function breakOff(s: CombatState, why: string): void {
  if (s.fleeing) return;
  s.fleeing = true;
  if (s.docked) { s.docked = false; s.boarding = null; }
  say(s, "pirate", `They break off ${why}.`);
}

/** The pirates' crew at their actions: the same checks as the player's. */
export const pirateActions = {
  lockOn: (s: CombatState) => sensorLock(s, "pirate"),
  breakOurs: (s: CombatState) => breakLock(s, "pirate"),
  fixIt: (s: CombatState, loc: Location) => repair(s, "pirate", loc),
  jamIt: (s: CombatState, salvoId: string) => jam(s, "pirate", salvoId),
  board: (s: CombatState) => board(s),
};

/** Help for combat/pirates.ts. */
export const helpers = { thrustNow, canFire, inRange, bandIndex, sensorReach, RANGE_DM, MISSILE_FLIGHT, check, say };
export type { Hand };
