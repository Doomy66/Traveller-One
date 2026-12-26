/**
 * The window that asks when to wait until (shared/waituntil.ts does the waiting): opened from the bridge and the terminal.
 */
import type { GameState } from "../shared/game";
import { clockHours, dayOf } from "../shared/calendar";
import { now } from "../shared/gameclock";
import { DAYS_IN_YEAR, parseImperialDate, formatImperialDate } from "@planethex/traveller";
import { whenText, waitBlock, WAIT_MAX_DAYS, firstEnd, spanText, startWait } from "../shared/waituntil";
import { esc } from "../shared/text";

const STYLE = `
.wp-back { position: fixed; inset: 0; z-index: 9999; background: rgba(0, 4, 10, 0.55); display: flex; align-items: center; justify-content: center; }
.wp { min-width: 340px; max-width: 420px; padding: 16px 18px 14px; background: #07111c; color: #cfe8ff; border: 1px solid rgba(95, 212, 255, 0.45);
  border-radius: 4px; font: 14px/1.45 "Segoe UI", system-ui, sans-serif; box-shadow: 0 8px 30px rgba(0, 0, 0, 0.6); }
.wp h3 { margin: 0 0 6px; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #5fd4ff; font-weight: 600; }
.wp .wp-now { margin: 0 0 10px; color: #6f8aa3; font-size: 12px; }
.wp .wp-row { display: flex; align-items: center; gap: 6px; margin: 6px 0; }
.wp .wp-row > span.l { width: 44px; color: #6f8aa3; font-size: 12px; }
.wp input { width: 44px; padding: 2px 4px; background: #02060c; color: #cfe8ff; border: 1px solid rgba(95, 212, 255, 0.3); border-radius: 3px;
  font: 14px "Consolas", monospace; text-align: center; }
.wp input.y { width: 56px; }
.wp button { background: transparent; color: #cfe8ff; border: 1px solid rgba(95, 212, 255, 0.3); border-radius: 3px; cursor: pointer; font-size: 13px; padding: 1px 8px; }
.wp button:hover:not(:disabled) { border-color: #5fd4ff; color: #fff; }
.wp button:disabled { opacity: 0.4; cursor: default; }
.wp .wp-quick { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 6px; }
.wp .wp-quick button { font-size: 12px; }
.wp .wp-sum { min-height: 2.9em; margin: 8px 0; font-size: 13px; }
.wp .wp-sum .bad { color: #ff7a6b; }
.wp .wp-acts { display: flex; gap: 8px; justify-content: flex-end; }
.wp .wp-go { background: rgba(95, 212, 255, 0.15); border-color: #5fd4ff; font-weight: 600; padding: 3px 14px; }
`;

/**
 * The picker, over the page: the date (day and year) and time, each with − and + and typed in, quick buttons from now,
 * and what the wait will do. `get` is the game as it is; `apply` keeps the state the wait starts.
 */
