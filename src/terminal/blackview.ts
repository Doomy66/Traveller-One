/**
 * Comms' black market: finding a contact, dealing in what is banned, and the officials who can be bought.
 */
import { cr, signed, esc, possessive } from "../shared/text";
import type { GameState } from "../shared/game";
import type { Universe, World } from "../shared/universe";
import { inspectionChance } from "../shared/trade/inspection";
import { fixerBriber, briber, isContraband, blackProspects, blackSaleValue, allBlackValue, hasBlackMarket, contactAt, streetwise, fixerAt, searchChance, checkChance, finding, FIXER, streetwiseOf, searchParty, portSupplierDM, supplierTries, supplierDM, dealing, blackDealer, blackMarketOf, blackPurchasePct, doctorable, baseDoctoring, doctorAtBase, arrangedAt, policeCost, bribeLawDM, lookForSupplier, doctorLists, arrangePolice, hireFixer, buyBlack, sellBlack } from "../shared/trade/contraband";
import { S } from "./session";
import { canTrade, resaleBlock, stolenBlock } from "../shared/trade/market";
import { stolenHtml } from "./stolenview";
import { portSecurityOf } from "../shared/bases";
import { tonsSlider, buyLabel, onButton, wireSliders } from "./html";
import { canAct, chance as chance2D, untrainedText } from "../shared/skills";
import { portLawOf, authorityOf } from "../shared/law";
import { BASE_REACH } from "../shared/corsair";
import { show, current, written } from "./shell";
import { doing } from "../shared/tasks";
import type { Dealings } from "./dealings";

/** Who talks to officials on Comms' Contacts tab: the crew's best, or the hired fixer when the captain picks them. */
let bribeVia: "crew" | "fixer" = "crew";

/** Whether the fixer does the talking: picked, hired here, and better than the crew's best (only then are they offered). */
const fixerChosen = (g: GameState, w: World) => { const f = fixerBriber(g, w); return bribeVia === "fixer" && !!f && f.dm > briber(g, S.crew).dm; };

/** Who the captain sends to look for the black market, by name: empty, the crew's best. */
const bmPicked = new Set<string>();

const howBlack = `<details class="why how"><summary>How this works</summary><p class="note">Core Rulebook pp242-245 and 256-257. Finding a supplier is an Average (8+) Streetwise check; a fixer is a local broker for illegal goods. The supplier has the illegal goods this world's trade codes make, and one more. A locally banned good sells at the higher of its Sale DM and the Law Level less the ban's level. Caught with contraband, it is seized and the court sentences: 2D + the Law Level (less a local ban's level), less an Advocate check's Effect. Searches finding it on 8+ is a house rule.</p></details>`;

/** The contraband aboard, wherever the ship is: what the black market here offers for it once a contact is found. */
function contrabandHtml(d: Dealings, offered: boolean): string {
  const { inspected, port, trading, g, u, here } = d;
  const mine = g.ship.hold.map((l, i) => ({ l, i })).filter(({ l }) => l.kind === "goods" && isContraband(l, here));
  return `${stolenHtml(d)}<h3>Contraband aboard</h3>${mine.length ? `<table class="trade"><tr><th>Lot</th><th class="num">Tons</th><th class="num">Paid / t</th><th>Offered here</th><th></th></tr>
    ${mine.map(({ l, i }) => { if (l.kind !== "goods") return "";
      const from = `<td>${esc(l.name)}<span class="m">from ${esc(u.byHex.get(l.from)?.name ?? l.from)}, ${l.bought}${l.hidden ? `, stowed ${l.hidden === "fuel" ? "in the fuel tanks" : "in a hidden compartment"}` : ""}</span></td><td class="num">${l.tons}</td><td class="num">${cr(l.paid)}</td>`;
      if (l.mission) return `<tr>${from}<td><span class="m">A patron's cargo: delivered for the job, not sold.</span></td><td></td></tr>`;
      if (!offered) return `<tr>${from}<td><span class="m">${trading ? "Find a contact to sell it." : "Banned here."}</span></td><td></td></tr>`;
      const v = blackSaleValue(g, here, S.crew, l, port), gain = v.total - l.paid * v.tons, some = v.left > 0, again = stolenBlock(g, here, l) ?? resaleBlock(g, here, l, port);
      return `<tr>${from}
        <td>${again ? `<span class="m">${esc(again)}</span>` : `<b>${cr(v.perTon)}</b>/t (${v.pct}%${v.glut ? `, glutted by our sales: DM−${v.glut}` : ""}): profit <span class="${gain >= 0 ? "gain" : "loss"}">${gain >= 0 ? "+" : "−"}${cr(Math.abs(Math.round(gain / v.tons)))}/t</span> <span class="mi">(${cr(v.total)} for the ${v.tons} t${some ? " this buyer wants" : ""}, ${gain >= 0 ? "+" : "−"}${cr(Math.abs(gain))} in all)</span>`}</td>
        <td class="num">${again ? "" : `<button type="button" class="small" data-bmsell="${i}"${inspected ? ` disabled title="${esc(inspected)}"` : ""}>Sell${some ? ` (${v.tons} t)` : ""}</button>${some ? `<button type="button" class="small" data-bmsellall="${i}"${inspected ? ` disabled title="${esc(inspected)}"` : ` title="Sell all ${l.tons} t, buyer after buyer: ${cr(allBlackValue(g, here, S.crew, i, port))} in all"`}>Sell all</button>` : ""}`}</td></tr>`; }).join("")}</table>` : `<p class="note">None that is banned here.</p>`}`;
}

