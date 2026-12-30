/**
 * What waits on the captain at Piloting: encounters, courts, searches, and being stranded.
 */
import { stopLoading } from "../shared/basedefence";
import { isBerthed } from "../shared/travel";
import { cameOf } from "../shared/shiplog";
import { cap, esc, possessive, cr, plural } from "../shared/text";
import type { GameState } from "../shared/game";
import { missionShipId } from "../shared/contactid";
import { areaRel, onSensors } from "../shared/missions";
import { scoutWorkHere, workBlock, startWork } from "../shared/scoutjobs";
import { siteById, siteLanding, sitesHere, type SiteJob } from "../shared/sitejobs";
import { siteStop } from "../shared/ground/siteraid";
import { searchDMs, searchSite, searchStop, searchText, TARGET_NAME } from "../shared/landing";
import { bodyByKey } from "../shared/bodies";
import { totalDM } from "../shared/skills";
import { triesAttack } from "../shared/law";
import { findLanding, planSite } from "./raidview";
import { TOO_FAR, besideBlock, running, areaCentre, inSearchArea, sweepBlock, uncovered, startSweep, takeBeaten, lootBeaten } from "../shared/missionplay";
import { S } from "./session";
import { V } from "./view";
import { show, showMessage, switchTo, current, did, written } from "./shell";
import { heightOver, hereOf } from "../shared/whereabouts";
import { sosHud, strandedWhy, sosTerms, plantHoursLeft, sendForTow, sendSos, towTerms } from "../shared/sos";
import { restartTrip, wildRiskOn } from "../shared/course";
import { sentenceText, serve, quash } from "../shared/trade/contraband";
import { courtAuth } from "../shared/favours";
import { favoursIn } from "../shared/honours";
import { payFine } from "../shared/trade/market";
import { mortgageState } from "../shared/mortgage";
import { hoursText, d6 } from "../shared/rules";
import { prizeBar, prizeCrewFrom, letPrizeGo } from "../shared/marque";
import { holdNote, prizeNote } from "./contacts";
import { handInPrize } from "./lawview";
import { answerDistress, findName, ignoreEvent, leaveFind } from "../shared/encounters";
import { startFight } from "../shared/fights";
import type { CrewMember } from "../shared/crew";
import { herKm, interceptFind, interceptHer, stopByFind } from "../shared/pursuit";
import { crewBack } from "../shared/tick";
import { withHud } from "../shared/hudlines";
import { fastForwardTo, fastForwardTask, lastTask } from "../shared/tasks";
import { fastForwarding } from "../shared/fastforward";
import { writeGame } from "../shared/store";
import type { Chart, Courses } from "./courses";

