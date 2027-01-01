/**
 * Admin's accounts: the mortgage, the ledger and the books, and ships laid up.
 */
import { cr, esc, plural } from "../shared/text";
import { type GameState } from "../shared/game";
import { S } from "./session";
import { subsectorOfWorld } from "../shared/universe";
import { dayOf, addDays, PERIOD_DAYS, clockHours } from "../shared/calendar";
import { mortgageState, bankPort, refinanceTerms, refinanceBlock, DEMAND_DAYS, loanShip, MORTGAGE_PAYMENTS, payoffAmount } from "../shared/mortgage";
import { daysLaidUp, BERTH_DAYS, LAY_UP_DAYS, type ParkedShip } from "../shared/fleet";
import { SHIP } from "../shared/ship";
import { hereOf } from "../shared/whereabouts";
import { atStarport } from "../shared/bases";
import { readSettings } from "../shared/settings";
import { laidUp, loanParked } from "../shared/laidup";
import { BOOK_KINDS, cargoAtCost, filed, type BookKind } from "../shared/books";

/**
 * The ships in Admin (fleet.ts): the one flown, and any laid up, where she lies, how long, what her berthing is
 * doing, and which carries the mortgage. Only with a ship laid up: one ship needs no list.
 */
export function shipsHtml(g: GameState): string {
  const list = laidUp(g.ship);
  if (!list.length) return "";
  const u = S.universe;
  const where = (at: string, port: string, loc: { mode: string }) => {
    const w = u?.byHex.get(at);
    const sub = u && w ? `, ${esc(subsectorOfWorld(u, w))}` : "";
    return `${esc(port)} <span class="m">${loc.mode === "landed" ? "downport" : "highport"} · ${esc(w?.name ?? at)} (${at})${sub}</span>`;
  };
  const paidOff = mortgageState(g).paidOff, onLaid = loanParked(g.ship);
  const row = (p: ParkedShip) => {
    const days = daysLaidUp(g, p), berthEnds = addDays(p.since, BERTH_DAYS);
    const berth = dayOf(g.date) < dayOf(berthEnds) ? `berthing weekly until ${berthEnds}` : "in the yard's store, nothing to pay";
    return `<tr><td><b>${esc(p.name)}</b><span class="m">${esc(p.type)}</span></td><td>${where(p.at, p.port, p.loc)}${p.delivery ? `<span class="m">on her way to ${esc(p.delivery.port)}, due ${p.delivery.due}</span>` : ""}</td>
      <td>since ${p.since}<span class="m">${plural(days, "day")}; ${berth}${days >= LAY_UP_DAYS ? "; needs the annual overhaul to be taken back" : ""}</span></td>
      <td>${p.loan && !paidOff ? "on her" : "paid off"}</td></tr>`;
  };
  const flownWhere = (() => { const w = u?.byHex.get(g.at); return w ? `${esc(w.name)} <span class="m">${esc(g.at)}</span>` : esc(g.at); })();
  return `<h3>Ships</h3>
    <table class="trade"><tr><th>Ship</th><th>Where</th><th>Laid up</th><th>Mortgage</th></tr>
      <tr><td><b>${esc(SHIP.name)}</b><span class="m">${esc(SHIP.type)}</span></td><td>${flownWhere}<span class="m">flown</span></td><td></td><td>${onLaid || paidOff ? "paid off" : "on her"}</td></tr>
      ${list.map(row).join("")}
    </table>
    <p class="note">Take one back or sell her at the Shipyard (Comms) where she lies.</p>`;
}

