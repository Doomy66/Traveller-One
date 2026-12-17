/**
 * Admin's Accounts tab: the account, what is owed, the crew's pay and their part in the ship.
 */
import { cr } from "../shared/text";
import type { GameState } from "../shared/game";
import { S } from "./session";
import { sharesLeft, SHARE_CR, crewPooledShares, stakeOf, pooledShares, crewPart, unitValue, moveFunds } from "../shared/funds";
import { moneyInput, readMoney } from "./html";
import { readSettings } from "../shared/settings";
import { maintState, upkeepCost } from "../shared/upkeep";
import { payState, owedText, payCrew, payrollOf } from "../shared/payroll";
import { ledgerHtml, booksHtml, shipsHtml, mortgageHtml, wireLedger } from "./accounts";
import { mortgageState, payMortgage, payoffAmount, payOffMortgage, refinanceTerms, refinance } from "../shared/mortgage";
import { showMessage, written } from "./shell";
import { put } from "../shared/tick";
import { hullNodes } from "./shipview";
import { writeGame } from "../shared/store";

/** What the crew have put into the ship: their ship shares, pooled or spent on her. */
function sharesText(g: GameState): string {
  const settings = readSettings(), shares = S.crew.reduce((s, m) => s + sharesLeft(g, m), 0);
  // Paid off, the shares pooled into her are spent: they became their owners' stake in her (funds.ts spendShares).
  const pooledNow = crewPooledShares(g), stake = S.crew.reduce((s, m) => s + stakeOf(g, m), 0);
  if (!mortgageState(g).paidOff) return `The crew mustered out with <b>${shares}</b> ship share${shares === 1 ? "" : "s"} between them.
    ${settings.poolShipShares ? `<b>${pooledNow}</b> are pooled into the ship, counting against its mortgage while their owners are aboard. A ship someone owns a part of counts as shares: its price times the part paid off, a share to each MCr1.` : "They keep them: pooling ship shares is off."}
    ${stake ? `Shares spent on a ship since paid off are still owed to their owners: <b>${stake}</b>, paid out at Cr${SHARE_CR.toLocaleString()} a share from the account as each leaves, ${cr(stake * SHARE_CR)} in all.` : ""}`;
  return `The ship is paid off. ${stake ? `<b>${stake}</b> ship share${stake === 1 ? " was" : "s were"} spent on her: ${stake === 1 ? "its owner's" : "their owners'"} stake in the ship, paid out at Cr${SHARE_CR.toLocaleString()} a share from the account when ${stake === 1 ? "they leave" : "each leaves"}.` : "No ship shares were spent on her."}
    ${shares ? `The crew hold <b>${shares}</b> more ship share${shares === 1 ? "" : "s"} of their own${settings.poolShipShares && pooledNow ? `, ${pooledNow} of them pooled towards the next ship` : ""}.` : ""}`;
}

/** Admin's Accounts tab: the ledger and the books, the mortgage, the crew's pay and what they have put in. */
export function accountsHtml(g: GameState): string {
  const settings = readSettings();
  const ps = payState(g, S.crew);
  const payHtml = ps.months
    ? `<p class="pay due">Pay due${ps.days < 0 ? ` since ${ps.due} (${-ps.days} day${ps.days === -1 ? "" : "s"} overdue)` : " today"}: <b>${owedText(ps)}</b>
        <button type="button" class="act" id="paycrew" ${ps.canPay ? "" : "disabled"}>Pay the crew</button></p>
       ${ps.canPay ? "" : `<p class="note">The account is Cr${(ps.owed - g.ship.credits).toLocaleString()} short.</p>`}
       <p class="loss">The crew are unhappy: DM−${Math.min(2, ps.months)} on every check they make for the ship${ps.months >= 2 ? `, and arriving at a starport each may walk off (2D + ${ps.months} months owed, 12+)` : ""}.</p>`
    : `<p class="pay">Next pay day ${ps.due}, in ${ps.days} day${ps.days === 1 ? "" : "s"}: Cr${ps.next.toLocaleString()}.</p>`;
  return `
    <h3 class="top">Account</h3>
    ${ledgerHtml(g)}
    <p class="funds"><input type="text" inputmode="numeric" class="money" id="fundsamt" placeholder="0" aria-label="Credits to pay in or take out">
      <button type="button" class="small" id="deposit">Deposit</button>
      <button type="button" class="small" id="withdraw" ${g.ship.credits > 0 ? "" : "disabled"}>Withdraw</button>
      <span class="m">payments and expenses outside the game's own</span></p>
    ${booksHtml(g)}
    ${shipsHtml(g)}
    <h3>Mortgage</h3>
    ${mortgageHtml(g)}
    <h3>Salaries</h3>
    ${payHtml}
    <p class="note">Salaries fall due every four weeks. Automatic payment is ${readSettings().autoPaySalaries ? "on" : "off"} (Settings).</p>
    <h3>Ship shares and pooled funds</h3>
    <p>${sharesText(g)}
      ${g.ship.extraShares ? `The ship also counts <b>${g.ship.extraShares.toLocaleString()}</b> additional share${g.ship.extraShares === 1 ? "" : "s"} (Settings), <b>${pooledShares(g).toLocaleString()}</b> in all.` : ""}</p>
    <p>${settings.poolCredits ? `The crew's mustering-out cash bought them <b>${Math.round(crewPart(g) * 100)}%</b> of the ship's account (a unit is worth Cr${unitValue(g).toFixed(2)}). Each takes their part of the account with them when they leave, profit or loss.` : "The crew keep their mustering-out cash: pooling credits is off."}</p>`;
}

