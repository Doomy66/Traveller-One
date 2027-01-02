/**
 * The missions on screen (Comms, Contacts): one set of templates for every kind, the older jobs (patrons.ts) and the
 * fuller missions (missions.ts) alike, so they read the same way everywhere.
 *
 * A mission is drawn from the same parts, in the same order:
 * - head: who, what they are, where and when met;
 * - title: the job's name, its days and pay;
 * - goals (missionplay.ts goalsOf): each ✓ done (with the date), ◐ aboard (met by what's aboard, not yet handed in)
 *   or ○ still to do, with a count where one is needed;
 * - status: the days left (or late), notes (what's aboard, a pardon, safe conduct, cargo warnings), and where it is
 *   handed in (a Report button there, or "paid on arrival");
 * - or, once it's over, how it ended.
 * The right panel adds the briefing, the goals with their pay, and the kind's own section (the search, the target
 * ship, the area).
 */
import { isBerthed } from "../shared/travel";
import { tonsOf } from "../shared/trade/cargo";
import { DANGERS } from "../shared/trade/dangers";
import { missionShipId } from "../shared/contactid";
import { cap, cr, andList, possessive, plural } from "../shared/text";
import { type GameState } from "../shared/game";
import { dayOf, clockHours, dateAtHour } from "../shared/calendar";
import { missionText, crimeOf, lateDelivery, reportsAt, regularOf, type Patron } from "../shared/patrons";
import { SALVAGE_SHARE, salvageOf, goalsPay, goalsEarned, hourText, contractWith, cargoWorth, cargoInHer, type Goal } from "../shared/missions";
import { HIJACK_CARGO_PAID, giveUpBlock, goalsOf, handInOf, heldFor, missionComplete, reportHere, reportLate, reportPay, captivesOf, rescuedOf, uncovered, fitToMove, besideBlock, wreckOf, neverMoved, TOO_FAR, HER_FAULT, targetWhere, scoutWord } from "../shared/missionplay";
import { letterCoversStop, prizeCrewFrom } from "../shared/marque";
import { authorityOf, CRIME_NAME, honourTitle, lawNow, officialName, powerName } from "../shared/law";
import { honourOf } from "../shared/honours";
import { isGone } from "../shared/traffic";
import type { CrewMember } from "../shared/crew";
import { escortHeld } from "../shared/escort";
import { actButton, type Act } from "./html";
import { farOut } from "../shared/jumping";
import { basesAt, BASE_MARK, servesIn, type Station } from "../shared/bases";
import type { Universe, World } from "../shared/universe";
import { S } from "./session";
import { inspectionBlock } from "../shared/tasks";

/**
 * A contact met at a naval, scout or corsair base: the base's mark from the star map after their name, its kind on
 * hover; one more for each honours level their jobs have brought us (honours.ts; the user's, 19 December 2026).
 */
export const baseMark = (x: { station?: Station; service?: "scout" }, done = 0): string => {
  const service = servesIn(x), b = service ? BASE_MARK[service] : x.station ? BASE_MARK[x.station] : undefined, level = service ? honourOf(done) : 0;
  const met = x.station ? BASE_MARK[x.station].name : "";
  return b ? ` <span class="base-mark" style="color:${b.ink}" title="${x.service ? `A scout, met at a ${met}` : `Met at a ${met}`}${level ? `; ${honourTitle(service!, level).toLowerCase()} for their jobs` : ""}">${b.glyph.repeat(1 + level)}</span>` : "";
};

export interface MissionContext {
  g: GameState;
  crew: readonly CrewMember[];
  esc: (t: string) => string;
  /** A place: a link that opens Astrogation on it (green when on the route). */
  place: (at: string, name: string) => string;
  /** Whether a system is on the route. */
  onRoute: (at: string) => boolean;
  /** A world by hex, for the name of the base a patron was met at ("Naval Depot", "Way Station"). */
  world?: (at: string) => World | undefined;
  /** How far a lost ship found on a search is from ours now, km (besideBlock), where it's known. */
  herKm?: (p: Patron) => number | undefined;
  /** The charts, for the Scouts' word of a target ship (missionplay.ts scoutWord): the session's if not given. */
  u?: Universe | null;
}


/** A goal met: ticked, or its count reached. */
export const goalMet = (x: Goal) => !!x.done || (!!x.need && (x.have ?? 0) >= x.need);