/** Officials to be bought, through the contact (contraband.ts, house rules): the watch lists doctored, the port police arranged. */
/**
 * A corsair base's forger (contraband.ts baseDoctoring): our record with each power within its reach, doctored. On
 * Admin's Law tab and Comms' Contacts (the user's, 19 December 2026: looked for with the black market). Its buttons
 * carry data-forge, the power's id, on both (wireForger).
 */
export function forgerHtml(g: GameState, here: World, u: Universe): string {
  const working = g.ship.forging ?? [], ds = baseDoctoring(g, here, u).filter((d) => !working.some((f) => f.auth.id === d.auth.id));
  const at = working.map((f) => `<p class="gain">At work on our record with ${esc(f.auth.name)}: done by ${f.due}. Any attack on ${esc(possessive(f.auth.name))} record meanwhile undoes it.</p>`).join("");
  const offers = ds.map((d) => `<p>For ${cr(d.cost)}, ${esc(d.clears.join("; "))} can go missing from ${esc(possessive(d.auth.name))} records.</p>
      <p><button type="button" class="act" data-forge="${esc(d.auth.id)}" ${d.cost > g.ship.credits ? `disabled title="The account has ${cr(g.ship.credits)}"` : ""}>Have our record with ${esc(d.auth.name)} doctored · ${cr(d.cost)}, 1D days</button></p>`).join("");
  return `<h3>The base's forger</h3>${at}${offers || (at ? "" : `<p class="note">No power within ${BASE_REACH} parsecs of the base has anything on us to doctor.</p>`)}
    ${offers ? `<p class="m">Certain, for any power within ${BASE_REACH} parsecs of the base; the PRI stays. Paid now, and the ship needn't wait: the record changes when the work is done, unless we attack anyone in that power's space meanwhile.</p>` : ""}`;
}

/** The forger's buttons (forgerHtml), wherever they are shown. */
export function wireForger(b: HTMLElement, here: World, u: Universe): void {
  b.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-forge]");
    if (el && !el.disabled) written(doctorAtBase(S.game!, here, el.dataset.forge!, u));
  });
}