/** Stranded (sos.ts): Piloting's SOS, with what a rescue would take; once sent, how it stands. */
export const sosHtml = (g: GameState): string => {
  if (!S.universe) return "";
  const s = g.ship.sos;
  if (s) { const h = sosHud(g)!; return `<h3>${s.tow ? "A tow" : "SOS"}</h3><p>${esc(h.line)}.</p>${h.warn ? `<p class="loss">${esc(h.warn)}</p>` : ""}`; }
  const here = hereOf(S.universe, g), why = strandedWhy(g, S.universe, here);
  if (!why) return "";
  const t = sosTerms(g, S.universe, here);
  const alive = S.crew.some((m) => !m.dead && !m.away), near = towTerms(g, S.universe, here);
  const tow = near ? `<p>${esc(here.name)}'s port can have us towed in: alongside in ${plural(near.out, "day")}, and there ${plural(near.back, "day")} after. <b>${cr(near.cost)}</b>${g.ship.credits < near.cost ? ` <span class="loss">the account holds ${cr(g.ship.credits)}: it goes into debt</span>` : ""}</p>
    ${plantHoursLeft(g) < near.out * 24 && !g.ship.powerOut ? `<p class="loss">The plant's fuel runs out before then. Until she comes, everyone aboard takes 1D damage a day.</p>` : ""}
    <p><button type="button" class="act" id="tow-send" ${alive ? "" : `disabled title="Nobody aboard is alive to ask"`}>Pay for a tow</button></p>` : "";
  if (t.why || !t.port) return `<h3>Stranded</h3><p>${esc(why)}.</p>${tow}<p class="m">${esc(t.why ?? "")}</p>`;
  const soonest = 4 + t.leg, latest = 9 + t.leg, left = plantHoursLeft(g);
  const lasts = left === Infinity ? "" : left < 48 ? `${Math.floor(left)} hours` : `${Math.floor(left / 24)} days`;
  return `<h3>Stranded</h3><p>${esc(why)}.</p>${tow}
    <p>${tow ? "Or an" : "An"} SOS registers the ship with the transport company at ${esc(t.port.name)}, the nearest class A starport${t.dist ? ` (${plural(t.dist, "parsec")})` : ", in this system"}: that takes 1D+3 days. Then the ${t.tons.toLocaleString()} t ship they send takes ${t.leg} days to reach us, and ${t.leg} more to carry us there. Alongside in ${soonest} to ${latest} days.</p>
    <dl><dt>Her crew</dt><dd>${t.crew}: ${cr(t.wages)}</dd><dt>Life support</dt><dd>${cr(t.lifeSupport)}</dd>
      <dt>Fuel</dt><dd>${cr(t.fuel)} <span class="m">there and back</span></dd><dt>Company's fee</dt><dd>${cr(t.fee)}</dd>
      <dt>In all</dt><dd><b>${cr(t.cost)}</b>${g.ship.credits < t.cost ? ` <span class="loss">the account holds ${cr(g.ship.credits)}: it goes into debt</span>` : ""}</dd></dl>
    ${g.ship.powerOut ? `<p class="loss">The power is out already, since ${esc(g.ship.powerOut.since)}: everyone aboard takes 1D damage a day until she comes, and few last ten days of it.</p>`
      : lasts && left < latest * 24 ? `<p class="loss">The plant's fuel lasts ${lasts}${left < soonest * 24 ? ": it runs out before the rescue can come" : ": the rescue may come after it runs out"}. Then the power fails, and everyone aboard takes 1D damage a day until she comes: few last ten days of it.</p>` : lasts ? `<p class="m">The plant's fuel lasts ${lasts}.</p>` : ""}
    <p><button type="button" class="act danger" id="sos-send" ${alive ? "" : `disabled title="Nobody aboard is alive to send it"`}>Send an SOS</button></p>
    <p class="m">While we wait, ${mortgageState(g).paidOff ? "" : "the mortgage, "}salaries and maintenance still fall due, cargo and passengers' deadlines still run, and pirates may still find us.</p>`;
};

/** What waits on the captain here: an encounter or what came of the last, a court's sentence, and a search to make. */
/** The prize crews of the ships held before and not now: a power has taken back its own. */
const prizesLost = (before: readonly { crew: string[] }[], next: GameState): string[] =>
  before.filter((p) => !(next.ship.prizes ?? []).some((x) => x === p)).flatMap((p) => p.crew);

