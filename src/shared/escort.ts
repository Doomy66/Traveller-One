/**
 * Escort missions (the user's, 16 December 2026): a ship in our charge keeps us company, and we're paid when she comes in
 * at the world she is for. Lost on the way, destroyed or taken, we have failed; her damage doesn't touch the pay; late,
 * it pays nothing.
 *
 * - The Navy has its supply ships and transports to see through (patrons.ts NAVAL_ROWS), at three times as much (NAVY_PAY); a patron
 *   at a starport, now and then, a trader, a yacht or a liner (the Random Mission table's 63, protect a target).
 * - 4D x Cr10,000 a jump. One ship in our charge at a time.
 * - She jumps with us, so our jumps are no longer than hers (route.ts jumpRange).
 * - At each system on the way, the last one too, attackers are waiting on 2D 8+: pirates, or for a Navy job a rival
 *   power's raiders one time in three. They size up the pair of us first (combat/game.ts sizedUp).
 * - What a fight leaves her needing is put right beside her at Engineering, with our crew and our spares, as a lost
 *   ship's is (missionplay.ts repairHer); a shipyard does it at her owners' cost. Her crew see to the lesser hits.
 */
import { withPatron } from "./byid";
import { isBerthed } from "./travel";
import { contactShip, kindValue } from "./combat/targets";
import type { CombatShip } from "./combat/ships";
import { sheIsBeaten, theirShips, weGaveIn, type CombatState } from "./combat/engine";
import { clockHours } from "./calendar";
import { atBaseStation, atStarport, hasNavalBase } from "./bases";
import { escortDue, friendlyTransponder } from "./honours";
import { authorityOf } from "./law";
import { logged } from "./shiplog";
import type { GameState } from "./game";
import { now } from "./gameclock";
import type { ContactKind } from "./kinds";
import type { HerFault } from "./missions";
import type { Mission, Patron } from "./patrons";
import { jobDays, jobSystems } from "./route";
import { dice, hashByChar, mulberry32, pickOf, type Dice } from "./seeded";
import { SHIP } from "./ship";
import { shipName } from "./shipnames";
import { possessive } from "./text";
import { tradesWithUs } from "./trade/market";
import type { Universe, World } from "./universe";

/** The ship in our charge. */
export interface Escort {
  name: string;
  kind: ContactKind;
  tons: number;
  /** Her jump drive's rating: our own jumps are no longer while she is with us. */
  jump: number;
  crew: number;
  value: number;
  /** What she needs before she can go on, and her hull (0 to 1) till it is mended. */
  faults?: HerFault[];
  hull?: number;
  /** Attackers waiting in this system: when they come (game hours from the epoch), and whose. */
  waiting?: { due: number; raiders?: true };
  /**
   * Left waiting where her drive failed while we fetch spares in her system (the user's, 18 December 2026: with none
   * aboard, giving her up was the only way on): there. She rejoins us when we come back to it.
   */
  waits?: import("./travel").Location;
  /** How we lost her. */
  lost?: "destroyed" | "taken" | "left" | "abandoned" | "given up" | "too far";
}

/** 4D x this a jump. */
const A_JUMP = 10_000;
/**
 * The Navy's escorts pay this many times as much: nearer a hijack's pay, for the risk (the user's, 18 December 2026: at
 * half as much again they paid Cr510,000 to Cr630,000, against Cr750,000 to Cr2.7 million for a hijack).
 */
const NAVY_PAY = 3;
const NAVY_SHIPS: readonly ContactKind[] = ["Subsidised Merchant", "Cargo Hauler", "Cargo Hauler"];
const PATRONS_SHIPS: readonly ContactKind[] = ["Free Trader", "Far Trader", "Subsidised Merchant", "Yacht", "Passenger Liner"];
/** On 2D, this or more: somebody is waiting for her. */
const WAITING = 8;

/** The job whose ship is in our charge now, if any. */
export const escortJob = (g: GameState): (Patron & { mission: { escort: Escort } }) | undefined =>
  (g.ship.patrons ?? []).find((p) => p.taken && !p.done && p.mission.escort) as ReturnType<typeof escortJob>;

/** Her as she is built: the same ship each time, from her name (combat/targets.ts). Her crew are hers in the log, where "their" is the other side's. */
const built = (e: Pick<Escort, "name" | "kind">): CombatShip => contactShip(e, mulberry32(hashByChar(`${e.name}|${e.kind}|escort`)), "her").ship;

