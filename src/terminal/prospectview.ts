/**
 * Prospecting on the terminal (prospect.ts): on Sensors' Belt tab, the belt's field, prospecting for a new one, the
 * field's scan, its sites to travel to, and the site the ship is holding at, with its mining; on Piloting, the fields
 * and sites on the map, to travel to.
 */
import { portOf, type Body } from "../shared/bodies";
import type { CrewMember } from "../shared/crew";
import { clockHours, now, type GameState } from "../shared/game";
import { hoursText } from "../shared/rules";
import { SHIP } from "../shared/ship";
import { readShipChoice } from "../shared/ship";
import { mountGunners, playerShip } from "../shared/combat/ships";
import { hullLost } from "../shared/upkeep";
import { runningSoftware } from "../shared/software";
import { moraleDM } from "../shared/payroll";
import { pilotDMs } from "../shared/piloting";
import { AU_KM } from "@planethex/gen/jump";
import type { DM } from "../shared/skills";
import {
  beltScanOf, scanHolds, prospectsWord, siteLeft, siteHere, mineBlock, prospectsText, siteDM, siteEffect, chainText, miningLabel,
  scanDMs, mineDMs, drillHands, prospectDMs, fieldOf, fieldPlace, fieldScan, BELT_REACH_KM, BELT_SCAN_TARGET, FIELD_TARGET, DRONE_TARGET, DRILL_TARGET, CLOSE_TARGET, DRONE_PRICE, PACES,
  type Kit, type BeltScan, type Site, type FieldNow, type Pace,
} from "../shared/prospect";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const sign = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}`;
const DIFFICULTY: Record<number, string> = { 4: "Easy (4+)", 6: "Routine (6+)", 8: "Average (8+)", 10: "Difficult (10+)" };

/**
 * A check as the screens show it (the user's, 7 December 2026: the skill and DMs, but nothing that doesn't apply):
 * how hard, who makes it, the skill always, the other DMs only when not 0, and the total.
 */
export function checkText(target: number, who: string, dms: readonly DM[]): string {
  const shown = dms.filter((d, i) => i === 0 || d.dm !== 0), total = dms.reduce((t, d) => t + d.dm, 0);
  return `${DIFFICULTY[target] ?? `${target}+`}, ${who}: ${shown.map((d) => `${d.label} ${sign(d.dm)}`).join(", ")} = DM${sign(total)}`;
}

const t1 = (t: number) => (Math.round(t * 10) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });

/** The ship's prospecting kit as she is now: sensors, drones (less those lost), laser drills (and whether each works). */
export function kitOf(g: GameState, crew: readonly CrewMember[]): Kit {
  const choice = readShipChoice();
  const sh = playerShip(choice.design, choice.name, crew, { hullLost: hullLost(g), faults: g.ship.faults ?? [], software: runningSoftware(g) });
  const faults = (g.ship.faults ?? []).filter((f) => f.kind === "weapon"), gunners = mountGunners(crew);
  return {
    sensorDM: SHIP.sensorDM,
    densitometer: SHIP.sensors === "improved" || SHIP.sensors === "advanced",
    suite: SHIP.mineralSuite,
    damagedSensors: (g.ship.quirks ?? []).includes("sensors"),
    droneSets: SHIP.miningDrones,
    dronesLost: Math.min(g.ship.dronesLost ?? 0, SHIP.miningDrones * 5),
    drills: sh.mounts.map((m, i) => ({ m, i })).filter(({ m }) => m.groups.some((x) => x.kind === "laserDrill")).map(({ m, i }) => ({
      mount: m.label,
      ...(gunners[i] ? { gunner: gunners[i]!.name } : {}),
      count: m.groups.filter((x) => x.kind === "laserDrill").reduce((t, x) => t + x.count, 0),
      faulty: m.state !== "ok" || faults.some((f) => f.mount === m.label),
    })),
  };
}

/** What the kit amounts to, in a line. */
export function kitText(k: Kit): string {
  const drones = k.droneSets * 5 - k.dronesLost;
  return [
    k.droneSets ? `${drones} of ${k.droneSets * 5} mining drones${k.dronesLost ? ` (${k.dronesLost} lost)` : ""}` : "",
    ...k.drills.map((d) => `${d.count > 1 ? `${d.count} laser drills` : "a laser drill"} in the ${d.mount.toLowerCase()}${d.faulty ? " (damaged)" : ""}`),
  ].filter(Boolean).join(", ") || "no mining drones or laser drill";
}

/** Where a site is now, AU: its field's place (`arc` round the ring from the belt's) and the site's offset from it. */
export const sitePlace = (belt: Body, s: Site, arc = 0) => { const f = fieldPlace(belt, arc); return { x: f.x + s.rel.x, y: f.y + s.rel.y }; };

/** Each belt's field now, for the Piloting map: a hollow square, named; `here`, the ship is at it. */
export function fieldsOnMap(g: GameState, bodies: readonly Body[], shipAt: { x: number; y: number } | null): { x: number; y: number; label: string; here: boolean; belt: string }[] {
  return bodies.filter((b) => b.kind === "belt").map((b) => {
    const f = fieldOf(g, b), p = fieldPlace(b, f.arc);
    return { ...p, label: f.name, belt: b.key, here: !!shipAt && Math.hypot(shipAt.x - p.x, shipAt.y - p.y) * AU_KM < 10_000 };
  });
}

/** The sites of this system's belts whose scans hold, for the Piloting map. */
export function sitesOnMap(g: GameState, bodies: readonly Body[]): { x: number; y: number; label: string; here: boolean }[] {
  const out: { x: number; y: number; label: string; here: boolean }[] = [];
  for (const scan of g.ship.belts ?? []) {
    if (scan.at !== g.at || !scanHolds(scan, g.date)) continue;
    const belt = bodies.find((b) => b.key === scan.body);
    if (!belt) continue;
    for (const s of scan.sites) {
      const p = sitePlace(belt, s, scan.arc);
      out.push({ ...p, label: `${s.name}${siteLeft(s) <= 0 ? " (mined out)" : ""}`, here: !g.ship.trip && g.ship.loc.rock === s.id });
    }
  }
  return out;
}

/** What is known of a site, in a few words: tonnage and traces where known, how much is mined. */
export function siteText(s: Site): string {
  return [
    s.seenTons ? (siteLeft(s) > 0 ? `${t1(siteLeft(s))} of ${s.tons} t left` : "mined out") : s.mined > 0 ? `${t1(s.mined)} t mined, size unknown` : "size unknown",
    s.seenRadio ? (s.radio ? "radioactive traces" : "no radioactive traces") : "traces unknown",
  ].join(", ");
}

/** Why a field can't be scanned for sites now, or null: `km`, how far the ship is from it. */
export function beltScanBlock(g: GameState, km: number, field: FieldNow, scanned: BeltScan | undefined): string | null {
  if (g.ship.jump) return "In Jump Space";
  if (g.ship.trip) return "Under way";
  if (scanned?.ok) return `${field.name} has been scanned: prospect for a new field for more sites`;
  if (g.ship.loc.mode === "docked" || g.ship.loc.mode === "landed") return "Out in space";
  if (km > BELT_REACH_KM) return `Too far: it is scanned within ${(BELT_REACH_KM / 1_000_000).toLocaleString()} million km of ${field.name} (travel to it)`;
  if ((g.ship.busy?.tasks ?? []).some((t) => t.prospect?.kind === "scan")) return "Scanning…";
  return null;
}

/** The field's scan on Sensors' right panel, at the console: the button, and a word on what it does. `km`: from the field. */
export function beltConsoleHtml(g: GameState, belt: Body, kit: Kit, km: number, crew: readonly CrewMember[], op?: CrewMember): string {
  const field = fieldOf(g, belt), scanned = fieldScan(g, belt, field), why = beltScanBlock(g, km, field, scanned);
  const suite = kit.suite && kit.densitometer, c = scanDMs(crew, kit, moraleDM(g), op, field.effect);
  return `<h3>Scan ${esc(field.name)} for sites</h3>
    <button type="button" class="act" id="belt-scan" ${why ? `disabled title="${esc(why)}"` : ""}>${scanned ? "Scan again for sites" : "Scan for sites"} · 1D hours</button>
    <p class="m">${esc(checkText(BELT_SCAN_TARGET, c.who, c.dms))}.</p>
    <p class="note">${why ? `${esc(why)}. ` : ""}It finds 1D+1 sites round the field, listed on the left (one more at Effect 4+, bigger and likelier to hold radioactive traces the higher the Effect), and its Effect gives the DM for every day's mining at them. A field is scanned once: a failure can be tried again, but once it has found its sites, more come only from a new field. The sites last until they are mined out, or a new field is found.${suite ? " The mineral detection suite shows what each holds." : ""}</p>`;
}

