/**
 * Prospecting on the terminal (prospect.ts): a belt's scan and its sites on Sensors' Planet tab, the sites on the
 * Piloting map, and the site the ship is holding at, with its survey and mining, on Piloting.
 */
import type { Body } from "../shared/bodies";
import type { CrewMember } from "../shared/crew";
import type { GameState } from "../shared/game";
import { SHIP } from "../shared/ship";
import { readShipChoice } from "../shared/ship";
import { playerShip } from "../shared/combat/ships";
import { hullLost } from "../shared/upkeep";
import { runningSoftware } from "../shared/software";
import {
  beltScanOf, scanHolds, scanUntil, chainDM, prospectsWord, siteLeft, siteHere, surveyor, mineBlock, mineDMs, miningLabel,
  BELT_REACH_KM, SURVEY_TARGET, DRONE_TARGET, DRILL_TARGET, CLOSE_TARGET, DRONE_PRICE, type Kit, type BeltScan, type Site,
} from "../shared/prospect";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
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

/** What is known of a site, in a few words: tonnage and traces where known, how much is mined. */
export function siteText(s: Site): string {
  return [
    s.seenTons ? (siteLeft(s) > 0 ? `${t1(siteLeft(s))} of ${s.tons} t left` : "mined out") : s.mined > 0 ? `${t1(s.mined)} t mined, size unknown` : "size unknown",
    s.seenRadio ? (s.radio ? "radioactive traces" : "no radioactive traces") : "traces unknown",
    s.survey ? `surveyed (Effect ${s.survey.effect >= 0 ? "+" : ""}${s.survey.effect})` : "",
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

/** The belt's prospecting on Sensors: its last scan, the sites it found, and the scan button. */
export function beltSensorsHtml(g: GameState, belt: Body, kit: Kit, km: number, op: string, opDM: number): string {
  const scan = beltScanOf(g, g.at, belt.key), holds = scanHolds(scan, g.date), why = beltScanBlock(g, km);
  const kitDM = kit.suite && kit.densitometer ? 2 : kit.densitometer ? 1 : 0;
  const head = !scan ? `<p class="note">Not scanned for deposits.</p>`
    : !scan.ok ? `<p class="note">Scanned ${esc(scan.date)}: nothing to be made of it.</p>`
    : holds ? `<p>Scanned ${esc(scan.date)}: ${scan.sites.length} site${scan.sites.length === 1 ? "" : "s"}, prospects <b>${prospectsWord(chainDM(scan.effect))}</b> (DM${chainDM(scan.effect) >= 0 ? "+" : ""}${chainDM(scan.effect)} to a site's first day of mining). Good until ${esc(scanUntil(scan))}.</p>`
    : `<p class="note">Scanned ${esc(scan.date)}: the sites it found are stale now (28 days). Scan again.</p>`;
  return `<h3>Prospecting ${esc(belt.name)}</h3>
    ${head}
    ${holds ? sitesTable(scan!) : ""}
    <button type="button" class="act" id="belt-scan" ${why ? `disabled title="${esc(why)}"` : ""}>${scan?.ok && holds ? "Scan again for deposits" : "Scan for deposits"} · 1D×10 minutes</button>
    <p class="note">${why ? `${esc(why)}. ` : ""}A Detailed Scan: Routine (${6}+) Electronics (sensors), INT or EDU, by ${esc(op)} (DM${opDM >= 0 ? "+" : "−"}${Math.abs(opDM)} with the sensors)${kitDM ? `, DM+${kitDM} from the ${kit.suite && kit.densitometer ? "mineral detection suite" : "densitometer"}` : ""}. It finds 1D+1 sites along the belt, and its Effect is the task chain DM a site's first day of mining takes (the days after go without it). ${kit.suite && kit.densitometer ? "The mineral detection suite shows each site's tonnage and radioactive traces." : "A survey, or mining, shows a site's tonnage and radioactive traces; a mineral detection suite would show them from the scan."} Sites last 28 days, or until the belt is scanned again.</p>`;
}

function sitesTable(scan: BeltScan): string {
  return `<table class="faults">${scan.sites.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(siteText(s))}</td></tr>`).join("")}</table>`;
}

/**
 * The site the ship is holding at, on Piloting: what is known of it, its survey, and mining a day or until the hold is
 * full; the work under way, with a button to stop it.
 */
export function sitePilotHtml(g: GameState, crew: readonly CrewMember[], kit: Kit, room: number, busyText: string | null): string {
  const here = siteHere(g);
  if (!here) return "";
  const { scan, site } = here;
  const mining = (g.ship.busy?.tasks ?? []).find((t) => t.prospect?.kind === "mine");
  const surveying = (g.ship.busy?.tasks ?? []).some((t) => t.prospect?.kind === "survey");
  const sv = surveyor(crew), block = mineBlock(kit, site, room);
  const why = mining ? null : surveying ? "Surveying" : busyText ? `Busy: ${busyText}` : block;
  const drill = kit.drills.length > 0, closed = !!g.ship.loc.closed;
  return `<h3 class="mission-head">${esc(site.name)}, ${esc(scan.belt)}</h3>
    <p>${esc(siteText(site))}. Mining here: ${esc(mineDMs(scan, site))}.</p>
    <p class="m">Kit: ${esc(kitText(kit))}. The hold has ${t1(Math.max(0, room))} t free. The sites are good until ${esc(scanUntil(scan))}.</p>
    ${mining ? `<p>${esc(mining.label)}.</p><div class="acts"><button type="button" class="small" id="mine-stop">Stop mining</button></div>
      <p class="note">Stopped, the days already worked stand; the rest of today's work is lost.</p>`
    : `<div class="acts">
      ${!site.survey && sv ? `<button type="button" class="small" id="site-survey" ${surveying || busyText ? `disabled title="${esc(surveying ? "Surveying…" : `Busy: ${busyText}`)}"` : ""}>Survey the site · 1D hours</button>` : ""}
      <button type="button" class="act" data-mine="1" ${why ? `disabled title="${esc(why)}"` : ""}>Mine for a day</button>
      <button type="button" class="act" data-mine="28" ${why ? `disabled title="${esc(why)}"` : ""}>Mine until the hold is full</button></div>
      <p class="note">${why ? `${esc(why)}. ` : ""}${[
        kit.droneSets ? `Drones: Routine (${DRONE_TARGET}+) Electronics (remote ops), DEX; each drone working digs 1D tons a day.` : "",
        drill ? `${closed ? "Closed in on the rock already. " : `First, closing in: Routine (${CLOSE_TARGET}+) Pilot, once at a site; a failure costs the day. `}The laser drill: Average (${DRILL_TARGET}+) Gunner (turret), DEX; 2D tons a day a turret, +2 for each drill beyond the first in it.` : "",
        "The day's Effect decides the ore: Uncommon 10% a point (up to half), Crystals & Gems 2% a point over 3, Radioactives 1% a point over 5 at a site with traces. Effect −6 or worse: a drone lost, the drill damaged, or the hull grazed closing in, and the work stops.",
        !site.survey && sv ? `A survey (Average (${SURVEY_TARGET}+) ${esc(sv.skill === "Science" ? "Science (planetology)" : "Profession (belter)")} by ${esc(sv.name)}, 1D hours) replaces the scan's DM with its own, and shows the site's tonnage and traces.` : "",
        "Until the hold is full: day after day, until the hold is full, the site is mined out or its scan goes stale, or something goes badly wrong.",
      ].filter(Boolean).join(" ")}</p>`}`;
}

/** The belt's sites on Piloting's panel for the belt: each to fly to. `go` makes the button. */
export function beltPilotHtml(g: GameState, belt: Body, go: (s: Site) => string): string {
  const scan = beltScanOf(g, g.at, belt.key);
  if (!scan || !scanHolds(scan, g.date)) return `<p class="note">Scan it for deposits at Sensors (Planet tab) from near its place: the sites it finds are marked along the belt, to fly to.</p>`;
  return `<h3>Prospecting sites</h3><p class="m">Scanned ${esc(scan.date)}, prospects ${prospectsWord(chainDM(scan.effect))}; good until ${esc(scanUntil(scan))}.</p>
    ${scan.sites.map((s) => `<p class="m">${esc(s.name)}: ${esc(siteText(s))}</p>${go(s)}`).join("")}`;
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
