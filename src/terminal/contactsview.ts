/**
 * Comms' Contacts tab: asking round, missions, offers, rumours and the black market, and what is picked in full.
 */
import { ruinWordDone } from "../shared/ruins";
import { patronOf } from "../shared/byid";
import { signed, esc, cr, plural, possessive } from "../shared/text";
import type { GameState } from "../shared/game";
import { dayOf } from "../shared/calendar";
import { contactAt, FIXER } from "../shared/trade/contraband";
import { S } from "./session";
import { canTrade, TIP_DM } from "../shared/trade/market";
import { baseRumourDisproved } from "../shared/corsair";
import { baseWorkDM, scoutsAtNaval, servesIn, stationHere } from "../shared/bases";
import { astroTarget } from "./astrogation";
import { routeStopsOf } from "../shared/route";
import { V } from "./view";
import { workHand, workTries, workDM, WORK_TARGET, serviceStanding, patronsNow, cannotTake, CONTACT_DAYS, takeJob, declineJob, navalPatronAt, servicePatronAt, corsairPatronAt, patronAt, rumourAt } from "../shared/patrons";
import { berthsOf } from "../shared/trade/passengers";
import { askRound, nobodyToAsk } from "../shared/askround";
import { companyText, jobMatch } from "../shared/ground/company";
import { chance as chance2D } from "../shared/skills";
import { moraleDM } from "../shared/payroll";
import { workHer } from "./contacts";
import { HONOUR_AT, jobsIn, levelIn, TOGETHER, type Service } from "../shared/honours";
import { authorityOf, polityName } from "../shared/polity";
import type { Universe } from "../shared/universe";
import { honourTitle } from "../shared/law";
import { regularsHere, callBlock, spentThisMonth, regularDM, regularPay, reportOutlook, reportMission, callOn, giveUpJob, heroCallDM, type Regular } from "../shared/missionplay";
import { inPort } from "../shared/ashore";
import { whoCalls } from "../shared/calls";
import { baseMark, missionViews } from "./missionview";
import { herKm } from "../shared/pursuit";
import { show, switchTo, written } from "./shell";
import { applyForMarque, MARQUE_FEE } from "../shared/marque";
import { corsairNameHtml, marqueAsk } from "./lawview";
import { atStation } from "./atstation";
import { crewBack } from "../shared/tick";
import { farOut } from "../shared/jumping";
import type { CrewMember } from "../shared/crew";
import { doing } from "../shared/tasks";
import { writeGame } from "../shared/store";
import type { Dealings } from "./dealings";
import { blackHtml } from "./blackview";
import { corsairsShun } from "../shared/corsairstanding";

/** The marks by the missions: what is on the route (the course plotted, or the system picked in Astrogation), and each drawn from the same templates (missionview.ts). */
function missionsOf(d: Dealings) {
  const { routeStops, g, u } = d;
  // A system on the route (the course plotted, or the system picked in Astrogation): its name in green.
  const routeSet = new Set(routeStops.map((w) => w.at));
  // A place: a link that opens Astrogation on it.
  const place = (at: string, name: string) => `<button type="button" class="link${routeSet.has(at) ? " on-route" : ""}" data-astro="${esc(at)}" title="Open in Astrogation">${esc(name)}</button>`;
  // Every mission drawn from the same templates (missionview.ts).
  const mv = missionViews({ g, crew: S.crew, esc, place, onRoute: (at) => routeSet.has(at), world: (at) => u.byHex.get(at), herKm: (p) => herKm(g, u, p) });
  return { routeSet, place, mv };
}

const box = (legend: string, html: string, note = "") => `<fieldset class="group"><legend>${legend}${note ? ` <span class="m">${note}</span>` : ""}</legend>${html}</fieldset>`;

