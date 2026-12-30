/**
 * Word of a rich cargo getting out (house rule, the user's, 29 December 2026: "It wouldn't be unreasonable for a high value
 * cargo to be noticed at a high port and the information go out to pirates"). The book's pirates are met by chance alone,
 * about one in seventy days in space, and a merchant went a year with Cr38M aboard and never saw one.
 *
 * - What draws them is what a pirate could carry off, the dearest HAUL_TONS of the goods aboard, against how well it is
 *   defended: a ship as strong as a Free Trader is worth it from Cr1M, a Corsair Cr2.5M, a Type CT Cr3.5M, a Patrol Corvette Cr5.2M,
 *   a Gremlin Cr9.2M, a load any of them might carry (noticeFrom). Goods in concealed compartments count: they were seen going aboard, though those who come may
 *   never find them (a merchant's play-test: Cr1M of compartments switched the whole rule off). It rises far slower than her strength: a strong ship isn't left alone (the user's, 29 December 2026), but meets less than her match.
 * - Leaving a class A or B starport with that much aboard, 2D: 10+, DM+1 for each doubling (to +2), DM+1 with a corsair base
 *   within reach or in an Amber or Red Zone (not if the corsairs like us), DM+1 if they hate us. Rolled once a visit, whatever the ship does in port meanwhile.
 * - They wait on the way out, or where she comes out of her next jump. They look again before they come: with the goods sold
 *   there is nothing to wait for, and with the Navy beside us they may think better of it.
 * - Who comes answers to the ship, but not in step with her (tipWant): a small trader is outgunned, a warship meets less
 *   than her match.
 * - Half the time (WARNED) somebody in port tells us that we have been asked about, while there is time to sell or to change plans.
 */
import type { CrewMember } from "./crew";
import type { GameState } from "./game";
import type { Universe, World } from "./universe";
import { clockHours } from "./calendar";
import { defenceOf } from "./combat/game";
import { corsairsLike, corsairsHate } from "./corsairstanding";
import { pirateDanger } from "./corsair";
import { navyEscortHere } from "./escort";
import { now } from "./gameclock";
import { withHud } from "./hudlines";
import { chance } from "./skills";
import { dice, hashByChar } from "./seeded";
import { logged } from "./shiplog";
import { GOODS } from "./trade/tables";
import { cr } from "./text";
import { isBerthed, type Location } from "./travel";
import { hereOf } from "./whereabouts";

/** What pirates would carry off, t: about a Corsair's hold. */
export const HAUL_TONS = 100;
/** The roll to be noticed, and the most the cargo's worth adds. */
const TARGET = 10, WORTH_DM = 2, BASE_DM = 1;
/** A load worth noticing on a ship of strength 100 (a Free Trader), Cr, and how it grows with her strength. */
const FROM = 1_000_000, FROM_POWER = 0.4;
/** Strength of an ordinary pirate, for sizing those who come, and how fast they grow with hers: slower than she does. */
const PIRATE = 600, PIRATE_POWER = 0.7;
/** Days they wait for her to come out of a jump. */
const WAIT_DAYS = 21;

/** Word is out, or was rolled for and isn't: `visit`, the visit to port it was rolled on; `on`, the haul it came to nothing for (more taken on, it is worked out again on the same roll); with `where`, they are waiting. */
export interface Tip { visit: string; at: string; on?: number; where?: "out" | "in"; due?: number; until?: number; haul?: number }

/** What pirates could carry off: the dearest HAUL_TONS of the goods aboard, at base price. */
export function haulOf(g: GameState): number {
  let left = HAUL_TONS, worth = 0;
  const lots = g.ship.hold.flatMap((l) => (l.kind === "goods" ? [{ tons: l.tons, base: GOODS.find((x) => x.d66 === l.d66)?.base ?? 0 }] : [])).sort((a, b) => b.base - a.base);
  for (const l of lots) { const t = Math.min(left, l.tons); worth += t * l.base; left -= t; if (left <= 0) break; }
  return Math.round(worth);
}

/** The haul worth coming for on a ship of this strength (combat/ships.ts strengthOf), Cr. */
export const noticeFrom = (strength: number): number => Math.max(FROM, Math.round((FROM * Math.pow(strength / 100, FROM_POWER)) / 100_000) * 100_000);

/** How strong a group comes for a ship of this strength, for a haul so many times what is worth coming for: between a third and twice her own. */
export const tipWant = (ours: number, times: number): number => Math.min(2 * ours, Math.max(ours / 3, Math.pow(ours, PIRATE_POWER) * Math.pow(PIRATE, 1 - PIRATE_POWER) * Math.pow(Math.max(1, times), 0.25)));

/** At the main world's starport: its highport, or landed. */
const inPort = (l: Location): boolean => (l.mode === "docked" && l.body === "highport") || (l.mode === "landed" && l.body === "main" && !l.site);

