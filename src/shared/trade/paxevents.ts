/**
 * Passenger events (house rules, built on the Core Rulebook's Steward checks;
 * the book has no table of passenger events).
 *
 * Settled for each group of passengers as they disembark (deliver):
 *
 * - The service: for high and middle passengers, the chief steward's Average (8+)
 *   Steward check with EDU (the book's fine meal), DM-2 when the stewards are
 *   stretched past the book's one per 10 high and 100 middle, and the crew's
 *   morale DM when their pay is owed. Its Effect is how the passengers rate the trip.
 * - An event, on 1D 6 (5+ after poor service), one that suits the passage:
 *   a VIP's demands (high: Steward and EDU, a tip or a complaint), a sick passenger
 *   (the best Medic, Average (8+) with EDU), a fight (basic and middle: Steward or
 *   Leadership with SOC, Average (8+); damage to pay for if it fails). High passengers
 *   arriving late are angry whatever the dice: the book's angry duke, Difficult (10+)
 *   Steward with SOC; if that fails one demands a refund (paxComplaint), which the
 *   captain grants or refuses on the Comms page.
 * - The ship's passenger reputation, -3 to +3: up for good service, down for poor,
 *   for events gone wrong and for low passengers who don't wake. It drifts back
 *   towards 0, a point every 60 days, and is a DM on the high and middle passenger
 *   traffic rolls (the book lets the referee add their own).
 * - The low passengers' lottery (the book's custom): each bets on how many won't
 *   wake; the pot goes to whoever guesses right, else to the ship's steward.
 */
import { booked, logDate } from "../game";
import { LOG_CAP } from "../logarchive";
import { seededRandom } from "@chargen/engine/dice";
import type { CrewMember } from "../crew";
import { bestHand, type Way } from "../skills";
import { dayOf, parsecs, systemOfWorld, type Universe, type World } from "../universe";
import { bodiesFor } from "../bases";
import { clearOf } from "../travel";
import { SHIP } from "../ship";
import { moraleDM } from "../payroll";
import { withHud, type GameState, type Passenger } from "../game";
import { aboard, serviceOf, stewardsCover, stewardsOf, PASSAGE_NAME } from "./passengers";

/** The ship's standing with passengers. `value` was set on `date`; it drifts back towards 0 from then. */
export interface PaxRep { value: number; date: string }

/** A high passenger's demand for a refund, waiting on the captain (Comms page). */
export interface PaxComplaint {
  id: string;
  /** Where they left the ship (a hex), and who: "a high passenger from Regina". */
  at: string;
  who: string;
  /** What they ask back, Cr. */
  refund: number;
  why: string;
}

const REP_MAX = 3;
/** Days for the reputation to drift a point back towards 0. */
const REP_DRIFT_DAYS = 60;

function dice(...parts: (string | number)[]) {
  let h = 2166136261;
  for (const ch of parts.join("|")) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = seededRandom(h >>> 0);
  const d6 = () => Math.floor(r() * 6) + 1;
  return { d6, roll: (n: number) => Array.from({ length: n }, d6).reduce((a, b) => a + b, 0) };
}

/** The ship's passenger reputation now, -3 to +3, after drifting back towards 0. */
export function paxRepNow(g: GameState): number {
  const r = g.ship.paxRep;
  if (!r) return 0;
  const drift = Math.max(0, dayOf(g.date) - dayOf(r.date)) / REP_DRIFT_DAYS;
  return Math.sign(r.value) * Math.max(0, Math.abs(r.value) - drift);
}

/** Its DM on the high and middle passenger traffic rolls: whole points only. */
export function paxRepDM(g: GameState): number {
  return Math.trunc(paxRepNow(g));
}

/** Words for the reputation. */
export function paxRepText(g: GameState): string {
  const v = paxRepNow(g);
  return v >= 2.5 ? "excellent" : v >= 1.5 ? "very good" : v >= 0.5 ? "good" : v > -0.5 ? "unremarkable" : v > -1.5 ? "poor" : v > -2.5 ? "bad" : "dreadful";
}