/** An escort from here, or null: no jump drive of our own, or nowhere to send her. `navy`: Naval Intelligence's, at NAVY_PAY times as much. */
export function escortMission(u: Universe, g: GameState, here: World, d: Dice, navy = false): Mission | null {
  if (SHIP.jump < 1) return null;
  const kind = pickOf(d, navy ? NAVY_SHIPS : PATRONS_SHIPS), name = shipName(d.random), ship = built({ name, kind });
  const range = ship.jump ?? 0, reach = Math.min(SHIP.jump, range), want = Math.ceil(d.d6() / 2);
  // Where she is for: one to three jumps off, as near to what the die says as there is; the Navy's to a naval base if one is.
  const all = [...jobSystems(u, g, here, 3, reach)].filter(([w]) => w !== here && tradesWithUs(g, w));
  for (let jumps = want; jumps > 0; jumps--) {
    const at = all.filter(([, n]) => n === jumps).map(([w]) => w), bases = navy ? at.filter((w) => hasNavalBase(w)) : [];
    if (!at.length) continue;
    const to = pickOf(d, bases.length ? bases : at);
    return { kind: "escort", text: navy ? "Escort a transport" : "Escort a ship", to: to.at, toName: to.name, days: jobDays(21, jumps, 4),
      pay: Math.round(d.roll(4) * A_JUMP * jumps * (navy ? NAVY_PAY : 1)),
      escort: { name, kind, tons: ship.tons, jump: range, crew: ship.crew.aboard, value: kindValue(kind) } };
  }
  return null;
}

// ---- With us ----------------------------------------------------------------------------

/** The ship in our charge and the Navy's escort, between fights: who they are and where, for Sensors and Piloting. Null with neither. */
export function inCompany(g: GameState): string | null {
  const e = escortJob(g)?.mission.escort, n = navyEscort(g);
  const ours = e ? `In our charge: the ${e.name}, ${e.kind}, ${e.tons} t. ${e.waits ? "She waits where we left her (Piloting: back to her)." : isBerthed(g.ship.loc) ? "She is in port with us." : "She keeps station beside us."}${e.faults?.length ? " She has damage to mend (Engineering)." : ""}` : "";
  const navy = n ? `The Navy's escort: the ${n.kind} ${n.name} keeps station beside us ${n.to ? "until we dock or land at a port here" : "as far as a port in the next system we jump to"}.` : "";
  return [ours, navy].filter(Boolean).join(" ") || null;
}

/** Why she can't go on with us (`jump`: out of the system; none once she is at the world she is for), or null. */
export function escortHeld(g: GameState, jump: boolean): string | null {
  const p = escortJob(g), e = p?.mission.escort, f = e?.faults ?? [];
  if (e?.waits) return jump ? `The ${e.name} waits where we left her: go back to her first (Piloting)` : null;
  const out = f.find((x) => x.kind === "mdrive" || x.kind === "power") ?? (jump && p && g.at !== p.mission.to ? f.find((x) => x.kind === "jdrive") : undefined);
  if (!e || !out) return null;
  const part = out.kind === "mdrive" ? "manoeuvre drive is out" : out.kind === "power" ? "power plant is out" : out.destroyed ? "jump drive is destroyed" : "jump drive is out";
  return `${possessive(`The ${e.name}`)} ${part}: ${out.destroyed ? "only a shipyard can mend it (Engineering, at a starport with one), or give her up (Comms, Contacts)" : "repair it first (Engineering), fetch spares from a port here while she waits, or give her up (Comms, Contacts)"}`;
}

/** Why we can't work on her: she waits where we left her. Null: she is with us. */
export const herAway = (g: GameState): string | null => (escortJob(g)?.mission.escort.waits ? "She waits where we left her: go back to her first (Piloting)" : null);

/** Setting off without her, her drive out (escortHeld): she waits there for us. */
export function leaveHer(g: GameState): GameState {
  const p = escortJob(g);
  if (!p || !escortHeld(g, false)) return g;
  const left = withEscort(g, p.id, { ...p.mission.escort, waits: g.ship.loc });
  return { ...left, ship: { ...left.ship, log: logged(left, `The ${p.mission.escort.name} waits here for us while we fetch what she needs.`) } };
}

