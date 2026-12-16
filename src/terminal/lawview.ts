/**
 * The law, a letter of marque and the prizes taken, for Admin and Comms.
 */
import { writeGame, type GameState } from "../shared/game";
import { parsecs, type Universe, type World } from "../shared/universe";
import { dayOf } from "../shared/calendar";
import { marqueHere, marqueHand, standingDM, powerName, MARQUE_FEE, marqueNow, powers, cargoBase, prizeCourtHere, prizeAward, PRIZE_SHARE, condemnPrize, type Prize } from "../shared/marque";
import { S } from "./session";
import { esc, errText } from "./html";
import { authorityOf, possessive, nameDM, nameText, lawIds, lawNow, piracySeverity, violenceOf, circumstanceOf, beatenFalls, LAW_TIERS } from "../shared/law";
import { chance as chance2D } from "../shared/skills";
import { atMarket, canTrade, saleValue } from "../shared/trade/market";
import { atCorsairBase, baseRumourDisproved } from "../shared/corsair";
import { baseDoctoring, DOCTORING, doctorAtBase } from "../shared/trade/contraband";
import { showMessage } from "./shell";
import { writeCrew } from "../shared/crew";

/** Asking the Navy for a letter of marque (marque.ts), on Comms at a naval base. */
export function marqueAsk(g: GameState, u: Universe, here: World): string {
  const h = marqueHere(g, here, u), hand = marqueHand(g, S.crew);
  if (!h) return `<h3>Letters of marque</h3><p class="note">${esc(authorityOf(here, u).name)} grants no letters of marque.</p>`;
  const standing = standingDM(h.missions), dm = hand.dm + standing;
  return `<h3>Letters of marque</h3>
    <p><button type="button" class="act" id="mq-apply" ${h.why ? `disabled title="${esc(h.why)}"` : ""}>Ask ${esc(possessive(h.name))} Navy for a letter against ${esc(h.against.map(powerName).join(" and "))}</button>
      <span class="m">Cr${MARQUE_FEE.toLocaleString()} paid on asking, granted or not; the answer in 1D days, and the ship needn't wait for it. ${esc(hand.who?.name ?? "Nobody")}, ${hand.skill} ${hand.dm >= 0 ? "+" : "−"}${Math.abs(hand.dm)}; standing with the Navy ${standing >= 0 ? "+" : "−"}${Math.abs(standing)} (${h.missions} naval mission${h.missions === 1 ? "" : "s"} done for it, +1 each up to five): ${Math.round(chance2D(dm, 8) * 100)}% to be granted</span></p>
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
export const prizeVerb = (p: Prize) => (p.salvage ? "Sell" : p.pirates ? "Hand in" : "Take before the prize court");

/** Prizes in company (marque.ts): each with her award, and the button to hand her in where she can be. Admin's Law tab. */
function prizesSection(g: GameState, u: Universe, here: World): string {
  const prizes = g.ship.prizes ?? [], cargoHere = prizeCargoValue(g, u, here);
  // Two rows a prize, so the narrow column isn't squashed a word to a line (the user's, 15 December 2026).
  const prizeRows = prizes.map((p) => {
    const why = prizeCourtHere(g, here, p), a = prizeAward(p, why ? cargoBase : cargoHere);
    return `<tr><td><b>${esc(p.type)} ${esc(p.name)}</b></td><td class="num">Cr${a.total.toLocaleString()}<span class="m">${why ? "about, at base prices" : "here"}</span></td>
      <td class="num"><button type="button" class="small" data-prizecourt="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>${p.salvage ? "Sell her" : p.pirates ? "Hand her in" : "Prize court"}</button></td></tr>
      <tr><td colspan="3"><span class="m">${p.salvage ? `found adrift ${p.taken}, for salvage` : p.pirates ? `taken from pirates ${p.taken}, for any starport or naval or scout base` : `taken ${p.taken} under ${esc(powers(p.issuer))} letter`} · ${Math.round(p.condition * 100)}% sound · ${p.cargo.length ? esc(p.cargo.map((c) => `${c.tons} t ${c.name}`).join(", ")) : "no cargo"} · prize crew ${esc(p.crew.join(" and "))}${why ? ` · ${esc(why)}` : ""}</span></td></tr>`;
  }).join("");
  return `<h3>Prizes in company</h3>
    ${prizes.length ? `<table class="trade"><tr><th>Prize</th><th class="num">Award</th><th></th></tr>${prizeRows}</table>` : `<p class="note">None. A merchant that strikes to an attack a letter covers can be taken whole (Piloting, after the fight): two of the crew sail her as the prize crew.</p>`}
    <details class="why how"><summary>How this works</summary><p class="note">House rules after the Drinaxian Companion: a prize court of the power whose letter she was taken under (a class A or B starport) condemns her, paying ${Math.round(PRIZE_SHARE * 100)}% of her value new for her damage, and ${Math.round(PRIZE_SHARE * 100)}% of what her cargo fetches there, in 1D days (at a naval or scout base, the lower of two 1D rolls). Goods looted under a letter sell openly in its issuer's space. Caught by the enemy, a letter is DM−2 on the sentence (not in the Imperium's courts).</p></details>`;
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
    ? `<p>Our name: <b class="${dm < 0 ? "gain" : dm > 0 ? "loss" : ""}">${esc(nameText(g))}</b> <span class="m">DM${dm < 0 ? "−" : "+"}${Math.abs(dm)} on a power's response to an attack of ours; it fades a point every 90 days</span></p>`
    : `<p>We have made no name as pirates.</p>`;
  // Each power's record, as it stands today (law.ts lawNow): only those with something on it.
  const powersHtml = lawIds(g).map((id) => {
    const l = lawNow(g, id), rows: string[] = [];
    const row = (k: string, v: string) => rows.push(`<dt>${k}</dt><dd>${v}</dd>`);
    if (l.warning) row("Warning", `<span class="loss">until ${l.warning.until}, for ${esc(l.warning.why)}</span> <span class="m">${esc(piracySeverity(violenceOf(circumstanceOf(g, id, l.warning.id ?? l.warning.why) ?? l.warning.violence)).name)}${l.warning.marque ? "; under a letter of marque" : ""}. Its ports, naval bases and patrols arrest us</span>`);
    if (l.advisory) row("Advisory", `DM+${l.advisory.dm} to their customs searches, until ${l.advisory.until}`);
    if (l.wanted) row("Extradition", `${esc(l.wanted.where)}'s request, to the worlds within ${l.wanted.parsecs} parsecs, until ${l.wanted.until}${l.wanted.bounty ? `; a Cr${l.wanted.bounty.toLocaleString()} bounty` : ""}${l.wanted.agents ? `; ${l.wanted.agents} agent${l.wanted.agents === 1 ? "" : "s"}${l.wanted.taskForce ? " (a task force)" : ""}` : ""}${l.warning ? "" : ` <span class="m">lapsed: it stands only while the Warning does</span>`}`);
    if (l.hunters?.length) row("Hunters", l.hunters.map((h) => `${h.tons.toLocaleString()} t searching from ${esc(h.where)}, until ${h.until}`).join("<br>"));
    row("PRI", `${l.pri} <span class="m">the Piracy Response Indicator, added to their response to each attack; it drops by 1 every 2D weeks without one</span>`);
    if (l.beaten) {
      const tons = (l.hunters ?? []).reduce((t, h) => t + h.tons, 0), b = l.beaten;
      const tier = Math.max(b >= 5 ? 3 : b >= 3 ? 2 : b >= 1 ? 1 : 0, tons >= 3000 ? 2 : tons >= 1000 ? 1 : 0);
      const falls = beatenFalls(g, id);
      row("Ships beaten", `${b} of theirs${falls ? `, falls to ${b - 1} about ${falls}` : ""}${tier ? ` <span class="m">they send heavier ships now: ${esc(LAW_TIERS[tier - 1]!.map((s) => s.name).join(", "))}</span>` : ""} <span class="m">it falls by 1 every 2D months without another of theirs beaten</span>`);
    }
    if (l.lastAttack) row("Last attack", `${l.lastAttack.date}, at ${esc(u.byHex.get(l.lastAttack.at)?.name ?? l.lastAttack.at)}`);
    // The offences on record (law.ts), each marked if a mission's: a pardon wipes the record only if all are.
    if (l.offences?.length) row("Offences", l.offences.map((o) => `${esc(o.why)} <span class="m">until ${o.until}${o.mission ? `; <span class="mission-note">a mission's (${esc(g.ship.patrons?.find((p) => p.id === o.mission)?.who ?? "a patron")})</span>` : ""}</span>`).join("<br>"));
    if (l.pardons?.length) row("Pardons", l.pardons.map((x) => `<span class="gain">${x.date}, from ${esc(x.who)}</span>${x.wiped.length ? ` <span class="m">wiped: ${esc(x.wiped.join(", "))}</span>` : ""}`).join("<br>"));
    const anything = l.warning || l.advisory || l.wanted || l.hunters?.length || l.pri || l.beaten || l.pardons?.length;
    return anything ? `<h4>${esc((l.name ?? id).replace(/^the /, "The "))}</h4><dl>${rows.join("")}</dl>` : "";
  }).join("");
  // At ports: a case waiting, arrangements with the police, exiles.
  const arranged = Object.entries(g.ship.arranged ?? {}).filter(([, until]) => live(until))
    .map(([at, until]) => `<li>The port police at ${esc(u.byHex.get(at)?.name ?? at)} wave us through until ${until}.</li>`);
  const exiled = (g.ship.exiled ?? []).map((at) => `<li>Exiled from ${esc(u.byHex.get(at)?.name ?? at)}: its traffic control turns us away.</li>`);
  const court = g.ship.court ? [`<li class="loss">A case waits before ${esc(g.ship.court.where)}'s court: ${esc(g.ship.court.what)}.</li>`] : [];
  // Safe conduct while an official patron's contract runs (missions.ts safeConductAt).
  const safe = (g.ship.patrons ?? []).filter((p) => p.taken && !p.done && p.mission.official)
    .map((p) => `<li class="gain">Safe conduct at ${p.station ? `the ${p.station} base at ` : ""}${esc(p.where)} while ${esc(p.who)}'s contract runs: no arrest, no check, no search.</li>`);
  const ports = [...court, ...safe, ...arranged, ...exiled];
  // Corsair bases known: found by a scan, or a rumour of one (which may be false), nearest first.
  const found = g.ship.corsairs ?? [];
  const rumoured = (g.ship.rumours ?? []).filter((r) => r.kind === "base" && !found.some((f) => f.at === r.about));
  const searched = (at: string) => baseRumourDisproved(g, u, at);
  const bases = [
    ...found.map((f) => ({ at: f.at, text: `on ${esc(f.name)}`, note: `found ${f.date}` })),
    ...rumoured.map((r) => searched(r.about)
      ? { at: r.about, text: "searched: none found", note: `a rumour heard at ${esc(r.where)}, ${r.heard}: every world and moon scanned, and no base` }
      : { at: r.about, text: "somewhere in the system", note: `a rumour heard at ${esc(r.where)}, ${r.heard}: unconfirmed` }),
  ].map((x) => { const w = u.byHex.get(x.at); return { ...x, w, pc: w ? parsecs(here, w) : 99 }; }).sort((a, b) => a.pc - b.pc);
  const basesHtml = bases.length
    ? `<table class="trade"><tr><th>System</th><th>Where</th><th class="num">Parsecs</th></tr>${bases.map((x) => `<tr><td>${esc(x.w?.name ?? x.at)}<span class="m">${esc(x.w ? authorityOf(x.w, u).name : "")}</span></td><td>${x.text}<span class="m">${x.note}</span></td><td class="num">${x.pc === 0 ? "here" : x.pc}</td></tr>`).join("")}</table>`
    : `<p class="note">None known. A Detailed Scan of a world finds one hidden there (Effect 4+), and rumours tell of others.</p>`;
  // Landed at one: its forger.
  let forger = "";
  if (atCorsairBase(g)) {
    const d = baseDoctoring(g, here), busy = (g.ship.busy?.tasks ?? []).some((x) => x.label === DOCTORING);
    const why = !d ? null : busy ? "Already dealing with an official" : d.cost > g.ship.credits ? `The account has Cr${g.ship.credits.toLocaleString()}` : null;
    forger = `<h3>The base's forger</h3>${d ? `<p>For Cr${d.cost.toLocaleString()}, ${esc(d.clears.join("; "))} can go missing from ${esc(possessive(d.auth.name))} records.</p>
      <p><button type="button" class="act" id="law-basedoctor" ${why ? `disabled title="${esc(why)}"` : ""}>Have our record with ${esc(d.auth.name)} doctored · Cr${d.cost.toLocaleString()}</button>
      <span class="m">certain, 1D days; only ${esc(possessive(d.auth.name))}, whose space this is; the PRI stays</span></p>`
      : `<p class="note">${esc(authorityOf(here, u).name.replace(/^the /, "The "))}, whose space this is, has nothing on us to doctor.</p>`}`;
  }
  // Prizes waiting to be handed in come first: at the foot of the column the button was missed (the user's, 15 December 2026).
  const prizesHtml = prizesSection(g, u, here), first = (g.ship.prizes ?? []).length > 0;
  return `${first ? prizesHtml.replace("<h3>", '<h3 class="top">') : ""}<h3${first ? "" : ' class="top"'}>Pirate rating</h3>${nameHtml}
    <h3>The powers</h3>${powersHtml || `<p class="note">No power has anything on us.</p>`}
    ${ports.length ? `<h3>At ports</h3><ul>${ports.join("")}</ul>` : ""}
    ${marqueSection(g).replace('<h3 class="top">', "<h3>")}${first ? "" : prizesHtml}
    <h3>Corsair bases</h3>${basesHtml}${forger}
    <details class="why how"><summary>How this works</summary><p class="note">Each power keeps its own record on the ship (the Drinaxian Companion pp70-73, and house rules), and the record stays with the ship if she is laid up. The Warning is what gets us arrested; an extradition request reaches other powers' ports only while it stands. A starport official, found through the black market, can doctor one entry off the local power's lists, for a price and a check. A corsair base pays no heed to any of it, and its forger reworks the record with the power whose space it is in: the Warning, the Advisory, the extradition request and the hunters, for five times a starport official's price, with no check.</p></details>`;
}

/** The Law tab's buttons: the prize court, the corsair base's forger. */
export function wireLaw(b: HTMLElement, u: Universe, here: World): void {
  b.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-prizecourt], #law-basedoctor");
    if (!el || (el as HTMLButtonElement).disabled) return;
    try {
      if (el.id === "law-basedoctor") writeGame(doctorAtBase(S.game!, here));
      else if (el.dataset.prizecourt) handInPrize(u, here, el.dataset.prizecourt);
    } catch (err) { showMessage(errText(err)); }
  });
}

/** Hands in a prize here (marque.ts): the Law tab's button and Piloting's. Throws where she can't be. */
export function handInPrize(u: Universe, here: World, id: string): void {
  const r = condemnPrize(S.game!, here, S.crew, id, prizeCargoValue(S.game!, u, here));
  S.crew = r.crew;
  writeCrew(S.game!.ship.crewSeed, S.crew);
  writeGame(r.g);
}
