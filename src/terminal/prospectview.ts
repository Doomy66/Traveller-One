/**
 * Prospecting on the terminal (prospect.ts): on Sensors' Belt tab, the belt's scan, its sites to travel to, and the
 * site the ship is holding at, with its survey and mining; on Piloting, the sites on the map, to travel to.
 */
import type { Body } from "../shared/bodies";
import type { CrewMember } from "../shared/crew";
import type { GameState } from "../shared/game";
import { SHIP } from "../shared/ship";
import { readShipChoice } from "../shared/ship";
import { playerShip } from "../shared/combat/ships";
import { hullLost } from "../shared/upkeep";
import { runningSoftware } from "../shared/software";
import { moraleDM } from "../shared/payroll";
import { pilotDMs } from "../shared/piloting";
import type { DM } from "../shared/skills";
import {
  beltScanOf, scanHolds, scanUntil, chainDM, prospectsWord, siteLeft, siteHere, surveyor, mineBlock, prospectsText, siteDM, siteEffect, chainText, miningLabel,
  scanDMs, surveyDMs, mineDMs, CHAIN_MAX, BELT_REACH_KM, BELT_SCAN_TARGET, SURVEY_TARGET, DRONE_TARGET, DRILL_TARGET, CLOSE_TARGET, DRONE_PRICE,
  type Kit, type BeltScan, type Site,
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
  const faults = (g.ship.faults ?? []).filter((f) => f.kind === "weapon");
  return {
    sensorDM: SHIP.sensorDM,
    densitometer: SHIP.sensors === "improved" || SHIP.sensors === "advanced",
    suite: SHIP.mineralSuite,
    damagedSensors: (g.ship.quirks ?? []).includes("sensors"),
    droneSets: SHIP.miningDrones,
    dronesLost: Math.min(g.ship.dronesLost ?? 0, SHIP.miningDrones * 5),
    drills: sh.mounts.filter((m) => m.groups.some((x) => x.kind === "laserDrill")).map((m) => ({
      mount: m.label,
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

/** Where a site is now, AU: the belt's place and the site's offset from it. */
export const sitePlace = (belt: Body, s: Site) => ({ x: belt.x + s.rel.x, y: belt.y + s.rel.y });

/** The sites of this system's belts whose scans hold, for the Piloting map. */
export function sitesOnMap(g: GameState, bodies: readonly Body[]): { x: number; y: number; label: string; here: boolean }[] {
  const out: { x: number; y: number; label: string; here: boolean }[] = [];
  for (const scan of g.ship.belts ?? []) {
    if (scan.at !== g.at || !scanHolds(scan, g.date)) continue;
    const belt = bodies.find((b) => b.key === scan.body);
    if (!belt) continue;
    for (const s of scan.sites) {
      const p = sitePlace(belt, s);
      out.push({ ...p, label: `${s.name}${siteLeft(s) <= 0 ? " (mined out)" : ""}`, here: !g.ship.trip && g.ship.loc.rock === s.id });
    }
  }
  return out;
}

/** What is known of a site, in a few words: tonnage and traces where known, how much is mined, the survey's prospects (`survey`). */
export function siteText(s: Site, survey = true): string {
  return [
    s.seenTons ? (siteLeft(s) > 0 ? `${t1(siteLeft(s))} of ${s.tons} t left` : "mined out") : s.mined > 0 ? `${t1(s.mined)} t mined, size unknown` : "size unknown",
    s.seenRadio ? (s.radio ? "radioactive traces" : "no radioactive traces") : "traces unknown",
    s.survey && survey ? `prospected: ${prospectsWord(chainDM(s.survey.effect))}` : "",
  ].filter(Boolean).join(", ");
}

/** Why a belt can't be scanned for deposits now, or null. */
export function beltScanBlock(g: GameState, km: number): string | null {
  if (g.ship.jump) return "In Jump Space";
  if (g.ship.trip) return "Under way";
  if (g.ship.loc.mode === "docked" || g.ship.loc.mode === "landed") return "Out in space";
  if (km > BELT_REACH_KM) return `Too far: within ${(BELT_REACH_KM / 1_000_000).toLocaleString()} million km of the belt's place (Piloting: go to it)`;
  if ((g.ship.busy?.tasks ?? []).some((t) => t.prospect?.kind === "scan")) return "Scanning…";
  return null;
}

/** The belt's scan on Sensors' right panel, at the console: the button, and a word on what it does. */
export function beltConsoleHtml(g: GameState, belt: Body, kit: Kit, km: number, crew: readonly CrewMember[], op?: CrewMember): string {
  const scan = beltScanOf(g, g.at, belt.key), holds = scanHolds(scan, g.date), why = beltScanBlock(g, km);
  const suite = kit.suite && kit.densitometer, c = scanDMs(crew, kit, moraleDM(g), op);
  return `<h3>Scan ${esc(belt.name)} for sites</h3>
    <button type="button" class="act" id="belt-scan" ${why ? `disabled title="${esc(why)}"` : ""}>${scan?.ok && holds ? "Scan again for sites" : "Scan for sites"} · 1D hours</button>
    <p class="m">${esc(checkText(BELT_SCAN_TARGET, c.who, c.dms))}.</p>
    <p class="note">${why ? `${esc(why)}. ` : ""}It finds 1D+1 sites along the belt, listed on the left (one more at Effect 4+, bigger and likelier to hold radioactive traces the higher the Effect), and its Effect gives the DM for every day's mining at them. The sites last 28 days, or until the belt is scanned again.${suite ? " The mineral detection suite shows what each holds." : ""}</p>`;
}

/**
 * The belt's page on Sensors' Belt tab: its scan, its sites in a table (each to travel to: `travel`), a button to travel
 * to the belt itself (`toBelt`, when away from it), and the site the ship is at, with its survey and mining (`siteHtml`).
 */
export function beltMainHtml(g: GameState, belt: Body, travel: (s: Site) => string, toBelt: string, siteHtml: string): string {
  const scan = beltScanOf(g, g.at, belt.key), holds = scanHolds(scan, g.date);
  const head = !scan ? `<p>Not scanned yet: scan it for sites from the console on the right, from near the belt. Then travel to a site, prospect it, and mine it.</p>`
    : !scan.ok ? `<p>Scanned ${esc(scan.date)}: nothing to be made of it. Scan again from the console on the right.</p>`
    : holds ? `<p>Scanned ${esc(scan.date)}: ${scan.sites.length} site${scan.sites.length === 1 ? "" : "s"}, good until ${esc(scanUntil(scan))}.</p>`
    : `<p>Scanned ${esc(scan.date)}: the sites it found are stale now. Scan again from the console on the right.</p>`;
  return `<div class="belt-sites"><h3>Sites</h3>${toBelt ? `<div class="acts">${toBelt}</div>` : ""}${head}${holds ? sitesTable(scan!, travel) : ""}</div>
    ${siteHtml ? `<div class="belt-site">${siteHtml}</div>` : ""}`;
}

/** A site's prospects, in a word or two, for the table. */
function prospectsCell(scan: BeltScan, s: Site): string {
  return `${prospectsWord(siteDM(scan, s))}: ${chainText(siteEffect(scan, s))} (${s.survey ? "prospected" : "scan"})`;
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
  const surveying = (g.ship.busy?.tasks ?? []).some((t) => t.prospect?.kind === "survey");
  const sv = surveyor(crew), block = mineBlock(kit, site, room);
  const why = mining ? null : surveying ? "Prospecting" : busyText ? `Busy: ${busyText}` : block;
  const closed = !!g.ship.loc.closed;
  const prospects = surveying ? "Prospecting: it will set the prospects" : `${prospectsText(scan, site)} to every day's mining`;
  const crewDM = moraleDM(g), sd = surveyDMs(crew, scan, crewDM);
  const drones = kit.droneSets * 5 - kit.dronesLost, drills = kit.drills.filter((d) => !d.faulty);
  const dr = mineDMs(crew, scan, site, crewDM, "drones"), pl = pilotDMs(g, crew);
  // Bars (the user's, 9 December 2026): the ore left in the rock, once its tonnage is known, and the hold's room.
  const bar = (label: string, frac: number, text: string) => `<div class="bar site-bar"><span>${label}</span><div class="track"><div class="fill" style="width:${Math.round(Math.max(0, Math.min(1, frac)) * 1000) / 10}%"></div></div><span>${text}</span></div>`;
  const oreBar = site.seenTons ? bar("Ore left", site.tons > 0 ? siteLeft(site) / site.tons : 0, `${t1(siteLeft(site))} t`) : "";
  const holdBar = bar("Hold free", SHIP.cargoCapacity > 0 ? room / SHIP.cargoCapacity : 0, `${t1(Math.max(0, room))} t`);
  return `<h3 class="mission-head">${esc(site.name)}, ${esc(scan.belt)}</h3>
    <p>${esc(siteText(site, false))}. ${esc(prospects)}.</p>
    <div class="bars">${oreBar}${holdBar}</div>
    <p class="m">Kit: ${esc(kitText(kit))}. The hold has ${t1(Math.max(0, room))} t free of ${t1(SHIP.cargoCapacity)} t. The sites are good until ${esc(scanUntil(scan))}.</p>
    ${mining ? `<p>${esc(mining.label)}.</p><div class="acts"><button type="button" class="small" id="mine-stop">Stop mining</button></div>
      <p class="note">Stopped, what has been dug stands, today's share by the hour.</p>`
    : `<div class="acts">
      ${!site.survey && sv ? `<button type="button" class="small" id="site-survey" ${surveying || busyText ? `disabled title="${esc(surveying ? "Prospecting…" : `Busy: ${busyText}`)}"` : ""}>Prospect the site · 1D hours</button>` : ""}
      <button type="button" class="act" data-mine="1" ${why ? `disabled title="${esc(why)}"` : ""}>Mine for a day</button>
      <button type="button" class="act" data-mine="28" ${why ? `disabled title="${esc(why)}"` : ""}>Mine until the hold is full</button></div>
      <label class="m"><input type="checkbox" id="leave-common" ${g.ship.keepCommon ? "" : "checked"}> Leave Common Ore on the rock</label>
      <label class="m"><input type="checkbox" id="leave-uncommon" ${g.ship.leaveUncommon ? "checked" : ""}> Leave Uncommon Ore on the rock</label>
      <p class="note">${why ? `${esc(why)}. ` : ""}${[
        !site.survey && sd && !surveying ? `Prospecting: ${esc(checkText(SURVEY_TARGET, sd.who, sd.dms))}. It shows what the site holds, and its DM takes the scan's place, better or worse.${siteDM(scan, site) >= CHAIN_MAX ? ` The scan's DM+${CHAIN_MAX} is the maximum: prospecting can't better it, only match it or lose some of it.` : ""}` : "",
        drones > 0 || drills.length ? `Until the hold is full stops when the hold fills, the site runs dry or the sites go stale. Effect −6 or worse on a day stops the work: ${[drones > 0 ? "a drone lost" : "", drills.length ? "the drill damaged" : "", drills.length && !closed ? "the hull grazed closing in" : ""].filter(Boolean).join(", ")}.` : "",
      ].filter(Boolean).join(" ")}</p>`}
    ${drones > 0 || drills.length ? `<ul class="checks m">
      ${drones > 0 ? `<li>Drones: ${esc(checkText(DRONE_TARGET, dr.who, dr.dms))}; ${drones} drones dig 1D t each.</li>` : ""}
      ${drills.length && !closed ? `<li>Closing in, once: ${esc(checkText(CLOSE_TARGET, pl.who, pl.dms))}; a failure costs 1D hours.</li>` : ""}
      ${drills.map((d, n) => { const dl = mineDMs(crew, scan, site, crewDM, "drill", n); return `<li>Laser drill, ${esc(d.mount)}: ${esc(checkText(DRILL_TARGET, dl.who, dl.dms))}; 2D${d.count > 1 ? `+${2 * (d.count - 1)}` : ""} t.</li>`; }).join("")}
    </ul><p class="note">A higher Effect brings up better ore (Help: Prospecting and mining).</p>` : ""}`;
}

/** The belt's sites on Piloting's panel for the belt: only to travel to (`go` makes the button); the rest is on Sensors. */
export function beltPilotHtml(g: GameState, belt: Body, go: (s: Site) => string): string {
  const scan = beltScanOf(g, g.at, belt.key);
  if (!scan || !scanHolds(scan, g.date)) return `<p class="note">Scan it for sites on Sensors' Belt tab, once the ship is at it.</p>`;
  return `<h3>Sites</h3>${scan.sites.map(go).join("")}<p class="note">What each holds, prospecting and mining are on Sensors' Belt tab.</p>`;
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
