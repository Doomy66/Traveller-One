/**
 * The ships round us and what is done about them, as both Piloting and Sensors have it: the chase, hailing, finds,
 * prizes and a mission's ships.
 */
import { holdRoom } from "../shared/trade/market";
import { derelictById } from "../shared/byid";
import { tonsOf } from "../shared/trade/cargo";
import { missionShipOf } from "../shared/contactid";
import { roleOf } from "../shared/combat/targets";
import { cameOf } from "../shared/shiplog";
import { type GameState } from "../shared/game";
import { contactAt, contactsIn, type Contact } from "../shared/traffic";
import { rangeBand, kmText, kmBetween } from "../shared/distance";
import { jobOfContact, rivalOf, RIVAL_COLOUR, MISSION_COLOUR, takeHerCrew, takeBeaten, lootBeaten, captivesWanted, captivesIn, huntedFor, sinkBeaten, takeHerCargo, salvageHer, crewHer, lostShipJob, nobodyAboard, repairHerBlock, type WarnHow } from "../shared/missionplay";
import { type Universe, type World } from "../shared/universe";
import { clockHours } from "../shared/calendar";
import { nearestBase } from "../shared/corsair";
import { corsairsHate } from "../shared/corsairstanding";
import { worseFor } from "../shared/law";
import { coverOf, cargoBase, prizeWorth, prizeShare, sharePct, prizeBar, prizeCrewFrom, crewFind, type PrizeOffer } from "../shared/marque";
import { S } from "./session";
import { attackShip, warnShip, hailShip } from "../shared/fights";
import { switchTo, showMessage, did, written } from "./shell";
import { V } from "./view";
import { missionViews } from "./missionview";
import { actButton, confirmSink, type Act } from "./html";
import { esc, signed, andList, possessive, cr, plural, cap } from "../shared/text";
import { herKm, besideFind, stopByFind, interceptHer, stopBeside, chaseBlocked, targetHer, interceptTarget, closeIn, breakOffChase, dropTarget, answerHer, letHerGo, meetHer } from "../shared/pursuit";
import type { CrewMember } from "../shared/crew";
import { claimWorth, findName, pickOne, salvageHours, salvageDM, asEvent, ignoreEvent, salvageDerelict, leaveFind, claimFind } from "../shared/encounters";
import { hoursText } from "../shared/rules";
import { boardAndLoot, lostText } from "../shared/combat/game";
import type { StationId } from "../shared/stations";
import { systemNow, ourState, systemAtStart } from "../shared/whereabouts";
import { intercept, CHASE_RANGE_KM, closeHours } from "../shared/chase";
import { travelLabel } from "@planethex/gen/travel";
import { shipAt } from "../shared/travel";
import { classOf, identified, pictureOf, scanShip } from "../shared/sensing";
import { withHud } from "../shared/hudlines";
import { fastForwardTask, lastTask } from "../shared/tasks";
import { whenOf, later, now } from "../shared/gameclock";
import { fastForwarding } from "../shared/fastforward";
import { writeGame } from "../shared/store";

/** A mission's own contact (missionplay.ts). */
export const missionContact = (g: GameState, c: Contact) => !!c.job && !!jobOfContact(g, c.id);

/**
 * Nearest first, by the km shown; at the same range a mission's own ship first (ships alongside one another: the
 * user's, 9 December 2026, a data packet's courier listed under two pinnaces on the same spot, and the pinnaces hailed).
 */
export const byRange = (g: GameState) => (a: { c: Contact; km: number }, b: { c: Contact; km: number }) =>
  Math.round(a.km) - Math.round(b.km) || Number(missionContact(g, b.c)) - Number(missionContact(g, a.c)) || a.km - b.km;

