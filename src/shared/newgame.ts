/**
 * Starting: a new game's first state, and a saved one taken up again on the charts loaded now.
 */
import { type Universe, type World, inHomeSector, remarksOf, systemOfWorld } from "./universe";
import type { GameState } from "./game";
import { readGame, writeGame, freshShip } from "./store";
import { starportOf } from "./starport";
import { basesAt, bodiesFor } from "./bases";
import type { Location } from "./travel";
import { addDays, PERIOD_DAYS, dayOf } from "./calendar";
import { broughtUpToDate } from "./oldsaves";
import { parseSectorHex, hexDistance } from "@planethex/location";
import { bodyByKey } from "./bodies";
import { loggedOn, logDate } from "./shiplog";
import { withHud } from "./hudlines";

/**
 * A sector the saved game needs and the galaxy hasn't got (where the ship is, where her jump comes out, where her plot
 * goes): its abbreviation, or null. Its fetch failed (offline, or travellermap.com down), so the game waits: started,
 * startState's rechart would put her round some other world and save it.
 */
export function sectorMissing(u: Universe, text: string | null): string | null {
  if (!u.galaxy || !text) return null;
  let g: GameState;
  try { g = JSON.parse(text) as GameState; } catch { return null; }
  for (const k of [g.at, g.ship?.jump?.arrival.at, g.ship?.plot?.to]) {
    const m = typeof k === "string" ? /^(\S+) \d{4}$/.exec(k) : null;
    if (m && !u.galaxy.sectors.some((s) => s.abbr === m[1])) return m[1]!;
  }
  return null;
}

/**
 * The saved state, or a new game at the sector's most populous Rich capital with a class A port (a subsector, domain
 * or sector capital by its published remarks: Cp, Cx, Cs; Rich by its remarks or its trade codes): Regina, in the
 * Spinward Marches. Without one, its most populous class A port; else its most populous world. Population is the
 * profile's digit, then the PBG's multiplier.
 */
export function startState(u: Universe): GameState {
  const read = readGame();
  // Somewhere no longer on the charts (a sector replaced, or put back): in orbit round the nearest world, never a new game.
  const recharted = read ? rechart(u, read) : null;
  if (recharted) writeGame(recharted);
  const saved = recharted ?? read;
  if (saved && u.byHex.has(saved.at)) {
    // Docked at a highport the world turns out not to have (they were rolled afresh, 20 November 2026): down at its port.
    // Docked at a naval or scout base (bases.ts) is not the highport, and stays; at a base the world turns out not to
    // have (its sector fetched again with the published base letters), in orbit round the world instead.
    const w = u.byHex.get(saved.at)!;
    const high = starportOf(w.uwp, w.seed).highport, bases = new Set(basesAt(w).map((b) => b.kind as string));
    if (!high || saved.ship.loc.mode === "docked" || saved.ship.trip?.to.mode === "docked") {
      const off = (l: Location): Location => l.mode !== "docked" ? l
        : l.body === "naval" || l.body === "scout" ? (bases.has(l.body) ? l : { mode: "orbit", body: "main" })
        : high ? l : { mode: "landed", body: "main" };
      const ship = { ...saved.ship, loc: off(saved.ship.loc), ...(saved.ship.trip ? { trip: { ...saved.ship.trip, to: off(saved.ship.trip.to) } } : {}) };
      if (ship.loc !== saved.ship.loc || ship.trip?.to !== saved.ship.trip?.to) { const g = { ...saved, ship }; writeGame(g); return g; }
    }
    return saved;
  }
  const start = defaultStart(u);
  return beginGame({ at: start.at, date: u.date, loc: startLoc(start), credits: freshShip().credits });
}

/** Where a new game starts unless the player picks somewhere else: the home sector's richest capital with a class A port. */
export function defaultStart(u: Universe): World {
  const people = (w: World) => w.profile.population * 10 + w.pbg.multiplier;
  const most = (ws: readonly World[]) => ws.reduce<World | undefined>((a, w) => (!a || people(w) > people(a) ? w : a), undefined);
  // In the whole galaxy, in the home sector (the one picked).
  const home = u.worlds.filter((w) => inHomeSector(u, w));
  const portA = home.filter((w) => w.profile.starport === "A");
  const richCapital = (w: World) => {
    const r = remarksOf(u, w);
    return r.some((x) => x === "Cp" || x === "Cx" || x === "Cs") && (r.includes("Ri") || w.trade.some((t) => t.code === "Ri"));
  };
  return most(portA.filter(richCapital)) ?? most(portA) ?? most(home)!;
}