/**
 * Prospecting for a new field, in the Belt tab's lower strip (the user's, 10 December 2026: under the sites it was
 * scrolled out of sight, and the strip was empty): who, the check, and the three paces.
 */
export function prospectHtml(g: GameState, belt: Body, crew: readonly CrewMember[]): string {
  // Office work (the user's, 10 December 2026): it goes on in the background, holding nothing; one search at a time.
  const going = (g.ship.background ?? []).find((t) => t.prospect?.kind === "field");
  const why = going ? "Prospecting already" : g.ship.jump ? "In Jump Space" : null;
  const left = going ? Math.max(0, going.until - clockHours(now(g))) : 0;
  const c = prospectDMs(crew, moraleDM(g), "normal");
  const btn = (p: Pace) => `<button type="button" class="small" data-prospect="${p}" ${why ? `disabled title="${esc(why)}"` : ""}>${PACES[p].label} · ${PACES[p].time}</button>`;
  const pace = (p: Pace) => `${PACES[p].label.toLowerCase()}, DM${sign(PACES[p].dm)}`;
  return `<h3>Prospect for a new field</h3>
    ${going ? `<p>${esc(going.label)}: ${left > 1e-6 ? `${esc(hoursText(left))} to go` : "done when the work at the field ends"}.</p>` : ""}
    <div class="acts">${btn("quick")}${btn("normal")}${btn("careful")}</div>
    <p class="m">${esc(checkText(FIELD_TARGET, c.who, c.dms))}; ${pace("quick")}, ${pace("careful")}.</p>
    <p class="note">${why ? `${esc(why)}. ` : ""}Science (planetology) or Profession (belter), INT or EDU. A new field replaces this one, and its sites go: mine them first. The Effect sets how near ${portOf(belt) ? "the starport" : "this field"} it lies, round ${esc(belt.main ? `${belt.name}'s belt` : belt.name)}: 0 or 1 anywhere on it more than 0.5 AU away, 2 or 3 within 0.5 AU, 4 or 5 within 0.2 AU, 6+ within 0.05 AU; and it gives the field's scan its DM. A failure finds nothing. It goes on in the background: the ship can travel, mine and jump meanwhile.</p>`;
}

/**
 * The belt's page on Sensors' Belt tab: its field (a button to travel to it, `toField`, when away from it), the field's
 * sites in a table (each to travel to: `travel`), and the site the ship is at, with its mining (`siteHtml`).
 * Prospecting for a new field is in the strip below (prospectHtml).
 */
export function beltMainHtml(g: GameState, belt: Body, travel: (s: Site) => string, toField: string, siteHtml: string): string {
  const field = fieldOf(g, belt), scan = beltScanOf(g, g.at, belt.key), holds = scanHolds(scan), own = fieldScan(g, belt, field);
  const found = field.date ? `Found by prospecting ${esc(field.date)} (${esc(field.who ?? "")}): ${esc(chainText(field.effect ?? 0))} to its scan.` : `The belt's first field.`;
  const head = !scan ? `<p>Not scanned yet: scan the field for sites from the console on the right, once the ship is there. Then travel to a site and mine it.</p>`
    : !scan.ok ? `<p>Scanned ${esc(scan.date)}: nothing to be made of it. Scan again from the console on the right.</p>`
    : `<p>Scanned ${esc(scan.date)}: ${scan.sites.length} site${scan.sites.length === 1 ? "" : "s"}${own ? "" : `, found before ${esc(field.name)}, round the belt's own place`}.</p>`;
  return `<div class="belt-sites"><h3>${esc(field.name)}</h3><p>${found}</p>${toField ? `<div class="acts">${toField}</div>` : ""}
    <h3>Sites</h3>${head}${holds ? sitesTable(scan!, travel) : ""}</div>
    ${siteHtml ? `<div class="belt-site">${siteHtml}</div>` : ""}`;
}