function withRep(g: GameState, change: number): GameState {
  if (!change) return g;
  const value = Math.max(-REP_MAX, Math.min(REP_MAX, paxRepNow(g) + change));
  return { ...g, ship: { ...g.ship, paxRep: { value, date: g.date } } };
}

const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
/** The checks' ways (skills.ts): the book's fine meal (Steward, EDU) and angry duke (Steward, SOC); a sick passenger
 * (Medic, EDU); a fight (Steward or Leadership, SOC: house rule, the book has no fights among passengers). */
const SERVICE: Way = { skill: "Steward", stats: ["EDU"] }, CALM: Way = { skill: "Steward", stats: ["SOC"] }, MEDIC: Way = { skill: "Medic", stats: ["EDU"] };
const QUELL: readonly Way[] = [{ skill: "Steward", stats: ["SOC"] }, { skill: "Leadership", stats: ["SOC"] }];

/** Hours from a world out past the jump shadows that reach it, at the ship's Thrust: a world deep in its star's
 * shadow (Deneb's) is a long flight from the jump point. */
function shadowHours(u: Universe, w: World, date: string): number {
  const { system, names } = systemOfWorld(u, w, date);
  const bodies = bodiesFor(system, names, w), main = bodies.find((b) => b.main) ?? bodies[0];
  return main ? clearOf(system, bodies, main).hoursOut : 0;
}

/** How many days a group's trip should take: ten days a jump (a week in jump, and the rest), and the flights out
 * through the jump shadows at the start and in through them at the end (house rule). */
function expectedDays(u: Universe, p: Passenger): number {
  const a = u.byHex.get(p.from), b = u.byHex.get(p.to);
  if (!a || !b) return 10;
  const jumps = Math.max(1, Math.ceil(parsecs(a, b) / Math.max(1, SHIP.jump)));
  return jumps * 10 + Math.ceil((shadowHours(u, a, p.boarded) + shadowHours(u, b, p.boarded)) / 24);
}

/**
 * Settle the trips of the passengers leaving here: the service, any event, the reputation, the
 * lottery. `died` gives, for each low group, how many did not wake. Returns the state and log lines.
 */