/** Come back to where she waits: she is with us again. Beside a world it is our place by the world that counts, as the world has gone on round its sun (playtest, 30 December 2026). */
export function rejoinHer(g: GameState): GameState {
  const p = escortJob(g), w = p?.mission.escort.waits, l = g.ship.loc;
  const at = (a?: { x: number; y: number }, b?: { x: number; y: number }) => Math.abs((a?.x ?? 0) - (b?.x ?? 0)) < 1e-9 && Math.abs((a?.y ?? 0) - (b?.y ?? 0)) < 1e-9;
  if (!p || !w || w.mode !== l.mode || w.body !== l.body || (w.site ?? "") !== (l.site ?? "") || !at(w.rel, l.rel) || (!w.rel && !at(w as { x: number; y: number }, l as { x: number; y: number }))) return g;
  const { waits: _w, ...e } = p.mission.escort, back = withEscort(g, p.id, e);
  return { ...back, ship: { ...back.ship, log: logged(back, `Back with the ${e.name}.`) } };
}

/** Her as she'd fight now: her damage with her. Undefined: nobody in our charge. */
export function wardShip(g: GameState): CombatShip | undefined {
  const e = escortJob(g)?.mission.escort;
  // Left waiting for us elsewhere, she isn't in it.
  if (!e || e.waits) return undefined;
  const ship = built(e);
  if (e.hull !== undefined) ship.hull = Math.max(1, Math.round(ship.hullMax * e.hull));
  for (const f of e.faults ?? []) if (f.kind !== "hull") ship.crits[f.kind] = f.severity;
  return ship;
}

/** The hull she may lose before it needs our help. */
const HULL_OWN = 0.1;

/** Her after a fight: what she needs before she goes on. Her own crew see to the rest. */
export function escortAfter(e: Escort, id: string, w: CombatShip): Escort {
  const worst = (k: "mdrive" | "power" | "jdrive") => Math.max(w.crits[k] ?? 0, w.patched?.[k] ?? 0);
  const hull = Math.max(0, w.hull / w.hullMax), faults: HerFault[] = [];
  const add = (kind: HerFault["kind"], severity: number, destroyed = false) => faults.push({ id: `${id}|${kind}`, kind, severity, ...(destroyed ? { destroyed: true } : {}) });
  // A drive hit takes a point of Thrust for each Severity past the first; the plant fails at 4; the jump drive is out at 2, and destroyed at 3 (Core p170).
  if (worst("mdrive") >= 5 || worst("mdrive") - 1 >= w.thrust) add("mdrive", worst("mdrive"));
  if (worst("power") >= 4) add("power", worst("power"));
  if (worst("jdrive") >= 2) add("jdrive", worst("jdrive"), worst("jdrive") >= 3);
  if (1 - hull > HULL_OWN) add("hull", Math.min(6, Math.ceil((1 - hull) * 6)));
  const { faults: _f, hull: _h, ...rest } = e;
  return { ...rest, ...(faults.length ? { faults } : {}), ...(faults.some((f) => f.kind === "hull") ? { hull } : {}) };
}

/** Whether she was taken, and then every one of theirs beaten: nobody is left to sail off with her (playtest, 17 December 2026). */
export const retaken = (c: CombatState): boolean => c.ward?.fate === "taken"
  && theirShips(c).every((x) => sheIsBeaten(x.outcome));

/** What became of her in a fight, if we no longer have her: what they took us for they took her for too, and she can't follow us out of it unless she can jump. */
export function lostInFight(c: CombatState): Escort["lost"] | undefined {
  const w = c.ward;
  if (!w) return undefined;
  if (retaken(c)) return undefined;
  if (w.fate === "destroyed" || w.fate === "taken") return w.fate;
  if (weGaveIn(c.outcome)) return "taken";
  const jumps = c.outcome === "jumped" && (w.ship.crits.jdrive ?? 0) < 2 && (w.ship.crits.power ?? 0) < 4 && !Object.values(w.meets).some((m) => m.docked);
  return w.fate === "left" || (c.outcome === "jumped" && !jumps) ? "left" : undefined;
}

/** A lost ship's damage (a search and rescue), or that of one in our charge (escort.ts). */
export const herFaults = (m: Mission): readonly HerFault[] => m.rescue?.faults ?? m.escort?.faults ?? [];

