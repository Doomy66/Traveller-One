/**
 * The law, a letter of marque and the prizes taken, for Admin and Comms.
 */
import { cap, cr, signed, esc, andList, possessive, plural } from "../shared/text";
import { running } from "../shared/missionplay";
import { type GameState } from "../shared/game";
import { parsecs, type Universe, type World } from "../shared/universe";
import { dayOf } from "../shared/calendar";
import { marqueHere, marqueHand, standingDM, STANDING_DM, STANDING_MAX, powerName, MARQUE_FEE, marqueNow, powers, cargoBase, prizeCourtHere, prizeAward, PRIZE_SHARE, LETTER_SHARE, sharePct, outlawShare, condemnPrize, courtDice, courtTime, type Prize, jobOver, letPrizeGo } from "../shared/marque";
import { S } from "./session";
import { polityName, partOfMore, realmName } from "../shared/polity";
import { authorityOf, nameDM, nameText, lawIds, lawNow, piracySeverity, violenceOf, circumstanceOf, beatenFalls, heavierShips, letGo, PRI_TOP, RAID_PC, RAID_TOP, RAID_WEEKS, quarterText, honourTitle } from "../shared/law";
import { HONOUR_AT, jobsIn, levelIn, TOGETHER, favoursIn, freeFuelAtBase, baseOpenTo, priorityDocking, freeBerthing, freeYard, heroAt, friendlyTransponder, scoutIntelIn, jobTime, escortDue, type Service } from "../shared/honours";
import { favourCallsOn, setFavourCalls, noticesIn, wipeNotices, navyBarIn, liftNavyBar } from "../shared/favours";
import { chance as chance2D } from "../shared/skills";
import { atMarket, canTrade, saleValue } from "../shared/trade/market";
import { atCorsairBase, baseRumourDisproved, scoutsCleared } from "../shared/corsair";
import { corsairStanding, corsairStep, STEP_TEXT } from "../shared/corsairstanding";
import { forgerHtml, wireForger } from "./blackview";
import { written } from "./shell";
import { servesIn } from "../shared/bases";
import { baseTL, basesOf, permitAt, polityTL } from "../shared/ground/permits";

/** Asking the Navy for a letter of marque (marque.ts), on Comms at a naval base. */
export function marqueAsk(g: GameState, u: Universe, here: World): string {
  const h = marqueHere(g, here, u), hand = marqueHand(g, S.crew);
  if (!h) return `<h3>Letters of marque</h3><p class="note">${esc(authorityOf(here).name)} grants no letters of marque.</p>`;
  const standing = standingDM(h.missions), dm = hand.dm + standing;
  return `<h3>Letters of marque</h3>
    <p><button type="button" class="act" id="mq-apply" ${h.why ? `disabled title="${esc(h.why)}"` : ""}>Ask ${esc(possessive(h.name))} Navy for a letter against ${esc(h.against.map(powerName).join(" and "))}</button>
      <span class="m">${cr(MARQUE_FEE)} paid on asking, granted or not; the answer in 1D days, and the ship needn't wait for it. ${esc(hand.who?.name ?? "Nobody")}, ${hand.skill} ${signed(hand.dm)}; standing with the Navy ${signed(standing)} (${signed(STANDING_DM)}, +1 a naval mission done for it up to ${STANDING_MAX}: ${plural(h.missions, "mission")} done, those for officers no longer our contacts counted too): ${Math.round(chance2D(dm, 8) * 100)}% to be granted</span></p>
    ${h.why ? `<p class="note">${esc(h.why)}.</p>` : ""}`;
}