/** This visit to the system, for the one roll it has. */
const visitOf = (g: GameState) => `${g.at}|${g.ship.arrivals?.[0]?.date ?? "start"}`;
/** Whether this visit's roll is done with: they came for us, or it came to nothing for as much as we have now. */
const settled = (g: GameState): boolean => { const t = g.ship.tip; return t?.visit === visitOf(g) && !t.where && haulOf(g) <= (t.on ?? Infinity); };

/** What word of us in port comes to now: the haul, what is worth coming for on a ship like ours, the odds, and whether it has got out. Null with too little aboard. */
export function noticed(g: GameState, crew: readonly CrewMember[], here: World, u: Universe): { haul: number; from: number; odds: number; out: boolean; warned: boolean } | null {
  const haul = haulOf(g);
  if (haul < FROM || !"AB".includes(here.uwp.charAt(0).toUpperCase())) return null;
  const from = noticeFrom(defenceOf(g, crew));
  if (haul < from) return null;
  const base = pirateDanger(u, here) && !corsairsLike(g) ? BASE_DM : 0, dm = Math.min(WORTH_DM, Math.floor(Math.log2(haul / from))) + base + (corsairsHate(g) ? 1 : 0);
  const d = dice(visitOf(g), "tip-off"), out = d.roll(2) + dm >= TARGET, warned = out && d.d6() <= 3;
  return { haul, from, odds: chance(dm, TARGET), out, warned };
}

const WORD = "Word in port: somebody has been asking what we have aboard and when we sail.";
/** In port, told that we have been asked about: what to say of it, while it holds. */
export const askedAbout = (g: GameState, crew: readonly CrewMember[], here: World, u: Universe): string | null =>
  !g.ship.trip && inPort(g.ship.loc) && !settled(g) && noticed(g, crew, here, u)?.warned ? `${WORD} Pirates may be waiting for ${cr(haulOf(g))} of cargo. With less of it aboard they may not bother, though what we bought here can't be sold back here.${navyEscortHere(g, u) ? " The Navy will give us an escort if we ask at its base here, and that may put them off too." : ""}` : null;

/** What to do now about word of us: `g`, the game changed (a warning heard, the roll made as we leave, a wait ended), and `fight` when they come. Null if there is nothing. */
export function tipStep(g: GameState, crew: readonly CrewMember[], u: Universe): { g: GameState; fight?: { want: number; seed: number; atH: number } } | null {
  const s = g.ship, tip = s.tip, visit = visitOf(g), set = (t: Tip | undefined): GameState => ({ ...g, ship: { ...s, tip: t } });
  if (s.jump || s.combat || s.event || s.court) return null;
  const hour = clockHours(now(g)), from = s.trip?.from ?? s.loc;
  if (!s.trip && isBerthed(s.loc)) {
    // Made port elsewhere: what they were told is stale. Back in the same port, those waiting outside try the next system.
    if (tip?.where && tip.at !== g.at) return { g: set(undefined) };
    if (tip?.where === "out") return { g: set({ ...tip, where: "in", due: undefined }) };
    if (s.askedAbout === visit || !askedAbout(g, crew, hereOf(u, g), u)) return null;
    return { g: withHud({ ...g, ship: { ...s, askedAbout: visit, log: logged(g, WORD) } }, [{ alert: WORD }]) };
  }
  // Leaving port: the roll, once a visit.
  if (s.trip && inPort(from) && !tip?.where && !settled(g)) {
    const n = noticed(g, crew, hereOf(u, g), u);
    if (!n?.out) return { g: set({ visit, at: g.at, on: haulOf(g) }) };
    const d = dice(visit, "tip-off", "where"), way = s.trip.to.mode === "clear" && d.d6() <= 3;
    return { g: set({ visit, at: g.at, haul: n.haul, until: hour + WAIT_DAYS * 24, ...(way ? { where: "out", due: hour + s.trip.hours * (0.15 + 0.12 * d.d6()) } : { where: "in" }) }) };
  }
  if (!tip?.where) return null;
  if (hour > (tip.until ?? 0) || (tip.where === "out" && g.at !== tip.at)) return { g: set({ visit: tip.visit, at: tip.at }) };
  if (tip.where === "in") {
    if (g.at === tip.at) return null;
    if (tip.due === undefined) return { g: set({ ...tip, due: hour + dice(tip.visit, g.at, "tip-due").d6() / 2 }) };
  }
  if (tip.due === undefined || hour < tip.due) return null;
  // They look her over first.
  const done = set({ visit: tip.visit, at: tip.at }), haul = haulOf(g), ours = defenceOf(g, crew), times = haul / noticeFrom(ours);
  if (haul < (tip.haul ?? 0) / 2) return { g: done };
  if (times < 0.75) return { g: { ...done, ship: { ...done.ship, log: logged(done, "A ship running without a transponder was waiting for us, saw what she was up against, and left.") } } };
  return { g: done, fight: { want: tipWant(ours, times), seed: hashByChar(`${tip.visit}|${tip.due}`) % 100_000, atH: tip.due } };
}