/** How a contact shows on the Piloting map, the Sensors plot and the lists of ships: its colour, and what that says of it. */
const LOOKS = {
  mission: { colour: MISSION_COLOUR, says: "a mission's ship" },
  rival: { colour: RIVAL_COLOUR, says: "a rival searcher" },
  // A find adrift (encounters.ts Derelict).
  salvage: { colour: "#d8c08a", says: "salvage, or a prize" },
  unknown: { colour: "#ff8a7a", says: "unidentified" },
  letter: { colour: "#7dff8a", says: "our letter of marque covers her" },
  law: { colour: "#5fd4ff", says: "police, patrol or defence" },
  other: { colour: "#cfe8ff", says: "other traffic" },
} as const;

function lookOf(g: GameState, u: Universe, here: World, c: Contact, known: boolean): (typeof LOOKS)[keyof typeof LOOKS] {
  // A mission's own contact (missionplay.ts): always in the mission colour, so it can be told from innocent traffic.
  if (missionContact(g, c)) return rivalOf(g, c.id) ? LOOKS.rival : LOOKS.mission;
  if (c.derelict) return LOOKS.salvage;
  return !known ? LOOKS.unknown : coverOf(g, u, here, c) ? LOOKS.letter : roleOf(c.kind) === "patrol" ? LOOKS.law : LOOKS.other;
}

/** A contact's colour, wherever ships are shown. */
export const contactColour = (g: GameState, u: Universe, here: World, c: Contact, known: boolean): string => lookOf(g, u, here, c, known).colour;

const lookDot = (l: { colour: string; says: string }) => `<span class="look" style="background:${l.colour}" title="${esc(l.says)}"></span>`;

/** A contact's name in a list of ships: her dot as on the map, and her name in its colour (the user's, 16 December 2026). */
export function contactName(g: GameState, u: Universe, here: World, c: Contact, known: boolean): string {
  const l = lookOf(g, u, here, c, known);
  return `${lookDot(l)}<b style="color:${l.colour}">${known ? esc(c.name) : "Unidentified"}</b>`;
}

/** What the colours in a list of ships say. */
const looksKey = () => `<p class="m looks">${Object.values(LOOKS).map((l) => `<span>${lookDot(l)}${esc(l.says)}</span>`).join(" ")}</p>`;

/** We pick a fight with a contact: it is fought at Sensors. */
export function attackContact(c: Contact, km: number, how: "demand" | "fire", bearing: number): void {
  const next = S.game && S.universe ? attackShip(S.game, S.crew, S.universe, c, km, how, bearing) : null;
  if (!next) return;
  writeGame(next);
  switchTo("sensors");
}

/** What a hail's answer is good for: this system, and her still under way or still where she was. After a jump, or once she has docked or set off, it's old news (playtest, 16 December 2026). */
export const hailStands = (c: Contact): string => `${S.game!.at}|${"from" in c.place ? "under way" : `${c.place.mode} ${c.place.body}`}`;

/** Warning a rival searcher off, from Sensors: what she says shown there, and any fight fought there. */
export function warnRival(c: Contact, km: number, how: WarnHow, bearing: number): void {
  if (S.game && S.universe) did(warnShip(S.game, S.crew, S.universe, c, km, how, bearing), (r) => {
    V.sensorsHail = { id: c.id, text: r.text, when: hailStands(c) };
    writeGame(r.g);
    if (r.fight) switchTo("sensors");
  });
}

/** Hailing a contact from Sensors: her answer shown there. */
export function hailContact(c: Contact, km: number): void {
  const r = hailShip(S.game!, S.crew, c, km);
  V.sensorsHail = { id: c.id, text: r.text, when: hailStands(c) };
  writeGame(r.g);
}

/** A Detailed Scan of a contact from Sensors. */
export const scanContact = (c: Contact, km: number): void => { written(scanShip(S.game!, S.crew, c, km)); };