/** A new game starts docked at the highport where there is one, else in orbit round the main world. */
export const startLoc = (w: World): Location =>
  starportOf(w.uwp, w.seed).highport ? { mode: "docked", body: "highport" } : { mode: "orbit", body: "main" };

/**
 * A new game, as the new-game setup chose it (terminal/newgame.ts newGameSetup; the user's, 28 November 2026): where and when,
 * where in the system, and the money in the account. The crew are rolled afresh (a new crew seed), and the ship is
 * whatever ship.ts has been told (`fuel`: her tanks, full, when she isn't the one the page was built with). Written, and returned.
 */
export function beginGame(o: { at: string; date: string; loc: Location; credits: number; fuel?: number }): GameState {
  // The crew are paid four weeks after the game begins, and every four weeks after.
  const fresh = { ...freshShip(o.loc, o.fuel), credits: o.credits };
  // The account's record starts with the game, so Admin's graph covers all of it.
  const state = { at: o.at, date: o.date, hour: 0, ship: { ...fresh, payDue: addDays(o.date, PERIOD_DAYS), mortgageDue: addDays(o.date, PERIOD_DAYS), maintDue: addDays(o.date, PERIOD_DAYS), lastOverhaul: o.date,
    ledger: [{ h: dayOf(o.date) * 24, date: o.date, hour: 0, credits: fresh.credits }] } };
  const begun = broughtUpToDate(state) ?? state;
  writeGame(begun);
  return begun;
}

/**
 * The ship somewhere the charts no longer have (a sector replaced by a PlanetHex file of the player's own,
 * universe.ts replaceSector, or travellermap.com's put back): in orbit round the nearest world, the user's rule of 25
 * November 2026. Her world gone, the nearest to her hex by jump distance; only the place in her system gone (the
 * hex has another system now), her own world. A jump under way whose destination has gone comes out at the nearest
 * world to it; a plot to somewhere gone is dropped. Logged, and on the HUD. Null if everything is where it was.
 */
function rechart(u: Universe, g: GameState): GameState | null {
  const hexOf = (key: string) => {
    const m = /^(\S+) (\d{4})$/.exec(key), local = parseSectorHex(m ? m[2]! : key);
    if (!local || !m) return local;
    const gs = u.galaxy?.sectors.find((s) => s.abbr === m[1]);
    return gs ? { col: local.col + gs.dx, row: local.row + gs.dy } : null;
  };
  const nearest = (key: string): World | undefined => {
    const h = hexOf(key);
    if (!h) return u.worlds.find((w) => inHomeSector(u, w)) ?? u.worlds[0];
    return u.worlds.reduce<World | undefined>((a, w) => (!a || hexDistance(h, w.hex) < hexDistance(h, a.hex) ? w : a), undefined);
  };
  const lines: string[] = [];
  let at = g.at, ship = g.ship;
  const orbit: Location = { mode: "orbit", body: "main" };
  if (!u.byHex.has(at)) {
    const w = nearest(at);
    if (!w) return null;
    lines.push(`The charts have changed: ${at} isn't on them now. The ship is in orbit round ${w.name}, the nearest world.`);
    at = w.at;
    const { trip: _t, ...rest } = ship;
    ship = { ...rest, loc: orbit };
  } else if (!ship.jump) {
    const w = u.byHex.get(at)!, { system, names } = systemOfWorld(u, w, g.date, g.hour), bodies = bodiesFor(system, names, w);
    // Docked is seen to below, as before: a highport gone puts her down at the port, a base gone in orbit.
    const there = (l: Location) => l.mode === "docked" || !!bodyByKey(bodies, l.body);
    const t = ship.trip;
    if (!there(ship.loc) || (t && (!there(t.to) || !there(t.from)))) {
      lines.push(`The charts have changed: where the ship was at ${w.name} isn't on them now. She is in orbit round ${w.name}.`);
      const { trip: _t, ...rest } = ship;
      ship = { ...rest, loc: orbit };
    }
  }
  const j = ship.jump;
  if (j && !u.byHex.has(j.arrival.at)) {
    const w = nearest(j.arrival.at);
    if (w) {
      lines.push(`The charts have changed: ${j.arrival.at}, where the jump was going, isn't on them now. She comes out at ${w.name}, the nearest world.`);
      ship = { ...ship, jump: { ...j, arrival: { ...j.arrival, at: w.at, loc: { mode: "clear", body: "main" } } } };
    }
  }
  if (ship.plot && !u.byHex.has(ship.plot.to)) {
    const { plot: _p, ...rest } = ship;
    ship = rest;
  }
  if (at === g.at && ship === g.ship) return null;
  const log = loggedOn({ ...g, ship }, logDate(g), ...lines);
  return withHud({ ...g, at, ship: { ...ship, log } }, lines);
}