/** A naval or scout regular's jobs, and all their service's contacts' there, toward our next honour with it (honours.ts): " 4 of 10 jobs, or 13 of 20 for all our Navy contacts in the Sword Worlds, for Friend of the Navy." */
function honourText(g: GameState, u: Universe, r: Regular): string {
  const service = servesIn(r), w = u.byHex.get(r.at);
  if (!service || !w) return "";
  const { id } = authorityOf(w), level = levelIn(g, u, id, service), next = HONOUR_AT[level];
  return next ? ` ${r.done} of ${next} jobs, or ${jobsIn(g, u, id, service).all} of ${next * TOGETHER} for all our ${service === "naval" ? "Navy" : "Scout"} contacts in ${esc(polityName(id, u))}, for ${honourTitle(service, level + 1)}.` : ` ${plural(r.done, "job")}: ${honourTitle(service, level)}.`;
}

/** Asking round the startown for work and rumours (patrons.ts): Carouse or Streetwise, Average (8+), 1D hours. */
function askHtml(d: Dealings): string {
  const { atBase, station, trading, g, u, here } = d;
  if (!trading && !station) return `<p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to ask round for work and rumours." : `${esc(here.name)} has no starport: nobody to ask.`}</p>`;
  const hand = workHand(inPort(g, S.crew)), tries = workTries(g, here), asking = doing(g, "ask");
  const bdm = baseWorkDM(g, S.crew), unpaid = moraleDM(g), chanceNow = chance2D(workDM(g, here, S.crew) + bdm.dm + unpaid, WORK_TARGET);
  // Our standing with the service here (patrons.ts serviceStanding): the DMs on its table, Effect and the one we know aside.
  const standingText = (service: Service, lead: string, one: string) => {
    const st = serviceStanding(service, u, g, here, S.crew), total = st.reduce((t, x) => t + x.dm, 0);
    return `<p class="m">${lead}. Our standing with them: ${st.length ? `${st.map((x) => `${esc(x.label)} ${signed(x.dm)}`).join(", ")}; DM${signed(total)}` : "nothing yet, DM+0"} on 2D, more for a good Effect asking round or ${one} we know (Help).</p>`;
  };
  // What the last ask here found (the log's line for it).
  const last = (g.ship.log ?? []).find((l) => l.includes(`Asking round at ${here.name}`));
  // Regulars here (missionplay.ts): called on directly, no check.
  const regs = regularsHere(g, here.at, stationHere(g) ?? "port");
  const regsHtml = regs.length ? `<h3>Regulars</h3>${regs.length > 1 ? `<p class="m">One call is ours to make. Each more at the same time takes one of the crew with a skill for it at 1 or better, out until it is over: Diplomat, Admin or Leadership for the services; Broker, Admin, Diplomat or Persuade for business and officials; Streetwise, Deception or Carouse for the rest.</p>` : ""}${regs.map((r) => { const goes = whoCalls(g, S.crew, r), why = callBlock(g, r, u, goes), hero = heroCallDM(g, r, u);
    // Nothing more from them this month (called on already, or nothing to give): the whole entry greys out (the user's).
    return `<p${spentThisMonth(g, r, u) ? ` class="spent"` : ""}><button type="button" class="small" data-callon="${esc(r.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Call on ${esc(r.who)}${baseMark(r, r.done)} · 1D hours</button>
      <span class="m">${why ? "" : goes === "us" ? "" : `<b>${esc(goes!.name)} would go.</b> `}${esc(r.title)}: ${plural(r.done, "mission")} done for them since ${r.since}. No check: work on 1D 4+${r.done > 1 ? ` (DM+${regularDM(r)} for the missions done)` : ""}${hero ? ` (DM+${hero}, a hero here)` : ""}${r.done >= 3 ? `, at ${regularPay(r.done)} times the pay` : ""}, else news on 1D 4+. Once a month, or again at once after a job done for them.${honourText(g, u, r)}</span></p>`; }).join("")}` : "";
  return `${last ? `<p class="m">Last time: ${esc(last.replace(/^\S+ /, ""))}</p>` : ""}
    ${station === "naval" ? standingText("naval", "Naval Intelligence gives bigger jobs to ships it trusts", "an officer") + (scoutsAtNaval(u, here) ? standingText("scout", "The scouts here work out of the naval base, and a contact may be one of theirs instead", "a surveyor") : "") : station === "scout" ? standingText("scout", "The news comes in through a scout base, and the Scout Service gives bigger jobs to ships it trusts", "a surveyor") : ""}
    <p><button type="button" class="act" id="ask-round" ${nobodyToAsk(g, here) ? `disabled title="Nobody lives on ${esc(here.name)}: there is nobody to ask"` : asking ? `disabled title="Already asking round"` : ""}>Ask round for work and rumours · 1D hours</button>
      <span class="m">${esc(hand.name)}, ${esc(hand.skill)} ${signed(hand.dm)}${tries ? `, −${tries} for the tries here this month` : ""}${bdm.dm ? `, +${bdm.dm} ${esc(bdm.why)}` : ""}${unpaid ? `, −${-unpaid} for the crew unpaid` : ""}: ${Math.round(chanceNow * 100)}% to hear something worth knowing; ${atBase && corsairsShun(g) ? "rumours only, no work: the corsairs dislike us" : "a good result (Effect 2+) turns up a patron with a job too"}.</span></p>
    <p class="m">${esc(companyText(g, S.crew))}</p>
    ${regsHtml}`;
}