/** A mission's own ship (missionplay.ts): whose mission, and, for a lost ship, what can be done with her and how she stands. */
export function missionShip(g: GameState, c: Contact) {
  const j = c.job ? jobOfContact(g, c.id) : undefined;
  if (!j) return null;
  const lost = missionShipOf(c.id)?.part === "lost", r = j.mission.rescue;
  const km = (p: typeof j) => herKm(g, S.universe!, p);
  const views = lost ? missionViews({ g, crew: S.crew, esc, place: (_at, name) => esc(name), onRoute: () => false, herKm: km }) : null;
  // Damage of hers our crew can mend, at Engineering.
  const mend = lost && !!r?.found && !r.crewed && !r.salvaged && !r.stripped && (r.faults ?? []).some((f) => !f.destroyed);
  const full = `The mission in full: <button type="button" class="link" data-mopen="${esc(j.id)}">Comms, Contacts</button>.`;
  return { j, views, title: `${possessive(j.who)} mission`, full, repair: mend ? { why: repairHerBlock(g, j, km(j)) } : null };
}

/** The same on Piloting, buttons and all. */
export function missionShipHtml(g: GameState, c: Contact): string {
  const m = missionShip(g, c);
  if (!m) return "";
  return `<h3>${esc(m.title)}</h3>${m.views?.herActs(m.j) ?? ""}<p class="m">${m.full}${m.repair ? ` Her damage is repaired from <button type="button" class="link" data-goto="engineering">Engineering</button>.` : ""}</p>`;
}

/**
 * Work begun alongside a find (encounters.ts salvageDerelict, missionplay.ts salvageHer and takeHerCargo): what came of it on the
 * HUD, and the hours it takes fast-forwarded, as a search is.
 */
export function salvageWork(r: { g: GameState; text: string; hours: number }, crew?: CrewMember[]): void {
  if (!r.text) return;
  if (crew) S.crew = crew;
  const k = r.hours > 0 ? lastTask(r.g) : undefined;
  // On the HUD too, as the bridge shows what came of things (a salvage only put a Hazard there).
  const g = (r.g.ship.hud ?? []).includes(r.text) ? r.g : withHud(r.g, [r.text]);
  writeGame(k && !fastForwarding(g).busy && !g.ship.combat ? fastForwardTask(g, k) : g, crew);
  showMessage(r.text, false, true);
}

/** Salvage's colour on the plots: a find adrift (encounters.ts Derelict). */
export const DERELICT_COLOUR = LOOKS.salvage.colour;

/**
 * What an encounter worked from Sensors came to (a beaten ship's prize, encounters.ts asEvent): the lines it
 * logged, and the hours of the work it started, for salvageWork.
 */
function eventWork(before: GameState, after: GameState): { g: GameState; text: string; hours: number } {
  const { lines, started } = cameOf(before, after);
  return { g: after, text: lines.join(" "), hours: Math.max(0, ...started.map((x) => x.hours)) };
}

/** What a prize on offer carries (the user's, 15 December 2026): her hold, lot by lot, and her safe. */
export function holdNote(o: PrizeOffer): string {
  const lots = o.cargo.map((x) => `${x.tons} t of ${x.name}`), all = andList(lots);
  return `<p class="m">Her hold: ${esc(all || (o.looted ? "emptied" : "empty"))}.${lostText(o.lost)} Her safe: ${o.purse ? `${cr(o.purse)}` : o.looted ? "emptied" : "empty"}.</p>`;
}

