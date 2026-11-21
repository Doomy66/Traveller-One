/**
 * GURPS Traveller: Far Trader's trade numbers, under the Mongoose rules: how
 * much trade flows between two worlds. The formulas are PyRoute's (MIT
 * licence, makhidkarun/traveller_pyroute, master: Star.py calculate_wtn and
 * Calculation/RouteCalculation.py get_btn), the same ones Traveller Map draws
 * its trade routes with.
 *
 * The Mongoose rules leave "referee modifiers" to freight and passenger
 * traffic open; the game fills them from the route's BTN, so busy routes have
 * more freight and quiet ones less.
 */
import type { World } from "../universe";

/** World Trade Number: population, raised by tech level, pulled towards what the starport can handle. */
export function wtnOf(w: World): number {
  const p = w.profile;
  let wtn = p.population;
  if (p.tech === 0) wtn -= 1;
  if (p.tech >= 5) wtn += 1;
  if (p.tech >= 9) wtn += 1;
  if (p.tech >= 15) wtn += 1;
  const div = (a: number, b: number) => Math.floor(a / b);
  switch (p.starport) {
    case "A": wtn = div(wtn * 3 + 13, 4); break;
    case "B": wtn = div(wtn * 3 + 11, 4); break;
    case "C": wtn = Math.min(div(wtn + 9, 2), div(wtn * 3 + 9, 4)); break;
    case "D": wtn = Math.min(div(wtn + 7, 2), div(wtn * 3 + 7, 4)); break;
    case "E": wtn = Math.min(div(wtn + 5, 2), div(wtn * 3 + 5, 4)); break;
    case "X": wtn = div(wtn - 5, 2); break;
  }
  return Math.max(0, wtn);
}

const codes = (w: World) => new Set(w.trade.map((t) => t.code));
/** PyRoute's extreme worlds, which need food (Ic is the book's IC; He and Oc aren't Mongoose codes, kept to match). */
const EXTREME = ["As", "De", "Fl", "IC", "Na", "Va", "Wa", "He", "Oc"];

/** PyRoute's AllyGen: no allegiance, and the non-aligned and client states, are nobody's allies, not even each other's. */
const NO_ONE = new Set(["--", "----", "??", "Xx"]);
const NON_ALIGNED = new Set(["Na", "Ns", "Va", "Cs", "Hc", "Kc", "NaHu", "NaHv", "NaDr", "NaVa", "NaAs", "NaXx", "NaXX", "NaSo", "NaZh",
  "VaEx", "CsCa", "CsHv", "CsIm", "CsMP", "CsVa", "CsZh", "CsRe", "CsMo", "CsRr", "CsTw", "Wild"]);
/** PyRoute's sameAligned groups, code for code (PyRoute/Allies/AllyGen.py): allegiances that are one another's allies. */
const SAME_ALIGNED: readonly ReadonlySet<string>[] = [
  ["Im", "ImAp", "ImDa", "ImDc", "ImDd", "ImDg", "ImDi", "ImDs", "ImDv", "ImLa", "ImLc", "ImLu", "ImSy", "ImVd", "I0", "I1", "I2", "I3", "I4", "I5"],
  ["As", "A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "TE", "Of", "If", "AsIf", "AsMw", "AsOf", "AsSc", "AsSF", "AsT0", "AsT1", "AsT2",
    "AsT3", "AsT4", "AsT5", "AsT6", "AsT7", "AsT8", "AsT9", "AsTA", "AsTv", "AsTz", "AsVc", "AsWc", "AsXX"],
  ["Cr", "CrRg"],
  ["Kr", "KrPr"],
  ["Hv", "HvFd", "H1", "H2", "H3", "H4", "H5", "H6", "H?", "Hf"],
  ["JP", "J-", "Jh", "Hl", "JuPr", "JAOz", "JAsi", "JCoK", "JHhk", "JLum", "JMen", "JPSt", "JRar", "JUkh", "JuHl", "JuRu", "JVug"],
  ["Ke", "KoEm"],
  ["K1"], ["K2"], ["K3"], ["K4"], ["KC"],
  ["Kk", "KkTw", "KO"],
  ["So", "SoCf", "SoBF", "SoCT", "SoFr", "SoHn", "SoKv", "SoNS", "SoQu", "SoRD", "SoRz", "SoWu"],
  ["Lp", "CoLp"],
  ["Vd", "VDeG"],
  ["Vo", "VOpA"],
  ["Vx", "VAsP"],
  ["V9", "VInL"],
  ["Zh", "ZhAx", "ZhCa", "ZhCh", "ZhCo", "ZhIa", "ZhIN", "ZhJp", "ZhMe", "ZhOb", "ZhSh", "ZhVQ"],
].map((g) => new Set(g));

/** Allies (PyRoute are_allies): the same allegiance, or both in one of its groups; never the non-aligned. */
function allied(a: string, b: string): boolean {
  if (!a || !b || NO_ONE.has(a) || NO_ONE.has(b) || NON_ALIGNED.has(a) || NON_ALIGNED.has(b)) return false;
  return a === b || SAME_ALIGNED.some((g) => g.has(a) && g.has(b));
}

/** The distance penalty: 1 parsec 0, 2 -1, 3-5 -2, 6-9 -3, 10-19 -4, 20-29 -5, ... */
function distanceMod(parsecs: number): number {
  const range = [1, 2, 5, 9, 19, 29, 59, 99, 199, 299];
  const i = range.findIndex((r) => parsecs <= r);
  return -(i < 0 ? range.length : i);
}

/** Bilateral Trade Number between two worlds, the given distance apart. */
export function btnOf(a: World, b: World, parsecs: number): number {
  const wa = wtnOf(a), wb = wtnOf(b);
  // PyRoute: -1 between those not allies, and a further -1 if either is in the Wilds.
  let btn = wa + wb + (allied(a.allegiance, b.allegiance) ? 0 : -1) + (a.allegiance === "Wild" || b.allegiance === "Wild" ? -1 : 0);
  const ca = codes(a), cb = codes(b);
  // Agricultural worlds feed those that need food (non-agricultural and hostile worlds).
  const needsAg = (c: Set<string>) => EXTREME.some((x) => c.has(x));
  if ((ca.has("Ag") && needsAg(cb)) || (cb.has("Ag") && needsAg(ca))) btn += 1;
  // Industrial worlds trade with non-industrial ones.
  if ((ca.has("In") && cb.has("NI")) || (cb.has("In") && ca.has("NI"))) btn += 1;
  btn += distanceMod(parsecs);
  return Math.min(btn, 2 * Math.min(wa, wb) + 1);
}

/** How Traveller Map's trade overlay would call a route of this BTN. */
export function routeLabel(btn: number): string {
  return btn >= 12 ? "major trade route" : btn === 11 ? "main trade route" : btn === 10 ? "intermediate route"
    : btn === 9 ? "feeder route" : btn === 8 ? "minor route" : "no regular trade";
}

/**
 * The referee's DM to freight traffic on a route, from its BTN: a minor route
 * (BTN 8) is as the book has it, busier ones up to +2, quiet ones down to -2.
 * Small: the book's own world DMs already favour big worlds.
 */
export function routeTrafficDM(btn: number): number {
  return Math.max(-2, Math.min(2, btn - 8));
}
