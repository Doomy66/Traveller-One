/** A world's detailed scan (Core p67): its settlements, and any hidden base. What the sensors make of a ship is in sensing.ts. */
import { sensorOperator } from "./traffic";
import { VERY_LONG_KM } from "./distance";
import type { CrewMember } from "./crew";
import { handOf, handDMs, nobody, type DM } from "./skills";
import { check, describeCheck, spanD } from "./rules";
import { type GameState } from "./game";
import { type World } from "./universe";
import { dayOf, addDays } from "./calendar";
import { readSettings } from "./settings";
import { SHIP } from "./ship";
import { moraleDM } from "./payroll";
import { hiddenBaseBody, BASE_EFFECT, scanAdds } from "./corsair";
import { ancientSite } from "./installations";
import { ruinBody, ruinFound, ruinKnown } from "./ruins";
import { placesOut } from "./sitejobs";
import { possessive } from "./text";
import type { Body } from "./bodies";
import { addTask, fastForwardTask, lastTask } from "./tasks";
import { logDate } from "./shiplog";
import { fastForwarding } from "./fastforward";

/**
 * A detailed sensor scan of a world (Core p67, Electronics (sensors): "Making a Detailed Sensor Scan", Routine (6+),
 * 1D x 10 minutes, INT or EDU), by the sensor operator, else whoever is best at Electronics (sensors). Its DMs are
 * the operator's, the sensor suite's (Core p181), the damaged-sensors quirk's, and the crew's morale. A success
 * shows the world's settlements on its map: where PlanetHex puts them and what they are called (house rule: the
 * book gives the check, not what it finds; the cities are what a world's surface shows of its people).
 *
 * It has to be within sight: the Sensor Target table (Core p160) shows nothing past Very Long range, so the ship
 * must be within 50,000 km of the world's surface; and it is made from orbit or further out, never closer (landed,
 * the ship sees only what is round it). What it found is good for 28 days (house rule): after that the
 * picture is old and the scan wants doing again.
 */
export const SCAN_TARGET = 6;
export const SCAN_RANGE_KM = VERY_LONG_KM;
export const SCAN_DAYS = 28;

export interface WorldScan { ok: boolean; effect: number; check: string; minutes: number; who: string }

/** Whoever is at our sensors, and the DMs every use of them has: theirs, the suite's (called `suite`), its damage, the crew's pay. */
export function atSensors(g: GameState, crew: readonly CrewMember[], stats: ("INT" | "EDU")[], suite = "sensors"): { who: string; dms: DM[] } {
  const op = sensorOperator(crew, stats), hand = op ? handOf(op, { skill: "Electronics", spec: "sensors", stats }) : nobody("Electronics");
  return { who: hand.name, dms: [...handDMs(hand), { label: suite, dm: SHIP.sensorDM },
    { label: "damaged sensors", dm: (g.ship.quirks ?? []).includes("sensors") ? -1 : 0 }, { label: "crew unpaid", dm: moraleDM(g) }] };
}

function worldScan(g: GameState, world: string, crew: readonly CrewMember[]): WorldScan {
  const { who, dms } = atSensors(g, crew, ["INT", "EDU"]);
  const c = check(`Detailed sensor scan of ${world} (${who})`, SCAN_TARGET, dms, "Detailed scans");
  return { ok: c.success, effect: c.effect, check: describeCheck(c), minutes: spanD(1) * 10, who };
}

/**
 * The last scan of a world: when, whether it succeeded, until when a success holds (28 days on), and whether it was
 * close enough to find a hidden corsair base (Effect 4+; undefined for a scan from before that was kept).
 */
export function lastScan(scans: readonly { seed: string; date: string; ok: boolean; deep?: boolean }[] | undefined, seed: string, today: string):
  { date: string; ok: boolean; until: string; holds: boolean; deep?: boolean } | null {
  const s = (scans ?? []).find((x) => x.seed === seed);
  if (!s) return null;
  const until = addDays(s.date, SCAN_DAYS);
  return { date: s.date, ok: s.ok, until, holds: s.ok && dayOf(today) <= dayOf(until), ...(s.deep !== undefined ? { deep: s.deep } : {}) };
}

/**
 * A scan just begun: the Fast-forward manoeuvres setting covers it too (the user's, 6 December 2026), on to its end at
 * once, unless the ship is under way or in jump, or something is fast-forwarding already.
 */
export function quickened(g: GameState): GameState {
  const k = lastTask(g), ff = fastForwarding(g);
  return readSettings().fastManoeuvres && k && !g.ship.trip && !g.ship.jump && !ff.busy ? fastForwardTask(g, k) : g;
}

/**
 * A Detailed Scan of a body of this system: rolled now, known when it is done. `pad`: where a hidden base's landing
 * field is on its map, if the map has placed it.
 */
