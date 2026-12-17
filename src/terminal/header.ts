/**
 * The bar across the top of the terminal, over every station: where the ship is and when, the clock's buttons, and the
 * pay, maintenance and mortgage owed.
 */
import { cr } from "../shared/text";
import { S } from "./session";
import { hereOf } from "../shared/whereabouts";
import { put } from "../shared/tick";
import { payState, owedText, payCrew } from "../shared/payroll";
import { maintState, payMaintenance } from "../shared/upkeep";
import { mortgageState, mortgageDueNow, payMortgage } from "../shared/mortgage";
import { setPaused, whenOf } from "../shared/gameclock";
import { writeGame } from "../shared/store";
import { openWaitPicker } from "../ui/waitpicker";

const where = document.getElementById("where")!;

const pauseBtn = document.getElementById("pause") as HTMLButtonElement;
export const togglePause = () => { if (S.game) writeGame(setPaused(S.game, S.game.ship.pausedAt === undefined)); };
pauseBtn.addEventListener("click", togglePause);

// Wait until a date and time (waituntil.ts): the picker over the terminal.
const waitBtn = document.getElementById("waituntil") as HTMLButtonElement;
waitBtn.addEventListener("click", () => openWaitPicker(document, () => S.game, (g) => { S.game = g; writeGame(g); }));

/** In the header, from every station: pay owed, with a button to pay it; on a line of its own under the bar (the user's). */
const payBadge = document.createElement("div");
payBadge.id = "paydue";
payBadge.hidden = true;
where.closest("header")!.append(payBadge);

/** Where the ship is, the date and her account; the Pause and Wait buttons; and what is owed. */
export const showWhere = () => {
  const w = hereOf(S.universe!, S.game!);
  const j = S.game!.ship.jump;
  where.textContent = `${j ? `Jump Space, to ${S.universe!.byHex.get(j.to)?.name ?? j.to}` : `${w.name} ${w.at}`} · ${whenOf(S.game!)} · ${cr(S.game!.ship.credits)}`;
  // Pause (P): the button says what it will do; "Paused" shows while it is.
  // In a fight the clock is held, six minutes a round, until the fight is stood down.
  const paused = S.game!.ship.pausedAt !== undefined, fighting = !!S.game!.ship.combat && !S.game!.ship.combat.outcome;
  // An encounter waiting on the captain holds the clock too (store.ts holdForEvent), until it is answered or left.
  const waiting = !fighting && !!S.game!.ship.event && !!S.game!.ship.eventHeld;
  pauseBtn.innerHTML = fighting || waiting ? "Clock held" : paused ? "&#x25B6; Paused" : "&#x23F8; Pause";
  pauseBtn.title = fighting ? "In a fight the clock moves six minutes a round; it runs again once the fight is stood down"
    : waiting ? `${S.game!.ship.event!.title}: the clock waits for the captain's answer, at Piloting` : `${paused ? "Resume" : "Pause"} the game (P)`;
  pauseBtn.disabled = fighting || waiting || !!S.game!.ship.ended;
  pauseBtn.classList.toggle("on", paused);
  waitBtn.disabled = fighting || waiting || !!S.game!.ship.ended;
  waitBtn.title = fighting ? "In a fight the clock is held" : waiting ? "The clock is held until the encounter is dealt with" : "Wait until: fast-forward to a date and time, then back to real time";
  showPay();
};

/** What is owed, with a button to pay it: salaries, maintenance, the mortgage. */
export const showPay = () => {
  if (!S.crew.length) return;
  const p = payState(S.game!, S.crew);
  const m = maintState(S.game!);
  const mg = mortgageState(S.game!);
  // Nothing is owed on a ship the bank has taken (playtest, 16 December 2026: it went on asking).
  payBadge.hidden = !!S.game!.ship.repossessed || (!p.months && !m.months && !mg.months);
  if (payBadge.hidden) return;
  const key = `${p.owed}${p.canPay}${m.owed}${m.canPay}${mg.owed}${mg.canPay}`;
  if (payBadge.dataset.text === key) return;
  payBadge.dataset.text = key;
  const no = "disabled title=\"Not enough credits\"";
  // Worded and figured as the bridge HUD has them (mortgage.ts mortgageDueNow).
  const due = mortgageDueNow(S.game!);
  payBadge.innerHTML = [
    p.months ? `Pay due ${owedText(p)} <button type="button" id="hdr-pay" ${p.canPay ? "" : no}>Pay crew</button>` : "",
    m.months ? `Maintenance due Cr${m.owed.toLocaleString()} <button type="button" id="hdr-maint" ${m.canPay ? "" : no}>Pay maintenance</button>` : "",
    mg.months ? `Mortgage due Cr${due.owed.toLocaleString()}${due.auto ? " · paid automatically" : due.fees ? " with late fees" : ""} <button type="button" id="hdr-mortgage" ${mg.canPay ? "" : no}>Pay mortgage</button>` : "",
  ].filter(Boolean).join(" · ");
  payBadge.querySelector("#hdr-mortgage")?.addEventListener("click", () => { const next = payMortgage(S.game!); if (next) writeGame(next); });
  payBadge.querySelector("#hdr-pay")?.addEventListener("click", () => put(S, payCrew(S.game!, S.crew)));
  payBadge.querySelector("#hdr-maint")?.addEventListener("click", () => { const next = payMaintenance(S.game!); if (next) writeGame(next); });
};
