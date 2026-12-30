/**
 * How pirates fight (docs/design.md, Ship combat): they are after profit, not
 * wreckage. Proposed where the books are silent (Core p156, High Guard p128,
 * the Drinaxian Companion pp65-71 on raiders who keep the damage down):
 *
 * - They close to board, keeping a point of Thrust for evasive action once in
 *   weapons range.
 * - They fire to disable: at Short or closer they aim at the drive (a called
 *   shot) until it is out, then at the weapons; further off, plain shots. They
 *   never fire missiles at Short or closer, where a stray hit could wreck what
 *   they came for. They stop firing the moment the ship surrenders or they dock.
 * - After goods (pirates, Vargr corsairs, raiders), they would sooner be aboard than shoot (the user's, 28 December 2026): with more
 *   Thrust than ours they clamp on whatever state our hull is in, firing one shot a round on the way in unless we outgun them.
 * - Else they dock once alongside (Adjacent) with a ship that has surrendered, can't
 *   manoeuvre or is down to 60% of its hull (forcing the dock); one still under
 *   power and in fair shape they stay on, shooting at its drive.
 *   The boarding is settled by the Core Rulebook's quick rule.
 * - They lock their sensors on first, and repair what is hit.
 * - They break off, and run for good, when their hull is below two-thirds, their
 *   drive or every weapon is out, or they are clearly outgunned and already hurt.
 * - The law (a patrol, pirate hunters: foes.ts take.arrest) finishes the job: while we can still run and none of them
 *   can clamp on, she goes on shooting at our drive, one aimed shot a round, and boards once we are dead in space. She
 *   doesn't leave for being unable to take us, as pirates do (the user's, 16 December 2026). Once one of them can clamp
 *   on, the rest hold fire as she does: a pinnace with nobody to board kept shooting while her Corsairs held theirs, and
 *   wrecked the ship they wanted alive (the pirate run, 18 December 2026).
 * - Hunters come to destroy us (foes.ts KILL_TEMPER) shoot to kill with all they have, at any range, and never board.
 * - In a group, each ship fights on her own as above. Fighters and small craft (no boarders aboard) never dock:
 *   they shoot. Once half of a group is destroyed or disabled, the rest break off.
 * - Reactions: point defence against missiles, evasive action with the Thrust
 *   they kept, and sand against lasers. A turret uses one weapon type a round
 *   (Core p169), so sand from a turret that has yet to fire costs them its shot:
 *   they pay that only when they're hurt, the shot is aimed, or they're holding
 *   fire anyway.
 */
import { foeOf } from "./foes";
import { LOCATIONS, type Location, type CombatShip, type Mount } from "./ships";
import {
  firepower, breakOff, dock, heavyReaction, pointDefence, thrustNow, canFire, inRange, bandIndex, sensorReach, cantFire, check, say, lockOn, breakOurs, fixIt, jamIt, board, warheadIn,
  elsewhere, enemyKeys, fightersAtHome, ourFire, theirShips, sheIsDown, asSeenBy, WARD_KEY,
  type CombatState, type Pending, type PirateMind, type Reaction, type Side,
} from "./engine";

/**
 * Drive dead and guns dark only from ion hits: her captain decides, once for each new ion hit, whether to surrender
 * (the user's, 9 December 2026: as a merchant does, but they don't give up as easily). 2D 10+: DM+1 if we outgun her two
 * to one, +1 if her hull is holed, +1 within Short range (we can be alongside before her power is back). A crew who
 * fight to the last (no temper to hold their fire) never do. True if she yields.
 */