/** One of her faults mended, or all of them; the hull whole again with its own. */
export function withoutFault(p: Patron, fault?: string): Patron {
  const faults = herFaults(p.mission).filter((f) => fault && f.id !== fault), { rescue, escort } = p.mission;
  if (rescue) return { ...p, mission: { ...p.mission, rescue: { ...rescue, faults } } };
  if (!escort) return p;
  const { hull, ...e } = escort;
  return { ...p, mission: { ...p.mission, escort: { ...e, faults, ...(hull !== undefined && faults.some((f) => f.kind === "hull") ? { hull } : {}) } } };
}

/** In a fight she is no part of (one we started, or with the law), she keeps clear of it (the user's, 17 December 2026), as the Navy's escort does: the log's word of it, or none. */
export const standsOff = (g: GameState): string[] => [escortJob(g)?.mission.escort, navyEscort(g)].flatMap((e) => (e && !("waits" in e && e.waits) ? [`The ${e.name} stands off at a safe distance.`] : []));

// ---- The ambushes -------------------------------------------------------------------------

/** Come out of Jump Space with her: whether anyone is waiting here. The Navy's escort sees us in here, or turns back. */
export function escortArrives(g0: GameState): GameState {
  const g = navyArrives(g0), p = escortJob(g);
  if (!p) return g;
  const d = dice(p.id, g.at, g.date, "waiting"), due = clockHours(g) + d.d6() / 3, here = d.roll(2) >= WAITING;
  const { waiting: _w, ...e } = p.mission.escort;
  return withEscort(g, p.id, { ...e, ...(here ? { waiting: { due, ...(p.navy && d.d6() <= 2 ? { raiders: true as const } : {}) } } : {}) });
}

/** Those waiting for her, come now; null if nobody is, or not yet. */
export function springAmbush(g: GameState): { g: GameState; cause: string; seed: number; raiders: boolean; atH: number } | null {
  const p = escortJob(g), w = p?.mission.escort.waits ? undefined : p?.mission.escort.waiting;
  if (!p || !w || clockHours(now(g)) < w.due) return null;
  const { waiting: _w, ...e } = p.mission.escort;
  return { g: withEscort(g, p.id, e), cause: `${w.raiders ? "Raiders" : "Pirates"}, waiting for the ${e.name}`, seed: hashByChar(`${p.id}|${w.due}`) % 100_000, raiders: !!w.raiders, atH: w.due };
}

/** The game with her as she is now. */
export const withEscort = (g: GameState, id: string, escort: Escort): GameState => withPatron(g, id, (p) => ({ ...p, mission: { ...p.mission, escort } }));

// ---- The Navy's escort, and the Navy's ships that join us ------------------------------------

/**
 * The Navy's escort (honours.ts, the user's, 18 December 2026): once a year in a polity where we are a hero to the Navy,
 * asked for at one of its naval bases, a Patrol Corvette sees us through one trip. She jumps with us, and stays until we
 * dock or land at a port in the next system; if we jump on from there first, she turns back. She fights pirates and
 * raiders beside us as a ship in our charge does, stands off from a fight with the law, and is gone if she is destroyed,
 * taken or left behind in a fight.
 */
export interface NavyEscort {
  name: string;
  kind: ContactKind;
  auth: string;
  /** The system she joined us in, and the one she sees us in to (set as we come out of Jump Space there). */
  from: string;
  to?: string;
  /** Her hull (0 to 1) after a fight. */
  hull?: number;
}

/** Docked or landed at a port (not in the wilds), or checked in at a starport this visit. */
const inPort = (g: GameState): boolean => (!g.ship.trip && (atStarport(g.ship.loc) || atBaseStation(g.ship.loc))) || g.ship.lawSeen === g.at;

/** The Navy's escort, while she is with us; null once her trip is done. */
export function navyEscort(g: GameState): NavyEscort | null {
  const e = g.ship.navyEscort;
  return e && (e.to ? g.at === e.to && !inPort(g) : g.at === e.from) ? e : null;
}

/** Docked at a naval base in a polity whose Navy gives us its escort: its authority, and why it can't be had now (null: it can). Null if not offered here. */
export function navyEscortAsk(g: GameState, u: Universe): { auth: string; why: string | null } | null {
  const w = u.byHex.get(g.at);
  if (!w || g.ship.trip || !atBaseStation(g.ship.loc) || g.ship.loc.body !== "naval" || !friendlyTransponder(g, u, w)) return null;
  const auth = authorityOf(w).id, last = g.ship.navyEscortUsed?.[auth];
  return { auth, why: navyEscort(g) ? "Her escort is with us already" : escortJob(g) ? "Not while a ship is in our charge"
    : escortDue(g, auth) ? null : `Once a year: last given ${last}` };
}