/** The mortgage in Admin: where it stands, and paying what is due. */
export function mortgageHtml(g: GameState): string {
  const mg = mortgageState(g);
  if (mg.paidOff) return g.ship.mortgageCleared
    ? `<p>The ${esc(SHIP.type)} is paid for: the mortgage was paid off early on ${g.ship.mortgageCleared}.</p>`
    : `<p>The ${esc(SHIP.type)} is paid for: ${cr(mg.total)} repaid on a price of ${cr(mg.price)}${mg.shares ? `, less ${plural(mg.shares, "ship share")}` : ""}.</p>`;
  const yearsLeft = mg.paymentsLeft * PERIOD_DAYS / 365;
  const here = S.universe ? hereOf(S.universe, g) : null;
  const atBank = !!here && bankPort(here) && atStarport(g.ship.loc);
  const t = refinanceTerms(g), refiWhy = refinanceBlock(g);
  const warn = mg.demandBy
    ? `<p class="loss"><b>Final demand.</b> Pay everything owed, ${cr(mg.owed)}, by ${mg.demandBy} (${(mg.demandDays ?? 0) >= 0 ? `${mg.demandDays} days` : "past due"}), or the bank takes the ship: at once in any class A or B starport. Keep away from those and we are skipping on our debts: in each new system we jump to the bank's tracers may find us (2D 8+, Core p153), and then she is taken at any starport there. Refinancing also stops it.${S.game!.ship.hunted && (mg.demandDays ?? 0) < 0 ? ` <b>The tracers found us at ${esc(S.universe?.byHex.get(S.game!.ship.hunted.at)?.name ?? S.game!.ship.hunted.at)}.</b>` : ""}</p>`
    : mg.flagged ? `<p class="loss">The bank has flagged the ship: ${mg.months} payments behind. At Imperial class A and B starports fuel, spares, overhauls and yard work cost 10% more and there are no freight or mail contracts. A third missed payment brings a final demand (${DEMAND_DAYS} days to pay).</p>`
    : mg.months ? `<p class="loss">A payment is late: a late fee of 10% is added. Two behind, the bank flags the ship.</p>` : "";
  const refi = `<p>${atBank
    ? `<button type="button" class="small" id="refinance" ${refiWhy ? `disabled title="${esc(refiWhy)}"` : ""}>Refinance here</button> <span class="m">${refiWhy ? `${esc(refiWhy)}. It ` : ""}rolls ${mg.fees ? `the late fees (${cr(mg.fees)}) and ` : ""}a charge of ${cr(t.charge)} into the loan; payments become ${cr(t.payment)}, ${t.paymentsLeft} of them${mg.months ? ", and the arrears are spread over them" : ""}.</span>`
    : `<span class="m">The mortgage can be refinanced at a class A or B starport once we are behind with it: a charge of 2% of what is still to pay, added to the loan, for payments a quarter lower, once a year.</span>`}</p>`;
  return `${warn}
    ${mg.months
      ? `<p class="pay due">Mortgage due${mg.days < 0 ? ` since ${mg.due} (${-mg.days} day${mg.days === -1 ? "" : "s"} overdue)` : " today"}: <b>${cr(mg.owed)}</b>${mg.months > 1 ? ` (${mg.months} payments)` : ""}
          <button type="button" class="act" id="paymortgage" ${mg.canPay ? "" : "disabled"}>Pay the mortgage</button></p>
         ${mg.canPay ? "" : `<p class="note">The account is ${cr(mg.owed - g.ship.credits)} short.</p>`}`
      : `<p class="pay">Next payment ${mg.due}, in ${plural(mg.days, "day")}: ${cr(mg.payment)}.</p>`}
    <dl>
      <dt>Price</dt><dd>${cr(mg.price)} <span class="m">the ${esc(loanShip(g).type)}${loanParked(g.ship) ? `, laid up at ${esc(loanParked(g.ship)!.port)}` : ""}</span></dd>
      <dt>Ship shares</dt><dd>${mg.shares ? `${mg.shares}, ${cr(mg.sharesCr)} off <span class="m">the crew's, pooled while they are aboard</span>` : `none <span class="m">${readSettings().poolShipShares ? "nobody aboard has any to spend" : "pooling ship shares is off (Settings)"}</span>`}</dd>
      <dt>Lent</dt><dd>${cr(mg.lent)} <span class="m">to be repaid twice over${mg.refinanced ? " with what refinancing added" : ""}, ${cr(mg.total)}${mg.refinanced ? "" : `, in ${MORTGAGE_PAYMENTS} payments`}</span></dd>
      <dt>Repaid</dt><dd>${cr(mg.repaid)}</dd>
      <dt>To pay off now</dt><dd><b>${cr(payoffAmount(g))}</b> <span class="m">what is left of the loan, without the interest to come${mg.fees ? ", and the late fees" : ""}</span></dd>
      <dt>Still to pay</dt><dd>${cr(mg.left)} <span class="m">${mg.paymentsLeft} payments of ${cr(mg.payment)}, about ${yearsLeft >= 1 ? `${Math.round(yearsLeft)} years` : `${Math.round(yearsLeft * 12)} months`}</span></dd>
    </dl>
    <p><button type="button" class="small" id="payoff" ${g.ship.credits >= payoffAmount(g) ? "" : `disabled title="The account is ${cr(payoffAmount(g) - g.ship.credits)} short"`}>Pay off the loan</button>
      <span class="m">${g.ship.credits >= payoffAmount(g) ? `settles the loan now for ${cr(payoffAmount(g))}.` : `the account is ${cr(payoffAmount(g) - g.ship.credits)} short of the ${cr(payoffAmount(g))} it takes.`}</span></p>
    ${refi}
    <details class="why how"><summary>How this works</summary><p class="note">Every four weeks, 1/240 of what was lent (Core Rulebook). More ship shares aboard, smaller payments; a shareholder leaving, larger.${mg.refinanced ? ` Refinanced ${plural(mg.refinanced, "time")}.` : ""} Automatic payment is ${readSettings().autoPayMortgage ? "on" : "off"} (Settings).</p></details>`;
}

/** The chart's size, in its own units (it scales to the panel's width). */
const LEDGER_W = 720, LEDGER_H = 180, LEDGER_PAD = { l: 64, r: 12, t: 10, b: 22 };

/**
 * The books' headings opened to show their goods (Sales, Purchases): shut by default, and kept as they were left when
 * Admin is drawn again (the user's, 15 December 2026). A click on the heading's row opens or shuts it.
 */
const booksOpen = new Set<string>();

/** Income and Spending shut by a click on their heading (open by default; the user's, 15 December 2026). */
const booksShut = new Set<string>();

document.addEventListener("click", (e) => {
  const sect = (e.target as Element | null)?.closest?.("table.books tr.sect");
  if (sect) {
    const body = sect.closest("tbody")!, k = body.getAttribute("data-sect")!, shut = !booksShut.delete(k);
    if (shut) booksShut.add(k);
    body.classList.toggle("shut", shut);
    sect.setAttribute("aria-expanded", String(!shut));
    return;
  }
  const tr = (e.target as Element | null)?.closest?.("table.books tr[data-fold]");
  if (!tr) return;
  const k = tr.getAttribute("data-fold")!, open = !booksOpen.delete(k);
  if (open) booksOpen.add(k);
  tr.classList.toggle("open", open);
  tr.setAttribute("aria-expanded", String(open));
  for (const r of tr.closest("table")!.querySelectorAll<HTMLElement>(`tr[data-of="${k}"]`)) r.hidden = !open;
});

/**
 * Where the money came from and went (books.ts booked, the user's ruling of 14 December 2026): by kind, this year,
 * last year and since the books began, income first; goods by name under Goods sold and Goods bought.
 */
export function booksHtml(g: GameState): string {
  const b = g.ship.books;
  if (!b?.since) return "";
  const year = g.date.slice(-4), last = String(Number(year) - 1);
  // The pending, not yet filed, counted under this year.
  const years = filed({ ...b.years, [year]: b.years[year] ?? {} }, b.pending ?? {}, year);
  const sum = (y: Record<string, number> | undefined, kind: string, detail?: string) => Object.entries(y ?? {})
    .filter(([k]) => (detail === undefined ? k === kind || k.startsWith(`${kind}:`) : k === `${kind}:${detail}`)).reduce((t, [, v]) => t + v, 0);
  const all = (kind: string, detail?: string) => Object.values(years).reduce((t, y) => t + sum(y, kind, detail), 0);
  const kinds = (Object.keys(BOOK_KINDS) as BookKind[]).filter((k) => Math.round(all(k)) !== 0);
  if (!kinds.length) return `<h3>Where the money went</h3><p class="note">Nothing booked since ${b.since}.</p>`;
  const sgn = (n: number) => (Math.round(n) ? `<span class="${n < 0 ? "loss" : "gain"}">${n < 0 ? "−" : "+"}${cr(Math.abs(Math.round(n)))}</span>` : `<span class="m">–</span>`);
  const row = (label: string, kind: string, detail?: string, sub = false, fold = false) =>
    `<tr${sub ? ` class="sub" data-of="${kind}"${booksOpen.has(kind) ? "" : " hidden"}` : fold ? ` data-fold="${kind}" class="fold${booksOpen.has(kind) ? " open" : ""}" aria-expanded="${booksOpen.has(kind)}" title="Show or hide the goods"` : ""}><td>${sub ? "&nbsp;&nbsp;" : ""}${fold ? `<span class="caret"></span>` : ""}${esc(label)}</td><td class="num">${sgn(sum(years[year], kind, detail))}</td><td class="num">${sgn(sum(years[last], kind, detail))}</td><td class="num">${sgn(all(kind, detail))}</td></tr>`;
  const goods = (kind: string) => [...new Set(Object.values(years).flatMap((y) => Object.keys(y).filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1))))]
    .sort((x, y) => Math.abs(all(kind, y)) - Math.abs(all(kind, x)));
  const rows = (list: BookKind[]) => list.map((k) => { const sub = k === "sales" || k === "purchases" ? goods(k) : [];
    return row(BOOK_KINDS[k], k, undefined, false, sub.length > 0) + sub.map((d) => row(d, k, d, true)).join(""); }).join("");
  const income = kinds.filter((k) => all(k) > 0).sort((x, y) => all(y) - all(x));
  const spending = kinds.filter((k) => all(k) < 0).sort((x, y) => all(x) - all(y));
  const net = (y?: Record<string, number>) => Object.values(y ?? {}).reduce((t, v) => t + v, 0);
  // Income and Spending each their own body, its heading a row that shuts it, with the section's total beside it.
  const section = (k: string, label: string, list: BookKind[]) => {
    const tot = (y?: Record<string, number>) => list.reduce((t, kind) => t + sum(y, kind), 0);
    return `<tbody data-sect="${k}"${booksShut.has(k) ? ` class="shut"` : ""}><tr class="sect" aria-expanded="${!booksShut.has(k)}" title="Show or hide ${label.toLowerCase()}">
      <th><span class="caret"></span>${label}</th><th class="num">${sgn(tot(years[year]))}</th><th class="num">${sgn(tot(years[last]))}</th><th class="num">${sgn(list.reduce((t, kind) => t + all(kind), 0))}</th></tr>${rows(list)}</tbody>`;
  };
  return `<h3>Where the money went</h3>
    <table class="trade books"><tr><th></th><th class="num">${year}</th><th class="num">${last}</th><th class="num">Since ${b.since}</th></tr>
    ${income.length ? section("income", "Income", income) : ""}
    ${spending.length ? section("spending", "Spending", spending) : ""}
    <tr><td><b>Net</b></td><td class="num"><b>${sgn(net(years[year]))}</b></td><td class="num"><b>${sgn(net(years[last]))}</b></td><td class="num"><b>${sgn(Object.values(years).reduce((t, y) => t + net(y), 0))}</b></td></tr></table>
    <p class="note">Every change to the account, booked by kind as it is made; anything else shows as Other. Click Income or Spending to shut or open it, and Goods sold or Goods bought to list them by good.</p>`;
}

/** The ship's balance over time: a step line, with what it has gained or lost. */
export function ledgerHtml(g: GameState): string {
  // The balance is the cash plus the goods in the hold at what was paid for them.
  const pts = (g.ship.ledger ?? []).map((p) => ({ ...p, credits: p.credits + (p.goods ?? 0) }));
  const goods = cargoAtCost(g), total = g.ship.credits + goods;
  const split = goods ? ` <span class="m">cash ${cr(g.ship.credits)} + cargo ${cr(goods)} at cost</span>` : "";
  if (pts.length < 2) return `<p>Balance <b>${cr(total)}</b>${split}.</p><p class="note">The graph starts with the next change to the account.</p>`;
  const nowH = Math.max(pts[pts.length - 1]!.h, clockHours(g));
  const at = (h: number) => { let c = pts[0]!.credits; for (const p of pts) { if (p.h > h) break; c = p.credits; } return c; };
  const change = (days: number) => total - at(nowH - days * 24);
  const diff = (n: number) => `<span class="${n >= 0 ? "gain" : "loss"}">${n >= 0 ? "+" : ""}${cr(n)}</span>`;
  const h0 = pts[0]!.h, span = Math.max(1, nowH - h0);
  const lo = Math.min(0, ...pts.map((p) => p.credits)), hi = Math.max(...pts.map((p) => p.credits), 1);
  // Three gridlines: the bottom, middle and top of the range, with room on the left for the longest of their labels.
  const ticks = [lo, (lo + hi) / 2, hi];
  const { r, t, b } = LEDGER_PAD, l = Math.max(LEDGER_PAD.l, 8 + 6.5 * Math.max(...ticks.map((v) => cr(v).length)));
  const x = (h: number) => l + ((h - h0) / span) * (LEDGER_W - l - r);
  const y = (c: number) => t + (1 - (c - lo) / (hi - lo)) * (LEDGER_H - t - b);
  let d = `M${x(h0).toFixed(1)},${y(pts[0]!.credits).toFixed(1)}`;
  for (const p of pts.slice(1)) d += `H${x(p.h).toFixed(1)}V${y(p.credits).toFixed(1)}`;
  d += `H${x(nowH).toFixed(1)}`;
  return `
    <p>Balance <b>${cr(total)}</b>${split} · last 4 weeks ${diff(change(28))} · since ${esc(pts[0]!.date)} ${diff(total - pts[0]!.credits)}</p>
    <p class="note">The graph covers everything recorded: every change to the account (cash, and cargo at what it cost) since ${esc(pts[0]!.date)}${pts.length >= 600 ? " (the last 600 changes)" : ""}.</p>
    <div class="ledger">
      <svg viewBox="0 0 ${LEDGER_W} ${LEDGER_H}" role="img" aria-label="The ship's balance since ${esc(pts[0]!.date)}">
        ${ticks.map((v) => `<line class="grid" x1="${l}" x2="${LEDGER_W - r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>
          <text class="axis" x="${l - 6}" y="${y(v).toFixed(1)}" text-anchor="end" dominant-baseline="middle">${cr(v)}</text>`).join("")}
        ${lo < 0 ? `<line class="zero" x1="${l}" x2="${LEDGER_W - r}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>` : ""}
        <text class="axis" x="${l}" y="${LEDGER_H - 4}">${esc(pts[0]!.date)}</text>
        <text class="axis" x="${LEDGER_W - r}" y="${LEDGER_H - 4}" text-anchor="end">${esc(g.date)}</text>
        <path class="line" d="${d}"/>
        <line class="cross" y1="${t}" y2="${LEDGER_H - b}" x1="0" x2="0" visibility="hidden"/>
        <circle class="dot" r="4" visibility="hidden"/>
        <rect class="hit" x="${l}" y="0" width="${LEDGER_W - l - r}" height="${LEDGER_H}" data-h0="${h0}" data-span="${span}"/>
      </svg>
      <div class="tip" hidden></div>
    </div>`;
}

/** The ledger's hover: a crosshair on the nearest change, with its date and the balance. */
export function wireLedger(root: HTMLElement, g: GameState): void {
  const svg = root.querySelector<SVGSVGElement>(".ledger svg");
  if (!svg) return;
  const pts = (g.ship.ledger ?? []).map((p) => ({ ...p, credits: p.credits + (p.goods ?? 0) }));
  const hit = svg.querySelector<SVGRectElement>(".hit")!, cross = svg.querySelector<SVGLineElement>(".cross")!;
  const dot = svg.querySelector<SVGCircleElement>(".dot")!, tip = root.querySelector<HTMLElement>(".ledger .tip")!;
  const path = svg.querySelector<SVGPathElement>(".line")!;
  const h0 = Number(hit.dataset.h0), span = Number(hit.dataset.span);
  const { r } = LEDGER_PAD, l = Number(hit.getAttribute("x"));
  hit.addEventListener("pointermove", (e) => {
    const box = svg.getBoundingClientRect();
    const sx = ((e.clientX - box.left) / box.width) * LEDGER_W;
    const h = h0 + ((sx - l) / (LEDGER_W - l - r)) * span;
    let p = pts[0]!;
    for (const q of pts) { if (q.h > h) break; p = q; }
    const px = l + ((p.h - h0) / span) * (LEDGER_W - l - r);
    // The line's height at that point, read off the path: the step it is on.
    const len = path.getTotalLength();
    let lo = 0, hi = len, pt = path.getPointAtLength(0);
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; pt = path.getPointAtLength(mid); if (pt.x < px + 0.5) lo = mid; else hi = mid; }
    for (const el of [cross, dot]) el.setAttribute("visibility", "visible");
    cross.setAttribute("x1", px.toFixed(1)); cross.setAttribute("x2", px.toFixed(1));
    dot.setAttribute("cx", px.toFixed(1)); dot.setAttribute("cy", pt.y.toFixed(1));
    tip.hidden = false;
    tip.innerHTML = `${esc(p.date)} ${String(Math.floor(p.hour)).padStart(2, "0")}:00<br><b>${cr(p.credits)}</b>`;
    const left = (px / LEDGER_W) * box.width;
    tip.style.left = `${Math.min(box.width - 140, Math.max(0, left + 10))}px`;
    tip.style.top = `${(pt.y / LEDGER_H) * box.height - 40}px`;
  });
  hit.addEventListener("pointerleave", () => { for (const el of [cross, dot]) el.setAttribute("visibility", "hidden"); tip.hidden = true; });
}