function yieldToIon(s: CombatState, onlyIon: boolean, gunsNow: boolean, outgunned: boolean): boolean {
  const sh = s.ships.pirate, temper = s.temper ?? foeOf(s.foe).temper;
  if (!onlyIon || gunsNow || thrustNow(s, "pirate") > 0 || (sh.ionHits ?? 0) <= (sh.ionAsked ?? 0)) return false;
  sh.ionAsked = sh.ionHits;
  if (temper.holdAt <= 0) return false;
  const r = check(s, "her captain", "Surrender? (10+)", [
    { label: "we outgun her two to one", dm: outgunned ? 1 : 0 },
    { label: "her hull holed", dm: sh.hull < sh.hullMax ? 1 : 0 },
    { label: "within Short range", dm: bandIndex(s.range) <= bandIndex("short") ? 1 : 0 },
    { label: "our call for help is out", dm: s.ourCall?.out ? 1 : 0 },
  ], 10);
  if (r.effect! >= 0) { say(s, "pirate", `Dead in space, the ${sh.name} signals that she surrenders.`, r, "end"); s.outcome = "yielded"; return true; }
  say(s, "pirate", `Dead in space, the ${sh.name} holds on, waiting for her power to come back.`, r, "move");
  return false;
}

/** Come to arrest us, not to rob us: a patrol, or pirate hunters. */
const lawmen = (s: CombatState): boolean => !!foeOf(s.foe).take.arrest;

/** Our call for help out, they break off a little sooner: with a tenth more of their hull left (the user's, 17 December 2026: "only a -1"). */
const nerve = (s: CombatState): number => (s.ourCall?.out ? 0.1 : 0);

/** Come to destroy us. */
const toKill = (s: CombatState): boolean => !!(s.temper ?? foeOf(s.foe).temper).kill;

/** Whether she has anyone to send across. The law's marines, thrown back once, go again only if they still outnumber us (the user's, 17 December 2026). */
const hasBoarders = (s: CombatState): boolean => {
  const sh = s.ships.pirate, n = sh.crew.fighters;
  return n > 0 && !(sh.repelled && lawmen(s) && n <= fightersAtHome(s));
};

/** Whether she can clamp on to us as we are: boarders aboard, and more Thrust than ours (High Guard p125). */
const canClamp = (s: CombatState): boolean => hasBoarders(s) && thrustNow(s, "pirate") > thrustNow(s, "player");

/** After what we carry, not us (foes.ts take.cargo): they would sooner be aboard than shoot, and fire only to slow us or to quiet our guns. */
const afterGoods = (s: CombatState): boolean => !toKill(s) && !!foeOf(s.foe).take.cargo;

/**
 * Whether she means to board us as we are: given in, dead in space or hurt badly enough that more shooting would only wreck
 * the prize; or, after our goods, whenever she has the Thrust to clamp on (High Guard p125 asks no more; the user's, 28 December 2026).
 */
const meansToBoard = (s: CombatState): boolean => {
  const them = s.ships.player;
  return !toKill(s) && (!!s.surrendered || thrustNow(s, "player") === 0 || them.hull <= them.hullMax * Math.max(0.4, (s.temper ?? foeOf(s.foe).temper).holdAt) || (afterGoods(s) && canClamp(s)));
};

/** Whether she or another of the law's ships with her, not running, can clamp on to us as we are. */
const lawCanClamp = (s: CombatState): boolean =>
  [s, ...(s.wing ?? []).filter((p) => !p.fleeing).map((p) => asSeenBy(s, p))].some((v) => lawmen(v) && canClamp(v));

/**
 * Pirates called on three times and refused: a warning shot (the user's, 16 December 2026: ten calls running, and never a
 * shot). One aimed shot, or across the bow of a ship too far gone to hit and still be worth taking. True to fire it.
 */
function warningShot(s: CombatState): boolean {
  // Not into a ship their own people are aboard.
  if (s.boarding) return false;
  if (s.calls?.n !== 2 || s.calls.round === s.round || s.warned !== undefined) return false;
  s.warned = s.round;
  const us = s.ships.player, hit = us.hull > us.hullMax * 0.25;
  // Put in the log as it stands, not by say(): the "we" in it is theirs, not ours to be put in our escorted ship's name.
  s.log.push({ round: s.round, step: s.step, side: "pirate", text: `A warning shot${hit ? "" : " across our bow"}: "We won't ask many more times. Heave to."`, ...(s.focus ? { foe: s.focus } : {}) });
  return hit;
}

