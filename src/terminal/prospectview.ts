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
import { cargoTons } from "../shared/trade/market";
import { readShipChoice } from "../shared/ship";
import { mountGunners, playerShip } from "../shared/combat/ships";
import { hullLost } from "../shared/upkeep";
import { runningSoftware } from "../shared/software";
import { moraleDM } from "../shared/payroll";
import { pilotDMs } from "../shared/piloting";
import { AU_KM } from "@planethex/gen/jump";
import type { DM } from "../shared/skills";
import {
  beltScanOf, scanHolds, prospectsWord, siteLeft, siteHere, mineBlock, prospectsText, siteDM, siteEffect, chainText, chainDM, miningLabel,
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

/**
 * The field's scan check, for under its button on the page: who makes it and the DMs (the console's scan button went:
 * the user's, 10 December 2026, a field once scanned isn't scanned again, and the page has the button).
 */
export function beltScanCheck(g: GameState, belt: Body, kit: Kit, crew: readonly CrewMember[], op?: CrewMember): string {
  const c = scanDMs(crew, kit, moraleDM(g), op, fieldOf(g, belt).effect);
  return checkText(BELT_SCAN_TARGET, c.who, c.dms);
}

/**
 * Prospecting for a new field, at the head of the Belt tab's page (the user's, 10 December 2026: where the work starts;
 * it was under the sites, then in the strip at the foot): who, the check, and the three paces.
 */
export function prospectHtml(g: GameState, belt: Body, crew: readonly CrewMember[]): string {
  // Office work (the user's, 10 December 2026): it goes on in the background, holding nothing; one search at a time.
  // Compact (the review's layout): the buttons, or while it runs a line in their place; the check; a word on it. The
  // Effect's distances are on the buttons' tooltips and in Help.
  const going = (g.ship.background ?? []).find((t) => t.prospect?.kind === "field");
  const left = going ? Math.max(0, going.until - clockHours(now(g))) : 0;
  const c = prospectDMs(crew, moraleDM(g), "normal"), field = fieldOf(g, belt);
  const from = portOf(belt) ? "the starport" : field.name;
  const bands = `The Effect sets how near ${from} it lies: 0 or 1 anywhere more than 0.5 AU away, 2 or 3 within 0.5 AU, 4 or 5 within 0.2 AU, 6+ within 0.05 AU.`;
  const btn = (p: Pace) => `<button type="button" class="small" data-prospect="${p}" title="${esc(bands)}">${PACES[p].label} · ${PACES[p].time}${PACES[p].dm ? ` · DM${sign(PACES[p].dm)}` : ""}</button>`;
  // Every site worked out: this is what comes next, so it stands out.
  const scan = fieldScan(g, belt, field), next = !going && !!scan?.ok && scan.sites.every((s) => s.seenTons && siteLeft(s) <= 0);
  return `<div class="belt-prospect${next ? " next" : ""}"><h3 class="top">Prospect for a new field</h3>
    ${going ? `<p>${esc(going.label)}: ${left > 1e-6 ? `${esc(hoursText(left))} to go` : "done when the work at the field ends"}.</p>`
    : g.ship.jump ? `<p class="m">Not in Jump Space.</p>` : `<div class="acts">${btn("quick")}${btn("normal")}${btn("careful")}</div>`}
    <p class="m">${esc(checkText(FIELD_TARGET, c.who, c.dms))}.</p>
    <p class="note">${going && going.prospect?.kind === "field" && going.prospect.body !== belt.key
      // One search at a time, and the one under way is another belt's (playtest, 14 December 2026: Belt-2's page said
      // Belt-1's search "Replaces Uakye Belt-2 field 15").
      ? `That search is for another belt: this one's can start when it ends.`
      : `Replaces ${esc(field.name)} and its sites.`} It runs in the background: the ship can travel, mine and jump meanwhile.</p></div>`;
}

/**
 * The belt's page on Sensors' Belt tab, one column in the order of the work (the review's layout, 10 December 2026):
 * the field (a button to travel to it, `toField`, when away; how it was found on its heading's tooltip), its scan (a
 * button for it here too until it has its sites; `km`, from the field), the sites still holding ore (each to travel to:
 * `travel`) with those worked out in a line, and the site the ship is at, with its mining (`siteHtml`). Prospecting for
 * a new field heads the page (`prospect`, prospectHtml: the user's, 10 December 2026, a new field is where the work starts).
 */
export function beltMainHtml(g: GameState, belt: Body, km: number, travel: (s: Site) => string, toField: string, siteHtml: string, scanCheck: string, prospect: string): string {
  const field = fieldOf(g, belt), scan = beltScanOf(g, g.at, belt.key), holds = scanHolds(scan), own = fieldScan(g, belt, field);
  const found = field.date ? `Found by prospecting ${field.date} (${field.who ?? ""}): ${chainText(field.effect ?? 0)} to its scan.` : "The belt's first field.";
  // The scan's button here only when it can be made; else, in a few words, what to do first (the console says why in full).
  const why = beltScanBlock(g, km, field, own);
  const first = !why ? "" : why.startsWith("Too far") ? "travel to the field to scan it" : why === "Out in space" ? "it is scanned from space, at the field"
    : why === "Scanning…" ? "scanning…" : why.toLowerCase();
  const scanBtn = why ? `<span class="m">${esc(first.charAt(0).toUpperCase() + first.slice(1))}${first.endsWith("…") ? "" : "."}</span>`
    : `<button type="button" class="small" data-beltscan="1">Scan for sites · 1D hours</button><br><span class="m">${esc(scanCheck)}.</span>`;
  const sites = !scan ? `<p>Not scanned yet. ${scanBtn}</p>`
    : !scan.ok ? `<p>Scanned ${esc(scan.date)}: nothing found. ${scanBtn}</p>`
    : `<p>Scanned ${esc(scan.date)} · ${scan.sites.length} site${scan.sites.length === 1 ? "" : "s"} · prospects ${esc(prospectsWord(chainDM(scan.effect)))} (${esc(chainText(scan.effect))})${own ? "" : `, found before ${esc(field.name)}, round the belt's own place`}.</p>`;
  // The hold's level at the top, right of prospecting, always in sight (the user's, 11 December 2026).
  return `<div class="belt-top">${prospect}<div class="belt-hold">${holdBar(g)}</div></div><h3 title="${esc(found)}">${esc(field.name)}</h3>
    <div class="belt-sites"><p class="belt-field">${toField ? `<span class="acts">${toField}</span>` : "The ship is at the field."}</p>
    <h3>Sites</h3>${sites}${holds ? sitesTable(scan!, travel, siteHere(g)?.site.id) : ""}</div>
    ${siteHtml ? `<div class="belt-site">${siteHtml}</div>` : ""}`;
}

/** A bar: its label, how full (0 to 1) and its figure. */
const bar = (label: string, frac: number, text: string, title = "") => `<div class="bar site-bar"${title ? ` title="${esc(title)}"` : ""}><span>${label}</span><div class="track"><div class="fill" style="width:${Math.round(Math.max(0, Math.min(1, frac)) * 1000) / 10}%"></div></div><span>${text}</span></div>`;

/** The cargo hold's level: tons aboard of its capacity, what is free on the tooltip. */
function holdBar(g: GameState): string {
  const cap = SHIP.cargoCapacity, used = cargoTons(g);
  return bar("Cargo", cap > 0 ? used / cap : 0, `${t1(used)} of ${t1(cap)} t`, `${t1(Math.max(0, cap - used))} t free`);
}

/**
 * The sites still holding ore: name, ore left, radioactive traces, and a button to travel there ("Here" for the one
 * the ship is at); those worked out in a line under it (the review's layout). The scan's prospects are the same for
 * every site, so they are on the line above; a site surveyed before fields had its own, shown in its row.
 */
function sitesTable(scan: BeltScan, travel: (s: Site) => string, here?: string): string {
  const out = (s: Site) => !!s.seenTons && siteLeft(s) <= 0;
  const live = scan.sites.filter((s) => !out(s)), done = scan.sites.filter(out);
  const left = (s: Site) => s.seenTons ? `${t1(siteLeft(s))} of ${s.tons} t` : s.mined > 0 ? `${t1(s.mined)} t mined` : "unknown";
  // Radioactive traces (the user's, 10 December 2026): a radiation symbol, greyed where the site is known to have none,
  // a blank space where it isn't known.
  const traces = (s: Site) => `<span class="radio${!s.seenRadio ? " unknown" : s.radio ? "" : " none"}" title="${!s.seenRadio ? "Radioactive traces unknown" : s.radio ? "Radioactive traces" : "No radioactive traces"}">\u2622\uFE0E</span>`;
  const own = (s: Site) => s.survey ? ` <span class="m">surveyed: ${esc(prospectsWord(siteDM(scan, s)))}, ${esc(chainText(siteEffect(scan, s)))}</span>` : "";
  return `${live.length ? `<table class="faults belt-table"><thead><tr><th>Site</th><th>Ore left</th><th></th><th></th></tr></thead><tbody>
    ${live.map((s) => `<tr${s.id === here ? ` class="here"` : ""}><td>${esc(s.name)}${own(s)}</td><td>${left(s)}</td><td>${traces(s)}</td><td>${s.id === here ? `<span class="m">Here</span>` : travel(s)}</td></tr>`).join("")}</tbody></table>` : ""}
    ${done.length ? `<p class="m">Mined out: ${done.map((s) => esc(s.name.replace(/^Site /, ""))).join(", ")}.</p>` : ""}
    ${!live.length ? `<p class="next">Every site is mined out: prospect for a new field, above.</p>` : ""}`;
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
  const crewDM = moraleDM(g);
  const drones = kit.droneSets * 5 - kit.dronesLost, drills = kit.drills.filter((d) => !d.faulty);
  const dr = mineDMs(crew, scan, site, crewDM, "drones"), pl = pilotDMs(g, crew);
  // The ore left in the rock, once its tonnage is known (the user's, 9 December 2026); the hold's level heads the page.
  const oreBar = site.seenTons ? bar("Ore left", site.tons > 0 ? siteLeft(site) / site.tons : 0, `${t1(siteLeft(site))} t`) : "";
  // The kit only when some of it is lost or damaged.
  const hurt = kit.dronesLost > 0 || kit.drills.some((d) => d.faulty);
  return `<h3 class="mission-head">${esc(site.name)}</h3>
    <p>${esc(siteText(site))}.${site.survey ? ` ${esc(prospectsText(scan, site))} to every day's mining.` : ""}</p>
    ${oreBar ? `<div class="bars">${oreBar}</div>` : ""}
    ${hurt ? `<p class="m">Kit: ${esc(kitText(kit))}.</p>` : ""}
    ${mining ? `<p>${esc(mining.label)}.</p><div class="acts"><button type="button" class="small" id="mine-stop">Stop mining</button></div>
      <p class="note">Stopped, what has been dug stands, today's share by the hour.</p>`
    : `<div class="acts">
      <button type="button" class="act" data-mine="1" ${why ? `disabled title="${esc(why)}"` : ""}>Mine for a day</button>
      <button type="button" class="act" data-mine="28" ${why ? `disabled data-quiet title="${esc(why)}"` : ""}>Mine until the hold is full</button></div>
      <label class="m opt-line"><input type="checkbox" id="leave-common" ${g.ship.keepCommon ? "" : "checked"}> Leave Common Ore on the rock</label>
      <label class="m opt-line"><input type="checkbox" id="leave-uncommon" ${g.ship.leaveUncommon ? "checked" : ""}> Leave Uncommon Ore on the rock</label>`}
    ${drones > 0 || drills.length ? `<details class="why how"><summary>The checks</summary>
      <p class="note">Until the hold is full stops when it fills or the site runs dry. Effect −6 or worse on a day stops the work: ${[drones > 0 ? "a drone lost" : "", drills.length ? "the drill damaged" : "", drills.length && !closed ? "the hull grazed closing in" : ""].filter(Boolean).join(", ")}.</p>
      <ul class="checks m">
      ${drones > 0 ? `<li>Drones: ${esc(checkText(DRONE_TARGET, dr.who, dr.dms))}; ${drones} drones dig 1D t each.</li>` : ""}
      ${drills.length && !closed ? `<li>Closing in, once: ${esc(checkText(CLOSE_TARGET, pl.who, pl.dms))}; a failure costs 1D hours.</li>` : ""}
      ${drills.map((d, n, all) => { const dl = mineDMs(crew, scan, site, crewDM, "drill", drillHands(crew, all)[n]); return `<li>Laser drill, ${esc(d.mount)}: ${esc(checkText(DRILL_TARGET, dl.who, dl.dms))}; 2D${d.count > 1 ? `+${2 * (d.count - 1)}` : ""} t.</li>`; }).join("")}
    </ul><p class="note">A higher Effect brings up better ore (Help: Prospecting and mining).</p></details>` : ""}`;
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
