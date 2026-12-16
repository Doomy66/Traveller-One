/**
 * What the sensors make of a ship (Core Rulebook p160, Sensor Target and Sensor Detail; High Guard's sensor suites).
 *
 * Every ship sees with visual, thermal and EM sensors and has radar and lidar (High Guard: even Basic sensors carry
 * lidar and radar); Improved and Advanced suites add a densitometer, and Advanced a neural activity scanner. Radar and
 * lidar are used actively, except while the ship runs dark, when they only listen (house rule: active use would give
 * her away, Core p160). At each range band each kind of sensor gives Full, Limited, Minimal or no detail (Sensor
 * Target); the best of them is what the sensors show of her.
 *
 * What each level shows (Sensor Detail), as the game reads it (house rule: the book describes the picture, the game
 * turns it into what a captain wants to know):
 * - Minimal (a basic outline; hot or cold overall; whether anything is working): her size, and whether her drive is lit.
 * - Limited (shape and structure; hot and cold spots; powerful EM sources): her tonnage, near enough, her drive's
 *   thrust, and whether she carries powered weapons.
 * - Full (fine details; individual heat sources; individual systems): her class, exact tonnage, and her weapons.
 * - A densitometer at Limited or better (internal structure) shows how full her hold is; a neural activity scanner,
 *   how many are aboard (at Minimal only that someone is).
 *
 * Who she is (her name) still takes her transponder, a hail, or the identification check (traffic.ts identified).
 */
import { type Contact, sensorOperator } from "./traffic";
import { type RangeBand, VERY_LONG_KM } from "./distance";
import { contactShip } from "./combat/targets";
import type { CrewMember } from "./crew";
import { handOf, handDMs, nobody } from "./skills";
import { check, describeCheck, spanD } from "./rules";
import { type GameState } from "./game";
import { type World } from "./universe";
import { dayOf, addDays } from "./calendar";
import { readSettings } from "./settings";
import { SHIP } from "./ship";
import { moraleDM } from "./payroll";
import { hiddenBaseBody, BASE_EFFECT, scanAdds } from "./corsair";
import type { Body } from "./bodies";
import { mulberry32, hashByChar } from "./seeded";
import { fastForwardTo, addTask } from "./tasks";
import { logDate } from "./shiplog";
import { fastForwarding } from "./fastforward";

export type Detail = "None" | "Minimal" | "Limited" | "Full";
export type SensorKind = "visual" | "thermal" | "em" | "active" | "passive" | "nas" | "densitometer";

export const SENSOR_NAME: Readonly<Record<SensorKind, string>> = {
  visual: "visual sensors", thermal: "thermal sensors", em: "EM sensors", active: "active radar and lidar", passive: "passive radar and lidar",
  nas: "neural activity scanner", densitometer: "densitometer",
};

/** Core p160, Sensor Target: the detail each kind of sensor gives at each range band. */
const TARGET: Readonly<Record<RangeBand, Readonly<Record<SensorKind, Detail>>>> = {
  Adjacent: { visual: "Full", thermal: "Full", em: "Full", active: "Full", passive: "Limited", nas: "Full", densitometer: "Full" },
  Close: { visual: "Full", thermal: "Full", em: "Full", active: "Full", passive: "Limited", nas: "Limited", densitometer: "Full" },
  Short: { visual: "Limited", thermal: "Full", em: "Limited", active: "Full", passive: "Minimal", nas: "Minimal", densitometer: "Limited" },
  Medium: { visual: "Limited", thermal: "Limited", em: "Limited", active: "Limited", passive: "Minimal", nas: "None", densitometer: "Minimal" },
  Long: { visual: "Minimal", thermal: "Limited", em: "Minimal", active: "Limited", passive: "None", nas: "None", densitometer: "None" },
  "Very Long": { visual: "Minimal", thermal: "Minimal", em: "Minimal", active: "Minimal", passive: "None", nas: "None", densitometer: "None" },
  Distant: { visual: "None", thermal: "Minimal", em: "None", active: "Minimal", passive: "None", nas: "None", densitometer: "None" },
};
const RANK: Readonly<Record<Detail, number>> = { None: 0, Minimal: 1, Limited: 2, Full: 3 };