/** A site's prospects, in a word or two, for the table. */
function prospectsCell(scan: BeltScan, s: Site): string {
  return `${prospectsWord(siteDM(scan, s))}: ${chainText(siteEffect(scan, s))} (${s.survey ? "survey" : "scan"})`;
}

function sitesTable(scan: BeltScan, travel: (s: Site) => string): string {
  const left = (s: Site) => s.seenTons ? (siteLeft(s) > 0 ? `${t1(siteLeft(s))} of ${s.tons} t` : "mined out") : s.mined > 0 ? `${t1(s.mined)} t mined` : "unknown";
  // Radioactive traces (the user's, 10 December 2026): no column of their own, a radiation symbol at the start of the
  // prospects; greyed where the site is known to have none, a blank space where it isn't known.
  const traces = (s: Site) => `<span class="radio${!s.seenRadio ? " unknown" : s.radio ? "" : " none"}" title="${!s.seenRadio ? "Radioactive traces unknown" : s.radio ? "Radioactive traces" : "No radioactive traces"}">\u2622\uFE0E</span>`;
  return `<table class="faults belt-table"><thead><tr><th>Site</th><th>Ore left</th><th>Prospects</th><th></th></tr></thead><tbody>
    ${scan.sites.map((s) => `<tr${s.seenTons && siteLeft(s) <= 0 ? ` class="mined-out"` : ""}><td>${esc(s.name)}</td><td>${left(s)}</td><td>${traces(s)} ${esc(prospectsCell(scan, s))}</td><td>${travel(s)}</td></tr>`).join("")}</tbody></table>`;
}