/** Holding fire, they call again for the ship to heave to: once a round. `ion`: but for an ion cannon at our drive. */
function demand(s: CombatState, ion: boolean): void {
  if (s.boarding) return;
  // Nor on top of the warning shot.
  if (s.calls?.round === s.round || s.warned === s.round) return;
  const asked = s.calls?.n ?? 0;
  s.calls = { n: asked + 1, round: s.round };
  // In full once; after that, shorter (the corners run: the same words ten rounds running).
  const how = ion ? "All but their ion guns holding fire" : "Holding fire";
  s.log.push({ round: s.round, step: s.step, side: "pirate", text: asked ? `${how}, they ${asked % 3 ? "wait" : "call on us to heave to again"}.` : `${how}, they call again: "Heave to. You can't win this, and we don't want you dead."` });
}

// ---- What any ship of theirs does ---------------------------------------------------

/** Whether she has a gun that can fire. */
export const gunsUp = (sh: CombatShip): boolean => sh.mounts.some((m) => canFire(sh, m) && m.groups.some((g) => !g.sand));

/** Her mounts with a gunner that have yet to fire this round (for the ship we escort, our side's: targets.ts WARD). */
export function readyToFire(s: CombatState, side: Side = "pirate"): Mount[] {
  const sh = s.ships[side], { used, sanded } = s.turns[side];
  return sh.mounts.filter((m, i) => !used.includes(m.id) && !sanded.includes(m.id) && canFire(sh, m) && !!sh.crew.gunners[i] && !(m.fixed && s.dogfight?.on && !s.dogfight.winner));
}

/** Her sensor operator jams missiles they've seen coming; false if there are none. */
export function jamIncoming(s: CombatState, side: Side = "pirate"): boolean {
  const incoming = s.salvos.find((v) => v.from !== side && v.seen && !v.jammed && (v.foe ?? s.focus) === s.focus);
  if (incoming) jamIt(s, incoming.id, side);
  return !!incoming;
}

/** Her engineer works on the worst of what's broken. */
export function fixWorst(s: CombatState, side: Side = "pirate"): void {
  const sh = s.ships[side];
  const worst = (LOCATIONS.filter((l) => l !== "hull" && l !== "cargo" && l !== "fuel" && l !== "crew" && l !== "weapon" && !(l === "jdrive" && (sh.crits[l] ?? 0) >= 3) && (sh.crits[l] ?? 0) > 0) as Location[])
    .sort((a, b) => (sh.crits[b] ?? 0) - (sh.crits[a] ?? 0))[0];
  if (worst) fixIt(s, worst, side);
}

/** How she meets an attack: screens or a repulsor, point defence against missiles, sand against lasers, and else she dodges. */
export function reactAs(s: CombatState, p: Pending, side: Side): Reaction {
  const me = s.ships[side], turn = s.turns[side];
  const heavy = heavyReaction(s, p, side);
  if (heavy && (heavy.how !== "repulse" || !me.mounts.some((m, i) => canFire(me, m) && me.crew.gunners[i] && !turn.used.includes(m.id) && pointDefence(m)))) return heavy;
  const manned = me.mounts.filter((m, i) => canFire(me, m) && me.crew.gunners[i]);
  if (p.salvo) {
    const pd = manned.find((m) => !turn.used.includes(m.id) && !turn.sanded.includes(m.id) && pointDefence(m));
    if (pd) return { how: "pd", mount: pd.id };
    return turn.evade > 0 ? { how: "evade" } : { how: "none" };
  }
  const g = s.ships[p.from].mounts.find((m) => m.id === p.mount)?.groups[p.group ?? 0];
  if (g?.laser) {
    const sand = manned.find((m) => !turn.used.includes(m.id) && m.groups.some((x) => x.sand) && m.sand > 0);
    if (sand) {
      // Sand from a turret still to fire this round costs its shot.
      const key = side === "pirate" ? s.focus ?? "e0" : WARD_KEY, mine = s.order.indexOf(key);
      const shotToCome = s.step === "attack" && (s.acting < mine || s.order[s.acting] === key) && !turn.sanded.includes(sand.id)
        && sand.groups.some((x) => !x.sand) && !(side === "pirate" && holdFire(s));
      if (!shotToCome || me.hull <= me.hullMax * 0.8 || p.called || (side === "pirate" && s.fleeing)) return { how: "sand", mount: sand.id };
    }
  }
  return turn.evade > 0 ? { how: "evade" } : { how: "none" };
}