/** The kinds of sensor the ship has, by her suite (`grade`: basic to advanced), radar and lidar passive while running dark. */
export function sensorKinds(grade: string, dark: boolean): SensorKind[] {
  return ["visual", "thermal", "em", dark ? "passive" : "active",
    ...(grade === "improved" || grade === "advanced" ? ["densitometer" as const] : []), ...(grade === "advanced" ? ["nas" as const] : [])];
}

/** The detail one kind of sensor gives at a range band. */
export const detailOf = (kind: SensorKind, band: RangeBand): Detail => TARGET[band][kind];

/** What the sensors show of a ship at a range band: the best detail, which sensor gives it, and what can be told. */
export interface Scan { level: Detail; by: SensorKind | null; lines: { label: string; text: string }[] }

const sizeOf = (tons: number) => (tons < 100 ? "small craft" : tons < 400 ? "a small ship" : tons < 2_000 ? "a middling ship" : "a big ship");

/** The ship behind a contact, as a fight with her would find her (combat/game.ts startAttack rolls her the same way). */
function shipBehind(c: Contact) {
  return contactShip(c, mulberry32(hashByChar(c.id))).ship;
}

export function scanOf(c: Contact, band: RangeBand, kinds: readonly SensorKind[]): Scan {
  let level: Detail = "None", by: SensorKind | null = null;
  for (const k of kinds) { const d = detailOf(k, band); if (RANK[d] > RANK[level]) { level = d; by = k; } }
  const lines: Scan["lines"] = [];
  if (level === "None") return { level, by, lines };
  const sh = shipBehind(c);
  const guns = sh.mounts.filter((m) => m.groups.some((g) => !g.sand && !g.repulsor));
  if (level === "Minimal") {
    lines.push({ label: "Size", text: sizeOf(c.tons) });
    lines.push({ label: "Drive", text: c.thrust ? "lit" : "cold" });
  } else {
    lines.push({ label: "Tonnage", text: level === "Full" ? `${c.tons.toLocaleString()} t` : `about ${(Math.round(c.tons / 100) * 100 || c.tons).toLocaleString()} t` });
    lines.push({ label: "Drive", text: c.thrust ? `lit, ${c.thrust} G` : "cold" });
    if (level === "Full") {
      // A ship running dark is listed as Unknown: close enough for Full detail, her design shows.
      lines.push({ label: "Class", text: c.kind === "Unknown" ? sh.type : c.kind });
      lines.push({ label: "Weapons", text: guns.length ? guns.map((m) => `${m.label}: ${m.groups.filter((g) => !g.sand).map((g) => g.label).join(", ")}`).join("; ") : "none" });
    } else lines.push({ label: "Weapons", text: guns.length ? "powered weapons aboard" : "no powered weapons seen" });
  }
  // A densitometer sees inside her: how full her hold is (internal structure, Limited or better).
  if (kinds.includes("densitometer") && RANK[detailOf("densitometer", band)] >= RANK.Limited && sh.hold > 0) {
    const carried = (sh.cargo ?? []).reduce((t, x) => t + x.tons, 0);
    lines.push({ label: "Hold", text: `${sh.hold.toLocaleString()} t, ${carried ? `about ${Math.round((carried / sh.hold) * 10) * 10}% full` : "empty"}` });
  }
  // A neural activity scanner: who is aboard (Full: each mind; Limited: how busy; Minimal: whether anyone is).
  if (kinds.includes("nas")) {
    const d = detailOf("nas", band), n = sh.crew.aboard;
    if (d === "Full") lines.push({ label: "Aboard", text: `${n} people` });
    else if (d === "Limited") lines.push({ label: "Aboard", text: n > 12 ? "a large crew" : n > 5 ? "a crew of several" : "a few people" });
    else if (d === "Minimal") lines.push({ label: "Aboard", text: n ? "people aboard" : "nobody" });
  }
  return { level, by, lines };
}

/* A world's detailed scan ------------------------------------------------------------------------------------------ */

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