/** The Accounts tab's side panel: the money at a glance, what is due now and what falls due next. */
export function accountsSide(side: HTMLElement, g: GameState): void {
  const ps = payState(g, S.crew), pay = payrollOf(S.crew);
  const mg = mortgageState(g), ms = maintState(g), upkeep = upkeepCost(g);
  const due = (amount: number, now: boolean, when: string) => (now ? `<span class="loss">Cr${amount.toLocaleString()} due now</span>` : `Cr${amount.toLocaleString()} on ${when}`);
  side.innerHTML = `<h2>Admin</h2>
    <h3>Money</h3>
    <dl><dt>In the account</dt><dd>${cr(g.ship.credits)}</dd>
      <dt>Salaries</dt><dd>${ps.months ? `<span class="loss">${owedText(ps)} due now</span>` : due(pay, false, ps.due)}</dd>
      <dt>Maintenance</dt><dd>${due(ms.months ? ms.owed : upkeep, ms.months > 0, ms.due)}</dd>
      <dt>Mortgage</dt><dd>${mg.paidOff ? "paid off" : due(mg.months ? mg.owed : mg.payment, mg.months > 0, mg.due)}</dd>
      ${g.ship.berthOwed ? `<dt>Berthing</dt><dd><span class="loss">${cr(g.ship.berthOwed)} owed</span>, paid as soon as the account can</dd>` : ""}
      <dt>Every four weeks</dt><dd>Cr${(pay + upkeep + (mg.paidOff ? 0 : mg.payment)).toLocaleString()}</dd></dl>
    <p class="note">Salaries, maintenance and life support, and the mortgage: what the ship must earn every four weeks before any profit.</p>`;
  side.append(...hullNodes());
}

/** The Accounts tab's buttons: paying the crew, money in and out, and the mortgage. */
export function wireAccounts(b: HTMLElement, g: GameState): void {
  b.querySelector<HTMLButtonElement>("#paycrew")?.addEventListener("click", () => put(S, payCrew(S.game!, S.crew)));
  // Paying money into the account, or taking it out: a sum typed with thousands separators.
  const fundsBox = b.querySelector<HTMLInputElement>("#fundsamt");
  if (fundsBox) {
    moneyInput(fundsBox, () => {});
    const amount = () => Math.max(0, Math.round(readMoney(fundsBox.value)) || 0);
    b.querySelector<HTMLButtonElement>("#deposit")?.addEventListener("click", () => { const next = moveFunds(S.game!, amount()); if (next) writeGame(next); });
    b.querySelector<HTMLButtonElement>("#withdraw")?.addEventListener("click", () => {
      const a = amount(), most = Math.max(0, S.game!.ship.credits);
      if (a > most) { showMessage(`The account holds Cr${most.toLocaleString()}.`); return; }
      const next = moveFunds(S.game!, -a); if (next) writeGame(next);
    });
  }
  b.querySelector<HTMLButtonElement>("#paymortgage")?.addEventListener("click", () => { const next = payMortgage(S.game!); if (next) writeGame(next); });
  b.querySelector<HTMLButtonElement>("#payoff")?.addEventListener("click", () => {
    const amount = payoffAmount(S.game!);
    if (!confirm(`Pay off the mortgage now?\n\nCr${amount.toLocaleString()} settles the loan: what is left of the sum lent, without the interest still to come. No more payments.`)) return;
    const next = payOffMortgage(S.game!);
    if (next) writeGame(next);
  });
  b.querySelector<HTMLButtonElement>("#refinance")?.addEventListener("click", () => {
    const t = refinanceTerms(S.game!);
    if (confirm(`Refinance the mortgage?\n\nA charge of Cr${t.charge.toLocaleString()} and any late fees are added to the loan. Payments become Cr${t.payment.toLocaleString()}, ${t.paymentsLeft} of them.`)) written(refinance(S.game!));
  });
  wireLedger(b, g);
}