function officialsHtml(d: Dealings): string {
  const { atBase, g, here } = d;
  if (!dealing(g, here) || atBase) return "";
  // The crew's best does the talking; a hired fixer who would do better is offered too, never used without asking.
  const ours = briber(g, S.crew), fixer = fixerBriber(g, here), better = fixer && fixer.dm > ours.dm ? fixer : null;
  const viaFixer = !!better && bribeVia === "fixer", b = viaFixer ? better! : ours, cut = viaFixer ? FIXER.cut : 0;
  const busy = doing(g, "doctor", "bribe");
  const odds = (dm: number) => `${Math.round(chance2D(b.dm + dm, 8) * 100)}%`;
  const entries = doctorable(g, here).map((e) => ({ ...e, cost: Math.round(e.cost * (1 + cut)) }));
  const auth = authorityOf(here), until = arrangedAt(g, here), cost = Math.round(policeCost(here) * (1 + cut));
  const pickWho = (id: "crew" | "fixer", who: { text: string }) => `<label class="opt"><input type="radio" name="bribe-via" value="${id}" ${(id === "fixer") === viaFixer ? "checked" : ""}> ${esc(who.text)}</label>`;
  const btn = (attrs: string, label: string, price: number, why: string | null) =>
    `<button type="button" class="act" ${attrs} ${why ? `disabled title="${esc(why)}"` : price > g.ship.credits ? `disabled title="The account has ${cr(g.ship.credits)}"` : ""}>${label} · ${cr(price)}</button>`;
  return `<h3>Officials</h3>
    <p class="m">The contact knows who can be bought. Doing the talking, our best at Persuade (INT or SOC)${better ? ", or the fixer, who would do better" : ""}:</p>
    ${better ? `<div class="bribe-via">${pickWho("crew", ours)}${pickWho("fixer", better)}</div>` : `<p><b>${esc(ours.text)}</b></p>`}
    <p class="m">Law Level ${here.profile.law}: DM${bribeLawDM(here) < 0 ? `−${-bribeLawDM(here)}` : "+0"}. Average (8+). Refused, nothing is paid; refused badly (Effect −6 or worse), the official keeps the money and reports us.</p>
    ${entries.length ? entries.map((e) => `<p>${btn(`data-doctor="${e.what}"`, `Have ${esc(e.label)} doctored off ${esc(possessive(auth.name))} lists`, e.cost, busy ? "Already dealing with an official" : null)}
      <span class="m">1D days; ${odds(e.dm)} chance. Gone from every port of ${esc(auth.name)}; its hunters and PRI stay as they are.</span></p>`).join("")
      : `<p class="m">${esc(auth.name.replace(/^the /, "The "))} has nothing on us to doctor.</p>`}
    <p>${until ? `<span class="gain">The port police here wave us through until ${until}.</span>`
      : `${btn('id="bm-police"', "Arrange things with the port police", cost, busy ? "Already dealing with an official" : portLawOf(here) === 0 || !portSecurityOf(here).force ? "Nothing to arrange" : null)}
      <span class="m">1D hours; ${odds(bribeLawDM(here))} chance. For three months, arriving here: no arrest on the watch lists, no check, no search.</span>`}</p>`;
}

/**
 * The black market (contraband.ts): finding a supplier or hiring a fixer, `top`; then buying and selling what is banned
 * here, and the contraband aboard, `bottom`.
 */