export function worldScan(world: string, crew: readonly CrewMember[], sensorDM: number, damaged: boolean, crewDM: number): WorldScan {
  const op = sensorOperator(crew);
  const hand = op ? handOf(op, { skill: "Electronics", spec: "sensors", stats: ["INT", "EDU"] }) : nobody("Electronics");
  const c = check(`Detailed sensor scan of ${world} (${hand.name})`, SCAN_TARGET, [
    ...handDMs(hand),
    { label: "sensors", dm: sensorDM },
    { label: "damaged sensors", dm: damaged ? -1 : 0 },
    { label: "crew unpaid", dm: crewDM },
  ]);
  return { ok: c.success, effect: c.effect, check: describeCheck(c), minutes: spanD(1) * 10, who: hand.name };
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
  const k = g.ship.busy?.tasks[g.ship.busy.tasks.length - 1], ff = fastForwarding(g);
  return readSettings().fastManoeuvres && k && !g.ship.trip && !g.ship.jump && !ff.busy ? fastForwardTo(g, k.startH + k.hours) : g;
}

/**
 * A Detailed Scan of a body of this system: rolled now, known when it is done. `pad`: where a hidden base's landing
 * field is on its map, if the map has placed it.
 */
export function scanBody(g: GameState, crew: readonly CrewMember[], here: World, b: Body, bodies: readonly Body[], pad?: readonly [number, number]): GameState {
  const seed = b.seed ?? "", s = worldScan(b.name, crew, SHIP.sensorDM, (g.ship.quirks ?? []).includes("sensors"), moraleDM(g));
  // A hidden corsair base on it (corsair.ts): found on Effect 4+, and known for good.
  const hb = hiddenBaseBody(here, bodies), known = (g.ship.corsairs ?? []).some((c) => c.at === here.at);
  const found = s.ok && s.effect >= BASE_EFFECT && hb?.key === b.key && !known;
  // How many of the system's bodies are scanned and how many are left, after every scan; the last one said so,
  // with the bridge's ping (the user's, 6 December 2026). Every body the Sensors can scan, by the scans that
  // succeeded, those still under way too; and a rumoured base ruled out, if every world and moon was scanned
  // closely enough.
  const queued = (g.ship.busy?.tasks ?? []).filter((k) => k.scan?.ok).map((k) => ({ seed: k.scan!.seed, ok: true, deep: !!k.scan!.deep }));
  const rumoured = !known && !found && (g.ship.rumours ?? []).some((r) => r.kind === "base" && r.about === here.at);
  const sc = scanAdds(bodies, [...(g.ship.scans ?? []), ...queued], { seed, ok: s.ok, deep: s.ok && s.effect >= BASE_EFFECT }, hb, rumoured), left = sc.total - sc.done;
  const all = (sc.finished ? ` ${allScannedLine(here.name)}`
    : !sc.total ? "" : sc.scanned > sc.done ? ` ${sc.scanned} of ${sc.total} bodies in the ${here.name} system scanned, ${sc.done} closely enough to rule out a hidden base.`
    : left ? ` ${sc.done} of ${sc.total} bodies in the ${here.name} system scanned, ${left} left.` : ` All ${sc.total} bodies in the ${here.name} system scanned.`)
    + (sc.ruledOut ? " No sign of the rumoured corsair base: the rumour was false." : "");
  // Too rough to show a hidden base (under Effect 4), said so whether there is one or not (the user's, 6 December
  // 2026), unless an earlier scan was close enough. A failed scan again leaves the one before it standing.
  const before = (g.ship.scans ?? []).find((x) => x.seed === seed), stands = !s.ok && !!before && lastScan(g.ship.scans, seed, g.date)?.holds;
  const rough = s.ok && s.effect < BASE_EFFECT && !found && !baseSearched(before) ? ", but too rough a scan to show a hidden corsair base (that needs Effect 4+)" : "";
  const line = `${s.check}: ${s.ok ? `its settlements are on the Planet map${found ? ", and a hidden corsair base" : rough}` : stands ? `nothing more to be made of it: the scan of ${before!.date} stands` : "nothing to be made of it"}.${all}`;
  const base = found ? { base: { at: here.at, body: b.key, seed, name: b.name, date: g.date, ...(pad ? { x: pad[0], y: pad[1] } : {}) } } : {};
  return quickened(addTask(g, { kind: "scan", label: `Scanning ${b.name}`, hours: s.minutes / 60, scan: { seed, ok: s.ok, deep: s.ok && s.effect >= BASE_EFFECT, ...base }, onTheWay: true, hud: true, ...(sc.finished || (s.ok && found) ? { alert: true as const } : {}), log: `${logDate(g)} ${line}` }));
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