/** A prize on offer, for its panel: the prize crew who would sail her, and what she and her cargo are worth. */
export function prizeNote(o: PrizeOffer, party: readonly CrewMember[]): string {
  const tons = tonsOf(o.cargo), base = Math.round(o.cargo.reduce((t, x) => t + cargoBase(x), 0));
  const bounty = (o.pirates ?? 0) - (o.held ?? 0) - (S.game ? captivesIn(S.game, o) : 0);
  const share = prizeShare(S.game!, o), near = o.outlaw && S.game && S.universe ? nearestBase(S.game, S.universe) : null;
  const where = !o.outlaw ? "" : near ? `<p class="m">The nearest corsair base we know of is at ${esc(near.w.name)}, ${plural(near.pc, "parsec")} away.${corsairsHate(S.game!) ? ` <span class="loss">The corsairs hate us, and won't let us land.</span>` : ""}</p>` : `<p class="loss">We know of no corsair base to sell her at: a rumour or a Detailed Scan finds one.</p>`;
  return `${where}<p class="m">Prize crew: ${esc(andList(party.map((m) => m.name)))}. ${o.looted || !tons ? "" : "Loot her first for what our hold will carry, and she can still be taken. "}She's worth about ${cr(prizeWorth(o.value, o.condition, share))} to a ${o.outlaw ? "corsair base" : "prize court"}, and her cargo (${tons} t) about ${cr(base * share)} (${sharePct(share)} of its ${cr(base)} at base prices)${o.purse ? `; her safe's ${cr(o.purse)} is ours now` : ""}${o.pirates ? `; ${bounty ? `${bounty === 1 ? "one of her crew goes" : `${bounty} of her crew go`} for the bounty now, and ` : ""}she can go to any starport` : ""}.</p>${worseFor(S.game!, o.raid, "stolen") ? `<p class="loss">The attack on her is known. Take her, and the law counts it as a ship stolen (circumstances DM+2), however politely she gave in: that can bring hunters. Loot her and let her go, and it stays as it is.</p>` : ""}`;
}

/** Things that can be done with a ship, under a heading: the buttons, and what to know before pressing one. */
export interface ActGroup { title: string; acts: Act[]; note?: string }