/**
 * Contacts (the user's layout, 4 December 2026): asking round, the missions taken, the offers, the rumours and the
 * black market, each in a group box; the right panel the mission or offer picked, in full (contactsSide).
 */
export function contactsHtml(d: Dealings): string {
  const { atBase, station, trading, stationName, g, u, here } = d;
  const askWhere = atBase ? "at the corsair base" : station ? `at ${esc(here.name)} ${esc(stationName)}` : trading ? `at ${esc(here.name)}` : "";
  const today = dayOf(g.date), rooms = berthsOf(g, S.crew).freeRooms;
  const { routeSet, place, mv } = missionsOf(d), black = blackHtml(d);
  const patronsAll = patronsNow(g);
  const taken = patronsAll.filter((p) => p.taken).sort((a, b) => Number(!!a.done) - Number(!!b.done) || dayOf(b.taken!) - dayOf(a.taken!));
  const offers = patronsAll.filter((p) => !p.taken && !p.done).sort((a, b) => dayOf(b.met) - dayOf(a.met));
  const missionsHtml = taken.map((p) => mv.card(p, V.missionPick === p.id)).join("");
  const offersHtml = offers.map((p) => { const why = cannotTake(g, p, rooms);
    const act = g.at === p.at ? `<button type="button" class="small" data-takejob="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Take the job</button> <button type="button" class="small" data-declinejob="${esc(p.id)}">Turn it down</button>${why ? ` <span class="m">${esc(why)}.</span>` : ""}`
      // Not taken yet (the user's, 4 December 2026): say so plainly, so it isn't mistaken for a job under way.
      : `<span class="loss">Not taken: nothing for it is aboard.</span> <span class="m">Take it at ${esc(mv.metAt(p)).replace(esc(p.where), place(p.at, p.where))} (Comms, Contacts) by ${p.until}.</span>`;
    return mv.offer(p, V.missionPick === p.id, act); }).join("");
  // A base rumour disproved (every world and moon scanned closely, no base) drops out of the list; Admin > Law still
  // shows it as "searched: none found" (the user's pick 27.1a, 15 December 2026).
  const rumours = (g.ship.rumours ?? []).filter((r) => (!r.until || dayOf(r.until) >= today) && !(r.kind === "base" && ((g.ship.corsairs ?? []).some((f) => f.at === r.about) || baseRumourDisproved(g, u, r.about))) && !(r.kind === "ruins" && ruinWordDone(g, r)))
    .sort((a, b) => dayOf(b.heard) - dayOf(a.heard));
  const rumourHtml = rumours.map((r) => `<div class="contact rumour"><button type="button" class="forget" data-forget="${esc(r.id)}" title="Forget this rumour" aria-label="Forget this rumour">×</button><b${routeSet.has(r.about) ? ` class="on-route" title="On your route"` : ""}>${esc(u.byHex.get(r.about)?.name ?? r.about)}${routeSet.has(r.about) ? ` <span class="m">on your route</span>` : ""}</b><span class="m">Heard at ${esc(r.where)}, ${r.heard}</span><p>${esc(r.text)}${r.kind === "ruins" ? ` ${esc(farOut(g, u, r.about, (b) => b.seed === r.seed) ?? "")}` : ""}${r.kind === "market" ? ` <span class="m">DM+${TIP_DM} on the ${r.side === "sell" ? "sale" : "purchase"} roll there until ${r.until}.</span>` : r.kind === "port" ? ` <span class="m">Until ${r.until}.</span>` : ""}</p></div>`).join("");
  return box("Asking round", askHtml(d), askWhere)
    + box("Missions", missionsHtml || `<p class="note">None taken. A finished mission stays here a while with how it ended.</p>`)
    + box("Offers", offersHtml || `<p class="note">None yet: ask round in port, or at a naval or scout base, for work. An offer stays open until we jump, for up to ${CONTACT_DAYS} days.</p>`, offersHtml ? "pick one for its details" : "")
    + box("Rumours", rumourHtml || `<p class="note">None heard yet: ask round in port, or keep an ear open.</p>`)
    + box("Black market", black.top + black.bottom);
}