/** The Navy would give us its escort if we went to its base in this system and asked. */
export function navyEscortHere(g: GameState, u: Universe): boolean {
  const w = u.byHex.get(g.at);
  return !!w && hasNavalBase(w) && friendlyTransponder(g, u, w) && !navyEscort(g) && !escortJob(g) && escortDue(g, authorityOf(w).id);
}

/** The Navy's escort, asked for and given (navyEscortAsk): a Patrol Corvette, and the year's escort used. */
export function askNavyEscort(g: GameState, u: Universe): GameState {
  const a = navyEscortAsk(g, u);
  if (!a || a.why) return g;
  const name = shipName(dice(g.at, g.date, "navy escort").random), kind: ContactKind = "Patrol Corvette";
  return { ...g, ship: { ...g.ship, navyEscort: { name, kind, auth: a.auth, from: g.at }, navyEscortUsed: { ...g.ship.navyEscortUsed, [a.auth]: g.date },
    log: logged(g, `The Navy gives us its escort: the ${kind} ${name} will see us as far as a port in the next system we jump to.`) } };
}

/** Seen in to a port (or a base station) where she was to take us: the Navy's escort turns back for home. Null if she isn't done. */
export function navyEscortHome(g: GameState): GameState | null {
  const e = g.ship.navyEscort;
  if (!e?.to || g.at !== e.to || !inPort(g)) return null;
  const { navyEscort: _gone, ...ship } = g.ship;
  return { ...g, ship: { ...ship, log: logged(g, `The ${e.name} has seen us in, and turns back for home.`) } };
}

/** Out of Jump Space: the Navy's escort comes out with us and sees us in to a port here; jumped on from where she saw us to, she has turned back. */
function navyArrives(g: GameState): GameState {
  const e = g.ship.navyEscort;
  if (!e) return g;
  if (e.to) { const { navyEscort: _gone, ...ship } = g.ship; return { ...g, ship }; }
  return { ...g, ship: { ...g.ship, navyEscort: { ...e, to: g.at }, log: logged(g, `The ${e.name} came out of Jump Space with us: she sees us in as far as a port here, and turns back if we jump on.`) } };
}

/** The Navy's escort in a fight with pirates or raiders, and the line that says so. Undefined: she isn't with us. */
export function navyWard(g: GameState): { ship: CombatShip; line: string } | undefined {
  const e = navyEscort(g);
  if (!e) return undefined;
  const ship = built(e);
  if (e.hull !== undefined) ship.hull = Math.max(1, Math.round(ship.hullMax * e.hull));
  return { ship, line: `The ${e.name}, the Navy's escort, comes about to fight beside us.` };
}

/** What became of a Navy ship that fought beside us (combat/engine.ts Ward.ally), for the log. */
const ALLY_LOST: Readonly<Record<NonNullable<Escort["lost"]>, string>> = {
  destroyed: "was destroyed fighting beside us", taken: "was taken", left: "was left behind", abandoned: "was left behind", "given up": "broke off", "too far": "was left behind",
};

/**
 * After a fight a Navy ship fought beside us in: lost (destroyed, taken, left behind, or breaking off once we gave in),
 * and the Navy's escort is over; else the escort stays with us, her hull as the fight left it, and a ship that joined
 * us goes back to her patrol.
 */
export function allyAfter(g: GameState, c: CombatState): GameState {
  const w = c.ward;
  if (!w?.ally || c.outcome === "destroyed") return g;
  const e = g.ship.navyEscort?.name === w.ship.name ? g.ship.navyEscort : undefined;
  const lost = lostInFight(c), gaveIn = lost === "taken" && w.fate !== "taken" ? "given up" : lost;
  const line = gaveIn ? `The ${w.ship.name} ${ALLY_LOST[gaveIn]}.${e ? " The Navy's escort is over." : ""}` : e ? `The ${w.ship.name} came through it, and keeps station beside us.` : `The ${w.ship.name} goes back to her patrol.`;
  const { navyEscort: _e, ...rest } = g.ship;
  const ship = !e ? g.ship : gaveIn ? rest : { ...g.ship, navyEscort: { ...e, hull: Math.max(0, w.ship.hull / w.ship.hullMax) } };
  return { ...g, ship: { ...ship, log: logged(g, line) } };
}
