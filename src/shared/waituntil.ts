/**
 * Waiting until a date and time (the user's, 8 December 2026): picked beside Resume on the bridge HUD's pause bar, or
 * from the terminal's header. The clock is fast-forwarded there in about four seconds, as lying in wait is, and the
 * game goes back to real time at that moment (it paused, until 12 December 2026). A trip, a jump or a task that ends first stops the wait there; so does an encounter that
 * needs the captain, as it stops any fast-forward. Stopped short, the HUD offers to carry on waiting until the time.
 * At most 28 days ahead.
 */
import { LOG_CAP } from "./logarchive";
import { formatImperialDate, parseImperialDate, DAYS_IN_YEAR } from "@planethex/traveller";
import {
  addDays, addTask, busyHours, clockUp, settled, fastForwardTo, fastForwarding, jumpProgress, jumpRemainingMs, now, setPaused, stopFastForward,
  tasksLeft, withHud, WAITING, type GameState,
} from "./game";
import { dayOf } from "./universe";
import { fastForwardTrip, progress } from "./travel";
import { gameNow } from "./clock";
import { paceMs } from "./settings";

/** The longest wait. */
export const WAIT_MAX_DAYS = 28;
/** How long the fast-forward takes, real milliseconds, as lying in wait's. */
const waitMs = () => paceMs(4000);

/** A state's own date and hour as game hours from the epoch (day x 24 + hour). */
export const hourOf = (g: { date: string; hour: number }) => dayOf(g.date) * 24 + g.hour;