export function settleVoyages(g0: GameState, here: World, crew: readonly CrewMember[], leaving: readonly Passenger[],
  died: ReadonlyMap<string, number>, u: Universe): GameState {
  const worlds = (hex: string) => u.byHex.get(hex);
  let g = g0;
  const lines: string[] = [];
  const date = logDate(g0), say = (t: string) => lines.push(`${date} ${t}`);
  const stewards = stewardsOf(crew);
  const chief = bestHand(stewards.length ? stewards : crew, SERVICE);
  const n = aboard(g0);
  const stretched = !stewardsCover(serviceOf(crew), n.high, n.middle);
  const morale = moraleDM(g0);
  // The reputation moves once for all who leave here: what each group made of its trip, added up and
  // held to a point down or half a point up, so one bad arrival hurts but doesn't ruin the ship's name.
  let repAll = 0;
  for (const p of leaving) {
    const d = dice(p.id, "voyage");
    const people = `${p.count} ${PASSAGE_NAME[p.passage].toLowerCase()} passenger${p.count === 1 ? "" : "s"}`;
    if (p.passage === "low") {
      const lost = died.get(p.id) ?? 0;
      if (lost) repAll -= 0.5;
      // The lottery (Core p158): the captain puts in Cr10 a low passage, each passenger guesses how many will survive,
      // and the steward runs it. A winner among the dead, the captain collects; nobody right, it stays with the captain
      // (house rule: the book doesn't say).
      if (p.count >= 2) {
        const r = seededRandom(dice(p.id, "lottery").roll(6) * 7919 + p.count);
        const alive = p.count - lost, pot = 10 * p.count;
        const guesses = Array.from({ length: p.count }, () => Math.floor(r() * (p.count + 1)));
        // Who didn't wake, at random among them.
        const order = Array.from({ length: p.count }, (_, i) => i).sort(() => r() - 0.5), dead = new Set(order.slice(0, lost));
        const right = guesses.map((x, i) => (x === alive ? i : -1)).filter((i) => i >= 0), living = right.filter((i) => !dead.has(i));
        const paidOut = right.length ? Math.round((pot * living.length) / right.length) : 0;
        if (paidOut) g = { ...g, ship: { ...g.ship, credits: g.ship.credits - paidOut, books: booked(g.ship, "passengers", -paidOut) } };
        const runs = chief.m && stewards.includes(chief.m) ? chief.m.name : "the ship's steward";
        say(`The low passengers' lottery on how many would survive (${alive}), run by ${runs}, Cr${pot} from the captain: ${
          !right.length ? "nobody guessed right, and the pot stays with the captain"
          : !living.length ? `${right.length === 1 ? "the winner" : "every winner"} was among the dead, and the captain collects`
          : `${living.length === 1 ? "one of them" : `${living.length} of them`} guessed right and ${living.length === 1 ? "takes" : "share"} Cr${paidOut}${right.length > living.length ? " (the captain keeps the dead winners' shares)" : ""}`}.`);
      }
      continue;
    }
    let rep = 0;
    // The service: high and middle passengers.
    let serviceEffect = 0;
    if (p.passage === "high" || p.passage === "middle") {
      const dm = chief.dm + (stretched ? -2 : 0) + morale;
      serviceEffect = d.roll(2) + dm - 8;
      rep += serviceEffect >= 4 ? 0.5 : serviceEffect >= 0 ? 0.25 : serviceEffect <= -4 ? -1 : -0.5;
      say(`${people} from ${worlds(p.from)?.name ?? p.from} rated the service ${serviceEffect >= 4 ? "excellent" : serviceEffect >= 0 ? "good" : serviceEffect <= -4 ? "dreadful" : "poor"} (${chief.m ? chief.m.name : "nobody"}: Steward check, Effect ${sign(serviceEffect)}${stretched ? ", the stewards stretched" : ""}).`);
    }
    // High passengers arriving late: the angry duke.
    const days = dayOf(g0.date) - dayOf(p.boarded), promised = p.passage === "high" ? expectedDays(u, p) : Infinity;
    if (days > promised) {
      const sm = bestHand(stewards.length ? stewards : crew, CALM);
      const e = d.roll(2) + sm.dm + morale - 10;
      if (e >= 0) say(`The ${people} arrived ${days} days after boarding, later than the ${promised} promised: ${sm.m?.name ?? "the crew"} calmed them (Steward, Effect ${sign(e)}).`);
      else {
        rep -= 0.5;
        // One passenger's demand, so a quarter of one fare: p.fare is the whole group's.
        const refund = Math.round(p.fare / Math.max(1, p.count) * 0.25 / 100) * 100;
        // One complaint waits at a time: a second doesn't push aside one the captain hasn't answered yet.
        if (g.ship.paxComplaint) say(`The ${people} arrived ${days} days after boarding, later than the ${promised} promised, and would not be calmed (Steward, Effect ${sign(e)}): they left the ship complaining.`);
        else {
          g = { ...g, ship: { ...g.ship, paxComplaint: { id: `${p.id}|late`, at: here.at, who: `a high passenger from ${worlds(p.from)?.name ?? p.from}`, refund, why: `arrived ${days} days after boarding, ${days - promised} day${days - promised === 1 ? "" : "s"} later than promised` } } };
          say(`The ${people} arrived ${days} days after boarding, later than the ${promised} promised, and would not be calmed (Steward, Effect ${sign(e)}): one demands Cr${refund.toLocaleString()} back. See Comms.`);
        }
      }
    } else if (d.d6() >= (serviceEffect < 0 ? 5 : 6)) {
      // A random event that suits the passage.
      const kinds = p.passage === "high" ? ["vip", "sick"] : p.passage === "middle" ? ["sick", "fight"] : ["fight", "sick"];
      const kind = kinds[d.d6() <= 3 ? 0 : 1]!;
      if (kind === "vip") {
        const e = d.roll(2) + chief.dm + morale - 8;
        if (e >= 0) {
          const tip = d.roll(1) * 1_000;
          rep += 0.5;
          g = { ...g, ship: { ...g.ship, credits: g.ship.credits + tip, books: booked(g.ship, "passengers", tip) } };
          say(`A high passenger with exacting tastes was delighted with ${chief.m?.name ?? "the crew"}'s table (Steward, Effect ${sign(e)}): a tip of Cr${tip.toLocaleString()}.`);
        } else { rep -= 0.5; say(`A high passenger with exacting tastes found the table wanting (Steward, Effect ${sign(e)}) and said so at the port.`); }
      } else if (kind === "sick") {
        const medic = bestHand(crew, MEDIC);
        const e = d.roll(2) + medic.dm - 8;
        if (e >= 0) say(`One of the ${people} fell ill on the way; ${medic.m?.name ?? "the crew"} saw them right (Medic, Effect ${sign(e)}).`);
        else { rep -= 1; say(`One of the ${people} fell ill on the way, and ${medic.m ? `${medic.m.name} could do little` : "nobody aboard could help"} (Medic, Effect ${sign(e)}): they left the ship angry.`); }
      } else {
        const keeper = bestHand(crew, QUELL);
        const e = d.roll(2) + keeper.dm + morale - 8;
        if (e >= 0) say(`A drunken quarrel among the ${people} was settled by ${keeper.m?.name ?? "the crew"} before it came to blows (Effect ${sign(e)}).`);
        else {
          const cost = d.roll(1) * 500;
          rep -= 0.5;
          g = { ...g, ship: { ...g.ship, credits: g.ship.credits - cost, books: booked(g.ship, "passengers", -cost) } };
          say(`A fight broke out among the ${people} (Effect ${sign(e)}): Cr${cost.toLocaleString()} of damage to put right.`);
        }
      }
    }
    repAll += rep;
  }
  g = withRep(g, Math.max(-1, Math.min(0.5, repAll)));
  if (!lines.length) return g;
  const was = paxRepNow(g0), now = paxRepNow(g);
  if (Math.trunc(was) !== Math.trunc(now)) say(`The ship's name with passengers is now ${paxRepText(g)} (DM${sign(Math.trunc(now))} to high and middle passengers).`);
  // On the bridge HUD with the rest of the arrival: everything here rests on the crew's checks, bar the lottery.
  const hudLines = lines.filter((l) => !l.includes("lottery"));
  const logged = { ...g, ship: { ...g.ship, log: [...lines.reverse(), ...(g.ship.log ?? [])].slice(0, LOG_CAP) } };
  return withHud(logged, hudLines);
}

/** Grant or refuse the waiting refund (Comms page). Refusing costs the ship's name a point. */
export function answerComplaint(g: GameState, grant: boolean): GameState {
  const c = g.ship.paxComplaint;
  if (!c) return g;
  const { paxComplaint: _done, ...ship } = g.ship;
  const line = grant
    ? `${g.date} Refunded Cr${c.refund.toLocaleString()} to ${c.who}.`
    : `${g.date} Refused ${c.who} a refund: they will tell everyone at the port.`;
  const next: GameState = { ...g, ship: { ...ship, credits: ship.credits - (grant ? c.refund : 0), books: booked(ship, "passengers", -(grant ? c.refund : 0)), log: [line, ...(ship.log ?? [])].slice(0, LOG_CAP) } };
  return grant ? withRep(next, 0.5) : withRep(next, -1);
}