export function eventsHtml(c: Chart, q: Courses): string {
  const { u, main, g, loc, trip, shipAt, here, bodies, system, highport } = c;
  const { go, canLand } = q;
  // An encounter waiting on the captain (encounters.ts): answer or salvage, or leave it.
  const ev = g.ship.event;
  // A find on the sensors (a derelict, a pod): the notice asks what to do with her, Close in or Leave her (the user's,
  // 14 December 2026), so a sighting is never just waved away with OK; she stays on the sensors either way until chosen.
  const find = V.eventResult?.find ? (g.ship.derelicts ?? []).find((d) => d.id === V.eventResult!.find && d.at === g.at) : undefined;
  // Her notice goes once she's no longer here to deal with: left behind by a jump (playtest: still asking at Narsil, and
  // "Close in" did nothing), salvaged, or left.
  // And any result goes once a fight begins: it was left up through the next one (the second outlaw run).
  if (V.eventResult && ((V.eventResult.find && !find) || g.ship.combat)) V.eventResult = null;
  const resultHtml = !ev && V.eventResult ? `<div class="event"><p class="world"><b>${esc(V.eventResult.title)}</b></p>
    ${V.eventResult.lines.map((l) => `<p>${esc(l)}</p>`).join("")}
    ${find ? `<button type="button" class="act" id="ev-closein"${isBerthed(loc) ? ` disabled title="From a berth: lift off or undock first"` : ""}>Close in on the ${esc(findName(find))}</button> <button type="button" class="small" id="ev-leavefind">Leave ${find.pod ? "it" : "her"}</button>`
      : `<button type="button" class="small" id="ev-ok">OK</button>`}${V.eventResult.until !== undefined ? ` <span class="m">The clock moves on to the end of the ${esc(V.eventResult.work ?? "work")}${V.eventResult.hours ? `, ${hoursText(V.eventResult.hours)}` : ""}.</span>` : ""}</div>` : "";
  const eventHtml = resultHtml + (ev ? `<div class="event"><p class="world"><b>${esc(ev.title)}</b></p><p>${esc(ev.text)}</p>
    ${ev.prizeOffer ? (() => { const why = prizeBar(g, S.crew, ev.prizeOffer); return `<button type="button" class="act" id="ev-takeprize" ${why ? `disabled title="${esc(why)}"` : ""}>Take her as a prize</button>
      <button type="button" class="act" id="ev-loot" ${ev.prizeOffer.looted ? `disabled title="Looted already"` : ""}>Loot her</button>${holdNote(ev.prizeOffer)}${why ? `<p class="note">${esc(why)}.</p>` : prizeNote(ev.prizeOffer, prizeCrewFrom(S.crew)!)}`; })()
    : `<button type="button" class="act" id="ev-answer">Answer it</button>`}
    <button type="button" class="small" id="ev-ignore">${ev.prizeOffer ? "Let her go" : "Ignore it"}</button></div>` : "");
  // Caught with contraband (contraband.ts): the court's sentence, a choice where it gives one.
  const ct = g.ship.court;
  const courtHtml = ct ? `<div class="event court"><p class="world"><b>Before ${possessive(esc(ct.where))} court</b></p>
    <p>${triesAttack(ct) ? `${esc(ct.how)}, for ${esc(ct.what)}. ${esc(cap(ct.crime ?? "piracy"))}: ${esc(ct.roll)}.` : `${esc(ct.how)} and found ${esc(ct.what)}, now seized. Smuggling: ${esc(ct.roll)}.`}</p>
    <p>${ct.options.length > 1 ? "The court lets us choose:" : "The sentence:"}</p>
    ${ct.options.map((s, i) => `<button type="button" class="${s.k === "fine" || s.k === "dismissed" || s.k === "exile" || s.k === "prison" ? "act" : "small danger"}" data-icon="⚖️" data-serve="${i}" ${trip ? "disabled title=\"Heard once the ship has stopped\"" : ""}>${esc(sentenceText(s, ct.where))}</button>`).join(" ")}
    ${triesAttack(ct) && ct.options.every((s) => s.k !== "dismissed") ? `<p class="note">Whichever it is, serving it settles this crime: it comes off the record, with the Warning over it${ct.options.some((s) => s.k === "exile") ? ". Exile is for good" : ""}.</p>` : ""}
    ${ct.options.some((s) => s.k === "fine" && s.cr > g.ship.credits) ? `<p class="note">A fine the account can't cover leaves it overdrawn.</p>` : ""}${quashHtml(g, u, !!trip)}</div>` : "";
  // A search and rescue's area here (missionplay.ts): go there, and search it as Lie in wait is offered at Sensors.
  const searchHtml = running(g).filter((p) => p.mission.rescue?.at === g.at && !p.mission.rescue.found).map((p) => {
    const r = p.mission.rescue!, c = areaCentre(r, bodies, areaRel(u, here, r));
    const inArea = !trip && inSearchArea(r, c, shipAt), why = sweepBlock(g, p, inArea);
    const anchor = bodies.find((b) => b.key === (r.mode === "clear" ? main?.key : r.body)) ?? main;
    const goThere = c && anchor && !inArea && !g.ship.combat ? go({ mode: "space", body: anchor.key, x: c.x, y: c.y, rel: { x: c.x - anchor.x, y: c.y - anchor.y } }, `Go to the search area for the ${esc(r.ship.name)}`) : "";
    const left = uncovered(r).length;
    return `<h3 class="mission-head">Search: the ${esc(r.ship.name)}</h3>
      <p class="m">${possessive(esc(p.who))} mission. Lost ${esc(r.where)}: ${left} of ${r.patches} patches still to search, shaded on the map.</p>
      ${goThere}
      <div class="acts"><button type="button" class="act" data-sweep="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Search the area · 1D hours</button></div>
      <p class="note">${why ? `${esc(why)}. ` : ""}One sweep is Analysing Sensor Data: Average (8+) Electronics (sensors), INT, with the sensors' DM. Success covers a patch, Effect 4+ two.</p>`;
  }).join("");
  // Found: where she is dealt with, and the way to her (play-test, 28 December 2026: Piloting said no more of her).
  const foundHtml = running(g).filter((p) => p.mission.rescue?.at === g.at && onSensors(p.mission.rescue)).map((p) => {
    const why = besideBlock(g, p, herKm(g, u, p)), far = why?.startsWith(TOO_FAR);
    return `<h3 class="mission-head">Found: the ${esc(p.mission.rescue!.ship.name)}</h3>
      <p class="m">${possessive(esc(p.who))} mission. ${why ? `${esc(why)}.` : "We are beside her."} What can be done for her, or with her, is at Sensors.</p>
      <div class="acts">${far ? `<button type="button" class="act" data-tofound="${esc(p.id)}">Intercept her</button> ` : ""}<button type="button" class="${far ? "small" : "act"}" data-foundsensors="${esc(p.id)}">See to her at Sensors</button></div>`;
  }).join("");
  // The Scouts' beacon and watch jobs here (scoutjobs.ts): their work, started from here.
  const scoutHtml = scoutWorkHere(g).map((p) => {
    const m = p.mission, why = workBlock(g, p, system, bodies), beacon = m.kind === "beacon";
    return `<h3 class="mission-head">${beacon ? "The hazard beacon" : `Watch on ${esc(m.toName)}`}</h3>
      <p class="m">${possessive(esc(p.who))} job. ${beacon ? "The beacon is at the jump limit: stop clear of the jump shadows to work on it." : `${m.watch} days in orbit round ${esc(m.toName)}, the ship held there until it is done.`}</p>
      <div class="acts"><button type="button" class="act" data-scoutwork="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>${beacon ? "Service the beacon · 1D hours" : `Keep watch · ${m.watch} days`}</button></div>
      <p class="note">${beacon ? "Average (8+) Electronics or Mechanic, EDU, by the best aboard; a failure costs the hours, and it can be tried again." : `Report the watch at a ${p.station ?? "scout"} base afterwards.`}</p>`;
  }).join("");
  // A safe place to set down near it, looked for first (landing.ts searchSite).
  const siteSearch = (id: string, s: SiteJob): string => {
    if (s.searched?.safe) return `<p class="note">Safe site found ${esc(s.searched.safe)} off.</p>`;
    const why = searchStop(g, heightOver(g, system, bodies, bodyByKey(bodies, s.body)!)), dm = totalDM(searchDMs(g, S.crew, s.searched?.times).dms);
    return `<p><button type="button" class="small" data-site-search="${esc(id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Search for a safe site</button> <span class="m">${s.searched?.none ? `Last time, ${esc(s.searched.none)}. ` : ""}${why ? `${esc(why)}.` : `${searchText(dm)}: found, the landing is Routine (6+), and nobody is hurt by a bad one.`}</span></p>`;
  };
  // Jobs done on foot here (sitejobs.ts): how to get there, and going in.
  const siteHtml = sitesHere(g).map((p) => {
    const s = p.site, b = bodyByKey(bodies, s.body), why = siteStop(g, S.crew, p, bodies), out = siteLanding(s), there = !why;
    if (!b) return "";
    if (s.from === "wild" && !out) void findLanding(p, b, system);
    const way = there || g.ship.raid || trip ? "" : s.from === "orbit" ? go({ mode: "orbit", body: b.key }, `Go ${s.belt ? "to" : "into orbit round"} ${esc(b.name)}`)
      : s.from === "wild" ? (out ? go(out, `Land ${s.searched?.safe ? "at the safe site the sensors found" : "out"} near ${esc(s.name)} (${TARGET_NAME[out.spot!.target]}${s.searched?.safe ? "" : `: ${wildRiskOn(g, S.crew, S.universe!, b.key, out.spot!.target)}`})`) + siteSearch(p.id, s) : `<p class="note">Looking for somewhere near it to set down.</p>`)
      : `${canLand(b) ? go({ mode: "landed", body: b.key }, `Land at ${esc(b.name)} starport`) : ""}${highport ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport.name)}`) : ""}`;
    return `<h3 class="mission-head">${p.p ? `${esc(p.p.mission.text)}: ${esc(s.name)}` : `Ruins on ${esc(b.name)}`}</h3>
      <p class="m">${p.p ? `${possessive(esc(p.p.who))} job, on foot` : "Found by our own scan. Go in on foot for what is in there"}${s.from === "orbit" ? ", from alongside it in orbit" : s.from === "wild" ? `, out in the wilds of ${esc(b.name)}` : `, from ${possessive(esc(b.name))} starport`}.</p>
      ${way}
      <div class="acts"><button type="button" class="act" data-site-plan="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Choose who goes</button></div>`;
  }).join("");
  return courtHtml + eventHtml + searchHtml + foundHtml + scoutHtml + siteHtml;
}