export function blackHtml(d: Dealings): { top: string; bottom: string } {
  const { atBase, comp, free, hint, infoBtn, ours, period, port, station, trading, stationName, g, u, here } = d;
  const blackHead = `<h3 class="top">Black market${atBase ? " at the corsair base" : trading ? ` at ${esc(here.name)}` : ""}</h3>`;
  const head = `<h3 class="top">A black market contact${trading && !atBase ? ` at ${esc(here.name)}` : ""}</h3>`;
  if (station) return { top: `<p class="note">No black market at a ${esc(stationName.toLowerCase())}.</p>`,
    bottom: `${contrabandHtml(d, false)}${howBlack}` };
  if (!trading) return { top: `<h3 class="top">Looking for contacts</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to look for contacts." : `${esc(here.name)} has no starport.`}</p>`,
    bottom: `${blackHead}<p class="note">Only in port.</p>${contrabandHtml(d, false)}${howBlack}` };
  const law = here.profile.law;
  if (!atBase && !hasBlackMarket(here)) return { top: `${head}<p class="note">Law Level 0: nothing is enforced at ${esc(here.name)}, so there is no black market to find.</p>`,
    bottom: `${blackHead}<p class="note">None: nothing is banned here, so anything sells on the open market, stolen goods too.</p>${contrabandHtml(d, false)}${howBlack}` };
  const c = contactAt(g, here), sw = streetwise(S.crew), fixer = fixerAt(here, period);
  const sec = portSecurityOf(here);
  const pct = (where: "hold" | "compartment" | "fuel") => `${Math.round(searchChance(g, here, sec.searchDM, where, u) * 100)}%`;
  const risk = `<p>Law Level <b>${law}</b>. Banned here: the illegal goods (banned everywhere)${law >= 3 ? ", and Advanced Weapons (military weapons, banned from Law Level 3)" : ""}.
    The starport keeps its own law, Law Level ${portLawOf(here)}, with ${esc(sec.name)}${sec.force ? `: ${Math.round(inspectionChance(g, here, u) * 100)}% chance of an inspection each time we arrive, and ${Math.round(checkChance(g, here, u) * 100)}% of a police check; a search finds contraband in the hold ${pct("hold")} of the time${comp.concealed ? `, in the concealed compartments ${pct("compartment")}` : ""}${comp.fuel ? `, in the fuel tank compartments ${pct("fuel")}` : ""}` : ": nobody checks or searches ships there"}.</p>`;
  let contact: string;
  if (atBase) contact = `<p>The corsair base deals openly in what is illegal everywhere: no supplier to find, no fixer, no police, no search. ${esc(ours.name)} deals for us.</p>`;
  else if (c && finding(g)) contact = `<p>${c.via === "fixer" ? "Meeting the fixer" : `${esc(c.who)} is asking around for a supplier`}. The bridge HUD can fast-forward.</p>`;
  else if (c?.found) contact = `<p>${c.via === "fixer" ? `Our fixer (Streetwise ${c.skill}) deals for us: +${(c.skill ?? 0) + FIXER.dm} on the price roll, and takes ${FIXER.cut * 100}% of every deal` : `${esc(c.who)} found a supplier; ${esc(ours.name)} deals for us`}. ${c.until ? `The contact stays until ${c.until}, in port or not.` : "The contact lasts until the ship leaves port."}</p>`;
  else contact = `${c ? `<p class="loss">${esc(c.who)} found no black market last time.</p>` : ""}
    ${(() => {
      // Who to send: anyone aboard, each on their own (the best ticked unless chosen); the order they count as tries in.
      const all = S.crew.filter(canAct).map((m) => ({ m, h: streetwiseOf(m) })).sort((a, b) => b.h.dm - a.h.dm);
      const party = searchParty(g, here, S.crew, [...bmPicked]);
      const rows = all.map(({ m, h }) => { const p = party.find((x) => x.m === m);
        return `<label class="row"><input type="checkbox" data-bmwho="${esc(m.name)}" ${p ? "checked" : ""}> ${esc(m.name)} <span class="m">Streetwise ${h.untrained ? untrainedText(h) : h.level},${h.stat} ${signed(h.statDM)}${p ? ` · ${Math.round(p.chance * 100)}%` : ""}</span></label>`; }).join("");
      const any = 1 - party.reduce((q, p) => q * (1 - p.chance), 1);
      return `<details${bmPicked.size ? " open" : ""}><summary>Who goes: ${esc(party.map((p) => p.m.name).join(", ") || "nobody")} · ${Math.round(any * 100)}% ${party.length > 1 ? "that one of them finds" : "to find"} one</summary>
        ${rows}<p class="note">Each searches on their own, all at once: DM−1 for every search made at ${esc(here.name)} earlier this month (each of them counts for any search after). The first to find a supplier ends the search.</p></details>`;
    })()}
    <p><button type="button" class="act" id="bm-look">Look for a supplier · 1D days</button>
      <span class="m">${esc(sw.m?.name ?? "Nobody")}, Streetwise ${signed(sw.dm)} with EDU or SOC${portSupplierDM(here) ? `, +${portSupplierDM(here)} for the starport` : ""}${supplierTries(g, here) ? `, −${supplierTries(g, here)} for the tries this month` : ""}: ${Math.round(chance2D(supplierDM(g, here, S.crew), 8) * 100)}% to find one</span></p>
    <p><button type="button" class="act" id="bm-fixer">Hire a fixer · 1D hours</button>
      <span class="m">Streetwise ${fixer.skill}, +${FIXER.dm} for knowing the trade; takes ${FIXER.cut * 100}% of every deal. Fixers have been known to inform on their clients.</span></p>`;
  let goods = "";
  if (dealing(g, here)) {
    const bd = blackDealer(g, here, S.crew);
    const offers = blackMarketOf(here, period, g.ship.market).map((o) => {
      const pct = blackPurchasePct(here, period, o.good, bd, port);
      const price = Math.round(o.good.base * pct / 100 * (1 + bd.cut));
      const can = Math.max(0, Math.min(o.tons, free, Math.floor(g.ship.credits / price)));
      return { ...o, pct, price, can, best: blackProspects(u, g, here, o.good, price, ours) };
    });
    goods = !offers.length ? `${blackHead}<p class="note">Nothing illegal for sale here this month.</p>` : `${blackHead}<table class="trade"><tr><th>Goods</th><th class="num">Tons</th><th class="num">Asking / t</th><th>Expected on black markets nearby</th><th></th></tr>
      ${offers.map((o) => `<tr class="${o.tons ? "" : "sold"}"><td>${esc(o.good.name)} ${infoBtn(o.good)}<span class="m">base ${cr(o.good.base)}</span></td>
        <td class="num">${o.tons || "sold out"}</td><td class="num">${cr(o.price)}<span class="m">${o.pct}% of base${bd.cut ? `, plus the fixer's ${Math.round(bd.cut * 100)}%` : ""}</span></td><td>${hint(o.best, o.good)}</td>
        <td class="num">${tonsSlider("bmd66", o.good.d66, o.can, o.price)}
          <button type="button" class="small" data-bmbuy="${o.good.d66}" ${o.can < 1 ? `disabled title="${!o.tons ? "Sold out" : free < 1 ? "The hold is full" : "Not enough credits for a ton"}"` : ""}>${buyLabel(o.can, o.price)}</button></td></tr>`).join("")}
    </table>`;
    goods += contrabandHtml(d, true);
  } else goods = `${blackHead}<p class="note">${atBase ? "" : "Find a supplier or hire a fixer (above) to deal here."}</p>${contrabandHtml(d, false)}`;
  return { top: `${head}${atBase ? "" : risk}${contact}${officialsHtml(d)}${atBase ? forgerHtml(g, here, u) : ""}`, bottom: `${goods}${howBlack}` };
}