export function missionViews(c: MissionContext) {
  const { g, esc, place } = c, today = dayOf(g.date), u = c.u ?? S.universe;

  /** A running job past its due date: only what was done by then is paid (missionplay.ts inTime). */
  const pastDue = (p: Patron) => !!p.taken && !p.done && !!p.due && dayOf(p.due) < today;

  // ---- Goals ----
  const mark = (x: Goal) => (x.aboard ? "◐" : goalMet(x) ? "✓" : "○");
  const state = (x: Goal) => (x.aboard || (!goalMet(x) && (x.have ?? 0) > 0) ? "part" : goalMet(x) ? "met" : "");
  /** Where a goal stands, in words: its count, "aboard", or the day it was done. */
  const where = (x: Goal, late = false) => [x.need ? `${Math.min(x.need, x.have ?? 0)} of ${x.need}` : "", x.tons && x.got !== undefined && x.got < x.tons ? (x.id === "crew" ? `${x.got} of her ${x.tons} crew, paid by the head` : `${x.got} of ${x.tons} t, paid by the ton`) : "", x.aboard ? (x.id === "found" ? "found, not yet reported" : `${x.id === "vessel" ? "in company" : "aboard"}, ${late ? "but too late to be paid for" : "not yet handed in"}`) : goalMet(x) ? x.done ?? "" : ""].filter(Boolean).join(", ");
  /** The systems a mission names, each with its hex: where it's for, where it's handed in, the target's stops, the search, the area (its hidden base only once found). */
  const systemsNamed = (p: Patron): [string, string][] => {
    const m = p.mission, out: [string, string][] = [[m.toName, m.to], [p.where, p.at]];
    for (const s of m.target?.route ?? []) out.push([s.name, s.at]);
    if (m.target?.deliver) out.push([m.target.deliver.name, m.target.deliver.at]);
    if (m.rescue) out.push([m.rescue.atName, m.rescue.at]);
    if (m.anti) {
      m.anti.area.forEach((at, i) => out.push([m.anti!.areaNames[i] ?? at, at]));
      if ((g.ship.corsairs ?? []).some((x) => x.at === m.anti!.base)) out.push([m.anti.baseName, m.anti.base]);
    }
    return out.filter(([name]) => !!name).sort((a, b) => b[0].length - a[0].length);
  };
  /** Text about a mission, escaped, every system it names a link to Astrogation (green when on the route); a world or moon numbered for its system ("Zircon-2b") too. */
  const linked = (p: Patron, text: string) => {
    // Each name swapped for a marker first (longest first), so no link is made inside another.
    const mark = String.fromCharCode(1), links: string[] = [];
    let t = esc(text);
    for (const [name, at] of systemsNamed(p)) {
      const n = esc(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      t = t.replace(new RegExp(`(?<![\\w${mark}-])${n}(-\\d+[a-z]?)?(?![\\w${mark}-])`, "g"), (_, body: string | undefined) => { links.push(place(at, `${name}${body ?? ""}`)); return `${mark}${links.length - 1}${mark}`; });
    }
    return t.replace(new RegExp(`${mark}(\\d+)${mark}`, "g"), (_, k: string) => links[Number(k)]!);
  };
  /** A goal's text, its systems linked. A how-to in brackets ("(Sensors)", "(a Detailed Scan finds it)") is dropped once it's done. */
  const goalText = (p: Patron, x: Goal) => linked(p, goalMet(x) && !x.aboard ? x.text.replace(/ \([^)]*\)$/, "") : x.text);
  const goalList = (p: Patron, pay: boolean) => `<ul class="goals">${goalsOf(g, p).map((x) => {
    const w = where(x, pastDue(p));
    return `<li class="${state(x)}">${mark(x)} ${goalText(p, x)}${w ? ` <span class="m">${w}</span>` : ""}${pay ? ` <span class="m">${cr(x.pay)}${x.need && !x.all ? " each" : ""}</span>` : ""}</li>`; }).join("")}</ul>`;
  const goalTable = (p: Patron) => `<table class="trade goals"><tr><th>Goal</th><th class="num">Pay</th><th></th></tr>${goalsOf(g, p).map((x) =>
    `<tr class="${state(x)}"><td>${goalText(p, x)}${x.part ? ` <span class="m">(if nothing better)</span>` : ""}</td>
      <td class="num">${cr(x.pay)}${x.need ? ` <span class="m">${x.all ? `for all ${x.need}` : `each, ${x.need}`}</span>` : ""}</td><td>${p.taken && !p.done ? `${mark(x)} ${where(x, pastDue(p))}` : ""}</td></tr>`).join("")}</table>`;
  const payNote = (p: Patron) => {
    const m = p.mission;
    if (!m.goals) return `Paid in full ${handInOf(p).who ? "on reporting back" : "on delivery"}, if on time. ${lateRule(p)}`;
    const gs = goalsOf(g, p);
    return `${m.rescue ? "Finding her pays only if nothing more is met; each other goal met pays its own line. " : m.anti ? "Every goal met: the whole pays half as much again. " : "Each goal met pays its own line. "}Up to ${cr(goalsPay(m))}${p.taken && !p.done ? `; ${pastDue(p) ? `done in time, ${cr(reportPay(g, p))}` : `met so far, ${cr(goalsEarned({ ...m, goals: gs }))}`}` : ""}. ${lateRule(p)}`;
  };

  // ---- Lines ----
  /** Where a patron was met: the starport (highport or downport alike), or the base by its own name. */
  const metAt = (p: Patron) => {
    if (!p.station) return `the ${p.where} starport`;
    if (p.station === "corsair") return `the corsair base at ${p.where}`;
    const w = c.world?.(p.at), base = w ? basesAt(w).find((b) => b.kind === p.station) : undefined;
    return `the ${p.where} ${base?.title ?? (p.station === "naval" ? "Naval Base" : "Scout Base")}`;
  };
  const head = (p: Patron) => `<b>${esc(p.who)}${baseMark(p, regularOf(g.ship.regulars, p)?.done)}</b><span class="m">${esc(p.title)}${p.mission.official && !p.station ? `, an official of ${esc(officialName(p.mission.official, p.where))}` : ""}${p.regular ? `, a regular${p.rate ? ` (${p.rate} times the pay)` : ""}` : ""}; ${p.regular ? "called on" : "met"} at ${esc(metAt(p))} on ${p.met}</span>`;
  /** What to know of getting there and back that the briefing leaves out: how far out the place is, and room for whoever is brought away. */
  const wayText = (p: Patron): string => {
    const m = p.mission, s = m.site, r = m.rescue, out: string[] = [];
    const far = !u || p.done ? null : s ? farOut(g, u, s.at, (b) => b.key === s.body)
      : r && !r.found && r.mode !== "clear" ? farOut(g, u, r.at, (b) => b.key === r.body)
      : m.body ? farOut(g, u, m.to, (b) => b.seed === m.seed) : null;
    if (far) out.push(far);
    if (s && p.taken && !p.done && !s.got) out.push(s.at === g.at ? "Go there from Piloting, then press Choose who goes." : "Once in the system, go there from Piloting, then press Choose who goes.");
    if (!p.done && (m.target?.goal === "person" || s?.does === "rescue" || m.goals?.some((x) => x.id === "leader"))) out.push("Whoever is brought back needs somewhere to go aboard: a brig, a free stateroom, a low berth, or 2 t of free hold.");
    return out.join(" ");
  };
  /** What its crime means, for the mark's hover and the right panel. */
  const crimeText = (p: Patron) => {
    // Where the law is that of those who ask it, it counts nothing (fights.ts ownJob).
    const ownSpace = (p: Patron): string => { const o = p.mission.official, at = o ? (p.mission.target?.route ?? []).filter((s) => { const w = c.world?.(s.at); return !!w && authorityOf(w).id === o; }).map((s) => s.name) : [];
      return at.length ? ` But not at ${andList([...new Set(at)])}: that is ${possessive(officialName(o!, p.where))} own space, and an attack made for them there is no offence.` : ""; };
    const m = p.mission, k = crimeOf(m);
    if (!k) return "";
    const what = k === "smuggling" ? "A crime: smuggling. The goods would not pass a search: found, they are seized and the captain goes before the court."
      : k === "theft" ? "A crime: theft. Unseen and with nobody hurt, nobody is the wiser. Anyone left hurt, stunned or dead is found and it is reported, though if nobody saw us nobody can name us. Once the alarm is given it is reported, and we may be known again."
      : m.site && (k === "murder" || k === "sabotage" || k === "jailbreak" || k === "poaching") ? `A crime: ${CRIME_NAME[k]}. It is reported once it is found, but if nobody saw us nobody can name us.`
      : k === "raid" ? `A crime to ${powerName(m.site!.enemy!)}, not to those who ask it. Once the alarm is given it is reported there.`
      : `A crime: ${k}. An attack on a lawful ship is reported if she gets word out, survives to tell it or other ships see it.${ownSpace(p)}`;
    const covered = k === "piracy" ? coveredStops(p) : [];
    const letter = covered.length ? ` Our letter covers her at ${covered.join(" and ")}: no crime there, with the transponder on, and she can be taken as a prize.` : "";
    return `${what}${letter}${m.pardon && m.official ? ` ${cap(officialName(m.official, p.where))} offers a pardon for it on success.` : ""}`;
  };
  /** Whether our letter of marque covers the target at a stop (marque.ts letterCoversStop): null with no letter. */
  const covers = (s: { at: string; arrive: number }) => { const w = c.world?.(s.at); return w ? letterCoversStop(g, w, dateAtHour(g, s.arrive).date) : null; };
  const coveredStops = (p: Patron) => (p.mission.target?.route ?? []).filter((s) => covers(s) === "covers").map((s) => s.name);
  /** A job that is a crime: a skull and crossbones before its name, red (the user's, 6 December 2026). */
  const crimeMark = (p: Patron) => (crimeOf(p.mission) ? `<span class="crime-mark" title="${esc(crimeText(p))}" aria-label="${esc(crimeText(p))}">\u2620\ufe0e</span> ` : "");
  /** The days left (the user's, 9 December 2026): a mission's to its due date, an offer's to take it. */
  const remaining = (p: Patron) => {
    const days = (n: number) => `${plural(n, "day")}`;
    if (p.taken && !p.done && p.due) { const left = dayOf(p.due) - today; return left > 0 ? ` (${days(left)} remaining)` : left === 0 ? " (due today)" : " (past its due date)"; }
    if (!p.taken) { const left = dayOf(p.until) - today; return left > 0 ? ` (open until we jump, ${days(left)} at most)` : " (the last day to take it)"; }
    return "";
  };
  const title = (p: Patron) => { const m = p.mission;
    return `${crimeMark(p)}${esc(m.text)}${m.spy ? ` (${m.spy === "counter" ? "counter-espionage" : "espionage"})` : ""}: ${p.noLimit ? "no time limit" : `${m.days} days`}${remaining(p)}, ${m.goals ? (pastDue(p) ? `${cr(reportPay(g, p))} for what was done in time` : `up to ${cr(goalsPay(m))}`) : `for ${cr(m.pay)}`}${m.pardon ? ", and a pardon" : ""}`; };
  /** Every goal met (a lesser one aside, and nothing only aboard): all that's left is to hand it in. */
  const complete = (p: Patron) => missionComplete(g, p);
  /** What being late costs, as the job pays it (missionplay.ts inTime, patrons.ts jobsHere): the rules differ by kind. */
  const lateRule = (p: Patron) => p.mission.goals ? "Late, only what was done by the due date is paid." : lateDelivery(p) ? "Late, the fee is cut by 1D+4 tenths." : "Late, it pays nothing.";
  /** Ready to hand in (every goal met, not yet reported or delivered), then the days left (or late). */
  const due = (p: Patron) => {
    // Past the due date, what was done by it is still paid when reported (missionplay.ts inTime); nothing done by then, late.
    const past = !!p.due && dayOf(p.due) < today, late = past && reportLate(g, p), left = p.due ? dayOf(p.due) - today : 0;
    return `${complete(p) ? `<span class="gain">Ready to hand in.</span> ` : ""}<span class="${late ? "loss" : ""}">${late ? (lateDelivery(p) ? `Late (due ${p.due}): the fee is cut by 1D+4 tenths when delivered.` : `Late (due ${p.due}): it pays nothing now.`) : past ? `Due ${p.due}: what was done by then is paid when it's reported.` : !p.due ? "No time limit: hand it in whenever we like." : left === 0 ? `Due today, ${p.due}.` : `${plural(left, "day")} left, due ${p.due}.`}</span>${past || !p.due ? "" : ` <span class="m">${lateRule(p)}</span>`}`;
  };
  /** What's aboard for it (captives, her crew). */
  const aboardFor = (p: Patron) => { const n = captivesOf(g, p.id), r = rescuedOf(g, p.id);
    return [n ? `${plural(n, "captive")} aboard` : "", r ? `${r} of her crew aboard` : ""].filter(Boolean).join(", "); };
  /** Her owners' salvage award for what the patron didn't ask for (missionplay.ts salvageAward). */
  const salvageNote = (p: Patron) => {
    const r = p.mission.rescue;
    if (!r || p.done || (r.found && r.find === "bait") || r.stripped || r.salvaged || (r.found && r.find === "wreck")) return "";
    const pc = `${Math.round(SALVAGE_SHARE * 100)}%`, worth = cargoWorth([...r.ship.cargo, ...heldFor(g, p.id)]);
    // Not her value once she's found and can't be moved (S2's playtest).
    const parts = [r.want !== "vessel" && !(r.found && neverMoved(r, p.at)) ? `${pc} of her value if she's brought in (${cr(salvageOf(r.ship.value))})` : "",
      r.want !== "cargo" && worth && !r.stripped ? `${pc} of her cargo's worth if it comes back (${cr(salvageOf(worth))})` : ""].filter(Boolean);
    return parts.length ? `her owners pay a salvage award: ${parts.join(", and ")}` : "";
  };
  /** The small print: what's aboard, warnings on the cargo, a pardon, safe conduct, the inspection. */
  const notes = (p: Patron) => {
    const m = p.mission, live = !!p.taken && !p.done;
    return [
      live ? aboardFor(p) : "",
      m.kind === "secret" ? "don't ask what it is: it would not pass a search" : m.danger ? `hazardous: ${DANGERS[m.danger.kind].risk}. ${DANGERS[m.danger.kind].guard}` : m.kind === "dangerous" ? "hazardous: it may damage the ship" : m.kind === "person" ? "a stateroom for the passenger" : "",
      salvageNote(p),
      live && m.target?.goal === "ship" ? `${HIJACK_CARGO_PAID} of the worth of the cargo still aboard her is paid as well, when she's handed in` : "",
      // The service's time (patrons.ts timed): said, so the longer days read as theirs.
      p.span ? `${servesIn(p) === "naval" ? "the Navy's" : "the Scouts'"} time: ${p.noLimit ? "no time limit" : `${m.days} days`}, not the usual ${p.span} days` : "",
      m.pardon ? `a pardon offered from ${officialName(m.official ?? "", p.where)} for any success` : "",
      live && m.official && contractWith(g, m.official) ? `safe conduct at ${p.station ? `the ${p.station} base at ` : ""}${p.where} while it runs` : "",
      live && m.to === g.at && !m.goals && inspectionBlock(g) ? "here: it comes off once the inspection is done" : "",
    ].filter(Boolean).map((x) => `<span class="m">${esc(cap(x))}.</span>`).join(" ");
  };
  /** Where it's handed in: a Report button there and then, or where to go. */
  const handIn = (p: Patron, big = false) => {
    const h = handInOf(p, c.world), at = `${h.station ? `the ${h.station} base at ` : "the starport at "}${place(h.at, h.name)}`;
    if (!h.onArrival && reportHere(g, p, c.world)) return `<button type="button" class="${big ? "act" : "small"}" data-report="${esc(p.id)}">Report to ${g.at === p.at ? esc(p.who) : `the ${h.station} base`}</button>`;
    // In the right system but berthed at the wrong place (a base, not the starport, or the other way round): said so.
    // A base's job counts any base of its kind and power as the right system.
    const hereW = c.world?.(g.at), rightSystem = g.at === h.at || (!!h.station && !!hereW && reportsAt(p, hereW, h.station, c.world));
    const berth = !g.ship.trip && !g.ship.jump && rightSystem && isBerthed(g.ship.loc);
    const held = berth ? inspectionBlock(g) : null;
    const wrong = berth && !h.onArrival && held ? ` <span class="loss">${esc(held)}.</span>` : berth && !h.onArrival ? ` <span class="loss">Not from this berth: ${h.station === "corsair" ? "land at the corsair base" : h.station ? `dock at the ${h.station} base` : "dock or land at the starport"}.</span>` : "";
    // A world that has exiled us turns us away: said wherever the job has to go (the corners run, 18 December 2026).
    const shut = (to: string) => ((g.ship.exiled ?? []).includes(to) ? " (it has exiled us, and will turn us away)" : "");
    // Handed in somewhere else first (a hijacked ship, a cargo, a packet or a person): said, so the two places read in order.
    const t = p.mission.target, first = t?.deliver && (p.mission.goals ?? []).some((x) => ["ship", "cargo", "data", "person"].includes(x.id) && !x.done)
      ? `Deliver to ${place(t.deliver.at, t.deliver.name)} first${shut(t.deliver.at)}, then r` : "R";
    const reportAt = h.polity ? `${first}eport at any ${h.station} base of ${esc(officialName(h.polity, p.where))}, for ${esc(h.who ?? p.who)} (given at ${at})`
      : h.who ? `${first}eport to ${esc(h.who)} at ${at}${shut(h.at)}` : `Deliver to ${at}${shut(h.at)}`;
    return `<span class="m">${reportAt}${!h.onArrival ? "" : p.due && dayOf(p.due) < dayOf(g.date) && !lateDelivery(p) ? ", to close the job" : ": paid on arrival"}.</span>${wrong}`;
  };
  const status = (p: Patron, big = false) => `${due(p)} ${notes(p)} ${handIn(p, big)}`;
  const ended = (p: Patron) => ({ paid: `<span class="gain">Done and paid${p.paid ? `: ${cr(p.paid)}` : ""}.</span>`, late: p.paid ? `<span class="gain">Done late: ${cr(p.paid)} paid.</span>` : `<span class="loss">Done late: unpaid.</span>`,
    betrayed: `<span class="loss">It was a trap.</span>`, lost: `<span class="loss">Lost: unpaid.</span>`, partial: `<span class="gain">Done in part: ${cr(p.paid ?? 0)} paid.</span>`,
    failed: `<span class="loss">Failed: unpaid.</span>` })[p.done!];

  /** The target's next stop: the first she hasn't left yet. */
  const nextStop = (p: Patron, t: NonNullable<Patron["mission"]["target"]>) => {
    const h = clockHours(g), i = t.route.findIndex((s) => s.leave > h), s = t.route[i];
    if (!s) return `The ${t.name} has left the last stop we know of.`;
    if (s.arrive <= h && s.at === g.at && isGone(g, missionShipId(p.id, "target"))) return `The ${t.name} slipped away from us, and is off our sensors.`;
    return `The ${t.name} is ${s.arrive <= h ? "in" : `due ${i ? "next" : "first"} in`} the ${s.name} system${s.arrive <= h ? " now" : `, ${t.exact ? hourText(g, s.arrive) : `about ${dateAtHour(g, s.arrive).date}`}`}.`;
  };
  /** Where the work is, for the kinds whose goals don't say: the lost ship's system, the target's first stop, the area. */
  const whereLine = (p: Patron) => {
    const m = p.mission, r = m.rescue, t = m.target, a = m.anti;
    const text = r ? `The ${r.ship.kind} ${r.ship.name}, lost ${r.where} in the ${r.atName} system.`
      : t && !t.destroyed && !t.taken && t.route.length ? nextStop(p, t)
      : a ? `The area: ${andList(a.areaNames)}.`
      : m.escort ? `The ${m.escort.kind} ${m.escort.name}, ${m.escort.tons} t, Jump-${m.escort.jump}.` : "";
    return `${text ? `<p class="m">${linked(p, text)}</p>` : ""}${scoutsWord(p)}`;
  };
  /** The Scouts' word of a target ship, where we are a hero to them (missionplay.ts scoutWord). */
  const scoutsWord = (p: Patron) => { const w = u ? scoutWord(g, u, p) : null; return w ? `<p class="gain">${linked(p, w)}</p>` : ""; };

  // ---- Cards (the Missions and Offers boxes) ----
  /** A mission taken: running, or how it ended. */
  const card = (p: Patron, picked: boolean) => `<div class="mission${picked ? " on" : ""}" data-mpick="${esc(p.id)}">${head(p)}<p>${title(p)}.</p>
    ${p.done ? "" : whereLine(p) + goalList(p, false)}<p>${p.done ? ended(p) : status(p)}</p></div>`;
  /** An offer: its goals with their pay, and the caller's buttons to take it or turn it down. */
  const offer = (p: Patron, picked: boolean, act: string) => { const n = notes(p);
    return `<div class="mission${picked ? " on" : ""}" data-mpick="${esc(p.id)}">${head(p)}<p>${title(p)}.</p>
      ${whereLine(p)}${goalList(p, true)}${n ? `<p>${n}</p>` : ""}<p>${act}</p></div>`; };

  // ---- The right panel ----
  /** What can be done with a lost ship that has been found: her crew, her cargo, a prize crew (also on Piloting and Sensors). */
  const herActs = (p: Patron): string => {
    const { acts, off, notes } = herParts(p);
    return [
      acts.length ? `<p>${acts.map((a) => actButton(a, true)).join(" ")}</p>` : "",
      // Too far off: the intercept that brings us beside her, right here (the user's, 9 December 2026).
      off && acts.length ? `<p class="m">${esc(off)}.${off.startsWith(TOO_FAR) ? ` <button type="button" class="small" data-herintercept="${esc(p.id)}">Intercept her</button>` : ""}</p>` : "",
      notes,
    ].join("");
  };
  /** The same in its parts: the buttons, why we can't work on her from here, and how things stand with her. */
  const herParts = (p: Patron): { acts: Act[]; off: string | null; notes: string } => {
    const r = p.mission.rescue, f = r?.found, acts: Act[] = [], out: string[] = [];
    if (!r || !f || !p.taken || p.done) return { acts, off: null, notes: "" };
    const s = r.ship, off = besideBlock(g, p, c.herKm?.(p));
    const left = s.crew - (r.crewOff ?? 0);
    if (!f.dead && r.find !== "bait" && left > 0 && !r.stripped) acts.push({ label: r.crewOff ? `Take the rest of her crew aboard (${left})` : `Take her crew aboard (${s.crew})`, data: `data-takecrew="${esc(p.id)}"`, why: off });
    if (s.cargo.length && !r.cargoOff) acts.push({ label: `Take her cargo (${tonsOf(s.cargo)} t)`, data: `data-takecargo="${esc(p.id)}"`, why: off });
    // A wreck: salvaged once, alongside her (missionplay.ts salvageHer; the user's, 12 December 2026).
    const wreck = wreckOf(p.id, r, p.at);
    if (wreck && !r.salvaged) acts.push({ label: "Salvage her", data: `data-salvageher="${esc(p.id)}"`, why: off, title: `She is ${wreck.hurt}` });
    if (!r.crewed && !r.salvaged && !r.stripped && r.find !== "bait" && r.find !== "wreck") {
      const why = off ?? fitToMove(r, p.at) ?? (prizeCrewFrom(c.crew) ? null : "Too few crew aboard to spare a prize crew of two");
      acts.push({ label: "Put a prize crew aboard", data: `data-crewher="${esc(p.id)}"`, why });
    }
    if (r.crewOff !== undefined) out.push(`<p class="m">${r.crewOff} of her crew taken aboard.</p>`);
    // Crippled past moving (missionplay.ts neverMoved): once her crew are all off she is abandoned, a derelict to salvage.
    const stuck = !r.stripped && !r.salvaged && r.find !== "bait" && r.find !== "wreck" ? neverMoved(r, p.at) : null;
    if (stuck && f.dead) out.push(`<p class="m">She can never be moved (${esc(stuck)}): a derelict to salvage.</p>`);
    else if (stuck && !wreck) out.push(`<p class="m">She can never be moved (${esc(stuck)}): take all her crew off and she is abandoned, a derelict to salvage.</p>`);
    // A dead wreck: nobody to take off. Say so, and what's still to be had (the user's, 4 December 2026).
    if (f.dead && !r.crewed) out.push(`<p class="m">Nobody to take off: her crew are lost.${stuck || r.salvaged || r.find === "wreck" ? "" : " A prize crew can bring her in once she can move; or salvage her."} ${p.mission.goals?.some((x) => x.id === "found") ? `Report her position to ${esc(p.who)} at ${esc(p.where)} for the finding.` : ""}</p>`);
    if (r.salvaged) out.push(`<p class="m">Salvaged.${cargoInHer(r) ? " Her cargo is still aboard her." : " What was left of her has broken up."}</p>`);
    if (r.crewed) out.push(`<p class="m">${esc(r.crewed.join(" and "))} aboard her, bringing her in to ${esc(p.where)}.</p>`);
    return { acts, off, notes: out.join("") };
  };
  const rescueSection = (p: Patron): string => {
    const m = p.mission, r = m.rescue;
    if (!r) return "";
    const s = r.ship, out: string[] = [];
    out.push(`<h3>The search</h3><p>The ${esc(s.kind)} ${esc(s.name)}, ${s.tons} t, crew ${s.crew}, lost ${r.lost} ${esc(r.where)} in the ${place(r.at, r.atName)} system.</p>`);
    if (p.taken && !p.done && !r.found) {
      const left = uncovered(r).length, rc = r.rival?.covered.length ?? 0;
      out.push(`<p>${left} of ${r.patches} patches of the area still to search; ${plural(r.sweeps, "sweep")} made. Fly to the area and search it from <button type="button" class="link" data-pilot>Piloting</button>: the area is shaded there.</p>
        ${r.rival && r.sweeps > r.rival.after ? (r.rival.gone ? `<p>The ${esc(r.rival.name)} has given up the search (${rc} patch${rc === 1 ? "" : "es"} covered).</p>`
          : `<p class="loss">The ${esc(r.rival.name)} is searching too: ${rc} patch${rc === 1 ? "" : "es"} covered.${r.rival.deaf ? " She won't be warned off." : ""}</p>`) : ""}`);
    }
    if (r.found) {
      const f = r.found;
      out.push(`<p>Found ${f.date}${f.by === "rival" ? ` by the ${esc(r.rival?.name ?? "rival")}` : ""}: ${r.stripped ? "stripped" : f.dead ? "a wreck, her crew lost" : r.find === "frozen" ? "crippled, her crew frozen in the low berths" : r.find === "bait" ? "a beacon, nothing more" : "crippled, her crew alive"}.</p>`);
      if (r.faults?.length && !r.salvaged) out.push(`<p class="m">Her damage: ${r.faults.map((x) => `${HER_FAULT[x.kind]} ${x.destroyed ? "destroyed" : `Severity ${x.severity}`}`).join(", ")}. Repaired from Engineering, alongside her.</p>`);
      out.push(herActs(p));
    }
    return out.join("");
  };
  const targetSection = (p: Patron): string => {
    const t = p.mission.target;
    if (!t) return "";
    // Our letter's column, for a lawful target (not a pirate), while we hold one.
    const lettered = t.goal !== "pirate" && t.route.some((s) => covers(s) !== null);
    // Whose law each stop is under, and where the patron's pardon doesn't reach (N2's playtest: hanged at Condaria).
    const lawAt = (at: string) => { const w = u?.byHex.get(at); if (!w) return ""; const a = authorityOf(w);
      return `${esc(a.name)}${p.mission.pardon && p.mission.official && a.id !== p.mission.official ? ` <span class="loss">no pardon here</span>` : ""}`; };
    return `<h3>The ${esc(t.name)}</h3><p>${t.kind === "Unknown" ? "A pirate, running dark" : `${esc(t.kind)}, ${t.tons} t`}${!t.claimed ? "" : t.escort > 0 ? `, with ${plural(t.claimed, "escort")}, the patron says` : ", her escort destroyed"}.${t.person ? ` Aboard her: ${esc(t.person)}.` : ""}${t.cargo ? ` Her cargo: ${esc(t.cargo.name)}${t.cargo.tons ? `, ${t.cargo.tons} t` : ""}.` : ""}</p>
      ${p.taken ? `<p>${esc(targetWhere(g, p))}</p>${scoutsWord(p)}` : ""}
      <table class="trade"><tr><th>Her route</th><th>Arrives</th><th>Leaves</th><th>Whose law</th>${lettered ? "<th>Our letter</th>" : ""}</tr>${t.route.map((s) => `<tr><td>${place(s.at, s.name)}</td><td>${t.exact ? hourText(g, s.arrive) : dateAtHour(g, s.arrive).date}</td><td>${t.exact ? hourText(g, s.leave) : "?"}</td><td>${lawAt(s.at)}</td>${lettered ? `<td>${covers(s) === "covers" ? `<span class="gain">covers her</span>` : covers(s) === "lapsed" ? `<span class="m">lapsed by then</span>` : `<span class="m">not here</span>`}</td>` : ""}</tr>`).join("")}</table>
      <p class="m">${t.exact ? "The patron gave her times to the hour." : "The patron knows only the days she arrives."} She shows in the mission colour on Piloting and Sensors once she is in the system.</p>
      ${t.deliver ? `<p>Deliver to ${possessive(place(t.deliver.at, t.deliver.name))} starport.</p>` : ""}`;
  };
  const areaSection = (p: Patron): string => {
    const a = p.mission.anti;
    if (!a) return "";
    return `<h3>The area</h3><p>${a.area.map((at, i) => place(at, a.areaNames[i] ?? at)).join(", ")}: outlined on Astrogation's map.</p>
      ${a.attacks.length ? `<p class="m">Attacks reported: ${a.attacks.map((x) => `${esc(x.name)} ${x.date}`).join("; ")}.</p>` : ""}
      <p>${(g.ship.corsairs ?? []).some((x) => x.at === a.base) ? `<span class="gain">The base found: ${place(a.base, a.baseName)}.</span>` : "Their base is hidden near the area: follow a pirate home (target her on Piloting and her destination shows), or make a captive talk."}</p>
      ${p.taken ? `<p class="m">${aboardFor(p) || "No captives aboard."}</p>` : ""}`;
  };
  /** The ship in our charge (escort.ts): how she is, and giving her up. */
  const escortSection = (p: Patron): string => {
    const e = p.mission.escort;
    if (!e) return "";
    const held = p.taken && !p.done ? escortHeld(g, true) : null;
    return `<h3>The ${esc(e.name)}</h3><p>${esc(e.kind)}, ${e.tons} t, crew ${e.crew}, worth ${cr(e.value)}.</p>
      ${p.done ? "" : `<p class="m">She keeps us company, and jumps with us: no more than Jump-${e.jump} at a time. Attackers may be waiting for her at any system on the way. Lost, destroyed or taken, the job has failed; damaged, the pay is the same. She stays out of fights we start.</p>`}
      ${p.taken && !p.done ? `${e.faults?.length ? `<p class="loss">Damaged: ${e.faults.map((x) => `${HER_FAULT[x.kind]} ${x.destroyed ? "destroyed" : `Severity ${x.severity}`}`).join(", ")}. Mended at Engineering.</p>` : ""}${held ? `<p class="loss">${esc(held)}.</p>` : ""}
        <p>${actButton({ label: "Give her up", data: `data-giveup="${esc(p.id)}"`, why: giveUpBlock(g) }, false)}</p>` : ""}`;
  };
  /** What its pardon wiped (law.ts pardon): only what it did (playtest, 18 December 2026: it listed all three regardless). */
  const pardonedText = (p: Patron) => {
    const id = p.mission.official!, wiped = S.game ? [...(lawNow(S.game, id).pardons ?? [])].reverse().find((x) => x.who === p.who)?.wiped : undefined;
    return `<span class="gain">Pardoned by ${esc(officialName(id, p.where))}</span>: ${wiped?.length ? `${esc(andList(wiped))} wiped` : "nothing on its record to wipe"}, for this mission's attacks only.`;
  };
  /** The mission or offer picked, in full. */
  const side = (p: Patron) => {
    const m = p.mission;
    return [
      `<div class="contact">${head(p)}</div>${crimeOf(m) ? `<p class="loss">${crimeMark(p)}${esc(crimeText(p))}</p>` : ""}<p>${linked(p, m.brief ?? `${missionText(p)}.`)}</p>${((way) => (way ? `<p class="m">${esc(way)}</p>` : ""))(wayText(p))}`,
      `<h3>Goals and pay</h3>${goalTable(p)}<p class="m">${payNote(p)}</p>`,
      m.pardon ? `<p>${p.pardoned ? pardonedText(p) : `A pardon from ${esc(officialName(m.official!, p.where))} for any success: the Warning, the Advisory and an extradition request, for this mission's attacks only.`}</p>` : "",
      m.official && p.taken && !p.done ? `<p class="gain">Safe conduct at ${p.station ? `the ${p.station} base at ` : "the starport at "}${esc(p.where)} while the contract runs: no arrest, and no check or search on arriving.</p>` : "",
      rescueSection(p), targetSection(p), areaSection(p), escortSection(p),
      p.done ? `<p>${ended(p)}</p>` : p.taken ? `<p>${status(p, true)}</p>${m.escort ? "" : `<p>${actButton({ label: "Give the job up", data: `data-giveup="${esc(p.id)}"`, why: giveUpBlock(g) }, true)}</p>`}` : notes(p) ? `<p>${notes(p)}</p>` : "",
    ].join("");
  };

  return { head, title, goalList, goalTable, status, ended, card, offer, side, herActs, herParts, metAt };
}