export function openWaitPicker(doc: Document, get: () => GameState | null, apply: (g: GameState) => void): void {
  if (doc.querySelector(".wp-back")) return;
  if (!doc.getElementById("wp-style")) {
    const st = doc.createElement("style");
    st.id = "wp-style";
    st.textContent = STYLE;
    doc.head.append(st);
  }
  const g0 = get();
  if (!g0) return;
  // The time picked, in whole minutes from the epoch: an hour from now to start with.
  const nowMins = () => { const g = get(); return g ? Math.floor(clockHours(now(g)) * 60) : 0; };
  let pick = nowMins() + 60;
  const back = doc.createElement("div");
  back.className = "wp-back";
  back.innerHTML = `<div class="wp" role="dialog" aria-label="Wait until">
    <h3>Wait until</h3>
    <p class="wp-now"></p>
    <div class="wp-row"><span class="l">Date</span>
      <button type="button" data-step="1440" data-dir="-1" title="A day earlier">&minus;</button><input id="wp-day" inputmode="numeric" maxlength="3" title="Day of the year, 1 to ${DAYS_IN_YEAR}"><button type="button" data-step="1440" data-dir="1" title="A day later">+</button>
      <span>&ndash;</span><input id="wp-year" class="y" inputmode="numeric" maxlength="4" title="Year"></div>
    <div class="wp-row"><span class="l">Time</span>
      <button type="button" data-step="60" data-dir="-1" title="An hour earlier">&minus;</button><input id="wp-hour" inputmode="numeric" maxlength="2" title="Hour, 0 to 23"><button type="button" data-step="60" data-dir="1" title="An hour later">+</button>
      <span>:</span>
      <button type="button" data-step="10" data-dir="-1" title="Ten minutes earlier">&minus;</button><input id="wp-min" inputmode="numeric" maxlength="2" title="Minutes, 0 to 59"><button type="button" data-step="10" data-dir="1" title="Ten minutes later">+</button></div>
    <div class="wp-quick">
      <button type="button" data-in="60">In 1 hour</button><button type="button" data-in="360">In 6 hours</button>
      <button type="button" data-in="1440">In 1 day</button><button type="button" data-in="10080">In 1 week</button></div>
    <p class="wp-sum"></p>
    <div class="wp-acts"><button type="button" class="wp-cancel">Cancel</button><button type="button" class="wp-go">Wait</button></div></div>`;
  doc.body.append(back);
  const $ = <T extends HTMLElement>(sel: string) => back.querySelector<T>(sel)!;
  const day = $<HTMLInputElement>("#wp-day"), year = $<HTMLInputElement>("#wp-year"), hour = $<HTMLInputElement>("#wp-hour"), min = $<HTMLInputElement>("#wp-min");
  const go = $<HTMLButtonElement>(".wp-go"), sum = $<HTMLElement>(".wp-sum"), nowP = $<HTMLElement>(".wp-now");
  // What is typed isn't a date and time: said until it is, or another is picked.
  let wrong = false;
  // The fields from the time picked.
  const fill = () => {
    wrong = false;
    const g = get();
    if (!g) return;
    const [date, hm] = whenText(g, pick / 60).split(" "), d = parseImperialDate(date!);
    day.value = String(d?.day ?? 1).padStart(3, "0");
    year.value = String(d?.year ?? "");
    hour.value = hm!.slice(0, 2);
    min.value = hm!.slice(3, 5);
    show();
  };
  // The time picked from the fields, as typed (a day past the year's end, or an hour past 23, carries on).
  const read = () => {
    const d = parseInt(day.value, 10), y = parseInt(year.value, 10), h = parseInt(hour.value, 10), m = parseInt(min.value, 10);
    if (![d, y, h, m].every(Number.isFinite) || d < 1 || h < 0 || m < 0) { wrong = true; show(); return; }
    wrong = false;
    const dd = Math.min(d, DAYS_IN_YEAR);
    pick = (dayOf(formatImperialDate({ day: dd, year: y })) + (d - dd)) * 1440 + h * 60 + m;
    fill();
  };
  // What it will do, and whether it can.
  const show = () => {
    const g = get();
    if (!g) return;
    const n = nowMins();
    nowP.textContent = `Now ${whenText(g, n / 60)}`;
    const why = (wrong ? "Not a date and time" : null) ?? waitBlock(g) ?? (pick <= n ? "That isn't after now" : pick - n > WAIT_MAX_DAYS * 1440 ? `At most ${WAIT_MAX_DAYS} days ahead, until ${whenText(g, (n + WAIT_MAX_DAYS * 1440) / 60)}` : null);
    go.disabled = !!why;
    if (why) { sum.innerHTML = `<span class="bad">${esc(why)}.</span>`; return; }
    const first = firstEnd(g), until = pick / 60;
    sum.textContent = first && first.at <= until
      ? `${spanText(until - n / 60)} from now. ${first.what[0]!.toUpperCase()}${first.what.slice(1)} first, at ${whenText(g, first.at)}: the wait stops there, and the HUD offers to carry on.`
      : `${spanText(until - n / 60)} from now, fast-forwarded, then back to real time. An encounter on the way stops it.`;
  };
  const close = () => { clearInterval(timer); back.remove(); };
  const timer = setInterval(() => { if (!back.isConnected) clearInterval(timer); else show(); }, 1000);
  back.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (e.target === back) { close(); return; }
    if (!b || b.disabled) return;
    if (b.dataset.step) { pick += Number(b.dataset.step) * Number(b.dataset.dir); fill(); }
    else if (b.dataset.in) { pick = nowMins() + Number(b.dataset.in); fill(); }
    else if (b.classList.contains("wp-cancel")) close();
    else if (b === go) {
      const g = get(), next = g && startWait(g, pick / 60);
      if (next) { close(); apply(next); } else show();
    }
  });
  for (const f of [day, year, hour, min]) f.addEventListener("change", read);
  back.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") close();
    // On a button, Enter is that button's own.
    if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); read(); if (!go.disabled) go.click(); }
  });
  fill();
  go.focus();
}