/** An Admiral's favour held in the court's polity (favours.ts, honours.ts): the button that has the case quashed. */
function quashHtml(g: GameState, u: Chart["u"], underWay: boolean): string {
  const ct = g.ship.court, auth = ct ? courtAuth(ct, u) : null, n = auth ? favoursIn(g, auth) : 0;
  if (!ct || !n) return "";
  return `<p><button type="button" class="act" id="ev-quash" ${underWay ? `disabled title="Heard once the ship has stopped"` : ""}>Call in an Admiral's favour (${n} held)</button>
    <span class="m">the case quashed: no sentence${triesAttack(ct) ? ", and the attack it tried struck off the record" : ""}</span></p>`;
}

/** Their buttons, and the SOS's. */
export function wireEvents(side: HTMLElement, c: Chart): void {
  const { u, here } = c;
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-site-search]")) b.addEventListener("click", () => {
    const g = S.game!, s = siteById(g, b.dataset.siteSearch!)?.site, body = s && bodyByKey(c.bodies, s.body);
    if (s && body && s.x !== undefined && s.y !== undefined) written(searchSite(g, S.crew, body, { x: s.x, y: s.y, searches: s.searched?.times }));
  });
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-site-plan]")) b.addEventListener("click", () => planSite(b.dataset.sitePlan!));
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-scoutwork]")) b.addEventListener("click", () => {
    did(startWork(S.game!, S.crew, b.dataset.scoutwork!, c.system, c.bodies), (r) => {
      // Only waiting, as a sweep is: started fast-forwarded.
      const k = lastTask(r.g);
      writeGame(k && !fastForwarding(r.g).busy && !r.g.ship.combat ? fastForwardTask(r.g, k) : r.g);
      showMessage(r.text, false);
    });
  });
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-tofound]")) b.addEventListener("click", () => written(interceptHer(S.game!, S.crew, u, b.dataset.tofound!)));
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-foundsensors]")) b.addEventListener("click", () => { V.sensorsTarget = missionShipId(b.dataset.foundsensors!, "lost"); V.sensorsSheet = "traffic"; switchTo("sensors"); });
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-sweep]")) b.addEventListener("click", () => {
    did(startSweep(S.game!, S.crew, b.dataset.sweep!), (r) => {
    // A sweep starts fast-forwarded, as mining does (the user's, 12 December 2026): its hours are only waiting.
    const k = lastTask(r.g);
    writeGame(k?.sweep && !fastForwarding(r.g).busy && !r.g.ship.combat ? fastForwardTask(r.g, k) : r.g);
    showMessage(r.text, false);
    });
  });
  side.querySelector<HTMLButtonElement>("#ev-answer")?.addEventListener("click", () => settleEvent((g) => answerDistress(g, (x) => startFight(x, S.crew, u, 7, { range: "close", cause: "A pirate's trap", surprise: true }))));
  // Stranded: the SOS sent (sos.ts), charged now.
  side.querySelector<HTMLButtonElement>("#sos-send")?.addEventListener("click", () => {
    const g = S.game!, here = hereOf(u, g);
    if (!strandedWhy(g, u, here) || !confirm(`Send an SOS?\n\n${cr(sosTerms(g, u, here).cost)} is taken from the account now, and she is a week or more coming.`)) return;
    if (did(sendSos(g, u, here, d6), (r) => writeGame(withHud(r.g, r.lines)))) show("piloting");
  });
  side.querySelector<HTMLButtonElement>("#tow-send")?.addEventListener("click", () => {
    const g = S.game!;
    if (did(sendForTow(g, u, hereOf(u, g)), (r) => writeGame(withHud(r.g, r.lines)))) show("piloting");
  });
  side.querySelector<HTMLButtonElement>("#ev-loot")?.addEventListener("click", () => settleEvent((g) => lootBeaten(g, S.crew)));
  side.querySelector<HTMLButtonElement>("#ev-takeprize")?.addEventListener("click", () => {
    did(takeBeaten(S.game!, S.crew), (r) => { S.crew = r.crew; settleEvent(() => r.g, r.crew); });
  });
  side.querySelector<HTMLButtonElement>("#ev-ignore")?.addEventListener("click", () => settleEvent(ignoreEvent));
  // A find's notice: intercept her (targeted, as Sensors would), or leave her adrift.
  side.querySelector<HTMLButtonElement>("#ev-closein")?.addEventListener("click", () => {
    const r = interceptFind(S.game!, S.crew, u, V.eventResult?.find ?? "");
    if (typeof r === "string") { showMessage(r); return; }
    V.eventResult = null;
    writeGame(r);
    show(current);
  });
  side.querySelector<HTMLButtonElement>("#ev-leavefind")?.addEventListener("click", () => {
    const id = V.eventResult?.find ?? "";
    V.eventResult = null;
    writeGame(leaveFind(stopByFind(S.game!, u), id));
    show(current);
  });
  side.querySelector<HTMLButtonElement>("#ev-ok")?.addEventListener("click", () => {
    // The time the work takes passes now: the clock fast-forwards to its end (if it is still going).
    const until = V.eventResult?.until;
    V.eventResult = null;
    if (until !== undefined && S.game?.ship.busy && !S.game.ship.combat) writeGame(fastForwardTo(S.game, until));
    show(current);
  });
  for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-serve]")) {
    btn.addEventListener("click", () => {
      const c = S.game!.ship.court, s = c?.options[Number(btn.dataset.serve)];
      if (!c || !s) return;
      const final = s.k === "years" || s.k === "life" || s.k === "death";
      if (!confirm(`${sentenceText(s, c.where)}?${final ? "\n\nThis ends the game: the ship's story is over." : s.k === "exile" ? `\n\nThe ship can never dock or land at ${c.where} again.${(S.game!.ship.faults ?? []).some((f) => f.kind === "jdrive") ? " With her jump drive out she can't leave by herself either: a call for help can bring a tow to another world." : ""}` : s.k === "prison" ? "\n\nThe months pass at once, the ship impounded; wages, maintenance and life support, the mortgage and any berthing keep running." : ""}`)) return;
      // A power taking back its own ships (trade/contraband.ts reclaim): their prize crews come back aboard.
      const before = S.game!.ship.prizes ?? [], next = serve(S.game!, Number(btn.dataset.serve), S.universe ?? undefined);
      writeGame(next, crewBack(S, prizesLost(before, next)));
    });
  }
  // The case quashed by an Admiral's favour (trade/contraband.ts quash): a power taking back its own ships, their prize crews come back aboard.
  side.querySelector<HTMLButtonElement>("#ev-quash")?.addEventListener("click", () => {
    if (!confirm("Call in an Admiral's favour to have the case quashed?")) return;
    const before = S.game!.ship.prizes ?? [];
    did(quash(S.game!, u), (next) => writeGame(next, crewBack(S, prizesLost(before, next))));
  });
  side.querySelector("#stoploading")?.addEventListener("click", () => { if (S.game) written(stopLoading(S.game)); });
  side.querySelector<HTMLButtonElement>("#payfine")?.addEventListener("click", () => {
    written(payFine(S.game!));
  });
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-prizecourt]")) b.addEventListener("click", () => {
    handInPrize(u, here, b.dataset.prizecourt!);
  });
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-prizego]")) b.addEventListener("click", () => {
    written(letPrizeGo(S.game!, S.crew, b.dataset.prizego!));
  });
}

/** Deal with the encounter. */
const settleEvent = (f: (g: GameState) => GameState, crew?: CrewMember[]) => {
  const before = restartTrip(S.game!, S.universe!), ev = before.ship.event;
  const next = f(before);
  // What came of it, from the lines it added to the log: shown at Piloting until it is dismissed.
  const { lines, started } = cameOf(before, next);
  // The work it started (salvaging, securing a prize...): OK fast-forwards to its end.
  const work = started.length ? { until: Math.max(...started.map((x) => x.startH + x.hours)), work: started.map((x) => x.label.toLowerCase()).join(" and "), hours: Math.max(...started.map((x) => x.hours)) } : {};
  if (ev && lines.length) V.eventResult = { title: ev.title, lines, ...work };
  writeGame(next, crew);
  if (S.game!.ship.combat && current !== "sensors") switchTo("sensors");
};