/**
 * The site the ship is holding at, on Sensors' Belt tab: what is known of it, its survey, and mining a day or until the hold is
 * full; the work under way, with a button to stop it.
 */
export function sitePilotHtml(g: GameState, crew: readonly CrewMember[], kit: Kit, room: number, busyText: string | null): string {
  const here = siteHere(g);
  if (!here) return "";
  const { scan, site } = here;
  const mining = (g.ship.busy?.tasks ?? []).find((t) => t.prospect?.kind === "mine");
  const block = mineBlock(kit, site, room);
  const why = mining ? null : busyText ? `Busy: ${busyText}` : block;
  const closed = !!g.ship.loc.closed;
  const prospects = `${prospectsText(scan, site)} to every day's mining`;
  const crewDM = moraleDM(g);
  const drones = kit.droneSets * 5 - kit.dronesLost, drills = kit.drills.filter((d) => !d.faulty);
  const dr = mineDMs(crew, scan, site, crewDM, "drones"), pl = pilotDMs(g, crew);
  // Bars (the user's, 9 December 2026): the ore left in the rock, once its tonnage is known, and the hold's room.
  const bar = (label: string, frac: number, text: string) => `<div class="bar site-bar"><span>${label}</span><div class="track"><div class="fill" style="width:${Math.round(Math.max(0, Math.min(1, frac)) * 1000) / 10}%"></div></div><span>${text}</span></div>`;
  const oreBar = site.seenTons ? bar("Ore left", site.tons > 0 ? siteLeft(site) / site.tons : 0, `${t1(siteLeft(site))} t`) : "";
  const holdBar = bar("Hold free", SHIP.cargoCapacity > 0 ? room / SHIP.cargoCapacity : 0, `${t1(Math.max(0, room))} t`);
  return `<h3 class="mission-head">${esc(site.name)}, ${esc(scan.belt)}</h3>
    <p>${esc(siteText(site))}. ${esc(prospects)}.</p>
    <div class="bars">${oreBar}${holdBar}</div>
    <p class="m">Kit: ${esc(kitText(kit))}. The hold has ${t1(Math.max(0, room))} t free of ${t1(SHIP.cargoCapacity)} t.</p>
    ${mining ? `<p>${esc(mining.label)}.</p><div class="acts"><button type="button" class="small" id="mine-stop">Stop mining</button></div>
      <p class="note">Stopped, what has been dug stands, today's share by the hour.</p>`
    : `<div class="acts">
      <button type="button" class="act" data-mine="1" ${why ? `disabled title="${esc(why)}"` : ""}>Mine for a day</button>
      <button type="button" class="act" data-mine="28" ${why ? `disabled title="${esc(why)}"` : ""}>Mine until the hold is full</button></div>
      <label class="m"><input type="checkbox" id="leave-common" ${g.ship.keepCommon ? "" : "checked"}> Leave Common Ore on the rock</label>
      <label class="m"><input type="checkbox" id="leave-uncommon" ${g.ship.leaveUncommon ? "checked" : ""}> Leave Uncommon Ore on the rock</label>
      <p class="note">${why ? `${esc(why)}. ` : ""}${[
        drones > 0 || drills.length ? `Until the hold is full stops when the hold fills or the site runs dry. Effect −6 or worse on a day stops the work: ${[drones > 0 ? "a drone lost" : "", drills.length ? "the drill damaged" : "", drills.length && !closed ? "the hull grazed closing in" : ""].filter(Boolean).join(", ")}.` : "",
      ].filter(Boolean).join(" ")}</p>`}
    ${drones > 0 || drills.length ? `<ul class="checks m">
      ${drones > 0 ? `<li>Drones: ${esc(checkText(DRONE_TARGET, dr.who, dr.dms))}; ${drones} drones dig 1D t each.</li>` : ""}
      ${drills.length && !closed ? `<li>Closing in, once: ${esc(checkText(CLOSE_TARGET, pl.who, pl.dms))}; a failure costs 1D hours.</li>` : ""}
      ${drills.map((d, n, all) => { const dl = mineDMs(crew, scan, site, crewDM, "drill", drillHands(crew, all)[n]); return `<li>Laser drill, ${esc(d.mount)}: ${esc(checkText(DRILL_TARGET, dl.who, dl.dms))}; 2D${d.count > 1 ? `+${2 * (d.count - 1)}` : ""} t.</li>`; }).join("")}
    </ul><p class="note">A higher Effect brings up better ore (Help: Prospecting and mining).</p>` : ""}`;
}

/** The belt's field and sites on Piloting's panel for the belt: only to travel to (`go` and `goField` make the buttons); the rest is on Sensors. */
export function beltPilotHtml(g: GameState, belt: Body, go: (s: Site) => string, goField: string): string {
  const scan = beltScanOf(g, g.at, belt.key), field = fieldOf(g, belt);
  return `<h3>${esc(field.name)}</h3>${goField}
    ${scan && scanHolds(scan) ? `<h3>Sites</h3>${scan.sites.map(go).join("")}` : `<p class="note">Scan it for sites on Sensors' Belt tab, once the ship is at it.</p>`}
    <p class="note">What each site holds, prospecting and mining are on Sensors' Belt tab.</p>`;
}

/** The mining drones on Engineering: how many, how many lost, and replacing them at a starport. */
export function dronesHtml(g: GameState, atPort: boolean): string {
  if (!SHIP.miningDrones) return "";
  const lost = Math.min(g.ship.dronesLost ?? 0, SHIP.miningDrones * 5), cost = lost * DRONE_PRICE;
  return `<fieldset class="group"><legend>Mining drones</legend>
    <p>${SHIP.miningDrones * 5 - lost} of ${SHIP.miningDrones * 5} working${lost ? `, <span class="loss">${lost} lost</span>` : ""}.</p>
    ${lost ? `<button type="button" class="small" id="replace-drones" ${!atPort ? `disabled title="At a starport"` : g.ship.credits < cost ? `disabled title="Not enough credits"` : ""}>Replace ${lost} · Cr${cost.toLocaleString()}</button>
    <p class="note">Any starport sells them, Cr${DRONE_PRICE.toLocaleString()} each (a set of five is MCr1).</p>` : ""}</fieldset>`;
}

export { miningLabel };