/**
 * Asking for a letter of marque at a naval base: at the top of the side panel on every Comms tab, Contacts too (the
 * user's, 16 December 2026: on Contacts, where the naval base's work is, it was nowhere to be seen).
 */
export const marqueSide = (d: Dealings): string => (d.station === "naval" ? marqueAsk(d.g, d.u, d.here) : "");

/** On Contacts, the right panel: the mission or offer picked, in full; with none picked, the black market contact here. */
export function contactsSide(d: Dealings): string {
  const { atBase, station, trading, stationName, g, here } = d;
  const pick = V.missionPick ? patronsNow(g).find((x) => x.id === V.missionPick) : undefined;
  if (pick) return `${atStation("comms")}${marqueSide(d)}<p><button type="button" class="small" data-mpick="">Back to the contact here</button></p>${missionsOf(d).mv.side(pick)}`;
  const c = contactAt(g, here);
  const met = atBase ? `<p class="contact"><b>The corsair base</b><span class="m">Deals openly in what is illegal everywhere.</span></p>${corsairNameHtml(g)}`
    : c?.found ? `<p class="contact"><b>${c.via === "fixer" ? `A fixer (Streetwise ${c.skill ?? 0})` : "A supplier"}</b><span class="m">Black market goods at ${esc(here.name)}${c.via === "fixer" ? `, for ${FIXER.cut * 100}% of every deal` : `, found by ${esc(c.who)}`}. Knows which officials can be bought. Here until ${c.until ?? "the ship leaves port"}.</span></p>`
    : "";
  return `${atStation("comms")}${marqueSide(d)}
    <h3>Here</h3>${met || `<p class="note">${trading ? "No black market contact made here yet." : station ? `None at a ${esc(stationName.toLowerCase())}.` : "None: only in port."}</p>`}
    <p class="note">Pick a mission or an offer for it in full: its briefing, goals and pay, and its places.</p>`;
}