// ---- Whom she goes for ------------------------------------------------------------------

/**
 * Where we have a ship in our charge, which of us each of theirs goes for, round by round (the user's, 16 December 2026).
 * Their captain rolls Tactics (naval), 8+: on a failure they go for the obvious target, her. On a success, for whoever is
 * the bigger threat: who hurt them most last round, else who has the more guns. But a pack sends one after her, the
 * fastest with boarders, while the rest hold us off; and those sent after her (`orders`) go for her.
 */
export function chooseQuarry(s: CombatState): void {
  const hers = elsewhere(s), was = s.quarry;
  if (!hers || s.docked || s.boarding) { delete s.quarry; return; }
  if (hers.docked) { s.quarry = "ward"; return; }
  if (s.fleeing) return;
  if (s.plan?.round !== s.round) {
    const c = s.ships.pirate.crew.tactics, roll = check(s, c.name, "Tactics (naval): who to go for", [{ label: "Tactics + INT", dm: c.dm }], 8);
    s.plan = { round: s.round, smart: roll.effect! >= 0, roll };
  }
  const forHer = s.away || (!hers.away && (!s.plan.smart || !!s.orders || sentAfterHer(s) === (s.focus ?? "e0") || !threatIsUs(s)));
  if (forHer) s.quarry = "ward"; else delete s.quarry;
  if (s.quarry === was && s.round > 1) return;
  say(s, "pirate", forHer ? `The ${s.ships.pirate.name} goes for the ${s.ward!.ship.name}.` : `The ${s.ships.pirate.name} ${s.round > 1 ? "turns on" : "comes for"} us.`, s.plan.roll, "move");
}

/** Whether we, not the ship in our charge, are the bigger threat to the ship of theirs in focus. */
function threatIsUs(s: CombatState): boolean {
  const h = s.hurtBy?.round === s.round - 1 ? s.hurtBy : { us: 0, ward: 0 }, us = firepower(s.ships.player);
  return h.us !== h.ward ? h.us > h.ward : us > 0 && us >= firepower(s.ward!.ship);
}

/** The one of a pack sent after the ship in our charge: the fastest with boarders aboard. None of a ship alone. */
function sentAfterHer(s: CombatState): string | undefined {
  const pack = theirShips(s).filter((x) => !x.outcome && x.ship.crew.fighters > 0 && x.ship.thrust > 0);
  return enemyKeys(s).length < 2 ? undefined : pack.sort((a, b) => b.ship.thrust - a.ship.thrust || a.key.localeCompare(b.key))[0]?.key;
}

/**
 * Whether they'll hold their fire this round: "away" when running and out of reach, true when holding fire to
 * call for surrender. A prize is worth nothing wrecked: once the ship is hurt, they hold fire until they're close
 * enough for aimed shots, and then only aim to stop it, its drive then its guns; with both out they just board.
 */
function holdFire(s: CombatState): boolean | "away" {
  if (s.fleeing && bandIndex(s.range) > bandIndex("medium")) return "away";
  if (toKill(s)) return false;
  const them = s.ships.player, close = bandIndex(s.range) <= bandIndex("short");
  // A small ship's hull gives way fast once it's holed (each Hull hit is dice of damage, and every tenth lost brings
  // another hit), so they stop early: from 70% at range, and from 40% even up close, where they board instead.
  const tp = (s.temper ?? foeOf(s.foe).temper);
  const hurt = tp.holdAt > 0 && them.hull <= them.hullMax * tp.holdAt, driveOut = thrustNow(s, "player") === 0;
  // The law can't board us while we can still run from all of them: she shoots at the drive until we can't.
  if (lawmen(s) && !driveOut && !lawCanClamp(s)) return false;
  const gunsOut = !them.mounts.some((m) => canFire(them, m) && m.groups.some((g) => !g.sand));
  return (hurt && !close) || (close && driveOut && gunsOut)
    || (tp.stopAt > 0 && them.hull <= them.hullMax * tp.stopAt && s.ships.pirate.hull >= s.ships.pirate.hullMax * (tp.soundAt ?? 0));
}

