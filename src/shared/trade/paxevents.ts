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
 * - Four weeks past the promised time, they leave at the next starport we visit and take their fare back (giveUp).
 * - The low passengers' lottery (the book's custom): each bets on how many won't
 *   wake; the pot goes to whoever guesses right, else to the ship's steward.
 */
import { signed, possessive, cr, plural } from "../text";
import { logWith } from "../logarchive";
import { type GameState } from "../game";
import { exiledFrom } from "../ports";
import { seededRandom } from "@chargen/engine/dice";
import type { CrewMember } from "../crew";
import { bestHand, handDMs, type Hand, type Way } from "../skills";
import { rollFor } from "../rolling";
import { parsecs, systemOfWorld, type Universe, type World } from "../universe";
import { dayOf } from "../calendar";
import { bodiesFor } from "../bases";
import { clearOf } from "../travel";
import { reachOf } from "../route";
import { moraleDM } from "../payroll";
import { aboard, serviceOf, stewardsCover, stewardsOf, PASSAGE_NAME } from "./passengers";
import { hashByChar, diceFrom } from "../seeded";
import type { Passenger } from "./cargo";
import { withHud } from "../hudlines";
import { logDate, logged } from "../shiplog";
import { booked } from "../books";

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

/** Dice for one purpose, by the characters of its parts (seeded.ts hashByChar). */
const dice = (...parts: (string | number)[]) => diceFrom(seededRandom(hashByChar(parts.join("|"))));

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
function expectedDays(u: Universe, g: GameState, p: Passenger): number {
  const a = u.byHex.get(p.from), b = u.byHex.get(p.to);
  if (!a || !b) return 10;
  const jumps = Math.max(1, Math.ceil(parsecs(a, b) / reachOf(g)));
  return jumps * 10 + Math.ceil((shadowHours(u, a, p.boarded) + shadowHours(u, b, p.boarded)) / 24);
}

/** Days past the promised time before passengers give us up. */
const PATIENCE_DAYS = 28;

/**
 * High, middle and basic passengers four weeks past the promised time leave at the next starport we visit, with their whole
 * fare back, and the ship's name suffers (the user's, 17 December 2026: they stayed aboard for ever). Low passengers sleep
 * through it, but none can stay aboard for a world that has since exiled us, and a patron's passenger is the job's. The state as it was if nobody goes.
 */
export function giveUp(g: GameState, u: Universe, here: World): GameState {
  const days = (p: Passenger) => dayOf(g.date) - dayOf(p.boarded);
  // Bound for a world that has exiled us since: we can't take them there, asleep or not.
  const barred = (p: Passenger) => exiledFrom(g, { at: p.to });
  const gone = (g.ship.passengers ?? []).filter((p) => !p.mission && p.to !== here.at && (barred(p) || p.passage !== "low" && days(p) > 10 + PATIENCE_DAYS && days(p) > expectedDays(u, g, p) + PATIENCE_DAYS));
  if (!gone.length) return g;
  const back = gone.reduce((t, p) => t + p.fare, 0);
  const lines = gone.map((p) => `${p.count} ${PASSAGE_NAME[p.passage].toLowerCase()} passenger${p.count === 1 ? "" : "s"} for ${u.byHex.get(p.to)?.name ?? p.to}, ${barred(p) ? "which has exiled us" : `${days(p) - expectedDays(u, g, p)} days later than promised`}, left us at ${here.name} and took their fare back: ${cr(p.fare)}.`);
  const next = withRep({ ...g, ship: { ...g.ship, credits: g.ship.credits - back, books: booked(g.ship, "passengers", -back), passengers: (g.ship.passengers ?? []).filter((p) => !gone.includes(p)) } }, -1);
  return withHud({ ...next, ship: { ...next.ship, log: logged(next, ...lines) } }, lines);
}