/** Contacts' own buttons, in the panel and the side panel alike: the jobs, the missions, the places, the rumours. */
export function wireContacts(root: HTMLElement, d: Dealings): void {
  const { u, here } = d;
  root.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("button, [data-mpick]");
    if (!el || (el as HTMLButtonElement).disabled) return;
    const set = el.dataset, g0 = S.game!;
    const redo = (next: GameState, crew?: CrewMember[]) => { writeGame(next, crew); show("comms"); };
    const worked = workHer(set, g0, u);
    if (worked !== undefined) { if (worked) show("comms"); return; }
    if (el.id === "ask-round") written(askRound(g0, S.crew, u, here, astroTarget));
    else if (set.takejob) redo(takeJob(g0, set.takejob));
    else if (set.declinejob && confirm("Turn this job down? The offer goes, and it won't be made again.")) redo(declineJob(g0, set.declinejob));
    else if (set.giveup) {
      const p = patronOf(g0, set.giveup), done = p && reportOutlook(g0, p.id), some = done && done.how !== "none" && done.how !== "late";
      if (!p || !confirm(p.mission.escort ? "Give her up? The job has failed, and is unpaid." : `Give up ${possessive(p.who)} job? It will have failed, and won't be paid${some ? `, though ${done.how === "full" ? "all" : "some"} of it is done: reported instead, that is paid for` : ""}. ${p.who} won't offer us work again.`)) return;
      const r = giveUpJob(g0, set.giveup); writeGame(r.g, crewBack(S, r.back)); show("comms");
    }
    else if (el.id === "mq-apply") { if (confirm(`Pay ${cr(MARQUE_FEE)} to ask for the letter? It is kept whether the letter is granted or not.`)) written(applyForMarque(g0, here, S.crew, u)); }
    // A rumour not wanted: struck off the list (heard again later, it comes back).
    else if (set.forget) redo({ ...g0, ship: { ...g0.ship, rumours: (g0.ship.rumours ?? []).filter((r) => r.id !== set.forget) } });
    else if (set.report) {
      // Not all done: reporting ends the job, paid only for what's done (nothing done: failed), so asked first.
      const o = reportOutlook(g0, set.report);
      if (o && o.how !== "full" && !confirm(`${o.how === "late" ? `Done only after the due date (${patronOf(g0, set.report)?.due}): reporting now ends it as late, unpaid.` : o.how === "none" ? "Nothing of this mission is done yet: reporting now ends it as failed, unpaid." : "This mission is only done in part: reporting now ends it, paid for what's done."}${o.missing.length ? `

Not done: ${o.missing.join("; ")}.` : ""}${(() => { const d = patronOf(g0, set.report)?.mission.target?.deliver; return d ? `

A ship, cargo, data or person taken for this job is handed in first at the ${d.name} starport (the highport or downport, not a base); then report the job.` : ""; })()}

Report it anyway?`)) return;
      const r = reportMission(g0, set.report, (at) => S.universe!.byHex.get(at)); writeGame(r.g, crewBack(S, r.back)); show("comms");
    }
    else if (set.callon) {
      // A regular called on (missionplay.ts): their own kind of work, or news.
      const reg = (g0.ship.regulars ?? []).find((x) => x.id === set.callon);
      if (!reg) return;
      const goes = whoCalls(g0, S.crew, reg);
      if (!goes) return;
      const route = routeStopsOf(u, g0, astroTarget);
      const level = jobMatch(g0, S.crew);
      redo(callOn(g0, reg, (seed) => servesIn(reg) === "naval" ? navalPatronAt(u, g0, here, seed, S.crew, route, { who: reg.who, done: reg.done }, undefined, level)
        : servesIn(reg) === "scout" ? servicePatronAt("scout", u, g0, here, seed, S.crew, route, { who: reg.who, done: reg.done }, undefined, level)
        : reg.station === "corsair" ? corsairPatronAt(u, g0, here, seed, route, { who: reg.who, title: reg.title }) : patronAt(u, g0, here, seed, reg.station === "scout", route, { roll: reg.roll, who: reg.who, title: reg.title }, level),
        (seed) => rumourAt(u, g0, here, seed), u, goes));
    } else if (set.astro) { V.astroFocus = set.astro; switchTo("astrogation"); }
    else if (set.pilot !== undefined) switchTo("piloting");
    else if (set.mpick !== undefined && (el.tagName !== "BUTTON" || set.mpick === "")) { V.missionPick = set.mpick || null; show("comms"); }
  });
}