export const PIRATES: PirateMind = {
  manoeuvre(s) {
    const t = s.turns.pirate.intent, thrust = thrustNow(s, "pirate");
    if (s.fleeing) { s.turns.pirate.intent = { move: "open", keep: 0, aid: false }; return; }
    if (s.dogfight?.on) {
      // A dogfight: everything into it (a point kept to dodge if there's plenty). They press in to clamp on a ship
      // they mean to board and can outfly; otherwise they hold the range and shoot at its drive.
      const board = meansToBoard(s) && canClamp(s);
      s.turns.pirate.intent = { move: board ? "close" : "hold", keep: thrust >= 3 ? 1 : 0, aid: false, board };
      return;
    }
    void t;
    if (s.range === "adjacent") {
      // Alongside. They board a ship that has surrendered or can't manoeuvre (docs/design.md), and force a dock
      // (opposed Pilot checks) on one they've hurt badly enough: shooting more would only wreck the prize. A ship
      // still under power and in fair shape they stay on, matching its moves and shooting at its drive.
      const boardNow = meansToBoard(s);
      // A fighter has nobody to send across: she holds alongside and shoots.
      const boarders = hasBoarders(s);
      s.turns.pirate.intent = { move: boardNow ? "hold" : "close", keep: Math.min(1, thrust), aid: false };
      if (boardNow && boarders) dock(s);
      return;
    }
    // Close in; once within weapons range, keep a point back to dodge.
    const keep = bandIndex(s.range) <= bandIndex("long") && thrust >= 3 ? 1 : 0;
    s.turns.pirate.intent = { move: "close", keep, aid: false };
  },

  attack(s) {
    // We have cut our drive and they think we have given in.
    if (s.lure === "on") return null;
    const hold = holdFire(s);
    if (hold === "away") return null;
    // An ion cannon stops us without a mark on the cargo: it goes on when the other guns hold their fire.
    const dark = !s.fleeing && !toKill(s) && thrustNow(s, "player") > 0 ? readyToFire(s).find((m) => m.groups[0]!.ion && inRange(m.groups[0]!, s.range) && !cantFire(s, "pirate", m, m.groups[0]!)) : undefined;
    // Running, they don't call on us to heave to: they just don't shoot. Nor once her guns have been at work this round: no holding fire to speak of (playtest, 17 December 2026).
    const asks = !!hold && !s.fleeing && !s.turns.pirate.used.length, warns = asks && !lawmen(s) && warningShot(s);
    if (asks && !warns) demand(s, !!dark);
    if (dark) return { mount: dark.id, group: 0, called: canClamp(s) ? "weapon" : "mdrive" };
    if (hold && !warns) return null;
    const sh = s.ships.pirate, { used } = s.turns.pirate, close = bandIndex(s.range) <= bandIndex("short");
    const driveOut = thrustNow(s, "player") === 0;
    // Once the target is hurt, those after a prize fire one aimed shot a round, not every turret: enough to stop it.
    const tp = (s.temper ?? foeOf(s.foe).temper), them = s.ships.player;
    if (tp.holdAt > 0 && them.hull <= them.hullMax * tp.holdAt && used.length > 0) return null;
    if (tp.volley !== undefined && used.length >= tp.volley) return null;
    // Able to board us as we are, and not outgunned: one shot a round, to keep our heads down on the way in.
    const eager = afterGoods(s) && canClamp(s);
    if (eager && used.length > 0 && firepower(sh) >= ourFire(s)) return null;
    for (const m of readyToFire(s)) {
      // A laser kept back for point defence if missiles are on their way in.
      if (s.salvos.some((v) => v.from === "player" && v.seen && (v.foe ?? s.focus) === s.focus) && m.groups.some((g) => g.laser) && sh.mounts.filter((x) => !used.includes(x.id) && x.groups.some((g) => g.laser)).length === 1) continue;
      for (const [k, g] of m.groups.entries()) {
        if (g.sand) continue;
        // A tractor beam on a ship they can hold: then they can board at leisure (High Guard p34).
        if (g.repulsor) {
          if (!toKill(s) && !s.tractor && bandIndex(s.range) <= bandIndex("short") && them.tons <= Math.min(g.repulsor.holds, sh.tons)) return { mount: m.id, group: k, called: null, tractor: true };
          continue;
        }
        if (g.missile) {
          // Anti-torpedo missiles are kept for torpedoes.
          if ((!close || toKill(s)) && m.missiles > 0 && !warheadIn(m).antiTorpedo) return { mount: m.id, group: k, called: null, launch: true };
          continue;
        }
        // Ortillery weapons are no use against a ship under way; nor a weapon out of rounds, or a spinal mount on a small ship.
        if (!inRange(g, s.range) || cantFire(s, "pirate", m, g) || g.bombard) continue;
        // Up close, shots to disable: the drive until it's out, then the guns.
        const called: Location | null = close && !toKill(s) ? (driveOut || eager ? "weapon" : "mdrive") : null;
        return { mount: m.id, group: k, called };
      }
    }
    return null;
  },

  actions(s) {
    const sh = s.ships.pirate;
    // Docked: the boarders go across (Core p175).
    if (s.docked && !s.boarding) board(s);
    // The sensor operator: jam missiles they've seen coming, else a lock, else break ours.
    if (!jamIncoming(s)) {
      if (!s.locks.pirate && bandIndex(s.range) <= sensorReach(sh)) lockOn(s);
      else if (s.locks.player) breakOurs(s);
    }
    // The engineer: the worst of what's broken.
    fixWorst(s);
  },

  react: (s, p) => reactAs(s, p, "pirate"),

  review(s) {
    if (s.outcome) return;
    // Our boarders aboard: clamped together, she can't break off; the fight aboard decides it.
    if (s.boarding?.by === "player") return;
    const sh = s.ships.pirate;
    const hurt = sh.hull < sh.hullMax;
    // With her power back: an ion drain only stops her for a round or so, so it isn't her guns out.
    const drain = sh.ionDrain;
    sh.ionDrain = 0;
    const armed = gunsUp(sh), driveBack = thrustNow(s, "pirate") > 0, theirs = firepower(sh);
    sh.ionDrain = drain;
    const outgunned = ourFire(s) > 2 * theirs;
    if (drain && yieldToIon(s, armed || driveBack, gunsUp(sh), outgunned)) return;
    if (s.fleeing) return;
    // A group that has lost half its strength to us, by tonnage, has had enough (playtest, 16 December 2026: by number, a
    // battle cruiser ran for the loss of her pinnace).
    const beaten = (s.fallen ?? []).filter((f) => sheIsDown(f.outcome));
    const all = [...(s.fallen ?? []), ...(s.wing ?? [])], tons = (xs: readonly { ship: CombatShip }[]) => xs.reduce((t, x) => t + x.ship.tons, 0);
    const lost = beaten.length, group = all.length + 1;
    if (lost && tons(beaten) * 2 >= tons(all) + sh.tons) breakOff(s, `with ${lost === 1 ? "one" : lost} of their ${group} lost`);
    else if (sh.hull < sh.hullMax * ((s.temper ?? foeOf(s.foe).temper).breakOff + nerve(s))) breakOff(s, "with their hull holed");
    else if ((sh.crits.mdrive ?? 0) >= 2) breakOff(s, "with their drive damaged");
    else if (!armed) breakOff(s, "with their guns out");
    else if (hurt && outgunned) breakOff(s, "outgunned");
    // A chase that gains nothing in an hour (ten rounds) isn't worth it: a ship as fast as theirs can't be caught.
    else if (s.minutes - s.moved >= 60 && s.turns.player.intent.move === "open" && !s.docked) breakOff(s, "the chase going nowhere");
    // Holding their fire and unable to board (a ship as nimble as theirs can't be clamped on to): nothing more to gain.
    // (Ten rounds without getting anywhere; in a dogfight, five six-second rounds.)
    // Nor while another of them has us (playtest, 17 December 2026: they gave up as their friends took the ship).
    else if (!lawmen(s) && s.minutes - s.moved >= (s.dogfight?.on ? 0.5 : 60) && ![s, ...(s.wing ?? [])].some((x) => x.docked) && holdFire(s) === true) breakOff(s, "unable to take her");
  },
};