/** A find picked at Sensors (encounters.ts Derelict; the user's, 12 December 2026): salvage her, or leave her be; and what she is. */
export function findOf(g: GameState, c: Contact, km: number): { group: ActGroup; html: string } | null {
  const d = derelictById(g, c.derelict);
  if (!d) return null;
  const why = besideFind(g, c.id, km), id = esc(d.id);
  // A ship that struck to us in a fight: a prize to take, or to loot.
  const ev = d.beaten, o = ev?.prizeOffer;
  if (ev && o) {
    const head = `<h3>${esc(ev.title)}</h3><p class="m">${esc(ev.text)}</p>`;
    const pw = why ?? prizeBar(g, S.crew, o);
    // Her crew, for a job that wants captives: they go aboard us as she is taken or looted (missionplay.ts captivesOff).
    const wanted = captivesIn(g, o);
    return { html: `${head}${wanted ? `<p class="m">${esc(captivesWanted(g)!.job.who)} wants captives: ${wanted} of her crew come${wanted === 1 ? "s" : ""} aboard us as we take her or loot her.</p>` : ""}${holdNote(o)}${pw ? "" : prizeNote(o, prizeCrewFrom(S.crew)!)}`, group: { title: "Prize", note: pw ?? undefined, acts: [
        { label: "Take her as a prize", data: `data-beatprize="${id}"`, why: pw },
        { label: "Loot her", data: `data-beatloot="${id}"`, why: why ?? (wanted ? null : o.looted ? "Looted already" : boardAndLoot(g, o).nothing ? (o.cargo.length ? "Our hold is full" : "She has nothing to take") : null) },
        ...(huntedFor(g, o) ? [{ label: "Destroy her", data: `data-beatsink="${id}"`, why }, { label: "Let her crew off, then destroy her", data: `data-beatsink="${id}" data-off="1"`, why, title: `They go in her boats. The law counts it as taking her, not as killing them${o.pirates ? "; there is no bounty on them" : ""}` }] : []),
        { label: "Let her go", data: `data-beatleave="${id}"` }] } };
  }
  const title = `<h3>Salvage: the ${esc(findName(d))}</h3>`, leave = { label: d.pod ? "Leave it" : "Leave her", data: `data-findleave="${id}"` };
  if (d.repairable) {
    const crewWhy = why ?? prizeBar(g, S.crew), party = prizeCrewFrom(S.crew);
    return { html: `${title}
      <p class="m">She can be repaired: crew her home and sell her at a starport (about ${cr(prizeWorth(d.value, 1 + d.dm / 10))}), or claim her, ${cr(claimWorth(d))} paid once the claim is registered at the starport here.</p>
      ${!crewWhy && party ? `<p class="m">Prize crew: ${esc(andList(party.map((m) => m.name)))}.</p>` : ""}`,
      group: { title: "Salvage", note: crewWhy ?? undefined, acts: [
        { label: "Crew her home", data: `data-findcrew="${id}"`, why: crewWhy }, { label: "Claim her", data: `data-findclaim="${id}"` }, leave] } };
  }
  const dm = salvageDM(d);
  return { html: `${title}
    <p class="m">${esc(cap(d.what))}, ${esc(d.hurt)}.${d.pod ? "" : ` Her tanks hold up to ${d.fuel} t and her hold ${d.hold} t: the most the Salvage table's fuel and cargo can come to.`}${d.pod || !d.hold ? "" : ` Our hold has room for <b>${holdRoom(g)} t</b>${holdRoom(g) ? "" : `<span class="loss">: any cargo in her will be left</span>`}.`}</p>
    <p class="note">The Salvage table (Core p156): once, 2D DM${signed(dm)}${dm > 0 ? ", at least 5" : ""}, D3 rolls on 8+; a Hazard ends the work and damages us. A 12 on a ship: she can be repaired.</p>`,
    group: { title: "Salvage", note: why ?? undefined, acts: [
      { label: d.pod ? "Take it aboard · 1 hour" : `Salvage her · ${hoursText(salvageHours(d))}`, data: `data-findwork="${id}"`, why }, leave] } };
}

/** The buttons of a find (findOf). */
export function wireDerelict(root: HTMLElement): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-findwork], button[data-findleave], button[data-findclaim], button[data-findcrew], button[data-beatloot], button[data-beatprize], button[data-beatsink], button[data-beatleave]")) b.addEventListener("click", () => {
    if (b.disabled || !S.game || !S.universe) return;
    const d = b.dataset, g0 = S.game, u = S.universe;
    // A beaten ship: put back as the encounter she was, and worked as one (encounters.ts asEvent).
    const beat = d.beatloot ?? d.beatprize ?? d.beatsink;
    if (beat) {
      const g1 = asEvent(pickOne(stopByFind(g0, u), beat), beat);
      if (!g1) { showMessage("She isn't there any more."); return; }
      if (d.beatloot) salvageWork(eventWork(g1, lootBeaten(g1, S.crew)));
      else if (d.beatsink) { const o = g1.ship.event!.prizeOffer!; if (d.off || confirmSink(o.name, worseFor(g1, o.raid, "destroyed"))) did(sinkBeaten(g1, !!d.off), (r) => salvageWork(eventWork(g1, r))); }
      else did(takeBeaten(g1, S.crew), (r) => salvageWork(eventWork(g1, r.g), r.crew));
      return;
    }
    // Left or claimed, an intercept of her ends where we are.
    if (d.beatleave) { const g1 = asEvent(stopByFind(g0, u), d.beatleave); if (g1) writeGame(ignoreEvent(g1)); return; }
    if (d.findwork) salvageWork(salvageDerelict(stopByFind(g0, u), d.findwork));
    else if (d.findleave) writeGame(leaveFind(stopByFind(g0, u), d.findleave));
    else if (d.findclaim) writeGame(claimFind(stopByFind(g0, u), d.findclaim));
    else if (d.findcrew) written(crewFind(stopByFind(g0, u), S.crew, d.findcrew));
  });
}

/** A lost ship's buttons (missionview.ts herActs), wherever they are: whether it was done, or undefined if it isn't one of them. */
export function workHer(d: DOMStringMap, g: GameState, u: Universe): boolean | undefined {
  if (d.herintercept) return written(interceptHer(g, S.crew, u, d.herintercept));
  if (d.takecrew) return written(takeHerCrew(stopBeside(g, u), S.crew, d.takecrew));
  if (d.takecargo) return did(takeHerCargo(stopBeside(g, u), d.takecargo), salvageWork);
  if (d.salvageher) return did(salvageHer(stopBeside(g, u), d.salvageher), salvageWork);
  if (d.crewher) return written(crewHer(stopBeside(g, u), S.crew, d.crewher, prizeCrewFrom(S.crew)));
  return undefined;
}

/** The buttons of a mission's ship (missionShip). */
export function wireMissionShip(root: HTMLElement): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-takecrew], button[data-takecargo], button[data-crewher], button[data-mopen], button[data-goto], button[data-herintercept], button[data-salvageher]")) b.addEventListener("click", () => {
    if (b.disabled) return;
    const d = b.dataset, g0 = S.game!, u = S.universe!;
    if (workHer(d, g0, u) !== undefined) return;
    if (d.mopen) { V.commsPanel = "black"; V.missionPick = d.mopen; switchTo("comms"); }
    else if (d.goto) switchTo(d.goto as StationId);
  });
}

/**
 * Where a chase of this ship has got to (the user's, 9 December 2026: dealing with a ship meant going back and forth
 * between Piloting and Sensors): what can be done next, what would end it, and the words. Drawn by chaseHtml on
 * Piloting and shipacts.ts on Sensors.
 */
export function chaseNow(g: GameState, c: Contact) {
  const tg = g.ship.target, isTarget = tg?.id === c.id && tg.at === g.at;
  if (!isTarget) return { target: { label: "Target her", data: `data-target="${esc(c.id)}"` } as Act, next: null, off: null, stage: undefined, before: "",
    after: `<p class="m">Her course from now on is fixed: she stays in our list, where she is, until she docks, lands or jumps out, or we drop her or set another course.${"mode" in c.place && c.place.mode === "docked" ? " She's docked at the highport: set an intercept once she's our target, and we wait off the port and follow her out when she undocks." : ""}</p>` };
  const { system, bodies, hr } = systemNow(g, S.universe!);
  const when = (h: number) => whenOf(later(now(g), Math.max(0, h - hr)));
  const ch = g.ship.chase, end = tg!.track.end, stage = ch?.stage;
  const ends = end.kind === "jump" ? `She jumps out at the limit ${when(end.at)}.` : end.kind === "dock" ? `She docks at ${esc(end.where ?? "the highport")} ${when(end.at)}.`
    : end.kind === "land" ? `She lands ${when(end.at)}.` : tg!.docked ? "She's docked at the highport. An intercept keeps station off the highport: nothing can be done to her while she's docked, and when she undocks we follow her."
    : "She stays where she is.";
  // The button for the next step (`next`), and what is said before and after it.
  let next: Act | null = null, before = "", after = "";
  if (!ch) {
    const blocked = chaseBlocked(g), us = ourState(g, system, bodies, tg!.track.frame), ic = blocked ? null : intercept(tg!.track, hr, us.p, us.v);
    const cant = blocked ?? (ic && "why" in ic ? ic.why : null);
    if (cant) { next = { label: "No intercept possible", data: "", why: cant }; after = `<p class="loss">${esc(cant)}.</p>`; }
    else {
      const { hours, rangeAt } = ic as { hours: number; rangeAt: number };
      next = { label: `Intercept · ${travelLabel(hours)}`, data: `data-intercept="1"` };
      after = `<p class="m">${rangeAt > 0 ? `Within range (${kmText(CHASE_RANGE_KM)}) ${when(hr + rangeAt)}: a time skip stops there. ` : ""}Beside her, matching her course, ${when(hr + hours)}.</p>`;
    }
  } else if (stage === "to-range") before = `<p>Intercepting: within range ${when((ch.start ?? hr) + (ch.rangeAt ?? 0))} (a time skip stops there), beside her ${when((ch.start ?? hr) + (ch.hours ?? 0))}.</p>`;
  else if (stage === "to-meet") before = `<p>Within range, closing to keep station beside her: there ${when((ch.start ?? hr) + (ch.hours ?? 0))}.</p>`;
  else if (stage === "alongside") {
    before = `<p>Keeping station on her, ${kmText(Math.hypot(...ch.off))} off.</p>`;
    next = { label: `Close in · ${travelLabel(closeHours(Math.hypot(...ch.off)))}`, data: `data-closein="1"` };
    after = `<p class="m">To a kilometre off.${c.derelict || nobodyAboard(g, c.id) ? "" : " She may not like it, and hail us."}</p>`;
  } else if (stage === "closing") before = `<p>Closing in on her.</p>`;
  else if (stage === "close") {
    // Met where she hailed us, there is still the last of the way to go.
    const km = Math.hypot(...ch.off);
    before = `<p>${km > 10 ? kmText(km) : "A kilometre"} off her, keeping station.</p>`;
    if (km > 10) next = { label: `Close in · ${travelLabel(closeHours(km))}`, data: `data-closein="1"` };
  }
  else if (stage === "hailed") before = `<p>She has hailed us, and waits for our answer.</p>`;
  const off: Act = ch ? { label: "Break off the chase", data: `data-chaseoff="1"` } : { label: "Drop the target", data: `data-targetdrop="1"` };
  return { target: null, next, off, stage, before, after: `${after}<p class="m">${ends}</p>` };
}

/** The chase controls for a ship picked on Piloting: target her; then intercept, close in, break off or drop her. */
export function chaseHtml(g: GameState, c: Contact): string {
  const { target, next, off, before, after } = chaseNow(g, c), act = target ?? next;
  return `${before}${act ? actButton(act) : ""}${after}${off ? `
    ${actButton(off, true)}
    <p class="m">Setting any other course gives her up too.</p>` : ""}`;
}

/** She hailed us as we closed in: her words, and our answers. Null if nobody has. */
export function hailNow(g: GameState): ActGroup & { words: string } | null {
  const ch = g.ship.chase, tg = g.ship.target;
  if (ch?.stage !== "hailed" || !tg) return null;
  const title = `The ${tg.name} hails us`, words = ch.hail ?? "";
  // A lost ship found (missionplay.ts): her crew want rescuing, not an encounter.
  if (lostShipJob(g, tg.id)) return { title, words, acts: [{ label: "We're here to help · close in", data: `data-answer="help"` }],
    note: "To a kilometre off her. Then take her crew or cargo aboard, or put a prize crew aboard to bring her in." };
  return { title, words, acts: [{ label: "Let her go", data: `data-answer="letgo"` }, { label: "Close in anyway", data: `data-closein="1"` }, { label: "Begin the encounter", data: `data-answer="encounter"` }],
    note: `Letting her go ends the chase here. Closing in takes us to a kilometre off her, where she is likelier to heave to if we demand it. The encounter is at Sensors, from where we are (${kmText(Math.hypot(...ch.off))}): hail her, demand she heave to, or open fire.` };
}

/** The same on Piloting. */
export function hailHtml(g: GameState): string {
  const h = hailNow(g);
  return h ? `<div class="event"><p class="world"><b>${esc(h.title)}</b></p><p>${esc(h.words)}</p>
    ${h.acts.map((a) => actButton(a, a.data.includes("letgo"))).join(" ")}
    <p class="m">${esc(h.note!)}</p></div>` : "";
}

/**
 * The buttons of a chase and a hail (chaseNow, hailNow). `after` redraws the panel; `onIntercept` follows an intercept just set
 * (Piloting frames the course); `onEncounter` follows our choosing the encounter (Piloting goes to Sensors).
 */
export function wireChase(root: HTMLElement, after: () => void, onIntercept?: (g: GameState) => void, onEncounter?: () => void): void {
  const act = (f: (g: GameState) => GameState | string) => {
    if (S.game!.ship.combat) return;
    const r = f(S.game!);
    if (typeof r === "string") { showMessage(r); return; }
    writeGame(r);
    after();
  };
  const on = (sel: string, f: (b: HTMLButtonElement) => void) => { for (const b of root.querySelectorAll<HTMLButtonElement>(sel)) b.addEventListener("click", () => { if (!b.disabled) f(b); }); };
  on("button[data-target]", (b) => act((g) => targetHer(g, S.crew, S.universe!, b.dataset.target!)));
  on("button[data-intercept]", () => act((g) => {
    const r = interceptTarget(g, S.crew, S.universe!);
    if (typeof r !== "string") onIntercept?.(r);
    return r;
  }));
  on("button[data-closein]", () => act((g) => closeIn(g, S.universe!)));
  on("button[data-chaseoff]", () => act((g) => breakOffChase(g, S.crew, S.universe!)));
  on("button[data-targetdrop]", () => act((g) => dropTarget(g, S.universe!)));
  on("button[data-answer]", (b) => {
    const how = b.dataset.answer;
    if (how === "help") act((g) => answerHer(g, S.universe!));
    else if (how === "letgo") act((g) => letHerGo(g, S.universe!));
    else if (how === "encounter") {
      const g = S.game!;
      if (!g.ship.target) return;
      V.sensorsTarget = g.ship.target.id;
      writeGame(meetHer(g));
      if (onEncounter) onEncounter(); else after();
    }
  });
}

/** Traffic: the system's shipping (traffic.ts), and what the sensors make of each contact from where the ship is. */
export function trafficHtml(u: Universe, here: World, g: GameState): string {
  const { system, bodies } = systemAtStart(g, u);
  const usAt = shipAt(g, system, bodies);
  const gNow = now(g), hr = clockHours(gNow);
  const list = contactsIn(u, here, bodies, gNow).map((c) => {
    const km = kmBetween(usAt, contactAt(g, c, system, bodies, hr));
    return { c, km, band: rangeBand(km), known: identified(c, km, g, S.crew) };
  }).sort(byRange(g));
  return `<h3 class="top">Traffic at ${esc(here.name)}</h3>
    <p class="m">Click a ship for what the sensors make of her.</p>
    ${list.length ? looksKey() : ""}
    ${list.length ? `<table class="trade traffic"><tr><th>Contact</th><th>Transponder</th><th class="num">Range</th><th>Sensor detail</th><th>Doing</th></tr>
      ${list.map(({ c, km, band, known }) => `<tr data-contact="${esc(c.id)}" class="${c.id === V.sensorsTarget ? "on" : ""}"><td>${contactName(g, u, here, c, known)}${known ? `<span class="m">${esc(classOf(c))}, ${c.tons} t</span>` : `<span class="m">${c.thrust ? `drive lit, ${c.thrust} G` : "drives cold"}</span>`}</td>
        <td>${c.transponder ? "on" : `<span class="loss">off</span>`}</td>
        <td class="num">${band}<span class="m">${kmText(km)}</span></td><td>${pictureOf(c, km, g, S.crew).level}</td><td>${known ? esc(c.mission) : "unknown"}</td></tr>`).join("")}</table>`
      : `<p class="note">No ships in the system.</p>`}
    <details class="why how"><summary>How this works</summary><p class="note">Traffic follows the trade routes (Far Trader's route classes: a minor route brings about a ship a day, a major one fifty) and gathers where the Core Rulebook says ships do: the main world and its highport, the jump limit, gas giants and belts (p155). Range bands and what the sensors make out at each are the Core Rulebook's (p160); making a ship out within 50,000 km is High Guard's check (p77), and a success shows her a level clearer. The traffic changes every six hours.</p></details>`;
}