/** "322-1118 14:30" for a game hour from the epoch, `g` giving a date to count from. */
export function whenText(g: GameState, h: number): string {
  const day = Math.floor(h / 24), mins = Math.round((h - day * 24) * 60);
  const d = addDays(g.date, day - dayOf(g.date) + Math.floor(mins / 1440)), m = mins % 1440;
  return `${d} ${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** "1 day 4 h 10 min". */
export function spanText(hours: number): string {
  const mins = Math.max(0, Math.round(hours * 60)), d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
  return [d ? `${d} day${d === 1 ? "" : "s"}` : "", h ? `${h} h` : "", m || (!d && !h) ? `${m} min` : ""].filter(Boolean).join(" ");
}

/** Why the ship can't wait now, or null. */
export function waitBlock(g: GameState): string | null {
  if (g.ship.combat && !g.ship.combat.outcome) return "In a fight: the clock is held";
  if (g.ship.event) return `${g.ship.event.title}: deal with it at Piloting first`;
  if (g.ship.chase?.stage === "hailed") return "A ship is hailing us: answer at Piloting first";
  if (g.ship.court) return "Before the court: see Piloting first";
  if (g.ship.ended) return "The ship's story has ended";
  return null;
}

/** What ends soonest of the trip, the jump and the ship's tasks: what it is, and the game hour (from the epoch) it ends. */
export function firstEnd(g: GameState): { what: string; at: number; kind: "trip" | "jump" | "task"; end?: number } | null {
  const n = hourOf(now(g)), out: { what: string; at: number; kind: "trip" | "jump" | "task"; end?: number }[] = [];
  const t = g.ship.trip, j = g.ship.jump, b = g.ship.busy;
  if (t) out.push({ what: "the trip ends", at: n + t.hours * (1 - progress(t)), kind: "trip" });
  if (j) out.push({ what: "the ship comes out of Jump Space", at: n + j.hours * (1 - jumpProgress(j)), kind: "jump" });
  if (b) for (const k of tasksLeft(b)) if (k.left > 1e-6) out.push({ what: `${k.label} is done`, at: n + k.left, kind: "task", end: k.end });
  return out.sort((a, c) => a.at - c.at)[0] ?? null;
}

/**
 * Start waiting until `until` (game hours from the epoch): resumed if paused, and fast-forwarded there, or to whatever
 * ends first. Null if it can't (blocked, or not ahead of now).
 */
export function startWait(g0: GameState, until0: number): GameState | null {
  const g = clockUp(setPaused(g0, false));
  if (waitBlock(g)) return null;
  const n = hourOf(now(g));
  if (until0 <= n + 1 / 120) return null;
  const until = Math.min(until0, n + WAIT_MAX_DAYS * 24), span = until - n;
  const first = firstEnd(g);
  let s: GameState = g;
  if (first && first.at <= until + 1e-6) {
    // Something ends first: fast-forward to it, and the wait stops there (the HUD offers to carry on).
    const t = s.ship.trip, j = s.ship.jump;
    if (first.kind === "jump" && j && jumpRemainingMs(j) > waitMs()) {
      const p0 = jumpProgress(j), realMs = waitMs() / (1 - p0);
      s = { ...s, ship: { ...s.ship, jump: { ...j, realMs, realStart: gameNow() - p0 * realMs } } };
    } else if (first.kind === "trip" && t) {
      const ff = fastForwardTrip(t);
      if (ff) s = { ...s, ship: { ...s.ship, trip: ff } };
    } else if (first.kind === "task" && first.end !== undefined) s = fastForwardTo(s, first.end);
  } else {
    // Everything moves on to the time, fast-forwarded together: the trip and the jump played faster, the tasks with them.
    const t = s.ship.trip, j = s.ship.jump;
    if (t) {
      const p0 = progress(t), realMs = (waitMs() * t.hours) / span;
      s = { ...s, ship: { ...s.ship, trip: { ...t, realMs, realStart: gameNow() - p0 * realMs } } };
    }
    if (j) {
      const p0 = jumpProgress(j), realMs = (waitMs() * j.hours) / span;
      s = { ...s, ship: { ...s.ship, jump: { ...j, realMs, realStart: gameNow() - p0 * realMs } } };
    }
    const b = s.ship.busy;
    if (!t && !j) {
      // Nothing under way: a task to wait through, which keeps the clock (game.ts now).
      s = addTask(s, { label: WAITING, hours: span });
      const k = s.ship.busy!.tasks[s.ship.busy!.tasks.length - 1]!;
      s = fastForwardTo(s, k.startH + k.hours);
    } else if (b) s = fastForwardTo(s, busyHours(b) + span);
  }
  return { ...s, ship: { ...s.ship, wait: { until, on: true } } };
}

/** Carry on waiting until the time a wait was stopped short of. Null if it can't. */
export function carryOnWaiting(g: GameState): GameState | null {
  return g.ship.wait ? startWait(g, g.ship.wait.until) : null;
}

/** Forget a wait stopped short (the HUD's dismiss). */
export function dropWait(g: GameState): GameState {
  if (!g.ship.wait) return g;
  const { wait: _w, ...ship } = g.ship;
  return { ...g, ship };
}

/**
 * The wait's watch, a few times a second (the bridge): at the time, everything back to real time where it stands; stopped short of it (nothing fast-forwarding any more), the offer to carry on; the time passed, the
 * offer gone. Null if nothing changes.
 */
export function waitTick(g: GameState): GameState | null {
  const w = g.ship.wait;
  if (!w || g.ship.pausedAt !== undefined) return null;
  const fight = !!g.ship.combat && !g.ship.combat.outcome;
  const n = hourOf(now(g));
  if (w.on && !fight && n >= w.until - 1e-6) return arrive(g, w.until);
  const ff = fastForwarding(g);
  if (w.on && (fight || (!ff.trip && !ff.jump && !ff.busy))) return { ...g, ship: { ...g.ship, wait: { ...w, on: false } } };
  if (!w.on && n >= w.until - 1e-6) return dropWait(g);
  return null;
}

/**
 * The time reached: the trip and the jump put back to it and to real time, and the game runs on in real time from
 * there (the user's, 12 December 2026: it used to pause).
 */
function arrive(g: GameState, until: number): GameState {
  let s = stopFastForward(g, true, until);
  const j = s.ship.jump;
  if (j && j.hours > 0) {
    const natural = j.hours * 3_600_000, p = Math.min(jumpProgress(j), Math.max(0, (until - hourOf(s)) / j.hours));
    s = { ...s, ship: { ...s.ship, jump: { ...j, realMs: natural, realStart: gameNow() - p * natural } } };
  }
  // The waiting task done, and anything else ended with it: settled now, not left showing "0:00:00 to go" while paused.
  s = settled(s) ?? s;
  const line = `Waited until ${whenText(s, until)}: back to real time.`;
  const d = dropWait(s);
  return withHud({ ...d, ship: { ...d.ship, log: [`${now(d).date} ${line}`, ...(d.ship.log ?? [])].slice(0, LOG_CAP) } }, [line]);
}

// ---- The picker ---------------------------------------------------------------------------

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
  const nowMins = () => { const g = get(); return g ? Math.floor(hourOf(now(g)) * 60) : 0; };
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
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  // The fields from the time picked.
  const fill = () => {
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
    if (![d, y, h, m].every(Number.isFinite) || d < 1 || h < 0 || m < 0) { show("Not a date and time"); return; }
    const dd = Math.min(d, DAYS_IN_YEAR);
    pick = (dayOf(formatImperialDate({ day: dd, year: y })) + (d - dd)) * 1440 + h * 60 + m;
    fill();
  };
  // What it will do, and whether it can.
  const show = (bad?: string) => {
    const g = get();
    if (!g) return;
    const n = nowMins();
    nowP.textContent = `Now ${whenText(g, n / 60)}`;
    const why = bad ?? waitBlock(g) ?? (pick <= n ? "That isn't after now" : pick - n > WAIT_MAX_DAYS * 1440 ? `At most ${WAIT_MAX_DAYS} days ahead, until ${whenText(g, (n + WAIT_MAX_DAYS * 1440) / 60)}` : null);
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
    if (e.key === "Enter") { e.preventDefault(); read(); if (!go.disabled) go.click(); }
  });
  fill();
  go.focus();
}