/** Letters of marque and prizes (marque.ts): the letter held, asking for one here, and the prize court. Admin's Law tab. */
function marqueSection(g: GameState): string {
  const m = marqueNow(g);
  const letter = m ? `<p>We hold <b>${esc(powers(m.issuer))} letter of marque</b> against ${esc(m.against.map(powerName).join(" and "))}, granted ${m.granted}, until ${m.until}${(() => { const d = dayOf(m.until) - dayOf(g.date); return d > 1 ? `, ${d} days left` : d === 1 ? ", 1 day left" : ", its last day"; })()}.</p>
    <p class="m">It covers attacks on their ships (a lane trader's home world, else the system she is met in) in their space, with our transponder on. Any other attack on a lawful ship voids it.</p>`
    : `<p>We hold no letter of marque.</p>`;
  const asked = g.ship.marqueAsked;
  const waiting = asked ? `<p>We asked ${esc(asked.name)} on ${asked.asked} for a letter against ${esc(asked.against.map(powerName).join(" and "))}: the answer comes by ${asked.due}, wherever we are. Until then no letter covers us.</p>` : "";
  const ask = `<p class="note">Letters of marque are granted by the Navy: ask at a naval base by a class A or B starport, on Comms there. The Imperium grants them against the Zhodani and the Sword Worlds; the Sword Worlds against the Imperium and the Darrians; the Darrians against the Sword Worlds; the Zhodani against the Imperium.</p>`;
  return `<h3 class="top">Letters of marque</h3>${letter}${waiting}${ask}`;
}

/** A prize's cargo priced where we are: what it fetches here at a market, else at base prices. */
export function prizeCargoValue(g: GameState, u: Universe, here: World): (c: Prize["cargo"][number]) => number {
  const trading = (atMarket(g) && canTrade(here)) || atCorsairBase(g);
  return (c) => (trading ? saleValue(g, u, here, S.crew, { kind: "goods", d66: c.d66, name: c.name, tons: c.tons, paid: 0, from: here.at, bought: g.date }, true).total : cargoBase(c));
}

/** What handing in a prize is called: a pirate's to the authorities, a letter's to the prize court, salvage sold. */
export const prizeVerb = (p: Prize) => (p.salvage || p.outlaw ? "Sell" : p.pirates ? "Hand in" : "Take before the prize court");

/** Prizes in company (marque.ts): each with her award, and the button to hand her in where she can be. Admin's Law tab. */
function prizesSection(g: GameState, u: Universe, here: World): string {
  const prizes = g.ship.prizes ?? [], cargoHere = prizeCargoValue(g, u, here);
  // Two rows a prize, so the narrow column isn't squashed a word to a line (the user's, 15 December 2026).
  const prizeRows = prizes.map((p) => {
    const why = prizeCourtHere(g, here, p), a = prizeAward(g, p, why ? cargoBase : cargoHere);
    return `<tr><td><b>${esc(p.type)} ${esc(p.name)}</b></td><td class="num">${p.mission ? `<span class="m">what the job pays</span>` : `${cr(a.total)}<span class="m">${why ? "about, at base prices" : "here"}</span>`}</td>
      <td class="num"><button type="button" class="small" data-prizecourt="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>${p.salvage || p.outlaw ? "Sell her" : p.pirates ? "Hand her in" : "Prize court"} · ${courtTime(courtDice(g, u, here, p))}</button>${jobOver(g, p) ? ` <button type="button" class="small" data-prizego="${esc(p.id)}" title="Her prize crew come back aboard, and she goes her way">Let her go</button>` : ""}</td></tr>
      <tr><td colspan="3"><span class="m">${p.salvage ? `found adrift ${p.taken}, for salvage` : p.pirates ? `taken from pirates ${p.taken}, for any starport or naval or scout base` : p.outlaw ? `stolen ${p.taken}, for a corsair base` : p.mission ? `taken ${p.taken} for a patron` : `taken ${p.taken} under ${esc(powers(p.issuer))} letter`} · ${Math.round(p.condition * 100)}% sound · ${p.cargo.length ? esc(p.cargo.map((c) => `${c.tons} t ${c.name}`).join(", ")) : "no cargo"} · prize crew ${esc(p.crew.join(" and "))}${why ? ` · ${esc(why)}` : ""}</span></td></tr>`;
  }).join("");
  // A mission's lost ship our people are bringing in (missionplay.ts crewHer): with us too, though the job pays for her (playtest, 16 December 2026).
  const lost = running(g).filter((p) => p.mission.rescue?.crewed).map((p) => `<p class="note">The ${esc(p.mission.rescue!.ship.name)} is with us too, brought in by ${esc(andList(p.mission.rescue!.crewed!))} for ${esc(p.who)}: handed over on reporting at ${esc(p.where)} (Comms, Contacts).</p>`).join("");
  return `<h3>Prizes in company</h3>${lost}
    ${prizes.length ? `<table class="trade"><tr><th>Prize</th><th class="num">Award</th><th></th></tr>${prizeRows}</table>` : `<p class="note">${lost ? "No prizes" : "None"}. A merchant that strikes to an attack a letter covers can be taken whole (Sensors, after the fight): two of the crew sail her as the prize crew. So can one robbed with no letter, to be sold at a corsair base.</p>`}
    <details class="why how"><summary>How this works</summary><p class="note">House rules after the Drinaxian Companion: a prize court of the power whose letter she was taken under (a class A or B starport) condemns her, paying ${sharePct(LETTER_SHARE)} of her value new for her damage, and ${sharePct(LETTER_SHARE)} of what her cargo fetches there (a captured pirate, at any starport, ${sharePct(PRIZE_SHARE)} of each), in 1D days, rolled again at a naval or scout base and again for each level of your standing with the power there (Navy or Scouts), the lowest roll taken. One taken with no letter sells only at a corsair base, for ${sharePct(outlawShare(g))} of the same. Caught by the enemy, a letter is DM−2 on the sentence (not in the Imperium's courts).</p></details>`;
}