/** One of the crew's checks on the passengers' behalf, `dm` all told: its dice. */
const ask = (what: string, h: Hand, target: number, dm: number, roll: number): number =>
  rollFor(`${what} (${h.name})`, target, [...handDMs(h), { label: "the crew's pay, their numbers and any lateness", dm: dm - h.dm }], roll);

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
    const people = `${p.count} ${PASSAGE_NAME[p.passage].toLowerCase()} passenger${p.count === 1 ? "" : "s"}`, alone = p.count === 1;
    // "The middle passenger" for one, "One of the 3 middle passengers" for more.
    const oneOf = alone ? `The ${PASSAGE_NAME[p.passage].toLowerCase()} passenger` : `One of the ${people}`;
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
    // High passengers arriving late: the angry duke. The service is judged on it too, DM-1 a week late up to -4 (house rule).
    const days = dayOf(g0.date) - dayOf(p.boarded), promised = p.passage === "high" ? expectedDays(u, g0, p) : Infinity;
    const late = days > promised ? Math.min(4, Math.ceil((days - promised) / 7)) : 0;
    // The service: high and middle passengers.
    let serviceEffect = 0;
    if (p.passage === "high" || p.passage === "middle") {
      const dm = chief.dm + (stretched ? -2 : 0) + morale - late;
      serviceEffect = ask("Looking after the passengers", chief, 8, dm, d.roll(2)) + dm - 8;
      rep += serviceEffect >= 4 ? 0.5 : serviceEffect >= 0 ? 0.25 : serviceEffect <= -4 ? -1 : -0.5;
      say(`${people} from ${worlds(p.from)?.name ?? p.from} rated the service ${serviceEffect >= 4 ? "excellent" : serviceEffect >= 0 ? "good" : serviceEffect <= -4 ? "dreadful" : "poor"} (${chief.m ? chief.m.name : "nobody"}: Steward check, Effect ${signed(serviceEffect)}${stretched ? ", the stewards stretched" : ""}${late ? `, ${plural(days - promised, "day")} late` : ""}).`);
    }
    if (days > promised) {
      const sm = bestHand(stewards.length ? stewards : crew, CALM);
      const e = ask("Calming a late passenger", sm, 10, sm.dm + morale, d.roll(2)) + sm.dm + morale - 10;
      if (e >= 0) say(`${alone ? `The ${PASSAGE_NAME[p.passage].toLowerCase()} passenger` : `The ${people}`} arrived ${days} days after boarding, later than the ${promised} promised: ${sm.m?.name ?? "the crew"} calmed them (Steward, Effect ${signed(e)}).`);
      else {
        rep -= 0.5;
        // One passenger's demand, so a quarter of one fare (p.fare is the whole group's), and another quarter for every
        // four weeks late (house rule).
        const refund = Math.round(p.fare / Math.max(1, p.count) * Math.min(1, 0.25 * (1 + Math.floor((days - promised) / 28))) / 100) * 100;
        // One complaint waits at a time: a second doesn't push aside one the captain hasn't answered yet.
        if (g.ship.paxComplaint) say(`${alone ? `The ${PASSAGE_NAME[p.passage].toLowerCase()} passenger` : `The ${people}`} arrived ${days} days after boarding, later than the ${promised} promised, and would not be calmed (Steward, Effect ${signed(e)}): they left the ship complaining.`);
        else {
          g = { ...g, ship: { ...g.ship, paxComplaint: { id: `${p.id}|late`, at: here.at, who: `a high passenger from ${worlds(p.from)?.name ?? p.from}`, refund, why: `arrived ${days} days after boarding, ${plural(days - promised, "day")} later than promised` } } };
          say(`${alone ? `The ${PASSAGE_NAME[p.passage].toLowerCase()} passenger` : `The ${people}`} arrived ${days} days after boarding, later than the ${promised} promised, and would not be calmed (Steward, Effect ${signed(e)}): one demands ${cr(refund)} back. See Comms.`);
        }
      }
    } else if (d.d6() >= (serviceEffect < 0 ? 5 : 6)) {
      // A random event that suits the passage.
      const kinds = p.passage === "high" ? ["vip", "sick"] : p.passage === "middle" ? ["sick", "fight"] : ["fight", "sick"];
      // Nobody to quarrel with, travelling alone.
      const rolled = kinds[d.d6() <= 3 ? 0 : 1]!, kind = rolled === "fight" && alone ? "sick" : rolled;
      if (kind === "vip") {
        const e = ask("Pleasing a passenger with exacting tastes", chief, 8, chief.dm + morale, d.roll(2)) + chief.dm + morale - 8;
        if (e >= 0) {
          const tip = d.roll(1) * 1_000;
          rep += 0.5;
          g = { ...g, ship: { ...g.ship, credits: g.ship.credits + tip, books: booked(g.ship, "passengers", tip) } };
          say(`A high passenger with exacting tastes was delighted with ${possessive(chief.m?.name ?? "the crew")} table (Steward, Effect ${signed(e)}): a tip of ${cr(tip)}.`);
        } else { rep -= 0.5; say(`A high passenger with exacting tastes found the table wanting (Steward, Effect ${signed(e)}) and said so at the port.`); }
      } else if (kind === "sick") {
        const medic = bestHand(crew, MEDIC);
        const e = ask("Treating a sick passenger", medic, 8, medic.dm, d.roll(2)) + medic.dm - 8;
        if (e >= 0) say(`${oneOf} fell ill on the way; ${medic.m?.name ?? "the crew"} saw them right (Medic, Effect ${signed(e)}).`);
        else { rep -= 1; say(`${oneOf} fell ill on the way, and ${medic.m ? `${medic.m.name} could do little` : "nobody aboard could help"} (Medic, Effect ${signed(e)}): ${alone && serviceEffect >= 0 && p.passage !== "basic" ? "for all the good service, they left the ship angry" : "they left the ship angry"}.`); }
      } else {
        const keeper = bestHand(crew, QUELL);
        const e = ask("Settling a quarrel among the passengers", keeper, 8, keeper.dm + morale, d.roll(2)) + keeper.dm + morale - 8;
        if (e >= 0) say(`A drunken quarrel among the ${people} was settled by ${keeper.m?.name ?? "the crew"} before it came to blows (Effect ${signed(e)}).`);
        else {
          const cost = d.roll(1) * 500;
          rep -= 0.5;
          g = { ...g, ship: { ...g.ship, credits: g.ship.credits - cost, books: booked(g.ship, "passengers", -cost) } };
          say(`A fight broke out among the ${people} (Effect ${signed(e)}): ${cr(cost)} of damage to put right.`);
        }
      }
    }
    repAll += rep;
  }
  g = withRep(g, Math.max(-1, Math.min(0.5, repAll)));
  if (!lines.length) return g;
  const was = paxRepNow(g0), now = paxRepNow(g);
  if (Math.trunc(was) !== Math.trunc(now)) say(`The ship's name with passengers: ${paxRepText(g)} (DM${signed(Math.trunc(now))} to high and middle passengers).`);
  // On the bridge HUD with the rest of the arrival: everything here rests on the crew's checks, bar the lottery.
  const hudLines = lines.filter((l) => !l.includes("lottery"));
  return withHud({ ...g, ship: { ...g.ship, log: logWith(g.ship.log, ...lines.reverse()) } }, hudLines);
}

/** Grant or refuse the waiting refund (Comms page). Refusing costs the ship's name a point. */
export function answerComplaint(g: GameState, grant: boolean): GameState {
  const c = g.ship.paxComplaint;
  if (!c || (grant && g.ship.credits < c.refund)) return g;
  const { paxComplaint: _done, ...ship } = g.ship;
  const line = grant
    ? `Refunded ${cr(c.refund)} to ${c.who}.`
    : `Refused ${c.who} a refund: they will tell everyone at the port.`;
  const next: GameState = { ...g, ship: { ...ship, credits: ship.credits - (grant ? c.refund : 0), books: booked(ship, "passengers", -(grant ? c.refund : 0)), log: logged(g, line) } };
  return grant ? withRep(next, 0.5) : withRep(next, -1);
}