/** The black market's buttons, and who goes looking. */
export function wireBlack(b: HTMLElement, d: Dealings): void {
  const { port, here } = d;
  if (d.atBase) wireForger(b, here, d.u);
  // A goods slider: its Buy button says how much and what it costs, as the Market's.
  wireSliders(b);
  for (const r of b.querySelectorAll<HTMLInputElement>('input[name="bribe-via"]')) {
    r.addEventListener("change", () => { bribeVia = r.value as "crew" | "fixer"; show("comms"); });
  }
  // Who goes looking for the black market: ticked on or off, and the panel drawn again with their odds.
  b.addEventListener("change", (e) => {
    const who = (e.target as HTMLInputElement).dataset?.bmwho;
    if (who === undefined) return;
    const box = e.target as HTMLInputElement;
    if (!bmPicked.size) for (const x of b.querySelectorAll<HTMLInputElement>("input[data-bmwho]")) if (x !== box && x.checked) bmPicked.add(x.dataset.bmwho!);
    if (box.checked) bmPicked.add(who); else bmPicked.delete(who);
    show(current);
  });
  onButton(b, (el, set) => {
    if (el.id === "bm-look") written(lookForSupplier(S.game!, here, S.crew, [...bmPicked]));
    else if (el.id === "bm-police") written(arrangePolice(S.game!, here, S.crew, fixerChosen(S.game!, here)));
    else if (el.id === "bm-fixer") written(hireFixer(S.game!, here));
    else if (set.doctor) written(doctorLists(S.game!, here, S.crew, set.doctor as "warning" | "advisory", fixerChosen(S.game!, here)));
    else if (set.bmbuy) {
      const n = Number(b.querySelector<HTMLInputElement>(`input[data-bmd66="${set.bmbuy}"]`)?.value ?? 0);
      if (n > 0) written(buyBlack(S.game!, here, S.crew, Number(set.bmbuy), Math.floor(n), port));
    } else if (set.bmsell) written(sellBlack(S.game!, here, S.crew, Number(set.bmsell), port));
    else if (set.bmsellall) written(sellBlack(S.game!, here, S.crew, Number(set.bmsellall), port, true));
  });
}