export function scanBody(g: GameState, crew: readonly CrewMember[], here: World, b: Body, bodies: readonly Body[], pad?: readonly [number, number]): GameState {
  const seed = b.seed ?? "", s = worldScan(g, b.name, crew);
  // A hidden corsair base on it (corsair.ts): found on Effect 4+, and known for good.
  const hb = hiddenBaseBody(here, bodies), known = (g.ship.corsairs ?? []).some((c) => c.at === here.at);
  const found = s.ok && s.effect >= BASE_EFFECT && hb?.key === b.key && !known;
  // And ruins (ruins.ts), found the same way.
  const ruin = s.ok && s.effect >= BASE_EFFECT && !ruinKnown(g, here.at) && ruinBody(here, bodies)?.key === b.key ? ruinFound(g, here, b, g.date) : null;
  // Those a job is about are named as its own, whether there would be any there without it or not.
  const theirs = s.ok && s.effect >= BASE_EFFECT ? placesOut(g, b.key).find((q) => q.p && q.site.place === "ruins") : undefined;
  const ruins = theirs ? `${theirs.site.name} of ${possessive(theirs.p!.who)} job` : ruin ? "ruins that nobody has looked into" : "";
  const none = s.ok && s.effect >= BASE_EFFECT && !ruin && !theirs && !ruinKnown(g, here.at);
  // The charts' site of the Ancients is said not to be here, or to be past reaching, so nobody goes on looking on this one.
  const noRuins = !none ? "" : (g.ship.rumours ?? []).some((r) => r.kind === "ruins" && r.seed === seed) ? " There are no ruins on it: the rumour was false."
    : !ancientSite(here) ? "" : ruinBody(here, bodies) ? " The charts have a site of the Ancients in this system, and it isn't on this body." : " The charts have a site of the Ancients in this system, but it is nowhere a ship may land.";
  // How many of the system's bodies are scanned and how many are left, after every scan; the last one said so,
  // with the bridge's ping (the user's, 6 December 2026). Every body the Sensors can scan, by the scans that
  // succeeded, those still under way too; and a rumoured base ruled out, if every world and moon was scanned
  // closely enough.
  const queued = (g.ship.busy?.tasks ?? []).filter((k) => k.scan?.ok).map((k) => ({ seed: k.scan!.seed, ok: true, deep: !!k.scan!.deep }));
  const rumoured = !known && !found && (g.ship.rumours ?? []).some((r) => r.kind === "base" && r.about === here.at);
  const sc = scanAdds(bodies, [...(g.ship.scans ?? []), ...queued], { seed, ok: s.ok, deep: s.ok && s.effect >= BASE_EFFECT }, hb, rumoured), left = sc.total - sc.done;
  // Nothing is left to look for once the base is found (the corners run, 18 December 2026: "2 left" in the line that found it).
  const all = found ? "" : (sc.finished ? ` ${allScannedLine(here.name)}`
    : !sc.total ? "" : sc.scanned > sc.done ? ` ${sc.scanned} of ${sc.total} bodies in the ${here.name} system scanned, ${sc.done} closely enough to rule out a hidden base.`
    : left ? ` ${sc.done} of ${sc.total} bodies in the ${here.name} system scanned, ${left} left.` : ` All ${sc.total} bodies in the ${here.name} system scanned.`)
    + (sc.ruledOut ? " No sign of the rumoured corsair base: the rumour was false." : "");
  // Too rough to show a hidden base (under Effect 4), said so whether there is one or not (the user's, 6 December
  // 2026), unless an earlier scan was close enough. A failed scan again leaves the one before it standing.
  const before = (g.ship.scans ?? []).find((x) => x.seed === seed), stands = !s.ok && !!before && lastScan(g.ship.scans, seed, g.date)?.holds;
  const rough = s.ok && s.effect < BASE_EFFECT && !found && !baseSearched(before) ? ", but too rough a scan to show a hidden corsair base, or ruins (that needs Effect 4+)" : "";
  const line = `${s.check}: ${s.ok ? `what is on it shows on the Planet map${found ? ", and a hidden corsair base" : ""}${ruins ? `, and ${ruins}` : ""}${found || ruins ? "" : rough}` : stands ? `nothing more to be made of it: the scan of ${before!.date} stands` : "nothing to be made of it"}.${noRuins}${all}`;
  const base = found ? { base: { at: here.at, body: b.key, seed, name: b.name, date: g.date, ...(pad ? { x: pad[0], y: pad[1] } : {}) } } : {};
  return quickened(addTask(g, { kind: "scan", label: `Scanning ${b.name}`, hours: s.minutes / 60, scan: { seed, ok: s.ok, deep: s.ok && s.effect >= BASE_EFFECT, ...base, ...(ruin ? { ruin } : {}) }, onTheWay: true, hud: true, ...(sc.finished || (s.ok && (found || ruin)) ? { alert: true as const } : {}), log: `${logDate(g)} ${line}` }));
}

/**
 * Whether a kept scan searched its world well enough for a hidden base (corsair.ts BASE_EFFECT): `deep`, or for a scan
 * from before that was kept, a success.
 */
export const baseSearched = (s?: { ok: boolean; deep?: boolean }): boolean => !!s && (s.deep ?? s.ok);

/**
 * Said when a scan leaves every body in the system scanned (the user's, 6 December 2026): added to that scan's log and
 * HUD line, and the bridge pings for it.
 */
export const allScannedLine = (system: string) => `Every body in the ${system} system has now been scanned.`;