/** How much longer a service's jobs have to run: "half as long again", "twice as long", "no time limit". */
const timeText = (t: number): string => (t === Infinity ? "no time limit" : t === 1.5 ? "half as long again" : t === 2 ? "twice as long" : t === 2.5 ? "two and a half times as long" : `${t} times as long`);

/**
 * Our honours with the services (honours.ts; the user's, 18 December 2026), polity by polity: our Navy and Scout levels,
 * renown, the Admiral's favours held and what they can do here, and the privileges now ours. With the standing order on
 * favours (favours.ts callOff). Admin's Law tab.
 */
function honoursSection(g: GameState, u: Universe): string {
  const regs = (g.ship.regulars ?? []).filter((r) => servesIn(r));
  // A world of each polity we have a contact in, for the privileges (honours.ts works them out at a world).
  const worldOf = new Map<string, World>();
  for (const r of regs) { const w = u.byHex.get(r.at); if (w && levelIn(g, u, authorityOf(w).id, servesIn(r)!)) worldOf.set(authorityOf(w).id, w); }
  const ids = [...new Set([...worldOf.keys(), ...Object.keys(g.ship.favours ?? {})])];
  // How far along we are where neither service honours us yet, and with the one that doesn't where the other does.
  const jobs = (id: string, s: Service): string => { const j = jobsIn(g, u, id, s), at = HONOUR_AT[levelIn(g, u, id, s)]; return at ? `${j.most} of ${at} jobs for one contact, or ${j.all} of ${at * TOGETHER} for them all` : ""; };
  const begun = [...new Set(regs.flatMap((r) => { const w = u.byHex.get(r.at); return w ? [`${authorityOf(w).id}|${servesIn(r)!}`] : []; }))].map((k) => k.split("|") as [string, Service])
    .filter(([id, s]) => jobsIn(g, u, id, s).all && !levelIn(g, u, id, s)).sort((x, y) => jobsIn(g, u, y[0], y[1]).all - jobsIn(g, u, x[0], x[1]).all);
  const toward = begun.length ? `<h4>Toward a first honour</h4><ul>${begun.map(([id, s]) => `<li>${esc(cap(polityName(id, u)))}, ${s === "naval" ? "the Navy" : "the Scouts"}: ${jobs(id, s)}</li>`).join("")}</ul>` : "";
  if (!ids.length && !toward) return "";
  const svc = (s: Service) => (s === "naval" ? "Navy" : "Scout");
  const blocks = ids.map((id) => {
    const w = worldOf.get(id), name = polityName(id, u), n = favoursIn(g, id);
    const lv = { naval: levelIn(g, u, id, "naval"), scout: levelIn(g, u, id, "scout") }, best = Math.max(lv.naval, lv.scout);
    const toNext = (s: Service) => { const j = jobs(id, s); return j ? `; ${j}, to the next` : ""; };
    const rows: string[] = [], row = (k: string, v: string) => rows.push(`<dt>${k}</dt><dd>${v}</dd>`);
    for (const s of ["naval", "scout"] as const) if (lv[s]) row(svc(s), `<span class="gain">${honourTitle(s, lv[s])}</span> <span class="m">level ${lv[s]}${toNext(s)}</span>`);
    if (best && partOfMore(id, u)) row("Elsewhere", `<span class="m">a level less in the rest of ${esc(realmName(id, u))}: ${(["naval", "scout"] as const).filter((s) => lv[s]).map((s) => (lv[s] > 1 ? honourTitle(s, lv[s] - 1) : `nothing yet from the ${s === "naval" ? "Navy" : "Scouts"}`)).join(", ")}</span>`);
    if (best) row("Renown", `+${best} <span class="m">in our favour on ${esc(possessive(name))} police, customs and court rolls</span>`);
    const notices = noticesIn(g, id), bar = navyBarIn(g, u, id), dn = esc(name);
    const spend = [notices.length ? `<button type="button" class="small" data-favourwipe="${esc(id)}" data-name="${dn}" ${n ? "" : `disabled title="No favour held here"`}>Have ${esc(andList(notices))} wiped</button>` : "",
      bar.length ? `<button type="button" class="small" data-favourbar="${esc(id)}" data-count="${bar.length}" data-name="${dn}" ${n ? "" : `disabled title="No favour held here"`}>Have the Navy forget the ${bar.length === 1 ? "job" : `${bar.length} jobs`} let down</button>` : ""].filter(Boolean);
    row("Favours", `${n ? `<b>${plural(n, "Admiral's favour")}</b> held` : "none held"} <span class="m">spent only in ${dn}, one each: a case quashed at its court, a search, a boarding or a Navy inspection called off</span>${spend.length ? `<br>${spend.join(" ")}` : ""}`);
    if (w) {
      const has: string[] = [];
      const add = (on: boolean, text: string) => { if (on) has.push(text); };
      add(baseOpenTo(g, u, w, "naval"), "its naval bases open to us");
      const scouts = basesOf(u, w, "scout") === "scout";
      add(scouts && baseOpenTo(g, u, w, "scout"), "its scout bases open to us");
      add(scouts && freeFuelAtBase(g, u, w, "naval") && freeFuelAtBase(g, u, w, "scout"), "free fuel at its naval and scout bases");
      add(scouts ? freeFuelAtBase(g, u, w, "naval") !== freeFuelAtBase(g, u, w, "scout") : freeFuelAtBase(g, u, w, "naval"), `free fuel at its ${freeFuelAtBase(g, u, w, "naval") ? "naval" : "scout"} bases`);
      const permit = permitAt(g, u, w);
      add(!!permit, `arms sold to us at its starports as if the Law Level were ${permit?.worth} lower and the Tech Level ${permit?.worth} higher, up to its average, TL${polityTL(u, w).average}`);
      for (const s of ["naval", "scout"] as const) add(lv[s] > 0, `arms to TL${baseTL(u, w, s)} at its ${basesOf(u, w, s)} bases${basesOf(u, w, s) === s ? "" : ", where its Scouts work"}, or the system's own Tech Level if that is higher`);
      add(priorityDocking(g, u, w), "priority docking: traffic control never holds us off a port");
      add(freeBerthing(g, u, w), "free berthing and fuel at its starports");
      add(freeYard(g, u, w), "free maintenance, overhaul and yard repairs at its starports");
      add(heroAt(g, u, w), "a hero in its news: +1 on passenger traffic and patrons");
      add(friendlyTransponder(g, u, w), `the Navy's friendly transponder: no Navy inspections, and a Navy ship near a fight joins on our side; its escort once a year (${escortDue(g, id) ? "due" : `last given ${g.ship.navyEscortUsed?.[id] ?? ""}`})`);
      add(scoutIntelIn(g, u, id), "the Scouts' intelligence: corsair bases in the space of its power marked, and a target ship's next stop told");
      for (const s of ["naval", "scout"] as const) add(lv[s] > 0, `${svc(s)} jobs from its bases have ${timeText(jobTime(g, u, id, s))}`);
      if (has.length) row("Privileges", has.map(esc).join("<br>"));
    }
    return `<h4>${esc(name.replace(/^the /, "The "))}</h4><dl>${rows.join("")}</dl>`;
  }).join("");
  const on = favourCallsOn(g);
  return `<h3>Honours</h3>${blocks}${toward}
    <p>Standing order: <b>${on ? "call in a favour" : "keep our favours"}</b> when a search, a police boarding or a Navy inspection is about to start where we hold one, with goods aboard it would find.
      <button type="button" class="small" id="law-favourcalls">${on ? "Keep them instead" : "Call them in"}</button></p>`;
}

/**
 * Admin's Law tab (the user's layout, 2026-12-02): our name as pirates, the record each power keeps on the ship, the
 * letters of marque and prizes (moved from Broker), and the corsair bases known, nearest first; landed at one, its
 * forger, who doctors our record with the power whose space it is in (contraband.ts doctorAtBase).
 */
export function lawSection(g: GameState, u: Universe, here: World): string {
  const today = dayOf(g.date), live = (d: string) => dayOf(d) >= today;
  const dm = nameDM(g);
  const nameHtml = g.ship.pirateName
    ? `<p>Our name: <b class="${dm < 0 ? "gain" : dm > 0 ? "loss" : ""}">${esc(nameText(g))}</b> <span class="m">DM${signed(dm)} on a power's response to an attack of ours; each step holds 90 days once reached, then it fades a point every 90 days</span></p>`
    : `<p>We have made no name as pirates.</p>`;
  // Each power's record, as it stands today (law.ts lawNow): only those with something on it.
  const powersHtml = lawIds(g).map((id) => {
    const l = lawNow(g, id), rows: string[] = [];
    const row = (k: string, v: string) => rows.push(`<dt>${k}</dt><dd>${v}</dd>`);
    if (l.warning) row("Warning", `<span class="loss">until ${l.warning.until}, for ${esc(l.warning.why)}</span> <span class="m">${esc(piracySeverity(violenceOf(circumstanceOf(g, id, l.warning.id ?? l.warning.why) ?? l.warning.violence)).name)}${l.warning.marque ? "; under a letter of marque" : ""}. Its ports, naval bases and patrols arrest us</span>`);
    if (l.advisory) row("Advisory", `DM+${l.advisory.dm} to their customs searches, until ${l.advisory.until}`);
    if (l.wanted) row("Extradition", `${possessive(esc(l.wanted.where))} request, to the worlds within ${l.wanted.parsecs} parsecs that have an extradition treaty with it, until ${l.wanted.until}${l.wanted.bounty ? `; a ${cr(l.wanted.bounty)} bounty` : ""}${l.wanted.agents ? `; ${plural(l.wanted.agents, "agent")}${l.wanted.taskForce ? " (a task force)" : ""}` : ""}${l.warning ? "" : ` <span class="m">it's out for the crew, not this ship: this power's own ports in reach arrest us for it too</span>`}`);
    if (l.hunters?.length) row("Hunters", l.hunters.map((h) => `${h.tons.toLocaleString()} t searching from ${esc(h.where)}, until ${h.until}`).join("<br>") + (letGo(l) ? ` <span class="m">they have inspected us and let us go: they leave us be until another attack</span>` : ""));
    row("PRI", `${l.pri} <span class="m">the Piracy Response Indicator, added to their response to each attack; one attack can add up to 6; it drops by 1 every 2D weeks without one, and goes no higher than ${PRI_TOP}</span>${quarterText(l) ? `<br><span class="loss">${quarterText(l)}</span>` : ""}`);
    const raids = l.raids?.length ?? 0;
    if (raids) row("Ships attacked", `${raids} in the last ${RAID_WEEKS} weeks, reported or not <span class="m">an attack within ${RAID_PC} parsecs of them is answered as if the PRI were at least 1 for each, up to ${RAID_TOP}</span>`);
    if (l.beaten) {
      const b = l.beaten, heavier = heavierShips(l);
      const falls = beatenFalls(g, id);
      row("Ships beaten", `${b} of theirs${falls ? `, falls to ${b - 1} about ${falls}` : ""}${heavier ? ` <span class="m">they send heavier ships now: ${esc(heavier.map((s) => s.name).join(", "))}</span>` : ""} <span class="m">it falls by 1 every 2D months without another of theirs beaten</span>`);
    }
    if (l.lastAttack) row("Last attack", `${l.lastAttack.date}, at ${esc(u.byHex.get(l.lastAttack.at)?.name ?? l.lastAttack.at)}`);
    // The offences on record (law.ts), each marked if a mission's: a pardon covers only those.
    if (l.offences?.length) row("Offences", l.offences.map((o) => `${esc(o.why)} <span class="m">until ${o.until}${o.mission ? `; <span class="mission-note">a mission's (${esc(g.ship.patrons?.find((p) => p.id === o.mission)?.who ?? "a patron")})</span>` : ""}</span>`).join("<br>"));
    if (l.pardons?.length) row("Pardons", l.pardons.map((x) => `<span class="gain">${x.date}, from ${esc(x.who)}</span>${x.wiped.length ? ` <span class="m">wiped: ${esc(x.wiped.join(", "))}</span>` : ""}`).join("<br>"));
    const anything = l.warning || l.advisory || l.wanted || l.hunters?.length || l.pri || raids || l.beaten || l.pardons?.length;
    return anything ? `<h4>${esc((l.name ?? id).replace(/^the /, "The "))}</h4><dl>${rows.join("")}</dl>` : "";
  }).join("");
  // At ports: a case waiting, arrangements with the police, exiles.
  const arranged = Object.entries(g.ship.arranged ?? {}).filter(([, until]) => live(until))
    .map(([at, until]) => `<li>The port police at ${esc(u.byHex.get(at)?.name ?? at)} wave us through until ${until}.</li>`);
  const exiled = (g.ship.exiled ?? []).map((at) => `<li>Exiled from ${esc(u.byHex.get(at)?.name ?? at)}: its traffic control turns us away.</li>`);
  const court = g.ship.court ? [`<li class="loss">A case waits before ${possessive(esc(g.ship.court.where))} court: ${esc(g.ship.court.what)}.</li>`] : [];
  // Safe conduct while an official patron's contract runs (missions.ts safeConductAt).
  const safe = (g.ship.patrons ?? []).filter((p) => p.taken && !p.done && p.mission.official)
    .map((p) => `<li class="gain">Safe conduct at ${p.station ? `the ${p.station} base at ` : ""}${esc(p.where)} while ${possessive(esc(p.who))} contract runs: no arrest, and no check or search on arriving.</li>`);
  const ports = [...court, ...safe, ...arranged, ...exiled];
  // Corsair bases known: found by a scan, or a rumour of one (which may be false), nearest first.
  const found = g.ship.corsairs ?? [];
  const rumoured = (g.ship.rumours ?? []).filter((r) => r.kind === "base" && !found.some((f) => f.at === r.about));
  const searched = (at: string) => baseRumourDisproved(g, u, at);
  const bases = [
    ...found.map((f) => ({ at: f.at, text: `on ${esc(f.name)}`, note: `found ${f.date}` })),
    ...rumoured.map((r) => searched(r.about)
      ? { at: r.about, text: "searched: none found", note: `a rumour heard at ${esc(r.where)}, ${r.heard}: ${(() => { const w = u.byHex.get(r.about); return w && scoutsCleared(g, w) ? "the Scouts' intelligence marks no base there" : "every world and moon scanned, and no base"; })()}` }
      : { at: r.about, text: "somewhere in the system", note: `a rumour heard at ${esc(r.where)}, ${r.heard}: unconfirmed` }),
  ].map((x) => { const w = u.byHex.get(x.at); return { ...x, w, pc: w ? parsecs(here, w) : 99 }; }).sort((a, b) => a.pc - b.pc);
  const basesHtml = bases.length
    ? `<table class="trade"><tr><th>System</th><th>Where</th><th class="num">Parsecs</th></tr>${bases.map((x) => `<tr><td>${esc(x.w?.name ?? x.at)}<span class="m">${esc(x.w ? authorityOf(x.w).name : "")}</span></td><td>${x.text}<span class="m">${x.note}</span></td><td class="num">${x.pc === 0 ? "here" : x.pc}</td></tr>`).join("")}</table>`
    : `<p class="note">None known. A Detailed Scan of a world finds one hidden there (Effect 4+), and rumours tell of others.</p>`;
  // Landed at one: its forger (on Comms' Contacts too, with the black market).
  const forger = atCorsairBase(g) ? forgerHtml(g, here, u) : "";
  // Prizes waiting to be handed in come first: at the foot of the column the button was missed (the user's, 15 December 2026).
  const prizesHtml = prizesSection(g, u, here), first = (g.ship.prizes ?? []).length > 0;
  return `${first ? prizesHtml.replace("<h3>", '<h3 class="top">') : ""}<h3${first ? "" : ' class="top"'}>Pirate rating</h3>${nameHtml}
    <h3>The powers</h3>${powersHtml || `<p class="note">No power has anything on us.</p>`}
    ${honoursSection(g, u)}
    ${ports.length ? `<h3>At ports</h3><ul>${ports.join("")}</ul>` : ""}
    ${marqueSection(g).replace('<h3 class="top">', "<h3>")}${first ? "" : prizesHtml}
    <h3>Corsair bases</h3>${corsairNameHtml(g)}${basesHtml}${forger}
    <details class="why how"><summary>How this works</summary><p class="note">Each power keeps its own record on the ship (the Drinaxian Companion pp70-73, and house rules), and the record stays with the ship if she is laid up or traded in; an extradition request, with its bounty, follows the crew. The Warning is what gets us arrested; an extradition request reaches other powers' ports too, and this one's when the crew fly another ship. A starport official, found through the black market, can doctor one entry off the local power's lists, for a price and a check. A corsair base pays no heed to any of it, and its forger reworks the record with any power within 2 parsecs of it: the Warning, the Advisory, the extradition request and the hunters, for five times a starport official's price, with no check.</p></details>`;
}

/** How the corsairs take to us (corsairstanding.ts): shown once there is a base known or something to tell. */
export function corsairNameHtml(g: GameState): string {
  const v = corsairStanding(g), step = corsairStep(g), t = STEP_TEXT[step];
  if (!v && !(g.ship.corsairs ?? []).length) return "";
  return `<p>With the corsairs: <b class="${step === "liked" ? "gain" : step === "known" ? "" : "loss"}">${t.name}</b>${v ? ` (${signed(v)})` : ""} <span class="m">${t.means}. Jobs done for them, stolen ships and goods sold to them, and a Warning out on us raise it; pirates beaten and jobs done against them lower it. It fades a point every 90 days</span></p>`;
}

/** The Law tab's buttons: the prize court, the corsair base's forger. */
export function wireLaw(b: HTMLElement, u: Universe, here: World): void {
  wireForger(b, here, u);
  b.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-prizecourt], [data-prizego], [data-favourwipe], [data-favourbar], #law-favourcalls");
    if (!el || (el as HTMLButtonElement).disabled) return;
    // Admiral's favours (favours.ts): spent on asking.
    const name = el.dataset.name ?? "";
    if (el.id === "law-favourcalls") written(setFavourCalls(S.game!, !favourCallsOn(S.game!)));
    else if (el.dataset.favourwipe) { if (confirm(`Call in an Admiral's favour to have our record with ${name} wiped?`)) written(wipeNotices(S.game!, el.dataset.favourwipe, name)); }
    else if (el.dataset.favourbar) { if (confirm(`Call in an Admiral's favour to have ${possessive(name)} Navy forget the ${el.dataset.count === "1" ? "job" : "jobs"} we let down?`)) written(liftNavyBar(S.game!, u, el.dataset.favourbar, name)); }
    else if (el.dataset.prizego) written(letPrizeGo(S.game!, S.crew, el.dataset.prizego));
    else if (el.dataset.prizecourt) handInPrize(u, here, el.dataset.prizecourt);
  });
}

/** Hands in a prize here (marque.ts): the Law tab's button and Piloting's. */
export function handInPrize(u: Universe, here: World, id: string): void {
  written(condemnPrize(S.game!, u, here, S.crew, id, prizeCargoValue(S.game!, u, here)));
}
